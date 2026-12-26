-- 647 · Distribución y Rutas: los mensajes llegan a la misma persona con la que se marca entrada y salida.
--   Quien usa el sistema en su celular sin estar ligado a un piloto marca a nombre de la persona de la demo (script 623), pero no
--   recibía sus mensajes. Ahora sí, solo cuando lo pide un celular (p_demo) y solo con personas de ejemplo (código DEMO-).
--   Requiere los scripts 645 y 646. Se puede ejecutar de nuevo.
set lock_timeout = '20s';

-- Personas a cuyo nombre recibe el usuario conectado: las ligadas a su perfil; si no tiene, la de la demo.
create or replace function public.dr_mis_ruteros(p_demo boolean) returns bigint[]
language plpgsql stable security definer set search_path = '' as $$
declare v bigint[];
begin
  if not public.usuario_activo() then return null; end if;
  select array_agg(id order by id) into v from public.dr_ruteros where perfil_id = (select auth.uid()) and activo;
  if v is null and p_demo then
    select array_agg(r.id order by r.id) into v from public.dr_celulares c join public.dr_ruteros r on r.id = c.rutero_id where c.demo and r.activo and r.codigo like 'DEMO-%';
  end if;
  return v;
end;
$$;

drop function if exists public.dr_mis_mensajes();
drop function if exists public.dr_mi_mensaje_leido(bigint, text);
drop function if exists public.dr_mis_avisos(text, text, text, boolean);

create or replace function public.dr_mis_mensajes(p_demo boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v bigint[] := public.dr_mis_ruteros(p_demo);
begin
  if v is null then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'mensajes', public.dr_mensajes_de(v), 'clave', (select publica from public.dr_push_claves));
end;
$$;
create or replace function public.dr_mi_mensaje_leido(p_id bigint, p_respuesta text, p_demo boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v bigint[] := public.dr_mis_ruteros(p_demo);
begin
  if v is null then return jsonb_build_object('ok', false); end if;
  return public.dr_mensaje_confirmar(v, p_id, p_respuesta);
end;
$$;
create or replace function public.dr_mis_avisos(p_endpoint text, p_p256dh text default null, p_auth text default null, p_quitar boolean default false, p_demo boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v bigint[] := public.dr_mis_ruteros(p_demo);
begin
  if v is null then return jsonb_build_object('ok', false); end if;
  return public.dr_push_anotar(v[1], null, (select auth.uid()), p_endpoint, p_p256dh, p_auth, coalesce(p_quitar, false));
end;
$$;

-- Suscripciones que siguen valiendo: enlace vigente, usuario ligado, o usuario sin persona mientras la persona sea la de la demo.
create or replace function public.dr_push_vigentes(p_rutero bigint) returns setof public.dr_push_suscripciones
language sql stable security definer set search_path = '' as $$
  select s.* from public.dr_push_suscripciones s join public.dr_ruteros r on r.id = p_rutero and r.activo
  where (s.rutero_id = r.id and exists (select 1 from public.dr_celulares c where c.rutero_id = r.id and c.enlace_huella = s.enlace_huella))
     or (exists (select 1 from public.perfiles p where p.id = s.perfil_id and p.activo) and (s.perfil_id = r.perfil_id
       or (s.rutero_id = r.id and r.codigo like 'DEMO-%' and exists (select 1 from public.dr_celulares c where c.rutero_id = r.id and c.demo)
         and not exists (select 1 from public.dr_ruteros x where x.perfil_id = s.perfil_id and x.activo))))
$$;

revoke all on function public.dr_mis_ruteros(boolean), public.dr_push_vigentes(bigint) from public, anon, authenticated;
revoke all on function public.dr_mis_mensajes(boolean), public.dr_mi_mensaje_leido(bigint, text, boolean), public.dr_mis_avisos(text, text, text, boolean, boolean) from public, anon;
grant execute on function public.dr_mis_mensajes(boolean), public.dr_mi_mensaje_leido(bigint, text, boolean), public.dr_mis_avisos(text, text, text, boolean, boolean) to authenticated;
notify pgrst, 'reload schema';
select r.nombre as recibe_en_el_celular_quien_no_tiene_persona from public.dr_celulares c join public.dr_ruteros r on r.id = c.rutero_id where c.demo and r.activo;
