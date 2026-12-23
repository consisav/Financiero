-- 592 · Carga Estado de Cuenta Bancario: liquidación con valores sin factura, borrador por línea y conciliación con todo liquidado.
-- Amplía el script 591:
--   · En la ventana de liquidación, además de las facturas pendientes, se agrega a cada proveedor o cliente un valor sin factura
--     (anticipo, pago a cuenta o factura que todavía no está registrada) con su referencia y su cuenta contable. Si no se indica la
--     cuenta, se usa la de integración: CXP para proveedores y CXC para clientes.
--   · banco_ec_lineas.liquidacion guarda el detalle en preparación (borrador) de la línea: el estado de la línea muestra si está por
--     liquidar, descuadrada (lo que falta) o cuadrada; el documento solo se crea cuando el detalle suma exactamente la línea.
--   · «Aplicar a la conciliación» exige que no quede ninguna línea por liquidar (cada línea enlazada, liquidada o ignorada).
-- Parte 1: columna liquidacion. Parte 2: función banco_ec_liquidar. Parte 3: banco_ec_aplicar con la validación.
-- Se ejecuta después del script 591. Se puede ejecutar más de una vez.

-- Parte 1 · Borrador de la liquidación
alter table public.banco_ec_lineas add column if not exists liquidacion jsonb;
comment on column public.banco_ec_lineas.liquidacion is 'Detalle en preparación de la liquidación de la línea (script 592): proveedores o clientes, facturas con su abono y valores sin factura.';
notify pgrst, 'reload schema';

-- Parte 2 · Crear el documento y liquidar
-- p_docs: elementos de dos formas, en la moneda de la cuenta bancaria; la suma de los abonos es el valor de la línea:
--   { "id": compra o factura de venta, "abono": valor }
--   { "sin_factura": true, "tercero_id": proveedor o cliente, "abono": valor, "referencia": texto, "cuenta_id": cuenta contable (opcional) }
create or replace function public.banco_ec_liquidar(p_linea bigint, p_tipo text, p_docs jsonb,
                                                    p_descripcion text default null, p_tipo_cambio numeric default 1)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l public.banco_ec_lineas; e public.banco_estados_cuenta; cb public.cuentas_bancarias;
  c record; f public.facturas_venta; d record;
  v_iso text; v_tc numeric := coalesce(nullif(p_tipo_cambio, 0), 1); v_valor numeric; v_suma numeric; v_id bigint; v_folio integer;
  v_linea integer := 0; v_ml numeric; v_int bigint; v_docs text; v_abono numeric; v_tt text; v_n integer; v_nf integer;
  v_nt integer; v_tcod text; v_tnom text; v_ben text; v_doc text; v_sin text;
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
  if jsonb_typeof(p_docs) is distinct from 'array' or jsonb_array_length(p_docs) = 0 then raise exception 'Agrega las facturas o los valores que liquida la línea.'; end if;

  -- Detalle normalizado: facturas (id) y valores sin factura (tercero), con su cuenta contable si se indicó.
  create temp table if not exists pg_temp.tmp_liq (n integer, sin boolean, id bigint, tercero_id bigint, abono numeric, referencia text, cuenta_id bigint, codigo text, nombre text) on commit drop;
  truncate pg_temp.tmp_liq;
  insert into pg_temp.tmp_liq (n, sin, id, tercero_id, abono, referencia, cuenta_id)
  select o, coalesce((x ->> 'sin_factura')::boolean, false), nullif(x ->> 'id', '')::bigint, nullif(x ->> 'tercero_id', '')::bigint,
         round(coalesce((x ->> 'abono')::numeric, 0), 2), upper(nullif(trim(x ->> 'referencia'), '')), nullif(x ->> 'cuenta_id', '')::bigint
  from jsonb_array_elements(p_docs) with ordinality j(x, o);
  if exists (select 1 from pg_temp.tmp_liq where abono <= 0) then raise exception 'Cada abono debe ser mayor que cero.'; end if;
  if exists (select 1 from pg_temp.tmp_liq where not sin and id is null) or exists (select 1 from pg_temp.tmp_liq where sin and tercero_id is null) then
    raise exception 'Cada valor del detalle debe tener su factura o, si es sin factura, su %.', lower(p_tipo);
  end if;
  if exists (select id from pg_temp.tmp_liq where not sin group by id having count(*) > 1) then raise exception 'Una factura está repetida.'; end if;
  select sum(abono), count(*) filter (where not sin) into v_suma, v_nf from pg_temp.tmp_liq;
  if abs(v_suma - v_valor) > 0.005 then
    raise exception 'El detalle suma % y la línea del banco es de %: deben ser iguales para liquidar.', to_char(v_suma, 'FM999,999,999,990.00'), to_char(v_valor, 'FM999,999,999,990.00');
  end if;
  -- Valores sin factura: el proveedor o cliente es de la organización y la cuenta, del catálogo de la empresa.
  if p_tipo = 'PROVEEDOR' then
    update pg_temp.tmp_liq t set codigo = p.codigo::text, nombre = coalesce(p.nombre_comercial, p.nombre_fiscal)
      from public.proveedores p where t.sin and p.id = t.tercero_id and p.organizacion_id = e.organizacion_id;
  else
    update pg_temp.tmp_liq t set codigo = k.codigo::text, nombre = k.nombre
      from public.clientes k where t.sin and k.id = t.tercero_id and k.organizacion_id = e.organizacion_id;
  end if;
  if exists (select 1 from pg_temp.tmp_liq where sin and nombre is null) then raise exception 'Uno de los % del detalle no es de la organización.', case when p_tipo = 'PROVEEDOR' then 'proveedores' else 'clientes' end; end if;
  if exists (select 1 from pg_temp.tmp_liq t where t.cuenta_id is not null and not exists (
       select 1 from public.cuentas cu where cu.id = t.cuenta_id and cu.catalogo_id = (select b.catalogo_id from public.cuentas b where b.id = cb.cuenta_id))) then
    raise exception 'La cuenta contable de un valor sin factura no es del catálogo de cuentas de la cuenta bancaria.';
  end if;
  select cu.id into v_int from public.cuentas_integracion ci
    join public.catalogos_cuentas k on k.localidad_id = e.localidad_id join public.cuentas cu on cu.catalogo_id = k.id and cu.codigo = ci.cuenta_codigo
    where ci.localidad_id = e.localidad_id and ci.clave = case when p_tipo = 'PROVEEDOR' then 'CXP' else 'CXC' end order by k.activo desc nulls last, k.id desc limit 1;
  if exists (select 1 from pg_temp.tmp_liq where sin and cuenta_id is null) and v_int is null then
    raise exception 'Indica la cuenta contable del valor sin factura o define la cuenta de integración % (Contabilidad · Cuentas de integración).', case when p_tipo = 'PROVEEDOR' then 'CXP' else 'CXC' end;
  end if;
  select string_agg(coalesce(referencia, 'SIN FACTURA') || ' ' || nombre, ', ' order by n) into v_sin from pg_temp.tmp_liq where sin;
  v_linea := 0;
  perform set_config('fin.banco', 'si', true);

  if p_tipo = 'PROVEEDOR' then
    perform 1 from public.compras where id in (select id from pg_temp.tmp_liq where not sin) for update;
    for d in select id, abono from pg_temp.tmp_liq where not sin loop
      select * into c from public.compras_saldo where id = d.id;
      if c.id is null or c.localidad_id <> e.localidad_id then raise exception 'Una de las compras elegidas no es de la empresa.'; end if;
      if c.estado <> 'ACTIVA' then raise exception 'La compra % está anulada.', c.numero; end if;
      if c.pendiente <= 0 then raise exception 'La compra % ya está pagada.', c.numero; end if;
      if c.moneda_id <> cb.moneda_id and v_iso <> 'GTQ' then raise exception 'La compra % es en otra moneda que la cuenta %.', c.numero, cb.numero; end if;
      v_abono := case when c.moneda_id = cb.moneda_id then d.abono else round(d.abono / c.tipo_cambio, 2) end;
      if v_abono > c.pendiente + 0.01 then
        raise exception 'El abono a la compra % (%) pasa de su pendiente (%).', c.numero, to_char(v_abono, 'FM999,999,999,990.00'), to_char(c.pendiente, 'FM999,999,999,990.00');
      end if;
    end loop;
    select string_agg(s.tipo_documento || ' ' || coalesce(s.serie || '-', '') || s.documento, ', ' order by s.fecha_documento, s.numero), min(s.tipo_tercero), min(s.beneficiario)
      into v_docs, v_tt, v_ben
      from public.compras_saldo s where s.id in (select id from pg_temp.tmp_liq where not sin);
    select count(distinct k), min(cod), min(nom) into v_nt, v_tcod, v_tnom from (
      select coalesce(s.proveedor_id::text, upper(s.proveedor_nombre)) k, s.proveedor_codigo::text cod, s.proveedor_nombre nom from public.compras_saldo s where s.id in (select id from pg_temp.tmp_liq where not sin)
      union all select t.tercero_id::text, t.codigo, t.nombre from pg_temp.tmp_liq t where t.sin) z;
    v_docs := concat_ws(', ', v_docs, v_sin);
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
    from pg_temp.tmp_liq x join public.compras_saldo s on s.id = x.id where not x.sin
    order by s.proveedor_nombre, s.fecha_documento, s.numero;
  else
    if v_nf > 0 and v_int is null then raise exception 'Define la cuenta de integración CXC (Contabilidad · Cuentas de integración) para registrar el cobro.'; end if;
    perform 1 from public.facturas_venta where id in (select id from pg_temp.tmp_liq where not sin) for update;
    for d in select id, abono from pg_temp.tmp_liq where not sin loop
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
    select string_agg(coalesce(f2.serie || '-' || f2.numero_dte, 'INT ' || f2.numero), ', ' order by f2.fecha_emision, f2.numero)
      into v_docs from public.facturas_venta f2 where f2.id in (select id from pg_temp.tmp_liq where not sin);
    select count(distinct k), min(cod), min(nom) into v_nt, v_tcod, v_tnom from (
      select coalesce(f2.cliente_id::text, upper(coalesce(f2.nit, '')) || '|' || upper(coalesce(f2.nombre, ''))) k, f2.cliente_codigo::text cod, f2.nombre nom
        from public.facturas_venta f2 where f2.id in (select id from pg_temp.tmp_liq where not sin)
      union all select t.tercero_id::text, t.codigo, t.nombre from pg_temp.tmp_liq t where t.sin) z;
    v_docs := concat_ws(', ', v_docs, v_sin);
    if v_nt > 1 then v_tcod := null; v_tnom := 'CLIENTES VARIOS'; end if;
    insert into public.movimientos_bancarios (organizacion_id, localidad_id, cuenta_bancaria_id, tipo, numero_documento, fecha, moneda_id, tipo_cambio, valor,
                                              descripcion, tipo_tercero, tercero_codigo, tercero_nombre, tipo_operacion, deposito_por, clientes_varios)
    values (e.organizacion_id, e.localidad_id, cb.id, 'DEPOSITO', nullif(trim(l.documento), ''), l.fecha, cb.moneda_id, v_tc, v_valor,
            left(upper(coalesce(nullif(trim(p_descripcion), ''), 'COBRO ' || v_docs)), 300), case when v_nt > 1 then 'CLIENTES VARIOS' else 'CLIENTE' end,
            v_tcod, v_tnom, 'DEPOSITOS_RECIBOS', v_tnom, v_nt > 1)
    returning id, folio into v_id, v_folio;
    for d in select id, abono from pg_temp.tmp_liq where not sin order by n loop
      select * into f from public.facturas_venta where id = d.id;
      v_abono := case when f.moneda_id = cb.moneda_id then d.abono else round(d.abono / f.tipo_cambio, 2) end;
      if abs(v_abono - f.saldo) <= 0.01 then v_abono := f.saldo; end if;
      insert into public.movimiento_documentos (movimiento_id, tipo, serie, numero, tercero, nombre, valor, valor_ml, abono, abono_ml, fecha, estado)
      values (v_id, 'FACTURA', f.serie, coalesce(f.numero_dte, f.numero::text), f.cliente_codigo::text, f.nombre,
              case when f.moneda_id = cb.moneda_id then f.total else round(f.total * f.tipo_cambio, 2) end,
              round((case when f.moneda_id = cb.moneda_id then f.total else round(f.total * f.tipo_cambio, 2) end) * v_tc, 2),
              d.abono, round(d.abono * v_tc, 2), f.fecha_emision::date, 'APLICADO');
      insert into public.factura_venta_pagos (factura_id, fecha, forma, documento, banco, valor, usuario, cuenta_bancaria_id, movimiento_id)
      values (f.id, l.fecha, 'DEPÓSITO', coalesce(nullif(trim(l.documento), ''), 'DEP ' || v_folio), cb.numero, v_abono,
              coalesce((select upper(p.usuario) from public.perfiles p where p.id = (select auth.uid())), 'SISTEMA'), cb.id, v_id);
    end loop;
  end if;

  -- Valores sin factura: documento OTRO con su referencia (no abonan ninguna factura).
  insert into public.movimiento_documentos (movimiento_id, tipo, serie, numero, tercero, nombre, valor, valor_ml, abono, abono_ml, fecha, estado)
  select v_id, 'OTRO', null, coalesce(t.referencia, 'SIN FACTURA'), t.codigo, t.nombre, t.abono, round(t.abono * v_tc, 2), t.abono, round(t.abono * v_tc, 2), l.fecha, 'APLICADO'
  from pg_temp.tmp_liq t where t.sin order by t.n;

  -- Detalle contable (la misma operación que la ventana muestra antes de crear el documento).
  if p_tipo = 'PROVEEDOR' then
    for c in select cuenta, sum(ml) ml, min(numero) numero from (
               select coalesce(x.cuenta_pagar_id, v_int) cuenta, round(t.abono * v_tc, 2) ml, x.numero::text numero, t.n from pg_temp.tmp_liq t join public.compras x on x.id = t.id where not t.sin
               union all select coalesce(t.cuenta_id, v_int), round(t.abono * v_tc, 2), coalesce(t.referencia, 'SIN FACTURA'), t.n from pg_temp.tmp_liq t where t.sin) z
             group by cuenta order by min(n) loop
      if c.cuenta is null then raise exception 'La compra % no tiene cuenta por pagar y la empresa no tiene la cuenta de integración CXP.', c.numero; end if;
      v_linea := v_linea + 1;
      insert into public.movimiento_lineas (movimiento_id, linea, cuenta_id, debe, haber) values (v_id, v_linea, c.cuenta, c.ml, 0);
    end loop;
    select sum(debe) into v_ml from public.movimiento_lineas where movimiento_id = v_id;
    insert into public.movimiento_lineas (movimiento_id, linea, cuenta_id, debe, haber) values (v_id, v_linea + 1, cb.cuenta_id, 0, v_ml);
  else
    select sum(round(abono * v_tc, 2)) into v_ml from pg_temp.tmp_liq;
    insert into public.movimiento_lineas (movimiento_id, linea, cuenta_id, debe, haber) values (v_id, 1, cb.cuenta_id, v_ml, 0);
    v_linea := 1;
    for c in select cuenta, sum(ml) ml from (
               select case when t.sin then coalesce(t.cuenta_id, v_int) else v_int end cuenta, round(t.abono * v_tc, 2) ml, t.n from pg_temp.tmp_liq t) z
             group by cuenta order by min(n) loop
      v_linea := v_linea + 1;
      insert into public.movimiento_lineas (movimiento_id, linea, cuenta_id, debe, haber) values (v_id, v_linea, c.cuenta, 0, c.ml);
    end loop;
  end if;

  update public.banco_ec_lineas set movimiento_id = v_id, estado = 'ENLAZADA', automatica = false, tercero_tipo = p_tipo, liquidacion = null where id = l.id;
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

-- Parte 3 · Aplicar a la conciliación solo con todas las líneas liquidadas, enlazadas o ignoradas
create or replace function public.banco_ec_aplicar(p_estado bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  e public.banco_estados_cuenta; cb public.cuentas_bancarias; c public.conciliaciones; v_n integer; v_tc numeric := 1; v_fin date;
  v_quien text := coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede aplicar estados de cuenta.'; end if;
  select * into e from public.banco_estados_cuenta where id = p_estado for update;
  if e.id is null then raise exception 'El estado de cuenta no existe.'; end if;
  if e.estado = 'APLICADO' then raise exception 'El estado de cuenta ya se aplicó.'; end if;
  select count(*) into v_n from public.banco_ec_lineas where estado_cuenta_id = e.id and estado = 'PENDIENTE';
  if v_n > 0 then
    raise exception 'Quedan % línea(s) por liquidar: cada línea debe quedar enlazada, liquidada o ignorada antes de conciliar con el banco.', v_n;
  end if;
  select * into cb from public.cuentas_bancarias where id = e.cuenta_bancaria_id;
  select * into c from public.conciliaciones where cuenta_bancaria_id = e.cuenta_bancaria_id and anio = e.anio and mes = e.mes;
  if c.estado = 'CERRADA' then raise exception 'La conciliación de %/% ya está cerrada: reversa su cierre para aplicar el estado de cuenta.', e.mes, e.anio; end if;
  v_fin := (make_date(e.anio, e.mes, 1) + interval '1 month - 1 day')::date;
  if (select iso from public.monedas where id = cb.moneda_id) <> 'GTQ' then
    v_tc := coalesce((select t.valor_venta from public.tipos_cambio t where t.moneda_id = cb.moneda_id and t.fecha <= v_fin order by t.fecha desc limit 1), 1);
  end if;
  perform set_config('fin.banco', 'si', true);
  update public.movimientos_bancarios m set conciliado = true, fecha_conciliado = least(l.fecha, v_fin)
  from public.banco_ec_lineas l where l.estado_cuenta_id = e.id and l.estado = 'ENLAZADA' and l.movimiento_id = m.id and m.estado = 'ACTIVO';
  get diagnostics v_n = row_count;
  if c.id is null then
    insert into public.conciliaciones (organizacion_id, localidad_id, cuenta_bancaria_id, anio, mes, saldo_banco, saldo_banco_ml, observaciones)
    values (e.organizacion_id, e.localidad_id, e.cuenta_bancaria_id, e.anio, e.mes, e.saldo_final, round(e.saldo_final * v_tc, 2), 'Saldo del estado de cuenta cargado (' || coalesce(e.archivo, 'archivo') || ').');
  else
    update public.conciliaciones set saldo_banco = e.saldo_final, saldo_banco_ml = round(e.saldo_final * v_tc, 2) where id = c.id;
  end if;
  perform set_config('fin.banco', '', true);
  perform set_config('fin.banco_ec', 'si', true);
  update public.banco_estados_cuenta set estado = 'APLICADO', aplicado_por = v_quien, aplicado_en = now() where id = e.id;
  perform set_config('fin.banco_ec', '', true);
  return jsonb_build_object('conciliados', v_n, 'saldo_banco', e.saldo_final);
end;
$$;
notify pgrst, 'reload schema';
