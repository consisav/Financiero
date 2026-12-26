-- 639 · Hospital y Clínicas: parte financiera de los datos de EJEMPLO de la empresa 1-01. Ejecutar después del 637 y del 638.
--   Facturas internas (paciente y aseguradora) de cuentas egresadas y de cobros de la clínica, una cuenta bancaria de ejemplo con el depósito
--   de 8 cierres de caja del hospital y 8 de la clínica, y las partidas diarias si la empresa tiene configuradas sus cuentas de integración.
-- Se puede ejecutar de nuevo: quita lo que creó antes y lo vuelve a crear. No emite nada a la SAT. Se retira con el script 640.
begin;
set lock_timeout = '20s';

-- Lista de lo creado por estos scripts: sirve para actualizarlo sin duplicar y para retirarlo completo (script 640).
create table if not exists public.salud_demo (
  tabla text not null, clave text not null, registro_id bigint not null, parte text not null, creado_en timestamptz not null default now(),
  primary key (tabla, clave));
alter table public.salud_demo enable row level security;
revoke all on public.salud_demo from anon, authenticated;
comment on table public.salud_demo is 'Registros de ejemplo de Hospital y Clínicas en 1-01 (scripts 637 a 639); el script 640 los retira y borra esta tabla.';

-- Funciones de esta ejecución (temporales: no quedan en la base).
create or replace function pg_temp.sd_loc() returns bigint language plpgsql stable as $f$
declare v bigint;
begin
  select l.id into v from public.localidades l join public.organizaciones o on o.id = l.organizacion_id where o.codigo = 1 and l.codigo = '1-01';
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
    if v is null then raise exception 'Falta % en el catálogo %.', m[2], m[1]; end if;
    return v::text;
  elsif p ~ '^@' then
    m := regexp_match(p, '^@(\w+):(.+)$');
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

-- Crea el registro o, si ya existe con esa clave, lo actualiza.
create or replace function pg_temp.sd_poner(p_parte text, p_tabla text, p_clave text, p_datos jsonb) returns bigint language plpgsql as $f$
declare v_id bigint; v_loc bigint := pg_temp.sd_loc(); v_org bigint; r record; v jsonb := '{}'; v_cols text; v_n integer;
begin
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
  select registro_id into v_id from public.salud_demo where tabla = p_tabla and clave = p_clave;
  if v_id is not null then
    execute format('select id from public.%I where id = $1', p_tabla) into v_id using v_id;
    if v_id is null then delete from public.salud_demo where tabla = p_tabla and clave = p_clave; end if;
  end if;
  if v_id is not null then
    select string_agg(quote_ident(k), ', ') into v_cols from jsonb_object_keys(v) k where coalesce(p_datos ->> k, '') <> '+';
    execute format('update public.%1$I t set (%2$s) = (select %2$s from jsonb_populate_record(null::public.%1$I, $1)) where t.id = $2', p_tabla, v_cols) using v, v_id;
  else
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = p_tabla and column_name = 'localidad_id') then
      select organizacion_id into v_org from public.localidades where id = v_loc;
      v := v || jsonb_build_object('organizacion_id', v_org, 'localidad_id', v_loc);
      if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = p_tabla and column_name = 'numero' and data_type = 'integer') then v := v || '{"numero": 0}'; end if;
    end if;
    -- Un día con cierre de caja real no se toca.
    if p_tabla = 'hos_cierres_caja' then
      select id into v_id from public.hos_cierres_caja where localidad_id = v_loc and fecha = (v ->> 'fecha')::date;
      if v_id is not null then insert into public.salud_demo (tabla, clave, registro_id, parte) values ('cierre_real', p_clave, v_id, 'REAL') on conflict do nothing; return v_id; end if;
    end if;
    select string_agg(quote_ident(k), ', ') into v_cols from jsonb_object_keys(v) k;
    execute format('insert into public.%1$I (%2$s) select %2$s from jsonb_populate_record(null::public.%1$I, $1) returning id', p_tabla, v_cols) into v_id using v;
    insert into public.salud_demo (tabla, clave, registro_id, parte) values (p_tabla, p_clave, v_id, p_parte);
  end if;
  perform set_config('fin.hospital', '', true); perform set_config('fin.clinica', '', true); perform set_config('fin.migracion', '', true);
  return v_id;
end; $f$;

-- Carga una lista: la primera posición es la clave y las demás van en el orden de las columnas.
create or replace function pg_temp.sd_cargar(p_parte text, p_tabla text, p_columnas text, p_filas jsonb) returns integer language plpgsql as $f$
declare f jsonb; n integer := 0; v_cols text[] := string_to_array(p_columnas, ',');
begin
  for f in select x from jsonb_array_elements(p_filas) with ordinality t(x, o) order by o loop
    begin
      perform pg_temp.sd_poner(p_parte, p_tabla, f ->> 0, (select jsonb_object_agg(c, f -> i::integer) from unnest(v_cols) with ordinality u(c, i)));
    exception when others then raise exception '% / %: %', p_tabla, f ->> 0, sqlerrm; end;
    n := n + 1;
  end loop;
  return n;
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
  insert into sd_borrar select tabla, registro_id from public.salud_demo where tabla = any (c_orden) and (p_parte = 'TODO' and parte <> 'REAL' or parte = p_parte) and (p_parte = 'TODO' or tabla <> 'hos_pacientes');
  if p_parte = 'TODO' then
    foreach t in array array['hos_honorarios', 'cli_honorarios', 'hos_reclamos', 'cli_reclamos', 'med_glosas', 'med_garantias', 'med_cotizaciones'] loop
      execute format('insert into sd_borrar select %L, x.id from public.%I x join public.salud_demo d on d.registro_id = x.%I and d.tabla = %L on conflict do nothing', t, t,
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
    union select i.id from public.inventario_movimientos i join public.salud_demo d on d.tabla = 'productos' and d.registro_id = i.producto_id where p_parte = 'TODO') x where m is not null;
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
  delete from public.salud_demo d using sd_borrar b where b.tabla = d.tabla and b.id = d.registro_id;
  delete from public.salud_demo where (tabla = 'inventario_movimientos' and registro_id = any (v_mov)) or (tabla = 'facturas_venta' and registro_id = any (v_fac)) or (tabla = 'movimientos_bancarios' and registro_id = any (v_ban)) or (tabla = 'partidas' and registro_id = any (v_par)) or (tabla = 'cierre_real' and p_parte in ('TODO', 'HOSPITAL'));
  if p_parte = 'TODO' then
    foreach t in array c_catalogos || array['productos', 'bodegas', 'cuentas_bancarias', 'bancos'] loop
      select array_agg(registro_id) into v_ids from public.salud_demo where tabla = t;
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

create temp table if not exists sd_resultado (orden serial, proceso text, resultado text);
truncate sd_resultado;

-- Quita lo financiero creado antes por este script, sin tocar las cuentas ni los cobros.
create or replace function pg_temp.sd_limpiar_finanzas() returns void language plpgsql as $f$
declare v_fac bigint[]; v_mov bigint[]; v_par bigint[];
begin
  select array_agg(registro_id) filter (where tabla = 'facturas_venta'), array_agg(registro_id) filter (where tabla = 'movimientos_bancarios'), array_agg(registro_id) filter (where tabla = 'partidas') into v_fac, v_mov, v_par from public.salud_demo;
  perform set_config('fin.hospital', 'si', true); perform set_config('fin.clinica', 'si', true);
  update public.hos_admisiones set estado = 'EGRESADA', factura_paciente_id = null, factura_aseguradora_id = null, factura_paciente = null, factura_aseguradora = null where factura_paciente_id = any (v_fac) or factura_aseguradora_id = any (v_fac);
  perform set_config('fin.hospital', 'si', true); perform set_config('fin.clinica', 'si', true);
  update public.cli_cobros set factura_id = null, factura = null where factura_id = any (v_fac);
  update public.cli_cobros set partida_id = null where partida_id = any (v_par);
  update public.hos_cierres_caja set movimiento_id = null where movimiento_id = any (v_mov);
  update public.cli_cierres_caja set movimiento_id = null where movimiento_id = any (v_mov);
  delete from public.facturas_venta where id = any (v_fac);
  delete from public.movimientos_bancarios where id = any (v_mov);
  delete from public.partidas where id = any (v_par);
  delete from public.salud_demo where tabla in ('facturas_venta', 'movimientos_bancarios', 'partidas');
  perform set_config('fin.hospital', '', true); perform set_config('fin.clinica', '', true);
end; $f$;

-- Factura interna de una cuenta o de un cobro (mismo cálculo que «Facturar» en el sistema).
create or replace function pg_temp.sd_facturar(p_origen text, p_id bigint, p_destino text, p_dia date) returns bigint language plpgsql as $f$
declare
  v_loc bigint := pg_temp.sd_loc(); v_org bigint; v_total numeric; v_parte numeric; v_ase bigint; v_pac bigint; v_fac bigint; v_cred boolean := p_destino = 'ASEGURADORA'; ag public.hos_aseguradoras; p public.hos_pacientes;
  v_mon bigint := (select id from public.monedas where iso = 'GTQ' order by id limit 1); l record; v_n integer := 0; v_factor numeric; v_dia date := p_dia; v_num text;
begin
  if p_origen = 'HOSPITAL' then
    select organizacion_id, total_cargos, case when v_cred then parte_aseguradora else parte_paciente end, aseguradora_id, paciente_id into v_org, v_total, v_parte, v_ase, v_pac from public.hos_admisiones where id = p_id;
  else
    select organizacion_id, total, parte_paciente, aseguradora_id, paciente_id into v_org, v_total, v_parte, v_ase, v_pac from public.cli_cobros where id = p_id;
  end if;
  if coalesce(v_parte, 0) <= 0 then return null; end if;
  if public.periodo_fiscal_cerrado(v_loc, v_dia) then v_dia := (now() at time zone 'America/Guatemala')::date; end if;
  v_factor := v_parte / v_total;
  select * into p from public.hos_pacientes where id = v_pac;
  if v_cred then select * into ag from public.hos_aseguradoras where id = v_ase; end if;
  insert into public.facturas_venta (organizacion_id, localidad_id, numero, tipo_factura, tipo_dte, fecha_emision, estado, moneda_id, tipo_cambio, nombre, nit, consumidor_final, forma_pago, dias_credito, clasificacion, observaciones, direccion)
  values (v_org, v_loc, 0, 'FACTURA NORMAL', 'FACT', (v_dia + time '16:30') at time zone 'America/Guatemala', 'FACTURADA', v_mon, 1, case when v_cred then ag.nombre else p.nombres || ' ' || p.apellidos end, case when v_cred then ag.nit else 'CF' end, not v_cred,
    case when v_cred then 'CRÉDITO' else 'CONTADO' end, case when v_cred then least(coalesce(ag.dias_credito, 30), 365) else 0 end, 'BIENES Y SERVICIOS',
    'DATOS DE EJEMPLO · ' || case when p_origen = 'HOSPITAL' then 'Cuenta hospitalaria ' else 'Cobro de clínica ' end || p_id || ' · paciente ' || p.nombres || ' ' || p.apellidos || ' · exp. ' || p.expediente, case when v_cred then 'CIUDAD' else p.direccion end)
  returning id into v_fac;
  for l in (select tipo, descripcion, sum(total) total from (
              select c.tipo, regexp_replace(c.descripcion, '^DEVOLUCIÓN: ', '') descripcion, c.total from public.hos_cargos c where p_origen = 'HOSPITAL' and c.admision_id = p_id
              union all select cl.tipo, cl.descripcion, cl.parte_paciente / v_factor from public.cli_cobro_lineas cl where p_origen = 'CLÍNICA' and cl.cobro_id = p_id) x
            group by tipo, descripcion having sum(total) > 0 order by 1, 2) loop
    v_n := v_n + 1;
    insert into public.factura_venta_lineas (factura_id, linea, descripcion, tipo, cantidad, precio, inventario) values (v_fac, v_n, left(l.descripcion, 250), case when l.tipo in ('MEDICAMENTO', 'INSUMO') then 'BIEN' else 'SERVICIO' end, 1, round(l.total * v_factor, 2), false);
  end loop;
  update public.factura_venta_lineas set precio = precio + (v_parte - (select sum(precio) from public.factura_venta_lineas where factura_id = v_fac)) where id = (select id from public.factura_venta_lineas where factura_id = v_fac order by precio desc limit 1);
  update public.facturas_venta set saldo = case when v_cred then total else 0 end, pagado = case when v_cred then 0 else total end where id = v_fac returning 'Interna ' || numero into v_num;
  perform set_config('fin.hospital', 'si', true); perform set_config('fin.clinica', 'si', true);
  if p_origen = 'CLÍNICA' then update public.cli_cobros set factura_id = v_fac, factura = v_num where id = p_id;
  elsif v_cred then update public.hos_admisiones set factura_aseguradora_id = v_fac, factura_aseguradora = v_num where id = p_id;
  else update public.hos_admisiones set factura_paciente_id = v_fac, factura_paciente = v_num where id = p_id; end if;
  perform set_config('fin.hospital', '', true); perform set_config('fin.clinica', '', true);
  insert into public.salud_demo (tabla, clave, registro_id, parte) values ('facturas_venta', p_origen || '-' || p_destino || '-' || p_id, v_fac, 'FINANZAS');
  return v_fac;
end; $f$;

-- Partida diaria con las cuentas de integración de la empresa. Devuelve el motivo si no se puede generar.
create or replace function pg_temp.sd_partida(p_origen text, p_dia date, p_lineas jsonb) returns text language plpgsql as $f$
declare v_loc bigint := pg_temp.sd_loc(); v_falta text; v_lin jsonb; v_dif numeric; v_id bigint; v_ref bigint := to_char(p_dia, 'YYYYMMDD')::bigint;
begin
  if public.periodo_cerrado(v_loc, extract(year from p_dia)::integer, extract(month from p_dia)::integer) then return 'el mes contable está cerrado'; end if;
  if exists (select 1 from public.partidas_generadas g join public.partidas p on p.id = g.partida_id and p.estado = 'VIGENTE' where g.localidad_id = v_loc and g.origen = p_origen and g.referencia_id = v_ref) then return 'ya existe la partida de ese día'; end if;
  with n as (select x ->> 'clave' clave, x ->> 'centro' centro, min(x ->> 'concepto') concepto, round(sum((x ->> 'v')::numeric), 2) v from jsonb_array_elements(p_lineas) x group by 1, 2 having round(sum((x ->> 'v')::numeric), 2) <> 0),
       c as (select n.*, i.cuenta_codigo from n left join public.cuentas_integracion i on i.localidad_id = v_loc and i.clave = n.clave)
  select string_agg(distinct clave, ', ') filter (where cuenta_codigo is null), sum(v),
         jsonb_agg(jsonb_build_object('clave', clave, 'cuenta', cuenta_codigo, 'concepto', concepto, 'centro_id', centro, 'v', v) order by (v < 0), clave) into v_falta, v_dif, v_lin from c;
  if v_falta is not null then return 'falta configurar en Cuentas de integración: ' || v_falta; end if;
  if v_lin is null then return 'sin movimientos'; end if;
  -- Los centavos de redondeo van al IVA.
  select jsonb_agg(jsonb_build_object('cuenta', x ->> 'cuenta', 'concepto', x ->> 'concepto', 'centro_id', x ->> 'centro_id', 'debe', greatest(w, 0), 'haber', greatest(-w, 0)) order by o) into v_lin
    from (select x, o, (x ->> 'v')::numeric - case when x ->> 'clave' = 'IVA_DEBITO' then v_dif else 0 end w from jsonb_array_elements(v_lin) with ordinality t(x, o)) y;
  v_id := public.con_generar_partida_int(v_loc, extract(year from p_dia)::integer, extract(month from p_dia)::integer, 'PI', 'DATOS DE EJEMPLO · INGRESOS ' || case p_origen when 'HOSPITAL' then 'DEL HOSPITAL' else 'DE LA CLÍNICA' end || ' DEL ' || to_char(p_dia, 'DD/MM/YYYY'),
    v_lin, p_origen, v_ref, null, (p_dia + time '18:00') at time zone 'America/Guatemala', null, null, null);
  insert into public.salud_demo (tabla, clave, registro_id, parte) values ('partidas', left(p_origen, 1) || '-' || v_ref, v_id, 'FINANZAS');
  return null;
exception when others then return sqlerrm; end; $f$;

do $demo$
declare
  v_loc bigint := pg_temp.sd_loc(); v_hoy date := (now() at time zone 'America/Guatemala')::date; r record; v_n integer; v_m integer; v_cta bigint; v_ban bigint; v_max bigint; v_id bigint; v_dia date; v_motivo text; v_aviso text; v_lin jsonb; o text;
begin
  if to_regclass('public.salud_demo') is null or not exists (select 1 from public.salud_demo where tabla in ('hos_admisiones', 'cli_cobros')) then raise exception 'Ejecuta primero el script 637 (Hospital) y el 638 (Clínicas).'; end if;
  perform pg_temp.sd_limpiar_finanzas();

  -- Facturas: 12 cuentas del hospital quedan facturadas completas; las demás quedan pendientes para probar el proceso.
  v_n := 0; v_m := 0;
  for r in select a.id, (a.fecha_egreso at time zone 'America/Guatemala')::date dia, a.parte_paciente, a.parte_aseguradora from public.hos_admisiones a join public.salud_demo d on d.tabla = 'hos_admisiones' and d.registro_id = a.id
           where d.clave in ('S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'O1', 'O2', 'O4', 'O6', 'D1', 'D6') and a.estado = 'EGRESADA' order by a.fecha_egreso loop
    if pg_temp.sd_facturar('HOSPITAL', r.id, 'PACIENTE', r.dia) is not null then v_n := v_n + 1; end if;
    if pg_temp.sd_facturar('HOSPITAL', r.id, 'ASEGURADORA', r.dia) is not null then v_n := v_n + 1; end if;
    perform set_config('fin.hospital', 'si', true);
    update public.hos_admisiones set estado = 'FACTURADA' where id = r.id;
    perform set_config('fin.hospital', '', true); v_m := v_m + 1;
  end loop;
  insert into sd_resultado (proceso, resultado) values ('Facturas del hospital', v_n || ' facturas de ' || v_m || ' cuentas');
  v_n := 0;
  for r in select c.id, c.fecha from public.cli_cobros c join public.salud_demo d on d.tabla = 'cli_cobros' and d.registro_id = c.id where c.tipo = 'SERVICIOS' and c.parte_paciente > 0 and c.fecha < v_hoy order by c.fecha desc, c.id limit 12 loop
    perform pg_temp.sd_facturar('CLÍNICA', r.id, 'PACIENTE', r.fecha); v_n := v_n + 1;
  end loop;
  insert into sd_resultado (proceso, resultado) values ('Facturas de la clínica', v_n || ' facturas');

  -- Cuenta bancaria de ejemplo y depósito de los cierres más antiguos (los últimos quedan pendientes de depositar).
  if public.banco_mes_cerrado(v_loc, v_hoy) then insert into sd_resultado (proceso, resultado) values ('Depósitos', 'No se crearon: el mes de bancos está cerrado');
  else
    select b.id into v_ban from public.bancos b where b.activo and (b.localidad_id = v_loc or b.localidad_id is null) order by (b.localidad_id is null), b.codigo limit 1;
    if v_ban is null then select b.id into v_ban from public.bancos b where b.activo order by b.id limit 1; end if;
    select id into v_cta from public.cuentas_bancarias where localidad_id = v_loc and numero = 'DEMO-SALUD-001';
    if v_ban is null and v_cta is null then insert into sd_resultado (proceso, resultado) values ('Depósitos', 'No se crearon: no hay bancos registrados');
    else
      if v_cta is null then
        select coalesce(max(id), 0) into v_max from public.bancos;
        insert into public.cuentas_bancarias (organizacion_id, localidad_id, banco_id, numero, nombre, moneda_id) select l.organizacion_id, v_loc, v_ban, 'DEMO-SALUD-001', 'CUENTA DE EJEMPLO DE HOSPITAL Y CLÍNICAS', (select id from public.monedas where iso = 'GTQ' order by id limit 1) from public.localidades l where l.id = v_loc returning id, banco_id into v_cta, v_ban;
        insert into public.salud_demo (tabla, clave, registro_id, parte) values ('cuentas_bancarias', '1', v_cta, 'CATALOGO') on conflict (tabla, clave) do update set registro_id = excluded.registro_id;
        if v_ban > v_max then insert into public.salud_demo (tabla, clave, registro_id, parte) values ('bancos', '1', v_ban, 'CATALOGO') on conflict (tabla, clave) do update set registro_id = excluded.registro_id; end if;
      end if;
      foreach o in array array['HOSPITAL', 'CLÍNICA'] loop
        v_n := 0;
        for r in select * from (select c.id, c.fecha, c.efectivo + c.cheque monto, 'HOSPITAL' origen from public.hos_cierres_caja c join public.salud_demo d on d.tabla = 'hos_cierres_caja' and d.registro_id = c.id
                                union all select c.id, c.fecha, coalesce(c.efectivo_contado, c.efectivo) + c.cheque, 'CLÍNICA' from public.cli_cierres_caja c join public.salud_demo d on d.tabla = 'cli_cierres_caja' and d.registro_id = c.id) x
                 where x.origen = o and x.monto > 0 and x.fecha >= v_hoy - 31 and x.fecha < v_hoy order by x.fecha limit 8 loop
          v_dia := case when public.banco_mes_cerrado(v_loc, r.fecha + 1) then v_hoy else r.fecha + 1 end;
          insert into public.movimientos_bancarios (organizacion_id, localidad_id, cuenta_bancaria_id, tipo, fecha, moneda_id, tipo_cambio, valor, descripcion, numero_documento, tipo_tercero, tercero_nombre, tipo_operacion)
          select l.organizacion_id, v_loc, v_cta, 'DEPOSITO', v_dia, null, 1, round(r.monto, 2), 'DEPÓSITO DE CIERRES DE CAJA ' || case o when 'HOSPITAL' then 'DEL HOSPITAL' else 'DE LA CLÍNICA' end || ' (1) · DATOS DE EJEMPLO', 'DEMO-' || left(o, 1) || (v_n + 1), 'OTRO', 'CAJA ' || o, 'INGRESO' from public.localidades l where l.id = v_loc returning id into v_id;
          if o = 'HOSPITAL' then update public.hos_cierres_caja set movimiento_id = v_id where id = r.id; else update public.cli_cierres_caja set movimiento_id = v_id where id = r.id; end if;
          insert into public.salud_demo (tabla, clave, registro_id, parte) values ('movimientos_bancarios', left(o, 1) || '-' || r.id, v_id, 'FINANZAS'); v_n := v_n + 1;
        end loop;
        insert into sd_resultado (proceso, resultado) values ('Depósitos · ' || o, v_n || ' depósitos');
      end loop;
    end if;
  end if;

  -- Partidas diarias: 8 del hospital y 8 de la clínica, con los mismos asientos que «Integración contable».
  v_n := 0; v_aviso := null;
  for v_dia in select v_hoy - g from generate_series(1, 20) g loop
    exit when v_n = 8;
    with cg as (select c.*, ar.centro_id from public.hos_cargos c join public.hos_admisiones a on a.id = c.admision_id left join public.hos_camas k on k.id = a.cama_id left join public.hos_areas ar on ar.id = k.area_id where a.localidad_id = v_loc and a.estado <> 'ANULADA' and c.fecha = v_dia),
         ing as (select case when tipo = 'HABITACIÓN' then 'HOS_INGRESO_HABITACION' when tipo in ('MEDICAMENTO', 'INSUMO') then 'HOS_INGRESO_FARMACIA' when tipo in ('LABORATORIO', 'IMAGENOLOGÍA') then 'HOS_INGRESO_APOYO' when tipo in ('QUIRÓFANO', 'PROCEDIMIENTO') then 'HOS_INGRESO_PROCEDIMIENTOS' else 'HOS_INGRESO_OTROS' end clave, centro_id, sum(total) v from cg where tipo <> 'HONORARIO' group by 1, 2),
         pg as (select sum(case when tipo = 'DEVOLUCIÓN' then -monto else monto end) filter (where forma in ('EFECTIVO', 'CHEQUE')) caja, sum(case when tipo = 'DEVOLUCIÓN' then -monto else monto end) filter (where forma not in ('EFECTIVO', 'CHEQUE')) banco from public.hos_pagos where localidad_id = v_loc and fecha = v_dia),
         cs as (select sum(-m.cantidad * m.costo_unitario) v from cg join public.inventario_movimientos m on m.id = cg.movimiento_id),
         fa as (select sum(a.parte_aseguradora) v from public.hos_admisiones a join public.facturas_venta f on f.id = a.factura_aseguradora_id where a.localidad_id = v_loc and (f.fecha_emision at time zone 'America/Guatemala')::date = v_dia),
         hh as (select sum(participacion_hospital) part, sum(retencion_isr) ret from public.hos_honorarios where localidad_id = v_loc and estado <> 'ANULADA' and (creado_en at time zone 'America/Guatemala')::date = v_dia),
         ln(clave, concepto, centro, v) as (
           select 'HOS_CUENTAS_PACIENTES', 'Cargos del día a cuentas de pacientes', null::bigint, sum(total) from cg
           union all select clave, 'Ingresos ' || lower(replace(clave, 'HOS_INGRESO_', '')), centro_id, -round(v / 1.12, 2) from ing union all select 'IVA_DEBITO', 'IVA débito fiscal', null, -(v - round(v / 1.12, 2)) from ing
           union all select 'HONORARIOS_POR_PAGAR', 'Honorarios médicos cargados a cuentas', null, -sum(total) from cg where tipo = 'HONORARIO'
           union all select 'HOS_COSTO_FARMACIA', 'Costo de medicamentos e insumos despachados', null, v from cs union all select 'INVENTARIO', 'Salida de inventario de farmacia', null, -v from cs
           union all select 'HOS_CAJA', 'Anticipos y pagos en efectivo y cheque', null, caja from pg union all select 'HOS_BANCOS', 'Pagos con tarjeta, transferencia y depósito', null, banco from pg union all select 'HOS_CUENTAS_PACIENTES', 'Pagos aplicados a cuentas de pacientes', null, -(coalesce(caja, 0) + coalesce(banco, 0)) from pg
           union all select 'ASEGURADORAS_CXC', 'Facturas a aseguradoras del día', null, v from fa union all select 'HOS_CUENTAS_PACIENTES', 'Traslado a cuentas por cobrar de aseguradoras', null, -v from fa
           union all select 'HONORARIOS_POR_PAGAR', 'Participación y retención de honorarios liquidados', null, part + ret from hh union all select 'HOS_INGRESO_PARTICIPACION', 'Participación del hospital sobre honorarios', null, -part from hh union all select 'RET_ISR', 'Retención de ISR a médicos', null, -ret from hh)
    select jsonb_agg(jsonb_build_object('clave', clave, 'concepto', concepto, 'centro', centro, 'v', v)) into v_lin from ln where coalesce(v, 0) <> 0;
    v_motivo := pg_temp.sd_partida('HOSPITAL', v_dia, coalesce(v_lin, '[]')); if v_motivo is null then v_n := v_n + 1; elsif v_motivo <> 'sin movimientos' then v_aviso := v_motivo; end if;
  end loop;
  insert into sd_resultado (proceso, resultado) values ('Partidas del hospital', v_n || ' partidas' || case when v_n < 8 then ' · ' || coalesce(v_aviso, 'sin más días con cargos') else '' end);
  v_n := 0; v_aviso := null;
  for v_dia in select distinct c.fecha from public.cli_cobros c join public.salud_demo d on d.tabla = 'cli_cobros' and d.registro_id = c.id where c.fecha < v_hoy and c.partida_id is null order by 1 desc limit 8 loop
    with cs as (select * from public.cli_cobros where localidad_id = v_loc and fecha = v_dia and estado = 'PAGADO' and partida_id is null), ls as (select l.* from public.cli_cobro_lineas l join cs on cs.id = l.cobro_id),
         g as (select case when tipo in ('CONSULTA', 'RECONSULTA') then 'CLI_INGRESO_CONSULTAS' when tipo = 'PROCEDIMIENTO' then 'CLI_INGRESO_PROCEDIMIENTOS' when tipo in ('LABORATORIO', 'IMAGEN') then 'CLI_INGRESO_LAB_IMAGEN' when tipo = 'PAQUETE' then 'CLI_INGRESO_DIFERIDO' else 'CLI_INGRESO_OTROS' end clave, sum(total) v from ls where total > 0 group by 1),
         rc as (select round(sum(reconocido) / 1.12, 2) v from ls),
         ln(clave, concepto, v) as (
           select 'CLI_CAJA', 'Efectivo cobrado', sum(parte_paciente) from cs where forma = 'EFECTIVO' union all select 'CLI_BANCOS', 'Tarjeta, transferencia y cheque', sum(parte_paciente) from cs where forma in ('TARJETA', 'TRANSFERENCIA', 'CHEQUE')
           union all select 'ASEGURADORAS_CXC', 'Parte de aseguradoras', sum(parte_aseguradora) from cs
           union all select clave, 'Ingresos ' || lower(replace(clave, 'CLI_INGRESO_', '')), -round(v / 1.12, 2) from g union all select 'IVA_DEBITO', 'IVA débito fiscal', -(v - round(v / 1.12, 2)) from g
           union all select 'CLI_INGRESO_DIFERIDO', 'Sesiones de paquetes usadas', v from rc union all select 'CLI_INGRESO_CONSULTAS', 'Ingreso reconocido de paquetes', -v from rc)
    select jsonb_agg(jsonb_build_object('clave', clave, 'concepto', concepto, 'centro', null, 'v', v)) into v_lin from ln where coalesce(v, 0) <> 0;
    v_motivo := pg_temp.sd_partida('CLÍNICA', v_dia, coalesce(v_lin, '[]'));
    if v_motivo is null then v_n := v_n + 1; perform set_config('fin.clinica', 'si', true);
      update public.cli_cobros set partida_id = (select registro_id from public.salud_demo where tabla = 'partidas' and clave = 'C-' || to_char(v_dia, 'YYYYMMDD')) where localidad_id = v_loc and fecha = v_dia and estado = 'PAGADO' and partida_id is null;
      perform set_config('fin.clinica', '', true);
    else v_aviso := v_motivo; end if;
  end loop;
  insert into sd_resultado (proceso, resultado) values ('Partidas de la clínica', v_n || ' partidas' || case when v_n < 8 then ' · ' || coalesce(v_aviso, 'sin más días con cobros') else '' end);
end $demo$;
select proceso, resultado from sd_resultado order by orden;

commit;
