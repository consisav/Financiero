-- ATENCIÓN: este script BORRA todos los datos de EJEMPLO de Hospital y Clínicas de la empresa 1-01. No forma parte de la carga.
-- Úsalo solo cuando ya no quieras ver los ejemplos: cambia NO por SI en la línea de confirmación y ejecútalo.
-- También quita lo que se haya agregado después a los pacientes y cuentas de ejemplo. No toca registros propios: si alguno usa un catálogo
-- de ejemplo, se detiene y avisa sin borrar nada.
begin;
select set_config('sd.confirmar', 'NO', true);  -- <<< cambia NO por SI para borrar los ejemplos
do $c$ begin if current_setting('sd.confirmar') <> 'SI' then raise exception 'No se borró nada. Este script RETIRA los datos de ejemplo; para borrarlos cambia NO por SI en la línea de confirmación.'; end if; end $c$;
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
  c_catalogos constant text[] := array['hos_paquetes_sala', 'hos_dispositivos', 'cli_horarios', 'cli_tarifas', 'hos_tarifas', 'med_kit_items', 'med_kits', 'hos_paquetes_qx', 'med_planes', 'med_convenios', 'med_referentes', 'far_formulario', 'hos_personal', 'ceye_paquetes', 'hos_salas', 'lab_perfil_pruebas', 'lab_pruebas',
    'img_estudios', 'cli_vacunas', 'cli_paquetes', 'cli_plantillas', 'cli_medicamentos', 'cli_servicios', 'cli_consultorios', 'med_procedimientos', 'hos_dietas', 'hos_camas', 'hos_tipos_habitacion', 'hos_areas', 'hos_servicios', 'hos_aseguradoras', 'hos_medicos', 'hos_especialidades'];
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
select pg_temp.sd_limpiar('TODO');
drop table public.salud_demo;
drop table public.salud_demo_avisos;
commit;
select 'Datos de ejemplo retirados' as resultado;
