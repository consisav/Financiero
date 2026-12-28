-- 693 · Hospital: copia firmada de los documentos de ingreso (PDF o fotografía adjunta a cada documento).
-- Se puede ejecutar varias veces: no borra ni cambia lo ya adjuntado. Requiere 641 (documentos de ingreso) y 686 (datos por empresa).
begin;

-- ---------- Parte 1: tabla ----------
create table if not exists public.hos_documento_archivos (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones(id),
  localidad_id bigint not null references public.localidades(id),
  documento_id bigint not null references public.hos_documentos(id) on delete cascade,
  ruta text not null unique,
  nombre text not null check (length(nombre) between 1 and 200),
  tipo text not null check (tipo in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  tamano bigint check (tamano >= 0),
  estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'RETIRADO')),
  motivo_retiro text,
  usuario text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz not null default now(),
  modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  check (estado = 'VIGENTE' or nullif(trim(motivo_retiro), '') is not null)
);
create index if not exists hos_documento_archivos_doc on public.hos_documento_archivos (documento_id);
comment on table public.hos_documento_archivos is 'Copias firmadas de los documentos de ingreso. Los archivos están en el bucket privado hospital-documentos; una copia equivocada se retira con su motivo y queda en el historial.';

-- ---------- Parte 2: reglas ----------
create or replace function public.hos_documento_archivo_proteger() returns trigger language plpgsql security definer set search_path = '' as $f$
declare d record;
begin
  if tg_op = 'INSERT' then
    select numero, organizacion_id, localidad_id, estado into d from public.hos_documentos where id = new.documento_id;
    if not found then raise exception 'El documento ya no existe.'; end if;
    if d.estado = 'ANULADO' then raise exception 'El documento % está anulado: no se le adjuntan archivos.', d.numero; end if;
    new.organizacion_id := d.organizacion_id; new.localidad_id := d.localidad_id;
    if new.ruta not like format('%s/%s/%s/%%', d.organizacion_id, d.localidad_id, new.documento_id) then raise exception 'El archivo no corresponde a este documento.'; end if;
    new.estado := 'VIGENTE'; new.motivo_retiro := null;
    new.usuario := coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA');
  else
    if old.estado = 'RETIRADO' then raise exception 'Ese archivo ya fue retirado.'; end if;
    new.organizacion_id := old.organizacion_id; new.localidad_id := old.localidad_id; new.documento_id := old.documento_id;
    new.ruta := old.ruta; new.nombre := old.nombre; new.tipo := old.tipo; new.tamano := old.tamano; new.usuario := old.usuario;
  end if;
  return new;
end $f$;
revoke all on function public.hos_documento_archivo_proteger() from public, anon, authenticated;
drop trigger if exists aa_empresa_propia on public.hos_documento_archivos;
create trigger aa_empresa_propia before insert or update or delete on public.hos_documento_archivos for each row execute function public.hos_empresa_propia();
drop trigger if exists hos_documento_archivos_auditar on public.hos_documento_archivos;
create trigger hos_documento_archivos_auditar before insert or update on public.hos_documento_archivos for each row execute function public.auditar();
drop trigger if exists ab_proteger on public.hos_documento_archivos;
create trigger ab_proteger before insert or update on public.hos_documento_archivos for each row execute function public.hos_documento_archivo_proteger();

-- ---------- Parte 3: permisos (los mismos de los documentos; no se borran, se retiran) ----------
alter table public.hos_documento_archivos enable row level security;
revoke all on public.hos_documento_archivos from anon, authenticated;
grant select, insert, update on public.hos_documento_archivos to authenticated;
drop policy if exists "hos_documento_archivos: leer" on public.hos_documento_archivos;
create policy "hos_documento_archivos: leer" on public.hos_documento_archivos for select to authenticated using (public.usuario_activo());
drop policy if exists "hos_documento_archivos: adjuntar" on public.hos_documento_archivos;
create policy "hos_documento_archivos: adjuntar" on public.hos_documento_archivos for insert to authenticated with check (public.puede_editar_catalogos());
drop policy if exists "hos_documento_archivos: retirar" on public.hos_documento_archivos;
create policy "hos_documento_archivos: retirar" on public.hos_documento_archivos for update to authenticated using (public.puede_editar_catalogos()) with check (public.puede_editar_catalogos());
drop policy if exists "solo mis empresas" on public.hos_documento_archivos;
create policy "solo mis empresas" on public.hos_documento_archivos as restrictive for all to authenticated
  using ((select public.es_superadmin_global()) or organizacion_id = any ((select public.mis_organizaciones())::bigint[]))
  with check ((select public.es_superadmin_global()) or organizacion_id = any ((select public.mis_organizaciones())::bigint[]));

-- ---------- Parte 4: archivos (bucket privado, carpeta organización/empresa/documento) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hospital-documentos', 'hospital-documentos', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
-- El documento se busca con los permisos de quien consulta: solo se llega a los de sus empresas.
drop policy if exists "hospital documentos: leer" on storage.objects;
create policy "hospital documentos: leer" on storage.objects for select to authenticated using (bucket_id = 'hospital-documentos' and public.usuario_activo()
  and exists (select 1 from public.hos_documentos d where d.id::text = (storage.foldername(objects.name))[3] and d.organizacion_id::text = (storage.foldername(objects.name))[1]));
drop policy if exists "hospital documentos: subir" on storage.objects;
create policy "hospital documentos: subir" on storage.objects for insert to authenticated with check (bucket_id = 'hospital-documentos' and public.puede_editar_catalogos()
  and exists (select 1 from public.hos_documentos d where d.id::text = (storage.foldername(objects.name))[3] and d.organizacion_id::text = (storage.foldername(objects.name))[1]
    and d.localidad_id::text = (storage.foldername(objects.name))[2] and d.estado <> 'ANULADO'));
-- Solo se quita un archivo recién subido que no quedó registrado (si falló el registro).
drop policy if exists "hospital documentos: quitar" on storage.objects;
create policy "hospital documentos: quitar" on storage.objects for delete to authenticated using (bucket_id = 'hospital-documentos' and owner = (select auth.uid())
  and not exists (select 1 from public.hos_documento_archivos a where a.ruta = objects.name));

notify pgrst, 'reload schema';
commit;
select 'Script 693 aplicado: copia firmada de los documentos de ingreso' as resultado;
