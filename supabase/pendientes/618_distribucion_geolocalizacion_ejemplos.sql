-- 618 · Distribución y Rutas: 5 EJEMPLOS del proceso «Geolocalización» en la empresa 1-01, uno por piloto DEMO.
-- Necesita el 617 y los datos de ejemplo del 614: copia el recorrido GPS de cada ruta DEMO a un viaje cerrado de prueba y le cambia un detalle:
--   1. Cumple toda la ruta (queda validado).      2. Marcó la entrega de la parada 4 lejos del cliente.
--   3. Visitó dos clientes en otro orden.         4. Se quedó sin señal en la parada 5.      5. No visitó al cliente de la parada 3.
-- Solo usa lo marcado DEMO y no mueve inventario ni caja. Se puede ejecutar de nuevo: borra estos 5 viajes y los vuelve a crear. El 615 también los quita.
do $$
declare c_obs constant text := 'EJEMPLO DE GEOLOCALIZACIÓN'; v_loc bigint; v_dia date; o public.dr_viajes; p record; i integer; v_id bigint; v_mueve interval; v_t timestamptz; v_lat numeric; v_lng numeric; v_ult timestamptz;
begin
  select l.id into v_loc from public.localidades l join public.organizaciones g on g.id = l.organizacion_id where g.codigo = 1 and l.codigo = '1-01';
  if v_loc is null then raise exception 'No existe la empresa 1-01.'; end if;
  perform set_config('fin.drviaje', 'si', true);
  delete from public.dr_viajes where localidad_id = v_loc and observaciones = c_obs and vehiculo_id in (select id from public.dr_vehiculos where localidad_id = v_loc and codigo like 'DEMO-%');
  -- Los 5 van en un mismo día: el anterior al primer viaje de ejemplo.
  select min(v.fecha) - 1 into v_dia from public.dr_viajes v join public.dr_rutas r on r.id = v.ruta_id where v.localidad_id = v_loc and r.codigo like 'DEMO-%';
  for i in 1..5 loop
    select v.* into o from public.dr_viajes v join public.dr_rutas r on r.id = v.ruta_id
    where v.localidad_id = v_loc and r.codigo = 'DEMO-' || i and v.estado = 'CERRADO' and v.salida_en is not null
    order by (select count(*) from public.dr_posiciones x where x.viaje_id = v.id) desc, v.id limit 1;
    if o.id is null or not exists (select 1 from public.dr_posiciones where viaje_id = o.id) then raise exception 'Faltan los datos de ejemplo de la ruta DEMO-%: ejecuta antes el script 614.', i; end if;
    v_mueve := (v_dia - o.fecha) * interval '1 day';
    insert into public.dr_viajes (localidad_id, fecha, ruta_id, vehiculo_id, bodega_id, piloto_id, estado, km_inicial, km_final, salida_en, regreso_en, observaciones, despachado_por, despachado_en, cerrado_por, cerrado_en)
    values (v_loc, v_dia, o.ruta_id, o.vehiculo_id, o.bodega_id, o.piloto_id, 'CERRADO', o.km_inicial, o.km_final, o.salida_en + v_mueve, o.regreso_en + v_mueve, c_obs, 'SISTEMA', o.salida_en + v_mueve, 'SISTEMA', o.regreso_en + v_mueve)
    returning id into v_id;
    insert into public.dr_posiciones (localidad_id, viaje_id, vehiculo_id, perfil_id, latitud, longitud, precision_m, velocidad_kmh, registrado_en)
    select v_loc, v_id, vehiculo_id, null, latitud, longitud, precision_m, velocidad_kmh, registrado_en + v_mueve from public.dr_posiciones where viaje_id = o.id;
    v_ult := null;
    for p in select a.punto_id, a.cliente_id, q.latitud as la, q.longitud as lo, row_number() over (order by a.orden, a.id)::integer as n
             from public.dr_viaje_paradas a join public.dr_puntos q on q.id = a.punto_id where a.viaje_id = o.id order by a.orden, a.id loop
      -- Hora en que pasó más cerca del cliente, después de la parada anterior.
      select registrado_en into v_t from public.dr_posiciones where viaje_id = v_id and (v_ult is null or registrado_en > v_ult) order by public.dr_metros(latitud, longitud, p.la, p.lo), registrado_en limit 1;
      v_ult := v_t; v_lat := p.la + 0.00012; v_lng := p.lo - 0.00009;
      if (i, p.n) in ((2, 4), (5, 3)) then
        -- Nunca se acercó a menos de 400 m; en el ejemplo 2 marcó la entrega desde donde iba.
        delete from public.dr_posiciones where viaje_id = v_id and public.dr_metros(latitud, longitud, p.la, p.lo) < 400;
        select latitud, longitud, registrado_en into v_lat, v_lng, v_t from public.dr_posiciones where viaje_id = v_id order by abs(extract(epoch from registrado_en - v_t)) limit 1;
      elsif i = 4 and p.n = 5 then
        delete from public.dr_posiciones where viaje_id = v_id and (registrado_en > v_t - interval '12 minutes' or public.dr_metros(latitud, longitud, p.la, p.lo) < 400);
        v_lat := null; v_lng := null;
      end if;
      insert into public.dr_viaje_paradas (viaje_id, punto_id, cliente_id, orden, documento, estado, motivo, llegada_en, latitud, longitud, precision_m, distancia_m, forma_pago, recibio_nombre)
      select v_id, p.punto_id, p.cliente_id, case when i = 3 and p.n in (2, 3) then 5 - p.n else p.n end, 'GEO-DEMO-' || i || p.n,
        case when x.no then 'NO VISITADA' else 'ENTREGADA' end, case when x.no then 'NO VISITADA' end, case when x.no then null else v_t end, case when x.no then null else v_lat end, case when x.no then null else v_lng end,
        case when x.no or v_lat is null then null else 8 end, case when x.no or v_lat is null then null else round(public.dr_metros(v_lat, v_lng, p.la, p.lo), 1) end, 'CRÉDITO', case when x.no then null else 'ENCARGADO DE EJEMPLO' end
      from (select i = 5 and p.n = 3 as no) x;
    end loop;
    perform public.dr_geo_calcular(v_id, 100, 'SISTEMA');
    if i = 1 then update public.dr_geolocalizaciones set estado = 'VALIDADO', validado_por = 'SISTEMA', validado_en = now(), observacion = 'EJEMPLO: CUMPLIÓ TODA LA RUTA' where viaje_id = v_id; end if;
  end loop;
  perform set_config('fin.drviaje', '', true);
end $$;
select v.fecha, v.numero as viaje, r.nombre as persona, g.en_lugar || ' de ' || g.paradas as en_el_lugar, g.fuera, g.sin_senal, g.no_visitadas, g.orden_ok, g.resultado, g.estado
from public.dr_geolocalizaciones g join public.dr_viajes v on v.id = g.viaje_id join public.dr_ruteros r on r.id = v.piloto_id
where v.observaciones = 'EJEMPLO DE GEOLOCALIZACIÓN' order by v.numero;
