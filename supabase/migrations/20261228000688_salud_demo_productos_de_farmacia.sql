-- 688 · Salud, datos de demostración de 1-01: cada medicamento de ejemplo queda enlazado a su propio producto.
-- Los 16 medicamentos de ejemplo habían quedado apuntando a un producto ajeno (agua pura). Crea los productos que faltan y mueve a ellos SOLO los registros
-- anotados en salud_demo; los movimientos propios de ese producto no se tocan. Cantidades, costos, fechas y montos no cambian. Se puede repetir.
begin;
set local lock_timeout = '20s';
do $c$
declare r record; v bigint; v_viejo bigint; n integer := 0; k integer; v_mov integer := 0; v_car integer := 0; v_ord integer := 0; v_kit integer := 0;
begin
  if to_regclass('public.salud_demo') is null then raise notice 'No hay datos de demostración: nada que corregir.'; return; end if;
  perform set_config('fin.migracion', 'si', true);
  for r in select s.clave, s.registro_id viejo, f.id formulario, f.nombre, f.organizacion_id org, f.localidad_id loc, m.costo_unitario costo, m.bodega_id bodega, 'L' || (100 + s.clave::integer) lote
           from public.salud_demo s join public.salud_demo sf on sf.tabla = 'far_formulario' and sf.clave = s.clave join public.far_formulario f on f.id = sf.registro_id and f.producto_id = s.registro_id join public.productos p on p.id = s.registro_id
           left join lateral (select i.costo_unitario, i.bodega_id from public.salud_demo si join public.inventario_movimientos i on i.id = si.registro_id where si.tabla = 'inventario_movimientos' and i.producto_id = s.registro_id and i.origen = 'INGRESO' and i.lote = 'L' || (100 + s.clave::integer) limit 1) m on true
           where s.tabla = 'productos' and s.clave ~ '^\d{1,2}$' and s.parte = 'PROPIO' and upper(p.nombre) <> upper(f.nombre) order by s.clave::integer loop
    select id into v from public.productos where localidad_id = r.loc and codigo_producto = 'SALUD-DEMO-' || lpad(r.clave, 2, '0');
    if v is null then
      insert into public.productos (organizacion_id, localidad_id, codigo, codigo_producto, nombre, precio_costo, bodega_id)
      values (r.org, r.loc, (select coalesce(max(codigo), 0) + 1 from public.productos where localidad_id = r.loc), 'SALUD-DEMO-' || lpad(r.clave, 2, '0'), r.nombre, coalesce(r.costo, 0), r.bodega) returning id into v;
    end if;
    update public.inventario_movimientos i set producto_id = v from public.salud_demo s where s.tabla = 'inventario_movimientos' and s.registro_id = i.id and i.producto_id = r.viejo and i.lote = r.lote; get diagnostics k = row_count; v_mov := v_mov + k;
    perform set_config('fin.hospital', 'si', true); -- el totalizador lo apaga en cada vuelta
    update public.hos_cargos c set producto_id = v from public.salud_demo s where s.tabla = 'hos_cargos' and s.registro_id = c.id and c.producto_id = r.viejo and position(' · SALUD-DEMO-' || lpad(r.clave, 2, '0') in c.descripcion) > 0; get diagnostics k = row_count; v_car := v_car + k;
    update public.hos_ordenes o set producto_id = v from public.salud_demo s where s.tabla = 'hos_ordenes' and s.registro_id = o.id and o.producto_id = r.viejo and o.descripcion = r.nombre; get diagnostics k = row_count; v_ord := v_ord + k;
    update public.med_kit_items x set producto_id = v from public.salud_demo s where s.tabla = 'med_kit_items' and s.registro_id = x.id and x.producto_id = r.viejo and x.descripcion = r.nombre; get diagnostics k = row_count; v_kit := v_kit + k;
    update public.far_formulario set producto_id = v where id = r.formulario;
    update public.salud_demo set registro_id = v, parte = 'CATALOGO' where tabla = 'productos' and clave = r.clave;
    n := n + 1; v_viejo := r.viejo;
  end loop;
  perform set_config('fin.hospital', '', true); perform set_config('fin.migracion', '', true);
  -- No debe quedar ningún registro de ejemplo en el producto ajeno.
  if v_viejo is not null and (exists (select 1 from public.inventario_movimientos i join public.salud_demo s on s.tabla = 'inventario_movimientos' and s.registro_id = i.id where i.producto_id = v_viejo) or exists (select 1 from public.hos_cargos c join public.salud_demo s on s.tabla = 'hos_cargos' and s.registro_id = c.id where c.producto_id = v_viejo)
     or exists (select 1 from public.hos_ordenes o join public.salud_demo s on s.tabla = 'hos_ordenes' and s.registro_id = o.id where o.producto_id = v_viejo) or exists (select 1 from public.med_kit_items x join public.salud_demo s on s.tabla = 'med_kit_items' and s.registro_id = x.id where x.producto_id = v_viejo)) then
    raise exception 'Quedaron registros de ejemplo sin poder identificar: no se cambió nada.';
  end if;
  raise notice 'Productos corregidos: %. Movimientos: %, cargos: %, órdenes: %, kits: %.', n, v_mov, v_car, v_ord, v_kit;
end $c$;
select p.codigo_producto, p.nombre, coalesce(sum(m.cantidad), 0) as existencia, count(m.id) as movimientos from public.productos p join public.salud_demo s on s.tabla = 'productos' and s.registro_id = p.id left join public.inventario_movimientos m on m.producto_id = p.id group by 1, 2 order by 1;
commit;
