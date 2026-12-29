-- Retira de la empresa 1-01 los registros contables de prueba («PRUEBA · …»).
-- Para que borre, cambia 'NO' por 'SI'. Con 'NO' solo muestra cuántos hay.
do $$
declare
  confirmar text := 'NO';
  n integer;
begin
  if upper(confirmar) <> 'SI' then raise notice 'No se borró nada: cambia NO por SI para confirmar.'; return; end if;
  if exists (select 1 from public.partidas_generadas g where (g.origen = 'DIFERIDO' and g.referencia_id in (select id from public.diferidos where localidad_id = 1 and descripcion like 'PRUEBA · %'))
      or (g.origen = 'RECURRENTE' and g.referencia_id in (select id from public.partidas_recurrentes where localidad_id = 1 and descripcion like 'PRUEBA · %'))) then
    raise exception 'Ya se generaron pólizas con datos de prueba: revérsalas antes de retirarlos.';
  end if;
  delete from public.proyecto_movimientos where proyecto_id in (select id from public.proyectos where localidad_id = 1 and nombre like 'PRUEBA · %');
  delete from public.proyecto_subcontratistas where proyecto_id in (select id from public.proyectos where localidad_id = 1 and nombre like 'PRUEBA · %');
  delete from public.proyecto_fases where proyecto_id in (select id from public.proyectos where localidad_id = 1 and nombre like 'PRUEBA · %');
  delete from public.proyectos where localidad_id = 1 and nombre like 'PRUEBA · %';
  delete from public.partida_recurrente_lineas where recurrente_id in (select id from public.partidas_recurrentes where localidad_id = 1 and descripcion like 'PRUEBA · %');
  delete from public.partidas_recurrentes where localidad_id = 1 and descripcion like 'PRUEBA · %';
  delete from public.diferidos where localidad_id = 1 and descripcion like 'PRUEBA · %';
  delete from public.cuentas_intercompania where descripcion like 'PRUEBA · %' and 1 in (localidad_a_id, localidad_b_id);
  -- Los cerrados y anulados no dejan tocar sus líneas: antes vuelven a formulación.
  perform set_config('fin.presupuesto', 'si', true);
  update public.presupuestos set estado = 'FORMULACIÓN' where localidad_id = 1 and descripcion like 'PRUEBA · %';
  delete from public.presupuesto_lineas where presupuesto_id in (select id from public.presupuestos where localidad_id = 1 and descripcion like 'PRUEBA · %');
  delete from public.presupuestos where localidad_id = 1 and descripcion like 'PRUEBA · %';
  get diagnostics n = row_count;
  perform set_config('fin.presupuesto', '', true);
  -- Las cuentas por rubro quedan: sirven también para los presupuestos reales.
  raise notice 'Datos de prueba retirados (% presupuestos).', n;
end $$;
select (select count(*) from public.presupuestos where localidad_id = 1 and descripcion like 'PRUEBA · %') as presupuestos,
  (select count(*) from public.proyectos where localidad_id = 1 and nombre like 'PRUEBA · %') as proyectos;
