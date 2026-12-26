-- 637 · Hospital: datos de EJEMPLO para la empresa 1-01 (organización 1, localidad 1). PARTE 3 DE 5.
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

select pg_temp.sd_parte('637', 3, 5);
select pg_temp.sd_cargar('HOSPITAL', 'hos_cargos', 'admision_id,fecha,tipo,descripcion,medico_id,cantidad,precio,origen,producto_id,movimiento_id', $j$[
["S1-18","@hos_admisiones:S1","hoy-132","MEDICAMENTO","FENTANILO 0.5 MG/10 ML AMPOLLA · SALUD-DEMO-14 · lote L114","@hos_medicos:2",2,95,"FARMACIA","@productos:14","@inventario_movimientos:S1-18"],
["S2-18","@hos_admisiones:S2","hoy-97","MEDICAMENTO","MORFINA 10 MG/ML AMPOLLA · SALUD-DEMO-13 · lote L113","@hos_medicos:2",2,75,"FARMACIA","@productos:13","@inventario_movimientos:S2-18"],
["S3-16","@hos_admisiones:S3","hoy-65","MEDICAMENTO","DIAZEPAM 10 MG/2 ML AMPOLLA · SALUD-DEMO-09 · lote L109","@hos_medicos:2",2,25,"FARMACIA","@productos:9","@inventario_movimientos:S3-16"],
["S4-20","@hos_admisiones:S4","hoy-37","MEDICAMENTO","FENTANILO 0.5 MG/10 ML AMPOLLA · SALUD-DEMO-14 · lote L114","@hos_medicos:5",2,95,"FARMACIA","@productos:14","@inventario_movimientos:S4-20"],
["S5-25","@hos_admisiones:S5","hoy-19","MEDICAMENTO","MORFINA 10 MG/ML AMPOLLA · SALUD-DEMO-13 · lote L113","@hos_medicos:5",2,75,"FARMACIA","@productos:13","@inventario_movimientos:S5-25"],
["S6-11","@hos_admisiones:S6","hoy-16","MEDICAMENTO","FENTANILO 0.5 MG/10 ML AMPOLLA · SALUD-DEMO-14 · lote L114","@hos_medicos:2",2,95,"FARMACIA","@productos:14","@inventario_movimientos:S6-11"],
["S7-22","@hos_admisiones:S7","hoy-9","MEDICAMENTO","MEPERIDINA 100 MG/2 ML AMPOLLA · SALUD-DEMO-15 · lote L115","@hos_medicos:4",2,70,"FARMACIA","@productos:15","@inventario_movimientos:S7-22"],
["S8-9","@hos_admisiones:S8","hoy-8","MEDICAMENTO","DIAZEPAM 10 MG/2 ML AMPOLLA · SALUD-DEMO-09 · lote L109","@hos_medicos:2",2,25,"FARMACIA","@productos:9","@inventario_movimientos:S8-9"],
["O4-17","@hos_admisiones:O4","hoy-20","MEDICAMENTO","FENTANILO 0.5 MG/10 ML AMPOLLA · SALUD-DEMO-14 · lote L114","@hos_medicos:4",2,95,"FARMACIA","@productos:14","@inventario_movimientos:O4-17"],
["O6-17","@hos_admisiones:O6","hoy-12","MEDICAMENTO","EFEDRINA 60 MG/ML AMPOLLA · SALUD-DEMO-16 · lote L116","@hos_medicos:4",2,50,"FARMACIA","@productos:16","@inventario_movimientos:O6-17"],
["O8-15","@hos_admisiones:O8","hoy-2","MEDICAMENTO","EFEDRINA 60 MG/ML AMPOLLA · SALUD-DEMO-16 · lote L116","@hos_medicos:4",2,50,"FARMACIA","@productos:16","@inventario_movimientos:O8-15"],
["D1-26","@hos_admisiones:D1","hoy-225","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA · SALUD-DEMO-10 · lote L110","@hos_medicos:7",3,55,"FARMACIA","@productos:10","@inventario_movimientos:D1-26"],
["D1-27","@hos_admisiones:D1","hoy-228","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA · SALUD-DEMO-10 · lote L110","@hos_medicos:7",2,55,"FARMACIA","@productos:10","@inventario_movimientos:D1-27"],
["D2-12","@hos_admisiones:D2","hoy-199","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA · SALUD-DEMO-10 · lote L110","@hos_medicos:7",3,55,"FARMACIA","@productos:10","@inventario_movimientos:D2-12"],
["D2-13","@hos_admisiones:D2","hoy-199","MEDICAMENTO","MORFINA 10 MG/ML AMPOLLA · SALUD-DEMO-13 · lote L113","@hos_medicos:7",1,75,"FARMACIA","@productos:13","@inventario_movimientos:D2-13"],
["D3-20","@hos_admisiones:D3","hoy-167","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA · SALUD-DEMO-10 · lote L110","@hos_medicos:1",3,55,"FARMACIA","@productos:10","@inventario_movimientos:D3-20"],
["D3-21","@hos_admisiones:D3","hoy-166","MEDICAMENTO","DIAZEPAM 10 MG/2 ML AMPOLLA · SALUD-DEMO-09 · lote L109","@hos_medicos:1",2,25,"FARMACIA","@productos:9","@inventario_movimientos:D3-21"],
["D4-34","@hos_admisiones:D4","hoy-136","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA · SALUD-DEMO-10 · lote L110","@hos_medicos:7",3,55,"FARMACIA","@productos:10","@inventario_movimientos:D4-34"],
["D4-35","@hos_admisiones:D4","hoy-135","MEDICAMENTO","FENOBARBITAL 200 MG AMPOLLA · SALUD-DEMO-11 · lote L111","@hos_medicos:7",2,48,"FARMACIA","@productos:11","@inventario_movimientos:D4-35"],
["D5-10","@hos_admisiones:D5","hoy-106","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA · SALUD-DEMO-10 · lote L110","@hos_medicos:8",3,55,"FARMACIA","@productos:10","@inventario_movimientos:D5-10"],
["D5-11","@hos_admisiones:D5","hoy-106","MEDICAMENTO","EFEDRINA 60 MG/ML AMPOLLA · SALUD-DEMO-16 · lote L116","@hos_medicos:8",1,50,"FARMACIA","@productos:16","@inventario_movimientos:D5-11"],
["D6-30","@hos_admisiones:D6","hoy-72","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA · SALUD-DEMO-10 · lote L110","@hos_medicos:7",3,55,"FARMACIA","@productos:10","@inventario_movimientos:D6-30"],
["D6-31","@hos_admisiones:D6","hoy-71","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA · SALUD-DEMO-10 · lote L110","@hos_medicos:7",2,55,"FARMACIA","@productos:10","@inventario_movimientos:D6-31"],
["D7-18","@hos_admisiones:D7","hoy-43","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA · SALUD-DEMO-10 · lote L110","@hos_medicos:1",3,55,"FARMACIA","@productos:10","@inventario_movimientos:D7-18"],
["D7-19","@hos_admisiones:D7","hoy-46","MEDICAMENTO","CLONAZEPAM 1 MG/ML AMPOLLA · SALUD-DEMO-12 · lote L112","@hos_medicos:1",2,40,"FARMACIA","@productos:12","@inventario_movimientos:D7-19"],
["D8-34","@hos_admisiones:D8","hoy-10","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA · SALUD-DEMO-10 · lote L110","@hos_medicos:7",3,55,"FARMACIA","@productos:10","@inventario_movimientos:D8-34"],
["D8-35","@hos_admisiones:D8","hoy-9","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA · SALUD-DEMO-10 · lote L110","@hos_medicos:7",2,55,"FARMACIA","@productos:10","@inventario_movimientos:D8-35"],
["A1-14","@hos_admisiones:A1","hoy-3","MEDICAMENTO","DIAZEPAM 10 MG/2 ML AMPOLLA · SALUD-DEMO-09 · lote L109","@hos_medicos:1",2,25,"FARMACIA","@productos:9","@inventario_movimientos:A1-14"],
["A2-12","@hos_admisiones:A2","hoy-1","MEDICAMENTO","MEPERIDINA 100 MG/2 ML AMPOLLA · SALUD-DEMO-15 · lote L115","@hos_medicos:2",2,70,"FARMACIA","@productos:15","@inventario_movimientos:A2-12"],
["A3-10","@hos_admisiones:A3","hoy-1","MEDICAMENTO","CLONAZEPAM 1 MG/ML AMPOLLA · SALUD-DEMO-12 · lote L112","@hos_medicos:1",2,40,"FARMACIA","@productos:12","@inventario_movimientos:A3-10"],
["A4-12","@hos_admisiones:A4","hoy-1","MEDICAMENTO","FENOBARBITAL 200 MG AMPOLLA · SALUD-DEMO-11 · lote L111","@hos_medicos:3",2,48,"FARMACIA","@productos:11","@inventario_movimientos:A4-12"],
["A5-20","@hos_admisiones:A5","hoy-1","MEDICAMENTO","MORFINA 10 MG/ML AMPOLLA · SALUD-DEMO-13 · lote L113","@hos_medicos:7",2,75,"FARMACIA","@productos:13","@inventario_movimientos:A5-20"],
["A6-9","@hos_admisiones:A6","hoy","MEDICAMENTO","CLONAZEPAM 1 MG/ML AMPOLLA · SALUD-DEMO-12 · lote L112","@hos_medicos:8",2,40,"FARMACIA","@productos:12","@inventario_movimientos:A6-9"],
["A7-9","@hos_admisiones:A7","hoy","MEDICAMENTO","MEPERIDINA 100 MG/2 ML AMPOLLA · SALUD-DEMO-15 · lote L115","@hos_medicos:8",2,70,"FARMACIA","@productos:15","@inventario_movimientos:A7-9"],
["A8-7","@hos_admisiones:A8","hoy","MEDICAMENTO","DIAZEPAM 10 MG/2 ML AMPOLLA · SALUD-DEMO-09 · lote L109","@hos_medicos:2",2,25,"FARMACIA","@productos:9","@inventario_movimientos:A8-7"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_cargos', 'admision_id,fecha,servicio_id,tipo,descripcion,medico_id,cantidad,precio,origen', $j$[
["O8-5","@hos_admisiones:O8","hoy-3","@hos_servicios:6","HONORARIO","ATENCIÓN DEL RECIÉN NACIDO","@hos_medicos:3",1,1200,"MANUAL"],
["O8-9","@hos_admisiones:O8","hoy-3","@@hos_servicios:QX-02","HONORARIO","HONORARIO DE CIRUJANO (CESÁREA SEGMENTARIA)","@hos_medicos:4",1,6500,"MANUAL"],
["O8-10","@hos_admisiones:O8","hoy-3","@@hos_servicios:QX-03","HONORARIO","HONORARIO DE ANESTESIÓLOGO","@hos_medicos:6",1,2600,"MANUAL"],
["A1-7","@hos_admisiones:A1","hoy-1","@hos_servicios:7","HONORARIO","VISITA MÉDICA HOSPITALARIA (3 DÍAS)","@hos_medicos:1",3,400,"MANUAL"],
["A2-5","@hos_admisiones:A2","hoy-1","@hos_servicios:7","HONORARIO","VISITA MÉDICA HOSPITALARIA (2 DÍAS)","@hos_medicos:2",2,400,"MANUAL"],
["A3-3","@hos_admisiones:A3","hoy-1","@hos_servicios:7","HONORARIO","VISITA MÉDICA HOSPITALARIA (1 DÍAS)","@hos_medicos:1",1,400,"MANUAL"],
["A4-5","@hos_admisiones:A4","hoy-1","@hos_servicios:7","HONORARIO","VISITA MÉDICA HOSPITALARIA (2 DÍAS)","@hos_medicos:3",2,400,"MANUAL"],
["A5-13","@hos_admisiones:A5","hoy-1","@hos_servicios:7","HONORARIO","VISITA MÉDICA HOSPITALARIA (4 DÍAS)","@hos_medicos:7",4,700,"MANUAL"],
["A6-2","@hos_admisiones:A6","hoy","@@hos_servicios:CON-02","HONORARIO","EVALUACIÓN MÉDICA DE EMERGENCIA","@hos_medicos:8",1,500,"MANUAL"],
["A7-2","@hos_admisiones:A7","hoy","@@hos_servicios:CON-02","HONORARIO","EVALUACIÓN MÉDICA DE EMERGENCIA","@hos_medicos:8",1,500,"MANUAL"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_ordenes', 'admision_id,fecha,medico_id,tipo,descripcion,servicio_id,cantidad,indicaciones,estado,atendida_por,atendida_en,cargo_id', $j$[
["S1-12","@hos_admisiones:S1","hoy-132 08:15","@hos_medicos:2","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-132 08:45","@hos_cargos:S1-12"],
["S1-13","@hos_admisiones:S1","hoy-132 08:15","@hos_medicos:2","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-132 08:45","@hos_cargos:S1-13"],
["S1-14","@hos_admisiones:S1","hoy-132 08:15","@hos_medicos:2","IMAGENOLOGÍA","RAYOS X","@@hos_servicios:IMG-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-132 08:45","@hos_cargos:S1-14"],
["S2-12","@hos_admisiones:S2","hoy-97 10:00","@hos_medicos:2","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-97 10:30","@hos_cargos:S2-12"],
["S2-13","@hos_admisiones:S2","hoy-97 10:00","@hos_medicos:2","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-97 10:30","@hos_cargos:S2-13"],
["S2-14","@hos_admisiones:S2","hoy-97 10:00","@hos_medicos:2","IMAGENOLOGÍA","ULTRASONIDO","@@hos_servicios:IMG-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-97 10:30","@hos_cargos:S2-14"],
["S3-10","@hos_admisiones:S3","hoy-66 12:25","@hos_medicos:2","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-66 12:55","@hos_cargos:S3-10"],
["S3-11","@hos_admisiones:S3","hoy-66 12:25","@hos_medicos:2","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-66 12:55","@hos_cargos:S3-11"],
["S3-12","@hos_admisiones:S3","hoy-66 12:25","@hos_medicos:2","IMAGENOLOGÍA","RAYOS X","@@hos_servicios:IMG-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-66 12:55","@hos_cargos:S3-12"],
["S4-14","@hos_admisiones:S4","hoy-40 15:05","@hos_medicos:5","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-40 15:35","@hos_cargos:S4-14"],
["S4-15","@hos_admisiones:S4","hoy-40 15:05","@hos_medicos:5","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-40 15:35","@hos_cargos:S4-15"],
["S4-16","@hos_admisiones:S4","hoy-40 15:05","@hos_medicos:5","IMAGENOLOGÍA","RAYOS X","@@hos_servicios:IMG-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-40 15:35","@hos_cargos:S4-16"],
["S5-19","@hos_admisiones:S5","hoy-22 11:25","@hos_medicos:5","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-22 11:55","@hos_cargos:S5-19"],
["S5-20","@hos_admisiones:S5","hoy-22 11:25","@hos_medicos:5","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-22 11:55","@hos_cargos:S5-20"],
["S5-21","@hos_admisiones:S5","hoy-22 11:25","@hos_medicos:5","IMAGENOLOGÍA","TOMOGRAFÍA","@@hos_servicios:IMG-03",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-22 11:55","@hos_cargos:S5-21"],
["S7-16","@hos_admisiones:S7","hoy-12 12:10","@hos_medicos:4","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-12 12:40","@hos_cargos:S7-16"],
["S7-17","@hos_admisiones:S7","hoy-12 12:10","@hos_medicos:4","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-12 12:40","@hos_cargos:S7-17"],
["S7-18","@hos_admisiones:S7","hoy-12 12:10","@hos_medicos:4","IMAGENOLOGÍA","ULTRASONIDO","@@hos_servicios:IMG-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-12 12:40","@hos_cargos:S7-18"],
["O1-8","@hos_admisiones:O1","hoy-160 08:15","@hos_medicos:4","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-160 08:45","@hos_cargos:O1-8"],
["O2-8","@hos_admisiones:O2","hoy-110 10:00","@hos_medicos:4","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-110 10:30","@hos_cargos:O2-8"],
["O3-8","@hos_admisiones:O3","hoy-50 12:25","@hos_medicos:4","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-50 12:55","@hos_cargos:O3-8"],
["O4-13","@hos_admisiones:O4","hoy-20 15:05","@hos_medicos:4","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-20 15:35","@hos_cargos:O4-13"],
["O5-8","@hos_admisiones:O5","hoy-16 16:50","@hos_medicos:4","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-16 17:20","@hos_cargos:O5-8"],
["O6-13","@hos_admisiones:O6","hoy-12 19:15","@hos_medicos:4","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-12 19:45","@hos_cargos:O6-13"],
["O7-8","@hos_admisiones:O7","hoy-8 20:55","@hos_medicos:4","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-8 21:25","@hos_cargos:O7-8"],
["O8-11","@hos_admisiones:O8","hoy-3 09:00","@hos_medicos:4","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-3 09:30","@hos_cargos:O8-11"],
["D1-20","@hos_admisiones:D1","hoy-228 08:15","@hos_medicos:7","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-228 08:45","@hos_cargos:D1-20"],
["D1-21","@hos_admisiones:D1","hoy-228 08:15","@hos_medicos:7","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-228 08:45","@hos_cargos:D1-21"],
["D1-22","@hos_admisiones:D1","hoy-228 08:15","@hos_medicos:7","IMAGENOLOGÍA","RAYOS X","@@hos_servicios:IMG-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-228 08:45","@hos_cargos:D1-22"],
["D2-6","@hos_admisiones:D2","hoy-199 10:05","@hos_medicos:7","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-199 10:35","@hos_cargos:D2-6"],
["D2-7","@hos_admisiones:D2","hoy-199 10:05","@hos_medicos:7","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-199 10:35","@hos_cargos:D2-7"],
["D2-8","@hos_admisiones:D2","hoy-199 10:05","@hos_medicos:7","IMAGENOLOGÍA","TOMOGRAFÍA","@@hos_servicios:IMG-03",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-199 10:35","@hos_cargos:D2-8"],
["D3-14","@hos_admisiones:D3","hoy-170 12:25","@hos_medicos:1","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-170 12:55","@hos_cargos:D3-14"],
["D3-15","@hos_admisiones:D3","hoy-170 12:25","@hos_medicos:1","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-170 12:55","@hos_cargos:D3-15"],
["D3-16","@hos_admisiones:D3","hoy-170 12:25","@hos_medicos:1","IMAGENOLOGÍA","RAYOS X","@@hos_servicios:IMG-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-170 12:55","@hos_cargos:D3-16"],
["D4-28","@hos_admisiones:D4","hoy-139 15:05","@hos_medicos:7","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-139 15:35","@hos_cargos:D4-28"],
["D4-29","@hos_admisiones:D4","hoy-139 15:05","@hos_medicos:7","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-139 15:35","@hos_cargos:D4-29"],
["D4-30","@hos_admisiones:D4","hoy-139 15:05","@hos_medicos:7","IMAGENOLOGÍA","TOMOGRAFÍA","@@hos_servicios:IMG-03",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-139 15:35","@hos_cargos:D4-30"],
["D5-4","@hos_admisiones:D5","hoy-106 10:05","@hos_medicos:8","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-106 10:35","@hos_cargos:D5-4"],
["D5-5","@hos_admisiones:D5","hoy-106 10:05","@hos_medicos:8","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-106 10:35","@hos_cargos:D5-5"],
["D5-6","@hos_admisiones:D5","hoy-106 10:05","@hos_medicos:8","IMAGENOLOGÍA","RAYOS X","@@hos_servicios:IMG-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-106 10:35","@hos_cargos:D5-6"],
["D6-24","@hos_admisiones:D6","hoy-75 19:15","@hos_medicos:7","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-75 19:45","@hos_cargos:D6-24"],
["D6-25","@hos_admisiones:D6","hoy-75 19:15","@hos_medicos:7","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-75 19:45","@hos_cargos:D6-25"],
["D6-26","@hos_admisiones:D6","hoy-75 19:15","@hos_medicos:7","IMAGENOLOGÍA","RAYOS X","@@hos_servicios:IMG-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-75 19:45","@hos_cargos:D6-26"],
["D7-12","@hos_admisiones:D7","hoy-46 20:55","@hos_medicos:1","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-46 21:25","@hos_cargos:D7-12"],
["D7-13","@hos_admisiones:D7","hoy-46 20:55","@hos_medicos:1","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-46 21:25","@hos_cargos:D7-13"],
["D7-14","@hos_admisiones:D7","hoy-46 20:55","@hos_medicos:1","IMAGENOLOGÍA","RAYOS X","@@hos_servicios:IMG-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-46 21:25","@hos_cargos:D7-14"],
["D8-28","@hos_admisiones:D8","hoy-13 22:45","@hos_medicos:7","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-13 23:15","@hos_cargos:D8-28"],
["D8-29","@hos_admisiones:D8","hoy-13 22:45","@hos_medicos:7","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-13 23:15","@hos_cargos:D8-29"],
["D8-30","@hos_admisiones:D8","hoy-13 22:45","@hos_medicos:7","IMAGENOLOGÍA","RAYOS X","@@hos_servicios:IMG-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-13 23:15","@hos_cargos:D8-30"],
["A1-8","@hos_admisiones:A1","hoy-3 10:00","@hos_medicos:1","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-3 10:30","@hos_cargos:A1-8"],
["A1-9","@hos_admisiones:A1","hoy-3 10:00","@hos_medicos:1","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-3 10:30","@hos_cargos:A1-9"],
["A1-10","@hos_admisiones:A1","hoy-3 10:00","@hos_medicos:1","IMAGENOLOGÍA","RAYOS X","@@hos_servicios:IMG-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-3 10:30","@hos_cargos:A1-10"],
["A2-6","@hos_admisiones:A2","hoy-2 10:00","@hos_medicos:2","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-2 10:30","@hos_cargos:A2-6"],
["A2-7","@hos_admisiones:A2","hoy-2 10:00","@hos_medicos:2","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-2 10:30","@hos_cargos:A2-7"],
["A2-8","@hos_admisiones:A2","hoy-2 10:00","@hos_medicos:2","IMAGENOLOGÍA","ULTRASONIDO","@@hos_servicios:IMG-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-2 10:30","@hos_cargos:A2-8"],
["A3-4","@hos_admisiones:A3","hoy-1 12:25","@hos_medicos:1","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-1 12:55","@hos_cargos:A3-4"],
["A3-5","@hos_admisiones:A3","hoy-1 12:25","@hos_medicos:1","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-1 12:55","@hos_cargos:A3-5"],
["A3-6","@hos_admisiones:A3","hoy-1 12:25","@hos_medicos:1","IMAGENOLOGÍA","RAYOS X","@@hos_servicios:IMG-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-1 12:55","@hos_cargos:A3-6"],
["A4-6","@hos_admisiones:A4","hoy-2 20:35","@hos_medicos:3","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-2 21:05","@hos_cargos:A4-6"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_ordenes', 'admision_id,fecha,medico_id,tipo,descripcion,servicio_id,cantidad,indicaciones,estado,atendida_por,atendida_en,cargo_id', $j$[
["A4-7","@hos_admisiones:A4","hoy-2 20:35","@hos_medicos:3","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-2 21:05","@hos_cargos:A4-7"],
["A4-8","@hos_admisiones:A4","hoy-2 20:35","@hos_medicos:3","IMAGENOLOGÍA","RAYOS X","@@hos_servicios:IMG-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-2 21:05","@hos_cargos:A4-8"],
["A5-14","@hos_admisiones:A5","hoy-4 07:55","@hos_medicos:7","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-4 08:25","@hos_cargos:A5-14"],
["A5-15","@hos_admisiones:A5","hoy-4 07:55","@hos_medicos:7","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-4 08:25","@hos_cargos:A5-15"],
["A5-16","@hos_admisiones:A5","hoy-4 07:55","@hos_medicos:7","IMAGENOLOGÍA","TOMOGRAFÍA","@@hos_servicios:IMG-03",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","hoy-4 08:25","@hos_cargos:A5-16"],
["A6-3","@hos_admisiones:A6","ahora-150m","@hos_medicos:8","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","ahora-120m","@hos_cargos:A6-3"],
["A6-4","@hos_admisiones:A6","ahora-150m","@hos_medicos:8","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","ahora-120m","@hos_cargos:A6-4"],
["A6-5","@hos_admisiones:A6","ahora-150m","@hos_medicos:8","IMAGENOLOGÍA","TOMOGRAFÍA","@@hos_servicios:IMG-03",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","ahora-120m","@hos_cargos:A6-5"],
["A7-3","@hos_admisiones:A7","ahora-150m","@hos_medicos:8","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","ahora-120m","@hos_cargos:A7-3"],
["A7-4","@hos_admisiones:A7","ahora-150m","@hos_medicos:8","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","ahora-120m","@hos_cargos:A7-4"],
["A7-5","@hos_admisiones:A7","ahora-150m","@hos_medicos:8","IMAGENOLOGÍA","ULTRASONIDO","@@hos_servicios:IMG-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","ahora-120m","@hos_cargos:A7-5"],
["A8-1","@hos_admisiones:A8","ahora-150m","@hos_medicos:2","LABORATORIO","HEMATOLOGÍA COMPLETA","@@hos_servicios:LAB-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","ahora-120m","@hos_cargos:A8-1"],
["A8-2","@hos_admisiones:A8","ahora-150m","@hos_medicos:2","LABORATORIO","QUÍMICA SANGUÍNEA","@@hos_servicios:LAB-02",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","ahora-120m","@hos_cargos:A8-2"],
["A8-3","@hos_admisiones:A8","ahora-150m","@hos_medicos:2","IMAGENOLOGÍA","RAYOS X","@@hos_servicios:IMG-01",1,"URGENTE","REALIZADA","SERVICIOS DE APOYO","ahora-120m","@hos_cargos:A8-3"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_ordenes', 'admision_id,fecha,medico_id,tipo,descripcion,producto_id,cantidad,indicaciones,estado,atendida_por,atendida_en,cargo_id', $j$[
["S1-15","@hos_admisiones:S1","hoy-132 08:15","@hos_medicos:2","MEDICAMENTO","CEFTRIAXONA 1 G FRASCO AMPOLLA","@productos:1",6,"1 G CADA 12 H","DESPACHADA","FARMACIA","hoy-132 08:45","@hos_cargos:S1-15"],
["S1-16","@hos_admisiones:S1","hoy-131 08:10","@hos_medicos:2","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",8,"30 MG CADA 8 H","DESPACHADA","FARMACIA","hoy-131 08:40","@hos_cargos:S1-16"],
["S1-17","@hos_admisiones:S1","hoy-130 08:10","@hos_medicos:2","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",6,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-130 08:40","@hos_cargos:S1-17"],
["S1-18","@hos_admisiones:S1","hoy-132 08:15","@hos_medicos:2","MEDICAMENTO","FENTANILO 0.5 MG/10 ML AMPOLLA","@productos:14",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-132 08:45","@hos_cargos:S1-18"],
["S1-19","@hos_admisiones:S1","hoy-131 08:10","@hos_medicos:2","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-131 08:40","@hos_cargos:S1-19"],
["S2-15","@hos_admisiones:S2","hoy-97 10:00","@hos_medicos:2","MEDICAMENTO","CEFTRIAXONA 1 G FRASCO AMPOLLA","@productos:1",6,"1 G CADA 12 H","DESPACHADA","FARMACIA","hoy-97 10:30","@hos_cargos:S2-15"],
["S2-16","@hos_admisiones:S2","hoy-96 08:10","@hos_medicos:2","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",8,"30 MG CADA 8 H","DESPACHADA","FARMACIA","hoy-96 08:40","@hos_cargos:S2-16"],
["S2-17","@hos_admisiones:S2","hoy-95 08:10","@hos_medicos:2","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",6,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-95 08:40","@hos_cargos:S2-17"],
["S2-18","@hos_admisiones:S2","hoy-97 10:00","@hos_medicos:2","MEDICAMENTO","MORFINA 10 MG/ML AMPOLLA","@productos:13",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-97 10:30","@hos_cargos:S2-18"],
["S2-19","@hos_admisiones:S2","hoy-96 08:10","@hos_medicos:2","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-96 08:40","@hos_cargos:S2-19"],
["S3-13","@hos_admisiones:S3","hoy-66 12:25","@hos_medicos:2","MEDICAMENTO","CEFTRIAXONA 1 G FRASCO AMPOLLA","@productos:1",6,"1 G CADA 12 H","DESPACHADA","FARMACIA","hoy-66 12:55","@hos_cargos:S3-13"],
["S3-14","@hos_admisiones:S3","hoy-65 08:10","@hos_medicos:2","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",8,"30 MG CADA 8 H","DESPACHADA","FARMACIA","hoy-65 08:40","@hos_cargos:S3-14"],
["S3-15","@hos_admisiones:S3","hoy-66 12:25","@hos_medicos:2","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",6,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-66 12:55","@hos_cargos:S3-15"],
["S3-16","@hos_admisiones:S3","hoy-65 08:10","@hos_medicos:2","MEDICAMENTO","DIAZEPAM 10 MG/2 ML AMPOLLA","@productos:9",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-65 08:40","@hos_cargos:S3-16"],
["S3-17","@hos_admisiones:S3","hoy-66 12:25","@hos_medicos:2","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-66 12:55","@hos_cargos:S3-17"],
["S4-17","@hos_admisiones:S4","hoy-40 15:05","@hos_medicos:5","MEDICAMENTO","CEFTRIAXONA 1 G FRASCO AMPOLLA","@productos:1",6,"1 G CADA 12 H","DESPACHADA","FARMACIA","hoy-40 15:35","@hos_cargos:S4-17"],
["S4-18","@hos_admisiones:S4","hoy-39 08:10","@hos_medicos:5","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",8,"30 MG CADA 8 H","DESPACHADA","FARMACIA","hoy-39 08:40","@hos_cargos:S4-18"],
["S4-19","@hos_admisiones:S4","hoy-38 08:10","@hos_medicos:5","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",6,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-38 08:40","@hos_cargos:S4-19"],
["S4-20","@hos_admisiones:S4","hoy-37 08:10","@hos_medicos:5","MEDICAMENTO","FENTANILO 0.5 MG/10 ML AMPOLLA","@productos:14",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-37 08:40","@hos_cargos:S4-20"],
["S4-21","@hos_admisiones:S4","hoy-40 15:05","@hos_medicos:5","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-40 15:35","@hos_cargos:S4-21"],
["S5-22","@hos_admisiones:S5","hoy-22 11:25","@hos_medicos:5","MEDICAMENTO","CEFTRIAXONA 1 G FRASCO AMPOLLA","@productos:1",6,"1 G CADA 12 H","DESPACHADA","FARMACIA","hoy-22 11:55","@hos_cargos:S5-22"],
["S5-23","@hos_admisiones:S5","hoy-21 08:10","@hos_medicos:5","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",8,"30 MG CADA 8 H","DESPACHADA","FARMACIA","hoy-21 08:40","@hos_cargos:S5-23"],
["S5-24","@hos_admisiones:S5","hoy-20 08:10","@hos_medicos:5","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",6,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-20 08:40","@hos_cargos:S5-24"],
["S5-25","@hos_admisiones:S5","hoy-19 08:10","@hos_medicos:5","MEDICAMENTO","MORFINA 10 MG/ML AMPOLLA","@productos:13",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-19 08:40","@hos_cargos:S5-25"],
["S5-26","@hos_admisiones:S5","hoy-18 08:10","@hos_medicos:5","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-18 08:40","@hos_cargos:S5-26"],
["S6-8","@hos_admisiones:S6","hoy-16 19:15","@hos_medicos:2","MEDICAMENTO","CEFTRIAXONA 1 G FRASCO AMPOLLA","@productos:1",6,"1 G CADA 12 H","DESPACHADA","FARMACIA","hoy-16 19:45","@hos_cargos:S6-8"],
["S6-9","@hos_admisiones:S6","hoy-15 08:10","@hos_medicos:2","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",8,"30 MG CADA 8 H","DESPACHADA","FARMACIA","hoy-15 08:40","@hos_cargos:S6-9"],
["S6-10","@hos_admisiones:S6","hoy-14 08:10","@hos_medicos:2","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",6,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-14 08:40","@hos_cargos:S6-10"],
["S6-11","@hos_admisiones:S6","hoy-16 19:15","@hos_medicos:2","MEDICAMENTO","FENTANILO 0.5 MG/10 ML AMPOLLA","@productos:14",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-16 19:45","@hos_cargos:S6-11"],
["S6-12","@hos_admisiones:S6","hoy-15 08:10","@hos_medicos:2","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-15 08:40","@hos_cargos:S6-12"],
["S7-19","@hos_admisiones:S7","hoy-12 12:10","@hos_medicos:4","MEDICAMENTO","CEFTRIAXONA 1 G FRASCO AMPOLLA","@productos:1",6,"1 G CADA 12 H","DESPACHADA","FARMACIA","hoy-12 12:40","@hos_cargos:S7-19"],
["S7-20","@hos_admisiones:S7","hoy-11 08:10","@hos_medicos:4","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",8,"30 MG CADA 8 H","DESPACHADA","FARMACIA","hoy-11 08:40","@hos_cargos:S7-20"],
["S7-21","@hos_admisiones:S7","hoy-10 08:10","@hos_medicos:4","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",6,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-10 08:40","@hos_cargos:S7-21"],
["S7-22","@hos_admisiones:S7","hoy-9 08:10","@hos_medicos:4","MEDICAMENTO","MEPERIDINA 100 MG/2 ML AMPOLLA","@productos:15",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-9 08:40","@hos_cargos:S7-22"],
["S7-23","@hos_admisiones:S7","hoy-12 12:10","@hos_medicos:4","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-12 12:40","@hos_cargos:S7-23"],
["S8-6","@hos_admisiones:S8","hoy-9 08:15","@hos_medicos:2","MEDICAMENTO","CEFTRIAXONA 1 G FRASCO AMPOLLA","@productos:1",6,"1 G CADA 12 H","DESPACHADA","FARMACIA","hoy-9 08:45","@hos_cargos:S8-6"],
["S8-7","@hos_admisiones:S8","hoy-8 08:10","@hos_medicos:2","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",8,"30 MG CADA 8 H","DESPACHADA","FARMACIA","hoy-8 08:40","@hos_cargos:S8-7"],
["S8-8","@hos_admisiones:S8","hoy-9 08:15","@hos_medicos:2","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",6,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-9 08:45","@hos_cargos:S8-8"],
["S8-9","@hos_admisiones:S8","hoy-8 08:10","@hos_medicos:2","MEDICAMENTO","DIAZEPAM 10 MG/2 ML AMPOLLA","@productos:9",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-8 08:40","@hos_cargos:S8-9"],
["S8-10","@hos_admisiones:S8","hoy-9 08:15","@hos_medicos:2","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-9 08:45","@hos_cargos:S8-10"],
["O1-9","@hos_admisiones:O1","hoy-160 08:15","@hos_medicos:4","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",4,"30 MG CADA 8 H","DESPACHADA","FARMACIA","hoy-160 08:45","@hos_cargos:O1-9"],
["O1-10","@hos_admisiones:O1","hoy-159 08:10","@hos_medicos:4","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",3,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-159 08:40","@hos_cargos:O1-10"],
["O1-11","@hos_admisiones:O1","hoy-160 08:15","@hos_medicos:4","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA","@productos:2",2,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-160 08:45","@hos_cargos:O1-11"],
["O1-12","@hos_admisiones:O1","hoy-159 08:10","@hos_medicos:4","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-159 08:40","@hos_cargos:O1-12"],
["O2-9","@hos_admisiones:O2","hoy-110 10:00","@hos_medicos:4","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",4,"30 MG CADA 8 H","DESPACHADA","FARMACIA","hoy-110 10:30","@hos_cargos:O2-9"],
["O2-10","@hos_admisiones:O2","hoy-109 08:10","@hos_medicos:4","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",3,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-109 08:40","@hos_cargos:O2-10"],
["O2-11","@hos_admisiones:O2","hoy-110 10:00","@hos_medicos:4","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA","@productos:2",2,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-110 10:30","@hos_cargos:O2-11"],
["O2-12","@hos_admisiones:O2","hoy-109 08:10","@hos_medicos:4","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-109 08:40","@hos_cargos:O2-12"],
["O3-9","@hos_admisiones:O3","hoy-50 12:25","@hos_medicos:4","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",4,"30 MG CADA 8 H","DESPACHADA","FARMACIA","hoy-50 12:55","@hos_cargos:O3-9"],
["O3-10","@hos_admisiones:O3","hoy-49 08:10","@hos_medicos:4","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",3,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-49 08:40","@hos_cargos:O3-10"],
["O3-11","@hos_admisiones:O3","hoy-50 12:25","@hos_medicos:4","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA","@productos:2",2,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-50 12:55","@hos_cargos:O3-11"],
["O3-12","@hos_admisiones:O3","hoy-49 08:10","@hos_medicos:4","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-49 08:40","@hos_cargos:O3-12"],
["O4-14","@hos_admisiones:O4","hoy-20 15:05","@hos_medicos:4","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",4,"30 MG CADA 8 H","DESPACHADA","FARMACIA","hoy-20 15:35","@hos_cargos:O4-14"],
["O4-15","@hos_admisiones:O4","hoy-19 08:10","@hos_medicos:4","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",3,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-19 08:40","@hos_cargos:O4-15"],
["O4-16","@hos_admisiones:O4","hoy-18 08:10","@hos_medicos:4","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA","@productos:2",2,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-18 08:40","@hos_cargos:O4-16"],
["O4-17","@hos_admisiones:O4","hoy-20 15:05","@hos_medicos:4","MEDICAMENTO","FENTANILO 0.5 MG/10 ML AMPOLLA","@productos:14",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-20 15:35","@hos_cargos:O4-17"],
["O4-18","@hos_admisiones:O4","hoy-19 08:10","@hos_medicos:4","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-19 08:40","@hos_cargos:O4-18"],
["O5-9","@hos_admisiones:O5","hoy-16 16:50","@hos_medicos:4","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",4,"30 MG CADA 8 H","DESPACHADA","FARMACIA","hoy-16 17:20","@hos_cargos:O5-9"],
["O5-10","@hos_admisiones:O5","hoy-15 08:10","@hos_medicos:4","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",3,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-15 08:40","@hos_cargos:O5-10"],
["O5-11","@hos_admisiones:O5","hoy-16 16:50","@hos_medicos:4","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA","@productos:2",2,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-16 17:20","@hos_cargos:O5-11"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_ordenes', 'admision_id,fecha,medico_id,tipo,descripcion,producto_id,cantidad,indicaciones,estado,atendida_por,atendida_en,cargo_id', $j$[
["O5-12","@hos_admisiones:O5","hoy-15 08:10","@hos_medicos:4","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-15 08:40","@hos_cargos:O5-12"],
["O6-14","@hos_admisiones:O6","hoy-12 19:15","@hos_medicos:4","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",4,"30 MG CADA 8 H","DESPACHADA","FARMACIA","hoy-12 19:45","@hos_cargos:O6-14"],
["O6-15","@hos_admisiones:O6","hoy-11 08:10","@hos_medicos:4","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",3,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-11 08:40","@hos_cargos:O6-15"],
["O6-16","@hos_admisiones:O6","hoy-10 08:10","@hos_medicos:4","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA","@productos:2",2,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-10 08:40","@hos_cargos:O6-16"],
["O6-17","@hos_admisiones:O6","hoy-12 19:15","@hos_medicos:4","MEDICAMENTO","EFEDRINA 60 MG/ML AMPOLLA","@productos:16",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-12 19:45","@hos_cargos:O6-17"],
["O6-18","@hos_admisiones:O6","hoy-11 08:10","@hos_medicos:4","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-11 08:40","@hos_cargos:O6-18"],
["O7-9","@hos_admisiones:O7","hoy-8 20:55","@hos_medicos:4","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",4,"30 MG CADA 8 H","DESPACHADA","FARMACIA","hoy-8 21:25","@hos_cargos:O7-9"],
["O7-10","@hos_admisiones:O7","hoy-7 08:10","@hos_medicos:4","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",3,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-7 08:40","@hos_cargos:O7-10"],
["O7-11","@hos_admisiones:O7","hoy-8 20:55","@hos_medicos:4","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA","@productos:2",2,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-8 21:25","@hos_cargos:O7-11"],
["O7-12","@hos_admisiones:O7","hoy-7 08:10","@hos_medicos:4","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-7 08:40","@hos_cargos:O7-12"],
["O8-12","@hos_admisiones:O8","hoy-3 09:00","@hos_medicos:4","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",4,"30 MG CADA 8 H","DESPACHADA","FARMACIA","hoy-3 09:30","@hos_cargos:O8-12"],
["O8-13","@hos_admisiones:O8","hoy-2 08:10","@hos_medicos:4","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",3,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-2 08:40","@hos_cargos:O8-13"],
["O8-14","@hos_admisiones:O8","hoy-3 09:00","@hos_medicos:4","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA","@productos:2",2,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-3 09:30","@hos_cargos:O8-14"],
["O8-15","@hos_admisiones:O8","hoy-2 08:10","@hos_medicos:4","MEDICAMENTO","EFEDRINA 60 MG/ML AMPOLLA","@productos:16",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-2 08:40","@hos_cargos:O8-15"],
["O8-16","@hos_admisiones:O8","hoy-3 09:00","@hos_medicos:4","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-3 09:30","@hos_cargos:O8-16"],
["D1-23","@hos_admisiones:D1","hoy-228 08:15","@hos_medicos:7","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN","@productos:4",8,"1 G CADA 8 H","DESPACHADA","FARMACIA","hoy-228 08:45","@hos_cargos:D1-23"],
["D1-24","@hos_admisiones:D1","hoy-227 08:10","@hos_medicos:7","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",10,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-227 08:40","@hos_cargos:D1-24"],
["D1-25","@hos_admisiones:D1","hoy-226 08:10","@hos_medicos:7","MEDICAMENTO","ENOXAPARINA 40 MG JERINGA","@productos:6",4,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-226 08:40","@hos_cargos:D1-25"],
["D1-26","@hos_admisiones:D1","hoy-225 08:10","@hos_medicos:7","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA","@productos:10",3,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-225 08:40","@hos_cargos:D1-26"],
["D1-27","@hos_admisiones:D1","hoy-228 08:15","@hos_medicos:7","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA","@productos:10",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-228 08:45","@hos_cargos:D1-27"],
["D1-28","@hos_admisiones:D1","hoy-227 08:10","@hos_medicos:7","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-227 08:40","@hos_cargos:D1-28"],
["D2-9","@hos_admisiones:D2","hoy-199 10:05","@hos_medicos:7","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN","@productos:4",8,"1 G CADA 8 H","DESPACHADA","FARMACIA","hoy-199 10:35","@hos_cargos:D2-9"],
["D2-10","@hos_admisiones:D2","hoy-199 10:05","@hos_medicos:7","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",10,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-199 10:35","@hos_cargos:D2-10"],
["D2-11","@hos_admisiones:D2","hoy-199 10:05","@hos_medicos:7","MEDICAMENTO","ENOXAPARINA 40 MG JERINGA","@productos:6",4,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-199 10:35","@hos_cargos:D2-11"],
["D2-12","@hos_admisiones:D2","hoy-199 10:05","@hos_medicos:7","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA","@productos:10",3,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-199 10:35","@hos_cargos:D2-12"],
["D2-13","@hos_admisiones:D2","hoy-199 10:05","@hos_medicos:7","MEDICAMENTO","MORFINA 10 MG/ML AMPOLLA","@productos:13",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-199 10:35","@hos_cargos:D2-13"],
["D2-14","@hos_admisiones:D2","hoy-199 10:05","@hos_medicos:7","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-199 10:35","@hos_cargos:D2-14"],
["D3-17","@hos_admisiones:D3","hoy-170 12:25","@hos_medicos:1","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN","@productos:4",8,"1 G CADA 8 H","DESPACHADA","FARMACIA","hoy-170 12:55","@hos_cargos:D3-17"],
["D3-18","@hos_admisiones:D3","hoy-169 08:10","@hos_medicos:1","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",10,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-169 08:40","@hos_cargos:D3-18"],
["D3-19","@hos_admisiones:D3","hoy-168 08:10","@hos_medicos:1","MEDICAMENTO","ENOXAPARINA 40 MG JERINGA","@productos:6",4,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-168 08:40","@hos_cargos:D3-19"],
["D3-20","@hos_admisiones:D3","hoy-167 08:10","@hos_medicos:1","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA","@productos:10",3,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-167 08:40","@hos_cargos:D3-20"],
["D3-21","@hos_admisiones:D3","hoy-166 08:10","@hos_medicos:1","MEDICAMENTO","DIAZEPAM 10 MG/2 ML AMPOLLA","@productos:9",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-166 08:40","@hos_cargos:D3-21"],
["D3-22","@hos_admisiones:D3","hoy-170 12:25","@hos_medicos:1","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-170 12:55","@hos_cargos:D3-22"],
["D4-31","@hos_admisiones:D4","hoy-139 15:05","@hos_medicos:7","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN","@productos:4",8,"1 G CADA 8 H","DESPACHADA","FARMACIA","hoy-139 15:35","@hos_cargos:D4-31"],
["D4-32","@hos_admisiones:D4","hoy-138 08:10","@hos_medicos:7","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",10,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-138 08:40","@hos_cargos:D4-32"],
["D4-33","@hos_admisiones:D4","hoy-137 08:10","@hos_medicos:7","MEDICAMENTO","ENOXAPARINA 40 MG JERINGA","@productos:6",4,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-137 08:40","@hos_cargos:D4-33"],
["D4-34","@hos_admisiones:D4","hoy-136 08:10","@hos_medicos:7","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA","@productos:10",3,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-136 08:40","@hos_cargos:D4-34"],
["D4-35","@hos_admisiones:D4","hoy-135 08:10","@hos_medicos:7","MEDICAMENTO","FENOBARBITAL 200 MG AMPOLLA","@productos:11",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-135 08:40","@hos_cargos:D4-35"],
["D4-36","@hos_admisiones:D4","hoy-134 08:10","@hos_medicos:7","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-134 08:40","@hos_cargos:D4-36"],
["D5-7","@hos_admisiones:D5","hoy-106 10:05","@hos_medicos:8","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN","@productos:4",8,"1 G CADA 8 H","DESPACHADA","FARMACIA","hoy-106 10:35","@hos_cargos:D5-7"],
["D5-8","@hos_admisiones:D5","hoy-106 10:05","@hos_medicos:8","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",10,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-106 10:35","@hos_cargos:D5-8"],
["D5-9","@hos_admisiones:D5","hoy-106 10:05","@hos_medicos:8","MEDICAMENTO","ENOXAPARINA 40 MG JERINGA","@productos:6",4,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-106 10:35","@hos_cargos:D5-9"],
["D5-10","@hos_admisiones:D5","hoy-106 10:05","@hos_medicos:8","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA","@productos:10",3,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-106 10:35","@hos_cargos:D5-10"],
["D5-11","@hos_admisiones:D5","hoy-106 10:05","@hos_medicos:8","MEDICAMENTO","EFEDRINA 60 MG/ML AMPOLLA","@productos:16",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-106 10:35","@hos_cargos:D5-11"],
["D5-12","@hos_admisiones:D5","hoy-106 10:05","@hos_medicos:8","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-106 10:35","@hos_cargos:D5-12"],
["D6-27","@hos_admisiones:D6","hoy-75 19:15","@hos_medicos:7","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN","@productos:4",8,"1 G CADA 8 H","DESPACHADA","FARMACIA","hoy-75 19:45","@hos_cargos:D6-27"],
["D6-28","@hos_admisiones:D6","hoy-74 08:10","@hos_medicos:7","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",10,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-74 08:40","@hos_cargos:D6-28"],
["D6-29","@hos_admisiones:D6","hoy-73 08:10","@hos_medicos:7","MEDICAMENTO","ENOXAPARINA 40 MG JERINGA","@productos:6",4,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-73 08:40","@hos_cargos:D6-29"],
["D6-30","@hos_admisiones:D6","hoy-72 08:10","@hos_medicos:7","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA","@productos:10",3,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-72 08:40","@hos_cargos:D6-30"],
["D6-31","@hos_admisiones:D6","hoy-71 08:10","@hos_medicos:7","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA","@productos:10",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-71 08:40","@hos_cargos:D6-31"],
["D6-32","@hos_admisiones:D6","hoy-75 19:15","@hos_medicos:7","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-75 19:45","@hos_cargos:D6-32"],
["D7-15","@hos_admisiones:D7","hoy-46 20:55","@hos_medicos:1","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN","@productos:4",8,"1 G CADA 8 H","DESPACHADA","FARMACIA","hoy-46 21:25","@hos_cargos:D7-15"],
["D7-16","@hos_admisiones:D7","hoy-45 08:10","@hos_medicos:1","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",10,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-45 08:40","@hos_cargos:D7-16"],
["D7-17","@hos_admisiones:D7","hoy-44 08:10","@hos_medicos:1","MEDICAMENTO","ENOXAPARINA 40 MG JERINGA","@productos:6",4,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-44 08:40","@hos_cargos:D7-17"],
["D7-18","@hos_admisiones:D7","hoy-43 08:10","@hos_medicos:1","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA","@productos:10",3,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-43 08:40","@hos_cargos:D7-18"],
["D7-19","@hos_admisiones:D7","hoy-46 20:55","@hos_medicos:1","MEDICAMENTO","CLONAZEPAM 1 MG/ML AMPOLLA","@productos:12",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-46 21:25","@hos_cargos:D7-19"],
["D7-20","@hos_admisiones:D7","hoy-45 08:10","@hos_medicos:1","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-45 08:40","@hos_cargos:D7-20"],
["D8-31","@hos_admisiones:D8","hoy-13 22:45","@hos_medicos:7","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN","@productos:4",8,"1 G CADA 8 H","DESPACHADA","FARMACIA","hoy-13 23:15","@hos_cargos:D8-31"],
["D8-32","@hos_admisiones:D8","hoy-12 08:10","@hos_medicos:7","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",10,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-12 08:40","@hos_cargos:D8-32"],
["D8-33","@hos_admisiones:D8","hoy-11 08:10","@hos_medicos:7","MEDICAMENTO","ENOXAPARINA 40 MG JERINGA","@productos:6",4,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-11 08:40","@hos_cargos:D8-33"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_ordenes', 'admision_id,fecha,medico_id,tipo,descripcion,producto_id,cantidad,indicaciones,estado,atendida_por,atendida_en,cargo_id', $j$[
["D8-34","@hos_admisiones:D8","hoy-10 08:10","@hos_medicos:7","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA","@productos:10",3,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-10 08:40","@hos_cargos:D8-34"],
["D8-35","@hos_admisiones:D8","hoy-9 08:10","@hos_medicos:7","MEDICAMENTO","MIDAZOLAM 15 MG/3 ML AMPOLLA","@productos:10",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-9 08:40","@hos_cargos:D8-35"],
["D8-36","@hos_admisiones:D8","hoy-8 08:10","@hos_medicos:7","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-8 08:40","@hos_cargos:D8-36"],
["A1-11","@hos_admisiones:A1","hoy-3 10:00","@hos_medicos:1","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA","@productos:2",3,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-3 10:30","@hos_cargos:A1-11"],
["A1-12","@hos_admisiones:A1","hoy-2 08:10","@hos_medicos:1","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",4,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-2 08:40","@hos_cargos:A1-12"],
["A1-13","@hos_admisiones:A1","hoy-1 08:10","@hos_medicos:1","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN","@productos:4",3,"1 G CADA 8 H","DESPACHADA","FARMACIA","hoy-1 08:40","@hos_cargos:A1-13"],
["A1-14","@hos_admisiones:A1","hoy-3 10:00","@hos_medicos:1","MEDICAMENTO","DIAZEPAM 10 MG/2 ML AMPOLLA","@productos:9",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-3 10:30","@hos_cargos:A1-14"],
["A1-15","@hos_admisiones:A1","hoy-2 08:10","@hos_medicos:1","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-2 08:40","@hos_cargos:A1-15"],
["A2-9","@hos_admisiones:A2","hoy-2 10:00","@hos_medicos:2","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA","@productos:2",3,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-2 10:30","@hos_cargos:A2-9"],
["A2-10","@hos_admisiones:A2","hoy-1 08:10","@hos_medicos:2","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",4,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-1 08:40","@hos_cargos:A2-10"],
["A2-11","@hos_admisiones:A2","hoy-2 10:00","@hos_medicos:2","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN","@productos:4",3,"1 G CADA 8 H","DESPACHADA","FARMACIA","hoy-2 10:30","@hos_cargos:A2-11"],
["A2-12","@hos_admisiones:A2","hoy-1 08:10","@hos_medicos:2","MEDICAMENTO","MEPERIDINA 100 MG/2 ML AMPOLLA","@productos:15",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-1 08:40","@hos_cargos:A2-12"],
["A2-13","@hos_admisiones:A2","hoy-2 10:00","@hos_medicos:2","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-2 10:30","@hos_cargos:A2-13"],
["A3-7","@hos_admisiones:A3","hoy-1 12:25","@hos_medicos:1","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA","@productos:2",3,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-1 12:55","@hos_cargos:A3-7"],
["A3-8","@hos_admisiones:A3","hoy-1 12:25","@hos_medicos:1","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",4,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-1 12:55","@hos_cargos:A3-8"],
["A3-9","@hos_admisiones:A3","hoy-1 12:25","@hos_medicos:1","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN","@productos:4",3,"1 G CADA 8 H","DESPACHADA","FARMACIA","hoy-1 12:55","@hos_cargos:A3-9"],
["A3-10","@hos_admisiones:A3","hoy-1 12:25","@hos_medicos:1","MEDICAMENTO","CLONAZEPAM 1 MG/ML AMPOLLA","@productos:12",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-1 12:55","@hos_cargos:A3-10"],
["A3-11","@hos_admisiones:A3","hoy-1 12:25","@hos_medicos:1","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-1 12:55","@hos_cargos:A3-11"],
["A4-9","@hos_admisiones:A4","hoy-2 20:35","@hos_medicos:3","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA","@productos:2",3,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-2 21:05","@hos_cargos:A4-9"],
["A4-10","@hos_admisiones:A4","hoy-1 08:10","@hos_medicos:3","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",4,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-1 08:40","@hos_cargos:A4-10"],
["A4-11","@hos_admisiones:A4","hoy-2 20:35","@hos_medicos:3","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN","@productos:4",3,"1 G CADA 8 H","DESPACHADA","FARMACIA","hoy-2 21:05","@hos_cargos:A4-11"],
["A4-12","@hos_admisiones:A4","hoy-1 08:10","@hos_medicos:3","MEDICAMENTO","FENOBARBITAL 200 MG AMPOLLA","@productos:11",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-1 08:40","@hos_cargos:A4-12"],
["A4-13","@hos_admisiones:A4","hoy-2 20:35","@hos_medicos:3","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-2 21:05","@hos_cargos:A4-13"],
["A5-17","@hos_admisiones:A5","hoy-4 07:55","@hos_medicos:7","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA","@productos:2",3,"40 MG CADA 24 H","DESPACHADA","FARMACIA","hoy-4 08:25","@hos_cargos:A5-17"],
["A5-18","@hos_admisiones:A5","hoy-3 08:10","@hos_medicos:7","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",4,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","hoy-3 08:40","@hos_cargos:A5-18"],
["A5-19","@hos_admisiones:A5","hoy-2 08:10","@hos_medicos:7","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN","@productos:4",3,"1 G CADA 8 H","DESPACHADA","FARMACIA","hoy-2 08:40","@hos_cargos:A5-19"],
["A5-20","@hos_admisiones:A5","hoy-1 08:10","@hos_medicos:7","MEDICAMENTO","MORFINA 10 MG/ML AMPOLLA","@productos:13",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-1 08:40","@hos_cargos:A5-20"],
["A5-21","@hos_admisiones:A5","hoy-4 07:55","@hos_medicos:7","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","hoy-4 08:25","@hos_cargos:A5-21"],
["A6-6","@hos_admisiones:A6","ahora-150m","@hos_medicos:8","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA","@productos:2",2,"40 MG CADA 24 H","DESPACHADA","FARMACIA","ahora-120m","@hos_cargos:A6-6"],
["A6-7","@hos_admisiones:A6","ahora-150m","@hos_medicos:8","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",2,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","ahora-120m","@hos_cargos:A6-7"],
["A6-8","@hos_admisiones:A6","ahora-150m","@hos_medicos:8","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN","@productos:4",2,"1 G CADA 8 H","DESPACHADA","FARMACIA","ahora-120m","@hos_cargos:A6-8"],
["A6-9","@hos_admisiones:A6","ahora-150m","@hos_medicos:8","MEDICAMENTO","CLONAZEPAM 1 MG/ML AMPOLLA","@productos:12",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","ahora-120m","@hos_cargos:A6-9"],
["A6-10","@hos_admisiones:A6","ahora-150m","@hos_medicos:8","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","ahora-120m","@hos_cargos:A6-10"],
["A7-6","@hos_admisiones:A7","ahora-150m","@hos_medicos:8","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA","@productos:2",2,"40 MG CADA 24 H","DESPACHADA","FARMACIA","ahora-120m","@hos_cargos:A7-6"],
["A7-7","@hos_admisiones:A7","ahora-150m","@hos_medicos:8","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",2,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","ahora-120m","@hos_cargos:A7-7"],
["A7-8","@hos_admisiones:A7","ahora-150m","@hos_medicos:8","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN","@productos:4",2,"1 G CADA 8 H","DESPACHADA","FARMACIA","ahora-120m","@hos_cargos:A7-8"],
["A7-9","@hos_admisiones:A7","ahora-150m","@hos_medicos:8","MEDICAMENTO","MEPERIDINA 100 MG/2 ML AMPOLLA","@productos:15",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","ahora-120m","@hos_cargos:A7-9"],
["A7-10","@hos_admisiones:A7","ahora-150m","@hos_medicos:8","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","ahora-120m","@hos_cargos:A7-10"],
["A8-4","@hos_admisiones:A8","ahora-150m","@hos_medicos:2","MEDICAMENTO","OMEPRAZOL 40 MG FRASCO AMPOLLA","@productos:2",2,"40 MG CADA 24 H","DESPACHADA","FARMACIA","ahora-120m","@hos_cargos:A8-4"],
["A8-5","@hos_admisiones:A8","ahora-150m","@hos_medicos:2","MEDICAMENTO","SOLUCIÓN SALINA 0.9 % 1000 ML","@productos:5",2,"1000 ML CADA 8 H","DESPACHADA","FARMACIA","ahora-120m","@hos_cargos:A8-5"],
["A8-6","@hos_admisiones:A8","ahora-150m","@hos_medicos:2","MEDICAMENTO","PARACETAMOL 1 G/100 ML INFUSIÓN","@productos:4",2,"1 G CADA 8 H","DESPACHADA","FARMACIA","ahora-120m","@hos_cargos:A8-6"],
["A8-7","@hos_admisiones:A8","ahora-150m","@hos_medicos:2","MEDICAMENTO","DIAZEPAM 10 MG/2 ML AMPOLLA","@productos:9",2,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","ahora-120m","@hos_cargos:A8-7"],
["A8-8","@hos_admisiones:A8","ahora-150m","@hos_medicos:2","MEDICAMENTO","EQUIPO DE VENOCLISIS","@productos:8",1,"SEGÚN INDICACIÓN MÉDICA","DESPACHADA","FARMACIA","ahora-120m","@hos_cargos:A8-8"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_ordenes', 'admision_id,fecha,medico_id,tipo,descripcion,servicio_id,cantidad,indicaciones,estado', $j$[
["A1-P1","@hos_admisiones:A1","ahora-50m","@hos_medicos:1","LABORATORIO","CONTROL DE HEMATOLOGÍA","@@hos_servicios:LAB-01",1,"EN EL TURNO","PENDIENTE"],
["A2-P1","@hos_admisiones:A2","ahora-50m","@hos_medicos:2","IMAGENOLOGÍA","RAYOS X DE CONTROL","@@hos_servicios:IMG-01",1,"EN EL TURNO","PENDIENTE"],
["A5-P1","@hos_admisiones:A5","ahora-50m","@hos_medicos:7","LABORATORIO","CONTROL DE HEMATOLOGÍA","@@hos_servicios:LAB-01",1,"EN EL TURNO","PENDIENTE"],
["A6-P1","@hos_admisiones:A6","ahora-50m","@hos_medicos:8","IMAGENOLOGÍA","RAYOS X DE CONTROL","@@hos_servicios:IMG-01",1,"EN EL TURNO","PENDIENTE"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_ordenes', 'admision_id,fecha,medico_id,tipo,descripcion,producto_id,cantidad,indicaciones,estado', $j$[
["A1-P2","@hos_admisiones:A1","ahora-40m","@hos_medicos:1","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",2,"30 MG CADA 8 H","PENDIENTE"],
["A2-P2","@hos_admisiones:A2","ahora-40m","@hos_medicos:2","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",2,"30 MG CADA 8 H","PENDIENTE"],
["A3-P2","@hos_admisiones:A3","ahora-40m","@hos_medicos:1","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",2,"30 MG CADA 8 H","PENDIENTE"],
["A4-P2","@hos_admisiones:A4","ahora-40m","@hos_medicos:3","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",2,"30 MG CADA 8 H","PENDIENTE"],
["A5-P2","@hos_admisiones:A5","ahora-40m","@hos_medicos:7","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",2,"30 MG CADA 8 H","PENDIENTE"],
["A6-P2","@hos_admisiones:A6","ahora-40m","@hos_medicos:8","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",2,"30 MG CADA 8 H","PENDIENTE"],
["A7-P2","@hos_admisiones:A7","ahora-40m","@hos_medicos:8","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",2,"30 MG CADA 8 H","PENDIENTE"],
["A8-P2","@hos_admisiones:A8","ahora-40m","@hos_medicos:2","MEDICAMENTO","KETOROLACO 30 MG/ML AMPOLLA","@productos:3",2,"30 MG CADA 8 H","PENDIENTE"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_ordenes', 'admision_id,fecha,medico_id,tipo,descripcion,cantidad,indicaciones,estado', $j$[
["A3-P1","@hos_admisiones:A3","ahora-50m","@hos_medicos:1","CUIDADOS","CURACIÓN Y CAMBIO DE VÍA",1,"EN EL TURNO","PENDIENTE"],
["A4-P1","@hos_admisiones:A4","ahora-50m","@hos_medicos:3","DIETA","DIETA SEGÚN TOLERANCIA",1,"EN EL TURNO","PENDIENTE"],
["A7-P1","@hos_admisiones:A7","ahora-50m","@hos_medicos:8","CUIDADOS","CURACIÓN Y CAMBIO DE VÍA",1,"EN EL TURNO","PENDIENTE"],
["A8-P1","@hos_admisiones:A8","ahora-50m","@hos_medicos:2","DIETA","DIETA SEGÚN TOLERANCIA",1,"EN EL TURNO","PENDIENTE"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_kardex', 'admision_id,orden_id,medicamento,dosis,via,programada,administrada,estado,responsable', $j$[
["S4-17","@hos_admisiones:S4","@hos_ordenes:S4-17","CEFTRIAXONA 1 G FRASCO AMPOLLA","1 G CADA 12 H","INTRAVENOSA","hoy-40 15:50","hoy-40 15:58","ADMINISTRADA","ENF. LETICIA CUMES"],
["S4-18","@hos_admisiones:S4","@hos_ordenes:S4-18","KETOROLACO 30 MG/ML AMPOLLA","30 MG CADA 8 H","INTRAVENOSA","hoy-39 09:00","hoy-39 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["S4-19","@hos_admisiones:S4","@hos_ordenes:S4-19","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-38 09:00","hoy-38 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["S4-20","@hos_admisiones:S4","@hos_ordenes:S4-20","FENTANILO 0.5 MG/10 ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-37 09:00","hoy-37 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["S4-21","@hos_admisiones:S4","@hos_ordenes:S4-21","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-40 15:50","hoy-40 15:58","ADMINISTRADA","ENF. LETICIA CUMES"],
["S5-22","@hos_admisiones:S5","@hos_ordenes:S5-22","CEFTRIAXONA 1 G FRASCO AMPOLLA","1 G CADA 12 H","INTRAVENOSA","hoy-22 12:10","hoy-22 12:18","ADMINISTRADA","ENF. LETICIA CUMES"],
["S5-23","@hos_admisiones:S5","@hos_ordenes:S5-23","KETOROLACO 30 MG/ML AMPOLLA","30 MG CADA 8 H","INTRAVENOSA","hoy-21 09:00","hoy-21 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["S5-24","@hos_admisiones:S5","@hos_ordenes:S5-24","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-20 09:00","hoy-20 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["S5-25","@hos_admisiones:S5","@hos_ordenes:S5-25","MORFINA 10 MG/ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-19 09:00","hoy-19 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["S5-26","@hos_admisiones:S5","@hos_ordenes:S5-26","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-18 09:00","hoy-18 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["S6-8","@hos_admisiones:S6","@hos_ordenes:S6-8","CEFTRIAXONA 1 G FRASCO AMPOLLA","1 G CADA 12 H","INTRAVENOSA","hoy-16 20:00","hoy-16 20:08","ADMINISTRADA","ENF. OSCAR TZOC"],
["S6-9","@hos_admisiones:S6","@hos_ordenes:S6-9","KETOROLACO 30 MG/ML AMPOLLA","30 MG CADA 8 H","INTRAVENOSA","hoy-15 09:00","hoy-15 09:08","ADMINISTRADA","ENF. OSCAR TZOC"],
["S6-10","@hos_admisiones:S6","@hos_ordenes:S6-10","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-14 09:00","hoy-14 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["S6-11","@hos_admisiones:S6","@hos_ordenes:S6-11","FENTANILO 0.5 MG/10 ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-16 20:00","hoy-16 20:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["S6-12","@hos_admisiones:S6","@hos_ordenes:S6-12","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-15 09:00","hoy-15 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["S7-19","@hos_admisiones:S7","@hos_ordenes:S7-19","CEFTRIAXONA 1 G FRASCO AMPOLLA","1 G CADA 12 H","INTRAVENOSA","hoy-12 12:55","hoy-12 13:03","ADMINISTRADA","ENF. LETICIA CUMES"],
["S7-20","@hos_admisiones:S7","@hos_ordenes:S7-20","KETOROLACO 30 MG/ML AMPOLLA","30 MG CADA 8 H","INTRAVENOSA","hoy-11 09:00","hoy-11 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["S7-21","@hos_admisiones:S7","@hos_ordenes:S7-21","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-10 09:00","hoy-10 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["S7-22","@hos_admisiones:S7","@hos_ordenes:S7-22","MEPERIDINA 100 MG/2 ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-9 09:00","hoy-9 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["S7-23","@hos_admisiones:S7","@hos_ordenes:S7-23","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-12 12:55","hoy-12 13:03","ADMINISTRADA","ENF. LETICIA CUMES"],
["S8-6","@hos_admisiones:S8","@hos_ordenes:S8-6","CEFTRIAXONA 1 G FRASCO AMPOLLA","1 G CADA 12 H","INTRAVENOSA","hoy-9 09:00","hoy-9 09:08","ADMINISTRADA","ENF. OSCAR TZOC"],
["S8-7","@hos_admisiones:S8","@hos_ordenes:S8-7","KETOROLACO 30 MG/ML AMPOLLA","30 MG CADA 8 H","INTRAVENOSA","hoy-8 09:00","hoy-8 09:08","ADMINISTRADA","ENF. OSCAR TZOC"],
["S8-8","@hos_admisiones:S8","@hos_ordenes:S8-8","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-9 09:00","hoy-9 09:08","ADMINISTRADA","ENF. OSCAR TZOC"],
["S8-9","@hos_admisiones:S8","@hos_ordenes:S8-9","DIAZEPAM 10 MG/2 ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-8 09:00","hoy-8 09:08","ADMINISTRADA","ENF. OSCAR TZOC"],
["S8-10","@hos_admisiones:S8","@hos_ordenes:S8-10","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-9 09:00","hoy-9 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O3-9","@hos_admisiones:O3","@hos_ordenes:O3-9","KETOROLACO 30 MG/ML AMPOLLA","30 MG CADA 8 H","INTRAVENOSA","hoy-50 13:10","hoy-50 13:18","ADMINISTRADA","ENF. OSCAR TZOC"],
["O3-10","@hos_admisiones:O3","@hos_ordenes:O3-10","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-49 09:00","hoy-49 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O3-11","@hos_admisiones:O3","@hos_ordenes:O3-11","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","hoy-50 13:10","hoy-50 13:18","ADMINISTRADA","ENF. LETICIA CUMES"],
["O3-12","@hos_admisiones:O3","@hos_ordenes:O3-12","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-49 09:00","hoy-49 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O4-14","@hos_admisiones:O4","@hos_ordenes:O4-14","KETOROLACO 30 MG/ML AMPOLLA","30 MG CADA 8 H","INTRAVENOSA","hoy-20 15:50","hoy-20 15:58","ADMINISTRADA","ENF. LETICIA CUMES"],
["O4-15","@hos_admisiones:O4","@hos_ordenes:O4-15","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-19 09:00","hoy-19 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O4-16","@hos_admisiones:O4","@hos_ordenes:O4-16","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","hoy-18 09:00","hoy-18 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O4-17","@hos_admisiones:O4","@hos_ordenes:O4-17","FENTANILO 0.5 MG/10 ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-20 15:50","hoy-20 15:58","ADMINISTRADA","ENF. LETICIA CUMES"],
["O4-18","@hos_admisiones:O4","@hos_ordenes:O4-18","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-19 09:00","hoy-19 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O5-9","@hos_admisiones:O5","@hos_ordenes:O5-9","KETOROLACO 30 MG/ML AMPOLLA","30 MG CADA 8 H","INTRAVENOSA","hoy-16 17:35","hoy-16 17:43","ADMINISTRADA","ENF. OSCAR TZOC"],
["O5-10","@hos_admisiones:O5","@hos_ordenes:O5-10","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-15 09:00","hoy-15 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O5-11","@hos_admisiones:O5","@hos_ordenes:O5-11","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","hoy-16 17:35","hoy-16 17:43","ADMINISTRADA","ENF. LETICIA CUMES"],
["O5-12","@hos_admisiones:O5","@hos_ordenes:O5-12","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-15 09:00","hoy-15 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O6-14","@hos_admisiones:O6","@hos_ordenes:O6-14","KETOROLACO 30 MG/ML AMPOLLA","30 MG CADA 8 H","INTRAVENOSA","hoy-12 20:00","hoy-12 20:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O6-15","@hos_admisiones:O6","@hos_ordenes:O6-15","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-11 09:00","hoy-11 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O6-16","@hos_admisiones:O6","@hos_ordenes:O6-16","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","hoy-10 09:00","hoy-10 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O6-17","@hos_admisiones:O6","@hos_ordenes:O6-17","EFEDRINA 60 MG/ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-12 20:00","hoy-12 20:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O6-18","@hos_admisiones:O6","@hos_ordenes:O6-18","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-11 09:00","hoy-11 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O7-9","@hos_admisiones:O7","@hos_ordenes:O7-9","KETOROLACO 30 MG/ML AMPOLLA","30 MG CADA 8 H","INTRAVENOSA","hoy-8 21:40","hoy-8 21:48","ADMINISTRADA","ENF. OSCAR TZOC"],
["O7-10","@hos_admisiones:O7","@hos_ordenes:O7-10","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-7 09:00","hoy-7 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O7-11","@hos_admisiones:O7","@hos_ordenes:O7-11","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","hoy-8 21:40","hoy-8 21:48","ADMINISTRADA","ENF. LETICIA CUMES"],
["O7-12","@hos_admisiones:O7","@hos_ordenes:O7-12","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-7 09:00","hoy-7 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O8-12","@hos_admisiones:O8","@hos_ordenes:O8-12","KETOROLACO 30 MG/ML AMPOLLA","30 MG CADA 8 H","INTRAVENOSA","hoy-3 09:45","hoy-3 09:53","ADMINISTRADA","ENF. LETICIA CUMES"],
["O8-13","@hos_admisiones:O8","@hos_ordenes:O8-13","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-2 09:00","hoy-2 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O8-14","@hos_admisiones:O8","@hos_ordenes:O8-14","OMEPRAZOL 40 MG FRASCO AMPOLLA","40 MG CADA 24 H","INTRAVENOSA","hoy-3 09:45","hoy-3 09:53","ADMINISTRADA","ENF. LETICIA CUMES"],
["O8-15","@hos_admisiones:O8","@hos_ordenes:O8-15","EFEDRINA 60 MG/ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-2 09:00","hoy-2 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["O8-16","@hos_admisiones:O8","@hos_ordenes:O8-16","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-3 09:45","hoy-3 09:53","ADMINISTRADA","ENF. LETICIA CUMES"],
["D7-15","@hos_admisiones:D7","@hos_ordenes:D7-15","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","hoy-46 21:40","hoy-46 21:48","ADMINISTRADA","ENF. LETICIA CUMES"],
["D7-16","@hos_admisiones:D7","@hos_ordenes:D7-16","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-45 09:00","hoy-45 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["D7-17","@hos_admisiones:D7","@hos_ordenes:D7-17","ENOXAPARINA 40 MG JERINGA","40 MG CADA 24 H","INTRAVENOSA","hoy-44 09:00","hoy-44 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["D7-18","@hos_admisiones:D7","@hos_ordenes:D7-18","MIDAZOLAM 15 MG/3 ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-43 09:00","hoy-43 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["D7-19","@hos_admisiones:D7","@hos_ordenes:D7-19","CLONAZEPAM 1 MG/ML AMPOLLA","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-46 21:40","hoy-46 21:48","ADMINISTRADA","ENF. LETICIA CUMES"],
["D7-20","@hos_admisiones:D7","@hos_ordenes:D7-20","EQUIPO DE VENOCLISIS","SEGÚN INDICACIÓN MÉDICA","INTRAVENOSA","hoy-45 09:00","hoy-45 09:08","ADMINISTRADA","ENF. LETICIA CUMES"],
["D8-31","@hos_admisiones:D8","@hos_ordenes:D8-31","PARACETAMOL 1 G/100 ML INFUSIÓN","1 G CADA 8 H","INTRAVENOSA","hoy-13 23:30","hoy-13 23:38","ADMINISTRADA","ENF. LETICIA CUMES"],
["D8-32","@hos_admisiones:D8","@hos_ordenes:D8-32","SOLUCIÓN SALINA 0.9 % 1000 ML","1000 ML CADA 8 H","INTRAVENOSA","hoy-12 09:00","hoy-12 09:08","ADMINISTRADA","ENF. LETICIA CUMES"]
]$j$);
commit;
select orden, resultado, detalle from (
  select 1 as orden, 'Hospital: parte 3 de 5' as resultado, case when count(*) = 0 then 'Sin problemas' else count(*) || ' filas no entraron: copia esta tabla y envíala' end as detalle from public.salud_demo_avisos where script = '637 parte 3'
  union all (select 2, 'PROBLEMA · ' || tabla || ' ' || clave, detalle from public.salud_demo_avisos where script = '637 parte 3' order by id limit 40)
  union all (select 3, tabla, count(*) || ' registros' from public.salud_demo where tabla <> 'parte' group by tabla)) x order by orden, resultado;
