-- =============================================================================
-- Datos de prueba de Contabilidad › Registros para la empresa 1-01 (localidad 1).
-- Presupuestos, proyectos, partidas recurrentes, provisiones y diferidos y
-- cuentas intercompañía. Todo es ficticio y empieza con «PRUEBA · ».
-- NO genera pólizas: recurrentes y diferidos inician en enero de 2027.
-- Se puede repetir: cada parte se omite si sus datos de prueba ya están.
-- Para retirarlos: quitar_datos_prueba_registros_contables_1_01.sql
-- =============================================================================

-- ===== Parte 1 · Cuentas de cada rubro (para calcular lo ejecutado) =====
insert into public.presupuesto_rubro_cuentas (organizacion_id, localidad_id, rubro_id, cuenta_codigo)
select e.organizacion_id, 1, r.id, trim(c)
from (values
  ('101','7010110,7010111'),('102','7010112,7010113'),('103','70104'),('104','40101,411'),('105','70103'),('106','70301'),('107','70102'),
  ('201','6101,6201,6301'),('202','6102,6103,6202,6203,6302,6303'),('204','6108,6208,6308'),('205','6107,6207,6307'),('206','6209'),('207','6110,6210,6310'),
  ('208','6104,6105,6106,6204,6205,6206,6304,6305,6306'),('209','6125'),('210','6112,6113,6211,6212,6247,6311,6312'),
  ('302','70201'),('303','70203,70205'),('304','6020212'),('401','6141,6230,6249'),('402','6232'),('403','6231'),('404','6119,6218'),('405','6120,6219,6251'),
  ('406','6130,6226,6227,6237,6317'),('407','6235,6242'),('408','6221,6248,6020208'),('409','6234'),('410','6228,6229'),('411','6126,6142'),('412','6114,6213,6313'),
  ('414','6241'),('415','6127,6243'),('416','6222,6236,6239,6320'),('503','6214')) v(rubro, cuentas)
join public.rubros_presupuesto r on r.codigo::text = v.rubro
join public.localidades e on e.id = 1
cross join lateral unnest(string_to_array(v.cuentas, ',')) c
on conflict (localidad_id, rubro_id, cuenta_codigo) do nothing;

-- ===== Parte 2 · Presupuestos =====
do $$
declare
  v_org bigint; b record; r record; v_id bigint; v_real numeric; v_base numeric; m numeric[]; i integer; d1 integer; d2 integer;
  v_sub text := (select id::text from public.perfiles where activo and rol_id = 'superadministrador' order by creado_en limit 1);
begin
  select organizacion_id into v_org from public.localidades where id = 1;
  if v_org is null then raise notice 'No existe la localidad 1.'; return; end if;
  if exists (select 1 from public.presupuestos where localidad_id = 1 and descripcion like 'PRUEBA · %') then raise notice 'Los presupuestos de prueba ya están.'; return; end if;
  for b in select * from (values
    (1, 'PRESUPUESTO MAESTRO', 'ANUAL', 1, 'EN EJECUCIÓN', 'Presupuesto maestro 2026', '101,102,103,104,105,106,201,202,204,205,206,207,208,209,210,302,303,304,401,402,403,404,405,406,407,408,409,410,411,412,413,414,415,416,501,502,503', 1.04),
    (2, 'PRESUPUESTO DE INGRESOS', 'ANUAL', 1, 'EN EJECUCIÓN', 'Ingresos 2026: ventas, servicios, intereses y comisiones', '101,102,103,104,105,106,107', 1.08),
    (3, 'PRESUPUESTO DE GASTOS DE OPERACIÓN', 'ANUAL', 1, 'EN EJECUCIÓN', 'Gastos de operación 2026', '401,402,403,404,405,406,407,408,409,410,411,412,413,414,415,416,503', 0.97),
    (4, 'PRESUPUESTO DE PERSONAL (PLANILLA)', 'ANUAL', 1, 'EN EJECUCIÓN', 'Planilla 2026: sueldos, bonificación de Q 250, IGSS patronal 12.67 % y prestaciones', '201,202,203,204,205,206,207,208,209,210', 1.05),
    (5, 'PRESUPUESTO DE INVERSIÓN (CAPITAL)', 'ANUAL', 1, 'APROBADO', 'Inversiones 2026: equipo de cómputo, vehículos y sistema', '601,602,603,604,605', 1),
    (6, 'PRESUPUESTO DE CAJA (FLUJO DE EFECTIVO)', 'TRIMESTRAL', 4, 'EN REVISIÓN', 'Caja del cuarto trimestre: aguinaldo, ISO e ISR trimestral', '101,104,201,204,208,302,401,501,502', 1.02),
    (7, 'PRESUPUESTO FINANCIERO', 'SEMESTRAL', 1, 'CERRADO', 'Gastos financieros del primer semestre', '302,303,304,305', 1.1),
    (8, 'PRESUPUESTO DE COMPRAS', 'MENSUAL', 12, 'FORMULACIÓN', 'Compras de diciembre: papelería, limpieza, mobiliario y equipo', '405,410,601,602', 1),
    (9, 'PRESUPUESTO DE VENTAS', 'ANUAL', 1, 'FORMULACIÓN', 'Ventas 2026 con crecimiento de 15 %', '104', 1.15),
    (10, 'PRESUPUESTO DE CARTERA DE CRÉDITOS', 'SEMESTRAL', 2, 'ANULADO', 'Cartera del segundo semestre (sustituido por el maestro)', '101,102,304', 1)
  ) x(n, tipo, frecuencia, periodo, estado, descripcion, rubros, f) order by n loop
    insert into public.presupuestos (organizacion_id, localidad_id, numero, fecha, tipo, anio, frecuencia, periodo, estado, descripcion, escenario)
    values (v_org, 1, 0, date '2025-11-15' + b.n * 3, b.tipo, 2026, b.frecuencia, b.periodo, 'FORMULACIÓN', 'PRUEBA · ' || b.descripcion, 'BASE') returning id into v_id;
    select extract(month from fecha_inicio), extract(month from fecha_fin) into d1, d2 from public.presupuestos where id = v_id;
    for r in select k.id, k.codigo::text as codigo, k.naturaleza from public.rubros_presupuesto k where k.codigo::text = any (string_to_array(b.rubros, ',')) order by k.codigo loop
      select coalesce(sum(case when r.naturaleza = 'INGRESO' then li.haber - li.debe else li.debe - li.haber end), 0) into v_real
      from public.partida_lineas li join public.partidas pa on pa.id = li.partida_id join public.cuentas c on c.id = li.cuenta_id
      where pa.localidad_id = 1 and pa.anio = 2026 and pa.estado = 'VIGENTE'
        and exists (select 1 from public.presupuesto_rubro_cuentas rc where rc.localidad_id = 1 and rc.rubro_id = r.id and c.codigo like rc.cuenta_codigo || '%');
      v_base := case when v_real > 1200 then v_real / 12 else case r.codigo when '201' then 45000 when '203' then 2500 when '209' then 1500 when '305' then 900 when '402' then 4800 when '409' then 3500
        when '413' then 3200 when '501' then 14000 when '502' then 7500 when '601' then 4500 when '602' then 6500 when '603' then 15000 when '604' then 8000 when '605' then 5000 else 100 end end;
      m := array_fill(null::numeric, array[12]);
      for i in d1..d2 loop
        -- ISR e ISO se pagan por trimestre; lo demás se reparte con una estacionalidad leve.
        m[i] := case when r.codigo in ('501', '502') then case when i in (1, 4, 7, 10) then round(v_base * 3 * b.f, -2) else 0 end
                     else round(v_base * b.f * (1 + 0.06 * sin(i::double precision)::numeric), case when v_base < 5000 then -1 else -2 end) end;
      end loop;
      insert into public.presupuesto_lineas (presupuesto_id, rubro_id, supuesto, m1, m2, m3, m4, m5, m6, m7, m8, m9, m10, m11, m12)
      values (v_id, r.id, case r.codigo when '208' then 'IGSS 10.67 % + IRTRA 1 % + INTECAP 1 % sobre sueldos' when '204' then 'Aguinaldo: 8.33 % mensual (Decreto 76-78)' when '205' then 'Bono 14: 8.33 % mensual (Decreto 42-92)'
          when '207' then 'Indemnización: 9.72 % mensual, incluye doceavas de aguinaldo y bono 14' when '202' then 'Q 250 por empleado más incentivo sobre metas' when '501' then 'Pagos trimestrales del régimen sobre utilidades (25 %)'
          when '502' then 'ISO: 1 % anual pagado por trimestre, acreditable al ISR' when '503' then 'IUSI trimestral, timbres y otros' when '304' then 'Hasta 3 % de la cartera, límite deducible del ISR' else null end,
        m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8], m[9], m[10], m[11], m[12]);
    end loop;
    if b.estado in ('EN EJECUCIÓN', 'CERRADO', 'APROBADO') then
      update public.presupuestos set estado = 'APROBADO', revisado_por = 'SISTEMA', revisado_en = now() where id = v_id;
      if b.estado <> 'APROBADO' then
        perform set_config('request.jwt.claims', json_build_object('sub', v_sub, 'role', 'authenticated')::text, true);
        perform public.calcular_ejecucion_presupuesto(v_id);
        perform set_config('request.jwt.claims', '', true);
        -- El cálculo toma todo el año: en el semestral cerrado solo cuentan sus meses.
        if b.n = 7 then update public.presupuesto_lineas set e7 = 0, e8 = 0, e9 = 0, e10 = 0, e11 = 0, e12 = 0 where presupuesto_id = v_id; end if;
      end if;
      if b.estado = 'CERRADO' then update public.presupuestos set estado = 'CERRADO' where id = v_id; end if;
    elsif b.estado = 'EN REVISIÓN' then update public.presupuestos set estado = 'EN REVISIÓN', enviado_por = 'SISTEMA', enviado_en = now() where id = v_id;
    elsif b.estado = 'ANULADO' then update public.presupuestos set estado = 'ANULADO', motivo_devolucion = 'Sustituido por el presupuesto maestro' where id = v_id;
    end if;
  end loop;
end $$;

-- ===== Parte 3 · Proyectos y costos por fase =====
do $$
declare
  v_org bigint; p record; f record; v_p bigint; v_f bigint; v_f1 bigint; v_cd numeric; v_pre numeric; v_mano numeric; v_mat numeric; v_sub numeric; v_otr numeric; v_av numeric; v_cobrado numeric; n integer;
begin
  select organizacion_id into v_org from public.localidades where id = 1;
  if v_org is null or exists (select 1 from public.proyectos where localidad_id = 1 and nombre like 'PRUEBA · %') then raise notice 'Los proyectos de prueba ya están o no existe la localidad 1.'; return; end if;
  for p in select * from (values
    (1, 'Cocina industrial de restaurante, zona 10', 'Restaurante de Prueba Uno, S. A.', 'Responsable de prueba A', 'ACTIVO', date '2026-07-01', date '2027-02-28', 1250000, 62, 'Contrato por precio fijo. Anticipo de 20 %.'),
    (2, 'Ampliación de bodega en Mixco', 'Distribuidora de Prueba Dos, S. A.', 'Responsable de prueba B', 'ACTIVO', date '2026-05-04', date '2027-01-30', 2100000, 78, 'Incluye licencia municipal de construcción y estudio de suelos.'),
    (3, 'Línea de producción de panadería, Quetzaltenango', 'Panificadora de Prueba Tres, S. A.', 'Responsable de prueba C', 'ACTIVO', date '2026-09-01', date '2027-04-30', 860000, 35, 'Equipo importado: DAI e IVA de importación a cargo del cliente.'),
    (4, 'Sistema de refrigeración, supermercado de Escuintla', 'Supermercado de Prueba Cuatro, S. A.', 'Responsable de prueba B', 'ACTIVO', date '2026-10-05', date '2027-03-31', 540000, 28, 'Garantía de 12 meses y fianza de conservación de obra.'),
    (5, 'Remodelación de oficinas centrales', 'Proyecto interno', 'Responsable de prueba A', 'ACTIVO', date '2026-08-03', date '2027-01-15', 320000, 90, 'Obra propia: se capitaliza al terminar.'),
    (6, 'Instalación eléctrica y paneles solares', 'Hotel de Prueba Seis, S. A.', 'Responsable de prueba D', 'SUSPENDIDO', date '2026-04-06', date '2026-12-15', 780000, 40, 'Suspendido: falta una autorización.'),
    (7, 'Clínica dental en Antigua Guatemala', 'Clínica de Prueba Siete, S. A.', 'Responsable de prueba C', 'TERMINADO', date '2026-01-12', date '2026-06-30', 690000, 100, 'Entregado con acta de recepción definitiva.'),
    (8, 'Mantenimiento anual de equipos 2026', 'Comedores de Prueba Ocho', 'Responsable de prueba D', 'TERMINADO', date '2026-01-02', date '2026-12-15', 240000, 100, 'Doce visitas de mantenimiento preventivo.'),
    (9, 'Centro de distribución en Villa Nueva', 'Alimentos de Prueba Nueve, S. A.', 'Responsable de prueba A', 'PROPUESTA', date '2027-02-01', date '2027-11-30', 3400000, 0, 'Oferta presentada; vigencia de 60 días.'),
    (10, 'Equipamiento de cafetería universitaria', 'Fundación de Prueba Diez', 'Responsable de prueba C', 'PROPUESTA', date '2027-01-18', date '2027-05-31', 415000, 0, 'Pendiente de adjudicación.')
  ) x(n, nombre, cliente, responsable, estado, inicio, fin, contrato, avance, obs) order by n loop
    insert into public.proyectos (organizacion_id, localidad_id, codigo, nombre, cliente, responsable, estado, inicio, fin, contrato, retencion_pct, observaciones)
    values (v_org, 1, 'PRU-' || lpad(p.n::text, 2, '0'), 'PRUEBA · ' || p.nombre, p.cliente, p.responsable, p.estado, p.inicio, p.fin, p.contrato, case when p.n in (5, 8) then 0 else 5 end, p.obs) returning id into v_p;
    v_cd := p.contrato * (0.70 + (p.n % 4) * 0.03); v_f1 := null;
    for f in select * from (values (1, 'Diseño, licencias y planificación', 0.10, 0.55, 0.05, 0.25), (2, 'Obra civil e instalaciones', 0.30, 0.35, 0.40, 0.20), (3, 'Suministro de materiales y equipo', 0.40, 0.08, 0.80, 0.07), (4, 'Montaje, pruebas y entrega', 0.20, 0.45, 0.20, 0.28)) y(n, nombre, peso, a, b, c) order by n loop
      v_pre := round(v_cd * f.peso, -2); v_mano := round(v_pre * f.a, 2); v_mat := round(v_pre * f.b, 2); v_sub := round(v_pre * f.c, 2); v_otr := v_pre - v_mano - v_mat - v_sub;
      -- El avance se llena fase por fase hasta sumar el avance del proyecto.
      v_av := greatest(0, least(100, round((p.avance / 100.0 - case f.n when 1 then 0 when 2 then 0.10 when 3 then 0.40 else 0.80 end) / f.peso * 100)));
      insert into public.proyecto_fases (proyecto_id, codigo, nombre, mano, materiales, subcontratos, otros, avance) values (v_p, 'F' || f.n, f.nombre, v_mano, v_mat, v_sub, v_otr, v_av) returning id into v_f;
      v_f1 := coalesce(v_f1, v_f);
      if v_av > 0 then
        n := f.n - 1;
        insert into public.proyecto_movimientos (proyecto_id, fase_id, tipo, rubro, fecha, descripcion, documento, valor)
        select v_p, v_f, 'COSTO', z.rubro, least(p.inicio + n * 35 + z.dias, date '2026-12-28'), z.d, 'PRU-' || p.n || f.n || z.dias, round(z.v * v_av / 100 * (0.94 + ((p.n * 3 + f.n * 5) % 12) / 100.0), 2)
        from (values ('MANO', v_mano, 14, 'Planilla de obra con IGSS patronal y prestaciones'), ('MATERIALES', v_mat, 20, 'Materiales y equipo según factura, sin IVA'), ('SUBCONTRATOS', v_sub, 26, 'Estimación de subcontratista'), ('OTROS', v_otr, 29, 'Fletes, seguros y gastos indirectos')) z(rubro, v, dias, d) where z.v > 0;
      end if;
      if v_av > 0 and v_av < 100 then
        insert into public.proyecto_movimientos (proyecto_id, fase_id, tipo, rubro, fecha, descripcion, documento, valor)
        values (v_p, v_f, 'COMPROMISO', 'MATERIALES', date '2026-12-10', 'Orden de compra pendiente de recibir', 'PRU-OC-' || p.n || f.n, round(v_mat * (100 - v_av) / 100 * 0.6 + 1, 2));
      end if;
    end loop;
    if p.n in (1, 2, 7) then
      insert into public.proyecto_movimientos (proyecto_id, fase_id, tipo, fecha, descripcion, documento, valor, costo)
      values (v_p, v_f1, 'CAMBIO', p.inicio + 45, 'Orden de cambio: trabajos adicionales autorizados por el cliente', 'PRU-CAM-' || p.n, round(p.contrato * 0.04, 2), round(p.contrato * 0.028, 2));
    end if;
    if p.avance > 0 then
      -- Se cobra algo menos que lo avanzado; los terminados, todo el contrato vigente.
      v_cobrado := case when p.avance = 100 then p.contrato * (case when p.n = 7 then 1.04 else 1 end) else p.contrato * (p.avance - 6) / 100.0 end;
      insert into public.proyecto_movimientos (proyecto_id, tipo, fecha, descripcion, documento, valor)
      select v_p, 'COBRO', least(p.inicio + 30 + (g - 1) * 40, date '2026-12-28'), case g when 1 then 'Anticipo del contrato' else 'Cobro por avance No. ' || (g - 1) end, 'PRU-FEL-' || p.n || g, round(v_cobrado * (array[0.20, 0.35, 0.45])[g], 2) from generate_series(1, 3) g;
      if p.n = 7 then insert into public.proyecto_movimientos (proyecto_id, tipo, fecha, descripcion, documento, valor) values (v_p, 'LIBERACIÓN', date '2026-09-30', 'Devolución de la retención con el finiquito', 'PRU-FIN-7', round(v_cobrado * 0.05, 2)); end if;
      insert into public.proyecto_subcontratistas (proyecto_id, nombre, trabajo, contrato, aseguradora, poliza, vence)
      values (v_p, 'Instalaciones Eléctricas de Prueba, S. A.', 'Instalación eléctrica y tableros', round(v_cd * 0.09, 2), 'Aseguradora de Prueba, S. A.', 'PRU-RC-' || p.n || '1', case when p.n in (2, 6) then date '2026-11-30' when p.n = 1 then date '2027-01-20' else p.fin + 180 end),
             (v_p, 'Obra Gris de Prueba y Compañía', 'Obra civil y acabados', round(v_cd * 0.07, 2), 'Afianzadora de Prueba, S. A.', 'PRU-FC-' || p.n || '2', p.fin + 365);
    end if;
  end loop;
end $$;

-- ===== Parte 4 · Partidas recurrentes (vigentes desde enero de 2027) =====
do $$
declare v_org bigint; t record; v_id bigint; v_cod integer; v_n integer := 0;
begin
  select organizacion_id into v_org from public.localidades where id = 1;
  if v_org is null or exists (select 1 from public.partidas_recurrentes where localidad_id = 1 and descripcion like 'PRUEBA · %') then raise notice 'Las partidas recurrentes de prueba ya están o no existe la localidad 1.'; return; end if;
  select coalesce(max(codigo::integer), 0) into v_cod from public.partidas_recurrentes where localidad_id = 1;
  for t in select * from jsonb_to_recordset('[
    {"d":"Alquiler de oficinas con IVA y retención de ISR 5 %","s":"PD","l":[["6230",18000,0],["11301",2160,0],["2010203",0,900],["21110102",0,19260]]},
    {"d":"Energía eléctrica","s":"PD","l":[["6232",4850,0],["11301",582,0],["21110102",0,5432]]},
    {"d":"Telefonía e internet","s":"PD","l":[["6218",3200,0],["11301",384,0],["21110102",0,3584]]},
    {"d":"Seguridad y vigilancia","s":"PD","l":[["6234",9500,0],["11301",1140,0],["21110102",0,10640]]},
    {"d":"Honorarios de auditoría con retención de ISR 5 %","s":"PD","l":[["6221",7500,0],["11301",900,0],["2010203",0,375],["21110102",0,8025]]},
    {"d":"Bonificación incentivo de Q 250 a 12 empleados (Decreto 37-2001)","s":"PN","l":[["6202",3000,0],["2111080103",0,3000]]},
    {"d":"Cuota patronal: IGSS 10.67 %, IRTRA 1 % e INTECAP 1 %","s":"PN","l":[["6204",9069.50,0],["6205",850,0],["6206",850,0],["21110702",0,10769.50]]},
    {"d":"Provisión de aguinaldo, bono 14 e indemnización","s":"PPR","l":[["6208",7083.33,0],["6207",7083.33,0],["6210",8263.89,0],["2010307",0,7083.33],["2010308",0,7083.33],["2010310",0,8263.89]]},
    {"d":"Depreciación: mobiliario 20 %, cómputo 33.33 % y vehículos 20 %","s":"PDA","l":[["624101",666.67,0],["624102",1388.75,0],["624104",3000,0],["1020203",0,666.67],["1020204",0,1388.75],["1020205",0,3000]]},
    {"d":"Cuota de préstamo bancario: capital e intereses","s":"PB","l":[["2010502",8333.33,0],["70201",4166.67,0],["1010103",0,12500]]},
    {"d":"Limpieza de oficinas (contrato terminado)","s":"PD","i":1,"l":[["6228",4200,0],["11301",504,0],["21110102",0,4704]]}]'::jsonb) as x(d text, s text, i integer, l jsonb) loop
    v_cod := v_cod + 1; v_n := v_n + 1;
    insert into public.partidas_recurrentes (organizacion_id, localidad_id, codigo, descripcion, tipo_partida_id, anio_desde, mes_desde, anio_hasta, mes_hasta, activa)
    values (v_org, 1, v_cod, 'PRUEBA · ' || t.d, (select id from public.tipos_partida where siglas = t.s limit 1), 2027, 1,
            case when v_n % 2 = 0 or t.i = 1 then 2027 end, case when t.i = 1 then 1 when v_n % 2 = 0 then 12 end, t.i is null) returning id into v_id;
    insert into public.partida_recurrente_lineas (recurrente_id, linea, cuenta_codigo, concepto, debe, haber)
    select v_id, o, e ->> 0, t.d, (e ->> 1)::numeric, (e ->> 2)::numeric from jsonb_array_elements(t.l) with ordinality q(e, o);
  end loop;
end $$;

-- ===== Parte 5 · Provisiones y diferidos (desde enero de 2027) =====
insert into public.diferidos (organizacion_id, localidad_id, codigo, descripcion, tipo, cuenta_debe, cuenta_haber, monto_total, cuotas, anio_inicio, mes_inicio, documento, activo)
select l.organizacion_id, 1, (select coalesce(max(codigo::integer), 0) from public.diferidos where localidad_id = 1) + v.n, 'PRUEBA · ' || v.d, v.t, v.a, v.b, v.m, v.c, 2027, 1, 'PRU-DIF-' || v.n, true
from public.localidades l, (values
  (1, 'Seguro de vehículos, póliza anual', 'GASTO DIFERIDO', '6235', '1010601', 24000, 12),
  (2, 'Seguro de gastos médicos, póliza anual', 'GASTO DIFERIDO', '6242', '1010601', 36000, 12),
  (3, 'Alquiler de oficina pagado por trimestre', 'GASTO DIFERIDO', '6230', '1010602', 54000, 3),
  (4, 'Licencias de software anuales', 'GASTO DIFERIDO', '6251', '1010604', 18000, 12),
  (5, 'IUSI del año: 9 por millar sobre Q 1,200,000', 'GASTO DIFERIDO', '6214', '1010604', 10800, 12),
  (6, 'Aguinaldo: un sueldo por año (Decreto 76-78)', 'PROVISIÓN', '6208', '2010307', 85000, 12),
  (7, 'Bono 14: un sueldo por año (Decreto 42-92)', 'PROVISIÓN', '6207', '2010308', 85000, 12),
  (8, 'Indemnización: 9.72 % del sueldo', 'PROVISIÓN', '6210', '2010310', 99166.67, 12),
  (9, 'Vacaciones: 15 días hábiles por año', 'PROVISIÓN', '6209', '2010309', 42500, 12),
  (10, 'Mantenimiento anual cobrado por anticipado', 'INGRESO DIFERIDO', '2010402', '4010103', 48000, 12),
  (11, 'Gastos de organización: 20 % anual', 'AMORTIZACIÓN', '6020211', '1020503', 30000, 60),
  (12, 'Sistema contable: tres años', 'AMORTIZACIÓN', '6020211', '1020303', 45000, 36)) v(n, d, t, a, b, m, c)
where l.id = 1 and not exists (select 1 from public.diferidos where localidad_id = 1 and descripcion like 'PRUEBA · %');

-- ===== Parte 6 · Cuentas intercompañía (localidades 1 y 14) =====
-- Al consolidar se elimina el saldo de estas cuentas: solo quedan activas las que
-- no tienen movimiento con terceros en la empresa.
insert into public.cuentas_intercompania (organizacion_id, descripcion, localidad_a_id, cuenta_a, localidad_b_id, cuenta_b, activo)
select a.organizacion_id, 'PRUEBA · ' || v.d, a.id, v.ca, b.id, v.cb, v.act
from public.localidades a join public.localidades b on b.id = 14 and b.organizacion_id = a.organizacion_id
cross join (values
  (1, 'Cuenta corriente por cobrar y por pagar', '1010303', '2010403', true),
  (2, 'Préstamo recibido a largo plazo', '2020102', '1010303', true),
  (3, 'Intereses del préstamo entre empresas', '8010101', '7010101', true),
  (4, 'Intereses por pagar del préstamo', '2010405', '1010303', true),
  (5, 'Alquiler de local entre empresas', '6020201', '4010103', true),
  (6, 'Alquiler pagado por anticipado', '1010602', '2010402', false),
  (7, 'Reintegro de energía eléctrica', '6020202', '4010103', false),
  (8, 'Reintegro de telefonía e internet', '6020204', '4010103', false),
  (9, 'Publicidad compartida', '6010201', '4010103', false),
  (10, 'Anticipos a empleados trasladados', '1010302', '2010401', false)) v(n, d, ca, cb, act)
where a.id = 1 and not exists (select 1 from public.cuentas_intercompania where organizacion_id = a.organizacion_id and descripcion like 'PRUEBA · %')
order by v.n;

select (select count(*) from public.presupuestos where localidad_id = 1 and descripcion like 'PRUEBA · %') as presupuestos,
  (select count(*) from public.proyectos where localidad_id = 1 and nombre like 'PRUEBA · %') as proyectos,
  (select count(*) from public.partidas_recurrentes where localidad_id = 1 and descripcion like 'PRUEBA · %') as recurrentes,
  (select count(*) from public.diferidos where localidad_id = 1 and descripcion like 'PRUEBA · %') as diferidos,
  (select count(*) from public.cuentas_intercompania where descripcion like 'PRUEBA · %') as intercompania;
