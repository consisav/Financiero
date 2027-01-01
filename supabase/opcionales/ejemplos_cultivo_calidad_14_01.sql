-- Más ejemplos de control de calidad del Administración de Cultivos en la empresa 14-01 (datos ficticios, marcados con «PRUEBA»).
-- Completa las ocho etapas de los lotes PRUEBA: revisiones que se repiten, controles que no cumplieron con su segunda
-- revisión, documentos de todas las fincas, poscosecha del PRUEBA-02, reclamos del cliente y controles sanitarios.
-- Necesita ejemplos_cultivo_tomate_14_01.sql. Se puede repetir: si ya están, no hace nada. Se retiran con quitar_ejemplos_cultivo_tomate_14_01.sql.
begin;
select set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true);

-- Llena y emite un documento: toma lo registrado, completa lo obligatorio dentro de su límite y, si se pide, deja un punto sin cumplir.
create or replace function pg_temp.emite(p_codigo int, p_lote bigint, p_finca bigint, p_emb bigint, p_fecha date, p_obs text, p_falla text default null, p_accion text default null, p_corrige boolean default false, p_fijas jsonb default '{}') returns bigint language plpgsql as $f$
declare v_for bigint := (select id from public.cul_calidad_formatos where localidad_id = 882 and codigo = p_codigo); v jsonb; r jsonb; q jsonb; n numeric; mn numeric; mx numeric;
begin
  v := public.cul_calidad_prellenar(v_for, p_lote, p_emb, p_fecha); r := v->'respuestas';
  for q in select * from jsonb_array_elements(v->'puntos') loop
    mn := (q->>'mn')::numeric; mx := (q->>'mx')::numeric;
    if p_fijas ? (q->>'c') then r := r || jsonb_build_object(q->>'c', p_fijas->(q->>'c')); continue; end if;
    if r ? (q->>'c') then
      -- La segunda revisión anota la medida ya corregida.
      if p_corrige and q->>'tp' = 'N' then n := (r->>(q->>'c'))::numeric; if n < mn or n > mx then r := r || jsonb_build_object(q->>'c', case when n < mn then mn else mx end); end if;
      elsif p_corrige and q->>'tp' = 'S' and r->>(q->>'c') = 'NO' then r := r || jsonb_build_object(q->>'c', 'SÍ'); end if;
      continue;
    end if;
    continue when not coalesce((q->>'o')::boolean, false);
    r := r || jsonb_build_object(q->>'c', case q->>'tp' when 'S' then to_jsonb('SÍ'::text) when 'F' then to_jsonb(p_fecha::text) when 'L' then q->'op'->(case when p_codigo = 802 then 1 else 0 end) when 'T' then to_jsonb('DATO DE EJEMPLO'::text)
      else to_jsonb(case when mn is not null and mx is not null then round((mn + mx) / 2, 2) when mn is not null then mn else round(coalesce(mx / 2, 6.8), 1) end) end);
  end loop;
  if p_falla is not null then r := r || jsonb_build_object(p_falla, 'NO'); end if;
  return public.cul_calidad_guardar(882, jsonb_build_object('formato_id', v_for, 'lote_id', p_lote, 'finca_id', p_finca, 'embarque_id', p_emb, 'fecha', p_fecha, 'respuestas', r, 'responsable', 'INSPECTOR DE PRUEBA', 'revisado', 'JEFE DE CALIDAD DE PRUEBA',
    'observaciones', 'DATO DE EJEMPLO · ' || p_obs, 'accion', coalesce(p_accion, 'CORREGIR Y VOLVER A MEDIR'), 'accion_limite', p_fecha + 7, 'emitir', true));
exception when others then raise exception 'Formato % del %: %', p_codigo, p_fecha, sqlerrm;
end $f$;

do $$
declare h date := public.cul_hoy(); x record; y record; v bigint; f date;
begin
  if not exists (select 1 from public.cul_lotes where localidad_id = 882 and codigo = 'PRUEBA-01') then raise exception 'Primero ejecuta ejemplos_cultivo_tomate_14_01.sql.'; end if;
  if exists (select 1 from public.cul_calidad_documentos where localidad_id = 882 and observaciones like 'DATO DE EJEMPLO · %') then raise notice 'Los ejemplos de calidad ya están.'; return; end if;

  -- 1. Un control que no cumplió en cada etapa, con lo que se hizo para corregirlo (el documento que ya existía es la revisión siguiente).
  for x in select z.*, d.fecha, d.lote_id lote, l.fecha_siembra from (values
      (102, 'p5', 'MALLA DEL VIVERO ROTA: CAMBIARLA', 'SE CAMBIÓ LA MALLA Y SE REVISÓ LA DOBLE PUERTA'), (203, 'p7', 'FILTRO SUCIO: LAVAR Y DESINFECTAR LA TUBERÍA', 'SE LAVÓ EL FILTRO Y SE PURGÓ LA TUBERÍA'),
      (301, 'p6', 'FALTÓ EL RIEGO DE ASIENTO: APLICARLO HOY', 'SE REGÓ EL MISMO DÍA Y SE REVISÓ LA HUMEDAD'), (401, 'p4', 'TIJERAS SIN DESINFECTAR: DETENER LA PODA', 'SE DESINFECTÓ LA HERRAMIENTA Y SE CAPACITÓ A LA CUADRILLA'),
      (501, 'p8', 'FALTÓ CALCIO Y BORO: APLICARLO', 'SE APLICÓ CALCIO Y BORO FOLIAR'), (601, 'p8', 'CALCIO ATRASADO: AJUSTAR EL FERTIRRIEGO', 'SE AJUSTÓ LA MEZCLA Y SE REVISARON LOS FRUTOS'),
      (702, 'p4', 'PERSONAL SIN COFIA: ENTREGAR EQUIPO', 'SE ENTREGÓ COFIA Y ROPA LIMPIA ANTES DE CORTAR'), (804, 'p9', 'TARIMAS SIN ORDEN DE SALIDA: ROTULARLAS', 'SE ROTULARON LAS TARIMAS CON SU FECHA')) z(codigo, falla, accion, arreglo)
      join public.cul_calidad_formatos g on g.localidad_id = 882 and g.codigo = z.codigo join public.cul_calidad_documentos d on d.formato_id = g.id and d.estado = 'EMITIDO' join public.cul_lotes l on l.id = d.lote_id and l.codigo in ('PRUEBA-01', 'PRUEBA-03') order by d.fecha loop
    f := greatest(x.fecha - 2, x.fecha_siembra); v := pg_temp.emite(x.codigo, x.lote, null, null, f, 'PRIMERA REVISIÓN', x.falla, x.accion);
    perform public.cul_calidad_cerrar(v, greatest(f, x.fecha - 1), x.arreglo);
  end loop;

  -- 2. Segunda revisión de cada medida que salió de su límite y ya se corrigió.
  for x in select g.codigo, d.lote_id, d.embarque_id, d.accion_cerrada::date fecha from public.cul_calidad_documentos d join public.cul_calidad_formatos g on g.id = d.formato_id
      where d.localidad_id = 882 and d.observaciones = 'DATO DE EJEMPLO' and d.resultado = 'NO CUMPLE' and d.estado = 'EMITIDO' and d.accion_cerrada is not null order by d.fecha, d.id loop
    perform pg_temp.emite(x.codigo, x.lote_id, null, x.embarque_id, x.fecha, 'SEGUNDA REVISIÓN', null, null, true);
  end loop;

  -- 3. Los que se repiten durante la etapa: hasta tres revisiones más, separadas según su frecuencia.
  for x in select g.codigo, g.frecuencia_dias cada, l.id lote, l.fecha_siembra, max(d.fecha) ultima, coalesce(l.trasplante_real, l.fecha_trasplante) + e.dia_inicio inicio
      from public.cul_calidad_formatos g join public.cul_etapas e on e.localidad_id = 882 and e.numero = g.etapa join public.cul_calidad_documentos d on d.formato_id = g.id and d.estado = 'EMITIDO' and d.observaciones = 'DATO DE EJEMPLO' join public.cul_lotes l on l.id = d.lote_id and l.codigo like 'PRUEBA-%'
      where g.localidad_id = 882 and g.ambito = 'LOTE' and g.frecuencia_dias in (7, 14) and g.etapa between 4 and 6 group by 1, 2, 3, 4, 6 order by 5, 1 loop
    for y in select x.ultima - x.cada * k fecha from generate_series(1, 3) k where x.ultima - x.cada * k >= greatest(x.inicio, x.fecha_siembra) order by 1 loop
      v := pg_temp.emite(x.codigo, x.lote, null, null, y.fecha, 'REVISIÓN PERIÓDICA');
      if exists (select 1 from public.cul_calidad_documentos where id = v and resultado = 'NO CUMPLE') then perform public.cul_calidad_cerrar(v, y.fecha + 2, 'SE APLICÓ EL TRATAMIENTO Y BAJÓ EL CONTEO'); end if;
    end loop;
  end loop;

  -- 4. Cosecha y poscosecha: un juego de controles por cada corte de los lotes PRUEBA-01 y PRUEBA-02.
  for x in select l.id lote, c.fecha, l.codigo, g.codigo formato from (select distinct lote_id, fecha from public.cul_cortes where estado = 'VIGENTE') c join public.cul_lotes l on l.id = c.lote_id and l.localidad_id = 882 and l.codigo in ('PRUEBA-01', 'PRUEBA-02')
      join public.cul_calidad_formatos g on g.localidad_id = 882 and g.codigo in (701, 702, 704, 801, 802, 803, 804) order by c.fecha, l.id, g.codigo loop
    continue when exists (select 1 from public.cul_calidad_documentos d join public.cul_calidad_formatos g on g.id = d.formato_id where d.lote_id = x.lote and d.fecha = x.fecha and g.codigo = x.formato and d.estado = 'EMITIDO');
    v := pg_temp.emite(x.formato, x.lote, null, null, x.fecha, 'CONTROL DEL CORTE');
    if exists (select 1 from public.cul_calidad_documentos where id = v and resultado = 'NO CUMPLE') then perform public.cul_calidad_cerrar(v, least(h, x.fecha + 1), 'SE CORRIGIÓ ANTES DE EMPACAR'); end if;
  end loop;

  -- 5. Documentos generales de las fincas que faltaban.
  for x in select z.id finca, g.codigo, row_number() over (order by z.codigo, g.codigo) o from public.cul_fincas z cross join public.cul_calidad_formatos g where z.localidad_id = 882 and z.nombre like 'PRUEBA · %' and g.localidad_id = 882 and g.ambito = 'FINCA' and g.activo
      and not exists (select 1 from public.cul_calidad_documentos d where d.formato_id = g.id and d.finca_id = z.id and d.estado = 'EMITIDO') loop
    perform pg_temp.emite(x.codigo, null, x.finca, null, h - 20 - (x.o % 30)::int, 'DOCUMENTO DE LA FINCA');
  end loop;

  -- 6. Dos reclamos de clientes, ya atendidos.
  for x in select m.id, m.factura_fecha, row_number() over (order by m.numero) o from public.cul_embarques m where m.localidad_id = 882 and m.factura like 'PRUEBA-EXP-%' and m.estado = 'DESPACHADO' order by m.numero limit 2 loop
    perform pg_temp.emite(9, null, null, x.id, least(h, x.factura_fecha + 4), 'RECLAMO DEL CLIENTE', null, null, false, jsonb_build_object('p1', case x.o when 1 then 'CALIDAD' else 'TEMPERATURA' end, 'p2', 48 * x.o, 'p3', 'TARIMA 1: ' || case x.o when 1 then 'FRUTA CON RAJADURA' else 'LLEGÓ A 14 °C' end));
  end loop;

  -- 7. Controles sanitarios: los que faltaban en cinco fincas y cuatro que no cumplieron, con su revisión siguiente.
  insert into public.cul_controles (organizacion_id, localidad_id, control_id, finca_id, fecha, vence, resultado, valor, responsable, referencia)
  select b.organizacion_id, 882, b.id, z.id, case when b.frecuencia_dias = 0 then h - 150 else h - 1 end, case when b.frecuencia_dias = 0 then h + 215 end, 'CUMPLE', case when b.unidad is not null then coalesce(case when b.limite_min = 0 then 0 else (b.limite_min + b.limite_max) / 2 end, b.limite_max) end, 'INSPECTOR DE PRUEBA', 'PRUEBA-Q' || b.codigo || '-' || z.codigo
  from public.cul_controles_base b cross join public.cul_fincas z where b.localidad_id = 882 and b.activo and b.ambito = 'FINCA' and z.localidad_id = 882 and z.nombre like 'PRUEBA · %' and not exists (select 1 from public.cul_controles c where c.control_id = b.id and c.finca_id = z.id);
  insert into public.cul_controles (organizacion_id, localidad_id, control_id, finca_id, fecha, resultado, valor, responsable, referencia, accion)
  select b.organizacion_id, 882, b.id, z.id, h - 15 - k.o, 'NO CUMPLE', case when b.codigo = 10 then 0.2 end, 'INSPECTOR DE PRUEBA', 'PRUEBA-N' || b.codigo, k.accion
  from (values (1, 9, 'CAPACITAR A LA CUADRILLA Y ENTREGAR JABÓN'), (2, 10, 'SUBIR LA DOSIS DE CLORO Y VOLVER A MEDIR'), (3, 17, 'LAVAR OTRA VEZ LAS CANASTAS CON SOLUCIÓN CLORADA'), (4, 25, 'HACER TRIPLE LAVADO Y LLEVAR LOS ENVASES AL CENTRO DE ACOPIO')) k(o, codigo, accion)
  join public.cul_controles_base b on b.localidad_id = 882 and b.codigo = k.codigo join (select id, row_number() over (order by codigo) o from public.cul_fincas where localidad_id = 882 and nombre like 'PRUEBA · %') z on z.o = k.o;
end $$;
commit;
select g.etapa, count(*) documentos, count(*) filter (where d.resultado = 'CUMPLE') cumplen, count(*) filter (where d.resultado = 'NO CUMPLE') no_cumplen, count(*) filter (where d.resultado = 'NO CUMPLE' and d.accion_cerrada is null) por_corregir
from public.cul_calidad_documentos d join public.cul_calidad_formatos g on g.id = d.formato_id where d.localidad_id = 882 and d.estado = 'EMITIDO' group by g.etapa order by 1;
