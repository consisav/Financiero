-- Lote del 02 al 14-12-2026 («Datos Tecnoasla - AAPOS del 02-12-2026 al 14-12-2026»): mismo proceso del script 231, solo con los registros de este lote.
-- Script 479 · parte 2 de 2 · Organización 7 (AAPOS): detalle contable de las compras (ACT_DETCON_COMPRAS.xlsx), 189 líneas.
-- Se ejecuta después del script 477 (compras) y de la parte 0 del 231. Se puede ejecutar de nuevo: la segunda vez solo actualiza.
set lock_timeout = '20s';
-- Estadísticas al día: sin esto Postgres cree que la tabla de compras está casi vacía y la búsqueda de cada parte se vuelve muy lenta.
analyze public.compras;
analyze public.compra_lineas;

do $detcon$
declare
  v_org bigint; v_loc bigint; v_kc bigint; v_may bigint; r record; v_n int := 0; v_a int := 0; v_cen int := 0; v_sin_compra int; v_sin_cuenta text;
begin
  select id into v_org from public.organizaciones where codigo::text = '7';
  if v_org is null then raise exception 'No existe la organización 7.'; end if;

  -- a) Centros de costo de las líneas que no existen en el catálogo de centros de la localidad: se crean (el 0 es «sin centro»).
  for r in select * from (values (1, '211011304'), (1, '52010439'), (1, '211010501'), (1, '211011103'), (1, '211011106'), (1, '52010729'), (1, '211011101'), (1, '52010113'), (1, '52010106'), (1, '211011301'), (1, '211011102'), (1, '52010306'), (1, '52010414'), (1, '52010109'), (1, '211011307'), (1, '52010826'), (1, '112010509'), (1, '52010839'), (1, '211011107'), (1, '52010812'), (1, '52010815'), (1, '52010140'), (1, '52010342'), (1, '112010501'), (1, '52010112'), (1, '52010127'), (1, '52010327'), (1, '211011104'), (1, '52010529'), (1, '52010116')) as x(loc, codigo) loop
    select id into v_loc from public.localidades where organizacion_id = v_org and correlativo = r.loc;
    if v_loc is null then continue; end if;
    v_kc := null;
    select id into v_kc from public.catalogos_centros where localidad_id = v_loc order by (version = 1) desc, activo desc, version limit 1;
    if v_kc is null then
      insert into public.catalogos_centros (organizacion_id, localidad_id, version, fecha_del) values (v_org, v_loc, 1, date '2018-01-01') returning id into v_kc;
    end if;
    if exists (select 1 from public.centros_costo where catalogo_id = v_kc and codigo = r.codigo) then continue; end if;
    v_may := null;
    select id into v_may from public.centros_costo where catalogo_id = v_kc and length(codigo) < length(r.codigo) and left(r.codigo, length(codigo)) = codigo order by length(codigo) desc limit 1;
    insert into public.centros_costo (organizacion_id, catalogo_id, codigo, nombre, centro_mayor_id, integra, centro_anterior)
    values (v_org, v_kc, r.codigo, 'CENTRO DE COSTO ' || r.codigo || ' (CREADO AL MIGRAR COMPRAS)', v_may, true, r.codigo);
    v_cen := v_cen + 1;
  end loop;

  -- b) Las líneas. Las validaciones de la pantalla (compra anulada o con partida) se suspenden durante la carga.
  alter table public.compra_lineas disable trigger compra_lineas_validar;
  with m (loc, compra, linea, cuenta, version, centro, debe, haber, debe_ant, haber_ant) as (values
      (1::integer, 2169::integer, 1::integer, '2110113'::text, 1::integer, '211011304'::text, 0::numeric, 1950::numeric, null::numeric, null::numeric),
      (1, 2169, 2, '5201', 1, '52010439', 1950, 0, null, null),
      (1, 2170, 1, '2110113', 1, '211011304', 0, 6706.61, null, null),
      (1, 2170, 2, '5201', 1, '52010439', 7020, 0, null, null),
      (1, 2170, 3, '2110105', 1, '211010501', 0, 313.39, null, null),
      (1, 2171, 1, '2110111', 1, '211011103', 0, 7824.37, null, null),
      (1, 2171, 2, '5201', 1, '52010439', 8190, 0, null, null),
      (1, 2171, 3, '2110105', 1, '211010501', 0, 365.63, null, null),
      (1, 2172, 1, '2110113', 1, '211011304', 0, 2827.5, null, null),
      (1, 2172, 2, '5201', 1, '52010439', 2827.5, 0, null, null),
      (1, 2173, 1, '2110113', 1, '211011304', 0, 5460, null, null),
      (1, 2173, 2, '5201', 1, '52010439', 5460, 0, null, null),
      (1, 2174, 1, '2110113', 1, '211011304', 0, 17550, null, null),
      (1, 2174, 2, '5201', 1, '52010439', 17550, 0, null, null),
      (1, 2175, 1, '2110113', 1, '211011304', 0, 2730, null, null),
      (1, 2175, 2, '5201', 1, '52010439', 2730, 0, null, null),
      (1, 2176, 1, '2110113', 1, '211011304', 0, 4095, null, null),
      (1, 2176, 2, '5201', 1, '52010439', 4095, 0, null, null),
      (1, 2177, 1, '2110113', 1, '211011304', 0, 3120, null, null),
      (1, 2177, 2, '5201', 1, '52010439', 3120, 0, null, null),
      (1, 2178, 1, '2110111', 1, '211011103', 0, 4290, null, null),
      (1, 2178, 2, '5201', 1, '52010439', 4290, 0, null, null),
      (1, 2179, 1, '2110113', 1, '211011304', 0, 3315, null, null),
      (1, 2179, 2, '5201', 1, '52010439', 3315, 0, null, null),
      (1, 2180, 1, '2110111', 1, '211011103', 0, 2925, null, null),
      (1, 2180, 2, '5201', 1, '52010439', 2925, 0, null, null),
      (1, 2181, 1, '2110111', 1, '211011106', 0, 322616.13, null, null),
      (1, 2181, 2, '5201', 1, '52010729', 322616.13, 0, null, null),
      (1, 2182, 1, '2110111', 1, '211011101', 0, 1100, null, null),
      (1, 2182, 2, '5201', 1, '52010113', 1100, 0, null, null),
      (1, 2183, 1, '2110111', 1, '211011101', 0, 2352, null, null),
      (1, 2183, 2, '5201', 1, '52010106', 2352, 0, null, null),
      (1, 2184, 1, '2110111', 1, '211011101', 0, 784, null, null),
      (1, 2184, 2, '5201', 1, '52010106', 784, 0, null, null),
      (1, 2185, 1, '2110113', 1, '211011301', 0, 2352, null, null),
      (1, 2185, 2, '5201', 1, '52010106', 2352, 0, null, null),
      (1, 2186, 1, '2110113', 1, '211011301', 0, 784, null, null),
      (1, 2186, 2, '5201', 1, '52010106', 784, 0, null, null),
      (1, 2187, 1, '2110111', 1, '211011102', 0, 784, null, null),
      (1, 2187, 2, '5201', 1, '52010306', 784, 0, null, null),
      (1, 2188, 1, '2110111', 1, '211011102', 0, 784, null, null),
      (1, 2188, 2, '5201', 1, '52010306', 784, 0, null, null),
      (1, 2189, 1, '2110111', 1, '211011103', 0, 9075.89, null, null),
      (1, 2189, 2, '5201', 1, '52010414', 9500, 0, null, null),
      (1, 2189, 3, '2110105', 1, '211010501', 0, 424.11, null, null),
      (1, 2190, 1, '2110111', 1, '211011101', 0, 2150, null, null),
      (1, 2190, 2, '5201', 1, '52010109', 2150, 0, null, null),
      (1, 2191, 1, '2110113', 1, '211011307', 0, 6358.29, null, null),
      (1, 2191, 2, '5201', 1, '52010826', 6358.29, 0, null, null),
      (1, 2192, 1, '1120105', 1, '112010509', 0, 6500, null, null),
      (1, 2192, 2, '5201', 1, '52010839', 6500, 0, null, null),
      (1, 2193, 1, '2110113', 1, '211011307', 0, 3558, null, null),
      (1, 2193, 2, '5201', 1, '52010839', 3558, 0, null, null),
      (1, 2194, 1, '2110111', 1, '211011107', 0, 1781, null, null),
      (1, 2194, 2, '5201', 1, '52010839', 1781, 0, null, null),
      (1, 2195, 1, '2110113', 1, '211011307', 0, 3864, null, null),
      (1, 2195, 2, '5201', 1, '52010839', 3864, 0, null, null),
      (1, 2196, 1, '2110113', 1, '211011307', 0, 5812, null, null),
      (1, 2196, 2, '5201', 1, '52010839', 5812, 0, null, null),
      (1, 2197, 1, '2110113', 1, '211011307', 0, 4800, null, null),
      (1, 2197, 2, '5201', 1, '52010812', 4800, 0, null, null),
      (1, 2198, 1, '2110113', 1, '211011307', 0, 5811.73, null, null),
      (1, 2198, 2, '5201', 1, '52010815', 5811.73, 0, null, null),
      (1, 2199, 1, '2110113', 1, '211011307', 0, 4147, null, null),
      (1, 2199, 2, '5201', 1, '52010839', 4147, 0, null, null),
      (1, 2200, 1, '2110113', 1, '211011307', 0, 27417.24, null, null),
      (1, 2200, 2, '5201', 1, '52010839', 27417.24, 0, null, null),
      (1, 2201, 1, '2110113', 1, '211011307', 0, 5800, null, null),
      (1, 2201, 2, '5201', 1, '52010812', 5800, 0, null, null),
      (1, 2202, 1, '2110113', 1, '211011307', 0, 5757.23, null, null),
      (1, 2202, 2, '5201', 1, '52010839', 5757.23, 0, null, null),
      (1, 2203, 1, '2110113', 1, '211011307', 0, 3171.15, null, null),
      (1, 2203, 2, '5201', 1, '52010815', 3171.15, 0, null, null),
      (1, 2204, 1, '2110113', 1, '211011307', 0, 5757.23, null, null),
      (1, 2204, 2, '5201', 1, '52010839', 5757.23, 0, null, null),
      (1, 2205, 1, '2110113', 1, '211011307', 0, 150092.76, null, null),
      (1, 2205, 2, '5201', 1, '52010839', 150092.76, 0, null, null),
      (1, 2206, 1, '2110113', 1, '211011307', 0, 77278.62, null, null),
      (1, 2206, 2, '5201', 1, '52010839', 77278.62, 0, null, null),
      (1, 2207, 1, '2110113', 1, '211011307', 0, 9792, null, null),
      (1, 2207, 2, '5201', 1, '52010815', 9792, 0, null, null),
      (1, 2208, 1, '2110113', 1, '211011307', 0, 754, null, null),
      (1, 2208, 2, '5201', 1, '52010839', 754, 0, null, null),
      (1, 2209, 1, '2110113', 1, '211011307', 0, 754, null, null),
      (1, 2209, 2, '5201', 1, '52010839', 754, 0, null, null),
      (1, 2210, 1, '2110111', 1, '211011103', 0, 7473.28, null, null),
      (1, 2210, 2, '2110105', 1, '211010501', 0, 349.22, null, null),
      (1, 2210, 3, '5201', 1, '52010140', 7822.5, 0, null, null),
      (1, 2211, 1, '2110111', 1, '211011103', 0, 4097.5, null, null),
      (1, 2211, 2, '5201', 1, '52010439', 4097.5, 0, null, null),
      (1, 2212, 1, '2110111', 1, '211011101', 0, 700, null, null),
      (1, 2212, 2, '5201', 1, '52010113', 700, 0, null, null),
      (1, 2214, 1, '2110111', 1, '211011102', 0, 960, null, null),
      (1, 2214, 2, '5201', 1, '52010342', 960, 0, null, null),
      (1, 2215, 1, '2110111', 1, '211011102', 0, 460, null, null),
      (1, 2215, 2, '5201', 1, '52010342', 460, 0, null, null),
      (1, 2216, 1, '2110111', 1, '211011102', 0, 275, null, null),
      (1, 2216, 2, '5201', 1, '52010342', 275, 0, null, null),
      (1, 2217, 1, '2110111', 1, '211011102', 0, 570, null, null),
      (1, 2217, 2, '5201', 1, '52010342', 570, 0, null, null),
      (1, 2218, 1, '2110111', 1, '211011102', 0, 1812, null, null),
      (1, 2218, 2, '5201', 1, '52010342', 1812, 0, null, null),
      (1, 2219, 1, '2110111', 1, '211011102', 0, 660, null, null),
      (1, 2219, 2, '5201', 1, '52010342', 660, 0, null, null),
      (1, 2220, 1, '2110111', 1, '211011102', 0, 598.5, null, null),
      (1, 2220, 2, '5201', 1, '52010342', 598.5, 0, null, null),
      (1, 2221, 1, '2110111', 1, '211011102', 0, 475, null, null),
      (1, 2221, 2, '5201', 1, '52010342', 475, 0, null, null),
      (1, 2222, 1, '2110111', 1, '211011102', 0, 325, null, null),
      (1, 2222, 2, '5201', 1, '52010342', 325, 0, null, null),
      (1, 2223, 1, '2110111', 1, '211011102', 0, 3055, null, null),
      (1, 2223, 2, '5201', 1, '52010342', 3055, 0, null, null),
      (1, 2224, 1, '2110111', 1, '211011102', 0, 6155, null, null),
      (1, 2224, 2, '5201', 1, '52010342', 6155, 0, null, null),
      (1, 2225, 1, '2110111', 1, '211011102', 0, 1300, null, null),
      (1, 2225, 2, '5201', 1, '52010342', 1300, 0, null, null),
      (1, 2226, 1, '2110111', 1, '211011102', 0, 270, null, null),
      (1, 2226, 2, '5201', 1, '52010342', 270, 0, null, null),
      (1, 2227, 1, '2110111', 1, '211011102', 0, 24, null, null),
      (1, 2227, 2, '5201', 1, '52010342', 24, 0, null, null),
      (1, 2228, 1, '2110111', 1, '211011102', 0, 265, null, null),
      (1, 2228, 2, '5201', 1, '52010342', 265, 0, null, null),
      (1, 2229, 1, '2110111', 1, '211011102', 0, 14618, null, null),
      (1, 2229, 2, '5201', 1, '52010342', 14618, 0, null, null),
      (1, 2230, 1, '2110111', 1, '211011102', 0, 1865, null, null),
      (1, 2230, 2, '5201', 1, '52010342', 1865, 0, null, null),
      (1, 2231, 1, '2110111', 1, '211011102', 0, 6555, null, null),
      (1, 2231, 2, '5201', 1, '52010342', 6555, 0, null, null),
      (1, 2232, 1, '2110111', 1, '211011102', 0, 1356, null, null),
      (1, 2232, 2, '5201', 1, '52010342', 1356, 0, null, null),
      (1, 2233, 1, '2110111', 1, '211011102', 0, 565, null, null),
      (1, 2233, 2, '5201', 1, '52010342', 565, 0, null, null),
      (1, 2234, 1, '2110111', 1, '211011102', 0, 1200, null, null),
      (1, 2234, 2, '5201', 1, '52010342', 1200, 0, null, null),
      (1, 2235, 1, '2110111', 1, '211011102', 0, 545, null, null),
      (1, 2235, 2, '5201', 1, '52010342', 545, 0, null, null),
      (1, 2236, 1, '2110111', 1, '211011102', 0, 1960, null, null),
      (1, 2236, 2, '5201', 1, '52010342', 1960, 0, null, null),
      (1, 2237, 1, '2110111', 1, '211011102', 0, 614, null, null),
      (1, 2237, 2, '5201', 1, '52010342', 614, 0, null, null),
      (1, 2238, 1, '2110111', 1, '211011102', 0, 819, null, null),
      (1, 2238, 2, '5201', 1, '52010342', 819, 0, null, null),
      (1, 2239, 1, '2110111', 1, '211011102', 0, 1601, null, null),
      (1, 2239, 2, '5201', 1, '52010342', 1601, 0, null, null),
      (1, 2240, 1, '2110111', 1, '211011102', 0, 200, null, null),
      (1, 2240, 2, '5201', 1, '52010342', 200, 0, null, null),
      (1, 2241, 1, '2110111', 1, '211011102', 0, 3094.75, null, null),
      (1, 2241, 2, '2110105', 1, '211010501', 0, 144.61, null, null),
      (1, 2241, 3, '5201', 1, '52010342', 3239.36, 0, null, null),
      (1, 2242, 1, '2110111', 1, '211011102', 0, 780, null, null),
      (1, 2242, 2, '5201', 1, '52010342', 780, 0, null, null),
      (1, 2243, 1, '2110111', 1, '211011102', 0, 1990, null, null),
      (1, 2243, 2, '5201', 1, '52010342', 1990, 0, null, null),
      (1, 2244, 1, '2110111', 1, '211011102', 0, 435, null, null),
      (1, 2244, 2, '5201', 1, '52010342', 435, 0, null, null),
      (1, 2245, 1, '2110111', 1, '211011102', 0, 1130, null, null),
      (1, 2245, 2, '5201', 1, '52010342', 1130, 0, null, null),
      (1, 2246, 1, '2110111', 1, '211011102', 0, 1653.35, null, null),
      (1, 2246, 2, '5201', 1, '52010342', 1653.35, 0, null, null),
      (1, 2247, 1, '2110111', 1, '211011102', 0, 1390, null, null),
      (1, 2247, 2, '5201', 1, '52010342', 1390, 0, null, null),
      (1, 2248, 1, '2110111', 1, '211011102', 0, 100, null, null),
      (1, 2248, 2, '5201', 1, '52010342', 100, 0, null, null),
      (1, 2249, 1, '2110111', 1, '211011102', 0, 600, null, null),
      (1, 2249, 2, '5201', 1, '52010342', 600, 0, null, null),
      (1, 2250, 1, '2110111', 1, '211011102', 0, 4212.5, null, null),
      (1, 2250, 2, '5201', 1, '52010342', 4212.5, 0, null, null),
      (1, 2251, 1, '2110111', 1, '211011102', 0, 2575, null, null),
      (1, 2251, 2, '5201', 1, '52010342', 2575, 0, null, null),
      (1, 2252, 1, '1120105', 1, '112010501', 0, 3190, null, null),
      (1, 2252, 2, '5201', 1, '52010112', 3190, 0, null, null),
      (1, 2253, 1, '2110111', 1, '211011103', 0, 2607.5, null, null),
      (1, 2253, 2, '5201', 1, '52010439', 2607.5, 0, null, null),
      (1, 2254, 1, '2110111', 1, '211011101', 0, 1888, null, null),
      (1, 2254, 2, '5201', 1, '52010127', 1888, 0, null, null),
      (1, 2255, 1, '2110111', 1, '211011102', 0, 750, null, null),
      (1, 2255, 2, '5201', 1, '52010327', 750, 0, null, null),
      (1, 2256, 1, '2110111', 1, '211011102', 0, 2000, null, null),
      (1, 2256, 2, '5201', 1, '52010327', 2000, 0, null, null),
      (1, 2257, 1, '2110111', 1, '211011104', 0, 100000, null, null),
      (1, 2257, 2, '5201', 1, '52010529', 100000, 0, null, null),
      (1, 2258, 1, '2110111', 1, '211011101', 0, 14218.85, null, null),
      (1, 2258, 2, '5201', 1, '52010116', 14218.85, 0, null, null),
      (1, 2259, 1, '2110111', 1, '211011101', 0, 1300, null, null),
      (1, 2259, 2, '5201', 1, '52010113', 1300, 0, null, null),
      (1, 2260, 1, '2110111', 1, '211011101', 0, 833.82, null, null),
      (1, 2260, 2, '5201', 1, '52010127', 833.82, 0, null, null),
      (1, 2261, 1, '2110111', 1, '211011101', 0, 518.06, null, null),
      (1, 2261, 2, '5201', 1, '52010127', 518.06, 0, null, null)),
  cc as (
    select distinct on (kc.localidad_id, z.codigo) kc.localidad_id, z.codigo, z.id
    from public.centros_costo z join public.catalogos_centros kc on kc.id = z.catalogo_id
    where kc.organizacion_id = v_org and z.codigo in (select distinct m.centro from m where m.centro is not null)
    order by kc.localidad_id, z.codigo, (kc.version = 1) desc, kc.activo desc),
  x as (
    insert into public.compra_lineas (compra_id, linea, cuenta_id, debe, haber, centro_id, cuenta_codigo_anterior, version_cuenta_anterior, centro_costo_anterior, debe_anterior, haber_anterior)
    select c.id, m.linea, k.id, m.debe, m.haber, cc.id, m.cuenta, m.version, m.centro, m.debe_ant, m.haber_ant
    from m
    join public.localidades l on l.organizacion_id = v_org and l.correlativo = m.loc
    join public.compras c on c.localidad_id = l.id and c.origen_anterior = 'VARIAS' and c.compra_anterior = m.compra
    left join cc on cc.localidad_id = l.id and cc.codigo = m.centro
    join lateral (select k.id from public.cuentas k join public.catalogos_cuentas g on g.id = k.catalogo_id
                  where g.localidad_id = l.id and k.codigo = m.cuenta and (g.version = m.version or m.version is null)
                  order by g.version desc limit 1) k on true
    on conflict (compra_id, linea) do update set cuenta_id = excluded.cuenta_id, debe = excluded.debe, haber = excluded.haber, centro_id = excluded.centro_id,
      cuenta_codigo_anterior = excluded.cuenta_codigo_anterior, version_cuenta_anterior = excluded.version_cuenta_anterior,
      centro_costo_anterior = excluded.centro_costo_anterior, debe_anterior = excluded.debe_anterior, haber_anterior = excluded.haber_anterior, reconstruida = false
    returning (xmax = 0) as nueva)
  select count(*) filter (where nueva), count(*) filter (where not nueva), (select count(*) from m) - count(*),
         (select string_agg(distinct format('7-0%s %s', m.loc, m.cuenta), ', ') from m join public.localidades l on l.organizacion_id = v_org and l.correlativo = m.loc
          where not exists (select 1 from public.cuentas k join public.catalogos_cuentas g on g.id = k.catalogo_id
                            where g.localidad_id = l.id and k.codigo = m.cuenta and (g.version = m.version or m.version is null)))
    into v_n, v_a, v_sin_compra, v_sin_cuenta from x;
  alter table public.compra_lineas enable trigger compra_lineas_validar;

  raise notice '%', format('Detalle contable de compras de la organización 7 (parte 2 de 2): %s líneas nuevas, %s actualizadas.%s%s%s',
    v_n, v_a,
    case when v_cen > 0 then format(' %s centros de costo creados.', v_cen) else '' end,
    case when v_sin_compra > 0 then format(' %s líneas omitidas (su compra no existe o su cuenta no está en el catálogo).', v_sin_compra) else '' end,
    case when v_sin_cuenta is not null then ' Cuentas que no existen en el catálogo (líneas omitidas): ' || v_sin_cuenta || '.' else '' end);
end;
$detcon$;

notify pgrst, 'reload schema';
