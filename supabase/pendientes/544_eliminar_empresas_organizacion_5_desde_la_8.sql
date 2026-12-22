-- Script 544 · Organización 5 (COOPERATIVA CONFIANZA): eliminar las empresas 5-08 en adelante (correlativo 8 o mayor).
-- Revisa todas las tablas que apuntan a la empresa (llaves foráneas hacia localidades):
--   · Si alguna de esas empresas tiene registros que la bloquean (compras, partidas, usuarios, etc.), NO elimina ninguna empresa
--     y muestra qué tabla y cuántos registros lo impiden.
--   · Las tablas con borrado en cascada o que quedan en blanco (on delete cascade / set null) no bloquean: se informan.
--   · Si no hay bloqueos, elimina las empresas y muestra cuáles.
-- Se puede ejecutar de nuevo: si ya no hay empresas 8 o mayores, no hace nada.
-- SQL Editor o: ejecutar.ps1 544

create temp table if not exists t544 (paso text, detalle text, registros bigint);
truncate t544;

do $e544$
declare
  v_org bigint; v_ids bigint[]; v_r record; v_n bigint; v_bloq bigint := 0;
begin
  select id into v_org from public.organizaciones where codigo::text = '5';
  if v_org is null then
    insert into t544 values ('Resultado', 'No existe la organización 5. No se eliminó nada.', null); return;
  end if;

  select array_agg(id order by correlativo) into v_ids from public.localidades where organizacion_id = v_org and correlativo >= 8;
  if v_ids is null then
    insert into t544 values ('Resultado', 'La organización 5 no tiene empresas 5-08 o mayores. No hay nada que eliminar.', null); return;
  end if;

  insert into t544 select '1. Empresa a eliminar', codigo || ' · ' || nombre_comercial, null
    from public.localidades where id = any(v_ids) order by correlativo;

  -- Todas las columnas que apuntan a localidades.id
  for v_r in
    select c.conrelid::regclass::text as tabla, a.attname as columna, c.confdeltype as regla
      from pg_constraint c
      cross join lateral unnest(c.conkey, c.confkey) as k(col, ref)
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.col
      join pg_attribute r on r.attrelid = c.confrelid and r.attnum = k.ref
     where c.contype = 'f' and c.confrelid = 'public.localidades'::regclass and r.attname = 'id'
  loop
    execute format('select count(*) from %s where %I = any($1)', v_r.tabla, v_r.columna) into v_n using v_ids;
    if v_n > 0 then
      if v_r.regla in ('c', 'n', 'd') then
        insert into t544 values ('2. Se borra o queda en blanco con la empresa', v_r.tabla || '.' || v_r.columna, v_n);
      else
        insert into t544 values ('3. BLOQUEA la eliminación', v_r.tabla || '.' || v_r.columna, v_n);
        v_bloq := v_bloq + v_n;
      end if;
    end if;
  end loop;

  if v_bloq > 0 then
    insert into t544 values ('Resultado', 'NO se eliminó ninguna empresa: tienen registros en las tablas del paso 3. Revísalos antes de eliminarlas.', v_bloq);
    return;
  end if;

  delete from public.localidades where id = any(v_ids);
  get diagnostics v_n = row_count;
  insert into t544 values ('Resultado', 'Empresas eliminadas de la organización 5 (de la 5-08 en adelante).', v_n);
end;
$e544$;

notify pgrst, 'reload schema';
select * from t544 order by paso, detalle;
