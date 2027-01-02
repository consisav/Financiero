-- Retira de la empresa 14-03 los empleados, actividades y nóminas «PRUEBA» de la planta de concentrados, con sus pólizas.
-- Para que borre, cambia 'NO' por 'SI'. Con 'NO' no toca nada. Los catálogos generales, las órdenes y demás ejemplos de la planta se conservan.
do $$
declare confirmar text := 'NO'; b bigint; ep bigint[]; pp bigint[]; np bigint[]; pn bigint[]; aa bigint[];
begin
  if upper(confirmar) <> 'SI' then raise notice 'No se borró nada: cambia NO por SI para confirmar.'; return; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true);
  select id into b from public.cuentas_bancarias where localidad_id = 884 and numero = 'PRUEBA-CONCENTRADOS';
  select array_agg(id), array_agg(persona_id) into ep, pp from public.nom_empleados where localidad_id = 884 and nombres like 'PRUEBA · %' and codigo between 222 and 231;
  select array_agg(distinct planilla_id) into np from public.nom_planilla_lineas where empleado_id = any (ep);
  if exists (select 1 from public.nom_planilla_lineas where planilla_id = any (np) and not (empleado_id = any (ep))) then raise exception 'Hay nóminas que mezclan empleados de ejemplo con empleados reales: anúlalas y calcúlalas de nuevo sin los de ejemplo.'; end if;
  select coalesce(array_agg(g.partida_id), '{}') into pn from public.partidas_generadas g where g.localidad_id = 884 and replace(g.origen, 'REVERSIÓN · ', '') in ('PAGO DE NÓMINA', 'PROVISIÓN DE NÓMINA') and g.referencia_id = any (np);
  pn := pn || coalesce((select array_agg(p.id) from public.nom_planillas l join public.partidas p on p.id = l.partida_id where l.id = any (np)), '{}');
  pn := pn || coalesce((select array_agg(m.partida_id) from public.movimientos_bancarios m where m.cuenta_bancaria_id = b and m.partida_id is not null), '{}');
  if exists (select 1 from public.partidas p where p.id = any (pn) and (p.definitiva or public.periodo_cerrado(p.localidad_id, p.anio, p.mes))) then raise exception 'Las pólizas de las nóminas de ejemplo están en un mes cerrado: ábrelo antes de retirarlas.'; end if;
  perform set_config('fin.nomina', 'si', true);
  -- Solo las actividades en las que todo el personal es de ejemplo.
  select array_agg(a.id) into aa from public.nom_asignaciones a where a.localidad_id = 884 and exists (select 1 from public.nom_asignacion_empleados e where e.asignacion_id = a.id and e.empleado_id = any (ep)) and not exists (select 1 from public.nom_asignacion_empleados e where e.asignacion_id = a.id and not (e.empleado_id = any (ep)));
  delete from public.nom_asignacion_empleados where empleado_id = any (ep);
  delete from public.nom_asignaciones where id = any (aa);
  if to_regclass('public.con_nomina_repartos') is not null then delete from public.con_nomina_repartos where planilla_id = any (np); end if; -- mano de obra cargada a los lotes
  delete from public.partidas_generadas where partida_id = any (pn);
  update public.nom_novedades set planilla_id = null where empleado_id = any (ep);
  update public.nom_planillas set pago_movimiento_id = null, partida_id = null where id = any (np);
  delete from public.movimientos_bancarios where cuenta_bancaria_id = b;
  delete from public.nom_planilla_lineas where planilla_id = any (np);
  delete from public.nom_planillas where id = any (np);
  delete from public.nom_novedades where empleado_id = any (ep);
  delete from public.nom_prestamos where empleado_id = any (ep);
  delete from public.nom_empleados where id = any (ep);
  delete from public.personas where id = any (pp) and observaciones like 'PRUEBA · %';
  delete from public.nom_puestos y where localidad_id = 884 and codigo between 222 and 231 and not exists (select 1 from public.nom_empleados e where e.puesto_id = y.id);
  delete from public.nom_tipos_empleado y where localidad_id = 884 and codigo between 222 and 231 and not exists (select 1 from public.nom_empleados e where e.tipo_empleado_id = y.id);
  delete from public.nom_departamentos y where localidad_id = 884 and codigo in (205, 206) and descripcion like 'PRUEBA · %' and not exists (select 1 from public.nom_empleados e where e.departamento_id = y.id);
  delete from public.partidas where id = any (pn);
  delete from public.cuentas_bancarias where id = b;
  perform set_config('fin.nomina', '', true);
  raise notice 'Empleados y nóminas de ejemplo de la planta retirados: % empleados, % nóminas y % pólizas.', cardinality(ep), cardinality(np), cardinality(pn);
end $$;
select (select count(*) from public.nom_empleados where localidad_id = 884 and codigo between 222 and 231) empleados, (select count(*) from public.nom_planillas where localidad_id = 884) nominas, (select count(*) from public.cuentas_bancarias where localidad_id = 884 and numero = 'PRUEBA-CONCENTRADOS') cuentas;
