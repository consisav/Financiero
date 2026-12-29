-- =============================================================================
-- 716 · Conexión del certificador por ambiente (PRUEBAS y PRODUCCIÓN)
--   Cada empresa guarda las dos conexiones a la vez. sat_fel_conexiones sigue
--   siendo la que está en uso (la que lee «fel-cofidi»); preparar la otra no la
--   toca. El cambio de ambiente es un paso aparte y revisa que haya dirección y
--   credencial propias.
-- Se puede repetir: no cambia el ambiente en uso. Necesita el 715.
-- =============================================================================

-- ===== Parte 1 · Una conexión por empresa y ambiente =====
create table if not exists public.sat_fel_conexiones_ambientes (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones(id),
  localidad_id bigint not null references public.localidades(id),
  ambiente text not null check (ambiente in ('PRUEBAS', 'PRODUCCION')),
  url text check (url is null or (url ~* '^https?://' and url !~* '/invoice(/|$)|/login([/?.]|$)')),
  soap_action text,
  transaccion text not null default 'SYSTEM_REQUEST',
  dato_certificar text not null default 'POST_DOCUMENT_SAT',
  dato_anular text not null default 'VOID_DOCUMENT',
  transaccion_consulta text,
  dato_consulta text,
  secreto text not null default 'COFIDI',
  creado_en timestamptz not null default now(),
  modificado_en timestamptz,
  unique (localidad_id, ambiente)
);
create index if not exists sat_fel_conexiones_ambientes_org on public.sat_fel_conexiones_ambientes (organizacion_id);
alter table public.sat_fel_conexiones_ambientes enable row level security;
drop policy if exists "sat_fel_conexiones_ambientes: leer" on public.sat_fel_conexiones_ambientes;
create policy "sat_fel_conexiones_ambientes: leer" on public.sat_fel_conexiones_ambientes for select to authenticated using ((select public.usuario_activo()));
revoke all on public.sat_fel_conexiones_ambientes from public, anon, authenticated;
grant select on public.sat_fel_conexiones_ambientes to authenticated;  -- se escribe con las funciones de abajo

-- ===== Parte 2 · La conexión en uso siempre queda copiada en su ambiente =====
create or replace function public.sat_fel_conexion_copiar() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  insert into public.sat_fel_conexiones_ambientes as a (organizacion_id, localidad_id, ambiente, url, soap_action, transaccion, dato_certificar, dato_anular, transaccion_consulta, dato_consulta, secreto, modificado_en)
  values (new.organizacion_id, new.localidad_id, new.ambiente, new.url, new.soap_action, new.transaccion, new.dato_certificar, new.dato_anular, new.transaccion_consulta, new.dato_consulta, new.secreto, new.modificado_en)
  on conflict (localidad_id, ambiente) do update set url = excluded.url, soap_action = excluded.soap_action, transaccion = excluded.transaccion, dato_certificar = excluded.dato_certificar,
    dato_anular = excluded.dato_anular, transaccion_consulta = excluded.transaccion_consulta, dato_consulta = excluded.dato_consulta, secreto = excluded.secreto, modificado_en = excluded.modificado_en;
  return null;
end;
$$;
revoke all on function public.sat_fel_conexion_copiar() from public, anon, authenticated;
drop trigger if exists sat_fel_conexiones_copiar on public.sat_fel_conexiones;
create trigger sat_fel_conexiones_copiar after insert or update on public.sat_fel_conexiones for each row execute function public.sat_fel_conexion_copiar();
insert into public.sat_fel_conexiones_ambientes (organizacion_id, localidad_id, ambiente, url, soap_action, transaccion, dato_certificar, dato_anular, transaccion_consulta, dato_consulta, secreto, creado_en, modificado_en)
  select organizacion_id, localidad_id, ambiente, url, soap_action, transaccion, dato_certificar, dato_anular, transaccion_consulta, dato_consulta, secreto, creado_en, modificado_en from public.sat_fel_conexiones
  on conflict (localidad_id, ambiente) do nothing;

-- ===== Parte 3 · Guardar la conexión de un ambiente =====
create or replace function public.sat_fel_conexion_guardar(p_loc bigint, p_ambiente text, p_datos jsonb, p_activo boolean default null) returns text
language plpgsql security definer set search_path to '' as $$
declare v_url text := nullif(btrim(p_datos ->> 'url'), ''); v_uso text; v_org bigint; a public.sat_fel_conexiones_ambientes;
begin
  if not public.sat_fel_credencial_permiso(p_loc) then raise exception 'No tienes permiso para cambiar la conexión de esta empresa.'; end if;
  if p_ambiente is null or p_ambiente not in ('PRUEBAS', 'PRODUCCION') then raise exception 'Ambiente no válido.'; end if;
  if p_ambiente = 'PRODUCCION' and v_url ~* '^https?://[^/]*(test|prueba|localhost|127\.0\.0\.1)' then raise exception 'Esa dirección es la de pruebas de COFIDI: escribe la de producción.'; end if;
  if v_url is not null and exists (select 1 from public.sat_fel_conexiones_ambientes o where o.localidad_id = p_loc and o.ambiente <> p_ambiente and lower(o.url) = lower(v_url)) then
    raise exception 'La dirección es la misma del otro ambiente: pruebas y producción usan direcciones distintas.'; end if;
  select organizacion_id into v_org from public.localidades where id = p_loc;
  insert into public.sat_fel_conexiones_ambientes (organizacion_id, localidad_id, ambiente, url, soap_action, transaccion, dato_certificar, dato_anular, transaccion_consulta, dato_consulta, secreto)
  values (v_org, p_loc, p_ambiente, v_url, nullif(btrim(p_datos ->> 'soap_action'), ''), coalesce(nullif(btrim(p_datos ->> 'transaccion'), ''), 'SYSTEM_REQUEST'), coalesce(nullif(btrim(p_datos ->> 'dato_certificar'), ''), 'POST_DOCUMENT_SAT'),
          coalesce(nullif(btrim(p_datos ->> 'dato_anular'), ''), 'VOID_DOCUMENT'), nullif(btrim(p_datos ->> 'transaccion_consulta'), ''), nullif(btrim(p_datos ->> 'dato_consulta'), ''), coalesce(nullif(btrim(p_datos ->> 'secreto'), ''), 'COFIDI'))
  on conflict (localidad_id, ambiente) do update set url = excluded.url, soap_action = excluded.soap_action, transaccion = excluded.transaccion, dato_certificar = excluded.dato_certificar,
    dato_anular = excluded.dato_anular, transaccion_consulta = excluded.transaccion_consulta, dato_consulta = excluded.dato_consulta, secreto = excluded.secreto, modificado_en = now()
  returning * into a;
  select ambiente into v_uso from public.sat_fel_conexiones where localidad_id = p_loc;
  if v_uso is null and p_ambiente = 'PRUEBAS' then  -- primera conexión de la empresa
    if coalesce(p_activo, false) and v_url is null then raise exception 'Para activar la conexión indica la URL del web service.'; end if;
    insert into public.sat_fel_conexiones (organizacion_id, localidad_id, ambiente, url, soap_action, transaccion, dato_certificar, dato_anular, transaccion_consulta, dato_consulta, secreto, activo)
    values (v_org, p_loc, p_ambiente, a.url, a.soap_action, a.transaccion, a.dato_certificar, a.dato_anular, a.transaccion_consulta, a.dato_consulta, a.secreto, coalesce(p_activo, false));
  elsif v_uso = p_ambiente then
    if coalesce(p_activo, (select activo from public.sat_fel_conexiones where localidad_id = p_loc)) and v_url is null then raise exception 'Para activar la conexión indica la URL del web service.'; end if;
    update public.sat_fel_conexiones set url = a.url, soap_action = a.soap_action, transaccion = a.transaccion, dato_certificar = a.dato_certificar, dato_anular = a.dato_anular, transaccion_consulta = a.transaccion_consulta,
      dato_consulta = a.dato_consulta, secreto = a.secreto, activo = coalesce(p_activo, activo), modificado_en = now() where localidad_id = p_loc;
  end if;
  return (select ambiente from public.sat_fel_conexiones where localidad_id = p_loc);
end;
$$;
revoke all on function public.sat_fel_conexion_guardar(bigint, text, jsonb, boolean) from public, anon;
grant execute on function public.sat_fel_conexion_guardar(bigint, text, jsonb, boolean) to authenticated;

-- ===== Parte 4 · Cambiar el ambiente en el que certifica la empresa =====
create or replace function public.sat_fel_conexion_usar(p_loc bigint, p_ambiente text) returns void
language plpgsql security definer set search_path to '' as $$
declare a public.sat_fel_conexiones_ambientes;
begin
  if not public.sat_fel_credencial_permiso(p_loc) then raise exception 'No tienes permiso para cambiar la conexión de esta empresa.'; end if;
  select * into a from public.sat_fel_conexiones_ambientes where localidad_id = p_loc and ambiente = p_ambiente;
  if a.url is null then raise exception 'Antes guarda la URL del web service de ese ambiente.'; end if;
  if not exists (select 1 from public.sat_fel_credenciales where localidad_id = p_loc and sucursal_id is null and ambiente = p_ambiente) then raise exception 'Antes registra el requestor y el usuario de la empresa en ese ambiente.'; end if;
  insert into public.sat_fel_conexiones as c (organizacion_id, localidad_id, ambiente, url, soap_action, transaccion, dato_certificar, dato_anular, transaccion_consulta, dato_consulta, secreto, activo)
  values (a.organizacion_id, a.localidad_id, a.ambiente, a.url, a.soap_action, a.transaccion, a.dato_certificar, a.dato_anular, a.transaccion_consulta, a.dato_consulta, a.secreto, true)
  on conflict (localidad_id) do update set ambiente = excluded.ambiente, url = excluded.url, soap_action = excluded.soap_action, transaccion = excluded.transaccion, dato_certificar = excluded.dato_certificar,
    dato_anular = excluded.dato_anular, transaccion_consulta = excluded.transaccion_consulta, dato_consulta = excluded.dato_consulta, secreto = excluded.secreto, activo = true, modificado_en = now();
end;
$$;
revoke all on function public.sat_fel_conexion_usar(bigint, text) from public, anon;
grant execute on function public.sat_fel_conexion_usar(bigint, text) to authenticated;

notify pgrst, 'reload schema';
select 'Script 716 aplicado: conexión del certificador por ambiente' as resultado;
