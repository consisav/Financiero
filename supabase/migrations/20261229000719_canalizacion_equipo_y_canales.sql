-- =============================================================================
-- 719 · Canalización Clientes: equipo de ventas y canales
--   Permisos por persona (ve todo o solo lo suyo) y metas, chat del equipo,
--   archivos, documentos con firma en línea, catálogo con existencias, tienda,
--   páginas de destino, chat para el sitio web, claves de API, pedidos y
--   desempeño del equipo. Más canales: SMS, telemarketing, redes y chat web.
-- Se puede repetir: no borra datos. Requiere el 717 y el 718.
-- =============================================================================

-- ===== Parte 1 · Tablas =====
create table if not exists public.can_equipo (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  perfil_id uuid not null references public.perfiles(id) on delete cascade, alcance text not null default 'TODOS' check (alcance in ('TODOS', 'PROPIOS')), meta numeric(16,2) not null default 0 check (meta >= 0), unique (localidad_id, perfil_id)
);
create table if not exists public.can_canales (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  nombre text not null check (btrim(nombre) <> ''), trato_id bigint references public.can_tratos(id) on delete cascade, miembros uuid[], activo boolean not null default true
);
create table if not exists public.can_archivos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  nombre text not null check (btrim(nombre) <> ''), ruta text not null unique, tipo text, tamano bigint, carpeta text, trato_id bigint references public.can_tratos(id) on delete set null, compania_id bigint references public.can_companias(id)
);
create table if not exists public.can_mensajes (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  canal_id bigint not null references public.can_canales(id) on delete cascade, texto text not null check (btrim(texto) <> '' and length(texto) <= 4000), archivo_id bigint references public.can_archivos(id) on delete set null
);
create table if not exists public.can_escritos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  token uuid not null default gen_random_uuid() unique, titulo text not null check (btrim(titulo) <> ''), texto text not null default '', trato_id bigint references public.can_tratos(id) on delete set null, contacto_id bigint references public.can_contactos(id),
  estado text not null default 'BORRADOR' check (estado in ('BORRADOR', 'ENVIADO', 'FIRMADO', 'RECHAZADO', 'ANULADO')), vence date, visto_en timestamptz, firmante text, firmante_documento text, firma text, firmado_en timestamptz, huella text, evidencia jsonb, motivo text
);
create table if not exists public.can_tiendas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null unique references public.localidades(id),
  token uuid not null default gen_random_uuid() unique, titulo text not null check (btrim(titulo) <> ''), texto text, ver_precios boolean not null default true, responsable_id uuid references public.perfiles(id), activo boolean not null default false
);
create table if not exists public.can_tienda_productos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  producto_id bigint references public.productos(id) on delete cascade, nombre text not null check (btrim(nombre) <> ''), descripcion text, categoria text, precio numeric(14,2) not null default 0 check (precio >= 0), orden integer not null default 0, activo boolean not null default true, unique (localidad_id, producto_id)
);
create table if not exists public.can_pedidos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  numero integer not null, contacto_id bigint references public.can_contactos(id), trato_id bigint references public.can_tratos(id) on delete set null, lineas jsonb not null, total numeric(16,2) not null default 0, nota text,
  estado text not null default 'NUEVO' check (estado in ('NUEVO', 'CONFIRMADO', 'ENTREGADO', 'ANULADO')), unique (localidad_id, numero)
);
create table if not exists public.can_paginas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  token uuid not null default gen_random_uuid() unique, nombre text not null check (btrim(nombre) <> ''), titulo text not null check (btrim(titulo) <> ''), texto text, puntos text, boton text, color text not null default 'verde' check (color in ('cian', 'azul', 'violeta', 'ambar', 'verde', 'rosa', 'pizarra')),
  formulario_id bigint not null references public.can_formularios(id), campana_id bigint references public.can_campanas(id) on delete set null, activo boolean not null default false, visitas integer not null default 0, envios integer not null default 0
);
create table if not exists public.can_chats (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  token uuid not null default gen_random_uuid() unique, formulario_id bigint references public.can_formularios(id) on delete set null, contacto_id bigint not null references public.can_contactos(id), trato_id bigint references public.can_tratos(id) on delete set null
);
create table if not exists public.can_claves (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  nombre text not null check (btrim(nombre) <> ''), prefijo text not null, huella text not null unique, activo boolean not null default true, ultimo_uso timestamptz, hora timestamptz, cuenta integer not null default 0
);
alter table public.can_formularios add column if not exists chat boolean not null default false;
alter table public.can_actividades add column if not exists enlace text check (enlace is null or enlace ~* '^https://');
alter table public.can_conversaciones add column if not exists chat_id bigint references public.can_chats(id) on delete set null;
alter table public.can_conversaciones drop constraint if exists can_conversaciones_canal_check;
alter table public.can_conversaciones add constraint can_conversaciones_canal_check check (canal in ('WHATSAPP', 'CORREO', 'LLAMADA', 'FORMULARIO', 'NOTA', 'WEB', 'SMS', 'INSTAGRAM', 'FACEBOOK', 'TIENDA'));
alter table public.can_plantillas drop constraint if exists can_plantillas_canal_check;
alter table public.can_plantillas add constraint can_plantillas_canal_check check (canal in ('WHATSAPP', 'CORREO', 'SMS', 'LLAMADA'));
alter table public.can_campanas drop constraint if exists can_campanas_canal_check;
alter table public.can_campanas add constraint can_campanas_canal_check check (canal in ('WHATSAPP', 'CORREO', 'SMS', 'LLAMADA', 'REDES'));

-- Personas a las que se les limitó la vista a sus propios registros en estas empresas.
create or replace function public.can_limitadas() returns bigint[]
language sql stable security definer set search_path to '' as $$
  select case when public.es_superadmin_global() then '{}'::bigint[] else (select coalesce(array_agg(localidad_id), '{}') from public.can_equipo where perfil_id = (select auth.uid()) and alcance = 'PROPIOS') end;
$$;
revoke all on function public.can_limitadas() from public, anon; grant execute on function public.can_limitadas() to authenticated;

create or replace function public.can_canal_preparar() returns trigger
language plpgsql security definer set search_path to '' as $$
declare n jsonb := to_jsonb(new); v bigint;
begin
  v := (n ->> 'canal_id')::bigint; if v is not null and not exists (select 1 from public.can_canales x where x.id = v and x.localidad_id = new.localidad_id) then raise exception 'El canal no es de esta empresa.'; end if;
  v := (n ->> 'archivo_id')::bigint; if v is not null and not exists (select 1 from public.can_archivos x where x.id = v and x.localidad_id = new.localidad_id) then raise exception 'El archivo no es de esta empresa.'; end if;
  v := (n ->> 'formulario_id')::bigint; if v is not null and not exists (select 1 from public.can_formularios x where x.id = v and x.localidad_id = new.localidad_id) then raise exception 'El formulario no es de esta empresa.'; end if;
  v := (n ->> 'producto_id')::bigint; if v is not null and not exists (select 1 from public.productos x where x.id = v and x.localidad_id = new.localidad_id) then raise exception 'El producto no es de esta empresa.'; end if;
  if tg_table_name = 'can_archivos' and split_part(n ->> 'ruta', '/', 1) <> (select organizacion_id::text from public.localidades where id = new.localidad_id) then raise exception 'La ruta del archivo no es de esta organización.'; end if;
  return new;
end $$;
revoke all on function public.can_canal_preparar() from public, anon, authenticated;

do $$
declare t text; c record;
begin
  foreach t in array array['equipo', 'canales', 'archivos', 'mensajes', 'escritos', 'tiendas', 'tienda_productos', 'pedidos', 'paginas', 'chats', 'claves'] loop
    t := 'can_' || t;
    execute format('alter table public.%I add column if not exists creado_por uuid, add column if not exists creado_por_nombre text, add column if not exists creado_en timestamptz not null default now(), add column if not exists modificado_por uuid, add column if not exists modificado_por_nombre text, add column if not exists modificado_en timestamptz', t);
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('drop trigger if exists a_preparar on public.%I', t);
    execute format('create trigger a_preparar before insert or update on public.%I for each row execute function public.can_preparar()', t);
    execute format('drop trigger if exists a_preparar_canal on public.%I', t);
    execute format('create trigger a_preparar_canal before insert or update on public.%I for each row execute function public.can_canal_preparar()', t);
    execute format('create index if not exists %I on public.%I (localidad_id, creado_en)', t || '_loc', t);
    for c in select a.attname from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1] where k.conrelid = ('public.' || t)::regclass and k.contype = 'f' and array_length(k.conkey, 1) = 1 and a.attname <> 'localidad_id' loop
      execute format('create index if not exists %I on public.%I (%I)', t || '_' || c.attname, t, c.attname);
    end loop;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('drop policy if exists "leer" on public.%I', t); execute format('drop policy if exists "crear" on public.%I', t); execute format('drop policy if exists "modificar" on public.%I', t); execute format('drop policy if exists "borrar" on public.%I', t);
    execute format('create policy "leer" on public.%I for select to authenticated using (organizacion_id = any ((select public.can_orgs(false))::bigint[]))', t);
    if t <> 'can_claves' then execute format('grant select on public.%I to authenticated', t); end if;
    if t in ('can_canales', 'can_archivos', 'can_mensajes', 'can_escritos', 'can_tiendas', 'can_tienda_productos', 'can_paginas', 'can_equipo') then
      execute format('create policy "crear" on public.%I for insert to authenticated with check (organizacion_id = any ((select public.can_orgs(true))::bigint[])%s)', t, case when t = 'can_equipo' then ' and (select public.puede_editar_catalogos())' else '' end);
      execute format('grant insert on public.%I to authenticated', t);
    end if;
    if t in ('can_canales', 'can_archivos', 'can_escritos', 'can_tiendas', 'can_tienda_productos', 'can_paginas', 'can_equipo', 'can_pedidos') then
      execute format('create policy "modificar" on public.%I for update to authenticated using (organizacion_id = any ((select public.can_orgs(true))::bigint[])%s) with check (organizacion_id = any ((select public.can_orgs(true))::bigint[]))', t, case when t = 'can_equipo' then ' and (select public.puede_editar_catalogos())' else '' end);
      execute format('grant update on public.%I to authenticated', t);
    end if;
    if t in ('can_archivos', 'can_mensajes', 'can_tienda_productos') then
      execute format('create policy "borrar" on public.%I for delete to authenticated using (organizacion_id = any ((select public.can_orgs(true))::bigint[])%s)', t, case when t = 'can_tienda_productos' then '' else ' and (creado_por = (select auth.uid()) or (select public.puede_editar_catalogos()))' end);
      execute format('grant delete on public.%I to authenticated', t);
    end if;
  end loop;
end $$;
create index if not exists can_conversaciones_chat_id on public.can_conversaciones (chat_id) where chat_id is not null;
-- La huella de la clave de API no se puede leer.
grant select (id, organizacion_id, localidad_id, nombre, prefijo, activo, ultimo_uso, creado_en, creado_por_nombre) on public.can_claves to authenticated;

-- Los canales privados solo los ven sus miembros.
drop policy if exists "miembros" on public.can_canales;
create policy "miembros" on public.can_canales as restrictive for select to authenticated using (miembros is null or (select auth.uid()) = any (miembros) or creado_por = (select auth.uid()));
drop policy if exists "miembros" on public.can_mensajes;
create policy "miembros" on public.can_mensajes as restrictive for all to authenticated using (exists (select 1 from public.can_canales c where c.id = canal_id)) with check (exists (select 1 from public.can_canales c where c.id = canal_id));

-- Alcance «solo lo suyo»: se aplica en la base, no solo en la pantalla.
drop policy if exists "alcance" on public.can_tratos;
create policy "alcance" on public.can_tratos as restrictive for all to authenticated using (localidad_id <> all ((select public.can_limitadas())::bigint[]) or responsable_id = (select auth.uid()) or creado_por = (select auth.uid()));
drop policy if exists "alcance" on public.can_actividades;
create policy "alcance" on public.can_actividades as restrictive for all to authenticated using (localidad_id <> all ((select public.can_limitadas())::bigint[]) or responsable_id = (select auth.uid()) or creado_por = (select auth.uid()) or exists (select 1 from public.can_tratos t where t.id = trato_id));
do $$ declare t text; begin
  foreach t in array array['can_historial', 'can_documentos', 'can_cobros', 'can_conversaciones', 'can_pedidos', 'can_escritos', 'can_archivos', 'can_canales'] loop
    execute format('drop policy if exists "alcance" on public.%I', t);
    execute format('create policy "alcance" on public.%I as restrictive for all to authenticated using (localidad_id <> all ((select public.can_limitadas())::bigint[]) or trato_id is null or exists (select 1 from public.can_tratos t where t.id = trato_id))', t);
  end loop;
end $$;
-- Las funciones que cambian un registro por su número respetan el mismo alcance.
create or replace function public.can_alcance_revisar() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if pg_trigger_depth() = 1 and auth.uid() is not null and old.localidad_id = any (public.can_limitadas()) and old.responsable_id is distinct from auth.uid() and old.creado_por is distinct from auth.uid() then raise exception 'Este registro es de otra persona del equipo.' using errcode = '42501'; end if;
  return new;
end $$;
revoke all on function public.can_alcance_revisar() from public, anon, authenticated;
drop trigger if exists a_alcance on public.can_tratos;
create trigger a_alcance before update on public.can_tratos for each row execute function public.can_alcance_revisar();

-- ===== Parte 2 · Archivos y documentos con firma =====
insert into storage.buckets (id, name, public, file_size_limit) values ('canalizacion', 'canalizacion', false, 20971520) on conflict (id) do nothing;
drop policy if exists "canalizacion: leer" on storage.objects; drop policy if exists "canalizacion: subir" on storage.objects; drop policy if exists "canalizacion: quitar" on storage.objects;
create policy "canalizacion: leer" on storage.objects for select to authenticated using (bucket_id = 'canalizacion' and (storage.foldername(name))[1] in (select unnest(public.can_orgs(false))::text));
create policy "canalizacion: subir" on storage.objects for insert to authenticated with check (bucket_id = 'canalizacion' and (storage.foldername(name))[1] in (select unnest(public.can_orgs(true))::text));
create policy "canalizacion: quitar" on storage.objects for delete to authenticated using (bucket_id = 'canalizacion' and (storage.foldername(name))[1] in (select unnest(public.can_orgs(true))::text) and (owner_id = (select auth.uid())::text or (select public.puede_editar_catalogos())));

-- Lo enviado a firma ya no cambia; la firma solo la pone quien abre el enlace.
create or replace function public.can_escrito_cuidar() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if current_setting('can.firma', true) = 'si' then return new; end if;
  if tg_op = 'INSERT' then new.estado := 'BORRADOR'; new.token := gen_random_uuid();
  else
    if old.estado <> 'BORRADOR' and (new.titulo, new.texto) is distinct from (old.titulo, old.texto) then raise exception 'El documento ya se envió a firma: anúlalo y crea otro si hay que cambiarlo.'; end if;
    if new.estado is distinct from old.estado and not ((old.estado = 'BORRADOR' and new.estado in ('ENVIADO', 'ANULADO')) or (old.estado in ('ENVIADO', 'RECHAZADO') and new.estado = 'ANULADO')) then raise exception 'Ese cambio de estado no se permite.'; end if;
    new.token := old.token;
  end if;
  if tg_op = 'UPDATE' then new.firma := old.firma; new.firmante := old.firmante; new.firmante_documento := old.firmante_documento; new.firmado_en := old.firmado_en; new.huella := old.huella; new.evidencia := old.evidencia; new.visto_en := old.visto_en; new.motivo := old.motivo;
  else new.firma := null; new.firmante := null; new.firmante_documento := null; new.firmado_en := null; new.huella := null; new.evidencia := null; new.visto_en := null; new.motivo := null; end if;
  return new;
end $$;
revoke all on function public.can_escrito_cuidar() from public, anon, authenticated;
drop trigger if exists b_cuidar on public.can_escritos;
create trigger b_cuidar before insert or update on public.can_escritos for each row execute function public.can_escrito_cuidar();

create or replace function public.can_escrito_ver(p_token uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare d public.can_escritos;
begin
  select * into d from public.can_escritos where token = p_token and estado in ('ENVIADO', 'FIRMADO', 'RECHAZADO'); if d.id is null then return null; end if;
  if d.visto_en is null and d.estado = 'ENVIADO' then perform set_config('can.firma', 'si', true); update public.can_escritos set visto_en = now() where id = d.id; perform set_config('can.firma', '', true); end if;
  return jsonb_build_object('empresa', (select nombre_comercial from public.localidades where id = d.localidad_id), 'titulo', d.titulo, 'texto', d.texto, 'estado', d.estado, 'vence', d.vence, 'vencido', d.estado = 'ENVIADO' and d.vence < (now() at time zone 'America/Guatemala')::date, 'firmante', d.firmante, 'firmado_en', d.firmado_en, 'firma', d.firma, 'huella', d.huella);
end $$;
create or replace function public.can_escrito_firmar(p_token uuid, p jsonb) returns boolean
language plpgsql security definer set search_path to '' as $$
declare d public.can_escritos; h jsonb := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'); v_si boolean := not coalesce((p ->> 'rechaza')::boolean, false); v_nom text := left(btrim(coalesce(p ->> 'nombre', '')), 120); v_txt text;
begin
  select * into d from public.can_escritos where token = p_token for update;
  if d.id is null or d.estado <> 'ENVIADO' then raise exception 'El documento no está disponible para firmar.'; end if;
  if d.vence < (now() at time zone 'America/Guatemala')::date then raise exception 'El plazo para firmar ya venció.'; end if;
  if v_nom = '' then raise exception 'Escribe tu nombre completo.'; end if;
  if v_si then
    if not coalesce((p ->> 'acepta')::boolean, false) then raise exception 'Marca que leíste y aceptas el documento.'; end if;
    if coalesce(btrim(p ->> 'documento'), '') = '' then raise exception 'Escribe tu DPI o pasaporte.'; end if;
    if coalesce(p ->> 'firma', '') !~ '^data:image/png;base64,[A-Za-z0-9+/=]+$' or length(p ->> 'firma') > 300000 then raise exception 'Dibuja tu firma en el recuadro.'; end if;
  end if;
  perform set_config('can.firma', 'si', true);
  update public.can_escritos set estado = case when v_si then 'FIRMADO' else 'RECHAZADO' end, firmante = v_nom, firmante_documento = left(btrim(p ->> 'documento'), 40), firma = case when v_si then p ->> 'firma' end, firmado_en = now(), motivo = left(btrim(p ->> 'motivo'), 500),
    huella = encode(sha256(convert_to(d.titulo || E'\n' || d.texto, 'UTF8')), 'hex'), evidencia = jsonb_build_object('ip', split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1), 'navegador', left(h ->> 'user-agent', 300)) where id = d.id;
  perform set_config('can.firma', '', true);
  v_txt := case when v_si then 'Firmó' else 'Rechazó' end || ' el documento «' || d.titulo || '»' || coalesce(': ' || nullif(btrim(p ->> 'motivo'), ''), '') || ' (' || v_nom || ')';
  if d.trato_id is not null then insert into public.can_historial (organizacion_id, localidad_id, trato_id, evento, detalle, usuario) values (d.organizacion_id, d.localidad_id, d.trato_id, 'FIRMA', v_txt, v_nom); end if;
  if d.contacto_id is not null then insert into public.can_conversaciones (localidad_id, contacto_id, trato_id, canal, direccion, texto, atendida) values (d.localidad_id, d.contacto_id, d.trato_id, 'FORMULARIO', 'ENTRANTE', v_txt, false); end if;
  return true;
end $$;

-- ===== Parte 3 · Captación pública: tienda, páginas de destino y chat del sitio =====
create or replace function public.can_contacto_publico(p_loc bigint, p jsonb, p_origen text) returns bigint
language plpgsql security definer set search_path to '' as $$
declare v_nom text := left(btrim(coalesce(p ->> 'nombre', '')), 120); v_tel text := left(regexp_replace(coalesce(p ->> 'telefono', ''), '[^0-9+ ]', '', 'g'), 20); v_cor text := left(lower(btrim(coalesce(p ->> 'correo', ''))), 120); v_emp text := left(btrim(coalesce(p ->> 'compania', '')), 120); c bigint; m bigint;
begin
  if v_nom = '' then raise exception 'Escribe tu nombre.'; end if;
  if v_cor <> '' and v_cor !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Revisa el correo.'; end if;
  if v_cor = '' and length(regexp_replace(v_tel, '\D', '', 'g')) < 8 then raise exception 'Escribe un teléfono o un correo para poder responderte.'; end if;
  perform pg_advisory_xact_lock(hashtext('can_publico'), p_loc::integer);
  if (select count(*) from public.can_tratos where localidad_id = p_loc and origen in ('TIENDA', 'CHAT WEB', 'API') and creado_en > now() - interval '1 hour') >= 60 then raise exception 'Se recibieron muchas solicitudes. Intenta de nuevo más tarde.'; end if;
  select id into c from public.can_contactos where localidad_id = p_loc and activo and ((v_cor <> '' and lower(correo) = v_cor) or (length(regexp_replace(v_tel, '\D', '', 'g')) >= 8 and regexp_replace(telefono, '\D', '', 'g') = regexp_replace(v_tel, '\D', '', 'g'))) order by id limit 1;
  if c is null then
    if v_emp <> '' then
      select id into m from public.can_companias where localidad_id = p_loc and activo and upper(nombre) = upper(v_emp) limit 1;
      if m is null then insert into public.can_companias (localidad_id, nombre) values (p_loc, v_emp) returning id into m; end if;
    end if;
    insert into public.can_contactos (localidad_id, compania_id, nombre, telefono, correo, origen, acepta_marketing) values (p_loc, m, v_nom, nullif(v_tel, ''), nullif(v_cor, ''), p_origen, coalesce((p ->> 'acepta')::boolean, false)) returning id into c;
  end if;
  return c;
end $$;
revoke all on function public.can_contacto_publico(bigint, jsonb, text) from public, anon, authenticated;

create or replace function public.can_tienda_ver(p_token uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('empresa', l.nombre_comercial, 'titulo', t.titulo, 'texto', t.texto, 'precios', t.ver_precios, 'productos', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'descripcion', p.descripcion, 'categoria', p.categoria, 'precio', case when t.ver_precios then p.precio end) order by p.orden, p.nombre), '[]') from public.can_tienda_productos p where p.localidad_id = t.localidad_id and p.activo))
    from public.can_tiendas t join public.localidades l on l.id = t.localidad_id where t.token = p_token and t.activo;
$$;
create or replace function public.can_tienda_pedir(p_token uuid, p jsonb) returns integer
language plpgsql security definer set search_path to '' as $$
declare t public.can_tiendas; c bigint; v bigint; ls jsonb; v_tot numeric; n integer;
begin
  if coalesce(p ->> 'web', '') <> '' then return 0; end if;
  select * into t from public.can_tiendas where token = p_token and activo; if t.id is null then raise exception 'La tienda no está disponible.'; end if;
  if jsonb_typeof(p -> 'lineas') is distinct from 'array' or jsonb_array_length(p -> 'lineas') not between 1 and 60 then raise exception 'Agrega al menos un producto.'; end if;
  -- El precio y el nombre salen de la base, no de lo que manda el navegador.
  select jsonb_agg(jsonb_build_object('producto_id', x.producto_id, 'nombre', x.nombre, 'cantidad', q.c, 'precio', x.precio, 'total', round(q.c * x.precio, 2)) order by x.orden, x.nombre), sum(round(q.c * x.precio, 2)) into ls, v_tot
    from (select (e ->> 'id')::bigint id, sum(least(greatest((e ->> 'cantidad')::numeric, 0), 99999)) c from jsonb_array_elements(p -> 'lineas') e group by 1) q join public.can_tienda_productos x on x.id = q.id and x.localidad_id = t.localidad_id and x.activo where q.c > 0;
  if ls is null then raise exception 'Agrega al menos un producto.'; end if;
  c := public.can_contacto_publico(t.localidad_id, p, 'TIENDA');
  insert into public.can_tratos (localidad_id, tipo, titulo, contacto_id, compania_id, valor, origen, responsable_id, notas) values (t.localidad_id, 'NEGOCIO', 'Pedido de la tienda · ' || (select nombre from public.can_contactos where id = c), c, (select compania_id from public.can_contactos where id = c), v_tot, 'TIENDA', t.responsable_id, left(btrim(p ->> 'nota'), 1000)) returning id into v;
  select coalesce(max(numero), 0) + 1 into n from public.can_pedidos where localidad_id = t.localidad_id;
  insert into public.can_pedidos (localidad_id, numero, contacto_id, trato_id, lineas, total, nota) values (t.localidad_id, n, c, v, ls, v_tot, left(btrim(p ->> 'nota'), 1000));
  insert into public.can_conversaciones (localidad_id, contacto_id, trato_id, canal, direccion, texto, atendida) values (t.localidad_id, c, v, 'TIENDA', 'ENTRANTE', 'Pedido ' || n || ': ' || (select string_agg((e ->> 'cantidad') || ' × ' || (e ->> 'nombre'), ', ') from jsonb_array_elements(ls) e), false);
  return n;
end $$;

create or replace function public.can_pagina_ver(p_token uuid) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare g public.can_paginas;
begin
  update public.can_paginas set visitas = visitas + 1 where token = p_token and activo returning * into g; if g.id is null then return null; end if;
  return jsonb_build_object('empresa', (select nombre_comercial from public.localidades where id = g.localidad_id), 'titulo', g.titulo, 'texto', g.texto, 'puntos', g.puntos, 'boton', g.boton, 'color', g.color, 'formulario', (select activo from public.can_formularios where id = g.formulario_id));
end $$;
create or replace function public.can_pagina_enviar(p_token uuid, p jsonb) returns boolean
language plpgsql security definer set search_path to '' as $$
declare g public.can_paginas;
begin
  if coalesce(p ->> 'web', '') <> '' then return true; end if;
  select * into g from public.can_paginas where token = p_token and activo; if g.id is null then raise exception 'La página no está disponible.'; end if;
  perform public.can_formulario_enviar((select token from public.can_formularios where id = g.formulario_id), p);
  update public.can_paginas set envios = envios + 1 where id = g.id;
  return true;
end $$;

create or replace function public.can_chat_abrir(p_token uuid, p jsonb) returns uuid
language plpgsql security definer set search_path to '' as $$
declare f public.can_formularios; c bigint; v bigint; r uuid;
begin
  if coalesce(p ->> 'web', '') <> '' then return gen_random_uuid(); end if;
  select * into f from public.can_formularios where token = p_token and activo and chat; if f.id is null then raise exception 'El chat no está disponible.'; end if;
  if coalesce(btrim(p ->> 'mensaje'), '') = '' then raise exception 'Escribe tu mensaje.'; end if;
  c := public.can_contacto_publico(f.localidad_id, p, 'CHAT WEB');
  select id into v from public.can_tratos where localidad_id = f.localidad_id and contacto_id = c and estado = 'ABIERTO' order by id desc limit 1;
  if v is null then insert into public.can_tratos (localidad_id, tipo, titulo, contacto_id, compania_id, origen, responsable_id) values (f.localidad_id, 'PROSPECTO', 'Chat web · ' || (select nombre from public.can_contactos where id = c), c, (select compania_id from public.can_contactos where id = c), 'CHAT WEB', f.responsable_id) returning id into v; end if;
  insert into public.can_chats (localidad_id, formulario_id, contacto_id, trato_id) values (f.localidad_id, f.id, c, v) returning token into r;
  perform public.can_chat_enviar(r, p ->> 'mensaje');
  return r;
end $$;
create or replace function public.can_chat_enviar(p_chat uuid, p_texto text) returns boolean
language plpgsql security definer set search_path to '' as $$
declare h public.can_chats;
begin
  select * into h from public.can_chats where token = p_chat for update; if h.id is null then raise exception 'El chat no está disponible.'; end if;
  if coalesce(btrim(p_texto), '') = '' then return false; end if;
  if (select count(*) from public.can_conversaciones where chat_id = h.id and direccion = 'ENTRANTE' and creado_en > now() - interval '10 minutes') >= 30 then raise exception 'Son muchos mensajes seguidos. Espera un momento.'; end if;
  insert into public.can_conversaciones (localidad_id, contacto_id, trato_id, chat_id, canal, direccion, texto, atendida) values (h.localidad_id, h.contacto_id, h.trato_id, h.id, 'WEB', 'ENTRANTE', left(btrim(p_texto), 1500), false);
  return true;
end $$;
create or replace function public.can_chat_leer(p_chat uuid, p_desde bigint default 0) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'texto', m.texto, 'mio', m.direccion = 'ENTRANTE', 'fecha', m.creado_en) order by m.id), '[]') from (select x.* from public.can_conversaciones x join public.can_chats h on h.id = x.chat_id where h.token = p_chat and x.canal = 'WEB' and x.id > p_desde order by x.id limit 200) m;
$$;
do $$ declare f text; begin
  foreach f in array array['can_escrito_ver(uuid)', 'can_escrito_firmar(uuid, jsonb)', 'can_tienda_ver(uuid)', 'can_tienda_pedir(uuid, jsonb)', 'can_pagina_ver(uuid)', 'can_pagina_enviar(uuid, jsonb)', 'can_chat_abrir(uuid, jsonb)', 'can_chat_enviar(uuid, text)', 'can_chat_leer(uuid, bigint)'] loop
    execute 'revoke all on function public.' || f || ' from public'; execute 'grant execute on function public.' || f || ' to anon, authenticated';
  end loop;
end $$;

-- ===== Parte 4 · API =====
-- La clave completa se muestra una sola vez; en la base solo queda su huella.
create or replace function public.can_clave_crear(p_loc bigint, p_nombre text) returns text
language plpgsql security definer set search_path to '' as $$
declare v text;
begin
  if not public.puede_editar_catalogos() or not exists (select 1 from public.localidades where id = p_loc and organizacion_id = any (public.can_orgs(true))) then raise exception 'Solo un administrador puede crear claves.' using errcode = '42501'; end if;
  v := 'can_' || encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.can_claves (localidad_id, nombre, prefijo, huella) values (p_loc, p_nombre, left(v, 10), encode(sha256(convert_to(v, 'UTF8')), 'hex'));
  return v;
end $$;
create or replace function public.can_clave_desactivar(p_id bigint) returns void
language plpgsql security definer set search_path to '' as $$
begin
  update public.can_claves set activo = false where id = p_id and organizacion_id = any (public.can_orgs(true)) and public.puede_editar_catalogos(); if not found then raise exception 'Solo un administrador puede desactivar claves.' using errcode = '42501'; end if;
end $$;
revoke all on function public.can_clave_crear(bigint, text), public.can_clave_desactivar(bigint) from public, anon; grant execute on function public.can_clave_crear(bigint, text), public.can_clave_desactivar(bigint) to authenticated;

create or replace function public.can_api(p_clave text, p_accion text, p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path to '' as $$
declare k public.can_claves; c bigint; v bigint; e bigint; n integer := least(greatest(coalesce((p ->> 'limite')::integer, 50), 1), 200); v_desde timestamptz := coalesce((p ->> 'desde')::timestamptz, '-infinity');
begin
  select * into k from public.can_claves where huella = encode(sha256(convert_to(coalesce(p_clave, ''), 'UTF8')), 'hex') and activo for update; if k.id is null then raise exception 'Clave no válida.' using errcode = '42501'; end if;
  if k.hora = date_trunc('hour', now()) and k.cuenta >= 1000 then raise exception 'Se alcanzó el límite de 1,000 solicitudes por hora.'; end if;
  update public.can_claves set ultimo_uso = now(), cuenta = case when hora = date_trunc('hour', now()) then cuenta + 1 else 1 end, hora = date_trunc('hour', now()) where id = k.id;
  if p_accion = 'prospecto.crear' then
    c := public.can_contacto_publico(k.localidad_id, p, 'API');
    insert into public.can_tratos (localidad_id, tipo, titulo, contacto_id, compania_id, valor, origen, notas) values (k.localidad_id, 'PROSPECTO', left(coalesce(nullif(btrim(p ->> 'titulo'), ''), (p ->> 'nombre') || ' · API'), 160), c, (select compania_id from public.can_contactos where id = c), greatest(coalesce((p ->> 'valor')::numeric, 0), 0), 'API', left(btrim(p ->> 'mensaje'), 1500)) returning id into v;
    return jsonb_build_object('id', v, 'contacto_id', c);
  elsif p_accion in ('prospectos.listar', 'negociaciones.listar') then
    return (select coalesce(jsonb_agg(z), '[]') from (select t.id, t.numero, t.titulo, s.nombre etapa, t.estado, t.valor, m.nombre compania, o.nombre contacto, t.origen, t.creado_en, t.cerrado_en from public.can_tratos t join public.can_etapas s on s.id = t.etapa_id left join public.can_companias m on m.id = t.compania_id left join public.can_contactos o on o.id = t.contacto_id
      where t.localidad_id = k.localidad_id and t.tipo = case p_accion when 'prospectos.listar' then 'PROSPECTO' else 'NEGOCIO' end and t.creado_en >= v_desde order by t.id desc limit n) z);
  elsif p_accion = 'contactos.listar' then
    return (select coalesce(jsonb_agg(z), '[]') from (select o.id, o.nombre, o.telefono, o.correo, m.nombre compania, o.creado_en from public.can_contactos o left join public.can_companias m on m.id = o.compania_id where o.localidad_id = k.localidad_id and o.activo and o.creado_en >= v_desde order by o.id desc limit n) z);
  elsif p_accion = 'etapa.cambiar' then
    select t.id, s.id into v, e from public.can_tratos t left join public.can_etapas s on s.localidad_id = t.localidad_id and s.tipo = t.tipo and s.activo and upper(s.nombre) = upper(btrim(p ->> 'etapa')) where t.localidad_id = k.localidad_id and t.id = (p ->> 'id')::bigint limit 1;
    if v is null or e is null then raise exception 'No existe ese registro o esa etapa.'; end if;
    update public.can_tratos set etapa_id = e, motivo_perdida = nullif(btrim(p ->> 'motivo'), '') where id = v; return jsonb_build_object('id', v);
  elsif p_accion = 'cobro.pagar' then
    update public.can_cobros set estado = 'PAGADO', medio = coalesce(left(p ->> 'medio', 40), 'Pasarela'), referencia = left(p ->> 'referencia', 120) where localidad_id = k.localidad_id and numero = (p ->> 'numero')::integer and estado in ('PENDIENTE', 'ENVIADO') returning id into v;
    if v is null then raise exception 'No hay un cobro pendiente con ese número.'; end if; return jsonb_build_object('id', v);
  end if;
  raise exception 'Acción no reconocida.';
end $$;
revoke all on function public.can_api(text, text, jsonb) from public; grant execute on function public.can_api(text, text, jsonb) to anon, authenticated;

-- ===== Parte 5 · Catálogo y desempeño =====
create or replace function public.can_catalogo(p_loc bigint, p_buscar text default null) returns jsonb
language sql stable security definer set search_path to '' as $$
  with x as (select p.id, coalesce(nullif(btrim(p.codigo_producto), ''), p.codigo::text) codigo, p.nombre, p.marca from public.productos p join public.localidades l on l.id = p.localidad_id where p.localidad_id = p_loc and l.organizacion_id = any (public.can_orgs(false)) and p.estado is distinct from 'INACTIVO'
    and (coalesce(btrim(p_buscar), '') = '' or p.nombre ilike '%' || btrim(p_buscar) || '%' or p.codigo_producto ilike btrim(p_buscar) || '%' or p.codigo::text = btrim(p_buscar)) order by p.nombre, p.id limit 200)
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'codigo', x.codigo, 'nombre', x.nombre, 'marca', x.marca, 'precio', (select precio from public.producto_precios where producto_id = x.id order by tipo_precio_id limit 1), 'existencia', (select sum(cantidad) from public.inventario_movimientos where producto_id = x.id and localidad_id = p_loc)) order by x.nombre, x.id), '[]') from x;
$$;
create or replace function public.can_desempeno(p_loc bigint, p_desde date, p_hasta date) returns jsonb
language sql stable security definer set search_path to '' as $$
  with l as (select id, organizacion_id from public.localidades where id = p_loc and organizacion_id = any (public.can_orgs(false))), r as (select p_desde::timestamp at time zone 'America/Guatemala' a, (p_hasta + 1)::timestamp at time zone 'America/Guatemala' b),
  p as (select p.id, coalesce(nullif(btrim(p.nombre), ''), p.usuario) nombre from public.perfiles p, l where p.id in (select responsable_id from public.can_tratos where localidad_id = l.id union select responsable_id from public.can_actividades where localidad_id = l.id union select perfil_id from public.can_equipo where localidad_id = l.id union select creado_por from public.can_conversaciones where localidad_id = l.id))
  select coalesce(jsonb_agg(z order by z.ganado desc, z.nombre), '[]') from (select p.nombre, coalesce((select meta from public.can_equipo where localidad_id = p_loc and perfil_id = p.id), 0) meta,
    (select count(*) from public.can_actividades a, r where a.localidad_id = p_loc and a.responsable_id = p.id and a.hecha_en >= r.a and a.hecha_en < r.b) hechas, (select count(*) from public.can_actividades a where a.localidad_id = p_loc and a.responsable_id = p.id and a.hecha_en is null and a.vence < now()) vencidas,
    (select count(*) from public.can_conversaciones c, r where c.localidad_id = p_loc and c.creado_por = p.id and c.contacto_id is not null and c.direccion = 'SALIENTE' and c.creado_en >= r.a and c.creado_en < r.b) mensajes, (select count(*) from public.can_tratos t, r where t.localidad_id = p_loc and t.tipo = 'PROSPECTO' and t.responsable_id = p.id and t.creado_en >= r.a and t.creado_en < r.b) prospectos,
    (select count(*) from public.can_tratos t, r where t.localidad_id = p_loc and t.tipo = 'NEGOCIO' and t.estado = 'GANADO' and t.responsable_id = p.id and t.cerrado_en >= r.a and t.cerrado_en < r.b) ganadas, (select coalesce(sum(valor), 0) from public.can_tratos t, r where t.localidad_id = p_loc and t.tipo = 'NEGOCIO' and t.estado = 'GANADO' and t.responsable_id = p.id and t.cerrado_en >= r.a and t.cerrado_en < r.b) ganado from p) z;
$$;
revoke all on function public.can_catalogo(bigint, text), public.can_desempeno(bigint, date, date) from public, anon; grant execute on function public.can_catalogo(bigint, text), public.can_desempeno(bigint, date, date) to authenticated;

notify pgrst, 'reload schema';
select 'Script 719 aplicado: equipo de ventas y canales de Canalización Clientes' as resultado;
