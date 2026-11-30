-- Script 343 · Verifica que en las organizaciones 13 a 17 (CONSISAV-8 a CONSISAV-12 del sistema anterior) no quede ningún registro y luego las elimina.
--   Sus datos ya se trasladaron: 13 → 8 (script 337), 14 → 9 (334), 15 → 10 (332), 16 → 11 (341) y 17 → 12 (339).
--   Revisa TODAS las tablas de la base: columnas organizacion_id, columnas con llave a organizaciones y listas de organizaciones (arreglos).
--   Si queda aunque sea un registro, NO elimina nada y muestra en qué tabla está (estado PENDIENTE).
--   Si no queda ninguno, elimina las 5 organizaciones en la misma instrucción y lo indica (estado ELIMINADA). No se puede deshacer.
set statement_timeout = 0;
with cols as (
  -- Columnas organizacion_id y columnas con llave a organizaciones (en organizaciones solo las que apuntan a otra organización, ej. padre).
  select distinct format('%I.%I', n.nspname, c.relname) t, a.attname::text col, false arreglo, c.oid = 'public.organizaciones'::regclass propia
  from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and n.nspname not in ('pg_catalog', 'information_schema', 'pg_toast') and a.attnum > 0 and not a.attisdropped
    and ((a.attname = 'organizacion_id' and format_type(a.atttypid, null) in ('bigint', 'integer', 'smallint', 'numeric'))
      or exists (select 1 from pg_constraint fk where fk.contype = 'f' and fk.conrelid = c.oid and fk.confrelid = 'public.organizaciones'::regclass and a.attnum = any(fk.conkey)))
    and not (c.oid = 'public.organizaciones'::regclass and a.attname = 'id')
  union
  -- Listas de organizaciones (arreglos con «organizacion» en el nombre).
  select format('%I.%I', c.table_schema, c.table_name), c.column_name::text, true, false
  from information_schema.columns c join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name and x.table_type = 'BASE TABLE'
  where c.table_schema not in ('pg_catalog', 'information_schema') and c.data_type = 'ARRAY' and c.column_name ilike '%organizacion%' and c.udt_name in ('_int2', '_int4', '_int8', '_numeric')
),
pend as (
  select t, col, (xpath('/row/n/text()', query_to_xml(
           case when arreglo then format('select count(*) n from %s where %I && array[13, 14, 15, 16, 17]::%s', t, col,
                                         (select format_type(atttypid, atttypmod) from pg_attribute where attrelid = t::regclass and attname = col))
                when propia then format('select count(*) n from %s where %I between 13 and 17 and id not between 13 and 17', t, col)
                else format('select count(*) n from %s where %I between 13 and 17', t, col) end, false, true, '')))[1]::text::bigint n
  from cols
),
total as (select coalesce(sum(n), 0) n from pend),
borradas as (
  delete from public.organizaciones o where o.id between 13 and 17 and (select n from total) = 0
  returning o.id, coalesce(to_jsonb(o) ->> 'nombre', '') nombre, coalesce(to_jsonb(o) ->> 'organizacion_anterior', '') anterior
)
select 1 orden, 'PENDIENTE' estado, t || '.' || col detalle, n registros from pend where n > 0
union all
select 2, 'ELIMINADA', 'Organización ' || id || ' · ' || nombre || case when anterior <> '' then ' (' || anterior || ')' else '' end, 0 from borradas
union all
select 3, case when (select n from total) = 0 then 'RESUMEN · sin registros pendientes' else 'RESUMEN · NO SE ELIMINÓ NADA' end,
       'Organizaciones 13 a 17 que quedan: ' || ((select count(*) from public.organizaciones where id between 13 and 17) - (select count(*) from borradas)), (select n from total)
order by 1, 3;
