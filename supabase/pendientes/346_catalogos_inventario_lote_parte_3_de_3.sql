-- Lote del 18-11 al 30-11-2026 de la organización 3 («Informacion Futura del 18-11-2026 al 30-11-2026»): mismo proceso del script 104, solo con los registros de este lote.
-- Presentaciones de productos de la organización 3 (Futura Farma - Mavisa), del archivo
-- «ACT_PRESENTACIONES.xls» (1 presentaciones, código 53).
--   El archivo no trae organización ni localidad (es una sola lista): las mismas presentaciones se cargan
--   en TODAS las empresas (localidades) de la organización 3.
--   1. Si ya existe en la localidad (mismo código) NO se crea: se actualiza.
--   2. El archivo no trae columnas que no estén en la base de datos (PRESENTACION = código, DESCRIPCION).
--   Descripciones repetidas (la base exige que no se repitan en la localidad): se conserva cada código y la
--   repetición lleva « (2)», « (3)»…: .
--   Puede ejecutarse de nuevo: la segunda vez solo actualiza.
-- Se ejecuta después del script 103.

do $migra$
declare
  v_org bigint;
  v_loc record;
  r record;
  v_nuevo boolean;
  v_n int := 0; v_a int := 0; v_emp text := '';
begin
  select id into v_org from public.organizaciones where codigo = '3';
  if v_org is null then raise notice 'No existe la organización 3.'; return; end if;
  for v_loc in select id, codigo from public.localidades where organizacion_id = v_org order by correlativo loop
    for r in select * from (values
    (53, 'CAJA X 4')) as x(codigo, nombre) loop
      insert into public.presentaciones_producto (organizacion_id, localidad_id, codigo, nombre)
      values (v_org, v_loc.id, r.codigo, case when exists (select 1 from public.presentaciones_producto z where z.localidad_id = v_loc.id and upper(z.nombre) = upper(r.nombre) and z.codigo <> r.codigo)
        then r.nombre || ' (' || r.codigo || ')' else r.nombre end)
      on conflict (localidad_id, codigo) do update set nombre = excluded.nombre
      returning (xmax = 0) into v_nuevo;
      if v_nuevo then v_n := v_n + 1; else v_a := v_a + 1; end if;
    end loop;
    v_emp := v_emp || case when v_emp = '' then '' else ', ' end || v_loc.codigo;
  end loop;
  raise notice '%', format('Presentaciones: %s nuevas, %s actualizadas (en %s).', v_n, v_a, v_emp);
end;
$migra$;

notify pgrst, 'reload schema';
