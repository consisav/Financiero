-- 697 · Boletas de pago de cualquier banco (Industrial, G&T, Banrural, BAC…), en quetzales y en dólares.
--   · Tipo de cambio de la boleta: el que se usó en bancos ese día (o el último), y se puede corregir. Una cuenta en dólares ya puede
--     pagar facturas en quetzales: la factura se liquida al cambio de la boleta y la diferencia va al diferencial cambiario.
--   · Pagos sin factura: impuestos (SAT), anticipos, gastos y la comisión del banco llevan su cuenta contable, que se sugiere.
--   · Un documento ya ingresado no se vuelve a procesar: se reconoce por su lote y cuenta o por el archivo, y se avisa si una factura
--     ya se pagó en otra boleta.
--   · Reversión con documento: deshace la nota de débito, la partida, las facturas liquidadas y el enlace con el banco, guarda copia
--     de todo lo que se reversó y la boleta queda lista para corregirla y volver a aplicarla.
--   · No duplica: si en bancos ya hay una nota de débito del mismo valor en esos días, pregunta si es el mismo pago y la enlaza.
-- Se puede ejecutar varias veces: no borra ni cambia lo registrado. Requiere 694, 695 y 696.
begin;

alter table public.banco_boletas add column if not exists tipo_cambio numeric(18,6), add column if not exists banco_documento text,
  add column if not exists nota_enlazar_id bigint references public.movimientos_bancarios (id) on delete set null, add column if not exists nota_nueva boolean not null default false;
alter table public.banco_boletas add column if not exists datos jsonb;
alter table public.banco_boleta_lineas add column if not exists tipo text not null default 'PAGO', add column if not exists cuenta_id bigint references public.cuentas (id);
do $c$ begin if not exists (select 1 from pg_constraint where conname = 'banco_boleta_lineas_tipo') then
  alter table public.banco_boleta_lineas add constraint banco_boleta_lineas_tipo check (tipo in ('PAGO', 'IMPUESTO', 'COMISION')); end if; end $c$;
alter table public.banco_boleta_facturas add column if not exists aplicado numeric(18,2);
comment on column public.banco_boleta_facturas.aplicado is 'Valor que liquida en la moneda de la factura cuando la cuenta bancaria es de otra moneda.';
alter table public.banco_boleta_cuentas alter column proveedor_id drop not null, add column if not exists cuenta_id bigint references public.cuentas (id);
alter table public.banco_boleta_reglas add column if not exists cuenta_comision_id bigint references public.cuentas (id), add column if not exists cuenta_dif_ganado_id bigint references public.cuentas (id), add column if not exists cuenta_dif_perdido_id bigint references public.cuentas (id);

-- Tipo de cambio para una fecha: el de los documentos bancarios de la empresa (primero notas de débito) o el del catálogo.
create or replace function public.banco_boleta_cambio(p_loc bigint, p_moneda bigint, p_fecha date) returns jsonb
language plpgsql stable security definer set search_path = '' as $f$
declare x record; v_f date := coalesce(p_fecha, current_date);
begin
  if not public.usuario_activo() or not coalesce(public.hos_org_mia((select organizacion_id from public.localidades where id = p_loc)), false) then raise exception 'Sin acceso a la empresa.'; end if;
  if (select iso from public.monedas where id = p_moneda) = 'GTQ' then return jsonb_build_object('cambio', 1); end if;
  select m.tipo_cambio, m.fecha into x from public.movimientos_bancarios m
  where m.localidad_id = p_loc and m.moneda_id = p_moneda and m.estado = 'ACTIVO' and m.tipo_cambio > 1 and m.fecha between v_f - 31 and v_f
  order by m.fecha desc, (m.tipo = 'NOTA_DEBITO') desc, m.id desc limit 1;
  if x.tipo_cambio is not null then return jsonb_build_object('cambio', x.tipo_cambio, 'fecha', x.fecha, 'origen', 'BANCOS'); end if;
  select t.valor_venta, t.fecha::date fecha into x from public.tipos_cambio t where t.moneda_id = p_moneda and t.fecha::date <= v_f and t.valor_venta > 0 order by t.fecha desc limit 1;
  if x.valor_venta is null then return jsonb_build_object('cambio', null); end if;
  return jsonb_build_object('cambio', x.valor_venta, 'fecha', x.fecha, 'origen', 'CATALOGO');
end $f$;

-- Valor que liquida un abono de otra moneda: si queda a menos del 2 % del saldo, liquida la factura completa (diferencial cambiario).
create or replace function public.banco_boleta_aplica(p_pendiente numeric, p_abono numeric, p_cambio numeric) returns numeric
language sql immutable set search_path = '' as $f$
  select case when p_pendiente > 0 and abs(round(p_abono * p_cambio, 2) - p_pendiente) <= p_pendiente * 0.02 then p_pendiente else round(p_abono * p_cambio, 2) end
$f$;

create or replace function public.banco_boleta_regla(p_loc bigint, p_catalogo bigint) returns public.banco_boleta_reglas
language plpgsql stable security definer set search_path = '' as $f$
declare r public.banco_boleta_reglas; v_gen bigint;
begin
  select * into r from public.banco_boleta_reglas where localidad_id = p_loc;
  if r.localidad_id is null then r.localidad_id := p_loc; r.momento := 'REGISTRAR'; end if;
  if r.cuenta_bienes_id is null or r.cuenta_servicios_id is null then
    select c.id into v_gen from public.cuentas c where c.catalogo_id = p_catalogo and c.vigente and upper(c.nombre) = 'PROVEEDORES LOCALES'
      and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = c.id) order by c.codigo limit 1;
    r.cuenta_bienes_id := coalesce(r.cuenta_bienes_id, (select c.id from public.cuentas c where c.catalogo_id = p_catalogo and c.vigente and upper(c.nombre) = 'CXP DE BIENES' order by c.codigo limit 1), v_gen);
    r.cuenta_servicios_id := coalesce(r.cuenta_servicios_id, (select c.id from public.cuentas c where c.catalogo_id = p_catalogo and c.vigente and upper(c.nombre) = 'CXP DE SERVICIOS' order by c.codigo limit 1), v_gen);
  end if;
  r.cuenta_comision_id := coalesce(r.cuenta_comision_id, (select c.id from public.cuentas c where c.catalogo_id = p_catalogo and c.vigente and c.nombre ~* 'comisi[oó]n(es)?\s+(de\s+)?banc'
    and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = c.id) order by c.codigo limit 1));
  r.cuenta_dif_ganado_id := coalesce(r.cuenta_dif_ganado_id, (select c.id from public.cuentas c where c.catalogo_id = p_catalogo and c.vigente and c.nombre ~* 'diferencia(l|s)?\s+(de\s+)?cambi' and c.nombre !~* '^\s*(GF|GASTO|P[EÉ]RDIDA)'
    and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = c.id) order by (c.nombre ~* '^\s*(IF|INGRESO|GANANCIA)') desc, c.codigo limit 1));
  r.cuenta_dif_perdido_id := coalesce(r.cuenta_dif_perdido_id, (select c.id from public.cuentas c where c.catalogo_id = p_catalogo and c.vigente and c.nombre ~* 'diferencia(l|s)?\s+(de\s+)?cambi' and c.nombre !~* '^\s*(IF|INGRESO|GANANCIA)'
    and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = c.id) order by (c.nombre ~* '^\s*(GF|GASTO|P[EÉ]RDIDA)') desc, c.codigo limit 1));
  return r;
end $f$;

create or replace function public.banco_boleta_reglas_otras(p_loc bigint, p jsonb) returns void
language plpgsql security definer set search_path = '' as $f$
declare v bigint[] := array[nullif(p ->> 'cuenta_comision_id', '')::bigint, nullif(p ->> 'cuenta_dif_ganado_id', '')::bigint, nullif(p ->> 'cuenta_dif_perdido_id', '')::bigint];
begin
  perform public.banco_boleta_permiso(p_loc);
  if exists (select 1 from unnest(v) u(id) where id is not null and (not exists (select 1 from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id where c.id = u.id and k.localidad_id = p_loc)
       or exists (select 1 from public.cuentas h where h.cuenta_mayor_id = u.id))) then raise exception 'Elige cuentas contables de movimiento de la empresa.'; end if;
  insert into public.banco_boleta_reglas (localidad_id, cuenta_comision_id, cuenta_dif_ganado_id, cuenta_dif_perdido_id) values (p_loc, v[1], v[2], v[3])
  on conflict (localidad_id) do update set cuenta_comision_id = excluded.cuenta_comision_id, cuenta_dif_ganado_id = excluded.cuenta_dif_ganado_id, cuenta_dif_perdido_id = excluded.cuenta_dif_perdido_id;
end $f$;

-- Cuenta contable que se sugiere para un pago sin factura: la del pago anterior del mismo valor (impuestos) o la última del proveedor.
create or replace function public.banco_boleta_sugerir(p_loc bigint, p_cuenta_bancaria bigint, p_prov bigint, p_monto numeric, p_tipo text) returns jsonb
language plpgsql stable security definer set search_path = '' as $f$
declare r public.banco_boleta_reglas; v_cat bigint; x record;
begin
  if not public.usuario_activo() or not coalesce(public.hos_org_mia((select organizacion_id from public.localidades where id = p_loc)), false) then raise exception 'Sin acceso a la empresa.'; end if;
  select c.catalogo_id into v_cat from public.cuentas_bancarias b join public.cuentas c on c.id = b.cuenta_id where b.id = p_cuenta_bancaria and b.localidad_id = p_loc;
  if v_cat is null then return null; end if;
  r := public.banco_boleta_regla(p_loc, v_cat);
  if p_tipo = 'COMISION' then return case when r.cuenta_comision_id is null then null else jsonb_build_object('cuenta_id', r.cuenta_comision_id, 'via', 'Comisión según las reglas') end; end if;
  if p_tipo = 'IMPUESTO' then
    select l.cuenta_id, m.folio into x from public.movimientos_bancarios m join public.movimiento_lineas l on l.movimiento_id = m.id and l.debe = m.valor_ml join public.cuentas c on c.id = l.cuenta_id and c.catalogo_id = v_cat
    where m.localidad_id = p_loc and m.estado = 'ACTIVO' and m.tipo in ('NOTA_DEBITO', 'CHEQUE') and m.valor = p_monto order by m.fecha desc, m.id desc limit 1;
    if x.cuenta_id is not null then return jsonb_build_object('cuenta_id', x.cuenta_id, 'via', format('Como la nota %s del mismo valor', x.folio)); end if;
    return null;
  end if;
  if p_prov is not null then
    select l.cuenta_id, m.folio into x from public.movimientos_bancarios m join public.movimiento_lineas l on l.movimiento_id = m.id and l.debe > 0 join public.cuentas c on c.id = l.cuenta_id and c.catalogo_id = v_cat
    where m.localidad_id = p_loc and m.estado = 'ACTIVO' and m.tipo in ('NOTA_DEBITO', 'CHEQUE') and m.tercero_codigo = (select codigo::text from public.proveedores where id = p_prov)
      and l.cuenta_id is distinct from r.cuenta_bienes_id and l.cuenta_id is distinct from r.cuenta_servicios_id and l.cuenta_id is distinct from r.cuenta_comision_id and l.cuenta_id is distinct from r.cuenta_dif_perdido_id
    order by m.fecha desc, m.id desc, l.debe desc limit 1;
    if x.cuenta_id is not null then return jsonb_build_object('cuenta_id', x.cuenta_id, 'via', format('Como la nota %s del proveedor', x.folio)); end if;
  end if;
  return null;
end $f$;

-- Notas de débito que podrían ser el mismo pago: mismo valor, hasta 5 días de diferencia y sin otra boleta.
create or replace function public.banco_boleta_notas(p_loc bigint, p_cuentas bigint[], p_valor numeric, p_fecha date) returns jsonb
language plpgsql stable security definer set search_path = '' as $f$
begin
  if not public.usuario_activo() or not coalesce(public.hos_org_mia((select organizacion_id from public.localidades where id = p_loc)), false) then raise exception 'Sin acceso a la empresa.'; end if;
  return (select coalesce(jsonb_agg(z order by z.dif, z.id), '[]'::jsonb) from (
    select m.id, m.folio, m.fecha, m.numero_documento, m.cuenta_bancaria_id, m.tercero_nombre, m.descripcion, m.conciliado, m.tipo_cambio, abs(m.fecha - p_fecha) dif from public.movimientos_bancarios m
    where m.localidad_id = p_loc and m.cuenta_bancaria_id = any (p_cuentas) and m.tipo = 'NOTA_DEBITO' and m.estado = 'ACTIVO' and m.valor_cuenta = p_valor and abs(m.fecha - p_fecha) <= 5
      and not exists (select 1 from public.banco_boletas o where o.movimiento_id = m.id and o.estado = 'REGISTRADA') order by abs(m.fecha - p_fecha), m.id limit 5) z);
end $f$;

create or replace function public.banco_boleta_nota(p_boleta bigint, p_mov bigint) returns void
language plpgsql security definer set search_path = '' as $f$
declare b public.banco_boletas;
begin
  select * into b from public.banco_boletas where id = p_boleta for update;
  if b.id is null then raise exception 'La boleta no existe.'; end if;
  perform public.banco_boleta_permiso(b.localidad_id);
  if b.movimiento_id is not null then raise exception 'La boleta del lote % ya está contabilizada.', b.lote; end if;
  if p_mov is not null and not exists (select 1 from public.movimientos_bancarios m where m.id = p_mov and m.cuenta_bancaria_id = b.cuenta_bancaria_id and m.tipo = 'NOTA_DEBITO' and m.estado = 'ACTIVO' and m.valor_cuenta = b.valor) then
    raise exception 'La nota de débito no es de la misma cuenta y valor que la boleta.'; end if;
  update public.banco_boletas set nota_enlazar_id = p_mov, nota_nueva = p_mov is null where id = b.id;
end $f$;

-- Asiento de una boleta. p_det: [{proveedor_id, compra_id, numero, abono, cuenta_id, concepto, aplicado}] en la moneda de la cuenta; el asiento sale en quetzales.
-- Con cuenta_id el valor va a esa cuenta (impuesto, anticipo, gasto o comisión). Factura: su cuenta por pagar o la de las reglas.
create or replace function public.banco_boleta_asiento(p_loc bigint, p_cuenta_bancaria bigint, p_det jsonb, p_tipo_cambio numeric default 1) returns jsonb
language plpgsql stable security definer set search_path = '' as $f$
declare cb public.cuentas_bancarias; r public.banco_boleta_reglas; v_cat bigint; v_tc numeric := p_tipo_cambio; v_gtq boolean; v_q bigint; v_ls jsonb; v_debe numeric; v_tot numeric; v_dif numeric; v_i integer; v_err text; v_bancoc record; v_c record; v_prov boolean;
begin
  if not public.usuario_activo() or not coalesce(public.hos_org_mia((select organizacion_id from public.localidades where id = p_loc)), false) then raise exception 'Sin acceso a la empresa.'; end if;
  select * into cb from public.cuentas_bancarias where id = p_cuenta_bancaria and localidad_id = p_loc;
  if cb.id is null then raise exception 'La cuenta bancaria no es de la empresa.'; end if;
  if cb.cuenta_id is null then return jsonb_build_object('lineas', '[]'::jsonb, 'error', format('La cuenta bancaria %s no tiene cuenta contable: defínela en Bancos · Cuentas bancarias.', cb.numero)); end if;
  select c.catalogo_id, c.codigo, c.nombre into v_bancoc from public.cuentas c where c.id = cb.cuenta_id; v_cat := v_bancoc.catalogo_id;
  select id into v_q from public.monedas where iso = 'GTQ' limit 1; v_gtq := cb.moneda_id = v_q;
  if v_gtq then v_tc := 1; elsif coalesce(v_tc, 0) <= 0 or v_tc = 1 then v_tc := (public.banco_boleta_cambio(p_loc, cb.moneda_id, current_date) ->> 'cambio')::numeric; end if;
  if v_tc is null then return jsonb_build_object('lineas', '[]'::jsonb, 'error', 'No hay tipo de cambio: escríbelo en la boleta.'); end if;
  r := public.banco_boleta_regla(p_loc, v_cat);
  with d as (
    select o, nullif(x ->> 'proveedor_id', '')::bigint prov, nullif(x ->> 'compra_id', '')::bigint comp, nullif(trim(x ->> 'numero'), '') num, round((x ->> 'abono')::numeric, 2) abono,
      nullif(x ->> 'cuenta_id', '')::bigint fija, nullif(trim(x ->> 'concepto'), '') con, nullif(x ->> 'aplicado', '')::numeric aplicado
    from jsonb_array_elements(coalesce(p_det, '[]'::jsonb)) with ordinality j(x, o) where coalesce((x ->> 'abono')::numeric, 0) > 0),
  c as (
    select d.*, coalesce(p.nombre_comercial, p.nombre_fiscal, case when d.fija is null then 'Sin proveedor' end) nom,
      case when d.fija is not null then d.fija
        when d.comp is not null then coalesce(k.cuenta_pagar_id, case when upper(coalesce(k.clasificacion, '')) ~ '^(BIENES|COMBUSTIBLE)' then r.cuenta_bienes_id else r.cuenta_servicios_id end)
        else coalesce(r.cuenta_sin_factura_id,
          (select l.cuenta_id from public.movimientos_bancarios m join public.movimiento_lineas l on l.movimiento_id = m.id and l.debe > 0
            where m.localidad_id = p_loc and m.estado = 'ACTIVO' and m.tipo in ('NOTA_DEBITO', 'CHEQUE') and m.tercero_codigo = p.codigo::text and l.cuenta_id in (r.cuenta_bienes_id, r.cuenta_servicios_id)
            group by l.cuenta_id order by count(*) desc limit 1), r.cuenta_servicios_id) end cta,
      case when v_gtq then d.abono when d.fija is not null or d.comp is null then round(d.abono * v_tc, 2)
        when k.moneda_id = v_q then coalesce(d.aplicado, public.banco_boleta_aplica(s.pendiente, d.abono, v_tc))
        when k.moneda_id = cb.moneda_id and k.tipo_cambio > 1 then round(d.abono * k.tipo_cambio, 2) else round(d.abono * v_tc, 2) end val
    from d left join public.proveedores p on p.id = d.prov left join public.compras k on k.id = d.comp left join public.compras_saldo s on s.id = d.comp and not v_gtq and d.aplicado is null),
  g as (select cta, prov, nom, fija is not null es_fija, case when fija is not null then con end con, min(o) o, sum(val) debe, bool_and(comp is null) libre, string_agg(coalesce(num, 'SIN FACTURA'), ', ' order by o) docs from c group by 1, 2, 3, 4, 5)
  select coalesce(jsonb_agg(jsonb_build_object('cuenta_id', g.cta, 'cuenta', q.codigo, 'nombre', q.nombre, 'proveedor_id', g.prov, 'libre', g.libre,
           'concepto', left(case when g.es_fija then concat_ws(' · ', g.nom, coalesce(g.con, 'SIN FACTURA')) else g.nom || ' · FAC ' || g.docs end, 200), 'debe', g.debe, 'haber', 0) order by g.o), '[]'::jsonb),
         coalesce(sum(g.debe), 0), bool_or(g.prov is not null),
         max(case when g.cta is null then 'Define las cuentas por pagar en las reglas de contabilización.' when q.catalogo_id is distinct from v_cat then 'Una de las cuentas contables no es del catálogo de la cuenta bancaria.' end)
    into v_ls, v_debe, v_prov, v_err from g left join public.cuentas q on q.id = g.cta;
  if v_debe > 0 then
    select round(sum(round((x ->> 'abono')::numeric, 2)) * v_tc, 2) into v_tot from jsonb_array_elements(p_det) x where coalesce((x ->> 'abono')::numeric, 0) > 0;
    v_dif := v_tot - v_debe;
    -- Centavos del redondeo: a un renglón que no liquida facturas. Lo demás es diferencial cambiario.
    select (o - 1)::integer into v_i from jsonb_array_elements(v_ls) with ordinality j(x, o) where (x ->> 'libre')::boolean order by (x ->> 'debe')::numeric desc limit 1;
    if v_dif <> 0 and abs(v_dif) <= 0.05 and v_i is not null then
      v_ls := jsonb_set(v_ls, array[v_i::text, 'debe'], to_jsonb((v_ls -> v_i ->> 'debe')::numeric + v_dif));
    elsif v_dif <> 0 then
      select c.id, c.codigo, c.nombre into v_c from public.cuentas c where c.id = case when v_dif > 0 then r.cuenta_dif_perdido_id else r.cuenta_dif_ganado_id end;
      if v_c.id is null then v_err := coalesce(v_err, 'Define las cuentas de diferencial cambiario en las reglas de contabilización.'); end if;
      v_ls := v_ls || jsonb_build_array(jsonb_build_object('cuenta_id', v_c.id, 'cuenta', v_c.codigo, 'nombre', v_c.nombre, 'concepto', 'DIFERENCIAL CAMBIARIO', 'debe', greatest(v_dif, 0), 'haber', greatest(-v_dif, 0)));
    end if;
    v_ls := v_ls || jsonb_build_array(jsonb_build_object('cuenta_id', cb.cuenta_id, 'cuenta', v_bancoc.codigo, 'nombre', v_bancoc.nombre, 'concepto', case when v_prov then 'PAGO A PROVEEDORES' else 'PAGO' end, 'debe', 0, 'haber', v_tot));
  end if;
  return jsonb_build_object('lineas', v_ls, 'total', v_tot, 'cambio', v_tc, 'diferencial', coalesce(v_dif, 0), 'error', v_err);
end $f$;

-- Facturas de cada pago y, aparte, lo que va a una cuenta contable.
create or replace function public.banco_boleta_detalle(p_boleta bigint) returns jsonb
language sql stable security definer set search_path = '' as $f$
  select coalesce(jsonb_agg(z.j order by z.linea, z.o), '[]'::jsonb) from (
    select l.linea, f.id o, jsonb_build_object('proveedor_id', l.proveedor_id, 'compra_id', f.compra_id, 'numero', f.numero, 'abono', f.abono, 'aplicado', f.aplicado) j
    from public.banco_boleta_lineas l join public.banco_boleta_facturas f on f.linea_id = l.id where l.boleta_id = p_boleta and l.operada
    union all
    select l.linea, 9223372036854775807, jsonb_build_object('proveedor_id', l.proveedor_id, 'cuenta_id', l.cuenta_id, 'concepto', coalesce(l.descripcion, l.nombre), 'abono', l.monto - coalesce(s.v, 0))
    from public.banco_boleta_lineas l left join lateral (select sum(f.abono) v from public.banco_boleta_facturas f where f.linea_id = l.id) s on true
    where l.boleta_id = p_boleta and l.operada and l.cuenta_id is not null and l.monto > coalesce(s.v, 0)) z;
$f$;

create or replace function public.banco_boleta_falta(p_boleta bigint, p_minimo boolean default false) returns text
language plpgsql stable security definer set search_path = '' as $f$
declare v text;
begin
  select string_agg(coalesce(l.nombre, 'línea ' || l.linea), ', ' order by l.linea) into v from public.banco_boleta_lineas l where l.boleta_id = p_boleta and l.operada and l.proveedor_id is null
    and (l.cuenta_id is null or exists (select 1 from public.banco_boleta_facturas f where f.linea_id = l.id));
  if v is not null then return 'Falta elegir el proveedor o la cuenta contable de: ' || v || '.'; end if;
  select string_agg(coalesce(l.nombre, 'línea ' || l.linea), ', ' order by l.linea) into v from public.banco_boleta_lineas l left join lateral (select coalesce(sum(f.abono), 0) v from public.banco_boleta_facturas f where f.linea_id = l.id) s on true
    where l.boleta_id = p_boleta and l.operada and (s.v > l.monto or (s.v < l.monto and l.cuenta_id is null));
  if v is not null then return 'Las facturas no suman lo pagado a: ' || v || '.'; end if;
  if p_minimo or coalesce((select r.sin_registrar from public.banco_boletas b join public.banco_boleta_reglas r on r.localidad_id = b.localidad_id where b.id = p_boleta), true) then return null; end if;
  select string_agg(distinct coalesce(l.nombre, '') || coalesce(' (' || f.numero || ')', ''), ', ') into v from public.banco_boleta_lineas l join public.banco_boleta_facturas f on f.linea_id = l.id
    where l.boleta_id = p_boleta and l.operada and f.compra_id is null;
  if v is not null then return 'Hay facturas sin registrar en compras: ' || v || '.'; end if;
  return null;
end $f$;

create or replace function public.banco_boleta_buscar_linea(p_boleta bigint) returns bigint
language sql stable security definer set search_path = '' as $f$
  select l.id from public.banco_boletas b
    join public.banco_estados_cuenta e on e.cuenta_bancaria_id = b.cuenta_bancaria_id and e.estado <> 'APLICADO'
    join public.banco_ec_lineas l on l.estado_cuenta_id = e.id and l.estado = 'PENDIENTE' and l.debito = b.valor and abs(l.fecha - b.fecha) <= 7 and (l.boleta_id is null or l.boleta_id = b.id)
  where b.id = p_boleta and b.estado = 'REGISTRADA' and b.valor > 0
  order by (l.boleta_id is not distinct from b.id) desc, (public.banco_doc_norm(l.documento) in (public.banco_doc_norm(b.lote), public.banco_doc_norm(b.banco_documento))) desc nulls last,
    (upper(coalesce(l.descripcion, '')) like '%PROVEEDOR%') desc, abs(l.fecha - b.fecha), l.linea limit 1;
$f$;

create or replace function public.banco_boleta_contabilizar(p_boleta bigint, p_forzar boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare b public.banco_boletas; cb public.cuentas_bancarias; v_falta text; v_a jsonb; v_id bigint; v_folio integer; v_part text; v_pid bigint; v_tc numeric := 1; v_np integer; v_prov public.proveedores; v_linea bigint; v_docs text; v_ya boolean := false; x record; v_gtq boolean; v_q bigint; v_ap numeric; v_sim jsonb; v_con text;
begin
  select * into b from public.banco_boletas where id = p_boleta for update;
  if b.id is null then raise exception 'La boleta no existe.'; end if;
  perform public.banco_boleta_permiso(b.localidad_id);
  if b.estado = 'ANULADA' then raise exception 'La boleta del lote % está anulada.', b.lote; end if;
  if b.movimiento_id is not null and exists (select 1 from public.movimientos_bancarios where id = b.movimiento_id and estado = 'ACTIVO') then raise exception 'La boleta del lote % ya está contabilizada.', b.lote; end if;
  if b.valor <= 0 then raise exception 'La boleta no tiene pagos operados por el banco.'; end if;
  select * into cb from public.cuentas_bancarias where id = b.cuenta_bancaria_id;

  -- Si la nota de débito ya está en bancos (la que se eligió o la del mismo número), se enlaza: no se duplica el pago.
  select m.id, m.folio into v_id, v_folio from public.movimientos_bancarios m where m.id = b.nota_enlazar_id and m.cuenta_bancaria_id = cb.id and m.tipo = 'NOTA_DEBITO' and m.estado = 'ACTIVO' and m.valor_cuenta = b.valor
    and not exists (select 1 from public.banco_boletas o where o.movimiento_id = m.id and o.id <> b.id);
  if v_id is null then select m.id, m.folio into v_id, v_folio from public.movimientos_bancarios m
    where m.cuenta_bancaria_id = cb.id and m.tipo = 'NOTA_DEBITO' and m.estado = 'ACTIVO' and m.valor_cuenta = b.valor and abs(m.fecha - b.fecha) <= 7
      and public.banco_doc_norm(m.numero_documento) in (public.banco_doc_norm(b.lote), public.banco_doc_norm(b.banco_documento))
      and not exists (select 1 from public.banco_boletas o where o.movimiento_id = m.id and o.id <> b.id) order by abs(m.fecha - b.fecha), m.id limit 1; end if;
  if v_id is null and not b.nota_nueva then
    v_sim := public.banco_boleta_notas(b.localidad_id, array[cb.id], b.valor, b.fecha) -> 0;
    if v_sim is not null then raise exception 'Ya hay una nota de débito del mismo valor: folio % del % (doc. %). Indica si es este mismo pago.', v_sim ->> 'folio', to_char((v_sim ->> 'fecha')::date, 'DD/MM/YYYY'), coalesce(v_sim ->> 'numero_documento', '—'); end if;
  end if;
  if v_id is not null then
    v_ya := true;
  else
    v_falta := public.banco_boleta_falta(b.id, p_forzar);
    if v_falta is not null then raise exception '%', v_falta; end if;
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
    select case when b.datos ->> 'formato' = 'IGSS' then 'PAGO PLANILLA IGSS' when bool_and(l.tipo = 'IMPUESTO') then 'PAGO DE IMPUESTOS' when v_np > 0 then 'PAGO A PROVEEDORES' else 'PAGO' end, string_agg(coalesce(l.descripcion, l.nombre), ', ' order by l.linea) filter (where l.cuenta_id is not null and l.tipo <> 'COMISION')
      into v_con, v_part from public.banco_boleta_lineas l where l.boleta_id = b.id and l.operada and l.tipo <> 'COMISION';
    v_docs := concat_ws(' · ', 'FAC ' || v_docs, v_part); v_part := null;
    if v_np = 0 then v_prov.nombre_comercial := (select max(l.nombre) from public.banco_boleta_lineas l where l.boleta_id = b.id and l.operada and l.tipo <> 'COMISION'); end if;
    perform set_config('fin.banco', 'si', true);
    insert into public.movimientos_bancarios (organizacion_id, localidad_id, cuenta_bancaria_id, tipo, numero_documento, fecha, moneda_id, tipo_cambio, valor, descripcion, tipo_tercero, tercero_codigo, tercero_nombre, tipo_operacion, deposito_por)
    values (b.organizacion_id, b.localidad_id, cb.id, 'NOTA_DEBITO', b.lote, b.fecha, cb.moneda_id, v_tc, b.valor, left(v_con || ' LOTE ' || b.lote || coalesce(' · ' || nullif(v_docs, ''), ''), 300), case when v_np > 0 then 'PROVEEDOR SERVICIOS' else 'OTRO' end,
            v_prov.codigo::text, coalesce(v_prov.nombre_comercial, 'VARIOS PROVEEDORES'), case when v_np > 0 then 'PAGO A PROVEEDORES' end, coalesce(v_prov.nombre_comercial, 'VARIOS PROVEEDORES'))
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
    select v_id, o, (z ->> 'cuenta_id')::bigint, (z ->> 'debe')::numeric, (z ->> 'haber')::numeric from jsonb_array_elements(v_a -> 'lineas') with ordinality j(z, o);
    v_part := public.procesar_movimiento_bancario(v_id, 'PARTIDA') ->> 'partida';
    -- La partida dice de qué proveedor y facturas es cada línea.
    select partida_id into v_pid from public.movimientos_bancarios where id = v_id;
    update public.partida_lineas pl set concepto = left('LOTE ' || b.lote || ' · ' || (z ->> 'concepto'), 200) from jsonb_array_elements(v_a -> 'lineas') with ordinality j(z, o) where pl.partida_id = v_pid and pl.linea = o;
    perform set_config('fin.banco', '', true);
  end if;
  update public.banco_boletas set movimiento_id = v_id, nota_propia = not v_ya, tipo_cambio = case when v_ya then tipo_cambio when v_tc <> 1 then v_tc end where id = b.id;
  v_linea := public.banco_boleta_buscar_linea(b.id);
  if v_linea is not null and not exists (select 1 from public.banco_ec_lineas where movimiento_id = v_id) then
    update public.banco_ec_lineas set boleta_id = b.id, movimiento_id = v_id, estado = 'ENLAZADA', automatica = true, tercero_tipo = 'PROVEEDOR', liquidacion = null where id = v_linea;
  else v_linea := null; end if;
  return jsonb_build_object('movimiento_id', v_id, 'folio', v_folio, 'partida', coalesce(v_part, (select p.mes || '-' || p.numero from public.partidas p join public.movimientos_bancarios m on m.partida_id = p.id where m.id = v_id)), 'existente', v_ya, 'cuadrada', v_linea is not null);
end $f$;

create or replace function public.banco_boleta_guardar(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $f$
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
    update public.banco_boletas set cuenta_bancaria_id = v_cb.id, lote = trim(p ->> 'lote'), fecha = (p ->> 'fecha')::date, monto_total = v_tot, valor = v_ok, observaciones = nullif(trim(p ->> 'observaciones'), ''), tipo_cambio = v_tc,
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
  if v_lin is not null then update public.banco_ec_lineas set boleta_id = v_id, tercero_tipo = 'PROVEEDOR' where id = v_lin; end if;
  r := public.banco_boleta_regla(v_loc, (select catalogo_id from public.cuentas where id = v_cb.cuenta_id));
  v_falta := public.banco_boleta_falta(v_id);
  if r.momento = 'REGISTRAR' or (r.momento = 'CUADRAR' and v_lin is not null) then
    if v_falta is not null then v_aviso := v_falta;
    else
      begin v_c := public.banco_boleta_contabilizar(v_id); exception when others then v_aviso := sqlerrm; end;
    end if;
  end if;
  return jsonb_build_object('id', v_id, 'numero', (select numero from public.banco_boletas where id = v_id), 'contable', v_c, 'aviso', v_aviso, 'linea', v_lin, 'momento', r.momento);
end $f$;

create or replace function public.banco_boleta_vincular_int(p_boleta bigint, p_auto boolean) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare b public.banco_boletas; cb public.cuentas_bancarias; m public.movimientos_bancarios; x record; c record; v_gtq boolean; v_resta numeric; v_ab numeric; v_pend numeric; v_num text; v_quedan text[]; v_n integer := 0; v_val numeric := 0; v_doc bigint; v_a jsonb; v_dif boolean := false; v_aviso text; v_q bigint; v_tc numeric := 1; v_apl numeric;
begin
  select * into b from public.banco_boletas where id = p_boleta for update;
  if b.id is null or b.estado <> 'REGISTRADA' then return jsonb_build_object('facturas', 0, 'valor', 0); end if;
  select * into m from public.movimientos_bancarios where id = b.movimiento_id and estado = 'ACTIVO';
  if m.id is not null and not b.nota_propia then return jsonb_build_object('facturas', 0, 'valor', 0, 'aviso', format('La nota de débito %s se registró aparte: liquida sus facturas en la nota.', m.folio)); end if;
  select * into cb from public.cuentas_bancarias where id = b.cuenta_bancaria_id;
  select id into v_q from public.monedas where iso = 'GTQ' limit 1; v_gtq := cb.moneda_id = v_q;
  if not v_gtq then v_tc := coalesce(m.tipo_cambio, b.tipo_cambio, (public.banco_boleta_cambio(b.localidad_id, cb.moneda_id, b.fecha) ->> 'cambio')::numeric); end if;
  begin
    for x in select f.id, f.linea_id, f.numero, f.abono, l.proveedor_id, p.codigo, coalesce(p.nombre_comercial, p.nombre_fiscal) nombre from public.banco_boleta_facturas f join public.banco_boleta_lineas l on l.id = f.linea_id join public.proveedores p on p.id = l.proveedor_id
             where l.boleta_id = b.id and l.operada and f.compra_id is null and nullif(trim(f.numero), '') is not null order by l.linea, f.id loop
      v_resta := x.abono; v_quedan := '{}';
      v_doc := null;
      if m.id is not null then
        select d.id into v_doc from public.movimiento_documentos d where d.movimiento_id = m.id and d.compra_id is null and d.numero = x.numero and d.abono = x.abono and d.tercero is not distinct from x.codigo::text order by d.id limit 1;
        if v_doc is null then continue; end if;
      end if;
      foreach v_num in array regexp_split_to_array(trim(x.numero), '\s*,\s*') loop
        select s.* into c from public.compras_saldo s where s.localidad_id = b.localidad_id and s.estado = 'ACTIVA' and s.documento = v_num and s.pendiente > 0
          and (s.proveedor_id = x.proveedor_id or (s.proveedor_id is null and s.proveedor_codigo::text = x.codigo::text))
          and not exists (select 1 from public.banco_boleta_facturas o join public.banco_boleta_lineas ol on ol.id = o.linea_id where ol.boleta_id = b.id and o.compra_id = s.id)
          order by s.fecha_documento desc, s.id desc limit 1;
        v_pend := case when c.id is null then null when c.moneda_id = cb.moneda_id then c.pendiente when v_gtq then round(c.pendiente * coalesce(nullif(c.tipo_cambio, 0), 1), 2) when c.moneda_id = v_q and v_tc > 0 then round(c.pendiente / v_tc, 2) end;
        v_ab := least(coalesce(v_pend, 0), v_resta); v_apl := null;
        if not v_gtq and c.moneda_id = v_q and v_ab > 0 then
          if public.banco_boleta_aplica(c.pendiente, v_resta, v_tc) = c.pendiente then v_ab := v_resta; end if;
          v_apl := least(public.banco_boleta_aplica(c.pendiente, v_ab, v_tc), c.pendiente);
        end if;
        if v_ab <= 0 then v_quedan := v_quedan || v_num; continue; end if;
        insert into public.banco_boleta_facturas (linea_id, numero, compra_id, abono, aplicado) values (x.linea_id, v_num, c.id, v_ab, v_apl);
        if m.id is not null then
          perform set_config('fin.banco', 'si', true); perform set_config('fin.boleta', 'si', true);
          insert into public.movimiento_documentos (movimiento_id, tipo, serie, numero, tercero, nombre, valor, valor_ml, abono, abono_ml, fecha, estado, compra_id, abono_compra)
          select m.id, 'FACTURA', c.serie, c.documento, x.codigo::text, x.nombre, n.v, round(n.v * m.tipo_cambio, 2), v_ab, round(v_ab * m.tipo_cambio, 2), c.fecha_documento, 'APLICADO', c.id, v_apl
          from (select case when c.moneda_id = cb.moneda_id then c.neto when v_gtq then round(c.neto * c.tipo_cambio, 2) else round(c.neto / v_tc, 2) end v) n;
          perform set_config('fin.banco', '', true); perform set_config('fin.boleta', '', true);
        end if;
        v_resta := v_resta - v_ab; v_n := v_n + 1; v_val := v_val + v_ab;
      end loop;
      if v_resta = x.abono then continue; end if;
      if v_resta > 0 then
        v_num := coalesce(nullif(array_to_string(v_quedan, ', '), ''), 'SIN FACTURA');
        update public.banco_boleta_facturas set abono = v_resta, numero = nullif(v_num, 'SIN FACTURA') where id = x.id;
        if v_doc is not null then update public.movimiento_documentos set numero = v_num, valor = v_resta, valor_ml = round(v_resta * m.tipo_cambio, 2), abono = v_resta, abono_ml = round(v_resta * m.tipo_cambio, 2) where id = v_doc; end if;
      else
        delete from public.banco_boleta_facturas where id = x.id;
        if v_doc is not null then delete from public.movimiento_documentos where id = v_doc; end if;
      end if;
    end loop;
    -- La cuenta por pagar de las facturas debe ser la que se cargó en la partida.
    if v_n > 0 and m.id is not null then
      v_a := public.banco_boleta_asiento(b.localidad_id, cb.id, public.banco_boleta_detalle(b.id), m.tipo_cambio);
      select exists (select 1 from (select (z ->> 'cuenta_id')::bigint cta, sum((z ->> 'debe')::numeric) v from jsonb_array_elements(v_a -> 'lineas') z group by 1) a
        full join (select cuenta_id cta, sum(debe) v from public.movimiento_lineas where movimiento_id = m.id group by 1) d using (cta) where abs(coalesce(a.v, 0) - coalesce(d.v, 0)) > 0.02) into v_dif;
      if v_dif then
        v_aviso := format('Lote %s: con las facturas cambia el asiento (otra cuenta por pagar o diferencial cambiario); reversa la boleta y contabilízala de nuevo.', b.lote);
        if p_auto then raise exception using errcode = 'P0695', message = v_aviso; end if;
      end if;
    end if;
  exception when sqlstate 'P0695' then v_n := 0; v_val := 0; v_aviso := format('Lote %s: hay facturas por liquidar que cambian su asiento (otra cuenta por pagar o diferencial cambiario); revísala en Boletas de Pago a Proveedores.', b.lote);
  end;
  -- Con todas sus facturas liquidadas, la boleta queda aplicada en cuentas por pagar (y cerrada si ya se concilió).
  if v_n > 0 and m.id is not null and public.banco_boleta_sin_liquidar(b.id) = 0 then
    update public.banco_boletas set aplicada_en = coalesce(aplicada_en, now()), cerrada_en = case when m.conciliado then coalesce(cerrada_en, now()) else cerrada_en end, cerrada_por = case when m.conciliado then coalesce(cerrada_por, public.banco_boleta_quien()) else cerrada_por end,
      cerrada_auto = cerrada_auto or (m.conciliado and cerrada_en is null) where id = b.id;
  end if;
  return jsonb_build_object('facturas', v_n, 'valor', v_val, 'aviso', v_aviso);
end $f$;

-- Pago desde una cuenta en dólares a una factura en quetzales: solo desde una boleta, que lleva el diferencial cambiario a su asiento.
create or replace function public.validar_abono_compra() returns trigger
language plpgsql security definer set search_path = '' as $f$
declare c public.compras; m public.movimientos_bancarios; v_resta numeric;
begin
  if new.compra_id is null then new.abono_compra := null; return new; end if;
  select * into c from public.compras where id = new.compra_id;
  select * into m from public.movimientos_bancarios where id = new.movimiento_id;
  if c.localidad_id is distinct from m.localidad_id then raise exception 'La compra no es de la localidad del documento bancario.'; end if;
  if c.estado <> 'ACTIVA' then raise exception 'La compra % está anulada.', c.numero; end if;
  if m.tipo not in ('CHEQUE', 'NOTA_DEBITO') then raise exception 'Una compra se paga con un cheque o una transferencia (nota de débito).'; end if;
  v_resta := c.valor_total - c.bonificaciones - c.notas_credito - c.descuentos_nd - public.compra_pagado(c.id, new.id);
  if c.moneda_id = m.moneda_id then
    new.abono_compra := new.abono;
  elsif (select iso from public.monedas where id = m.moneda_id) = 'GTQ' then
    new.abono_compra := round(new.abono / c.tipo_cambio, 2);
    if abs(new.abono_compra - v_resta) <= 0.01 then new.abono_compra := v_resta; end if;
  elsif (select iso from public.monedas where id = c.moneda_id) = 'GTQ' and new.abono_compra > 0
        and ((tg_op = 'INSERT' and current_setting('fin.boleta', true) = 'si') or (tg_op = 'UPDATE' and new.abono_compra is not distinct from old.abono_compra and new.abono = old.abono and new.compra_id = old.compra_id)) then
    null; -- el valor en quetzales lo calculó la boleta con su tipo de cambio
  else
    raise exception 'La compra % es en otra moneda que la cuenta bancaria: págala con la boleta del banco (Boletas de Pago a Proveedores), desde una cuenta en quetzales o en su misma moneda.', c.numero;
  end if;
  if new.abono_compra <= 0 then raise exception 'El abono a la compra % debe ser mayor que cero.', c.numero; end if;
  if new.abono_compra > v_resta then
    raise exception 'El abono a la compra % (%) pasa de su pendiente (%).', c.numero, new.abono_compra, v_resta;
  end if;
  return new;
end $f$;

-- ===================== Documento de reversión =====================
create table if not exists public.banco_boleta_reversiones (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  numero integer not null,
  boleta_id bigint not null references public.banco_boletas (id),
  movimiento_id bigint, partida_id bigint,
  nota_anulada boolean not null,
  motivo text not null check (length(trim(motivo)) > 0),
  datos jsonb not null,
  usuario text, reversada_en timestamptz not null default now(),
  reaplicada_en timestamptz, reaplicada_por text, reaplicada_movimiento_id bigint,
  unique (localidad_id, numero)
);
create index if not exists banco_boleta_reversiones_boleta on public.banco_boleta_reversiones (boleta_id);
comment on table public.banco_boleta_reversiones is 'Documento de cada reversión de una boleta de pago, con copia de todo lo que se deshizo. No se modifica ni se borra.';
alter table public.banco_boleta_reversiones enable row level security;
drop policy if exists banco_boleta_reversiones_ver on public.banco_boleta_reversiones;
create policy banco_boleta_reversiones_ver on public.banco_boleta_reversiones for select to authenticated using (public.usuario_activo() and public.hos_org_mia(organizacion_id));
revoke all on public.banco_boleta_reversiones from anon, authenticated;
grant select on public.banco_boleta_reversiones to authenticated;

-- Todo lo que registró la boleta: nota de débito, partida, facturas liquidadas y línea del estado de cuenta. «impide»: por qué no se puede reversar.
create or replace function public.banco_boleta_rastro(p_boleta bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $f$
declare b public.banco_boletas; m public.movimientos_bancarios; v_p public.partidas; v_impide text;
begin
  select * into b from public.banco_boletas where id = p_boleta;
  if b.id is null or not public.usuario_activo() or not coalesce(public.hos_org_mia(b.organizacion_id), false) then raise exception 'La boleta no existe.'; end if;
  select * into m from public.movimientos_bancarios where id = b.movimiento_id;
  if m.id is null then return jsonb_build_object('impide', 'La boleta no está contabilizada.'); end if;
  select * into v_p from public.partidas where id = m.partida_id;
  v_impide := case when b.nota_propia and m.conciliado and m.estado = 'ACTIVO' then format('La nota de débito %s ya está conciliada: revierte primero la aplicación del estado de cuenta.', m.folio)
    when b.nota_propia and v_p.definitiva and v_p.estado = 'VIGENTE' then format('La partida %s-%s ya es definitiva: no se puede anular.', v_p.mes, v_p.numero) end;
  return jsonb_build_object('impide', v_impide, 'propia', b.nota_propia, 'lote', b.lote, 'boleta', b.numero, 'fecha', b.fecha, 'archivo', b.archivo, 'cerrada', b.cerrada_en is not null,
    'cuenta', (select jsonb_build_object('banco', k.nombre, 'numero', c.numero, 'nombre', c.nombre, 'simbolo', x.simbolo, 'iso', x.iso) from public.cuentas_bancarias c left join public.bancos k on k.id = c.banco_id left join public.monedas x on x.id = c.moneda_id where c.id = b.cuenta_bancaria_id),
    'nota', jsonb_build_object('id', m.id, 'folio', m.folio, 'documento', m.numero_documento, 'fecha', m.fecha, 'valor', m.valor, 'tipo_cambio', m.tipo_cambio, 'descripcion', m.descripcion, 'usuario', b.contabilizada_por, 'en', b.contabilizada_en),
    'partida', case when v_p.id is not null then jsonb_build_object('id', v_p.id, 'mes', v_p.mes, 'anio', v_p.anio, 'numero', v_p.numero,
      'lineas', (select coalesce(jsonb_agg(jsonb_build_object('cuenta', c.codigo, 'nombre', c.nombre, 'concepto', l.concepto, 'debe', l.debe, 'haber', l.haber) order by l.linea), '[]'::jsonb) from public.partida_lineas l join public.cuentas c on c.id = l.cuenta_id where l.partida_id = v_p.id)) end,
    'facturas', (select coalesce(jsonb_agg(jsonb_build_object('compra_id', d.compra_id, 'proveedor', d.nombre, 'codigo', d.tercero, 'documento', concat_ws('-', nullif(d.serie, ''), d.numero), 'fecha', d.fecha, 'pagado', d.abono,
        'liquidado', d.abono_compra, 'simbolo', x.simbolo, 'saldo_con', s.pendiente, 'saldo_sin', s.pendiente + d.abono_compra) order by d.id), '[]'::jsonb)
      from public.movimiento_documentos d left join public.compras_saldo s on s.id = d.compra_id left join public.monedas x on x.id = s.moneda_id where d.movimiento_id = m.id),
    'banco', (select jsonb_build_object('id', l.id, 'fecha', l.fecha, 'documento', l.documento, 'valor', l.debito) from public.banco_ec_lineas l where l.movimiento_id = m.id limit 1));
end $f$;

-- Reversa la contabilización completa y deja su documento; la boleta queda registrada para corregirla y volver a aplicarla.
create or replace function public.banco_boleta_reversar(p_boleta bigint, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare b public.banco_boletas; m public.movimientos_bancarios; v_d jsonb; v_num integer; v_id bigint;
begin
  select * into b from public.banco_boletas where id = p_boleta for update;
  if b.id is null then raise exception 'La boleta no existe.'; end if;
  perform public.banco_boleta_permiso(b.localidad_id);
  if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  select * into m from public.movimientos_bancarios where id = b.movimiento_id for update;
  v_d := public.banco_boleta_rastro(b.id);
  if v_d ->> 'impide' is not null then raise exception '%', v_d ->> 'impide'; end if;
  if b.cerrada_en is not null then
    update public.banco_boletas set cerrada_en = null, cerrada_por = null, cerrada_auto = false, reapertura_motivo = left('REVERSIÓN: ' || trim(p_motivo), 300) where id = b.id;
  end if;
  -- Una nota que ya existía sigue en bancos con su línea del estado de cuenta: solo se separa de la boleta.
  if b.nota_propia then update public.banco_ec_lineas set movimiento_id = null, estado = 'PENDIENTE', automatica = false where movimiento_id = m.id; end if;
  if b.nota_propia and m.estado = 'ACTIVO' then
    if exists (select 1 from public.partidas where id = m.partida_id and estado = 'VIGENTE') then perform public.cambiar_estado_partida(m.partida_id, 'ANULAR', p_motivo); end if;
    perform public.procesar_movimiento_bancario(m.id, 'ANULAR', p_motivo);
  end if;
  perform pg_advisory_xact_lock(697, b.localidad_id::integer);
  select coalesce(max(numero), 0) + 1 into v_num from public.banco_boleta_reversiones where localidad_id = b.localidad_id;
  insert into public.banco_boleta_reversiones (organizacion_id, localidad_id, numero, boleta_id, movimiento_id, partida_id, nota_anulada, motivo, datos, usuario)
  values (b.organizacion_id, b.localidad_id, v_num, b.id, m.id, m.partida_id, b.nota_propia, trim(p_motivo), v_d - 'impide', public.banco_boleta_quien()) returning id into v_id;
  -- Queda en el paso 2: se corrige, se verifica y se vuelve a contabilizar.
  update public.banco_boletas set movimiento_id = null, nota_propia = false, nota_enlazar_id = null, nota_nueva = false, verificada_en = null, verificada_por = null, verificada_auto = false where id = b.id;
  update public.banco_boleta_facturas f set aplicado = null from public.banco_boleta_lineas l where l.id = f.linea_id and l.boleta_id = b.id and f.aplicado is not null;
  return jsonb_build_object('folio', m.folio, 'anulada', b.nota_propia, 'reversion', v_num, 'reversion_id', v_id);
end $f$;

do $guarda$ begin if to_regprocedure('public.banco_boleta_aplicar_banco(bigint, date, boolean)') is null then execute $q$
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
          or not exists (select 1 from public.banco_boleta_facturas f join public.banco_boleta_lineas l on l.id = f.linea_id where l.boleta_id = new.id))) then now() end;
      update public.banco_boleta_reversiones set reaplicada_en = now(), reaplicada_por = new.contabilizada_por, reaplicada_movimiento_id = new.movimiento_id where boleta_id = new.id and reaplicada_en is null;
    end if;
  end if;
  return new;
end $f$;$q$; end if; end $guarda$; -- el script 698 trae la versión vigente

-- ===================== Un documento no se ingresa dos veces =====================
alter table public.banco_boletas add column if not exists huella text;
alter table public.banco_boleta_cargas add column if not exists huella text;
comment on column public.banco_boletas.huella is 'Huella (SHA-256) del archivo: reconoce el mismo documento aunque cambie de nombre.';
create unique index if not exists banco_boletas_lote_unico on public.banco_boletas (cuenta_bancaria_id, upper(lote)) where estado = 'REGISTRADA';

-- Busca si el documento ya se ingresó (mismo lote en la cuenta, o el mismo archivo) y si sus facturas ya se pagaron en otra boleta.
create or replace function public.banco_boleta_ingresada(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $f$
declare v_loc bigint := (p ->> 'localidad_id')::bigint; v_lote text := upper(nullif(trim(p ->> 'lote'), '')); v_cta bigint := nullif(p ->> 'cuenta_bancaria_id', '')::bigint; v_h text := nullif(p ->> 'huella', '');
  v_id bigint := coalesce(nullif(p ->> 'id', '')::bigint, 0); v_carga bigint := coalesce(nullif(p ->> 'carga_id', '')::bigint, 0);
begin
  if not public.usuario_activo() or not coalesce(public.hos_org_mia((select organizacion_id from public.localidades where id = v_loc)), false) then raise exception 'Sin acceso a la empresa.'; end if;
  return jsonb_build_object(
    'boleta', (select jsonb_build_object('id', b.id, 'numero', b.numero, 'lote', b.lote, 'fecha', b.fecha, 'valor', b.valor, 'archivo', b.archivo, 'usuario', b.usuario, 'en', b.creado_en, 'cuenta_bancaria_id', b.cuenta_bancaria_id)
      from public.banco_boletas b where b.localidad_id = v_loc and b.estado = 'REGISTRADA' and b.id <> v_id
        and ((b.cuenta_bancaria_id = v_cta and upper(b.lote) = v_lote) or (b.huella = v_h and (v_lote is null or upper(b.lote) = v_lote))) order by (upper(b.lote) = v_lote) desc nulls last, b.id limit 1),
    'carga', (select jsonb_build_object('id', c.id, 'lote', c.datos ->> 'lote', 'archivo', c.archivo, 'usuario', c.usuario, 'en', c.cargada_en)
      from public.banco_boleta_cargas c where c.localidad_id = v_loc and c.boleta_id is null and c.id <> v_carga
        and ((nullif(c.datos ->> 'cuenta_bancaria_id', '')::bigint = v_cta and upper(trim(c.datos ->> 'lote')) = v_lote) or (c.huella = v_h and (v_lote is null or upper(trim(c.datos ->> 'lote')) = v_lote))) order by c.id limit 1),
    'facturas', (select coalesce(jsonb_agg(distinct jsonb_build_object('numero', q.n, 'proveedor_id', l.proveedor_id, 'boleta_id', b.id, 'boleta', b.numero, 'lote', b.lote, 'fecha', b.fecha, 'abono', f.abono)), '[]'::jsonb)
      from (select distinct nullif(x ->> 'proveedor_id', '')::bigint pr, n from jsonb_array_elements(case when jsonb_typeof(p -> 'facturas') = 'array' then p -> 'facturas' else '[]'::jsonb end) x
              cross join lateral regexp_split_to_table(trim(coalesce(x ->> 'numero', '')), '\s*,\s*') n where n <> '') q
        join public.banco_boleta_lineas l on l.proveedor_id = q.pr and l.operada
        join public.banco_boletas b on b.id = l.boleta_id and b.localidad_id = v_loc and b.estado = 'REGISTRADA' and b.id <> v_id
        join public.banco_boleta_facturas f on f.linea_id = l.id and q.n = any (regexp_split_to_array(trim(f.numero), '\s*,\s*'))));
end $f$;

create or replace function public.banco_boleta_cargar(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare c public.banco_boleta_cargas; v_loc bigint := nullif(p ->> 'localidad_id', '')::bigint; v_org bigint; v_y jsonb;
begin
  if nullif(p ->> 'id', '') is not null then
    select * into c from public.banco_boleta_cargas where id = (p ->> 'id')::bigint for update;
    if c.id is null then raise exception 'El documento cargado ya no existe.'; end if;
    perform public.banco_boleta_permiso(c.localidad_id);
    if c.boleta_id is null then update public.banco_boleta_cargas set datos = coalesce(p -> 'datos', '{}'::jsonb) where id = c.id; end if;
  else
    perform public.banco_boleta_permiso(v_loc);
    select organizacion_id into v_org from public.localidades where id = v_loc;
    if coalesce(p ->> 'ruta', '') not like format('%s/%s/%%', v_org, v_loc) then raise exception 'El archivo no corresponde a la empresa.'; end if;
    perform pg_advisory_xact_lock(694, v_loc::integer);
    v_y := public.banco_boleta_ingresada(jsonb_build_object('localidad_id', v_loc, 'huella', p ->> 'huella', 'lote', p -> 'datos' ->> 'lote', 'cuenta_bancaria_id', p -> 'datos' ->> 'cuenta_bancaria_id'));
    if v_y ->> 'boleta' is not null then raise exception 'El documento ya fue ingresado: boleta %, lote %.', v_y -> 'boleta' ->> 'numero', v_y -> 'boleta' ->> 'lote'; end if;
    if v_y ->> 'carga' is not null then raise exception 'El documento ya está cargado y pendiente de registrar (lote %).', coalesce(v_y -> 'carga' ->> 'lote', '—'); end if;
    insert into public.banco_boleta_cargas (organizacion_id, localidad_id, ruta, archivo, tipo, tamano, datos, usuario, huella)
    values (v_org, v_loc, p ->> 'ruta', p ->> 'archivo', p ->> 'tipo', nullif(p ->> 'tamano', '')::bigint, coalesce(p -> 'datos', '{}'::jsonb), public.banco_boleta_quien(), nullif(p ->> 'huella', '')) returning * into c;
  end if;
  return jsonb_build_object('id', c.id, 'usuario', c.usuario, 'cargada_en', c.cargada_en);
end $f$;

do $g$
declare f text;
begin
  foreach f in array array['banco_boleta_regla(bigint, bigint)', 'banco_boleta_detalle(bigint)', 'banco_boleta_falta(bigint, boolean)', 'banco_boleta_buscar_linea(bigint)', 'banco_boleta_vincular_int(bigint, boolean)', 'validar_abono_compra()', 'banco_boleta_pasos_tg()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['banco_boleta_aplica(numeric, numeric, numeric)', 'banco_boleta_cambio(bigint, bigint, date)', 'banco_boleta_reglas_otras(bigint, jsonb)', 'banco_boleta_sugerir(bigint, bigint, bigint, numeric, text)', 'banco_boleta_notas(bigint, bigint[], numeric, date)', 'banco_boleta_nota(bigint, bigint)', 'banco_boleta_rastro(bigint)', 'banco_boleta_ingresada(jsonb)', 'banco_boleta_cargar(jsonb)', 'banco_boleta_reversar(bigint, text)',
                           'banco_boleta_asiento(bigint, bigint, jsonb, numeric)', 'banco_boleta_contabilizar(bigint, boolean)', 'banco_boleta_guardar(jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $g$;

-- Las vistas toman las columnas nuevas de la boleta.
drop view if exists public.banco_boletas_reporte;
drop view if exists public.banco_boletas_vista;
create view public.banco_boletas_vista with (security_invoker = true) as
select b.*, m.folio as nota_folio, m.conciliado, p.id as partida_id, p.numero as partida_numero, p.mes as partida_mes, p.anio as partida_anio,
       e.linea_id as ec_linea_id, e.fecha as ec_fecha, e.documento as ec_documento, e.estado as ec_estado,
       case when b.estado = 'ANULADA' then 'ANULADA' when m.id is null then case when e.linea_id is not null then 'POR CONTABILIZAR EN BANCO' else 'POR CONTABILIZAR' end
            when m.conciliado then 'CONCILIADA' when e.estado = 'ENLAZADA' then 'CUADRADA' else 'CONTABILIZADA' end as situacion,
       case when b.estado = 'ANULADA' then 'ANULADA' when b.cerrada_en is not null then 'CERRADA' when m.id is not null then 'CONTABILIZADA' when b.verificada_en is not null then 'VERIFICADA' else 'REGISTRADA' end as paso,
       (select count(*) from public.banco_boleta_facturas f join public.banco_boleta_lineas l on l.id = f.linea_id where l.boleta_id = b.id and l.operada and f.compra_id is null and nullif(trim(f.numero), '') is not null) as sin_liquidar
from public.banco_boletas b
left join public.movimientos_bancarios m on m.id = b.movimiento_id and m.estado = 'ACTIVO'
left join public.partidas p on p.id = m.partida_id
left join lateral (select l.id linea_id, l.fecha, l.documento, l.estado from public.banco_ec_lineas l where (m.id is not null and l.movimiento_id = m.id) or (m.id is null and l.boleta_id = b.id) order by l.id limit 1) e on true;

-- Reporte: todas las boletas cargadas, también las que no se han registrado.
create view public.banco_boletas_reporte with (security_invoker = true) as
select 'B' || v.id as clave, v.id as boleta_id, null::bigint as carga_id, v.organizacion_id, v.localidad_id, v.numero, v.lote, v.cuenta_bancaria_id, v.cuenta_debitar, v.fecha, v.valor, v.convenio, v.archivo, v.paso, v.situacion, v.sin_liquidar,
       v.cargada_en, v.cargada_por, v.creado_en as registrada_en, v.usuario as registrada_por, v.verificada_en, v.verificada_por, v.aplicada_en, v.contabilizada_en, v.contabilizada_por, v.cerrada_en, v.cerrada_por,
       v.movimiento_id, v.nota_folio, v.partida_id, v.partida_mes, v.partida_numero, v.ec_fecha, v.ec_documento, v.motivo_anulacion,
       (select string_agg(distinct coalesce(p.nombre_comercial, p.nombre_fiscal, l.nombre), ', ') from public.banco_boleta_lineas l left join public.proveedores p on p.id = l.proveedor_id where l.boleta_id = v.id) as proveedores
from public.banco_boletas_vista v
union all
select 'C' || c.id, null, c.id, c.organizacion_id, c.localidad_id, null, nullif(c.datos ->> 'lote', ''), nullif(c.datos ->> 'cuenta_bancaria_id', '')::bigint, c.datos ->> 'cuenta_debitar', nullif(c.datos ->> 'fecha', '')::date, nullif(c.datos ->> 'monto_total', '')::numeric, c.datos ->> 'convenio', c.archivo, 'CARGADA', 'POR REGISTRAR', 0,
       c.cargada_en, c.usuario, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null,
       (select string_agg(distinct coalesce(p.nombre_comercial, x ->> 'nombre'), ', ') from jsonb_array_elements(case when jsonb_typeof(c.datos -> 'lineas') = 'array' then c.datos -> 'lineas' else '[]'::jsonb end) x left join public.proveedores p on p.id = nullif(x ->> 'prov', '')::bigint)
from public.banco_boleta_cargas c where c.boleta_id is null;
revoke all on public.banco_boletas_vista, public.banco_boletas_reporte from anon, authenticated;
grant select on public.banco_boletas_vista, public.banco_boletas_reporte to authenticated;

notify pgrst, 'reload schema';
commit;
select 'Script 697 aplicado: boletas de todos los bancos, en quetzales y dólares' as resultado;
