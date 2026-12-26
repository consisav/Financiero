-- 638 · Clínicas médicas: datos de EJEMPLO para la empresa 1-01 (organización 1, localidad 1). PARTE 1 DE 3.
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
  -- Documentos de ingreso (script 641) de esas cuentas: los firmados están protegidos; se suspende solo para quitarlos.
  if to_regclass('public.hos_documentos') is not null and exists (select 1 from sd_borrar where tabla = 'hos_admisiones') then
    execute 'alter table public.hos_documentos disable trigger hos_documentos_proteger';
    execute 'delete from public.hos_documentos x using sd_borrar b where b.tabla = ''hos_admisiones'' and b.id = x.admision_id';
    execute 'alter table public.hos_documentos enable trigger hos_documentos_proteger';
  end if;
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

select pg_temp.sd_parte('638', 1, 3);
select pg_temp.sd_base('hos_asegurar_catalogos');
select pg_temp.sd_base('med_asegurar_catalogos');
select pg_temp.sd_base('cli_asegurar_catalogos');
select pg_temp.sd_limpiar('CLINICA');
select pg_temp.sd_cargar('CATALOGO', 'hos_medicos', 'codigo,nombre,colegiado,especialidad_id,nit,telefono,correo,tipo,pct_hospital,retencion_isr_pct,activo', $j$[
["1","+","DRA. ELENA MORALES PAZ","DEMO-11","@@hos_especialidades:2","900001-1","0000-0111","medico1@ejemplo.test","STAFF",20,5,true],
["2","+","DR. RICARDO FUENTES SOLÍS","DEMO-12","@@hos_especialidades:3","900002-2","0000-0112","medico2@ejemplo.test","EXTERNO",15,5,true],
["3","+","DRA. LUCÍA HERRERA CIFUENTES","DEMO-13","@@hos_especialidades:4","900003-3","0000-0113","medico3@ejemplo.test","STAFF",20,5,true],
["4","+","DRA. PATRICIA ALDANA RÍOS","DEMO-14","@@hos_especialidades:5","900004-4","0000-0114","medico4@ejemplo.test","EXTERNO",15,5,true],
["5","+","DR. ANDRÉS BARRIOS LEAL","DEMO-15","@@hos_especialidades:6","900005-5","0000-0115","medico5@ejemplo.test","STAFF",15,7,true],
["6","+","DR. HÉCTOR SANDOVAL PRADO","DEMO-16","@@hos_especialidades:8","900006-6","0000-0116","medico6@ejemplo.test","EXTERNO",10,5,true],
["7","+","DRA. MÓNICA ESTRADA VELA","DEMO-17","@@hos_especialidades:9","900007-7","0000-0117","medico7@ejemplo.test","STAFF",20,5,true],
["8","+","DR. JULIO CÁRCAMO REYES","DEMO-18","@@hos_especialidades:10","900008-8","0000-0118","medico8@ejemplo.test","RESIDENTE",25,5,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'hos_aseguradoras', 'codigo,nombre,nit,telefono,contacto,correo,dias_credito,deducible,coaseguro_pct,activo', $j$[
["1","+","SEGUROS EL ROBLE",null,"2420-3333","SERVICIO AL CLIENTE","scliente@elroble.com",30,500,20,true],
["2","+","SEGUROS G&T",null,"1778","SERVICIO AL CLIENTE",null,45,1000,20,true],
["3","+","ASEGURADORA GENERAL",null,"2210-7474","SERVICIO AL CLIENTE",null,30,750,15,true],
["4","+","MAPFRE SEGUROS GUATEMALA",null,"2375-5000","SERVICIO AL CLIENTE",null,30,500,10,true],
["5","+","BUPA GUATEMALA",null,"2300-8000","SERVICIO AL CLIENTE",null,60,1500,20,true],
["6","+","ASSA COMPAÑÍA DE SEGUROS",null,"2356-2700","SERVICIO AL CLIENTE",null,30,1000,25,true],
["7","+","PAN-AMERICAN LIFE GUATEMALA",null,null,"SERVICIO AL CLIENTE",null,45,500,15,true],
["8","+","SEGUROS UNIVERSALES",null,null,"SERVICIO AL CLIENTE",null,30,750,20,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'med_planes', 'aseguradora_id,nombre,deducible,coaseguro_pct,tope_anual,copago_consulta,requiere_preautorizacion,activo', $j$[
["1","@hos_aseguradoras:1","ROBLEMED",500,20,150000,75,true,true],
["2","@hos_aseguradoras:2","VIVAMED",1000,20,200000,100,true,true],
["3","@hos_aseguradoras:3","MEDIFLEX",750,15,250000,125,true,true],
["4","@hos_aseguradoras:4","MINIGRUPO DE VIDA Y GASTOS MÉDICOS",500,10,300000,50,false,true],
["5","@hos_aseguradoras:5","ESSENTIAL CARE",1500,20,350000,75,true,true],
["6","@hos_aseguradoras:6","METROBLUE",1000,25,400000,100,true,true],
["7","@hos_aseguradoras:7","GASTOS MÉDICOS INDIVIDUAL",500,15,450000,125,true,true],
["8","@hos_aseguradoras:8","GASTOS MÉDICOS COLECTIVO",750,20,500000,50,false,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'med_convenios', 'empresa,contacto,descuento_pct,dias_credito,nit,telefono,vigente_hasta,activo', $j$[
["1","CERVECERÍA CENTRO AMERICANA, S.A.","RECURSOS HUMANOS",10,30,null,null,"hoy+120",true],
["2","GRUPO PANTALEON","RECURSOS HUMANOS",12,30,null,null,"hoy+150",true],
["3","CEMENTOS PROGRESO","RECURSOS HUMANOS",8,45,null,null,"hoy+180",true],
["4","COOPERATIVAS MICOOPE","GERENCIA",15,30,null,"2419-2020","hoy+210",true],
["5","UNIVERSIDAD DEL VALLE DE GUATEMALA","ADMINISTRACIÓN",10,15,null,null,"hoy+240",true],
["6","EMPRESA ELÉCTRICA DE GUATEMALA, S.A.","RECURSOS HUMANOS",7,30,null,null,"hoy+270",true],
["7","POLLO CAMPERO","BIENESTAR LABORAL",12,45,null,null,"hoy+300",true],
["8","TIGO GUATEMALA","RECURSOS HUMANOS",10,30,null,null,"hoy+330",true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'med_referentes', 'nombre,especialidad,comision_pct,colegiado,telefono,activo', $j$[
["1","DR. SAMUEL ORTEGA RUIZ","MEDICINA GENERAL",5,"DEMO-R1","0000-0411",true],
["2","DRA. INGRID MALDONADO","PEDIATRÍA",5,"DEMO-R2","0000-0412",true],
["3","DR. CÉSAR AUGUSTO LIMA","CARDIOLOGÍA",7,"DEMO-R3","0000-0413",true],
["4","DRA. REGINA TOLEDO","GINECOLOGÍA",6,"DEMO-R4","0000-0414",true],
["5","DR. PABLO ZEPEDA","TRAUMATOLOGÍA",5,"DEMO-R5","0000-0415",true],
["6","DRA. NOEMÍ FLORES","MEDICINA INTERNA",6,"DEMO-R6","0000-0416",true],
["7","DR. EDGAR SAGASTUME","CIRUGÍA GENERAL",8,"DEMO-R7","0000-0417",true],
["8","DRA. CLARA MONZÓN","MEDICINA FAMILIAR",5,"DEMO-R8","0000-0418",true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'hos_pacientes', 'nombres,apellidos,dpi,fecha_nacimiento,genero,telefono,correo,direccion,tipo_sangre,alergias,contacto_emergencia,telefono_emergencia,aseguradora_id,poliza_seguro,estado', $j$[
["1","ROBERTO","CASTAÑEDA LUNA","DEMO-0001","1971-04-18","M","0000-1101","paciente1@ejemplo.test","ZONA 10, CIUDAD DE GUATEMALA","O+","Penicilina","FAMILIAR DE ROBERTO","0000-2101","@hos_aseguradoras:1","POL-11001","ACTIVO"],
["2","SILVIA","MONTENEGRO DÍAZ","DEMO-0002","1984-09-02","F","0000-1102","paciente2@ejemplo.test","ZONA 11, CIUDAD DE GUATEMALA","A+",null,"FAMILIAR DE SILVIA","0000-2102","@hos_aseguradoras:2","POL-21002","ACTIVO"],
["3","ESTEBAN","QUIROA MÉNDEZ","DEMO-0003","1962-12-11","M","0000-1103","paciente3@ejemplo.test","ZONA 15, CIUDAD DE GUATEMALA","B+",null,"FAMILIAR DE ESTEBAN","0000-2103","@hos_aseguradoras:3","POL-31003","ACTIVO"],
["4","DIEGO","PALENCIA ROSAS","DEMO-0004","2015-06-25","M","0000-1104","paciente4@ejemplo.test","MIXCO, GUATEMALA","O+",null,"FAMILIAR DE DIEGO","0000-2104","@hos_aseguradoras:4","POL-41004","ACTIVO"],
["5","MARGARITA","SOLARES VEGA","DEMO-0005","1955-02-07","F","0000-1105","paciente5@ejemplo.test","VILLA NUEVA, GUATEMALA","A-","Sulfas","FAMILIAR DE MARGARITA","0000-2105","@hos_aseguradoras:5","POL-51005","ACTIVO"],
["6","FERNANDO","IBARRA LEMUS","DEMO-0006","1990-08-14","M","0000-1106","paciente6@ejemplo.test","SAN MIGUEL PETAPA, GUATEMALA","O+",null,"FAMILIAR DE FERNANDO","0000-2106","@hos_aseguradoras:6","POL-61006","ACTIVO"],
["7","GABRIELA","TELLO ARREAGA","DEMO-0007","1978-11-30","F","0000-1107","paciente7@ejemplo.test","SANTA CATARINA PINULA, GUATEMALA","AB+",null,"FAMILIAR DE GABRIELA","0000-2107","@hos_aseguradoras:7","POL-71007","ACTIVO"],
["8","MANUEL","ORDÓÑEZ PINTO","DEMO-0008","1968-03-21","M","0000-1108","paciente8@ejemplo.test","ANTIGUA GUATEMALA, SACATEPÉQUEZ","O-","Yodo","FAMILIAR DE MANUEL","0000-2108",null,null,"ACTIVO"],
["9","ANDREA","VALENZUELA CHACÓN","DEMO-0009","1995-05-09","F","0000-1109","paciente9@ejemplo.test","CHIMALTENANGO, CHIMALTENANGO","O+",null,"FAMILIAR DE ANDREA","0000-2109","@hos_aseguradoras:8","POL-81009","ACTIVO"],
["10","KARLA","JUÁREZ BONILLA","DEMO-0010","1992-10-17","F","0000-1110","paciente10@ejemplo.test","ESCUINTLA, ESCUINTLA","A+",null,"FAMILIAR DE KARLA","0000-2110","@hos_aseguradoras:1","POL-11010","ACTIVO"],
["11","PAOLA","ESCOBAR TRUJILLO","DEMO-0011","1999-01-28","F","0000-1111","paciente11@ejemplo.test","QUETZALTENANGO, QUETZALTENANGO","B+",null,"FAMILIAR DE PAOLA","0000-2111",null,null,"ACTIVO"],
["12","LORENA","MAZARIEGOS CRUZ","DEMO-0012","1988-07-06","F","0000-1112","paciente12@ejemplo.test","ZONA 1, CIUDAD DE GUATEMALA","O+","Látex","FAMILIAR DE LORENA","0000-2112","@hos_aseguradoras:2","POL-21012","ACTIVO"],
["13","BRENDA","SANTIZO GIRÓN","DEMO-0013","1997-03-15","F","0000-1113","paciente13@ejemplo.test","ZONA 10, CIUDAD DE GUATEMALA","A+",null,"FAMILIAR DE BRENDA","0000-2113",null,null,"ACTIVO"],
["14","DANIELA","ARGUETA MUÑOZ","DEMO-0014","1991-12-22","F","0000-1114","paciente14@ejemplo.test","ZONA 11, CIUDAD DE GUATEMALA","O-",null,"FAMILIAR DE DANIELA","0000-2114","@hos_aseguradoras:3","POL-31014","ACTIVO"],
["15","MÓNICA","RECINOS PÉREZ","DEMO-0015","1985-06-03","F","0000-1115","paciente15@ejemplo.test","ZONA 15, CIUDAD DE GUATEMALA","B-",null,"FAMILIAR DE MÓNICA","0000-2115","@hos_aseguradoras:4","POL-41015","ACTIVO"],
["16","XIMENA","LEMUS CORADO","DEMO-0016","2000-09-19","F","0000-1116","paciente16@ejemplo.test","MIXCO, GUATEMALA","O+",null,"FAMILIAR DE XIMENA","0000-2116",null,null,"ACTIVO"],
["17","ARTURO","BARILLAS NOVA","DEMO-0017","1941-01-12","M","0000-1117","paciente17@ejemplo.test","VILLA NUEVA, GUATEMALA","A+",null,"FAMILIAR DE ARTURO","0000-2117","@hos_aseguradoras:5","POL-51017","FALLECIDO"],
["18","ESPERANZA","CARRILLO DUARTE","DEMO-0018","1938-08-08","F","0000-1118","paciente18@ejemplo.test","SAN MIGUEL PETAPA, GUATEMALA","O+",null,"FAMILIAR DE ESPERANZA","0000-2118","@hos_aseguradoras:6","POL-61018","FALLECIDO"],
["19","TOMÁS","GALINDO SERRA","DEMO-0019","1949-05-24","M","0000-1119","paciente19@ejemplo.test","SANTA CATARINA PINULA, GUATEMALA","O+",null,"FAMILIAR DE TOMÁS","0000-2119",null,null,"FALLECIDO"],
["20","MERCEDES","PORRAS LEIVA","DEMO-0020","1944-10-02","F","0000-1120","paciente20@ejemplo.test","ANTIGUA GUATEMALA, SACATEPÉQUEZ","B+","Penicilina","FAMILIAR DE MERCEDES","0000-2120",null,null,"FALLECIDO"],
["21","VÍCTOR","ALVARADO PINEDA","DEMO-0021","1952-07-29","M","0000-1121","paciente21@ejemplo.test","CHIMALTENANGO, CHIMALTENANGO","A+",null,"FAMILIAR DE VÍCTOR","0000-2121",null,null,"FALLECIDO"],
["22","ROSARIO","CHINCHILLA OLIVA","DEMO-0022","1946-04-04","F","0000-1122","paciente22@ejemplo.test","ESCUINTLA, ESCUINTLA","O+",null,"FAMILIAR DE ROSARIO","0000-2122","@hos_aseguradoras:7","POL-71022","FALLECIDO"],
["23","ÁLVARO","MEJÍA CORDERO","DEMO-0023","1958-11-16","M","0000-1123","paciente23@ejemplo.test","QUETZALTENANGO, QUETZALTENANGO","AB-",null,"FAMILIAR DE ÁLVARO","0000-2123",null,null,"FALLECIDO"],
["24","CONSUELO","RIVAS LETONA","DEMO-0024","1936-02-27","F","0000-1124","paciente24@ejemplo.test","ZONA 1, CIUDAD DE GUATEMALA","O+",null,"FAMILIAR DE CONSUELO","0000-2124",null,null,"FALLECIDO"]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'hos_pacientes', 'nombres,apellidos,dpi,fecha_nacimiento,genero,telefono,direccion,tipo_sangre,contacto_emergencia,telefono_emergencia,estado', $j$[
["RN1","VALENTINA","VALENZUELA CHACÓN","DEMO-RN1","hoy-160","F","0000-1109","CHIMALTENANGO, CHIMALTENANGO","O+","ANDREA VALENZUELA CHACÓN","0000-1109","ACTIVO"],
["RN2","MATEO","JUÁREZ BONILLA","DEMO-RN2","hoy-110","M","0000-1110","ESCUINTLA, ESCUINTLA","O+","KARLA JUÁREZ BONILLA","0000-1110","ACTIVO"],
["RN3","SOFÍA","ESCOBAR TRUJILLO","DEMO-RN3","hoy-50","F","0000-1111","QUETZALTENANGO, QUETZALTENANGO","O+","PAOLA ESCOBAR TRUJILLO","0000-1111","ACTIVO"],
["RN4","EMILIANO","MAZARIEGOS CRUZ","DEMO-RN4","hoy-20","M","0000-1112","ZONA 1, CIUDAD DE GUATEMALA","O+","LORENA MAZARIEGOS CRUZ","0000-1112","ACTIVO"],
["RN5","ISABELLA","SANTIZO GIRÓN","DEMO-RN5","hoy-16","F","0000-1113","ZONA 10, CIUDAD DE GUATEMALA","O+","BRENDA SANTIZO GIRÓN","0000-1113","ACTIVO"],
["RN6","THIAGO","ARGUETA MUÑOZ","DEMO-RN6","hoy-12","M","0000-1114","ZONA 11, CIUDAD DE GUATEMALA","O+","DANIELA ARGUETA MUÑOZ","0000-1114","ACTIVO"],
["RN7","CAMILA","RECINOS PÉREZ","DEMO-RN7","hoy-8","F","0000-1115","ZONA 15, CIUDAD DE GUATEMALA","O+","MÓNICA RECINOS PÉREZ","0000-1115","ACTIVO"],
["RN8","LUCIANO","LEMUS CORADO","DEMO-RN8","hoy-3","M","0000-1116","MIXCO, GUATEMALA","O+","XIMENA LEMUS CORADO","0000-1116","ACTIVO"]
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
select pg_temp.sd_cargar('CATALOGO', 'cli_consultorios', 'codigo,nombre,sede,especialidad_id,equipo,activo', $j$[
["1","+","CLÍNICA DE MEDICINA INTERNA","ZONA 10, CIUDAD DE GUATEMALA","@@hos_especialidades:2","Balanza, tensiómetro y electrocardiógrafo",true],
["2","+","CLÍNICA DE CIRUGÍA","ZONA 10, CIUDAD DE GUATEMALA","@@hos_especialidades:3","Camilla, lámpara y equipo de curación",true],
["3","+","CLÍNICA DE PEDIATRÍA","ZONA 10, CIUDAD DE GUATEMALA","@@hos_especialidades:4","Infantómetro, balanza pediátrica y nebulizador",true],
["4","+","CLÍNICA DE GINECOLOGÍA","ZONA 10, CIUDAD DE GUATEMALA","@@hos_especialidades:5","Mesa ginecológica, ultrasonido y colposcopio",true],
["5","+","CLÍNICA DE TRAUMATOLOGÍA","ZONA 10, CIUDAD DE GUATEMALA","@@hos_especialidades:6","Negatoscopio, sierra de yeso y vendajes",true],
["6","+","CLÍNICA DEL DOLOR","ZONA 11, CIUDAD DE GUATEMALA","@@hos_especialidades:8","Ultrasonido para infiltraciones",true],
["7","+","CLÍNICA RESPIRATORIA","ZONA 11, CIUDAD DE GUATEMALA","@@hos_especialidades:9","Espirómetro y oxímetro",true],
["8","+","CLÍNICA DE ATENCIÓN GENERAL","ZONA 11, CIUDAD DE GUATEMALA","@@hos_especialidades:10","Equipo de diagnóstico y sutura menor",true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'cli_horarios', 'medico_id,consultorio_id,dia_semana,hora_inicio,hora_fin,duracion_min,activo', $j$[
["1-1","@hos_medicos:1","@cli_consultorios:1",1,"08:00","09:20",40,true],
["1-2","@hos_medicos:1","@cli_consultorios:1",2,"08:00","09:20",40,true],
["1-3","@hos_medicos:1","@cli_consultorios:1",3,"08:00","09:20",40,true],
["1-4","@hos_medicos:1","@cli_consultorios:1",4,"08:00","09:20",40,true],
["1-5","@hos_medicos:1","@cli_consultorios:1",5,"08:00","09:20",40,true],
["2-1","@hos_medicos:2","@cli_consultorios:2",1,"08:00","09:20",40,true],
["2-2","@hos_medicos:2","@cli_consultorios:2",2,"08:00","09:20",40,true],
["2-3","@hos_medicos:2","@cli_consultorios:2",3,"08:00","09:20",40,true],
["2-4","@hos_medicos:2","@cli_consultorios:2",4,"08:00","09:20",40,true],
["2-5","@hos_medicos:2","@cli_consultorios:2",5,"08:00","09:20",40,true],
["3-1","@hos_medicos:3","@cli_consultorios:3",1,"09:30","10:50",40,true],
["3-2","@hos_medicos:3","@cli_consultorios:3",2,"09:30","10:50",40,true],
["3-3","@hos_medicos:3","@cli_consultorios:3",3,"09:30","10:50",40,true],
["3-4","@hos_medicos:3","@cli_consultorios:3",4,"09:30","10:50",40,true],
["3-5","@hos_medicos:3","@cli_consultorios:3",5,"09:30","10:50",40,true],
["4-1","@hos_medicos:4","@cli_consultorios:4",1,"09:30","10:50",40,true],
["4-2","@hos_medicos:4","@cli_consultorios:4",2,"09:30","10:50",40,true],
["4-3","@hos_medicos:4","@cli_consultorios:4",3,"09:30","10:50",40,true],
["4-4","@hos_medicos:4","@cli_consultorios:4",4,"09:30","10:50",40,true],
["4-5","@hos_medicos:4","@cli_consultorios:4",5,"09:30","10:50",40,true],
["5-1","@hos_medicos:5","@cli_consultorios:5",1,"11:00","12:20",40,true],
["5-2","@hos_medicos:5","@cli_consultorios:5",2,"11:00","12:20",40,true],
["5-3","@hos_medicos:5","@cli_consultorios:5",3,"11:00","12:20",40,true],
["5-4","@hos_medicos:5","@cli_consultorios:5",4,"11:00","12:20",40,true],
["5-5","@hos_medicos:5","@cli_consultorios:5",5,"11:00","12:20",40,true],
["6-1","@hos_medicos:6","@cli_consultorios:6",1,"11:00","12:20",40,true],
["6-2","@hos_medicos:6","@cli_consultorios:6",2,"11:00","12:20",40,true],
["6-3","@hos_medicos:6","@cli_consultorios:6",3,"11:00","12:20",40,true],
["6-4","@hos_medicos:6","@cli_consultorios:6",4,"11:00","12:20",40,true],
["6-5","@hos_medicos:6","@cli_consultorios:6",5,"11:00","12:20",40,true],
["7-1","@hos_medicos:7","@cli_consultorios:7",1,"14:00","15:20",40,true],
["7-2","@hos_medicos:7","@cli_consultorios:7",2,"14:00","15:20",40,true],
["7-3","@hos_medicos:7","@cli_consultorios:7",3,"14:00","15:20",40,true],
["7-4","@hos_medicos:7","@cli_consultorios:7",4,"14:00","15:20",40,true],
["7-5","@hos_medicos:7","@cli_consultorios:7",5,"14:00","15:20",40,true],
["8-1","@hos_medicos:8","@cli_consultorios:8",1,"15:30","16:50",40,true],
["8-2","@hos_medicos:8","@cli_consultorios:8",2,"15:30","16:50",40,true],
["8-3","@hos_medicos:8","@cli_consultorios:8",3,"15:30","16:50",40,true],
["8-4","@hos_medicos:8","@cli_consultorios:8",4,"15:30","16:50",40,true],
["8-5","@hos_medicos:8","@cli_consultorios:8",5,"15:30","16:50",40,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'cli_servicios', 'codigo,nombre,tipo,especialidad_id,precio,honorario,activo', $j$[
["1","DM-FISIO","SESIÓN DE FISIOTERAPIA","PROCEDIMIENTO","@@hos_especialidades:6",225,true,true],
["2","DM-BLOQ","INFILTRACIÓN PARA EL DOLOR","PROCEDIMIENTO","@@hos_especialidades:8",700,true,true],
["3","DM-ESPI","ESPIROMETRÍA","PROCEDIMIENTO","@@hos_especialidades:9",380,true,true],
["4","DM-USOB","ULTRASONIDO OBSTÉTRICO","IMAGEN","@@hos_especialidades:5",500,false,true],
["5","DM-PAP","PAPANICOLAOU","LABORATORIO","@@hos_especialidades:5",200,false,true],
["6","DM-YESO","COLOCACIÓN DE YESO","PROCEDIMIENTO","@@hos_especialidades:6",550,true,true],
["7","DM-LAVO","LAVADO DE OÍDO","PROCEDIMIENTO","@@hos_especialidades:10",200,true,true],
["8","DM-CRIO","CRIOTERAPIA DE LESIÓN DE PIEL","PROCEDIMIENTO","@@hos_especialidades:3",450,true,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'cli_tarifas', 'aseguradora_id,servicio_id,precio,copago', $j$[
["1-CEX-02","@hos_aseguradoras:1","@@cli_servicios:CEX-02",385,100],
["1-CEX-03","@hos_aseguradoras:1","@@cli_servicios:CEX-03",130,40],
["1-CEX-01","@hos_aseguradoras:1","@@cli_servicios:CEX-01",215,50],
["2-CEX-02","@hos_aseguradoras:2","@@cli_servicios:CEX-02",390,125],
["2-CEX-03","@hos_aseguradoras:2","@@cli_servicios:CEX-03",130,40],
["2-CEX-01","@hos_aseguradoras:2","@@cli_servicios:CEX-01",215,50],
["3-CEX-02","@hos_aseguradoras:3","@@cli_servicios:CEX-02",395,75],
["3-CEX-03","@hos_aseguradoras:3","@@cli_servicios:CEX-03",130,40],
["3-CEX-01","@hos_aseguradoras:3","@@cli_servicios:CEX-01",215,50],
["4-CEX-02","@hos_aseguradoras:4","@@cli_servicios:CEX-02",400,100],
["4-CEX-03","@hos_aseguradoras:4","@@cli_servicios:CEX-03",130,40],
["4-CEX-01","@hos_aseguradoras:4","@@cli_servicios:CEX-01",215,50],
["5-CEX-02","@hos_aseguradoras:5","@@cli_servicios:CEX-02",405,125],
["5-CEX-03","@hos_aseguradoras:5","@@cli_servicios:CEX-03",130,40],
["5-CEX-01","@hos_aseguradoras:5","@@cli_servicios:CEX-01",215,50],
["6-CEX-02","@hos_aseguradoras:6","@@cli_servicios:CEX-02",410,75],
["6-CEX-03","@hos_aseguradoras:6","@@cli_servicios:CEX-03",130,40],
["6-CEX-01","@hos_aseguradoras:6","@@cli_servicios:CEX-01",215,50],
["7-CEX-02","@hos_aseguradoras:7","@@cli_servicios:CEX-02",415,100],
["7-CEX-03","@hos_aseguradoras:7","@@cli_servicios:CEX-03",130,40],
["7-CEX-01","@hos_aseguradoras:7","@@cli_servicios:CEX-01",215,50],
["8-CEX-02","@hos_aseguradoras:8","@@cli_servicios:CEX-02",420,125],
["8-CEX-03","@hos_aseguradoras:8","@@cli_servicios:CEX-03",130,40],
["8-CEX-01","@hos_aseguradoras:8","@@cli_servicios:CEX-01",215,50]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'cli_paquetes', 'codigo,nombre,servicio_id,sesiones,precio,vigencia_dias,activo', $j$[
["1","+","CURACIONES AVANZADAS","@@cli_servicios:PRO-01",3,390,60,true],
["2","+","NEBULIZACIONES","@@cli_servicios:PRO-03",5,425,60,true],
["3","+","CONTROL PRENATAL","@@cli_servicios:CEX-02",6,2280,270,true],
["4","+","TERAPIA DEL DOLOR","@cli_servicios:2",5,3000,120,true],
["5","+","REHABILITACIÓN FÍSICA","@cli_servicios:1",8,1600,120,true],
["6","+","CONTROL DE DIABETES","@@cli_servicios:CEX-03",4,520,180,true],
["7","+","REHABILITACIÓN PULMONAR","@cli_servicios:3",6,1980,120,true],
["8","+","TRATAMIENTO INYECTABLE","@@cli_servicios:PRO-04",10,320,60,true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'cli_medicamentos', 'nombre,presentacion,concentracion,via,dosis_habitual,activo', $j$[
["1","ACETAMINOFÉN","TABLETA","500 MG","ORAL","1 TABLETA CADA 8 HORAS",true],
["2","IBUPROFENO","TABLETA","400 MG","ORAL","1 TABLETA CADA 8 HORAS",true],
["3","AMOXICILINA","CÁPSULA","500 MG","ORAL","1 CÁPSULA CADA 8 HORAS",true],
["4","LOSARTÁN","TABLETA","50 MG","ORAL","1 TABLETA CADA 24 HORAS",true],
["5","METFORMINA","TABLETA","850 MG","ORAL","1 TABLETA CADA 12 HORAS",true],
["6","ESOMEPRAZOL (ESOVAN)","CÁPSULA","40 MG","ORAL","1 CÁPSULA EN AYUNAS",true],
["7","LORATADINA","TABLETA","10 MG","ORAL","1 TABLETA CADA 24 HORAS",true],
["8","SALBUTAMOL","INHALADOR","100 MCG","INHALADA","2 INHALACIONES CADA 6 HORAS",true],
["9","PRENATALES CON HIERRO","TABLETA","60 MG","ORAL","1 TABLETA CADA 24 HORAS",true],
["10","ATORVASTATINA","TABLETA","20 MG","ORAL","1 TABLETA POR LA NOCHE",true],
["11","AZITROMICINA (DONOZYT)","TABLETA","500 MG","ORAL","1 TABLETA CADA 24 HORAS",true],
["12","FOSFOMICINA (DONOFOSFO)","SOBRE","3 G","ORAL","1 SOBRE DOSIS ÚNICA",true],
["13","GRIPETÍN MULTISÍNTOMAS","TABLETA","325 MG","ORAL","1 TABLETA CADA 8 HORAS",true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'cli_plantillas', 'especialidad_id,nombre,historia,examen_fisico,plan,activo', $j$[
["1","@@hos_especialidades:2","CONTROL DE HIPERTENSIÓN","Paciente en control por hipertensión, sin cefalea ni dolor torácico.","Ruidos cardíacos rítmicos, sin edema.","Continuar tratamiento, dieta baja en sal y control en 30 días.",true],
["2","@@hos_especialidades:3","CONTROL POSOPERATORIO","Paciente en recuperación, dolor leve.","Herida limpia, sin signos de infección.","Curación, retiro de puntos y reposo relativo.",true],
["3","@@hos_especialidades:4","CONTROL DE NIÑO SANO","Alimentación y sueño adecuados.","Activo, hidratado, desarrollo acorde a la edad.","Vacunas según esquema y control mensual.",true],
["4","@@hos_especialidades:5","CONTROL PRENATAL","Movimientos fetales presentes, niega sangrado.","Altura uterina acorde, FCF normal.","Prenatales, laboratorios y control en 4 semanas.",true],
["5","@@hos_especialidades:6","DOLOR ARTICULAR","Dolor que aumenta con la actividad.","Dolor a la movilización, sin inestabilidad.","Antiinflamatorio, hielo y fisioterapia.",true],
["6","@@hos_especialidades:8","LUMBALGIA","Dolor lumbar mecánico sin irradiación.","Contractura paravertebral, Lasègue negativo.","Analgésico, calor local y ejercicios.",true],
["7","@@hos_especialidades:9","INFECCIÓN RESPIRATORIA","Tos y secreción de 3 días.","Murmullo vesicular conservado.","Hidratación, tratamiento sintomático y signos de alarma.",true],
["8","@@hos_especialidades:1","CONSULTA GENERAL","Motivo, inicio y evolución de los síntomas.","Paciente consciente, orientado y estable.","Tratamiento sintomático y control si no mejora.",true]
]$j$);
select pg_temp.sd_cargar('CATALOGO', 'cli_vacunas', 'codigo,nombre,dosis,edad_meses,via,precio,activo', $j$[
["1","DM-V1","VARICELA","1RA",15,"INTRAMUSCULAR",450,true],
["2","DM-V2","VARICELA","2DA",48,"INTRAMUSCULAR",450,true],
["3","DM-V3","HEPATITIS A","1RA",12,"INTRAMUSCULAR",380,true],
["4","DM-V4","HEPATITIS A","2DA",18,"INTRAMUSCULAR",380,true],
["5","DM-V5","MENINGOCOCO","ÚNICA",24,"INTRAMUSCULAR",850,true],
["6","DM-V6","HEXAVALENTE","1RA",2,"INTRAMUSCULAR",620,true],
["7","DM-V7","HERPES ZÓSTER","1RA",600,"INTRAMUSCULAR",1900,true],
["8","DM-V8","FIEBRE AMARILLA","ÚNICA",12,"INTRAMUSCULAR",520,true]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_paquetes_vendidos', 'paciente_id,paquete_id,fecha,vence,sesiones,usadas,monto,reconocido,estado,usuario', $j$[
["1","@hos_pacientes:6","@cli_paquetes:1","dh-19","hoy+41",3,3,390,390,"AGOTADO","SISTEMA"],
["2","@hos_pacientes:4","@cli_paquetes:2","dh-19","hoy+41",5,3,425,255,"ACTIVO","SISTEMA"],
["3","@hos_pacientes:14","@cli_paquetes:3","dh-23","hoy+247",6,3,2280,1140,"ACTIVO","SISTEMA"],
["4","@hos_pacientes:2","@cli_paquetes:4","dh-18","hoy+102",5,3,3000,1800,"ACTIVO","SISTEMA"],
["5","@hos_pacientes:3","@cli_paquetes:5","dh-20","hoy+100",8,3,1600,600,"ACTIVO","SISTEMA"],
["6","@hos_pacientes:11","@cli_paquetes:6","dh-22","hoy+158",4,3,520,390,"ACTIVO","SISTEMA"],
["7","@hos_pacientes:9","@cli_paquetes:7","dh-16","hoy+104",6,3,1980,990,"ACTIVO","SISTEMA"],
["8","@hos_pacientes:13","@cli_paquetes:8","dh-150","hoy-90",10,1,320,32,"VENCIDO","SISTEMA"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_citas', 'paciente_id,medico_id,consultorio_id,servicio_id,aseguradora_id,paquete_vendido_id,fecha,hora,duracion_min,motivo,estado,confirmada_en,llegada,inicio_consulta,fin_consulta', $j$[
["V1","@hos_pacientes:1","@hos_medicos:1","@cli_consultorios:1","@@cli_servicios:CEX-02","@hos_aseguradoras:1",null,"dh-206","08:00",40,"CONTROL DE PRESIÓN ARTERIAL","ATENDIDA","hoy-209 15:30","dh-206 07:52","dh-206 07:58","dh-206 08:16"],
["V2","@hos_pacientes:2","@hos_medicos:2","@cli_consultorios:2","@@cli_servicios:CEX-02","@hos_aseguradoras:2",null,"dh-192","08:00",40,"MASA DOLOROSA EN LA ESPALDA","ATENDIDA","hoy-195 15:30","dh-192 07:52","dh-192 08:04","dh-192 08:29"],
["V3","@hos_pacientes:4","@hos_medicos:3","@cli_consultorios:3","@@cli_servicios:CEX-02","@hos_aseguradoras:4",null,"dh-178","09:30",40,"TOS Y SILBIDO AL RESPIRAR","ATENDIDA","hoy-181 15:30","dh-178 09:22","dh-178 09:31","dh-178 10:03"],
["V4","@hos_pacientes:9","@hos_medicos:4","@cli_consultorios:4","@@cli_servicios:CEX-02","@hos_aseguradoras:8",null,"dh-164","09:30",40,"CONTROL PRENATAL","ATENDIDA","hoy-167 15:30","dh-164 09:22","dh-164 09:40","dh-164 10:02"],
["V5","@hos_pacientes:5","@hos_medicos:5","@cli_consultorios:5","@@cli_servicios:CEX-02","@hos_aseguradoras:5",null,"dh-150","11:00",40,"DOLOR DE RODILLA","ATENDIDA","hoy-153 15:30","dh-150 10:52","dh-150 10:56","dh-150 11:25"],
["V6","@hos_pacientes:7","@hos_medicos:6","@cli_consultorios:6","@@cli_servicios:CEX-02","@hos_aseguradoras:7",null,"dh-136","11:00",40,"DOLOR LUMBAR CRÓNICO","ATENDIDA","hoy-139 15:30","dh-136 10:52","dh-136 11:14","dh-136 11:33"],
["V7","@hos_pacientes:3","@hos_medicos:7","@cli_consultorios:7","@@cli_servicios:CEX-02","@hos_aseguradoras:3",null,"dh-122","14:00",40,"TOS CON FLEMA","ATENDIDA","hoy-125 15:30","dh-122 13:52","dh-122 14:03","dh-122 14:29"],
["V8","@hos_pacientes:6","@hos_medicos:8","@cli_consultorios:8","@@cli_servicios:CEX-01","@hos_aseguradoras:6",null,"dh-108","15:30",40,"DOLOR DE GARGANTA","ATENDIDA","hoy-111 15:30","dh-108 15:22","dh-108 15:37","dh-108 16:10"],
["V9","@hos_pacientes:14","@hos_medicos:8","@cli_consultorios:8","@@cli_servicios:CEX-01","@hos_aseguradoras:3",null,"dh-88","15:30",40,"DIARREA Y MALESTAR","ATENDIDA","hoy-91 15:30","dh-88 15:22","dh-88 15:28","dh-88 15:51"],
["V10","@hos_pacientes:13","@hos_medicos:8","@cli_consultorios:8","@@cli_servicios:PRO-04",null,"@cli_paquetes_vendidos:8","dh-88","16:10",40,"SESIÓN DE TRATAMIENTO INYECTABLE","ATENDIDA","hoy-91 15:30","dh-88 16:02","dh-88 16:14","dh-88 16:44"],
["V11","@hos_pacientes:5","@hos_medicos:7","@cli_consultorios:7","@@cli_servicios:CEX-02","@hos_aseguradoras:5",null,"dh-82","14:00",40,"FALTA DE AIRE CON EL EJERCICIO","ATENDIDA","hoy-85 15:30","dh-82 13:52","dh-82 14:01","dh-82 14:21"],
["V12","@hos_pacientes:8","@hos_medicos:6","@cli_consultorios:6","@@cli_servicios:CEX-02",null,null,"dh-76","11:00",40,"DOLOR DE CABEZA FRECUENTE","ATENDIDA","hoy-79 15:30","dh-76 10:52","dh-76 11:10","dh-76 11:37"],
["V13","@hos_pacientes:6","@hos_medicos:5","@cli_consultorios:5","@@cli_servicios:CEX-02","@hos_aseguradoras:6",null,"dh-70","11:00",40,"TORCEDURA DE TOBILLO","ATENDIDA","hoy-73 15:30","dh-70 10:52","dh-70 10:56","dh-70 11:30"],
["V14","@hos_pacientes:12","@hos_medicos:4","@cli_consultorios:4","@@cli_servicios:CEX-02","@hos_aseguradoras:2",null,"dh-64","09:30",40,"EXAMEN GINECOLÓGICO ANUAL","ATENDIDA","hoy-67 15:30","dh-64 09:22","dh-64 09:44","dh-64 10:08"],
["V15","@hos_pacientes:RN1","@hos_medicos:3","@cli_consultorios:3","@@cli_servicios:CEX-02",null,null,"dh-58","09:30",40,"CONTROL DE NIÑO SANO","ATENDIDA","hoy-61 15:30","dh-58 09:22","dh-58 09:33","dh-58 10:04"],
["V16","@hos_pacientes:7","@hos_medicos:2","@cli_consultorios:2","@@cli_servicios:CEX-02","@hos_aseguradoras:7",null,"dh-52","08:00",40,"ARDOR EN LA BOCA DEL ESTÓMAGO","ATENDIDA","hoy-55 15:30","dh-52 07:52","dh-52 08:07","dh-52 08:28"],
["V17","@hos_pacientes:3","@hos_medicos:1","@cli_consultorios:1","@@cli_servicios:CEX-02","@hos_aseguradoras:3",null,"dh-46","08:00",40,"CONTROL DE DIABETES","ATENDIDA","hoy-49 15:30","dh-46 07:52","dh-46 07:58","dh-46 08:26"],
["V18","@hos_pacientes:10","@hos_medicos:4","@cli_consultorios:4","@@cli_servicios:CEX-02","@hos_aseguradoras:1",null,"dh-25","09:30",40,"DOLOR MENSTRUAL INTENSO","ATENDIDA","hoy-28 15:30","dh-25 09:22","dh-25 09:34","dh-25 09:52"],
["V19","@hos_pacientes:6","@hos_medicos:8","@cli_consultorios:8","@@cli_servicios:CEX-01","@hos_aseguradoras:6",null,"dh-25","15:30",40,"DOLOR DE GARGANTA","ATENDIDA","hoy-28 15:30","dh-25 15:22","dh-25 15:31","dh-25 15:56"],
["V20","@hos_pacientes:1","@hos_medicos:1","@cli_consultorios:1","@@cli_servicios:CEX-02","@hos_aseguradoras:1",null,"dh-24","08:00",40,"CONTROL DE DIABETES","ATENDIDA","hoy-27 15:30","dh-24 07:52","dh-24 08:10","dh-24 08:42"],
["V21","@hos_pacientes:5","@hos_medicos:5","@cli_consultorios:5","@@cli_servicios:CEX-02","@hos_aseguradoras:5",null,"dh-24","11:00",40,"TORCEDURA DE TOBILLO","ATENDIDA","hoy-27 15:30","dh-24 10:52","dh-24 10:56","dh-24 11:18"],
["V22","@hos_pacientes:2","@hos_medicos:2","@cli_consultorios:2","@@cli_servicios:CEX-02","@hos_aseguradoras:2",null,"dh-23","08:00",40,"DOLOR ABDOMINAL RECURRENTE","ATENDIDA","hoy-26 15:30","dh-23 07:52","dh-23 08:14","dh-23 08:43"],
["V23","@hos_pacientes:12","@hos_medicos:6","@cli_consultorios:6","@@cli_servicios:CEX-02","@hos_aseguradoras:2",null,"dh-23","11:00",40,"CONTRACTURA DE CUELLO","ATENDIDA","hoy-26 15:30","dh-23 10:52","dh-23 11:03","dh-23 11:22"],
["V24","@hos_pacientes:4","@hos_medicos:3","@cli_consultorios:3","@@cli_servicios:CEX-02","@hos_aseguradoras:4",null,"dh-22","09:30",40,"TOS Y SILBIDO AL RESPIRAR","ATENDIDA","hoy-25 15:30","dh-22 09:22","dh-22 09:37","dh-22 10:03"],
["V25","@hos_pacientes:3","@hos_medicos:7","@cli_consultorios:7","@@cli_servicios:CEX-02","@hos_aseguradoras:3",null,"dh-22","14:00",40,"TOS PERSISTENTE","ATENDIDA","hoy-25 15:30","dh-22 13:52","dh-22 13:58","dh-22 14:31"],
["V26","@hos_pacientes:14","@hos_medicos:4","@cli_consultorios:4","@@cli_servicios:CEX-02","@hos_aseguradoras:3",null,"dh-21","09:30",40,"CONTROL PRENATAL","ATENDIDA","hoy-24 15:30","dh-21 09:22","dh-21 09:34","dh-21 09:57"],
["V27","@hos_pacientes:13","@hos_medicos:8","@cli_consultorios:8","@@cli_servicios:CEX-01",null,null,"dh-21","15:30",40,"DIARREA Y MALESTAR","ATENDIDA","hoy-24 15:30","dh-21 15:22","dh-21 15:31","dh-21 16:01"],
["V28","@hos_pacientes:11","@hos_medicos:1","@cli_consultorios:1","@@cli_servicios:CEX-02",null,null,"dh-20","08:00",40,"COLESTEROL ELEVADO","ATENDIDA","hoy-23 15:30","dh-20 07:52","dh-20 08:10","dh-20 08:30"],
["V29","@hos_pacientes:6","@hos_medicos:5","@cli_consultorios:5","@@cli_servicios:CEX-02","@hos_aseguradoras:6",null,"dh-20","11:00",40,"DOLOR DE HOMBRO","ATENDIDA","hoy-23 15:30","dh-20 10:52","dh-20 10:56","dh-20 11:23"],
["V30","@hos_pacientes:8","@hos_medicos:2","@cli_consultorios:2","@@cli_servicios:CEX-02",null,null,"dh-19","08:00",40,"HERIDA EN EL ANTEBRAZO","ATENDIDA","hoy-22 15:30","dh-19 07:52","dh-19 08:14","dh-19 08:48"],
["V31","@hos_pacientes:1","@hos_medicos:6","@cli_consultorios:6","@@cli_servicios:CEX-02","@hos_aseguradoras:1",null,"dh-19","11:00",40,"CEFALEA POR TENSIÓN","ATENDIDA","hoy-22 15:30","dh-19 10:52","dh-19 11:03","dh-19 11:27"],
["V32","@hos_pacientes:RN1","@hos_medicos:3","@cli_consultorios:3","@@cli_servicios:CEX-02",null,null,"dh-18","09:30",40,"CONTROL DE NIÑO SANO","ATENDIDA","hoy-21 15:30","dh-18 09:22","dh-18 09:37","dh-18 10:08"],
["V33","@hos_pacientes:9","@hos_medicos:7","@cli_consultorios:7","@@cli_servicios:CEX-02","@hos_aseguradoras:8",null,"dh-18","14:00",40,"TOS CON FLEMA","ATENDIDA","hoy-21 15:30","dh-18 13:52","dh-18 13:58","dh-18 14:19"],
["V34","@hos_pacientes:16","@hos_medicos:4","@cli_consultorios:4","@@cli_servicios:CEX-02",null,null,"dh-17","09:30",40,"CONTROL PRENATAL","ATENDIDA","hoy-20 15:30","dh-17 09:22","dh-17 09:34","dh-17 10:02"],
["V35","@hos_pacientes:14","@hos_medicos:4","@cli_consultorios:4","@@cli_servicios:CEX-02",null,"@cli_paquetes_vendidos:3","dh-17","10:10",40,"SESIÓN DE CONTROL PRENATAL","ATENDIDA","hoy-20 15:30","dh-17 10:02","dh-17 10:11","dh-17 10:29"],
["V36","@hos_pacientes:10","@hos_medicos:8","@cli_consultorios:8","@@cli_servicios:CEX-01","@hos_aseguradoras:1",null,"dh-17","15:30",40,"ARDOR AL ORINAR","ATENDIDA","hoy-20 15:30","dh-17 15:22","dh-17 15:40","dh-17 16:05"],
["V37","@hos_pacientes:9","@hos_medicos:1","@cli_consultorios:1","@@cli_servicios:CEX-02","@hos_aseguradoras:8",null,"dh-16","08:00",40,"CANSANCIO Y AUMENTO DE PESO","ATENDIDA","hoy-19 15:30","dh-16 07:52","dh-16 07:56","dh-16 08:28"],
["V38","@hos_pacientes:11","@hos_medicos:1","@cli_consultorios:1","@@cli_servicios:CEX-03",null,"@cli_paquetes_vendidos:6","dh-16","08:40",40,"SESIÓN DE CONTROL DE DIABETES","ATENDIDA","hoy-19 15:30","dh-16 08:32","dh-16 08:54","dh-16 09:16"],
["V39","@hos_pacientes:8","@hos_medicos:5","@cli_consultorios:5","@@cli_servicios:CEX-02",null,null,"dh-16","11:00",40,"DOLOR DE CINTURA","ATENDIDA","hoy-19 15:30","dh-16 10:52","dh-16 11:03","dh-16 11:32"],
["V40","@hos_pacientes:3","@hos_medicos:5","@cli_consultorios:5","@cli_servicios:1",null,"@cli_paquetes_vendidos:5","dh-16","11:40",40,"SESIÓN DE REHABILITACIÓN FÍSICA","ATENDIDA","hoy-19 15:30","dh-16 11:32","dh-16 11:47","dh-16 12:06"],
["V41","@hos_pacientes:7","@hos_medicos:2","@cli_consultorios:2","@@cli_servicios:CEX-02","@hos_aseguradoras:7",null,"dh-15","08:00",40,"MASA DOLOROSA EN LA ESPALDA","ATENDIDA","hoy-18 15:30","dh-15 07:52","dh-15 07:58","dh-15 08:24"],
["V42","@hos_pacientes:6","@hos_medicos:2","@cli_consultorios:2","@@cli_servicios:PRO-01",null,"@cli_paquetes_vendidos:1","dh-15","08:40",40,"SESIÓN DE CURACIONES AVANZADAS","ATENDIDA","hoy-18 15:30","dh-15 08:32","dh-15 08:44","dh-15 09:17"],
["V43","@hos_pacientes:11","@hos_medicos:6","@cli_consultorios:6","@@cli_servicios:CEX-02",null,null,"dh-15","11:00",40,"DOLOR LUMBAR CRÓNICO","ATENDIDA","hoy-18 15:30","dh-15 10:52","dh-15 11:01","dh-15 11:24"],
["V44","@hos_pacientes:2","@hos_medicos:6","@cli_consultorios:6","@cli_servicios:2",null,"@cli_paquetes_vendidos:4","dh-15","11:40",40,"SESIÓN DE TERAPIA DEL DOLOR","ATENDIDA","hoy-18 15:30","dh-15 11:32","dh-15 11:50","dh-15 12:20"],
["V45","@hos_pacientes:RN2","@hos_medicos:3","@cli_consultorios:3","@@cli_servicios:CEX-02",null,null,"dh-14","09:30",40,"CONTROL DE NIÑO SANO","ATENDIDA","hoy-17 15:30","dh-14 09:22","dh-14 09:26","dh-14 09:46"],
["V46","@hos_pacientes:4","@hos_medicos:3","@cli_consultorios:3","@@cli_servicios:PRO-03",null,"@cli_paquetes_vendidos:2","dh-14","10:10",40,"SESIÓN DE NEBULIZACIONES","ATENDIDA","hoy-17 15:30","dh-14 10:02","dh-14 10:24","dh-14 10:51"],
["V47","@hos_pacientes:1","@hos_medicos:7","@cli_consultorios:7","@@cli_servicios:CEX-02","@hos_aseguradoras:1",null,"dh-14","14:00",40,"FALTA DE AIRE CON EL EJERCICIO","ATENDIDA","hoy-17 15:30","dh-14 13:52","dh-14 14:03","dh-14 14:37"],
["V48","@hos_pacientes:9","@hos_medicos:7","@cli_consultorios:7","@cli_servicios:3",null,"@cli_paquetes_vendidos:7","dh-14","14:40",40,"SESIÓN DE REHABILITACIÓN PULMONAR","ATENDIDA","hoy-17 15:30","dh-14 14:32","dh-14 14:47","dh-14 15:11"],
["V49","@hos_pacientes:15","@hos_medicos:4","@cli_consultorios:4","@@cli_servicios:CEX-02","@hos_aseguradoras:4",null,"dh-13","09:30",40,"CONTROL PRENATAL","ATENDIDA","hoy-16 15:30","dh-13 09:22","dh-13 09:28","dh-13 09:59"],
["V50","@hos_pacientes:14","@hos_medicos:4","@cli_consultorios:4","@@cli_servicios:CEX-02",null,"@cli_paquetes_vendidos:3","dh-13","10:10",40,"SESIÓN DE CONTROL PRENATAL","ATENDIDA","hoy-16 15:30","dh-13 10:02","dh-13 10:14","dh-13 10:35"],
["V51","@hos_pacientes:7","@hos_medicos:8","@cli_consultorios:8","@@cli_servicios:CEX-01","@hos_aseguradoras:7",null,"dh-13","15:30",40,"GRIPE Y FIEBRE","ATENDIDA","hoy-16 15:30","dh-13 15:22","dh-13 15:31","dh-13 15:59"],
["V52","@hos_pacientes:3","@hos_medicos:1","@cli_consultorios:1","@@cli_servicios:CEX-02","@hos_aseguradoras:3",null,"dh-12","08:00",40,"CONTROL DE PRESIÓN ARTERIAL","ATENDIDA","hoy-15 15:30","dh-12 07:52","dh-12 08:10","dh-12 08:28"],
["V53","@hos_pacientes:11","@hos_medicos:1","@cli_consultorios:1","@@cli_servicios:CEX-03",null,"@cli_paquetes_vendidos:6","dh-12","08:40",40,"SESIÓN DE CONTROL DE DIABETES","ATENDIDA","hoy-15 15:30","dh-12 08:32","dh-12 08:36","dh-12 09:01"],
["V54","@hos_pacientes:3","@hos_medicos:5","@cli_consultorios:5","@@cli_servicios:CEX-02","@hos_aseguradoras:3",null,"dh-12","11:00",40,"DOLOR DE RODILLA","ATENDIDA","hoy-15 15:30","dh-12 10:52","dh-12 11:14","dh-12 11:46"],
["V55","@hos_pacientes:3","@hos_medicos:5","@cli_consultorios:5","@cli_servicios:1",null,"@cli_paquetes_vendidos:5","dh-12","11:40",40,"SESIÓN DE REHABILITACIÓN FÍSICA","ATENDIDA","hoy-15 15:30","dh-12 11:32","dh-12 11:43","dh-12 12:05"],
["V56","@hos_pacientes:10","@hos_medicos:2","@cli_consultorios:2","@@cli_servicios:CEX-02","@hos_aseguradoras:1",null,"dh-11","08:00",40,"ARDOR EN LA BOCA DEL ESTÓMAGO","ATENDIDA","hoy-14 15:30","dh-11 07:52","dh-11 08:07","dh-11 08:36"],
["V57","@hos_pacientes:6","@hos_medicos:2","@cli_consultorios:2","@@cli_servicios:PRO-01",null,"@cli_paquetes_vendidos:1","dh-11","08:40",40,"SESIÓN DE CURACIONES AVANZADAS","ATENDIDA","hoy-14 15:30","dh-11 08:32","dh-11 08:38","dh-11 08:57"],
["V58","@hos_pacientes:10","@hos_medicos:6","@cli_consultorios:6","@@cli_servicios:CEX-02","@hos_aseguradoras:1",null,"dh-11","11:00",40,"DOLOR DE CABEZA FRECUENTE","ATENDIDA","hoy-14 15:30","dh-11 10:52","dh-11 11:04","dh-11 11:30"],
["V59","@hos_pacientes:2","@hos_medicos:6","@cli_consultorios:6","@cli_servicios:2",null,"@cli_paquetes_vendidos:4","dh-11","11:40",40,"SESIÓN DE TERAPIA DEL DOLOR","ATENDIDA","hoy-14 15:30","dh-11 11:32","dh-11 11:41","dh-11 12:14"],
["V60","@hos_pacientes:RN3","@hos_medicos:3","@cli_consultorios:3","@@cli_servicios:CEX-02",null,null,"dh-10","09:30",40,"CONTROL DE CRECIMIENTO","ATENDIDA","hoy-13 15:30","dh-10 09:22","dh-10 09:40","dh-10 10:03"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_citas', 'paciente_id,medico_id,consultorio_id,servicio_id,aseguradora_id,paquete_vendido_id,fecha,hora,duracion_min,motivo,estado,confirmada_en,llegada,inicio_consulta,fin_consulta', $j$[
["V61","@hos_pacientes:4","@hos_medicos:3","@cli_consultorios:3","@@cli_servicios:PRO-03",null,"@cli_paquetes_vendidos:2","dh-10","10:10",40,"SESIÓN DE NEBULIZACIONES","ATENDIDA","hoy-13 15:30","dh-10 10:02","dh-10 10:06","dh-10 10:36"],
["V62","@hos_pacientes:16","@hos_medicos:7","@cli_consultorios:7","@@cli_servicios:CEX-02",null,null,"dh-10","14:00",40,"CONGESTIÓN NASAL","ATENDIDA","hoy-13 15:30","dh-10 13:52","dh-10 14:14","dh-10 14:34"],
["V63","@hos_pacientes:9","@hos_medicos:7","@cli_consultorios:7","@cli_servicios:3",null,"@cli_paquetes_vendidos:7","dh-10","14:40",40,"SESIÓN DE REHABILITACIÓN PULMONAR","ATENDIDA","hoy-13 15:30","dh-10 14:32","dh-10 14:43","dh-10 15:10"],
["V64","@hos_pacientes:9","@hos_medicos:4","@cli_consultorios:4","@@cli_servicios:CEX-02","@hos_aseguradoras:8",null,"dh-9","09:30",40,"FLUJO Y MOLESTIA VAGINAL","ATENDIDA","hoy-12 15:30","dh-9 09:22","dh-9 09:37","dh-9 10:11"],
["V65","@hos_pacientes:14","@hos_medicos:4","@cli_consultorios:4","@@cli_servicios:CEX-02",null,"@cli_paquetes_vendidos:3","dh-9","10:10",40,"SESIÓN DE CONTROL PRENATAL","ATENDIDA","hoy-12 15:30","dh-9 10:02","dh-9 10:08","dh-9 10:32"],
["V66","@hos_pacientes:11","@hos_medicos:8","@cli_consultorios:8","@@cli_servicios:CEX-01",null,null,"dh-9","15:30",40,"DOLOR DE GARGANTA","ATENDIDA","hoy-12 15:30","dh-9 15:22","dh-9 15:34","dh-9 16:05"],
["V67","@hos_pacientes:1","@hos_medicos:1","@cli_consultorios:1","@@cli_servicios:CEX-03","@hos_aseguradoras:1",null,"dh-8","08:00",40,"CONTROL DE DIABETES","ATENDIDA","hoy-11 15:30","dh-8 07:52","dh-8 08:01","dh-8 08:22"],
["V68","@hos_pacientes:11","@hos_medicos:1","@cli_consultorios:1","@@cli_servicios:CEX-03",null,"@cli_paquetes_vendidos:6","dh-8","08:40",40,"SESIÓN DE CONTROL DE DIABETES","ATENDIDA","hoy-11 15:30","dh-8 08:32","dh-8 08:50","dh-8 09:18"],
["V69","@hos_pacientes:5","@hos_medicos:5","@cli_consultorios:5","@@cli_servicios:CEX-03","@hos_aseguradoras:5",null,"dh-8","11:00",40,"TORCEDURA DE TOBILLO","ATENDIDA","hoy-11 15:30","dh-8 10:52","dh-8 10:56","dh-8 11:14"],
["V70","@hos_pacientes:3","@hos_medicos:5","@cli_consultorios:5","@cli_servicios:1",null,"@cli_paquetes_vendidos:5","dh-8","11:40",40,"SESIÓN DE REHABILITACIÓN FÍSICA","ATENDIDA","hoy-11 15:30","dh-8 11:32","dh-8 11:54","dh-8 12:19"],
["V71","@hos_pacientes:6","@hos_medicos:2","@cli_consultorios:2","@@cli_servicios:CEX-02","@hos_aseguradoras:6",null,"dh-7","08:00",40,"DOLOR ABDOMINAL RECURRENTE","ATENDIDA","hoy-10 15:30","dh-7 07:52","dh-7 08:03","dh-7 08:35"],
["V72","@hos_pacientes:6","@hos_medicos:2","@cli_consultorios:2","@@cli_servicios:PRO-01",null,"@cli_paquetes_vendidos:1","dh-7","08:40",40,"SESIÓN DE CURACIONES AVANZADAS","ATENDIDA","hoy-10 15:30","dh-7 08:32","dh-7 08:47","dh-7 09:09"],
["V73","@hos_pacientes:2","@hos_medicos:6","@cli_consultorios:6","@@cli_servicios:CEX-02","@hos_aseguradoras:2",null,"dh-7","11:00",40,"CONTRACTURA DE CUELLO","ATENDIDA","hoy-10 15:30","dh-7 10:52","dh-7 10:58","dh-7 11:27"],
["V74","@hos_pacientes:2","@hos_medicos:6","@cli_consultorios:6","@cli_servicios:2",null,"@cli_paquetes_vendidos:4","dh-7","11:40",40,"SESIÓN DE TERAPIA DEL DOLOR","ATENDIDA","hoy-10 15:30","dh-7 11:32","dh-7 11:44","dh-7 12:03"],
["V75","@hos_pacientes:4","@hos_medicos:3","@cli_consultorios:3","@@cli_servicios:CEX-03","@hos_aseguradoras:4",null,"dh-6","09:30",40,"FIEBRE Y DOLOR DE OÍDO","ATENDIDA","hoy-9 15:30","dh-6 09:22","dh-6 09:31","dh-6 09:57"],
["V76","@hos_pacientes:4","@hos_medicos:3","@cli_consultorios:3","@@cli_servicios:PRO-03",null,"@cli_paquetes_vendidos:2","dh-6","10:10",40,"SESIÓN DE NEBULIZACIONES","ATENDIDA","hoy-9 15:30","dh-6 10:02","dh-6 10:20","dh-6 10:53"],
["V77","@hos_pacientes:4","@hos_medicos:7","@cli_consultorios:7","@@cli_servicios:CEX-02","@hos_aseguradoras:4",null,"dh-6","14:00",40,"TOS PERSISTENTE","ATENDIDA","hoy-9 15:30","dh-6 13:52","dh-6 13:56","dh-6 14:19"],
["V78","@hos_pacientes:9","@hos_medicos:7","@cli_consultorios:7","@cli_servicios:3",null,"@cli_paquetes_vendidos:7","dh-6","14:40",40,"SESIÓN DE REHABILITACIÓN PULMONAR","ATENDIDA","hoy-9 15:30","dh-6 14:32","dh-6 14:54","dh-6 15:24"],
["V79","@hos_pacientes:12","@hos_medicos:4","@cli_consultorios:4","@@cli_servicios:CEX-02","@hos_aseguradoras:2",null,"dh-5","09:30",40,"EXAMEN GINECOLÓGICO ANUAL","ATENDIDA","hoy-8 15:30","dh-5 09:22","dh-5 09:33","dh-5 09:53"],
["V80","@hos_pacientes:15","@hos_medicos:8","@cli_consultorios:8","@@cli_servicios:CEX-01","@hos_aseguradoras:4",null,"dh-5","15:30",40,"DIARREA Y MALESTAR","ATENDIDA","hoy-8 15:30","dh-5 15:22","dh-5 15:37","dh-5 16:04"],
["V81","@hos_pacientes:8","@hos_medicos:1","@cli_consultorios:1","@@cli_servicios:CEX-02",null,null,"dh-4","08:00",40,"COLESTEROL ELEVADO","ATENDIDA","hoy-7 15:30","dh-4 07:52","dh-4 07:58","dh-4 08:32"],
["V82","@hos_pacientes:7","@hos_medicos:5","@cli_consultorios:5","@@cli_servicios:CEX-02","@hos_aseguradoras:7",null,"dh-4","11:00",40,"DOLOR DE HOMBRO","ATENDIDA","hoy-7 15:30","dh-4 10:52","dh-4 11:04","dh-4 11:28"],
["V83","@hos_pacientes:12","@hos_medicos:2","@cli_consultorios:2","@@cli_servicios:CEX-02","@hos_aseguradoras:2",null,"dh-3","08:00",40,"HERIDA EN EL ANTEBRAZO","ATENDIDA","hoy-6 15:30","dh-3 07:52","dh-3 08:01","dh-3 08:32"],
["V84","@hos_pacientes:6","@hos_medicos:6","@cli_consultorios:6","@@cli_servicios:CEX-02","@hos_aseguradoras:6",null,"dh-3","11:00",40,"CEFALEA POR TENSIÓN","ATENDIDA","hoy-6 15:30","dh-3 10:52","dh-3 11:10","dh-3 11:31"],
["V85","@hos_pacientes:RN5","@hos_medicos:3","@cli_consultorios:3","@@cli_servicios:CEX-02",null,null,"dh-2","09:30",40,"CONTROL DE CRECIMIENTO","ATENDIDA","hoy-5 15:30","dh-2 09:22","dh-2 09:26","dh-2 09:54"],
["V86","@hos_pacientes:8","@hos_medicos:7","@cli_consultorios:7","@@cli_servicios:CEX-02",null,null,"dh-2","14:00",40,"TOS CON FLEMA","ATENDIDA","hoy-5 15:30","dh-2 13:52","dh-2 14:14","dh-2 14:32"],
["V87","@hos_pacientes:9","@hos_medicos:1","@cli_consultorios:1","@@cli_servicios:CEX-02","@hos_aseguradoras:8",null,"hoy","08:00",40,"CANSANCIO Y AUMENTO DE PESO","ATENDIDA","hoy-1 16:00","hoy 07:52","hoy 08:03","hoy 08:28"],
["V88","@hos_pacientes:10","@hos_medicos:2","@cli_consultorios:2","@@cli_servicios:CEX-02","@hos_aseguradoras:1",null,"hoy","08:00",40,"HERIDA EN EL ANTEBRAZO","ATENDIDA","hoy-1 16:00","hoy 07:52","hoy 08:07","hoy 08:39"],
["V89","@hos_pacientes:RN4","@hos_medicos:3","@cli_consultorios:3","@@cli_servicios:CEX-02",null,null,"hoy","09:30",40,"CONTROL DE NIÑO SANO","EN CONSULTA","hoy-1 16:00","ahora-35m","ahora-14m",null],
["V90","@hos_pacientes:12","@hos_medicos:4","@cli_consultorios:4","@@cli_servicios:CEX-02","@hos_aseguradoras:2",null,"hoy","09:30",40,"EXAMEN GINECOLÓGICO ANUAL","EN ESPERA","hoy-1 16:00","ahora-12m",null,null],
["V91","@hos_pacientes:13","@hos_medicos:5","@cli_consultorios:5","@@cli_servicios:CEX-02",null,null,"hoy","11:00",40,"DOLOR DE CINTURA","EN ESPERA","hoy-1 16:00","ahora-26m",null,null],
["V92","@hos_pacientes:14","@hos_medicos:6","@cli_consultorios:6","@@cli_servicios:CEX-02","@hos_aseguradoras:3",null,"hoy","11:00",40,"CEFALEA POR TENSIÓN","CONFIRMADA","hoy-1 16:00",null,null,null],
["V93","@hos_pacientes:15","@hos_medicos:7","@cli_consultorios:7","@@cli_servicios:CEX-02","@hos_aseguradoras:4",null,"hoy","14:00",40,"TOS PERSISTENTE","CONFIRMADA","hoy-1 16:00",null,null,null],
["V94","@hos_pacientes:16","@hos_medicos:8","@cli_consultorios:8","@@cli_servicios:CEX-01",null,null,"hoy","15:30",40,"GRIPE Y FIEBRE","PROGRAMADA",null,null,null,null]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_citas', 'paciente_id,medico_id,consultorio_id,servicio_id,fecha,hora,duracion_min,motivo,estado,motivo_cancelacion', $j$[
["N1","@hos_pacientes:13","@hos_medicos:1","@cli_consultorios:1","@@cli_servicios:CEX-02","dh-20","08:40",40,"COLESTEROL ELEVADO","NO ASISTIÓ",null],
["N2","@hos_pacientes:11","@hos_medicos:2","@cli_consultorios:2","@@cli_servicios:CEX-02","dh-23","08:40",40,"DOLOR ABDOMINAL RECURRENTE","NO ASISTIÓ",null],
["N3","@hos_pacientes:4","@hos_medicos:3","@cli_consultorios:3","@@cli_servicios:CEX-02","dh-18","10:10",40,"FIEBRE Y DOLOR DE OÍDO","CANCELADA","EL PACIENTE SOLICITÓ OTRA FECHA"],
["N4","@hos_pacientes:15","@hos_medicos:4","@cli_consultorios:4","@@cli_servicios:CEX-02","dh-25","10:10",40,"FLUJO Y MOLESTIA VAGINAL","CANCELADA","EL PACIENTE SOLICITÓ OTRA FECHA"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'cli_citas', 'paciente_id,medico_id,consultorio_id,servicio_id,fecha,hora,duracion_min,motivo,estado', $j$[
["F1-0","@hos_pacientes:10","@hos_medicos:1","@cli_consultorios:1","@@cli_servicios:CEX-02","dh+2","08:00",40,"CONTROL DE DIABETES","CONFIRMADA"],
["F1-1","@hos_pacientes:13","@hos_medicos:1","@cli_consultorios:1","@@cli_servicios:CEX-02","dh+8","08:40",40,"COLESTEROL ELEVADO","PROGRAMADA"],
["F2-0","@hos_pacientes:11","@hos_medicos:2","@cli_consultorios:2","@@cli_servicios:CEX-02","dh+3","08:00",40,"DOLOR ABDOMINAL RECURRENTE","PROGRAMADA"],
["F2-1","@hos_pacientes:14","@hos_medicos:2","@cli_consultorios:2","@@cli_servicios:CEX-02","dh+9","08:40",40,"HERIDA EN EL ANTEBRAZO","PROGRAMADA"],
["F3-0","@hos_pacientes:RN1","@hos_medicos:3","@cli_consultorios:3","@@cli_servicios:CEX-02","dh+4","09:30",40,"CONTROL DE CRECIMIENTO","CONFIRMADA"],
["F3-1","@hos_pacientes:RN2","@hos_medicos:3","@cli_consultorios:3","@@cli_servicios:CEX-02","dh+10","10:10",40,"TOS Y SILBIDO AL RESPIRAR","PROGRAMADA"],
["F4-0","@hos_pacientes:13","@hos_medicos:4","@cli_consultorios:4","@@cli_servicios:CEX-02","dh+1","09:30",40,"CONTROL PRENATAL","PROGRAMADA"],
["F4-1","@hos_pacientes:16","@hos_medicos:4","@cli_consultorios:4","@@cli_servicios:CEX-02","dh+11","10:10",40,"EXAMEN GINECOLÓGICO ANUAL","PROGRAMADA"],
["F5-0","@hos_pacientes:14","@hos_medicos:5","@cli_consultorios:5","@@cli_servicios:CEX-02","dh+2","11:00",40,"TORCEDURA DE TOBILLO","CONFIRMADA"],
["F5-1","@hos_pacientes:9","@hos_medicos:5","@cli_consultorios:5","@@cli_servicios:CEX-02","dh+7","11:40",40,"DOLOR DE HOMBRO","PROGRAMADA"],
["F6-0","@hos_pacientes:15","@hos_medicos:6","@cli_consultorios:6","@@cli_servicios:CEX-02","dh+3","11:00",40,"CONTRACTURA DE CUELLO","PROGRAMADA"],
["F6-1","@hos_pacientes:10","@hos_medicos:6","@cli_consultorios:6","@@cli_servicios:CEX-02","dh+8","11:40",40,"CEFALEA POR TENSIÓN","PROGRAMADA"],
["F7-0","@hos_pacientes:16","@hos_medicos:7","@cli_consultorios:7","@@cli_servicios:CEX-02","dh+4","14:00",40,"TOS PERSISTENTE","CONFIRMADA"],
["F7-1","@hos_pacientes:11","@hos_medicos:7","@cli_consultorios:7","@@cli_servicios:CEX-02","dh+9","14:40",40,"TOS CON FLEMA","PROGRAMADA"],
["F8-0","@hos_pacientes:9","@hos_medicos:8","@cli_consultorios:8","@@cli_servicios:CEX-01","dh+1","15:30",40,"DOLOR DE GARGANTA","PROGRAMADA"],
["F8-1","@hos_pacientes:12","@hos_medicos:8","@cli_consultorios:8","@@cli_servicios:CEX-01","dh+10","16:10",40,"DIARREA Y MALESTAR","PROGRAMADA"]
]$j$);
commit;
select orden, resultado, detalle from (
  select 1 as orden, 'Clínicas médicas: parte 1 de 3' as resultado, case when count(*) = 0 then 'Sin problemas' else count(*) || ' filas no entraron: copia esta tabla y envíala' end as detalle from public.salud_demo_avisos where script = '638 parte 1'
  union all (select 2, 'PROBLEMA · ' || tabla || ' ' || clave, detalle from public.salud_demo_avisos where script = '638 parte 1' order by id limit 40)
  union all (select 3, tabla, count(*) || ' registros' from public.salud_demo where tabla <> 'parte' group by tabla)) x order by orden, resultado;
