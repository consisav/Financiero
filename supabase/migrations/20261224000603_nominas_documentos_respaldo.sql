-- 603 · Nóminas: documentos de respaldo de las suspensiones y de las retenciones de ISR.
--   · Suspensiones IGSS y licencias: un documento por suspensión (certificado del IGSS, constancia médica, etc.).
--   · Retenciones de ISR: los documentos que hagan falta por empleado o de toda la empresa, por mes o del año.
-- Los archivos (PDF o foto, hasta 10 MB) van al bucket privado «nominas-documentos», en la carpeta de su organización.
-- Como pueden llevar datos de salud, cada usuario abre solo los de sus organizaciones.
-- Requiere los scripts 397 y 401. Se puede ejecutar más de una vez.

-- ---------- Parte 1: suspensiones ----------
alter table public.nom_suspensiones add column if not exists documento_ruta text, add column if not exists documento_nombre text;
comment on column public.nom_suspensiones.documento_ruta is 'Ruta del documento de respaldo en el bucket nominas-documentos';
comment on column public.nom_suspensiones.documento_nombre is 'Nombre original del archivo de respaldo';

-- ---------- Parte 2: retenciones de ISR ----------
create table if not exists public.nom_retenciones_documentos (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  empleado_id bigint references public.nom_empleados (id),
  anio integer not null check (anio between 2000 and 2999),
  mes integer check (mes between 1 and 12),
  descripcion text,
  documento_ruta text not null unique,
  documento_nombre text not null,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);
comment on table public.nom_retenciones_documentos is 'Documentos físicos de las retenciones de ISR a asalariados. empleado_id nulo = de toda la empresa; mes nulo = de todo el año.';
create index if not exists nom_retenciones_documentos_anio on public.nom_retenciones_documentos (localidad_id, anio);
drop trigger if exists nom_retenciones_documentos_auditar on public.nom_retenciones_documentos;
create trigger nom_retenciones_documentos_auditar before insert or update on public.nom_retenciones_documentos for each row execute function public.auditar();
alter table public.nom_retenciones_documentos enable row level security;
revoke all on public.nom_retenciones_documentos from anon, authenticated;
grant select, insert, delete on public.nom_retenciones_documentos to authenticated;
drop policy if exists "nom_retenciones_documentos: leer" on public.nom_retenciones_documentos;
create policy "nom_retenciones_documentos: leer" on public.nom_retenciones_documentos for select to authenticated using (public.usuario_activo());
drop policy if exists "nom_retenciones_documentos: crear" on public.nom_retenciones_documentos;
create policy "nom_retenciones_documentos: crear" on public.nom_retenciones_documentos for insert to authenticated
  with check (public.puede_editar_catalogos()
    and exists (select 1 from public.localidades l where l.id = localidad_id and l.organizacion_id = nom_retenciones_documentos.organizacion_id)
    and (empleado_id is null or exists (select 1 from public.nom_empleados e where e.id = empleado_id and e.localidad_id = nom_retenciones_documentos.localidad_id)));
drop policy if exists "nom_retenciones_documentos: quitar" on public.nom_retenciones_documentos;
create policy "nom_retenciones_documentos: quitar" on public.nom_retenciones_documentos for delete to authenticated using (public.puede_editar_catalogos());
drop policy if exists "nom_retenciones_documentos: solo de la propia organizacion" on public.nom_retenciones_documentos;
create policy "nom_retenciones_documentos: solo de la propia organizacion" on public.nom_retenciones_documentos as restrictive for all to authenticated
  using ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones())))
  with check ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones())));

-- ---------- Parte 3: bucket privado y permisos de los archivos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nominas-documentos', 'nominas-documentos', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- La primera carpeta de la ruta es la organización.
drop policy if exists "nominas documentos: leer" on storage.objects;
create policy "nominas documentos: leer" on storage.objects for select to authenticated
  using (bucket_id = 'nominas-documentos' and public.usuario_activo()
    and ((select public.es_superadmin_global()) or (storage.foldername(name))[1] in (select unnest(public.mis_organizaciones())::text)));
drop policy if exists "nominas documentos: subir" on storage.objects;
create policy "nominas documentos: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'nominas-documentos' and public.puede_editar_catalogos()
    and ((select public.es_superadmin_global()) or (storage.foldername(name))[1] in (select unnest(public.mis_organizaciones())::text)));
drop policy if exists "nominas documentos: quitar" on storage.objects;
create policy "nominas documentos: quitar" on storage.objects for delete to authenticated
  using (bucket_id = 'nominas-documentos' and public.puede_editar_catalogos()
    and ((select public.es_superadmin_global()) or (storage.foldername(name))[1] in (select unnest(public.mis_organizaciones())::text)));

notify pgrst, 'reload schema';
select 'Script 603 aplicado: documentos de suspensiones y retenciones de ISR' as resultado;
