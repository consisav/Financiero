-- Retira de la empresa 1-01 los ejemplos «PRUEBA» del Cultivo de Tomate, con sus pólizas y sus movimientos de banco.
-- Para que borre, cambia 'NO' por 'SI'. Con 'NO' no toca nada. Los catálogos y los lotes reales se conservan.
do $$
declare
  confirmar text := 'NO';
  t0 timestamptz; lo bigint[]; em bigint[]; b bigint; pa bigint[]; n integer; x text;
begin
  if upper(confirmar) <> 'SI' then raise notice 'No se borró nada: cambia NO por SI para confirmar.'; return; end if;
  select creado_en into t0 from public.cul_lotes where localidad_id = 1 and codigo = 'PRUEBA-01';
  if t0 is null then raise notice 'No hay ejemplos que retirar.'; return; end if;
  select array_agg(id) into lo from public.cul_lotes where localidad_id = 1 and codigo like 'PRUEBA-%';
  select array_agg(id) into em from public.cul_embarques where localidad_id = 1 and (creado_en = t0 or factura like 'PRUEBA-EXP-%');
  select id into b from public.cuentas_bancarias where localidad_id = 1 and numero = 'PRUEBA-CULTIVO';
  delete from public.cul_fotos where localidad_id = 1 and (titulo like 'FOTOGRAFÍA DE EJEMPLO%' or lote_id = any (lo));
  -- Los de ejemplos_cultivo_calidad_1_01.sql.
  delete from public.cul_calidad_documentos where localidad_id = 1 and observaciones like 'DATO DE EJEMPLO%';
  delete from public.cul_controles where localidad_id = 1 and referencia like 'PRUEBA-%' and responsable = 'INSPECTOR DE PRUEBA';
  foreach x in array array['cul_pagos', 'cul_ventas', 'cul_calidad_documentos', 'cul_registros', 'cul_casos', 'cul_muestras', 'cul_fertilizaciones', 'cul_costos', 'cul_inventario_mov', 'cul_aplicaciones', 'cul_controles'] loop
    execute format('delete from public.%I where localidad_id = 1 and creado_en = $1', x) using t0;
    if x not in ('cul_pagos', 'cul_controles') then execute format('delete from public.%I where lote_id = any ($1)', x) using lo; end if;
  end loop;
  -- Las depreciaciones de otros meses también salen con su inversión.
  delete from public.cul_costos where documento_id in (select id from public.cul_documentos where localidad_id = 1 and (creado_en = t0 or lote_id = any (lo) or embarque_id = any (em)));
  delete from public.cul_documentos where localidad_id = 1 and (creado_en = t0 or lote_id = any (lo) or embarque_id = any (em));
  delete from public.cul_embarques where id = any (em);
  delete from public.cul_lotes where id = any (lo);
  delete from public.cul_invernaderos where localidad_id = 1 and nombre like 'PRUEBA · %' and creado_en = t0;
  delete from public.cul_invernadero_tipos where localidad_id = 1 and nombre like 'PRUEBA · %';
  delete from public.cul_fitosanitarios where localidad_id = 1 and nombre like 'PRUEBA · %';
  delete from public.cul_viveros where localidad_id = 1 and nombre like 'PRUEBA · %';
  delete from public.cul_variedades where localidad_id = 1 and nombre like 'PRUEBA · %';
  delete from public.cul_fincas where localidad_id = 1 and nombre like 'PRUEBA · %';
  if exists (select 1 from public.cul_inventario_mov where localidad_id = 1 and estado = 'VIGENTE' group by insumo_id, bodega_id having sum(cantidad) < 0) then
    raise exception 'Hay consumos reales que usaron la existencia de los ejemplos: registra antes las compras reales de esos insumos.';
  end if;
  -- Pólizas del cultivo que se quedaron sin operación.
  select array_agg(g.partida_id) into pa from public.partidas_generadas g where g.localidad_id = 1 and g.origen like '%CULTIVO' and not exists (select 1 from public.cul_ops_int(1, (t0 - interval '400 days')::date, (now() + interval '1 day')::date) e where e.origen = g.origen and e.ref = g.referencia_id);
  if exists (select 1 from public.partidas p where p.id = any (pa) and (p.definitiva or public.periodo_cerrado(p.localidad_id, p.anio, p.mes))) then raise exception 'Hay pólizas de los ejemplos en meses cerrados: ábrelos antes de retirarlos.'; end if;
  delete from public.partidas_generadas where partida_id = any (pa);
  delete from public.movimientos_bancarios where cuenta_bancaria_id = b;
  delete from public.partidas where id = any (pa); get diagnostics n = row_count;
  delete from public.cuentas_bancarias where id = b;
  update public.cul_insumos set minimo = 0, maximo = 0 where localidad_id = 1 and creado_en < t0;
  raise notice 'Ejemplos retirados, con % pólizas.', n;
end $$;
select (select count(*) from public.cul_lotes where localidad_id = 1 and codigo like 'PRUEBA-%') as lotes, (select count(*) from public.cul_inventario_mov where localidad_id = 1) as movimientos, (select count(*) from public.partidas_generadas where localidad_id = 1 and origen like '%CULTIVO') as polizas;
