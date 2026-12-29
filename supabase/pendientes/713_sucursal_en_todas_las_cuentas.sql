-- Ya aplicado el 714, este script regresaría una versión anterior: no se ejecuta.
do $$ begin
  if to_regprocedure('public.corp_suc_planilla(bigint[],bigint[])') is not null then raise exception 'No hace falta: el script 714 ya está aplicado y reemplaza a este.'; end if;
end $$;

-- =============================================================================
-- 713 · Estados financieros por sucursal: también las cuentas de balance
-- La sucursal venía casi solo en las líneas de ingresos y gastos; el banco, los
-- clientes, los proveedores y el IVA de la misma partida quedaban «Sin sucursal».
-- Ahora, para las empresas con sucursales registradas:
--   1. si la partida tiene una sola sucursal, todas sus líneas son de ella;
--   2. si tiene varias, las líneas que no la indican se reparten en proporción a
--      lo que cada sucursal registró, de modo que cada una queda cuadrada;
--   3. si nada la indica pero la descripción dice «SUCURSAL n», es de esa.
-- Lo que no tiene ningún indicio sigue en «Sin sucursal asignada».
-- Solo consulta: no genera ni modifica partidas. Se puede repetir.
-- Necesita el 709 y el 710; si alguno se repite, hay que repetir este después.
-- =============================================================================

-- ===== Parte 1 · Partidas de una sola sucursal =====
create or replace function public.corp_suc_partidas(p_locs bigint[], p_unidades bigint[]) returns table(p bigint, id bigint)
language sql stable security definer set search_path to '' as $$
  with l as materialized (select distinct s.localidad_id l from public.sucursales s where p_unidades is not null and s.localidad_id = any (p_locs)),
  sn as materialized (select * from public.corp_suc(p_locs, p_unidades)), sb as materialized (select * from public.corp_suc_bodegas(p_locs, p_unidades)), sc as materialized (select * from public.corp_suc_centros(p_locs, p_unidades)),
  z as (
    -- 1: lo que dicen las líneas de la partida
    select 1 o, x.partida_id p, coalesce(sn.id, sc.id) id from l join public.partidas p on p.localidad_id = l.l join public.partida_lineas x on x.partida_id = p.id
      left join sn on sn.l = p.localidad_id and sn.numero = x.sucursal_anterior::text left join sc on sc.l = p.localidad_id and sc.c = x.centro_id
    where coalesce(sn.id, sc.id) is not null
    union all
    -- 2: el documento que la originó
    select 2, c.partida_id, coalesce(sn.id, sb.id) from l join public.compras c on c.localidad_id = l.l left join sn on sn.l = c.localidad_id and sn.numero = c.sucursal_anterior left join sb on sb.b = c.bodega_id
    where c.partida_id is not null and coalesce(sn.id, sb.id) is not null
    union all
    select 2, f.partida_id, sb.id from l join public.facturas_venta f on f.localidad_id = l.l join sb on sb.b = f.bodega_id where f.partida_id is not null
    union all
    -- 3: su descripción
    select 3, p.id, sn.id from l join public.partidas p on p.localidad_id = l.l join sn on sn.l = p.localidad_id and sn.numero = (regexp_match(p.descripcion, '\mSUCURSAL\s+(?:N[O°º.]*\s*)?0*([0-9]+)\M', 'i'))[1]
  )
  select g.p, g.id from (select z.p, z.o, min(z.id) id, count(distinct z.id) n, min(z.o) over (partition by z.p) m from z group by z.p, z.o) g where g.o = g.m and g.n = 1;
$$;
revoke all on function public.corp_suc_partidas(bigint[], bigint[]) from public, anon, authenticated;

-- ===== Parte 2 · Reparto en las partidas de varias sucursales =====
create or replace function public.corp_suc_partes(p_locs bigint[], p_unidades bigint[]) returns table(i bigint, id bigint, debe numeric, haber numeric)
language sql stable security definer set search_path to '' as $$
  with l as materialized (select distinct s.localidad_id l from public.sucursales s where p_unidades is not null and s.localidad_id = any (p_locs)),
  sn as materialized (select * from public.corp_suc(p_locs, p_unidades)), sc as materialized (select * from public.corp_suc_centros(p_locs, p_unidades)),
  x as materialized (
    select x.id i, x.partida_id p, x.debe, x.haber, coalesce(sn.id, sc.id) u from l join public.partidas p on p.localidad_id = l.l and p.estado = 'VIGENTE' join public.partida_lineas x on x.partida_id = p.id
      left join sn on sn.l = p.localidad_id and sn.numero = x.sucursal_anterior::text left join sc on sc.l = p.localidad_id and sc.c = x.centro_id
  ), b as (select x.p, x.u, sum(x.debe - x.haber) v from x where x.u is not null group by 1, 2),
  -- Solo si todas las sucursales de la partida quedaron del mismo lado y con saldo.
  t as (select b.p, sum(b.v) t from b group by 1 having count(*) > 1 and (min(b.v) > 0 or max(b.v) < 0))
  select x.i, b.u, x.debe * b.v / t.t, x.haber * b.v / t.t from t join b on b.p = t.p join x on x.p = t.p and x.u is null;
$$;
revoke all on function public.corp_suc_partes(bigint[], bigint[]) from public, anon, authenticated;

-- ===== Parte 3 · Contabilidad › Reportes y gráficas =====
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
  -- partes: { línea: [[sucursal, debe, haber], …] } de las que se reparten.
  return v_r || jsonb_build_object('partes', (select coalesce(jsonb_object_agg(q.i, q.v), '{}') from (
    select t.i, jsonb_agg(jsonb_build_array(t.id, round(t.debe, 8), round(t.haber, 8)) order by t.id) v from public.corp_suc_partes(v_l, v_u) t group by 1) q));
end $$;
revoke all on function public.conta_lineas_sucursal(bigint[]) from public, anon;
grant execute on function public.conta_lineas_sucursal(bigint[]) to authenticated;

-- ===== Parte 4 · Integración corporativa: la misma regla =====
CREATE OR REPLACE FUNCTION public.corp_saldos(p_locs bigint[], p_desde date, p_hasta date, p_aprobadas boolean DEFAULT false, p_mensual boolean DEFAULT false, p_unidades bigint[] DEFAULT NULL::bigint[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_r jsonb;
begin
  perform public.corp_permiso(p_locs);
  if p_hasta < p_desde then raise exception 'La fecha inicial es posterior a la final.' using errcode = 'P0001'; end if;
  with recursive ps as materialized (
    select p.id, p.localidad_id l, public.corp_dia(p.fecha, p.anio, p.mes) dia, coalesce(t.siglas, '') = 'PCR' pcr, coalesce(t.siglas, '') = 'PCR' or coalesce(p.cierre_ejercicio, '') = 'DIST' cie
    from public.partidas p left join public.tipos_partida t on t.id = p.tipo_partida_id
    where p.localidad_id = any (p_locs) and p.estado = 'VIGENTE' and make_date(p.anio, p.mes, 1) <= p_hasta and coalesce(p.cierre_ejercicio, '') not in ('PCE', 'PA') and (not p_aprobadas or p.aprobada)
  ), ls as materialized (
    select un.u l, x.cuenta_id c, ps.id p, ps.dia, ps.pcr, ps.cie, coalesce(pt.debe, x.debe) debe, coalesce(pt.haber, x.haber) haber from ps join public.partida_lineas x on x.partida_id = ps.id
      left join public.corp_suc(p_locs, p_unidades) sn on sn.l = ps.l and sn.numero = x.sucursal_anterior::text left join public.corp_suc_centros(p_locs, p_unidades) sc on sc.l = ps.l and sc.c = x.centro_id left join public.corp_suc_partidas(p_locs, p_unidades) sp on sp.p = x.partida_id left join public.corp_suc_partes(p_locs, p_unidades) pt on pt.i = x.id
      cross join lateral (select coalesce(-sn.id, -sc.id, -sp.id, -pt.id, ps.l) u) un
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
end $function$;

CREATE OR REPLACE FUNCTION public.corp_centros(p_locs bigint[], p_desde date, p_hasta date, p_aprobadas boolean DEFAULT false, p_unidades bigint[] DEFAULT NULL::bigint[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_r jsonb;
begin
  perform public.corp_permiso(p_locs);
  with recursive s as materialized (
    select un.u l, x.cuenta_id c, coalesce(x.centro_id, 0) e, sum(coalesce(pt.debe, x.debe) - coalesce(pt.haber, x.haber)) v
    from public.partidas p left join public.tipos_partida t on t.id = p.tipo_partida_id join public.partida_lineas x on x.partida_id = p.id
      left join public.corp_suc(p_locs, p_unidades) sn on sn.l = p.localidad_id and sn.numero = x.sucursal_anterior::text left join public.corp_suc_centros(p_locs, p_unidades) sc on sc.l = p.localidad_id and sc.c = x.centro_id left join public.corp_suc_partidas(p_locs, p_unidades) sp on sp.p = x.partida_id left join public.corp_suc_partes(p_locs, p_unidades) pt on pt.i = x.id
      cross join lateral (select coalesce(-sn.id, -sc.id, -sp.id, -pt.id, p.localidad_id) u) un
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
end $function$;

CREATE OR REPLACE FUNCTION public.corp_diario(p_locs bigint[], p_desde date, p_hasta date, p_aprobadas boolean DEFAULT false, p_cuentas bigint[] DEFAULT NULL::bigint[], p_memoria boolean DEFAULT false, p_salto integer DEFAULT 0, p_limite integer DEFAULT 10000, p_unidades bigint[] DEFAULT NULL::bigint[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    select pd.id p, pd.orden, i.id i, i.linea, i.cuenta_id c, coalesce(pt.debe, i.debe) debe, coalesce(pt.haber, i.haber) haber, nullif(btrim(coalesce(i.concepto, '')), btrim(coalesce(pd.descripcion, ''))) t , un.u from pd join public.partida_lineas i on i.partida_id = pd.id
      left join public.corp_suc(p_locs, p_unidades) sn on sn.l = pd.l and sn.numero = i.sucursal_anterior::text left join public.corp_suc_centros(p_locs, p_unidades) sc on sc.l = pd.l and sc.c = i.centro_id left join public.corp_suc_partidas(p_locs, p_unidades) sp on sp.p = i.partida_id left join public.corp_suc_partes(p_locs, p_unidades) pt on pt.i = i.id
      cross join lateral (select coalesce(-sn.id, -sc.id, -sp.id, -pt.id, pd.l) u) un
    where (p_cuentas is null or i.cuenta_id = any (p_cuentas)) and (p_unidades is null or un.u = any (p_unidades))
  ), pag as materialized (
    select * from x order by orden, u, linea, i offset greatest(p_salto, 0) limit least(greatest(p_limite, 1), 20000)
  )
  select jsonb_build_object('total', (select count(*) from x), 'debe', (select coalesce(round(sum(debe), 2), 0) from x), 'haber', (select coalesce(round(sum(haber), 2), 0) from x), 'npartidas', (select count(distinct p) from x),
    'partidas', (select coalesce(jsonb_agg(jsonb_build_array(id, l, dia, siglas, numero, mes, anio, descripcion)), '[]') from pd where id in (select p from pag)),
    'lineas', (select coalesce(jsonb_agg(case when p_unidades is null then jsonb_build_array(p, c, round(debe, 2), round(haber, 2), t) else jsonb_build_array(p, c, round(debe, 2), round(haber, 2), t, u) end order by orden, u, linea, i), '[]') from pag),
    'cuentas', (select coalesce(jsonb_agg(jsonb_build_array(k.id, k.codigo, k.nombre)), '[]') from public.cuentas k where k.id in (select c from pag))) into v_r;
  return v_r;
end $function$;

notify pgrst, 'reload schema';
select 'Script 713 aplicado: sucursal en todas las cuentas' as resultado;
