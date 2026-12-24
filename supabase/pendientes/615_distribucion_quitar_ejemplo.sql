-- 615 · Distribución y Rutas: QUITA los datos de ejemplo del script 614 en la empresa 1-01.
-- Borra solo lo marcado DEMO: viajes, rutas, puntos, pilotos, vehículos, zonas, productos, su kardex y sus bodegas. No toca datos reales.
-- Si algo real usa un producto, vehículo o bodega DEMO (una compra, una factura), se detiene y no borra nada.
do $$
declare v_loc bigint; v_org bigint; v_docs bigint[]; v_bods bigint[];
begin
  select l.id, l.organizacion_id into v_loc, v_org from public.localidades l join public.organizaciones o on o.id = l.organizacion_id
  where o.codigo = 1 and l.codigo = '1-01';
  if v_loc is null then raise exception 'No existe la empresa 1-01.'; end if;
  -- Quita los datos de ejemplo de una ejecución anterior (solo lo marcado DEMO).
  perform set_config('fin.docinv', 'si', true); perform set_config('fin.migracion', 'si', true); perform set_config('fin.drviaje', 'si', true);
  delete from public.dr_viajes where localidad_id = v_loc and vehiculo_id in (select id from public.dr_vehiculos where localidad_id = v_loc and codigo like 'DEMO-%');
  select coalesce(array_agg(distinct l.documento_id), '{}') into v_docs from public.documento_inventario_lineas l join public.productos p on p.id = l.producto_id where p.localidad_id = v_loc and p.codigo_producto like 'DEMO-%';
  delete from public.inventario_movimientos where documento_linea_id in (select id from public.documento_inventario_lineas where documento_id = any(v_docs));
  delete from public.documento_inventario_lineas where documento_id = any(v_docs);
  delete from public.documentos_inventario where id = any(v_docs);
  delete from public.dr_rutas where localidad_id = v_loc and codigo like 'DEMO-%';
  delete from public.dr_puntos where localidad_id = v_loc and nombre like '% (DEMO)';
  delete from public.dr_ruteros where localidad_id = v_loc and codigo like 'DEMO-%';
  select coalesce(array_agg(bodega_id), '{}') into v_bods from public.dr_vehiculos where localidad_id = v_loc and codigo like 'DEMO-%';
  delete from public.dr_vehiculos where localidad_id = v_loc and codigo like 'DEMO-%';
  delete from public.dr_zonas where localidad_id = v_loc and codigo like 'DEMO-%';
  delete from public.productos where localidad_id = v_loc and codigo_producto like 'DEMO-%';
  delete from public.bodegas where localidad_id = v_loc and (nombre = 'DEMO · BODEGA DE RUTAS' or (id = any(v_bods) and nombre like 'VEHÍCULO %DMO'));
  perform set_config('fin.docinv', '', true); perform set_config('fin.migracion', '', true); perform set_config('fin.drviaje', '', true);
  delete from public.motivos_ajuste m where m.organizacion_id = v_org and m.nombre = 'DATOS DE EJEMPLO' and not exists (select 1 from public.documentos_inventario d where d.motivo_id = m.id);
end $$;
select 'Datos de ejemplo de Distribución y Rutas quitados.' as resultado;
