-- 591 · Carga Estado de Cuenta Bancario: proveedor o cliente de cada línea que solo está en el banco y liquidación de facturas.
-- Como en el sistema anterior (columnas Proveedor / Cliente con su lista de valores y «Crear?»): a la línea que no está en el sistema
-- se le indica si es de un proveedor o de un cliente y, en la ventana de liquidación, se eligen las facturas pendientes con el abono de
-- cada una. Un solo documento puede liquidar facturas de varios proveedores (por ejemplo, el pago de una tarjeta) o de varios clientes:
--   · Débito (proveedores): nota de débito (pago a proveedores) que abona las compras (movimiento_documentos.compra_id, como la
--     generación de transferencias). Detalle contable: cuenta por pagar de cada compra (o la de integración CXP) al debe y el banco al haber.
--   · Crédito (clientes): depósito que cobra las facturas de venta (factura_venta_pagos con el depósito; el saldo de la factura baja).
--     Detalle contable: el banco al debe y la cuenta de integración CXC al haber.
--   El documento queda conciliado con la línea del estado de cuenta y genera su partida.
-- Parte 1: columnas del proveedor o cliente en banco_ec_lineas. Parte 2: función banco_ec_liquidar.
-- Se ejecuta después del script 460. Se puede ejecutar más de una vez.

-- Parte 1 · Columnas
alter table public.banco_ec_lineas
  add column if not exists tercero_tipo text,
  add column if not exists proveedor_id bigint references public.proveedores (id) on delete set null,
  add column if not exists cliente_id bigint references public.clientes (id) on delete set null;
alter table public.banco_ec_lineas drop constraint if exists banco_ec_lineas_tercero_tipo;
alter table public.banco_ec_lineas add constraint banco_ec_lineas_tercero_tipo check (tercero_tipo is null or tercero_tipo in ('PROVEEDOR', 'CLIENTE'));
comment on column public.banco_ec_lineas.tercero_tipo is 'PROVEEDOR o CLIENTE al que corresponde la línea que solo está en el banco (script 591).';
notify pgrst, 'reload schema';

-- Parte 2 · Crear el documento y liquidar las facturas
-- p_docs: [{ "id": compra o factura de venta, "abono": valor en la moneda de la cuenta bancaria }]; la suma es el valor de la línea.
-- Las facturas pueden ser de varios proveedores (o de varios clientes) de la empresa.
drop function if exists public.banco_ec_liquidar(bigint, text, bigint, jsonb, text, numeric);
create or replace function public.banco_ec_liquidar(p_linea bigint, p_tipo text, p_docs jsonb,
                                                    p_descripcion text default null, p_tipo_cambio numeric default 1)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l public.banco_ec_lineas; e public.banco_estados_cuenta; cb public.cuentas_bancarias;
  c record; f public.facturas_venta; d record;
  v_iso text; v_tc numeric := coalesce(nullif(p_tipo_cambio, 0), 1); v_valor numeric; v_suma numeric; v_id bigint; v_folio integer;
  v_linea integer := 0; v_ml numeric; v_cta bigint; v_docs text; v_abono numeric; v_tt text; v_n integer;
  v_nt integer; v_tcod text; v_tnom text; v_ben text; v_doc text;
  v_partida text := null; v_aviso text := null;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede crear documentos desde el estado de cuenta.'; end if;
  if p_tipo not in ('PROVEEDOR', 'CLIENTE') then raise exception 'Indica si la línea es de proveedores o de clientes.'; end if;
  select * into l from public.banco_ec_lineas where id = p_linea for update;
  if l.id is null then raise exception 'La línea no existe.'; end if;
  if l.estado <> 'PENDIENTE' then raise exception 'La línea ya está enlazada o ignorada.'; end if;
  select * into e from public.banco_estados_cuenta where id = l.estado_cuenta_id;
  if e.estado = 'APLICADO' then raise exception 'El estado de cuenta ya se aplicó.'; end if;
  select * into cb from public.cuentas_bancarias where id = e.cuenta_bancaria_id;
  if cb.cuenta_id is null then raise exception 'La cuenta bancaria % no tiene cuenta contable: defínela en Bancos · Cuentas bancarias.', cb.numero; end if;
  select iso into v_iso from public.monedas where id = cb.moneda_id;
  if v_iso = 'GTQ' then v_tc := 1; end if;
  v_valor := greatest(l.debito, l.credito);
  if p_tipo = 'PROVEEDOR' and l.debito <= 0 then raise exception 'Un crédito del banco no es un pago a proveedores: indícalo como cliente.'; end if;
  if p_tipo = 'CLIENTE' and l.credito <= 0 then raise exception 'Un débito del banco no es un cobro a clientes: indícalo como proveedor.'; end if;
  if jsonb_typeof(p_docs) is distinct from 'array' or jsonb_array_length(p_docs) = 0 then raise exception 'Elige las facturas que liquida la línea.'; end if;
  select coalesce(sum(round((x ->> 'abono')::numeric, 2)), 0), count(*), count(distinct (x ->> 'id')) into v_suma, v_n, v_linea from jsonb_array_elements(p_docs) x;
  if v_n <> v_linea then raise exception 'Una factura está repetida.'; end if;
  if exists (select 1 from jsonb_array_elements(p_docs) x where coalesce((x ->> 'abono')::numeric, 0) <= 0) then raise exception 'Cada abono debe ser mayor que cero.'; end if;
  if abs(v_suma - v_valor) > 0.005 then
    raise exception 'Los abonos suman % y la línea del banco es de %: deben ser iguales.', to_char(v_suma, 'FM999,999,999,990.00'), to_char(v_valor, 'FM999,999,999,990.00');
  end if;
  v_linea := 0;
  perform set_config('fin.banco', 'si', true);

  if p_tipo = 'PROVEEDOR' then
    perform 1 from public.compras where id in (select (x ->> 'id')::bigint from jsonb_array_elements(p_docs) x) for update;
    for d in select (x ->> 'id')::bigint as id, round((x ->> 'abono')::numeric, 2) as abono from jsonb_array_elements(p_docs) x loop
      select * into c from public.compras_saldo where id = d.id;
      if c.id is null or c.localidad_id <> e.localidad_id then raise exception 'Una de las compras elegidas no es de la empresa.'; end if;
      if c.estado <> 'ACTIVA' then raise exception 'La compra % está anulada.', c.numero; end if;
      if c.pendiente <= 0 then raise exception 'La compra % ya está pagada.', c.numero; end if;
      if c.moneda_id <> cb.moneda_id and v_iso <> 'GTQ' then raise exception 'La compra % es en otra moneda que la cuenta %.', c.numero, cb.numero; end if;
      -- El pendiente incluye las liquidaciones anteriores y las regularizaciones de anticipos.
      v_abono := case when c.moneda_id = cb.moneda_id then d.abono else round(d.abono / c.tipo_cambio, 2) end;
      if v_abono > c.pendiente + 0.01 then
        raise exception 'El abono a la compra % (%) pasa de su pendiente (%).', c.numero, to_char(v_abono, 'FM999,999,999,990.00'), to_char(c.pendiente, 'FM999,999,999,990.00');
      end if;
    end loop;
    select string_agg(s.tipo_documento || ' ' || coalesce(s.serie || '-', '') || s.documento, ', ' order by s.fecha_documento, s.numero), min(s.tipo_tercero),
           count(distinct coalesce(s.proveedor_id::text, upper(s.proveedor_nombre))), min(s.proveedor_codigo), min(s.proveedor_nombre), min(s.beneficiario)
      into v_docs, v_tt, v_nt, v_tcod, v_tnom, v_ben
      from public.compras_saldo s where s.id in (select (x ->> 'id')::bigint from jsonb_array_elements(p_docs) x);
    if v_nt > 1 then v_tcod := null; v_tnom := 'VARIOS PROVEEDORES'; v_ben := 'VARIOS PROVEEDORES'; end if;
    insert into public.movimientos_bancarios (organizacion_id, localidad_id, cuenta_bancaria_id, tipo, numero_documento, fecha, moneda_id, tipo_cambio, valor,
                                              descripcion, tipo_tercero, tercero_codigo, tercero_nombre, tipo_operacion, deposito_por)
    values (e.organizacion_id, e.localidad_id, cb.id, 'NOTA_DEBITO', nullif(trim(l.documento), ''), l.fecha, cb.moneda_id, v_tc, v_valor,
            left(upper(coalesce(nullif(trim(p_descripcion), ''), 'PAGO ' || v_docs)), 300), coalesce(v_tt, 'PROVEEDOR SERVICIOS'),
            v_tcod, v_tnom, 'PAGO A PROVEEDORES', coalesce(v_ben, v_tnom))
    returning id, folio into v_id, v_folio;
    -- Compras pagadas: el disparador valida el pendiente y guarda el abono en la moneda de la compra.
    insert into public.movimiento_documentos (movimiento_id, tipo, serie, numero, tercero, nombre, valor, valor_ml, abono, abono_ml, fecha, estado, compra_id)
    select v_id, 'FACTURA', s.serie, s.documento, s.proveedor_codigo, s.proveedor_nombre,
           case when s.moneda_id = cb.moneda_id then s.neto else round(s.neto * s.tipo_cambio, 2) end,
           round((case when s.moneda_id = cb.moneda_id then s.neto else round(s.neto * s.tipo_cambio, 2) end) * v_tc, 2),
           x.abono, round(x.abono * v_tc, 2), s.fecha_documento, 'APLICADO', s.id
    from (select (j ->> 'id')::bigint as id, round((j ->> 'abono')::numeric, 2) as abono from jsonb_array_elements(p_docs) j) x
    join public.compras_saldo s on s.id = x.id
    order by s.proveedor_nombre, s.fecha_documento, s.numero;
    -- Detalle contable: cuenta por pagar de cada compra (o la de integración CXP) al debe y el banco al haber.
    select cu.id into v_cta from public.cuentas_integracion ci
      join public.catalogos_cuentas k on k.localidad_id = e.localidad_id join public.cuentas cu on cu.catalogo_id = k.id and cu.codigo = ci.cuenta_codigo
      where ci.localidad_id = e.localidad_id and ci.clave = 'CXP' order by k.activo desc nulls last, k.id desc limit 1;
    for c in select coalesce(x.cuenta_pagar_id, v_cta) as cuenta, sum(d2.abono_ml) as ml, min(x.numero) as numero
             from public.movimiento_documentos d2 join public.compras x on x.id = d2.compra_id
             where d2.movimiento_id = v_id group by 1 order by min(d2.id) loop
      if c.cuenta is null then raise exception 'La compra % no tiene cuenta por pagar y la empresa no tiene la cuenta de integración CXP.', c.numero; end if;
      v_linea := v_linea + 1;
      insert into public.movimiento_lineas (movimiento_id, linea, cuenta_id, debe, haber) values (v_id, v_linea, c.cuenta, c.ml, 0);
    end loop;
    select sum(debe) into v_ml from public.movimiento_lineas where movimiento_id = v_id;
    insert into public.movimiento_lineas (movimiento_id, linea, cuenta_id, debe, haber) values (v_id, v_linea + 1, cb.cuenta_id, 0, v_ml);

  else
    select cu.id into v_cta from public.cuentas_integracion ci
      join public.catalogos_cuentas k on k.localidad_id = e.localidad_id join public.cuentas cu on cu.catalogo_id = k.id and cu.codigo = ci.cuenta_codigo
      where ci.localidad_id = e.localidad_id and ci.clave = 'CXC' order by k.activo desc nulls last, k.id desc limit 1;
    if v_cta is null then raise exception 'Define la cuenta de integración CXC (Contabilidad · Cuentas de integración) para registrar el cobro.'; end if;
    perform 1 from public.facturas_venta where id in (select (x ->> 'id')::bigint from jsonb_array_elements(p_docs) x) for update;
    for d in select (x ->> 'id')::bigint as id, round((x ->> 'abono')::numeric, 2) as abono from jsonb_array_elements(p_docs) x loop
      select * into f from public.facturas_venta where id = d.id;
      if f.id is null or f.localidad_id <> e.localidad_id then raise exception 'Una de las facturas elegidas no es de la empresa.'; end if;
      v_doc := coalesce(f.serie || '-' || f.numero_dte, 'interna ' || f.numero);
      if f.estado = 'ANULADA' then raise exception 'La factura % está anulada.', v_doc; end if;
      if f.moneda_id <> cb.moneda_id and v_iso <> 'GTQ' then raise exception 'La factura % es en otra moneda que la cuenta %.', v_doc, cb.numero; end if;
      if f.saldo <= 0 then raise exception 'La factura % ya está pagada.', v_doc; end if;
      v_abono := case when f.moneda_id = cb.moneda_id then d.abono else round(d.abono / f.tipo_cambio, 2) end;
      if abs(v_abono - f.saldo) <= 0.01 then v_abono := f.saldo; end if;
      if v_abono > f.saldo then raise exception 'El abono a la factura % (%) pasa de su saldo (%).', v_doc, v_abono, f.saldo; end if;
    end loop;
    select string_agg(coalesce(f2.serie || '-' || f2.numero_dte, 'INT ' || f2.numero), ', ' order by f2.fecha_emision, f2.numero),
           count(distinct coalesce(f2.cliente_id::text, upper(coalesce(f2.nit, '')) || '|' || upper(coalesce(f2.nombre, '')))), min(f2.cliente_codigo::text), min(f2.nombre)
      into v_docs, v_nt, v_tcod, v_tnom
      from public.facturas_venta f2 where f2.id in (select (x ->> 'id')::bigint from jsonb_array_elements(p_docs) x);
    if v_nt > 1 then v_tcod := null; v_tnom := 'CLIENTES VARIOS'; end if;
    insert into public.movimientos_bancarios (organizacion_id, localidad_id, cuenta_bancaria_id, tipo, numero_documento, fecha, moneda_id, tipo_cambio, valor,
                                              descripcion, tipo_tercero, tercero_codigo, tercero_nombre, tipo_operacion, deposito_por, clientes_varios)
    values (e.organizacion_id, e.localidad_id, cb.id, 'DEPOSITO', nullif(trim(l.documento), ''), l.fecha, cb.moneda_id, v_tc, v_valor,
            left(upper(coalesce(nullif(trim(p_descripcion), ''), 'COBRO ' || v_docs)), 300), case when v_nt > 1 then 'CLIENTES VARIOS' else 'CLIENTE' end,
            v_tcod, v_tnom, 'DEPOSITOS_RECIBOS', v_tnom, v_nt > 1)
    returning id, folio into v_id, v_folio;
    for d in select (x ->> 'id')::bigint as id, round((x ->> 'abono')::numeric, 2) as abono from jsonb_array_elements(p_docs) x loop
      select * into f from public.facturas_venta where id = d.id;
      v_abono := case when f.moneda_id = cb.moneda_id then d.abono else round(d.abono / f.tipo_cambio, 2) end;
      if abs(v_abono - f.saldo) <= 0.01 then v_abono := f.saldo; end if;
      insert into public.movimiento_documentos (movimiento_id, tipo, serie, numero, tercero, nombre, valor, valor_ml, abono, abono_ml, fecha, estado)
      values (v_id, 'FACTURA', f.serie, coalesce(f.numero_dte, f.numero::text), f.cliente_codigo::text, f.nombre,
              case when f.moneda_id = cb.moneda_id then f.total else round(f.total * f.tipo_cambio, 2) end,
              round((case when f.moneda_id = cb.moneda_id then f.total else round(f.total * f.tipo_cambio, 2) end) * v_tc, 2),
              d.abono, round(d.abono * v_tc, 2), f.fecha_emision::date, 'APLICADO');
      -- El pago baja el saldo de la factura (disparador totalizar_factura_venta).
      insert into public.factura_venta_pagos (factura_id, fecha, forma, documento, banco, valor, usuario, cuenta_bancaria_id, movimiento_id)
      values (f.id, l.fecha, 'DEPÓSITO', coalesce(nullif(trim(l.documento), ''), 'DEP ' || v_folio), cb.numero, v_abono,
              coalesce((select upper(p.usuario) from public.perfiles p where p.id = (select auth.uid())), 'SISTEMA'), cb.id, v_id);
    end loop;
    select sum(abono_ml) into v_ml from public.movimiento_documentos where movimiento_id = v_id;
    insert into public.movimiento_lineas (movimiento_id, linea, cuenta_id, debe, haber) values
      (v_id, 1, cb.cuenta_id, v_ml, 0),
      (v_id, 2, v_cta, 0, v_ml);
  end if;

  update public.banco_ec_lineas set movimiento_id = v_id, estado = 'ENLAZADA', automatica = false, tercero_tipo = p_tipo where id = l.id;
  begin
    v_partida := public.procesar_movimiento_bancario(v_id, 'PARTIDA') ->> 'partida';
  exception when others then
    v_aviso := 'El documento quedó sin partida: ' || sqlerrm;
  end;
  perform set_config('fin.banco', '', true);
  return jsonb_build_object('id', v_id, 'folio', v_folio, 'tipo', case when p_tipo = 'PROVEEDOR' then 'NOTA_DEBITO' else 'DEPOSITO' end,
                            'documentos', v_docs, 'terceros', v_nt, 'tercero', v_tnom, 'partida', v_partida, 'aviso', v_aviso);
end;
$$;
revoke all on function public.banco_ec_liquidar(bigint, text, jsonb, text, numeric) from public, anon;
grant execute on function public.banco_ec_liquidar(bigint, text, jsonb, text, numeric) to authenticated;
notify pgrst, 'reload schema';
