-- 642 · Hospital: completa los tres ingresos por emergencia abiertos de la empresa 1-01 y agrega otros tres (datos de EJEMPLO, personas ficticias).
-- Necesita los scripts 637 (datos de ejemplo) y 641 (ingreso y documentos). Se puede repetir: solo llena lo que esté vacío y no duplica.
-- Lo creado queda anotado en public.salud_demo y se retira con supabase/opcionales/retirar_datos_ejemplo_salud.sql.
begin;
set lock_timeout = '20s';

do $$
begin
  if to_regclass('public.salud_demo') is null then raise exception 'Ejecuta primero el script 637 (datos de ejemplo del hospital).'; end if;
  if to_regprocedure('public.hos_registrar_ingreso(jsonb)') is null then raise exception 'Ejecuta primero el script 641 (ingreso y documentos).'; end if;
end $$;

-- Una cama de observación libre: usa una de ejemplo disponible o crea la siguiente (D-OBS2, D-OBS3...).
create or replace function pg_temp.em_cama(p_loc bigint, p_org bigint) returns bigint language plpgsql as $f$
declare v bigint; n integer := 2; m record;
begin
  select k.id into v from public.hos_camas k join public.salud_demo d on d.tabla = 'hos_camas' and d.registro_id = k.id
   where k.localidad_id = p_loc and k.estado = 'DISPONIBLE' and k.activo and k.tipo = 'OBSERVACIÓN' order by k.codigo limit 1;
  if v is not null then return v; end if;
  while exists (select 1 from public.hos_camas where localidad_id = p_loc and codigo = 'D-OBS' || n) loop n := n + 1; end loop;
  select area_id, tipo, tarifa_diaria into m from public.hos_camas where localidad_id = p_loc and tipo = 'OBSERVACIÓN' order by id limit 1;
  insert into public.hos_camas (organizacion_id, localidad_id, area_id, codigo, habitacion, tipo, tarifa_diaria, estado, activo)
  values (p_org, p_loc, m.area_id, 'D-OBS' || n, 'OBS-' || n, 'OBSERVACIÓN', coalesce(m.tarifa_diaria, 450), 'DISPONIBLE', true) returning id into v;
  insert into public.salud_demo (tabla, clave, registro_id, parte) values ('hos_camas', 'OBS' || n, v, 'CATALOGO')
  on conflict (tabla, clave) do update set registro_id = excluded.registro_id, parte = excluded.parte;
  return v;
end $f$;

do $$
declare
  v_loc bigint; v_org bigint; v_med bigint; v_seg bigint; v_adm bigint; v_pac bigint; v_n integer; r record; t record; e jsonb; c text;
  -- Datos propios de los ingresos de ejemplo del 637; los demás se completan con los datos del paciente.
  fijos constant jsonb := '{
    "6": {"medio": "BOMBEROS VOLUNTARIOS", "por": "UNIDAD 102 DE BOMBEROS VOLUNTARIOS", "causa": "ACCIDENTE DE TRÁNSITO", "legal": true, "resp": "MARTA LEMUS DE IBARRA", "par": "MADRE", "alergias": "PENICILINA"},
    "7": {"medio": "PROPIOS MEDIOS", "por": "VEHÍCULO PARTICULAR DE LA FAMILIA", "causa": "ENFERMEDAD", "legal": false, "resp": "OSCAR TELLO MÉNDEZ", "par": "PADRE", "alergias": "NINGUNA CONOCIDA"},
    "13": {"medio": "AMBULANCIA PRIVADA", "por": "AMBULANCIA PRIVADA, UNIDAD 4", "causa": "ENFERMEDAD", "legal": false, "resp": "SILVIA GIRÓN DE SANTIZO", "par": "MADRE", "alergias": "NINGUNA CONOCIDA"}}';
  nuevos constant jsonb := '[
    {"k": "EM1", "nombres": "ESTEBAN", "apellidos": "QUIÑÓNEZ ARANA", "nac": "1968-02-19", "gen": "M", "dir": "ZONA 7, CIUDAD DE GUATEMALA", "sangre": "O+", "alergias": "ASPIRINA", "min": 190,
     "motivo": "DOLOR OPRESIVO EN EL PECHO QUE SE EXTIENDE AL BRAZO IZQUIERDO", "dx": "SÍNDROME CORONARIO AGUDO", "medio": "BOMBEROS MUNICIPALES", "por": "UNIDAD 215 DE BOMBEROS MUNICIPALES", "causa": "ENFERMEDAD", "legal": false,
     "resp": "ALICIA FLORES DE QUIÑÓNEZ", "par": "CÓNYUGE", "pri": 1, "esp": 1, "pa": "158/96", "fc": 108, "t": 36.8, "sat": 91, "gl": 15, "dol": 9, "des": "HOSPITALIZACIÓN"},
    {"k": "EM2", "nombres": "NATALIA", "apellidos": "ORELLANA CRUZ", "nac": "2001-09-05", "gen": "F", "dir": "MIXCO, GUATEMALA", "sangre": "A+", "alergias": "NINGUNA CONOCIDA", "min": 130,
     "motivo": "QUEMADURA CON AGUA HIRVIENDO EN EL ANTEBRAZO DERECHO", "dx": "QUEMADURA DE SEGUNDO GRADO EN ANTEBRAZO", "medio": "PROPIOS MEDIOS", "por": "VEHÍCULO PARTICULAR DE LA FAMILIA", "causa": "ACCIDENTE EN CASA", "legal": false,
     "resp": "ROBERTO ORELLANA PAZ", "par": "PADRE", "pri": 3, "esp": 22, "pa": "124/78", "fc": 96, "t": 36.9, "sat": 98, "gl": 15, "dol": 7, "des": "OBSERVACIÓN"},
    {"k": "EM3", "nombres": "JULIO", "apellidos": "MARROQUÍN SOSA", "nac": "1994-06-27", "gen": "M", "dir": "VILLA NUEVA, GUATEMALA", "sangre": "B+", "alergias": "NINGUNA CONOCIDA", "min": 70,
     "motivo": "HERIDA CORTANTE EN LA MANO IZQUIERDA CON SIERRA ELÉCTRICA", "dx": "HERIDA PROFUNDA DE MANO CON LESIÓN DE TENDÓN", "medio": "CRUZ ROJA", "por": "AMBULANCIA 08 DE CRUZ ROJA", "causa": "ACCIDENTE LABORAL", "legal": true,
     "resp": "KARLA MARROQUÍN SOSA", "par": "HERMANO(A)", "pri": 2, "esp": 6, "pa": "112/70", "fc": 112, "t": 36.6, "sat": 97, "gl": 15, "dol": 8, "des": "CIRUGÍA"}]';
begin
  select l.id, l.organizacion_id into v_loc, v_org from public.localidades l join public.organizaciones o on o.id = l.organizacion_id
   where trim(l.codigo::text) = '1-01' order by (o.codigo::text = '1') desc, l.id limit 1;
  if v_loc is null then raise exception 'No existe la empresa 1-01.'; end if;
  -- Médico de emergencia: el de los triajes ya registrados.
  select m.id into v_med from public.hos_medicos m where m.localidad_id = v_loc and m.activo
   order by (select count(*) from public.hos_triaje x where x.medico_id = m.id) desc, m.id limit 1;
  select id into v_seg from public.hos_aseguradoras where localidad_id = v_loc and activo order by codigo limit 1;

  -- 1) Si hay menos de tres ingresos por emergencia abiertos, se admite al paciente de ejemplo que espera en triaje.
  for t in select x.* from public.hos_triaje x join public.salud_demo d on d.tabla = 'hos_triaje' and d.registro_id = x.id
            where x.localidad_id = v_loc and x.admision_id is null and x.paciente_id is not null and x.destino is null
              and not exists (select 1 from public.hos_admisiones a where a.paciente_id = x.paciente_id and a.estado = 'ABIERTA') order by x.llegada loop
    select count(*) into v_n from public.hos_admisiones a where a.localidad_id = v_loc and a.tipo = 'EMERGENCIA' and a.estado = 'ABIERTA'
       and not exists (select 1 from public.salud_demo d where d.tabla = 'hos_admisiones' and d.registro_id = a.id and d.clave like 'EM%');
    exit when v_n >= 3;
    insert into public.hos_admisiones (organizacion_id, localidad_id, numero, paciente_id, tipo, fecha_ingreso, medico_id, diagnostico_ingreso)
    values (v_org, v_loc, 0, t.paciente_id, 'EMERGENCIA', least(t.llegada + interval '20 minutes', now()), v_med, coalesce(t.diagnostico, upper(t.motivo))) returning id into v_adm;
    insert into public.salud_demo (tabla, clave, registro_id, parte) values ('hos_admisiones', 'TRI' || t.id, v_adm, 'HOSPITAL')
    on conflict (tabla, clave) do update set registro_id = excluded.registro_id, parte = excluded.parte;
    update public.hos_triaje set admision_id = v_adm, destino = 'OBSERVACIÓN' where id = t.id;
  end loop;

  -- 2) Tres ingresos nuevos.
  for e in select x from jsonb_array_elements(nuevos) x loop
    c := e->>'k';
    if exists (select 1 from public.salud_demo d join public.hos_admisiones a on a.id = d.registro_id where d.tabla = 'hos_admisiones' and d.clave = c) then continue; end if;
    v_pac := null;
    select p.id into v_pac from public.salud_demo d join public.hos_pacientes p on p.id = d.registro_id where d.tabla = 'hos_pacientes' and d.clave = c;
    if v_pac is null then
      insert into public.hos_pacientes (organizacion_id, localidad_id, expediente, nombres, apellidos, dpi, nit, fecha_nacimiento, genero, telefono, correo, direccion, tipo_sangre, alergias, contacto_emergencia, telefono_emergencia, aseguradora_id, poliza_seguro)
      values (v_org, v_loc, 0, e->>'nombres', e->>'apellidos', 'DEMO-' || c, 'CF', (e->>'nac')::date, e->>'gen', '0000-31' || right(c, 1) || '0', 'paciente.' || lower(c) || '@ejemplo.test', e->>'dir', e->>'sangre', e->>'alergias',
        e->>'resp', '0000-32' || right(c, 1) || '0', (select id from public.hos_aseguradoras where localidad_id = v_loc and activo order by codigo offset right(c, 1)::integer - 1 limit 1), 'POL-' || c) returning id into v_pac;
      insert into public.salud_demo (tabla, clave, registro_id, parte) values ('hos_pacientes', c, v_pac, 'CATALOGO')
      on conflict (tabla, clave) do update set registro_id = excluded.registro_id, parte = excluded.parte;
    end if;
    insert into public.hos_admisiones (organizacion_id, localidad_id, numero, paciente_id, tipo, fecha_ingreso, medico_id, cama_id, aseguradora_id, poliza_seguro, diagnostico_ingreso, procedencia, motivo_ingreso, medio_llegada,
      trasladado_por, causa_externa, caso_medico_legal, responsable_nombre, responsable_dpi, responsable_nit, responsable_parentesco, responsable_telefono, responsable_direccion)
    select v_org, v_loc, 0, p.id, 'EMERGENCIA', date_trunc('minute', now()) - (e->>'min')::integer * interval '1 minute', v_med, pg_temp.em_cama(v_loc, v_org), p.aseguradora_id, p.poliza_seguro, e->>'dx', 'EMERGENCIA', e->>'motivo', e->>'medio',
      e->>'por', e->>'causa', (e->>'legal')::boolean, e->>'resp', 'DEMO-R-' || c, 'CF', e->>'par', p.telefono_emergencia, p.direccion
    from public.hos_pacientes p where p.id = v_pac returning id into v_adm;
    insert into public.salud_demo (tabla, clave, registro_id, parte) values ('hos_admisiones', c, v_adm, 'HOSPITAL')
    on conflict (tabla, clave) do update set registro_id = excluded.registro_id, parte = excluded.parte;
    insert into public.hos_triaje (organizacion_id, localidad_id, numero, paciente_id, admision_id, llegada, prioridad, motivo, presion, frecuencia_cardiaca, temperatura, saturacion, glasgow, dolor, medico_id, atencion, diagnostico, destino, salida)
    select v_org, v_loc, 0, a.paciente_id, a.id, a.fecha_ingreso, (e->>'pri')::integer, e->>'motivo', e->>'pa', (e->>'fc')::integer, (e->>'t')::numeric, (e->>'sat')::integer, (e->>'gl')::integer, (e->>'dol')::integer, v_med,
      a.fecha_ingreso + (e->>'esp')::integer * interval '1 minute', e->>'dx', e->>'des', a.fecha_ingreso + ((e->>'esp')::integer + 35) * interval '1 minute'
    from public.hos_admisiones a where a.id = v_adm returning id into v_n;
    insert into public.salud_demo (tabla, clave, registro_id, parte) values ('hos_triaje', c, v_n, 'HOSPITAL')
    on conflict (tabla, clave) do update set registro_id = excluded.registro_id, parte = excluded.parte;
  end loop;

  -- 3) Completar los tres ingresos por emergencia abiertos más recientes que ya estaban: solo lo vacío.
  for r in select a.*, d.clave as demo from public.hos_admisiones a
             left join public.salud_demo d on d.tabla = 'hos_pacientes' and d.registro_id = a.paciente_id
            where a.localidad_id = v_loc and a.tipo = 'EMERGENCIA' and a.estado = 'ABIERTA' and coalesce(d.clave, '') not like 'EM%' order by a.fecha_ingreso desc limit 3 loop
    e := coalesce(fijos->r.demo, '{}'::jsonb);
    update public.hos_pacientes p set dpi = coalesce(nullif(p.dpi, ''), 'DEMO-' || lpad(p.expediente::text, 4, '0')), nit = coalesce(nullif(p.nit, ''), 'CF'), fecha_nacimiento = coalesce(p.fecha_nacimiento, date '1988-05-12'), genero = coalesce(p.genero, 'M'),
      telefono = coalesce(nullif(p.telefono, ''), '0000-' || lpad((4000 + p.expediente % 1000)::text, 4, '0')), correo = coalesce(nullif(p.correo, ''), 'paciente' || p.expediente || '@ejemplo.test'), direccion = coalesce(nullif(p.direccion, ''), 'CIUDAD DE GUATEMALA'),
      tipo_sangre = coalesce(nullif(p.tipo_sangre, ''), 'O+'), alergias = coalesce(nullif(p.alergias, ''), e->>'alergias', 'NINGUNA CONOCIDA'),
      contacto_emergencia = coalesce(nullif(p.contacto_emergencia, ''), 'FAMILIAR DE ' || p.nombres), telefono_emergencia = coalesce(nullif(p.telefono_emergencia, ''), '0000-' || lpad((5000 + p.expediente % 1000)::text, 4, '0')),
      poliza_seguro = coalesce(nullif(p.poliza_seguro, ''), 'POL-' || lpad(p.expediente::text, 5, '0')), aseguradora_id = coalesce(p.aseguradora_id, v_seg)
    where p.id = r.paciente_id;
    -- Triaje del ingreso: se crea si falta y se llenan los espacios vacíos.
    if not exists (select 1 from public.hos_triaje where admision_id = r.id) then
      insert into public.hos_triaje (organizacion_id, localidad_id, numero, paciente_id, admision_id, llegada, prioridad, motivo)
      values (v_org, v_loc, 0, r.paciente_id, r.id, r.fecha_ingreso, 3, coalesce(r.motivo_ingreso, r.diagnostico_ingreso, 'INGRESO POR EMERGENCIA')) returning id into v_n;
      insert into public.salud_demo (tabla, clave, registro_id, parte) values ('hos_triaje', 'ADM' || r.id, v_n, 'HOSPITAL')
      on conflict (tabla, clave) do update set registro_id = excluded.registro_id, parte = excluded.parte;
    end if;
    update public.hos_triaje x set presion = coalesce(nullif(x.presion, ''), '122/80'), frecuencia_cardiaca = coalesce(x.frecuencia_cardiaca, 88), temperatura = coalesce(x.temperatura, 36.8), saturacion = coalesce(x.saturacion, 97),
      glasgow = coalesce(x.glasgow, 15), dolor = coalesce(x.dolor, 5), medico_id = coalesce(x.medico_id, r.medico_id, v_med), diagnostico = coalesce(nullif(x.diagnostico, ''), r.diagnostico_ingreso, upper(x.motivo)), destino = coalesce(x.destino, 'OBSERVACIÓN'),
      atencion = coalesce(x.atencion, least(x.llegada + interval '15 minutes', now())), salida = coalesce(x.salida, greatest(x.atencion, least(x.llegada + interval '50 minutes', now())))
    where x.admision_id = r.id;
    update public.hos_admisiones a set medico_id = coalesce(a.medico_id, v_med), cama_id = coalesce(a.cama_id, pg_temp.em_cama(v_loc, v_org)), diagnostico_ingreso = coalesce(nullif(a.diagnostico_ingreso, ''), x.diagnostico),
      aseguradora_id = coalesce(a.aseguradora_id, p.aseguradora_id), poliza_seguro = coalesce(nullif(a.poliza_seguro, ''), p.poliza_seguro), procedencia = coalesce(a.procedencia, 'EMERGENCIA'), motivo_ingreso = coalesce(nullif(a.motivo_ingreso, ''), upper(x.motivo)),
      medio_llegada = coalesce(a.medio_llegada, e->>'medio', 'PROPIOS MEDIOS'), trasladado_por = coalesce(nullif(a.trasladado_por, ''), e->>'por', 'VEHÍCULO PARTICULAR DE LA FAMILIA'), causa_externa = coalesce(a.causa_externa, e->>'causa', 'ENFERMEDAD'),
      -- Médico-legal solo se marca al llenar la causa por primera vez: si ya la habían escrito, se respeta.
      caso_medico_legal = case when a.causa_externa is null then a.caso_medico_legal or coalesce((e->>'legal')::boolean, false) else a.caso_medico_legal end,
      responsable_nombre = coalesce(nullif(a.responsable_nombre, ''), e->>'resp', p.contacto_emergencia), responsable_dpi = coalesce(nullif(a.responsable_dpi, ''), 'DEMO-R' || lpad(p.expediente::text, 4, '0')), responsable_nit = coalesce(nullif(a.responsable_nit, ''), 'CF'),
      responsable_parentesco = coalesce(a.responsable_parentesco, e->>'par', 'OTRO'), responsable_telefono = coalesce(nullif(a.responsable_telefono, ''), p.telefono_emergencia), responsable_direccion = coalesce(nullif(a.responsable_direccion, ''), p.direccion)
    from public.hos_pacientes p, public.hos_triaje x where a.id = r.id and p.id = a.paciente_id and x.admision_id = a.id;
  end loop;
end $$;
commit;

-- Resultado: los ingresos por emergencia abiertos y cuántos campos les quedan vacíos (debe ser 0).
select a.numero as ingreso, p.nombres || ' ' || p.apellidos as paciente, k.codigo as cama, t.prioridad, t.destino, a.medio_llegada, a.causa_externa, a.responsable_nombre,
  num_nulls(a.medico_id, a.cama_id, a.aseguradora_id, a.poliza_seguro, a.diagnostico_ingreso, a.procedencia, a.motivo_ingreso, a.medio_llegada, a.trasladado_por, a.causa_externa, a.responsable_nombre, a.responsable_dpi, a.responsable_nit,
    a.responsable_parentesco, a.responsable_telefono, a.responsable_direccion, p.dpi, p.nit, p.fecha_nacimiento, p.genero, p.telefono, p.correo, p.direccion, p.tipo_sangre, p.alergias, p.contacto_emergencia, p.telefono_emergencia, p.aseguradora_id, p.poliza_seguro,
    t.presion, t.frecuencia_cardiaca, t.temperatura, t.saturacion, t.glasgow, t.dolor, t.medico_id, t.atencion, t.diagnostico, t.destino, t.salida) as campos_vacios
from public.hos_admisiones a join public.localidades l on l.id = a.localidad_id and trim(l.codigo::text) = '1-01' join public.hos_pacientes p on p.id = a.paciente_id left join public.hos_camas k on k.id = a.cama_id left join public.hos_triaje t on t.admision_id = a.id
where a.tipo = 'EMERGENCIA' and a.estado = 'ABIERTA' order by a.numero;
