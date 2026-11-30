-- Script 340 · Verifica el traslado de la organización 17 a la 12 (script 339) y quita sus funciones auxiliares. No cambia datos.
--   MOVIDAS:   filas de cada tabla que pertenecen a las localidades trasladadas (antes 17-xx), ya en la organización 12.
--              Las tablas que solo tienen localidad_id (partidas, saldos, libro de ventas, archivos SAT…) se trasladaron con su localidad.
--   PENDIENTE: filas que todavía dicen organización 17, o cuya organizacion_id no coincide con la de su localidad (debe salir vacío).
set statement_timeout = 0;
drop function if exists public.mig339_trasladar_organizacion(bigint, bigint);
drop function if exists public.mig339_sin_disparadores(regclass, text, bigint, bigint);

with locs as (select array_agg(id) ids from public.localidades where organizacion_id = 12 and localidad_anterior like '17-%'),
tablas as (
  select c.table_schema s, c.table_name t,
         bool_or(c.column_name = 'localidad_id') con_loc,
         array_agg(c.column_name::text) filter (where c.column_name ilike '%organizacion%' and c.data_type in ('bigint', 'integer', 'smallint', 'numeric')) cols_org
  from information_schema.columns c
  join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name and x.table_type = 'BASE TABLE'
  where c.table_schema not in ('pg_catalog', 'information_schema') and not (c.table_schema = 'public' and c.table_name = 'organizaciones')
  group by 1, 2
),
q as (
  select s, t, con_loc, cols_org,
    case when con_loc then (xpath('/row/n/text()', query_to_xml(format('select count(*) n from %I.%I where localidad_id = any(%L::bigint[])', s, t, (select ids from locs)), false, true, '')))[1]::text::bigint end movidas,
    (select coalesce(sum((xpath('/row/n/text()', query_to_xml(format('select count(*) n from %I.%I where %I = 17', s, t, col), false, true, '')))[1]::text::bigint), 0) from unnest(coalesce(cols_org, '{}')) col) con_origen,
    case when con_loc and 'organizacion_id' = any(coalesce(cols_org, '{}')) then
      (xpath('/row/n/text()', query_to_xml(format('select count(*) n from %I.%I a join public.localidades l on l.id = a.localidad_id where a.organizacion_id <> l.organizacion_id', s, t), false, true, '')))[1]::text::bigint end distinta
  from tablas where con_loc or cols_org is not null
)
select 'MOVIDAS' seccion, s || '.' || t tabla, movidas filas from q where movidas > 0
union all
select 'PENDIENTE · dice organización 17', s || '.' || t, con_origen from q where con_origen > 0
union all
select 'PENDIENTE · organización distinta a la de su localidad', s || '.' || t, distinta from q where distinta > 0
union all
select 'RESUMEN · organización 17', 'activo = ' || coalesce(to_jsonb(o) ->> 'activo', '?'), (select count(*) from public.localidades where organizacion_id = 17)
from public.organizaciones o where o.id = 17
order by 1 desc, 3 desc;
