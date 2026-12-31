-- 758 · Boletas de pago: el correlativo de las cargas solo cuenta las activas.
--   Una carga está activa mientras le quede al menos un documento cargado o registrado. Al eliminarse completa libera su número y
--   pasa a la serie de eliminadas (SIGLAS-AÑO-MES-E001), que se consulta en la Bitácora; la siguiente carga toma el menor número
--   libre. Al restaurarla vuelve a su número si sigue libre, o toma el que siga.
--   La primera vez ordena las cargas activas que ya existen: 001, 002, 003… en el orden en que se cargaron.
-- Se puede volver a ejecutar; no borra nada. Requiere 757.
begin;
alter table public.banco_boleta_maestro add column if not exists activa boolean not null default true;
alter table public.banco_boleta_maestro add column if not exists correlativo_previo integer;

do $$ begin
  if not exists (select 1 from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum where d.adrelid = 'public.banco_boleta_maestro'::regclass and a.attname = 'codigo' and pg_get_expr(d.adbin, d.adrelid) like '%activa%') then
    drop view if exists public.banco_boleta_bitacora; drop view if exists public.banco_boleta_cargas_reporte;
    alter table public.banco_boleta_maestro drop column codigo;
    alter table public.banco_boleta_maestro drop constraint if exists banco_boleta_maestro_localidad_id_siglas_anio_mes_correlati_key;
    alter table public.banco_boleta_maestro drop constraint if exists banco_boleta_maestro_localidad_id_siglas_anio_mes_correlativo_key;
    alter table public.banco_boleta_maestro add column codigo text generated always as (siglas || '-' || anio::text || '-' || lpad(mes::text, 2, '0') || '-' || case when activa then '' else 'E' end || case when correlativo < 1000 then lpad(correlativo::text, 3, '0') else correlativo::text end) stored;
    update public.banco_boleta_maestro m set correlativo_previo = correlativo, activa = exists (select 1 from public.banco_boleta_detalle d where d.maestro_id = m.id and d.linea is not null and (d.carga_id is not null or d.boleta_id is not null));
    update public.banco_boleta_maestro set correlativo = correlativo + 1000000 where activa;
    update public.banco_boleta_maestro m set correlativo = x.n from (select id, row_number() over (partition by localidad_id, siglas, anio, mes order by creado_en, id) n from public.banco_boleta_maestro where activa) x where x.id = m.id;
  end if;
end $$;
create unique index if not exists banco_boleta_maestro_numero on public.banco_boleta_maestro (localidad_id, siglas, anio, mes, activa, correlativo);

-- La carga que corresponde a un documento: la de la misma sesión y banco, o una nueva con el correlativo que sigue en el mes.
create or replace function public.banco_boleta_maestro_de(p_org bigint, p_loc bigint, p_cuenta bigint, p_banco text, p_sesion text, p_usuario text, p_en timestamptz) returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_s text; v_id bigint; v_f timestamp := p_en at time zone 'America/Guatemala'; v_n integer;
begin
  select coalesce(nullif(regexp_replace(translate(upper(b.siglas), '&ÁÉÍÓÚÜÑ', 'YAEIOUUN'), '[^A-Z0-9]', '', 'g'), ''), public.banco_siglas_de(b.nombre)) into v_s
    from public.cuentas_bancarias c join public.bancos b on b.id = c.banco_id where c.id = p_cuenta;
  v_s := coalesce(v_s, public.banco_siglas_de(p_banco), 'SIN');
  perform pg_advisory_xact_lock(757, p_loc::integer);
  -- Sin sesión (lo anterior a este registro): los del mismo usuario con menos de diez minutos de diferencia son una carga.
  select m.id into v_id from public.banco_boleta_maestro m where m.localidad_id = p_loc and m.siglas = v_s
    and ((p_sesion is not null and m.sesion = p_sesion) or (p_sesion is null and m.sesion is null and m.usuario is not distinct from p_usuario and p_en between m.creado_en and m.creado_en + interval '10 minutes')) order by m.id desc limit 1;
  if v_id is null then
    -- El menor número libre entre las cargas activas del mes: las eliminadas no cuentan (758).
    select min(n) into v_n from generate_series(1, (select count(*)::integer + 1 from public.banco_boleta_maestro)) n where not exists (select 1 from public.banco_boleta_maestro x where x.activa and x.correlativo = n and x.localidad_id = p_loc and x.siglas = v_s and x.anio = extract(year from v_f)::integer and x.mes = extract(month from v_f)::integer);
    insert into public.banco_boleta_maestro (organizacion_id, localidad_id, siglas, anio, mes, correlativo, sesion, usuario, creado_en)
    values (p_org, p_loc, v_s, extract(year from v_f)::integer, extract(month from v_f)::integer, v_n, p_sesion, p_usuario, p_en) returning id into v_id;
  end if;
  return v_id;
end $$;

-- Al eliminar o restaurar documentos, la carga se activa o se desactiva y toma el número que le toca. Se revisa al terminar la operación.
create or replace function public.banco_boleta_maestro_activa_tg() returns trigger language plpgsql security definer set search_path = '' as $$
declare m public.banco_boleta_maestro; v_a boolean; v_n integer;
begin
  select * into m from public.banco_boleta_maestro where id = new.maestro_id;
  perform pg_advisory_xact_lock(757, m.localidad_id::integer);
  select * into m from public.banco_boleta_maestro where id = new.maestro_id for update;
  v_a := exists (select 1 from public.banco_boleta_detalle d where d.maestro_id = m.id and d.linea is not null and (d.carga_id is not null or d.boleta_id is not null));
  if v_a = m.activa then return null; end if;
  -- Su número anterior si está libre en la otra serie; si no, el menor libre.
  select n into v_n from generate_series(1, greatest(m.correlativo, m.correlativo_previo, (select count(*)::integer from public.banco_boleta_maestro)) + 1) n
    where not exists (select 1 from public.banco_boleta_maestro x where x.activa = v_a and x.correlativo = n and x.localidad_id = m.localidad_id and x.siglas = m.siglas and x.anio = m.anio and x.mes = m.mes)
    order by n <> (case when v_a then coalesce(m.correlativo_previo, m.correlativo) else m.correlativo end), n limit 1;
  update public.banco_boleta_maestro set activa = v_a, correlativo = v_n, correlativo_previo = m.correlativo where id = m.id;
  return null;
end $$;
revoke all on function public.banco_boleta_maestro_activa_tg() from public, anon, authenticated;
drop trigger if exists banco_boleta_detalle_activa on public.banco_boleta_detalle;
create constraint trigger banco_boleta_detalle_activa after insert or update of carga_id, boleta_id on public.banco_boleta_detalle deferrable initially deferred for each row execute function public.banco_boleta_maestro_activa_tg();

-- Reporte: un renglón por documento, con su carga, su estado de hoy y, si es duplicado, el original.
create or replace view public.banco_boleta_cargas_reporte with (security_invoker = true) as
select d.id, d.organizacion_id, d.localidad_id, d.maestro_id, m.codigo, m.siglas, m.anio, m.mes, m.correlativo, m.usuario, m.creado_en as cargada_en, d.linea,
  case when d.linea is not null then m.codigo || '/' || d.linea end as documento, d.resultado, d.carga_id, d.boleta_id, d.archivo, d.ruta,
  coalesce(b.cuenta_bancaria_id, k.id, d.cuenta_bancaria_id) as cuenta_bancaria_id, coalesce(b.lote, c.datos ->> 'lote', d.lote) as lote, coalesce(b.fecha, d.fecha) as fecha, coalesce(b.valor, d.valor) as valor,
  b.numero as boleta_numero, b.nota_folio, b.partida_mes, b.partida_numero, coalesce(b.sin_liquidar, 0) as sin_liquidar,
  case when d.resultado <> 'CARGADO' then d.resultado when b.id is not null then b.paso when c.id is not null then 'CARGADA' else 'ELIMINADA' end as estado,
  d.motivo, d.original_id, case when o.id is not null then om.codigo || '/' || o.linea end as original
from public.banco_boleta_detalle d join public.banco_boleta_maestro m on m.id = d.maestro_id
  left join public.banco_boletas_vista b on b.id = d.boleta_id left join public.banco_boleta_cargas c on c.id = d.carga_id
  left join public.cuentas_bancarias k on b.id is null and k.id::text = c.datos ->> 'cuenta_bancaria_id'
  left join public.banco_boleta_detalle o on o.id = d.original_id left join public.banco_boleta_maestro om on om.id = o.maestro_id;

-- Bitácora: eliminaciones y reversiones con su carga, su documento y lo que pasó después.
create or replace view public.banco_boleta_bitacora with (security_invoker = true) as
select 'E' || e.id as clave, 'ELIMINACION' as evento, e.id, e.organizacion_id, e.localidad_id, e.numero, e.detalle_id, d.maestro_id, m.codigo, m.siglas, m.creado_en as cargada_en, d.linea, m.codigo || '/' || d.linea as documento,
  e.boleta_numero, e.lote, coalesce(e.cuenta_bancaria_id, d.cuenta_bancaria_id) as cuenta_bancaria_id, e.fecha, e.valor, e.archivo, e.ruta, e.paso, e.nota_folio, null::integer as partida_mes, null::integer as partida_numero, e.reversion_numero, e.motivo, e.usuario, e.eliminada_en as en,
  e.restaurada_en, e.restaurada_por, e.restaurada_resultado, null::timestamptz as reaplicada_en, null::text as reaplicada_por, null::integer as reaplicada_folio, null::bigint as boleta_id, o.documento as recargado
from public.banco_boletas_eliminadas e left join public.banco_boleta_detalle d on d.id = e.detalle_id left join public.banco_boleta_maestro m on m.id = d.maestro_id
  left join lateral (select xm.codigo || '/' || x.linea as documento from public.banco_boleta_detalle x join public.banco_boleta_maestro xm on xm.id = x.maestro_id
    where e.restaurada_en is null and x.localidad_id = e.localidad_id and upper(x.lote) = upper(e.lote) and x.valor is not distinct from e.valor and x.id > e.detalle_id and x.linea is not null and (x.boleta_id is not null or x.carga_id is not null) order by x.id limit 1) o on true
union all
select 'R' || r.id, 'REVERSION', r.id, r.organizacion_id, r.localidad_id, r.numero, r.detalle_id, d.maestro_id, m.codigo, m.siglas, m.creado_en, d.linea, m.codigo || '/' || d.linea,
  coalesce(b.numero, (r.datos ->> 'boleta')::integer), coalesce(b.lote, r.datos ->> 'lote'), coalesce(b.cuenta_bancaria_id, d.cuenta_bancaria_id), coalesce(b.fecha, d.fecha), coalesce((r.datos -> 'nota' ->> 'valor')::numeric, b.valor, d.valor), coalesce(b.archivo, d.archivo, r.datos ->> 'archivo'), b.ruta, 'CONTABILIZADA',
  (r.datos -> 'nota' ->> 'folio')::integer, (r.datos -> 'partida' ->> 'mes')::integer, (r.datos -> 'partida' ->> 'numero')::integer, r.numero, r.motivo, r.usuario, r.reversada_en,
  null, null, null, r.reaplicada_en, r.reaplicada_por, n.folio, r.boleta_id, null
from public.banco_boleta_reversiones r left join public.banco_boleta_detalle d on d.id = r.detalle_id left join public.banco_boleta_maestro m on m.id = d.maestro_id
  left join public.banco_boletas b on b.id = r.boleta_id left join public.movimientos_bancarios n on n.id = r.reaplicada_movimiento_id;
revoke all on public.banco_boleta_bitacora from anon; grant select on public.banco_boleta_bitacora to authenticated;
revoke all on function public.banco_boleta_maestro_de(bigint, bigint, bigint, text, text, text, timestamptz) from public, anon, authenticated;
notify pgrst, 'reload schema';
commit;
