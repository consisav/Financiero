-- 607 · Recibos de cobro: imagen o PDF que respalda cada documento de pago (boleta de depósito, comprobante de transferencia).
--   · Se puede adjuntar, cambiar o quitar aunque el documento ya esté contabilizado o enlazado en Bancos: no cambia su valor ni su partida.
--   · El archivo (PDF, JPG, PNG o WEBP, hasta 10 MB) va al bucket privado «recibos-documentos», en la carpeta de su organización.
-- Se ejecuta después del script 593. Se puede ejecutar más de una vez.

-- ---------- Parte 1: columnas ----------
alter table public.recibo_venta_documentos add column if not exists documento_ruta text, add column if not exists documento_nombre text;
comment on column public.recibo_venta_documentos.documento_ruta is 'Ruta del comprobante en el bucket recibos-documentos';
comment on column public.recibo_venta_documentos.documento_nombre is 'Nombre original del archivo del comprobante';

-- ---------- Parte 2: adjuntar, cambiar o quitar ----------
-- p_ruta nula quita el adjunto. Devuelve la ruta del archivo anterior, para borrarlo.
create or replace function public.recibo_documento_adjuntar(p_doc bigint, p_ruta text, p_nombre text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare r record; v_anterior text;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede adjuntar el comprobante.'; end if;
  select v.organizacion_id, v.localidad_id, v.estado into r
    from public.recibo_venta_documentos d join public.recibos_venta v on v.id = d.recibo_id where d.id = p_doc;
  if not found or not (coalesce(public.es_superadmin_global(), false) or r.organizacion_id in (select unnest(public.mis_organizaciones()))) then
    raise exception 'El documento de pago no existe.';
  end if;
  if r.estado = 'ANULADO' then raise exception 'El recibo está anulado.'; end if;
  if p_ruta is not null and not starts_with(p_ruta, r.organizacion_id || '/' || r.localidad_id || '/') then
    raise exception 'El archivo no está en la carpeta de la empresa del recibo.';
  end if;
  select documento_ruta into v_anterior from public.recibo_venta_documentos where id = p_doc for update;
  update public.recibo_venta_documentos set documento_ruta = p_ruta, documento_nombre = case when p_ruta is not null then left(nullif(trim(p_nombre), ''), 200) end where id = p_doc;
  return nullif(v_anterior, p_ruta);
end;
$$;
revoke all on function public.recibo_documento_adjuntar(bigint, text, text) from public, anon;
grant execute on function public.recibo_documento_adjuntar(bigint, text, text) to authenticated;

-- ---------- Parte 3: bucket privado y permisos de los archivos ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recibos-documentos', 'recibos-documentos', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- La primera carpeta de la ruta es la organización.
drop policy if exists "recibos documentos: leer" on storage.objects;
create policy "recibos documentos: leer" on storage.objects for select to authenticated
  using (bucket_id = 'recibos-documentos' and public.usuario_activo()
    and ((select public.es_superadmin_global()) or (storage.foldername(name))[1] in (select unnest(public.mis_organizaciones())::text)));
drop policy if exists "recibos documentos: subir" on storage.objects;
create policy "recibos documentos: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'recibos-documentos' and public.puede_editar_catalogos()
    and ((select public.es_superadmin_global()) or (storage.foldername(name))[1] in (select unnest(public.mis_organizaciones())::text)));
drop policy if exists "recibos documentos: quitar" on storage.objects;
create policy "recibos documentos: quitar" on storage.objects for delete to authenticated
  using (bucket_id = 'recibos-documentos' and public.puede_editar_catalogos()
    and ((select public.es_superadmin_global()) or (storage.foldername(name))[1] in (select unnest(public.mis_organizaciones())::text)));

notify pgrst, 'reload schema';
select 'Script 607 aplicado: comprobantes de los documentos de pago del recibo' as resultado;
