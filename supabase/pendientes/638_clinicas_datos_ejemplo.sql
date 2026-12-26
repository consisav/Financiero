-- 638 · Clínicas médicas: datos de EJEMPLO para la empresa 1-01 (organización 1, localidad 1).
-- Escenario completo: catálogos, registros y procesos, con al menos 8 registros en cada uno. Todos los nombres, teléfonos y documentos son ficticios.
-- Comparte médicos, aseguradoras y pacientes con el 637, pero también funciona sin él. Se puede ejecutar de nuevo (después repite el 639).
-- Todo lo creado queda anotado en public.salud_demo y se retira con el script 640.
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

select public.med_asegurar_catalogos(pg_temp.sd_loc()), public.cli_asegurar_catalogos(pg_temp.sd_loc());
select pg_temp.sd_limpiar('CLINICA');
-- ===================== Catálogos =====================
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
select pg_temp.sd_cargar('CATALOGO', 'cli_consultorios', 'codigo,nombre,sede,especialidad_id,equipo,activo', $j$[
["1","+","CLÍNICA DE MEDICINA INTERNA","EDIFICIO CENTRAL","@@hos_especialidades:2","Balanza, tensiómetro y electrocardiógrafo",true],
["2","+","CLÍNICA DE CIRUGÍA","EDIFICIO CENTRAL","@@hos_especialidades:3","Camilla, lámpara y equipo de curación",true],
["3","+","CLÍNICA DE PEDIATRÍA","EDIFICIO CENTRAL","@@hos_especialidades:4","Infantómetro, balanza pediátrica y nebulizador",true],
["4","+","CLÍNICA DE GINECOLOGÍA","EDIFICIO CENTRAL","@@hos_especialidades:5","Mesa ginecológica, ultrasonido y colposcopio",true],
["5","+","CLÍNICA DE TRAUMATOLOGÍA","EDIFICIO CENTRAL","@@hos_especialidades:6","Negatoscopio, sierra de yeso y vendajes",true],
["6","+","CLÍNICA DEL DOLOR","TORRE NORTE","@@hos_especialidades:8","Ultrasonido para infiltraciones",true],
["7","+","CLÍNICA RESPIRATORIA","TORRE NORTE","@@hos_especialidades:9","Espirómetro y oxímetro",true],
["8","+","CLÍNICA DE ATENCIÓN GENERAL","TORRE NORTE","@@hos_especialidades:10","Equipo de diagnóstico y sutura menor",true]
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
["6","OMEPRAZOL","CÁPSULA","20 MG","ORAL","1 CÁPSULA EN AYUNAS",true],
["7","LORATADINA","TABLETA","10 MG","ORAL","1 TABLETA CADA 24 HORAS",true],
["8","SALBUTAMOL","INHALADOR","100 MCG","INHALADA","2 INHALACIONES CADA 6 HORAS",true],
["9","PRENATALES CON HIERRO","TABLETA","60 MG","ORAL","1 TABLETA CADA 24 HORAS",true],
["10","ATORVASTATINA","TABLETA","20 MG","ORAL","1 TABLETA POR LA NOCHE",true]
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
["1","DM-V1","VARICELA","1RA",12,"INTRAMUSCULAR",450,true],
["2","DM-V2","VARICELA","2DA",48,"INTRAMUSCULAR",450,true],
["3","DM-V3","HEPATITIS A","1RA",12,"INTRAMUSCULAR",380,true],
["4","DM-V4","HEPATITIS A","2DA",18,"INTRAMUSCULAR",380,true],
["5","DM-V5","MENINGOCOCO","ÚNICA",24,"INTRAMUSCULAR",850,true],
["6","DM-V6","HEXAVALENTE","1RA",2,"INTRAMUSCULAR",620,true],
["7","DM-V7","HERPES ZÓSTER","1RA",600,"INTRAMUSCULAR",1900,true],
["8","DM-V8","FIEBRE AMARILLA","ÚNICA",12,"INTRAMUSCULAR",520,true]
]$j$);
-- ===================== Registros y procesos =====================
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
["V60","@hos_pacientes:RN3","@hos_medicos:3","@cli_consultorios:3","@@cli_servicios:CEX-02",null,null,"dh-10","09:30",40,"CONTROL DE CRECIMIENTO","ATENDIDA","hoy-13 15:30","dh-10 09:22","dh-10 09:40","dh-10 10:03"],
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
["V60","@cli_citas:V60","@hos_pacientes:RN3","@hos_medicos:3","dh-10 09:40",3.78,52,null,128,34,36.6,98,null,"CONTROL DE CRECIMIENTO","Paciente consulta por control de crecimiento, de evolución reciente y sin otros síntomas de alarma.","Paciente activo, hidratado, orofaringe y tímpanos evaluados, tórax sin tiraje.","Tratamiento indicado, medidas generales y control según evolución.","Regresar de inmediato si presenta fiebre alta, dolor intenso o dificultad para respirar.","dh+20","CERRADA","SISTEMA"],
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
["V49","@cli_consultas:V49","Z34.9","Supervisión de embarazo normal","PRINCIPAL","NUEVO"],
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
["V64-0","@cli_consultas:V64","AMOXICILINA","CÁPSULA 500 MG","1 CÁPSULA","CADA 8 HORAS","7 DÍAS","ORAL","21 CÁPSULAS","Completar el tratamiento"],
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
["V79",false],
["V80",false],
["V81",false],
["V82",false],
["V83",false],
["V84",false],
["V86",false],
["V87",false],
["V88",false]
]$j$);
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
["V52","dh-12","@hos_pacientes:3","@cli_citas:V52","@cli_consultas:V52","@hos_aseguradoras:3","SERVICIOS",645,112.5,532.5,"TRANSFERENCIA","REF-5059","CF","ESTEBAN QUIROA MÉNDEZ","PAGADO","CAJERO DE EJEMPLO 1","@cli_cierres_caja:C12","@cli_reclamos:R3"],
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
["V33-1","@cli_cobros:V33","@cli_servicios:3","PROCEDIMIENTO","ESPIROMETRÍA","@hos_medicos:7",1,380,380,76,304,null,0,"@cli_honorarios:MES7"],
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
["V77-0","@cli_cobros:V77","@@cli_servicios:CEX-02","CONSULTA","CONSULTA DE ESPECIALIDAD","@hos_medicos:7",1,400,400,100,300,null,0,"@cli_honorarios:MES7"],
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
]$j$);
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
["X1","RECLAMO CLÍNICA","@cli_reclamos:A1","SEGUROS LA CEIBA","hoy-1",117.37,99,"ESTIMACIÓN","Saldo con más de 90 días"],
["X2","RECLAMO CLÍNICA","@cli_reclamos:A2","ASEGURADORA LOS CEREZOS","hoy-2",192.5,100,"ESTIMACIÓN","Saldo con más de 90 días"],
["X3","RECLAMO CLÍNICA","@cli_reclamos:A3","SEGUROS MONTE VERDE","hoy-3",155.6,101,"ESTIMACIÓN","Saldo con más de 90 días"],
["X4","RECLAMO CLÍNICA","@cli_reclamos:A4","VIDA Y SALUD DEL ISTMO","hoy-4",183.3,102,"ESTIMACIÓN","Saldo con más de 90 días"],
["X5","RECLAMO CLÍNICA","@cli_reclamos:A5","SEGUROS ALTIPLANO","hoy-5",125.84,103,"ESTIMACIÓN","Saldo con más de 90 días"],
["X6","RECLAMO CLÍNICA","@cli_reclamos:A6","PROTECCIÓN MÉDICA DEL SUR","hoy-6",77.55,104,"ESTIMACIÓN","Saldo con más de 90 días"],
["X7","RECLAMO CLÍNICA","@cli_reclamos:A7","SEGUROS LAGO AZUL","hoy-7",910,105,"CASTIGO","Agotadas las gestiones de cobro"],
["X8","RECLAMO CLÍNICA","@cli_reclamos:A8","COBERTURA FAMILIAR DEL VALLE","hoy-8",347.5,106,"ESTIMACIÓN","Saldo con más de 90 días"]
]$j$);
select pg_temp.sd_cargar('CLINICA', 'med_mantenimientos', 'equipo,activo_codigo,area_id,tipo,programado,realizado,proveedor,tecnico,costo,falla,trabajo,estado,fuera_de_servicio,proximo', $j$[
["C1","ELECTROCARDIÓGRAFO","DEMO-CL1","@@hos_areas:5","PREVENTIVO","hoy-40","hoy-39","BIOMÉDICA DEL VALLE (EJEMPLO)","ING. SERGIO LÓPEZ",650,null,"Limpieza, ajuste y pruebas de funcionamiento.","REALIZADO",false,"hoy+140"],
["C2","ULTRASONIDO DE CLÍNICA","DEMO-CL2","@@hos_areas:5","CALIBRACIÓN","hoy-26","hoy-25","BIOMÉDICA DEL VALLE (EJEMPLO)","ING. SERGIO LÓPEZ",1900,null,"Limpieza, ajuste y pruebas de funcionamiento.","REALIZADO",false,"hoy+154"],
["C3","ESPIRÓMETRO","DEMO-CL3","@@hos_areas:5","CALIBRACIÓN","hoy-18","hoy-17","BIOMÉDICA DEL VALLE (EJEMPLO)","ING. SERGIO LÓPEZ",480,null,"Limpieza, ajuste y pruebas de funcionamiento.","REALIZADO",false,"hoy+162"],
["C4","COLPOSCOPIO","DEMO-CL4","@@hos_areas:5","CORRECTIVO","hoy-10","hoy-9","BIOMÉDICA DEL VALLE (EJEMPLO)","ING. SERGIO LÓPEZ",1350,"Falla reportada por la clínica.","Limpieza, ajuste y pruebas de funcionamiento.","REALIZADO",false,"hoy+170"],
["C5","BALANZA PEDIÁTRICA","DEMO-CL5","@@hos_areas:5","VERIFICACIÓN","hoy-2",null,"BIOMÉDICA DEL VALLE (EJEMPLO)","ING. SERGIO LÓPEZ",0,null,null,"PROGRAMADO",false,null],
["C6","NEBULIZADOR","DEMO-CL6","@@hos_areas:5","CORRECTIVO","hoy",null,"BIOMÉDICA DEL VALLE (EJEMPLO)","ING. SERGIO LÓPEZ",220,"Falla reportada por la clínica.",null,"EN PROCESO",true,null],
["C7","SIERRA DE YESO","DEMO-CL7","@@hos_areas:5","PREVENTIVO","hoy+9",null,"BIOMÉDICA DEL VALLE (EJEMPLO)","ING. SERGIO LÓPEZ",0,null,null,"PROGRAMADO",false,null],
["C8","REFRIGERADORA DE VACUNAS","DEMO-CL8","@@hos_areas:5","VERIFICACIÓN","hoy+12",null,"BIOMÉDICA DEL VALLE (EJEMPLO)","ING. SERGIO LÓPEZ",0,null,null,"PROGRAMADO",false,null]
]$j$);
select 'Clínicas listo' as resultado, tabla, count(*) as registros from public.salud_demo group by tabla order by tabla;
commit;
