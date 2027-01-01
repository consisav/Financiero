-- Ejemplos de Administración de Concentrados en la empresa 14-03 (datos ficticios, marcados con «EJEMPLO»). Requiere los scripts 795 a 797.
-- Recepciones, órdenes, análisis, empaques, silos y despachos. No generan pólizas ni movimientos de banco. Se puede repetir: si ya están, no hace nada.
-- Se retiran con quitar_ejemplos_concentrados_14_03.sql.
do $$
declare q jsonb; v_t numeric;
begin
  if to_regprocedure('public.con_ejemplo(bigint,boolean)') is null then raise exception 'Aplica primero el script 797.'; end if;
  if exists (select 1 from public.con_ordenes where localidad_id = 884 and es_ejemplo) then raise notice 'Los ejemplos ya estaban cargados.'; return; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true);
  -- Existencia inicial de materias primas, si la planta está vacía: las órdenes de ejemplo la consumen.
  if not exists (select 1 from public.avi_movs where localidad_id = 884) then
    perform set_config('avi.ejemplo', 'si', true);
    select jsonb_agg(jsonb_build_object('insumo_id', i.id, 'cantidad', y.lb, 'valor', round(y.lb * y.costo, 2))), sum(round(y.lb * y.costo, 2)) into q, v_t
      from (values ('MAÍZ FINO', 40000, 1.42), ('MAÍZ QUEBRADO', 30000, 1.37), ('HARINA DE SOYA', 30000, 2.55), ('AFRECHO DE TRIGO', 15000, 1.1), ('CARBONATO DE CALCIO', 10000, 0.45), ('NÚCLEO DE POSTURA', 6000, 4.4), ('ACEITE VEGETAL', 4000, 6.1), ('SAL', 2000, 0.6)) y(nombre, lb, costo)
      join public.avi_insumos i on i.localidad_id = 884 and i.nombre = y.nombre and not i.es_ejemplo;
    perform public.avi_documento_guardar(884, jsonb_build_object('tipo', 'COMPRA', 'rubro', 'MATERIA PRIMA', 'descripcion', 'EXISTENCIA INICIAL DE EJEMPLO', 'fecha', public.avi_hoy() - 75, 'proveedor', 'MOLINO DE EJEMPLO', 'documento', 'EJ-INICIAL', 'forma', 'CONTADO', 'medio', 'EFECTIVO', 'iva', round(v_t - v_t / 1.12, 2), 'lineas', q));
    perform set_config('avi.ejemplo', '', true);
  end if;
  perform public.con_ejemplo(884, false);
end $$;
select (select count(*) from public.con_ordenes where localidad_id = 884 and es_ejemplo) ordenes, (select count(*) from public.con_recepciones where localidad_id = 884 and es_ejemplo) recepciones, (select count(*) from public.con_despachos where localidad_id = 884 and es_ejemplo) despachos;
