-- Script 812 · Administración › Procesos › Depuración de empresas: registro de las empresas de una organización cuya última operación
--   es anterior a una fecha (o que nunca tuvieron), con lo que tiene cada una y la decisión de eliminarla o conservarla.
--   Aquí no se borra nada: la eliminación se hace con el script de supabase/opcionales, que solo toma las marcadas «ELIMINAR».
--   Solo el Super Administrador Global. Se puede ejecutar las veces que sea necesario.
create table if not exists public.empresas_depuracion (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  empresa_id bigint not null unique, -- sin llave foránea: el registro queda aunque la empresa ya no exista
  codigo text not null, nombre text, nit text, corte date not null,
  tipo text not null check (tipo in ('ANTERIOR', 'SIN MOVIMIENTO')),
  ultimo date, origen text, movimientos bigint not null default 0, detalle jsonb not null default '[]'::jsonb, usuarios text,
  decision text not null check (decision in ('ELIMINAR', 'CONSERVAR', 'POR DECIDIR')), motivo text, decidido_por_nombre text, decidido_en timestamptz,
  estado text not null default 'REGISTRADA' check (estado in ('REGISTRADA', 'ELIMINADA')), eliminado_en timestamptz,
  registrado_por_nombre text, registrado_en timestamptz not null default now(), revisado_en timestamptz not null default now()
);
create index if not exists empresas_depuracion_organizacion on public.empresas_depuracion (organizacion_id, estado);
alter table public.empresas_depuracion enable row level security;
drop policy if exists empresas_depuracion_ver on public.empresas_depuracion;
create policy empresas_depuracion_ver on public.empresas_depuracion for select to authenticated using ((select public.es_superadmin_global()));
revoke all on public.empresas_depuracion from public, anon, authenticated;
grant select on public.empresas_depuracion to authenticated;

-- Relaciones sin índice que hacían lenta la eliminación de cuentas y cajas.
create index if not exists ix_tipos_producto_cuenta_inventario on public.tipos_producto (cuenta_inventario_id);
create index if not exists ix_tipos_producto_cuenta_facturacion on public.tipos_producto (cuenta_facturacion_id);
create index if not exists ix_compras_inv_contable_ant_cuenta on public.compras_inventario_contable_anteriores (cuenta_id);
create index if not exists ix_caja_liquidacion_documentos_caja on public.caja_liquidacion_documentos (caja_id);

-- Última operación de cada empresa en todas las tablas que llevan empresa. Lo que no está en la lista de catálogos y parámetros cuenta como operación.
create or replace function public.empresas_ultima_operacion(p_org bigint)
returns table (empresa_id bigint, ultimo date, origen text, movimientos bigint, detalle jsonb)
language plpgsql volatile security definer set search_path to '' as $$
declare r record; v_ids bigint[]; v_f text;
  v_nombres constant jsonb := '{"partidas":"Pólizas contables","compras":"Compras","compras_anteriores_sin_valor":"Compras sin valor","carga_sat_lineas":"Compras de la SAT","carga_sat_ventas_lineas":"Ventas de la SAT","ventas_libro_anteriores":"Libro de ventas","caja_periodos":"Caja chica","cargas_sat":"Archivos de la SAT","facturas_venta":"Facturas de venta","movimientos_bancarios":"Movimientos bancarios"}';
  v_catalogos constant text[] := array['parametros_generales','parametros_compras','parametros_cargas','catalogos_cuentas','catalogos_centros','tipos_cuenta','transacciones_contables','cajas_chicas','bancos','proveedores','perfiles','perfil_empresas','usuarios_migrados','bitacora_cambios'];
begin
  if (select auth.uid()) is not null and not public.es_superadmin_global() then raise exception 'Solo el Super Administrador Global puede revisar la depuración de empresas.' using errcode = '42501'; end if;
  select array_agg(l.id) into v_ids from public.localidades l where l.organizacion_id = p_org;
  drop table if exists pg_temp.dep_ops;
  create temp table dep_ops (e bigint, t text, n bigint, f date) on commit drop;
  for r in select c.relname::text as t, array_agg(a.attname::text) as cols from pg_catalog.pg_class c join pg_catalog.pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> all (v_catalogos) group by 1 having 'localidad_id' = any (array_agg(a.attname::text)) loop
    v_f := case when r.t = 'caja_periodos' then 'make_date(x.anio::int, x.mes::int, 1)'
      when 'fecha_emision' = any (r.cols) then '(x.fecha_emision::timestamptz at time zone ''America/Guatemala'')::date'
      when 'fecha_documento' = any (r.cols) then 'x.fecha_documento::date' when 'fecha' = any (r.cols) then 'x.fecha::date'
      when 'creado_en' = any (r.cols) then 'x.creado_en::date' else 'null::date' end;
    execute format('insert into pg_temp.dep_ops select x.localidad_id, %L, count(*), max(%s) from public.%I x where x.localidad_id = any ($1) group by 1', r.t, v_f, r.t) using v_ids;
  end loop;
  return query select o.e, max(o.f), (array_agg(coalesce(v_nombres ->> o.t, o.t) order by o.f desc nulls last))[1], sum(o.n)::bigint,
    jsonb_agg(jsonb_build_object('tabla', coalesce(v_nombres ->> o.t, o.t), 'n', o.n, 'hasta', o.f) order by o.f desc nulls last, o.t) from pg_temp.dep_ops o group by o.e;
end $$;

-- Revisa la organización y deja registradas las empresas sin operaciones desde la fecha de corte. Respeta las decisiones ya tomadas.
create or replace function public.empresas_depuracion_registrar(p_org bigint, p_corte date default '2025-12-01')
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_nombre text; n integer; q integer;
begin
  if (select auth.uid()) is not null and not public.es_superadmin_global() then raise exception 'Solo el Super Administrador Global puede registrar la depuración de empresas.' using errcode = '42501'; end if;
  if p_corte is null or p_corte > current_date then raise exception 'La fecha de corte no puede ser posterior a hoy.'; end if;
  select coalesce((select nullif(split_part(p.nombre, ' ', 1), '') from public.perfiles p where p.id = (select auth.uid())), 'sistema') into v_nombre;
  drop table if exists pg_temp.dep_res;
  create temp table dep_res on commit drop as
  select l.id as empresa_id, l.codigo, l.nombre_comercial as nombre, l.nit, o.ultimo, o.origen, coalesce(o.movimientos, 0) as movimientos, coalesce(o.detalle, '[]'::jsonb) as detalle,
    (select string_agg(p.usuario, ', ' order by p.usuario) from public.perfiles p where p.activo and p.localidad_principal_id = l.id) as usuarios
  from public.localidades l left join public.empresas_ultima_operacion(p_org) o on o.empresa_id = l.id
  where l.organizacion_id = p_org and (o.ultimo is null or o.ultimo < p_corte);
  delete from public.empresas_depuracion d where d.organizacion_id = p_org and d.estado = 'REGISTRADA' and not exists (select 1 from pg_temp.dep_res r where r.empresa_id = d.empresa_id);
  get diagnostics q = row_count;
  insert into public.empresas_depuracion as d (organizacion_id, empresa_id, codigo, nombre, nit, corte, tipo, ultimo, origen, movimientos, detalle, usuarios, decision, motivo, registrado_por_nombre)
  select p_org, r.empresa_id, r.codigo, r.nombre, r.nit, p_corte, case when r.movimientos = 0 then 'SIN MOVIMIENTO' else 'ANTERIOR' end, r.ultimo, r.origen, r.movimientos, r.detalle, r.usuarios,
    case when r.usuarios is not null then 'CONSERVAR' when r.movimientos = 0 or r.ultimo is null then 'POR DECIDIR' else 'ELIMINAR' end,
    case when r.usuarios is not null then 'Es la empresa principal de usuarios activos' end, v_nombre
  from pg_temp.dep_res r
  on conflict (empresa_id) do update set codigo = excluded.codigo, nombre = excluded.nombre, nit = excluded.nit, corte = excluded.corte, tipo = excluded.tipo, ultimo = excluded.ultimo, origen = excluded.origen,
    movimientos = excluded.movimientos, detalle = excluded.detalle, usuarios = excluded.usuarios, revisado_en = now(),
    decision = case when d.decidido_en is null then excluded.decision else d.decision end, motivo = case when d.decidido_en is null then excluded.motivo else d.motivo end
    where d.estado = 'REGISTRADA';
  get diagnostics n = row_count;
  return jsonb_build_object('registradas', n, 'retiradas', q);
end $$;

create or replace function public.empresas_depuracion_decidir(p_ids bigint[], p_decision text, p_motivo text default null)
returns integer language plpgsql security definer set search_path to '' as $$
declare n integer;
begin
  if (select auth.uid()) is not null and not public.es_superadmin_global() then raise exception 'Solo el Super Administrador Global puede decidir la depuración de empresas.' using errcode = '42501'; end if;
  if p_decision not in ('ELIMINAR', 'CONSERVAR', 'POR DECIDIR') then raise exception 'La decisión no es válida.'; end if;
  if p_decision = 'ELIMINAR' and exists (select 1 from public.empresas_depuracion d where d.id = any (p_ids) and d.usuarios is not null) then
    raise exception 'Una de las empresas es la principal de usuarios activos: cámbiales primero su empresa principal y vuelve a revisar.'; end if;
  update public.empresas_depuracion set decision = p_decision, motivo = nullif(btrim(p_motivo), ''), decidido_en = now(),
    decidido_por_nombre = coalesce((select nullif(split_part(p.nombre, ' ', 1), '') from public.perfiles p where p.id = (select auth.uid())), 'sistema')
  where id = any (p_ids) and estado = 'REGISTRADA';
  get diagnostics n = row_count; return n;
end $$;

revoke all on function public.empresas_ultima_operacion(bigint), public.empresas_depuracion_registrar(bigint, date), public.empresas_depuracion_decidir(bigint[], text, text) from public, anon;
grant execute on function public.empresas_depuracion_registrar(bigint, date), public.empresas_depuracion_decidir(bigint[], text, text) to authenticated;
revoke all on function public.empresas_ultima_operacion(bigint) from authenticated;

insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select o.modulo_id, 'procesos', 'Procesos', 'depuracion-empresas', 'Depuración de empresas', 156 from public.opciones_sistema o
where o.clave = 'cierre-administrativo' and not exists (select 1 from public.opciones_sistema x where x.modulo_id = o.modulo_id and x.clave = 'depuracion-empresas');
notify pgrst, 'reload schema';
