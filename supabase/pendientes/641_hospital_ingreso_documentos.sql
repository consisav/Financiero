-- 641 · Hospital: ingreso por emergencia o normal y documentos del ingreso para firma.
-- Se puede ejecutar varias veces: agrega lo que falte y no borra ni cambia los ingresos ya registrados.

-- ---------- Datos del ingreso en la admisión ----------
alter table public.hos_admisiones
  add column if not exists procedencia text,
  add column if not exists motivo_ingreso text,
  add column if not exists medio_llegada text,
  add column if not exists trasladado_por text,
  add column if not exists causa_externa text,
  add column if not exists caso_medico_legal boolean not null default false,
  add column if not exists responsable_nombre text,
  add column if not exists responsable_dpi text,
  add column if not exists responsable_nit text,
  add column if not exists responsable_parentesco text,
  add column if not exists responsable_telefono text,
  add column if not exists responsable_direccion text;

-- ---------- Documentos del ingreso ----------
create table if not exists public.hos_documentos (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones(id),
  localidad_id bigint not null references public.localidades(id),
  numero integer not null default 0,
  admision_id bigint not null references public.hos_admisiones(id),
  paciente_id bigint not null references public.hos_pacientes(id),
  tipo text not null,
  fecha date not null default (now() at time zone 'America/Guatemala')::date,
  datos jsonb not null default '{}'::jsonb,
  estado text not null default 'EMITIDO',
  firmado_en timestamptz,
  usuario text,
  creado_por uuid,
  creado_por_nombre text,
  creado_en timestamptz,
  modificado_por uuid,
  modificado_por_nombre text,
  modificado_en timestamptz,
  unique (localidad_id, numero)
);
alter table public.hos_documentos drop constraint if exists hos_documentos_tipo_check;
alter table public.hos_documentos add constraint hos_documentos_tipo_check check (tipo in ('HOJA_INGRESO', 'CONSENTIMIENTO_GENERAL', 'CONSENTIMIENTO_ESPECIFICO', 'DECLINACION', 'DATOS_CONFIDENCIALIDAD', 'CONTRATO_SERVICIOS', 'PAGARE', 'GARANTIA_PAGO', 'SEGURO_MEDICO', 'INVENTARIO'));
alter table public.hos_documentos drop constraint if exists hos_documentos_estado_check;
alter table public.hos_documentos add constraint hos_documentos_estado_check check (estado in ('EMITIDO', 'FIRMADO', 'ANULADO'));
create index if not exists hos_documentos_admision_idx on public.hos_documentos (admision_id);
-- Un solo documento vigente por ingreso; consentimientos específicos, declinaciones e inventarios pueden ser varios.
create unique index if not exists hos_documentos_unico_idx on public.hos_documentos (admision_id, tipo)
  where estado <> 'ANULADO' and tipo not in ('CONSENTIMIENTO_ESPECIFICO', 'DECLINACION', 'INVENTARIO');

create or replace function public.hos_documento_proteger() returns trigger language plpgsql security definer set search_path to '' as $$
declare a record;
begin
  if tg_op = 'DELETE' then
    if old.estado <> 'EMITIDO' then raise exception 'El documento % ya está %: no se borra.', old.numero, lower(old.estado); end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    select localidad_id, organizacion_id, paciente_id, estado into a from public.hos_admisiones where id = new.admision_id;
    if a.localidad_id is distinct from new.localidad_id then raise exception 'El ingreso no es de esta empresa.'; end if;
    if a.estado = 'ANULADA' then raise exception 'El ingreso está anulado.'; end if;
    new.organizacion_id := a.organizacion_id;
    new.paciente_id := a.paciente_id;
  else
    if old.estado = 'ANULADO' then raise exception 'El documento % está anulado: ya no se modifica.', old.numero; end if;
    if old.estado = 'FIRMADO' and (new.estado = 'EMITIDO' or new.datos is distinct from old.datos or new.fecha is distinct from old.fecha or new.firmado_en is distinct from old.firmado_en) then
      raise exception 'El documento % ya está firmado: solo se puede anular.', old.numero;
    end if;
    new.admision_id := old.admision_id; new.paciente_id := old.paciente_id; new.localidad_id := old.localidad_id;
    new.organizacion_id := old.organizacion_id; new.tipo := old.tipo; new.numero := old.numero; new.usuario := old.usuario;
  end if;
  if new.estado = 'FIRMADO' and new.firmado_en is null then new.firmado_en := now(); end if;
  return new;
end $$;
drop trigger if exists hos_documentos_auditar on public.hos_documentos;
create trigger hos_documentos_auditar before insert or update on public.hos_documentos for each row execute function public.auditar();
drop trigger if exists hos_documentos_numerar on public.hos_documentos;
create trigger hos_documentos_numerar before insert on public.hos_documentos for each row execute function public.med_numerar();
drop trigger if exists hos_documentos_proteger on public.hos_documentos;
create trigger hos_documentos_proteger before insert or update or delete on public.hos_documentos for each row execute function public.hos_documento_proteger();

alter table public.hos_documentos enable row level security;
drop policy if exists "hos_documentos: leer" on public.hos_documentos;
create policy "hos_documentos: leer" on public.hos_documentos for select to authenticated using (public.usuario_activo());
drop policy if exists "hos_documentos: crear" on public.hos_documentos;
create policy "hos_documentos: crear" on public.hos_documentos for insert to authenticated with check (public.puede_editar_catalogos());
drop policy if exists "hos_documentos: modificar" on public.hos_documentos;
create policy "hos_documentos: modificar" on public.hos_documentos for update to authenticated using (public.puede_editar_catalogos()) with check (public.puede_editar_catalogos());
drop policy if exists "hos_documentos: quitar" on public.hos_documentos;
create policy "hos_documentos: quitar" on public.hos_documentos for delete to authenticated using (public.puede_editar_catalogos());
revoke all on public.hos_documentos from anon, authenticated;
grant select, insert, update, delete on public.hos_documentos to authenticated;

-- ---------- Registrar el ingreso completo en un solo paso ----------
-- Paciente nuevo, admisión y triaje (emergencia) se guardan juntos: si algo falla no queda nada a medias.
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
    responsable_nombre, responsable_dpi, responsable_nit, responsable_parentesco, responsable_telefono, responsable_direccion)
  select v_org, v_loc, 0, v_pac, v_tipo, v_ingreso, nullif(p->>'medico_id', '')::bigint, nullif(p->>'cama_id', '')::bigint,
    case when v_particular then null else coalesce(nullif(p->>'aseguradora_id', '')::bigint, c.aseguradora_id) end,
    case when v_particular then null else coalesce(nullif(upper(trim(p->>'poliza')), ''), c.poliza_seguro) end,
    nullif(upper(trim(p->>'diagnostico')), ''), nullif(p->>'procedencia', ''), nullif(upper(trim(p->>'motivo')), ''), nullif(p->>'medio_llegada', ''),
    nullif(upper(trim(p->>'trasladado_por')), ''), nullif(p->>'causa_externa', ''), coalesce((p->>'caso_medico_legal')::boolean, false),
    nullif(upper(trim(p->>'responsable_nombre')), ''), nullif(trim(p->>'responsable_dpi'), ''), nullif(trim(p->>'responsable_nit'), ''),
    nullif(upper(trim(p->>'responsable_parentesco')), ''), nullif(trim(p->>'responsable_telefono'), ''), nullif(upper(trim(p->>'responsable_direccion')), '')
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
  return jsonb_build_object('admision_id', v_adm, 'numero', v_num, 'paciente_id', v_pac, 'triaje_id', v_tri);
end $$;
revoke all on function public.hos_registrar_ingreso(jsonb) from public, anon;
grant execute on function public.hos_registrar_ingreso(jsonb) to authenticated;
revoke all on function public.hos_documento_proteger() from public, anon, authenticated;

-- ---------- Menú ----------
do $$
declare v_mod bigint; v_orden integer;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'HOS' limit 1;
  if v_mod is null then return; end if;
  update public.opciones_sistema set nombre = 'Ingreso de pacientes' where modulo_id = v_mod and clave = 'hos-admision' and nombre <> 'Ingreso de pacientes';
  if not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = 'hos-documentos') then
    select coalesce(max(orden), 0) + 1 into v_orden from public.opciones_sistema;
    insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, 'registros', 'Atención', 'hos-documentos', 'Documentos de ingreso', v_orden);
  end if;
end $$;
notify pgrst, 'reload schema';
select 'Listo: ingreso por emergencia o normal y documentos del ingreso' as resultado;
