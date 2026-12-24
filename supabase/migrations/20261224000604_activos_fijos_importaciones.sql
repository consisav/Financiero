-- 604 · Activos fijos: respaldo de cada importación del inventario (Excel, PDF o escaneado).
--   · af_importaciones: quién importó, cuándo, qué archivo y cuántos activos dio de alta o completó.
--   · af_activos.importacion_id: de qué importación viene cada activo.
--   · El archivo original (hasta 20 MB) va al bucket privado «activos-inventarios», en la carpeta de su organización.
-- Requiere los scripts 397 y 399. Se puede ejecutar más de una vez.

-- ---------- Parte 1: registro de importaciones ----------
create table if not exists public.af_importaciones (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  archivo_nombre text not null,
  archivo_ruta text not null unique,
  saldo_fecha date,
  nuevos integer not null default 0,
  completados integer not null default 0,
  costo_total numeric(18, 2) not null default 0,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz default now(), modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);
comment on table public.af_importaciones is 'Importaciones del inventario de activos fijos con su archivo original de respaldo.';
create index if not exists af_importaciones_localidad on public.af_importaciones (localidad_id, id desc);
alter table public.af_activos add column if not exists importacion_id bigint references public.af_importaciones (id) on delete set null;
comment on column public.af_activos.importacion_id is 'Importación del inventario de la que viene el activo.';
create index if not exists af_activos_importacion on public.af_activos (importacion_id);
drop trigger if exists af_importaciones_auditar on public.af_importaciones;
create trigger af_importaciones_auditar before insert or update on public.af_importaciones for each row execute function public.auditar();
alter table public.af_importaciones enable row level security;
revoke all on public.af_importaciones from anon, authenticated;
grant select, insert, delete on public.af_importaciones to authenticated;
drop policy if exists "af_importaciones: leer" on public.af_importaciones;
create policy "af_importaciones: leer" on public.af_importaciones for select to authenticated using (public.usuario_activo());
drop policy if exists "af_importaciones: crear" on public.af_importaciones;
create policy "af_importaciones: crear" on public.af_importaciones for insert to authenticated
  with check (public.puede_editar_catalogos()
    and exists (select 1 from public.localidades l where l.id = localidad_id and l.organizacion_id = af_importaciones.organizacion_id));
drop policy if exists "af_importaciones: quitar" on public.af_importaciones;
create policy "af_importaciones: quitar" on public.af_importaciones for delete to authenticated using (public.puede_editar_catalogos());
drop policy if exists "af_importaciones: solo de la propia organizacion" on public.af_importaciones;
create policy "af_importaciones: solo de la propia organizacion" on public.af_importaciones as restrictive for all to authenticated
  using ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones())))
  with check ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones())));

-- ---------- Parte 2: bucket privado y permisos de los archivos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('activos-inventarios', 'activos-inventarios', false, 20971520, array['application/pdf', 'image/jpeg', 'image/png', 'text/csv', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- La primera carpeta de la ruta es la organización.
drop policy if exists "activos inventarios: leer" on storage.objects;
create policy "activos inventarios: leer" on storage.objects for select to authenticated
  using (bucket_id = 'activos-inventarios' and public.usuario_activo()
    and ((select public.es_superadmin_global()) or (storage.foldername(name))[1] in (select unnest(public.mis_organizaciones())::text)));
drop policy if exists "activos inventarios: subir" on storage.objects;
create policy "activos inventarios: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'activos-inventarios' and public.puede_editar_catalogos()
    and ((select public.es_superadmin_global()) or (storage.foldername(name))[1] in (select unnest(public.mis_organizaciones())::text)));
drop policy if exists "activos inventarios: quitar" on storage.objects;
create policy "activos inventarios: quitar" on storage.objects for delete to authenticated
  using (bucket_id = 'activos-inventarios' and public.puede_editar_catalogos()
    and ((select public.es_superadmin_global()) or (storage.foldername(name))[1] in (select unnest(public.mis_organizaciones())::text)));

notify pgrst, 'reload schema';
select 'Script 604 aplicado: importaciones del inventario de activos fijos' as resultado;
