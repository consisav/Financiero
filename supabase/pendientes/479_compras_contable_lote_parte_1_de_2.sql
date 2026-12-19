-- Lote del 02 al 14-12-2026 («Datos Tecnoasla - AAPOS del 02-12-2026 al 14-12-2026»): mismo proceso del script 231, solo con los registros de este lote.
-- Script 479 · parte 1 de 2 · Organización 4 (TECNOALSA): detalle contable de las compras (ACT_DETCON_COMPRAS.xlsx), 92 líneas.
-- Se ejecuta después del script 477 (compras) y de la parte 0 del 231. Se puede ejecutar de nuevo: la segunda vez solo actualiza.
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
      (1::integer, 2055::integer, 1::integer, '1141'::text, 1::integer, null::text, 15291.65::numeric, 0::numeric, null::numeric, null::numeric),
      (1, 2055, 2, '1151', 1, null, 0, 1170.78, null, null),
      (1, 2055, 3, '2111090149', 1, null, 0, 14120.87, null, null),
      (1, 2056, 1, '513', 1, null, 4379.71, 0, null, null),
      (1, 2056, 2, '11301', 1, null, 525.57, 0, null, null),
      (1, 2056, 3, '21110102', 1, null, 0, 4905.28, null, null),
      (1, 2057, 1, '1151', 1, null, 253.93, 0, null, null),
      (1, 2057, 2, '11301', 1, null, 30.47, 0, null, null),
      (1, 2057, 3, '21110102', 1, null, 0, 284.4, null, null),
      (1, 2058, 1, '1151', 1, null, 336.5, 0, null, null),
      (1, 2058, 2, '11301', 1, null, 40.38, 0, null, null),
      (1, 2058, 3, '21110102', 1, null, 0, 376.88, null, null),
      (1, 2059, 1, '51201', 1, null, 839.02, 0, null, null),
      (1, 2059, 2, '11301', 1, null, 100.68, 0, null, null),
      (1, 2059, 3, '21110101', 1, null, 0, 939.7, null, null),
      (1, 2060, 1, '51201', 1, null, 1221.43, 0, null, null),
      (1, 2060, 2, '11301', 1, null, 146.57, 0, null, null),
      (1, 2060, 3, '21110101', 1, null, 0, 1368, null, null),
      (1, 2061, 1, '1151', 1, null, 336.72, 0, null, null),
      (1, 2061, 2, '11301', 1, null, 40.41, 0, null, null),
      (1, 2061, 3, '21110102', 1, null, 0, 377.13, null, null),
      (1, 2062, 1, '6221', 1, null, 1562.5, 0, null, null),
      (1, 2062, 2, '11301', 1, null, 187.5, 0, null, null),
      (1, 2062, 3, '21110102', 1, null, 0, 1750, null, null),
      (1, 2063, 1, '1151', 1, null, 336.45, 0, null, null),
      (1, 2063, 2, '11301', 1, null, 40.37, 0, null, null),
      (1, 2063, 3, '21110102', 1, null, 0, 376.82, null, null),
      (1, 2064, 1, '6228', 1, null, 1578.95, 0, null, null),
      (1, 2064, 2, '11301', 1, null, 189.47, 0, null, null),
      (1, 2064, 3, '21110102', 1, null, 0, 1500, null, null),
      (1, 2064, 4, '2111050103', 1, null, 0, 189.47, null, null),
      (1, 2064, 5, '2111050203', 1, null, 0, 78.95, null, null),
      (1, 2065, 1, '6230', 1, null, 15475.75, 0, null, null),
      (1, 2065, 2, '11301', 1, null, 1857.09, 0, null, null),
      (1, 2065, 3, '2111050202', 1, null, 0, 773.79, null, null),
      (1, 2065, 4, '21110102', 1, null, 0, 16559.05, null, null),
      (1, 2066, 1, '6221', 1, null, 4860, 0, null, null),
      (1, 2066, 2, '21110102', 1, null, 0, 4860, null, null),
      (1, 2067, 1, '51201', 1, null, 622.32, 0, null, null),
      (1, 2067, 2, '11301', 1, null, 74.68, 0, null, null),
      (1, 2067, 3, '21110101', 1, null, 0, 697, null, null),
      (1, 2068, 1, '1141', 1, null, 14575.56, 0, null, null),
      (1, 2068, 2, '1151', 1, null, 0, 1053.53, null, null),
      (1, 2068, 3, '2111090104', 1, null, 0, 13522.03, null, null),
      (1, 2069, 1, '6230', 1, null, 7142.86, 0, null, null),
      (1, 2069, 2, '11301', 1, null, 857.14, 0, null, null),
      (1, 2069, 3, '2111050202', 1, null, 0, 357.14, null, null),
      (1, 2069, 4, '21110102', 1, null, 0, 7642.86, null, null),
      (1, 2070, 1, '6218', 1, null, 446.43, 0, null, null),
      (1, 2070, 2, '11301', 1, null, 53.57, 0, null, null),
      (1, 2070, 3, '21110102', 1, null, 0, 500, null, null),
      (1, 2071, 1, '6249', 1, null, 4555.14, 0, null, null),
      (1, 2071, 2, '11301', 1, null, 546.62, 0, null, null),
      (1, 2071, 3, '11604', 1, null, 0, 5101.76, null, null),
      (1, 2072, 1, '1151', 1, null, 251.79, 0, null, null),
      (1, 2072, 2, '11301', 1, null, 30.21, 0, null, null),
      (1, 2072, 3, '21110102', 1, null, 0, 282, null, null),
      (1, 2073, 1, '1151', 1, null, 406.77, 0, null, null),
      (1, 2073, 2, '11301', 1, null, 48.81, 0, null, null),
      (1, 2073, 3, '21110102', 1, null, 0, 455.58, null, null),
      (1, 2074, 1, '1151', 1, null, 404.13, 0, null, null),
      (1, 2074, 2, '11301', 1, null, 48.5, 0, null, null),
      (1, 2074, 3, '21110102', 1, null, 0, 452.63, null, null),
      (1, 2075, 1, '6127', 1, null, 1607.14, 0, null, null),
      (1, 2075, 2, '11301', 1, null, 192.86, 0, null, null),
      (1, 2075, 3, '21110102', 1, null, 0, 1800, null, null),
      (1, 2076, 1, '6243', 1, null, 1010.53, 0, null, null),
      (1, 2076, 2, '11301', 1, null, 121.26, 0, null, null),
      (1, 2076, 3, '21110102', 1, null, 0, 960, null, null),
      (1, 2076, 4, '2111050103', 1, null, 0, 121.26, null, null),
      (1, 2076, 5, '2111050203', 1, null, 0, 50.53, null, null),
      (1, 2077, 1, '6221', 1, null, 1500, 0, null, null),
      (1, 2077, 2, '21110102', 1, null, 0, 1500, null, null),
      (1, 2078, 1, '6221', 1, null, 1000, 0, null, null),
      (1, 2078, 2, '21110102', 1, null, 0, 1000, null, null),
      (1, 2079, 1, '6221', 1, null, 1000, 0, null, null),
      (1, 2079, 2, '21110102', 1, null, 0, 1000, null, null),
      (1, 2080, 1, '1141', 1, null, 9716.63, 0, null, null),
      (1, 2080, 2, '1151', 1, null, 0, 1320.94, null, null),
      (1, 2080, 3, '2111090132', 1, null, 0, 8395.69, null, null),
      (1, 2081, 1, '1141', 1, null, 13236.74, 0, null, null),
      (1, 2081, 2, '1151', 1, null, 0, 1323.84, null, null),
      (1, 2081, 3, '11230320', 1, null, 0, 11912.9, null, null),
      (1, 2082, 1, '1151', 1, null, 336.79, 0, null, null),
      (1, 2082, 2, '11301', 1, null, 40.42, 0, null, null),
      (1, 2082, 3, '21110102', 1, null, 0, 377.21, null, null),
      (1, 2083, 1, '51201', 1, null, 199.81, 0, null, null),
      (1, 2083, 2, '11301', 1, null, 23.98, 0, null, null),
      (1, 2083, 3, '21110101', 1, null, 0, 223.79, null, null),
      (1, 2084, 1, '6218', 1, null, 1473.21, 0, null, null),
      (1, 2084, 2, '11301', 1, null, 176.79, 0, null, null),
      (1, 2084, 3, '21110102', 1, null, 0, 1650, null, null)),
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
