-- 586 · Carga Facturas SAT: cajas y subcajas en las que quedaron las facturas de una carga.
-- El sistema anterior no guardó la caja ni la subcaja en los archivos de compras migrados; esta función las encuentra
-- buscando cada factura vigente de la carga en los documentos de caja chica de la empresa (por NIT, serie y número, como al
-- generar) o por el documento ya enlazado. Devuelve el resumen por subcaja, la subcaja de cada factura y cuántas están en compras.
-- Solo lectura y con los permisos de quien la consulta (security invoker). Se puede ejecutar más de una vez.
drop function if exists public.carga_sat_cajas(bigint);
create function public.carga_sat_cajas(p_carga bigint) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with c as materialized (select * from public.cargas_sat where id = p_carga),
  l as materialized (
    select x.id, x.gran_total, x.compra_id, x.caja_documento_id, coalesce(x.nit_emisor, '') as nit,
      upper(coalesce(x.serie, '')) as serie, upper(x.numero) as numero
    from c join public.carga_sat_lineas x on x.carga_id = c.id
    where not x.anulada and upper(coalesce(x.estado, 'VIGENTE')) = 'VIGENTE'),
  -- Documentos de las cajas chicas de la empresa con el NIT, la serie y el número de alguna factura de la carga.
  dc as materialized (
    select d.id, d.periodo_id, d.documento, coalesce(d.nit, '') as nit, coalesce(d.serie, '') as serie
    from c join public.cajas_chicas j on j.localidad_id = c.localidad_id
      join public.caja_periodos p on p.caja_id = j.id
      join public.caja_documentos d on d.periodo_id = p.id),
  h as (
    select distinct on (u.id) u.id, u.doc_id, u.periodo_id
    from (select l.id, dc.id as doc_id, dc.periodo_id from l join dc on dc.id = l.caja_documento_id
          union all
          select l.id, dc.id, dc.periodo_id from l join dc on dc.documento = l.numero and dc.nit = l.nit and dc.serie = l.serie
          where l.caja_documento_id is null) u
    order by u.id, (u.periodo_id is not distinct from (select caja_periodo_id from c)) desc, u.doc_id),
  y as (
    select distinct l.id from c join public.compras k on k.localidad_id = c.localidad_id and coalesce(k.estado, '') <> 'ANULADA'
      join l on k.documento = l.numero and coalesce(k.nit, '') = l.nit and coalesce(k.serie, '') = l.serie),
  ld as (
    select l.id, l.gran_total, h.doc_id, h.periodo_id, (l.compra_id is not null or y.id is not null) as en_compra
    from l left join h on h.id = l.id left join y on y.id = l.id),
  s as (
    select p.id as periodo_id, j.id as caja_id, j.codigo as caja, j.nombre as caja_nombre, p.numero, p.mes, p.anio, p.estado,
      count(*) as facturas, round(sum(ld.gran_total), 2) as total, p.id is not distinct from (select caja_periodo_id from c) as asignada
    from ld join public.caja_periodos p on p.id = ld.periodo_id join public.cajas_chicas j on j.id = p.caja_id
    group by p.id, j.id, j.codigo, j.nombre, p.numero, p.mes, p.anio, p.estado)
  select case when not exists (select 1 from c) then null else jsonb_build_object(
    'subcajas', coalesce((select jsonb_agg(to_jsonb(s) order by s.facturas desc, s.anio, s.mes, s.numero) from s), '[]'::jsonb),
    'lineas', coalesce((select jsonb_agg(jsonb_build_object('id', ld.id, 'periodo_id', ld.periodo_id, 'documento_id', ld.doc_id)) from ld where ld.periodo_id is not null), '[]'::jsonb),
    'en_compras', (select count(*) from ld where ld.periodo_id is null and ld.en_compra),
    'sin_ubicar', (select count(*) from ld where ld.periodo_id is null and not ld.en_compra),
    'vigentes', (select count(*) from ld)) end
$$;
revoke all on function public.carga_sat_cajas(bigint) from public, anon;
grant execute on function public.carga_sat_cajas(bigint) to authenticated;

notify pgrst, 'reload schema';
select 'Cajas de las cargas SAT (586) aplicada' as resultado;
