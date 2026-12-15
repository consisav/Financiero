-- Activos fijos · fotografía del activo.
-- Agrega a la ficha la ruta de la fotografía. Las imágenes van al bucket privado «activos-fijos» (JPG, PNG o WEBP,
-- hasta 10 MB) y se muestran con enlaces firmados temporales.
-- Requiere el script 399 (activos fijos). Se puede ejecutar más de una vez.

alter table public.af_activos add column if not exists foto_ruta text;
comment on column public.af_activos.foto_ruta is 'Ruta en el bucket activos-fijos de la fotografía del activo.';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('activos-fijos', 'activos-fijos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Leen los usuarios activos; suben, cambian y quitan quienes pueden editar (igual que la ficha del activo).
drop policy if exists "activos fijos fotos: leer" on storage.objects;
create policy "activos fijos fotos: leer" on storage.objects for select to authenticated
  using (bucket_id = 'activos-fijos' and public.usuario_activo());
drop policy if exists "activos fijos fotos: subir" on storage.objects;
create policy "activos fijos fotos: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'activos-fijos' and public.puede_editar_catalogos());
drop policy if exists "activos fijos fotos: cambiar" on storage.objects;
create policy "activos fijos fotos: cambiar" on storage.objects for update to authenticated
  using (bucket_id = 'activos-fijos' and public.puede_editar_catalogos()) with check (bucket_id = 'activos-fijos' and public.puede_editar_catalogos());
drop policy if exists "activos fijos fotos: quitar" on storage.objects;
create policy "activos fijos fotos: quitar" on storage.objects for delete to authenticated
  using (bucket_id = 'activos-fijos' and public.puede_editar_catalogos());

notify pgrst, 'reload schema';
select 'activos fijos · fotografía aplicado' as resultado;
