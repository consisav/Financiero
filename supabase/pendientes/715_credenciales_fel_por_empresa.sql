-- =============================================================================
-- 715 · Credenciales del certificador (COFIDI) por empresa y sucursal
--   Cada empresa, y si hace falta cada sucursal, registra su propio requestor y
--   usuario por ambiente. Registrar o cambiar uno no toca los demás.
--   Los valores se guardan cifrados en Supabase Vault: la tabla solo tiene los
--   últimos 4 caracteres y ninguna función los devuelve al navegador. Solo los lee
--   la función «fel-cofidi», con la llave de servicio, al enviar un documento.
--   Orden al certificar: sucursal, empresa y, si no hay, los secretos de siempre
--   (Edge Functions › Secrets).
--   La sucursal se reconoce por la bodega del documento (sucursales.bodega_id).
-- Se puede repetir: no borra credenciales registradas. Cada parte corre sola.
-- =============================================================================

-- ===== Parte 1 · Tabla (sin valores secretos) =====
create table if not exists public.sat_fel_credenciales (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones(id),
  localidad_id bigint not null references public.localidades(id),
  sucursal_id bigint references public.sucursales(id),
  ambiente text not null check (ambiente in ('PRUEBAS', 'PRODUCCION')),
  secreto_id uuid not null,
  requestor_fin text not null,
  creado_en timestamptz not null default now(),
  modificado_en timestamptz not null default now(),
  modificado_por_nombre text
);
create unique index if not exists sat_fel_credenciales_uno on public.sat_fel_credenciales (localidad_id, coalesce(sucursal_id, 0), ambiente);
create index if not exists sat_fel_credenciales_org on public.sat_fel_credenciales (organizacion_id);
create index if not exists sat_fel_credenciales_suc on public.sat_fel_credenciales (sucursal_id);
alter table public.sat_fel_credenciales enable row level security;
revoke all on public.sat_fel_credenciales from public, anon, authenticated;  -- solo por las funciones de abajo
comment on table public.sat_fel_credenciales is 'Qué empresa o sucursal tiene requestor y usuario del certificador. Los valores están cifrados en Vault (secreto_id).';

-- ===== Parte 2 · Permiso: administrador de la organización de la empresa =====
create or replace function public.sat_fel_credencial_permiso(p_loc bigint) returns boolean
language sql stable security definer set search_path to '' as $$
  select public.puede_editar_catalogos() and exists (select 1 from public.localidades l where l.id = p_loc
    and (public.es_superadmin_global() or l.organizacion_id = any (public.mis_organizaciones())));
$$;
revoke all on function public.sat_fel_credencial_permiso(bigint) from public, anon, authenticated;

-- ===== Parte 3 · Lista para la pantalla: empresas de la organización y sus sucursales =====
create or replace function public.sat_fel_credenciales_lista(p_org bigint, p_ambiente text) returns jsonb
language sql stable security definer set search_path to '' as $$
  with l as (select l.* from public.localidades l where l.organizacion_id = p_org and public.sat_fel_credencial_permiso(l.id)
               and (exists (select 1 from public.sat_fel_conexiones c where c.localidad_id = l.id) or exists (select 1 from public.sat_emisores e where e.localidad_id = l.id and nullif(trim(e.nit), '') is not null))),
  u as (select l.id loc, null::bigint suc, l.codigo, l.nombre_comercial nombre, true con_bodega from l
        union all select l.id, s.id, s.codigo, s.nombre, s.bodega_id is not null from l join public.sucursales s on s.localidad_id = l.id and s.activo)
  select coalesce(jsonb_agg(jsonb_build_object('loc', u.loc, 'suc', u.suc, 'codigo', u.codigo, 'nombre', u.nombre, 'con_bodega', u.con_bodega,
           'nit', (select e.nit from public.sat_emisores e where e.localidad_id = u.loc order by e.id limit 1),
           'conexion', (select c.ambiente from public.sat_fel_conexiones c where c.localidad_id = u.loc and c.activo limit 1),
           'id', k.id, 'fin', k.requestor_fin, 'modificado_en', k.modificado_en, 'por', k.modificado_por_nombre,
           'recuperable', u.suc is null and k.id is null and p_ambiente = 'PRUEBAS' and exists (select 1 from public.sat_fel_procesos p where p.localidad_id = u.loc and p.proceso = 'CERTIFICAR' and p.estado = 'CERTIFICADO'
                            and p.serie ilike '%PRUEBA%' and p.respuesta ~ '<Requestor>[0-9A-Fa-f-]{36}</Requestor>' and p.respuesta ~ '<UserName>[^<*]+</UserName>'))
         order by u.codigo, u.suc nulls first), '[]'::jsonb)
    from u left join public.sat_fel_credenciales k on k.localidad_id = u.loc and k.sucursal_id is not distinct from u.suc and k.ambiente = p_ambiente;
$$;
revoke all on function public.sat_fel_credenciales_lista(bigint, text) from public, anon;
grant execute on function public.sat_fel_credenciales_lista(bigint, text) to authenticated;

-- ===== Parte 4 · Registrar o cambiar (solo la empresa o sucursal indicada) =====
create or replace function public.sat_fel_credencial_poner(p_loc bigint, p_suc bigint, p_ambiente text, p_requestor text, p_usuario text) returns text
language plpgsql security definer set search_path to '' as $$
declare v_req text := btrim(p_requestor, E' \t\r\n'); v_usr text := btrim(p_usuario, E' \t\r\n'); v_id bigint; v_sec uuid; v_val text; v_nom text; v_por text;
begin
  if not public.sat_fel_credencial_permiso(p_loc) then raise exception 'No tienes permiso para registrar credenciales de esta empresa.'; end if;
  if p_ambiente is null or p_ambiente not in ('PRUEBAS', 'PRODUCCION') then raise exception 'Ambiente no válido.'; end if;
  if v_req !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then raise exception 'El requestor no está completo: son 36 caracteres con guiones, como lo envía COFIDI.'; end if;
  if coalesce(v_usr, '') = '' then raise exception 'Escribe el usuario que asignó COFIDI.'; end if;
  if p_suc is not null and not exists (select 1 from public.sucursales where id = p_suc and localidad_id = p_loc) then raise exception 'La sucursal no pertenece a esta empresa.'; end if;
  perform pg_advisory_xact_lock(hashtext('sat_fel_credenciales'), p_loc::integer);
  select coalesce(nullif(trim(nombre), ''), usuario) into v_por from public.perfiles where id = auth.uid();
  v_val := jsonb_build_object('requestor', v_req, 'usuario', v_usr)::text;
  select id, secreto_id into v_id, v_sec from public.sat_fel_credenciales where localidad_id = p_loc and sucursal_id is not distinct from p_suc and ambiente = p_ambiente;
  if v_id is null then
    v_nom := format('fel_%s_%s_%s', p_loc, coalesce(p_suc, 0), lower(p_ambiente));
    v_sec := vault.create_secret(v_val, v_nom, 'Credencial del certificador FEL');
    insert into public.sat_fel_credenciales (organizacion_id, localidad_id, sucursal_id, ambiente, secreto_id, requestor_fin, modificado_por_nombre)
      select l.organizacion_id, p_loc, p_suc, p_ambiente, v_sec, upper(right(v_req, 4)), v_por from public.localidades l where l.id = p_loc;
  else
    perform vault.update_secret(v_sec, v_val);
    update public.sat_fel_credenciales set requestor_fin = upper(right(v_req, 4)), modificado_en = now(), modificado_por_nombre = v_por where id = v_id;
  end if;
  return upper(right(v_req, 4));
end;
$$;
revoke all on function public.sat_fel_credencial_poner(bigint, bigint, text, text, text) from public, anon;
grant execute on function public.sat_fel_credencial_poner(bigint, bigint, text, text, text) to authenticated;

-- ===== Parte 5 · Tomar la que ya certificó a esa empresa en PRUEBAS (sin mostrarla) =====
create or replace function public.sat_fel_credencial_recuperar(p_loc bigint) returns text
language plpgsql security definer set search_path to '' as $$
declare v_req text; v_usr text;
begin
  if not public.sat_fel_credencial_permiso(p_loc) then raise exception 'No tienes permiso para registrar credenciales de esta empresa.'; end if;
  if exists (select 1 from public.sat_fel_credenciales where localidad_id = p_loc and sucursal_id is null and ambiente = 'PRUEBAS') then raise exception 'La empresa ya tiene su credencial de pruebas.'; end if;
  select (regexp_match(p.respuesta, '<Requestor>([0-9A-Fa-f-]{36})</Requestor>'))[1], (regexp_match(p.respuesta, '<UserName>([^<*]+)</UserName>'))[1] into v_req, v_usr
    from public.sat_fel_procesos p where p.localidad_id = p_loc and p.proceso = 'CERTIFICAR' and p.estado = 'CERTIFICADO' and p.serie ilike '%PRUEBA%'
     and p.respuesta ~ '<Requestor>[0-9A-Fa-f-]{36}</Requestor>' and p.respuesta ~ '<UserName>[^<*]+</UserName>'
     and p.nit_emisor = (select e.nit from public.sat_emisores e where e.localidad_id = p_loc order by e.id limit 1)
   order by p.id desc limit 1;
  if v_req is null then raise exception 'Esta empresa no tiene un documento certificado del cual tomar la credencial: escríbela.'; end if;
  return public.sat_fel_credencial_poner(p_loc, null, 'PRUEBAS', v_req, v_usr);
end;
$$;
revoke all on function public.sat_fel_credencial_recuperar(bigint) from public, anon;
grant execute on function public.sat_fel_credencial_recuperar(bigint) to authenticated;

-- ===== Parte 6 · Quitar =====
create or replace function public.sat_fel_credencial_quitar(p_id bigint) returns void
language plpgsql security definer set search_path to '' as $$
declare c public.sat_fel_credenciales;
begin
  select * into c from public.sat_fel_credenciales where id = p_id;
  if c.id is null then return; end if;
  if not public.sat_fel_credencial_permiso(c.localidad_id) then raise exception 'No tienes permiso para quitar credenciales de esta empresa.'; end if;
  delete from public.sat_fel_credenciales where id = p_id;
  delete from vault.secrets where id = c.secreto_id;
end;
$$;
revoke all on function public.sat_fel_credencial_quitar(bigint) from public, anon;
grant execute on function public.sat_fel_credencial_quitar(bigint) to authenticated;

-- ===== Parte 7 · Lectura al certificar: solo la llave de servicio =====
create or replace function public.sat_fel_credencial_leer(p_origen text, p_doc bigint, p_ambiente text) returns jsonb
language sql stable security definer set search_path to '' as $$
  with d as (select localidad_id l, bodega_id b from public.facturas_venta where p_origen = 'FACTURA' and id = p_doc
             union all select localidad_id, bodega_id from public.notas_venta where p_origen = 'NOTA' and id = p_doc),
  s as (select min(s.id) id from d join public.sucursales s on s.localidad_id = d.l and s.bodega_id = d.b and s.activo having count(*) = 1)
  select v.decrypted_secret::jsonb || jsonb_build_object('de', case when k.sucursal_id is null then 'EMPRESA' else 'SUCURSAL' end)
    from d join public.sat_fel_credenciales k on k.localidad_id = d.l and k.ambiente = p_ambiente and (k.sucursal_id is null or k.sucursal_id = (select id from s))
      join vault.decrypted_secrets v on v.id = k.secreto_id
   order by k.sucursal_id nulls last limit 1;
$$;
revoke all on function public.sat_fel_credencial_leer(text, bigint, text) from public, anon, authenticated;
grant execute on function public.sat_fel_credencial_leer(text, bigint, text) to service_role;

notify pgrst, 'reload schema';
select 'Script 715 aplicado: credenciales del certificador por empresa y sucursal' as resultado;
