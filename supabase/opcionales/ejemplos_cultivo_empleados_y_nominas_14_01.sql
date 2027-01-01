-- Ejemplos de personal y nómina del Administración de Cultivos en la empresa 14-01 (datos ficticios, marcados con «PRUEBA»).
-- Diez empleados (4 administrativos y 6 de producción en fincas), sus tareas de diciembre de 2026 y dos nóminas:
-- primera y segunda quincena, aprobadas, pagadas por banco, con prestaciones provisionadas y cargadas a los lotes.
-- Antes: script 742 y ejemplos_cultivo_tomate_14_01.sql. Se puede repetir: si ya están, no hace nada.
-- Se retiran con quitar_ejemplos_cultivo_tomate_14_01.sql.
begin;
select set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true);
do $$
declare
  v_org bigint := (select organizacion_id from public.localidades where id = 882); v_b bigint := (select id from public.cuentas_bancarias where localidad_id = 882 and numero = 'PRUEBA-CULTIVO');
  v_tp bigint := (select p.tipo_id from public.nom_empleados e join public.personas p on p.id = e.persona_id where e.localidad_id = 882 and p.tipo_id is not null group by 1 order by count(*) desc limit 1);
  x record; y record; d date; q integer; k integer; v_e bigint; v_p bigint; v_dep bigint; v_pue bigint; v_tip bigint; v_pl bigint; v_h numeric; v_l bigint; v_lotes bigint[]; v_n integer; v_act text[];
begin
  if to_regprocedure('public.cul_nomina_repartir(bigint,date)') is null then raise exception 'Falta el script 742.'; end if;
  if v_b is null or not exists (select 1 from public.cul_lotes where localidad_id = 882 and codigo = 'PRUEBA-02') then raise exception 'Ejecuta antes ejemplos_cultivo_tomate_14_01.sql.'; end if;
  if exists (select 1 from public.nom_empleados where localidad_id = 882 and nombres like 'PRUEBA · %') then raise notice 'Los empleados de ejemplo ya están: no se hizo nada.'; return; end if;

  -- ---------- Unidades, puestos, tipos de empleado y empleados ----------
  insert into public.nom_departamentos (organizacion_id, localidad_id, codigo, nombre, descripcion) values
    (v_org, 882, 201, 'ADMINISTRACIÓN DE FINCA', 'PRUEBA · NÓMINA ADMINISTRATIVA'), (v_org, 882, 202, 'PRODUCCIÓN EN FINCAS', 'PRUEBA · NÓMINA DE PRODUCCIÓN EN FINCAS');
  for x in select * from (values
    (201, 'A', 'ADMINISTRACIÓN DE FINCA', 'PRUEBA · ELENA MARÍA', 'CASTAÑEDA RÍOS', 'F', '1984-03-14', '2026-07-01', 8500),
    (202, 'A', 'AUXILIAR CONTABLE DE FINCA', 'PRUEBA · JORGE ANTONIO', 'MÉRIDA SOLÍS', 'M', '1991-08-22', '2026-07-01', 5200),
    (203, 'A', 'ASISTENTE DE PLANILLAS Y OFICINA', 'PRUEBA · KARLA SOFÍA', 'BARRIENTOS LUNA', 'F', '1996-01-30', '2026-07-16', 4300),
    (204, 'A', 'BODEGA DE INSUMOS', 'PRUEBA · MARIO RENÉ', 'ESCOBAR TUN', 'M', '1988-11-05', '2026-07-16', 4600),
    (205, 'P', 'INGENIERÍA AGRONÓMICA', 'PRUEBA · LUCÍA FERNANDA', 'ALVARADO PAZ', 'F', '1987-06-18', '2026-07-01', 9000),
    (206, 'P', 'CAPORAL DE CAMPO', 'PRUEBA · TOMÁS', 'XICARÁ LÓPEZ', 'M', '1979-12-21', '2026-07-01', 5000),
    (207, 'P', 'FUMIGACIÓN Y NUTRICIÓN', 'PRUEBA · BYRON ESTUARDO', 'CANEL ORTIZ', 'M', '1993-04-09', '2026-08-01', 4200),
    (208, 'P', 'RIEGO Y FERTIRRIEGO', 'PRUEBA · OSCAR LEONEL', 'TZOC AJANEL', 'M', '1995-09-27', '2026-08-01', 4200),
    (209, 'P', 'LABORES DE CULTIVO: PODA Y TUTOREO', 'PRUEBA · MARTA JULIA', 'CHÁVEZ COJ', 'F', '1999-02-11', '2026-08-16', 3800),
    (210, 'P', 'COSECHA Y EMPAQUE', 'PRUEBA · ROSA AMALIA', 'PÉREZ IXCOL', 'F', '1998-07-03', '2026-09-01', 3800)) v(cod, ar, pue, nom, ape, gen, nac, ing, sal) loop
    select id into v_dep from public.nom_departamentos where localidad_id = 882 and codigo = case x.ar when 'A' then 201 else 202 end;
    insert into public.nom_puestos (organizacion_id, localidad_id, codigo, nombre, departamento_id, salario_base) values (v_org, 882, x.cod, x.pue, v_dep, x.sal) returning id into v_pue;
    insert into public.nom_tipos_empleado (organizacion_id, localidad_id, codigo, nombre) values (v_org, 882, x.cod, x.pue) returning id into v_tip;
    insert into public.personas (organizacion_id, localidad_id, tipo_id, nombres, apellidos, sexo, fecha_nacimiento, estado_civil, nacionalidad, puesto, observaciones)
    values (v_org, 882, v_tp, x.nom, x.ape, case x.gen when 'M' then 'MASCULINO' else 'FEMENINO' end, x.nac::date, 'SOLTERO', 'GUATEMALTECA', x.pue, 'PRUEBA · DATO DE EJEMPLO DEL CULTIVO') returning id into v_p;
    insert into public.nom_empleados (organizacion_id, localidad_id, codigo, nombres, apellidos, genero, fecha_nacimiento, estado_civil, nacionalidad, fecha_ingreso, inicio_puesto, departamento_id, puesto_id, tipo_empleado_id, persona_id, tipo_contrato, jornada, turno_id, salario_base, bonificacion, forma_pago, estado, area, frecuencia_pago, paga_extras, lugar_trabajo)
    values (v_org, 882, x.cod, x.nom, x.ape, x.gen, x.nac::date, 'SOLTERO', 'GUATEMALTECA', x.ing::date, x.ing::date, v_dep, v_pue, v_tip, v_p, 'INDEFINIDO', 'DIURNA', (select min(id) from public.nom_turnos where localidad_id = 882 and nombre = case x.ar when 'A' then 'ADMINISTRATIVO' else 'MATUTINO' end), x.sal, 250, 'TRANSFERENCIA', 'ACTIVO', case x.ar when 'A' then 'ADMINISTRATIVA' else 'PRODUCCIÓN EN FINCAS' end, 'QUINCENAL', x.ar = 'P', case x.ar when 'A' then 'DENTRO' else 'FUERA' end);
  end loop;

  -- ---------- Novedades de diciembre y un préstamo ----------
  insert into public.nom_novedades (organizacion_id, localidad_id, empleado_id, anio, mes, quincena, clase, concepto_id, cantidad, monto, descripcion)
  select v_org, 882, e.id, 2026, 12, v.q, v.cl, (select id from public.nom_conceptos where localidad_id = 882 and codigo = v.con), v.can, v.mon, 'PRUEBA · ' || v.des
  from (values (207, 1, 'HORAS EXTRA', null, 6, 0, 'APLICACIONES AL ATARDECER'), (208, 1, 'HORAS EXTRA', null, 4, 0, 'TURNO DE RIEGO'), (210, 1, 'INGRESO', 'B3', 0, 150, 'META DE CORTE DE LA QUINCENA'), (203, 1, 'DESCUENTO', 'D1', 0, 75, 'UNIFORME'),
    (209, 2, 'HORAS EXTRA', null, 5, 0, 'PODA Y AMARRE'), (208, 2, 'HORAS ASUETO', null, 4, 0, 'RIEGO DEL 25 DE DICIEMBRE'), (210, 2, 'INGRESO', 'B3', 0, 200, 'META DE CORTE DE LA QUINCENA'), (210, 2, 'AUSENCIA', null, 1, 0, 'PERMISO SIN GOCE DEL 22')) v(cod, q, cl, con, can, mon, des)
  join public.nom_empleados e on e.localidad_id = 882 and e.codigo = v.cod;
  -- La empresa no tenía cuenta para préstamos a empleados: se usa la de su catálogo.
  update public.nom_parametros set cta_prestamos = (select c.codigo from public.cuentas c where c.catalogo_id = (select id from public.catalogos_cuentas where localidad_id = 882 and activo order by version desc limit 1) and c.vigente and c.nombre = 'PRÉSTAMOS Y ANTICIPOS A EMPLEADOS' limit 1) where localidad_id = 882 and cta_prestamos is null;
  insert into public.nom_prestamos (organizacion_id, localidad_id, empleado_id, tipo, fecha, monto, cuotas, cuota, saldo, descripcion)
  select v_org, 882, id, 'PRÉSTAMO', '2026-12-01', 1200, 4, 300, 1200, 'PRUEBA · PRÉSTAMO PERSONAL' from public.nom_empleados where localidad_id = 882 and codigo = 206;

  -- ---------- Tareas de cada día del personal de producción ----------
  for d in select g::date from generate_series('2026-12-01'::date, least('2026-12-30'::date, public.cul_hoy()), interval '1 day') g where extract(dow from g) <> 0 loop
    select array_agg(id order by codigo) into v_lotes from public.cul_lotes where localidad_id = 882 and codigo like 'PRUEBA-%' and estado = 'ACTIVO' and fecha_siembra <= d;
    for x in select e.id, e.codigo, e.nombres from public.nom_empleados e where e.localidad_id = 882 and e.codigo between 205 and 210 order by e.codigo loop
      if d = '2026-12-25' and x.codigo <> 208 then continue; end if;
      if d = '2026-12-22' and x.codigo = 210 then continue; end if;
      v_h := case when d = '2026-12-25' or extract(dow from d) = 6 then 4 else 8 end; k := 0;
      -- Primero las labores que se hicieron ese día y le tocan por su puesto.
      if d <> '2026-12-25' then
        for y in select b.id, b.lote_id, b.nombre from public.cul_labores b where b.localidad_id = 882 and b.estado = 'HECHA' and b.fecha_hecha = d and b.lote_id = any (v_lotes)
            and b.tipo = any (case x.codigo when 205 then array['REVISIÓN'] when 206 then array['TRASPLANTE', 'LABOR'] when 207 then array['NUTRICIÓN'] when 208 then array['RIEGO'] when 209 then array['LABOR', 'TRASPLANTE'] else array['COSECHA', 'ENVÍO'] end) order by b.id limit 2 loop
          perform public.cul_jornada_guardar(882, jsonb_build_object('empleado_id', x.id, 'fecha', d, 'lote_id', y.lote_id, 'labor_id', y.id, 'actividad', y.nombre, 'horas', v_h / 2)); k := k + 1;
        end loop;
      end if;
      -- El resto de la jornada, en las tareas propias del puesto.
      if k < 2 then
        v_act := case x.codigo when 205 then array['RECORRIDO TÉCNICO Y MONITOREO', 'REVISIÓN DE PH, CE Y NUTRICIÓN', 'PLAN DE LABORES DE LA SEMANA'] when 206 then array['DIRECCIÓN DE CUADRILLA', 'CONTROL DE ASISTENCIA Y AVANCE', 'SUPERVISIÓN GENERAL DE LAS FINCAS']
          when 207 then array['PREPARACIÓN DE MEZCLAS Y APLICACIÓN', 'LAVADO Y CALIBRACIÓN DE EQUIPO', 'FERTILIZACIÓN'] when 208 then array['RIEGO POR GOTEO', 'LIMPIEZA DE FILTROS Y GOTEROS', 'FERTIRRIEGO']
          when 209 then array['PODA DE BROTES Y DESHOJE', 'TUTOREO Y AMARRE', 'LIMPIEZA Y CONTROL DE MALEZA'] else array['CORTE Y CLASIFICACIÓN', 'EMPAQUE Y PESAJE', 'LAVADO DE CAJAS Y ÁREA DE EMPAQUE'] end;
        v_n := (d - '2026-12-01'::date) + x.codigo;
        if x.codigo = 210 then select id into v_l from public.cul_lotes where localidad_id = 882 and codigo = case v_n % 3 when 0 then 'PRUEBA-03' else 'PRUEBA-02' end; else v_l := v_lotes[1 + v_n % array_length(v_lotes, 1)]; end if;
        -- El plan semanal y la supervisión general no son de un lote: se reparten por área.
        if (x.codigo = 205 and extract(dow from d) = 1) or (x.codigo = 206 and extract(dow from d) = 6) then v_l := null; v_n := 2; end if;
        perform public.cul_jornada_guardar(882, jsonb_build_object('empleado_id', x.id, 'fecha', d, 'lote_id', v_l, 'actividad', v_act[1 + v_n % 3], 'horas', v_h - k * v_h / 2));
      end if;
    end loop;
  end loop;
  -- Las horas extra, en el día en que se hicieron.
  for x in select v.*, e.id from (values (207, '2026-12-03', 3, 'APLICACIÓN AL ATARDECER · HORAS EXTRA', 'PRUEBA-04'), (207, '2026-12-10', 3, 'APLICACIÓN AL ATARDECER · HORAS EXTRA', 'PRUEBA-05'), (208, '2026-12-08', 4, 'TURNO DE RIEGO · HORAS EXTRA', 'PRUEBA-05'), (209, '2026-12-18', 3, 'AMARRE · HORAS EXTRA', 'PRUEBA-05'), (209, '2026-12-28', 2, 'PODA · HORAS EXTRA', 'PRUEBA-04')) v(cod, f, h, a, l) join public.nom_empleados e on e.localidad_id = 882 and e.codigo = v.cod loop
    perform public.cul_jornada_guardar(882, jsonb_build_object('empleado_id', x.id, 'fecha', x.f, 'lote_id', (select id from public.cul_lotes where localidad_id = 882 and codigo = x.l), 'actividad', x.a, 'horas', x.h));
  end loop;

  -- ---------- Las dos nóminas, con el mismo cálculo de «Procesar Nómina» ----------
  for q in 1..2 loop
    d := case q when 1 then '2026-12-15'::date else least('2026-12-30'::date, public.cul_hoy()) end;
    insert into public.nom_planillas (organizacion_id, localidad_id, numero, tipo, anio, mes, quincena, fecha_pago, area) values (v_org, 882, 0, 'ORDINARIA', 2026, 12, q, d, 'GENERAL') returning id into v_pl;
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
          where e.localidad_id = 882 and e.codigo between 201 and 210) v) w) z;
    perform public.nom_cambiar_estado_planilla(v_pl, 'APROBAR', null);
    perform public.nom_cambiar_estado_planilla(v_pl, 'PAGAR', null);
    if exists (select 1 from public.nom_planillas where id = v_pl and (partida_id is null or partida_error is not null)) then raise exception 'La nómina no se contabilizó: %', (select partida_error from public.nom_planillas where id = v_pl); end if;
    perform public.nom_planilla_provisionar(v_pl);
    perform public.nom_planilla_desembolsar(v_pl, jsonb_build_object('fecha', d, 'medio', 'TRANSFERENCIA', 'cuenta_bancaria_id', v_b, 'referencia', 'PRUEBA-NOM' || q));
    perform public.cul_nomina_repartir(v_pl, d);
  end loop;
end $$;
commit;
select p.numero nomina, p.quincena, p.empleados, p.total_ingresos ingresos, p.total_liquido liquido, r.total costo_produccion, r.aplicado cargado_a_lotes, r.ya_cargado ya_estaba, (select count(*) from public.cul_jornadas where reparto_id = r.id) tareas
from public.nom_planillas p join public.cul_nomina_repartos r on r.planilla_id = p.id and r.estado = 'VIGENTE' where p.localidad_id = 882 order by p.numero;
