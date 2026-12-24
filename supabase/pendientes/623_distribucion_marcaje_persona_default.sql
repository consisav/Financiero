-- 623 · Distribución y Rutas: a nombre de quién queda «Marcar y actualizar» (Geolocalización › Marcajes del celular).
--   1. La persona ligada al usuario conectado, con su celular asignado.
--   2. Si el usuario no está ligado a nadie y la empresa está en modo demo: la persona DEMO elegida (CARLOS PÉREZ (DEMO) al instalar).
--   3. Si no hay modo demo: el propio usuario conectado.
-- Siempre queda guardado también el usuario que marcó. Necesita el 621. Se puede ejecutar más de una vez.
set lock_timeout = '20s';

do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'dr_celulares' and column_name = 'demo') then
    alter table public.dr_celulares add column demo boolean not null default false;
    -- Solo al instalar: la persona de la demo es CARLOS PÉREZ (DEMO), si ya tiene celular.
    update public.dr_celulares c set demo = true from public.dr_ruteros r, public.localidades l, public.organizaciones g
    where r.id = c.rutero_id and r.codigo = 'DEMO-1' and l.id = c.localidad_id and l.codigo = '1-01' and g.id = l.organizacion_id and g.codigo = 1;
  end if;
end $$;
create unique index if not exists dr_celulares_demo on public.dr_celulares (localidad_id) where demo;
grant select (demo) on public.dr_celulares to authenticated;
comment on column public.dr_celulares.demo is 'Persona DEMO a cuyo nombre marcan los usuarios que no están ligados a un rutero. Una por empresa.';

-- Activa o quita la persona de la demo (solo personas de ejemplo, con código DEMO-).
create or replace function public.dr_celular_demo(p_celular bigint, p_activo boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_loc bigint; v_cod text;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para cambiar la persona de la demo.'; end if;
  select c.localidad_id, r.codigo into v_loc, v_cod from public.dr_celulares c join public.dr_ruteros r on r.id = c.rutero_id where c.id = p_celular;
  if v_loc is null then raise exception 'El celular no existe.'; end if;
  if p_activo and v_cod not like 'DEMO-%' then raise exception 'Solo una persona DEMO puede usarse en la demo.'; end if;
  if p_activo then update public.dr_celulares set demo = false where localidad_id = v_loc and demo and id <> p_celular; end if;
  update public.dr_celulares set demo = coalesce(p_activo, false) where id = p_celular;
  return coalesce(p_activo, false);
end;
$$;

create or replace function public.dr_marcaje_usuario(p_localidad bigint, p_latitud numeric, p_longitud numeric, p_precision numeric default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid()); v_org bigint; v_rut bigint; v_cel bigint;
begin
  if v_uid is null or not public.usuario_activo() then raise exception 'Tu usuario no está activo.'; end if;
  select organizacion_id into v_org from public.localidades where id = p_localidad;
  if v_org is null then raise exception 'La empresa no existe.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('dr_marcaje:' || v_uid::text, 0));
  if exists (select 1 from public.dr_marcajes where perfil_id = v_uid and marcado_en > now() - interval '10 seconds') then raise exception 'Espera unos segundos antes de marcar de nuevo.'; end if;
  if (select count(*) from public.dr_marcajes where perfil_id = v_uid and marcado_en > now() - interval '1 day') >= 200 then raise exception 'Llegaste al máximo de marcajes del día.'; end if;
  -- La persona ligada al usuario; si no hay, la de la demo.
  select r.id, c.id into v_rut, v_cel from public.dr_ruteros r left join public.dr_celulares c on c.rutero_id = r.id
  where r.localidad_id = p_localidad and r.perfil_id = v_uid and r.activo order by r.id limit 1;
  if v_rut is null then
    select r.id, c.id into v_rut, v_cel from public.dr_celulares c join public.dr_ruteros r on r.id = c.rutero_id and r.activo and r.codigo like 'DEMO-%'
    where c.localidad_id = p_localidad and c.demo;
  end if;
  return public.dr_marcaje_guardar(v_org, p_localidad, v_rut, v_cel, v_uid, public.dr_geo_usuario(), p_latitud, p_longitud, p_precision);
end;
$$;
revoke all on function public.dr_celular_demo(bigint, boolean), public.dr_marcaje_usuario(bigint, numeric, numeric, numeric) from public, anon;
grant execute on function public.dr_celular_demo(bigint, boolean), public.dr_marcaje_usuario(bigint, numeric, numeric, numeric) to authenticated;
notify pgrst, 'reload schema';
select r.nombre as persona_de_la_demo, c.telefono as celular from public.dr_celulares c join public.dr_ruteros r on r.id = c.rutero_id where c.demo;
