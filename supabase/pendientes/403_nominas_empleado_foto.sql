-- Nóminas · fotografía del empleado (Catálogos › Empleados): columna foto_ruta y bucket privado «empleados».
-- La foto se guarda reducida (JPEG de 600 px como máximo) y se muestra con enlaces firmados temporales.
-- Requiere el script 402. Se puede ejecutar más de una vez.

alter table public.nom_empleados add column if not exists foto_ruta text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('empleados', 'empleados', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Leen los usuarios activos; suben, cambian y quitan quienes pueden editar catálogos.
drop policy if exists "empleados fotos: leer" on storage.objects;
create policy "empleados fotos: leer" on storage.objects for select to authenticated
  using (bucket_id = 'empleados' and public.usuario_activo());
drop policy if exists "empleados fotos: subir" on storage.objects;
create policy "empleados fotos: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'empleados' and public.puede_editar_catalogos());
drop policy if exists "empleados fotos: cambiar" on storage.objects;
create policy "empleados fotos: cambiar" on storage.objects for update to authenticated
  using (bucket_id = 'empleados' and public.puede_editar_catalogos()) with check (bucket_id = 'empleados' and public.puede_editar_catalogos());
drop policy if exists "empleados fotos: quitar" on storage.objects;
create policy "empleados fotos: quitar" on storage.objects for delete to authenticated
  using (bucket_id = 'empleados' and public.puede_editar_catalogos());

notify pgrst, 'reload schema';
select 'nóminas · fotografía del empleado aplicada' as resultado;
