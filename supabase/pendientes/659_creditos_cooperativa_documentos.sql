-- Script 659 · Créditos Cooperativa: documentos del sistema anterior.
--   1. El depósito privado «creditos» acepta también Word, Excel, ZIP, video MP4, RTF y texto, de hasta 50 MB.
--   2. Un documento puede quedar unido a su evento (respaldo de una exoneración) y al crédito.
--   3. Un archivo que usan varios registros (el mismo expediente en dos empresas) no se borra mientras alguno lo use.
-- Requiere 655 y 656. Se puede ejecutar de nuevo. No contiene datos.
set lock_timeout = '20s';

update storage.buckets set file_size_limit = 52428800, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel',
  'application/zip', 'video/mp4', 'application/rtf', 'text/plain']
where id = 'creditos';

alter table public.cre_documentos add column if not exists evento_id bigint references public.cre_eventos(id) on delete set null;
create index if not exists cre_documentos_ruta on public.cre_documentos (ruta);
create index if not exists cre_documentos_evento on public.cre_documentos (evento_id) where evento_id is not null;
create index if not exists cre_documentos_credito on public.cre_documentos (credito_id);
create index if not exists cre_asociados_foto on public.cre_asociados (foto_ruta) where foto_ruta is not null;

create or replace function public.cre_archivo_en_uso(p_ruta text) returns boolean language sql stable security definer set search_path = '' as $f$
  select exists (select 1 from public.cre_documentos where ruta = p_ruta) or exists (select 1 from public.cre_asociados where foto_ruta = p_ruta);
$f$;
revoke execute on function public.cre_archivo_en_uso(text) from public, anon;
grant execute on function public.cre_archivo_en_uso(text) to authenticated;
drop policy if exists "creditos: quitar" on storage.objects;
create policy "creditos: quitar" on storage.objects for delete to authenticated using (bucket_id = 'creditos' and public.cre_edita(public.cre_archivo_org(name)) and not public.cre_archivo_en_uso(name));
notify pgrst, 'reload schema';
select 'Créditos Cooperativa: listo para recibir los documentos del sistema anterior.' as resultado;
