-- Lote del 15 al 18-12-2026 («Datos Tecnoalsa - AAPOS del 15-12-2026 al 18-12-2026»): mismo proceso del script 231, solo con los registros de este lote.
-- Script 499 · parte 2 de 2 · Organización 7 (AAPOS): detalle contable de las compras (ACT_DETCON_COMPRAS.xlsx), 86 líneas.
-- Se ejecuta después del script 497 (compras) y de la parte 0 del 231. Se puede ejecutar de nuevo: la segunda vez solo actualiza.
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
  for r in select * from (values (1, '211011103'), (1, '52010439'), (1, '211011101'), (1, '52010140'), (1, '211011102'), (1, '52010345'), (1, '211011106'), (1, '52010736'), (1, '112010501'), (1, '52010115'), (1, '52010108'), (1, '52010327'), (1, '211010501'), (1, '211011104'), (1, '52010526'), (1, '52010123'), (1, '52010126'), (1, '52010127'), (1, '52010113'), (1, '52010342')) as x(loc, codigo) loop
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
      (1::integer, 2262::integer, 1::integer, '2110111'::text, 1::integer, '211011103'::text, 0::numeric, 10802.5::numeric, null::numeric, null::numeric),
      (1, 2262, 2, '5201', 1, '52010439', 10802.5, 0, null, null),
      (1, 2263, 1, '2110111', 1, '211011103', 0, 1676.25, null, null),
      (1, 2263, 2, '5201', 1, '52010439', 1676.25, 0, null, null),
      (1, 2264, 1, '2110111', 1, '211011103', 0, 1755, null, null),
      (1, 2264, 2, '5201', 1, '52010439', 1755, 0, null, null),
      (1, 2265, 1, '2110111', 1, '211011101', 0, 8000, null, null),
      (1, 2265, 2, '5201', 1, '52010140', 8000, 0, null, null),
      (1, 2266, 1, '2110111', 1, '211011101', 0, 7500, null, null),
      (1, 2266, 2, '5201', 1, '52010140', 7500, 0, null, null),
      (1, 2267, 1, '2110111', 1, '211011102', 0, 8000, null, null),
      (1, 2267, 2, '5201', 1, '52010345', 8000, 0, null, null),
      (1, 2268, 1, '2110111', 1, '211011101', 0, 6500, null, null),
      (1, 2268, 2, '5201', 1, '52010140', 6500, 0, null, null),
      (1, 2269, 1, '2110111', 1, '211011106', 0, 10000, null, null),
      (1, 2269, 2, '5201', 1, '52010736', 10000, 0, null, null),
      (1, 2270, 1, '2110111', 1, '211011101', 0, 18000, null, null),
      (1, 2270, 2, '5201', 1, '52010140', 18000, 0, null, null),
      (1, 2271, 1, '2110111', 1, '211011102', 0, 13668.48, null, null),
      (1, 2271, 2, '5201', 1, '52010345', 13668.48, 0, null, null),
      (1, 2272, 1, '2110111', 1, '211011101', 0, 12500, null, null),
      (1, 2272, 2, '5201', 1, '52010140', 12500, 0, null, null),
      (1, 2273, 1, '1120105', 1, '112010501', 0, 7000, null, null),
      (1, 2273, 2, '5201', 1, '52010140', 7000, 0, null, null),
      (1, 2274, 1, '2110111', 1, '211011101', 0, 2700, null, null),
      (1, 2274, 2, '5201', 1, '52010140', 2700, 0, null, null),
      (1, 2275, 1, '2110111', 1, '211011101', 0, 15000, null, null),
      (1, 2275, 2, '5201', 1, '52010140', 15000, 0, null, null),
      (1, 2276, 1, '2110111', 1, '211011101', 0, 13000, null, null),
      (1, 2276, 2, '5201', 1, '52010140', 13000, 0, null, null),
      (1, 2277, 1, '1120105', 1, '112010501', 0, 8000, null, null),
      (1, 2277, 2, '5201', 1, '52010140', 8000, 0, null, null),
      (1, 2278, 1, '1120105', 1, '112010501', 0, 8000, null, null),
      (1, 2278, 2, '5201', 1, '52010140', 8000, 0, null, null),
      (1, 2279, 1, '2110111', 1, '211011101', 0, 7000, null, null),
      (1, 2279, 2, '5201', 1, '52010140', 7000, 0, null, null),
      (1, 2280, 1, '2110111', 1, '211011101', 0, 5500, null, null),
      (1, 2280, 2, '5201', 1, '52010140', 5500, 0, null, null),
      (1, 2281, 1, '2110111', 1, '211011101', 0, 10000, null, null),
      (1, 2281, 2, '5201', 1, '52010140', 10000, 0, null, null),
      (1, 2282, 1, '2110111', 1, '211011101', 0, 1092, null, null),
      (1, 2282, 2, '5201', 1, '52010115', 1092, 0, null, null),
      (1, 2283, 1, '2110111', 1, '211011101', 0, 615, null, null),
      (1, 2283, 2, '5201', 1, '52010108', 615, 0, null, null),
      (1, 2284, 1, '2110111', 1, '211011102', 0, 3112.19, null, null),
      (1, 2284, 2, '5201', 1, '52010327', 3112.19, 0, null, null),
      (1, 2285, 1, '2110111', 1, '211011102', 0, 24330.08, null, null),
      (1, 2285, 2, '2110105', 1, '211010501', 0, 1136.92, null, null),
      (1, 2285, 3, '5201', 1, '52010327', 25467, 0, null, null),
      (1, 2286, 1, '2110111', 1, '211011102', 0, 9553.57, null, null),
      (1, 2286, 2, '2110105', 1, '211010501', 0, 446.43, null, null),
      (1, 2286, 3, '5201', 1, '52010327', 10000, 0, null, null),
      (1, 2287, 1, '2110111', 1, '211011104', 0, 221749.4, null, null),
      (1, 2287, 2, '5201', 1, '52010526', 221749.4, 0, null, null),
      (1, 2288, 1, '2110111', 1, '211011101', 0, 2000, null, null),
      (1, 2288, 2, '5201', 1, '52010123', 2000, 0, null, null),
      (1, 2289, 1, '1120105', 1, '112010501', 0, 18000, null, null),
      (1, 2289, 2, '5201', 1, '52010140', 18000, 0, null, null),
      (1, 2290, 1, '2110111', 1, '211011101', 0, 40320, null, null),
      (1, 2290, 2, '5201', 1, '52010140', 40320, 0, null, null),
      (1, 2291, 1, '2110111', 1, '211011101', 0, 10000, null, null),
      (1, 2291, 2, '5201', 1, '52010140', 10000, 0, null, null),
      (1, 2292, 1, '2110111', 1, '211011102', 0, 7150, null, null),
      (1, 2292, 2, '5201', 1, '52010327', 7150, 0, null, null),
      (1, 2293, 1, '2110111', 1, '211011101', 0, 5332.5, null, null),
      (1, 2293, 2, '5201', 1, '52010126', 5332.5, 0, null, null),
      (1, 2294, 1, '2110111', 1, '211011101', 0, 1247, null, null),
      (1, 2294, 2, '5201', 1, '52010127', 1247, 0, null, null),
      (1, 2295, 1, '2110111', 1, '211011101', 0, 603, null, null),
      (1, 2295, 2, '5201', 1, '52010127', 603, 0, null, null),
      (1, 2296, 1, '2110111', 1, '211011101', 0, 671, null, null),
      (1, 2296, 2, '5201', 1, '52010127', 671, 0, null, null),
      (1, 2297, 1, '2110111', 1, '211011101', 0, 936, null, null),
      (1, 2297, 2, '5201', 1, '52010113', 936, 0, null, null),
      (1, 2298, 1, '2110111', 1, '211011101', 0, 725, null, null),
      (1, 2298, 2, '5201', 1, '52010108', 725, 0, null, null),
      (1, 2299, 1, '2110111', 1, '211011101', 0, 500, null, null),
      (1, 2299, 2, '5201', 1, '52010113', 500, 0, null, null),
      (1, 2300, 1, '2110111', 1, '211011102', 0, 686, null, null),
      (1, 2300, 2, '5201', 1, '52010342', 686, 0, null, null),
      (1, 2301, 1, '2110111', 1, '211011101', 0, 18000, null, null),
      (1, 2301, 2, '5201', 1, '52010140', 18000, 0, null, null),
      (1, 2302, 1, '2110111', 1, '211011104', 0, 9816.67, null, null),
      (1, 2302, 2, '5201', 1, '52010140', 9816.67, 0, null, null),
      (1, 2303, 1, '2110111', 1, '211011102', 0, 550, null, null),
      (1, 2303, 2, '5201', 1, '52010327', 550, 0, null, null)),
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
