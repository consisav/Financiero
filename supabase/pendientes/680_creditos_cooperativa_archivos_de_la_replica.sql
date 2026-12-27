-- Script 680 · Créditos Cooperativa: abrir en la empresa copiada los documentos y fotografías de la réplica (script 666).
--   La réplica apunta a los archivos de la organización de origen y hasta ahora solo los abría quien tenía acceso a ella.
--   Ahora también los abre quien puede ver Créditos en la organización de la copia. Solo lectura, y solo los archivos que se copiaron:
--   se comprueba contra cre_replicas y contra el registro original, así que escribir otra ruta en un documento no da acceso a su archivo.
--   No copia ni borra archivos. Requiere 655, 659 y 666; si se vuelve a ejecutar el 655 o el 659, ejecutar después este. Se puede ejecutar de nuevo.
set lock_timeout = '20s';
create index if not exists cre_replicas_origen_idx on public.cre_replicas (tabla, origen_id);

create or replace function public.cre_archivo_replica(p_ruta text) returns boolean language sql stable security definer set search_path = '' as $f$
  select exists (select 1 from public.cre_documentos o join public.cre_replicas r on r.tabla = 'cre_documentos' and r.origen_id = o.id
                 join public.cre_documentos c on c.id = r.copia_id and c.ruta = o.ruta where o.ruta = p_ruta and public.cre_ve(c.organizacion_id))
      or exists (select 1 from public.cre_asociados o join public.cre_replicas r on r.tabla = 'cre_asociados' and r.origen_id = o.id
                 join public.cre_asociados c on c.id = r.copia_id and c.foto_ruta = o.foto_ruta where o.foto_ruta = p_ruta and public.cre_ve(c.organizacion_id));
$f$;
revoke all on function public.cre_archivo_replica(text) from public, anon;
grant execute on function public.cre_archivo_replica(text) to authenticated;

drop policy if exists "creditos: leer" on storage.objects;
create policy "creditos: leer" on storage.objects for select to authenticated
  using (bucket_id = 'creditos' and (public.cre_ve(public.cre_archivo_org(name)) or public.cre_archivo_replica(name)));
select 'Archivos de la réplica de créditos: listos.' as resultado;
