-- =============================================================================
-- 724 · Canalización Clientes: grabar las llamadas de la central
--   Graba el navegador de quien usa la extensión y el audio queda en un depósito
--   privado. Lo escuchan quienes participaron y los administradores. Cada empresa
--   decide: no grabar, grabar con un botón o grabar siempre. La otra persona
--   recibe un aviso. Empieza apagado.
-- Se puede repetir: no borra datos. Requiere el 717 y el 720.
-- =============================================================================

-- ===== Parte 1 · Tablas =====
create table if not exists public.can_grabacion_modo (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null unique references public.localidades(id),
  modo text not null default 'NO' check (modo in ('NO', 'MANUAL', 'AUTO'))
);
create table if not exists public.can_grabaciones (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  llamada_id bigint not null references public.can_llamadas(id) on delete cascade, perfil_id uuid references public.perfiles(id) on delete set null, ruta text not null unique,
  estado text not null default 'GRABANDO' check (estado in ('GRABANDO', 'LISTA', 'ELIMINADA')), segundos integer check (segundos >= 0), tamano bigint, creado_en timestamptz not null default now(),
  eliminado_por uuid references public.perfiles(id) on delete set null, eliminado_en timestamptz
);
create index if not exists can_grabaciones_loc on public.can_grabaciones (localidad_id, creado_en);
create index if not exists can_grabaciones_llamada_id on public.can_grabaciones (llamada_id);
create index if not exists can_grabaciones_organizacion_id on public.can_grabaciones (organizacion_id);
create index if not exists can_grabaciones_perfil_id on public.can_grabaciones (perfil_id) where perfil_id is not null;
create index if not exists can_grabaciones_eliminado_por on public.can_grabaciones (eliminado_por) where eliminado_por is not null;
create index if not exists can_grabacion_modo_organizacion_id on public.can_grabacion_modo (organizacion_id);
do $$ declare t text; begin
  foreach t in array array['can_grabacion_modo', 'can_grabaciones'] loop
    execute format('drop trigger if exists a_preparar on public.%I', t);
    execute format('create trigger a_preparar before insert or update on public.%I for each row execute function public.can_preparar()', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('drop policy if exists "leer" on public.%I', t);
  end loop;
end $$;
-- Las escuchan quienes participaron en la llamada, quien grabó y los administradores. Todo cambio pasa por las funciones.
create policy "leer" on public.can_grabaciones for select to authenticated using (organizacion_id = any ((select public.can_orgs(false))::bigint[])
  and (perfil_id = (select auth.uid()) or (select public.puede_editar_catalogos()) or exists (select 1 from public.can_llamadas l where l.id = can_grabaciones.llamada_id and (l.origen_id = (select auth.uid()) or l.destino_id = (select auth.uid())))));
grant select on public.can_grabaciones to authenticated;

-- ===== Parte 2 · Depósito privado =====
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('canalizacion-llamadas', 'canalizacion-llamadas', false, 52428800, '{audio/webm,audio/mp4,audio/ogg}') on conflict (id) do nothing;
drop policy if exists "llamadas grabadas: leer" on storage.objects; drop policy if exists "llamadas grabadas: subir" on storage.objects; drop policy if exists "llamadas grabadas: quitar" on storage.objects;
create policy "llamadas grabadas: leer" on storage.objects for select to authenticated using (bucket_id = 'canalizacion-llamadas' and exists (select 1 from public.can_grabaciones g where g.ruta = objects.name));
-- Solo quien inició la grabación sube su archivo, una vez.
create policy "llamadas grabadas: subir" on storage.objects for insert to authenticated with check (bucket_id = 'canalizacion-llamadas' and exists (select 1 from public.can_grabaciones g where g.ruta = objects.name and g.perfil_id = (select auth.uid()) and g.estado = 'GRABANDO'));
create policy "llamadas grabadas: quitar" on storage.objects for delete to authenticated using (bucket_id = 'canalizacion-llamadas' and (select public.puede_editar_catalogos()) and exists (select 1 from public.can_grabaciones g where g.ruta = objects.name and g.organizacion_id = any ((select public.can_orgs(true))::bigint[])));

-- ===== Parte 3 · Funciones =====
create or replace function public.can_grab_modo(p_loc bigint) returns text
language plpgsql stable security definer set search_path to '' as $$
begin
  perform public.can_tel_permiso(p_loc); return coalesce((select modo from public.can_grabacion_modo where localidad_id = p_loc), 'NO');
end $$;
create or replace function public.can_grab_configurar(p_loc bigint, p_modo text) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not public.puede_editar_catalogos() or not exists (select 1 from public.localidades where id = p_loc and organizacion_id = any (public.can_orgs(true))) then raise exception 'Solo un administrador puede configurar las grabaciones.' using errcode = '42501'; end if;
  if p_modo is null or p_modo not in ('NO', 'MANUAL', 'AUTO') then raise exception 'Elige cuándo grabar.'; end if;
  insert into public.can_grabacion_modo (localidad_id, modo) values (p_loc, p_modo) on conflict (localidad_id) do update set modo = excluded.modo;
end $$;
-- Autoriza una grabación y reserva su archivo. Solo durante la llamada y desde el equipo que la atiende.
create or replace function public.can_grab_iniciar(p_id bigint, p_disp uuid, p_tipo text) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare u uuid := (select auth.uid()); l public.can_llamadas; g public.can_grabaciones;
begin
  select * into l from public.can_llamadas where id = p_id and estado = 'EN_CURSO'; if l.id is null then raise exception 'La llamada todavía no está en curso.'; end if;
  if ((l.origen_disp = p_disp and l.origen_id = u) or (l.destino_disp = p_disp and l.destino_id = u)) is not true then raise exception 'Esta llamada no es tuya.' using errcode = '42501'; end if;
  if public.can_grab_modo(l.localidad_id) = 'NO' then raise exception 'La grabación de llamadas está apagada en esta empresa.'; end if;
  if p_tipo is null or p_tipo not in ('webm', 'mp4', 'ogg') then raise exception 'Este navegador no puede grabar la llamada.'; end if;
  insert into public.can_grabaciones (localidad_id, llamada_id, perfil_id, ruta) values (l.localidad_id, l.id, u, format('%s/%s/%s.%s', l.organizacion_id, l.localidad_id, gen_random_uuid(), p_tipo)) returning * into g;
  return jsonb_build_object('id', g.id, 'ruta', g.ruta);
end $$;
create or replace function public.can_grab_cerrar(p_id bigint, p_segundos integer) returns void
language plpgsql security definer set search_path to '' as $$
declare g public.can_grabaciones; v_t bigint;
begin
  select * into g from public.can_grabaciones where id = p_id and perfil_id = (select auth.uid()) for update; if g.id is null then raise exception 'La grabación no existe.'; end if;
  if g.estado <> 'GRABANDO' then return; end if;
  select (metadata ->> 'size')::bigint into v_t from storage.objects where bucket_id = 'canalizacion-llamadas' and name = g.ruta; if not found then raise exception 'El audio todavía no se ha guardado.'; end if;
  update public.can_grabaciones set estado = 'LISTA', segundos = greatest(0, p_segundos), tamano = v_t where id = g.id;
end $$;
-- El archivo se elimina primero desde la aplicación; aquí queda constancia de quién lo hizo.
create or replace function public.can_grab_quitar(p_id bigint) returns void
language plpgsql security definer set search_path to '' as $$
declare g public.can_grabaciones;
begin
  select * into g from public.can_grabaciones where id = p_id for update;
  if g.id is null or not public.puede_editar_catalogos() or not (g.organizacion_id = any (public.can_orgs(true))) then raise exception 'Solo un administrador puede eliminar grabaciones.' using errcode = '42501'; end if;
  if exists (select 1 from storage.objects where bucket_id = 'canalizacion-llamadas' and name = g.ruta) then raise exception 'El audio no se pudo eliminar. Inténtalo de nuevo.'; end if;
  update public.can_grabaciones set estado = 'ELIMINADA', eliminado_por = (select auth.uid()), eliminado_en = now() where id = g.id and estado <> 'ELIMINADA';
end $$;
revoke all on function public.can_grab_modo(bigint), public.can_grab_configurar(bigint, text), public.can_grab_iniciar(bigint, uuid, text), public.can_grab_cerrar(bigint, integer), public.can_grab_quitar(bigint) from public, anon;
grant execute on function public.can_grab_modo(bigint), public.can_grab_configurar(bigint, text), public.can_grab_iniciar(bigint, uuid, text), public.can_grab_cerrar(bigint, integer), public.can_grab_quitar(bigint) to authenticated;

notify pgrst, 'reload schema';
select 'Script 724 aplicado: grabación de llamadas de Canalización Clientes' as resultado;
