-- Lote del 18-11 al 01-12-2026 («Datos Tecnoasla - AAPOS del 18-11-2026 al 01-12-2026»): mismo proceso del script 230, solo con los registros de este lote.
-- Script 364 · parte 1 de 2 · Organización 4 (TECNOALSA): detalle de las compras varias (ACT_DETALLE_COMPRAS_VARIAS.xlsx), 46 líneas.
-- Se ejecuta después del script 363 (compras). Se puede ejecutar de nuevo: la segunda vez solo actualiza.
alter table public.compra_items add column if not exists cantidad_anterior numeric;
alter table public.compra_items add column if not exists costo_total_anterior numeric;
set lock_timeout = '20s';

do $items$
declare v_org bigint; v_n int := 0; v_a int := 0; v_sin int;
begin
  select id into v_org from public.organizaciones where codigo::text = '4';
  if v_org is null then raise exception 'No existe la organización 4.'; end if;
  -- La validación de la pantalla (no se cambia el detalle de una compra anulada) se suspende durante la carga.
  alter table public.compra_items disable trigger compra_items_validar;
  with m (loc, compra, linea, descripcion, cantidad, cantidad_ant, costo, costo_ant) as (values
      (1::integer, 2017::integer, 1::integer, 'COMPRAS VARIAS'::text, 1::numeric, null::numeric, 6398.94::numeric, null::numeric),
      (1, 2018, 1, 'COMPRAS VARIAS', 1, null, 477.03, null),
      (1, 2019, 1, 'COMPRAS VARIAS', 1, null, 1425, null),
      (1, 2020, 1, 'COMPRAS VARIAS', 1, null, 5101.76, null),
      (1, 2021, 1, 'COMPRAS VARIAS', 1, null, 100, null),
      (1, 2022, 1, 'COMPRAS VARIAS', 1, null, 2100, null),
      (1, 2023, 1, 'COMPRAS VARIAS', 1, null, 1556.21, null),
      (1, 2024, 1, 'COMPRAS VARIAS', 1, null, 1330, null),
      (1, 2025, 1, 'COMPRAS VARIAS', 1, null, 1650, null),
      (1, 2026, 1, 'COMPRAS VARIAS', 1, null, 1416.51, null),
      (1, 2027, 1, 'COMPRAS VARIAS', 1, null, 1552, null),
      (1, 2028, 1, 'COMPRAS VARIAS', 1, null, 310.24, null),
      (1, 2029, 1, 'COMPRAS VARIAS', 1, null, 1200, null),
      (1, 2030, 1, 'COMPRAS VARIAS', 1, null, 472.4, null),
      (1, 2031, 1, 'COMPRAS VARIAS', 1, null, 330, null),
      (1, 2032, 1, 'COMPRAS VARIAS', 1, null, 2697.51, null),
      (1, 2033, 1, 'COMPRAS VARIAS', 1, null, 600, null),
      (1, 2034, 1, 'COMPRAS VARIAS', 1, null, 695.32, null),
      (1, 2035, 1, 'COMPRAS VARIAS', 1, null, 1942.37, null),
      (1, 2036, 1, 'COMPRAS VARIAS', 1, null, 349.04, null),
      (1, 2037, 1, 'COMPRAS VARIAS', 1, null, 195, null),
      (1, 2038, 1, 'CINTA TRANSPORTADORA PARA MA/MAS', 2, null, 5289.14, null),
      (1, 2039, 1, 'RESISTENCIA 800W - ELEMENTO CALEFACTOR 800W', 8, null, 2416.22, null),
      (1, 2039, 2, 'TOPE DE RESISTENCIA PARA HORNO COOK-MATIC', 16, null, 1355.1, null),
      (1, 2039, 3, 'PANEL DE CONTROL PARA HORNO COOK-MATIC', 2, null, 1043.02, null),
      (1, 2039, 4, 'DISPLAY COOK MATIC HS CODE 84389000.00', 2, null, 659.86, null),
      (1, 2039, 5, 'TARJETA COOK MATIC HS CODE 84389000.00', 2, null, 7276, null),
      (1, 2039, 6, 'SONDA DE TEMPERATURA', 2, null, 247.13, null),
      (1, 2039, 7, 'RESORTE PROTECTOR DE CABLES PARA HORNO COOK-MATIC', 2, null, 150.61, null),
      (1, 2040, 1, 'TARJETA ELECTRÓNICA (CIRCUIT BOARD)', 1, null, 3379.16, null),
      (1, 2040, 2, 'CILINDRO DE DEDO', 1, null, 965.48, null),
      (1, 2040, 3, 'INTERRUPTOR MAGNÉTICO', 1, null, 48.27, null),
      (1, 2041, 1, 'RESISTENCIA EN FORMA DE U, 1500 W, 220 V', 6, null, 2732.29, null),
      (1, 2042, 1, 'COMPRAS VARIAS', 1, null, 928450, null),
      (1, 2043, 1, 'COMPRAS VARIAS', 1, null, 50, null),
      (1, 2044, 1, 'COMPRAS VARIAS', 1, null, 676.04, null),
      (1, 2045, 1, 'COMPRAS VARIAS', 1, null, 5500, null),
      (1, 2046, 1, 'COMPRAS VARIAS', 1, null, 283.39, null),
      (1, 2047, 1, 'COMPRAS VARIAS', 1, null, 4750, null),
      (1, 2048, 1, 'COMPRAS VARIAS', 1, null, 650, null),
      (1, 2049, 1, 'COMPRAS VARIAS', 1, null, 1962.12, null),
      (1, 2050, 1, 'COMPRAS VARIAS', 1, null, 290, null),
      (1, 2051, 1, 'COMPRAS VARIAS', 1, null, 175, null),
      (1, 2052, 1, 'COMPRAS VARIAS', 1, null, 175, null),
      (1, 2053, 1, 'COMPRAS VARIAS', 1, null, 144, null),
      (1, 2054, 1, 'COMPRAS VARIAS', 1, null, 5625, null)),
  x as (
    insert into public.compra_items (compra_id, linea, descripcion, cantidad, costo_total, cantidad_anterior, costo_total_anterior)
    select c.id, m.linea, m.descripcion, m.cantidad, m.costo, m.cantidad_ant, m.costo_ant
    from m join public.localidades l on l.organizacion_id = v_org and l.correlativo = m.loc
    join public.compras c on c.localidad_id = l.id and c.origen_anterior = 'VARIAS' and c.compra_anterior = m.compra
    on conflict (compra_id, linea) do update set descripcion = excluded.descripcion, cantidad = excluded.cantidad, costo_total = excluded.costo_total,
      cantidad_anterior = excluded.cantidad_anterior, costo_total_anterior = excluded.costo_total_anterior
    returning (xmax = 0) as nueva)
  select count(*) filter (where nueva), count(*) filter (where not nueva), (select count(*) from m) - count(*) into v_n, v_a, v_sin from x;
  alter table public.compra_items enable trigger compra_items_validar;
  raise notice '%', format('Detalle de compras de la organización 4 (parte 1 de 2): %s líneas nuevas, %s actualizadas.%s', v_n, v_a,
    case when v_sin > 0 then format(' %s líneas de compras que no existen (omitidas: ejecuta antes el script 363).', v_sin) else '' end);
end;
$items$;
