-- 638 · Clínicas médicas: datos de EJEMPLO para la empresa 1-01 (organización 1, localidad 1). PARTE 2 DE 3.
-- Ejecuta las partes en orden. Todos los nombres, teléfonos y documentos son ficticios. No modifica registros propios de la empresa.
-- Se puede repetir sin duplicar; repetir la parte 1 rehace los movimientos con las fechas del día (después repite las demás partes y el 639).
-- Todo lo creado queda anotado en public.salud_demo y se retira con el script 640. Al final muestra una tabla con el resultado.
begin;
set lock_timeout = '20s';

-- Lista de lo creado por estos scripts: sirve para actualizarlo sin duplicar y para retirarlo completo (script 640).
create table if not exists public.salud_demo (
  tabla text not null, clave text not null, registro_id bigint not null, parte text not null, creado_en timestamptz not null default now(),
  primary key (tabla, clave));
alter table public.salud_demo enable row level security;
revoke all on public.salud_demo from anon, authenticated;
create table if not exists public.salud_demo_avisos (id bigint generated always as identity primary key, script text, tabla text, clave text, detalle text, creado_en timestamptz not null default now());
alter table public.salud_demo_avisos enable row level security;
revoke all on public.salud_demo_avisos from anon, authenticated;
comment on table public.salud_demo is 'Registros de ejemplo de Hospital y Clínicas en 1-01 (scripts 637 a 639); el script 640 los retira y borra esta tabla.';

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

select pg_temp.sd_parte('638', 2, 3);
select pg_temp.sd_cargar('CLINICA', 'cli_consultas', 'cita_id,paciente_id,medico_id,fecha,peso_kg,talla_cm,presion,frecuencia_cardiaca,frecuencia_respiratoria,temperatura,saturacion,glucosa,motivo,historia,examen_fisico,plan,indicaciones,proxima_cita,estado,usuario', $j$[
["V1","@cli_citas:V1","@hos_pacientes:1","@hos_medicos:1","dh-206 07:58",58,154,"148/92",68,14,36.6,98,null,"CONTROL DE PRESIÓN ARTERIAL","Paciente consulta por control de presión arterial, de evolución reciente y sin otros síntomas de alarma.","Paciente orientado, ruidos cardíacos rítmicos, campos pulmonares limpios, sin edema.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-176","CERRADA","SISTEMA"],
["V2","@cli_citas:V2","@hos_pacientes:2","@hos_medicos:2","dh-192 08:04",63,157,"116/73",73,15,36.6,98,null,"MASA DOLOROSA EN LA ESPALDA","Paciente consulta por masa dolorosa en la espalda, de evolución reciente y sin otros síntomas de alarma.","Abdomen blando, depresible; lesión sin signos de extensión.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-162","CERRADA","SISTEMA"],
["V3","@cli_citas:V3","@hos_pacientes:4","@hos_medicos:3","dh-178 09:31",36,144,null,78,16,36.6,94,null,"TOS Y SILBIDO AL RESPIRAR","Paciente consulta por tos y silbido al respirar, de evolución reciente y sin otros síntomas de alarma.","Paciente activo, hidratado, orofaringe y tímpanos evaluados, tórax sin tiraje.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-148","CERRADA","SISTEMA"],
["V4","@cli_citas:V4","@hos_pacientes:9","@hos_medicos:4","dh-164 09:40",73,163,"124/79",83,17,36.6,98,null,"CONTROL PRENATAL","Paciente consulta por control prenatal, de evolución reciente y sin otros síntomas de alarma.","Abdomen acorde, sin dolor a la palpación; signos vitales maternos normales.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-134","CERRADA","SISTEMA"],
["V5","@cli_citas:V5","@hos_pacientes:5","@hos_medicos:5","dh-150 10:56",78,166,"128/82",88,18,36.6,98,null,"DOLOR DE RODILLA","Paciente consulta por dolor de rodilla, de evolución reciente y sin otros síntomas de alarma.","Dolor localizado a la movilización, sin inestabilidad, pulsos presentes.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-120","CERRADA","SISTEMA"],
["V6","@cli_citas:V6","@hos_pacientes:7","@hos_medicos:6","dh-136 11:14",83,169,"112/71",69,14,36.6,98,null,"DOLOR LUMBAR CRÓNICO","Paciente consulta por dolor lumbar crónico, de evolución reciente y sin otros síntomas de alarma.","Contractura muscular, fuerza y sensibilidad conservadas.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-106","CERRADA","SISTEMA"],
["V7","@cli_citas:V7","@hos_pacientes:3","@hos_medicos:7","dh-122 14:03",88,172,"116/74",74,15,36.6,94,null,"TOS CON FLEMA","Paciente consulta por tos con flema, de evolución reciente y sin otros síntomas de alarma.","Sibilancias espiratorias aisladas, sin dificultad respiratoria.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-92","CERRADA","SISTEMA"],
["V8","@cli_citas:V8","@hos_pacientes:6","@hos_medicos:8","dh-108 15:37",59,175,"120/77",79,16,38.1,98,null,"DOLOR DE GARGANTA","Paciente consulta por dolor de garganta, de evolución reciente y sin otros síntomas de alarma.","Paciente estable, mucosas húmedas, sin signos de alarma.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-78","CERRADA","SISTEMA"],
["V9","@cli_citas:V9","@hos_pacientes:14","@hos_medicos:8","dh-88 15:28",64,154,"124/80",84,17,36.6,98,null,"DIARREA Y MALESTAR","Paciente consulta por diarrea y malestar, de evolución reciente y sin otros síntomas de alarma.","Paciente estable, mucosas húmedas, sin signos de alarma.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-58","CERRADA","SISTEMA"],
["V10","@cli_citas:V10","@hos_pacientes:13","@hos_medicos:8","dh-88 16:14",69,157,"128/83",89,18,38.1,98,null,"SESIÓN DE TRATAMIENTO INYECTABLE","Asiste a su sesión programada con evolución satisfactoria.","Paciente estable, mucosas húmedas, sin signos de alarma.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-58","CERRADA","SISTEMA"],
["V11","@cli_citas:V11","@hos_pacientes:5","@hos_medicos:7","dh-82 14:01",74,160,"112/72",70,14,36.6,94,null,"FALTA DE AIRE CON EL EJERCICIO","Paciente consulta por falta de aire con el ejercicio, de evolución reciente y sin otros síntomas de alarma.","Sibilancias espiratorias aisladas, sin dificultad respiratoria.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-52","CERRADA","SISTEMA"],
["V12","@cli_citas:V12","@hos_pacientes:8","@hos_medicos:6","dh-76 11:10",79,163,"116/75",75,15,36.6,98,null,"DOLOR DE CABEZA FRECUENTE","Paciente consulta por dolor de cabeza frecuente, de evolución reciente y sin otros síntomas de alarma.","Contractura muscular, fuerza y sensibilidad conservadas.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-46","CERRADA","SISTEMA"],
["V13","@cli_citas:V13","@hos_pacientes:6","@hos_medicos:5","dh-70 10:56",84,166,"120/78",80,16,36.6,98,null,"TORCEDURA DE TOBILLO","Paciente consulta por torcedura de tobillo, de evolución reciente y sin otros síntomas de alarma.","Dolor localizado a la movilización, sin inestabilidad, pulsos presentes.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-40","CERRADA","SISTEMA"],
["V14","@cli_citas:V14","@hos_pacientes:12","@hos_medicos:4","dh-64 09:44",89,169,"124/81",85,17,36.6,98,null,"EXAMEN GINECOLÓGICO ANUAL","Paciente consulta por examen ginecológico anual, de evolución reciente y sin otros síntomas de alarma.","Abdomen acorde, sin dolor a la palpación; signos vitales maternos normales.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-34","CERRADA","SISTEMA"],
["V15","@cli_citas:V15","@hos_pacientes:RN1","@hos_medicos:3","dh-58 09:33",5.55,59,null,128,34,36.6,98,null,"CONTROL DE NIÑO SANO","Paciente consulta por control de niño sano, de evolución reciente y sin otros síntomas de alarma.","Paciente activo, hidratado, orofaringe y tímpanos evaluados, tórax sin tiraje.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-28","CERRADA","SISTEMA"],
["V16","@cli_citas:V16","@hos_pacientes:7","@hos_medicos:2","dh-52 08:07",65,175,"112/73",71,14,36.6,98,null,"ARDOR EN LA BOCA DEL ESTÓMAGO","Paciente consulta por ardor en la boca del estómago, de evolución reciente y sin otros síntomas de alarma.","Abdomen blando, depresible; lesión sin signos de extensión.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-22","CERRADA","SISTEMA"],
["V17","@cli_citas:V17","@hos_pacientes:3","@hos_medicos:1","dh-46 07:58",70,154,"116/76",76,15,36.6,98,168,"CONTROL DE DIABETES","Paciente consulta por control de diabetes, de evolución reciente y sin otros síntomas de alarma.","Paciente orientado, ruidos cardíacos rítmicos, campos pulmonares limpios, sin edema.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh-16","CERRADA","SISTEMA"],
["V18","@cli_citas:V18","@hos_pacientes:10","@hos_medicos:4","dh-25 09:34",75,157,"120/79",81,16,36.6,98,null,"DOLOR MENSTRUAL INTENSO","Paciente consulta por dolor menstrual intenso, de evolución reciente y sin otros síntomas de alarma.","Abdomen acorde, sin dolor a la palpación; signos vitales maternos normales.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+5","CERRADA","SISTEMA"],
["V19","@cli_citas:V19","@hos_pacientes:6","@hos_medicos:8","dh-25 15:31",80,160,"124/82",86,17,38.1,98,null,"DOLOR DE GARGANTA","Paciente consulta por dolor de garganta, de evolución reciente y sin otros síntomas de alarma.","Paciente estable, mucosas húmedas, sin signos de alarma.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+5","CERRADA","SISTEMA"],
["V20","@cli_citas:V20","@hos_pacientes:1","@hos_medicos:1","dh-24 08:10",85,163,"128/71",91,18,36.6,98,168,"CONTROL DE DIABETES","Paciente consulta por control de diabetes, de evolución reciente y sin otros síntomas de alarma.","Paciente orientado, ruidos cardíacos rítmicos, campos pulmonares limpios, sin edema.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+6","CERRADA","SISTEMA"],
["V21","@cli_citas:V21","@hos_pacientes:5","@hos_medicos:5","dh-24 10:56",90,166,"112/74",72,14,36.6,98,null,"TORCEDURA DE TOBILLO","Paciente consulta por torcedura de tobillo, de evolución reciente y sin otros síntomas de alarma.","Dolor localizado a la movilización, sin inestabilidad, pulsos presentes.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+6","CERRADA","SISTEMA"],
["V22","@cli_citas:V22","@hos_pacientes:2","@hos_medicos:2","dh-23 08:14",61,169,"116/77",77,15,36.6,98,null,"DOLOR ABDOMINAL RECURRENTE","Paciente consulta por dolor abdominal recurrente, de evolución reciente y sin otros síntomas de alarma.","Abdomen blando, depresible; lesión sin signos de extensión.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+7","CERRADA","SISTEMA"],
["V23","@cli_citas:V23","@hos_pacientes:12","@hos_medicos:6","dh-23 11:03",66,172,"120/80",82,16,36.6,98,null,"CONTRACTURA DE CUELLO","Paciente consulta por contractura de cuello, de evolución reciente y sin otros síntomas de alarma.","Contractura muscular, fuerza y sensibilidad conservadas.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+7","CERRADA","SISTEMA"],
["V24","@cli_citas:V24","@hos_pacientes:4","@hos_medicos:3","dh-22 09:37",36,144,null,87,17,36.6,94,null,"TOS Y SILBIDO AL RESPIRAR","Paciente consulta por tos y silbido al respirar, de evolución reciente y sin otros síntomas de alarma.","Paciente activo, hidratado, orofaringe y tímpanos evaluados, tórax sin tiraje.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+8","CERRADA","SISTEMA"],
["V25","@cli_citas:V25","@hos_pacientes:3","@hos_medicos:7","dh-22 13:58",76,154,"128/72",68,18,36.6,98,null,"TOS PERSISTENTE","Paciente consulta por tos persistente, de evolución reciente y sin otros síntomas de alarma.","Sibilancias espiratorias aisladas, sin dificultad respiratoria.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+8","CERRADA","SISTEMA"],
["V26","@cli_citas:V26","@hos_pacientes:14","@hos_medicos:4","dh-21 09:34",81,157,"112/75",73,14,36.6,98,null,"CONTROL PRENATAL","Paciente consulta por control prenatal, de evolución reciente y sin otros síntomas de alarma.","Abdomen acorde, sin dolor a la palpación; signos vitales maternos normales.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+9","CERRADA","SISTEMA"],
["V27","@cli_citas:V27","@hos_pacientes:13","@hos_medicos:8","dh-21 15:31",86,160,"116/78",78,15,36.6,98,null,"DIARREA Y MALESTAR","Paciente consulta por diarrea y malestar, de evolución reciente y sin otros síntomas de alarma.","Paciente estable, mucosas húmedas, sin signos de alarma.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+9","CERRADA","SISTEMA"],
["V28","@cli_citas:V28","@hos_pacientes:11","@hos_medicos:1","dh-20 08:10",91,163,"120/81",83,16,36.6,98,null,"COLESTEROL ELEVADO","Paciente consulta por colesterol elevado, de evolución reciente y sin otros síntomas de alarma.","Paciente orientado, ruidos cardíacos rítmicos, campos pulmonares limpios, sin edema.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+10","CERRADA","SISTEMA"],
["V29","@cli_citas:V29","@hos_pacientes:6","@hos_medicos:5","dh-20 10:56",62,166,"124/70",88,17,36.6,98,null,"DOLOR DE HOMBRO","Paciente consulta por dolor de hombro, de evolución reciente y sin otros síntomas de alarma.","Dolor localizado a la movilización, sin inestabilidad, pulsos presentes.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+10","CERRADA","SISTEMA"],
["V30","@cli_citas:V30","@hos_pacientes:8","@hos_medicos:2","dh-19 08:14",67,169,"128/73",69,18,36.6,98,null,"HERIDA EN EL ANTEBRAZO","Paciente consulta por herida en el antebrazo, de evolución reciente y sin otros síntomas de alarma.","Abdomen blando, depresible; lesión sin signos de extensión.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+11","CERRADA","SISTEMA"],
["V31","@cli_citas:V31","@hos_pacientes:1","@hos_medicos:6","dh-19 11:03",72,172,"112/76",74,14,36.6,98,null,"CEFALEA POR TENSIÓN","Paciente consulta por cefalea por tensión, de evolución reciente y sin otros síntomas de alarma.","Contractura muscular, fuerza y sensibilidad conservadas.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+11","CERRADA","SISTEMA"],
["V32","@cli_citas:V32","@hos_pacientes:RN1","@hos_medicos:3","dh-18 09:37",6.35,62,null,128,34,36.6,98,null,"CONTROL DE NIÑO SANO","Paciente consulta por control de niño sano, de evolución reciente y sin otros síntomas de alarma.","Paciente activo, hidratado, orofaringe y tímpanos evaluados, tórax sin tiraje.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+12","CERRADA","SISTEMA"],
["V33","@cli_citas:V33","@hos_pacientes:9","@hos_medicos:7","dh-18 13:58",82,154,"120/82",84,16,36.6,94,null,"TOS CON FLEMA","Paciente consulta por tos con flema, de evolución reciente y sin otros síntomas de alarma.","Sibilancias espiratorias aisladas, sin dificultad respiratoria.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+12","CERRADA","SISTEMA"],
["V34","@cli_citas:V34","@hos_pacientes:16","@hos_medicos:4","dh-17 09:34",87,157,"124/71",89,17,36.6,98,null,"CONTROL PRENATAL","Paciente consulta por control prenatal, de evolución reciente y sin otros síntomas de alarma.","Abdomen acorde, sin dolor a la palpación; signos vitales maternos normales.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+13","CERRADA","SISTEMA"],
["V35","@cli_citas:V35","@hos_pacientes:14","@hos_medicos:4","dh-17 10:11",58,160,"128/74",70,18,36.6,98,null,"SESIÓN DE CONTROL PRENATAL","Asiste a su sesión programada con evolución satisfactoria.","Abdomen acorde, sin dolor a la palpación; signos vitales maternos normales.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+13","CERRADA","SISTEMA"],
["V36","@cli_citas:V36","@hos_pacientes:10","@hos_medicos:8","dh-17 15:40",63,163,"112/77",75,14,36.6,98,null,"ARDOR AL ORINAR","Paciente consulta por ardor al orinar, de evolución reciente y sin otros síntomas de alarma.","Paciente estable, mucosas húmedas, sin signos de alarma.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+13","CERRADA","SISTEMA"],
["V37","@cli_citas:V37","@hos_pacientes:9","@hos_medicos:1","dh-16 07:56",68,166,"116/80",80,15,36.6,98,null,"CANSANCIO Y AUMENTO DE PESO","Paciente consulta por cansancio y aumento de peso, de evolución reciente y sin otros síntomas de alarma.","Paciente orientado, ruidos cardíacos rítmicos, campos pulmonares limpios, sin edema.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+14","CERRADA","SISTEMA"],
["V38","@cli_citas:V38","@hos_pacientes:11","@hos_medicos:1","dh-16 08:54",73,169,"120/83",85,16,36.6,98,168,"SESIÓN DE CONTROL DE DIABETES","Asiste a su sesión programada con evolución satisfactoria.","Paciente orientado, ruidos cardíacos rítmicos, campos pulmonares limpios, sin edema.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+14","CERRADA","SISTEMA"],
["V39","@cli_citas:V39","@hos_pacientes:8","@hos_medicos:5","dh-16 11:03",78,172,"124/72",90,17,36.6,98,null,"DOLOR DE CINTURA","Paciente consulta por dolor de cintura, de evolución reciente y sin otros síntomas de alarma.","Dolor localizado a la movilización, sin inestabilidad, pulsos presentes.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+14","CERRADA","SISTEMA"],
["V40","@cli_citas:V40","@hos_pacientes:3","@hos_medicos:5","dh-16 11:47",83,175,"128/75",71,18,36.6,98,null,"SESIÓN DE REHABILITACIÓN FÍSICA","Asiste a su sesión programada con evolución satisfactoria.","Dolor localizado a la movilización, sin inestabilidad, pulsos presentes.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+14","CERRADA","SISTEMA"],
["V41","@cli_citas:V41","@hos_pacientes:7","@hos_medicos:2","dh-15 07:58",88,154,"112/78",76,14,36.6,98,null,"MASA DOLOROSA EN LA ESPALDA","Paciente consulta por masa dolorosa en la espalda, de evolución reciente y sin otros síntomas de alarma.","Abdomen blando, depresible; lesión sin signos de extensión.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+15","CERRADA","SISTEMA"],
["V42","@cli_citas:V42","@hos_pacientes:6","@hos_medicos:2","dh-15 08:44",59,157,"116/81",81,15,36.6,98,null,"SESIÓN DE CURACIONES AVANZADAS","Asiste a su sesión programada con evolución satisfactoria.","Abdomen blando, depresible; lesión sin signos de extensión.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+15","CERRADA","SISTEMA"],
["V43","@cli_citas:V43","@hos_pacientes:11","@hos_medicos:6","dh-15 11:01",64,160,"120/70",86,16,36.6,98,null,"DOLOR LUMBAR CRÓNICO","Paciente consulta por dolor lumbar crónico, de evolución reciente y sin otros síntomas de alarma.","Contractura muscular, fuerza y sensibilidad conservadas.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+15","CERRADA","SISTEMA"],
["V44","@cli_citas:V44","@hos_pacientes:2","@hos_medicos:6","dh-15 11:50",69,163,"124/73",91,17,36.6,98,null,"SESIÓN DE TERAPIA DEL DOLOR","Asiste a su sesión programada con evolución satisfactoria.","Contractura muscular, fuerza y sensibilidad conservadas.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+15","CERRADA","SISTEMA"],
["V45","@cli_citas:V45","@hos_pacientes:RN2","@hos_medicos:3","dh-14 09:26",5.82,60,null,128,34,36.6,98,null,"CONTROL DE NIÑO SANO","Paciente consulta por control de niño sano, de evolución reciente y sin otros síntomas de alarma.","Paciente activo, hidratado, orofaringe y tímpanos evaluados, tórax sin tiraje.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+16","CERRADA","SISTEMA"],
["V46","@cli_citas:V46","@hos_pacientes:4","@hos_medicos:3","dh-14 10:24",36,144,null,77,14,36.6,94,null,"SESIÓN DE NEBULIZACIONES","Asiste a su sesión programada con evolución satisfactoria.","Paciente activo, hidratado, orofaringe y tímpanos evaluados, tórax sin tiraje.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+16","CERRADA","SISTEMA"],
["V47","@cli_citas:V47","@hos_pacientes:1","@hos_medicos:7","dh-14 14:03",84,172,"116/82",82,15,36.6,94,null,"FALTA DE AIRE CON EL EJERCICIO","Paciente consulta por falta de aire con el ejercicio, de evolución reciente y sin otros síntomas de alarma.","Sibilancias espiratorias aisladas, sin dificultad respiratoria.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+16","CERRADA","SISTEMA"],
["V48","@cli_citas:V48","@hos_pacientes:9","@hos_medicos:7","dh-14 14:47",89,175,"120/71",87,16,36.6,94,null,"SESIÓN DE REHABILITACIÓN PULMONAR","Asiste a su sesión programada con evolución satisfactoria.","Sibilancias espiratorias aisladas, sin dificultad respiratoria.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+16","CERRADA","SISTEMA"],
["V49","@cli_citas:V49","@hos_pacientes:15","@hos_medicos:4","dh-13 09:28",60,154,"124/74",68,17,36.6,98,null,"CONTROL PRENATAL","Paciente consulta por control prenatal, de evolución reciente y sin otros síntomas de alarma.","Abdomen acorde, sin dolor a la palpación; signos vitales maternos normales.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+17","CERRADA","SISTEMA"],
["V50","@cli_citas:V50","@hos_pacientes:14","@hos_medicos:4","dh-13 10:14",65,157,"128/77",73,18,36.6,98,null,"SESIÓN DE CONTROL PRENATAL","Asiste a su sesión programada con evolución satisfactoria.","Abdomen acorde, sin dolor a la palpación; signos vitales maternos normales.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+17","CERRADA","SISTEMA"],
["V51","@cli_citas:V51","@hos_pacientes:7","@hos_medicos:8","dh-13 15:31",70,160,"112/80",78,14,38.1,98,null,"GRIPE Y FIEBRE","Paciente consulta por gripe y fiebre, de evolución reciente y sin otros síntomas de alarma.","Paciente estable, mucosas húmedas, sin signos de alarma.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+17","CERRADA","SISTEMA"],
["V52","@cli_citas:V52","@hos_pacientes:3","@hos_medicos:1","dh-12 08:10",75,163,"148/92",83,15,36.6,98,null,"CONTROL DE PRESIÓN ARTERIAL","Paciente consulta por control de presión arterial, de evolución reciente y sin otros síntomas de alarma.","Paciente orientado, ruidos cardíacos rítmicos, campos pulmonares limpios, sin edema.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+18","CERRADA","SISTEMA"],
["V53","@cli_citas:V53","@hos_pacientes:11","@hos_medicos:1","dh-12 08:36",80,166,"120/72",88,16,36.6,98,168,"SESIÓN DE CONTROL DE DIABETES","Asiste a su sesión programada con evolución satisfactoria.","Paciente orientado, ruidos cardíacos rítmicos, campos pulmonares limpios, sin edema.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+18","CERRADA","SISTEMA"],
["V54","@cli_citas:V54","@hos_pacientes:3","@hos_medicos:5","dh-12 11:14",85,169,"124/75",69,17,36.6,98,null,"DOLOR DE RODILLA","Paciente consulta por dolor de rodilla, de evolución reciente y sin otros síntomas de alarma.","Dolor localizado a la movilización, sin inestabilidad, pulsos presentes.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+18","CERRADA","SISTEMA"],
["V55","@cli_citas:V55","@hos_pacientes:3","@hos_medicos:5","dh-12 11:43",90,172,"128/78",74,18,36.6,98,null,"SESIÓN DE REHABILITACIÓN FÍSICA","Asiste a su sesión programada con evolución satisfactoria.","Dolor localizado a la movilización, sin inestabilidad, pulsos presentes.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+18","CERRADA","SISTEMA"],
["V56","@cli_citas:V56","@hos_pacientes:10","@hos_medicos:2","dh-11 08:07",61,175,"112/81",79,14,36.6,98,null,"ARDOR EN LA BOCA DEL ESTÓMAGO","Paciente consulta por ardor en la boca del estómago, de evolución reciente y sin otros síntomas de alarma.","Abdomen blando, depresible; lesión sin signos de extensión.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+19","CERRADA","SISTEMA"],
["V57","@cli_citas:V57","@hos_pacientes:6","@hos_medicos:2","dh-11 08:38",66,154,"116/70",84,15,36.6,98,null,"SESIÓN DE CURACIONES AVANZADAS","Asiste a su sesión programada con evolución satisfactoria.","Abdomen blando, depresible; lesión sin signos de extensión.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+19","CERRADA","SISTEMA"],
["V58","@cli_citas:V58","@hos_pacientes:10","@hos_medicos:6","dh-11 11:04",71,157,"120/73",89,16,36.6,98,null,"DOLOR DE CABEZA FRECUENTE","Paciente consulta por dolor de cabeza frecuente, de evolución reciente y sin otros síntomas de alarma.","Contractura muscular, fuerza y sensibilidad conservadas.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+19","CERRADA","SISTEMA"],
["V59","@cli_citas:V59","@hos_pacientes:2","@hos_medicos:6","dh-11 11:41",76,160,"124/76",70,17,36.6,98,null,"SESIÓN DE TERAPIA DEL DOLOR","Asiste a su sesión programada con evolución satisfactoria.","Contractura muscular, fuerza y sensibilidad conservadas.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+19","CERRADA","SISTEMA"],
["V60","@cli_citas:V60","@hos_pacientes:RN3","@hos_medicos:3","dh-10 09:40",3.78,52,null,128,34,36.6,98,null,"CONTROL DE CRECIMIENTO","Paciente consulta por control de crecimiento, de evolución reciente y sin otros síntomas de alarma.","Paciente activo, hidratado, orofaringe y tímpanos evaluados, tórax sin tiraje.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+20","CERRADA","SISTEMA"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_consultas', 'cita_id,paciente_id,medico_id,fecha,peso_kg,talla_cm,presion,frecuencia_cardiaca,frecuencia_respiratoria,temperatura,saturacion,glucosa,motivo,historia,examen_fisico,plan,indicaciones,proxima_cita,estado,usuario', $j$[
["V61","@cli_citas:V61","@hos_pacientes:4","@hos_medicos:3","dh-10 10:06",36,144,null,80,14,36.6,94,null,"SESIÓN DE NEBULIZACIONES","Asiste a su sesión programada con evolución satisfactoria.","Paciente activo, hidratado, orofaringe y tímpanos evaluados, tórax sin tiraje.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+20","CERRADA","SISTEMA"],
["V62","@cli_citas:V62","@hos_pacientes:16","@hos_medicos:7","dh-10 14:14",91,169,"116/71",85,15,36.6,98,null,"CONGESTIÓN NASAL","Paciente consulta por congestión nasal, de evolución reciente y sin otros síntomas de alarma.","Sibilancias espiratorias aisladas, sin dificultad respiratoria.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+20","CERRADA","SISTEMA"],
["V63","@cli_citas:V63","@hos_pacientes:9","@hos_medicos:7","dh-10 14:43",62,172,"120/74",90,16,36.6,94,null,"SESIÓN DE REHABILITACIÓN PULMONAR","Asiste a su sesión programada con evolución satisfactoria.","Sibilancias espiratorias aisladas, sin dificultad respiratoria.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+20","CERRADA","SISTEMA"],
["V64","@cli_citas:V64","@hos_pacientes:9","@hos_medicos:4","dh-9 09:37",67,175,"124/77",71,17,36.6,98,null,"FLUJO Y MOLESTIA VAGINAL","Paciente consulta por flujo y molestia vaginal, de evolución reciente y sin otros síntomas de alarma.","Abdomen acorde, sin dolor a la palpación; signos vitales maternos normales.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+21","CERRADA","SISTEMA"],
["V65","@cli_citas:V65","@hos_pacientes:14","@hos_medicos:4","dh-9 10:08",72,154,"128/80",76,18,36.6,98,null,"SESIÓN DE CONTROL PRENATAL","Asiste a su sesión programada con evolución satisfactoria.","Abdomen acorde, sin dolor a la palpación; signos vitales maternos normales.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+21","CERRADA","SISTEMA"],
["V66","@cli_citas:V66","@hos_pacientes:11","@hos_medicos:8","dh-9 15:34",77,157,"112/83",81,14,38.1,98,null,"DOLOR DE GARGANTA","Paciente consulta por dolor de garganta, de evolución reciente y sin otros síntomas de alarma.","Paciente estable, mucosas húmedas, sin signos de alarma.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+21","CERRADA","SISTEMA"],
["V67","@cli_citas:V67","@hos_pacientes:1","@hos_medicos:1","dh-8 08:01",82,160,"116/72",86,15,36.6,98,168,"CONTROL DE DIABETES","Paciente consulta por control de diabetes, de evolución reciente y sin otros síntomas de alarma.","Paciente orientado, ruidos cardíacos rítmicos, campos pulmonares limpios, sin edema.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+22","CERRADA","SISTEMA"],
["V68","@cli_citas:V68","@hos_pacientes:11","@hos_medicos:1","dh-8 08:50",87,163,"120/75",91,16,36.6,98,168,"SESIÓN DE CONTROL DE DIABETES","Asiste a su sesión programada con evolución satisfactoria.","Paciente orientado, ruidos cardíacos rítmicos, campos pulmonares limpios, sin edema.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+22","CERRADA","SISTEMA"],
["V69","@cli_citas:V69","@hos_pacientes:5","@hos_medicos:5","dh-8 10:56",58,166,"124/78",72,17,36.6,98,null,"TORCEDURA DE TOBILLO","Paciente consulta por torcedura de tobillo, de evolución reciente y sin otros síntomas de alarma.","Dolor localizado a la movilización, sin inestabilidad, pulsos presentes.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+22","CERRADA","SISTEMA"],
["V70","@cli_citas:V70","@hos_pacientes:3","@hos_medicos:5","dh-8 11:54",63,169,"128/81",77,18,36.6,98,null,"SESIÓN DE REHABILITACIÓN FÍSICA","Asiste a su sesión programada con evolución satisfactoria.","Dolor localizado a la movilización, sin inestabilidad, pulsos presentes.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+22","CERRADA","SISTEMA"],
["V71","@cli_citas:V71","@hos_pacientes:6","@hos_medicos:2","dh-7 08:03",68,172,"112/70",82,14,36.6,98,null,"DOLOR ABDOMINAL RECURRENTE","Paciente consulta por dolor abdominal recurrente, de evolución reciente y sin otros síntomas de alarma.","Abdomen blando, depresible; lesión sin signos de extensión.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+23","CERRADA","SISTEMA"],
["V72","@cli_citas:V72","@hos_pacientes:6","@hos_medicos:2","dh-7 08:47",73,175,"116/73",87,15,36.6,98,null,"SESIÓN DE CURACIONES AVANZADAS","Asiste a su sesión programada con evolución satisfactoria.","Abdomen blando, depresible; lesión sin signos de extensión.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+23","CERRADA","SISTEMA"],
["V73","@cli_citas:V73","@hos_pacientes:2","@hos_medicos:6","dh-7 10:58",78,154,"120/76",68,16,36.6,98,null,"CONTRACTURA DE CUELLO","Paciente consulta por contractura de cuello, de evolución reciente y sin otros síntomas de alarma.","Contractura muscular, fuerza y sensibilidad conservadas.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+23","CERRADA","SISTEMA"],
["V74","@cli_citas:V74","@hos_pacientes:2","@hos_medicos:6","dh-7 11:44",83,157,"124/79",73,17,36.6,98,null,"SESIÓN DE TERAPIA DEL DOLOR","Asiste a su sesión programada con evolución satisfactoria.","Contractura muscular, fuerza y sensibilidad conservadas.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+23","CERRADA","SISTEMA"],
["V75","@cli_citas:V75","@hos_pacientes:4","@hos_medicos:3","dh-6 09:31",36,144,null,78,18,38.1,98,null,"FIEBRE Y DOLOR DE OÍDO","Paciente consulta por fiebre y dolor de oído, de evolución reciente y sin otros síntomas de alarma.","Paciente activo, hidratado, orofaringe y tímpanos evaluados, tórax sin tiraje.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+24","CERRADA","SISTEMA"],
["V76","@cli_citas:V76","@hos_pacientes:4","@hos_medicos:3","dh-6 10:20",36,144,null,83,14,36.6,94,null,"SESIÓN DE NEBULIZACIONES","Asiste a su sesión programada con evolución satisfactoria.","Paciente activo, hidratado, orofaringe y tímpanos evaluados, tórax sin tiraje.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+24","CERRADA","SISTEMA"],
["V77","@cli_citas:V77","@hos_pacientes:4","@hos_medicos:7","dh-6 13:56",36,144,null,88,15,36.6,98,null,"TOS PERSISTENTE","Paciente consulta por tos persistente, de evolución reciente y sin otros síntomas de alarma.","Sibilancias espiratorias aisladas, sin dificultad respiratoria.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+24","CERRADA","SISTEMA"],
["V78","@cli_citas:V78","@hos_pacientes:9","@hos_medicos:7","dh-6 14:54",69,169,"120/77",69,16,36.6,94,null,"SESIÓN DE REHABILITACIÓN PULMONAR","Asiste a su sesión programada con evolución satisfactoria.","Sibilancias espiratorias aisladas, sin dificultad respiratoria.","Continuar con las sesiones del paquete.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+24","CERRADA","SISTEMA"],
["V79","@cli_citas:V79","@hos_pacientes:12","@hos_medicos:4","dh-5 09:33",74,172,"124/80",74,17,36.6,98,null,"EXAMEN GINECOLÓGICO ANUAL","Paciente consulta por examen ginecológico anual, de evolución reciente y sin otros síntomas de alarma.","Abdomen acorde, sin dolor a la palpación; signos vitales maternos normales.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+25","CERRADA","SISTEMA"],
["V80","@cli_citas:V80","@hos_pacientes:15","@hos_medicos:8","dh-5 15:37",79,175,"128/83",79,18,36.6,98,null,"DIARREA Y MALESTAR","Paciente consulta por diarrea y malestar, de evolución reciente y sin otros síntomas de alarma.","Paciente estable, mucosas húmedas, sin signos de alarma.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+25","CERRADA","SISTEMA"],
["V81","@cli_citas:V81","@hos_pacientes:8","@hos_medicos:1","dh-4 07:58",84,154,"112/72",84,14,36.6,98,null,"COLESTEROL ELEVADO","Paciente consulta por colesterol elevado, de evolución reciente y sin otros síntomas de alarma.","Paciente orientado, ruidos cardíacos rítmicos, campos pulmonares limpios, sin edema.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+26","CERRADA","SISTEMA"],
["V82","@cli_citas:V82","@hos_pacientes:7","@hos_medicos:5","dh-4 11:04",89,157,"116/75",89,15,36.6,98,null,"DOLOR DE HOMBRO","Paciente consulta por dolor de hombro, de evolución reciente y sin otros síntomas de alarma.","Dolor localizado a la movilización, sin inestabilidad, pulsos presentes.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+26","CERRADA","SISTEMA"],
["V83","@cli_citas:V83","@hos_pacientes:12","@hos_medicos:2","dh-3 08:01",60,160,"120/78",70,16,36.6,98,null,"HERIDA EN EL ANTEBRAZO","Paciente consulta por herida en el antebrazo, de evolución reciente y sin otros síntomas de alarma.","Abdomen blando, depresible; lesión sin signos de extensión.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+27","CERRADA","SISTEMA"],
["V84","@cli_citas:V84","@hos_pacientes:6","@hos_medicos:6","dh-3 11:10",65,163,"124/81",75,17,36.6,98,null,"CEFALEA POR TENSIÓN","Paciente consulta por cefalea por tensión, de evolución reciente y sin otros síntomas de alarma.","Contractura muscular, fuerza y sensibilidad conservadas.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+27","CERRADA","SISTEMA"],
["V85","@cli_citas:V85","@hos_pacientes:RN5","@hos_medicos:3","dh-2 09:26",3.26,50,null,128,34,36.6,98,null,"CONTROL DE CRECIMIENTO","Paciente consulta por control de crecimiento, de evolución reciente y sin otros síntomas de alarma.","Paciente activo, hidratado, orofaringe y tímpanos evaluados, tórax sin tiraje.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+28","CERRADA","SISTEMA"],
["V86","@cli_citas:V86","@hos_pacientes:8","@hos_medicos:7","dh-2 14:14",75,169,"112/73",85,14,36.6,94,null,"TOS CON FLEMA","Paciente consulta por tos con flema, de evolución reciente y sin otros síntomas de alarma.","Sibilancias espiratorias aisladas, sin dificultad respiratoria.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+28","CERRADA","SISTEMA"],
["V87","@cli_citas:V87","@hos_pacientes:9","@hos_medicos:1","hoy 08:03",80,172,"116/76",90,15,36.6,98,null,"CANSANCIO Y AUMENTO DE PESO","Paciente consulta por cansancio y aumento de peso, de evolución reciente y sin otros síntomas de alarma.","Paciente orientado, ruidos cardíacos rítmicos, campos pulmonares limpios, sin edema.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+30","CERRADA","SISTEMA"],
["V88","@cli_citas:V88","@hos_pacientes:10","@hos_medicos:2","hoy 08:07",85,175,"120/79",71,16,36.6,98,null,"HERIDA EN EL ANTEBRAZO","Paciente consulta por herida en el antebrazo, de evolución reciente y sin otros síntomas de alarma.","Abdomen blando, depresible; lesión sin signos de extensión.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+30","CERRADA","SISTEMA"],
["V89","@cli_citas:V89","@hos_pacientes:RN4","@hos_medicos:3","ahora-14m",2.38,46,null,128,34,36.6,98,null,"CONTROL DE NIÑO SANO","Paciente consulta por control de niño sano, de evolución reciente y sin otros síntomas de alarma.","Paciente activo, hidratado, orofaringe y tímpanos evaluados, tórax sin tiraje.",null,null,null,"ABIERTA","SISTEMA"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_consulta_diagnosticos', 'consulta_id,codigo,descripcion,tipo,condicion', $j$[
["V1","@cli_consultas:V1","I10","Hipertensión esencial (primaria)","PRINCIPAL","NUEVO"],
["V1-2","@cli_consultas:V1","K21.9","Enfermedad por reflujo gastroesofágico","SECUNDARIO","NUEVO"],
["V2","@cli_consultas:V2","L02.9","Absceso cutáneo, furúnculo y carbunco","PRINCIPAL","NUEVO"],
["V3","@cli_consultas:V3","J45.9","Asma, no especificada","PRINCIPAL","NUEVO"],
["V4","@cli_consultas:V4","Z34.9","Supervisión de embarazo normal","PRINCIPAL","NUEVO"],
["V5","@cli_consultas:V5","M17.9","Gonartrosis, no especificada","PRINCIPAL","NUEVO"],
["V5-2","@cli_consultas:V5","E66.9","Obesidad, no especificada","SECUNDARIO","NUEVO"],
["V6","@cli_consultas:V6","M54.5","Lumbago no especificado","PRINCIPAL","NUEVO"],
["V7","@cli_consultas:V7","J20.9","Bronquitis aguda, no especificada","PRINCIPAL","NUEVO"],
["V8","@cli_consultas:V8","J02.9","Faringitis aguda, no especificada","PRINCIPAL","NUEVO"],
["V9","@cli_consultas:V9","A09","Diarrea y gastroenteritis de presunto origen infeccioso","PRINCIPAL","NUEVO"],
["V9-2","@cli_consultas:V9","K21.9","Enfermedad por reflujo gastroesofágico","SECUNDARIO","NUEVO"],
["V10","@cli_consultas:V10","J02.9","Faringitis aguda, no especificada","PRINCIPAL","NUEVO"],
["V11","@cli_consultas:V11","J45.9","Asma, no especificada","PRINCIPAL","NUEVO"],
["V12","@cli_consultas:V12","G43.9","Migraña, no especificada","PRINCIPAL","NUEVO"],
["V13","@cli_consultas:V13","S93.4","Esguince y torcedura del tobillo","PRINCIPAL","NUEVO"],
["V13-2","@cli_consultas:V13","E66.9","Obesidad, no especificada","SECUNDARIO","NUEVO"],
["V14","@cli_consultas:V14","Z01.4","Examen ginecológico (general) (de rutina)","PRINCIPAL","NUEVO"],
["V15","@cli_consultas:V15","Z00.1","Control de salud de rutina del niño","PRINCIPAL","NUEVO"],
["V16","@cli_consultas:V16","K29.7","Gastritis, no especificada","PRINCIPAL","NUEVO"],
["V17","@cli_consultas:V17","E11.9","Diabetes mellitus tipo 2 sin complicaciones","PRINCIPAL","NUEVO"],
["V17-2","@cli_consultas:V17","K21.9","Enfermedad por reflujo gastroesofágico","SECUNDARIO","NUEVO"],
["V18","@cli_consultas:V18","N94.6","Dismenorrea, no especificada","PRINCIPAL","NUEVO"],
["V19","@cli_consultas:V19","J02.9","Faringitis aguda, no especificada","PRINCIPAL","SUBSECUENTE"],
["V20","@cli_consultas:V20","E11.9","Diabetes mellitus tipo 2 sin complicaciones","PRINCIPAL","NUEVO"],
["V21","@cli_consultas:V21","S93.4","Esguince y torcedura del tobillo","PRINCIPAL","NUEVO"],
["V21-2","@cli_consultas:V21","E66.9","Obesidad, no especificada","SECUNDARIO","NUEVO"],
["V22","@cli_consultas:V22","R10.4","Dolor abdominal, otro y el no especificado","PRINCIPAL","NUEVO"],
["V23","@cli_consultas:V23","M79.1","Mialgia","PRINCIPAL","NUEVO"],
["V24","@cli_consultas:V24","J45.9","Asma, no especificada","PRINCIPAL","SUBSECUENTE"],
["V25","@cli_consultas:V25","R05","Tos","PRINCIPAL","NUEVO"],
["V25-2","@cli_consultas:V25","K21.9","Enfermedad por reflujo gastroesofágico","SECUNDARIO","NUEVO"],
["V26","@cli_consultas:V26","Z34.9","Supervisión de embarazo normal","PRINCIPAL","NUEVO"],
["V27","@cli_consultas:V27","A09","Diarrea y gastroenteritis de presunto origen infeccioso","PRINCIPAL","NUEVO"],
["V28","@cli_consultas:V28","E78.5","Hiperlipidemia, no especificada","PRINCIPAL","NUEVO"],
["V29","@cli_consultas:V29","M25.5","Dolor en articulación","PRINCIPAL","NUEVO"],
["V29-2","@cli_consultas:V29","E66.9","Obesidad, no especificada","SECUNDARIO","NUEVO"],
["V30","@cli_consultas:V30","T14.1","Herida de región no especificada del cuerpo","PRINCIPAL","NUEVO"],
["V31","@cli_consultas:V31","G44.2","Cefalea tensional","PRINCIPAL","NUEVO"],
["V32","@cli_consultas:V32","Z00.1","Control de salud de rutina del niño","PRINCIPAL","SUBSECUENTE"],
["V33","@cli_consultas:V33","J20.9","Bronquitis aguda, no especificada","PRINCIPAL","NUEVO"],
["V33-2","@cli_consultas:V33","K21.9","Enfermedad por reflujo gastroesofágico","SECUNDARIO","NUEVO"],
["V34","@cli_consultas:V34","Z34.9","Supervisión de embarazo normal","PRINCIPAL","NUEVO"],
["V35","@cli_consultas:V35","Z34.9","Supervisión de embarazo normal","PRINCIPAL","SUBSECUENTE"],
["V36","@cli_consultas:V36","N39.0","Infección de vías urinarias, sitio no especificado","PRINCIPAL","NUEVO"],
["V37","@cli_consultas:V37","E03.9","Hipotiroidismo, no especificado","PRINCIPAL","NUEVO"],
["V37-2","@cli_consultas:V37","E66.9","Obesidad, no especificada","SECUNDARIO","NUEVO"],
["V38","@cli_consultas:V38","E11.9","Diabetes mellitus tipo 2 sin complicaciones","PRINCIPAL","NUEVO"],
["V39","@cli_consultas:V39","M54.5","Lumbago no especificado","PRINCIPAL","NUEVO"],
["V40","@cli_consultas:V40","M54.5","Lumbago no especificado","PRINCIPAL","NUEVO"],
["V41","@cli_consultas:V41","L02.9","Absceso cutáneo, furúnculo y carbunco","PRINCIPAL","NUEVO"],
["V41-2","@cli_consultas:V41","K21.9","Enfermedad por reflujo gastroesofágico","SECUNDARIO","NUEVO"],
["V42","@cli_consultas:V42","L02.9","Absceso cutáneo, furúnculo y carbunco","PRINCIPAL","NUEVO"],
["V43","@cli_consultas:V43","M54.5","Lumbago no especificado","PRINCIPAL","NUEVO"],
["V44","@cli_consultas:V44","M54.5","Lumbago no especificado","PRINCIPAL","NUEVO"],
["V45","@cli_consultas:V45","Z00.1","Control de salud de rutina del niño","PRINCIPAL","NUEVO"],
["V46","@cli_consultas:V46","J45.9","Asma, no especificada","PRINCIPAL","SUBSECUENTE"],
["V47","@cli_consultas:V47","J45.9","Asma, no especificada","PRINCIPAL","NUEVO"],
["V48","@cli_consultas:V48","J20.9","Bronquitis aguda, no especificada","PRINCIPAL","SUBSECUENTE"],
["V49","@cli_consultas:V49","Z34.9","Supervisión de embarazo normal","PRINCIPAL","NUEVO"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_consulta_diagnosticos', 'consulta_id,codigo,descripcion,tipo,condicion', $j$[
["V49-2","@cli_consultas:V49","K21.9","Enfermedad por reflujo gastroesofágico","SECUNDARIO","NUEVO"],
["V50","@cli_consultas:V50","Z34.9","Supervisión de embarazo normal","PRINCIPAL","SUBSECUENTE"],
["V51","@cli_consultas:V51","J00","Rinofaringitis aguda (resfriado común)","PRINCIPAL","NUEVO"],
["V52","@cli_consultas:V52","I10","Hipertensión esencial (primaria)","PRINCIPAL","NUEVO"],
["V53","@cli_consultas:V53","E11.9","Diabetes mellitus tipo 2 sin complicaciones","PRINCIPAL","SUBSECUENTE"],
["V54","@cli_consultas:V54","M17.9","Gonartrosis, no especificada","PRINCIPAL","NUEVO"],
["V55","@cli_consultas:V55","M54.5","Lumbago no especificado","PRINCIPAL","SUBSECUENTE"],
["V56","@cli_consultas:V56","K29.7","Gastritis, no especificada","PRINCIPAL","NUEVO"],
["V57","@cli_consultas:V57","L02.9","Absceso cutáneo, furúnculo y carbunco","PRINCIPAL","SUBSECUENTE"],
["V58","@cli_consultas:V58","G43.9","Migraña, no especificada","PRINCIPAL","NUEVO"],
["V59","@cli_consultas:V59","M54.5","Lumbago no especificado","PRINCIPAL","SUBSECUENTE"],
["V60","@cli_consultas:V60","Z00.1","Control de salud de rutina del niño","PRINCIPAL","NUEVO"],
["V61","@cli_consultas:V61","J45.9","Asma, no especificada","PRINCIPAL","SUBSECUENTE"],
["V62","@cli_consultas:V62","J30.4","Rinitis alérgica, no especificada","PRINCIPAL","NUEVO"],
["V63","@cli_consultas:V63","J20.9","Bronquitis aguda, no especificada","PRINCIPAL","SUBSECUENTE"],
["V64","@cli_consultas:V64","N76.0","Vaginitis aguda","PRINCIPAL","NUEVO"],
["V65","@cli_consultas:V65","Z34.9","Supervisión de embarazo normal","PRINCIPAL","SUBSECUENTE"],
["V66","@cli_consultas:V66","J02.9","Faringitis aguda, no especificada","PRINCIPAL","NUEVO"],
["V67","@cli_consultas:V67","E11.9","Diabetes mellitus tipo 2 sin complicaciones","PRINCIPAL","SUBSECUENTE"],
["V68","@cli_consultas:V68","E11.9","Diabetes mellitus tipo 2 sin complicaciones","PRINCIPAL","SUBSECUENTE"],
["V69","@cli_consultas:V69","S93.4","Esguince y torcedura del tobillo","PRINCIPAL","SUBSECUENTE"],
["V69-2","@cli_consultas:V69","E66.9","Obesidad, no especificada","SECUNDARIO","NUEVO"],
["V70","@cli_consultas:V70","M54.5","Lumbago no especificado","PRINCIPAL","SUBSECUENTE"],
["V71","@cli_consultas:V71","R10.4","Dolor abdominal, otro y el no especificado","PRINCIPAL","NUEVO"],
["V72","@cli_consultas:V72","L02.9","Absceso cutáneo, furúnculo y carbunco","PRINCIPAL","SUBSECUENTE"],
["V73","@cli_consultas:V73","M79.1","Mialgia","PRINCIPAL","NUEVO"],
["V73-2","@cli_consultas:V73","K21.9","Enfermedad por reflujo gastroesofágico","SECUNDARIO","NUEVO"],
["V74","@cli_consultas:V74","M54.5","Lumbago no especificado","PRINCIPAL","SUBSECUENTE"],
["V75","@cli_consultas:V75","H66.9","Otitis media, no especificada","PRINCIPAL","NUEVO"],
["V76","@cli_consultas:V76","J45.9","Asma, no especificada","PRINCIPAL","SUBSECUENTE"],
["V77","@cli_consultas:V77","R05","Tos","PRINCIPAL","NUEVO"],
["V78","@cli_consultas:V78","J20.9","Bronquitis aguda, no especificada","PRINCIPAL","SUBSECUENTE"],
["V79","@cli_consultas:V79","Z01.4","Examen ginecológico (general) (de rutina)","PRINCIPAL","SUBSECUENTE"],
["V80","@cli_consultas:V80","A09","Diarrea y gastroenteritis de presunto origen infeccioso","PRINCIPAL","NUEVO"],
["V81","@cli_consultas:V81","E78.5","Hiperlipidemia, no especificada","PRINCIPAL","NUEVO"],
["V81-2","@cli_consultas:V81","K21.9","Enfermedad por reflujo gastroesofágico","SECUNDARIO","NUEVO"],
["V82","@cli_consultas:V82","M25.5","Dolor en articulación","PRINCIPAL","NUEVO"],
["V83","@cli_consultas:V83","T14.1","Herida de región no especificada del cuerpo","PRINCIPAL","NUEVO"],
["V84","@cli_consultas:V84","G44.2","Cefalea tensional","PRINCIPAL","NUEVO"],
["V85","@cli_consultas:V85","Z00.1","Control de salud de rutina del niño","PRINCIPAL","NUEVO"],
["V86","@cli_consultas:V86","J20.9","Bronquitis aguda, no especificada","PRINCIPAL","NUEVO"],
["V87","@cli_consultas:V87","E03.9","Hipotiroidismo, no especificado","PRINCIPAL","SUBSECUENTE"],
["V88","@cli_consultas:V88","T14.1","Herida de región no especificada del cuerpo","PRINCIPAL","NUEVO"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_recetas', 'consulta_id,medicamento,presentacion,dosis,frecuencia,duracion,via,cantidad,indicaciones', $j$[
["V1-0","@cli_consultas:V1","LOSARTÁN","TABLETA 50 MG","1 TABLETA","CADA 24 HORAS","30 DÍAS","ORAL","30 TABLETAS","Completar el tratamiento"],
["V1-1","@cli_consultas:V1","ATORVASTATINA","TABLETA 20 MG","1 TABLETA","POR LA NOCHE","30 DÍAS","ORAL","30 TABLETAS","Completar el tratamiento"],
["V2-0","@cli_consultas:V2","AMOXICILINA","CÁPSULA 500 MG","1 CÁPSULA","CADA 8 HORAS","7 DÍAS","ORAL","21 CÁPSULAS","Completar el tratamiento"],
["V2-1","@cli_consultas:V2","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V3-0","@cli_consultas:V3","SALBUTAMOL","INHALADOR 100 MCG","SEGÚN PESO","CADA 6 HORAS","7 DÍAS","INHALADA","1 INHALADOR","Completar el tratamiento"],
["V4-0","@cli_consultas:V4","PRENATALES CON HIERRO","TABLETA 60 MG","1 TABLETA","CADA 24 HORAS","30 DÍAS","ORAL","30 TABLETAS","Completar el tratamiento"],
["V5-0","@cli_consultas:V5","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V6-0","@cli_consultas:V6","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V7-0","@cli_consultas:V7","SALBUTAMOL","INHALADOR 100 MCG","2 INHALACIONES","CADA 6 HORAS","7 DÍAS","INHALADA","1 INHALADOR","Completar el tratamiento"],
["V7-1","@cli_consultas:V7","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V8-0","@cli_consultas:V8","AMOXICILINA","CÁPSULA 500 MG","1 CÁPSULA","CADA 8 HORAS","7 DÍAS","ORAL","21 CÁPSULAS","Completar el tratamiento"],
["V8-1","@cli_consultas:V8","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V9-0","@cli_consultas:V9","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V11-0","@cli_consultas:V11","SALBUTAMOL","INHALADOR 100 MCG","2 INHALACIONES","CADA 6 HORAS","7 DÍAS","INHALADA","1 INHALADOR","Completar el tratamiento"],
["V12-0","@cli_consultas:V12","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V12-1","@cli_consultas:V12","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V13-0","@cli_consultas:V13","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V13-1","@cli_consultas:V13","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V16-0","@cli_consultas:V16","OMEPRAZOL","CÁPSULA 20 MG","1 CÁPSULA","EN AYUNAS","14 DÍAS","ORAL","14 CÁPSULAS","Completar el tratamiento"],
["V17-0","@cli_consultas:V17","METFORMINA","TABLETA 850 MG","1 TABLETA","CADA 12 HORAS","30 DÍAS","ORAL","60 TABLETAS","Completar el tratamiento"],
["V18-0","@cli_consultas:V18","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V19-0","@cli_consultas:V19","AMOXICILINA","CÁPSULA 500 MG","1 CÁPSULA","CADA 8 HORAS","7 DÍAS","ORAL","21 CÁPSULAS","Completar el tratamiento"],
["V19-1","@cli_consultas:V19","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V20-0","@cli_consultas:V20","METFORMINA","TABLETA 850 MG","1 TABLETA","CADA 12 HORAS","30 DÍAS","ORAL","60 TABLETAS","Completar el tratamiento"],
["V21-0","@cli_consultas:V21","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V21-1","@cli_consultas:V21","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V22-0","@cli_consultas:V22","OMEPRAZOL","CÁPSULA 20 MG","1 CÁPSULA","EN AYUNAS","14 DÍAS","ORAL","14 CÁPSULAS","Completar el tratamiento"],
["V22-1","@cli_consultas:V22","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V23-0","@cli_consultas:V23","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V24-0","@cli_consultas:V24","SALBUTAMOL","INHALADOR 100 MCG","SEGÚN PESO","CADA 6 HORAS","7 DÍAS","INHALADA","1 INHALADOR","Completar el tratamiento"],
["V25-0","@cli_consultas:V25","LORATADINA","TABLETA 10 MG","1 TABLETA","CADA 24 HORAS","10 DÍAS","ORAL","10 TABLETAS","Completar el tratamiento"],
["V26-0","@cli_consultas:V26","PRENATALES CON HIERRO","TABLETA 60 MG","1 TABLETA","CADA 24 HORAS","30 DÍAS","ORAL","30 TABLETAS","Completar el tratamiento"],
["V27-0","@cli_consultas:V27","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V28-0","@cli_consultas:V28","ATORVASTATINA","TABLETA 20 MG","1 TABLETA","POR LA NOCHE","30 DÍAS","ORAL","30 TABLETAS","Completar el tratamiento"],
["V29-0","@cli_consultas:V29","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V30-0","@cli_consultas:V30","AMOXICILINA","CÁPSULA 500 MG","1 CÁPSULA","CADA 8 HORAS","7 DÍAS","ORAL","21 CÁPSULAS","Completar el tratamiento"],
["V30-1","@cli_consultas:V30","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V31-0","@cli_consultas:V31","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V33-0","@cli_consultas:V33","SALBUTAMOL","INHALADOR 100 MCG","2 INHALACIONES","CADA 6 HORAS","7 DÍAS","INHALADA","1 INHALADOR","Completar el tratamiento"],
["V33-1","@cli_consultas:V33","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V34-0","@cli_consultas:V34","PRENATALES CON HIERRO","TABLETA 60 MG","1 TABLETA","CADA 24 HORAS","30 DÍAS","ORAL","30 TABLETAS","Completar el tratamiento"],
["V36-0","@cli_consultas:V36","AMOXICILINA","CÁPSULA 500 MG","1 CÁPSULA","CADA 8 HORAS","7 DÍAS","ORAL","21 CÁPSULAS","Completar el tratamiento"],
["V37-0","@cli_consultas:V37","OMEPRAZOL","CÁPSULA 20 MG","1 CÁPSULA","EN AYUNAS","14 DÍAS","ORAL","14 CÁPSULAS","Completar el tratamiento"],
["V39-0","@cli_consultas:V39","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V39-1","@cli_consultas:V39","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V41-0","@cli_consultas:V41","AMOXICILINA","CÁPSULA 500 MG","1 CÁPSULA","CADA 8 HORAS","7 DÍAS","ORAL","21 CÁPSULAS","Completar el tratamiento"],
["V41-1","@cli_consultas:V41","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V43-0","@cli_consultas:V43","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V47-0","@cli_consultas:V47","SALBUTAMOL","INHALADOR 100 MCG","2 INHALACIONES","CADA 6 HORAS","7 DÍAS","INHALADA","1 INHALADOR","Completar el tratamiento"],
["V49-0","@cli_consultas:V49","PRENATALES CON HIERRO","TABLETA 60 MG","1 TABLETA","CADA 24 HORAS","30 DÍAS","ORAL","30 TABLETAS","Completar el tratamiento"],
["V51-0","@cli_consultas:V51","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V51-1","@cli_consultas:V51","LORATADINA","TABLETA 10 MG","1 TABLETA","CADA 24 HORAS","10 DÍAS","ORAL","10 TABLETAS","Completar el tratamiento"],
["V52-0","@cli_consultas:V52","LOSARTÁN","TABLETA 50 MG","1 TABLETA","CADA 24 HORAS","30 DÍAS","ORAL","30 TABLETAS","Completar el tratamiento"],
["V52-1","@cli_consultas:V52","ATORVASTATINA","TABLETA 20 MG","1 TABLETA","POR LA NOCHE","30 DÍAS","ORAL","30 TABLETAS","Completar el tratamiento"],
["V54-0","@cli_consultas:V54","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V56-0","@cli_consultas:V56","OMEPRAZOL","CÁPSULA 20 MG","1 CÁPSULA","EN AYUNAS","14 DÍAS","ORAL","14 CÁPSULAS","Completar el tratamiento"],
["V58-0","@cli_consultas:V58","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V58-1","@cli_consultas:V58","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V62-0","@cli_consultas:V62","LORATADINA","TABLETA 10 MG","1 TABLETA","CADA 24 HORAS","10 DÍAS","ORAL","10 TABLETAS","Completar el tratamiento"],
["V64-0","@cli_consultas:V64","AMOXICILINA","CÁPSULA 500 MG","1 CÁPSULA","CADA 8 HORAS","7 DÍAS","ORAL","21 CÁPSULAS","Completar el tratamiento"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_recetas', 'consulta_id,medicamento,presentacion,dosis,frecuencia,duracion,via,cantidad,indicaciones', $j$[
["V66-0","@cli_consultas:V66","AMOXICILINA","CÁPSULA 500 MG","1 CÁPSULA","CADA 8 HORAS","7 DÍAS","ORAL","21 CÁPSULAS","Completar el tratamiento"],
["V66-1","@cli_consultas:V66","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V67-0","@cli_consultas:V67","METFORMINA","TABLETA 850 MG","1 TABLETA","CADA 12 HORAS","30 DÍAS","ORAL","60 TABLETAS","Completar el tratamiento"],
["V69-0","@cli_consultas:V69","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V69-1","@cli_consultas:V69","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V71-0","@cli_consultas:V71","OMEPRAZOL","CÁPSULA 20 MG","1 CÁPSULA","EN AYUNAS","14 DÍAS","ORAL","14 CÁPSULAS","Completar el tratamiento"],
["V71-1","@cli_consultas:V71","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V73-0","@cli_consultas:V73","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V75-0","@cli_consultas:V75","AMOXICILINA","CÁPSULA 500 MG","SEGÚN PESO","CADA 8 HORAS","7 DÍAS","ORAL","21 CÁPSULAS","Completar el tratamiento"],
["V75-1","@cli_consultas:V75","ACETAMINOFÉN","TABLETA 500 MG","SEGÚN PESO","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V77-0","@cli_consultas:V77","LORATADINA","TABLETA 10 MG","SEGÚN PESO","CADA 24 HORAS","10 DÍAS","ORAL","10 TABLETAS","Completar el tratamiento"],
["V80-0","@cli_consultas:V80","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V81-0","@cli_consultas:V81","ATORVASTATINA","TABLETA 20 MG","1 TABLETA","POR LA NOCHE","30 DÍAS","ORAL","30 TABLETAS","Completar el tratamiento"],
["V82-0","@cli_consultas:V82","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V83-0","@cli_consultas:V83","AMOXICILINA","CÁPSULA 500 MG","1 CÁPSULA","CADA 8 HORAS","7 DÍAS","ORAL","21 CÁPSULAS","Completar el tratamiento"],
["V83-1","@cli_consultas:V83","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V84-0","@cli_consultas:V84","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V86-0","@cli_consultas:V86","SALBUTAMOL","INHALADOR 100 MCG","2 INHALACIONES","CADA 6 HORAS","7 DÍAS","INHALADA","1 INHALADOR","Completar el tratamiento"],
["V86-1","@cli_consultas:V86","ACETAMINOFÉN","TABLETA 500 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"],
["V87-0","@cli_consultas:V87","OMEPRAZOL","CÁPSULA 20 MG","1 CÁPSULA","EN AYUNAS","14 DÍAS","ORAL","14 CÁPSULAS","Completar el tratamiento"],
["V88-0","@cli_consultas:V88","AMOXICILINA","CÁPSULA 500 MG","1 CÁPSULA","CADA 8 HORAS","7 DÍAS","ORAL","21 CÁPSULAS","Completar el tratamiento"],
["V88-1","@cli_consultas:V88","IBUPROFENO","TABLETA 400 MG","1 TABLETA","CADA 8 HORAS","5 DÍAS","ORAL","15 TABLETAS","Completar el tratamiento"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_ordenes', 'consulta_id,servicio_id,tipo,descripcion,indicaciones,estado,resultado,fecha_resultado,usuario', $j$[
["V1","@cli_consultas:V1","@@cli_servicios:PRO-05","PROCEDIMIENTO","ELECTROCARDIOGRAMA",null,"REALIZADA",null,null,"SISTEMA"],
["V2","@cli_consultas:V2","@@cli_servicios:PRO-01","PROCEDIMIENTO","CURACIÓN",null,"REALIZADA",null,null,"SISTEMA"],
["V3","@cli_consultas:V3","@@cli_servicios:PRO-03","PROCEDIMIENTO","NEBULIZACIÓN",null,"REALIZADA",null,null,"SISTEMA"],
["V4","@cli_consultas:V4","@cli_servicios:4","IMAGEN","ULTRASONIDO OBSTÉTRICO",null,"CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-163","SISTEMA"],
["V5","@cli_consultas:V5","@@cli_servicios:IMG-01","IMAGEN","RAYOS X",null,"CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-149","SISTEMA"],
["V6","@cli_consultas:V6","@cli_servicios:2","PROCEDIMIENTO","INFILTRACIÓN PARA EL DOLOR",null,"REALIZADA",null,null,"SISTEMA"],
["V7","@cli_consultas:V7","@cli_servicios:3","PROCEDIMIENTO","ESPIROMETRÍA",null,"REALIZADA",null,null,"SISTEMA"],
["V11","@cli_consultas:V11","@cli_servicios:3","PROCEDIMIENTO","ESPIROMETRÍA",null,"REALIZADA",null,null,"SISTEMA"],
["V13","@cli_consultas:V13","@cli_servicios:6","PROCEDIMIENTO","COLOCACIÓN DE YESO",null,"REALIZADA",null,null,"SISTEMA"],
["V14","@cli_consultas:V14","@cli_servicios:5","LABORATORIO","PAPANICOLAOU","En ayunas","CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-63","SISTEMA"],
["V17","@cli_consultas:V17","@@cli_servicios:LAB-02","LABORATORIO","GLUCOSA EN AYUNAS","En ayunas","CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-45","SISTEMA"],
["V20","@cli_consultas:V20","@@cli_servicios:LAB-02","LABORATORIO","GLUCOSA EN AYUNAS","En ayunas","CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-23","SISTEMA"],
["V21","@cli_consultas:V21","@cli_servicios:6","PROCEDIMIENTO","COLOCACIÓN DE YESO",null,"REALIZADA",null,null,"SISTEMA"],
["V22","@cli_consultas:V22","@@cli_servicios:IMG-02","IMAGEN","ULTRASONIDO",null,"CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-22","SISTEMA"],
["V24","@cli_consultas:V24","@@cli_servicios:PRO-03","PROCEDIMIENTO","NEBULIZACIÓN",null,"REALIZADA",null,null,"SISTEMA"],
["V25","@cli_consultas:V25","@@cli_servicios:IMG-01","IMAGEN","RAYOS X",null,"CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-21","SISTEMA"],
["V26","@cli_consultas:V26","@cli_servicios:4","IMAGEN","ULTRASONIDO OBSTÉTRICO",null,"CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-20","SISTEMA"],
["V28","@cli_consultas:V28","@@cli_servicios:LAB-03","LABORATORIO","PERFIL DE LÍPIDOS","En ayunas","CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-19","SISTEMA"],
["V29","@cli_consultas:V29","@@cli_servicios:IMG-01","IMAGEN","RAYOS X",null,"CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-19","SISTEMA"],
["V30","@cli_consultas:V30","@@cli_servicios:PRO-02","PROCEDIMIENTO","SUTURA MENOR",null,"REALIZADA",null,null,"SISTEMA"],
["V33","@cli_consultas:V33","@cli_servicios:3","PROCEDIMIENTO","ESPIROMETRÍA",null,"REALIZADA",null,null,"SISTEMA"],
["V34","@cli_consultas:V34","@cli_servicios:4","IMAGEN","ULTRASONIDO OBSTÉTRICO",null,"CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-16","SISTEMA"],
["V36","@cli_consultas:V36","@@cli_servicios:LAB-04","LABORATORIO","ORINA COMPLETA","En ayunas","CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-16","SISTEMA"],
["V37","@cli_consultas:V37","@@cli_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA","En ayunas","CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-15","SISTEMA"],
["V39","@cli_consultas:V39","@cli_servicios:1","PROCEDIMIENTO","SESIÓN DE FISIOTERAPIA",null,"REALIZADA",null,null,"SISTEMA"],
["V41","@cli_consultas:V41","@@cli_servicios:PRO-01","PROCEDIMIENTO","CURACIÓN",null,"REALIZADA",null,null,"SISTEMA"],
["V43","@cli_consultas:V43","@cli_servicios:2","PROCEDIMIENTO","INFILTRACIÓN PARA EL DOLOR",null,"REALIZADA",null,null,"SISTEMA"],
["V47","@cli_consultas:V47","@cli_servicios:3","PROCEDIMIENTO","ESPIROMETRÍA",null,"REALIZADA",null,null,"SISTEMA"],
["V49","@cli_consultas:V49","@cli_servicios:4","IMAGEN","ULTRASONIDO OBSTÉTRICO",null,"CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-12","SISTEMA"],
["V52","@cli_consultas:V52","@@cli_servicios:PRO-05","PROCEDIMIENTO","ELECTROCARDIOGRAMA",null,"REALIZADA",null,null,"SISTEMA"],
["V54","@cli_consultas:V54","@@cli_servicios:IMG-01","IMAGEN","RAYOS X",null,"CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-11","SISTEMA"],
["V64","@cli_consultas:V64","@@cli_servicios:LAB-04","LABORATORIO","ORINA COMPLETA","En ayunas","CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-8","SISTEMA"],
["V67","@cli_consultas:V67","@@cli_servicios:LAB-02","LABORATORIO","GLUCOSA EN AYUNAS","En ayunas","CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-7","SISTEMA"],
["V69","@cli_consultas:V69","@cli_servicios:6","PROCEDIMIENTO","COLOCACIÓN DE YESO",null,"REALIZADA",null,null,"SISTEMA"],
["V71","@cli_consultas:V71","@@cli_servicios:IMG-02","IMAGEN","ULTRASONIDO",null,"CON RESULTADO","Sin alteraciones que requieran cambio de tratamiento.","hoy-6","SISTEMA"],
["V77","@cli_consultas:V77","@@cli_servicios:IMG-01","IMAGEN","RAYOS X",null,"PENDIENTE",null,null,"SISTEMA"],
["V79","@cli_consultas:V79","@cli_servicios:5","LABORATORIO","PAPANICOLAOU","En ayunas","PENDIENTE",null,null,"SISTEMA"],
["V81","@cli_consultas:V81","@@cli_servicios:LAB-03","LABORATORIO","PERFIL DE LÍPIDOS","En ayunas","PENDIENTE",null,null,"SISTEMA"],
["V82","@cli_consultas:V82","@@cli_servicios:IMG-01","IMAGEN","RAYOS X",null,"PENDIENTE",null,null,"SISTEMA"],
["V83","@cli_consultas:V83","@@cli_servicios:PRO-02","PROCEDIMIENTO","SUTURA MENOR",null,"REALIZADA",null,null,"SISTEMA"],
["V86","@cli_consultas:V86","@cli_servicios:3","PROCEDIMIENTO","ESPIROMETRÍA",null,"REALIZADA",null,null,"SISTEMA"],
["V87","@cli_consultas:V87","@@cli_servicios:LAB-01","LABORATORIO","HEMATOLOGÍA COMPLETA","En ayunas","PENDIENTE",null,null,"SISTEMA"],
["V88","@cli_consultas:V88","@@cli_servicios:PRO-02","PROCEDIMIENTO","SUTURA MENOR",null,"REALIZADA",null,null,"SISTEMA"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_ordenes', 'consulta_id,tipo,descripcion,indicaciones,estado,usuario', $j$[
["V8","@cli_consultas:V8","INTERCONSULTA","EVALUACIÓN POR CARDIOLOGÍA","Llevar electrocardiograma reciente","PENDIENTE","SISTEMA"],
["V32","@cli_consultas:V32","INTERCONSULTA","EVALUACIÓN POR CARDIOLOGÍA","Llevar electrocardiograma reciente","PENDIENTE","SISTEMA"],
["V56","@cli_consultas:V56","INTERCONSULTA","EVALUACIÓN POR CARDIOLOGÍA","Llevar electrocardiograma reciente","PENDIENTE","SISTEMA"],
["V62","@cli_consultas:V62","INTERCONSULTA","EVALUACIÓN POR CARDIOLOGÍA","Llevar electrocardiograma reciente","PENDIENTE","SISTEMA"],
["V80","@cli_consultas:V80","INTERCONSULTA","EVALUACIÓN POR CARDIOLOGÍA","Llevar electrocardiograma reciente","PENDIENTE","SISTEMA"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_citas', 'primera_vez', $j$[
["V11",false],
["V13",false],
["V16",false],
["V17",false],
["V19",false],
["V20",false],
["V21",false],
["V22",false],
["V23",false],
["V24",false],
["V25",false],
["V26",false],
["V27",false],
["V29",false],
["V30",false],
["V31",false],
["V32",false],
["V33",false],
["V35",false],
["V36",false],
["V37",false],
["V38",false],
["V39",false],
["V40",false],
["V41",false],
["V42",false],
["V43",false],
["V44",false],
["V46",false],
["V47",false],
["V48",false],
["V50",false],
["V51",false],
["V52",false],
["V53",false],
["V54",false],
["V55",false],
["V56",false],
["V57",false],
["V58",false],
["V59",false],
["V61",false],
["V62",false],
["V63",false],
["V64",false],
["V65",false],
["V66",false],
["V67",false],
["V68",false],
["V69",false],
["V70",false],
["V71",false],
["V72",false],
["V73",false],
["V74",false],
["V75",false],
["V76",false],
["V77",false],
["V78",false],
["V79",false]
]$j$, true);
select pg_temp.sd_cargar('CLINICA', 'cli_citas', 'primera_vez', $j$[
["V80",false],
["V81",false],
["V82",false],
["V83",false],
["V84",false],
["V86",false],
["V87",false],
["V88",false]
]$j$, true);
select pg_temp.sd_cargar('CLINICA', 'cli_lista_espera', 'paciente_id,especialidad_id,medico_id,preferencia,prioridad,estado,cita_id,usuario', $j$[
["1","@hos_pacientes:1","@@hos_especialidades:2","@hos_medicos:1","POR LA MAÑANA","NORMAL","EN ESPERA",null,"SISTEMA"],
["2","@hos_pacientes:2","@@hos_especialidades:3","@hos_medicos:2","CUALQUIER HORARIO","PREFERENTE","EN ESPERA",null,"SISTEMA"],
["3","@hos_pacientes:3","@@hos_especialidades:6","@hos_medicos:5","DESPUÉS DE LAS 14:00","NORMAL","EN ESPERA",null,"SISTEMA"],
["4","@hos_pacientes:7","@@hos_especialidades:5","@hos_medicos:4","LUNES O MIÉRCOLES","NORMAL","EN ESPERA",null,"SISTEMA"],
["5","@hos_pacientes:6","@@hos_especialidades:6","@hos_medicos:5","LO ANTES POSIBLE","URGENTE","EN ESPERA",null,"SISTEMA"],
["6","@hos_pacientes:8","@@hos_especialidades:9","@hos_medicos:7","POR LA TARDE","NORMAL","EN ESPERA",null,"SISTEMA"],
["7","@hos_pacientes:13","@@hos_especialidades:5","@hos_medicos:4","CUALQUIER HORARIO","PREFERENTE","AGENDADO","@cli_citas:F4-0","SISTEMA"],
["8","@hos_pacientes:5","@@hos_especialidades:8","@hos_medicos:6","VIERNES","NORMAL","DESCARTADO",null,"SISTEMA"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_reclamos', 'aseguradora_id,desde,hasta,fecha,cobros,monto,monto_aprobado,glosa,monto_pagado,fecha_pago,estado,observaciones,usuario', $j$[
["A1","@hos_aseguradoras:1","hoy-240","hoy-100","hoy-99",1,485,426.8,58.2,192.06,"hoy-69","PARCIAL","Reclamo de consultas externas","SISTEMA"],
["A2","@hos_aseguradoras:2","hoy-240","hoy-100","hoy-100",1,385,null,0,0,null,"EN REVISIÓN","Reclamo de consultas externas","SISTEMA"],
["A3","@hos_aseguradoras:3","hoy-240","hoy-100","hoy-101",1,643,565.84,77.16,254.63,"hoy-71","PARCIAL","Reclamo de consultas externas","SISTEMA"],
["A4","@hos_aseguradoras:4","hoy-240","hoy-100","hoy-102",1,390,366.6,23.4,0,null,"APROBADO","Reclamo de consultas externas","SISTEMA"],
["A5","@hos_aseguradoras:5","hoy-240","hoy-100","hoy-103",1,520,457.6,62.4,205.92,"hoy-73","PARCIAL","Reclamo de consultas externas","SISTEMA"],
["A6","@hos_aseguradoras:6","hoy-240","hoy-100","hoy-104",1,165,155.1,9.9,0,null,"APROBADO","Reclamo de consultas externas","SISTEMA"],
["A7","@hos_aseguradoras:7","hoy-240","hoy-100","hoy-105",1,910,null,0,0,null,"PRESENTADO","Reclamo de consultas externas","SISTEMA"],
["A8","@hos_aseguradoras:8","hoy-240","hoy-100","hoy-106",1,695,null,0,0,null,"EN REVISIÓN","Reclamo de consultas externas","SISTEMA"],
["R1","@hos_aseguradoras:1","hoy-99","hoy-8","hoy-6",8,2373,2278.08,94.92,2278.08,"hoy-1","PAGADO","Reclamo de consultas externas","SISTEMA"],
["R2","@hos_aseguradoras:2","hoy-99","hoy-8","hoy-5",3,1315,null,0,0,null,"PRESENTADO","Reclamo de consultas externas","SISTEMA"],
["R3","@hos_aseguradoras:3","hoy-99","hoy-8","hoy-4",6,2946.5,2769.71,176.79,0,null,"APROBADO","Reclamo de consultas externas","SISTEMA"],
["R4","@hos_aseguradoras:4","hoy-99","hoy-8","hoy-7",2,1140,1094.4,45.6,1094.4,"hoy-1","PAGADO","Reclamo de consultas externas","SISTEMA"],
["R5","@hos_aseguradoras:5","hoy-99","hoy-8","hoy-6",3,1834,null,0,0,null,"EN REVISIÓN","Reclamo de consultas externas","SISTEMA"],
["R6","@hos_aseguradoras:6","hoy-99","hoy-8","hoy-5",3,1472.5,1295.8,176.7,583.11,"hoy-1","PARCIAL","Reclamo de consultas externas","SISTEMA"],
["R7","@hos_aseguradoras:7","hoy-99","hoy-8","hoy-4",3,922.5,null,0,0,null,"PRESENTADO","Reclamo de consultas externas","SISTEMA"],
["R8","@hos_aseguradoras:8","hoy-99","hoy-8","hoy-7",3,1309,0,1309,0,null,"RECHAZADO","Reclamo de consultas externas","SISTEMA"]
]$j$);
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
commit;
select orden, resultado, detalle from (
  select 1 as orden, 'Clínicas médicas: parte 2 de 3' as resultado, case when count(*) = 0 then 'Sin problemas' else count(*) || ' filas no entraron: copia esta tabla y envíala' end as detalle from public.salud_demo_avisos where script = '638 parte 2'
  union all (select 2, 'PROBLEMA · ' || tabla || ' ' || clave, detalle from public.salud_demo_avisos where script = '638 parte 2' order by id limit 40)
  union all (select 3, tabla, count(*) || ' registros' from public.salud_demo where tabla <> 'parte' group by tabla)) x order by orden, resultado;
