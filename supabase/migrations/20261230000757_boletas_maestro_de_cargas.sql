-- 757 · Boletas de pago a proveedores: registro maestro y detalle de las cargas.
--   Maestro: cada carga de documentos lleva un código por banco y mes: SIGLAS-AÑO-MES-CORRELATIVO (GYT-2026-12-001).
--     El correlativo empieza en 1 cada mes, por empresa y siglas del banco. Si se arrastran documentos de varios bancos a la
--     vez, cada banco tiene su carga. El año y el mes son los del día en que se cargó. Sin banco reconocido: SIN.
--   Detalle: cada documento de la carga lleva su número, de 1 en adelante. Los que no se cargaron (duplicados, formato) quedan
--     anotados sin número, con su motivo y el documento original. El código lo ajusta 758: solo cuentan las cargas activas.
--   Bitácora: cada eliminación y cada reversión queda enlazada con el documento de su carga; lo restaurado conserva su número y
--     lo que se vuelve a cargar recibe una carga nueva, y la bitácora dice cuál.
-- Se puede volver a ejecutar; no borra nada.
begin;

create table if not exists public.banco_boleta_maestro (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  siglas text not null, anio integer not null, mes integer not null check (mes between 1 and 12), correlativo integer not null check (correlativo > 0),
  codigo text generated always as (siglas || '-' || anio::text || '-' || lpad(mes::text, 2, '0') || '-' || case when correlativo < 1000 then lpad(correlativo::text, 3, '0') else correlativo::text end) stored,
  sesion text, usuario text, creado_en timestamptz not null default now(),
  unique (localidad_id, siglas, anio, mes, correlativo));
create table if not exists public.banco_boleta_detalle (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  maestro_id bigint not null references public.banco_boleta_maestro(id), linea integer check (linea > 0),
  resultado text not null default 'CARGADO' check (resultado in ('CARGADO', 'DUPLICADO', 'NO CARGADO')),
  carga_id bigint references public.banco_boleta_cargas(id) on delete set null, boleta_id bigint references public.banco_boletas(id) on delete set null,
  original_id bigint references public.banco_boleta_detalle(id), cuenta_bancaria_id bigint references public.cuentas_bancarias(id),
  ruta text, archivo text, lote text, fecha date, valor numeric(16, 2), motivo text, creado_en timestamptz not null default now(),
  unique (maestro_id, linea), check ((resultado = 'CARGADO') = (linea is not null)));
alter table public.banco_boleta_maestro add column if not exists activa boolean not null default true; -- lo mantiene al día 758
create index if not exists banco_boleta_maestro_org on public.banco_boleta_maestro (organizacion_id);
create index if not exists banco_boleta_maestro_fecha on public.banco_boleta_maestro (localidad_id, creado_en);
create index if not exists banco_boleta_maestro_sesion on public.banco_boleta_maestro (localidad_id, sesion);
create index if not exists banco_boleta_detalle_org on public.banco_boleta_detalle (organizacion_id);
create index if not exists banco_boleta_detalle_ruta on public.banco_boleta_detalle (localidad_id, ruta);
create index if not exists banco_boleta_detalle_carga on public.banco_boleta_detalle (carga_id);
create index if not exists banco_boleta_detalle_boleta on public.banco_boleta_detalle (boleta_id);
create index if not exists banco_boleta_detalle_original on public.banco_boleta_detalle (original_id);
create index if not exists banco_boleta_detalle_cuenta on public.banco_boleta_detalle (cuenta_bancaria_id);
create index if not exists banco_boleta_detalle_lote on public.banco_boleta_detalle (localidad_id, upper(lote));
alter table public.banco_boletas_eliminadas add column if not exists detalle_id bigint references public.banco_boleta_detalle(id);
alter table public.banco_boleta_reversiones add column if not exists detalle_id bigint references public.banco_boleta_detalle(id);
create index if not exists banco_boletas_eliminadas_detalle on public.banco_boletas_eliminadas (detalle_id);
create index if not exists banco_boleta_reversiones_detalle on public.banco_boleta_reversiones (detalle_id);

do $$ declare t text; begin
  foreach t in array array['banco_boleta_maestro', 'banco_boleta_detalle'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || ': leer', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and ((select public.es_superadmin_global()) or organizacion_id = any ((select public.mis_organizaciones())::bigint[])))', t || ': leer', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

-- Siglas de un banco según su nombre; las del catálogo de bancos mandan.
create or replace function public.banco_siglas_de(p text) returns text language sql immutable set search_path = '' as $$
  select case when n is null then null when n ~ 'INDUSTRIAL|^BI$' then 'BI' when n ~ 'G *(&|Y) *T|GYT' then 'GYT' when n ~ 'BANRURAL|DESARROLLO RURAL' then 'BANRURAL' when n ~ '\mBAC\M|CREDOMATIC' then 'BAC'
    when n ~ '\mBAM\M|AGROMERCANTIL' then 'BAM' when n ~ 'PROMERICA' then 'PROMERICA' when n ~ 'BANTRAB|TRABAJADORES' then 'BANTRAB' when n ~ 'INTERBANCO|INTERNACIONAL' then 'INTER' when n ~ '\mCHN\M|HIPOTECARIO' then 'CHN' when n ~ '\mCITI' then 'CITI'
    else nullif(left(regexp_replace(regexp_replace(n, '\m(BANCO|DE|DEL|LA|EL|LOS|SOCIEDAD|ANONIMA|S\.? *A)\M\.?', '', 'g'), '[^A-Z0-9]', '', 'g'), 10), '') end
  from (select nullif(trim(translate(upper(p), 'ÁÉÍÓÚÜÑ', 'AEIOUUN')), '') n) x $$;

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

-- Cada documento cargado recibe su número. Si se restaura uno eliminado, conserva el que tenía.
create or replace function public.banco_boleta_detalle_carga_tg() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_m bigint; v_c bigint;
begin
  if tg_op = 'UPDATE' then update public.banco_boleta_detalle set boleta_id = new.boleta_id where carga_id = new.id; return null; end if;
  update public.banco_boleta_detalle set carga_id = new.id, boleta_id = coalesce(new.boleta_id, boleta_id) where localidad_id = new.localidad_id and ruta = new.ruta and resultado = 'CARGADO';
  if found then return null; end if;
  select c.id into v_c from public.cuentas_bancarias c where c.id::text = new.datos ->> 'cuenta_bancaria_id' and c.localidad_id = new.localidad_id;
  v_m := public.banco_boleta_maestro_de(new.organizacion_id, new.localidad_id, v_c, new.datos ->> 'banco', nullif(new.datos ->> 'sesion', ''), new.usuario, coalesce(new.cargada_en, now()));
  insert into public.banco_boleta_detalle (organizacion_id, localidad_id, maestro_id, linea, carga_id, boleta_id, cuenta_bancaria_id, ruta, archivo, lote, fecha, valor, creado_en)
  values (new.organizacion_id, new.localidad_id, v_m, (select coalesce(max(linea), 0) + 1 from public.banco_boleta_detalle where maestro_id = v_m), new.id, new.boleta_id, v_c, new.ruta, new.archivo, new.datos ->> 'lote',
    case when new.datos ->> 'fecha' ~ '^\d{4}-\d{2}-\d{2}$' then (new.datos ->> 'fecha')::date end, case when new.datos ->> 'monto_total' ~ '^\d{1,13}(\.\d+)?$' then (new.datos ->> 'monto_total')::numeric end, coalesce(new.cargada_en, now()));
  return null;
end $$;
drop trigger if exists banco_boleta_cargas_detalle on public.banco_boleta_cargas;
create trigger banco_boleta_cargas_detalle after insert or update of boleta_id on public.banco_boleta_cargas for each row execute function public.banco_boleta_detalle_carga_tg();

-- La boleta que se registra (o se restaura) queda enlazada con su documento.
create or replace function public.banco_boleta_detalle_boleta_tg() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_m bigint;
begin
  if new.ruta is null then return null; end if;
  update public.banco_boleta_detalle set boleta_id = new.id where localidad_id = new.localidad_id and ruta = new.ruta and resultado = 'CARGADO';
  if found then return null; end if;
  v_m := public.banco_boleta_maestro_de(new.organizacion_id, new.localidad_id, new.cuenta_bancaria_id, null, null, new.usuario, coalesce(new.creado_en, now()));
  insert into public.banco_boleta_detalle (organizacion_id, localidad_id, maestro_id, linea, boleta_id, cuenta_bancaria_id, ruta, archivo, lote, fecha, valor, creado_en)
  values (new.organizacion_id, new.localidad_id, v_m, (select coalesce(max(linea), 0) + 1 from public.banco_boleta_detalle where maestro_id = v_m), new.id, new.cuenta_bancaria_id, new.ruta, new.archivo, new.lote, new.fecha, new.monto_total, coalesce(new.creado_en, now()));
  return null;
end $$;
drop trigger if exists banco_boletas_detalle on public.banco_boletas;
create trigger banco_boletas_detalle after insert on public.banco_boletas for each row execute function public.banco_boleta_detalle_boleta_tg();

-- Lo eliminado y lo reversado queda con su documento de la carga.
create or replace function public.banco_boleta_bitacora_tg() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_b text; v_r text;
begin
  if new.detalle_id is not null then return new; end if;
  if tg_table_name = 'banco_boletas_eliminadas' then v_b := new.datos -> 'boleta' ->> 'id'; v_r := new.ruta; else v_b := new.boleta_id::text; end if;
  select d.id into new.detalle_id from public.banco_boleta_detalle d where d.localidad_id = new.localidad_id and d.linea is not null and (d.boleta_id = v_b::bigint or d.ruta = v_r) order by (d.boleta_id = v_b::bigint) desc nulls last, d.id desc limit 1;
  return new;
end $$;
drop trigger if exists banco_boletas_eliminadas_detalle on public.banco_boletas_eliminadas;
create trigger banco_boletas_eliminadas_detalle before insert on public.banco_boletas_eliminadas for each row execute function public.banco_boleta_bitacora_tg();
drop trigger if exists banco_boleta_reversiones_detalle on public.banco_boleta_reversiones;
create trigger banco_boleta_reversiones_detalle before insert on public.banco_boleta_reversiones for each row execute function public.banco_boleta_bitacora_tg();

-- Los documentos que no se cargaron quedan en la carga a la que venían, con su motivo y el original del que son copia.
create or replace function public.banco_boleta_carga_rechazos(p jsonb) returns integer language plpgsql security definer set search_path = '' as $$
declare v_loc bigint := (p ->> 'localidad_id')::bigint; v_ses text := nullif(p ->> 'sesion', ''); v_org bigint; x jsonb; v_m bigint; v_s text; v_c bigint; v_o bigint; n integer := 0;
begin
  perform public.banco_boleta_permiso(v_loc);
  select organizacion_id into v_org from public.localidades where id = v_loc;
  if v_ses is null or jsonb_typeof(p -> 'filas') is distinct from 'array' or jsonb_array_length(p -> 'filas') > 500 then return 0; end if;
  perform pg_advisory_xact_lock(757, v_loc::integer);
  if exists (select 1 from public.banco_boleta_detalle d join public.banco_boleta_maestro m on m.id = d.maestro_id where m.localidad_id = v_loc and m.sesion = v_ses and d.linea is null) then return 0; end if;
  for x in select e from jsonb_array_elements(p -> 'filas') e loop
    v_c := null; v_s := null; v_o := null; v_m := null;
    select c.id, coalesce(nullif(regexp_replace(translate(upper(b.siglas), '&ÁÉÍÓÚÜÑ', 'YAEIOUUN'), '[^A-Z0-9]', '', 'g'), ''), public.banco_siglas_de(b.nombre)) into v_c, v_s
      from public.cuentas_bancarias c join public.bancos b on b.id = c.banco_id where c.id::text = x ->> 'cuenta_bancaria_id' and c.localidad_id = v_loc;
    select m.id into v_m from public.banco_boleta_maestro m where m.localidad_id = v_loc and m.sesion = v_ses order by (m.siglas = coalesce(v_s, public.banco_siglas_de(x ->> 'banco'))) desc nulls last, m.id limit 1;
    if v_m is null then return 0; end if; -- no se cargó ninguno: no hay carga que registrar
    select d.id into v_o from public.banco_boleta_detalle d where d.localidad_id = v_loc and d.linea is not null and (d.boleta_id::text = x ->> 'boleta_id' or d.carga_id::text = x ->> 'carga_id') order by d.id limit 1;
    insert into public.banco_boleta_detalle (organizacion_id, localidad_id, maestro_id, resultado, original_id, cuenta_bancaria_id, archivo, lote, valor, motivo)
    values (v_org, v_loc, v_m, case when coalesce(x ->> 'boleta_id', x ->> 'carga_id') is not null then 'DUPLICADO' else 'NO CARGADO' end, v_o, v_c, left(x ->> 'archivo', 300), left(x ->> 'lote', 60),
      case when x ->> 'valor' ~ '^\d{1,13}(\.\d+)?$' then (x ->> 'valor')::numeric end, left(x ->> 'motivo', 400));
    n := n + 1;
  end loop;
  return n;
end $$;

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
revoke all on function public.banco_boleta_bitacora_tg() from public, anon, authenticated;
revoke all on public.banco_boleta_cargas_reporte from anon; grant select on public.banco_boleta_cargas_reporte to authenticated;
revoke all on function public.banco_boleta_maestro_de(bigint, bigint, bigint, text, text, text, timestamptz), public.banco_boleta_detalle_carga_tg(), public.banco_boleta_detalle_boleta_tg() from public, anon, authenticated;
revoke all on function public.banco_boleta_carga_rechazos(jsonb) from public, anon; grant execute on function public.banco_boleta_carga_rechazos(jsonb) to authenticated;

-- Lo que ya se había cargado, registrado o eliminado recibe su código, en el orden en que se cargó.
do $$ declare c record; v_m bigint; v_d bigint; v_f constant text := '^\d{4}-\d{2}-\d{2}$'; v_n constant text := '^\d{1,13}(\.\d+)?$'; begin
  for c in select * from (
      select g.organizacion_id, g.localidad_id, g.id carga_id, g.boleta_id, null::bigint elim_id, k.id cuenta, g.datos ->> 'banco' banco, g.usuario, g.cargada_en en, g.ruta, g.archivo, g.datos ->> 'lote' lote,
        case when g.datos ->> 'fecha' ~ v_f then (g.datos ->> 'fecha')::date end fecha, case when g.datos ->> 'monto_total' ~ v_n then (g.datos ->> 'monto_total')::numeric end valor
      from public.banco_boleta_cargas g left join public.cuentas_bancarias k on k.id::text = g.datos ->> 'cuenta_bancaria_id'
      union all select b.organizacion_id, b.localidad_id, null, b.id, null, b.cuenta_bancaria_id, null, coalesce(b.cargada_por, b.usuario), coalesce(b.cargada_en, b.creado_en), b.ruta, b.archivo, b.lote, b.fecha, b.monto_total
      from public.banco_boletas b where b.ruta is not null and not exists (select 1 from public.banco_boleta_cargas g where g.boleta_id = b.id)
      union all select e.organizacion_id, e.localidad_id, null, null, e.id, e.cuenta_bancaria_id, e.datos -> 'carga' -> 'datos' ->> 'banco', coalesce(e.datos -> 'carga' ->> 'usuario', e.datos -> 'boleta' ->> 'cargada_por', e.usuario),
        coalesce((e.datos -> 'carga' ->> 'cargada_en')::timestamptz, (e.datos -> 'boleta' ->> 'cargada_en')::timestamptz, e.eliminada_en), e.ruta, e.archivo, e.lote, e.fecha, e.valor
      from public.banco_boletas_eliminadas e where e.detalle_id is null) z order by en, carga_id, elim_id loop
    select d.id into v_d from public.banco_boleta_detalle d where d.localidad_id = c.localidad_id and d.linea is not null and (d.ruta = c.ruta or d.carga_id = c.carga_id or d.boleta_id = c.boleta_id) order by d.id limit 1;
    if v_d is null then
      v_m := public.banco_boleta_maestro_de(c.organizacion_id, c.localidad_id, c.cuenta, c.banco, null, c.usuario, c.en);
      insert into public.banco_boleta_detalle (organizacion_id, localidad_id, maestro_id, linea, carga_id, boleta_id, cuenta_bancaria_id, ruta, archivo, lote, fecha, valor, creado_en)
      values (c.organizacion_id, c.localidad_id, v_m, (select coalesce(max(linea), 0) + 1 from public.banco_boleta_detalle where maestro_id = v_m), c.carga_id, c.boleta_id, c.cuenta, c.ruta, c.archivo, c.lote, c.fecha, c.valor, c.en) returning id into v_d;
    end if;
    if c.elim_id is not null then update public.banco_boletas_eliminadas set detalle_id = v_d where id = c.elim_id; end if;
  end loop;
end $$;
update public.banco_boleta_reversiones r set detalle_id = x.d from (
  select r2.id, coalesce((select d.id from public.banco_boleta_detalle d where d.boleta_id = r2.boleta_id and d.linea is not null order by d.id limit 1),
    (select e.detalle_id from public.banco_boletas_eliminadas e where e.localidad_id = r2.localidad_id and (e.reversion_numero = r2.numero or e.datos -> 'reversiones' @> to_jsonb(r2.numero)) order by e.id limit 1)) d
  from public.banco_boleta_reversiones r2 where r2.detalle_id is null) x where x.id = r.id and x.d is not null;
notify pgrst, 'reload schema';
commit;
