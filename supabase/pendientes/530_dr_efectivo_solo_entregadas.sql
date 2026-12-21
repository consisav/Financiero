-- Distribución: el efectivo esperado al cerrar un viaje cuenta solo las paradas entregadas o parciales.
-- Antes sumaba el cobro planificado de las paradas no visitadas o rechazadas y le salía faltante al rutero.

create or replace function public.dr_cerrar_viaje(p_viaje bigint, p_efectivo_recibido numeric, p_km_final numeric default null,
  p_descargar boolean default true, p_observaciones text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.dr_viajes; v_bod_veh bigint; v_quien text; v_dev bigint; v_ent bigint; v_motivo bigint; v_cod integer;
  x record; v_resto numeric; v_toma numeric; v_resto2 numeric; v_toma2 numeric; v_esperado numeric; n integer;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para cerrar viajes.'; end if;
  select * into v from public.dr_viajes where id = p_viaje for update;
  if v.id is null then raise exception 'El viaje no existe.'; end if;
  if v.estado <> 'EN RUTA' then raise exception 'Solo se cierra un viaje en ruta (el % está %).', v.numero, lower(v.estado); end if;
  if p_km_final is not null and v.km_inicial is not null and p_km_final < v.km_inicial then raise exception 'El kilometraje final es menor que el inicial.'; end if;
  v_quien := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
  select bodega_id into v_bod_veh from public.dr_vehiculos where id = v.vehiculo_id;
  update public.dr_viaje_paradas set estado = 'NO VISITADA', motivo = coalesce(motivo, 'NO SE VISITÓ') where viaje_id = v.id and estado = 'PENDIENTE';
  -- Reparto entre los lotes cargados (en el orden de carga): lo entregado (para el control) y lo entregado sin factura
  -- (lo que sale del vehículo). Lo entregado con factura ya lo descargó la factura de su bodega: vuelve contablemente
  -- a la bodega de salida junto con lo devuelto, para no descontarlo dos veces.
  update public.dr_viaje_productos set entregado = 0, devuelto = 0, descargado = 0 where viaje_id = v.id;
  for x in select pp.producto_id, sum(pp.entregada) as ent, sum(case when pp.de_factura or not p_descargar then 0 else pp.entregada end) as sin_fac
           from public.dr_parada_productos pp join public.dr_viaje_paradas p on p.id = pp.parada_id
           where p.viaje_id = v.id group by 1 loop
    v_resto := x.ent; v_resto2 := x.sin_fac;
    for n in select id from public.dr_viaje_productos where viaje_id = v.id and producto_id = x.producto_id order by id loop
      select least(cargado, v_resto), least(cargado, v_resto2) into v_toma, v_toma2 from public.dr_viaje_productos where id = n;
      update public.dr_viaje_productos set entregado = v_toma, descargado = v_toma2 where id = n;
      v_resto := v_resto - v_toma; v_resto2 := v_resto2 - v_toma2;
    end loop;
    if v_resto > 0.00005 then
      raise exception 'Se entregó más % de lo cargado (sobran %).', (select nombre from public.productos where id = x.producto_id), v_resto;
    end if;
  end loop;
  update public.dr_viaje_productos set devuelto = cargado - entregado where viaje_id = v.id;
  -- Regreso a la bodega de salida: lo devuelto más lo entregado con factura.
  if exists (select 1 from public.dr_viaje_productos where viaje_id = v.id and cargado - descargado > 0) then
    insert into public.documentos_inventario (localidad_id, tipo, numero, bodega_id, bodega_destino_id, descripcion)
    values (v.localidad_id, 'TRASLADO', 0, v_bod_veh, v.bodega_id, 'REGRESO VIAJE ' || v.numero || ' (DEVOLUCIÓN Y ENTREGAS FACTURADAS)') returning id into v_dev;
    insert into public.documento_inventario_lineas (documento_id, linea, producto_id, lote, fecha_vencimiento, cantidad, costo_unitario)
    select v_dev, row_number() over (order by id), producto_id, nullif(lote, ''), fecha_vencimiento, cargado - descargado, costo_unitario
    from public.dr_viaje_productos where viaje_id = v.id and cargado - descargado > 0;
    perform public.procesar_documento_inventario(v_dev, 'OPERAR', null, true);
  end if;
  -- Salida del vehículo por lo entregado sin factura.
  if exists (select 1 from public.dr_viaje_productos where viaje_id = v.id and descargado > 0) then
    select id into v_motivo from public.motivos_ajuste where organizacion_id = v.organizacion_id and upper(nombre) = 'ENTREGA EN RUTA' limit 1;
    if v_motivo is null then
      select coalesce(max(codigo), 0) + 1 into v_cod from public.motivos_ajuste where organizacion_id = v.organizacion_id;
      insert into public.motivos_ajuste (organizacion_id, codigo, nombre) values (v.organizacion_id, v_cod, 'ENTREGA EN RUTA') returning id into v_motivo;
    end if;
    insert into public.documentos_inventario (localidad_id, tipo, numero, bodega_id, motivo_id, direccion, descripcion)
    values (v.localidad_id, 'AJUSTE PRODUCTO', 0, v_bod_veh, v_motivo, 'DISMINUIR', 'ENTREGAS SIN FACTURA VIAJE ' || v.numero) returning id into v_ent;
    insert into public.documento_inventario_lineas (documento_id, linea, producto_id, lote, fecha_vencimiento, cantidad, costo_unitario)
    select v_ent, row_number() over (order by id), producto_id, nullif(lote, ''), fecha_vencimiento, descargado, costo_unitario
    from public.dr_viaje_productos where viaje_id = v.id and descargado > 0;
    perform public.procesar_documento_inventario(v_ent, 'OPERAR', null, true);
  end if;
  select coalesce(sum(cobro_valor), 0) into v_esperado from public.dr_viaje_paradas where viaje_id = v.id and forma_pago = 'EFECTIVO' and estado in ('ENTREGADA', 'PARCIAL');
  perform set_config('fin.drviaje', 'si', true);
  update public.dr_viajes set estado = 'CERRADO', km_final = coalesce(p_km_final, km_final), regreso_en = coalesce(regreso_en, now()),
    doc_devolucion_id = v_dev, doc_entrega_id = v_ent, efectivo_esperado = v_esperado, efectivo_recibido = coalesce(p_efectivo_recibido, 0),
    diferencia = coalesce(p_efectivo_recibido, 0) - v_esperado, observaciones = coalesce(nullif(upper(trim(p_observaciones)), ''), observaciones),
    cerrado_por = v_quien, cerrado_en = now()
  where id = v.id;
  if p_km_final is not null then update public.dr_vehiculos set km_actual = greatest(km_actual, p_km_final) where id = v.vehiculo_id; end if;
  perform set_config('fin.drviaje', '', true);
  return jsonb_build_object('esperado', v_esperado, 'diferencia', coalesce(p_efectivo_recibido, 0) - v_esperado,
    'devolucion', (select numero from public.documentos_inventario where id = v_dev), 'salida', (select numero from public.documentos_inventario where id = v_ent));
end;
$$;

revoke execute on function public.dr_cerrar_viaje(bigint, numeric, numeric, boolean, text) from public, anon;
grant execute on function public.dr_cerrar_viaje(bigint, numeric, numeric, boolean, text) to authenticated;
