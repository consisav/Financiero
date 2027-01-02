-- 823 · Compras: la factura del proveedor se guarda con la compra
-- Ingreso de compras lee la factura (foto, PDF o XML) y la deja adjunta. Este script agrega:
--   1) compras.factura_archivos: los archivos de la factura (ruta, nombre y tipo) y compras.autorizacion: el número de
--      autorización de la SAT, que no se puede repetir entre las compras activas de una empresa.
--   2) El almacén privado «compras-facturas»: cada usuario ve y sube solo las facturas de sus empresas.
-- Se puede ejecutar varias veces. Cada parte funciona sola. No cambia ni borra compras.

-- ---------- Parte 1: columnas ----------
alter table public.compras add column if not exists factura_archivos jsonb not null default '[]'::jsonb;
alter table public.compras add column if not exists autorizacion text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'compras_factura_archivos_check' and conrelid = 'public.compras'::regclass) then
    alter table public.compras add constraint compras_factura_archivos_check check (jsonb_typeof(factura_archivos) = 'array') not valid;
  end if;
end $$;
comment on column public.compras.factura_archivos is 'Factura del proveedor adjunta: [{ruta, nombre, tipo}] en el almacén compras-facturas';
comment on column public.compras.autorizacion is 'Número de autorización de la SAT (FEL) leído de la factura';
create unique index if not exists compras_autorizacion_uk on public.compras (localidad_id, upper(autorizacion)) where estado = 'ACTIVA' and autorizacion is not null;

-- ---------- Parte 2: almacén de archivos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('compras-facturas', 'compras-facturas', false, 15728640, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/xml', 'application/xml', 'application/zip'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "compras facturas: leer" on storage.objects;
create policy "compras facturas: leer" on storage.objects for select to authenticated
  using (bucket_id = 'compras-facturas' and (select public.usuario_activo()) and ((select public.es_superadmin_global()) or (storage.foldername(name))[1] = any ((select public.mis_localidades())::text[])));
drop policy if exists "compras facturas: subir" on storage.objects;
create policy "compras facturas: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'compras-facturas' and (select public.puede_editar_catalogos()) and ((select public.es_superadmin_global()) or (storage.foldername(name))[1] = any ((select public.mis_localidades())::text[])));
-- Solo se retira un archivo propio que no quedó en ninguna compra (registro que no se completó).
drop policy if exists "compras facturas: quitar" on storage.objects;
create policy "compras facturas: quitar" on storage.objects for delete to authenticated
  using (bucket_id = 'compras-facturas' and owner = (select auth.uid()) and not exists (
    select 1 from public.compras c where c.localidad_id::text = (storage.foldername(objects.name))[1] and c.factura_archivos @> jsonb_build_array(jsonb_build_object('ruta', objects.name))));

notify pgrst, 'reload schema';
