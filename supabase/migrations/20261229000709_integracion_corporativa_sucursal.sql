-- Ya aplicado el 713, este script regresaría una versión anterior: no se ejecuta.
do $$ begin
  if to_regprocedure('public.corp_suc_partes(bigint[],bigint[])') is not null then raise exception 'No hace falta: el script 713 ya está aplicado y reemplaza a este.'; end if;
end $$;

-- 709 · Integración corporativa por sucursal
--   Los reportes corporativos se ven por toda la corporación, por un conjunto de empresas o por sucursal.
--   p_unidades vacío: igual que antes, por empresa. Con valores: los negativos son sucursales (−id) y los positivos, lo de esa empresa que no indica sucursal.
--   La sucursal de cada movimiento sale, en este orden, del número de sucursal de la línea, de su centro de costo (o el centro mayor) y del documento que la originó.
--   Solo consulta: no genera ni modifica partidas. Se puede repetir.

-- 1) De dónde sale la sucursal de un movimiento.
create or replace function public.corp_suc(p_locs bigint[], p_unidades bigint[]) returns table(id bigint, l bigint, numero text)
language sql stable security definer set search_path to '' as $$
  select distinct on (s.localidad_id, s.numero) s.id, s.localidad_id, s.numero::text from public.sucursales s where p_unidades is not null and s.localidad_id = any (p_locs) order by s.localidad_id, s.numero, s.id;
$$;
revoke all on function public.corp_suc(bigint[], bigint[]) from public, anon, authenticated;
create or replace function public.corp_suc_centros(p_locs bigint[], p_unidades bigint[]) returns table(l bigint, c bigint, id bigint)
language sql stable security definer set search_path to '' as $$
  with recursive z as (
    select s.localidad_id l, s.centro_costo_id c, s.id, 0 n from public.sucursales s where p_unidades is not null and s.centro_costo_id is not null and s.localidad_id = any (p_locs)
    union all
    select z.l, k.id, z.id, z.n + 1 from z join public.centros_costo k on k.centro_mayor_id = z.c where z.n < 12
  ) select distinct on (z.l, z.c) z.l, z.c, z.id from z order by z.l, z.c, z.n, z.id;
$$;
revoke all on function public.corp_suc_centros(bigint[], bigint[]) from public, anon, authenticated;
create or replace function public.corp_suc_bodegas(p_locs bigint[], p_unidades bigint[]) returns table(b bigint, id bigint)
language sql stable security definer set search_path to '' as $$
  select distinct on (s.bodega_id) s.bodega_id, s.id from public.sucursales s where p_unidades is not null and s.bodega_id is not null and s.localidad_id = any (p_locs) order by s.bodega_id, s.id;
$$;
revoke all on function public.corp_suc_bodegas(bigint[], bigint[]) from public, anon, authenticated;
create or replace function public.corp_suc_partidas(p_locs bigint[], p_unidades bigint[]) returns table(p bigint, id bigint)
language sql stable security definer set search_path to '' as $$
  select z.p, min(z.id) from (
    select c.partida_id p, coalesce(sn.id, sb.id) id from public.compras c left join public.corp_suc(p_locs, p_unidades) sn on sn.l = c.localidad_id and sn.numero = c.sucursal_anterior left join public.corp_suc_bodegas(p_locs, p_unidades) sb on sb.b = c.bodega_id
    where p_unidades is not null and c.partida_id is not null and c.localidad_id in (select s.localidad_id from public.sucursales s where s.localidad_id = any (p_locs))
    union all
    select f.partida_id, sb.id from public.facturas_venta f join public.corp_suc_bodegas(p_locs, p_unidades) sb on sb.b = f.bodega_id where p_unidades is not null and f.partida_id is not null and f.localidad_id = any (p_locs)
  ) z where z.id is not null group by z.p having count(distinct z.id) = 1;
$$;
revoke all on function public.corp_suc_partidas(bigint[], bigint[]) from public, anon, authenticated;

-- 2) Las lecturas de los reportes, con la sucursal.
drop function if exists public.corp_saldos(bigint[], date, date, boolean, boolean);
create or replace function public.corp_saldos(p_locs bigint[], p_desde date, p_hasta date, p_aprobadas boolean default false, p_mensual boolean default false, p_unidades bigint[] default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_r jsonb;
begin
  perform public.corp_permiso(p_locs);
  if p_hasta < p_desde then raise exception 'La fecha inicial es posterior a la final.' using errcode = 'P0001'; end if;
  with recursive ps as materialized (
    select p.id, p.localidad_id l, public.corp_dia(p.fecha, p.anio, p.mes) dia, coalesce(t.siglas, '') = 'PCR' pcr, coalesce(t.siglas, '') = 'PCR' or coalesce(p.cierre_ejercicio, '') = 'DIST' cie
    from public.partidas p left join public.tipos_partida t on t.id = p.tipo_partida_id
    where p.localidad_id = any (p_locs) and p.estado = 'VIGENTE' and make_date(p.anio, p.mes, 1) <= p_hasta and coalesce(p.cierre_ejercicio, '') not in ('PCE', 'PA') and (not p_aprobadas or p.aprobada)
  ), ls as materialized (
    select un.u l, x.cuenta_id c, ps.id p, ps.dia, ps.pcr, ps.cie, x.debe, x.haber from ps join public.partida_lineas x on x.partida_id = ps.id
      left join public.corp_suc(p_locs, p_unidades) sn on sn.l = ps.l and sn.numero = x.sucursal_anterior::text left join public.corp_suc_centros(p_locs, p_unidades) sc on sc.l = ps.l and sc.c = x.centro_id left join public.corp_suc_partidas(p_locs, p_unidades) sp on sp.p = x.partida_id
      cross join lateral (select coalesce(-sn.id, -sc.id, -sp.id, ps.l) u) un
    where ps.dia <= p_hasta and (p_unidades is null or un.u = any (p_unidades))
  ), s as materialized (
    select l, c, coalesce(sum(debe - haber) filter (where dia < p_desde), 0) ini, coalesce(sum(debe) filter (where dia >= p_desde), 0) d, coalesce(sum(haber) filter (where dia >= p_desde), 0) h,
      coalesce(sum(debe) filter (where dia >= p_desde and pcr), 0) dc, coalesce(sum(haber) filter (where dia >= p_desde and pcr), 0) hc, coalesce(sum(debe - haber) filter (where dia >= p_desde and cie and not pcr), 0) dist
    from ls group by 1, 2
  ), k as (
    select k.id, k.codigo, k.nombre, k.cuenta_mayor_id, k.nivel, k.tipo_cuenta_id from public.cuentas k where k.id in (select c from s)
    union
    select m.id, m.codigo, m.nombre, m.cuenta_mayor_id, m.nivel, m.tipo_cuenta_id from k join public.cuentas m on m.id = k.cuenta_mayor_id
  )
  select jsonb_build_object(
    'saldos', (select coalesce(jsonb_agg(jsonb_build_array(l, c, round(ini, 2), round(d, 2), round(h, 2), round(dc, 2), round(hc, 2), round(dist, 2))), '[]') from s where ini <> 0 or d <> 0 or h <> 0),
    'mes', case when p_mensual then (select coalesce(jsonb_agg(jsonb_build_array(l, c, m, d, h, n)), '[]') from (select l, c, to_char(dia, 'YYYY-MM') m, round(sum(debe), 2) d, round(sum(haber), 2) h, round(coalesce(sum(debe - haber) filter (where not pcr), 0), 2) n from ls where dia >= p_desde group by 1, 2, 3) z where d <> 0 or h <> 0) end,
    'cuentas', (select coalesce(jsonb_agg(jsonb_build_array(k.id, k.codigo, k.nombre, k.cuenta_mayor_id, k.nivel, t.descripcion, t.reporte_financiero)), '[]') from k left join public.tipos_cuenta t on t.id = k.tipo_cuenta_id),
    'partidas', case when p_unidades is null then (select count(*) from ps where dia between p_desde and p_hasta) else (select count(distinct p) from ls where dia >= p_desde) end,
    'pares', (select coalesce(jsonb_agg(jsonb_build_object('d', i.descripcion, 'la', i.localidad_a_id, 'ca', i.cuenta_a, 'lb', i.localidad_b_id, 'cb', i.cuenta_b)), '[]') from public.cuentas_intercompania i where p_unidades is null and i.activo and i.localidad_a_id = any (p_locs) and i.localidad_b_id = any (p_locs)),
    'elim', (select coalesce(jsonb_agg(jsonb_build_object('d', e.descripcion, 'o', e.organizacion_id, 'deb', e.cuenta_debe, 'hab', e.cuenta_haber, 'v', e.valor)), '[]') from public.consolidacion_eliminaciones e where p_unidades is null and e.anio = extract(year from p_hasta) and e.mes = extract(month from p_hasta) and e.organizacion_id in (select organizacion_id from public.localidades where id = any (p_locs)))
  ) into v_r;
  return v_r;
end $$;
revoke all on function public.corp_saldos(bigint[], date, date, boolean, boolean, bigint[]) from public, anon;
grant execute on function public.corp_saldos(bigint[], date, date, boolean, boolean, bigint[]) to authenticated;

drop function if exists public.corp_centros(bigint[], date, date, boolean);
create or replace function public.corp_centros(p_locs bigint[], p_desde date, p_hasta date, p_aprobadas boolean default false, p_unidades bigint[] default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_r jsonb;
begin
  perform public.corp_permiso(p_locs);
  with recursive s as materialized (
    select un.u l, x.cuenta_id c, coalesce(x.centro_id, 0) e, sum(x.debe - x.haber) v
    from public.partidas p left join public.tipos_partida t on t.id = p.tipo_partida_id join public.partida_lineas x on x.partida_id = p.id
      left join public.corp_suc(p_locs, p_unidades) sn on sn.l = p.localidad_id and sn.numero = x.sucursal_anterior::text left join public.corp_suc_centros(p_locs, p_unidades) sc on sc.l = p.localidad_id and sc.c = x.centro_id left join public.corp_suc_partidas(p_locs, p_unidades) sp on sp.p = x.partida_id
      cross join lateral (select coalesce(-sn.id, -sc.id, -sp.id, p.localidad_id) u) un
    where p.localidad_id = any (p_locs) and p.estado = 'VIGENTE' and make_date(p.anio, p.mes, 1) between date_trunc('month', p_desde)::date and p_hasta and coalesce(p.cierre_ejercicio, '') not in ('PCE', 'PA') and coalesce(t.siglas, '') <> 'PCR'
      and (not p_aprobadas or p.aprobada) and public.corp_dia(p.fecha, p.anio, p.mes) between p_desde and p_hasta and (p_unidades is null or un.u = any (p_unidades))
    group by 1, 2, 3
  ), k as (
    select k.id, k.codigo, k.nombre, k.cuenta_mayor_id, k.nivel, k.tipo_cuenta_id from public.cuentas k where k.id in (select c from s)
    union
    select m.id, m.codigo, m.nombre, m.cuenta_mayor_id, m.nivel, m.tipo_cuenta_id from k join public.cuentas m on m.id = k.cuenta_mayor_id
  ), ce as (
    select c.id, c.nombre, c.centro_mayor_id from public.centros_costo c where c.id in (select e from s)
    union
    select m.id, m.nombre, m.centro_mayor_id from ce join public.centros_costo m on m.id = ce.centro_mayor_id
  )
  select jsonb_build_object('valores', (select coalesce(jsonb_agg(jsonb_build_array(l, c, e, round(s.v, 2))), '[]') from s where s.v <> 0),
    'cuentas', (select coalesce(jsonb_agg(jsonb_build_array(k.id, k.codigo, k.nombre, k.cuenta_mayor_id, k.nivel, t.descripcion, t.reporte_financiero)), '[]') from k left join public.tipos_cuenta t on t.id = k.tipo_cuenta_id),
    'centros', (select coalesce(jsonb_agg(jsonb_build_array(id, nombre, centro_mayor_id)), '[]') from ce)) into v_r;
  return v_r;
end $$;
revoke all on function public.corp_centros(bigint[], date, date, boolean, bigint[]) from public, anon;
grant execute on function public.corp_centros(bigint[], date, date, boolean, bigint[]) to authenticated;

drop function if exists public.corp_diario(bigint[], date, date, boolean, bigint[], boolean, integer, integer);
create or replace function public.corp_diario(p_locs bigint[], p_desde date, p_hasta date, p_aprobadas boolean default false, p_cuentas bigint[] default null, p_memoria boolean default false, p_salto integer default 0, p_limite integer default 10000, p_unidades bigint[] default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_r jsonb;
begin
  perform public.corp_permiso(p_locs);
  with ps as materialized (
    select p.id, p.localidad_id l, public.corp_dia(p.fecha, p.anio, p.mes) dia, coalesce(t.siglas, 'P') siglas, p.numero, p.anio, p.mes, p.descripcion
    from public.partidas p left join public.tipos_partida t on t.id = p.tipo_partida_id
    where p.localidad_id = any (p_locs) and p.estado = 'VIGENTE' and make_date(p.anio, p.mes, 1) between date_trunc('month', p_desde)::date and p_hasta and (p_memoria or coalesce(p.cierre_ejercicio, '') not in ('PCE', 'PA')) and (not p_aprobadas or p.aprobada)
  ), pd as materialized (
    select ps.*, row_number() over (order by ps.dia, l.organizacion_id, l.correlativo, ps.anio, ps.mes, ps.numero, ps.id) orden from ps join public.localidades l on l.id = ps.l where ps.dia between p_desde and p_hasta
  ), x as materialized (
    select pd.id p, pd.orden, i.id i, i.linea, i.cuenta_id c, i.debe, i.haber, nullif(btrim(coalesce(i.concepto, '')), btrim(coalesce(pd.descripcion, ''))) t , un.u from pd join public.partida_lineas i on i.partida_id = pd.id
      left join public.corp_suc(p_locs, p_unidades) sn on sn.l = pd.l and sn.numero = i.sucursal_anterior::text left join public.corp_suc_centros(p_locs, p_unidades) sc on sc.l = pd.l and sc.c = i.centro_id left join public.corp_suc_partidas(p_locs, p_unidades) sp on sp.p = i.partida_id
      cross join lateral (select coalesce(-sn.id, -sc.id, -sp.id, pd.l) u) un
    where (p_cuentas is null or i.cuenta_id = any (p_cuentas)) and (p_unidades is null or un.u = any (p_unidades))
  ), pag as materialized (
    select * from x order by orden, u, linea, i offset greatest(p_salto, 0) limit least(greatest(p_limite, 1), 20000)
  )
  select jsonb_build_object('total', (select count(*) from x), 'debe', (select coalesce(round(sum(debe), 2), 0) from x), 'haber', (select coalesce(round(sum(haber), 2), 0) from x), 'npartidas', (select count(distinct p) from x),
    'partidas', (select coalesce(jsonb_agg(jsonb_build_array(id, l, dia, siglas, numero, mes, anio, descripcion)), '[]') from pd where id in (select p from pag)),
    'lineas', (select coalesce(jsonb_agg(case when p_unidades is null then jsonb_build_array(p, c, round(debe, 2), round(haber, 2), t) else jsonb_build_array(p, c, round(debe, 2), round(haber, 2), t, u) end order by orden, u, linea, i), '[]') from pag),
    'cuentas', (select coalesce(jsonb_agg(jsonb_build_array(k.id, k.codigo, k.nombre)), '[]') from public.cuentas k where k.id in (select c from pag))) into v_r;
  return v_r;
end $$;
revoke all on function public.corp_diario(bigint[], date, date, boolean, bigint[], boolean, integer, integer, bigint[]) from public, anon;
grant execute on function public.corp_diario(bigint[], date, date, boolean, bigint[], boolean, integer, integer, bigint[]) to authenticated;

drop function if exists public.corp_libro_iva(bigint[], date, date, text, boolean, boolean, integer, integer);
create or replace function public.corp_libro_iva(p_locs bigint[], p_desde date, p_hasta date, p_libro text, p_sin_periodo boolean default false, p_detalle boolean default true, p_salto integer default 0, p_limite integer default 10000, p_unidades bigint[] default null) returns jsonb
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
      where c.localidad_id = any (p_locs) and (p_unidades is null or un.u = any (p_unidades)) and c.estado = 'ACTIVA' and (c.anio_presentacion between extract(year from p_desde) and extract(year from p_hasta) or (c.anio_presentacion is null and c.fecha_documento between date_trunc('month', p_desde)::date and (date_trunc('month', p_hasta) + interval '1 month' - interval '1 day')::date))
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
revoke all on function public.corp_libro_iva(bigint[], date, date, text, boolean, boolean, integer, integer, bigint[]) from public, anon;
grant execute on function public.corp_libro_iva(bigint[], date, date, text, boolean, boolean, integer, integer, bigint[]) to authenticated;

drop function if exists public.corp_presupuesto(bigint[], integer);
create or replace function public.corp_presupuesto(p_locs bigint[], p_anio integer, p_unidades bigint[] default null) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_r jsonb;
begin
  perform public.corp_permiso(p_locs);
  select coalesce(jsonb_agg(jsonb_build_array(l, codigo, nombre, grupo, naturaleza, p, e, n)), '[]') into v_r from (
    select un.u l, r.codigo, r.nombre, r.grupo, r.naturaleza, round(sum(x.presupuestado), 2) p, round(sum(x.ejecutado), 2) e, count(distinct p.id) n
    from public.presupuestos p join public.presupuesto_lineas x on x.presupuesto_id = p.id join public.rubros_presupuesto r on r.id = x.rubro_id
    left join public.corp_suc_centros(p_locs, p_unidades) sc on sc.l = p.localidad_id and sc.c = coalesce(x.centro_id, p.centro_id) cross join lateral (select coalesce(-sc.id, p.localidad_id) u) un
    where p.localidad_id = any (p_locs) and p.anio = p_anio and (p_unidades is null or un.u = any (p_unidades)) group by 1, 2, 3, 4, 5) z;
  return v_r;
end $$;
revoke all on function public.corp_presupuesto(bigint[], integer, bigint[]) from public, anon;
grant execute on function public.corp_presupuesto(bigint[], integer, bigint[]) to authenticated;

notify pgrst, 'reload schema';
select 'Script 709 aplicado: Integración corporativa por sucursal' as resultado;
