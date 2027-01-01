-- Ejercicio completo de nómina de Administración Avícola en la empresa 14-02 (datos ficticios, marcados con «PRUEBA»).
-- Completa el trimestre octubre a diciembre de 2026, que ya tenía las dos quincenas de diciembre:
--   contratación de un empleado temporal, tareas de cada día, horas extra, asueto, comisiones, ausencia y suspensión del IGSS;
--   cuatro quincenas más (aprobadas, pagadas, provisionadas y con su pago en Bancos), aguinaldo y liquidación del temporal;
--   producción al costo de los galpones; ventas y administración a la ganancia de las ventas.
-- Antes: script 766 y ejemplos_avicola_empleados_y_nominas_14_02.sql. Las nóminas sí generan pólizas en 14-02.
-- Se puede repetir: si ya está, no hace nada. Se retira con quitar_ejemplos_avicola_14_02.sql.
begin;
select set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true);
do $$
declare
  v_org bigint := (select organizacion_id from public.localidades where id = 883); v_b bigint; g bigint[]; x record; y record; d date; v_ini date; v_fin date; v_dep bigint; v_pue bigint; v_tip bigint; v_per bigint; v_pl bigint; v_tmp bigint; v_h numeric; v_n integer; k integer; v_act text[]; v_nav bigint[]; v_prev boolean;
begin
  if to_regprocedure('public.avi_nomina_ventas_cargar(bigint)') is null then raise exception 'Ejecuta antes el script 766.'; end if;
  select id into v_b from public.cuentas_bancarias where localidad_id = 883 and numero = 'PRUEBA-AVICOLA';
  if v_b is null or (select count(*) from public.nom_empleados where localidad_id = 883 and codigo between 211 and 220 and nombres like 'PRUEBA · %') <> 10 then raise exception 'Ejecuta antes ejemplos_avicola_empleados_y_nominas_14_02.sql.'; end if;
  if exists (select 1 from public.nom_empleados where localidad_id = 883 and codigo = 221) then raise notice 'El ejercicio de nómina ya está: no se hizo nada.'; return; end if;
  if exists (select 1 from public.nom_planillas where localidad_id = 883 and anio = 2026 and mes in (10, 11) and estado <> 'ANULADA') then raise exception 'La empresa ya tiene nóminas de octubre o noviembre: revísalas antes de cargar el ejercicio.'; end if;
  select array_agg(id order by substr(codigo, 4)::integer) into g from public.avi_galpones where localidad_id = 883 and es_ejemplo and codigo ~ '^EJ-\d+$';
  if coalesce(cardinality(g), 0) < 10 then raise exception 'Faltan los galpones de ejemplo.'; end if;
  update public.cuentas_bancarias set saldo_inicial = 300000, fecha_saldo_inicial = '2026-10-01' where id = v_b;

  -- ---------- 1. Contratación del empleado temporal ----------
  select id into v_dep from public.nom_departamentos where localidad_id = 883 and codigo = 204;
  insert into public.nom_puestos (organizacion_id, localidad_id, codigo, nombre, departamento_id, salario_base) values (v_org, 883, 221, 'APOYO DE VACUNACIÓN Y TRASLADO', v_dep, 3900) returning id into v_pue;
  insert into public.nom_tipos_empleado (organizacion_id, localidad_id, codigo, nombre) values (v_org, 883, 221, 'APOYO DE VACUNACIÓN Y TRASLADO') returning id into v_tip;
  insert into public.personas (organizacion_id, localidad_id, tipo_id, nombres, apellidos, sexo, fecha_nacimiento, estado_civil, nacionalidad, puesto, observaciones)
  select v_org, 883, p.tipo_id, 'PRUEBA · BRENDA YESENIA', 'CHOC MAQUIN', 'FEMENINO', '2000-05-21', 'SOLTERO', 'GUATEMALTECA', 'APOYO DE VACUNACIÓN Y TRASLADO', 'PRUEBA · DATO DE EJEMPLO DE LA GRANJA AVÍCOLA' from public.nom_empleados e join public.personas p on p.id = e.persona_id where e.localidad_id = 883 and e.codigo = 217 returning id into v_per;
  insert into public.nom_empleados (organizacion_id, localidad_id, codigo, nombres, apellidos, genero, fecha_nacimiento, estado_civil, nacionalidad, fecha_ingreso, inicio_puesto, departamento_id, puesto_id, tipo_empleado_id, persona_id, tipo_contrato, jornada, turno_id, salario_base, bonificacion, forma_pago, estado, area, frecuencia_pago, paga_extras, lugar_trabajo)
  select v_org, 883, 221, 'PRUEBA · BRENDA YESENIA', 'CHOC MAQUIN', 'F', '2000-05-21', 'SOLTERO', 'GUATEMALTECA', '2026-10-16', '2026-10-16', v_dep, v_pue, v_tip, v_per, 'PLAZO FIJO', 'DIURNA', turno_id, 3900, 250, 'TRANSFERENCIA', 'ACTIVO', 'PRODUCCIÓN AVÍCOLA', 'QUINCENAL', true, 'FUERA' from public.nom_empleados where localidad_id = 883 and codigo = 217 returning id into v_tmp;

  -- ---------- 2. Novedades y suspensión del IGSS ----------
  insert into public.nom_novedades (organizacion_id, localidad_id, empleado_id, anio, mes, quincena, clase, concepto_id, cantidad, monto, descripcion)
  select v_org, 883, e.id, 2026, v.m, v.q, v.cl, (select id from public.nom_conceptos where localidad_id = 883 and codigo = v.con), v.can, v.mon, 'PRUEBA · ' || v.des
  from (values (215, 10, 1, 'HORAS EXTRA', null, 4, 0, 'MONTAJE DE EQUIPO'), (220, 10, 1, 'HORAS EXTRA', null, 4, 0, 'RECEPCIÓN DE MATERIA PRIMA'),
    (216, 10, 2, 'HORAS EXTRA', null, 5, 0, 'RECEPCIÓN DE PARVADAS'), (217, 10, 2, 'HORAS ASUETO', null, 4, 0, 'RECOLECCIÓN DEL 20 DE OCTUBRE'), (213, 10, 2, 'INGRESO', 'COM', 0, 250, 'COMISIÓN DE VENTAS'),
    (221, 11, 1, 'HORAS EXTRA', null, 4, 0, 'VACUNACIÓN'), (219, 11, 1, 'INGRESO', 'B3', 0, 150, 'META DE CLASIFICACIÓN'), (213, 11, 1, 'INGRESO', 'COM', 0, 300, 'COMISIÓN DE VENTAS'),
    (218, 11, 2, 'AUSENCIA', null, 1, 0, 'PERMISO SIN GOCE DEL 24'), (216, 11, 2, 'HORAS EXTRA', null, 4, 0, 'CONTROL NOCTURNO'), (213, 11, 2, 'INGRESO', 'COM', 0, 450, 'COMISIÓN DE VENTAS'), (212, 11, 2, 'DESCUENTO', 'D1', 0, 60, 'UNIFORME')) v(cod, m, q, cl, con, can, mon, des)
  join public.nom_empleados e on e.localidad_id = 883 and e.codigo = v.cod;
  -- Cinco días de enfermedad: los tres primeros los paga la empresa y los demás el IGSS.
  insert into public.nom_suspensiones (organizacion_id, localidad_id, numero, empleado_id, tipo, desde, hasta, dias, dias_empresa, certificado, observaciones)
  select v_org, 883, coalesce((select max(numero) from public.nom_suspensiones where localidad_id = 883), 0) + 1, id, 'ENFERMEDAD', '2026-11-09', '2026-11-13', 5, 3, 'PRUEBA-0001', 'PRUEBA · SUSPENSIÓN DE EJEMPLO' from public.nom_empleados where localidad_id = 883 and codigo = 220;

  -- ---------- 3. Tareas de cada día ----------
  for d in select z::date from generate_series('2026-10-01'::date, '2026-11-30'::date, interval '1 day') z where extract(dow from z) <> 0 loop
    v_prev := d < '2026-10-16';
    for x in select e.id, e.codigo from public.nom_empleados e where e.localidad_id = 883 and e.codigo between 214 and 221 order by e.codigo loop
      continue when (x.codigo = 221 and v_prev) or (d = '2026-10-20' and x.codigo <> 217) or (d = '2026-11-24' and x.codigo = 218) or (d between '2026-11-09' and '2026-11-13' and x.codigo = 220);
      v_h := case when d = '2026-10-20' or extract(dow from d) = 6 then 4 else 8 end; v_n := (d - '2026-10-01'::date) + x.codigo;
      v_act := case when v_prev then array['LAVADO Y DESINFECCIÓN DE GALPÓN', 'MONTAJE DE EQUIPO', 'PREPARACIÓN DE CAMA Y NIDOS'] else case x.codigo when 214 then array['REVISIÓN DE PARVADAS Y NECROPSIAS', 'PLAN DE VACUNACIÓN', 'TOMA DE MUESTRAS'] when 215 then array['DIRECCIÓN DE CUADRILLA', 'REVISIÓN DE PESOS Y CONSUMO', 'CONTROL DE BIOSEGURIDAD'] when 216 then array['CONTROL DE TEMPERATURA', 'ALIMENTACIÓN DE POLLAS', 'PESO Y UNIFORMIDAD']
        when 217 then array['RECOLECCIÓN DE HUEVO', 'ALIMENTACIÓN Y AGUA', 'LIMPIEZA DE GALPÓN'] when 218 then array['RECOLECCIÓN DE HUEVO', 'RETIRO DE GALLINAZA', 'MANEJO DE CAMA Y NIDOS'] when 219 then array['CLASIFICACIÓN POR TAMAÑO', 'EMPAQUE EN CARTÓN', 'LIMPIEZA DE CLASIFICADORA'] when 221 then array['VACUNACIÓN', 'TRASLADO DE AVES', 'PESO DE AVES'] else array['MEZCLA DE ALIMENTO', 'REPARTO A TOLVAS', 'INVENTARIO DE MATERIA PRIMA'] end end;
      v_nav := case when v_prev then array[g[1], g[2], g[3], g[4], g[7], g[8], g[9], g[10]] when x.codigo in (214, 221) then array[g[1], g[2], g[3], g[4], g[7], g[8], g[9]] when x.codigo = 216 then case when d < '2026-10-28' then g[7:8] else g[6:8] end when x.codigo = 217 then g[1:2] when x.codigo = 218 then array[g[3], g[4], g[9]] end;
      if v_nav is null then perform public.avi_jornada_guardar(883, jsonb_build_object('empleado_id', x.id, 'fecha', d, 'actividad', v_act[1 + v_n % 3], 'horas', v_h));
      else for k in 0..1 loop perform public.avi_jornada_guardar(883, jsonb_build_object('empleado_id', x.id, 'fecha', d, 'galpon_id', v_nav[1 + (v_n + k) % cardinality(v_nav)], 'actividad', v_act[1 + (v_n + k) % 3], 'horas', v_h / 2)); end loop; end if;
    end loop;
  end loop;
  for x in select v.*, e.id from (values (215, '2026-10-12', 4, 'MONTAJE DE EQUIPO · HORAS EXTRA', 3), (220, '2026-10-14', 4, 'RECEPCIÓN DE MATERIA PRIMA · HORAS EXTRA', 1), (216, '2026-10-28', 5, 'RECEPCIÓN DE PARVADAS · HORAS EXTRA', 6), (221, '2026-11-05', 4, 'VACUNACIÓN · HORAS EXTRA', 2), (216, '2026-11-18', 4, 'CONTROL NOCTURNO · HORAS EXTRA', 7)) v(cod, f, ho, a, n) join public.nom_empleados e on e.localidad_id = 883 and e.codigo = v.cod loop
    perform public.avi_jornada_guardar(883, jsonb_build_object('empleado_id', x.id, 'fecha', x.f, 'galpon_id', g[x.n], 'actividad', x.a, 'horas', x.ho)); end loop;

  -- ---------- 4. Personal de ventas y de administración de la granja ----------
  perform set_config('avi.ejemplo', 'si', true);
  for x in select e.id, v.* from (values (211, 0, 100), (212, 0, 100), (213, 100, 0)) v(cod, ve, ad) join public.nom_empleados e on e.localidad_id = 883 and e.codigo = v.cod loop perform public.avi_apoyo_guardar(883, jsonb_build_object('empleado_id', x.id, 'pct_ventas', x.ve, 'pct_administracion', x.ad)); end loop;
  -- La planilla general anotada a mano se reemplaza por la nómina real: si quedaran las dos, el costo se contaría dos veces.
  for x in select id from public.avi_documentos where localidad_id = 883 and es_ejemplo and estado = 'VIGENTE' and reparto_id is null and rubro = 'MANO DE OBRA' and descripcion = 'PLANILLA DE LA GRANJA' loop perform public.avi_documento_anular(x.id, 'LA REEMPLAZA LA NÓMINA DEL SISTEMA'); end loop;
  perform set_config('avi.ejemplo', '', true);

  -- ---------- 5. Cuatro quincenas, con el mismo cálculo de «Procesar Nómina» ----------
  for y in select * from (values (10, 1), (10, 2), (11, 1), (11, 2)) v(m, q) loop
    v_ini := make_date(2026, y.m, case y.q when 1 then 1 else 16 end); v_fin := case y.q when 1 then make_date(2026, y.m, 15) else (make_date(2026, y.m, 1) + interval '1 month - 1 day')::date end;
    insert into public.nom_planillas (organizacion_id, localidad_id, numero, tipo, anio, mes, quincena, fecha_pago, area) values (v_org, 883, 0, 'ORDINARIA', 2026, y.m, y.q, v_fin, 'GENERAL') returning id into v_pl;
    insert into public.nom_planilla_lineas (planilla_id, empleado_id, departamento_id, dias, salario, horas_extra, monto_horas_extra, bonificacion, otros_ingresos, prestaciones, total_ingresos, igss_laboral, isr, prestamos, otros_descuentos, total_descuentos, liquido, igss_patronal, detalle)
    select v_pl, z.id, z.departamento_id, z.dias, z.sal, z.hx + z.ha, z.ex, z.bo, z.otr, 0, z.ti, z.ig, z.isr, 0, z.des, z.ig + z.isr + z.des, z.ti - z.ig - z.isr - z.des, round(z.af * z.pat / 100, 2),
      jsonb_build_object('devolucion_isr', 0, 'afecto_igss', z.af, 'afecto_isr', z.af, 'ausencias', z.aus, 'suspension', z.sus, 'horas_asueto', z.ha, 'ajuste_isr', 0, 'embargos', '[]'::jsonb, 'fijos', '[]'::jsonb, 'tipo_planilla', '2 · PLANILLA ORDINARIA QUINCENAL')
    from (select w.*, round(greatest(0, w.af / 0.5 * 12 - 48000 - w.ig / 0.5 * 12) * 0.05 / 12 * 0.5, 2) isr, w.sal + w.ex + w.bo + w.otr ti
      from (select v.*, v.sal + v.ex + v.ota af, round((v.sal + v.ex + v.ota) * v.lab / 100, 2) ig
        from (select e.id, e.departamento_id, 15 - n.aus - u.sus dias, n.aus, u.sus, n.hx, n.ha, n.otr, n.ota, n.des, round(e.salario_base * 0.5 * (15 - n.aus - u.sus) / 15, 2) sal, round((n.hx * 1.5 + n.ha * 2) * e.salario_base / 30 / 8, 2) ex, round(e.bonificacion * 0.5 * (15 - n.aus - u.sus) / 15, 2) bo, c.laboral lab, c.igss_patronal + c.intecap + c.irtra pat
          from public.nom_empleados e cross join lateral (select coalesce(sum(cantidad) filter (where clase = 'AUSENCIA'), 0) aus, coalesce(sum(cantidad) filter (where clase = 'HORAS EXTRA'), 0) hx, coalesce(sum(cantidad) filter (where clase = 'HORAS ASUETO'), 0) ha,
              coalesce(sum(monto) filter (where clase = 'INGRESO'), 0) otr, coalesce(sum(monto) filter (where clase = 'INGRESO' and o.afecto_igss), 0) ota, coalesce(sum(monto) filter (where clase = 'DESCUENTO'), 0) des from public.nom_novedades q left join public.nom_conceptos o on o.id = q.concepto_id where q.empleado_id = e.id and q.anio = 2026 and q.mes = y.m and q.quincena = y.q) n
          cross join lateral (select coalesce(sum(greatest(0, least(s.hasta, v_fin) - greatest(s.desde + s.dias_empresa, v_ini) + 1)), 0) sus from public.nom_suspensiones s where s.empleado_id = e.id and s.estado = 'VIGENTE') u
          cross join (select * from public.nom_cuotas_igss where tipo_patrono = 'GENERAL' and activo order by vigente_desde desc limit 1) c
          where e.localidad_id = 883 and e.codigo between 211 and 221 and e.fecha_ingreso <= v_ini) v) w) z;
    perform public.nom_cambiar_estado_planilla(v_pl, 'APROBAR', null);
    perform public.nom_cambiar_estado_planilla(v_pl, 'PAGAR', null);
    if exists (select 1 from public.nom_planillas where id = v_pl and (partida_id is null or partida_error is not null)) then raise exception 'La nómina no se contabilizó: %', (select partida_error from public.nom_planillas where id = v_pl); end if;
    perform public.nom_planilla_provisionar(v_pl);
    perform public.nom_planilla_desembolsar(v_pl, jsonb_build_object('fecha', v_fin, 'medio', 'TRANSFERENCIA', 'cuenta_bancaria_id', v_b, 'referencia', format('PRUEBA-AVI-NOM-%s-%s', y.m, y.q)));
    -- La preparación de los galpones entra al costo el día en que llegan las aves.
    perform set_config('avi.ejemplo', 'si', true); perform public.avi_nomina_cargar(v_pl, case when y.m = 10 and y.q = 1 then '2026-10-16'::date else v_fin end); perform public.avi_nomina_ventas_cargar(v_pl); perform set_config('avi.ejemplo', '', true);
  end loop;
  -- Las quincenas de diciembre ya estaban en los galpones: falta su parte de ventas y administración.
  perform set_config('avi.ejemplo', 'si', true);
  for x in select distinct p.id from public.nom_planillas p join public.nom_planilla_lineas l on l.planilla_id = p.id join public.avi_apoyo a on a.empleado_id = l.empleado_id where p.localidad_id = 883 and p.anio = 2026 and p.mes = 12 and p.tipo = 'ORDINARIA' and p.estado = 'PAGADA' and not exists (select 1 from public.avi_nomina_ventas q where q.planilla_id = p.id and q.estado = 'VIGENTE') loop perform public.avi_nomina_ventas_cargar(x.id); end loop;
  perform set_config('avi.ejemplo', '', true);

  -- ---------- 6. Liquidación del empleado temporal: fin de contrato, sin indemnización ----------
  update public.nom_empleados set fecha_baja = '2026-11-30', motivo_baja = 'FIN DE CONTRATO' where id = v_tmp;
  insert into public.nom_planillas (organizacion_id, localidad_id, numero, tipo, anio, mes, quincena, fecha_pago) values (v_org, 883, 0, 'LIQUIDACIÓN', 2026, 11, 0, '2026-11-30') returning id into v_pl;
  insert into public.nom_planilla_lineas (planilla_id, empleado_id, departamento_id, dias, salario, horas_extra, monto_horas_extra, bonificacion, otros_ingresos, prestaciones, total_ingresos, igss_laboral, isr, prestamos, otros_descuentos, total_descuentos, liquido, igss_patronal, detalle)
  select v_pl, e.id, e.departamento_id, 0, 0, 0, 0, 0, 0, 2 * a + va, 2 * a + va, 0, 0, 0, 0, 0, 2 * a + va, 0,
    jsonb_build_object('motivo', 'FIN DE CONTRATO', 'indemniza', false, 'indemnizacion', 0, 'aguinaldo', a, 'bono14', a, 'vacaciones', va, 'vacaciones_dias', vd, 'vac_ganados', vd, 'vac_gozados', 0, 'dias_laborados', n, 'anios', round(n / 365.0, 2), 'baja', '2026-11-30', 'salario', 0, 'bono', 0, 'igss', 0, 'patronal', 0, 'pres', 0, 'otros_ingresos', 0, 'otros_descuentos', 0, 'concepto_otros_ingresos', '', 'concepto_otros_descuentos', '', 'dMes', 0, 'total_ingresos', 2 * a + va, 'total_descuentos', 0, 'liquido', 2 * a + va,
      'descripcion', 'PRUEBA · RECIBÍ TODOS LOS VALORES DE MI RELACIÓN LABORAL Y OTORGO FINIQUITO A LA EMPRESA.', 'meses', jsonb_build_object('aguinaldo', '[]'::jsonb, 'bono14', '[]'::jsonb, 'vacaciones', '[]'::jsonb, 'indemnizacion', '[]'::jsonb),
      'ops', jsonb_build_array(jsonb_build_object('op', 1, 'signo', 1, 'concepto', 'SALARIO PENDIENTE (YA PAGADO EN SUS QUINCENAS)', 'dias', 0, 'ini', '2026-11-16', 'fin', '2026-11-30', 'promedio', e.salario_base, 'valor', 0), jsonb_build_object('op', 3, 'signo', 1, 'concepto', 'INDEMNIZACIÓN (NO APLICA POR EL MOTIVO)', 'dias', n, 'ini', e.fecha_ingreso, 'fin', '2026-11-30', 'promedio', e.salario_base, 'valor', 0, 'tab', 'indemnizacion'),
        jsonb_build_object('op', 4, 'signo', 1, 'concepto', 'AGUINALDO PROPORCIONAL', 'dias', n, 'ini', e.fecha_ingreso, 'fin', '2026-11-30', 'promedio', e.salario_base, 'valor', a, 'tab', 'aguinaldo'), jsonb_build_object('op', 5, 'signo', 1, 'concepto', 'BONO 14 PROPORCIONAL', 'dias', n, 'ini', e.fecha_ingreso, 'fin', '2026-11-30', 'promedio', e.salario_base, 'valor', a, 'tab', 'bono14'),
        jsonb_build_object('op', 6, 'signo', 1, 'concepto', format('VACACIONES NO GOZADAS (%s DÍAS)', vd), 'dias', vd, 'ini', e.fecha_ingreso, 'fin', '2026-11-30', 'promedio', e.salario_base, 'valor', va, 'tab', 'vacaciones')))
  from (select q.*, round(q.salario_base * q.n / 365, 2) a, round(15.0 * q.n / 365, 2) vd, round(round(15.0 * q.n / 365, 2) * q.salario_base / 30, 2) va from (select t.*, '2026-11-30'::date - t.fecha_ingreso + 1 n from public.nom_empleados t where t.id = v_tmp) q) e;
  perform public.nom_cambiar_estado_planilla(v_pl, 'APROBAR', null); perform public.nom_cambiar_estado_planilla(v_pl, 'PAGAR', null);
  perform public.nom_planilla_desembolsar(v_pl, jsonb_build_object('fecha', '2026-11-30', 'medio', 'TRANSFERENCIA', 'cuenta_bancaria_id', v_b, 'referencia', 'PRUEBA-AVI-LIQ-221'));

  -- ---------- 7. Aguinaldo de los demás: del ingreso al 30 de noviembre, con el promedio de cada mes ----------
  insert into public.nom_planillas (organizacion_id, localidad_id, numero, tipo, anio, mes, quincena, fecha_pago) values (v_org, 883, 0, 'AGUINALDO', 2026, 12, 0, '2026-12-14') returning id into v_pl;
  insert into public.nom_planilla_lineas (planilla_id, empleado_id, departamento_id, dias, salario, horas_extra, monto_horas_extra, bonificacion, otros_ingresos, prestaciones, total_ingresos, igss_laboral, isr, prestamos, otros_descuentos, total_descuentos, liquido, igss_patronal, detalle)
  select v_pl, e.id, e.departamento_id, sum(q.dias), 0, 0, 0, 0, 0, round(sum(q.sal) / 12, 2), round(sum(q.sal) / 12, 2), 0, 0, 0, 0, 0, round(sum(q.sal) / 12, 2), 0,
    jsonb_build_object('periodo', '2025-12-01 al 2026-11-30', 'desde', e.fecha_ingreso, 'hasta', '2026-11-30', 'meses', jsonb_agg(jsonb_build_object('anio', extract(year from q.a), 'mes', extract(month from q.a), 'dias', q.dias, 'salario', q.sal, 'bonificacion', q.bon, 'origen', q.ori) order by q.a), 'total_salarios', sum(q.sal), 'total_bonificacion', sum(q.bon), 'promedio_bonificacion', round(sum(q.bon) / 12, 2))
  from public.nom_empleados e cross join lateral (
    select m.a, z.dias, coalesce(h.s, round(e.salario_base * z.dias / z.dm, 2)) sal, coalesce(h.b, round(e.bonificacion * z.dias / z.dm, 2)) bon, case when h.s is not null then 'PLANILLA' when z.dias > 0 then 'ESTIMADO' else '' end ori
    from (select generate_series('2025-12-01'::timestamp, '2026-11-01', interval '1 month')::date a) m
    cross join lateral (select greatest(0, (m.a + interval '1 month - 1 day')::date - greatest(m.a, e.fecha_ingreso) + 1) dias, extract(day from m.a + interval '1 month - 1 day')::integer dm) z
    left join lateral (select sum(l.salario) s, sum(l.bonificacion) b from public.nom_planilla_lineas l join public.nom_planillas p on p.id = l.planilla_id where l.empleado_id = e.id and p.tipo = 'ORDINARIA' and p.estado <> 'ANULADA' and p.anio = extract(year from m.a) and p.mes = extract(month from m.a)) h on true) q
  where e.localidad_id = 883 and e.codigo between 211 and 220 group by e.id;
  perform public.nom_cambiar_estado_planilla(v_pl, 'APROBAR', null); perform public.nom_cambiar_estado_planilla(v_pl, 'PAGAR', null);
  perform public.nom_planilla_desembolsar(v_pl, jsonb_build_object('fecha', '2026-12-14', 'medio', 'TRANSFERENCIA', 'cuenta_bancaria_id', v_b, 'referencia', 'PRUEBA-AVI-AGUINALDO'));
  if exists (select 1 from public.nom_planillas where localidad_id = 883 and anio = 2026 and (mes in (10, 11) or id = v_pl) and estado <> 'ANULADA' and (partida_id is null or partida_error is not null or pago_movimiento_id is null)) then raise exception 'Quedó una planilla sin póliza o sin pago.'; end if;
end $$;
commit;
select p.numero nomina, p.tipo, p.mes, p.quincena, p.empleados, p.total_ingresos ingresos, p.total_liquido liquido, (select total from public.avi_nomina_repartos r where r.planilla_id = p.id and r.estado = 'VIGENTE') a_naves, (select sum(valor) from public.avi_nomina_ventas v where v.planilla_id = p.id and v.estado = 'VIGENTE') a_ventas
from public.nom_planillas p where p.localidad_id = 883 and p.anio = 2026 and p.estado = 'PAGADA' and exists (select 1 from public.nom_planilla_lineas l join public.nom_empleados e on e.id = l.empleado_id where l.planilla_id = p.id and e.codigo between 211 and 221) order by p.mes, p.quincena, p.numero;
