-- 668 · Créditos Cooperativa: concesión de los créditos anulados que sí se cobraron
--   En el sistema anterior hay créditos ANULADOS con recibos operados: sus cobros bajan la cartera, pero su concesión no se contabilizaba.
--   Ahora su concesión se registra por el capital cobrado, así cada uno queda en cero en la cartera. No aplica en los años cuya historia ya se saldó
--   con la partida inicial del año siguiente. Requiere el 667 y se puede ejecutar más de una vez. Si se repite el 667, hay que repetir este.
set lock_timeout = '20s';

create or replace function public.cre_anulado_cobrado(p_credito bigint) returns numeric language sql stable security definer set search_path = '' as $f$
  select coalesce((select sum(r.capital) from public.cre_recibos r where r.credito_id = c.id and r.estado = 'OPERADO'), 0) from public.cre_creditos c
  where c.id = p_credito and c.estado = 'ANULADO' and c.clave_anterior is not null
    and not exists (select 1 from public.partidas_generadas g join public.partidas z on z.id = g.partida_id and z.estado = 'VIGENTE' where g.localidad_id = c.localidad_id and g.origen = 'SALDO DE CRÉDITOS HISTÓRICOS' and g.anio >= extract(year from c.fecha));
$f$;
revoke all on function public.cre_anulado_cobrado(bigint) from public, anon, authenticated;

-- Solo si el 671 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regproc('public.cre_cuenta_ahorro') is null then execute $ant$
create or replace function public.cre_asiento(p_origen text, p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare c public.cre_creditos; l public.cre_liquidacion; r public.cre_recibos; j jsonb := '[]'::jsonb; x record; v_loc bigint; v_org bigint; v_fecha date; v_desc text; v_monto numeric; v_lado text; v_otro text; v_b numeric; v_cartera text; v_puesto numeric := 0; v_est text; v_mig boolean; v_cob numeric := 0;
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
  else raise exception 'Origen no válido.'; end if;
  if v_loc is null then raise exception 'La operación no existe.'; end if;
  select nullif(trim(t.cuenta_cartera), '') into v_cartera from public.cre_tipos t where t.id = c.tipo_id;

  if p_origen = 'CRÉDITO' and v_cob > 0 then
    v_desc := 'CONCESIÓN DEL CRÉDITO ' || c.codigo || ' · ANULADO, POR EL CAPITAL COBRADO';
    j := jsonb_build_array(jsonb_build_object('cuenta', coalesce(v_cartera, public.cre_cuenta(v_loc, 'CARTERA DE CRÉDITOS')), 'debe', v_cob), jsonb_build_object('cuenta', public.cre_cuenta(v_loc, 'DESEMBOLSOS POR PAGAR'), 'haber', v_cob));
  elsif p_origen = 'CRÉDITO' then
    v_desc := 'CONCESIÓN DEL CRÉDITO ' || c.codigo;
    j := jsonb_build_array(jsonb_build_object('cuenta', coalesce(v_cartera, public.cre_cuenta(v_loc, 'CARTERA DE CRÉDITOS')), 'debe', c.monto));
    for x in select retenido, sum(valor) v from public.cre_liquidacion where credito_id = c.id group by retenido order by retenido loop
      j := j || jsonb_build_object('cuenta', public.cre_cuenta(v_loc, case when x.retenido then 'COMPENSACIONES' else 'DESEMBOLSOS POR PAGAR' end), 'haber', x.v); v_puesto := v_puesto + x.v;
    end loop;
    -- El sistema anterior no guardó la liquidación de todos los créditos: lo que falta queda en desembolsos por pagar.
    if v_puesto < c.monto then j := j || jsonb_build_object('cuenta', public.cre_cuenta(v_loc, 'DESEMBOLSOS POR PAGAR'), 'haber', c.monto - v_puesto, 'concepto', v_desc || ' · SIN DETALLE DE LIQUIDACIÓN'); end if;
  elsif p_origen = 'DESEMBOLSO' then
    v_desc := l.concepto || ' · CRÉDITO ' || c.codigo;
    j := jsonb_build_array(jsonb_build_object('cuenta', public.cre_cuenta(v_loc, 'DESEMBOLSOS POR PAGAR'), 'debe', l.valor),
      jsonb_build_object('cuenta', case when l.forma = 'EFECTIVO' then public.cre_cuenta(v_loc, 'CAJA') else public.cre_cuenta_banco(l.cuenta_bancaria_id, v_loc) end, 'haber', l.valor));
  else
    v_desc := format('RECIBO %s-%s · %s', r.serie, r.numero, r.concepto);
    v_lado := case when r.movimiento = 'INGRESO' then 'debe' else 'haber' end; v_otro := case when r.movimiento = 'INGRESO' then 'haber' else 'debe' end;
    v_b := r.cheque + r.deposito + r.transferencia;
    if r.efectivo > 0 then j := j || jsonb_build_object('cuenta', public.cre_cuenta(v_loc, 'CAJA'), v_lado, r.efectivo); end if;
    if v_b > 0 then j := j || jsonb_build_object('cuenta', public.cre_cuenta_banco(r.cuenta_bancaria_id, v_loc), v_lado, v_b); end if;
    if r.compensado > 0 then j := j || jsonb_build_object('cuenta', public.cre_cuenta(v_loc, case when r.tipo = 'PENALIZACIÓN' then 'AHORROS' else 'COMPENSACIONES' end), v_lado, r.compensado); end if;
    for x in select * from (values ('CARTERA DE CRÉDITOS', r.capital), ('INTERESES GANADOS', r.interes), ('OTROS COBROS', r.otros), ('MORA', r.mora), ('GASTOS ADMINISTRATIVOS', r.gastos), ('APORTACIONES', r.aportacion),
      ('AHORROS', r.ahorro), ('CUOTA DE INGRESO', r.ingreso), ('INTERESES PAGADOS', r.interes_ahorro), ('PENALIZACIONES', r.penalizacion)) as y(c, v) where y.v > 0 loop
      j := j || jsonb_build_object('cuenta', case when x.c = 'CARTERA DE CRÉDITOS' and v_cartera is not null then v_cartera else public.cre_cuenta(v_loc, x.c) end, v_otro, x.v, 'concepto', x.c || ' · ' || format('RECIBO %s-%s', r.serie, r.numero));
    end loop;
  end if;
  return jsonb_build_object('org', v_org, 'loc', v_loc, 'fecha', v_fecha, 'monto', v_monto, 'desc', left(v_desc, 300), 'estado', v_est, 'lineas', j,
    'manual', v_mig and exists (select 1 from public.cre_periodos_manuales m where m.localidad_id = v_loc and m.origen = p_origen and m.anio = extract(year from v_fecha) and m.mes = extract(month from v_fecha)));
end;
$f$
$ant$; end if; end $guarda$;

-- Solo si el 671 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regproc('public.cre_cuenta_ahorro') is null then execute $ant$
create or replace function public.cre_partida_vista(p_origen text, p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare a jsonb; v_org bigint; v_loc bigint; v_est text; v jsonb; j jsonb; v_error text;
begin
  select x.o, x.l, x.e into v_org, v_loc, v_est from (
    select organizacion_id o, localidad_id l, estado e from public.cre_creditos where p_origen = 'CRÉDITO' and id = p_id union all
    select organizacion_id, localidad_id, estado from public.cre_liquidacion where p_origen = 'DESEMBOLSO' and id = p_id union all
    select organizacion_id, localidad_id, estado from public.cre_recibos where p_origen = 'RECIBO' and id = p_id) x;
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

-- Solo si el 671 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regproc('public.cre_cuenta_ahorro') is null then execute $ant$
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
)
select o.origen || ':' || o.ref id, o.*, p.id partida_id, p.numero partida_numero, p.mes partida_mes, p.anio partida_anio,
  case when p.id is not null then 'GENERADA' when o.valor = 0 then 'SIN VALOR' when o.migrada and m.id is not null then 'GLOBAL' else 'PENDIENTE' end situacion
from o
left join lateral (select z.id, z.numero, z.mes, z.anio from public.partidas_generadas g join public.partidas z on z.id = g.partida_id and z.estado = 'VIGENTE'
  where g.localidad_id = o.localidad_id and g.referencia_id = o.ref and g.origen = case o.origen when 'CRÉDITO' then 'CRÉDITO' when 'DESEMBOLSO' then 'DESEMBOLSO DE CRÉDITO' else 'RECIBO DE CRÉDITOS' end order by z.id desc limit 1) p on true
left join public.cre_periodos_manuales m on m.localidad_id = o.localidad_id and m.origen = o.origen and m.anio = extract(year from o.fecha) and m.mes = extract(month from o.fecha)
$ant$; end if; end $guarda$;

notify pgrst, 'reload schema';
select 'Créditos Cooperativa: concesión de los créditos anulados con cobros instalada.' resultado;
