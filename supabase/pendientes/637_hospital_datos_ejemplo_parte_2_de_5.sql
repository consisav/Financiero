-- 637 · Hospital: datos de EJEMPLO para la empresa 1-01 (organización 1, localidad 1). PARTE 2 DE 5.
-- Ejecuta las partes en orden. Pacientes, médicos, montos y convenios son ficticios; aseguradoras, empresas, medicamentos y equipos son nombres reales usados solo como ejemplo. No modifica registros propios de la empresa.
-- Se puede repetir sin duplicar; repetir la parte 1 rehace los movimientos con las fechas del día (después repite las demás partes y el 639).
-- Todo lo creado queda anotado en public.salud_demo y se retira con supabase/opcionales/retirar_datos_ejemplo_salud.sql. Al final muestra una tabla con el resultado.
begin;
set lock_timeout = '20s';

-- Lista de lo creado por estos scripts: sirve para actualizarlo sin duplicar y para retirarlo completo.
create table if not exists public.salud_demo (
  tabla text not null, clave text not null, registro_id bigint not null, parte text not null, creado_en timestamptz not null default now(),
  primary key (tabla, clave));
alter table public.salud_demo enable row level security;
revoke all on public.salud_demo from anon, authenticated;
create table if not exists public.salud_demo_avisos (id bigint generated always as identity primary key, script text, tabla text, clave text, detalle text, creado_en timestamptz not null default now());
alter table public.salud_demo_avisos enable row level security;
revoke all on public.salud_demo_avisos from anon, authenticated;
comment on table public.salud_demo is 'Registros de ejemplo de Hospital y Clínicas en 1-01 (scripts 637 a 639); se retiran con supabase/opcionales/retirar_datos_ejemplo_salud.sql.';

-- Funciones de esta ejecución (temporales: no quedan en la base).
create or replace function pg_temp.sd_loc() returns bigint language plpgsql stable as $f$
declare v bigint;
begin
  select l.id into v from public.localidades l join public.organizaciones o on o.id = l.organizacion_id where trim(l.codigo::text) = '1-01' order by (o.codigo::text = '1') desc, l.id limit 1;
  if v is null then raise exception 'No existe la empresa 1-01.'; end if;
  return v;
end; $f$;

create or replace function pg_temp.sd_id(p_tabla text, p_clave text) returns bigint language plpgsql stable as $f$
declare v bigint;
begin
  select registro_id into v from public.salud_demo where tabla = p_tabla and clave = p_clave;
  if v is null then raise exception 'Falta el registro de ejemplo % / %.', p_tabla, p_clave; end if;
  return v;
end; $f$;

-- Día relativo: «hoy-3» o «dh-3» (igual, pero sábado y domingo pasan al día hábil).
create or replace function pg_temp.sd_dia(p_base text, p_n integer) returns date language sql stable as $f$
  select case when p_base = 'dh' and p_n <> 0 then
           case extract(isodow from d)::integer when 6 then d + case when p_n < 0 then -1 else 2 end when 7 then d + case when p_n < 0 then -2 else 1 end else d end
         else d end
  from (select (now() at time zone 'America/Guatemala')::date + p_n as d) x
$f$;

-- Valores: @tabla:clave (ejemplo), @@tabla:código (catálogo base), hoy-3, hoy-3 08:30, ahora-90m, y {hoy-3} dentro de un texto.
create or replace function pg_temp.sd_valor(p text) returns text language plpgsql stable as $f$
declare m text[]; v bigint; d date;
begin
  if p ~ '^@@' then
    m := regexp_match(p, '^@@(\w+):(.+)$');
    execute format('select id from public.%I where localidad_id = $1 and codigo::text = $2', m[1]) into v using pg_temp.sd_loc(), m[2];
    -- Si ese código no está en la empresa, se usa el primero del catálogo.
    if v is null then execute format('select id from public.%I where localidad_id = $1 order by id limit 1', m[1]) into v using pg_temp.sd_loc(); end if;
    if v is null then raise exception 'El catálogo % está vacío.', m[1]; end if;
    return v::text;
  elsif p ~ '^@' then
    m := regexp_match(p, '^@(\w+):(.+)$');
    -- Ese día ya tiene un cierre de caja propio: el pago de ejemplo queda sin cierre para no alterarlo.
    if m[1] = 'hos_cierres_caja' and exists (select 1 from public.salud_demo where tabla = 'cierre_real' and clave = m[2]) then return null; end if;
    return pg_temp.sd_id(m[1], m[2])::text;
  elsif p ~ '^(hoy|dh)([+-]\d+)?( \d\d:\d\d)?$' then
    m := regexp_match(p, '^(hoy|dh)([+-]\d+)?(?: (\d\d:\d\d))?$');
    d := pg_temp.sd_dia(m[1], coalesce(m[2], '0')::integer);
    if m[3] is null then return d::text; end if;
    return ((d + m[3]::time) at time zone 'America/Guatemala')::text;
  elsif p ~ '^ahora[+-]\d+m$' then
    return (date_trunc('minute', now()) + (regexp_replace(p, '^ahora|m$', '', 'g'))::integer * interval '1 minute')::text;
  end if;
  while p ~ '\{(hoy|dh)[+-]?\d*\}' loop
    m := regexp_match(p, '\{(hoy|dh)([+-]\d+)?\}');
    p := replace(p, '{' || m[1] || coalesce(m[2], '') || '}', to_char(pg_temp.sd_dia(m[1], coalesce(m[2], '0')::integer), 'DD/MM/YYYY'));
  end loop;
  return p;
end; $f$;

-- Busca un registro que ya exista con los mismos datos únicos (código, fecha, etc.).
create or replace function pg_temp.sd_igual(p_tabla text, v jsonb) returns bigint language plpgsql stable as $f$
declare r record; v_id bigint;
begin
  for r in select string_agg(format('x.%1$I = y.%1$I', a.attname), ' and ') cond, bool_and(v ->> a.attname is not null) completo from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey::smallint[])
           where i.indrelid = ('public.' || quote_ident(p_tabla))::regclass and i.indisunique and not i.indisprimary group by i.indexrelid loop
    continue when not r.completo;
    execute format('select x.id from public.%1$I x, jsonb_populate_record(null::public.%1$I, $1) y where %2$s limit 1', p_tabla, r.cond) into v_id using v;
    if v_id is not null then return v_id; end if;
  end loop;
  return null;
end; $f$;

-- Crea el registro. Si ya existe con esa clave, lo actualiza (catálogos y datos que se completan después) o lo deja igual (movimientos).
-- Los registros propios de la empresa nunca se modifican: si el código está ocupado se usa otro libre, y si es el mismo dato se aprovecha.
create or replace function pg_temp.sd_poner(p_parte text, p_tabla text, p_clave text, p_datos jsonb, p_completar boolean) returns bigint language plpgsql as $f$
declare v_id bigint; v_loc bigint := pg_temp.sd_loc(); v_org bigint; r record; v jsonb := '{}'; v_cols text; v_n integer; v_de text; v_rel regclass := ('public.' || quote_ident(p_tabla))::regclass; v_otro jsonb; v_cod text; i integer := 0;
begin
  select registro_id, parte into v_id, v_de from public.salud_demo where tabla = p_tabla and clave = p_clave;
  if v_id is not null then
    execute format('select id from public.%I where id = $1', p_tabla) into v_id using v_id;
    if v_id is null then delete from public.salud_demo where tabla = p_tabla and clave = p_clave; end if;
  end if;
  if v_id is not null and (v_de in ('PROPIO', 'REAL') or (p_parte <> 'CATALOGO' and not p_completar)) then return v_id; end if;
  if v_id is null and p_completar then raise exception 'Falta el registro de ejemplo % / %.', p_tabla, p_clave; end if;
  for r in select key, value from jsonb_each(p_datos) loop
    if jsonb_typeof(r.value) = 'string' then
      if r.value #>> '{}' = '+' then
        execute format('select coalesce(max(%I), 0) + 1 from public.%I where localidad_id = $1', r.key, p_tabla) into v_n using v_loc;
        v := v || jsonb_build_object(r.key, v_n);
      else v := v || jsonb_build_object(r.key, pg_temp.sd_valor(r.value #>> '{}')); end if;
    else v := v || jsonb_build_object(r.key, r.value); end if;
  end loop;
  perform set_config('fin.hospital', 'si', true); perform set_config('fin.clinica', 'si', true);
  if p_tabla = 'inventario_movimientos' then perform set_config('fin.migracion', 'si', true); end if;
  if v_id is not null then
    -- El código no se cambia: pudo asignarse uno distinto al crearlo.
    select string_agg(quote_ident(k), ', ') into v_cols from jsonb_object_keys(v) k where coalesce(p_datos ->> k, '') <> '+' and k <> 'codigo';
    execute format('update public.%1$I t set (%2$s) = (select %2$s from jsonb_populate_record(null::public.%1$I, $1)) where t.id = $2', p_tabla, v_cols) using v, v_id;
  else
    if exists (select 1 from pg_attribute where attrelid = v_rel and attname = 'localidad_id' and not attisdropped) then
      select organizacion_id into v_org from public.localidades where id = v_loc;
      v := v || jsonb_build_object('organizacion_id', v_org, 'localidad_id', v_loc);
      if exists (select 1 from pg_attribute where attrelid = v_rel and attname = 'numero' and atttypid = 'integer'::regtype and not attisdropped) then v := v || '{"numero": 0}'; end if;
    end if;
    -- Un día con cierre de caja real no se toca.
    if p_tabla = 'hos_cierres_caja' then
      select id into v_id from public.hos_cierres_caja where localidad_id = v_loc and fecha = (v ->> 'fecha')::date;
      if v_id is not null then insert into public.salud_demo (tabla, clave, registro_id, parte) values ('cierre_real', p_clave, v_id, 'REAL') on conflict do nothing; return v_id; end if;
    end if;
    select string_agg(quote_ident(k), ', ') into v_cols from jsonb_object_keys(v) k;
    v_cod := v ->> 'codigo';
    loop
      v_id := pg_temp.sd_igual(p_tabla, v);
      exit when v_id is null;
      execute format('select to_jsonb(x) from public.%I x where id = $1', p_tabla) into v_otro using v_id;
      -- Mismo dato (o tabla sin código): se aprovecha el registro propio, sin modificarlo.
      if v_cod is null or upper(coalesce(v_otro ->> 'nombre', v_otro ->> 'descripcion')) = upper(coalesce(v ->> 'nombre', v ->> 'descripcion')) then
        insert into public.salud_demo (tabla, clave, registro_id, parte) values (p_tabla, p_clave, v_id, 'PROPIO'); return v_id;
      end if;
      i := i + 1; if i > 50 then raise exception 'No hay un código libre.'; end if;
      if exists (select 1 from pg_attribute where attrelid = v_rel and attname = 'codigo' and atttypid in ('integer'::regtype, 'bigint'::regtype, 'smallint'::regtype)) then
        execute format('select max(codigo) + 1 from public.%I where localidad_id = $1', p_tabla) into v_n using v_loc; v := v || jsonb_build_object('codigo', v_n);
      else v := v || jsonb_build_object('codigo', v_cod || '-E' || case when i > 1 then i::text else '' end); end if;
    end loop;
    execute format('insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1) returning id', p_tabla, v_cols) into v_id using v;
    insert into public.salud_demo (tabla, clave, registro_id, parte) values (p_tabla, p_clave, v_id, p_parte);
  end if;
  perform set_config('fin.hospital', '', true); perform set_config('fin.clinica', '', true); perform set_config('fin.migracion', '', true);
  return v_id;
end; $f$;

create or replace function pg_temp.sd_aviso(p_tabla text, p_clave text, p_detalle text) returns void language sql as $f$
  insert into public.salud_demo_avisos (script, tabla, clave, detalle) values (current_setting('sd.script', true), p_tabla, p_clave, p_detalle);
$f$;

-- Carga una lista: la primera posición es la clave y las demás van en el orden de las columnas. Si una fila no entra, se anota el motivo y se sigue.
create or replace function pg_temp.sd_cargar(p_parte text, p_tabla text, p_columnas text, p_filas jsonb, p_completar boolean default false) returns integer language plpgsql as $f$
declare f jsonb; n integer := 0; v_cols text[] := string_to_array(p_columnas, ',');
begin
  for f in select x from jsonb_array_elements(p_filas) with ordinality t(x, o) order by o loop
    begin
      perform pg_temp.sd_poner(p_parte, p_tabla, f ->> 0, (select jsonb_object_agg(c, f -> i::integer) from unnest(v_cols) with ordinality u(c, i)), p_completar);
      n := n + 1;
    exception when others then perform pg_temp.sd_aviso(p_tabla, f ->> 0, sqlerrm); end;
  end loop;
  return n;
end; $f$;

-- Prepara los catálogos base del módulo.
create or replace function pg_temp.sd_base(p_funcion text) returns void language plpgsql as $f$
begin execute format('select public.%I($1)', p_funcion) using pg_temp.sd_loc();
exception when others then perform pg_temp.sd_aviso('catálogos base', p_funcion, sqlerrm); end; $f$;

-- Orden de las partes: cada una avisa si falta la anterior.
create or replace function pg_temp.sd_parte(p_script text, p_n integer, p_de integer) returns void language plpgsql as $f$
begin
  if p_n > 1 and not exists (select 1 from public.salud_demo where tabla = 'parte' and clave = p_script || '-' || (p_n - 1)) then raise exception 'Ejecuta primero la parte % de % del script %.', p_n - 1, p_de, p_script; end if;
  if p_n = 1 then delete from public.salud_demo where tabla = 'parte' and clave like p_script || '-%'; end if;
  perform set_config('sd.script', p_script || ' parte ' || p_n, true);
  delete from public.salud_demo_avisos where script = p_script || ' parte ' || p_n;
  insert into public.salud_demo (tabla, clave, registro_id, parte) values ('parte', p_script || '-' || p_n, 0, 'PARTE') on conflict do nothing;
end; $f$;

select pg_temp.sd_parte('637', 2, 5);
select pg_temp.sd_cargar('HOSPITAL', 'hos_cargos', 'admision_id,fecha,tipo,descripcion,cantidad,precio,origen', $j$[
["S1-1","@hos_admisiones:S1","hoy-132","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-132}",1,850,"DÍA-CAMA"],
["S1-2","@hos_admisiones:S1","hoy-131","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-131}",1,850,"DÍA-CAMA"],
["S1-3","@hos_admisiones:S1","hoy-130","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-130}",1,850,"DÍA-CAMA"],
["S1-8","@hos_admisiones:S1","hoy-131","INSUMO","KIT DE APENDICECTOMÍA LAPAROSCÓPICA: CAMPOS QUIRÚRGICOS DESCARTABLES",2,95,"MANUAL"],
["S1-9","@hos_admisiones:S1","hoy-131","INSUMO","KIT DE APENDICECTOMÍA LAPAROSCÓPICA: SUTURA ABSORBIBLE 2-0",3,48,"MANUAL"],
["S2-1","@hos_admisiones:S2","hoy-97","HABITACIÓN","DÍA-CAMA D-102 (PRIVADA) {hoy-97}",1,850,"DÍA-CAMA"],
["S2-2","@hos_admisiones:S2","hoy-96","HABITACIÓN","DÍA-CAMA D-102 (PRIVADA) {hoy-96}",1,850,"DÍA-CAMA"],
["S2-3","@hos_admisiones:S2","hoy-95","HABITACIÓN","DÍA-CAMA D-102 (PRIVADA) {hoy-95}",1,850,"DÍA-CAMA"],
["S2-8","@hos_admisiones:S2","hoy-96","INSUMO","KIT DE COLECISTECTOMÍA LAPAROSCÓPICA: CAMPOS QUIRÚRGICOS DESCARTABLES",2,95,"MANUAL"],
["S2-9","@hos_admisiones:S2","hoy-96","INSUMO","KIT DE COLECISTECTOMÍA LAPAROSCÓPICA: SUTURA ABSORBIBLE 2-0",3,48,"MANUAL"],
["S3-1","@hos_admisiones:S3","hoy-66","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-66}",1,850,"DÍA-CAMA"],
["S3-2","@hos_admisiones:S3","hoy-65","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-65}",1,850,"DÍA-CAMA"],
["S3-6","@hos_admisiones:S3","hoy-66","INSUMO","KIT DE HERNIORRAFIA INGUINAL: CAMPOS QUIRÚRGICOS DESCARTABLES",2,95,"MANUAL"],
["S3-7","@hos_admisiones:S3","hoy-66","INSUMO","KIT DE HERNIORRAFIA INGUINAL: SUTURA ABSORBIBLE 2-0",3,48,"MANUAL"],
["S4-1","@hos_admisiones:S4","hoy-40","HABITACIÓN","DÍA-CAMA D-301 (PRIVADA) {hoy-40}",1,800,"DÍA-CAMA"],
["S4-2","@hos_admisiones:S4","hoy-39","HABITACIÓN","DÍA-CAMA D-301 (PRIVADA) {hoy-39}",1,800,"DÍA-CAMA"],
["S4-3","@hos_admisiones:S4","hoy-38","HABITACIÓN","DÍA-CAMA D-301 (PRIVADA) {hoy-38}",1,800,"DÍA-CAMA"],
["S4-4","@hos_admisiones:S4","hoy-37","HABITACIÓN","DÍA-CAMA D-301 (PRIVADA) {hoy-37}",1,800,"DÍA-CAMA"],
["S4-10","@hos_admisiones:S4","hoy-39","INSUMO","KIT DE REDUCCIÓN ABIERTA CON FIJACIÓN INTERNA DE FRACTURA: CAMPOS QUIRÚRGICOS DESCARTABLES",2,95,"MANUAL"],
["S4-11","@hos_admisiones:S4","hoy-39","INSUMO","KIT DE REDUCCIÓN ABIERTA CON FIJACIÓN INTERNA DE FRACTURA: SUTURA ABSORBIBLE 2-0",3,48,"MANUAL"],
["S5-1","@hos_admisiones:S5","hoy-22","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-22}",1,850,"DÍA-CAMA"],
["S5-2","@hos_admisiones:S5","hoy-21","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-21}",1,850,"DÍA-CAMA"],
["S5-3","@hos_admisiones:S5","hoy-20","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-20}",1,850,"DÍA-CAMA"],
["S5-4","@hos_admisiones:S5","hoy-19","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-19}",1,850,"DÍA-CAMA"],
["S5-5","@hos_admisiones:S5","hoy-18","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-18}",1,850,"DÍA-CAMA"],
["S5-15","@hos_admisiones:S5","hoy-22","INSUMO","KIT DE REDUCCIÓN ABIERTA CON FIJACIÓN INTERNA DE FRACTURA: CAMPOS QUIRÚRGICOS DESCARTABLES",2,95,"MANUAL"],
["S5-16","@hos_admisiones:S5","hoy-22","INSUMO","KIT DE REDUCCIÓN ABIERTA CON FIJACIÓN INTERNA DE FRACTURA: SUTURA ABSORBIBLE 2-0",3,48,"MANUAL"],
["S6-1","@hos_admisiones:S6","hoy-16","HABITACIÓN","DÍA-CAMA D-102 (PRIVADA) {hoy-16}",1,850,"DÍA-CAMA"],
["S6-2","@hos_admisiones:S6","hoy-15","HABITACIÓN","DÍA-CAMA D-102 (PRIVADA) {hoy-15}",1,850,"DÍA-CAMA"],
["S6-3","@hos_admisiones:S6","hoy-14","HABITACIÓN","DÍA-CAMA D-102 (PRIVADA) {hoy-14}",1,850,"DÍA-CAMA"],
["S6-5","@hos_admisiones:S6","hoy-15","PROCEDIMIENTO","PAQUETE COLECISTECTOMÍA LAPAROSCÓPICA TODO INCLUIDO",1,14400,"MANUAL"],
["S7-1","@hos_admisiones:S7","hoy-12","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-12}",1,850,"DÍA-CAMA"],
["S7-2","@hos_admisiones:S7","hoy-11","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-11}",1,850,"DÍA-CAMA"],
["S7-3","@hos_admisiones:S7","hoy-10","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-10}",1,850,"DÍA-CAMA"],
["S7-4","@hos_admisiones:S7","hoy-9","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-9}",1,850,"DÍA-CAMA"],
["S7-12","@hos_admisiones:S7","hoy-12","INSUMO","KIT DE HISTERECTOMÍA ABDOMINAL: CAMPOS QUIRÚRGICOS DESCARTABLES",2,95,"MANUAL"],
["S7-13","@hos_admisiones:S7","hoy-12","INSUMO","KIT DE HISTERECTOMÍA ABDOMINAL: SUTURA ABSORBIBLE 2-0",3,48,"MANUAL"],
["S8-1","@hos_admisiones:S8","hoy-9","HABITACIÓN","DÍA-CAMA D-103 (SEMIPRIVADA) {hoy-9}",1,600,"DÍA-CAMA"],
["S8-2","@hos_admisiones:S8","hoy-8","HABITACIÓN","DÍA-CAMA D-103 (SEMIPRIVADA) {hoy-8}",1,600,"DÍA-CAMA"],
["S8-3","@hos_admisiones:S8","hoy-9","PROCEDIMIENTO","PAQUETE HERNIORRAFIA UMBILICAL TODO INCLUIDO",1,7680,"MANUAL"],
["O1-1","@hos_admisiones:O1","hoy-160","HABITACIÓN","DÍA-CAMA D-202 (SEMIPRIVADA) {hoy-160}",1,650,"DÍA-CAMA"],
["O1-2","@hos_admisiones:O1","hoy-159","HABITACIÓN","DÍA-CAMA D-202 (SEMIPRIVADA) {hoy-159}",1,650,"DÍA-CAMA"],
["O2-1","@hos_admisiones:O2","hoy-110","HABITACIÓN","DÍA-CAMA D-201 (PRIVADA) {hoy-110}",1,900,"DÍA-CAMA"],
["O2-2","@hos_admisiones:O2","hoy-109","HABITACIÓN","DÍA-CAMA D-201 (PRIVADA) {hoy-109}",1,900,"DÍA-CAMA"],
["O3-1","@hos_admisiones:O3","hoy-50","HABITACIÓN","DÍA-CAMA D-202 (SEMIPRIVADA) {hoy-50}",1,650,"DÍA-CAMA"],
["O3-2","@hos_admisiones:O3","hoy-49","HABITACIÓN","DÍA-CAMA D-202 (SEMIPRIVADA) {hoy-49}",1,650,"DÍA-CAMA"],
["O4-1","@hos_admisiones:O4","hoy-20","HABITACIÓN","DÍA-CAMA D-201 (PRIVADA) {hoy-20}",1,900,"DÍA-CAMA"],
["O4-2","@hos_admisiones:O4","hoy-19","HABITACIÓN","DÍA-CAMA D-201 (PRIVADA) {hoy-19}",1,900,"DÍA-CAMA"],
["O4-3","@hos_admisiones:O4","hoy-18","HABITACIÓN","DÍA-CAMA D-201 (PRIVADA) {hoy-18}",1,900,"DÍA-CAMA"],
["O4-9","@hos_admisiones:O4","hoy-20","INSUMO","KIT DE CESÁREA SEGMENTARIA: CAMPOS QUIRÚRGICOS DESCARTABLES",2,95,"MANUAL"],
["O4-10","@hos_admisiones:O4","hoy-20","INSUMO","KIT DE CESÁREA SEGMENTARIA: SUTURA ABSORBIBLE 2-0",3,48,"MANUAL"],
["O5-1","@hos_admisiones:O5","hoy-16","HABITACIÓN","DÍA-CAMA D-202 (SEMIPRIVADA) {hoy-16}",1,650,"DÍA-CAMA"],
["O5-2","@hos_admisiones:O5","hoy-15","HABITACIÓN","DÍA-CAMA D-202 (SEMIPRIVADA) {hoy-15}",1,650,"DÍA-CAMA"],
["O6-1","@hos_admisiones:O6","hoy-12","HABITACIÓN","DÍA-CAMA D-201 (PRIVADA) {hoy-12}",1,900,"DÍA-CAMA"],
["O6-2","@hos_admisiones:O6","hoy-11","HABITACIÓN","DÍA-CAMA D-201 (PRIVADA) {hoy-11}",1,900,"DÍA-CAMA"],
["O6-3","@hos_admisiones:O6","hoy-10","HABITACIÓN","DÍA-CAMA D-201 (PRIVADA) {hoy-10}",1,900,"DÍA-CAMA"],
["O6-9","@hos_admisiones:O6","hoy-12","INSUMO","KIT DE CESÁREA SEGMENTARIA: CAMPOS QUIRÚRGICOS DESCARTABLES",2,95,"MANUAL"],
["O6-10","@hos_admisiones:O6","hoy-12","INSUMO","KIT DE CESÁREA SEGMENTARIA: SUTURA ABSORBIBLE 2-0",3,48,"MANUAL"],
["O7-1","@hos_admisiones:O7","hoy-8","HABITACIÓN","DÍA-CAMA D-202 (SEMIPRIVADA) {hoy-8}",1,650,"DÍA-CAMA"],
["O7-2","@hos_admisiones:O7","hoy-7","HABITACIÓN","DÍA-CAMA D-202 (SEMIPRIVADA) {hoy-7}",1,650,"DÍA-CAMA"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_cargos', 'admision_id,fecha,tipo,descripcion,cantidad,precio,origen', $j$[
["O8-1","@hos_admisiones:O8","hoy-3","HABITACIÓN","DÍA-CAMA D-201 (PRIVADA) {hoy-3}",1,900,"DÍA-CAMA"],
["O8-2","@hos_admisiones:O8","hoy-2","HABITACIÓN","DÍA-CAMA D-201 (PRIVADA) {hoy-2}",1,900,"DÍA-CAMA"],
["O8-7","@hos_admisiones:O8","hoy-3","INSUMO","KIT DE CESÁREA SEGMENTARIA: CAMPOS QUIRÚRGICOS DESCARTABLES",2,95,"MANUAL"],
["O8-8","@hos_admisiones:O8","hoy-3","INSUMO","KIT DE CESÁREA SEGMENTARIA: SUTURA ABSORBIBLE 2-0",3,48,"MANUAL"],
["D1-1","@hos_admisiones:D1","hoy-228","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-228}",1,3200,"DÍA-CAMA"],
["D1-2","@hos_admisiones:D1","hoy-227","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-227}",1,3200,"DÍA-CAMA"],
["D1-3","@hos_admisiones:D1","hoy-226","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-226}",1,3200,"DÍA-CAMA"],
["D1-4","@hos_admisiones:D1","hoy-225","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-225}",1,3200,"DÍA-CAMA"],
["D2-1","@hos_admisiones:D2","hoy-199","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-199}",1,3200,"DÍA-CAMA"],
["D3-1","@hos_admisiones:D3","hoy-170","HABITACIÓN","DÍA-CAMA D-102 (PRIVADA) {hoy-170}",1,850,"DÍA-CAMA"],
["D3-2","@hos_admisiones:D3","hoy-169","HABITACIÓN","DÍA-CAMA D-102 (PRIVADA) {hoy-169}",1,850,"DÍA-CAMA"],
["D3-3","@hos_admisiones:D3","hoy-168","HABITACIÓN","DÍA-CAMA D-102 (PRIVADA) {hoy-168}",1,850,"DÍA-CAMA"],
["D3-4","@hos_admisiones:D3","hoy-167","HABITACIÓN","DÍA-CAMA D-102 (PRIVADA) {hoy-167}",1,850,"DÍA-CAMA"],
["D3-5","@hos_admisiones:D3","hoy-166","HABITACIÓN","DÍA-CAMA D-102 (PRIVADA) {hoy-166}",1,850,"DÍA-CAMA"],
["D4-1","@hos_admisiones:D4","hoy-139","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-139}",1,3200,"DÍA-CAMA"],
["D4-2","@hos_admisiones:D4","hoy-138","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-138}",1,3200,"DÍA-CAMA"],
["D4-3","@hos_admisiones:D4","hoy-137","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-137}",1,3200,"DÍA-CAMA"],
["D4-4","@hos_admisiones:D4","hoy-136","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-136}",1,3200,"DÍA-CAMA"],
["D4-5","@hos_admisiones:D4","hoy-135","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-135}",1,3200,"DÍA-CAMA"],
["D4-6","@hos_admisiones:D4","hoy-134","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-134}",1,3200,"DÍA-CAMA"],
["D5-1","@hos_admisiones:D5","hoy-106","HABITACIÓN","DÍA-CAMA D-OBS1 (OBSERVACIÓN) {hoy-106}",1,450,"DÍA-CAMA"],
["D6-1","@hos_admisiones:D6","hoy-75","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-75}",1,3200,"DÍA-CAMA"],
["D6-2","@hos_admisiones:D6","hoy-74","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-74}",1,3200,"DÍA-CAMA"],
["D6-3","@hos_admisiones:D6","hoy-73","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-73}",1,3200,"DÍA-CAMA"],
["D6-4","@hos_admisiones:D6","hoy-72","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-72}",1,3200,"DÍA-CAMA"],
["D6-5","@hos_admisiones:D6","hoy-71","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-71}",1,3200,"DÍA-CAMA"],
["D7-1","@hos_admisiones:D7","hoy-46","HABITACIÓN","DÍA-CAMA D-103 (SEMIPRIVADA) {hoy-46}",1,600,"DÍA-CAMA"],
["D7-2","@hos_admisiones:D7","hoy-45","HABITACIÓN","DÍA-CAMA D-103 (SEMIPRIVADA) {hoy-45}",1,600,"DÍA-CAMA"],
["D7-3","@hos_admisiones:D7","hoy-44","HABITACIÓN","DÍA-CAMA D-103 (SEMIPRIVADA) {hoy-44}",1,600,"DÍA-CAMA"],
["D7-4","@hos_admisiones:D7","hoy-43","HABITACIÓN","DÍA-CAMA D-103 (SEMIPRIVADA) {hoy-43}",1,600,"DÍA-CAMA"],
["D8-1","@hos_admisiones:D8","hoy-13","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-13}",1,3200,"DÍA-CAMA"],
["D8-2","@hos_admisiones:D8","hoy-12","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-12}",1,3200,"DÍA-CAMA"],
["D8-3","@hos_admisiones:D8","hoy-11","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-11}",1,3200,"DÍA-CAMA"],
["D8-4","@hos_admisiones:D8","hoy-10","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-10}",1,3200,"DÍA-CAMA"],
["D8-5","@hos_admisiones:D8","hoy-9","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-9}",1,3200,"DÍA-CAMA"],
["D8-6","@hos_admisiones:D8","hoy-8","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-8}",1,3200,"DÍA-CAMA"],
["A1-1","@hos_admisiones:A1","hoy-3","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-3}",1,850,"DÍA-CAMA"],
["A1-2","@hos_admisiones:A1","hoy-2","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-2}",1,850,"DÍA-CAMA"],
["A1-3","@hos_admisiones:A1","hoy-1","HABITACIÓN","DÍA-CAMA D-101 (PRIVADA) {hoy-1}",1,850,"DÍA-CAMA"],
["A2-1","@hos_admisiones:A2","hoy-2","HABITACIÓN","DÍA-CAMA D-102 (PRIVADA) {hoy-2}",1,850,"DÍA-CAMA"],
["A2-2","@hos_admisiones:A2","hoy-1","HABITACIÓN","DÍA-CAMA D-102 (PRIVADA) {hoy-1}",1,850,"DÍA-CAMA"],
["A3-1","@hos_admisiones:A3","hoy-1","HABITACIÓN","DÍA-CAMA D-103 (SEMIPRIVADA) {hoy-1}",1,600,"DÍA-CAMA"],
["A4-1","@hos_admisiones:A4","hoy-2","HABITACIÓN","DÍA-CAMA D-301 (PRIVADA) {hoy-2}",1,800,"DÍA-CAMA"],
["A4-2","@hos_admisiones:A4","hoy-1","HABITACIÓN","DÍA-CAMA D-301 (PRIVADA) {hoy-1}",1,800,"DÍA-CAMA"],
["A5-1","@hos_admisiones:A5","hoy-4","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-4}",1,3200,"DÍA-CAMA"],
["A5-2","@hos_admisiones:A5","hoy-3","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-3}",1,3200,"DÍA-CAMA"],
["A5-3","@hos_admisiones:A5","hoy-2","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-2}",1,3200,"DÍA-CAMA"],
["A5-4","@hos_admisiones:A5","hoy-1","HABITACIÓN","DÍA-CAMA D-UCI1 (INTENSIVO) {hoy-1}",1,3200,"DÍA-CAMA"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_cargos', 'admision_id,fecha,servicio_id,tipo,descripcion,cantidad,precio,origen', $j$[
["S1-4","@hos_admisiones:S1","hoy-132","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S1-5","@hos_admisiones:S1","hoy-131","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S1-6","@hos_admisiones:S1","hoy-130","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S1-7","@hos_admisiones:S1","hoy-131","@@hos_servicios:QX-01","QUIRÓFANO","USO DE SALA DE OPERACIONES (HORA)",2,2000,"QUIRÓFANO"],
["S1-12","@hos_admisiones:S1","hoy-132","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["S1-13","@hos_admisiones:S1","hoy-132","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["S1-14","@hos_admisiones:S1","hoy-132","@@hos_servicios:IMG-01","IMAGENOLOGÍA","RAYOS X",1,350,"MANUAL"],
["S2-4","@hos_admisiones:S2","hoy-97","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S2-5","@hos_admisiones:S2","hoy-96","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S2-6","@hos_admisiones:S2","hoy-95","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S2-7","@hos_admisiones:S2","hoy-96","@@hos_servicios:QX-01","QUIRÓFANO","USO DE SALA DE OPERACIONES (HORA)",3,2000,"QUIRÓFANO"],
["S2-12","@hos_admisiones:S2","hoy-97","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["S2-13","@hos_admisiones:S2","hoy-97","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["S2-14","@hos_admisiones:S2","hoy-97","@@hos_servicios:IMG-02","IMAGENOLOGÍA","ULTRASONIDO",1,500,"MANUAL"],
["S3-3","@hos_admisiones:S3","hoy-66","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S3-4","@hos_admisiones:S3","hoy-65","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S3-5","@hos_admisiones:S3","hoy-66","@@hos_servicios:QX-01","QUIRÓFANO","USO DE SALA DE OPERACIONES (HORA)",2,2000,"QUIRÓFANO"],
["S3-10","@hos_admisiones:S3","hoy-66","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["S3-11","@hos_admisiones:S3","hoy-66","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["S3-12","@hos_admisiones:S3","hoy-66","@@hos_servicios:IMG-01","IMAGENOLOGÍA","RAYOS X",1,350,"MANUAL"],
["S4-5","@hos_admisiones:S4","hoy-40","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S4-6","@hos_admisiones:S4","hoy-39","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S4-7","@hos_admisiones:S4","hoy-38","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S4-8","@hos_admisiones:S4","hoy-37","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S4-9","@hos_admisiones:S4","hoy-39","@@hos_servicios:QX-01","QUIRÓFANO","USO DE SALA DE OPERACIONES (HORA)",3,2000,"QUIRÓFANO"],
["S4-14","@hos_admisiones:S4","hoy-40","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["S4-15","@hos_admisiones:S4","hoy-40","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["S4-16","@hos_admisiones:S4","hoy-40","@@hos_servicios:IMG-01","IMAGENOLOGÍA","RAYOS X",1,350,"MANUAL"],
["S5-6","@hos_admisiones:S5","hoy-22","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S5-7","@hos_admisiones:S5","hoy-21","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S5-8","@hos_admisiones:S5","hoy-20","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S5-9","@hos_admisiones:S5","hoy-19","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S5-10","@hos_admisiones:S5","hoy-18","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S5-11","@hos_admisiones:S5","hoy-22","@@hos_servicios:EME-01","PROCEDIMIENTO","ATENCIÓN DE EMERGENCIA",1,450,"MANUAL"],
["S5-14","@hos_admisiones:S5","hoy-22","@@hos_servicios:QX-01","QUIRÓFANO","USO DE SALA DE OPERACIONES (HORA)",3,2000,"QUIRÓFANO"],
["S5-19","@hos_admisiones:S5","hoy-22","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["S5-20","@hos_admisiones:S5","hoy-22","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["S5-21","@hos_admisiones:S5","hoy-22","@@hos_servicios:IMG-03","IMAGENOLOGÍA","TOMOGRAFÍA",1,2500,"MANUAL"],
["S7-5","@hos_admisiones:S7","hoy-12","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S7-6","@hos_admisiones:S7","hoy-11","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S7-7","@hos_admisiones:S7","hoy-10","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S7-8","@hos_admisiones:S7","hoy-9","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["S7-9","@hos_admisiones:S7","hoy-12","@@hos_servicios:EME-01","PROCEDIMIENTO","ATENCIÓN DE EMERGENCIA",1,450,"MANUAL"],
["S7-11","@hos_admisiones:S7","hoy-12","@@hos_servicios:QX-01","QUIRÓFANO","USO DE SALA DE OPERACIONES (HORA)",3,2000,"QUIRÓFANO"],
["S7-16","@hos_admisiones:S7","hoy-12","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["S7-17","@hos_admisiones:S7","hoy-12","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["S7-18","@hos_admisiones:S7","hoy-12","@@hos_servicios:IMG-02","IMAGENOLOGÍA","ULTRASONIDO",1,500,"MANUAL"],
["O1-3","@hos_admisiones:O1","hoy-160","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O1-4","@hos_admisiones:O1","hoy-159","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O1-6","@hos_admisiones:O1","hoy-160","@hos_servicios:8","QUIRÓFANO","USO DE SALA DE PARTOS",1,1200,"MANUAL"],
["O1-8","@hos_admisiones:O1","hoy-160","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["O2-3","@hos_admisiones:O2","hoy-110","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O2-4","@hos_admisiones:O2","hoy-109","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O2-6","@hos_admisiones:O2","hoy-110","@hos_servicios:8","QUIRÓFANO","USO DE SALA DE PARTOS",1,1200,"MANUAL"],
["O2-8","@hos_admisiones:O2","hoy-110","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["O3-3","@hos_admisiones:O3","hoy-50","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O3-4","@hos_admisiones:O3","hoy-49","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O3-6","@hos_admisiones:O3","hoy-50","@hos_servicios:8","QUIRÓFANO","USO DE SALA DE PARTOS",1,1200,"MANUAL"],
["O3-8","@hos_admisiones:O3","hoy-50","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["O4-4","@hos_admisiones:O4","hoy-20","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_cargos', 'admision_id,fecha,servicio_id,tipo,descripcion,cantidad,precio,origen', $j$[
["O4-5","@hos_admisiones:O4","hoy-19","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O4-6","@hos_admisiones:O4","hoy-18","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O4-8","@hos_admisiones:O4","hoy-20","@@hos_servicios:QX-01","QUIRÓFANO","USO DE SALA DE OPERACIONES (HORA)",2,2000,"QUIRÓFANO"],
["O4-13","@hos_admisiones:O4","hoy-20","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["O5-3","@hos_admisiones:O5","hoy-16","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O5-4","@hos_admisiones:O5","hoy-15","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O5-6","@hos_admisiones:O5","hoy-16","@hos_servicios:8","QUIRÓFANO","USO DE SALA DE PARTOS",1,1200,"MANUAL"],
["O5-8","@hos_admisiones:O5","hoy-16","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["O6-4","@hos_admisiones:O6","hoy-12","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O6-5","@hos_admisiones:O6","hoy-11","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O6-6","@hos_admisiones:O6","hoy-10","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O6-8","@hos_admisiones:O6","hoy-12","@@hos_servicios:QX-01","QUIRÓFANO","USO DE SALA DE OPERACIONES (HORA)",2,2000,"QUIRÓFANO"],
["O6-13","@hos_admisiones:O6","hoy-12","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["O7-3","@hos_admisiones:O7","hoy-8","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O7-4","@hos_admisiones:O7","hoy-7","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O7-6","@hos_admisiones:O7","hoy-8","@hos_servicios:8","QUIRÓFANO","USO DE SALA DE PARTOS",1,1200,"MANUAL"],
["O7-8","@hos_admisiones:O7","hoy-8","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["O8-3","@hos_admisiones:O8","hoy-3","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O8-4","@hos_admisiones:O8","hoy-2","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["O8-6","@hos_admisiones:O8","hoy-3","@@hos_servicios:QX-01","QUIRÓFANO","USO DE SALA DE OPERACIONES (HORA)",2,2000,"QUIRÓFANO"],
["O8-11","@hos_admisiones:O8","hoy-3","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["D1-5","@hos_admisiones:D1","hoy-228","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D1-6","@hos_admisiones:D1","hoy-227","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D1-7","@hos_admisiones:D1","hoy-226","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D1-8","@hos_admisiones:D1","hoy-225","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D1-9","@hos_admisiones:D1","hoy-228","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D1-10","@hos_admisiones:D1","hoy-227","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D1-11","@hos_admisiones:D1","hoy-226","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D1-12","@hos_admisiones:D1","hoy-225","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D1-13","@hos_admisiones:D1","hoy-228","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D1-14","@hos_admisiones:D1","hoy-227","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D1-15","@hos_admisiones:D1","hoy-226","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D1-16","@hos_admisiones:D1","hoy-225","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D1-17","@hos_admisiones:D1","hoy-228","@@hos_servicios:EME-01","PROCEDIMIENTO","ATENCIÓN DE EMERGENCIA",1,450,"MANUAL"],
["D1-20","@hos_admisiones:D1","hoy-228","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["D1-21","@hos_admisiones:D1","hoy-228","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["D1-22","@hos_admisiones:D1","hoy-228","@@hos_servicios:IMG-01","IMAGENOLOGÍA","RAYOS X",1,350,"MANUAL"],
["D2-2","@hos_admisiones:D2","hoy-199","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D2-3","@hos_admisiones:D2","hoy-199","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D2-4","@hos_admisiones:D2","hoy-199","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D2-6","@hos_admisiones:D2","hoy-199","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["D2-7","@hos_admisiones:D2","hoy-199","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["D2-8","@hos_admisiones:D2","hoy-199","@@hos_servicios:IMG-03","IMAGENOLOGÍA","TOMOGRAFÍA",1,2500,"MANUAL"],
["D3-6","@hos_admisiones:D3","hoy-170","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D3-7","@hos_admisiones:D3","hoy-169","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D3-8","@hos_admisiones:D3","hoy-168","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D3-9","@hos_admisiones:D3","hoy-167","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D3-10","@hos_admisiones:D3","hoy-166","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D3-11","@hos_admisiones:D3","hoy-170","@@hos_servicios:EME-01","PROCEDIMIENTO","ATENCIÓN DE EMERGENCIA",1,450,"MANUAL"],
["D3-14","@hos_admisiones:D3","hoy-170","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["D3-15","@hos_admisiones:D3","hoy-170","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["D3-16","@hos_admisiones:D3","hoy-170","@@hos_servicios:IMG-01","IMAGENOLOGÍA","RAYOS X",1,350,"MANUAL"],
["D4-7","@hos_admisiones:D4","hoy-139","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D4-8","@hos_admisiones:D4","hoy-138","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D4-9","@hos_admisiones:D4","hoy-137","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D4-10","@hos_admisiones:D4","hoy-136","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D4-11","@hos_admisiones:D4","hoy-135","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D4-12","@hos_admisiones:D4","hoy-134","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D4-13","@hos_admisiones:D4","hoy-139","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D4-14","@hos_admisiones:D4","hoy-138","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_cargos', 'admision_id,fecha,servicio_id,tipo,descripcion,cantidad,precio,origen', $j$[
["D4-15","@hos_admisiones:D4","hoy-137","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D4-16","@hos_admisiones:D4","hoy-136","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D4-17","@hos_admisiones:D4","hoy-135","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D4-18","@hos_admisiones:D4","hoy-134","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D4-19","@hos_admisiones:D4","hoy-139","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D4-20","@hos_admisiones:D4","hoy-138","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D4-21","@hos_admisiones:D4","hoy-137","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D4-22","@hos_admisiones:D4","hoy-136","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D4-23","@hos_admisiones:D4","hoy-135","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D4-24","@hos_admisiones:D4","hoy-134","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D4-25","@hos_admisiones:D4","hoy-139","@@hos_servicios:EME-01","PROCEDIMIENTO","ATENCIÓN DE EMERGENCIA",1,450,"MANUAL"],
["D4-28","@hos_admisiones:D4","hoy-139","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["D4-29","@hos_admisiones:D4","hoy-139","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["D4-30","@hos_admisiones:D4","hoy-139","@@hos_servicios:IMG-03","IMAGENOLOGÍA","TOMOGRAFÍA",1,2500,"MANUAL"],
["D5-2","@hos_admisiones:D5","hoy-106","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D5-4","@hos_admisiones:D5","hoy-106","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["D5-5","@hos_admisiones:D5","hoy-106","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["D5-6","@hos_admisiones:D5","hoy-106","@@hos_servicios:IMG-01","IMAGENOLOGÍA","RAYOS X",1,350,"MANUAL"],
["D6-6","@hos_admisiones:D6","hoy-75","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D6-7","@hos_admisiones:D6","hoy-74","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D6-8","@hos_admisiones:D6","hoy-73","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D6-9","@hos_admisiones:D6","hoy-72","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D6-10","@hos_admisiones:D6","hoy-71","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D6-11","@hos_admisiones:D6","hoy-75","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D6-12","@hos_admisiones:D6","hoy-74","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D6-13","@hos_admisiones:D6","hoy-73","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D6-14","@hos_admisiones:D6","hoy-72","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D6-15","@hos_admisiones:D6","hoy-71","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D6-16","@hos_admisiones:D6","hoy-75","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D6-17","@hos_admisiones:D6","hoy-74","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D6-18","@hos_admisiones:D6","hoy-73","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D6-19","@hos_admisiones:D6","hoy-72","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D6-20","@hos_admisiones:D6","hoy-71","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D6-21","@hos_admisiones:D6","hoy-75","@@hos_servicios:EME-01","PROCEDIMIENTO","ATENCIÓN DE EMERGENCIA",1,450,"MANUAL"],
["D6-24","@hos_admisiones:D6","hoy-75","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["D6-25","@hos_admisiones:D6","hoy-75","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["D6-26","@hos_admisiones:D6","hoy-75","@@hos_servicios:IMG-01","IMAGENOLOGÍA","RAYOS X",1,350,"MANUAL"],
["D7-5","@hos_admisiones:D7","hoy-46","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D7-6","@hos_admisiones:D7","hoy-45","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D7-7","@hos_admisiones:D7","hoy-44","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D7-8","@hos_admisiones:D7","hoy-43","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D7-9","@hos_admisiones:D7","hoy-46","@@hos_servicios:EME-01","PROCEDIMIENTO","ATENCIÓN DE EMERGENCIA",1,450,"MANUAL"],
["D7-12","@hos_admisiones:D7","hoy-46","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["D7-13","@hos_admisiones:D7","hoy-46","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["D7-14","@hos_admisiones:D7","hoy-46","@@hos_servicios:IMG-01","IMAGENOLOGÍA","RAYOS X",1,350,"MANUAL"],
["D8-7","@hos_admisiones:D8","hoy-13","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D8-8","@hos_admisiones:D8","hoy-12","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D8-9","@hos_admisiones:D8","hoy-11","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D8-10","@hos_admisiones:D8","hoy-10","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D8-11","@hos_admisiones:D8","hoy-9","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D8-12","@hos_admisiones:D8","hoy-8","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["D8-13","@hos_admisiones:D8","hoy-13","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D8-14","@hos_admisiones:D8","hoy-12","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D8-15","@hos_admisiones:D8","hoy-11","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D8-16","@hos_admisiones:D8","hoy-10","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D8-17","@hos_admisiones:D8","hoy-9","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D8-18","@hos_admisiones:D8","hoy-8","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["D8-19","@hos_admisiones:D8","hoy-13","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D8-20","@hos_admisiones:D8","hoy-12","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D8-21","@hos_admisiones:D8","hoy-11","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_cargos', 'admision_id,fecha,servicio_id,tipo,descripcion,cantidad,precio,origen', $j$[
["D8-22","@hos_admisiones:D8","hoy-10","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D8-23","@hos_admisiones:D8","hoy-9","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D8-24","@hos_admisiones:D8","hoy-8","@hos_servicios:5","PROCEDIMIENTO","VENTILACIÓN MECÁNICA (DÍA)",1,1800,"MANUAL"],
["D8-25","@hos_admisiones:D8","hoy-13","@@hos_servicios:EME-01","PROCEDIMIENTO","ATENCIÓN DE EMERGENCIA",1,450,"MANUAL"],
["D8-28","@hos_admisiones:D8","hoy-13","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["D8-29","@hos_admisiones:D8","hoy-13","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["D8-30","@hos_admisiones:D8","hoy-13","@@hos_servicios:IMG-01","IMAGENOLOGÍA","RAYOS X",1,350,"MANUAL"],
["A1-4","@hos_admisiones:A1","hoy-3","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["A1-5","@hos_admisiones:A1","hoy-2","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["A1-6","@hos_admisiones:A1","hoy-1","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["A1-8","@hos_admisiones:A1","hoy-3","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["A1-9","@hos_admisiones:A1","hoy-3","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["A1-10","@hos_admisiones:A1","hoy-3","@@hos_servicios:IMG-01","IMAGENOLOGÍA","RAYOS X",1,350,"MANUAL"],
["A2-3","@hos_admisiones:A2","hoy-2","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["A2-4","@hos_admisiones:A2","hoy-1","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["A2-6","@hos_admisiones:A2","hoy-2","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["A2-7","@hos_admisiones:A2","hoy-2","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["A2-8","@hos_admisiones:A2","hoy-2","@@hos_servicios:IMG-02","IMAGENOLOGÍA","ULTRASONIDO",1,500,"MANUAL"],
["A3-2","@hos_admisiones:A3","hoy-1","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["A3-4","@hos_admisiones:A3","hoy-1","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["A3-5","@hos_admisiones:A3","hoy-1","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["A3-6","@hos_admisiones:A3","hoy-1","@@hos_servicios:IMG-01","IMAGENOLOGÍA","RAYOS X",1,350,"MANUAL"],
["A4-3","@hos_admisiones:A4","hoy-2","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["A4-4","@hos_admisiones:A4","hoy-1","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["A4-6","@hos_admisiones:A4","hoy-2","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["A4-7","@hos_admisiones:A4","hoy-2","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["A4-8","@hos_admisiones:A4","hoy-2","@@hos_servicios:IMG-01","IMAGENOLOGÍA","RAYOS X",1,350,"MANUAL"],
["A5-5","@hos_admisiones:A5","hoy-4","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["A5-6","@hos_admisiones:A5","hoy-3","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["A5-7","@hos_admisiones:A5","hoy-2","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["A5-8","@hos_admisiones:A5","hoy-1","@@hos_servicios:ENF-01","PROCEDIMIENTO","CUIDADOS DE ENFERMERÍA (DÍA)",1,300,"MANUAL"],
["A5-9","@hos_admisiones:A5","hoy-4","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["A5-10","@hos_admisiones:A5","hoy-3","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["A5-11","@hos_admisiones:A5","hoy-2","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["A5-12","@hos_admisiones:A5","hoy-1","@hos_servicios:3","PROCEDIMIENTO","MONITOREO CARDÍACO (DÍA)",1,400,"MANUAL"],
["A5-14","@hos_admisiones:A5","hoy-4","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["A5-15","@hos_admisiones:A5","hoy-4","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["A5-16","@hos_admisiones:A5","hoy-4","@@hos_servicios:IMG-03","IMAGENOLOGÍA","TOMOGRAFÍA",1,2500,"MANUAL"],
["A6-1","@hos_admisiones:A6","hoy","@@hos_servicios:EME-01","PROCEDIMIENTO","ATENCIÓN DE EMERGENCIA",1,450,"MANUAL"],
["A6-3","@hos_admisiones:A6","hoy","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["A6-4","@hos_admisiones:A6","hoy","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["A6-5","@hos_admisiones:A6","hoy","@@hos_servicios:IMG-03","IMAGENOLOGÍA","TOMOGRAFÍA",1,2500,"MANUAL"],
["A7-1","@hos_admisiones:A7","hoy","@@hos_servicios:EME-01","PROCEDIMIENTO","ATENCIÓN DE EMERGENCIA",1,450,"MANUAL"],
["A7-3","@hos_admisiones:A7","hoy","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["A7-4","@hos_admisiones:A7","hoy","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["A7-5","@hos_admisiones:A7","hoy","@@hos_servicios:IMG-02","IMAGENOLOGÍA","ULTRASONIDO",1,500,"MANUAL"],
["A8-1","@hos_admisiones:A8","hoy","@@hos_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA",1,120,"MANUAL"],
["A8-2","@hos_admisiones:A8","hoy","@@hos_servicios:LAB-02","LABORATORIO","QUÍMICA SANGUÍNEA",1,250,"MANUAL"],
["A8-3","@hos_admisiones:A8","hoy","@@hos_servicios:IMG-01","IMAGENOLOGÍA","RAYOS X",1,350,"MANUAL"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_cargos', 'admision_id,fecha,servicio_id,tipo,descripcion,medico_id,cantidad,precio,origen,honorario_liq_id', $j$[
["S1-10","@hos_admisiones:S1","hoy-131","@@hos_servicios:QX-02","HONORARIO","HONORARIO DE CIRUJANO (APENDICECTOMÍA LAPAROSCÓPICA)","@hos_medicos:2",1,7500,"MANUAL","@hos_honorarios:ANT2"],
["S1-11","@hos_admisiones:S1","hoy-131","@@hos_servicios:QX-03","HONORARIO","HONORARIO DE ANESTESIÓLOGO","@hos_medicos:6",1,3000,"MANUAL","@hos_honorarios:ANT6"],
["S2-10","@hos_admisiones:S2","hoy-96","@@hos_servicios:QX-02","HONORARIO","HONORARIO DE CIRUJANO (COLECISTECTOMÍA LAPAROSCÓPICA)","@hos_medicos:2",1,9000,"MANUAL","@hos_honorarios:ANT2"],
["S2-11","@hos_admisiones:S2","hoy-96","@@hos_servicios:QX-03","HONORARIO","HONORARIO DE ANESTESIÓLOGO","@hos_medicos:6",1,3600,"MANUAL","@hos_honorarios:ANT6"],
["S3-8","@hos_admisiones:S3","hoy-66","@@hos_servicios:QX-02","HONORARIO","HONORARIO DE CIRUJANO (HERNIORRAFIA INGUINAL)","@hos_medicos:2",1,5500,"MANUAL","@hos_honorarios:ANT2"],
["S3-9","@hos_admisiones:S3","hoy-66","@@hos_servicios:QX-03","HONORARIO","HONORARIO DE ANESTESIÓLOGO","@hos_medicos:6",1,2200,"MANUAL","@hos_honorarios:ANT6"],
["S4-12","@hos_admisiones:S4","hoy-39","@@hos_servicios:QX-02","HONORARIO","HONORARIO DE CIRUJANO (REDUCCIÓN ABIERTA CON FIJACIÓN INTERNA DE FRACTURA)","@hos_medicos:5",1,11000,"MANUAL","@hos_honorarios:ANT5"],
["S4-13","@hos_admisiones:S4","hoy-39","@@hos_servicios:QX-03","HONORARIO","HONORARIO DE ANESTESIÓLOGO","@hos_medicos:6",1,4400,"MANUAL","@hos_honorarios:ANT6"],
["S5-12","@hos_admisiones:S5","hoy-22","@@hos_servicios:CON-02","HONORARIO","EVALUACIÓN MÉDICA DE EMERGENCIA","@hos_medicos:8",1,500,"MANUAL","@hos_honorarios:MES8"],
["S5-13","@hos_admisiones:S5","hoy-21","@@hos_servicios:CON-02","HONORARIO","INTERCONSULTA DE MEDICINA INTERNA","@hos_medicos:1",1,650,"MANUAL","@hos_honorarios:MES1"],
["S5-17","@hos_admisiones:S5","hoy-22","@@hos_servicios:QX-02","HONORARIO","HONORARIO DE CIRUJANO (REDUCCIÓN ABIERTA CON FIJACIÓN INTERNA DE FRACTURA)","@hos_medicos:5",1,11000,"MANUAL","@hos_honorarios:MES5"],
["S5-18","@hos_admisiones:S5","hoy-22","@@hos_servicios:QX-03","HONORARIO","HONORARIO DE ANESTESIÓLOGO","@hos_medicos:6",1,4400,"MANUAL","@hos_honorarios:MES6"],
["S6-4","@hos_admisiones:S6","hoy-15","@@hos_servicios:CON-02","HONORARIO","INTERCONSULTA DE MEDICINA INTERNA","@hos_medicos:1",1,650,"MANUAL","@hos_honorarios:MES1"],
["S6-6","@hos_admisiones:S6","hoy-15","@@hos_servicios:QX-02","HONORARIO","HONORARIO DE CIRUJANO (COLECISTECTOMÍA LAPAROSCÓPICA)","@hos_medicos:2",1,9000,"MANUAL","@hos_honorarios:MES2"],
["S6-7","@hos_admisiones:S6","hoy-15","@@hos_servicios:QX-03","HONORARIO","HONORARIO DE ANESTESIÓLOGO","@hos_medicos:6",1,3600,"MANUAL","@hos_honorarios:MES6"],
["S7-10","@hos_admisiones:S7","hoy-12","@@hos_servicios:CON-02","HONORARIO","EVALUACIÓN MÉDICA DE EMERGENCIA","@hos_medicos:8",1,500,"MANUAL","@hos_honorarios:MES8"],
["S7-14","@hos_admisiones:S7","hoy-12","@@hos_servicios:QX-02","HONORARIO","HONORARIO DE CIRUJANO (HISTERECTOMÍA ABDOMINAL)","@hos_medicos:4",1,9800,"MANUAL","@hos_honorarios:MES4"],
["S7-15","@hos_admisiones:S7","hoy-12","@@hos_servicios:QX-03","HONORARIO","HONORARIO DE ANESTESIÓLOGO","@hos_medicos:6",1,3920,"MANUAL","@hos_honorarios:MES6"],
["S8-4","@hos_admisiones:S8","hoy-9","@@hos_servicios:QX-02","HONORARIO","HONORARIO DE CIRUJANO (HERNIORRAFIA UMBILICAL)","@hos_medicos:2",1,4800,"MANUAL","@hos_honorarios:MES2"],
["S8-5","@hos_admisiones:S8","hoy-9","@@hos_servicios:QX-03","HONORARIO","HONORARIO DE ANESTESIÓLOGO","@hos_medicos:6",1,1920,"MANUAL","@hos_honorarios:MES6"],
["O1-5","@hos_admisiones:O1","hoy-160","@hos_servicios:6","HONORARIO","ATENCIÓN DEL RECIÉN NACIDO","@hos_medicos:3",1,1200,"MANUAL","@hos_honorarios:ANT3"],
["O1-7","@hos_admisiones:O1","hoy-160","@@hos_servicios:QX-02","HONORARIO","HONORARIO DE ATENCIÓN DEL PARTO","@hos_medicos:4",1,4000,"MANUAL","@hos_honorarios:ANT4"],
["O2-5","@hos_admisiones:O2","hoy-110","@hos_servicios:6","HONORARIO","ATENCIÓN DEL RECIÉN NACIDO","@hos_medicos:3",1,1200,"MANUAL","@hos_honorarios:ANT3"],
["O2-7","@hos_admisiones:O2","hoy-110","@@hos_servicios:QX-02","HONORARIO","HONORARIO DE ATENCIÓN DEL PARTO","@hos_medicos:4",1,4000,"MANUAL","@hos_honorarios:ANT4"],
["O3-5","@hos_admisiones:O3","hoy-50","@hos_servicios:6","HONORARIO","ATENCIÓN DEL RECIÉN NACIDO","@hos_medicos:3",1,1200,"MANUAL","@hos_honorarios:ANT3"],
["O3-7","@hos_admisiones:O3","hoy-50","@@hos_servicios:QX-02","HONORARIO","HONORARIO DE ATENCIÓN DEL PARTO","@hos_medicos:4",1,4000,"MANUAL","@hos_honorarios:ANT4"],
["O4-7","@hos_admisiones:O4","hoy-20","@hos_servicios:6","HONORARIO","ATENCIÓN DEL RECIÉN NACIDO","@hos_medicos:3",1,1200,"MANUAL","@hos_honorarios:MES3"],
["O4-11","@hos_admisiones:O4","hoy-20","@@hos_servicios:QX-02","HONORARIO","HONORARIO DE CIRUJANO (CESÁREA SEGMENTARIA)","@hos_medicos:4",1,6500,"MANUAL","@hos_honorarios:MES4"],
["O4-12","@hos_admisiones:O4","hoy-20","@@hos_servicios:QX-03","HONORARIO","HONORARIO DE ANESTESIÓLOGO","@hos_medicos:6",1,2600,"MANUAL","@hos_honorarios:MES6"],
["O5-5","@hos_admisiones:O5","hoy-16","@hos_servicios:6","HONORARIO","ATENCIÓN DEL RECIÉN NACIDO","@hos_medicos:3",1,1200,"MANUAL","@hos_honorarios:MES3"],
["O5-7","@hos_admisiones:O5","hoy-16","@@hos_servicios:QX-02","HONORARIO","HONORARIO DE ATENCIÓN DEL PARTO","@hos_medicos:4",1,4000,"MANUAL","@hos_honorarios:MES4"],
["O6-7","@hos_admisiones:O6","hoy-12","@hos_servicios:6","HONORARIO","ATENCIÓN DEL RECIÉN NACIDO","@hos_medicos:3",1,1200,"MANUAL","@hos_honorarios:MES3"],
["O6-11","@hos_admisiones:O6","hoy-12","@@hos_servicios:QX-02","HONORARIO","HONORARIO DE CIRUJANO (CESÁREA SEGMENTARIA)","@hos_medicos:4",1,6500,"MANUAL","@hos_honorarios:MES4"],
["O6-12","@hos_admisiones:O6","hoy-12","@@hos_servicios:QX-03","HONORARIO","HONORARIO DE ANESTESIÓLOGO","@hos_medicos:6",1,2600,"MANUAL","@hos_honorarios:MES6"],
["O7-5","@hos_admisiones:O7","hoy-8","@hos_servicios:6","HONORARIO","ATENCIÓN DEL RECIÉN NACIDO","@hos_medicos:3",1,1200,"MANUAL","@hos_honorarios:MES3"],
["O7-7","@hos_admisiones:O7","hoy-8","@@hos_servicios:QX-02","HONORARIO","HONORARIO DE ATENCIÓN DEL PARTO","@hos_medicos:4",1,4000,"MANUAL","@hos_honorarios:MES4"],
["D1-18","@hos_admisiones:D1","hoy-228","@@hos_servicios:CON-02","HONORARIO","EVALUACIÓN MÉDICA DE EMERGENCIA","@hos_medicos:8",1,500,"MANUAL","@hos_honorarios:ANT8"],
["D1-19","@hos_admisiones:D1","hoy-225","@hos_servicios:7","HONORARIO","VISITA MÉDICA HOSPITALARIA (4 DÍAS)","@hos_medicos:7",4,700,"MANUAL","@hos_honorarios:ANT7"],
["D2-5","@hos_admisiones:D2","hoy-199","@hos_servicios:7","HONORARIO","VISITA MÉDICA HOSPITALARIA (1 DÍAS)","@hos_medicos:7",1,700,"MANUAL","@hos_honorarios:ANT7"],
["D3-12","@hos_admisiones:D3","hoy-170","@@hos_servicios:CON-02","HONORARIO","EVALUACIÓN MÉDICA DE EMERGENCIA","@hos_medicos:8",1,500,"MANUAL","@hos_honorarios:ANT8"],
["D3-13","@hos_admisiones:D3","hoy-166","@hos_servicios:7","HONORARIO","VISITA MÉDICA HOSPITALARIA (5 DÍAS)","@hos_medicos:1",5,400,"MANUAL","@hos_honorarios:ANT1"],
["D4-26","@hos_admisiones:D4","hoy-139","@@hos_servicios:CON-02","HONORARIO","EVALUACIÓN MÉDICA DE EMERGENCIA","@hos_medicos:8",1,500,"MANUAL","@hos_honorarios:ANT8"],
["D4-27","@hos_admisiones:D4","hoy-134","@hos_servicios:7","HONORARIO","VISITA MÉDICA HOSPITALARIA (6 DÍAS)","@hos_medicos:7",6,700,"MANUAL","@hos_honorarios:ANT7"],
["D5-3","@hos_admisiones:D5","hoy-106","@hos_servicios:7","HONORARIO","VISITA MÉDICA HOSPITALARIA (1 DÍAS)","@hos_medicos:8",1,400,"MANUAL","@hos_honorarios:ANT8"],
["D6-22","@hos_admisiones:D6","hoy-75","@@hos_servicios:CON-02","HONORARIO","EVALUACIÓN MÉDICA DE EMERGENCIA","@hos_medicos:8",1,500,"MANUAL","@hos_honorarios:ANT8"],
["D6-23","@hos_admisiones:D6","hoy-71","@hos_servicios:7","HONORARIO","VISITA MÉDICA HOSPITALARIA (5 DÍAS)","@hos_medicos:7",5,700,"MANUAL","@hos_honorarios:ANT7"],
["D7-10","@hos_admisiones:D7","hoy-46","@@hos_servicios:CON-02","HONORARIO","EVALUACIÓN MÉDICA DE EMERGENCIA","@hos_medicos:8",1,500,"MANUAL","@hos_honorarios:ANT8"],
["D7-11","@hos_admisiones:D7","hoy-43","@hos_servicios:7","HONORARIO","VISITA MÉDICA HOSPITALARIA (4 DÍAS)","@hos_medicos:1",4,400,"MANUAL","@hos_honorarios:ANT1"],
["D8-26","@hos_admisiones:D8","hoy-13","@@hos_servicios:CON-02","HONORARIO","EVALUACIÓN MÉDICA DE EMERGENCIA","@hos_medicos:8",1,500,"MANUAL","@hos_honorarios:MES8"],
["D8-27","@hos_admisiones:D8","hoy-8","@hos_servicios:7","HONORARIO","VISITA MÉDICA HOSPITALARIA (6 DÍAS)","@hos_medicos:7",6,700,"MANUAL","@hos_honorarios:MES7"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_cargos', 'admision_id,fecha,tipo,descripcion,cantidad,precio,origen,producto_id,movimiento_id', $j$[
["S1-15","@hos_admisiones:S1","hoy-132","MEDICAMENTO","CEFTRIAXONA 1 G FRASCO AMPOLLA · SALUD-DEMO-01 · lote L101",6,48,"FARMACIA","@productos:1","@inventario_movimientos:S1-15"],
["S1-16","@hos_admisiones:S1","hoy-131","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA · SALUD-DEMO-03 · lote L103",8,22,"FARMACIA","@productos:3","@inventario_movimientos:S1-16"],
["S1-17","@hos_admisiones:S1","hoy-130","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",6,45,"FARMACIA","@productos:5","@inventario_movimientos:S1-17"],
["S1-19","@hos_admisiones:S1","hoy-131","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:S1-19"],
["S2-15","@hos_admisiones:S2","hoy-97","MEDICAMENTO","CEFTRIAXONA 1 G FRASCO AMPOLLA · SALUD-DEMO-01 · lote L101",6,48,"FARMACIA","@productos:1","@inventario_movimientos:S2-15"],
["S2-16","@hos_admisiones:S2","hoy-96","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA · SALUD-DEMO-03 · lote L103",8,22,"FARMACIA","@productos:3","@inventario_movimientos:S2-16"],
["S2-17","@hos_admisiones:S2","hoy-95","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",6,45,"FARMACIA","@productos:5","@inventario_movimientos:S2-17"],
["S2-19","@hos_admisiones:S2","hoy-96","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:S2-19"],
["S3-13","@hos_admisiones:S3","hoy-66","MEDICAMENTO","CEFTRIAXONA 1 G FRASCO AMPOLLA · SALUD-DEMO-01 · lote L101",6,48,"FARMACIA","@productos:1","@inventario_movimientos:S3-13"],
["S3-14","@hos_admisiones:S3","hoy-65","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA · SALUD-DEMO-03 · lote L103",8,22,"FARMACIA","@productos:3","@inventario_movimientos:S3-14"],
["S3-15","@hos_admisiones:S3","hoy-66","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",6,45,"FARMACIA","@productos:5","@inventario_movimientos:S3-15"],
["S3-17","@hos_admisiones:S3","hoy-66","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:S3-17"],
["S4-17","@hos_admisiones:S4","hoy-40","MEDICAMENTO","CEFTRIAXONA 1 G FRASCO AMPOLLA · SALUD-DEMO-01 · lote L101",6,48,"FARMACIA","@productos:1","@inventario_movimientos:S4-17"],
["S4-18","@hos_admisiones:S4","hoy-39","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA · SALUD-DEMO-03 · lote L103",8,22,"FARMACIA","@productos:3","@inventario_movimientos:S4-18"],
["S4-19","@hos_admisiones:S4","hoy-38","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",6,45,"FARMACIA","@productos:5","@inventario_movimientos:S4-19"],
["S4-21","@hos_admisiones:S4","hoy-40","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:S4-21"],
["S5-22","@hos_admisiones:S5","hoy-22","MEDICAMENTO","CEFTRIAXONA 1 G FRASCO AMPOLLA · SALUD-DEMO-01 · lote L101",6,48,"FARMACIA","@productos:1","@inventario_movimientos:S5-22"],
["S5-23","@hos_admisiones:S5","hoy-21","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA · SALUD-DEMO-03 · lote L103",8,22,"FARMACIA","@productos:3","@inventario_movimientos:S5-23"],
["S5-24","@hos_admisiones:S5","hoy-20","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",6,45,"FARMACIA","@productos:5","@inventario_movimientos:S5-24"],
["S5-26","@hos_admisiones:S5","hoy-18","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:S5-26"],
["S5-27","@hos_admisiones:S5","hoy-17","MEDICAMENTO","DEVOLUCIÓN: SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",1,-45,"FARMACIA","@productos:5","@inventario_movimientos:S5-27"],
["S6-8","@hos_admisiones:S6","hoy-16","MEDICAMENTO","CEFTRIAXONA 1 G FRASCO AMPOLLA · SALUD-DEMO-01 · lote L101",6,48,"FARMACIA","@productos:1","@inventario_movimientos:S6-8"],
["S6-9","@hos_admisiones:S6","hoy-15","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA · SALUD-DEMO-03 · lote L103",8,22,"FARMACIA","@productos:3","@inventario_movimientos:S6-9"],
["S6-10","@hos_admisiones:S6","hoy-14","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",6,45,"FARMACIA","@productos:5","@inventario_movimientos:S6-10"],
["S6-12","@hos_admisiones:S6","hoy-15","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:S6-12"],
["S7-19","@hos_admisiones:S7","hoy-12","MEDICAMENTO","CEFTRIAXONA 1 G FRASCO AMPOLLA · SALUD-DEMO-01 · lote L101",6,48,"FARMACIA","@productos:1","@inventario_movimientos:S7-19"],
["S7-20","@hos_admisiones:S7","hoy-11","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA · SALUD-DEMO-03 · lote L103",8,22,"FARMACIA","@productos:3","@inventario_movimientos:S7-20"],
["S7-21","@hos_admisiones:S7","hoy-10","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",6,45,"FARMACIA","@productos:5","@inventario_movimientos:S7-21"],
["S7-23","@hos_admisiones:S7","hoy-12","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:S7-23"],
["S7-24","@hos_admisiones:S7","hoy-8","MEDICAMENTO","DEVOLUCIÓN: SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",1,-45,"FARMACIA","@productos:5","@inventario_movimientos:S7-24"],
["S8-6","@hos_admisiones:S8","hoy-9","MEDICAMENTO","CEFTRIAXONA 1 G FRASCO AMPOLLA · SALUD-DEMO-01 · lote L101",6,48,"FARMACIA","@productos:1","@inventario_movimientos:S8-6"],
["S8-7","@hos_admisiones:S8","hoy-8","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA · SALUD-DEMO-03 · lote L103",8,22,"FARMACIA","@productos:3","@inventario_movimientos:S8-7"],
["S8-8","@hos_admisiones:S8","hoy-9","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",6,45,"FARMACIA","@productos:5","@inventario_movimientos:S8-8"],
["S8-10","@hos_admisiones:S8","hoy-9","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:S8-10"],
["O1-9","@hos_admisiones:O1","hoy-160","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA · SALUD-DEMO-03 · lote L103",4,22,"FARMACIA","@productos:3","@inventario_movimientos:O1-9"],
["O1-10","@hos_admisiones:O1","hoy-159","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",3,45,"FARMACIA","@productos:5","@inventario_movimientos:O1-10"],
["O1-11","@hos_admisiones:O1","hoy-160","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA · SALUD-DEMO-02 · lote L102",2,42,"FARMACIA","@productos:2","@inventario_movimientos:O1-11"],
["O1-12","@hos_admisiones:O1","hoy-159","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:O1-12"],
["O2-9","@hos_admisiones:O2","hoy-110","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA · SALUD-DEMO-03 · lote L103",4,22,"FARMACIA","@productos:3","@inventario_movimientos:O2-9"],
["O2-10","@hos_admisiones:O2","hoy-109","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",3,45,"FARMACIA","@productos:5","@inventario_movimientos:O2-10"],
["O2-11","@hos_admisiones:O2","hoy-110","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA · SALUD-DEMO-02 · lote L102",2,42,"FARMACIA","@productos:2","@inventario_movimientos:O2-11"],
["O2-12","@hos_admisiones:O2","hoy-109","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:O2-12"],
["O3-9","@hos_admisiones:O3","hoy-50","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA · SALUD-DEMO-03 · lote L103",4,22,"FARMACIA","@productos:3","@inventario_movimientos:O3-9"],
["O3-10","@hos_admisiones:O3","hoy-49","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",3,45,"FARMACIA","@productos:5","@inventario_movimientos:O3-10"],
["O3-11","@hos_admisiones:O3","hoy-50","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA · SALUD-DEMO-02 · lote L102",2,42,"FARMACIA","@productos:2","@inventario_movimientos:O3-11"],
["O3-12","@hos_admisiones:O3","hoy-49","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:O3-12"],
["O4-14","@hos_admisiones:O4","hoy-20","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA · SALUD-DEMO-03 · lote L103",4,22,"FARMACIA","@productos:3","@inventario_movimientos:O4-14"],
["O4-15","@hos_admisiones:O4","hoy-19","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",3,45,"FARMACIA","@productos:5","@inventario_movimientos:O4-15"],
["O4-16","@hos_admisiones:O4","hoy-18","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA · SALUD-DEMO-02 · lote L102",2,42,"FARMACIA","@productos:2","@inventario_movimientos:O4-16"],
["O4-18","@hos_admisiones:O4","hoy-19","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:O4-18"],
["O5-9","@hos_admisiones:O5","hoy-16","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA · SALUD-DEMO-03 · lote L103",4,22,"FARMACIA","@productos:3","@inventario_movimientos:O5-9"],
["O5-10","@hos_admisiones:O5","hoy-15","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",3,45,"FARMACIA","@productos:5","@inventario_movimientos:O5-10"],
["O5-11","@hos_admisiones:O5","hoy-16","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA · SALUD-DEMO-02 · lote L102",2,42,"FARMACIA","@productos:2","@inventario_movimientos:O5-11"],
["O5-12","@hos_admisiones:O5","hoy-15","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:O5-12"],
["O5-13","@hos_admisiones:O5","hoy-14","MEDICAMENTO","DEVOLUCIÓN: SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",1,-45,"FARMACIA","@productos:5","@inventario_movimientos:O5-13"],
["O6-14","@hos_admisiones:O6","hoy-12","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA · SALUD-DEMO-03 · lote L103",4,22,"FARMACIA","@productos:3","@inventario_movimientos:O6-14"],
["O6-15","@hos_admisiones:O6","hoy-11","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",3,45,"FARMACIA","@productos:5","@inventario_movimientos:O6-15"],
["O6-16","@hos_admisiones:O6","hoy-10","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA · SALUD-DEMO-02 · lote L102",2,42,"FARMACIA","@productos:2","@inventario_movimientos:O6-16"],
["O6-18","@hos_admisiones:O6","hoy-11","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:O6-18"],
["O7-9","@hos_admisiones:O7","hoy-8","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA · SALUD-DEMO-03 · lote L103",4,22,"FARMACIA","@productos:3","@inventario_movimientos:O7-9"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_cargos', 'admision_id,fecha,tipo,descripcion,cantidad,precio,origen,producto_id,movimiento_id', $j$[
["O7-10","@hos_admisiones:O7","hoy-7","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",3,45,"FARMACIA","@productos:5","@inventario_movimientos:O7-10"],
["O7-11","@hos_admisiones:O7","hoy-8","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA · SALUD-DEMO-02 · lote L102",2,42,"FARMACIA","@productos:2","@inventario_movimientos:O7-11"],
["O7-12","@hos_admisiones:O7","hoy-7","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:O7-12"],
["O7-13","@hos_admisiones:O7","hoy-6","MEDICAMENTO","DEVOLUCIÓN: SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",1,-45,"FARMACIA","@productos:5","@inventario_movimientos:O7-13"],
["O8-12","@hos_admisiones:O8","hoy-3","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA · SALUD-DEMO-03 · lote L103",4,22,"FARMACIA","@productos:3","@inventario_movimientos:O8-12"],
["O8-13","@hos_admisiones:O8","hoy-2","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",3,45,"FARMACIA","@productos:5","@inventario_movimientos:O8-13"],
["O8-14","@hos_admisiones:O8","hoy-3","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA · SALUD-DEMO-02 · lote L102",2,42,"FARMACIA","@productos:2","@inventario_movimientos:O8-14"],
["O8-16","@hos_admisiones:O8","hoy-3","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:O8-16"],
["D1-23","@hos_admisiones:D1","hoy-228","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN · SALUD-DEMO-04 · lote L104",8,85,"FARMACIA","@productos:4","@inventario_movimientos:D1-23"],
["D1-24","@hos_admisiones:D1","hoy-227","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",10,45,"FARMACIA","@productos:5","@inventario_movimientos:D1-24"],
["D1-25","@hos_admisiones:D1","hoy-226","MEDICAMENTO","ENOXAPARINA 40 MG JERINGA · SALUD-DEMO-06 · lote L106",4,145,"FARMACIA","@productos:6","@inventario_movimientos:D1-25"],
["D1-28","@hos_admisiones:D1","hoy-227","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:D1-28"],
["D2-9","@hos_admisiones:D2","hoy-199","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN · SALUD-DEMO-04 · lote L104",8,85,"FARMACIA","@productos:4","@inventario_movimientos:D2-9"],
["D2-10","@hos_admisiones:D2","hoy-199","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",10,45,"FARMACIA","@productos:5","@inventario_movimientos:D2-10"],
["D2-11","@hos_admisiones:D2","hoy-199","MEDICAMENTO","ENOXAPARINA 40 MG JERINGA · SALUD-DEMO-06 · lote L106",4,145,"FARMACIA","@productos:6","@inventario_movimientos:D2-11"],
["D2-14","@hos_admisiones:D2","hoy-199","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:D2-14"],
["D3-17","@hos_admisiones:D3","hoy-170","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN · SALUD-DEMO-04 · lote L104",8,85,"FARMACIA","@productos:4","@inventario_movimientos:D3-17"],
["D3-18","@hos_admisiones:D3","hoy-169","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",10,45,"FARMACIA","@productos:5","@inventario_movimientos:D3-18"],
["D3-19","@hos_admisiones:D3","hoy-168","MEDICAMENTO","ENOXAPARINA 40 MG JERINGA · SALUD-DEMO-06 · lote L106",4,145,"FARMACIA","@productos:6","@inventario_movimientos:D3-19"],
["D3-22","@hos_admisiones:D3","hoy-170","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:D3-22"],
["D4-31","@hos_admisiones:D4","hoy-139","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN · SALUD-DEMO-04 · lote L104",8,85,"FARMACIA","@productos:4","@inventario_movimientos:D4-31"],
["D4-32","@hos_admisiones:D4","hoy-138","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",10,45,"FARMACIA","@productos:5","@inventario_movimientos:D4-32"],
["D4-33","@hos_admisiones:D4","hoy-137","MEDICAMENTO","ENOXAPARINA 40 MG JERINGA · SALUD-DEMO-06 · lote L106",4,145,"FARMACIA","@productos:6","@inventario_movimientos:D4-33"],
["D4-36","@hos_admisiones:D4","hoy-134","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:D4-36"],
["D5-7","@hos_admisiones:D5","hoy-106","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN · SALUD-DEMO-04 · lote L104",8,85,"FARMACIA","@productos:4","@inventario_movimientos:D5-7"],
["D5-8","@hos_admisiones:D5","hoy-106","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",10,45,"FARMACIA","@productos:5","@inventario_movimientos:D5-8"],
["D5-9","@hos_admisiones:D5","hoy-106","MEDICAMENTO","ENOXAPARINA 40 MG JERINGA · SALUD-DEMO-06 · lote L106",4,145,"FARMACIA","@productos:6","@inventario_movimientos:D5-9"],
["D5-12","@hos_admisiones:D5","hoy-106","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:D5-12"],
["D6-27","@hos_admisiones:D6","hoy-75","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN · SALUD-DEMO-04 · lote L104",8,85,"FARMACIA","@productos:4","@inventario_movimientos:D6-27"],
["D6-28","@hos_admisiones:D6","hoy-74","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",10,45,"FARMACIA","@productos:5","@inventario_movimientos:D6-28"],
["D6-29","@hos_admisiones:D6","hoy-73","MEDICAMENTO","ENOXAPARINA 40 MG JERINGA · SALUD-DEMO-06 · lote L106",4,145,"FARMACIA","@productos:6","@inventario_movimientos:D6-29"],
["D6-32","@hos_admisiones:D6","hoy-75","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:D6-32"],
["D7-15","@hos_admisiones:D7","hoy-46","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN · SALUD-DEMO-04 · lote L104",8,85,"FARMACIA","@productos:4","@inventario_movimientos:D7-15"],
["D7-16","@hos_admisiones:D7","hoy-45","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",10,45,"FARMACIA","@productos:5","@inventario_movimientos:D7-16"],
["D7-17","@hos_admisiones:D7","hoy-44","MEDICAMENTO","ENOXAPARINA 40 MG JERINGA · SALUD-DEMO-06 · lote L106",4,145,"FARMACIA","@productos:6","@inventario_movimientos:D7-17"],
["D7-20","@hos_admisiones:D7","hoy-45","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:D7-20"],
["D8-31","@hos_admisiones:D8","hoy-13","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN · SALUD-DEMO-04 · lote L104",8,85,"FARMACIA","@productos:4","@inventario_movimientos:D8-31"],
["D8-32","@hos_admisiones:D8","hoy-12","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",10,45,"FARMACIA","@productos:5","@inventario_movimientos:D8-32"],
["D8-33","@hos_admisiones:D8","hoy-11","MEDICAMENTO","ENOXAPARINA 40 MG JERINGA · SALUD-DEMO-06 · lote L106",4,145,"FARMACIA","@productos:6","@inventario_movimientos:D8-33"],
["D8-36","@hos_admisiones:D8","hoy-8","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:D8-36"],
["D8-37","@hos_admisiones:D8","hoy-7","MEDICAMENTO","DEVOLUCIÓN: SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",1,-45,"FARMACIA","@productos:5","@inventario_movimientos:D8-37"],
["A1-11","@hos_admisiones:A1","hoy-3","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA · SALUD-DEMO-02 · lote L102",3,42,"FARMACIA","@productos:2","@inventario_movimientos:A1-11"],
["A1-12","@hos_admisiones:A1","hoy-2","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",4,45,"FARMACIA","@productos:5","@inventario_movimientos:A1-12"],
["A1-13","@hos_admisiones:A1","hoy-1","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN · SALUD-DEMO-04 · lote L104",3,85,"FARMACIA","@productos:4","@inventario_movimientos:A1-13"],
["A1-15","@hos_admisiones:A1","hoy-2","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:A1-15"],
["A1-16","@hos_admisiones:A1","hoy","MEDICAMENTO","DEVOLUCIÓN: SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",1,-45,"FARMACIA","@productos:5","@inventario_movimientos:A1-16"],
["A2-9","@hos_admisiones:A2","hoy-2","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA · SALUD-DEMO-02 · lote L102",3,42,"FARMACIA","@productos:2","@inventario_movimientos:A2-9"],
["A2-10","@hos_admisiones:A2","hoy-1","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",4,45,"FARMACIA","@productos:5","@inventario_movimientos:A2-10"],
["A2-11","@hos_admisiones:A2","hoy-2","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN · SALUD-DEMO-04 · lote L104",3,85,"FARMACIA","@productos:4","@inventario_movimientos:A2-11"],
["A2-13","@hos_admisiones:A2","hoy-2","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:A2-13"],
["A2-14","@hos_admisiones:A2","hoy","MEDICAMENTO","DEVOLUCIÓN: SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",1,-45,"FARMACIA","@productos:5","@inventario_movimientos:A2-14"],
["A3-7","@hos_admisiones:A3","hoy-1","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA · SALUD-DEMO-02 · lote L102",3,42,"FARMACIA","@productos:2","@inventario_movimientos:A3-7"],
["A3-8","@hos_admisiones:A3","hoy-1","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",4,45,"FARMACIA","@productos:5","@inventario_movimientos:A3-8"],
["A3-9","@hos_admisiones:A3","hoy-1","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN · SALUD-DEMO-04 · lote L104",3,85,"FARMACIA","@productos:4","@inventario_movimientos:A3-9"],
["A3-11","@hos_admisiones:A3","hoy-1","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:A3-11"],
["A4-9","@hos_admisiones:A4","hoy-2","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA · SALUD-DEMO-02 · lote L102",3,42,"FARMACIA","@productos:2","@inventario_movimientos:A4-9"],
["A4-10","@hos_admisiones:A4","hoy-1","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",4,45,"FARMACIA","@productos:5","@inventario_movimientos:A4-10"],
["A4-11","@hos_admisiones:A4","hoy-2","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN · SALUD-DEMO-04 · lote L104",3,85,"FARMACIA","@productos:4","@inventario_movimientos:A4-11"],
["A4-13","@hos_admisiones:A4","hoy-2","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:A4-13"],
["A5-17","@hos_admisiones:A5","hoy-4","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA · SALUD-DEMO-02 · lote L102",3,42,"FARMACIA","@productos:2","@inventario_movimientos:A5-17"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_cargos', 'admision_id,fecha,tipo,descripcion,cantidad,precio,origen,producto_id,movimiento_id', $j$[
["A5-18","@hos_admisiones:A5","hoy-3","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",4,45,"FARMACIA","@productos:5","@inventario_movimientos:A5-18"],
["A5-19","@hos_admisiones:A5","hoy-2","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN · SALUD-DEMO-04 · lote L104",3,85,"FARMACIA","@productos:4","@inventario_movimientos:A5-19"],
["A5-21","@hos_admisiones:A5","hoy-4","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:A5-21"],
["A5-22","@hos_admisiones:A5","hoy","MEDICAMENTO","DEVOLUCIÓN: SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",1,-45,"FARMACIA","@productos:5","@inventario_movimientos:A5-22"],
["A6-6","@hos_admisiones:A6","hoy","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA · SALUD-DEMO-02 · lote L102",2,42,"FARMACIA","@productos:2","@inventario_movimientos:A6-6"],
["A6-7","@hos_admisiones:A6","hoy","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",2,45,"FARMACIA","@productos:5","@inventario_movimientos:A6-7"],
["A6-8","@hos_admisiones:A6","hoy","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN · SALUD-DEMO-04 · lote L104",2,85,"FARMACIA","@productos:4","@inventario_movimientos:A6-8"],
["A6-10","@hos_admisiones:A6","hoy","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:A6-10"],
["A7-6","@hos_admisiones:A7","hoy","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA · SALUD-DEMO-02 · lote L102",2,42,"FARMACIA","@productos:2","@inventario_movimientos:A7-6"],
["A7-7","@hos_admisiones:A7","hoy","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",2,45,"FARMACIA","@productos:5","@inventario_movimientos:A7-7"],
["A7-8","@hos_admisiones:A7","hoy","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN · SALUD-DEMO-04 · lote L104",2,85,"FARMACIA","@productos:4","@inventario_movimientos:A7-8"],
["A7-10","@hos_admisiones:A7","hoy","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:A7-10"],
["A8-4","@hos_admisiones:A8","hoy","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA · SALUD-DEMO-02 · lote L102",2,42,"FARMACIA","@productos:2","@inventario_movimientos:A8-4"],
["A8-5","@hos_admisiones:A8","hoy","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML · SALUD-DEMO-05 · lote L105",2,45,"FARMACIA","@productos:5","@inventario_movimientos:A8-5"],
["A8-6","@hos_admisiones:A8","hoy","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN · SALUD-DEMO-04 · lote L104",2,85,"FARMACIA","@productos:4","@inventario_movimientos:A8-6"],
["A8-8","@hos_admisiones:A8","hoy","INSUMO","EQUIPO DE VENOCLISIS · SALUD-DEMO-08 · lote L108",1,28,"FARMACIA","@productos:8","@inventario_movimientos:A8-8"]
]$j$);
commit;
select orden, resultado, detalle from (
  select 1 as orden, 'Hospital: parte 2 de 5' as resultado, case when count(*) = 0 then 'Sin problemas' else count(*) || ' filas no entraron: copia esta tabla y envíala' end as detalle from public.salud_demo_avisos where script = '637 parte 2'
  union all (select 2, 'PROBLEMA · ' || tabla || ' ' || clave, detalle from public.salud_demo_avisos where script = '637 parte 2' order by id limit 40)
  union all (select 3, tabla, count(*) || ' registros' from public.salud_demo where tabla <> 'parte' group by tabla)) x order by orden, resultado;
