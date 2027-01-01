-- Ejemplos para ver el funcionamiento de cada invernadero en la empresa 14-01 (Administración de Cultivos):
--  1. Cinco lotes nuevos (PRUEBA-09 a PRUEBA-13) con pilones comprados, trasplantados hoy en la «PRUEBA · NAVE 01».
--  2. Lo que haga falta para que cada invernadero de ejemplo tenga, con los lotes que hoy están adentro, al menos 5 fertilizaciones, aplicaciones, casos, muestras,
--     mediciones de clima, monitoreos, procesos y documentos de calidad.
-- Datos ficticios. Necesita ejemplos_cultivo_tomate_14_01.sql. Se puede repetir: solo agrega lo que falte.
-- Se retiran con quitar_ejemplos_cultivo_tomate_14_01.sql (junto con los demás ejemplos).
begin;
select set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true);
-- La bodega con más existencia de un insumo.
create or replace function pg_temp.bode(p bigint) returns bigint language sql as $$ select bodega_id from public.cul_inventario_mov where insumo_id = p and estado = 'VIGENTE' group by 1 having sum(cantidad) > 0 order by sum(cantidad) desc limit 1 $$;
do $$
declare
  h date := public.cul_hoy(); v_org bigint := (select organizacion_id from public.localidades where id = 882); x record; b record; v bigint; u bigint; nv bigint; vn bigint; pl bigint; bp bigint; l public.cul_lotes;
begin
  select id into nv from public.cul_invernaderos where localidad_id = 882 and nombre = 'PRUEBA · NAVE 01'; select id into vn from public.cul_invernaderos where localidad_id = 882 and nombre = 'PRUEBA · VIVERO NORTE';
  if nv is null or vn is null then raise exception 'Faltan los ejemplos del cultivo: ejecuta antes ejemplos_cultivo_tomate_14_01.sql.'; end if;
  if exists (select 1 from public.cul_lotes where localidad_id = 882 and codigo = 'PRUEBA-09') then raise notice 'Los cinco lotes de la NAVE 01 ya están cargados.'; return; end if;
  -- Los pilones que se compran para los cinco lotes.
  select id into pl from public.cul_insumos where localidad_id = 882 and nombre = 'PLÁNTULA EN BANDEJA';
  bp := coalesce(pg_temp.bode(pl), (select id from public.cul_bodegas where localidad_id = 882 order by codigo limit 1));
  perform public.cul_insumo_entrada(882, jsonb_build_object('fecha', h, 'proveedor', 'PRUEBA · PILONERA LA SEMILLA', 'documento', 'PRUEBA-NAVE-1', 'forma', 'CRÉDITO', 'vence_pago', h + 30, 'iva', round(9000 - 9000 / 1.12, 2), 'lineas', jsonb_build_array(jsonb_build_object('producto_id', pl, 'bodega_id', bp, 'cantidad', 6000, 'valor', 9000, 'lote', 'PILON-NAVE-1'))));
  for x in select * from (values (9, 'PRUEBA · MANZANO ROJO', 'EL SALVADOR', 'CAMAS 1 A 4'), (10, 'PRUEBA · MANZANO LARGA VIDA', 'MERCADO LOCAL', 'CAMAS 5 A 8'), (11, 'PRUEBA · SALADETTE FIRME', 'HONDURAS', 'CAMAS 9 A 12'), (12, 'PRUEBA · SALADETTE INDETERMINADO', 'MERCADO LOCAL', 'CAMAS 13 A 16'), (13, 'PRUEBA · CHERRY RACIMO', 'CANADÁ', 'CAMAS 17 A 20')) z(o, vari, dest, cam) loop
    v := public.cul_lote_guardar_ciclo(882, null, jsonb_build_object('codigo', 'PRUEBA-' || lpad(x.o::text, 2, '0'), 'finca_id', (select finca_id from public.cul_invernaderos where id = nv), 'variedad_id', (select id from public.cul_variedades where localidad_id = 882 and nombre = x.vari), 'ruta', 'SEMILLA', 'sistema', 'INVERNADERO', 'area_m2', 470, 'fecha_siembra', h - 32, 'fecha_trasplante', h,
      'destino', x.dest, 'responsable', 'ENCARGADO DE PRUEBA ' || x.o, 'observaciones', 'Dato de ejemplo.', 'procedencia', 'COMPRADA', 'vivero_id', (select id from public.cul_viveros where localidad_id = 882 and registro = 'PRUEBA-V1')));
    select * into l from public.cul_lotes where id = v;
    u := public.cul_ubicar(jsonb_build_object('lote_id', v, 'invernadero_id', vn, 'plantas', l.plantas, 'camas', 'MESAS ' || x.o * 2 || ' Y ' || x.o * 2 + 1, 'fecha', h - 32, 'responsable', 'ENCARGADO DE PRUEBA'));
    -- Las labores hasta el trasplante quedan hechas; las demás siguen en el calendario.
    for b in select * from public.cul_labores where lote_id = v and fecha_plan <= h and estado = 'PENDIENTE' order by fecha_plan, id loop
      perform public.cul_labor_hacer(b.id, jsonb_build_object('fecha', greatest(b.fecha_plan, l.fecha_siembra), 'responsable', 'CUADRILLA DE PRUEBA', 'horas', case b.tipo when 'TRASPLANTE' then 8 else 2 end, 'costo_hora', 14, 'observaciones', 'Dato de ejemplo.',
        'insumos', case when b.tipo = 'TRASPLANTE' then jsonb_build_array(jsonb_build_object('producto_id', pl, 'bodega_id', bp, 'cantidad', l.plantas)) else '[]' end));
    end loop;
    perform public.cul_ubicar(jsonb_build_object('origen_id', u, 'invernadero_id', nv, 'plantas', l.plantas, 'camas', x.cam, 'fecha', h, 'responsable', 'ENCARGADO DE PRUEBA'));
  end loop;
  raise notice 'Cinco lotes trasplantados en la NAVE 01.';
end $$;

do $$
declare
  h date := public.cul_hoy(); i record; t text; n integer; falta integer; nk integer; f date; l record; et integer; ds jsonb; r jsonb; q jsonb; d jsonb; c jsonb; w record; pr record; v numeric; vid bigint; tot integer := 0; v_v bigint := (select id from public.cul_viveros where localidad_id = 882 and registro = 'PRUEBA-V1');
begin
  for i in select z.id, z.nombre from public.cul_invernaderos z where z.localidad_id = 882 and z.nombre like 'PRUEBA · %' order by z.codigo loop
    -- Lotes que hoy están adentro, con el día en que entraron.
    select jsonb_agg(jsonb_build_object('id', y.lote_id, 'f', y.f, 'p', y.p) order by y.lote_id) into ds from (select u.lote_id, min(u.fecha_entrada) f, sum(u.plantas) p from public.cul_ubicaciones u join public.cul_lotes z on z.id = u.lote_id and z.estado = 'ACTIVO' where u.invernadero_id = i.id and u.estado = 'VIGENTE' and u.fecha_salida is null group by 1) y;
    continue when ds is null;
    foreach t in array array['cul_fertilizaciones', 'cul_aplicaciones', 'cul_casos', 'cul_muestras', 'cul_mediciones', 'cul_monitoreos', 'cul_registros', 'cul_calidad_documentos'] loop
      execute format('select count(*) from public.%I x where x.localidad_id = 882 %s and exists (select 1 from public.cul_ubicaciones u where u.lote_id = x.lote_id and u.invernadero_id = $1 and u.fecha_salida is null and u.estado = ''VIGENTE'' and u.fecha_entrada <= x.fecha )', t, case when t in ('cul_mediciones', 'cul_monitoreos') then '' else 'and x.estado not in (''ANULADA'', ''ANULADO'')' end) into n using i.id;
      falta := 5 - n;
      for nk in 1..falta loop
        select (ds->((nk - 1) % jsonb_array_length(ds))->>'id')::bigint id, (ds->((nk - 1) % jsonb_array_length(ds))->>'f')::date f, (ds->((nk - 1) % jsonb_array_length(ds))->>'p')::integer p into l;
        f := greatest(l.f, h - (falta - nk)); et := public.cul_etapa_de(l.id, f); tot := tot + 1;
        if t = 'cul_fertilizaciones' then
          select z.* into w from public.cul_fertilizantes z where z.localidad_id = 882 and z.codigo = (array[2, 5, 6, 3, 5])[nk];
          perform public.cul_fertilizar(l.id, jsonb_build_object('fecha', f, 'fertilizante_id', w.id, 'bodega_id', pg_temp.bode(w.producto_id), 'cantidad_kg', 0.8 + nk * 0.2, 'metodo', 'FERTIRRIEGO', 'agua_l', 600, 'ph', 6.1, 'ce', 1.6, 'responsable', 'ENCARGADO DE RIEGO', 'observaciones', 'Dato de ejemplo.'));
        elsif t = 'cul_aplicaciones' then
          -- Solo productos biológicos sin días de carencia, para no chocar con ningún corte.
          select z.* into w from public.cul_fitosanitarios z where z.localidad_id = 882 and z.nombre like 'PRUEBA · %' and z.carencia_dias = 0 order by z.codigo offset (nk % 2) limit 1;
          perform public.cul_aplicar(l.id, jsonb_build_object('fecha', f, 'fitosanitario_id', w.id, 'plaga_id', (select id from public.cul_plagas where localidad_id = 882 and nombre = (array['MOSCA BLANCA', 'TRIPS', 'MINADOR', 'PULGONES', 'MOSCA BLANCA'])[nk]), 'cantidad', 0.1, 'bodega_id', pg_temp.bode(w.producto_id), 'aplicador', 'APLICADOR DE PRUEBA', 'observaciones', 'Dato de ejemplo.'));
        elsif t = 'cul_casos' then
          perform public.cul_caso_guardar(jsonb_build_object('lote_id', l.id, 'plaga_id', (select id from public.cul_plagas where localidad_id = 882 and nombre = (case when et <= 3 then array['MAL DEL TALLUELO', 'MOSCA BLANCA', 'MINADOR', 'TRIPS', 'PULGONES'] else array['TIZÓN TEMPRANO', 'MOSCA BLANCA', 'OÍDIO', 'MANCHA BACTERIANA', 'ARAÑA ROJA'] end)[nk]), 'fecha', f, 'revisadas', 60, 'enfermas', 1 + nk % 3, 'eliminadas', 0, 'severidad', 'LEVE', 'sector', 'CAMA ' || nk, 'accion', 'REVISAR DE NUEVO EN TRES DÍAS', 'responsable', 'INSPECTOR DE PRUEBA', 'estado', (array['EN OBSERVACIÓN', 'EN TRATAMIENTO', 'CONTROLADA'])[1 + nk % 3], 'fecha_control', case when nk % 3 = 2 then h end, 'observaciones', 'Dato de ejemplo.'));
        elsif t = 'cul_muestras' then
          select z.id into vid from public.cul_muestras_base z where z.localidad_id = 882 and z.etapa = et order by z.id offset (nk - 1) % greatest(1, (select count(*) from public.cul_muestras_base y where y.localidad_id = 882 and y.etapa = et)) limit 1;
          perform public.cul_muestra_guardar(jsonb_build_object('lote_id', l.id, 'muestra_base_id', vid, 'nombre', case when vid is null then 'REVISIÓN DE HOJAS' end, 'fecha', f, 'cantidad', 20, 'lugar', 'CAMA ' || nk, 'responsable', 'INSPECTOR DE PRUEBA', 'laboratorio', case when nk % 2 = 0 then 'PRUEBA · LABORATORIO FITOSANITARIO' end, 'documento', 'PRUEBA-LI' || l.id || nk, 'resultado', case when nk % 2 = 1 then 'SANA' end, 'fecha_resultado', case when nk % 2 = 1 then h end));
        elsif t = 'cul_mediciones' then
          insert into public.cul_mediciones (organizacion_id, localidad_id, lote_id, fecha, temp_max, temp_min, humedad, ph, ce, riego_l, lluvia_mm, viento_kmh, radiacion) select z.organizacion_id, 882, z.id, f, 25 + nk % 4, 16 + nk % 3, 64 + nk, 6 + nk / 10.0, 2, round(z.area_m2 * 2.4), 0, 8, 17.5 from public.cul_lotes z where z.id = l.id;
        elsif t = 'cul_monitoreos' then
          insert into public.cul_monitoreos (organizacion_id, localidad_id, lote_id, plaga_id, fecha, conteo) select z.organizacion_id, 882, z.id, (select id from public.cul_plagas where localidad_id = 882 and codigo = 1 + nk % 3), f, nk % 3 from public.cul_lotes z where z.id = l.id;
        elsif t = 'cul_registros' then
          select z.* into pr from public.cul_procesos z where z.localidad_id = 882 and z.codigo = 14; d := '{}';
          for c in select * from jsonb_array_elements(pr.campos) loop
            if c->>'tipo' = 'num' then d := d || jsonb_build_object(c->>'k', case when c ? 'min' and c ? 'max' then round(((c->>'min')::numeric + (c->>'max')::numeric) / 2, 1) when c ? 'min' then (c->>'min')::numeric + 4 else 40 end);
            elsif c->>'tipo' = 'si' then d := d || jsonb_build_object(c->>'k', coalesce((c->>'bien')::boolean, true)); elsif c->>'tipo' = 'sel' then d := d || jsonb_build_object(c->>'k', c->'op'->>0);
            elsif c->>'tipo' = 'vivero' then d := d || jsonb_build_object(c->>'k', v_v); else d := d || jsonb_build_object(c->>'k', 'DATO DE EJEMPLO'); end if;
          end loop;
          perform public.cul_registro_guardar(jsonb_build_object('proceso_id', pr.id, 'lote_id', l.id, 'invernadero_id', i.id, 'fecha', f, 'hora', '0' || 6 + nk % 4 || ':00', 'datos', d, 'responsable', 'ENCARGADO DE PRUEBA', 'observaciones', 'Dato de ejemplo.'));
        else
          select z.* into w from public.cul_calidad_formatos z where z.localidad_id = 882 and z.ambito = 'LOTE' and z.activo and z.obligatorio and z.etapa = et and z.nombre like 'CLIMA%' order by z.codigo limit 1;
          if w.id is null then select z.* into w from public.cul_calidad_formatos z where z.localidad_id = 882 and z.ambito = 'LOTE' and z.activo and z.obligatorio and z.etapa = et order by z.codigo limit 1; end if;
          c := public.cul_calidad_prellenar(w.id, l.id, null, f); r := c->'respuestas';
          for q in select * from jsonb_array_elements(c->'puntos') loop
            continue when r ? (q->>'c') or not coalesce((q->>'o')::boolean, false);
            r := r || jsonb_build_object(q->>'c', case q->>'tp' when 'S' then to_jsonb('SÍ'::text) when 'F' then to_jsonb(f::text) when 'L' then q->'op'->0 when 'T' then to_jsonb('DATO DE EJEMPLO'::text)
              else to_jsonb(case when q ? 'mn' and q ? 'mx' then round(((q->>'mn')::numeric + (q->>'mx')::numeric) / 2, 2) when q ? 'mn' then (q->>'mn')::numeric else round(coalesce((q->>'mx')::numeric / 2, 6.8), 1) end) end);
          end loop;
          perform public.cul_calidad_guardar(882, jsonb_build_object('formato_id', w.id, 'lote_id', l.id, 'fecha', f, 'respuestas', r, 'responsable', 'INSPECTOR DE PRUEBA', 'revisado', 'JEFE DE CALIDAD DE PRUEBA', 'observaciones', 'DATO DE EJEMPLO', 'accion', 'CORREGIR Y VOLVER A MEDIR', 'accion_limite', f + 7, 'emitir', true));
        end if;
      end loop;
    end loop;
  end loop;
  raise notice 'Se agregaron % registros en los invernaderos.', tot;
end $$;
commit;
