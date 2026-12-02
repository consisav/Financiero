-- Lote del 18-11 al 01-12-2026 («Datos Tecnoasla - AAPOS del 18-11-2026 al 01-12-2026»): mismo proceso del script 231, solo con los registros de este lote.
-- Script 365 · parte 2 de 2 · Organización 7 (AAPOS): detalle contable de las compras (ACT_DETCON_COMPRAS.xlsx), 125 líneas.
-- Se ejecuta después del script 363 (compras) y de la parte 0 del 231. Se puede ejecutar de nuevo: la segunda vez solo actualiza.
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
  for r in select * from (values (1, '211011101'), (1, '52010113'), (1, '112010501'), (1, '52010112'), (1, '52010109'), (1, '211010501'), (1, '52010127'), (1, '211011102'), (1, '52010227'), (1, '52010342'), (1, '211011106'), (1, '52011201'), (1, '211011104'), (1, '52010536'), (1, '52010123'), (1, '211011103'), (1, '52010439'), (1, '52010140'), (1, '52010345'), (1, '52010736'), (1, '52010126'), (1, '52010107'), (1, '52010327')) as x(loc, codigo) loop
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
      (1::integer, 2109::integer, 1::integer, '2110111'::text, 1::integer, '211011101'::text, 0::numeric, 1300::numeric, null::numeric, null::numeric),
      (1, 2109, 2, '5201', 1, '52010113', 1300, 0, null, null),
      (1, 2110, 1, '1120105', 1, '112010501', 0, 3025.5, null, null),
      (1, 2110, 2, '5201', 1, '52010112', 3025.5, 0, null, null),
      (1, 2111, 1, '2110111', 1, '211011101', 0, 2178, null, null),
      (1, 2111, 2, '5201', 1, '52010112', 2178, 0, null, null),
      (1, 2112, 1, '2110111', 1, '211011101', 0, 2150, null, null),
      (1, 2112, 2, '5201', 1, '52010109', 2150, 0, null, null),
      (1, 2113, 1, '1120105', 1, '112010501', 0, 32756.25, null, null),
      (1, 2113, 2, '5201', 1, '52010112', 34300, 0, null, null),
      (1, 2113, 3, '2110105', 1, '211010501', 0, 1543.75, null, null),
      (1, 2114, 1, '2110111', 1, '211011101', 0, 1888, null, null),
      (1, 2114, 2, '5201', 1, '52010127', 1888, 0, null, null),
      (1, 2115, 1, '2110111', 1, '211011101', 0, 91.2, null, null),
      (1, 2115, 2, '5201', 1, '52010127', 91.2, 0, null, null),
      (1, 2116, 1, '2110111', 1, '211011102', 0, 1500, null, null),
      (1, 2116, 2, '5201', 1, '52010227', 1500, 0, null, null),
      (1, 2117, 1, '2110111', 1, '211011102', 0, 1440, null, null),
      (1, 2117, 2, '5201', 1, '52010227', 1440, 0, null, null),
      (1, 2118, 1, '2110111', 1, '211011102', 0, 670, null, null),
      (1, 2118, 2, '5201', 1, '52010227', 670, 0, null, null),
      (1, 2119, 1, '2110111', 1, '211011102', 0, 615, null, null),
      (1, 2119, 2, '5201', 1, '52010227', 615, 0, null, null),
      (1, 2120, 1, '2110111', 1, '211011102', 0, 210, null, null),
      (1, 2120, 2, '5201', 1, '52010227', 210, 0, null, null),
      (1, 2121, 1, '2110111', 1, '211011102', 0, 600, null, null),
      (1, 2121, 2, '5201', 1, '52010342', 600, 0, null, null),
      (1, 2122, 1, '2110111', 1, '211011102', 0, 403, null, null),
      (1, 2122, 2, '5201', 1, '52010342', 403, 0, null, null),
      (1, 2123, 1, '2110111', 1, '211011106', 0, 10609, null, null),
      (1, 2123, 2, '5201', 1, '52011201', 10609, 0, null, null),
      (1, 2124, 1, '2110111', 1, '211011102', 0, 2025, null, null),
      (1, 2124, 2, '5201', 1, '52010227', 2025, 0, null, null),
      (1, 2125, 1, '2110111', 1, '211011104', 0, 3683.33, null, null),
      (1, 2125, 2, '5201', 1, '52010536', 3683.33, 0, null, null),
      (1, 2126, 1, '2110111', 1, '211011101', 0, 2000, null, null),
      (1, 2126, 2, '5201', 1, '52010123', 2000, 0, null, null),
      (1, 2127, 1, '2110111', 1, '211011103', 0, 2730, null, null),
      (1, 2127, 2, '5201', 1, '52010439', 2730, 0, null, null),
      (1, 2128, 1, '2110111', 1, '211011103', 0, 1365, null, null),
      (1, 2128, 2, '5201', 1, '52010439', 1365, 0, null, null),
      (1, 2129, 1, '2110111', 1, '211011103', 0, 16575, null, null),
      (1, 2129, 2, '5201', 1, '52010439', 16575, 0, null, null),
      (1, 2130, 1, '2110111', 1, '211011103', 0, 8970, null, null),
      (1, 2130, 2, '5201', 1, '52010439', 8970, 0, null, null),
      (1, 2131, 1, '2110111', 1, '211011103', 0, 3705, null, null),
      (1, 2131, 2, '5201', 1, '52010439', 3705, 0, null, null),
      (1, 2132, 1, '2110111', 1, '211011103', 0, 3688.63, null, null),
      (1, 2132, 2, '5201', 1, '52010140', 3861, 0, null, null),
      (1, 2132, 3, '2110105', 1, '211010501', 0, 172.37, null, null),
      (1, 2133, 1, '2110111', 1, '211011103', 0, 3315, null, null),
      (1, 2133, 2, '5201', 1, '52010439', 3315, 0, null, null),
      (1, 2134, 1, '2110111', 1, '211011102', 0, 8000, null, null),
      (1, 2134, 2, '5201', 1, '52010345', 8000, 0, null, null),
      (1, 2135, 1, '2110111', 1, '211011101', 0, 13000, null, null),
      (1, 2135, 2, '5201', 1, '52010140', 13000, 0, null, null),
      (1, 2136, 1, '1120105', 1, '112010501', 0, 8000, null, null),
      (1, 2136, 2, '5201', 1, '52010140', 8000, 0, null, null),
      (1, 2137, 1, '1120105', 1, '112010501', 0, 8000, null, null),
      (1, 2137, 2, '5201', 1, '52010140', 8000, 0, null, null),
      (1, 2138, 1, '2110111', 1, '211011101', 0, 6500, null, null),
      (1, 2138, 2, '5201', 1, '52010140', 6500, 0, null, null),
      (1, 2139, 1, '2110111', 1, '211011101', 0, 12500, null, null),
      (1, 2139, 2, '5201', 1, '52010140', 12500, 0, null, null),
      (1, 2140, 1, '1120105', 1, '112010501', 0, 7000, null, null),
      (1, 2140, 2, '5201', 1, '52010140', 7000, 0, null, null),
      (1, 2141, 1, '2110111', 1, '211011106', 0, 10000, null, null),
      (1, 2141, 2, '5201', 1, '52010736', 10000, 0, null, null),
      (1, 2142, 1, '2110111', 1, '211011101', 0, 7500, null, null),
      (1, 2142, 2, '5201', 1, '52010140', 7500, 0, null, null),
      (1, 2143, 1, '2110111', 1, '211011101', 0, 18000, null, null),
      (1, 2143, 2, '5201', 1, '52010140', 18000, 0, null, null),
      (1, 2144, 1, '2110111', 1, '211011101', 0, 8000, null, null),
      (1, 2144, 2, '5201', 1, '52010140', 8000, 0, null, null),
      (1, 2145, 1, '2110111', 1, '211011101', 0, 15000, null, null),
      (1, 2145, 2, '5201', 1, '52010140', 15000, 0, null, null),
      (1, 2146, 1, '2110111', 1, '211011101', 0, 5500, null, null),
      (1, 2146, 2, '5201', 1, '52010140', 5500, 0, null, null),
      (1, 2147, 1, '2110111', 1, '211011102', 0, 9633.12, null, null),
      (1, 2147, 2, '5201', 1, '52010345', 9633.12, 0, null, null),
      (1, 2148, 1, '2110111', 1, '211011101', 0, 7000, null, null),
      (1, 2148, 2, '5201', 1, '52010140', 7000, 0, null, null),
      (1, 2149, 1, '2110111', 1, '211011101', 0, 4500, null, null),
      (1, 2149, 2, '5201', 1, '52010140', 4500, 0, null, null),
      (1, 2150, 1, '2110111', 1, '211011101', 0, 10000, null, null),
      (1, 2150, 2, '5201', 1, '52010140', 10000, 0, null, null),
      (1, 2151, 1, '2110111', 1, '211011101', 0, 34350, null, null),
      (1, 2151, 2, '5201', 1, '52010140', 36000, 0, null, null),
      (1, 2151, 3, '2110105', 1, '211010501', 0, 1650, null, null),
      (1, 2152, 1, '2110111', 1, '211011102', 0, 600, null, null),
      (1, 2152, 2, '5201', 1, '52010342', 600, 0, null, null),
      (1, 2153, 1, '2110111', 1, '211011101', 0, 24143.75, null, null),
      (1, 2153, 2, '5201', 1, '52010126', 24143.75, 0, null, null),
      (1, 2154, 1, '2110111', 1, '211011101', 0, 1732.5, null, null),
      (1, 2154, 2, '5201', 1, '52010126', 1732.5, 0, null, null),
      (1, 2155, 1, '2110111', 1, '211011101', 0, 2632.5, null, null),
      (1, 2155, 2, '5201', 1, '52010126', 2632.5, 0, null, null),
      (1, 2156, 1, '2110111', 1, '211011101', 0, 7656, null, null),
      (1, 2156, 2, '5201', 1, '52010126', 7656, 0, null, null),
      (1, 2157, 1, '2110111', 1, '211011101', 0, 10000, null, null),
      (1, 2157, 2, '5201', 1, '52010140', 10000, 0, null, null),
      (1, 2158, 1, '2110111', 1, '211011101', 0, 29568, null, null),
      (1, 2158, 2, '5201', 1, '52010140', 29568, 0, null, null),
      (1, 2159, 1, '2110111', 1, '211011101', 0, 18000, null, null),
      (1, 2159, 2, '5201', 1, '52010140', 18000, 0, null, null),
      (1, 2160, 1, '2110111', 1, null, 0, 242327, null, null),
      (1, 2160, 2, '5201', 1, '52010126', 242327, 0, null, null),
      (1, 2160, 3, '5201', 1, '52010107', 14545.44, 0, null, null),
      (1, 2160, 4, '2110105', 1, '211010501', 0, 14545.44, null, null),
      (1, 2161, 1, '2110111', 1, '211011101', 0, 1312, null, null),
      (1, 2161, 2, '5201', 1, '52010127', 1312, 0, null, null),
      (1, 2162, 1, '2110111', 1, '211011101', 0, 18000, null, null),
      (1, 2162, 2, '5201', 1, '52010140', 18000, 0, null, null),
      (1, 2163, 1, '1120105', 1, '112010501', 0, 18000, null, null),
      (1, 2163, 2, '5201', 1, '52010140', 18000, 0, null, null),
      (1, 2164, 1, '2110111', 1, '211011101', 0, 2104, null, null),
      (1, 2164, 2, '5201', 1, '52010127', 2104, 0, null, null),
      (1, 2165, 1, '2110111', 1, '211011102', 0, 438.06, null, null),
      (1, 2165, 2, '5201', 1, '52010327', 438.06, 0, null, null),
      (1, 2166, 1, '2110111', 1, '211011102', 0, 2750, null, null),
      (1, 2166, 2, '5201', 1, '52010327', 2750, 0, null, null),
      (1, 2167, 1, '2110111', 1, '211011106', 0, 14389, null, null),
      (1, 2167, 2, '5201', 1, '52011201', 14389, 0, null, null),
      (1, 2168, 1, '2110111', 1, null, 0, 9840.18, null, null),
      (1, 2168, 2, '5201', 1, '52010140', 9840.18, 0, null, null)),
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
