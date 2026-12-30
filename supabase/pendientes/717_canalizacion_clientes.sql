-- =============================================================================
-- 717 · Canalización Clientes (CRM)
--   Sistema con página propia (web/canalizacion.html) sobre la misma base del
--   Financiero: usa sus usuarios, empresas, clientes, productos, cotizaciones y
--   facturas. Tablas nuevas con prefijo can_.
--   Prospectos y negociaciones por etapas, contactos y compañías, actividades,
--   cobros con enlace, secuencias, reglas y disparadores, conversaciones,
--   formularios de captación y campañas.
--   Permisos: módulo «canalizacion» de rol_modulos (nace igual que «facturacion»).
-- Se puede repetir: no borra datos. Correr completo o parte por parte, en orden.
-- =============================================================================

-- ===== Parte 1 · Permisos =====
insert into public.rol_modulos (rol_id, modulo, puede_ver, puede_editar)
  select rol_id, 'canalizacion', puede_ver, puede_editar from public.rol_modulos where modulo = 'facturacion' on conflict do nothing;

-- Organizaciones en las que el usuario ve (o edita) la canalización. Editar no exige ser administrador: basta el permiso del rol.
create or replace function public.can_orgs(p_editar boolean default false) returns bigint[]
language sql stable security definer set search_path to '' as $$
  select case when public.es_superadmin_global() then (select coalesce(array_agg(id), '{}') from public.organizaciones)
    when exists (select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id where p.id = (select auth.uid()) and p.activo and r.modulo = 'canalizacion' and r.puede_ver and (r.puede_editar or not p_editar))
      then public.mis_organizaciones() else '{}'::bigint[] end;
$$;
revoke all on function public.can_orgs(boolean) from public, anon;
grant execute on function public.can_orgs(boolean) to authenticated;

-- Se habilita donde ya está Facturación en «Acceso Sistemas». Solo la primera vez: después manda lo que se configure ahí.
do $$ begin
  if not exists (select 1 from public.acceso_sistemas where 'canalizacion' = any (modulos)) then
    update public.acceso_sistemas set modulos = array_append(modulos, 'canalizacion') where 'facturacion' = any (modulos);
  end if;
end $$;

-- Empresas de esas organizaciones que tienen habilitado el sistema.
create or replace function public.can_empresas() returns bigint[]
language sql stable security definer set search_path to '' as $$
  select coalesce(array_agg(l.id), '{}') from public.localidades l, lateral (select public.modulos_permitidos(l.id) m) x where l.activo and l.organizacion_id = any (public.can_orgs(false)) and (x.m is null or 'canalizacion' = any (x.m));
$$;
revoke all on function public.can_empresas() from public, anon;
grant execute on function public.can_empresas() to authenticated;

-- ===== Parte 2 · Tablas =====
create table if not exists public.can_companias (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  nombre text not null check (btrim(nombre) <> ''), nit text, giro text, telefono text, correo text, sitio text, direccion text, notas text,
  cliente_id bigint references public.clientes(id), activo boolean not null default true
);
create table if not exists public.can_contactos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  compania_id bigint references public.can_companias(id), nombre text not null check (btrim(nombre) <> ''), puesto text, telefono text, correo text, origen text, notas text,
  acepta_marketing boolean not null default false, cliente_id bigint references public.clientes(id), activo boolean not null default true
);
create table if not exists public.can_etapas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  tipo text not null check (tipo in ('PROSPECTO', 'NEGOCIO')), nombre text not null check (btrim(nombre) <> ''), color text not null default 'azul', orden integer not null default 0,
  probabilidad integer not null default 0 check (probabilidad between 0 and 100), cierre text not null default 'ABIERTA' check (cierre in ('ABIERTA', 'GANADA', 'PERDIDA')), activo boolean not null default true
);
create table if not exists public.can_tratos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  numero integer not null, tipo text not null check (tipo in ('PROSPECTO', 'NEGOCIO')), titulo text not null check (btrim(titulo) <> ''), etapa_id bigint not null references public.can_etapas(id),
  estado text not null default 'ABIERTO' check (estado in ('ABIERTO', 'GANADO', 'PERDIDO')), compania_id bigint references public.can_companias(id), contacto_id bigint references public.can_contactos(id),
  cliente_id bigint references public.clientes(id), valor numeric(16,2) not null default 0 check (valor >= 0), origen text, prioridad text not null default 'MEDIA' check (prioridad in ('ALTA', 'MEDIA', 'BAJA')),
  responsable_id uuid references public.perfiles(id), cierre_previsto date, motivo_perdida text, notas text, prospecto_id bigint references public.can_tratos(id),
  etapa_desde timestamptz not null default now(), cerrado_en timestamptz, unique (localidad_id, tipo, numero)
);
create table if not exists public.can_actividades (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  trato_id bigint references public.can_tratos(id) on delete cascade, contacto_id bigint references public.can_contactos(id), tipo text not null default 'TAREA' check (tipo in ('LLAMADA', 'REUNIÓN', 'TAREA', 'CORREO', 'WHATSAPP')),
  asunto text not null check (btrim(asunto) <> ''), detalle text, vence timestamptz, hecha_en timestamptz, resultado text, responsable_id uuid references public.perfiles(id), automatica boolean not null default false
);
create table if not exists public.can_historial (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  trato_id bigint not null references public.can_tratos(id) on delete cascade, evento text not null, detalle text, etapa_id bigint references public.can_etapas(id), usuario text, fecha timestamptz not null default now()
);
create table if not exists public.can_documentos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  trato_id bigint not null references public.can_tratos(id) on delete cascade, cotizacion_id bigint references public.cotizaciones_venta(id) on delete cascade, factura_id bigint references public.facturas_venta(id) on delete cascade,
  check (num_nonnulls(cotizacion_id, factura_id) = 1), unique (cotizacion_id), unique (factura_id)
);
create table if not exists public.can_cobros (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  numero integer not null, trato_id bigint references public.can_tratos(id), contacto_id bigint references public.can_contactos(id), concepto text not null check (btrim(concepto) <> ''), monto numeric(16,2) not null check (monto > 0),
  enlace text check (enlace is null or enlace ~* '^https://'), vence date, estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'ENVIADO', 'PAGADO', 'ANULADO')), pagado_en date, medio text, referencia text, unique (localidad_id, numero)
);
create table if not exists public.can_secuencias (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  nombre text not null check (btrim(nombre) <> ''), descripcion text, pasos jsonb not null default '[]', activo boolean not null default true
);
create table if not exists public.can_reglas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  nombre text not null check (btrim(nombre) <> ''), disparador text not null check (disparador in ('CREA', 'ETAPA', 'SIN_ACTIVIDAD', 'VENCIDA')), tipo text check (tipo in ('PROSPECTO', 'NEGOCIO')), etapa_id bigint references public.can_etapas(id),
  dias integer not null default 0 check (dias between 0 and 365), accion text not null check (accion in ('ACTIVIDAD', 'ETAPA', 'RESPONSABLE', 'PRIORIDAD', 'SECUENCIA')), datos jsonb not null default '{}', activo boolean not null default true
);
create table if not exists public.can_ejecuciones (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  regla_id bigint not null references public.can_reglas(id) on delete cascade, trato_id bigint not null references public.can_tratos(id) on delete cascade, ok boolean not null, detalle text, fecha timestamptz not null default now()
);
create table if not exists public.can_plantillas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  nombre text not null check (btrim(nombre) <> ''), canal text not null default 'WHATSAPP' check (canal in ('WHATSAPP', 'CORREO')), asunto text, texto text not null check (btrim(texto) <> ''), activo boolean not null default true
);
create table if not exists public.can_campanas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  nombre text not null check (btrim(nombre) <> ''), canal text not null default 'WHATSAPP' check (canal in ('WHATSAPP', 'CORREO')), segmento text not null default 'TODOS' check (segmento in ('TODOS', 'PROSPECTOS', 'GANADOS', 'PERDIDOS')), origen text,
  asunto text, texto text not null check (btrim(texto) <> ''), costo numeric(14,2) not null default 0 check (costo >= 0), estado text not null default 'BORRADOR' check (estado in ('BORRADOR', 'EN CURSO', 'TERMINADA'))
);
create table if not exists public.can_envios (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  campana_id bigint not null references public.can_campanas(id) on delete cascade, contacto_id bigint not null references public.can_contactos(id), estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'ENVIADO', 'OMITIDO')), enviado_en timestamptz, unique (campana_id, contacto_id)
);
create table if not exists public.can_formularios (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  token uuid not null default gen_random_uuid() unique, nombre text not null check (btrim(nombre) <> ''), titulo text, texto text, responsable_id uuid references public.perfiles(id), activo boolean not null default false
);
create table if not exists public.can_conversaciones (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  contacto_id bigint not null references public.can_contactos(id), trato_id bigint references public.can_tratos(id) on delete set null, canal text not null check (canal in ('WHATSAPP', 'CORREO', 'LLAMADA', 'FORMULARIO', 'NOTA')),
  direccion text not null default 'SALIENTE' check (direccion in ('ENTRANTE', 'SALIENTE')), texto text not null check (btrim(texto) <> ''), atendida boolean not null default true
);

-- Auditoría, índices y seguridad de todas (los índices por empresa y por relación, como en el 708).
do $$
declare t text; c record;
begin
  foreach t in array array['companias', 'contactos', 'etapas', 'tratos', 'actividades', 'historial', 'documentos', 'cobros', 'secuencias', 'reglas', 'ejecuciones', 'plantillas', 'campanas', 'envios', 'formularios', 'conversaciones'] loop
    t := 'can_' || t;
    if t not in ('can_historial', 'can_ejecuciones') then
      execute format('alter table public.%I add column if not exists creado_por uuid, add column if not exists creado_por_nombre text, add column if not exists creado_en timestamptz not null default now(), add column if not exists modificado_por uuid, add column if not exists modificado_por_nombre text, add column if not exists modificado_en timestamptz', t);
      execute format('drop trigger if exists %I on public.%I', t || '_auditar', t);
      execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    end if;
    execute format('create index if not exists %I on public.%I (localidad_id, %s)', t || '_loc', t, case when t in ('can_historial', 'can_ejecuciones') then 'fecha' else 'creado_en' end);
    for c in select a.attname from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1] where k.conrelid = ('public.' || t)::regclass and k.contype = 'f' and array_length(k.conkey, 1) = 1 and a.attname <> 'localidad_id' loop
      execute format('create index if not exists %I on public.%I (%I)', t || '_' || c.attname, t, c.attname);
    end loop;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('drop policy if exists "leer" on public.%I', t);
    execute format('create policy "leer" on public.%I for select to authenticated using (organizacion_id = any ((select public.can_orgs(false))::bigint[]))', t);
    execute format('grant select on public.%I to authenticated', t);
    if t not in ('can_historial', 'can_ejecuciones', 'can_documentos') then
      execute format('drop policy if exists "crear" on public.%I', t); execute format('drop policy if exists "modificar" on public.%I', t);
      execute format('create policy "crear" on public.%I for insert to authenticated with check (organizacion_id = any ((select public.can_orgs(true))::bigint[]))', t);
      execute format('create policy "modificar" on public.%I for update to authenticated using (organizacion_id = any ((select public.can_orgs(true))::bigint[])) with check (organizacion_id = any ((select public.can_orgs(true))::bigint[]))', t);
      execute format('grant insert, update on public.%I to authenticated', t);
    end if;
    -- Solo se borran las piezas de configuración y las actividades; lo demás se anula o se desactiva.
    if t in ('can_actividades', 'can_secuencias', 'can_reglas', 'can_plantillas', 'can_formularios') then
      execute format('drop policy if exists "borrar" on public.%I', t);
      execute format('create policy "borrar" on public.%I for delete to authenticated using (organizacion_id = any ((select public.can_orgs(true))::bigint[]))', t);
      execute format('grant delete on public.%I to authenticated', t);
    end if;
  end loop;
end $$;

-- ===== Parte 3 · Empresa, numeración y etapas =====
-- La organización sale siempre de la empresa, y lo relacionado debe ser de la misma empresa.
create or replace function public.can_preparar() returns trigger
language plpgsql security definer set search_path to '' as $$
declare n jsonb := to_jsonb(new); v bigint;
begin
  if tg_op = 'UPDATE' then new.localidad_id := old.localidad_id; end if;
  select organizacion_id into new.organizacion_id from public.localidades where id = new.localidad_id;
  if new.organizacion_id is null then raise exception 'Elige la empresa.'; end if;
  v := (n ->> 'compania_id')::bigint; if v is not null and not exists (select 1 from public.can_companias x where x.id = v and x.localidad_id = new.localidad_id) then raise exception 'La compañía no es de esta empresa.'; end if;
  v := (n ->> 'contacto_id')::bigint; if v is not null and not exists (select 1 from public.can_contactos x where x.id = v and x.localidad_id = new.localidad_id) then raise exception 'El contacto no es de esta empresa.'; end if;
  v := (n ->> 'trato_id')::bigint; if v is not null and not exists (select 1 from public.can_tratos x where x.id = v and x.localidad_id = new.localidad_id) then raise exception 'El prospecto o negociación no es de esta empresa.'; end if;
  v := (n ->> 'cliente_id')::bigint; if v is not null and not exists (select 1 from public.clientes x where x.id = v and x.localidad_id = new.localidad_id) then raise exception 'El cliente no es de esta empresa.'; end if;
  v := (n ->> 'etapa_id')::bigint; if v is not null and not exists (select 1 from public.can_etapas x where x.id = v and x.localidad_id = new.localidad_id) then raise exception 'La etapa no es de esta empresa.'; end if;
  v := (n ->> 'campana_id')::bigint; if v is not null and not exists (select 1 from public.can_campanas x where x.id = v and x.localidad_id = new.localidad_id) then raise exception 'La campaña no es de esta empresa.'; end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['companias', 'contactos', 'etapas', 'tratos', 'actividades', 'documentos', 'cobros', 'secuencias', 'reglas', 'plantillas', 'campanas', 'envios', 'formularios', 'conversaciones'] loop
    execute format('drop trigger if exists a_preparar on public.%I', 'can_' || t);
    execute format('create trigger a_preparar before insert or update on public.%I for each row execute function public.can_preparar()', 'can_' || t);
  end loop;
end $$;

create or replace function public.can_trato_preparar() returns trigger
language plpgsql security definer set search_path to '' as $$
declare e public.can_etapas;
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('can_tratos'), new.localidad_id::integer);
    select coalesce(max(numero), 0) + 1 into new.numero from public.can_tratos where localidad_id = new.localidad_id and tipo = new.tipo;
    if new.etapa_id is null then select id into new.etapa_id from public.can_etapas where localidad_id = new.localidad_id and tipo = new.tipo and cierre = 'ABIERTA' and activo order by orden, id limit 1; end if;
  else new.numero := old.numero; new.tipo := old.tipo; end if;
  select * into e from public.can_etapas where id = new.etapa_id;
  if e.id is null then raise exception 'Primero prepara las etapas de la empresa.'; end if;
  if e.tipo <> new.tipo then raise exception 'La etapa no corresponde a este embudo.'; end if;
  if tg_op = 'INSERT' or new.etapa_id is distinct from old.etapa_id then
    new.etapa_desde := now();
    new.estado := case e.cierre when 'GANADA' then 'GANADO' when 'PERDIDA' then 'PERDIDO' else 'ABIERTO' end;
    new.cerrado_en := case when e.cierre = 'ABIERTA' then null else now() end;
    if e.cierre = 'PERDIDA' and coalesce(btrim(new.motivo_perdida), '') = '' then raise exception 'Escribe el motivo de la pérdida.'; end if;
    if e.cierre <> 'PERDIDA' then new.motivo_perdida := null; end if;
  else new.etapa_desde := old.etapa_desde; new.estado := old.estado; new.cerrado_en := old.cerrado_en; end if;
  return new;
end $$;
drop trigger if exists b_preparar on public.can_tratos;
create trigger b_preparar before insert or update on public.can_tratos for each row execute function public.can_trato_preparar();

create or replace function public.can_cobro_preparar() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('can_cobros'), new.localidad_id::integer);
    select coalesce(max(numero), 0) + 1 into new.numero from public.can_cobros where localidad_id = new.localidad_id;
  else
    new.numero := old.numero;
    if old.estado in ('PAGADO', 'ANULADO') and (new.monto, new.concepto) is distinct from (old.monto, old.concepto) then raise exception 'El cobro % ya está %: no se modifica.', old.numero, lower(old.estado); end if;
  end if;
  if new.estado = 'PAGADO' then new.pagado_en := coalesce(new.pagado_en, (now() at time zone 'America/Guatemala')::date); else new.pagado_en := null; end if;
  return new;
end $$;
drop trigger if exists b_preparar on public.can_cobros;
create trigger b_preparar before insert or update on public.can_cobros for each row execute function public.can_cobro_preparar();

-- Etapas, secuencia y plantillas de arranque. Solo si la empresa no tiene etapas.
create or replace function public.can_iniciar(p_loc bigint) returns boolean
language plpgsql security definer set search_path to '' as $$
declare v_org bigint;
begin
  select organizacion_id into v_org from public.localidades where id = p_loc;
  if v_org is null or not v_org = any (public.can_orgs(true)) then raise exception 'No tienes permiso para preparar esta empresa.' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(hashtext('can_iniciar'), p_loc::integer);
  if exists (select 1 from public.can_etapas where localidad_id = p_loc) then return false; end if;
  insert into public.can_etapas (localidad_id, tipo, nombre, color, orden, probabilidad, cierre) values
    (p_loc, 'PROSPECTO', 'Nuevo', 'cian', 1, 5, 'ABIERTA'), (p_loc, 'PROSPECTO', 'Contactado', 'azul', 2, 10, 'ABIERTA'), (p_loc, 'PROSPECTO', 'Calificado', 'violeta', 3, 20, 'ABIERTA'),
    (p_loc, 'PROSPECTO', 'Convertido', 'verde', 8, 100, 'GANADA'), (p_loc, 'PROSPECTO', 'Descartado', 'pizarra', 9, 0, 'PERDIDA'),
    (p_loc, 'NEGOCIO', 'Necesidad identificada', 'cian', 1, 20, 'ABIERTA'), (p_loc, 'NEGOCIO', 'Cotización enviada', 'azul', 2, 45, 'ABIERTA'), (p_loc, 'NEGOCIO', 'Negociación', 'violeta', 3, 70, 'ABIERTA'), (p_loc, 'NEGOCIO', 'Cierre en trámite', 'ambar', 4, 90, 'ABIERTA'),
    (p_loc, 'NEGOCIO', 'Ganada', 'verde', 8, 100, 'GANADA'), (p_loc, 'NEGOCIO', 'Perdida', 'pizarra', 9, 0, 'PERDIDA');
  insert into public.can_secuencias (localidad_id, nombre, descripcion, pasos) values (p_loc, 'Primer seguimiento', 'Contacto inicial de un prospecto nuevo en una semana.',
    '[{"dias":0,"tipo":"LLAMADA","asunto":"Llamar para presentarse"},{"dias":2,"tipo":"WHATSAPP","asunto":"Enviar información solicitada"},{"dias":7,"tipo":"LLAMADA","asunto":"Confirmar interés y acordar reunión"}]');
  insert into public.can_plantillas (localidad_id, nombre, canal, asunto, texto) values
    (p_loc, 'Saludo inicial', 'WHATSAPP', null, 'Hola {nombre}, le saluda {usuario} de {empresa}. Gracias por su interés. ¿En qué horario le puedo llamar?'),
    (p_loc, 'Seguimiento de cotización', 'CORREO', 'Seguimiento a su cotización', E'Estimado(a) {nombre}:\n\nQuedo a la orden para resolver sus dudas sobre la cotización que le enviamos.\n\n{usuario}\n{empresa}');
  return true;
end $$;
revoke all on function public.can_iniciar(bigint) from public, anon; grant execute on function public.can_iniciar(bigint) to authenticated;

-- Usuarios que pueden ser responsables en la empresa (los perfiles solo los leen los administradores).
create or replace function public.can_responsables(p_loc bigint) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nombre', coalesce(nullif(btrim(p.nombre), ''), p.usuario)) order by p.nombre), '[]'::jsonb)
    from public.localidades l join public.perfiles p on p.activo and (p.organizacion_id = l.organizacion_id or p.id = (select auth.uid()) or exists (select 1 from public.perfil_empresas e where e.perfil_id = p.id and e.activo and e.localidad_id = l.id))
   where l.id = p_loc and l.organizacion_id = any (public.can_orgs(false));
$$;
revoke all on function public.can_responsables(bigint) from public, anon; grant execute on function public.can_responsables(bigint) to authenticated;

-- ===== Parte 4 · Secuencias, reglas y disparadores =====
create or replace function public.can_secuencia_crear(p_trato bigint, p_secuencia bigint, p_auto boolean) returns integer
language plpgsql security definer set search_path to '' as $$
declare t public.can_tratos; s public.can_secuencias; n integer;
begin
  select * into t from public.can_tratos where id = p_trato; select * into s from public.can_secuencias where id = p_secuencia and localidad_id = t.localidad_id;
  if s.id is null then raise exception 'La secuencia no existe.'; end if;
  insert into public.can_actividades (localidad_id, trato_id, contacto_id, tipo, asunto, vence, responsable_id, automatica)
    select t.localidad_id, t.id, t.contacto_id, coalesce(x ->> 'tipo', 'TAREA'), x ->> 'asunto', now() + make_interval(days => coalesce((x ->> 'dias')::integer, 0)), t.responsable_id, p_auto from jsonb_array_elements(s.pasos) x where coalesce(btrim(x ->> 'asunto'), '') <> '';
  get diagnostics n = row_count;
  insert into public.can_historial (organizacion_id, localidad_id, trato_id, evento, detalle, usuario) values (t.organizacion_id, t.localidad_id, t.id, 'SECUENCIA', s.nombre || ' (' || n || ' actividades)', (select nombre from public.perfiles where id = auth.uid()));
  return n;
end $$;
revoke all on function public.can_secuencia_crear(bigint, bigint, boolean) from public, anon, authenticated;

create or replace function public.can_secuencia_aplicar(p_trato bigint, p_secuencia bigint) returns integer
language plpgsql security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.can_tratos where id = p_trato and organizacion_id = any (public.can_orgs(true))) then raise exception 'No tienes permiso para cambiar este registro.' using errcode = '42501'; end if;
  return public.can_secuencia_crear(p_trato, p_secuencia, false);
end $$;
revoke all on function public.can_secuencia_aplicar(bigint, bigint) from public, anon; grant execute on function public.can_secuencia_aplicar(bigint, bigint) to authenticated;

-- Aplica una regla a un registro. Si falla, queda anotado y no detiene lo que hizo el usuario.
create or replace function public.can_regla_aplicar(r public.can_reglas, p_trato bigint) returns void
language plpgsql security definer set search_path to '' as $$
declare t public.can_tratos;
begin
  begin
    select * into t from public.can_tratos where id = p_trato;
    if r.accion = 'ACTIVIDAD' then
      insert into public.can_actividades (localidad_id, trato_id, contacto_id, tipo, asunto, vence, responsable_id, automatica)
      values (t.localidad_id, t.id, t.contacto_id, coalesce(r.datos ->> 'tipo', 'TAREA'), coalesce(nullif(btrim(r.datos ->> 'asunto'), ''), r.nombre), now() + make_interval(days => coalesce((r.datos ->> 'dias')::integer, 0)), t.responsable_id, true);
    elsif r.accion = 'ETAPA' then update public.can_tratos set etapa_id = (r.datos ->> 'etapa_id')::bigint, motivo_perdida = coalesce(motivo_perdida, 'Regla: ' || r.nombre) where id = t.id;
    elsif r.accion = 'RESPONSABLE' then update public.can_tratos set responsable_id = (r.datos ->> 'responsable_id')::uuid where id = t.id;
    elsif r.accion = 'PRIORIDAD' then update public.can_tratos set prioridad = r.datos ->> 'prioridad' where id = t.id;
    else perform public.can_secuencia_crear(t.id, (r.datos ->> 'secuencia_id')::bigint, true); end if;
    insert into public.can_ejecuciones (organizacion_id, localidad_id, regla_id, trato_id, ok) values (r.organizacion_id, r.localidad_id, r.id, p_trato, true);
  exception when others then
    insert into public.can_ejecuciones (organizacion_id, localidad_id, regla_id, trato_id, ok, detalle) values (r.organizacion_id, r.localidad_id, r.id, p_trato, false, left(sqlerrm, 300));
  end;
end $$;
revoke all on function public.can_regla_aplicar(public.can_reglas, bigint) from public, anon, authenticated;

-- Historial del registro y reglas inmediatas. Lo que hace una regla no dispara otras: así no se encadenan sin fin.
create or replace function public.can_trato_seguir() returns trigger
language plpgsql security definer set search_path to '' as $$
declare r public.can_reglas; v_por text := coalesce((select nombre from public.perfiles where id = auth.uid()), case when new.origen = 'FORMULARIO' and tg_op = 'INSERT' then 'Formulario web' else 'Regla automática' end); v_disp text;
begin
  if tg_op = 'INSERT' then
    v_disp := 'CREA';
    insert into public.can_historial (organizacion_id, localidad_id, trato_id, evento, detalle, etapa_id, usuario) values (new.organizacion_id, new.localidad_id, new.id, 'CREACIÓN', new.titulo, new.etapa_id, v_por);
  else
    if new.etapa_id is distinct from old.etapa_id then
      v_disp := 'ETAPA';
      insert into public.can_historial (organizacion_id, localidad_id, trato_id, evento, detalle, etapa_id, usuario)
        values (new.organizacion_id, new.localidad_id, new.id, 'ETAPA', (select nombre from public.can_etapas where id = old.etapa_id) || ' → ' || (select nombre from public.can_etapas where id = new.etapa_id) || coalesce(' · ' || new.motivo_perdida, ''), new.etapa_id, v_por);
    end if;
    if new.valor is distinct from old.valor then insert into public.can_historial (organizacion_id, localidad_id, trato_id, evento, detalle, usuario) values (new.organizacion_id, new.localidad_id, new.id, 'VALOR', to_char(old.valor, 'FM999,999,990.00') || ' → ' || to_char(new.valor, 'FM999,999,990.00'), v_por); end if;
    if new.responsable_id is distinct from old.responsable_id then insert into public.can_historial (organizacion_id, localidad_id, trato_id, evento, detalle, usuario) values (new.organizacion_id, new.localidad_id, new.id, 'RESPONSABLE', coalesce((select nombre from public.perfiles where id = new.responsable_id), 'Sin responsable'), v_por); end if;
  end if;
  if v_disp is null or current_setting('can.regla', true) = 'si' then return null; end if;
  perform set_config('can.regla', 'si', true);
  for r in select * from public.can_reglas x where x.localidad_id = new.localidad_id and x.activo and x.disparador = v_disp and (x.tipo is null or x.tipo = new.tipo) and (x.etapa_id is null or x.etapa_id = new.etapa_id) order by x.id loop
    perform public.can_regla_aplicar(r, new.id);
  end loop;
  perform set_config('can.regla', '', true);
  return null;
end $$;
drop trigger if exists z_seguir on public.can_tratos;
create trigger z_seguir after insert or update on public.can_tratos for each row execute function public.can_trato_seguir();

-- Reglas por tiempo: sin movimiento durante N días, o con una actividad vencida hace N días. Una vez por cada pausa.
create or replace function public.can_reglas_programadas() returns integer
language plpgsql security definer set search_path to '' as $$
declare r public.can_reglas; t record; n integer := 0;
begin
  if not pg_try_advisory_xact_lock(hashtext('can_reglas_programadas')) then return 0; end if;
  perform set_config('can.regla', 'si', true);
  for r in select * from public.can_reglas where activo and disparador in ('SIN_ACTIVIDAD', 'VENCIDA') loop
    for t in
      select x.id, m.desde from public.can_tratos x cross join lateral (
        select case when r.disparador = 'VENCIDA' then (select min(a.vence) from public.can_actividades a where a.trato_id = x.id and a.hecha_en is null)
          else greatest(x.etapa_desde, x.creado_en, (select max(greatest(a.creado_en, a.hecha_en)) from public.can_actividades a where a.trato_id = x.id and not (a.automatica and a.hecha_en is null)), (select max(c.creado_en) from public.can_conversaciones c where c.trato_id = x.id)) end desde) m
       where x.localidad_id = r.localidad_id and x.estado = 'ABIERTO' and (r.tipo is null or x.tipo = r.tipo) and (r.etapa_id is null or x.etapa_id = r.etapa_id)
         and m.desde < now() - make_interval(days => greatest(r.dias, case when r.disparador = 'VENCIDA' then 0 else 1 end))
         and not exists (select 1 from public.can_ejecuciones e where e.regla_id = r.id and e.trato_id = x.id and e.fecha >= m.desde)
       order by x.id limit 500
    loop perform public.can_regla_aplicar(r, t.id); n := n + 1; end loop;
  end loop;
  perform set_config('can.regla', '', true);
  return n;
end $$;
revoke all on function public.can_reglas_programadas() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from cron.job where jobname = 'canalizacion-reglas') then perform cron.unschedule('canalizacion-reglas'); end if;
  perform cron.schedule('canalizacion-reglas', '*/15 * * * *', 'select public.can_reglas_programadas()');
end $$;

-- ===== Parte 5 · Conversión, cliente y cotización =====
create or replace function public.can_convertir(p_id bigint) returns bigint
language plpgsql security definer set search_path to '' as $$
declare t public.can_tratos; v bigint; g bigint;
begin
  select * into t from public.can_tratos where id = p_id for update;
  if t.id is null or not t.organizacion_id = any (public.can_orgs(true)) then raise exception 'No tienes permiso para convertir este prospecto.' using errcode = '42501'; end if;
  if t.tipo <> 'PROSPECTO' then raise exception 'Solo se convierten prospectos.'; end if;
  select id into v from public.can_tratos where prospecto_id = t.id limit 1; if v is not null then return v; end if;
  if t.estado = 'PERDIDO' then raise exception 'El prospecto está descartado: regrésalo a una etapa abierta antes de convertirlo.'; end if;
  insert into public.can_tratos (localidad_id, tipo, titulo, compania_id, contacto_id, cliente_id, valor, origen, prioridad, responsable_id, cierre_previsto, notas, prospecto_id, proyecto_id)
  values (t.localidad_id, 'NEGOCIO', t.titulo, t.compania_id, t.contacto_id, t.cliente_id, t.valor, t.origen, t.prioridad, t.responsable_id, t.cierre_previsto, t.notas, t.id, t.proyecto_id) returning id into v;
  update public.can_actividades set trato_id = v where trato_id = t.id and hecha_en is null;
  select id into g from public.can_etapas where localidad_id = t.localidad_id and tipo = 'PROSPECTO' and cierre = 'GANADA' and activo order by orden limit 1;
  if g is not null then update public.can_tratos set etapa_id = g where id = t.id; end if;
  return v;
end $$;
revoke all on function public.can_convertir(bigint) from public, anon; grant execute on function public.can_convertir(bigint) to authenticated;

-- Cliente del catálogo del Financiero: enlaza el que ya tiene ese NIT o lo crea.
create or replace function public.can_cliente(p_trato bigint, p_documento text) returns bigint
language plpgsql security definer set search_path to '' as $$
declare t public.can_tratos; m public.can_companias; c public.can_contactos; v bigint; d text := upper(regexp_replace(coalesce(p_documento, ''), '[\s-]', '', 'g'));
begin
  select * into t from public.can_tratos where id = p_trato for update;
  if t.id is null or not t.organizacion_id = any (public.can_orgs(true)) or not public.puede_editar_catalogos() then raise exception 'No tienes permiso para crear clientes en el catálogo.' using errcode = '42501'; end if;
  if t.cliente_id is not null then return t.cliente_id; end if;
  select * into m from public.can_companias where id = t.compania_id; select * into c from public.can_contactos where id = t.contacto_id;
  if m.id is null and c.id is null then raise exception 'Agrega primero la compañía o el contacto.'; end if;
  if d = '' then raise exception 'Escribe el NIT o CF.'; end if;
  if d <> 'CF' then select id into v from public.clientes where localidad_id = t.localidad_id and upper(regexp_replace(documento, '[\s-]', '', 'g')) = d order by (estado = 'ACTIVO') desc, id limit 1; end if;
  if v is null then
    insert into public.clientes (organizacion_id, localidad_id, codigo, tipo_documento, documento, nombre, contacto, telefono, correo, direccion)
    values (t.organizacion_id, t.localidad_id, 0, case when d = 'CF' then 'CF' else 'NIT' end, d, coalesce(m.nombre, c.nombre), c.nombre, coalesce(c.telefono, m.telefono), coalesce(c.correo, m.correo), m.direccion) returning id into v;
  end if;
  update public.can_tratos set cliente_id = v where id = t.id;
  if m.id is not null then update public.can_companias set cliente_id = v, nit = coalesce(nit, nullif(d, 'CF')) where id = m.id; else update public.can_contactos set cliente_id = v where id = c.id; end if;
  return v;
end $$;
revoke all on function public.can_cliente(bigint, text) from public, anon; grant execute on function public.can_cliente(bigint, text) to authenticated;

-- Cotización de una negociación: la guarda con la función del Financiero y la deja ligada.
create or replace function public.can_cotizar(p_trato bigint, p jsonb) returns bigint
language plpgsql security definer set search_path to '' as $$
declare t public.can_tratos; v bigint;
begin
  select * into t from public.can_tratos where id = p_trato for update;
  if t.id is null or not t.organizacion_id = any (public.can_orgs(true)) then raise exception 'No tienes permiso para cotizar en este registro.' using errcode = '42501'; end if;
  if (p ->> 'id') is not null and not exists (select 1 from public.can_documentos where trato_id = t.id and cotizacion_id = (p ->> 'id')::bigint) then raise exception 'La cotización no es de esta negociación.'; end if;
  v := public.cotizacion_guardar(p || jsonb_build_object('localidad_id', t.localidad_id));
  insert into public.can_documentos (localidad_id, trato_id, cotizacion_id) values (t.localidad_id, t.id, v) on conflict (cotizacion_id) do nothing;
  update public.can_tratos set valor = (select total from public.cotizaciones_venta where id = v) where id = t.id;
  return v;
end $$;
revoke all on function public.can_cotizar(bigint, jsonb) from public, anon; grant execute on function public.can_cotizar(bigint, jsonb) to authenticated;

create or replace function public.can_factura_ligar(p_trato bigint, p_factura bigint, p_quitar boolean default false) returns void
language plpgsql security definer set search_path to '' as $$
declare t public.can_tratos;
begin
  select * into t from public.can_tratos where id = p_trato;
  if t.id is null or not t.organizacion_id = any (public.can_orgs(true)) then raise exception 'No tienes permiso para cambiar este registro.' using errcode = '42501'; end if;
  if p_quitar then delete from public.can_documentos where trato_id = p_trato and factura_id = p_factura; return; end if;
  if not exists (select 1 from public.facturas_venta where id = p_factura and localidad_id = t.localidad_id) then raise exception 'La factura no es de esta empresa.'; end if;
  if exists (select 1 from public.can_documentos where factura_id = p_factura and trato_id <> p_trato) then raise exception 'La factura ya está ligada a otra negociación.'; end if;
  insert into public.can_documentos (localidad_id, trato_id, factura_id) values (t.localidad_id, t.id, p_factura) on conflict (factura_id) do nothing;
end $$;
revoke all on function public.can_factura_ligar(bigint, bigint, boolean) from public, anon; grant execute on function public.can_factura_ligar(bigint, bigint, boolean) to authenticated;

-- ===== Parte 6 · Campañas =====
-- Destinatarios: solo contactos que aceptaron recibir publicidad y que tienen el dato del canal.
create or replace function public.can_campana_preparar(p_id bigint) returns integer
language plpgsql security definer set search_path to '' as $$
declare c public.can_campanas; n integer;
begin
  select * into c from public.can_campanas where id = p_id for update;
  if c.id is null or not c.organizacion_id = any (public.can_orgs(true)) then raise exception 'No tienes permiso para preparar esta campaña.' using errcode = '42501'; end if;
  if c.estado = 'TERMINADA' then raise exception 'La campaña ya terminó.'; end if;
  insert into public.can_envios (localidad_id, campana_id, contacto_id)
    select c.localidad_id, c.id, k.id from public.can_contactos k
     where k.localidad_id = c.localidad_id and k.activo and k.acepta_marketing and coalesce(btrim(case when c.canal = 'CORREO' then k.correo else k.telefono end), '') <> ''
       and (c.origen is null or k.origen = c.origen)
       and (c.segmento = 'TODOS' or exists (select 1 from public.can_tratos t where t.contacto_id = k.id and case c.segmento when 'PROSPECTOS' then t.tipo = 'PROSPECTO' and t.estado = 'ABIERTO' when 'GANADOS' then t.tipo = 'NEGOCIO' and t.estado = 'GANADO' else t.estado = 'PERDIDO' end))
    on conflict (campana_id, contacto_id) do nothing;
  get diagnostics n = row_count;
  if c.estado = 'BORRADOR' and exists (select 1 from public.can_envios where campana_id = c.id) then update public.can_campanas set estado = 'EN CURSO' where id = c.id; end if;
  return n;
end $$;
revoke all on function public.can_campana_preparar(bigint) from public, anon; grant execute on function public.can_campana_preparar(bigint) to authenticated;

-- ===== Parte 7 · Formulario público de captación =====
-- Lo único que se puede usar sin iniciar sesión: ver el título de un formulario activo y enviar datos. No devuelve nada de la base.
create or replace function public.can_formulario_ver(p_token uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('titulo', coalesce(nullif(btrim(f.titulo), ''), f.nombre), 'texto', f.texto, 'empresa', l.nombre_comercial) from public.can_formularios f join public.localidades l on l.id = f.localidad_id where f.token = p_token and f.activo;
$$;
create or replace function public.can_formulario_enviar(p_token uuid, p jsonb) returns boolean
language plpgsql security definer set search_path to '' as $$
declare f public.can_formularios; v_nom text := left(btrim(p ->> 'nombre'), 120); v_tel text := left(regexp_replace(coalesce(p ->> 'telefono', ''), '[^0-9+ ]', '', 'g'), 20); v_cor text := left(lower(btrim(coalesce(p ->> 'correo', ''))), 120);
  v_msj text := left(btrim(coalesce(p ->> 'mensaje', '')), 1500); v_emp text := left(btrim(coalesce(p ->> 'compania', '')), 120); c bigint; m bigint; t bigint;
begin
  if coalesce(p ->> 'web', '') <> '' then return true; end if;  -- campo oculto: solo lo llenan los robots
  select * into f from public.can_formularios where token = p_token and activo;
  if f.id is null then raise exception 'El formulario no está disponible.'; end if;
  if coalesce(v_nom, '') = '' then raise exception 'Escribe tu nombre.'; end if;
  if v_cor <> '' and v_cor !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Revisa el correo.'; end if;
  if v_cor = '' and length(regexp_replace(v_tel, '\D', '', 'g')) < 8 then raise exception 'Escribe un teléfono o un correo para poder responderte.'; end if;
  perform pg_advisory_xact_lock(hashtext('can_formulario'), f.id::integer);
  if (select count(*) from public.can_tratos where localidad_id = f.localidad_id and origen = 'FORMULARIO' and creado_en > now() - interval '1 hour') >= 30 then raise exception 'Se recibieron muchas solicitudes. Intenta de nuevo más tarde.'; end if;
  select id into c from public.can_contactos where localidad_id = f.localidad_id and activo and ((v_cor <> '' and lower(correo) = v_cor) or (length(v_tel) >= 8 and regexp_replace(telefono, '\D', '', 'g') = regexp_replace(v_tel, '\D', '', 'g'))) order by id limit 1;
  if c is null then
    if v_emp <> '' then
      select id into m from public.can_companias where localidad_id = f.localidad_id and upper(nombre) = upper(v_emp) limit 1;
      if m is null then insert into public.can_companias (localidad_id, nombre) values (f.localidad_id, v_emp) returning id into m; end if;
    end if;
    insert into public.can_contactos (localidad_id, compania_id, nombre, telefono, correo, origen, acepta_marketing) values (f.localidad_id, m, v_nom, nullif(v_tel, ''), nullif(v_cor, ''), 'FORMULARIO', coalesce((p ->> 'acepta')::boolean, false)) returning id into c;
  end if;
  insert into public.can_tratos (localidad_id, tipo, titulo, contacto_id, compania_id, origen, responsable_id, notas) values (f.localidad_id, 'PROSPECTO', v_nom || ' · ' || f.nombre, c, (select compania_id from public.can_contactos where id = c), 'FORMULARIO', f.responsable_id, nullif(v_msj, '')) returning id into t;
  insert into public.can_conversaciones (localidad_id, contacto_id, trato_id, canal, direccion, texto, atendida) values (f.localidad_id, c, t, 'FORMULARIO', 'ENTRANTE', coalesce(nullif(v_msj, ''), 'Solicitó información.'), false);
  return true;
end $$;
revoke all on function public.can_formulario_ver(uuid) from public; grant execute on function public.can_formulario_ver(uuid) to anon, authenticated;
revoke all on function public.can_formulario_enviar(uuid, jsonb) from public; grant execute on function public.can_formulario_enviar(uuid, jsonb) to anon, authenticated;
do $$ declare f text; begin
  foreach f in array array['can_preparar()', 'can_trato_preparar()', 'can_cobro_preparar()', 'can_trato_seguir()'] loop execute 'revoke all on function public.' || f || ' from public, anon, authenticated'; end loop;
end $$;

notify pgrst, 'reload schema';
select 'Script 717 aplicado: Canalización Clientes' as resultado;
