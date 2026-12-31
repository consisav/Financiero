-- Si se repite este script, repetir después el script 767: agrega Cultivo y Avícola al libro de IVA.
-- 748 · Libro de compras corporativo por proveedor
--   Agrega el parámetro p_prov: { nits: [...], nombres: [...], texto: '...' }. Vacío: todos los proveedores, igual que antes.
--   Solo consulta: no genera ni modifica datos. Se puede repetir.

-- 1) Compara el NIT o el nombre de una compra con el proveedor elegido (sin acentos ni signos).
create or replace function public.corp_es_proveedor(p_nit text, p_nombre text, p_prov jsonb) returns boolean
language sql immutable set search_path to '' as $$
  select coalesce(p_prov -> 'nits', '[]') ? upper(regexp_replace(coalesce(p_nit, ''), '[^0-9A-Za-z]', '', 'g'))
    or (n <> '' and (coalesce(p_prov -> 'nombres', '[]') ? n or (coalesce(p_prov ->> 'texto', '') <> '' and position(p_prov ->> 'texto' in n) > 0)))
  from (select btrim(regexp_replace(translate(upper(coalesce(p_nombre, '')), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'), '\s+', ' ', 'g')) n) x;
$$;
revoke all on function public.corp_es_proveedor(text, text, jsonb) from public, anon, authenticated;

-- 2) El libro, con el proveedor (la versión del 709 más el parámetro).
drop function if exists public.corp_libro_iva(bigint[], date, date, text, boolean, boolean, integer, integer, bigint[]);
create or replace function public.corp_libro_iva(p_locs bigint[], p_desde date, p_hasta date, p_libro text, p_sin_periodo boolean default false, p_detalle boolean default true, p_salto integer default 0, p_limite integer default 10000, p_unidades bigint[] default null, p_prov jsonb default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_r jsonb; t0 timestamptz := p_desde::timestamp at time zone 'America/Guatemala'; t1 timestamptz := (p_hasta + 1)::timestamp at time zone 'America/Guatemala';
begin
  perform public.corp_permiso(p_locs);
  if p_libro = 'VENTAS' then
    with em as (select l.id l, coalesce(nullif(max(e.porcentaje_iva), 0), 12) / 100 tasa from public.localidades l left join public.sat_emisores e on e.localidad_id = l.id where l.id = any (p_locs) group by 1),
    a as materialized (
      select 'F' cl, f.id, un.u l, (f.fecha_emision at time zone 'America/Guatemala')::date dia, coalesce(f.tipo_dte, 'FACT') tipo, coalesce(f.serie, '') serie, coalesce(nullif(f.numero_dte, ''), nullif(f.no_interno, ''), f.numero::text) numero, coalesce(nullif(f.nit, ''), 'CF') nit, coalesce(f.nombre, '') nombre, f.estado = 'ANULADA' anul,
        coalesce(f.exento_iva, false) exe, case when f.estado = 'ANULADA' then 0 else f.total * x.k end total,
        case when f.estado = 'ANULADA' or coalesce(f.exento_iva, false) or f.tipo_dte in ('FPEQ', 'FCAP', 'RECI', 'RDON') then 0 when f.iva > 0 then f.iva * x.k else f.total * x.k - f.total * x.k / (1 + em.tasa) end iva
      from public.facturas_venta f join em on em.l = f.localidad_id left join public.monedas m on m.id = f.moneda_id cross join lateral (select case when coalesce(m.iso, 'GTQ') = 'GTQ' then 1 else coalesce(nullif(f.tipo_cambio, 0), 1) end k) x
        left join public.corp_suc_bodegas(p_locs, p_unidades) sb on sb.b = f.bodega_id left join public.corp_suc_partidas(p_locs, p_unidades) sp on sp.p = f.partida_id cross join lateral (select coalesce(-sb.id, -sp.id, f.localidad_id) u) un
      where f.localidad_id = any (p_locs) and f.fecha_emision >= t0 and f.fecha_emision < t1 and (p_unidades is null or un.u = any (p_unidades))
      union all
      select 'N', n.id, un.u, (n.fecha_emision at time zone 'America/Guatemala')::date, coalesce(n.tipo_dte, case n.tipo when 'DÉBITO' then 'NDEB' when 'ABONO' then 'NABN' else 'NCRE' end), coalesce(n.serie, ''), coalesce(nullif(n.numero_dte, ''), 'N-' || n.numero), coalesce(nullif(n.nit, ''), 'CF'), coalesce(n.nombre, ''), n.estado = 'ANULADA',
        coalesce(n.exento_iva, false), z.t, case when coalesce(n.exento_iva, false) then 0 else z.t - z.t / (1 + em.tasa) end
      from public.notas_venta n join em on em.l = n.localidad_id left join public.monedas m on m.id = n.moneda_id
        cross join lateral (select case when n.estado = 'ANULADA' then 0 else (case when n.tipo = 'DÉBITO' then 1 else -1 end) * n.valor * (case when coalesce(m.iso, 'GTQ') = 'GTQ' then 1 else coalesce(nullif(n.tipo_cambio, 0), 1) end) end t) z
        left join public.corp_suc_bodegas(p_locs, p_unidades) sb on sb.b = n.bodega_id cross join lateral (select coalesce(-sb.id, n.localidad_id) u) un
      where n.localidad_id = any (p_locs) and n.fecha_emision >= t0 and n.fecha_emision < t1 and (p_unidades is null or un.u = any (p_unidades))
    ), d as materialized (select a.*, case when exe then 0 else total - iva end grav, case when exe then total else 0 end exen from a),
    pag as materialized (select d.*, row_number() over (order by d.dia, d.l, d.numero, d.cl, d.id) o from d where p_detalle order by o offset greatest(p_salto, 0) limit least(greatest(p_limite, 1), 20000))
    select jsonb_build_object('total', (select count(*) from d), 'sin', 0,
      'resumen', (select coalesce(jsonb_agg(jsonb_build_array(l, m, n, an, g, e, i, t)), '[]') from (select l, to_char(dia, 'YYYY-MM') m, count(*) n, count(*) filter (where anul) an, round(sum(grav), 2) g, round(sum(exen), 2) e, round(sum(iva), 2) i, round(sum(total), 2) t from d group by 1, 2) q),
      'terceros', (select coalesce(jsonb_agg(jsonb_build_array(nombre, t)), '[]') from (select max(nombre) nombre, round(sum(total), 2) t from d where not anul group by case when nit = 'CF' then upper(btrim(nombre)) else nit end order by 2 desc limit 10) q),
      'docs', (select coalesce(jsonb_agg(jsonb_build_array(cl, id, l, dia, tipo, serie, numero, nit, nombre, round(grav, 2), round(exen, 2), round(iva, 2), round(total, 2), anul) order by o), '[]') from pag)) into v_r;
  else
    with b as materialized (
      select c.id, un.u l, c.fecha_documento dia, coalesce(c.tipo_dte, 'FACTURA') tipo, coalesce(c.serie, '') serie, coalesce(c.documento, '') numero, coalesce(c.nit, '') nit, coalesce(c.proveedor_nombre, '') nombre, coalesce(c.clasificacion, '') ~ 'SERVIC' ser, c.anio_presentacion is null or c.mes_presentacion is null sin,
        case when c.anio_presentacion is not null and c.mes_presentacion is not null then make_date(c.anio_presentacion, c.mes_presentacion, 1) else date_trunc('month', c.fecha_documento)::date end per,
        coalesce(c.valor_total, 0) * x.k total, coalesce(c.iva, 0) * x.k iva, coalesce(c.exento, 0) * x.k exen, coalesce(c.idp, 0) * x.k idp
      from public.compras c left join public.monedas m on m.id = c.moneda_id cross join lateral (select case when coalesce(m.iso, 'GTQ') = 'GTQ' then 1 else coalesce(nullif(c.tipo_cambio, 0), 1) end k) x
        left join public.corp_suc(p_locs, p_unidades) sn on sn.l = c.localidad_id and sn.numero = c.sucursal_anterior left join public.corp_suc_bodegas(p_locs, p_unidades) sb on sb.b = c.bodega_id left join public.corp_suc_partidas(p_locs, p_unidades) sp on sp.p = c.partida_id cross join lateral (select coalesce(-sn.id, -sb.id, -sp.id, c.localidad_id) u) un
      where c.localidad_id = any (p_locs) and (p_unidades is null or un.u = any (p_unidades)) and c.estado = 'ACTIVA' and (p_prov is null or public.corp_es_proveedor(c.nit, c.proveedor_nombre, p_prov)) and (c.anio_presentacion between extract(year from p_desde) and extract(year from p_hasta) or (c.anio_presentacion is null and c.fecha_documento between date_trunc('month', p_desde)::date and (date_trunc('month', p_hasta) + interval '1 month' - interval '1 day')::date))
    ), e as materialized (select b.*, greatest(0, total - iva - exen - idp) base from b where per between date_trunc('month', p_desde)::date and p_hasta),
    d as materialized (select e.*, case when ser then 0 else base end bie, case when ser then base else 0 end svc from e where p_sin_periodo or not sin),
    pag as materialized (select d.*, row_number() over (order by d.dia, d.l, d.id) o from d where p_detalle order by o offset greatest(p_salto, 0) limit least(greatest(p_limite, 1), 20000))
    select jsonb_build_object('total', (select count(*) from d), 'sin', (select count(*) from e where sin),
      'resumen', (select coalesce(jsonb_agg(jsonb_build_array(l, m, n, b, s, p, x, i, t)), '[]') from (select l, to_char(per, 'YYYY-MM') m, count(*) n, round(sum(bie), 2) b, round(sum(svc), 2) s, round(sum(idp), 2) p, round(sum(exen), 2) x, round(sum(iva), 2) i, round(sum(total), 2) t from d group by 1, 2) q),
      'terceros', (select coalesce(jsonb_agg(jsonb_build_array(nombre, t)), '[]') from (select max(nombre) nombre, round(sum(total), 2) t from d group by case when upper(nit) in ('', 'CF', 'C/F') then upper(btrim(nombre)) else upper(regexp_replace(nit, '[^0-9A-Za-z]', '', 'g')) end order by 2 desc limit 10) q),
      'docs', (select coalesce(jsonb_agg(jsonb_build_array('C', id, l, dia, tipo, serie, numero, nit, nombre, round(bie, 2), round(svc, 2), round(idp, 2), round(exen, 2), round(iva, 2), round(total, 2)) order by o), '[]') from pag)) into v_r;
  end if;
  return v_r;
end $$;
revoke all on function public.corp_libro_iva(bigint[], date, date, text, boolean, boolean, integer, integer, bigint[], jsonb) from public, anon;
grant execute on function public.corp_libro_iva(bigint[], date, date, text, boolean, boolean, integer, integer, bigint[], jsonb) to authenticated;

notify pgrst, 'reload schema';
