-- Lote del 18-11 al 01-12-2026 («Datos Tecnoasla - AAPOS del 18-11-2026 al 01-12-2026»): mismo proceso del script 230, solo con los registros de este lote.
-- Script 364 · parte 2 de 2 · Organización 7 (AAPOS): detalle de las compras varias (ACT_DETALLE_COMPRAS_VARIAS.xlsx), 72 líneas.
-- Se ejecuta después del script 363 (compras). Se puede ejecutar de nuevo: la segunda vez solo actualiza.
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
      (1::integer, 2109::integer, 1::integer, 'FLETE DE DONACION'::text, 1::numeric, null::numeric, 1300::numeric, null::numeric),
      (1, 2110, 1, 'LAMINA 2X5CM', 109, null, 1689.5, null),
      (1, 2110, 2, 'LAMINA 2X7.5CM', 50, null, 850, null),
      (1, 2110, 3, 'LAMINA 2X10CM', 27, null, 486, null),
      (1, 2111, 1, 'ELABORACION DE PLAQUITAS', 121, null, 2178, null),
      (1, 2112, 1, 'SERVICIOS NOVIEMBRE', 1, null, 2150, null),
      (1, 2113, 1, 'HERMANO PEDRO RESINA PEQUEÑO', 150, null, 14250, null),
      (1, 2113, 2, 'HERMANO PEDRO RESINA MEDIANO', 100, null, 12400, null),
      (1, 2113, 3, 'HERMANO PEDRO RESINA GRANDE', 50, null, 7650, null),
      (1, 2114, 1, 'ARRENDAMIENTO BODEGA', 1, null, 1888, null),
      (1, 2115, 1, 'MORA POR RENTA', 1, null, 91.2, null),
      (1, 2116, 1, 'VIAJE DE EXTRACCION DE BASURA', 1, null, 1500, null),
      (1, 2117, 1, 'ALMUERZOS', 24, null, 1440, null),
      (1, 2118, 1, 'TERMOMETROS DIGITASLES', 4, null, 670, null),
      (1, 2119, 1, 'COMPRA TINTAS PARA IMPRESORA CANON', 1, null, 615, null),
      (1, 2120, 1, 'SELLO AUTOMATICO', 1, null, 210, null),
      (1, 2121, 1, 'PLUMAS CARLOS MERIDA', 5, null, 300, null),
      (1, 2121, 2, 'LIBROS', 3, null, 300, null),
      (1, 2122, 1, 'BOTELLA AGUA PURA 600ML-70', 144, null, 360, null),
      (1, 2122, 2, 'BOTELLA AGUA PURA 300ML', 24, null, 43, null),
      (1, 2123, 1, 'COMPRA DE VIVERES', 1, null, 10609, null),
      (1, 2124, 1, 'COMPRA SUMINISTROS VARIOS', 1, null, 2025, null),
      (1, 2125, 1, 'SERVICIOS PRESTADOS', 1, null, 3683.33, null),
      (1, 2126, 1, 'SERVICIOS DE LIMPIEZA', 1, null, 2000, null),
      (1, 2127, 1, 'VENTA DE OBRA DE ARTE', 1, null, 2730, null),
      (1, 2128, 1, 'OBRA CIELOS DE OCCIDENTE II', 1, null, 1365, null),
      (1, 2129, 1, 'OBRA MAJESTUOSO 2', 1, null, 1755, null),
      (1, 2129, 2, 'OBRA MAJESTUOSO 1', 1, null, 1755, null),
      (1, 2129, 3, 'OBRA MAJESTUOSO 3', 1, null, 1755, null),
      (1, 2129, 4, 'LAS ILUSIONES', 1, null, 11310, null),
      (1, 2130, 1, 'OBRA ALMAS AVENTURERAS BARCO PEQUEÑO', 1, null, 2730, null),
      (1, 2130, 2, 'OBRA ALMAS AVENTURESAS BARCO MINI', 1, null, 1755, null),
      (1, 2130, 3, 'NAVEGANTES DE UN SUEÑO DE PAPEL BARCO PEQUEÑO', 1, null, 2730, null),
      (1, 2130, 4, 'NAVEGANTES DE UN SUEÑO DE PAPEL BARGO MINI', 1, null, 1755, null),
      (1, 2131, 1, 'OBRA PIEZA MUJER MONTAÑA', 1, null, 3705, null),
      (1, 2132, 1, 'OBRA ESCULTURA MUJERES DIVINAS', 1, null, 3861, null),
      (1, 2133, 1, 'OBRA LO QUE EL RIO GUARDA', 1, null, 3315, null),
      (1, 2134, 1, 'SERVICIOS PRESTADOS', 1, null, 8000, null),
      (1, 2135, 1, 'SERVICIOS PRESTADOS', 1, null, 13000, null),
      (1, 2136, 1, 'SERVICIOS PRESTADOS', 1, null, 8000, null),
      (1, 2137, 1, 'SERVICIOS PRESTADOS DE MAYO 2026', 1, null, 8000, null),
      (1, 2138, 1, 'SERVICIOS PRESTADOS', 1, null, 6500, null),
      (1, 2139, 1, 'SERVICIOS PRESTADOS', 1, null, 12500, null),
      (1, 2140, 1, 'SERVICIOS PRESTADOS', 1, null, 7000, null),
      (1, 2141, 1, 'SERVICIOS PRESTADOS', 1, null, 10000, null),
      (1, 2142, 1, 'SERVICIOS PRESTADOS', 1, null, 7500, null),
      (1, 2143, 1, 'SERVICIOS PRESTADOS', 1, null, 18000, null),
      (1, 2144, 1, 'SERVICIOS PRESTADOS', 1, null, 8000, null),
      (1, 2145, 1, 'SERVICIOS PRESTADOS', 1, null, 15000, null),
      (1, 2146, 1, 'SERVICIOS PRESTADOS', 1, null, 5500, null),
      (1, 2147, 1, 'SERVICIOS PRESTADOS MAS COMISIONES', 1, null, 9633.12, null),
      (1, 2148, 1, 'SERVICIOS PRESTADOS', 1, null, 7000, null),
      (1, 2149, 1, 'SERVICIOS PRESTADOS', 1, null, 4500, null),
      (1, 2150, 1, 'SERVICIOS PRESTADOS', 1, null, 10000, null),
      (1, 2151, 1, 'SERVICIOS PRESTADOS', 1, null, 36000, null),
      (1, 2152, 1, 'BOTELLA AGUA PURA 600ML-70', 240, null, 600, null),
      (1, 2153, 1, 'BONIFICACIONES RIFA 2026', 1, null, 24143.75, null),
      (1, 2154, 1, 'BONIFICACIONES RIFA 2026', 1, null, 1732.5, null),
      (1, 2155, 1, 'BONIFICACIONES RIFA 2026', 1, null, 2632.5, null),
      (1, 2156, 1, 'BONIFICACIONES RIFA 2026', 1, null, 7656, null),
      (1, 2157, 1, 'SERVICIOS PRESTADOS', 1, null, 10000, null),
      (1, 2158, 1, 'SERVICIOS PRESTADOS', 1, null, 29568, null),
      (1, 2159, 1, 'SERVICIOS PRESTADOS', 1, null, 18000, null),
      (1, 2160, 1, 'BONIFICACION POR SERVICIOS PROFESIONALES', 1, null, 242327, null),
      (1, 2161, 1, 'ARRENDAMIENTO MENSUAL', 1, null, 1312, null),
      (1, 2162, 1, 'SERVICIOS PRESTADOS', 1, null, 18000, null),
      (1, 2163, 1, 'SERVICIOS PRESTADOS', 1, null, 18000, null),
      (1, 2164, 1, 'ARRENDAMIENTO MENSUAL', 1, null, 2104, null),
      (1, 2165, 1, 'COMPRA DE MATERIALES', 1, null, 438.06, null),
      (1, 2166, 1, 'REFACCIONES', 55, null, 2750, null),
      (1, 2167, 1, 'COMPRA DE VIVERES', 1, null, 14389, null),
      (1, 2168, 1, 'ELABORACION BOQUITAS Y SERVICIO DE MESEROS', 1, null, 10300, null)),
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
    case when v_sin > 0 then format(' %s líneas de compras que no existen (omitidas: ejecuta antes el script 363).', v_sin) else '' end);
end;
$items$;

notify pgrst, 'reload schema';
