-- Nóminas › Órdenes de trabajo · factura de venta (FEL) y documentos adjuntos.
-- Agrega a la orden los datos de la factura FEL (serie, No. DTE, autorización, fecha, monto y cliente; y el
-- enlace a la factura de venta cuando se elige de Facturación/Ventas) y las rutas de los adjuntos: la imagen
-- o PDF de la factura y la orden firmada por el cliente. Los archivos van al bucket privado «ordenes-trabajo»
-- y se muestran con enlaces firmados temporales.
-- Requiere el script 409 (órdenes de trabajo). Se puede ejecutar más de una vez.

alter table public.nom_ordenes_trabajo
  add column if not exists factura_venta_id bigint,
  add column if not exists fel_serie text,
  add column if not exists fel_numero text,
  add column if not exists fel_autorizacion text,
  add column if not exists fel_fecha date,
  add column if not exists fel_monto numeric(14, 2),
  add column if not exists fel_cliente text,
  add column if not exists adj_factura text,
  add column if not exists adj_firmada text;

comment on column public.nom_ordenes_trabajo.factura_venta_id is 'Factura de venta (facturas_venta.id) elegida en la orden; los datos FEL se copian a fel_*.';
comment on column public.nom_ordenes_trabajo.adj_factura is 'Ruta en el bucket ordenes-trabajo de la imagen o PDF de la factura.';
comment on column public.nom_ordenes_trabajo.adj_firmada is 'Ruta en el bucket ordenes-trabajo de la orden firmada por el cliente.';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ordenes-trabajo', 'ordenes-trabajo', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Leen los usuarios activos; suben, cambian y quitan quienes pueden editar (igual que las órdenes).
drop policy if exists "ordenes trabajo adjuntos: leer" on storage.objects;
create policy "ordenes trabajo adjuntos: leer" on storage.objects for select to authenticated
  using (bucket_id = 'ordenes-trabajo' and public.usuario_activo());
drop policy if exists "ordenes trabajo adjuntos: subir" on storage.objects;
create policy "ordenes trabajo adjuntos: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'ordenes-trabajo' and public.puede_editar_catalogos());
drop policy if exists "ordenes trabajo adjuntos: cambiar" on storage.objects;
create policy "ordenes trabajo adjuntos: cambiar" on storage.objects for update to authenticated
  using (bucket_id = 'ordenes-trabajo' and public.puede_editar_catalogos()) with check (bucket_id = 'ordenes-trabajo' and public.puede_editar_catalogos());
drop policy if exists "ordenes trabajo adjuntos: quitar" on storage.objects;
create policy "ordenes trabajo adjuntos: quitar" on storage.objects for delete to authenticated
  using (bucket_id = 'ordenes-trabajo' and public.puede_editar_catalogos());

notify pgrst, 'reload schema';
select 'órdenes de trabajo · factura FEL y adjuntos aplicado' as resultado;
