-- 794 · Gestión de Almacenes y Logística dentro del sistema financiero: de Administración a Inventarios.
--   1. Facturación: la factura o el envío crean la orden de salida, y el cobro del almacén se enlaza a su factura (desde ahí la factura lleva el saldo y la póliza).
--   2. Caja y Bancos: el pago que no es en efectivo entra a Bancos.  3. Cuentas por cobrar y flujo de caja: saldos de los cobros sin factura.
--   4. Compras e Importaciones: la orden de compra y la póliza de importación crean el entrante.  5. Inventarios: traslados, despachos y ajustes por conteo.
--   6. Activos Fijos: equipo del almacén.  7. Nóminas: tipos de actividades y trabajo de cada persona.  8. Administración: bitácora y permisos.
-- Lo de prueba nunca llega a los otros módulos. Necesita 767, 776, 778, 788, 789 y 790. Se puede repetir.

-- ---------- 1. Columnas y tabla nueva ----------
alter table public.alm_cobros add column if not exists factura_id bigint references public.facturas_venta(id);
alter table public.alm_pagos add column if not exists cuenta_bancaria_id bigint references public.cuentas_bancarias(id), add column if not exists movimiento_id bigint references public.movimientos_bancarios(id), add column if not exists movimiento_propio boolean not null default true;
create unique index if not exists alm_cobros_factura on public.alm_cobros (factura_id) where factura_id is not null;
create index if not exists alm_pagos_movimiento on public.alm_pagos (movimiento_id) where movimiento_id is not null;
create index if not exists alm_pagos_cuenta on public.alm_pagos (cuenta_bancaria_id) where cuenta_bancaria_id is not null;
create index if not exists alm_documentos_origen on public.alm_documentos (localidad_id, origen, origen_id) where origen_id is not null;
create table if not exists public.alm_equipos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id), bodega_id bigint not null references public.bodegas(id), activo_id bigint not null references public.af_activos(id),
  uso text not null check (uso in ('MONTACARGAS', 'TRANSPALETA', 'ESTANTERÍA', 'BÁSCULA', 'LECTOR DE CÓDIGOS', 'VEHÍCULO', 'CÓMPUTO', 'OTRO')), observaciones text, activo boolean not null default true, ejemplo boolean not null default false,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz not null default now(), modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz, unique (activo_id));
create index if not exists alm_equipos_empresa on public.alm_equipos (localidad_id, bodega_id);
create index if not exists alm_equipos_org on public.alm_equipos (organizacion_id);
create index if not exists alm_equipos_bodega on public.alm_equipos (bodega_id);
alter table public.alm_equipos enable row level security; revoke all on public.alm_equipos from anon, authenticated; grant select on public.alm_equipos to authenticated;
drop policy if exists "alm_equipos: leer" on public.alm_equipos; create policy "alm_equipos: leer" on public.alm_equipos for select to authenticated using (organizacion_id = any ((select public.alm_organizaciones())::bigint[]));
drop trigger if exists alm_equipos_auditar on public.alm_equipos; create trigger alm_equipos_auditar before insert or update on public.alm_equipos for each row execute function public.auditar();
-- Los cambios quedan en la bitácora de Administración.
do $$
declare t text;
begin
  foreach t in array array['alm_parametros', 'alm_ubicaciones', 'alm_articulos', 'alm_documentos', 'alm_conteos', 'alm_reglas', 'alm_tarifas', 'alm_cobros', 'alm_recurrentes', 'alm_cargos', 'alm_pagos', 'alm_vehiculos', 'alm_portales', 'alm_equipos'] loop
    execute format('drop trigger if exists zz_registrar_cambio on public.%I', t); execute format('create trigger zz_registrar_cambio after update or delete on public.%I for each row execute function public.registrar_cambio()', t);
  end loop;
end $$;

-- ---------- 2. Procesos del almacén que ahora conocen la factura, el banco y los documentos de los otros módulos ----------
create or replace function public.alm_doc_crear_desde(p_loc bigint, p_origen text, p_id bigint, p_bodega bigint) returns bigint language plpgsql security definer set search_path = '' as $f$
declare j jsonb; v bigint; c record; v_tipo text := case when p_origen in ('ORDEN DE COMPRA', 'RECOLECCIÓN', 'IMPORTACIÓN') or (p_origen = 'TRASLADO' and exists (select 1 from public.documentos_inventario where id = p_id and bodega_destino_id = p_bodega)) then 'RECIBO' else 'ORDEN' end;
begin
  perform public.alm_opera_int(p_loc);
  select id into v from public.alm_documentos where localidad_id = p_loc and tipo = v_tipo and origen = p_origen and origen_id = p_id and estado <> 'ANULADO' and not ejemplo and (p_origen <> 'ORDEN DE COMPRA' or estado in ('ESPERADO', 'PARCIAL')) limit 1;
  if v is not null then raise exception 'Ya se creó el documento % con ese origen.', (select numero from public.alm_documentos where id = v); end if;
  if p_origen = 'COTIZACIÓN' then
    select * into c from public.cotizaciones_venta where id = p_id and localidad_id = p_loc; if c.id is null or c.estado in ('RECHAZADA', 'ANULADA') then raise exception 'La cotización no está disponible.'; end if;
    j := jsonb_build_object('cliente_id', c.cliente_id, 'tercero', c.nombre, 'referencia', 'Cotización ' || c.numero, 'direccion', c.direccion, 'contacto', c.contacto, 'telefono', c.telefono, 'autoriza_precio', true,
      'lineas', (select jsonb_agg(jsonb_build_object('producto_id', l.producto_id, 'descripcion', l.descripcion, 'cantidad', l.cantidad, 'precio', round(l.precio * (1 - l.descuento_pct / 100), 4)) order by l.linea) from public.cotizacion_venta_lineas l where l.cotizacion_id = p_id and l.producto_id is not null));
  elsif p_origen = 'ORDEN DE COMPRA' then
    select * into c from public.ordenes_compra where id = p_id and localidad_id = p_loc; if c.id is null or c.estado not in ('APROBADA', 'RECIBIDA PARCIAL', 'AUTORIZADA') then raise exception 'La orden de compra no está autorizada o ya se recibió.'; end if;
    j := jsonb_build_object('proveedor_id', c.proveedor_id, 'referencia', 'Orden de compra ' || c.folio, 'compromiso', c.fecha_entrega, 'moneda_id', c.moneda_id, 'tipo_cambio', coalesce(nullif(c.tipo_cambio, 0), 1),
      'lineas', (select jsonb_agg(jsonb_build_object('producto_id', l.producto_id, 'cantidad', l.saldo, 'costo', l.precio_unitario) order by l.linea) from public.orden_lineas_saldo l where l.orden_id = p_id and l.aprueba and l.saldo > 0));
  elsif p_origen = 'FACTURA' then
    select * into c from public.facturas_venta where id = p_id and localidad_id = p_loc; if c.id is null or c.estado <> 'FACTURADA' then raise exception 'La factura no existe o está anulada.'; end if;
    j := jsonb_build_object('cliente_id', c.cliente_id, 'tercero', c.nombre, 'referencia', 'Factura ' || coalesce(nullif(concat_ws('-', c.serie, c.numero_dte), ''), c.numero::text), 'direccion', coalesce(c.direccion_envio, c.envio_direccion, c.direccion), 'contacto', c.contacto, 'telefono', c.telefono, 'autoriza_precio', true,
      'lineas', (select jsonb_agg(jsonb_build_object('producto_id', l.producto_id, 'descripcion', l.descripcion, 'cantidad', l.cantidad, 'precio', l.precio, 'lote', (select e.lote from public.alm_existencias e where e.bodega_id = p_bodega and e.producto_id = l.producto_id and e.cantidad > 0 and nullif(btrim(l.lote), '') is not null and upper(e.lote) = upper(btrim(l.lote)) limit 1)) order by l.linea) from public.factura_venta_lineas l where l.factura_id = p_id and l.producto_id is not null and l.cantidad > 0));
  elsif p_origen = 'ENVÍO' then
    select * into c from public.envios_venta where id = p_id and localidad_id = p_loc; if c.id is null or c.estado = 'ANULADO' then raise exception 'El envío no existe o está anulado.'; end if;
    j := jsonb_build_object('cliente_id', c.cliente_id, 'tercero', c.nombre, 'referencia', 'Envío ' || c.numero, 'direccion', c.direccion, 'contacto', c.contacto, 'telefono', c.telefono, 'autoriza_precio', true,
      'lineas', (select jsonb_agg(jsonb_build_object('producto_id', l.producto_id, 'descripcion', l.descripcion, 'cantidad', l.cantidad, 'precio', l.precio, 'lote', (select e.lote from public.alm_existencias e where e.bodega_id = p_bodega and e.producto_id = l.producto_id and e.cantidad > 0 and nullif(btrim(l.lote), '') is not null and upper(e.lote) = upper(btrim(l.lote)) limit 1)) order by l.linea) from public.envio_venta_lineas l where l.envio_id = p_id and l.producto_id is not null and l.cantidad > 0));
  elsif p_origen = 'IMPORTACIÓN' then
    select * into c from public.com_polizas where id = p_id and localidad_id = p_loc; if c.id is null or c.estado in ('ANULADA', 'REVERSADA') then raise exception 'La póliza de importación no está disponible.'; end if;
    j := jsonb_build_object('proveedor_id', c.proveedor_id, 'tercero', c.proveedor_nombre, 'referencia', 'Importación ' || c.numero, 'compromiso', c.fecha_llegada,
      'lineas', (select jsonb_agg(jsonb_build_object('producto_id', l.producto_id, 'descripcion', l.descripcion, 'cantidad', l.cantidad, 'costo', l.costo_unitario_q, 'lote', l.lote, 'vence', l.fecha_vencimiento) order by l.linea) from public.com_poliza_lineas l where l.poliza_id = p_id and l.producto_id is not null and l.cantidad > 0));
  elsif p_origen in ('TRASLADO', 'DESPACHO') then
    select * into c from public.documentos_inventario where id = p_id and localidad_id = p_loc and tipo = p_origen; if c.id is null or c.estado = 'ANULADO' then raise exception 'El documento de Inventarios no existe o está anulado.'; end if;
    if p_bodega not in (c.bodega_id, coalesce(c.bodega_destino_id, c.bodega_id)) then raise exception 'Elige la bodega de origen o la de destino del documento.'; end if;
    j := jsonb_build_object('tercero', case when p_origen = 'TRASLADO' then (select nombre from public.bodegas where id = case when v_tipo = 'RECIBO' then c.bodega_id else c.bodega_destino_id end) else coalesce(c.receptor, c.descripcion, 'Despacho de inventario') end, 'referencia', initcap(p_origen) || ' ' || c.numero, 'direccion', c.direccion_entrega, 'autoriza_precio', true,
      'lineas', (select jsonb_agg(jsonb_build_object('producto_id', l.producto_id, 'cantidad', l.cantidad, 'costo', coalesce(l.costo_unitario, 0), 'lote', l.lote, 'vence', l.fecha_vencimiento) order by l.linea) from public.documento_inventario_lineas l where l.documento_id = p_id and l.cantidad > 0));
  elsif p_origen in ('RECIBO', 'RECOLECCIÓN') then
    select * into c from public.alm_documentos where id = p_id and localidad_id = p_loc and tipo = p_origen and estado <> 'ANULADO'; if c.id is null then raise exception 'El documento de origen no existe.'; end if;
    j := jsonb_build_object('cliente_id', c.cliente_id, 'tercero', c.tercero, 'referencia', initcap(p_origen) || ' ' || c.numero, 'direccion', case when p_origen = 'RECIBO' then c.direccion end, 'contacto', c.contacto, 'telefono', c.telefono, 'autoriza_precio', true, 'ejemplo', c.ejemplo,
      'lineas', (select jsonb_agg(jsonb_build_object('producto_id', l.producto_id, 'descripcion', l.descripcion, 'cantidad', case when p_origen = 'RECIBO' then l.hecha else l.cantidad end, 'lote', l.lote, 'serie', l.serie, 'vence', l.vence, 'bultos', l.bultos, 'peso', l.peso, 'precio', l.precio, 'costo', l.costo) order by l.linea) from public.alm_lineas l where l.documento_id = p_id and l.producto_id is not null and (p_origen <> 'RECIBO' or l.hecha > 0)));
  else raise exception 'Elige de dónde se crea.'; end if;
  if j->'lineas' is null or jsonb_typeof(j->'lineas') = 'null' then raise exception 'No hay líneas con producto del catálogo por cargar.'; end if;
  v := public.alm_doc_guardar_int(j || jsonb_build_object('localidad_id', p_loc, 'tipo', v_tipo, 'bodega_id', p_bodega, 'origen', p_origen, 'origen_id', p_id));
  perform public.alm_evento_int(v, case v_tipo when 'RECIBO' then 'Entrante anunciado' else 'Orden registrada' end, j->>'referencia', case v_tipo when 'RECIBO' then 'recibo' else 'orden' end);
  if v_tipo = 'ORDEN' and (public.alm_param_int(p_loc)).asignar_auto then perform public.alm_asignar_int(v); end if; return v;
end $f$;
create or replace function public.alm_contabilizar_int(p_loc bigint, p_origen text, p_ref bigint) returns bigint language plpgsql security definer set search_path = '' as $f$
declare q public.alm_parametros := public.alm_param_int(p_loc); c public.alm_cobros; g public.alm_pagos; j jsonb; f date; v_t text; v_d text; v_falta text; v bigint; v_tot numeric; v_iva numeric;
begin
  v := public.salud_partida_vigente(p_loc, p_origen, p_ref); if v is not null then return v; end if;
  if p_origen = 'COBRO DE ALMACÉN' then
    select * into c from public.alm_cobros where id = p_ref and localidad_id = p_loc; if c.id is null or c.estado = 'ANULADO' or c.ejemplo or c.factura_id is not null then return null; end if; f := c.fecha; v_t := 'PD'; v_d := 'SERVICIOS DE ALMACÉN · COBRO ' || c.numero || ' · ' || (select nombre from public.clientes where id = c.cliente_id); v_tot := round(c.total * c.tipo_cambio, 2); v_iva := round(c.iva * c.tipo_cambio, 2);
    j := jsonb_build_array(jsonb_build_object('k', 'CLIENTES', 'debe', v_tot), jsonb_build_object('k', 'INGRESOS', 'haber', v_tot - v_iva), jsonb_build_object('k', 'IVA', 'haber', v_iva));
  else
    select * into g from public.alm_pagos where id = p_ref and localidad_id = p_loc; select * into c from public.alm_cobros where id = g.cobro_id; if g.id is null or g.estado <> 'CONFIRMADO' or g.ejemplo or c.factura_id is not null then return null; end if; f := g.fecha; v_t := 'PI'; v_tot := round(g.valor * c.tipo_cambio, 2); v_d := 'PAGO DEL COBRO DE ALMACÉN ' || c.numero || ' · ' || (select nombre from public.clientes where id = c.cliente_id) || coalesce(' · ' || g.referencia, '');
    j := jsonb_build_array(jsonb_build_object('k', case when g.forma = 'EFECTIVO' then 'CAJA' else 'BANCO' end, 'debe', v_tot), jsonb_build_object('k', 'CLIENTES', 'haber', v_tot));
  end if;
  select string_agg(x->>'k', ', ') into v_falta from jsonb_array_elements(j) x where coalesce((x->>'debe')::numeric, (x->>'haber')::numeric, 0) > 0 and nullif(btrim(q.cuentas->>(x->>'k')), '') is null; if v_falta is not null then raise exception 'Falta la cuenta contable de: %. Asígnala en «Parámetros del almacén».', v_falta; end if;
  if public.periodo_cerrado(p_loc, extract(year from f)::integer, extract(month from f)::integer) then raise exception 'El mes %/% está cerrado en Contabilidad.', extract(month from f), extract(year from f); end if;
  select jsonb_agg(jsonb_build_object('cuenta', q.cuentas->>(x->>'k'), 'concepto', v_d, 'debe', coalesce((x->>'debe')::numeric, 0), 'haber', coalesce((x->>'haber')::numeric, 0))) into j from jsonb_array_elements(j) x;
  return public.con_generar_partida_int(p_loc, extract(year from f)::integer, extract(month from f)::integer, v_t, v_d, j, p_origen, p_ref, v_tot, (f + time '12:00') at time zone 'America/Guatemala', 'PARTIDA DEL MES', null, null);
end $f$;
create or replace function public.alm_cobro_recalcular_int(p_id bigint) returns void language sql security definer set search_path = '' as $f$ update public.alm_cobros c set pagado = x.p, estado = case when x.p >= c.total then 'PAGADO' else 'EMITIDO' end from (select coalesce(sum(valor), 0) p from public.alm_pagos where cobro_id = p_id and estado = 'CONFIRMADO') x where c.id = p_id and c.estado <> 'ANULADO' and c.factura_id is null $f$;
create or replace function public.alm_pago_banco_int(p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare g public.alm_pagos; c public.alm_cobros; v_q numeric; v_m bigint; v_propio boolean := true; v_tipo text;
begin
  select * into g from public.alm_pagos where id = p_id; if g.forma = 'EFECTIVO' or g.ejemplo or g.movimiento_id is not null or g.estado <> 'CONFIRMADO' then return; end if; select * into c from public.alm_cobros where id = g.cobro_id;
  if g.cuenta_bancaria_id is null or not exists (select 1 from public.cuentas_bancarias where id = g.cuenta_bancaria_id and localidad_id = g.localidad_id) then raise exception 'Elige la cuenta bancaria donde entró el pago.'; end if; if nullif(btrim(g.referencia), '') is null then raise exception 'Escribe el número del depósito o de la transferencia.'; end if;
  v_q := case (select moneda_id from public.cuentas_bancarias where id = g.cuenta_bancaria_id) when c.moneda_id then g.valor else round(g.valor * c.tipo_cambio, 2) end; if not exists (select 1 from public.cuentas_bancarias b join public.monedas m on m.id = b.moneda_id where b.id = g.cuenta_bancaria_id and (m.id = c.moneda_id or m.iso = 'GTQ')) then raise exception 'La cuenta bancaria es de otra moneda: elige una en quetzales o en la moneda del cobro.'; end if; v_tipo := case when g.forma in ('DEPÓSITO', 'CHEQUE') then 'DEPOSITO' else 'NOTA_CREDITO' end;
  select m.id into v_m from public.movimientos_bancarios m where m.cuenta_bancaria_id = g.cuenta_bancaria_id and m.estado = 'ACTIVO' and m.tipo in ('DEPOSITO', 'NOTA_CREDITO') and upper(btrim(m.numero_documento)) = upper(btrim(g.referencia)) and abs(m.valor - v_q) < 0.005 and not exists (select 1 from public.alm_pagos z where z.movimiento_id = m.id and z.estado <> 'ANULADO') order by m.id limit 1;
  if v_m is not null then v_propio := false; else v_m := public.lot_movimiento_int(g.localidad_id, g.cuenta_bancaria_id, v_tipo, g.referencia, g.fecha, v_q, 'PAGO DEL COBRO DE ALMACÉN ' || c.numero, null, (select nombre from public.clientes where id = c.cliente_id)); end if;
  update public.alm_pagos set movimiento_id = v_m, movimiento_propio = v_propio where id = g.id;
end $f$;
create or replace function public.alm_pago_guardar(p_cobro bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.alm_cobros; v bigint;
begin
  select * into c from public.alm_cobros where id = p_cobro; perform public.alm_opera_int(c.localidad_id); select * into c from public.alm_cobros where id = p_cobro; if c.estado <> 'EMITIDO' then raise exception 'El cobro % está %.', c.numero, lower(c.estado); end if; if c.factura_id is not null then raise exception 'Este cobro ya se facturó: registra el pago con un recibo en Facturación.'; end if; if (p->>'valor')::numeric > c.total - c.pagado then raise exception 'El pago supera el saldo de %.', c.total - c.pagado; end if; if (p->>'fecha')::date < c.fecha then raise exception 'El pago no puede ser antes del cobro.'; end if;
  insert into public.alm_pagos (organizacion_id, localidad_id, cobro_id, fecha, forma, referencia, valor, cuenta_bancaria_id, ejemplo) values (c.organizacion_id, c.localidad_id, c.id, (p->>'fecha')::date, p->>'forma', nullif(left(btrim(p->>'referencia'), 100), ''), (p->>'valor')::numeric, case when p->>'forma' <> 'EFECTIVO' then (p->>'cuenta_bancaria_id')::bigint end, c.ejemplo) returning id into v; perform public.alm_pago_banco_int(v);
  perform public.alm_cobro_recalcular_int(c.id); if (public.alm_param_int(c.localidad_id)).contabilizar_auto and not c.ejemplo then perform public.alm_contabilizar_int(c.localidad_id, 'PAGO DE ALMACÉN', v); end if;
end $f$;
create or replace function public.alm_pago_estado(p_id bigint, p_estado text, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare g public.alm_pagos; c public.alm_cobros;
begin
  select * into g from public.alm_pagos where id = p_id; perform public.alm_opera_int(g.localidad_id); select * into c from public.alm_cobros where id = g.cobro_id;
  if p_estado = 'CONFIRMADO' then if g.estado <> 'INFORMADO' then raise exception 'El pago ya está %.', lower(g.estado); end if; if c.factura_id is not null then raise exception 'Este cobro ya se facturó: registra el pago con un recibo en Facturación.'; end if; if g.valor > c.total - c.pagado then raise exception 'El pago supera el saldo del cobro.'; end if; update public.alm_pagos set estado = 'CONFIRMADO' where id = g.id; perform public.alm_pago_banco_int(g.id); if (public.alm_param_int(c.localidad_id)).contabilizar_auto and not c.ejemplo then perform public.alm_contabilizar_int(c.localidad_id, 'PAGO DE ALMACÉN', g.id); end if;
  elsif p_estado = 'ANULADO' then if g.estado = 'ANULADO' then raise exception 'El pago ya está anulado.'; end if; if nullif(btrim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if; if public.salud_partida_vigente(g.localidad_id, 'PAGO DE ALMACÉN', g.id) is not null then perform public.salud_descontabilizar_int(g.localidad_id, 'PAGO DE ALMACÉN', g.id, 'SE ANULÓ EL PAGO'); end if; if g.movimiento_id is not null and g.movimiento_propio then perform public.lot_movimiento_anular_int(g.movimiento_id, p_motivo); end if; update public.alm_pagos set estado = 'ANULADO', motivo = left(p_motivo, 300) where id = g.id;
  else raise exception 'Acción no válida.'; end if; perform public.alm_cobro_recalcular_int(c.id);
end $f$;
create or replace function public.alm_cobro_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.alm_cobros;
begin
  select * into c from public.alm_cobros where id = p_id; perform public.alm_opera_int(c.localidad_id); if c.estado = 'ANULADO' then raise exception 'El cobro ya está anulado.'; end if; if nullif(btrim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if; if c.factura_id is not null then raise exception 'El cobro está enlazado a una factura: anula la factura o quita el enlace primero.'; end if; if exists (select 1 from public.alm_pagos where cobro_id = p_id and estado <> 'ANULADO') then raise exception 'El cobro tiene pagos: anúlalos primero.'; end if;
  if public.salud_partida_vigente(c.localidad_id, 'COBRO DE ALMACÉN', c.id) is not null then perform public.salud_descontabilizar_int(c.localidad_id, 'COBRO DE ALMACÉN', c.id, 'SE ANULÓ EL COBRO'); end if;
  update public.alm_cobros set estado = 'ANULADO', motivo = left(p_motivo, 300) where id = p_id; update public.alm_cargos set estado = 'PENDIENTE', cobro_id = null where cobro_id = p_id;
end $f$;

-- El avance de la orden de salida se ve en «Despachos» de Facturación.
create or replace function public.alm_seguir_factura_int() returns trigger language plpgsql security definer set search_path = '' as $f$
begin
  if new.tipo = 'ORDEN' and new.origen = 'FACTURA' and not new.ejemplo and new.estado in ('DESPACHADA', 'ENTREGADA') and new.estado is distinct from old.estado then
    update public.facturas_venta set estado_despacho = case new.estado when 'ENTREGADA' then 'ENTREGADO' else 'DESPACHADO' end, despachado_por = coalesce(despachado_por, public.alm_quien()), despachado_en = coalesce(despachado_en, now()),
      entregado_por = case when new.estado = 'ENTREGADA' then public.alm_quien() else entregado_por end, entregado_en = case when new.estado = 'ENTREGADA' then now() else entregado_en end where id = new.origen_id and estado = 'FACTURADA';
  end if; return null;
end $f$;
drop trigger if exists alm_documentos_factura on public.alm_documentos; create trigger alm_documentos_factura after update of estado on public.alm_documentos for each row execute function public.alm_seguir_factura_int();
-- El saldo del cobro facturado es el de su factura; si la factura se anula, el cobro vuelve a quedar por facturar.
create or replace function public.alm_factura_cobro_int() returns trigger language plpgsql security definer set search_path = '' as $f$
begin
  if new.estado = 'ANULADA' then update public.alm_cobros set factura_id = null, factura = null, pagado = 0, estado = 'EMITIDO' where factura_id = new.id and estado <> 'ANULADO';
  else update public.alm_cobros c set pagado = round(c.total * (1 - coalesce(new.saldo, 0) / nullif(new.total, 0)), 2), estado = case when coalesce(new.saldo, 0) < 0.005 then 'PAGADO' else 'EMITIDO' end where c.factura_id = new.id and c.estado <> 'ANULADO'; end if; return null;
end $f$;
drop trigger if exists alm_factura_cobro on public.facturas_venta; create trigger alm_factura_cobro after update of estado, saldo, total on public.facturas_venta for each row when (new.estado is distinct from old.estado or new.saldo is distinct from old.saldo or new.total is distinct from old.total) execute function public.alm_factura_cobro_int();
create or replace function public.alm_cobro_enlazar(p_id bigint, p_factura bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.alm_cobros; f public.facturas_venta; v_q numeric;
begin
  select * into c from public.alm_cobros where id = p_id; perform public.alm_opera_int(c.localidad_id); select * into c from public.alm_cobros where id = p_id for update;
  if c.ejemplo then raise exception 'Los datos de prueba no se enlazan con documentos reales.'; end if; if c.estado = 'ANULADO' then raise exception 'El cobro está anulado.'; end if; if c.factura_id is not null then raise exception 'El cobro ya tiene factura.'; end if;
  if exists (select 1 from public.alm_pagos where cobro_id = c.id and estado <> 'ANULADO') then raise exception 'El cobro ya tiene pagos: anúlalos y regístralos con un recibo en Facturación.'; end if;
  select * into f from public.facturas_venta where id = p_factura and localidad_id = c.localidad_id; if f.id is null or f.estado <> 'FACTURADA' then raise exception 'La factura no existe o está anulada.'; end if;
  if f.cliente_id is distinct from c.cliente_id then raise exception 'La factura es de otro cliente.'; end if; if exists (select 1 from public.alm_cobros where factura_id = f.id) then raise exception 'La factura ya está enlazada a otro cobro.'; end if;
  v_q := round(c.total * c.tipo_cambio, 2); if abs(f.total - v_q) > 1 and abs(coalesce(f.total_mi, 0) - c.total) > 1 then raise exception 'La factura es de % y el cobro de %: no es el mismo valor.', f.total, v_q; end if;
  if public.salud_partida_vigente(c.localidad_id, 'COBRO DE ALMACÉN', c.id) is not null then perform public.salud_descontabilizar_int(c.localidad_id, 'COBRO DE ALMACÉN', c.id, 'LO CONTABILIZA LA FACTURA'); end if;
  update public.alm_cobros set factura_id = f.id, factura = left(coalesce(nullif(concat_ws('-', f.serie, f.numero_dte), ''), 'No. ' || f.numero), 80), pagado = round(total * (1 - coalesce(f.saldo, 0) / nullif(f.total, 0)), 2), estado = case when coalesce(f.saldo, 0) < 0.005 then 'PAGADO' else 'EMITIDO' end where id = c.id;
end $f$;
-- Confirma un pago que informó el cliente, con la cuenta bancaria donde entró.
create or replace function public.alm_pago_confirmar(p_id bigint, p_cuenta bigint) returns void language plpgsql security definer set search_path = '' as $f$
begin
  perform public.alm_opera_int((select localidad_id from public.alm_pagos where id = p_id)); update public.alm_pagos set cuenta_bancaria_id = case when forma = 'EFECTIVO' or ejemplo then null else p_cuenta end where id = p_id and estado = 'INFORMADO';
  perform public.alm_pago_estado(p_id, 'CONFIRMADO', null);
end $f$;
create or replace function public.alm_cobro_desenlazar(p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$
begin perform public.alm_opera_int((select localidad_id from public.alm_cobros where id = p_id)); update public.alm_cobros set factura_id = null, factura = null, pagado = 0, estado = 'EMITIDO' where id = p_id and factura_id is not null; if not found then raise exception 'El cobro no está enlazado a una factura.'; end if; end $f$;
-- Facturas del mismo cliente y valor que pueden ser la de un cobro.
create or replace function public.alm_cobro_facturas(p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare c public.alm_cobros;
begin
  select * into c from public.alm_cobros where id = p_id; if c.id is null or not (c.organizacion_id = any (public.alm_organizaciones())) then raise exception 'No tienes acceso a los almacenes de esta empresa.' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'numero', coalesce(nullif(concat_ws('-', f.serie, f.numero_dte), ''), 'No. ' || f.numero), 'fecha', (f.fecha_emision at time zone 'America/Guatemala')::date, 'total', f.total) order by f.fecha_emision desc) from public.facturas_venta f
    where f.localidad_id = c.localidad_id and f.cliente_id = c.cliente_id and f.estado = 'FACTURADA' and f.fecha_emision >= c.fecha - 60 and (abs(f.total - round(c.total * c.tipo_cambio, 2)) <= 1 or abs(coalesce(f.total_mi, 0) - c.total) <= 1) and not exists (select 1 from public.alm_cobros z where z.factura_id = f.id)), '[]');
end $f$;
-- Diferencias de un conteo aplicado: se dejan como ajustes registrados en Inventarios, para que los opere quien corresponde.
create or replace function public.alm_conteo_ajuste(p_id bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare c public.alm_conteos; v_org bigint; v_mot bigint; v_dir text; v bigint; n integer := 0;
begin
  select * into c from public.alm_conteos where id = p_id; v_org := public.alm_opera_int(c.localidad_id); if c.ejemplo then raise exception 'Los datos de prueba no llegan al inventario general.'; end if; if c.estado <> 'APLICADO' then raise exception 'Aplica primero el conteo %.', c.numero; end if;
  if exists (select 1 from public.documentos_inventario where localidad_id = c.localidad_id and tipo = 'AJUSTE PRODUCTO' and descripcion = 'DIFERENCIAS DEL CONTEO DE ALMACÉN ' || c.numero and estado <> 'ANULADO') then raise exception 'El conteo % ya tiene su ajuste en Inventarios.', c.numero; end if;
  select id into v_mot from public.motivos_ajuste where organizacion_id = v_org and activo order by (upper(nombre) = 'TOMA FÍSICA') desc, (upper(nombre) like '%CUADRE%') desc, id limit 1; if v_mot is null then raise exception 'Crea primero un motivo de ajuste en Inventarios.'; end if;
  foreach v_dir in array array['AÑADIR', 'DISMINUIR'] loop
    if not exists (select 1 from public.alm_conteo_lineas l join public.alm_existencias e on e.id = l.existencia_id where l.conteo_id = c.id and e.cliente_id is null and not e.ejemplo and (case when v_dir = 'AÑADIR' then l.diferencia else -l.diferencia end) > 0) then continue; end if;
    insert into public.documentos_inventario (organizacion_id, localidad_id, tipo, numero, bodega_id, motivo_id, direccion, descripcion) values (v_org, c.localidad_id, 'AJUSTE PRODUCTO', 0, c.bodega_id, v_mot, v_dir, 'DIFERENCIAS DEL CONTEO DE ALMACÉN ' || c.numero) returning id into v;
    insert into public.documento_inventario_lineas (documento_id, linea, producto_id, lote, fecha_vencimiento, cantidad, costo_unitario)
    select v, row_number() over (order by x.producto_id, x.lote), x.producto_id, x.lote, x.vence, x.q, coalesce(z.precio_costo, 0) from (select l.producto_id, nullif(l.lote, '') lote, min(e.vence) vence, sum(abs(l.diferencia)) q from public.alm_conteo_lineas l join public.alm_existencias e on e.id = l.existencia_id
      where l.conteo_id = c.id and e.cliente_id is null and not e.ejemplo and (case when v_dir = 'AÑADIR' then l.diferencia else -l.diferencia end) > 0 group by 1, 2) x join public.productos z on z.id = x.producto_id; n := n + 1;
  end loop; if n = 0 then raise exception 'El conteo % no tiene diferencias de mercadería propia.', c.numero; end if; return n;
end $f$;
create or replace function public.alm_equipo_guardar(p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare v_loc bigint := (p->>'localidad_id')::bigint; v_org bigint := public.alm_opera_int(v_loc);
begin
  if not exists (select 1 from public.bodegas where id = (p->>'bodega_id')::bigint and localidad_id = v_loc) then raise exception 'Elige la bodega.'; end if; if not exists (select 1 from public.af_activos where id = (p->>'activo_id')::bigint and localidad_id = v_loc and estado <> 'DADO DE BAJA') then raise exception 'Elige un activo fijo vigente de esta empresa.'; end if;
  insert into public.alm_equipos (organizacion_id, localidad_id, bodega_id, activo_id, uso, observaciones) values (v_org, v_loc, (p->>'bodega_id')::bigint, (p->>'activo_id')::bigint, p->>'uso', nullif(left(btrim(p->>'observaciones'), 300), ''))
  on conflict (activo_id) do update set bodega_id = excluded.bodega_id, uso = excluded.uso, observaciones = excluded.observaciones, activo = true, ejemplo = false;
end $f$;
create or replace function public.alm_equipo_quitar(p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$ begin perform public.alm_opera_int((select localidad_id from public.alm_equipos where id = p_id)); update public.alm_equipos set activo = false where id = p_id; end $f$;

-- ---------- 3. Consultas del módulo y saldos por cobrar en el sistema financiero ----------
create or replace function public.alm_datos(p_loc bigint, p_que text, p jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); v_bod bigint := (p->>'bodega_id')::bigint; v_d date := (p->>'desde')::date; v_h date := (p->>'hasta')::date; v_id bigint := (p->>'id')::bigint; v jsonb;
begin
  if v_org is null or not (v_org = any (public.alm_organizaciones())) then raise exception 'No tienes acceso a los almacenes de esta empresa.' using errcode = '42501'; end if;
  if p_que = 'base' then
    return jsonb_build_object(
      'bodegas', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'codigo', b.codigo, 'nombre', b.nombre, 'ubicaciones', (select count(*) from public.alm_ubicaciones u where u.bodega_id = b.id and u.activo)) order by b.codigo) from public.bodegas b where b.localidad_id = p_loc and b.estado = 'ACTIVO'), '[]'),
      'monedas', (select jsonb_agg(jsonb_build_object('id', m.id, 'nombre', m.nombre, 'simbolo', m.simbolo, 'iso', m.iso, 'cambio', case when m.iso = 'GTQ' then 1 else (select x.valor_venta from public.tipos_cambio x where x.moneda_id = m.id order by x.fecha desc limit 1) end) order by m.id) from public.monedas m where m.activo),
      'parametros', (select to_jsonb(q) from public.alm_parametros q where q.localidad_id = p_loc),
      'personas', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre) order by x.nombre) from public.perfiles x where x.activo and x.organizacion_id = v_org), '[]'), 'yo', (select auth.uid()));
  elsif p_que = 'catalogo' then
    return jsonb_build_object(
      'productos', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'codigo', coalesce(x.codigo_producto, x.codigo::text), 'nombre', x.nombre, 'barras', x.codigo_barras, 'clasificacion_id', x.clasificacion_id) order by x.nombre, x.id) from public.productos x where x.localidad_id = p_loc and x.estado <> 'INACTIVO'), '[]'),
      'clientes', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'codigo', x.codigo, 'nombre', x.nombre, 'direccion', coalesce(x.direccion_envio, x.direccion), 'contacto', x.contacto, 'telefono', x.telefono) order by x.nombre, x.id) from public.clientes x where x.localidad_id = p_loc and x.estado <> 'INACTIVO'), '[]'),
      'proveedores', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'codigo', x.codigo, 'nombre', x.nombre_comercial) order by x.nombre_comercial, x.id) from public.proveedores x where x.localidad_id = p_loc and x.estado <> 'INACTIVO'), '[]'),
      'clasificaciones', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nombre', x.nombre) order by x.nombre) from public.clasificaciones_producto x where x.id in (select z.clasificacion_id from public.productos z where z.localidad_id = p_loc)), '[]'));
  elsif p_que = 'ubicaciones' then
    return coalesce((select jsonb_agg(to_jsonb(u) || jsonb_build_object('bodega', b.nombre, 'unidades', coalesce(x.q, 0), 'articulos', coalesce(x.n, 0), 'kg', coalesce(x.kg, 0), 'm3', coalesce(x.m3, 0)) order by b.codigo, u.secuencia, u.codigo) from public.alm_ubicaciones u join public.bodegas b on b.id = u.bodega_id
      left join lateral (select sum(e.cantidad) q, count(distinct e.producto_id) n, sum(e.cantidad * a.peso) kg, sum(e.cantidad * a.largo * a.ancho * a.alto) / 1000000 m3 from public.alm_existencias e left join public.alm_articulos a on a.localidad_id = e.localidad_id and a.producto_id = e.producto_id where e.ubicacion_id = u.id and e.cantidad > 0) x on true
      where u.localidad_id = p_loc and (v_bod is null or u.bodega_id = v_bod)), '[]');
  elsif p_que = 'articulos' then
    return coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('codigo', coalesce(x.codigo_producto, x.codigo::text), 'nombre', x.nombre, 'barras', x.codigo_barras, 'ubicacion', u.codigo, 'existencia', coalesce(z.q, 0), 'libre', coalesce(z.l, 0), 'costo', coalesce(z.c, 0), 'por_recibir', coalesce(r.q, 0), 'pendiente', coalesce(s.q, 0)) order by x.nombre, a.id)
      from public.alm_articulos a join public.productos x on x.id = a.producto_id left join public.alm_ubicaciones u on u.id = a.ubicacion_id
      left join lateral (select sum(e.cantidad) q, sum(e.cantidad - e.reservada) l, sum(e.cantidad * e.costo) / nullif(sum(e.cantidad), 0) c from public.alm_existencias e where e.localidad_id = p_loc and e.producto_id = a.producto_id and e.cantidad > 0) z on true
      left join lateral (select sum(greatest(0, l.cantidad - l.hecha)) q from public.alm_lineas l join public.alm_documentos d on d.id = l.documento_id where l.producto_id = a.producto_id and d.localidad_id = p_loc and d.tipo = 'RECIBO' and d.estado in ('ESPERADO', 'PARCIAL')) r on true
      left join lateral (select sum(greatest(0, l.cantidad - l.hecha - l.asignada)) q from public.alm_lineas l join public.alm_documentos d on d.id = l.documento_id where l.producto_id = a.producto_id and d.localidad_id = p_loc and d.tipo = 'ORDEN' and d.estado in ('PENDIENTE', 'ASIGNADA', 'RECOLECTADA')) s on true
      where a.localidad_id = p_loc), '[]');
  elsif p_que = 'reglas' then
    return coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('cliente', c.nombre, 'producto', x.nombre, 'clasificacion', k.nombre, 'ubicacion', u.codigo) order by r.tipo desc, r.prioridad, r.id) from public.alm_reglas r left join public.clientes c on c.id = r.cliente_id left join public.productos x on x.id = r.producto_id left join public.clasificaciones_producto k on k.id = r.clasificacion_id left join public.alm_ubicaciones u on u.id = r.ubicacion_id where r.localidad_id = p_loc), '[]');
  elsif p_que = 'tarifas' then
    return coalesce((select jsonb_agg(to_jsonb(t) || jsonb_build_object('cliente', c.nombre, 'simbolo', m.simbolo) order by t.concepto, c.nombre nulls first, t.id) from public.alm_tarifas t left join public.clientes c on c.id = t.cliente_id join public.monedas m on m.id = t.moneda_id where t.localidad_id = p_loc), '[]');
  elsif p_que = 'documentos' then
    return coalesce((select jsonb_agg(to_jsonb(d) - 'firma' || jsonb_build_object('con_firma', d.firma is not null, 'bodega', b.nombre, 'cliente', c.nombre, 'proveedor', w.nombre_comercial, 'simbolo', m.simbolo, 'iso', m.iso, 'embarque', g.numero, 'adjuntos', (select count(*) from public.alm_adjuntos a where a.documento_id = d.id),
        'lineas', coalesce((select jsonb_agg(to_jsonb(l) || jsonb_build_object('codigo', coalesce(x.codigo_producto, x.codigo::text), 'barras', x.codigo_barras, 'lote_req', coalesce(a.control_lote, false), 'serie_req', coalesce(a.control_serie, false), 'vence_req', coalesce(a.control_vence, false), 'u_peso', a.peso, 'u_m3', a.largo * a.ancho * a.alto / 1000000) order by l.linea) from public.alm_lineas l left join public.productos x on x.id = l.producto_id left join public.alm_articulos a on a.localidad_id = p_loc and a.producto_id = l.producto_id where l.documento_id = d.id), '[]'),
        'ordenes', case when d.tipo = 'EMBARQUE' then coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'numero', o.numero, 'estado', o.estado, 'tercero', o.tercero, 'direccion', o.direccion, 'total', o.total, 'unidades', (select sum(l.cantidad) from public.alm_lineas l where l.documento_id = o.id), 'kg', (select sum(l.cantidad * coalesce(a.peso, 0)) from public.alm_lineas l left join public.alm_articulos a on a.localidad_id = p_loc and a.producto_id = l.producto_id where l.documento_id = o.id), 'm3', (select sum(l.cantidad * coalesce(a.largo * a.ancho * a.alto, 0)) / 1000000 from public.alm_lineas l left join public.alm_articulos a on a.localidad_id = p_loc and a.producto_id = l.producto_id where l.documento_id = o.id)) order by o.numero) from public.alm_documentos o where o.embarque_id = d.id), '[]') end) order by d.fecha desc, d.numero desc)
      from public.alm_documentos d join public.bodegas b on b.id = d.bodega_id left join public.clientes c on c.id = d.cliente_id left join public.proveedores w on w.id = d.proveedor_id left join public.monedas m on m.id = d.moneda_id left join public.alm_documentos g on g.id = d.embarque_id
      where d.localidad_id = p_loc and d.tipo = p->>'tipo' and (v_bod is null or d.bodega_id = v_bod) and (d.fecha between v_d and v_h or d.estado in ('ESPERADO', 'PARCIAL', 'PENDIENTE', 'PROGRAMADA', 'ASIGNADA', 'RECOLECTADA', 'DESPACHADA', 'ABIERTO', 'EN RUTA'))), '[]');
  elsif p_que = 'por-crear' then
    return jsonb_build_object(
      'compras', coalesce((select jsonb_agg(x order by x.fecha desc, x.id desc) from (select o.id, o.folio numero, o.fecha, o.fecha_entrega, w.nombre_comercial tercero, o.estado, sum(l.saldo) unidades, count(*) lineas from public.ordenes_compra o join public.orden_lineas_saldo l on l.orden_id = o.id and l.aprueba and l.saldo > 0 join public.proveedores w on w.id = o.proveedor_id where o.localidad_id = p_loc and o.estado in ('APROBADA', 'AUTORIZADA', 'RECIBIDA PARCIAL') and not exists (select 1 from public.alm_documentos d where d.origen = 'ORDEN DE COMPRA' and d.origen_id = o.id and not d.ejemplo and d.estado in ('ESPERADO', 'PARCIAL')) group by o.id, w.nombre_comercial order by o.id desc limit 200) x), '[]'),
      'cotizaciones', coalesce((select jsonb_agg(x order by x.fecha desc, x.id desc) from (select o.id, o.numero, o.fecha, o.nombre tercero, o.estado, o.total, (select sum(l.cantidad) from public.cotizacion_venta_lineas l where l.cotizacion_id = o.id and l.producto_id is not null) unidades from public.cotizaciones_venta o where o.localidad_id = p_loc and o.estado in ('ENVIADA', 'ACEPTADA', 'CONVERTIDA') and not exists (select 1 from public.alm_documentos d where d.origen = 'COTIZACIÓN' and d.origen_id = o.id and not d.ejemplo and d.estado <> 'ANULADO') order by o.id desc limit 200) x where x.unidades > 0), '[]'));
  elsif p_que = 'existencias' then
    return coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'producto_id', e.producto_id, 'codigo', coalesce(x.codigo_producto, x.codigo::text), 'nombre', x.nombre, 'barras', x.codigo_barras, 'bodega_id', e.bodega_id, 'bodega', b.nombre, 'ubicacion_id', e.ubicacion_id, 'ubicacion', u.codigo, 'zona', u.zona, 'cliente_id', e.cliente_id, 'cliente', c.nombre, 'lote', e.lote, 'serie', e.serie, 'vence', e.vence, 'paleta', e.paleta, 'cantidad', e.cantidad, 'reservada', e.reservada, 'costo', e.costo, 'ingreso', e.ingreso, 'recibo', r.numero) order by x.nombre, e.vence nulls last, u.secuencia, e.id)
      from public.alm_existencias e join public.productos x on x.id = e.producto_id join public.alm_ubicaciones u on u.id = e.ubicacion_id join public.bodegas b on b.id = e.bodega_id left join public.clientes c on c.id = e.cliente_id left join public.alm_documentos r on r.id = e.recibo_id where e.localidad_id = p_loc and e.cantidad > 0 and (v_bod is null or e.bodega_id = v_bod)), '[]');
  elsif p_que = 'tareas' then
    return coalesce((select jsonb_agg(to_jsonb(t) || jsonb_build_object('codigo', coalesce(x.codigo_producto, x.codigo::text), 'producto', x.nombre, 'barras', x.codigo_barras, 'desde', u.codigo, 'hacia', h.codigo, 'bodega', b.nombre, 'documento', d.numero, 'documento_tipo', d.tipo, 'tercero', d.tercero, 'direccion', d.direccion, 'telefono', d.telefono, 'contacto', d.contacto, 'compromiso', d.compromiso, 'observaciones', d.observaciones) order by t.prioridad, t.tipo, t.secuencia, t.id)
      from public.alm_tareas t join public.bodegas b on b.id = t.bodega_id left join public.productos x on x.id = t.producto_id left join public.alm_ubicaciones u on u.id = t.desde_id left join public.alm_ubicaciones h on h.id = t.hacia_id left join public.alm_documentos d on d.id = t.documento_id
      where t.localidad_id = p_loc and (v_bod is null or t.bodega_id = v_bod) and (t.estado = 'PENDIENTE' or (t.estado = 'HECHA' and (t.hecha_en at time zone 'America/Guatemala')::date between v_d and v_h))), '[]');
  elsif p_que = 'movimientos' then
    return coalesce((select jsonb_agg(x order by x.fecha, x.id) from (select m.id, m.fecha, m.tipo, m.producto_id, coalesce(x.codigo_producto, x.codigo::text) codigo, x.nombre, b.nombre bodega, u.codigo ubicacion, m.cantidad, m.costo, c.nombre cliente, m.lote, m.serie, m.vence, m.paleta, d.tipo documento_tipo, d.numero documento, d.tercero, m.nota, m.usuario from public.alm_movimientos m join public.productos x on x.id = m.producto_id join public.bodegas b on b.id = m.bodega_id join public.alm_ubicaciones u on u.id = m.ubicacion_id left join public.clientes c on c.id = m.cliente_id left join public.alm_documentos d on d.id = m.documento_id
      where m.localidad_id = p_loc and (v_bod is null or m.bodega_id = v_bod) and ((p->>'busca') is not null or (m.fecha at time zone 'America/Guatemala')::date between v_d and v_h) and ((p->>'producto_id') is null or m.producto_id = (p->>'producto_id')::bigint) and ((p->>'busca') is null or upper(m.lote) = upper(p->>'busca') or upper(m.serie) = upper(p->>'busca') or upper(m.paleta) = upper(p->>'busca')) order by m.id desc limit 20000) x), '[]');
  elsif p_que = 'saldo-antes' then
    return coalesce((select jsonb_object_agg(x.producto_id, x.q) from (select m.producto_id, sum(m.cantidad) q from public.alm_movimientos m where m.localidad_id = p_loc and (v_bod is null or m.bodega_id = v_bod) and (m.fecha at time zone 'America/Guatemala')::date < v_d group by 1) x), '{}');
  elsif p_que = 'vehiculos' then
    return coalesce((select jsonb_agg(to_jsonb(w) || jsonb_build_object('bodega', b.nombre, 'ubicacion', u.codigo, 'cliente', c.nombre, 'adjuntos', (select count(*) from public.alm_adjuntos a where a.vehiculo_id = w.id)) order by w.estado, w.ingreso desc nulls last, w.id desc) from public.alm_vehiculos w join public.bodegas b on b.id = w.bodega_id left join public.alm_ubicaciones u on u.id = w.ubicacion_id left join public.clientes c on c.id = w.cliente_id where w.localidad_id = p_loc and (v_bod is null or w.bodega_id = v_bod)), '[]');
  elsif p_que = 'conteos' then
    return coalesce((select jsonb_agg(to_jsonb(k) || jsonb_build_object('bodega', b.nombre, 'lineas', (select jsonb_agg(jsonb_build_object('id', l.id, 'ubicacion', u.codigo, 'codigo', coalesce(x.codigo_producto, x.codigo::text), 'barras', x.codigo_barras, 'nombre', x.nombre, 'lote', l.lote, 'serie', l.serie, 'sistema', l.sistema, 'contada', l.contada, 'diferencia', l.diferencia, 'costo', e.costo, 'contada_por', l.contada_por) order by u.secuencia, u.codigo, x.nombre, l.id) from public.alm_conteo_lineas l join public.alm_ubicaciones u on u.id = l.ubicacion_id join public.productos x on x.id = l.producto_id join public.alm_existencias e on e.id = l.existencia_id where l.conteo_id = k.id)) order by k.numero desc) from public.alm_conteos k join public.bodegas b on b.id = k.bodega_id where k.localidad_id = p_loc and (v_bod is null or k.bodega_id = v_bod) and (k.estado = 'ABIERTO' or k.fecha between v_d and v_h)), '[]');
  elsif p_que = 'cobros' then
    return jsonb_build_object(
      'cargos', coalesce((select jsonb_agg(to_jsonb(g) || jsonb_build_object('cliente', c.nombre, 'simbolo', m.simbolo, 'documento_tipo', d.tipo, 'documento', d.numero) order by c.nombre, g.fecha, g.id) from public.alm_cargos g join public.clientes c on c.id = g.cliente_id join public.monedas m on m.id = g.moneda_id left join public.alm_documentos d on d.id = g.documento_id where g.localidad_id = p_loc and g.estado = 'PENDIENTE'), '[]'),
      'cobros', coalesce((select jsonb_agg(to_jsonb(k) || jsonb_build_object('cliente', c.nombre, 'nit', c.documento, 'direccion', c.direccion, 'correo', c.correo, 'simbolo', m.simbolo, 'iso', m.iso, 'poliza', (select z.anio || '-' || z.mes || '-' || z.numero from public.partidas z where z.id = public.salud_partida_vigente(p_loc, 'COBRO DE ALMACÉN', k.id)),
        'cargos', coalesce((select jsonb_agg(jsonb_build_object('concepto', g.concepto, 'cantidad', g.cantidad, 'tarifa', g.tarifa, 'monto', g.monto) order by g.fecha, g.id) from public.alm_cargos g where g.cobro_id = k.id), '[]'), 'pagos', coalesce((select jsonb_agg(to_jsonb(g) order by g.fecha, g.id) from public.alm_pagos g where g.cobro_id = k.id), '[]')) order by k.numero desc) from public.alm_cobros k join public.clientes c on c.id = k.cliente_id join public.monedas m on m.id = k.moneda_id where k.localidad_id = p_loc and (k.estado = 'EMITIDO' or k.fecha between v_d and v_h)), '[]'),
      'recurrentes', coalesce((select jsonb_agg(to_jsonb(r) || jsonb_build_object('cliente', c.nombre, 'simbolo', m.simbolo) order by r.activo desc, r.proxima, r.id) from public.alm_recurrentes r join public.clientes c on c.id = r.cliente_id join public.monedas m on m.id = r.moneda_id where r.localidad_id = p_loc), '[]'));
  elsif p_que = 'portales' then
    return jsonb_build_object('accesos', coalesce((select jsonb_agg(to_jsonb(t) - 'huella' || jsonb_build_object('cliente', c.nombre) order by t.activo desc, c.nombre, t.id) from public.alm_portales t join public.clientes c on c.id = t.cliente_id where t.localidad_id = p_loc), '[]'),
      'solicitudes', coalesce((select jsonb_agg(x order by x.id desc) from (select d.id, d.tipo, d.numero, d.creado_en, d.tercero, d.estado, d.compromiso, d.direccion from public.alm_documentos d where d.localidad_id = p_loc and d.origen = 'PORTAL' order by d.id desc limit 200) x), '[]'),
      'pagos', coalesce((select jsonb_agg(to_jsonb(g) || jsonb_build_object('cobro', k.numero, 'cliente', c.nombre, 'simbolo', m.simbolo) order by g.id desc) from public.alm_pagos g join public.alm_cobros k on k.id = g.cobro_id join public.clientes c on c.id = k.cliente_id join public.monedas m on m.id = k.moneda_id where g.localidad_id = p_loc and g.estado = 'INFORMADO'), '[]'),
      'avisos', coalesce((select jsonb_agg(x order by x.fecha desc) from (select e.id, e.fecha, e.titulo, e.texto, c.nombre cliente, d.tipo, d.numero from public.alm_eventos e left join public.clientes c on c.id = e.cliente_id left join public.alm_documentos d on d.id = e.documento_id where e.localidad_id = p_loc and e.visible order by e.fecha desc limit 200) x), '[]'));
  elsif p_que = 'conciliacion' then
    return coalesce((select jsonb_agg(jsonb_build_object('producto_id', x.producto_id, 'bodega', b.nombre, 'codigo', coalesce(z.codigo_producto, z.codigo::text), 'nombre', z.nombre, 'general', x.g, 'almacen', x.a, 'clientes', x.c, 'prueba', x.p, 'costo', z.precio_costo) order by abs(x.g - x.a) desc, z.nombre) from (
      select y.bodega_id, y.producto_id, sum(y.g) g, sum(y.a) a, sum(y.c) c, sum(y.p) p from (select e.bodega_id, e.producto_id, e.existencia g, 0::numeric a, 0::numeric c, 0::numeric p from public.existencias e where e.localidad_id = p_loc union all select e.bodega_id, e.producto_id, 0, case when e.cliente_id is null and not e.ejemplo then e.cantidad else 0 end, case when e.cliente_id is not null and not e.ejemplo then e.cantidad else 0 end, case when e.ejemplo then e.cantidad else 0 end from public.alm_existencias e where e.localidad_id = p_loc and e.cantidad > 0) y
      where y.bodega_id in (select u.bodega_id from public.alm_ubicaciones u where u.localidad_id = p_loc) and (v_bod is null or y.bodega_id = v_bod) group by 1, 2) x join public.productos z on z.id = x.producto_id join public.bodegas b on b.id = x.bodega_id where x.g <> 0 or x.a <> 0 or x.c <> 0 or x.p <> 0), '[]');
  elsif p_que = 'tablero' then
    select jsonb_build_object(
      'zonas', coalesce((select jsonb_agg(x) from (select u.zona, count(distinct u.id) ubicaciones, count(distinct e.ubicacion_id) ocupadas, coalesce(sum(e.cantidad), 0) unidades from public.alm_ubicaciones u left join public.alm_existencias e on e.ubicacion_id = u.id and e.cantidad > 0 where u.localidad_id = p_loc and u.activo and (v_bod is null or u.bodega_id = v_bod) group by 1) x), '[]'),
      'docs', coalesce((select jsonb_agg(x) from (select d.tipo, d.estado, count(*) n, count(*) filter (where d.compromiso < public.alm_hoy()) tarde from public.alm_documentos d where d.localidad_id = p_loc and (v_bod is null or d.bodega_id = v_bod) and d.estado in ('ESPERADO', 'PARCIAL', 'PENDIENTE', 'PROGRAMADA', 'ASIGNADA', 'RECOLECTADA', 'DESPACHADA', 'ABIERTO', 'EN RUTA') group by 1, 2) x), '[]'),
      'tareas', coalesce((select jsonb_agg(x) from (select t.tipo, count(*) filter (where t.estado = 'PENDIENTE') pendientes, count(*) filter (where t.estado = 'HECHA' and (t.hecha_en at time zone 'America/Guatemala')::date = public.alm_hoy()) hoy from public.alm_tareas t where t.localidad_id = p_loc and (v_bod is null or t.bodega_id = v_bod) group by 1) x), '[]'),
      'dias', coalesce((select jsonb_agg(x order by x.d) from (select (m.fecha at time zone 'America/Guatemala')::date d, sum(m.cantidad) filter (where m.tipo = 'RECIBO') entra, -sum(m.cantidad) filter (where m.tipo = 'DESPACHO') sale from public.alm_movimientos m where m.localidad_id = p_loc and (v_bod is null or m.bodega_id = v_bod) and m.fecha > now() - interval '15 days' group by 1) x), '[]'),
      'valor', (select coalesce(sum(e.cantidad * e.costo), 0) from public.alm_existencias e where e.localidad_id = p_loc and e.cliente_id is null and e.cantidad > 0 and (v_bod is null or e.bodega_id = v_bod)),
      'vencen', coalesce((select jsonb_agg(x order by x.vence) from (select coalesce(z.codigo_producto, z.codigo::text) codigo, z.nombre, e.lote, e.vence, sum(e.cantidad) cantidad from public.alm_existencias e join public.productos z on z.id = e.producto_id where e.localidad_id = p_loc and e.cantidad > 0 and e.vence <= public.alm_hoy() + 60 and (v_bod is null or e.bodega_id = v_bod) group by 1, 2, 3, 4 order by e.vence limit 100) x), '[]'),
      'faltantes', coalesce((select jsonb_agg(x order by x.falta desc) from (select coalesce(z.codigo_producto, z.codigo::text) codigo, z.nombre, sum(l.cantidad - l.hecha - l.asignada) falta, count(distinct d.id) ordenes, min(d.compromiso) desde from public.alm_lineas l join public.alm_documentos d on d.id = l.documento_id join public.productos z on z.id = l.producto_id where d.localidad_id = p_loc and d.tipo = 'ORDEN' and d.estado in ('PENDIENTE', 'ASIGNADA', 'RECOLECTADA') and (v_bod is null or d.bodega_id = v_bod) and l.cantidad > l.hecha + l.asignada group by 1, 2) x), '[]')) into v; return v;
  elsif p_que = 'seguimiento' then
    return jsonb_build_object('eventos', coalesce((select jsonb_agg(jsonb_build_object('fecha', e.fecha, 'titulo', e.titulo, 'texto', e.texto, 'usuario', e.usuario, 'visible', e.visible) order by e.fecha, e.id) from public.alm_eventos e where e.localidad_id = p_loc and e.documento_id = v_id), '[]'), 'firma', (select d.firma from public.alm_documentos d where d.id = v_id and d.localidad_id = p_loc),
      'adjuntos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'clase', a.clase, 'visible', a.visible, 'fecha', a.fecha, 'usuario', a.usuario, 'datos', a.datos) order by a.id) from public.alm_adjuntos a where a.localidad_id = p_loc and (a.documento_id = v_id or a.vehiculo_id = (p->>'vehiculo_id')::bigint)), '[]'));
  elsif p_que = 'productividad' then
    return coalesce((select jsonb_agg(x order by x.tareas desc) from (select t.hecha_por persona, t.tipo, count(*) tareas, sum(t.hecha) unidades, count(*) filter (where t.hecha < t.cantidad) incompletas, round(avg(extract(epoch from t.hecha_en - t.creado_en) / 60)) minutos from public.alm_tareas t where t.localidad_id = p_loc and t.estado = 'HECHA' and (v_bod is null or t.bodega_id = v_bod) and (t.hecha_en at time zone 'America/Guatemala')::date between v_d and v_h group by 1, 2) x), '[]');
  elsif p_que = 'rotacion' then
    return coalesce((select jsonb_agg(x order by x.valor desc) from (select z.id producto_id, coalesce(z.codigo_producto, z.codigo::text) codigo, z.nombre, coalesce(a.clase, 'C') clase, a.id articulo_id, -sum(m.cantidad) unidades, round(-sum(m.cantidad * m.costo), 2) valor, count(distinct m.documento_id) ordenes, (select sum(e.cantidad) from public.alm_existencias e where e.localidad_id = p_loc and e.producto_id = z.id) existencia from public.alm_movimientos m join public.productos z on z.id = m.producto_id left join public.alm_articulos a on a.localidad_id = p_loc and a.producto_id = z.id where m.localidad_id = p_loc and m.tipo = 'DESPACHO' and (v_bod is null or m.bodega_id = v_bod) and (m.fecha at time zone 'America/Guatemala')::date between v_d and v_h group by z.id, a.clase, a.id) x), '[]');
  end if;
  raise exception 'Consulta no válida.';
end $f$;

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

-- Un renglón por documento de cada módulo: LISTO (enlazado), FALTA (pendiente) o INFO (solo informa; lo de prueba siempre es INFO).
create or replace function public.alm_enlaces(p_loc bigint, p_desde date, p_hasta date) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); v_sig text := 'ALM';
begin
  if v_org is null or not (v_org = any (public.alm_organizaciones())) then raise exception 'No tienes acceso a los almacenes de esta empresa.' using errcode = '42501'; end if; if p_hasta - p_desde > 400 then raise exception 'Elige un periodo de hasta un año.'; end if;
  return (with co as materialized (select k.*, c.nombre cliente, round(k.total * k.tipo_cambio, 2) q, public.salud_partida_vigente(p_loc, 'COBRO DE ALMACÉN', k.id) pid, f.autorizacion, f.numero f_num, f.serie f_serie, f.numero_dte f_dte from public.alm_cobros k join public.clientes c on c.id = k.cliente_id left join public.facturas_venta f on f.id = k.factura_id where k.localidad_id = p_loc and k.estado <> 'ANULADO' and k.fecha between p_desde and p_hasta),
    pa as materialized (select g.*, k.numero cobro, k.cliente_id, k.factura_id, c.nombre cliente, round(g.valor * k.tipo_cambio, 2) q, public.salud_partida_vigente(p_loc, 'PAGO DE ALMACÉN', g.id) pid, m.folio, b.numero cta from public.alm_pagos g join public.alm_cobros k on k.id = g.cobro_id join public.clientes c on c.id = k.cliente_id left join public.movimientos_bancarios m on m.id = g.movimiento_id left join public.cuentas_bancarias b on b.id = m.cuenta_bancaria_id where g.localidad_id = p_loc and g.estado <> 'ANULADO' and g.fecha between p_desde and p_hasta),
    dd as materialized (select d.id, d.tipo, d.numero, d.estado, d.origen, d.origen_id, d.bodega_id, d.ejemplo, d.creado_en from public.alm_documentos d where d.localidad_id = p_loc and d.origen_id is not null and d.estado <> 'ANULADO'),
    ub as materialized (select distinct u.bodega_id from public.alm_ubicaciones u where u.localidad_id = p_loc and u.activo and not u.ejemplo),
    r as (
      -- Administración: cambios en bitácora y permisos por rol
      (select 'administracion' m, b.id, 'CAMBIO' tipo, null::text numero, (b.fecha at time zone 'America/Guatemala')::date fecha, b.usuario tercero, b.accion || ' · ' || replace(substr(b.tabla, 5), '_', ' ') || coalesce(' · ' || b.referencia, '') detalle, null::numeric valor, 'LISTO' estado, null::text destino, null::text accion, false ej, null::bigint x
        from public.bitacora_cambios b where b.localidad_id = p_loc and b.tabla like 'alm\_%' and b.fecha >= p_desde and b.fecha < p_hasta + 1 order by b.fecha desc limit 200)
      union all select 'administracion', z.id, 'ROL', null, null, z.nombre, a.n || ' de ' || a.t, null, case when a.n > 0 then 'LISTO' else 'INFO' end, null, null, false, null from public.roles_funcionales z cross join lateral (select count(*) filter (where w.ver) n, count(*) t from public.opciones_sistema o join public.modulos_sistema s on s.id = o.modulo_id and s.siglas = v_sig left join public.rol_accesos w on w.opcion_id = o.id and w.rol_id = z.id) a
      -- Contabilidad
      union all select 'contabilidad', c.id, 'COBRO', c.numero::text, c.fecha, c.cliente, null, c.q, case when c.ejemplo or c.factura_id is not null then 'INFO' when c.pid is not null then 'LISTO' else 'FALTA' end, case when c.factura_id is not null then 'FACTURA' when c.pid is not null then (select z.mes || '-' || z.numero || ' / ' || z.anio from public.partidas z where z.id = c.pid) end, case when not c.ejemplo and c.factura_id is null and c.pid is null then 'contabilizar' end, c.ejemplo, c.pid from co c
      union all select 'contabilidad', g.id, 'PAGO', g.cobro::text, g.fecha, g.cliente, g.forma, g.q, case when g.ejemplo then 'INFO' when g.pid is not null then 'LISTO' else 'FALTA' end, case when g.pid is not null then (select z.mes || '-' || z.numero || ' / ' || z.anio from public.partidas z where z.id = g.pid) end, case when not g.ejemplo and g.pid is null then 'contabilizar' end, g.ejemplo, g.pid from pa g where g.estado = 'CONFIRMADO'
      -- Caja y Bancos
      union all select 'caja-bancos', g.id, case when g.estado = 'INFORMADO' then 'POR CONFIRMAR' else 'PAGO' end, g.cobro::text, g.fecha, g.cliente, concat_ws(' · ', g.forma, g.referencia), g.q, case when g.ejemplo then 'INFO' when g.estado = 'INFORMADO' then 'FALTA' when g.forma = 'EFECTIVO' or g.movimiento_id is not null then 'LISTO' else 'FALTA' end, case when g.folio is not null then g.folio || ' · ' || g.cta when g.forma = 'EFECTIVO' and g.estado = 'CONFIRMADO' then 'CAJA' end, case when g.estado = 'INFORMADO' and not g.ejemplo then 'confirmar' end, g.ejemplo, g.movimiento_id from pa g
      -- Facturación: cobros por facturar, facturas y envíos con producto
      union all select 'facturacion', c.id, 'COBRO', c.numero::text, c.fecha, c.cliente, null, c.q, case when c.ejemplo then 'INFO' when c.factura_id is not null or coalesce(c.factura, '') <> '' then 'LISTO' else 'FALTA' end, c.factura, case when c.ejemplo then null when c.factura_id is not null then 'desenlazar' else 'facturar' end, c.ejemplo, c.factura_id from co c
      union all select 'facturacion', f.id, 'FACTURA', coalesce(nullif(concat_ws('-', f.serie, f.numero_dte), ''), f.numero::text), (f.fecha_emision at time zone 'America/Guatemala')::date, f.nombre, null, f.total, case when d.id is not null then case when d.ejemplo then 'INFO' else 'LISTO' end when f.estado_despacho = 'PENDIENTE' then 'FALTA' else 'INFO' end, case when d.id is not null then 'ORDEN ' || d.numero || '|' || d.estado when f.estado_despacho <> 'PENDIENTE' then f.estado_despacho end, case when d.id is null or d.ejemplo then 'crear:FACTURA' end, coalesce(d.ejemplo, false), coalesce(f.bodega_id, 0)
        from public.facturas_venta f left join lateral (select * from dd where dd.origen = 'FACTURA' and dd.origen_id = f.id order by dd.ejemplo, dd.id desc limit 1) d on true where f.localidad_id = p_loc and f.estado = 'FACTURADA' and f.fecha_emision >= p_desde and f.fecha_emision < p_hasta + 1 and exists (select 1 from public.factura_venta_lineas l where l.factura_id = f.id and l.producto_id is not null)
      union all select 'facturacion', e.id, 'ENVÍO', e.numero::text, e.fecha, e.nombre, null, e.total, case when d.id is not null then case when d.ejemplo then 'INFO' else 'LISTO' end when e.factura_id is not null then 'INFO' else 'FALTA' end, case when d.id is not null then 'ORDEN ' || d.numero || '|' || d.estado when e.factura_id is not null then 'FACTURA' end, case when e.factura_id is null and (d.id is null or d.ejemplo) then 'crear:ENVÍO' end, coalesce(d.ejemplo, false), coalesce(e.bodega_id, 0)
        from public.envios_venta e left join lateral (select * from dd where dd.origen = 'ENVÍO' and dd.origen_id = e.id order by dd.ejemplo, dd.id desc limit 1) d on true where e.localidad_id = p_loc and e.estado <> 'ANULADO' and e.fecha between p_desde and p_hasta
      -- Compras: del pedido al entrante, y del entrante al ingreso
      union all select 'compras', o.id, 'ORDEN DE COMPRA', o.folio::text, o.fecha::date, w.nombre_comercial, null, t.v, case when d.ejemplo then 'INFO' when o.estado in ('INGRESADA', 'RECIBIDA') or coalesce(t.s, 0) = 0 then 'LISTO' when d.id is not null and d.estado <> 'RECIBIDO' then 'LISTO' else 'FALTA' end, case when d.id is not null then 'RECIBO ' || d.numero || '|' || d.estado else o.estado end,
          case when o.estado not in ('APROBADA', 'AUTORIZADA', 'RECIBIDA PARCIAL') or coalesce(t.s, 0) = 0 then null when d.id is null or d.ejemplo then 'crear:ORDEN DE COMPRA' when d.estado = 'RECIBIDO' then 'ingresar' end, coalesce(d.ejemplo, false), coalesce(o.bodega_id, 0)
        from public.ordenes_compra o join public.proveedores w on w.id = o.proveedor_id left join lateral (select sum(l.saldo) filter (where l.aprueba) s, sum(l.cantidad_solicitada * l.precio_unitario) v from public.orden_lineas_saldo l where l.orden_id = o.id) t on true left join lateral (select * from dd where dd.origen = 'ORDEN DE COMPRA' and dd.origen_id = o.id order by dd.ejemplo, dd.id desc limit 1) d on true
        where o.localidad_id = p_loc and o.estado not in ('ANULADA', 'RECHAZADA') and (o.fecha::date between p_desde and p_hasta or o.estado in ('APROBADA', 'AUTORIZADA', 'RECIBIDA PARCIAL'))
      -- SAT
      union all select 'sat', c.id, 'COBRO', c.numero::text, c.fecha, c.cliente, 'IVA ' || to_char(round(c.iva * c.tipo_cambio, 2), 'FM999,999,990.00'), c.q, case when c.ejemplo then 'INFO' when c.autorizacion is not null or (c.factura_id is null and coalesce(c.factura, '') <> '') then 'LISTO' else 'FALTA' end, case when c.autorizacion is not null then coalesce(nullif(concat_ws('-', c.f_serie, c.f_dte), ''), c.f_num::text) when c.factura_id is not null then 'SIN CERTIFICAR' else c.factura end, null, c.ejemplo, c.factura_id from co c
      -- Activos Fijos
      union all select 'activos-fijos', e.id, e.uso, a.codigo, a.fecha_compra, b.nombre, a.descripcion, coalesce((select l.valor_libros from public.af_depreciacion_lineas l where l.activo_id = a.id order by l.id desc limit 1), a.costo), case when e.ejemplo then 'INFO' when a.estado in ('EN REPARACIÓN', 'DADO DE BAJA') then 'FALTA' else 'LISTO' end, a.estado, 'quitar', e.ejemplo, a.id from public.alm_equipos e join public.af_activos a on a.id = e.activo_id join public.bodegas b on b.id = e.bodega_id where e.localidad_id = p_loc and e.activo
      -- Nóminas: trabajo por persona y actividades asignadas
      union all select 'nominas', min(t.id), 'PERSONA', null, max((t.hecha_en at time zone 'America/Guatemala')::date), t.hecha_por, count(*) || '|' || trim_scale(sum(coalesce(t.hecha, 0))), null, case when bool_or(t.ejemplo) then 'INFO' when max(n.id) is not null then 'LISTO' else 'FALTA' end, max(n.codigo || ' · ' || n.nombres || ' ' || n.apellidos), null, bool_or(t.ejemplo), max(n.id) from public.alm_tareas t left join public.perfiles u on upper(u.usuario) = t.hecha_por left join public.nom_empleados n on n.perfil_id = u.id and n.localidad_id = p_loc where t.localidad_id = p_loc and t.estado = 'HECHA' and t.hecha_en >= p_desde and t.hecha_en < p_hasta + 1 group by t.hecha_por
      union all select 'nominas', s.id, 'ACTIVIDAD', s.numero::text, s.fecha, null, s.actividad, null, 'LISTO', s.estado, null, false, null from public.nom_asignaciones s where s.localidad_id = p_loc and s.negocio = 'ALMACENES' and s.estado <> 'ANULADA' and s.fecha between p_desde and p_hasta
      -- Presupuesto y Flujo: saldos por cobrar y recurrentes
      union all select 'presupuesto-flujo', c.id, 'COBRO', c.numero::text, c.vence, c.cliente, null, round((c.total - c.pagado) * c.tipo_cambio, 2), case when c.ejemplo then 'INFO' else 'LISTO' end, case when c.factura_id is not null or coalesce(c.factura, '') <> '' then 'FACTURA' when not c.ejemplo then 'FLUJO' end, null, c.ejemplo, null from co c where c.total - c.pagado > 0.004
      union all select 'presupuesto-flujo', q.id, 'RECURRENTE', null, q.proxima, c.nombre, q.concepto || ' · ' || q.frecuencia, q.monto, 'INFO', null, null, q.ejemplo, null from public.alm_recurrentes q join public.clientes c on c.id = q.cliente_id where q.localidad_id = p_loc and q.activo
      -- Importaciones
      union all select 'comercio', i.id, 'IMPORTACIÓN', i.numero::text, i.fecha::date, i.proveedor_nombre, concat_ws(' · ', i.duca, i.contenedor), i.costo_total_q, case when d.ejemplo then 'INFO' when d.id is not null then 'LISTO' else 'FALTA' end, case when d.id is not null then 'RECIBO ' || d.numero || '|' || d.estado else i.estado end, case when d.id is null or d.ejemplo then 'crear:IMPORTACIÓN' end, coalesce(d.ejemplo, false), coalesce(i.bodega_id, 0)
        from public.com_polizas i left join lateral (select * from dd where dd.origen = 'IMPORTACIÓN' and dd.origen_id = i.id order by dd.ejemplo, dd.id desc limit 1) d on true where i.localidad_id = p_loc and i.estado not in ('ANULADA', 'REVERSADA') and i.fecha::date between p_desde and p_hasta
      union all select 'comercio', e.id, 'EMBARQUE', e.numero::text, coalesce(e.eta, e.fecha_embarque, e.creado_en::date), null, concat_ws(' · ', e.tipo, e.documento_transporte, e.contenedor), null, 'INFO', e.estado, null, false, null from public.com_embarques e where e.localidad_id = p_loc and coalesce(e.eta, e.fecha_embarque, e.creado_en::date) between p_desde and p_hasta
      -- Inventarios: traslados y despachos, y conteos con diferencia
      union all select 'inventarios', v.id, v.tipo, v.numero::text, (v.fecha at time zone 'America/Guatemala')::date, concat_ws(' → ', bo.nombre, bd.nombre), v.estado, v.valor_total, case when d.ejemplo then 'INFO' when d.id is not null then 'LISTO' when v.bodega_id in (select bodega_id from ub) or v.bodega_destino_id in (select bodega_id from ub) then 'FALTA' else 'INFO' end, case when d.id is not null then d.tipo || ' ' || d.numero || '|' || d.estado end, case when (d.id is null or d.ejemplo) and (v.bodega_id in (select bodega_id from ub) or v.bodega_destino_id in (select bodega_id from ub)) then 'crear:' || v.tipo end, coalesce(d.ejemplo, false), v.bodega_id
        from public.documentos_inventario v join public.bodegas bo on bo.id = v.bodega_id left join public.bodegas bd on bd.id = v.bodega_destino_id left join lateral (select * from dd where dd.origen = v.tipo and dd.origen_id = v.id order by dd.ejemplo, dd.id desc limit 1) d on true where v.localidad_id = p_loc and v.tipo in ('TRASLADO', 'DESPACHO') and v.estado <> 'ANULADO' and v.fecha >= p_desde and v.fecha < p_hasta + 1
      union all select 'inventarios', c.id, 'CONTEO', c.numero::text, c.fecha, (select nombre from public.bodegas where id = c.bodega_id), x.n::text, x.v, case when c.ejemplo or x.propias = 0 then 'INFO' when a.n is not null then 'LISTO' else 'FALTA' end, a.n, case when not c.ejemplo and x.propias > 0 and a.n is null then 'ajuste' end, c.ejemplo, null from public.alm_conteos c
        join lateral (select count(*) n, count(*) filter (where e.cliente_id is null and not e.ejemplo) propias, sum(l.diferencia * coalesce(z.precio_costo, 0)) v from public.alm_conteo_lineas l join public.alm_existencias e on e.id = l.existencia_id join public.productos z on z.id = l.producto_id where l.conteo_id = c.id and l.diferencia <> 0) x on x.n > 0
        left join lateral (select string_agg(y.numero || ' ' || y.estado, ', ' order by y.numero) n from public.documentos_inventario y where y.localidad_id = p_loc and y.tipo = 'AJUSTE PRODUCTO' and y.descripcion = 'DIFERENCIAS DEL CONTEO DE ALMACÉN ' || c.numero and y.estado <> 'ANULADO') a on true where c.localidad_id = p_loc and c.estado = 'APLICADO' and c.fecha between p_desde and p_hasta)
    select coalesce(jsonb_agg(to_jsonb(r) order by r.fecha desc nulls last, r.id desc), '[]') from r);
end $f$;

-- ---------- 4. Nóminas: tipos de actividades del almacén ----------
CREATE OR REPLACE FUNCTION public.nom_tarea_tipos_base()
 RETURNS TABLE(orden integer, negocio text, grupo text, nombre text, descripcion text)
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  values
    (1, 'AVÍCOLA', 'PRODUCCIÓN DE HUEVOS', 'Cría y recría de ponedoras', 'Levante de la pollita desde el día 1 hasta la entrada a postura: peso uniforme, desarrollo óseo, vacunas e iluminación.'),
    (2, 'AVÍCOLA', 'PRODUCCIÓN DE HUEVOS', 'Postura en jaula', 'Sistema intensivo: alta densidad, control del ambiente del galpón, conversión de alimento y recolección frecuente.'),
    (3, 'AVÍCOLA', 'PRODUCCIÓN DE HUEVOS', 'Postura en piso', 'Aves sobre cama de viruta, aserrín o cascarilla con nidales, con su manejo sanitario propio.'),
    (4, 'AVÍCOLA', 'PRODUCCIÓN DE HUEVOS', 'Pastoreo o semiintensivo', 'Refugio con salida a áreas verdes: menos aves por área y más cuidado del clima y la sanidad.'),
    (5, 'AVÍCOLA', 'PRODUCCIÓN DE HUEVOS', 'Clasificación y empaque de huevo', 'Limpieza, ovoscopía, clasificación por peso, empaque y transporte higiénico.'),
    (6, 'AVÍCOLA', 'OTRAS ACTIVIDADES CON GALLINAS', 'Reproducción e incubación', 'Manejo de reproductoras y planta incubadora para obtener pollitos de un día.'),
    (7, 'AVÍCOLA', 'OTRAS ACTIVIDADES CON GALLINAS', 'Engorde o pollo de carne', 'Ciclos cortos orientados a ganar peso rápido y a su procesamiento.'),
    (8, 'AVÍCOLA', 'OTRAS ACTIVIDADES CON GALLINAS', 'Doble propósito y traspatio', 'Producción familiar o comunitaria de carne y huevo con razas rústicas o criollas.'),
    (9, 'AVÍCOLA', 'OTRAS ACTIVIDADES CON GALLINAS', 'Líneas alternativas u ornamentales', 'Razas de exhibición, ecológicas o de nicho, según la demanda.'),
    (10, 'AVÍCOLA', 'ALIMENTO BALANCEADO', 'Formulación por etapa', 'Dietas de inicio, crecimiento, prepostura y postura: energía, proteína, aminoácidos y calcio.'),
    (11, 'AVÍCOLA', 'ALIMENTO BALANCEADO', 'Materias primas del alimento', 'Recepción, secado, almacenamiento y análisis de granos y proteínas; control de humedad y micotoxinas.'),
    (12, 'AVÍCOLA', 'ALIMENTO BALANCEADO', 'Molienda, mezclado y peletizado', 'Tamaño de partícula, mezcla homogénea con premezclas y peletizado o migajado.'),
    (13, 'AVÍCOLA', 'ESQUEMAS DE NEGOCIO DEL ALIMENTO', 'Integración vertical', 'La empresa produce el alimento de sus propias granjas.'),
    (14, 'AVÍCOLA', 'ESQUEMAS DE NEGOCIO DEL ALIMENTO', 'Planta comercial', 'Venta de alimento a terceros en sacos o a granel.'),
    (15, 'AVÍCOLA', 'ESQUEMAS DE NEGOCIO DEL ALIMENTO', 'Automezcla en granja', 'Preparación en la granja con bases o núcleos comerciales para bajar el costo de transporte.'),
    (16, 'CULTIVO', 'PLANIFICACIÓN Y PREPARACIÓN DEL TERRENO', 'Selección de variedad y sistema', 'Variedades determinadas para campo abierto o indeterminadas para invernadero.'),
    (17, 'CULTIVO', 'PLANIFICACIÓN Y PREPARACIÓN DEL TERRENO', 'Análisis y corrección de suelo', 'Textura, drenaje y pH; ajuste con cal, materia orgánica o fertilización de base.'),
    (18, 'CULTIVO', 'PLANIFICACIÓN Y PREPARACIÓN DEL TERRENO', 'Labranza y encamado', 'Arado, formación de camas o surcos, cinta de goteo y acolchado.'),
    (19, 'CULTIVO', 'PLANIFICACIÓN Y PREPARACIÓN DEL TERRENO', 'Acondicionamiento de estructura', 'Limpieza, desinfección y revisión de mallas y plásticos de invernaderos y macrotúneles.'),
    (20, 'CULTIVO', 'PLÁNTULA Y TRASPLANTE', 'Plántula en bandeja o pilón', 'Siembra en sustrato ligero, con humedad y luz controladas hasta el tamaño de trasplante.'),
    (21, 'CULTIVO', 'PLÁNTULA Y TRASPLANTE', 'Trasplante', 'Siembra definitiva en cama o surco con la distancia que pide la densidad y el riego.'),
    (22, 'CULTIVO', 'LABORES CULTURALES', 'Tutorado y amarre', 'Guiar la planta con estacas e hilaza, o con tutores y ganchos en invernadero.'),
    (23, 'CULTIVO', 'LABORES CULTURALES', 'Podas', 'Quitar brotes, formar a uno o dos ejes y deshojar para ventilar.'),
    (24, 'CULTIVO', 'LABORES CULTURALES', 'Control de malezas', 'Deshierbe manual o mecánico, además del acolchado.'),
    (25, 'CULTIVO', 'LABORES CULTURALES', 'Manejo de racimos y flores', 'Polinización, raleo y ajuste de flores y frutos para lograr un calibre uniforme.'),
    (26, 'CULTIVO', 'RIEGO Y NUTRICIÓN', 'Riego', 'Humedad constante sin encharcar, con láminas según la etapa y el clima.'),
    (27, 'CULTIVO', 'RIEGO Y NUTRICIÓN', 'Fertilización y fertirriego', 'Aporte fraccionado de nitrógeno, fósforo, potasio y micronutrientes como calcio y boro.'),
    (28, 'CULTIVO', 'MANEJO FITOSANITARIO', 'Monitoreo de plagas y enfermedades', 'Revisión periódica de hojas, envés, tallos, frutos y trampas.'),
    (29, 'CULTIVO', 'MANEJO FITOSANITARIO', 'Prevención y control', 'Medidas culturales, trampas, exclusión física y aplicaciones dirigidas.'),
    (30, 'CULTIVO', 'COSECHA Y POSCOSECHA', 'Corte', 'Recolección escalonada según la madurez que pide el mercado.'),
    (31, 'CULTIVO', 'COSECHA Y POSCOSECHA', 'Selección y empaque', 'Clasificación por calibre, sanidad y defectos; limpieza y empaque en cajas ventiladas.'),
    (32, 'CULTIVO', 'COSECHA Y POSCOSECHA', 'Almacenamiento y transporte', 'Traslado rápido con ventilación o cadena de frío.'),
    (33, 'CULTIVO', 'CIERRE DE CICLO Y REGISTROS', 'Limpieza de residuos', 'Retiro y manejo sanitario de rastrojos para cortar el ciclo de las plagas.'),
    (34, 'CULTIVO', 'CIERRE DE CICLO Y REGISTROS', 'Bitácora', 'Registro de fechas, insumos, jornales, rendimientos y costos para ajustar el siguiente ciclo.'),
    -- Los demás sistemas (script 778).
    (35, 'DISTRIBUCIÓN', 'PLANIFICACIÓN DE RUTAS', 'Programación de rutas', 'Orden de visitas, horarios y piloto de cada recorrido.'),
    (36, 'DISTRIBUCIÓN', 'PLANIFICACIÓN DE RUTAS', 'Preparación y carga del vehículo', 'Armado de pedidos, revisión contra documento y carga en orden de entrega.'),
    (37, 'DISTRIBUCIÓN', 'ENTREGA Y COBRO', 'Visita y entrega', 'Entrega del producto, firma de recibido y geolocalización del cliente.'),
    (38, 'DISTRIBUCIÓN', 'ENTREGA Y COBRO', 'Cobro en ruta', 'Efectivo, cheques y contraseñas de pago recibidos del cliente.'),
    (39, 'DISTRIBUCIÓN', 'ENTREGA Y COBRO', 'Devoluciones y rechazos', 'Producto que regresa, su motivo y su reingreso a bodega.'),
    (40, 'DISTRIBUCIÓN', 'VEHÍCULOS', 'Revisión diaria del vehículo', 'Llantas, frenos, luces, niveles y papeles antes de salir.'),
    (41, 'DISTRIBUCIÓN', 'VEHÍCULOS', 'Combustible y mantenimiento', 'Cargas de combustible, servicios programados y reparaciones.'),
    (42, 'DISTRIBUCIÓN', 'CIERRE DE RUTA', 'Liquidación de ruta', 'Cuadre de entregas, cobros, gastos y kilómetros recorridos.'),
    (43, 'DISTRIBUCIÓN', 'CIERRE DE RUTA', 'Entrega de documentos', 'Facturas firmadas, contraseñas y boletas que recibe la oficina.'),
    (44, 'CRÉDITOS', 'ATENCIÓN AL ASOCIADO', 'Ingreso de asociados', 'Requisitos, expediente, aportación inicial y beneficiarios.'),
    (45, 'CRÉDITOS', 'ATENCIÓN AL ASOCIADO', 'Ahorros y aportaciones', 'Depósitos, retiros y actualización de libretas o estados de cuenta.'),
    (46, 'CRÉDITOS', 'OTORGAMIENTO', 'Recepción de solicitudes', 'Papelería, destino del crédito y garantías ofrecidas.'),
    (47, 'CRÉDITOS', 'OTORGAMIENTO', 'Análisis y visita', 'Capacidad de pago, referencias y verificación del domicilio o negocio.'),
    (48, 'CRÉDITOS', 'OTORGAMIENTO', 'Aprobación y desembolso', 'Resolución, contrato, pagaré y entrega de los fondos.'),
    (49, 'CRÉDITOS', 'RECUPERACIÓN', 'Recordatorio de cuotas', 'Llamadas y mensajes antes de la fecha de pago.'),
    (50, 'CRÉDITOS', 'RECUPERACIÓN', 'Gestión de mora', 'Visitas, convenios de pago y traslado a cobro legal.'),
    (51, 'CRÉDITOS', 'CONTROL DE CARTERA', 'Cuadre de caja y recibos', 'Recibos del día contra efectivo, cheques y depósitos.'),
    (52, 'CRÉDITOS', 'CONTROL DE CARTERA', 'Revisión de expedientes', 'Documentos vencidos, garantías y firmas pendientes.'),
    (53, 'LOTIFICACIONES', 'PROYECTO Y OBRA', 'Trazo y urbanización', 'Medición de lotes, calles, drenajes y servicios.'),
    (54, 'LOTIFICACIONES', 'PROYECTO Y OBRA', 'Mantenimiento de áreas comunes', 'Limpieza, jardines, garita y alumbrado.'),
    (55, 'LOTIFICACIONES', 'VENTA DE LOTES', 'Atención y visitas al proyecto', 'Interesados, recorrido por los lotes y propuesta de compra.'),
    (56, 'LOTIFICACIONES', 'VENTA DE LOTES', 'Contratos y expedientes', 'Papelería del cliente, contrato, plan de pagos y trámite del banco.'),
    (57, 'LOTIFICACIONES', 'COBROS', 'Cobro de cuotas', 'Recibos, depósitos y recordatorios de pago.'),
    (58, 'LOTIFICACIONES', 'COBROS', 'Gestión de mora', 'Avisos, convenios y seguimiento de cuotas atrasadas.'),
    (59, 'LOTIFICACIONES', 'SERVICIOS', 'Lectura de contadores', 'Toma de lecturas de agua y revisión de consumos fuera de lo normal.'),
    (60, 'LOTIFICACIONES', 'SERVICIOS', 'Corte y reconexión', 'Órdenes de corte, reconexión y reparación de fugas.'),
    (61, 'HOSPITAL', 'ATENCIÓN AL PACIENTE', 'Admisión y egreso', 'Registro, asignación de cama, documentos de ingreso y salida.'),
    (62, 'HOSPITAL', 'ATENCIÓN AL PACIENTE', 'Rondas de enfermería', 'Signos vitales, medicación y notas por turno.'),
    (63, 'HOSPITAL', 'ATENCIÓN AL PACIENTE', 'Alimentación de pacientes', 'Dietas indicadas, entrega y registro de lo consumido.'),
    (64, 'HOSPITAL', 'QUIRÓFANO Y EQUIPO', 'Preparación de quirófano', 'Programación, insumos y lista de verificación antes de la cirugía.'),
    (65, 'HOSPITAL', 'QUIRÓFANO Y EQUIPO', 'Esterilización de instrumental', 'Lavado, empaque, ciclo y control de vencimiento.'),
    (66, 'HOSPITAL', 'QUIRÓFANO Y EQUIPO', 'Mantenimiento de equipo médico', 'Revisión, calibración y reporte de fallas.'),
    (67, 'HOSPITAL', 'LIMPIEZA Y BIOSEGURIDAD', 'Desinfección de áreas', 'Habitaciones, quirófanos y áreas comunes según su frecuencia.'),
    (68, 'HOSPITAL', 'LIMPIEZA Y BIOSEGURIDAD', 'Desechos hospitalarios', 'Separación, almacenaje y entrega al recolector autorizado.'),
    (69, 'HOSPITAL', 'FARMACIA Y APOYO', 'Despacho y control de medicamentos', 'Recetas, existencias, vencimientos y controlados.'),
    (70, 'HOSPITAL', 'FARMACIA Y APOYO', 'Muestras y resultados', 'Toma, identificación, traslado y entrega de resultados.'),
    (71, 'HOSPITAL', 'ADMINISTRACIÓN HOSPITALARIA', 'Cuentas y aseguradoras', 'Cargos del paciente, autorizaciones y reclamos.'),
    (72, 'CLÍNICAS', 'ATENCIÓN AL PACIENTE', 'Agenda y confirmación de citas', 'Programación, recordatorio y lista de espera.'),
    (73, 'CLÍNICAS', 'ATENCIÓN AL PACIENTE', 'Recepción y signos vitales', 'Ingreso del paciente, datos y toma de signos.'),
    (74, 'CLÍNICAS', 'ATENCIÓN AL PACIENTE', 'Consulta y seguimiento', 'Expediente, receta, controles y próxima cita.'),
    (75, 'CLÍNICAS', 'APOYO CLÍNICO', 'Vacunación', 'Aplicación, registro del lote y cadena de frío.'),
    (76, 'CLÍNICAS', 'APOYO CLÍNICO', 'Insumos y medicamentos', 'Existencias, vencimientos y pedidos.'),
    (77, 'CLÍNICAS', 'LIMPIEZA Y EQUIPO', 'Limpieza de consultorios', 'Desinfección entre pacientes y al cierre del día.'),
    (78, 'CLÍNICAS', 'LIMPIEZA Y EQUIPO', 'Revisión de equipo', 'Funcionamiento, calibración y reporte de fallas.'),
    (79, 'CLÍNICAS', 'ADMINISTRACIÓN DE LA CLÍNICA', 'Cobros y cierre de caja', 'Pagos del día, documentos y cuadre.'),
    (80, 'ALMACENES', 'RECEPCIÓN Y UBICACIÓN', 'Recepción de mercadería', 'Descarga, conteo y revisión contra el documento.'),
    (81, 'ALMACENES', 'RECEPCIÓN Y UBICACIÓN', 'Ubicación en estantería', 'Traslado de la mercadería a su lugar y registro.'),
    (82, 'ALMACENES', 'PREPARACIÓN DE PEDIDOS', 'Recolección de pedidos', 'Recorrido por las ubicaciones y lectura de códigos.'),
    (83, 'ALMACENES', 'PREPARACIÓN DE PEDIDOS', 'Empaque y etiquetado', 'Caja, sello, etiqueta y peso del pedido.'),
    (84, 'ALMACENES', 'DESPACHO Y TRANSPORTE', 'Carga de vehículos', 'Acomodo, conteo y cierre del embarque.'),
    (85, 'ALMACENES', 'DESPACHO Y TRANSPORTE', 'Entrega y recolección', 'Ruta, firma de quien recibe y fotografías.'),
    (86, 'ALMACENES', 'CONTROL DE EXISTENCIAS', 'Conteo físico o cíclico', 'Conteo por ubicación y revisión de diferencias.'),
    (87, 'ALMACENES', 'CONTROL DE EXISTENCIAS', 'Reabastecimiento', 'Traslado de la reserva a la zona de recolección.'),
    (88, 'ALMACENES', 'ORDEN Y EQUIPO', 'Limpieza y orden del almacén', 'Pasillos, andenes y zona de despacho.'),
    (89, 'ALMACENES', 'ORDEN Y EQUIPO', 'Revisión de montacargas y equipo', 'Batería, llantas, frenos y reporte de fallas.')
$function$
;

do $$
declare r record;
begin
  for r in select distinct localidad_id from public.alm_ubicaciones loop if not exists (select 1 from public.nom_tarea_tipos where localidad_id = r.localidad_id and negocio = 'ALMACENES') then perform public.nom_tarea_tipos_cargar_int(r.localidad_id, 'ALMACENES'); end if; end loop;
end $$;

-- ---------- 5. Menú, permisos y quién puede ejecutar ----------
do $$
declare v_mod bigint := (select id from public.modulos_sistema where siglas = 'ALM' limit 1); v_o integer;
begin
  select max(orden) into v_o from public.opciones_sistema;
  insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) select v_mod, v.g, v.s, v.c, v.n, v_o + v.i from (values (1, 'catalogos', 'Almacén', 'alm-tipos-actividades', 'Tipos de actividades del almacén'), (2, 'consultas', 'Consultas', 'alm-enlaces', 'Integración con el financiero')) v(i, g, s, c, n)
  where v_mod is not null and not exists (select 1 from public.opciones_sistema o where o.clave = v.c);
  -- Mismos permisos que la pantalla más parecida del módulo.
  insert into public.rol_accesos (rol_id, opcion_id, ver, crear, modificar, anular, imprimir) select a.rol_id, n.id, a.ver, a.crear, a.modificar, a.anular, a.imprimir from (values ('alm-articulos', 'alm-tipos-actividades'), ('alm-cobros', 'alm-enlaces')) v(de, a)
    join public.opciones_sistema d on d.clave = v.de join public.opciones_sistema n on n.clave = v.a join public.rol_accesos a on a.opcion_id = d.id
  on conflict (rol_id, opcion_id) do update set ver = excluded.ver, crear = excluded.crear, modificar = excluded.modificar, anular = excluded.anular, imprimir = excluded.imprimir where not exists (select 1 from public.rol_accesos z where z.opcion_id = excluded.opcion_id and z.modificado_por is not null);
end $$;
do $$
declare r record;
begin
  for r in select p.oid::regprocedure::text f, p.proname n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'alm\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    if r.n in ('alm_portal_ver', 'alm_portal_adjunto', 'alm_portal_solicitar', 'alm_portal_pago_informar') then execute format('grant execute on function %s to anon, authenticated', r.f);
    elsif r.n not like '%\_int' and r.n <> 'alm_misma_empresa' and r.n <> 'alm_quien' then execute format('grant execute on function %s to authenticated', r.f); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
select 'Gestión de Almacenes y Logística integrada con el sistema financiero.' as resultado;
