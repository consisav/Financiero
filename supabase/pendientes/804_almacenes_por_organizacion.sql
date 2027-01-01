-- 804 · Almacenes y Logística solo en las organizaciones que lo tienen habilitado en Acceso Sistemas.
-- Una organización sin el módulo no lee ni registra nada del almacén, la carga o los documentos legales, tampoco desde el
-- Super Administrador Global. Sin configuración propia, la organización conserva todos los módulos.
-- Se puede repetir. Necesita 788 y 795; las copias de ambos ya llevan estos cambios.
begin;

create or replace function public.alm_organizaciones() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where public.modulo_en_org(o.id, 'almacenes') and (public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id where p.id = (select auth.uid()) and p.activo and r.modulo = 'almacenes' and r.puede_ver)));
$f$;
create or replace function public.alm_editables() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where public.modulo_en_org(o.id, 'almacenes') and (public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id where p.id = (select auth.uid()) and p.activo and r.modulo = 'almacenes' and r.puede_ver and r.puede_editar)));
$f$;

-- El catálogo sugerido de actividades del almacén no se carga donde el módulo no está habilitado.
create or replace function public.nom_tarea_tipos_cargar(p_localidad bigint, p_negocio text) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_localidad);
begin
  perform public.nom_marcaje_permiso(v_org);
  if not exists (select 1 from public.nom_tarea_tipos_base() where negocio = p_negocio) then raise exception 'No hay catálogo sugerido para ese tipo de negocio.'; end if;
  if (p_negocio = 'CULTIVO' and not public.modulo_en_org(v_org, 'cultivo')) or (p_negocio = 'AVÍCOLA' and not public.modulo_en_org(v_org, 'avicola')) or (p_negocio = 'ALMACENES' and not public.modulo_en_org(v_org, 'almacenes')) then raise exception 'Esta empresa no tiene habilitado ese sistema (Acceso Sistemas).'; end if;
  return public.nom_tarea_tipos_cargar_int(p_localidad, p_negocio);
end $f$;

commit;
notify pgrst, 'reload schema';
