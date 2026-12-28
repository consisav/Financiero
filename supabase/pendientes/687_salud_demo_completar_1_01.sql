-- 687 · Hospital y Clínicas: completa los datos de DEMOSTRACIÓN de la empresa 1-01.
-- Agrega registros ficticios donde había menos de 10: no modifica ni borra los que ya existen. Se ejecuta una sola vez: si se repite, avisa y no hace nada.
-- Ingresos, encamamientos, despachos, devoluciones, paquetes, egresos y facturas se hacen con los mismos procesos que usan las pantallas.
-- Todo queda anotado en salud_demo; se retira con supabase/opcionales/retirar_datos_ejemplo_salud.sql.
begin;
set local lock_timeout = '20s';
do $demo$
declare
  L bigint; O bigint; hoy date := (now() at time zone 'America/Guatemala')::date;
  r record; x jsonb; v bigint; v2 bigint; a bigint; pac bigint; med bigint; n integer := 0; i integer; bod bigint; r1 jsonb; b jsonb; d jsonb;
  adms bigint[] := '{}'; cargos bigint[] := '{}'; t text; clave text; ini timestamptz; fin_ timestamptz;
  c_tablas constant text[] := array['productos', 'inventario_movimientos', 'far_formulario', 'hos_aseguradoras', 'hos_medicos', 'med_planes', 'med_convenios', 'med_referentes', 'hos_tipos_habitacion', 'hos_camas', 'hos_dispositivos', 'hos_paquetes_sala',
    'med_kits', 'med_kit_items', 'hos_paquetes_qx', 'cli_paquetes', 'cli_plantillas', 'hos_pacientes', 'hos_admisiones', 'hos_triaje', 'hos_cargos', 'hos_pagos', 'hos_ordenes', 'hos_notas', 'hos_epicrisis', 'hos_reclamos', 'hos_partos', 'hos_defunciones',
    'hos_encamamientos', 'hos_documentos', 'far_devoluciones', 'ceye_ciclos', 'ceye_ciclo_items', 'cli_documentos', 'cli_lista_espera', 'cli_paquetes_vendidos', 'cli_cobros', 'cli_cobro_lineas', 'facturas_venta'];
  c_catalogos constant text[] := array['productos', 'far_formulario', 'hos_aseguradoras', 'hos_medicos', 'med_planes', 'med_convenios', 'med_referentes', 'hos_tipos_habitacion', 'hos_camas', 'hos_dispositivos', 'hos_paquetes_sala', 'med_kits', 'med_kit_items',
    'hos_paquetes_qx', 'cli_paquetes', 'cli_plantillas', 'hos_pacientes'];
begin
  if to_regclass('public.salud_demo') is null then raise exception 'Faltan los datos de demostración anteriores (tabla salud_demo).'; end if;
  if to_regclass('public.hos_paquetes_sala') is null then raise exception 'Ejecuta primero el script 685.'; end if;
  if exists (select 1 from public.salud_demo s where s.tabla = 'parte' and s.clave = '687-1') then raise notice 'Los datos de demostración del 687 ya están cargados: no se hizo nada.'; return; end if;
  select l0.id, l0.organizacion_id into L, O from public.localidades l0 join public.organizaciones o0 on o0.id = l0.organizacion_id where trim(l0.codigo::text) = '1-01' order by (o0.codigo::text = '1') desc, l0.id limit 1;
  if L is null then raise exception 'No existe la empresa 1-01.'; end if;
  -- Los procesos piden un usuario con permiso: se usa el superadministrador global, solo en esta transacción.
  select id into r from public.perfiles where activo and rol_id = 'superadministrador' and es_global order by creado_en, id limit 1;
  if r.id is null then raise exception 'No hay un superadministrador global activo.'; end if;
  perform set_config('request.jwt.claims', jsonb_build_object('sub', r.id, 'role', 'authenticated')::text, true);

  create temp table d687 (tabla text primary key, maximo bigint) on commit drop;
  foreach t in array c_tablas loop execute format('insert into d687 select %L, coalesce(max(id), 0) from public.%I', t, t); end loop;

  -- ==================== Catálogos ====================
  select registro_id into bod from public.salud_demo s join public.bodegas g on g.id = s.registro_id and g.localidad_id = L where s.tabla = 'bodegas' limit 1;
  if bod is null then raise exception 'Falta la bodega de farmacia de demostración.'; end if;
  for r in select * from (values
      ('SALUD-DEMO-21', 'AMOXICILINA 500 MG CÁPSULA', 1.10, 'ANTIBIÓTICOS', false, null), ('SALUD-DEMO-22', 'METRONIDAZOL 500 MG/100 ML INFUSIÓN', 18, 'ANTIBIÓTICOS', false, null),
      ('SALUD-DEMO-23', 'ONDANSETRÓN 8 MG/4 ML AMPOLLA', 22, 'GASTROINTESTINALES', false, null), ('SALUD-DEMO-24', 'DEXAMETASONA 8 MG/2 ML AMPOLLA', 9, 'CORTICOIDES', false, null),
      ('SALUD-DEMO-25', 'FUROSEMIDA 20 MG/2 ML AMPOLLA', 7, 'CARDIOVASCULARES', false, null), ('SALUD-DEMO-26', 'INSULINA REGULAR 100 UI/ML FRASCO', 95, 'ENDOCRINOLOGÍA', false, null),
      ('SALUD-DEMO-27', 'OXITOCINA 5 UI/ML AMPOLLA', 14, 'OBSTETRICIA', false, null), ('SALUD-DEMO-28', 'SALBUTAMOL SOLUCIÓN PARA NEBULIZAR', 26, 'RESPIRATORIOS', false, null),
      ('SALUD-DEMO-29', 'TRAMADOL 100 MG/2 ML AMPOLLA', 12, 'ANALGÉSICOS', true, 'ESTUPEFACIENTE'), ('SALUD-DEMO-30', 'KETAMINA 500 MG/10 ML FRASCO', 85, 'ANESTÉSICOS', true, 'PSICOTRÓPICO'),
      ('SALUD-DEMO-31', 'CATÉTER INTRAVENOSO 20G', 6, 'INSUMOS', false, null), ('SALUD-DEMO-32', 'GASA ESTÉRIL 10 X 10 CM PAQUETE', 4, 'INSUMOS', false, null)) q(cod, nom, costo, grupo, ctrl, clase) loop
    insert into public.productos (organizacion_id, localidad_id, codigo, codigo_producto, nombre, precio_costo, bodega_id)
    values (O, L, (select coalesce(max(codigo), 0) + 1 from public.productos where localidad_id = L), r.cod, r.nom, r.costo, bod) returning id into v;
    insert into public.inventario_movimientos (organizacion_id, localidad_id, producto_id, bodega_id, fecha, cantidad, costo_unitario, origen, lote, usuario, documento_fisico, observaciones)
    values (O, L, v, bod, hoy, 200, r.costo, 'INGRESO', 'L' || right(r.cod, 2) || 'D', 'SISTEMA', 'DEMOSTRACIÓN', 'Existencia inicial de demostración');
    insert into public.far_formulario (organizacion_id, localidad_id, producto_id, nombre, grupo, controlado, clase_control, requiere_receta, stock_minimo, activo) values (O, L, v, r.nom, r.grupo, r.ctrl, r.clase, r.grupo <> 'INSUMOS', 20, true);
  end loop;

  for r in select * from (values ('SEGUROS DEL ALTIPLANO (DEMO)', 1000, 20, 30), ('ASEGURADORA LA CEIBA (DEMO)', 800, 15, 45), ('PREVISIÓN MÉDICA DEL ISTMO (DEMO)', 1200, 25, 30), ('SEGUROS QUETZAL VIDA (DEMO)', 600, 10, 60)) q(nom, ded, coa, dias) loop
    insert into public.hos_aseguradoras (organizacion_id, localidad_id, codigo, nombre, contacto, telefono, correo, dias_credito, deducible, coaseguro_pct)
    values (O, L, (select coalesce(max(codigo), 0) + 1 from public.hos_aseguradoras where localidad_id = L), r.nom, 'ATENCIÓN A HOSPITALES', '0000-0200', 'convenios@ejemplo.test', r.dias, r.ded, r.coa) returning id into v;
    insert into public.med_planes (organizacion_id, localidad_id, aseguradora_id, nombre, deducible, coaseguro_pct, tope_anual, copago_consulta, requiere_preautorizacion)
    values (O, L, v, 'PLAN HOSPITALARIO ' || split_part(replace(r.nom, ' (DEMO)', ''), ' ', 2), r.ded, r.coa, 400000, 75, true);
  end loop;

  for r in select * from (values ('DRA. SOFÍA BATRES MONTÚFAR', 'GINECOLOGÍA Y OBSTETRICIA', 'STAFF', 20), ('DR. EMILIO RODAS CASTELLANOS', 'MEDICINA INTERNA', 'EXTERNO', 15), ('DR. MARCO TULIO GÁLVEZ ORTIZ', 'CARDIOLOGÍA', 'STAFF', 20), ('DRA. ANA LUCÍA PORTILLO', 'PEDIATRÍA', 'RESIDENTE', 25)) q(nom, esp, tipo, pct) loop
    insert into public.hos_medicos (organizacion_id, localidad_id, codigo, nombre, colegiado, especialidad_id, telefono, correo, tipo, pct_hospital, retencion_isr_pct)
    select O, L, c, r.nom, 'DEMO-' || (10 + c), (select id from public.hos_especialidades where localidad_id = L and nombre = r.esp limit 1), '0000-0' || (110 + c), 'medico' || c || '@ejemplo.test', r.tipo, r.pct, 5
    from (select coalesce(max(codigo), 0) + 1 c from public.hos_medicos where localidad_id = L) k;
  end loop;
  insert into public.med_convenios (organizacion_id, localidad_id, empresa, contacto, telefono, descuento_pct, dias_credito, vigente_hasta)
  select O, L, e, 'RECURSOS HUMANOS', '0000-030' || o0, 5 * o0, 30, hoy + 365 from unnest(array['INDUSTRIAS EL PINAR (DEMO)', 'COLEGIO LOS ENCINOS (DEMO)', 'TRANSPORTES DEL SUR (DEMO)', 'AGROEXPORTADORA EL VALLE (DEMO)']) with ordinality u(e, o0);
  insert into public.med_referentes (organizacion_id, localidad_id, nombre, colegiado, especialidad, telefono, comision_pct)
  select O, L, q.n0, 'DEMO-R' || q.k, q.e, '0000-04' || q.k, 5 from (values ('DR. FELIPE AVENDAÑO', 21, 'NEUMOLOGÍA'), ('DRA. IRENE COLOMA', 22, 'NEUROLOGÍA'), ('DR. RAÚL SAMAYOA', 23, 'UROLOGÍA'), ('DRA. DELIA MENCHÚ', 24, 'ENDOCRINOLOGÍA')) q(n0, k, e);

  for r in select * from (values
      ('HABITACIÓN DE MATERNIDAD', 'INDIVIDUAL', 'MATERNIDAD', true, 1100, 'CAMA ELÉCTRICA, CUNA Y BAÑO PRIVADO', 'D-203', 'MATERNIDAD', 'PRIVADA'), ('HABITACIÓN PEDIÁTRICA', 'INDIVIDUAL', 'PEDIATRÍA', true, 950, 'CAMA CON BARANDAS Y SOFÁ PARA EL ACOMPAÑANTE', 'D-302', 'PEDIATRÍA', 'PRIVADA'),
      ('HABITACIÓN DE AISLAMIENTO', 'INDIVIDUAL', 'AISLAMIENTO', true, 1400, 'ANTESALA, LAVAMANOS Y EQUIPO DE PROTECCIÓN', 'D-501', 'ENCAMAMIENTO', 'PRIVADA'), ('CUIDADOS INTERMEDIOS', 'INDIVIDUAL', 'CUIDADOS INTERMEDIOS', false, 2100, 'MONITOR CONTINUO, OXÍGENO Y VACÍO', 'D-INT1', 'INTENSIVO', 'INTENSIVO'),
      ('OBSERVACIÓN DE CORTA ESTANCIA', 'COMPARTIDA', 'ENCAMAMIENTO GENERAL', false, 500, 'CAMILLA, OXÍGENO Y SIGNOS VITALES CADA HORA', 'D-601', 'OBSERVACIÓN', 'OBSERVACIÓN')) q(nom, priv, niv, bano, tar, inc, cama, area, tcama) loop
    insert into public.hos_tipos_habitacion (organizacion_id, localidad_id, codigo, nombre, camas, privacidad, nivel_cuidado, bano_privado, acompanante, tarifa_referencia, descripcion, incluye)
    values (O, L, (select coalesce(max(codigo), 0) + 1 from public.hos_tipos_habitacion where localidad_id = L), r.nom, 1, r.priv, r.niv, r.bano, r.bano, r.tar, 'DEMOSTRACIÓN', r.inc) returning id into v;
    insert into public.hos_camas (organizacion_id, localidad_id, area_id, codigo, habitacion, tipo, tarifa_diaria, tipo_habitacion_id)
    values (O, L, (select id from public.hos_areas where localidad_id = L and nombre = r.area limit 1), r.cama, replace(r.cama, 'D-', ''), r.tcama, r.tar, v);
  end loop;

  -- Camas propias de la demostración, para no ocupar las que ya existen.
  insert into public.hos_camas (organizacion_id, localidad_id, area_id, codigo, habitacion, tipo, tarifa_diaria, tipo_habitacion_id)
  select O, L, (select id from public.hos_areas where localidad_id = L and nombre = q.area limit 1), q.cod, q.hab, q.tc, q.tar, coalesce((select tipo_habitacion_id from public.hos_camas where localidad_id = L and codigo = q.igual), (select id from public.hos_tipos_habitacion where localidad_id = L order by codigo limit 1))
  from (values ('D-106A', '106', 'ENCAMAMIENTO', 'GENERAL', 400, 'D-105B'), ('D-UCI3', 'UCI-3', 'INTENSIVO', 'INTENSIVO', 3200, 'D-UCI2')) q(cod, hab, area, tc, tar, igual);

  insert into public.hos_dispositivos (organizacion_id, localidad_id, codigo, nombre, marca, modelo, serie, area_id, costo, precio, estado, observaciones)
  select O, L, 'DISP-' || lpad(q.k::text, 3, '0'), q.nom, 'MARCA DEMO', q.mod, 'SER-DEMO-' || lpad(q.k::text, 3, '0'), (select id from public.hos_areas where localidad_id = L and nombre = q.area limit 1), q.costo, q.precio, q.est, q.obs
  from (values (1, 'BOMBA DE INFUSIÓN VOLUMÉTRICA', 'BI-100', 'INTENSIVO', 9500, 150, 'ACTIVO', null), (2, 'MONITOR DE SIGNOS VITALES', 'MS-12', 'INTENSIVO', 18500, 250, 'ACTIVO', null), (3, 'VENTILADOR MECÁNICO', 'VM-7', 'INTENSIVO', 145000, 1800, 'ACTIVO', null),
    (4, 'DESFIBRILADOR BIFÁSICO', 'DF-3', 'EMERGENCIA', 42000, 600, 'ACTIVO', null), (5, 'ELECTROCAUTERIO', 'EC-300', 'SALA DE OPERACIONES', 38000, 450, 'ACTIVO', null), (6, 'TORRE DE LAPAROSCOPÍA', 'TL-4K', 'SALA DE OPERACIONES', 320000, 2500, 'ACTIVO', null),
    (7, 'MÁQUINA DE ANESTESIA', 'MA-9', 'SALA DE OPERACIONES', 260000, 900, 'ACTIVO', null), (8, 'ASPIRADOR DE SECRECIONES', 'AS-2', 'ENCAMAMIENTO', 4200, 80, 'ACTIVO', null), (9, 'INCUBADORA NEONATAL', 'IN-5', 'NEONATOLOGÍA', 88000, 700, 'ACTIVO', null),
    (10, 'CUNA DE CALOR RADIANTE', 'CR-1', 'MATERNIDAD', 46000, 350, 'ACTIVO', null), (11, 'ULTRASONIDO PORTÁTIL', 'UP-6', 'EMERGENCIA', 95000, 500, 'EN MANTENIMIENTO', 'CALIBRACIÓN PROGRAMADA'), (12, 'ELECTROCARDIÓGRAFO DE 12 DERIVACIONES', 'EG-12', 'CONSULTA EXTERNA', 14500, 200, 'DE BAJA', 'REEMPLAZADO POR OBSOLESCENCIA')) q(k, nom, mod, area, costo, precio, est, obs);

  -- Contenido: S = servicio por código, P = producto, D = dispositivo, O = otro.
  for r in select * from (values
      ('CIRUGÍA MENOR', 1800, null, 'S:QX-01:1,P:SALUD-DEMO-32:4,D:DISP-005:1'), ('CIRUGÍA MAYOR ABIERTA', 6200, null, 'S:QX-01:2,P:SALUD-DEMO-31:2,P:SALUD-DEMO-32:10,D:DISP-007:1,D:DISP-005:1'), ('LAPAROSCOPÍA', 8900, '47.01', 'S:QX-01:2,P:SALUD-DEMO-22:1,P:SALUD-DEMO-32:6,D:DISP-006:1,D:DISP-007:1'),
      ('CESÁREA', 6800, '74.1', 'S:QX-01:1,P:SALUD-DEMO-27:2,P:SALUD-DEMO-32:8,D:DISP-010:1'), ('PARTO VAGINAL', 4200, '73.59', 'S:DM-PARTO:1,P:SALUD-DEMO-27:1,P:SALUD-DEMO-32:5,D:DISP-010:1'), ('LEGRADO', 3100, '69.09', 'S:QX-01:1,P:SALUD-DEMO-27:1,P:SALUD-DEMO-32:4'),
      ('ENDOSCOPÍA CON SEDACIÓN', 2600, '45.13', 'S:DM-MONIT:1,P:SALUD-DEMO-31:1,D:DISP-002:1'), ('CURACIÓN AVANZADA EN SALA', 750, null, 'S:ENF-01:1,P:SALUD-DEMO-32:6,O:SOLUCIÓN ANTISÉPTICA:1'), ('MONITOREO POSOPERATORIO', 1350, null, 'S:DM-MONIT:1,P:SALUD-DEMO-23:1,D:DISP-002:1'),
      ('TERAPIA RESPIRATORIA', 640, null, 'S:DM-NEBU:3,P:SALUD-DEMO-28:1'), ('ATENCIÓN DEL RECIÉN NACIDO EN SALA', 1900, null, 'S:DM-RNSA:1,D:DISP-010:1,O:KIT DE IDENTIFICACIÓN MADRE E HIJO:1'), ('REANIMACIÓN AVANZADA', 5400, null, 'S:EME-01:1,P:SALUD-DEMO-31:2,P:SALUD-DEMO-25:2,D:DISP-004:1,D:DISP-003:1')) q(nom, precio, proc, items) loop
    x := '[]';
    for t in select unnest(string_to_array(r.items, ',')) loop
      clave := split_part(t, ':', 2); v := null;
      if left(t, 1) = 'S' then select id into v from public.hos_servicios where localidad_id = L and codigo = clave;
      elsif left(t, 1) = 'P' then select id into v from public.productos where localidad_id = L and codigo_producto = clave;
      elsif left(t, 1) = 'D' then select id into v from public.hos_dispositivos where localidad_id = L and codigo = clave; end if;
      x := x || jsonb_build_array(jsonb_build_object('tipo', case left(t, 1) when 'S' then 'SERVICIO' when 'P' then 'PRODUCTO' when 'D' then 'DISPOSITIVO' else 'OTRO' end, 'ref', v, 'descripcion', clave, 'cantidad', split_part(t, ':', 3)::numeric,
        'costo', coalesce(case left(t, 1) when 'S' then (select precio from public.hos_servicios where id = v) when 'P' then (select precio_costo from public.productos where id = v) when 'D' then (select precio from public.hos_dispositivos where id = v) else 45 end, 0)));
    end loop;
    perform public.hos_paquete_sala_guardar(null, L, jsonb_build_object('nombre', r.nom, 'precio', r.precio, 'procedimiento_id', (select id from public.med_procedimientos where localidad_id = L and codigo = r.proc limit 1), 'observaciones', 'Paquete de demostración', 'activo', true, 'items', x));
  end loop;

  for r in select p.id, p.descripcion, q.* from (values ('69.09', 1, 7800, 2600, 1100), ('66.32', 1, 8900, 3000, 1300), ('28.3', 1, 11500, 3900, 1600), ('21.5', 1, 13200, 4400, 1800)) q(cod, dias, precio, cir, ane) join public.med_procedimientos p on p.localidad_id = L and p.codigo = q.cod loop
    insert into public.hos_paquetes_qx (organizacion_id, localidad_id, codigo, nombre, procedimiento_id, dias_estancia, tipo_cama, precio, honorario_cirujano, honorario_anestesia, incluye, excluye, vigente_hasta)
    values (O, L, (select coalesce(max(codigo), 0) + 1 from public.hos_paquetes_qx where localidad_id = L), r.descripcion || ' TODO INCLUIDO', r.id, r.dias, 'SEMIPRIVADA', r.precio, r.cir, r.ane, 'Sala, habitación, medicamentos e insumos del procedimiento y honorarios', 'Complicaciones y días adicionales', hoy + 180);
    insert into public.med_kits (organizacion_id, localidad_id, codigo, nombre, procedimiento_id) values (O, L, (select coalesce(max(codigo), 0) + 1 from public.med_kits where localidad_id = L), 'KIT DE ' || r.descripcion, r.id) returning id into v;
    insert into public.med_kit_items (kit_id, producto_id, descripcion, cantidad, cobrable) select v, id, nombre, case codigo_producto when 'SALUD-DEMO-32' then 6 else 1 end, true from public.productos where localidad_id = L and codigo_producto in ('SALUD-DEMO-31', 'SALUD-DEMO-32', 'SALUD-DEMO-23');
  end loop;

  for r in select * from (values ('CURACIÓN DE PIE DIABÉTICO', 'CURACIÓN', 6, 780, 60), ('SUTURAS Y RETIRO DE PUNTOS', 'SUTURA MENOR', 2, 600, 45), ('CONTROL DE PRESIÓN ARTERIAL', 'RECONSULTA (MENOS DE 15 DÍAS)', 5, 650, 120), ('CHEQUEO CARDÍACO', 'ELECTROCARDIOGRAMA', 3, 690, 180)) q(nom, serv, ses, precio, dias) loop
    insert into public.cli_paquetes (organizacion_id, localidad_id, codigo, nombre, servicio_id, sesiones, precio, vigencia_dias)
    values (O, L, (select coalesce(max(codigo), 0) + 1 from public.cli_paquetes where localidad_id = L), r.nom, (select id from public.cli_servicios where localidad_id = L and nombre = r.serv order by id limit 1), r.ses, r.precio, r.dias);
  end loop;
  insert into public.cli_plantillas (organizacion_id, localidad_id, especialidad_id, nombre, historia, examen_fisico, plan)
  select O, L, (select id from public.hos_especialidades where localidad_id = L and nombre = q.esp limit 1), q.nom, q.h, q.e, q.p
  from (values ('MEDICINA INTERNA', 'CONTROL DE DIABETES', 'Glucometrías en casa, dieta, actividad física y apego al tratamiento.', 'Peso, presión arterial, pulsos y sensibilidad en pies.', 'Hemoglobina glicosilada, ajuste de tratamiento y control en un mes.'),
    ('CARDIOLOGÍA', 'DOLOR TORÁCICO', 'Inicio, carácter, irradiación, duración y factores que lo alivian o empeoran.', 'Ruidos cardíacos, campos pulmonares y pulsos periféricos.', 'Electrocardiograma, enzimas cardíacas y observación.'),
    ('PEDIATRÍA', 'FIEBRE EN NIÑOS', 'Días de evolución, temperatura máxima, tos, vómitos y vacunas.', 'Estado general, hidratación, oídos, garganta y tórax.', 'Antipirético por peso, líquidos y signos de alarma.'),
    ('MEDICINA GENERAL', 'GASTROENTERITIS', 'Número de evacuaciones, vómitos, fiebre y alimentos recientes.', 'Signos de deshidratación, abdomen y peristalsis.', 'Hidratación oral, dieta blanda y control en 48 horas.')) q(esp, nom, h, e, p);

  -- ==================== Cuentas terminadas: 4 partos y 3 fallecimientos, de la más antigua a la más reciente ====================
  for r in select * from (values
      (1, 'P', 'VALERIA', 'DEMO SANDOVAL', 'F', 28, 'TRABAJO DE PARTO A TÉRMINO', 'EUTÓCICO', 'F', 3150, 14, 2, 'O80', 'PARTO ÚNICO ESPONTÁNEO', false), (2, 'D', 'HUMBERTO', 'DEMO CORONADO', 'M', 81, 'INSUFICIENCIA RENAL CRÓNICA AGUDIZADA', 'ENFERMEDAD RENAL CRÓNICA, NO ESPECIFICADA', 'N18.9', 0, 13, 3, 'N18.9', 'INSUFICIENCIA RENAL', true),
      (3, 'P', 'REBECA', 'DEMO ALVARADO', 'F', 33, 'EMBARAZO DE TÉRMINO CON PRESENTACIÓN PODÁLICA', 'CESÁREA', 'M', 3420, 11, 2, 'O82', 'PARTO ÚNICO POR CESÁREA', true), (4, 'D', 'OFELIA', 'DEMO BARRIENTOS', 'F', 86, 'NEUMONÍA GRAVE', 'NEUMONÍA, NO ESPECIFICADA', 'J18.9', 0, 9, 1, 'J18.9', 'NEUMONÍA', false),
      (5, 'P', 'CLAUDIA', 'DEMO MORATAYA', 'F', 24, 'TRABAJO DE PARTO A TÉRMINO', 'EUTÓCICO', 'M', 2980, 7, 2, 'O80', 'PARTO ÚNICO ESPONTÁNEO', false), (6, 'D', 'GREGORIO', 'DEMO SALAZAR', 'M', 73, 'INFARTO AGUDO DE MIOCARDIO', 'INFARTO AGUDO DEL MIOCARDIO, SIN OTRA ESPECIFICACIÓN', 'I21.9', 0, 6, 1, 'I21.9', 'CARDIOPATÍA ISQUÉMICA', true),
      (7, 'P', 'INGRID', 'DEMO QUIÑÓNEZ', 'F', 30, 'EMBARAZO DE TÉRMINO CON CESÁREA PREVIA', 'CESÁREA', 'F', 3290, 5, 2, 'O82', 'PARTO ÚNICO POR CESÁREA', false)) q(k, cl, nom, ape, gen, edad, dx, tipo, dato, peso, hace, dias, cie, dxe, seg) loop
    ini := (hoy - r.hace + time '08:20') at time zone 'America/Guatemala'; fin_ := ini + r.dias * interval '1 day' + interval '3 hours';
    select id into med from public.hos_medicos where localidad_id = L and nombre = case when r.cl = 'P' then 'DRA. SOFÍA BATRES MONTÚFAR' else 'DR. EMILIO RODAS CASTELLANOS' end;
    insert into public.hos_pacientes (organizacion_id, localidad_id, expediente, nombres, apellidos, dpi, nit, fecha_nacimiento, genero, telefono, correo, direccion, tipo_sangre, alergias, contacto_emergencia, telefono_emergencia, aseguradora_id, poliza_seguro)
    values (O, L, 0, r.nom, r.ape, 'DEMO-T' || r.k, 'CF', (hoy - r.edad * interval '1 year' - interval '40 days')::date, r.gen, '0000-51' || lpad(r.k::text, 2, '0'), 'demo.t' || r.k || '@ejemplo.test', 'CIUDAD DE GUATEMALA', 'O+', 'NINGUNA CONOCIDA', 'FAMILIAR DE ' || r.nom, '0000-52' || lpad(r.k::text, 2, '0'),
      case when r.seg then (select id from public.hos_aseguradoras where localidad_id = L and nombre = 'ASEGURADORA LA CEIBA (DEMO)') end, case when r.seg then 'POL-DEMO-T' || r.k end) returning id into pac;
    r1 := public.hos_registrar_ingreso(jsonb_build_object('localidad_id', L, 'paciente_id', pac, 'forma', case when r.cl = 'D' then 'EMERGENCIA' else 'NORMAL' end, 'fecha_ingreso', ini, 'medico_id', med, 'diagnostico', r.dx, 'motivo', r.dx,
      'procedencia', case when r.cl = 'P' then 'PARTO PROGRAMADO' else 'REFERIDO POR MÉDICO' end, 'cama_id', (select id from public.hos_camas where localidad_id = L and codigo = case when r.cl = 'P' then 'D-203' else 'D-INT1' end), 'responsable_nombre', 'FAMILIAR DE ' || r.nom, 'responsable_parentesco', 'HERMANO(A)', 'responsable_telefono', '0000-52' || lpad(r.k::text, 2, '0'), 'requiere_encamamiento', true,
      'triaje', jsonb_build_object('prioridad', 2, 'presion', '150/95', 'frecuencia_cardiaca', 112, 'temperatura', 37.4, 'saturacion', 89, 'glasgow', 14, 'dolor', 6, 'destino', 'HOSPITALIZACIÓN')));
    a := (r1->>'admision_id')::bigint;
    insert into public.hos_cargos (admision_id, fecha, servicio_id, tipo, descripcion, medico_id, cantidad, precio)
    select a, (hoy - r.hace), s.id, s.tipo, s.nombre, case when s.tipo = 'HONORARIO' then med end, 1, s.precio from public.hos_servicios s where s.localidad_id = L and s.codigo = any (case when r.cl = 'P' then array['LAB-01', 'IMG-02', 'DM-PARTO', 'DM-RNSA', 'QX-02'] else array['EME-01', 'LAB-01', 'LAB-02', 'IMG-01', 'DM-MONIT', 'DM-VISITA'] end);
    insert into public.hos_pagos (organizacion_id, localidad_id, admision_id, fecha, tipo, forma, monto, referencia, usuario) values (O, L, a, hoy - r.hace, 'ANTICIPO', case when r.k % 2 = 0 then 'TARJETA' else 'EFECTIVO' end, 2000, case when r.k % 2 = 0 then 'DEMO-' || r.k end, public.hos_quien());
    insert into public.hos_notas (admision_id, tipo, fecha, turno, presion, frecuencia_cardiaca, frecuencia_respiratoria, temperatura, saturacion, texto, autor) values (a, 'EVOLUCIÓN', ini + interval '4 hours', 'MAÑANA', '124/80', 88, 20, 37, 96, 'Paciente valorado al ingreso; se explica el plan a la familia.', 'DEMOSTRACIÓN');
    insert into public.hos_epicrisis (admision_id, motivo_ingreso, resumen, procedimientos, diagnostico_ingreso, diagnostico_egreso, diagnostico_codigo, condicion_egreso, tratamiento_egreso, recomendaciones, control, medico_id)
    values (a, r.dx, case when r.cl = 'P' then 'Evolución satisfactoria de la madre y del recién nacido.' else 'Evolución desfavorable pese al tratamiento; se informó a la familia en todo momento.' end, case when r.cl = 'P' then r.tipo else 'Monitoreo, soporte y tratamiento médico' end, r.dx, r.dxe, r.cie,
      case when r.cl = 'P' then 'MEJORADO' else 'FALLECIDO' end, case when r.cl = 'P' then 'Analgésico y hierro oral' end, case when r.cl = 'P' then 'Reposo relativo y lactancia materna' end, case when r.cl = 'P' then 'Control en 7 días' end, med);
    if r.cl = 'P' then
      insert into public.hos_pacientes (organizacion_id, localidad_id, expediente, nombres, apellidos, fecha_nacimiento, genero, direccion, contacto_emergencia) values (O, L, 0, 'RECIÉN NACIDO DE ' || r.nom, r.ape, hoy - r.hace, r.dato, 'CIUDAD DE GUATEMALA', r.nom || ' ' || r.ape) returning id into v;
      insert into public.hos_partos (organizacion_id, localidad_id, numero, admision_id, madre_id, fecha_hora, tipo, semanas_gestacion, gesta, para, rn_sexo, rn_peso_g, rn_talla_cm, apgar_1, apgar_5, rn_condicion, rn_paciente_id, medico_id, observaciones)
      values (O, L, 0, a, pac, ini + interval '5 hours', r.tipo, 39, 2, 2, r.dato, r.peso, 50, 8, 9, 'VIVO', v, med, 'Apego inmediato y lactancia en la primera hora.');
    end if;
    perform public.hos_egresar(a, fin_, case when r.cl = 'P' then 'ALTA MÉDICA' else 'DEFUNCIÓN' end, r.dxe);
    update public.hos_camas set estado = 'DISPONIBLE' where localidad_id = L and codigo in ('D-203', 'D-INT1') and estado = 'LIMPIEZA';
    if r.cl = 'D' then
      insert into public.hos_defunciones (organizacion_id, localidad_id, numero, paciente_id, admision_id, fecha_hora, causa_directa, causa_intermedia, causa_basica_codigo, causa_basica, menos_48h, medico_id, certificado)
      values (O, L, 0, pac, a, fin_, 'PARO CARDIORRESPIRATORIO', r.dx, r.dato, r.tipo, fin_ - ini < interval '48 hours', med, 'DEMO-CD-T' || r.k);
      update public.hos_pacientes set estado = 'FALLECIDO' where id = pac;
    end if;
    -- El paciente paga su saldo: dos cuentas quedan facturadas y las demás listas para practicar la facturación.
    if r.k in (1, 5) then
      insert into public.hos_pagos (organizacion_id, localidad_id, admision_id, fecha, tipo, forma, monto, referencia, usuario)
      select O, L, a, (fin_ at time zone 'America/Guatemala')::date, 'PAGO FINAL', 'TARJETA', h.parte_paciente - h.total_pagos, 'DEMO-S' || r.k, public.hos_quien() from public.hos_admisiones h where h.id = a and h.parte_paciente > h.total_pagos;
      perform public.med_facturar('HOSPITAL', a, 'PACIENTE');
    end if;
  end loop;

  -- ==================== Pacientes internados: 7 ingresos con encamamiento ====================
  for r in select * from (values
      (1, 'EDUARDO', 'DEMO PELÁEZ', 'M', 47, 'CELULITIS EN PIERNA DERECHA', 'D-106A', 'ENCAMAMIENTO GENERAL', 4, 'ESTABLE', '128/82', 86, 97, true, 'HOJA_INGRESO', 'ANTIBIÓTICO INTRAVENOSO Y ELEVACIÓN DE LA PIERNA'), (2, 'MARIELA', 'DEMO FIGUEROA', 'F', 29, 'AMENAZA DE PARTO PREMATURO', 'D-203', 'MATERNIDAD', 3, 'ESTABLE', '118/74', 92, 98, true, 'CONSENTIMIENTO_GENERAL', 'REPOSO, HIDRATACIÓN Y MONITOREO FETAL'),
      (3, 'SANTIAGO', 'DEMO MONZÓN', 'M', 7, 'DESHIDRATACIÓN POR GASTROENTERITIS', 'D-302', 'PEDIATRÍA', 2, 'ESTABLE', '98/60', 112, 97, false, 'DATOS_CONFIDENCIALIDAD', 'HIDRATACIÓN INTRAVENOSA Y DIETA BLANDA'), (4, 'BEATRIZ', 'DEMO URRUTIA', 'F', 52, 'TUBERCULOSIS PULMONAR EN ESTUDIO', 'D-501', 'AISLAMIENTO', 7, 'DELICADO', '122/78', 96, 93, false, 'CONTRATO_SERVICIOS', 'AISLAMIENTO RESPIRATORIO Y ESTUDIOS DE ESPUTO'),
      (5, 'OSCAR', 'DEMO VILLATORO', 'M', 66, 'ARRITMIA CARDÍACA', 'D-INT1', 'CUIDADOS INTERMEDIOS', 5, 'DELICADO', '142/90', 124, 94, true, 'GARANTIA_PAGO', 'MONITOREO CARDÍACO CONTINUO'), (6, 'LILIAN', 'DEMO ESTRADA', 'F', 58, 'SEPSIS DE FOCO ABDOMINAL', 'D-UCI3', 'CUIDADOS INTENSIVOS', 8, 'GRAVE', '92/55', 128, 90, true, 'SEGURO_MEDICO', 'SOPORTE INTENSIVO Y ANTIBIÓTICO DE AMPLIO ESPECTRO'),
      (7, 'JORGE', 'DEMO ALDANA', 'M', 39, 'CÓLICO RENAL', 'D-601', 'ENCAMAMIENTO GENERAL', 1, 'ESTABLE', '134/86', 90, 98, false, 'INVENTARIO', 'ANALGESIA, HIDRATACIÓN Y TOMOGRAFÍA')) q(k, nom, ape, gen, edad, dx, cama, niv, dias, cond, pres, fc, sat, seg, doc, ind) loop
    ini := now() - (r.k * interval '6 hours') - interval '1 hour';
    select id into med from public.hos_medicos where localidad_id = L and nombre = case r.k when 2 then 'DRA. SOFÍA BATRES MONTÚFAR' when 3 then 'DRA. ANA LUCÍA PORTILLO' when 5 then 'DR. MARCO TULIO GÁLVEZ ORTIZ' else 'DR. EMILIO RODAS CASTELLANOS' end;
    insert into public.hos_pacientes (organizacion_id, localidad_id, expediente, nombres, apellidos, dpi, nit, fecha_nacimiento, genero, telefono, correo, direccion, tipo_sangre, alergias, contacto_emergencia, telefono_emergencia, aseguradora_id, poliza_seguro)
    values (O, L, 0, r.nom, r.ape, 'DEMO-I' || r.k, 'CF', (hoy - r.edad * interval '1 year' - interval '75 days')::date, r.gen, '0000-61' || lpad(r.k::text, 2, '0'), 'demo.i' || r.k || '@ejemplo.test', 'MIXCO, GUATEMALA', 'A+', case when r.k = 1 then 'PENICILINA' else 'NINGUNA CONOCIDA' end, 'FAMILIAR DE ' || r.nom, '0000-62' || lpad(r.k::text, 2, '0'),
      case when r.seg then (select id from public.hos_aseguradoras where localidad_id = L and nombre = 'SEGUROS DEL ALTIPLANO (DEMO)') end, case when r.seg then 'POL-DEMO-I' || r.k end) returning id into pac;
    r1 := public.hos_registrar_ingreso(jsonb_build_object('localidad_id', L, 'paciente_id', pac, 'forma', 'NORMAL', 'fecha_ingreso', ini, 'medico_id', med, 'diagnostico', r.dx, 'motivo', r.dx, 'procedencia', 'CONSULTA MÉDICA',
      'responsable_nombre', 'FAMILIAR DE ' || r.nom, 'responsable_dpi', 'DEMO-F' || r.k, 'responsable_parentesco', case when r.k = 3 then 'MADRE' else 'CÓNYUGE' end, 'responsable_telefono', '0000-62' || lpad(r.k::text, 2, '0'), 'responsable_direccion', 'MIXCO, GUATEMALA', 'requiere_encamamiento', true));
    a := (r1->>'admision_id')::bigint; adms := adms || a;
    perform public.hos_guardar_encamamiento(jsonb_build_object('admision_id', a, 'cama_id', c.id, 'tipo_habitacion_id', c.tipo_habitacion_id, 'nivel_cuidado', r.niv, 'servicio', case r.k when 2 then 'GINECOLOGÍA Y OBSTETRICIA' when 3 then 'PEDIATRÍA' when 5 then 'CARDIOLOGÍA' when 6 then 'CUIDADOS INTENSIVOS' else 'MEDICINA INTERNA' end, 'medico_id', med, 'fecha', ini + interval '20 minutes', 'enfermero', 'ENFERMERÍA DE DEMOSTRACIÓN', 'dias_estimados', r.dias, 'condicion', r.cond, 'conciencia', 'ALERTA', 'movilidad', 'CON AYUDA',
      'presion', r.pres, 'frecuencia_cardiaca', r.fc, 'frecuencia_respiratoria', 20, 'temperatura', 37.1, 'saturacion', r.sat, 'peso_kg', case when r.k = 3 then 23 else 70 end, 'talla_cm', case when r.k = 3 then 121 else 166 end, 'dolor', 3, 'diagnostico', r.dx, 'motivo', r.dx, 'dieta', 'BLANDA', 'oxigeno', case when r.sat < 94 then 'CÁNULA NASAL' else 'NO REQUIERE' end, 'acceso_venoso', 'PERIFÉRICO',
      'aislamiento', case when r.k = 4 then 'AÉREO' else 'NINGUNO' end, 'riesgo_caidas', case when r.k in (5, 6) then 'ALTO' else 'BAJO' end, 'riesgo_ulceras', case when r.k = 6 then 'ALTO' else 'BAJO' end, 'indicaciones', r.ind, 'estudios', 'HEMATOLOGÍA Y QUÍMICA SANGUÍNEA', 'acompanante', 'FAMILIAR DE ' || r.nom, 'acompanante_parentesco', case when r.k = 3 then 'MADRE' else 'CÓNYUGE' end, 'acompanante_telefono', '0000-62' || lpad(r.k::text, 2, '0'))) from public.hos_camas c where c.localidad_id = L and c.codigo = r.cama;
    insert into public.hos_pagos (organizacion_id, localidad_id, admision_id, fecha, tipo, forma, monto, referencia, usuario) values (O, L, a, hoy, 'ANTICIPO', case when r.k % 3 = 0 then 'TRANSFERENCIA' when r.k % 3 = 1 then 'EFECTIVO' else 'TARJETA' end, 1500 + 500 * r.k, case when r.k % 3 <> 1 then 'DEMO-I' || r.k end, public.hos_quien());
    -- Orden de medicamento despachada desde la bodega, y orden de laboratorio pendiente para practicar.
    select id, precio_costo into v, t from public.productos where localidad_id = L and codigo_producto = 'SALUD-DEMO-' || (20 + r.k);
    insert into public.hos_ordenes (admision_id, medico_id, tipo, descripcion, producto_id, cantidad, indicaciones) values (a, med, 'MEDICAMENTO', (select nombre from public.productos where id = v), v, 6, 'CADA 8 HORAS') returning id into v2;
    cargos := cargos || public.hos_despachar(a, v, 6, bod, 'L' || (20 + r.k) || 'D', round(t::numeric * 2, 2), v2);
    insert into public.hos_ordenes (admision_id, medico_id, tipo, descripcion, servicio_id, cantidad, indicaciones) select a, med, 'LABORATORIO', s.nombre, s.id, 1, 'EN AYUNAS' from public.hos_servicios s where s.localidad_id = L and s.codigo = 'LAB-02';
    insert into public.hos_cargos (admision_id, servicio_id, tipo, descripcion, medico_id, cantidad, precio) select a, s.id, s.tipo, s.nombre, case when s.tipo = 'HONORARIO' then med end, 1, s.precio from public.hos_servicios s where s.localidad_id = L and s.codigo in ('LAB-01', 'ENF-01', 'DM-VISITA');
    insert into public.hos_notas (admision_id, tipo, fecha, turno, presion, frecuencia_cardiaca, frecuencia_respiratoria, temperatura, saturacion, ingesta_ml, excreta_ml, texto, autor) values (a, 'ENFERMERÍA', ini + interval '40 minutes', 'MAÑANA', r.pres, r.fc, 20, 37.1, r.sat, 800, 650, 'Paciente instalado en su habitación; se cumplen indicaciones médicas.', 'ENFERMERÍA DE DEMOSTRACIÓN');

    -- Documento del ingreso con la misma copia de datos que guarda la pantalla.
    select jsonb_build_object('hospital', coalesce(e.razon_social, e.nombre_comercial, ''), 'hnit', coalesce(e.nit, ''), 'hdir', coalesce(e.direccion, ''), 'hrep', 'Representante legal', 'lugar', 'Guatemala', 'paciente', p.nombres || ' ' || p.apellidos, 'noId', false, 'exp', p.expediente, 'dpi', p.dpi, 'nit', p.nit, 'nac', p.fecha_nacimiento, 'edad', r.edad,
        'genero', case p.genero when 'M' then 'MASCULINO' else 'FEMENINO' end, 'tel', p.telefono, 'dir', p.direccion, 'sangre', p.tipo_sangre, 'alergias', p.alergias, 'emerg', p.contacto_emergencia, 'emergtel', p.telefono_emergencia, 'adm', h.numero, 'ingreso', to_char(h.fecha_ingreso at time zone 'America/Guatemala', 'DD/MM/YYYY HH24:MI'), 'tipo', h.tipo, 'forma', 'INGRESO NORMAL',
        'procedencia', h.procedencia, 'motivo', h.motivo_ingreso, 'medio', '', 'traslado', '', 'causa', '', 'legal', false, 'diag', h.diagnostico_ingreso, 'medico', m.nombre)
      || jsonb_build_object('colegiado', m.colegiado, 'cama', c.codigo || ' · HAB. ' || c.habitacion, 'tarifa', c.tarifa_diaria, 'aseg', coalesce(s.nombre, ''), 'poliza', coalesce(h.poliza_seguro, ''), 'rnombre', h.responsable_nombre, 'rdpi', h.responsable_dpi, 'rnit', '', 'rpar', h.responsable_parentesco, 'rtel', h.responsable_telefono, 'rdir', h.responsable_direccion, 'triaje', null) into b
      from public.hos_admisiones h join public.hos_pacientes p on p.id = h.paciente_id join public.localidades e on e.id = h.localidad_id join public.hos_medicos m on m.id = h.medico_id join public.hos_camas c on c.id = h.cama_id left join public.hos_aseguradoras s on s.id = h.aseguradora_id where h.id = a;
    d := jsonb_build_object('_b', b, 'firma', case when r.edad < 18 then 'REPRESENTANTE' else 'PACIENTE' end, 'fnombre', case when r.edad < 18 then b->>'rnombre' else b->>'paciente' end, 'fdpi', case when r.edad < 18 then b->>'rdpi' else b->>'dpi' end, 'fpar', case when r.edad < 18 then b->>'rpar' else 'EL MISMO PACIENTE' end, 'testigo1', '', 'testigo1dpi', '', 'testigo2', '', 'testigo2dpi', '', 'obs', 'Documento de demostración');
    d := d || case r.doc when 'DATOS_CONFIDENCIALIDAD' then jsonb_build_object('resguardo', 'ELECTRÓNICO Y FÍSICO', 'autorizados', b->>'rnombre', 'aseguradora', 'NO', 'docencia', 'NO')
      when 'CONTRATO_SERVICIOS' then jsonb_build_object('dnombre', b->>'rnombre', 'ddpi', b->>'rdpi', 'dnit', 'CF', 'ddir', b->>'rdir', 'dtel', b->>'rtel', 'visitas', '10:00 a 18:00', 'anticipo', 3500, 'formapago', 'EFECTIVO, TARJETA O TRANSFERENCIA', 'diaco', 'DEMOSTRACIÓN')
      when 'GARANTIA_PAGO' then jsonb_build_object('dnombre', b->>'rnombre', 'ddpi', b->>'rdpi', 'dnit', 'CF', 'ddir', b->>'rdir', 'dtel', b->>'rtel', 'estimado', 25000, 'dias', 15)
      when 'SEGURO_MEDICO' then jsonb_build_object('tramite', 'PREAUTORIZACIÓN', 'plan', 'PLAN HOSPITALARIO DEL', 'titular', b->>'paciente', 'relacion', 'TITULAR', 'cie', 'A41.9', 'sintomas', hoy - 4, 'proc', 'TRATAMIENTO INTENSIVO', 'estimado', 60000)
      when 'INVENTARIO' then jsonb_build_object('acto', 'RECEPCIÓN EN CUSTODIA', 'recibe', 'RECEPCIÓN DE DEMOSTRACIÓN', 'items', '[{"c":"1","d":"TELÉFONO CELULAR","e":"USADO","p":"FAMILIAR"},{"c":"1","d":"RELOJ DE PULSERA","e":"BUENO","p":"FAMILIAR"},{"c":"1","d":"MUDADA DE ROPA","e":"BUENO","p":"HOSPITAL"}]'::jsonb) else '{}'::jsonb end;
    insert into public.hos_documentos (organizacion_id, localidad_id, admision_id, paciente_id, tipo, fecha, datos, estado) values (O, L, a, pac, r.doc, hoy, d, case when r.k in (1, 2) then 'FIRMADO' else 'EMITIDO' end);
  end loop;

  -- Paquetes de sala aplicados a cuatro cuentas, con salida de sus productos, y cuatro devoluciones a farmacia.
  for r in select * from (values (1, 'CURACIÓN AVANZADA EN SALA'), (3, 'TERAPIA RESPIRATORIA'), (5, 'MONITOREO POSOPERATORIO'), (6, 'REANIMACIÓN AVANZADA')) q(k, nom) loop
    perform public.hos_paquete_sala_aplicar(adms[r.k], (select id from public.hos_paquetes_sala where localidad_id = L and nombre = r.nom), bod, false);
  end loop;
  perform public.hos_devolver(cargos[1], 2, 'CAMBIO DE TRATAMIENTO'), public.hos_devolver(cargos[2], 1, 'DOSIS NO ADMINISTRADA'), public.hos_devolver(cargos[4], 3, 'SUSPENDIDO POR INDICACIÓN MÉDICA'), public.hos_devolver(cargos[7], 2, 'PACIENTE MEJORÓ');

  -- ==================== Esterilización y clínicas ====================
  for r in select * from (values (4, 'AUTOCLAVE 1', 'VAPOR', 134, '2.1 BAR', 18, 'NEGATIVO', 'LIBERADO'), (3, 'AUTOCLAVE 2', 'VAPOR', 121, '1.1 BAR', 30, 'NEGATIVO', 'LIBERADO'), (2, 'ESTERILIZADOR DE PLASMA', 'PLASMA', 52, null, 55, 'NEGATIVO', 'LIBERADO'), (0, 'AUTOCLAVE 1', 'VAPOR', 134, '2.1 BAR', 18, 'PENDIENTE', 'EN PROCESO')) q(hace, eq, met, tem, pre, mi, bio, est) loop
    insert into public.ceye_ciclos (organizacion_id, localidad_id, numero, fecha, equipo, metodo, temperatura, presion, minutos, indicador_quimico, indicador_biologico, operador, estado)
    values (O, L, 0, now() - r.hace * interval '1 day' - interval '30 minutes', r.eq, r.met, r.tem, r.pre, r.mi, 'VIRÓ', r.bio, 'TEC. DE DEMOSTRACIÓN', r.est) returning id, numero into v, i;
    insert into public.ceye_ciclo_items (ciclo_id, paquete_id, cantidad, lote, destino) select v, p.id, 2, 'C' || i || '-DEMO', 'SALA DE OPERACIONES 1' from (select id from public.ceye_paquetes where localidad_id = L and metodo = r.met and activo order by codigo limit 2) p;
  end loop;

  n := 0;
  for r in select c.id, c.paciente_id, c.medico_id, p.nombres || ' ' || p.apellidos nom from public.cli_consultas c join public.hos_pacientes p on p.id = c.paciente_id where c.localidad_id = L and c.medico_id is not null order by c.id desc limit 4 loop
    n := n + 1;
    insert into public.cli_documentos (organizacion_id, localidad_id, numero, consulta_id, paciente_id, medico_id, tipo, fecha, dias, desde, hasta, destino, texto)
    values (O, L, 0, r.id, r.paciente_id, r.medico_id, (array['CERTIFICADO MÉDICO', 'INCAPACIDAD', 'REFERENCIA', 'CONSTANCIA DE ASISTENCIA'])[n], hoy, case n when 2 then 3 end, case n when 2 then hoy end, case n when 2 then hoy + 2 end, case n when 3 then 'CARDIOLOGÍA' end,
      (array['Se certifica que ' || r.nom || ' fue evaluado en consulta y se encuentra en buen estado general.', 'Se indica reposo por 3 días a ' || r.nom || '.', 'Se refiere a ' || r.nom || ' para valoración por cardiología.', 'Se hace constar que ' || r.nom || ' asistió a consulta.'])[n]);
  end loop;
  -- Lista de espera y venta de paquetes de sesiones, con los pacientes internados y de parto de esta demostración.
  i := 0;
  for r in select p.id, p.nombres from public.hos_pacientes p where p.localidad_id = L and p.dpi in ('DEMO-T1', 'DEMO-T3', 'DEMO-T5', 'DEMO-T7') order by p.dpi loop
    i := i + 1;
    insert into public.cli_lista_espera (organizacion_id, localidad_id, paciente_id, especialidad_id, medico_id, preferencia, prioridad, estado)
    select O, L, r.id, m.especialidad_id, m.id, (array['LUNES POR LA MAÑANA', 'CUALQUIER DÍA', 'JUEVES POR LA TARDE', 'SÁBADO'])[i], (array['NORMAL', 'URGENTE', 'PREFERENTE', 'NORMAL'])[i], 'EN ESPERA' from public.hos_medicos m where m.localidad_id = L and m.nombre = 'DRA. SOFÍA BATRES MONTÚFAR';
    perform public.cli_vender_paquete(L, r.id, (select id from public.cli_paquetes where localidad_id = L and nombre = (array['CONTROL DE PRESIÓN ARTERIAL', 'SUTURAS Y RETIRO DE PUNTOS', 'CURACIÓN DE PIE DIABÉTICO', 'CHEQUEO CARDÍACO'])[i]), (array['EFECTIVO', 'TARJETA', 'EFECTIVO', 'TARJETA'])[i], case when i % 2 = 0 then 'DEMO-PQ' || i end);
  end loop;

  -- ==================== Registro de lo creado ====================
  foreach t in array c_tablas loop
    execute format('insert into public.salud_demo (tabla, clave, registro_id, parte) select %1$L, ''687-'' || x.id, x.id, %2$L from public.%1$I x where x.id > (select maximo from d687 where tabla = %1$L)%3$s on conflict do nothing', t, case when t = any (c_catalogos) then 'CATALOGO' when t like 'cli\_%' then 'CLINICA' else 'HOSPITAL' end,
      case when exists (select 1 from pg_attribute where attrelid = ('public.' || t)::regclass and attname = 'localidad_id' and not attisdropped) then ' and x.localidad_id = ' || L when exists (select 1 from pg_attribute where attrelid = ('public.' || t)::regclass and attname = 'admision_id' and not attisdropped) then ' and x.admision_id in (select id from public.hos_admisiones where localidad_id = ' || L || ')'
        when t = 'med_kit_items' then ' and x.kit_id in (select id from public.med_kits where localidad_id = ' || L || ')' when t = 'ceye_ciclo_items' then ' and x.ciclo_id in (select id from public.ceye_ciclos where localidad_id = ' || L || ')' when t = 'cli_cobro_lineas' then ' and x.cobro_id in (select id from public.cli_cobros where localidad_id = ' || L || ')' else '' end);
  end loop;
  insert into public.salud_demo (tabla, clave, registro_id, parte) values ('parte', '687-1', 0, 'PARTE');
end $demo$;
select tabla, count(*) as creados from public.salud_demo where clave like '687-%' and tabla <> 'parte' group by 1 order by 1;
commit;
