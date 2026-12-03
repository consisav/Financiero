-- Script 390 · Administración · Usuarios: crear un usuario nuevo (que no viene del sistema anterior).
--   El botón «Nuevo usuario» de Catálogos · Usuarios llama a public.crear_usuario: crea la cuenta con una clave
--   temporal que se muestra una sola vez y vence hoy (public.generar_clave), igual que «Crear» en los usuarios por crear.
--   Reglas: solo un administrador; un administrador que no es Global solo crea usuarios de su organización; el rol
--   Super Administrador solo lo da el Super Administrador Global (y solo hay uno por organización, script 100);
--   el correo y el código de usuario no pueden repetirse. Las demás empresas, la firma y los datos se agregan con «Modificar».
--   Puede ejecutarse de nuevo.

create or replace function public.crear_usuario(p_correo text, p_nombre text, p_localidad bigint, p_rol text, p_usuario text default null)
returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_correo text := lower(trim(coalesce(p_correo, '')));
  v_nombre text := trim(coalesce(p_nombre, ''));
  v_usuario text := nullif(trim(coalesce(p_usuario, '')), '');
  v_org bigint;
  v_id uuid;
  v_clave text;
begin
  if not public.es_admin() then raise exception 'Solo un administrador puede crear usuarios.'; end if;
  if v_nombre = '' then raise exception 'Escribe el nombre del usuario.'; end if;
  if v_correo !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Escribe un correo válido.'; end if;
  select organizacion_id into v_org from public.localidades where id = p_localidad;
  if v_org is null then raise exception 'Elige la empresa del usuario.'; end if;
  if not public.es_superadmin_global()
     and v_org is distinct from (select organizacion_id from public.perfiles where id = auth.uid()) then
    raise exception 'Solo puedes crear usuarios de tu organización.';
  end if;
  if p_rol is null or not exists (select 1 from public.roles where id = p_rol) then raise exception 'Elige el rol del usuario.'; end if;
  if p_rol = 'superadministrador' and not public.es_superadmin_global() then
    raise exception 'Solo el Super Administrador Global puede crear un Super Administrador.';
  end if;
  if v_usuario is not null and v_usuario !~ '^[A-Za-z0-9]{2,20}$' then
    raise exception 'El código de usuario solo admite letras y números (2 a 20).';
  end if;
  if v_usuario is not null and exists (select 1 from public.perfiles where lower(usuario) = lower(v_usuario)) then
    raise exception 'Ya existe otro usuario con el código %.', v_usuario;
  end if;
  if exists (select 1 from auth.users where lower(email) = v_correo) then
    raise exception 'Ya existe un usuario con el correo %: usa otro correo.', v_correo;
  end if;

  v_id := gen_random_uuid();
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                          raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                          confirmation_token, email_change, email_change_token_new, recovery_token)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_correo,
          extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf', 10)), now(),
          '{"provider": "email", "providers": ["email"]}', jsonb_build_object('nombre', v_nombre), now(), now(),
          '', '', '', '');
  insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), v_id, v_id::text, jsonb_build_object('sub', v_id::text, 'email', v_correo, 'email_verified', true),
          'email', now(), now(), now());
  if not exists (select 1 from public.perfiles where id = v_id) then raise exception 'No se creó el perfil del usuario.'; end if;
  v_clave := public.generar_clave(v_id);

  -- Empresa y rol (el disparador perfiles_empresas crea su fila en perfil_empresas).
  update public.perfiles set nombre = v_nombre, usuario = v_usuario, organizacion_id = v_org, localidad_id = p_localidad,
    activo = true, rol_id = p_rol
  where id = v_id;
  return v_clave;
end;
$$;

revoke execute on function public.crear_usuario(text, text, bigint, text, text) from public, anon;
grant execute on function public.crear_usuario(text, text, bigint, text, text) to authenticated;

notify pgrst, 'reload schema';
