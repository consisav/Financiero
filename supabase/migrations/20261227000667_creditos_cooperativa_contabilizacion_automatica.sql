-- Script 667 · Créditos Cooperativa: contabilización automática de las operaciones de crédito.
--   · Al confirmarse un recibo, una concesión o un desembolso se genera su partida; al anularse el recibo, se anula su partida.
--   · Si la partida ya no se puede anular (mes cerrado, definitiva o historia ya saldada) se genera la partida contraria en el mes actual.
--   · Si falta una cuenta o el mes está cerrado, la operación se guarda igual y queda «Pendiente» en Contabilización.
--   · cre_contabilizar_lote contabiliza las operaciones pendientes por tandas; cre_operaciones las lista todas.
-- Requiere 656, 664 y 665. Se puede ejecutar de nuevo; si se repite alguno de esos hay que repetir este. No borra datos.
set lock_timeout = '20s';

-- ---------- 1. Estructura ----------
alter table public.cre_parametros add column if not exists contabiliza_auto boolean not null default true;
alter table public.cre_tipos add column if not exists cuenta_cartera text;
comment on column public.cre_tipos.cuenta_cartera is 'Cuenta de cartera propia del tipo de crédito; vacía usa la del concepto CARTERA DE CRÉDITOS.';
create table if not exists public.cre_periodos_manuales (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones(id),
  localidad_id bigint not null references public.localidades(id),
  anio integer not null, mes integer not null check (mes between 1 and 12),
  origen text not null check (origen in ('CRÉDITO', 'DESEMBOLSO', 'RECIBO')),
  nota text, unique (localidad_id, anio, mes, origen)
);
comment on table public.cre_periodos_manuales is 'Meses cuyas operaciones de crédito ya están en partidas globales hechas a mano: no se vuelven a contabilizar una por una.';
create index if not exists cre_periodos_manuales_org_idx on public.cre_periodos_manuales (organizacion_id);
alter table public.cre_periodos_manuales enable row level security;
drop policy if exists "cre_periodos_manuales: leer" on public.cre_periodos_manuales;
create policy "cre_periodos_manuales: leer" on public.cre_periodos_manuales for select to authenticated
  using ((select public.usuario_activo()) and organizacion_id = any ((select public.cre_organizaciones())::bigint[]));
revoke all on public.cre_periodos_manuales from anon, authenticated;
grant select on public.cre_periodos_manuales to authenticated;

-- Orígenes nuevos de las partidas generadas, sin quitar los que ya hay.
do $$ declare v_def text; v_origenes text[]; begin
  select pg_get_constraintdef(oid) into v_def from pg_constraint where conrelid = 'public.partidas_generadas'::regclass and conname = 'partidas_generadas_origen_check';
  if v_def is null or v_def like '%SALDO DE CRÉDITOS HISTÓRICOS%' then return; end if;
  select array_agg(distinct x) into v_origenes from (select m[1] x from regexp_matches(v_def, '''([^'']+)''', 'g') m
    union select unnest(array['REVERSIÓN · CRÉDITO', 'REVERSIÓN · DESEMBOLSO DE CRÉDITO', 'REVERSIÓN · RECIBO DE CRÉDITOS', 'SALDO DE CRÉDITOS HISTÓRICOS'])) y where x not like '{%';
  select array_agg(distinct x) into v_origenes from (select unnest(v_origenes) x union select unnest(m[1]::text[]) from regexp_matches(v_def, '''({[^'']+})''', 'g') m) y;
  alter table public.partidas_generadas drop constraint partidas_generadas_origen_check;
  execute format('alter table public.partidas_generadas add constraint partidas_generadas_origen_check check (origen in (%s))', (select string_agg(quote_literal(x), ', ' order by x) from unnest(v_origenes) x));
end $$;

-- ---------- 2. Asiento de una operación (no guarda nada) ----------
-- Solo si el 671 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regproc('public.cre_cuenta_ahorro') is null then execute $ant$
create or replace function public.cre_origen_partida(p_origen text) returns text language sql immutable set search_path = '' as $f$
  select case p_origen when 'CRÉDITO' then 'CRÉDITO' when 'DESEMBOLSO' then 'DESEMBOLSO DE CRÉDITO' when 'RECIBO' then 'RECIBO DE CRÉDITOS' end;
$f$
$ant$; end if; end $guarda$;

-- Solo si el 668 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regproc('public.cre_anulado_cobrado') is null then execute $ant$
create or replace function public.cre_asiento(p_origen text, p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare c public.cre_creditos; l public.cre_liquidacion; r public.cre_recibos; j jsonb := '[]'::jsonb; x record; v_loc bigint; v_org bigint; v_fecha date; v_desc text; v_monto numeric; v_lado text; v_otro text; v_b numeric; v_cartera text; v_puesto numeric := 0; v_est text; v_mig boolean;
begin
  if p_origen = 'CRÉDITO' then
    select * into c from public.cre_creditos where id = p_id;
    v_loc := c.localidad_id; v_org := c.organizacion_id; v_fecha := c.fecha; v_monto := c.monto; v_est := case when c.estado = 'ANULADO' then 'ANULADO' else 'OPERADO' end; v_mig := c.clave_anterior is not null;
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

  if p_origen = 'CRÉDITO' then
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

create or replace function public.cre_partida_vigente(p_loc bigint, p_origen text, p_id bigint) returns bigint language sql stable security definer set search_path = '' as $f$
  select p.id from public.partidas_generadas g join public.partidas p on p.id = g.partida_id and p.estado = 'VIGENTE'
  where g.localidad_id = p_loc and g.origen = public.cre_origen_partida(p_origen) and g.referencia_id = p_id order by p.id desc limit 1;
$f$;

-- ---------- 3. Generar la partida ----------
create or replace function public.cre_contabilizar_int(p_origen text, p_id bigint) returns bigint language plpgsql security definer set search_path = '' as $f$
declare a jsonb := public.cre_asiento(p_origen, p_id); v_loc bigint := (a->>'loc')::bigint; f date := (a->>'fecha')::date; v_id bigint;
begin
  if a->>'estado' <> 'OPERADO' then raise exception '%', case when p_origen = 'DESEMBOLSO' and a->>'estado' = 'PENDIENTE' then 'Solo se contabiliza un desembolso pagado.' else 'La operación está anulada.' end; end if;
  if (a->>'monto')::numeric = 0 then raise exception 'La operación no tiene valor: no lleva partida.'; end if;
  if (a->>'manual')::boolean then raise exception 'La operación ya está en la partida global de %/%, hecha a mano.', extract(month from f), extract(year from f); end if;
  perform pg_advisory_xact_lock(4804, v_loc::integer);
  if public.cre_partida_vigente(v_loc, p_origen, p_id) is not null then raise exception 'La operación ya tiene su partida vigente.'; end if;
  v_id := public.con_generar_partida_int(v_loc, extract(year from f)::integer, extract(month from f)::integer, 'PD', a->>'desc', a->'lineas', public.cre_origen_partida(p_origen), p_id, (a->>'monto')::numeric, (f + time '12:00') at time zone 'America/Guatemala', 'PARTIDA DEL MES', null, null);
  if p_origen = 'DESEMBOLSO' then update public.cre_liquidacion set partida_id = v_id where id = p_id;
  elsif p_origen = 'RECIBO' then update public.cre_recibos set partida_id = v_id where id = p_id; end if;
  return v_id;
end;
$f$;

-- Solo si el 671 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regproc('public.cre_cuenta_ahorro') is null then execute $ant$
create or replace function public.cre_contabilizar(p_origen text, p_id bigint) returns bigint language plpgsql security definer set search_path = '' as $f$
begin
  perform public.cre_exige((select x.o from (
    select organizacion_id o from public.cre_creditos where p_origen = 'CRÉDITO' and id = p_id union all
    select organizacion_id from public.cre_liquidacion where p_origen = 'DESEMBOLSO' and id = p_id union all
    select organizacion_id from public.cre_recibos where p_origen = 'RECIBO' and id = p_id) x));
  return public.cre_contabilizar_int(p_origen, p_id);
end;
$f$
$ant$; end if; end $guarda$;

-- ---------- 4. Anular la partida de una operación ----------
create or replace function public.cre_descontabilizar_int(p_loc bigint, p_origen text, p_id bigint, p_motivo text) returns bigint language plpgsql security definer set search_path = '' as $f$
declare p public.partidas; j jsonb; a jsonb; v_hoy date := public.cre_hoy(); v_desc text; v_monto numeric; v_quien text := coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA');
begin
  select * into p from public.partidas where id = public.cre_partida_vigente(p_loc, p_origen, p_id) for update;
  if p.id is not null then
    if not p.definitiva and not public.periodo_cerrado(p.localidad_id, p.anio, p.mes)
       and not exists (select 1 from public.partidas_generadas g join public.partidas z on z.id = g.partida_id and z.estado = 'VIGENTE' where g.localidad_id = p_loc and g.origen = 'SALDO DE CRÉDITOS HISTÓRICOS' and g.anio = p.anio) then
      perform set_config('fin.partida', 'si', true);
      update public.partidas set estado = 'ANULADA', aprobada = false, anulada_por = v_quien, anulada_en = now(), motivo_anulacion = coalesce(nullif(trim(p_motivo), ''), 'OPERACIÓN ANULADA') where id = p.id;
      perform set_config('fin.partida', '', true);
      return p.id;
    end if;
    select jsonb_agg(jsonb_build_object('cuenta', c.codigo, 'debe', l.haber, 'haber', l.debe, 'centro_id', l.centro_id, 'concepto', l.concepto) order by l.linea) into j from public.partida_lineas l join public.cuentas c on c.id = l.cuenta_id where l.partida_id = p.id;
    v_desc := format('REVERSIÓN DE LA PARTIDA %s DE %s/%s · %s', p.numero, p.mes, p.anio, p.descripcion); v_monto := p.total_debe;
  else
    -- Sin partida propia solo hay que revertir lo que ya está en una partida global hecha a mano.
    if not exists (select 1 from public.cre_periodos_manuales m where m.localidad_id = p_loc and m.origen = p_origen) then return null; end if;
    a := public.cre_asiento(p_origen, p_id); v_monto := (a->>'monto')::numeric;
    if not (a->>'manual')::boolean or v_monto = 0 then return null; end if;
    select jsonb_agg((e - 'debe' - 'haber') || jsonb_build_object('debe', coalesce(e->'haber', '0'::jsonb), 'haber', coalesce(e->'debe', '0'::jsonb))) into j from jsonb_array_elements(a->'lineas') e;
    v_desc := 'REVERSIÓN · ' || (a->>'desc');
  end if;
  return public.con_generar_partida_int(p_loc, extract(year from v_hoy)::integer, extract(month from v_hoy)::integer, 'PD', left(v_desc, 300), j, 'REVERSIÓN · ' || public.cre_origen_partida(p_origen), p_id, v_monto, now(), 'PARTIDA DEL MES', null, null);
end;
$f$;

-- ---------- 5. Generación y anulación automáticas ----------
create or replace function public.cre_contabilizar_al_confirmar() returns trigger language plpgsql security definer set search_path = '' as $f$
begin
  if exists (select 1 from public.cre_parametros where localidad_id = new.localidad_id and not contabiliza_auto) then return null; end if;
  -- Lo cargado del sistema anterior se contabiliza por tandas, no fila por fila.
  if tg_op = 'INSERT' and new.clave_anterior is not null then return null; end if;
  begin
    perform public.cre_contabilizar_int(tg_argv[0], new.id);
  exception when others then
    -- La operación no se detiene: queda pendiente y Contabilización muestra el motivo.
    raise warning 'Partida pendiente de % %: %', tg_argv[0], new.id, sqlerrm;
  end;
  return null;
end;
$f$;
create or replace function public.cre_descontabilizar_al_anular() returns trigger language plpgsql security definer set search_path = '' as $f$
begin perform public.cre_descontabilizar_int(new.localidad_id, tg_argv[0], new.id, to_jsonb(new)->>'motivo_anulacion'); return null; end;
$f$;
drop trigger if exists cre_recibos_contabilizar on public.cre_recibos;
create constraint trigger cre_recibos_contabilizar after insert on public.cre_recibos deferrable initially deferred for each row when (new.estado = 'OPERADO') execute function public.cre_contabilizar_al_confirmar('RECIBO');
drop trigger if exists cre_recibos_descontabilizar on public.cre_recibos;
create trigger cre_recibos_descontabilizar after update of estado on public.cre_recibos for each row when (old.estado = 'OPERADO' and new.estado = 'ANULADO') execute function public.cre_descontabilizar_al_anular('RECIBO');
drop trigger if exists cre_creditos_contabilizar on public.cre_creditos;
create constraint trigger cre_creditos_contabilizar after insert on public.cre_creditos deferrable initially deferred for each row when (new.estado <> 'ANULADO') execute function public.cre_contabilizar_al_confirmar('CRÉDITO');
drop trigger if exists cre_creditos_descontabilizar on public.cre_creditos;
create trigger cre_creditos_descontabilizar after update of estado on public.cre_creditos for each row when (old.estado <> 'ANULADO' and new.estado = 'ANULADO') execute function public.cre_descontabilizar_al_anular('CRÉDITO');
drop trigger if exists cre_liquidacion_contabilizar_i on public.cre_liquidacion;
create constraint trigger cre_liquidacion_contabilizar_i after insert on public.cre_liquidacion deferrable initially deferred for each row when (new.estado = 'PAGADO' and not new.retenido) execute function public.cre_contabilizar_al_confirmar('DESEMBOLSO');
drop trigger if exists cre_liquidacion_contabilizar on public.cre_liquidacion;
create constraint trigger cre_liquidacion_contabilizar after update of estado on public.cre_liquidacion deferrable initially deferred for each row when (old.estado <> 'PAGADO' and new.estado = 'PAGADO' and not new.retenido) execute function public.cre_contabilizar_al_confirmar('DESEMBOLSO');
drop trigger if exists cre_liquidacion_descontabilizar on public.cre_liquidacion;
create trigger cre_liquidacion_descontabilizar after update of estado on public.cre_liquidacion for each row when (old.estado = 'PAGADO' and new.estado <> 'PAGADO' and not new.retenido) execute function public.cre_descontabilizar_al_anular('DESEMBOLSO');

-- ---------- 6. Lista de operaciones y su partida ----------
-- Solo si el 668 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regproc('public.cre_anulado_cobrado') is null then execute $ant$
create or replace view public.cre_operaciones with (security_invoker = true) as
with o as (
  select 'CRÉDITO'::text origen, c.id ref, c.organizacion_id, c.localidad_id, c.id credito_id, c.fecha, 'Concesión del crédito ' || c.codigo operacion, c.monto valor, c.clave_anterior is not null migrada from public.cre_creditos c where c.estado <> 'ANULADO'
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
revoke all on public.cre_operaciones from anon, authenticated; grant select on public.cre_operaciones to authenticated;

-- ---------- 7. Partida de una operación para la pantalla ----------
-- Solo si el 668 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regproc('public.cre_anulado_cobrado') is null then execute $ant$
create or replace function public.cre_partida_vista(p_origen text, p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare a jsonb; v_org bigint; v_loc bigint; v_est text; v jsonb; j jsonb; v_error text;
begin
  select x.o, x.l, x.e into v_org, v_loc, v_est from (
    select organizacion_id o, localidad_id l, estado e from public.cre_creditos where p_origen = 'CRÉDITO' and id = p_id union all
    select organizacion_id, localidad_id, estado from public.cre_liquidacion where p_origen = 'DESEMBOLSO' and id = p_id union all
    select organizacion_id, localidad_id, estado from public.cre_recibos where p_origen = 'RECIBO' and id = p_id) x;
  if v_org is null or not (v_org = any (public.cre_organizaciones())) then raise exception 'No tienes acceso a esta operación.'; end if;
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

-- ---------- 8. Contabilizar por tandas ----------
create or replace function public.cre_contabilizar_lote_int(p_loc bigint, p_desde date, p_hasta date, p_origen text, p_limite integer, p_omitir text[]) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare x record; n integer := 0; v_mal jsonb := '[]'::jsonb; v_vistas integer := 0; v_lim integer := least(greatest(coalesce(p_limite, 200), 1), 2000);
begin
  for x in select o.id, o.origen, o.ref, o.operacion from public.cre_operaciones o
    where o.localidad_id = p_loc and o.situacion = 'PENDIENTE' and (p_desde is null or o.fecha >= p_desde) and (p_hasta is null or o.fecha <= p_hasta) and (p_origen is null or o.origen = p_origen) and not (o.id = any (coalesce(p_omitir, '{}')))
    order by o.fecha, case o.origen when 'CRÉDITO' then 1 when 'DESEMBOLSO' then 2 else 3 end, o.ref limit v_lim loop
    v_vistas := v_vistas + 1;
    begin perform public.cre_contabilizar_int(x.origen, x.ref); n := n + 1;
    exception when others then v_mal := v_mal || jsonb_build_object('id', x.id, 'operacion', x.operacion, 'motivo', sqlerrm); end;
  end loop;
  return jsonb_build_object('hechas', n, 'errores', v_mal, 'fin', v_vistas < v_lim);
end;
$f$;
create or replace function public.cre_contabilizar_lote(p_loc bigint, p_desde date default null, p_hasta date default null, p_origen text default null, p_limite integer default 200, p_omitir text[] default '{}') returns jsonb language plpgsql security definer set search_path = '' as $f$
begin perform public.cre_exige((select organizacion_id from public.localidades where id = p_loc)); return public.cre_contabilizar_lote_int(p_loc, p_desde, p_hasta, p_origen, least(p_limite, 300), p_omitir); end;
$f$;

-- ---------- 9. Saldar la historia de un año que la partida inicial siguiente ya trae ----------
create or replace function public.cre_saldar_historia(p_loc bigint, p_anio integer) returns bigint language plpgsql security definer set search_path = '' as $f$
declare j jsonb; v numeric;
begin
  select jsonb_agg(jsonb_build_object('cuenta', x.codigo, 'debe', greatest(-x.s, 0), 'haber', greatest(x.s, 0)) order by x.codigo), sum(greatest(x.s, 0)) into j, v from (
    select c.codigo, sum(l.debe - l.haber) s from public.partidas_generadas g join public.partidas p on p.id = g.partida_id and p.estado = 'VIGENTE' join public.partida_lineas l on l.partida_id = p.id join public.cuentas c on c.id = l.cuenta_id
    where g.localidad_id = p_loc and g.anio = p_anio and g.origen in ('CRÉDITO', 'DESEMBOLSO DE CRÉDITO', 'RECIBO DE CRÉDITOS') group by c.codigo having sum(l.debe - l.haber) <> 0) x;
  if j is null then return null; end if;
  return public.con_generar_partida_int(p_loc, p_anio, 12, 'PD', format('SALDO DE LOS CRÉDITOS HISTÓRICOS DE %s: YA VIENEN EN LA PARTIDA INICIAL DEL AÑO SIGUIENTE', p_anio), j, 'SALDO DE CRÉDITOS HISTÓRICOS', p_anio, v, make_timestamptz(p_anio, 12, 31, 12, 0, 0, 'America/Guatemala'), 'PARTIDA DE CIERRE', null, null);
end;
$f$;

-- ---------- 10. Anular y reversar un recibo: su partida se anula sola ----------
create or replace function public.cre_anular_recibo(p_recibo bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare r public.cre_recibos; c public.cre_creditos; m public.aho_movimientos;
begin
  select * into r from public.cre_recibos where id = p_recibo for update;
  perform public.cre_exige(r.organizacion_id);
  if r.estado = 'ANULADO' then raise exception 'El recibo ya está anulado.'; end if;
  if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo de la anulación.'; end if;
  if r.tipo in ('COMPENSACIÓN', 'PENALIZACIÓN') then raise exception 'Este recibo lo creó un proceso y no se anula por separado.'; end if;
  -- Un pago de crédito sigue las reglas de «Reversar pago»: solo el último activo, y las cuotas vuelven a sus valores anteriores.
  if r.credito_id is not null and r.movimiento = 'INGRESO' then perform public.cre_reversar_int(r.id, p_motivo); return; end if;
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
$f$;
create or replace function public.cre_reversar_int(p_recibo bigint, p_motivo text) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare r public.cre_recibos; c public.cre_creditos; u public.cre_recibos; q record; v_desde integer; v_extra numeric := 0; v_x numeric; v_antes jsonb; v_cred jsonb; v_cambios jsonb; v_calculado boolean := false;
begin
  select * into c from public.cre_creditos where id = (select credito_id from public.cre_recibos where id = p_recibo) for update;
  if c.id is null then raise exception 'El recibo no es un pago de crédito.'; end if;
  select * into r from public.cre_recibos where id = p_recibo for update;
  if r.estado = 'ANULADO' then raise exception 'El recibo %-% ya está anulado.', r.serie, r.numero; end if;
  if r.id is distinct from public.cre_ultimo_pago(c.id) then
    select * into u from public.cre_recibos where id = public.cre_ultimo_pago(c.id);
    raise exception 'Solo se reversa el último pago activo del crédito %: es el recibo %-% del %.', c.codigo, u.serie, u.numero, to_char(u.fecha, 'DD/MM/YYYY');
  end if;
  if r.tipo not in ('CUOTA', 'CAPITAL') then raise exception 'El último pago lo creó otro proceso (%) y no se reversa por separado.', lower(r.tipo); end if;
  if c.estado not in ('ACTIVO', 'JURÍDICO', 'FINALIZADO') then raise exception 'El crédito está % y sus pagos ya no se reversan.', lower(c.estado); end if;
  if c.congelado_en is not null then raise exception 'El crédito está congelado: descongélalo para reversar el pago.'; end if;
  perform 1 from public.cre_cuotas where credito_id = c.id order by numero for update;
  select jsonb_object_agg(k.id::text, to_jsonb(k)) into v_antes from public.cre_cuotas k where k.credito_id = c.id;
  v_cred := public.cre_foto_credito(c.id); v_desde := public.cre_desde(c.id, r.fecha);

  if r.tipo = 'CAPITAL' and r.respaldo ? 'cuotas' then
    if exists (select 1 from public.cre_eventos where credito_id = c.id and automatico and id > (r.respaldo->>'evento')::bigint and evento in ('EXONERAR INTERÉS', 'FECHA', 'AMPLIAR', 'MORA', 'EXONERAR MORA')) then raise exception 'El crédito se ajustó después de este abono a capital: ya no se puede reversar.'; end if;
    update public.cre_cuotas k set interes = (x->>'interes')::numeric, capital = (x->>'capital')::numeric, otros = (x->>'otros')::numeric from jsonb_array_elements(r.respaldo->'cuotas') x where k.id = (x->>'id')::bigint;
    update public.cre_creditos set abonos_capital = abonos_capital - r.capital where id = c.id;
  elsif r.tipo = 'CAPITAL' then
    if r.valor <> r.capital then raise exception 'El recibo tiene otros cobros además del capital y no se puede reversar con este proceso.'; end if;
    v_extra := r.capital;
  else
    if not exists (select 1 from public.cre_recibo_lineas where recibo_id = r.id) then raise exception 'El recibo no tiene el detalle de las cuotas que pagó.'; end if;
    for q in select l.cuota_id, sum(l.capital) capital, sum(l.interes) interes, sum(l.otros) otros, sum(l.mora) mora, sum(l.gastos) gastos, k.numero, k.pag_capital, k.pag_interes, k.pag_otros, k.pag_mora, k.pag_gastos
      from public.cre_recibo_lineas l join public.cre_cuotas k on k.id = l.cuota_id where l.recibo_id = r.id group by l.cuota_id, k.id order by k.numero loop
      if q.interes > q.pag_interes or q.otros > q.pag_otros or q.mora > q.pag_mora or q.gastos > q.pag_gastos then raise exception 'La cuota No. % ya no tiene abonado lo que dice el recibo: revisa el crédito antes de reversar.', q.numero; end if;
      -- En lo migrado, el capital pagado de más en una cuota se guardó como abono a capital.
      v_x := 0;
      if r.clave_anterior is not null then
        select least(q.capital, greatest(0, sum(l.capital) - q.pag_capital)) into v_x from public.cre_recibo_lineas l join public.cre_recibos z on z.id = l.recibo_id and z.estado = 'OPERADO' where l.cuota_id = q.cuota_id;
      end if;
      if q.capital - v_x > q.pag_capital then raise exception 'La cuota No. % ya no tiene abonado lo que dice el recibo: revisa el crédito antes de reversar.', q.numero; end if;
      update public.cre_cuotas set pag_capital = pag_capital - (q.capital - v_x), pag_interes = pag_interes - q.interes, pag_otros = pag_otros - q.otros, pag_mora = pag_mora - q.mora, pag_gastos = pag_gastos - q.gastos where id = q.cuota_id;
      v_extra := v_extra + v_x;
    end loop;
  end if;
  if v_extra > 0 then
    if v_extra > c.abonos_capital then raise exception 'El crédito tiene abonos a capital por Q % y el recibo dice Q %: revisa el crédito antes de reversar.', c.abonos_capital, v_extra; end if;
    perform public.cre_devolver_capital(c.id, v_extra, v_desde); v_calculado := true;
  end if;
  if c.estado = 'FINALIZADO' and exists (select 1 from public.cre_cuotas where credito_id = c.id and saldo > 0) then update public.cre_creditos set estado = 'ACTIVO' where id = c.id; end if;
  perform public.cre_evento_int(c.id, 'PAGO REVERSADO', format('Recibo %s-%s del %s por Q %s. Motivo: %s', r.serie, r.numero, to_char(r.fecha, 'DD/MM/YYYY'), r.valor, trim(p_motivo)));
  perform set_config('cre.reversar', r.id::text, true);
  update public.cre_recibos set estado = 'ANULADO', motivo_anulacion = trim(p_motivo), anulado_en = now() where id = r.id;
  perform set_config('cre.reversar', '', true);
  select jsonb_agg(jsonb_build_object('numero', k.numero, 'fecha_pago', k.fecha_pago, 'antes', v_antes->(k.id::text), 'despues', to_jsonb(k)) order by k.numero) into v_cambios
  from public.cre_cuotas k where k.credito_id = c.id and to_jsonb(k) - 'modificado_en' - 'modificado_por' - 'modificado_por_nombre' is distinct from (v_antes->(k.id::text)) - 'modificado_en' - 'modificado_por' - 'modificado_por_nombre';
  return jsonb_build_object('recibo', r.id, 'calculado', v_calculado, 'antes', v_cred, 'despues', public.cre_foto_credito(c.id), 'cuotas', coalesce(v_cambios, '[]'::jsonb));
end;
$f$;

-- ---------- 11. Permisos ----------
do $$ declare f text; begin
  foreach f in array array['cre_asiento(text,bigint)', 'cre_partida_vigente(bigint,text,bigint)', 'cre_contabilizar_int(text,bigint)', 'cre_descontabilizar_int(bigint,text,bigint,text)', 'cre_contabilizar_al_confirmar()', 'cre_descontabilizar_al_anular()', 'cre_contabilizar_lote_int(bigint,date,date,text,integer,text[])', 'cre_saldar_historia(bigint,integer)', 'cre_reversar_int(bigint,text)'] loop
    execute format('revoke execute on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['cre_contabilizar(text,bigint)', 'cre_partida_vista(text,bigint)', 'cre_contabilizar_lote(bigint,date,date,text,integer,text[])', 'cre_anular_recibo(bigint,text)'] loop
    execute format('revoke execute on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ---------- 12. Cuentas contables de cada empresa ----------
-- Empresa 1-01: cuentas propias, para que los créditos no se mezclen con sus demás operaciones.
insert into public.cuentas (catalogo_id, codigo, nombre, cuenta_mayor_id, integra)
select k.id, x.codigo, x.nombre, m.id, false
from public.catalogos_cuentas k join public.localidades l on l.id = k.localidad_id and l.organizacion_id = 1 and l.id = 1 and k.activo
cross join (values ('10101', '1010110', 'BANCOS · CRÉDITOS COOPERATIVA'), ('10101', '1010111', 'CAJA · CRÉDITOS COOPERATIVA'), ('10102', '1010210', 'CARTERA DE CRÉDITOS COOPERATIVA'), ('20104', '2010410', 'DESEMBOLSOS DE CRÉDITOS POR PAGAR'), ('20104', '2010411', 'AHORROS DE ASOCIADOS'),
  ('30101', '3010110', 'APORTACIONES DE ASOCIADOS'), ('70101', '7010110', 'INTERESES DE CRÉDITOS COOPERATIVA'), ('70101', '7010111', 'MORA DE CRÉDITOS COOPERATIVA'), ('70101', '7010112', 'GASTOS ADMINISTRATIVOS DE CRÉDITOS COOPERATIVA'), ('70101', '7010113', 'OTROS COBROS DE CRÉDITOS COOPERATIVA')) x(mayor, codigo, nombre)
join public.cuentas m on m.catalogo_id = k.id and m.codigo = x.mayor
where not exists (select 1 from public.cuentas c where c.catalogo_id = k.id and c.codigo = x.codigo);

-- Solo llena lo que está vacío y existe en el catálogo activo: lo que elija el contador no se cambia.
with p(loc, concepto, codigo) as (
  select 1::bigint, a.* from (values ('CARTERA DE CRÉDITOS', '1010210'), ('INTERESES GANADOS', '7010110'), ('MORA', '7010111'), ('GASTOS ADMINISTRATIVOS', '7010112'), ('OTROS COBROS', '7010113'), ('APORTACIONES', '3010110'), ('AHORROS', '2010411'), ('CUOTA DE INGRESO', '7010113'), ('INTERESES PAGADOS', '8010101'), ('PENALIZACIONES', '7010113'), ('CAJA', '1010111'), ('BANCO', '1010110'), ('DESEMBOLSOS POR PAGAR', '2010410'), ('COMPENSACIONES', '2010410')) a
  union all select 5, a.* from (values ('CARTERA DE CRÉDITOS', '103101020106'), ('INTERESES GANADOS', '601101030201'), ('MORA', '601101040201'), ('GASTOS ADMINISTRATIVOS', '601102010201'), ('OTROS COBROS', '61310301'), ('APORTACIONES', '50110101'), ('AHORROS', '3011020101'), ('CUOTA DE INGRESO', '305101050499'), ('INTERESES PAGADOS', '7011010103'), ('PENALIZACIONES', '61310301'), ('CAJA', '10110101'), ('BANCO', '1011030104'), ('DESEMBOLSOS POR PAGAR', '30510113'), ('COMPENSACIONES', '30510113')) a
  union all select 6, a.* from (values ('CARTERA DE CRÉDITOS', '112010101'), ('INTERESES GANADOS', '4110101'), ('MORA', '4110102'), ('GASTOS ADMINISTRATIVOS', '4110103'), ('OTROS COBROS', '4110104'), ('APORTACIONES', '2110501'), ('AHORROS', '2110501'), ('CUOTA DE INGRESO', '4110115'), ('PENALIZACIONES', '4110116'), ('CAJA', '1110101'), ('BANCO', '1110304'), ('DESEMBOLSOS POR PAGAR', '2110111'), ('COMPENSACIONES', '2110111')) a
  union all select 7, a.* from (values ('CARTERA DE CRÉDITOS', '112010101'), ('INTERESES GANADOS', '4110101'), ('MORA', '4110102'), ('GASTOS ADMINISTRATIVOS', '4110103'), ('OTROS COBROS', '4110104'), ('APORTACIONES', '2110501'), ('AHORROS', '2110501'), ('CUOTA DE INGRESO', '4110104'), ('PENALIZACIONES', '4110104'), ('CAJA', '1110101'), ('BANCO', '1110304'), ('DESEMBOLSOS POR PAGAR', '2110109'), ('COMPENSACIONES', '2110109')) a)
update public.cre_cuentas q set cuenta_codigo = p.codigo from p
where q.localidad_id = p.loc and q.concepto = p.concepto and nullif(trim(q.cuenta_codigo), '') is null
  and exists (select 1 from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id where k.localidad_id = p.loc and k.activo and c.codigo = p.codigo and c.vigente);
-- Los créditos solo fiduciarios llevan su propia cuenta de cartera.
update public.cre_tipos t set cuenta_cartera = x.codigo from (values (5::bigint, '103101020101'), (6, '112010102'), (7, '112010102')) x(loc, codigo)
where t.localidad_id = x.loc and t.nombre like '%FIDUCIARI%' and t.nombre not like '%HIPOTEC%' and nullif(trim(t.cuenta_cartera), '') is null
  and exists (select 1 from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id where k.localidad_id = x.loc and k.activo and c.codigo = x.codigo and c.vigente);

-- Meses de 5-01 cuyos créditos ya están en partidas globales hechas a mano.
insert into public.cre_periodos_manuales (organizacion_id, localidad_id, anio, mes, origen, nota)
select l.organizacion_id, l.id, x.anio, x.mes, o.origen, 'Registrado en las partidas globales del mes'
from public.localidades l cross join (values (2025, 1), (2025, 2), (2025, 3), (2025, 4), (2025, 5), (2026, 1), (2026, 2)) x(anio, mes) cross join (values ('CRÉDITO'), ('DESEMBOLSO'), ('RECIBO')) o(origen)
where l.id = 5 and l.organizacion_id = 5 and not (x.anio = 2025 and x.mes = 5 and o.origen <> 'RECIBO') on conflict do nothing;

notify pgrst, 'reload schema';
select 'Créditos Cooperativa: contabilización automática instalada.' as resultado;
