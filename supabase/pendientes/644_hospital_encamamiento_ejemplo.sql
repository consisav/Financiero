-- 644 · Hospital: cinco encamamientos de EJEMPLO en la empresa 1-01, uno por cada tipo de habitación, y camas libres para probar.
-- Necesita los scripts 637 y 643. Se puede repetir sin duplicar: no toca los encamamientos ya registrados ni ingresos propios.
-- Lo creado se retira con supabase/opcionales/retirar_datos_ejemplo_salud.sql.
begin;
set lock_timeout = '20s';
do $$
declare
  v_loc bigint; v_org bigint; v_cama bigint; v_vieja bigint; v_ref record; x record; e jsonb; a record;
  datos constant jsonb := $j$[{"clave":"A1","cama_vieja":"D-101","cama_tipo":3,"enfermero":"LICDA. NORA PINEDA","dias":"5","condicion":"ESTABLE","conciencia":"ALERTA","movilidad":"CON AYUDA","nivel":"ENCAMAMIENTO GENERAL","servicio":"MEDICINA INTERNA","presion":"132/84","fc":92,"fr":18,"t":37.1,"sat":96,"glu":248,"peso":82.5,"talla":171,"dolor":2,"motivo":"GLUCOSA ELEVADA, SED INTENSA Y DESHIDRATACIÓN","antecedentes":"DIABETES TIPO 2 E HIPERTENSIÓN ARTERIAL","medicamentos":"METFORMINA 850 MG E IRBESARTÁN 150 MG","dieta":"DIABÉTICA","oxigeno":"NO REQUIERE","acceso":"PERIFÉRICO","aislamiento":"NINGUNO","caidas":"MEDIO","ulceras":"BAJO","indicaciones":"LÍQUIDOS INTRAVENOSOS, INSULINA SEGÚN GLUCOMETRÍA CADA 6 HORAS","estudios":"HEMOGLOBINA GLUCOSILADA, QUÍMICA SANGUÍNEA Y ORINA","acomp":"FAMILIAR DEL PACIENTE","par":"CÓNYUGE","visitas":"HORARIO GENERAL","obs":"EDUCACIÓN SOBRE CONTROL DE GLUCOSA ANTES DEL EGRESO","procedencia":"CONSULTA MÉDICA"},
    {"clave":"A2","cama_vieja":"D-102","cama_tipo":4,"enfermero":"LICDA. NORA PINEDA","dias":"4","condicion":"ESTABLE","conciencia":"ALERTA","movilidad":"CAMINA SOLO","nivel":"ENCAMAMIENTO GENERAL","servicio":"CIRUGÍA","presion":"124/78","fc":88,"fr":18,"t":37.4,"sat":97,"glu":104,"peso":64,"talla":160,"dolor":5,"motivo":"DOLOR ABDOMINAL INTENSO CON NÁUSEA Y VÓMITOS","antecedentes":"CÁLCULOS EN LA VESÍCULA","medicamentos":"NINGUNO","dieta":"NADA POR VÍA ORAL","oxigeno":"NO REQUIERE","acceso":"PERIFÉRICO","aislamiento":"NINGUNO","caidas":"BAJO","ulceras":"BAJO","indicaciones":"AYUNO, HIDRATACIÓN INTRAVENOSA Y ANALGESIA","estudios":"AMILASA, LIPASA Y ULTRASONIDO ABDOMINAL","acomp":"FAMILIAR DEL PACIENTE","par":"CÓNYUGE","visitas":"UN ACOMPAÑANTE PERMANENTE","obs":"EVALUAR INICIO DE DIETA LÍQUIDA A LAS 48 HORAS","procedencia":"REFERIDO POR MÉDICO"},
    {"clave":"A3","cama_vieja":"D-103","cama_tipo":2,"enfermero":"LIC. MARIO CASTRO","dias":"6","condicion":"DELICADO","conciencia":"ALERTA","movilidad":"CON AYUDA","nivel":"ENCAMAMIENTO GENERAL","servicio":"MEDICINA INTERNA","presion":"118/72","fc":98,"fr":24,"t":38.3,"sat":92,"glu":110,"peso":76,"talla":174,"dolor":4,"motivo":"FIEBRE, TOS CON FLEMA Y DOLOR AL RESPIRAR","antecedentes":"EXFUMADOR","medicamentos":"NINGUNO","dieta":"BLANDA","oxigeno":"CÁNULA NASAL","acceso":"PERIFÉRICO","aislamiento":"NINGUNO","caidas":"MEDIO","ulceras":"BAJO","indicaciones":"ANTIBIÓTICO INTRAVENOSO, OXÍGENO Y TERAPIA RESPIRATORIA CADA 8 HORAS","estudios":"RADIOGRAFÍA DE TÓRAX, HEMOGRAMA Y CULTIVO DE ESPUTO","acomp":"FAMILIAR DEL PACIENTE","par":"HIJO(A)","visitas":"HORARIO GENERAL","obs":"USO DE MASCARILLA PARA VISITANTES","procedencia":"CONSULTA MÉDICA"},
    {"clave":"A4","cama_vieja":"D-301","cama_tipo":1,"enfermero":"LICDA. SARA MONZÓN","dias":"3","condicion":"ESTABLE","conciencia":"ALERTA","movilidad":"CON AYUDA","nivel":"PEDIATRÍA","servicio":"PEDIATRÍA","presion":"98/62","fc":116,"fr":30,"t":37,"sat":93,"glu":96,"peso":24,"talla":122,"dolor":1,"motivo":"DIFICULTAD PARA RESPIRAR Y SILBIDO EN EL PECHO","antecedentes":"ASMA DESDE LOS 3 AÑOS","medicamentos":"SALBUTAMOL INHALADO SEGÚN NECESIDAD","dieta":"GENERAL","oxigeno":"CÁNULA NASAL","acceso":"PERIFÉRICO","aislamiento":"NINGUNO","caidas":"ALTO","ulceras":"BAJO","indicaciones":"NEBULIZACIONES CADA 6 HORAS Y CORTICOIDE INTRAVENOSO","estudios":"RADIOGRAFÍA DE TÓRAX Y HEMOGRAMA","acomp":"FAMILIAR DEL PACIENTE","par":"MADRE","visitas":"UN ACOMPAÑANTE PERMANENTE","obs":"LA MADRE PERMANECE CON EL PACIENTE","procedencia":"REFERIDO POR MÉDICO"},
    {"clave":"A5","cama_vieja":"D-UCI1","cama_tipo":5,"enfermero":"LIC. OTTO REYES","dias":"8","condicion":"GRAVE","conciencia":"SOMNOLIENTO","movilidad":"NO SE LEVANTA","nivel":"CUIDADOS INTENSIVOS","servicio":"CUIDADOS INTENSIVOS","presion":"96/58","fc":118,"fr":28,"t":37.2,"sat":88,"glu":132,"peso":70,"talla":158,"dolor":6,"motivo":"DIFICULTAD RESPIRATORIA SÚBITA Y DOLOR EN EL PECHO","antecedentes":"CIRUGÍA DE CADERA RECIENTE","medicamentos":"ANTICOAGULANTE ORAL","dieta":"LÍQUIDA","oxigeno":"MASCARILLA CON RESERVORIO","acceso":"CENTRAL","aislamiento":"NINGUNO","caidas":"ALTO","ulceras":"ALTO","indicaciones":"MONITOREO CONTINUO, ANTICOAGULACIÓN INTRAVENOSA Y REPOSO ABSOLUTO","estudios":"ANGIOTOMOGRAFÍA, GASES ARTERIALES Y DÍMERO D","acomp":"FAMILIAR DEL PACIENTE","par":"HIJO(A)","visitas":"HORARIO DE INTENSIVO","obs":"CAMBIOS DE POSICIÓN CADA 2 HORAS","procedencia":"CONSULTA MÉDICA"}]$j$;
begin
  if to_regclass('public.salud_demo') is null then raise exception 'Ejecuta primero el script 637 (datos de ejemplo del hospital).'; end if;
  if to_regclass('public.hos_encamamientos') is null then raise exception 'Ejecuta primero el script 643 (encamamiento).'; end if;
  select l.id, l.organizacion_id into v_loc, v_org from public.localidades l join public.organizaciones o on o.id = l.organizacion_id
   where trim(l.codigo::text) = '1-01' order by (o.codigo::text = '1') desc, l.id limit 1;
  if v_loc is null then raise exception 'No existe la empresa 1-01.'; end if;
  perform public.hos_asegurar_tipos_habitacion(v_loc);

  -- Camas de ejemplo: al menos una por cada tipo de habitación.
  for x in select * from (values ('D-104', '104', 'SEMIPRIVADA', 2, 'ENCAMAMIENTO'), ('D-105A', '105', 'GENERAL', 3, 'ENCAMAMIENTO'), ('D-105B', '105', 'GENERAL', 3, 'ENCAMAMIENTO'), ('D-401', '401', 'PRIVADA', 4, 'ENCAMAMIENTO'), ('D-402', '402', 'PRIVADA', 4, 'ENCAMAMIENTO'), ('D-UCI2', 'UCI-2', 'INTENSIVO', 5, 'INTENSIVO')) as c(codigo, habitacion, tipo, th, area) loop
    continue when exists (select 1 from public.hos_camas where localidad_id = v_loc and codigo = x.codigo);
    select id, tarifa_referencia into v_ref from public.hos_tipos_habitacion where localidad_id = v_loc and codigo = x.th;
    continue when v_ref.id is null;
    insert into public.hos_camas (organizacion_id, localidad_id, area_id, codigo, habitacion, tipo, tarifa_diaria, estado, activo, tipo_habitacion_id)
    values (v_org, v_loc, (select id from public.hos_areas where localidad_id = v_loc and tipo = x.area order by id limit 1), x.codigo, x.habitacion, x.tipo, v_ref.tarifa_referencia, 'DISPONIBLE', true, v_ref.id) returning id into v_cama;
    insert into public.salud_demo (tabla, clave, registro_id, parte) values ('hos_camas', x.codigo, v_cama, 'CATALOGO')
    on conflict (tabla, clave) do update set registro_id = excluded.registro_id, parte = excluded.parte;
  end loop;

  -- Un encamamiento por cada hospitalización de ejemplo abierta.
  for e in select y from jsonb_array_elements(datos) y loop
    select ad.*, c.codigo as cama, p.contacto_emergencia, p.telefono_emergencia, p.direccion, p.expediente into a from public.salud_demo d join public.hos_admisiones ad on ad.id = d.registro_id
      join public.hos_pacientes p on p.id = ad.paciente_id left join public.hos_camas c on c.id = ad.cama_id where d.tabla = 'hos_admisiones' and d.clave = e->>'clave' and ad.localidad_id = v_loc;
    continue when a.id is null or a.estado <> 'ABIERTA' or exists (select 1 from public.hos_encamamientos where admision_id = a.id);
    -- Traslado a una cama del tipo que se quiere mostrar; si no hay libre, se queda en la suya.
    v_cama := null; v_vieja := a.cama_id;
    if a.cama_id is null or (a.cama = e->>'cama_vieja' and not exists (select 1 from public.hos_camas c join public.hos_tipos_habitacion t on t.id = c.tipo_habitacion_id where c.id = a.cama_id and t.codigo = (e->>'cama_tipo')::integer)) then
      select c.id into v_cama from public.hos_camas c join public.salud_demo d on d.tabla = 'hos_camas' and d.registro_id = c.id join public.hos_tipos_habitacion t on t.id = c.tipo_habitacion_id
       where c.localidad_id = v_loc and c.estado = 'DISPONIBLE' and c.activo and t.codigo = (e->>'cama_tipo')::integer order by c.codigo limit 1;
    end if;
    update public.hos_admisiones ad set requiere_encamamiento = true, cama_id = coalesce(v_cama, ad.cama_id), procedencia = coalesce(ad.procedencia, e->>'procedencia'), motivo_ingreso = coalesce(ad.motivo_ingreso, e->>'motivo'),
      responsable_nombre = coalesce(ad.responsable_nombre, a.contacto_emergencia, e->>'acomp'), responsable_dpi = coalesce(ad.responsable_dpi, 'DEMO-R' || lpad(a.expediente::text, 4, '0')), responsable_nit = coalesce(ad.responsable_nit, 'CF'),
      responsable_parentesco = coalesce(ad.responsable_parentesco, e->>'par'), responsable_telefono = coalesce(ad.responsable_telefono, a.telefono_emergencia), responsable_direccion = coalesce(ad.responsable_direccion, a.direccion) where ad.id = a.id;
    if v_cama is not null and v_vieja is not null then update public.hos_camas set estado = 'DISPONIBLE' where id = v_vieja and estado = 'LIMPIEZA'; end if;
    update public.hos_pacientes set alergias = 'NINGUNA CONOCIDA' where id = a.paciente_id and coalesce(alergias, '') = '';
    insert into public.hos_encamamientos (organizacion_id, localidad_id, admision_id, paciente_id, fecha, tipo_habitacion_id, nivel_cuidado, servicio, medico_id, enfermero, dias_estimados, condicion, conciencia, movilidad, presion, frecuencia_cardiaca, frecuencia_respiratoria, temperatura, saturacion, glucosa, peso_kg, talla_cm, dolor, diagnostico, motivo, antecedentes, medicamentos, dieta, oxigeno, acceso_venoso, aislamiento, riesgo_caidas, riesgo_ulceras, indicaciones, estudios, acompanante, acompanante_parentesco, acompanante_telefono, visitas, observaciones)
    select v_org, v_loc, a.id, a.paciente_id, least(a.fecha_ingreso + interval '40 minutes', now()), coalesce(c.tipo_habitacion_id, t.id), e->>'nivel', e->>'servicio', a.medico_id, e->>'enfermero', (e->>'dias')::integer, e->>'condicion', e->>'conciencia', e->>'movilidad',
      e->>'presion', (e->>'fc')::integer, (e->>'fr')::integer, (e->>'t')::numeric, (e->>'sat')::integer, (e->>'glu')::integer, (e->>'peso')::numeric, (e->>'talla')::numeric, (e->>'dolor')::integer, a.diagnostico_ingreso, coalesce(a.motivo_ingreso, e->>'motivo'), e->>'antecedentes', e->>'medicamentos',
      e->>'dieta', e->>'oxigeno', e->>'acceso', e->>'aislamiento', e->>'caidas', e->>'ulceras', e->>'indicaciones', e->>'estudios', coalesce(a.contacto_emergencia, e->>'acomp'), e->>'par', a.telefono_emergencia, e->>'visitas', e->>'obs'
    from public.hos_admisiones ad left join public.hos_camas c on c.id = ad.cama_id join public.hos_tipos_habitacion t on t.localidad_id = v_loc and t.codigo = (e->>'cama_tipo')::integer where ad.id = a.id;
  end loop;

  -- Emergencias de ejemplo: las que van a hospitalización o cirugía quedan pendientes de encamamiento, para practicar.
  update public.hos_admisiones ad set requiere_encamamiento = t.destino in ('HOSPITALIZACIÓN', 'CIRUGÍA')
    from public.hos_triaje t where t.admision_id = ad.id and ad.localidad_id = v_loc and ad.estado = 'ABIERTA' and ad.tipo = 'EMERGENCIA' and ad.requiere_encamamiento is null and t.destino is not null
     and exists (select 1 from public.salud_demo d where d.tabla = 'hos_pacientes' and d.registro_id = ad.paciente_id);
end $$;
commit;

select e.numero as no, p.nombres || ' ' || p.apellidos as paciente, t.nombre as tipo_de_habitacion, c.codigo as cama, e.nivel_cuidado, e.condicion, e.dias_estimados
from public.hos_encamamientos e join public.hos_admisiones a on a.id = e.admision_id join public.hos_pacientes p on p.id = e.paciente_id join public.hos_tipos_habitacion t on t.id = e.tipo_habitacion_id left join public.hos_camas c on c.id = a.cama_id
join public.localidades l on l.id = e.localidad_id and trim(l.codigo::text) = '1-01' order by e.numero;
