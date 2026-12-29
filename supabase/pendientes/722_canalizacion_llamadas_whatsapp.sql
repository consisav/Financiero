-- =============================================================================
-- 722 · Canalización Clientes: llamar por WhatsApp desde la central
--   Usa la API de llamadas de WhatsApp (Meta). La Edge Function
--   «canalizacion-whatsapp» habla con Meta; las claves viven en los secretos de
--   Supabase y no se guardan aquí. Queda apagado hasta que un administrador
--   escriba el identificador del número y lo active.
-- Se puede repetir: no borra datos. Requiere el 720 y el 721.
-- =============================================================================

-- ===== Parte 1 · Tablas =====
create table if not exists public.can_wa_central (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null unique references public.localidades(id),
  activo boolean not null default false, numero_id text not null check (numero_id ~ '^[0-9]{5,25}$'), numero text check (numero is null or numero ~ '^[0-9]{8,15}$')
);
create index if not exists can_wa_central_organizacion_id on public.can_wa_central (organizacion_id);
drop trigger if exists a_preparar on public.can_wa_central;
create trigger a_preparar before insert or update on public.can_wa_central for each row execute function public.can_preparar();
alter table public.can_wa_central enable row level security;
revoke all on public.can_wa_central from public, anon, authenticated;
drop policy if exists "leer" on public.can_wa_central;
create policy "leer" on public.can_wa_central for select to authenticated using (organizacion_id = any ((select public.can_orgs(false))::bigint[]));

alter table public.can_llamadas add column if not exists wa_numero_id text, add column if not exists wa_telefono text, add column if not exists wa_llamada text, add column if not exists wa_cerrada boolean not null default false;
create unique index if not exists can_llamadas_wa_llamada on public.can_llamadas (wa_llamada) where wa_llamada is not null;
alter table public.can_llamadas drop constraint if exists can_llamadas_tipo_check;
alter table public.can_llamadas add constraint can_llamadas_tipo_check check (tipo in ('INTERNA', 'WEB', 'SIMULADA', 'WHATSAPP'));
-- La voz de WhatsApp queda unida al equipo que llamó: no se transfiere a otra extensión.
alter table public.can_llamadas drop constraint if exists can_llamadas_wa_sin_transferir;
alter table public.can_llamadas add constraint can_llamadas_wa_sin_transferir check (tipo <> 'WHATSAPP' or destino_id is null);

-- ===== Parte 2 · Fin de la llamada (reemplaza la del 720) =====
create or replace function public.can_tel_fin(p_id bigint, p_resultado text) returns void
language plpgsql security definer set search_path to '' as $$
declare l public.can_llamadas; s integer; x text; v_wa boolean;
begin
  select * into l from public.can_llamadas where id = p_id and estado <> 'TERMINADA' for update; if l.id is null then return; end if;
  update public.can_llamadas set estado = 'TERMINADA', resultado = p_resultado, fin = now(), oferta = null, respuesta = null where id = p_id;
  if l.contacto_id is not null then
    v_wa := l.tipo = 'WHATSAPP'; s := round(extract(epoch from now() - l.contestada_en));
    x := case when v_wa then 'Llamada por WhatsApp de ' || coalesce(public.can_tel_nombre(l.origen_id), 'el equipo') || case p_resultado when 'CONTESTADA' then '. Duró ' || s / 60 || ' min ' || s % 60 || ' s.' when 'RECHAZADA' then ': la rechazó.' else ': sin contestar.' end
      when p_resultado = 'CONTESTADA' then 'Llamada desde la web, atendida por ' || coalesce(public.can_tel_nombre(l.destino_id), 'el equipo') || '. Duró ' || s / 60 || ' min ' || s % 60 || ' s.'
      when p_resultado = 'ABANDONADA' then 'Llamada desde la web: colgó antes de que le contestaran.' else 'Llamada desde la web sin contestar. Hay que devolverla.' end || case when l.opcion is not null and not v_wa then ' Opción: ' || l.opcion || '.' else '' end;
    insert into public.can_conversaciones (localidad_id, contacto_id, trato_id, canal, direccion, texto, atendida) values (l.localidad_id, l.contacto_id, l.trato_id, 'LLAMADA', case when v_wa then 'SALIENTE' else 'ENTRANTE' end, x, v_wa or p_resultado = 'CONTESTADA');
  end if;
  perform public.can_tel_avisar(l);
end $$;

-- ===== Parte 3 · Lo que usa el equipo =====
create or replace function public.can_wa_telefono(p text) returns text
language sql immutable set search_path to '' as $$ select case when length(d) = 8 then '502' || d when length(d) between 10 and 15 then d end from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') d) t; $$;
create or replace function public.can_wa_permiso(p_loc bigint) returns void
language plpgsql stable security definer set search_path to '' as $$
begin
  if (select auth.uid()) is null or not exists (select 1 from public.localidades where id = p_loc and organizacion_id = any (public.can_orgs(true))) then raise exception 'Tu rol no permite llamar por WhatsApp en esta empresa.' using errcode = '42501'; end if;
end $$;
create or replace function public.can_wa_ver(p_loc bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  perform public.can_wa_permiso(p_loc);
  return (select jsonb_build_object('activo', activo, 'numero', numero, 'numero_id', numero_id) from public.can_wa_central where localidad_id = p_loc);
end $$;
create or replace function public.can_wa_guardar(p_loc bigint, p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare v_id text := regexp_replace(coalesce(p ->> 'numero_id', ''), '\s', '', 'g'); v_n text := public.can_wa_telefono(p ->> 'numero');
begin
  perform public.can_wa_permiso(p_loc); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede configurar WhatsApp.' using errcode = '42501'; end if;
  if v_id !~ '^[0-9]{5,25}$' then raise exception 'El identificador del número son solo dígitos. Está en el panel de Meta como «Phone number ID».'; end if;
  if nullif(btrim(p ->> 'numero'), '') is not null and v_n is null then raise exception 'El número de WhatsApp no es válido. Escríbelo con código de país.'; end if;
  insert into public.can_wa_central (localidad_id, numero_id, numero, activo) values (p_loc, v_id, v_n, coalesce((p ->> 'activo')::boolean, false))
    on conflict (localidad_id) do update set numero_id = excluded.numero_id, numero = excluded.numero, activo = excluded.activo;
end $$;
-- A quién se llama: un contacto de la empresa (con su teléfono guardado) o una persona del equipo (con el número escrito).
create or replace function public.can_wa_destino(p_loc bigint, p jsonb) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare w public.can_wa_central; t text; c bigint := (p ->> 'contacto')::bigint;
begin
  perform public.can_wa_permiso(p_loc); select * into w from public.can_wa_central where localidad_id = p_loc and activo;
  if w.id is null then raise exception 'Las llamadas directas por WhatsApp todavía no están activadas en esta empresa.'; end if;
  if c is not null then select public.can_wa_telefono(telefono) into t from public.can_contactos where id = c and localidad_id = p_loc;
  elsif exists (select 1 from jsonb_array_elements(public.can_responsables(p_loc)) r where r ->> 'id' = p ->> 'perfil') then t := public.can_wa_telefono(p ->> 'telefono'); end if;
  if t is null then raise exception 'El número de WhatsApp no es válido.'; end if;
  if t = w.numero then raise exception 'Ese es el mismo número de la central.'; end if;
  return jsonb_build_object('numero_id', w.numero_id, 'telefono', t, 'numero', w.numero);
end $$;
create or replace function public.can_wa_iniciar(p_loc bigint, p_disp uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare u uuid := (select auth.uid()); d jsonb := public.can_wa_destino(p_loc, p); c smallint; r public.can_llamadas; k bigint := (p ->> 'contacto')::bigint; v bigint := (p ->> 'trato')::bigint; n text;
begin
  perform public.can_tel_limpiar(p_loc); c := public.can_tel_canal(p_loc);
  if public.can_tel_ocupada(p_loc, u) then return jsonb_build_object('error', 'Ya tienes una llamada en curso.'); end if;
  if c is null then return jsonb_build_object('error', 'Todas las líneas están ocupadas.'); end if;
  n := case when k is not null then (select nombre from public.can_contactos where id = k) else public.can_tel_nombre((p ->> 'perfil')::uuid) end;
  if v is not null and not exists (select 1 from public.can_tratos where id = v and localidad_id = p_loc and contacto_id = k) then v := null; end if;
  insert into public.can_llamadas (localidad_id, canal, tipo, origen_id, origen_disp, contacto_id, trato_id, opcion, wa_numero_id, wa_telefono) values (p_loc, c, 'WHATSAPP', u, p_disp, k, v, left(n, 120), d ->> 'numero_id', d ->> 'telefono') returning * into r;
  return jsonb_build_object('id', r.id, 'token', r.token, 'canal', c);
end $$;
-- Datos de la llamada propia, para que la Edge Function la marque o la cuelgue en Meta.
create or replace function public.can_wa_llamada(p_id bigint, p_disp uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('estado', estado, 'numero_id', wa_numero_id, 'telefono', wa_telefono, 'llamada', wa_llamada, 'cerrada', wa_cerrada) from public.can_llamadas
   where id = p_id and tipo = 'WHATSAPP' and origen_id = (select auth.uid()) and origen_disp = p_disp and creado_en > now() - interval '6 hours';
$$;

-- ===== Parte 4 · Lo que informa Meta (solo la Edge Function, con la llave del servidor) =====
create or replace function public.can_wa_marcada(p_id bigint, p_llamada text) returns text
language plpgsql security definer set search_path to '' as $$
declare v text;
begin
  update public.can_llamadas set wa_llamada = p_llamada where id = p_id and tipo = 'WHATSAPP' and (wa_llamada is null or wa_llamada = p_llamada) returning estado into v; return v;
end $$;
-- Devuelve true cuando la llamada ya terminó aquí y hay que colgarla en Meta.
create or replace function public.can_wa_evento(p_numero_id text, p_llamada text, p_telefono text, p_evento text, p_sdp text default null, p_segundos integer default null) returns boolean
language plpgsql security definer set search_path to '' as $$
declare l public.can_llamadas; e text := upper(coalesce(p_evento, ''));
begin
  select * into l from public.can_llamadas where wa_llamada = p_llamada for update;
  if l.id is null then
    -- El aviso puede llegar antes de que se guarde el identificador de la llamada.
    select * into l from public.can_llamadas where tipo = 'WHATSAPP' and wa_llamada is null and wa_numero_id = p_numero_id and wa_telefono = regexp_replace(coalesce(p_telefono, ''), '\D', '', 'g') and creado_en > now() - interval '2 minutes' order by id desc limit 1 for update;
    if l.id is null then return false; end if;
    update public.can_llamadas set wa_llamada = p_llamada where id = l.id;
  end if;
  if e = 'TERMINATE' then update public.can_llamadas set wa_cerrada = true where id = l.id; end if;
  if l.estado = 'TERMINADA' then return e <> 'TERMINATE' and e <> 'REJECTED' and not l.wa_cerrada; end if;
  if e = 'CONNECT' and length(p_sdp) between 20 and 30000 then update public.can_llamadas set respuesta = p_sdp where id = l.id;
  elsif e = 'RINGING' then update public.can_llamadas set timbra_en = now() + interval '15 seconds' where id = l.id and estado = 'TIMBRANDO';
  elsif e = 'ACCEPTED' then update public.can_llamadas set estado = 'EN_CURSO', contestada_en = coalesce(contestada_en, now()) where id = l.id;
  elsif e = 'REJECTED' then perform public.can_tel_fin(l.id, 'RECHAZADA'); return false;
  elsif e = 'TERMINATE' then
    if l.contestada_en is null and p_segundos > 0 then update public.can_llamadas set contestada_en = now() - make_interval(secs => p_segundos) where id = l.id; l.contestada_en := now(); end if;
    perform public.can_tel_fin(l.id, case when l.contestada_en is null then 'PERDIDA' else 'CONTESTADA' end); return false;
  end if;
  perform public.can_tel_avisar(l); return false;
end $$;

do $$ declare f text; begin
  foreach f in array array['can_tel_fin(bigint, text)', 'can_wa_telefono(text)', 'can_wa_permiso(bigint)'] loop execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; end loop;
  foreach f in array array['can_wa_ver(bigint)', 'can_wa_guardar(bigint, jsonb)', 'can_wa_destino(bigint, jsonb)', 'can_wa_iniciar(bigint, uuid, jsonb)', 'can_wa_llamada(bigint, uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
  foreach f in array array['can_wa_marcada(bigint, text)', 'can_wa_evento(text, text, text, text, text, integer)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $$;

notify pgrst, 'reload schema';
select 'Script 722 aplicado: llamadas por WhatsApp de Canalización Clientes' as resultado;
