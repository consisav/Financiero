-- 767 · Cultivo de Tomate y Administración Avícola dentro del sistema financiero.
-- Sus pólizas y sus movimientos de Bancos ya se generaban. Faltaba que su crédito y su IVA llegaran a los demás módulos:
--   1. antigüedad de saldos de clientes y de proveedores;  2. flujo de caja;  3. libros de ventas y de compras.
-- Y las consultas de cada módulo: operaciones financieras con sus enlaces y nóminas aplicadas.
-- Lo que se registró en Facturación, Compras o Nóminas («Facturada», «Ya registrado») no se vuelve a sumar. Los ejemplos de la granja avícola tampoco.
-- Ejecutar después de 709, 748 y 766. Si se repite 748, repetir este. Se puede repetir.

-- ===== 1. Saldos al crédito a una fecha =====
create or replace function public.granja_saldos_int(p_locs bigint[], p_corte date)
returns table (modulo text, sentido text, id bigint, localidad_id bigint, fecha date, vence date, documento text, tercero text, nit text, total numeric, saldo numeric)
language sql stable security definer set search_path = '' as $f$
  select * from (
    select 'AVI', 'COBRAR', v.id, v.localidad_id, v.fecha, coalesce(v.vence, v.fecha), coalesce(nullif(v.documento, ''), 'VENTA ' || v.numero), v.cliente, coalesce(nullif(v.nit, ''), 'CF'), v.total, v.total - coalesce((select sum(p.valor) from public.avi_pagos p where p.venta_id = v.id and p.estado = 'VIGENTE' and p.fecha <= p_corte), 0) s
      from public.avi_ventas v where v.localidad_id = any (p_locs) and v.estado = 'VIGENTE' and v.forma = 'CRÉDITO' and not v.es_ejemplo and v.fecha <= p_corte
    union all select 'AVI', 'PAGAR', d.id, d.localidad_id, d.fecha, coalesce(d.vence, d.fecha), coalesce(nullif(d.documento, ''), d.tipo || ' ' || d.id), coalesce(nullif(d.proveedor, ''), 'SIN PROVEEDOR'), '', d.total, d.total - coalesce((select sum(p.valor) from public.avi_pagos p where p.documento_id = d.id and p.estado = 'VIGENTE' and p.fecha <= p_corte), 0)
      from public.avi_documentos d where d.localidad_id = any (p_locs) and d.estado = 'VIGENTE' and d.forma = 'CRÉDITO' and not d.es_ejemplo and d.fecha <= p_corte
    union all select 'CUL', 'COBRAR', v.id, v.localidad_id, v.fecha, coalesce(v.vence, v.fecha), coalesce(nullif(v.documento, ''), 'VENTA ' || v.id), v.cliente, 'CF', v.valor + v.iva, v.valor + v.iva - coalesce((select sum(p.valor) from public.cul_pagos p where p.venta_id = v.id and p.estado = 'VIGENTE' and p.fecha <= p_corte), 0)
      from public.cul_ventas v join public.cul_lotes l on l.id = v.lote_id where v.localidad_id = any (p_locs) and v.estado = 'VIGENTE' and v.forma = 'CRÉDITO' and v.embarque_id is null and not l.es_ejemplo and v.fecha <= p_corte
    -- La exportación se cobra por embarque: se descuenta lo aplicado a la factura, sin el diferencial cambiario.
    union all select 'EXP', 'COBRAR', m.id, m.localidad_id, m.factura_fecha, coalesce(m.vence, m.factura_fecha), coalesce(nullif(m.factura, ''), 'EMBARQUE ' || m.numero), m.cliente, coalesce(nullif(m.consignatario_id, ''), 'CF'), m.valor_q, m.valor_q - coalesce((select sum(coalesce(p.aplicado, p.valor)) from public.cul_pagos p where p.embarque_id = m.id and p.estado = 'VIGENTE' and p.fecha <= p_corte), 0)
      from public.cul_embarques m where m.localidad_id = any (p_locs) and m.factura_estado = 'VIGENTE' and m.factura_forma = 'CRÉDITO' and not m.es_ejemplo and m.factura_fecha <= p_corte
    union all select 'CUL', 'PAGAR', d.id, d.localidad_id, d.fecha, coalesce(d.vence, d.fecha), coalesce(nullif(d.documento, ''), d.tipo || ' ' || d.id), coalesce(nullif(d.proveedor, ''), 'SIN PROVEEDOR'), '', d.total, d.total - coalesce((select sum(p.valor) from public.cul_pagos p where p.documento_id = d.id and p.estado = 'VIGENTE' and p.fecha <= p_corte), 0)
      from public.cul_documentos d left join public.cul_lotes l on l.id = d.lote_id where d.localidad_id = any (p_locs) and d.estado = 'VIGENTE' and d.forma = 'CRÉDITO' and not coalesce(l.es_ejemplo, false) and d.fecha <= p_corte
    -- Cobros del almacén que todavía no tienen factura: los facturados ya están en Facturación.
    union all select 'ALM', 'COBRAR', k.id, k.localidad_id, k.fecha, k.vence, 'COBRO DE ALMACÉN ' || k.numero, c.nombre, coalesce(nullif(c.documento, ''), 'CF'), round(k.total * k.tipo_cambio, 2), round((k.total - coalesce((select sum(p.valor) from public.alm_pagos p where p.cobro_id = k.id and p.estado = 'CONFIRMADO' and p.fecha <= p_corte), 0)) * k.tipo_cambio, 2)
      from public.alm_cobros k join public.clientes c on c.id = k.cliente_id where k.localidad_id = any (p_locs) and k.estado <> 'ANULADO' and k.factura_id is null and coalesce(k.factura, '') = '' and not k.ejemplo and k.fecha <= p_corte
  ) q (modulo, sentido, id, localidad_id, fecha, vence, documento, tercero, nit, total, s) where s > 0.004
$f$;

create or replace function public.granja_saldos(p_locs bigint[], p_corte date, p_sentido text) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
begin
  if not public.usuario_activo() or exists (select 1 from public.localidades where id = any (p_locs) and not (public.es_superadmin_global() or organizacion_id = any (public.mis_organizaciones()))) then raise exception 'No tienes permiso para ver esa empresa.'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('modulo', s.modulo, 'id', s.id, 'localidad_id', s.localidad_id, 'fecha', s.fecha, 'vence', s.vence, 'documento', s.documento, 'tercero', s.tercero, 'nit', s.nit, 'total', s.total, 'saldo', s.saldo) order by s.fecha, s.modulo, s.id), '[]') from public.granja_saldos_int(p_locs, p_corte) s where s.sentido = p_sentido);
end $f$;

-- ===== 2. Flujo de caja: los créditos de la granja entran con los cobros y los pagos =====
do $do$
declare v text := pg_get_functiondef('public.cargar_flujo_automatico(bigint)'::regprocedure); d text := 'v.saldo * case when m.iso is null or m.iso = ''GTQ'' then 1'; a text := 'v.estado <> ''ANULADA'' and v.saldo > 0.004'; b text := 'c.estado = ''ACTIVA'' and c.pendiente > 0.004'; t text := E'\n    union all select greatest(g.vence, f.fecha_inicio), g.saldo from public.granja_saldos_int(array[f.localidad_id], current_date) g where g.sentido = ''%s''';
begin
  -- La factura en dólares ya guarda su saldo en quetzales cuando total y total_mi son distintos: no se multiplica otra vez por el cambio.
  if v not like '%v.total_mi%' then
    if position(d in v) = 0 then raise exception 'El flujo de caja cambió: revisa la parte 2 del script 767.'; end if;
    v := replace(v, d, 'v.saldo * case when m.iso is null or m.iso = ''GTQ'' or (coalesce(v.total_mi, 0) <> 0 and abs(v.total - v.total_mi) > 0.02) then 1'); execute v;
  end if;
  if v like '%granja_saldos_int%' then return; end if;
  if position(a in v) = 0 or position(b in v) = 0 then raise exception 'El flujo de caja cambió: revisa la parte 2 del script 767.'; end if;
  execute replace(replace(v, a, a || format(t, 'COBRAR')), b, b || format(t, 'PAGAR'));
end $do$;

-- ===== 3. Libros de ventas y de compras =====
create or replace function public.granja_fiscal_int(p_locs bigint[], p_libro text, p_desde date, p_hasta date)
returns table (id bigint, localidad_id bigint, dia date, tipo text, numero text, nit text, tercero text, servicio boolean, exento boolean, anulado boolean, total numeric, iva numeric)
language sql stable security definer set search_path = '' as $f$
  -- Identificadores negativos: pares de la granja avícola, impares del cultivo, para no confundirlos con los documentos de Facturación o Compras.
  select -v.id * 4, v.localidad_id, v.fecha, 'AVÍCOLA', v.documento, coalesce(nullif(v.nit, ''), 'CF'), v.cliente, false, v.iva = 0, v.estado = 'ANULADO', v.total, v.iva from public.avi_ventas v
    where p_libro = 'VENTAS' and v.localidad_id = any (p_locs) and v.forma <> 'FACTURADA' and not v.es_ejemplo and coalesce(v.documento, '') <> '' and v.fecha between p_desde and p_hasta
  union all select -v.id * 4 - 1, v.localidad_id, v.fecha, 'CULTIVO', v.documento, 'CF', v.cliente, false, v.iva = 0, v.estado = 'ANULADO', v.valor + v.iva, v.iva from public.cul_ventas v join public.cul_lotes l on l.id = v.lote_id
    where p_libro = 'VENTAS' and v.localidad_id = any (p_locs) and v.forma <> 'FACTURADA' and v.embarque_id is null and not l.es_ejemplo and coalesce(v.documento, '') <> '' and v.fecha between p_desde and p_hasta
  union all select -m.id * 4 - 3, m.localidad_id, m.factura_fecha, 'EXPORTACIÓN', m.factura, coalesce(nullif(m.consignatario_id, ''), 'CF'), m.cliente, false, true, m.factura_estado = 'ANULADA', m.valor_q, 0 from public.cul_embarques m
    where p_libro = 'VENTAS' and m.localidad_id = any (p_locs) and m.factura_estado is not null and m.factura_forma <> 'FACTURADA' and m.exportacion_id is null and not m.es_ejemplo and coalesce(m.factura, '') <> '' and m.factura_fecha between p_desde and p_hasta
  union all select -d.id * 4, d.localidad_id, d.fecha, 'AVÍCOLA', d.documento, coalesce(p.nit, ''), coalesce(d.proveedor, ''), d.tipo = 'GASTO', d.iva = 0, false, d.total, d.iva from public.avi_documentos d
      left join lateral (select x.nit from public.proveedores x where x.localidad_id = d.localidad_id and d.proveedor <> '' and upper(btrim(d.proveedor)) in (upper(btrim(x.nombre_comercial)), upper(btrim(x.nombre_fiscal))) order by x.id limit 1) p on true
    where p_libro = 'COMPRAS' and d.localidad_id = any (p_locs) and d.estado = 'VIGENTE' and d.forma <> 'TRASLADO' and not d.es_ejemplo and coalesce(d.documento, '') <> '' and d.fecha between p_desde and p_hasta
  union all select -d.id * 4 - 1, d.localidad_id, d.fecha, 'CULTIVO', d.documento, coalesce(p.nit, ''), coalesce(d.proveedor, ''), d.tipo = 'GASTO', d.iva = 0, false, d.total, d.iva from public.cul_documentos d left join public.cul_lotes l on l.id = d.lote_id
      left join lateral (select x.nit from public.proveedores x where x.localidad_id = d.localidad_id and d.proveedor <> '' and upper(btrim(d.proveedor)) in (upper(btrim(x.nombre_comercial)), upper(btrim(x.nombre_fiscal))) order by x.id limit 1) p on true
    where p_libro = 'COMPRAS' and d.localidad_id = any (p_locs) and d.estado = 'VIGENTE' and d.forma <> 'TRASLADO' and not coalesce(l.es_ejemplo, false) and coalesce(d.documento, '') <> '' and d.fecha between p_desde and p_hasta
$f$;
do $do$
declare v_f regprocedure := (select oid::regprocedure from pg_proc where pronamespace = 'public'::regnamespace and proname = 'corp_libro_iva' order by pronargs desc limit 1); v text; a text := '), d as materialized (select a.*, case when exe then 0'; b text := '), e as materialized (select b.*, greatest(0, total - iva - exen - idp) base from b';
begin
  v := pg_get_functiondef(v_f); if v like '%granja_fiscal_int%' then return; end if;
  if position(a in v) = 0 or position(b in v) = 0 then raise exception 'El libro de IVA cambió: revisa la parte 3 del script 767.'; end if;
  v := replace(v, a, $x$  union all select 'F', g.id, g.localidad_id, g.dia, g.tipo, '', g.numero, g.nit, g.tercero, g.anulado, g.exento, case when g.anulado then 0 else g.total end, case when g.anulado then 0 else g.iva end from public.granja_fiscal_int(p_locs, 'VENTAS', p_desde, p_hasta) g where p_unidades is null or g.localidad_id = any (p_unidades)
    $x$ || a);
  v := replace(v, b, $x$  union all select g.id, g.localidad_id, g.dia, g.tipo, '', g.numero, g.nit, g.tercero, g.servicio, false, date_trunc('month', g.dia)::date, g.total, g.iva, case when g.exento then g.total else 0 end, 0 from public.granja_fiscal_int(p_locs, 'COMPRAS', date_trunc('month', p_desde)::date, (date_trunc('month', p_hasta) + interval '1 month - 1 day')::date) g where (p_unidades is null or g.localidad_id = any (p_unidades)) and (p_prov is null or public.corp_es_proveedor(g.nit, g.tercero, p_prov))
    $x$ || b);
  execute v;
end $do$;

-- ===== 4. Consulta: operaciones financieras de cada módulo con sus enlaces =====
create or replace function public.granja_operaciones(p_mod text, p_loc bigint, p_desde date, p_hasta date) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare v_org bigint;
begin
  select organizacion_id into v_org from public.localidades where id = p_loc;
  if v_org is null or p_mod not in ('AVI', 'CUL') or not (v_org = any (case p_mod when 'AVI' then public.avi_organizaciones() else public.cul_organizaciones() end)) then raise exception 'No tienes permiso para ver esa empresa.'; end if;
  if p_hasta - p_desde > 1100 then raise exception 'Elige un periodo de hasta tres años.'; end if;
  return (with o as (
      select 'COMPRA AVÍCOLA' origen, d.id ref, case when d.reparto_id is not null then 'NÓMINA DE PRODUCCIÓN' when d.tipo = 'AVES' then 'COMPRA DE AVES' else d.tipo end clase, d.fecha, d.proveedor tercero, d.documento, case when d.reparto_id is not null then coalesce(n.nombre || ' · ', '') else '' end || coalesce(d.descripcion, '') detalle, d.forma, d.medio, d.base, d.iva, d.total,
          case when d.forma = 'CRÉDITO' then d.total - coalesce((select sum(p.valor) from public.avi_pagos p where p.documento_id = d.id and p.estado = 'VIGENTE'), 0) else 0 end saldo, d.vence, d.movimiento_id mov, d.es_ejemplo ej, -1 sg from public.avi_documentos d left join public.avi_galpones n on n.id = d.galpon_id where p_mod = 'AVI' and d.localidad_id = p_loc and d.estado = 'VIGENTE' and d.fecha between p_desde and p_hasta
      union all select 'VENTA AVÍCOLA', v.id, 'VENTA', v.fecha, v.cliente, v.documento, 'VENTA ' || v.numero, v.forma, v.medio, v.valor, v.iva, v.total, case when v.forma = 'CRÉDITO' then v.total - coalesce((select sum(p.valor) from public.avi_pagos p where p.venta_id = v.id and p.estado = 'VIGENTE'), 0) else 0 end, v.vence, v.movimiento_id, v.es_ejemplo, 1 from public.avi_ventas v where p_mod = 'AVI' and v.localidad_id = p_loc and v.estado = 'VIGENTE' and v.fecha between p_desde and p_hasta
      union all select case when p.venta_id is not null then 'COBRO AVÍCOLA' else 'PAGO AVÍCOLA' end, p.id, case when p.venta_id is not null then 'COBRO' else 'PAGO' end, p.fecha, coalesce(v.cliente, d.proveedor), coalesce(v.documento, d.documento), coalesce('VENTA ' || v.numero, d.descripcion), 'CONTADO', p.medio, p.valor, 0, p.valor, 0, null, p.movimiento_id, p.es_ejemplo, case when p.venta_id is not null then 1 else -1 end from public.avi_pagos p left join public.avi_ventas v on v.id = p.venta_id left join public.avi_documentos d on d.id = p.documento_id where p_mod = 'AVI' and p.localidad_id = p_loc and p.estado = 'VIGENTE' and p.fecha between p_desde and p_hasta
      union all select null, min(x.id), 'NÓMINA DE ' || x.funcion, x.fecha, null, 'NÓMINA ' || n.numero, 'PERSONAL DE ' || x.funcion, 'TRASLADO', null, sum(x.valor), 0, sum(x.valor), 0, null, null, bool_or(x.es_ejemplo), -1 from public.avi_nomina_ventas x join public.nom_planillas n on n.id = x.planilla_id where p_mod = 'AVI' and x.localidad_id = p_loc and x.estado = 'VIGENTE' and x.fecha between p_desde and p_hasta group by x.planilla_id, n.numero, x.funcion, x.fecha
      union all select 'MES AVÍCOLA', g.referencia_id, 'COSTOS DEL MES', q.fecha, null, null, 'ALIMENTO, SANIDAD, DESGASTE DE AVES Y DEPRECIACIÓN', 'TRASLADO', null, g.monto, 0, g.monto, 0, null, null, false, -1 from public.partidas_generadas g join public.partidas q on q.id = g.partida_id and q.estado = 'VIGENTE' where p_mod = 'AVI' and g.localidad_id = p_loc and g.origen = 'MES AVÍCOLA' and q.fecha between p_desde and p_hasta and public.salud_partida_vigente(p_loc, g.origen, g.referencia_id) = g.partida_id
      union all select d.tipo || ' DE CULTIVO', d.id, d.tipo, d.fecha, d.proveedor, d.documento, d.descripcion, d.forma, d.medio, d.base, d.iva, d.total, case when d.forma = 'CRÉDITO' then d.total - coalesce((select sum(p.valor) from public.cul_pagos p where p.documento_id = d.id and p.estado = 'VIGENTE'), 0) else 0 end, d.vence, d.movimiento_id, coalesce(l.es_ejemplo, false), -1 from public.cul_documentos d left join public.cul_lotes l on l.id = d.lote_id where p_mod = 'CUL' and d.localidad_id = p_loc and d.estado = 'VIGENTE' and d.fecha between p_desde and p_hasta
      union all select 'VENTA DE CULTIVO', v.id, 'VENTA', v.fecha, v.cliente, v.documento, 'LOTE ' || l.codigo, v.forma, v.medio, v.valor, v.iva, v.valor + v.iva, case when v.forma = 'CRÉDITO' then v.valor + v.iva - coalesce((select sum(p.valor) from public.cul_pagos p where p.venta_id = v.id and p.estado = 'VIGENTE'), 0) else 0 end, v.vence, v.movimiento_id, l.es_ejemplo, 1 from public.cul_ventas v join public.cul_lotes l on l.id = v.lote_id where p_mod = 'CUL' and v.localidad_id = p_loc and v.estado = 'VIGENTE' and v.embarque_id is null and v.fecha between p_desde and p_hasta
      union all select 'EXPORTACIÓN DE CULTIVO', m.id, 'EXPORTACIÓN', m.factura_fecha, m.cliente, m.factura, 'EMBARQUE ' || m.numero || coalesce(' · ' || m.moneda || ' ' || to_char(m.valor_me, 'FM999,999,990.00'), ''), m.factura_forma, null, m.valor_q, 0, m.valor_q, case when m.factura_forma = 'CRÉDITO' then m.valor_q - coalesce((select sum(coalesce(p.aplicado, p.valor)) from public.cul_pagos p where p.embarque_id = m.id and p.estado = 'VIGENTE'), 0) else 0 end, m.vence, null, m.es_ejemplo, 1 from public.cul_embarques m where p_mod = 'CUL' and m.localidad_id = p_loc and m.factura_estado = 'VIGENTE' and m.factura_fecha between p_desde and p_hasta
      union all select case when p.documento_id is not null then 'PAGO DE CULTIVO' else 'COBRO DE CULTIVO' end, p.id, case when p.documento_id is not null then 'PAGO' else 'COBRO' end, p.fecha, coalesce(d.proveedor, v.cliente, m.cliente), coalesce(d.documento, v.documento, m.factura), case when p.embarque_id is not null and p.valor <> coalesce(p.aplicado, p.valor) then 'DIFERENCIAL CAMBIARIO ' || to_char(p.valor - p.aplicado, 'FM999,990.00') else coalesce(d.descripcion, 'EMBARQUE ' || m.numero, 'VENTA DE TOMATE') end, 'CONTADO', p.medio, p.valor, 0, p.valor, 0, null, p.movimiento_id, coalesce(l.es_ejemplo, m.es_ejemplo, false), case when p.documento_id is not null then -1 else 1 end
        from public.cul_pagos p left join public.cul_documentos d on d.id = p.documento_id left join public.cul_ventas v on v.id = p.venta_id left join public.cul_embarques m on m.id = p.embarque_id left join public.cul_lotes l on l.id = coalesce(d.lote_id, v.lote_id) where p_mod = 'CUL' and p.localidad_id = p_loc and p.estado = 'VIGENTE' and p.fecha between p_desde and p_hasta
      union all select public.cul_origen_costo_int(c), public.cul_ref_costo_int(c), case split_part(public.cul_origen_costo_int(c), ' ', 1) when 'NÓMINA' then 'NÓMINA DE PRODUCCIÓN' when 'APLICACIÓN' then 'APLICACIÓN DE INSUMOS' when 'LABOR' then 'LABOR' else 'DEPRECIACIÓN' end, c.fecha, null, null, case when count(distinct c.lote_id) = 1 then 'LOTE ' || min(l.codigo) else count(distinct c.lote_id) || ' LOTES' end || ' · ' || min(c.descripcion), 'TRASLADO', null, sum(c.valor), 0, sum(c.valor), 0, null, null, bool_and(l.es_ejemplo), -1
        from public.cul_costos c join public.cul_lotes l on l.id = c.lote_id where p_mod = 'CUL' and c.localidad_id = p_loc and c.estado = 'VIGENTE' and c.valor > 0 and c.fecha between p_desde and p_hasta and public.cul_origen_costo_int(c) <> 'GASTO DE CULTIVO' group by 1, 2, 3, 4
      union all select 'AJUSTE DE CULTIVO', m.id, 'AJUSTE DE INVENTARIO', m.fecha, null, null, coalesce(m.detalle, i.nombre), 'TRASLADO', null, abs(m.valor), 0, abs(m.valor), 0, null, null, false, sign(m.valor)::integer from public.cul_inventario_mov m join public.cul_insumos i on i.id = m.insumo_id where p_mod = 'CUL' and m.localidad_id = p_loc and m.tipo = 'AJUSTE' and m.estado = 'VIGENTE' and m.fecha between p_desde and p_hasta
      union all select 'CIERRE DE CULTIVO', l.id, 'CIERRE DE LOTE', l.fecha_cierre, null, null, 'LOTE ' || l.codigo, 'TRASLADO', null, coalesce(g.monto, 0), 0, coalesce(g.monto, 0), 0, null, null, l.es_ejemplo, -1 from public.cul_lotes l left join lateral (select x.monto from public.partidas_generadas x where x.localidad_id = p_loc and x.origen = 'CIERRE DE CULTIVO' and x.referencia_id = l.id order by x.id desc limit 1) g on true where p_mod = 'CUL' and l.localidad_id = p_loc and l.estado = 'CERRADO' and l.fecha_cierre between p_desde and p_hasta
    )
    select coalesce(jsonb_agg(jsonb_build_object('id', coalesce(o.origen, o.clase) || '|' || o.ref, 'clase', o.clase, 'fecha', o.fecha, 'tercero', o.tercero, 'documento', o.documento, 'detalle', o.detalle, 'forma', o.forma, 'medio', o.medio, 'base', o.base, 'iva', o.iva, 'total', o.total, 'saldo', o.saldo, 'vence', o.vence, 'signo', o.sg, 'ejemplo', o.ej,
        'movimiento', b.folio, 'cuenta', c.numero, 'partida_id', q.id, 'partida', case when q.id is not null then q.mes || '-' || q.numero || '/' || q.anio end) order by o.fecha desc, o.clase, o.ref desc), '[]')
    from o left join public.movimientos_bancarios b on b.id = o.mov left join public.cuentas_bancarias c on c.id = b.cuenta_bancaria_id left join public.partidas q on q.id = case when o.origen is not null and not o.ej then public.salud_partida_vigente(p_loc, o.origen, o.ref) end);
end $f$;

-- ===== 5. Consulta: nóminas aplicadas a la producción =====
create or replace function public.granja_nominas(p_mod text, p_loc bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare v_org bigint; v_area text := case p_mod when 'AVI' then 'PRODUCCIÓN AVÍCOLA' else 'PRODUCCIÓN EN FINCAS' end; r jsonb;
begin
  select organizacion_id into v_org from public.localidades where id = p_loc;
  if v_org is null or p_mod not in ('AVI', 'CUL') or not (v_org = any (case p_mod when 'AVI' then public.avi_organizaciones() else public.cul_organizaciones() end)) then raise exception 'No tienes permiso para ver esa empresa.'; end if;
  if not public.puede_editar_catalogos() then return jsonb_build_object('permiso', false, 'planillas', '[]'::jsonb, 'empleados', '[]'::jsonb, 'destinos', '[]'::jsonb); end if;
  with li as (
    select l.*, trim(e.nombres || ' ' || coalesce(e.apellidos, '')) nombre, e.codigo, u.nombre puesto, coalesce(l.area, e.area) ar, x.f from public.nom_planilla_lineas l join public.nom_planillas n on n.id = l.planilla_id join public.nom_empleados e on e.id = l.empleado_id left join public.nom_puestos u on u.id = e.puesto_id
      left join lateral (select case when a.pct_ventas > 0 and a.pct_administracion > 0 then 'VENTAS Y ADMINISTRACIÓN' when a.pct_ventas > 0 then 'VENTAS' else 'ADMINISTRACIÓN' end f from public.avi_apoyo a where p_mod = 'AVI' and a.localidad_id = p_loc and a.empleado_id = l.empleado_id) x on true
    where n.localidad_id = p_loc and n.estado <> 'ANULADA' and (coalesce(l.area, e.area) = v_area or x.f is not null)
  ), z as (select planilla_id, count(*) c, sum(total_ingresos) ing, sum(total_descuentos) des, sum(liquido) liq, sum(igss_patronal) pat from li group by 1),
  de as (
    select t.planilla_id, g.nombre destino, 'NÓMINA DE PRODUCCIÓN' que, sum(d.base) v from public.avi_nomina_repartos t join public.avi_documentos d on d.reparto_id = t.id and d.estado = 'VIGENTE' left join public.avi_galpones g on g.id = d.galpon_id where p_mod = 'AVI' and t.localidad_id = p_loc and t.estado = 'VIGENTE' group by 1, 2
    union all select x.planilla_id, case x.funcion when 'VENTAS' then 'VENTAS DE LA GRANJA' else 'ADMINISTRACIÓN DE LA GRANJA' end, 'NÓMINA DE ' || x.funcion, sum(x.valor) from public.avi_nomina_ventas x where p_mod = 'AVI' and x.localidad_id = p_loc and x.estado = 'VIGENTE' group by 1, 2, 3
    union all select t.planilla_id, 'LOTE ' || l.codigo || coalesce(' · ' || s.nombre, ''), 'NÓMINA DE PRODUCCIÓN', sum(c.valor) from public.cul_nomina_repartos t join public.cul_costos c on c.nomina_id = t.id and c.estado = 'VIGENTE' join public.cul_lotes l on l.id = c.lote_id left join public.cul_etapas s on s.localidad_id = c.localidad_id and s.numero = c.etapa where p_mod = 'CUL' and t.localidad_id = p_loc and t.estado = 'VIGENTE' group by 1, 2, 3)
  select jsonb_build_object('permiso', true,
    'planillas', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'numero', n.numero, 'tipo', n.tipo, 'anio', n.anio, 'mes', n.mes, 'quincena', n.quincena, 'estado', n.estado, 'fecha', n.fecha_pago, 'empleados', z.c, 'ingresos', z.ing, 'descuentos', z.des, 'liquido', z.liq, 'patronal', z.pat,
        'produccion', coalesce((select sum(v) from de where planilla_id = n.id and que = 'NÓMINA DE PRODUCCIÓN'), 0) + coalesce((select sum(ya_cargado) from public.cul_nomina_repartos where p_mod = 'CUL' and planilla_id = n.id and estado = 'VIGENTE'), 0), 'ventas', coalesce((select sum(v) from de where planilla_id = n.id and que = 'NÓMINA DE VENTAS'), 0), 'administracion', coalesce((select sum(v) from de where planilla_id = n.id and que = 'NÓMINA DE ADMINISTRACIÓN'), 0),
        'partida', q.mes || '-' || q.numero || '/' || q.anio, 'provision', w.mes || '-' || w.numero || '/' || w.anio, 'movimiento', b.folio, 'pagada', b.fecha) order by n.anio desc, n.mes desc, n.quincena desc, n.numero desc), '[]')
      from z join public.nom_planillas n on n.id = z.planilla_id left join public.partidas q on q.id = n.partida_id left join public.partidas w on w.id = public.salud_partida_vigente(p_loc, 'PROVISIÓN DE NÓMINA', n.id) left join public.movimientos_bancarios b on b.id = n.pago_movimiento_id),
    'empleados', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'planilla_id', planilla_id, 'codigo', codigo, 'nombre', nombre, 'puesto', puesto, 'funcion', coalesce(f, 'PRODUCCIÓN'), 'dias', dias, 'salario', salario, 'extra', monto_horas_extra, 'bono', bonificacion, 'otros', otros_ingresos + coalesce(prestaciones, 0), 'igss', igss_laboral, 'isr', isr, 'descuentos', prestamos + otros_descuentos, 'ingresos', total_ingresos, 'liquido', liquido, 'patronal', igss_patronal) order by codigo), '[]') from li),
    'destinos', (select coalesce(jsonb_agg(jsonb_build_object('id', planilla_id || '|' || coalesce(destino, '') || que, 'planilla_id', planilla_id, 'destino', coalesce(destino, 'TODA LA GRANJA'), 'que', que, 'valor', v) order by que, destino), '[]') from de)) into r;
  return r;
end $f$;

revoke execute on function public.granja_saldos_int(bigint[], date), public.granja_fiscal_int(bigint[], text, date, date) from public, anon, authenticated;
revoke execute on function public.granja_saldos(bigint[], date, text), public.granja_operaciones(text, bigint, date, date), public.granja_nominas(text, bigint) from public, anon;
grant execute on function public.granja_saldos(bigint[], date, text), public.granja_operaciones(text, bigint, date, date), public.granja_nominas(text, bigint) to authenticated;

-- ===== 6. Pantallas del menú Consultas =====
do $$
declare v_mod bigint; x record;
begin
  for x in select y.m, z.s, y.p || z.c c, z.n from (values ('AVI', 'avi-'), ('CUL', 'cul-')) y (m, p) cross join (values ('Inventarios', 'con-productos', 'Inventario de productos', 1), ('Inventarios', 'con-suministros', 'Inventario de suministros', 2), ('Kardex', 'con-kardex', 'Kardex de producción', 3), ('Kardex', 'con-kardex-costos', 'Kardex con costos', 4), ('Kardex', 'con-kardex-sin-costos', 'Kardex sin costos', 5), ('Finanzas y nómina', 'con-operaciones', 'Operaciones financieras', 6), ('Finanzas y nómina', 'con-nominas', 'Nóminas aplicadas', 7)) z (s, c, n, o) order by y.m, z.o loop
    select id into v_mod from public.modulos_sistema where siglas = x.m limit 1; continue when v_mod is null;
    if not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = x.c) then insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, 'consultas', x.s, x.c, x.n, (select coalesce(max(orden), 0) + 1 from public.opciones_sistema)); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
