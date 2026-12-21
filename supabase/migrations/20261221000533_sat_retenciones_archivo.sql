-- Script 533 · Retenciones del período: guarda el PDF (o foto) de cada constancia cargada para verlo después.
-- Bucket privado «sat-retenciones»: lo leen los usuarios activos; lo suben y quitan quienes cargan retenciones.
alter table public.sat_retenciones_cargadas add column if not exists archivo_ruta text;
comment on column public.sat_retenciones_cargadas.archivo_ruta is 'Ruta del PDF o imagen de la constancia en el bucket sat-retenciones';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sat-retenciones', 'sat-retenciones', false, 15728640, array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "sat retenciones archivo: leer" on storage.objects;
create policy "sat retenciones archivo: leer" on storage.objects for select to authenticated
  using (bucket_id = 'sat-retenciones' and public.usuario_activo());
drop policy if exists "sat retenciones archivo: subir" on storage.objects;
create policy "sat retenciones archivo: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'sat-retenciones' and public.puede_editar_catalogos());
drop policy if exists "sat retenciones archivo: quitar" on storage.objects;
create policy "sat retenciones archivo: quitar" on storage.objects for delete to authenticated
  using (bucket_id = 'sat-retenciones' and public.puede_editar_catalogos());

notify pgrst, 'reload schema';
select 'Script 533 aplicado: PDF de las constancias de retención' as resultado;
