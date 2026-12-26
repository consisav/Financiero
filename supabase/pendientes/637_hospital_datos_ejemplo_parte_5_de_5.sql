-- 637 · Hospital: datos de EJEMPLO para la empresa 1-01 (organización 1, localidad 1). PARTE 5 DE 5.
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

select pg_temp.sd_parte('637', 5, 5);
select pg_temp.sd_cargar('HOSPITAL', 'lab_resultados', 'paciente_id,origen,admision_id,medico_id,toma,entrega,estado,validado_por,observaciones', $j$[
["A1","@hos_pacientes:1","HOSPITAL","@hos_admisiones:A1","@hos_medicos:1","hoy-3 10:15","hoy-3 11:45","VALIDADO","LICDA. VERÓNICA BARAHONA","Resultado crítico notificado al médico tratante."],
["A2","@hos_pacientes:2","HOSPITAL","@hos_admisiones:A2","@hos_medicos:2","hoy-2 10:15","hoy-2 11:57","ENTREGADO","LICDA. VERÓNICA BARAHONA","Resultado crítico notificado al médico tratante."],
["A3","@hos_pacientes:3","HOSPITAL","@hos_admisiones:A3","@hos_medicos:1","hoy-1 12:40","hoy-1 14:34","ENTREGADO","LICDA. VERÓNICA BARAHONA",null],
["A4","@hos_pacientes:4","HOSPITAL","@hos_admisiones:A4","@hos_medicos:3","hoy-2 20:50","hoy-2 22:56","VALIDADO","LICDA. VERÓNICA BARAHONA",null],
["A5","@hos_pacientes:5","HOSPITAL","@hos_admisiones:A5","@hos_medicos:7","hoy-4 08:10","hoy-4 10:28","ENTREGADO","LICDA. VERÓNICA BARAHONA","Resultado crítico notificado al médico tratante."],
["A6","@hos_pacientes:6","EMERGENCIA","@hos_admisiones:A6","@hos_medicos:8","ahora-140m","ahora-60m","ENTREGADO","LICDA. VERÓNICA BARAHONA",null],
["A7","@hos_pacientes:7","EMERGENCIA","@hos_admisiones:A7","@hos_medicos:8","ahora-140m",null,"EN PROCESO",null,null],
["S5","@hos_pacientes:5","HOSPITAL","@hos_admisiones:S5","@hos_medicos:5","hoy-22 11:40","hoy-22 14:34","ENTREGADO","LICDA. VERÓNICA BARAHONA",null],
["S7","@hos_pacientes:7","HOSPITAL","@hos_admisiones:S7","@hos_medicos:4","hoy-12 12:25","hoy-12 15:31","ENTREGADO","LICDA. VERÓNICA BARAHONA","Resultado crítico notificado al médico tratante."],
["D8","@hos_pacientes:24","EMERGENCIA","@hos_admisiones:D8","@hos_medicos:7","hoy-13 23:00","hoy-12 01:19","VALIDADO","LICDA. VERÓNICA BARAHONA",null],
["O8","@hos_pacientes:16","HOSPITAL","@hos_admisiones:O8","@hos_medicos:4","hoy-3 09:15","hoy-3 12:45","ENTREGADO","LICDA. VERÓNICA BARAHONA",null],
["S1","@hos_pacientes:1","HOSPITAL","@hos_admisiones:S1","@hos_medicos:2","hoy-132 08:30","hoy-132 12:12","ENTREGADO","LICDA. VERÓNICA BARAHONA",null],
["D4","@hos_pacientes:20","EMERGENCIA","@hos_admisiones:D4","@hos_medicos:7","hoy-139 15:20","hoy-139 19:14","VALIDADO","LICDA. VERÓNICA BARAHONA",null]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'lab_resultado_lineas', 'resultado_id,prueba_id,valor', $j$[
["A1-0","@lab_resultados:A1","@@lab_pruebas:HB","13.1"],
["A1-1","@lab_resultados:A1","@@lab_pruebas:HTO","40"],
["A1-2","@lab_resultados:A1","@@lab_pruebas:GB","9800"],
["A1-3","@lab_resultados:A1","@@lab_pruebas:PLT","265000"],
["A1-4","@lab_resultados:A1","@@lab_pruebas:GLU","412"],
["A1-5","@lab_resultados:A1","@@lab_pruebas:CREA","1.4"],
["A1-6","@lab_resultados:A1","@@lab_pruebas:BUN","26"],
["A1-7","@lab_resultados:A1","@@lab_pruebas:NA","133"],
["A1-8","@lab_resultados:A1","@@lab_pruebas:K","4.9"],
["A2-0","@lab_resultados:A2","@@lab_pruebas:HB","12.6"],
["A2-1","@lab_resultados:A2","@@lab_pruebas:HTO","38"],
["A2-2","@lab_resultados:A2","@@lab_pruebas:GB","13800"],
["A2-3","@lab_resultados:A2","@@lab_pruebas:PLT","310000"],
["A2-4","@lab_resultados:A2","@lab_pruebas:4","680"],
["A2-5","@lab_resultados:A2","@lab_pruebas:3","1.6"],
["A3-0","@lab_resultados:A3","@@lab_pruebas:HB","13.8"],
["A3-1","@lab_resultados:A3","@@lab_pruebas:HTO","42"],
["A3-2","@lab_resultados:A3","@@lab_pruebas:GB","17200"],
["A3-3","@lab_resultados:A3","@@lab_pruebas:PLT","298000"],
["A3-4","@lab_resultados:A3","@@lab_pruebas:PCR","96"],
["A4-0","@lab_resultados:A4","@@lab_pruebas:HB","12.9"],
["A4-1","@lab_resultados:A4","@@lab_pruebas:HTO","39"],
["A4-2","@lab_resultados:A4","@@lab_pruebas:GB","10400"],
["A4-3","@lab_resultados:A4","@@lab_pruebas:PLT","342000"],
["A5-0","@lab_resultados:A5","@lab_pruebas:7","5400"],
["A5-1","@lab_resultados:A5","@lab_pruebas:8","0.03"],
["A5-2","@lab_resultados:A5","@@lab_pruebas:TP","14.2"],
["A5-3","@lab_resultados:A5","@@lab_pruebas:K","3.9"],
["A6-0","@lab_resultados:A6","@@lab_pruebas:HB","15.1"],
["A6-1","@lab_resultados:A6","@@lab_pruebas:HTO","45"],
["A6-2","@lab_resultados:A6","@@lab_pruebas:GB","8700"],
["A6-3","@lab_resultados:A6","@@lab_pruebas:PLT","240000"],
["A6-4","@lab_resultados:A6","@@lab_pruebas:GLU","101"],
["A7-0","@lab_resultados:A7","@@lab_pruebas:HB",null],
["A7-1","@lab_resultados:A7","@@lab_pruebas:GB",null],
["A7-2","@lab_resultados:A7","@@lab_pruebas:PCR",null],
["S5-0","@lab_resultados:S5","@@lab_pruebas:HB","9.4"],
["S5-1","@lab_resultados:S5","@@lab_pruebas:HTO","29"],
["S5-2","@lab_resultados:S5","@@lab_pruebas:GB","11200"],
["S5-3","@lab_resultados:S5","@@lab_pruebas:PLT","210000"],
["S5-4","@lab_resultados:S5","@@lab_pruebas:TP","13.1"],
["S7-0","@lab_resultados:S7","@@lab_pruebas:HB","6.8"],
["S7-1","@lab_resultados:S7","@@lab_pruebas:HTO","21"],
["S7-2","@lab_resultados:S7","@@lab_pruebas:GB","7600"],
["S7-3","@lab_resultados:S7","@@lab_pruebas:PLT","198000"],
["S7-4","@lab_resultados:S7","@lab_pruebas:5","8"],
["D8-0","@lab_resultados:D8","@@lab_pruebas:HB","11.2"],
["D8-1","@lab_resultados:D8","@@lab_pruebas:GB","24500"],
["D8-2","@lab_resultados:D8","@@lab_pruebas:PLT","132000"],
["D8-3","@lab_resultados:D8","@@lab_pruebas:PCR","188"],
["D8-4","@lab_resultados:D8","@@lab_pruebas:CREA","2.3"],
["D8-5","@lab_resultados:D8","@lab_pruebas:2","2.4"],
["O8-0","@lab_resultados:O8","@@lab_pruebas:HB","11.8"],
["O8-1","@lab_resultados:O8","@@lab_pruebas:HTO","35"],
["O8-2","@lab_resultados:O8","@@lab_pruebas:GB","9900"],
["O8-3","@lab_resultados:O8","@@lab_pruebas:PLT","220000"],
["O8-4","@lab_resultados:O8","@@lab_pruebas:GS","O+"],
["S1-0","@lab_resultados:S1","@@lab_pruebas:HB","14.4"],
["S1-1","@lab_resultados:S1","@@lab_pruebas:HTO","43"],
["S1-2","@lab_resultados:S1","@@lab_pruebas:GB","15600"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'lab_resultado_lineas', 'resultado_id,prueba_id,valor', $j$[
["S1-3","@lab_resultados:S1","@@lab_pruebas:PLT","275000"],
["D4-0","@lab_resultados:D4","@@lab_pruebas:HB","13.3"],
["D4-1","@lab_resultados:D4","@@lab_pruebas:GB","12100"],
["D4-2","@lab_resultados:D4","@@lab_pruebas:PLT","188000"],
["D4-3","@lab_resultados:D4","@@lab_pruebas:NA","151"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'img_informes', 'paciente_id,estudio_id,origen,admision_id,medico_solicita_id,radiologo_id,fecha,hallazgos,conclusion,estado', $j$[
["A3","@hos_pacientes:3","@@img_estudios:RX-TOR","HOSPITAL","@hos_admisiones:A3","@hos_medicos:1","@hos_medicos:1","hoy-1 13:00","Consolidación basal derecha con broncograma aéreo.","Neumonía basal derecha.","INFORMADO"],
["A2","@hos_pacientes:2","@@img_estudios:US-ABD","HOSPITAL","@hos_admisiones:A2","@hos_medicos:2","@hos_medicos:1","hoy-2 10:35","Páncreas aumentado de volumen, vía biliar normal.","Pancreatitis leve sin litiasis.","ENTREGADO"],
["A5","@hos_pacientes:5","@img_estudios:5","HOSPITAL","@hos_admisiones:A5","@hos_medicos:7","@hos_medicos:1","hoy-4 08:30","Defecto de llenado en arteria pulmonar derecha.","Tromboembolia pulmonar segmentaria.","INFORMADO"],
["A6","@hos_pacientes:6","@@img_estudios:TAC-CR","EMERGENCIA","@hos_admisiones:A6","@hos_medicos:8","@hos_medicos:1","ahora-130m","Sin hemorragia ni fracturas.","Estudio normal.","ENTREGADO"],
["A7","@hos_pacientes:7","@@img_estudios:US-ABD","EMERGENCIA","@hos_admisiones:A7","@hos_medicos:8","@hos_medicos:1","ahora-130m",null,null,"PENDIENTE"],
["A4","@hos_pacientes:4","@@img_estudios:RX-TOR","HOSPITAL","@hos_admisiones:A4","@hos_medicos:3","@hos_medicos:1","hoy-2 21:10",null,null,"PENDIENTE"],
["S5","@hos_pacientes:5","@img_estudios:1","HOSPITAL","@hos_admisiones:S5","@hos_medicos:5","@hos_medicos:1","hoy-22 12:00","Fractura transcervical de fémur izquierdo.","Fractura desplazada de cadera.","INFORMADO"],
["S7","@hos_pacientes:7","@@img_estudios:US-PEL","HOSPITAL","@hos_admisiones:S7","@hos_medicos:4","@hos_medicos:1","hoy-12 12:45","Útero de 14 cm con miomas intramurales.","Miomatosis uterina.","ENTREGADO"],
["S6","@hos_pacientes:6","@@img_estudios:US-ABD","HOSPITAL","@hos_admisiones:S6","@hos_medicos:2","@hos_medicos:1","hoy-16 19:50","Vesícula de pared engrosada con litos.","Colecistitis litiásica aguda.","INFORMADO"],
["D8","@hos_pacientes:24","@@img_estudios:RX-TOR","EMERGENCIA","@hos_admisiones:D8","@hos_medicos:7","@hos_medicos:1","hoy-13 23:20","Infiltrado bilateral difuso.","Neumonía bilateral.","ENTREGADO"],
["S4","@hos_pacientes:4","@@img_estudios:RX-EXT","HOSPITAL","@hos_admisiones:S4","@hos_medicos:5","@hos_medicos:1","hoy-40 15:40","Fractura de tercio medio de cúbito y radio.","Fractura desplazada.","INFORMADO"],
["D4","@hos_pacientes:20","@@img_estudios:TAC-CR","EMERGENCIA","@hos_admisiones:D4","@hos_medicos:7","@hos_medicos:1","hoy-139 15:40","Hematoma intraparenquimatoso de 45 ml.","Hemorragia intracerebral.","ENTREGADO"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'med_cotizaciones', 'paciente_id,nombre,fecha,vigencia_dias,paquete_id,procedimiento_id,aseguradora_id,detalle,total,estado,observaciones', $j$[
["COL","@hos_pacientes:13","BRENDA SANTIZO GIRÓN","hoy-2",15,"@hos_paquetes_qx:COL","@@med_procedimientos:51.23",null,[{"concepto":"Paquete COLECISTECTOMÍA LAPAROSCÓPICA todo incluido","valor":27000},{"concepto":"Incluye: sala, habitación, medicamentos, insumos y honorarios","valor":0},{"concepto":"Excluye: complicaciones y días adicionales","valor":0}],27000,"EMITIDA","Precio sujeto a evaluación preoperatoria."],
["APE","@hos_pacientes:14","DANIELA ARGUETA MUÑOZ","hoy-5",15,"@hos_paquetes_qx:APE","@@med_procedimientos:47.01","@hos_aseguradoras:3",[{"concepto":"Paquete APENDICECTOMÍA LAPAROSCÓPICA todo incluido","valor":22500},{"concepto":"Incluye: sala, habitación, medicamentos, insumos y honorarios","valor":0},{"concepto":"Excluye: complicaciones y días adicionales","valor":0}],22500,"ACEPTADA","Precio sujeto a evaluación preoperatoria."],
["HER","@hos_pacientes:16","XIMENA LEMUS CORADO","hoy-9",15,"@hos_paquetes_qx:HER","@@med_procedimientos:53.00",null,[{"concepto":"Paquete HERNIORRAFIA INGUINAL todo incluido","valor":16500},{"concepto":"Incluye: sala, habitación, medicamentos, insumos y honorarios","valor":0},{"concepto":"Excluye: complicaciones y días adicionales","valor":0}],16500,"EMITIDA","Precio sujeto a evaluación preoperatoria."],
["UMB","@hos_pacientes:11","PAOLA ESCOBAR TRUJILLO","hoy-13",15,"@hos_paquetes_qx:UMB","@@med_procedimientos:53.49",null,[{"concepto":"Paquete HERNIORRAFIA UMBILICAL todo incluido","valor":14400},{"concepto":"Incluye: sala, habitación, medicamentos, insumos y honorarios","valor":0},{"concepto":"Excluye: complicaciones y días adicionales","valor":0}],14400,"ACEPTADA","Precio sujeto a evaluación preoperatoria."],
["CES","@hos_pacientes:9","ANDREA VALENZUELA CHACÓN","hoy-18",15,"@hos_paquetes_qx:CES","@@med_procedimientos:74.1","@hos_aseguradoras:8",[{"concepto":"Paquete CESÁREA SEGMENTARIA todo incluido","valor":19500},{"concepto":"Incluye: sala, habitación, medicamentos, insumos y honorarios","valor":0},{"concepto":"Excluye: complicaciones y días adicionales","valor":0}],19500,"RECHAZADA","Precio sujeto a evaluación preoperatoria."],
["PAR","@hos_pacientes:10","KARLA JUÁREZ BONILLA","hoy-24",15,"@hos_paquetes_qx:PAR","@@med_procedimientos:73.59","@hos_aseguradoras:1",[{"concepto":"Paquete PARTO EUTÓCICO todo incluido","valor":12000},{"concepto":"Incluye: sala, habitación, medicamentos, insumos y honorarios","valor":0},{"concepto":"Excluye: complicaciones y días adicionales","valor":0}],12000,"ACEPTADA","Precio sujeto a evaluación preoperatoria."],
["ROD","@hos_pacientes:3","ESTEBAN QUIROA MÉNDEZ","hoy-31",15,"@hos_paquetes_qx:ROD","@@med_procedimientos:80.6","@hos_aseguradoras:3",[{"concepto":"Paquete MENISCECTOMÍA ARTROSCÓPICA todo incluido","valor":25500},{"concepto":"Incluye: sala, habitación, medicamentos, insumos y honorarios","valor":0},{"concepto":"Excluye: complicaciones y días adicionales","valor":0}],25500,"VENCIDA","Precio sujeto a evaluación preoperatoria."],
["HIS","@hos_pacientes:12","LORENA MAZARIEGOS CRUZ","hoy-40",15,"@hos_paquetes_qx:HIS","@@med_procedimientos:68.49","@hos_aseguradoras:2",[{"concepto":"Paquete HISTERECTOMÍA ABDOMINAL todo incluido","valor":29400},{"concepto":"Incluye: sala, habitación, medicamentos, insumos y honorarios","valor":0},{"concepto":"Excluye: complicaciones y días adicionales","valor":0}],29400,"VENCIDA","Precio sujeto a evaluación preoperatoria."]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'med_glosas', 'origen,reclamo_id,aseguradora_id,paciente_id,fecha,concepto,motivo,monto,estado,fecha_apelacion,argumento,monto_recuperado', $j$[
["S3","HOSPITAL","@hos_reclamos:S3","@hos_aseguradoras:3","@hos_pacientes:3","hoy-44","INSUMOS NO CUBIERTOS","NO CUBIERTO POR LA PÓLIZA",770.92,"ACEPTADA",null,null,0],
["S1","HOSPITAL","@hos_reclamos:S1","@hos_aseguradoras:1","@hos_pacientes:1","hoy-108","HONORARIO SOBRE TARIFA PACTADA","TARIFA EXCEDIDA",1089.54,"APELADA","hoy-98","Se adjuntan informe médico, órdenes y resultados que sustentan el cargo.",0],
["O1","HOSPITAL","@hos_reclamos:O1","@hos_aseguradoras:8","@hos_pacientes:9","hoy-136","FALTA INFORME DEL RECIÉN NACIDO","FALTA DE SOPORTE",512.32,"RECUPERADA","hoy-126","Se adjuntan informe médico, órdenes y resultados que sustentan el cargo.",409.86],
["D1","HOSPITAL","@hos_reclamos:D1","@hos_aseguradoras:5","@hos_pacientes:17","hoy-201","DÍAS DE CUIDADOS INTENSIVOS","NO PERTINENTE",2000.38,"APELADA","hoy-191","Se adjuntan informe médico, órdenes y resultados que sustentan el cargo.",0],
["D2","HOSPITAL","@hos_reclamos:D2","@hos_aseguradoras:6","@hos_pacientes:18","hoy-174","HOSPITALIZACIÓN SIN AUTORIZACIÓN PREVIA","SIN PREAUTORIZACIÓN",7686,"COBRADA AL PACIENTE",null,null,3843],
["S4","HOSPITAL","@hos_reclamos:S4","@hos_aseguradoras:4","@hos_pacientes:4","hoy-11","RAYOS X FACTURADO DOS VECES","CARGO DUPLICADO",2703.29,"RECUPERADA","hoy-1","Se adjuntan informe médico, órdenes y resultados que sustentan el cargo.",2703.29],
["D6","HOSPITAL","@hos_reclamos:D6","@hos_aseguradoras:7","@hos_pacientes:22","hoy-44","SOPORTE VENTILATORIO PROLONGADO","EXCLUSIÓN",3588.67,"RECIBIDA",null,null,0],
["S6","HOSPITAL","@hos_reclamos:S6","@hos_aseguradoras:6","@hos_pacientes:6","hoy-2","DIFERENCIA EN FECHA DE EGRESO","OTRO",2939.82,"RECIBIDA",null,null,0]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'med_incobrables', 'origen,referencia_id,deudor,fecha,saldo,dias,tipo,motivo', $j$[
["C-S1","CUENTA HOSPITALARIA","@hos_admisiones:S1","ROBERTO CASTAÑEDA LUNA","hoy-1",1097.8,129,"ESTIMACIÓN","Saldo con más de 90 días"],
["C-O1","CUENTA HOSPITALARIA","@hos_admisiones:O1","ANDREA VALENZUELA CHACÓN","hoy-2",846.36,158,"ESTIMACIÓN","Saldo con más de 90 días"],
["C-O2","CUENTA HOSPITALARIA","@hos_admisiones:O2","KARLA JUÁREZ BONILLA","hoy-3",360.16,108,"ESTIMACIÓN","Saldo con más de 90 días"],
["C-D3","CUENTA HOSPITALARIA","@hos_admisiones:D3","TOMÁS GALINDO SERRA","hoy-4",7961.1,165,"CASTIGO","Agotadas las gestiones de cobro"],
["C-D4","CUENTA HOSPITALARIA","@hos_admisiones:D4","MERCEDES PORRAS LEIVA","hoy-5",15476.65,133,"ESTIMACIÓN","Saldo con más de 90 días"],
["C-D5","CUENTA HOSPITALARIA","@hos_admisiones:D5","VÍCTOR ALVARADO PINEDA","hoy-6",1529.2,105,"ESTIMACIÓN","Saldo con más de 90 días"],
["R-O1","RECLAMO HOSPITAL","@hos_reclamos:O1","SEGUROS UNIVERSALES","hoy-7",1280.8,158,"ESTIMACIÓN","Saldo con más de 90 días"],
["R-D1","RECLAMO HOSPITAL","@hos_reclamos:D1","BUPA GUATEMALA","hoy-8",6223.39,224,"ESTIMACIÓN","Saldo con más de 90 días"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'ceye_ciclos', 'fecha,equipo,metodo,temperatura,presion,minutos,indicador_quimico,indicador_biologico,operador,estado,observaciones', $j$[
["1","hoy-27 07:30","AUTOCLAVE 2","VAPOR",134,"2.1 BAR",18,"VIRÓ","NEGATIVO","TEC. BEATRIZ SAMAYOA","LIBERADO",null],
["2","hoy-24 08:30","AUTOCLAVE 1","VAPOR",134,"2.1 BAR",18,"VIRÓ","NEGATIVO","TEC. BEATRIZ SAMAYOA","LIBERADO",null],
["3","hoy-20 06:30","ESTERILIZADOR DE PLASMA","PLASMA",52,null,55,"VIRÓ","NEGATIVO","TEC. BEATRIZ SAMAYOA","LIBERADO",null],
["4","hoy-15 07:30","AUTOCLAVE 1","VAPOR",134,"2.1 BAR",18,"VIRÓ","POSITIVO","TEC. BEATRIZ SAMAYOA","RECHAZADO","Paquetes reprocesados; equipo revisado."],
["5","hoy-11 08:30","AUTOCLAVE 2","VAPOR",134,"2.1 BAR",18,"VIRÓ","NEGATIVO","TEC. BEATRIZ SAMAYOA","LIBERADO",null],
["6","hoy-7 06:30","CÁMARA DE GAS","ÓXIDO DE ETILENO",52,null,55,"VIRÓ","NEGATIVO","TEC. BEATRIZ SAMAYOA","LIBERADO",null],
["7","hoy-3 07:30","AUTOCLAVE 2","VAPOR",134,"2.1 BAR",18,"VIRÓ","NEGATIVO","TEC. BEATRIZ SAMAYOA","LIBERADO",null],
["8","ahora-25m","AUTOCLAVE 1","VAPOR",134,"2.1 BAR",18,null,"PENDIENTE","TEC. BEATRIZ SAMAYOA","EN PROCESO",null]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'ceye_ciclo_items', 'ciclo_id,paquete_id,cantidad,lote,destino', $j$[
["1-0","@ceye_ciclos:1","@ceye_paquetes:1",2,"C1-DEMO","SALA DE PARTOS"],
["1-1","@ceye_ciclos:1","@ceye_paquetes:2",3,"C1-DEMO","EMERGENCIA"],
["2-0","@ceye_ciclos:2","@ceye_paquetes:2",2,"C2-DEMO","EMERGENCIA"],
["2-1","@ceye_ciclos:2","@ceye_paquetes:3",3,"C2-DEMO","SALA DE OPERACIONES 1"],
["3-0","@ceye_ciclos:3","@ceye_paquetes:5",2,"C3-DEMO","SALA DE OPERACIONES 1"],
["3-1","@ceye_ciclos:3","@ceye_paquetes:7",3,"C3-DEMO","SALA DE PARTOS"],
["4-0","@ceye_ciclos:4","@ceye_paquetes:4",2,"C4-DEMO","SALA DE PARTOS"],
["4-1","@ceye_ciclos:4","@ceye_paquetes:1",3,"C4-DEMO","EMERGENCIA"],
["5-0","@ceye_ciclos:5","@ceye_paquetes:5",2,"C5-DEMO","EMERGENCIA"],
["5-1","@ceye_ciclos:5","@ceye_paquetes:2",3,"C5-DEMO","SALA DE OPERACIONES 1"],
["6-0","@ceye_ciclos:6","@ceye_paquetes:6",2,"C6-DEMO","SALA DE OPERACIONES 1"],
["7-0","@ceye_ciclos:7","@ceye_paquetes:7",2,"C7-DEMO","SALA DE PARTOS"],
["7-1","@ceye_ciclos:7","@ceye_paquetes:4",3,"C7-DEMO","EMERGENCIA"],
["8-0","@ceye_ciclos:8","@ceye_paquetes:8",2,"C8-DEMO","EMERGENCIA"],
["8-1","@ceye_ciclos:8","@ceye_paquetes:1",3,"C8-DEMO","SALA DE OPERACIONES 1"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'med_mantenimientos', 'equipo,activo_codigo,area_id,tipo,programado,realizado,proveedor,tecnico,costo,falla,trabajo,estado,fuera_de_servicio,proximo', $j$[
["H1","VENTILADOR MECÁNICO DRÄGER SAVINA 300","DEMO-EQ1","@@hos_areas:3","PREVENTIVO","hoy-45","hoy-44","SERVICIO ELECTRÓNICO GALILEA","TÉCNICO DEL PROVEEDOR",1800,null,"Limpieza, revisión de componentes, pruebas de seguridad eléctrica y funcionamiento.","REALIZADO",false,"hoy+135"],
["H2","MÁQUINA DE ANESTESIA GE CARESTATION 620","DEMO-EQ2","@@hos_areas:4","CALIBRACIÓN","hoy-30","hoy-29","PROMEDICAL","TÉCNICO DEL PROVEEDOR",2200,null,"Limpieza, revisión de componentes, pruebas de seguridad eléctrica y funcionamiento.","REALIZADO",false,"hoy+150"],
["H3","MONITOR DE SIGNOS VITALES MINDRAY UMEC 12","DEMO-EQ3","@@hos_areas:2","VERIFICACIÓN","hoy-20","hoy-19","SERVICIO ELECTRÓNICO GALILEA","TÉCNICO DEL PROVEEDOR",450,null,"Limpieza, revisión de componentes, pruebas de seguridad eléctrica y funcionamiento.","REALIZADO",false,"hoy+160"],
["H4","AUTOCLAVE 1 TUTTNAUER","DEMO-EQ4","@@hos_areas:4","CORRECTIVO","hoy-14","hoy-13","PROMEDICAL","TÉCNICO DEL PROVEEDOR",3100,"Falla intermitente reportada por el servicio.","Limpieza, revisión de componentes, pruebas de seguridad eléctrica y funcionamiento.","REALIZADO",false,"hoy+166"],
["H5","DESFIBRILADOR ZOLL R SERIES","DEMO-EQ5","@@hos_areas:1","PREVENTIVO","hoy-3",null,"SERVICIO ELECTRÓNICO GALILEA","TÉCNICO DEL PROVEEDOR",0,null,null,"PROGRAMADO",false,null],
["H6","LÁMPARA CIELÍTICA","DEMO-EQ6","@@hos_areas:4","CORRECTIVO","hoy-1",null,"PROMEDICAL","TÉCNICO DEL PROVEEDOR",1250,"Falla intermitente reportada por el servicio.",null,"EN PROCESO",true,null],
["H7","BOMBA DE INFUSIÓN B. BRAUN INFUSOMAT SPACE","DEMO-EQ7","@@hos_areas:3","CALIBRACIÓN","hoy+6",null,"SERVICIO ELECTRÓNICO GALILEA","TÉCNICO DEL PROVEEDOR",0,null,null,"PROGRAMADO",false,null],
["H8","EQUIPO DE RAYOS X SIEMENS MULTIX","DEMO-EQ8","@@hos_areas:1","PREVENTIVO","hoy+15",null,"PROMEDICAL","TÉCNICO DEL PROVEEDOR",0,null,null,"PROGRAMADO",false,null]
]$j$);
update public.hos_camas c set estado = x.estado from (values ('1', 'OCUPADA'), ('2', 'OCUPADA'), ('3', 'OCUPADA'), ('4', 'LIMPIEZA'), ('5', 'MANTENIMIENTO'), ('6', 'OCUPADA'), ('7', 'OCUPADA'), ('8', 'OCUPADA')) x(clave, estado), public.salud_demo d where d.tabla = 'hos_camas' and d.parte <> 'PROPIO' and d.clave = x.clave and c.id = d.registro_id;
commit;
select orden, resultado, detalle from (
  select 1 as orden, 'Hospital: parte 5 de 5' as resultado, case when count(*) = 0 then 'Sin problemas' else count(*) || ' filas no entraron: copia esta tabla y envíala' end as detalle from public.salud_demo_avisos where script = '637 parte 5'
  union all (select 2, 'PROBLEMA · ' || tabla || ' ' || clave, detalle from public.salud_demo_avisos where script = '637 parte 5' order by id limit 40)
  union all (select 3, tabla, count(*) || ' registros' from public.salud_demo where tabla <> 'parte' group by tabla)) x order by orden, resultado;
