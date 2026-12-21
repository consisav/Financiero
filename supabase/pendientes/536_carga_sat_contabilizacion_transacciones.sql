-- 536 · Carga Facturas SAT (compras y ventas): contabilización completa con las transacciones definidas.
-- La propuesta del detalle contable ya no depende solo de cuentas buscadas por nombre: toma las cuentas de la
-- transacción contable que corresponde a cada factura (Contabilidad › Objetos contables › Transacciones).
--  · Compras: transacción de exención del proveedor (si la factura no lleva IVA) o su transacción; la de la última
--    compra de ese NIT; la de la caja chica (carga de subcaja); la «Transacción de compras · Carga SAT» de Parámetros
--    de compras; o la más usada en las compras de la empresa.
--      Débito gasto (SUBTOTAL): cuenta elegida en la carga, cuenta de gastos del proveedor, la de la transacción o la
--      del gasto de la última compra de ese NIT.  Débito IVA (IMPUESTO): la de la caja, la de la transacción o IVA
--      crédito fiscal.  Crédito (TOTAL): la de la caja, la de la transacción, la por pagar de la última compra del NIT,
--      la más usada o proveedores.
--  · Ventas: la transacción de ventas de Parámetros de compras: débito clientes (TOTAL), crédito ventas (SUBTOTAL) y
--    crédito IVA débito fiscal (IMPUESTO); si falta alguna, la de siempre.
--  · Notas de crédito: la partida se invierte.
--  · «Generar compras» usa esta misma propuesta cuando la factura no tiene detalle editado (ya no se queda en
--    «Falta la cuenta contable» si la transacción la tiene) y pone el centro de costo de la transacción.
-- Agrega parametros_compras.transaccion_compras_id. Requiere el script 459. Se puede ejecutar más de una vez.

alter table public.parametros_compras add column if not exists transaccion_compras_id bigint references public.transacciones_contables(id) on delete set null;
comment on column public.parametros_compras.transaccion_compras_id is 'Transacción con la que se contabilizan las facturas de la Carga SAT de compras cuando el proveedor no tiene una.';

-- Cuenta y centro de costo de una línea de la transacción (por naturaleza y operación, en el orden pedido).
create or replace function public.carga_sat_tx_cuenta(p_loc bigint, p_tx bigint, p_nat text, p_ops text[])
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('cuenta_id', coalesce(t.cuenta_id,
           (select x.id from public.cuentas x join public.catalogos_cuentas k on k.id = x.catalogo_id
             where k.localidad_id = p_loc and x.codigo = t.cuenta_codigo order by k.activo desc, k.version desc limit 1)),
         'centro_id', t.centro_id)
  from public.transaccion_cuentas t
  where p_tx is not null and t.transaccion_id = p_tx and (p_nat is null or t.naturaleza = p_nat) and t.operacion = any (p_ops)
    and (t.cuenta_id is not null or nullif(trim(t.cuenta_codigo), '') is not null)
  order by array_position(p_ops, t.operacion), t.orden nulls last, t.linea
  limit 1
$$;
grant execute on function public.carga_sat_tx_cuenta(bigint, bigint, text, text[]) to authenticated;

create or replace function public.carga_sat_detalle_propuesto(p_tipo text, p_linea bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  l record; c public.cargas_sat; k public.clasificaciones_compra; p public.proveedores;
  v_total numeric; v_iva numeric; v_base numeric; v_nota boolean;
  v_tx bigint; v_txc bigint; v_ga jsonb; v_iv jsonb; v_pa jsonb;
  v_a bigint; v_b bigint; v_c bigint; v_cen_a bigint; v_cen_b bigint; v_cen_c bigint; v_caja_iva bigint; v_caja_cta bigint; v_caja_cen bigint;
  v_par jsonb;
begin
  if not public.usuario_activo() then raise exception 'No tienes acceso.'; end if;
  if p_tipo = 'VENTAS' then
    select * into l from public.carga_sat_ventas_lineas where id = p_linea;
  elsif p_tipo = 'COMPRAS' then
    select * into l from public.carga_sat_lineas where id = p_linea;
  else
    raise exception 'Tipo de carga no válido.';
  end if;
  if l.id is null then raise exception 'La factura no existe.'; end if;
  if l.anulada or upper(coalesce(l.estado, 'VIGENTE')) <> 'VIGENTE' then return '[]'::jsonb; end if;
  select * into c from public.cargas_sat where id = l.carga_id;
  select to_jsonb(q) into v_par from public.parametros_compras q where q.localidad_id = c.localidad_id limit 1;
  v_total := round(l.gran_total, 2);
  v_nota := upper(coalesce(l.tipo_dte, '')) in ('NCRE', 'NABN');

  if p_tipo = 'VENTAS' then
    v_iva := round(l.iva, 2); v_base := v_total - v_iva;
    v_tx := nullif(v_par->>'transaccion_ventas_id', '')::bigint;
    v_ga := public.carga_sat_tx_cuenta(c.localidad_id, v_tx, 'D', array['TOTAL', 'OTRO', 'SUBTOTAL']);
    v_pa := public.carga_sat_tx_cuenta(c.localidad_id, v_tx, 'H', array['SUBTOTAL', 'OTRO', 'TOTAL']);
    v_iv := public.carga_sat_tx_cuenta(c.localidad_id, v_tx, 'H', array['IMPUESTO']);
    v_a := coalesce(nullif(v_ga->>'cuenta_id', '')::bigint, public.carga_sat_cuenta(c.localidad_id, 'CXC', 'CLIENTES%', null, '%CLIENTES%'));
    v_b := coalesce(nullif(v_pa->>'cuenta_id', '')::bigint, public.carga_sat_cuenta(c.localidad_id, 'VENTAS_LOCALES', 'VENTAS%', null, '%VENTAS%'));
    v_c := coalesce(nullif(v_iv->>'cuenta_id', '')::bigint, public.carga_sat_cuenta(c.localidad_id, 'IVA_DEBITO', '%IVA%', 'D[EÉ]BITO', '%IVA%POR PAGAR%'));
    v_cen_a := nullif(v_ga->>'centro_id', '')::bigint; v_cen_b := nullif(v_pa->>'centro_id', '')::bigint; v_cen_c := nullif(v_iv->>'centro_id', '')::bigint;
    return jsonb_build_array(
      jsonb_build_object('cuenta_id', v_a, 'centro_id', v_cen_a, 'debe', case when v_nota then 0 else v_total end, 'haber', case when v_nota then v_total else 0 end),
      jsonb_build_object('cuenta_id', v_b, 'centro_id', v_cen_b, 'debe', case when v_nota then v_base else 0 end, 'haber', case when v_nota then 0 else v_base end))
      || case when v_iva <> 0 then jsonb_build_array(
      jsonb_build_object('cuenta_id', v_c, 'centro_id', v_cen_c, 'debe', case when v_nota then v_iva else 0 end, 'haber', case when v_nota then 0 else v_iva end)) else '[]'::jsonb end;
  end if;

  -- Compras.
  select * into k from public.clasificaciones_compra where id = l.clasificacion_id;
  select * into p from public.proveedores where localidad_id = c.localidad_id and upper(replace(nit, '-', '')) = l.nit_emisor
  order by (estado = 'ACTIVO') desc, id limit 1;
  v_iva := case when k.id is null or k.aplica_iva then round(l.iva, 2) else 0 end;
  v_base := v_total - v_iva;
  if c.caja_periodo_id is not null then
    select j.cuenta_id, j.cuenta_iva_id, j.centro_costo_id, nullif(to_jsonb(j)->>'transaccion_id', '')::bigint
      into v_caja_cta, v_caja_iva, v_caja_cen, v_txc
    from public.caja_periodos pp join public.cajas_chicas j on j.id = pp.caja_id where pp.id = c.caja_periodo_id;
  end if;
  v_tx := coalesce(
    case when v_iva = 0 then nullif(to_jsonb(p)->>'transaccion_exencion_id', '')::bigint end,
    nullif(to_jsonb(p)->>'transaccion_id', '')::bigint,
    (select x.transaccion_id from public.compras x where x.localidad_id = c.localidad_id and x.nit = l.nit_emisor
       and x.transaccion_id is not null and coalesce(x.estado, '') <> 'ANULADA' order by x.id desc limit 1),
    v_txc,
    nullif(v_par->>'transaccion_compras_id', '')::bigint,
    (select x.transaccion_id from public.compras x where x.localidad_id = c.localidad_id and x.transaccion_id is not null
       and coalesce(x.estado, '') <> 'ANULADA' group by 1 order by count(*) desc limit 1));
  v_ga := public.carga_sat_tx_cuenta(c.localidad_id, v_tx, 'D', array['SUBTOTAL', 'OTRO', 'TOTAL']);
  v_iv := public.carga_sat_tx_cuenta(c.localidad_id, v_tx, 'D', array['IMPUESTO']);
  v_pa := public.carga_sat_tx_cuenta(c.localidad_id, v_tx, 'H', array['TOTAL', 'OTRO', 'SUBTOTAL']);

  v_a := coalesce(l.cuenta_id, p.cuenta_gasto_id, nullif(v_ga->>'cuenta_id', '')::bigint,
    (select cl.cuenta_id from public.compra_lineas cl join public.compras x on x.id = cl.compra_id
      where x.localidad_id = c.localidad_id and x.nit = l.nit_emisor and coalesce(x.estado, '') <> 'ANULADA' and cl.debe > 0 and cl.cuenta_id is not null
        and not exists (select 1 from public.cuentas y where y.id = cl.cuenta_id and y.nombre ilike '%IVA%')
      order by x.id desc, cl.debe desc limit 1));
  v_cen_a := coalesce(v_caja_cen, nullif(v_ga->>'centro_id', '')::bigint);
  v_b := coalesce(v_caja_iva, nullif(v_iv->>'cuenta_id', '')::bigint, public.carga_sat_cuenta(c.localidad_id, 'IVA_CREDITO', '%IVA%', '(COBRAR|CR[EÉ]DITO)', '%IVA%'));
  if c.caja_periodo_id is not null then
    v_c := v_caja_cta;
  else
    v_c := coalesce(nullif(v_pa->>'cuenta_id', '')::bigint,
      (select x.cuenta_pagar_id from public.compras x where x.localidad_id = c.localidad_id and x.nit = l.nit_emisor and x.cuenta_pagar_id is not null order by x.id desc limit 1),
      (select x.cuenta_pagar_id from public.compras x where x.localidad_id = c.localidad_id and x.cuenta_pagar_id is not null group by 1 order by count(*) desc limit 1),
      public.carga_sat_cuenta(c.localidad_id, 'CXP', 'PROVEEDORES VARIOS%', null, 'PROVEEDORES%'));
    v_cen_c := nullif(v_pa->>'centro_id', '')::bigint;
  end if;
  return jsonb_build_array(jsonb_build_object('cuenta_id', v_a, 'centro_id', v_cen_a, 'debe', case when v_nota then 0 else v_base end, 'haber', case when v_nota then v_base else 0 end))
    || case when v_iva <> 0 then jsonb_build_array(jsonb_build_object('cuenta_id', v_b, 'centro_id', null, 'debe', case when v_nota then 0 else v_iva end, 'haber', case when v_nota then v_iva else 0 end)) else '[]'::jsonb end
    || jsonb_build_array(jsonb_build_object('cuenta_id', v_c, 'centro_id', v_cen_c, 'debe', case when v_nota then v_total else 0 end, 'haber', case when v_nota then 0 else v_total end));
end;
$$;
grant execute on function public.carga_sat_detalle_propuesto(text, bigint) to authenticated;

-- Generar compras de la Carga SAT: sin detalle editado usa la propuesta (cuentas y centro de la transacción).
create or replace function public.generar_facturas_sat(p_carga bigint) returns jsonb
language plpgsql set search_path = '' as $$
declare
  c public.cargas_sat;
  l public.carga_sat_lineas;
  p public.proveedores;
  k public.clasificaciones_compra;
  v_gen integer := 0; v_ya integer := 0; v_omit integer := 0; v_err integer := 0; v_anul integer := 0;
  v_tipo text; v_tipo_id bigint; v_moneda bigint; v_compra public.compras; v_doc bigint; v_otros numeric; v_fecha date;
  v_gasto bigint; v_iva_cta bigint; v_pagar bigint; v_existe bigint; v_caja_tipo text; v_caja_clas text;
  v_det boolean; v_dd numeric; v_dh numeric; v_centro bigint; v_prop jsonb; v_pg bigint; v_pc bigint; v_pp bigint;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para generar facturas.'; end if;
  perform set_config('fin.sat', 'si', true);
  select * into c from public.cargas_sat where id = p_carga;
  if c.id is null then raise exception 'La carga no existe.'; end if;
  v_iva_cta := public.cuenta_sat(c.localidad_id, '%IVA%', '(COBRAR|CR[EÉ]DITO)');
  if v_iva_cta is null then v_iva_cta := public.cuenta_sat(c.localidad_id, '%IVA%'); end if;
  for l in select * from public.carga_sat_lineas where carga_id = p_carga and not generado order by linea loop
    begin
      if l.anulada or upper(coalesce(l.estado, 'VIGENTE')) <> 'VIGENTE' then
        update public.carga_sat_lineas set resultado = 'Anulada en la SAT: no se genera.' where id = l.id; v_anul := v_anul + 1; continue;
      end if;
      if upper(coalesce(l.tipo_dte, '')) in ('NCRE', 'NDEB', 'NABN') then
        update public.carga_sat_lineas set resultado = 'Es una nota: regístrala en Notas crédito compras.' where id = l.id; v_omit := v_omit + 1; continue;
      end if;
      if l.clasificacion_id is null then
        update public.carga_sat_lineas set resultado = 'Falta la clasificación.' where id = l.id; v_omit := v_omit + 1; continue;
      end if;
      -- Detalle contable editado: debe cuadrar.
      select count(*) > 0, coalesce(sum(debe), 0), coalesce(sum(haber), 0) into v_det, v_dd, v_dh from public.carga_sat_detalle where compra_linea_id = l.id;
      if v_det and (abs(v_dd - v_dh) >= 0.005 or v_dd = 0) then
        update public.carga_sat_lineas set resultado = 'El detalle contable no cuadra: débito Q' || v_dd || ', crédito Q' || v_dh || '.' where id = l.id; v_omit := v_omit + 1; continue;
      end if;
      select * into k from public.clasificaciones_compra where id = l.clasificacion_id;
      select * into p from public.proveedores where localidad_id = c.localidad_id and upper(replace(nit, '-', '')) = l.nit_emisor
      order by (estado = 'ACTIVO') desc, id limit 1;
      v_gasto := coalesce(l.cuenta_id, p.cuenta_gasto_id); v_centro := null; v_prop := null; v_pg := null; v_pc := null; v_pp := null;
      if not v_det then
        -- Sin detalle editado: la propuesta contable con la transacción que corresponde (script 536).
        v_prop := public.carga_sat_detalle_propuesto('COMPRAS', l.id);
        select nullif(e->>'cuenta_id', '')::bigint, nullif(e->>'centro_id', '')::bigint into v_pg, v_pc
          from jsonb_array_elements(coalesce(v_prop, '[]'::jsonb)) e where coalesce((e->>'debe')::numeric, 0) > 0 order by (e->>'debe')::numeric desc limit 1;
        select nullif(e->>'cuenta_id', '')::bigint into v_pp
          from jsonb_array_elements(coalesce(v_prop, '[]'::jsonb)) e where coalesce((e->>'haber')::numeric, 0) > 0 order by (e->>'haber')::numeric desc limit 1;
        v_gasto := coalesce(v_pg, v_gasto); v_centro := v_pc;
      end if;
      if v_det then
        -- Cuenta de gasto y centro: el débito mayor que no es el IVA.
        select d.cuenta_id, d.centro_id into v_gasto, v_centro from public.carga_sat_detalle d
        where d.compra_linea_id = l.id and d.debe > 0 and d.cuenta_id is distinct from v_iva_cta
          and not exists (select 1 from public.cuentas x where x.id = d.cuenta_id and x.nombre ilike '%IVA%') order by d.debe desc, d.linea limit 1;
        v_gasto := coalesce(v_gasto, l.cuenta_id, p.cuenta_gasto_id);
      end if;
      v_fecha := (l.fecha_emision at time zone 'America/Guatemala')::date;
      -- Impuestos que no llevan IVA (no son parte de la base): petróleo, timbre, bomberos, tasa municipal, bebidas,
      -- tabaco, cemento y tarifa portuaria.
      v_otros := round(l.petroleo + l.timbre_prensa + l.bomberos + l.tasa_municipal + l.bebidas_alcohol + l.tabaco + l.cemento + l.bebidas_no_alcohol + l.tarifa_portuaria, 2);

      if c.caja_periodo_id is not null then
        -- Documento de la subcaja chica.
        select d.id into v_existe from public.caja_documentos d where d.periodo_id = c.caja_periodo_id
          and d.nit is not distinct from l.nit_emisor and coalesce(d.serie, '') = upper(coalesce(l.serie, '')) and d.documento = upper(l.numero) limit 1;
        if v_existe is not null then
          update public.carga_sat_lineas set generado = true, caja_documento_id = v_existe, resultado = 'Ya estaba en la subcaja: solo se enlazó.' where id = l.id;
          v_ya := v_ya + 1; continue;
        end if;
        if v_gasto is null then
          update public.carga_sat_lineas set resultado = 'Falta la cuenta contable.' where id = l.id; v_omit := v_omit + 1; continue;
        end if;
        v_caja_tipo := case upper(l.tipo_dte) when 'FPEQ' then 'FACTURA PEQUEÑO CONTRIBUYENTE' when 'FESP' then 'FACTURA ESPECIAL' when 'RECI' then 'RECIBO' else 'FACTURA ELECTRÓNICA' end;
        v_caja_clas := case when k.nombre ilike 'SERVICIO%' then 'SERVICIOS' when k.nombre ilike 'COMBUSTIBLE%' then 'COMBUSTIBLE'
                            when k.nombre ilike 'IMPORTACI%' then 'IMPORTACIÓN' when k.nombre ilike 'BIENES%' then 'BIENES' else 'OTROS' end;
        insert into public.caja_documentos (periodo_id, serie, documento, tipo_documento, tipo_documento_id, fecha, nit, proveedor_codigo, proveedor_id, proveedor_nombre,
          moneda_id, clasificacion, clasificacion_id, total, exento, inguat, timbre_prensa, porcentaje_iva, justificacion, cuenta_gasto_id, centro_costo_id, contable)
        values (c.caja_periodo_id, l.serie, l.numero, v_caja_tipo,
          (select t.id from public.tipos_documento_compra t where t.nombre = v_caja_tipo limit 1), v_fecha, l.nit_emisor, p.codigo::text, p.id,
          coalesce(p.nombre_fiscal, p.nombre_comercial, l.nombre_emisor),
          coalesce((select m.id from public.monedas m where upper(m.iso) = upper(l.moneda) limit 1), (select m.id from public.monedas m order by m.codigo limit 1)),
          v_caja_clas, k.id, round(l.gran_total, 2),
          case when k.aplica_iva or upper(l.tipo_dte) = 'FPEQ' then round(l.petroleo + l.bomberos + l.tasa_municipal + l.bebidas_alcohol + l.tabaco + l.cemento + l.bebidas_no_alcohol + l.tarifa_portuaria, 2) else round(l.gran_total - l.turismo_hospedaje - l.timbre_prensa, 2) end,
          round(l.turismo_hospedaje, 2), round(l.timbre_prensa, 2), case when k.aplica_iva then 12 else 0 end,
          coalesce(l.observaciones, l.nombre_emisor), v_gasto, v_centro, true)
        returning id into v_doc;
        update public.carga_sat_lineas set generado = true, caja_documento_id = v_doc, resultado = 'Documento de caja generado.' where id = l.id;
        v_gen := v_gen + 1;
      else
        -- Compra con su detalle contable.
        select x.id into v_existe from public.compras x where x.localidad_id = c.localidad_id and x.estado <> 'ANULADA'
          and x.nit is not distinct from l.nit_emisor and coalesce(x.serie, '') = upper(coalesce(l.serie, '')) and x.documento = upper(l.numero) limit 1;
        if v_existe is not null then
          update public.carga_sat_lineas set generado = true, compra_id = v_existe, resultado = 'La compra ya existía: solo se enlazó.' where id = l.id;
          v_ya := v_ya + 1; continue;
        end if;
        if v_gasto is null then
          update public.carga_sat_lineas set resultado = 'Falta la cuenta contable (ni el archivo ni el proveedor la tienen).' where id = l.id; v_omit := v_omit + 1; continue;
        end if;
        v_tipo := case upper(l.tipo_dte) when 'FPEQ' then 'FACTURA PEQUEÑO CONTRIBUYENTE' when 'FESP' then 'FACTURA ESPECIAL' when 'RECI' then 'RECIBO' else 'FACTURA ELECTRÓNICA' end;
        select t.id into v_tipo_id from public.tipos_documento_compra t where t.nombre = v_tipo limit 1;
        v_moneda := coalesce((select m.id from public.monedas m where upper(m.iso) = upper(l.moneda) limit 1), (select m.id from public.monedas m order by m.codigo limit 1));
        -- Cuenta por pagar: la del crédito mayor del detalle editado, la de la última compra de ese NIT, la más usada en la
        -- empresa o la de proveedores varios.
        v_pagar := null;
        if v_det then
          select d.cuenta_id into v_pagar from public.carga_sat_detalle d where d.compra_linea_id = l.id and d.haber > 0 order by d.haber desc, d.linea limit 1;
        end if;
        v_pagar := coalesce(v_pagar, v_pp,
          (select x.cuenta_pagar_id from public.compras x where x.localidad_id = c.localidad_id and x.nit = l.nit_emisor and x.cuenta_pagar_id is not null order by x.id desc limit 1),
          (select x.cuenta_pagar_id from public.compras x where x.localidad_id = c.localidad_id and x.cuenta_pagar_id is not null group by 1 order by count(*) desc limit 1),
          public.cuenta_sat(c.localidad_id, 'PROVEEDORES VARIOS%'), public.cuenta_sat(c.localidad_id, 'PROVEEDORES%'));
        insert into public.compras (organizacion_id, localidad_id, tipo_documento_id, tipo_dte, serie, documento, fecha_documento, fecha_ingreso,
          proveedor_id, proveedor_codigo, proveedor_nombre, nit, descripcion, moneda_id, tipo_cambio, valor_total, clasificacion_id,
          aplica_inguat, inguat, turismo_itp, exento, dias_credito, forma_pago, cuenta_pagar_id, mes_presentacion, anio_presentacion, origen_anterior)
        values (c.organizacion_id, c.localidad_id, v_tipo_id, v_tipo, l.serie, l.numero, v_fecha, current_date,
          p.id, p.codigo::text, coalesce(p.nombre_fiscal, p.nombre_comercial, l.nombre_emisor), l.nit_emisor,
          coalesce(l.observaciones, 'CARGA SAT ' || l.numero_autorizacion), v_moneda, 1, round(l.gran_total, 2), k.id,
          l.turismo_hospedaje > 0, round(l.turismo_hospedaje, 2), round(l.turismo_pasaje, 2), v_otros,
          coalesce(p.dias_credito, 0), coalesce(nullif(p.forma_pago, ''), 'CHEQUE'), v_pagar,
          extract(month from v_fecha)::integer, extract(year from v_fecha)::integer, 'CARGA SAT')
        returning * into v_compra;
        if v_det then
          insert into public.compra_lineas (compra_id, linea, cuenta_id, debe, haber, centro_id)
          select v_compra.id, row_number() over (order by d.linea), d.cuenta_id, d.debe, d.haber, d.centro_id
          from public.carga_sat_detalle d where d.compra_linea_id = l.id;
        else
          insert into public.compra_lineas (compra_id, linea, cuenta_id, debe, haber, centro_id)
          select v_compra.id, row_number() over (order by o), cta, d, h, cen from (values
            (1, v_gasto, v_compra.valor_total - v_compra.iva, 0::numeric, v_centro),
            (2, coalesce((select nullif(e->>'cuenta_id', '')::bigint from jsonb_array_elements(coalesce(v_prop, '[]'::jsonb)) e
                           where coalesce((e->>'debe')::numeric, 0) > 0 and nullif(e->>'cuenta_id', '')::bigint is distinct from v_gasto order by (e->>'debe')::numeric limit 1), v_iva_cta), v_compra.iva, 0::numeric, null::bigint),
            (3, v_pagar, 0::numeric, v_compra.valor_total, null::bigint)) as x(o, cta, d, h, cen)
          where cta is not null and (d <> 0 or h <> 0);
        end if;
        update public.carga_sat_lineas set generado = true, compra_id = v_compra.id,
          resultado = 'Compra ' || v_compra.numero || ' generada' || case when v_det then ' con el detalle contable editado.' else '.' end
            || case when v_det then '' when v_pagar is null then ' Falta la cuenta por pagar en su detalle contable.' when v_compra.iva > 0 and v_iva_cta is null then ' Falta la cuenta de IVA en su detalle contable.' else '' end
        where id = l.id;
        v_gen := v_gen + 1;
      end if;
    exception when others then
      update public.carga_sat_lineas set resultado = 'Error: ' || sqlerrm where id = l.id;
      v_err := v_err + 1;
    end;
  end loop;
  update public.cargas_sat set estado = case when exists (select 1 from public.carga_sat_lineas where carga_id = p_carga and generado) then 'GENERADA' else 'CARGADA' end where id = p_carga;
  return jsonb_build_object('generadas', v_gen, 'enlazadas', v_ya, 'omitidas', v_omit, 'errores', v_err, 'anuladas', v_anul);
end;
$$;

grant execute on function public.generar_facturas_sat(bigint) to authenticated;

notify pgrst, 'reload schema';
select 'Carga SAT · contabilización con las transacciones aplicada' as resultado;
