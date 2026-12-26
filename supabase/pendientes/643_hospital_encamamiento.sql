-- 643 · Hospital: catálogo de tipos de habitación, «Necesita encamamiento» en el ingreso y registro de encamamiento del paciente.
-- Necesita el script 641. Se puede ejecutar varias veces: agrega lo que falte y no cambia lo que ya hayas corregido en el catálogo.
begin;
set lock_timeout = '20s';

do $$ begin
  if to_regclass('public.hos_documentos') is null then raise exception 'Ejecuta primero el script 641 (ingreso y documentos).'; end if;
end $$;

-- ---------- Catálogo: tipos de habitación ----------
create table if not exists public.hos_tipos_habitacion (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones(id),
  localidad_id bigint not null references public.localidades(id),
  codigo integer not null,
  nombre text not null,
  camas integer not null default 1 check (camas between 1 and 50),
  privacidad text not null default 'INDIVIDUAL' check (privacidad in ('INDIVIDUAL', 'COMPARTIDA', 'MÚLTIPLE')),
  nivel_cuidado text not null default 'ENCAMAMIENTO GENERAL' check (nivel_cuidado in ('ENCAMAMIENTO GENERAL', 'CUIDADOS INTERMEDIOS', 'CUIDADOS INTENSIVOS', 'MATERNIDAD', 'PEDIATRÍA', 'AISLAMIENTO')),
  bano_privado boolean not null default true,
  acompanante boolean not null default true,
  tarifa_referencia numeric(14,2) not null default 0 check (tarifa_referencia >= 0),
  descripcion text,
  incluye text,
  activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, codigo)
);
alter table public.hos_camas add column if not exists tipo_habitacion_id bigint references public.hos_tipos_habitacion(id);
alter table public.hos_admisiones add column if not exists requiere_encamamiento boolean;
comment on column public.hos_admisiones.requiere_encamamiento is 'Null: no se ha indicado. True: debe llenarse su registro en hos_encamamientos.';

-- Los cinco tipos básicos, solo si la empresa todavía no tiene ninguno. Las tarifas de referencia son un punto de partida: cada hospital pone las suyas.
create or replace function public.hos_asegurar_tipos_habitacion(p_localidad bigint) returns void language plpgsql security definer set search_path to '' as $$
begin
  -- Sin usuario (SQL Editor) se permite; desde la aplicación se exige el permiso de catálogos.
  if (select auth.uid()) is not null and not coalesce(public.puede_editar_catalogos(), false) then return; end if;
  if exists (select 1 from public.hos_tipos_habitacion where localidad_id = p_localidad) then return; end if;
  insert into public.hos_tipos_habitacion (organizacion_id, localidad_id, codigo, nombre, camas, privacidad, nivel_cuidado, bano_privado, acompanante, tarifa_referencia, descripcion, incluye)
  select l.organizacion_id, l.id, x.* from public.localidades l, (values
    (1, 'HABITACIÓN PRIVADA', 1, 'INDIVIDUAL', 'ENCAMAMIENTO GENERAL', true, true, 850.00, 'UNA CAMA, MAYOR DESCANSO, CONTROL DE VISITAS Y MENOR EXPOSICIÓN CRUZADA', 'CAMA ARTICULADA, OXÍGENO Y VACÍO, TIMBRE DE ENFERMERÍA, MESA AUXILIAR, SOFÁ CAMA Y BAÑO PRIVADO'),
    (2, 'HABITACIÓN SEMIPRIVADA', 2, 'COMPARTIDA', 'ENCAMAMIENTO GENERAL', false, true, 600.00, 'DOS PACIENTES EN LA MISMA HABITACIÓN, SEPARADOS POR CORTINA O BIOMBO', 'CAMA ARTICULADA, OXÍGENO Y VACÍO, TIMBRE DE ENFERMERÍA, MESA AUXILIAR, SILLA Y BAÑO COMPARTIDO'),
    (3, 'SALA MÚLTIPLE (3 A 4 CAMAS)', 4, 'MÚLTIPLE', 'ENCAMAMIENTO GENERAL', false, false, 400.00, 'SALA GENERAL PARA PACIENTES ESTABLES, CON MENOR PRIVACIDAD', 'CAMA CON BARANDALES, OXÍGENO Y VACÍO, TIMBRE DE ENFERMERÍA, MESA AUXILIAR Y BAÑO DE SALA'),
    (4, 'SUITE, JUNIOR SUITE O SMARTROOM', 1, 'INDIVIDUAL', 'ENCAMAMIENTO GENERAL', true, true, 1500.00, 'HABITACIÓN PRIVADA AMPLIADA CON SALA DE ESTAR Y ÁREA PARA LA FAMILIA', 'CAMA ELÉCTRICA, OXÍGENO Y VACÍO, TIMBRE, SALA DE ESTAR, ÁREA DE TRABAJO, CONTROLES INTELIGENTES Y BAÑO PRIVADO'),
    (5, 'UNIDAD DE CUIDADOS ESPECIALES', 1, 'INDIVIDUAL', 'CUIDADOS INTENSIVOS', false, false, 3200.00, 'INTERMEDIOS, INTENSIVOS, MATERNIDAD, PEDIATRÍA O AISLAMIENTO; EL NIVEL SE INDICA EN CADA INGRESO', 'CAMA ELÉCTRICA, MONITOR CONTINUO, BOMBAS DE INFUSIÓN, OXÍGENO Y VACÍO, SOPORTE VITAL Y PERSONAL ESPECIALIZADO')
  ) as x(codigo, nombre, camas, privacidad, nivel_cuidado, bano_privado, acompanante, tarifa_referencia, descripcion, incluye) where l.id = p_localidad
  on conflict (localidad_id, codigo) do nothing;
  -- Las camas que ya existen toman su tipo de habitación; las de observación de emergencia quedan sin tipo.
  update public.hos_camas c set tipo_habitacion_id = t.id from public.hos_tipos_habitacion t
   where c.localidad_id = p_localidad and t.localidad_id = p_localidad and c.tipo_habitacion_id is null
     and t.codigo = case c.tipo when 'PRIVADA' then 1 when 'SEMIPRIVADA' then 2 when 'GENERAL' then 3 when 'INTENSIVO' then 5 end;
end $$;
revoke all on function public.hos_asegurar_tipos_habitacion(bigint) from public, anon;
grant execute on function public.hos_asegurar_tipos_habitacion(bigint) to authenticated;

-- ---------- Registro de encamamiento: uno por ingreso ----------
-- La cama se guarda en la admisión y las alergias en la ficha del paciente, para que haya un solo dato.
create table if not exists public.hos_encamamientos (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones(id),
  localidad_id bigint not null references public.localidades(id),
  numero integer not null default 0,
  admision_id bigint not null unique references public.hos_admisiones(id) on delete cascade,
  paciente_id bigint not null references public.hos_pacientes(id) on delete cascade,
  fecha timestamptz not null default now(),
  tipo_habitacion_id bigint not null references public.hos_tipos_habitacion(id),
  nivel_cuidado text not null check (nivel_cuidado in ('ENCAMAMIENTO GENERAL', 'CUIDADOS INTERMEDIOS', 'CUIDADOS INTENSIVOS', 'MATERNIDAD', 'PEDIATRÍA', 'AISLAMIENTO')),
  servicio text,
  medico_id bigint references public.hos_medicos(id),
  enfermero text,
  dias_estimados integer check (dias_estimados between 0 and 999),
  condicion text, conciencia text, movilidad text,
  presion text,
  frecuencia_cardiaca integer check (frecuencia_cardiaca between 0 and 300),
  frecuencia_respiratoria integer check (frecuencia_respiratoria between 0 and 100),
  temperatura numeric(4,1) check (temperatura between 20 and 45),
  saturacion integer check (saturacion between 0 and 100),
  glucosa integer check (glucosa between 0 and 2000),
  peso_kg numeric(6,2) check (peso_kg between 0 and 500),
  talla_cm numeric(5,1) check (talla_cm between 0 and 260),
  dolor integer check (dolor between 0 and 10),
  diagnostico text, motivo text, antecedentes text, medicamentos text,
  dieta text, oxigeno text, acceso_venoso text, aislamiento text, riesgo_caidas text, riesgo_ulceras text, indicaciones text, estudios text,
  acompanante text, acompanante_parentesco text, acompanante_telefono text, visitas text, observaciones text,
  usuario text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, numero)
);
create index if not exists hos_encamamientos_paciente_idx on public.hos_encamamientos (paciente_id);

create or replace function public.hos_encamamiento_validar() returns trigger language plpgsql security definer set search_path to '' as $$
declare a record;
begin
  select localidad_id, organizacion_id, paciente_id, estado, fecha_ingreso, numero into a from public.hos_admisiones where id = new.admision_id;
  if a.localidad_id is distinct from new.localidad_id then raise exception 'El ingreso no es de esta empresa.'; end if;
  if a.estado <> 'ABIERTA' then raise exception 'El ingreso % está %: su encamamiento ya no se modifica.', a.numero, lower(a.estado); end if;
  if not exists (select 1 from public.hos_tipos_habitacion where id = new.tipo_habitacion_id and localidad_id = new.localidad_id) then raise exception 'El tipo de habitación no es de esta empresa.'; end if;
  if new.medico_id is not null and not exists (select 1 from public.hos_medicos where id = new.medico_id and localidad_id = new.localidad_id) then raise exception 'El médico no es de esta empresa.'; end if;
  if new.fecha > now() + interval '10 minutes' then raise exception 'La fecha del encamamiento no puede ser futura.'; end if;
  if new.fecha < date_trunc('minute', a.fecha_ingreso) then raise exception 'El encamamiento no puede ser anterior al ingreso.'; end if;
  if tg_op = 'UPDATE' then new.admision_id := old.admision_id; new.numero := old.numero; new.usuario := old.usuario; end if;
  new.organizacion_id := a.organizacion_id; new.paciente_id := a.paciente_id;
  return new;
end $$;
revoke all on function public.hos_encamamiento_validar() from public, anon, authenticated;
drop trigger if exists hos_encamamientos_auditar on public.hos_encamamientos;
create trigger hos_encamamientos_auditar before insert or update on public.hos_encamamientos for each row execute function public.auditar();
drop trigger if exists hos_encamamientos_numerar on public.hos_encamamientos;
create trigger hos_encamamientos_numerar before insert on public.hos_encamamientos for each row execute function public.med_numerar();
drop trigger if exists hos_encamamientos_validar on public.hos_encamamientos;
create trigger hos_encamamientos_validar before insert or update on public.hos_encamamientos for each row execute function public.hos_encamamiento_validar();
drop trigger if exists hos_tipos_habitacion_auditar on public.hos_tipos_habitacion;
create trigger hos_tipos_habitacion_auditar before insert or update on public.hos_tipos_habitacion for each row execute function public.auditar();

do $$ declare t text; begin
  foreach t in array array['hos_tipos_habitacion', 'hos_encamamientos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || ': leer', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.usuario_activo())', t || ': leer', t);
    execute format('drop policy if exists %I on public.%I', t || ': crear', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.puede_editar_catalogos())', t || ': crear', t);
    execute format('drop policy if exists %I on public.%I', t || ': modificar', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.puede_editar_catalogos()) with check (public.puede_editar_catalogos())', t || ': modificar', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
  end loop;
end $$;
drop policy if exists "hos_tipos_habitacion: quitar" on public.hos_tipos_habitacion;
create policy "hos_tipos_habitacion: quitar" on public.hos_tipos_habitacion for delete to authenticated using (public.puede_editar_catalogos());
grant delete on public.hos_tipos_habitacion to authenticated;

-- Guarda el encamamiento y su cama en un solo paso: si la cama ya no está libre no queda nada a medias.
create or replace function public.hos_guardar_encamamiento(p jsonb) returns jsonb language plpgsql security invoker set search_path to '' as $$
declare
  a record; k record; r public.hos_encamamientos; e record;
  v_cama bigint := nullif(p->>'cama_id', '')::bigint;
  v jsonb := (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from jsonb_each(p) where value not in ('""'::jsonb, 'null'::jsonb));
begin
  if not coalesce(public.puede_editar_catalogos(), false) then raise exception 'No tienes permiso para registrar encamamientos.'; end if;
  select * into a from public.hos_admisiones where id = nullif(p->>'admision_id', '')::bigint for update;
  if a.id is null then raise exception 'Elige el ingreso del paciente.'; end if;
  if a.estado <> 'ABIERTA' then raise exception 'El ingreso % está %: su encamamiento ya no se modifica.', a.numero, lower(a.estado); end if;
  if not v ? 'tipo_habitacion_id' then raise exception 'Elige el tipo de habitación.'; end if;
  if not v ? 'nivel_cuidado' then raise exception 'Elige el nivel de cuidado.'; end if;
  r := jsonb_populate_record(null::public.hos_encamamientos, v);
  if v_cama is not null and v_cama is distinct from a.cama_id then
    select * into k from public.hos_camas where id = v_cama for update;
    if k.localidad_id is distinct from a.localidad_id then raise exception 'La cama no es de esta empresa.'; end if;
    if k.estado <> 'DISPONIBLE' or not k.activo then raise exception 'La cama % ya no está disponible.', k.codigo; end if;
    if k.tipo_habitacion_id is distinct from r.tipo_habitacion_id then raise exception 'La cama % no es del tipo de habitación elegido.', k.codigo; end if;
  end if;
  if v_cama = a.cama_id and exists (select 1 from public.hos_camas where id = v_cama and tipo_habitacion_id <> r.tipo_habitacion_id) then raise exception 'La cama actual es de otro tipo de habitación: elige una cama del tipo indicado.'; end if;
  update public.hos_admisiones set requiere_encamamiento = true, cama_id = coalesce(v_cama, cama_id), medico_id = coalesce(medico_id, r.medico_id), diagnostico_ingreso = coalesce(diagnostico_ingreso, r.diagnostico) where id = a.id;
  if v ? 'alergias' then update public.hos_pacientes set alergias = v->>'alergias' where id = a.paciente_id and alergias is distinct from v->>'alergias'; end if;
  insert into public.hos_encamamientos (organizacion_id, localidad_id, admision_id, paciente_id, fecha, tipo_habitacion_id, nivel_cuidado, servicio, medico_id, enfermero, dias_estimados, condicion, conciencia, movilidad, presion, frecuencia_cardiaca, frecuencia_respiratoria, temperatura, saturacion, glucosa, peso_kg, talla_cm, dolor, diagnostico, motivo, antecedentes, medicamentos, dieta, oxigeno, acceso_venoso, aislamiento, riesgo_caidas, riesgo_ulceras, indicaciones, estudios, acompanante, acompanante_parentesco, acompanante_telefono, visitas, observaciones)
  values (a.organizacion_id, a.localidad_id, a.id, a.paciente_id, coalesce(r.fecha, now()), r.tipo_habitacion_id, r.nivel_cuidado, r.servicio, r.medico_id, r.enfermero, r.dias_estimados, r.condicion, r.conciencia, r.movilidad, r.presion, r.frecuencia_cardiaca, r.frecuencia_respiratoria, r.temperatura, r.saturacion, r.glucosa, r.peso_kg, r.talla_cm, r.dolor, r.diagnostico, r.motivo, r.antecedentes, r.medicamentos, r.dieta, r.oxigeno, r.acceso_venoso, r.aislamiento, r.riesgo_caidas, r.riesgo_ulceras, r.indicaciones, r.estudios, r.acompanante, r.acompanante_parentesco, r.acompanante_telefono, r.visitas, r.observaciones)
  on conflict (admision_id) do update set fecha = excluded.fecha, tipo_habitacion_id = excluded.tipo_habitacion_id, nivel_cuidado = excluded.nivel_cuidado, servicio = excluded.servicio, medico_id = excluded.medico_id, enfermero = excluded.enfermero, dias_estimados = excluded.dias_estimados, condicion = excluded.condicion, conciencia = excluded.conciencia, movilidad = excluded.movilidad, presion = excluded.presion, frecuencia_cardiaca = excluded.frecuencia_cardiaca, frecuencia_respiratoria = excluded.frecuencia_respiratoria, temperatura = excluded.temperatura, saturacion = excluded.saturacion, glucosa = excluded.glucosa, peso_kg = excluded.peso_kg, talla_cm = excluded.talla_cm, dolor = excluded.dolor, diagnostico = excluded.diagnostico, motivo = excluded.motivo, antecedentes = excluded.antecedentes, medicamentos = excluded.medicamentos, dieta = excluded.dieta, oxigeno = excluded.oxigeno, acceso_venoso = excluded.acceso_venoso, aislamiento = excluded.aislamiento, riesgo_caidas = excluded.riesgo_caidas, riesgo_ulceras = excluded.riesgo_ulceras, indicaciones = excluded.indicaciones, estudios = excluded.estudios, acompanante = excluded.acompanante, acompanante_parentesco = excluded.acompanante_parentesco, acompanante_telefono = excluded.acompanante_telefono, visitas = excluded.visitas, observaciones = excluded.observaciones
  returning id, numero into e;
  return jsonb_build_object('id', e.id, 'numero', e.numero, 'admision_id', a.id);
end $$;
revoke all on function public.hos_guardar_encamamiento(jsonb) from public, anon;
grant execute on function public.hos_guardar_encamamiento(jsonb) to authenticated;

-- ---------- Registrar el ingreso: igual que en el 641, más «Necesita encamamiento» ----------
create or replace function public.hos_registrar_ingreso(p jsonb) returns jsonb language plpgsql security invoker set search_path to '' as $$
declare
  v_loc bigint := nullif(p->>'localidad_id', '')::bigint;
  v_org bigint;
  v_pac bigint := nullif(p->>'paciente_id', '')::bigint;
  v_tri bigint := nullif(p->>'triaje_id', '')::bigint;
  v_forma text := p->>'forma';
  v_tipo text;
  v_ingreso timestamptz := coalesce(nullif(p->>'fecha_ingreso', '')::timestamptz, now());
  v_particular boolean := coalesce(p->>'aseguradora_id', '') = 'PARTICULAR';
  v_dpi text := regexp_replace(coalesce(p->'nuevo'->>'dpi', ''), '\D', '', 'g');
  n jsonb := coalesce(p->'nuevo', '{}'::jsonb);
  t jsonb := coalesce(p->'triaje', '{}'::jsonb);
  v_adm bigint;
  v_num integer;
  x record;
begin
  if not coalesce(public.puede_editar_catalogos(), false) then raise exception 'No tienes permiso para registrar ingresos.'; end if;
  if v_forma is null or v_forma not in ('EMERGENCIA', 'NORMAL') then raise exception 'Elige el ingreso por emergencia o el ingreso normal.'; end if;
  select organizacion_id into v_org from public.localidades where id = v_loc;
  if v_org is null then raise exception 'Elige la empresa.'; end if;
  v_tipo := case when v_forma = 'EMERGENCIA' then 'EMERGENCIA' else coalesce(nullif(p->>'tipo', ''), 'HOSPITALIZACIÓN') end;
  if v_forma = 'NORMAL' and v_tipo = 'EMERGENCIA' then raise exception 'El ingreso normal no puede ser de tipo emergencia.'; end if;
  if v_ingreso > now() + interval '10 minutes' then raise exception 'La fecha de ingreso no puede ser futura.'; end if;

  if v_tri is not null then
    if v_forma <> 'EMERGENCIA' then raise exception 'El triaje solo corresponde a un ingreso por emergencia.'; end if;
    select paciente_id, admision_id, localidad_id into x from public.hos_triaje where id = v_tri for update;
    if x.localidad_id is distinct from v_loc then raise exception 'El triaje no es de esta empresa.'; end if;
    if x.admision_id is not null then raise exception 'Ese triaje ya tiene un ingreso.'; end if;
    if x.paciente_id is not null and v_pac is not null and x.paciente_id <> v_pac then raise exception 'El triaje es de otro paciente.'; end if;
    if x.paciente_id is not null and v_pac is null then raise exception 'Ese triaje ya tiene un paciente registrado: elige «Ya está registrado».'; end if;
    v_pac := coalesce(v_pac, x.paciente_id);
  end if;

  if v_pac is not null then
    if not exists (select 1 from public.hos_pacientes where id = v_pac and localidad_id = v_loc) then raise exception 'El paciente no es de esta empresa.'; end if;
  elsif coalesce((p->>'no_identificado')::boolean, false) then
    if v_forma <> 'EMERGENCIA' then raise exception 'El paciente no identificado solo se admite por emergencia.'; end if;
    insert into public.hos_pacientes (organizacion_id, localidad_id, expediente, nombres, apellidos, genero)
    values (v_org, v_loc, 0, 'NO IDENTIFICADO', to_char(v_ingreso at time zone 'America/Guatemala', 'DD/MM/YYYY HH24:MI'), nullif(n->>'genero', ''))
    returning id into v_pac;
  else
    if coalesce(trim(n->>'nombres'), '') = '' or coalesce(trim(n->>'apellidos'), '') = '' then raise exception 'Elige un paciente registrado o escribe nombres y apellidos del nuevo.'; end if;
    if v_dpi <> '' and exists (select 1 from public.hos_pacientes where localidad_id = v_loc and regexp_replace(coalesce(dpi, ''), '\D', '', 'g') = v_dpi) then
      raise exception 'Ya existe un paciente con ese DPI: búscalo en la lista.';
    end if;
    insert into public.hos_pacientes (organizacion_id, localidad_id, expediente, nombres, apellidos, dpi, fecha_nacimiento, genero, telefono, direccion)
    values (v_org, v_loc, 0, upper(trim(n->>'nombres')), upper(trim(n->>'apellidos')), nullif(trim(n->>'dpi'), ''), nullif(n->>'fecha_nacimiento', '')::date, nullif(n->>'genero', ''), nullif(trim(n->>'telefono'), ''), nullif(upper(trim(n->>'direccion')), ''))
    returning id into v_pac;
  end if;

  insert into public.hos_admisiones (organizacion_id, localidad_id, numero, paciente_id, tipo, fecha_ingreso, medico_id, cama_id, aseguradora_id, poliza_seguro, diagnostico_ingreso,
    procedencia, motivo_ingreso, medio_llegada, trasladado_por, causa_externa, caso_medico_legal,
    responsable_nombre, responsable_dpi, responsable_nit, responsable_parentesco, responsable_telefono, responsable_direccion, requiere_encamamiento)
  select v_org, v_loc, 0, v_pac, v_tipo, v_ingreso, nullif(p->>'medico_id', '')::bigint, nullif(p->>'cama_id', '')::bigint,
    case when v_particular then null else coalesce(nullif(p->>'aseguradora_id', '')::bigint, c.aseguradora_id) end,
    case when v_particular then null else coalesce(nullif(upper(trim(p->>'poliza')), ''), c.poliza_seguro) end,
    nullif(upper(trim(p->>'diagnostico')), ''), nullif(p->>'procedencia', ''), nullif(upper(trim(p->>'motivo')), ''), nullif(p->>'medio_llegada', ''),
    nullif(upper(trim(p->>'trasladado_por')), ''), nullif(p->>'causa_externa', ''), coalesce((p->>'caso_medico_legal')::boolean, false),
    nullif(upper(trim(p->>'responsable_nombre')), ''), nullif(trim(p->>'responsable_dpi'), ''), nullif(trim(p->>'responsable_nit'), ''),
    nullif(upper(trim(p->>'responsable_parentesco')), ''), nullif(trim(p->>'responsable_telefono'), ''), nullif(upper(trim(p->>'responsable_direccion')), ''), nullif(p->>'requiere_encamamiento', '')::boolean
  from public.hos_pacientes c where c.id = v_pac
  returning id, numero into v_adm, v_num;

  if v_tri is not null then
    update public.hos_triaje set admision_id = v_adm, paciente_id = v_pac, prioridad = coalesce(nullif(t->>'prioridad', '')::integer, prioridad),
      destino = coalesce(nullif(t->>'destino', ''), destino), medico_id = coalesce(medico_id, nullif(p->>'medico_id', '')::bigint),
      diagnostico = coalesce(diagnostico, nullif(upper(trim(p->>'diagnostico')), ''))
    where id = v_tri;
  elsif v_forma = 'EMERGENCIA' then
    insert into public.hos_triaje (organizacion_id, localidad_id, numero, paciente_id, admision_id, llegada, prioridad, motivo, presion, frecuencia_cardiaca, temperatura, saturacion, glasgow, dolor, medico_id, diagnostico, destino)
    values (v_org, v_loc, 0, v_pac, v_adm, v_ingreso, coalesce(nullif(t->>'prioridad', '')::integer, 3), coalesce(nullif(upper(trim(p->>'motivo')), ''), 'INGRESO POR EMERGENCIA'),
      nullif(trim(t->>'presion'), ''), nullif(t->>'frecuencia_cardiaca', '')::integer, nullif(t->>'temperatura', '')::numeric, nullif(t->>'saturacion', '')::integer,
      nullif(t->>'glasgow', '')::integer, nullif(t->>'dolor', '')::integer, nullif(p->>'medico_id', '')::bigint, nullif(upper(trim(p->>'diagnostico')), ''), nullif(t->>'destino', ''))
    returning id into v_tri;
  end if;
  return jsonb_build_object('admision_id', v_adm, 'numero', v_num, 'paciente_id', v_pac, 'triaje_id', v_tri, 'requiere_encamamiento', nullif(p->>'requiere_encamamiento', '')::boolean);
end $$;
revoke all on function public.hos_registrar_ingreso(jsonb) from public, anon;
grant execute on function public.hos_registrar_ingreso(jsonb) to authenticated;

-- ---------- Datos y menú ----------
do $$
declare v_mod bigint; v_orden integer; x record;
begin
  for x in select distinct localidad_id from public.hos_areas loop perform public.hos_asegurar_tipos_habitacion(x.localidad_id); end loop;
  -- Las hospitalizaciones abiertas necesitan encamamiento; lo demás queda sin indicar hasta que alguien lo elija.
  update public.hos_admisiones set requiere_encamamiento = true where estado = 'ABIERTA' and tipo = 'HOSPITALIZACIÓN' and requiere_encamamiento is null;
  select id into v_mod from public.modulos_sistema where siglas = 'HOS' limit 1;
  if v_mod is null then return; end if;
  for x in select * from (values ('catalogos', 'Instalaciones y tarifas', 'hos-tipos-habitacion', 'Tipos de habitación'), ('registros', 'Atención', 'hos-encamamiento', 'Encamamiento')) as o(grupo, subgrupo, clave, nombre) loop
    if not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = x.clave) then
      select coalesce(max(orden), 0) + 1 into v_orden from public.opciones_sistema;
      insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, x.grupo, x.subgrupo, x.clave, x.nombre, v_orden);
    end if;
  end loop;
end $$;
commit;
notify pgrst, 'reload schema';
select 'Listo: tipos de habitación, necesita encamamiento y registro de encamamiento' as resultado;
