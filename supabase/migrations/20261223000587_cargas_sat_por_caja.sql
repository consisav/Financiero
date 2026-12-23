-- 587 · Cargas de facturas SAT aplicadas en cada caja chica de una empresa.
-- Las cargas migradas no traen la caja en su encabezado; la relación se arma con los documentos de las cajas: el documento
-- enlazado a la factura o el de la caja con el mismo NIT, serie y número. También cuenta la subcaja asignada a la carga.
-- Se usa en Definición de Cajas (cargas de la caja) y en Parámetros de cargas (cajas con cargas). Solo lectura, security invoker.
drop function if exists public.cargas_sat_por_caja(bigint, bigint);
create function public.cargas_sat_por_caja(p_loc bigint, p_caja bigint default null)
returns table (caja_id bigint, caja integer, caja_nombre text, carga_id bigint, numero integer, archivo text, fecha date,
  subcajas text, facturas integer, total numeric, asignada boolean, generadas integer)
language sql stable security invoker set search_path = '' as $$
  with dc as materialized (
    select d.id, d.periodo_id, p.caja_id, d.documento, coalesce(d.nit, '') as nit, coalesce(d.serie, '') as serie
    from public.cajas_chicas j join public.caja_periodos p on p.caja_id = j.id join public.caja_documentos d on d.periodo_id = p.id
    where j.localidad_id = p_loc and (p_caja is null or j.id = p_caja)),
  l as materialized (
    select x.id, x.carga_id, x.gran_total, x.generado, x.caja_documento_id, coalesce(x.nit_emisor, '') as nit,
      upper(coalesce(x.serie, '')) as serie, upper(x.numero) as num
    from public.cargas_sat c join public.carga_sat_lineas x on x.carga_id = c.id
    where c.localidad_id = p_loc and c.tipo_carga = 'COMPRAS' and not x.anulada and upper(coalesce(x.estado, 'VIGENTE')) = 'VIGENTE'),
  h as (
    select distinct on (u.id) u.id, u.periodo_id, u.caja_id
    from (select l.id, dc.periodo_id, dc.caja_id, dc.id as doc from l join dc on dc.id = l.caja_documento_id
          union all
          select l.id, dc.periodo_id, dc.caja_id, dc.id from l join dc on dc.documento = l.num and dc.nit = l.nit and dc.serie = l.serie
          where l.caja_documento_id is null) u
    order by u.id, u.doc),
  r as (
    select h.caja_id, l.carga_id, count(*)::int as facturas, round(sum(l.gran_total), 2) as total,
      count(*) filter (where l.generado)::int as generadas, string_agg(distinct p.numero::text, ', ') as subcajas
    from h join l on l.id = h.id join public.caja_periodos p on p.id = h.periodo_id
    group by h.caja_id, l.carga_id),
  a as (  -- Cargas con subcaja asignada aunque ninguna factura esté aún en la caja.
    select p.caja_id, c.id as carga_id, p.numero
    from public.cargas_sat c join public.caja_periodos p on p.id = c.caja_periodo_id join public.cajas_chicas j on j.id = p.caja_id
    where c.localidad_id = p_loc and j.localidad_id = p_loc and (p_caja is null or p.caja_id = p_caja))
  select j.id, j.codigo, j.nombre, c.id, c.numero, c.archivo, c.fecha,
    coalesce(r.subcajas, a.numero::text), coalesce(r.facturas, 0), coalesce(r.total, 0), a.carga_id is not null, coalesce(r.generadas, 0)
  from r full join a on a.caja_id = r.caja_id and a.carga_id = r.carga_id
    join public.cajas_chicas j on j.id = coalesce(r.caja_id, a.caja_id)
    join public.cargas_sat c on c.id = coalesce(r.carga_id, a.carga_id)
  order by j.codigo, c.fecha desc nulls last, c.numero desc
$$;
revoke all on function public.cargas_sat_por_caja(bigint, bigint) from public, anon;
grant execute on function public.cargas_sat_por_caja(bigint, bigint) to authenticated;

notify pgrst, 'reload schema';
select 'Cargas SAT por caja chica (587) aplicada' as resultado;
