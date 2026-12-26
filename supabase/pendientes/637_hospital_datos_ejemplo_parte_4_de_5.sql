-- 637 · Hospital: datos de EJEMPLO para la empresa 1-01 (organización 1, localidad 1). PARTE 4 DE 5.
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

select pg_temp.sd_parte('637', 4, 5);
select pg_temp.sd_cargar('HOSPITAL', 'hos_kardex', 'admision_id,orden_id,medicamento,dosis,via,programada,administrada,estado,responsable', $j$[
["D8-33","@hos_admisiones:D8","@hos_ordenes:D8-33","ENOXAPARINA 40 MG JERINGA","40 MG CADA 24 H","INTRAVENOSA","hoy-11 09:00","hoy-11 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["D8-34","@hos_admisiones:D8","@hos_ordenes:D8-34","MIDAZOLAM 15 MG/3 ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-10 09:00","hoy-10 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["D8-35","@hos_admisiones:D8","@hos_ordenes:D8-35","MIDAZOLAM 15 MG/3 ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-9 09:00","hoy-9 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["D8-36","@hos_admisiones:D8","@hos_ordenes:D8-36","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-8 09:00","hoy-8 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["A1-11","@hos_admisiones:A1","@hos_ordenes:A1-11","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","hoy-3 10:45","hoy-3 10:53","ADMINISTRADA","ENF. LETICIA CUMES"],
["A1-12","@hos_admisiones:A1","@hos_ordenes:A1-12","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-2 09:00","hoy-2 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["A1-13","@hos_admisiones:A1","@hos_ordenes:A1-13","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","hoy-1 09:00","hoy-1 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["A1-14","@hos_admisiones:A1","@hos_ordenes:A1-14","DIAZEPAM 10 MG/2 ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-3 10:45","hoy-3 10:53","ADMINISTRADA","ENF. LETICIA CUMES"],
["A1-15","@hos_admisiones:A1","@hos_ordenes:A1-15","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-2 09:00","hoy-2 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["A2-9","@hos_admisiones:A2","@hos_ordenes:A2-9","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","hoy-2 10:45","hoy-2 10:53","ADMINISTRADA","ENF. OSCAR TZOC"],
["A2-10","@hos_admisiones:A2","@hos_ordenes:A2-10","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-1 09:00","hoy-1 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["A2-11","@hos_admisiones:A2","@hos_ordenes:A2-11","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","hoy-2 10:45","hoy-2 10:53","ADMINISTRADA","ENF. LETICIA CUMES"],
["A2-12","@hos_admisiones:A2","@hos_ordenes:A2-12","MEPERIDINA 100 MG/2 ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-1 09:00","hoy-1 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["A2-13","@hos_admisiones:A2","@hos_ordenes:A2-13","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-2 10:45","hoy-2 10:53","ADMINISTRADA","ENF. LETICIA CUMES"],
["A3-7","@hos_admisiones:A3","@hos_ordenes:A3-7","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","hoy-1 13:10","hoy-1 13:18","ADMINISTRADA","ENF. OSCAR TZOC"],
["A3-8","@hos_admisiones:A3","@hos_ordenes:A3-8","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-1 13:10","hoy-1 13:18","ADMINISTRADA","ENF. OSCAR TZOC"],
["A3-9","@hos_admisiones:A3","@hos_ordenes:A3-9","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","hoy-1 13:10","hoy-1 13:18","ADMINISTRADA","ENF. OSCAR TZOC"],
["A3-10","@hos_admisiones:A3","@hos_ordenes:A3-10","CLONAZEPAM 1 MG/ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-1 13:10","hoy-1 13:18","ADMINISTRADA","ENF. LETICIA CUMES"],
["A3-11","@hos_admisiones:A3","@hos_ordenes:A3-11","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-1 13:10","hoy-1 13:18","ADMINISTRADA","ENF. LETICIA CUMES"],
["A4-9","@hos_admisiones:A4","@hos_ordenes:A4-9","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","hoy-2 21:20","hoy-2 21:28","ADMINISTRADA","ENF. OSCAR TZOC"],
["A4-10","@hos_admisiones:A4","@hos_ordenes:A4-10","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-1 09:00","hoy-1 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["A4-11","@hos_admisiones:A4","@hos_ordenes:A4-11","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","hoy-2 21:20","hoy-2 21:28","ADMINISTRADA","ENF. LETICIA CUMES"],
["A4-12","@hos_admisiones:A4","@hos_ordenes:A4-12","FENOBARBITAL 200 MG AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-1 09:00","hoy-1 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["A4-13","@hos_admisiones:A4","@hos_ordenes:A4-13","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-2 21:20","hoy-2 21:28","ADMINISTRADA","ENF. LETICIA CUMES"],
["A5-17","@hos_admisiones:A5","@hos_ordenes:A5-17","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","hoy-4 08:40","hoy-4 08:48","ADMINISTRADA","ENF. LETICIA CUMES"],
["A5-18","@hos_admisiones:A5","@hos_ordenes:A5-18","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-3 09:00","hoy-3 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["A5-19","@hos_admisiones:A5","@hos_ordenes:A5-19","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","hoy-2 09:00","hoy-2 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["A5-20","@hos_admisiones:A5","@hos_ordenes:A5-20","MORFINA 10 MG/ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-1 09:00","hoy-1 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["A5-21","@hos_admisiones:A5","@hos_ordenes:A5-21","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-4 08:40","hoy-4 08:48","ADMINISTRADA","ENF. LETICIA CUMES"],
["A6-6","@hos_admisiones:A6","@hos_ordenes:A6-6","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","ahora-110m","ahora-105m","ADMINISTRADA","ENF. OSCAR TZOC"],
["A6-7","@hos_admisiones:A6","@hos_ordenes:A6-7","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","ahora-110m","ahora-105m","ADMINISTRADA","ENF. OSCAR TZOC"],
["A6-8","@hos_admisiones:A6","@hos_ordenes:A6-8","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","ahora-110m","ahora-105m","ADMINISTRADA","ENF. OSCAR TZOC"],
["A6-9","@hos_admisiones:A6","@hos_ordenes:A6-9","CLONAZEPAM 1 MG/ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","ahora-110m","ahora-105m","ADMINISTRADA","ENF. OSCAR TZOC"],
["A6-10","@hos_admisiones:A6","@hos_ordenes:A6-10","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","ahora-110m","ahora-105m","ADMINISTRADA","ENF. LETICIA CUMES"],
["A7-6","@hos_admisiones:A7","@hos_ordenes:A7-6","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","ahora-110m","ahora-105m","ADMINISTRADA","ENF. OSCAR TZOC"],
["A7-7","@hos_admisiones:A7","@hos_ordenes:A7-7","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","ahora-110m","ahora-105m","ADMINISTRADA","ENF. OSCAR TZOC"],
["A7-8","@hos_admisiones:A7","@hos_ordenes:A7-8","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","ahora-110m","ahora-105m","ADMINISTRADA","ENF. OSCAR TZOC"],
["A7-9","@hos_admisiones:A7","@hos_ordenes:A7-9","MEPERIDINA 100 MG/2 ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","ahora-110m","ahora-105m","ADMINISTRADA","ENF. OSCAR TZOC"],
["A7-10","@hos_admisiones:A7","@hos_ordenes:A7-10","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","ahora-110m","ahora-105m","ADMINISTRADA","ENF. LETICIA CUMES"],
["A8-4","@hos_admisiones:A8","@hos_ordenes:A8-4","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","ahora-110m","ahora-105m","ADMINISTRADA","ENF. OSCAR TZOC"],
["A8-5","@hos_admisiones:A8","@hos_ordenes:A8-5","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","ahora-110m","ahora-105m","ADMINISTRADA","ENF. OSCAR TZOC"],
["A8-6","@hos_admisiones:A8","@hos_ordenes:A8-6","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","ahora-110m","ahora-105m","ADMINISTRADA","ENF. OSCAR TZOC"],
["A8-7","@hos_admisiones:A8","@hos_ordenes:A8-7","DIAZEPAM 10 MG/2 ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","ahora-110m","ahora-105m","ADMINISTRADA","ENF. OSCAR TZOC"],
["A8-8","@hos_admisiones:A8","@hos_ordenes:A8-8","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","ahora-110m","ahora-105m","ADMINISTRADA","ENF. OSCAR TZOC"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_kardex', 'admision_id,medicamento,dosis,via,programada,estado,responsable,observacion', $j$[
["A1-K0","@hos_admisiones:A1","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","ahora-20m","OMITIDA","ENF. OSCAR TZOC","PACIENTE EN ESTUDIO DE IMAGEN"],
["A1-K1","@hos_admisiones:A1","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","ahora+90m","PROGRAMADA",null,null],
["A1-K2","@hos_admisiones:A1","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","ahora+330m","PROGRAMADA",null,null],
["A2-K1","@hos_admisiones:A2","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","ahora+100m","PROGRAMADA",null,null],
["A2-K2","@hos_admisiones:A2","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","ahora+340m","PROGRAMADA",null,null],
["A3-K1","@hos_admisiones:A3","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","ahora+110m","PROGRAMADA",null,null],
["A3-K2","@hos_admisiones:A3","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","ahora+350m","PROGRAMADA",null,null],
["A4-K1","@hos_admisiones:A4","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","ahora+120m","PROGRAMADA",null,null],
["A4-K2","@hos_admisiones:A4","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","ahora+360m","PROGRAMADA",null,null],
["A5-K0","@hos_admisiones:A5","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","ahora-20m","OMITIDA","ENF. OSCAR TZOC","PACIENTE EN ESTUDIO DE IMAGEN"],
["A5-K1","@hos_admisiones:A5","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","ahora+130m","PROGRAMADA",null,null],
["A5-K2","@hos_admisiones:A5","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","ahora+370m","PROGRAMADA",null,null],
["A6-K1","@hos_admisiones:A6","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","ahora+140m","PROGRAMADA",null,null],
["A6-K2","@hos_admisiones:A6","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","ahora+380m","PROGRAMADA",null,null],
["A7-K1","@hos_admisiones:A7","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","ahora+150m","PROGRAMADA",null,null],
["A7-K2","@hos_admisiones:A7","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","ahora+390m","PROGRAMADA",null,null],
["A8-K1","@hos_admisiones:A8","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","ahora+160m","PROGRAMADA",null,null],
["A8-K2","@hos_admisiones:A8","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","ahora+400m","PROGRAMADA",null,null]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'far_devoluciones', 'admision_id,cargo_id,cantidad,motivo,movimiento_id,cargo_devolucion_id,usuario,fecha', $j$[
["S5","@hos_admisiones:S5","@hos_cargos:S5-24",1,"SUSPENDIDO POR INDICACIÓN MÉDICA","@inventario_movimientos:S5-27","@hos_cargos:S5-27","SISTEMA","hoy-17 08:30"],
["S7","@hos_admisiones:S7","@hos_cargos:S7-21",1,"SUSPENDIDO POR INDICACIÓN MÉDICA","@inventario_movimientos:S7-24","@hos_cargos:S7-24","SISTEMA","hoy-8 08:30"],
["O5","@hos_admisiones:O5","@hos_cargos:O5-10",1,"SUSPENDIDO POR INDICACIÓN MÉDICA","@inventario_movimientos:O5-13","@hos_cargos:O5-13","SISTEMA","hoy-14 08:30"],
["O7","@hos_admisiones:O7","@hos_cargos:O7-10",1,"SUSPENDIDO POR INDICACIÓN MÉDICA","@inventario_movimientos:O7-13","@hos_cargos:O7-13","SISTEMA","hoy-6 08:30"],
["D8","@hos_admisiones:D8","@hos_cargos:D8-32",1,"SUSPENDIDO POR INDICACIÓN MÉDICA","@inventario_movimientos:D8-37","@hos_cargos:D8-37","SISTEMA","hoy-7 08:30"],
["A1","@hos_admisiones:A1","@hos_cargos:A1-12",1,"SUSPENDIDO POR INDICACIÓN MÉDICA","@inventario_movimientos:A1-16","@hos_cargos:A1-16","SISTEMA","ahora-60m"],
["A2","@hos_admisiones:A2","@hos_cargos:A2-10",1,"SUSPENDIDO POR INDICACIÓN MÉDICA","@inventario_movimientos:A2-14","@hos_cargos:A2-14","SISTEMA","ahora-60m"],
["A5","@hos_admisiones:A5","@hos_cargos:A5-18",1,"SUSPENDIDO POR INDICACIÓN MÉDICA","@inventario_movimientos:A5-22","@hos_cargos:A5-22","SISTEMA","ahora-60m"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_notas', 'admision_id,tipo,fecha,turno,presion,frecuencia_cardiaca,frecuencia_respiratoria,temperatura,saturacion,glucosa,texto,autor', $j$[
["A1-1","@hos_admisiones:A1","EVOLUCIÓN","ahora-95m","MAÑANA","138/86",88,18,36.9,96,212,"Glucemia en descenso con insulina. Se ajusta esquema y se mantiene hidratación.","DRA. ELENA MORALES PAZ"],
["A2-1","@hos_admisiones:A2","EVOLUCIÓN","ahora-95m","MAÑANA","124/78",92,20,37.6,97,98,"Dolor en disminución, tolera líquidos. Continúa tratamiento.","DR. RICARDO FUENTES SOLÍS"],
["A3-1","@hos_admisiones:A3","EVOLUCIÓN","ahora-95m","MAÑANA","118/70",102,24,38.6,91,104,"Persiste fiebre. Se completa segundo día de antibiótico y se vigila oxigenación.","DRA. ELENA MORALES PAZ"],
["A4-1","@hos_admisiones:A4","EVOLUCIÓN","ahora-95m","MAÑANA","100/64",112,28,37.1,93,92,"Menor trabajo respiratorio después de nebulizaciones. Continúa oxígeno.","DRA. LUCÍA HERRERA CIFUENTES"],
["A5-1","@hos_admisiones:A5","EVOLUCIÓN","ahora-95m","MAÑANA","132/84",98,22,37,90,118,"Hemodinámicamente estable con anticoagulación. Continúa en cuidados intensivos.","DRA. MÓNICA ESTRADA VELA"],
["A6-1","@hos_admisiones:A6","EVOLUCIÓN","ahora-95m","MAÑANA","126/80",76,16,36.6,98,101,"Glasgow 15, sin déficit neurológico. Observación de 24 horas.","DR. JULIO CÁRCAMO REYES"],
["A7-1","@hos_admisiones:A7","EVOLUCIÓN","ahora-95m","MAÑANA","122/76",84,18,37.2,98,95,"Dolor en fosa ilíaca derecha. Pendiente ultrasonido y valoración de cirugía.","DR. JULIO CÁRCAMO REYES"],
["A8-1","@hos_admisiones:A8","EVOLUCIÓN","ahora-95m","MAÑANA","128/82",72,16,36.5,99,93,"Paciente en ayuno, estable. Preparado para procedimiento ambulatorio.","DR. RICARDO FUENTES SOLÍS"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_notas', 'admision_id,tipo,fecha,turno,presion,frecuencia_cardiaca,frecuencia_respiratoria,temperatura,saturacion,ingesta_ml,excreta_ml,dieta_id,texto,autor', $j$[
["A1-2","@hos_admisiones:A1","ENFERMERÍA","ahora-30m","TARDE","138/86",86,18,36.6,97,900,700,"@hos_dietas:1","Signos vitales controlados, vía permeable, medicamentos administrados según kardex. Paciente tranquilo y acompañado.","ENF. OSCAR TZOC"],
["A2-2","@hos_admisiones:A2","ENFERMERÍA","ahora-30m","TARDE","124/78",90,20,37.3,98,980,760,"@hos_dietas:2","Signos vitales controlados, vía permeable, medicamentos administrados según kardex. Paciente tranquilo y acompañado.","ENF. OSCAR TZOC"],
["A3-2","@hos_admisiones:A3","ENFERMERÍA","ahora-30m","TARDE","118/70",100,24,38.3,92,1060,820,"@hos_dietas:3","Signos vitales controlados, vía permeable, medicamentos administrados según kardex. Paciente tranquilo y acompañado.","ENF. OSCAR TZOC"],
["A4-2","@hos_admisiones:A4","ENFERMERÍA","ahora-30m","TARDE","100/64",110,28,36.8,94,1140,880,"@hos_dietas:4","Signos vitales controlados, vía permeable, medicamentos administrados según kardex. Paciente tranquilo y acompañado.","ENF. OSCAR TZOC"],
["A5-2","@hos_admisiones:A5","ENFERMERÍA","ahora-30m","TARDE","132/84",96,22,36.7,91,1220,940,"@hos_dietas:5","Signos vitales controlados, vía permeable, medicamentos administrados según kardex. Paciente tranquilo y acompañado.","ENF. OSCAR TZOC"],
["A6-2","@hos_admisiones:A6","ENFERMERÍA","ahora-30m","TARDE","126/80",74,16,36.3,99,1300,1000,"@hos_dietas:6","Signos vitales controlados, vía permeable, medicamentos administrados según kardex. Paciente tranquilo y acompañado.","ENF. OSCAR TZOC"],
["A7-2","@hos_admisiones:A7","ENFERMERÍA","ahora-30m","TARDE","122/76",82,18,36.9,99,1380,1060,"@hos_dietas:7","Signos vitales controlados, vía permeable, medicamentos administrados según kardex. Paciente tranquilo y acompañado.","ENF. OSCAR TZOC"],
["A8-2","@hos_admisiones:A8","ENFERMERÍA","ahora-30m","TARDE","128/82",70,16,36.2,100,1460,1120,"@hos_dietas:8","Signos vitales controlados, vía permeable, medicamentos administrados según kardex. Paciente tranquilo y acompañado.","ENF. OSCAR TZOC"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_notas', 'admision_id,tipo,fecha,dieta_id,texto,autor', $j$[
["A1-3","@hos_admisiones:A1","INTERCONSULTA","ahora-60m",null,"Se valora al paciente a solicitud del médico tratante. Se sugiere continuar manejo y control en 24 horas.","DRA. ELENA MORALES PAZ"],
["A2-3","@hos_admisiones:A2","NUTRICIÓN","ahora-60m","@hos_dietas:2","Valoración nutricional: se indica dieta según diagnóstico y tolerancia, con control de ingesta.","LICDA. MARTA QUEZADA"],
["A3-3","@hos_admisiones:A3","INTERCONSULTA","ahora-60m",null,"Se valora al paciente a solicitud del médico tratante. Se sugiere continuar manejo y control en 24 horas.","DRA. ELENA MORALES PAZ"],
["A4-3","@hos_admisiones:A4","NUTRICIÓN","ahora-60m","@hos_dietas:4","Valoración nutricional: se indica dieta según diagnóstico y tolerancia, con control de ingesta.","LICDA. MARTA QUEZADA"],
["A5-3","@hos_admisiones:A5","INTERCONSULTA","ahora-60m",null,"Se valora al paciente a solicitud del médico tratante. Se sugiere continuar manejo y control en 24 horas.","DRA. ELENA MORALES PAZ"],
["A6-3","@hos_admisiones:A6","NUTRICIÓN","ahora-60m","@hos_dietas:6","Valoración nutricional: se indica dieta según diagnóstico y tolerancia, con control de ingesta.","LICDA. MARTA QUEZADA"],
["A7-3","@hos_admisiones:A7","INTERCONSULTA","ahora-60m",null,"Se valora al paciente a solicitud del médico tratante. Se sugiere continuar manejo y control en 24 horas.","DRA. ELENA MORALES PAZ"],
["A8-3","@hos_admisiones:A8","NUTRICIÓN","ahora-60m","@hos_dietas:8","Valoración nutricional: se indica dieta según diagnóstico y tolerancia, con control de ingesta.","LICDA. MARTA QUEZADA"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_cierres_caja', 'fecha,usuario,efectivo,tarjeta,transferencia,cheque,deposito,total,efectivo_contado,diferencia,observaciones', $j$[
["C22","hoy-22","SISTEMA",0,3100,0,0,0,3100,0,0,"SIN DIFERENCIAS"],
["C20","hoy-20","SISTEMA",1800,0,0,0,0,1800,1800,0,"SIN DIFERENCIAS"],
["C17","hoy-17","SISTEMA",0,2775.8,4664.2,0,0,7440,0,0,"SIN DIFERENCIAS"],
["C16","hoy-16","SISTEMA",3400,0,3500,0,0,6900,3400,0,"SIN DIFERENCIAS"],
["C14","hoy-14","SISTEMA",5210,0,0,0,0,5210,5220,10,"DIFERENCIA DE CAMBIO EN CAJA"],
["C13","hoy-13","SISTEMA",-200,0,0,5338,16800,21938,-200,0,"SIN DIFERENCIAS"],
["C12","hoy-12","SISTEMA",1400,0,0,0,1800,3200,1400,0,"SIN DIFERENCIAS"],
["C9","hoy-9","SISTEMA",6600,0,0,0,2055.85,8655.85,6600,0,"SIN DIFERENCIAS"],
["C8","hoy-8","SISTEMA",0,3224.65,0,0,0,3224.65,0,0,"SIN DIFERENCIAS"],
["C7","hoy-7","SISTEMA",0,29305.8,0,0,0,29305.8,0,0,"SIN DIFERENCIAS"],
["C6","hoy-6","SISTEMA",821,0,0,0,0,821,816,-5,"DIFERENCIA DE CAMBIO EN CAJA"],
["C4","hoy-4","SISTEMA",5000,0,0,0,0,5000,5000,0,"SIN DIFERENCIAS"],
["C3","hoy-3","SISTEMA",3000,7000,0,0,0,10000,3010,10,"DIFERENCIA DE CAMBIO EN CAJA"],
["C2","hoy-2","SISTEMA",0,0,2500,1500,0,4000,0,0,"SIN DIFERENCIAS"],
["C1","hoy-1","SISTEMA",2000,1500,10589,0,4000,18089,2000,0,"SIN DIFERENCIAS"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_pagos', 'admision_id,fecha,tipo,forma,monto,referencia,usuario,cierre_id', $j$[
["1","@hos_admisiones:S1","hoy-132","ANTICIPO","TARJETA",1800,"REF-3001","SISTEMA",null],
["2","@hos_admisiones:S1","hoy-129","PAGO FINAL","TRANSFERENCIA",395.6,"REF-3002","SISTEMA",null],
["3","@hos_admisiones:S2","hoy-97","ANTICIPO","EFECTIVO",2300,null,"SISTEMA",null],
["4","@hos_admisiones:S2","hoy-94","PAGO FINAL","CHEQUE",3333.2,"REF-3004","SISTEMA",null],
["5","@hos_admisiones:S3","hoy-66","ANTICIPO","EFECTIVO",1200,null,"SISTEMA",null],
["6","@hos_admisiones:S3","hoy-64","PAGO FINAL","DEPÓSITO",1817.4,"REF-3006","SISTEMA",null],
["7","@hos_admisiones:S4","hoy-40","ANTICIPO","TARJETA",1300,"REF-3007","SISTEMA",null],
["8","@hos_admisiones:S4","hoy-36","PAGO FINAL","EFECTIVO",1930.6,null,"SISTEMA",null],
["9","@hos_admisiones:S5","hoy-22","ANTICIPO","TARJETA",3100,"REF-3009","SISTEMA","@hos_cierres_caja:C22"],
["10","@hos_admisiones:S5","hoy-17","PAGO FINAL","TRANSFERENCIA",4664.2,"REF-3010","SISTEMA","@hos_cierres_caja:C17"],
["11","@hos_admisiones:S6","hoy-16","ANTICIPO","EFECTIVO",3400,null,"SISTEMA","@hos_cierres_caja:C16"],
["12","@hos_admisiones:S6","hoy-13","PAGO FINAL","CHEQUE",5338,"REF-3012","SISTEMA","@hos_cierres_caja:C13"],
["13","@hos_admisiones:S6","hoy-13","DEVOLUCIÓN","EFECTIVO",200,null,"SISTEMA","@hos_cierres_caja:C13"],
["14","@hos_admisiones:S7","hoy-12","ANTICIPO","DEPÓSITO",1800,"REF-3014","SISTEMA","@hos_cierres_caja:C12"],
["15","@hos_admisiones:S7","hoy-8","PAGO FINAL","TARJETA",2724.65,"REF-3015","SISTEMA","@hos_cierres_caja:C8"],
["16","@hos_admisiones:S8","hoy-9","ANTICIPO","EFECTIVO",6600,null,"SISTEMA","@hos_cierres_caja:C9"],
["17","@hos_admisiones:S8","hoy-7","PAGO FINAL","TARJETA",4067.8,"REF-3017","SISTEMA","@hos_cierres_caja:C7"],
["18","@hos_admisiones:O1","hoy-160","ANTICIPO","TRANSFERENCIA",900,"REF-3018","SISTEMA",null],
["19","@hos_admisiones:O1","hoy-158","PAGO FINAL","EFECTIVO",40.4,null,"SISTEMA",null],
["20","@hos_admisiones:O2","hoy-110","ANTICIPO","CHEQUE",900,"REF-3020","SISTEMA",null],
["21","@hos_admisiones:O2","hoy-108","PAGO FINAL","EFECTIVO",450.6,null,"SISTEMA",null],
["22","@hos_admisiones:O3","hoy-50","ANTICIPO","DEPÓSITO",3500,"REF-3022","SISTEMA",null],
["23","@hos_admisiones:O3","hoy-48","PAGO FINAL","TARJETA",5255,"REF-3023","SISTEMA",null],
["24","@hos_admisiones:O4","hoy-20","ANTICIPO","EFECTIVO",1800,null,"SISTEMA","@hos_cierres_caja:C20"],
["25","@hos_admisiones:O4","hoy-17","PAGO FINAL","TARJETA",2775.8,"REF-3025","SISTEMA","@hos_cierres_caja:C17"],
["26","@hos_admisiones:O5","hoy-16","ANTICIPO","TRANSFERENCIA",3500,"REF-3026","SISTEMA","@hos_cierres_caja:C16"],
["27","@hos_admisiones:O5","hoy-14","PAGO FINAL","EFECTIVO",5410,null,"SISTEMA","@hos_cierres_caja:C14"],
["28","@hos_admisiones:O5","hoy-14","DEVOLUCIÓN","EFECTIVO",200,null,"SISTEMA","@hos_cierres_caja:C14"],
["29","@hos_admisiones:O6","hoy-12","ANTICIPO","EFECTIVO",1400,null,"SISTEMA","@hos_cierres_caja:C12"],
["30","@hos_admisiones:O6","hoy-9","PAGO FINAL","DEPÓSITO",2055.85,"REF-3030","SISTEMA","@hos_cierres_caja:C9"],
["31","@hos_admisiones:O7","hoy-8","ANTICIPO","TARJETA",500,"REF-3031","SISTEMA","@hos_cierres_caja:C8"],
["32","@hos_admisiones:O7","hoy-6","PAGO FINAL","EFECTIVO",821,null,"SISTEMA","@hos_cierres_caja:C6"],
["33","@hos_admisiones:O8","hoy-3","ANTICIPO","TARJETA",7000,"REF-3033","SISTEMA","@hos_cierres_caja:C3"],
["34","@hos_admisiones:O8","hoy-1","PAGO FINAL","TRANSFERENCIA",10589,"REF-3034","SISTEMA","@hos_cierres_caja:C1"],
["35","@hos_admisiones:D2","hoy-199","ANTICIPO","EFECTIVO",1400,null,"SISTEMA",null],
["36","@hos_admisiones:D2","hoy-198","PAGO FINAL","CHEQUE",2162,"REF-3036","SISTEMA",null],
["37","@hos_admisiones:D3","hoy-170","ANTICIPO","EFECTIVO",3411.9,null,"SISTEMA",null],
["38","@hos_admisiones:D3","hoy-165","PAGO FINAL","DEPÓSITO",0,"REF-3038","SISTEMA",null],
["39","@hos_admisiones:D4","hoy-139","ANTICIPO","TARJETA",17700,"REF-3039","SISTEMA",null],
["40","@hos_admisiones:D4","hoy-133","PAGO FINAL","EFECTIVO",4409.5,null,"SISTEMA",null],
["41","@hos_admisiones:D5","hoy-106","ANTICIPO","TARJETA",764.6,"REF-3041","SISTEMA",null],
["42","@hos_admisiones:D6","hoy-75","ANTICIPO","TRANSFERENCIA",2300,"REF-3042","SISTEMA",null],
["43","@hos_admisiones:D6","hoy-70","PAGO FINAL","EFECTIVO",3477.45,null,"SISTEMA",null],
["44","@hos_admisiones:D7","hoy-46","ANTICIPO","CHEQUE",3500,"REF-3044","SISTEMA",null],
["45","@hos_admisiones:D7","hoy-42","PAGO FINAL","EFECTIVO",5353,null,"SISTEMA",null],
["46","@hos_admisiones:D8","hoy-13","ANTICIPO","DEPÓSITO",16800,"REF-3046","SISTEMA","@hos_cierres_caja:C13"],
["47","@hos_admisiones:D8","hoy-7","PAGO FINAL","TARJETA",25238,"REF-3047","SISTEMA","@hos_cierres_caja:C7"],
["48","@hos_admisiones:A1","hoy-3","ANTICIPO","EFECTIVO",3000,null,"SISTEMA","@hos_cierres_caja:C3"],
["49","@hos_admisiones:A1","hoy-1","ABONO","TARJETA",1500,"REF-3049","SISTEMA","@hos_cierres_caja:C1"],
["50","@hos_admisiones:A2","hoy-2","ANTICIPO","TRANSFERENCIA",2500,"REF-3050","SISTEMA","@hos_cierres_caja:C2"],
["51","@hos_admisiones:A3","hoy-1","ANTICIPO","EFECTIVO",2000,null,"SISTEMA","@hos_cierres_caja:C1"],
["52","@hos_admisiones:A4","hoy-2","ANTICIPO","CHEQUE",1500,"REF-3052","SISTEMA","@hos_cierres_caja:C2"],
["53","@hos_admisiones:A5","hoy-4","ANTICIPO","EFECTIVO",5000,null,"SISTEMA","@hos_cierres_caja:C4"],
["54","@hos_admisiones:A5","hoy-1","ABONO","DEPÓSITO",4000,"REF-3054","SISTEMA","@hos_cierres_caja:C1"],
["55","@hos_admisiones:A6","hoy","ANTICIPO","TARJETA",1000,"REF-3055","SISTEMA",null],
["56","@hos_admisiones:A8","hoy","ANTICIPO","EFECTIVO",1200,null,"SISTEMA",null]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_admisiones', 'parte_paciente,parte_aseguradora,ultimo_dia_cama', $j$[
["S1",4391.2,15564.8,"hoy-130"],
["S2",5633.2,18532.8,"hoy-95"],
["S3",3017.4,12848.6,"hoy-65"],
["S4",3230.6,24575.4,"hoy-37"],
["S5",7764.2,25056.8,"hoy-18"],
["S6",8538,22614,"hoy-14"],
["S7",4524.65,22806.35,"hoy-9"],
["S8",16412,0,"hoy-8"],
["O1",2351,6404,"hoy-159"],
["O2",2251,7004,"hoy-109"],
["O3",8755,0,"hoy-49"],
["O4",4575.8,14303.2,"hoy-18"],
["O5",8710,0,"hoy-15"],
["O6",3455.85,15333.15,"hoy-10"],
["O7",1321,7389,"hoy-7"],
["O8",17589,0,"hoy-2"],
["D1",7056.6,22226.4,"hoy-225"],
["D2",3562,7686,"hoy-199"],
["D3",11373,0,"hoy-166"],
["D4",44219,0,"hoy-134"],
["D5",3823,0,"hoy-106"],
["D6",5777.45,29905.55,"hoy-71"],
["D7",8853,0,"hoy-43"],
["D8",42038,0,"hoy-8"]
]$j$, true);
select pg_temp.sd_cargar('HOSPITAL', 'hos_reclamos', 'aseguradora_id,admision_id,fecha,monto,monto_aprobado,monto_pagado,fecha_pago,estado,observaciones', $j$[
["S1","@hos_aseguradoras:1","@hos_admisiones:S1","hoy-129",15564.8,14008.32,0,null,"EN REVISIÓN","Generado al egreso del paciente"],
["S2","@hos_aseguradoras:2","@hos_admisiones:S2","hoy-94",18532.8,18532.8,18532.8,"hoy-66","PAGADO","Generado al egreso del paciente"],
["S3","@hos_aseguradoras:3","@hos_admisiones:S3","hoy-64",12848.6,12206.17,12206.17,"hoy-36","PAGADO","Generado al egreso del paciente"],
["S4","@hos_aseguradoras:4","@hos_admisiones:S4","hoy-36",24575.4,23838.14,0,null,"APROBADO","Generado al egreso del paciente"],
["S5","@hos_aseguradoras:5","@hos_admisiones:S5","hoy-17",25056.8,null,0,null,"PRESENTADO","Generado al egreso del paciente"],
["S6","@hos_aseguradoras:6","@hos_admisiones:S6","hoy-13",22614,null,0,null,"EN REVISIÓN","Generado al egreso del paciente"],
["S7","@hos_aseguradoras:7","@hos_admisiones:S7","hoy-8",22806.35,null,0,null,"PRESENTADO","Generado al egreso del paciente"],
["O1","@hos_aseguradoras:8","@hos_admisiones:O1","hoy-158",6404,5763.6,2561.6,"hoy-130","PARCIAL","Generado al egreso del paciente"],
["O2","@hos_aseguradoras:1","@hos_admisiones:O2","hoy-108",7004,7004,7004,"hoy-80","PAGADO","Generado al egreso del paciente"],
["O4","@hos_aseguradoras:2","@hos_admisiones:O4","hoy-17",14303.2,14303.2,0,null,"APROBADO","Generado al egreso del paciente"],
["O6","@hos_aseguradoras:3","@hos_admisiones:O6","hoy-9",15333.15,null,0,null,"PRESENTADO","Generado al egreso del paciente"],
["O7","@hos_aseguradoras:4","@hos_admisiones:O7","hoy-6",7389,null,0,null,"PRESENTADO","Generado al egreso del paciente"],
["D1","@hos_aseguradoras:5","@hos_admisiones:D1","hoy-224",22226.4,18892.44,11113.2,"hoy-196","PARCIAL","Generado al egreso del paciente"],
["D2","@hos_aseguradoras:6","@hos_admisiones:D2","hoy-198",7686,0,0,null,"RECHAZADO","Generado al egreso del paciente"],
["D6","@hos_aseguradoras:7","@hos_admisiones:D6","hoy-70",29905.55,27513.11,17943.33,"hoy-42","PARCIAL","Generado al egreso del paciente"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_epicrisis', 'admision_id,motivo_ingreso,diagnostico_ingreso,resumen,procedimientos,diagnostico_egreso,diagnostico_codigo,condicion_egreso,tratamiento_egreso,recomendaciones,control,medico_id', $j$[
["S1","@hos_admisiones:S1","Paciente ingresa por apendicitis aguda.","APENDICITIS AGUDA","Se prepara para cirugía, procedimiento sin incidentes. Buena evolución, tolera la vía oral, deambula y maneja el dolor con analgésico oral.","APENDICECTOMÍA LAPAROSCÓPICA","APENDICITIS AGUDA","K35.8","MEJORADO","Acetaminofén 500 mg cada 8 horas por 5 días. Continuar medicamentos habituales.","Reposo relativo, vigilar signos de alarma y mantener la herida limpia y seca.","EN 8 DÍAS CON SU MÉDICO","@hos_medicos:2"],
["S2","@hos_admisiones:S2","Paciente ingresa por colelitiasis sintomática.","COLELITIASIS SINTOMÁTICA","Se prepara para cirugía, procedimiento sin incidentes. Buena evolución, tolera la vía oral, deambula y maneja el dolor con analgésico oral.","COLECISTECTOMÍA LAPAROSCÓPICA","COLELITIASIS SINTOMÁTICA","K80.2","MEJORADO","Acetaminofén 500 mg cada 8 horas por 5 días. Continuar medicamentos habituales.","Reposo relativo, vigilar signos de alarma y mantener la herida limpia y seca.","EN 8 DÍAS CON SU MÉDICO","@hos_medicos:2"],
["S3","@hos_admisiones:S3","Paciente ingresa por hernia inguinal derecha.","HERNIA INGUINAL DERECHA","Se prepara para cirugía, procedimiento sin incidentes. Buena evolución, tolera la vía oral, deambula y maneja el dolor con analgésico oral.","HERNIORRAFIA INGUINAL","HERNIA INGUINAL DERECHA","K40.9","MEJORADO","Acetaminofén 500 mg cada 8 horas por 5 días. Continuar medicamentos habituales.","Reposo relativo, vigilar signos de alarma y mantener la herida limpia y seca.","EN 8 DÍAS CON SU MÉDICO","@hos_medicos:2"],
["S4","@hos_admisiones:S4","Paciente ingresa por fractura de cúbito y radio.","FRACTURA DE CÚBITO Y RADIO","Se prepara para cirugía, procedimiento sin incidentes. Buena evolución, tolera la vía oral, deambula y maneja el dolor con analgésico oral.","REDUCCIÓN ABIERTA CON FIJACIÓN INTERNA DE FRACTURA","FRACTURA DE CÚBITO Y RADIO","S52.4","MEJORADO","Acetaminofén 500 mg cada 8 horas por 5 días. Continuar medicamentos habituales.","Reposo relativo, vigilar signos de alarma y mantener la herida limpia y seca.","EN 8 DÍAS CON SU MÉDICO","@hos_medicos:5"],
["S5","@hos_admisiones:S5","Paciente ingresa por fractura de cadera izquierda.","FRACTURA DE CADERA IZQUIERDA","Se prepara para cirugía, procedimiento sin incidentes. Buena evolución, tolera la vía oral, deambula y maneja el dolor con analgésico oral.","REDUCCIÓN ABIERTA CON FIJACIÓN INTERNA DE FRACTURA","FRACTURA DE CADERA IZQUIERDA","S72.0","MEJORADO","Acetaminofén 500 mg cada 8 horas por 5 días. Continuar medicamentos habituales.","Reposo relativo, vigilar signos de alarma y mantener la herida limpia y seca.","EN 8 DÍAS CON SU MÉDICO","@hos_medicos:5"],
["S6","@hos_admisiones:S6","Paciente ingresa por colecistitis aguda.","COLECISTITIS AGUDA","Se prepara para cirugía, procedimiento sin incidentes. Buena evolución, tolera la vía oral, deambula y maneja el dolor con analgésico oral.","COLECISTECTOMÍA LAPAROSCÓPICA","COLECISTITIS AGUDA","K81.0","MEJORADO","Acetaminofén 500 mg cada 8 horas por 5 días. Continuar medicamentos habituales.","Reposo relativo, vigilar signos de alarma y mantener la herida limpia y seca.","EN 8 DÍAS CON SU MÉDICO","@hos_medicos:2"],
["S7","@hos_admisiones:S7","Paciente ingresa por miomatosis uterina.","MIOMATOSIS UTERINA","Se prepara para cirugía, procedimiento sin incidentes. Buena evolución, tolera la vía oral, deambula y maneja el dolor con analgésico oral.","HISTERECTOMÍA ABDOMINAL","MIOMATOSIS UTERINA","D25.9","MEJORADO","Acetaminofén 500 mg cada 8 horas por 5 días. Continuar medicamentos habituales.","Reposo relativo, vigilar signos de alarma y mantener la herida limpia y seca.","EN 8 DÍAS CON SU MÉDICO","@hos_medicos:4"],
["S8","@hos_admisiones:S8","Paciente ingresa por hernia umbilical.","HERNIA UMBILICAL","Se prepara para cirugía, procedimiento sin incidentes. Buena evolución, tolera la vía oral, deambula y maneja el dolor con analgésico oral.","HERNIORRAFIA UMBILICAL","HERNIA UMBILICAL","K42.9","MEJORADO","Acetaminofén 500 mg cada 8 horas por 5 días. Continuar medicamentos habituales.","Reposo relativo, vigilar signos de alarma y mantener la herida limpia y seca.","EN 8 DÍAS CON SU MÉDICO","@hos_medicos:2"],
["O1","@hos_admisiones:O1","Paciente ingresa por trabajo de parto a término.","TRABAJO DE PARTO A TÉRMINO","Ingresa en trabajo de parto con bienestar materno y fetal. Nacimiento sin eventualidades mayores, puerperio inmediato normal y lactancia iniciada.","PARTO EUTÓCICO","PARTO ÚNICO ESPONTÁNEO","O80.9","CURADO","Acetaminofén 500 mg cada 8 horas por 5 días. Continuar medicamentos habituales.","Reposo relativo, vigilar signos de alarma y mantener la herida limpia y seca.","EN 8 DÍAS CON SU MÉDICO","@hos_medicos:4"],
["O2","@hos_admisiones:O2","Paciente ingresa por trabajo de parto a término.","TRABAJO DE PARTO A TÉRMINO","Ingresa en trabajo de parto con bienestar materno y fetal. Nacimiento sin eventualidades mayores, puerperio inmediato normal y lactancia iniciada.","PARTO EUTÓCICO","PARTO ÚNICO ESPONTÁNEO","O80.9","CURADO","Acetaminofén 500 mg cada 8 horas por 5 días. Continuar medicamentos habituales.","Reposo relativo, vigilar signos de alarma y mantener la herida limpia y seca.","EN 8 DÍAS CON SU MÉDICO","@hos_medicos:4"],
["O3","@hos_admisiones:O3","Paciente ingresa por trabajo de parto a término.","TRABAJO DE PARTO A TÉRMINO","Ingresa en trabajo de parto con bienestar materno y fetal. Nacimiento sin eventualidades mayores, puerperio inmediato normal y lactancia iniciada.","PARTO EUTÓCICO","PARTO ÚNICO ESPONTÁNEO","O80.9","CURADO","Acetaminofén 500 mg cada 8 horas por 5 días. Continuar medicamentos habituales.","Reposo relativo, vigilar signos de alarma y mantener la herida limpia y seca.","EN 8 DÍAS CON SU MÉDICO","@hos_medicos:4"],
["O4","@hos_admisiones:O4","Paciente ingresa por embarazo de término con indicación de cesárea.","EMBARAZO DE TÉRMINO CON INDICACIÓN DE CESÁREA","Ingresa en trabajo de parto con bienestar materno y fetal. Nacimiento sin eventualidades mayores, puerperio inmediato normal y lactancia iniciada.","CESÁREA SEGMENTARIA","PARTO POR CESÁREA","O82.9","CURADO","Acetaminofén 500 mg cada 8 horas por 5 días. Continuar medicamentos habituales.","Reposo relativo, vigilar signos de alarma y mantener la herida limpia y seca.","EN 8 DÍAS CON SU MÉDICO","@hos_medicos:4"],
["O5","@hos_admisiones:O5","Paciente ingresa por trabajo de parto a término.","TRABAJO DE PARTO A TÉRMINO","Ingresa en trabajo de parto con bienestar materno y fetal. Nacimiento sin eventualidades mayores, puerperio inmediato normal y lactancia iniciada.","PARTO EUTÓCICO","PARTO ÚNICO ESPONTÁNEO","O80.9","CURADO","Acetaminofén 500 mg cada 8 horas por 5 días. Continuar medicamentos habituales.","Reposo relativo, vigilar signos de alarma y mantener la herida limpia y seca.","EN 8 DÍAS CON SU MÉDICO","@hos_medicos:4"],
["O6","@hos_admisiones:O6","Paciente ingresa por embarazo de término con indicación de cesárea.","EMBARAZO DE TÉRMINO CON INDICACIÓN DE CESÁREA","Ingresa en trabajo de parto con bienestar materno y fetal. Nacimiento sin eventualidades mayores, puerperio inmediato normal y lactancia iniciada.","CESÁREA SEGMENTARIA","PARTO POR CESÁREA","O82.9","CURADO","Acetaminofén 500 mg cada 8 horas por 5 días. Continuar medicamentos habituales.","Reposo relativo, vigilar signos de alarma y mantener la herida limpia y seca.","EN 8 DÍAS CON SU MÉDICO","@hos_medicos:4"],
["O7","@hos_admisiones:O7","Paciente ingresa por trabajo de parto a término.","TRABAJO DE PARTO A TÉRMINO","Ingresa en trabajo de parto con bienestar materno y fetal. Nacimiento sin eventualidades mayores, puerperio inmediato normal y lactancia iniciada.","PARTO EUTÓCICO","PARTO ÚNICO ESPONTÁNEO","O80.9","CURADO","Acetaminofén 500 mg cada 8 horas por 5 días. Continuar medicamentos habituales.","Reposo relativo, vigilar signos de alarma y mantener la herida limpia y seca.","EN 8 DÍAS CON SU MÉDICO","@hos_medicos:4"],
["O8","@hos_admisiones:O8","Paciente ingresa por embarazo de término con indicación de cesárea.","EMBARAZO DE TÉRMINO CON INDICACIÓN DE CESÁREA","Ingresa en trabajo de parto con bienestar materno y fetal. Nacimiento sin eventualidades mayores, puerperio inmediato normal y lactancia iniciada.","CESÁREA SEGMENTARIA","PARTO POR CESÁREA","O82.9","CURADO","Acetaminofén 500 mg cada 8 horas por 5 días. Continuar medicamentos habituales.","Reposo relativo, vigilar signos de alarma y mantener la herida limpia y seca.","EN 8 DÍAS CON SU MÉDICO","@hos_medicos:4"],
["D1","@hos_admisiones:D1","Paciente ingresa por neumonía grave.","NEUMONÍA GRAVE","Se inicia manejo intensivo con monitoreo continuo, soporte y tratamiento dirigido. Evolución desfavorable pese a las medidas; se informa a la familia en todo momento.","Monitoreo, soporte ventilatorio y tratamiento médico","NEUMONÍA, NO ESPECIFICADA","J18.9","FALLECIDO",null,null,null,"@hos_medicos:7"],
["D2","@hos_admisiones:D2","Paciente ingresa por infarto agudo de miocardio.","INFARTO AGUDO DE MIOCARDIO","Se inicia manejo intensivo con monitoreo continuo, soporte y tratamiento dirigido. Evolución desfavorable pese a las medidas; se informa a la familia en todo momento.","Monitoreo, soporte ventilatorio y tratamiento médico","INFARTO AGUDO DE MIOCARDIO","I21.9","FALLECIDO",null,null,null,"@hos_medicos:7"],
["D3","@hos_admisiones:D3","Paciente ingresa por insuficiencia cardíaca descompensada.","INSUFICIENCIA CARDÍACA DESCOMPENSADA","Se inicia manejo intensivo con monitoreo continuo, soporte y tratamiento dirigido. Evolución desfavorable pese a las medidas; se informa a la familia en todo momento.","Monitoreo, soporte ventilatorio y tratamiento médico","INSUFICIENCIA CARDÍACA DESCOMPENSADA","I50.9","FALLECIDO",null,null,null,"@hos_medicos:1"],
["D4","@hos_admisiones:D4","Paciente ingresa por evento cerebrovascular hemorrágico.","EVENTO CEREBROVASCULAR HEMORRÁGICO","Se inicia manejo intensivo con monitoreo continuo, soporte y tratamiento dirigido. Evolución desfavorable pese a las medidas; se informa a la familia en todo momento.","Monitoreo, soporte ventilatorio y tratamiento médico","EVENTO CEREBROVASCULAR HEMORRÁGICO","I61.9","FALLECIDO",null,null,null,"@hos_medicos:7"],
["D5","@hos_admisiones:D5","Paciente ingresa por hemorragia digestiva superior.","HEMORRAGIA DIGESTIVA SUPERIOR","Se inicia manejo intensivo con monitoreo continuo, soporte y tratamiento dirigido. Evolución desfavorable pese a las medidas; se informa a la familia en todo momento.","Monitoreo, soporte ventilatorio y tratamiento médico","HEMORRAGIA DIGESTIVA SUPERIOR","K92.2","FALLECIDO",null,null,null,"@hos_medicos:8"],
["D6","@hos_admisiones:D6","Paciente ingresa por sepsis de foco urinario.","SEPSIS DE FOCO URINARIO","Se inicia manejo intensivo con monitoreo continuo, soporte y tratamiento dirigido. Evolución desfavorable pese a las medidas; se informa a la familia en todo momento.","Monitoreo, soporte ventilatorio y tratamiento médico","SEPSIS DE FOCO URINARIO","A41.9","FALLECIDO",null,null,null,"@hos_medicos:7"],
["D7","@hos_admisiones:D7","Paciente ingresa por cirrosis hepática descompensada.","CIRROSIS HEPÁTICA DESCOMPENSADA","Se inicia manejo intensivo con monitoreo continuo, soporte y tratamiento dirigido. Evolución desfavorable pese a las medidas; se informa a la familia en todo momento.","Monitoreo, soporte ventilatorio y tratamiento médico","CIRROSIS HEPÁTICA DESCOMPENSADA","K74.6","FALLECIDO",null,null,null,"@hos_medicos:1"],
["D8","@hos_admisiones:D8","Paciente ingresa por neumonía adquirida en la comunidad.","NEUMONÍA ADQUIRIDA EN LA COMUNIDAD","Se inicia manejo intensivo con monitoreo continuo, soporte y tratamiento dirigido. Evolución desfavorable pese a las medidas; se informa a la familia en todo momento.","Monitoreo, soporte ventilatorio y tratamiento médico","NEUMONÍA, NO ESPECIFICADA","J18.9","FALLECIDO",null,null,null,"@hos_medicos:7"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_admisiones', 'ultimo_dia_cama', $j$[
["A1","hoy-1"],
["A2","hoy-1"],
["A3","hoy-1"],
["A4","hoy-1"],
["A5","hoy-1"],
["A6","hoy-1"]
]$j$, true);
select pg_temp.sd_cargar('HOSPITAL', 'med_garantias', 'paciente_id,aseguradora_id,plan_id,admision_id,procedimiento,diagnostico,fecha_solicitud,monto_solicitado,monto_autorizado,autorizacion,vence,estado', $j$[
["S1","@hos_pacientes:1","@hos_aseguradoras:1","@med_planes:1","@hos_admisiones:S1","APENDICECTOMÍA LAPAROSCÓPICA","APENDICITIS AGUDA","hoy-132",22000,22000,"AUT-7001","hoy-72","UTILIZADA"],
["S2","@hos_pacientes:2","@hos_aseguradoras:2","@med_planes:2","@hos_admisiones:S2","COLECISTECTOMÍA LAPAROSCÓPICA","COLELITIASIS SINTOMÁTICA","hoy-97",27000,27000,"AUT-7002","hoy-37","UTILIZADA"],
["S3","@hos_pacientes:3","@hos_aseguradoras:3","@med_planes:3","@hos_admisiones:S3","HERNIORRAFIA INGUINAL","HERNIA INGUINAL DERECHA","hoy-66",17500,17500,"AUT-7003","hoy-6","UTILIZADA"],
["S4","@hos_pacientes:4","@hos_aseguradoras:4","@med_planes:4","@hos_admisiones:S4","REDUCCIÓN ABIERTA CON FIJACIÓN INTERNA DE FRACTURA","FRACTURA DE CÚBITO Y RADIO","hoy-40",31000,31000,"AUT-7004","hoy+20","AUTORIZADA"],
["S5","@hos_pacientes:5","@hos_aseguradoras:5","@med_planes:5","@hos_admisiones:S5","REDUCCIÓN ABIERTA CON FIJACIÓN INTERNA DE FRACTURA","FRACTURA DE CADERA IZQUIERDA","hoy-22",36500,29500,"AUT-7005","hoy+38","AUTORIZADA"],
["S6","@hos_pacientes:6","@hos_aseguradoras:6","@med_planes:6","@hos_admisiones:S6","COLECISTECTOMÍA LAPAROSCÓPICA","COLECISTITIS AGUDA","hoy-16",34500,34500,"AUT-7006","hoy+44","AUTORIZADA"],
["S7","@hos_pacientes:7","@hos_aseguradoras:7","@med_planes:7","@hos_admisiones:S7","HISTERECTOMÍA ABDOMINAL","MIOMATOSIS UTERINA","hoy-12",30500,30500,"AUT-7007","hoy+48","AUTORIZADA"],
["O1","@hos_pacientes:9","@hos_aseguradoras:8","@med_planes:8","@hos_admisiones:O1","PARTO EUTÓCICO","TRABAJO DE PARTO A TÉRMINO","hoy-160",10000,10000,"AUT-7008","hoy-100","UTILIZADA"],
["O2","@hos_pacientes:10","@hos_aseguradoras:1","@med_planes:1","@hos_admisiones:O2","PARTO EUTÓCICO","TRABAJO DE PARTO A TÉRMINO","hoy-110",10500,10500,"AUT-7009","hoy-50","UTILIZADA"],
["O4","@hos_pacientes:12","@hos_aseguradoras:2","@med_planes:2","@hos_admisiones:O4","CESÁREA SEGMENTARIA","EMBARAZO DE TÉRMINO CON INDICACIÓN DE CESÁREA","hoy-20",21000,21000,"AUT-7010","hoy+40","AUTORIZADA"],
["O6","@hos_pacientes:14","@hos_aseguradoras:3","@med_planes:3","@hos_admisiones:O6","CESÁREA SEGMENTARIA","EMBARAZO DE TÉRMINO CON INDICACIÓN DE CESÁREA","hoy-12",21000,21000,"AUT-7011","hoy+48","AUTORIZADA"],
["O7","@hos_pacientes:15","@hos_aseguradoras:4","@med_planes:4","@hos_admisiones:O7","PARTO EUTÓCICO","TRABAJO DE PARTO A TÉRMINO","hoy-8",10000,10000,"AUT-7012","hoy+52","AUTORIZADA"],
["D1","@hos_pacientes:17","@hos_aseguradoras:5","@med_planes:5","@hos_admisiones:D1","HOSPITALIZACIÓN MÉDICA","NEUMONÍA GRAVE","hoy-228",32500,32500,"AUT-7013","hoy-168","UTILIZADA"],
["D2","@hos_pacientes:18","@hos_aseguradoras:6","@med_planes:6","@hos_admisiones:D2","HOSPITALIZACIÓN MÉDICA","INFARTO AGUDO DE MIOCARDIO","hoy-199",12500,12500,"AUT-7014","hoy-139","UTILIZADA"],
["D6","@hos_pacientes:22","@hos_aseguradoras:7","@med_planes:7","@hos_admisiones:D6","HOSPITALIZACIÓN MÉDICA","SEPSIS DE FOCO URINARIO","hoy-75",39500,39500,"AUT-7015","hoy-15","UTILIZADA"],
["A1","@hos_pacientes:1","@hos_aseguradoras:1","@med_planes:1","@hos_admisiones:A1","HOSPITALIZACIÓN MÉDICA","DIABETES MELLITUS DESCOMPENSADA","hoy-3",28000,28000,"AUT-7016","hoy+57","AUTORIZADA"],
["A2","@hos_pacientes:2","@hos_aseguradoras:2","@med_planes:2","@hos_admisiones:A2","HOSPITALIZACIÓN MÉDICA","PANCREATITIS AGUDA LEVE","hoy-2",28000,9800,"AUT-7017","hoy+58","PARCIAL"],
["A3","@hos_pacientes:3","@hos_aseguradoras:3","@med_planes:3","@hos_admisiones:A3","HOSPITALIZACIÓN MÉDICA","NEUMONÍA BASAL DERECHA","hoy-1",28000,null,null,null,"SOLICITADA"],
["A4","@hos_pacientes:4","@hos_aseguradoras:4","@med_planes:4","@hos_admisiones:A4","HOSPITALIZACIÓN MÉDICA","CRISIS ASMÁTICA","hoy-2",28000,28000,"AUT-7018","hoy+58","AUTORIZADA"],
["A5","@hos_pacientes:5","@hos_aseguradoras:5","@med_planes:5","@hos_admisiones:A5","HOSPITALIZACIÓN MÉDICA","TROMBOEMBOLIA PULMONAR","hoy-4",28000,28000,"AUT-7019","hoy+56","AUTORIZADA"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_quirofanos', 'sala,fecha,hora,duracion_min,paciente_id,admision_id,cirujano_id,anestesiologo_id,procedimiento,tipo_anestesia,estado,usuario', $j$[
["S1","SALA DE OPERACIONES 1","hoy-131","08:00",115,"@hos_pacientes:1","@hos_admisiones:S1","@hos_medicos:2","@hos_medicos:6","APENDICECTOMÍA LAPAROSCÓPICA","GENERAL","REALIZADA","SISTEMA"],
["S2","SALA DE OPERACIONES 2","hoy-96","10:30",130,"@hos_pacientes:2","@hos_admisiones:S2","@hos_medicos:2","@hos_medicos:6","COLECISTECTOMÍA LAPAROSCÓPICA","GENERAL","REALIZADA","SISTEMA"],
["S3","SALA DE OPERACIONES 3","hoy-66","13:40",100,"@hos_pacientes:3","@hos_admisiones:S3","@hos_medicos:2","@hos_medicos:6","HERNIORRAFIA INGUINAL","GENERAL","REALIZADA","SISTEMA"],
["S4","SALA DE OPERACIONES 1","hoy-39","08:00",160,"@hos_pacientes:4","@hos_admisiones:S4","@hos_medicos:5","@hos_medicos:6","REDUCCIÓN ABIERTA CON FIJACIÓN INTERNA DE FRACTURA","GENERAL","REALIZADA","SISTEMA"],
["S5","SALA DE OPERACIONES 2","hoy-22","15:00",160,"@hos_pacientes:5","@hos_admisiones:S5","@hos_medicos:5","@hos_medicos:6","REDUCCIÓN ABIERTA CON FIJACIÓN INTERNA DE FRACTURA","GENERAL","REALIZADA","SISTEMA"],
["S6","SALA DE OPERACIONES 3","hoy-15","13:00",130,"@hos_pacientes:6","@hos_admisiones:S6","@hos_medicos:2","@hos_medicos:6","COLECISTECTOMÍA LAPAROSCÓPICA","GENERAL","REALIZADA","SISTEMA"],
["S7","SALA DE OPERACIONES 1","hoy-12","15:00",160,"@hos_pacientes:7","@hos_admisiones:S7","@hos_medicos:4","@hos_medicos:6","HISTERECTOMÍA ABDOMINAL","GENERAL","REALIZADA","SISTEMA"],
["S8","SALA DE OPERACIONES 2","hoy-9","09:30",85,"@hos_pacientes:8","@hos_admisiones:S8","@hos_medicos:2","@hos_medicos:6","HERNIORRAFIA UMBILICAL","GENERAL","REALIZADA","SISTEMA"],
["O4","SALA DE CESÁREAS","hoy-20","16:20",100,"@hos_pacientes:12","@hos_admisiones:O4","@hos_medicos:4","@hos_medicos:6","CESÁREA SEGMENTARIA","RAQUÍDEA","REALIZADA","SISTEMA"],
["O6","SALA DE CESÁREAS","hoy-12","20:30",100,"@hos_pacientes:14","@hos_admisiones:O6","@hos_medicos:4","@hos_medicos:6","CESÁREA SEGMENTARIA","RAQUÍDEA","REALIZADA","SISTEMA"],
["O8","SALA DE CESÁREAS","hoy-3","10:15",100,"@hos_pacientes:16","@hos_admisiones:O8","@hos_medicos:4","@hos_medicos:6","CESÁREA SEGMENTARIA","RAQUÍDEA","REALIZADA","SISTEMA"],
["P1","SALA DE OPERACIONES 1","hoy","16:00",60,"@hos_pacientes:8","@hos_admisiones:A8","@hos_medicos:2","@hos_medicos:6","EXCÉRESIS DE LESIÓN DE PIEL","LOCAL","PROGRAMADA","SISTEMA"],
["P2","SALA DE OPERACIONES 2","hoy+1","08:00",90,"@hos_pacientes:7","@hos_admisiones:A7","@hos_medicos:2","@hos_medicos:6","APENDICECTOMÍA LAPAROSCÓPICA","GENERAL","PROGRAMADA","SISTEMA"],
["P3","SALA DE OPERACIONES 3","hoy+1","11:00",120,"@hos_pacientes:2","@hos_admisiones:A2","@hos_medicos:2","@hos_medicos:6","COLECISTECTOMÍA LAPAROSCÓPICA","GENERAL","PROGRAMADA","SISTEMA"],
["P4","SALA DE OPERACIONES 1","hoy+2","09:00",60,"@hos_pacientes:3",null,"@hos_medicos:5","@hos_medicos:6","MENISCECTOMÍA ARTROSCÓPICA","RAQUÍDEA","PROGRAMADA","SISTEMA"],
["P5","SALA DE OPERACIONES 2","hoy+3","10:00",90,"@hos_pacientes:6",null,"@hos_medicos:5","@hos_medicos:6","RETIRO DE MATERIAL DE OSTEOSÍNTESIS","BLOQUEO","PROGRAMADA","SISTEMA"],
["P6","SALA DE OPERACIONES 3","hoy+4","08:30",120,"@hos_pacientes:10",null,"@hos_medicos:4","@hos_medicos:6","SALPINGECTOMÍA BILATERAL (ESTERILIZACIÓN)","EPIDURAL","PROGRAMADA","SISTEMA"],
["P7","SALA DE OPERACIONES 1","hoy+6","13:00",60,"@hos_pacientes:12",null,"@hos_medicos:4","@hos_medicos:6","HISTERECTOMÍA ABDOMINAL","GENERAL","PROGRAMADA","SISTEMA"],
["P8","SALA DE OPERACIONES 2","hoy+8","07:30",90,"@hos_pacientes:1",null,"@hos_medicos:2","@hos_medicos:6","HERNIORRAFIA INGUINAL","RAQUÍDEA","PROGRAMADA","SISTEMA"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_quirofanos', 'sala,fecha,hora,duracion_min,paciente_id,cirujano_id,anestesiologo_id,procedimiento,tipo_anestesia,estado,observaciones', $j$[
["SUS","SALA DE OPERACIONES 2","hoy-6","08:00",100,"@hos_pacientes:3","@hos_medicos:5","@hos_medicos:6","MENISCECTOMÍA ARTROSCÓPICA","RAQUÍDEA","CANCELADA","PACIENTE CON CUADRO GRIPAL"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_cirugias', 'quirofano_id,admision_id,paciente_id,sala_id,procedimiento_id,procedimiento_texto,fecha,cirujano_id,ayudante_id,anestesiologo_id,instrumentista,circulante,tipo_anestesia,asa,clasificacion,herida,checklist,ingreso_sala,inicio_anestesia,incision,cierre,salida_sala,diagnostico_pre,diagnostico_post,hallazgos,protocolo,complicaciones,sangrado_ml,conteo_completo,muestras_patologia,estado', $j$[
["S1","@hos_quirofanos:S1","@hos_admisiones:S1","@hos_pacientes:1","@@hos_salas:SOP-1","@@med_procedimientos:47.01","APENDICECTOMÍA LAPAROSCÓPICA","hoy-131","@hos_medicos:2","@hos_medicos:5","@hos_medicos:6","TEC. BEATRIZ SAMAYOA","LIC. ADRIANA COBOS","GENERAL","I","URGENCIA","LIMPIA-CONTAMINADA",{"Entrada (antes de la anestesia):0":true,"Entrada (antes de la anestesia):1":true,"Entrada (antes de la anestesia):2":true,"Entrada (antes de la anestesia):3":true,"Entrada (antes de la anestesia):4":true,"Entrada (antes de la anestesia):5":true,"Entrada (antes de la anestesia):6":true,"Pausa quirúrgica (antes de la incisión):0":true,"Pausa quirúrgica (antes de la incisión):1":true,"Pausa quirúrgica (antes de la incisión):2":true,"Pausa quirúrgica (antes de la incisión):3":true,"Pausa quirúrgica (antes de la incisión):4":true,"Pausa quirúrgica (antes de la incisión):5":true,"Salida (antes de salir del quirófano):0":true,"Salida (antes de salir del quirófano):1":true,"Salida (antes de salir del quirófano):2":true,"Salida (antes de salir del quirófano):3":true,"Salida (antes de salir del quirófano):4":true},"hoy-131 08:00","hoy-131 08:12","hoy-131 08:25","hoy-131 09:34","hoy-131 10:00","APENDICITIS AGUDA","APENDICITIS AGUDA","Hallazgos compatibles con el diagnóstico preoperatorio.","Asepsia y antisepsia, colocación de campos estériles, abordaje según técnica habitual, hemostasia, recuento completo y cierre por planos.",null,60,true,true,"TERMINADA"],
["S2","@hos_quirofanos:S2","@hos_admisiones:S2","@hos_pacientes:2","@@hos_salas:SOP-2","@@med_procedimientos:51.23","COLECISTECTOMÍA LAPAROSCÓPICA","hoy-96","@hos_medicos:2","@hos_medicos:5","@hos_medicos:6","TEC. BEATRIZ SAMAYOA","LIC. ADRIANA COBOS","GENERAL","II","ELECTIVA","LIMPIA",{"Entrada (antes de la anestesia):0":true,"Entrada (antes de la anestesia):1":true,"Entrada (antes de la anestesia):2":true,"Entrada (antes de la anestesia):3":true,"Entrada (antes de la anestesia):4":true,"Entrada (antes de la anestesia):5":true,"Entrada (antes de la anestesia):6":true,"Pausa quirúrgica (antes de la incisión):0":true,"Pausa quirúrgica (antes de la incisión):1":true,"Pausa quirúrgica (antes de la incisión):2":true,"Pausa quirúrgica (antes de la incisión):3":true,"Pausa quirúrgica (antes de la incisión):4":true,"Pausa quirúrgica (antes de la incisión):5":true,"Salida (antes de salir del quirófano):0":true,"Salida (antes de salir del quirófano):1":true,"Salida (antes de salir del quirófano):2":true,"Salida (antes de salir del quirófano):3":true,"Salida (antes de salir del quirófano):4":true},"hoy-96 10:30","hoy-96 10:42","hoy-96 10:55","hoy-96 12:27","hoy-96 12:53","COLELITIASIS SINTOMÁTICA","COLELITIASIS SINTOMÁTICA","Hallazgos compatibles con el diagnóstico preoperatorio.","Asepsia y antisepsia, colocación de campos estériles, abordaje según técnica habitual, hemostasia, recuento completo y cierre por planos.",null,80,true,true,"TERMINADA"],
["S3","@hos_quirofanos:S3","@hos_admisiones:S3","@hos_pacientes:3","@hos_salas:1","@@med_procedimientos:53.00","HERNIORRAFIA INGUINAL","hoy-66","@hos_medicos:2","@hos_medicos:5","@hos_medicos:6","TEC. BEATRIZ SAMAYOA","LIC. ADRIANA COBOS","GENERAL","II","ELECTIVA","LIMPIA",{"Entrada (antes de la anestesia):0":true,"Entrada (antes de la anestesia):1":true,"Entrada (antes de la anestesia):2":true,"Entrada (antes de la anestesia):3":true,"Entrada (antes de la anestesia):4":true,"Entrada (antes de la anestesia):5":true,"Entrada (antes de la anestesia):6":true,"Pausa quirúrgica (antes de la incisión):0":true,"Pausa quirúrgica (antes de la incisión):1":true,"Pausa quirúrgica (antes de la incisión):2":true,"Pausa quirúrgica (antes de la incisión):3":true,"Pausa quirúrgica (antes de la incisión):4":true,"Pausa quirúrgica (antes de la incisión):5":true,"Salida (antes de salir del quirófano):0":true,"Salida (antes de salir del quirófano):1":true,"Salida (antes de salir del quirófano):2":true,"Salida (antes de salir del quirófano):3":true,"Salida (antes de salir del quirófano):4":true},"hoy-66 13:40","hoy-66 13:52","hoy-66 14:05","hoy-66 15:15","hoy-66 15:41","HERNIA INGUINAL DERECHA","HERNIA INGUINAL DERECHA","Hallazgos compatibles con el diagnóstico preoperatorio.","Asepsia y antisepsia, colocación de campos estériles, abordaje según técnica habitual, hemostasia, recuento completo y cierre por planos.",null,40,true,false,"TERMINADA"],
["S4","@hos_quirofanos:S4","@hos_admisiones:S4","@hos_pacientes:4","@@hos_salas:SOP-1","@@med_procedimientos:79.36","REDUCCIÓN ABIERTA CON FIJACIÓN INTERNA DE FRACTURA","hoy-39","@hos_medicos:5","@hos_medicos:2","@hos_medicos:6","TEC. BEATRIZ SAMAYOA","LIC. ADRIANA COBOS","GENERAL","I","ELECTIVA","LIMPIA",{"Entrada (antes de la anestesia):0":true,"Entrada (antes de la anestesia):1":true,"Entrada (antes de la anestesia):2":true,"Entrada (antes de la anestesia):3":true,"Entrada (antes de la anestesia):4":true,"Entrada (antes de la anestesia):5":true,"Entrada (antes de la anestesia):6":true,"Pausa quirúrgica (antes de la incisión):0":true,"Pausa quirúrgica (antes de la incisión):1":true,"Pausa quirúrgica (antes de la incisión):2":true,"Pausa quirúrgica (antes de la incisión):3":true,"Pausa quirúrgica (antes de la incisión):4":true,"Pausa quirúrgica (antes de la incisión):5":true,"Salida (antes de salir del quirófano):0":true,"Salida (antes de salir del quirófano):1":true,"Salida (antes de salir del quirófano):2":true,"Salida (antes de salir del quirófano):3":true},"hoy-39 08:00","hoy-39 08:12","hoy-39 08:25","hoy-39 10:19","hoy-39 10:45","FRACTURA DE CÚBITO Y RADIO","FRACTURA DE CÚBITO Y RADIO","Hallazgos compatibles con el diagnóstico preoperatorio.","Asepsia y antisepsia, colocación de campos estériles, abordaje según técnica habitual, hemostasia, recuento completo y cierre por planos.",null,150,true,false,"TERMINADA"],
["S5","@hos_quirofanos:S5","@hos_admisiones:S5","@hos_pacientes:5","@@hos_salas:SOP-2","@@med_procedimientos:79.36","REDUCCIÓN ABIERTA CON FIJACIÓN INTERNA DE FRACTURA","hoy-22","@hos_medicos:5","@hos_medicos:2","@hos_medicos:6","TEC. BEATRIZ SAMAYOA","LIC. ADRIANA COBOS","GENERAL","III","URGENCIA","LIMPIA-CONTAMINADA",{"Entrada (antes de la anestesia):0":true,"Entrada (antes de la anestesia):1":true,"Entrada (antes de la anestesia):2":true,"Entrada (antes de la anestesia):3":true,"Entrada (antes de la anestesia):4":true,"Entrada (antes de la anestesia):5":true,"Entrada (antes de la anestesia):6":true,"Pausa quirúrgica (antes de la incisión):0":true,"Pausa quirúrgica (antes de la incisión):1":true,"Pausa quirúrgica (antes de la incisión):2":true,"Pausa quirúrgica (antes de la incisión):3":true,"Pausa quirúrgica (antes de la incisión):4":true,"Pausa quirúrgica (antes de la incisión):5":true,"Salida (antes de salir del quirófano):0":true,"Salida (antes de salir del quirófano):1":true,"Salida (antes de salir del quirófano):2":true,"Salida (antes de salir del quirófano):3":true,"Salida (antes de salir del quirófano):4":true},"hoy-22 15:00","hoy-22 15:12","hoy-22 15:25","hoy-22 17:27","hoy-22 17:53","FRACTURA DE CADERA IZQUIERDA","FRACTURA DE CADERA IZQUIERDA","Hallazgos compatibles con el diagnóstico preoperatorio.","Asepsia y antisepsia, colocación de campos estériles, abordaje según técnica habitual, hemostasia, recuento completo y cierre por planos.","SANGRADO TRANSOPERATORIO CONTROLADO",450,true,false,"TERMINADA"],
["S6","@hos_quirofanos:S6","@hos_admisiones:S6","@hos_pacientes:6","@hos_salas:1","@@med_procedimientos:51.23","COLECISTECTOMÍA LAPAROSCÓPICA","hoy-15","@hos_medicos:2","@hos_medicos:5","@hos_medicos:6","TEC. BEATRIZ SAMAYOA","LIC. ADRIANA COBOS","GENERAL","II","ELECTIVA","LIMPIA",{"Entrada (antes de la anestesia):0":true,"Entrada (antes de la anestesia):1":true,"Entrada (antes de la anestesia):2":true,"Entrada (antes de la anestesia):3":true,"Entrada (antes de la anestesia):4":true,"Entrada (antes de la anestesia):5":true,"Entrada (antes de la anestesia):6":true,"Pausa quirúrgica (antes de la incisión):0":true,"Pausa quirúrgica (antes de la incisión):1":true,"Pausa quirúrgica (antes de la incisión):2":true,"Pausa quirúrgica (antes de la incisión):3":true,"Pausa quirúrgica (antes de la incisión):4":true,"Pausa quirúrgica (antes de la incisión):5":true,"Salida (antes de salir del quirófano):0":true,"Salida (antes de salir del quirófano):1":true,"Salida (antes de salir del quirófano):2":true,"Salida (antes de salir del quirófano):3":true,"Salida (antes de salir del quirófano):4":true},"hoy-15 13:00","hoy-15 13:12","hoy-15 13:25","hoy-15 15:05","hoy-15 15:31","COLECISTITIS AGUDA","COLECISTITIS AGUDA","Hallazgos compatibles con el diagnóstico preoperatorio.","Asepsia y antisepsia, colocación de campos estériles, abordaje según técnica habitual, hemostasia, recuento completo y cierre por planos.",null,90,true,true,"TERMINADA"],
["S7","@hos_quirofanos:S7","@hos_admisiones:S7","@hos_pacientes:7","@@hos_salas:SOP-1","@@med_procedimientos:68.49","HISTERECTOMÍA ABDOMINAL","hoy-12","@hos_medicos:4","@hos_medicos:2","@hos_medicos:6","TEC. BEATRIZ SAMAYOA","LIC. ADRIANA COBOS","GENERAL","II","URGENCIA","LIMPIA-CONTAMINADA",{"Entrada (antes de la anestesia):0":true,"Entrada (antes de la anestesia):1":true,"Entrada (antes de la anestesia):2":true,"Entrada (antes de la anestesia):3":true,"Entrada (antes de la anestesia):4":true,"Entrada (antes de la anestesia):5":true,"Entrada (antes de la anestesia):6":true,"Pausa quirúrgica (antes de la incisión):0":true,"Pausa quirúrgica (antes de la incisión):1":true,"Pausa quirúrgica (antes de la incisión):2":true,"Pausa quirúrgica (antes de la incisión):3":true,"Pausa quirúrgica (antes de la incisión):4":true,"Pausa quirúrgica (antes de la incisión):5":true,"Salida (antes de salir del quirófano):0":true,"Salida (antes de salir del quirófano):1":true,"Salida (antes de salir del quirófano):2":true,"Salida (antes de salir del quirófano):3":true,"Salida (antes de salir del quirófano):4":true},"hoy-12 15:00","hoy-12 15:12","hoy-12 15:25","hoy-12 17:19","hoy-12 17:45","MIOMATOSIS UTERINA","MIOMATOSIS UTERINA","Hallazgos compatibles con el diagnóstico preoperatorio.","Asepsia y antisepsia, colocación de campos estériles, abordaje según técnica habitual, hemostasia, recuento completo y cierre por planos.",null,280,true,true,"TERMINADA"],
["S8","@hos_quirofanos:S8","@hos_admisiones:S8","@hos_pacientes:8","@@hos_salas:SOP-2","@@med_procedimientos:53.49","HERNIORRAFIA UMBILICAL","hoy-9","@hos_medicos:2","@hos_medicos:5","@hos_medicos:6","TEC. BEATRIZ SAMAYOA","LIC. ADRIANA COBOS","GENERAL","II","ELECTIVA","LIMPIA",{"Entrada (antes de la anestesia):0":true,"Entrada (antes de la anestesia):1":true,"Entrada (antes de la anestesia):2":true,"Entrada (antes de la anestesia):3":true,"Entrada (antes de la anestesia):4":true,"Entrada (antes de la anestesia):5":true,"Entrada (antes de la anestesia):6":true,"Pausa quirúrgica (antes de la incisión):0":true,"Pausa quirúrgica (antes de la incisión):1":true,"Pausa quirúrgica (antes de la incisión):2":true,"Pausa quirúrgica (antes de la incisión):3":true,"Pausa quirúrgica (antes de la incisión):4":true,"Pausa quirúrgica (antes de la incisión):5":true,"Salida (antes de salir del quirófano):0":true,"Salida (antes de salir del quirófano):1":true,"Salida (antes de salir del quirófano):2":true,"Salida (antes de salir del quirófano):3":true,"Salida (antes de salir del quirófano):4":true},"hoy-9 09:30","hoy-9 09:42","hoy-9 09:55","hoy-9 10:42","hoy-9 11:08","HERNIA UMBILICAL","HERNIA UMBILICAL","Hallazgos compatibles con el diagnóstico preoperatorio.","Asepsia y antisepsia, colocación de campos estériles, abordaje según técnica habitual, hemostasia, recuento completo y cierre por planos.",null,30,true,false,"TERMINADA"],
["O4","@hos_quirofanos:O4","@hos_admisiones:O4","@hos_pacientes:12","@hos_salas:4","@@med_procedimientos:74.1","CESÁREA SEGMENTARIA","hoy-20","@hos_medicos:4","@hos_medicos:2","@hos_medicos:6","TEC. BEATRIZ SAMAYOA","LIC. ADRIANA COBOS","RAQUÍDEA","I","ELECTIVA","LIMPIA",{"Entrada (antes de la anestesia):0":true,"Entrada (antes de la anestesia):1":true,"Entrada (antes de la anestesia):2":true,"Entrada (antes de la anestesia):3":true,"Entrada (antes de la anestesia):4":true,"Entrada (antes de la anestesia):5":true,"Entrada (antes de la anestesia):6":true,"Pausa quirúrgica (antes de la incisión):0":true,"Pausa quirúrgica (antes de la incisión):1":true,"Pausa quirúrgica (antes de la incisión):2":true,"Pausa quirúrgica (antes de la incisión):3":true,"Pausa quirúrgica (antes de la incisión):4":true,"Pausa quirúrgica (antes de la incisión):5":true,"Salida (antes de salir del quirófano):0":true,"Salida (antes de salir del quirófano):1":true,"Salida (antes de salir del quirófano):2":true,"Salida (antes de salir del quirófano):3":true,"Salida (antes de salir del quirófano):4":true},"hoy-20 16:20","hoy-20 16:32","hoy-20 16:45","hoy-20 17:55","hoy-20 18:21","EMBARAZO DE TÉRMINO CON INDICACIÓN DE CESÁREA","PARTO POR CESÁREA","Hallazgos compatibles con el diagnóstico preoperatorio.","Asepsia y antisepsia, colocación de campos estériles, abordaje según técnica habitual, hemostasia, recuento completo y cierre por planos.",null,400,true,false,"TERMINADA"],
["O6","@hos_quirofanos:O6","@hos_admisiones:O6","@hos_pacientes:14","@hos_salas:4","@@med_procedimientos:74.1","CESÁREA SEGMENTARIA","hoy-12","@hos_medicos:4","@hos_medicos:2","@hos_medicos:6","TEC. BEATRIZ SAMAYOA","LIC. ADRIANA COBOS","RAQUÍDEA","II","ELECTIVA","LIMPIA",{"Entrada (antes de la anestesia):0":true,"Entrada (antes de la anestesia):1":true,"Entrada (antes de la anestesia):2":true,"Entrada (antes de la anestesia):3":true,"Entrada (antes de la anestesia):4":true,"Entrada (antes de la anestesia):5":true,"Entrada (antes de la anestesia):6":true,"Pausa quirúrgica (antes de la incisión):0":true,"Pausa quirúrgica (antes de la incisión):1":true,"Pausa quirúrgica (antes de la incisión):2":true,"Pausa quirúrgica (antes de la incisión):3":true,"Pausa quirúrgica (antes de la incisión):4":true,"Pausa quirúrgica (antes de la incisión):5":true,"Salida (antes de salir del quirófano):0":true,"Salida (antes de salir del quirófano):1":true,"Salida (antes de salir del quirófano):2":true,"Salida (antes de salir del quirófano):3":true,"Salida (antes de salir del quirófano):4":true},"hoy-12 20:30","hoy-12 20:42","hoy-12 20:55","hoy-12 21:49","hoy-12 22:15","EMBARAZO DE TÉRMINO CON INDICACIÓN DE CESÁREA","PARTO POR CESÁREA","Hallazgos compatibles con el diagnóstico preoperatorio.","Asepsia y antisepsia, colocación de campos estériles, abordaje según técnica habitual, hemostasia, recuento completo y cierre por planos.",null,380,true,false,"TERMINADA"],
["O8","@hos_quirofanos:O8","@hos_admisiones:O8","@hos_pacientes:16","@hos_salas:4","@@med_procedimientos:74.1","CESÁREA SEGMENTARIA","hoy-3","@hos_medicos:4","@hos_medicos:2","@hos_medicos:6","TEC. BEATRIZ SAMAYOA","LIC. ADRIANA COBOS","RAQUÍDEA","I","ELECTIVA","LIMPIA",{"Entrada (antes de la anestesia):0":true,"Entrada (antes de la anestesia):1":true,"Entrada (antes de la anestesia):2":true,"Entrada (antes de la anestesia):3":true,"Entrada (antes de la anestesia):4":true,"Entrada (antes de la anestesia):5":true,"Entrada (antes de la anestesia):6":true,"Pausa quirúrgica (antes de la incisión):0":true,"Pausa quirúrgica (antes de la incisión):1":true,"Pausa quirúrgica (antes de la incisión):2":true,"Pausa quirúrgica (antes de la incisión):3":true,"Pausa quirúrgica (antes de la incisión):4":true,"Pausa quirúrgica (antes de la incisión):5":true,"Salida (antes de salir del quirófano):0":true,"Salida (antes de salir del quirófano):1":true,"Salida (antes de salir del quirófano):2":true,"Salida (antes de salir del quirófano):3":true,"Salida (antes de salir del quirófano):4":true},"hoy-3 10:15","hoy-3 10:27","hoy-3 10:40","hoy-3 11:42","hoy-3 12:08","EMBARAZO DE TÉRMINO CON INDICACIÓN DE CESÁREA","PARTO POR CESÁREA","Hallazgos compatibles con el diagnóstico preoperatorio.","Asepsia y antisepsia, colocación de campos estériles, abordaje según técnica habitual, hemostasia, recuento completo y cierre por planos.",null,420,true,false,"TERMINADA"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_cirugias', 'quirofano_id,paciente_id,sala_id,procedimiento_id,procedimiento_texto,fecha,cirujano_id,anestesiologo_id,tipo_anestesia,asa,clasificacion,diagnostico_pre,estado,protocolo', $j$[
["SUS","@hos_quirofanos:SUS","@hos_pacientes:3","@@hos_salas:SOP-2","@@med_procedimientos:80.6","MENISCECTOMÍA ARTROSCÓPICA","hoy-6","@hos_medicos:5","@hos_medicos:6","RAQUÍDEA","II","ELECTIVA","LESIÓN DE MENISCO","SUSPENDIDA","Suspendida antes de la anestesia por cuadro respiratorio agudo."]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'med_consentimientos', 'paciente_id,procedimiento_id,procedimiento_texto,tipo,medico_id,riesgos,alternativas,firmante,parentesco,dpi_firmante,testigo,fecha,admision_id', $j$[
["S1","@hos_pacientes:1","@@med_procedimientos:47.01","APENDICECTOMÍA LAPAROSCÓPICA","QUIRÚRGICO","@hos_medicos:2","Sangrado, infección, reacción a la anestesia y necesidad de ampliar el procedimiento.","Tratamiento médico y vigilancia.","ROBERTO CASTAÑEDA LUNA","PACIENTE","DEMO-0001","LIC. ADRIANA COBOS","hoy-131","@hos_admisiones:S1"],
["S2","@hos_pacientes:2","@@med_procedimientos:51.23","COLECISTECTOMÍA LAPAROSCÓPICA","QUIRÚRGICO","@hos_medicos:2","Sangrado, infección, reacción a la anestesia y necesidad de ampliar el procedimiento.","Tratamiento médico y vigilancia.","SILVIA MONTENEGRO DÍAZ","PACIENTE","DEMO-0002","LIC. ADRIANA COBOS","hoy-96","@hos_admisiones:S2"],
["S3","@hos_pacientes:3","@@med_procedimientos:53.00","HERNIORRAFIA INGUINAL","QUIRÚRGICO","@hos_medicos:2","Sangrado, infección, reacción a la anestesia y necesidad de ampliar el procedimiento.","Tratamiento médico y vigilancia.","ESTEBAN QUIROA MÉNDEZ","PACIENTE","DEMO-0003","LIC. ADRIANA COBOS","hoy-66","@hos_admisiones:S3"],
["S4","@hos_pacientes:4","@@med_procedimientos:79.36","REDUCCIÓN ABIERTA CON FIJACIÓN INTERNA DE FRACTURA","QUIRÚRGICO","@hos_medicos:5","Sangrado, infección, reacción a la anestesia y necesidad de ampliar el procedimiento.","Tratamiento médico y vigilancia.","PATRICIA ROSAS DE PALENCIA","MADRE","DEMO-0004","LIC. ADRIANA COBOS","hoy-39","@hos_admisiones:S4"],
["S5","@hos_pacientes:5","@@med_procedimientos:79.36","REDUCCIÓN ABIERTA CON FIJACIÓN INTERNA DE FRACTURA","QUIRÚRGICO","@hos_medicos:5","Sangrado, infección, reacción a la anestesia y necesidad de ampliar el procedimiento.","Tratamiento médico y vigilancia.","MARGARITA SOLARES VEGA","PACIENTE","DEMO-0005","LIC. ADRIANA COBOS","hoy-22","@hos_admisiones:S5"],
["S6","@hos_pacientes:6","@@med_procedimientos:51.23","COLECISTECTOMÍA LAPAROSCÓPICA","QUIRÚRGICO","@hos_medicos:2","Sangrado, infección, reacción a la anestesia y necesidad de ampliar el procedimiento.","Tratamiento médico y vigilancia.","FERNANDO IBARRA LEMUS","PACIENTE","DEMO-0006","LIC. ADRIANA COBOS","hoy-15","@hos_admisiones:S6"],
["S7","@hos_pacientes:7","@@med_procedimientos:68.49","HISTERECTOMÍA ABDOMINAL","QUIRÚRGICO","@hos_medicos:4","Sangrado, infección, reacción a la anestesia y necesidad de ampliar el procedimiento.","Tratamiento médico y vigilancia.","GABRIELA TELLO ARREAGA","PACIENTE","DEMO-0007","LIC. ADRIANA COBOS","hoy-12","@hos_admisiones:S7"],
["S8","@hos_pacientes:8","@@med_procedimientos:53.49","HERNIORRAFIA UMBILICAL","QUIRÚRGICO","@hos_medicos:2","Sangrado, infección, reacción a la anestesia y necesidad de ampliar el procedimiento.","Tratamiento médico y vigilancia.","MANUEL ORDÓÑEZ PINTO","PACIENTE","DEMO-0008","LIC. ADRIANA COBOS","hoy-9","@hos_admisiones:S8"],
["O4","@hos_pacientes:12","@@med_procedimientos:74.1","CESÁREA SEGMENTARIA","QUIRÚRGICO","@hos_medicos:4","Sangrado, infección, reacción a la anestesia y necesidad de ampliar el procedimiento.","Tratamiento médico y vigilancia.","LORENA MAZARIEGOS CRUZ","PACIENTE","DEMO-0012","LIC. ADRIANA COBOS","hoy-20","@hos_admisiones:O4"],
["O6","@hos_pacientes:14","@@med_procedimientos:74.1","CESÁREA SEGMENTARIA","QUIRÚRGICO","@hos_medicos:4","Sangrado, infección, reacción a la anestesia y necesidad de ampliar el procedimiento.","Tratamiento médico y vigilancia.","DANIELA ARGUETA MUÑOZ","PACIENTE","DEMO-0014","LIC. ADRIANA COBOS","hoy-12","@hos_admisiones:O6"],
["O8","@hos_pacientes:16","@@med_procedimientos:74.1","CESÁREA SEGMENTARIA","QUIRÚRGICO","@hos_medicos:4","Sangrado, infección, reacción a la anestesia y necesidad de ampliar el procedimiento.","Tratamiento médico y vigilancia.","XIMENA LEMUS CORADO","PACIENTE","DEMO-0016","LIC. ADRIANA COBOS","hoy-3","@hos_admisiones:O8"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_partos', 'admision_id,madre_id,fecha_hora,tipo,semanas_gestacion,gesta,para,rn_sexo,rn_peso_g,rn_talla_cm,apgar_1,apgar_5,rn_condicion,rn_paciente_id,medico_id,complicaciones,observaciones', $j$[
["1","@hos_admisiones:O1","@hos_pacientes:9","hoy-160 10:10","EUTÓCICO",39,1,1,"F",3150,50,8,9,"VIVO","@hos_pacientes:RN1","@hos_medicos:4",null,"Apego inmediato y profilaxis neonatal."],
["2","@hos_admisiones:O2","@hos_pacientes:10","hoy-110 11:55","EUTÓCICO",40,2,2,"M",3420,51,8,9,"VIVO","@hos_pacientes:RN2","@hos_medicos:4",null,"Apego inmediato y profilaxis neonatal."],
["3","@hos_admisiones:O3","@hos_pacientes:11","hoy-50 14:20","EUTÓCICO",38,1,1,"F",2980,49,9,9,"VIVO","@hos_pacientes:RN3","@hos_medicos:4",null,"Apego inmediato y profilaxis neonatal."],
["4","@hos_admisiones:O4","@hos_pacientes:12","hoy-20 17:00","CESÁREA",36,3,3,"M",2380,46,6,8,"VIVO","@hos_pacientes:RN4","@hos_medicos:4","PREMATUREZ TARDÍA","Apego inmediato y profilaxis neonatal."],
["5","@hos_admisiones:O5","@hos_pacientes:13","hoy-16 18:45","INSTRUMENTADO",39,1,1,"F",3260,50,7,9,"VIVO","@hos_pacientes:RN5","@hos_medicos:4",null,"Apego inmediato y profilaxis neonatal."],
["6","@hos_admisiones:O6","@hos_pacientes:14","hoy-12 21:10","CESÁREA",40,2,2,"M",3510,52,8,9,"VIVO","@hos_pacientes:RN6","@hos_medicos:4",null,"Apego inmediato y profilaxis neonatal."],
["7","@hos_admisiones:O7","@hos_pacientes:15","hoy-8 22:10","EUTÓCICO",36,3,3,"F",2450,47,7,8,"VIVO","@hos_pacientes:RN7","@hos_medicos:4",null,"Apego inmediato y profilaxis neonatal."],
["8","@hos_admisiones:O8","@hos_pacientes:16","hoy-3 10:55","CESÁREA",39,1,1,"M",3340,51,9,10,"VIVO","@hos_pacientes:RN8","@hos_medicos:4",null,"Apego inmediato y profilaxis neonatal."]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_defunciones', 'paciente_id,admision_id,fecha_hora,causa_directa,causa_intermedia,causa_basica_codigo,causa_basica,contribuyentes,menos_48h,necropsia,medico_id,certificado', $j$[
["1","@hos_pacientes:17","@hos_admisiones:D1","hoy-224 08:30","CHOQUE SÉPTICO","INSUFICIENCIA RESPIRATORIA AGUDA","J18.9","NEUMONÍA, NO ESPECIFICADA","HIPERTENSIÓN ARTERIAL",false,false,"@hos_medicos:7","DEMO-CD1"],
["2","@hos_pacientes:18","@hos_admisiones:D2","hoy-198 15:15","CHOQUE CARDIOGÉNICO","ARRITMIA VENTRICULAR","I21.9","INFARTO AGUDO DE MIOCARDIO","DIABETES MELLITUS TIPO 2",true,false,"@hos_medicos:7","DEMO-CD2"],
["3","@hos_pacientes:19","@hos_admisiones:D3","hoy-165 11:45","EDEMA AGUDO DE PULMÓN","INSUFICIENCIA CARDÍACA","I11.0","ENFERMEDAD CARDÍACA HIPERTENSIVA","HIPERTENSIÓN ARTERIAL",false,false,"@hos_medicos:1","DEMO-CD3"],
["4","@hos_pacientes:20","@hos_admisiones:D4","hoy-133 14:10","HIPERTENSIÓN ENDOCRANEANA","HEMORRAGIA INTRACEREBRAL","I61.9","HEMORRAGIA INTRACEREBRAL","DIABETES MELLITUS TIPO 2",false,false,"@hos_medicos:7","DEMO-CD4"],
["5","@hos_pacientes:21","@hos_admisiones:D5","hoy-105 15:15","CHOQUE HIPOVOLÉMICO","HEMORRAGIA DIGESTIVA","K25.4","ÚLCERA GÁSTRICA CON HEMORRAGIA","HIPERTENSIÓN ARTERIAL",true,true,"@hos_medicos:8","DEMO-CD5"],
["6","@hos_pacientes:22","@hos_admisiones:D6","hoy-70 10:00","FALLA ORGÁNICA MÚLTIPLE","SEPSIS","N39.0","INFECCIÓN DE VÍAS URINARIAS","DIABETES MELLITUS TIPO 2",false,false,"@hos_medicos:7","DEMO-CD6"],
["7","@hos_pacientes:23","@hos_admisiones:D7","hoy-42 11:45","ENCEFALOPATÍA HEPÁTICA","INSUFICIENCIA HEPÁTICA","K74.6","CIRROSIS HEPÁTICA","HIPERTENSIÓN ARTERIAL",false,false,"@hos_medicos:1","DEMO-CD7"],
["8","@hos_pacientes:24","@hos_admisiones:D8","hoy-7 14:10","INSUFICIENCIA RESPIRATORIA AGUDA","NEUMONÍA BILATERAL","J18.9","NEUMONÍA, NO ESPECIFICADA","DIABETES MELLITUS TIPO 2",false,false,"@hos_medicos:7","DEMO-CD8"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_triaje', 'paciente_id,nombre_provisional,llegada,prioridad,motivo,presion,frecuencia_cardiaca,temperatura,saturacion,glasgow,dolor,medico_id,atencion,destino,salida,admision_id,diagnostico', $j$[
["1","@hos_pacientes:7",null,"ahora-190m",3,"Dolor abdominal en fosa ilíaca derecha","142/90",104,37.2,97,15,7,"@hos_medicos:8","ahora-145m","HOSPITALIZACIÓN","ahora-140m","@hos_admisiones:A7","DOLOR ABDOMINAL EN FOSA ILÍACA DERECHA"],
["2","@hos_pacientes:6",null,"ahora-320m",2,"Caída de motocicleta con golpe en la cabeza","118/76",90,38.4,92,15,5,"@hos_medicos:8","ahora-312m","HOSPITALIZACIÓN","ahora-307m","@hos_admisiones:A6","CAÍDA DE MOTOCICLETA CON GOLPE EN LA CABEZA"],
["3","@hos_pacientes:13",null,"ahora-35m",4,"Cefalea y malestar general","96/60",118,36.9,97,15,8,null,null,null,null,null,null],
["4",null,"DESCONOCIDO 1","ahora-18m",3,"Paciente no identificado con mareo en la vía pública","110/70",82,36.7,97,15,3,null,null,null,null,null,null],
["5","@hos_pacientes:5",null,"hoy-4 06:50",1,"Dificultad respiratoria súbita","142/90",104,37.2,84,12,7,"@hos_medicos:8","hoy-4 06:51","HOSPITALIZACIÓN","hoy-4 07:51","@hos_admisiones:A5","DIFICULTAD RESPIRATORIA SÚBITA"],
["6","@hos_pacientes:4",null,"hoy-2 19:20",2,"Crisis de asma","118/76",90,38.4,92,15,5,"@hos_medicos:8","hoy-2 19:29","HOSPITALIZACIÓN","hoy-2 20:29","@hos_admisiones:A4","CRISIS DE ASMA"],
["7","@hos_pacientes:1",null,"hoy-3 08:10",3,"Glucosa elevada y deshidratación","96/60",118,36.9,97,15,8,"@hos_medicos:8","hoy-3 08:50","HOSPITALIZACIÓN","hoy-3 09:50","@hos_admisiones:A1","GLUCOSA ELEVADA Y DESHIDRATACIÓN"],
["8","@hos_pacientes:11",null,"hoy-1 21:15",4,"Vómitos","110/70",82,36.7,97,15,3,"@hos_medicos:8","hoy-1 22:25","ALTA","hoy-1 23:25",null,"VÓMITOS"],
["9","@hos_pacientes:14",null,"hoy-5 10:30",5,"Dolor de garganta","142/90",104,37.2,97,15,7,"@hos_medicos:8","hoy-5 13:00","ALTA","hoy-5 14:00",null,"DOLOR DE GARGANTA"],
["10","@hos_pacientes:24",null,"hoy-13 20:30",2,"Fiebre, tos y desorientación","118/76",90,38.4,92,15,5,"@hos_medicos:8","hoy-13 20:42","HOSPITALIZACIÓN","hoy-13 21:42","@hos_admisiones:D8","FIEBRE, TOS Y DESORIENTACIÓN"],
["11","@hos_pacientes:5",null,"hoy-22 09:55",2,"Caída con deformidad de cadera","96/60",118,36.9,92,15,8,"@hos_medicos:8","hoy-22 10:04","CIRUGÍA","hoy-22 11:04","@hos_admisiones:S5","CAÍDA CON DEFORMIDAD DE CADERA"],
["12","@hos_pacientes:7",null,"hoy-12 10:20",3,"Sangrado uterino abundante","110/70",82,36.7,97,15,3,"@hos_medicos:8","hoy-12 11:15","CIRUGÍA","hoy-12 12:15","@hos_admisiones:S7","SANGRADO UTERINO ABUNDANTE"],
["13","@hos_pacientes:9",null,"hoy-9 13:00",4,"Esguince de tobillo","142/90",104,37.2,97,15,7,"@hos_medicos:8","hoy-9 14:35","ALTA","hoy-9 15:35",null,"ESGUINCE DE TOBILLO"],
["14","@hos_pacientes:16",null,"hoy-18 23:05",3,"Reacción alérgica","118/76",90,38.4,97,15,5,"@hos_medicos:8","hoy-18 23:40","OBSERVACIÓN","hoy-17 00:40",null,"REACCIÓN ALÉRGICA"],
["15","@hos_pacientes:2",null,"hoy-25 11:45",5,"Control de presión","96/60",118,36.9,97,15,8,"@hos_medicos:8","hoy-25 16:25","FUGA","hoy-25 17:25",null,"CONTROL DE PRESIÓN"],
["16","@hos_pacientes:21",null,"hoy-106 08:55",1,"Vómito con sangre","110/70",82,36.7,84,12,3,"@hos_medicos:8","hoy-106 08:56","FALLECIDO","hoy-106 09:56","@hos_admisiones:D5","VÓMITO CON SANGRE"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_citas', 'paciente_id,medico_id,fecha,hora,duracion_min,motivo,estado', $j$[
["1","@hos_pacientes:1","@hos_medicos:1","hoy-14","08:00",30,"CONTROL POSOPERATORIO","ATENDIDA"],
["2","@hos_pacientes:4","@hos_medicos:2","hoy-11","09:00",30,"REVISIÓN DE EXÁMENES","ATENDIDA"],
["3","@hos_pacientes:7","@hos_medicos:3","hoy-10","10:30",30,"EVALUACIÓN PREQUIRÚRGICA","NO ASISTIÓ"],
["4","@hos_pacientes:10","@hos_medicos:4","hoy-7","14:00",30,"CONTROL DE PRESIÓN","ATENDIDA"],
["5","@hos_pacientes:13","@hos_medicos:5","hoy-5","15:30",30,"CONTROL POSOPERATORIO","ATENDIDA"],
["6","@hos_pacientes:16","@hos_medicos:6","hoy-4","08:00",30,"REVISIÓN DE EXÁMENES","CANCELADA"],
["7","@hos_pacientes:3","@hos_medicos:7","hoy-2","09:00",30,"EVALUACIÓN PREQUIRÚRGICA","ATENDIDA"],
["8","@hos_pacientes:6","@hos_medicos:8","hoy-1","10:30",30,"CONTROL DE PRESIÓN","ATENDIDA"],
["9","@hos_pacientes:9","@hos_medicos:1","hoy","14:00",30,"CONTROL POSOPERATORIO","CONFIRMADA"],
["10","@hos_pacientes:12","@hos_medicos:2","hoy","15:30",30,"REVISIÓN DE EXÁMENES","CONFIRMADA"],
["11","@hos_pacientes:15","@hos_medicos:3","hoy","08:00",30,"EVALUACIÓN PREQUIRÚRGICA","PROGRAMADA"],
["12","@hos_pacientes:2","@hos_medicos:4","hoy+1","09:00",30,"CONTROL DE PRESIÓN","CONFIRMADA"],
["13","@hos_pacientes:5","@hos_medicos:5","hoy+1","10:30",30,"CONTROL POSOPERATORIO","PROGRAMADA"],
["14","@hos_pacientes:8","@hos_medicos:6","hoy+2","14:00",30,"REVISIÓN DE EXÁMENES","PROGRAMADA"],
["15","@hos_pacientes:11","@hos_medicos:7","hoy+3","15:30",30,"EVALUACIÓN PREQUIRÚRGICA","PROGRAMADA"],
["16","@hos_pacientes:14","@hos_medicos:8","hoy+5","08:00",30,"CONTROL DE PRESIÓN","PROGRAMADA"]
]$j$);
commit;
select orden, resultado, detalle from (
  select 1 as orden, 'Hospital: parte 4 de 5' as resultado, case when count(*) = 0 then 'Sin problemas' else count(*) || ' filas no entraron: copia esta tabla y envíala' end as detalle from public.salud_demo_avisos where script = '637 parte 4'
  union all (select 2, 'PROBLEMA · ' || tabla || ' ' || clave, detalle from public.salud_demo_avisos where script = '637 parte 4' order by id limit 40)
  union all (select 3, tabla, count(*) || ' registros' from public.salud_demo where tabla <> 'parte' group by tabla)) x order by orden, resultado;
