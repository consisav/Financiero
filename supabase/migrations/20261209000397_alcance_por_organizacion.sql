-- 397 · Cada usuario ve solo su organización (organizaciones, empresas / sucursales y usuarios).
-- Solo el Super Administrador Global ve todas las organizaciones, empresas y usuarios. Los demás (Super Administrador
-- de organización, administradores y usuarios) ven únicamente las organizaciones a las que pertenecen: la de su perfil
-- y las de las empresas que tienen asignadas (perfil_empresas).
-- Se agregan políticas RESTRICTIVAS de lectura: se suman a las que ya existen (no las reemplazan), así que nada que hoy
-- esté prohibido pasa a estar permitido. Las funciones security definer (crear usuario, cambiar empresa, etc.) no
-- cambian. Se puede ejecutar varias veces.

-- Organizaciones del usuario conectado (sin pasar por las políticas, para que no se llamen a sí mismas).
create or replace function public.mis_organizaciones() returns bigint[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct x), '{}')
    from (select organizacion_id as x from public.perfiles where id = (select auth.uid()) and organizacion_id is not null
          union
          select organizacion_id from public.perfil_empresas where perfil_id = (select auth.uid()) and activo) s;
$$;
revoke execute on function public.mis_organizaciones() from public, anon;
grant execute on function public.mis_organizaciones() to authenticated;

-- Organizaciones
drop policy if exists "organizaciones: solo la propia" on public.organizaciones;
create policy "organizaciones: solo la propia" on public.organizaciones as restrictive for select to authenticated
  using ((select public.es_superadmin_global()) or id in (select unnest(public.mis_organizaciones())));

-- Empresas / sucursales (localidades)
drop policy if exists "localidades: solo de la propia organizacion" on public.localidades;
create policy "localidades: solo de la propia organizacion" on public.localidades as restrictive for select to authenticated
  using ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones())));

-- Usuarios: el propio, los de su organización y el Super Administrador Global (su nombre aparece en «Grabado por»).
drop policy if exists "perfiles: solo de la propia organizacion" on public.perfiles;
create policy "perfiles: solo de la propia organizacion" on public.perfiles as restrictive for select to authenticated
  using (id = (select auth.uid()) or es_global or (select public.es_superadmin_global())
         or organizacion_id in (select unnest(public.mis_organizaciones())));

-- Usuarios por crear (migrados)
drop policy if exists "usuarios_migrados: solo de la propia organizacion" on public.usuarios_migrados;
create policy "usuarios_migrados: solo de la propia organizacion" on public.usuarios_migrados as restrictive for select to authenticated
  using ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones())));

-- Empresas asignadas a cada usuario
drop policy if exists "perfil_empresas: solo de la propia organizacion" on public.perfil_empresas;
create policy "perfil_empresas: solo de la propia organizacion" on public.perfil_empresas as restrictive for select to authenticated
  using (perfil_id = (select auth.uid()) or (select public.es_superadmin_global())
         or organizacion_id in (select unnest(public.mis_organizaciones())));

notify pgrst, 'reload schema';

select 'alcance por organizacion aplicado' as resultado;
