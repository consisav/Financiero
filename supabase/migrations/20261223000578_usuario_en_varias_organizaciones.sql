-- Script 578 · Administración · Usuarios: un mismo usuario puede trabajar en empresas de varias organizaciones.
--   Antes (scripts 96 y 99) todas las empresas de un usuario debían ser de su organización: al crear en otra organización
--   a alguien que ya existía salía «Ya existe otro usuario con el código…» y había que inventarle otro correo.
--   Ahora:
--   · perfil_empresas admite empresas de cualquier organización (el usuario sigue siendo uno: mismo correo, código y clave).
--     perfiles.organizacion_id sigue siendo la organización de la empresa ACTIVA; al cambiar de empresa cambia sola.
--   · dar_acceso_usuario(correo, empresa, rol, código): da acceso a un usuario ya registrado (se busca por su correo) a una
--     empresa, con su rol en ella. Un administrador que no es el Global solo da acceso a empresas de su organización;
--     el rol Super Administrador nunca se da así; un administrador que no es Super Administrador no da el rol Administrador.
--   · quitar_acceso_usuario(usuario, empresa): le quita una empresa (con las mismas reglas). Si era la activa, pasa a otra
--     de las suyas. No se le puede quitar la última empresa (para eso se desactiva o elimina el usuario).
--   · El administrador de una organización ve en Usuarios a quienes tienen acceso a alguna de sus empresas, aunque su
--     organización activa sea otra.
--   · Un Super Administrador de una organización sigue limitado a su organización (no recibe acceso a otras).
--   Se ejecuta después de los scripts 96, 99, 390 y 397. Puede ejecutarse de nuevo.

-- Empresas por usuario: ya no se exige que sean de la organización del usuario (salvo el Super Administrador de una organización).
create or replace function public.validar_perfil_empresa() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p public.perfiles;
begin
  select * into p from public.perfiles where id = new.perfil_id;
  select l.organizacion_id into new.organizacion_id from public.localidades l where l.id = new.localidad_id;
  if new.organizacion_id is null then raise exception 'La empresa no existe.'; end if;
  if p.rol_id = 'superadministrador' and not p.es_global and p.organizacion_id is not null and new.organizacion_id <> p.organizacion_id then
    raise exception 'Un Super Administrador de una organización no puede tener empresas de otra organización.';
  end if;
  if p.rol_id = 'superadministrador' then new.rol_id := 'superadministrador'; end if;
  if (select auth.uid()) is not null and coalesce(current_setting('fin.sync_empresa', true), '') <> 'si' then
    if not public.es_superadmin_global() and new.organizacion_id is distinct from public.mi_organizacion() then
      raise exception 'Solo puedes dar acceso a empresas de tu organización';
    end if;
    if not public.es_superadmin() then
      if tg_op = 'UPDATE' and new.rol_id is distinct from old.rol_id then
        raise exception 'Solo el Super Administrador puede cambiar el rol de un usuario';
      end if;
      if tg_op = 'INSERT' and new.rol_id is distinct from p.rol_id then
        raise exception 'Solo el Super Administrador puede dar un rol distinto en otra empresa';
      end if;
    end if;
  end if;
  if new.rol_id = 'superadministrador' and p.rol_id <> 'superadministrador' then
    raise exception 'El rol Super Administrador se asigna en el usuario, no por empresa.';
  end if;
  return new;
end;
$$;

-- El perfil cambió por «Modificar usuario» (no por el cambio de empresa activa): si se le cambió la organización, se le
-- quitan solo las empresas de la organización anterior (antes, las de todas las demás organizaciones).
create or replace function public.empresas_desde_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('fin.sync_empresa', true), '') = 'si' or new.localidad_id is null then return null; end if;
  perform set_config('fin.sync_empresa', 'si', true);
  if tg_op = 'UPDATE' and new.organizacion_id is distinct from old.organizacion_id and old.organizacion_id is not null
     and new.rol_id <> 'superadministrador' then
    delete from public.perfil_empresas where perfil_id = new.id and organizacion_id = old.organizacion_id;
  end if;
  insert into public.perfil_empresas (perfil_id, organizacion_id, localidad_id, rol_id)
  values (new.id, new.organizacion_id, new.localidad_id, new.rol_id)
  on conflict (perfil_id, localidad_id) do update set rol_id = excluded.rol_id, activo = true;
  insert into public.perfil_empresas (perfil_id, organizacion_id, localidad_id, rol_id)
  select new.id, l.organizacion_id, l.id, new.rol_id
  from unnest(coalesce(new.localidades_adicionales, '{}')) x join public.localidades l on l.id = x
  where l.organizacion_id = new.organizacion_id
  on conflict (perfil_id, localidad_id) do nothing;
  perform set_config('fin.sync_empresa', '', true);
  return null;
end;
$$;

-- Empresa principal: de la organización activa o una de las empresas del usuario (de cualquier organización).
create or replace function public.preparar_principal_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.localidad_principal_id is null
     or not (exists (select 1 from public.localidades l where l.id = new.localidad_principal_id and l.organizacion_id = new.organizacion_id)
             or exists (select 1 from public.perfil_empresas e where e.perfil_id = new.id and e.localidad_id = new.localidad_principal_id and e.activo
                        -- al mover al usuario de organización con «Modificar», las empresas de la anterior se le quitan
                        and not (tg_op = 'UPDATE' and new.organizacion_id is distinct from old.organizacion_id
                                 and coalesce(current_setting('fin.cambio_empresa', true), '') <> 'si'
                                 and e.organizacion_id = old.organizacion_id))) then
    new.localidad_principal_id := new.localidad_id;
  end if;
  return new;
end;
$$;

-- Localidades adicionales (columna antigua del script 84): al cambiar de empresa activa no se tocan ni se revisan
-- (antes, cambiar a una de ellas, o a una empresa de otra organización, daba «Solo un administrador puede cambiar las
-- localidades del usuario» o «…deben ser de la organización del usuario»). Al modificarlas, solo se revisan las que se agregan.
create or replace function public.validar_localidades_adicionales() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('fin.cambio_empresa', true), '') = 'si' then
    if tg_op = 'UPDATE' then new.localidades_adicionales := old.localidades_adicionales; end if;
    return new;
  end if;
  new.localidades_adicionales := coalesce((
    select array_agg(distinct x order by x) from unnest(new.localidades_adicionales) x
    where x is distinct from new.localidad_id), '{}');
  if tg_table_name = 'perfiles' and tg_op = 'UPDATE'
     and new.localidades_adicionales is distinct from old.localidades_adicionales
     and (select auth.uid()) is not null and not public.es_admin() then
    raise exception 'Solo un administrador puede cambiar las localidades del usuario';
  end if;
  if exists (select 1 from unnest(new.localidades_adicionales) x
             where (tg_op = 'INSERT' or not x = any (coalesce(old.localidades_adicionales, '{}')))
               and not exists (select 1 from public.localidades l where l.id = x and l.organizacion_id = new.organizacion_id)) then
    raise exception 'Las localidades adicionales deben ser de la organización del usuario.';
  end if;
  return new;
end;
$$;

-- El usuario indicado tiene alguna empresa en las organizaciones del usuario conectado (para verlo en Usuarios).
create or replace function public.perfil_en_mis_organizaciones(p_perfil uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfil_empresas e
                 where e.perfil_id = p_perfil and e.activo and e.organizacion_id = any (public.mis_organizaciones()));
$$;
revoke execute on function public.perfil_en_mis_organizaciones(uuid) from public, anon;
grant execute on function public.perfil_en_mis_organizaciones(uuid) to authenticated;

drop policy if exists "perfiles: solo de la propia organizacion" on public.perfiles;
create policy "perfiles: solo de la propia organizacion" on public.perfiles as restrictive for select to authenticated
  using (id = (select auth.uid()) or es_global or (select public.es_superadmin_global())
         or organizacion_id in (select unnest(public.mis_organizaciones()))
         or public.perfil_en_mis_organizaciones(id));

-- Dar acceso a un usuario ya registrado (por su correo) a una empresa, con su rol en ella.
create or replace function public.dar_acceso_usuario(p_correo text, p_localidad bigint, p_rol text, p_usuario text default null)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_correo text := lower(trim(coalesce(p_correo, '')));
  v_usuario text := nullif(trim(coalesce(p_usuario, '')), '');
  v_org bigint;
  p public.perfiles;
begin
  if not public.es_admin() then raise exception 'Solo un administrador puede dar acceso a usuarios.'; end if;
  select organizacion_id into v_org from public.localidades where id = p_localidad and activo;
  if v_org is null then raise exception 'Elige una empresa activa.'; end if;
  if not public.es_superadmin_global() and v_org is distinct from public.mi_organizacion() then
    raise exception 'Solo puedes dar acceso a empresas de tu organización.';
  end if;
  if p_rol is null or not exists (select 1 from public.roles where id = p_rol) then raise exception 'Elige el rol del usuario.'; end if;
  if p_rol = 'superadministrador' then raise exception 'El rol Super Administrador no se da desde aquí.'; end if;
  if p_rol = 'administrador' and not public.es_superadmin() then
    raise exception 'Solo el Super Administrador puede dar el rol Administrador.';
  end if;
  select * into p from public.perfiles where lower(correo) = v_correo;
  if p.id is null then
    if v_usuario is not null and exists (select 1 from public.perfiles where lower(usuario) = lower(v_usuario)) then
      raise exception 'El código % ya lo usa otro usuario con otro correo. Escribe el correo con que está registrado o usa otro código.', v_usuario;
    end if;
    raise exception 'No hay ningún usuario registrado con el correo %.', v_correo;
  end if;
  if v_usuario is not null and p.usuario is not null and lower(p.usuario) <> lower(v_usuario) then
    raise exception 'El correo % es del usuario %, no de %.', v_correo, p.usuario, v_usuario;
  end if;
  if p.es_global then raise exception 'El Super Administrador Global ya tiene acceso a todas las empresas.'; end if;
  if p.rol_id = 'superadministrador' then
    raise exception 'Ese usuario es Super Administrador de otra organización: no puede tener empresas de otra organización.';
  end if;
  if not p.activo then raise exception 'El usuario % está inactivo: actívalo primero.', coalesce(p.usuario, p.correo); end if;
  -- Las reglas del que da el acceso ya se revisaron arriba; el disparador solo completa la organización.
  perform set_config('fin.sync_empresa', 'si', true);
  insert into public.perfil_empresas (perfil_id, organizacion_id, localidad_id, rol_id)
  values (p.id, v_org, p_localidad, p_rol)
  on conflict (perfil_id, localidad_id) do update set rol_id = excluded.rol_id, activo = true;
  perform set_config('fin.sync_empresa', '', true);
  return coalesce(nullif(p.nombre, ''), p.correo);
end;
$$;
revoke execute on function public.dar_acceso_usuario(text, bigint, text, text) from public, anon;
grant execute on function public.dar_acceso_usuario(text, bigint, text, text) to authenticated;

-- Quitar una empresa a un usuario (si era la activa, pasa a su principal o a otra de las suyas).
create or replace function public.quitar_acceso_usuario(p_perfil uuid, p_localidad bigint)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org bigint;
  p public.perfiles;
  e public.perfil_empresas;
begin
  if not public.es_admin() then raise exception 'Solo un administrador puede quitar accesos.'; end if;
  select * into p from public.perfiles where id = p_perfil;
  if p.id is null then raise exception 'El usuario no existe.'; end if;
  select organizacion_id into v_org from public.localidades where id = p_localidad;
  if not public.es_superadmin_global() and v_org is distinct from public.mi_organizacion() then
    raise exception 'Solo puedes quitar acceso a empresas de tu organización.';
  end if;
  if p.rol_id = 'superadministrador' and not public.es_superadmin_global() then
    raise exception 'Solo el Super Administrador Global modifica a un Super Administrador.';
  end if;
  if not exists (select 1 from public.perfil_empresas where perfil_id = p.id and localidad_id = p_localidad) then
    raise exception 'El usuario no tiene acceso a esa empresa.';
  end if;
  if not exists (select 1 from public.perfil_empresas where perfil_id = p.id and localidad_id <> p_localidad and activo) then
    raise exception 'Es la única empresa del usuario: para quitarle todo el acceso desactívalo.';
  end if;
  perform set_config('fin.sync_empresa', 'si', true);
  delete from public.perfil_empresas where perfil_id = p.id and localidad_id = p_localidad;
  -- Si era su empresa activa o su principal, pasa a la principal (o a otra de las suyas) con su rol en ella.
  if p.localidad_id = p_localidad or p.localidad_principal_id = p_localidad then
    select * into e from public.perfil_empresas where perfil_id = p.id and activo
    order by (localidad_id = p.localidad_principal_id) desc, (organizacion_id = p.organizacion_id) desc, localidad_id limit 1;
    perform set_config('fin.cambio_empresa', 'si', true);
    if p.localidad_id = p_localidad then
      update public.perfiles set localidad_id = e.localidad_id, organizacion_id = e.organizacion_id, rol_id = e.rol_id where id = p.id;
    end if;
    update public.perfiles set localidad_principal_id = case when localidad_principal_id = p_localidad then e.localidad_id else localidad_principal_id end
    where id = p.id;
    perform set_config('fin.cambio_empresa', '', true);
  end if;
  perform set_config('fin.sync_empresa', '', true);
end;
$$;
revoke execute on function public.quitar_acceso_usuario(uuid, bigint) from public, anon;
grant execute on function public.quitar_acceso_usuario(uuid, bigint) to authenticated;

-- ===== Versión final del script 579 (Super Administrador de una organización con empresas en otras): se incluye aquí
-- para que volver a ejecutar este script no deshaga el 579.
-- Organizaciones en que el usuario es Super Administrador (no el Global): la activa si su rol es ese, y las de sus
-- empresas con ese rol.
create or replace function public.organizaciones_super_de(p_perfil uuid) returns bigint[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct x), '{}') from (
    select organizacion_id as x from public.perfiles where id = p_perfil and rol_id = 'superadministrador' and not es_global and organizacion_id is not null
    union
    select organizacion_id from public.perfil_empresas where perfil_id = p_perfil and rol_id = 'superadministrador' and activo) s;
$$;
revoke execute on function public.organizaciones_super_de(uuid) from public, anon, authenticated;

-- Empresas por usuario: el rol Super Administrador se fuerza solo en las empresas de las organizaciones en que lo es.
create or replace function public.validar_perfil_empresa() returns trigger
language plpgsql security definer set search_path = '' as $$
declare p public.perfiles; v_super boolean;
begin
  select * into p from public.perfiles where id = new.perfil_id;
  select l.organizacion_id into new.organizacion_id from public.localidades l where l.id = new.localidad_id;
  if new.organizacion_id is null then raise exception 'La empresa no existe.'; end if;
  v_super := p.es_global or new.organizacion_id = any (public.organizaciones_super_de(p.id));
  if v_super and p.rol_id = 'superadministrador' then new.rol_id := 'superadministrador'; end if;
  if (select auth.uid()) is not null and coalesce(current_setting('fin.sync_empresa', true), '') <> 'si' then
    if not public.es_superadmin_global() and new.organizacion_id is distinct from public.mi_organizacion() then
      raise exception 'Solo puedes dar acceso a empresas de tu organización';
    end if;
    if not public.es_superadmin() then
      if tg_op = 'UPDATE' and new.rol_id is distinct from old.rol_id then
        raise exception 'Solo el Super Administrador puede cambiar el rol de un usuario';
      end if;
      if tg_op = 'INSERT' and new.rol_id is distinct from p.rol_id then
        raise exception 'Solo el Super Administrador puede dar un rol distinto en otra empresa';
      end if;
    end if;
  end if;
  if new.rol_id = 'superadministrador' and not v_super then
    raise exception 'El rol Super Administrador se asigna en el usuario, no por empresa.';
  end if;
  return new;
end;
$$;

-- Cambiar de empresa: el Global, a cualquiera como Super Administrador; en una organización en que el usuario es
-- Super Administrador, a cualquiera de sus empresas con ese rol; en las demás, a las suyas con su rol en ellas.
create or replace function public.cambiar_empresa_activa(p_localidad bigint) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  p public.perfiles;
  v_org bigint;
  v_rol text;
begin
  select * into p from public.perfiles where id = (select auth.uid());
  if p.id is null or not p.activo then raise exception 'Tu usuario no está activo.'; end if;
  select organizacion_id into v_org from public.localidades where id = p_localidad and activo;
  if v_org is null then raise exception 'La empresa no existe o está inactiva.'; end if;
  if p.es_global and p.rol_id = 'superadministrador' then
    v_rol := 'superadministrador';
  elsif v_org = any (public.organizaciones_super_de(p.id)) then
    v_rol := 'superadministrador';
  else
    select rol_id into v_rol from public.perfil_empresas where perfil_id = p.id and localidad_id = p_localidad and activo;
    if v_rol is null then raise exception 'No tienes acceso a esa empresa.'; end if;
  end if;
  perform set_config('fin.sync_empresa', 'si', true);
  perform set_config('fin.cambio_empresa', 'si', true);
  update public.perfiles set localidad_id = p_localidad, organizacion_id = v_org, rol_id = v_rol where id = p.id;
  perform set_config('fin.cambio_empresa', '', true);
  perform set_config('fin.sync_empresa', '', true);
  return v_rol;
end;
$$;
revoke execute on function public.cambiar_empresa_activa(bigint) from public, anon;
grant execute on function public.cambiar_empresa_activa(bigint) to authenticated;

-- Un solo Super Administrador por organización, también si el de esa organización está trabajando en otra.
create or replace function public.un_super_por_organizacion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_otro text;
begin
  if new.rol_id = 'superadministrador' and new.activo and not new.es_global and new.organizacion_id is not null then
    select coalesce(nullif(trim(p.nombre), ''), p.usuario, p.correo) into v_otro from public.perfiles p
    where p.activo and not p.es_global and p.id <> new.id
      and ((p.organizacion_id = new.organizacion_id and p.rol_id = 'superadministrador')
           or exists (select 1 from public.perfil_empresas e where e.perfil_id = p.id and e.organizacion_id = new.organizacion_id
                      and e.rol_id = 'superadministrador' and e.activo))
    limit 1;
    if v_otro is not null then
      raise exception 'La organización ya tiene Super Administrador: %. Solo puede existir uno por organización.', v_otro;
    end if;
  end if;
  return new;
end;
$$;

-- Dar acceso a un usuario ya registrado: ahora también a un Super Administrador de otra organización.
create or replace function public.dar_acceso_usuario(p_correo text, p_localidad bigint, p_rol text, p_usuario text default null)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_correo text := lower(trim(coalesce(p_correo, '')));
  v_usuario text := nullif(trim(coalesce(p_usuario, '')), '');
  v_org bigint;
  v_super bigint[];
  p public.perfiles;
begin
  if not public.es_admin() then raise exception 'Solo un administrador puede dar acceso a usuarios.'; end if;
  select organizacion_id into v_org from public.localidades where id = p_localidad and activo;
  if v_org is null then raise exception 'Elige una empresa activa.'; end if;
  if not public.es_superadmin_global() and v_org is distinct from public.mi_organizacion() then
    raise exception 'Solo puedes dar acceso a empresas de tu organización.';
  end if;
  if p_rol is null or not exists (select 1 from public.roles where id = p_rol) then raise exception 'Elige el rol del usuario.'; end if;
  if p_rol = 'superadministrador' then raise exception 'El rol Super Administrador no se da desde aquí.'; end if;
  if p_rol = 'administrador' and not public.es_superadmin() then
    raise exception 'Solo el Super Administrador puede dar el rol Administrador.';
  end if;
  select * into p from public.perfiles where lower(correo) = v_correo;
  if p.id is null then
    if v_usuario is not null and exists (select 1 from public.perfiles where lower(usuario) = lower(v_usuario)) then
      raise exception 'El código % ya lo usa otro usuario con otro correo. Escribe el correo con que está registrado o usa otro código.', v_usuario;
    end if;
    raise exception 'No hay ningún usuario registrado con el correo %.', v_correo;
  end if;
  if v_usuario is not null and p.usuario is not null and lower(p.usuario) <> lower(v_usuario) then
    raise exception 'El correo % es del usuario %, no de %.', v_correo, p.usuario, v_usuario;
  end if;
  if p.es_global then raise exception 'El Super Administrador Global ya tiene acceso a todas las empresas.'; end if;
  if not p.activo then raise exception 'El usuario % está inactivo: actívalo primero.', coalesce(p.usuario, p.correo); end if;
  v_super := public.organizaciones_super_de(p.id);
  if v_org = any (v_super) then
    raise exception 'El usuario % ya es Super Administrador de esa organización: ya entra a todas sus empresas.', coalesce(p.usuario, p.correo);
  end if;
  perform set_config('fin.sync_empresa', 'si', true);
  -- Super Administrador de su organización: queda registrado en todas sus empresas, para volver a ellas desde otra organización.
  insert into public.perfil_empresas (perfil_id, organizacion_id, localidad_id, rol_id)
  select p.id, l.organizacion_id, l.id, 'superadministrador'
  from public.localidades l where l.organizacion_id = any (v_super) and l.activo
  on conflict (perfil_id, localidad_id) do update set rol_id = 'superadministrador', activo = true;
  insert into public.perfil_empresas (perfil_id, organizacion_id, localidad_id, rol_id)
  values (p.id, v_org, p_localidad, p_rol)
  on conflict (perfil_id, localidad_id) do update set rol_id = excluded.rol_id, activo = true;
  perform set_config('fin.sync_empresa', '', true);
  return coalesce(nullif(p.nombre, ''), p.correo);
end;
$$;
revoke execute on function public.dar_acceso_usuario(text, bigint, text, text) from public, anon;
grant execute on function public.dar_acceso_usuario(text, bigint, text, text) to authenticated;

-- Quitar una empresa: las empresas en que el usuario es Super Administrador solo las quita el Global.
create or replace function public.quitar_acceso_usuario(p_perfil uuid, p_localidad bigint)
returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_org bigint;
  p public.perfiles;
  e public.perfil_empresas;
  v_rol text;
begin
  if not public.es_admin() then raise exception 'Solo un administrador puede quitar accesos.'; end if;
  select * into p from public.perfiles where id = p_perfil;
  if p.id is null then raise exception 'El usuario no existe.'; end if;
  select organizacion_id into v_org from public.localidades where id = p_localidad;
  if not public.es_superadmin_global() and v_org is distinct from public.mi_organizacion() then
    raise exception 'Solo puedes quitar acceso a empresas de tu organización.';
  end if;
  select rol_id into v_rol from public.perfil_empresas where perfil_id = p.id and localidad_id = p_localidad;
  if v_rol is null then raise exception 'El usuario no tiene acceso a esa empresa.'; end if;
  if (v_rol = 'superadministrador' or v_org = any (public.organizaciones_super_de(p.id))) and not public.es_superadmin_global() then
    raise exception 'Solo el Super Administrador Global modifica las empresas de un Super Administrador.';
  end if;
  if not exists (select 1 from public.perfil_empresas where perfil_id = p.id and localidad_id <> p_localidad and activo) then
    raise exception 'Es la única empresa del usuario: para quitarle todo el acceso desactívalo.';
  end if;
  perform set_config('fin.sync_empresa', 'si', true);
  delete from public.perfil_empresas where perfil_id = p.id and localidad_id = p_localidad;
  if p.localidad_id = p_localidad or p.localidad_principal_id = p_localidad then
    select * into e from public.perfil_empresas where perfil_id = p.id and activo
    order by (localidad_id = p.localidad_principal_id) desc, (organizacion_id = p.organizacion_id) desc, localidad_id limit 1;
    perform set_config('fin.cambio_empresa', 'si', true);
    if p.localidad_id = p_localidad then
      update public.perfiles set localidad_id = e.localidad_id, organizacion_id = e.organizacion_id, rol_id = e.rol_id where id = p.id;
    end if;
    update public.perfiles set localidad_principal_id = case when localidad_principal_id = p_localidad then e.localidad_id else localidad_principal_id end
    where id = p.id;
    perform set_config('fin.cambio_empresa', '', true);
  end if;
  perform set_config('fin.sync_empresa', '', true);
end;
$$;
revoke execute on function public.quitar_acceso_usuario(uuid, bigint) from public, anon;
grant execute on function public.quitar_acceso_usuario(uuid, bigint) to authenticated;

notify pgrst, 'reload schema';
select 'usuarios en varias organizaciones: listo' as resultado;
