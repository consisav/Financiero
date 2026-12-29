-- 702 · Costos del Kardex en la definición del artículo, y fecha, NIT y proveedor en la ganancia neta.
--   articulos_costos: por artículo de la empresa, sus existencias (total y por bodega), su último costo de compra y su costo
--   promedio, según el Kardex. Los movimientos del sistema anterior traen su promedio guardado; en los nuevos se calcula ponderado.
--   ganancia_lineas: además entrega el NIT del cliente y el proveedor principal del producto.
--   ganancia_nominas: nóminas pagadas en el período, con su costo por departamento, para repartir los gastos de operación.
--   Se puede repetir: no borra ni cambia datos.
create or replace function public.articulos_costos(p_localidad bigint) returns jsonb
language plpgsql stable set search_path to '' as $$
declare r record; v jsonb := '[]'; f jsonb[] := '{}'; pid bigint; ct jsonb; cp jsonb; b text; t numeric; p numeric; ult numeric; uf date; ud text; uo text; ulp numeric;
begin
  for r in
    select x.* from (
      select m.producto_id, m.bodega_id, m.cantidad c, coalesce(m.costo_unitario, 0) u, m.costo_promedio s, m.fecha, m.origen, m.tipo_movimiento tm, m.estado_anterior est,
        coalesce(nullif(m.documento_fisico, ''), (select concat_ws('-', nullif(i.serie, ''), nullif(i.documento, '')) from public.ingreso_lineas l join public.ingresos_compra i on i.id = l.ingreso_id where l.id = m.ingreso_linea_id), m.no_doc_anterior::text) doc,
        coalesce(m.fecha_movimiento, m.creado_en) fm, m.registro_anterior ra, m.id,
        max(case when m.tipo_movimiento = 7 then coalesce(m.fecha_movimiento, m.creado_en) end) over (partition by m.producto_id, m.no_doc_anterior) anul,
        max(case when m.cantidad < 0 and m.ingreso_linea_id is not null then m.id end) over (partition by m.producto_id, m.ingreso_linea_id) rev
      from public.inventario_movimientos m where m.localidad_id = p_localidad) x
    order by x.producto_id, x.fm, x.ra nulls last, x.id
  loop
    if pid is distinct from r.producto_id then
      if pid is not null then f := f || public.articulo_costo_fila(pid, ct, cp, ulp, ult, uf, ud, uo); end if;
      pid := r.producto_id; ct := '{}'; cp := '{}'; ulp := 0; ult := null; uf := null; ud := null; uo := null;
    end if;
    b := r.bodega_id::text; t := coalesce((ct ->> b)::numeric, 0); p := coalesce((cp ->> b)::numeric, 0);
    if r.s > 0 then p := r.s;
    elsif r.s is null and r.c > 0 and r.u > 0 then p := case when t > 0 and p > 0 then (t * p + r.c * r.u) / (t + r.c) else r.u end;
    elsif r.s is null and p = 0 then p := ulp;
    end if;
    ct := jsonb_set(ct, array[b], to_jsonb(t + r.c)); cp := jsonb_set(cp, array[b], to_jsonb(p)); if p > 0 then ulp := p; end if;
    -- Último costo: el del último ingreso de compra vigente; si nunca se compró, el de la última entrada con costo.
    if r.c > 0 and r.u > 0 and coalesce(r.est, 'V') <> 'A' then
      if r.origen in ('INGRESO', 'COMPRA') and not (r.tm = 1 and r.anul is not null and r.anul >= r.fm) and not (r.rev is not null and r.rev > r.id) then
        ult := r.u; uf := r.fecha; ud := r.doc; uo := 'COMPRA';
      elsif r.origen = 'AJUSTE' and uo is distinct from 'COMPRA' then ult := r.u; uf := r.fecha; ud := r.doc; uo := 'AJUSTE';
      end if;
    end if;
  end loop;
  if pid is not null then f := f || public.articulo_costo_fila(pid, ct, cp, ulp, ult, uf, ud, uo); end if;
  return to_jsonb(f);
end $$;
-- Un artículo: el promedio de cada bodega con existencia, ponderado; sin existencia, el último promedio.
create or replace function public.articulo_costo_fila(p_id bigint, p_t jsonb, p_c jsonb, p_ult numeric, p_costo numeric, p_fecha date, p_doc text, p_origen text) returns jsonb
language sql immutable set search_path to '' as $$
  select jsonb_build_object('id', p_id, 'existencia', sum(e.value::numeric), 'promedio', round(coalesce(sum(e.value::numeric * (p_c ->> e.key)::numeric) filter (where e.value::numeric > 0 and (p_c ->> e.key)::numeric > 0)
      / nullif(sum(e.value::numeric) filter (where e.value::numeric > 0 and (p_c ->> e.key)::numeric > 0), 0), p_ult), 6),
    'ultimo', p_costo, 'fecha', p_fecha, 'doc', p_doc, 'origen', p_origen, 'bodegas', p_t) from jsonb_each_text(p_t) e
$$;
revoke all on function public.articulos_costos(bigint) from public, anon;
grant execute on function public.articulos_costos(bigint) to authenticated;
revoke all on function public.articulo_costo_fila(bigint, jsonb, jsonb, numeric, numeric, date, text, text) from public, anon;
grant execute on function public.articulo_costo_fila(bigint, jsonb, jsonb, numeric, numeric, date, text, text) to authenticated;

create or replace function public.ganancia_lineas(p_localidad bigint, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_org bigint; v jsonb;
begin
  select organizacion_id into v_org from public.localidades where id = p_localidad;
  if v_org is null or not public.ganancia_ve(v_org) then raise exception 'Este reporte necesita permiso de Contabilidad y de Facturación en la empresa.' using errcode = '42501'; end if;
  with fac as (
    select f.id, f.numero, f.serie, f.numero_dte, (f.fecha_emision at time zone 'America/Guatemala')::date fecha, f.cliente_id, f.cliente_codigo, f.nombre, coalesce(nullif(f.nit, ''), nullif(f.nit_externo, ''), nullif(f.nit_anterior, '')) nit, f.total, coalesce(f.iva, 0) iva,
      -- El total ya está en quetzales; solo en facturas migradas con los dos totales iguales se aplica el cambio.
      case when m.iso <> 'GTQ' and abs(coalesce(f.total_mi, 0) - f.total) <= 0.02 then coalesce(nullif(f.tipo_cambio, 0), 1) else 1 end k
    from public.facturas_venta f left join public.monedas m on m.id = f.moneda_id
    where f.localidad_id = p_localidad and f.estado <> 'ANULADA' and f.fecha_emision >= p_desde::timestamp at time zone 'America/Guatemala' and f.fecha_emision < (p_hasta + 1)::timestamp at time zone 'America/Guatemala'
  ), lin as materialized (
    select x.id, x.linea, x.producto_id, x.tipo, x.cantidad, x.descripcion, x.total, fac.id factura_id, fac.numero, fac.serie, fac.numero_dte, fac.fecha, fac.cliente_id, fac.cliente_codigo, fac.nombre, fac.nit, fac.total ftotal, fac.iva, fac.k,
      p.codigo_producto, p.nombre producto, p.tipo_producto_id, p.proveedor_id, pr.nombre_comercial proveedor
    from fac join public.factura_venta_lineas x on x.factura_id = fac.id left join public.productos p on p.id = x.producto_id left join public.proveedores pr on pr.id = p.proveedor_id
  ), porlinea as (
    select m.factura_linea_id id, sum(-m.cantidad * m.costo_unitario) / nullif(sum(-m.cantidad), 0) cu
    from public.inventario_movimientos m where m.localidad_id = p_localidad and m.factura_linea_id in (select id from lin) group by 1
  ), pordoc as (
    select m.documento_fisico doc, m.producto_id, sum(-m.cantidad * m.costo_unitario) / nullif(sum(-m.cantidad), 0) cu
    from public.inventario_movimientos m where m.localidad_id = p_localidad and m.origen = 'VENTA' and m.documento_fisico in (select 'FEL-' || numero from fac) group by 1, 2
  ), cta as (
    select c.factura_id, array_agg(distinct u.codigo) codigos from public.factura_venta_contable c join public.cuentas u on u.id = c.cuenta_id
    where c.factura_id in (select id from fac) and c.haber > 0 group by 1
  ), fin as (
    select l.*, coalesce(nullif(pl.cu, 0), nullif(pd.cu, 0)) cv, cta.codigos from lin l
      left join porlinea pl on pl.id = l.id left join pordoc pd on pd.doc = 'FEL-' || l.numero and pd.producto_id = l.producto_id left join cta on cta.factura_id = l.factura_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'factura_id', f.factura_id, 'numero', f.numero, 'doc', coalesce(nullif(concat_ws('-', nullif(f.serie, ''), nullif(f.numero_dte::text, '')), ''), f.numero::text),
      'fecha', f.fecha, 'cliente_id', f.cliente_id, 'cliente_codigo', f.cliente_codigo, 'cliente', f.nombre, 'nit', f.nit, 'proveedor_id', f.proveedor_id, 'proveedor', f.proveedor, 'producto_id', f.producto_id, 'codigo', f.codigo_producto, 'producto', f.producto, 'tipo_producto_id', f.tipo_producto_id,
      'tipo', f.tipo, 'cantidad', f.cantidad, 'descripcion', f.descripcion, 'total', round(f.total * f.k, 2), 'neto', round((f.total - f.iva * f.total / nullif(f.ftotal, 0)) * f.k, 2),
      'costo', round(coalesce(f.cv, u.cu) * f.cantidad, 2), 'origen_costo', case when f.cv is not null then 'VENTA' when u.cu is not null then 'ULTIMO' end, 'cuentas', f.codigos) order by f.fecha, f.numero, f.linea, f.id), '[]'::jsonb) into v
  from fin f left join lateral (
    select m.costo_unitario cu from public.inventario_movimientos m
    where f.cv is null and f.producto_id is not null and f.tipo <> 'SERVICIO' and m.localidad_id = p_localidad and m.producto_id = f.producto_id and m.cantidad > 0 and m.costo_unitario > 0 and m.fecha::date <= f.fecha
    order by m.fecha desc, m.id desc limit 1) u on true
  where f.total <> 0;
  return v;
end $$;
revoke all on function public.ganancia_lineas(bigint, date, date) from public, anon;
grant execute on function public.ganancia_lineas(bigint, date, date) to authenticated;

-- Nóminas con fecha de pago en el período (sin las anuladas) y su costo por departamento: ingresos más cuota patronal.
-- Además del permiso de la ganancia neta, pide ver Nóminas; sin él responde permitido = false y no entrega ningún monto.
create or replace function public.ganancia_nominas(p_localidad bigint, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_org bigint; v jsonb;
begin
  select organizacion_id into v_org from public.localidades where id = p_localidad;
  if v_org is null or not public.ganancia_ve(v_org) then raise exception 'Este reporte necesita permiso de Contabilidad y de Facturación en la empresa.' using errcode = '42501'; end if;
  if not public.es_superadmin_global() and not exists (select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id
      where p.id = (select auth.uid()) and p.activo and r.modulo = 'nominas' and r.puede_ver) then
    return jsonb_build_object('permitido', false, 'nominas', '[]'::jsonb, 'departamentos', '[]'::jsonb);
  end if;
  with n as (
    select p.id, p.numero, coalesce(t.nombre, p.tipo) tipo, p.fecha_pago fecha, p.estado, p.empleados, p.total_ingresos ingresos, p.total_igss_patronal patronal, p.total_descuentos descuentos, p.total_liquido liquido
    from public.nom_planillas p left join public.nom_tipos_planilla t on t.id = p.tipo_planilla_id
    where p.localidad_id = p_localidad and p.fecha_pago between p_desde and p_hasta and p.estado <> 'ANULADA'
  ), d as (
    -- Solo lo aprobado o pagado se reparte: una nómina calculada todavía puede cambiar.
    select l.departamento_id id, count(distinct l.empleado_id) empleados, sum(l.total_ingresos) ingresos, sum(l.igss_patronal) patronal
    from n join public.nom_planilla_lineas l on l.planilla_id = n.id where n.estado in ('APROBADA', 'PAGADA') group by 1
  )
  select jsonb_build_object('permitido', true, 'nominas', (select coalesce(jsonb_agg(to_jsonb(n) order by n.fecha, n.numero), '[]'::jsonb) from n),
    'departamentos', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'nombre', coalesce(x.nombre, 'Sin departamento'), 'empleados', d.empleados, 'ingresos', d.ingresos, 'patronal', d.patronal) order by x.codigo), '[]'::jsonb)
      from d left join public.nom_departamentos x on x.id = d.id)) into v;
  return v;
end $$;
revoke all on function public.ganancia_nominas(bigint, date, date) from public, anon;
grant execute on function public.ganancia_nominas(bigint, date, date) to authenticated;
notify pgrst, 'reload schema';
select 'Script 702 aplicado: costos del Kardex en el artículo, y NIT, proveedor y nóminas en la ganancia neta' as resultado;
