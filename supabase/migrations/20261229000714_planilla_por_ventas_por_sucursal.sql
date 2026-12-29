-- =============================================================================
-- 714 · Estados financieros por sucursal: planilla repartida por ventas
--   1. «ESTABLECIMIENTO n» en la descripción de la partida también dice su
--      sucursal (el 713 solo reconocía «SUCURSAL n»).
--   2. Cada empresa puede pedir que la planilla sin sucursal se reparta entre las
--      suyas según lo que cada una vendió en el mismo mes. Se activa en
--      Contabilidad › Parámetros generales; por omisión no se reparte.
--      Solo entran las partidas cuyos gastos son de planilla (95 % o más); si en el mes
--      no hay ventas por sucursal, la partida sigue sin sucursal.
-- Solo consulta: no genera ni modifica partidas. Se puede repetir. Necesita el 713.
-- =============================================================================

-- ===== Parte 1 · Opción por empresa =====
alter table public.parametros_generales add column if not exists planilla_por_ventas boolean not null default false;
comment on column public.parametros_generales.planilla_por_ventas is 'Estados por sucursal: la planilla que no indica sucursal se reparte según las ventas del mes de cada una.';

-- ===== Parte 2 · Partidas de una sola sucursal =====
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
    select 3, p.id, sn.id from l join public.partidas p on p.localidad_id = l.l join sn on sn.l = p.localidad_id and sn.numero = (regexp_match(p.descripcion, '\m(?:SUCURSAL|ESTABLECIMIENTO)\s+(?:N[O°º.]*\s*)?0*([0-9]+)\M', 'i'))[1]
  )
  select g.p, g.id from (select z.p, z.o, min(z.id) id, count(distinct z.id) n, min(z.o) over (partition by z.p) m from z group by z.p, z.o) g where g.o = g.m and g.n = 1;
$$;
revoke all on function public.corp_suc_partidas(bigint[], bigint[]) from public, anon, authenticated;

-- ===== Parte 3 · Planilla repartida por las ventas del mes =====
create or replace function public.corp_suc_planilla(p_locs bigint[], p_unidades bigint[]) returns table(i bigint, id bigint, debe numeric, haber numeric)
language sql stable security definer set search_path to '' as $$
  with l as materialized (select g.localidad_id l from public.parametros_generales g where p_unidades is not null and g.localidad_id = any (p_locs) and g.planilla_por_ventas and exists (select 1 from public.sucursales s where s.localidad_id = g.localidad_id)),
  sn as materialized (select * from public.corp_suc(p_locs, p_unidades)), sc as materialized (select * from public.corp_suc_centros(p_locs, p_unidades)), sp as materialized (select * from public.corp_suc_partidas(p_locs, p_unidades)),
  x as materialized (
    select x.id i, p.id p, p.localidad_id l, p.anio, p.mes, k.codigo, k.nombre, x.debe, x.haber, coalesce(sn.id, sc.id, sp.id) u
    from l join public.partidas p on p.localidad_id = l.l and p.estado = 'VIGENTE' and p.cierre_ejercicio is null join public.partida_lineas x on x.partida_id = p.id join public.cuentas k on k.id = x.cuenta_id
      left join sn on sn.l = p.localidad_id and sn.numero = x.sucursal_anterior::text left join sc on sc.l = p.localidad_id and sc.c = x.centro_id left join sp on sp.p = p.id
  ), v as (select x.l, x.anio, x.mes, x.u, sum(x.haber - x.debe) v from x where x.u is not null and x.codigo like '4%' group by 1, 2, 3, 4 having sum(x.haber - x.debe) > 0),
  t as (select v.l, v.anio, v.mes, sum(v.v) t from v group by 1, 2, 3),
  g as (select x.p from x group by 1 having bool_and(x.u is null) and sum(abs(x.debe - x.haber)) filter (where x.nombre ~* 'SUELDO|SALARIO|IGSS|IRTRA|BONIFICACI|AGUINALDO|INDEMNIZACI|VACACION|PRESTACION' and x.codigo !~ '^[123]')
        >= 0.95 * sum(abs(x.debe - x.haber)) filter (where x.codigo !~ '^[123]'))
  select x.i, v.u, x.debe * v.v / t.t, x.haber * v.v / t.t from g join x on x.p = g.p join t on t.l = x.l and t.anio = x.anio and t.mes = x.mes join v on v.l = x.l and v.anio = x.anio and v.mes = x.mes;
$$;
revoke all on function public.corp_suc_planilla(bigint[], bigint[]) from public, anon, authenticated;

-- ===== Parte 4 · Partes de cada línea repartida =====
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
  select x.i, b.u, x.debe * b.v / t.t, x.haber * b.v / t.t from t join b on b.p = t.p join x on x.p = t.p and x.u is null
  union all
  select g.i, g.id, g.debe, g.haber from public.corp_suc_planilla(p_locs, p_unidades) g;
$$;
revoke all on function public.corp_suc_partes(bigint[], bigint[]) from public, anon, authenticated;

notify pgrst, 'reload schema';
select 'Script 714 aplicado: planilla por ventas en los estados por sucursal' as resultado;
