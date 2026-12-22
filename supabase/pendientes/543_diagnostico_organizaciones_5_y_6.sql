-- Script 543 · Diagnóstico de SOLO LECTURA de las organizaciones 5 y 6 (servidor «Cooperativa-Consorcio»), antes de migrar
-- el archivo «Cooperativa-Consorcio hasta 21-12-2026». No cambia nada. Muestra:
--   1. Las organizaciones con código 5 y 6 (si existen).
--   2. Sus empresas con el número de LOCALIDAD del sistema anterior.
--   3. Cuántos registros tiene cada tabla de esas organizaciones y la fecha más reciente (si la tabla tiene columna fecha).
-- Se puede ejecutar en el SQL Editor o con: ejecutar.ps1 543

with org as (
  select o.id, o.codigo, o.nombre from public.organizaciones o where o.codigo::text in ('5', '6')
),
tabs as (
  select c.table_name,
         exists (select 1 from information_schema.columns f
                  where f.table_schema = 'public' and f.table_name = c.table_name and f.column_name = 'fecha') as tiene_fecha
    from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
   where c.table_schema = 'public' and c.column_name = 'organizacion_id'
),
conteo as (
  select org.codigo, tabs.table_name,
         (xpath('/row/n/text()', query_to_xml(format(
            'select count(*) as n%s from public.%I where organizacion_id = %s',
            case when tabs.tiene_fecha then ', max(fecha)::text as f' else '' end, tabs.table_name, org.id), false, true, '')))[1]::text::bigint as n,
         case when tabs.tiene_fecha then (xpath('/row/f/text()', query_to_xml(format(
            'select max(fecha)::text as f from public.%I where organizacion_id = %s', tabs.table_name, org.id), false, true, '')))[1]::text end as ultima
    from org cross join tabs
)
select '1. Organización' as seccion, codigo::text as organizacion, nombre as detalle, null::bigint as registros, null::text as fecha_mas_reciente
  from org
union all
select '1. Organización', x.c, 'NO EXISTE en la base de datos', null, null
  from (values ('5'), ('6')) x(c) where not exists (select 1 from org where org.codigo::text = x.c)
union all
select '2. Empresa', o.codigo::text,
       l.codigo || ' · ' || l.nombre_comercial || ' · LOCALIDAD anterior ' || coalesce(l.empresa_anterior, '—') || ' · código anterior ' || coalesce(l.localidad_anterior, '—'),
       null, null
  from public.localidades l join org o on o.id = l.organizacion_id
union all
select '3. Tabla', codigo::text, table_name, n, ultima from conteo where n > 0
order by 1, 2, 3;
