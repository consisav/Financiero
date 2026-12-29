-- =============================================================================
-- 725 · Canalización Clientes: mensajes de WhatsApp con el número de la empresa
--   Lo que escribe la persona entra solo al Contact center y se contesta desde el
--   mismo cuadro. La Edge Function «canalizacion-whatsapp» habla con Meta; las
--   claves viven en los secretos de Supabase. Queda apagado hasta que un
--   administrador lo active en Central telefónica, Configuración.
-- Se puede repetir: no borra datos. Requiere el 722 y el 723.
-- =============================================================================

-- ===== Parte 1 · Tablas =====
alter table public.can_wa_central add column if not exists mensajes boolean not null default false;
-- Datos de WhatsApp de cada conversación. Solo los escriben las funciones: de aquí salen el destinatario y el archivo.
create table if not exists public.can_wa_mensajes (
  conversacion_id bigint primary key references public.can_conversaciones(id) on delete cascade, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  numero_id text not null, telefono text, usuario text, wamid text unique, entrante boolean not null, estado text check (estado in ('ENVIANDO', 'ENVIADO', 'ENTREGADO', 'LEIDO', 'FALLO')), error text,
  media text, media_tipo text, media_nombre text, ruta text, creado_en timestamptz not null default now(), check (telefono is not null or usuario is not null)
);
create index if not exists can_wa_mensajes_loc on public.can_wa_mensajes (localidad_id, conversacion_id);
create index if not exists can_wa_mensajes_organizacion_id on public.can_wa_mensajes (organizacion_id);
create index if not exists can_wa_mensajes_telefono on public.can_wa_mensajes (numero_id, telefono) where telefono is not null;
create index if not exists can_wa_mensajes_usuario on public.can_wa_mensajes (numero_id, usuario) where usuario is not null;
drop trigger if exists a_preparar on public.can_wa_mensajes;
create trigger a_preparar before insert or update on public.can_wa_mensajes for each row execute function public.can_preparar();
alter table public.can_wa_mensajes enable row level security;
revoke all on public.can_wa_mensajes from public, anon, authenticated;
grant select on public.can_wa_mensajes to authenticated;
drop policy if exists "leer" on public.can_wa_mensajes;
create policy "leer" on public.can_wa_mensajes for select to authenticated using (organizacion_id = any ((select public.can_orgs(false))::bigint[]) and exists (select 1 from public.can_conversaciones c where c.id = can_wa_mensajes.conversacion_id));

-- El aviso de Meta llega sin sesión: ahí el usuario ya se comprobó al elegirlo (misma función del 723).
create or replace function public.can_conversacion_usuario() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if (select auth.uid()) is null or (tg_op = 'UPDATE' and new.perfil_id is not distinct from old.perfil_id) then return new; end if;
  if new.perfil_id is not null and not exists (select 1 from jsonb_array_elements(public.can_responsables(new.localidad_id)) x where (x ->> 'id')::uuid = new.perfil_id) then raise exception 'El usuario no es de esta empresa.'; end if;
  return new;
end $$;

-- ===== Parte 2 · Lo que usa el equipo =====
create or replace function public.can_wa_msj_ver(p_loc bigint) returns boolean
language plpgsql stable security definer set search_path to '' as $$
begin
  perform public.can_tel_permiso(p_loc); return coalesce((select mensajes from public.can_wa_central where localidad_id = p_loc), false);
end $$;
create or replace function public.can_wa_msj_activar(p_loc bigint, p_si boolean) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform public.can_wa_permiso(p_loc); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede configurar WhatsApp.' using errcode = '42501'; end if;
  update public.can_wa_central set mensajes = coalesce(p_si, false) where localidad_id = p_loc; if not found then raise exception 'Primero guarda el identificador del número.'; end if;
end $$;
-- Prepara una respuesta. Meta solo deja escribir libremente durante 24 horas desde el último mensaje de la persona.
create or replace function public.can_wa_msj_crear(p_loc bigint, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare w public.can_wa_central; m public.can_wa_mensajes; k bigint := (p ->> 'contacto')::bigint; u uuid := (p ->> 'perfil')::uuid; t text := btrim(coalesce(p ->> 'texto', '')); v bigint := (p ->> 'trato')::bigint; c bigint;
begin
  perform public.can_wa_permiso(p_loc); select * into w from public.can_wa_central where localidad_id = p_loc and mensajes;
  if w.id is null then raise exception 'Los mensajes de WhatsApp de la empresa todavía no están activados.'; end if;
  if t = '' then raise exception 'Escribe el mensaje.'; end if; if length(t) > 4096 then raise exception 'El mensaje es muy largo: son 4,096 letras como máximo.'; end if;
  if num_nonnulls(k, u) <> 1 then raise exception 'Elige a la persona.'; end if;
  select x.* into m from public.can_wa_mensajes x join public.can_conversaciones y on y.id = x.conversacion_id where x.localidad_id = p_loc and x.numero_id = w.numero_id and x.entrante and (y.contacto_id = k or y.perfil_id = u) order by x.creado_en desc, x.conversacion_id desc limit 1;
  if m.conversacion_id is null or m.creado_en < now() - interval '24 hours' then raise exception 'Pasaron más de 24 horas desde su último mensaje al WhatsApp de la empresa. Usa «Enviar con mi WhatsApp» o espera a que escriba.'; end if;
  if v is not null and not exists (select 1 from public.can_tratos where id = v and localidad_id = p_loc and contacto_id = k) then v := null; end if;
  insert into public.can_conversaciones (localidad_id, contacto_id, perfil_id, trato_id, canal, direccion, texto, atendida) values (p_loc, k, u, v, 'WHATSAPP', 'SALIENTE', t, true) returning id into c;
  insert into public.can_wa_mensajes (conversacion_id, localidad_id, numero_id, telefono, usuario, entrante, estado) values (c, p_loc, w.numero_id, m.telefono, m.usuario, false, 'ENVIANDO');
  return jsonb_build_object('id', c, 'numero_id', w.numero_id, 'telefono', m.telefono, 'usuario', m.usuario);
end $$;
-- Con los permisos de quien lo pide: solo ve archivos de las conversaciones que puede leer.
create or replace function public.can_wa_msj_archivo(p_id bigint) returns jsonb
language sql stable set search_path to '' as $$
  select jsonb_build_object('id', conversacion_id, 'org', organizacion_id, 'media', media, 'tipo', media_tipo, 'nombre', media_nombre, 'ruta', ruta) from public.can_wa_mensajes where conversacion_id = p_id and media is not null;
$$;

-- ===== Parte 3 · Lo que informa Meta (solo la Edge Function, con la llave del servidor) =====
-- Guarda un mensaje recibido. Repetirlo no lo duplica. Devuelve los datos del archivo por descargar, si trae uno.
create or replace function public.can_wa_msj_recibir(p_numero_id text, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare t text := nullif(regexp_replace(coalesce(p ->> 'telefono', ''), '\D', '', 'g'), ''); us text := nullif(left(btrim(coalesce(p ->> 'usuario', '')), 200), ''); wm text := nullif(p ->> 'wamid', ''); w public.can_wa_central; a public.can_conversaciones; k bigint; u uuid; v bigint; c bigint; f timestamptz := least(now(), coalesce(to_timestamp((p ->> 'hora')::bigint), now())); n text;
begin
  if wm is null or (t is null and us is null) then return null; end if;
  perform pg_advisory_xact_lock(hashtext('can_wa_msj'), hashtext(coalesce(us, t)));
  if exists (select 1 from public.can_wa_mensajes where wamid = wm) then return null; end if;
  -- Si varias empresas comparten el número, sigue en la que ya conversaba con esa persona.
  select w1.* into w from public.can_wa_central w1 left join lateral (select max(m.conversacion_id) z from public.can_wa_mensajes m where m.localidad_id = w1.localidad_id and m.numero_id = p_numero_id and (m.telefono = t or m.usuario = us)) q on true
   where w1.numero_id = p_numero_id and w1.mensajes order by q.z desc nulls last, w1.id limit 1;
  if w.id is null then return null; end if;
  select y.* into a from public.can_wa_mensajes m join public.can_conversaciones y on y.id = m.conversacion_id where m.localidad_id = w.localidad_id and (m.usuario = us or m.telefono = t) order by m.conversacion_id desc limit 1;
  k := a.contacto_id; u := a.perfil_id;
  if k is null and u is null and t is not null then
    select x.id into k from public.can_contactos x where x.localidad_id = w.localidad_id and x.activo and public.can_wa_telefono(x.telefono) = t order by x.id limit 1;
    if k is null then
      select x.id into u from public.perfiles x where x.activo and public.can_wa_telefono(x.telefono) = t and (x.organizacion_id = w.organizacion_id or exists (select 1 from public.perfil_empresas e where e.perfil_id = x.id and e.activo and e.localidad_id = w.localidad_id)) order by x.id limit 1;
    end if;
  end if;
  if k is null and u is null then
    n := coalesce(nullif(left(btrim(coalesce(p ->> 'nombre', '')), 120), ''), case when t is not null then 'WhatsApp ' || t else 'Contacto de WhatsApp' end);
    insert into public.can_contactos (localidad_id, nombre, telefono, origen) values (w.localidad_id, n, case when t like '502________' then substr(t, 4) when t is not null then '+' || t end, 'WHATSAPP') returning id into k;
  end if;
  if k is not null then select id into v from public.can_tratos where contacto_id = k and localidad_id = w.localidad_id and estado = 'ABIERTO' order by id desc limit 1; end if;
  insert into public.can_conversaciones (localidad_id, contacto_id, perfil_id, trato_id, canal, direccion, texto, atendida) values (w.localidad_id, k, u, v, 'WHATSAPP', 'ENTRANTE', coalesce(nullif(left(btrim(coalesce(p ->> 'texto', '')), 20000), ''), 'Mensaje sin texto'), coalesce((p ->> 'atendida')::boolean, false)) returning id into c;
  insert into public.can_wa_mensajes (conversacion_id, localidad_id, numero_id, telefono, usuario, wamid, entrante, media, media_tipo, media_nombre, creado_en) values (c, w.localidad_id, p_numero_id, t, us, wm, true, nullif(p ->> 'media', ''), left(p ->> 'media_tipo', 120), left(p ->> 'media_nombre', 200), f);
  if nullif(p ->> 'media', '') is null then return null; end if;
  return jsonb_build_object('id', c, 'org', w.organizacion_id, 'media', p ->> 'media', 'tipo', p ->> 'media_tipo', 'nombre', p ->> 'media_nombre', 'ruta', null);
end $$;
-- Resultado de un envío. Los avisos pueden llegar repetidos o en desorden: el estado nunca retrocede.
create or replace function public.can_wa_msj_enviado(p_id bigint, p_wamid text, p_error text) returns void
language plpgsql security definer set search_path to '' as $$
begin
  update public.can_wa_mensajes set wamid = coalesce(p_wamid, wamid), error = left(p_error, 300), estado = case when p_error is not null then 'FALLO' when estado = 'ENVIANDO' then 'ENVIADO' else estado end where conversacion_id = p_id and not entrante;
  -- Al contestar, lo que estaba por atender de esa persona queda atendido.
  if p_error is null then update public.can_conversaciones x set atendida = true from public.can_conversaciones y where y.id = p_id and x.localidad_id = y.localidad_id and (x.contacto_id = y.contacto_id or x.perfil_id = y.perfil_id) and x.id < y.id and not x.atendida; end if;
end $$;
create or replace function public.can_wa_msj_estado(p_wamid text, p_estado text, p_error text default null) returns void
language plpgsql security definer set search_path to '' as $$
declare o text[] := '{ENVIANDO,ENVIADO,ENTREGADO,LEIDO}'; e text := case lower(coalesce(p_estado, '')) when 'sent' then 'ENVIADO' when 'delivered' then 'ENTREGADO' when 'read' then 'LEIDO' when 'played' then 'LEIDO' when 'failed' then 'FALLO' end;
begin
  if e is null then return; end if;
  update public.can_wa_mensajes set estado = e, error = case when e = 'FALLO' then left(coalesce(p_error, 'Meta no pudo entregarlo.'), 300) end
   where wamid = p_wamid and not entrante and estado <> 'FALLO' and (case when e = 'FALLO' then estado in ('ENVIANDO', 'ENVIADO') else array_position(o, e) > array_position(o, estado) end);
end $$;
create or replace function public.can_wa_msj_ruta(p_id bigint, p_ruta text) returns void
language sql security definer set search_path to '' as $$ update public.can_wa_mensajes set ruta = p_ruta where conversacion_id = p_id and media is not null; $$;

do $$ declare f text; begin
  foreach f in array array['can_wa_msj_ver(bigint)', 'can_wa_msj_activar(bigint, boolean)', 'can_wa_msj_crear(bigint, jsonb)', 'can_wa_msj_archivo(bigint)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
  foreach f in array array['can_wa_msj_recibir(text, jsonb)', 'can_wa_msj_enviado(bigint, text, text)', 'can_wa_msj_estado(text, text, text)', 'can_wa_msj_ruta(bigint, text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $$;

notify pgrst, 'reload schema';
select 'Script 725 aplicado: mensajes de WhatsApp de Canalización Clientes' as resultado;
