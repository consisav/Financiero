-- Retira de la empresa 14-01 los ejemplos «PRUEBA» del Administración de Cultivos, con sus pólizas y sus movimientos de banco.
-- Para que borre, cambia 'NO' por 'SI'. Con 'NO' no toca nada. Los catálogos y los lotes reales se conservan.
do $$
declare
  confirmar text := 'NO';
  t0 timestamptz; lo bigint[]; em bigint[]; b bigint; pa bigint[]; n integer; x text; ep bigint[]; np bigint[]; pn bigint[]; pp bigint[];
begin
  if upper(confirmar) <> 'SI' then raise notice 'No se borró nada: cambia NO por SI para confirmar.'; return; end if;
  if to_regclass('public.cul_planificaciones') is not null then delete from public.cul_planificaciones where localidad_id = 882 and es_ejemplo; end if;
  select creado_en into t0 from public.cul_lotes where localidad_id = 882 and codigo = 'PRUEBA-01';
  if t0 is null then raise notice 'No hay ejemplos que retirar.'; return; end if;
  select array_agg(id) into lo from public.cul_lotes where localidad_id = 882 and codigo like 'PRUEBA-%';
  select array_agg(id) into em from public.cul_embarques where localidad_id = 882 and (creado_en = t0 or factura like 'PRUEBA-EXP-%');
  select id into b from public.cuentas_bancarias where localidad_id = 882 and numero = 'PRUEBA-CULTIVO';
  -- Los de ejemplos_cultivo_empleados_y_nominas_14_01.sql: empleados, tareas, nóminas y sus pólizas.
  if to_regclass('public.cul_jornadas') is not null then
    select array_agg(id), array_agg(persona_id) into ep, pp from public.nom_empleados where localidad_id = 882 and nombres like 'PRUEBA · %' and codigo between 201 and 210;
    select array_agg(distinct planilla_id) into np from public.nom_planilla_lineas where empleado_id = any (ep);
    if exists (select 1 from public.nom_planilla_lineas where planilla_id = any (np) and not (empleado_id = any (ep))) then raise exception 'Hay nóminas que mezclan empleados de ejemplo con empleados reales: anúlalas y calcúlalas de nuevo sin los de ejemplo.'; end if;
    select array_agg(g.partida_id) into pn from public.partidas_generadas g where g.localidad_id = 882 and ((replace(g.origen, 'REVERSIÓN · ', '') in ('PAGO DE NÓMINA', 'PROVISIÓN DE NÓMINA') and g.referencia_id = any (np)) or (replace(g.origen, 'REVERSIÓN · ', '') = 'NÓMINA DE CULTIVO' and g.referencia_id in (select id from public.cul_nomina_repartos where planilla_id = any (np))));
    pn := pn || (select array_agg(p.id) from public.nom_planillas l join public.partidas p on p.id = l.partida_id where l.id = any (np));
    if exists (select 1 from public.partidas p where p.id = any (pn) and (p.definitiva or public.periodo_cerrado(p.localidad_id, p.anio, p.mes))) then raise exception 'Las pólizas de las nóminas de ejemplo están en un mes cerrado: ábrelo antes de retirarlas.'; end if;
    perform set_config('fin.nomina', 'si', true);
    delete from public.cul_costos where nomina_id in (select id from public.cul_nomina_repartos where planilla_id = any (np));
    delete from public.cul_jornadas where empleado_id = any (ep);
    delete from public.cul_nomina_repartos where planilla_id = any (np);
    delete from public.partidas_generadas where partida_id = any (pn);
    update public.nom_novedades set planilla_id = null where empleado_id = any (ep);
    update public.nom_planillas set pago_movimiento_id = null, partida_id = null where id = any (np);
    delete from public.movimientos_bancarios where cuenta_bancaria_id = b and partida_id = any (pn);
    delete from public.nom_planilla_lineas where planilla_id = any (np);
    delete from public.nom_planillas where id = any (np);
    delete from public.nom_novedades where empleado_id = any (ep);
    delete from public.nom_prestamos where empleado_id = any (ep);
    delete from public.nom_empleados where id = any (ep);
    delete from public.personas where id = any (pp) and observaciones like 'PRUEBA · %';
    delete from public.nom_puestos y where localidad_id = 882 and codigo between 201 and 210 and not exists (select 1 from public.nom_empleados e where e.puesto_id = y.id);
    delete from public.nom_tipos_empleado y where localidad_id = 882 and codigo between 201 and 210 and not exists (select 1 from public.nom_empleados e where e.tipo_empleado_id = y.id);
    delete from public.nom_departamentos y where localidad_id = 882 and descripcion like 'PRUEBA · %' and not exists (select 1 from public.nom_empleados e where e.departamento_id = y.id);
    delete from public.partidas where id = any (pn);
    perform set_config('fin.nomina', '', true);
  end if;
  delete from public.cul_fotos where localidad_id = 882 and (titulo like 'FOTOGRAFÍA DE EJEMPLO%' or lote_id = any (lo));
  -- Los de ejemplos_cultivo_calidad_14_01.sql.
  delete from public.cul_calidad_documentos where localidad_id = 882 and observaciones like 'DATO DE EJEMPLO%';
  delete from public.cul_controles where localidad_id = 882 and referencia like 'PRUEBA-%' and responsable = 'INSPECTOR DE PRUEBA';
  foreach x in array array['cul_pagos', 'cul_ventas', 'cul_calidad_documentos', 'cul_registros', 'cul_casos', 'cul_muestras', 'cul_fertilizaciones', 'cul_costos', 'cul_inventario_mov', 'cul_aplicaciones', 'cul_controles'] loop
    execute format('delete from public.%I where localidad_id = 882 and creado_en = $1', x) using t0;
    if x not in ('cul_pagos', 'cul_controles') then execute format('delete from public.%I where lote_id = any ($1)', x) using lo; end if;
  end loop;
  -- La compra de pilones de ejemplos_cultivo_invernaderos_14_01.sql.
  delete from public.cul_inventario_mov where documento_id in (select id from public.cul_documentos where localidad_id = 882 and documento like 'PRUEBA-NAVE-%');
  delete from public.cul_costos where documento_id in (select id from public.cul_documentos where localidad_id = 882 and documento like 'PRUEBA-NAVE-%');
  delete from public.cul_documentos where localidad_id = 882 and documento like 'PRUEBA-NAVE-%';
  -- Las depreciaciones de otros meses también salen con su inversión.
  delete from public.cul_costos where documento_id in (select id from public.cul_documentos where localidad_id = 882 and (creado_en = t0 or lote_id = any (lo) or embarque_id = any (em)));
  delete from public.cul_documentos where localidad_id = 882 and (creado_en = t0 or lote_id = any (lo) or embarque_id = any (em));
  delete from public.cul_embarques where id = any (em);
  delete from public.cul_lotes where id = any (lo);
  delete from public.cul_invernaderos where localidad_id = 882 and nombre like 'PRUEBA · %' and creado_en = t0;
  delete from public.cul_invernadero_tipos where localidad_id = 882 and nombre like 'PRUEBA · %';
  delete from public.cul_fitosanitarios where localidad_id = 882 and nombre like 'PRUEBA · %';
  delete from public.cul_viveros where localidad_id = 882 and nombre like 'PRUEBA · %';
  delete from public.cul_variedades where localidad_id = 882 and nombre like 'PRUEBA · %';
  delete from public.cul_fincas where localidad_id = 882 and nombre like 'PRUEBA · %';
  if exists (select 1 from public.cul_inventario_mov where localidad_id = 882 and estado = 'VIGENTE' group by insumo_id, bodega_id having sum(cantidad) < 0) then
    raise exception 'Hay consumos reales que usaron la existencia de los ejemplos: registra antes las compras reales de esos insumos.';
  end if;
  -- Pólizas del cultivo que se quedaron sin operación.
  select array_agg(g.partida_id) into pa from public.partidas_generadas g where g.localidad_id = 882 and g.origen like '%CULTIVO' and not exists (select 1 from public.cul_ops_int(882, (t0 - interval '400 days')::date, (now() + interval '1 day')::date) e where e.origen = g.origen and e.ref = g.referencia_id);
  if exists (select 1 from public.partidas p where p.id = any (pa) and (p.definitiva or public.periodo_cerrado(p.localidad_id, p.anio, p.mes))) then raise exception 'Hay pólizas de los ejemplos en meses cerrados: ábrelos antes de retirarlos.'; end if;
  delete from public.partidas_generadas where partida_id = any (pa);
  delete from public.movimientos_bancarios where cuenta_bancaria_id = b;
  delete from public.partidas where id = any (pa); get diagnostics n = row_count;
  delete from public.cuentas_bancarias where id = b;
  update public.cul_insumos set minimo = 0, maximo = 0 where localidad_id = 882 and creado_en < t0;
  raise notice 'Ejemplos retirados, con % pólizas.', n;
end $$;
select (select count(*) from public.cul_lotes where localidad_id = 882 and codigo like 'PRUEBA-%') as lotes, (select count(*) from public.cul_inventario_mov where localidad_id = 882) as movimientos, (select count(*) from public.partidas_generadas where localidad_id = 882 and origen like '%CULTIVO') as polizas;
