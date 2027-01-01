-- 793 · Administración Avícola: «galpón» en lugar de «nave» en los mensajes, catálogos y datos. Nóminas, Planillas y RRHH.
-- Las claves internas (NAVE, avi-naves…) no cambian. Se puede ejecutar de nuevo.
-- Si se vuelve a ejecutar un script anterior de Avícola (745 a 785), ejecutar después este.

-- ---------- 1. Funciones ----------
CREATE OR REPLACE FUNCTION public.avi_apoyo_guardar(p_loc bigint, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org bigint := public.avi_loc_int(p_loc); e public.nom_empleados; v numeric := coalesce(nullif(p->>'pct_ventas', '')::numeric, 0); a numeric := coalesce(nullif(p->>'pct_administracion', '')::numeric, 0);
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede asignar este personal.'; end if;
  select * into e from public.nom_empleados where id = (p->>'empleado_id')::bigint and localidad_id = p_loc; if e.id is null then raise exception 'Elige el empleado.'; end if;
  if e.area <> 'ADMINISTRATIVA' then raise exception 'El personal de producción ya se carga al costo de los galpones: aquí va solo el administrativo y de ventas.'; end if;
  if v < 0 or a < 0 or v + a > 100 then raise exception 'La parte de ventas y la de administración juntas van de 0 a 100 %%.'; end if;
  if v + a = 0 then delete from public.avi_apoyo where localidad_id = p_loc and empleado_id = e.id; return; end if;
  insert into public.avi_apoyo (organizacion_id, localidad_id, empleado_id, pct_ventas, pct_administracion) values (v_org, p_loc, e.id, v, a)
  on conflict (localidad_id, empleado_id) do update set pct_ventas = excluded.pct_ventas, pct_administracion = excluded.pct_administracion;
end $function$
;

CREATE OR REPLACE FUNCTION public.avi_apoyo_protege()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if exists (select 1 from public.avi_nomina_ventas where planilla_id = old.id and estado = 'VIGENTE') then raise exception 'La nómina % está cargada a las ventas de la granja: anula primero esa carga en Administración Avícola › Personal de los galpones.', old.numero; end if;
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.avi_asiento_int(p_loc bigint, p_origen text, p_ref bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare d public.avi_documentos; v public.avi_ventas; g public.avi_pagos; j jsonb := '[]'; o jsonb := '[]'; f date; a date; v_est text := 'VIGENTE'; v_tipo text := 'PD'; v_desc text; v_mov bigint; r jsonb; x record; v_c text; v_falta text[] := '{}';
begin
  if p_origen = 'COMPRA AVÍCOLA' then
    select * into d from public.avi_documentos where id = p_ref and localidad_id = p_loc; if d.id is null or d.es_ejemplo or d.forma = 'TRASLADO' then return null; end if;
    f := d.fecha; v_est := d.estado; v_mov := d.movimiento_id; v_tipo := case d.forma when 'CONTADO' then 'PE' else 'PC' end; v_desc := d.tipo || ' AVÍCOLA: ' || d.descripcion || coalesce(' · ' || d.proveedor, '') || coalesce(' · DOC. ' || d.documento, '');
    if d.estado = 'VIGENTE' and d.tipo = 'COMPRA' then for x in select i.tipo, sum(m.valor) s from public.avi_movs m join public.avi_insumos i on i.id = m.insumo_id where m.documento_id = d.id group by 1 order by 1 loop j := j || public.avi_ln_int(public.avi_inv_int(x.tipo), x.s, d.descripcion); end loop;
    else j := public.avi_ln_int(case d.tipo when 'AVES' then 'AVES EN PRODUCCIÓN' when 'INVERSIÓN' then 'GALPONES Y EQUIPO' else case when d.rubro = 'MANO DE OBRA' then 'MANO DE OBRA' else 'GASTOS DE GRANJA' end end, d.base, d.descripcion); end if;
    j := j || public.avi_ln_int('IVA POR COBRAR', d.iva, 'IVA · ' || d.descripcion) || public.avi_ln_int(case when d.forma = 'CRÉDITO' then 'CUENTAS POR PAGAR' when d.cuenta_bancaria_id is null then 'CAJA' else 'BANCO' end, -d.total, coalesce(d.proveedor, d.descripcion), d.cuenta_bancaria_id);
  elsif p_origen in ('PAGO AVÍCOLA', 'COBRO AVÍCOLA') then
    select * into g from public.avi_pagos where id = p_ref and localidad_id = p_loc; if g.id is null or g.es_ejemplo or (g.venta_id is not null) <> (p_origen like 'COBRO%') then return null; end if;
    f := g.fecha; v_est := g.estado; v_mov := g.movimiento_id; v_tipo := case when g.venta_id is not null then 'PI' else 'PE' end;
    if g.venta_id is not null then select * into v from public.avi_ventas where id = g.venta_id; v_desc := 'COBRO AVÍCOLA: ' || v.cliente || ' · VENTA ' || v.numero; j := public.avi_ln_int(case when g.cuenta_bancaria_id is null then 'CAJA' else 'BANCO' end, g.valor, v.cliente, g.cuenta_bancaria_id) || public.avi_ln_int('CUENTAS POR COBRAR', -g.valor, v.cliente);
    else select * into d from public.avi_documentos where id = g.documento_id; v_desc := 'PAGO AVÍCOLA: ' || coalesce(d.proveedor, '') || ' · ' || d.descripcion; j := public.avi_ln_int('CUENTAS POR PAGAR', g.valor, d.proveedor) || public.avi_ln_int(case when g.cuenta_bancaria_id is null then 'CAJA' else 'BANCO' end, -g.valor, d.proveedor, g.cuenta_bancaria_id); end if;
  elsif p_origen = 'VENTA AVÍCOLA' then
    select * into v from public.avi_ventas where id = p_ref and localidad_id = p_loc; if v.id is null or v.es_ejemplo then return null; end if;
    f := v.fecha; v_est := v.estado; v_mov := v.movimiento_id; v_tipo := case v.forma when 'CONTADO' then 'PI' else 'PD' end; v_desc := 'VENTA AVÍCOLA ' || v.numero || ': ' || v.cliente || coalesce(' · DOC. ' || v.documento, '');
    -- Si la factura ya está en Facturación, aquí solo va el costo de la materia prima vendida.
    if v.forma <> 'FACTURADA' then
      j := public.avi_ln_int(case when v.forma = 'CRÉDITO' then 'CUENTAS POR COBRAR' when v.cuenta_bancaria_id is null then 'CAJA' else 'BANCO' end, v.total, v.cliente, v.cuenta_bancaria_id);
      for x in select clase, sum(valor) s from public.avi_venta_lineas where venta_id = v.id group by 1 order by 1 loop j := j || public.avi_ln_int('VENTA DE ' || x.clase, -x.s, v_desc); end loop; j := j || public.avi_ln_int('IVA POR PAGAR', -v.iva, 'IVA · ' || v_desc);
    end if;
    for x in select i.tipo, sum(n.costo) s from public.avi_venta_lineas n join public.avi_insumos i on i.id = n.insumo_id where n.venta_id = v.id group by 1 loop j := j || public.avi_ln_int(case x.tipo when 'ALIMENTO' then 'COSTO DE CONCENTRADO VENDIDO' else 'COSTO DE MATERIA PRIMA VENDIDA' end, x.s, v_desc) || public.avi_ln_int(public.avi_inv_int(x.tipo), -x.s, v_desc); end loop;
    if jsonb_array_length(j) = 0 then return null; end if;
  elsif p_origen = 'MES AVÍCOLA' then
    a := to_date(p_ref::text || '01', 'YYYYMMDD'); f := (a + interval '1 month - 1 day')::date; v_desc := 'COSTOS DE LA GRANJA AVÍCOLA · ' || to_char(a, 'MM/YYYY');
    for x in select public.avi_inv_int(i.tipo) c, sum(m.valor) s from public.avi_movs m join public.avi_insumos i on i.id = m.insumo_id where m.localidad_id = p_loc and not m.es_ejemplo and m.fecha between a and f and m.tipo in ('MEZCLA', 'CONSUMO', 'SANIDAD', 'AJUSTE', 'USO') group by 1 order by 1 loop j := j || public.avi_ln_int(x.c, x.s, 'MEZCLAS, CONSUMO Y AJUSTES'); end loop;
    for x in select case m.tipo when 'CONSUMO' then 'COSTO DE ALIMENTO' when 'SANIDAD' then 'COSTO DE SANIDAD' when 'USO' then 'EMPAQUE Y LIMPIEZA' when 'AJUSTE' then 'MERMAS Y AJUSTES' else 'MEZCLA' end c, -sum(m.valor) s from public.avi_movs m where m.localidad_id = p_loc and not m.es_ejemplo and m.fecha between a and f and m.tipo in ('CONSUMO', 'SANIDAD', 'AJUSTE', 'USO') group by 1 order by 1 loop j := j || public.avi_ln_int(x.c, x.s, v_desc); end loop;
    select coalesce(sum(public.avi_aves_acum_int(l.id, f) - public.avi_aves_acum_int(l.id, a - 1)), 0) s into x from public.avi_lotes l where l.localidad_id = p_loc and not l.es_ejemplo and l.estado <> 'ANULADO' and l.fecha_ingreso <= f; j := j || public.avi_ln_int('COSTO DE AVES', x.s, 'DESGASTE DE LAS PARVADAS') || public.avi_ln_int('AVES EN PRODUCCIÓN', -x.s, 'DESGASTE DE LAS PARVADAS');
    select coalesce(sum(public.avi_inversion_acum_int(q, f) - public.avi_inversion_acum_int(q, a - 1)), 0) s into x from public.avi_documentos q where q.localidad_id = p_loc and not q.es_ejemplo and q.tipo = 'INVERSIÓN' and q.estado = 'VIGENTE' and q.fecha <= f; j := j || public.avi_ln_int('DEPRECIACIÓN', x.s, 'GALPONES Y EQUIPO') || public.avi_ln_int('DEPRECIACIÓN ACUMULADA', -x.s, 'GALPONES Y EQUIPO');
    if jsonb_array_length(j) = 0 then v_est := 'ANULADO'; end if;
  else return null; end if;
  for r in select * from jsonb_array_elements(j) loop
    if r->>'banco' is not null then select coalesce(nullif(trim(k.cuenta_codigo), ''), c.codigo) into v_c from public.cuentas_bancarias k left join public.cuentas c on c.id = k.cuenta_id where k.id = (r->>'banco')::bigint;
    else select nullif(trim(k.cuenta_codigo), '') into v_c from public.avi_cuentas k where k.localidad_id = p_loc and k.concepto = r->>'concepto'; end if;
    if v_c is null then v_falta := array_append(v_falta, case when r->>'banco' is not null then 'CUENTA CONTABLE DE LA CUENTA BANCARIA' else r->>'concepto' end); end if;
    o := o || jsonb_build_object('cuenta', v_c, 'debe', greatest((r->>'valor')::numeric, 0), 'haber', greatest(-(r->>'valor')::numeric, 0), 'concepto', r->>'texto', 'que', r->>'concepto'); v_c := null;
  end loop;
  return jsonb_build_object('fecha', f, 'estado', v_est, 'tipo', v_tipo, 'desc', left(upper(v_desc), 300), 'movimiento', v_mov, 'monto', (select coalesce(sum((y->>'debe')::numeric), 0) from jsonb_array_elements(o) y), 'lineas', o, 'faltan', (select coalesce(jsonb_agg(distinct y), '[]') from unnest(v_falta) y));
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_ave_int(l avi_lotes, p_galpon bigint, p_fecha date, p_tipo text, p_cant integer, p_motivo text, p_diario bigint DEFAULT NULL::bigint, p_venta bigint DEFAULT NULL::bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_min integer;
begin
  if coalesce(p_cant, 0) = 0 then return; end if;
  if p_fecha < l.fecha_ingreso then raise exception 'La parvada % ingresó el %.', l.codigo, to_char(l.fecha_ingreso, 'DD/MM/YYYY'); end if;
  insert into public.avi_aves (organizacion_id, localidad_id, lote_id, galpon_id, fecha, tipo, cantidad, motivo, diario_id, venta_id) values (l.organizacion_id, l.localidad_id, l.id, p_galpon, p_fecha, p_tipo, p_cant, p_motivo, p_diario, p_venta);
  select min(s) into v_min from (select sum(sum(cantidad)) over (order by fecha) s from public.avi_aves where lote_id = l.id and galpon_id = p_galpon group by fecha) q;
  if v_min < 0 then raise exception 'No hay tantas aves de la parvada % en ese galpón: faltan %.', l.codigo, -v_min; end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_aves_mover(p_loc bigint, p_lote bigint, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l public.avi_lotes; f date; v_t text := p->>'tipo'; v_c integer := (p->>'cantidad')::integer; v_m text := public.avi_t_int(p->>'motivo'); g bigint := (p->>'galpon_id')::bigint; d bigint := (p->>'destino_id')::bigint;
begin
  perform public.avi_loc_int(p_loc); l := public.avi_lote_int(p_loc, p_lote); f := public.avi_fecha_int(p_loc, (p->>'fecha')::date);
  if v_t not in ('DESCARTE', 'TRASLADO', 'AJUSTE') then raise exception 'Elige qué se hará con las aves.'; end if; if g is null then raise exception 'Elige el galpón.'; end if;
  if coalesce(v_c, 0) = 0 or (v_c < 0 and v_t <> 'AJUSTE') then raise exception 'Escribe cuántas aves.'; end if;
  if v_t = 'TRASLADO' then
    if d is null or d = g then raise exception 'Elige el galpón de destino.'; end if;
    perform public.avi_ave_int(l, g, f, 'TRASLADO', -v_c, v_m); perform public.avi_ave_int(l, d, f, 'TRASLADO', v_c, v_m);
  else perform public.avi_ave_int(l, g, f, v_t, case when v_t = 'AJUSTE' then v_c else -v_c end, public.avi_motivo_int(p->>'motivo')); end if;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_calidad_formatos_int(p_loc bigint)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); n integer; k integer;
begin
  insert into public.avi_calidad_formatos (organizacion_id, localidad_id, codigo, etapa, nombre, ambito, referencia, frecuencia_dias, obligatorio, instruccion, puntos)
  select v_org, p_loc, x.cod, x.et, x.nom, x.am, x.ref, x.fr, x.ob, x.ins, public.cul_calidad_puntos_int(x.pu) from (values
    (1, 0, 'EXPEDIENTE SANITARIO DE LA GRANJA', 'EMPRESA', 'Requisitos vigentes del MAGA', 365, true, 'Reúne los papeles de la granja y adjunta la copia de cada uno.', E'Registro o licencia sanitaria vigente|S\nNúmero de licencia o registro|T?\nVencimiento de la licencia|F?\nMédico veterinario responsable nombrado|S\nPlano de la granja con sus galpones|S\nPatente de comercio|S'),
    (2, 0, 'BIOSEGURIDAD DE LA GRANJA', 'EMPRESA', null, 30, true, 'Recorre el ingreso, las bodegas y el perímetro.', E'Cerco completo y portón cerrado|S\nLibro de visitas al día|S\nPediluvio o arco de desinfección funcionando|S\nRopa y botas de la granja para visitas|S\nSin otras aves ni mascotas dentro|S\nMallas contra aves silvestres sin agujeros|S'),
    (3, 0, 'CONTROL DE ROEDORES E INSECTOS', 'EMPRESA', null, 30, true, 'Anota las estaciones revisadas y lo encontrado.', E'Estaciones revisadas|N|ESTACIONES|1\nEstaciones con consumo|N?|ESTACIONES\nCebos cerrados y fuera del alcance de las aves|S\nMalezas recortadas alrededor de los galpones|S\nBasura en depósito cerrado|S'),
    (4, 0, 'AGUA DE BEBIDA', 'EMPRESA', null, 180, true, 'Se llena con el informe del laboratorio; adjúntalo.', E'Fuente de agua|L|||||POZO, MUNICIPAL, NACIMIENTO, OTRA\npH|N||6|8\nCloro libre|N|PPM|0.5|3\nSin coliformes fecales|S\nTanque lavado y tapado|S\nLaboratorio|T?'),
    (5, 0, 'CAPACITACIÓN DEL PERSONAL', 'EMPRESA', null, 180, true, 'Adjunta la lista de asistencia firmada.', E'Tema|T\nPersonas capacitadas|N|PERSONAS|1\nIncluyó higiene y manejo del huevo|S\nIncluyó bienestar de las aves|S\nListado firmado|S'),
    (101, 1, 'RECEPCIÓN DE MATERIA PRIMA', 'EMPRESA', null, 0, false, 'Se llena al recibir maíz, soya o núcleo.', E'Producto y proveedor|T\nLote o factura|T\nHumedad del grano|N?|%||14\nAflatoxinas|N?|PPB||20\nSin hongos, insectos ni mal olor|S\nCamión limpio y tapado|S\nPeso recibido igual al facturado|S'),
    (102, 1, 'ELABORACIÓN DEL ALIMENTO', 'EMPRESA', null, 30, true, 'Revisa una mezcla del periodo.', E'Fórmula vigente a la vista|S\nIngredientes pesados según la fórmula|S\nTiempo de mezcla|N|MIN|3|15\nMezcladora limpia antes de cambiar de fórmula|S\nMedicados separados e identificados|S\nMuestra guardada con su fecha|S'),
    (103, 1, 'BODEGA DE ALIMENTO', 'EMPRESA', null, 30, true, 'Primero en entrar, primero en salir.', E'Sacos sobre tarimas y separados de la pared|S\nBodega seca y ventilada|S\nSin roedores ni aves|S\nLos lotes más antiguos salen primero|S\nProductos químicos en otro lugar|S'),
    (201, 2, 'RECEPCIÓN DE LAS AVES', 'PARVADA', null, 0, true, 'Se llena el día en que ingresan.', E'Aves recibidas|N|AVES|1||aves_ini\nMuertas al llegar|N|%||1\nPeso promedio|N?|G\nCertificado de vacunas del proveedor|S\nGalpón limpio, desinfectado y con su descanso|S\nTemperatura y agua listas antes de recibir|S'),
    (202, 2, 'PESO Y UNIFORMIDAD', 'PARVADA', null, 30, false, 'Pesa al menos cien aves escogidas al azar.', E'Edad|N|SEMANAS|||edad\nAves pesadas|N|AVES|30\nPeso promedio|N|G|1||peso_ave\nUniformidad (aves a 10 % del promedio)|N|%|80\nAves bajas de peso separadas|S'),
    (203, 2, 'PROGRAMA DE VACUNACIÓN', 'PARVADA', null, 60, true, 'Cuenta lo programado en Sanidad y vacunas.', E'Vacunas atrasadas|N|VACUNAS|0|0|vac_pend\nVacunas en refrigeración|N|°C|2|8\nProducto dentro de su vencimiento|S\nFrascos usados destruidos|S\nVeterinario que revisa|T'),
    (301, 3, 'AMBIENTE DEL GALPÓN', 'NAVE', null, 7, true, 'Toma la última lectura de Ambiente y equipos.', E'Temperatura|N|°C|@|@|temp\nHumedad relativa|N|%|@|@|hum\nAmoníaco|N?|PPM||@|nh3\nDióxido de carbono|N?|PPM||@|co2\nVentiladores y cortinas funcionando|S\nLuz pareja en todo el galpón|S'),
    (302, 3, 'COMEDEROS Y BEBEDEROS', 'NAVE', null, 7, true, 'Recorre todas las líneas.', E'Líneas sin fugas|S\nAgua limpia en el último bebedero|S\nComederos con alimento parejo|S\nSin alimento húmedo ni con hongos|S\nAgua por kilo de alimento|N?|LITROS|1.6|2.8|agua_rel'),
    (303, 3, 'DESEMPEÑO DE LA PARVADA', 'PARVADA', null, 7, true, 'Resume los últimos siete días del registro diario.', E'Aves|N|AVES|1||aves\nPostura|N|%|||postura\nMortalidad diaria|N|%||@|mort\nPeso promedio del huevo|N?|G|||peso\nAves con signos de enfermedad|N|AVES||0\nPlumaje y cáscara normales|S'),
    (304, 3, 'BIENESTAR DE LAS AVES', 'NAVE', null, 30, true, 'La densidad se calcula con el área del galpón.', E'Aves por metro cuadrado|N?|AVES/M²|||densidad\nTodas alcanzan agua y alimento|S\nSin aves atrapadas ni heridas|S\nJaulas, nidos o piso en buen estado|S\nAves muertas retiradas cada día|S'),
    (305, 3, 'GALLINAZA Y CAMA', 'NAVE', null, 30, true, 'Evita moscas y amoníaco.', E'Gallinaza seca y sin moscas|S\nCama suelta o fosa limpia|S\nRetiro hecho en vehículo tapado|S\nDepósito lejos de los galpones|S'),
    (401, 4, 'RECOLECCIÓN DEL HUEVO', 'NAVE', 'Codex CXC 15-1976', 7, true, 'Los rotos salen del registro diario.', E'Recolecciones por día|N|VECES|2\nHuevo roto|N|%||2|rotos\nCartones limpios y secos|S\nManos lavadas antes de recolectar|S\nHuevo sucio separado|S'),
    (402, 4, 'CLASIFICACIÓN Y OVOSCOPIA', 'EMPRESA', 'Codex CXC 15-1976', 7, true, 'Revisa una muestra de cada tamaño.', E'Huevos revisados|N|HUEVOS|30\nFisurados o con sangre|N|%||3\nBalanza comprobada con peso conocido|S\nTamaño correcto según su peso|S\nMesa y equipo limpios|S'),
    (403, 4, 'LIMPIEZA DEL HUEVO', 'EMPRESA', null, 7, false, 'Solo si se lava: el agua debe estar más caliente que el huevo.', E'Método|L|||||EN SECO, LAVADO\nTemperatura del agua|N?|°C|32|50\nDesinfectante autorizado|S\nHuevo secado antes de empacar|S\nAgua cambiada a tiempo|S'),
    (404, 4, 'EMPAQUE Y ETIQUETA', 'EMPRESA', 'Codex CXC 15-1976', 7, true, 'Compara la etiqueta con lo empacado.', E'Cartón y caja nuevos o limpios|S\nTamaño, color y cantidad en la etiqueta|S\nFecha de empaque y de vencimiento|S\nNombre y dirección de la granja|S\nLote de origen escrito|S'),
    (405, 4, 'ALMACENAMIENTO DEL HUEVO', 'EMPRESA', 'Codex CXC 15-1976', 7, true, 'Mide a la hora más caliente.', E'Temperatura de la bodega|N|°C|4|20\nHumedad relativa|N|%|65|85\nDías del huevo más antiguo|N|DÍAS||@|dias_huevo\nSobre tarimas, sin sol ni olores|S\nEl más antiguo sale primero|S'),
    (406, 4, 'ANÁLISIS DE SALMONELA', 'EMPRESA', 'Codex CXC 15-1976', 180, true, 'Adjunta el informe del laboratorio.', E'Laboratorio|T\nNúmero de informe|T\nSalmonela ausente|S\nFecha de la muestra|F'),
    (501, 5, 'INSPECCIÓN DEL TRANSPORTE', 'DESPACHO', null, 0, true, 'Se llena con los datos del despacho.', E'Transporte|T||||desp_transporte\nPlaca|T||||desp_placa\nPiloto|T||||desp_piloto\nVehículo limpio, seco y sin olores|S\nCarga tapada y sujeta|S\nSin químicos, animales ni gallinaza|S\nTemperatura del vehículo|N?|°C||25|desp_temp'),
    (502, 5, 'LIBERACIÓN DEL DESPACHO', 'DESPACHO', null, 0, true, 'Última firma antes de salir.', E'Huevos|N|HUEVOS|1||desp_huevos\nCajas y cartones coinciden con la guía|S\nEtiquetas iguales a la guía|S\nPapeles del destino completos|S||||desp_req\nSin huevo de parvadas en retiro|S||||desp_retiro'),
    (601, 6, 'SALIDA DE GALLINAS', 'PARVADA', null, 0, false, 'Se llena antes de vender la parvada.', E'Edad|N|SEMANAS|||edad\nSin medicamentos en retiro|S||||retiro_ok\nAves sanas a la vista|S\nAyuno de alimento antes de cargar|N?|HORAS|4|12\nJaulas limpias y sin exceso de aves|S'),
    (602, 6, 'LIMPIEZA DEL GALPÓN VACÍO', 'NAVE', null, 0, false, 'Antes de contar el descanso sanitario.', E'Gallinaza y cama retiradas|S\nLavado con agua a presión y detergente|S\nDesinfectante aplicado|T\nLíneas de agua lavadas|S\nEquipo desarmado y desinfectado|S\nFecha en que empieza el descanso|F'),
    (603, 6, 'DESTINO DE LAS AVES MUERTAS', 'EMPRESA', null, 30, true, 'Nunca se venden ni se dan a otros animales.', E'Método|L|||||COMPOSTA, FOSA TAPADA, INCINERACIÓN, RECOLECTOR AUTORIZADO\nRetiro diario de los galpones|S\nLugar cerrado y lejos del agua|S\nHerramienta desinfectada|S')
  ) x(cod, et, nom, am, ref, fr, ob, ins, pu) on conflict (localidad_id, codigo) do nothing; get diagnostics n = row_count;
  insert into public.avi_requisitos (organizacion_id, localidad_id, destino, documento, emite, obligatorio, notas) select v_org, p_loc, x.* from (values
    ('MERCADO LOCAL', 'FACTURA', 'LA EMPRESA', true, null::text), ('MERCADO LOCAL', 'GUÍA DE DESPACHO', 'LA EMPRESA', true, 'SE IMPRIME DESDE EMPAQUE Y DESPACHO'), ('MERCADO LOCAL', 'AUTORIZACIÓN SANITARIA DEL TRANSPORTE', 'AUTORIDAD SANITARIA', false, 'CONFIRMAR SI APLICA'),
    ('CENTROAMÉRICA', 'FACTURA DE EXPORTACIÓN', 'LA EMPRESA', true, null), ('CENTROAMÉRICA', 'LISTA DE EMPAQUE', 'LA EMPRESA', true, 'SE IMPRIME DESDE EMPAQUE Y DESPACHO'), ('CENTROAMÉRICA', 'CERTIFICADO SANITARIO DE EXPORTACIÓN', 'MAGA', true, 'CONFIRMAR REQUISITOS VIGENTES'), ('CENTROAMÉRICA', 'PERMISO DE IMPORTACIÓN DEL PAÍS DE DESTINO', 'AUTORIDAD DEL PAÍS DE DESTINO', true, 'LO TRAMITA EL COMPRADOR'), ('CENTROAMÉRICA', 'DECLARACIÓN ADUANERA', 'AGENTE ADUANERO', true, null), ('CENTROAMÉRICA', 'ANÁLISIS DE SALMONELA', 'LABORATORIO', true, 'CONFIRMAR CON EL COMPRADOR'),
    ('OTRO PAÍS', 'FACTURA DE EXPORTACIÓN', 'LA EMPRESA', true, null), ('OTRO PAÍS', 'LISTA DE EMPAQUE', 'LA EMPRESA', true, 'SE IMPRIME DESDE EMPAQUE Y DESPACHO'), ('OTRO PAÍS', 'CERTIFICADO SANITARIO DE EXPORTACIÓN', 'MAGA', true, 'CONFIRMAR QUE EL PAÍS ACEPTE HUEVO DE GUATEMALA'), ('OTRO PAÍS', 'CERTIFICADO DE ORIGEN', 'ENTIDAD AUTORIZADA', true, null), ('OTRO PAÍS', 'DECLARACIÓN ADUANERA', 'AGENTE ADUANERO', true, null), ('OTRO PAÍS', 'DOCUMENTO DE TRANSPORTE', 'NAVIERA, AEROLÍNEA O TRANSPORTISTA', true, null), ('OTRO PAÍS', 'ANÁLISIS DE LABORATORIO', 'LABORATORIO', true, 'CONFIRMAR LOS QUE PIDE EL PAÍS')
  ) x(d, q, e, o, z) where not exists (select 1 from public.avi_requisitos where localidad_id = p_loc) on conflict (localidad_id, destino, documento) do nothing; get diagnostics k = row_count;
  return n + k;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_calidad_guardar(p_loc bigint, p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org bigint := public.avi_loc_int(p_loc); f public.avi_calidad_formatos; d public.avi_calidad_documentos; l public.avi_lotes; q jsonb; v text; v_res jsonb := '{}'; v_pts jsonb; v_fa text[]; v_em boolean := coalesce((p->>'emitir')::boolean, false); v_f date := (p->>'fecha')::date;
  v_l bigint := (p->>'lote_id')::bigint; v_g bigint := (p->>'galpon_id')::bigint; v_d bigint := (p->>'despacho_id')::bigint; v_id bigint; v_lim date := (p->>'accion_limite')::date;
begin
  if v_f is null or v_f > public.avi_hoy() then raise exception 'Escribe una fecha que no sea posterior a hoy.'; end if;
  if p->>'id' is not null then
    select * into d from public.avi_calidad_documentos where id = (p->>'id')::bigint and localidad_id = p_loc for update; if d.id is null then raise exception 'El documento no existe.'; end if;
    if d.estado <> 'BORRADOR' then raise exception 'El documento % está %: ya no se cambia.', d.numero, lower(d.estado); end if; v_l := d.lote_id; v_g := d.galpon_id; v_d := d.despacho_id;
  end if;
  select * into f from public.avi_calidad_formatos where id = coalesce(d.formato_id, (p->>'formato_id')::bigint) and localidad_id = p_loc; if f.id is null then raise exception 'Elige el formato.'; end if;
  if f.ambito = 'PARVADA' then
    select * into l from public.avi_lotes where id = v_l and localidad_id = p_loc; if l.id is null then raise exception 'Elige la parvada.'; end if; if l.estado = 'ANULADO' then raise exception 'La parvada está anulada.'; end if;
    if v_f < l.fecha_ingreso then raise exception 'La fecha no puede ser anterior al ingreso de la parvada.'; end if; v_g := null; v_d := null;
  elsif f.ambito = 'NAVE' then if v_g is null then raise exception 'Elige el galpón.'; end if; v_l := null; v_d := null;
  elsif f.ambito = 'DESPACHO' then if v_d is null then raise exception 'Elige el despacho.'; end if; v_l := null; v_g := null;
  else v_l := null; v_g := null; v_d := null; end if;
  v_pts := public.avi_calidad_resueltos_int(f.id, v_g); if jsonb_array_length(v_pts) = 0 then raise exception 'El formato no tiene puntos que revisar.'; end if;
  for q in select * from jsonb_array_elements(v_pts) loop
    v := nullif(trim(p->'respuestas'->>(q->>'c')), '');
    if v is null then if v_em and coalesce((q->>'o')::boolean, false) then raise exception 'Falta responder: %.', q->>'t'; end if; continue; end if;
    case q->>'tp'
      when 'S' then v := upper(v); if v not in ('SÍ', 'NO', 'NO APLICA') then raise exception 'Responde sí, no o no aplica en: %.', q->>'t'; end if;
      when 'N' then if v !~ '^-?\d+(\.\d+)?$' then raise exception 'Escribe un número en: %.', q->>'t'; end if;
      when 'F' then begin v := (v::date)::text; exception when others then raise exception 'La fecha no es válida en: %.', q->>'t'; end;
      when 'L' then if not (q->'op' ? v) then raise exception 'Elige una opción de la lista en: %.', q->>'t'; end if;
      else v := upper(v); end case;
    v_res := v_res || jsonb_build_object(q->>'c', case when q->>'tp' = 'N' then to_jsonb(v::numeric) else to_jsonb(v) end);
  end loop;
  v_fa := public.cul_calidad_fallas_int(v_pts, v_res);
  if v_em then
    if public.avi_t_int(p->>'responsable') is null then raise exception 'Escribe quién hizo el control.'; end if;
    if cardinality(v_fa) > 0 and public.avi_t_int(p->>'accion') is null then raise exception 'No cumple (%): escribe la acción correctiva.', array_to_string(v_fa, '; '); end if;
    if cardinality(v_fa) > 0 and v_lim is null then raise exception 'Escribe la fecha límite de la acción correctiva.'; end if;
  end if;
  if cardinality(v_fa) = 0 then v_lim := null; elsif v_lim < v_f then raise exception 'La fecha límite no puede ser anterior al documento.'; end if;
  if d.id is null then
    perform pg_advisory_xact_lock(750, p_loc::integer);
    insert into public.avi_calidad_documentos (organizacion_id, localidad_id, numero, formato_id, etapa, nombre, lote_id, galpon_id, despacho_id, fecha, puntos) select v_org, p_loc, coalesce(max(numero), 0) + 1, f.id, f.etapa, f.nombre, v_l, v_g, v_d, v_f, v_pts from public.avi_calidad_documentos where localidad_id = p_loc returning id into v_id;
  else v_id := d.id; end if;
  update public.avi_calidad_documentos set fecha = v_f, puntos = v_pts, respuestas = v_res, resultado = case when v_em then case when cardinality(v_fa) = 0 then 'CUMPLE' else 'NO CUMPLE' end end, fallas = v_fa, responsable = public.avi_t_int(p->>'responsable'), revisado = public.avi_t_int(p->>'revisado'), observaciones = public.avi_t_int(p->>'observaciones'),
    accion = case when cardinality(v_fa) > 0 then public.avi_t_int(p->>'accion') end, accion_limite = v_lim, estado = case when v_em then 'EMITIDO' else 'BORRADOR' end where id = v_id;
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_caso_guardar(p_loc bigint, p_id bigint, p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org bigint := public.avi_loc_int(p_loc); c public.avi_casos; f date := (p->>'fecha')::date; g bigint := nullif(p->>'galpon_id', '')::bigint; v_l bigint; v_n integer; v_a integer := coalesce((p->>'aves_afectadas')::integer, 0); v_s text := public.avi_t_int(p->>'signos'); v_id bigint; v_e bigint := nullif(p->>'enfermedad_id', '')::bigint; v_x date := nullif(p->>'notificado_en', '')::date;
begin
  if f is null or f > public.avi_hoy() or v_x > public.avi_hoy() then raise exception 'Escribe una fecha que no sea posterior a hoy.'; end if; if g is null then raise exception 'Elige el galpón.'; end if; if v_s is null then raise exception 'Describe los signos que se observan.'; end if;
  if p->>'diagnostico' = 'CONFIRMADO' and v_e is null then raise exception 'Elige la enfermedad confirmada.'; end if;
  if p_id is not null then select * into c from public.avi_casos where id = p_id and localidad_id = p_loc for update; if c.id is null or c.estado <> 'VIGENTE' then raise exception 'El caso no se puede cambiar.'; end if; if c.situacion = 'CERRADO' then raise exception 'El caso está cerrado: reábrelo para cambiarlo.'; end if; end if;
  select a.lote_id, sum(a.cantidad) into v_l, v_n from public.avi_aves a where a.galpon_id = g and a.fecha <= f group by a.lote_id having sum(a.cantidad) > 0 order by 2 desc limit 1;
  if v_a > coalesce((select sum(a.cantidad) from public.avi_aves a where a.galpon_id = g and a.fecha < f), v_n, 0) and v_a > coalesce(v_n, 0) then raise exception 'El galpón tenía % aves ese día: revisa cuántas están afectadas.', coalesce(v_n, 0); end if;
  if p_id is null then
    insert into public.avi_casos (organizacion_id, localidad_id, galpon_id, lote_id, enfermedad_id, fecha, severidad, diagnostico, aves_afectadas, signos, manejo, atendido_por, notificado_en)
    values (v_org, p_loc, g, v_l, v_e, f, coalesce(p->>'severidad', 'LEVE'), coalesce(p->>'diagnostico', 'SOSPECHA'), v_a, v_s, public.avi_t_int(p->>'manejo'), public.avi_t_int(p->>'atendido_por'), v_x) returning id into v_id;
  else
    update public.avi_casos set galpon_id = g, lote_id = v_l, enfermedad_id = v_e, fecha = f, severidad = coalesce(p->>'severidad', severidad), diagnostico = coalesce(p->>'diagnostico', diagnostico), aves_afectadas = v_a, signos = v_s, manejo = public.avi_t_int(p->>'manejo'), atendido_por = public.avi_t_int(p->>'atendido_por'), notificado_en = v_x where id = c.id; v_id := c.id;
  end if;
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_cierre_asiento(p_loc bigint, p_desde date, p_hasta date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb;
begin
  if not exists (select 1 from public.localidades where id = p_loc and organizacion_id = any (public.avi_organizaciones())) then raise exception 'No tienes permiso para ver esa empresa.'; end if;
  if p_hasta < p_desde or p_hasta - p_desde > 400 then raise exception 'Elige un periodo de hasta un año.'; end if;
  with d as (select * from public.avi_documentos where localidad_id = p_loc and estado = 'VIGENTE' and forma <> 'TRASLADO' and fecha between p_desde and p_hasta), ve as (select * from public.avi_ventas where localidad_id = p_loc and estado = 'VIGENTE' and fecha between p_desde and p_hasta),
  g as (select * from public.avi_pagos where localidad_id = p_loc and estado = 'VIGENTE' and fecha between p_desde and p_hasta), m as (select x.*, i.tipo it from public.avi_movs x join public.avi_insumos i on i.id = x.insumo_id where x.localidad_id = p_loc and x.fecha between p_desde and p_hasta),
  l(n, grupo, concepto, banco, valor) as (
    select 1, 'COMPRAS Y GASTOS', public.avi_inv_int(m.it), null::bigint, m.valor from m join d on d.id = m.documento_id where d.tipo = 'COMPRA'
    union all select 1, 'COMPRAS Y GASTOS', case tipo when 'AVES' then 'AVES EN PRODUCCIÓN' when 'INVERSIÓN' then 'GALPONES Y EQUIPO' else case when rubro = 'MANO DE OBRA' then 'MANO DE OBRA' else 'GASTOS DE GRANJA' end end, null, base from d where tipo <> 'COMPRA'
    union all select 1, 'COMPRAS Y GASTOS', 'IVA POR COBRAR', null, iva from d union all select 1, 'COMPRAS Y GASTOS', case when forma = 'CRÉDITO' then 'CUENTAS POR PAGAR' when coalesce(medio, 'EFECTIVO') = 'EFECTIVO' then 'CAJA' else 'BANCO' end, cuenta_bancaria_id, -total from d
    union all select 2, 'VENTAS', case when forma = 'CRÉDITO' then 'CUENTAS POR COBRAR' when coalesce(medio, 'EFECTIVO') = 'EFECTIVO' then 'CAJA' else 'BANCO' end, cuenta_bancaria_id, total from ve where forma <> 'FACTURADA'
    union all select 2, 'VENTAS', 'VENTA DE ' || x.clase, null, -x.valor from public.avi_venta_lineas x join ve on ve.id = x.venta_id where ve.forma <> 'FACTURADA' union all select 2, 'VENTAS', 'IVA POR PAGAR', null, -iva from ve where forma <> 'FACTURADA'
    union all select 2, 'VENTAS', q.c, null, q.s * x.costo from public.avi_venta_lineas x join ve on ve.id = x.venta_id join public.avi_insumos i on i.id = x.insumo_id cross join lateral (values (case i.tipo when 'ALIMENTO' then 'COSTO DE CONCENTRADO VENDIDO' else 'COSTO DE MATERIA PRIMA VENDIDA' end, 1), (public.avi_inv_int(i.tipo), -1)) q(c, s)
    union all select 3, 'COBROS Y PAGOS', case when coalesce(medio, 'EFECTIVO') = 'EFECTIVO' then 'CAJA' else 'BANCO' end, cuenta_bancaria_id, case when venta_id is not null then valor else -valor end from g union all select 3, 'COBROS Y PAGOS', case when venta_id is not null then 'CUENTAS POR COBRAR' else 'CUENTAS POR PAGAR' end, null, case when venta_id is not null then -valor else valor end from g
    union all select 4, 'COSTOS DEL PERIODO', public.avi_inv_int(it), null, valor from m where tipo in ('MEZCLA', 'CONSUMO', 'SANIDAD', 'AJUSTE', 'USO')
    union all select 4, 'COSTOS DEL PERIODO', case tipo when 'CONSUMO' then 'COSTO DE ALIMENTO' when 'SANIDAD' then 'COSTO DE SANIDAD' when 'USO' then 'EMPAQUE Y LIMPIEZA' else 'MERMAS Y AJUSTES' end, null, -valor from m where tipo in ('CONSUMO', 'SANIDAD', 'AJUSTE', 'USO')
    union all select 4, 'COSTOS DEL PERIODO', q.c, null, q.s * (public.avi_aves_acum_int(x.id, p_hasta) - public.avi_aves_acum_int(x.id, p_desde - 1)) from public.avi_lotes x cross join (values ('COSTO DE AVES', 1), ('AVES EN PRODUCCIÓN', -1)) q(c, s) where x.localidad_id = p_loc and x.estado <> 'ANULADO' and x.fecha_ingreso <= p_hasta
    union all select 4, 'COSTOS DEL PERIODO', q.c, null, q.s * (public.avi_inversion_acum_int(x, p_hasta) - public.avi_inversion_acum_int(x, p_desde - 1)) from public.avi_documentos x cross join (values ('DEPRECIACIÓN', 1), ('DEPRECIACIÓN ACUMULADA', -1)) q(c, s) where x.localidad_id = p_loc and x.tipo = 'INVERSIÓN' and x.estado = 'VIGENTE' and x.fecha <= p_hasta),
  z as (select l.n, l.grupo, l.concepto, l.banco, round(sum(l.valor), 2) s from l group by 1, 2, 3, 4 having round(sum(l.valor), 2) <> 0)
  select coalesce(jsonb_agg(jsonb_build_object('id', z.grupo || '|' || z.concepto || '|' || coalesce(z.banco, 0), 'n', z.n, 'grupo', z.grupo, 'concepto', z.concepto, 'cuenta', case when z.banco is not null then coalesce(nullif(trim(k.cuenta_codigo), ''), cb.codigo) else nullif(trim(a.cuenta_codigo), '') end, 'debe', greatest(z.s, 0), 'haber', greatest(-z.s, 0)) order by z.n, z.s < 0, z.concepto), '[]') into v
    from z left join public.cuentas_bancarias k on k.id = z.banco left join public.cuentas cb on cb.id = k.cuenta_id left join public.avi_cuentas a on a.localidad_id = p_loc and a.concepto = z.concepto and z.banco is null;
  return v;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_cierre_guardar(p_loc bigint, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org bigint := public.avi_loc_int(p_loc); a date := (p->>'desde')::date; b date := (p->>'hasta')::date; v_n bigint[]; v_t text[]; v_todo boolean; t jsonb; v_id bigint; v_num bigint; r record; k integer := 0; v bigint; err jsonb := '[]'; v_o bigint; v_ej boolean;
begin
  if a is null or b is null or b < a then raise exception 'Revisa las fechas del cierre.'; end if; if b > public.avi_hoy() then raise exception 'El cierre llega como máximo hasta hoy.'; end if; if b - a > 366 then raise exception 'Elige un periodo de hasta un año.'; end if;
  select array_agg(distinct x::bigint order by x::bigint) into v_n from jsonb_array_elements_text(case when jsonb_typeof(p->'naves') = 'array' then p->'naves' else '[]' end) x;
  select array_agg(distinct x order by x) into v_t from jsonb_array_elements_text(case when jsonb_typeof(p->'tipos') = 'array' then p->'tipos' else '[]' end) x;
  if exists (select 1 from unnest(v_n) x where not exists (select 1 from public.avi_galpones where id = x and localidad_id = p_loc)) then raise exception 'El galpón elegido no es de la empresa.'; end if;
  if exists (select 1 from unnest(v_t) x where x not in ('HUEVO', 'GALLINA', 'CONCENTRADO', 'MATERIA PRIMA', 'GALLINAZA')) then raise exception 'Revisa los tipos de venta.'; end if;
  v_todo := v_n is null and v_t is null; perform pg_advisory_xact_lock(4909, p_loc::integer); t := public.avi_cierre_totales_int(p_loc, a, b);
  if v_todo then
    select numero into v_o from public.avi_cierres where localidad_id = p_loc and estado = 'VIGENTE' and completo and desde <= b and hasta >= a order by desde limit 1; if v_o is not null then raise exception 'Hay días de ese periodo en el cierre %: elige otras fechas o reábrelo.', v_o; end if;
    if not public.avi_ej_int() and (abs((t->>'ventas')::numeric - coalesce((p->>'ventas')::numeric, 0)) > 1 or abs((t->>'gastos')::numeric - coalesce((p->>'gastos')::numeric, 0)) > 1) then raise exception 'Hubo registros nuevos mientras revisabas: actualiza la pantalla y vuelve a cerrar.'; end if;
  else t := t || jsonb_build_object('ventas', round(coalesce((p->>'ventas')::numeric, 0), 2), 'gastos', round(coalesce((p->>'gastos')::numeric, 0), 2), 'cobrado', round(coalesce((p->>'cobrado')::numeric, 0), 2), 'credito', round(coalesce((p->>'credito')::numeric, 0), 2), 'resultado', round(coalesce((p->>'ventas')::numeric, 0) - coalesce((p->>'gastos')::numeric, 0), 2)) - array['ventas_tipo', 'gastos_tipo', 'huevos', 'rotos', 'mortalidad', 'alimento_lb', 'iva']; end if;
  v_ej := public.avi_ej_int() or exists (select 1 from public.avi_lotes where localidad_id = p_loc and es_ejemplo); select coalesce(max(numero), 0) + 1 into v_num from public.avi_cierres where localidad_id = p_loc;
  insert into public.avi_cierres (organizacion_id, localidad_id, numero, desde, hasta, naves, tipos, completo, ventas, gastos, resultado, cobrado, credito, pagado, efectivo_esperado, efectivo_contado, resumen, observaciones, es_ejemplo)
    values (v_org, p_loc, v_num, a, b, v_n, v_t, v_todo, (t->>'ventas')::numeric, (t->>'gastos')::numeric, (t->>'resultado')::numeric, (t->>'cobrado')::numeric, (t->>'credito')::numeric, (t->>'pagado')::numeric, case when v_todo then (t->>'efectivo')::numeric end, case when v_todo then round((p->>'efectivo_contado')::numeric, 2) end, case when jsonb_typeof(p->'resumen') = 'object' then p->'resumen' else '{}'::jsonb end || t, public.avi_t_int(p->>'observaciones'), v_ej) returning id into v_id;
  -- La póliza de costos sale completa al terminar el mes: un día o una semana no la generan.
  if coalesce((p->>'contabilizar')::boolean, true) then
    for r in select o.*, public.salud_partida_vigente(p_loc, o.origen, o.ref) ya from public.avi_ops_int(p_loc, a, b) o where o.origen <> 'MES AVÍCOLA' or (o.fecha <= b and o.fecha < public.avi_hoy()) order by o.origen = 'MES AVÍCOLA', o.fecha, o.origen, o.ref loop
      begin v := public.avi_sincronizar_int(p_loc, r.origen, r.ref); if v is distinct from r.ya then k := k + 1; end if; exception when others then err := err || jsonb_build_array(((public.avi_asiento_int(p_loc, r.origen, r.ref))->>'desc') || ': ' || sqlerrm); end;
    end loop; update public.avi_cierres set polizas = k where id = v_id;
  end if;
  return jsonb_build_object('id', v_id, 'numero', v_num, 'polizas', k, 'errores', err);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_clasificar(p_loc bigint, p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org bigint := public.avi_loc_int(p_loc); l public.avi_lotes; f date := public.avi_fecha_int(p_loc, (p->>'fecha')::date); g bigint := (p->>'galpon_id')::bigint; v_t integer; v_q integer; v_id bigint; v_col text;
begin
  l := public.avi_lote_int(p_loc, (p->>'lote_id')::bigint); if g is null then raise exception 'Elige el galpón.'; end if;
  select coalesce(sum((x->>'cantidad')::integer), 0) into v_t from jsonb_array_elements(p->'detalle') x where (x->>'cantidad')::integer > 0; if v_t = 0 then raise exception 'Escribe cuántos huevos hay de cada tamaño.'; end if;
  v_q := public.avi_huevos_int(l.id, g); if v_t > v_q then raise exception 'Solo hay % huevos sin clasificar de esa parvada en ese galpón.', v_q; end if;
  if f < (select min(fecha) from public.avi_diario where lote_id = l.id and galpon_id = g and estado = 'VIGENTE' and huevos > 0) then raise exception 'En esa fecha todavía no había huevos recogidos.'; end if;
  select color_huevo into v_col from public.avi_razas where id = l.raza_id;
  insert into public.avi_clasificaciones (organizacion_id, localidad_id, lote_id, galpon_id, fecha, total, responsable) values (v_org, p_loc, l.id, g, f, v_t, public.avi_t_int(p->>'responsable')) returning id into v_id;
  insert into public.avi_huevos (organizacion_id, localidad_id, tamano_id, color, fecha, tipo, cantidad, clasificacion_id, lote_id, galpon_id) select v_org, p_loc, (x->>'tamano_id')::bigint, v_col, f, 'CLASIFICACIÓN', (x->>'cantidad')::integer, v_id, l.id, g from jsonb_array_elements(p->'detalle') x where (x->>'cantidad')::integer > 0;
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_conceptos_int()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$ select array['CAJA', 'CUENTAS POR COBRAR', 'CUENTAS POR PAGAR', 'IVA POR COBRAR', 'IVA POR PAGAR', 'INVENTARIO DE MATERIA PRIMA', 'INVENTARIO DE ALIMENTO', 'INVENTARIO DE MEDICINA Y EMPAQUE', 'AVES EN PRODUCCIÓN', 'GALPONES Y EQUIPO', 'DEPRECIACIÓN ACUMULADA', 'VENTA DE HUEVO', 'VENTA DE GALLINA', 'VENTA DE MATERIA PRIMA', 'VENTA DE CONCENTRADO', 'VENTA DE GALLINAZA', 'COSTO DE ALIMENTO', 'COSTO DE SANIDAD', 'COSTO DE AVES', 'COSTO DE MATERIA PRIMA VENDIDA', 'COSTO DE CONCENTRADO VENDIDO', 'EMPAQUE Y LIMPIEZA', 'MERMAS Y AJUSTES', 'DEPRECIACIÓN', 'MANO DE OBRA', 'GASTOS DE GRANJA'] $function$
;

CREATE OR REPLACE FUNCTION public.avi_diario_guardar(p_loc bigint, p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org bigint := public.avi_loc_int(p_loc); l public.avi_lotes; f date; g bigint := (p->>'galpon_id')::bigint; d public.avi_diario; v_a integer; v_m integer := coalesce((p->>'mortalidad')::integer, 0); v_h integer := coalesce((p->>'huevos')::integer, 0); v_r integer := coalesce((p->>'rotos')::integer, 0); v_al bigint := (p->>'alimento_id')::bigint; v_lb numeric := coalesce((p->>'alimento_lb')::numeric, 0); v_ant bigint;
begin
  l := public.avi_lote_int(p_loc, (p->>'lote_id')::bigint); f := public.avi_fecha_int(p_loc, (p->>'fecha')::date); if g is null then raise exception 'Elige el galpón.'; end if;
  select * into d from public.avi_diario where lote_id = l.id and galpon_id = g and fecha = f and estado = 'VIGENTE' for update; v_ant := d.alimento_id;
  if d.id is not null then delete from public.avi_movs where diario_id = d.id; delete from public.avi_aves where diario_id = d.id; end if;
  v_a := public.avi_poblacion_int(l.id, g, f); if v_a <= 0 then raise exception 'La parvada % no tenía aves en ese galpón el %.', l.codigo, to_char(f, 'DD/MM/YYYY'); end if;
  if v_m > v_a then raise exception 'La mortalidad es mayor que las % aves del galpón.', v_a; end if; if v_r > v_h then raise exception 'Los huevos rotos no pueden ser más que los recogidos.'; end if;
  if v_h > v_a * 1.1 then raise exception 'Son más huevos que aves (% huevos, % aves): revisa la cantidad.', v_h, v_a; end if;
  if v_lb > 0 and not exists (select 1 from public.avi_insumos where id = v_al and localidad_id = p_loc and tipo = 'ALIMENTO') then raise exception 'Elige el alimento que se sirvió.'; end if;
  if d.id is null then insert into public.avi_diario (organizacion_id, localidad_id, lote_id, galpon_id, fecha, aves) values (v_org, p_loc, l.id, g, f, v_a) returning * into d; end if;
  update public.avi_diario set aves = v_a, huevos = v_h, rotos = v_r, mortalidad = v_m, causa = public.avi_t_int(p->>'causa'), alimento_id = case when v_lb > 0 then v_al end, alimento_lb = v_lb, agua_l = (p->>'agua_l')::numeric, peso_huevo_g = nullif((p->>'peso_huevo_g')::numeric, 0), peso_ave_g = nullif((p->>'peso_ave_g')::numeric, 0), horas_luz = (p->>'horas_luz')::numeric, responsable = public.avi_t_int(p->>'responsable'), observaciones = public.avi_t_int(p->>'observaciones') where id = d.id;
  perform public.avi_ave_int(l, g, f, 'MORTALIDAD', -v_m, public.avi_t_int(p->>'causa'), d.id);
  if v_lb > 0 then perform public.avi_mov_int(p_loc, v_al, f, 'CONSUMO', -v_lb, null, jsonb_build_object('diario', d.id, 'lote', l.id, 'galpon', g)); end if;
  if public.avi_huevos_int(l.id, g) < 0 then raise exception 'Ya se clasificaron más huevos de los que quedarían recogidos: anula antes la clasificación.'; end if;
  return d.id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_ejemplo(p_loc bigint, p_quitar boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org bigint := public.avi_loc_int(p_loc); h date := public.avi_hoy(); d0 date := public.avi_hoy() - 75; t text; n integer := 0; k integer; i integer; g bigint[] := '{}'; l bigint[] := '{}'; m bigint[] := '{}'; al bigint[] := '{}'; fo bigint[] := '{}'; v_id bigint; x record; c record; f date; s integer; v_a integer; v_h integer; v_z numeric; v_p numeric; v_lb numeric; r1 bigint; r2 bigint; v_ln jsonb; v_t integer; v_ac integer; v_col text; v_ingr integer;
  ed integer[] := array[42, 64, 84, 29]; av integer[] := array[2400, 2200, 2000, 1800]; fa numeric[] := array[0.985, 0.955, 0.90, 1.0]; co numeric[] := array[52, 36, 16, 60];
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede usar los datos de ejemplo.'; end if;
  if p_quitar then
    if to_regprocedure('public.avi_ejemplo_naves(bigint,boolean)') is not null then n := public.avi_ejemplo_naves(p_loc, true); end if;
    if to_regclass('public.avi_jornadas') is not null then delete from public.avi_jornadas where localidad_id = p_loc and reparto_id in (select id from public.avi_nomina_repartos where localidad_id = p_loc and es_ejemplo); end if;
    if to_regclass('public.avi_cierres') is not null then delete from public.avi_cierres where localidad_id = p_loc and es_ejemplo; end if;
    if to_regclass('public.avi_planificaciones') is not null then delete from public.avi_planificaciones where localidad_id = p_loc and es_ejemplo; delete from public.avi_planificacion_lineas where localidad_id = p_loc and (galpon_id in (select id from public.avi_galpones where localidad_id = p_loc and es_ejemplo) or insumo_id in (select id from public.avi_insumos where localidad_id = p_loc and es_ejemplo)); end if;
    foreach t in array array['avi_atendidos', 'avi_lecturas', 'avi_equipos', 'avi_huevos', 'avi_aves', 'avi_movs', 'avi_pagos', 'avi_venta_lineas', 'avi_ventas', 'avi_sanidad', 'avi_clasificaciones', 'avi_diario', 'avi_mezclas', 'avi_documentos', 'avi_nomina_repartos', 'avi_nomina_ventas', 'avi_apoyo', 'avi_lotes', 'avi_razas', 'avi_formula_lineas', 'avi_formulas', 'avi_insumos', 'avi_galpones'] loop execute format('delete from public.%I where localidad_id = $1 and es_ejemplo', t) using p_loc; get diagnostics k = row_count; n := n + k; end loop;
    if to_regclass('public.avi_granjas') is not null then delete from public.avi_granjas where localidad_id = p_loc and es_ejemplo; end if;
    return n;
  end if;
  if exists (select 1 from public.avi_lotes where localidad_id = p_loc) then raise exception 'Ya hay parvadas registradas: los datos de ejemplo solo se cargan en una granja vacía.'; end if;
  perform public.avi_catalogos_base(p_loc); perform set_config('avi.ejemplo', 'si', true);
  select id into r1 from public.avi_razas where localidad_id = p_loc and color_huevo = 'MARRÓN' and activo order by id limit 1; select id into r2 from public.avi_razas where localidad_id = p_loc and color_huevo = 'BLANCO' and activo order by id limit 1; r1 := coalesce(r1, r2); r2 := coalesce(r2, r1);
  for i in 1..4 loop insert into public.avi_galpones (organizacion_id, localidad_id, codigo, nombre, area, sistema, area_m2, capacidad) values (v_org, p_loc, 'EJ-' || i, 'EJEMPLO · GALPÓN ' || i, case when i < 3 then 'ÁREA NORTE' else 'ÁREA SUR' end, case when i = 4 then 'PISO' else 'JAULA' end, 420, 2600) returning id into v_id; g := g || v_id; end loop;
  for x in select * from (values ('EJ-MP1', 'EJEMPLO · MAÍZ FINO', 'MATERIA PRIMA', 'LIBRA', 8, 3350, 0.02, 1.62), ('EJ-MP2', 'EJEMPLO · MAÍZ QUEBRADO', 'MATERIA PRIMA', 'LIBRA', 8, 3350, 0.02, 1.58), ('EJ-MP3', 'EJEMPLO · HARINA DE SOYA', 'MATERIA PRIMA', 'LIBRA', 46, 2400, 0.3, 0), ('EJ-MP4', 'EJEMPLO · NÚCLEO DE POSTURA', 'MATERIA PRIMA', 'LIBRA', 0, 0, 20, 0), ('EJ-MP5', 'EJEMPLO · CARBONATO DE CALCIO', 'MATERIA PRIMA', 'LIBRA', 0, 0, 38, 0), ('EJ-MP6', 'EJEMPLO · ACEITE VEGETAL', 'MATERIA PRIMA', 'LIBRA', 0, 8800, 0, 0), ('EJ-ME1', 'EJEMPLO · VACUNA NEWCASTLE', 'MEDICINA', 'DOSIS', 0, 0, 0, 0), ('EJ-EM1', 'EJEMPLO · CARTÓN PARA 30 HUEVOS', 'EMPAQUE', 'UNIDAD', 0, 0, 0, 0)) y(a, b, c, u, pr, en, ca, pv) loop
    insert into public.avi_insumos (organizacion_id, localidad_id, codigo, nombre, tipo, unidad, proteina, energia, calcio, precio_venta, existencia_min) values (v_org, p_loc, x.a, x.b, x.c, x.u, x.pr, x.en, x.ca, x.pv, case when x.c = 'MATERIA PRIMA' then 1500 else 500 end) returning id into v_id; m := m || v_id; end loop;
  fo := fo || public.avi_formula_guardar(p_loc, null, jsonb_build_object('nombre', 'EJEMPLO · POSTURA 1', 'fase_id', (select id from public.avi_fases where localidad_id = p_loc and nombre = 'POSTURA 1' limit 1), 'lineas', jsonb_build_array(jsonb_build_object('insumo_id', m[1], 'porcentaje', 30), jsonb_build_object('insumo_id', m[2], 'porcentaje', 27), jsonb_build_object('insumo_id', m[3], 'porcentaje', 27), jsonb_build_object('insumo_id', m[4], 'porcentaje', 5), jsonb_build_object('insumo_id', m[5], 'porcentaje', 8.5), jsonb_build_object('insumo_id', m[6], 'porcentaje', 2.5))));
  fo := fo || public.avi_formula_guardar(p_loc, null, jsonb_build_object('nombre', 'EJEMPLO · POSTURA 2', 'fase_id', (select id from public.avi_fases where localidad_id = p_loc and nombre = 'POSTURA 2' limit 1), 'lineas', jsonb_build_array(jsonb_build_object('insumo_id', m[1], 'porcentaje', 32), jsonb_build_object('insumo_id', m[2], 'porcentaje', 27.5), jsonb_build_object('insumo_id', m[3], 'porcentaje', 25), jsonb_build_object('insumo_id', m[4], 'porcentaje', 5), jsonb_build_object('insumo_id', m[5], 'porcentaje', 9), jsonb_build_object('insumo_id', m[6], 'porcentaje', 1.5))));
  select array_agg(insumo_id order by id) into al from public.avi_formulas where id = any (fo);
  for i in 1..4 loop l := l || public.avi_lote_guardar(p_loc, null, jsonb_build_object('codigo', 'EJEMPLO-' || i, 'raza_id', case when i = 4 then r2 else r1 end, 'fecha_nacimiento', h - ed[i] * 7, 'fecha_ingreso', d0, 'aves', av[i], 'galpon_id', g[i], 'semana_descarte', 85, 'valor_residual', 12, 'proveedor', 'INCUBADORA DE EJEMPLO', 'total', av[i] * co[i], 'forma', 'CONTADO', 'medio', 'EFECTIVO')); end loop;
  perform public.avi_documento_guardar(p_loc, jsonb_build_object('tipo', 'INVERSIÓN', 'rubro', 'GALPONES Y EQUIPO', 'descripcion', 'JAULAS, COMEDEROS Y VENTILACIÓN', 'fecha', d0, 'forma', 'CONTADO', 'medio', 'EFECTIVO', 'total', 268800, 'iva', 28800, 'vida_meses', 120));
  -- Materia prima cada 25 días y mezcla cada semana.
  for i in 0..2 loop
    perform public.avi_documento_guardar(p_loc, jsonb_build_object('tipo', 'COMPRA', 'rubro', 'MATERIA PRIMA', 'descripcion', 'MATERIA PRIMA PARA ALIMENTO', 'fecha', d0 + i * 25, 'proveedor', case when i = 1 then 'GRANOS DE EJEMPLO DOS' else 'GRANOS DE EJEMPLO UNO' end, 'documento', 'EJ-' || (100 + i), 'forma', case when i = 0 then 'CONTADO' else 'CRÉDITO' end, 'medio', 'EFECTIVO', 'vence', d0 + i * 25 + 30, 'iva', 11400,
      'lineas', jsonb_build_array(jsonb_build_object('insumo_id', m[1], 'cantidad', 19800, 'valor', 19800 * (1.40 + i * 0.03)), jsonb_build_object('insumo_id', m[2], 'cantidad', 17600, 'valor', 17600 * (1.35 + i * 0.03)), jsonb_build_object('insumo_id', m[3], 'cantidad', 16700, 'valor', 16700 * 2.55), jsonb_build_object('insumo_id', m[4], 'cantidad', 3250, 'valor', 3250 * 4.4), jsonb_build_object('insumo_id', m[5], 'cantidad', 5700, 'valor', 5700 * 0.45), jsonb_build_object('insumo_id', m[6], 'cantidad', 1350, 'valor', 1350 * 6.1))));
  end loop;
  perform public.avi_documento_guardar(p_loc, jsonb_build_object('tipo', 'COMPRA', 'rubro', 'MEDICINA Y EMPAQUE', 'descripcion', 'VACUNA Y CARTONES', 'fecha', d0, 'proveedor', 'AGROVETERINARIA DE EJEMPLO', 'forma', 'CONTADO', 'medio', 'EFECTIVO', 'iva', 0, 'lineas', jsonb_build_array(jsonb_build_object('insumo_id', m[7], 'cantidad', 10000, 'valor', 1800), jsonb_build_object('insumo_id', m[8], 'cantidad', 21000, 'valor', 10500))));
  perform public.avi_inventario_ajustar(p_loc, jsonb_build_object('tipo', 'USO', 'insumo_id', m[8], 'cantidad', 17500, 'fecha', h, 'motivo', 'EMPAQUE DEL PERIODO'));
  for i in 0..2 loop for x in select * from (values ('MANO DE OBRA', 'PLANILLA DE LA GRANJA', 13800, 0), ('ENERGÍA Y AGUA', 'ENERGÍA Y AGUA', 3360, 360), ('MANTENIMIENTO', 'REPARACIÓN DE BEBEDEROS', 896, 96)) y(r, q, tt, iv) loop
    perform public.avi_documento_guardar(p_loc, jsonb_build_object('tipo', 'GASTO', 'rubro', x.r, 'descripcion', x.q, 'fecha', least(d0 + 24 + i * 25, h), 'forma', 'CONTADO', 'medio', 'EFECTIVO', 'total', x.tt, 'iva', x.iv)); end loop; end loop;
  for s in 0..75 loop
    f := d0 + s;
    if s % 7 = 0 then perform public.avi_mezclar(p_loc, jsonb_build_object('formula_id', fo[1], 'fecha', f, 'libras', case when s = 0 then 8600 else 7300 end, 'responsable', 'ENCARGADO DE EJEMPLO')); perform public.avi_mezclar(p_loc, jsonb_build_object('formula_id', fo[2], 'fecha', f, 'libras', case when s = 0 then 8200 else 7200 end, 'responsable', 'ENCARGADO DE EJEMPLO')); end if;
    for i in 1..4 loop
      select * into c from public.avi_curva where localidad_id = p_loc and raza_id is null and semana = greatest(1, (f - (h - ed[i] * 7)) / 7 + 1); v_a := public.avi_poblacion_int(l[i], g[i], f);
      v_p := c.postura_pct * fa[i] / 100 + sin(s * 1.7 + i) * 0.008 - case when i = 2 and s > 72 then 0.09 else 0 end; v_h := greatest(0, round(v_a * v_p)); v_lb := round(v_a * c.consumo_g * (1 + sin(s * 0.9 + i)::numeric * 0.015) / 453.592, 1);
      perform public.avi_diario_guardar(p_loc, jsonb_build_object('lote_id', l[i], 'galpon_id', g[i], 'fecha', f, 'huevos', v_h, 'rotos', round(v_h * 0.006), 'mortalidad', case when i = 3 and s % 4 = 0 then 3 when (s + i) % 5 = 0 then 1 else 0 end, 'causa', case when i = 3 and s % 4 = 0 then 'PROLAPSO' end, 'alimento_id', al[case when i in (1, 4) then 1 else 2 end], 'alimento_lb', v_lb, 'agua_l', round(v_lb * 0.4536 * case when i = 2 and s > 72 then 1.5 else 2 end, 0), 'peso_huevo_g', round(c.peso_huevo_g + sin(s + i)::numeric * 0.4, 1), 'horas_luz', 16, 'responsable', 'ENCARGADO DE EJEMPLO'));
      -- Clasificación cada tres días, repartida según el peso promedio.
      if s % 3 = 2 then
        v_t := public.avi_huevos_int(l[i], g[i]); v_ac := round(v_t * 0.015); v_ln := jsonb_build_array(jsonb_build_object('tamano_id', (select id from public.avi_tamanos where localidad_id = p_loc and clase = 'SEGUNDA' order by orden limit 1), 'cantidad', v_ac));
        for x in select id, peso_hasta, row_number() over (order by orden desc) u from public.avi_tamanos where localidad_id = p_loc and clase = 'TAMAÑO' and activo order by orden loop
          v_z := case when x.peso_hasta is null or x.u = 1 then 1 else 1 / (1 + exp(-1.702 * (x.peso_hasta - c.peso_huevo_g) / 4.6)) end; k := least(v_t, round(v_t * 0.015 + v_t * 0.985 * v_z)) - v_ac; if x.u = 1 then k := v_t - v_ac; end if; v_ln := v_ln || jsonb_build_object('tamano_id', x.id, 'cantidad', greatest(k, 0)); v_ac := v_ac + greatest(k, 0); end loop;
        perform public.avi_clasificar(p_loc, jsonb_build_object('lote_id', l[i], 'galpon_id', g[i], 'fecha', f, 'detalle', v_ln, 'responsable', 'ENCARGADO DE EJEMPLO'));
      end if;
    end loop;
    if s % 3 = 2 then
      select jsonb_agg(jsonb_build_object('clase', 'HUEVO', 'tamano_id', q.tamano_id, 'color', q.color, 'presentacion', 'CARTÓN', 'unidades', 30, 'cantidad', q.ct, 'precio', case z.nombre when 'MINI' then 26 when 'PEQUEÑO' then 30 when 'MEDIANO' then 34 when 'GRANDE' then 37 when 'JUMBO' then 40 else 20 end)) into v_ln from (select tamano_id, color, floor(sum(cantidad) * 0.92 / 30) ct from public.avi_huevos where localidad_id = p_loc group by 1, 2) q join public.avi_tamanos z on z.id = q.tamano_id where q.ct > 0;
      if v_ln is not null then v_id := public.avi_venta_guardar(p_loc, jsonb_build_object('fecha', f, 'cliente', (array['DISTRIBUIDORA DE EJEMPLO', 'TIENDA DE EJEMPLO', 'PANADERÍA DE EJEMPLO'])[1 + (s / 3) % 3], 'documento', 'EJ-' || (500 + s), 'forma', case when (s / 3) % 3 = 0 then 'CRÉDITO' else 'CONTADO' end, 'medio', 'EFECTIVO', 'vence', f + 15, 'con_iva', true, 'lineas', v_ln));
        if (s / 3) % 3 = 0 and s < 50 then perform public.avi_pagar('COBRO', v_id, jsonb_build_object('fecha', least(f + 15, h), 'valor', (select total from public.avi_ventas where id = v_id), 'medio', 'EFECTIVO')); end if; end if;
    end if;
  end loop;
  perform public.avi_venta_guardar(p_loc, jsonb_build_object('fecha', h - 6, 'cliente', 'COMPRADOR DE GALLINA DE EJEMPLO', 'forma', 'CONTADO', 'medio', 'EFECTIVO', 'con_iva', true, 'lineas', jsonb_build_array(jsonb_build_object('clase', 'GALLINA', 'lote_id', l[3], 'galpon_id', g[3], 'presentacion', 'UNIDAD', 'cantidad', 260, 'precio', 28), jsonb_build_object('clase', 'GALLINAZA', 'galpon_id', g[3], 'presentacion', 'QUINTAL', 'cantidad', 60, 'precio', 18))));
  perform public.avi_venta_guardar(p_loc, jsonb_build_object('fecha', h - 4, 'cliente', 'VECINO DE EJEMPLO', 'forma', 'CONTADO', 'medio', 'EFECTIVO', 'con_iva', true, 'lineas', jsonb_build_array(jsonb_build_object('clase', 'MATERIA PRIMA', 'insumo_id', m[1], 'presentacion', 'QUINTAL', 'unidades', 100, 'cantidad', 12, 'precio', 178))));
  perform public.avi_sanidad_guardar(p_loc, null, jsonb_build_object('lote_id', l[1], 'galpon_id', g[1], 'tipo', 'VACUNA', 'nombre', 'NEWCASTLE Y BRONQUITIS, REFUERZO', 'via', 'AGUA DE BEBIDA', 'fecha', h - 20, 'insumo_id', m[7], 'cantidad', 2400, 'responsable', 'VETERINARIO DE EJEMPLO'));
  perform public.avi_sanidad_guardar(p_loc, null, jsonb_build_object('lote_id', l[2], 'galpon_id', g[2], 'tipo', 'VISITA', 'nombre', 'REVISIÓN POR BAJA DE POSTURA', 'fecha_plan', h + 1));
  for i in 1..4 loop insert into public.avi_equipos (organizacion_id, localidad_id, galpon_id, codigo, nombre, tipo, ultimo_servicio, dias_servicio) values (v_org, p_loc, g[i], 'EJ-S' || i, 'EJEMPLO · SENSOR DE AMBIENTE ' || i, 'SENSOR', h - 100, case when i = 3 then 90 else 180 end) returning id into v_id;
    insert into public.avi_lecturas (organizacion_id, localidad_id, galpon_id, equipo_id, momento, temperatura, humedad, amoniaco, co2, luz, ventilacion, origen) select v_org, p_loc, g[i], v_id, q, round((22.5 + 3.6 * sin((extract(hour from q) - 3) / 24 * 6.2832) + i * 0.2)::numeric, 1), round((62 - 7 * sin((extract(hour from q) - 3) / 24 * 6.2832))::numeric, 1), round((case when i = 3 then 19 else 9 end + 4 * abs(sin(extract(epoch from q) / 50000)))::numeric, 1), 1400 + i * 90, 25, 'ENCENDIDA', 'SENSOR' from generate_series(now() - interval '7 days', now() - interval '5 minutes', interval '3 hours') q; end loop;
  if to_regprocedure('public.avi_ejemplo_naves(bigint,boolean)') is not null then perform public.avi_ejemplo_naves(p_loc, false); end if;
  perform set_config('avi.ejemplo', '', true); return (select count(*) from public.avi_diario where localidad_id = p_loc and es_ejemplo);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_ejemplo_calidad(p_loc bigint, p_quitar boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare h date := public.avi_hoy(); x record; v jsonb; r jsonb; q jsonb; n integer := 0; k integer; t text; v_id bigint; v_f date; v_bad boolean; i integer := 0;
begin
  perform public.avi_loc_int(p_loc); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede usar los datos de ejemplo.'; end if;
  if p_quitar then
    if exists (select 1 from public.avi_calidad_archivos where localidad_id = p_loc and es_ejemplo and not retirado) then raise exception 'Retira primero las copias que adjuntaste a los documentos de calidad de ejemplo.'; end if;
    foreach t in array array['avi_calidad_archivos', 'avi_calidad_documentos', 'avi_despacho_lineas', 'avi_despachos'] loop execute format('delete from public.%I where localidad_id = $1 and es_ejemplo', t) using p_loc; get diagnostics k = row_count; n := n + k; end loop; return n;
  end if;
  perform public.avi_calidad_formatos_int(p_loc); perform set_config('avi.ejemplo', 'si', true);
  for x in select v.id, v.fecha, v.cliente, row_number() over (order by v.fecha desc, v.id desc) o from public.avi_ventas v where v.localidad_id = p_loc and v.es_ejemplo and v.estado = 'VIGENTE' and exists (select 1 from public.avi_venta_lineas y where y.venta_id = v.id and y.clase = 'HUEVO') order by v.fecha desc, v.id desc limit 6 loop
    v_id := public.avi_despacho_guardar(p_loc, null, jsonb_build_object('fecha', least(x.fecha + 1, h), 'venta_id', x.id, 'destino', 'MERCADO LOCAL', 'direccion', 'DIRECCIÓN DE EJEMPLO', 'transporte', 'TRANSPORTE DE EJEMPLO', 'piloto', 'PILOTO DE EJEMPLO', 'placa', 'C-000EJE', 'marchamo', 'EJ-' || x.o, 'temperatura', 21)); n := n + 1;
    if x.o > 1 then perform public.avi_despacho_requisitos(v_id, (select jsonb_agg(jsonb_build_object('ok', true, 'n', 'EJ-' || x.o)) from generate_series(1, (select jsonb_array_length(requisitos) from public.avi_despachos where id = v_id)))); perform public.avi_despacho_estado(v_id, 'DESPACHAR'); end if;
    if x.o > 2 then perform public.avi_despacho_estado(v_id, 'ENTREGAR', jsonb_build_object('fecha', least(x.fecha + 2, h), 'recibido_por', 'RECEPTOR DE EJEMPLO')); end if;
  end loop;
  for x in select f.id formato, f.ambito, f.frecuencia_dias, f.codigo, o.lote, o.nave, o.desp, o.f0 from public.avi_calidad_formatos f join lateral (select l.id lote, null::bigint nave, null::bigint desp, l.fecha_ingreso f0 from public.avi_lotes l where f.ambito = 'PARVADA' and l.localidad_id = p_loc and l.es_ejemplo
      union all select null, g.id, null, h from public.avi_galpones g where f.ambito = 'NAVE' and g.localidad_id = p_loc and g.es_ejemplo and exists (select 1 from public.avi_aves a where a.galpon_id = g.id) union all select null, null, d.id, d.fecha from public.avi_despachos d where f.ambito = 'DESPACHO' and d.localidad_id = p_loc and d.es_ejemplo and d.estado <> 'PREPARACIÓN' union all select null, null, null, h where f.ambito = 'EMPRESA') o on true
    where f.localidad_id = p_loc and f.activo and f.obligatorio order by f.codigo, 5, 6, 7 loop
    i := i + 1; continue when i % 6 = 0; v_f := case when x.ambito = 'DESPACHO' or x.codigo = 201 then x.f0 when i % 11 = 0 and x.frecuencia_dias > 0 then h - x.frecuencia_dias - 4 else h - (i % 5) end; v_bad := i % 9 = 4;
    v := public.avi_calidad_prellenar(x.formato, jsonb_build_object('lote_id', x.lote, 'galpon_id', x.nave, 'despacho_id', x.desp, 'fecha', v_f)); r := v->'respuestas';
    for q in select * from jsonb_array_elements(v->'puntos') loop
      continue when r ? (q->>'c') or not coalesce((q->>'o')::boolean, false);
      r := r || jsonb_build_object(q->>'c', case q->>'tp' when 'S' then to_jsonb(case when v_bad then 'NO' else 'SÍ' end::text) when 'F' then to_jsonb(v_f::text) when 'L' then q->'op'->0 when 'T' then to_jsonb('DATO DE EJEMPLO'::text) else to_jsonb(case when q ? 'mn' and q ? 'mx' then round(((q->>'mn')::numeric + (q->>'mx')::numeric) / 2, 2) when q ? 'mn' then (q->>'mn')::numeric else 0 end) end); if q->>'tp' = 'S' then v_bad := false; end if;
    end loop;
    v_id := public.avi_calidad_guardar(p_loc, jsonb_build_object('formato_id', x.formato, 'lote_id', x.lote, 'galpon_id', x.nave, 'despacho_id', x.desp, 'fecha', v_f, 'respuestas', r, 'responsable', case when i % 2 = 0 then 'OPERARIO UNO' else 'OPERARIO DOS' end, 'revisado', 'ENCARGADO DE EJEMPLO', 'accion', 'SE CORRIGIÓ EN EL GALPÓN Y SE REVISA DE NUEVO', 'accion_limite', v_f + 5, 'emitir', true)); n := n + 1;
    if i % 2 = 0 and (select resultado from public.avi_calidad_documentos where id = v_id) = 'NO CUMPLE' then perform public.avi_calidad_estado(v_id, 'CERRAR', jsonb_build_object('fecha', h, 'resultado', 'SEGUNDA REVISIÓN SIN FALLAS')); end if;
  end loop;
  return n;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_ejemplo_naves(p_loc bigint, p_quitar boolean)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org bigint := public.avi_loc_int(p_loc); h date := public.avi_hoy(); t text; n integer := 0; k integer; g bigint[]; v_gr bigint; x record; v_c bigint; r record; i integer;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede usar los datos de ejemplo.'; end if;
  if p_quitar then
    if to_regprocedure('public.avi_ejemplo_calidad(bigint,boolean)') is not null then n := public.avi_ejemplo_calidad(p_loc, true); end if;
    if exists (select 1 from public.avi_fotos where localidad_id = p_loc and es_ejemplo) then raise exception 'Quita primero las fotografías que agregaste a los datos de ejemplo.'; end if;
    foreach t in array array['avi_jornadas', 'avi_muestras', 'avi_casos', 'avi_registros'] loop execute format('delete from public.%I where localidad_id = $1 and es_ejemplo', t) using p_loc; get diagnostics k = row_count; n := n + k; end loop; return n;
  end if;
  perform public.avi_naves_base(p_loc); perform set_config('avi.ejemplo', 'si', true);
  insert into public.avi_granjas (organizacion_id, localidad_id, codigo, nombre, municipio, responsable) values (v_org, p_loc, 'EJ-G', 'EJEMPLO · GRANJA LAS POSTURAS', 'MUNICIPIO DE EJEMPLO', 'ENCARGADO DE EJEMPLO') on conflict (localidad_id, codigo) do update set nombre = excluded.nombre returning id into v_gr;
  update public.avi_galpones set granja_id = v_gr, largo_m = 42, ancho_m = 10, alto_m = 3.5, ventilacion = case when codigo = 'EJ-1' then 'TÚNEL' else 'EXTRACTORES' end, responsable = 'ENCARGADO DE EJEMPLO' where localidad_id = p_loc and es_ejemplo;
  insert into public.avi_galpones (organizacion_id, localidad_id, codigo, nombre, area, sistema, area_m2, capacidad, granja_id, largo_m, ancho_m, alto_m, ventilacion, responsable) values (v_org, p_loc, 'EJ-5', 'EJEMPLO · GALPÓN 5', 'ÁREA SUR', 'JAULA', 420, 2600, v_gr, 42, 10, 3.5, 'EXTRACTORES', 'ENCARGADO DE EJEMPLO') on conflict (localidad_id, codigo) do nothing;
  select array_agg(id order by codigo) into g from public.avi_galpones where localidad_id = p_loc and es_ejemplo;
  -- Registros de cada proceso según cada cuánto toca; algunos no conformes con su acción.
  for r in select * from public.avi_procesos where localidad_id = p_loc and activo and cada_dias is not null loop
    for i in 0..least(9, 60 / r.cada_dias) loop
      for x in select q from unnest(case when r.por_nave then g[1:4] else array[null::bigint] end) q loop
        k := (r.numero * 7 + i * 3 + coalesce(x.q, 0)) % 23;
        perform public.avi_registro_guardar(p_loc, null, jsonb_build_object('proceso_id', r.id, 'galpon_id', x.q, 'fecha', h - i * r.cada_dias - (case when r.numero % 9 = 5 then r.cada_dias + 3 else 0 end), 'responsable', case when k % 2 = 0 then 'OPERARIO UNO' else 'OPERARIO DOS' end, 'supervisado_por', 'ENCARGADO DE EJEMPLO', 'entidad', case when r.ambito = 'EXTERNO' then 'EMPRESA DE EJEMPLO' end,
          'puntos', (select jsonb_agg(jsonb_build_object('t', trim(p.a), 'ok', not (k = 5 and p.o = 1)) order by p.o) from regexp_split_to_table(r.puntos, ';') with ordinality p(a, o)), 'accion', case when k = 5 then 'SE CORRIGIÓ Y SE VOLVIÓ A REVISAR' end, 'corregido_en', case when k = 5 and i > 0 then h - i * r.cada_dias end)); n := n + 1;
      end loop;
    end loop;
  end loop;
  insert into public.avi_casos (organizacion_id, localidad_id, galpon_id, lote_id, enfermedad_id, fecha, severidad, diagnostico, aves_afectadas, signos, manejo, atendido_por)
  select v_org, p_loc, g[3], (select lote_id from public.avi_aves where galpon_id = g[3] limit 1), (select id from public.avi_enfermedades where localidad_id = p_loc and nombre = 'MICOPLASMOSIS'), h - 12, 'MODERADA', 'SOSPECHA', 140, 'RONQUIDO EN LAS NOCHES Y POSTURA POR DEBAJO DE LA CURVA', 'SE MEJORÓ LA VENTILACIÓN Y SE TOMÓ MUESTRA DE SANGRE', 'VETERINARIO DE EJEMPLO' returning id into v_c;
  perform public.avi_muestra_guardar(p_loc, null, jsonb_build_object('caso_id', v_c, 'tipo', 'SANGRE', 'analisis', 'SEROLOGÍA DE MICOPLASMA', 'laboratorio', 'LABORATORIO DE EJEMPLO', 'fecha', h - 11, 'valor', 650));
  insert into public.avi_casos (organizacion_id, localidad_id, galpon_id, lote_id, enfermedad_id, fecha, severidad, diagnostico, aves_afectadas, signos, manejo, atendido_por, situacion, fecha_cierre, cierre)
  select v_org, p_loc, g[2], (select lote_id from public.avi_aves where galpon_id = g[2] limit 1), (select id from public.avi_enfermedades where localidad_id = p_loc and nombre = 'ÁCARO ROJO'), h - 48, 'LEVE', 'CONFIRMADO', 300, 'AVES INQUIETAS Y MANCHAS EN EL HUEVO', 'LIMPIEZA DE JAULAS Y PRODUCTO AUTORIZADO', 'VETERINARIO DE EJEMPLO', 'CERRADO', h - 30, 'SIN ÁCAROS EN DOS REVISIONES SEGUIDAS';
  perform public.avi_muestra_guardar(p_loc, null, jsonb_build_object('tipo', 'AGUA', 'analisis', 'COLIFORMES Y DUREZA', 'laboratorio', 'LABORATORIO DE EJEMPLO', 'fecha', h - 40, 'fecha_resultado', h - 34, 'resultado', 'SIN COLIFORMES FECALES', 'conforme', 'SI', 'valor', 480));
  perform public.avi_muestra_guardar(p_loc, null, jsonb_build_object('galpon_id', g[1], 'tipo', 'HISOPADO', 'analisis', 'SALMONELA', 'laboratorio', 'LABORATORIO DE EJEMPLO', 'fecha', h - 25, 'fecha_resultado', h - 19, 'resultado', 'NEGATIVO', 'conforme', 'SI', 'valor', 520));
  if to_regprocedure('public.avi_ejemplo_calidad(bigint,boolean)') is not null then n := n + public.avi_ejemplo_calidad(p_loc, false); end if;
  return n + 6;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_jornada_guardar(p_loc bigint, p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org bigint := public.avi_loc_int(p_loc); e public.nom_empleados; j public.avi_jornadas; f date := (p->>'fecha')::date; v_id bigint := nullif(p->>'id', '')::bigint; v_h numeric := round((p->>'horas')::numeric, 2); v_a text := public.avi_t_int(p->>'actividad'); g bigint := nullif(p->>'galpon_id', '')::bigint; q bigint := nullif(p->>'proceso_id', '')::bigint; v_s numeric;
begin
  if f is null or f > public.avi_hoy() then raise exception 'Escribe una fecha que no sea posterior a hoy.'; end if;
  if v_id is not null then select * into j from public.avi_jornadas where id = v_id and localidad_id = p_loc for update; if j.id is null then raise exception 'La tarea no existe.'; end if; if j.reparto_id is not null then raise exception 'La tarea ya está en una nómina cargada a los galpones: anula esa carga para corregirla.'; end if; end if;
  select * into e from public.nom_empleados where id = (p->>'empleado_id')::bigint and localidad_id = p_loc for update; if e.id is null then raise exception 'Elige el empleado.'; end if;
  if e.area <> 'PRODUCCIÓN AVÍCOLA' then raise exception 'Las horas en galpones son del personal de producción avícola: % está en otra área de la nómina.', trim(e.nombres || ' ' || coalesce(e.apellidos, '')); end if;
  if f < e.fecha_ingreso or (e.fecha_baja is not null and f > e.fecha_baja) then raise exception 'El empleado no estaba activo en esa fecha.'; end if;
  if exists (select 1 from public.avi_nomina_repartos r join public.nom_planillas n on n.id = r.planilla_id join public.nom_planilla_lineas l on l.planilla_id = n.id and l.empleado_id = e.id where r.localidad_id = p_loc and r.estado = 'VIGENTE' and n.anio = extract(year from f) and n.mes = extract(month from f) and (coalesce(n.quincena, 0) = 0 or n.quincena = case when extract(day from f) <= 15 then 1 else 2 end)) then raise exception 'La nómina de esa fecha ya se cargó a los galpones: anula la carga para agregar horas.'; end if;
  if coalesce(v_h, 0) <= 0 or v_h > 16 then raise exception 'Escribe las horas: de 0.5 a 16.'; end if;
  if v_a is null and q is not null then select nombre into v_a from public.avi_procesos where id = q and localidad_id = p_loc; end if; if v_a is null then raise exception 'Escribe la actividad.'; end if;
  select coalesce(sum(horas), 0) into v_s from public.avi_jornadas where empleado_id = e.id and fecha = f and id is distinct from v_id; if v_s + v_h > 16 then raise exception 'El empleado ya tiene % horas ese día: no pueden pasar de 16.', trim_scale(v_s); end if;
  if v_id is null then insert into public.avi_jornadas (organizacion_id, localidad_id, empleado_id, galpon_id, proceso_id, fecha, actividad, horas, observaciones) values (v_org, p_loc, e.id, g, q, f, v_a, v_h, public.avi_t_int(p->>'observaciones')) returning id into v_id;
  else update public.avi_jornadas set empleado_id = e.id, galpon_id = g, proceso_id = q, fecha = f, actividad = v_a, horas = v_h, observaciones = public.avi_t_int(p->>'observaciones') where id = v_id; end if;
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_jornada_quitar(p_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare j public.avi_jornadas;
begin
  select * into j from public.avi_jornadas where id = p_id for update; perform public.avi_exige(j.organizacion_id); if j.reparto_id is not null then raise exception 'La tarea ya está en una nómina cargada a los galpones: anula esa carga para quitarla.'; end if; delete from public.avi_jornadas where id = j.id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_lote_guardar(p_loc bigint, p_id bigint, p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org bigint := public.avi_loc_int(p_loc); l public.avi_lotes; f date := (p->>'fecha_ingreso')::date; n date := (p->>'fecha_nacimiento')::date; v_aves integer := (p->>'aves')::integer; v_g bigint := (p->>'galpon_id')::bigint; v_id bigint; v_cod text := public.avi_t_int(p->>'codigo'); k integer; pr public.avi_parametros;
begin
  select * into pr from public.avi_parametros where localidad_id = p_loc;
  if pr.id is null then raise exception 'Primero carga los catálogos base.'; end if;
  if n is null or f is null or n > f then raise exception 'Revisa la fecha de nacimiento y la de ingreso.'; end if;
  if p_id is not null then
    l := public.avi_lote_int(p_loc, p_id);
    update public.avi_lotes set codigo = coalesce(v_cod, codigo), raza_id = (p->>'raza_id')::bigint, fecha_nacimiento = least(n, l.fecha_ingreso), semana_descarte = coalesce((p->>'semana_descarte')::integer, semana_descarte), valor_residual = coalesce((p->>'valor_residual')::numeric, valor_residual), proveedor = public.avi_t_int(p->>'proveedor'), observaciones = public.avi_t_int(p->>'observaciones') where id = l.id;
    return l.id;
  end if;
  if not public.avi_ej_int() and exists (select 1 from public.avi_lotes where localidad_id = p_loc and es_ejemplo) then raise exception 'Quita primero los datos de ejemplo para registrar tus parvadas.'; end if;
  f := public.avi_fecha_int(p_loc, f); if coalesce(v_aves, 0) <= 0 then raise exception 'Escribe cuántas aves ingresan.'; end if; if v_g is null then raise exception 'Elige el galpón.'; end if;
  perform pg_advisory_xact_lock(4906, p_loc::integer);
  if v_cod is null then select count(*) + 1 into k from public.avi_lotes where localidad_id = p_loc; loop v_cod := 'P' || to_char(f, 'YY') || '-' || lpad(k::text, 2, '0'); exit when not exists (select 1 from public.avi_lotes where localidad_id = p_loc and codigo = v_cod); k := k + 1; end loop; end if;
  insert into public.avi_lotes (organizacion_id, localidad_id, codigo, raza_id, fecha_nacimiento, fecha_ingreso, aves_iniciales, semana_descarte, valor_residual, proveedor, observaciones)
  values (v_org, p_loc, v_cod, (p->>'raza_id')::bigint, n, f, v_aves, coalesce((p->>'semana_descarte')::integer, pr.semana_descarte), coalesce((p->>'valor_residual')::numeric, pr.valor_residual), public.avi_t_int(p->>'proveedor'), public.avi_t_int(p->>'observaciones')) returning * into l;
  perform public.avi_ave_int(l, v_g, f, 'INGRESO', v_aves, null);
  if coalesce((p->>'total')::numeric, 0) > 0 then perform public.avi_documento_guardar(p_loc, p || jsonb_build_object('tipo', 'AVES', 'rubro', 'AVES', 'descripcion', v_aves || ' AVES · PARVADA ' || v_cod, 'fecha', f, 'lote_id', l.id)); end if;
  -- Calendario sanitario desde la edad de ingreso.
  insert into public.avi_sanidad (organizacion_id, localidad_id, lote_id, plan_id, tipo, nombre, via, fecha_plan) select v_org, p_loc, l.id, q.id, q.tipo, q.nombre, q.via, n + (q.semana - 1) * 7 from public.avi_plan q where q.localidad_id = p_loc and q.activo and n + (q.semana - 1) * 7 >= f;
  return l.id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_naves_base(p_loc bigint)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org bigint := public.avi_loc_int(p_loc); n integer := 0; k integer;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cargar los catálogos.'; end if;
  insert into public.avi_procesos (organizacion_id, localidad_id, numero, nombre, grupo, ambito, por_nave, cada_dias, puntos, referencia)
  select v_org, p_loc, x.* from (values
    (1, 'REVISIÓN DIARIA DEL GALPÓN', 'OPERACIÓN', 'INTERNO', true, 1, 'Aves tranquilas y repartidas; Agua corriendo en todos los bebederos; Alimento en todos los comederos; Ventilación y cortinas en su punto; Aves muertas retiradas', null::text),
    (2, 'RECOLECCIÓN DE HUEVO', 'OPERACIÓN', 'INTERNO', true, 1, 'Nidos y bandas limpios; Al menos dos recolecciones; Huevo sucio y fisurado aparte; Cartones limpios', null),
    (3, 'CONTROL DE PESO DE AVES', 'OPERACIÓN', 'INTERNO', true, 28, 'Se pesó al menos el 1 % de las aves; Peso promedio dentro de la guía; Uniformidad mayor al 80 %', null),
    (4, 'PROGRAMA DE LUZ', 'OPERACIÓN', 'INTERNO', true, 30, 'Horas de luz según la edad; Focos quemados cambiados; Reloj a la hora correcta', null),
    (5, 'LIMPIEZA DE BEBEDEROS Y TUBERÍA', 'LIMPIEZA', 'INTERNO', true, 7, 'Tubería purgada; Niples o copas sin fuga; Tanque lavado', null),
    (6, 'LIMPIEZA DE COMEDEROS Y PASILLOS', 'LIMPIEZA', 'INTERNO', true, 7, 'Sin alimento viejo ni mohoso; Pasillos barridos; Telarañas y polvo retirados', null),
    (7, 'RETIRO DE GALLINAZA', 'LIMPIEZA', 'INTERNO', true, 30, 'Gallinaza retirada y cubierta; Sin humedad ni larvas; Transporte cubierto', null),
    (8, 'LAVADO Y DESINFECCIÓN ENTRE PARVADAS', 'LIMPIEZA', 'INTERNO', true, null, 'Aves, alimento y gallinaza fuera del galpón; Lavado con detergente a presión; Desinfectante aplicado y ventilado; Equipo revisado; Descanso sanitario cumplido', null),
    (9, 'CAMBIO DE PEDILUVIO Y RODALUVIO', 'BIOSEGURIDAD', 'INTERNO', false, 2, 'Solución nueva; Dosis medida; Señalizado', null),
    (10, 'CONTROL DE VISITAS Y VEHÍCULOS', 'BIOSEGURIDAD', 'INTERNO', false, 1, 'Visita anotada; 48 horas sin contacto con otras aves; Ropa y botas de la granja; Vehículo desinfectado', null),
    (11, 'CONTROL DE ROEDORES', 'BIOSEGURIDAD', 'INTERNO', false, 15, 'Estaciones revisadas; Cebos repuestos; Sin rastros en bodegas', null),
    (12, 'CONTROL DE MOSCAS Y ÁCAROS', 'BIOSEGURIDAD', 'INTERNO', true, 15, 'Conteo de moscas anotado; Jaulas sin ácaros; Producto aplicado según etiqueta', null),
    (13, 'DISPOSICIÓN DE AVES MUERTAS', 'BIOSEGURIDAD', 'INTERNO', false, 1, 'Retiradas el mismo día; Fosa o composta cerrada; Recipientes desinfectados', null),
    (14, 'REVISIÓN DE MALLAS CONTRA AVES SILVESTRES', 'BIOSEGURIDAD', 'INTERNO', true, 30, 'Sin agujeros; Puertas cierran; Sin nidos en el techo', null),
    (15, 'CLORO Y PH DEL AGUA', 'CALIDAD E INOCUIDAD', 'INTERNO', false, 1, 'Cloro libre dentro del rango; pH dentro del rango; Tanque tapado', 'Rangos según tu laboratorio o veterinario'),
    (16, 'TEMPERATURA DE LA BODEGA DE HUEVO', 'CALIDAD E INOCUIDAD', 'INTERNO', false, 1, 'Temperatura dentro del rango; Huevo sobre tarimas; Primero en entrar, primero en salir', null),
    (17, 'REVISIÓN DEL ALIMENTO RECIBIDO O MEZCLADO', 'CALIDAD E INOCUIDAD', 'INTERNO', false, 7, 'Sin moho ni mal olor; Humedad aceptable; Muestra guardada; Sacos sobre tarimas', null),
    (18, 'RETIRO DE MEDICAMENTOS CUMPLIDO', 'CALIDAD E INOCUIDAD', 'INTERNO', true, null, 'Días de retiro cumplidos; Huevo del galpón separado; Autorizado por el veterinario', null),
    (19, 'HIGIENE Y EQUIPO DEL PERSONAL', 'CALIDAD E INOCUIDAD', 'INTERNO', false, 1, 'Manos lavadas; Uniforme y botas limpios; Personal sin síntomas de enfermedad; Equipo de protección completo', 'Seguridad ocupacional: Acuerdo Gubernativo 229-2014'),
    (20, 'MANTENIMIENTO DE VENTILADORES Y EXTRACTORES', 'MANTENIMIENTO', 'INTERNO', true, 60, 'Aspas limpias; Fajas tensas; Sin ruido ni vibración', null),
    (21, 'PRUEBA DE PLANTA ELÉCTRICA Y ALARMAS', 'MANTENIMIENTO', 'INTERNO', false, 15, 'Arranca sola; Combustible suficiente; Alarma suena y avisa', null),
    (22, 'CALIBRACIÓN DE BÁSCULAS Y SENSORES', 'MANTENIMIENTO', 'EXTERNO', false, 180, 'Certificado recibido; Diferencia dentro de lo permitido', null),
    (23, 'VISITA DEL MÉDICO VETERINARIO', 'CALIDAD E INOCUIDAD', 'EXTERNO', true, 90, 'Informe recibido; Recomendaciones aplicadas', null),
    (24, 'ANÁLISIS DE AGUA EN LABORATORIO', 'CALIDAD E INOCUIDAD', 'EXTERNO', false, 180, 'Informe recibido; Sin coliformes fecales', null),
    (25, 'MONITOREO DE SALMONELA', 'CALIDAD E INOCUIDAD', 'EXTERNO', true, 90, 'Muestra enviada; Resultado negativo', null),
    (26, 'INSPECCIÓN SANITARIA OFICIAL', 'BIOSEGURIDAD', 'EXTERNO', false, 365, 'Documentos al día; Observaciones atendidas', 'Ley de Sanidad Vegetal y Animal, Decreto 36-98'),
    (27, 'FUMIGACIÓN CONTRATADA', 'BIOSEGURIDAD', 'EXTERNO', false, 90, 'Producto autorizado; Constancia recibida; Aves y huevo protegidos', null)) x(a, b, c, d, e, f, g, h)
  where not exists (select 1 from public.avi_procesos where localidad_id = p_loc); get diagnostics k = row_count; n := n + k;
  insert into public.avi_enfermedades (organizacion_id, localidad_id, nombre, clase, signos, prevencion, manejo, notificable)
  select v_org, p_loc, x.* from (values
    ('ENFERMEDAD DE NEWCASTLE', 'VIRAL', 'Tos y estornudo, diarrea verde, cuello torcido, caída fuerte de la postura y huevo deforme o sin cáscara.', 'Vacunar según el plan, controlar visitas y evitar el contacto con aves silvestres.', 'Aislar el galpón, detener movimientos y llamar de inmediato al veterinario.', true),
    ('INFLUENZA AVIAR', 'VIRAL', 'Muertes repentinas, cresta y patas moradas, cara hinchada y caída brusca de postura y consumo.', 'Mallas en buen estado, control estricto de visitas y vehículos, agua tratada.', 'No mover aves ni huevo y avisar de inmediato a la autoridad de sanidad animal.', true),
    ('BRONQUITIS INFECCIOSA', 'VIRAL', 'Ronquido, estornudo, huevo arrugado, pálido o de clara aguada.', 'Vacunar según el plan y mantener buena ventilación.', 'Mejorar temperatura y ventilación y vigilar infecciones bacterianas.', false),
    ('LARINGOTRAQUEÍTIS INFECCIOSA', 'VIRAL', 'Dificultad para respirar con el cuello estirado, sangre en el pico y muertes por asfixia.', 'No mezclar edades ni introducir aves de origen desconocido.', 'Aislar el galpón y seguir la indicación del veterinario sobre vacunación.', true),
    ('ENFERMEDAD DE GUMBORO', 'VIRAL', 'Aves jóvenes decaídas, temblor, diarrea blanca y plumas erizadas.', 'Vacunar a tiempo y desinfectar bien entre parvadas.', 'Dar soporte con agua y vitaminas; el daño a las defensas es permanente.', false),
    ('ENFERMEDAD DE MAREK', 'VIRAL', 'Parálisis de una pata o ala, pérdida de peso y tumores internos.', 'Vacunar en la incubadora y criar lejos de aves adultas.', 'No tiene tratamiento: retirar las aves afectadas.', false),
    ('VIRUELA AVIAR', 'VIRAL', 'Costras en cresta y párpados; en la forma húmeda, placas en la boca.', 'Vacunar por punción y controlar mosquitos.', 'Retirar las aves graves y evitar infecciones en las costras.', false),
    ('SÍNDROME DE BAJA POSTURA', 'VIRAL', 'Huevo sin color, cáscara blanda o sin cáscara, en aves que parecen sanas.', 'Vacunar antes del inicio de postura.', 'Confirmar en laboratorio y separar el huevo sin cáscara.', false),
    ('CORIZA INFECCIOSA', 'BACTERIANA', 'Cara hinchada, secreción de mal olor en la nariz y ojos llorosos.', 'No mezclar edades; vacunar donde la enfermedad es frecuente.', 'Tratamiento recetado por el veterinario y respeto de los días de retiro.', false),
    ('MICOPLASMOSIS', 'BACTERIANA', 'Ronquido persistente, espuma en los ojos y postura por debajo de la curva.', 'Comprar aves de origen libre y reducir el amoníaco y el polvo.', 'Tratamiento recetado por el veterinario; corregir la ventilación.', false),
    ('SALMONELOSIS', 'BACTERIANA', 'Puede no dar signos; diarrea, decaimiento y mortalidad en aves jóvenes.', 'Control de roedores, alimento y agua limpios, monitoreo periódico.', 'Separar el huevo del galpón y seguir la indicación oficial: es un riesgo para las personas.', true),
    ('COLIBACILOSIS', 'BACTERIANA', 'Decaimiento, abdomen inflamado y muertes sostenidas al inicio de la postura.', 'Agua clorada, tubería limpia y menos amoníaco.', 'Corregir agua y ventilación; tratamiento con receta.', false),
    ('CÓLERA AVIAR', 'BACTERIANA', 'Muertes repentinas, barbillas hinchadas y diarrea amarilla.', 'Control de roedores y retiro diario de aves muertas.', 'Tratamiento con receta y desinfección profunda.', false),
    ('COCCIDIOSIS', 'PARASITARIA', 'Diarrea con sangre, palidez y bajo crecimiento en aves de piso.', 'Cama seca y programa de prevención en la recría.', 'Tratamiento con receta y cambio de la cama húmeda.', false),
    ('LOMBRICES INTESTINALES', 'PARASITARIA', 'Aves flacas, yema pálida, postura baja y lombrices en las heces.', 'Desparasitar según el análisis de heces y mantener la cama seca.', 'Desparasitar con receta y respetar el retiro.', false),
    ('ÁCARO ROJO', 'PARASITARIA', 'Aves inquietas de noche, palidez y manchas de sangre en el huevo.', 'Revisar uniones de jaulas y nidos cada 15 días.', 'Limpieza y producto autorizado en el galpón; repetir a la semana.', false),
    ('ASPERGILOSIS', 'HONGOS', 'Respiración agitada sin ruido y muertes en aves jóvenes.', 'No usar cama ni alimento con moho.', 'Cambiar la cama y retirar el alimento dañado.', false),
    ('HÍGADO GRASO', 'NUTRICIONAL', 'Muerte repentina de aves pesadas con cresta pálida.', 'Ajustar la energía del alimento y vigilar el peso.', 'Revisar la fórmula con el nutricionista.', false),
    ('FATIGA DE JAULA', 'NUTRICIONAL', 'Aves echadas que no se levantan y huesos frágiles; cáscara delgada.', 'Calcio y fósforo suficientes desde la prepostura.', 'Dar calcio en partícula gruesa y revisar la fórmula.', false),
    ('GOLPE DE CALOR', 'AMBIENTAL O MANEJO', 'Jadeo, alas separadas, menor consumo, cáscara delgada y muertes por la tarde.', 'Ventilación, sombra, agua fresca y alimento en horas frescas.', 'Enfriar el galpón de inmediato y dar electrolitos.', false),
    ('PICAJE Y PROLAPSO', 'AMBIENTAL O MANEJO', 'Heridas en cola y cloaca, plumas arrancadas.', 'Densidad correcta, luz moderada y peso uniforme al iniciar la postura.', 'Separar las aves heridas y bajar la intensidad de la luz.', false)) x
  where not exists (select 1 from public.avi_enfermedades where localidad_id = p_loc); get diagnostics k = row_count; return n + k;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_nomina_cargar(p_planilla bigint, p_fecha date DEFAULT NULL::date)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n public.nom_planillas; v_ini date; v_fin date; f date; v_r bigint; v_tot numeric; v_hor numeric; x record; v_t text; v_ac numeric := 0; k integer := 0; v_n integer; v_v numeric; v_ej boolean;
begin
  select * into n from public.nom_planillas where id = p_planilla for update; if n.id is null then raise exception 'La planilla no existe.'; end if;
  perform public.avi_exige(n.organizacion_id); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cargar la nómina a los galpones.'; end if;
  if n.tipo <> 'ORDINARIA' then raise exception 'Solo se carga la nómina ordinaria.'; end if; if n.estado not in ('APROBADA', 'PAGADA') then raise exception 'Aprueba la nómina antes de cargarla a los galpones.'; end if;
  if exists (select 1 from public.avi_nomina_repartos where planilla_id = n.id and estado = 'VIGENTE') then raise exception 'Esta nómina ya está cargada a los galpones.'; end if;
  if not exists (select 1 from public.nom_planilla_lineas where planilla_id = n.id and area = 'PRODUCCIÓN AVÍCOLA') then raise exception 'La nómina no tiene personal de producción avícola.'; end if;
  v_ini := make_date(n.anio, n.mes, case when n.quincena = 2 then 16 else 1 end); v_fin := case when n.quincena = 1 then make_date(n.anio, n.mes, 15) else (make_date(n.anio, n.mes, 1) + interval '1 month - 1 day')::date end;
  f := public.avi_fecha_int(n.localidad_id, coalesce(p_fecha, least(v_fin, public.avi_hoy()))); if f < v_ini then raise exception 'La fecha no puede ser anterior al período de la nómina.'; end if;
  select exists (select 1 from public.avi_lotes where localidad_id = n.localidad_id and es_ejemplo) into v_ej; if v_ej and not public.avi_ej_int() then raise exception 'Quita primero los datos de ejemplo de la granja.'; end if;
  create temp table if not exists avi_nr (galpon_id bigint, horas numeric, valor numeric) on commit drop; delete from avi_nr where true;
  with emp as (
    select l.empleado_id, l.total_ingresos + l.igss_patronal + case when n.quincena > 0 and e.frecuencia_pago = 'QUINCENAL' then coalesce((select sum(round((l.salario + l.monto_horas_extra) * y.p / 100, 2)) from public.nom_parametros q cross join lateral (values (q.prov_pct_indemnizacion), (q.prov_pct_aguinaldo), (q.prov_pct_bono14), (q.prov_pct_vacaciones)) y(p) where q.localidad_id = n.localidad_id), 0) else 0 end costo
    from public.nom_planilla_lineas l join public.nom_empleados e on e.id = l.empleado_id where l.planilla_id = n.id and l.area = 'PRODUCCIÓN AVÍCOLA'
  ), jor as (
    select j.empleado_id, j.galpon_id, sum(j.horas) h from public.avi_jornadas j where j.localidad_id = n.localidad_id and j.fecha between v_ini and v_fin and j.reparto_id is null and j.empleado_id in (select empleado_id from emp) group by 1, 2
  ), par as (
    select j.galpon_id, coalesce(j.h, 0) h, case when j.empleado_id is null then e.costo else e.costo * j.h / sum(j.h) over (partition by e.empleado_id) end v from emp e left join jor j on j.empleado_id = e.empleado_id
  ), av as (select a.galpon_id, sum(a.cantidad)::numeric c from public.avi_aves a where a.localidad_id = n.localidad_id and a.fecha <= f group by 1 having sum(a.cantidad) > 0
  ), nav as (
    select galpon_id, h, v from par where galpon_id is not null
    union all select av.galpon_id, p.h * av.c / (select sum(c) from av), p.v * av.c / (select sum(c) from av) from (select sum(h) h, sum(v) v from par where galpon_id is null having count(*) > 0) p cross join av)
  insert into avi_nr select galpon_id, round(sum(h), 2), sum(v) from nav group by 1;
  select round(sum(l.total_ingresos + l.igss_patronal + case when n.quincena > 0 and e.frecuencia_pago = 'QUINCENAL' then coalesce((select sum(round((l.salario + l.monto_horas_extra) * y.p / 100, 2)) from public.nom_parametros q cross join lateral (values (q.prov_pct_indemnizacion), (q.prov_pct_aguinaldo), (q.prov_pct_bono14), (q.prov_pct_vacaciones)) y(p) where q.localidad_id = n.localidad_id), 0) else 0 end), 2)
    into v_tot from public.nom_planilla_lineas l join public.nom_empleados e on e.id = l.empleado_id where l.planilla_id = n.id and l.area = 'PRODUCCIÓN AVÍCOLA';
  select count(*), coalesce(sum(horas), 0), round(coalesce(sum(valor), 0), 2) into v_n, v_hor, v_v from avi_nr;
  if v_n = 0 or abs(v_v - v_tot) > 0.05 then raise exception 'No hay galpones con aves para repartir la nómina: anota las horas por galpón.'; end if;
  insert into public.avi_nomina_repartos (organizacion_id, localidad_id, planilla_id, fecha, total, horas) values (n.organizacion_id, n.localidad_id, n.id, f, v_tot, v_hor) returning id into v_r;
  update public.avi_jornadas set reparto_id = v_r where localidad_id = n.localidad_id and fecha between v_ini and v_fin and reparto_id is null and empleado_id in (select empleado_id from public.nom_planilla_lineas where planilla_id = n.id and area = 'PRODUCCIÓN AVÍCOLA');
  v_t := format('NÓMINA No. %s · %s/%s%s', n.numero, lpad(n.mes::text, 2, '0'), n.anio, case when n.quincena > 0 then ' · ' || n.quincena || '.ª QUINCENA' else '' end);
  for x in select * from avi_nr order by valor, galpon_id loop
    k := k + 1; v_v := case when k = v_n then v_tot - v_ac else round(x.valor, 2) end; v_ac := v_ac + v_v; continue when v_v <= 0;
    -- Ya contabilizada en Nóminas: aquí solo se reconoce en el costo del galpón.
    insert into public.avi_documentos (organizacion_id, localidad_id, tipo, rubro, descripcion, fecha, forma, base, iva, total, galpon_id, reparto_id) values (n.organizacion_id, n.localidad_id, 'GASTO', 'MANO DE OBRA', v_t, f, 'TRASLADO', v_v, 0, v_v, x.galpon_id, v_r);
  end loop;
  return v_r;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_nomina_ventas_cargar(p_planilla bigint)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n public.nom_planillas; f date; v numeric; v_ej boolean;
begin
  select * into n from public.nom_planillas where id = p_planilla for update; if n.id is null then raise exception 'La planilla no existe.'; end if;
  perform public.avi_exige(n.organizacion_id); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cargar la nómina a las ventas.'; end if;
  if n.tipo <> 'ORDINARIA' then raise exception 'Solo se carga la nómina ordinaria: el aguinaldo, el Bono 14 y las vacaciones ya van en la provisión.'; end if;
  if n.estado not in ('APROBADA', 'PAGADA') then raise exception 'Aprueba la nómina antes de cargarla a las ventas.'; end if;
  if exists (select 1 from public.avi_nomina_ventas where planilla_id = n.id and estado = 'VIGENTE') then raise exception 'Esta nómina ya está cargada a las ventas.'; end if;
  select exists (select 1 from public.avi_lotes where localidad_id = n.localidad_id and es_ejemplo) into v_ej; if v_ej and not public.avi_ej_int() then raise exception 'Quita primero los datos de ejemplo de la granja.'; end if;
  f := least(public.avi_hoy(), case when n.quincena = 1 then make_date(n.anio, n.mes, 15) else (make_date(n.anio, n.mes, 1) + interval '1 month - 1 day')::date end);
  -- El mismo costo que se carga a los galpones: ingresos, cuota patronal y prestaciones de quien cobra por quincena.
  insert into public.avi_nomina_ventas (organizacion_id, localidad_id, planilla_id, empleado_id, fecha, funcion, porcentaje, valor)
  select n.organizacion_id, n.localidad_id, n.id, z.empleado_id, f, y.fu, y.p, round(z.costo * y.p / 100, 2) from (
    select l.empleado_id, a.pct_ventas, a.pct_administracion, l.total_ingresos + l.igss_patronal + case when n.quincena > 0 and e.frecuencia_pago = 'QUINCENAL' then coalesce((select sum(round((l.salario + l.monto_horas_extra) * w.p / 100, 2)) from public.nom_parametros q cross join lateral (values (q.prov_pct_indemnizacion), (q.prov_pct_aguinaldo), (q.prov_pct_bono14), (q.prov_pct_vacaciones)) w(p) where q.localidad_id = n.localidad_id), 0) else 0 end costo
    from public.nom_planilla_lineas l join public.nom_empleados e on e.id = l.empleado_id join public.avi_apoyo a on a.empleado_id = l.empleado_id and a.localidad_id = n.localidad_id where l.planilla_id = n.id and coalesce(l.area, e.area) = 'ADMINISTRATIVA') z
  cross join lateral (values ('VENTAS', z.pct_ventas), ('ADMINISTRACIÓN', z.pct_administracion)) y(fu, p) where round(z.costo * y.p / 100, 2) > 0;
  select sum(valor) into v from public.avi_nomina_ventas where planilla_id = n.id and estado = 'VIGENTE'; if v is null then raise exception 'La nómina no tiene personal de ventas o administración de la granja: asígnalo primero.'; end if;
  return v;
end $function$
;

CREATE OR REPLACE FUNCTION public.avi_planificar_linea(p_plan bigint, p_id bigint, p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.avi_planificaciones; r public.avi_planificacion_lineas; v_id bigint;
begin
  select * into v from public.avi_planificaciones where id = p_plan for update; perform public.avi_exige(v.organizacion_id); if v.estado <> 'VIGENTE' then raise exception 'El plan está anulado.'; end if;
  if p is null then delete from public.avi_planificacion_lineas where id = p_id and plan_id = v.id; if not found then raise exception 'La línea no existe.'; end if; return p_id; end if;
  r.desde := coalesce(nullif(p->>'desde', '')::date, v.desde); r.hasta := coalesce(nullif(p->>'hasta', '')::date, v.hasta);
  r.tipo := p->>'tipo'; r.clase := p->>'clase'; r.cliente := nullif(upper(trim(p->>'cliente')), ''); r.cantidad := round((p->>'cantidad')::numeric, 2); r.precio := round(coalesce((p->>'precio')::numeric, 0), 4);
  r.galpon_id := nullif(p->>'galpon_id', '')::bigint; r.tamano_id := nullif(p->>'tamano_id', '')::bigint; r.insumo_id := nullif(p->>'insumo_id', '')::bigint;
  if coalesce(r.tipo, '') not in ('PRODUCCIÓN', 'VENTA') then raise exception 'Elige producción o venta.'; end if; if coalesce(r.cantidad, 0) <= 0 then raise exception 'Escribe la cantidad planificada.'; end if;
  if r.tipo = 'PRODUCCIÓN' then r.cliente := null; if coalesce(r.clase, '') not in ('HUEVO', 'CONCENTRADO') then raise exception 'Se planifica la producción de huevo y de concentrado.'; end if; end if;
  if r.clase is null then raise exception 'Elige el producto.'; end if;
  if r.clase <> 'HUEVO' then r.tamano_id := null; end if; if r.clase not in ('CONCENTRADO', 'MATERIA PRIMA') then r.insumo_id := null; end if;
  if not ((r.tipo = 'PRODUCCIÓN' and r.clase = 'HUEVO') or (r.tipo = 'VENTA' and r.clase in ('GALLINA', 'GALLINAZA'))) then r.galpon_id := null; end if;
  if r.galpon_id is not null and not exists (select 1 from public.avi_galpones where id = r.galpon_id and localidad_id = v.localidad_id) then raise exception 'El galpón elegido no es de la empresa.'; end if;
  if r.tamano_id is not null and not exists (select 1 from public.avi_tamanos where id = r.tamano_id and localidad_id = v.localidad_id) then raise exception 'El tamaño elegido no es de la empresa.'; end if;
  if r.insumo_id is not null and not exists (select 1 from public.avi_insumos where id = r.insumo_id and localidad_id = v.localidad_id and tipo = case r.clase when 'CONCENTRADO' then 'ALIMENTO' else 'MATERIA PRIMA' end) then raise exception 'El producto elegido no corresponde a su tipo.'; end if;
  if exists (select 1 from public.avi_planificacion_lineas x where x.plan_id = v.id and x.id is distinct from p_id and x.tipo = r.tipo and x.clase = r.clase and x.galpon_id is not distinct from r.galpon_id and x.tamano_id is not distinct from r.tamano_id and x.insumo_id is not distinct from r.insumo_id and x.cliente is not distinct from r.cliente and x.desde <= r.hasta and x.hasta >= r.desde) then raise exception 'El plan ya tiene una línea igual en esas fechas: cambia su cantidad o sus fechas.'; end if;
  if p_id is null then insert into public.avi_planificacion_lineas (organizacion_id, localidad_id, plan_id, tipo, clase, galpon_id, tamano_id, insumo_id, cliente, cantidad, precio, desde, hasta) values (v.organizacion_id, v.localidad_id, v.id, r.tipo, r.clase, r.galpon_id, r.tamano_id, r.insumo_id, r.cliente, r.cantidad, r.precio, r.desde, r.hasta) returning id into v_id;
  else update public.avi_planificacion_lineas set tipo = r.tipo, clase = r.clase, galpon_id = r.galpon_id, tamano_id = r.tamano_id, insumo_id = r.insumo_id, cliente = r.cliente, cantidad = r.cantidad, precio = r.precio, desde = r.desde, hasta = r.hasta where id = p_id and plan_id = v.id returning id into v_id; if v_id is null then raise exception 'La línea no existe.'; end if; end if;
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_registro_guardar(p_loc bigint, p_id bigint, p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org bigint := public.avi_loc_int(p_loc); r public.avi_registros; q public.avi_procesos; f date := (p->>'fecha')::date; g bigint := nullif(p->>'galpon_id', '')::bigint; v_l bigint; v_p jsonb; v_r text; v_a text := public.avi_t_int(p->>'accion'); v_id bigint; v_c date := nullif(p->>'corregido_en', '')::date;
begin
  if f is null or f > public.avi_hoy() or v_c > public.avi_hoy() then raise exception 'Escribe una fecha que no sea posterior a hoy.'; end if;
  select * into q from public.avi_procesos where id = (p->>'proceso_id')::bigint and localidad_id = p_loc; if q.id is null then raise exception 'Elige el proceso.'; end if;
  if q.por_nave and g is null then raise exception 'Elige el galpón.'; end if;
  if p_id is not null then select * into r from public.avi_registros where id = p_id and localidad_id = p_loc for update; if r.id is null or r.estado <> 'VIGENTE' then raise exception 'El registro no se puede cambiar.'; end if; end if;
  select coalesce(jsonb_agg(jsonb_build_object('t', upper(trim(y->>'t')), 'ok', (y->>'ok')::boolean)), '[]') into v_p from jsonb_array_elements(coalesce(p->'puntos', '[]')) y where nullif(trim(y->>'t'), '') is not null;
  v_r := case when exists (select 1 from jsonb_array_elements(v_p) y where (y->>'ok')::boolean is false) or p->>'resultado' = 'NO CONFORME' then 'NO CONFORME' else 'CONFORME' end;
  if v_r = 'NO CONFORME' and v_a is null then raise exception 'Hay un punto que no se cumplió: escribe la acción correctiva.'; end if; if v_c < f then raise exception 'La corrección no puede ser anterior al registro.'; end if;
  select a.lote_id into v_l from public.avi_aves a where a.galpon_id = g and a.fecha <= f group by a.lote_id having sum(a.cantidad) > 0 order by sum(a.cantidad) desc limit 1;
  if p_id is null then
    insert into public.avi_registros (organizacion_id, localidad_id, proceso_id, galpon_id, lote_id, fecha, puntos, resultado, accion, corregido_en, entidad, documento, responsable, supervisado_por, observaciones)
    values (v_org, p_loc, q.id, g, v_l, f, v_p, v_r, v_a, v_c, public.avi_t_int(p->>'entidad'), public.avi_t_int(p->>'documento'), public.avi_t_int(p->>'responsable'), public.avi_t_int(p->>'supervisado_por'), public.avi_t_int(p->>'observaciones')) returning id into v_id;
  else
    update public.avi_registros set proceso_id = q.id, galpon_id = g, lote_id = v_l, fecha = f, puntos = v_p, resultado = v_r, accion = v_a, corregido_en = v_c, entidad = public.avi_t_int(p->>'entidad'), documento = public.avi_t_int(p->>'documento'), responsable = public.avi_t_int(p->>'responsable'), supervisado_por = public.avi_t_int(p->>'supervisado_por'), observaciones = public.avi_t_int(p->>'observaciones') where id = r.id; v_id := r.id;
  end if;
  return v_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_reparto_protege()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_table_name = 'avi_documentos' then
    if coalesce(current_setting('avi.reparto', true), '') <> 'si' then raise exception 'Este costo viene de una nómina: anula su carga en Personal de los galpones.'; end if;
  elsif exists (select 1 from public.avi_nomina_repartos where planilla_id = old.id and estado = 'VIGENTE') then raise exception 'La nómina % está cargada a los galpones avícolas: anula primero esa carga en Administración Avícola › Personal de los galpones.', old.numero; end if;
  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.avi_venta_guardar(p_loc bigint, p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org bigint := public.avi_loc_int(p_loc); f date := public.avi_fecha_int(p_loc, (p->>'fecha')::date); v_fo text := p->>'forma'; v_pct numeric; v_tot numeric := 0; v_n integer := 0; v_val numeric; v public.avi_ventas; x record; v_u numeric; v_ac numeric := 0; v_l numeric; v_ej boolean; v_mv bigint; l public.avi_lotes; v_d text; v_id bigint; v_k numeric; v_h date; v_c text;
begin
  if public.avi_t_int(p->>'cliente') is null then raise exception 'Escribe el cliente.'; end if; if v_fo not in ('CONTADO', 'CRÉDITO', 'FACTURADA') then raise exception 'Elige la forma de pago.'; end if;
  select count(*), coalesce(sum(round((y->>'cantidad')::numeric * (y->>'precio')::numeric, 2)), 0) into v_n, v_tot from jsonb_array_elements(p->'lineas') y where (y->>'cantidad')::numeric > 0;
  if v_n = 0 then raise exception 'Agrega al menos un renglón con su cantidad.'; end if; if v_tot <= 0 then raise exception 'Escribe el precio.'; end if;
  select iva_pct into v_pct from public.avi_parametros where localidad_id = p_loc; v_val := case when coalesce((p->>'con_iva')::boolean, false) then round(v_tot / (1 + coalesce(v_pct, 0) / 100), 2) else v_tot end;
  if (p->>'vence')::date < f then raise exception 'El vencimiento no puede ser anterior a la fecha.'; end if;
  select public.avi_ej_int() or exists (select 1 from jsonb_array_elements(p->'lineas') y where exists (select 1 from public.avi_insumos i where i.id = (y->>'insumo_id')::bigint and i.es_ejemplo) or exists (select 1 from public.avi_lotes t where t.id = (y->>'lote_id')::bigint and t.es_ejemplo)) into v_ej;
  if v_fo = 'CONTADO' then v_mv := public.avi_banco_int(p_loc, p, f, v_tot, 'VENTA AVÍCOLA ' || coalesce(p->>'documento', ''), p->>'cliente', true, v_ej); end if;
  perform pg_advisory_xact_lock(4907, p_loc::integer);
  insert into public.avi_ventas (organizacion_id, localidad_id, numero, fecha, cliente, nit, documento, forma, medio, cuenta_bancaria_id, referencia, movimiento_id, vence, valor, iva, total, observaciones, es_ejemplo)
  values (v_org, p_loc, (select coalesce(max(numero), 0) + 1 from public.avi_ventas where localidad_id = p_loc), f, public.avi_t_int(p->>'cliente'), public.avi_t_int(p->>'nit'), public.avi_t_int(p->>'documento'), v_fo, case when v_fo = 'CONTADO' then p->>'medio' end, case when v_fo = 'CONTADO' and p->>'medio' <> 'EFECTIVO' then (p->>'cuenta_bancaria_id')::bigint end, public.avi_t_int(p->>'referencia'), v_mv, case when v_fo = 'CRÉDITO' then (p->>'vence')::date end, v_val, v_tot - v_val, v_tot, public.avi_t_int(p->>'observaciones'), v_ej) returning * into v;
  for x in select y.*, row_number() over () n from jsonb_to_recordset(p->'lineas') as y(clase text, tamano_id bigint, color text, insumo_id bigint, lote_id bigint, galpon_id bigint, presentacion text, unidades numeric, cantidad numeric, precio numeric, peso_lb numeric, aves integer) where y.cantidad > 0 loop
    if x.precio is null or x.precio < 0 then raise exception 'Escribe el precio.'; end if; v_l := round(x.cantidad * x.precio, 2); v_l := case when x.n = v_n then v_val - v_ac else round(v_l * v_val / v_tot, 2) end; v_ac := v_ac + v_l; v_k := 0;
    -- unidades: huevos, aves o libras que salen; cantidad: cartones, cajas, quintales… a los que se les puso precio.
    if x.clase = 'HUEVO' then
      v_u := round(x.cantidad * coalesce(x.unidades, 1)); select 'HUEVO ' || nombre || ' ' || x.color into v_d from public.avi_tamanos where id = x.tamano_id and localidad_id = p_loc; if v_d is null then raise exception 'Elige el tamaño y el color del huevo.'; end if;
      insert into public.avi_venta_lineas (organizacion_id, localidad_id, venta_id, clase, tamano_id, color, descripcion, presentacion, unidades, cantidad, precio, valor) values (v_org, p_loc, v.id, 'HUEVO', x.tamano_id, x.color, v_d, coalesce(x.presentacion, 'UNIDAD'), v_u, x.cantidad, x.precio, v_l);
      insert into public.avi_huevos (organizacion_id, localidad_id, tamano_id, color, fecha, tipo, cantidad, venta_id) values (v_org, p_loc, x.tamano_id, x.color, f, 'VENTA', -v_u, v.id); perform public.avi_huevo_revisa_int(x.tamano_id, x.color);
    elsif x.clase = 'GALLINA' then
      l := public.avi_lote_int(p_loc, x.lote_id); if x.galpon_id is null then raise exception 'Elige el galpón de las gallinas.'; end if; v_u := coalesce(x.aves, x.cantidad); if v_u <= 0 or v_u <> trunc(v_u) then raise exception 'Escribe cuántas gallinas salen.'; end if;
      select max(retiro_hasta) into v_h from public.avi_sanidad where lote_id = l.id and estado = 'HECHO' and (galpon_id is null or galpon_id = x.galpon_id); if v_h >= f then raise exception 'La parvada % está en retiro de medicamento hasta el %.', l.codigo, to_char(v_h, 'DD/MM/YYYY'); end if;
      perform public.avi_ave_int(l, x.galpon_id, f, 'VENTA', -v_u::integer, 'VENTA ' || v.numero, null, v.id);
      insert into public.avi_venta_lineas (organizacion_id, localidad_id, venta_id, clase, lote_id, galpon_id, descripcion, presentacion, unidades, cantidad, precio, peso_lb, valor) values (v_org, p_loc, v.id, 'GALLINA', l.id, x.galpon_id, 'GALLINA DE DESCARTE · PARVADA ' || l.codigo, coalesce(x.presentacion, 'UNIDAD'), v_u, x.cantidad, x.precio, case when x.presentacion = 'LIBRA' then x.cantidad else x.peso_lb end, v_l);
    elsif x.clase in ('MATERIA PRIMA', 'CONCENTRADO') then
      v_u := round(x.cantidad * coalesce(x.unidades, 1), 3); select nombre, case tipo when 'ALIMENTO' then 'CONCENTRADO' else 'MATERIA PRIMA' end into v_d, v_c from public.avi_insumos where id = x.insumo_id and localidad_id = p_loc; if v_d is null then raise exception 'Elige el producto.'; end if;
      v_k := -public.avi_mov_int(p_loc, x.insumo_id, f, 'VENTA', -v_u, null, jsonb_build_object('venta', v.id));
      insert into public.avi_venta_lineas (organizacion_id, localidad_id, venta_id, clase, insumo_id, descripcion, presentacion, unidades, cantidad, precio, valor, costo) values (v_org, p_loc, v.id, v_c, x.insumo_id, v_d, coalesce(x.presentacion, 'UNIDAD'), v_u, x.cantidad, x.precio, v_l, v_k);
    elsif x.clase = 'GALLINAZA' then insert into public.avi_venta_lineas (organizacion_id, localidad_id, venta_id, clase, galpon_id, descripcion, presentacion, unidades, cantidad, precio, valor) values (v_org, p_loc, v.id, 'GALLINAZA', x.galpon_id, 'GALLINAZA', coalesce(x.presentacion, 'QUINTAL'), x.cantidad * coalesce(x.unidades, 1), x.cantidad, x.precio, v_l);
    else raise exception 'Elige qué se vende.'; end if;
  end loop;
  return v.id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.nom_asig_guardar(p_loc bigint, p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.nom_asignaciones; o public.nom_asignaciones; t public.nom_tarea_tipos; v_org bigint; v_ids bigint[]; v bigint; x public.nom_asignacion_empleados; v_t text; v_hay boolean;
begin
  if nullif(p->>'id', '') is not null then o := public.nom_asig_int((p->>'id')::bigint); p_loc := o.localidad_id; end if;
  select organizacion_id into v_org from public.localidades where id = p_loc; select * into t from public.nom_tarea_tipos where id = (p->>'tipo_id')::bigint and localidad_id = p_loc; if t.id is null then raise exception 'Elige el tipo de actividad.'; end if;
  if not public.nom_asig_puede(v_org, t.negocio) then raise exception 'No tienes permiso para asignar actividades en esta empresa.'; end if;
  a.fecha := (p->>'fecha')::date; if a.fecha is null then raise exception 'Escribe la fecha.'; end if;
  a.actividad := left(coalesce(nullif(btrim(p->>'actividad'), ''), t.nombre), 200); a.area_trabajo := nullif(left(upper(btrim(p->>'area_trabajo')), 500), ''); a.hora_plan := nullif(p->>'hora_plan', '')::time; a.instrucciones := nullif(left(btrim(p->>'instrucciones'), 1000), '');
  if t.negocio = 'AVÍCOLA' then
    a.galpon_id := nullif(p->>'galpon_id', '')::bigint; a.avi_lote_id := nullif(p->>'avi_lote_id', '')::bigint;
    if not exists (select 1 from public.avi_galpones where id = a.galpon_id and localidad_id = p_loc) then raise exception 'Elige el galpón avícola.'; end if;
    select exists (select 1 from public.avi_aves v join public.avi_lotes l on l.id = v.lote_id and l.estado = 'ACTIVO' where v.galpon_id = a.galpon_id group by v.lote_id having sum(v.cantidad) > 0) into v_hay;
    if a.avi_lote_id is null and v_hay then raise exception 'Elige el lote del galpón.'; end if;
    if a.avi_lote_id is not null and a.avi_lote_id is distinct from o.avi_lote_id and not exists (select 1 from public.avi_aves v join public.avi_lotes l on l.id = v.lote_id and l.localidad_id = p_loc and l.estado <> 'ANULADO' where v.galpon_id = a.galpon_id and v.lote_id = a.avi_lote_id) then raise exception 'Ese lote no está en el galpón elegido.'; end if;
  elsif t.negocio = 'CULTIVO' then
    a.invernadero_id := nullif(p->>'invernadero_id', '')::bigint; a.cul_lote_id := nullif(p->>'cul_lote_id', '')::bigint;
    if not exists (select 1 from public.cul_invernaderos where id = a.invernadero_id and localidad_id = p_loc) then raise exception 'Elige el invernadero.'; end if;
    select exists (select 1 from public.cul_ubicaciones u join public.cul_lotes l on l.id = u.lote_id and l.estado = 'ACTIVO' where u.invernadero_id = a.invernadero_id and u.estado <> 'ANULADO' and u.fecha_entrada <= a.fecha and (u.fecha_salida is null or u.fecha_salida >= a.fecha)) into v_hay;
    if a.cul_lote_id is null and v_hay then raise exception 'Elige el lote del invernadero.'; end if;
    if a.cul_lote_id is not null and a.cul_lote_id is distinct from o.cul_lote_id and not exists (select 1 from public.cul_ubicaciones u where u.invernadero_id = a.invernadero_id and u.lote_id = a.cul_lote_id and u.localidad_id = p_loc and u.estado <> 'ANULADO') then raise exception 'Ese lote no está en el invernadero elegido.'; end if;
  end if;
  if t.negocio in ('AVÍCOLA', 'CULTIVO') and a.area_trabajo is null then raise exception 'Indica el área de trabajo dentro %.', case t.negocio when 'AVÍCOLA' then 'del galpón' else 'del invernadero' end; end if;
  select array_agg(distinct y::bigint) into v_ids from jsonb_array_elements_text(coalesce(p->'empleados', '[]'::jsonb)) y; if v_ids is null then raise exception 'Asigna al menos un empleado.'; end if;
  if cardinality(v_ids) > 200 then raise exception 'Son demasiados empleados en una asignación.'; end if;
  if o.id is null then
    perform pg_advisory_xact_lock(hashtextextended('nom_asignaciones', p_loc));
    insert into public.nom_asignaciones (organizacion_id, localidad_id, numero, fecha, tipo_id, negocio, actividad, galpon_id, avi_lote_id, invernadero_id, cul_lote_id, area_trabajo, hora_plan, instrucciones)
    values (v_org, p_loc, (select coalesce(max(numero), 0) + 1 from public.nom_asignaciones where localidad_id = p_loc), a.fecha, t.id, t.negocio, a.actividad, a.galpon_id, a.avi_lote_id, a.invernadero_id, a.cul_lote_id, a.area_trabajo, a.hora_plan, a.instrucciones) returning * into o;
  else
    if (o.fecha, o.tipo_id, o.galpon_id, o.avi_lote_id, o.invernadero_id, o.cul_lote_id) is distinct from (a.fecha, t.id, a.galpon_id, a.avi_lote_id, a.invernadero_id, a.cul_lote_id)
      and (exists (select 1 from public.nom_asignacion_empleados where asignacion_id = o.id and estado <> 'ASIGNADA') or exists (select 1 from public.nom_asignacion_recursos where asignacion_id = o.id and estado = 'APLICADO')) then raise exception 'Ya tiene horas o consumos registrados: la fecha, el tipo, el lugar y el lote no cambian. Anúlala y crea otra.'; end if;
    if t.negocio <> o.negocio and exists (select 1 from public.nom_asignacion_recursos where asignacion_id = o.id and estado = 'ASIGNADO' and num_nonnulls(avi_insumo_id, cul_insumo_id) > 0) then raise exception 'Quita primero los materiales de la asignación.'; end if;
    update public.nom_asignaciones set fecha = a.fecha, tipo_id = t.id, negocio = t.negocio, actividad = a.actividad, galpon_id = a.galpon_id, avi_lote_id = a.avi_lote_id, invernadero_id = a.invernadero_id, cul_lote_id = a.cul_lote_id, area_trabajo = a.area_trabajo, hora_plan = a.hora_plan, instrucciones = a.instrucciones where id = o.id;
    select string_agg(trim(e.nombres || ' ' || coalesce(e.apellidos, '')), ', ') into v_t from public.nom_asignacion_empleados y join public.nom_empleados e on e.id = y.empleado_id where y.asignacion_id = o.id and not (y.empleado_id = any (v_ids)) and y.estado <> 'ASIGNADA';
    if v_t is not null then raise exception 'Ya marcaron en esta actividad y no se pueden quitar: %.', v_t; end if;
    delete from public.nom_asignacion_empleados where asignacion_id = o.id and not (empleado_id = any (v_ids)); update public.nom_asignacion_empleados set fecha = a.fecha where asignacion_id = o.id and fecha <> a.fecha;
  end if;
  foreach v in array v_ids loop
    if exists (select 1 from public.nom_asignacion_empleados where asignacion_id = o.id and empleado_id = v) then continue; end if;
    select trim(nombres || ' ' || coalesce(apellidos, '')) into v_t from public.nom_empleados where id = v and localidad_id = p_loc; if v_t is null then raise exception 'Hay un empleado que no es de la empresa.'; end if;
    if not exists (select 1 from public.nom_empleados where id = v and fecha_ingreso <= a.fecha and (fecha_baja is null or fecha_baja >= a.fecha) and (estado <> 'BAJA' or fecha_baja is not null)) then raise exception '% no estaba activo en esa fecha.', v_t; end if;
    insert into public.nom_asignacion_empleados (organizacion_id, localidad_id, asignacion_id, empleado_id, fecha) values (v_org, p_loc, o.id, v, a.fecha);
  end loop;
  return o.id;
end $function$
;

CREATE OR REPLACE FUNCTION public.nom_asig_jornada_int(p_id bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare x public.nom_asignacion_empleados; a public.nom_asignaciones; e public.nom_empleados; v_si boolean; v_n text; v_rep bigint; v_h numeric; v_s numeric; v_id bigint; v_area text; l public.cul_lotes; v_fija boolean;
begin
  select * into x from public.nom_asignacion_empleados where id = p_id for update; select * into a from public.nom_asignaciones where id = x.asignacion_id; select * into e from public.nom_empleados where id = x.empleado_id for update;
  if a.negocio not in ('AVÍCOLA', 'CULTIVO') then return; end if;
  v_si := x.estado = 'TERMINADA' and x.horas > 0 and a.estado = 'VIGENTE';
  if a.negocio = 'AVÍCOLA' then select reparto_id, horas into v_rep, v_h from public.avi_jornadas where id = x.avi_jornada_id; else select reparto_id, horas into v_rep, v_h from public.cul_jornadas where id = x.cul_jornada_id; end if;
  if v_rep is not null then
    if v_si and v_h = x.horas then return; end if;
    raise exception 'Esas horas ya están en una nómina cargada %: anula esa carga para corregirlas.', case a.negocio when 'AVÍCOLA' then 'a los galpones' else 'al cultivo' end;
  end if;
  if v_si then
    v_area := case a.negocio when 'AVÍCOLA' then 'PRODUCCIÓN AVÍCOLA' else 'PRODUCCIÓN EN FINCAS' end;
    if e.area <> v_area then v_n := format('El área de nómina del empleado no es %s: su costo queda en su propia área.', lower(v_area));
    elsif x.fecha < e.fecha_ingreso or x.fecha > e.fecha_baja then v_n := 'El empleado no estaba activo en esa fecha.';
    elsif a.negocio = 'AVÍCOLA' then
      select coalesce(sum(horas), 0) into v_s from public.avi_jornadas where empleado_id = e.id and fecha = x.fecha and id is distinct from x.avi_jornada_id;
      select exists (select 1 from public.avi_nomina_repartos r join public.nom_planillas n on n.id = r.planilla_id join public.nom_planilla_lineas pl on pl.planilla_id = n.id and pl.empleado_id = e.id where r.localidad_id = a.localidad_id and r.estado = 'VIGENTE' and n.anio = extract(year from x.fecha) and n.mes = extract(month from x.fecha) and (coalesce(n.quincena, 0) = 0 or n.quincena = case when extract(day from x.fecha) <= 15 then 1 else 2 end)) into v_fija;
    else
      select * into l from public.cul_lotes where id = a.cul_lote_id;
      if l.estado <> 'ACTIVO' then v_n := format('El lote %s ya no está activo.', l.codigo); elsif x.fecha < l.fecha_siembra then v_n := format('El lote %s se sembró después.', l.codigo); end if;
      select coalesce(sum(horas), 0) into v_s from public.cul_jornadas where empleado_id = e.id and fecha = x.fecha and id is distinct from x.cul_jornada_id;
      select exists (select 1 from public.cul_nomina_repartos r join public.nom_planillas n on n.id = r.planilla_id join public.nom_planilla_lineas pl on pl.planilla_id = n.id and pl.empleado_id = e.id where r.localidad_id = a.localidad_id and r.estado = 'VIGENTE' and n.anio = extract(year from x.fecha) and n.mes = extract(month from x.fecha) and (coalesce(n.quincena, 0) = 0 or n.quincena = case when extract(day from x.fecha) <= 15 then 1 else 2 end)) into v_fija;
    end if;
    if v_n is null and v_fija then v_n := 'La nómina de esa fecha ya estaba cargada: anula la carga y vuelve a guardar las horas.'; end if;
    if v_n is null and v_s + x.horas > 16 then v_n := format('El empleado ya tiene %s horas ese día: no pueden pasar de 16.', trim_scale(v_s)); end if;
  end if;
  v_si := v_si and v_n is null;
  if a.negocio = 'AVÍCOLA' then
    if not v_si then v_id := x.avi_jornada_id; update public.nom_asignacion_empleados set avi_jornada_id = null, nota_jornada = v_n where id = x.id; delete from public.avi_jornadas where id = v_id and reparto_id is null; return; end if;
    if x.avi_jornada_id is null then insert into public.avi_jornadas (organizacion_id, localidad_id, empleado_id, galpon_id, fecha, actividad, horas, observaciones) values (a.organizacion_id, a.localidad_id, e.id, a.galpon_id, x.fecha, left(upper(a.actividad), 200), x.horas, 'KARDEX DE ACTIVIDADES No. ' || a.numero) returning id into v_id;
    else v_id := x.avi_jornada_id; update public.avi_jornadas set galpon_id = a.galpon_id, fecha = x.fecha, actividad = left(upper(a.actividad), 200), horas = x.horas where id = v_id; end if;
    update public.nom_asignacion_empleados set avi_jornada_id = v_id, nota_jornada = null where id = x.id;
  else
    if not v_si then v_id := x.cul_jornada_id; update public.nom_asignacion_empleados set cul_jornada_id = null, nota_jornada = v_n where id = x.id; delete from public.cul_jornadas where id = v_id and reparto_id is null; return; end if;
    if x.cul_jornada_id is null then insert into public.cul_jornadas (organizacion_id, localidad_id, empleado_id, fecha, lote_id, etapa, actividad, horas, observaciones) values (a.organizacion_id, a.localidad_id, e.id, x.fecha, a.cul_lote_id, case when a.cul_lote_id is not null then public.cul_etapa_de(a.cul_lote_id, x.fecha) end, left(upper(a.actividad), 200), x.horas, 'KARDEX DE ACTIVIDADES No. ' || a.numero) returning id into v_id;
    else v_id := x.cul_jornada_id; update public.cul_jornadas set fecha = x.fecha, lote_id = a.cul_lote_id, etapa = case when a.cul_lote_id is not null then public.cul_etapa_de(a.cul_lote_id, x.fecha) end, actividad = left(upper(a.actividad), 200), horas = x.horas where id = v_id; end if;
    update public.nom_asignacion_empleados set cul_jornada_id = v_id, nota_jornada = null where id = x.id;
  end if;
end $function$
;

CREATE OR REPLACE FUNCTION public.nom_asig_kardex(p_loc bigint, p_desde date, p_hasta date, p_negocio text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org bigint := public.nom_asig_lee_int(p_loc);
begin
  if p_desde is null or p_hasta < p_desde or p_hasta - p_desde > 366 then raise exception 'Elige un período de hasta un año.'; end if;
  return jsonb_build_object(
    'asignaciones', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'numero', a.numero, 'fecha', a.fecha, 'tipo_id', a.tipo_id, 'tipo', t.nombre, 'grupo', t.grupo, 'negocio', a.negocio, 'actividad', a.actividad, 'galpon_id', a.galpon_id, 'avi_lote_id', a.avi_lote_id, 'invernadero_id', a.invernadero_id, 'cul_lote_id', a.cul_lote_id,
        'lugar', coalesce('Galpón ' || g.codigo || ' · ' || g.nombre, 'Invernadero ' || i.codigo || ' · ' || i.nombre), 'lote', coalesce(al.codigo, cl.codigo), 'area', a.area_trabajo, 'plan', to_char(a.hora_plan, 'HH24:MI'), 'instrucciones', a.instrucciones, 'estado', a.estado, 'motivo', a.motivo_anulacion, 'ejemplo', coalesce(g.es_ejemplo or al.es_ejemplo, cl.es_ejemplo, false), 'creado', a.creado_por_nombre, 'puede', public.nom_asig_puede(v_org, a.negocio)) order by a.fecha, a.numero)
      from public.nom_asignaciones a join public.nom_tarea_tipos t on t.id = a.tipo_id left join public.avi_galpones g on g.id = a.galpon_id left join public.avi_lotes al on al.id = a.avi_lote_id left join public.cul_invernaderos i on i.id = a.invernadero_id left join public.cul_lotes cl on cl.id = a.cul_lote_id
      where a.localidad_id = p_loc and a.fecha between p_desde and p_hasta and (p_negocio is null or a.negocio = p_negocio)), '[]'),
    'empleados', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'asig', y.asignacion_id, 'empleado_id', y.empleado_id, 'codigo', e.codigo, 'nombre', trim(e.nombres || ' ' || coalesce(e.apellidos, '')), 'estado', y.estado, 'inicio', to_char(y.hora_inicio, 'HH24:MI'), 'fin', to_char(y.hora_fin, 'HH24:MI'), 'horas', y.horas, 'cantidad', y.cantidad, 'valor', case when public.nom_asig_puede(v_org, a.negocio) then y.valor end, 'destajo', e.modalidad_pago = 'DESTAJO' and a.fecha >= e.destajo_desde, 'nomina', np.numero, 'nomina_estado', np.estado, 'observacion', y.observacion, 'origen', y.origen, 'usuario', y.usuario, 'enviada', coalesce(y.avi_jornada_id, y.cul_jornada_id) is not null, 'nota', y.nota_jornada,
        'costo', case when public.nom_asig_puede(v_org, a.negocio) then m.valor end, 'real', m.es_real) order by y.fecha, a.numero, y.hora_inicio nulls last, e.nombres)
      from public.nom_asignacion_empleados y join public.nom_asignaciones a on a.id = y.asignacion_id join public.nom_empleados e on e.id = y.empleado_id left join public.nom_planillas np on np.id = y.planilla_id left join public.nom_asig_mo_int(p_loc, p_desde, p_hasta) m on m.id = y.id
      where a.localidad_id = p_loc and a.fecha between p_desde and p_hasta and (p_negocio is null or a.negocio = p_negocio)), '[]'),
    'recursos', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'asig', r.asignacion_id, 'clase', r.clase, 'nombre', r.descripcion, 'cantidad', r.cantidad, 'unidad', r.unidad, 'valor', r.valor, 'estado', r.estado, 'motivo', r.motivo_anulacion, 'bodega', b.nombre, 'inventario', num_nonnulls(r.avi_insumo_id, r.cul_insumo_id) > 0) order by a.fecha, a.numero, r.id)
      from public.nom_asignacion_recursos r join public.nom_asignaciones a on a.id = r.asignacion_id left join public.cul_bodegas b on b.id = r.cul_bodega_id where a.localidad_id = p_loc and a.fecha between p_desde and p_hasta and (p_negocio is null or a.negocio = p_negocio)), '[]'));
end $function$
;

CREATE OR REPLACE FUNCTION public.nom_asig_lista_int(p_empleados bigint[], p_dia date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('ok', true, 'dia', p_dia, 'asignaciones', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'numero', a.numero, 'fecha', a.fecha, 'tipo', t.nombre, 'nombre', a.actividad, 'sistema', a.negocio, 'lugar', coalesce('Galpón ' || g.codigo, 'Invernadero ' || i.codigo), 'lote', coalesce(al.codigo, cl.codigo), 'area', a.area_trabajo, 'plan', to_char(a.hora_plan, 'HH24:MI'), 'instrucciones', a.instrucciones,
      'estado', y.estado, 'inicio', to_char(y.hora_inicio, 'HH24:MI'), 'fin', to_char(y.hora_fin, 'HH24:MI'), 'horas', y.horas, 'observacion', y.observacion,
      'recursos', coalesce((select jsonb_agg(jsonb_build_object('nombre', r.descripcion, 'cantidad', r.cantidad, 'unidad', r.unidad) order by r.id) from public.nom_asignacion_recursos r where r.asignacion_id = a.id and r.estado <> 'ANULADO'), '[]'),
      'companeros', (select count(*) - 1 from public.nom_asignacion_empleados o where o.asignacion_id = a.id)) order by a.fecha, a.hora_plan nulls last, a.numero)
    from public.nom_asignacion_empleados y join public.nom_asignaciones a on a.id = y.asignacion_id and a.estado = 'VIGENTE' join public.nom_tarea_tipos t on t.id = a.tipo_id left join public.avi_galpones g on g.id = a.galpon_id left join public.avi_lotes al on al.id = a.avi_lote_id left join public.cul_invernaderos i on i.id = a.invernadero_id left join public.cul_lotes cl on cl.id = a.cul_lote_id
    where y.empleado_id = any (p_empleados) and (y.fecha = p_dia or (y.fecha = p_dia - 1 and y.estado in ('ASIGNADA', 'EN PROCESO')))), '[]'));
$function$
;

CREATE OR REPLACE FUNCTION public.nom_asig_planificar(p_loc bigint, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t public.nom_tarea_tipos; a public.nom_asignaciones; x public.nom_asignacion_empleados; l jsonb; e jsonb; d jsonb; v_id bigint; v_act text; v_ids bigint[]; v_todos bigint[] := '{}'; v_asig bigint[] := '{}'; v_nuevas integer := 0; v_horas integer := 0; v_t text;
begin
  select * into t from public.nom_tarea_tipos where id = nullif(p->>'tipo_id', '')::bigint and localidad_id = p_loc; if t.id is null then raise exception 'Elige el tipo de actividad.'; end if;
  if not public.nom_asig_puede(t.organizacion_id, t.negocio) then raise exception 'No tienes permiso para asignar actividades en esta empresa.'; end if;
  if coalesce(jsonb_typeof(p->'lugares'), '') <> 'array' or jsonb_array_length(p->'lugares') = 0 then raise exception 'Marca al menos un galpón o un invernadero.'; end if;
  if jsonb_array_length(p->'lugares') > 200 then raise exception 'Son demasiados lugares: marca hasta 200 a la vez.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('nom_asignaciones', p_loc));
  v_act := left(coalesce(nullif(btrim(p->>'actividad'), ''), t.nombre), 200);
  for l in select * from jsonb_array_elements(p->'lugares') loop
    select array_agg(distinct (y->>'id')::bigint) into v_ids from jsonb_array_elements(coalesce(l->'empleados', '[]'::jsonb)) y; if v_ids is null then raise exception 'Asigna al menos un empleado.'; end if;
    select * into a from public.nom_asignaciones where localidad_id = p_loc and estado = 'VIGENTE' and tipo_id = t.id and fecha = (p->>'fecha')::date and galpon_id is not distinct from nullif(l->>'galpon_id', '')::bigint and avi_lote_id is not distinct from nullif(l->>'avi_lote_id', '')::bigint
      and invernadero_id is not distinct from nullif(l->>'invernadero_id', '')::bigint and cul_lote_id is not distinct from nullif(l->>'cul_lote_id', '')::bigint and area_trabajo is not distinct from nullif(left(upper(btrim(l->>'area_trabajo')), 500), '') and actividad = v_act order by id limit 1;
    d := (p - 'lugares' - 'id') || jsonb_build_object('galpon_id', l->>'galpon_id', 'avi_lote_id', l->>'avi_lote_id', 'invernadero_id', l->>'invernadero_id', 'cul_lote_id', l->>'cul_lote_id', 'area_trabajo', l->>'area_trabajo');
    if a.id is null then v_nuevas := v_nuevas + 1; d := d || jsonb_build_object('empleados', to_jsonb(v_ids));
    else d := d || jsonb_build_object('id', a.id, 'hora_plan', coalesce(nullif(p->>'hora_plan', ''), a.hora_plan::text), 'instrucciones', coalesce(nullif(btrim(p->>'instrucciones'), ''), a.instrucciones), 'empleados', (select to_jsonb(array_agg(distinct q)) from (select empleado_id q from public.nom_asignacion_empleados where asignacion_id = a.id union select unnest(v_ids)) z)); end if;
    v_id := public.nom_asig_guardar(p_loc, d); if v_id = any (v_asig) then raise exception 'Hay un lugar repetido con la misma área.'; end if; v_asig := v_asig || v_id; v_todos := v_todos || v_ids;
    for e in select * from jsonb_array_elements(l->'empleados') loop
      select * into x from public.nom_asignacion_empleados where asignacion_id = v_id and empleado_id = (e->>'id')::bigint;
      if num_nonnulls(nullif(e->>'cantidad', ''), nullif(e->>'valor', '')) > 0 then
        if least(coalesce(nullif(e->>'cantidad', '')::numeric, 0), coalesce(nullif(e->>'valor', '')::numeric, 0)) < 0 then raise exception 'La cantidad y el valor no pueden ser negativos.'; end if;
        update public.nom_asignacion_empleados set cantidad = coalesce(nullif(e->>'cantidad', '')::numeric, cantidad), valor = coalesce(nullif(e->>'valor', '')::numeric, valor) where id = x.id;
      end if;
      if nullif(e->>'inicio', '') is not null then
        select trim(nombres || ' ' || coalesce(apellidos, '')) into v_t from public.nom_empleados where id = x.empleado_id;
        if x.estado <> 'ASIGNADA' then raise exception '% ya tiene horas en esta actividad: cámbialas en su ficha.', v_t; end if;
        begin perform public.nom_asig_horas(x.id, jsonb_build_object('accion', 'EDITAR', 'inicio', e->>'inicio', 'fin', e->>'fin', 'observacion', e->>'observacion')); exception when raise_exception then raise exception '%: %', v_t, sqlerrm; end; v_horas := v_horas + 1;
      elsif nullif(e->>'fin', '') is not null then raise exception 'Escribe la hora de inicio.';
      elsif nullif(btrim(e->>'observacion'), '') is not null then update public.nom_asignacion_empleados set observacion = left(btrim(e->>'observacion'), 500) where id = x.id; end if;
    end loop;
  end loop;
  return jsonb_build_object('asignaciones', cardinality(v_asig), 'nuevas', v_nuevas, 'empleados', (select count(distinct q) from unnest(v_todos) q), 'con_horas', v_horas, 'ids', to_jsonb(v_asig));
end $function$
;

CREATE OR REPLACE FUNCTION public.nom_asig_recurso_aplicar(p_id bigint)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.nom_asignacion_recursos; a public.nom_asignaciones; f date; v numeric; v_id bigint; v_l bigint; l public.cul_lotes; v_ej boolean; c public.cul_costos;
begin
  select * into r from public.nom_asignacion_recursos where id = p_id; a := public.nom_asig_int(r.asignacion_id); select * into r from public.nom_asignacion_recursos where id = p_id for update;
  if r.estado <> 'ASIGNADO' then raise exception 'Ese recurso ya está %.', lower(r.estado); end if;
  if r.avi_insumo_id is not null then
    perform public.avi_exige(a.organizacion_id); f := public.avi_fecha_int(a.localidad_id, a.fecha); select g.es_ejemplo or coalesce((select es_ejemplo from public.avi_lotes where id = a.avi_lote_id), false) into v_ej from public.avi_galpones g where g.id = a.galpon_id;
    if v_ej <> (select es_ejemplo from public.avi_insumos where id = r.avi_insumo_id) then raise exception '%', case when v_ej then 'El galpón o el lote es de ejemplo: usa los productos de ejemplo para no tocar tu inventario.' else 'Ese producto es de ejemplo: elige uno de tu inventario.' end; end if;
    v := -public.avi_mov_int(a.localidad_id, r.avi_insumo_id, f, 'USO', -r.cantidad, null, jsonb_build_object('lote', a.avi_lote_id, 'galpon', a.galpon_id, 'nota', left('KARDEX DE ACTIVIDADES No. ' || a.numero || ' · ' || upper(a.actividad), 200)));
    v_id := currval(pg_get_serial_sequence('public.avi_movs', 'id')); update public.nom_asignacion_recursos set estado = 'APLICADO', valor = v, avi_mov_id = v_id where id = r.id;
  elsif r.cul_insumo_id is not null then
    if a.cul_lote_id is null then raise exception 'El consumo se carga a un lote: la asignación no tiene lote.'; end if;
    l := public.cul_lote_int(a.cul_lote_id); f := public.cul_fecha(a.fecha); if f < l.fecha_siembra then raise exception 'El lote % se sembró el %.', l.codigo, to_char(l.fecha_siembra, 'DD/MM/YYYY'); end if;
    -- Cada consumo es una labor hecha del lote: así lleva su propia póliza y se puede anular sola.
    v_l := public.cul_labor_agregar(l.id, jsonb_build_object('nombre', left('KARDEX No. ' || a.numero || ' · ' || a.actividad, 200), 'fecha', f)); update public.cul_labores set estado = 'HECHA', fecha_hecha = f, observaciones = 'CONSUMO DEL KARDEX DE ACTIVIDADES' where id = v_l;
    v_id := public.cul_costo_int(l, f, null, 'INSUMOS', left('KARDEX No. ' || a.numero || ' · ' || r.descripcion, 250), null, 'LABOR', v_l, null, r.cul_insumo_id, r.cul_bodega_id, r.cantidad); select * into c from public.cul_costos where id = v_id; v := c.valor;
    update public.nom_asignacion_recursos set estado = 'APLICADO', valor = v, cul_labor_id = v_l, cul_costo_id = v_id where id = r.id;
  else raise exception 'Los equipos y las herramientas no se descuentan de existencias.'; end if;
  return v;
end $function$
;

CREATE OR REPLACE FUNCTION public.nom_tarea_guardar(p_id bigint, p_localidad bigint, p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_org bigint; v_hoy date := (now() at time zone 'America/Guatemala')::date; t public.nom_tareas; a jsonb; v_id bigint; v_n integer;
begin
  if p_id is not null then select * into t from public.nom_tareas where id = p_id for update; if t.id is null then raise exception 'La actividad no existe.'; end if; p_localidad := t.localidad_id; end if;
  select organizacion_id into v_org from public.localidades where id = p_localidad; perform public.nom_marcaje_permiso(v_org);
  -- Lo que ya pasó se crea con la definición anterior, antes de cambiarla.
  if p_id is not null then perform public.nom_tareas_generar_int(p_localidad, v_hoy - 1, p_id); end if;
  t.nombre := btrim(coalesce(p->>'nombre', '')); if length(t.nombre) < 3 then raise exception 'Escribe el nombre de la actividad.'; end if;
  t.descripcion := nullif(btrim(p->>'descripcion'), ''); t.modulo_id := (p->>'modulo_id')::bigint; t.prioridad := coalesce(p->>'prioridad', 'NORMAL');
  if p ? 'tipo_actividad_id' then t.tipo_actividad_id := (p->>'tipo_actividad_id')::bigint; end if;
  if t.tipo_actividad_id is not null and not exists (select 1 from public.nom_tarea_tipos where id = t.tipo_actividad_id and localidad_id = p_localidad) then raise exception 'El tipo de actividad es de otra empresa.'; end if; t.frecuencia := p->>'frecuencia';
  if t.frecuencia is null then raise exception 'Elige el tipo de actividad.'; end if;
  t.cada := coalesce((p->>'cada')::integer, 1); t.unidad := coalesce(p->>'unidad', 'SEMANAS'); t.hora_inicio := (p->>'hora_inicio')::time; t.hora_fin := null; t.dias_semana := null; t.dia_mes := null;
  t.desde := (p->>'desde')::date; t.hasta := (p->>'hasta')::date; t.dias_registro := coalesce((p->>'dias_registro')::integer, 0); t.no_habil := coalesce(p->>'no_habil', 'OMITIR'); t.duracion_min := (p->>'duracion_min')::integer; t.activo := coalesce((p->>'activo')::boolean, true);
  if t.desde is null then raise exception 'Elige desde qué fecha se realiza.'; end if; if t.hasta < t.desde then raise exception 'La fecha final no puede ser anterior a la inicial.'; end if;
  if t.cada not between 1 and 366 then raise exception 'Revisa cada cuánto se repite.'; end if;
  if t.dias_registro not between 0 and 60 then raise exception 'Los días para registrarla van de 0 a 60.'; end if;
  if t.duracion_min not between 1 and 1440 then raise exception 'La duración va de 1 a 1,440 minutos.'; end if;
  if t.frecuencia = 'POR HORAS' then t.hora_fin := (p->>'hora_fin')::time;
    if t.hora_inicio is null or t.hora_fin is null or t.hora_fin < t.hora_inicio then raise exception 'Escribe la primera y la última hora del día.'; end if; if t.cada > 23 then raise exception 'Cada cuántas horas: de 1 a 23.'; end if;
  elsif t.frecuencia = 'SEMANAL' then select array_agg(distinct x::integer order by x::integer) into t.dias_semana from jsonb_array_elements_text(coalesce(p->'dias_semana', '[]'::jsonb)) x where x::integer between 1 and 7;
    if t.dias_semana is null then raise exception 'Elige al menos un día de la semana.'; end if;
  elsif t.frecuencia = 'MENSUAL' then t.dia_mes := (p->>'dia_mes')::integer; if t.dia_mes is null or t.dia_mes not between 1 and 31 then raise exception 'Elige el día del mes (1 a 31).'; end if;
  elsif t.frecuencia = 'UNA VEZ' then t.cada := 1; t.hasta := t.desde; end if;
  if jsonb_array_length(coalesce(p->'alcances', '[]'::jsonb)) = 0 then raise exception 'Indica a quién le toca la actividad.'; end if;
  if t.modulo_id is not null and not exists (select 1 from public.modulos_sistema where id = t.modulo_id) then raise exception 'El sistema no existe.'; end if;
  -- Lugar: con registros ya marcados no cambia, para que la historia de cada invernadero, galpón o lote se conserve.
  if p_id is not null and (t.invernadero_id, t.cul_lote_id, t.galpon_id, t.avi_lote_id) is distinct from ((p->>'invernadero_id')::bigint, (p->>'cul_lote_id')::bigint, (p->>'galpon_id')::bigint, (p->>'avi_lote_id')::bigint)
    and num_nonnulls(t.invernadero_id, t.cul_lote_id, t.galpon_id, t.avi_lote_id) > 0 and exists (select 1 from public.nom_tarea_registros where tarea_id = p_id and estado <> 'PENDIENTE') then raise exception 'Esta actividad ya tiene registros en su lugar. Cópiala como nueva para llevarla a otro.'; end if;
  t.invernadero_id := (p->>'invernadero_id')::bigint; t.cul_lote_id := (p->>'cul_lote_id')::bigint; t.galpon_id := (p->>'galpon_id')::bigint; t.avi_lote_id := (p->>'avi_lote_id')::bigint;
  if num_nonnulls(t.invernadero_id, t.cul_lote_id) > 0 and num_nonnulls(t.galpon_id, t.avi_lote_id) > 0 then raise exception 'Elige el lugar del cultivo o el de la avícola, no los dos.'; end if;
  select string_agg(q.x, ' · ' order by q.n), count(*) into t.lugar, v_n from (
    select 1 n, 'Invernadero ' || codigo || ' · ' || nombre x from public.cul_invernaderos where id = t.invernadero_id and localidad_id = p_localidad union all select 2, 'Galpón ' || codigo || ' · ' || nombre from public.avi_galpones where id = t.galpon_id and localidad_id = p_localidad
    union all select 3, 'Lote ' || codigo from public.cul_lotes where id = t.cul_lote_id and localidad_id = p_localidad union all select 3, 'Lote ' || codigo from public.avi_lotes where id = t.avi_lote_id and localidad_id = p_localidad) q;
  if v_n <> num_nonnulls(t.invernadero_id, t.cul_lote_id, t.galpon_id, t.avi_lote_id) then raise exception 'El invernadero, el galpón o el lote es de otra empresa.'; end if;
  if p_id is null then
    perform pg_advisory_xact_lock(hashtextextended('nom_tareas', p_localidad));
    insert into public.nom_tareas (organizacion_id, localidad_id, codigo, nombre, descripcion, modulo_id, tipo_actividad_id, prioridad, frecuencia, cada, unidad, hora_inicio, hora_fin, dias_semana, dia_mes, desde, hasta, dias_registro, no_habil, duracion_min, activo, invernadero_id, cul_lote_id, galpon_id, avi_lote_id, lugar)
    values (v_org, p_localidad, (select coalesce(max(codigo), 0) + 1 from public.nom_tareas where localidad_id = p_localidad), t.nombre, t.descripcion, t.modulo_id, t.tipo_actividad_id, t.prioridad, t.frecuencia, t.cada, t.unidad, t.hora_inicio, t.hora_fin, t.dias_semana, t.dia_mes, t.desde, t.hasta, t.dias_registro, t.no_habil, t.duracion_min, t.activo, t.invernadero_id, t.cul_lote_id, t.galpon_id, t.avi_lote_id, t.lugar) returning id into v_id;
  else
    v_id := p_id;
    update public.nom_tareas set nombre = t.nombre, descripcion = t.descripcion, modulo_id = t.modulo_id, tipo_actividad_id = t.tipo_actividad_id, prioridad = t.prioridad, frecuencia = t.frecuencia, cada = t.cada, unidad = t.unidad, hora_inicio = t.hora_inicio, hora_fin = t.hora_fin, dias_semana = t.dias_semana, dia_mes = t.dia_mes,
      desde = t.desde, hasta = t.hasta, dias_registro = t.dias_registro, no_habil = t.no_habil, duracion_min = t.duracion_min, activo = t.activo, invernadero_id = t.invernadero_id, cul_lote_id = t.cul_lote_id, galpon_id = t.galpon_id, avi_lote_id = t.avi_lote_id, lugar = t.lugar, generada_hasta = v_hoy where id = v_id;
    delete from public.nom_tarea_alcances where tarea_id = v_id;
    delete from public.nom_tarea_registros where tarea_id = v_id and fecha >= v_hoy and estado = 'PENDIENTE' and observacion is null and historia = '[]'::jsonb;
  end if;
  for a in select * from jsonb_array_elements(p->'alcances') loop
    if exists (select 1 from public.nom_tipos_empleado x where x.id = (a->>'tipo_empleado_id')::bigint and x.localidad_id <> p_localidad) or exists (select 1 from public.nom_departamentos x where x.id = (a->>'departamento_id')::bigint and x.localidad_id <> p_localidad)
      or exists (select 1 from public.nom_puestos x where x.id = (a->>'puesto_id')::bigint and x.localidad_id <> p_localidad) or exists (select 1 from public.sucursales x where x.id = (a->>'sucursal_id')::bigint and x.localidad_id <> p_localidad) or exists (select 1 from public.nom_empleados x where x.id = (a->>'empleado_id')::bigint and x.localidad_id <> p_localidad) then raise exception 'El tipo, el área, el puesto, la sucursal o el empleado es de otra empresa.'; end if;
    insert into public.nom_tarea_alcances (organizacion_id, localidad_id, tarea_id, tipo_empleado_id, departamento_id, puesto_id, sucursal_id, empleado_id) values (v_org, p_localidad, v_id, (a->>'tipo_empleado_id')::bigint, (a->>'departamento_id')::bigint, (a->>'puesto_id')::bigint, (a->>'sucursal_id')::bigint, (a->>'empleado_id')::bigint);
  end loop;
  perform public.nom_tareas_generar_int(p_localidad, v_hoy, v_id);
  return v_id;
end $function$
;

CREATE OR REPLACE FUNCTION public.nom_tarea_tipos_base()
 RETURNS TABLE(orden integer, negocio text, grupo text, nombre text, descripcion text)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  values
    (1, 'AVÍCOLA', 'PRODUCCIÓN DE HUEVOS', 'Cría y recría de ponedoras', 'Levante de la pollita desde el día 1 hasta la entrada a postura: peso uniforme, desarrollo óseo, vacunas e iluminación.'),
    (2, 'AVÍCOLA', 'PRODUCCIÓN DE HUEVOS', 'Postura en jaula', 'Sistema intensivo: alta densidad, control del ambiente del galpón, conversión de alimento y recolección frecuente.'),
    (3, 'AVÍCOLA', 'PRODUCCIÓN DE HUEVOS', 'Postura en piso', 'Aves sobre cama de viruta, aserrín o cascarilla con nidales, con su manejo sanitario propio.'),
    (4, 'AVÍCOLA', 'PRODUCCIÓN DE HUEVOS', 'Pastoreo o semiintensivo', 'Refugio con salida a áreas verdes: menos aves por área y más cuidado del clima y la sanidad.'),
    (5, 'AVÍCOLA', 'PRODUCCIÓN DE HUEVOS', 'Clasificación y empaque de huevo', 'Limpieza, ovoscopía, clasificación por peso, empaque y transporte higiénico.'),
    (6, 'AVÍCOLA', 'OTRAS ACTIVIDADES CON GALLINAS', 'Reproducción e incubación', 'Manejo de reproductoras y planta incubadora para obtener pollitos de un día.'),
    (7, 'AVÍCOLA', 'OTRAS ACTIVIDADES CON GALLINAS', 'Engorde o pollo de carne', 'Ciclos cortos orientados a ganar peso rápido y a su procesamiento.'),
    (8, 'AVÍCOLA', 'OTRAS ACTIVIDADES CON GALLINAS', 'Doble propósito y traspatio', 'Producción familiar o comunitaria de carne y huevo con razas rústicas o criollas.'),
    (9, 'AVÍCOLA', 'OTRAS ACTIVIDADES CON GALLINAS', 'Líneas alternativas u ornamentales', 'Razas de exhibición, ecológicas o de nicho, según la demanda.'),
    (10, 'AVÍCOLA', 'ALIMENTO BALANCEADO', 'Formulación por etapa', 'Dietas de inicio, crecimiento, prepostura y postura: energía, proteína, aminoácidos y calcio.'),
    (11, 'AVÍCOLA', 'ALIMENTO BALANCEADO', 'Materias primas del alimento', 'Recepción, secado, almacenamiento y análisis de granos y proteínas; control de humedad y micotoxinas.'),
    (12, 'AVÍCOLA', 'ALIMENTO BALANCEADO', 'Molienda, mezclado y peletizado', 'Tamaño de partícula, mezcla homogénea con premezclas y peletizado o migajado.'),
    (13, 'AVÍCOLA', 'ESQUEMAS DE NEGOCIO DEL ALIMENTO', 'Integración vertical', 'La empresa produce el alimento de sus propias granjas.'),
    (14, 'AVÍCOLA', 'ESQUEMAS DE NEGOCIO DEL ALIMENTO', 'Planta comercial', 'Venta de alimento a terceros en sacos o a granel.'),
    (15, 'AVÍCOLA', 'ESQUEMAS DE NEGOCIO DEL ALIMENTO', 'Automezcla en granja', 'Preparación en la granja con bases o núcleos comerciales para bajar el costo de transporte.'),
    (16, 'CULTIVO', 'PLANIFICACIÓN Y PREPARACIÓN DEL TERRENO', 'Selección de variedad y sistema', 'Variedades determinadas para campo abierto o indeterminadas para invernadero.'),
    (17, 'CULTIVO', 'PLANIFICACIÓN Y PREPARACIÓN DEL TERRENO', 'Análisis y corrección de suelo', 'Textura, drenaje y pH; ajuste con cal, materia orgánica o fertilización de base.'),
    (18, 'CULTIVO', 'PLANIFICACIÓN Y PREPARACIÓN DEL TERRENO', 'Labranza y encamado', 'Arado, formación de camas o surcos, cinta de goteo y acolchado.'),
    (19, 'CULTIVO', 'PLANIFICACIÓN Y PREPARACIÓN DEL TERRENO', 'Acondicionamiento de estructura', 'Limpieza, desinfección y revisión de mallas y plásticos de invernaderos y macrotúneles.'),
    (20, 'CULTIVO', 'PLÁNTULA Y TRASPLANTE', 'Plántula en bandeja o pilón', 'Siembra en sustrato ligero, con humedad y luz controladas hasta el tamaño de trasplante.'),
    (21, 'CULTIVO', 'PLÁNTULA Y TRASPLANTE', 'Trasplante', 'Siembra definitiva en cama o surco con la distancia que pide la densidad y el riego.'),
    (22, 'CULTIVO', 'LABORES CULTURALES', 'Tutorado y amarre', 'Guiar la planta con estacas e hilaza, o con tutores y ganchos en invernadero.'),
    (23, 'CULTIVO', 'LABORES CULTURALES', 'Podas', 'Quitar brotes, formar a uno o dos ejes y deshojar para ventilar.'),
    (24, 'CULTIVO', 'LABORES CULTURALES', 'Control de malezas', 'Deshierbe manual o mecánico, además del acolchado.'),
    (25, 'CULTIVO', 'LABORES CULTURALES', 'Manejo de racimos y flores', 'Polinización, raleo y ajuste de flores y frutos para lograr un calibre uniforme.'),
    (26, 'CULTIVO', 'RIEGO Y NUTRICIÓN', 'Riego', 'Humedad constante sin encharcar, con láminas según la etapa y el clima.'),
    (27, 'CULTIVO', 'RIEGO Y NUTRICIÓN', 'Fertilización y fertirriego', 'Aporte fraccionado de nitrógeno, fósforo, potasio y micronutrientes como calcio y boro.'),
    (28, 'CULTIVO', 'MANEJO FITOSANITARIO', 'Monitoreo de plagas y enfermedades', 'Revisión periódica de hojas, envés, tallos, frutos y trampas.'),
    (29, 'CULTIVO', 'MANEJO FITOSANITARIO', 'Prevención y control', 'Medidas culturales, trampas, exclusión física y aplicaciones dirigidas.'),
    (30, 'CULTIVO', 'COSECHA Y POSCOSECHA', 'Corte', 'Recolección escalonada según la madurez que pide el mercado.'),
    (31, 'CULTIVO', 'COSECHA Y POSCOSECHA', 'Selección y empaque', 'Clasificación por calibre, sanidad y defectos; limpieza y empaque en cajas ventiladas.'),
    (32, 'CULTIVO', 'COSECHA Y POSCOSECHA', 'Almacenamiento y transporte', 'Traslado rápido con ventilación o cadena de frío.'),
    (33, 'CULTIVO', 'CIERRE DE CICLO Y REGISTROS', 'Limpieza de residuos', 'Retiro y manejo sanitario de rastrojos para cortar el ciclo de las plagas.'),
    (34, 'CULTIVO', 'CIERRE DE CICLO Y REGISTROS', 'Bitácora', 'Registro de fechas, insumos, jornales, rendimientos y costos para ajustar el siguiente ciclo.'),
    -- Los demás sistemas (script 778).
    (35, 'DISTRIBUCIÓN', 'PLANIFICACIÓN DE RUTAS', 'Programación de rutas', 'Orden de visitas, horarios y piloto de cada recorrido.'),
    (36, 'DISTRIBUCIÓN', 'PLANIFICACIÓN DE RUTAS', 'Preparación y carga del vehículo', 'Armado de pedidos, revisión contra documento y carga en orden de entrega.'),
    (37, 'DISTRIBUCIÓN', 'ENTREGA Y COBRO', 'Visita y entrega', 'Entrega del producto, firma de recibido y geolocalización del cliente.'),
    (38, 'DISTRIBUCIÓN', 'ENTREGA Y COBRO', 'Cobro en ruta', 'Efectivo, cheques y contraseñas de pago recibidos del cliente.'),
    (39, 'DISTRIBUCIÓN', 'ENTREGA Y COBRO', 'Devoluciones y rechazos', 'Producto que regresa, su motivo y su reingreso a bodega.'),
    (40, 'DISTRIBUCIÓN', 'VEHÍCULOS', 'Revisión diaria del vehículo', 'Llantas, frenos, luces, niveles y papeles antes de salir.'),
    (41, 'DISTRIBUCIÓN', 'VEHÍCULOS', 'Combustible y mantenimiento', 'Cargas de combustible, servicios programados y reparaciones.'),
    (42, 'DISTRIBUCIÓN', 'CIERRE DE RUTA', 'Liquidación de ruta', 'Cuadre de entregas, cobros, gastos y kilómetros recorridos.'),
    (43, 'DISTRIBUCIÓN', 'CIERRE DE RUTA', 'Entrega de documentos', 'Facturas firmadas, contraseñas y boletas que recibe la oficina.'),
    (44, 'CRÉDITOS', 'ATENCIÓN AL ASOCIADO', 'Ingreso de asociados', 'Requisitos, expediente, aportación inicial y beneficiarios.'),
    (45, 'CRÉDITOS', 'ATENCIÓN AL ASOCIADO', 'Ahorros y aportaciones', 'Depósitos, retiros y actualización de libretas o estados de cuenta.'),
    (46, 'CRÉDITOS', 'OTORGAMIENTO', 'Recepción de solicitudes', 'Papelería, destino del crédito y garantías ofrecidas.'),
    (47, 'CRÉDITOS', 'OTORGAMIENTO', 'Análisis y visita', 'Capacidad de pago, referencias y verificación del domicilio o negocio.'),
    (48, 'CRÉDITOS', 'OTORGAMIENTO', 'Aprobación y desembolso', 'Resolución, contrato, pagaré y entrega de los fondos.'),
    (49, 'CRÉDITOS', 'RECUPERACIÓN', 'Recordatorio de cuotas', 'Llamadas y mensajes antes de la fecha de pago.'),
    (50, 'CRÉDITOS', 'RECUPERACIÓN', 'Gestión de mora', 'Visitas, convenios de pago y traslado a cobro legal.'),
    (51, 'CRÉDITOS', 'CONTROL DE CARTERA', 'Cuadre de caja y recibos', 'Recibos del día contra efectivo, cheques y depósitos.'),
    (52, 'CRÉDITOS', 'CONTROL DE CARTERA', 'Revisión de expedientes', 'Documentos vencidos, garantías y firmas pendientes.'),
    (53, 'LOTIFICACIONES', 'PROYECTO Y OBRA', 'Trazo y urbanización', 'Medición de lotes, calles, drenajes y servicios.'),
    (54, 'LOTIFICACIONES', 'PROYECTO Y OBRA', 'Mantenimiento de áreas comunes', 'Limpieza, jardines, garita y alumbrado.'),
    (55, 'LOTIFICACIONES', 'VENTA DE LOTES', 'Atención y visitas al proyecto', 'Interesados, recorrido por los lotes y propuesta de compra.'),
    (56, 'LOTIFICACIONES', 'VENTA DE LOTES', 'Contratos y expedientes', 'Papelería del cliente, contrato, plan de pagos y trámite del banco.'),
    (57, 'LOTIFICACIONES', 'COBROS', 'Cobro de cuotas', 'Recibos, depósitos y recordatorios de pago.'),
    (58, 'LOTIFICACIONES', 'COBROS', 'Gestión de mora', 'Avisos, convenios y seguimiento de cuotas atrasadas.'),
    (59, 'LOTIFICACIONES', 'SERVICIOS', 'Lectura de contadores', 'Toma de lecturas de agua y revisión de consumos fuera de lo normal.'),
    (60, 'LOTIFICACIONES', 'SERVICIOS', 'Corte y reconexión', 'Órdenes de corte, reconexión y reparación de fugas.'),
    (61, 'HOSPITAL', 'ATENCIÓN AL PACIENTE', 'Admisión y egreso', 'Registro, asignación de cama, documentos de ingreso y salida.'),
    (62, 'HOSPITAL', 'ATENCIÓN AL PACIENTE', 'Rondas de enfermería', 'Signos vitales, medicación y notas por turno.'),
    (63, 'HOSPITAL', 'ATENCIÓN AL PACIENTE', 'Alimentación de pacientes', 'Dietas indicadas, entrega y registro de lo consumido.'),
    (64, 'HOSPITAL', 'QUIRÓFANO Y EQUIPO', 'Preparación de quirófano', 'Programación, insumos y lista de verificación antes de la cirugía.'),
    (65, 'HOSPITAL', 'QUIRÓFANO Y EQUIPO', 'Esterilización de instrumental', 'Lavado, empaque, ciclo y control de vencimiento.'),
    (66, 'HOSPITAL', 'QUIRÓFANO Y EQUIPO', 'Mantenimiento de equipo médico', 'Revisión, calibración y reporte de fallas.'),
    (67, 'HOSPITAL', 'LIMPIEZA Y BIOSEGURIDAD', 'Desinfección de áreas', 'Habitaciones, quirófanos y áreas comunes según su frecuencia.'),
    (68, 'HOSPITAL', 'LIMPIEZA Y BIOSEGURIDAD', 'Desechos hospitalarios', 'Separación, almacenaje y entrega al recolector autorizado.'),
    (69, 'HOSPITAL', 'FARMACIA Y APOYO', 'Despacho y control de medicamentos', 'Recetas, existencias, vencimientos y controlados.'),
    (70, 'HOSPITAL', 'FARMACIA Y APOYO', 'Muestras y resultados', 'Toma, identificación, traslado y entrega de resultados.'),
    (71, 'HOSPITAL', 'ADMINISTRACIÓN HOSPITALARIA', 'Cuentas y aseguradoras', 'Cargos del paciente, autorizaciones y reclamos.'),
    (72, 'CLÍNICAS', 'ATENCIÓN AL PACIENTE', 'Agenda y confirmación de citas', 'Programación, recordatorio y lista de espera.'),
    (73, 'CLÍNICAS', 'ATENCIÓN AL PACIENTE', 'Recepción y signos vitales', 'Ingreso del paciente, datos y toma de signos.'),
    (74, 'CLÍNICAS', 'ATENCIÓN AL PACIENTE', 'Consulta y seguimiento', 'Expediente, receta, controles y próxima cita.'),
    (75, 'CLÍNICAS', 'APOYO CLÍNICO', 'Vacunación', 'Aplicación, registro del lote y cadena de frío.'),
    (76, 'CLÍNICAS', 'APOYO CLÍNICO', 'Insumos y medicamentos', 'Existencias, vencimientos y pedidos.'),
    (77, 'CLÍNICAS', 'LIMPIEZA Y EQUIPO', 'Limpieza de consultorios', 'Desinfección entre pacientes y al cierre del día.'),
    (78, 'CLÍNICAS', 'LIMPIEZA Y EQUIPO', 'Revisión de equipo', 'Funcionamiento, calibración y reporte de fallas.'),
    (79, 'CLÍNICAS', 'ADMINISTRACIÓN DE LA CLÍNICA', 'Cobros y cierre de caja', 'Pagos del día, documentos y cuadre.'),
    (80, 'ALMACENES', 'RECEPCIÓN Y UBICACIÓN', 'Recepción de mercadería', 'Descarga, conteo y revisión contra el documento.'),
    (81, 'ALMACENES', 'RECEPCIÓN Y UBICACIÓN', 'Ubicación en estantería', 'Traslado de la mercadería a su lugar y registro.'),
    (82, 'ALMACENES', 'PREPARACIÓN DE PEDIDOS', 'Recolección de pedidos', 'Recorrido por las ubicaciones y lectura de códigos.'),
    (83, 'ALMACENES', 'PREPARACIÓN DE PEDIDOS', 'Empaque y etiquetado', 'Caja, sello, etiqueta y peso del pedido.'),
    (84, 'ALMACENES', 'DESPACHO Y TRANSPORTE', 'Carga de vehículos', 'Acomodo, conteo y cierre del embarque.'),
    (85, 'ALMACENES', 'DESPACHO Y TRANSPORTE', 'Entrega y recolección', 'Ruta, firma de quien recibe y fotografías.'),
    (86, 'ALMACENES', 'CONTROL DE EXISTENCIAS', 'Conteo físico o cíclico', 'Conteo por ubicación y revisión de diferencias.'),
    (87, 'ALMACENES', 'CONTROL DE EXISTENCIAS', 'Reabastecimiento', 'Traslado de la reserva a la zona de recolección.'),
    (88, 'ALMACENES', 'ORDEN Y EQUIPO', 'Limpieza y orden del almacén', 'Pasillos, andenes y zona de despacho.'),
    (89, 'ALMACENES', 'ORDEN Y EQUIPO', 'Revisión de montacargas y equipo', 'Batería, llantas, frenos y reporte de fallas.')
$function$
;

-- ---------- 2. Datos ----------
create or replace function pg_temp.galpon(t text) returns text language plpgsql immutable as $f$
declare p text[]; v text := t;
begin
  if t is null or t !~* '\mnaves?\M' then return t; end if;
  foreach p slice 1 in array array[
    ['DE LA NAVE VACÍA','DEL GALPÓN VACÍO'],['DE LA NAVE','DEL GALPÓN'],['A LA NAVE','AL GALPÓN'],['TODA LA NAVE','TODO EL GALPÓN'],['LA NAVE','EL GALPÓN'],['LAS NAVES','LOS GALPONES'],['LOS NAVES','LOS GALPONES'],['UNA NAVE','UN GALPÓN'],['NAVES','GALPONES'],['NAVE','GALPÓN'],
    ['de la nave vacía','del galpón vacío'],['de la nave','del galpón'],['a la nave','al galpón'],['toda la nave','todo el galpón'],['la nave','el galpón'],['las naves','los galpones'],['los naves','los galpones'],['una nave','un galpón'],['naves','galpones'],['nave','galpón'],['Nave limpia, desinfectada','Galpón limpio, desinfectado'],['Naves','Galpones'],['Nave','Galpón']] loop
    v := regexp_replace(v, '\m' || p[1] || '\M', p[2], 'g');
  end loop;
  return v;
end $f$;
do $$
declare r record;
begin
  for r in select * from (values ('avi_atendidos','nota'),('avi_aves','motivo'),('avi_calidad_documentos','accion'),('avi_calidad_documentos','nombre'),('avi_calidad_documentos','puntos'),('avi_calidad_formatos','instruccion'),('avi_calidad_formatos','nombre'),('avi_calidad_formatos','puntos'),
    ('avi_cuentas','concepto'),('avi_documentos','rubro'),('avi_enfermedades','manejo'),('avi_fotos','nota'),('avi_galpones','nombre'),('avi_jornadas','actividad'),('avi_movs','nota'),('avi_procesos','nombre'),('avi_procesos','puntos'),('avi_registros','puntos'),
    ('nom_novedades','descripcion'),('nom_puestos','nombre'),('nom_tipos_empleado','nombre'),('nom_tarea_tipos','descripcion')) x(t, c)
  loop
    execute format('update public.%I set %I = pg_temp.galpon(%I::text)::%s where %I::text ~* ''\mnaves?\M''', r.t, r.c, r.c,
      (select format_type(a.atttypid, null) from pg_attribute a where a.attrelid = ('public.' || r.t)::regclass and a.attname = r.c), r.c);
  end loop;
end $$;
update public.nom_tareas set lugar = pg_temp.galpon(lugar) where lugar ~ '^Nave ';
update public.opciones_sistema set nombre = pg_temp.galpon(nombre), subgrupo = pg_temp.galpon(subgrupo) where clave like 'avi-%' and (nombre ~* '\mnaves?\M' or subgrupo ~* '\mnaves?\M');

-- ---------- 3. Nombre del sistema de Nóminas ----------
update public.modulos_sistema set descripcion = 'NÓMINAS, PLANILLAS Y RRHH' where siglas = 'NOM';
notify pgrst, 'reload schema';
