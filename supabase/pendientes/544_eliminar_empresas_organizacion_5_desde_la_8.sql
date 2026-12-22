-- Script 544 · Organización 5 (COOPERATIVA CONFIANZA): eliminar las empresas 5-08 en adelante (correlativo 8 o mayor)
-- y TODOS sus registros relacionados.
-- Recorre las llaves foráneas: primero borra los registros que dependen de otros (p. ej. el detalle contable de una compra),
-- luego los registros de la empresa (compras, partidas, proveedores, usuarios de la empresa, etc.) y al final la empresa.
--   · Todo se hace en una sola transacción: si algo falla, no se borra nada y se muestra el motivo.
--   · Las columnas que solo quedan en blanco al borrar (on delete set null) no se borran.
--   · No toca las empresas 5-01 a 5-07 ni otras organizaciones.
-- ATENCIÓN: lo eliminado no se puede recuperar (salvo con un respaldo).
-- Se puede ejecutar de nuevo: si ya no hay empresas 5-08 o mayores, no hace nada.
-- SQL Editor o: ejecutar.ps1 544

create temp table if not exists t544 (paso text, detalle text, registros bigint);
truncate t544;

-- Borra las filas de p_tabla que cumplen p_where, después de borrar (recursivamente) las filas que apuntan a ellas.
create or replace function pg_temp.borrar544(p_tabla regclass, p_where text, p_nivel int, p_ruta text) returns void
language plpgsql as $f$
declare
  r record; v_n bigint;
begin
  if p_nivel > 20 then raise exception 'Demasiados niveles de registros relacionados: %', p_ruta; end if;
  for r in
    select c.conrelid::regclass as hijo, c.confdeltype as regla,
           string_agg(quote_ident(a.attname), ', ' order by k.i) as cols,
           string_agg(quote_ident(f.attname), ', ' order by k.i) as refcols
      from pg_constraint c
      cross join lateral unnest(c.conkey, c.confkey) with ordinality as k(col, ref, i)
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.col
      join pg_attribute f on f.attrelid = c.confrelid and f.attnum = k.ref
     where c.contype = 'f' and c.confrelid = p_tabla
     group by c.oid, c.conrelid, c.confdeltype
  loop
    -- set null / set default: la base de datos solo deja la columna en blanco.
    -- Misma tabla (p. ej. cuenta padre): las filas se borran juntas en la misma instrucción.
    continue when r.regla in ('n', 'd') or r.hijo = p_tabla;
    if position(' > ' || r.hijo::text || ' >' in p_ruta || ' >') > 0 then
      raise exception 'Referencia circular entre tablas: % > %', p_ruta, r.hijo;
    end if;
    perform pg_temp.borrar544(r.hijo,
      format('(%s) in (select %s from %s where %s)', r.cols, r.refcols, p_tabla, p_where),
      p_nivel + 1, p_ruta || ' > ' || r.hijo::text);
  end loop;
  execute format('delete from %s where %s', p_tabla, p_where);
  get diagnostics v_n = row_count;
  if v_n > 0 then insert into t544 values ('2. Registros eliminados', p_tabla::text, v_n); end if;
end;
$f$;

do $e544$
declare
  v_org bigint; v_ids bigint[]; v_n bigint;
begin
  select id into v_org from public.organizaciones where codigo::text = '5';
  if v_org is null then
    insert into t544 values ('3. Resultado', 'No existe la organización 5. No se eliminó nada.', null); return;
  end if;

  select array_agg(id order by correlativo) into v_ids from public.localidades where organizacion_id = v_org and correlativo >= 8;
  if v_ids is null then
    insert into t544 values ('3. Resultado', 'La organización 5 no tiene empresas 5-08 o mayores. No hay nada que eliminar.', null); return;
  end if;

  insert into t544 select '1. Empresa a eliminar', codigo || ' · ' || nombre_comercial, null
    from public.localidades where id = any(v_ids) order by correlativo;

  -- Los períodos cerrados y demás controles de la carga histórica no bloquean este borrado.
  perform set_config('fin.migracion', 'si', true);

  begin
    perform pg_temp.borrar544('public.localidades'::regclass, format('id = any(%L::bigint[])', v_ids), 1, 'public.localidades');
    select registros into v_n from t544 where paso = '2. Registros eliminados' and detalle in ('localidades', 'public.localidades');
    insert into t544 values ('3. Resultado', 'Empresas 5-08 en adelante eliminadas con todos sus registros relacionados.', v_n);
  exception when others then
    -- Se deshace todo lo borrado en este bloque.
    delete from t544 where paso = '2. Registros eliminados';
    insert into t544 values ('3. Resultado', 'NO se eliminó nada: ' || sqlerrm, null);
  end;
end;
$e544$;

notify pgrst, 'reload schema';
select paso, detalle, sum(registros) as registros from t544 group by paso, detalle order by paso, detalle;
