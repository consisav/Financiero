-- 671 · Créditos Cooperativa: contabilización de la liquidación, de los ahorros y consulta de todas las operaciones
--   Ahorros: partida automática de los movimientos sin recibo, cuenta propia para el plazo fijo e historia contabilizada.
--   La vista cre_operaciones trae el asociado, el crédito, la cuenta de ahorro, el documento y la forma de pago; cre_libro, los asientos del período.
--   Pestaña Contabilización de Solicitudes de crédito. La función cre_solicitud_contable devuelve las partidas de la liquidación:
--   · con crédito autorizado: la concesión, las compensaciones y los desembolsos con su partida; con p_generar crea las que falten.
--   · sin autorizar: el asiento exacto que se generará, calculado con el mismo proceso de autorización y deshecho después: no guarda nada.
--   También se contabiliza la concesión cuando el detalle de la liquidación anterior suma más que el crédito.
--   Requiere 656, 667 y 668. Si se repite el 667 o el 668, hay que repetir este. Se puede ejecutar más de una vez.
set lock_timeout = '20s';

-- ---------- 1. Estructura: los ahorros también se contabilizan ----------
alter table public.cre_periodos_manuales drop constraint if exists cre_periodos_manuales_origen_check;
alter table public.cre_periodos_manuales add constraint cre_periodos_manuales_origen_check check (origen in ('CRÉDITO', 'DESEMBOLSO', 'RECIBO', 'AHORRO'));
do $$ declare v_def text; v_o text[]; begin
  select pg_get_constraintdef(oid) into v_def from pg_constraint where conrelid = 'public.partidas_generadas'::regclass and conname = 'partidas_generadas_origen_check';
  if v_def is null or v_def like '%SALDO DE AHORROS HISTÓRICOS%' then return; end if;
  select array_agg(distinct x) into v_o from (select m[1] x from regexp_matches(v_def, '''([^'']+)''', 'g') m union select unnest(array['AHORRO', 'REVERSIÓN · AHORRO', 'SALDO DE AHORROS HISTÓRICOS'])) y where x not like '{%';
  select array_agg(distinct x) into v_o from (select unnest(v_o) x union select unnest(m[1]::text[]) from regexp_matches(v_def, '''({[^'']+})''', 'g') m) y;
  alter table public.partidas_generadas drop constraint partidas_generadas_origen_check;
  execute format('alter table public.partidas_generadas add constraint partidas_generadas_origen_check check (origen in (%s))', (select string_agg(quote_literal(x), ', ' order by x) from unnest(v_o) x));
end $$;
create index if not exists cre_recibos_cuenta_idx on public.cre_recibos (cuenta_id) where cuenta_id is not null;

-- Las cuentas a plazo fijo llevan su propia cuenta contable; si está vacía se usa la de AHORROS.
insert into public.cre_cuentas (organizacion_id, localidad_id, concepto) select organizacion_id, localidad_id, 'AHORROS A PLAZO' from public.cre_cuentas where concepto = 'AHORROS' on conflict (localidad_id, concepto) do nothing;
create or replace function public.cre_cuentas_ahorro_plazo() returns trigger language plpgsql security definer set search_path = '' as $f$
begin insert into public.cre_cuentas (organizacion_id, localidad_id, concepto) values (new.organizacion_id, new.localidad_id, 'AHORROS A PLAZO') on conflict (localidad_id, concepto) do nothing; return null; end;
$f$;
drop trigger if exists cre_cuentas_ahorro_plazo on public.cre_cuentas;
create trigger cre_cuentas_ahorro_plazo after insert on public.cre_cuentas for each row when (new.concepto = 'AHORROS') execute function public.cre_cuentas_ahorro_plazo();
-- Solo llena lo vacío y que exista en el catálogo activo: lo que elija el contador no se cambia.
update public.cre_cuentas q set cuenta_codigo = x.codigo from (values (5::bigint, 'AHORROS A PLAZO', '30110301'), (6, 'INTERESES PAGADOS', '5210103'), (7, 'INTERESES PAGADOS', '5210103'), (10, 'INTERESES PAGADOS', '5210103'), (11, 'INTERESES PAGADOS', '5210103')) x(loc, concepto, codigo)
where q.localidad_id = x.loc and q.organizacion_id = 5 and q.concepto = x.concepto and nullif(trim(q.cuenta_codigo), '') is null
  and exists (select 1 from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id where k.localidad_id = x.loc and k.activo and c.codigo = x.codigo and c.vigente);
-- Los meses que ya se registraron a mano en partidas globales también incluyen sus depósitos de ahorro.
insert into public.cre_periodos_manuales (organizacion_id, localidad_id, anio, mes, origen, nota) select organizacion_id, localidad_id, anio, mes, 'AHORRO', nota from public.cre_periodos_manuales where origen = 'RECIBO' on conflict do nothing;

create or replace function public.cre_cuenta_ahorro(p_loc bigint, p_cuenta bigint) returns text language sql stable security definer set search_path = '' as $f$
  select coalesce((select nullif(trim(q.cuenta_codigo), '') from public.aho_cuentas k join public.aho_tipos_cuenta t on t.id = k.tipo_id join public.cre_cuentas q on q.localidad_id = p_loc and q.concepto = 'AHORROS A PLAZO'
    where k.id = p_cuenta and (t.siglas = 'PF' or t.nombre ilike '%plazo%')), public.cre_cuenta(p_loc, 'AHORROS'));
$f$;
-- Solo si el 672 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regclass('public.inm_contratos_resumen') is null then execute $ant$
create or replace function public.cre_origen_partida(p_origen text) returns text language sql immutable set search_path = '' as $f$
  select case p_origen when 'CRÉDITO' then 'CRÉDITO' when 'DESEMBOLSO' then 'DESEMBOLSO DE CRÉDITO' when 'RECIBO' then 'RECIBO DE CRÉDITOS' when 'AHORRO' then 'AHORRO' end;
$f$
$ant$; end if; end $guarda$;

-- ---------- 2. Asiento, partida y vista de cada operación ----------
-- Solo si el 672 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regclass('public.inm_contratos_resumen') is null then execute $ant$
create or replace function public.cre_asiento(p_origen text, p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare c public.cre_creditos; l public.cre_liquidacion; r public.cre_recibos; mo public.aho_movimientos; j jsonb := '[]'::jsonb; x record; v_loc bigint; v_org bigint; v_fecha date; v_desc text; v_monto numeric; v_lado text; v_otro text; v_b numeric; v_cartera text; v_puesto numeric := 0; v_est text; v_mig boolean; v_cob numeric := 0;
begin
  if p_origen = 'CRÉDITO' then
    select * into c from public.cre_creditos where id = p_id;
    v_loc := c.localidad_id; v_org := c.organizacion_id; v_fecha := c.fecha; v_monto := c.monto; v_est := case when c.estado = 'ANULADO' then 'ANULADO' else 'OPERADO' end; v_mig := c.clave_anterior is not null;
    -- Un crédito que se anuló en el sistema anterior después de cobrarse sí se entregó: su concesión va por el capital cobrado.
    if c.estado = 'ANULADO' then v_cob := public.cre_anulado_cobrado(c.id); if v_cob > 0 then v_est := 'OPERADO'; v_monto := v_cob; end if; end if;
  elsif p_origen = 'DESEMBOLSO' then
    select * into l from public.cre_liquidacion where id = p_id;
    v_loc := l.localidad_id; v_org := l.organizacion_id; v_fecha := l.fecha; v_monto := l.valor; v_est := case when l.estado = 'PAGADO' then 'OPERADO' else l.estado end; v_mig := l.clave_anterior is not null;
    select * into c from public.cre_creditos where id = l.credito_id;
    if c.estado = 'ANULADO' then v_est := 'ANULADO'; end if;
  elsif p_origen = 'RECIBO' then
    select * into r from public.cre_recibos where id = p_id;
    v_loc := r.localidad_id; v_org := r.organizacion_id; v_fecha := r.fecha; v_monto := r.valor; v_est := r.estado; v_mig := r.clave_anterior is not null;
    if r.credito_id is not null then select * into c from public.cre_creditos where id = r.credito_id; end if;
  elsif p_origen = 'AHORRO' then
    select * into mo from public.aho_movimientos where id = p_id and recibo_id is null;
    v_loc := mo.localidad_id; v_org := mo.organizacion_id; v_fecha := mo.fecha; v_monto := abs(mo.valor); v_est := case when mo.anulado then 'ANULADO' else 'OPERADO' end; v_mig := mo.clave_anterior is not null;
  else raise exception 'Origen no válido.'; end if;
  if v_loc is null then raise exception 'La operación no existe.'; end if;
  select nullif(trim(t.cuenta_cartera), '') into v_cartera from public.cre_tipos t where t.id = c.tipo_id;

  if p_origen = 'CRÉDITO' and v_cob > 0 then
    v_desc := 'CONCESIÓN DEL CRÉDITO ' || c.codigo || ' · ANULADO, POR EL CAPITAL COBRADO';
    j := jsonb_build_array(jsonb_build_object('cuenta', coalesce(v_cartera, public.cre_cuenta(v_loc, 'CARTERA DE CRÉDITOS')), 'debe', v_cob), jsonb_build_object('cuenta', public.cre_cuenta(v_loc, 'DESEMBOLSOS POR PAGAR'), 'haber', v_cob));
  elsif p_origen = 'CRÉDITO' then
    v_desc := 'CONCESIÓN DEL CRÉDITO ' || c.codigo;
    j := jsonb_build_array(jsonb_build_object('cuenta', coalesce(v_cartera, public.cre_cuenta(v_loc, 'CARTERA DE CRÉDITOS')), 'debe', c.monto));
    -- Lo retenido va completo; lo que se paga llega hasta el monto del crédito, aunque el detalle anterior sume unos quetzales más.
    for x in select retenido, sum(valor) v from public.cre_liquidacion where credito_id = c.id group by retenido order by retenido desc loop
      if not x.retenido then x.v := least(x.v, c.monto - v_puesto); end if;
      continue when x.v <= 0;
      j := j || jsonb_build_object('cuenta', public.cre_cuenta(v_loc, case when x.retenido then 'COMPENSACIONES' else 'DESEMBOLSOS POR PAGAR' end), 'haber', x.v); v_puesto := v_puesto + x.v;
    end loop;
    -- El sistema anterior no guardó la liquidación de todos los créditos: lo que falta queda en desembolsos por pagar.
    if v_puesto < c.monto then j := j || jsonb_build_object('cuenta', public.cre_cuenta(v_loc, 'DESEMBOLSOS POR PAGAR'), 'haber', c.monto - v_puesto, 'concepto', v_desc || ' · SIN DETALLE DE LIQUIDACIÓN'); end if;
  elsif p_origen = 'DESEMBOLSO' then
    v_desc := l.concepto || ' · CRÉDITO ' || c.codigo;
    j := jsonb_build_array(jsonb_build_object('cuenta', public.cre_cuenta(v_loc, 'DESEMBOLSOS POR PAGAR'), 'debe', l.valor),
      jsonb_build_object('cuenta', case when l.forma = 'EFECTIVO' then public.cre_cuenta(v_loc, 'CAJA') else public.cre_cuenta_banco(l.cuenta_bancaria_id, v_loc) end, 'haber', l.valor));
  elsif p_origen = 'AHORRO' then
    -- Movimiento sin recibo: la cuenta bancaria sale de sus observaciones; sin banco es el saldo con que empezó la cuenta o un ajuste.
    v_desc := format('%s · CUENTA DE AHORRO %s · %s', mo.tipo, (select k.numero from public.aho_cuentas k where k.id = mo.cuenta_id), mo.observaciones);
    select b.id into v_b from public.cuentas_bancarias b where b.localidad_id = v_loc and b.numero = substring(mo.observaciones from 'CTA\. ([0-9 -]*[0-9])') order by b.id limit 1;
    v_otro := case when mo.tipo = 'PENALIZACIÓN' then public.cre_cuenta(v_loc, 'PENALIZACIONES') when v_b is not null then public.cre_cuenta_banco(v_b::bigint, v_loc) else public.cre_cuenta(v_loc, 'COMPENSACIONES') end;
    v_lado := public.cre_cuenta_ahorro(v_loc, mo.cuenta_id);
    j := jsonb_build_array(jsonb_build_object('cuenta', case when mo.valor > 0 then v_otro else v_lado end, 'debe', v_monto), jsonb_build_object('cuenta', case when mo.valor > 0 then v_lado else v_otro end, 'haber', v_monto));
  else
    v_desc := format('RECIBO %s-%s · %s', r.serie, r.numero, r.concepto);
    v_lado := case when r.movimiento = 'INGRESO' then 'debe' else 'haber' end; v_otro := case when r.movimiento = 'INGRESO' then 'haber' else 'debe' end;
    v_b := r.cheque + r.deposito + r.transferencia;
    if r.efectivo > 0 then j := j || jsonb_build_object('cuenta', public.cre_cuenta(v_loc, 'CAJA'), v_lado, r.efectivo); end if;
    if v_b > 0 then j := j || jsonb_build_object('cuenta', public.cre_cuenta_banco(r.cuenta_bancaria_id, v_loc), v_lado, v_b); end if;
    if r.compensado > 0 then j := j || jsonb_build_object('cuenta', case when r.tipo = 'PENALIZACIÓN' then public.cre_cuenta_ahorro(v_loc, r.cuenta_id) else public.cre_cuenta(v_loc, 'COMPENSACIONES') end, v_lado, r.compensado); end if;
    for x in select * from (values ('CARTERA DE CRÉDITOS', r.capital), ('INTERESES GANADOS', r.interes), ('OTROS COBROS', r.otros), ('MORA', r.mora), ('GASTOS ADMINISTRATIVOS', r.gastos), ('APORTACIONES', r.aportacion),
      ('AHORROS', r.ahorro), ('CUOTA DE INGRESO', r.ingreso), ('INTERESES PAGADOS', r.interes_ahorro), ('PENALIZACIONES', r.penalizacion)) as y(c, v) where y.v > 0 loop
      j := j || jsonb_build_object('cuenta', case when x.c = 'CARTERA DE CRÉDITOS' and v_cartera is not null then v_cartera when x.c = 'AHORROS' then public.cre_cuenta_ahorro(v_loc, r.cuenta_id) else public.cre_cuenta(v_loc, x.c) end, v_otro, x.v, 'concepto', x.c || ' · ' || format('RECIBO %s-%s', r.serie, r.numero));
    end loop;
  end if;
  return jsonb_build_object('org', v_org, 'loc', v_loc, 'fecha', v_fecha, 'monto', v_monto, 'desc', left(v_desc, 300), 'estado', v_est, 'lineas', j,
    'manual', v_mig and exists (select 1 from public.cre_periodos_manuales m where m.localidad_id = v_loc and m.origen = p_origen and m.anio = extract(year from v_fecha) and m.mes = extract(month from v_fecha)));
end;
$f$
$ant$; end if; end $guarda$;

-- Solo si el 672 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regclass('public.inm_contratos_resumen') is null then execute $ant$
create or replace function public.cre_contabilizar(p_origen text, p_id bigint) returns bigint language plpgsql security definer set search_path = '' as $f$
begin
  perform public.cre_exige((select x.o from (
    select organizacion_id o from public.cre_creditos where p_origen = 'CRÉDITO' and id = p_id union all
    select organizacion_id from public.cre_liquidacion where p_origen = 'DESEMBOLSO' and id = p_id union all
    select organizacion_id from public.cre_recibos where p_origen = 'RECIBO' and id = p_id union all
    select organizacion_id from public.aho_movimientos where p_origen = 'AHORRO' and id = p_id and recibo_id is null) x));
  return public.cre_contabilizar_int(p_origen, p_id);
end;
$f$
$ant$; end if; end $guarda$;

-- Solo si el 672 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regclass('public.inm_contratos_resumen') is null then execute $ant$
create or replace function public.cre_partida_vista(p_origen text, p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare a jsonb; v_org bigint; v_loc bigint; v_est text; v jsonb; j jsonb; v_error text;
begin
  select x.o, x.l, x.e into v_org, v_loc, v_est from (
    select organizacion_id o, localidad_id l, estado e from public.cre_creditos where p_origen = 'CRÉDITO' and id = p_id union all
    select organizacion_id, localidad_id, estado from public.cre_liquidacion where p_origen = 'DESEMBOLSO' and id = p_id union all
    select organizacion_id, localidad_id, estado from public.cre_recibos where p_origen = 'RECIBO' and id = p_id union all
    select organizacion_id, localidad_id, case when anulado then 'ANULADO' else 'OPERADO' end from public.aho_movimientos where p_origen = 'AHORRO' and id = p_id and recibo_id is null) x;
  if v_org is null or not (v_org = any (public.cre_organizaciones())) then raise exception 'No tienes acceso a esta operación.'; end if;
  if p_origen = 'CRÉDITO' and v_est = 'ANULADO' and public.cre_anulado_cobrado(p_id) > 0 then v_est := 'ACTIVO'; end if;
  -- La partida y, si la hubo, su reversión: primero la más reciente.
  select jsonb_agg(jsonb_build_object('id', z.id, 'numero', z.numero, 'mes', z.mes, 'anio', z.anio, 'fecha', (z.fecha at time zone 'America/Guatemala')::date, 'estado', z.estado, 'definitiva', z.definitiva, 'usuario', z.usuario, 'descripcion', z.descripcion, 'motivo', z.motivo_anulacion,
      'reversion', g.origen like 'REVERSIÓN%', 'debe', z.total_debe, 'haber', z.total_haber,
      'lineas', (select jsonb_agg(jsonb_build_object('cuenta', c.codigo, 'nombre', c.nombre, 'debe', l.debe, 'haber', l.haber) order by l.linea) from public.partida_lineas l join public.cuentas c on c.id = l.cuenta_id where l.partida_id = z.id)) order by z.id desc)
    into v from public.partidas_generadas g join public.partidas z on z.id = g.partida_id
    where g.localidad_id = v_loc and g.referencia_id = p_id and g.origen in (public.cre_origen_partida(p_origen), 'REVERSIÓN · ' || public.cre_origen_partida(p_origen));
  if v_est = 'ANULADO' then return jsonb_build_object('situacion', case when v is null then 'SIN PARTIDA' when exists (select 1 from jsonb_array_elements(v) e where (e->>'reversion')::boolean) then 'REVERTIDA' else 'ANULADA' end, 'partidas', coalesce(v, '[]'::jsonb)); end if;
  if public.cre_partida_vigente(v_loc, p_origen, p_id) is not null then return jsonb_build_object('situacion', 'GENERADA', 'partidas', v); end if;
  begin
    a := public.cre_asiento(p_origen, p_id);
    select jsonb_agg(jsonb_build_object('cuenta', e.v->>'cuenta', 'nombre', (select c.nombre from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id where k.localidad_id = v_loc and k.activo and c.codigo = e.v->>'cuenta' order by k.version desc limit 1),
      'debe', coalesce((e.v->>'debe')::numeric, 0), 'haber', coalesce((e.v->>'haber')::numeric, 0)) order by e.n) into j from jsonb_array_elements(a->'lineas') with ordinality e(v, n);
    if not exists (select 1 from public.catalogos_cuentas k where k.localidad_id = v_loc and k.activo) then v_error := 'La empresa no tiene un catálogo de cuentas activo.';
    elsif (select sum((e->>'debe')::numeric) - sum((e->>'haber')::numeric) from jsonb_array_elements(j) e) <> 0 then v_error := 'Las formas de pago no suman lo mismo que los conceptos del recibo.';
    elsif public.periodo_cerrado(v_loc, extract(year from (a->>'fecha')::date)::integer, extract(month from (a->>'fecha')::date)::integer) then v_error := 'El mes de la operación está cerrado.'; end if;
  exception when others then v_error := sqlerrm; end;
  return jsonb_build_object('situacion', case when (a->>'monto')::numeric = 0 then 'SIN VALOR' when (a->>'manual')::boolean then 'GLOBAL' else 'PENDIENTE' end, 'partidas', coalesce(v, '[]'::jsonb), 'lineas', coalesce(j, '[]'::jsonb), 'error', v_error);
end;
$f$
$ant$; end if; end $guarda$;

-- Solo si el 672 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regclass('public.inm_contratos_resumen') is null then execute $ant$
create or replace view public.cre_operaciones with (security_invoker = true) as
with o as (
  select 'CRÉDITO'::text origen, c.id ref, c.organizacion_id, c.localidad_id, c.id credito_id, c.fecha, 'Concesión del crédito ' || c.codigo operacion, c.monto valor, c.clave_anterior is not null migrada from public.cre_creditos c where c.estado <> 'ANULADO'
  union all
  select 'CRÉDITO', c.id, c.organizacion_id, c.localidad_id, c.id, c.fecha, 'Concesión del crédito ' || c.codigo || ' · anulado, por el capital cobrado', x.v::numeric(16,2), true
  from public.cre_creditos c join lateral (select sum(r.capital) v from public.cre_recibos r where r.credito_id = c.id and r.estado = 'OPERADO') x on x.v > 0
  where c.estado = 'ANULADO' and c.clave_anterior is not null
    and not exists (select 1 from public.partidas_generadas g join public.partidas z on z.id = g.partida_id and z.estado = 'VIGENTE' where g.localidad_id = c.localidad_id and g.origen = 'SALDO DE CRÉDITOS HISTÓRICOS' and g.anio >= extract(year from c.fecha))
  union all
  select 'DESEMBOLSO', l.id, l.organizacion_id, l.localidad_id, l.credito_id, l.fecha, l.concepto || ' · crédito ' || c.codigo, l.valor, l.clave_anterior is not null from public.cre_liquidacion l join public.cre_creditos c on c.id = l.credito_id where l.estado = 'PAGADO' and not l.retenido and c.estado <> 'ANULADO'
  union all
  select 'RECIBO', r.id, r.organizacion_id, r.localidad_id, r.credito_id, r.fecha, 'Recibo ' || r.serie || '-' || r.numero || ' · ' || coalesce(r.concepto, r.tipo), r.valor, r.clave_anterior is not null from public.cre_recibos r where r.estado = 'OPERADO'
  union all
  select 'AHORRO', m.id, m.organizacion_id, m.localidad_id, null, m.fecha, initcap(m.tipo) || ' · cuenta ' || k.numero || coalesce(' · ' || m.observaciones, ''), abs(m.valor)::numeric(16,2), m.clave_anterior is not null from public.aho_movimientos m join public.aho_cuentas k on k.id = m.cuenta_id where m.recibo_id is null and not m.anulado
)
select o.origen || ':' || o.ref id, o.*, p.id partida_id, p.numero partida_numero, p.mes partida_mes, p.anio partida_anio,
  case when p.id is not null then 'GENERADA' when o.valor = 0 then 'SIN VALOR' when o.migrada and m.id is not null then 'GLOBAL' else 'PENDIENTE' end situacion,
  coalesce(r.asociado_id, c.asociado_id, k.asociado_id) asociado_id, a.codigo asociado_codigo, a.nombre asociado_nombre, a.documento asociado_documento, c.codigo credito_codigo, t.nombre credito_tipo, c.estado credito_estado, k.id cuenta_id, k.numero cuenta_numero, z.numero certificado_numero,
  case when o.origen = 'CRÉDITO' then 'CONCESIÓN' when o.origen = 'DESEMBOLSO' then 'DESEMBOLSO' when o.origen = 'AHORRO' then mv.tipo else r.tipo end tipo,
  case when o.origen in ('CRÉDITO', 'DESEMBOLSO') or c.id is not null then 'CRÉDITOS' when k.id is not null then 'AHORROS' else 'ASOCIADOS' end area,
  case when o.origen = 'CRÉDITO' then c.codigo when o.origen = 'RECIBO' then r.serie || '-' || r.numero else coalesce(l.documento, substring(mv.observaciones from 'DOC\. ([0-9A-Z-]+)')) end documento, r.movimiento, l.beneficiario,
  coalesce(l.forma, nullif(concat_ws(', ', case when r.efectivo > 0 then 'EFECTIVO' end, case when r.cheque > 0 then 'CHEQUE' end, case when r.deposito > 0 then 'DEPÓSITO' end, case when r.transferencia > 0 then 'TRANSFERENCIA' end, case when r.compensado > 0 then 'COMPENSADO' end), '')) forma,
  r.documento documento_pago, b.numero cuenta_bancaria, coalesce(r.creado_por_nombre, l.creado_por_nombre, mv.creado_por_nombre) usuario
from o
left join public.cre_recibos r on o.origen = 'RECIBO' and r.id = o.ref
left join public.cre_liquidacion l on o.origen = 'DESEMBOLSO' and l.id = o.ref
left join public.aho_movimientos mv on o.origen = 'AHORRO' and mv.id = o.ref
left join public.cre_creditos c on c.id = o.credito_id
left join public.cre_tipos t on t.id = c.tipo_id
left join public.aho_cuentas k on k.id = coalesce(r.cuenta_id, mv.cuenta_id)
left join public.aho_certificados z on z.id = r.certificado_id
left join public.cre_asociados a on a.id = coalesce(r.asociado_id, c.asociado_id, k.asociado_id)
left join public.cuentas_bancarias b on b.id = coalesce(r.cuenta_bancaria_id, l.cuenta_bancaria_id)
left join lateral (select z.id, z.numero, z.mes, z.anio from public.partidas_generadas g join public.partidas z on z.id = g.partida_id and z.estado = 'VIGENTE'
  where g.localidad_id = o.localidad_id and g.referencia_id = o.ref and g.origen = case o.origen when 'CRÉDITO' then 'CRÉDITO' when 'DESEMBOLSO' then 'DESEMBOLSO DE CRÉDITO' when 'AHORRO' then 'AHORRO' else 'RECIBO DE CRÉDITOS' end order by z.id desc limit 1) p on true
left join public.cre_periodos_manuales m on m.localidad_id = o.localidad_id and m.origen = o.origen and m.anio = extract(year from o.fecha) and m.mes = extract(month from o.fecha);
$ant$; end if; end $guarda$;

-- ---------- 3. Ahorros: partida automática de los movimientos sin recibo (los que tienen recibo la llevan en el recibo) ----------
drop trigger if exists aho_movimientos_contabilizar on public.aho_movimientos;
create constraint trigger aho_movimientos_contabilizar after insert on public.aho_movimientos deferrable initially deferred for each row when (new.recibo_id is null and not new.anulado) execute function public.cre_contabilizar_al_confirmar('AHORRO');
drop trigger if exists aho_movimientos_descontabilizar on public.aho_movimientos;
create trigger aho_movimientos_descontabilizar after update of anulado on public.aho_movimientos for each row when (new.recibo_id is null and new.anulado and not old.anulado) execute function public.cre_descontabilizar_al_anular('AHORRO');

-- ---------- 4. Asientos de un período, línea por línea ----------
create or replace function public.cre_libro(p_loc bigint, p_desde date, p_hasta date) returns table (id text, operacion_id text, cuenta text, nombre text, debe numeric, haber numeric) language plpgsql stable security definer set search_path = '' as $f$
begin
  if not exists (select 1 from public.localidades x where x.id = p_loc and x.organizacion_id = any (public.cre_organizaciones())) then raise exception 'No tienes acceso a esta empresa.'; end if;
  return query select o.id || ':' || lpad(l.linea::text, 4, '0'), o.id, c.codigo::text, c.nombre::text, l.debe::numeric, l.haber::numeric
    from public.cre_operaciones o join public.partida_lineas l on l.partida_id = o.partida_id join public.cuentas c on c.id = l.cuenta_id
    where o.localidad_id = p_loc and o.fecha between p_desde and p_hasta order by 1;
end;
$f$;

-- ---------- 5. Historia de los ahorros ----------
-- El saldo de los ahorros de cada año ya viene en la partida inicial del siguiente: se salda igual que el de los créditos.
create or replace function public.aho_saldar_historia(p_loc bigint, p_anio integer) returns bigint language plpgsql security definer set search_path = '' as $f$
declare j jsonb; v numeric;
begin
  select jsonb_agg(jsonb_build_object('cuenta', x.codigo, 'debe', greatest(-x.s, 0), 'haber', greatest(x.s, 0)) order by x.codigo), sum(greatest(x.s, 0)) into j, v from (
    select c.codigo, sum(l.debe - l.haber) s from public.partidas_generadas g join public.partidas p on p.id = g.partida_id and p.estado = 'VIGENTE' join public.partida_lineas l on l.partida_id = p.id join public.cuentas c on c.id = l.cuenta_id
    where g.localidad_id = p_loc and g.anio = p_anio and g.origen in ('AHORRO', 'SALDO DE AHORROS HISTÓRICOS') group by c.codigo having sum(l.debe - l.haber) <> 0) x;
  if j is null then return null; end if;
  return public.con_generar_partida_int(p_loc, p_anio, 12, 'PD', format('SALDO DE LOS AHORROS HISTÓRICOS DE %s: YA VIENEN EN LA PARTIDA INICIAL DEL AÑO SIGUIENTE', p_anio), j, 'SALDO DE AHORROS HISTÓRICOS', p_anio, v, make_timestamptz(p_anio, 12, 31, 12, 0, 0, 'America/Guatemala'), 'PARTIDA DE CIERRE', null, null);
end;
$f$;
do $$ declare x record; r jsonb; begin
  for x in select distinct localidad_id l from public.cre_operaciones where origen = 'AHORRO' and situacion = 'PENDIENTE' and migrada loop
    r := public.cre_contabilizar_lote_int(x.l, null, null, 'AHORRO', 2000, '{}');
    raise notice 'Ahorros de la empresa %: %', x.l, r;
  end loop;
  for x in select distinct g.localidad_id l, g.anio a from public.partidas_generadas g join public.partidas p on p.id = g.partida_id and p.estado = 'VIGENTE' where g.origen = 'SALDO DE CRÉDITOS HISTÓRICOS' order by 1, 2 loop perform public.aho_saldar_historia(x.l, x.a); end loop;
  -- Concesiones que no cuadraban porque el detalle anterior de la liquidación suma más que el crédito.
  for x in select o.ref from public.cre_operaciones o where o.origen = 'CRÉDITO' and o.situacion = 'PENDIENTE' and o.migrada and o.valor < (select sum(l.valor) from public.cre_liquidacion l where l.credito_id = o.ref) loop
    begin perform public.cre_contabilizar_int('CRÉDITO', x.ref); exception when others then raise notice 'Concesión % pendiente: %', x.ref, sqlerrm; end;
  end loop;
end $$;

-- ---------- 6. Contabilización de una solicitud ----------

create or replace function public.cre_solicitud_contable(p_solicitud bigint, p_generar boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare s public.cre_solicitudes; c public.cre_creditos; x record; v_ops jsonb := '[]'::jsonb; v_vista jsonb; v_prev boolean := false; v_error text; v_sit text; v_err text; v_id bigint;
begin
  select * into s from public.cre_solicitudes where id = p_solicitud;
  if s.id is null or not (s.organizacion_id = any (public.cre_organizaciones())) then raise exception 'No tienes acceso a esta solicitud.'; end if;
  if p_generar then perform public.cre_exige(s.organizacion_id); end if;
  if s.clase <> 'SOLICITUD' or s.estado = 'RECHAZADO' then return jsonb_build_object('situacion', 'NO CORRESPONDE', 'operaciones', v_ops); end if;
  begin
    select * into c from public.cre_creditos where solicitud_id = s.id order by id desc limit 1;
    if c.id is null then
      if s.estado = 'AUTORIZADO' then return jsonb_build_object('situacion', 'NO CORRESPONDE', 'operaciones', v_ops); end if;
      v_prev := true;
      if s.monto <= 0 then raise exception 'La solicitud no tiene monto.'; end if;
      if s.estado = 'INGRESADO' then
        perform set_config('fin.creditos', 'si', true);
        update public.cre_solicitudes set estado = 'FINALIZADO' where id = s.id;
        perform set_config('fin.creditos', '', true);
      end if;
      v_id := public.cre_autorizar(s.id);
      select * into c from public.cre_creditos where id = v_id;
    end if;
    for x in
      select 1 n, 'CRÉDITO' o, c.id ref, c.fecha f, 'Concesión del crédito ' || c.codigo t, case when c.estado = 'ANULADO' then public.cre_anulado_cobrado(c.id) else c.monto end v
      union all
      select 2, 'RECIBO', r.id, r.fecha, coalesce(r.concepto, 'Recibo ' || r.serie || '-' || r.numero), r.valor from public.cre_recibos r
      where r.tipo = 'COMPENSACIÓN' and r.estado = 'OPERADO' and r.localidad_id = c.localidad_id and (r.credito_id = c.id or (r.credito_id = any (s.creditos_anteriores) and r.concepto like '%CON EL CRÉDITO ' || c.codigo))
      union all
      select 3, 'DESEMBOLSO', l.id, l.fecha, l.concepto || coalesce(' · ' || nullif(l.beneficiario, ''), ''), l.valor from public.cre_liquidacion l where l.credito_id = c.id and l.estado = 'PAGADO' and not l.retenido and c.estado <> 'ANULADO'
      order by 1, 4, 3
    loop
      v_vista := public.cre_partida_vista(x.o, x.ref);
      if p_generar and not v_prev and v_vista->>'situacion' = 'PENDIENTE' then
        v_err := null;
        begin perform public.cre_contabilizar_int(x.o, x.ref); exception when others then v_err := sqlerrm; end;
        v_vista := public.cre_partida_vista(x.o, x.ref); if v_err is not null then v_vista := v_vista || jsonb_build_object('error', v_err); end if;
      end if;
      v_ops := v_ops || (v_vista || jsonb_build_object('id', x.o || ':' || x.ref, 'origen', x.o, 'fecha', x.f, 'titulo', x.t, 'valor', x.v));
    end loop;
    if v_prev then raise exception using errcode = 'CR671', message = 'vista previa'; end if;
  exception
    when sqlstate 'CR671' then null;
    when others then if not v_prev then raise; end if; v_error := sqlerrm; v_ops := '[]'::jsonb;
  end;
  v_sit := case when v_prev then case when v_error is null then 'AL AUTORIZAR' else 'INCOMPLETA' end
    when exists (select 1 from jsonb_array_elements(v_ops) e where e->>'situacion' = 'PENDIENTE') then 'PENDIENTE'
    when exists (select 1 from jsonb_array_elements(v_ops) e where e->>'situacion' = 'GENERADA') then 'GENERADA' else v_ops->0->>'situacion' end;
  return jsonb_build_object('situacion', v_sit, 'proyectada', v_prev, 'error', v_error, 'credito', case when not v_prev then c.id end, 'operaciones', v_ops,
    'por_pagar', case when v_prev then null else (select coalesce(sum(l.valor), 0) from public.cre_liquidacion l where l.credito_id = c.id and l.estado = 'PENDIENTE' and not l.retenido) end,
    'sin_detalle', case when v_prev or c.estado = 'ANULADO' then 0 else greatest(c.monto - (select coalesce(sum(l.valor), 0) from public.cre_liquidacion l where l.credito_id = c.id), 0) end);
end;
$f$;
revoke all on function public.cre_solicitud_contable(bigint, boolean) from public, anon, authenticated;
grant execute on function public.cre_solicitud_contable(bigint, boolean) to authenticated;
do $$ declare f text; begin
  foreach f in array array['cre_asiento(text,bigint)', 'cre_cuenta_ahorro(bigint,bigint)', 'cre_cuentas_ahorro_plazo()', 'aho_saldar_historia(bigint,integer)', 'cre_libro(bigint,date,date)', 'cre_contabilizar(text,bigint)', 'cre_partida_vista(text,bigint)'] loop execute format('revoke execute on function public.%s from public, anon, authenticated', f); end loop;
  foreach f in array array['cre_libro(bigint,date,date)', 'cre_contabilizar(text,bigint)', 'cre_partida_vista(text,bigint)'] loop execute format('grant execute on function public.%s to authenticated', f); end loop;
end $$;
grant select on public.cre_operaciones to authenticated;
notify pgrst, 'reload schema';
select 'Créditos Cooperativa: contabilización de la liquidación por solicitud instalada.' resultado;
