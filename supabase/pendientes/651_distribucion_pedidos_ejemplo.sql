-- 651 · Distribución y Rutas: 10 pedidos y órdenes de entrega de EJEMPLO para la empresa 1-01 (organización 1, localidad 1).
--   6 pendientes (1 atrasado, 2 de hoy, 2 de mañana y 1 de pasado mañana), 1 programado, 1 entregado, 1 parcial y 1 no entregado.
--   Los 4 últimos se ligan a paradas de los viajes de ejemplo; si esos viajes ya no están, quedan pendientes.
--   Usa los productos y puntos de entrega DEMO y crea solo los que falten. No mueve inventario ni caja.
-- Necesita el 633. Se puede ejecutar más de una vez: actualiza las fechas de los que sigan pendientes y no duplica.
set lock_timeout = '20s';

do $$
declare v_loc bigint; v_org bigint; v_dep bigint; v_hoy date := (now() at time zone 'America/Guatemala')::date; r record; a record; v_pun bigint; v_par bigint; v_id bigint; v_est text; v_fecha date; v_desde time; v_hasta time;
begin
  select l.id, l.organizacion_id into v_loc, v_org from public.localidades l join public.organizaciones o on o.id = l.organizacion_id where o.codigo = 1 and l.codigo = '1-01';
  if v_loc is null then raise exception 'No existe la empresa 1-01.'; end if;
  select d.id into v_dep from public.departamentos d where upper(d.nombre) = 'GUATEMALA' order by d.id limit 1;

  -- Productos de ejemplo y sus datos de transporte por unidad.
  for r in select * from (values
    ('DEMO-P1', 'AGUA PURA 500 ML X 24', 28, 12.5, 0.018, false, 'AMBIENTE'), ('DEMO-P2', 'JUGO DE NARANJA 1 L X 12', 96, 12.8, 0.016, false, 'FRESCO'),
    ('DEMO-P3', 'GALLETA SURTIDA CAJA X 12', 45, 3.6, 0.02, true, 'AMBIENTE'), ('DEMO-P4', 'CAFÉ MOLIDO 400 G', 32, 0.42, 0.0015, false, 'AMBIENTE'),
    ('DEMO-P5', 'PAPEL HIGIÉNICO X 12 ROLLOS', 38, 2.4, 0.035, false, 'AMBIENTE')) x(c, n, costo, peso, vol, fra, tem) loop
    select id into v_id from public.productos where localidad_id = v_loc and codigo_producto = r.c order by id limit 1;
    if v_id is null then
      insert into public.productos (organizacion_id, localidad_id, codigo, codigo_producto, nombre, precio_costo)
      values (v_org, v_loc, (select coalesce(max(codigo), 0) + 1 from public.productos where localidad_id = v_loc), r.c, 'DEMO · ' || r.n, r.costo) returning id into v_id;
    end if;
    insert into public.dr_productos (producto_id, localidad_id, peso_kg, volumen_m3, fragil, temperatura) values (v_id, v_loc, r.peso, r.vol, r.fra, r.tem)
    on conflict (producto_id) do update set peso_kg = excluded.peso_kg, volumen_m3 = excluded.volumen_m3, fragil = excluded.fragil, temperatura = excluded.temperatura, modificado_en = now();
  end loop;

  -- liga: estado de la parada a la que se une. dias: entrega contada desde hoy. lineas: producto:cantidad.
  for r in select * from (values
    ('OC-DEMO-001', 'FARMACIA SAN JOSÉ', '1', 14.629076, -90.509489, 'ALTA', -1, '08:00', '12:00', null, 'DEMO-P1:6,DEMO-P4:12', 'ATRASADO: REPROGRAMAR CON PRIORIDAD'),
    ('OC-DEMO-002', 'RESTAURANTE LA TERRAZA', '10', 14.60098, -90.513379, 'ALTA', 0, '14:00', '18:00', null, 'DEMO-P1:10,DEMO-P2:5,DEMO-P4:20', 'ENTREGAR POR LA PUERTA DE SERVICIO'),
    ('OC-DEMO-003', 'SUPERMERCADO KAMINAL', '7', 14.633011, -90.547634, 'MEDIA', 0, '13:00', '20:00', null, 'DEMO-P1:25,DEMO-P2:10,DEMO-P3:15,DEMO-P5:20', 'RECIBE EN MUELLE'),
    ('OC-DEMO-004', 'HOTEL LOS ALMENDROS', '10', 14.595345, -90.506622, 'ALTA', 1, '07:00', '10:00', null, 'DEMO-P2:8,DEMO-P4:30,DEMO-P5:15', 'ANUNCIARSE EN GARITA'),
    ('OC-DEMO-005', 'TIENDA CENTRAL VILLA NUEVA', '1', 14.526889, -90.587582, 'MEDIA', 1, '09:00', '15:00', null, 'DEMO-P1:12,DEMO-P3:6', null),
    ('OC-DEMO-006', 'CAFÉ PUERTA PARADA', '5', 14.559126, -90.464131, 'BAJA', 2, '10:00', '16:00', null, 'DEMO-P4:24,DEMO-P3:4', 'LLAMAR 30 MINUTOS ANTES'),
    ('OC-DEMO-007', 'ABARROTERÍA SAN CRISTÓBAL', '8', 14.600231, -90.589752, 'MEDIA', 2, '08:00', '17:00', 'PENDIENTE', 'DEMO-P1:8,DEMO-P5:10', null),
    ('OC-DEMO-008', 'TIENDA EL PARQUE', '1', 14.640951, -90.513136, 'MEDIA', 1, '08:00', '17:00', 'ENTREGADA', 'DEMO-P1:5,DEMO-P3:3', null),
    ('OC-DEMO-009', 'MINISÚPER LA AMISTAD', '1', 14.645824, -90.506028, 'ALTA', 1, '08:00', '17:00', 'PARCIAL', 'DEMO-P2:4,DEMO-P5:6', null),
    ('OC-DEMO-010', 'FERRETERÍA EL FRUTAL', '5', 14.542945, -90.570063, 'MEDIA', 1, '08:00', '17:00', 'RECHAZADA', 'DEMO-P1:4,DEMO-P4:6', null))
    x(doc, punto, zona, la, lo, prio, dias, desde, hasta, liga, lineas, obs) loop
    v_id := null; v_est := null;
    select id, estado into v_id, v_est from public.dr_pedidos where localidad_id = v_loc and documento = r.doc order by id limit 1;
    continue when v_est <> 'PENDIENTE';

    v_par := null; v_fecha := v_hoy + r.dias; v_desde := r.desde::time; v_hasta := r.hasta::time;
    if r.liga is not null then
      select p.id, p.punto_id, p.llegada_en, v.fecha into a from public.dr_viaje_paradas p join public.dr_viajes v on v.id = p.viaje_id join public.dr_vehiculos h on h.id = v.vehiculo_id
      where v.localidad_id = v_loc and h.codigo like 'DEMO-%' and p.estado = r.liga and p.punto_id is not null and p.factura_id is null
        and v.estado = any(case when r.liga = 'PENDIENTE' then array['PLANIFICADO', 'CARGANDO'] else array['CERRADO'] end)
        and (r.liga <> 'PENDIENTE' or v.fecha >= v_hoy)
        and exists (select 1 from public.dr_parada_productos q where q.parada_id = p.id) and not exists (select 1 from public.dr_pedidos d where d.parada_id = p.id)
      order by case when r.liga = 'PENDIENTE' then v.fecha - v_hoy else v_hoy - v.fecha end, p.id limit 1;
      if found then
        v_par := a.id; v_pun := a.punto_id; v_fecha := a.fecha;
        -- Lo entregado queda dentro de la hora comprometida.
        if a.llegada_en is not null then v_hasta := greatest(time '10:00', date_trunc('hour', a.llegada_en at time zone 'America/Guatemala')::time + interval '2 hours'); v_desde := time '07:00'; end if;
      end if;
    end if;
    if v_par is null then
      select id into v_pun from public.dr_puntos where localidad_id = v_loc and nombre = r.punto || ' (DEMO)' order by id limit 1;
      if v_pun is null then
        insert into public.dr_puntos (organizacion_id, localidad_id, nombre, direccion, referencia, departamento_id, zona, latitud, longitud, georef_en, georef_por, contacto, horario_desde, horario_hasta, servicio_min)
        values (v_org, v_loc, r.punto || ' (DEMO)', 'DIRECCIÓN DE EJEMPLO, ZONA ' || r.zona, 'UBICACIÓN APROXIMADA', v_dep, r.zona, r.la, r.lo, now(), 'SISTEMA', 'ENCARGADO DE COMPRAS', '07:00', '17:00', 10) returning id into v_pun;
      end if;
    end if;

    if v_id is null then
      insert into public.dr_pedidos (organizacion_id, localidad_id, punto_id, documento, entrega_fecha, entrega_hasta) values (v_org, v_loc, v_pun, r.doc, v_fecha, v_hasta) returning id into v_id;
    end if;
    delete from public.dr_pedido_lineas where pedido_id = v_id;
    insert into public.dr_pedido_lineas (pedido_id, producto_id, cantidad, peso_kg, volumen_m3, fragil, temperatura)
    select v_id, x.producto_id, x.cantidad, coalesce(f.peso_kg, 0), coalesce(f.volumen_m3, 0), coalesce(f.fragil, false), coalesce(f.temperatura, 'AMBIENTE')
    from (select q.producto_id, sum(q.cantidad) as cantidad from public.dr_parada_productos q where q.parada_id = v_par group by 1
      union all
      select (select p.id from public.productos p where p.localidad_id = v_loc and p.codigo_producto = split_part(l, ':', 1) order by p.id limit 1), split_part(l, ':', 2)::numeric from unnest(string_to_array(r.lineas, ',')) l where v_par is null) x
    left join public.dr_productos f on f.producto_id = x.producto_id;
    update public.dr_pedidos d set punto_id = v_pun, cliente_id = (select cliente_id from public.dr_puntos where id = v_pun), parada_id = v_par, prioridad = r.prio, entrega_fecha = v_fecha, entrega_desde = v_desde, entrega_hasta = v_hasta,
      fecha = least(v_hoy, v_fecha - 1), observaciones = concat_ws(' · ', 'DATOS DE EJEMPLO', r.obs), peso_kg = t.peso, volumen_m3 = t.vol, fragil = t.fra, temperatura = t.tem
    from (select sum(cantidad * peso_kg) peso, sum(cantidad * volumen_m3) vol, bool_or(fragil) fra, case when bool_or(temperatura = 'FRESCO') then 'FRESCO' else 'AMBIENTE' end tem from public.dr_pedido_lineas where pedido_id = v_id) t
    where d.id = v_id;
  end loop;
end $$;

select d.numero, d.documento, p.nombre as cliente, d.entrega_fecha, d.entrega_hasta, d.prioridad, d.peso_kg, d.estado
from public.dr_pedidos d join public.dr_puntos p on p.id = d.punto_id join public.localidades l on l.id = d.localidad_id
where l.codigo = '1-01' and d.documento like 'OC-DEMO-%' order by d.documento;
