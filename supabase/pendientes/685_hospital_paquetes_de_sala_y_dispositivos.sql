-- 685 · Hospital: paquetes de sala con su contenido y catálogo de dispositivos.
-- Necesita el módulo de Hospital (scripts 161, 162 y 643). Se puede ejecutar varias veces: agrega lo que falte y no borra ni cambia datos.
begin;
set lock_timeout = '20s';

do $$ begin
  if to_regclass('public.hos_tipos_habitacion') is null or to_regproc('public.hos_despachar') is null then raise exception 'Ejecuta primero los scripts de Hospital (161, 162 y 643).'; end if;
end $$;

-- ---------- Catálogo de dispositivos ----------
create table if not exists public.hos_dispositivos (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones(id),
  localidad_id bigint not null references public.localidades(id),
  codigo text not null check (trim(codigo) <> ''),
  nombre text not null check (trim(nombre) <> ''),
  marca text, modelo text, serie text,
  area_id bigint references public.hos_areas(id),
  costo numeric(14,2) not null default 0 check (costo >= 0),
  precio numeric(14,2) not null default 0 check (precio >= 0),
  estado text not null default 'ACTIVO' check (estado in ('ACTIVO', 'EN MANTENIMIENTO', 'DE BAJA')),
  observaciones text,
  clave_anterior text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, codigo)
);
comment on column public.hos_dispositivos.clave_anterior is 'Identificador del registro en el sistema de donde se migró.';

-- ---------- Paquetes de sala ----------
create table if not exists public.hos_paquetes_sala (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones(id),
  localidad_id bigint not null references public.localidades(id),
  codigo integer not null,
  nombre text not null check (trim(nombre) <> ''),
  precio numeric(14,2) not null default 0 check (precio >= 0),
  procedimiento_id bigint references public.med_procedimientos(id),
  observaciones text,
  activo boolean not null default true,
  clave_anterior text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, codigo)
);
create unique index if not exists hos_paquetes_sala_nombre_uk on public.hos_paquetes_sala (localidad_id, upper(trim(nombre)));

create table if not exists public.hos_paquete_sala_items (
  id bigint generated always as identity primary key,
  paquete_id bigint not null references public.hos_paquetes_sala(id) on delete cascade,
  linea integer not null default 1,
  tipo text not null check (tipo in ('SERVICIO', 'PRODUCTO', 'DISPOSITIVO', 'OTRO')),
  servicio_id bigint references public.hos_servicios(id),
  producto_id bigint references public.productos(id),
  dispositivo_id bigint references public.hos_dispositivos(id),
  descripcion text not null check (trim(descripcion) <> ''),
  cantidad numeric(14,3) not null default 1 check (cantidad > 0),
  costo numeric(14,4) not null default 0 check (costo >= 0),
  check ((tipo = 'SERVICIO') = (servicio_id is not null) and (tipo = 'PRODUCTO') = (producto_id is not null) and (tipo = 'DISPOSITIVO') = (dispositivo_id is not null))
);
create index if not exists hos_paquete_sala_items_paquete_idx on public.hos_paquete_sala_items (paquete_id, linea);

-- De qué paquete de sala salió cada cargo de la cuenta del paciente.
alter table public.hos_cargos add column if not exists paquete_sala_id bigint references public.hos_paquetes_sala(id);

drop trigger if exists hos_dispositivos_auditar on public.hos_dispositivos;
create trigger hos_dispositivos_auditar before insert or update on public.hos_dispositivos for each row execute function public.auditar();
drop trigger if exists hos_paquetes_sala_auditar on public.hos_paquetes_sala;
create trigger hos_paquetes_sala_auditar before insert or update on public.hos_paquetes_sala for each row execute function public.auditar();

-- ---------- Permisos: cada quien ve y edita solo sus organizaciones ----------
create or replace function public.hos_org_mia(p_org bigint) returns boolean language sql stable security definer set search_path = '' as $f$
  select public.es_superadmin_global() or p_org = any (public.mis_organizaciones());
$f$;
revoke execute on function public.hos_org_mia(bigint) from public, anon;
grant execute on function public.hos_org_mia(bigint) to authenticated;

alter table public.hos_dispositivos enable row level security;
alter table public.hos_paquetes_sala enable row level security;
alter table public.hos_paquete_sala_items enable row level security;
revoke all on public.hos_dispositivos, public.hos_paquetes_sala, public.hos_paquete_sala_items from anon, authenticated;
grant select, insert, update, delete on public.hos_dispositivos to authenticated;
grant select, delete on public.hos_paquetes_sala to authenticated;
grant select on public.hos_paquete_sala_items to authenticated;

drop policy if exists "hos_dispositivos: leer" on public.hos_dispositivos;
create policy "hos_dispositivos: leer" on public.hos_dispositivos for select to authenticated using ((select public.usuario_activo()) and public.hos_org_mia(organizacion_id));
drop policy if exists "hos_dispositivos: crear" on public.hos_dispositivos;
create policy "hos_dispositivos: crear" on public.hos_dispositivos for insert to authenticated with check ((select public.puede_editar_catalogos()) and public.hos_org_mia(organizacion_id)
  and exists (select 1 from public.localidades l where l.id = localidad_id and l.organizacion_id = hos_dispositivos.organizacion_id));
drop policy if exists "hos_dispositivos: modificar" on public.hos_dispositivos;
create policy "hos_dispositivos: modificar" on public.hos_dispositivos for update to authenticated using ((select public.puede_editar_catalogos()) and public.hos_org_mia(organizacion_id))
  with check ((select public.puede_editar_catalogos()) and public.hos_org_mia(organizacion_id) and exists (select 1 from public.localidades l where l.id = localidad_id and l.organizacion_id = hos_dispositivos.organizacion_id));
drop policy if exists "hos_dispositivos: quitar" on public.hos_dispositivos;
create policy "hos_dispositivos: quitar" on public.hos_dispositivos for delete to authenticated using ((select public.puede_editar_catalogos()) and public.hos_org_mia(organizacion_id));

drop policy if exists "hos_paquetes_sala: leer" on public.hos_paquetes_sala;
create policy "hos_paquetes_sala: leer" on public.hos_paquetes_sala for select to authenticated using ((select public.usuario_activo()) and public.hos_org_mia(organizacion_id));
drop policy if exists "hos_paquetes_sala: quitar" on public.hos_paquetes_sala;
create policy "hos_paquetes_sala: quitar" on public.hos_paquetes_sala for delete to authenticated using ((select public.puede_editar_catalogos()) and public.hos_org_mia(organizacion_id));
drop policy if exists "hos_paquete_sala_items: leer" on public.hos_paquete_sala_items;
create policy "hos_paquete_sala_items: leer" on public.hos_paquete_sala_items for select to authenticated using (exists (select 1 from public.hos_paquetes_sala p where p.id = paquete_id));

-- ---------- Guardar el paquete con su contenido ----------
create or replace function public.hos_paquete_sala_guardar(p_id bigint, p_localidad bigint, p_datos jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint; v_id bigint; it jsonb; n integer := 0; v_tipo text; v_ref bigint; v_desc text;
begin
  select organizacion_id into v_org from public.localidades where id = p_localidad;
  if v_org is null or not public.puede_editar_catalogos() or not public.hos_org_mia(v_org) then raise exception 'No tienes permiso para guardar paquetes en esta empresa.'; end if;
  if nullif(trim(p_datos->>'nombre'), '') is null then raise exception 'Escribe el nombre del paquete.'; end if;
  if coalesce((p_datos->>'precio')::numeric, 0) < 0 then raise exception 'El precio no puede ser negativo.'; end if;
  if exists (select 1 from public.hos_paquetes_sala where localidad_id = p_localidad and upper(trim(nombre)) = upper(trim(p_datos->>'nombre')) and id is distinct from p_id) then raise exception 'Ya existe un paquete con ese nombre.'; end if;
  if nullif(p_datos->>'procedimiento_id', '') is not null and not exists (select 1 from public.med_procedimientos where id = (p_datos->>'procedimiento_id')::bigint and localidad_id = p_localidad) then raise exception 'El procedimiento no es de esta empresa.'; end if;
  if p_id is null then
    perform pg_advisory_xact_lock(685, p_localidad::integer);
    insert into public.hos_paquetes_sala (organizacion_id, localidad_id, codigo, nombre)
    values (v_org, p_localidad, (select coalesce(max(codigo), 0) + 1 from public.hos_paquetes_sala where localidad_id = p_localidad), upper(trim(p_datos->>'nombre'))) returning id into v_id;
  else
    select id into v_id from public.hos_paquetes_sala where id = p_id and localidad_id = p_localidad for update;
    if v_id is null then raise exception 'El paquete no existe en esta empresa.'; end if;
  end if;
  update public.hos_paquetes_sala set nombre = upper(trim(p_datos->>'nombre')), precio = round(coalesce(nullif(p_datos->>'precio', '')::numeric, 0), 2), procedimiento_id = nullif(p_datos->>'procedimiento_id', '')::bigint,
    observaciones = nullif(trim(p_datos->>'observaciones'), ''), activo = coalesce((p_datos->>'activo')::boolean, true) where id = v_id;
  delete from public.hos_paquete_sala_items where paquete_id = v_id;
  for it in select x from jsonb_array_elements(coalesce(p_datos->'items', '[]'::jsonb)) with ordinality e(x, o) order by o loop
    n := n + 1; v_tipo := it->>'tipo'; v_ref := nullif(it->>'ref', '')::bigint; v_desc := nullif(trim(it->>'descripcion'), '');
    if coalesce((it->>'cantidad')::numeric, 0) <= 0 then raise exception 'Renglón %: la cantidad debe ser mayor que cero.', n; end if;
    if v_tipo = 'SERVICIO' then select nombre into v_desc from public.hos_servicios where id = v_ref and localidad_id = p_localidad;
    elsif v_tipo = 'PRODUCTO' then select nombre into v_desc from public.productos where id = v_ref and localidad_id = p_localidad;
    elsif v_tipo = 'DISPOSITIVO' then select nombre into v_desc from public.hos_dispositivos where id = v_ref and localidad_id = p_localidad;
    elsif v_tipo = 'OTRO' then v_ref := null;
    else raise exception 'Renglón %: elige el tipo.', n; end if;
    if v_desc is null then raise exception 'Renglón %: elige el artículo de la lista o escribe su descripción.', n; end if;
    insert into public.hos_paquete_sala_items (paquete_id, linea, tipo, servicio_id, producto_id, dispositivo_id, descripcion, cantidad, costo)
    values (v_id, n, v_tipo, case when v_tipo = 'SERVICIO' then v_ref end, case when v_tipo = 'PRODUCTO' then v_ref end, case when v_tipo = 'DISPOSITIVO' then v_ref end, v_desc, (it->>'cantidad')::numeric, coalesce(nullif(it->>'costo', '')::numeric, 0));
  end loop;
  return v_id;
end;
$f$;

-- ---------- Cargar el paquete a la cuenta del paciente ----------
-- Un solo cargo por el precio del paquete; los productos salen de la bodega a precio cero, porque ya van incluidos.
create or replace function public.hos_paquete_sala_aplicar(p_admision bigint, p_paquete bigint, p_bodega bigint default null, p_repetir boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare ad public.hos_admisiones; pq public.hos_paquetes_sala; it record; v_cargo bigint; n integer := 0;
begin
  select * into ad from public.hos_admisiones where id = p_admision for update;
  if ad.id is null or not public.puede_editar_catalogos() or not public.hos_org_mia(ad.organizacion_id) then raise exception 'No tienes permiso para cargar paquetes a esta cuenta.'; end if;
  if ad.estado <> 'ABIERTA' then raise exception 'La admisión no está abierta.'; end if;
  select * into pq from public.hos_paquetes_sala where id = p_paquete and localidad_id = ad.localidad_id and activo;
  if pq.id is null then raise exception 'El paquete no existe o no está activo.'; end if;
  if pq.precio <= 0 then raise exception 'El paquete no tiene precio: escríbelo antes de cargarlo.'; end if;
  if not p_repetir and exists (select 1 from public.hos_cargos where admision_id = ad.id and paquete_sala_id = pq.id) then raise exception 'Este paquete ya está cargado en la cuenta.'; end if;
  if p_bodega is not null and not exists (select 1 from public.bodegas where id = p_bodega and localidad_id = ad.localidad_id) then raise exception 'La bodega no es de esta empresa.'; end if;
  insert into public.hos_cargos (admision_id, tipo, descripcion, cantidad, precio, origen, paquete_sala_id) values (ad.id, 'PROCEDIMIENTO', 'PAQUETE DE SALA ' || pq.nombre, 1, pq.precio, 'QUIRÓFANO', pq.id);
  if p_bodega is not null then
    for it in select * from public.hos_paquete_sala_items where paquete_id = pq.id and producto_id is not null order by linea loop
      v_cargo := public.hos_despachar(ad.id, it.producto_id, it.cantidad, p_bodega, null, 0, null);
      update public.hos_cargos set paquete_sala_id = pq.id where id = v_cargo;
      n := n + 1;
    end loop;
  end if;
  return jsonb_build_object('total', pq.precio, 'despachados', n);
end;
$f$;
revoke execute on function public.hos_paquete_sala_guardar(bigint, bigint, jsonb), public.hos_paquete_sala_aplicar(bigint, bigint, bigint, boolean) from public, anon;
grant execute on function public.hos_paquete_sala_guardar(bigint, bigint, jsonb), public.hos_paquete_sala_aplicar(bigint, bigint, bigint, boolean) to authenticated;

notify pgrst, 'reload schema';
commit;
select 'Hospital: paquetes de sala y catálogo de dispositivos instalados.' as resultado;
