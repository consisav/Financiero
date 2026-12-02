-- Lote del 18-11 al 01-12-2026 («Datos Tecnoasla - AAPOS del 18-11-2026 al 01-12-2026»): mismo proceso del script 231, solo con los registros de este lote.
-- Script 365 · parte 1 de 2 · Organización 4 (TECNOALSA): detalle contable de las compras (ACT_DETCON_COMPRAS.xlsx), 113 líneas.
-- Se ejecuta después del script 363 (compras) y de la parte 0 del 231. Se puede ejecutar de nuevo: la segunda vez solo actualiza.
set lock_timeout = '20s';
-- Estadísticas al día: sin esto Postgres cree que la tabla de compras está casi vacía y la búsqueda de cada parte se vuelve muy lenta.
analyze public.compras;
analyze public.compra_lineas;

do $detcon$
declare
  v_org bigint; v_loc bigint; v_kc bigint; v_may bigint; r record; v_n int := 0; v_a int := 0; v_cen int := 0; v_sin_compra int; v_sin_cuenta text;
begin
  select id into v_org from public.organizaciones where codigo::text = '4';
  if v_org is null then raise exception 'No existe la organización 4.'; end if;

  -- b) Las líneas. Las validaciones de la pantalla (compra anulada o con partida) se suspenden durante la carga.
  alter table public.compra_lineas disable trigger compra_lineas_validar;
  with m (loc, compra, linea, cuenta, version, centro, debe, haber, debe_ant, haber_ant) as (values
      (1::integer, 2017::integer, 1::integer, '6254'::text, 1::integer, null::text, 6398.94::numeric, 0::numeric, null::numeric, null::numeric),
      (1, 2017, 2, '21110102', 1, null, 0, 6398.94, null, null),
      (1, 2018, 1, '6239', 1, null, 477.03, 0, null, null),
      (1, 2018, 2, '21110102', 1, null, 0, 477.03, null, null),
      (1, 2019, 1, '6221', 1, null, 1425, 0, null, null),
      (1, 2019, 2, '21110102', 1, null, 0, 1425, null, null),
      (1, 2020, 1, '6249', 1, null, 4555.14, 0, null, null),
      (1, 2020, 2, '11301', 1, null, 546.62, 0, null, null),
      (1, 2020, 3, '11604', 1, null, 0, 5101.76, null, null),
      (1, 2021, 1, '6318', 1, null, 89.29, 0, null, null),
      (1, 2021, 2, '11301', 1, null, 10.71, 0, null, null),
      (1, 2021, 3, '21110101', 1, null, 0, 100, null, null),
      (1, 2022, 1, '6248', 1, null, 2100, 0, null, null),
      (1, 2022, 2, '21110102', 1, null, 0, 2100, null, null),
      (1, 2023, 1, '6228', 1, null, 1389.47, 0, null, null),
      (1, 2023, 2, '11301', 1, null, 166.74, 0, null, null),
      (1, 2023, 3, '21110102', 1, null, 0, 1320, null, null),
      (1, 2023, 4, '2111050103', 1, null, 0, 166.74, null, null),
      (1, 2023, 5, '2111050203', 1, null, 0, 69.47, null, null),
      (1, 2024, 1, '6218', 1, null, 1187.5, 0, null, null),
      (1, 2024, 2, '11301', 1, null, 142.5, 0, null, null),
      (1, 2024, 3, '21110102', 1, null, 0, 1330, null, null),
      (1, 2025, 1, '6218', 1, null, 1473.21, 0, null, null),
      (1, 2025, 2, '11301', 1, null, 176.79, 0, null, null),
      (1, 2025, 3, '21110102', 1, null, 0, 1650, null, null),
      (1, 2026, 1, '1151', 1, null, 259.71, 0, null, null),
      (1, 2026, 2, '11301', 1, null, 31.16, 0, null, null),
      (1, 2026, 3, '21110102', 1, null, 0, 1416.51, null, null),
      (1, 2026, 4, '1151', 1, null, 1125.64, 0, null, null),
      (1, 2027, 1, '51201', 1, null, 1385.71, 0, null, null),
      (1, 2027, 2, '11301', 1, null, 166.29, 0, null, null),
      (1, 2027, 3, '21110101', 1, null, 0, 1552, null, null),
      (1, 2028, 1, '6221', 1, null, 277, 0, null, null),
      (1, 2028, 2, '11301', 1, null, 33.24, 0, null, null),
      (1, 2028, 3, '21110102', 1, null, 0, 310.24, null, null),
      (1, 2029, 1, '6221', 1, null, 1071.43, 0, null, null),
      (1, 2029, 2, '11301', 1, null, 128.57, 0, null, null),
      (1, 2029, 3, '21110102', 1, null, 0, 1200, null, null),
      (1, 2030, 1, '6219', 1, null, 421.79, 0, null, null),
      (1, 2030, 2, '11301', 1, null, 50.61, 0, null, null),
      (1, 2030, 3, '21110101', 1, null, 0, 472.4, null, null),
      (1, 2031, 1, '51201', 1, null, 294.64, 0, null, null),
      (1, 2031, 2, '11301', 1, null, 35.36, 0, null, null),
      (1, 2031, 3, '21110101', 1, null, 0, 330, null, null),
      (1, 2032, 1, '1151', 1, null, 2408.49, 0, null, null),
      (1, 2032, 2, '11301', 1, null, 289.02, 0, null, null),
      (1, 2032, 3, '21110102', 1, null, 0, 2697.51, null, null),
      (1, 2033, 1, '6127', 1, null, 535.71, 0, null, null),
      (1, 2033, 2, '11301', 1, null, 64.29, 0, null, null),
      (1, 2033, 3, '21110102', 1, null, 0, 600, null, null),
      (1, 2034, 1, '51201', 1, null, 620.82, 0, null, null),
      (1, 2034, 2, '11301', 1, null, 74.5, 0, null, null),
      (1, 2034, 3, '21110101', 1, null, 0, 695.32, null, null),
      (1, 2035, 1, '1151', 1, null, 259.73, 0, null, null),
      (1, 2035, 2, '11301', 1, null, 31.17, 0, null, null),
      (1, 2035, 3, '21110102', 1, null, 0, 1942.37, null, null),
      (1, 2035, 4, '1151', 1, null, 1651.47, 0, null, null),
      (1, 2036, 1, '1151', 1, null, 259.76, 0, null, null),
      (1, 2036, 2, '11301', 1, null, 31.17, 0, null, null),
      (1, 2036, 3, '21110102', 1, null, 0, 349.04, null, null),
      (1, 2036, 4, '1151', 1, null, 58.11, 0, null, null),
      (1, 2037, 1, '51201', 1, null, 174.11, 0, null, null),
      (1, 2037, 2, '11301', 1, null, 20.89, 0, null, null),
      (1, 2037, 3, '21110101', 1, null, 0, 195, null, null),
      (1, 2038, 1, '1141', 1, null, 5401.14, 0, null, null),
      (1, 2038, 2, '1151', 1, null, 0, 112, null, null),
      (1, 2038, 3, '11230342', 1, null, 0, 5289.14, null, null),
      (1, 2039, 1, '1141', 1, null, 14189.32, 0, null, null),
      (1, 2039, 2, '1151', 1, null, 0, 1041.38, null, null),
      (1, 2039, 3, '11230310', 1, null, 0, 13147.94, null, null),
      (1, 2040, 1, '1141', 1, null, 4652.67, 0, null, null),
      (1, 2040, 2, '1151', 1, null, 0, 259.76, null, null),
      (1, 2040, 3, '11230312', 1, null, 0, 4392.91, null, null),
      (1, 2041, 1, '1141', 1, null, 3477.19, 0, null, null),
      (1, 2041, 2, '1151', 1, null, 0, 744.9, null, null),
      (1, 2041, 3, '11230355', 1, null, 0, 2732.29, null, null),
      (1, 2042, 1, '1210501', 1, null, 828973.21, 0, null, null),
      (1, 2042, 2, '11301', 1, null, 99476.79, 0, null, null),
      (1, 2042, 3, '21110101', 1, null, 0, 928450, null, null),
      (1, 2043, 1, '6255', 1, null, 44.64, 0, null, null),
      (1, 2043, 2, '11301', 1, null, 5.36, 0, null, null),
      (1, 2043, 3, '21110102', 1, null, 0, 50, null, null),
      (1, 2044, 1, '6221', 1, null, 603.61, 0, null, null),
      (1, 2044, 2, '11301', 1, null, 72.43, 0, null, null),
      (1, 2044, 3, '21110102', 1, null, 0, 676.04, null, null),
      (1, 2045, 1, '6221', 1, null, 5500, 0, null, null),
      (1, 2045, 2, '21110102', 1, null, 0, 5500, null, null),
      (1, 2046, 1, '1151', 1, null, 253.03, 0, null, null),
      (1, 2046, 2, '11301', 1, null, 30.36, 0, null, null),
      (1, 2046, 3, '21110102', 1, null, 0, 283.39, null, null),
      (1, 2047, 1, '51201', 1, null, 4241.07, 0, null, null),
      (1, 2047, 2, '11301', 1, null, 508.93, 0, null, null),
      (1, 2047, 3, '21110101', 1, null, 0, 4750, null, null),
      (1, 2048, 1, '1151', 1, null, 580.36, 0, null, null),
      (1, 2048, 2, '11301', 1, null, 69.64, 0, null, null),
      (1, 2048, 3, '21110102', 1, null, 0, 650, null, null),
      (1, 2049, 1, '51201', 1, null, 1751.89, 0, null, null),
      (1, 2049, 2, '11301', 1, null, 210.23, 0, null, null),
      (1, 2049, 3, '21110101', 1, null, 0, 1962.12, null, null),
      (1, 2050, 1, '6218', 1, null, 258.93, 0, null, null),
      (1, 2050, 2, '11301', 1, null, 31.07, 0, null, null),
      (1, 2050, 3, '21110102', 1, null, 0, 290, null, null),
      (1, 2051, 1, '6218', 1, null, 156.25, 0, null, null),
      (1, 2051, 2, '11301', 1, null, 18.75, 0, null, null),
      (1, 2051, 3, '21110102', 1, null, 0, 175, null, null),
      (1, 2052, 1, '6218', 1, null, 156.25, 0, null, null),
      (1, 2052, 2, '11301', 1, null, 18.75, 0, null, null),
      (1, 2052, 3, '21110102', 1, null, 0, 175, null, null),
      (1, 2053, 1, '6217', 1, null, 128.57, 0, null, null),
      (1, 2053, 2, '11301', 1, null, 15.43, 0, null, null),
      (1, 2053, 3, '21110101', 1, null, 0, 144, null, null),
      (1, 2054, 1, '6221', 1, null, 5625, 0, null, null),
      (1, 2054, 2, '21110101', 1, null, 0, 5625, null, null)),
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
         (select string_agg(distinct format('4-0%s %s', m.loc, m.cuenta), ', ') from m join public.localidades l on l.organizacion_id = v_org and l.correlativo = m.loc
          where not exists (select 1 from public.cuentas k join public.catalogos_cuentas g on g.id = k.catalogo_id
                            where g.localidad_id = l.id and k.codigo = m.cuenta and (g.version = m.version or m.version is null)))
    into v_n, v_a, v_sin_compra, v_sin_cuenta from x;
  alter table public.compra_lineas enable trigger compra_lineas_validar;

  raise notice '%', format('Detalle contable de compras de la organización 4 (parte 1 de 2): %s líneas nuevas, %s actualizadas.%s%s%s',
    v_n, v_a,
    case when v_cen > 0 then format(' %s centros de costo creados.', v_cen) else '' end,
    case when v_sin_compra > 0 then format(' %s líneas omitidas (su compra no existe o su cuenta no está en el catálogo).', v_sin_compra) else '' end,
    case when v_sin_cuenta is not null then ' Cuentas que no existen en el catálogo (líneas omitidas): ' || v_sin_cuenta || '.' else '' end);
end;
$detcon$;
