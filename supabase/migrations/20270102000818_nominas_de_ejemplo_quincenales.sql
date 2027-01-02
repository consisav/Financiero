-- Nóminas de ejemplo de Cultivos, Avícola y Concentrados (14-01, 14-02 y 14-03): todos sus empleados cobran por quincena,
-- pero la empresa estaba configurada con pago mensual y al generar el mes completo salía una planilla sin nadie.
-- Deja la frecuencia en quincenal y anula las planillas ordinarias calculadas que quedaron vacías. Se puede repetir.
do $$
declare x record; n integer := 0; v_antes text := current_setting('request.jwt.claims', true);
  v_u uuid := (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1);
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_u, 'role', 'authenticated')::text, true);
  update public.nom_parametros p set frecuencia = 'QUINCENAL' where p.localidad_id in (882, 883, 884) and p.frecuencia <> 'QUINCENAL'
    and exists (select 1 from public.nom_empleados e where e.localidad_id = p.localidad_id and e.estado <> 'BAJA')
    and not exists (select 1 from public.nom_empleados e where e.localidad_id = p.localidad_id and e.estado <> 'BAJA' and e.frecuencia_pago is distinct from 'QUINCENAL');
  get diagnostics n = row_count; raise notice 'Empresas pasadas a pago quincenal: %', n; n := 0;
  for x in select p.id from public.nom_planillas p where p.localidad_id in (882, 883, 884) and p.tipo = 'ORDINARIA' and p.quincena = 0 and p.estado = 'CALCULADA'
      and not exists (select 1 from public.nom_planilla_lineas l where l.planilla_id = p.id) loop
    perform public.nom_cambiar_estado_planilla(x.id, 'ANULAR', 'PLANILLA SIN EMPLEADOS: COBRAN POR QUINCENA'); n := n + 1;
  end loop;
  raise notice 'Planillas vacías anuladas: %', n;
  perform set_config('request.jwt.claims', coalesce(v_antes, ''), true);
end $$;
