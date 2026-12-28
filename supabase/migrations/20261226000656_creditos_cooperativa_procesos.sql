-- Script 656 · Créditos Cooperativa (2 de 2): procesos. Requiere el script 655. Se puede ejecutar de nuevo.
--   cre_plan_cuotas (tabla de amortización), cre_autorizar (crea el crédito, sus cuotas y su liquidación), cre_desembolsar,
--   cre_pagar, cre_abonar_capital, cre_recibo_libre, cre_anular_recibo, cre_cargar_mora, cre_ajustar (mora, exoneraciones,
--   fechas, ampliar, congelar, estado y cartera), aho_proyectar, aho_autorizar, aho_movimiento, aho_pagar_intereses,
--   aho_penalizar y cre_contabilizar.
--   Todos verifican que el usuario pueda editar el módulo en la organización del registro.
set lock_timeout = '20s';

create or replace function public.cre_exige(p_org bigint) returns void language plpgsql stable security definer set search_path = '' as $f$
begin
  if p_org is null then raise exception 'El registro no existe.'; end if;
  if not public.cre_edita(p_org) then raise exception 'No tienes permiso para operar créditos en esta organización.'; end if;
end;
$f$;
create or replace function public.cre_hoy() returns date language sql stable set search_path = '' as $f$ select (now() at time zone 'America/Guatemala')::date $f$;

-- ---------- Tabla de amortización ----------
create or replace function public.cre_plan_cuotas(p_monto numeric, p_tasa numeric, p_cuotas integer, p_inicio date, p_primera date, p_metodo text)
returns table (numero integer, fecha_inicio date, fecha_pago date, interes numeric, capital numeric, saldo numeric)
language plpgsql immutable set search_path = '' as $f$
declare s numeric := round(p_monto, 2); r numeric := p_tasa / 1200; c numeric; i integer;
begin
  if p_cuotas is null or p_cuotas < 1 or p_cuotas > 600 then raise exception 'El número de cuotas debe estar entre 1 y 600.'; end if;
  if p_metodo = 'CUOTA NIVELADA' and r > 0 then c := round(p_monto * r / (1 - power(1 + r, -p_cuotas)), 2); else c := round(p_monto / p_cuotas, 2); end if;
  for i in 1 .. p_cuotas loop
    numero := i;
    fecha_pago := (p_primera + make_interval(months => i - 1))::date;
    fecha_inicio := case when i = 1 then p_inicio else (p_primera + make_interval(months => i - 2))::date end;
    interes := round(s * r, 2);
    capital := case when i = p_cuotas then s when p_metodo = 'CUOTA NIVELADA' then greatest(0, least(s, c - interes)) when p_metodo = 'CAPITAL FIJO' then least(s, c) else 0 end;
    s := s - capital; saldo := s;
    return next;
  end loop;
end;
$f$;

-- ---------- Recibos (interno) ----------
create or replace function public.cre_recibo_int(p_loc bigint, p_mov text, p_tipo text, p_fecha date, p_asociado bigint, p_credito bigint, p_concepto text, p_formas jsonb, p_valor numeric)
returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_serie text; v_num integer; v_id bigint; f jsonb := coalesce(p_formas, '{}'::jsonb); v_f numeric; v_cta bigint;
  e numeric := coalesce(nullif(f->>'efectivo', '')::numeric, 0); q numeric := coalesce(nullif(f->>'cheque', '')::numeric, 0); d numeric := coalesce(nullif(f->>'deposito', '')::numeric, 0);
  t numeric := coalesce(nullif(f->>'transferencia', '')::numeric, 0); k numeric := coalesce(nullif(f->>'compensado', '')::numeric, 0);
begin
  if p_fecha is null then raise exception 'Indica la fecha del recibo.'; end if;
  if p_fecha > public.cre_hoy() then raise exception 'La fecha del recibo no puede ser futura.'; end if;
  if coalesce(p_valor, 0) <= 0 then raise exception 'El valor del recibo debe ser mayor que cero.'; end if;
  if least(e, q, d, t, k) < 0 then raise exception 'Las formas de pago no pueden ser negativas.'; end if;
  v_f := round(e + q + d + t + k, 2);
  if v_f <> round(p_valor, 2) then raise exception 'Las formas de pago suman Q % y el recibo es de Q %.', v_f, round(p_valor, 2); end if;
  v_cta := nullif(f->>'cuenta_bancaria_id', '')::bigint;
  if v_cta is not null and not exists (select 1 from public.cuentas_bancarias where id = v_cta and localidad_id = p_loc) then raise exception 'La cuenta bancaria no es de la empresa.'; end if;
  select case when p_mov = 'INGRESO' then serie_ingresos else serie_egresos end into v_serie from public.cre_parametros where localidad_id = p_loc;
  v_serie := coalesce(nullif(trim(v_serie), ''), case when p_mov = 'INGRESO' then 'B' else 'E' end);
  perform pg_advisory_xact_lock(4658, p_loc::integer);
  select coalesce(max(numero), 0) + 1 into v_num from public.cre_recibos where localidad_id = p_loc and serie = v_serie;
  insert into public.cre_recibos (organizacion_id, localidad_id, movimiento, tipo, serie, numero, recibo_fisico, fecha, asociado_id, credito_id, concepto, efectivo, cheque, deposito, transferencia, compensado, cuenta_bancaria_id, documento, fecha_documento)
  values (0, p_loc, p_mov, p_tipo, v_serie, v_num, nullif(trim(f->>'recibo_fisico'), ''), p_fecha, p_asociado, p_credito, left(upper(p_concepto), 300), e, q, d, t, k,
    v_cta, nullif(upper(trim(f->>'documento')), ''), nullif(f->>'fecha_documento', '')::date) returning id into v_id;
  return v_id;
end;
$f$;
create or replace function public.cre_evento_int(p_credito bigint, p_evento text, p_descripcion text) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_id bigint;
begin
  insert into public.cre_eventos (organizacion_id, localidad_id, asociado_id, credito_id, evento, descripcion, automatico)
  select organizacion_id, localidad_id, asociado_id, id, p_evento, left(p_descripcion, 1000), true from public.cre_creditos where id = p_credito returning id into v_id;
  return v_id;
end;
$f$;
create or replace function public.cre_revisar_fin(p_credito bigint) returns void language plpgsql security definer set search_path = '' as $f$
begin
  if not exists (select 1 from public.cre_cuotas where credito_id = p_credito and saldo > 0) then
    update public.cre_creditos set estado = 'FINALIZADO' where id = p_credito and estado in ('ACTIVO', 'JURÍDICO');
    if found then perform public.cre_evento_int(p_credito, 'CANCELACIÓN', 'El crédito quedó cancelado: sin saldo pendiente.'); end if;
  end if;
end;
$f$;

-- Aplica un pago a las cuotas en orden: gastos administrativos, mora, interés, otros y capital de cada una.
create or replace function public.cre_pagar_int(p_credito bigint, p_valor numeric, p_fecha date, p_tipo text, p_formas jsonb, p_cuota bigint, p_solo_interes boolean, p_concepto text)
returns bigint language plpgsql security definer set search_path = '' as $f$
declare c public.cre_creditos; q record; v_rec bigint; v numeric := round(p_valor, 2); g numeric; m numeric; i numeric; o numeric; k numeric; t numeric[] := array[0, 0, 0, 0, 0]::numeric[];
begin
  select * into c from public.cre_creditos where id = p_credito for update;
  v_rec := public.cre_recibo_int(c.localidad_id, 'INGRESO', p_tipo, p_fecha, c.asociado_id, c.id, p_concepto, p_formas, v);
  for q in select * from public.cre_cuotas where credito_id = c.id and saldo > 0 and (p_cuota is null or id = p_cuota) order by numero for update loop
    exit when v <= 0;
    g := 0; m := 0; o := 0; k := 0;
    if not p_solo_interes then g := least(v, q.gastos - q.pag_gastos); v := v - g; m := least(v, q.mora - q.pag_mora); v := v - m; end if;
    i := least(v, q.interes - q.pag_interes); v := v - i;
    if not p_solo_interes then o := least(v, q.otros - q.pag_otros); v := v - o; k := least(v, q.capital - q.pag_capital); v := v - k; end if;
    continue when g + m + i + o + k = 0;
    update public.cre_cuotas set pag_gastos = pag_gastos + g, pag_mora = pag_mora + m, pag_interes = pag_interes + i, pag_otros = pag_otros + o, pag_capital = pag_capital + k where id = q.id;
    insert into public.cre_recibo_lineas (organizacion_id, localidad_id, recibo_id, cuota_id, capital, interes, otros, mora, gastos) values (0, c.localidad_id, v_rec, q.id, k, i, o, m, g);
    t := array[t[1] + k, t[2] + i, t[3] + o, t[4] + m, t[5] + g];
  end loop;
  if v > 0 then raise exception 'El pago excede en Q % lo pendiente %.', v, case when p_cuota is null then 'del crédito' else 'de la cuota' end; end if;
  update public.cre_recibos set capital = t[1], interes = t[2], otros = t[3], mora = t[4], gastos = t[5] where id = v_rec;
  perform public.cre_revisar_fin(c.id);
  return v_rec;
end;
$f$;
create or replace function public.cre_operable(p_credito bigint) returns public.cre_creditos language plpgsql security definer set search_path = '' as $f$
declare c public.cre_creditos;
begin
  select * into c from public.cre_creditos where id = p_credito for update;
  perform public.cre_exige(c.organizacion_id);
  if c.estado not in ('ACTIVO', 'JURÍDICO') then raise exception 'El crédito % está % y ya no se opera.', c.codigo, lower(c.estado); end if;
  if c.congelado_en is not null then raise exception 'El crédito % está congelado desde el %: descongélalo para operarlo.', c.codigo, to_char(c.congelado_en, 'DD/MM/YYYY'); end if;
  return c;
end;
$f$;
create or replace function public.cre_pagar(p_credito bigint, p_valor numeric, p_fecha date, p_formas jsonb, p_cuota bigint default null) returns bigint language plpgsql security definer set search_path = '' as $f$
declare c public.cre_creditos;
begin
  c := public.cre_operable(p_credito);
  if p_cuota is not null and not exists (select 1 from public.cre_cuotas where id = p_cuota and credito_id = c.id) then raise exception 'La cuota no es de este crédito.'; end if;
  return public.cre_pagar_int(c.id, p_valor, p_fecha, 'CUOTA', p_formas - 'compensado', p_cuota, false, 'PAGO DE CRÉDITO NO. ' || c.codigo);
end;
$f$;

-- Reparte de nuevo el capital de las cuotas que aún no vencen (abono a capital o ampliación).
create or replace function public.cre_replanear(p_credito bigint, p_capital numeric, p_desde integer) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.cre_creditos; n integer;
begin
  select * into c from public.cre_creditos where id = p_credito;
  select count(*) into n from public.cre_cuotas where credito_id = p_credito and numero >= p_desde;
  update public.cre_cuotas q set interes = p.interes, capital = p.capital
  from public.cre_plan_cuotas(p_capital, c.tasa, n, c.fecha, c.primera_cuota, c.metodo) p
  where q.credito_id = p_credito and q.numero = p_desde + p.numero - 1;
end;
$f$;
-- Primera cuota del tramo final sin pagos y que aún no vence.
create or replace function public.cre_desde(p_credito bigint, p_fecha date) returns integer language sql stable security definer set search_path = '' as $f$
  select min(numero) from public.cre_cuotas where credito_id = p_credito
    and numero > coalesce((select max(numero) from public.cre_cuotas where credito_id = p_credito and (abonado > 0 or fecha_pago <= p_fecha)), 0);
$f$;
create or replace function public.cre_abonar_capital(p_credito bigint, p_valor numeric, p_fecha date, p_formas jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare c public.cre_creditos; v_desde integer; v_k numeric; v_rec bigint; v_resp jsonb; v_ev bigint; v_v numeric := round(p_valor, 2);
begin
  c := public.cre_operable(p_credito); v_desde := public.cre_desde(p_credito, p_fecha);
  select coalesce(sum(capital), 0) into v_k from public.cre_cuotas where credito_id = c.id and numero >= v_desde;
  if v_k = 0 then raise exception 'El crédito no tiene capital en cuotas futuras: usa «Operar pago».'; end if;
  if v_v > v_k then raise exception 'El abono pasa del capital de las cuotas que faltan (Q %).', v_k; end if;
  select jsonb_agg(jsonb_build_object('id', id, 'interes', interes, 'capital', capital, 'otros', otros)) into v_resp from public.cre_cuotas where credito_id = c.id and numero >= v_desde;
  v_rec := public.cre_recibo_int(c.localidad_id, 'INGRESO', 'CAPITAL', p_fecha, c.asociado_id, c.id, 'ABONO A CAPITAL DE CRÉDITO NO. ' || c.codigo, p_formas - 'compensado', v_v);
  update public.cre_recibos set capital = v_v where id = v_rec;
  update public.cre_creditos set abonos_capital = abonos_capital + v_v where id = c.id;
  if v_v = v_k then update public.cre_cuotas set capital = 0, interes = 0, otros = 0 where credito_id = c.id and numero >= v_desde;
  else perform public.cre_replanear(c.id, v_k - v_v, v_desde); end if;
  v_ev := public.cre_evento_int(c.id, 'ABONO A CAPITAL', format('Abono a capital de Q %s: se recalcularon las cuotas desde la No. %s.', v_v, v_desde));
  update public.cre_recibos set respaldo = jsonb_build_object('evento', v_ev, 'cuotas', v_resp) where id = v_rec;
  perform public.cre_revisar_fin(c.id);
  return v_rec;
end;
$f$;

-- Recibo sin crédito: ingreso del asociado (aportación, ahorro corriente, cuota de ingreso, otros) u otros egresos.
create or replace function public.cre_recibo_libre(p_asociado bigint, p_movimiento text, p_fecha date, p_valores jsonb, p_concepto text, p_formas jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare a public.cre_asociados; v_rec bigint; v_a numeric := round(coalesce(nullif(p_valores->>'aportacion', '')::numeric, 0), 2); v_h numeric := round(coalesce(nullif(p_valores->>'ahorro', '')::numeric, 0), 2);
  v_i numeric := round(coalesce(nullif(p_valores->>'ingreso', '')::numeric, 0), 2); v_o numeric := round(coalesce(nullif(p_valores->>'otros', '')::numeric, 0), 2);
begin
  select * into a from public.cre_asociados where id = p_asociado;
  perform public.cre_exige(a.organizacion_id);
  if p_movimiento not in ('INGRESO', 'EGRESO') then raise exception 'Movimiento no válido.'; end if;
  if least(v_a, v_h, v_i, v_o) < 0 then raise exception 'Los valores no pueden ser negativos.'; end if;
  v_rec := public.cre_recibo_int(a.localidad_id, p_movimiento, case when v_a + v_h + v_i > 0 and p_movimiento = 'INGRESO' then 'INICIAL' else 'OTRO' end, p_fecha, a.id, null, coalesce(nullif(trim(p_concepto), ''), 'RECIBO DE ' || p_movimiento || ' · ASOCIADO NO. ' || a.codigo), p_formas - 'compensado', v_a + v_h + v_i + v_o);
  update public.cre_recibos set aportacion = v_a, ahorro = v_h, ingreso = v_i, otros = v_o where id = v_rec;
  return v_rec;
end;
$f$;

-- ---------- Autorización: crea el crédito ----------
create or replace function public.cre_retener(p_credito bigint, p_concepto text, p_valor numeric, p_fecha date) returns void language sql security definer set search_path = '' as $f$
  insert into public.cre_liquidacion (organizacion_id, localidad_id, credito_id, concepto, retenido, valor, estado, fecha)
  select 0, localidad_id, id, p_concepto, true, p_valor, 'RETENIDO', p_fecha from public.cre_creditos where id = p_credito;
$f$;
create or replace function public.cre_autorizar(p_solicitud bigint) returns bigint language plpgsql security definer set search_path = '' as $f$
declare s public.cre_solicitudes; a public.cre_asociados; x public.cre_creditos; v_id bigint; v_metodo text; v_gracia integer; v_int numeric := 0; v_ant numeric := 0; v_t numeric; v_liq numeric; v_rec bigint;
begin
  select * into s from public.cre_solicitudes where id = p_solicitud for update;
  perform public.cre_exige(s.organizacion_id);
  if s.clase <> 'SOLICITUD' or s.estado <> 'FINALIZADO' then raise exception 'Solo se autoriza una solicitud finalizada.'; end if;
  if s.tipo_id is null or s.amortizacion_id is null then raise exception 'Falta el tipo de crédito o la amortización.'; end if;
  if s.tipo_solicitud <> 'NUEVA SOLICITUD' and cardinality(s.creditos_anteriores) = 0 then raise exception 'Elige los créditos anteriores que se cancelan con esta solicitud.'; end if;
  if s.tipo_solicitud = 'NUEVA SOLICITUD' and cardinality(s.creditos_anteriores) > 0 then raise exception 'Una solicitud nueva no cancela créditos anteriores.'; end if;
  select * into a from public.cre_asociados where id = s.asociado_id;
  if a.estado <> 'ACTIVO' then raise exception 'El asociado no está activo.'; end if;
  select metodo into v_metodo from public.cre_amortizaciones where id = s.amortizacion_id and localidad_id = s.localidad_id;
  if v_metodo is null then raise exception 'La amortización no es de la empresa.'; end if;
  select dias_gracia into v_gracia from public.cre_parametros where localidad_id = s.localidad_id;
  insert into public.cre_creditos (organizacion_id, localidad_id, codigo, asociado_id, solicitud_id, tipo_id, amortizacion_id, destino_id, garantia_id, sector_id, cartera_id, notario_id, colaborador_id, metodo, fecha, primera_cuota, monto, tasa, tasa_mora, observaciones)
  values (0, s.localidad_id, s.codigo, s.asociado_id, s.id, s.tipo_id, s.amortizacion_id, s.destino_id, s.garantia_id, s.sector_id, s.cartera_id, s.notario_id, s.colaborador_id, v_metodo, s.fecha, s.primera_cuota, s.monto, s.tasa, s.tasa_mora, s.observaciones) returning id into v_id;
  insert into public.cre_cuotas (organizacion_id, localidad_id, credito_id, numero, fecha_inicio, fecha_pago, fecha_limite, interes, capital, otros)
  select 0, s.localidad_id, v_id, p.numero, p.fecha_inicio, p.fecha_pago, p.fecha_pago + coalesce(v_gracia, 5), p.interes, p.capital, s.otros_cuota
  from public.cre_plan_cuotas(s.monto, s.tasa, s.cuotas, s.fecha, s.primera_cuota, v_metodo) p;
  -- Créditos anteriores que se cancelan con este: capital pendiente más lo vencido que no se exonere.
  for x in select * from public.cre_creditos where id = any (s.creditos_anteriores) order by id for update loop
    if x.asociado_id <> s.asociado_id or x.localidad_id <> s.localidad_id then raise exception 'El crédito % no es de este asociado.', x.codigo; end if;
    if x.estado not in ('ACTIVO', 'JURÍDICO') then raise exception 'El crédito % ya no está activo.', x.codigo; end if;
    update public.cre_cuotas set exonerado = exonerado + case when s.exonera_interes then (interes - pag_interes) + (otros - pag_otros) else 0 end + case when s.exonera_mora then (mora - pag_mora) + (gastos - pag_gastos) else 0 end,
      interes = case when s.exonera_interes or fecha_inicio >= s.fecha then pag_interes else interes end, otros = case when s.exonera_interes or fecha_inicio >= s.fecha then pag_otros else otros end,
      mora = case when s.exonera_mora then pag_mora else mora end, gastos = case when s.exonera_mora then pag_gastos else gastos end
    where credito_id = x.id and saldo > 0;
    select coalesce(sum(saldo), 0) into v_t from public.cre_cuotas where credito_id = x.id;
    if v_t > 0 then
      perform public.cre_pagar_int(x.id, v_t, s.fecha, 'COMPENSACIÓN', jsonb_build_object('compensado', v_t), null, false, 'CANCELACIÓN DEL CRÉDITO ' || x.codigo || ' CON EL CRÉDITO ' || s.codigo);
      perform public.cre_retener(v_id, 'CANCELACIÓN DEL CRÉDITO ' || x.codigo, v_t, s.fecha);
    end if;
    update public.cre_creditos set estado = 'RENEGOCIADO', congelado_en = null where id = x.id;
    perform public.cre_evento_int(x.id, 'RENEGOCIACIÓN', format('%s: cancelado con el crédito %s por Q %s.', s.tipo_solicitud, s.codigo, v_t));
    v_ant := v_ant + v_t;
  end loop;
  if s.meses_interes > 0 then
    select coalesce(sum(interes), 0) into v_int from public.cre_cuotas where credito_id = v_id and numero <= s.meses_interes;
    if v_int > 0 then
      perform public.cre_pagar_int(v_id, v_int, s.fecha, 'COMPENSACIÓN', jsonb_build_object('compensado', v_int), null, true, format('INTERÉS ANTICIPADO DE %s MES(ES) DEL CRÉDITO %s', s.meses_interes, s.codigo));
      perform public.cre_retener(v_id, format('INTERESES (%s MESES)', s.meses_interes), v_int, s.fecha);
    end if;
  end if;
  if s.ingreso_asociado > 0 then
    v_rec := public.cre_recibo_int(s.localidad_id, 'INGRESO', 'COMPENSACIÓN', s.fecha, s.asociado_id, v_id, 'INGRESO DE ASOCIADO DESCONTADO DEL CRÉDITO ' || s.codigo, jsonb_build_object('compensado', s.ingreso_asociado), s.ingreso_asociado);
    update public.cre_recibos set ingreso = s.ingreso_asociado where id = v_rec;
    perform public.cre_retener(v_id, 'INGRESO DE ASOCIADO', s.ingreso_asociado, s.fecha);
  end if;
  if s.pagos_admon > 0 then
    v_rec := public.cre_recibo_int(s.localidad_id, 'INGRESO', 'COMPENSACIÓN', s.fecha, s.asociado_id, v_id, 'PAGOS ADMINISTRATIVOS DESCONTADOS DEL CRÉDITO ' || s.codigo, jsonb_build_object('compensado', s.pagos_admon), s.pagos_admon);
    update public.cre_recibos set otros = s.pagos_admon where id = v_rec;
    perform public.cre_retener(v_id, 'PAGOS ADMINISTRATIVOS', s.pagos_admon, s.fecha);
  end if;
  v_liq := s.monto - s.comision - s.honorarios - v_int - s.ingreso_asociado - s.pagos_admon - v_ant;
  if v_liq < 0 then raise exception 'Los descuentos pasan del monto del crédito por Q %.', -v_liq; end if;
  insert into public.cre_liquidacion (organizacion_id, localidad_id, credito_id, concepto, beneficiario, valor)
  select 0, s.localidad_id, v_id, y.c, y.b, y.v from (values ('COMISIÓN DEL ASESOR', (select nombre from public.cre_terceros where id = s.colaborador_id), s.comision),
    ('HONORARIOS NOTARIALES', (select nombre from public.cre_terceros where id = s.notario_id), s.honorarios), ('LÍQUIDO AL ASOCIADO', a.nombre, v_liq)) as y(c, b, v) where y.v > 0;
  perform set_config('fin.creditos', 'si', true);
  update public.cre_solicitudes set estado = 'AUTORIZADO' where id = s.id;
  perform set_config('fin.creditos', '', true);
  perform public.cre_evento_int(v_id, 'CRÉDITO AUTORIZADO', format('Crédito %s autorizado por Q %s a %s cuotas.', s.codigo, s.monto, s.cuotas));
  return v_id;
end;
$f$;

-- Paga una línea de la liquidación; si se pide, emite el cheque o la nota de débito en Caja y Bancos.
create or replace function public.cre_desembolsar(p_linea bigint, p_fecha date, p_forma text, p_cuenta bigint, p_documento text, p_en_bancos boolean default false) returns bigint language plpgsql security definer set search_path = '' as $f$
declare l public.cre_liquidacion; c public.cre_creditos; b public.cuentas_bancarias; v_mov bigint; v_ben text;
begin
  select * into l from public.cre_liquidacion where id = p_linea for update;
  perform public.cre_exige(l.organizacion_id);
  if l.estado <> 'PENDIENTE' then raise exception 'Este desembolso ya está %.', lower(l.estado); end if;
  if p_fecha is null then raise exception 'Indica la fecha del desembolso.'; end if;
  if p_forma is null or p_forma not in ('CHEQUE', 'TRANSFERENCIA', 'EFECTIVO') then raise exception 'Forma de pago no válida.'; end if;
  select * into c from public.cre_creditos where id = l.credito_id;
  if p_forma <> 'EFECTIVO' then
    select * into b from public.cuentas_bancarias where id = p_cuenta and localidad_id = l.localidad_id;
    if b.id is null then raise exception 'Elige la cuenta bancaria de la empresa.'; end if;
  end if;
  if p_en_bancos and p_forma <> 'EFECTIVO' then
    if (select iso from public.monedas where id = b.moneda_id) is distinct from 'GTQ' then raise exception 'La cuenta bancaria debe ser en quetzales.'; end if;
    v_ben := coalesce(l.beneficiario, 'SIN BENEFICIARIO');
    insert into public.movimientos_bancarios (organizacion_id, localidad_id, cuenta_bancaria_id, tipo, numero_documento, fecha, moneda_id, tipo_cambio, valor, descripcion, tipo_tercero, tercero_codigo, tercero_nombre, deposito_por)
    values (l.organizacion_id, l.localidad_id, b.id, case when p_forma = 'CHEQUE' then 'CHEQUE' else 'NOTA_DEBITO' end, nullif(trim(p_documento), ''), p_fecha, b.moneda_id, 1, l.valor, left(l.concepto || ' · CRÉDITO ' || c.codigo, 300), 'OTRO', c.codigo, v_ben, v_ben)
    returning id into v_mov;
  end if;
  update public.cre_liquidacion set estado = 'PAGADO', fecha = p_fecha, forma = p_forma, cuenta_bancaria_id = b.id, movimiento_id = v_mov,
    documento = coalesce((select numero_documento from public.movimientos_bancarios where id = v_mov), nullif(upper(trim(p_documento)), '')) where id = l.id;
  perform public.cre_evento_int(c.id, 'DESEMBOLSO', format('%s por Q %s con %s.', l.concepto, l.valor, lower(p_forma)));
  return v_mov;
end;
$f$;

-- ---------- Mora ----------
-- Cada cuota vencida cobra mora desde su fecha de pago hasta la siguiente cuota: base × % anual / 12, en proporción a los días;
-- la última cuota sigue acumulando. Los gastos administrativos son un valor por día. Lo cambiado a mano o exonerado no se recalcula.
create or replace function public.cre_mora_int(p_credito bigint, p_fecha date) returns numeric language plpgsql security definer set search_path = '' as $f$
declare v numeric;
begin
  with c as (select k.tasa_mora, k.aplica_gastos, coalesce(p.gasto_diario, 0) gd, coalesce(p.base_mora, 'SALDO DE CAPITAL') bm, k.monto - k.abonos_capital - (select coalesce(sum(pag_capital), 0) from public.cre_cuotas where credito_id = k.id) saldo_capital
      from public.cre_creditos k left join public.cre_parametros p on p.localidad_id = k.localidad_id where k.id = p_credito),
    q as (select y.*, y.interes + y.capital + y.otros - y.pag_interes - y.pag_capital - y.pag_otros pend, lead(y.fecha_pago) over (order by y.numero) sig from public.cre_cuotas y where y.credito_id = p_credito),
    z as (select q.id, c.tasa_mora, c.aplica_gastos, c.gd, case when c.bm = 'CUOTA VENCIDA' then q.pend else c.saldo_capital end base,
        least(p_fecha, coalesce(q.sig, p_fecha)) - q.fecha_pago dias, coalesce(q.sig - q.fecha_pago, 30) periodo
      from q cross join c where q.fecha_limite < p_fecha and not q.mora_manual and q.pend > 0),
    u as (update public.cre_cuotas w set mora = greatest(w.pag_mora, round(z.base * z.tasa_mora / 1200 * z.dias / z.periodo, 2)), gastos = greatest(w.pag_gastos, case when z.aplica_gastos then round(z.dias * z.gd, 2) else 0 end)
      from z where w.id = z.id returning w.mora - w.pag_mora + w.gastos - w.pag_gastos t)
  select coalesce(sum(t), 0) into v from u;
  return v;
end;
$f$;
create or replace function public.cre_cargar_mora(p_loc bigint, p_fecha date, p_credito bigint default null) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare c record; n integer := 0; t numeric := 0; v numeric;
begin
  perform public.cre_exige((select organizacion_id from public.localidades where id = p_loc));
  if p_fecha is null or p_fecha > public.cre_hoy() then raise exception 'La fecha de cálculo no puede ser futura.'; end if;
  for c in select id from public.cre_creditos where localidad_id = p_loc and estado in ('ACTIVO', 'JURÍDICO') and congelado_en is null and (p_credito is null or id = p_credito) order by id for update loop
    v := public.cre_mora_int(c.id, p_fecha); if v > 0 then n := n + 1; t := t + v; end if;
  end loop;
  return jsonb_build_object('creditos', n, 'total', t);
end;
$f$;

-- ---------- Ajustes del crédito (todos quedan en la bitácora con su motivo) ----------
create or replace function public.cre_ajustar(p_credito bigint, p_accion text, p_datos jsonb, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.cre_creditos; q public.cre_cuotas; d jsonb := coalesce(p_datos, '{}'::jsonb); v1 numeric; v2 numeric; n integer; v_n integer; v_f date; v_desde integer; v_k numeric; v_txt text; v_gr integer; v_sig boolean;
begin
  if p_accion in ('DESCONGELAR', 'DATOS') then
    select * into c from public.cre_creditos where id = p_credito for update; perform public.cre_exige(c.organizacion_id);
  else c := public.cre_operable(p_credito); end if;
  if p_accion in ('MORA', 'EXONERAR INTERÉS', 'EXONERAR MORA', 'FECHA') then
    select * into q from public.cre_cuotas where id = (d->>'cuota')::bigint and credito_id = c.id for update;
    if q.id is null then raise exception 'Elige la cuota.'; end if;
    if q.saldo <= 0 and p_accion <> 'MORA' then raise exception 'La cuota % ya está pagada.', q.numero; end if;
  end if;
  v1 := round(coalesce(nullif(d->>'valor1', '')::numeric, 0), 2); v2 := round(coalesce(nullif(d->>'valor2', '')::numeric, 0), 2);
  if v1 < 0 or v2 < 0 then raise exception 'Los valores no pueden ser negativos.'; end if;
  if p_accion = 'MORA' then
    -- valor1 = mora, valor2 = gastos administrativos; AGREGAR los suma, CAMBIAR los reemplaza.
    if d->>'modo' = 'AGREGAR' then v1 := q.mora + v1; v2 := q.gastos + v2; end if;
    if v1 < q.pag_mora or v2 < q.pag_gastos then raise exception 'No puede quedar menos de lo ya pagado.'; end if;
    update public.cre_cuotas set mora = v1, gastos = v2, mora_manual = true where id = q.id;
    v_txt := format('Cuota %s: mora Q %s y gastos administrativos Q %s.', q.numero, v1, v2);
  elsif p_accion = 'EXONERAR INTERÉS' then
    if d->>'modo' = 'COMPLETO' then v1 := q.interes - q.pag_interes; v2 := q.otros - q.pag_otros; end if;
    if v1 > q.interes - q.pag_interes or v2 > q.otros - q.pag_otros then raise exception 'La exoneración pasa de lo pendiente de la cuota.'; end if;
    if v1 + v2 = 0 then raise exception 'No hay valores que exonerar.'; end if;
    update public.cre_cuotas set interes = interes - v1, otros = otros - v2, exonerado = exonerado + v1 + v2 where id = q.id;
    v_txt := format('Cuota %s: exonerado interés Q %s y otros Q %s.', q.numero, v1, v2);
  elsif p_accion = 'EXONERAR MORA' then
    if d->>'modo' = 'COMPLETO' then v1 := q.mora - q.pag_mora; v2 := q.gastos - q.pag_gastos; end if;
    if v1 > q.mora - q.pag_mora or v2 > q.gastos - q.pag_gastos then raise exception 'La exoneración pasa de lo pendiente de la cuota.'; end if;
    if v1 + v2 = 0 then raise exception 'No hay valores que exonerar.'; end if;
    update public.cre_cuotas set mora = mora - v1, gastos = gastos - v2, exonerado = exonerado + v1 + v2, mora_manual = true where id = q.id;
    v_txt := format('Cuota %s: exonerada mora Q %s y gastos Q %s.', q.numero, v1, v2);
  elsif p_accion = 'FECHA' then
    v_f := (d->>'fecha')::date; v_sig := coalesce((d->>'siguientes')::boolean, false); if v_f is null then raise exception 'Indica la nueva fecha.'; end if;
    v_gr := q.fecha_limite - q.fecha_pago;
    if v_f <= q.fecha_inicio then raise exception 'La fecha debe ser posterior al inicio de la cuota (%).', to_char(q.fecha_inicio, 'DD/MM/YYYY'); end if;
    if v_sig then
      -- Todas las que siguen toman el mismo día del mes.
      update public.cre_cuotas set fecha_pago = (v_f + make_interval(months => numero - q.numero))::date, fecha_limite = (v_f + make_interval(months => numero - q.numero))::date + v_gr,
        fecha_inicio = case when numero = q.numero then fecha_inicio else (v_f + make_interval(months => numero - q.numero - 1))::date end where credito_id = c.id and numero >= q.numero;
    else
      if exists (select 1 from public.cre_cuotas where credito_id = c.id and numero = q.numero + 1 and fecha_pago <= v_f) then raise exception 'La fecha debe ser anterior a la cuota siguiente.'; end if;
      update public.cre_cuotas set fecha_pago = v_f, fecha_limite = v_f + v_gr where id = q.id;
      update public.cre_cuotas set fecha_inicio = v_f where credito_id = c.id and numero = q.numero + 1;
    end if;
    v_txt := format('Cuota %s: fecha de pago del %s al %s%s.', q.numero, to_char(q.fecha_pago, 'DD/MM/YYYY'), to_char(v_f, 'DD/MM/YYYY'), case when v_sig then ' y las siguientes' else '' end);
  elsif p_accion = 'AMPLIAR' then
    v_n := (d->>'cuotas')::integer; select max(numero) into n from public.cre_cuotas where credito_id = c.id;
    if v_n is null or v_n <= n or v_n > 600 then raise exception 'Indica un total de cuotas mayor que % (hasta 600).', n; end if;
    select * into q from public.cre_cuotas where credito_id = c.id and numero = n;
    if q.pag_capital > 0 then raise exception 'La última cuota ya tiene capital pagado: no se puede ampliar.'; end if;
    v_desde := coalesce(public.cre_desde(c.id, public.cre_hoy()), n + 1);
    select coalesce(sum(capital), 0) into v_k from public.cre_cuotas where credito_id = c.id and numero >= least(v_desde, n);
    if v_desde > n then update public.cre_cuotas set capital = 0 where id = q.id; end if;
    insert into public.cre_cuotas (organizacion_id, localidad_id, credito_id, numero, fecha_inicio, fecha_pago, fecha_limite, otros)
    select 0, c.localidad_id, c.id, g, (q.fecha_pago + make_interval(months => g - n - 1))::date, (q.fecha_pago + make_interval(months => g - n))::date, (q.fecha_pago + make_interval(months => g - n))::date + (q.fecha_limite - q.fecha_pago), q.otros from generate_series(n + 1, v_n) g;
    perform public.cre_replanear(c.id, v_k, v_desde);
    v_txt := format('Cuotas ampliadas de %s a %s.', n, v_n);
  elsif p_accion = 'CONGELAR' then
    v_f := coalesce(nullif(d->>'fecha', '')::date, public.cre_hoy());
    if v_f > public.cre_hoy() then raise exception 'La fecha no puede ser futura.'; end if;
    perform public.cre_mora_int(c.id, v_f);
    update public.cre_creditos set congelado_en = v_f, estado = 'JURÍDICO' where id = c.id;
    v_txt := format('Crédito congelado al %s y trasladado a jurídico.', to_char(v_f, 'DD/MM/YYYY'));
  elsif p_accion = 'DESCONGELAR' then
    if c.congelado_en is null then raise exception 'El crédito no está congelado.'; end if;
    update public.cre_creditos set congelado_en = null, estado = 'ACTIVO' where id = c.id; v_txt := 'Crédito descongelado.';
  elsif p_accion = 'DATOS' then
    if nullif(d->>'cartera_id', '') is not null and not exists (select 1 from public.cre_carteras where id = (d->>'cartera_id')::bigint and localidad_id = c.localidad_id) then raise exception 'La cartera no es de la empresa.'; end if;
    update public.cre_creditos set cartera_id = case when d ? 'cartera_id' then nullif(d->>'cartera_id', '')::bigint else cartera_id end,
      caso_especial = coalesce((d->>'caso_especial')::boolean, caso_especial), aplica_gastos = coalesce((d->>'aplica_gastos')::boolean, aplica_gastos), revisado = coalesce((d->>'revisado')::boolean, revisado),
      observaciones = case when d ? 'observaciones' then nullif(trim(d->>'observaciones'), '') else observaciones end where id = c.id;
    if not (d ? 'cartera_id') then return; end if;
    v_txt := 'Cartera asignada: ' || coalesce((select nombre from public.cre_carteras where id = nullif(d->>'cartera_id', '')::bigint), 'ninguna') || '.';
  else raise exception 'Acción no válida.'; end if;
  perform public.cre_evento_int(c.id, p_accion, v_txt || case when nullif(trim(p_motivo), '') is null then '' else ' Motivo: ' || trim(p_motivo) end);
  perform public.cre_revisar_fin(c.id);
end;
$f$;

-- ---------- Ahorros ----------
create or replace function public.aho_disponible(p_cuenta bigint) returns numeric language sql stable security definer set search_path = '' as $f$
  select coalesce((select sum(valor) from public.aho_movimientos where cuenta_id = p_cuenta and not anulado), 0) - coalesce((select sum(capital) from public.aho_certificados where cuenta_id = p_cuenta and estado = 'VIGENTE'), 0);
$f$;
create or replace function public.aho_movimiento(p_cuenta bigint, p_tipo text, p_fecha date, p_valor numeric, p_formas jsonb, p_observaciones text default null) returns bigint language plpgsql security definer set search_path = '' as $f$
declare k public.aho_cuentas; v_rec bigint; v numeric := round(p_valor, 2);
begin
  select * into k from public.aho_cuentas where id = p_cuenta for update;
  perform public.cre_exige(k.organizacion_id);
  if k.estado <> 'ACTIVA' then raise exception 'La cuenta está cerrada.'; end if;
  if p_tipo is null or p_tipo not in ('APORTACIÓN', 'RETIRO') then raise exception 'Movimiento no válido.'; end if;
  if p_tipo = 'RETIRO' and v > public.aho_disponible(k.id) then raise exception 'La cuenta solo tiene Q % disponibles (sin los certificados vigentes).', public.aho_disponible(k.id); end if;
  v_rec := public.cre_recibo_int(k.localidad_id, case when p_tipo = 'RETIRO' then 'EGRESO' else 'INGRESO' end, p_tipo, p_fecha, k.asociado_id, null, p_tipo || ' · CUENTA ' || k.numero, p_formas - 'compensado', v);
  update public.cre_recibos set ahorro = v, cuenta_id = k.id where id = v_rec;
  insert into public.aho_movimientos (organizacion_id, localidad_id, cuenta_id, fecha, tipo, valor, recibo_id, observaciones) values (0, k.localidad_id, k.id, p_fecha, p_tipo, case when p_tipo = 'RETIRO' then -v else v end, v_rec, nullif(trim(p_observaciones), ''));
  return v_rec;
end;
$f$;
-- Proyección: el plan sale del capital y la tasa del plazo (desde 1, 5 o 10 años). p_tasa la reemplaza.
create or replace function public.aho_proyectar(p_cuenta bigint, p_capital numeric, p_anios integer, p_fecha date, p_tasa numeric default null) returns bigint language plpgsql security definer set search_path = '' as $f$
declare k public.aho_cuentas; p public.aho_planes; v_t numeric; v_min numeric; v_id bigint; v_n integer; v_c numeric := round(p_capital, 2);
begin
  select * into k from public.aho_cuentas where id = p_cuenta for update;
  perform public.cre_exige(k.organizacion_id);
  if k.estado <> 'ACTIVA' then raise exception 'La cuenta está cerrada.'; end if;
  if p_fecha is null then raise exception 'Indica la fecha del certificado.'; end if;
  if p_anios is null or p_anios not between 1 and 30 then raise exception 'El plazo debe estar entre 1 y 30 años.'; end if;
  if coalesce(v_c, 0) <= 0 then raise exception 'Indica el capital del certificado.'; end if;
  select minimo_certificado into v_min from public.cre_parametros where localidad_id = k.localidad_id;
  if v_c < coalesce(v_min, 0) then raise exception 'El capital mínimo de un certificado es Q %.', v_min; end if;
  if v_c > public.aho_disponible(k.id) then raise exception 'La cuenta solo tiene Q % disponibles (sin los certificados vigentes).', public.aho_disponible(k.id); end if;
  select * into p from public.aho_planes where localidad_id = k.localidad_id and activo and v_c between desde and hasta order by desde desc limit 1;
  v_t := coalesce(p_tasa, case when p_anios >= 10 then p.tasa_10 when p_anios >= 5 then p.tasa_5 else p.tasa_1 end);
  if v_t is null then raise exception 'No hay un plan de ahorro para ese capital: agrégalo o indica la tasa.'; end if;
  perform pg_advisory_xact_lock(4659, k.localidad_id::integer);
  select coalesce(max(numero), 0) + 1 into v_n from public.aho_certificados where localidad_id = k.localidad_id;
  insert into public.aho_certificados (organizacion_id, localidad_id, cuenta_id, numero, plan_id, capital, tasa, anios, fecha, vence)
  values (0, k.localidad_id, k.id, v_n, p.id, v_c, v_t, p_anios, p_fecha, (p_fecha + make_interval(years => p_anios))::date) returning id into v_id;
  insert into public.aho_intereses (organizacion_id, localidad_id, certificado_id, numero, fecha, valor)
  select 0, k.localidad_id, v_id, g, (p_fecha + make_interval(months => g))::date, round(v_c * v_t / 1200, 2) from generate_series(1, p_anios * 12) g;
  return v_id;
end;
$f$;
create or replace function public.aho_autorizar(p_certificado bigint, p_autoriza boolean, p_motivo text default null) returns void language plpgsql security definer set search_path = '' as $f$
declare z public.aho_certificados;
begin
  select * into z from public.aho_certificados where id = p_certificado for update;
  perform public.cre_exige(z.organizacion_id);
  if z.estado <> 'PROYECTADO' then raise exception 'El certificado ya está %.', lower(z.estado); end if;
  perform 1 from public.aho_cuentas where id = z.cuenta_id for update;
  if p_autoriza and z.capital > public.aho_disponible(z.cuenta_id) then raise exception 'La cuenta ya no tiene disponible ese capital.'; end if;
  update public.aho_certificados set estado = case when p_autoriza then 'VIGENTE' else 'ANULADO' end, motivo = nullif(trim(p_motivo), '') where id = z.id;
  if not p_autoriza then update public.aho_intereses set estado = 'ANULADO' where certificado_id = z.id; end if;
end;
$f$;
create or replace function public.aho_pagar_intereses(p_ids bigint[], p_fecha date, p_formas jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare z public.aho_certificados; v numeric; n integer; m integer; v_c bigint; v_rec bigint; k public.aho_cuentas;
begin
  perform 1 from public.aho_intereses where id = any (p_ids) for update;
  select count(distinct certificado_id), min(certificado_id) into n, v_c from public.aho_intereses where id = any (p_ids);
  if n is distinct from 1 then raise exception 'Elige cuotas de un solo certificado.'; end if;
  select * into z from public.aho_certificados where id = v_c for update;
  perform public.cre_exige(z.organizacion_id);
  if z.estado not in ('VIGENTE', 'FINALIZADO', 'PENALIZADO') then raise exception 'El certificado no está vigente.'; end if;
  if exists (select 1 from public.aho_intereses where id = any (p_ids) and estado <> 'PENDIENTE') then raise exception 'Alguna de las cuotas ya no está pendiente.'; end if;
  if exists (select 1 from public.aho_intereses where id = any (p_ids) and fecha > p_fecha) then raise exception 'No se pagan intereses que aún no vencen.'; end if;
  select sum(valor), count(*) into v, m from public.aho_intereses where id = any (p_ids);
  select * into k from public.aho_cuentas where id = z.cuenta_id;
  v_rec := public.cre_recibo_int(z.localidad_id, 'EGRESO', 'INTERÉS AHORRO', p_fecha, k.asociado_id, null, format('PAGO DE %s CUOTA(S) DE INTERÉS DEL CERTIFICADO NO. %s', m, z.numero), p_formas - 'compensado', v);
  update public.cre_recibos set interes_ahorro = v, cuenta_id = k.id, certificado_id = z.id where id = v_rec;
  update public.aho_intereses set estado = 'PAGADO', recibo_id = v_rec where id = any (p_ids);
  return v_rec;
end;
$f$;
-- Retiro anticipado: descuenta la penalización de la cuenta, anula los intereses que faltan y libera el capital.
create or replace function public.aho_penalizar(p_certificado bigint, p_penalizacion bigint, p_fecha date, p_motivo text) returns numeric language plpgsql security definer set search_path = '' as $f$
declare z public.aho_certificados; p public.aho_penalizaciones; k public.aho_cuentas; v numeric; v_rec bigint;
begin
  select * into z from public.aho_certificados where id = p_certificado for update;
  perform public.cre_exige(z.organizacion_id);
  if z.estado <> 'VIGENTE' then raise exception 'Solo se penaliza un certificado vigente.'; end if;
  select * into p from public.aho_penalizaciones where id = p_penalizacion and localidad_id = z.localidad_id and activo;
  if p.id is null then raise exception 'Elige la penalización.'; end if;
  if p_fecha is null then raise exception 'Indica la fecha.'; end if;
  select * into k from public.aho_cuentas where id = z.cuenta_id for update;
  v := least(z.capital, greatest(round(z.capital * p.porcentaje / 100, 2), p.valor_minimo));
  if v > 0 then
    v_rec := public.cre_recibo_int(z.localidad_id, 'INGRESO', 'PENALIZACIÓN', p_fecha, k.asociado_id, null, p.nombre || ' · CERTIFICADO NO. ' || z.numero, jsonb_build_object('compensado', v), v);
    update public.cre_recibos set penalizacion = v, cuenta_id = k.id, certificado_id = z.id where id = v_rec;
    insert into public.aho_movimientos (organizacion_id, localidad_id, cuenta_id, fecha, tipo, valor, recibo_id, observaciones) values (0, z.localidad_id, k.id, p_fecha, 'PENALIZACIÓN', -v, v_rec, nullif(trim(p_motivo), ''));
  end if;
  update public.aho_certificados set estado = 'PENALIZADO', penalizacion = v, motivo = nullif(trim(p_motivo), '') where id = z.id;
  update public.aho_intereses set estado = 'ANULADO' where certificado_id = z.id and estado = 'PENDIENTE' and fecha > p_fecha;
  return v;
end;
$f$;
-- Al vencer el plazo, el capital queda otra vez disponible en la cuenta.
create or replace function public.aho_finalizar(p_certificado bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare z public.aho_certificados;
begin
  select * into z from public.aho_certificados where id = p_certificado for update;
  perform public.cre_exige(z.organizacion_id);
  if z.estado <> 'VIGENTE' then raise exception 'El certificado no está vigente.'; end if;
  if z.vence > public.cre_hoy() then raise exception 'El certificado vence el %: antes de esa fecha se aplica una penalización.', to_char(z.vence, 'DD/MM/YYYY'); end if;
  update public.aho_certificados set estado = 'FINALIZADO' where id = z.id;
end;
$f$;

-- ---------- Anular un recibo ----------
-- Solo si el 667 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regproc('public.cre_contabilizar_int') is null then execute $ant$
create or replace function public.cre_anular_recibo(p_recibo bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare r public.cre_recibos; c public.cre_creditos; m public.aho_movimientos;
begin
  select * into r from public.cre_recibos where id = p_recibo for update;
  perform public.cre_exige(r.organizacion_id);
  if r.estado = 'ANULADO' then raise exception 'El recibo ya está anulado.'; end if;
  if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo de la anulación.'; end if;
  if r.tipo in ('COMPENSACIÓN', 'PENALIZACIÓN') then raise exception 'Este recibo lo creó un proceso y no se anula por separado.'; end if;
  if exists (select 1 from public.partidas where id = r.partida_id and estado = 'VIGENTE') then raise exception 'El recibo tiene su partida contable vigente: anúlala primero en Contabilidad.'; end if;
  if r.credito_id is not null then
    select * into c from public.cre_creditos where id = r.credito_id for update;
    if c.estado not in ('ACTIVO', 'JURÍDICO', 'FINALIZADO') then raise exception 'El crédito está % y el recibo ya no se anula.', lower(c.estado); end if;
    if c.congelado_en is not null then raise exception 'El crédito está congelado.'; end if;
    if exists (select 1 from public.cre_recibos where credito_id = c.id and id > r.id and estado = 'OPERADO' and (tipo = 'CAPITAL' or r.tipo = 'CAPITAL')) then raise exception 'Hay recibos posteriores que dependen de este: anula primero los más recientes.'; end if;
    if r.tipo = 'CAPITAL' then
      if exists (select 1 from public.cre_eventos where credito_id = c.id and automatico and id > (r.respaldo->>'evento')::bigint and evento in ('EXONERAR INTERÉS', 'FECHA', 'AMPLIAR', 'MORA', 'EXONERAR MORA')) then raise exception 'El crédito se ajustó después de este abono: ya no se puede anular.'; end if;
      update public.cre_cuotas q set interes = (x->>'interes')::numeric, capital = (x->>'capital')::numeric, otros = (x->>'otros')::numeric from jsonb_array_elements(r.respaldo->'cuotas') x where q.id = (x->>'id')::bigint;
      update public.cre_creditos set abonos_capital = abonos_capital - r.capital where id = c.id;
    else
      update public.cre_cuotas q set pag_capital = pag_capital - l.capital, pag_interes = pag_interes - l.interes, pag_otros = pag_otros - l.otros, pag_mora = pag_mora - l.mora, pag_gastos = pag_gastos - l.gastos
      from public.cre_recibo_lineas l where l.recibo_id = r.id and q.id = l.cuota_id;
    end if;
    if c.estado = 'FINALIZADO' then update public.cre_creditos set estado = 'ACTIVO' where id = c.id; end if;
    perform public.cre_evento_int(c.id, 'RECIBO ANULADO', format('Recibo %s-%s por Q %s. Motivo: %s', r.serie, r.numero, r.valor, trim(p_motivo)));
  end if;
  if r.tipo in ('APORTACIÓN', 'RETIRO') then
    select * into m from public.aho_movimientos where recibo_id = r.id for update;
    perform 1 from public.aho_cuentas where id = m.cuenta_id for update;
    if r.tipo = 'APORTACIÓN' and public.aho_disponible(m.cuenta_id) < m.valor then raise exception 'La aportación ya se usó en un retiro o certificado.'; end if;
    update public.aho_movimientos set anulado = true where id = m.id;
  elsif r.tipo = 'INTERÉS AHORRO' then
    update public.aho_intereses set estado = 'PENDIENTE', recibo_id = null where recibo_id = r.id;
  end if;
  update public.cre_recibos set estado = 'ANULADO', motivo_anulacion = trim(p_motivo), anulado_en = now() where id = r.id;
end;
$f$
$ant$; end if; end $guarda$;

-- ---------- Contabilización ----------
-- Orígenes nuevos de las partidas automáticas (se conservan los que ya existan).
do $$
declare v_def text; v_origenes text[];
begin
  select pg_get_constraintdef(oid) into v_def from pg_constraint where conrelid = 'public.partidas_generadas'::regclass and conname = 'partidas_generadas_origen_check';
  if v_def is not null then
    select array_agg(distinct x) into v_origenes from (select m[1] x from regexp_matches(v_def, '''([^'']+)''', 'g') m union select unnest(array['CRÉDITO', 'DESEMBOLSO DE CRÉDITO', 'RECIBO DE CRÉDITOS'])) y where x not like '{%';
    -- Si la lista está guardada como '{A,B}'::text[], sus valores se leen aparte.
    select array_agg(distinct x) into v_origenes from (select unnest(v_origenes) x union select unnest(m[1]::text[]) from regexp_matches(v_def, '''({[^'']+})''', 'g') m) y;
    alter table public.partidas_generadas drop constraint partidas_generadas_origen_check;
    execute format('alter table public.partidas_generadas add constraint partidas_generadas_origen_check check (origen in (%s))', (select string_agg(quote_literal(x), ', ' order by x) from unnest(v_origenes) x));
  end if;
end $$;
create or replace function public.cre_cuenta(p_loc bigint, p_concepto text) returns text language plpgsql stable security definer set search_path = '' as $f$
declare v text;
begin
  select nullif(trim(cuenta_codigo), '') into v from public.cre_cuentas where localidad_id = p_loc and concepto = p_concepto;
  if v is null then raise exception 'Falta la cuenta contable de «%» en Catálogos › Cuentas contables.', p_concepto; end if;
  return v;
end;
$f$;
create or replace function public.cre_cuenta_banco(p_cuenta bigint, p_loc bigint) returns text language plpgsql stable security definer set search_path = '' as $f$
declare v text;
begin
  select coalesce((select c.codigo from public.cuentas c where c.id = b.cuenta_id), nullif(trim(b.cuenta_codigo), '')) into v from public.cuentas_bancarias b where b.id = p_cuenta;
  return coalesce(v, public.cre_cuenta(p_loc, 'BANCO'));
end;
$f$;
-- p_origen: CRÉDITO (concesión), DESEMBOLSO (línea de la liquidación) o RECIBO.
-- Solo si el 667 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regproc('public.cre_contabilizar_int') is null then execute $ant$
create or replace function public.cre_contabilizar(p_origen text, p_id bigint) returns bigint language plpgsql security definer set search_path = '' as $f$
declare c public.cre_creditos; l public.cre_liquidacion; r public.cre_recibos; j jsonb := '[]'::jsonb; v_id bigint; v_loc bigint; x record; v_lado text; v_otro text; v_b numeric;
begin
  if p_origen = 'CRÉDITO' then
    select * into c from public.cre_creditos where id = p_id for update; perform public.cre_exige(c.organizacion_id); v_loc := c.localidad_id;
    if c.estado = 'ANULADO' then raise exception 'El crédito está anulado.'; end if;
    j := jsonb_build_array(jsonb_build_object('cuenta', public.cre_cuenta(v_loc, 'CARTERA DE CRÉDITOS'), 'debe', c.monto));
    for x in select retenido, sum(valor) v from public.cre_liquidacion where credito_id = c.id group by retenido loop
      j := j || jsonb_build_object('cuenta', public.cre_cuenta(v_loc, case when x.retenido then 'COMPENSACIONES' else 'DESEMBOLSOS POR PAGAR' end), 'haber', x.v);
    end loop;
    return public.con_generar_partida_int(v_loc, extract(year from c.fecha)::integer, extract(month from c.fecha)::integer, 'PD', 'CONCESIÓN DEL CRÉDITO ' || c.codigo, j, 'CRÉDITO', c.id, c.monto, c.fecha::timestamptz, 'PARTIDA DEL MES', null, null);
  elsif p_origen = 'DESEMBOLSO' then
    select * into l from public.cre_liquidacion where id = p_id for update; perform public.cre_exige(l.organizacion_id); v_loc := l.localidad_id;
    if l.estado <> 'PAGADO' then raise exception 'Solo se contabiliza un desembolso pagado.'; end if;
    if exists (select 1 from public.partidas where id = l.partida_id and estado = 'VIGENTE') then raise exception 'El desembolso ya tiene su partida vigente.'; end if;
    select * into c from public.cre_creditos where id = l.credito_id;
    j := jsonb_build_array(jsonb_build_object('cuenta', public.cre_cuenta(v_loc, 'DESEMBOLSOS POR PAGAR'), 'debe', l.valor),
      jsonb_build_object('cuenta', case when l.forma = 'EFECTIVO' then public.cre_cuenta(v_loc, 'CAJA') else public.cre_cuenta_banco(l.cuenta_bancaria_id, v_loc) end, 'haber', l.valor));
    v_id := public.con_generar_partida_int(v_loc, extract(year from l.fecha)::integer, extract(month from l.fecha)::integer, 'PD', l.concepto || ' · CRÉDITO ' || c.codigo, j, 'DESEMBOLSO DE CRÉDITO', l.id, l.valor, l.fecha::timestamptz, 'PARTIDA DEL MES', null, null);
    update public.cre_liquidacion set partida_id = v_id where id = l.id; return v_id;
  elsif p_origen = 'RECIBO' then
    select * into r from public.cre_recibos where id = p_id for update; perform public.cre_exige(r.organizacion_id); v_loc := r.localidad_id;
    if r.estado <> 'OPERADO' then raise exception 'El recibo está anulado.'; end if;
    if exists (select 1 from public.partidas where id = r.partida_id and estado = 'VIGENTE') then raise exception 'El recibo ya tiene su partida vigente.'; end if;
    v_lado := case when r.movimiento = 'INGRESO' then 'debe' else 'haber' end; v_otro := case when r.movimiento = 'INGRESO' then 'haber' else 'debe' end;
    v_b := r.cheque + r.deposito + r.transferencia;
    if r.efectivo > 0 then j := j || jsonb_build_object('cuenta', public.cre_cuenta(v_loc, 'CAJA'), v_lado, r.efectivo); end if;
    if v_b > 0 then j := j || jsonb_build_object('cuenta', public.cre_cuenta_banco(r.cuenta_bancaria_id, v_loc), v_lado, v_b); end if;
    if r.compensado > 0 then j := j || jsonb_build_object('cuenta', public.cre_cuenta(v_loc, case when r.tipo = 'PENALIZACIÓN' then 'AHORROS' else 'COMPENSACIONES' end), v_lado, r.compensado); end if;
    for x in select * from (values ('CARTERA DE CRÉDITOS', r.capital), ('INTERESES GANADOS', r.interes), ('OTROS COBROS', r.otros), ('MORA', r.mora), ('GASTOS ADMINISTRATIVOS', r.gastos), ('APORTACIONES', r.aportacion),
      ('AHORROS', r.ahorro), ('CUOTA DE INGRESO', r.ingreso), ('INTERESES PAGADOS', r.interes_ahorro), ('PENALIZACIONES', r.penalizacion)) as y(c, v) where y.v > 0 loop
      j := j || jsonb_build_object('cuenta', public.cre_cuenta(v_loc, x.c), v_otro, x.v);
    end loop;
    v_id := public.con_generar_partida_int(v_loc, extract(year from r.fecha)::integer, extract(month from r.fecha)::integer, 'PD', format('RECIBO %s-%s · %s', r.serie, r.numero, r.concepto), j, 'RECIBO DE CRÉDITOS', r.id, r.valor, r.fecha::timestamptz, 'PARTIDA DEL MES', null, null);
    update public.cre_recibos set partida_id = v_id where id = r.id; return v_id;
  end if;
  raise exception 'Origen no válido.';
end;
$f$
$ant$; end if; end $guarda$;

-- ---------- Catálogos base de una empresa (nombres generales, sin tasas) ----------
create or replace function public.cre_catalogos_base(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_n integer := 0; v_k integer;
begin
  perform public.cre_exige((select organizacion_id from public.localidades where id = p_loc));
  insert into public.cre_parametros (organizacion_id, localidad_id) values (0, p_loc) on conflict (localidad_id) do nothing;
  insert into public.cre_cuentas (organizacion_id, localidad_id, concepto) select 0, p_loc, x from unnest(array['CARTERA DE CRÉDITOS', 'INTERESES GANADOS', 'MORA', 'GASTOS ADMINISTRATIVOS', 'OTROS COBROS', 'APORTACIONES', 'AHORROS', 'CUOTA DE INGRESO',
    'INTERESES PAGADOS', 'PENALIZACIONES', 'CAJA', 'BANCO', 'DESEMBOLSOS POR PAGAR', 'COMPENSACIONES']) x on conflict (localidad_id, concepto) do nothing;
  insert into public.cre_listas (organizacion_id, localidad_id, lista, codigo, nombre)
  select 0, p_loc, x.l, x.o, x.n from (
    select 'DESTINO' l, o, n from unnest(array['COMPRA DE MAQUINARIA', 'CONSTRUCCIÓN', 'GASTOS MÉDICOS Y DE RECUPERACIÓN', 'GASTOS VARIOS', 'INVERSIONES', 'MENAJE DE CASA', 'ORGANIZACIÓN DE EVENTO', 'UNIFICACIÓN Y SOLVENCIA DE DEUDA', 'VACACIONES']) with ordinality t(n, o)
    union all select 'GARANTÍA', o, n from unnest(array['FIDUCIARIA', 'HIPOTECARIA', 'HIPOTECARIA CON FIDUCIARIA', 'PRENDARIA', 'DOCUMENTO PRIVADO']) with ordinality t(n, o)
    union all select 'PARENTESCO', o, n from unnest(array['ESPOSO(A)', 'HIJO(A)', 'PADRE', 'MADRE', 'HERMANO(A)', 'ABUELO(A)', 'NIETO(A)', 'TÍO(A)', 'SOBRINO(A)', 'PRIMO(A)', 'CONVIVIENTE', 'OTRO']) with ordinality t(n, o)
    union all select 'PROFESIÓN', o, n from unnest(array['COMERCIANTE', 'AMA DE CASA', 'ESTUDIANTE', 'PERITO CONTADOR', 'MAESTRO(A)', 'SECRETARIO(A)', 'PILOTO', 'ABOGADO(A) Y NOTARIO(A)', 'MÉDICO(A)', 'INGENIERO(A)', 'OTRO']) with ordinality t(n, o)
    union all select 'PUESTO', o, n from unnest(array['GERENTE', 'ASESOR DE CRÉDITOS', 'COBRADOR', 'CAJERO(A)', 'CONTADOR(A)', 'ASISTENTE ADMINISTRATIVO', 'ASESOR LEGAL']) with ordinality t(n, o)
    union all select 'SECTOR', o, n from unnest(array['GENERAL']) with ordinality t(n, o)
    union all select 'EVENTO', o, n from unnest(array['CREACIÓN DE ASOCIADO', 'SOLICITUD DE CRÉDITO', 'CREACIÓN DE CRÉDITO', 'CRÉDITO AUTORIZADO', 'DESEMBOLSO', 'SEGUIMIENTO DE COBRANZA', 'CANCELACIÓN', 'RENEGOCIACIÓN', 'SOLICITUD DE RENEGOCIACIÓN', 'GENERACIÓN DE ESCRITURA']) with ordinality t(n, o)
    union all select 'PAPELERÍA', o, n from unnest(array['DOCUMENTO DE IDENTIFICACIÓN', 'RECIBO DE SERVICIOS', 'CONSTANCIA DE INGRESOS', 'ESTADOS DE CUENTA', 'ESCRITURA', 'CONTRATO', 'FORMULARIO IVE', 'FOTOGRAFÍA', 'OTRO']) with ordinality t(n, o)) x
  on conflict (localidad_id, lista, codigo) do nothing;
  get diagnostics v_n = row_count;
  insert into public.cre_amortizaciones (organizacion_id, localidad_id, codigo, nombre, metodo) values (0, p_loc, 1, 'INTERÉS MENSUAL Y CAPITAL AL FINAL', 'INTERÉS Y CAPITAL AL FINAL'), (0, p_loc, 2, 'CUOTA NIVELADA', 'CUOTA NIVELADA'), (0, p_loc, 3, 'CAPITAL FIJO E INTERÉS SOBRE SALDO', 'CAPITAL FIJO')
  on conflict (localidad_id, codigo) do nothing; get diagnostics v_k = row_count; v_n := v_n + v_k;
  insert into public.cre_carteras (organizacion_id, localidad_id, codigo, nombre, clase) values (0, p_loc, 1, 'CARTERA GENERAL', 'VIGENTE'), (0, p_loc, 2, 'CARTERA JURÍDICA', 'JURÍDICO') on conflict (localidad_id, codigo) do nothing; get diagnostics v_k = row_count; v_n := v_n + v_k;
  insert into public.aho_tipos_cuenta (organizacion_id, localidad_id, codigo, siglas, nombre) values (0, p_loc, 1, 'AC', 'AHORRO CAPITALISTA') on conflict do nothing; get diagnostics v_k = row_count;
  return v_n + v_k;
end;
$f$;

-- ---------- Permisos de las funciones ----------
do $$
declare f record;
  v_abiertas text[] := array['cre_plan_cuotas', 'cre_pagar', 'cre_abonar_capital', 'cre_recibo_libre', 'cre_autorizar', 'cre_desembolsar', 'cre_cargar_mora', 'cre_ajustar', 'aho_movimiento', 'aho_proyectar', 'aho_autorizar',
    'aho_pagar_intereses', 'aho_penalizar', 'aho_finalizar', 'cre_anular_recibo', 'cre_contabilizar', 'cre_catalogos_base'];
  v_internas text[] := array['cre_exige', 'cre_hoy', 'cre_recibo_int', 'cre_evento_int', 'cre_revisar_fin', 'cre_pagar_int', 'cre_operable', 'cre_replanear', 'cre_desde', 'cre_retener', 'cre_mora_int', 'aho_disponible', 'cre_cuenta', 'cre_cuenta_banco'];
begin
  for f in select p.oid::regprocedure::text as firma, p.proname::text as nombre from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname::text = any (v_abiertas || v_internas) loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.firma);
    if f.nombre = any (v_abiertas) then execute format('grant execute on function %s to authenticated', f.firma); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
select 'Créditos Cooperativa: procesos de créditos, cuotas, recibos, mora, ahorros y contabilización instalados.' as resultado;
