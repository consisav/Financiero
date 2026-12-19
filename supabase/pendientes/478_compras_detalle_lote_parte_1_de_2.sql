-- Lote del 02 al 14-12-2026 («Datos Tecnoasla - AAPOS del 02-12-2026 al 14-12-2026»): mismo proceso del script 230, solo con los registros de este lote.
-- Script 478 · parte 1 de 2 · Organización 4 (TECNOALSA): detalle de las compras varias (ACT_DETALLE_COMPRAS_VARIAS.xlsx), 45 líneas.
-- Se ejecuta después del script 477 (compras). Se puede ejecutar de nuevo: la segunda vez solo actualiza.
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
      (1::integer, 2055::integer, 1::integer, 'TROQUEL DE CORTEZA SUPERIOR DE 12", SIN ORIFICIO DE VENTILACION, PARA FORMAR DISCO DE MASA PLANO DE 30 CM (11.8") Y 3 MM DE GROSOR'::text, 1::numeric, null::numeric, 8042.86::numeric, null::numeric),
      (1, 2055, 2, 'DISPENSADOR DE POLIFILM PARA MESA FORMADORA DE CORTEZA SUPERIOR', 1, null, 6078.01, null),
      (1, 2056, 1, 'COMPRAS VARIAS', 1, null, 4905.28, null),
      (1, 2057, 1, 'COMPRAS VARIAS', 1, null, 284.4, null),
      (1, 2058, 1, 'COMPRAS VARIAS', 1, null, 376.88, null),
      (1, 2059, 1, 'COMPRAS VARIAS', 1, null, 939.7, null),
      (1, 2060, 1, 'COMPRAS VARIAS', 1, null, 1368, null),
      (1, 2061, 1, 'COMPRAS VARIAS', 1, null, 377.13, null),
      (1, 2062, 1, 'COMPRAS VARIAS', 1, null, 1750, null),
      (1, 2063, 1, 'COMPRAS VARIAS', 1, null, 376.82, null),
      (1, 2064, 1, 'COMPRAS VARIAS', 1, null, 1768.42, null),
      (1, 2065, 1, 'COMPRAS VARIAS', 1, null, 17332.84, null),
      (1, 2066, 1, 'COMPRAS VARIAS', 1, null, 4860, null),
      (1, 2067, 1, 'COMPRAS VARIAS', 1, null, 697, null),
      (1, 2068, 1, 'JUNTAS PISTON (60(20-220G))', 80, null, 2186.85, null),
      (1, 2068, 2, 'JUNTAS DE PISTÓN Ø80 (25-300 G)', 40, null, 1093.43, null),
      (1, 2068, 3, 'JUNTAS PISTON O90 (30-400G)', 20, null, 546.71, null),
      (1, 2068, 4, 'JUNTAS PISTON O110 (50-600G)', 20, null, 546.71, null),
      (1, 2068, 5, 'BOMBA DE ACEITE', 6, null, 2186.85, null),
      (1, 2068, 6, 'BRAZO DE REACCIÓN DEL FRENO CON DOS DISCOS DE FRENO 80X42X52 ACOPLADOS', 10, null, 911.19, null),
      (1, 2068, 7, 'DISCO DE FRENO 80X42X5L', 8, null, 2041.06, null),
      (1, 2068, 8, 'PLETINA DE FRICCIÓN DEL FRENO I1,5', 10, null, 364.48, null),
      (1, 2068, 9, 'TUBO DE SILICONA FDA 13X7 MM (METROS)', 20, null, 728.95, null),
      (1, 2068, 10, 'RASCADOR PLÁSTICO TEJA HEÑIDORA (PARA MÁQUINAS DE 2 PISTONES)', 2, null, 455.59, null),
      (1, 2068, 11, 'PIÑÓN DE NYLON CON CHAVETERO', 1, null, 820.07, null),
      (1, 2068, 12, 'APOYO CORONA RODILLO PLÁSTICO (INCLUYE RODAMIENTOS YA MONTADOS)', 6, null, 1640.14, null),
      (1, 2069, 1, 'COMPRAS VARIAS', 1, null, 8000, null),
      (1, 2070, 1, 'COMPRAS VARIAS', 1, null, 500, null),
      (1, 2071, 1, 'COMPRAS VARIAS', 1, null, 5101.76, null),
      (1, 2072, 1, 'COMPRAS VARIAS', 1, null, 282, null),
      (1, 2073, 1, 'COMPRAS VARIAS', 1, null, 455.58, null),
      (1, 2074, 1, 'COMPRAS VARIAS', 1, null, 452.63, null),
      (1, 2075, 1, 'COMPRAS VARIAS', 1, null, 1800, null),
      (1, 2076, 1, 'COMPRAS VARIAS', 1, null, 1131.79, null),
      (1, 2077, 1, 'COMPRAS VARIAS', 1, null, 1500, null),
      (1, 2078, 1, 'COMPRAS VARIAS', 1, null, 1000, null),
      (1, 2079, 1, 'COMPRAS VARIAS', 1, null, 1000, null),
      (1, 2080, 1, 'CONTROLADOR DIGITAL - TEMPERATURA/TIEMPO (INOVA-VERSION 2)', 2, null, 3663.04, null),
      (1, 2080, 2, 'MOTOREDUCTOR 220 V - 90 W', 1, null, 1648.37, null),
      (1, 2080, 3, 'MOTOREDUCTOR 220 V - 400 W', 1, null, 2452.64, null),
      (1, 2080, 4, 'CIERRE DE ACCIÓN SENCILLA - MODELO SL60', 6, null, 631.64, null),
      (1, 2081, 1, 'CUCHILLA DE SIERRA TIPO A REBANADORA', 320, null, 11912.9, null),
      (1, 2082, 1, 'COMPRAS VARIAS', 1, null, 377.21, null),
      (1, 2083, 1, 'COMPRAS VARIAS', 1, null, 223.79, null),
      (1, 2084, 1, 'COMPRAS VARIAS', 1, null, 1650, null)),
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
    case when v_sin > 0 then format(' %s líneas de compras que no existen (omitidas: ejecuta antes el script 477).', v_sin) else '' end);
end;
$items$;
