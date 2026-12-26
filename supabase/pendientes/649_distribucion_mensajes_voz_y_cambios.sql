-- 649 · Distribución y Rutas: Mensajes de Pilotos se puede escribir desde la oficina, modificar, anular y grabar con la voz.
--   a) Un administrador escribe a nombre del piloto que elija (queda anotado su usuario).
--   b) Quien escribió el mensaje lo modifica o lo anula mientras nadie lo haya atendido o leído.
--   c) A la oficina se le puede enviar una grabación de voz de hasta un minuto.
--   Requiere el script 648. Se puede ejecutar de nuevo.
set lock_timeout = '20s';

alter table public.dr_mensajes_piloto add column if not exists editado_en timestamptz;
alter table public.dr_mensajes_piloto add column if not exists editado_por text;
alter table public.dr_mensajes_piloto add column if not exists anulado_en timestamptz;
alter table public.dr_mensajes_piloto add column if not exists anulado_por text;
alter table public.dr_mensajes_piloto add column if not exists voz_seg integer;
comment on column public.dr_mensajes_piloto.voz_seg is 'Segundos de la grabación de voz; nulo si el mensaje es solo texto. El audio está en dr_mensajes_piloto_voz.';

-- La grabación va aparte: la lista de mensajes no la carga. Solo se lee con dr_mensaje_piloto_voz.
create table if not exists public.dr_mensajes_piloto_voz (
  mensaje_id bigint primary key references public.dr_mensajes_piloto(id) on delete cascade,
  tipo text not null check (tipo in ('audio/webm', 'audio/mp4', 'audio/ogg')),
  datos bytea not null check (octet_length(datos) between 1 and 1500000)
);
alter table public.dr_mensajes_piloto_voz enable row level security;
revoke all on public.dr_mensajes_piloto_voz from anon, authenticated;

-- Sigue sin atender (oficina) o sin que nadie lo lea (pilotos). El de un cliente ya salió por WhatsApp.
create or replace function public.dr_mensaje_piloto_abierto(p_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.dr_mensajes_piloto m where m.id = p_id and m.anulado_en is null and case m.destino
    when 'OFICINA' then m.atendido_en is null when 'PILOTOS' then not exists (select 1 from public.dr_mensajes d where d.origen_id = m.id and d.leido_en is not null) else false end)
$$;
-- Lo escribió el usuario conectado, o es suyo como piloto.
create or replace function public.dr_mensaje_piloto_mio(p_id bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.usuario_activo() and exists (select 1 from public.dr_mensajes_piloto m where m.id = p_id and ((m.usuario = public.dr_geo_usuario() and m.usuario <> 'SISTEMA')
    or exists (select 1 from public.dr_ruteros r where r.id = m.rutero_id and r.activo and r.perfil_id = (select auth.uid()))))
$$;

-- p_todos: con sesión; falso con el enlace personal.
create or replace function public.dr_piloto_datos(p_rutero bigint, p_todos boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('ok', true, 'voz', true, 'rutero', r.id, 'nombre', r.nombre, 'empresa', l.nombre_comercial,
    'pilotos', (select count(*) from public.dr_ruteros o where o.localidad_id = r.localidad_id and o.activo and o.id <> r.id),
    'clientes', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'tel', c.telefono is not null, 'ruta', c.en_ruta) order by c.en_ruta desc, c.orden, c.nombre)
      from (select * from public.dr_piloto_clientes(r.id, p_todos) order by en_ruta desc, orden, nombre limit 1000) c), '[]'::jsonb),
    'mensajes', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'en', m.enviado_en, 'destino', m.destino, 'cliente', m.cliente, 'urgente', m.urgente, 'texto', m.texto, 'voz', m.voz_seg, 'editado', m.editado_en is not null, 'atendido', m.atendido_en,
        'cambiar', public.dr_mensaje_piloto_abierto(m.id) and (not p_todos or public.dr_mensaje_piloto_mio(m.id)),
        'leidos', (select count(*) from public.dr_mensajes d where d.origen_id = m.id and d.leido_en is not null), 'total', (select count(*) from public.dr_mensajes d where d.origen_id = m.id)) order by m.enviado_en desc)
      from (select * from public.dr_mensajes_piloto where rutero_id = r.id and anulado_en is null and enviado_en > now() - interval '3 days' order by enviado_en desc limit 5) m), '[]'::jsonb))
  from public.dr_ruteros r join public.localidades l on l.id = r.localidad_id where r.id = p_rutero
$$;

-- Envía el mensaje y guarda la grabación, si trae. Si se reintenta con la misma clave no se duplica.
create or replace function public.dr_piloto_enviar_voz(p_rutero bigint, p_usuario text, p_todos boolean, p_destino text, p_punto bigint, p_texto text, p_urgente boolean, p_clave uuid, p_voz text, p_voz_tipo text, p_voz_seg integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb; b bytea; v_id bigint;
begin
  if p_voz is null then return public.dr_piloto_enviar(p_rutero, p_usuario, p_todos, p_destino, p_punto, p_texto, p_urgente, p_clave); end if;
  if p_destino is distinct from 'OFICINA' then raise exception 'La grabación de voz solo se puede enviar a la oficina.'; end if;
  if coalesce(p_voz_tipo, '') not in ('audio/webm', 'audio/mp4', 'audio/ogg') then raise exception 'El formato de la grabación no es válido.'; end if;
  if length(p_voz) > 2000000 then raise exception 'La grabación es muy larga. Graba hasta un minuto.'; end if;
  begin b := decode(p_voz, 'base64'); exception when others then raise exception 'La grabación llegó incompleta. Inténtalo de nuevo.'; end;
  if octet_length(b) = 0 then raise exception 'La grabación está vacía. Inténtalo de nuevo.'; end if;
  if octet_length(b) > 1500000 then raise exception 'La grabación es muy larga. Graba hasta un minuto.'; end if;
  v := public.dr_piloto_enviar(p_rutero, p_usuario, p_todos, p_destino, p_punto, coalesce(nullif(trim(p_texto), ''), 'Mensaje de voz'), p_urgente, p_clave);
  v_id := (v ->> 'id')::bigint;
  if v ->> 'destino' = 'OFICINA' then
    insert into public.dr_mensajes_piloto_voz (mensaje_id, tipo, datos) values (v_id, p_voz_tipo, b) on conflict (mensaje_id) do nothing;
    update public.dr_mensajes_piloto set voz_seg = least(greatest(coalesce(p_voz_seg, 1), 1), 60) where id = v_id and voz_seg is null;
  end if;
  return v;
end;
$$;

-- Modifica o anula. En los enviados a pilotos cambia también la copia que cada uno recibió.
create or replace function public.dr_piloto_cambiar(p_id bigint, p_usuario text, p_texto text, p_urgente boolean, p_anular boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare m public.dr_mensajes_piloto; v_texto text := trim(coalesce(p_texto, ''));
begin
  select * into m from public.dr_mensajes_piloto where id = p_id for update;
  perform 1 from public.dr_mensajes where origen_id = p_id for update;
  if m.id is null or m.anulado_en is not null then raise exception 'El mensaje ya fue anulado.'; end if;
  if m.destino = 'CLIENTE' then raise exception 'Un mensaje a un cliente no se puede cambiar aquí: se envía por WhatsApp.'; end if;
  if not public.dr_mensaje_piloto_abierto(m.id) then raise exception '%', case when m.destino = 'OFICINA' then 'La oficina ya atendió este mensaje. Escribe uno nuevo.' else 'Un piloto ya leyó este mensaje. Escribe uno nuevo.' end; end if;
  if p_anular then
    update public.dr_mensajes_piloto set anulado_en = now(), anulado_por = p_usuario where id = m.id;
    update public.dr_mensajes set anulado_en = now(), anulado_por = left(p_usuario, 60) where origen_id = m.id and anulado_en is null;
  else
    if v_texto = '' and m.voz_seg is not null then v_texto := 'Mensaje de voz'; end if;
    if v_texto = '' then raise exception 'Escribe el mensaje.'; end if;
    if length(v_texto) > 300 then raise exception 'El mensaje no puede pasar de 300 letras.'; end if;
    update public.dr_mensajes_piloto set texto = v_texto, urgente = coalesce(p_urgente, urgente), editado_en = now(), editado_por = p_usuario where id = m.id returning * into m;
    update public.dr_mensajes set texto = m.texto, prioridad = case when m.urgente then 'EMERGENCIA' else 'NORMAL' end where origen_id = m.id and anulado_en is null;
  end if;
  return jsonb_build_object('ok', true, 'id', m.id, 'destino', m.destino, 'localidad', m.localidad_id);
end;
$$;

-- ---------- Con el enlace personal ----------
drop function if exists public.dr_marcaje_redactar(text, text, text, uuid, bigint, boolean);
create or replace function public.dr_marcaje_redactar(p_token text, p_destino text, p_texto text, p_clave uuid, p_punto bigint default null, p_urgente boolean default false,
  p_voz text default null, p_voz_tipo text default null, p_voz_seg integer default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v bigint := public.dr_celular_rutero(p_token);
begin
  if v is null then return jsonb_build_object('ok', false); end if;
  return public.dr_piloto_enviar_voz(v, null, false, p_destino, p_punto, p_texto, p_urgente, p_clave, p_voz, p_voz_tipo, p_voz_seg);
end;
$$;
create or replace function public.dr_marcaje_cambiar(p_token text, p_id bigint, p_texto text default null, p_urgente boolean default null, p_anular boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v bigint := public.dr_celular_rutero(p_token);
begin
  if v is null then return jsonb_build_object('ok', false); end if;
  if not exists (select 1 from public.dr_mensajes_piloto where id = p_id and rutero_id = v) then raise exception 'No se encontró el mensaje.'; end if;
  return public.dr_piloto_cambiar(p_id, 'ENLACE PERSONAL', p_texto, p_urgente, coalesce(p_anular, false));
end;
$$;

-- ---------- Con usuario del sistema ----------
-- A nombre de quién escribe: la persona ligada al usuario, o la que elija un administrador.
create or replace function public.dr_mi_rutero_como(p_localidad bigint, p_rutero bigint) returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare v bigint := public.dr_mi_rutero(p_localidad);
begin
  if p_rutero is null or p_rutero = v then return v; end if;
  if not public.usuario_activo() or not public.puede_editar_catalogos() then raise exception 'No tienes permiso para escribir a nombre de otro piloto.'; end if;
  select id into v from public.dr_ruteros where id = p_rutero and activo and localidad_id = p_localidad;
  if v is null then raise exception 'Elige un piloto activo de esta empresa.'; end if;
  return v;
end;
$$;
drop function if exists public.dr_mi_redactar_datos(bigint);
create or replace function public.dr_mi_redactar_datos(p_localidad bigint, p_rutero bigint default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v bigint := public.dr_mi_rutero_como(p_localidad, p_rutero); v_per jsonb;
begin
  if public.usuario_activo() and public.puede_editar_catalogos() then
    select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by nombre), '[]'::jsonb) into v_per from public.dr_ruteros where localidad_id = p_localidad and activo;
  end if;
  return case when v is null then jsonb_build_object('ok', false) else public.dr_piloto_datos(v, true) end || case when v_per is null then '{}'::jsonb else jsonb_build_object('personas', v_per) end;
end;
$$;
drop function if exists public.dr_mi_redactar(bigint, text, text, uuid, bigint, boolean);
create or replace function public.dr_mi_redactar(p_localidad bigint, p_destino text, p_texto text, p_clave uuid, p_punto bigint default null, p_urgente boolean default false,
  p_rutero bigint default null, p_voz text default null, p_voz_tipo text default null, p_voz_seg integer default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v bigint := public.dr_mi_rutero_como(p_localidad, p_rutero);
begin
  if v is null then raise exception 'Elige el piloto que envía el mensaje.'; end if;
  return public.dr_piloto_enviar_voz(v, public.dr_geo_usuario(), true, p_destino, p_punto, p_texto, p_urgente, p_clave, p_voz, p_voz_tipo, p_voz_seg);
end;
$$;
create or replace function public.dr_mi_cambiar(p_id bigint, p_texto text default null, p_urgente boolean default null, p_anular boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.dr_mensaje_piloto_mio(p_id) then raise exception 'Solo quien escribió el mensaje puede cambiarlo.'; end if;
  return public.dr_piloto_cambiar(p_id, public.dr_geo_usuario(), p_texto, p_urgente, coalesce(p_anular, false));
end;
$$;
create or replace function public.dr_mensaje_piloto_voz(p_id bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('tipo', a.tipo, 'datos', replace(encode(a.datos, 'base64'), E'\n', ''))
  from public.dr_mensajes_piloto_voz a join public.dr_mensajes_piloto m on m.id = a.mensaje_id where m.id = p_id and public.dr_ve_mensaje_piloto(m.rutero_id)
$$;
create or replace function public.dr_mensaje_piloto_atender(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para atender mensajes.'; end if;
  update public.dr_mensajes_piloto set atendido_en = now(), atendido_por = public.dr_geo_usuario() where id = p_id and atendido_en is null and anulado_en is null;
end;
$$;

revoke all on function public.dr_mensaje_piloto_abierto(bigint), public.dr_mensaje_piloto_mio(bigint), public.dr_piloto_datos(bigint, boolean), public.dr_piloto_enviar_voz(bigint, text, boolean, text, bigint, text, boolean, uuid, text, text, integer),
  public.dr_piloto_cambiar(bigint, text, text, boolean, boolean), public.dr_mi_rutero_como(bigint, bigint) from public, anon, authenticated;
revoke all on function public.dr_mi_redactar_datos(bigint, bigint), public.dr_mi_redactar(bigint, text, text, uuid, bigint, boolean, bigint, text, text, integer), public.dr_mi_cambiar(bigint, text, boolean, boolean), public.dr_mensaje_piloto_voz(bigint), public.dr_mensaje_piloto_atender(bigint) from public, anon;
grant execute on function public.dr_mi_redactar_datos(bigint, bigint), public.dr_mi_redactar(bigint, text, text, uuid, bigint, boolean, bigint, text, text, integer), public.dr_mi_cambiar(bigint, text, boolean, boolean), public.dr_mensaje_piloto_voz(bigint), public.dr_mensaje_piloto_atender(bigint) to authenticated;
revoke all on function public.dr_marcaje_redactar(text, text, text, uuid, bigint, boolean, text, text, integer), public.dr_marcaje_cambiar(text, bigint, text, boolean, boolean) from public;
grant execute on function public.dr_marcaje_redactar(text, text, text, uuid, bigint, boolean, text, text, integer), public.dr_marcaje_cambiar(text, bigint, text, boolean, boolean) to anon, authenticated;

notify pgrst, 'reload schema';
select 'Listo: Mensajes de Pilotos ya se puede escribir, modificar, anular y grabar con la voz' as resultado;
