-- Script 811 · Integraciones SAT › Obtener Facturas Compras y Ventas: qué meses y qué empresas del grupo tienen facturas.
--   Cuando el mes elegido está vacío, la pantalla dice dónde sí hay facturas guardadas, para no confundir «sin facturas»
--   con «otro mes» o «otra empresa». Solo lectura, con los permisos de quien consulta (cada usuario ve sus empresas).
--   Se puede ejecutar las veces que sea necesario.
create or replace function public.sat_facturas_disponibles(p_loc bigint, p_tipo text default 'COMPRAS')
returns jsonb language plpgsql stable security invoker set search_path to '' as $$
declare v_t text := case when upper(p_tipo) = 'VENTAS' then 'carga_sat_ventas_lineas' else 'carga_sat_lineas' end; v_m jsonb; v_e jsonb;
begin
  execute format($q$select jsonb_agg(jsonb_build_object('mes', y.m, 'n', y.n) order by y.m desc) from (
    select to_char(x.fecha_emision at time zone 'America/Guatemala', 'YYYY-MM') as m, count(*) as n
    from public.%I x where x.localidad_id = $1 and x.fecha_emision is not null group by 1 order by 1 desc limit 6) y$q$, v_t) into v_m using p_loc;
  execute format($q$select jsonb_agg(jsonb_build_object('id', y.id, 'hasta', y.h) order by y.h desc, y.c) from (
    select l.id, l.correlativo as c, to_char(u.fecha_emision at time zone 'America/Guatemala', 'YYYY-MM') as h
    from public.localidades l
    cross join lateral (select x.fecha_emision from public.%I x where x.localidad_id = l.id and x.fecha_emision is not null order by x.fecha_emision desc limit 1) u
    where l.activo and l.id <> $1 and l.organizacion_id = (select o.organizacion_id from public.localidades o where o.id = $1)
    order by 3 desc, 2 limit 40) y$q$, v_t) into v_e using p_loc;
  return jsonb_build_object('meses', coalesce(v_m, '[]'::jsonb), 'empresas', coalesce(v_e, '[]'::jsonb));
end;
$$;
revoke all on function public.sat_facturas_disponibles(bigint, text) from public, anon;
grant execute on function public.sat_facturas_disponibles(bigint, text) to authenticated;
notify pgrst, 'reload schema';
