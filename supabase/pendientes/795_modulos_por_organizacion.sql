-- 795 · Cultivos y Avícola solo en las organizaciones que los tienen habilitados en Acceso Sistemas.
-- Una organización (o todas sus localidades) sin el módulo no lee, no registra ni recibe catálogos de cultivos o avícola,
-- tampoco desde el Super Administrador Global. Sin configuración propia, la organización conserva todos los módulos.
-- Se puede repetir. Si se vuelven a correr 728, 736 o 745, repetir este.
-- avi_organizaciones y avi_editables ya llevan el módulo de Concentrados (796): repetir este script no lo cierra.
begin;

create or replace function public.modulo_en_org(p_org bigint, p_modulo text) returns boolean language sql stable security definer set search_path = '' as $f$
  select not exists (select 1 from public.acceso_sistemas a where a.organizacion_id = p_org and a.localidad_id is null and not (p_modulo = any (a.modulos)))
      or exists (select 1 from public.acceso_sistemas a where a.organizacion_id = p_org and a.localidad_id is not null and p_modulo = any (a.modulos));
$f$;
revoke execute on function public.modulo_en_org(bigint, text) from public, anon;
grant execute on function public.modulo_en_org(bigint, text) to authenticated;

create or replace function public.cul_organizaciones() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where public.modulo_en_org(o.id, 'cultivo') and (public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id
    where p.id = (select auth.uid()) and p.activo and r.modulo = 'cultivo' and r.puede_ver)));
$f$;
create or replace function public.cul_editables() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where public.modulo_en_org(o.id, 'cultivo') and (public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id
    where p.id = (select auth.uid()) and p.activo and r.modulo = 'cultivo' and r.puede_ver and r.puede_editar)));
$f$;
create or replace function public.avi_organizaciones() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where (public.modulo_en_org(o.id, 'avicola') or public.modulo_en_org(o.id, 'concentrados')) and (public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id
    where p.id = (select auth.uid()) and p.activo and r.modulo in ('avicola', 'concentrados') and public.modulo_en_org(o.id, r.modulo) and r.puede_ver)));
$f$;
create or replace function public.avi_editables() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where (public.modulo_en_org(o.id, 'avicola') or public.modulo_en_org(o.id, 'concentrados')) and (public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id
    where p.id = (select auth.uid()) and p.activo and r.modulo in ('avicola', 'concentrados') and public.modulo_en_org(o.id, r.modulo) and r.puede_ver and r.puede_editar)));
$f$;
create or replace function public.cul_inventario_orgs() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where public.modulo_en_org(o.id, 'cultivo') and public.usuario_activo() and (public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id where p.id = (select auth.uid()) and p.activo and r.modulo in ('inventarios', 'cultivo') and r.puede_ver)));
$f$;

-- El catálogo sugerido de actividades de cultivos o avícola no se carga donde el módulo no está habilitado.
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
