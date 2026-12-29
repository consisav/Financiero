-- =============================================================================
-- 720 · Canalización Clientes: central telefónica simulada (E1 de 30 canales)
--   Los celulares y computadoras del equipo funcionan como extensiones y el
--   cliente llama desde una página web. La voz va directa entre los equipos
--   (WebRTC); aquí solo se reparten canales, cola, transferencias y registro.
--   No llama a números telefónicos: para eso hace falta una troncal SIP.
-- Se puede repetir: no borra datos. Requiere el 717, el 718 y el 719.
-- =============================================================================

-- ===== Parte 1 · Tablas =====
create table if not exists public.can_tel_central (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null unique references public.localidades(id),
  token uuid not null default gen_random_uuid() unique, activo boolean not null default false, titulo text, saludo text, canales smallint not null default 30 check (canales between 1 and 30),
  -- [{"nombre": "Ventas", "personas": ["uuid", …]}]: sin personas, timbra a todas las que atienden la cola.
  opciones jsonb not null default '[]' check (jsonb_typeof(opciones) = 'array'), dias smallint[] not null default '{1,2,3,4,5}', desde time not null default '08:00', hasta time not null default '17:00',
  espera_max smallint not null default 120 check (espera_max between 20 and 600), turn_url text check (turn_url is null or turn_url ~ '^turns?:[^\s]+$'), turn_usuario text, turn_clave text
);
create table if not exists public.can_tel_extensiones (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  perfil_id uuid not null references public.perfiles(id) on delete cascade, numero smallint not null check (numero between 100 and 9999), atiende_cola boolean not null default true,
  no_molestar boolean not null default false, tema uuid not null default gen_random_uuid(), visto timestamptz, unique (localidad_id, perfil_id), unique (localidad_id, numero)
);
create table if not exists public.can_llamadas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  token uuid not null default gen_random_uuid() unique, canal smallint, tipo text not null check (tipo in ('INTERNA', 'WEB', 'SIMULADA')), estado text not null default 'TIMBRANDO' check (estado in ('TIMBRANDO', 'COLA', 'EN_CURSO', 'TERMINADA')),
  resultado text check (resultado in ('CONTESTADA', 'PERDIDA', 'RECHAZADA', 'ABANDONADA', 'OCUPADA', 'SIN_CANAL', 'SIMULADA')), opcion text, grupo uuid[], rechazos uuid[] not null default '{}',
  origen_id uuid references public.perfiles(id) on delete set null, destino_id uuid references public.perfiles(id) on delete set null, origen_disp uuid, destino_disp uuid,
  contacto_id bigint references public.can_contactos(id) on delete set null, trato_id bigint references public.can_tratos(id) on delete set null, ronda integer not null default 1, oferta text, respuesta text, transferencias smallint not null default 0,
  creado_en timestamptz not null default now(), timbra_en timestamptz not null default now(), contestada_en timestamptz, fin timestamptz, vence_en timestamptz, visto_origen timestamptz not null default now(), visto_destino timestamptz, huella text
);
-- Un canal solo puede llevar una llamada a la vez.
create unique index if not exists can_llamadas_canal_libre on public.can_llamadas (localidad_id, canal) where estado <> 'TERMINADA';
create index if not exists can_llamadas_loc on public.can_llamadas (localidad_id, creado_en);
create index if not exists can_llamadas_contacto_id on public.can_llamadas (contacto_id) where contacto_id is not null;
create index if not exists can_llamadas_trato_id on public.can_llamadas (trato_id) where trato_id is not null;
create index if not exists can_llamadas_origen_id on public.can_llamadas (origen_id) where origen_id is not null;
create index if not exists can_llamadas_destino_id on public.can_llamadas (destino_id) where destino_id is not null;
create index if not exists can_llamadas_organizacion_id on public.can_llamadas (organizacion_id);
create index if not exists can_tel_central_organizacion_id on public.can_tel_central (organizacion_id);
create index if not exists can_tel_extensiones_organizacion_id on public.can_tel_extensiones (organizacion_id);
create index if not exists can_tel_extensiones_perfil_id on public.can_tel_extensiones (perfil_id);

do $$ declare t text; begin
  foreach t in array array['can_tel_central', 'can_tel_extensiones', 'can_llamadas'] loop
    execute format('drop trigger if exists a_preparar on public.%I', t);
    execute format('create trigger a_preparar before insert or update on public.%I for each row execute function public.can_preparar()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('drop policy if exists "leer" on public.%I', t);
    execute format('create policy "leer" on public.%I for select to authenticated using (organizacion_id = any ((select public.can_orgs(false))::bigint[]))', t);
  end loop;
end $$;
-- Todo cambio pasa por las funciones. Del historial no se leen los datos de conexión ni las claves.
grant select (id, organizacion_id, localidad_id, canal, tipo, estado, resultado, opcion, origen_id, destino_id, contacto_id, trato_id, transferencias, creado_en, contestada_en, fin) on public.can_llamadas to authenticated;
drop policy if exists "alcance" on public.can_llamadas;
create policy "alcance" on public.can_llamadas as restrictive for select to authenticated using (localidad_id <> all ((select public.can_limitadas())::bigint[]) or origen_id = (select auth.uid()) or destino_id = (select auth.uid()));

-- ===== Parte 2 · Uso interno =====
create or replace function public.can_tel_permiso(p_loc bigint) returns void
language plpgsql stable security definer set search_path to '' as $$
begin
  if (select auth.uid()) is null or not exists (select 1 from public.localidades where id = p_loc and organizacion_id = any (public.can_orgs(false))) then raise exception 'Tu rol no permite usar la central de esta empresa.' using errcode = '42501'; end if;
end $$;
create or replace function public.can_tel_nombre(p_id uuid) returns text
language sql stable security definer set search_path to '' as $$ select coalesce(nullif(btrim(nombre), ''), usuario) from public.perfiles where id = p_id; $$;
create or replace function public.can_tel_ice(p_loc bigint) returns jsonb
language sql stable security definer set search_path to '' as $$
  select '[{"urls": "stun:stun.l.google.com:19302"}]'::jsonb || coalesce((select jsonb_build_array(jsonb_build_object('urls', turn_url, 'username', coalesce(turn_usuario, ''), 'credential', coalesce(turn_clave, ''))) from public.can_tel_central where localidad_id = p_loc and turn_url is not null), '[]');
$$;
create or replace function public.can_tel_abierta(c public.can_tel_central) returns boolean
language sql stable set search_path to '' as $$
  select c.activo and extract(isodow from now() at time zone 'America/Guatemala')::smallint = any (c.dias) and (now() at time zone 'America/Guatemala')::time between c.desde and c.hasta;
$$;
-- Aviso inmediato a los equipos (sin datos: cada uno consulta lo suyo). Si falla, la consulta periódica lo suple.
create or replace function public.can_tel_avisar(l public.can_llamadas) returns void
language plpgsql security definer set search_path to '' as $$
declare t uuid;
begin
  perform realtime.send('{}'::jsonb, 'cambio', 'tel:' || l.token, false);
  for t in select e.tema from public.can_tel_extensiones e where e.localidad_id = l.localidad_id and e.visto > now() - interval '100 seconds' and (e.perfil_id in (l.origen_id, l.destino_id) or (l.tipo = 'WEB' and l.estado <> 'EN_CURSO')) loop
    perform realtime.send('{}'::jsonb, 'cambio', 'tel:' || t, false);
  end loop;
exception when others then null;
end $$;
create or replace function public.can_tel_canal(p_loc bigint) returns smallint
language plpgsql security definer set search_path to '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('can_tel_canal'), p_loc::integer);
  return (select n from generate_series(1, coalesce((select canales from public.can_tel_central where localidad_id = p_loc), 30)) n where not exists (select 1 from public.can_llamadas l where l.localidad_id = p_loc and l.canal = n and l.estado <> 'TERMINADA') order by n limit 1);
end $$;
create or replace function public.can_tel_ocupada(p_loc bigint, p_perfil uuid) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.can_llamadas where localidad_id = p_loc and estado <> 'TERMINADA' and p_perfil in (origen_id, destino_id));
$$;
-- Termina la llamada y la deja en la historia del contacto. Las que nadie atendió quedan por atender en el Contact center.
-- Si el 722 ya se aplicó, se conserva su versión, que también cubre WhatsApp.
do $guarda$ begin if to_regclass('public.can_wa_central') is null then execute $f$
create or replace function public.can_tel_fin(p_id bigint, p_resultado text) returns void
language plpgsql security definer set search_path to '' as $$
declare l public.can_llamadas; s integer; x text;
begin
  select * into l from public.can_llamadas where id = p_id and estado <> 'TERMINADA' for update; if l.id is null then return; end if;
  update public.can_llamadas set estado = 'TERMINADA', resultado = p_resultado, fin = now(), oferta = null, respuesta = null where id = p_id;
  if l.contacto_id is not null then
    s := round(extract(epoch from now() - l.contestada_en));
    x := case when p_resultado = 'CONTESTADA' then 'Llamada desde la web, atendida por ' || coalesce(public.can_tel_nombre(l.destino_id), 'el equipo') || '. Duró ' || s / 60 || ' min ' || s % 60 || ' s.'
      when p_resultado = 'ABANDONADA' then 'Llamada desde la web: colgó antes de que le contestaran.' else 'Llamada desde la web sin contestar. Hay que devolverla.' end || case when l.opcion is not null then ' Opción: ' || l.opcion || '.' else '' end;
    insert into public.can_conversaciones (localidad_id, contacto_id, trato_id, canal, direccion, texto, atendida) values (l.localidad_id, l.contacto_id, l.trato_id, 'LLAMADA', 'ENTRANTE', x, p_resultado = 'CONTESTADA');
  end if;
  perform public.can_tel_avisar(l);
end $$;
$f$; end if; end $guarda$;
-- Libera los canales de equipos que se desconectaron o dejaron de timbrar.
create or replace function public.can_tel_limpiar(p_loc bigint) returns void
language plpgsql security definer set search_path to '' as $$
declare l public.can_llamadas; m integer := coalesce((select espera_max from public.can_tel_central where localidad_id = p_loc), 120);
begin
  for l in select * from public.can_llamadas where localidad_id = p_loc and estado <> 'TERMINADA' for update skip locked loop
    if l.tipo = 'SIMULADA' then if l.vence_en < now() then perform public.can_tel_fin(l.id, 'SIMULADA'); end if;
    elsif l.visto_origen < now() - interval '45 seconds' then perform public.can_tel_fin(l.id, case when l.contestada_en is null then 'ABANDONADA' else 'CONTESTADA' end);
    elsif l.estado = 'EN_CURSO' and l.visto_destino < now() - interval '60 seconds' then perform public.can_tel_fin(l.id, 'CONTESTADA');
    elsif l.estado = 'TIMBRANDO' and l.timbra_en < now() - interval '35 seconds' then
      if l.tipo = 'WEB' then update public.can_llamadas set estado = 'COLA', destino_id = null, destino_disp = null, grupo = null, rechazos = '{}', timbra_en = now() where id = l.id returning * into l; perform public.can_tel_avisar(l); else perform public.can_tel_fin(l.id, 'PERDIDA'); end if;
    elsif l.estado = 'COLA' and l.timbra_en < now() - make_interval(secs => m) then perform public.can_tel_fin(l.id, 'PERDIDA'); end if;
  end loop;
end $$;

-- ===== Parte 3 · Softphone del equipo =====
create or replace function public.can_tel_conectar(p_loc bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare e public.can_tel_extensiones; u uuid := (select auth.uid());
begin
  perform public.can_tel_permiso(p_loc); perform pg_advisory_xact_lock(hashtext('can_tel_ext'), p_loc::integer);
  update public.can_tel_extensiones set visto = now() where localidad_id = p_loc and perfil_id = u returning * into e;
  if e.id is null then
    insert into public.can_tel_extensiones (localidad_id, perfil_id, numero, visto) values (p_loc, u, (select min(n) from generate_series(101, 9999) n where not exists (select 1 from public.can_tel_extensiones x where x.localidad_id = p_loc and x.numero = n)), now()) returning * into e;
  end if;
  return jsonb_build_object('numero', e.numero, 'tema', e.tema, 'cola', e.atiende_cola, 'no_molestar', e.no_molestar, 'ice', public.can_tel_ice(p_loc));
end $$;
create or replace function public.can_tel_ajustar(p_loc bigint, p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform public.can_tel_permiso(p_loc);
  update public.can_tel_extensiones set atiende_cola = coalesce((p ->> 'cola')::boolean, atiende_cola), no_molestar = coalesce((p ->> 'no_molestar')::boolean, no_molestar), visto = case when (p ->> 'salir')::boolean then null else now() end where localidad_id = p_loc and perfil_id = (select auth.uid());
end $$;
create or replace function public.can_tel_numero(p_loc bigint, p_perfil uuid, p_numero integer) returns void
language plpgsql security definer set search_path to '' as $$
begin
  perform public.can_tel_permiso(p_loc); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cambiar las extensiones.' using errcode = '42501'; end if;
  if p_numero is null or p_numero not between 100 and 9999 then raise exception 'La extensión debe estar entre 100 y 9999.'; end if;
  if exists (select 1 from public.can_tel_extensiones where localidad_id = p_loc and numero = p_numero and perfil_id <> p_perfil) then raise exception 'Esa extensión ya la usa otra persona.'; end if;
  update public.can_tel_extensiones set numero = p_numero where localidad_id = p_loc and perfil_id = p_perfil; if not found then raise exception 'Esa persona todavía no ha conectado su teléfono.'; end if;
end $$;
create or replace function public.can_tel_personas(p_loc bigint) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.perfil_id, 'numero', e.numero, 'nombre', public.can_tel_nombre(e.perfil_id), 'cola', e.atiende_cola,
    'estado', case when e.visto is null or e.visto < now() - interval '100 seconds' then 'DESCONECTADA' when public.can_tel_ocupada(p_loc, e.perfil_id) then 'OCUPADA' when e.no_molestar then 'NO_MOLESTAR' else 'LIBRE' end) order by e.numero), '[]') from public.can_tel_extensiones e where e.localidad_id = p_loc;
$$;
-- Lo que cada equipo consulta: su llamada, las que le timbran y sus compañeros.
create or replace function public.can_tel_latido(p_loc bigint, p_disp uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare u uuid := (select auth.uid()); e public.can_tel_extensiones; l public.can_llamadas; v_mia jsonb; v_ent jsonb := '[]';
begin
  perform public.can_tel_permiso(p_loc); perform public.can_tel_limpiar(p_loc);
  update public.can_tel_extensiones set visto = now() where localidad_id = p_loc and perfil_id = u and (visto is null or visto < now() - interval '15 seconds');
  select * into e from public.can_tel_extensiones where localidad_id = p_loc and perfil_id = u;
  update public.can_llamadas set visto_origen = case when origen_disp = p_disp then now() else visto_origen end, visto_destino = case when destino_disp = p_disp then now() else visto_destino end
    where localidad_id = p_loc and estado <> 'TERMINADA' and ((origen_disp = p_disp and origen_id = u) or (destino_disp = p_disp and destino_id = u)) returning * into l;
  if l.id is not null then
    v_mia := jsonb_build_object('id', l.id, 'token', l.token, 'canal', l.canal, 'tipo', l.tipo, 'estado', l.estado, 'ronda', l.ronda, 'rol', case when l.origen_disp = p_disp then 'ORIGEN' else 'DESTINO' end, 'contestada_en', l.contestada_en, 'contacto_id', l.contacto_id, 'trato_id', l.trato_id, 'opcion', l.opcion,
      'con', case when l.origen_disp = p_disp then public.can_tel_nombre(l.destino_id) else coalesce(public.can_tel_nombre(l.origen_id), (select nombre from public.can_contactos where id = l.contacto_id)) end, 'oferta', case when l.destino_disp = p_disp then l.oferta end, 'respuesta', case when l.origen_disp = p_disp then l.respuesta end);
  elsif not coalesce(e.no_molestar, true) and not exists (select 1 from public.can_llamadas x where x.localidad_id = p_loc and x.estado <> 'TERMINADA' and (x.origen_id = u or (x.destino_id = u and x.destino_disp is not null))) then
    select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'canal', x.canal, 'opcion', x.opcion, 'transferida', x.transferencias > 0, 'desde', x.creado_en, 'de', coalesce(public.can_tel_nombre(x.origen_id), (select nombre from public.can_contactos where id = x.contacto_id)), 'telefono', (select telefono from public.can_contactos where id = x.contacto_id)) order by x.estado = 'COLA', x.id), '[]') into v_ent
      from public.can_llamadas x where x.localidad_id = p_loc and x.oferta is not null and u <> all (x.rechazos) and ((x.estado = 'TIMBRANDO' and x.destino_id = u and x.destino_disp is null) or (x.estado = 'COLA' and ((x.grupo is null and e.atiende_cola) or u = any (x.grupo))));
  end if;
  return jsonb_build_object('mia', v_mia, 'entrantes', v_ent, 'personas', public.can_tel_personas(p_loc), 'cola', e.atiende_cola, 'no_molestar', e.no_molestar);
end $$;
create or replace function public.can_tel_llamar(p_loc bigint, p_disp uuid, p_numero integer) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare u uuid := (select auth.uid()); e public.can_tel_extensiones; c smallint; r public.can_llamadas; v text;
begin
  perform public.can_tel_permiso(p_loc); perform public.can_tel_limpiar(p_loc); c := public.can_tel_canal(p_loc);
  select * into e from public.can_tel_extensiones where localidad_id = p_loc and numero = p_numero; if e.id is null then return jsonb_build_object('error', 'La extensión ' || p_numero || ' no existe.'); end if;
  if e.perfil_id = u then return jsonb_build_object('error', 'Esa es tu propia extensión.'); end if;
  if public.can_tel_ocupada(p_loc, u) then return jsonb_build_object('error', 'Ya tienes una llamada en curso.'); end if;
  v := case when e.visto is null or e.visto < now() - interval '100 seconds' then 'PERDIDA' when e.no_molestar or public.can_tel_ocupada(p_loc, e.perfil_id) then 'OCUPADA' when c is null then 'SIN_CANAL' end;
  if v is not null then
    insert into public.can_llamadas (localidad_id, tipo, estado, resultado, origen_id, destino_id, fin) values (p_loc, 'INTERNA', 'TERMINADA', v, u, e.perfil_id, now());
    return jsonb_build_object('error', case v when 'PERDIDA' then 'La extensión ' || p_numero || ' no está conectada.' when 'OCUPADA' then 'La extensión ' || p_numero || ' está ocupada.' else 'Todas las líneas están ocupadas.' end, 'resultado', v);
  end if;
  insert into public.can_llamadas (localidad_id, canal, tipo, origen_id, origen_disp, destino_id) values (p_loc, c, 'INTERNA', u, p_disp, e.perfil_id) returning * into r;
  return jsonb_build_object('id', r.id, 'token', r.token, 'canal', c, 'con', public.can_tel_nombre(e.perfil_id));
end $$;
create or replace function public.can_tel_contestar(p_id bigint, p_disp uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare u uuid := (select auth.uid()); l public.can_llamadas;
begin
  select * into l from public.can_llamadas where id = p_id for update; if l.id is null then raise exception 'La llamada ya no está disponible.'; end if;
  perform public.can_tel_permiso(l.localidad_id);
  if l.oferta is null or l.destino_disp is not null or not ((l.estado = 'TIMBRANDO' and l.destino_id = u) or (l.estado = 'COLA' and (l.grupo is null or u = any (l.grupo)))) then raise exception 'La llamada ya fue atendida o terminó.'; end if;
  if exists (select 1 from public.can_llamadas x where x.localidad_id = l.localidad_id and x.id <> l.id and x.estado <> 'TERMINADA' and u in (x.origen_id, x.destino_id)) then raise exception 'Ya tienes una llamada en curso.'; end if;
  update public.can_llamadas set estado = 'EN_CURSO', destino_id = u, destino_disp = p_disp, visto_destino = now(), contestada_en = coalesce(contestada_en, now()) where id = p_id returning * into l;
  if l.trato_id is not null then update public.can_tratos set responsable_id = u where id = l.trato_id and responsable_id is null; end if;
  perform public.can_tel_avisar(l); return jsonb_build_object('id', l.id);
end $$;
-- Intercambio de datos de conexión entre los dos equipos. Una oferta nueva reinicia el enlace (transferencia o cambio de red).
create or replace function public.can_tel_senal(p_id bigint, p_disp uuid, p_ronda integer, p_sdp text) returns void
language plpgsql security definer set search_path to '' as $$
declare u uuid := (select auth.uid()); l public.can_llamadas;
begin
  if coalesce(length(p_sdp), 0) not between 20 and 30000 then raise exception 'Los datos de la conexión no son válidos.'; end if;
  select * into l from public.can_llamadas where id = p_id and estado <> 'TERMINADA' for update;
  if l.origen_disp = p_disp and l.origen_id = u and p_ronda between l.ronda and l.ronda + 1 then update public.can_llamadas set oferta = p_sdp, respuesta = null, ronda = p_ronda where id = p_id returning * into l;
  elsif l.destino_disp = p_disp and l.destino_id = u and p_ronda = l.ronda then update public.can_llamadas set respuesta = p_sdp where id = p_id returning * into l;
  else return; end if;
  perform public.can_tel_avisar(l);
end $$;
create or replace function public.can_tel_colgar(p_id bigint, p_disp uuid) returns void
language plpgsql security definer set search_path to '' as $$
declare u uuid := (select auth.uid()); l public.can_llamadas;
begin
  select * into l from public.can_llamadas where id = p_id and estado <> 'TERMINADA' for update; if l.id is null then return; end if;
  perform public.can_tel_permiso(l.localidad_id);
  if (l.origen_disp = p_disp and l.origen_id = u) or (l.destino_disp = p_disp and l.destino_id = u) then perform public.can_tel_fin(p_id, case when l.contestada_en is null then 'ABANDONADA' else 'CONTESTADA' end);
  elsif l.estado = 'COLA' then update public.can_llamadas set rechazos = array_append(rechazos, u) where id = p_id and u <> all (rechazos);
  elsif l.estado = 'TIMBRANDO' and l.destino_id = u then
    if l.tipo = 'WEB' then update public.can_llamadas set estado = 'COLA', destino_id = null, grupo = null, rechazos = array[u], timbra_en = now() where id = p_id returning * into l; perform public.can_tel_avisar(l); else perform public.can_tel_fin(p_id, 'RECHAZADA'); end if;
  end if;
end $$;
-- Quien transfiere sale de la llamada; la otra persona pasa a timbrar en la nueva extensión.
create or replace function public.can_tel_transferir(p_id bigint, p_disp uuid, p_numero integer) returns void
language plpgsql security definer set search_path to '' as $$
declare u uuid := (select auth.uid()); l public.can_llamadas; e public.can_tel_extensiones; v_o boolean;
begin
  select * into l from public.can_llamadas where id = p_id and estado = 'EN_CURSO' for update; if l.id is null then raise exception 'La llamada ya terminó.'; end if;
  v_o := l.origen_disp = p_disp and l.origen_id = u; if v_o is not true and (l.destino_disp = p_disp and l.destino_id = u) is not true then raise exception 'Esta llamada no es tuya.' using errcode = '42501'; end if;
  select * into e from public.can_tel_extensiones where localidad_id = l.localidad_id and numero = p_numero;
  if e.id is null then raise exception 'La extensión % no existe.', p_numero; end if;
  if e.visto is null or e.visto < now() - interval '100 seconds' then raise exception 'La extensión % no está conectada.', p_numero; end if;
  if e.no_molestar or public.can_tel_ocupada(l.localidad_id, e.perfil_id) then raise exception 'La extensión % está ocupada.', p_numero; end if;
  perform public.can_tel_avisar(l);
  update public.can_llamadas set estado = 'TIMBRANDO', origen_id = case when v_o then destino_id else origen_id end, origen_disp = case when v_o then destino_disp else origen_disp end, visto_origen = now(), destino_id = e.perfil_id, destino_disp = null, visto_destino = null,
    ronda = ronda + 1, oferta = null, respuesta = null, timbra_en = now(), transferencias = transferencias + 1 where id = p_id returning * into l;
  perform public.can_tel_avisar(l);
end $$;

-- ===== Parte 4 · Tablero, prueba de carga y ajustes =====
create or replace function public.can_tel_tablero(p_loc bigint) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare h timestamptz := date_trunc('day', now() at time zone 'America/Guatemala') at time zone 'America/Guatemala';
begin
  perform public.can_tel_permiso(p_loc); perform public.can_tel_limpiar(p_loc);
  return jsonb_build_object('total', coalesce((select canales from public.can_tel_central where localidad_id = p_loc), 30), 'personas', public.can_tel_personas(p_loc),
    'canales', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'canal', l.canal, 'tipo', l.tipo, 'estado', l.estado, 'de', coalesce(public.can_tel_nombre(l.origen_id), (select nombre from public.can_contactos where id = l.contacto_id), 'Prueba'), 'a', public.can_tel_nombre(l.destino_id), 'opcion', l.opcion, 'desde', coalesce(l.contestada_en, l.creado_en)) order by l.canal), '[]') from public.can_llamadas l where l.localidad_id = p_loc and l.estado <> 'TERMINADA'),
    'hoy', (select jsonb_build_object('contestadas', count(*) filter (where resultado = 'CONTESTADA'), 'perdidas', count(*) filter (where resultado in ('PERDIDA', 'ABANDONADA')), 'sin_canal', count(*) filter (where resultado = 'SIN_CANAL'), 'segundos', coalesce(round(avg(extract(epoch from fin - contestada_en)) filter (where resultado = 'CONTESTADA')), 0)) from public.can_llamadas where localidad_id = p_loc and creado_en >= h and tipo <> 'SIMULADA'));
end $$;
-- Ocupa canales durante un minuto para ver cómo responde la central llena. Con 0 los libera.
create or replace function public.can_tel_simular(p_loc bigint, p_cantidad integer) returns integer
language plpgsql security definer set search_path to '' as $$
declare c smallint; n integer := 0; i integer;
begin
  perform public.can_tel_permiso(p_loc); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede hacer la prueba de carga.' using errcode = '42501'; end if;
  if coalesce(p_cantidad, 0) <= 0 then for i in select id from public.can_llamadas where localidad_id = p_loc and tipo = 'SIMULADA' and estado <> 'TERMINADA' loop perform public.can_tel_fin(i, 'SIMULADA'); n := n + 1; end loop; return n; end if;
  for i in 1..least(p_cantidad, 30) loop
    c := public.can_tel_canal(p_loc); exit when c is null;
    insert into public.can_llamadas (localidad_id, canal, tipo, estado, contestada_en, vence_en) values (p_loc, c, 'SIMULADA', 'EN_CURSO', now(), now() + interval '60 seconds'); n := n + 1;
  end loop;
  return n;
end $$;
create or replace function public.can_tel_central_ver(p_loc bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  perform public.can_tel_permiso(p_loc);
  return (select to_jsonb(c) - 'turn_clave' || jsonb_build_object('turn_lista', c.turn_clave is not null, 'abierta', public.can_tel_abierta(c)) from public.can_tel_central c where c.localidad_id = p_loc);
end $$;
create or replace function public.can_tel_central_guardar(p_loc bigint, p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare v_op jsonb; v_dias smallint[];
begin
  if not public.puede_editar_catalogos() or not exists (select 1 from public.localidades where id = p_loc and organizacion_id = any (public.can_orgs(true))) then raise exception 'Solo un administrador puede configurar la central.' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('nombre', left(btrim(x ->> 'nombre'), 60), 'personas', coalesce(x -> 'personas', '[]'))), '[]') into v_op from (select x from jsonb_array_elements(coalesce(p -> 'opciones', '[]')) with ordinality z(x, n) where coalesce(btrim(x ->> 'nombre'), '') <> '' order by n limit 9) q;
  select coalesce(array_agg(d::smallint order by d::smallint), '{}') into v_dias from jsonb_array_elements_text(coalesce(p -> 'dias', '[]')) d where d in ('1', '2', '3', '4', '5', '6', '7');
  if (p ->> 'activo')::boolean and v_dias = '{}' then raise exception 'Elige al menos un día de atención.'; end if;
  if (p ->> 'desde')::time >= (p ->> 'hasta')::time then raise exception 'La hora de cierre debe ser posterior a la de apertura.'; end if;
  if nullif(btrim(p ->> 'turn_url'), '') is not null and btrim(p ->> 'turn_url') !~ '^turns?:[^\s]+$' then raise exception 'El servidor TURN debe empezar con turn: o turns:'; end if;
  insert into public.can_tel_central (localidad_id) values (p_loc) on conflict (localidad_id) do nothing;
  update public.can_tel_central set activo = coalesce((p ->> 'activo')::boolean, false), titulo = nullif(left(btrim(p ->> 'titulo'), 120), ''), saludo = nullif(left(btrim(p ->> 'saludo'), 600), ''), canales = least(greatest(coalesce((p ->> 'canales')::integer, 30), 1), 30), opciones = v_op, dias = v_dias,
    desde = coalesce((p ->> 'desde')::time, desde), hasta = coalesce((p ->> 'hasta')::time, hasta), espera_max = least(greatest(coalesce((p ->> 'espera_max')::integer, 120), 20), 600), turn_url = nullif(btrim(p ->> 'turn_url'), ''), turn_usuario = nullif(btrim(p ->> 'turn_usuario'), ''),
    turn_clave = case when nullif(btrim(p ->> 'turn_url'), '') is null then null else coalesce(nullif(p ->> 'turn_clave', ''), turn_clave) end where localidad_id = p_loc;
end $$;

-- ===== Parte 5 · Página pública «Llámanos» =====
create or replace function public.can_tel_ver(p_token uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('empresa', l.nombre_comercial, 'titulo', coalesce(c.titulo, 'Llámanos'), 'saludo', c.saludo, 'abierta', public.can_tel_abierta(c), 'dias', c.dias, 'desde', to_char(c.desde, 'HH24:MI'), 'hasta', to_char(c.hasta, 'HH24:MI'), 'opciones', (select coalesce(jsonb_agg(x ->> 'nombre' order by n), '[]') from jsonb_array_elements(c.opciones) with ordinality z(x, n)))
    from public.can_tel_central c join public.localidades l on l.id = c.localidad_id where c.token = p_token and c.activo;
$$;
create or replace function public.can_tel_entrar(p_token uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare k public.can_tel_central; c bigint; v bigint; n smallint; g uuid[]; x jsonb; r public.can_llamadas; v_ip text := md5(coalesce(split_part(nullif(current_setting('request.headers', true), '')::json ->> 'x-forwarded-for', ',', 1), '') || p_token::text);
  v_rec boolean := coalesce((p ->> 'recado')::boolean, false); v_no text := 'En este momento no hay nadie que pueda contestar.';
begin
  if coalesce(p ->> 'web', '') <> '' then return jsonb_build_object('error', v_no); end if;
  select * into k from public.can_tel_central where token = p_token and activo; if k.id is null then raise exception 'La central no está disponible.'; end if;
  perform public.can_tel_limpiar(k.localidad_id);
  if (select count(*) from public.can_llamadas where localidad_id = k.localidad_id and tipo = 'WEB' and huella = v_ip and creado_en > now() - interval '10 minutes') >= 8 or (select count(*) from public.can_llamadas where localidad_id = k.localidad_id and tipo = 'WEB' and creado_en > now() - interval '1 hour') >= 200 then raise exception 'Se recibieron muchas llamadas seguidas. Intenta de nuevo en unos minutos.'; end if;
  c := public.can_contacto_publico(k.localidad_id, p, 'LLAMADA');
  select id into v from public.can_tratos where localidad_id = k.localidad_id and contacto_id = c and estado = 'ABIERTO' order by id desc limit 1;
  if v is null then insert into public.can_tratos (localidad_id, tipo, titulo, contacto_id, compania_id, origen) values (k.localidad_id, 'PROSPECTO', 'Llamada web · ' || (select nombre from public.can_contactos where id = c), c, (select compania_id from public.can_contactos where id = c), 'LLAMADA') returning id into v; end if;
  if (p ->> 'opcion')::integer between 1 and 9 then x := k.opciones -> ((p ->> 'opcion')::integer - 1); end if;
  if v_rec then
    if (select count(*) from public.can_conversaciones where contacto_id = c and canal = 'LLAMADA' and direccion = 'ENTRANTE' and creado_en > now() - interval '1 hour') < 5 then
      insert into public.can_conversaciones (localidad_id, contacto_id, trato_id, canal, direccion, texto, atendida) values (k.localidad_id, c, v, 'LLAMADA', 'ENTRANTE', left('Pidió que le devuelvan la llamada.' || coalesce(' Opción: ' || (x ->> 'nombre') || '.', '') || coalesce(' ' || nullif(btrim(p ->> 'mensaje'), ''), ''), 1500), false);
    end if;
    return jsonb_build_object('recado', true);
  end if;
  if not public.can_tel_abierta(k) then return jsonb_build_object('error', 'La central está cerrada en este momento.'); end if;
  select array_agg(z::uuid) into g from jsonb_array_elements_text(coalesce(x -> 'personas', '[]')) z;
  if not exists (select 1 from public.can_tel_extensiones e where e.localidad_id = k.localidad_id and e.visto > now() - interval '100 seconds' and not e.no_molestar and case when g is null then e.atiende_cola else e.perfil_id = any (g) end) then
    insert into public.can_llamadas (localidad_id, tipo, estado, opcion, contacto_id, trato_id, huella) values (k.localidad_id, 'WEB', 'COLA', x ->> 'nombre', c, v, v_ip) returning * into r; perform public.can_tel_fin(r.id, 'PERDIDA'); return jsonb_build_object('error', v_no);
  end if;
  n := public.can_tel_canal(k.localidad_id);
  if n is null then insert into public.can_llamadas (localidad_id, tipo, estado, opcion, contacto_id, trato_id, huella) values (k.localidad_id, 'WEB', 'COLA', x ->> 'nombre', c, v, v_ip) returning * into r; perform public.can_tel_fin(r.id, 'SIN_CANAL'); return jsonb_build_object('error', 'Todas las líneas están ocupadas.', 'ocupado', true); end if;
  insert into public.can_llamadas (localidad_id, canal, tipo, estado, opcion, grupo, contacto_id, trato_id, huella) values (k.localidad_id, n, 'WEB', 'COLA', x ->> 'nombre', g, c, v, v_ip) returning * into r;
  return jsonb_build_object('llamada', r.token, 'ice', public.can_tel_ice(k.localidad_id));
end $$;
-- Todo lo que hace el visitante con su llamada: consultar, mandar su conexión o colgar.
create or replace function public.can_tel_publico(p_llamada uuid, p_accion text default 'ver', p_ronda integer default null, p_sdp text default null) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare l public.can_llamadas;
begin
  select * into l from public.can_llamadas where token = p_llamada and tipo = 'WEB' for update; if l.id is null then raise exception 'La llamada ya no está disponible.'; end if;
  if l.estado <> 'TERMINADA' then
    if p_accion = 'colgar' then perform public.can_tel_fin(l.id, case when l.contestada_en is null then 'ABANDONADA' else 'CONTESTADA' end);
    elsif p_accion = 'oferta' and p_ronda between l.ronda and l.ronda + 1 and length(p_sdp) between 20 and 30000 then update public.can_llamadas set oferta = p_sdp, respuesta = null, ronda = p_ronda, visto_origen = now() where id = l.id returning * into l; perform public.can_tel_avisar(l);
    else update public.can_llamadas set visto_origen = now() where id = l.id; perform public.can_tel_limpiar(l.localidad_id); end if;
    select * into l from public.can_llamadas where id = l.id;
  end if;
  return jsonb_build_object('estado', l.estado, 'resultado', l.resultado, 'ronda', l.ronda, 'respuesta', l.respuesta, 'agente', case when l.estado = 'EN_CURSO' then split_part(public.can_tel_nombre(l.destino_id), ' ', 1) end, 'contestada_en', l.contestada_en,
    'antes', case when l.estado = 'COLA' then (select count(*) from public.can_llamadas x where x.localidad_id = l.localidad_id and x.estado = 'COLA' and x.id < l.id) end);
end $$;

do $$ declare f text; begin
  foreach f in array array['can_tel_permiso(bigint)', 'can_tel_nombre(uuid)', 'can_tel_ice(bigint)', 'can_tel_abierta(public.can_tel_central)', 'can_tel_avisar(public.can_llamadas)', 'can_tel_canal(bigint)', 'can_tel_ocupada(bigint, uuid)', 'can_tel_fin(bigint, text)', 'can_tel_limpiar(bigint)', 'can_tel_personas(bigint)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
  foreach f in array array['can_tel_conectar(bigint)', 'can_tel_ajustar(bigint, jsonb)', 'can_tel_numero(bigint, uuid, integer)', 'can_tel_latido(bigint, uuid)', 'can_tel_llamar(bigint, uuid, integer)', 'can_tel_contestar(bigint, uuid)', 'can_tel_senal(bigint, uuid, integer, text)', 'can_tel_colgar(bigint, uuid)', 'can_tel_transferir(bigint, uuid, integer)', 'can_tel_tablero(bigint)', 'can_tel_simular(bigint, integer)', 'can_tel_central_ver(bigint)', 'can_tel_central_guardar(bigint, jsonb)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon'; execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
  foreach f in array array['can_tel_ver(uuid)', 'can_tel_entrar(uuid, jsonb)', 'can_tel_publico(uuid, text, integer, text)'] loop
    execute 'revoke all on function public.' || f || ' from public'; execute 'grant execute on function public.' || f || ' to anon, authenticated';
  end loop;
end $$;

notify pgrst, 'reload schema';
select 'Script 720 aplicado: central telefónica simulada de Canalización Clientes' as resultado;
