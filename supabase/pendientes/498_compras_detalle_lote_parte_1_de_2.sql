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
