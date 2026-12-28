-- 698 · Boletas de pago: aplicación en cuentas por pagar y en banco.
--   · Aplicación en banco: es el paso que cierra la boleta. La nota de débito queda conciliada con la fecha en que el banco debitó el
--     pago, se enlaza la línea del estado de cuenta si ya está cargado y la boleta se cierra sola. También se puede quitar.
--   · Una boleta enlazada con una nota que ya estaba conciliada se cierra al enlazarla (antes quedaba abierta).
--   · Aplicaciones: por cada boleta, sus pagos con las facturas que liquidan y el saldo de cada factura antes y después del pago.
--     Reconoce lo que ya venía liquidado con la nota de débito del sistema anterior.
-- Se puede ejecutar varias veces: no borra ni cambia lo registrado. Requiere 694, 695, 696 y 697.
begin;

create index if not exists compra_liquidaciones_nota_idx on public.compra_liquidaciones (cuenta_bancaria_id, nota) where nota is not null;

-- ===================== Pagos y facturas de cada boleta =====================
create or replace function public.banco_boleta_aplicaciones(p_boletas bigint[])
returns table (boleta_id bigint, linea integer, orden bigint, tipo text, operada boolean, beneficiario text, cuenta text, descripcion text, monto numeric, proveedor_id bigint, proveedor text, proveedor_codigo text,
  contable text, compra_id bigint, documento text, fecha date, simbolo text, valor_factura numeric, antes numeric, aplicado numeric, despues numeric, pago numeric, ya boolean, anterior boolean, otra_moneda boolean)
language sql stable security invoker set search_path = '' as $f$
with b as materialized (
  select x.id, x.localidad_id, x.cuenta_bancaria_id, x.nota_propia, coalesce(m.tipo_cambio, x.tipo_cambio, 1) tc, m.id mov, m.fecha::timestamp mfecha, m.nota_anterior, cb.moneda_id cmon, k.iso ciso
  from public.banco_boletas x join public.cuentas_bancarias cb on cb.id = x.cuenta_bancaria_id join public.monedas k on k.id = cb.moneda_id
    left join public.movimientos_bancarios m on m.id = x.movimiento_id and m.estado = 'ACTIVO'
  where x.id = any (p_boletas)),
l as materialized (select z.*, coalesce(p.nombre_comercial, p.nombre_fiscal) prov, p.codigo::text cod, c.codigo || ' · ' || c.nombre cta from public.banco_boleta_lineas z left join public.proveedores p on p.id = z.proveedor_id left join public.cuentas c on c.id = z.cuenta_id where z.boleta_id = any (p_boletas)),
-- Lo que ya liquidó la nota de débito: sus documentos o, si viene del sistema anterior, las liquidaciones con ese número de nota.
ap as materialized (
  select b.id bol, d.compra_id cid, sum(d.abono_compra) val, sum(d.abono) pago, false ant, b.mfecha f, 1 clase, b.mov ord from b join public.movimiento_documentos d on d.movimiento_id = b.mov where d.compra_id is not null group by b.id, d.compra_id, b.mfecha, b.mov
  union all
  select b.id, q.compra_id, sum(q.abono_aplicado), null, true, max(q.fecha), 0, max(q.id) from b join public.compra_liquidaciones q on q.cuenta_bancaria_id = b.cuenta_bancaria_id and q.nota = b.nota_anterior
  where b.mov is not null and q.aplica_saldo and q.abono_aplicado > 0 and not exists (select 1 from public.movimiento_documentos d where d.movimiento_id = b.mov and d.compra_id = q.compra_id) group by b.id, q.compra_id),
-- Facturas anotadas en la boleta; si el número coincide con lo que liquidó la nota, es esa factura.
f as materialized (
  select l.boleta_id bol, l.id lid, y.id fid, y.numero, y.abono, y.aplicado, coalesce(y.compra_id, (select ap.cid from ap join public.compras c on c.id = ap.cid where ap.bol = l.boleta_id and c.documento = trim(y.numero) limit 1)) cid
  from l join public.banco_boleta_facturas y on y.linea_id = l.id where y.abono > 0),
-- Facturas que liquidó la nota y no están anotadas: van al pago de su proveedor.
e as materialized (
  select ap.bol, (select l.id from l where l.boleta_id = ap.bol and l.operada order by (l.proveedor_id is not distinct from c.proveedor_id or l.cod = c.proveedor_codigo::text) desc nulls last, (l.tipo = 'PAGO') desc, l.linea limit 1) lid, ap.cid
  from ap join public.compras c on c.id = ap.cid where not exists (select 1 from f where f.bol = ap.bol and f.cid = ap.cid)),
x as materialized (
  select f.bol, f.lid, f.fid ord, f.cid, f.numero, f.abono, f.aplicado from f
  union all select e.bol, e.lid, 9000000000 + e.cid, e.cid, null, null, null from e where e.lid is not null),
d as materialized (
  select x.*, s.id sid, concat_ws('-', nullif(s.serie, ''), s.documento) doc, s.fecha_documento, s.neto, s.pendiente, k.simbolo, s.moneda_id <> b.cmon otra, ap.cid is not null ya, coalesce(ap.ant, false) ant,
    case when ap.cid is not null then ap.val when s.moneda_id = b.cmon then x.abono when b.ciso = 'GTQ' then round(x.abono / coalesce(nullif(s.tipo_cambio, 0), 1), 2) else coalesce(x.aplicado, public.banco_boleta_aplica(s.pendiente, x.abono, b.tc)) end val,
    coalesce(x.abono, ap.pago, case when s.moneda_id = b.cmon then ap.val when b.ciso = 'GTQ' then round(ap.val * coalesce(nullif(s.tipo_cambio, 0), 1), 2) else round(ap.val / coalesce(nullif(b.tc, 0), 1), 2) end) pg,
    -- Pagos posteriores de la misma factura: el saldo que se muestra es el que quedó después de esta boleta.
    case when ap.cid is null then 0 else coalesce((select sum(dd.abono_compra) from public.movimiento_documentos dd join public.movimientos_bancarios mm on mm.id = dd.movimiento_id and mm.estado = 'ACTIVO' where dd.compra_id = x.cid and mm.id is distinct from b.mov and (mm.fecha::timestamp, 1, mm.id) > (ap.f, ap.clase, ap.ord)), 0)
      + coalesce((select sum(q.abono_aplicado) from public.compra_liquidaciones q where q.compra_id = x.cid and q.aplica_saldo and q.abono_aplicado > 0 and (q.fecha, 0, q.id) > (ap.f, ap.clase, ap.ord)), 0)
      + coalesce((select sum(rd.valor) from public.regularizacion_documentos rd join public.regularizaciones_anticipo r on r.id = rd.regularizacion_id and r.estado = 'OPERADA' where rd.compra_id = x.cid and (r.fecha_final::timestamp, 2, r.id) > (ap.f, ap.clase, ap.ord)), 0) end post
  from x join b on b.id = x.bol left join ap on ap.bol = x.bol and ap.cid = x.cid
    left join lateral (select * from public.compras_saldo cs where cs.id = x.cid) s on true left join public.monedas k on k.id = s.moneda_id),
r as (
  select d.lid, d.ord, case when d.sid is null then 'SIN' else 'FAC' end tipo, d.sid, case when d.sid is null then coalesce(nullif(trim(d.numero), ''), 'Sin factura') else d.doc end doc, d.fecha_documento, d.simbolo, d.neto,
    case when d.ya then d.pendiente + d.post + d.val else d.pendiente end antes, d.val, case when d.ya then d.pendiente + d.post else d.pendiente - d.val end despues, d.pg, d.ya, d.ant, coalesce(d.otra, false) otra from d
  -- Lo que no es de facturas: a su cuenta contable, o sin factura.
  union all
  select l.id, 9999999999, case when not l.operada then 'NO' when l.cuenta_id is not null then 'CTA' else 'SIN' end,
    null, case when not l.operada then 'No operada' when l.tipo = 'COMISION' then 'Comisión del banco' when l.tipo = 'IMPUESTO' then 'Impuesto' else 'Sin factura' end, null, null, null, null, null, null, case when l.operada then l.monto - g.v else 0 end, b.mov is not null, false, false
  from l join b on b.id = l.boleta_id cross join lateral (select coalesce(sum(d.pg), 0) v from d where d.lid = l.id) g where not l.operada or l.monto - g.v > 0.005)
select l.boleta_id, l.linea, r.ord, r.tipo, l.operada, l.nombre, coalesce(l.cuenta, l.identificador), l.descripcion, l.monto, l.proveedor_id, l.prov, l.cod, l.cta, r.sid, r.doc, r.fecha_documento, r.simbolo, r.neto, r.antes, r.val, r.despues, r.pg, r.ya, r.ant, r.otra
from r join l on l.id = r.lid order by l.boleta_id, l.linea, r.ord
$f$;
comment on function public.banco_boleta_aplicaciones(bigint[]) is 'Pagos de cada boleta con las facturas que liquidan: saldo antes, lo aplicado y saldo después del pago.';

-- ===================== Cierre con la aplicación en banco =====================
create or replace function public.banco_boleta_pasos_tg() returns trigger
language plpgsql security definer set search_path = '' as $f$
declare c public.banco_boleta_cargas;
begin
  if tg_op = 'INSERT' then
    if new.ruta is not null then select * into c from public.banco_boleta_cargas where ruta = new.ruta and localidad_id = new.localidad_id; end if;
    new.cargada_en := coalesce(c.cargada_en, now()); new.cargada_por := coalesce(c.usuario, new.usuario);
    return new;
  end if;
  if old.cerrada_en is not null and new.cerrada_en is not null and (new.movimiento_id is distinct from old.movimiento_id or new.estado is distinct from old.estado or new.lote is distinct from old.lote) then
    raise exception 'La boleta del lote % está cerrada: reábrela primero.', old.lote;
  end if;
  if new.movimiento_id is distinct from old.movimiento_id then
    if new.movimiento_id is null then new.contabilizada_en := null; new.contabilizada_por := null; new.aplicada_en := null;
    else
      new.contabilizada_en := now(); new.contabilizada_por := public.banco_boleta_quien();
      if new.verificada_en is null then new.verificada_en := now(); new.verificada_por := new.contabilizada_por; new.verificada_auto := true; end if;
      -- Un pago sin facturas (impuestos, gastos) no tiene nada por liquidar.
      new.aplicada_en := case when (new.nota_propia and public.banco_boleta_sin_liquidar(new.id) = 0)
        or (not new.nota_propia and (exists (select 1 from public.movimiento_documentos d where d.movimiento_id = new.movimiento_id)
          or exists (select 1 from public.movimientos_bancarios m join public.compra_liquidaciones q on q.cuenta_bancaria_id = m.cuenta_bancaria_id and q.nota = m.nota_anterior where m.id = new.movimiento_id and q.aplica_saldo)
          or not exists (select 1 from public.banco_boleta_facturas f join public.banco_boleta_lineas l on l.id = f.linea_id where l.boleta_id = new.id))) then now() end;
      update public.banco_boleta_reversiones set reaplicada_en = now(), reaplicada_por = new.contabilizada_por, reaplicada_movimiento_id = new.movimiento_id where boleta_id = new.id and reaplicada_en is null;
    end if;
  end if;
  -- Aplicada en cuentas por pagar y con su nota ya conciliada con el banco: queda cerrada.
  if new.estado = 'REGISTRADA' and new.movimiento_id is not null and new.aplicada_en is not null and new.cerrada_en is null and (new.movimiento_id is distinct from old.movimiento_id or old.aplicada_en is null)
    and exists (select 1 from public.movimientos_bancarios m where m.id = new.movimiento_id and m.estado = 'ACTIVO' and m.conciliado) then
    new.cerrada_en := now(); new.cerrada_por := public.banco_boleta_quien(); new.cerrada_auto := true;
  end if;
  return new;
end $f$;

-- El cruce del estado de cuenta reconoce las boletas que ya se aplicaron en banco.
create or replace function public.banco_ec_cruzar(p_estado bigint) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare e public.banco_estados_cuenta; l public.banco_ec_lineas; v_mov bigint; v_n integer := 0; v_ini date; v_fin date; v_bol bigint; v_nb integer := 0; r public.banco_boleta_reglas; v_cat bigint;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cruzar estados de cuenta.'; end if;
  select * into e from public.banco_estados_cuenta where id = p_estado for update;
  if e.id is null then raise exception 'El estado de cuenta no existe.'; end if;
  if e.estado = 'APLICADO' then raise exception 'El estado de cuenta ya se aplicó.'; end if;
  v_ini := make_date(e.anio, e.mes, 1); v_fin := (v_ini + interval '1 month - 1 day')::date;
  select c.catalogo_id into v_cat from public.cuentas_bancarias b join public.cuentas c on c.id = b.cuenta_id where b.id = e.cuenta_bancaria_id;
  r := public.banco_boleta_regla(e.localidad_id, v_cat);
  for l in select * from public.banco_ec_lineas where estado_cuenta_id = e.id and estado = 'PENDIENTE' order by linea loop
    select m.id into v_mov from public.movimientos_bancarios m
    where m.cuenta_bancaria_id = e.cuenta_bancaria_id and m.estado = 'ACTIVO'
      -- La boleta aplicada en banco antes de cargar el estado de cuenta también se enlaza con su línea.
      and (not m.conciliado or exists (select 1 from public.banco_boletas b where b.movimiento_id = m.id and b.estado = 'REGISTRADA'))
      and m.valor_cuenta = case when l.debito > 0 then l.debito else l.credito end
      and (case when l.debito > 0 then m.tipo in ('CHEQUE', 'NOTA_DEBITO') else m.tipo in ('DEPOSITO', 'NOTA_CREDITO') end)
      and m.fecha <= v_fin + 5
      and not exists (select 1 from public.banco_ec_lineas x join public.banco_estados_cuenta y on y.id = x.estado_cuenta_id
                      where x.movimiento_id = m.id and y.cuenta_bancaria_id = e.cuenta_bancaria_id)
      and (public.banco_doc_norm(m.numero_documento) = public.banco_doc_norm(l.documento)
           or (m.tipo = 'CHEQUE' and m.fecha <= l.fecha + 3)
           or (m.tipo <> 'CHEQUE' and abs(m.fecha - l.fecha) <= 7))
    order by (public.banco_doc_norm(m.numero_documento) is not distinct from public.banco_doc_norm(l.documento)) desc, abs(m.fecha - l.fecha), m.id
    limit 1;
    if v_mov is not null then
      update public.banco_ec_lineas set movimiento_id = v_mov, estado = 'ENLAZADA', automatica = true,
        boleta_id = coalesce((select b.id from public.banco_boletas b where b.movimiento_id = v_mov and b.estado = 'REGISTRADA' limit 1), boleta_id) where id = l.id;
      v_n := v_n + 1;
      continue;
    end if;
    -- Débito sin documento en el sistema: la boleta de pago del mismo valor todavía sin contabilizar.
    if l.debito > 0 then
      select b.id into v_bol from public.banco_boletas b
      where b.cuenta_bancaria_id = e.cuenta_bancaria_id and b.estado = 'REGISTRADA' and b.valor = l.debito and abs(b.fecha - l.fecha) <= 7
        and not exists (select 1 from public.movimientos_bancarios m where m.id = b.movimiento_id and m.estado = 'ACTIVO')
        and not exists (select 1 from public.banco_ec_lineas x where x.boleta_id = b.id and x.id <> l.id)
      order by (b.id is not distinct from l.boleta_id) desc, abs(b.fecha - l.fecha), b.id limit 1;
      if v_bol is not null then
        update public.banco_ec_lineas set boleta_id = v_bol, tercero_tipo = 'PROVEEDOR' where id = l.id;
        v_nb := v_nb + 1;
        if r.momento <> 'MANUAL' and public.banco_boleta_falta(v_bol) is null then
          begin
            perform public.banco_boleta_contabilizar(v_bol);
            if exists (select 1 from public.banco_ec_lineas where id = l.id and estado = 'ENLAZADA') then v_n := v_n + 1; end if;
          exception when others then null; -- la línea queda por revisar con su boleta señalada
          end;
        end if;
      end if;
    end if;
  end loop;
  return jsonb_build_object('enlazadas', v_n, 'boletas', v_nb,
    'pendientes', (select count(*) from public.banco_ec_lineas where estado_cuenta_id = e.id and estado = 'PENDIENTE'));
end $f$;

-- Aplicación en banco: la nota de débito queda conciliada y la boleta se cierra. p_quitar deshace la aplicación.
create or replace function public.banco_boleta_aplicar_banco(p_boleta bigint, p_fecha date default null, p_quitar boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare b public.banco_boletas; m public.movimientos_bancarios; l public.banco_ec_lineas; v_ec public.banco_estados_cuenta; v_fecha date; v_linea bigint; v_enl boolean := false;
begin
  select * into b from public.banco_boletas where id = p_boleta for update;
  if b.id is null then raise exception 'La boleta no existe.'; end if;
  perform public.banco_boleta_permiso(b.localidad_id);
  select * into m from public.movimientos_bancarios where id = b.movimiento_id and estado = 'ACTIVO' for update;
  if b.estado = 'ANULADA' or m.id is null then raise exception 'La boleta todavía no está contabilizada.'; end if;
  select x.* into l from public.banco_ec_lineas x where x.movimiento_id = m.id order by x.id limit 1;
  if l.id is not null then select * into v_ec from public.banco_estados_cuenta where id = l.estado_cuenta_id; end if;
  if p_quitar then
    if not m.conciliado then raise exception 'La boleta no está aplicada en banco.'; end if;
    if v_ec.estado = 'APLICADO' then raise exception 'El estado de cuenta de %/% ya se aplicó a la conciliación: revierte primero su aplicación.', v_ec.mes, v_ec.anio; end if;
    v_fecha := coalesce(m.fecha_conciliado, m.fecha);
  else
    if m.conciliado then raise exception 'La nota de débito % ya está conciliada.', m.folio; end if;
    if l.id is null then
      -- El débito puede venir en un estado de cuenta que ya está cargado.
      v_linea := public.banco_boleta_buscar_linea(b.id);
      if v_linea is not null then
        update public.banco_ec_lineas set boleta_id = b.id, movimiento_id = m.id, estado = 'ENLAZADA', automatica = true, tercero_tipo = 'PROVEEDOR', liquidacion = null where id = v_linea;
        select * into l from public.banco_ec_lineas where id = v_linea; v_enl := true;
      end if;
    end if;
    v_fecha := coalesce(l.fecha, p_fecha, m.fecha);
    if v_fecha < b.fecha - 7 then raise exception 'La fecha del banco (%) es anterior a la de la boleta (%).', to_char(v_fecha, 'DD/MM/YYYY'), to_char(b.fecha, 'DD/MM/YYYY'); end if;
    if v_fecha > (now() at time zone 'America/Guatemala')::date then raise exception 'La fecha del banco no puede ser posterior a hoy.'; end if;
  end if;
  if public.banco_mes_cerrado(b.localidad_id, v_fecha) or exists (select 1 from public.conciliaciones c where c.cuenta_bancaria_id = m.cuenta_bancaria_id and c.anio = extract(year from v_fecha) and c.mes = extract(month from v_fecha) and c.estado = 'CERRADA') then
    raise exception 'La conciliación de %/% ya está cerrada: reversa su cierre primero.', extract(month from v_fecha), extract(year from v_fecha);
  end if;
  perform set_config('fin.banco', 'si', true);
  update public.movimientos_bancarios set conciliado = not p_quitar, fecha_conciliado = case when not p_quitar then v_fecha end where id = m.id;
  perform set_config('fin.banco', '', true);
  select * into b from public.banco_boletas where id = p_boleta;
  return jsonb_build_object('folio', m.folio, 'fecha', v_fecha, 'enlazada', v_enl, 'cerrada', b.cerrada_en is not null, 'por_liquidar', public.banco_boleta_sin_liquidar(b.id));
end $f$;

revoke all on function public.banco_boleta_aplicaciones(bigint[]), public.banco_boleta_aplicar_banco(bigint, date, boolean) from public, anon;
grant execute on function public.banco_boleta_aplicaciones(bigint[]), public.banco_boleta_aplicar_banco(bigint, date, boolean) to authenticated;
revoke all on function public.banco_boleta_pasos_tg() from public, anon, authenticated;

-- Boletas que ya estaban aplicadas y con su nota conciliada: quedan cerradas (las que alguien reabrió se respetan).
update public.banco_boletas b set cerrada_en = now(), cerrada_por = public.banco_boleta_quien(), cerrada_auto = true
from public.movimientos_bancarios m where m.id = b.movimiento_id and m.estado = 'ACTIVO' and m.conciliado and b.estado = 'REGISTRADA' and b.aplicada_en is not null and b.cerrada_en is null and b.reapertura_motivo is null;

notify pgrst, 'reload schema';
commit;
select 'Script 698 aplicado: aplicación en cuentas por pagar y en banco' as resultado;
