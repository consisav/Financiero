-- 637 · Hospital: datos de EJEMPLO para la empresa 1-01 (organización 1, localidad 1). PARTE 1 DE 5.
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

-- Quita los movimientos de ejemplo de una parte (HOSPITAL, CLINICA o TODO) y lo que dependa de ellos; los catálogos solo con TODO.
create or replace function pg_temp.sd_limpiar(p_parte text) returns void language plpgsql as $f$
declare
  c_orden constant text[] := array['lab_resultado_lineas', 'lab_resultados', 'img_informes', 'hos_kardex', 'hos_notas', 'hos_ordenes', 'far_devoluciones', 'hos_epicrisis', 'hos_triaje', 'hos_partos', 'hos_defunciones', 'hos_cirugias', 'hos_quirofanos',
    'med_consentimientos', 'med_glosas', 'med_incobrables', 'med_garantias', 'med_cotizaciones', 'hos_reclamos', 'hos_pagos', 'hos_cargos', 'hos_honorarios', 'hos_cierres_caja', 'hos_citas', 'cli_vacunacion', 'cli_controles', 'cli_documentos', 'cli_ordenes',
    'cli_recetas', 'cli_consulta_diagnosticos', 'cli_cobro_lineas', 'cli_cobros', 'cli_reclamos', 'cli_cierres_caja', 'cli_honorarios', 'cli_lista_espera', 'cli_consultas', 'cli_citas', 'cli_paquetes_vendidos', 'ceye_ciclo_items', 'ceye_ciclos', 'med_mantenimientos',
    'hos_admisiones', 'cli_expedientes', 'hos_pacientes'];
  c_catalogos constant text[] := array['cli_horarios', 'cli_tarifas', 'hos_tarifas', 'med_kit_items', 'med_kits', 'hos_paquetes_qx', 'med_planes', 'med_convenios', 'med_referentes', 'far_formulario', 'hos_personal', 'ceye_paquetes', 'hos_salas', 'lab_perfil_pruebas', 'lab_pruebas',
    'img_estudios', 'cli_vacunas', 'cli_paquetes', 'cli_plantillas', 'cli_medicamentos', 'cli_servicios', 'cli_consultorios', 'med_procedimientos', 'hos_dietas', 'hos_camas', 'hos_areas', 'hos_servicios', 'hos_aseguradoras', 'hos_medicos', 'hos_especialidades'];
  c_sueltos constant text[] := array['honorario_liq_id', 'reclamo_id', 'cierre_id'];
  t text; r record; v_n bigint; v_mas bigint; v_mov bigint[]; v_fac bigint[]; v_ban bigint[]; v_par bigint[]; v_ids bigint[];
begin
  create temp table if not exists sd_borrar (tabla text, id bigint, primary key (tabla, id));
  truncate sd_borrar;
  insert into sd_borrar select tabla, registro_id from public.salud_demo where tabla = any (c_orden) and (p_parte = 'TODO' and parte not in ('REAL', 'PROPIO') or parte = p_parte) and (p_parte = 'TODO' or tabla <> 'hos_pacientes');
  if p_parte = 'TODO' then
    foreach t in array array['hos_honorarios', 'cli_honorarios', 'hos_reclamos', 'cli_reclamos', 'med_glosas', 'med_garantias', 'med_cotizaciones'] loop
      execute format('insert into sd_borrar select %L, x.id from public.%I x join public.salud_demo d on d.registro_id = x.%I and d.tabla = %L and d.parte <> ''PROPIO'' on conflict do nothing', t, t,
        case when t like '%honorarios' then 'medico_id' else 'aseguradora_id' end, case when t like '%honorarios' then 'hos_medicos' else 'hos_aseguradoras' end);
    end loop;
  end if;
  -- Todo lo que depende de lo anterior (también lo que se haya agregado después a un paciente o cuenta de ejemplo).
  loop
    v_mas := 0;
    for r in select ch.relname as hija, pa.relname as madre, a.attname as columna from pg_constraint c join pg_class ch on ch.oid = c.conrelid join pg_class pa on pa.oid = c.confrelid join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
             where c.contype = 'f' and c.connamespace = 'public'::regnamespace and ch.relname = any (c_orden) and pa.relname = any (c_orden) and not a.attname = any (c_sueltos) loop
      execute format('insert into sd_borrar select %L, h.id from public.%I h join sd_borrar b on b.tabla = %L and b.id = h.%I on conflict do nothing', r.hija, r.hija, r.madre, r.columna);
      get diagnostics v_n = row_count; v_mas := v_mas + v_n;
    end loop;
    exit when v_mas = 0;
  end loop;
  insert into sd_borrar select 'med_incobrables', i.id from public.med_incobrables i join sd_borrar b on b.id = i.referencia_id and b.tabla = case i.origen when 'CUENTA HOSPITALARIA' then 'hos_admisiones' when 'RECLAMO HOSPITAL' then 'hos_reclamos' when 'RECLAMO CLÍNICA' then 'cli_reclamos' else 'cli_cobros' end on conflict do nothing;
  insert into sd_borrar select 'med_glosas', g.id from public.med_glosas g join sd_borrar b on b.id = g.reclamo_id and b.tabla = case g.origen when 'HOSPITAL' then 'hos_reclamos' else 'cli_reclamos' end on conflict do nothing;
  -- Lo financiero ligado: kárdex, facturas, depósitos y partidas.
  select array_agg(distinct m) into v_mov from (select c.movimiento_id m from public.hos_cargos c join sd_borrar b on b.tabla = 'hos_cargos' and b.id = c.id union select l.movimiento_id from public.cli_cobro_lineas l join sd_borrar b on b.tabla = 'cli_cobro_lineas' and b.id = l.id
    union select d.movimiento_id from public.far_devoluciones d join sd_borrar b on b.tabla = 'far_devoluciones' and b.id = d.id union select registro_id from public.salud_demo where tabla = 'inventario_movimientos' and (parte = p_parte or p_parte = 'TODO')
    union select i.id from public.inventario_movimientos i join public.salud_demo d on d.tabla = 'productos' and d.registro_id = i.producto_id and d.parte <> 'PROPIO' where p_parte = 'TODO') x where m is not null;
  select array_agg(distinct f) into v_fac from (select a.factura_paciente_id f from public.hos_admisiones a join sd_borrar b on b.tabla = 'hos_admisiones' and b.id = a.id union select a.factura_aseguradora_id from public.hos_admisiones a join sd_borrar b on b.tabla = 'hos_admisiones' and b.id = a.id
    union select c.factura_id from public.cli_cobros c join sd_borrar b on b.tabla = 'cli_cobros' and b.id = c.id) x where f is not null;
  select array_agg(distinct m) into v_ban from (select c.movimiento_id m from public.hos_cierres_caja c join sd_borrar b on b.tabla = 'hos_cierres_caja' and b.id = c.id union select c.movimiento_id from public.cli_cierres_caja c join sd_borrar b on b.tabla = 'cli_cierres_caja' and b.id = c.id) x where m is not null;
  select array_agg(registro_id) into v_par from public.salud_demo where tabla = 'partidas' and (p_parte = 'TODO' or clave like left(p_parte, 1) || '%');
  -- Soltar enlaces y borrar en orden.
  perform set_config('fin.hospital', 'si', true); perform set_config('fin.clinica', 'si', true);
  update public.hos_cargos c set movimiento_id = null, honorario_liq_id = null from sd_borrar b where b.tabla = 'hos_cargos' and b.id = c.id and (c.movimiento_id is not null or c.honorario_liq_id is not null);
  perform set_config('fin.hospital', 'si', true);
  update public.hos_cargos c set honorario_liq_id = null from sd_borrar b where b.tabla = 'hos_honorarios' and b.id = c.honorario_liq_id;
  update public.cli_cobro_lineas l set honorario_liq_id = null from sd_borrar b where b.tabla = 'cli_honorarios' and b.id = l.honorario_liq_id;
  update public.cli_cobros c set reclamo_id = null from sd_borrar b where b.tabla = 'cli_reclamos' and b.id = c.reclamo_id;
  update public.cli_cobros c set cierre_id = null from sd_borrar b where b.tabla = 'cli_cierres_caja' and b.id = c.cierre_id;
  update public.hos_camas k set estado = 'DISPONIBLE' from public.hos_admisiones a join sd_borrar b on b.tabla = 'hos_admisiones' and b.id = a.id where k.id = a.cama_id and a.estado = 'ABIERTA' and k.estado = 'OCUPADA';
  foreach t in array c_orden loop
    perform set_config('fin.hospital', 'si', true); perform set_config('fin.clinica', 'si', true);
    -- La protección de consultas impide borrarlas: se suspende solo para quitar las de ejemplo y se restablece enseguida (misma transacción).
    if t = 'cli_consultas' and exists (select 1 from sd_borrar where tabla = t) then alter table public.cli_consultas disable trigger cli_consultas_proteger; end if;
    execute format('delete from public.%I x using sd_borrar b where b.tabla = %L and b.id = x.id', t, t);
    if t = 'cli_consultas' and exists (select 1 from sd_borrar where tabla = t) then alter table public.cli_consultas enable trigger cli_consultas_proteger; end if;
  end loop;
  perform set_config('fin.migracion', 'si', true);
  delete from public.inventario_movimientos where id = any (v_mov);
  perform set_config('fin.migracion', '', true);
  delete from public.facturas_venta where id = any (v_fac);
  delete from public.movimientos_bancarios where id = any (v_ban);
  delete from public.partidas where id = any (v_par);
  delete from public.salud_demo where parte = 'PROPIO' and tabla = any (c_orden);
  delete from public.salud_demo d using sd_borrar b where b.tabla = d.tabla and b.id = d.registro_id;
  delete from public.salud_demo where (tabla = 'inventario_movimientos' and registro_id = any (v_mov)) or (tabla = 'facturas_venta' and registro_id = any (v_fac)) or (tabla = 'movimientos_bancarios' and registro_id = any (v_ban)) or (tabla = 'partidas' and registro_id = any (v_par)) or (tabla = 'cierre_real' and p_parte in ('TODO', 'HOSPITAL'));
  if p_parte = 'TODO' then
    foreach t in array c_catalogos || array['productos', 'bodegas', 'cuentas_bancarias', 'bancos'] loop
      select array_agg(registro_id) into v_ids from public.salud_demo where tabla = t and parte <> 'PROPIO';
      begin
        if t in ('hos_medicos', 'cli_consultorios') then delete from public.cli_horarios where case when t = 'hos_medicos' then medico_id else consultorio_id end = any (v_ids); end if;
        execute format('delete from public.%I where id = any ($1)', t) using v_ids;
      exception when foreign_key_violation then
        raise exception 'No se retiró nada: hay registros propios que usan datos de ejemplo de «%». Cámbialos o anúlalos y ejecuta de nuevo. Detalle: %', t, sqlerrm;
      end;
    end loop;
    delete from public.salud_demo;
  end if;
  perform set_config('fin.hospital', '', true); perform set_config('fin.clinica', '', true);
end; $f$;

select pg_temp.sd_parte('637', 1, 5);
select pg_temp.sd_base('hos_asegurar_catalogos');
select pg_temp.sd_base('med_asegurar_catalogos');
select pg_temp.sd_base('ceye_asegurar');
select pg_temp.sd_limpiar('HOSPITAL');
select pg_temp.sd_cargar('CATALOGO', 'hos_medicos', 'codigo,nombre,colegiado,especialidad_id,nit,telefono,correo,tipo,pct_hospital,retencion_isr_pct,activo', $j$[
["1","+","DRA. ELENA MORALES PAZ","DEMO-11","@@hos_especialidades:2","900001-1","5555-0111","medico1@ejemplo.test","STAFF",20,5,true],
["2","+","DR. RICARDO FUENTES SOLÍS","DEMO-12","@@hos_especialidades:3","900002-2","5555-0112","medico2@ejemplo.test","EXTERNO",15,5,true],
["3","+","DRA. LUCÍA HERRERA CIFUENTES","DEMO-13","@@hos_especialidades:4","900003-3","5555-0113","medico3@ejemplo.test","STAFF",20,5,true],
["4","+","DRA. PATRICIA ALDANA RÍOS","DEMO-14","@@hos_especialidades:5","900004-4","5555-0114","medico4@ejemplo.test","EXTERNO",15,5,true],
["5","+","DR. ANDRÉS BARRIOS LEAL","DEMO-15","@@hos_especialidades:6","900005-5","5555-0115","medico5@ejemplo.test","STAFF",15,7,true],
["6","+","DR. HÉCTOR SANDOVAL PRADO","DEMO-16","@@hos_especialidades:8","900006-6","5555-0116","medico6@ejemplo.test","EXTERNO",10,5,true],
["7","+","DRA. MÓNICA ESTRADA VELA","DEMO-17","@@hos_especialidades:9","900007-7","5555-0117","medico7@ejemplo.test","STAFF",20,5,true],
["8","+","DR. JULIO CÁRCAMO REYES","DEMO-18","@@hos_especialidades:10","900008-8","5555-0118","medico8@ejemplo.test","RESIDENTE",25,5,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'hos_aseguradoras', 'codigo,nombre,nit,telefono,contacto,correo,dias_credito,deducible,coaseguro_pct,activo', $j$[
["1","+","SEGUROS LA CEIBA","800001-1","5555-0211","CLAUDIA REYES","reclamos1@ejemplo.test",30,500,20,true],
["2","+","ASEGURADORA LOS CEREZOS","800002-2","5555-0212","JORGE SALGUERO","reclamos2@ejemplo.test",45,1000,20,true],
["3","+","SEGUROS MONTE VERDE","800003-3","5555-0213","ANA LUCÍA PRADO","reclamos3@ejemplo.test",30,750,15,true],
["4","+","VIDA Y SALUD DEL ISTMO","800004-4","5555-0214","MARIO ENRÍQUEZ","reclamos4@ejemplo.test",30,500,10,true],
["5","+","SEGUROS ALTIPLANO","800005-5","5555-0215","SOFÍA BARRERA","reclamos5@ejemplo.test",60,1500,20,true],
["6","+","PROTECCIÓN MÉDICA DEL SUR","800006-6","5555-0216","PEDRO LARIOS","reclamos6@ejemplo.test",30,1000,25,true],
["7","+","SEGUROS LAGO AZUL","800007-7","5555-0217","IRENE MACAL","reclamos7@ejemplo.test",45,500,15,true],
["8","+","COBERTURA FAMILIAR DEL VALLE","800008-8","5555-0218","LUIS OVALLE","reclamos8@ejemplo.test",30,750,20,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'med_planes', 'aseguradora_id,nombre,deducible,coaseguro_pct,tope_anual,copago_consulta,requiere_preautorizacion,activo', $j$[
["1","@hos_aseguradoras:1","PLAN ESENCIAL",500,20,150000,75,true,true],
["2","@hos_aseguradoras:2","PLAN EJECUTIVO",1000,20,200000,100,true,true],
["3","@hos_aseguradoras:3","PLAN FAMILIAR",750,15,250000,125,true,true],
["4","@hos_aseguradoras:4","PLAN ORO",500,10,300000,50,false,true],
["5","@hos_aseguradoras:5","PLAN EMPRESARIAL",1500,20,350000,75,true,true],
["6","@hos_aseguradoras:6","PLAN BÁSICO",1000,25,400000,100,true,true],
["7","@hos_aseguradoras:7","PLAN PLATINO",500,15,450000,125,true,true],
["8","@hos_aseguradoras:8","PLAN COLECTIVO",750,20,500000,50,false,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'med_convenios', 'empresa,contacto,descuento_pct,dias_credito,nit,telefono,vigente_hasta,activo', $j$[
["1","INDUSTRIAS EL ROBLEDAL, S.A.","RECURSOS HUMANOS",10,30,"700001-1","5555-0311","hoy+120",true],
["2","TEXTILES DEL LAGO, S.A.","KARINA SOTO",12,30,"700002-2","5555-0312","hoy+150",true],
["3","CONSTRUCTORA PEÑA ALTA, S.A.","OTTO RAMOS",8,45,"700003-3","5555-0313","hoy+180",true],
["4","COOPERATIVA LOS PINARES","GERENCIA",15,30,"700004-4","5555-0314","hoy+210",true],
["5","COLEGIO SAN BERNABÉ","ADMINISTRACIÓN",10,15,"700005-5","5555-0315","hoy+240",true],
["6","TRANSPORTES RUTA NORTE, S.A.","MARVIN COLÍNDRES",7,30,"700006-6","5555-0316","hoy+270",true],
["7","ALIMENTOS LA HACIENDA, S.A.","BIENESTAR LABORAL",12,45,"700007-7","5555-0317","hoy+300",true],
["8","TECNOLOGÍA PUNTO AZUL, S.A.","NIDIA CANO",10,30,"700008-8","5555-0318","hoy+330",true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'med_referentes', 'nombre,especialidad,comision_pct,colegiado,telefono,activo', $j$[
["1","DR. SAMUEL ORTEGA RUIZ","MEDICINA GENERAL",5,"DEMO-R1","5555-0411",true],
["2","DRA. INGRID MALDONADO","PEDIATRÍA",5,"DEMO-R2","5555-0412",true],
["3","DR. CÉSAR AUGUSTO LIMA","CARDIOLOGÍA",7,"DEMO-R3","5555-0413",true],
["4","DRA. REGINA TOLEDO","GINECOLOGÍA",6,"DEMO-R4","5555-0414",true],
["5","DR. PABLO ZEPEDA","TRAUMATOLOGÍA",5,"DEMO-R5","5555-0415",true],
["6","DRA. NOEMÍ FLORES","MEDICINA INTERNA",6,"DEMO-R6","5555-0416",true],
["7","DR. EDGAR SAGASTUME","CIRUGÍA GENERAL",8,"DEMO-R7","5555-0417",true],
["8","DRA. CLARA MONZÓN","MEDICINA FAMILIAR",5,"DEMO-R8","5555-0418",true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'hos_pacientes', 'nombres,apellidos,dpi,fecha_nacimiento,genero,telefono,correo,direccion,tipo_sangre,alergias,contacto_emergencia,telefono_emergencia,aseguradora_id,poliza_seguro,estado', $j$[
["1","ROBERTO","CASTAÑEDA LUNA","DEMO-0001","1971-04-18","M","5555-1101","paciente1@ejemplo.test","1A. AVENIDA 4-21, ZONA 2 (DATOS DE EJEMPLO)","O+","Penicilina","FAMILIAR DE ROBERTO","5555-2101","@hos_aseguradoras:1","POL-11001","ACTIVO"],
["2","SILVIA","MONTENEGRO DÍAZ","DEMO-0002","1984-09-02","F","5555-1102","paciente2@ejemplo.test","2A. AVENIDA 5-22, ZONA 3 (DATOS DE EJEMPLO)","A+",null,"FAMILIAR DE SILVIA","5555-2102","@hos_aseguradoras:2","POL-21002","ACTIVO"],
["3","ESTEBAN","QUIROA MÉNDEZ","DEMO-0003","1962-12-11","M","5555-1103","paciente3@ejemplo.test","3A. AVENIDA 6-23, ZONA 4 (DATOS DE EJEMPLO)","B+",null,"FAMILIAR DE ESTEBAN","5555-2103","@hos_aseguradoras:3","POL-31003","ACTIVO"],
["4","DIEGO","PALENCIA ROSAS","DEMO-0004","2015-06-25","M","5555-1104","paciente4@ejemplo.test","4A. AVENIDA 7-24, ZONA 5 (DATOS DE EJEMPLO)","O+",null,"FAMILIAR DE DIEGO","5555-2104","@hos_aseguradoras:4","POL-41004","ACTIVO"],
["5","MARGARITA","SOLARES VEGA","DEMO-0005","1955-02-07","F","5555-1105","paciente5@ejemplo.test","5A. AVENIDA 8-25, ZONA 6 (DATOS DE EJEMPLO)","A-","Sulfas","FAMILIAR DE MARGARITA","5555-2105","@hos_aseguradoras:5","POL-51005","ACTIVO"],
["6","FERNANDO","IBARRA LEMUS","DEMO-0006","1990-08-14","M","5555-1106","paciente6@ejemplo.test","6A. AVENIDA 9-26, ZONA 7 (DATOS DE EJEMPLO)","O+",null,"FAMILIAR DE FERNANDO","5555-2106","@hos_aseguradoras:6","POL-61006","ACTIVO"],
["7","GABRIELA","TELLO ARREAGA","DEMO-0007","1978-11-30","F","5555-1107","paciente7@ejemplo.test","7A. AVENIDA 10-27, ZONA 8 (DATOS DE EJEMPLO)","AB+",null,"FAMILIAR DE GABRIELA","5555-2107","@hos_aseguradoras:7","POL-71007","ACTIVO"],
["8","MANUEL","ORDÓÑEZ PINTO","DEMO-0008","1968-03-21","M","5555-1108","paciente8@ejemplo.test","8A. AVENIDA 11-28, ZONA 9 (DATOS DE EJEMPLO)","O-","Yodo","FAMILIAR DE MANUEL","5555-2108",null,null,"ACTIVO"],
["9","ANDREA","VALENZUELA CHACÓN","DEMO-0009","1995-05-09","F","5555-1109","paciente9@ejemplo.test","9A. AVENIDA 12-29, ZONA 10 (DATOS DE EJEMPLO)","O+",null,"FAMILIAR DE ANDREA","5555-2109","@hos_aseguradoras:8","POL-81009","ACTIVO"],
["10","KARLA","JUÁREZ BONILLA","DEMO-0010","1992-10-17","F","5555-1110","paciente10@ejemplo.test","10A. AVENIDA 13-30, ZONA 11 (DATOS DE EJEMPLO)","A+",null,"FAMILIAR DE KARLA","5555-2110","@hos_aseguradoras:1","POL-11010","ACTIVO"],
["11","PAOLA","ESCOBAR TRUJILLO","DEMO-0011","1999-01-28","F","5555-1111","paciente11@ejemplo.test","11A. AVENIDA 14-31, ZONA 12 (DATOS DE EJEMPLO)","B+",null,"FAMILIAR DE PAOLA","5555-2111",null,null,"ACTIVO"],
["12","LORENA","MAZARIEGOS CRUZ","DEMO-0012","1988-07-06","F","5555-1112","paciente12@ejemplo.test","12A. AVENIDA 15-32, ZONA 1 (DATOS DE EJEMPLO)","O+","Látex","FAMILIAR DE LORENA","5555-2112","@hos_aseguradoras:2","POL-21012","ACTIVO"],
["13","BRENDA","SANTIZO GIRÓN","DEMO-0013","1997-03-15","F","5555-1113","paciente13@ejemplo.test","13A. AVENIDA 16-33, ZONA 2 (DATOS DE EJEMPLO)","A+",null,"FAMILIAR DE BRENDA","5555-2113",null,null,"ACTIVO"],
["14","DANIELA","ARGUETA MUÑOZ","DEMO-0014","1991-12-22","F","5555-1114","paciente14@ejemplo.test","14A. AVENIDA 17-34, ZONA 3 (DATOS DE EJEMPLO)","O-",null,"FAMILIAR DE DANIELA","5555-2114","@hos_aseguradoras:3","POL-31014","ACTIVO"],
["15","MÓNICA","RECINOS PÉREZ","DEMO-0015","1985-06-03","F","5555-1115","paciente15@ejemplo.test","15A. AVENIDA 18-35, ZONA 4 (DATOS DE EJEMPLO)","B-",null,"FAMILIAR DE MÓNICA","5555-2115","@hos_aseguradoras:4","POL-41015","ACTIVO"],
["16","XIMENA","LEMUS CORADO","DEMO-0016","2000-09-19","F","5555-1116","paciente16@ejemplo.test","16A. AVENIDA 19-36, ZONA 5 (DATOS DE EJEMPLO)","O+",null,"FAMILIAR DE XIMENA","5555-2116",null,null,"ACTIVO"],
["17","ARTURO","BARILLAS NOVA","DEMO-0017","1941-01-12","M","5555-1117","paciente17@ejemplo.test","17A. AVENIDA 20-37, ZONA 6 (DATOS DE EJEMPLO)","A+",null,"FAMILIAR DE ARTURO","5555-2117","@hos_aseguradoras:5","POL-51017","FALLECIDO"],
["18","ESPERANZA","CARRILLO DUARTE","DEMO-0018","1938-08-08","F","5555-1118","paciente18@ejemplo.test","18A. AVENIDA 21-38, ZONA 7 (DATOS DE EJEMPLO)","O+",null,"FAMILIAR DE ESPERANZA","5555-2118","@hos_aseguradoras:6","POL-61018","FALLECIDO"],
["19","TOMÁS","GALINDO SERRA","DEMO-0019","1949-05-24","M","5555-1119","paciente19@ejemplo.test","19A. AVENIDA 22-39, ZONA 8 (DATOS DE EJEMPLO)","O+",null,"FAMILIAR DE TOMÁS","5555-2119",null,null,"FALLECIDO"],
["20","MERCEDES","PORRAS LEIVA","DEMO-0020","1944-10-02","F","5555-1120","paciente20@ejemplo.test","20A. AVENIDA 23-40, ZONA 9 (DATOS DE EJEMPLO)","B+","Penicilina","FAMILIAR DE MERCEDES","5555-2120",null,null,"FALLECIDO"],
["21","VÍCTOR","ALVARADO PINEDA","DEMO-0021","1952-07-29","M","5555-1121","paciente21@ejemplo.test","21A. AVENIDA 24-41, ZONA 10 (DATOS DE EJEMPLO)","A+",null,"FAMILIAR DE VÍCTOR","5555-2121",null,null,"FALLECIDO"],
["22","ROSARIO","CHINCHILLA OLIVA","DEMO-0022","1946-04-04","F","5555-1122","paciente22@ejemplo.test","22A. AVENIDA 25-42, ZONA 11 (DATOS DE EJEMPLO)","O+",null,"FAMILIAR DE ROSARIO","5555-2122","@hos_aseguradoras:7","POL-71022","FALLECIDO"],
["23","ÁLVARO","MEJÍA CORDERO","DEMO-0023","1958-11-16","M","5555-1123","paciente23@ejemplo.test","23A. AVENIDA 26-43, ZONA 12 (DATOS DE EJEMPLO)","AB-",null,"FAMILIAR DE ÁLVARO","5555-2123",null,null,"FALLECIDO"],
["24","CONSUELO","RIVAS LETONA","DEMO-0024","1936-02-27","F","5555-1124","paciente24@ejemplo.test","24A. AVENIDA 27-44, ZONA 1 (DATOS DE EJEMPLO)","O+",null,"FAMILIAR DE CONSUELO","5555-2124",null,null,"FALLECIDO"]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'hos_pacientes', 'nombres,apellidos,dpi,fecha_nacimiento,genero,telefono,direccion,tipo_sangre,contacto_emergencia,telefono_emergencia,estado', $j$[
["RN1","VALENTINA","VALENZUELA CHACÓN","DEMO-RN1","hoy-160","F","5555-1109","9A. AVENIDA 12-29, ZONA 10 (DATOS DE EJEMPLO)","O+","ANDREA VALENZUELA CHACÓN","5555-1109","ACTIVO"],
["RN2","MATEO","JUÁREZ BONILLA","DEMO-RN2","hoy-110","M","5555-1110","10A. AVENIDA 13-30, ZONA 11 (DATOS DE EJEMPLO)","O+","KARLA JUÁREZ BONILLA","5555-1110","ACTIVO"],
["RN3","SOFÍA","ESCOBAR TRUJILLO","DEMO-RN3","hoy-50","F","5555-1111","11A. AVENIDA 14-31, ZONA 12 (DATOS DE EJEMPLO)","O+","PAOLA ESCOBAR TRUJILLO","5555-1111","ACTIVO"],
["RN4","EMILIANO","MAZARIEGOS CRUZ","DEMO-RN4","hoy-20","M","5555-1112","12A. AVENIDA 15-32, ZONA 1 (DATOS DE EJEMPLO)","O+","LORENA MAZARIEGOS CRUZ","5555-1112","ACTIVO"],
["RN5","ISABELLA","SANTIZO GIRÓN","DEMO-RN5","hoy-16","F","5555-1113","13A. AVENIDA 16-33, ZONA 2 (DATOS DE EJEMPLO)","O+","BRENDA SANTIZO GIRÓN","5555-1113","ACTIVO"],
["RN6","THIAGO","ARGUETA MUÑOZ","DEMO-RN6","hoy-12","M","5555-1114","14A. AVENIDA 17-34, ZONA 3 (DATOS DE EJEMPLO)","O+","DANIELA ARGUETA MUÑOZ","5555-1114","ACTIVO"],
["RN7","CAMILA","RECINOS PÉREZ","DEMO-RN7","hoy-8","F","5555-1115","15A. AVENIDA 18-35, ZONA 4 (DATOS DE EJEMPLO)","O+","MÓNICA RECINOS PÉREZ","5555-1115","ACTIVO"],
["RN8","LUCIANO","LEMUS CORADO","DEMO-RN8","hoy-3","M","5555-1116","16A. AVENIDA 19-36, ZONA 5 (DATOS DE EJEMPLO)","O+","XIMENA LEMUS CORADO","5555-1116","ACTIVO"]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'med_procedimientos', 'codigo,descripcion,tipo,especialidad_id,tiempo_min,precio,requiere_consentimiento,activo', $j$[
["1","DM-51.22","COLECISTECTOMÍA ABIERTA","QUIRÚRGICO","@@hos_especialidades:3",100,13500,true,true],
["2","DM-53.51","HERNIORRAFIA INCISIONAL","QUIRÚRGICO","@@hos_especialidades:3",80,9500,true,true],
["3","DM-81.92","INFILTRACIÓN ARTICULAR","TERAPÉUTICO","@@hos_especialidades:6",20,900,true,true],
["4","DM-89.44","PRUEBA DE ESFUERZO","DIAGNÓSTICO","@@hos_especialidades:2",40,1100,true,true],
["5","DM-93.94","TERAPIA RESPIRATORIA","TERAPÉUTICO","@@hos_especialidades:4",20,250,false,true],
["6","DM-70.22","COLPOSCOPÍA","DIAGNÓSTICO","@@hos_especialidades:5",25,800,true,true],
["7","DM-97.12","RETIRO DE YESO","MENOR","@@hos_especialidades:6",15,350,false,true],
["8","DM-54.21","LAPAROSCOPÍA DIAGNÓSTICA","QUIRÚRGICO","@@hos_especialidades:3",60,8500,true,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'lab_pruebas', 'codigo,nombre,area,unidad,ref_min,ref_max,critico_min,critico_max,muestra,precio,tiempo_horas,activo', $j$[
["1","DM-CA","Calcio sérico","QUÍMICA","mg/dL",8.5,10.5,6.5,13,"SUERO",60,6,true],
["2","DM-ALB","Albúmina","QUÍMICA","g/dL",3.5,5.2,1.5,null,"SUERO",60,8,true],
["3","DM-BT","Bilirrubina total","QUÍMICA","mg/dL",0.2,1.2,null,15,"SUERO",60,10,true],
["4","DM-AMI","Amilasa","QUÍMICA","U/L",28,100,null,600,"SUERO",90,12,true],
["5","DM-FER","Ferritina","HEMATOLOGÍA","ng/mL",15,200,null,null,"SUERO",160,14,true],
["6","DM-T4L","T4 libre","HORMONAS","ng/dL",0.8,1.8,null,null,"SUERO",140,16,true],
["7","DM-DDI","Dímero D","COAGULACIÓN","ng/mL",0,500,null,5000,"PLASMA CITRATADO",280,18,true],
["8","DM-TROP","Troponina I","INMUNOLOGÍA","ng/mL",0,0.04,null,0.4,"SUERO",320,20,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'lab_pruebas', 'codigo,nombre,area,ref_texto,muestra,precio,es_perfil,activo', $j$[
["P1","DM-REN","Perfil renal y electrolitos","QUÍMICA","Perfil","SUERO",220,true,true],
["P2","DM-HEP","Perfil hepático","QUÍMICA","Perfil","SUERO",240,true,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'lab_perfil_pruebas', 'perfil_id,prueba_id', $j$[
["P1-GLU","@lab_pruebas:P1","@@lab_pruebas:GLU"],
["P1-CREA","@lab_pruebas:P1","@@lab_pruebas:CREA"],
["P1-BUN","@lab_pruebas:P1","@@lab_pruebas:BUN"],
["P1-NA","@lab_pruebas:P1","@@lab_pruebas:NA"],
["P1-K","@lab_pruebas:P1","@@lab_pruebas:K"],
["P2-1","@lab_pruebas:P2","@lab_pruebas:2"],
["P2-2","@lab_pruebas:P2","@lab_pruebas:3"],
["P2-3","@lab_pruebas:P2","@@lab_pruebas:TGP"]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'img_estudios', 'codigo,nombre,modalidad,precio,preparacion,plantilla,tiempo_horas,activo', $j$[
["1","DM-RXCAD","RAYOS X DE CADERA","RAYOS X",320,null,"Relaciones articulares conservadas. Sin trazo de fractura.",24,true],
["2","DM-RXCER","RAYOS X DE COLUMNA CERVICAL","RAYOS X",320,null,"Alineación vertebral conservada.",24,true],
["3","DM-USREN","ULTRASONIDO RENAL","ULTRASONIDO",450,"Vejiga llena","Riñones de tamaño y ecogenicidad normales.",24,true],
["4","DM-USDOP","DOPPLER VENOSO DE MIEMBROS INFERIORES","ULTRASONIDO",900,null,"Sistema venoso profundo permeable.",24,true],
["5","DM-TACTX","TOMOGRAFÍA DE TÓRAX","TOMOGRAFÍA",2600,"Ayuno de 4 horas","Parénquima pulmonar sin lesiones.",24,true],
["6","DM-RMCOL","RESONANCIA DE COLUMNA LUMBAR","RESONANCIA",4800,"Retirar objetos metálicos","Discos intervertebrales de altura conservada.",24,true],
["7","DM-RMCR","RESONANCIA DE CRÁNEO","RESONANCIA",5200,"Retirar objetos metálicos","Sin lesiones expansivas.",24,true],
["8","DM-FLUO","SERIE ESOFAGOGASTRODUODENAL","FLUOROSCOPÍA",850,"Ayuno de 8 horas","Paso libre del medio de contraste.",24,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'hos_areas', 'codigo,nombre,tipo,activo', $j$[
["1","+","MATERNIDAD","MATERNIDAD",true],
["2","+","PEDIATRÍA","PEDIATRÍA",true],
["3","+","RECUPERACIÓN","ENCAMAMIENTO",true],
["4","+","HEMODIÁLISIS","ENCAMAMIENTO",true],
["5","+","ENDOSCOPÍA","QUIRÓFANO",true],
["6","+","NEONATOLOGÍA","INTENSIVO",true],
["7","+","OBSERVACIÓN","EMERGENCIA",true],
["8","+","HOSPITAL DE DÍA","ENCAMAMIENTO",true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'hos_camas', 'codigo,habitacion,tipo,tarifa_diaria,area_id,activo', $j$[
["1","D-101","101","PRIVADA",850,"@@hos_areas:2",true],
["2","D-102","102","PRIVADA",850,"@@hos_areas:2",true],
["3","D-103","103","SEMIPRIVADA",600,"@@hos_areas:2",true],
["4","D-201","201","PRIVADA",900,"@hos_areas:1",true],
["5","D-202","202","SEMIPRIVADA",650,"@hos_areas:1",true],
["6","D-301","301","PRIVADA",800,"@hos_areas:2",true],
["7","D-UCI1","UCI-1","INTENSIVO",3200,"@@hos_areas:3",true],
["8","D-OBS1","OBS-1","OBSERVACIÓN",450,"@hos_areas:7",true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'hos_servicios', 'codigo,nombre,tipo,precio,activo', $j$[
["1","DM-FISIO","SESIÓN DE FISIOTERAPIA","PROCEDIMIENTO",250,true],
["2","DM-NEBU","NEBULIZACIÓN HOSPITALARIA","PROCEDIMIENTO",120,true],
["3","DM-MONIT","MONITOREO CARDÍACO (DÍA)","PROCEDIMIENTO",400,true],
["4","DM-AMB","TRASLADO EN AMBULANCIA","OTRO",750,true],
["5","DM-VENT","VENTILACIÓN MECÁNICA (DÍA)","PROCEDIMIENTO",1800,true],
["6","DM-RNSA","ATENCIÓN DEL RECIÉN NACIDO","HONORARIO",1200,true],
["7","DM-VISITA","VISITA MÉDICA HOSPITALARIA","HONORARIO",400,true],
["8","DM-PARTO","USO DE SALA DE PARTOS","QUIRÓFANO",1200,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'hos_tarifas', 'aseguradora_id,servicio_id,precio', $j$[
["1","@hos_aseguradoras:1","@hos_servicios:1",225],
["L1","@hos_aseguradoras:1","@@hos_servicios:LAB-01",101],
["2","@hos_aseguradoras:2","@hos_servicios:2",105],
["L2","@hos_aseguradoras:2","@@hos_servicios:LAB-01",102],
["3","@hos_aseguradoras:3","@hos_servicios:3",360],
["L3","@hos_aseguradoras:3","@@hos_servicios:LAB-01",103],
["4","@hos_aseguradoras:4","@hos_servicios:4",680],
["L4","@hos_aseguradoras:4","@@hos_servicios:LAB-01",104],
["5","@hos_aseguradoras:5","@hos_servicios:5",1650],
["L5","@hos_aseguradoras:5","@@hos_servicios:LAB-01",105],
["6","@hos_aseguradoras:6","@hos_servicios:6",1100],
["L6","@hos_aseguradoras:6","@@hos_servicios:LAB-01",106],
["7","@hos_aseguradoras:7","@hos_servicios:7",360],
["L7","@hos_aseguradoras:7","@@hos_servicios:LAB-01",107],
["8","@hos_aseguradoras:8","@hos_servicios:8",1100],
["L8","@hos_aseguradoras:8","@@hos_servicios:LAB-01",108]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'bodegas', 'nombre,tipo,direccion,permite_ventas', $j$[
["1","FARMACIA HOSPITALARIA (DATOS DE EJEMPLO)","GENERAL","PRIMER NIVEL",true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'productos', 'codigo_producto,nombre,precio_costo,bodega_id,descripcion', $j$[
["1","SALUD-DEMO-01","CEFTRIAXONA 1 G FRASCO AMPOLLA",18,"@bodegas:1","DATOS DE EJEMPLO DE HOSPITAL"],
["2","SALUD-DEMO-02","OMEPRAZOL 40 MG FRASCO AMPOLLA",14,"@bodegas:1","DATOS DE EJEMPLO DE HOSPITAL"],
["3","SALUD-DEMO-03","KETOROLACO 30 MG/ML AMPOLLA",5.5,"@bodegas:1","DATOS DE EJEMPLO DE HOSPITAL"],
["4","SALUD-DEMO-04","PARACETAMOL 1 G/100 ML INFUSIÓN",32,"@bodegas:1","DATOS DE EJEMPLO DE HOSPITAL"],
["5","SALUD-DEMO-05","SOLUCIÓN SALINA 0.9 % 1000 ML",16,"@bodegas:1","DATOS DE EJEMPLO DE HOSPITAL"],
["6","SALUD-DEMO-06","ENOXAPARINA 40 MG JERINGA",62,"@bodegas:1","DATOS DE EJEMPLO DE HOSPITAL"],
["7","SALUD-DEMO-07","GUANTES ESTÉRILES PAR",4.2,"@bodegas:1","DATOS DE EJEMPLO DE HOSPITAL"],
["8","SALUD-DEMO-08","EQUIPO DE VENOCLISIS",9,"@bodegas:1","DATOS DE EJEMPLO DE HOSPITAL"],
["9","SALUD-DEMO-09","DIAZEPAM 10 MG/2 ML AMPOLLA",7,"@bodegas:1","DATOS DE EJEMPLO DE HOSPITAL"],
["10","SALUD-DEMO-10","MIDAZOLAM 15 MG/3 ML AMPOLLA",16,"@bodegas:1","DATOS DE EJEMPLO DE HOSPITAL"],
["11","SALUD-DEMO-11","FENOBARBITAL 200 MG AMPOLLA",14,"@bodegas:1","DATOS DE EJEMPLO DE HOSPITAL"],
["12","SALUD-DEMO-12","CLONAZEPAM 1 MG/ML AMPOLLA",12,"@bodegas:1","DATOS DE EJEMPLO DE HOSPITAL"],
["13","SALUD-DEMO-13","MORFINA 10 MG/ML AMPOLLA",22,"@bodegas:1","DATOS DE EJEMPLO DE HOSPITAL"],
["14","SALUD-DEMO-14","FENTANILO 0.5 MG/10 ML AMPOLLA",28,"@bodegas:1","DATOS DE EJEMPLO DE HOSPITAL"],
["15","SALUD-DEMO-15","MEPERIDINA 100 MG/2 ML AMPOLLA",20,"@bodegas:1","DATOS DE EJEMPLO DE HOSPITAL"],
["16","SALUD-DEMO-16","EFEDRINA 60 MG/ML AMPOLLA",15,"@bodegas:1","DATOS DE EJEMPLO DE HOSPITAL"]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'far_formulario', 'producto_id,nombre,grupo,controlado,clase_control,requiere_receta,stock_minimo,activo', $j$[
["1","@productos:1","CEFTRIAXONA 1 G FRASCO AMPOLLA","ANTIBIÓTICOS",false,null,true,25,true],
["2","@productos:2","OMEPRAZOL 40 MG FRASCO AMPOLLA","GASTROINTESTINALES",false,null,true,25,true],
["3","@productos:3","KETOROLACO 30 MG/ML AMPOLLA","ANALGÉSICOS",false,null,true,25,true],
["4","@productos:4","PARACETAMOL 1 G/100 ML INFUSIÓN","ANALGÉSICOS",false,null,true,25,true],
["5","@productos:5","SOLUCIÓN SALINA 0.9 % 1000 ML","SOLUCIONES",false,null,true,25,true],
["6","@productos:6","ENOXAPARINA 40 MG JERINGA","ANTICOAGULANTES",false,null,true,25,true],
["7","@productos:7","GUANTES ESTÉRILES PAR","INSUMOS",false,null,false,25,true],
["8","@productos:8","EQUIPO DE VENOCLISIS","INSUMOS",false,null,false,25,true],
["9","@productos:9","DIAZEPAM 10 MG/2 ML AMPOLLA","ANSIOLÍTICOS",true,"PSICOTRÓPICO",true,10,true],
["10","@productos:10","MIDAZOLAM 15 MG/3 ML AMPOLLA","SEDANTES",true,"PSICOTRÓPICO",true,10,true],
["11","@productos:11","FENOBARBITAL 200 MG AMPOLLA","ANTICONVULSIVANTES",true,"PSICOTRÓPICO",true,10,true],
["12","@productos:12","CLONAZEPAM 1 MG/ML AMPOLLA","ANTICONVULSIVANTES",true,"PSICOTRÓPICO",true,10,true],
["13","@productos:13","MORFINA 10 MG/ML AMPOLLA","OPIOIDES",true,"ESTUPEFACIENTE",true,10,true],
["14","@productos:14","FENTANILO 0.5 MG/10 ML AMPOLLA","OPIOIDES",true,"ESTUPEFACIENTE",true,10,true],
["15","@productos:15","MEPERIDINA 100 MG/2 ML AMPOLLA","OPIOIDES",true,"ESTUPEFACIENTE",true,10,true],
["16","@productos:16","EFEDRINA 60 MG/ML AMPOLLA","VASOPRESORES",true,"PRECURSOR",true,10,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'hos_dietas', 'codigo,nombre,descripcion,precio_dia,activo', $j$[
["1","+","DIETA RENAL","Restringida en potasio, sodio y proteínas",220,true],
["2","+","DIETA HIPERPROTEICA","Recuperación posquirúrgica",230,true],
["3","+","DIETA SIN LACTOSA","Intolerancia a la lactosa",210,true],
["4","+","DIETA VEGETARIANA","Sin carnes",205,true],
["5","+","DIETA INFANTIL","Porciones pediátricas",170,true],
["6","+","DIETA PARA EMBARAZADA","Rica en hierro y calcio",215,true],
["7","+","FÓRMULA ENTERAL","Alimentación por sonda",320,true],
["8","+","DIETA ASTRINGENTE","Cuadros gastrointestinales",185,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'hos_salas', 'codigo,nombre,tipo,tarifa_hora,estado,activo', $j$[
["1","DM-SOP3","SALA DE OPERACIONES 3","QUIRÓFANO",2200,"DISPONIBLE",true],
["2","DM-SOP4","SALA DE CIRUGÍA AMBULATORIA","QUIRÓFANO",1600,"DISPONIBLE",true],
["3","DM-PAR2","SALA DE PARTOS 2","SALA DE PARTOS",1300,"DISPONIBLE",true],
["4","DM-CES","SALA DE CESÁREAS","QUIRÓFANO",2000,"DISPONIBLE",true],
["5","DM-END","SALA DE ENDOSCOPÍA","ENDOSCOPÍA",1100,"MANTENIMIENTO",true],
["6","DM-PRO","SALA DE PROCEDIMIENTOS","PROCEDIMIENTOS",700,"DISPONIBLE",true],
["7","DM-REC2","RECUPERACIÓN 2","RECUPERACIÓN",400,"DISPONIBLE",true],
["8","DM-YES","SALA DE YESOS","PROCEDIMIENTOS",500,"DISPONIBLE",true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'hos_personal', 'nombre,cargo,area_id,turno,registro,telefono,activo', $j$[
["1","LIC. ADRIANA COBOS","ENFERMERA(O) PROFESIONAL","@@hos_areas:2","MAÑANA","DEMO-P1","5555-0511",true],
["2","ENF. OSCAR TZOC","ENFERMERA(O) AUXILIAR","@@hos_areas:2","TARDE","DEMO-P2","5555-0512",true],
["3","ENF. LETICIA CUMES","ENFERMERA(O) AUXILIAR","@@hos_areas:2","NOCHE","DEMO-P3","5555-0513",true],
["4","LIC. HUGO MARROQUÍN","ENFERMERA(O) PROFESIONAL","@@hos_areas:3","NOCHE","DEMO-P4","5555-0514",true],
["5","TEC. BEATRIZ SAMAYOA","INSTRUMENTISTA","@@hos_areas:4","MAÑANA","DEMO-P5","5555-0515",true],
["6","TEC. RAÚL IXCOT","TÉCNICO DE LABORATORIO","@@hos_areas:1","MAÑANA","DEMO-P6","5555-0516",true],
["7","LICDA. VERÓNICA BARAHONA","QUÍMICO BIÓLOGO","@@hos_areas:1","TARDE","DEMO-P7","5555-0517",true],
["8","LICDA. MARTA QUEZADA","NUTRICIONISTA","@hos_areas:1","MAÑANA","DEMO-P8","5555-0518",true],
["9","TEC. DOUGLAS PINEDA","TÉCNICO DE RAYOS X","@@hos_areas:1","ROTATIVO","DEMO-P9","5555-0519",true],
["10","LIC. ERNESTO CASTRO","QUÍMICO FARMACÉUTICO","@@hos_areas:2","MAÑANA","DEMO-P10","5555-0520",true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'ceye_paquetes', 'codigo,nombre,contenido,metodo,vigencia_dias,activo', $j$[
["1","+","EQUIPO DE HERNIAS","Separadores, pinzas de campo, portaagujas","VAPOR",30,true],
["2","+","EQUIPO DE ORTOPEDIA","Perforador, brocas, placas y tornillos","VAPOR",30,true],
["3","+","EQUIPO DE AMIGDALECTOMÍA","Abrebocas, pinzas y legras","VAPOR",30,true],
["4","+","SET DE TRAQUEOSTOMÍA","Cánulas y separadores","VAPOR",30,true],
["5","+","ÓPTICAS DE ARTROSCOPÍA","Material termosensible","PLASMA",180,true],
["6","+","CIRCUITOS DE ANESTESIA","Mangueras y mascarillas","ÓXIDO DE ETILENO",180,true],
["7","+","INSTRUMENTAL DE OFTALMOLOGÍA","Micropinzas y tijeras","PLASMA",180,true],
["8","+","EQUIPO DE LEGRADO","Legras, histerómetro, espéculos","VAPOR",30,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'hos_paquetes_qx', 'codigo,nombre,procedimiento_id,dias_estancia,tipo_cama,precio,honorario_cirujano,honorario_anestesia,incluye,excluye,vigente_hasta,activo', $j$[
["COL","+","COLECISTECTOMÍA LAPAROSCÓPICA TODO INCLUIDO","@@med_procedimientos:51.23",1,"PRIVADA",27000,9000,3600,"Sala de operaciones, habitación, medicamentos e insumos del procedimiento y honorarios","Complicaciones, transfusiones y días adicionales","hoy+180",true],
["APE","+","APENDICECTOMÍA LAPAROSCÓPICA TODO INCLUIDO","@@med_procedimientos:47.01",2,"SEMIPRIVADA",22500,7500,3000,"Sala de operaciones, habitación, medicamentos e insumos del procedimiento y honorarios","Complicaciones, transfusiones y días adicionales","hoy+180",true],
["HER","+","HERNIORRAFIA INGUINAL TODO INCLUIDO","@@med_procedimientos:53.00",3,"PRIVADA",16500,5500,2200,"Sala de operaciones, habitación, medicamentos e insumos del procedimiento y honorarios","Complicaciones, transfusiones y días adicionales","hoy+180",true],
["UMB","+","HERNIORRAFIA UMBILICAL TODO INCLUIDO","@@med_procedimientos:53.49",1,"SEMIPRIVADA",14400,4800,1920,"Sala de operaciones, habitación, medicamentos e insumos del procedimiento y honorarios","Complicaciones, transfusiones y días adicionales","hoy+180",true],
["CES","+","CESÁREA SEGMENTARIA TODO INCLUIDO","@@med_procedimientos:74.1",2,"PRIVADA",19500,6500,2600,"Sala de operaciones, habitación, medicamentos e insumos del procedimiento y honorarios","Complicaciones, transfusiones y días adicionales","hoy+180",true],
["PAR","+","PARTO EUTÓCICO TODO INCLUIDO","@@med_procedimientos:73.59",3,"SEMIPRIVADA",12000,4000,1600,"Sala de operaciones, habitación, medicamentos e insumos del procedimiento y honorarios","Complicaciones, transfusiones y días adicionales","hoy+180",true],
["ROD","+","MENISCECTOMÍA ARTROSCÓPICA TODO INCLUIDO","@@med_procedimientos:80.6",1,"PRIVADA",25500,8500,3400,"Sala de operaciones, habitación, medicamentos e insumos del procedimiento y honorarios","Complicaciones, transfusiones y días adicionales","hoy+180",true],
["HIS","+","HISTERECTOMÍA ABDOMINAL TODO INCLUIDO","@@med_procedimientos:68.49",2,"SEMIPRIVADA",29400,9800,3920,"Sala de operaciones, habitación, medicamentos e insumos del procedimiento y honorarios","Complicaciones, transfusiones y días adicionales","hoy+180",true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'med_kits', 'codigo,nombre,procedimiento_id,activo', $j$[
["COL","+","KIT DE COLECISTECTOMÍA LAPAROSCÓPICA","@@med_procedimientos:51.23",true],
["APE","+","KIT DE APENDICECTOMÍA LAPAROSCÓPICA","@@med_procedimientos:47.01",true],
["HER","+","KIT DE HERNIORRAFIA INGUINAL","@@med_procedimientos:53.00",true],
["UMB","+","KIT DE HERNIORRAFIA UMBILICAL","@@med_procedimientos:53.49",true],
["CES","+","KIT DE CESÁREA SEGMENTARIA","@@med_procedimientos:74.1",true],
["PAR","+","KIT DE PARTO EUTÓCICO","@@med_procedimientos:73.59",true],
["ROD","+","KIT DE MENISCECTOMÍA ARTROSCÓPICA","@@med_procedimientos:80.6",true],
["HIS","+","KIT DE HISTERECTOMÍA ABDOMINAL","@@med_procedimientos:68.49",true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'med_kit_items', 'kit_id,producto_id,descripcion,cantidad,cobrable', $j$[
["COL-0","@med_kits:COL","@productos:7","GUANTES ESTÉRILES PAR",6,true],
["COL-1","@med_kits:COL","@productos:8","EQUIPO DE VENOCLISIS",1,true],
["COL-2","@med_kits:COL",null,"CAMPOS QUIRÚRGICOS DESCARTABLES",2,true],
["COL-3","@med_kits:COL",null,"SUTURA ABSORBIBLE 2-0",3,true],
["APE-0","@med_kits:APE","@productos:7","GUANTES ESTÉRILES PAR",6,true],
["APE-1","@med_kits:APE","@productos:8","EQUIPO DE VENOCLISIS",1,true],
["APE-2","@med_kits:APE",null,"CAMPOS QUIRÚRGICOS DESCARTABLES",2,true],
["APE-3","@med_kits:APE",null,"SUTURA ABSORBIBLE 2-0",3,true],
["HER-0","@med_kits:HER","@productos:7","GUANTES ESTÉRILES PAR",6,true],
["HER-1","@med_kits:HER","@productos:8","EQUIPO DE VENOCLISIS",1,true],
["HER-2","@med_kits:HER",null,"CAMPOS QUIRÚRGICOS DESCARTABLES",2,true],
["HER-3","@med_kits:HER",null,"SUTURA ABSORBIBLE 2-0",3,true],
["UMB-0","@med_kits:UMB","@productos:7","GUANTES ESTÉRILES PAR",6,true],
["UMB-1","@med_kits:UMB","@productos:8","EQUIPO DE VENOCLISIS",1,true],
["UMB-2","@med_kits:UMB",null,"CAMPOS QUIRÚRGICOS DESCARTABLES",2,true],
["UMB-3","@med_kits:UMB",null,"SUTURA ABSORBIBLE 2-0",3,true],
["CES-0","@med_kits:CES","@productos:7","GUANTES ESTÉRILES PAR",6,true],
["CES-1","@med_kits:CES","@productos:8","EQUIPO DE VENOCLISIS",1,true],
["CES-2","@med_kits:CES",null,"CAMPOS QUIRÚRGICOS DESCARTABLES",2,true],
["CES-3","@med_kits:CES",null,"SUTURA ABSORBIBLE 2-0",3,true],
["PAR-0","@med_kits:PAR","@productos:7","GUANTES ESTÉRILES PAR",6,true],
["PAR-1","@med_kits:PAR","@productos:8","EQUIPO DE VENOCLISIS",1,true],
["PAR-2","@med_kits:PAR",null,"CAMPOS QUIRÚRGICOS DESCARTABLES",2,true],
["PAR-3","@med_kits:PAR",null,"SUTURA ABSORBIBLE 2-0",3,true],
["ROD-0","@med_kits:ROD","@productos:7","GUANTES ESTÉRILES PAR",6,true],
["ROD-1","@med_kits:ROD","@productos:8","EQUIPO DE VENOCLISIS",1,true],
["ROD-2","@med_kits:ROD",null,"CAMPOS QUIRÚRGICOS DESCARTABLES",2,true],
["ROD-3","@med_kits:ROD",null,"SUTURA ABSORBIBLE 2-0",3,true],
["HIS-0","@med_kits:HIS","@productos:7","GUANTES ESTÉRILES PAR",6,true],
["HIS-1","@med_kits:HIS","@productos:8","EQUIPO DE VENOCLISIS",1,true],
["HIS-2","@med_kits:HIS",null,"CAMPOS QUIRÚRGICOS DESCARTABLES",2,true],
["HIS-3","@med_kits:HIS",null,"SUTURA ABSORBIBLE 2-0",3,true]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'inventario_movimientos', 'producto_id,bodega_id,fecha,cantidad,costo_unitario,origen,lote,usuario,documento_fisico,observaciones', $j$[
["INI-1","@productos:1","@bodegas:1","hoy-260",400,18,"INGRESO","L101","SISTEMA","EXISTENCIA INICIAL","Datos de ejemplo"],
["INI-2","@productos:2","@bodegas:1","hoy-260",400,14,"INGRESO","L102","SISTEMA","EXISTENCIA INICIAL","Datos de ejemplo"],
["INI-3","@productos:3","@bodegas:1","hoy-260",400,5.5,"INGRESO","L103","SISTEMA","EXISTENCIA INICIAL","Datos de ejemplo"],
["INI-4","@productos:4","@bodegas:1","hoy-260",400,32,"INGRESO","L104","SISTEMA","EXISTENCIA INICIAL","Datos de ejemplo"],
["INI-5","@productos:5","@bodegas:1","hoy-260",400,16,"INGRESO","L105","SISTEMA","EXISTENCIA INICIAL","Datos de ejemplo"],
["INI-6","@productos:6","@bodegas:1","hoy-260",400,62,"INGRESO","L106","SISTEMA","EXISTENCIA INICIAL","Datos de ejemplo"],
["INI-7","@productos:7","@bodegas:1","hoy-260",400,4.2,"INGRESO","L107","SISTEMA","EXISTENCIA INICIAL","Datos de ejemplo"],
["INI-8","@productos:8","@bodegas:1","hoy-260",400,9,"INGRESO","L108","SISTEMA","EXISTENCIA INICIAL","Datos de ejemplo"],
["INI-9","@productos:9","@bodegas:1","hoy-260",60,7,"INGRESO","L109","SISTEMA","EXISTENCIA INICIAL","Datos de ejemplo"],
["INI-10","@productos:10","@bodegas:1","hoy-260",60,16,"INGRESO","L110","SISTEMA","EXISTENCIA INICIAL","Datos de ejemplo"],
["INI-11","@productos:11","@bodegas:1","hoy-260",60,14,"INGRESO","L111","SISTEMA","EXISTENCIA INICIAL","Datos de ejemplo"],
["INI-12","@productos:12","@bodegas:1","hoy-260",60,12,"INGRESO","L112","SISTEMA","EXISTENCIA INICIAL","Datos de ejemplo"],
["INI-13","@productos:13","@bodegas:1","hoy-260",60,22,"INGRESO","L113","SISTEMA","EXISTENCIA INICIAL","Datos de ejemplo"],
["INI-14","@productos:14","@bodegas:1","hoy-260",60,28,"INGRESO","L114","SISTEMA","EXISTENCIA INICIAL","Datos de ejemplo"],
["INI-15","@productos:15","@bodegas:1","hoy-260",60,20,"INGRESO","L115","SISTEMA","EXISTENCIA INICIAL","Datos de ejemplo"],
["INI-16","@productos:16","@bodegas:1","hoy-260",60,15,"INGRESO","L116","SISTEMA","EXISTENCIA INICIAL","Datos de ejemplo"],
["S1-15","@productos:1","@bodegas:1","hoy-132",-6,18,"DESPACHO","L101","SISTEMA","ADMISIÓN DE ROBERTO CASTAÑEDA LUNA","Despacho de farmacia a paciente"],
["S1-16","@productos:3","@bodegas:1","hoy-131",-8,5.5,"DESPACHO","L103","SISTEMA","ADMISIÓN DE ROBERTO CASTAÑEDA LUNA","Despacho de farmacia a paciente"],
["S1-17","@productos:5","@bodegas:1","hoy-130",-6,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE ROBERTO CASTAÑEDA LUNA","Despacho de farmacia a paciente"],
["S1-18","@productos:14","@bodegas:1","hoy-132",-2,28,"DESPACHO","L114","SISTEMA","ADMISIÓN DE ROBERTO CASTAÑEDA LUNA","Despacho de farmacia a paciente"],
["S1-19","@productos:8","@bodegas:1","hoy-131",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE ROBERTO CASTAÑEDA LUNA","Despacho de farmacia a paciente"],
["S2-15","@productos:1","@bodegas:1","hoy-97",-6,18,"DESPACHO","L101","SISTEMA","ADMISIÓN DE SILVIA MONTENEGRO DÍAZ","Despacho de farmacia a paciente"],
["S2-16","@productos:3","@bodegas:1","hoy-96",-8,5.5,"DESPACHO","L103","SISTEMA","ADMISIÓN DE SILVIA MONTENEGRO DÍAZ","Despacho de farmacia a paciente"],
["S2-17","@productos:5","@bodegas:1","hoy-95",-6,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE SILVIA MONTENEGRO DÍAZ","Despacho de farmacia a paciente"],
["S2-18","@productos:13","@bodegas:1","hoy-97",-2,22,"DESPACHO","L113","SISTEMA","ADMISIÓN DE SILVIA MONTENEGRO DÍAZ","Despacho de farmacia a paciente"],
["S2-19","@productos:8","@bodegas:1","hoy-96",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE SILVIA MONTENEGRO DÍAZ","Despacho de farmacia a paciente"],
["S3-13","@productos:1","@bodegas:1","hoy-66",-6,18,"DESPACHO","L101","SISTEMA","ADMISIÓN DE ESTEBAN QUIROA MÉNDEZ","Despacho de farmacia a paciente"],
["S3-14","@productos:3","@bodegas:1","hoy-65",-8,5.5,"DESPACHO","L103","SISTEMA","ADMISIÓN DE ESTEBAN QUIROA MÉNDEZ","Despacho de farmacia a paciente"],
["S3-15","@productos:5","@bodegas:1","hoy-66",-6,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE ESTEBAN QUIROA MÉNDEZ","Despacho de farmacia a paciente"],
["S3-16","@productos:9","@bodegas:1","hoy-65",-2,7,"DESPACHO","L109","SISTEMA","ADMISIÓN DE ESTEBAN QUIROA MÉNDEZ","Despacho de farmacia a paciente"],
["S3-17","@productos:8","@bodegas:1","hoy-66",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE ESTEBAN QUIROA MÉNDEZ","Despacho de farmacia a paciente"],
["S4-17","@productos:1","@bodegas:1","hoy-40",-6,18,"DESPACHO","L101","SISTEMA","ADMISIÓN DE DIEGO PALENCIA ROSAS","Despacho de farmacia a paciente"],
["S4-18","@productos:3","@bodegas:1","hoy-39",-8,5.5,"DESPACHO","L103","SISTEMA","ADMISIÓN DE DIEGO PALENCIA ROSAS","Despacho de farmacia a paciente"],
["S4-19","@productos:5","@bodegas:1","hoy-38",-6,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE DIEGO PALENCIA ROSAS","Despacho de farmacia a paciente"],
["S4-20","@productos:14","@bodegas:1","hoy-37",-2,28,"DESPACHO","L114","SISTEMA","ADMISIÓN DE DIEGO PALENCIA ROSAS","Despacho de farmacia a paciente"],
["S4-21","@productos:8","@bodegas:1","hoy-40",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE DIEGO PALENCIA ROSAS","Despacho de farmacia a paciente"],
["S5-22","@productos:1","@bodegas:1","hoy-22",-6,18,"DESPACHO","L101","SISTEMA","ADMISIÓN DE MARGARITA SOLARES VEGA","Despacho de farmacia a paciente"],
["S5-23","@productos:3","@bodegas:1","hoy-21",-8,5.5,"DESPACHO","L103","SISTEMA","ADMISIÓN DE MARGARITA SOLARES VEGA","Despacho de farmacia a paciente"],
["S5-24","@productos:5","@bodegas:1","hoy-20",-6,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE MARGARITA SOLARES VEGA","Despacho de farmacia a paciente"],
["S5-25","@productos:13","@bodegas:1","hoy-19",-2,22,"DESPACHO","L113","SISTEMA","ADMISIÓN DE MARGARITA SOLARES VEGA","Despacho de farmacia a paciente"],
["S5-26","@productos:8","@bodegas:1","hoy-18",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE MARGARITA SOLARES VEGA","Despacho de farmacia a paciente"],
["S5-27","@productos:5","@bodegas:1","hoy-17",1,16,"DEVOLUCIÓN","L105","SISTEMA","ADMISIÓN DE MARGARITA SOLARES VEGA","Devolución de farmacia"],
["S6-8","@productos:1","@bodegas:1","hoy-16",-6,18,"DESPACHO","L101","SISTEMA","ADMISIÓN DE FERNANDO IBARRA LEMUS","Despacho de farmacia a paciente"],
["S6-9","@productos:3","@bodegas:1","hoy-15",-8,5.5,"DESPACHO","L103","SISTEMA","ADMISIÓN DE FERNANDO IBARRA LEMUS","Despacho de farmacia a paciente"],
["S6-10","@productos:5","@bodegas:1","hoy-14",-6,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE FERNANDO IBARRA LEMUS","Despacho de farmacia a paciente"],
["S6-11","@productos:14","@bodegas:1","hoy-16",-2,28,"DESPACHO","L114","SISTEMA","ADMISIÓN DE FERNANDO IBARRA LEMUS","Despacho de farmacia a paciente"],
["S6-12","@productos:8","@bodegas:1","hoy-15",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE FERNANDO IBARRA LEMUS","Despacho de farmacia a paciente"],
["S7-19","@productos:1","@bodegas:1","hoy-12",-6,18,"DESPACHO","L101","SISTEMA","ADMISIÓN DE GABRIELA TELLO ARREAGA","Despacho de farmacia a paciente"],
["S7-20","@productos:3","@bodegas:1","hoy-11",-8,5.5,"DESPACHO","L103","SISTEMA","ADMISIÓN DE GABRIELA TELLO ARREAGA","Despacho de farmacia a paciente"],
["S7-21","@productos:5","@bodegas:1","hoy-10",-6,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE GABRIELA TELLO ARREAGA","Despacho de farmacia a paciente"],
["S7-22","@productos:15","@bodegas:1","hoy-9",-2,20,"DESPACHO","L115","SISTEMA","ADMISIÓN DE GABRIELA TELLO ARREAGA","Despacho de farmacia a paciente"],
["S7-23","@productos:8","@bodegas:1","hoy-12",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE GABRIELA TELLO ARREAGA","Despacho de farmacia a paciente"],
["S7-24","@productos:5","@bodegas:1","hoy-8",1,16,"DEVOLUCIÓN","L105","SISTEMA","ADMISIÓN DE GABRIELA TELLO ARREAGA","Devolución de farmacia"],
["S8-6","@productos:1","@bodegas:1","hoy-9",-6,18,"DESPACHO","L101","SISTEMA","ADMISIÓN DE MANUEL ORDÓÑEZ PINTO","Despacho de farmacia a paciente"],
["S8-7","@productos:3","@bodegas:1","hoy-8",-8,5.5,"DESPACHO","L103","SISTEMA","ADMISIÓN DE MANUEL ORDÓÑEZ PINTO","Despacho de farmacia a paciente"],
["S8-8","@productos:5","@bodegas:1","hoy-9",-6,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE MANUEL ORDÓÑEZ PINTO","Despacho de farmacia a paciente"],
["S8-9","@productos:9","@bodegas:1","hoy-8",-2,7,"DESPACHO","L109","SISTEMA","ADMISIÓN DE MANUEL ORDÓÑEZ PINTO","Despacho de farmacia a paciente"],
["S8-10","@productos:8","@bodegas:1","hoy-9",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE MANUEL ORDÓÑEZ PINTO","Despacho de farmacia a paciente"],
["O1-9","@productos:3","@bodegas:1","hoy-160",-4,5.5,"DESPACHO","L103","SISTEMA","ADMISIÓN DE ANDREA VALENZUELA CHACÓN","Despacho de farmacia a paciente"],
["O1-10","@productos:5","@bodegas:1","hoy-159",-3,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE ANDREA VALENZUELA CHACÓN","Despacho de farmacia a paciente"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'inventario_movimientos', 'producto_id,bodega_id,fecha,cantidad,costo_unitario,origen,lote,usuario,documento_fisico,observaciones', $j$[
["O1-11","@productos:2","@bodegas:1","hoy-160",-2,14,"DESPACHO","L102","SISTEMA","ADMISIÓN DE ANDREA VALENZUELA CHACÓN","Despacho de farmacia a paciente"],
["O1-12","@productos:8","@bodegas:1","hoy-159",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE ANDREA VALENZUELA CHACÓN","Despacho de farmacia a paciente"],
["O2-9","@productos:3","@bodegas:1","hoy-110",-4,5.5,"DESPACHO","L103","SISTEMA","ADMISIÓN DE KARLA JUÁREZ BONILLA","Despacho de farmacia a paciente"],
["O2-10","@productos:5","@bodegas:1","hoy-109",-3,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE KARLA JUÁREZ BONILLA","Despacho de farmacia a paciente"],
["O2-11","@productos:2","@bodegas:1","hoy-110",-2,14,"DESPACHO","L102","SISTEMA","ADMISIÓN DE KARLA JUÁREZ BONILLA","Despacho de farmacia a paciente"],
["O2-12","@productos:8","@bodegas:1","hoy-109",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE KARLA JUÁREZ BONILLA","Despacho de farmacia a paciente"],
["O3-9","@productos:3","@bodegas:1","hoy-50",-4,5.5,"DESPACHO","L103","SISTEMA","ADMISIÓN DE PAOLA ESCOBAR TRUJILLO","Despacho de farmacia a paciente"],
["O3-10","@productos:5","@bodegas:1","hoy-49",-3,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE PAOLA ESCOBAR TRUJILLO","Despacho de farmacia a paciente"],
["O3-11","@productos:2","@bodegas:1","hoy-50",-2,14,"DESPACHO","L102","SISTEMA","ADMISIÓN DE PAOLA ESCOBAR TRUJILLO","Despacho de farmacia a paciente"],
["O3-12","@productos:8","@bodegas:1","hoy-49",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE PAOLA ESCOBAR TRUJILLO","Despacho de farmacia a paciente"],
["O4-14","@productos:3","@bodegas:1","hoy-20",-4,5.5,"DESPACHO","L103","SISTEMA","ADMISIÓN DE LORENA MAZARIEGOS CRUZ","Despacho de farmacia a paciente"],
["O4-15","@productos:5","@bodegas:1","hoy-19",-3,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE LORENA MAZARIEGOS CRUZ","Despacho de farmacia a paciente"],
["O4-16","@productos:2","@bodegas:1","hoy-18",-2,14,"DESPACHO","L102","SISTEMA","ADMISIÓN DE LORENA MAZARIEGOS CRUZ","Despacho de farmacia a paciente"],
["O4-17","@productos:14","@bodegas:1","hoy-20",-2,28,"DESPACHO","L114","SISTEMA","ADMISIÓN DE LORENA MAZARIEGOS CRUZ","Despacho de farmacia a paciente"],
["O4-18","@productos:8","@bodegas:1","hoy-19",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE LORENA MAZARIEGOS CRUZ","Despacho de farmacia a paciente"],
["O5-9","@productos:3","@bodegas:1","hoy-16",-4,5.5,"DESPACHO","L103","SISTEMA","ADMISIÓN DE BRENDA SANTIZO GIRÓN","Despacho de farmacia a paciente"],
["O5-10","@productos:5","@bodegas:1","hoy-15",-3,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE BRENDA SANTIZO GIRÓN","Despacho de farmacia a paciente"],
["O5-11","@productos:2","@bodegas:1","hoy-16",-2,14,"DESPACHO","L102","SISTEMA","ADMISIÓN DE BRENDA SANTIZO GIRÓN","Despacho de farmacia a paciente"],
["O5-12","@productos:8","@bodegas:1","hoy-15",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE BRENDA SANTIZO GIRÓN","Despacho de farmacia a paciente"],
["O5-13","@productos:5","@bodegas:1","hoy-14",1,16,"DEVOLUCIÓN","L105","SISTEMA","ADMISIÓN DE BRENDA SANTIZO GIRÓN","Devolución de farmacia"],
["O6-14","@productos:3","@bodegas:1","hoy-12",-4,5.5,"DESPACHO","L103","SISTEMA","ADMISIÓN DE DANIELA ARGUETA MUÑOZ","Despacho de farmacia a paciente"],
["O6-15","@productos:5","@bodegas:1","hoy-11",-3,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE DANIELA ARGUETA MUÑOZ","Despacho de farmacia a paciente"],
["O6-16","@productos:2","@bodegas:1","hoy-10",-2,14,"DESPACHO","L102","SISTEMA","ADMISIÓN DE DANIELA ARGUETA MUÑOZ","Despacho de farmacia a paciente"],
["O6-17","@productos:16","@bodegas:1","hoy-12",-2,15,"DESPACHO","L116","SISTEMA","ADMISIÓN DE DANIELA ARGUETA MUÑOZ","Despacho de farmacia a paciente"],
["O6-18","@productos:8","@bodegas:1","hoy-11",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE DANIELA ARGUETA MUÑOZ","Despacho de farmacia a paciente"],
["O7-9","@productos:3","@bodegas:1","hoy-8",-4,5.5,"DESPACHO","L103","SISTEMA","ADMISIÓN DE MÓNICA RECINOS PÉREZ","Despacho de farmacia a paciente"],
["O7-10","@productos:5","@bodegas:1","hoy-7",-3,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE MÓNICA RECINOS PÉREZ","Despacho de farmacia a paciente"],
["O7-11","@productos:2","@bodegas:1","hoy-8",-2,14,"DESPACHO","L102","SISTEMA","ADMISIÓN DE MÓNICA RECINOS PÉREZ","Despacho de farmacia a paciente"],
["O7-12","@productos:8","@bodegas:1","hoy-7",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE MÓNICA RECINOS PÉREZ","Despacho de farmacia a paciente"],
["O7-13","@productos:5","@bodegas:1","hoy-6",1,16,"DEVOLUCIÓN","L105","SISTEMA","ADMISIÓN DE MÓNICA RECINOS PÉREZ","Devolución de farmacia"],
["O8-12","@productos:3","@bodegas:1","hoy-3",-4,5.5,"DESPACHO","L103","SISTEMA","ADMISIÓN DE XIMENA LEMUS CORADO","Despacho de farmacia a paciente"],
["O8-13","@productos:5","@bodegas:1","hoy-2",-3,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE XIMENA LEMUS CORADO","Despacho de farmacia a paciente"],
["O8-14","@productos:2","@bodegas:1","hoy-3",-2,14,"DESPACHO","L102","SISTEMA","ADMISIÓN DE XIMENA LEMUS CORADO","Despacho de farmacia a paciente"],
["O8-15","@productos:16","@bodegas:1","hoy-2",-2,15,"DESPACHO","L116","SISTEMA","ADMISIÓN DE XIMENA LEMUS CORADO","Despacho de farmacia a paciente"],
["O8-16","@productos:8","@bodegas:1","hoy-3",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE XIMENA LEMUS CORADO","Despacho de farmacia a paciente"],
["D1-23","@productos:4","@bodegas:1","hoy-228",-8,32,"DESPACHO","L104","SISTEMA","ADMISIÓN DE ARTURO BARILLAS NOVA","Despacho de farmacia a paciente"],
["D1-24","@productos:5","@bodegas:1","hoy-227",-10,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE ARTURO BARILLAS NOVA","Despacho de farmacia a paciente"],
["D1-25","@productos:6","@bodegas:1","hoy-226",-4,62,"DESPACHO","L106","SISTEMA","ADMISIÓN DE ARTURO BARILLAS NOVA","Despacho de farmacia a paciente"],
["D1-26","@productos:10","@bodegas:1","hoy-225",-3,16,"DESPACHO","L110","SISTEMA","ADMISIÓN DE ARTURO BARILLAS NOVA","Despacho de farmacia a paciente"],
["D1-27","@productos:10","@bodegas:1","hoy-228",-2,16,"DESPACHO","L110","SISTEMA","ADMISIÓN DE ARTURO BARILLAS NOVA","Despacho de farmacia a paciente"],
["D1-28","@productos:8","@bodegas:1","hoy-227",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE ARTURO BARILLAS NOVA","Despacho de farmacia a paciente"],
["D2-9","@productos:4","@bodegas:1","hoy-199",-8,32,"DESPACHO","L104","SISTEMA","ADMISIÓN DE ESPERANZA CARRILLO DUARTE","Despacho de farmacia a paciente"],
["D2-10","@productos:5","@bodegas:1","hoy-199",-10,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE ESPERANZA CARRILLO DUARTE","Despacho de farmacia a paciente"],
["D2-11","@productos:6","@bodegas:1","hoy-199",-4,62,"DESPACHO","L106","SISTEMA","ADMISIÓN DE ESPERANZA CARRILLO DUARTE","Despacho de farmacia a paciente"],
["D2-12","@productos:10","@bodegas:1","hoy-199",-3,16,"DESPACHO","L110","SISTEMA","ADMISIÓN DE ESPERANZA CARRILLO DUARTE","Despacho de farmacia a paciente"],
["D2-13","@productos:13","@bodegas:1","hoy-199",-1,22,"DESPACHO","L113","SISTEMA","ADMISIÓN DE ESPERANZA CARRILLO DUARTE","Despacho de farmacia a paciente"],
["D2-14","@productos:8","@bodegas:1","hoy-199",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE ESPERANZA CARRILLO DUARTE","Despacho de farmacia a paciente"],
["D3-17","@productos:4","@bodegas:1","hoy-170",-8,32,"DESPACHO","L104","SISTEMA","ADMISIÓN DE TOMÁS GALINDO SERRA","Despacho de farmacia a paciente"],
["D3-18","@productos:5","@bodegas:1","hoy-169",-10,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE TOMÁS GALINDO SERRA","Despacho de farmacia a paciente"],
["D3-19","@productos:6","@bodegas:1","hoy-168",-4,62,"DESPACHO","L106","SISTEMA","ADMISIÓN DE TOMÁS GALINDO SERRA","Despacho de farmacia a paciente"],
["D3-20","@productos:10","@bodegas:1","hoy-167",-3,16,"DESPACHO","L110","SISTEMA","ADMISIÓN DE TOMÁS GALINDO SERRA","Despacho de farmacia a paciente"],
["D3-21","@productos:9","@bodegas:1","hoy-166",-2,7,"DESPACHO","L109","SISTEMA","ADMISIÓN DE TOMÁS GALINDO SERRA","Despacho de farmacia a paciente"],
["D3-22","@productos:8","@bodegas:1","hoy-170",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE TOMÁS GALINDO SERRA","Despacho de farmacia a paciente"],
["D4-31","@productos:4","@bodegas:1","hoy-139",-8,32,"DESPACHO","L104","SISTEMA","ADMISIÓN DE MERCEDES PORRAS LEIVA","Despacho de farmacia a paciente"],
["D4-32","@productos:5","@bodegas:1","hoy-138",-10,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE MERCEDES PORRAS LEIVA","Despacho de farmacia a paciente"],
["D4-33","@productos:6","@bodegas:1","hoy-137",-4,62,"DESPACHO","L106","SISTEMA","ADMISIÓN DE MERCEDES PORRAS LEIVA","Despacho de farmacia a paciente"],
["D4-34","@productos:10","@bodegas:1","hoy-136",-3,16,"DESPACHO","L110","SISTEMA","ADMISIÓN DE MERCEDES PORRAS LEIVA","Despacho de farmacia a paciente"],
["D4-35","@productos:11","@bodegas:1","hoy-135",-2,14,"DESPACHO","L111","SISTEMA","ADMISIÓN DE MERCEDES PORRAS LEIVA","Despacho de farmacia a paciente"],
["D4-36","@productos:8","@bodegas:1","hoy-134",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE MERCEDES PORRAS LEIVA","Despacho de farmacia a paciente"],
["D5-7","@productos:4","@bodegas:1","hoy-106",-8,32,"DESPACHO","L104","SISTEMA","ADMISIÓN DE VÍCTOR ALVARADO PINEDA","Despacho de farmacia a paciente"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'inventario_movimientos', 'producto_id,bodega_id,fecha,cantidad,costo_unitario,origen,lote,usuario,documento_fisico,observaciones', $j$[
["D5-8","@productos:5","@bodegas:1","hoy-106",-10,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE VÍCTOR ALVARADO PINEDA","Despacho de farmacia a paciente"],
["D5-9","@productos:6","@bodegas:1","hoy-106",-4,62,"DESPACHO","L106","SISTEMA","ADMISIÓN DE VÍCTOR ALVARADO PINEDA","Despacho de farmacia a paciente"],
["D5-10","@productos:10","@bodegas:1","hoy-106",-3,16,"DESPACHO","L110","SISTEMA","ADMISIÓN DE VÍCTOR ALVARADO PINEDA","Despacho de farmacia a paciente"],
["D5-11","@productos:16","@bodegas:1","hoy-106",-1,15,"DESPACHO","L116","SISTEMA","ADMISIÓN DE VÍCTOR ALVARADO PINEDA","Despacho de farmacia a paciente"],
["D5-12","@productos:8","@bodegas:1","hoy-106",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE VÍCTOR ALVARADO PINEDA","Despacho de farmacia a paciente"],
["D6-27","@productos:4","@bodegas:1","hoy-75",-8,32,"DESPACHO","L104","SISTEMA","ADMISIÓN DE ROSARIO CHINCHILLA OLIVA","Despacho de farmacia a paciente"],
["D6-28","@productos:5","@bodegas:1","hoy-74",-10,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE ROSARIO CHINCHILLA OLIVA","Despacho de farmacia a paciente"],
["D6-29","@productos:6","@bodegas:1","hoy-73",-4,62,"DESPACHO","L106","SISTEMA","ADMISIÓN DE ROSARIO CHINCHILLA OLIVA","Despacho de farmacia a paciente"],
["D6-30","@productos:10","@bodegas:1","hoy-72",-3,16,"DESPACHO","L110","SISTEMA","ADMISIÓN DE ROSARIO CHINCHILLA OLIVA","Despacho de farmacia a paciente"],
["D6-31","@productos:10","@bodegas:1","hoy-71",-2,16,"DESPACHO","L110","SISTEMA","ADMISIÓN DE ROSARIO CHINCHILLA OLIVA","Despacho de farmacia a paciente"],
["D6-32","@productos:8","@bodegas:1","hoy-75",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE ROSARIO CHINCHILLA OLIVA","Despacho de farmacia a paciente"],
["D7-15","@productos:4","@bodegas:1","hoy-46",-8,32,"DESPACHO","L104","SISTEMA","ADMISIÓN DE ÁLVARO MEJÍA CORDERO","Despacho de farmacia a paciente"],
["D7-16","@productos:5","@bodegas:1","hoy-45",-10,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE ÁLVARO MEJÍA CORDERO","Despacho de farmacia a paciente"],
["D7-17","@productos:6","@bodegas:1","hoy-44",-4,62,"DESPACHO","L106","SISTEMA","ADMISIÓN DE ÁLVARO MEJÍA CORDERO","Despacho de farmacia a paciente"],
["D7-18","@productos:10","@bodegas:1","hoy-43",-3,16,"DESPACHO","L110","SISTEMA","ADMISIÓN DE ÁLVARO MEJÍA CORDERO","Despacho de farmacia a paciente"],
["D7-19","@productos:12","@bodegas:1","hoy-46",-2,12,"DESPACHO","L112","SISTEMA","ADMISIÓN DE ÁLVARO MEJÍA CORDERO","Despacho de farmacia a paciente"],
["D7-20","@productos:8","@bodegas:1","hoy-45",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE ÁLVARO MEJÍA CORDERO","Despacho de farmacia a paciente"],
["D8-31","@productos:4","@bodegas:1","hoy-13",-8,32,"DESPACHO","L104","SISTEMA","ADMISIÓN DE CONSUELO RIVAS LETONA","Despacho de farmacia a paciente"],
["D8-32","@productos:5","@bodegas:1","hoy-12",-10,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE CONSUELO RIVAS LETONA","Despacho de farmacia a paciente"],
["D8-33","@productos:6","@bodegas:1","hoy-11",-4,62,"DESPACHO","L106","SISTEMA","ADMISIÓN DE CONSUELO RIVAS LETONA","Despacho de farmacia a paciente"],
["D8-34","@productos:10","@bodegas:1","hoy-10",-3,16,"DESPACHO","L110","SISTEMA","ADMISIÓN DE CONSUELO RIVAS LETONA","Despacho de farmacia a paciente"],
["D8-35","@productos:10","@bodegas:1","hoy-9",-2,16,"DESPACHO","L110","SISTEMA","ADMISIÓN DE CONSUELO RIVAS LETONA","Despacho de farmacia a paciente"],
["D8-36","@productos:8","@bodegas:1","hoy-8",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE CONSUELO RIVAS LETONA","Despacho de farmacia a paciente"],
["D8-37","@productos:5","@bodegas:1","hoy-7",1,16,"DEVOLUCIÓN","L105","SISTEMA","ADMISIÓN DE CONSUELO RIVAS LETONA","Devolución de farmacia"],
["A1-11","@productos:2","@bodegas:1","hoy-3",-3,14,"DESPACHO","L102","SISTEMA","ADMISIÓN DE ROBERTO CASTAÑEDA LUNA","Despacho de farmacia a paciente"],
["A1-12","@productos:5","@bodegas:1","hoy-2",-4,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE ROBERTO CASTAÑEDA LUNA","Despacho de farmacia a paciente"],
["A1-13","@productos:4","@bodegas:1","hoy-1",-3,32,"DESPACHO","L104","SISTEMA","ADMISIÓN DE ROBERTO CASTAÑEDA LUNA","Despacho de farmacia a paciente"],
["A1-14","@productos:9","@bodegas:1","hoy-3",-2,7,"DESPACHO","L109","SISTEMA","ADMISIÓN DE ROBERTO CASTAÑEDA LUNA","Despacho de farmacia a paciente"],
["A1-15","@productos:8","@bodegas:1","hoy-2",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE ROBERTO CASTAÑEDA LUNA","Despacho de farmacia a paciente"],
["A1-16","@productos:5","@bodegas:1","hoy",1,16,"DEVOLUCIÓN","L105","SISTEMA","ADMISIÓN DE ROBERTO CASTAÑEDA LUNA","Devolución de farmacia"],
["A2-9","@productos:2","@bodegas:1","hoy-2",-3,14,"DESPACHO","L102","SISTEMA","ADMISIÓN DE SILVIA MONTENEGRO DÍAZ","Despacho de farmacia a paciente"],
["A2-10","@productos:5","@bodegas:1","hoy-1",-4,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE SILVIA MONTENEGRO DÍAZ","Despacho de farmacia a paciente"],
["A2-11","@productos:4","@bodegas:1","hoy-2",-3,32,"DESPACHO","L104","SISTEMA","ADMISIÓN DE SILVIA MONTENEGRO DÍAZ","Despacho de farmacia a paciente"],
["A2-12","@productos:15","@bodegas:1","hoy-1",-2,20,"DESPACHO","L115","SISTEMA","ADMISIÓN DE SILVIA MONTENEGRO DÍAZ","Despacho de farmacia a paciente"],
["A2-13","@productos:8","@bodegas:1","hoy-2",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE SILVIA MONTENEGRO DÍAZ","Despacho de farmacia a paciente"],
["A2-14","@productos:5","@bodegas:1","hoy",1,16,"DEVOLUCIÓN","L105","SISTEMA","ADMISIÓN DE SILVIA MONTENEGRO DÍAZ","Devolución de farmacia"],
["A3-7","@productos:2","@bodegas:1","hoy-1",-3,14,"DESPACHO","L102","SISTEMA","ADMISIÓN DE ESTEBAN QUIROA MÉNDEZ","Despacho de farmacia a paciente"],
["A3-8","@productos:5","@bodegas:1","hoy-1",-4,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE ESTEBAN QUIROA MÉNDEZ","Despacho de farmacia a paciente"],
["A3-9","@productos:4","@bodegas:1","hoy-1",-3,32,"DESPACHO","L104","SISTEMA","ADMISIÓN DE ESTEBAN QUIROA MÉNDEZ","Despacho de farmacia a paciente"],
["A3-10","@productos:12","@bodegas:1","hoy-1",-2,12,"DESPACHO","L112","SISTEMA","ADMISIÓN DE ESTEBAN QUIROA MÉNDEZ","Despacho de farmacia a paciente"],
["A3-11","@productos:8","@bodegas:1","hoy-1",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE ESTEBAN QUIROA MÉNDEZ","Despacho de farmacia a paciente"],
["A4-9","@productos:2","@bodegas:1","hoy-2",-3,14,"DESPACHO","L102","SISTEMA","ADMISIÓN DE DIEGO PALENCIA ROSAS","Despacho de farmacia a paciente"],
["A4-10","@productos:5","@bodegas:1","hoy-1",-4,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE DIEGO PALENCIA ROSAS","Despacho de farmacia a paciente"],
["A4-11","@productos:4","@bodegas:1","hoy-2",-3,32,"DESPACHO","L104","SISTEMA","ADMISIÓN DE DIEGO PALENCIA ROSAS","Despacho de farmacia a paciente"],
["A4-12","@productos:11","@bodegas:1","hoy-1",-2,14,"DESPACHO","L111","SISTEMA","ADMISIÓN DE DIEGO PALENCIA ROSAS","Despacho de farmacia a paciente"],
["A4-13","@productos:8","@bodegas:1","hoy-2",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE DIEGO PALENCIA ROSAS","Despacho de farmacia a paciente"],
["A5-17","@productos:2","@bodegas:1","hoy-4",-3,14,"DESPACHO","L102","SISTEMA","ADMISIÓN DE MARGARITA SOLARES VEGA","Despacho de farmacia a paciente"],
["A5-18","@productos:5","@bodegas:1","hoy-3",-4,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE MARGARITA SOLARES VEGA","Despacho de farmacia a paciente"],
["A5-19","@productos:4","@bodegas:1","hoy-2",-3,32,"DESPACHO","L104","SISTEMA","ADMISIÓN DE MARGARITA SOLARES VEGA","Despacho de farmacia a paciente"],
["A5-20","@productos:13","@bodegas:1","hoy-1",-2,22,"DESPACHO","L113","SISTEMA","ADMISIÓN DE MARGARITA SOLARES VEGA","Despacho de farmacia a paciente"],
["A5-21","@productos:8","@bodegas:1","hoy-4",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE MARGARITA SOLARES VEGA","Despacho de farmacia a paciente"],
["A5-22","@productos:5","@bodegas:1","hoy",1,16,"DEVOLUCIÓN","L105","SISTEMA","ADMISIÓN DE MARGARITA SOLARES VEGA","Devolución de farmacia"],
["A6-6","@productos:2","@bodegas:1","hoy",-2,14,"DESPACHO","L102","SISTEMA","ADMISIÓN DE FERNANDO IBARRA LEMUS","Despacho de farmacia a paciente"],
["A6-7","@productos:5","@bodegas:1","hoy",-2,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE FERNANDO IBARRA LEMUS","Despacho de farmacia a paciente"],
["A6-8","@productos:4","@bodegas:1","hoy",-2,32,"DESPACHO","L104","SISTEMA","ADMISIÓN DE FERNANDO IBARRA LEMUS","Despacho de farmacia a paciente"],
["A6-9","@productos:12","@bodegas:1","hoy",-2,12,"DESPACHO","L112","SISTEMA","ADMISIÓN DE FERNANDO IBARRA LEMUS","Despacho de farmacia a paciente"],
["A6-10","@productos:8","@bodegas:1","hoy",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE FERNANDO IBARRA LEMUS","Despacho de farmacia a paciente"],
["A7-6","@productos:2","@bodegas:1","hoy",-2,14,"DESPACHO","L102","SISTEMA","ADMISIÓN DE GABRIELA TELLO ARREAGA","Despacho de farmacia a paciente"],
["A7-7","@productos:5","@bodegas:1","hoy",-2,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE GABRIELA TELLO ARREAGA","Despacho de farmacia a paciente"],
["A7-8","@productos:4","@bodegas:1","hoy",-2,32,"DESPACHO","L104","SISTEMA","ADMISIÓN DE GABRIELA TELLO ARREAGA","Despacho de farmacia a paciente"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'inventario_movimientos', 'producto_id,bodega_id,fecha,cantidad,costo_unitario,origen,lote,usuario,documento_fisico,observaciones', $j$[
["A7-9","@productos:15","@bodegas:1","hoy",-2,20,"DESPACHO","L115","SISTEMA","ADMISIÓN DE GABRIELA TELLO ARREAGA","Despacho de farmacia a paciente"],
["A7-10","@productos:8","@bodegas:1","hoy",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE GABRIELA TELLO ARREAGA","Despacho de farmacia a paciente"],
["A8-4","@productos:2","@bodegas:1","hoy",-2,14,"DESPACHO","L102","SISTEMA","ADMISIÓN DE MANUEL ORDÓÑEZ PINTO","Despacho de farmacia a paciente"],
["A8-5","@productos:5","@bodegas:1","hoy",-2,16,"DESPACHO","L105","SISTEMA","ADMISIÓN DE MANUEL ORDÓÑEZ PINTO","Despacho de farmacia a paciente"],
["A8-6","@productos:4","@bodegas:1","hoy",-2,32,"DESPACHO","L104","SISTEMA","ADMISIÓN DE MANUEL ORDÓÑEZ PINTO","Despacho de farmacia a paciente"],
["A8-7","@productos:9","@bodegas:1","hoy",-2,7,"DESPACHO","L109","SISTEMA","ADMISIÓN DE MANUEL ORDÓÑEZ PINTO","Despacho de farmacia a paciente"],
["A8-8","@productos:8","@bodegas:1","hoy",-1,9,"DESPACHO","L108","SISTEMA","ADMISIÓN DE MANUEL ORDÓÑEZ PINTO","Despacho de farmacia a paciente"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_admisiones', 'paciente_id,tipo,fecha_ingreso,medico_id,cama_id,diagnostico_ingreso,aseguradora_id,poliza_seguro,estado,fecha_egreso,diagnostico_egreso,tipo_egreso,paquete_id', $j$[
["D1","@hos_pacientes:17","EMERGENCIA","hoy-228 07:30","@hos_medicos:7","@hos_camas:7","NEUMONÍA GRAVE","@hos_aseguradoras:5","POL-51017","EGRESADA","hoy-224 10:00","NEUMONÍA, NO ESPECIFICADA","DEFUNCIÓN",null],
["D2","@hos_pacientes:18","HOSPITALIZACIÓN","hoy-199 09:20","@hos_medicos:7","@hos_camas:7","INFARTO AGUDO DE MIOCARDIO","@hos_aseguradoras:6","POL-61018","EGRESADA","hoy-198 16:45","INFARTO AGUDO DE MIOCARDIO","DEFUNCIÓN",null],
["D3","@hos_pacientes:19","EMERGENCIA","hoy-170 11:40","@hos_medicos:1","@hos_camas:2","INSUFICIENCIA CARDÍACA DESCOMPENSADA",null,null,"EGRESADA","hoy-165 13:15","INSUFICIENCIA CARDÍACA DESCOMPENSADA","DEFUNCIÓN",null],
["O1","@hos_pacientes:9","HOSPITALIZACIÓN","hoy-160 07:30","@hos_medicos:4","@hos_camas:5","TRABAJO DE PARTO A TÉRMINO","@hos_aseguradoras:8","POL-81009","EGRESADA","hoy-158 10:00","PARTO ÚNICO ESPONTÁNEO","ALTA MÉDICA",null],
["D4","@hos_pacientes:20","EMERGENCIA","hoy-139 14:20","@hos_medicos:7","@hos_camas:7","EVENTO CEREBROVASCULAR HEMORRÁGICO",null,null,"EGRESADA","hoy-133 15:40","EVENTO CEREBROVASCULAR HEMORRÁGICO","DEFUNCIÓN",null],
["S1","@hos_pacientes:1","HOSPITALIZACIÓN","hoy-132 07:30","@hos_medicos:2","@hos_camas:1","APENDICITIS AGUDA","@hos_aseguradoras:1","POL-11001","EGRESADA","hoy-129 10:00","APENDICITIS AGUDA","ALTA MÉDICA",null],
["O2","@hos_pacientes:10","HOSPITALIZACIÓN","hoy-110 09:15","@hos_medicos:4","@hos_camas:4","TRABAJO DE PARTO A TÉRMINO","@hos_aseguradoras:1","POL-11010","EGRESADA","hoy-108 11:30","PARTO ÚNICO ESPONTÁNEO","ALTA MÉDICA",null],
["D5","@hos_pacientes:21","HOSPITALIZACIÓN","hoy-106 09:20","@hos_medicos:8","@hos_camas:8","HEMORRAGIA DIGESTIVA SUPERIOR",null,null,"EGRESADA","hoy-105 16:45","HEMORRAGIA DIGESTIVA SUPERIOR","DEFUNCIÓN",null],
["S2","@hos_pacientes:2","HOSPITALIZACIÓN","hoy-97 09:15","@hos_medicos:2","@hos_camas:2","COLELITIASIS SINTOMÁTICA","@hos_aseguradoras:2","POL-21002","EGRESADA","hoy-94 11:30","COLELITIASIS SINTOMÁTICA","ALTA MÉDICA",null],
["D6","@hos_pacientes:22","EMERGENCIA","hoy-75 18:30","@hos_medicos:7","@hos_camas:7","SEPSIS DE FOCO URINARIO","@hos_aseguradoras:7","POL-71022","EGRESADA","hoy-70 11:30","SEPSIS DE FOCO URINARIO","DEFUNCIÓN",null],
["S3","@hos_pacientes:3","HOSPITALIZACIÓN","hoy-66 11:40","@hos_medicos:2","@hos_camas:1","HERNIA INGUINAL DERECHA","@hos_aseguradoras:3","POL-31003","EGRESADA","hoy-64 13:15","HERNIA INGUINAL DERECHA","ALTA MÉDICA",null],
["O3","@hos_pacientes:11","HOSPITALIZACIÓN","hoy-50 11:40","@hos_medicos:4","@hos_camas:5","TRABAJO DE PARTO A TÉRMINO",null,null,"EGRESADA","hoy-48 13:15","PARTO ÚNICO ESPONTÁNEO","ALTA MÉDICA",null],
["D7","@hos_pacientes:23","EMERGENCIA","hoy-46 20:10","@hos_medicos:1","@hos_camas:3","CIRROSIS HEPÁTICA DESCOMPENSADA",null,null,"EGRESADA","hoy-42 13:15","CIRROSIS HEPÁTICA DESCOMPENSADA","DEFUNCIÓN",null],
["S4","@hos_pacientes:4","HOSPITALIZACIÓN","hoy-40 14:20","@hos_medicos:5","@hos_camas:6","FRACTURA DE CÚBITO Y RADIO","@hos_aseguradoras:4","POL-41004","EGRESADA","hoy-36 15:40","FRACTURA DE CÚBITO Y RADIO","ALTA MÉDICA",null],
["S5","@hos_pacientes:5","HOSPITALIZACIÓN","hoy-22 10:40","@hos_medicos:5","@hos_camas:1","FRACTURA DE CADERA IZQUIERDA","@hos_aseguradoras:5","POL-51005","EGRESADA","hoy-17 10:00","FRACTURA DE CADERA IZQUIERDA","ALTA MÉDICA",null],
["O4","@hos_pacientes:12","HOSPITALIZACIÓN","hoy-20 14:20","@hos_medicos:4","@hos_camas:4","EMBARAZO DE TÉRMINO CON INDICACIÓN DE CESÁREA","@hos_aseguradoras:2","POL-21012","EGRESADA","hoy-17 15:40","PARTO POR CESÁREA","ALTA MÉDICA",null],
["O5","@hos_pacientes:13","HOSPITALIZACIÓN","hoy-16 16:05","@hos_medicos:4","@hos_camas:5","TRABAJO DE PARTO A TÉRMINO",null,null,"EGRESADA","hoy-14 10:00","PARTO ÚNICO ESPONTÁNEO","ALTA MÉDICA",null],
["S6","@hos_pacientes:6","HOSPITALIZACIÓN","hoy-16 18:30","@hos_medicos:2","@hos_camas:2","COLECISTITIS AGUDA","@hos_aseguradoras:6","POL-61006","EGRESADA","hoy-13 11:30","COLECISTITIS AGUDA","ALTA MÉDICA","@hos_paquetes_qx:COL"],
["D8","@hos_pacientes:24","EMERGENCIA","hoy-13 22:00","@hos_medicos:7","@hos_camas:7","NEUMONÍA ADQUIRIDA EN LA COMUNIDAD",null,null,"EGRESADA","hoy-7 15:40","NEUMONÍA, NO ESPECIFICADA","DEFUNCIÓN",null],
["O6","@hos_pacientes:14","HOSPITALIZACIÓN","hoy-12 18:30","@hos_medicos:4","@hos_camas:4","EMBARAZO DE TÉRMINO CON INDICACIÓN DE CESÁREA","@hos_aseguradoras:3","POL-31014","EGRESADA","hoy-9 11:30","PARTO POR CESÁREA","ALTA MÉDICA",null],
["S7","@hos_pacientes:7","HOSPITALIZACIÓN","hoy-12 11:25","@hos_medicos:4","@hos_camas:1","MIOMATOSIS UTERINA","@hos_aseguradoras:7","POL-71007","EGRESADA","hoy-8 13:15","MIOMATOSIS UTERINA","ALTA MÉDICA",null],
["S8","@hos_pacientes:8","HOSPITALIZACIÓN","hoy-9 07:30","@hos_medicos:2","@hos_camas:3","HERNIA UMBILICAL",null,null,"EGRESADA","hoy-7 15:40","HERNIA UMBILICAL","ALTA VOLUNTARIA","@hos_paquetes_qx:UMB"],
["O7","@hos_pacientes:15","HOSPITALIZACIÓN","hoy-8 20:10","@hos_medicos:4","@hos_camas:5","TRABAJO DE PARTO A TÉRMINO","@hos_aseguradoras:4","POL-41015","EGRESADA","hoy-6 13:15","PARTO ÚNICO ESPONTÁNEO","ALTA MÉDICA",null],
["O8","@hos_pacientes:16","HOSPITALIZACIÓN","hoy-3 08:15","@hos_medicos:4","@hos_camas:4","EMBARAZO DE TÉRMINO CON INDICACIÓN DE CESÁREA",null,null,"EGRESADA","hoy-1 15:40","PARTO POR CESÁREA","ALTA MÉDICA",null]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_admisiones', 'paciente_id,tipo,fecha_ingreso,medico_id,cama_id,diagnostico_ingreso,aseguradora_id,poliza_seguro,estado', $j$[
["A5","@hos_pacientes:5","HOSPITALIZACIÓN","hoy-4 07:10","@hos_medicos:7","@hos_camas:7","TROMBOEMBOLIA PULMONAR","@hos_aseguradoras:5","POL-51005","ABIERTA"],
["A1","@hos_pacientes:1","HOSPITALIZACIÓN","hoy-3 09:15","@hos_medicos:1","@hos_camas:1","DIABETES MELLITUS DESCOMPENSADA","@hos_aseguradoras:1","POL-11001","ABIERTA"],
["A2","@hos_pacientes:2","HOSPITALIZACIÓN","hoy-2 09:15","@hos_medicos:2","@hos_camas:2","PANCREATITIS AGUDA LEVE","@hos_aseguradoras:2","POL-21002","ABIERTA"],
["A4","@hos_pacientes:4","HOSPITALIZACIÓN","hoy-2 19:50","@hos_medicos:3","@hos_camas:6","CRISIS ASMÁTICA","@hos_aseguradoras:4","POL-41004","ABIERTA"],
["A3","@hos_pacientes:3","HOSPITALIZACIÓN","hoy-1 11:40","@hos_medicos:1","@hos_camas:3","NEUMONÍA BASAL DERECHA","@hos_aseguradoras:3","POL-31003","ABIERTA"],
["A6","@hos_pacientes:6","EMERGENCIA","ahora-300m","@hos_medicos:8","@hos_camas:8","TRAUMATISMO CRANEOENCEFÁLICO LEVE",null,null,"ABIERTA"],
["A7","@hos_pacientes:7","EMERGENCIA","ahora-180m","@hos_medicos:8",null,"DOLOR ABDOMINAL EN ESTUDIO",null,null,"ABIERTA"],
["A8","@hos_pacientes:8","CIRUGÍA AMBULATORIA","ahora-240m","@hos_medicos:2",null,"LIPOMA DORSAL",null,null,"ABIERTA"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_honorarios', 'medico_id,desde,hasta,bruto,participacion_hospital,retencion_isr,liquido,estado,referencia_pago', $j$[
["ANT1","@hos_medicos:1","hoy-230","hoy-31",3600,720,144,2736,"PAGADA","TRF-2001"],
["ANT2","@hos_medicos:2","hoy-230","hoy-31",22000,3300,935,17765,"PAGADA","TRF-2002"],
["ANT3","@hos_medicos:3","hoy-230","hoy-31",3600,720,144,2736,"PAGADA","TRF-2003"],
["ANT4","@hos_medicos:4","hoy-230","hoy-31",12000,1800,510,9690,"PAGADA","TRF-2004"],
["ANT5","@hos_medicos:5","hoy-230","hoy-31",11000,1650,654.5,8695.5,"PAGADA","TRF-2005"],
["ANT6","@hos_medicos:6","hoy-230","hoy-31",13200,1320,594,11286,"PAGADA","TRF-2006"],
["ANT7","@hos_medicos:7","hoy-230","hoy-31",11200,2240,448,8512,"PAGADA","TRF-2007"],
["ANT8","@hos_medicos:8","hoy-230","hoy-31",2900,725,108.75,2066.25,"PAGADA","TRF-2008"],
["MES1","@hos_medicos:1","hoy-30","hoy-5",1300,260,52,988,"PAGADA","TRF-2101"],
["MES2","@hos_medicos:2","hoy-30","hoy-5",13800,2070,586.5,11143.5,"PAGADA","TRF-2102"],
["MES3","@hos_medicos:3","hoy-30","hoy-5",4800,960,192,3648,"PAGADA","TRF-2103"]
]$j$);
select pg_temp.sd_cargar('HOSPITAL', 'hos_honorarios', 'medico_id,desde,hasta,bruto,participacion_hospital,retencion_isr,liquido,estado', $j$[
["MES4","@hos_medicos:4","hoy-30","hoy-5",30800,4620,1309,24871,"CALCULADA"],
["MES5","@hos_medicos:5","hoy-30","hoy-5",11000,1650,654.5,8695.5,"CALCULADA"],
["MES6","@hos_medicos:6","hoy-30","hoy-5",19040,1904,856.8,16279.2,"CALCULADA"],
["MES7","@hos_medicos:7","hoy-30","hoy-5",4200,840,168,3192,"CALCULADA"],
["MES8","@hos_medicos:8","hoy-30","hoy-5",1500,375,56.25,1068.75,"CALCULADA"]
]$j$);
commit;
select orden, resultado, detalle from (
  select 1 as orden, 'Hospital: parte 1 de 5' as resultado, case when count(*) = 0 then 'Sin problemas' else count(*) || ' filas no entraron: copia esta tabla y envíala' end as detalle from public.salud_demo_avisos where script = '637 parte 1'
  union all (select 2, 'PROBLEMA · ' || tabla || ' ' || clave, detalle from public.salud_demo_avisos where script = '637 parte 1' order by id limit 40)
  union all (select 3, tabla, count(*) || ' registros' from public.salud_demo where tabla <> 'parte' group by tabla)) x order by orden, resultado;
