-- =====================================================================
-- 755 · Boletas del banco: notas de crédito y de débito, y registro «pendiente de aplicar»
--   · Las notas que emite el banco se registran por lo que son: la de crédito es dinero recibido (de un cliente o de otra
--     cuenta propia) y entra al banco; la de débito puede ser una compra de dólares, un traspaso, un impuesto o un pago.
--   · Una boleta con datos por identificar se registra igual: queda pendiente de aplicar, sin nota ni partida, y se completa después.
--   · banco_boleta_pistas propone la cuenta o el proveedor con lo que la empresa ya registró.
--   Se puede ejecutar más de una vez. No contabiliza ni cambia boletas existentes. Requiere del 694 al 701.
-- =====================================================================
begin;

-- Lo que se registró de forma provisional y falta confirmar.
create or replace function public.banco_boleta_provisional(p_datos jsonb) returns text language sql immutable set search_path to '' as $function$
  select 'Confirma lo que se registró de forma provisional: ' || string_agg(case x when 'cuenta' then 'la cuenta bancaria' when 'fecha' then 'la fecha' when 'lote' then 'el número de lote' when 'monto' then 'el valor' else x end, ', ' order by o) || '.'
  from jsonb_array_elements_text(case when jsonb_typeof(p_datos -> 'pendiente') = 'array' then p_datos -> 'pendiente' else '[]'::jsonb end) with ordinality j(x, o) having count(*) > 0;
$function$;

-- Lo que la empresa ya registró en casos iguales. p: naturaleza, clase, valor, fecha, numero y nombre.
create or replace function public.banco_boleta_pistas(p_loc bigint, p_cuenta_bancaria bigint, p jsonb) returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare cb public.cuentas_bancarias; v_cat bigint; v_clase text := coalesce(p ->> 'clase', 'OTRO'); v_cred boolean := coalesce(p ->> 'naturaleza', '') = 'CREDITO'; v_valor numeric := round((p ->> 'valor')::numeric, 2); v_fecha date := coalesce(nullif(p ->> 'fecha', '')::date, current_date);
  v_num text := nullif(regexp_replace(coalesce(p ->> 'numero', ''), '\D', '', 'g'), ''); v_nom text := regexp_replace(translate(upper(coalesce(p ->> 'nombre', '')), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'), '[^A-Z0-9]', '', 'g'); v_re text; v_sal jsonb := '{}'::jsonb; x record; v_gtq boolean;
begin
  if not public.usuario_activo() or not coalesce(public.hos_org_mia((select organizacion_id from public.localidades where id = p_loc)), false) then raise exception 'Sin acceso a la empresa.'; end if;
  select * into cb from public.cuentas_bancarias where id = p_cuenta_bancaria and localidad_id = p_loc; if cb.id is null then return v_sal; end if;
  select catalogo_id into v_cat from public.cuentas where id = cb.cuenta_id; v_gtq := (select iso = 'GTQ' from public.monedas where id = cb.moneda_id);
  if v_clase in ('TRASPASO', 'CLIENTE', 'INTERESES') and v_cat is not null then
    v_re := case v_clase when 'TRASPASO' then '(compra|venta).*d[oó]lar|traspaso|transferencia (de|entre) (fondos|cuentas)' when 'INTERESES' then 'inter[eé]s' end;
    select l.cuenta_id, count(*) n into x from public.movimientos_bancarios m join public.movimiento_lineas l on l.movimiento_id = m.id and l.cuenta_id <> cb.cuenta_id join public.cuentas c on c.id = l.cuenta_id and c.catalogo_id = v_cat and c.vigente
      where m.localidad_id = p_loc and m.estado = 'ACTIVO' and m.fecha > v_fecha - 730 and (v_clase = 'TRASPASO' or m.tipo in ('NOTA_CREDITO', 'DEPOSITO')) and (case when v_clase = 'CLIENTE' then c.nombre ~* '^clientes' else m.descripcion ~* v_re end)
      group by 1 order by 2 desc, 1 limit 1;
    if x.cuenta_id is null then
      select c.id cuenta_id, 0 n into x from public.cuentas c where c.catalogo_id = v_cat and c.vigente and c.nombre ~* case v_clase when 'TRASPASO' then 'transferencias?\s+en\s+tr[aá]nsito' when 'CLIENTE' then '^clientes\s+locales' else 'intereses\s+(ganados|bancarios)' end
        and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = c.id) order by c.codigo limit 1; end if;
    if x.cuenta_id is not null and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = x.cuenta_id) then
      v_sal := v_sal || jsonb_build_object('cuenta_id', x.cuenta_id, 'via', case when x.n > 0 then format('Como %s notas anteriores iguales', x.n) else 'Por el nombre de la cuenta' end); end if;
  end if;
  if v_clase = 'CLIENTE' then
    if v_num is not null then
      select f.nombre, f.serie, f.numero_dte into x from public.facturas_venta f where f.localidad_id = p_loc and f.numero_dte::text = v_num order by f.id desc limit 1;
      if found then v_sal := v_sal || jsonb_build_object('cliente', x.nombre, 'factura', concat_ws('-', x.serie, x.numero_dte)); end if;
    end if;
    if not v_sal ? 'cliente' and length(v_nom) >= 6 then
      select min(q.nombre) nombre into x from (select distinct f.nombre from public.facturas_venta f where f.localidad_id = p_loc and starts_with(regexp_replace(translate(upper(coalesce(f.nombre, '')), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'), '[^A-Z0-9]', '', 'g'), v_nom)) q having count(*) = 1;
      if x.nombre is not null then v_sal := v_sal || jsonb_build_object('cliente', x.nombre); end if;
    end if;
  elsif v_clase in ('PAGO', 'OTRO') and not v_cred and v_valor > 0 then
    -- Facturas por pagar del mismo valor y proveedores a los que se les pagó lo mismo.
    v_sal := v_sal || jsonb_build_object('compras', (select coalesce(jsonb_agg(z), '[]'::jsonb) from (select s.id, s.documento, s.proveedor_nombre, s.fecha_documento from public.compras_saldo s
        where s.localidad_id = p_loc and s.estado = 'ACTIVA' and s.pendiente = v_valor and (s.moneda_id = cb.moneda_id) and s.fecha_documento between v_fecha - 365 and v_fecha + 15 order by s.fecha_documento desc, s.id desc limit 6) z),
      'antes', (select coalesce(jsonb_agg(z), '[]'::jsonb) from (select m.tercero_nombre nombre, max(m.fecha) fecha, count(*) veces from public.movimientos_bancarios m where m.localidad_id = p_loc and m.estado = 'ACTIVO' and m.tipo in ('NOTA_DEBITO', 'CHEQUE') and m.valor_cuenta = v_valor
        and m.fecha between v_fecha - 365 and v_fecha and nullif(trim(m.tercero_nombre), '') is not null group by 1 order by 2 desc limit 4) z));
  end if;
  return v_sal;
end $function$;

-- Notas de crédito y depósitos del mismo valor que ya están en bancos.
CREATE OR REPLACE FUNCTION public.banco_boleta_creditos(p_loc bigint, p_cuentas bigint[], p_valor numeric, p_fecha date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.usuario_activo() or not coalesce(public.hos_org_mia((select organizacion_id from public.localidades where id = p_loc)), false) then raise exception 'Sin acceso a la empresa.'; end if;
  return (select coalesce(jsonb_agg(z order by z.dif, z.id), '[]'::jsonb) from (
    select m.id, m.folio, m.fecha, m.numero_documento, m.cuenta_bancaria_id, m.tercero_nombre, m.descripcion, m.conciliado, m.tipo_cambio, abs(m.fecha - p_fecha) dif from public.movimientos_bancarios m
    where m.localidad_id = p_loc and m.cuenta_bancaria_id = any (p_cuentas) and m.tipo in ('NOTA_CREDITO', 'DEPOSITO') and m.estado = 'ACTIVO' and m.valor_cuenta = p_valor and abs(m.fecha - p_fecha) <= 5
      and not exists (select 1 from public.banco_boletas o where o.movimiento_id = m.id and o.estado = 'REGISTRADA') order by abs(m.fecha - p_fecha), m.id limit 5) z);
end $function$;

-- Contabilización, faltantes, guardado y enlace (sustituyen a los del 694 al 697).
CREATE OR REPLACE FUNCTION public.banco_boleta_contabilizar(p_boleta bigint, p_forzar boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.banco_boletas; cb public.cuentas_bancarias; v_falta text; v_a jsonb; v_id bigint; v_folio integer; v_part text; v_pid bigint; v_tc numeric := 1; v_np integer; v_prov public.proveedores; v_linea bigint; v_docs text; v_ya boolean := false; x record; v_gtq boolean; v_q bigint; v_ap numeric; v_sim jsonb; v_con text; v_cred boolean; v_clase text; v_tipos text[]; v_nom text;
begin
  select * into b from public.banco_boletas where id = p_boleta for update;
  if b.id is null then raise exception 'La boleta no existe.'; end if;
  perform public.banco_boleta_permiso(b.localidad_id);
  if b.estado = 'ANULADA' then raise exception 'La boleta del lote % está anulada.', b.lote; end if;
  if b.movimiento_id is not null and exists (select 1 from public.movimientos_bancarios where id = b.movimiento_id and estado = 'ACTIVO') then raise exception 'La boleta del lote % ya está contabilizada.', b.lote; end if;
  if b.valor <= 0 then raise exception 'La boleta no tiene pagos operados por el banco.'; end if;
  select * into cb from public.cuentas_bancarias where id = b.cuenta_bancaria_id;
  -- Datos provisionales (script 755): primero se confirman.
  v_falta := public.banco_boleta_provisional(b.datos); if v_falta is not null then raise exception '%', v_falta; end if;
  -- Una nota de crédito es dinero recibido: entra al banco contra la cuenta de su línea.
  v_cred := coalesce(b.datos ->> 'naturaleza', '') = 'CREDITO'; v_clase := b.datos ->> 'clase'; v_nom := case when v_cred then 'crédito' else 'débito' end;
  v_tipos := case when v_cred then array['NOTA_CREDITO', 'DEPOSITO'] else array['NOTA_DEBITO'] end;

  -- Si la nota de débito ya está en bancos (la que se eligió o la del mismo número), se enlaza: no se duplica el pago.
  select m.id, m.folio into v_id, v_folio from public.movimientos_bancarios m where m.id = b.nota_enlazar_id and m.cuenta_bancaria_id = cb.id and m.tipo = any (v_tipos) and m.estado = 'ACTIVO' and m.valor_cuenta = b.valor
    and not exists (select 1 from public.banco_boletas o where o.movimiento_id = m.id and o.id <> b.id);
  if v_id is null then select m.id, m.folio into v_id, v_folio from public.movimientos_bancarios m
    where m.cuenta_bancaria_id = cb.id and m.tipo = any (v_tipos) and m.estado = 'ACTIVO' and m.valor_cuenta = b.valor and abs(m.fecha - b.fecha) <= 7
      and public.banco_doc_norm(m.numero_documento) in (public.banco_doc_norm(b.lote), public.banco_doc_norm(b.banco_documento))
      and not exists (select 1 from public.banco_boletas o where o.movimiento_id = m.id and o.id <> b.id) order by abs(m.fecha - b.fecha), m.id limit 1; end if;
  if v_id is null and not b.nota_nueva then
    v_sim := case when v_cred then public.banco_boleta_creditos(b.localidad_id, array[cb.id], b.valor, b.fecha) else public.banco_boleta_notas(b.localidad_id, array[cb.id], b.valor, b.fecha) end -> 0;
    if v_sim is not null then raise exception 'Ya hay una nota de % del mismo valor: folio % del % (doc. %). Indica si es este mismo pago.', v_nom, v_sim ->> 'folio', to_char((v_sim ->> 'fecha')::date, 'DD/MM/YYYY'), coalesce(v_sim ->> 'numero_documento', '—'); end if;
  end if;
  if v_id is not null then
    v_ya := true;
  else
    v_falta := public.banco_boleta_falta(b.id, p_forzar);
    if v_falta is not null then raise exception '%', v_falta; end if;
    if v_cred and exists (select 1 from public.banco_boleta_facturas f join public.banco_boleta_lineas l on l.id = f.linea_id where l.boleta_id = b.id and l.operada) then raise exception 'Es una nota de crédito (dinero recibido): no paga facturas de proveedores. Elige la cuenta contable de donde vino.'; end if;
    select id into v_q from public.monedas where iso = 'GTQ' limit 1; v_gtq := cb.moneda_id = v_q;
    if not v_gtq then
      v_tc := coalesce(b.tipo_cambio, (public.banco_boleta_cambio(b.localidad_id, cb.moneda_id, b.fecha) ->> 'cambio')::numeric);
      if v_tc is null then raise exception 'No hay tipo de cambio para la fecha de la boleta: escríbelo en la boleta.'; end if;
    end if;
    -- Lo que liquida cada factura en su moneda, cuando la cuenta es de otra.
    update public.banco_boleta_facturas f set aplicado = case when not v_gtq and s.moneda_id = v_q then public.banco_boleta_aplica(s.pendiente, f.abono, v_tc) end
    from public.banco_boleta_lineas l, public.compras_saldo s where l.id = f.linea_id and l.boleta_id = b.id and s.id = f.compra_id;
    v_a := public.banco_boleta_asiento(b.localidad_id, cb.id, public.banco_boleta_detalle(b.id), v_tc);
    if v_a ->> 'error' is not null then raise exception '%', v_a ->> 'error'; end if;
    perform 1 from public.compras where id in (select f.compra_id from public.banco_boleta_facturas f join public.banco_boleta_lineas l on l.id = f.linea_id where l.boleta_id = b.id and l.operada) for update;
    for x in select s.numero, s.estado, s.pendiente, s.moneda_id, s.tipo_cambio, sum(f.abono) abono, sum(f.aplicado) aplicado from public.banco_boleta_facturas f join public.banco_boleta_lineas l on l.id = f.linea_id join public.compras_saldo s on s.id = f.compra_id
             where l.boleta_id = b.id and l.operada group by 1, 2, 3, 4, 5 loop
      if x.estado <> 'ACTIVA' then raise exception 'La compra % está anulada.', x.numero; end if;
      v_ap := case when x.moneda_id = cb.moneda_id then x.abono when v_gtq then round(x.abono / coalesce(nullif(x.tipo_cambio, 0), 1), 2) else x.aplicado end;
      if v_ap is null then raise exception 'La compra % es en otra moneda que la cuenta bancaria.', x.numero; end if;
      if v_ap > x.pendiente + 0.01 then
        raise exception 'El abono a la compra % (%) pasa de su pendiente (%).', x.numero, to_char(v_ap, 'FM999,999,990.00'), to_char(x.pendiente, 'FM999,999,990.00');
      end if;
    end loop;
    select count(distinct l.proveedor_id), string_agg(distinct f.numero, ', ') into v_np, v_docs from public.banco_boleta_lineas l left join public.banco_boleta_facturas f on f.linea_id = l.id where l.boleta_id = b.id and l.operada;
    if v_np = 1 then select p.* into v_prov from public.proveedores p where p.id = (select max(l.proveedor_id) from public.banco_boleta_lineas l where l.boleta_id = b.id and l.operada); end if;
    select case when v_clase = 'TRASPASO' then 'TRASPASO DE FONDOS' when v_clase = 'CLIENTE' then 'PAGO DE CLIENTE' when v_clase = 'INTERESES' then 'INTERESES GANADOS' when v_cred then 'NOTA DE CRÉDITO' when b.datos ->> 'formato' = 'IGSS' then 'PAGO PLANILLA IGSS' when bool_and(l.tipo = 'IMPUESTO') then 'PAGO DE IMPUESTOS' when v_np > 0 then 'PAGO A PROVEEDORES' else 'PAGO' end, string_agg(coalesce(l.descripcion, l.nombre), ', ' order by l.linea) filter (where l.cuenta_id is not null and l.tipo <> 'COMISION')
      into v_con, v_part from public.banco_boleta_lineas l where l.boleta_id = b.id and l.operada and l.tipo <> 'COMISION';
    v_docs := concat_ws(' · ', 'FAC ' || v_docs, v_part); v_part := null;
    if v_np = 0 then v_prov.nombre_comercial := (select max(l.nombre) from public.banco_boleta_lineas l where l.boleta_id = b.id and l.operada and l.tipo <> 'COMISION'); end if;
    perform set_config('fin.banco', 'si', true);
    insert into public.movimientos_bancarios (organizacion_id, localidad_id, cuenta_bancaria_id, tipo, numero_documento, fecha, moneda_id, tipo_cambio, valor, descripcion, tipo_tercero, tercero_codigo, tercero_nombre, tipo_operacion, deposito_por)
    values (b.organizacion_id, b.localidad_id, cb.id, case when v_cred then 'NOTA_CREDITO' else 'NOTA_DEBITO' end, b.lote, b.fecha, cb.moneda_id, v_tc, b.valor, left(v_con || ' LOTE ' || b.lote || coalesce(' · ' || nullif(v_docs, ''), ''), 300), case when v_np > 0 then 'PROVEEDOR SERVICIOS' when v_clase = 'CLIENTE' then 'CLIENTE' else 'OTRO' end,
            v_prov.codigo::text, coalesce(v_prov.nombre_comercial, case when not v_cred and coalesce(v_clase, '') <> 'TRASPASO' then 'VARIOS PROVEEDORES' end), case when v_np > 0 then 'PAGO A PROVEEDORES' end, coalesce(v_prov.nombre_comercial, case when not v_cred and coalesce(v_clase, '') <> 'TRASPASO' then 'VARIOS PROVEEDORES' end))
    returning id, folio into v_id, v_folio;
    perform set_config('fin.boleta', 'si', true);
    insert into public.movimiento_documentos (movimiento_id, tipo, serie, numero, tercero, nombre, valor, valor_ml, abono, abono_ml, fecha, estado, compra_id, abono_compra)
    select v_id, case when s.id is null then 'OTRO' else 'FACTURA' end, s.serie, coalesce(s.documento, f.numero, 'SIN FACTURA'), p.codigo::text, coalesce(p.nombre_comercial, p.nombre_fiscal),
           n.v, round(n.v * v_tc, 2), f.abono, round(f.abono * v_tc, 2), coalesce(s.fecha_documento, b.fecha), 'APLICADO', s.id, f.aplicado
    from public.banco_boleta_facturas f join public.banco_boleta_lineas l on l.id = f.linea_id join public.proveedores p on p.id = l.proveedor_id
      left join public.compras_saldo s on s.id = f.compra_id
      cross join lateral (select case when s.id is null then f.abono when s.moneda_id = cb.moneda_id then s.neto when v_gtq then round(s.neto * s.tipo_cambio, 2) else round(s.neto / v_tc, 2) end v) n
    where l.boleta_id = b.id and l.operada order by l.linea, f.id;
    perform set_config('fin.boleta', '', true);
    insert into public.movimiento_lineas (movimiento_id, linea, cuenta_id, debe, haber)
    select v_id, o, (z ->> 'cuenta_id')::bigint, (z ->> case when v_cred then 'haber' else 'debe' end)::numeric, (z ->> case when v_cred then 'debe' else 'haber' end)::numeric from jsonb_array_elements(v_a -> 'lineas') with ordinality j(z, o);
    v_part := public.procesar_movimiento_bancario(v_id, 'PARTIDA') ->> 'partida';
    -- La partida dice de qué proveedor y facturas es cada línea.
    select partida_id into v_pid from public.movimientos_bancarios where id = v_id;
    update public.partida_lineas pl set concepto = left('LOTE ' || b.lote || ' · ' || case when z ->> 'concepto' = 'PAGO' then coalesce(v_con, 'PAGO') else z ->> 'concepto' end, 200) from jsonb_array_elements(v_a -> 'lineas') with ordinality j(z, o) where pl.partida_id = v_pid and pl.linea = o;
    perform set_config('fin.banco', '', true);
  end if;
  update public.banco_boletas set movimiento_id = v_id, nota_propia = not v_ya, tipo_cambio = case when v_ya then tipo_cambio when v_tc <> 1 then v_tc end where id = b.id;
  v_linea := public.banco_boleta_buscar_linea(b.id);
  if v_linea is not null and not exists (select 1 from public.banco_ec_lineas where movimiento_id = v_id) then
    update public.banco_ec_lineas set boleta_id = b.id, movimiento_id = v_id, estado = 'ENLAZADA', automatica = true, tercero_tipo = case when not v_cred and coalesce(v_clase, '') <> 'TRASPASO' then 'PROVEEDOR' end, liquidacion = null where id = v_linea;
  else v_linea := null; end if;
  return jsonb_build_object('movimiento_id', v_id, 'folio', v_folio, 'tipo', case when v_cred then 'NOTA_CREDITO' else 'NOTA_DEBITO' end, 'partida', coalesce(v_part, (select p.mes || '-' || p.numero from public.partidas p join public.movimientos_bancarios m on m.partida_id = p.id where m.id = v_id)), 'existente', v_ya, 'cuadrada', v_linea is not null);
end $function$;

CREATE OR REPLACE FUNCTION public.banco_boleta_falta(p_boleta bigint, p_minimo boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v text;
begin
  select public.banco_boleta_provisional(b.datos) into v from public.banco_boletas b where b.id = p_boleta; if v is not null then return v; end if;
  select string_agg(coalesce(l.nombre, l.descripcion, 'línea ' || l.linea), ', ' order by l.linea) into v from public.banco_boleta_lineas l where l.boleta_id = p_boleta and l.operada and l.proveedor_id is null
    and (l.cuenta_id is null or exists (select 1 from public.banco_boleta_facturas f where f.linea_id = l.id));
  if v is not null then return case when (select b.datos ->> 'naturaleza' = 'CREDITO' or b.datos ->> 'clase' = 'TRASPASO' from public.banco_boletas b where b.id = p_boleta) then 'Falta elegir la cuenta contable de: ' else 'Falta elegir el proveedor o la cuenta contable de: ' end || v || '.'; end if;
  select string_agg(coalesce(l.nombre, l.descripcion, 'línea ' || l.linea), ', ' order by l.linea) into v from public.banco_boleta_lineas l left join lateral (select coalesce(sum(f.abono), 0) v from public.banco_boleta_facturas f where f.linea_id = l.id) s on true
    where l.boleta_id = p_boleta and l.operada and (s.v > l.monto or (s.v < l.monto and l.cuenta_id is null));
  if v is not null then return 'Las facturas no suman lo pagado a: ' || v || '.'; end if;
  if p_minimo or coalesce((select r.sin_registrar from public.banco_boletas b join public.banco_boleta_reglas r on r.localidad_id = b.localidad_id where b.id = p_boleta), true) then return null; end if;
  select string_agg(distinct coalesce(l.nombre, '') || coalesce(' (' || f.numero || ')', ''), ', ') into v from public.banco_boleta_lineas l join public.banco_boleta_facturas f on f.linea_id = l.id
    where l.boleta_id = p_boleta and l.operada and f.compra_id is null;
  if v is not null then return 'Hay facturas sin registrar en compras: ' || v || '.'; end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.banco_boleta_guardar(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.banco_boletas; v_loc bigint; v_org bigint; v_id bigint := nullif(p ->> 'id', '')::bigint; v_cb public.cuentas_bancarias; v_tot numeric := round((p ->> 'monto_total')::numeric, 2); v_sum numeric; v_ok numeric;
  l jsonb; v_lid bigint; v_ln integer := 0; v_num integer; v_lin bigint; r public.banco_boleta_reglas; v_falta text; v_c jsonb; v_aviso text; v_nuevo boolean := v_id is null; v_tc numeric := nullif(p ->> 'tipo_cambio', '')::numeric;
begin
  if v_nuevo then v_loc := (p ->> 'localidad_id')::bigint;
  else
    select * into b from public.banco_boletas where id = v_id for update;
    if b.id is null then raise exception 'La boleta no existe.'; end if;
    v_loc := b.localidad_id;
    if b.estado = 'ANULADA' then raise exception 'La boleta está anulada.'; end if;
    if exists (select 1 from public.movimientos_bancarios where id = b.movimiento_id and estado = 'ACTIVO') then raise exception 'La boleta ya está contabilizada: reversa la contabilización para modificarla.'; end if;
  end if;
  perform public.banco_boleta_permiso(v_loc);
  select organizacion_id into v_org from public.localidades where id = v_loc;
  select * into v_cb from public.cuentas_bancarias where id = (p ->> 'cuenta_bancaria_id')::bigint and localidad_id = v_loc;
  if v_cb.id is null then raise exception 'Elige la cuenta bancaria de la empresa que se debitó.'; end if;
  if (select iso from public.monedas where id = v_cb.moneda_id) = 'GTQ' then v_tc := null; elsif v_tc is not null and v_tc <= 0 then raise exception 'El tipo de cambio debe ser mayor que cero.'; end if;
  if nullif(trim(p ->> 'lote'), '') is null then raise exception 'Escribe el número de lote de la boleta.'; end if;
  if nullif(p ->> 'fecha', '') is null then raise exception 'Escribe la fecha de aplicación de la boleta.'; end if;
  if jsonb_typeof(p -> 'lineas') is distinct from 'array' or jsonb_array_length(p -> 'lineas') = 0 then raise exception 'La boleta no tiene pagos en su detalle.'; end if;
  select sum(round((x ->> 'monto')::numeric, 2)), coalesce(sum(round((x ->> 'monto')::numeric, 2)) filter (where coalesce((x ->> 'operada')::boolean, true)), 0) into v_sum, v_ok from jsonb_array_elements(p -> 'lineas') x;
  -- El total del banco puede incluir o no los pagos rechazados.
  if v_sum is distinct from v_tot and v_ok is distinct from v_tot then raise exception 'El detalle suma % y el total de la boleta es %: deben ser iguales.', to_char(v_sum, 'FM999,999,990.00'), to_char(v_tot, 'FM999,999,990.00'); end if;
  if exists (select 1 from public.banco_boletas o where o.cuenta_bancaria_id = v_cb.id and upper(o.lote) = upper(trim(p ->> 'lote')) and o.estado = 'REGISTRADA' and o.id is distinct from v_id) then
    raise exception 'El lote % de esa cuenta ya está registrado.', trim(p ->> 'lote'); end if;
  -- La misma factura del mismo proveedor en otra boleta: solo si se confirma que es otro abono.
  if not coalesce((p ->> 'confirmar_repetidas')::boolean, false) then
    select string_agg(distinct (x ->> 'numero') || ' (boleta ' || (x ->> 'boleta') || ', lote ' || (x ->> 'lote') || ')', ', ') into v_aviso from jsonb_array_elements(public.banco_boleta_ingresada(jsonb_build_object('localidad_id', v_loc, 'id', v_id,
      'facturas', (select jsonb_agg(jsonb_build_object('numero', f ->> 'numero', 'proveedor_id', y ->> 'proveedor_id')) from jsonb_array_elements(p -> 'lineas') y cross join lateral jsonb_array_elements(coalesce(y -> 'facturas', '[]'::jsonb)) f where coalesce((y ->> 'operada')::boolean, true)))) -> 'facturas') x;
    if v_aviso is not null then raise exception 'Facturas que ya se pagaron en otra boleta: %.', v_aviso; end if;
  end if;
  if v_nuevo then
    if exists (select 1 from public.banco_boletas o where o.localidad_id = v_loc and o.estado = 'REGISTRADA' and o.huella = nullif(p ->> 'huella', '') and upper(o.lote) = upper(trim(p ->> 'lote'))) then raise exception 'El documento del lote % ya fue ingresado.', trim(p ->> 'lote'); end if;
    if nullif(p ->> 'ruta', '') is not null and (p ->> 'ruta') not like format('%s/%s/%%', v_org, v_loc) then raise exception 'El archivo no corresponde a la empresa.'; end if;
    perform pg_advisory_xact_lock(694, v_loc::integer);
    select coalesce(max(numero), 0) + 1 into v_num from public.banco_boletas where localidad_id = v_loc;
    insert into public.banco_boletas (organizacion_id, localidad_id, numero, cuenta_bancaria_id, lote, empresa, convenio, tipo_convenio, usuario_creador, cuenta_debitar, fecha, fecha_creacion, fecha_aplicacion, operaciones, monto_total, valor, observaciones, ruta, archivo, tipo, tamano, usuario, tipo_cambio, banco_documento, nota_enlazar_id, nota_nueva, huella, datos)
    values (v_org, v_loc, v_num, v_cb.id, trim(p ->> 'lote'), nullif(trim(p ->> 'empresa'), ''), nullif(trim(p ->> 'convenio'), ''), nullif(trim(p ->> 'tipo_convenio'), ''), nullif(trim(p ->> 'usuario_creador'), ''), nullif(trim(p ->> 'cuenta_debitar'), ''),
      (p ->> 'fecha')::date, nullif(p ->> 'fecha_creacion', '')::timestamp, nullif(p ->> 'fecha_aplicacion', '')::timestamp, nullif(p ->> 'operaciones', '')::integer, v_tot, v_ok, nullif(trim(p ->> 'observaciones'), ''),
      nullif(p ->> 'ruta', ''), nullif(p ->> 'archivo', ''), nullif(p ->> 'tipo', ''), nullif(p ->> 'tamano', '')::bigint, coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA'), v_tc, nullif(trim(p ->> 'banco_documento'), ''), nullif(p ->> 'nota_enlazar_id', '')::bigint, coalesce((p ->> 'nota_nueva')::boolean, false), nullif(p ->> 'huella', ''), case when jsonb_typeof(p -> 'datos') = 'object' then p -> 'datos' end)
    returning id into v_id;
  else
    update public.banco_boletas set convenio = coalesce(nullif(trim(p ->> 'convenio'), ''), convenio), tipo_convenio = coalesce(nullif(trim(p ->> 'tipo_convenio'), ''), tipo_convenio), empresa = coalesce(nullif(trim(p ->> 'empresa'), ''), empresa), cuenta_debitar = coalesce(nullif(trim(p ->> 'cuenta_debitar'), ''), cuenta_debitar),
      cuenta_bancaria_id = v_cb.id, lote = trim(p ->> 'lote'), fecha = (p ->> 'fecha')::date, monto_total = v_tot, valor = v_ok, observaciones = nullif(trim(p ->> 'observaciones'), ''), tipo_cambio = v_tc,
      nota_enlazar_id = nullif(p ->> 'nota_enlazar_id', '')::bigint, nota_nueva = coalesce((p ->> 'nota_nueva')::boolean, false),
      datos = case when jsonb_typeof(p -> 'datos') = 'object' then p -> 'datos' else datos end where id = v_id;
    update public.banco_ec_lineas set boleta_id = null where boleta_id = v_id and estado = 'PENDIENTE';
    delete from public.banco_boleta_lineas where boleta_id = v_id;
  end if;
  for l in select x from jsonb_array_elements(p -> 'lineas') x loop
    v_ln := v_ln + 1;
    if nullif(l ->> 'proveedor_id', '') is not null and not exists (select 1 from public.proveedores where id = (l ->> 'proveedor_id')::bigint and localidad_id = v_loc) then raise exception 'El proveedor de la línea % no es de la empresa.', v_ln; end if;
    if nullif(l ->> 'cuenta_id', '') is not null and (not exists (select 1 from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id where c.id = (l ->> 'cuenta_id')::bigint and k.localidad_id = v_loc)
       or exists (select 1 from public.cuentas h where h.cuenta_mayor_id = (l ->> 'cuenta_id')::bigint)) then raise exception 'La cuenta contable de la línea % no es una cuenta de movimiento de la empresa.', v_ln; end if;
    insert into public.banco_boleta_lineas (boleta_id, linea, cuenta, identificador, nombre, descripcion, estatus, monto, operada, num_facturas, proveedor_id, tipo, cuenta_id)
    values (v_id, v_ln, nullif(trim(l ->> 'cuenta'), ''), nullif(trim(l ->> 'identificador'), ''), nullif(trim(l ->> 'nombre'), ''), nullif(trim(l ->> 'descripcion'), ''), nullif(trim(l ->> 'estatus'), ''), round((l ->> 'monto')::numeric, 2),
      coalesce((l ->> 'operada')::boolean, true), nullif(l ->> 'num_facturas', '')::integer, nullif(l ->> 'proveedor_id', '')::bigint, coalesce(nullif(l ->> 'tipo', ''), 'PAGO'), nullif(l ->> 'cuenta_id', '')::bigint) returning id into v_lid;
    if exists (select 1 from jsonb_array_elements(coalesce(l -> 'facturas', '[]'::jsonb)) f where nullif(f ->> 'compra_id', '') is not null
               and not exists (select 1 from public.compras c where c.id = (f ->> 'compra_id')::bigint and c.localidad_id = v_loc)) then raise exception 'Una factura de la línea % no es de la empresa.', v_ln; end if;
    insert into public.banco_boleta_facturas (linea_id, numero, compra_id, abono)
    select v_lid, nullif(trim(f ->> 'numero'), ''), nullif(f ->> 'compra_id', '')::bigint, round((f ->> 'abono')::numeric, 2) from jsonb_array_elements(coalesce(l -> 'facturas', '[]'::jsonb)) f where coalesce((f ->> 'abono')::numeric, 0) > 0;
    if nullif(trim(l ->> 'cuenta'), '') is not null and coalesce(nullif(l ->> 'proveedor_id', ''), nullif(l ->> 'cuenta_id', '')) is not null and coalesce(l ->> 'tipo', 'PAGO') <> 'COMISION' then
      insert into public.banco_boleta_cuentas (localidad_id, cuenta, proveedor_id, nombre, cuenta_id) values (v_loc, trim(l ->> 'cuenta'), nullif(l ->> 'proveedor_id', '')::bigint, nullif(trim(l ->> 'nombre'), ''), nullif(l ->> 'cuenta_id', '')::bigint)
      on conflict (localidad_id, cuenta) do update set proveedor_id = excluded.proveedor_id, nombre = excluded.nombre, cuenta_id = coalesce(excluded.cuenta_id, public.banco_boleta_cuentas.cuenta_id), modificado_en = now();
    end if;
  end loop;
  if exists (select f.compra_id from public.banco_boleta_facturas f join public.banco_boleta_lineas x on x.id = f.linea_id where x.boleta_id = v_id and f.compra_id is not null group by 1 having count(*) > 1) then raise exception 'Una factura está repetida en la boleta.'; end if;

  -- Si el débito ya está en un estado de cuenta cargado, queda señalado con su boleta.
  v_lin := public.banco_boleta_buscar_linea(v_id);
  if v_lin is not null then update public.banco_ec_lineas set boleta_id = v_id, tercero_tipo = case when coalesce(p -> 'datos' ->> 'naturaleza', '') = 'CREDITO' or coalesce(p -> 'datos' ->> 'clase', '') = 'TRASPASO' then tercero_tipo else 'PROVEEDOR' end where id = v_lin; end if;
  r := public.banco_boleta_regla(v_loc, (select catalogo_id from public.cuentas where id = v_cb.cuenta_id));
  v_falta := public.banco_boleta_falta(v_id);
  if r.momento = 'REGISTRAR' or (r.momento = 'CUADRAR' and v_lin is not null) then
    if v_falta is not null then v_aviso := v_falta;
    else
      begin v_c := public.banco_boleta_contabilizar(v_id); exception when others then v_aviso := sqlerrm; end;
    end if;
  end if;
  return jsonb_build_object('id', v_id, 'numero', (select numero from public.banco_boletas where id = v_id), 'contable', v_c, 'aviso', v_aviso, 'linea', v_lin, 'momento', r.momento);
end $function$;

CREATE OR REPLACE FUNCTION public.banco_boleta_nota(p_boleta bigint, p_mov bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.banco_boletas;
begin
  select * into b from public.banco_boletas where id = p_boleta for update;
  if b.id is null then raise exception 'La boleta no existe.'; end if;
  perform public.banco_boleta_permiso(b.localidad_id);
  if b.movimiento_id is not null then raise exception 'La boleta del lote % ya está contabilizada.', b.lote; end if;
  if p_mov is not null and not exists (select 1 from public.movimientos_bancarios m where m.id = p_mov and m.cuenta_bancaria_id = b.cuenta_bancaria_id and m.tipo = any (case when coalesce(b.datos ->> 'naturaleza', '') = 'CREDITO' then array['NOTA_CREDITO', 'DEPOSITO'] else array['NOTA_DEBITO'] end) and m.estado = 'ACTIVO' and m.valor_cuenta = b.valor) then
    raise exception 'La nota no es del mismo tipo, cuenta y valor que la boleta.'; end if;
  update public.banco_boletas set nota_enlazar_id = p_mov, nota_nueva = p_mov is null where id = b.id;
end $function$;

CREATE OR REPLACE FUNCTION public.banco_boleta_buscar_linea(p_boleta bigint)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select l.id from public.banco_boletas b
    join public.banco_estados_cuenta e on e.cuenta_bancaria_id = b.cuenta_bancaria_id and e.estado <> 'APLICADO'
    join public.banco_ec_lineas l on l.estado_cuenta_id = e.id and l.estado = 'PENDIENTE' and case when coalesce(b.datos ->> 'naturaleza', '') = 'CREDITO' then l.credito else l.debito end = b.valor and abs(l.fecha - b.fecha) <= 7 and (l.boleta_id is null or l.boleta_id = b.id)
  where b.id = p_boleta and b.estado = 'REGISTRADA' and b.valor > 0
  order by (l.boleta_id is not distinct from b.id) desc, (public.banco_doc_norm(l.documento) in (public.banco_doc_norm(b.lote), public.banco_doc_norm(b.banco_documento))) desc nulls last,
    (upper(coalesce(l.descripcion, '')) like '%PROVEEDOR%') desc, abs(l.fecha - b.fecha), l.linea limit 1;
$function$;


do $g$ declare f text; begin
  foreach f in array array['banco_boleta_pistas(bigint,bigint,jsonb)', 'banco_boleta_creditos(bigint,bigint[],numeric,date)', 'banco_boleta_contabilizar(bigint,boolean)', 'banco_boleta_guardar(jsonb)', 'banco_boleta_nota(bigint,bigint)'] loop
    execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['banco_boleta_provisional(jsonb)', 'banco_boleta_falta(bigint,boolean)', 'banco_boleta_buscar_linea(bigint)'] loop execute format('revoke all on function public.%s from public, anon, authenticated', f); end loop;
end $g$;
notify pgrst, 'reload schema';
commit;
