-- Ejemplos de personal y nómina de Administración Avícola en la empresa 14-02 (datos ficticios, marcados con «PRUEBA»).
-- Diez empleados (3 administrativos y 7 de producción avícola), sus tareas de diciembre de 2026 y dos nóminas:
-- primera y segunda quincena, aprobadas, pagadas con una cuenta bancaria de prueba, provisionadas y cargadas a los galpones.
-- Las nóminas sí generan pólizas en 14-02, como las de ejemplo del cultivo. Antes: script 751 y ejemplos_avicola_14_02.sql.
-- Se puede repetir: si ya están, no hace nada. Se retiran con quitar_ejemplos_avicola_14_02.sql.
begin;
select set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true);
do $$
declare
  v_org bigint := (select organizacion_id from public.localidades where id = 883); v_b bigint; g bigint[];
  v_tp bigint := (select p.tipo_id from public.nom_empleados e join public.personas p on p.id = e.persona_id where e.localidad_id = 883 and p.tipo_id is not null group by 1 order by count(*) desc limit 1);
  x record; y record; d date; q integer; k integer; v_p bigint; v_dep bigint; v_pue bigint; v_tip bigint; v_pl bigint; v_h numeric; v_g bigint; v_n integer; v_act text[]; v_nav bigint[];
begin
  if not exists (select 1 from public.avi_lotes where localidad_id = 883 and codigo = 'EJEMPLO-10' and es_ejemplo) then raise exception 'Ejecuta antes ejemplos_avicola_14_02.sql.'; end if;
  if pg_get_functiondef('public.avi_nomina_cargar(bigint,date)'::regprocedure) not like '%avi_ej_int%' then raise exception 'Falta el script 751.'; end if;
  if exists (select 1 from public.nom_empleados where localidad_id = 883 and codigo between 211 and 220) then raise notice 'Los empleados de ejemplo ya están: no se hizo nada.'; return; end if;
  select array_agg(id order by substr(codigo, 4)::integer) into g from public.avi_galpones where localidad_id = 883 and es_ejemplo;
  -- Cuenta bancaria solo para estos ejemplos: no toca las cuentas de la empresa.
  insert into public.cuentas_bancarias (organizacion_id, localidad_id, banco_id, numero, nombre, moneda_id, saldo_inicial, fecha_saldo_inicial, cuenta_codigo, activo, cheque_inicial, cheque_final)
  values (v_org, 883, (select id from public.bancos order by id limit 1), 'PRUEBA-AVICOLA', 'PRUEBA · CUENTA DE LA GRANJA AVÍCOLA', 1, 150000, '2026-12-01', '1010103', true, 1, 500) returning id into v_b;

  -- ---------- Unidades, puestos, tipos de empleado y empleados ----------
  insert into public.nom_departamentos (organizacion_id, localidad_id, codigo, nombre, descripcion) values
    (v_org, 883, 203, 'ADMINISTRACIÓN AVÍCOLA', 'PRUEBA · NÓMINA ADMINISTRATIVA DE LA GRANJA'), (v_org, 883, 204, 'PRODUCCIÓN AVÍCOLA', 'PRUEBA · NÓMINA DE PRODUCCIÓN AVÍCOLA');
  for x in select * from (values
    (211, 'A', 'ADMINISTRACIÓN DE GRANJA', 'PRUEBA · ANDREA ISABEL', 'MONZÓN VEGA', 'F', '1985-05-12', '2026-07-01', 8200),
    (212, 'A', 'AUXILIAR CONTABLE DE GRANJA', 'PRUEBA · PABLO ANDRÉS', 'QUEZADA ROLDÁN', 'M', '1992-10-03', '2026-07-01', 5000),
    (213, 'A', 'VENTAS Y DESPACHO DE HUEVO', 'PRUEBA · SILVIA ELENA', 'ARRIOLA CHOC', 'F', '1994-02-25', '2026-07-16', 4500),
    (214, 'P', 'MÉDICO VETERINARIO', 'PRUEBA · DIEGO ALEJANDRO', 'BARRERA SALAS', 'M', '1986-09-09', '2026-07-01', 9000),
    (215, 'P', 'ENCARGADO DE GRANJA', 'PRUEBA · JULIO CÉSAR', 'TUN MORALES', 'M', '1980-04-17', '2026-07-01', 5500),
    (216, 'P', 'CRÍA Y LEVANTE', 'PRUEBA · NOÉ ISAÍAS', 'CAAL POP', 'M', '1996-12-08', '2026-08-01', 4200),
    (217, 'P', 'GALPONES DE POSTURA 1', 'PRUEBA · EDWIN ROLANDO', 'SIC TOJ', 'M', '1997-06-30', '2026-08-01', 4200),
    (218, 'P', 'GALPONES DE POSTURA 2', 'PRUEBA · AURA LETICIA', 'COY XOL', 'F', '1999-03-19', '2026-08-16', 4000),
    (219, 'P', 'CLASIFICACIÓN Y EMPAQUE DE HUEVO', 'PRUEBA · DELIA MARINA', 'RAMOS CHUB', 'F', '1998-08-14', '2026-09-01', 3800),
    (220, 'P', 'MEZCLA DE ALIMENTO Y BODEGA', 'PRUEBA · HUGO LEONARDO', 'IXIM CUZ', 'M', '1990-01-27', '2026-09-01', 4100)) v(cod, ar, pue, nom, ape, gen, nac, ing, sal) loop
    select id into v_dep from public.nom_departamentos where localidad_id = 883 and codigo = case x.ar when 'A' then 203 else 204 end;
    insert into public.nom_puestos (organizacion_id, localidad_id, codigo, nombre, departamento_id, salario_base) values (v_org, 883, x.cod, x.pue, v_dep, x.sal) returning id into v_pue;
    insert into public.nom_tipos_empleado (organizacion_id, localidad_id, codigo, nombre) values (v_org, 883, x.cod, x.pue) returning id into v_tip;
    insert into public.personas (organizacion_id, localidad_id, tipo_id, nombres, apellidos, sexo, fecha_nacimiento, estado_civil, nacionalidad, puesto, observaciones)
    values (v_org, 883, v_tp, x.nom, x.ape, case x.gen when 'M' then 'MASCULINO' else 'FEMENINO' end, x.nac::date, 'SOLTERO', 'GUATEMALTECA', x.pue, 'PRUEBA · DATO DE EJEMPLO DE LA GRANJA AVÍCOLA') returning id into v_p;
    insert into public.nom_empleados (organizacion_id, localidad_id, codigo, nombres, apellidos, genero, fecha_nacimiento, estado_civil, nacionalidad, fecha_ingreso, inicio_puesto, departamento_id, puesto_id, tipo_empleado_id, persona_id, tipo_contrato, jornada, turno_id, salario_base, bonificacion, forma_pago, estado, area, frecuencia_pago, paga_extras, lugar_trabajo)
    values (v_org, 883, x.cod, x.nom, x.ape, x.gen, x.nac::date, 'SOLTERO', 'GUATEMALTECA', x.ing::date, x.ing::date, v_dep, v_pue, v_tip, v_p, 'INDEFINIDO', 'DIURNA', (select min(id) from public.nom_turnos where localidad_id = 883 and nombre = case x.ar when 'A' then 'ADMINISTRATIVO' else 'MATUTINO' end), x.sal, 250, 'TRANSFERENCIA', 'ACTIVO', case x.ar when 'A' then 'ADMINISTRATIVA' else 'PRODUCCIÓN AVÍCOLA' end, 'QUINCENAL', x.ar = 'P', case x.ar when 'A' then 'DENTRO' else 'FUERA' end);
  end loop;

  -- ---------- Novedades de diciembre y un préstamo ----------
  insert into public.nom_novedades (organizacion_id, localidad_id, empleado_id, anio, mes, quincena, clase, concepto_id, cantidad, monto, descripcion)
  select v_org, 883, e.id, 2026, 12, v.q, v.cl, (select id from public.nom_conceptos where localidad_id = 883 and codigo = v.con), v.can, v.mon, 'PRUEBA · ' || v.des
  from (values (216, 1, 'HORAS EXTRA', null, 6, 0, 'RECEPCIÓN DE POLLITAS'), (220, 1, 'HORAS EXTRA', null, 4, 0, 'MEZCLA DE ALIMENTO'), (219, 1, 'INGRESO', 'B3', 0, 150, 'META DE CLASIFICACIÓN'), (213, 1, 'DESCUENTO', 'D1', 0, 75, 'UNIFORME'), (217, 1, 'HORAS EXTRA', null, 3, 0, 'VACUNACIÓN NOCTURNA'),
    (218, 2, 'HORAS EXTRA', null, 5, 0, 'LIMPIEZA DE GALPÓN'), (217, 2, 'HORAS ASUETO', null, 4, 0, 'RECOLECCIÓN DEL 25 DE DICIEMBRE'), (219, 2, 'INGRESO', 'B3', 0, 200, 'META DE CLASIFICACIÓN'), (218, 2, 'AUSENCIA', null, 1, 0, 'PERMISO SIN GOCE DEL 22'), (212, 2, 'DESCUENTO', 'D1', 0, 60, 'UNIFORME')) v(cod, q, cl, con, can, mon, des)
  join public.nom_empleados e on e.localidad_id = 883 and e.codigo = v.cod;
  insert into public.nom_prestamos (organizacion_id, localidad_id, empleado_id, tipo, fecha, monto, cuotas, cuota, saldo, descripcion)
  select v_org, 883, id, 'PRÉSTAMO', '2026-12-01', 1000, 4, 250, 1000, 'PRUEBA · PRÉSTAMO PERSONAL' from public.nom_empleados where localidad_id = 883 and codigo = 215;

  -- ---------- Tareas de cada día del personal de producción ----------
  for d in select z::date from generate_series('2026-12-01'::date, least('2026-12-30'::date, public.avi_hoy()), interval '1 day') z where extract(dow from z) <> 0 loop
    for x in select e.id, e.codigo from public.nom_empleados e where e.localidad_id = 883 and e.codigo between 214 and 220 order by e.codigo loop
      continue when (d = '2026-12-25' and x.codigo <> 217) or (d = '2026-12-22' and x.codigo = 218);
      v_h := case when d = '2026-12-25' or extract(dow from d) = 6 then 4 else 8 end; v_n := (d - '2026-12-01'::date) + x.codigo;
      v_act := case x.codigo when 214 then array['REVISIÓN DE PARVADAS Y NECROPSIAS', 'PLAN DE VACUNACIÓN', 'TOMA DE MUESTRAS'] when 215 then array['DIRECCIÓN DE CUADRILLA', 'REVISIÓN DE PESOS Y CONSUMO', 'CONTROL DE BIOSEGURIDAD'] when 216 then array['CONTROL DE CRIADORAS Y TEMPERATURA', 'ALIMENTACIÓN DE POLLAS', 'PESO Y UNIFORMIDAD']
        when 217 then array['RECOLECCIÓN DE HUEVO', 'ALIMENTACIÓN Y AGUA', 'LIMPIEZA DE GALPÓN'] when 218 then array['RECOLECCIÓN DE HUEVO', 'RETIRO DE GALLINAZA', 'MANEJO DE CAMA Y NIDOS'] when 219 then array['CLASIFICACIÓN POR TAMAÑO', 'EMPAQUE EN CARTÓN', 'LIMPIEZA DE CLASIFICADORA'] else array['MEZCLA DE ALIMENTO', 'REPARTO A TOLVAS', 'INVENTARIO DE MATERIA PRIMA'] end;
      -- La clasificación, la mezcla y la dirección se reparten entre los galpones según sus aves; lo demás va a su galpón.
      v_nav := case x.codigo when 214 then g[1:9] when 216 then g[5:8] when 217 then g[1:2] when 218 then array[g[3], g[4], g[9]] end;
      if v_nav is null then perform public.avi_jornada_guardar(883, jsonb_build_object('empleado_id', x.id, 'fecha', d, 'actividad', v_act[1 + v_n % 3], 'horas', v_h));
      else for k in 0..1 loop v_g := v_nav[1 + (v_n + k) % cardinality(v_nav)]; perform public.avi_jornada_guardar(883, jsonb_build_object('empleado_id', x.id, 'fecha', d, 'galpon_id', v_g, 'actividad', v_act[1 + (v_n + k) % 3], 'horas', v_h / 2)); end loop; end if;
    end loop;
  end loop;
  -- Las horas extra, en el día en que se hicieron.
  for x in select v.*, e.id from (values (216, '2026-12-02', 6, 'RECEPCIÓN DE POLLITAS · HORAS EXTRA', 5), (220, '2026-12-09', 4, 'MEZCLA DE ALIMENTO · HORAS EXTRA', 1), (217, '2026-12-11', 3, 'VACUNACIÓN · HORAS EXTRA', 2), (218, '2026-12-18', 5, 'LIMPIEZA DE GALPÓN · HORAS EXTRA', 3)) v(cod, f, ho, a, n) join public.nom_empleados e on e.localidad_id = 883 and e.codigo = v.cod loop
    perform public.avi_jornada_guardar(883, jsonb_build_object('empleado_id', x.id, 'fecha', x.f, 'galpon_id', g[x.n], 'actividad', x.a, 'horas', x.ho)); end loop;

  -- ---------- Las dos nóminas, con el mismo cálculo de «Procesar Nómina» ----------
  for q in 1..2 loop
    d := case q when 1 then '2026-12-15'::date else least('2026-12-30'::date, public.avi_hoy()) end;
    insert into public.nom_planillas (organizacion_id, localidad_id, numero, tipo, anio, mes, quincena, fecha_pago, area) values (v_org, 883, 0, 'ORDINARIA', 2026, 12, q, d, 'GENERAL') returning id into v_pl;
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
          where e.localidad_id = 883 and e.codigo between 211 and 220) v) w) z;
    perform public.nom_cambiar_estado_planilla(v_pl, 'APROBAR', null);
    perform public.nom_cambiar_estado_planilla(v_pl, 'PAGAR', null);
    if exists (select 1 from public.nom_planillas where id = v_pl and (partida_id is null or partida_error is not null)) then raise exception 'La nómina no se contabilizó: %', (select partida_error from public.nom_planillas where id = v_pl); end if;
    perform public.nom_planilla_provisionar(v_pl);
    perform public.nom_planilla_desembolsar(v_pl, jsonb_build_object('fecha', d, 'medio', 'TRANSFERENCIA', 'cuenta_bancaria_id', v_b, 'referencia', 'PRUEBA-AVI-NOM' || q));
    perform set_config('avi.ejemplo', 'si', true); perform public.avi_nomina_cargar(v_pl, d); perform set_config('avi.ejemplo', '', true);
  end loop;
end $$;
commit;
select p.numero nomina, p.quincena, p.empleados, p.total_ingresos ingresos, p.total_liquido liquido, r.total cargado_a_naves, r.horas, (select count(*) from public.avi_jornadas where reparto_id = r.id) tareas
from public.nom_planillas p join public.avi_nomina_repartos r on r.planilla_id = p.id and r.estado = 'VIGENTE' where p.localidad_id = 883 order by p.numero;
