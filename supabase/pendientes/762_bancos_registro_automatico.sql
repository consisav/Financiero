-- 762 · Bancos: registro automático de los documentos del banco que no están en contabilidad.
--   Estados de cuenta (líneas por revisar) y boletas de pago pendientes. Solo se registra lo que tiene evidencia:
--   una única factura del mismo valor cuyo número o nombre aparece en el banco, traslado entre cuentas propias, comisión, intereses
--   o el mismo concepto usado siempre con la misma cuenta. Lo demás queda por revisar con su motivo o, si la empresa eligió una cuenta
--   «por identificar», se registra contra ella. Nunca se crea un documento que ya aparece registrado: solo se hace referencia a él.
--   Si el documento registrado no tiene póliza o su cobro no rebajó la factura del cliente, se completa solo lo que falta.
-- Se puede volver a ejecutar; al instalarlo no modifica documentos existentes.
begin;
alter table public.banco_boleta_reglas add column if not exists automatico boolean not null default true;
alter table public.banco_boleta_reglas add column if not exists cuenta_identificar_id bigint references public.cuentas(id);

create or replace function public.banco_auto_texto(p text) returns text language sql immutable set search_path = '' as $$
  select trim(regexp_replace(translate(upper(split_part(coalesce(p, ''), ' — ', 1)), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'), '[^A-Z]+', ' ', 'g'));
$$;

-- Dos números de documento que son el mismo con un dígito de más, de menos o cambiado, o con dígitos delante.
create or replace function public.banco_doc_parecido(a text, b text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce((select x <> y and x ~ '^\d{7,}$' and y ~ '^\d{7,}$' and (
      (length(x) = length(y) and (select count(*) from generate_series(1, length(x)) i where substr(x, i, 1) <> substr(y, i, 1)) = 1)
      or (length(x) = length(y) + 1 and exists (select 1 from generate_series(1, length(x)) i where left(x, i - 1) || substr(x, i + 1) = y))
      or (length(y) = length(x) + 1 and exists (select 1 from generate_series(1, length(y)) i where left(y, i - 1) || substr(y, i + 1) = x))
      or right(x, length(y)) = y or right(y, length(x)) = x)
    from (select public.banco_doc_norm(a) x, public.banco_doc_norm(b) y) q), false);
$$;

-- Retención que explica por qué el cliente pagó menos que el total de su factura (IVA, ISR o ambas); nulo si no la explica.
create or replace function public.banco_auto_retencion(p_total numeric, p_valor numeric) returns text language sql immutable set search_path = '' as $$
  select concat_ws(' e ', case when i > 0 then 'IVA ' || i || '%' end, case when r then 'ISR' end)
  from unnest(array[0, 15, 25, 30, 50, 65, 80]) i cross join unnest(array[false, true]) r cross join lateral (select round(p_total / 1.12, 2) b) q
  where (i > 0 or r) and abs(p_total - round(round(p_total * 12 / 112, 2) * i / 100, 2) - case when r then round(least(b, 30000) * 0.05 + greatest(b - 30000, 0) * 0.07, 2) else 0 end - p_valor) <= 0.01
  order by r, i limit 1;
$$;

-- Facturas de venta que cancela un pago recibido: {docs: [{id, abono}], tercero, via, nota} o {motivo}. Exige el número de la factura o el nombre del cliente.
create or replace function public.banco_auto_factura(p_loc bigint, p_moneda bigint, p_fecha date, p_valor numeric, p_texto text, p_cliente text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t text := translate(upper(coalesce(p_texto, '')), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'); v_num text[]; v_junto text; v_cli text; x record; v_ret text;
begin
  v_junto := regexp_replace(v_t, '[^A-Z]', '', 'g'); v_cli := regexp_replace(translate(upper(coalesce(p_cliente, '')), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'), '[^A-Z]', '', 'g');
  select array_agg(m[1]) into v_num from regexp_matches(v_t, '(\d{6,})', 'g') m;
  -- 1. El texto trae el número de la factura.
  select count(*) n, count(*) filter (where f.saldo > 0) c, sum(f.saldo) s, min(f.id) filter (where f.saldo > 0) id, max(f.nombre) nombre, count(distinct f.nombre) nc, max(f.numero_dte) dte, max(f.total) filter (where f.saldo > 0) total, sum(f.pagado) pagado,
      jsonb_agg(jsonb_build_object('id', f.id, 'abono', f.saldo) order by f.fecha_emision, f.id) filter (where f.saldo > 0) docs into x
  from public.facturas_venta f where f.localidad_id = p_loc and f.estado <> 'ANULADA' and f.moneda_id = p_moneda and f.numero_dte = any (coalesce(v_num, '{}'));
  if x.n > 0 then
    if x.c = 0 then return jsonb_build_object('motivo', format('La factura %s ya está pagada: no se aplica otra vez.', x.dte)); end if;
    if abs(x.s - p_valor) <= 0.01 then return jsonb_build_object('docs', x.docs, 'tercero', x.nombre, 'via', 'Número de factura en el banco'); end if;
    if x.c = 1 and p_valor < x.s then
      v_ret := case when x.s = x.total then public.banco_auto_retencion(x.total, p_valor) end;
      return jsonb_build_object('docs', jsonb_build_array(jsonb_build_object('id', x.id, 'abono', p_valor)), 'tercero', x.nombre, 'via', 'Número de factura en el banco', 'nota', case when v_ret is null then 'Abono parcial' else 'Queda la retención de ' || v_ret end);
    end if;
    return jsonb_build_object('motivo', format('El pago no coincide con el saldo de la factura %s: elige cómo se aplica.', x.dte));
  end if;
  -- 2. Una sola factura del cliente cuyo saldo es el valor recibido, completo o menos su retención.
  select count(*) n, count(*) filter (where q.ok) c, min(q.id) filter (where q.ok) id, max(q.nombre) filter (where q.ok) nombre, max(q.ret) filter (where q.ok) ret into x from (
    select f.id, f.nombre, z.ret, f.saldo = p_valor or z.ret is not null ok from public.facturas_venta f
      cross join lateral (select regexp_replace(translate(upper(f.nombre), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'), '[^A-Z]', '', 'g') j) k
      cross join lateral (select case when f.saldo = f.total and f.saldo <> p_valor then public.banco_auto_retencion(f.total, p_valor) end ret) z
    where f.localidad_id = p_loc and f.estado <> 'ANULADA' and f.saldo > 0 and f.moneda_id = p_moneda and f.fecha_emision::date between p_fecha - 365 and p_fecha + 15
      and (case when v_cli <> '' then k.j = v_cli
        else (length(k.j) >= 8 and strpos(v_junto, left(k.j, 12)) > 0) or exists (select 1 from regexp_split_to_table(translate(upper(f.nombre), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'), '[^A-Z]+') w
          where length(w) >= 5 and w not in ('SOCIEDAD', 'ANONIMA', 'GUATEMALA', 'EMPRESA', 'GRUPO', 'SERVICIOS', 'COMERCIAL', 'INDUSTRIA', 'INDUSTRIAS', 'PRODUCTOS', 'ALIMENTOS', 'PROVEEDORES', 'CLIENTES', 'DEPOSITO', 'CREDITO', 'TRANSFERENCIA') and v_t ~ ('\m' || w || '\M')) end)) q;
  if x.c = 1 then return jsonb_build_object('docs', jsonb_build_array(jsonb_build_object('id', x.id, 'abono', p_valor)), 'tercero', x.nombre, 'via', 'Factura de venta del mismo valor', 'nota', 'Queda la retención de ' || x.ret); end if;
  if x.c > 1 then return jsonb_build_object('motivo', format('El cliente tiene %s facturas con ese valor: elige cuál liquida.', x.c)); end if;
  if v_cli <> '' then return jsonb_build_object('motivo', case when x.n = 0 then 'El cliente no tiene facturas pendientes: revisa si es un anticipo.' else format('El cliente tiene %s factura(s) pendientes y ninguna es de ese valor: elige cuál liquida.', x.n) end); end if;
  return '{}';
end $$;

-- Cuenta de clientes de la empresa: la de integración CXC o, si no la definió, la de clientes que más usan sus documentos bancarios.
create or replace function public.banco_auto_cxc(p_loc bigint, p_catalogo bigint) returns bigint language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select cu.id from public.cuentas_integracion ci join public.cuentas cu on cu.catalogo_id = p_catalogo and cu.codigo = ci.cuenta_codigo where ci.localidad_id = p_loc and ci.clave = 'CXC' limit 1),
    (select ml.cuenta_id from public.cuentas c join public.movimiento_lineas ml on ml.cuenta_id = c.id and ml.haber > 0 where c.catalogo_id = p_catalogo and c.nombre ~* '^clientes' group by ml.cuenta_id order by count(*) desc limit 1));
$$;

-- Un cobro ya registrado y contabilizado contra clientes que no rebajó ninguna factura: aplica el pago a su factura. No crea documento ni póliza.
create or replace function public.banco_auto_cobro(p_mov bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare m public.movimientos_bancarios; v_cat bigint; v_cxc bigint; v numeric; p jsonb; d record; f public.facturas_venta; v_txt text; v_ids text;
begin
  select * into m from public.movimientos_bancarios where id = p_mov for update;
  if m.id is null or m.estado <> 'ACTIVO' or m.tipo not in ('DEPOSITO', 'NOTA_CREDITO') or m.origen_anterior is not null or m.transaccion_anterior is not null or coalesce(m.tipo_operacion, '') ~ 'RECIBOS' then return null; end if;
  if exists (select 1 from public.factura_venta_pagos where movimiento_id = m.id) then return null; end if;
  select c.catalogo_id into v_cat from public.cuentas_bancarias b join public.cuentas c on c.id = b.cuenta_id where b.id = m.cuenta_bancaria_id;
  v_cxc := public.banco_auto_cxc(m.localidad_id, v_cat);
  select round(sum(l.haber) / coalesce(nullif(m.tipo_cambio, 0), 1), 2) into v from public.movimiento_lineas l join public.cuentas c on c.id = l.cuenta_id where l.movimiento_id = m.id and l.haber > 0 and (l.cuenta_id = v_cxc or c.nombre ~* '^clientes');
  if coalesce(v, 0) <= 0 then return null; end if;
  -- El mismo depósito ya se aplicó desde un recibo o un pago de la factura.
  if exists (select 1 from public.factura_venta_pagos g join public.facturas_venta q on q.id = g.factura_id where q.localidad_id = m.localidad_id and m.numero_documento is not null and public.banco_doc_norm(g.documento) = public.banco_doc_norm(m.numero_documento) and abs(g.fecha - m.fecha) <= 45)
    or exists (select 1 from public.recibos_venta g where g.localidad_id = m.localidad_id and g.estado = 'VIGENTE' and m.numero_documento is not null and public.banco_doc_norm(g.documento) = public.banco_doc_norm(m.numero_documento) and abs(g.fecha - m.fecha) <= 45) then return null; end if;
  select concat_ws(' ', m.descripcion, string_agg(concat_ws(' ', b.datos ->> 'factura', b.datos ->> 'numero', l.descripcion), ' ')) into v_txt from public.banco_boletas b join public.banco_boleta_lineas l on l.boleta_id = b.id where b.movimiento_id = m.id and b.estado = 'REGISTRADA';
  -- El número del propio documento del banco no es una factura.
  v_txt := replace(coalesce(v_txt, m.descripcion, ''), coalesce(nullif(m.numero_documento, ''), '¬'), ' ');
  p := public.banco_auto_factura(m.localidad_id, m.moneda_id, m.fecha, v, v_txt, case when upper(coalesce(m.tercero_nombre, '')) !~ 'VARIOS|TRASPASO' then m.tercero_nombre end);
  if p -> 'docs' is null then return jsonb_build_object('motivo', 'Está contabilizado, pero no rebajó ninguna factura. ' || coalesce(p ->> 'motivo', 'El banco no dice de qué cliente es.')); end if;
  for d in select (x ->> 'id')::bigint id, (x ->> 'abono')::numeric abono from jsonb_array_elements(p -> 'docs') x loop
    select * into f from public.facturas_venta where id = d.id for update;
    if f.estado = 'ANULADA' or f.saldo + 0.01 < d.abono then raise exception 'El saldo de la factura % cambió.', f.numero_dte; end if;
    insert into public.factura_venta_pagos (factura_id, fecha, forma, documento, banco, valor, usuario, cuenta_bancaria_id, movimiento_id)
    values (f.id, m.fecha, 'DEPÓSITO', coalesce(nullif(trim(m.numero_documento), ''), 'DEP ' || m.folio), (select numero from public.cuentas_bancarias where id = m.cuenta_bancaria_id), least(d.abono, f.saldo),
            coalesce((select upper(q.usuario) from public.perfiles q where q.id = (select auth.uid())), 'SISTEMA'), m.cuenta_bancaria_id, m.id);
    insert into public.movimiento_documentos (movimiento_id, tipo, serie, numero, tercero, nombre, valor, valor_ml, abono, abono_ml, fecha, estado)
    values (m.id, 'FACTURA', f.serie, coalesce(f.numero_dte, f.numero::text), f.cliente_codigo::text, f.nombre, f.total, round(f.total * m.tipo_cambio, 2), least(d.abono, f.saldo), round(least(d.abono, f.saldo) * m.tipo_cambio, 2), f.fecha_emision::date, 'APLICADO');
    v_ids := concat_ws(', ', v_ids, coalesce(f.serie || '-', '') || coalesce(f.numero_dte, f.numero::text));
  end loop;
  return jsonb_build_object('mov', m.id, 'facturas', v_ids, 'cliente', p ->> 'tercero', 'abono', v, 'via', p ->> 'via', 'nota', p ->> 'nota',
    'saldo', (select sum(saldo) from public.facturas_venta where id in (select (x ->> 'id')::bigint from jsonb_array_elements(p -> 'docs') x)));
end $$;
revoke all on function public.banco_doc_parecido(text, text), public.banco_auto_retencion(numeric, numeric), public.banco_auto_factura(bigint, bigint, date, numeric, text, text), public.banco_auto_cxc(bigint, bigint), public.banco_auto_cobro(bigint) from public, anon, authenticated;

-- Al anular un documento del banco, la factura que había cancelado recupera su saldo.
create or replace function public.banco_anulado_libera_cobro() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.factura_venta_pagos where movimiento_id = new.id and recibo_id is null and retencion_doc_id is null and origen_anterior is null;
  return null;
end $$;
drop trigger if exists movimientos_bancarios_libera_cobro on public.movimientos_bancarios;
create trigger movimientos_bancarios_libera_cobro after update of estado on public.movimientos_bancarios for each row when (new.estado = 'ANULADO' and old.estado is distinct from 'ANULADO') execute function public.banco_anulado_libera_cobro();

-- Con qué se registraría un documento del banco: {via, clase, cuenta_id | compra_id | factura_id, tercero} o {motivo}.
create or replace function public.banco_auto_propuesta(p_loc bigint, p_cuenta bigint, p_fecha date, p_valor numeric, p_credito boolean, p_texto text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare cb public.cuentas_bancarias; r public.banco_boleta_reglas; v_cat bigint; x record; v_n integer; v_t text := translate(upper(coalesce(p_texto, '')), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'); v_num text[]; v_k text := public.banco_auto_texto(p_texto); v_mot text; v_f jsonb;
begin
  if not public.usuario_activo() or not coalesce(public.hos_org_mia((select organizacion_id from public.localidades where id = p_loc)), false) then raise exception 'Sin acceso a la empresa.'; end if;
  select * into cb from public.cuentas_bancarias where id = p_cuenta and localidad_id = p_loc;
  select catalogo_id into v_cat from public.cuentas where id = cb.cuenta_id;
  if v_cat is null then return jsonb_build_object('motivo', 'La cuenta bancaria no tiene cuenta contable.'); end if;
  r := public.banco_boleta_regla(p_loc, v_cat);
  select array_agg(m[1]) into v_num from regexp_matches(v_t, '(\d{6,})', 'g') m;
  -- 1. Factura del mismo valor cuyo número o nombre está en el texto del banco.
  if p_credito then
    v_f := public.banco_auto_factura(p_loc, cb.moneda_id, p_fecha, p_valor, p_texto);
    if v_f -> 'docs' is not null then return v_f || jsonb_build_object('clase', 'CLIENTE'); end if;
    if v_f ->> 'motivo' is not null then return v_f; end if;
    select count(*) n into x from public.facturas_venta f where f.localidad_id = p_loc and f.estado <> 'ANULADA' and f.saldo = p_valor and f.moneda_id = cb.moneda_id and f.fecha_emision::date between p_fecha - 365 and p_fecha + 15;
  else
    select count(*) n, count(*) filter (where ev) e, min(id) filter (where ev) id, min(proveedor_nombre) filter (where ev) nombre into x from (
      select s.id, s.proveedor_nombre, s.documento = any (coalesce(v_num, '{}'))
        or (v_t ~ '\mEEGSA\M' and s.proveedor_nombre ~* 'empresa el[eé]ctrica de guatemala') or (v_t ~ '\m(TELGUA|CLARO)\M' and s.proveedor_nombre ~* 'telecomunicaciones de guatemala') or (v_t ~ '\mTIGO\M' and s.proveedor_nombre ~* 'comunicaciones celulares|tigo')
        or exists (select 1 from regexp_split_to_table(translate(upper(s.proveedor_nombre), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'), '[^A-Z]+') w
          where length(w) >= 5 and w not in ('SOCIEDAD', 'ANONIMA', 'GUATEMALA', 'EMPRESA', 'GRUPO', 'SERVICIOS', 'COMERCIAL', 'INDUSTRIA', 'INDUSTRIAS', 'PRODUCTOS', 'ALIMENTOS', 'PROVEEDORES', 'CLIENTES') and v_t ~ ('\m' || w || '\M')) ev
      from public.compras_saldo s where s.localidad_id = p_loc and s.estado = 'ACTIVA' and s.pendiente = p_valor and s.moneda_id = cb.moneda_id and s.fecha_documento between p_fecha - 365 and p_fecha + 15) q;
    if x.e = 1 then return jsonb_build_object('clase', 'PROVEEDOR', 'compra_id', x.id, 'tercero', x.nombre, 'via', 'Factura por pagar del mismo valor'); end if;
  end if;
  if x.n > 0 then v_mot := format('Hay %s factura(s) pendientes del mismo valor, pero el banco no dice de quién es: elige cuál liquida.', x.n); end if;
  -- 2. Traslado entre cuentas propias, comisión o intereses.
  if v_t ~ '(COMPRA|VENTA) DE .{0,20}DOLAR|TRASPASO|TRASLADO DE FONDO|TRANSFERENCIA (DE|ENTRE) (FONDOS|CUENTAS)' then
    select min(c.id) id, count(*) n into x from public.cuentas c where c.catalogo_id = v_cat and c.vigente and c.nombre ~* 'transferencias?\s+en\s+tr[aá]nsito' and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = c.id);
    if x.n = 1 then return jsonb_build_object('clase', 'CUENTA', 'cuenta_id', x.id, 'via', 'Traslado entre cuentas propias'); end if;
  end if;
  if not p_credito and v_t ~ '\mCOMISION' and r.cuenta_comision_id is not null then return jsonb_build_object('clase', 'CUENTA', 'cuenta_id', r.cuenta_comision_id, 'via', 'Comisión según las reglas'); end if;
  if p_credito and v_t ~ '\mINTERES(ES)?\M' then
    select min(c.id) id, count(*) n into x from public.cuentas c where c.catalogo_id = v_cat and c.vigente and c.nombre ~* 'intereses\s+(ganados|bancarios)' and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = c.id);
    if x.n = 1 then return jsonb_build_object('clase', 'CUENTA', 'cuenta_id', x.id, 'via', 'Intereses ganados'); end if;
  end if;
  -- 3. Mismo concepto del banco registrado siempre en la misma cuenta (que no sea de proveedores, clientes ni personas).
  if length(v_k) >= 6 then
    select count(distinct c.id) cs, count(*) n, min(c.id) id, bool_or(c.nombre ~* 'cliente|anticipo|cxp|proveedor|por pagar|por cobrar|sueldo|vi[aá]tico|pr[eé]stamo|accionista|tarjeta|caja') per into x
    from public.banco_ec_lineas l join public.banco_estados_cuenta e on e.id = l.estado_cuenta_id and e.localidad_id = p_loc join public.movimientos_bancarios m on m.id = l.movimiento_id and m.estado = 'ACTIVO'
      join public.movimiento_lineas ml on ml.movimiento_id = m.id join public.cuentas_bancarias b on b.id = m.cuenta_bancaria_id and b.cuenta_id <> ml.cuenta_id join public.cuentas c on c.id = ml.cuenta_id and c.catalogo_id = v_cat
    where (l.credito > 0) = p_credito and public.banco_auto_texto(l.descripcion) = v_k;
    if x.cs = 1 and x.n >= 3 and not x.per then return jsonb_build_object('clase', 'CUENTA', 'cuenta_id', x.id, 'via', format('Igual que %s documentos anteriores', x.n)); end if;
    if v_mot is null and x.cs > 1 then v_mot := format('Ese concepto se ha registrado en %s cuentas distintas: indica a quién o a qué corresponde.', x.cs); end if;
  end if;
  if r.cuenta_identificar_id is not null then return jsonb_build_object('clase', 'CUENTA', 'cuenta_id', r.cuenta_identificar_id, 'via', 'Por identificar', 'motivo', v_mot); end if;
  return jsonb_build_object('motivo', coalesce(v_mot, 'El banco no dice a quién corresponde: elige el proveedor, el cliente o la cuenta.'));
end $$;

-- Cuenta por pagar de una compra que no la trae y sin integración CXP: la de bienes o servicios de las reglas de la empresa.
create or replace function public.banco_auto_cxp(p_loc bigint, p_cuenta_banco bigint, p_clasificacion text) returns bigint language sql stable security definer set search_path = '' as $$
  select case when upper(coalesce(p_clasificacion, '')) ~ '^(BIENES|COMBUSTIBLE)' then r.cuenta_bienes_id else r.cuenta_servicios_id end from public.banco_boleta_regla(p_loc, (select catalogo_id from public.cuentas where id = p_cuenta_banco)) r;
$$;
revoke all on function public.banco_auto_cxp(bigint, bigint, text) from public, anon, authenticated;

-- Liquidar facturas desde el estado de cuenta (sustituye la de 591 y 592: si se repiten, ejecutar 762 después).
CREATE OR REPLACE FUNCTION public.banco_ec_liquidar(p_linea bigint, p_tipo text, p_docs jsonb, p_descripcion text DEFAULT NULL::text, p_tipo_cambio numeric DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if v_int is null and p_tipo = 'CLIENTE' then v_int := public.banco_auto_cxc(e.localidad_id, (select b.catalogo_id from public.cuentas b where b.id = cb.cuenta_id)); end if;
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
               select coalesce(x.cuenta_pagar_id, v_int, public.banco_auto_cxp(e.localidad_id, cb.cuenta_id, x.clasificacion)) cuenta, round(t.abono * v_tc, 2) ml, x.numero::text numero, t.n from pg_temp.tmp_liq t join public.compras x on x.id = t.id where not t.sin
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
$function$;

-- Registra una línea del estado de cuenta contra una cuenta contable, con su tipo de documento y su póliza.
create or replace function public.banco_auto_linea(p_linea bigint, p_contra bigint, p_tc numeric)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare l public.banco_ec_lineas; e public.banco_estados_cuenta; cb public.cuentas_bancarias; v_tipo text; v_valor numeric; v_ml numeric; v_id bigint; v_t text;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede registrar documentos bancarios.'; end if;
  select * into l from public.banco_ec_lineas where id = p_linea for update;
  select * into e from public.banco_estados_cuenta where id = l.estado_cuenta_id;
  if l.id is null or l.estado <> 'PENDIENTE' or e.estado = 'APLICADO' then raise exception 'La línea ya no está por revisar.'; end if;
  if not coalesce(public.hos_org_mia(e.organizacion_id), false) then raise exception 'Sin acceso a la empresa.'; end if;
  select * into cb from public.cuentas_bancarias where id = e.cuenta_bancaria_id;
  if p_contra is null or p_contra = cb.cuenta_id then raise exception 'La contrapartida no puede ser la cuenta del banco.'; end if;
  if not exists (select 1 from public.cuentas c join public.cuentas b on b.id = cb.cuenta_id and b.catalogo_id = c.catalogo_id where c.id = p_contra) then raise exception 'La cuenta contable no es de la empresa.'; end if;
  v_t := public.banco_auto_texto(l.descripcion);
  v_tipo := case when l.debito > 0 then case when v_t ~ '\mCHEQUE\M' then 'CHEQUE' else 'NOTA_DEBITO' end when v_t ~ '\mDEPOSITO\M' then 'DEPOSITO' else 'NOTA_CREDITO' end;
  v_valor := greatest(l.debito, l.credito); v_ml := round(v_valor * coalesce(p_tc, 1), 2);
  insert into public.movimientos_bancarios (organizacion_id, localidad_id, cuenta_bancaria_id, tipo, folio, numero_documento, fecha, moneda_id, tipo_cambio, valor, descripcion, tipo_tercero, tipo_operacion)
  values (e.organizacion_id, e.localidad_id, cb.id, v_tipo, 0, nullif(trim(l.documento), ''), l.fecha, cb.moneda_id, coalesce(p_tc, 1), v_valor, left(upper(coalesce(nullif(trim(l.descripcion), ''), 'DOCUMENTO DEL BANCO')), 300), 'OTRO', 'ESTADO DE CUENTA') returning id into v_id;
  insert into public.movimiento_lineas (movimiento_id, linea, cuenta_id, debe, haber) values
    (v_id, 1, case when l.debito > 0 then p_contra else cb.cuenta_id end, v_ml, 0), (v_id, 2, case when l.debito > 0 then cb.cuenta_id else p_contra end, 0, v_ml);
  update public.banco_ec_lineas set movimiento_id = v_id, estado = 'ENLAZADA', automatica = true where id = l.id;
  perform public.procesar_movimiento_bancario(v_id, 'PARTIDA');
  return jsonb_build_object('id', v_id);
end $$;

-- Agrega a cada resultado los datos de su documento bancario, su cuenta y su póliza (la propia o la resumen del sistema anterior).
create or replace function public.banco_auto_detalle(p jsonb) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('documento', mb.numero_documento) || o.x || jsonb_build_object('tipo', mb.tipo, 'folio', mb.folio, 'fecha', mb.fecha, 'valor', mb.valor_cuenta, 'moneda', mb.moneda_id, 'partida_id', z.partida_id,
      'poliza', lpad(z.mes::text, 2, '0') || '-' || z.numero,
      'cuenta', (select string_agg(c.codigo || ' ' || c.nombre, ', ' order by ml.linea) from public.movimiento_lineas ml join public.cuentas c on c.id = ml.cuenta_id join public.cuentas_bancarias k on k.id = mb.cuenta_bancaria_id where ml.movimiento_id = mb.id and ml.cuenta_id <> k.cuenta_id)) order by mb.fecha, mb.id), '[]')
  from jsonb_array_elements(p) o(x) join public.movimientos_bancarios mb on mb.id = (o.x ->> 'mov')::bigint left join public.banco_documentos_poliza(array[mb.id]) z on true;
$$;
revoke all on function public.banco_auto_detalle(jsonb) from public, anon, authenticated;

-- Registra y contabiliza lo que falta. p_estado: solo ese estado de cuenta; vacío: las boletas pendientes de la empresa.
create or replace function public.banco_auto_procesar(p_loc bigint, p_estado bigint default null, p_forzar boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e public.banco_estados_cuenta; l record; b record; i record; p jsonb; v_ok jsonb := '[]'; v_no jsonb := '[]'; v_id bigint; v_tc numeric; v_mot text; v_via text; v_cta text; r public.banco_boleta_reglas; m record; v_bol bigint[]; v_ref jsonb := '[]'; v_con jsonb := '[]'; v_cob jsonb := '[]'; v_g record; v_k record;
begin
  perform public.banco_boleta_permiso(p_loc);
  select * into r from public.banco_boleta_reglas where localidad_id = p_loc;
  if not p_forzar and r.automatico is false then return jsonb_build_object('apagado', true, 'registrados', v_ok, 'pendientes', v_no, 'referencias', v_ref, 'contabilizados', v_con, 'cobros', v_cob); end if;
  if p_estado is not null then
    select * into e from public.banco_estados_cuenta where id = p_estado and localidad_id = p_loc for update;
    if e.id is null then raise exception 'El estado de cuenta no existe.'; end if;
    if e.estado = 'APLICADO' then raise exception 'El estado de cuenta ya se aplicó.'; end if;
    select array_agg(distinct boleta_id) into v_bol from public.banco_ec_lineas where estado_cuenta_id = e.id and estado = 'PENDIENTE' and boleta_id is not null;
  end if;
  -- Boletas de pago pendientes.
  for b in select x.*, c.moneda_id from public.banco_boletas x join public.cuentas_bancarias c on c.id = x.cuenta_bancaria_id where x.localidad_id = p_loc and x.estado = 'REGISTRADA' and x.movimiento_id is null and (p_estado is null or x.id = any (v_bol))
             and (p_forzar or coalesce(r.momento, 'REGISTRAR') = 'REGISTRAR') order by x.fecha, x.id loop
    v_mot := null; v_via := 'Datos de la boleta'; v_id := null;
    begin
      if coalesce(b.datos ->> 'naturaleza', '') <> 'CREDITO' and exists (select 1 from public.banco_ec_lineas q join public.banco_estados_cuenta z on z.id = q.estado_cuenta_id where z.cuenta_bancaria_id = b.cuenta_bancaria_id and q.credito = b.valor and public.banco_doc_norm(q.documento) = public.banco_doc_norm(b.lote)) then
        raise exception 'El banco lo trae como dinero recibido (crédito) y la boleta está como pago: corrígela con Modificar.'; end if;
      for i in select * from public.banco_boleta_lineas where boleta_id = b.id and operada and proveedor_id is null and cuenta_id is null order by linea loop
        p := public.banco_auto_propuesta(p_loc, b.cuenta_bancaria_id, b.fecha, i.monto, coalesce(b.datos ->> 'naturaleza', '') = 'CREDITO', concat_ws(' ', i.nombre, i.descripcion));
        if p ->> 'compra_id' is not null then
          update public.banco_boleta_lineas set proveedor_id = (select proveedor_id from public.compras where id = (p ->> 'compra_id')::bigint) where id = i.id;
          delete from public.banco_boleta_facturas where linea_id = i.id;
          insert into public.banco_boleta_facturas (linea_id, numero, compra_id, abono) select i.id, s.documento, s.id, i.monto from public.compras_saldo s where s.id = (p ->> 'compra_id')::bigint;
        elsif p ->> 'cuenta_id' is not null then update public.banco_boleta_lineas set cuenta_id = (p ->> 'cuenta_id')::bigint where id = i.id;
        else raise exception '%', coalesce(p ->> 'motivo', 'Falta elegir la cuenta contable.'); end if;
        v_via := p ->> 'via';
      end loop;
      perform public.banco_boleta_contabilizar(b.id, false);
      select movimiento_id into v_id from public.banco_boletas where id = b.id;
      if v_id is null then raise exception 'La boleta no quedó registrada.'; end if;
    exception when others then v_mot := sqlerrm; end;
    if v_mot is null then v_ok := v_ok || jsonb_build_object('mov', v_id, 'via', v_via, 'documento', b.lote);
    else v_no := v_no || jsonb_build_object('origen', 'BOLETA', 'id', b.id, 'documento', b.lote, 'fecha', b.fecha, 'detalle', (select string_agg(concat_ws(' ', q.nombre, q.descripcion), ', ' order by q.linea) from public.banco_boleta_lineas q where q.boleta_id = b.id), 'valor', b.valor, 'moneda', b.moneda_id, 'motivo', v_mot); end if;
  end loop;
  -- Líneas del estado de cuenta.
  if p_estado is not null then
    for l in select q.*, c.moneda_id, (select string_agg(g.area, ',') from public.banco_ec_registros(e.id) g where g.linea_id = q.id) reg from public.banco_ec_lineas q cross join (select moneda_id from public.cuentas_bancarias where id = e.cuenta_bancaria_id) c
             where q.estado_cuenta_id = e.id and q.estado = 'PENDIENTE' and q.boleta_id is null order by q.linea loop
      v_mot := null; v_via := null; v_id := null;
      begin
        -- Ya registrado en esta cuenta, con el mismo número o con un dígito distinto: solo se hace referencia, no se crea otro.
        select count(*) n, min(q.registro_id) id, bool_and(q.exacto) ex, min(q.documento) doc into v_g from public.banco_ec_registros(e.id) q
        where q.linea_id = l.id and q.area in ('CHEQUE', 'NOTA_DEBITO', 'DEPOSITO', 'NOTA_CREDITO') and q.cuenta_bancaria_id = e.cuenta_bancaria_id and (q.exacto or (abs(q.fecha - l.fecha) <= 3 and public.banco_doc_parecido(q.documento, l.documento)));
        if v_g.n = 1 then
          select z.anio, z.mes into v_k from public.banco_ec_lineas q join public.banco_estados_cuenta z on z.id = q.estado_cuenta_id where q.movimiento_id = v_g.id and z.cuenta_bancaria_id = e.cuenta_bancaria_id and q.id <> l.id limit 1;
          if v_k.anio is not null then raise exception 'Ese documento ya está enlazado en el estado de cuenta de %/%: la línea está repetida.', v_k.mes, v_k.anio; end if;
          update public.banco_ec_lineas set movimiento_id = v_g.id, estado = 'ENLAZADA', automatica = true, liquidacion = null where id = l.id;
          v_ref := v_ref || jsonb_build_object('mov', v_g.id, 'linea', l.documento, 'via', case when v_g.ex then 'Mismo número y valor' else 'Mismo valor y fecha; el número cambia en un dígito' end);
          continue;
        end if;
        if l.reg is not null then raise exception 'Ya hay un posible registro: ábrelo en la columna Estado y enlázalo.'; end if;
        if l.liquidacion is not null then raise exception 'Tiene una liquidación guardada sin terminar.'; end if;
        p := public.banco_auto_propuesta(p_loc, e.cuenta_bancaria_id, l.fecha, greatest(l.debito, l.credito), l.credito > 0, l.descripcion);
        if p ->> 'clase' is null then raise exception '%', p ->> 'motivo'; end if;
        if (select iso from public.monedas where id = l.moneda_id) = 'GTQ' then v_tc := 1;
        else
          v_tc := (regexp_match(coalesce(l.descripcion, ''), '\mTC\s*[-:=]?\s*(\d{1,2}\.\d{1,6})', 'i'))[1]::numeric;
          v_tc := coalesce(v_tc, (public.banco_boleta_cambio(p_loc, l.moneda_id, l.fecha) ->> 'cambio')::numeric);
          if v_tc is null then raise exception 'No hay tipo de cambio para la fecha.'; end if;
        end if;
        if p ->> 'clase' = 'CUENTA' then v_id := (public.banco_auto_linea(l.id, (p ->> 'cuenta_id')::bigint, v_tc) ->> 'id')::bigint;
        else
          p := p || public.banco_ec_liquidar(l.id, p ->> 'clase', coalesce(p -> 'docs', jsonb_build_array(jsonb_build_object('id', (p ->> 'compra_id')::bigint, 'abono', greatest(l.debito, l.credito)))), null, v_tc);
          if p ->> 'aviso' is not null then raise exception '%', p ->> 'aviso'; end if;
          v_id := (p ->> 'id')::bigint; update public.banco_ec_lineas set automatica = true where id = l.id;
        end if;
        v_via := concat_ws(' · ', p ->> 'via', p ->> 'nota');
      exception when others then v_mot := sqlerrm; end;
      if v_mot is null then v_ok := v_ok || jsonb_build_object('mov', v_id, 'via', v_via, 'documento', l.documento);
      else v_no := v_no || jsonb_build_object('origen', 'LINEA', 'id', l.id, 'documento', l.documento, 'fecha', l.fecha, 'detalle', l.descripcion, 'valor', greatest(l.debito, l.credito), 'moneda', l.moneda_id, 'motivo', v_mot); end if;
    end loop;
  end if;
  -- Documentos ya registrados: se completa la póliza que les falte y se rebaja la factura del cliente que cobraron.
  for m in select q.* from public.movimientos_bancarios q where q.localidad_id = p_loc and q.estado = 'ACTIVO' and q.origen_anterior is null and q.transaccion_anterior is null and q.fecha >= current_date - 365
             and (p_estado is null or exists (select 1 from public.banco_ec_lineas y where y.estado_cuenta_id = p_estado and y.movimiento_id = q.id)) order by q.fecha, q.id loop
    v_mot := null; p := null;
    begin
      if m.partida_id is null and (select count(*) from public.movimiento_lineas where movimiento_id = m.id) >= 2 then
        perform public.procesar_movimiento_bancario(m.id, 'PARTIDA');
        if not v_ok @> jsonb_build_array(jsonb_build_object('mov', m.id)) then v_con := v_con || jsonb_build_object('mov', m.id); end if;
      end if;
      p := public.banco_auto_cobro(m.id);
      if p ->> 'motivo' is not null then v_mot := p ->> 'motivo'; elsif p is not null then v_cob := v_cob || p; end if;
    exception when others then v_mot := sqlerrm; end;
    if v_mot is not null then v_no := v_no || jsonb_build_object('origen', 'DOCUMENTO', 'id', m.id, 'documento', coalesce(m.numero_documento, m.folio::text), 'fecha', m.fecha, 'detalle', m.descripcion, 'valor', m.valor_cuenta, 'moneda', m.moneda_id, 'motivo', v_mot); end if;
  end loop;
  -- Resultado con su documento, cuenta y póliza.
  return jsonb_build_object('registrados', public.banco_auto_detalle(v_ok), 'referencias', public.banco_auto_detalle(v_ref), 'contabilizados', public.banco_auto_detalle(v_con), 'cobros', public.banco_auto_detalle(v_cob), 'pendientes', v_no);
end $$;

create or replace function public.banco_auto_reglas(p_loc bigint, p_automatico boolean, p_identificar bigint)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.banco_boleta_permiso(p_loc);
  if p_identificar is not null and (not exists (select 1 from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id where c.id = p_identificar and k.localidad_id = p_loc) or exists (select 1 from public.cuentas h where h.cuenta_mayor_id = p_identificar)) then
    raise exception 'Elige una cuenta contable de movimiento de la empresa.'; end if;
  insert into public.banco_boleta_reglas (localidad_id, automatico, cuenta_identificar_id) values (p_loc, coalesce(p_automatico, true), p_identificar)
  on conflict (localidad_id) do update set automatico = excluded.automatico, cuenta_identificar_id = excluded.cuenta_identificar_id;
end $$;

revoke all on function public.banco_auto_texto(text), public.banco_auto_propuesta(bigint, bigint, date, numeric, boolean, text), public.banco_auto_linea(bigint, bigint, numeric), public.banco_auto_procesar(bigint, bigint, boolean), public.banco_auto_reglas(bigint, boolean, bigint) from public, anon;
grant execute on function public.banco_auto_propuesta(bigint, bigint, date, numeric, boolean, text), public.banco_auto_procesar(bigint, bigint, boolean), public.banco_auto_reglas(bigint, boolean, bigint) to authenticated;
revoke execute on function public.banco_auto_linea(bigint, bigint, numeric) from authenticated;
notify pgrst, 'reload schema';
commit;
