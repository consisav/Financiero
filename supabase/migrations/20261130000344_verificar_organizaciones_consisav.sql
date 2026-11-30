-- Script 344 · Verificación final (solo lectura, no cambia nada) de las organizaciones de Consisav después de los traslados 332 a 343.
--   ORGANIZACIÓN: cada organización destino (8 a 12) con sus empresas y de dónde venían (localidad_anterior).
--   DATOS:        registros de las empresas trasladadas en las tablas principales (contabilidad, compras, ventas, bancos, SAT, FEL, usuarios).
--   REVISIÓN:     controles que deben salir en 0: organizaciones 13 a 17 que queden, registros que apunten a una organización que no existe,
--                 registros cuya organización no es la de su empresa, disparadores apagados y funciones auxiliares de los traslados.
set statement_timeout = 0;
with org as (select id, coalesce(to_jsonb(o) ->> 'nombre', '') nombre from public.organizaciones o where id between 8 and 12),
locs as (select l.id, l.organizacion_id, l.codigo, l.localidad_anterior from public.localidades l where l.organizacion_id between 8 and 12 and l.localidad_anterior ~ '^1[3-7]-'),
tablas(n, titulo, t) as (values
  (1, 'Partidas contables', 'partidas'), (2, 'Saldos mensuales anteriores', 'saldos_mensuales_anteriores'), (3, 'Compras', 'compras'), (4, 'Proveedores', 'proveedores'),
  (5, 'Libro de ventas anterior', 'ventas_libro_anteriores'), (6, 'Facturas de venta', 'facturas_venta'), (7, 'Clientes', 'clientes'), (8, 'Bancos', 'bancos'),
  (9, 'Cuentas bancarias', 'cuentas_bancarias'), (10, 'Cargas SAT', 'cargas_sat'), (11, 'Facturas SAT recibidas', 'carga_sat_lineas'),
  (12, 'Facturas SAT emitidas', 'carga_sat_ventas_lineas'), (13, 'DTE (historial FEL)', 'sat_dte'), (14, 'Notas de crédito', 'notas_venta'),
  (15, 'Anulaciones DTE', 'anulaciones_dte'), (16, 'Usuarios', 'perfiles')),
datos as (
  select t.n, t.titulo, o.id org,
    case when to_regclass('public.' || t.t) is null then null
         when exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = t.t and column_name = 'localidad_id')
           then (xpath('/row/c/text()', query_to_xml(format('select count(*) c from public.%I where localidad_id in (select id from public.localidades where organizacion_id = %s and localidad_anterior ~ ''^1[3-7]-'')', t.t, o.id), false, true, '')))[1]::text::bigint
         else (xpath('/row/c/text()', query_to_xml(format('select count(*) c from public.%I where organizacion_id = %s', t.t, o.id), false, true, '')))[1]::text::bigint end c
  from tablas t cross join org o
),
orgcols as (
  select distinct format('%I.%I', n.nspname, c.relname) t, a.attname::text col,
         exists (select 1 from pg_attribute x where x.attrelid = c.oid and x.attname = 'localidad_id' and not x.attisdropped) con_loc
  from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast') and a.attnum > 0 and not a.attisdropped
    and a.attname = 'organizacion_id' and format_type(a.atttypid, null) in ('bigint', 'integer', 'smallint', 'numeric') and c.oid <> 'public.organizaciones'::regclass
),
huerfanos as (
  select t, (xpath('/row/c/text()', query_to_xml(format('select count(*) c from %s x where x.%I is not null and not exists (select 1 from public.organizaciones o where o.id = x.%I)', t, col, col), false, true, '')))[1]::text::bigint c
  from orgcols
),
distintos as (
  select t, (xpath('/row/c/text()', query_to_xml(format('select count(*) c from %s x join public.localidades l on l.id = x.localidad_id where x.organizacion_id <> l.organizacion_id and l.organizacion_id between 8 and 12', t), false, true, '')))[1]::text::bigint c
  from orgcols where con_loc
)
select 1 orden, 'ORGANIZACIÓN ' || lpad(o.id::text, 2, '0') seccion, o.nombre detalle,
       (select count(*) from locs l where l.organizacion_id = o.id)::text || ' empresas trasladadas: ' ||
       coalesce((select string_agg(l.codigo || ' (antes ' || l.localidad_anterior || ')', ', ' order by l.codigo) from locs l where l.organizacion_id = o.id), 'ninguna') valor
from org o
union all
select 2, 'DATOS · organización ' || lpad(d.org::text, 2, '0'), lpad(d.n::text, 2, '0') || '. ' || d.titulo, coalesce(d.c::text, 'tabla no existe') from datos d where d.c is distinct from 0
union all
select 3, 'REVISIÓN', 'Organizaciones 13 a 17 que quedan (debe ser 0)', (select count(*) from public.organizaciones where id between 13 and 17)::text
union all
select 3, 'REVISIÓN', 'Empresas en organizaciones 13 a 17 (debe ser 0)', (select count(*) from public.localidades where organizacion_id between 13 and 17)::text
union all
select 3, 'REVISIÓN', 'Registros con una organización que no existe (debe ser 0)', coalesce((select sum(c) from huerfanos), 0)::text ||
       coalesce(' · ' || (select string_agg(t || ': ' || c, ', ') from huerfanos where c > 0), '')
union all
select 3, 'REVISIÓN', 'Registros con organización distinta a la de su empresa (debe ser 0)', coalesce((select sum(c) from distintos), 0)::text ||
       coalesce(' · ' || (select string_agg(t || ': ' || c, ', ') from distintos where c > 0), '')
union all
select 3, 'REVISIÓN', 'Disparadores apagados (debe ser 0)', (select count(*) from pg_trigger g join pg_class c on c.oid = g.tgrelid join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and not g.tgisinternal and g.tgenabled = 'D')::text
union all
select 3, 'REVISIÓN', 'Funciones auxiliares de los traslados que quedan (debe ser 0)', (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname ~ '^mig3(3[2-9]|4[0-3])_')::text
order by 1, 2, 3;
