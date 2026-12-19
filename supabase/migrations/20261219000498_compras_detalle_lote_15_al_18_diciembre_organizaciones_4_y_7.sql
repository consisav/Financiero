-- Lote del 15 al 18-12-2026 («Datos Tecnoalsa - AAPOS del 15-12-2026 al 18-12-2026»): mismo proceso del script 230, solo con los registros de este lote.
-- Script 498 · parte 1 de 2 · Organización 4 (TECNOALSA): detalle de las compras varias (ACT_DETALLE_COMPRAS_VARIAS.xlsx), 1 líneas.
-- Se ejecuta después del script 497 (compras). Se puede ejecutar de nuevo: la segunda vez solo actualiza.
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
      (1::integer, 2085::integer, 1::integer, 'COMPRAS VARIAS'::text, 1::numeric, null::numeric, 6423.58::numeric, null::numeric)),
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
    case when v_sin > 0 then format(' %s líneas de compras que no existen (omitidas: ejecuta antes el script 497).', v_sin) else '' end);
end;
$items$;

-- Lote del 15 al 18-12-2026 («Datos Tecnoalsa - AAPOS del 15-12-2026 al 18-12-2026»): mismo proceso del script 230, solo con los registros de este lote.
-- Script 498 · parte 2 de 2 · Organización 7 (AAPOS): detalle de las compras varias (ACT_DETALLE_COMPRAS_VARIAS.xlsx), 46 líneas.
-- Se ejecuta después del script 497 (compras). Se puede ejecutar de nuevo: la segunda vez solo actualiza.
alter table public.compra_items add column if not exists cantidad_anterior numeric;
alter table public.compra_items add column if not exists costo_total_anterior numeric;
set lock_timeout = '20s';

do $items$
declare v_org bigint; v_n int := 0; v_a int := 0; v_sin int;
begin
  select id into v_org from public.organizaciones where codigo::text = '7';
  if v_org is null then raise exception 'No existe la organización 7.'; end if;
  -- La validación de la pantalla (no se cambia el detalle de una compra anulada) se suspende durante la carga.
  alter table public.compra_items disable trigger compra_items_validar;
  with m (loc, compra, linea, descripcion, cantidad, cantidad_ant, costo, costo_ant) as (values
      (1::integer, 2262::integer, 1::integer, 'OBRA DE ARTE LAS ILUSIONES'::text, 1::numeric, null::numeric, 10802.5::numeric, null::numeric),
      (1, 2263, 1, 'OBRA DE ARTE MAJESTUOSO 2', 1, null, 1676.25, null),
      (1, 2264, 1, 'OBRA DE ARTE MAJESTUOSO 1', 1, null, 1755, null),
      (1, 2265, 1, 'SERVICIOS', 1, null, 8000, null),
      (1, 2266, 1, 'SERVICIOS', 1, null, 7500, null),
      (1, 2267, 1, 'SERVICIOS', 1, null, 8000, null),
      (1, 2268, 1, 'SERVICIOS', 1, null, 6500, null),
      (1, 2269, 1, 'SERVICIOS', 1, null, 10000, null),
      (1, 2270, 1, 'SERVICIOS', 1, null, 18000, null),
      (1, 2271, 1, 'SERVICIOS', 1, null, 13668.48, null),
      (1, 2272, 1, 'SERVICIOS', 1, null, 12500, null),
      (1, 2273, 1, 'SERVICIOS', 1, null, 7000, null),
      (1, 2274, 1, 'SERVICIOS', 1, null, 2700, null),
      (1, 2275, 1, 'SERVICIOS', 1, null, 15000, null),
      (1, 2276, 1, 'SERVICIOS', 1, null, 13000, null),
      (1, 2277, 1, 'SERVICIOS DE JUNIO FACTURADOS EN DICIEMBRE 2026', 1, null, 8000, null),
      (1, 2278, 1, 'SERVICIOS', 1, null, 8000, null),
      (1, 2279, 1, 'SERVICIOS', 1, null, 7000, null),
      (1, 2280, 1, 'SERVICIOS', 1, null, 5500, null),
      (1, 2281, 1, 'SERVICIOS', 1, null, 10000, null),
      (1, 2282, 1, 'LEGALIZACION DPI', 6, null, 504, null),
      (1, 2282, 2, 'LEGALIZACION NOMBRAMIENTO', 6, null, 504, null),
      (1, 2282, 3, 'LEGALIZACION FIRMA DE ACTA', 1, null, 84, null),
      (1, 2283, 1, 'MANTAS VINILICAS', 2, null, 580, null),
      (1, 2283, 2, 'ENVO DE MATERIAL A LA RAMBLA', 1, null, 35, null),
      (1, 2284, 1, 'MATERIALES VARIOS', 1, null, 3112.19, null),
      (1, 2285, 1, 'FABRICACION DE TARIMA EN METAL Y PLYWOOD', 1, null, 25467, null),
      (1, 2286, 1, 'SERVICIOS', 1, null, 10000, null),
      (1, 2287, 1, 'PAGO 1 DE 3', 1, null, 221749.4, null),
      (1, 2288, 1, 'SERVICIOS', 1, null, 2000, null),
      (1, 2289, 1, 'SERVICIOS', 1, null, 18000, null),
      (1, 2290, 1, 'SERVICIOS', 1, null, 40320, null),
      (1, 2291, 1, 'SERVICIOS', 1, null, 10000, null),
      (1, 2292, 1, 'SERVICIOS', 1, null, 7150, null),
      (1, 2293, 1, 'BONIFICACION RIFA 2026', 1, null, 5332.5, null),
      (1, 2294, 1, 'MANTENIMIENTO DE MOTOCICLETA', 1, null, 1247, null),
      (1, 2295, 1, 'MANTENIMIENTO MOTOCICLETA', 1, null, 603, null),
      (1, 2296, 1, 'MANTENIMIENTO MOTOCICLETA', 1, null, 671, null),
      (1, 2297, 1, 'TRASLADO DE MOTOS', 1, null, 936, null),
      (1, 2298, 1, 'IMPRESIONES VARIAS', 1, null, 725, null),
      (1, 2299, 1, 'FLETE', 1, null, 500, null),
      (1, 2300, 1, 'AGUA PURA BOTELLA DE 600ML-70', 240, null, 600, null),
      (1, 2300, 2, 'AGUA PURA BOTELLA DE 300ML', 48, null, 86, null),
      (1, 2301, 1, 'SERVICIOS', 1, null, 18000, null),
      (1, 2302, 1, 'SUPERVISION TECNICA', 1, null, 9816.67, null),
      (1, 2303, 1, 'SELLOS AUTOMATICOS', 5, null, 550, null)),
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
  raise notice '%', format('Detalle de compras de la organización 7 (parte 2 de 2): %s líneas nuevas, %s actualizadas.%s', v_n, v_a,
    case when v_sin > 0 then format(' %s líneas de compras que no existen (omitidas: ejecuta antes el script 497).', v_sin) else '' end);
end;
$items$;

notify pgrst, 'reload schema';
