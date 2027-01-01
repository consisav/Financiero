-- 770 · Roles módulos: lo que no tiene marcado «Ver» no aparece al conectarse.
--   Devuelve las pantallas que el usuario conectado puede ver y las que no, según sus roles vigentes y sus excepciones.
--   · Sin ningún rol asignado en Administración › Roles módulos, el usuario sigue viendo lo que ya veía (aplica = false).
--   · Con un rol suspendido, finalizado o vencido, no ve las pantallas de ese rol. El Super Administrador Global siempre ve todo.
--   · Con varios roles, ve lo que permita cualquiera de ellos. La excepción del usuario manda sobre su rol.
--   Se puede ejecutar las veces que haga falta.
create or replace function public.mis_pantallas() returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare v_yo uuid := (select auth.uid()); v_hoy date := (now() at time zone 'America/Guatemala')::date;
begin
  if v_yo is null or not public.usuario_activo() then return jsonb_build_object('aplica', true, 'si', '[]'::jsonb, 'no', '[]'::jsonb); end if;
  if public.es_superadmin_global() or not exists (select 1 from public.rol_usuarios u where u.perfil_id = v_yo and u.fecha_inicio <= v_hoy) then return jsonb_build_object('aplica', false); end if;
  return (with r as (select u.id, u.rol_id, f.acceso_total t from public.rol_usuarios u join public.roles_funcionales f on f.id = u.rol_id and f.activo where u.perfil_id = v_yo and u.estado = 'ACTIVO' and u.fecha_inicio <= v_hoy and (u.fecha_fin is null or u.fecha_fin >= v_hoy)),
      -- Con más de un rol vale lo que permita cualquiera de ellos; la excepción del usuario manda sobre su rol.
      p as (select s.id, bool_or(coalesce(e.ver, r.t or coalesce(a.ver, false))) ver, bool_or(coalesce(e.crear, r.t or coalesce(a.crear, false))) c, bool_or(coalesce(e.modificar, r.t or coalesce(a.modificar, false))) m,
          bool_or(coalesce(e.anular, r.t or coalesce(a.anular, false))) a, bool_or(coalesce(e.imprimir, r.t or coalesce(a.imprimir, false))) i
        from public.opciones_sistema s cross join r left join public.rol_accesos a on a.rol_id = r.rol_id and a.opcion_id = s.id left join public.usuario_accesos e on e.rol_usuario_id = r.id and e.opcion_id = s.id where s.activo group by s.id),
      o as (select coalesce(m.siglas, 'COM') || '/' || s.clave k, coalesce(p.ver, false) ver, case when p.c then '' else 'c' end || case when p.m then '' else 'm' end || case when p.a then '' else 'a' end || case when p.i then '' else 'i' end x
        from public.opciones_sistema s left join public.modulos_sistema m on m.id = s.modulo_id left join p on p.id = s.id where s.activo)
    select jsonb_build_object('aplica', true, 'si', coalesce(jsonb_agg(k) filter (where ver), '[]'::jsonb), 'no', coalesce(jsonb_agg(k) filter (where not ver), '[]'::jsonb),
      'limites', coalesce(jsonb_object_agg(k, x) filter (where ver and x <> ''), '{}'::jsonb)) from o);
end $f$;
revoke all on function public.mis_pantallas() from public, anon;
grant execute on function public.mis_pantallas() to authenticated;
notify pgrst, 'reload schema';
