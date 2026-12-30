-- Lotificaciones · 2 de 2: procesos. Contratos con su plan de pagos, recibos, desembolsos, facturas, anulaciones, servicios,
-- boletas y contabilización automática. Necesita el script 682. Se puede ejecutar de nuevo y no borra información.
set lock_timeout = '20s';

-- ---------- 1. Utilidades ----------
create or replace function public.lot_exige(p_org bigint) returns void language plpgsql stable security definer set search_path = '' as $f$
begin
  if p_org is null then raise exception 'El registro no existe.'; end if;
  if not public.lot_edita(p_org) then raise exception 'No tienes permiso para operar lotificaciones en esta organización.'; end if;
end;
$f$;
create or replace function public.lot_hoy() returns date language sql stable set search_path = '' as $f$ select (now() at time zone 'America/Guatemala')::date $f$;
create or replace function public.lot_fecha(p date) returns date language plpgsql stable set search_path = '' as $f$
begin if p is null then raise exception 'Indica la fecha.'; end if; if p > public.lot_hoy() then raise exception 'La fecha no puede ser futura.'; end if; return p; end;
$f$;
create or replace function public.lot_cuenta(p_loc bigint, p_concepto text) returns text language plpgsql stable security definer set search_path = '' as $f$
declare v text;
begin
  select nullif(trim(cuenta_codigo), '') into v from public.lot_cuentas where localidad_id = p_loc and concepto = p_concepto;
  if v is null then raise exception 'Falta la cuenta contable de «%» en Catálogos › Cuentas contables.', p_concepto; end if;
  return v;
end;
$f$;
create or replace function public.lot_cuenta_banco(p_cuenta bigint, p_loc bigint) returns text language sql stable security definer set search_path = '' as $f$
  select coalesce((select coalesce((select c.codigo from public.cuentas c where c.id = b.cuenta_id), nullif(trim(b.cuenta_codigo), '')) from public.cuentas_bancarias b where b.id = p_cuenta), public.lot_cuenta(p_loc, 'BANCO'));
$f$;
-- Solo si el 684 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regclass('public.lot_propuestas_resumen') is null then execute $ant$
create or replace function public.lot_catalogos_base(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_n integer := 0; k integer;
begin
  perform public.lot_exige((select organizacion_id from public.localidades where id = p_loc));
  insert into public.lot_parametros (organizacion_id, localidad_id) values (0, p_loc) on conflict (localidad_id) do nothing;
  insert into public.lot_cuentas (organizacion_id, localidad_id, concepto) select 0, p_loc, x from unnest(array['CLIENTES DE LOTES', 'VENTAS DE LOTES', 'INTERESES GANADOS', 'BONOS Y DESCUENTOS', 'IVA POR PAGAR', 'CAJA', 'BANCO', 'SERVICIOS POR COBRAR', 'INGRESOS POR SERVICIOS', 'MORA', 'RECONEXIÓN', 'OTROS COBROS', 'GASTOS DE CIERRE', 'RETENCIONES A CLIENTES']) x on conflict (localidad_id, concepto) do nothing;
  insert into public.lot_cobros_adicionales (organizacion_id, localidad_id, codigo, nombre) select 0, p_loc, o, n from unnest(array['MORA', 'RECONEXIÓN', 'GASTOS ADMINISTRATIVOS', 'ESCRITURACIÓN']) with ordinality t(n, o) on conflict (localidad_id, codigo) do nothing; get diagnostics k = row_count; v_n := v_n + k;
  insert into public.lot_motivos (organizacion_id, localidad_id, codigo, nombre, genera_cheque) values (0, p_loc, 1, 'ERROR EN EL RECIBO', false), (0, p_loc, 2, 'CHEQUE RECHAZADO', false), (0, p_loc, 3, 'DEVOLUCIÓN DE PAGO AL CLIENTE', true), (0, p_loc, 4, 'DESISTIMIENTO DE LA COMPRA', true), (0, p_loc, 5, 'INCUMPLIMIENTO DE PAGO', false) on conflict (localidad_id, codigo) do nothing; get diagnostics k = row_count; v_n := v_n + k;
  insert into public.lot_conceptos_desembolso (organizacion_id, localidad_id, codigo, nombre, rubro) values (0, p_loc, 1, 'DESEMBOLSO DEL BANCO', 'DESEMBOLSO'), (0, p_loc, 2, 'GASTOS DE CIERRE', 'OTRO') on conflict (localidad_id, codigo) do nothing; get diagnostics k = row_count; v_n := v_n + k;
  insert into public.lot_estados_fha (organizacion_id, localidad_id, codigo, nombre) select 0, p_loc, o, n from unnest(array['EN TRÁMITE', 'INGRESADO', 'APROBADO', 'RECHAZADO', 'RESGUARDO EMITIDO', 'ESCRITURADO']) with ordinality t(n, o) on conflict (localidad_id, codigo) do nothing; get diagnostics k = row_count; v_n := v_n + k;
  insert into public.lot_vigencias (organizacion_id, localidad_id, tipo, codigo, valor, fecha_inicio) values (0, p_loc, 'MORA', 1, 0, public.lot_hoy()), (0, p_loc, 'RECONEXIÓN', 1, 0, public.lot_hoy()) on conflict (localidad_id, tipo, codigo) do nothing; get diagnostics k = row_count;
  return v_n + k;
end;
$f$
$ant$; end if; end $guarda$;

-- Documento en Caja y Bancos: depósito, nota de crédito, cheque o nota de débito. No se repite el mismo depósito en la cuenta.
create or replace function public.lot_movimiento_int(p_loc bigint, p_cuenta bigint, p_tipo text, p_documento text, p_fecha date, p_valor numeric, p_descripcion text, p_codigo text, p_nombre text) returns bigint language plpgsql security definer set search_path = '' as $f$
declare b public.cuentas_bancarias; v_id bigint; v_folio integer;
begin
  select * into b from public.cuentas_bancarias where id = p_cuenta and localidad_id = p_loc;
  if b.id is null then raise exception 'Elige la cuenta bancaria de la empresa.'; end if;
  if (select iso from public.monedas where id = b.moneda_id) is distinct from 'GTQ' then raise exception 'La cuenta bancaria debe ser en quetzales.'; end if;
  if p_tipo in ('DEPOSITO', 'NOTA_CREDITO') then
    if coalesce(trim(p_documento), '') = '' then raise exception 'Indica el número del depósito para registrarlo en Bancos.'; end if;
    select m.folio into v_folio from public.movimientos_bancarios m where m.cuenta_bancaria_id = b.id and m.estado = 'ACTIVO' and m.tipo in ('DEPOSITO', 'NOTA_CREDITO') and upper(trim(m.numero_documento)) = upper(trim(p_documento)) limit 1;
    if found then raise exception 'El depósito % ya está en Bancos en la cuenta % (folio %).', p_documento, b.numero, v_folio; end if;
  end if;
  insert into public.movimientos_bancarios (organizacion_id, localidad_id, cuenta_bancaria_id, tipo, numero_documento, fecha, moneda_id, tipo_cambio, valor, descripcion, tipo_tercero, tercero_codigo, tercero_nombre, deposito_por)
  values (b.organizacion_id, p_loc, b.id, p_tipo, nullif(upper(trim(p_documento)), ''), p_fecha, b.moneda_id, 1, p_valor, left(upper(p_descripcion), 300), 'OTRO', p_codigo, p_nombre, p_nombre) returning id into v_id;
  return v_id;
end;
$f$;
create or replace function public.lot_movimiento_anular_int(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare m public.movimientos_bancarios;
begin
  if p_id is null then return; end if;
  select * into m from public.movimientos_bancarios where id = p_id for update;
  if m.id is null or m.estado = 'ANULADO' then return; end if;
  if m.conciliado then raise exception 'El documento % de Bancos ya está conciliado: quita primero su conciliación.', m.folio; end if;
  perform set_config('fin.banco', 'si', true);
  update public.movimientos_bancarios set estado = 'ANULADO', anulado_por = coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA'), anulado_en = now(), motivo_anulacion = left(upper(p_motivo), 200) where id = m.id;
  perform set_config('fin.banco', '', true);
end;
$f$;

-- ---------- 2. Contratos ----------
-- Plan de pagos: reserva, enganche fraccionado y cuotas niveladas con interés sobre saldo. La última cuota ajusta los centavos.
create or replace function public.lot_plan(p jsonb) returns jsonb language plpgsql stable set search_path = '' as $f$
declare v_precio numeric := coalesce((p->>'precio_venta')::numeric, 0); v_desc numeric := coalesce((p->>'descuento')::numeric, 0); v_eng numeric := coalesce((p->>'enganche')::numeric, 0); v_bono numeric := coalesce((p->>'bono')::numeric, 0); v_res numeric := coalesce((p->>'reserva')::numeric, 0);
  v_meses integer := coalesce((p->>'meses_enganche')::integer, 0); v_fin text := coalesce(p->>'financia', 'PROPIO'); v_n integer := coalesce((p->>'num_cuotas')::integer, 1); v_paso integer := case p->>'frecuencia' when 'BIMESTRAL' then 2 when 'TRIMESTRAL' then 3 when 'CUATRIMESTRAL' then 4 else 1 end;
  v_i numeric := coalesce((p->>'pct_intereses')::numeric, 0) * v_paso / 1200; v_mes date := date_trunc('month', (p->>'fecha_compra')::date)::date; k integer := 0; m integer := 0; x integer; v_resto numeric; v_ne integer; v_cap numeric; v_int numeric; v_cuota numeric := 0; v_saldo numeric; v_s numeric; j jsonb := '[]'::jsonb; v_ti numeric := 0;
begin
  if v_precio <= 0 then raise exception 'El precio de venta debe ser mayor que cero.'; end if;
  if v_mes is null then raise exception 'Indica la fecha de compra.'; end if;
  if least(v_desc, v_eng, v_bono, v_res) < 0 then raise exception 'Los valores no pueden ser negativos.'; end if;
  if v_eng + v_desc > v_precio then raise exception 'El enganche y el descuento son mayores que el precio de venta.'; end if;
  if v_res + v_bono > v_eng then raise exception 'La reserva y el bono son mayores que el enganche.'; end if;
  v_s := v_precio - v_desc - v_bono;
  if v_res > 0 then k := k + 1; v_s := v_s - v_res; j := j || jsonb_build_object('numero', k, 'tipo', 'RESERVA', 'fecha', (v_mes + interval '1 month - 1 day')::date, 'capital', v_res, 'interes', 0, 'saldo', v_s); m := 1; end if;
  v_resto := v_eng - v_bono - v_res; v_ne := greatest(1, v_meses - m);
  if v_resto > 0 then
    for x in 1..v_ne loop
      v_cap := case when x = v_ne then v_resto - round(v_resto / v_ne, 2) * (v_ne - 1) else round(v_resto / v_ne, 2) end; k := k + 1; v_s := v_s - v_cap;
      j := j || jsonb_build_object('numero', k, 'tipo', 'ENGANCHE', 'fecha', (v_mes + make_interval(months => m + 1) - interval '1 day')::date, 'capital', v_cap, 'interes', 0, 'saldo', v_s); m := m + 1;
    end loop;
  end if;
  v_saldo := v_precio - v_eng - v_desc;
  if v_fin <> 'PROPIO' then v_n := 1; v_i := 0; v_paso := 1; end if;
  if v_saldo > 0 then
    v_cuota := case when v_i = 0 then round(v_saldo / v_n, 2) else round(v_saldo * (v_i * power(1 + v_i, v_n)) / (power(1 + v_i, v_n) - 1), 2) end;
    if m > 0 then m := m - 1 + v_paso; else m := case when v_fin = 'PROPIO' then v_paso else 0 end; end if;
    for x in 1..v_n loop
      v_int := round(v_saldo * v_i, 2); v_cap := case when x = v_n then v_saldo else least(v_saldo, v_cuota - v_int) end; v_saldo := v_saldo - v_cap; v_ti := v_ti + v_int; k := k + 1;
      j := j || jsonb_build_object('numero', k, 'tipo', case when v_fin = 'BANCO' then 'DESEMBOLSO' else 'CUOTA' end, 'fecha', (v_mes + make_interval(months => m + 1) - interval '1 day')::date, 'capital', v_cap, 'interes', v_int, 'saldo', v_saldo); m := m + v_paso;
    end loop;
  end if;
  return jsonb_build_object('cuota', v_cuota, 'intereses', v_ti, 'cuotas', j);
end;
$f$;

-- El contrato queda cancelado al pagar su última cuota, y el lote con él.
create or replace function public.lot_contrato_estado_int(p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.lot_contratos; v_saldo numeric;
begin
  select * into c from public.lot_contratos where id = p_id; if c.estado = 'ANULADO' then return; end if;
  select coalesce(sum(saldo), 0) into v_saldo from public.lot_cuotas where contrato_id = p_id;
  update public.lot_contratos set estado = case when c.escritura_numero is not null and c.escritura_fecha is not null then 'ESCRITURADO' when v_saldo = 0 then 'CANCELADO' else 'VIGENTE' end where id = p_id;
  perform set_config('fin.lotes', 'si', true);
  update public.lot_lotes set estado = case when v_saldo = 0 then 'CANCELADO' else 'FINANCIADO' end, cliente_id = c.cliente_id where id = c.lote_id;
  perform set_config('fin.lotes', '', true);
end;
$f$;

create or replace function public.lot_contrato_guardar(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare c public.lot_contratos; n public.lot_contratos; l public.lot_lotes; v_plan jsonb; v_mov boolean := false; v_rehace boolean := true;
begin
  if p_id is not null then
    select * into c from public.lot_contratos where id = p_id for update; perform public.lot_exige(c.organizacion_id);
    if c.estado = 'ANULADO' then raise exception 'El contrato está anulado.'; end if;
    v_mov := exists (select 1 from public.lot_cuotas where contrato_id = p_id and pagado > 0) or exists (select 1 from public.lot_facturas where contrato_id = p_id and estado = 'OPERADO');
  else perform public.lot_exige((select organizacion_id from public.localidades where id = p_loc)); end if;
  n := jsonb_populate_record(c, p - array['id', 'organizacion_id', 'localidad_id', 'numero', 'pct_enganche', 'saldo_financiar', 'valor_cuota', 'total_intereses', 'estado', 'anulado_en', 'motivo_anulacion', 'clave_anterior', 'creado_por', 'creado_por_nombre', 'creado_en', 'modificado_por', 'modificado_por_nombre', 'modificado_en']);
  n.localidad_id := coalesce(c.localidad_id, p_loc);
  if n.cliente_id is null then raise exception 'Elige el cliente.'; end if;
  if n.lote_id is null then raise exception 'Elige el lote.'; end if;
  n.descuento := round(coalesce(n.descuento, 0), 2); n.enganche := round(coalesce(n.enganche, 0), 2); n.bono := round(coalesce(n.bono, 0), 2); n.reserva := round(coalesce(n.reserva, 0), 2); n.precio_venta := round(n.precio_venta, 2);
  n.meses_enganche := coalesce(n.meses_enganche, 1); n.financia := coalesce(n.financia, 'PROPIO'); n.pct_intereses := coalesce(n.pct_intereses, 0); n.frecuencia := coalesce(n.frecuencia, 'MENSUAL'); n.num_cuotas := coalesce(n.num_cuotas, 1);
  if n.financia <> 'PROPIO' then n.num_cuotas := 1; n.pct_intereses := 0; n.frecuencia := 'MENSUAL'; end if;
  if (n.escritura_numero is null) <> (n.escritura_fecha is null) then raise exception 'Para escriturar indica el número y la fecha de la escritura.'; end if;
  select * into l from public.lot_lotes where id = n.lote_id for update;
  if l.localidad_id is distinct from n.localidad_id then raise exception 'El lote no es de la empresa.'; end if;
  if p_id is null or c.lote_id <> n.lote_id then
    if l.estado <> 'INVENTARIO' then raise exception 'El lote % está %: solo se vende un lote en inventario.', l.codigo, lower(l.estado); end if;
  end if;
  if p_id is not null then
    v_rehace := (c.lote_id, c.fecha_compra, c.precio_venta, c.descuento, c.enganche, c.bono, c.reserva, c.meses_enganche, c.financia, c.pct_intereses, c.frecuencia, c.num_cuotas) is distinct from (n.lote_id, n.fecha_compra, n.precio_venta, n.descuento, n.enganche, n.bono, n.reserva, n.meses_enganche, n.financia, n.pct_intereses, n.frecuencia, n.num_cuotas);
    if v_rehace and v_mov then raise exception 'El contrato ya tiene pagos o factura: el lote, la fecha, los valores y el plazo no se cambian.'; end if;
    if c.cliente_id <> n.cliente_id and exists (select 1 from public.lot_facturas where contrato_id = p_id and estado = 'OPERADO') then raise exception 'El contrato ya está facturado: para cambiar el cliente anula primero la factura.'; end if;
  end if;
  v_plan := public.lot_plan(to_jsonb(n)); if v_rehace then n.valor_cuota := (v_plan->>'cuota')::numeric; n.total_intereses := (v_plan->>'intereses')::numeric; end if;
  if p_id is null then
    select u.constructora_id into n.constructora_id from public.lot_urbanizaciones u where u.id = l.urbanizacion_id;
    perform pg_advisory_xact_lock(4731, n.constructora_id::integer);
    select coalesce(max(numero), 0) + 1 into n.numero from public.lot_contratos where constructora_id = n.constructora_id;
    insert into public.lot_contratos (organizacion_id, localidad_id, constructora_id, numero, cliente_id, lote_id, fecha_compra, precio_venta) values (0, n.localidad_id, n.constructora_id, n.numero, n.cliente_id, n.lote_id, n.fecha_compra, n.precio_venta) returning id into p_id;
  else
    if c.lote_id <> n.lote_id then
      if (select constructora_id from public.lot_urbanizaciones where id = l.urbanizacion_id) <> c.constructora_id then raise exception 'El lote nuevo es de otra constructora: anula este contrato y crea otro.'; end if;
      perform set_config('fin.lotes', 'si', true); update public.lot_lotes set estado = 'INVENTARIO', cliente_id = null where id = c.lote_id; perform set_config('fin.lotes', '', true);
    elsif c.cliente_id <> n.cliente_id then
      insert into public.lot_lote_clientes (organizacion_id, localidad_id, lote_id, cliente_id, desde, hasta, motivo) values (0, c.localidad_id, c.lote_id, c.cliente_id, c.fecha_compra, public.lot_hoy(), 'CESIÓN DEL CONTRATO');
      update public.lot_lotes set cliente_anterior_id = c.cliente_id where id = c.lote_id;
    end if;
  end if;
  update public.lot_contratos set contrato_real = n.contrato_real, cliente_id = n.cliente_id, lote_id = n.lote_id, vendedor_id = n.vendedor_id, area = coalesce(nullif(n.area, 0), l.area), fecha_compra = n.fecha_compra, precio_venta = n.precio_venta, descuento = n.descuento, enganche = n.enganche, bono = n.bono, reserva = n.reserva,
    meses_enganche = n.meses_enganche, financia = n.financia, pct_intereses = n.pct_intereses, frecuencia = n.frecuencia, num_cuotas = n.num_cuotas, valor_cuota = coalesce(n.valor_cuota, 0), total_intereses = coalesce(n.total_intereses, 0), observaciones = n.observaciones,
    caso_fha = n.caso_fha, estado_fha_id = n.estado_fha_id, fecha_ingreso_fha = n.fecha_ingreso_fha, mercadeo_apr = coalesce(n.mercadeo_apr, false), mercadeo_fecha = n.mercadeo_fecha, tecnica_apr = coalesce(n.tecnica_apr, false), tecnica_fecha = n.tecnica_fecha, credito_apr = coalesce(n.credito_apr, false), credito_fecha = n.credito_fecha,
    resguardo = n.resguardo, precio_fha = coalesce(n.precio_fha, 0), inversion_inicial = coalesce(n.inversion_inicial, 0), tasa_fha = coalesce(n.tasa_fha, 0), prima_fha = coalesce(n.prima_fha, 0), tasa_admon = coalesce(n.tasa_admon, 0), escritura_numero = n.escritura_numero, escritura_fecha = n.escritura_fecha, licencia_construccion = n.licencia_construccion where id = p_id;
  if v_rehace then
    delete from public.lot_cuotas where contrato_id = p_id;
    insert into public.lot_cuotas (organizacion_id, localidad_id, contrato_id, numero, tipo, fecha, capital, interes, saldo_capital) select 0, n.localidad_id, p_id, x.numero, x.tipo, x.fecha, x.capital, x.interes, x.saldo from jsonb_to_recordset(v_plan->'cuotas') x(numero integer, tipo text, fecha date, capital numeric, interes numeric, saldo numeric);
  end if;
  perform public.lot_contrato_estado_int(p_id);
  return p_id;
end;
$f$;

-- ---------- 3. Recibos ----------
-- Rebaja lo más antiguo: primero los intereses y luego el capital de cada cuota, o los cobros de servicios del lote.
create or replace function public.lot_aplicar_int(p_recibo bigint, p_desembolso bigint, p_contrato bigint, p_lote bigint, p_valor numeric) returns void language plpgsql security definer set search_path = '' as $f$
declare x record; v_resto numeric := p_valor; v_i numeric; v_c numeric;
begin
  if p_contrato is not null then
    for x in select * from public.lot_cuotas where contrato_id = p_contrato and saldo > 0 order by case when p_desembolso is not null and tipo = 'DESEMBOLSO' then 0 else 1 end, numero for update loop
      exit when v_resto <= 0; v_i := least(v_resto, x.interes - x.pagado_interes); v_c := least(v_resto - v_i, x.capital - x.pagado_capital); v_resto := v_resto - v_i - v_c;
      update public.lot_cuotas set pagado_interes = pagado_interes + v_i, pagado_capital = pagado_capital + v_c where id = x.id;
      insert into public.lot_aplicaciones (organizacion_id, localidad_id, recibo_id, desembolso_id, cuota_id, capital, interes) values (0, x.localidad_id, p_recibo, p_desembolso, x.id, v_c, v_i);
    end loop;
    if v_resto > 0 then raise exception 'El contrato debe Q % y se le aplican Q %.', p_valor - v_resto, p_valor; end if;
  else
    for x in select * from public.lot_cobros where lote_id = p_lote and estado = 'FACTURADO' and saldo > 0 order by anio, mes, id for update loop
      exit when v_resto <= 0; v_c := least(v_resto, x.saldo); v_resto := v_resto - v_c;
      update public.lot_cobros set pagado = pagado + v_c where id = x.id;
      insert into public.lot_aplicaciones (organizacion_id, localidad_id, recibo_id, cobro_id, capital) values (0, x.localidad_id, p_recibo, x.id, v_c);
    end loop;
    if v_resto > 0 then raise exception 'El lote debe Q % de servicios facturados y se le aplican Q %.', p_valor - v_resto, p_valor; end if;
  end if;
end;
$f$;
create or replace function public.lot_desaplicar_int(p_recibo bigint, p_desembolso bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare x record;
begin
  for x in select * from public.lot_aplicaciones where (p_recibo is not null and recibo_id = p_recibo) or (p_desembolso is not null and desembolso_id = p_desembolso) loop
    if x.cuota_id is not null then update public.lot_cuotas set pagado_capital = pagado_capital - x.capital, pagado_interes = pagado_interes - x.interes where id = x.cuota_id;
    else update public.lot_cobros set pagado = pagado - x.capital where id = x.cobro_id; end if;
  end loop;
  delete from public.lot_aplicaciones where (p_recibo is not null and recibo_id = p_recibo) or (p_desembolso is not null and desembolso_id = p_desembolso);
end;
$f$;
create or replace function public.lot_recibo_int(p_clase text, p_mov text, p_contrato bigint, p_lote bigint, p_cliente bigint, p_fecha date, p_concepto text, p_formas jsonb, p_total numeric, p_otros numeric default 0, p_otros_id bigint default null, p_origen bigint default null) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_loc bigint; f jsonb := coalesce(p_formas, '{}'::jsonb); v_e numeric; v_c numeric; v_d numeric; v_t numeric; v_cta bigint := nullif(f->>'cuenta_bancaria_id', '')::bigint; v_id bigint; v_n integer; v_serie text;
begin
  select localidad_id into v_loc from public.lot_lotes where id = p_lote; perform public.lot_fecha(p_fecha);
  v_e := round(coalesce(nullif(f->>'efectivo', '')::numeric, 0), 2); v_c := round(coalesce(nullif(f->>'cheque', '')::numeric, 0), 2); v_d := round(coalesce(nullif(f->>'deposito', '')::numeric, 0), 2); v_t := round(coalesce(nullif(f->>'transferencia', '')::numeric, 0), 2);
  if coalesce(p_total, 0) <= 0 then raise exception 'El valor debe ser mayor que cero.'; end if;
  if v_e + v_c + v_d + v_t <> p_total then raise exception 'Las formas de pago suman Q % y el recibo es de Q %.', v_e + v_c + v_d + v_t, p_total; end if;
  if v_c + v_d + v_t > 0 and v_cta is null then raise exception 'Elige la cuenta bancaria.'; end if;
  if v_cta is not null and not exists (select 1 from public.cuentas_bancarias where id = v_cta and localidad_id = v_loc) then raise exception 'La cuenta bancaria no es de la empresa.'; end if;
  select serie_recibos into v_serie from public.lot_parametros where localidad_id = v_loc; v_serie := coalesce(v_serie, 'A');
  perform pg_advisory_xact_lock(4732, v_loc::integer);
  select coalesce(max(numero), 0) + 1 into v_n from public.lot_recibos where localidad_id = v_loc and movimiento = p_mov and serie = v_serie;
  insert into public.lot_recibos (organizacion_id, localidad_id, clase, movimiento, serie, numero, recibo_fisico, fecha, contrato_id, lote_id, cliente_id, concepto, efectivo, cheque, deposito, transferencia, otros, otros_id, cuenta_bancaria_id, documento, fecha_documento, origen_id)
  values (0, v_loc, p_clase, p_mov, v_serie, v_n, nullif(upper(trim(f->>'recibo_fisico')), ''), p_fecha, p_contrato, p_lote, p_cliente, left(upper(trim(p_concepto)), 300), v_e, v_c, v_d, v_t, coalesce(p_otros, 0), p_otros_id, v_cta, nullif(upper(trim(f->>'documento')), ''), nullif(f->>'fecha_documento', '')::date, p_origen) returning id into v_id;
  return v_id;
end;
$f$;
create or replace function public.lot_recibo_aplicar_int(p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare r public.lot_recibos;
begin
  select * into r from public.lot_recibos where id = p_id for update;
  if r.valor > r.otros then perform public.lot_aplicar_int(r.id, null, r.contrato_id, r.lote_id, r.valor - r.otros); end if;
  update public.lot_recibos set capital = (select coalesce(sum(a.capital), 0) from public.lot_aplicaciones a where a.recibo_id = r.id), interes = (select coalesce(sum(a.interes), 0) from public.lot_aplicaciones a where a.recibo_id = r.id), estado = 'APLICADO' where id = r.id;
  if r.contrato_id is not null then perform public.lot_contrato_estado_int(r.contrato_id); end if;
end;
$f$;
-- Depósito en Caja y Bancos de un recibo, con su misma partida.
create or replace function public.lot_recibo_depositar(p_id bigint, p_documento text default null) returns bigint language plpgsql security definer set search_path = '' as $f$
declare r public.lot_recibos; v_m bigint; z record;
begin
  select * into r from public.lot_recibos where id = p_id for update; perform public.lot_exige(r.organizacion_id);
  if r.estado = 'ANULADO' then raise exception 'El recibo está anulado.'; end if;
  if r.movimiento <> 'INGRESO' then raise exception 'Solo se depositan los recibos de ingreso.'; end if;
  if r.movimiento_id is not null then raise exception 'El recibo ya tiene su depósito en Bancos.'; end if;
  if r.valor - r.efectivo <= 0 then raise exception 'El recibo es en efectivo: no tiene depósito.'; end if;
  select c.codigo, c.nombre into z from public.lot_clientes c where c.id = r.cliente_id;
  v_m := public.lot_movimiento_int(r.localidad_id, r.cuenta_bancaria_id, 'DEPOSITO', coalesce(nullif(trim(p_documento), ''), r.documento), coalesce(r.fecha_documento, r.fecha), r.valor - r.efectivo, format('RECIBO %s-%s · %s', r.serie, r.numero, r.concepto), z.codigo, z.nombre);
  update public.lot_recibos set movimiento_id = v_m, documento = coalesce(documento, nullif(upper(trim(p_documento)), '')) where id = r.id;
  perform public.lot_enlazar_partida('RECIBO', r.id);
  return v_m;
end;
$f$;
-- Recibo de un contrato: p_valor va a sus cuotas y p_otros a un cobro adicional. Sin p_aplicar queda recibido sin rebajar cuotas.
create or replace function public.lot_recibir(p_contrato bigint, p_fecha date, p_valor numeric, p_formas jsonb, p_concepto text default null, p_otros numeric default 0, p_otros_id bigint default null, p_aplicar boolean default true, p_en_bancos boolean default false) returns bigint language plpgsql security definer set search_path = '' as $f$
declare c public.lot_contratos; v_id bigint; v_o numeric := round(coalesce(p_otros, 0), 2); v_v numeric := round(coalesce(p_valor, 0), 2);
begin
  select * into c from public.lot_contratos where id = p_contrato for update; perform public.lot_exige(c.organizacion_id);
  if c.estado = 'ANULADO' then raise exception 'El contrato está anulado.'; end if;
  if least(v_o, v_v) < 0 then raise exception 'Los valores no pueden ser negativos.'; end if;
  if v_o > 0 and not exists (select 1 from public.lot_cobros_adicionales where id = p_otros_id and localidad_id = c.localidad_id) then raise exception 'Elige el cobro adicional.'; end if;
  v_id := public.lot_recibo_int('CONTRATO', 'INGRESO', c.id, c.lote_id, c.cliente_id, p_fecha, coalesce(nullif(trim(p_concepto), ''), 'ABONO AL CONTRATO ' || c.numero), p_formas, v_v + v_o, v_o, case when v_o > 0 then p_otros_id end);
  if p_aplicar then perform public.lot_recibo_aplicar_int(v_id); end if;
  if p_en_bancos then perform public.lot_recibo_depositar(v_id); end if;
  return v_id;
end;
$f$;
create or replace function public.lot_recibir_servicios(p_lote bigint, p_fecha date, p_valor numeric, p_formas jsonb, p_concepto text default null, p_en_bancos boolean default false) returns bigint language plpgsql security definer set search_path = '' as $f$
declare l public.lot_lotes; v_id bigint;
begin
  select * into l from public.lot_lotes where id = p_lote for update; perform public.lot_exige(l.organizacion_id);
  if l.cliente_id is null then raise exception 'El lote % no tiene cliente.', l.codigo; end if;
  v_id := public.lot_recibo_int('SERVICIOS', 'INGRESO', null, l.id, l.cliente_id, p_fecha, coalesce(nullif(trim(p_concepto), ''), 'PAGO DE SERVICIOS DEL LOTE ' || l.codigo), p_formas, round(p_valor, 2));
  perform public.lot_recibo_aplicar_int(v_id);
  if p_en_bancos then perform public.lot_recibo_depositar(v_id); end if;
  return v_id;
end;
$f$;
create or replace function public.lot_recibo_aplicar(p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare r public.lot_recibos;
begin
  select * into r from public.lot_recibos where id = p_id for update; perform public.lot_exige(r.organizacion_id);
  if r.estado <> 'VIGENTE' then raise exception 'El recibo ya está %.', lower(r.estado); end if;
  if exists (select 1 from public.lot_contratos where id = r.contrato_id and estado = 'ANULADO') then raise exception 'El contrato está anulado.'; end if;
  perform public.lot_recibo_aplicar_int(p_id);
end;
$f$;
create or replace function public.lot_recibo_soltar_int(p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare r public.lot_recibos;
begin
  select * into r from public.lot_recibos where id = p_id;
  if r.devuelto > 0 then raise exception 'El recibo %-% tiene una devolución: anúlala primero.', r.serie, r.numero; end if;
  if exists (select 1 from public.lot_contratos where id = r.contrato_id and estado = 'ANULADO') then raise exception 'El contrato del recibo %-% está anulado.', r.serie, r.numero; end if;
  perform public.lot_desaplicar_int(r.id, null);
  if r.origen_id is not null then update public.lot_recibos set devuelto = devuelto - r.valor where id = r.origen_id; end if;
end;
$f$;
create or replace function public.lot_recibo_revertir(p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare r public.lot_recibos;
begin
  select * into r from public.lot_recibos where id = p_id for update; perform public.lot_exige(r.organizacion_id);
  if r.estado <> 'APLICADO' then raise exception 'El recibo no está aplicado.'; end if;
  if r.movimiento = 'EGRESO' then raise exception 'Una devolución no se revierte: se anula.'; end if;
  perform public.lot_recibo_soltar_int(p_id);
  update public.lot_recibos set estado = 'VIGENTE', capital = 0, interes = 0 where id = p_id;
  if r.contrato_id is not null then perform public.lot_contrato_estado_int(r.contrato_id); end if;
end;
$f$;
create or replace function public.lot_recibo_anular(p_id bigint, p_motivo text, p_motivo_id bigint default null) returns void language plpgsql security definer set search_path = '' as $f$
declare r public.lot_recibos;
begin
  select * into r from public.lot_recibos where id = p_id for update; perform public.lot_exige(r.organizacion_id);
  if r.estado = 'ANULADO' then raise exception 'El recibo %-% ya está anulado.', r.serie, r.numero; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Indica el motivo.'; end if;
  if r.estado = 'APLICADO' then perform public.lot_recibo_soltar_int(p_id); end if;
  perform public.lot_movimiento_anular_int(r.movimiento_id, 'RECIBO ANULADO · ' || p_motivo);
  update public.lot_recibos set estado = 'ANULADO', motivo_id = p_motivo_id, motivo_anulacion = left(upper(trim(p_motivo)), 300), anulado_en = now() where id = p_id;
  update public.lot_boletas set estado = 'CARGADA', recibo_id = null, mensaje = 'RECIBO ANULADO' where recibo_id = p_id;
  if r.movimiento = 'EGRESO' then update public.lot_anulaciones set estado = 'ANULADO', motivo_anulacion = left(upper(trim(p_motivo)), 300) where recibo_id = p_id and tipo = 'DEVOLUCIÓN'; end if;
  if r.contrato_id is not null then perform public.lot_contrato_estado_int(r.contrato_id); end if;
end;
$f$;

-- ---------- 4. Facturas, desembolsos y anulaciones ----------
create or replace function public.lot_sin_iva(p numeric) returns numeric language sql immutable set search_path = '' as $f$ select round(p * 100 / 112, 2) $f$;
create or replace function public.lot_factura_int(p_tipo text, p_loc bigint, p_fecha date, p_vence date, p_contrato bigint, p_cobro bigint, p_lote bigint, p_cliente bigint, p_concepto text, p_lineas jsonb, p_iva boolean) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_n integer; v_serie text; v_id bigint; v_total numeric; v_iva numeric;
begin
  perform public.lot_fecha(p_fecha);
  select sum(round((e->>'valor')::numeric, 2)), sum(round((e->>'valor')::numeric, 2) - public.lot_sin_iva((e->>'valor')::numeric)) into v_total, v_iva from jsonb_array_elements(p_lineas) e;
  select coalesce((select serie_facturas from public.lot_parametros where localidad_id = p_loc), 'F') into v_serie;
  perform pg_advisory_xact_lock(4733, p_loc::integer);
  select coalesce(max(numero), 0) + 1 into v_n from public.lot_facturas where localidad_id = p_loc and tipo = p_tipo and serie = v_serie;
  insert into public.lot_facturas (organizacion_id, localidad_id, tipo, serie, numero, fecha, vence, contrato_id, cobro_id, lote_id, cliente_id, concepto, lineas, valor, iva)
  values (0, p_loc, p_tipo, v_serie, v_n, p_fecha, p_vence, p_contrato, p_cobro, p_lote, p_cliente, left(upper(p_concepto), 1000), p_lineas, v_total, case when p_iva then v_iva else 0 end) returning id into v_id;
  return v_id;
end;
$f$;
create or replace function public.lot_facturar_contrato(p_contrato bigint, p_fecha date, p_nota boolean default false) returns bigint language plpgsql security definer set search_path = '' as $f$
declare c public.lot_contratos_resumen; v_iva boolean; v_t text; v_fel text;
begin
  perform 1 from public.lot_contratos where id = p_contrato for update;
  select * into c from public.lot_contratos_resumen where id = p_contrato; perform public.lot_exige(c.organizacion_id);
  if c.estado = 'ANULADO' then raise exception 'El contrato está anulado.'; end if;
  select coalesce((select iva_ventas from public.lot_parametros where localidad_id = c.localidad_id), true) into v_iva;
  if p_nota then
    if c.bono <= 0 then raise exception 'El contrato no tiene bono: no lleva nota de crédito.'; end if;
    if not exists (select 1 from public.lot_facturas where contrato_id = c.id and tipo = 'VENTA' and estado = 'OPERADO') then raise exception 'Primero genera la factura del contrato.'; end if;
    if exists (select 1 from public.lot_facturas where contrato_id = c.id and tipo = 'NOTA DE CRÉDITO' and estado = 'OPERADO') then raise exception 'El contrato ya tiene su nota de crédito.'; end if;
    return public.lot_factura_int('NOTA DE CRÉDITO', c.localidad_id, p_fecha, null, c.id, null, c.lote_id, c.cliente_id, 'BONO DEL CONTRATO ' || c.codigo || ' · LOTE ' || c.lote_codigo, jsonb_build_array(jsonb_build_object('tipo', 'BONO', 'concepto', 'BONO', 'valor', c.bono)), v_iva);
  end if;
  if exists (select 1 from public.lot_facturas where contrato_id = c.id and tipo = 'VENTA' and estado = 'OPERADO') then raise exception 'El contrato ya está facturado.'; end if;
  v_t := concat_ws(', ', 'VENTA DEL LOTE ' || c.lote_codigo || ' DE ' || c.urbanizacion, c.tipo_casa, nullif(trim(to_char(c.area, 'FM999,990.##')), '0.') || ' METROS CUADRADOS', 'FINCA ' || c.finca, 'FOLIO ' || c.folio, 'LIBRO ' || c.libro, 'ESCRITURA ' || c.escritura_numero || ' DEL ' || to_char(c.escritura_fecha, 'DD/MM/YYYY'));
  return public.lot_factura_int('VENTA', c.localidad_id, p_fecha, null, c.id, null, c.lote_id, c.cliente_id, v_t, jsonb_build_array(jsonb_build_object('tipo', 'VENTA', 'concepto', coalesce(c.tipo_casa, 'LOTE'), 'valor', c.precio_venta)) || case when c.descuento > 0 then jsonb_build_array(jsonb_build_object('tipo', 'DESCUENTO', 'concepto', 'DESCUENTO', 'valor', -c.descuento)) else '[]'::jsonb end, v_iva);
end;
$f$;
create or replace function public.lot_factura_fel(p_id bigint, p_fel text) returns void language plpgsql security definer set search_path = '' as $f$
begin perform public.lot_exige((select organizacion_id from public.lot_facturas where id = p_id)); update public.lot_facturas set fel = nullif(upper(trim(p_fel)), '') where id = p_id; end;
$f$;
create or replace function public.lot_factura_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare f public.lot_facturas; q public.lot_cobros;
begin
  select * into f from public.lot_facturas where id = p_id for update; perform public.lot_exige(f.organizacion_id);
  if f.estado <> 'OPERADO' then raise exception 'El documento ya está anulado.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Indica el motivo.'; end if;
  if f.tipo = 'VENTA' and exists (select 1 from public.lot_facturas where contrato_id = f.contrato_id and tipo = 'NOTA DE CRÉDITO' and estado = 'OPERADO') then raise exception 'Primero anula la nota de crédito del contrato.'; end if;
  if f.cobro_id is not null then
    select * into q from public.lot_cobros where id = f.cobro_id for update; if q.pagado > 0 then raise exception 'La factura tiene pagos: primero anula sus recibos.'; end if;
    update public.lot_cobros set estado = 'PROYECTADO', vence = null where id = q.id;
  end if;
  update public.lot_facturas set estado = 'ANULADO', motivo_anulacion = left(upper(trim(p_motivo)), 300), anulado_en = now() where id = p_id;
end;
$f$;

create or replace function public.lot_desembolsar(p_contrato bigint, p_fecha date, p_cuenta bigint, p_documento text, p_lineas jsonb, p_observaciones text default null, p_en_bancos boolean default false) returns bigint language plpgsql security definer set search_path = '' as $f$
declare c public.lot_contratos; v_total numeric; v_abono numeric; v_n integer; v_id bigint; v_m bigint; z record;
begin
  select * into c from public.lot_contratos where id = p_contrato for update; perform public.lot_exige(c.organizacion_id); perform public.lot_fecha(p_fecha);
  if c.estado = 'ANULADO' then raise exception 'El contrato está anulado.'; end if;
  if exists (select 1 from jsonb_to_recordset(p_lineas) x(concepto bigint, valor numeric) left join public.lot_conceptos_desembolso k on k.id = x.concepto and k.localidad_id = c.localidad_id where x.valor < 0 or (x.valor > 0 and k.id is null)) then raise exception 'Revisa los conceptos del desembolso.'; end if;
  select sum(round(x.valor, 2)), sum(round(x.valor, 2)) filter (where k.rubro = 'DESEMBOLSO') into v_total, v_abono from jsonb_to_recordset(p_lineas) x(concepto bigint, valor numeric) join public.lot_conceptos_desembolso k on k.id = x.concepto where x.valor > 0;
  if coalesce(v_total, 0) <= 0 then raise exception 'Indica el valor del desembolso.'; end if;
  if not exists (select 1 from public.cuentas_bancarias where id = p_cuenta and localidad_id = c.localidad_id) then raise exception 'Elige la cuenta bancaria de la empresa.'; end if;
  perform pg_advisory_xact_lock(4734, c.localidad_id::integer);
  select coalesce(max(numero), 0) + 1 into v_n from public.lot_desembolsos where localidad_id = c.localidad_id and anio = extract(year from p_fecha);
  select k.codigo, k.nombre into z from public.lot_clientes k where k.id = c.cliente_id;
  if p_en_bancos then v_m := public.lot_movimiento_int(c.localidad_id, p_cuenta, 'NOTA_CREDITO', p_documento, p_fecha, v_total, format('DESEMBOLSO %s/%s · CONTRATO %s', v_n, extract(year from p_fecha), c.numero), z.codigo, z.nombre); end if;
  insert into public.lot_desembolsos (organizacion_id, localidad_id, anio, numero, contrato_id, fecha, cuenta_bancaria_id, documento, movimiento_id, valor, observaciones) values (0, c.localidad_id, extract(year from p_fecha), v_n, c.id, p_fecha, p_cuenta, nullif(upper(trim(p_documento)), ''), v_m, v_total, nullif(upper(trim(p_observaciones)), '')) returning id into v_id;
  insert into public.lot_desembolso_lineas (organizacion_id, localidad_id, desembolso_id, concepto_id, valor) select 0, c.localidad_id, v_id, x.concepto, round(x.valor, 2) from jsonb_to_recordset(p_lineas) x(concepto bigint, valor numeric) where x.valor > 0;
  if v_abono > 0 then perform public.lot_aplicar_int(null, v_id, c.id, null, v_abono); end if;
  update public.lot_desembolsos set estado = 'APLICADO' where id = v_id;
  perform public.lot_contrato_estado_int(c.id);
  return v_id;
end;
$f$;
create or replace function public.lot_desembolso_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.lot_desembolsos;
begin
  select * into d from public.lot_desembolsos where id = p_id for update; perform public.lot_exige(d.organizacion_id);
  if d.estado = 'ANULADO' then raise exception 'El desembolso ya está anulado.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Indica el motivo.'; end if;
  perform public.lot_desaplicar_int(null, d.id); perform public.lot_movimiento_anular_int(d.movimiento_id, 'DESEMBOLSO ANULADO · ' || p_motivo);
  update public.lot_desembolsos set estado = 'ANULADO', motivo_anulacion = left(upper(trim(p_motivo)), 300), anulado_en = now() where id = p_id;
  perform public.lot_contrato_estado_int(d.contrato_id);
end;
$f$;

create or replace function public.lot_anulable(p_contrato bigint) returns public.lot_contratos language plpgsql security definer set search_path = '' as $f$
declare c public.lot_contratos;
begin
  select * into c from public.lot_contratos where id = p_contrato for update; perform public.lot_exige(c.organizacion_id);
  if c.estado <> 'VIGENTE' then raise exception 'El contrato está %: no se anulan sus pagos por este proceso.', lower(c.estado); end if;
  if exists (select 1 from public.lot_desembolsos where contrato_id = c.id and estado = 'APLICADO') then raise exception 'El contrato tiene desembolsos bancarios: anúlalos primero.'; end if;
  return c;
end;
$f$;
create or replace function public.lot_anulacion_int(c public.lot_contratos, p_tipo text, p_fecha date, p_recibo bigint, p_motivo_id bigint, p_motivo text, p_pagado numeric, p_capital numeric, p_devuelto numeric, p_cuenta bigint, p_documento text, p_mov bigint) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_n integer; v_id bigint;
begin
  perform pg_advisory_xact_lock(4735, c.localidad_id::integer); select coalesce(max(numero), 0) + 1 into v_n from public.lot_anulaciones where localidad_id = c.localidad_id;
  insert into public.lot_anulaciones (organizacion_id, localidad_id, numero, tipo, fecha, contrato_id, recibo_id, motivo_id, motivo, pagado, capital, devuelto, cuenta_bancaria_id, documento, movimiento_id)
  values (0, c.localidad_id, v_n, p_tipo, p_fecha, c.id, p_recibo, p_motivo_id, left(upper(trim(p_motivo)), 300), p_pagado, p_capital, p_devuelto, p_cuenta, nullif(upper(trim(p_documento)), ''), p_mov) returning id into v_id;
  return v_id;
end;
$f$;
-- Anula uno o varios recibos de un contrato y devuelve el saldo a sus cuotas.
create or replace function public.lot_anular_pagos(p_contrato bigint, p_recibos bigint[], p_motivo text, p_motivo_id bigint default null) returns integer language plpgsql security definer set search_path = '' as $f$
declare c public.lot_contratos; x record; n integer := 0;
begin
  select * into c from public.lot_contratos where id = p_contrato for update; perform public.lot_exige(c.organizacion_id);
  if c.estado = 'CANCELADO' then null; else c := public.lot_anulable(p_contrato); end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Indica el motivo.'; end if;
  for x in select * from public.lot_recibos where id = any (p_recibos) and contrato_id = c.id and movimiento = 'INGRESO' and estado <> 'ANULADO' order by fecha desc, id desc loop
    perform public.lot_recibo_anular(x.id, p_motivo, p_motivo_id); perform public.lot_anulacion_int(c, 'PAGOS', public.lot_hoy(), x.id, p_motivo_id, p_motivo, x.valor, x.capital, 0, null, null, null); n := n + 1;
  end loop;
  if n = 0 then raise exception 'Elige los recibos por anular.'; end if;
  return n;
end;
$f$;
-- Devuelve al cliente todo o parte de un recibo: rebaja lo aplicado desde su última cuota y emite el cheque o la nota de débito.
create or replace function public.lot_devolver_pago(p_recibo bigint, p_fecha date, p_valor numeric, p_formas jsonb, p_motivo text, p_motivo_id bigint default null, p_en_bancos boolean default false) returns bigint language plpgsql security definer set search_path = '' as $f$
declare r public.lot_recibos; c public.lot_contratos; x record; v_resto numeric := round(p_valor, 2); v_c numeric; v_i numeric; v_id bigint; v_m bigint; z record; f jsonb := p_formas; v_disp numeric;
begin
  select * into r from public.lot_recibos where id = p_recibo for update; perform public.lot_exige(r.organizacion_id);
  if r.contrato_id is null or r.movimiento <> 'INGRESO' or r.estado <> 'APLICADO' then raise exception 'Solo se devuelve un recibo de contrato aplicado.'; end if;
  c := public.lot_anulable(r.contrato_id); if coalesce(trim(p_motivo), '') = '' then raise exception 'Indica el motivo.'; end if;
  v_disp := r.capital + r.interes - r.devuelto;
  if coalesce(v_resto, 0) <= 0 or v_resto > v_disp then raise exception 'La devolución debe ser mayor que cero y no pasar de Q %.', v_disp; end if;
  if p_fecha < r.fecha then raise exception 'La devolución no puede ser anterior al recibo.'; end if;
  select k.codigo, k.nombre into z from public.lot_clientes k where k.id = r.cliente_id;
  if p_en_bancos and coalesce((f->>'efectivo')::numeric, 0) = 0 then
    v_m := public.lot_movimiento_int(r.localidad_id, nullif(f->>'cuenta_bancaria_id', '')::bigint, case when coalesce((f->>'cheque')::numeric, 0) > 0 then 'CHEQUE' else 'NOTA_DEBITO' end, f->>'documento', p_fecha, v_resto, format('DEVOLUCIÓN DEL RECIBO %s-%s', r.serie, r.numero), z.codigo, z.nombre);
    f := f || jsonb_build_object('documento', (select numero_documento from public.movimientos_bancarios where id = v_m));
  end if;
  if coalesce((f->>'efectivo')::numeric, 0) = 0 and coalesce(trim(f->>'documento'), '') = '' then raise exception 'Indica el número del cheque o de la transferencia.'; end if;
  v_id := public.lot_recibo_int('CONTRATO', 'EGRESO', c.id, r.lote_id, r.cliente_id, p_fecha, format('DEVOLUCIÓN DEL RECIBO %s-%s · %s', r.serie, r.numero, p_motivo), f, v_resto, 0, null, r.id);
  for x in select a.cuota_id, sum(a.capital) capital, sum(a.interes) interes, q.numero, a.localidad_id from public.lot_aplicaciones a join public.lot_cuotas q on q.id = a.cuota_id where a.recibo_id = r.id or a.recibo_id in (select id from public.lot_recibos where origen_id = r.id and estado = 'APLICADO') group by a.cuota_id, q.numero, a.localidad_id having sum(a.valor) > 0 order by q.numero desc loop
    exit when v_resto <= 0; v_c := least(v_resto, x.capital); v_i := least(v_resto - v_c, x.interes); v_resto := v_resto - v_c - v_i;
    update public.lot_cuotas set pagado_capital = pagado_capital - v_c, pagado_interes = pagado_interes - v_i where id = x.cuota_id;
    insert into public.lot_aplicaciones (organizacion_id, localidad_id, recibo_id, cuota_id, capital, interes) values (0, x.localidad_id, v_id, x.cuota_id, -v_c, -v_i);
  end loop;
  update public.lot_recibos set devuelto = devuelto + round(p_valor, 2) where id = r.id;
  update public.lot_recibos set capital = (select -sum(a.capital) from public.lot_aplicaciones a where a.recibo_id = v_id), interes = (select -sum(a.interes) from public.lot_aplicaciones a where a.recibo_id = v_id), movimiento_id = v_m, motivo_id = p_motivo_id, estado = 'APLICADO' where id = v_id;
  perform public.lot_anulacion_int(c, 'DEVOLUCIÓN', p_fecha, v_id, p_motivo_id, p_motivo, r.valor, r.capital, round(p_valor, 2), nullif(f->>'cuenta_bancaria_id', '')::bigint, f->>'documento', v_m);
  perform public.lot_contrato_estado_int(c.id);
  return v_id;
end;
$f$;
-- Anula el contrato: libera el lote, anula su factura y deja lo no devuelto como retención. Los recibos se conservan porque el dinero sí entró.
create or replace function public.lot_anular_contrato(p_contrato bigint, p_fecha date, p_devuelto numeric, p_motivo text, p_motivo_id bigint default null, p_cuenta bigint default null, p_forma text default 'CHEQUE', p_documento text default null, p_en_bancos boolean default false) returns bigint language plpgsql security definer set search_path = '' as $f$
declare c public.lot_contratos; v_p numeric; v_c numeric; v_d numeric := round(coalesce(p_devuelto, 0), 2); v_m bigint; v_doc text := p_documento; z record; x record; v_id bigint;
begin
  c := public.lot_anulable(p_contrato); perform public.lot_fecha(p_fecha);
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Indica el motivo.'; end if;
  if exists (select 1 from public.lot_recibos where contrato_id = c.id and estado = 'VIGENTE') then raise exception 'El contrato tiene recibos sin aplicar: aplícalos o anúlalos primero.'; end if;
  select coalesce(sum(pagado), 0), coalesce(sum(pagado_capital), 0) into v_p, v_c from public.lot_cuotas where contrato_id = c.id;
  if v_d < 0 or v_d > v_p then raise exception 'La devolución no puede pasar de lo pagado: Q %.', v_p; end if;
  if v_d > 0 and p_forma <> 'EFECTIVO' then
    select k.codigo, k.nombre into z from public.lot_clientes k where k.id = c.cliente_id;
    if p_en_bancos then v_m := public.lot_movimiento_int(c.localidad_id, p_cuenta, case when p_forma = 'CHEQUE' then 'CHEQUE' else 'NOTA_DEBITO' end, p_documento, p_fecha, v_d, 'DEVOLUCIÓN POR ANULACIÓN DEL CONTRATO ' || c.numero, z.codigo, z.nombre); select numero_documento into v_doc from public.movimientos_bancarios where id = v_m; end if;
    if p_cuenta is null or coalesce(trim(v_doc), '') = '' then raise exception 'Indica la cuenta bancaria y el número del cheque o de la transferencia.'; end if;
  end if;
  for x in select id from public.lot_facturas where contrato_id = c.id and estado = 'OPERADO' order by case tipo when 'NOTA DE CRÉDITO' then 0 else 1 end loop perform public.lot_factura_anular(x.id, 'CONTRATO ANULADO · ' || p_motivo); end loop;
  v_id := public.lot_anulacion_int(c, 'CONTRATO', p_fecha, null, p_motivo_id, p_motivo, v_p, v_c, v_d, case when v_d > 0 and p_forma <> 'EFECTIVO' then p_cuenta end, case when v_d > 0 then v_doc end, v_m);
  update public.lot_contratos set estado = 'ANULADO', anulado_en = p_fecha, motivo_anulacion = left(upper(trim(p_motivo)), 300) where id = c.id;
  insert into public.lot_lote_clientes (organizacion_id, localidad_id, lote_id, cliente_id, desde, hasta, motivo) values (0, c.localidad_id, c.lote_id, c.cliente_id, c.fecha_compra, p_fecha, 'CONTRATO ANULADO');
  perform set_config('fin.lotes', 'si', true); update public.lot_lotes set estado = 'INVENTARIO', cliente_id = null, cliente_anterior_id = c.cliente_id where id = c.lote_id; perform set_config('fin.lotes', '', true);
  return v_id;
end;
$f$;

-- ---------- 5. Servicios ----------
create or replace function public.lot_tarifa_de(p_servicio bigint, p_casa bigint, p_fecha date) returns public.lot_tarifas language sql stable security definer set search_path = '' as $f$
  select t from public.lot_tarifas t where t.tipo_servicio_id = p_servicio and t.vigente and (t.tipo_casa_id is null or t.tipo_casa_id = p_casa) and (t.fecha_inicio is null or t.fecha_inicio <= p_fecha) and (t.fecha_fin is null or t.fecha_fin >= p_fecha)
  order by t.tipo_casa_id nulls last, t.fecha_inicio desc nulls last, t.id desc limit 1;
$f$;
create or replace function public.lot_consumo_abierto_int(p_lote bigint, p_anio integer, p_mes integer) returns void language plpgsql stable security definer set search_path = '' as $f$
begin if exists (select 1 from public.lot_cobros where lote_id = p_lote and anio = p_anio and mes = p_mes and clase = 'MES' and estado = 'FACTURADO') then raise exception 'El lote % ya tiene facturado %/%.', (select codigo from public.lot_lotes where id = p_lote), p_mes, p_anio; end if; end;
$f$;
create or replace function public.lot_generar_consumo_int(p_lote bigint, p_servicio bigint, p_anio integer, p_mes integer) returns bigint language plpgsql security definer set search_path = '' as $f$
declare l public.lot_lotes; s public.lot_servicios_lote; t public.lot_tarifas; v_prev numeric; v_con boolean; v_id bigint; v_t numeric;
begin
  select id into v_id from public.lot_consumos where lote_id = p_lote and tipo_servicio_id = p_servicio and anio = p_anio and mes = p_mes; if v_id is not null then return v_id; end if;
  select * into l from public.lot_lotes where id = p_lote; select * into s from public.lot_servicios_lote where lote_id = p_lote and tipo_servicio_id = p_servicio;
  t := public.lot_tarifa_de(p_servicio, l.tipo_casa_id, (make_date(p_anio, p_mes, 1) + interval '1 month - 1 day')::date); v_t := coalesce(s.valor_mensual, t.monto); if v_t is null then return null; end if;
  select con_contador into v_con from public.lot_tipos_servicio where id = p_servicio;
  select coalesce(lectura_actual, lectura_inicial) into v_prev from public.lot_consumos where lote_id = p_lote and tipo_servicio_id = p_servicio and (anio, mes) < (p_anio, p_mes) order by anio desc, mes desc limit 1;
  insert into public.lot_consumos (organizacion_id, localidad_id, lote_id, tipo_servicio_id, anio, mes, lectura_inicial, normal, tarifa, monto_exceso, valor_mensual)
  values (0, l.localidad_id, p_lote, p_servicio, p_anio, p_mes, coalesce(v_prev, 0), coalesce(t.normal, 0), v_t, coalesce(t.monto_exceso, 0), case when v_con and l.solo_consumido then 0 else v_t end) returning id into v_id;
  return v_id;
end;
$f$;
-- Crea el consumo del mes de cada servicio activo; la lectura inicial es la última del mes anterior.
create or replace function public.lot_generar_consumo(p_urbanizacion bigint, p_anio integer, p_mes integer) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare x record; n integer := 0; v_sin integer := 0; v_ya integer := 0;
begin
  perform public.lot_exige((select organizacion_id from public.lot_urbanizaciones where id = p_urbanizacion));
  if make_date(p_anio, p_mes, 1) > public.lot_hoy() then raise exception 'El mes todavía no empieza.'; end if;
  for x in select l.id, s.tipo_servicio_id s, exists (select 1 from public.lot_consumos c where c.lote_id = l.id and c.tipo_servicio_id = s.tipo_servicio_id and c.anio = p_anio and c.mes = p_mes) ya, exists (select 1 from public.lot_cobros q where q.lote_id = l.id and q.anio = p_anio and q.mes = p_mes and q.clase = 'MES' and q.estado = 'FACTURADO') f
    from public.lot_lotes l join public.lot_servicios_lote s on s.lote_id = l.id and s.estado = 'ACTIVO' join public.lot_tipos_servicio t on t.id = s.tipo_servicio_id and t.activo where l.urbanizacion_id = p_urbanizacion and l.cliente_id is not null and l.estado <> 'SUSPENDIDO' loop
    if x.ya or x.f then v_ya := v_ya + 1; elsif public.lot_generar_consumo_int(x.id, x.s, p_anio, p_mes) is null then v_sin := v_sin + 1; else n := n + 1; end if;
  end loop;
  return jsonb_build_object('creados', n, 'existentes', v_ya, 'sin_tarifa', v_sin);
end;
$f$;
create or replace function public.lot_lectura_int(p_id bigint, p_inicial numeric, p_actual numeric) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.lot_consumos; v_solo boolean; v_i numeric; v_k numeric; v_e numeric;
begin
  select * into c from public.lot_consumos where id = p_id for update; perform public.lot_consumo_abierto_int(c.lote_id, c.anio, c.mes);
  v_i := coalesce(p_inicial, c.lectura_inicial); if p_actual is not null and p_actual < v_i then raise exception 'La lectura actual (%) es menor que la inicial (%).', p_actual, v_i; end if;
  select solo_consumido into v_solo from public.lot_lotes where id = c.lote_id; v_k := coalesce(p_actual - v_i, 0); v_e := greatest(0, v_k - c.normal);
  update public.lot_consumos set lectura_inicial = v_i, lectura_actual = p_actual, consumo = v_k, exceso = v_e, valor_exceso = round(v_e * c.monto_exceso, 2), valor_mensual = case when v_solo and c.normal > 0 then round(c.tarifa * least(v_k, c.normal) / c.normal, 2) else c.tarifa end where id = c.id;
end;
$f$;
create or replace function public.lot_lectura(p_id bigint, p_actual numeric, p_inicial numeric default null) returns void language plpgsql security definer set search_path = '' as $f$
begin perform public.lot_exige((select organizacion_id from public.lot_consumos where id = p_id)); perform public.lot_lectura_int(p_id, p_inicial, p_actual); end;
$f$;
-- Lecturas de un archivo: cada fila trae lote, servicio, anio, mes, inicial (opcional) y actual.
-- Solo si el 684 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regclass('public.lot_propuestas_resumen') is null then execute $ant$
create or replace function public.lot_lecturas_cargar(p_loc bigint, p_filas jsonb) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare x record; v_l bigint; v_s bigint; v_c bigint; n integer := 0; v_mal jsonb := '[]'::jsonb;
begin
  perform public.lot_exige((select organizacion_id from public.localidades where id = p_loc));
  for x in select e.v, e.n from jsonb_array_elements(p_filas) with ordinality e(v, n) loop
    begin
      select id into v_l from public.lot_lotes where localidad_id = p_loc and codigo = upper(trim(x.v->>'lote')); if v_l is null then raise exception 'No existe el lote %.', x.v->>'lote'; end if;
      select id into v_s from public.lot_tipos_servicio where localidad_id = p_loc and codigo::text = trim(x.v->>'servicio'); if v_s is null then raise exception 'No existe el tipo de servicio %.', x.v->>'servicio'; end if;
      if not exists (select 1 from public.lot_servicios_lote where lote_id = v_l and tipo_servicio_id = v_s and estado = 'ACTIVO') then raise exception 'El lote % no tiene activo ese servicio.', x.v->>'lote'; end if;
      v_c := public.lot_generar_consumo_int(v_l, v_s, (x.v->>'anio')::integer, (x.v->>'mes')::integer); if v_c is null then raise exception 'El servicio no tiene tarifa vigente.'; end if;
      perform public.lot_lectura_int(v_c, nullif(x.v->>'inicial', '')::numeric, (x.v->>'actual')::numeric); n := n + 1;
    exception when others then v_mal := v_mal || jsonb_build_object('fila', x.n, 'lote', x.v->>'lote', 'motivo', sqlerrm); end;
  end loop;
  return jsonb_build_object('hechas', n, 'errores', v_mal);
end;
$f$
$ant$; end if; end $guarda$;
-- Solo si el 684 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regclass('public.lot_propuestas_resumen') is null then execute $ant$
create or replace function public.lot_reversar_consumo(p_urbanizacion bigint, p_anio integer, p_mes integer) returns integer language plpgsql security definer set search_path = '' as $f$
declare n integer;
begin
  perform public.lot_exige((select organizacion_id from public.lot_urbanizaciones where id = p_urbanizacion));
  if exists (select 1 from public.lot_cobros q join public.lot_lotes l on l.id = q.lote_id where l.urbanizacion_id = p_urbanizacion and q.anio = p_anio and q.mes = p_mes and q.clase = 'MES' and q.estado = 'FACTURADO') then raise exception 'El mes %/% ya está facturado: primero anula sus facturas.', p_mes, p_anio; end if;
  delete from public.lot_cobros q using public.lot_lotes l where l.id = q.lote_id and l.urbanizacion_id = p_urbanizacion and q.anio = p_anio and q.mes = p_mes and q.clase = 'MES' and not exists (select 1 from public.lot_facturas f where f.cobro_id = q.id);
  update public.lot_cobros q set servicios = 0, exceso = 0, mora = 0, reconexion = 0, saldo_anterior = 0, lineas = '[]' from public.lot_lotes l where l.id = q.lote_id and l.urbanizacion_id = p_urbanizacion and q.anio = p_anio and q.mes = p_mes and q.clase = 'MES';
  delete from public.lot_consumos c using public.lot_lotes l where l.id = c.lote_id and l.urbanizacion_id = p_urbanizacion and c.anio = p_anio and c.mes = p_mes; get diagnostics n = row_count; return n;
end;
$f$
$ant$; end if; end $guarda$;
-- Cobro del mes de cada lote: servicios, exceso, mora sobre el saldo anterior y reconexión al llegar a los meses de corte. Sin p_generar solo lo muestra.
-- Solo si el 684 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regclass('public.lot_propuestas_resumen') is null then execute $ant$
create or replace function public.lot_proyectar_cobros(p_urbanizacion bigint, p_anio integer, p_mes integer, p_generar boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare u public.lot_urbanizaciones; x record; v_fin date := (make_date(p_anio, p_mes, 1) + interval '1 month - 1 day')::date; v_pct numeric; v_rec numeric; v_mora numeric; v_r numeric; v_ls jsonb; j jsonb := '[]'::jsonb; v_t numeric := 0;
begin
  select * into u from public.lot_urbanizaciones where id = p_urbanizacion;
  if u.id is null or not (u.organizacion_id = any (public.lot_organizaciones())) then raise exception 'No tienes acceso a este proyecto.'; end if;
  if p_generar then perform public.lot_exige(u.organizacion_id); end if;
  select coalesce(u.pct_mora, (select valor from public.lot_vigencias where localidad_id = u.localidad_id and tipo = 'MORA' and vigente and (fecha_inicio is null or fecha_inicio <= v_fin) and (fecha_fin is null or fecha_fin >= make_date(p_anio, p_mes, 1)) order by fecha_inicio desc nulls last, id desc limit 1), 0),
    coalesce(u.monto_reconexion, (select valor from public.lot_vigencias where localidad_id = u.localidad_id and tipo = 'RECONEXIÓN' and vigente and (fecha_inicio is null or fecha_inicio <= v_fin) and (fecha_fin is null or fecha_fin >= make_date(p_anio, p_mes, 1)) order by fecha_inicio desc nulls last, id desc limit 1), 0) into v_pct, v_rec;
  for x in
    select l.id, l.codigo, l.cliente_id, z.nombre cliente, l.calcular_mora, l.calcular_reconexion, l.tipo_casa_id, k.servicios, k.exceso, k.sin_lectura, k.ls, coalesce(d.saldo, 0) anterior, coalesce(d.meses, 0) meses, q.estado
    from public.lot_lotes l join public.lot_clientes z on z.id = l.cliente_id
    join lateral (select sum(c.valor_mensual) servicios, sum(c.valor_exceso) exceso, count(*) filter (where s.con_contador and c.lectura_actual is null) sin_lectura,
        jsonb_agg(jsonb_build_object('tipo', 'SERVICIO', 'concepto', s.nombre, 'valor', c.valor_mensual, 'cuenta', s.cuenta_codigo) order by s.codigo) filter (where c.valor_mensual > 0) || coalesce(jsonb_agg(jsonb_build_object('tipo', 'EXCESO', 'concepto', 'EXCESO DE ' || s.nombre || ' · ' || c.exceso, 'valor', c.valor_exceso, 'cuenta', coalesce(nullif(trim((public.lot_tarifa_de(s.id, l.tipo_casa_id, v_fin)).cuenta_exceso), ''), s.cuenta_codigo)) order by s.codigo) filter (where c.valor_exceso > 0), '[]'::jsonb) ls
      from public.lot_consumos c join public.lot_tipos_servicio s on s.id = c.tipo_servicio_id where c.lote_id = l.id and c.anio = p_anio and c.mes = p_mes) k on k.servicios is not null
    left join lateral (select sum(b.saldo) saldo, count(*) filter (where b.clase = 'MES') meses from public.lot_cobros b where b.lote_id = l.id and b.estado = 'FACTURADO' and b.saldo > 0 and (b.anio, b.mes) < (p_anio, p_mes)) d on true
    left join public.lot_cobros q on q.lote_id = l.id and q.anio = p_anio and q.mes = p_mes and q.clase = 'MES'
    where l.urbanizacion_id = u.id order by l.codigo loop
    v_mora := case when x.calcular_mora then round(x.anterior * v_pct / 100, 2) else 0 end; v_r := case when x.calcular_reconexion and u.cuotas_corte > 0 and x.meses + 1 = u.cuotas_corte then v_rec else 0 end;
    v_ls := coalesce(x.ls, '[]'::jsonb) || case when v_mora > 0 then jsonb_build_array(jsonb_build_object('tipo', 'MORA', 'concepto', format('MORA DEL %s %% SOBRE Q %s', trim(to_char(v_pct, 'FM990.99'), '.'), x.anterior), 'valor', v_mora)) else '[]'::jsonb end || case when v_r > 0 then jsonb_build_array(jsonb_build_object('tipo', 'RECONEXIÓN', 'concepto', 'RECONEXIÓN DEL SERVICIO', 'valor', v_r)) else '[]'::jsonb end;
    j := j || jsonb_build_object('lote_id', x.id, 'lote', x.codigo, 'cliente', x.cliente, 'anterior', x.anterior, 'servicios', x.servicios, 'exceso', x.exceso, 'mora', v_mora, 'reconexion', v_r, 'sin_lectura', x.sin_lectura, 'estado', coalesce(x.estado, 'NUEVO'));
    if x.estado is distinct from 'FACTURADO' then v_t := v_t + x.servicios + x.exceso + v_mora + v_r; end if;
    if p_generar and x.estado is distinct from 'FACTURADO' then
      insert into public.lot_cobros (organizacion_id, localidad_id, lote_id, cliente_id, anio, mes, saldo_anterior, servicios, exceso, mora, reconexion, lineas) values (0, u.localidad_id, x.id, x.cliente_id, p_anio, p_mes, x.anterior, x.servicios, x.exceso, v_mora, v_r, v_ls)
      on conflict (lote_id, anio, mes) where clase = 'MES' do update set cliente_id = excluded.cliente_id, saldo_anterior = excluded.saldo_anterior, servicios = excluded.servicios, exceso = excluded.exceso, mora = excluded.mora, reconexion = excluded.reconexion, lineas = excluded.lineas;
    end if;
  end loop;
  return jsonb_build_object('filas', j, 'total', v_t);
end;
$f$
$ant$; end if; end $guarda$;
create or replace function public.lot_facturar_servicios(p_urbanizacion bigint, p_anio integer, p_mes integer, p_fecha date, p_vence date default null) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare u public.lot_urbanizaciones; x record; par public.lot_parametros; n integer := 0; v_t numeric := 0; v_v date;
begin
  select * into u from public.lot_urbanizaciones where id = p_urbanizacion for update; perform public.lot_exige(u.organizacion_id); perform public.lot_fecha(p_fecha);
  select * into par from public.lot_parametros where localidad_id = u.localidad_id; v_v := coalesce(p_vence, p_fecha + coalesce(par.dias_pago_servicios, 15)); if v_v < p_fecha then raise exception 'El vencimiento no puede ser anterior a la factura.'; end if;
  for x in select q.* from public.lot_cobros q join public.lot_lotes l on l.id = q.lote_id where l.urbanizacion_id = u.id and q.anio = p_anio and q.mes = p_mes and q.clase = 'MES' and q.estado = 'PROYECTADO' and q.valor > 0 order by l.codigo for update of q loop
    perform public.lot_factura_int('SERVICIOS', u.localidad_id, p_fecha, v_v, null, x.id, x.lote_id, x.cliente_id, format('SERVICIOS DE %s/%s', p_mes, p_anio), x.lineas, coalesce(par.iva_servicios, true));
    update public.lot_cobros set estado = 'FACTURADO', vence = v_v where id = x.id; n := n + 1; v_t := v_t + x.valor;
  end loop;
  if n = 0 then raise exception 'No hay cobros proyectados sin facturar en %/%.', p_mes, p_anio; end if;
  return jsonb_build_object('facturas', n, 'total', v_t);
end;
$f$;
create or replace function public.lot_factura_adicional(p_lote bigint, p_cobro bigint, p_fecha date, p_valor numeric, p_concepto text default null, p_vence date default null) returns bigint language plpgsql security definer set search_path = '' as $f$
declare l public.lot_lotes; a public.lot_cobros_adicionales; par public.lot_parametros; v_q bigint; v_v date; v_ls jsonb; v_c text;
begin
  select * into l from public.lot_lotes where id = p_lote for update; perform public.lot_exige(l.organizacion_id); perform public.lot_fecha(p_fecha);
  if l.cliente_id is null then raise exception 'El lote % no tiene cliente.', l.codigo; end if;
  select * into a from public.lot_cobros_adicionales where id = p_cobro and localidad_id = l.localidad_id; if a.id is null then raise exception 'Elige el cobro adicional.'; end if;
  if coalesce(p_valor, 0) <= 0 then raise exception 'El valor debe ser mayor que cero.'; end if;
  select * into par from public.lot_parametros where localidad_id = l.localidad_id; v_v := coalesce(p_vence, p_fecha + coalesce(par.dias_pago_servicios, 15)); v_c := upper(coalesce(nullif(trim(p_concepto), ''), a.nombre));
  v_ls := jsonb_build_array(jsonb_build_object('tipo', 'ADICIONAL', 'concepto', v_c, 'valor', round(p_valor, 2), 'cuenta', a.cuenta_codigo));
  insert into public.lot_cobros (organizacion_id, localidad_id, lote_id, cliente_id, anio, mes, clase, adicional, lineas, vence, estado, observaciones) values (0, l.localidad_id, l.id, l.cliente_id, extract(year from p_fecha), extract(month from p_fecha), 'ADICIONAL', round(p_valor, 2), v_ls, v_v, 'FACTURADO', v_c) returning id into v_q;
  return public.lot_factura_int('SERVICIOS', l.localidad_id, p_fecha, v_v, null, v_q, l.id, l.cliente_id, v_c, v_ls, coalesce(par.iva_servicios, true));
end;
$f$;
-- Boletas del banco: se cargan, se ubican por la cuenta y el código del lote, y después generan sus recibos.
create or replace function public.lot_boletas_cargar(p_loc bigint, p_carga text, p_cuenta bigint, p_filas jsonb) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare x record; v_l bigint; v_c bigint; n integer := 0; v_mal jsonb := '[]'::jsonb;
begin
  perform public.lot_exige((select organizacion_id from public.localidades where id = p_loc));
  for x in select e.v, e.n from jsonb_array_elements(p_filas) with ordinality e(v, n) loop
    begin
      select id into v_c from public.cuentas_bancarias where localidad_id = p_loc and regexp_replace(numero, '\D', '', 'g') = regexp_replace(coalesce(x.v->>'cuenta', ''), '\D', '', 'g') and coalesce(x.v->>'cuenta', '') <> '' limit 1; v_c := coalesce(v_c, p_cuenta);
      if v_c is null then raise exception '%', case when coalesce(btrim(x.v->>'cuenta'), '') = '' then 'Elige la cuenta bancaria de la carga.' else 'No existe la cuenta bancaria ' || (x.v->>'cuenta') || '.' end; end if;
      if coalesce(trim(x.v->>'boleta'), '') = '' then raise exception 'Falta el número de boleta.'; end if;
      if exists (select 1 from public.lot_boletas where localidad_id = p_loc and cuenta_bancaria_id = v_c and boleta = upper(trim(x.v->>'boleta'))) then raise exception 'La boleta % ya estaba cargada.', x.v->>'boleta'; end if;
      select id into v_l from public.lot_lotes where localidad_id = p_loc and codigo = upper(trim(x.v->>'lote'));
      insert into public.lot_boletas (organizacion_id, localidad_id, carga, cuenta_bancaria_id, banco, cuenta, lote_codigo, lote_id, nombre, fecha, boleta, monto, estado, mensaje)
      values (0, p_loc, p_carga, v_c, x.v->>'banco', x.v->>'cuenta', upper(trim(x.v->>'lote')), v_l, x.v->>'nombre', (x.v->>'fecha')::date, upper(trim(x.v->>'boleta')), round((x.v->>'monto')::numeric, 2), case when v_l is null then 'CON ERROR' else 'CARGADA' end, case when v_l is null then 'No existe el lote.' end); n := n + 1;
    exception when others then v_mal := v_mal || jsonb_build_object('fila', x.n, 'lote', x.v->>'lote', 'motivo', sqlerrm); end;
  end loop;
  return jsonb_build_object('hechas', n, 'errores', v_mal);
end;
$f$;
create or replace function public.lot_boletas_aplicar(p_loc bigint, p_ids bigint[], p_en_bancos boolean default true) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare x record; v_r bigint; n integer := 0; m integer := 0; v_l bigint;
begin
  perform public.lot_exige((select organizacion_id from public.localidades where id = p_loc));
  for x in select * from public.lot_boletas where localidad_id = p_loc and id = any (p_ids) and estado <> 'APLICADA' order by fecha, id for update loop
    begin
      v_l := coalesce(x.lote_id, (select id from public.lot_lotes where localidad_id = p_loc and codigo = x.lote_codigo)); if v_l is null then raise exception 'No existe el lote %.', x.lote_codigo; end if;
      v_r := public.lot_recibir_servicios(v_l, x.fecha, x.monto, jsonb_build_object('deposito', x.monto, 'cuenta_bancaria_id', x.cuenta_bancaria_id, 'documento', x.boleta, 'fecha_documento', x.fecha), null, p_en_bancos);
      update public.lot_boletas set estado = 'APLICADA', recibo_id = v_r, lote_id = v_l, mensaje = null where id = x.id; n := n + 1;
    exception when others then update public.lot_boletas set estado = 'CON ERROR', mensaje = left(sqlerrm, 300) where id = x.id; m := m + 1; end;
  end loop;
  return jsonb_build_object('hechas', n, 'errores', m);
end;
$f$;
create or replace function public.lot_boleta_corregir(p_id bigint, p_lote bigint) returns void language plpgsql security definer set search_path = '' as $f$
begin
  perform public.lot_exige((select organizacion_id from public.lot_boletas where id = p_id)); if exists (select 1 from public.lot_boletas where id = p_id and estado = 'APLICADA') then raise exception 'La boleta ya tiene recibo.'; end if;
  update public.lot_boletas set lote_id = p_lote, lote_codigo = (select codigo from public.lot_lotes where id = p_lote), estado = 'CARGADA', mensaje = null where id = p_id;
end;
$f$;
create or replace function public.lot_boletas_quitar(p_loc bigint, p_ids bigint[]) returns integer language plpgsql security definer set search_path = '' as $f$
declare n integer;
begin perform public.lot_exige((select organizacion_id from public.localidades where id = p_loc)); delete from public.lot_boletas where localidad_id = p_loc and id = any (p_ids) and estado <> 'APLICADA'; get diagnostics n = row_count; return n; end;
$f$;

-- ---------- 6. Contabilización ----------
do $$ declare v_def text; v_o text[]; begin
  select pg_get_constraintdef(oid) into v_def from pg_constraint where conrelid = 'public.partidas_generadas'::regclass and conname = 'partidas_generadas_origen_check';
  if v_def is null or v_def like '%RECIBO DE LOTIFICACIÓN%' then return; end if;
  select array_agg(distinct x) into v_o from (select m[1] x from regexp_matches(v_def, '''([^'']+)''', 'g') m) y where x not like '{%';
  select array_agg(distinct x) into v_o from (select unnest(v_o) x union select unnest(m[1]::text[]) from regexp_matches(v_def, '''({[^'']+})''', 'g') m union select p || o from unnest(array['', 'REVERSIÓN · ']) p, unnest(array['FACTURA DE LOTIFICACIÓN', 'RECIBO DE LOTIFICACIÓN', 'DESEMBOLSO DE LOTIFICACIÓN', 'ANULACIÓN DE LOTIFICACIÓN']) o) y;
  alter table public.partidas_generadas drop constraint partidas_generadas_origen_check;
  execute format('alter table public.partidas_generadas add constraint partidas_generadas_origen_check check (origen in (%s))', (select string_agg(quote_literal(x), ', ' order by x) from unnest(v_o) x));
end $$;
create or replace function public.lot_partida_vigente(p_loc bigint, p_origen text, p_id bigint) returns bigint language sql stable security definer set search_path = '' as $f$
  select p.id from public.partidas_generadas g join public.partidas p on p.id = g.partida_id and p.estado = 'VIGENTE' where g.localidad_id = p_loc and g.origen = p_origen || ' DE LOTIFICACIÓN' and g.referencia_id = p_id order by p.id desc limit 1;
$f$;
-- Solo si el 684 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regclass('public.lot_propuestas_resumen') is null then execute $ant$
create or replace function public.lot_asiento(p_origen text, p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare f public.lot_facturas; r public.lot_recibos; d public.lot_desembolsos; a public.lot_anulaciones; j jsonb := '[]'::jsonb; x record; v_loc bigint; v_org bigint; v_fecha date; v_desc text; v_monto numeric; v_est text; v_lote bigint; v_cli text; v_int text; v_v numeric; l text; o text; v_b numeric;
begin
  if p_origen = 'FACTURA' then select * into f from public.lot_facturas where id = p_id; v_loc := f.localidad_id; v_org := f.organizacion_id; v_fecha := f.fecha; v_monto := f.valor; v_est := f.estado; v_lote := f.lote_id;
  elsif p_origen = 'RECIBO' then select * into r from public.lot_recibos where id = p_id; v_loc := r.localidad_id; v_org := r.organizacion_id; v_fecha := r.fecha; v_monto := r.valor; v_est := case r.estado when 'APLICADO' then 'OPERADO' else r.estado end; v_lote := r.lote_id;
  elsif p_origen = 'DESEMBOLSO' then select * into d from public.lot_desembolsos where id = p_id; v_loc := d.localidad_id; v_org := d.organizacion_id; v_fecha := d.fecha; v_monto := d.valor; v_est := case d.estado when 'APLICADO' then 'OPERADO' else d.estado end; select lote_id into v_lote from public.lot_contratos where id = d.contrato_id;
  elsif p_origen = 'ANULACIÓN' then select * into a from public.lot_anulaciones where id = p_id and tipo = 'CONTRATO'; v_loc := a.localidad_id; v_org := a.organizacion_id; v_fecha := a.fecha; v_monto := greatest(a.capital, a.devuelto); v_est := a.estado; select lote_id into v_lote from public.lot_contratos where id = a.contrato_id;
  else raise exception 'Origen no válido.'; end if;
  if v_loc is null then raise exception 'La operación no existe.'; end if;
  select coalesce(nullif(trim(u.cuenta_capital), ''), (select nullif(trim(q.cuenta_codigo), '') from public.lot_cuentas q where q.localidad_id = v_loc and q.concepto = 'CLIENTES DE LOTES')), coalesce(nullif(trim(u.cuenta_intereses), ''), (select nullif(trim(q.cuenta_codigo), '') from public.lot_cuentas q where q.localidad_id = v_loc and q.concepto = 'INTERESES GANADOS')) into v_cli, v_int from public.lot_lotes t join public.lot_urbanizaciones u on u.id = t.urbanizacion_id where t.id = v_lote;
  if p_origen = 'FACTURA' then
    v_desc := format('%s %s-%s · %s', case f.tipo when 'VENTA' then 'FACTURA DE VENTA' when 'SERVICIOS' then 'FACTURA DE SERVICIOS' else f.tipo end, f.serie, f.numero, f.concepto);
    if f.tipo = 'SERVICIOS' then
      j := jsonb_build_array(jsonb_build_object('cuenta', public.lot_cuenta(v_loc, 'SERVICIOS POR COBRAR'), 'debe', f.valor));
      for x in select e->>'tipo' t, e->>'concepto' c, nullif(trim(e->>'cuenta'), '') cta, round((e->>'valor')::numeric, 2) v from jsonb_array_elements(f.lineas) e loop
        j := j || jsonb_build_object('cuenta', coalesce(x.cta, public.lot_cuenta(v_loc, case x.t when 'MORA' then 'MORA' when 'RECONEXIÓN' then 'RECONEXIÓN' when 'ADICIONAL' then 'OTROS COBROS' else 'INGRESOS POR SERVICIOS' end)), 'haber', case when f.iva > 0 then public.lot_sin_iva(x.v) else x.v end, 'concepto', x.c);
      end loop;
      if f.iva > 0 then j := j || jsonb_build_object('cuenta', public.lot_cuenta(v_loc, 'IVA POR PAGAR'), 'haber', f.iva); end if;
    else
      l := case f.tipo when 'VENTA' then 'debe' else 'haber' end; o := case f.tipo when 'VENTA' then 'haber' else 'debe' end;
      j := jsonb_build_array(jsonb_build_object('cuenta', coalesce(v_cli, public.lot_cuenta(v_loc, 'CLIENTES DE LOTES')), l, f.valor), jsonb_build_object('cuenta', case when f.tipo = 'VENTA' then coalesce((select nullif(trim(k.cuenta_venta), '') from public.lot_lotes t join public.lot_tipos_casa k on k.id = t.tipo_casa_id where t.id = f.lote_id), public.lot_cuenta(v_loc, 'VENTAS DE LOTES')) else public.lot_cuenta(v_loc, 'BONOS Y DESCUENTOS') end, o, f.valor - f.iva));
      if f.iva > 0 then j := j || jsonb_build_object('cuenta', public.lot_cuenta(v_loc, 'IVA POR PAGAR'), o, f.iva); end if;
    end if;
  elsif p_origen = 'RECIBO' then
    v_desc := format('RECIBO %s-%s · %s', r.serie, r.numero, r.concepto); l := case r.movimiento when 'INGRESO' then 'debe' else 'haber' end; o := case r.movimiento when 'INGRESO' then 'haber' else 'debe' end; v_b := r.valor - r.efectivo;
    if r.efectivo > 0 then j := j || jsonb_build_object('cuenta', public.lot_cuenta(v_loc, 'CAJA'), l, r.efectivo); end if;
    if v_b > 0 then j := j || jsonb_build_object('cuenta', public.lot_cuenta_banco(r.cuenta_bancaria_id, v_loc), l, v_b); end if;
    if r.capital > 0 then j := j || jsonb_build_object('cuenta', case when r.clase = 'SERVICIOS' then public.lot_cuenta(v_loc, 'SERVICIOS POR COBRAR') else coalesce(v_cli, public.lot_cuenta(v_loc, 'CLIENTES DE LOTES')) end, o, r.capital, 'concepto', case when r.clase = 'SERVICIOS' then v_desc else 'CAPITAL · ' || v_desc end); end if;
    if r.interes > 0 then j := j || jsonb_build_object('cuenta', coalesce(v_int, public.lot_cuenta(v_loc, 'INTERESES GANADOS')), o, r.interes, 'concepto', 'INTERESES · ' || v_desc); end if;
    if r.otros > 0 then j := j || jsonb_build_object('cuenta', coalesce((select nullif(trim(k.cuenta_codigo), '') from public.lot_cobros_adicionales k where k.id = r.otros_id), public.lot_cuenta(v_loc, 'OTROS COBROS')), o, r.otros, 'concepto', (select k.nombre from public.lot_cobros_adicionales k where k.id = r.otros_id) || ' · ' || v_desc); end if;
  elsif p_origen = 'DESEMBOLSO' then
    v_desc := format('DESEMBOLSO BANCARIO %s/%s · CONTRATO %s', d.numero, d.anio, (select numero from public.lot_contratos where id = d.contrato_id));
    j := jsonb_build_array(jsonb_build_object('cuenta', public.lot_cuenta_banco(d.cuenta_bancaria_id, v_loc), 'debe', d.valor));
    for x in select k.nombre, k.rubro, nullif(trim(k.cuenta_codigo), '') cta, y.valor from public.lot_desembolso_lineas y join public.lot_conceptos_desembolso k on k.id = y.concepto_id where y.desembolso_id = d.id order by y.id loop
      j := j || jsonb_build_object('cuenta', coalesce(x.cta, case when x.rubro = 'DESEMBOLSO' then coalesce(v_cli, public.lot_cuenta(v_loc, 'CLIENTES DE LOTES')) else public.lot_cuenta(v_loc, 'GASTOS DE CIERRE') end), 'haber', x.valor, 'concepto', x.nombre || ' · ' || v_desc);
    end loop;
  else
    v_desc := format('ANULACIÓN DEL CONTRATO %s · %s', (select numero from public.lot_contratos where id = a.contrato_id), a.motivo);
    if a.capital > 0 then j := j || jsonb_build_object('cuenta', coalesce(v_cli, public.lot_cuenta(v_loc, 'CLIENTES DE LOTES')), 'debe', a.capital); end if;
    if a.devuelto > a.capital then j := j || jsonb_build_object('cuenta', coalesce(v_int, public.lot_cuenta(v_loc, 'INTERESES GANADOS')), 'debe', a.devuelto - a.capital); end if;
    if a.devuelto > 0 then j := j || jsonb_build_object('cuenta', case when a.cuenta_bancaria_id is null then public.lot_cuenta(v_loc, 'CAJA') else public.lot_cuenta_banco(a.cuenta_bancaria_id, v_loc) end, 'haber', a.devuelto); end if;
    if a.capital > a.devuelto then j := j || jsonb_build_object('cuenta', public.lot_cuenta(v_loc, 'RETENCIONES A CLIENTES'), 'haber', a.capital - a.devuelto); end if;
  end if;
  return jsonb_build_object('org', v_org, 'loc', v_loc, 'fecha', v_fecha, 'monto', v_monto, 'desc', left(v_desc, 300), 'estado', v_est, 'lineas', j);
end;
$f$
$ant$; end if; end $guarda$;
-- El documento de Bancos queda con la misma partida de la operación, para no contabilizarlo dos veces.
create or replace function public.lot_enlazar_partida(p_origen text, p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare v_m bigint; v_loc bigint; v_p bigint;
begin
  select x.m, x.l into v_m, v_loc from (select movimiento_id m, localidad_id l from public.lot_recibos where p_origen = 'RECIBO' and id = p_id union all select movimiento_id, localidad_id from public.lot_desembolsos where p_origen = 'DESEMBOLSO' and id = p_id union all select movimiento_id, localidad_id from public.lot_anulaciones where p_origen = 'ANULACIÓN' and id = p_id) x;
  if v_m is null then return; end if; v_p := public.lot_partida_vigente(v_loc, p_origen, p_id); if v_p is null then return; end if;
  perform set_config('fin.banco', 'si', true); update public.movimientos_bancarios set partida_id = v_p where id = v_m and estado = 'ACTIVO'; perform set_config('fin.banco', '', true);
end;
$f$;
create or replace function public.lot_contabilizar_int(p_origen text, p_id bigint) returns bigint language plpgsql security definer set search_path = '' as $f$
declare a jsonb := public.lot_asiento(p_origen, p_id); v_loc bigint := (a->>'loc')::bigint; f date := (a->>'fecha')::date; v_id bigint;
begin
  if a->>'estado' <> 'OPERADO' then raise exception '%', case when a->>'estado' = 'VIGENTE' then 'El recibo todavía no está aplicado.' else 'La operación está anulada.' end; end if;
  if (a->>'monto')::numeric = 0 then raise exception 'La operación no tiene valor: no lleva partida.'; end if;
  perform pg_advisory_xact_lock(4804, v_loc::integer);
  if public.lot_partida_vigente(v_loc, p_origen, p_id) is not null then raise exception 'La operación ya tiene su partida vigente.'; end if;
  v_id := public.con_generar_partida_int(v_loc, extract(year from f)::integer, extract(month from f)::integer, 'PD', a->>'desc', a->'lineas', p_origen || ' DE LOTIFICACIÓN', p_id, (a->>'monto')::numeric, (f + time '12:00') at time zone 'America/Guatemala', 'PARTIDA DEL MES', null, null);
  perform public.lot_enlazar_partida(p_origen, p_id);
  return v_id;
end;
$f$;
create or replace function public.lot_descontabilizar_int(p_loc bigint, p_origen text, p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare p public.partidas; j jsonb; v_hoy date := public.lot_hoy();
begin
  select * into p from public.partidas where id = public.lot_partida_vigente(p_loc, p_origen, p_id) for update; if p.id is null then return; end if;
  if not p.definitiva and not public.periodo_cerrado(p.localidad_id, p.anio, p.mes) then
    perform set_config('fin.partida', 'si', true);
    update public.partidas set estado = 'ANULADA', aprobada = false, anulada_por = coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA'), anulada_en = now(), motivo_anulacion = coalesce(nullif(trim(p_motivo), ''), 'OPERACIÓN REVERTIDA') where id = p.id;
    perform set_config('fin.partida', '', true); return;
  end if;
  -- Mes cerrado: la original se conserva y se genera la contraria en el mes actual.
  if exists (select 1 from public.partidas_generadas g join public.partidas z on z.id = g.partida_id and z.estado = 'VIGENTE' where g.localidad_id = p_loc and g.origen = 'REVERSIÓN · ' || p_origen || ' DE LOTIFICACIÓN' and g.referencia_id = p_id) then return; end if;
  select jsonb_agg(jsonb_build_object('cuenta', c.codigo, 'debe', l.haber, 'haber', l.debe, 'centro_id', l.centro_id, 'concepto', l.concepto) order by l.linea) into j from public.partida_lineas l join public.cuentas c on c.id = l.cuenta_id where l.partida_id = p.id;
  perform public.con_generar_partida_int(p_loc, extract(year from v_hoy)::integer, extract(month from v_hoy)::integer, 'PD', left(format('REVERSIÓN DE LA PARTIDA %s DE %s/%s · %s', p.numero, p.mes, p.anio, p.descripcion), 300), j, 'REVERSIÓN · ' || p_origen || ' DE LOTIFICACIÓN', p_id, p.total_debe, now(), 'PARTIDA DEL MES', null, null);
end;
$f$;
-- Solo si el 684 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regclass('public.lot_propuestas_resumen') is null then execute $ant$
create or replace function public.lot_contabilizar_al_confirmar() returns trigger language plpgsql security definer set search_path = '' as $f$
begin
  if exists (select 1 from public.lot_parametros where localidad_id = new.localidad_id and not contabiliza_auto) then return null; end if;
  if new.clave_anterior is not null then return null; end if; -- lo migrado se contabiliza desde Contabilización
  begin perform public.lot_contabilizar_int(tg_argv[0], new.id);
  exception when others then raise warning 'Partida pendiente de % %: %', tg_argv[0], new.id, sqlerrm; end; -- la operación no se detiene: queda pendiente
  return null;
end;
$f$
$ant$; end if; end $guarda$;
create or replace function public.lot_descontabilizar_al_anular() returns trigger language plpgsql security definer set search_path = '' as $f$
begin perform public.lot_descontabilizar_int(new.localidad_id, tg_argv[0], new.id, to_jsonb(new)->>'motivo_anulacion'); return null; end;
$f$;
drop trigger if exists lot_facturas_contabilizar on public.lot_facturas;
create constraint trigger lot_facturas_contabilizar after insert on public.lot_facturas deferrable initially deferred for each row when (new.estado = 'OPERADO') execute function public.lot_contabilizar_al_confirmar('FACTURA');
drop trigger if exists lot_facturas_descontabilizar on public.lot_facturas;
create trigger lot_facturas_descontabilizar after update of estado on public.lot_facturas for each row when (old.estado = 'OPERADO' and new.estado = 'ANULADO') execute function public.lot_descontabilizar_al_anular('FACTURA');
drop trigger if exists lot_recibos_contabilizar on public.lot_recibos;
create constraint trigger lot_recibos_contabilizar after insert or update of estado on public.lot_recibos deferrable initially deferred for each row when (new.estado = 'APLICADO') execute function public.lot_contabilizar_al_confirmar('RECIBO');
drop trigger if exists lot_recibos_descontabilizar on public.lot_recibos;
create trigger lot_recibos_descontabilizar after update of estado on public.lot_recibos for each row when (old.estado = 'APLICADO' and new.estado <> 'APLICADO') execute function public.lot_descontabilizar_al_anular('RECIBO');
drop trigger if exists lot_desembolsos_contabilizar on public.lot_desembolsos;
create constraint trigger lot_desembolsos_contabilizar after insert or update of estado on public.lot_desembolsos deferrable initially deferred for each row when (new.estado = 'APLICADO') execute function public.lot_contabilizar_al_confirmar('DESEMBOLSO');
drop trigger if exists lot_desembolsos_descontabilizar on public.lot_desembolsos;
create trigger lot_desembolsos_descontabilizar after update of estado on public.lot_desembolsos for each row when (old.estado = 'APLICADO' and new.estado <> 'APLICADO') execute function public.lot_descontabilizar_al_anular('DESEMBOLSO');
drop trigger if exists lot_anulaciones_contabilizar on public.lot_anulaciones;
create constraint trigger lot_anulaciones_contabilizar after insert on public.lot_anulaciones deferrable initially deferred for each row when (new.tipo = 'CONTRATO' and new.pagado > 0) execute function public.lot_contabilizar_al_confirmar('ANULACIÓN');

-- Solo si el 684 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regclass('public.lot_propuestas_resumen') is null then execute $ant$
create or replace view public.lot_operaciones with (security_invoker = true) as
with o as (
  select 'FACTURA'::text origen, f.id ref, f.localidad_id, f.fecha, f.tipo, f.serie || '-' || f.numero documento, f.concepto, f.valor, f.lote_id, f.cliente_id, f.contrato_id, f.creado_por_nombre usuario from public.lot_facturas f where f.estado = 'OPERADO'
  union all select 'RECIBO', r.id, r.localidad_id, r.fecha, case when r.movimiento = 'EGRESO' then 'DEVOLUCIÓN' when r.clase = 'SERVICIOS' then 'RECIBO DE SERVICIOS' else 'RECIBO DE CONTRATO' end, r.serie || '-' || r.numero, r.concepto, r.valor, r.lote_id, r.cliente_id, r.contrato_id, r.creado_por_nombre from public.lot_recibos r where r.estado = 'APLICADO'
  union all select 'DESEMBOLSO', d.id, d.localidad_id, d.fecha, 'DESEMBOLSO BANCARIO', d.numero || '/' || d.anio, coalesce(d.observaciones, 'DESEMBOLSO BANCARIO'), d.valor, c.lote_id, c.cliente_id, c.id, d.creado_por_nombre from public.lot_desembolsos d join public.lot_contratos c on c.id = d.contrato_id where d.estado = 'APLICADO'
  union all select 'ANULACIÓN', a.id, a.localidad_id, a.fecha, 'ANULACIÓN DE CONTRATO', a.numero::text, a.motivo, greatest(a.capital, a.devuelto), c.lote_id, c.cliente_id, c.id, a.creado_por_nombre from public.lot_anulaciones a join public.lot_contratos c on c.id = a.contrato_id where a.estado = 'OPERADO' and a.tipo = 'CONTRATO' and a.pagado > 0
)
select o.origen || ':' || o.ref id, o.*, l.codigo lote_codigo, l.urbanizacion_id, z.codigo cliente_codigo, z.nombre cliente, k.codigo || '-' || lpad(c.numero::text, 4, '0') contrato, p.id partida_id, p.numero partida_numero, p.mes partida_mes, p.anio partida_anio, case when p.id is not null then 'GENERADA' when o.valor = 0 then 'SIN VALOR' else 'PENDIENTE' end situacion
from o join public.lot_lotes l on l.id = o.lote_id join public.lot_clientes z on z.id = o.cliente_id left join public.lot_contratos c on c.id = o.contrato_id left join public.lot_constructoras k on k.id = c.constructora_id
left join lateral (select z2.id, z2.numero, z2.mes, z2.anio from public.partidas_generadas g join public.partidas z2 on z2.id = g.partida_id and z2.estado = 'VIGENTE' where g.localidad_id = o.localidad_id and g.referencia_id = o.ref and g.origen = o.origen || ' DE LOTIFICACIÓN' order by z2.id desc limit 1) p on true
$ant$; end if; end $guarda$;

create or replace function public.lot_contabilizar(p_origen text, p_id bigint) returns bigint language plpgsql security definer set search_path = '' as $f$
begin perform public.lot_exige((public.lot_asiento_org(p_origen, p_id))); return public.lot_contabilizar_int(p_origen, p_id); end;
$f$;
-- Solo si el 684 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regclass('public.lot_propuestas_resumen') is null then execute $ant$
create or replace function public.lot_asiento_org(p_origen text, p_id bigint) returns bigint language sql stable security definer set search_path = '' as $f$
  select organizacion_id from public.lot_facturas where p_origen = 'FACTURA' and id = p_id union all select organizacion_id from public.lot_recibos where p_origen = 'RECIBO' and id = p_id union all select organizacion_id from public.lot_desembolsos where p_origen = 'DESEMBOLSO' and id = p_id union all select organizacion_id from public.lot_anulaciones where p_origen = 'ANULACIÓN' and id = p_id and tipo = 'CONTRATO';
$f$
$ant$; end if; end $guarda$;
-- Versión del 727 (con la operación): repetir este script no regresa la anterior.
drop function if exists public.lot_contabilizar_lote(bigint, date, date);
create or replace function public.lot_contabilizar_lote(p_loc bigint, p_desde date, p_hasta date, p_origen text default null) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare x record; n integer := 0; v_mal jsonb := '[]'::jsonb;
begin
  perform public.lot_exige((select organizacion_id from public.localidades where id = p_loc));
  for x in select o.origen, o.ref, o.tipo || ' ' || o.documento t from public.lot_operaciones o where o.localidad_id = p_loc and o.situacion = 'PENDIENTE' and (p_origen is null or o.origen = p_origen) and o.fecha between coalesce(p_desde, '1900-01-01') and coalesce(p_hasta, public.lot_hoy()) order by o.fecha, case o.origen when 'FACTURA' then 1 else 2 end, o.ref limit 300 loop
    begin perform public.lot_contabilizar_int(x.origen, x.ref); n := n + 1; exception when others then v_mal := v_mal || jsonb_build_object('operacion', x.t, 'motivo', sqlerrm); end;
  end loop;
  return jsonb_build_object('hechas', n, 'errores', v_mal);
end;
$f$;
-- Solo si el 684 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regclass('public.lot_propuestas_resumen') is null then execute $ant$
create or replace function public.lot_partida_vista(p_origen text, p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare a jsonb; v_org bigint := public.lot_asiento_org(p_origen, p_id); v_loc bigint; v jsonb; j jsonb; v_error text; v_est text;
begin
  if v_org is null or not (v_org = any (public.lot_organizaciones())) then raise exception 'No tienes acceso a esta operación.'; end if;
  select x.l, x.e into v_loc, v_est from (select localidad_id l, estado e from public.lot_facturas where p_origen = 'FACTURA' and id = p_id union all select localidad_id, estado from public.lot_recibos where p_origen = 'RECIBO' and id = p_id union all select localidad_id, estado from public.lot_desembolsos where p_origen = 'DESEMBOLSO' and id = p_id union all select localidad_id, estado from public.lot_anulaciones where p_origen = 'ANULACIÓN' and id = p_id) x;
  select jsonb_agg(jsonb_build_object('id', z.id, 'numero', z.numero, 'mes', z.mes, 'anio', z.anio, 'fecha', (z.fecha at time zone 'America/Guatemala')::date, 'estado', z.estado, 'definitiva', z.definitiva, 'usuario', z.usuario, 'descripcion', z.descripcion, 'motivo', z.motivo_anulacion, 'reversion', g.origen like 'REVERSIÓN%', 'debe', z.total_debe, 'haber', z.total_haber,
      'lineas', (select jsonb_agg(jsonb_build_object('cuenta', c.codigo, 'nombre', c.nombre, 'debe', l.debe, 'haber', l.haber) order by l.linea) from public.partida_lineas l join public.cuentas c on c.id = l.cuenta_id where l.partida_id = z.id)) order by z.id desc) into v
    from public.partidas_generadas g join public.partidas z on z.id = g.partida_id where g.localidad_id = v_loc and g.referencia_id = p_id and g.origen in (p_origen || ' DE LOTIFICACIÓN', 'REVERSIÓN · ' || p_origen || ' DE LOTIFICACIÓN');
  if v_est = 'ANULADO' then return jsonb_build_object('situacion', case when v is null then 'SIN PARTIDA' when exists (select 1 from jsonb_array_elements(v) e where (e->>'reversion')::boolean) then 'REVERTIDA' else 'ANULADA' end, 'partidas', coalesce(v, '[]'::jsonb)); end if;
  if public.lot_partida_vigente(v_loc, p_origen, p_id) is not null then return jsonb_build_object('situacion', 'GENERADA', 'partidas', v); end if;
  if v_est = 'VIGENTE' then return jsonb_build_object('situacion', 'PENDIENTE', 'error', 'El recibo se contabiliza al aplicarlo.', 'lineas', '[]'::jsonb, 'partidas', coalesce(v, '[]'::jsonb)); end if;
  begin
    a := public.lot_asiento(p_origen, p_id);
    select jsonb_agg(jsonb_build_object('cuenta', e.v->>'cuenta', 'nombre', (select c.nombre from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id where k.localidad_id = v_loc and k.activo and c.codigo = e.v->>'cuenta' order by k.version desc limit 1), 'debe', coalesce((e.v->>'debe')::numeric, 0), 'haber', coalesce((e.v->>'haber')::numeric, 0)) order by e.n) into j from jsonb_array_elements(a->'lineas') with ordinality e(v, n);
  exception when others then v_error := sqlerrm; end;
  return jsonb_build_object('situacion', 'PENDIENTE', 'error', v_error, 'lineas', coalesce(j, '[]'::jsonb), 'partidas', coalesce(v, '[]'::jsonb));
end;
$f$
$ant$; end if; end $guarda$;

-- ---------- 7. Permisos: lo interno no se llama desde la aplicación ----------
do $$ declare x record; v_pub text[] := array['lot_catalogos_base', 'lot_plan', 'lot_contrato_guardar', 'lot_recibir', 'lot_recibir_servicios', 'lot_recibo_depositar', 'lot_recibo_aplicar', 'lot_recibo_revertir', 'lot_recibo_anular', 'lot_facturar_contrato', 'lot_factura_fel', 'lot_factura_anular', 'lot_desembolsar', 'lot_desembolso_anular', 'lot_anular_pagos', 'lot_devolver_pago', 'lot_anular_contrato',
  'lot_generar_consumo', 'lot_lectura', 'lot_lecturas_cargar', 'lot_reversar_consumo', 'lot_proyectar_cobros', 'lot_facturar_servicios', 'lot_factura_adicional', 'lot_boletas_cargar', 'lot_boletas_aplicar', 'lot_boleta_corregir', 'lot_boletas_quitar', 'lot_contabilizar', 'lot_contabilizar_lote', 'lot_partida_vista', 'lot_organizaciones', 'lot_edita', 'lot_hoy'];
begin
  for x in select p.oid::regprocedure f, p.proname n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'lot\_%' and to_regclass('public.lot_propuestas_resumen') is null loop   -- con el 684 instalado, los permisos los da ese script
    execute format('revoke execute on function %s from public, anon, authenticated', x.f);
    if x.n = any (v_pub) then execute format('grant execute on function %s to authenticated', x.f); end if;
  end loop;
end $$;
revoke all on public.lot_operaciones from anon, authenticated; grant select on public.lot_operaciones to authenticated;
notify pgrst, 'reload schema';
select 'Lotificaciones: procesos y contabilización instalados.' resultado;
