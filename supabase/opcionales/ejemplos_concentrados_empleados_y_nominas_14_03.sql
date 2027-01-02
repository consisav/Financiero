-- Ejemplos de personal y nómina de Administración de Concentrados en la empresa 14-03 (datos ficticios, marcados con «PRUEBA»).
-- Mismo esquema de Cultivos (14-01) y Avícola (14-02): diez empleados (3 administrativos y 7 de producción), sus actividades de diciembre de 2026 en las líneas
-- y dos nóminas: primera y segunda quincena, aprobadas, pagadas con una cuenta bancaria de prueba y provisionadas. Las nóminas sí generan pólizas en 14-03.
-- Antes: script 808. Se puede repetir: si ya están, no hace nada. Se retiran con quitar_ejemplos_concentrados_empleados_y_nominas_14_03.sql.
begin;
select set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true);
do $$
declare
  v_org bigint := (select organizacion_id from public.localidades where id = 884); v_b bigint; t text; c text; x record; d date; q integer; v_p bigint; v_dep bigint; v_pue bigint; v_tip bigint; v_pl bigint; v_n integer; v_act text[]; v_lin text[]; v_l bigint; v_o bigint; v_t bigint; v_r jsonb; v_sab boolean; v_trx bigint; v_ori bigint;
  v_tp bigint := (select p.tipo_id from public.nom_empleados e join public.personas p on p.id = e.persona_id where e.localidad_id = 883 and p.tipo_id is not null group by 1 order by count(*) desc limit 1);
begin
  if to_regprocedure('public.nom_asig_planificar_varias(bigint,jsonb)') is null then raise exception 'Falta el script 808.'; end if;
  if (select count(*) from public.con_lineas where localidad_id = 884 and codigo in ('L-01', 'L-02', 'L-03', 'L-04')) < 4 then raise exception 'Faltan las líneas de producción de la planta.'; end if;
  if exists (select 1 from public.nom_empleados where localidad_id = 884 and codigo between 222 and 231) then raise notice 'Los empleados de ejemplo ya están: no se hizo nada.'; return; end if;

  -- ---------- Catálogos generales de nómina, iguales a los de 14-02 (solo los que falten) ----------
  foreach t in array array['nom_parametros', 'nom_conceptos', 'nom_jornadas', 'nom_motivos', 'nom_operaciones_liquidacion', 'nom_tarea_motivos', 'nom_tipos_planilla', 'nom_tipos_prestamo', 'nom_turnos'] loop
    select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into c from information_schema.columns where table_schema = 'public' and table_name = t and column_name not in ('id', 'localidad_id') and column_name not like 'creado%' and column_name not like 'modificado%' and column_name not like 'igss\_%centro%' and is_generated = 'NEVER';
    execute format('insert into public.%1$I (localidad_id, %2$s) select 884, %2$s from public.%1$I a where localidad_id = 883 and %3$s', t, c, case t when 'nom_parametros' then 'not exists (select 1 from public.nom_parametros where localidad_id = 884)'
      else format('codigo::text !~ ''^10[1-5]$'' and not exists (select 1 from public.%I b where b.localidad_id = 884 and b.codigo = a.codigo%s)', t, case t when 'nom_motivos' then ' and b.tipo = a.tipo' else '' end) end);
  end loop;
  -- Transacción contable de la nómina: las mismas cuentas de 14-02, del catálogo de 14-03.
  select id into v_trx from public.transacciones_contables where localidad_id = 884 and modulo_cierre = 'NÓMINAS' and aplica_poliza and estado = 'ACTIVO' order by id limit 1;
  if v_trx is null then
    select t.transaccion_id into v_ori from public.nom_tipos_planilla t where t.localidad_id = 883 and t.codigo = 2;
    select string_agg(tc.cuenta_codigo, ', ') into c from public.transaccion_cuentas tc where tc.transaccion_id = v_ori and not exists (select 1 from public.cuentas k join public.catalogos_cuentas q on q.id = k.catalogo_id where q.localidad_id = 884 and q.activo and k.codigo = tc.cuenta_codigo);
    if c is not null then raise exception 'Faltan cuentas en el catálogo de 14-03: %', c; end if;
    insert into public.transacciones_contables (organizacion_id, localidad_id, descripcion, estado, aplica_poliza, modo_generacion, tipo_transaccion, modulo_cierre)
    select v_org, 884, descripcion, estado, aplica_poliza, modo_generacion, tipo_transaccion, modulo_cierre from public.transacciones_contables where id = v_ori returning id into v_trx;
    insert into public.transaccion_cuentas (transaccion_id, linea, cuenta_codigo, cuenta_id, naturaleza, orden, operacion, columna_nomina, tipo_int_centro, gastos)
    select v_trx, tc.linea, tc.cuenta_codigo, (select k.id from public.cuentas k join public.catalogos_cuentas q on q.id = k.catalogo_id where q.localidad_id = 884 and q.activo and k.codigo = tc.cuenta_codigo order by q.version desc limit 1), tc.naturaleza, tc.orden, tc.operacion, tc.columna_nomina, tc.tipo_int_centro, tc.gastos
    from public.transaccion_cuentas tc where tc.transaccion_id = v_ori;
  end if;
  update public.nom_tipos_planilla set transaccion_id = v_trx where localidad_id = 884;

  -- Cuenta bancaria solo para estos ejemplos: no toca las cuentas de la empresa.
  insert into public.cuentas_bancarias (organizacion_id, localidad_id, banco_id, numero, nombre, moneda_id, saldo_inicial, fecha_saldo_inicial, cuenta_codigo, activo, cheque_inicial, cheque_final)
  values (v_org, 884, (select id from public.bancos order by id limit 1), 'PRUEBA-CONCENTRADOS', 'PRUEBA · CUENTA DE LA PLANTA DE CONCENTRADOS', 1, 150000, '2026-12-01', '1010103', true, 1, 500) returning id into v_b;

  -- ---------- Unidades, puestos, tipos de empleado y empleados ----------
  insert into public.nom_departamentos (organizacion_id, localidad_id, codigo, nombre, descripcion) values
    (v_org, 884, 205, 'ADMINISTRACIÓN DE LA PLANTA', 'PRUEBA · NÓMINA ADMINISTRATIVA DE LA PLANTA'), (v_org, 884, 206, 'PRODUCCIÓN DE CONCENTRADOS', 'PRUEBA · NÓMINA DE PRODUCCIÓN DE LA PLANTA');
  for x in select * from (values
    (222, 'A', 'ADMINISTRACIÓN DE PLANTA', 'PRUEBA · GABRIELA INÉS', 'SOLARES PINTO', 'F', '1984-03-22', '2026-07-01', 8000),
    (223, 'A', 'AUXILIAR CONTABLE DE PLANTA', 'PRUEBA · ESTEBAN JOSUÉ', 'LIMA CARDONA', 'M', '1993-07-11', '2026-07-01', 5000),
    (224, 'A', 'VENTAS Y DESPACHO DE CONCENTRADO', 'PRUEBA · NORMA BEATRIZ', 'CASTRO VELA', 'F', '1991-11-05', '2026-07-16', 4600),
    (225, 'P', 'NUTRICIONISTA Y FORMULACIÓN', 'PRUEBA · RICARDO ADOLFO', 'MENDOZA ARÉVALO', 'M', '1987-01-19', '2026-07-01', 8800),
    (226, 'P', 'ENCARGADO DE PRODUCCIÓN DE PLANTA', 'PRUEBA · VÍCTOR MANUEL', 'CHEN TZOC', 'M', '1981-06-14', '2026-07-01', 5600),
    (227, 'P', 'RECEPCIÓN, SILOS Y BÁSCULA', 'PRUEBA · WALTER IVÁN', 'PEC CHOC', 'M', '1995-09-27', '2026-08-01', 4100),
    (228, 'P', 'MOLIENDA Y MEZCLADO', 'PRUEBA · ADOLFO NEFTALÍ', 'BA CUCUL', 'M', '1994-04-08', '2026-08-01', 4300),
    (229, 'P', 'PELETIZADO Y ENFRIADO', 'PRUEBA · IRMA CONSUELO', 'TIUL ICAL', 'F', '1997-12-02', '2026-08-16', 4200),
    (230, 'P', 'CONTROL DE CALIDAD', 'PRUEBA · PAOLA RENATA', 'GODOY SIS', 'F', '1996-02-16', '2026-09-01', 4800),
    (231, 'P', 'EMPAQUE Y ESTIBA', 'PRUEBA · FREDY ORLANDO', 'MAQUIN COC', 'M', '1999-10-30', '2026-09-01', 3900)) v(cod, ar, pue, nom, ape, gen, nac, ing, sal) loop
    select id into v_dep from public.nom_departamentos where localidad_id = 884 and codigo = case x.ar when 'A' then 205 else 206 end;
    insert into public.nom_puestos (organizacion_id, localidad_id, codigo, nombre, departamento_id, salario_base) values (v_org, 884, x.cod, x.pue, v_dep, x.sal) returning id into v_pue;
    insert into public.nom_tipos_empleado (organizacion_id, localidad_id, codigo, nombre) values (v_org, 884, x.cod, x.pue) returning id into v_tip;
    insert into public.personas (organizacion_id, localidad_id, tipo_id, nombres, apellidos, sexo, fecha_nacimiento, estado_civil, nacionalidad, puesto, observaciones)
    values (v_org, 884, v_tp, x.nom, x.ape, case x.gen when 'M' then 'MASCULINO' else 'FEMENINO' end, x.nac::date, 'SOLTERO', 'GUATEMALTECA', x.pue, 'PRUEBA · DATO DE EJEMPLO DE LA PLANTA DE CONCENTRADOS') returning id into v_p;
    insert into public.nom_empleados (organizacion_id, localidad_id, codigo, nombres, apellidos, genero, fecha_nacimiento, estado_civil, nacionalidad, fecha_ingreso, inicio_puesto, departamento_id, puesto_id, tipo_empleado_id, persona_id, tipo_contrato, jornada, turno_id, salario_base, bonificacion, forma_pago, estado, area, frecuencia_pago, paga_extras, lugar_trabajo)
    values (v_org, 884, x.cod, x.nom, x.ape, x.gen, x.nac::date, 'SOLTERO', 'GUATEMALTECA', x.ing::date, x.ing::date, v_dep, v_pue, v_tip, v_p, 'INDEFINIDO', 'DIURNA', (select min(id) from public.nom_turnos where localidad_id = 884 and nombre = case x.ar when 'A' then 'ADMINISTRATIVO' else 'MATUTINO' end), x.sal, 250, 'TRANSFERENCIA', 'ACTIVO', case x.ar when 'A' then 'ADMINISTRATIVA' else 'PRODUCCIÓN AVÍCOLA' end, 'QUINCENAL', x.ar = 'P', case x.ar when 'A' then 'DENTRO' else 'FUERA' end);
  end loop;

  -- ---------- Novedades de diciembre y un préstamo ----------
  insert into public.nom_novedades (organizacion_id, localidad_id, empleado_id, anio, mes, quincena, clase, concepto_id, cantidad, monto, descripcion)
  select v_org, 884, e.id, 2026, 12, v.q, v.cl, (select id from public.nom_conceptos where localidad_id = 884 and codigo = v.con), v.can, v.mon, 'PRUEBA · ' || v.des
  from (values (227, 1, 'HORAS EXTRA', null, 5, 0, 'DESCARGA DE MAÍZ'), (228, 1, 'HORAS EXTRA', null, 4, 0, 'MEZCLA NOCTURNA'), (231, 1, 'INGRESO', 'B3', 0, 150, 'META DE SACOS'), (224, 1, 'DESCUENTO', 'D1', 0, 75, 'UNIFORME'),
    (229, 2, 'HORAS EXTRA', null, 4, 0, 'PURGA DE LÍNEA'), (228, 2, 'HORAS ASUETO', null, 4, 0, 'MEZCLA DEL 25 DE DICIEMBRE'), (231, 2, 'INGRESO', 'B3', 0, 200, 'META DE SACOS'), (229, 2, 'AUSENCIA', null, 1, 0, 'PERMISO SIN GOCE DEL 22'), (223, 2, 'DESCUENTO', 'D1', 0, 60, 'UNIFORME')) v(cod, q, cl, con, can, mon, des)
  join public.nom_empleados e on e.localidad_id = 884 and e.codigo = v.cod;
  insert into public.nom_prestamos (organizacion_id, localidad_id, empleado_id, tipo, fecha, monto, cuotas, cuota, saldo, descripcion)
  select v_org, 884, id, 'PRÉSTAMO', '2026-12-01', 1000, 4, 250, 1000, 'PRUEBA · PRÉSTAMO PERSONAL' from public.nom_empleados where localidad_id = 884 and codigo = 226;

  -- ---------- Actividades de cada día en las líneas de producción ----------
  for d in select z::date from generate_series('2026-12-01'::date, '2026-12-30'::date, interval '1 day') z where extract(dow from z) <> 0 loop
    v_sab := d = '2026-12-25' or extract(dow from d) = 6;
    for x in select e.id, e.codigo from public.nom_empleados e where e.localidad_id = 884 and e.codigo between 225 and 231 order by e.codigo loop
      continue when (d = '2026-12-25' and x.codigo <> 228) or (d = '2026-12-22' and x.codigo = 229); v_n := (d - '2026-12-01'::date) + x.codigo;
      v_act := case x.codigo when 225 then array['Pesaje y dosificación', 'Toma de muestras y análisis'] when 226 then array['Mezclado', 'Mantenimiento de equipos', 'Revisión de silos y bodegas'] when 227 then array['Recepción y muestreo', 'Limpieza y secado de granos', 'Revisión de silos y bodegas', 'Calibración de básculas']
        when 228 then array['Molienda', 'Mezclado', 'Pesaje y dosificación'] when 229 then array['Peletizado y enfriado', 'Purga y limpieza de línea'] when 230 then array['Toma de muestras y análisis', 'Control de plagas'] else array['Ensacado y sellado', 'Etiquetado y estiba', 'Carga y despacho'] end;
      v_lin := case x.codigo when 229 then array['L-02'] else array['L-01', 'L-02', 'L-03', 'L-04'] end;
      select id into v_t from public.nom_tarea_tipos where localidad_id = 884 and nombre = v_act[1 + v_n % cardinality(v_act)]; if v_t is null then raise exception 'Falta el tipo de actividad %.', v_act[1 + v_n % cardinality(v_act)]; end if;
      select id into v_l from public.con_lineas where localidad_id = 884 and codigo = v_lin[1 + v_n % cardinality(v_lin)];
      -- Si ese día hubo un lote en la línea, la actividad queda en su lote.
      select min(id) into v_o from public.con_ordenes where linea_id = v_l and fecha = d and estado <> 'ANULADA';
      v_r := public.nom_asig_planificar(884, jsonb_build_object('tipo_id', v_t, 'fecha', d, 'instrucciones', 'PRUEBA · ACTIVIDAD DE EJEMPLO', 'lugares', jsonb_build_array(jsonb_build_object('con_linea_id', v_l, 'con_orden_id', v_o, 'area_trabajo', 'TODA LA LÍNEA', 'empleados', jsonb_build_array(jsonb_build_object('id', x.id, 'inicio', '07:00', 'fin', case when v_sab then '11:00' else '15:00' end))))));
    end loop;
  end loop;

  -- ---------- Las dos nóminas, con el mismo cálculo de «Procesar Nómina» ----------
  for q in 1..2 loop
    d := case q when 1 then '2026-12-15'::date else least('2026-12-30'::date, (now() at time zone 'America/Guatemala')::date) end;
    insert into public.nom_planillas (organizacion_id, localidad_id, numero, tipo, anio, mes, quincena, fecha_pago, area) values (v_org, 884, 0, 'ORDINARIA', 2026, 12, q, d, 'GENERAL') returning id into v_pl;
    insert into public.nom_planilla_lineas (planilla_id, empleado_id, departamento_id, dias, salario, horas_extra, monto_horas_extra, bonificacion, otros_ingresos, prestaciones, total_ingresos, igss_laboral, isr, prestamos, otros_descuentos, total_descuentos, liquido, igss_patronal, detalle)
    select v_pl, z.id, z.departamento_id, z.dias, round(z.sal, 2), z.hx + z.ha, round(z.ex, 2), round(z.bo, 2), z.otr, 0, round(z.ti, 2), round(z.ig, 2), round(z.isr, 2), z.pre, z.des, round(z.ig + z.isr + z.pre + z.des, 2), round(z.ti - z.ig - z.isr - z.pre - z.des, 2), round((z.sal + z.ex) * z.pat / 100, 2),
      jsonb_build_object('devolucion_isr', 0, 'afecto_igss', round(z.sal + z.ex, 2), 'afecto_isr', round(z.sal + z.ex, 2), 'ausencias', z.aus, 'suspension', 0, 'horas_asueto', z.ha, 'ajuste_isr', 0, 'embargos', '[]'::jsonb, 'fijos', '[]'::jsonb, 'tipo_planilla', '2 · PLANILLA ORDINARIA QUINCENAL')
    from (select w.*, greatest(0, (w.sal + w.ex) / 0.5 * 12 - 48000 - w.ig / 0.5 * 12) * 0.05 / 12 * 0.5 isr, w.sal + w.ex + w.bo + w.otr ti
      from (select v.*, (v.sal + v.ex) * v.lab / 100 ig
        from (select e.id, e.departamento_id, 15 - n.aus dias, n.aus, n.hx, n.ha, n.otr, n.des, e.salario_base * 0.5 * (15 - n.aus) / 15 sal, (n.hx * 1.5 + n.ha * 2) * e.salario_base / 30 / 8 ex, e.bonificacion * 0.5 * (15 - n.aus) / 15 bo,
            coalesce((select sum(least(cuota, saldo)) from public.nom_prestamos where empleado_id = e.id and estado = 'ACTIVO'), 0) pre, c.laboral lab, c.igss_patronal + c.intecap + c.irtra pat
          from public.nom_empleados e cross join lateral (select coalesce(sum(cantidad) filter (where clase = 'AUSENCIA'), 0) aus, coalesce(sum(cantidad) filter (where clase = 'HORAS EXTRA'), 0) hx, coalesce(sum(cantidad) filter (where clase = 'HORAS ASUETO'), 0) ha,
              coalesce(sum(monto) filter (where clase = 'INGRESO'), 0) otr, coalesce(sum(monto) filter (where clase = 'DESCUENTO'), 0) des from public.nom_novedades where empleado_id = e.id and anio = 2026 and mes = 12 and quincena = q) n
          cross join (select * from public.nom_cuotas_igss where tipo_patrono = 'GENERAL' and activo order by vigente_desde desc limit 1) c
          where e.localidad_id = 884 and e.codigo between 222 and 231) v) w) z;
    perform public.nom_cambiar_estado_planilla(v_pl, 'APROBAR', null);
    perform public.nom_cambiar_estado_planilla(v_pl, 'PAGAR', null);
    if exists (select 1 from public.nom_planillas where id = v_pl and (partida_id is null or partida_error is not null)) then raise exception 'La nómina no se contabilizó: %', (select partida_error from public.nom_planillas where id = v_pl); end if;
    perform public.nom_planilla_provisionar(v_pl);
    perform public.nom_planilla_desembolsar(v_pl, jsonb_build_object('fecha', d, 'medio', 'TRANSFERENCIA', 'cuenta_bancaria_id', v_b, 'referencia', 'PRUEBA-CON-NOM' || q));
  end loop;
end $$;

-- Mano de obra de las dos nóminas a los lotes de ejemplo (script 810), si los hay.
do $$
declare x record;
begin
  if to_regprocedure('public.con_nomina_cargar(bigint)') is null then return; end if;
  for x in select n.id from public.nom_planillas n where n.localidad_id = 884 and n.estado = 'PAGADA' and n.tipo = 'ORDINARIA' and n.anio = 2026 and n.mes = 12
      and not exists (select 1 from public.con_nomina_repartos r where r.planilla_id = n.id) and exists (select 1 from public.nom_planilla_lineas l join public.nom_empleados e on e.id = l.empleado_id where l.planilla_id = n.id and e.codigo between 222 and 231)
      and exists (select 1 from public.con_ordenes o where o.localidad_id = 884 and o.es_ejemplo and o.mezcladas_lb > 0 and o.estado <> 'ANULADA' and o.fecha between make_date(2026, 12, case n.quincena when 2 then 16 else 1 end) and make_date(2026, 12, case n.quincena when 1 then 15 else 31 end)) order by n.quincena loop
    perform public.con_nomina_cargar(x.id); end loop;
end $$;
commit;
select p.numero nomina, p.quincena, p.estado, p.empleados, p.total_ingresos ingresos, p.total_liquido liquido, (select count(*) from public.nom_asignaciones where localidad_id = 884) actividades
from public.nom_planillas p where p.localidad_id = 884 order by p.numero;
