-- Ya aplicado el 713, este script regresaría una versión anterior: no se ejecuta.
do $$ begin
  if to_regprocedure('public.corp_suc_partes(bigint[],bigint[])') is not null then raise exception 'No hace falta: el script 713 ya está aplicado y reemplaza a este.'; end if;
end $$;

-- 710 · Estados financieros por organización, empresa o sucursal
--   Dice a qué sucursal pertenece cada línea contable, con la misma regla de la Integración corporativa (script 709):
--   el número de sucursal de la línea, su centro de costo (o el centro mayor) o el documento que originó la partida.
--   Solo consulta: no genera ni modifica partidas. Se puede repetir. Necesita el 709.
create or replace function public.conta_lineas_sucursal(p_locs bigint[]) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_r jsonb; v_l bigint[]; v_u constant bigint[] := array[0]::bigint[];
begin
  perform public.corp_permiso(p_locs);
  select array_agg(distinct s.localidad_id) into v_l from public.sucursales s where s.localidad_id = any (p_locs);
  if v_l is null then return '{}'::jsonb; end if;
  select coalesce(jsonb_object_agg(z.u, z.ids), '{}') into v_r from (
    select un.u, jsonb_agg(x.id order by x.id) ids
    from public.partidas p join public.partida_lineas x on x.partida_id = p.id
      left join public.corp_suc(v_l, v_u) sn on sn.l = p.localidad_id and sn.numero = x.sucursal_anterior::text
      left join public.corp_suc_centros(v_l, v_u) sc on sc.l = p.localidad_id and sc.c = x.centro_id
      left join public.corp_suc_partidas(v_l, v_u) sp on sp.p = x.partida_id
      cross join lateral (select coalesce(sn.id, sc.id, sp.id) u) un
    where p.localidad_id = any (v_l) and p.estado = 'VIGENTE' and un.u is not null group by 1) z;
  return v_r;
end $$;
revoke all on function public.conta_lineas_sucursal(bigint[]) from public, anon;
grant execute on function public.conta_lineas_sucursal(bigint[]) to authenticated;

notify pgrst, 'reload schema';
select 'Script 710 aplicado: estados financieros por sucursal' as resultado;
