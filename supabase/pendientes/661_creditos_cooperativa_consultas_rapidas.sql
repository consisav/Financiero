-- Script 661 · Créditos Cooperativa: consultas rápidas.
--   El permiso de lectura se revisaba en cada fila (cada cuota) y la consulta de créditos pasaba del tiempo límite.
--   Ahora se revisa una sola vez por consulta. Quién puede ver qué no cambia.
-- Requiere 655. Se puede ejecutar de nuevo (y después de volver a ejecutar 655 o 660). No contiene datos ni los cambia.
set lock_timeout = '20s';

-- Organizaciones cuyos créditos puede ver el usuario: la misma regla de cre_ve.
create or replace function public.cre_organizaciones() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id
    where p.id = (select auth.uid()) and p.activo and r.modulo = 'creditos' and r.puede_ver));
$f$;
revoke execute on function public.cre_organizaciones() from public, anon;
grant execute on function public.cre_organizaciones() to authenticated;

do $$
declare r record;
begin
  for r in select c.relname t, p.polname n from pg_policy p join pg_class c on c.oid = p.polrelid
    where c.relnamespace = 'public'::regnamespace and p.polcmd = 'r' and (c.relname like 'cre\_%' or c.relname like 'aho\_%') and pg_get_expr(p.polqual, p.polrelid) like '%cre_ve(organizacion_id)%' loop
    execute format('alter policy %I on public.%I using ((select public.usuario_activo()) and organizacion_id = any ((select public.cre_organizaciones())::bigint[]))', r.n, r.t);
  end loop;
end $$;
notify pgrst, 'reload schema';
select 'Créditos Cooperativa: consultas rápidas instaladas.' as resultado;
