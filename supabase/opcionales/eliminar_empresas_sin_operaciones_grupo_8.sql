-- Elimina del grupo 8 las empresas marcadas «ELIMINAR» en Administración › Procesos › Depuración de empresas (script 812):
--   aquellas cuya última operación (pólizas, compras, ventas, SAT, caja o cualquier otra) es anterior a diciembre de 2025.
-- Para que borre, cambia el 'NO' de «confirmar» por 'SI'. Con 'NO' no toca nada.
-- «incluir_sin_movimiento» en 'SI' agrega las que nunca tuvieron operaciones y siguen «POR DECIDIR». Las marcadas «CONSERVAR» nunca se borran.
-- Antes de borrar vuelve a revisar la última operación de cada empresa y guarda copia de todas sus filas en respaldo.empresas_depuradas.
-- Trabaja por tandas de 60 empresas: ejecútalo varias veces, hasta que el resultado final no muestre empresas por eliminar.
-- Cada tanda es una sola operación: si algo falla, esa tanda no borra nada.
do $$
declare
  confirmar text := 'NO';
  incluir_sin_movimiento text := 'NO';
  por_vez constant integer := 60; -- empresas por ejecución
  v_org constant bigint := 8;
  v_corte constant date := '2025-12-01';
  v_raices constant text[] := array['cargas_sat','carga_sat_lineas','carga_sat_ventas_lineas','ventas_libro_anteriores','compras_anteriores_sin_valor','compras','caja_periodos','cajas_chicas','partidas','proveedores','transacciones_contables','bancos','cuentas','tipos_cuenta','catalogos_cuentas','parametros_generales','perfil_empresas'];
  v_ids bigint[]; v_otras text; r record; t text; n bigint; v_nivel integer := 0; v_total bigint := 0;
begin
  if upper(confirmar) <> 'SI' then raise notice 'No se borró nada: cambia NO por SI en «confirmar».'; return; end if;
  perform set_config('fin.migracion', 'si', true);
  perform set_config('statement_timeout', '0', true);

  -- 1. Empresas: las marcadas, sin operaciones desde la fecha de corte (revisado en este momento).
  create temp table dep_hoy on commit drop as select * from public.empresas_ultima_operacion(v_org);
  select array_agg(q.empresa_id) into v_ids from (select d.empresa_id from public.empresas_depuracion d join public.localidades l on l.id = d.empresa_id and l.organizacion_id = v_org
  where d.organizacion_id = v_org and d.estado = 'REGISTRADA' and (d.decision = 'ELIMINAR' or (d.decision = 'POR DECIDIR' and d.tipo = 'SIN MOVIMIENTO' and upper(incluir_sin_movimiento) = 'SI'))
    and not exists (select 1 from dep_hoy h where h.empresa_id = d.empresa_id and (h.ultimo is null or h.ultimo >= v_corte))
    and not exists (select 1 from public.perfiles p where p.localidad_principal_id = d.empresa_id)
    order by d.empresa_id limit por_vez) q;
  if v_ids is null then raise notice 'No hay empresas por eliminar.'; return; end if;

  -- 2. Quien tenga una de ellas abierta pasa a su empresa principal.
  update public.perfiles p set localidad_id = l.id, organizacion_id = l.organizacion_id from public.localidades l where l.id = p.localidad_principal_id and p.localidad_id = any (v_ids);

  -- 3. Ninguna otra tabla puede tener datos de estas empresas.
  for r in select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'localidad_id' and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> all (v_raices) and c.relname <> 'bitacora_cambios' loop
    execute format('select count(*) from public.%I where localidad_id = any ($1)', r.relname) into n using v_ids;
    if n > 0 then v_otras := concat_ws(', ', v_otras, r.relname || ' (' || n || ')'); end if;
  end loop;
  if v_otras is not null then raise exception 'Hay datos en otras tablas: %. No se borró nada.', v_otras; end if;

  -- 4. Copia de todas las filas: las de la empresa y las que se borran con ellas.
  create schema if not exists respaldo;
  create table if not exists respaldo.empresas_depuradas (id bigint generated always as identity primary key, empresa_id bigint not null, codigo text, tabla text not null, filas bigint not null, datos jsonb not null, eliminado_en timestamptz not null default now());
  revoke all on respaldo.empresas_depuradas from public, anon, authenticated;
  create temp table dep_filas (tabla text, id bigint, empresa_id bigint, nivel integer, fila jsonb) on commit drop;
  insert into dep_filas select 'localidades', l.id, l.id, 0, to_jsonb(l) from public.localidades l where l.id = any (v_ids);
  foreach t in array v_raices loop
    if t = 'cuentas' then insert into dep_filas select t, x.id, c.localidad_id, 0, to_jsonb(x) from public.cuentas x join public.catalogos_cuentas c on c.id = x.catalogo_id where c.localidad_id = any (v_ids);
    else execute format('insert into dep_filas select %L, (to_jsonb(x) ->> ''id'')::bigint, x.localidad_id, 0, to_jsonb(x) from public.%I x where x.localidad_id = any ($1)', t, t) using v_ids; end if;
  end loop;
  create index on dep_filas (tabla, id); analyze dep_filas;
  loop
    n := 0;
    for r in select k.conrelid::regclass as hija, c.relname::text as h, p.relname::text as madre, a.attname as col from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_class p on p.oid = k.confrelid join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
      where k.contype = 'f' and k.confdeltype = 'c' and cardinality(k.conkey) = 1 and c.relname <> all (v_raices) and p.relname <> 'localidades' and p.relname in (select distinct f.tabla from dep_filas f where f.nivel = v_nivel) loop
      execute format('insert into dep_filas select %L, (to_jsonb(x) ->> ''id'')::bigint, f.empresa_id, $1 + 1, to_jsonb(x) from dep_filas f join %s x on x.%I = f.id where f.tabla = %L and f.nivel = $1 and not exists (select 1 from dep_filas y where y.tabla = %L and y.id = (to_jsonb(x) ->> ''id'')::bigint)', r.h, r.hija, r.col, r.madre, r.h) using v_nivel;
      get diagnostics v_total = row_count; n := n + v_total;
    end loop;
    analyze dep_filas;
    exit when n = 0 or v_nivel > 5; v_nivel := v_nivel + 1;
  end loop;
  insert into respaldo.empresas_depuradas (empresa_id, codigo, tabla, filas, datos)
  select f.empresa_id, l.codigo, f.tabla, count(*), jsonb_agg(f.fila) from dep_filas f join public.localidades l on l.id = f.empresa_id group by 1, 2, 3;

  -- 5. Eliminación, de las operaciones a los catálogos. Los candados de mes cerrado y los totales se apagan solo durante este paso.
  alter table public.partidas disable trigger user; alter table public.partida_lineas disable trigger user;
  foreach t in array v_raices loop
    if t = 'cuentas' then
      -- Son decenas de miles de cuentas: en lugar de revisar las relaciones cuenta por cuenta, se revisan todas de una vez y luego se borran.
      for r in select k.conrelid::regclass as hija, a.attname as col from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1] where k.contype = 'f' and k.confrelid = 'public.cuentas'::regclass loop
        execute format('select count(*) from %s x where x.%I in (select f.id from dep_filas f where f.tabla = ''cuentas'')%s', r.hija, r.col,
          case when r.hija = 'public.cuentas'::regclass then ' and x.id not in (select f.id from dep_filas f where f.tabla = ''cuentas'')' else '' end) into n;
        if n > 0 then raise exception 'Hay % filas de % que usan cuentas de estas empresas. No se borró nada.', n, r.hija; end if;
      end loop;
      set local session_replication_role = replica;
      delete from public.cuentas x using dep_filas f where f.tabla = 'cuentas' and f.id = x.id;
      set local session_replication_role = origin;
    else execute format('delete from public.%I where localidad_id = any ($1)', t) using v_ids; end if;
  end loop;
  delete from public.localidades where id = any (v_ids);
  get diagnostics n = row_count;
  set constraints all immediate;
  alter table public.partidas enable trigger user; alter table public.partida_lineas enable trigger user;
  update public.empresas_depuracion set estado = 'ELIMINADA', eliminado_en = now(), decision = 'ELIMINAR' where empresa_id = any (v_ids);
  raise notice 'Empresas eliminadas: %.', n;
end $$;
select codigo, nombre, tipo, ultimo, decision, estado, count(*) filter (where estado = 'REGISTRADA' and decision = 'ELIMINAR') over () as faltan_por_eliminar, count(*) filter (where estado = 'ELIMINADA') over () as eliminadas
from public.empresas_depuracion where organizacion_id = 8 order by estado, decision, ultimo nulls last, empresa_id;
