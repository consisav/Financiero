-- Script 341 · Traslada TODOS los registros de la organización 16 (CONSISAV-11 del sistema anterior) a la organización 11 (Grupo SYQ Consultores).
--   Mueve localidades (sucursales), usuarios y cualquier otro registro de la base: toda columna organizacion_id, toda columna con llave a organizaciones
--   y las listas de organizaciones (columnas arreglo) que contengan la 16.
--   Las localidades de la 16 conservan su id (sus movimientos las siguen) y se renumeran después de la última localidad de la 11 (ej. 16-01 → 11-0N).
--   Su código anterior queda en localidades.localidad_anterior (ej. 16-01) para las migraciones que falten de Consisav.
--   Todo es una sola transacción: si algún dato de la 16 ya existe en la 11 con la misma llave única, NO se traslada nada y se indica cuál choca.
--   Durante el traslado de cada tabla se pausan sus disparadores (auditoría y bloqueos de meses cerrados), para no generar millones de filas de auditoría,
--   y se vuelven a activar en seguida dentro de la misma transacción (quedan igual que antes). El resultado muestra cuántas filas se movieron por tabla.
--   Las funciones no se modifican.
--   Al final la organización 16 queda vacía e inactiva (no se borra).
set statement_timeout = 0;
set lock_timeout = '60s';
alter table public.localidades add column if not exists localidad_anterior text;

-- Ejecuta un cambio en una tabla con sus disparadores activos pausados; los vuelve a activar al terminar. $1 = origen, $2 = destino.
create or replace function public.mig341_sin_disparadores(p_tabla regclass, p_sql text, p_origen bigint, p_destino bigint)
returns bigint language plpgsql as $$
declare v_tg text[]; t text; n bigint;
begin
  select coalesce(array_agg(tgname::text), '{}') into v_tg from pg_trigger where tgrelid = p_tabla and not tgisinternal and tgenabled <> 'D';
  foreach t in array v_tg loop execute format('alter table %s disable trigger %I', p_tabla, t); end loop;
  execute p_sql using p_origen, p_destino;
  get diagnostics n = row_count;
  foreach t in array v_tg loop execute format('alter table %s enable trigger %I', p_tabla, t); end loop;
  return n;
end $$;

create or replace function public.mig341_trasladar_organizacion(p_origen bigint, p_destino bigint)
returns table (tabla text, columna text, filas bigint)
language plpgsql as $$
declare
  r record; n bigint; v_hay boolean; v_choques text := ''; v_fks text[] := '{}'; i int;
begin
  if not exists (select 1 from public.organizaciones where id = p_origen) then raise exception 'No existe la organización %.', p_origen; end if;
  if not exists (select 1 from public.organizaciones where id = p_destino) then raise exception 'No existe la organización %.', p_destino; end if;

  -- 0) Llaves foráneas compuestas que incluyen organizacion_id (ej. localidad_id + organizacion_id): se quitan durante el traslado
  --    y se vuelven a crear al final con su misma definición (se validan contra los datos ya trasladados).
  for r in
    select fk.conrelid::regclass::text t, fk.conname::text nombre, pg_get_constraintdef(fk.oid) def
    from pg_constraint fk
    where fk.contype = 'f' and array_length(fk.conkey, 1) > 1
      and (exists (select 1 from pg_attribute a where a.attrelid = fk.conrelid and a.attnum = any(fk.conkey) and a.attname = 'organizacion_id')
        or exists (select 1 from pg_attribute a where a.attrelid = fk.confrelid and a.attnum = any(fk.confkey) and a.attname = 'organizacion_id'))
    order by 1, 2
  loop
    v_fks := v_fks || array[[r.t, r.nombre, r.def]];
    execute format('alter table %s drop constraint %I', r.t, r.nombre);
  end loop;

  -- 1) Localidades: se renumeran después de la última de la organización destino y pasan a ella.
  n := public.mig341_sin_disparadores('public.localidades', $q$
    with nuevas as (
      select id, (select coalesce(max(correlativo), 0) from public.localidades where organizacion_id = $2) + row_number() over (order by correlativo, id) nc
      from public.localidades where organizacion_id = $1
    )
    update public.localidades l
       set localidad_anterior = coalesce(l.localidad_anterior, l.codigo),
           correlativo = x.nc,
           codigo = (select codigo from public.organizaciones where id = $2) || '-' || lpad(x.nc::text, 2, '0'),
           organizacion_id = $2
      from nuevas x where x.id = l.id $q$, p_origen, p_destino);
  tabla := 'public.localidades'; columna := 'organizacion_id (renumeradas)'; filas := n; return next;

  -- 2) Choques: llaves únicas que incluyen la organización, con un mismo valor en la origen y en la destino.
  for r in
    with orgcols as (
      select a.attrelid rel, a.attname::text col
      from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace s on s.oid = c.relnamespace
      where c.relkind in ('r', 'p') and s.nspname not in ('pg_catalog', 'information_schema', 'pg_toast') and a.attnum > 0 and not a.attisdropped
        and a.attname = 'organizacion_id' and c.oid <> 'public.organizaciones'::regclass
      union
      select fk.conrelid, a.attname::text
      from pg_constraint fk join pg_attribute a on a.attrelid = fk.conrelid and a.attnum = fk.conkey[1]
      where fk.contype = 'f' and array_length(fk.conkey, 1) = 1 and fk.confrelid = 'public.organizaciones'::regclass and fk.conrelid <> 'public.organizaciones'::regclass
    )
    select i.indrelid::regclass::text t, oc.col,
           (select array_agg(a.attname::text order by k.ord) from unnest(i.indkey) with ordinality k(attnum, ord) join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum) cols
    from pg_index i join orgcols oc on oc.rel = i.indrelid
    where i.indisunique and i.indpred is null
      and exists (select 1 from pg_attribute a where a.attrelid = i.indrelid and a.attname = oc.col and a.attnum = any(i.indkey))
  loop
    execute format('select count(*) from %s a where a.%I = $1 and exists (select 1 from %s b where b.%I = $2%s)', r.t, r.col, r.t, r.col,
      coalesce((select string_agg(format(' and b.%1$I = a.%1$I', c), '') from unnest(r.cols) c where c <> r.col), ''))
      into n using p_origen, p_destino;
    if n > 0 then v_choques := v_choques || format(E'\n  %s (%s): %s filas', r.t, array_to_string(r.cols, ', '), n); end if;
  end loop;
  if v_choques <> '' then
    raise exception 'No se trasladó nada. Estos datos de la organización % ya existen en la %:%', p_origen, p_destino, v_choques;
  end if;

  -- 3) Columnas organizacion_id o con llave a organizaciones, en todas las tablas.
  for r in
    with orgcols as (
      select a.attrelid rel, a.attname::text col
      from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace s on s.oid = c.relnamespace
      where c.relkind in ('r', 'p') and s.nspname not in ('pg_catalog', 'information_schema', 'pg_toast') and a.attnum > 0 and not a.attisdropped
        and a.attname = 'organizacion_id' and c.oid <> 'public.organizaciones'::regclass
        and format_type(a.atttypid, null) in ('bigint', 'integer', 'smallint', 'numeric')
      union
      select fk.conrelid, a.attname::text
      from pg_constraint fk join pg_attribute a on a.attrelid = fk.conrelid and a.attnum = fk.conkey[1]
      where fk.contype = 'f' and array_length(fk.conkey, 1) = 1 and fk.confrelid = 'public.organizaciones'::regclass and fk.conrelid <> 'public.organizaciones'::regclass
    )
    select rel::regclass::text t, col from orgcols order by 1, 2
  loop
    execute format('select exists (select 1 from %s where %I = $1)', r.t, r.col) into v_hay using p_origen;
    continue when not v_hay;
    n := public.mig341_sin_disparadores(r.t::regclass, format('update %s set %I = $2 where %I = $1', r.t, r.col, r.col), p_origen, p_destino);
    if n > 0 then tabla := r.t; columna := r.col; filas := n; return next; end if;
  end loop;

  -- 4) Listas de organizaciones (columnas arreglo con "organizacion" en el nombre).
  for r in
    select format('%I.%I', c.table_schema, c.table_name) t, c.column_name::text col
    from information_schema.columns c
    join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name and x.table_type = 'BASE TABLE'
    where c.table_schema not in ('pg_catalog', 'information_schema') and c.data_type = 'ARRAY' and c.column_name ilike '%organizacion%'
      and c.udt_name in ('_int2', '_int4', '_int8', '_numeric')
  loop
    execute format('select exists (select 1 from %s where $1 = any(%I))', r.t, r.col) into v_hay using p_origen;
    continue when not v_hay;
    n := public.mig341_sin_disparadores(r.t::regclass,
      format('update %1$s set %2$I = (select array_agg(distinct v order by v) from unnest(array_replace(%2$I, $1, $2)) v) where $1 = any(%2$I)', r.t, r.col), p_origen, p_destino);
    if n > 0 then tabla := r.t; columna := r.col || ' (lista)'; filas := n; return next; end if;
  end loop;

  -- Se vuelven a crear las llaves foráneas compuestas.
  if array_length(v_fks, 1) > 0 then
    for i in 1 .. array_length(v_fks, 1) loop
      execute format('alter table %s add constraint %I %s', v_fks[i][1], v_fks[i][2], v_fks[i][3]);
    end loop;
    tabla := 'llaves foráneas compuestas'; columna := 'quitadas y creadas de nuevo'; filas := array_length(v_fks, 1); return next;
  end if;

  -- 5) La organización origen queda vacía e inactiva (no se borra).
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'organizaciones' and column_name = 'activo') then
    execute 'update public.organizaciones set activo = false where id = $1' using p_origen;
    tabla := 'public.organizaciones'; columna := 'activo = false (organización ' || p_origen || ')'; filas := 1; return next;
  end if;

  -- 6) Resumen: localidades que quedan en la organización destino.
  for r in select l.codigo, l.localidad_anterior, l.nombre_comercial from public.localidades l where l.organizacion_id = p_destino order by l.correlativo loop
    tabla := 'RESULTADO · localidad ' || r.codigo; columna := coalesce('antes ' || r.localidad_anterior, 'propia') || ' · ' || coalesce(r.nombre_comercial, ''); filas := null; return next;
  end loop;
end $$;

notify pgrst, 'reload schema';
-- Las funciones mig341_ se quitan en el siguiente script (el editor solo muestra el resultado de la última instrucción).
select * from public.mig341_trasladar_organizacion(16, 11);
