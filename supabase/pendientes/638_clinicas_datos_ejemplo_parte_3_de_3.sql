-- 638 · Clínicas médicas: datos de EJEMPLO para la empresa 1-01 (organización 1, localidad 1). PARTE 3 DE 3.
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

select pg_temp.sd_parte('638', 3, 3);
select pg_temp.sd_cargar('CLINICA', 'cli_honorarios', 'medico_id,desde,hasta,consultas,bruto,participacion_clinica,retencion_isr,liquido,usuario,estado,referencia_pago,fecha_pago', $j$[
["ANT1","@hos_medicos:1","hoy-240","hoy-31",2,1030,206,41.2,782.8,"SISTEMA","PAGADA","TRF-4001","hoy-28"],
["ANT2","@hos_medicos:2","hoy-240","hoy-31",2,955,143.25,40.59,771.16,"SISTEMA","PAGADA","TRF-4002","hoy-28"],
["ANT3","@hos_medicos:3","hoy-240","hoy-31",2,850,170,34,646,"SISTEMA","PAGADA","TRF-4003","hoy-28"],
["ANT4","@hos_medicos:4","hoy-240","hoy-31",2,810,121.5,34.42,654.08,"SISTEMA","PAGADA","TRF-4004","hoy-28"],
["ANT5","@hos_medicos:5","hoy-240","hoy-31",2,1365,204.75,81.22,1079.03,"SISTEMA","PAGADA","TRF-4005","hoy-28"],
["ANT6","@hos_medicos:6","hoy-240","hoy-31",2,1565,156.5,70.43,1338.07,"SISTEMA","PAGADA","TRF-4006","hoy-28"],
["ANT7","@hos_medicos:7","hoy-240","hoy-31",2,1560,312,62.4,1185.6,"SISTEMA","PAGADA","TRF-4007","hoy-28"],
["ANT8","@hos_medicos:8","hoy-240","hoy-31",2,430,107.5,16.13,306.37,"SISTEMA","PAGADA","TRF-4008","hoy-28"],
["MES1","@hos_medicos:1","hoy-30","hoy-6",8,2420,484,96.8,1839.2,"SISTEMA","PAGADA","TRF-4101","hoy-2"],
["MES2","@hos_medicos:2","hoy-30","hoy-6",8,3840,576,163.2,3100.8,"SISTEMA","PAGADA","TRF-4102","hoy-2"],
["MES3","@hos_medicos:3","hoy-30","hoy-6",5,1880,376,75.2,1428.8,"SISTEMA","PAGADA","TRF-4103","hoy-2"],
["MES4","@hos_medicos:4","hoy-30","hoy-6",8,3190,478.5,135.57,2575.93,"SISTEMA","CALCULADA",null,null],
["MES5","@hos_medicos:5","hoy-30","hoy-6",8,3715,557.25,221.04,2936.71,"SISTEMA","CALCULADA",null,null],
["MES6","@hos_medicos:6","hoy-30","hoy-6",8,4500,450,202.5,3847.5,"SISTEMA","CALCULADA",null,null],
["MES7","@hos_medicos:7","hoy-30","hoy-6",8,3800,760,152,2888,"SISTEMA","CALCULADA",null,null],
["MES8","@hos_medicos:8","hoy-30","hoy-6",5,1145,286.25,42.94,815.81,"SISTEMA","CALCULADA",null,null]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_cierres_caja', 'fecha,cajero,efectivo,tarjeta,transferencia,cheque,total,cobros,efectivo_contado,diferencia,observaciones', $j$[
["C206","dh-206","CAJERO DE EJEMPLO 2",150,0,0,0,150,1,150,0,"SIN DIFERENCIAS"],
["C192","dh-192","CAJERO DE EJEMPLO 1",0,155,0,0,155,1,0,0,"SIN DIFERENCIAS"],
["C178","dh-178","CAJERO DE EJEMPLO 3",110,0,0,0,110,1,110,0,"SIN DIFERENCIAS"],
["C164","dh-164","CAJERO DE EJEMPLO 2",0,0,225,0,225,1,0,0,"SIN DIFERENCIAS"],
["C150","dh-150","CAJERO DE EJEMPLO 1",185,0,0,320,505,2,185,0,"SIN DIFERENCIAS"],
["C136","dh-136","CAJERO DE EJEMPLO 3",0,205,0,0,205,1,0,0,"SIN DIFERENCIAS"],
["C122","dh-122","CAJERO DE EJEMPLO 2",132,0,0,0,132,1,132,0,"SIN DIFERENCIAS"],
["C108","dh-108","CAJERO DE EJEMPLO 1",50,0,0,0,50,1,50,0,"SIN DIFERENCIAS"],
["C88","dh-88","CAJERO DE EJEMPLO 3",0,50,0,0,50,2,0,0,"SIN DIFERENCIAS"],
["C82","dh-82","CAJERO DE EJEMPLO 3",0,0,201,0,201,1,0,0,"SIN DIFERENCIAS"],
["C76","dh-76","CAJERO DE EJEMPLO 3",450,0,0,0,450,1,450,0,"SIN DIFERENCIAS"],
["C70","dh-70","CAJERO DE EJEMPLO 3",0,0,0,212.5,212.5,1,0,0,"SIN DIFERENCIAS"],
["C64","dh-64","CAJERO DE EJEMPLO 3",0,165,0,0,165,1,0,0,"SIN DIFERENCIAS"],
["C58","dh-58","CAJERO DE EJEMPLO 3",450,0,0,0,450,1,455,5,"DIFERENCIA DE CAMBIO EN CAJA"],
["C52","dh-52","CAJERO DE EJEMPLO 3",100,0,0,0,100,1,100,0,"SIN DIFERENCIAS"],
["C46","dh-46","CAJERO DE EJEMPLO 3",0,81,0,0,81,1,0,0,"SIN DIFERENCIAS"],
["C25","dh-25","CAJERO DE EJEMPLO 3",100,0,50,0,150,2,100,0,"SIN DIFERENCIAS"],
["C24","dh-24","CAJERO DE EJEMPLO 1",108,0,0,235,343,2,108,0,"SIN DIFERENCIAS"],
["C23","dh-23","CAJERO DE EJEMPLO 2",2405,215,0,0,2620,3,2405,0,"SIN DIFERENCIAS"],
["C22","dh-22","CAJERO DE EJEMPLO 3",120,110,520,0,750,3,110,-10,"DIFERENCIA DE CAMBIO EN CAJA"],
["C21","dh-21","CAJERO DE EJEMPLO 1",150,0,0,250,400,2,150,0,"SIN DIFERENCIAS"],
["C20","dh-20","CAJERO DE EJEMPLO 2",1750,630,0,0,2380,3,1755,5,"DIFERENCIA DE CAMBIO EN CAJA"],
["C19","dh-19","CAJERO DE EJEMPLO 3",525,800,390,0,1715,4,525,0,"SIN DIFERENCIAS"],
["C18","dh-18","CAJERO DE EJEMPLO 1",3000,201,0,450,3651,3,3000,0,"SIN DIFERENCIAS"],
["C17","dh-17","CAJERO DE EJEMPLO 2",1010,0,0,0,1010,3,1010,0,"SIN DIFERENCIAS"],
["C16","dh-16","CAJERO DE EJEMPLO 3",1980,0,145,675,2800,5,1980,0,"SIN DIFERENCIAS"],
["C15","dh-15","CAJERO DE EJEMPLO 1",1272.5,0,0,0,1272.5,4,1272.5,0,"SIN DIFERENCIAS"],
["C14","dh-14","CAJERO DE EJEMPLO 2",450,176,0,0,626,4,440,-10,"DIFERENCIA DE CAMBIO EN CAJA"],
["C13","dh-13","CAJERO DE EJEMPLO 3",200,0,0,0,200,3,200,0,"SIN DIFERENCIAS"],
["C12","dh-12","CAJERO DE EJEMPLO 1",0,0,112.5,120,232.5,4,0,0,"SIN DIFERENCIAS"],
["C11","dh-11","CAJERO DE EJEMPLO 2",100,100,0,0,200,4,100,0,"SIN DIFERENCIAS"],
["C10","dh-10","CAJERO DE EJEMPLO 3",0,0,450,450,900,4,0,0,"SIN DIFERENCIAS"],
["C9","dh-9","CAJERO DE EJEMPLO 1",135,250,0,0,385,3,135,0,"SIN DIFERENCIAS"],
["C8","dh-8","CAJERO DE EJEMPLO 2",198,0,0,0,198,4,198,0,"SIN DIFERENCIAS"],
["C7","dh-7","CAJERO DE EJEMPLO 3",125,187.5,0,0,312.5,4,125,0,"SIN DIFERENCIAS"],
["C6","dh-6","CAJERO DE EJEMPLO 1",170,0,0,0,170,4,160,-10,"DIFERENCIA DE CAMBIO EN CAJA"],
["C5","dh-5","CAJERO DE EJEMPLO 2",50,165,0,0,215,2,50,0,"SIN DIFERENCIAS"],
["C4","dh-4","CAJERO DE EJEMPLO 3",630,145,0,0,775,2,635,5,"DIFERENCIA DE CAMBIO EN CAJA"],
["C3","dh-3","CAJERO DE EJEMPLO 1",195,0,75,0,270,2,195,0,"SIN DIFERENCIAS"],
["C2","dh-2","CAJERO DE EJEMPLO 2",450,0,0,830,1280,2,450,0,"SIN DIFERENCIAS"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_cobros', 'fecha,paciente_id,cita_id,consulta_id,aseguradora_id,tipo,total,parte_paciente,parte_aseguradora,forma,referencia,nit,nombre_factura,estado,cajero,cierre_id,reclamo_id', $j$[
["V1","dh-206","@hos_pacientes:1","@cli_citas:V1","@cli_consultas:V1","@hos_aseguradoras:1","SERVICIOS",635,150,485,"EFECTIVO",null,"CF","ROBERTO CASTAÑEDA LUNA","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C206","@cli_reclamos:A1"],
["V2","dh-192","@hos_pacientes:2","@cli_citas:V2","@cli_consultas:V2","@hos_aseguradoras:2","SERVICIOS",540,155,385,"TARJETA","REF-5001","CF","SILVIA MONTENEGRO DÍAZ","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C192","@cli_reclamos:A2"],
["V3","dh-178","@hos_pacientes:4","@cli_citas:V3","@cli_consultas:V3","@hos_aseguradoras:4","SERVICIOS",500,110,390,"EFECTIVO",null,"CF","DIEGO PALENCIA ROSAS","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C178","@cli_reclamos:A4"],
["V4","dh-164","@hos_pacientes:9","@cli_citas:V4","@cli_consultas:V4","@hos_aseguradoras:8","SERVICIOS",920,225,695,"TRANSFERENCIA","REF-5003","CF","ANDREA VALENZUELA CHACÓN","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C164","@cli_reclamos:A8"],
["V5","dh-150","@hos_pacientes:5","@cli_citas:V5","@cli_consultas:V5","@hos_aseguradoras:5","SERVICIOS",705,185,520,"EFECTIVO",null,"CF","MARGARITA SOLARES VEGA","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C150","@cli_reclamos:A5"],
["PQ8","dh-150","@hos_pacientes:13",null,null,null,"PAQUETE",320,320,0,"CHEQUE","REF-5005","CF","BRENDA SANTIZO GIRÓN","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C150",null],
["V6","dh-136","@hos_pacientes:7","@cli_citas:V6","@cli_consultas:V6","@hos_aseguradoras:7","SERVICIOS",1115,205,910,"TARJETA","REF-5006","CF","GABRIELA TELLO ARREAGA","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C136","@cli_reclamos:A7"],
["V7","dh-122","@hos_pacientes:3","@cli_citas:V7","@cli_consultas:V7","@hos_aseguradoras:3","SERVICIOS",775,132,643,"EFECTIVO",null,"CF","ESTEBAN QUIROA MÉNDEZ","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C122","@cli_reclamos:A3"],
["V8","dh-108","@hos_pacientes:6","@cli_citas:V8","@cli_consultas:V8","@hos_aseguradoras:6","SERVICIOS",215,50,165,"EFECTIVO",null,"CF","FERNANDO IBARRA LEMUS","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C108","@cli_reclamos:A6"],
["V9","dh-88","@hos_pacientes:14","@cli_citas:V9","@cli_consultas:V9","@hos_aseguradoras:3","SERVICIOS",215,50,165,"TARJETA","REF-5009","CF","DANIELA ARGUETA MUÑOZ","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C88","@cli_reclamos:R3"],
["V10","dh-88","@hos_pacientes:13","@cli_citas:V10","@cli_consultas:V10",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","BRENDA SANTIZO GIRÓN","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C88",null],
["V11","dh-82","@hos_pacientes:5","@cli_citas:V11","@cli_consultas:V11","@hos_aseguradoras:5","SERVICIOS",785,201,584,"TRANSFERENCIA","REF-5011","CF","MARGARITA SOLARES VEGA","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C82","@cli_reclamos:R5"],
["V12","dh-76","@hos_pacientes:8","@cli_citas:V12","@cli_consultas:V12",null,"SERVICIOS",450,450,0,"EFECTIVO",null,"CF","MANUEL ORDÓÑEZ PINTO","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C76",null],
["V13","dh-70","@hos_pacientes:6","@cli_citas:V13","@cli_consultas:V13","@hos_aseguradoras:6","SERVICIOS",960,212.5,747.5,"CHEQUE","REF-5013","CF","FERNANDO IBARRA LEMUS","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C70","@cli_reclamos:R6"],
["V14","dh-64","@hos_pacientes:12","@cli_citas:V14","@cli_consultas:V14","@hos_aseguradoras:2","SERVICIOS",590,165,425,"TARJETA","REF-5014","CF","LORENA MAZARIEGOS CRUZ","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C64","@cli_reclamos:R2"],
["V15","dh-58","@hos_pacientes:RN1","@cli_citas:V15","@cli_consultas:V15",null,"SERVICIOS",450,450,0,"EFECTIVO",null,"CF","VALENTINA VALENZUELA CHACÓN","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C58",null],
["V16","dh-52","@hos_pacientes:7","@cli_citas:V16","@cli_consultas:V16","@hos_aseguradoras:7","SERVICIOS",415,100,315,"EFECTIVO",null,"CF","GABRIELA TELLO ARREAGA","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C52","@cli_reclamos:R7"],
["V17","dh-46","@hos_pacientes:3","@cli_citas:V17","@cli_consultas:V17","@hos_aseguradoras:3","SERVICIOS",435,81,354,"TARJETA","REF-5017","CF","ESTEBAN QUIROA MÉNDEZ","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C46","@cli_reclamos:R3"],
["V18","dh-25","@hos_pacientes:10","@cli_citas:V18","@cli_consultas:V18","@hos_aseguradoras:1","SERVICIOS",385,100,285,"EFECTIVO",null,"CF","KARLA JUÁREZ BONILLA","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C25","@cli_reclamos:R1"],
["V19","dh-25","@hos_pacientes:6","@cli_citas:V19","@cli_consultas:V19","@hos_aseguradoras:6","SERVICIOS",215,50,165,"TRANSFERENCIA","REF-5019","CF","FERNANDO IBARRA LEMUS","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C25","@cli_reclamos:R6"],
["V20","dh-24","@hos_pacientes:1","@cli_citas:V20","@cli_consultas:V20","@hos_aseguradoras:1","SERVICIOS",425,108,317,"EFECTIVO",null,"CF","ROBERTO CASTAÑEDA LUNA","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C24","@cli_reclamos:R1"],
["V21","dh-24","@hos_pacientes:5","@cli_citas:V21","@cli_consultas:V21","@hos_aseguradoras:5","SERVICIOS",955,235,720,"CHEQUE","REF-5021","CF","MARGARITA SOLARES VEGA","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C24","@cli_reclamos:R5"],
["V22","dh-23","@hos_pacientes:2","@cli_citas:V22","@cli_consultas:V22","@hos_aseguradoras:2","SERVICIOS",840,215,625,"TARJETA","REF-5022","CF","SILVIA MONTENEGRO DÍAZ","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C23","@cli_reclamos:R2"],
["V23","dh-23","@hos_pacientes:12","@cli_citas:V23","@cli_consultas:V23","@hos_aseguradoras:2","SERVICIOS",390,125,265,"EFECTIVO",null,"CF","LORENA MAZARIEGOS CRUZ","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C23","@cli_reclamos:R2"],
["PQ3","dh-23","@hos_pacientes:14",null,null,null,"PAQUETE",2280,2280,0,"EFECTIVO",null,"CF","DANIELA ARGUETA MUÑOZ","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C23",null],
["V24","dh-22","@hos_pacientes:4","@cli_citas:V24","@cli_consultas:V24","@hos_aseguradoras:4","SERVICIOS",500,110,390,"TARJETA","REF-5025","CF","DIEGO PALENCIA ROSAS","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C22","@cli_reclamos:R4"],
["V25","dh-22","@hos_pacientes:3","@cli_citas:V25","@cli_consultas:V25","@hos_aseguradoras:3","SERVICIOS",695,120,575,"EFECTIVO",null,"CF","ESTEBAN QUIROA MÉNDEZ","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C22","@cli_reclamos:R3"],
["PQ6","dh-22","@hos_pacientes:11",null,null,null,"PAQUETE",520,520,0,"TRANSFERENCIA","REF-5027","CF","PAOLA ESCOBAR TRUJILLO","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C22",null],
["V26","dh-21","@hos_pacientes:14","@cli_citas:V26","@cli_consultas:V26","@hos_aseguradoras:3","SERVICIOS",895,150,745,"EFECTIVO",null,"CF","DANIELA ARGUETA MUÑOZ","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C21","@cli_reclamos:R3"],
["V27","dh-21","@hos_pacientes:13","@cli_citas:V27","@cli_consultas:V27",null,"SERVICIOS",250,250,0,"CHEQUE","REF-5029","CF","BRENDA SANTIZO GIRÓN","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C21",null],
["V28","dh-20","@hos_pacientes:11","@cli_citas:V28","@cli_consultas:V28",null,"SERVICIOS",630,630,0,"TARJETA","REF-5030","CF","PAOLA ESCOBAR TRUJILLO","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C20",null],
["V29","dh-20","@hos_pacientes:6","@cli_citas:V29","@cli_consultas:V29","@hos_aseguradoras:6","SERVICIOS",710,150,560,"EFECTIVO",null,"CF","FERNANDO IBARRA LEMUS","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C20","@cli_reclamos:R6"],
["PQ5","dh-20","@hos_pacientes:3",null,null,null,"PAQUETE",1600,1600,0,"EFECTIVO",null,"CF","ESTEBAN QUIROA MÉNDEZ","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C20",null],
["V30","dh-19","@hos_pacientes:8","@cli_citas:V30","@cli_consultas:V30",null,"SERVICIOS",800,800,0,"TARJETA","REF-5033","CF","MANUEL ORDÓÑEZ PINTO","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C19",null],
["V31","dh-19","@hos_pacientes:1","@cli_citas:V31","@cli_consultas:V31","@hos_aseguradoras:1","SERVICIOS",385,100,285,"EFECTIVO",null,"CF","ROBERTO CASTAÑEDA LUNA","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C19","@cli_reclamos:R1"],
["PQ1","dh-19","@hos_pacientes:6",null,null,null,"PAQUETE",390,390,0,"TRANSFERENCIA","REF-5035","CF","FERNANDO IBARRA LEMUS","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C19",null],
["PQ2","dh-19","@hos_pacientes:4",null,null,null,"PAQUETE",425,425,0,"EFECTIVO",null,"CF","DIEGO PALENCIA ROSAS","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C19",null],
["V32","dh-18","@hos_pacientes:RN1","@cli_citas:V32","@cli_consultas:V32",null,"SERVICIOS",450,450,0,"CHEQUE","REF-5037","CF","VALENTINA VALENZUELA CHACÓN","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C18",null],
["V33","dh-18","@hos_pacientes:9","@cli_citas:V33","@cli_consultas:V33","@hos_aseguradoras:8","SERVICIOS",800,201,599,"TARJETA","REF-5038","CF","ANDREA VALENZUELA CHACÓN","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C18","@cli_reclamos:R8"],
["PQ4","dh-18","@hos_pacientes:2",null,null,null,"PAQUETE",3000,3000,0,"EFECTIVO",null,"CF","SILVIA MONTENEGRO DÍAZ","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C18",null],
["V34","dh-17","@hos_pacientes:16","@cli_citas:V34","@cli_consultas:V34",null,"SERVICIOS",950,950,0,"EFECTIVO",null,"CF","XIMENA LEMUS CORADO","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C17",null],
["V35","dh-17","@hos_pacientes:14","@cli_citas:V35","@cli_consultas:V35",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","DANIELA ARGUETA MUÑOZ","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C17",null],
["V36","dh-17","@hos_pacientes:10","@cli_citas:V36","@cli_consultas:V36","@hos_aseguradoras:1","SERVICIOS",265,60,205,"EFECTIVO",null,"CF","KARLA JUÁREZ BONILLA","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C17","@cli_reclamos:R1"],
["V37","dh-16","@hos_pacientes:9","@cli_citas:V37","@cli_consultas:V37","@hos_aseguradoras:8","SERVICIOS",520,145,375,"TRANSFERENCIA","REF-5043","CF","ANDREA VALENZUELA CHACÓN","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C16","@cli_reclamos:R8"],
["V38","dh-16","@hos_pacientes:11","@cli_citas:V38","@cli_consultas:V38",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","PAOLA ESCOBAR TRUJILLO","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C16",null],
["V39","dh-16","@hos_pacientes:8","@cli_citas:V39","@cli_consultas:V39",null,"SERVICIOS",675,675,0,"CHEQUE","REF-5045","CF","MANUEL ORDÓÑEZ PINTO","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C16",null],
["V40","dh-16","@hos_pacientes:3","@cli_citas:V40","@cli_consultas:V40",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","ESTEBAN QUIROA MÉNDEZ","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C16",null],
["PQ7","dh-16","@hos_pacientes:9",null,null,null,"PAQUETE",1980,1980,0,"EFECTIVO",null,"CF","ANDREA VALENZUELA CHACÓN","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C16",null],
["V41","dh-15","@hos_pacientes:7","@cli_citas:V41","@cli_consultas:V41","@hos_aseguradoras:7","SERVICIOS",565,122.5,442.5,"EFECTIVO",null,"CF","GABRIELA TELLO ARREAGA","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C15","@cli_reclamos:R7"],
["V42","dh-15","@hos_pacientes:6","@cli_citas:V42","@cli_consultas:V42",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","FERNANDO IBARRA LEMUS","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C15",null],
["V43","dh-15","@hos_pacientes:11","@cli_citas:V43","@cli_consultas:V43",null,"SERVICIOS",1150,1150,0,"EFECTIVO",null,"CF","PAOLA ESCOBAR TRUJILLO","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C15",null],
["V44","dh-15","@hos_pacientes:2","@cli_citas:V44","@cli_consultas:V44",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","SILVIA MONTENEGRO DÍAZ","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C15",null],
["V45","dh-14","@hos_pacientes:RN2","@cli_citas:V45","@cli_consultas:V45",null,"SERVICIOS",450,450,0,"EFECTIVO",null,"CF","MATEO JUÁREZ BONILLA","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C14",null],
["V46","dh-14","@hos_pacientes:4","@cli_citas:V46","@cli_consultas:V46",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","DIEGO PALENCIA ROSAS","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C14",null],
["V47","dh-14","@hos_pacientes:1","@cli_citas:V47","@cli_consultas:V47","@hos_aseguradoras:1","SERVICIOS",765,176,589,"TARJETA","REF-5054","CF","ROBERTO CASTAÑEDA LUNA","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C14","@cli_reclamos:R1"],
["V48","dh-14","@hos_pacientes:9","@cli_citas:V48","@cli_consultas:V48",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","ANDREA VALENZUELA CHACÓN","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C14",null],
["V49","dh-13","@hos_pacientes:15","@cli_citas:V49","@cli_consultas:V49","@hos_aseguradoras:4","SERVICIOS",900,150,750,"EFECTIVO",null,"CF","MÓNICA RECINOS PÉREZ","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C13","@cli_reclamos:R4"],
["V50","dh-13","@hos_pacientes:14","@cli_citas:V50","@cli_consultas:V50",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","DANIELA ARGUETA MUÑOZ","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C13",null],
["V51","dh-13","@hos_pacientes:7","@cli_citas:V51","@cli_consultas:V51","@hos_aseguradoras:7","SERVICIOS",215,50,165,"EFECTIVO",null,"CF","GABRIELA TELLO ARREAGA","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C13","@cli_reclamos:R7"],
["V52","dh-12","@hos_pacientes:3","@cli_citas:V52","@cli_consultas:V52","@hos_aseguradoras:3","SERVICIOS",645,112.5,532.5,"TRANSFERENCIA","REF-5059","CF","ESTEBAN QUIROA MÉNDEZ","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C12","@cli_reclamos:R3"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_cobros', 'fecha,paciente_id,cita_id,consulta_id,aseguradora_id,tipo,total,parte_paciente,parte_aseguradora,forma,referencia,nit,nombre_factura,estado,cajero,cierre_id,reclamo_id', $j$[
["V53","dh-12","@hos_pacientes:11","@cli_citas:V53","@cli_consultas:V53",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","PAOLA ESCOBAR TRUJILLO","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C12",null],
["V54","dh-12","@hos_pacientes:3","@cli_citas:V54","@cli_consultas:V54","@hos_aseguradoras:3","SERVICIOS",695,120,575,"CHEQUE","REF-5061","CF","ESTEBAN QUIROA MÉNDEZ","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C12","@cli_reclamos:R3"],
["V55","dh-12","@hos_pacientes:3","@cli_citas:V55","@cli_consultas:V55",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","ESTEBAN QUIROA MÉNDEZ","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C12",null],
["V56","dh-11","@hos_pacientes:10","@cli_citas:V56","@cli_consultas:V56","@hos_aseguradoras:1","SERVICIOS",385,100,285,"EFECTIVO",null,"CF","KARLA JUÁREZ BONILLA","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C11","@cli_reclamos:R1"],
["V57","dh-11","@hos_pacientes:6","@cli_citas:V57","@cli_consultas:V57",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","FERNANDO IBARRA LEMUS","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C11",null],
["V58","dh-11","@hos_pacientes:10","@cli_citas:V58","@cli_consultas:V58","@hos_aseguradoras:1","SERVICIOS",385,100,285,"TARJETA","REF-5065","CF","KARLA JUÁREZ BONILLA","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C11","@cli_reclamos:R1"],
["V59","dh-11","@hos_pacientes:2","@cli_citas:V59","@cli_consultas:V59",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","SILVIA MONTENEGRO DÍAZ","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C11",null],
["V60","dh-10","@hos_pacientes:RN3","@cli_citas:V60","@cli_consultas:V60",null,"SERVICIOS",450,450,0,"TRANSFERENCIA","REF-5067","CF","SOFÍA ESCOBAR TRUJILLO","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C10",null],
["V61","dh-10","@hos_pacientes:4","@cli_citas:V61","@cli_consultas:V61",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","DIEGO PALENCIA ROSAS","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C10",null],
["V62","dh-10","@hos_pacientes:16","@cli_citas:V62","@cli_consultas:V62",null,"SERVICIOS",450,450,0,"CHEQUE","REF-5069","CF","XIMENA LEMUS CORADO","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C10",null],
["V63","dh-10","@hos_pacientes:9","@cli_citas:V63","@cli_consultas:V63",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","ANDREA VALENZUELA CHACÓN","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C10",null],
["V64","dh-9","@hos_pacientes:9","@cli_citas:V64","@cli_consultas:V64","@hos_aseguradoras:8","SERVICIOS",470,135,335,"EFECTIVO",null,"CF","ANDREA VALENZUELA CHACÓN","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C9","@cli_reclamos:R8"],
["V65","dh-9","@hos_pacientes:14","@cli_citas:V65","@cli_consultas:V65",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","DANIELA ARGUETA MUÑOZ","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C9",null],
["V66","dh-9","@hos_pacientes:11","@cli_citas:V66","@cli_consultas:V66",null,"SERVICIOS",250,250,0,"TARJETA","REF-5073","CF","PAOLA ESCOBAR TRUJILLO","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C9",null],
["V67","dh-8","@hos_pacientes:1","@cli_citas:V67","@cli_consultas:V67","@hos_aseguradoras:1","SERVICIOS",170,48,122,"EFECTIVO",null,"CF","ROBERTO CASTAÑEDA LUNA","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C8","@cli_reclamos:R1"],
["V68","dh-8","@hos_pacientes:11","@cli_citas:V68","@cli_consultas:V68",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","PAOLA ESCOBAR TRUJILLO","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C8",null],
["V69","dh-8","@hos_pacientes:5","@cli_citas:V69","@cli_consultas:V69","@hos_aseguradoras:5","SERVICIOS",680,150,530,"EFECTIVO",null,"CF","MARGARITA SOLARES VEGA","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C8","@cli_reclamos:R5"],
["V70","dh-8","@hos_pacientes:3","@cli_citas:V70","@cli_consultas:V70",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","ESTEBAN QUIROA MÉNDEZ","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C8",null],
["V71","dh-7","@hos_pacientes:6","@cli_citas:V71","@cli_consultas:V71","@hos_aseguradoras:6","SERVICIOS",860,187.5,672.5,"TARJETA","REF-5078","CF","FERNANDO IBARRA LEMUS","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C7",null],
["V72","dh-7","@hos_pacientes:6","@cli_citas:V72","@cli_consultas:V72",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","FERNANDO IBARRA LEMUS","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C7",null],
["V73","dh-7","@hos_pacientes:2","@cli_citas:V73","@cli_consultas:V73","@hos_aseguradoras:2","SERVICIOS",390,125,265,"EFECTIVO",null,"CF","SILVIA MONTENEGRO DÍAZ","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C7",null],
["V74","dh-7","@hos_pacientes:2","@cli_citas:V74","@cli_consultas:V74",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","SILVIA MONTENEGRO DÍAZ","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C7",null],
["V75","dh-6","@hos_pacientes:4","@cli_citas:V75","@cli_consultas:V75","@hos_aseguradoras:4","SERVICIOS",130,40,90,"EFECTIVO",null,"CF","DIEGO PALENCIA ROSAS","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C6",null],
["V76","dh-6","@hos_pacientes:4","@cli_citas:V76","@cli_consultas:V76",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","DIEGO PALENCIA ROSAS","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C6",null],
["V77","dh-6","@hos_pacientes:4","@cli_citas:V77","@cli_consultas:V77","@hos_aseguradoras:4","SERVICIOS",700,130,570,"EFECTIVO",null,"CF","DIEGO PALENCIA ROSAS","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C6",null],
["V78","dh-6","@hos_pacientes:9","@cli_citas:V78","@cli_consultas:V78",null,"SERVICIOS",0,0,0,"SIN COBRO",null,"CF","ANDREA VALENZUELA CHACÓN","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C6",null],
["V79","dh-5","@hos_pacientes:12","@cli_citas:V79","@cli_consultas:V79","@hos_aseguradoras:2","SERVICIOS",590,165,425,"TARJETA","REF-5086","CF","LORENA MAZARIEGOS CRUZ","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C5",null],
["V80","dh-5","@hos_pacientes:15","@cli_citas:V80","@cli_consultas:V80","@hos_aseguradoras:4","SERVICIOS",215,50,165,"EFECTIVO",null,"CF","MÓNICA RECINOS PÉREZ","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C5",null],
["V81","dh-4","@hos_pacientes:8","@cli_citas:V81","@cli_consultas:V81",null,"SERVICIOS",630,630,0,"EFECTIVO",null,"CF","MANUEL ORDÓÑEZ PINTO","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C4",null],
["V82","dh-4","@hos_pacientes:7","@cli_citas:V82","@cli_consultas:V82","@hos_aseguradoras:7","SERVICIOS",715,145,570,"TARJETA","REF-5089","CF","GABRIELA TELLO ARREAGA","PAGADO","CAJERO DE EJEMPLO 3","@cli_cierres_caja:C4",null],
["V83","dh-3","@hos_pacientes:12","@cli_citas:V83","@cli_consultas:V83","@hos_aseguradoras:2","SERVICIOS",740,195,545,"EFECTIVO",null,"CF","LORENA MAZARIEGOS CRUZ","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C3",null],
["V84","dh-3","@hos_pacientes:6","@cli_citas:V84","@cli_consultas:V84","@hos_aseguradoras:6","SERVICIOS",410,75,335,"TRANSFERENCIA","REF-5091","CF","FERNANDO IBARRA LEMUS","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C3",null],
["V85","dh-2","@hos_pacientes:RN5","@cli_citas:V85","@cli_consultas:V85",null,"SERVICIOS",450,450,0,"EFECTIVO",null,"CF","ISABELLA SANTIZO GIRÓN","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C2",null],
["V86","dh-2","@hos_pacientes:8","@cli_citas:V86","@cli_consultas:V86",null,"SERVICIOS",830,830,0,"CHEQUE","REF-5093","CF","MANUEL ORDÓÑEZ PINTO","PAGADO","CAJERO DE EJEMPLO 2","@cli_cierres_caja:C2",null],
["V87","hoy","@hos_pacientes:9","@cli_citas:V87","@cli_consultas:V87","@hos_aseguradoras:8","SERVICIOS",520,145,375,"TARJETA","REF-5094","CF","ANDREA VALENZUELA CHACÓN","PAGADO","CAJERO DE EJEMPLO 1",null,null],
["V88","hoy","@hos_pacientes:10","@cli_citas:V88","@cli_consultas:V88","@hos_aseguradoras:1","SERVICIOS",735,170,565,"EFECTIVO",null,"CF","KARLA JUÁREZ BONILLA","PAGADO","CAJERO DE EJEMPLO 1",null,null]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_cobro_lineas', 'cobro_id,servicio_id,tipo,descripcion,medico_id,cantidad,precio,total,parte_paciente,parte_aseguradora,paquete_vendido_id,reconocido,honorario_liq_id', $j$[
["V1-0","@cli_cobros:V1","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:1",1,385,385,100,285,null,0,"@cli_honorarios:ANT1"],
["V1-1","@cli_cobros:V1","@@cli_servicios:PRO-05","PROCEDIMIENTO","ELECTROCARDIOGRAMA","@hos_medicos:1",1,250,250,50,200,null,0,"@cli_honorarios:ANT1"],
["V2-0","@cli_cobros:V2","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:2",1,390,390,125,265,null,0,"@cli_honorarios:ANT2"],
["V2-1","@cli_cobros:V2","@@cli_servicios:PRO-01","PROCEDIMIENTO","CURACIÓN","@hos_medicos:2",1,150,150,30,120,null,0,"@cli_honorarios:ANT2"],
["V3-0","@cli_cobros:V3","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:3",1,400,400,100,300,null,0,"@cli_honorarios:ANT3"],
["V3-1","@cli_cobros:V3","@@cli_servicios:PRO-03","PROCEDIMIENTO","NEBULIZACIÓN","@hos_medicos:3",1,100,100,10,90,null,0,null],
["V4-0","@cli_cobros:V4","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:4",1,420,420,125,295,null,0,"@cli_honorarios:ANT4"],
["V4-1","@cli_cobros:V4","@cli_servicios:4","IMAGEN","ULTRASONIDO OBSTÉTRICO","@hos_medicos:4",1,500,500,100,400,null,0,null],
["V5-0","@cli_cobros:V5","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:5",1,405,405,125,280,null,0,"@cli_honorarios:ANT5"],
["V5-1","@cli_cobros:V5","@@cli_servicios:IMG-01","IMAGEN","RAYOS X","@hos_medicos:5",1,300,300,60,240,null,0,null],
["PQ8-0","@cli_cobros:PQ8","@@cli_servicios:PRO-04","PAQUETE","PAQUETE TRATAMIENTO INYECTABLE (10 sesiones)",null,1,320,320,320,0,"@cli_paquetes_vendidos:8",0,null],
["V6-0","@cli_cobros:V6","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:6",1,415,415,100,315,null,0,"@cli_honorarios:ANT6"],
["V6-1","@cli_cobros:V6","@cli_servicios:2","PROCEDIMIENTO","INFILTRACIÓN PARA EL DOLOR","@hos_medicos:6",1,700,700,105,595,null,0,"@cli_honorarios:ANT6"],
["V7-0","@cli_cobros:V7","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:7",1,395,395,75,320,null,0,"@cli_honorarios:ANT7"],
["V7-1","@cli_cobros:V7","@cli_servicios:3","PROCEDIMIENTO","ESPIROMETRÍA","@hos_medicos:7",1,380,380,57,323,null,0,"@cli_honorarios:ANT7"],
["V8-0","@cli_cobros:V8","@@cli_servicios:CEX-01","CONSULTA","CONSULTA MEDICINA GENERAL","@hos_medicos:8",1,215,215,50,165,null,0,"@cli_honorarios:ANT8"],
["V9-0","@cli_cobros:V9","@@cli_servicios:CEX-01","CONSULTA","CONSULTA MEDICINA GENERAL","@hos_medicos:8",1,215,215,50,165,null,0,"@cli_honorarios:ANT8"],
["V10-0","@cli_cobros:V10","@@cli_servicios:PRO-04","PROCEDIMIENTO","INYECCIÓN INTRAMUSCULAR","@hos_medicos:8",1,40,0,0,0,"@cli_paquetes_vendidos:8",32,null],
["V11-0","@cli_cobros:V11","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:7",1,405,405,125,280,null,0,"@cli_honorarios:ANT7"],
["V11-1","@cli_cobros:V11","@cli_servicios:3","PROCEDIMIENTO","ESPIROMETRÍA","@hos_medicos:7",1,380,380,76,304,null,0,"@cli_honorarios:ANT7"],
["V12-0","@cli_cobros:V12","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:6",1,450,450,450,0,null,0,"@cli_honorarios:ANT6"],
["V13-0","@cli_cobros:V13","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:5",1,410,410,75,335,null,0,"@cli_honorarios:ANT5"],
["V13-1","@cli_cobros:V13","@cli_servicios:6","PROCEDIMIENTO","COLOCACIÓN DE YESO","@hos_medicos:5",1,550,550,137.5,412.5,null,0,"@cli_honorarios:ANT5"],
["V14-0","@cli_cobros:V14","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:4",1,390,390,125,265,null,0,"@cli_honorarios:ANT4"],
["V14-1","@cli_cobros:V14","@cli_servicios:5","LABORATORIO","PAPANICOLAOU","@hos_medicos:4",1,200,200,40,160,null,0,null],
["V15-0","@cli_cobros:V15","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:3",1,450,450,450,0,null,0,"@cli_honorarios:ANT3"],
["V16-0","@cli_cobros:V16","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:2",1,415,415,100,315,null,0,"@cli_honorarios:ANT2"],
["V17-0","@cli_cobros:V17","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:1",1,395,395,75,320,null,0,"@cli_honorarios:ANT1"],
["V17-1","@cli_cobros:V17","@@cli_servicios:LAB-02","LABORATORIO","GLUCOSA EN AYUNAS","@hos_medicos:1",1,40,40,6,34,null,0,null],
["V18-0","@cli_cobros:V18","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:4",1,385,385,100,285,null,0,"@cli_honorarios:MES4"],
["V19-0","@cli_cobros:V19","@@cli_servicios:CEX-01","CONSULTA","CONSULTA MEDICINA GENERAL","@hos_medicos:8",1,215,215,50,165,null,0,"@cli_honorarios:MES8"],
["V20-0","@cli_cobros:V20","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:1",1,385,385,100,285,null,0,"@cli_honorarios:MES1"],
["V20-1","@cli_cobros:V20","@@cli_servicios:LAB-02","LABORATORIO","GLUCOSA EN AYUNAS","@hos_medicos:1",1,40,40,8,32,null,0,null],
["V21-0","@cli_cobros:V21","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:5",1,405,405,125,280,null,0,"@cli_honorarios:MES5"],
["V21-1","@cli_cobros:V21","@cli_servicios:6","PROCEDIMIENTO","COLOCACIÓN DE YESO","@hos_medicos:5",1,550,550,110,440,null,0,"@cli_honorarios:MES5"],
["V22-0","@cli_cobros:V22","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:2",1,390,390,125,265,null,0,"@cli_honorarios:MES2"],
["V22-1","@cli_cobros:V22","@@cli_servicios:IMG-02","IMAGEN","ULTRASONIDO","@hos_medicos:2",1,450,450,90,360,null,0,"@cli_honorarios:MES2"],
["V23-0","@cli_cobros:V23","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:6",1,390,390,125,265,null,0,"@cli_honorarios:MES6"],
["PQ3-0","@cli_cobros:PQ3","@@cli_servicios:CEX-02","PAQUETE","PAQUETE CONTROL PRENATAL (6 sesiones)",null,1,2280,2280,2280,0,"@cli_paquetes_vendidos:3",0,null],
["V24-0","@cli_cobros:V24","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:3",1,400,400,100,300,null,0,"@cli_honorarios:MES3"],
["V24-1","@cli_cobros:V24","@@cli_servicios:PRO-03","PROCEDIMIENTO","NEBULIZACIÓN","@hos_medicos:3",1,100,100,10,90,null,0,null],
["V25-0","@cli_cobros:V25","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:7",1,395,395,75,320,null,0,"@cli_honorarios:MES7"],
["V25-1","@cli_cobros:V25","@@cli_servicios:IMG-01","IMAGEN","RAYOS X","@hos_medicos:7",1,300,300,45,255,null,0,null],
["PQ6-0","@cli_cobros:PQ6","@@cli_servicios:CEX-03","PAQUETE","PAQUETE CONTROL DE DIABETES (4 sesiones)",null,1,520,520,520,0,"@cli_paquetes_vendidos:6",0,null],
["V26-0","@cli_cobros:V26","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:4",1,395,395,75,320,null,0,"@cli_honorarios:MES4"],
["V26-1","@cli_cobros:V26","@cli_servicios:4","IMAGEN","ULTRASONIDO OBSTÉTRICO","@hos_medicos:4",1,500,500,75,425,null,0,null],
["V27-0","@cli_cobros:V27","@@cli_servicios:CEX-01","CONSULTA","CONSULTA MEDICINA GENERAL","@hos_medicos:8",1,250,250,250,0,null,0,"@cli_honorarios:MES8"],
["V28-0","@cli_cobros:V28","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:1",1,450,450,450,0,null,0,"@cli_honorarios:MES1"],
["V28-1","@cli_cobros:V28","@@cli_servicios:LAB-03","LABORATORIO","PERFIL DE LÍPIDOS","@hos_medicos:1",1,180,180,180,0,null,0,null],
["V29-0","@cli_cobros:V29","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:5",1,410,410,75,335,null,0,"@cli_honorarios:MES5"],
["V29-1","@cli_cobros:V29","@@cli_servicios:IMG-01","IMAGEN","RAYOS X","@hos_medicos:5",1,300,300,75,225,null,0,null],
["PQ5-0","@cli_cobros:PQ5","@cli_servicios:1","PAQUETE","PAQUETE REHABILITACIÓN FÍSICA (8 sesiones)",null,1,1600,1600,1600,0,"@cli_paquetes_vendidos:5",0,null],
["V30-0","@cli_cobros:V30","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:2",1,450,450,450,0,null,0,"@cli_honorarios:MES2"],
["V30-1","@cli_cobros:V30","@@cli_servicios:PRO-02","PROCEDIMIENTO","SUTURA MENOR","@hos_medicos:2",1,350,350,350,0,null,0,"@cli_honorarios:MES2"],
["V31-0","@cli_cobros:V31","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:6",1,385,385,100,285,null,0,"@cli_honorarios:MES6"],
["PQ1-0","@cli_cobros:PQ1","@@cli_servicios:PRO-01","PAQUETE","PAQUETE CURACIONES AVANZADAS (3 sesiones)",null,1,390,390,390,0,"@cli_paquetes_vendidos:1",0,null],
["PQ2-0","@cli_cobros:PQ2","@@cli_servicios:PRO-03","PAQUETE","PAQUETE NEBULIZACIONES (5 sesiones)",null,1,425,425,425,0,"@cli_paquetes_vendidos:2",0,null],
["V32-0","@cli_cobros:V32","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:3",1,450,450,450,0,null,0,"@cli_honorarios:MES3"],
["V33-0","@cli_cobros:V33","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:7",1,420,420,125,295,null,0,"@cli_honorarios:MES7"],
["V33-1","@cli_cobros:V33","@cli_servicios:3","PROCEDIMIENTO","ESPIROMETRÍA","@hos_medicos:7",1,380,380,76,304,null,0,"@cli_honorarios:MES7"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_cobro_lineas', 'cobro_id,servicio_id,tipo,descripcion,medico_id,cantidad,precio,total,parte_paciente,parte_aseguradora,paquete_vendido_id,reconocido,honorario_liq_id', $j$[
["PQ4-0","@cli_cobros:PQ4","@cli_servicios:2","PAQUETE","PAQUETE TERAPIA DEL DOLOR (5 sesiones)",null,1,3000,3000,3000,0,"@cli_paquetes_vendidos:4",0,null],
["V34-0","@cli_cobros:V34","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:4",1,450,450,450,0,null,0,"@cli_honorarios:MES4"],
["V34-1","@cli_cobros:V34","@cli_servicios:4","IMAGEN","ULTRASONIDO OBSTÉTRICO","@hos_medicos:4",1,500,500,500,0,null,0,null],
["V35-0","@cli_cobros:V35","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:4",1,450,0,0,0,"@cli_paquetes_vendidos:3",380,"@cli_honorarios:MES4"],
["V36-0","@cli_cobros:V36","@@cli_servicios:CEX-01","CONSULTA","CONSULTA MEDICINA GENERAL","@hos_medicos:8",1,215,215,50,165,null,0,"@cli_honorarios:MES8"],
["V36-1","@cli_cobros:V36","@@cli_servicios:LAB-04","LABORATORIO","ORINA COMPLETA","@hos_medicos:8",1,50,50,10,40,null,0,null],
["V37-0","@cli_cobros:V37","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:1",1,420,420,125,295,null,0,"@cli_honorarios:MES1"],
["V37-1","@cli_cobros:V37","@@cli_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA","@hos_medicos:1",1,100,100,20,80,null,0,null],
["V38-0","@cli_cobros:V38","@@cli_servicios:CEX-03","RECONSULTA","RECONSULTA (MENOS DE 15 DÍAS)","@hos_medicos:1",1,150,0,0,0,"@cli_paquetes_vendidos:6",130,"@cli_honorarios:MES1"],
["V39-0","@cli_cobros:V39","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:5",1,450,450,450,0,null,0,"@cli_honorarios:MES5"],
["V39-1","@cli_cobros:V39","@cli_servicios:1","PROCEDIMIENTO","SESIÓN DE FISIOTERAPIA","@hos_medicos:5",1,225,225,225,0,null,0,"@cli_honorarios:MES5"],
["V40-0","@cli_cobros:V40","@cli_servicios:1","PROCEDIMIENTO","SESIÓN DE FISIOTERAPIA","@hos_medicos:5",1,225,0,0,0,"@cli_paquetes_vendidos:5",200,"@cli_honorarios:MES5"],
["PQ7-0","@cli_cobros:PQ7","@cli_servicios:3","PAQUETE","PAQUETE REHABILITACIÓN PULMONAR (6 sesiones)",null,1,1980,1980,1980,0,"@cli_paquetes_vendidos:7",0,null],
["V41-0","@cli_cobros:V41","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:2",1,415,415,100,315,null,0,"@cli_honorarios:MES2"],
["V41-1","@cli_cobros:V41","@@cli_servicios:PRO-01","PROCEDIMIENTO","CURACIÓN","@hos_medicos:2",1,150,150,22.5,127.5,null,0,"@cli_honorarios:MES2"],
["V42-0","@cli_cobros:V42","@@cli_servicios:PRO-01","PROCEDIMIENTO","CURACIÓN","@hos_medicos:2",1,150,0,0,0,"@cli_paquetes_vendidos:1",130,"@cli_honorarios:MES2"],
["V43-0","@cli_cobros:V43","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:6",1,450,450,450,0,null,0,"@cli_honorarios:MES6"],
["V43-1","@cli_cobros:V43","@cli_servicios:2","PROCEDIMIENTO","INFILTRACIÓN PARA EL DOLOR","@hos_medicos:6",1,700,700,700,0,null,0,"@cli_honorarios:MES6"],
["V44-0","@cli_cobros:V44","@cli_servicios:2","PROCEDIMIENTO","INFILTRACIÓN PARA EL DOLOR","@hos_medicos:6",1,700,0,0,0,"@cli_paquetes_vendidos:4",600,"@cli_honorarios:MES6"],
["V45-0","@cli_cobros:V45","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:3",1,450,450,450,0,null,0,"@cli_honorarios:MES3"],
["V46-0","@cli_cobros:V46","@@cli_servicios:PRO-03","PROCEDIMIENTO","NEBULIZACIÓN","@hos_medicos:3",1,100,0,0,0,"@cli_paquetes_vendidos:2",85,null],
["V47-0","@cli_cobros:V47","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:7",1,385,385,100,285,null,0,"@cli_honorarios:MES7"],
["V47-1","@cli_cobros:V47","@cli_servicios:3","PROCEDIMIENTO","ESPIROMETRÍA","@hos_medicos:7",1,380,380,76,304,null,0,"@cli_honorarios:MES7"],
["V48-0","@cli_cobros:V48","@cli_servicios:3","PROCEDIMIENTO","ESPIROMETRÍA","@hos_medicos:7",1,380,0,0,0,"@cli_paquetes_vendidos:7",330,"@cli_honorarios:MES7"],
["V49-0","@cli_cobros:V49","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:4",1,400,400,100,300,null,0,"@cli_honorarios:MES4"],
["V49-1","@cli_cobros:V49","@cli_servicios:4","IMAGEN","ULTRASONIDO OBSTÉTRICO","@hos_medicos:4",1,500,500,50,450,null,0,null],
["V50-0","@cli_cobros:V50","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:4",1,450,0,0,0,"@cli_paquetes_vendidos:3",380,"@cli_honorarios:MES4"],
["V51-0","@cli_cobros:V51","@@cli_servicios:CEX-01","CONSULTA","CONSULTA MEDICINA GENERAL","@hos_medicos:8",1,215,215,50,165,null,0,"@cli_honorarios:MES8"],
["V52-0","@cli_cobros:V52","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:1",1,395,395,75,320,null,0,"@cli_honorarios:MES1"],
["V52-1","@cli_cobros:V52","@@cli_servicios:PRO-05","PROCEDIMIENTO","ELECTROCARDIOGRAMA","@hos_medicos:1",1,250,250,37.5,212.5,null,0,"@cli_honorarios:MES1"],
["V53-0","@cli_cobros:V53","@@cli_servicios:CEX-03","RECONSULTA","RECONSULTA (MENOS DE 15 DÍAS)","@hos_medicos:1",1,150,0,0,0,"@cli_paquetes_vendidos:6",130,"@cli_honorarios:MES1"],
["V54-0","@cli_cobros:V54","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:5",1,395,395,75,320,null,0,"@cli_honorarios:MES5"],
["V54-1","@cli_cobros:V54","@@cli_servicios:IMG-01","IMAGEN","RAYOS X","@hos_medicos:5",1,300,300,45,255,null,0,null],
["V55-0","@cli_cobros:V55","@cli_servicios:1","PROCEDIMIENTO","SESIÓN DE FISIOTERAPIA","@hos_medicos:5",1,225,0,0,0,"@cli_paquetes_vendidos:5",200,"@cli_honorarios:MES5"],
["V56-0","@cli_cobros:V56","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:2",1,385,385,100,285,null,0,"@cli_honorarios:MES2"],
["V57-0","@cli_cobros:V57","@@cli_servicios:PRO-01","PROCEDIMIENTO","CURACIÓN","@hos_medicos:2",1,150,0,0,0,"@cli_paquetes_vendidos:1",130,"@cli_honorarios:MES2"],
["V58-0","@cli_cobros:V58","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:6",1,385,385,100,285,null,0,"@cli_honorarios:MES6"],
["V59-0","@cli_cobros:V59","@cli_servicios:2","PROCEDIMIENTO","INFILTRACIÓN PARA EL DOLOR","@hos_medicos:6",1,700,0,0,0,"@cli_paquetes_vendidos:4",600,"@cli_honorarios:MES6"],
["V60-0","@cli_cobros:V60","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:3",1,450,450,450,0,null,0,"@cli_honorarios:MES3"],
["V61-0","@cli_cobros:V61","@@cli_servicios:PRO-03","PROCEDIMIENTO","NEBULIZACIÓN","@hos_medicos:3",1,100,0,0,0,"@cli_paquetes_vendidos:2",85,null],
["V62-0","@cli_cobros:V62","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:7",1,450,450,450,0,null,0,"@cli_honorarios:MES7"],
["V63-0","@cli_cobros:V63","@cli_servicios:3","PROCEDIMIENTO","ESPIROMETRÍA","@hos_medicos:7",1,380,0,0,0,"@cli_paquetes_vendidos:7",330,"@cli_honorarios:MES7"],
["V64-0","@cli_cobros:V64","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:4",1,420,420,125,295,null,0,"@cli_honorarios:MES4"],
["V64-1","@cli_cobros:V64","@@cli_servicios:LAB-04","LABORATORIO","ORINA COMPLETA","@hos_medicos:4",1,50,50,10,40,null,0,null],
["V65-0","@cli_cobros:V65","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:4",1,450,0,0,0,"@cli_paquetes_vendidos:3",380,"@cli_honorarios:MES4"],
["V66-0","@cli_cobros:V66","@@cli_servicios:CEX-01","CONSULTA","CONSULTA MEDICINA GENERAL","@hos_medicos:8",1,250,250,250,0,null,0,"@cli_honorarios:MES8"],
["V67-0","@cli_cobros:V67","@@cli_servicios:CEX-03","RECONSULTA","RECONSULTA (MENOS DE 15 DÍAS)","@hos_medicos:1",1,130,130,40,90,null,0,"@cli_honorarios:MES1"],
["V67-1","@cli_cobros:V67","@@cli_servicios:LAB-02","LABORATORIO","GLUCOSA EN AYUNAS","@hos_medicos:1",1,40,40,8,32,null,0,null],
["V68-0","@cli_cobros:V68","@@cli_servicios:CEX-03","RECONSULTA","RECONSULTA (MENOS DE 15 DÍAS)","@hos_medicos:1",1,150,0,0,0,"@cli_paquetes_vendidos:6",130,"@cli_honorarios:MES1"],
["V69-0","@cli_cobros:V69","@@cli_servicios:CEX-03","RECONSULTA","RECONSULTA (MENOS DE 15 DÍAS)","@hos_medicos:5",1,130,130,40,90,null,0,"@cli_honorarios:MES5"],
["V69-1","@cli_cobros:V69","@cli_servicios:6","PROCEDIMIENTO","COLOCACIÓN DE YESO","@hos_medicos:5",1,550,550,110,440,null,0,"@cli_honorarios:MES5"],
["V70-0","@cli_cobros:V70","@cli_servicios:1","PROCEDIMIENTO","SESIÓN DE FISIOTERAPIA","@hos_medicos:5",1,225,0,0,0,"@cli_paquetes_vendidos:5",200,"@cli_honorarios:MES5"],
["V71-0","@cli_cobros:V71","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:2",1,410,410,75,335,null,0,"@cli_honorarios:MES2"],
["V71-1","@cli_cobros:V71","@@cli_servicios:IMG-02","IMAGEN","ULTRASONIDO","@hos_medicos:2",1,450,450,112.5,337.5,null,0,"@cli_honorarios:MES2"],
["V72-0","@cli_cobros:V72","@@cli_servicios:PRO-01","PROCEDIMIENTO","CURACIÓN","@hos_medicos:2",1,150,0,0,0,"@cli_paquetes_vendidos:1",130,"@cli_honorarios:MES2"],
["V73-0","@cli_cobros:V73","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:6",1,390,390,125,265,null,0,"@cli_honorarios:MES6"],
["V74-0","@cli_cobros:V74","@cli_servicios:2","PROCEDIMIENTO","INFILTRACIÓN PARA EL DOLOR","@hos_medicos:6",1,700,0,0,0,"@cli_paquetes_vendidos:4",600,"@cli_honorarios:MES6"],
["V75-0","@cli_cobros:V75","@@cli_servicios:CEX-03","RECONSULTA","RECONSULTA (MENOS DE 15 DÍAS)","@hos_medicos:3",1,130,130,40,90,null,0,"@cli_honorarios:MES3"],
["V76-0","@cli_cobros:V76","@@cli_servicios:PRO-03","PROCEDIMIENTO","NEBULIZACIÓN","@hos_medicos:3",1,100,0,0,0,"@cli_paquetes_vendidos:2",85,null],
["V77-0","@cli_cobros:V77","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:7",1,400,400,100,300,null,0,"@cli_honorarios:MES7"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_cobro_lineas', 'cobro_id,servicio_id,tipo,descripcion,medico_id,cantidad,precio,total,parte_paciente,parte_aseguradora,paquete_vendido_id,reconocido,honorario_liq_id', $j$[
["V77-1","@cli_cobros:V77","@@cli_servicios:IMG-01","IMAGEN","RAYOS X","@hos_medicos:7",1,300,300,30,270,null,0,null],
["V78-0","@cli_cobros:V78","@cli_servicios:3","PROCEDIMIENTO","ESPIROMETRÍA","@hos_medicos:7",1,380,0,0,0,"@cli_paquetes_vendidos:7",330,"@cli_honorarios:MES7"],
["V79-0","@cli_cobros:V79","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:4",1,390,390,125,265,null,0,null],
["V79-1","@cli_cobros:V79","@cli_servicios:5","LABORATORIO","PAPANICOLAOU","@hos_medicos:4",1,200,200,40,160,null,0,null],
["V80-0","@cli_cobros:V80","@@cli_servicios:CEX-01","CONSULTA","CONSULTA MEDICINA GENERAL","@hos_medicos:8",1,215,215,50,165,null,0,null],
["V81-0","@cli_cobros:V81","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:1",1,450,450,450,0,null,0,null],
["V81-1","@cli_cobros:V81","@@cli_servicios:LAB-03","LABORATORIO","PERFIL DE LÍPIDOS","@hos_medicos:1",1,180,180,180,0,null,0,null],
["V82-0","@cli_cobros:V82","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:5",1,415,415,100,315,null,0,null],
["V82-1","@cli_cobros:V82","@@cli_servicios:IMG-01","IMAGEN","RAYOS X","@hos_medicos:5",1,300,300,45,255,null,0,null],
["V83-0","@cli_cobros:V83","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:2",1,390,390,125,265,null,0,null],
["V83-1","@cli_cobros:V83","@@cli_servicios:PRO-02","PROCEDIMIENTO","SUTURA MENOR","@hos_medicos:2",1,350,350,70,280,null,0,null],
["V84-0","@cli_cobros:V84","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:6",1,410,410,75,335,null,0,null],
["V85-0","@cli_cobros:V85","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:3",1,450,450,450,0,null,0,null],
["V86-0","@cli_cobros:V86","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:7",1,450,450,450,0,null,0,null],
["V86-1","@cli_cobros:V86","@cli_servicios:3","PROCEDIMIENTO","ESPIROMETRÍA","@hos_medicos:7",1,380,380,380,0,null,0,null],
["V87-0","@cli_cobros:V87","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:1",1,420,420,125,295,null,0,null],
["V87-1","@cli_cobros:V87","@@cli_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA","@hos_medicos:1",1,100,100,20,80,null,0,null],
["V88-0","@cli_cobros:V88","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:2",1,385,385,100,285,null,0,null],
["V88-1","@cli_cobros:V88","@@cli_servicios:PRO-02","PROCEDIMIENTO","SUTURA MENOR","@hos_medicos:2",1,350,350,70,280,null,0,null]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_paquetes_vendidos', 'cobro_id', $j$[
["1","@cli_cobros:PQ1"],
["2","@cli_cobros:PQ2"],
["3","@cli_cobros:PQ3"],
["4","@cli_cobros:PQ4"],
["5","@cli_cobros:PQ5"],
["6","@cli_cobros:PQ6"],
["7","@cli_cobros:PQ7"],
["8","@cli_cobros:PQ8"]
]$j$, true);
select pg_temp.sd_cargar('CLINICA', 'cli_expedientes', 'paciente_id,antecedentes_personales,antecedentes_familiares,quirurgicos,gineco_obstetricos,alergias,medicamentos_cronicos,vacunas,habitos,observaciones', $j$[
["1","@hos_pacientes:1","Hipertensión arterial","Madre hipertensa","Colecistectomía",null,"Penicilina","Losartán 50 mg","Esquema al día","Ejercicio ocasional","Expediente de ejemplo"],
["2","@hos_pacientes:2","Ninguno","Sin antecedentes de importancia","Herniorrafia","G3 P3","NINGUNA CONOCIDA",null,"Esquema al día","Café 2 tazas al día","Expediente de ejemplo"],
["3","@hos_pacientes:3","Hipertensión y dislipidemia","Padre con diabetes","Apendicectomía",null,"NINGUNA CONOCIDA","Losartán 50 mg","Esquema al día","No fuma","Expediente de ejemplo"],
["4","@hos_pacientes:4","Asma","Madre hipertensa","Colecistectomía",null,"NINGUNA CONOCIDA","Salbutamol de rescate","Esquema al día","Escolar","Expediente de ejemplo"],
["5","@hos_pacientes:5","Diabetes mellitus tipo 2","Sin antecedentes de importancia","Herniorrafia","G3 P3","Sulfas","Metformina 850 mg","Esquema al día","Café 2 tazas al día","Expediente de ejemplo"],
["6","@hos_pacientes:6","Ninguno","Padre con diabetes","Apendicectomía",null,"NINGUNA CONOCIDA",null,"Esquema al día","No fuma","Expediente de ejemplo"],
["7","@hos_pacientes:7","Anemia leve","Madre hipertensa","Colecistectomía","G2 P2","NINGUNA CONOCIDA",null,"Esquema al día","Ejercicio ocasional","Expediente de ejemplo"],
["8","@hos_pacientes:8","Gastritis crónica","Sin antecedentes de importancia","Herniorrafia",null,"Yodo",null,"Esquema al día","Café 2 tazas al día","Expediente de ejemplo"],
["9","@hos_pacientes:9","Sin enfermedades crónicas","Padre con diabetes","Ninguno","G1 P1","NINGUNA CONOCIDA",null,"Esquema al día","No fuma","Expediente de ejemplo"],
["10","@hos_pacientes:10","Sin enfermedades crónicas","Madre hipertensa","Ninguno","G2 P2","NINGUNA CONOCIDA",null,"Esquema al día","Ejercicio ocasional","Expediente de ejemplo"],
["11","@hos_pacientes:11","Sin enfermedades crónicas","Sin antecedentes de importancia","Ninguno","G3 P3","NINGUNA CONOCIDA",null,"Esquema al día","Café 2 tazas al día","Expediente de ejemplo"],
["12","@hos_pacientes:12","Sin enfermedades crónicas","Padre con diabetes","Ninguno","G1 P1","Látex",null,"Esquema al día","No fuma","Expediente de ejemplo"],
["13","@hos_pacientes:13","Sin enfermedades crónicas","Madre hipertensa","Ninguno","G2 P2","NINGUNA CONOCIDA",null,"Esquema al día","Ejercicio ocasional","Expediente de ejemplo"],
["14","@hos_pacientes:14","Sin enfermedades crónicas","Sin antecedentes de importancia","Ninguno","G3 P3","NINGUNA CONOCIDA",null,"Esquema al día","Café 2 tazas al día","Expediente de ejemplo"],
["15","@hos_pacientes:15","Sin enfermedades crónicas","Padre con diabetes","Ninguno","G1 P1","NINGUNA CONOCIDA",null,"Esquema al día","No fuma","Expediente de ejemplo"],
["16","@hos_pacientes:16","Sin enfermedades crónicas","Madre hipertensa","Ninguno","G2 P2","NINGUNA CONOCIDA",null,"Esquema al día","Ejercicio ocasional","Expediente de ejemplo"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_documentos', 'consulta_id,paciente_id,medico_id,tipo,fecha,dias,desde,hasta,destino,texto,usuario', $j$[
["1","@cli_consultas:V19","@hos_pacientes:6","@hos_medicos:8","CERTIFICADO MÉDICO","dh-25",null,null,null,null,"Se certifica que el paciente fue evaluado y se encuentra en condiciones de realizar sus actividades.","SISTEMA"],
["2","@cli_consultas:V23","@hos_pacientes:12","@hos_medicos:6","INCAPACIDAD","dh-23",3,"dh-23","hoy-21","A QUIEN CORRESPONDA","Se indica reposo por 3 días debido a mialgia.","SISTEMA"],
["3","@cli_consultas:V27","@hos_pacientes:13","@hos_medicos:8","REFERENCIA","dh-21",null,null,null,"CARDIOLOGÍA","Se refiere al paciente para evaluación especializada por diarrea y gastroenteritis de presunto origen infeccioso.","SISTEMA"],
["4","@cli_consultas:V31","@hos_pacientes:1","@hos_medicos:6","CONSTANCIA DE ASISTENCIA","dh-19",null,null,null,null,"Se hace constar que el paciente asistió a consulta el {dh-19}.","SISTEMA"],
["5","@cli_consultas:V37","@hos_pacientes:9","@hos_medicos:1","INCAPACIDAD","dh-16",5,"dh-16","hoy-12","A QUIEN CORRESPONDA","Se indica reposo por 5 días debido a hipotiroidismo, no especificado.","SISTEMA"],
["6","@cli_consultas:V47","@hos_pacientes:1","@hos_medicos:7","CERTIFICADO MÉDICO","dh-14",null,null,null,null,"Se certifica que el paciente fue evaluado y se encuentra en condiciones de realizar sus actividades.","SISTEMA"],
["7","@cli_consultas:V54","@hos_pacientes:3","@hos_medicos:5","REFERENCIA","dh-12",null,null,null,"CARDIOLOGÍA","Se refiere al paciente para evaluación especializada por gonartrosis, no especificada.","SISTEMA"],
["8","@cli_consultas:V64","@hos_pacientes:9","@hos_medicos:4","INCAPACIDAD","dh-9",2,"dh-9","hoy-8","A QUIEN CORRESPONDA","Se indica reposo por 2 días debido a vaginitis aguda.","SISTEMA"],
["9","@cli_consultas:V71","@hos_pacientes:6","@hos_medicos:2","CONSTANCIA DE ASISTENCIA","dh-7",null,null,null,null,"Se hace constar que el paciente asistió a consulta el {dh-7}.","SISTEMA"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_controles', 'paciente_id,tipo,fecha,semanas_gestacion,peso_kg,talla_cm,presion,altura_uterina,fcf,glucosa,medico_id,proximo,observaciones', $j$[
["E1","@hos_pacientes:14","PRENATAL","dh-21",38,71,160,"110/70",35,142,86,"@hos_medicos:4","dh-7","Embarazo de evolución normal."],
["E2","@hos_pacientes:16","PRENATAL","dh-17",37,68,160,"144/92",34,148,86,"@hos_medicos:4","dh-3","Presión elevada: vigilar preeclampsia."],
["E3","@hos_pacientes:15","PRENATAL","dh-13",35,74,160,"118/76",33,139,86,"@hos_medicos:4","dh+1","Embarazo de evolución normal."],
["E4","@hos_pacientes:12","PRENATAL","dh-64",32,69,160,"112/72",30,145,86,"@hos_medicos:4","dh-50","Embarazo de evolución normal."]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_controles', 'paciente_id,tipo,fecha,edad_meses,peso_kg,talla_cm,perimetro_cefalico,medico_id,proximo,observaciones', $j$[
["N1","@hos_pacientes:RN1","NIÑO SANO","dh-24",4,6.35,62,40.5,"@hos_medicos:3","dh+6","Crecimiento en percentil adecuado."],
["N2","@hos_pacientes:RN2","NIÑO SANO","dh-18",3,5.82,60,39,"@hos_medicos:3","dh+12","Crecimiento en percentil adecuado."],
["N3","@hos_pacientes:RN3","NIÑO SANO","dh-14",1,3.78,52,36,"@hos_medicos:3","dh+16","Crecimiento en percentil adecuado."],
["N5","@hos_pacientes:RN5","NIÑO SANO","dh-2",0,3.26,50,34.5,"@hos_medicos:3","dh+28","Crecimiento en percentil adecuado."]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_controles', 'paciente_id,tipo,fecha,peso_kg,talla_cm,presion,glucosa,medico_id,proximo,observaciones', $j$[
["C1","@hos_pacientes:1","CRÓNICO","dh-8",74,168,"148/92",112,"@hos_medicos:1","dh+22","Se refuerza apego al tratamiento."],
["C2","@hos_pacientes:5","CRÓNICO","dh-20",77,168,"128/80",168,"@hos_medicos:1","dh+10","Se refuerza apego al tratamiento."],
["C3","@hos_pacientes:3","CRÓNICO","dh-12",80,168,"136/84",104,"@hos_medicos:1","dh+18","Se refuerza apego al tratamiento."],
["C4","@hos_pacientes:8","CRÓNICO","dh-4",83,168,"122/78",98,"@hos_medicos:1","dh+26","Se refuerza apego al tratamiento."]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_vacunacion', 'paciente_id,vacuna_id,fecha,lote,aplicada_por,proxima,observaciones', $j$[
["1","@hos_pacientes:RN1","@@cli_vacunas:BCG","hoy-159","VAC-100","LIC. ADRIANA COBOS",null,"Sin reacción inmediata"],
["2","@hos_pacientes:RN1","@@cli_vacunas:PENTA-1","hoy-98","VAC-101","LIC. ADRIANA COBOS","hoy-38","Sin reacción inmediata"],
["3","@hos_pacientes:RN1","@@cli_vacunas:POLIO-1","hoy-98","VAC-102","LIC. ADRIANA COBOS","hoy-38","Sin reacción inmediata"],
["4","@hos_pacientes:RN1","@@cli_vacunas:PENTA-2","hoy-36","VAC-103","LIC. ADRIANA COBOS","hoy+22","Sin reacción inmediata"],
["5","@hos_pacientes:RN1","@@cli_vacunas:NEUMO-2","hoy-36","VAC-104","LIC. ADRIANA COBOS","hoy+205","Sin reacción inmediata"],
["6","@hos_pacientes:RN2","@@cli_vacunas:PENTA-1","hoy-47","VAC-105","LIC. ADRIANA COBOS","hoy+12","Sin reacción inmediata"],
["7","@hos_pacientes:RN2","@@cli_vacunas:ROTA-1","hoy-47","VAC-106","LIC. ADRIANA COBOS","hoy+12","Sin reacción inmediata"],
["8","@hos_pacientes:RN3","@@cli_vacunas:BCG","hoy-48","VAC-107","LIC. ADRIANA COBOS",null,"Sin reacción inmediata"],
["9","@hos_pacientes:RN4","@@cli_vacunas:HEPB-0","hoy-19","VAC-108","LIC. ADRIANA COBOS","hoy+40","Sin reacción inmediata"],
["10","@hos_pacientes:RN5","@@cli_vacunas:HEPB-0","hoy-15","VAC-109","LIC. ADRIANA COBOS","hoy+44","Sin reacción inmediata"],
["11","@hos_pacientes:RN6","@@cli_vacunas:BCG","hoy-10","VAC-110","LIC. ADRIANA COBOS","hoy+48","Sin reacción inmediata"],
["12","@hos_pacientes:RN7","@@cli_vacunas:HEPB-0","hoy-7","VAC-111","LIC. ADRIANA COBOS","hoy+52","Sin reacción inmediata"],
["A0","@hos_pacientes:4","@cli_vacunas:3","dh-6","VAC-200","ENF. OSCAR TZOC",null,"Sin reacción inmediata"],
["A1","@hos_pacientes:11","@cli_vacunas:5","dh-16","VAC-201","ENF. OSCAR TZOC",null,"Sin reacción inmediata"],
["A2","@hos_pacientes:8","@cli_vacunas:7","dh-9","VAC-202","ENF. OSCAR TZOC",null,"Sin reacción inmediata"],
["A3","@hos_pacientes:15","@@cli_vacunas:INFL","dh-5","VAC-203","ENF. OSCAR TZOC","hoy+360","Sin reacción inmediata"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'lab_resultados', 'paciente_id,origen,consulta_id,medico_id,toma,entrega,estado,validado_por,observaciones', $j$[
["X1","@hos_pacientes:1","CLÍNICA","@cli_consultas:V67","@hos_medicos:1","dh-8 08:45","dh-8 12:00","VALIDADO","LICDA. VERÓNICA BARAHONA",null],
["X2","@hos_pacientes:3","CLÍNICA","@cli_consultas:V52","@hos_medicos:1","dh-12 08:45","dh-12 12:09","ENTREGADO","LICDA. VERÓNICA BARAHONA",null],
["X3","@hos_pacientes:11","CLÍNICA","@cli_consultas:V68","@hos_medicos:1","dh-8 09:25","dh-8 12:58","ENTREGADO","LICDA. VERÓNICA BARAHONA",null],
["X4","@hos_pacientes:9","CLÍNICA","@cli_consultas:V87","@hos_medicos:1","hoy 08:45","hoy 12:27","VALIDADO","LICDA. VERÓNICA BARAHONA",null],
["X5","@hos_pacientes:8","CLÍNICA","@cli_consultas:V81","@hos_medicos:1","dh-4 08:45","dh-4 12:36","ENTREGADO","LICDA. VERÓNICA BARAHONA",null],
["X6","@hos_pacientes:10","CLÍNICA","@cli_consultas:V88","@hos_medicos:2","hoy 08:45","hoy 12:45","ENTREGADO","LICDA. VERÓNICA BARAHONA",null],
["X7","@hos_pacientes:12","CLÍNICA","@cli_consultas:V83","@hos_medicos:2","dh-3 08:45","dh-3 12:54","VALIDADO","LICDA. VERÓNICA BARAHONA",null],
["X8","@hos_pacientes:13","CLÍNICA","@cli_consultas:V27","@hos_medicos:8","dh-21 16:15","dh-21 20:33","ENTREGADO","LICDA. VERÓNICA BARAHONA",null],
["X9","@hos_pacientes:15","CLÍNICA","@cli_consultas:V80","@hos_medicos:8","dh-5 16:15",null,"EN PROCESO",null,null],
["X10","@hos_pacientes:5","CLÍNICA","@cli_consultas:V69","@hos_medicos:5","dh-8 11:45","dh-8 16:21","VALIDADO","LICDA. VERÓNICA BARAHONA","Resultado crítico notificado al médico."]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'lab_resultado_lineas', 'resultado_id,prueba_id,valor', $j$[
["X1-0","@lab_resultados:X1","@@lab_pruebas:COL","248"],
["X1-1","@lab_resultados:X1","@@lab_pruebas:TG","210"],
["X1-2","@lab_resultados:X1","@@lab_pruebas:HDL","38"],
["X1-3","@lab_resultados:X1","@@lab_pruebas:LDL","168"],
["X2-0","@lab_resultados:X2","@@lab_pruebas:GLU","118"],
["X2-1","@lab_resultados:X2","@@lab_pruebas:HBA1C","6.4"],
["X3-0","@lab_resultados:X3","@@lab_pruebas:GLU","171"],
["X3-1","@lab_resultados:X3","@@lab_pruebas:HBA1C","8.2"],
["X3-2","@lab_resultados:X3","@@lab_pruebas:CREA","0.9"],
["X4-0","@lab_resultados:X4","@@lab_pruebas:TSH","7.8"],
["X4-1","@lab_resultados:X4","@lab_pruebas:6","0.7"],
["X5-0","@lab_resultados:X5","@@lab_pruebas:COL","196"],
["X5-1","@lab_resultados:X5","@@lab_pruebas:TG","142"],
["X6-0","@lab_resultados:X6","@@lab_pruebas:HB","13.2"],
["X6-1","@lab_resultados:X6","@@lab_pruebas:HTO","40"],
["X6-2","@lab_resultados:X6","@@lab_pruebas:GB","7200"],
["X6-3","@lab_resultados:X6","@@lab_pruebas:PLT","260000"],
["X7-0","@lab_resultados:X7","@@lab_pruebas:HB","10.1"],
["X7-1","@lab_resultados:X7","@@lab_pruebas:HTO","31"],
["X7-2","@lab_resultados:X7","@lab_pruebas:5","9"],
["X8-0","@lab_resultados:X8","@@lab_pruebas:ORI","Leucocitos 25-30 por campo, nitritos positivos"],
["X9-0","@lab_resultados:X9","@@lab_pruebas:HB",null],
["X9-1","@lab_resultados:X9","@@lab_pruebas:GB",null],
["X10-0","@lab_resultados:X10","@@lab_pruebas:GLU","512"],
["X10-1","@lab_resultados:X10","@@lab_pruebas:K","5.1"],
["X10-2","@lab_resultados:X10","@@lab_pruebas:NA","136"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'img_informes', 'paciente_id,estudio_id,origen,consulta_id,medico_solicita_id,radiologo_id,fecha,hallazgos,conclusion,estado', $j$[
["X1","@hos_pacientes:14","@@img_estudios:US-OBS","CLÍNICA","@cli_consultas:V65","@hos_medicos:4","@hos_medicos:1","dh-9 11:00","Feto único vivo, placenta normoinserta, líquido adecuado.","Embarazo de 38 semanas.","INFORMADO"],
["X2","@hos_pacientes:16","@@img_estudios:US-OBS","CLÍNICA","@cli_consultas:V34","@hos_medicos:4","@hos_medicos:1","dh-17 10:20","Feto único vivo en cefálico.","Embarazo de 37 semanas.","ENTREGADO"],
["X3","@hos_pacientes:15","@@img_estudios:US-OBS","CLÍNICA","@cli_consultas:V49","@hos_medicos:4","@hos_medicos:1","dh-13 10:20","Feto único vivo, crecimiento acorde.","Embarazo de 35 semanas.","INFORMADO"],
["X4","@hos_pacientes:6","@img_estudios:1","CLÍNICA","@cli_consultas:V29","@hos_medicos:5","@hos_medicos:1","dh-20 11:50","Relaciones articulares conservadas.","Estudio normal.","ENTREGADO"],
["X5","@hos_pacientes:8","@@img_estudios:RX-EXT","CLÍNICA","@cli_consultas:V39","@hos_medicos:5","@hos_medicos:1","dh-16 11:50","Sin trazos de fractura.","Cambios degenerativos leves.","INFORMADO"],
["X6","@hos_pacientes:3","@img_estudios:2","CLÍNICA","@cli_consultas:V70","@hos_medicos:5","@hos_medicos:1","dh-8 12:30","Disminución de espacios C5-C6.","Discopatía cervical leve.","ENTREGADO"],
["X7","@hos_pacientes:7","@@img_estudios:US-ABD","CLÍNICA","@cli_consultas:V41","@hos_medicos:2","@hos_medicos:1","dh-15 08:50","Hígado y vesícula de aspecto normal.","Ultrasonido abdominal normal.","INFORMADO"],
["X8","@hos_pacientes:16","@@img_estudios:RX-TOR","CLÍNICA","@cli_consultas:V62","@hos_medicos:7","@hos_medicos:1","dh-10 14:50",null,null,"PENDIENTE"],
["X9","@hos_pacientes:7","@@img_estudios:RX-EXT","CLÍNICA","@cli_consultas:V82","@hos_medicos:5","@hos_medicos:1","dh-4 11:50",null,null,"PENDIENTE"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'med_consentimientos', 'paciente_id,procedimiento_id,procedimiento_texto,tipo,medico_id,riesgos,alternativas,firmante,parentesco,dpi_firmante,testigo,fecha,consulta_id', $j$[
["X1","@hos_pacientes:5","@med_procedimientos:3","INFILTRACIÓN ARTICULAR","PROCEDIMIENTO","@hos_medicos:5","Molestia local, sangrado leve o infección.","Tratamiento con medicamentos y observación.","MARGARITA SOLARES VEGA","PACIENTE","DEMO-0005","ENF. OSCAR TZOC","dh-8","@cli_consultas:V69"],
["X2","@hos_pacientes:9","@med_procedimientos:6","COLPOSCOPÍA","PROCEDIMIENTO","@hos_medicos:4","Molestia local, sangrado leve o infección.","Tratamiento con medicamentos y observación.","ANDREA VALENZUELA CHACÓN","PACIENTE","DEMO-0009","ENF. OSCAR TZOC","dh-9","@cli_consultas:V64"],
["X3","@hos_pacientes:1","@med_procedimientos:4","PRUEBA DE ESFUERZO","PROCEDIMIENTO","@hos_medicos:1","Molestia local, sangrado leve o infección.","Tratamiento con medicamentos y observación.","ROBERTO CASTAÑEDA LUNA","PACIENTE","DEMO-0001","ENF. OSCAR TZOC","dh-8","@cli_consultas:V67"],
["X4","@hos_pacientes:2","@med_procedimientos:3","INFILTRACIÓN PARA EL DOLOR","PROCEDIMIENTO","@hos_medicos:6","Molestia local, sangrado leve o infección.","Tratamiento con medicamentos y observación.","SILVIA MONTENEGRO DÍAZ","PACIENTE","DEMO-0002","ENF. OSCAR TZOC","dh-7","@cli_consultas:V74"],
["X5","@hos_pacientes:6",null,"SUTURA DE HERIDA","PROCEDIMIENTO","@hos_medicos:2","Molestia local, sangrado leve o infección.","Tratamiento con medicamentos y observación.","FERNANDO IBARRA LEMUS","PACIENTE","DEMO-0006","ENF. OSCAR TZOC","dh-7","@cli_consultas:V72"],
["X6","@hos_pacientes:3","@med_procedimientos:5","TERAPIA RESPIRATORIA","PROCEDIMIENTO","@hos_medicos:7","Molestia local, sangrado leve o infección.","Tratamiento con medicamentos y observación.","ESTEBAN QUIROA MÉNDEZ","PACIENTE","DEMO-0003","ENF. OSCAR TZOC","dh-22","@cli_consultas:V25"],
["X7","@hos_pacientes:4","@med_procedimientos:7","RETIRO DE YESO","PROCEDIMIENTO","@hos_medicos:5","Molestia local, sangrado leve o infección.","Tratamiento con medicamentos y observación.","PATRICIA ROSAS DE PALENCIA","MADRE","DEMO-0004","ENF. OSCAR TZOC","dh-6","@cli_consultas:V77"],
["X8","@hos_pacientes:12","@med_procedimientos:6","COLPOSCOPÍA","PROCEDIMIENTO","@hos_medicos:4","Molestia local, sangrado leve o infección.","Tratamiento con medicamentos y observación.","LORENA MAZARIEGOS CRUZ","PACIENTE","DEMO-0012","ENF. OSCAR TZOC","dh-5","@cli_consultas:V79"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'med_cotizaciones', 'paciente_id,nombre,fecha,vigencia_dias,procedimiento_id,aseguradora_id,detalle,total,estado,observaciones', $j$[
["X1","@hos_pacientes:5","MARGARITA SOLARES VEGA","hoy-1",15,"@med_procedimientos:3","@hos_aseguradoras:5",[{"concepto":"INFILTRACIÓN ARTICULAR","valor":900},{"concepto":"Consulta de especialidad","valor":450}],1350,"EMITIDA","Procedimiento de consulta externa."],
["X2","@hos_pacientes:9","ANDREA VALENZUELA CHACÓN","hoy-3",15,"@med_procedimientos:6","@hos_aseguradoras:8",[{"concepto":"COLPOSCOPÍA","valor":800},{"concepto":"Consulta de especialidad","valor":450}],1250,"EMITIDA","Procedimiento de consulta externa."],
["X3","@hos_pacientes:1","ROBERTO CASTAÑEDA LUNA","hoy-6",15,"@med_procedimientos:4","@hos_aseguradoras:1",[{"concepto":"PRUEBA DE ESFUERZO","valor":1100},{"concepto":"Consulta de especialidad","valor":450}],1550,"ACEPTADA","Procedimiento de consulta externa."],
["X4","@hos_pacientes:2","SILVIA MONTENEGRO DÍAZ","hoy-8",15,"@med_procedimientos:3","@hos_aseguradoras:2",[{"concepto":"INFILTRACIÓN PARA EL DOLOR","valor":900},{"concepto":"Consulta de especialidad","valor":450}],1350,"ACEPTADA","Procedimiento de consulta externa."],
["X5","@hos_pacientes:6","FERNANDO IBARRA LEMUS","hoy-12",15,null,"@hos_aseguradoras:6",[{"concepto":"SUTURA DE HERIDA","valor":350},{"concepto":"Consulta de especialidad","valor":450}],800,"EMITIDA","Procedimiento de consulta externa."],
["X6","@hos_pacientes:3","ESTEBAN QUIROA MÉNDEZ","hoy-17",15,"@med_procedimientos:5","@hos_aseguradoras:3",[{"concepto":"TERAPIA RESPIRATORIA","valor":250},{"concepto":"Consulta de especialidad","valor":450}],700,"RECHAZADA","Procedimiento de consulta externa."],
["X7","@hos_pacientes:4","DIEGO PALENCIA ROSAS","hoy-26",15,"@med_procedimientos:7","@hos_aseguradoras:4",[{"concepto":"RETIRO DE YESO","valor":350},{"concepto":"Consulta de especialidad","valor":450}],800,"VENCIDA","Procedimiento de consulta externa."],
["X8","@hos_pacientes:12","LORENA MAZARIEGOS CRUZ","hoy-35",15,"@med_procedimientos:6","@hos_aseguradoras:2",[{"concepto":"COLPOSCOPÍA","valor":800},{"concepto":"Consulta de especialidad","valor":450}],1250,"VENCIDA","Procedimiento de consulta externa."]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'med_garantias', 'paciente_id,aseguradora_id,plan_id,cotizacion_id,procedimiento,diagnostico,fecha_solicitud,monto_solicitado,monto_autorizado,autorizacion,vence,estado', $j$[
["X1","@hos_pacientes:5","@hos_aseguradoras:5","@med_planes:5","@med_cotizaciones:X1","INFILTRACIÓN ARTICULAR","ESGUINCE Y TORCEDURA DEL TOBILLO","hoy-1",1350,null,null,null,"SOLICITADA"],
["X2","@hos_pacientes:9","@hos_aseguradoras:8","@med_planes:8","@med_cotizaciones:X2","COLPOSCOPÍA","VAGINITIS AGUDA","hoy-3",1250,null,null,null,"SOLICITADA"],
["X3","@hos_pacientes:1","@hos_aseguradoras:1","@med_planes:1","@med_cotizaciones:X3","PRUEBA DE ESFUERZO","DIABETES MELLITUS TIPO 2 SIN COMPLICACIONES","hoy-6",1550,1550,"AUT-8002","hoy+24","AUTORIZADA"],
["X4","@hos_pacientes:2","@hos_aseguradoras:2","@med_planes:2","@med_cotizaciones:X4","INFILTRACIÓN PARA EL DOLOR","LUMBAGO NO ESPECIFICADO","hoy-8",1350,1350,"AUT-8003","hoy+5","AUTORIZADA"],
["X5","@hos_pacientes:6","@hos_aseguradoras:6","@med_planes:6","@med_cotizaciones:X5","SUTURA DE HERIDA","ABSCESO CUTÁNEO, FURÚNCULO Y CARBUNCO","hoy-12",800,640,"AUT-8004","hoy+18","PARCIAL"],
["X6","@hos_pacientes:3","@hos_aseguradoras:3","@med_planes:3","@med_cotizaciones:X6","TERAPIA RESPIRATORIA","TOS","hoy-17",700,0,null,null,"RECHAZADA"],
["X7","@hos_pacientes:4","@hos_aseguradoras:4","@med_planes:4","@med_cotizaciones:X7","RETIRO DE YESO","TOS","hoy-26",800,800,"AUT-8006","hoy+4","UTILIZADA"],
["X8","@hos_pacientes:12","@hos_aseguradoras:2","@med_planes:2","@med_cotizaciones:X8","COLPOSCOPÍA","EXAMEN GINECOLÓGICO (GENERAL) (DE RUTINA)","hoy-35",1250,1250,"AUT-8007","hoy-5","VENCIDA"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'med_glosas', 'origen,reclamo_id,aseguradora_id,fecha,concepto,motivo,monto,estado,fecha_apelacion,argumento,monto_recuperado', $j$[
["X1","CLÍNICA","@cli_reclamos:A1","@hos_aseguradoras:1","hoy-69","DIFERENCIA SOBRE TARIFA PACTADA","TARIFA EXCEDIDA",58.2,"APELADA","hoy-59","Se adjuntan consulta firmada, orden y resultado.",0],
["X2","CLÍNICA","@cli_reclamos:A3","@hos_aseguradoras:3","hoy-70","FALTA INFORME DE ESPIROMETRÍA","FALTA DE SOPORTE",77.16,"RECUPERADA","hoy-60","Se adjuntan consulta firmada, orden y resultado.",77.16],
["X3","CLÍNICA","@cli_reclamos:A4","@hos_aseguradoras:4","hoy-70","NEBULIZACIÓN NO CUBIERTA","NO CUBIERTO POR LA PÓLIZA",23.4,"ACEPTADA",null,null,0],
["X4","CLÍNICA","@cli_reclamos:A5","@hos_aseguradoras:5","hoy-70","ESTUDIO NO JUSTIFICADO","NO PERTINENTE",62.4,"APELADA","hoy-60","Se adjuntan consulta firmada, orden y resultado.",0],
["X5","CLÍNICA","@cli_reclamos:A6","@hos_aseguradoras:6","hoy-70","DIFERENCIA EN NÚMERO DE PÓLIZA","OTRO",20,"RECIBIDA",null,null,0],
["X6","CLÍNICA","@cli_reclamos:R3","@hos_aseguradoras:3","hoy-3","CONSULTA RECLAMADA DOS VECES","CARGO DUPLICADO",176.79,"RECUPERADA","hoy-1","Se adjuntan consulta firmada, orden y resultado.",123.75],
["X7","CLÍNICA","@cli_reclamos:R6","@hos_aseguradoras:6","hoy-4","PROCEDIMIENTO SIN AUTORIZACIÓN","SIN PREAUTORIZACIÓN",176.7,"COBRADA AL PACIENTE",null,null,88.35],
["X8","CLÍNICA","@cli_reclamos:R8","@hos_aseguradoras:8","hoy-6","PERÍODO DE ESPERA DE LA PÓLIZA","EXCLUSIÓN",1309,"RECIBIDA",null,null,0]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'med_incobrables', 'origen,referencia_id,deudor,fecha,saldo,dias,tipo,motivo', $j$[
["X1","RECLAMO CLÍNICA","@cli_reclamos:A1","SEGUROS EL ROBLE","hoy-1",117.37,99,"ESTIMACIÓN","Saldo con más de 90 días"],
["X2","RECLAMO CLÍNICA","@cli_reclamos:A2","SEGUROS G&T","hoy-2",192.5,100,"ESTIMACIÓN","Saldo con más de 90 días"],
["X3","RECLAMO CLÍNICA","@cli_reclamos:A3","ASEGURADORA GENERAL","hoy-3",155.6,101,"ESTIMACIÓN","Saldo con más de 90 días"],
["X4","RECLAMO CLÍNICA","@cli_reclamos:A4","MAPFRE SEGUROS GUATEMALA","hoy-4",183.3,102,"ESTIMACIÓN","Saldo con más de 90 días"],
["X5","RECLAMO CLÍNICA","@cli_reclamos:A5","BUPA GUATEMALA","hoy-5",125.84,103,"ESTIMACIÓN","Saldo con más de 90 días"],
["X6","RECLAMO CLÍNICA","@cli_reclamos:A6","ASSA COMPAÑÍA DE SEGUROS","hoy-6",77.55,104,"ESTIMACIÓN","Saldo con más de 90 días"],
["X7","RECLAMO CLÍNICA","@cli_reclamos:A7","PAN-AMERICAN LIFE GUATEMALA","hoy-7",910,105,"CASTIGO","Agotadas las gestiones de cobro"],
["X8","RECLAMO CLÍNICA","@cli_reclamos:A8","SEGUROS UNIVERSALES","hoy-8",347.5,106,"ESTIMACIÓN","Saldo con más de 90 días"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'med_mantenimientos', 'equipo,activo_codigo,area_id,tipo,programado,realizado,proveedor,tecnico,costo,falla,trabajo,estado,fuera_de_servicio,proximo', $j$[
["C1","ELECTROCARDIÓGRAFO","DEMO-CL1","@@hos_areas:5","PREVENTIVO","hoy-40","hoy-39","SERVICIO ELECTRÓNICO GALILEA","TÉCNICO DEL PROVEEDOR",650,null,"Limpieza, ajuste y pruebas de funcionamiento.","REALIZADO",false,"hoy+140"],
["C2","ULTRASONIDO DE CLÍNICA","DEMO-CL2","@@hos_areas:5","CALIBRACIÓN","hoy-26","hoy-25","PROMEDICAL","TÉCNICO DEL PROVEEDOR",1900,null,"Limpieza, ajuste y pruebas de funcionamiento.","REALIZADO",false,"hoy+154"],
["C3","ESPIRÓMETRO","DEMO-CL3","@@hos_areas:5","CALIBRACIÓN","hoy-18","hoy-17","SERVICIO ELECTRÓNICO GALILEA","TÉCNICO DEL PROVEEDOR",480,null,"Limpieza, ajuste y pruebas de funcionamiento.","REALIZADO",false,"hoy+162"],
["C4","COLPOSCOPIO","DEMO-CL4","@@hos_areas:5","CORRECTIVO","hoy-10","hoy-9","PROMEDICAL","TÉCNICO DEL PROVEEDOR",1350,"Falla reportada por la clínica.","Limpieza, ajuste y pruebas de funcionamiento.","REALIZADO",false,"hoy+170"],
["C5","BALANZA PEDIÁTRICA","DEMO-CL5","@@hos_areas:5","VERIFICACIÓN","hoy-2",null,"SERVICIO ELECTRÓNICO GALILEA","TÉCNICO DEL PROVEEDOR",0,null,null,"PROGRAMADO",false,null],
["C6","NEBULIZADOR","DEMO-CL6","@@hos_areas:5","CORRECTIVO","hoy",null,"PROMEDICAL","TÉCNICO DEL PROVEEDOR",220,"Falla reportada por la clínica.",null,"EN PROCESO",true,null],
["C7","SIERRA DE YESO","DEMO-CL7","@@hos_areas:5","PREVENTIVO","hoy+9",null,"SERVICIO ELECTRÓNICO GALILEA","TÉCNICO DEL PROVEEDOR",0,null,null,"PROGRAMADO",false,null],
["C8","REFRIGERADORA DE VACUNAS","DEMO-CL8","@@hos_areas:5","VERIFICACIÓN","hoy+12",null,"PROMEDICAL","TÉCNICO DEL PROVEEDOR",0,null,null,"PROGRAMADO",false,null]
]$j$);
commit;
select orden, resultado, detalle from (
  select 1 as orden, 'Clínicas médicas: parte 3 de 3' as resultado, case when count(*) = 0 then 'Sin problemas' else count(*) || ' filas no entraron: copia esta tabla y envíala' end as detalle from public.salud_demo_avisos where script = '638 parte 3'
  union all (select 2, 'PROBLEMA · ' || tabla || ' ' || clave, detalle from public.salud_demo_avisos where script = '638 parte 3' order by id limit 40)
  union all (select 3, tabla, count(*) || ' registros' from public.salud_demo where tabla <> 'parte' group by tabla)) x order by orden, resultado;
