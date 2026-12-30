-- 732 · Cultivo de Tomate: packing list del embarque. Necesita el 731. Se puede repetir.
--   Peso bruto, calibre, volumen y posición de cada tarima · consignatario, contenedor, marchamo y puertos del embarque ·
--   número correlativo por empresa. Si cambia algo del embarque o de sus tarimas, el packing list se debe emitir otra vez.
--   Una exportación no se despacha sin su packing list vigente.
set lock_timeout = '20s';

-- ---------- 1. Columnas ----------
alter table public.cul_parametros add column if not exists tara_caja numeric(8,3) not null default 0.5 check (tara_caja >= 0), add column if not exists tara_tarima numeric(8,2) not null default 20 check (tara_tarima >= 0);
alter table public.cul_tarimas add column if not exists calibre text, add column if not exists kg_bruto numeric(12,2) check (kg_bruto > 0), add column if not exists volumen_m3 numeric(8,3) check (volumen_m3 > 0), add column if not exists posicion integer check (posicion > 0);
alter table public.cul_embarques add column if not exists consignatario_id text, add column if not exists consignatario_direccion text, add column if not exists consignatario_contacto text, add column if not exists notificar text,
  add column if not exists contenedor text, add column if not exists marchamo text, add column if not exists puerto_salida text, add column if not exists puerto_llegada text, add column if not exists marcas text,
  add column if not exists pl_numero integer, add column if not exists pl_fecha date, add column if not exists pl_vigente boolean not null default false;
create unique index if not exists cul_embarques_pl_uk on public.cul_embarques (localidad_id, pl_numero) where pl_numero is not null;
comment on column public.cul_embarques.pl_vigente is 'El packing list emitido corresponde a los datos actuales. Se apaga solo al cambiar el embarque o sus tarimas.';

-- ---------- 2. Tarimas ----------
create or replace function public.cul_tarima_peso_int() returns trigger language plpgsql security definer set search_path = '' as $f$
declare p record;
begin
  if tg_op = 'UPDATE' then
    if new.embarque_id is distinct from old.embarque_id then new.posicion := null; end if;
    return new;
  end if;
  select tara_caja, tara_tarima into p from public.cul_parametros where localidad_id = new.localidad_id;
  new.kg_bruto := coalesce(new.kg_bruto, round(new.kg + new.cajas * coalesce(p.tara_caja, 0.5) + coalesce(p.tara_tarima, 20), 2));
  return new;
end;
$f$;
drop trigger if exists cul_tarimas_peso on public.cul_tarimas; create trigger cul_tarimas_peso before insert or update on public.cul_tarimas for each row execute function public.cul_tarima_peso_int();

update public.cul_tarimas t set kg_bruto = round(t.kg + t.cajas * coalesce(p.tara_caja, 0.5) + coalesce(p.tara_tarima, 20), 2)
from public.localidades l left join public.cul_parametros p on p.localidad_id = l.id where l.id = t.localidad_id and t.kg_bruto is null;

-- Igual que en el 729, con el calibre.
create or replace function public.cul_tarima_guardar(p_corte bigint, p jsonb) returns integer language plpgsql security definer set search_path = '' as $f$
declare k public.cul_cortes; l public.cul_lotes; v_n integer; v_cant integer := greatest(1, coalesce((p->>'tarimas')::integer, 1)); v_kg numeric := (p->>'kg')::numeric; v_libre numeric; i integer;
begin
  select * into k from public.cul_cortes where id = p_corte for update; l := public.cul_lote_int(k.lote_id);
  if k.estado = 'ANULADO' then raise exception 'El corte está anulado.'; end if;
  if v_cant > 100 then raise exception 'Registra hasta 100 tarimas a la vez.'; end if;
  if coalesce(v_kg, 0) <= 0 or coalesce((p->>'cajas')::integer, 0) <= 0 then raise exception 'Escribe las cajas y los kilos de cada tarima.'; end if;
  select k.kg_total - k.kg_rechazo - coalesce(sum(kg), 0) into v_libre from public.cul_tarimas where corte_id = k.id;
  if v_kg * v_cant > v_libre + 0.005 then raise exception 'Al corte solo le quedan % kg por empacar.', trim_scale(v_libre); end if;
  perform pg_advisory_xact_lock(4902, k.localidad_id::integer);
  select coalesce(max(substring(codigo from '^TAR-(\d+)$')::integer), 0) into v_n from public.cul_tarimas where localidad_id = k.localidad_id;
  for i in 1..v_cant loop
    insert into public.cul_tarimas (organizacion_id, localidad_id, codigo, corte_id, lote_id, fecha, cajas, kg, temperatura, calibre) values (k.organizacion_id, k.localidad_id, 'TAR-' || lpad((v_n + i)::text, 5, '0'), k.id, k.lote_id, coalesce((p->>'fecha')::date, public.cul_hoy()), (p->>'cajas')::integer, v_kg, (p->>'temperatura')::numeric, nullif(upper(trim(p->>'calibre')), ''));
  end loop;
  return v_cant;
end;
$f$;

-- ---------- 3. Packing list ----------
create or replace function public.cul_packing_int(p_id bigint) returns public.cul_embarques language plpgsql security definer set search_path = '' as $f$
declare e public.cul_embarques;
begin
  select * into e from public.cul_embarques where id = p_id for update; if e.id is null then raise exception 'El embarque no existe.'; end if;
  perform public.cul_exige(e.organizacion_id);
  if e.estado <> 'EN PREPARACIÓN' then raise exception 'El embarque está %.', lower(e.estado); end if;
  return e;
end;
$f$;
create or replace function public.cul_packing_datos(p_id bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare e public.cul_embarques := public.cul_packing_int(p_id);
begin
  update public.cul_embarques set cliente = nullif(upper(trim(p->>'cliente')), ''), consignatario_id = nullif(upper(trim(p->>'consignatario_id')), ''), consignatario_direccion = nullif(upper(trim(p->>'consignatario_direccion')), ''), consignatario_contacto = nullif(trim(p->>'consignatario_contacto'), ''),
    notificar = nullif(upper(trim(p->>'notificar')), ''), contenedor = nullif(upper(trim(p->>'contenedor')), ''), marchamo = nullif(upper(trim(p->>'marchamo')), ''), puerto_salida = nullif(upper(trim(p->>'puerto_salida')), ''), puerto_llegada = nullif(upper(trim(p->>'puerto_llegada')), ''), marcas = nullif(upper(trim(p->>'marcas')), '')
  where id = e.id;
end;
$f$;
create or replace function public.cul_packing_linea(p_tarima bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare t public.cul_tarimas; e public.cul_embarques; v_b numeric; v_p integer;
begin
  select * into t from public.cul_tarimas where id = p_tarima; if t.embarque_id is null then raise exception 'La tarima no está en un embarque.'; end if;
  e := public.cul_packing_int(t.embarque_id);
  v_b := case when p ? 'kg_bruto' then (p->>'kg_bruto')::numeric else t.kg_bruto end; v_p := case when p ? 'posicion' then (p->>'posicion')::integer else t.posicion end;
  if v_b < t.kg then raise exception 'El peso bruto de % no puede ser menor que su peso neto (% kg).', t.codigo, trim_scale(t.kg); end if;
  if v_p is not null and exists (select 1 from public.cul_tarimas where embarque_id = e.id and id <> t.id and posicion = v_p) then raise exception 'La posición % ya la tiene otra tarima.', v_p; end if;
  update public.cul_tarimas set kg_bruto = v_b, posicion = v_p, calibre = case when p ? 'calibre' then nullif(upper(trim(p->>'calibre')), '') else calibre end, volumen_m3 = case when p ? 'volumen_m3' then (p->>'volumen_m3')::numeric else volumen_m3 end where id = t.id;
end;
$f$;
-- Peso bruto con las taras de los parámetros y posiciones seguidas, por código de tarima.
create or replace function public.cul_packing_pesos(p_id bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare e public.cul_embarques := public.cul_packing_int(p_id); a numeric := 0.5; b numeric := 20; n integer;
begin
  select tara_caja, tara_tarima into a, b from public.cul_parametros where localidad_id = e.localidad_id;
  update public.cul_tarimas t set kg_bruto = round(t.kg + t.cajas * coalesce(a, 0.5) + coalesce(b, 20), 2), posicion = x.n from (select id, row_number() over (order by codigo) n from public.cul_tarimas where embarque_id = e.id) x where t.id = x.id;
  get diagnostics n = row_count; return n;
end;
$f$;
create or replace function public.cul_packing_emitir(p_id bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare e public.cul_embarques := public.cul_packing_int(p_id); v_n integer; v text;
begin
  if not exists (select 1 from public.cul_tarimas where embarque_id = e.id) then raise exception 'Agrega al menos una tarima.'; end if;
  if e.cliente is null or e.consignatario_direccion is null then raise exception 'Escribe el consignatario y su dirección en los datos del packing list.'; end if;
  select string_agg(codigo, ', ' order by codigo) into v from public.cul_tarimas where embarque_id = e.id and coalesce(kg_bruto, 0) < kg;
  if v is not null then raise exception 'Falta el peso bruto de: %.', v; end if;
  -- Las tarimas sin posición van después de las que ya la tienen.
  update public.cul_tarimas t set posicion = x.n from (select id, (select coalesce(max(posicion), 0) from public.cul_tarimas where embarque_id = e.id) + row_number() over (order by codigo) n from public.cul_tarimas where embarque_id = e.id and posicion is null) x where t.id = x.id;
  v_n := e.pl_numero;
  if v_n is null then perform pg_advisory_xact_lock(4904, e.localidad_id::integer); select coalesce(max(pl_numero), 0) + 1 into v_n from public.cul_embarques where localidad_id = e.localidad_id; end if;
  update public.cul_embarques set pl_numero = v_n, pl_fecha = public.cul_hoy(), pl_vigente = true where id = e.id;
  return v_n;
end;
$f$;

-- ---------- 4. Vigencia y despacho ----------
create or replace function public.cul_packing_vigencia_int() returns trigger language plpgsql security definer set search_path = '' as $f$
begin
  if tg_table_name = 'cul_tarimas' then
    update public.cul_embarques set pl_vigente = false where pl_vigente and estado = 'EN PREPARACIÓN' and id in (old.embarque_id, case when tg_op = 'UPDATE' then new.embarque_id end);
    return null;
  end if;
  if old.pl_vigente and new.pl_vigente and new.estado = 'EN PREPARACIÓN' and (new.cliente, new.destino, new.fecha_salida, new.transporte, new.placa, new.consignatario_id, new.consignatario_direccion, new.consignatario_contacto, new.notificar, new.contenedor, new.marchamo, new.puerto_salida, new.puerto_llegada, new.marcas)
    is distinct from (old.cliente, old.destino, old.fecha_salida, old.transporte, old.placa, old.consignatario_id, old.consignatario_direccion, old.consignatario_contacto, old.notificar, old.contenedor, old.marchamo, old.puerto_salida, old.puerto_llegada, old.marcas) then new.pl_vigente := false; end if;
  if new.estado = 'DESPACHADO' and old.estado <> 'DESPACHADO' and not new.es_ejemplo and new.destino <> 'MERCADO LOCAL' and not new.pl_vigente then raise exception 'Emite el packing list antes de despachar la exportación.'; end if;
  return new;
end;
$f$;
drop trigger if exists cul_embarques_packing on public.cul_embarques; create trigger cul_embarques_packing before update on public.cul_embarques for each row execute function public.cul_packing_vigencia_int();
drop trigger if exists cul_tarimas_packing on public.cul_tarimas; create trigger cul_tarimas_packing after update of embarque_id, cajas, kg, kg_bruto, volumen_m3, posicion, calibre, temperatura or delete on public.cul_tarimas for each row execute function public.cul_packing_vigencia_int();

-- ---------- 5. Permisos ----------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure::text firma, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('cul_tarima_peso_int', 'cul_tarima_guardar', 'cul_packing_int', 'cul_packing_datos', 'cul_packing_linea', 'cul_packing_pesos', 'cul_packing_emitir', 'cul_packing_vigencia_int') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.firma); if f.proname !~ '_int$' then execute format('grant execute on function %s to authenticated', f.firma); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
select 'Cultivo de Tomate: packing list instalado. Revisa el peso de la caja y de la tarima vacías en Parámetros generales.' resultado;
