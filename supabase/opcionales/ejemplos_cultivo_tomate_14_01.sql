-- Ejemplos completos del Administración de Cultivos en la empresa 14-01 (datos ficticios, marcados con «PRUEBA»).
-- Ocho lotes: el PRUEBA-01 terminó la etapa 8, el PRUEBA-02 va en la 7 … y el PRUEBA-08 está en la 1.
-- Se retiran con quitar_ejemplos_cultivo_tomate_14_01.sql.
begin;
select set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true);
-- Ejemplos completos del Administración de Cultivos en la empresa 14-01 (localidad 1).
-- Datos ficticios, marcados con «PRUEBA». Usa las mismas funciones de la aplicación: inventario, Kardex, bancos y pólizas.
-- Se puede repetir: si los ejemplos ya están, no hace nada.
create temp table if not exists ev (id bigint generated always as identity, f date, o int, t text, p jsonb) on commit drop;

create or replace function pg_temp.ins(n text) returns bigint language sql stable as $$ select id from public.cul_insumos where localidad_id = 882 and nombre = n $$;
create or replace function pg_temp.bod(n text) returns bigint language sql stable as $$ select id from public.cul_bodegas where localidad_id = 882 and codigo = case (select rubro from public.cul_insumos where localidad_id = 882 and nombre = n) when 'FERTILIZANTES' then 'I1' when 'FITOSANITARIOS' then 'I2' when 'MATERIAL DE SIEMBRA' then 'I3' when 'EMPAQUE' then 'I4' when 'SANITIZACIÓN E INOCUIDAD' then 'I5' else 'I6' end $$;
create or replace function pg_temp.con(v jsonb) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('producto_id', pg_temp.ins(k), 'bodega_id', pg_temp.bod(k), 'cantidad', q::numeric)), '[]') from jsonb_each_text(v) z(k, q) where q::numeric > 0 $$;

do $$
declare h date := public.cul_hoy(); d0 date := public.cul_hoy() - 168; r record; l record; e record; k integer; v bigint; v_b bigint; v_org bigint := (select organizacion_id from public.localidades where id = 882); fin bigint[]; a numeric; pl numeric; n integer := 0; v_f date; s text;
begin
  if exists (select 1 from public.cul_lotes where localidad_id = 882 and codigo = 'PRUEBA-01') then raise notice 'Los ejemplos ya están cargados.'; return; end if;
  perform public.cul_catalogos_base(882);

  -- ---------- Catálogos: 8 de cada uno ----------
  insert into public.cul_fincas (organizacion_id, localidad_id, codigo, nombre, ubicacion, altitud)
  select v_org, 882, (select coalesce(max(codigo), 0) from public.cul_fincas where localidad_id = 882) + x.o, 'PRUEBA · ' || x.n, x.u, x.a from (values (1, 'FINCA EL ENCINO', 'CHIMALTENANGO', 1800), (2, 'FINCA LAS VEGAS', 'JALAPA', 1360), (3, 'FINCA SAN JOSÉ', 'BAJA VERAPAZ', 940), (4, 'FINCA LA CUMBRE', 'SACATEPÉQUEZ', 1530), (5, 'FINCA BUENA VISTA', 'JUTIAPA', 900), (6, 'FINCA EL MANANTIAL', 'ZACAPA', 230), (7, 'FINCA LOS PINOS', 'GUATEMALA', 1500), (8, 'FINCA SANTA ELENA', 'QUETZALTENANGO', 2330)) x(o, n, u, a);
  select array_agg(id order by codigo) into fin from public.cul_fincas where localidad_id = 882 and nombre like 'PRUEBA · %';
  insert into public.cul_variedades (organizacion_id, localidad_id, codigo, nombre, tipo, habito, densidad, rinde_campo, rinde_macro, rinde_inver, precio_kg)
  select v_org, 882, (select coalesce(max(codigo), 0) from public.cul_variedades where localidad_id = 882) + x.o, 'PRUEBA · ' || x.n, x.t, x.hb, x.d, x.c, x.m, x.i, x.p from (values (1, 'MANZANO ROJO', 'MANZANO', 'INDETERMINADO', 2.2, 6, 9.5, 12, 6.2), (2, 'MANZANO LARGA VIDA', 'MANZANO', 'INDETERMINADO', 2.3, 6, 9, 12, 6.5), (3, 'SALADETTE FIRME', 'SALADETTE', 'DETERMINADO', 2.4, 6, 9, 11, 5.2), (4, 'SALADETTE INDETERMINADO', 'SALADETTE', 'INDETERMINADO', 2.4, 6, 9.5, 12, 5.4), (5, 'CHERRY RACIMO', 'CHERRY', 'INDETERMINADO', 2.5, 3, 5, 7, 12.5)) x(o, n, t, hb, d, c, m, i, p);
  insert into public.cul_viveros (organizacion_id, localidad_id, codigo, nombre, registro, certificado, vence, ubicacion)
  select v_org, 882, (select coalesce(max(codigo), 0) from public.cul_viveros where localidad_id = 882) + x.o, 'PRUEBA · PILONERA ' || x.n, 'PRUEBA-V' || x.o, x.o <> 8, h + 120 + x.o * 20, 'DATOS FICTICIOS' from (values (1, 'LA SEMILLA'), (2, 'EL BROTE'), (3, 'VERDE VALLE'), (4, 'LAS BANDEJAS'), (5, 'SAN ISIDRO'), (6, 'EL PLANTÍN'), (7, 'LOS ALTOS'), (8, 'SIN CERTIFICAR')) x(o, n);
  insert into public.cul_fitosanitarios (organizacion_id, localidad_id, codigo, nombre, tipo, registro_maga, producto_id, carencia_dias, reingreso_horas, dosis)
  select v_org, 882, (select coalesce(max(codigo), 0) from public.cul_fitosanitarios where localidad_id = 882) + x.o, 'PRUEBA · ' || x.n, x.t, 'PRUEBA-F' || x.o, (select id from public.cul_insumos where localidad_id = 882 and nombre = x.n), x.c, x.r, 'SEGÚN ETIQUETA (EJEMPLO)'
  from (values (1, 'ACETAMIPRID', 'INSECTICIDA', 7, 24), (2, 'SPINOSAD', 'INSECTICIDA', 3, 12), (3, 'ABAMECTINA', 'ACARICIDA', 7, 24), (4, 'AZOXISTROBINA', 'FUNGICIDA', 3, 12), (5, 'AZUFRE', 'FUNGICIDA', 1, 24), (6, 'HIDRÓXIDO DE COBRE', 'BACTERICIDA', 3, 24), (7, 'BACILLUS THURINGIENSIS', 'BIOLÓGICO', 0, 4), (8, 'EXTRACTO DE NEEM', 'BIOLÓGICO', 0, 4)) x(o, n, t, c, r);
  insert into public.cul_invernadero_tipos (organizacion_id, localidad_id, codigo, nombre, descripcion, dibujo, etapas, plantas_m2, dia_min, dia_max, noche_min, noche_max, hum_min, hum_max, cubierta, ventilacion)
  select v_org, 882, (select max(codigo) from public.cul_invernadero_tipos where localidad_id = 882) + x.o, 'PRUEBA · ' || x.n, 'EJEMPLO: ' || x.d, t.dibujo, t.etapas, t.plantas_m2, t.dia_min, t.dia_max, t.noche_min, t.noche_max, t.hum_min, t.hum_max, t.cubierta, t.ventilacion
  from (values (1, 'CAPILLA', 'Nave de techo a dos aguas, de madera o metal.', 'INVERNADERO'), (2, 'MULTITÚNEL', 'Naves de arco unidas, con ventana cenital.', 'INVERNADERO'), (3, 'TÚNEL ALTO', 'Arco sencillo de más de tres metros.', 'MACROTÚNEL'), (4, 'CASA SOMBRA', 'Malla sombra sobre postes, para climas cálidos.', 'CASA MALLA')) x(o, n, d, b) join public.cul_invernadero_tipos t on t.localidad_id = 882 and t.nombre = x.b;

  -- Dos viveros para la bandeja y seis estructuras de producción.
  for r in select * from (values (1, 'VIVERO NORTE', 'VIVERO', 1, 40, 15, 45000, '[1,2,3]'), (2, 'VIVERO SUR', 'VIVERO', 1, 36, 14, 40000, '[1,2,3]'), (3, 'NAVE 01', 'INVERNADERO', 1, 100, 25, 6800, '[2,3,4,5,6,7,8]'), (4, 'NAVE 02 CAPILLA', 'PRUEBA · CAPILLA', 1, 96, 25, 6600, '[2,3,4,5,6,7,8]'), (5, 'NAVE 03 MULTITÚNEL', 'PRUEBA · MULTITÚNEL', 2, 88, 25, 6200, '[2,3,4,5,6,7,8]'),
    (6, 'MACROTÚNEL 01', 'MACROTÚNEL', 3, 100, 20, 5800, '[2,3,4,5,6,7,8]'), (7, 'CASA MALLA 01', 'CASA MALLA', 4, 80, 25, 5600, '[2,3,4,5,6,7,8]'), (8, 'TÚNEL ALTO 01', 'PRUEBA · TÚNEL ALTO', 5, 90, 20, 5200, '[2,3,4,5,6,7,8]')) x(o, n, t, fi, la, an, cap, et) loop
    v := public.cul_invernadero_guardar(882, jsonb_build_object('nombre', 'PRUEBA · ' || r.n, 'tipo', r.t, 'finca_id', fin[r.fi], 'largo_m', r.la, 'ancho_m', r.an, 'alto_m', 4.5, 'camas', round(r.la * r.an / 100.0), 'capacidad', r.cap, 'etapas', r.et::jsonb, 'cubierta', case when r.t like '%MALLA' then 'MALLA ANTIVIRUS' else 'PLÁSTICO DE LARGA VIDA' end, 'ventilacion', 'CENITAL Y LATERAL', 'responsable', 'ENCARGADO DE PRUEBA ' || r.o, 'observaciones', 'Dato de ejemplo.'));
    update public.cul_invernadero_areas set cantidad = case when unidad is null then 1 else 1 end, estado = case when nombre = 'SENSORES' and r.o = 5 then 'REPARAR' when nombre = 'FOSA DE DESECHOS' and r.o > 5 then 'POR INSTALAR' else 'EN USO' end where invernadero_id = v;
  end loop;
  -- Cuenta bancaria solo para los ejemplos: no toca las cuentas de la empresa.
  insert into public.cuentas_bancarias (organizacion_id, localidad_id, banco_id, numero, nombre, moneda_id, saldo_inicial, fecha_saldo_inicial, cuenta_codigo, activo, cheque_inicial, cheque_final)
  values (v_org, 882, (select id from public.bancos order by id limit 1), 'PRUEBA-CULTIVO', 'PRUEBA · CUENTA DEL CULTIVO', 1, 600000, d0, '1010103', true, 1, 500) returning id into v_b;

  -- ---------- Los 8 lotes: el 1 llega a la última etapa, el 2 a la 7, el 3 a la 6 … el 8 está en la 1 ----------
  for r in select * from (values
    (1, 'PRUEBA · MANZANO ROJO', 'SEMILLA', 'INVERNADERO', 2500, 128, 1, 'EL SALVADOR', 'TABARÉ F1', 3), (2, 'PRUEBA · SALADETTE FIRME', 'SEMILLA', 'INVERNADERO', 2400, 101, 1, 'ESTADOS UNIDOS', 'TOLIMAN F1', 4),
    (3, 'PRUEBA · CHERRY RACIMO', 'ESQUEJE', 'INVERNADERO', 2200, 66, 2, 'HONDURAS', null, 5), (4, 'PRUEBA · MANZANO LARGA VIDA', 'SEMILLA', 'MACROTÚNEL', 2000, 44, 3, 'MERCADO LOCAL', 'DANIELA F1', 6),
    (5, 'PRUEBA · SALADETTE INDETERMINADO', 'SEMILLA', 'INVERNADERO', 2000, 22, 4, 'EL SALVADOR', 'RETANA F1', 7), (6, 'CHERRY', 'ESQUEJE', 'MACROTÚNEL', 1800, 4, 5, 'CANADÁ', null, 8),
    (7, 'SALADETTE', 'SEMILLA', 'MACROTÚNEL', 1800, -8, 3, 'MERCADO LOCAL', 'JUMAY F1', null), (8, 'MANZANO', 'SEMILLA', 'INVERNADERO', 1600, -24, 1, 'ESTADOS UNIDOS', 'TACANA F1', null)) x(o, vari, ruta, sis, area, d, fi, dest, sem, inv) loop
    v := public.cul_lote_guardar_ciclo(882, null, jsonb_build_object('codigo', 'PRUEBA-0' || r.o, 'finca_id', fin[r.fi], 'variedad_id', (select id from public.cul_variedades where localidad_id = 882 and nombre = r.vari), 'ruta', r.ruta, 'sistema', r.sis, 'area_m2', r.area, 'fecha_siembra', h - r.d - case r.ruta when 'SEMILLA' then 35 else 30 end, 'fecha_trasplante', h - r.d, 'destino', r.dest, 'responsable', 'ENCARGADO DE PRUEBA ' || r.o, 'observaciones', 'Dato de ejemplo.',
      'procedencia', case when r.o in (4, 5) then 'COMPRADA' else 'PROPIA' end, 'vivero_id', case when r.o in (4, 5) then (select id from public.cul_viveros where localidad_id = 882 and registro = 'PRUEBA-V' || (r.o - 3)) end));
    select * into l from public.cul_lotes where id = v; a := l.area_m2; pl := l.plantas;
    -- Bandeja en el vivero y, con el trasplante, a su invernadero.
    insert into ev (f, o, t, p) values (l.fecha_siembra, 2, 'ubicar', jsonb_build_object('lote_id', v, 'inv', case when r.o % 2 = 1 then 1 else 2 end, 'plantas', l.plantas, 'camas', 'MESAS ' || r.o || ' A ' || r.o + 3, 'responsable', 'ENCARGADO DE PRUEBA'));
    if r.d >= 0 then insert into ev (f, o, t, p) values (l.fecha_trasplante, 4, 'mover', jsonb_build_object('lote_id', v, 'inv', r.inv, 'camas', 'TODAS')); end if;
    if r.d >= 6 then insert into ev (f, o, t, p) values (l.fecha_trasplante + 6, 3, 'retirar', jsonb_build_object('lote_id', v, 'plantas', round(pl * 0.012), 'motivo', 'PLANTAS PERDIDAS EN EL TRASPLANTE')); end if;
    -- Labores con sus horas y sus materiales.
    for e in select * from public.cul_labores where lote_id = v and fecha_plan < h and tipo <> 'COSECHA' and not (r.o in (2, 5) and dia >= r.d - 3) loop
      insert into ev (f, o, t, p) values (e.fecha_plan, 3, 'labor', jsonb_build_object('id', e.id, 'horas', case e.tipo when 'LABOR' then round(a / 90) when 'TRASPLANTE' then round(a / 45) when 'ENVÍO' then 14 else 5 end, 'insumos', case
        when e.nombre like 'SEMBRAR EN BANDEJAS%' then jsonb_build_object(r.sem, round(pl * 1.05), 'BANDEJA DE 128 CAVIDADES', ceil(pl / 128), 'TURBA', ceil(pl / 2500), 'CASCARILLA DE ARROZ CARBONIZADA', 1, 'TRAMPA AMARILLA', 6)
        when e.nombre like 'APLICAR ENRAIZADOR Y SEMBRAR%' then jsonb_build_object('ESQUEJE ENRAIZADO', pl, 'BANDEJA DE 200 CAVIDADES', ceil(pl / 200), 'ENRAIZADOR', round(pl / 2000, 2), 'LOMBRICOMPOST PARA BANDEJA', 2)
        when e.nombre like 'FERTILIZAR Y CLASIFICAR%' then jsonb_build_object('FÓRMULA BALANCEADA DE INICIO', round(pl / 1500, 2))
        when e.nombre like 'DESINFECTAR EL SUELO%' then jsonb_build_object('SOLUCIÓN CLORADA', round(a / 250, 1), 'PURPUREOCILLIUM LILACINUM', 0.5)
        when e.nombre like 'CORREGIR PH%' then jsonb_build_object('CAL DOLOMÍTICA 30 CAO + 20 MGO', round(a * 0.05), 'COMPOST', round(a / 200))
        when e.nombre like 'INSTALAR CINTA%' then jsonb_build_object('CINTILLA DE RIEGO', ceil(a / 1200), case when r.o % 2 = 0 then 'ACOLCHADO GRIS' else 'ACOLCHADO NEGRO' end, ceil(a / 1000), 'CONECTOR DE CINTILLA', round(a / 20))
        when e.nombre like 'PROBAR EL RIEGO%' then jsonb_build_object('FILTRO DE RIEGO', 1)
        when e.nombre like 'APLICAR ENRAIZADOR Y PREV%' then jsonb_build_object('ENRAIZADOR', round(pl / 3000, 2), 'TRICHODERMA', round(pl / 4000, 2))
        when e.nombre like 'COLOCAR TUTORES%' then jsonb_build_object('RAFIA', ceil(pl / 900), 'TUTOR', round(pl / 12))
        when e.nombre like 'PRIMERA PODA%' then jsonb_build_object('GRAPA PARA TOMATE', pl, 'TIJERA DE PODA', 1, 'GUANTES', 6) when e.nombre like 'SEGUNDA PODA%' then jsonb_build_object('GUANTES', 6, 'TRAMPA AZUL', 8) when e.nombre like 'TERCERA PODA%' then jsonb_build_object('GRAPA PARA TOMATE', round(pl / 2), 'GUANTES', 6)
        when e.nombre like 'APLICAR CALCIO%' then jsonb_build_object('BORO', round(a / 1000, 2), 'SULFATO DE ZINC', round(a / 2000, 2)) when e.nombre like 'BAJAR LA PLANTA%' then jsonb_build_object('RAFIA', ceil(pl / 1200))
        when e.nombre like 'PREENFRIAR%' then jsonb_build_object('SOLUCIÓN CLORADA', 8, 'JABÓN DE MANOS', 3, 'GUANTES', 12) when e.nombre like 'EMPACAR Y%' then jsonb_build_object('CAJA DE CARTÓN', 240, 'TARIMA DE MADERA TRATADA', 3, 'ESQUINERO', 12, 'FLEJE', 1, 'ETIQUETA DE LOTE', 243) else '{}' end));
    end loop;
    -- Fertirriego según el plan de cada etapa.
    for e in select x.etapa, x.n, x.p, x.k, x.ca, x.mg, t.dia_inicio, t.dia_fin from public.cul_plan_nutricion x join public.cul_etapas t on t.localidad_id = 882 and t.numero = x.etapa where x.localidad_id = 882 and x.k > 0 loop
      for k in 1..2 loop
        v_f := l.fecha_trasplante + e.dia_inicio + (e.dia_fin - e.dia_inicio) * k / 3; continue when v_f >= h;
        insert into ev (f, o, t, p) select v_f, 3, 'fert', jsonb_build_object('lote_id', v, 'fert', q.c, 'cantidad_kg', q.kg, 'metodo', case when e.etapa = 2 then 'AL SUELO' else 'FERTIRRIEGO' end, 'agua_l', round(a * 3.5), 'ph', 6.1, 'ce', 2.2)
        from (values (3, round(a / 10000 * e.k / 0.46 / 2 * (0.85 + 0.04 * r.o), 1)), (5, round(a / 10000 * e.ca / 0.26 / 2 * (0.85 + 0.04 * r.o), 1)), (2, round(a / 10000 * e.p / 0.61 / 2 * (0.85 + 0.04 * r.o), 1)), (6, round(a / 10000 * e.mg / 0.16 / 2, 1))) q(c, kg) where q.kg > 0;
      end loop;
    end loop;
    -- Aplicaciones con carencia, siempre antes del primer corte.
    insert into ev (f, o, t, p) select l.fecha_trasplante + q.d, 4, 'aplicar', jsonb_build_object('lote_id', v, 'fito', q.fi, 'plaga', q.pg, 'cantidad', 0.5, 'aplicador', 'APLICADOR DE PRUEBA') from (values (12, 7, 'MINADOR'), (18, 1, 'MOSCA BLANCA'), (30, 5, 'OÍDIO'), (43, 4, 'MOHO GRIS'), (58, 6, 'MANCHA BACTERIANA'), (72, 2, 'TRIPS')) q(d, fi, pg) where l.fecha_trasplante + q.d < h;
    -- Clima y riego: cada semana desde la siembra y todos los días de la última semana.
    insert into public.cul_mediciones (organizacion_id, localidad_id, lote_id, fecha, temp_max, temp_min, humedad, ph, ce, riego_l, lluvia_mm, viento_kmh, radiacion)
    select v_org, 882, v, g::date, case when r.o = 4 and h - g::date < 2 then 34 else 25 + (extract(doy from g)::int % 4) end, 16 + (extract(doy from g)::int % 3), case when g::date < l.fecha_trasplante then 78 else 63 + (extract(doy from g)::int % 6) end, 6 + (extract(doy from g)::int % 4) / 10.0, 2.1, round(a * (2.4 + (extract(doy from g)::int % 5) / 4.0)), case when extract(doy from g)::int % 4 = 0 then 9 else 0 end, 8 + extract(doy from g)::int % 6, 17.5
    from (select generate_series(l.fecha_siembra, h, '7 days') g union select generate_series(greatest(l.fecha_siembra, h - 6), h, '1 day')) z;
    insert into public.cul_monitoreos (organizacion_id, localidad_id, lote_id, plaga_id, fecha, conteo) select v_org, 882, v, p.id, g::date, case when p.codigo = 1 then (extract(doy from g)::int + r.o) % 4 when p.codigo = 2 then (extract(doy from g)::int + r.o) % 3 else 0 end
    from generate_series(l.fecha_trasplante, h - 1, '7 days') g, public.cul_plagas p where p.localidad_id = 882 and p.codigo in (1, 2, 3);
    -- Cortes de los lotes que ya cosechan, con su mano de obra, sus cajas y sus ventas en plaza.
    if r.d >= 85 then for k in 1..5 loop v_f := l.fecha_trasplante + 78 + k * 7; continue when v_f >= h;
      insert into ev (f, o, t, p) values (v_f, 5, 'corte', jsonb_build_object('lote_id', v, 'hora', '07:00', 'cuadrilla', 'CUADRILLA DE PRUEBA', 'color', 'PINTÓN', 'kg_grande', round(a * 1.15 + k * 90), 'kg_mediano', round(a * 0.72 + k * 60), 'kg_local', round(a * 0.33 + k * 30), 'kg_rechazo', round(a * 0.07 + k * 12), 'motivo_rechazo', (array['CICATRICES', 'RAJADURA', 'GOLPE DE SOL', 'FALTA DE COLOR', 'DAÑO DE INSECTO'])[k])),
        (v_f, 6, 'gasto', jsonb_build_object('lote_id', v, 'etapa', 7, 'rubro', 'MANO DE OBRA', 'descripcion', 'CUADRILLA DE CORTE ' || k, 'forma', 'TRASLADO', 'total', 980)),
        (v_f, 6, 'gasto', jsonb_build_object('lote_id', v, 'etapa', 7, 'rubro', 'EMPAQUE', 'descripcion', 'CAJAS DEL CORTE ' || k, 'forma', 'TRASLADO', 'producto', 'CAJA PLÁSTICA DE COSECHA', 'cantidad', 25)),
        (v_f + 1, 7, 'venta', jsonb_build_object('lote_id', v, 'corte', k, 'cliente', (array['PRUEBA · MAYORISTA LA TERMINAL', 'PRUEBA · MAYORISTA CENMA', 'PRUEBA · SUPERMERCADO EL CENTRO', 'PRUEBA · RESTAURANTES UNIDOS', 'PRUEBA · TIENDA LA HUERTA'])[k], 'documento', 'PRUEBA-V' || r.o || k, 'forma', case when k % 2 = 0 then 'CRÉDITO' else 'CONTADO' end, 'medio', case when k % 2 = 1 then 'TRANSFERENCIA' end, 'referencia', 'PRUEBA-D' || r.o || k, 'precio', l.precio_esperado, 'vence', v_f + 31));
      if k = 2 then insert into ev (f, o, t, p) values (least(h - 1, v_f + 20), 8, 'cobro', jsonb_build_object('documento', 'PRUEBA-V' || r.o || k, 'referencia', 'PRUEBA-C' || r.o || k, 'parte', 1)); end if;
    end loop; end if;
    n := n + 1;
  end loop;

  -- ---------- Compras: cada producto del catálogo entra a su bodega ----------
  create temp table pre (n text, q numeric, c numeric) on commit drop; insert into pre select i.nombre, q.q, q.c from public.cul_insumos i join lateral (select case
      when i.nombre in ('TABARÉ F1', 'TOLIMAN F1', 'DANIELA F1', 'RETANA F1', 'JUMAY F1', 'TACANA F1') then 7000 when i.nombre like '% F1' or i.nombre like 'SEMILLA CRIOLLA%' then 500 when i.nombre = 'ESQUEJE ENRAIZADO' then 13000 when i.nombre = 'PLÁNTULA EN BANDEJA' then 400
      when i.nombre = 'BANDEJA DE 128 CAVIDADES' then 420 when i.nombre = 'BANDEJA DE 200 CAVIDADES' then 90 when i.rubro = 'MATERIAL DE SIEMBRA' and i.unidad = 'SACO' then 30 when i.rubro = 'MATERIAL DE SIEMBRA' then 60 when i.nombre like 'ACOLCHADO%' then 20 when i.nombre = 'CINTILLA DE RIEGO' then 30 when i.nombre = 'CONECTOR DE CINTILLA' then 1500 when i.nombre = 'GRAPA PARA TOMATE' then 42000
      when i.nombre = 'RAFIA' then 90 when i.nombre = 'TUTOR' then 4000 when i.nombre like 'TRAMPA%' then 150 when i.nombre = 'TIJERA DE PODA' then 20 when i.nombre = 'FILTRO DE RIEGO' then 14 when i.nombre = 'ARCO DE MACROTÚNEL' then 60 when i.rubro = 'INSUMOS' then 4 when i.nombre like 'CAL DOL%' then 1600 when i.nombre in ('NITRATO DE POTASIO 13-0-46', 'NITRATO DE CALCIO 15.5-0-0 + 26 CAO') then 900
      when i.nombre in ('BORO', 'SULFATO DE ZINC') then 25 when i.rubro = 'FERTILIZANTES' and i.unidad = 'SACO' then 120 when i.rubro = 'FERTILIZANTES' then 500 when i.rubro = 'FITOSANITARIOS' then 14 when i.nombre = 'CAJA DE CARTÓN' then 3200 when i.nombre = 'CAJA PLÁSTICA DE COSECHA' then 400 when i.nombre = 'ESQUINERO' then 200 when i.nombre = 'FLEJE' then 12 when i.nombre = 'TARIMA DE MADERA TRATADA' then 45 when i.nombre = 'ETIQUETA DE LOTE' then 5000
      when i.nombre = 'SOLUCIÓN CLORADA' then 220 when i.nombre = 'GUANTES' then 260 else 60 end q,
      case when i.nombre like '% F1' then 0.95 when i.nombre like 'SEMILLA%' then 0.2 when i.nombre = 'ESQUEJE ENRAIZADO' then 1.25 when i.nombre = 'PLÁNTULA EN BANDEJA' then 1.5 when i.nombre like 'BANDEJA%' then 12.5 when i.nombre = 'TURBA' then 260 when i.rubro = 'MATERIAL DE SIEMBRA' and i.unidad = 'SACO' then 70 when i.nombre = 'ENRAIZADOR' then 85 when i.rubro = 'MATERIAL DE SIEMBRA' then 22
      when i.nombre like 'ACOLCHADO%' then 950 when i.nombre = 'CINTILLA DE RIEGO' then 1150 when i.nombre = 'CONECTOR DE CINTILLA' then 2.5 when i.nombre = 'GRAPA PARA TOMATE' then 0.1 when i.nombre = 'RAFIA' then 95 when i.nombre = 'TUTOR' then 3 when i.nombre like 'TRAMPA%' then 6 when i.nombre = 'TIJERA DE PODA' then 85 when i.nombre = 'FILTRO DE RIEGO' then 240 when i.nombre = 'ARCO DE MACROTÚNEL' then 110 when i.rubro = 'INSUMOS' then 850
      when i.nombre like 'CAL DOL%' then 1.2 when i.nombre in ('BORO', 'SULFATO DE ZINC') then 28 when i.rubro = 'FERTILIZANTES' and i.unidad = 'SACO' then 45 when i.nombre like 'NITRATO DE POT%' then 16 when i.rubro = 'FERTILIZANTES' then 9.5 when i.rubro = 'FITOSANITARIOS' then 285 when i.nombre = 'CAJA DE CARTÓN' then 6.5 when i.nombre = 'CAJA PLÁSTICA DE COSECHA' then 38 when i.nombre = 'ESQUINERO' then 4 when i.nombre = 'FLEJE' then 180
      when i.nombre = 'TARIMA DE MADERA TRATADA' then 75 when i.nombre = 'ETIQUETA DE LOTE' then 0.15 when i.nombre = 'JABÓN DE MANOS' then 35 when i.nombre = 'SOLUCIÓN CLORADA' then 18 when i.nombre = 'GUANTES' then 6 else 25 end c) q on true where i.localidad_id = 882 and i.activo;
  -- La mayor parte al inicio y el resto en una segunda compra: así el costo promedio cambia y se ve en el Kardex.
  for k in 1..2 loop
    for r in select i.rubro, row_number() over (order by i.rubro) o, jsonb_agg(jsonb_build_object('producto_id', i.id, 'bodega_id', pg_temp.bod(i.nombre), 'cantidad', x.c, 'valor', round(x.c * p.c * case k when 1 then 1 else 1.04 end, 2), 'lote', case when i.rubro in ('FITOSANITARIOS', 'MATERIAL DE SIEMBRA', 'FERTILIZANTES') then 'LP-' || i.codigo || '-' || k end, 'vence', case when i.rubro = 'FITOSANITARIOS' then case when i.nombre = 'SPINOSAD' then h + 25 else h + 300 end when i.rubro = 'MATERIAL DE SIEMBRA' and i.unidad = 'UNIDAD' and i.nombre like '% F1' then h + 180 end)) ls
      from pre p join public.cul_insumos i on i.localidad_id = 882 and i.nombre = p.n cross join lateral (select case when k = 1 then z.u else p.q - z.u end c from (select ceil(p.q * case when i.rubro = 'MATERIAL DE SIEMBRA' then 0.9 else 0.7 end) u) z) x where x.c > 0 group by i.rubro loop
      insert into ev (f, o, t, p) values (d0 + case k when 1 then 0 else 83 end + r.o::int, 1, 'compra', jsonb_build_object('lineas', r.ls, 'proveedor', 'PRUEBA · ' || (array['EMPAQUES DEL VALLE', 'AGROSERVICIO EL SURCO', 'FERTILIZANTES LA RAÍZ', 'RIEGOS Y PLÁSTICOS DEL SUR', 'SEMILLAS DEL ALTIPLANO', 'HIGIENE INDUSTRIAL'])[r.o], 'documento', 'PRUEBA-F' || k || r.o, 'forma', case when r.o % 2 = 0 then 'CRÉDITO' else 'CONTADO' end, 'medio', case when r.o % 2 = 1 then case when k = 1 then 'TRANSFERENCIA' else 'CHEQUE' end end, 'referencia', 'PRUEBA-P' || k || r.o, 'vence_pago', d0 + case k when 1 then 0 else 83 end + r.o::int + 45));
      if r.o % 2 = 0 and (k = 1 or r.o = 2) then insert into ev (f, o, t, p) values (least(h - 1, d0 + case k when 1 then 0 else 83 end + r.o::int + 40), 8, 'pago', jsonb_build_object('documento', 'PRUEBA-F' || k || r.o, 'referencia', 'PRUEBA-PG' || k || r.o, 'parte', case when k = 1 then 1 else 0.5 end)); end if;
    end loop;
  end loop;
  insert into ev (f, o, t, p) values (d0 + 20, 2, 'traslado', '{"producto": "ENRAIZADOR", "a": "P3", "cantidad": 5, "observaciones": "PARA EL TRASPLANTE"}'), (d0 + 60, 2, 'traslado', '{"producto": "TIJERA DE PODA", "a": "P4", "cantidad": 3, "observaciones": "PARA LA PODA"}'), (d0 + 100, 2, 'traslado', '{"producto": "GUANTES", "a": "P7", "cantidad": 20, "observaciones": "PARA LA COSECHA"}'),
    (d0 + 70, 9, 'ajuste', '{"producto": "TURBA", "dif": -1, "motivo": "SACO ROTO"}'), (d0 + 120, 9, 'ajuste', '{"producto": "TRAMPA AMARILLA", "dif": -4, "motivo": "MERMA"}'), (h - 3, 9, 'ajuste', '{"producto": "ESQUINERO", "dif": 6, "motivo": "CONTEO FÍSICO"}');
  -- Mínimos y máximos, para ver qué hace falta comprar.
  update public.cul_insumos i set minimo = round(p.q * 0.15), maximo = p.q from pre p where i.localidad_id = 882 and i.nombre = p.n;

  -- ---------- 8 inversiones y los gastos generales de cada mes ----------
  insert into ev (f, o, t, p) select d0 + x.o::int, 1, 'inversion', jsonb_build_object('clase', x.c, 'descripcion', 'PRUEBA · ' || x.d, 'etapa', x.e, 'total', x.v, 'iva', round(x.v - x.v / 1.12, 2), 'vida_meses', x.m, 'forma', case when x.o in (1, 3) then 'CRÉDITO' else 'CONTADO' end, 'medio', case when x.o not in (1, 3) then 'TRANSFERENCIA' end, 'proveedor', 'PRUEBA · ESTRUCTURAS DEL CAMPO', 'documento', 'PRUEBA-I' || x.o, 'referencia', 'PRUEBA-IN' || x.o, 'vence', h + case x.o when 1 then 60 else -10 end)
  from (values (1, 'ESTRUCTURAS', 'NAVE METÁLICA DE 2,500 M²', 3, 184800, 120), (2, 'ESTRUCTURAS', 'VIVERO CON MALLA ANTIVIRUS', 1, 44800, 96), (3, 'SISTEMA DE RIEGO', 'CABEZAL DE FERTIRRIEGO CON FILTROS', 4, 39200, 60), (4, 'SISTEMA DE RIEGO', 'RESERVORIO Y BOMBA', 2, 28000, 60), (5, 'MAQUINARIA Y EQUIPO', 'MOTOCULTOR', 2, 22400, 60), (6, 'MAQUINARIA Y EQUIPO', 'CUARTO FRÍO', 8, 67200, 84), (7, 'OTROS ACTIVOS', 'MEDIDORES DE PH, CE Y CLIMA', 5, 8960, 36), (8, 'OTROS ACTIVOS', 'BÁSCULA Y MESA DE CLASIFICACIÓN', 7, 11200, 48)) x(o, c, d, e, v, m);
  for k in 0..4 loop v_f := (date_trunc('month', h) - (5 - k) * interval '1 month' + interval '27 days')::date; continue when v_f <= d0 + 6 or v_f >= h;
    insert into ev (f, o, t, p) values (v_f, 9, 'gasto', jsonb_build_object('rubro', 'RIEGO Y ENERGÍA', 'descripcion', 'ENERGÍA ELÉCTRICA DEL MES', 'total', 2240 + k * 112, 'iva', round((2240 + k * 112) - (2240 + k * 112) / 1.12, 2), 'forma', 'CONTADO', 'medio', 'TRANSFERENCIA', 'proveedor', 'PRUEBA · ENERGÍA DEL VALLE', 'documento', 'PRUEBA-E' || k, 'referencia', 'PRUEBA-EN' || k)),
      (v_f, 9, 'gasto', jsonb_build_object('rubro', 'TRANSPORTE', 'descripcion', 'FLETES INTERNOS DEL MES', 'total', 1120, 'iva', 120, 'forma', 'CRÉDITO', 'proveedor', 'PRUEBA · TRANSPORTES LA RUTA', 'documento', 'PRUEBA-T' || k, 'vence', v_f + 30)); if k < 3 then insert into ev (f, o, t, p) values (v_f + 25, 9, 'pago', jsonb_build_object('documento', 'PRUEBA-T' || k, 'referencia', 'PRUEBA-TP' || k, 'parte', 1)); end if; end loop;
  insert into ev (f, o, t, p) select (m + interval '1 month - 1 day')::date, 12, 'depreciar', jsonb_build_object('a', extract(year from m), 'm', extract(month from m)) from generate_series(date_trunc('month', d0), date_trunc('month', h) - interval '1 month', '1 month') m where (m + interval '1 month - 1 day')::date < h and (m + interval '1 month - 1 day')::date > d0 + 8;

  -- ---------- 5 exportaciones con su packing list ----------
  insert into ev (f, o, t, p) select (select fecha_trasplante from public.cul_lotes where localidad_id = 882 and codigo = x.lo) + 78 + x.co * 7 + 1, 10, 'exportar', to_jsonb(x) from (values (1, 'PRUEBA-01', 1, 'EL SALVADOR', 'PRUEBA · IMPORTADORA CUSCATLÁN', 'SAN SALVADOR, EL SALVADOR (FICTICIO)', 'LA HACHADURA', 'SAN SALVADOR', 1.10, true), (2, 'PRUEBA-01', 2, 'ESTADOS UNIDOS', 'PRUEBA · FRESH PRODUCE DEMO LLC', 'MIAMI, FLORIDA (FICTICIO)', 'PUERTO BARRIOS', 'MIAMI', 1.45, true), (3, 'PRUEBA-01', 3, 'HONDURAS', 'PRUEBA · DISTRIBUIDORA COPÁN', 'SAN PEDRO SULA, HONDURAS (FICTICIO)', 'EL FLORIDO', 'SAN PEDRO SULA', 1.05, true), (4, 'PRUEBA-01', 5, 'CANADÁ', 'PRUEBA · NORTHERN GREENS DEMO', 'TORONTO, ONTARIO (FICTICIO)', 'PUERTO QUETZAL', 'VANCOUVER', 1.60, false), (5, 'PRUEBA-02', 2, 'ESTADOS UNIDOS', 'PRUEBA · FRESH PRODUCE DEMO LLC', 'MIAMI, FLORIDA (FICTICIO)', 'PUERTO BARRIOS', 'MIAMI', 1.40, false)) x(n, lo, co, dest, cli, dir, sale, llega, usd, cobrado);

  -- ---------- Enfermedades y plagas en distintos invernaderos ----------
  insert into ev (f, o, t, p) select (select greatest(fecha_siembra + 1, fecha_trasplante + x.d) from public.cul_lotes where localidad_id = 882 and codigo = 'PRUEBA-0' || x.lo), 7, 'caso', to_jsonb(x) from (values
    (1, 20, 'MARCHITEZ POR FUSARIUM', 120, 3, 3, 'SEVERA', 'CONTROLADA', 'Se eliminaron las plantas y se desinfectó el camellón.', true), (1, 55, 'OÍDIO', 200, 8, 0, 'LEVE', 'CONTROLADA', 'Se aplicó azufre y se mejoró la ventilación.', false), (1, 98, 'RAJADURA DEL FRUTO', 150, 6, 0, 'LEVE', 'CONTROLADA', 'Se emparejó el riego.', false), (2, 38, 'TIZÓN TEMPRANO', 180, 7, 1, 'MODERADA', 'CONTROLADA', 'Deshoje sanitario y fungicida.', true), (2, 88, 'MOHO GRIS', 160, 5, 2, 'MODERADA', 'EN TRATAMIENTO', 'Se bajó la humedad y se retiraron flores enfermas.', true),
    (3, 25, 'MANCHA BACTERIANA', 140, 4, 1, 'MODERADA', 'CONTROLADA', 'Bactericida y herramienta desinfectada.', true), (3, 60, 'ARAÑA ROJA', 100, 6, 0, 'LEVE', 'EN TRATAMIENTO', 'Acaricida en los focos.', false), (4, 30, 'RIZADO AMARILLO', 200, 5, 5, 'SEVERA', 'EN TRATAMIENTO', 'Plantas eliminadas y control de mosca blanca.', true), (4, 41, 'CAÍDA DE FLORES', 120, 9, 0, 'LEVE', 'EN OBSERVACIÓN', 'Se revisa la temperatura de la noche.', false), (5, 15, 'TIZÓN TARDÍO', 150, 2, 2, 'MODERADA', 'EN TRATAMIENTO', 'Preventivo y menos agua en la hoja.', true),
    (6, 2, 'MAL DEL TALLUELO', 90, 2, 2, 'LEVE', 'EN OBSERVACIÓN', 'Trichoderma al suelo.', true), (7, -20, 'NEMATODO AGALLADOR', 60, 1, 1, 'LEVE', 'CONTROLADA', 'Bandejas cambiadas.', true), (8, -30, 'MAL DEL TALLUELO', 80, 2, 2, 'LEVE', 'EN OBSERVACIÓN', 'Se retiró la bandeja afectada.', false)) x(lo, d, pl, rev, enf, eli, sev, est, acc, lab);
end $$;

-- ---------- Todo se ejecuta en orden de fecha, como pasaría en la finca ----------
do $$
declare h date := public.cul_hoy(); r record; p jsonb; v bigint; w bigint; x record; v_b bigint := (select id from public.cuentas_bancarias where localidad_id = 882 and numero = 'PRUEBA-CULTIVO'); inv bigint[]; q numeric; s numeric; i bigint; g record; tar bigint[]; v_f bigint; v_t numeric; j jsonb; m bigint;
begin
  if not exists (select 1 from ev) then return; end if;
  select array_agg(id order by id) into inv from public.cul_invernaderos where localidad_id = 882 and nombre like 'PRUEBA · %';
  -- Controles sanitarios de las 8 fincas: licencias vigentes y revisiones del último mes.
  for x in select f.id, row_number() over (order by f.codigo) o from public.cul_fincas f where f.localidad_id = 882 and f.nombre like 'PRUEBA · %' loop
    insert into public.cul_controles (organizacion_id, localidad_id, control_id, finca_id, fecha, vence, resultado, valor, responsable, referencia, accion)
    select b.organizacion_id, 882, b.id, x.id, case when b.frecuencia_dias = 0 then h - 190 else h - (x.o % 3)::int end, case when b.frecuencia_dias = 0 then h + 175 end, case when b.codigo = 15 and x.o = 4 then 'NO CUMPLE' else 'CUMPLE' end, case when b.unidad is not null then coalesce(case when b.limite_min = 0 then 0 else (b.limite_min + b.limite_max) / 2 end, b.limite_max) end, 'INSPECTOR DE PRUEBA', 'PRUEBA-C' || b.codigo || x.o, case when b.codigo = 15 and x.o = 4 then 'REPONER EL DESINFECTANTE' end
    from public.cul_controles_base b where b.localidad_id = 882 and b.activo and b.ambito = 'FINCA' and (x.o <= 3 or b.codigo in (1, 5, 10, 15, 26, 27));
  end loop;
  insert into public.cul_controles (organizacion_id, localidad_id, control_id, persona, fecha, vence, resultado, responsable, referencia)
  select b.organizacion_id, 882, b.id, case when b.ambito = 'PERSONA' then 'PRUEBA · PERSONA ' || y.g end, h - 100, h + 200, 'CUMPLE', 'INSPECTOR DE PRUEBA', 'PRUEBA-' || b.codigo || '-' || y.g from public.cul_controles_base b, generate_series(1, 8) y(g) where b.localidad_id = 882 and b.activo and (b.ambito = 'PERSONA' or (b.ambito = 'EMPRESA' and y.g = 1));

  for r in select * from ev order by f, o, id loop p := r.p;
    begin
    case r.t
      when 'compra' then p := p || jsonb_build_object('fecha', r.f, 'cuenta_bancaria_id', v_b); select sum((e->>'valor')::numeric) into v_t from jsonb_array_elements(p->'lineas') e; perform public.cul_insumo_entrada(882, p || jsonb_build_object('iva', round(v_t - v_t / 1.12, 2)));
      when 'inversion' then perform public.cul_inversion_guardar(882, p || jsonb_build_object('fecha', r.f, 'cuenta_bancaria_id', v_b));
      when 'depreciar' then perform public.cul_depreciar_int(882, (p->>'a')::int, (p->>'m')::int);
      when 'ubicar' then perform public.cul_ubicar((p - 'inv') || jsonb_build_object('fecha', r.f, 'invernadero_id', inv[(p->>'inv')::int]));
      when 'mover' then select * into x from public.cul_ubicaciones where lote_id = (p->>'lote_id')::bigint and estado = 'VIGENTE' and fecha_salida is null order by plantas desc limit 1; perform public.cul_ubicar(jsonb_build_object('origen_id', x.id, 'invernadero_id', inv[(p->>'inv')::int], 'plantas', x.plantas, 'camas', p->>'camas', 'fecha', r.f, 'responsable', 'ENCARGADO DE PRUEBA'));
      when 'retirar' then select id into v from public.cul_ubicaciones where lote_id = (p->>'lote_id')::bigint and estado = 'VIGENTE' and fecha_salida is null order by plantas desc limit 1; perform public.cul_ubicacion_retirar(v, p || jsonb_build_object('fecha', r.f));
      when 'labor' then perform public.cul_labor_hacer((p->>'id')::bigint, jsonb_build_object('fecha', r.f, 'responsable', 'CUADRILLA DE PRUEBA', 'horas', p->'horas', 'costo_hora', 14, 'observaciones', 'Dato de ejemplo.', 'insumos', pg_temp.con(p->'insumos')));
      when 'fert' then select z.id, i2.nombre into x from public.cul_fertilizantes z join public.cul_insumos i2 on i2.id = z.producto_id where z.localidad_id = 882 and z.codigo = (r.p->>'fert')::int; perform public.cul_fertilizar((p->>'lote_id')::bigint, p || jsonb_build_object('fecha', r.f, 'fertilizante_id', x.id, 'bodega_id', pg_temp.bod(x.nombre), 'responsable', 'ENCARGADO DE RIEGO'));
      when 'aplicar' then select z.id, i2.nombre into x from public.cul_fitosanitarios z join public.cul_insumos i2 on i2.id = z.producto_id where z.localidad_id = 882 and z.registro_maga = 'PRUEBA-F' || (p->>'fito'); perform public.cul_aplicar((p->>'lote_id')::bigint, p || jsonb_build_object('fecha', r.f, 'fitosanitario_id', x.id, 'plaga_id', (select id from public.cul_plagas where localidad_id = 882 and nombre = p->>'plaga'), 'bodega_id', pg_temp.bod(x.nombre), 'observaciones', 'Dato de ejemplo.'));
      when 'corte' then perform public.cul_corte_guardar((p->>'lote_id')::bigint, p || jsonb_build_object('fecha', r.f));
      when 'gasto' then
        if p ? 'producto' then p := (p - 'producto') || jsonb_build_object('producto_id', pg_temp.ins(p->>'producto'), 'bodega_id', pg_temp.bod(p->>'producto')); end if; perform public.cul_gasto_int(882, p || jsonb_build_object('fecha', r.f, 'cuenta_bancaria_id', v_b));
      when 'venta' then select round((kg_total - kg_rechazo) * case when exists (select 1 from ev z where z.t = 'exportar' and z.p->>'lo' = l.codigo and (z.p->>'co')::int = k.numero) then 0.30 else 0.85 end) into q from public.cul_cortes k join public.cul_lotes l on l.id = k.lote_id where k.lote_id = (p->>'lote_id')::bigint and k.numero = (p->>'corte')::int and k.estado = 'VIGENTE';
        v_t := round(q * (p->>'precio')::numeric * 1.12, 2); perform public.cul_venta_guardar((p->>'lote_id')::bigint, p || jsonb_build_object('fecha', r.f, 'kg', q, 'total', v_t, 'iva', round(v_t - v_t / 1.12, 2), 'cuenta_bancaria_id', v_b));
      when 'cobro' then select id, valor + iva t into x from public.cul_ventas where localidad_id = 882 and documento = p->>'documento' and estado = 'VIGENTE'; perform public.cul_pagar('COBRO', x.id, jsonb_build_object('fecha', r.f, 'valor', x.t, 'medio', 'TRANSFERENCIA', 'cuenta_bancaria_id', v_b, 'referencia', p->>'referencia'));
      when 'pago' then select id, total t into x from public.cul_documentos where localidad_id = 882 and documento = p->>'documento' and estado = 'VIGENTE'; perform public.cul_pagar('PAGO', x.id, jsonb_build_object('fecha', r.f, 'valor', round(x.t * (p->>'parte')::numeric, 2), 'medio', 'TRANSFERENCIA', 'cuenta_bancaria_id', v_b, 'referencia', p->>'referencia'));
      when 'traslado' then perform public.cul_insumo_traslado(882, jsonb_build_object('fecha', r.f, 'producto_id', pg_temp.ins(p->>'producto'), 'de', pg_temp.bod(p->>'producto'), 'a', (select id from public.cul_bodegas where localidad_id = 882 and codigo = p->>'a'), 'cantidad', p->'cantidad', 'observaciones', p->>'observaciones'));
      when 'ajuste' then i := pg_temp.ins(p->>'producto'); perform public.cul_insumo_ajuste(882, jsonb_build_object('fecha', r.f, 'producto_id', i, 'bodega_id', pg_temp.bod(p->>'producto'), 'contado', public.cul_insumo_existencia_int(i, pg_temp.bod(p->>'producto')) + (p->>'dif')::numeric, 'motivo', p->>'motivo'));
      when 'caso' then select * into g from public.cul_lotes where localidad_id = 882 and codigo = 'PRUEBA-0' || (p->>'lo'); v := null;
        if r.f < h then v := public.cul_muestra_guardar(jsonb_build_object('lote_id', g.id, 'muestra_base_id', (select id from public.cul_muestras_base where localidad_id = 882 and etapa = public.cul_etapa_de(g.id, r.f) order by laboratorio = (p->>'lab')::boolean desc, id limit 1), 'fecha', r.f, 'cantidad', 20, 'lugar', 'CAMA ' || (r.id % 9 + 1), 'responsable', 'INSPECTOR DE PRUEBA', 'laboratorio', case when (p->>'lab')::boolean then 'PRUEBA · LABORATORIO FITOSANITARIO' end, 'documento', 'PRUEBA-L' || r.id, 'resultado', 'ENFERMA', 'fecha_resultado', least(h, r.f + 2)));
        end if;
        perform public.cul_caso_guardar(jsonb_build_object('lote_id', g.id, 'plaga_id', (select id from public.cul_plagas where localidad_id = 882 and nombre = p->>'pl'), 'muestra_id', v, 'fecha', r.f, 'revisadas', p->'rev', 'enfermas', p->'enf', 'eliminadas', p->'eli', 'severidad', p->>'sev', 'sector', 'CAMA ' || (r.id % 9 + 1), 'accion', p->>'acc', 'responsable', 'INSPECTOR DE PRUEBA', 'estado', p->>'est', 'fecha_control', least(h, r.f + 9), 'observaciones', 'Dato de ejemplo.'));
        if (p->>'eli')::int > 0 and r.f < h then select id into v from public.cul_ubicaciones where lote_id = g.id and estado = 'VIGENTE' and fecha_salida is null and fecha_entrada <= r.f order by plantas desc limit 1; if v is not null then perform public.cul_ubicacion_retirar(v, jsonb_build_object('plantas', p->'eli', 'fecha', r.f, 'motivo', 'ELIMINADAS POR ' || (p->>'pl'))); end if; end if;
      when 'exportar' then
        select * into g from public.cul_lotes where localidad_id = 882 and codigo = p->>'lo'; select id into v from public.cul_cortes where lote_id = g.id and numero = (p->>'co')::int and estado = 'VIGENTE';
        select array_agg(id) into tar from public.cul_tarimas where false; select coalesce(max(id), 0) into w from public.cul_tarimas;
        perform public.cul_tarima_guardar(v, jsonb_build_object('tarimas', 3, 'cajas', 80, 'kg', 960, 'temperatura', 11.5, 'calibre', (array['GRANDE', 'MEDIANO', 'GRANDE', 'MEDIANO', 'GRANDE'])[(p->>'n')::int], 'fecha', r.f)); select array_agg(id) into tar from public.cul_tarimas where id > w and lote_id = g.id;
        m := public.cul_embarque_guardar(882, null, jsonb_build_object('fecha_salida', case when (p->>'n')::int = 5 then h + 1 else r.f + 2 end, 'destino', p->>'dest', 'cliente', p->>'cli', 'transporte', 'PRUEBA · TRANSPORTES REFRIGERADOS', 'placa', 'C-000PR' || (p->>'n'), 'observaciones', 'Dato de ejemplo.')); perform public.cul_embarque_tarimas(m, tar);
        perform public.cul_packing_datos(m, jsonb_build_object('cliente', p->>'cli', 'consignatario_id', 'PRUEBA-' || (p->>'n'), 'consignatario_direccion', p->>'dir', 'consignatario_contacto', 'Contacto de ejemplo', 'notificar', 'EL MISMO CONSIGNATARIO', 'contenedor', 'PRUE000000' || (p->>'n'), 'marchamo', 'MP-000' || (p->>'n'), 'puerto_salida', p->>'sale', 'puerto_llegada', p->>'llega', 'marcas', 'PRUEBA / TOMATE / LOTE ' || g.codigo));
        perform public.cul_packing_pesos(m);
        perform public.cul_gasto_int(882, jsonb_build_object('embarque_id', m, 'fecha', r.f, 'rubro', 'EXPORTACIÓN', 'clase', z.c, 'descripcion', z.c, 'total', z.v, 'iva', case when z.i then round(z.v - z.v / 1.12, 2) else 0 end, 'forma', 'CRÉDITO', 'proveedor', 'PRUEBA · ' || z.pr, 'documento', 'PRUEBA-X' || (p->>'n') || z.o, 'vence', r.f + 30)) from (values (1, 'AGENTE ADUANAL', 896, true, 'AGENCIA ADUANAL DEL ISTMO'), (2, 'FLETE INTERNACIONAL', 2800, false, 'TRANSPORTES REFRIGERADOS'), (3, 'CERTIFICADOS Y PERMISOS', 350, false, 'TRÁMITES FITOSANITARIOS')) z(o, c, v, i, pr);
        perform public.cul_gasto_int(882, jsonb_build_object('lote_id', g.id, 'etapa', 8, 'fecha', r.f, 'rubro', 'EMPAQUE', 'descripcion', 'EMPAQUE DEL EMBARQUE ' || (p->>'n'), 'forma', 'TRASLADO', 'producto_id', pg_temp.ins(z.n), 'bodega_id', pg_temp.bod(z.n), 'cantidad', z.q)) from (values ('CAJA DE CARTÓN', 240), ('TARIMA DE MADERA TRATADA', 3), ('ESQUINERO', 12), ('ETIQUETA DE LOTE', 243)) z(n, q);
        perform public.cul_embarque_facturar(m, jsonb_build_object('fecha', r.f, 'valor_me', round(2880 * (p->>'usd')::numeric, 2), 'moneda', 'USD', 'tipo_cambio', 7.65, 'forma', 'CRÉDITO', 'factura', 'PRUEBA-EXP-' || (p->>'n'), 'incoterm', 'FCA', 'duca', 'PRUEBA-DUCA-' || (p->>'n')));
        perform public.cul_packing_emitir(m); update public.cul_embarques set pl_fecha = r.f where id = m;
        for x in select b.id from public.cul_controles_base b where b.localidad_id = 882 and b.ambito = 'EMBARQUE' and b.activo loop perform public.cul_control_guardar(882, jsonb_build_object('control_id', x.id, 'embarque_id', m, 'fecha', r.f, 'resultado', 'CUMPLE', 'responsable', 'INSPECTOR DE PRUEBA', 'referencia', 'PRUEBA-CE' || (p->>'n'), 'vence', h + 90)); end loop;
        insert into public.cul_temperaturas (organizacion_id, localidad_id, embarque_id, momento, temperatura) select g.organizacion_id, 882, m, r.f + time '08:00' + z * interval '3 hours', (array[12.6, 12.1, 11.8, 11.4, 11.2, 11.0, 11.3, 11.5])[z] from generate_series(1, 8) z;
        for x in select id, orden from public.cul_embarque_requisitos where embarque_id = m and not listo and ((p->>'n')::int < 5 or orden < 6) loop perform public.cul_requisito(x.id, true, 'PRUEBA-RQ' || (p->>'n') || x.orden); update public.cul_embarque_requisitos set fecha = r.f where id = x.id; end loop;
        if (p->>'n')::int < 5 then perform public.cul_embarque_estado(m, 'DESPACHAR', null); update public.cul_embarques set despachado_en = (r.f + 2) + time '06:00' where id = m; end if;
        if (p->>'cobrado')::boolean then insert into ev (f, o, t, p) values (least(h - 1, r.f + 18), 99, 'x', '{}'); perform public.cul_embarque_cobrar(m, jsonb_build_object('fecha', least(h - 1, r.f + 18), 'valor_me', round(2880 * (p->>'usd')::numeric, 2), 'tipo_cambio', 7.65 + (p->>'n')::int * 0.01, 'medio', 'TRANSFERENCIA', 'cuenta_bancaria_id', v_b, 'referencia', 'PRUEBA-EX' || (p->>'n'))); end if;
      else null;
    end case;
    exception when others then raise exception '% % % → %', r.f, r.t, left(p::text, 260), sqlerrm; end;
  end loop;
end $$;

-- ---------- Registros de los procesos externos e internos, con supervisión ----------
do $$
declare h date := public.cul_hoy(); x public.cul_procesos; l record; c jsonb; d jsonb; v_id bigint; k integer; v numeric; t integer; m integer := 0; f date; v_inv bigint; v_v bigint := (select id from public.cul_viveros where localidad_id = 882 and registro = 'PRUEBA-V1'); tope integer; largo integer;
begin
  if not exists (select 1 from ev) then return; end if;
  for x in select * from public.cul_procesos where localidad_id = 882 and activo and fuente is null order by codigo loop
    for l in select z.id, z.codigo, z.plantas, h - coalesce(z.trasplante_real, z.fecha_trasplante) ddt, z.fecha_siembra, coalesce(z.trasplante_real, z.fecha_trasplante) tr from public.cul_lotes z where x.ambito = 'LOTE' and z.localidad_id = 882 and z.codigo like 'PRUEBA-%' and (x.sistemas = '{}' or z.sistema = any (x.sistemas))
      union all select f1.id, 'FINCA', 0, 60, h - 60, h - 60 from (select id from public.cul_fincas where localidad_id = 882 and nombre like 'PRUEBA · %' order by codigo limit 2) f1 where x.ambito = 'FINCA' loop
      continue when x.ambito = 'LOTE' and l.ddt < coalesce(x.dia_desde, -999);
      -- Los que se repiten quedan repartidos en toda la vida del lote; los de una vez, en su fecha.
      largo := case when x.ambito = 'FINCA' then 56 else least(l.ddt, coalesce(x.dia_hasta, 120)) - coalesce(x.dia_desde, 0) end; tope := case when x.cada_dias = 0 and x.ambito = 'LOTE' then 0 else least(4, largo / greatest(x.cada_dias, 1)) end;
      for k in 0..tope loop
        f := case when x.ambito = 'FINCA' then h - k * (56 / greatest(tope, 1)) when tope = 0 then least(h - 1, l.tr + case when x.dia_hasta is null then coalesce(x.dia_desde, 0) else least(x.dia_hasta, greatest(coalesce(x.dia_desde, 0), 0)) end) else l.tr + coalesce(x.dia_desde, 0) + largo * k / tope end; f := least(h, greatest(f, l.fecha_siembra)); m := m + 1; d := '{}';
        for c in select * from jsonb_array_elements(x.campos) loop
          if c->>'tipo' = 'num' then
            v := case when c ? 'min' and c ? 'max' then round(((c->>'min')::numeric + (c->>'max')::numeric) / 2, 1) when c ? 'min' then (c->>'min')::numeric + 4 else 40 end; v := coalesce(case c->>'k' when 'cantidad' then l.plantas when 'hojas' then case when x.codigo in (1, 11) then 4 else 2 end when 'presion_ent' then 28 when 'presion_sal' then 22 end, v);
            if c->>'k' = 'humedad' and m % 11 = 0 then v := 84; end if;
            d := d || jsonb_build_object(c->>'k', case when x.suma is null then v when c->>'k' = 'recibido' then 1000 when c->>'k' = 'primera' then 620 when c->>'k' = 'segunda' then 240 when c->>'k' = 'tercera' then 90 when c->>'k' = 'descarte' then 50 else v end);
          elsif c->>'tipo' = 'si' then d := d || jsonb_build_object(c->>'k', coalesce((c->>'bien')::boolean, true));
          elsif c->>'tipo' = 'sel' then d := d || jsonb_build_object(c->>'k', c->'op'->>((k + 0) % greatest(1, jsonb_array_length(c->'op') - jsonb_array_length(coalesce(c->'malo', '[]')))));
          elsif c->>'tipo' = 'vivero' then d := d || jsonb_build_object(c->>'k', v_v); else d := d || jsonb_build_object(c->>'k', 'DATO DE EJEMPLO'); end if;
        end loop;
        v_inv := null; if x.ambito = 'LOTE' then select u.invernadero_id into v_inv from public.cul_ubicaciones u where u.lote_id = l.id and u.estado = 'VIGENTE' and u.fecha_entrada <= f and (u.fecha_salida is null or u.fecha_salida >= f) order by u.fecha_entrada desc, u.id desc limit 1; end if;
        begin
          v_id := public.cul_registro_guardar(jsonb_build_object('proceso_id', x.id, 'lote_id', case when x.ambito = 'LOTE' then l.id end, 'finca_id', case when x.ambito = 'FINCA' then l.id end, 'invernadero_id', v_inv, 'fecha', f, 'hora', '08:00', 'datos', d, 'responsable', 'ENCARGADO DE PRUEBA', 'observaciones', 'Dato de ejemplo.'));
        exception when others then raise exception 'Proceso % lote % %: %', x.codigo, l.codigo, f, sqlerrm; end;
        if m % 13 = 0 then perform public.cul_registro_supervisar(v_id, 'POR CORREGIR', 'Repetir la revisión y anotar la medida.'); elsif f < h - 1 then perform public.cul_registro_supervisar(v_id, 'CONFORME', case when (select cardinality(fuera) from public.cul_registros where id = v_id) > 0 then 'Se corrigió el mismo día.' end); end if;
      end loop;
    end loop;
  end loop;
end $$;

-- ---------- Documentos de control de calidad en cada etapa ----------
do $$
declare h date := public.cul_hoy(); x record; v jsonb; r jsonb; q jsonb; n integer := 0; v_f date; v_id bigint;
begin
  if not exists (select 1 from ev) then return; end if;
  perform public.cul_calidad_formatos_int(882);
  for x in select f.id formato, f.codigo, f.ambito, l.id lote, null::bigint finca, null::bigint emb, l.fecha_siembra desde, least(h, l.trasplante_real + e.dia_fin - 1, coalesce(l.trasplante_real, l.fecha_trasplante) + e.dia_fin - 1) fin from public.cul_lotes l join public.cul_calidad_formatos f on f.localidad_id = 882 and f.ambito = 'LOTE' and f.activo and (f.obligatorio or (f.codigo = 807 and l.codigo = 'PRUEBA-01') or f.codigo = 404) join public.cul_etapas e on e.localidad_id = 882 and e.numero = f.etapa
      where l.localidad_id = 882 and l.codigo like 'PRUEBA-%' and coalesce(l.trasplante_real, l.fecha_trasplante) + e.dia_inicio <= h
    union all select f.id, f.codigo, f.ambito, null, z.id, null, h - 60, h - 20 from public.cul_calidad_formatos f, (select id from public.cul_fincas where localidad_id = 882 and nombre like 'PRUEBA · %' order by codigo limit 2) z where f.localidad_id = 882 and f.ambito = 'FINCA' and f.activo and f.obligatorio
    union all select f.id, f.codigo, f.ambito, null, null, null, h - 60, h - 30 from public.cul_calidad_formatos f where f.localidad_id = 882 and f.ambito = 'EMPRESA' and f.activo
    union all select f.id, f.codigo, f.ambito, null, null, m.id, m.factura_fecha, m.factura_fecha from public.cul_calidad_formatos f, public.cul_embarques m where f.localidad_id = 882 and f.ambito = 'EMBARQUE' and f.activo and f.obligatorio and m.localidad_id = 882 and m.factura like 'PRUEBA-EXP-%' order by 4 nulls last, 2 loop
    v_f := greatest(least(x.fin, h), x.desde); v := public.cul_calidad_prellenar(x.formato, x.lote, x.emb, v_f); r := v->'respuestas';
    for q in select * from jsonb_array_elements(v->'puntos') loop
      continue when r ? (q->>'c') or not coalesce((q->>'o')::boolean, false);
      r := r || jsonb_build_object(q->>'c', case q->>'tp' when 'S' then to_jsonb('SÍ'::text) when 'F' then to_jsonb(v_f::text) when 'L' then q->'op'->(case when x.codigo = 802 then 1 else 0 end) when 'T' then to_jsonb('DATO DE EJEMPLO'::text)
        else to_jsonb(case when q ? 'mn' and q ? 'mx' then round(((q->>'mn')::numeric + (q->>'mx')::numeric) / 2, 2) when q ? 'mn' then (q->>'mn')::numeric else round(coalesce((q->>'mx')::numeric / 2, 6.8), 1) end) end);
    end loop;
    begin
      v_id := public.cul_calidad_guardar(882, jsonb_build_object('formato_id', x.formato, 'lote_id', x.lote, 'finca_id', x.finca, 'embarque_id', x.emb, 'fecha', v_f, 'respuestas', r, 'responsable', 'INSPECTOR DE PRUEBA', 'revisado', 'JEFE DE CALIDAD DE PRUEBA', 'observaciones', 'DATO DE EJEMPLO', 'accion', 'CORREGIR Y VOLVER A MEDIR', 'accion_limite', v_f + 7, 'emitir', true)); n := n + 1;
    exception when others then raise exception 'Formato % %: %', x.codigo, v_f, sqlerrm; end;
    if n % 6 > 0 and exists (select 1 from public.cul_calidad_documentos where id = v_id and resultado = 'NO CUMPLE') then perform public.cul_calidad_cerrar(v_id, least(h, v_f + 3), 'SE CORRIGIÓ Y SE VOLVIÓ A MEDIR'); end if;
  end loop;
end $$;

-- ---------- El lote 1 termina su ciclo: sale del invernadero y se cierra ----------
do $$
declare h date := public.cul_hoy(); r record;
begin
  if not exists (select 1 from ev) then return; end if;
  perform public.cul_lote_estado((select id from public.cul_lotes where localidad_id = 882 and codigo = 'PRUEBA-01'), 'CERRAR', null, h);
end $$;

commit;
select codigo, estado, plantas from public.cul_lotes where localidad_id = 882 and codigo like 'PRUEBA-%' order by codigo;
