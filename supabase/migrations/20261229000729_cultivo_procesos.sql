-- 729 · Cultivo de Tomate: procesos y reglas. Necesita el 728. Se puede repetir.
--   Lote con su calendario de labores · labores con insumos del inventario · aplicaciones con carencia que bloquean el corte ·
--   cortes, tarimas y embarques con requisitos · costos, ventas, cierre y contabilización mensual.

do $$ begin if to_regclass('public.cul_documentos') is not null then raise exception 'El script 730 del cultivo ya está instalado y es más nuevo: el 729 no se repite.'; end if; end $$;
create or replace function public.cul_exige(p_org bigint) returns void language plpgsql stable security definer set search_path = '' as $f$
begin
  if p_org is null then raise exception 'El registro no existe.'; end if;
  if not (p_org = any (public.cul_editables())) then raise exception 'No tienes permiso para operar el cultivo en esta organización.'; end if;
end;
$f$;
create or replace function public.cul_hoy() returns date language sql stable set search_path = '' as $f$ select (now() at time zone 'America/Guatemala')::date $f$;
create or replace function public.cul_fecha(p date) returns date language plpgsql stable set search_path = '' as $f$
begin
  if p is null then raise exception 'Escribe la fecha.'; end if;
  if p > public.cul_hoy() then raise exception 'La fecha no puede ser posterior a hoy.'; end if;
  return p;
end;
$f$;
-- Lote activo de una organización que la persona puede editar.
create or replace function public.cul_lote_int(p_id bigint) returns public.cul_lotes language plpgsql security definer set search_path = '' as $f$
declare l public.cul_lotes;
begin
  select * into l from public.cul_lotes where id = p_id for update;
  perform public.cul_exige(l.organizacion_id);
  if l.estado <> 'ACTIVO' then raise exception 'El lote % está %.', l.codigo, lower(l.estado); end if;
  return l;
end;
$f$;
-- Etapa (1 a 8) que corresponde a una fecha. Sin trasplante confirmado no pasa de la 3.
create or replace function public.cul_etapa_de(p_lote bigint, p_fecha date) returns integer language sql stable security definer set search_path = '' as $f$
  select case when l.trasplante_real is null then least(e.n, 3) else e.n end from public.cul_lotes l,
    lateral (select coalesce(max(x.numero), 1) n from public.cul_etapas x where x.localidad_id = l.localidad_id and x.numero > 1 and x.dia_inicio <= p_fecha - coalesce(l.trasplante_real, l.fecha_trasplante)) e where l.id = p_lote;
$f$;

-- ---------- Catálogos base ----------
create or replace function public.cul_catalogos_base(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); n integer := 0; k integer;
begin
  perform public.cul_exige(v_org);
  insert into public.cul_parametros (organizacion_id, localidad_id) values (v_org, p_loc) on conflict (localidad_id) do nothing; get diagnostics k = row_count; n := n + k;
  insert into public.cul_cuentas (organizacion_id, localidad_id, concepto) select v_org, p_loc, x from unnest(array['CULTIVO EN PROCESO', 'PRODUCTO COSECHADO', 'MANO DE OBRA', 'INSUMOS', 'MATERIAL DE SIEMBRA', 'FITOSANITARIOS', 'RIEGO Y ENERGÍA', 'DEPRECIACIÓN', 'EMPAQUE', 'TRANSPORTE', 'OTROS']) x on conflict (localidad_id, concepto) do nothing; get diagnostics k = row_count; n := n + k;
  insert into public.cul_etapas (organizacion_id, localidad_id, numero, nombre, corto, dia_inicio, dia_fin, temp_min, temp_max, ph_min, ph_max, hum_min, hum_max, presupuesto_m2)
  select v_org, p_loc, x.* from (values
    (1, 'ALMÁCIGO O ENRAIZAMIENTO', 'ALMÁCIGO', -35, -15, 18, 27, 5.5, 6.5, 75, 90, 2.80), (2, 'PREPARACIÓN DEL TERRENO', 'TERRENO', -15, 0, 10, 35, 6.0, 6.5, 40, 90, 7.60),
    (3, 'TRASPLANTE', 'TRASPLANTE', 0, 7, 15, 27, 6.0, 6.5, 60, 80, 1.80), (4, 'CRECIMIENTO VEGETATIVO', 'VEGETATIVO', 7, 35, 13, 30, 6.0, 6.5, 60, 75, 6.40),
    (5, 'FLORACIÓN Y CUAJADO', 'FLORACIÓN', 35, 50, 10, 35, 6.0, 6.5, 60, 75, 4.80), (6, 'FRUCTIFICACIÓN Y MADURACIÓN', 'FRUCTIFICACIÓN', 50, 85, 12, 32, 6.0, 6.5, 55, 75, 5.80),
    (7, 'COSECHA', 'COSECHA', 85, 120, 12, 32, 6.0, 6.5, 50, 75, 5.20), (8, 'POSCOSECHA Y ENVÍO', 'POSCOSECHA', 120, 127, 10, 27, 6.0, 6.5, 50, 95, 3.60)) x on conflict (localidad_id, numero) do nothing; get diagnostics k = row_count; n := n + k;
  if not exists (select 1 from public.cul_labores_base where localidad_id = p_loc) then
    insert into public.cul_labores_base (organizacion_id, localidad_id, etapa, ruta, dia, nombre, tipo) select v_org, p_loc, x.* from (values
      (1, 'SEMILLA', -35, 'SEMBRAR EN BANDEJAS CON SUSTRATO LIMPIO', 'LABOR'), (1, 'SEMILLA', -25, 'REVISAR GERMINACIÓN (7 A 14 DÍAS, 20 A 25 °C)', 'REVISIÓN'), (1, 'SEMILLA', -20, 'FERTILIZAR Y CLASIFICAR PLÁNTULAS', 'NUTRICIÓN'), (1, 'SEMILLA', -3, 'ENDURECER PLÁNTULAS: 3 A 6 HOJAS VERDADERAS', 'REVISIÓN'),
      (1, 'ESQUEJE', -30, 'ELEGIR PLANTA MADRE SANA Y LIBRE DE VIRUS', 'REVISIÓN'), (1, 'ESQUEJE', -30, 'CORTAR BROTES DE 10 A 15 CM CON HERRAMIENTA DESINFECTADA', 'LABOR'), (1, 'ESQUEJE', -30, 'APLICAR ENRAIZADOR Y SEMBRAR EN BANDEJA', 'LABOR'), (1, 'ESQUEJE', -22, 'REVISAR HUMEDAD Y RAÍZ EN EL MICROTÚNEL', 'REVISIÓN'), (1, 'ESQUEJE', -5, 'ACLIMATAR LOS PILONES', 'LABOR'),
      (2, 'AMBAS', -15, 'ANALIZAR EL SUELO Y PREPARAR CAMELLONES', 'LABOR'), (2, 'AMBAS', -12, 'CORREGIR PH Y APLICAR ENMIENDA', 'NUTRICIÓN'), (2, 'AMBAS', -10, 'INSTALAR CINTA DE RIEGO Y ACOLCHADO', 'LABOR'), (2, 'AMBAS', -3, 'PROBAR EL RIEGO Y DESINFECTAR', 'RIEGO'),
      (3, 'AMBAS', 0, 'TRASPLANTAR EN HORAS FRESCAS', 'TRASPLANTE'), (3, 'AMBAS', 1, 'RIEGO DE ASIENTO SIN ENCHARCAR', 'RIEGO'), (3, 'AMBAS', 5, 'REPONER PLANTAS PERDIDAS', 'LABOR'),
      (4, 'AMBAS', 10, 'COLOCAR TUTORES O RAFIA', 'LABOR'), (4, 'AMBAS', 14, 'PRIMERA PODA DE BROTES LATERALES', 'LABOR'), (4, 'AMBAS', 15, 'FERTIRRIEGO DE CRECIMIENTO', 'NUTRICIÓN'), (4, 'AMBAS', 21, 'SEGUNDA PODA Y DESHOJE BAJO', 'LABOR'), (4, 'AMBAS', 28, 'TERCERA PODA Y AMARRE', 'LABOR'), (4, 'AMBAS', 30, 'AJUSTAR FERTIRRIEGO SEGÚN ANÁLISIS', 'NUTRICIÓN'),
      (5, 'AMBAS', 35, 'FAVORECER LA POLINIZACIÓN', 'LABOR'), (5, 'AMBAS', 38, 'APLICAR CALCIO Y BORO', 'NUTRICIÓN'), (5, 'AMBAS', 42, 'DESPUNTAR RACIMOS', 'LABOR'), (5, 'AMBAS', 46, 'CONTAR RACIMOS Y CUAJADO', 'REVISIÓN'),
      (6, 'AMBAS', 52, 'ACLAREO DE FRUTOS', 'LABOR'), (6, 'AMBAS', 60, 'SUBIR POTASIO EN EL FERTIRRIEGO', 'NUTRICIÓN'), (6, 'AMBAS', 70, 'VIGILAR PUDRICIÓN APICAL', 'REVISIÓN'), (6, 'AMBAS', 80, 'ESTIMAR LA COSECHA Y AVISAR AL COMPRADOR', 'REVISIÓN'),
      (7, 'AMBAS', 85, 'PRIMER CORTE: REVISAR COLOR Y CARENCIA', 'COSECHA'), (7, 'AMBAS', 92, 'SEGUNDO CORTE', 'COSECHA'), (7, 'AMBAS', 99, 'TERCER CORTE', 'COSECHA'), (7, 'AMBAS', 106, 'CUARTO CORTE', 'COSECHA'), (7, 'AMBAS', 113, 'QUINTO CORTE', 'COSECHA'),
      (8, 'AMBAS', 120, 'PREENFRIAR Y CLASIFICAR', 'ENVÍO'), (8, 'AMBAS', 121, 'EMPACAR Y PALETIZAR', 'ENVÍO'), (8, 'AMBAS', 122, 'TRAMITAR CERTIFICADO FITOSANITARIO (MAGA)', 'ENVÍO'), (8, 'AMBAS', 123, 'EMITIR FACTURA Y DUCA', 'ENVÍO'), (8, 'AMBAS', 125, 'DESPACHAR EN TRANSPORTE REFRIGERADO', 'ENVÍO'), (8, 'AMBAS', 126, 'RETIRAR RASTROJO Y CERRAR EL LOTE', 'LABOR')) x; get diagnostics k = row_count; n := n + k;
  end if;
  insert into public.cul_variedades (organizacion_id, localidad_id, codigo, nombre, tipo, habito, densidad, rinde_campo, rinde_macro, rinde_inver, precio_kg)
  select v_org, p_loc, x.* from (values (1, 'MANZANO', 'MANZANO', 'INDETERMINADO', 2.2, 6.0, 9.5, 12.0, 6.00), (2, 'SALADETTE', 'SALADETTE', 'DETERMINADO', 2.4, 6.5, 9.0, 11.0, 5.00), (3, 'CHERRY', 'CHERRY', 'INDETERMINADO', 2.5, 3.0, 5.0, 7.0, 12.00)) x on conflict (localidad_id, codigo) do nothing; get diagnostics k = row_count; n := n + k;
  insert into public.cul_plagas (organizacion_id, localidad_id, codigo, nombre, tipo, umbral, unidad)
  select v_org, p_loc, x.* from (values (1, 'MOSCA BLANCA', 'PLAGA', 4, 'ADULTOS POR PLANTA'), (2, 'TRIPS', 'PLAGA', 3, 'POR FLOR'), (3, 'MINADOR', 'PLAGA', 3, 'MINAS POR HOJA'), (4, 'TIZÓN TARDÍO', 'ENFERMEDAD', 1, '% DE PLANTAS'), (5, 'TIZÓN TEMPRANO', 'ENFERMEDAD', 2, '% DE PLANTAS'), (6, 'VIROSIS', 'ENFERMEDAD', 1, '% DE PLANTAS'), (7, 'PUDRICIÓN APICAL', 'FISIOLÓGICO', 3, '% DE FRUTOS')) x on conflict (localidad_id, codigo) do nothing; get diagnostics k = row_count; n := n + k;
  if not exists (select 1 from public.cul_requisitos where localidad_id = p_loc) then
    insert into public.cul_requisitos (organizacion_id, localidad_id, destino, orden, documento) select v_org, p_loc, d.d, r.o, r.t
    from (values ('EL SALVADOR', 'C'), ('HONDURAS', 'C'), ('ESTADOS UNIDOS', 'N'), ('CANADÁ', 'N'), ('MERCADO LOCAL', 'L')) d(d, g)
    join (values ('CNL', 1, 'PRODUCTO PREENFRIADO Y CLASIFICADO'), ('CNL', 2, 'EMPACADO Y PALETIZADO'), ('CNL', 3, 'FACTURA'), ('CN', 4, 'CERTIFICADO FITOSANITARIO (MAGA)'), ('CN', 5, 'DUCA'), ('CN', 6, 'CARTA DE PORTE O DOCUMENTO DE TRANSPORTE'), ('CNL', 7, 'TRANSPORTE REFRIGERADO ASIGNADO'), ('N', 8, 'PERMISO Y REQUISITOS DEL PAÍS DE DESTINO')) r(g, o, t) on position(d.g in r.g) > 0; get diagnostics k = row_count; n := n + k;
  end if;
  return n;
end;
$f$;

-- ---------- Lotes ----------
create or replace function public.cul_fechas_int(p_lote bigint) returns void language sql security definer set search_path = '' as $f$
  update public.cul_labores b set fecha_plan = coalesce(l.trasplante_real, l.fecha_trasplante) + b.dia from public.cul_lotes l where l.id = p_lote and b.lote_id = l.id and b.dia is not null and b.estado = 'PENDIENTE' and b.fecha_plan <> coalesce(l.trasplante_real, l.fecha_trasplante) + b.dia;
$f$;
create or replace function public.cul_lote_guardar(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); l public.cul_lotes; v public.cul_variedades; g public.cul_parametros; v_dias integer; v_id bigint; v_n integer; v_s date := (p->>'fecha_siembra')::date; v_t date := (p->>'fecha_trasplante')::date; v_area numeric := (p->>'area_m2')::numeric; v_cod text := nullif(upper(trim(p->>'codigo')), '');
begin
  perform public.cul_exige(v_org);
  select * into g from public.cul_parametros where localidad_id = p_loc;
  if g.id is null or (select count(*) from public.cul_etapas where localidad_id = p_loc) <> 8 then raise exception 'Primero usa «Cargar catálogos base» para crear las etapas del cultivo.'; end if;
  select * into v from public.cul_variedades where id = (p->>'variedad_id')::bigint and localidad_id = p_loc; if v.id is null then raise exception 'Elige la variedad.'; end if;
  if p->>'finca_id' is null then raise exception 'Elige la finca.'; end if;
  if v_s is null then raise exception 'Escribe la fecha de siembra o de corte del esqueje.'; end if;
  if coalesce(v_area, 0) <= 0 then raise exception 'El área debe ser mayor que cero.'; end if;
  v_dias := case when p->>'ruta' = 'ESQUEJE' then g.dias_esqueje else g.dias_semilla end;
  v_t := coalesce(v_t, v_s + v_dias); if v_t <= v_s then raise exception 'El trasplante debe ser posterior a la siembra.'; end if;
  if p_id is null then
    perform pg_advisory_xact_lock(4900, p_loc::integer);
    if v_cod is null then
      select coalesce(max(substring(codigo from '^T' || to_char(v_s, 'YY') || '-(\d+)$')::integer), 0) + 1 into v_n from public.cul_lotes where localidad_id = p_loc; v_cod := 'T' || to_char(v_s, 'YY') || '-' || lpad(v_n::text, 2, '0');
    end if;
    if exists (select 1 from public.cul_lotes where localidad_id = p_loc and codigo = v_cod) then raise exception 'Ya existe el lote %.', v_cod; end if;
    insert into public.cul_lotes (organizacion_id, localidad_id, codigo, finca_id, variedad_id, ruta, sistema, area_m2, plantas, fecha_siembra, fecha_trasplante, destino, responsable, rendimiento_esperado, precio_esperado, presupuesto, observaciones)
    values (v_org, p_loc, v_cod, (p->>'finca_id')::bigint, v.id, p->>'ruta', p->>'sistema', v_area, coalesce(nullif((p->>'plantas')::numeric, 0), round(v_area * v.densidad))::integer, v_s, v_t, coalesce(nullif(p->>'destino', ''), 'MERCADO LOCAL'), nullif(p->>'responsable', ''),
      coalesce(nullif((p->>'rendimiento_esperado')::numeric, 0), round(v_area * case p->>'sistema' when 'CAMPO ABIERTO' then v.rinde_campo when 'MACROTÚNEL' then v.rinde_macro else v.rinde_inver end, 2)), coalesce(nullif((p->>'precio_esperado')::numeric, 0), v.precio_kg),
      coalesce(nullif((p->>'presupuesto')::numeric, 0), (select round(sum(presupuesto_m2) * v_area, 2) from public.cul_etapas where localidad_id = p_loc)), nullif(p->>'observaciones', '')) returning id into v_id;
    -- El almácigo sigue la fecha real de siembra; las demás labores siguen el trasplante.
    insert into public.cul_labores (organizacion_id, localidad_id, lote_id, etapa, nombre, tipo, dia, fecha_plan)
    select v_org, p_loc, v_id, b.etapa, b.nombre, b.tipo, case when b.etapa = 1 then greatest(b.dia, v_s - v_t) else b.dia end, v_t + case when b.etapa = 1 then greatest(b.dia, v_s - v_t) else b.dia end
    from public.cul_labores_base b where b.localidad_id = p_loc and b.activo and b.ruta in ('AMBAS', p->>'ruta') order by b.dia, b.id;
    return v_id;
  end if;
  l := public.cul_lote_int(p_id);
  if p->>'ruta' <> l.ruta then raise exception 'La forma de producción no cambia: anula el lote y crea otro.'; end if;
  if l.trasplante_real is not null and v_t <> l.fecha_trasplante then raise exception 'El trasplante ya se hizo: quita esa labor para cambiar la fecha.'; end if;
  update public.cul_lotes set codigo = coalesce(v_cod, codigo), finca_id = (p->>'finca_id')::bigint, variedad_id = v.id, sistema = p->>'sistema', area_m2 = v_area, plantas = coalesce((p->>'plantas')::numeric, plantas)::integer, fecha_siembra = v_s, fecha_trasplante = v_t, destino = coalesce(nullif(p->>'destino', ''), destino), responsable = nullif(p->>'responsable', ''),
    rendimiento_esperado = coalesce((p->>'rendimiento_esperado')::numeric, 0), precio_esperado = coalesce((p->>'precio_esperado')::numeric, 0), presupuesto = coalesce((p->>'presupuesto')::numeric, 0), observaciones = nullif(p->>'observaciones', '') where id = l.id;
  perform public.cul_fechas_int(l.id);
  return l.id;
end;
$f$;

-- ---------- Costos (con o sin salida del inventario) ----------
create or replace function public.cul_costo_int(l public.cul_lotes, p_fecha date, p_etapa integer, p_rubro text, p_desc text, p_valor numeric, p_origen text, p_labor bigint, p_aplic bigint, p_producto bigint, p_bodega bigint, p_cant numeric) returns bigint language plpgsql security definer set search_path = '' as $f$
declare r public.productos; v_e numeric; v_mov bigint; v_valor numeric := p_valor; v_id bigint; v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if p_producto is not null then
    select * into r from public.productos where id = p_producto and localidad_id = l.localidad_id; if r.id is null then raise exception 'El producto no es de la empresa.'; end if;
    if coalesce(p_cant, 0) <= 0 then raise exception 'Escribe la cantidad de %.', r.nombre; end if;
    if p_bodega is null then raise exception 'Elige la bodega de donde sale %.', r.nombre; end if;
    perform pg_advisory_xact_lock(4901, p_producto::integer);
    select coalesce(sum(cantidad), 0) into v_e from public.inventario_movimientos where producto_id = p_producto and bodega_id = p_bodega and localidad_id = l.localidad_id;
    if v_e < p_cant then raise exception 'No alcanza la existencia de %: hay % y se piden %.', r.nombre, trim_scale(v_e), trim_scale(p_cant); end if;
    insert into public.inventario_movimientos (organizacion_id, localidad_id, producto_id, bodega_id, fecha, cantidad, costo_unitario, origen, lote, usuario, documento_fisico, observaciones)
    values (l.organizacion_id, l.localidad_id, p_producto, p_bodega, p_fecha, -p_cant, coalesce(r.precio_costo, 0), 'DESPACHO', '', v_quien, 'CULTIVO ' || l.codigo, left('CONSUMO DEL LOTE ' || l.codigo || ' · ' || p_desc, 250)) returning id into v_mov;
    v_valor := round(p_cant * coalesce(r.precio_costo, 0), 2);
  end if;
  insert into public.cul_costos (organizacion_id, localidad_id, lote_id, etapa, fecha, rubro, descripcion, cantidad, valor, origen, labor_id, aplicacion_id, producto_id, inv_movimiento_id)
  values (l.organizacion_id, l.localidad_id, l.id, coalesce(p_etapa, public.cul_etapa_de(l.id, p_fecha)), p_fecha, p_rubro, left(coalesce(nullif(p_desc, ''), p_rubro), 250), p_cant, coalesce(v_valor, 0), p_origen, p_labor, p_aplic, p_producto, v_mov) returning id into v_id;
  return v_id;
end;
$f$;
create or replace function public.cul_costo_anular_int(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.cul_costos;
begin
  select * into c from public.cul_costos where id = p_id for update;
  if c.estado = 'ANULADO' then return; end if;
  if exists (select 1 from public.cul_contabilizaciones k join public.partidas p on p.id = k.partida_id and p.estado = 'VIGENTE' where k.id = c.contabilizacion_id) then raise exception 'El costo «%» ya está en una póliza vigente: anula primero la póliza en Contabilidad.', c.descripcion; end if;
  delete from public.inventario_movimientos where id = c.inv_movimiento_id;
  update public.cul_costos set estado = 'ANULADO', motivo_anulacion = p_motivo, inv_movimiento_id = null, contabilizacion_id = null where id = c.id;
end;
$f$;
-- Sin lote reparte el gasto entre los lotes activos según su área. Devuelve cuántos lotes lo recibieron.
create or replace function public.cul_costo_agregar(p_loc bigint, p jsonb) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); f date := public.cul_fecha((p->>'fecha')::date); v numeric := round((p->>'valor')::numeric, 2); l public.cul_lotes; v_area numeric; v_resto numeric; v_parte numeric; n integer := 0; t integer;
begin
  perform public.cul_exige(v_org);
  if p->>'lote_id' is not null then
    l := public.cul_lote_int((p->>'lote_id')::bigint); if l.localidad_id <> p_loc then raise exception 'El lote no es de la empresa.'; end if;
    if p->>'producto_id' is null and coalesce(v, 0) <= 0 then raise exception 'Escribe el valor.'; end if;
    perform public.cul_costo_int(l, f, null, p->>'rubro', p->>'descripcion', v, 'MANUAL', null, null, (p->>'producto_id')::bigint, (p->>'bodega_id')::bigint, (p->>'cantidad')::numeric);
    return 1;
  end if;
  if coalesce(v, 0) <= 0 then raise exception 'Escribe el valor que se reparte.'; end if;
  select sum(area_m2), count(*) into v_area, t from public.cul_lotes where localidad_id = p_loc and estado = 'ACTIVO' and not es_ejemplo and fecha_siembra <= f;
  if t = 0 then raise exception 'No hay lotes activos para repartir el gasto.'; end if;
  v_resto := v;
  for l in select * from public.cul_lotes where localidad_id = p_loc and estado = 'ACTIVO' and not es_ejemplo and fecha_siembra <= f order by id for update loop
    n := n + 1; v_parte := case when n = t then v_resto else round(v * l.area_m2 / v_area, 2) end; v_resto := v_resto - v_parte;
    perform public.cul_costo_int(l, f, null, p->>'rubro', coalesce(nullif(p->>'descripcion', ''), p->>'rubro') || ' (REPARTIDO POR ÁREA)', v_parte, 'MANUAL', null, null, null, null, null);
  end loop;
  return n;
end;
$f$;
create or replace function public.cul_costo_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.cul_costos;
begin
  select * into c from public.cul_costos where id = p_id; perform public.cul_exige(c.organizacion_id); perform public.cul_lote_int(c.lote_id);
  if c.origen <> 'MANUAL' then raise exception 'Este costo viene de una %: corrígelo desde ahí.', lower(c.origen); end if;
  if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  perform public.cul_costo_anular_int(p_id, upper(trim(p_motivo)));
end;
$f$;

-- ---------- Labores ----------
create or replace function public.cul_labor_agregar(p_lote bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare l public.cul_lotes := public.cul_lote_int(p_lote); f date := (p->>'fecha')::date; v_id bigint;
begin
  if nullif(trim(p->>'nombre'), '') is null then raise exception 'Escribe la labor.'; end if;
  if f is null then raise exception 'Escribe la fecha.'; end if;
  if p->>'tipo' = 'TRASPLANTE' then raise exception 'El lote ya tiene su labor de trasplante.'; end if;
  insert into public.cul_labores (organizacion_id, localidad_id, lote_id, etapa, nombre, tipo, fecha_plan, responsable) values (l.organizacion_id, l.localidad_id, l.id, coalesce((p->>'etapa')::integer, public.cul_etapa_de(l.id, f)), upper(trim(p->>'nombre')), coalesce(nullif(p->>'tipo', ''), 'LABOR'), f, nullif(p->>'responsable', '')) returning id into v_id;
  return v_id;
end;
$f$;
create or replace function public.cul_labor_hacer(p_id bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare b public.cul_labores; l public.cul_lotes; f date := public.cul_fecha((p->>'fecha')::date); v_h numeric := coalesce((p->>'horas')::numeric, 0); v_c numeric := coalesce((p->>'costo_hora')::numeric, 0); e jsonb;
begin
  select * into b from public.cul_labores where id = p_id for update; l := public.cul_lote_int(b.lote_id);
  if b.estado = 'HECHA' then raise exception 'La labor ya está hecha.'; end if;
  if v_h < 0 or v_c < 0 then raise exception 'Las horas y el costo no pueden ser negativos.'; end if;
  if b.tipo = 'TRASPLANTE' then
    if f <= l.fecha_siembra then raise exception 'El trasplante debe ser posterior a la siembra (%).', to_char(l.fecha_siembra, 'DD/MM/YYYY'); end if;
    update public.cul_lotes set trasplante_real = f where id = l.id; l.trasplante_real := f;
  end if;
  update public.cul_labores set estado = 'HECHA', fecha_hecha = f, responsable = coalesce(nullif(p->>'responsable', ''), responsable), horas = v_h, observaciones = nullif(p->>'observaciones', '') where id = b.id;
  if v_h * v_c > 0 then perform public.cul_costo_int(l, f, b.etapa, 'MANO DE OBRA', b.nombre, round(v_h * v_c, 2), 'LABOR', b.id, null, null, null, v_h); end if;
  for e in select * from jsonb_array_elements(coalesce(p->'insumos', '[]'::jsonb)) loop
    perform public.cul_costo_int(l, f, b.etapa, case when b.etapa = 1 then 'MATERIAL DE SIEMBRA' when b.etapa = 8 then 'EMPAQUE' else 'INSUMOS' end, b.nombre, null, 'LABOR', b.id, null, (e->>'producto_id')::bigint, (e->>'bodega_id')::bigint, (e->>'cantidad')::numeric);
  end loop;
  if b.tipo = 'TRASPLANTE' then perform public.cul_fechas_int(l.id); end if;
end;
$f$;
create or replace function public.cul_labor_deshacer(p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare b public.cul_labores; l public.cul_lotes; c record;
begin
  select * into b from public.cul_labores where id = p_id for update; l := public.cul_lote_int(b.lote_id);
  if b.estado = 'PENDIENTE' then raise exception 'La labor está pendiente.'; end if;
  if b.tipo = 'TRASPLANTE' and exists (select 1 from public.cul_cortes where lote_id = l.id and estado = 'VIGENTE') then raise exception 'El lote ya tiene cortes: no se puede quitar el trasplante.'; end if;
  for c in select id from public.cul_costos where labor_id = b.id and estado = 'VIGENTE' loop perform public.cul_costo_anular_int(c.id, 'SE CORRIGIÓ LA LABOR'); end loop;
  update public.cul_labores set estado = 'PENDIENTE', fecha_hecha = null, horas = 0 where id = b.id;
  if b.tipo = 'TRASPLANTE' then update public.cul_lotes set trasplante_real = null where id = l.id; end if;
  perform public.cul_fechas_int(l.id);
end;
$f$;
create or replace function public.cul_labor_omitir(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare b public.cul_labores;
begin
  select * into b from public.cul_labores where id = p_id for update; perform public.cul_lote_int(b.lote_id);
  if b.estado <> 'PENDIENTE' then raise exception 'Solo se omite una labor pendiente.'; end if;
  if b.tipo = 'TRASPLANTE' then raise exception 'El trasplante no se puede omitir.'; end if;
  if nullif(trim(p_motivo), '') is null then raise exception 'Escribe por qué se omite.'; end if;
  update public.cul_labores set estado = 'OMITIDA', observaciones = upper(trim(p_motivo)) where id = b.id;
end;
$f$;

-- ---------- Aplicaciones: la carencia bloquea el corte ----------
create or replace function public.cul_aplicar(p_lote bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare l public.cul_lotes := public.cul_lote_int(p_lote); x public.cul_fitosanitarios; f date := public.cul_fecha((p->>'fecha')::date); v_c numeric := coalesce((p->>'cantidad')::numeric, 0); v_id bigint;
begin
  select * into x from public.cul_fitosanitarios where id = (p->>'fitosanitario_id')::bigint and localidad_id = l.localidad_id; if x.id is null then raise exception 'Elige el producto.'; end if;
  if f < l.fecha_siembra then raise exception 'La aplicación es anterior a la siembra del lote.'; end if;
  if exists (select 1 from public.cul_cortes k where k.lote_id = l.id and k.estado = 'VIGENTE' and k.fecha >= f and k.fecha < f + x.carencia_dias) then raise exception 'Hay un corte dentro de los % días de carencia de este producto.', x.carencia_dias; end if;
  insert into public.cul_aplicaciones (organizacion_id, localidad_id, lote_id, fitosanitario_id, plaga_id, fecha, dosis, cantidad, carencia_dias, reingreso_horas, libre_desde, aplicador, observaciones)
  values (l.organizacion_id, l.localidad_id, l.id, x.id, (p->>'plaga_id')::bigint, f, coalesce(nullif(p->>'dosis', ''), x.dosis), v_c, x.carencia_dias, x.reingreso_horas, f + x.carencia_dias, nullif(p->>'aplicador', ''), nullif(p->>'observaciones', '')) returning id into v_id;
  if x.producto_id is not null and v_c > 0 and p->>'bodega_id' is not null then perform public.cul_costo_int(l, f, null, 'FITOSANITARIOS', x.nombre, null, 'APLICACIÓN', null, v_id, x.producto_id, (p->>'bodega_id')::bigint, v_c);
  elsif coalesce((p->>'valor')::numeric, 0) > 0 then perform public.cul_costo_int(l, f, null, 'FITOSANITARIOS', x.nombre, round((p->>'valor')::numeric, 2), 'APLICACIÓN', null, v_id, null, null, v_c); end if;
  return v_id;
end;
$f$;
create or replace function public.cul_aplicacion_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare a public.cul_aplicaciones; c record;
begin
  select * into a from public.cul_aplicaciones where id = p_id for update; perform public.cul_lote_int(a.lote_id);
  if a.estado = 'ANULADO' then raise exception 'La aplicación ya está anulada.'; end if;
  if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  for c in select id from public.cul_costos where aplicacion_id = a.id and estado = 'VIGENTE' loop perform public.cul_costo_anular_int(c.id, upper(trim(p_motivo))); end loop;
  update public.cul_aplicaciones set estado = 'ANULADO', motivo_anulacion = upper(trim(p_motivo)) where id = a.id;
end;
$f$;

-- ---------- Cosecha ----------
create or replace function public.cul_corte_guardar(p_lote bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare l public.cul_lotes := public.cul_lote_int(p_lote); f date := public.cul_fecha((p->>'fecha')::date); a record; v public.cul_variedades; v_id bigint; v_n integer; v_mov bigint; v_kg numeric; v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if l.trasplante_real is null then raise exception 'Primero confirma el trasplante del lote.'; end if;
  if f <= l.trasplante_real then raise exception 'El corte debe ser posterior al trasplante.'; end if;
  select x.libre_desde, t.nombre into a from public.cul_aplicaciones x join public.cul_fitosanitarios t on t.id = x.fitosanitario_id where x.lote_id = l.id and x.estado = 'VIGENTE' and x.fecha <= f and x.libre_desde > f order by x.libre_desde desc limit 1;
  if a.libre_desde is not null then raise exception 'Corte bloqueado: la carencia de % termina el %.', a.nombre, to_char(a.libre_desde, 'DD/MM/YYYY'); end if;
  v_kg := coalesce((p->>'kg_grande')::numeric, 0) + coalesce((p->>'kg_mediano')::numeric, 0) + coalesce((p->>'kg_local')::numeric, 0);
  if v_kg + coalesce((p->>'kg_rechazo')::numeric, 0) <= 0 then raise exception 'Escribe los kilos cortados.'; end if;
  if coalesce((p->>'kg_rechazo')::numeric, 0) > 0 and nullif(trim(p->>'motivo_rechazo'), '') is null then raise exception 'Escribe el motivo del rechazo.'; end if;
  select coalesce(max(numero), 0) + 1 into v_n from public.cul_cortes where lote_id = l.id;
  select * into v from public.cul_variedades where id = l.variedad_id;
  -- La fruta buena entra al inventario si la variedad tiene producto y se elige bodega.
  if v.producto_id is not null and p->>'bodega_id' is not null and v_kg > 0 then
    insert into public.inventario_movimientos (organizacion_id, localidad_id, producto_id, bodega_id, fecha, cantidad, costo_unitario, origen, lote, usuario, documento_fisico, observaciones)
    values (l.organizacion_id, l.localidad_id, v.producto_id, (p->>'bodega_id')::bigint, f, v_kg, case when l.rendimiento_esperado > 0 then round(l.presupuesto / l.rendimiento_esperado, 4) else 0 end, 'INGRESO', l.codigo, v_quien, 'CORTE ' || v_n || ' ' || l.codigo, 'COSECHA DEL LOTE ' || l.codigo) returning id into v_mov;
  end if;
  insert into public.cul_cortes (organizacion_id, localidad_id, lote_id, numero, fecha, hora, cuadrilla, color, kg_grande, kg_mediano, kg_local, kg_rechazo, motivo_rechazo, bodega_id, inv_movimiento_id)
  values (l.organizacion_id, l.localidad_id, l.id, v_n, f, nullif(p->>'hora', '')::time, nullif(p->>'cuadrilla', ''), coalesce(nullif(p->>'color', ''), 'PINTÓN'), coalesce((p->>'kg_grande')::numeric, 0), coalesce((p->>'kg_mediano')::numeric, 0), coalesce((p->>'kg_local')::numeric, 0), coalesce((p->>'kg_rechazo')::numeric, 0), nullif(p->>'motivo_rechazo', ''), (p->>'bodega_id')::bigint, v_mov) returning id into v_id;
  update public.cul_labores set estado = 'HECHA', fecha_hecha = f, observaciones = 'REGISTRADA CON EL CORTE ' || v_n where id = (select id from public.cul_labores where lote_id = l.id and tipo = 'COSECHA' and estado = 'PENDIENTE' order by fecha_plan, id limit 1);
  return v_id;
end;
$f$;
create or replace function public.cul_corte_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare k public.cul_cortes;
begin
  select * into k from public.cul_cortes where id = p_id for update; perform public.cul_lote_int(k.lote_id);
  if k.estado = 'ANULADO' then raise exception 'El corte ya está anulado.'; end if;
  if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  if exists (select 1 from public.cul_tarimas where corte_id = k.id) then raise exception 'El corte tiene tarimas: quítalas primero.'; end if;
  delete from public.inventario_movimientos where id = k.inv_movimiento_id;
  update public.cul_cortes set estado = 'ANULADO', motivo_anulacion = upper(trim(p_motivo)), inv_movimiento_id = null where id = k.id;
  update public.cul_labores set estado = 'PENDIENTE', fecha_hecha = null, observaciones = null where id = (select id from public.cul_labores where lote_id = k.lote_id and tipo = 'COSECHA' and observaciones = 'REGISTRADA CON EL CORTE ' || k.numero limit 1);
end;
$f$;
create or replace function public.cul_tarima_guardar(p_corte bigint, p jsonb) returns integer language plpgsql security definer set search_path = '' as $f$
declare k public.cul_cortes; l public.cul_lotes; v_n integer; v_cant integer := greatest(1, coalesce((p->>'tarimas')::integer, 1)); v_kg numeric := (p->>'kg')::numeric; v_libre numeric; i integer;
begin
  select * into k from public.cul_cortes where id = p_corte for update; l := public.cul_lote_int(k.lote_id);
  if k.estado = 'ANULADO' then raise exception 'El corte está anulado.'; end if;
  if v_cant > 100 then raise exception 'Registra hasta 100 tarimas a la vez.'; end if;
  if coalesce(v_kg, 0) <= 0 or coalesce((p->>'cajas')::integer, 0) <= 0 then raise exception 'Escribe las cajas y los kilos de cada tarima.'; end if;
  select k.kg_total - k.kg_rechazo - coalesce(sum(kg), 0) into v_libre from public.cul_tarimas where corte_id = k.id;
  if v_kg * v_cant > v_libre + 0.005 then raise exception 'Al corte solo le quedan % kg por empacar.', trim_scale(v_libre); end if;
  perform pg_advisory_xact_lock(4902, k.localidad_id::integer);
  select coalesce(max(substring(codigo from '^TAR-(\d+)$')::integer), 0) into v_n from public.cul_tarimas where localidad_id = k.localidad_id;
  for i in 1..v_cant loop
    insert into public.cul_tarimas (organizacion_id, localidad_id, codigo, corte_id, lote_id, fecha, cajas, kg, temperatura) values (k.organizacion_id, k.localidad_id, 'TAR-' || lpad((v_n + i)::text, 5, '0'), k.id, k.lote_id, coalesce((p->>'fecha')::date, public.cul_hoy()), (p->>'cajas')::integer, v_kg, (p->>'temperatura')::numeric);
  end loop;
  return v_cant;
end;
$f$;
create or replace function public.cul_tarima_quitar(p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare t public.cul_tarimas;
begin
  select * into t from public.cul_tarimas where id = p_id for update; perform public.cul_exige(t.organizacion_id);
  if exists (select 1 from public.cul_embarques where id = t.embarque_id and estado = 'DESPACHADO') then raise exception 'La tarima % ya salió en un embarque.', t.codigo; end if;
  delete from public.cul_tarimas where id = t.id;
end;
$f$;

-- ---------- Embarques ----------
create or replace function public.cul_embarque_guardar(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); e public.cul_embarques; v_id bigint := p_id; v_n integer; v_d text := nullif(upper(trim(p->>'destino')), '');
begin
  perform public.cul_exige(v_org);
  if p->>'fecha_salida' is null or v_d is null then raise exception 'Escribe la fecha de salida y el destino.'; end if;
  if p_id is null then
    perform pg_advisory_xact_lock(4903, p_loc::integer); select coalesce(max(numero), 0) + 1 into v_n from public.cul_embarques where localidad_id = p_loc;
    insert into public.cul_embarques (organizacion_id, localidad_id, numero, fecha_salida, destino, cliente, transporte, placa, exportacion_id, observaciones) values (v_org, p_loc, v_n, (p->>'fecha_salida')::date, v_d, nullif(p->>'cliente', ''), nullif(p->>'transporte', ''), nullif(p->>'placa', ''), (p->>'exportacion_id')::bigint, nullif(p->>'observaciones', '')) returning id into v_id;
  else
    select * into e from public.cul_embarques where id = p_id and localidad_id = p_loc for update; if e.id is null then raise exception 'El embarque no existe.'; end if;
    if e.estado <> 'EN PREPARACIÓN' then raise exception 'El embarque está %.', lower(e.estado); end if;
    update public.cul_embarques set fecha_salida = (p->>'fecha_salida')::date, destino = v_d, cliente = nullif(p->>'cliente', ''), transporte = nullif(p->>'transporte', ''), placa = nullif(p->>'placa', ''), exportacion_id = (p->>'exportacion_id')::bigint, observaciones = nullif(p->>'observaciones', '') where id = p_id;
    if e.destino <> v_d then delete from public.cul_embarque_requisitos where embarque_id = p_id and not listo; end if;
  end if;
  insert into public.cul_embarque_requisitos (organizacion_id, localidad_id, embarque_id, orden, documento) select v_org, p_loc, v_id, r.orden, r.documento from public.cul_requisitos r where r.localidad_id = p_loc and r.destino = v_d and r.activo and (p_id is null or e.destino <> v_d) on conflict (embarque_id, documento) do nothing;
  return v_id;
end;
$f$;
create or replace function public.cul_embarque_tarimas(p_id bigint, p_tarimas bigint[]) returns integer language plpgsql security definer set search_path = '' as $f$
declare e public.cul_embarques; n integer;
begin
  select * into e from public.cul_embarques where id = p_id for update; perform public.cul_exige(e.organizacion_id);
  if e.estado <> 'EN PREPARACIÓN' then raise exception 'El embarque está %.', lower(e.estado); end if;
  if exists (select 1 from public.cul_tarimas where id = any (p_tarimas) and (localidad_id <> e.localidad_id or (embarque_id is not null and embarque_id <> e.id))) then raise exception 'Una de las tarimas ya está en otro embarque.'; end if;
  update public.cul_tarimas set embarque_id = null where embarque_id = e.id and not (id = any (coalesce(p_tarimas, '{}')));
  update public.cul_tarimas set embarque_id = e.id where id = any (coalesce(p_tarimas, '{}')); get diagnostics n = row_count; return n;
end;
$f$;
create or replace function public.cul_requisito(p_id bigint, p_listo boolean, p_referencia text) returns void language plpgsql security definer set search_path = '' as $f$
declare r record;
begin
  select q.id, q.organizacion_id, e.estado into r from public.cul_embarque_requisitos q join public.cul_embarques e on e.id = q.embarque_id where q.id = p_id; perform public.cul_exige(r.organizacion_id);
  if r.estado <> 'EN PREPARACIÓN' then raise exception 'El embarque está %.', lower(r.estado); end if;
  update public.cul_embarque_requisitos set listo = p_listo, referencia = nullif(upper(trim(p_referencia)), ''), fecha = case when p_listo then coalesce(fecha, public.cul_hoy()) end where id = p_id;
end;
$f$;
create or replace function public.cul_embarque_estado(p_id bigint, p_accion text, p_motivo text default null) returns void language plpgsql security definer set search_path = '' as $f$
declare e public.cul_embarques; v text;
begin
  select * into e from public.cul_embarques where id = p_id for update; perform public.cul_exige(e.organizacion_id);
  if p_accion = 'DESPACHAR' then
    if e.estado <> 'EN PREPARACIÓN' then raise exception 'El embarque está %.', lower(e.estado); end if;
    if not exists (select 1 from public.cul_tarimas where embarque_id = e.id) then raise exception 'Agrega al menos una tarima.'; end if;
    select string_agg(documento, ', ' order by orden) into v from public.cul_embarque_requisitos where embarque_id = e.id and not listo;
    if v is not null then raise exception 'Faltan requisitos: %.', v; end if;
    update public.cul_embarques set estado = 'DESPACHADO', despachado_en = now(), despachado_por = (select nombre from public.perfiles where id = (select auth.uid())) where id = e.id;
  elsif p_accion = 'REABRIR' then
    if e.estado <> 'DESPACHADO' then raise exception 'Solo se reabre un embarque despachado.'; end if;
    update public.cul_embarques set estado = 'EN PREPARACIÓN', despachado_en = null, despachado_por = null where id = e.id;
  elsif p_accion = 'ANULAR' then
    if e.estado <> 'EN PREPARACIÓN' then raise exception 'Reabre el embarque antes de anularlo.'; end if;
    if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
    update public.cul_tarimas set embarque_id = null where embarque_id = e.id; update public.cul_embarques set estado = 'ANULADO', motivo_anulacion = upper(trim(p_motivo)) where id = e.id;
  else raise exception 'Acción no válida.'; end if;
end;
$f$;

-- ---------- Ventas y cierre ----------
create or replace function public.cul_venta_guardar(p_lote bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare l public.cul_lotes := public.cul_lote_int(p_lote); v_id bigint; v_kg numeric := (p->>'kg')::numeric; v_libre numeric;
begin
  if coalesce(v_kg, 0) <= 0 then raise exception 'Escribe los kilos vendidos.'; end if;
  select coalesce((select sum(kg_total - kg_rechazo) from public.cul_cortes where lote_id = l.id and estado = 'VIGENTE'), 0) - coalesce((select sum(kg) from public.cul_ventas where lote_id = l.id and estado = 'VIGENTE'), 0) into v_libre;
  if v_kg > v_libre + 0.005 then raise exception 'El lote solo tiene % kg cosechados sin vender.', trim_scale(v_libre); end if;
  insert into public.cul_ventas (organizacion_id, localidad_id, lote_id, fecha, cliente, documento, kg, valor) values (l.organizacion_id, l.localidad_id, l.id, public.cul_fecha((p->>'fecha')::date), nullif(p->>'cliente', ''), nullif(p->>'documento', ''), v_kg, round(coalesce((p->>'valor')::numeric, 0), 2)) returning id into v_id;
  return v_id;
end;
$f$;
create or replace function public.cul_venta_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare v public.cul_ventas;
begin
  select * into v from public.cul_ventas where id = p_id for update; perform public.cul_lote_int(v.lote_id);
  if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  update public.cul_ventas set estado = 'ANULADO', motivo_anulacion = upper(trim(p_motivo)) where id = v.id;
end;
$f$;
create or replace function public.cul_lote_estado(p_id bigint, p_accion text, p_motivo text default null, p_fecha date default null) returns void language plpgsql security definer set search_path = '' as $f$
declare l public.cul_lotes; f date; v_n integer;
begin
  if p_accion = 'REABRIR' then
    select * into l from public.cul_lotes where id = p_id for update; perform public.cul_exige(l.organizacion_id);
    if l.estado <> 'CERRADO' then raise exception 'Solo se reabre un lote cerrado.'; end if;
    if exists (select 1 from public.cul_contabilizaciones k join public.partidas p on p.id = k.partida_id and p.estado = 'VIGENTE' where k.lote_id = l.id and k.tipo = 'CIERRE') then raise exception 'El cierre ya tiene póliza: anúlala primero en Contabilidad.'; end if;
    update public.cul_lotes set estado = 'ACTIVO', fecha_cierre = null where id = l.id; return;
  end if;
  l := public.cul_lote_int(p_id);
  if p_accion = 'CERRAR' then
    f := public.cul_fecha(coalesce(p_fecha, public.cul_hoy()));
    if not exists (select 1 from public.cul_cortes where lote_id = l.id and estado = 'VIGENTE') then raise exception 'El lote no tiene cortes. Si se perdió, anúlalo con su motivo o registra el rechazo.'; end if;
    if exists (select 1 from public.cul_costos where lote_id = l.id and estado = 'VIGENTE' and fecha > f) or exists (select 1 from public.cul_cortes where lote_id = l.id and estado = 'VIGENTE' and fecha > f) then raise exception 'Hay costos o cortes posteriores a la fecha de cierre.'; end if;
    update public.cul_labores set estado = 'OMITIDA', observaciones = 'LOTE CERRADO' where lote_id = l.id and estado = 'PENDIENTE';
    update public.cul_lotes set estado = 'CERRADO', fecha_cierre = f where id = l.id;
  elsif p_accion = 'ANULAR' then
    if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
    select (select count(*) from public.cul_costos where lote_id = l.id and estado = 'VIGENTE') + (select count(*) from public.cul_cortes where lote_id = l.id and estado = 'VIGENTE') into v_n;
    if v_n > 0 then raise exception 'El lote tiene costos o cortes vigentes: anúlalos primero.'; end if;
    update public.cul_lotes set estado = 'ANULADO', motivo_anulacion = upper(trim(p_motivo)) where id = l.id;
  else raise exception 'Acción no válida.'; end if;
end;
$f$;

-- Orígenes de las pólizas del cultivo: se agregan a los que ya existen.
do $$
declare v_o text[]; v_n text[];
begin
  select array_agg(m[1]) into v_o from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), '''([^'']+)''', 'g') m where c.conrelid = 'public.partidas_generadas'::regclass and c.conname = 'partidas_generadas_origen_check';
  select array_agg(distinct x) into v_n from unnest(v_o || array['COSTOS DE CULTIVO', 'CIERRE DE CULTIVO']) x;
  if v_o is null or v_o @> v_n then return; end if;
  alter table public.partidas_generadas drop constraint partidas_generadas_origen_check;
  execute format('alter table public.partidas_generadas add constraint partidas_generadas_origen_check check (origen in (%s))', (select string_agg(quote_literal(x), ', ' order by x) from unnest(v_n) x));
end $$;

-- ---------- Contabilización del mes: una póliza por lote ----------
create or replace function public.cul_cuenta(p_loc bigint, p_concepto text) returns text language plpgsql stable security definer set search_path = '' as $f$
declare v text := (select nullif(trim(cuenta_codigo), '') from public.cul_cuentas where localidad_id = p_loc and concepto = p_concepto);
begin if v is null then raise exception 'Falta la cuenta contable de «%» en Catálogos › Cuentas contables.', p_concepto; end if; return v; end;
$f$;
create or replace function public.cul_contabilizar(p_loc bigint, p_anio integer, p_mes integer) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); v_ini date := make_date(p_anio, p_mes, 1); v_fin date := (make_date(p_anio, p_mes, 1) + interval '1 month')::date; l record; v_k bigint; v_m numeric; v_l jsonb; v_p bigint; v_f timestamptz; n integer := 0; err jsonb := '[]';
begin
  perform public.cul_exige(v_org);
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede contabilizar.'; end if;
  perform pg_advisory_xact_lock(4904, p_loc::integer);
  v_f := (least(v_fin - 1, greatest(public.cul_hoy(), v_ini)) + time '12:00') at time zone 'America/Guatemala';
  for l in select distinct x.id, x.codigo from public.cul_lotes x join public.cul_costos c on c.lote_id = x.id where x.localidad_id = p_loc and not x.es_ejemplo and c.estado = 'VIGENTE' and c.fecha >= v_ini and c.fecha < v_fin
    and not exists (select 1 from public.cul_contabilizaciones k join public.partidas p on p.id = k.partida_id and p.estado = 'VIGENTE' where k.id = c.contabilizacion_id) order by x.codigo loop
    begin
      insert into public.cul_contabilizaciones (organizacion_id, localidad_id, lote_id, tipo, anio, mes, monto) values (v_org, p_loc, l.id, 'COSTOS', p_anio, p_mes, 0) returning id into v_k;
      update public.cul_costos c set contabilizacion_id = v_k where c.lote_id = l.id and c.estado = 'VIGENTE' and c.valor > 0 and c.fecha >= v_ini and c.fecha < v_fin and not exists (select 1 from public.cul_contabilizaciones k join public.partidas p on p.id = k.partida_id and p.estado = 'VIGENTE' where k.id = c.contabilizacion_id);
      select sum(valor) into v_m from public.cul_costos where contabilizacion_id = v_k;
      if coalesce(v_m, 0) = 0 then delete from public.cul_contabilizaciones where id = v_k; continue; end if;
      select jsonb_build_array(jsonb_build_object('cuenta', public.cul_cuenta(p_loc, 'CULTIVO EN PROCESO'), 'debe', v_m, 'haber', 0, 'concepto', 'COSTOS DEL LOTE ' || l.codigo)) || jsonb_agg(jsonb_build_object('cuenta', public.cul_cuenta(p_loc, r.rubro), 'debe', 0, 'haber', r.v, 'concepto', r.rubro || ' · LOTE ' || l.codigo)) into v_l from (select rubro, sum(valor) v from public.cul_costos where contabilizacion_id = v_k group by rubro order by rubro) r;
      v_p := public.con_generar_partida_int(p_loc, p_anio, p_mes, 'PD', 'COSTOS DE CULTIVO DEL LOTE ' || l.codigo || ' · ' || lpad(p_mes::text, 2, '0') || '/' || p_anio, v_l, 'COSTOS DE CULTIVO', v_k, v_m, v_f, 'PARTIDA DEL MES', null, null);
      update public.cul_contabilizaciones set monto = v_m, partida_id = v_p where id = v_k; n := n + 1;
    exception when raise_exception then err := err || jsonb_build_array(l.codigo || ': ' || sqlerrm); end;
  end loop;
  -- Lotes cerrados en el mes: lo acumulado pasa a producto cosechado. Exige que todos sus costos estén en pólizas.
  for l in select x.* from public.cul_lotes x where x.localidad_id = p_loc and not x.es_ejemplo and x.estado = 'CERRADO' and x.fecha_cierre >= v_ini and x.fecha_cierre < v_fin and not exists (select 1 from public.cul_contabilizaciones k join public.partidas p on p.id = k.partida_id and p.estado = 'VIGENTE' where k.lote_id = x.id and k.tipo = 'CIERRE') order by x.codigo loop
    begin
      if exists (select 1 from public.cul_costos c where c.lote_id = l.id and c.estado = 'VIGENTE' and c.valor > 0 and not exists (select 1 from public.cul_contabilizaciones k join public.partidas p on p.id = k.partida_id and p.estado = 'VIGENTE' where k.id = c.contabilizacion_id)) then raise exception 'tiene costos sin contabilizar; contabiliza primero esos meses.'; end if;
      select sum(valor) into v_m from public.cul_costos where lote_id = l.id and estado = 'VIGENTE'; if coalesce(v_m, 0) = 0 then continue; end if;
      insert into public.cul_contabilizaciones (organizacion_id, localidad_id, lote_id, tipo, anio, mes, monto) values (v_org, p_loc, l.id, 'CIERRE', p_anio, p_mes, v_m) returning id into v_k;
      v_p := public.con_generar_partida_int(p_loc, p_anio, p_mes, 'PD', 'CIERRE DEL LOTE DE CULTIVO ' || l.codigo, jsonb_build_array(jsonb_build_object('cuenta', public.cul_cuenta(p_loc, 'PRODUCTO COSECHADO'), 'debe', v_m, 'haber', 0, 'concepto', 'COSECHA DEL LOTE ' || l.codigo), jsonb_build_object('cuenta', public.cul_cuenta(p_loc, 'CULTIVO EN PROCESO'), 'debe', 0, 'haber', v_m, 'concepto', 'CIERRE DEL LOTE ' || l.codigo)), 'CIERRE DE CULTIVO', v_k, v_m, v_f, 'PARTIDA DEL MES', null, null);
      update public.cul_contabilizaciones set partida_id = v_p where id = v_k; n := n + 1;
    exception when raise_exception then err := err || jsonb_build_array(l.codigo || ': ' || sqlerrm); end;
  end loop;
  return jsonb_build_object('creadas', n, 'errores', err);
end;
$f$;

-- ---------- Lotes de ejemplo: ficticios, no tocan inventario ni contabilidad ----------
create or replace function public.cul_ejemplo(p_loc bigint, p_quitar boolean default false) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); h date := public.cul_hoy(); x record; v_f bigint; v_fit bigint; v_l bigint; v_c bigint; v_e bigint; n integer := 0; e record; k integer; v_p numeric; d integer;
begin
  perform public.cul_exige(v_org);
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cargar o quitar el ejemplo.'; end if;
  if p_quitar then
    delete from public.cul_embarques where localidad_id = p_loc and es_ejemplo; delete from public.cul_lotes where localidad_id = p_loc and es_ejemplo; get diagnostics n = row_count;
    delete from public.cul_fitosanitarios f where f.localidad_id = p_loc and f.es_ejemplo and not exists (select 1 from public.cul_aplicaciones a where a.fitosanitario_id = f.id); delete from public.cul_fincas f where f.localidad_id = p_loc and f.es_ejemplo and not exists (select 1 from public.cul_lotes l where l.finca_id = f.id);
    return n;
  end if;
  if exists (select 1 from public.cul_lotes where localidad_id = p_loc and es_ejemplo) then raise exception 'El ejemplo ya está cargado.'; end if;
  perform public.cul_catalogos_base(p_loc);
  insert into public.cul_fincas (organizacion_id, localidad_id, codigo, nombre, ubicacion, altitud, es_ejemplo) select v_org, p_loc, coalesce(max(codigo), 0) + 1, 'FINCA DE EJEMPLO', 'DATOS FICTICIOS', 1500, true from public.cul_fincas where localidad_id = p_loc returning id into v_f;
  insert into public.cul_fitosanitarios (organizacion_id, localidad_id, codigo, nombre, tipo, carencia_dias, dosis, es_ejemplo) select v_org, p_loc, coalesce(max(codigo), 0) + 1, 'INSECTICIDA DE EJEMPLO', 'INSECTICIDA', 5, '1 CC POR LITRO', true from public.cul_fitosanitarios where localidad_id = p_loc returning id into v_fit;
  for x in select * from (values ('EJ-01', 2, 'SEMILLA', 'MACROTÚNEL', 5000, 123, 'EL SALVADOR'), ('EJ-02', 2, 'SEMILLA', 'MACROTÚNEL', 6000, 100, 'EL SALVADOR'), ('EJ-03', 1, 'ESQUEJE', 'INVERNADERO', 5000, 68, 'ESTADOS UNIDOS'), ('EJ-04', 1, 'SEMILLA', 'MACROTÚNEL', 5000, 43, 'HONDURAS'),
    ('EJ-05', 2, 'SEMILLA', 'CAMPO ABIERTO', 8000, 23, 'MERCADO LOCAL'), ('EJ-06', 3, 'ESQUEJE', 'INVERNADERO', 2500, 4, 'ESTADOS UNIDOS'), ('EJ-07', 2, 'SEMILLA', 'MACROTÚNEL', 6000, -7, 'EL SALVADOR'), ('EJ-08', 1, 'ESQUEJE', 'INVERNADERO', 4000, -24, 'ESTADOS UNIDOS')) q(cod, vari, ruta, sis, area, d, dest) loop
    v_l := public.cul_lote_guardar(p_loc, null, jsonb_build_object('codigo', x.cod, 'finca_id', v_f, 'variedad_id', (select id from public.cul_variedades where localidad_id = p_loc and codigo = x.vari), 'ruta', x.ruta, 'sistema', x.sis, 'area_m2', x.area, 'fecha_siembra', h - x.d - case when x.ruta = 'SEMILLA' then 35 else 30 end, 'fecha_trasplante', h - x.d, 'destino', x.dest, 'responsable', 'ENCARGADO DE EJEMPLO')); n := n + 1;
    update public.cul_lotes set es_ejemplo = true, trasplante_real = case when x.d >= 0 then h - x.d end where id = v_l;
    update public.cul_labores set estado = 'HECHA', fecha_hecha = fecha_plan, responsable = 'CUADRILLA DE EJEMPLO', horas = 16 where lote_id = v_l and fecha_plan < h and not (x.cod = 'EJ-05' and dia = 21) and not (x.cod = 'EJ-01' and dia = 122);
    for e in select * from public.cul_etapas where localidad_id = p_loc order by numero loop
      v_p := case when x.d >= e.dia_fin then 1 when x.d > e.dia_inicio then (x.d - e.dia_inicio)::numeric / (e.dia_fin - e.dia_inicio) else 0 end; d := least(x.d, e.dia_fin - 1); continue when v_p = 0;
      insert into public.cul_costos (organizacion_id, localidad_id, lote_id, etapa, fecha, rubro, descripcion, valor) select v_org, p_loc, v_l, e.numero, h - x.d + d, r.r, r.r || ' DE EJEMPLO', round(e.presupuesto_m2 * x.area * v_p * r.p * (0.94 + 0.02 * (e.numero % 5)), 2)
      from (values ('MANO DE OBRA', 0.40), (case when e.numero = 1 then 'MATERIAL DE SIEMBRA' when e.numero = 8 then 'EMPAQUE' else 'INSUMOS' end, 0.38), (case when e.numero in (1, 2) then 'DEPRECIACIÓN' when e.numero = 8 then 'TRANSPORTE' else 'FITOSANITARIOS' end, 0.12), ('RIEGO Y ENERGÍA', 0.10)) r(r, p);
    end loop;
    for k in 0..6 loop insert into public.cul_mediciones (organizacion_id, localidad_id, lote_id, fecha, temp_max, temp_min, humedad, ph, ce, riego_l) values (v_org, p_loc, v_l, h - k, case when x.cod = 'EJ-04' and k < 2 then 36 else 25 + (k % 3) end, 17 + (k % 2), case when x.d < -15 then 82 else 68 + (k % 4) end, case when x.cod = 'EJ-07' then 6.8 else 6.2 end, 2.1, round(x.area * 3.5)); end loop;
    insert into public.cul_monitoreos (organizacion_id, localidad_id, lote_id, plaga_id, fecha, conteo) select v_org, p_loc, v_l, id, h - 1, case when x.cod = 'EJ-05' and codigo = 1 then 6 when codigo <= 2 then 1 else 0 end from public.cul_plagas where localidad_id = p_loc and activo and codigo in (1, 2, 4) and x.d > 0;
    if x.d >= 85 then
      for k in 1..least(5, (x.d - 85) / 7 + 1) loop
        insert into public.cul_cortes (organizacion_id, localidad_id, lote_id, numero, fecha, hora, cuadrilla, kg_grande, kg_mediano, kg_local, kg_rechazo, motivo_rechazo) values (v_org, p_loc, v_l, k, h - x.d + 85 + (k - 1) * 7, '07:00', 'CUADRILLA DE EJEMPLO', x.area * 0.40 + k * 500, x.area * 0.34 + k * 350, x.area * 0.22 + k * 180, x.area * 0.05 + k * 60, 'CICATRICES') returning id into v_c;
        insert into public.cul_ventas (organizacion_id, localidad_id, lote_id, fecha, cliente, documento, kg, valor) select v_org, p_loc, v_l, fecha + 1, 'CLIENTE DE EJEMPLO', 'EJ-' || k, kg_total - kg_rechazo, round((kg_total - kg_rechazo) * 5.1, 2) from public.cul_cortes where id = v_c and (x.cod <> 'EJ-01' or k < 5);
      end loop;
    end if;
    if x.cod = 'EJ-02' then insert into public.cul_aplicaciones (organizacion_id, localidad_id, lote_id, fitosanitario_id, plaga_id, fecha, dosis, cantidad, carencia_dias, reingreso_horas, libre_desde, aplicador) select v_org, p_loc, v_l, v_fit, id, h - 1, '1 CC POR LITRO', 2, 5, 24, h + 4, 'APLICADOR DE EJEMPLO' from public.cul_plagas where localidad_id = p_loc and codigo = 1; end if;
    if x.cod = 'EJ-01' then
      perform public.cul_tarima_guardar(v_c, '{"tarimas": 6, "cajas": 80, "kg": 960, "temperatura": 11.5}');
      v_e := public.cul_embarque_guardar(p_loc, null, jsonb_build_object('fecha_salida', h + 2, 'destino', 'EL SALVADOR', 'cliente', 'CLIENTE DE EJEMPLO', 'transporte', 'TRANSPORTE DE EJEMPLO')); update public.cul_embarques set es_ejemplo = true where id = v_e;
      update public.cul_tarimas set embarque_id = v_e where lote_id = v_l; update public.cul_embarque_requisitos set listo = true, fecha = h where embarque_id = v_e and orden not in (4, 5);
      insert into public.cul_temperaturas (organizacion_id, localidad_id, embarque_id, momento, temperatura) select v_org, p_loc, v_e, now() - (24 - g * 3) * interval '1 hour', (array[12.6, 12.2, 11.9, 11.4, 11.1, 10.8, 11.2, 11.5])[g] from generate_series(1, 8) g;
    end if;
  end loop;
  return n;
end;
$f$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure::text firma, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'cul\_%' and p.proname not in ('cul_preparar', 'cul_organizaciones', 'cul_editables') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.firma);
    if f.proname !~ '_int$' and f.proname not in ('cul_exige', 'cul_cuenta', 'cul_fecha', 'cul_etapa_de') then execute format('grant execute on function %s to authenticated', f.firma); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
select 'Cultivo de Tomate: procesos instalados.' resultado;
