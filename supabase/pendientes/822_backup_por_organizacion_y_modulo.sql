-- Script 822 · Administración › Procesos › Backup: backup total por organización y, dentro de cada una, por módulo.
--   Cada archivo queda en BK_BDD_DDMMAAAA › organización › módulo. «00 GENERAL» lleva lo compartido: las tablas generales del sistema
--   y los registros que no pertenecen a ninguna organización. Lo usan el backup manual y el automático del servidor.
--   No borra datos. Se puede ejecutar las veces que sea necesario.
alter table public.respaldos add column if not exists lote text, add column if not exists carpeta text;
alter table public.respaldos_automaticos add column if not exists resumen jsonb;
alter table public.respaldos_automaticos_partes add column if not exists carpeta text;
create index if not exists ix_respaldos_lote on public.respaldos (lote) where lote is not null;

-- Módulo al que pertenece cada tabla. Una tabla nueva que no esté prevista cae en Administración: nunca se queda sin respaldar.
create or replace function public.respaldo_modulo(p_tabla text)
returns text language sql immutable set search_path to '' as $$
  select case
    when p_tabla ~ '^(cuentas|catalogos_cuentas|catalogos_centros|centros?_.*|cuentas_(integracion|intercompania)|partidas?(_.*)?|tipos_(partida|cuenta|cierre)|transaccion(es)?_.*|objetos?_.*|cierres_(mes|contables_anteriores|preliminares)|cierre_preliminar_documentos|saldos_.*|reportes_(contables.*|gerenciales)|ejercicios_contables|libros_autorizados|consolidacion_eliminaciones|corporativo_conjuntos|diferidos|plantillas_cuentas|mig32[46]_.*|equivalencias_anteriores|replicaciones_catalogo)$' then '02 CONTABILIDAD'
    when p_tabla ~ '^(banco_.*|bancos(_.*)?|caja_.*|cajas_chicas|cuentas_bancarias|movimientos_bancarios|movimiento_(documentos|lineas)|conciliacion(es|_diferencias)|solicitudes_cheque|mig380_.*)$' then '03 CAJA Y BANCOS'
    when p_tabla ~ '^(clientes|cliente_.*|facturas?_venta(_.*)?|notas?_venta(_.*)?|cotizacion(es)?_venta(_.*)?|envios?_venta(_.*)?|recibos?_venta(_.*)?|series_recibo|vendedores|ven_.*|ventas?_.*|consignacion(es|_lineas)|contrasenas?_cobro(_.*)?|ganancia_.*|proyectos|proyecto_.*|ent_.*|tipos_precio)$' then '04 FACTURACION Y VENTAS'
    when p_tabla ~ '^(compras?(_.*)?|proveedor(es)?(_.*)?|notas?_compra(_.*)?|nota_lote_.*|orden_(compra_lineas|cotizaciones)|ordenes_compra|ingresos?_(compra|lineas)|contrasenas_pago|contrasena_documentos|clasificaciones_compra|tipos_(documento_compra|proveedor)|regimenes_isr|regularizacion(es)?_.*|parametros_compras)$' then '05 COMPRAS'
    when p_tabla ~ '^(sat_.*|cargas?_sat(_.*)?|correlativos_dte|anulaciones_dte|tipos_documento_sat_anteriores|parametros_cargas)$' then '06 INTEGRACIONES SAT'
    when p_tabla ~ '^af_' then '07 ACTIVOS FIJOS'
    when p_tabla ~ '^nom_' then '08 NOMINAS Y RRHH'
    when p_tabla ~ '^(presupuestos?(_.*)?|rubros_.*|flujo_.*|escenarios_presupuesto|disponibilidad_.*|tasas_.*)$' then '09 PRESUPUESTO Y FLUJO'
    when p_tabla ~ '^com_' then '10 IMPORTACIONES Y EXPORTACIONES'
    when p_tabla ~ '^(bodegas|productos|producto_.*|inventario_movimientos|inv_.*|documentos?_inventario(_.*)?|tomas?_fisicas?(_lineas)?|cierres?_inventario(_.*)?|historial_costo_promedio|presentaciones_producto|clasificaciones_producto|motivos_ajuste|parametros_etiquetas|tipos_(medida|producto|caracteristica|movimiento_inventario)|agro_.*)$' then '11 INVENTARIOS'
    when p_tabla ~ '^alm_' then '12 ALMACENES Y LOGISTICA'
    when p_tabla ~ '^dr_' then '13 DISTRIBUCION Y RUTAS'
    when p_tabla ~ '^cul_' then '14 CULTIVOS'
    when p_tabla ~ '^avi_' then '15 AVICOLA'
    when p_tabla ~ '^con_' then '16 CONCENTRADOS'
    when p_tabla ~ '^(cre|aho|inm)_' then '17 CREDITOS COOPERATIVA'
    when p_tabla ~ '^lot_' then '18 LOTIFICACIONES'
    when p_tabla ~ '^(hos|med|far|ceye|lab|img|salud)_' then '19 HOSPITAL'
    when p_tabla ~ '^cli_' then '20 CLINICAS MEDICAS'
    when p_tabla ~ '^can_' then '21 CANALIZACION CLIENTES'
    else '01 ADMINISTRACION' end
$$;

-- Carpeta de la organización: «04 NOMBRE»; el grupo 0 es «00 GENERAL». Sin los signos que Windows no admite en una carpeta.
create or replace function public.respaldo_carpeta(p_grupo bigint)
returns text language sql stable security definer set search_path to '' as $$
  select case when p_grupo = 0 then '00 GENERAL' else (select lpad(o.codigo::text, 2, '0') || ' ' || btrim(regexp_replace(regexp_replace(left(o.nombre, 60), '[\\/:*?"<>|[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g'), ' .') from public.organizaciones o where o.id = p_grupo) end
$$;

-- Registros de una tabla que van en cada grupo. Cada registro cae en un solo grupo: su organización o el general (0).
create or replace function public.respaldo_filtro_grupo(p_tabla text, p_grupo bigint)
returns text language plpgsql stable security definer set search_path to '' as $$
declare f text;
begin
  f := public.respaldo_filtro(p_tabla, coalesce(nullif(p_grupo, 0), -987654321), null);
  if f = 'true' then return case when p_grupo = 0 then 'true' else 'false' end; end if;
  if p_grupo <> 0 then return f; end if;
  return '(' || replace(f, '= -987654321', 'in (select id from public.organizaciones)') || ') is not true';
end $$;

-- De dónde sale la organización de cada registro: la misma ruta de respaldo_filtro, en forma de uniones para contar todo de una sola pasada.
create or replace function public.respaldo_origen(p_tabla text, p_nivel integer default 0)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare fk record; p jsonb; a text := 'a' || p_nivel; b text := 'a' || (p_nivel + 1); v_loc boolean; v_org boolean;
begin
  if p_tabla = 'organizaciones' then return jsonb_build_object('e', a || '.id', 'j', ''); end if;
  if p_tabla = 'localidades' then return jsonb_build_object('e', a || '.organizacion_id', 'j', ''); end if;
  select bool_or(column_name = 'localidad_id'), bool_or(column_name = 'organizacion_id') into v_loc, v_org from information_schema.columns where table_schema = 'public' and table_name = p_tabla;
  if v_org then return jsonb_build_object('e', a || '.organizacion_id', 'j', ''); end if;
  if v_loc then return jsonb_build_object('e', a || 'l.organizacion_id', 'j', format(' left join public.localidades %1$sl on %1$sl.id = %1$s.localidad_id', a)); end if;
  if p_nivel >= 3 then return null; end if;
  for fk in select at.attname as columna, pc.relname as padre, pa.attname as columna_padre from pg_catalog.pg_constraint k join pg_catalog.pg_class c on c.oid = k.conrelid join pg_catalog.pg_class pc on pc.oid = k.confrelid
      join pg_catalog.pg_attribute at on at.attrelid = k.conrelid and at.attnum = k.conkey[1] join pg_catalog.pg_attribute pa on pa.attrelid = k.confrelid and pa.attnum = k.confkey[1]
    where c.relnamespace = 'public'::regnamespace and c.relname = p_tabla and k.contype = 'f' and cardinality(k.conkey) = 1 and pc.relname <> p_tabla order by at.attnum loop
    p := public.respaldo_origen(fk.padre, p_nivel + 1);
    if p is not null then return jsonb_build_object('e', p ->> 'e', 'j', format(' left join public.%I %s on %s.%I = %s.%I', fk.padre, b, b, fk.columna_padre, a, fk.columna) || (p ->> 'j')); end if;
  end loop;
  return null;
end $$;

-- Cuántos registros tiene cada tabla en cada organización. Sin lista, todas las tablas.
create or replace function public.respaldo_grupos_int(p_tablas text[] default null)
returns table (grupo bigint, tabla text, filas bigint) language plpgsql stable security definer set search_path to '' as $$
declare t record; o jsonb;
begin
  for t in select c.relname::text as n from pg_catalog.pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname not in ('respaldos_automaticos', 'respaldos_automaticos_partes')
      and (p_tablas is null or c.relname = any (p_tablas)) order by 1 loop
    o := public.respaldo_origen(t.n);
    if o is null then return query execute format('select 0::bigint, %L::text, count(*) from public.%I', t.n, t.n);
    else return query execute format('select q.g, %L::text, sum(q.c)::bigint from (select coalesce(g.id, 0) as g, x.c from (select %s as org, count(*) as c from public.%I a0%s group by 1) x left join public.organizaciones g on g.id = x.org) q group by 1', t.n, o ->> 'e', t.n, o ->> 'j'); end if;
  end loop;
end $$;

-- Lista de tablas con su tamaño aproximado: la pantalla las cuenta por tandas para no pasar del tiempo permitido.
create or replace function public.respaldo_catalogo()
returns table (tabla text, modulo text, aprox bigint) language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.es_superadmin_global() then raise exception 'Solo el Super Administrador Global genera el backup por organización y módulo.' using errcode = '42501'; end if;
  return query select c.relname::text, public.respaldo_modulo(c.relname::text), greatest(c.reltuples, 0)::bigint from pg_catalog.pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname not in ('respaldos_automaticos', 'respaldos_automaticos_partes') order by 1;
end $$;
create or replace function public.respaldo_grupos(p_tablas text[])
returns table (grupo bigint, tabla text, filas bigint) language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.es_superadmin_global() then raise exception 'Solo el Super Administrador Global genera el backup por organización y módulo.' using errcode = '42501'; end if;
  return query select g.grupo, g.tabla, g.filas from public.respaldo_grupos_int(p_tablas) g where g.filas > 0;
end $$;
create or replace function public.respaldo_carpetas()
returns table (grupo bigint, carpeta text) language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.es_superadmin_global() then raise exception 'Solo el Super Administrador Global genera el backup por organización y módulo.' using errcode = '42501'; end if;
  return query select 0::bigint, public.respaldo_carpeta(0) union all (select o.id, public.respaldo_carpeta(o.id) from public.organizaciones o order by o.codigo);
end $$;

-- Una página de registros de un grupo, por la llave primaria (o por posición si la tabla no tiene una sola llave).
create or replace function public.respaldo_grupo_pagina_int(p_tabla text, p_grupo bigint, p_despues text, p_desde bigint, p_cantidad integer)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_pk text; v_tipo text; v_filtro text; v_filas jsonb; v_ultimo text; v_n bigint; c integer := least(greatest(coalesce(p_cantidad, 1000), 1), 5000);
begin
  if p_tabla in ('respaldos_automaticos', 'respaldos_automaticos_partes') or to_regclass(format('public.%I', p_tabla)) is null then raise exception 'La tabla % no se respalda.', p_tabla; end if;
  select a.attname::text, pg_catalog.format_type(a.atttypid, a.atttypmod) into v_pk, v_tipo from pg_catalog.pg_index i join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
  where i.indrelid = format('public.%I', p_tabla)::regclass and i.indisprimary and i.indnatts = 1;
  v_filtro := public.respaldo_filtro_grupo(p_tabla, p_grupo);
  if v_pk is not null then
    execute format('select coalesce(jsonb_agg(to_jsonb(t) order by t.%1$I), ''[]''::jsonb), (array_agg(t.%1$I::text order by t.%1$I desc))[1], count(*) from (select * from public.%2$I where (%3$s) %4$s order by %1$I limit %5$s) t',
      v_pk, p_tabla, v_filtro, case when p_despues is null then '' else format('and %I > %L::%s', v_pk, p_despues, v_tipo) end, c) into v_filas, v_ultimo, v_n;
  else
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb), count(*) from (select * from public.%I where %s order by ctid limit %s offset %s) t', p_tabla, v_filtro, c, greatest(coalesce(p_desde, 0), 0)) into v_filas, v_n;
  end if;
  return jsonb_build_object('filas', v_filas, 'ultimo', v_ultimo, 'llave', v_pk is not null, 'n', v_n);
end $$;
create or replace function public.respaldo_grupo_pagina(p_tabla text, p_grupo bigint, p_despues text default null, p_desde bigint default 0, p_cantidad integer default 1000)
returns jsonb language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.es_superadmin_global() then raise exception 'Solo el Super Administrador Global genera el backup por organización y módulo.' using errcode = '42501'; end if;
  return public.respaldo_grupo_pagina_int(p_tabla, p_grupo, p_despues, p_desde, p_cantidad);
end $$;

-- ================= Backup automático del servidor =================
-- Inicia el backup programado (o «Probar ahora») y cada minuto lo continúa.
CREATE OR REPLACE FUNCTION public.ejecutar_backup_programado(p_forzar boolean DEFAULT false)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p public.backup_programacion;
  r public.respaldos_automaticos;
  v_id bigint; v_resp bigint; v_motivo text; v_alcance text; v_tablas text[]; v_cab text;
  o public.organizaciones; l public.localidades;
begin
  select * into p from public.backup_programacion where id = 1 for update skip locked;
  if p.id is null then return 'ocupado'; end if;

  -- 1) Un backup a medias: se continúa, salvo que un paso haya fallado o lleve demasiado tiempo.
  select * into r from public.respaldos_automaticos where estado = 'EN PROCESO' order by id desc limit 1;
  if r.id is not null then
    if r.tablas_lista is null then
      v_motivo := 'Backup interrumpido con el método anterior (en una sola transacción).';
    elsif r.inicio < now() - interval '6 hours' then
      v_motivo := 'El backup no terminó en 6 horas; queda para el próximo horario.';
    elsif exists (select 1 from cron.job_run_details d join cron.job j on j.jobid = d.jobid
                  where j.jobname = 'financiero-backup-programado' and d.start_time >= r.inicio and d.status = 'failed') then
      v_motivo := 'Un paso del backup falló (el servidor se reinició o se canceló la consulta); queda para el próximo horario. '
        || coalesce('Último error: ' || (select left(d.return_message, 300) from cron.job_run_details d join cron.job j on j.jobid = d.jobid
           where j.jobname = 'financiero-backup-programado' and d.start_time >= r.inicio and d.status = 'failed' order by d.start_time desc limit 1), '');
    end if;
    if v_motivo is null then
      if p_forzar then return 'EN PROCESO'; end if;   -- «Probar ahora» no espera: lo avanza pg_cron
      return public.backup_avanzar(r.id);
    end if;
    delete from public.respaldos_automaticos_partes where automatico_id = r.id;
    update public.respaldos_automaticos set estado = 'ERROR', fin = clock_timestamp(), partes = 0, detalle = v_motivo where id = r.id;
    insert into public.respaldos (organizacion_id, localidad_id, archivo, ruta, tablas, registros, bytes, origen, estado, detalle, automatico_id)
    values (r.organizacion_id, r.localidad_id, coalesce(r.archivo, '(sin archivo)'), 'SERVIDOR (Supabase)', 0, 0, 0, 'AUTOMÁTICO', 'ERROR', v_motivo, r.id)
    returning id into v_resp;
    update public.respaldos_automaticos set respaldo_id = v_resp where id = r.id;
    update public.backup_programacion set ultimo = now(), ultimo_estado = 'ERROR', ultimo_detalle = v_motivo where id = 1;
    return 'ERROR';
  end if;

  -- 2) ¿Toca un backup nuevo?
  if not p_forzar and (not p.activo or p.proximo is null or p.proximo > now()) then return 'no toca'; end if;
  select array_agg(table_name::text order by table_name) into v_tablas from information_schema.tables
  where table_schema = 'public' and table_type = 'BASE TABLE' and table_name not in ('respaldos_automaticos', 'respaldos_automaticos_partes');
  -- Por organización y módulo (script 822): la lista de grupos se prepara en el primer paso. Una sola localidad sigue en un archivo.
  if p.localidad_id is null then v_tablas := array['*']; end if;
  select * into o from public.organizaciones where id = coalesce(p.organizacion_id, (select organizacion_id from public.localidades where id = p.localidad_id));
  select * into l from public.localidades where id = p.localidad_id;
  v_alcance := coalesce('org' || (select codigo from public.organizaciones where id = p.organizacion_id), 'TODAS') || '_' ||
               coalesce('loc' || (select codigo from public.localidades where id = p.localidad_id), 'TODAS');
  insert into public.respaldos_automaticos (programado_para, organizacion_id, localidad_id, archivo, tablas, tablas_lista, detalle)
  values (case when p_forzar then now() else p.proximo end, p.organizacion_id, p.localidad_id,
          format('backup_bd_%s_%s_auto.sql', v_alcance, to_char(now() at time zone 'America/Guatemala', 'YYYYMMDD_HH24MISS')),
          case when v_tablas = array['*'] then 0 else coalesce(array_length(v_tablas, 1), 0) end, v_tablas, 'Iniciado: se genera por partes en el servidor.')
  returning id into v_id;
  v_cab := concat_ws(E'\n',
    '-- Backup de la base de datos · Financiero CONSISAV (Supabase) · AUTOMÁTICO',
    format('-- Generado: %s (hora de Guatemala) · proceso programado', to_char(now() at time zone 'America/Guatemala', 'DD/MM/YYYY HH24:MI:SS')),
    format('-- Organización: %s · Localidad: %s', coalesce(o.codigo || ' · ' || o.nombre, 'TODAS'), coalesce(l.codigo || ' · ' || l.nombre_comercial, 'TODAS')),
    case when v_tablas = array['*'] then '-- Por organización y módulo' else format('-- Tablas: %s', coalesce(array_length(v_tablas, 1), 0)) end,
    '-- Restaurar: abrir el SQL Editor del proyecto en Supabase, pegar este archivo y ejecutarlo.',
    '-- La estructura (tablas y funciones) se crea con los scripts de supabase/migrations.',
    '', 'begin;', 'set session_replication_role = replica;', '');
  insert into public.respaldos_automaticos_partes (automatico_id, orden, contenido) values (v_id, 0, v_cab);
  update public.respaldos_automaticos set bytes = octet_length(v_cab) where id = v_id;
  update public.backup_programacion set ultimo = now(), ultimo_estado = 'EN PROCESO', ultimo_detalle = 'Iniciado: se genera por partes en el servidor.',
    proximo = case when p_forzar then proximo when activo then public.backup_siguiente(frecuencia, dia_semana, semana_mes, hora, greatest(now(), coalesce(proximo, now()))) end
  where id = 1;
  -- «Probar ahora» solo lo inicia (la pantalla no espera); pg_cron lo avanza cada minuto.
  if p_forzar then return 'EN PROCESO'; end if;
  return public.backup_avanzar(v_id);
end;
$function$;

-- Avanza el backup en curso unos segundos: escribe cada página con la carpeta de su organización y módulo.
CREATE OR REPLACE FUNCTION public.backup_avanzar(p_id bigint, p_segundos integer DEFAULT 20)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r public.respaldos_automaticos;
  t0 timestamptz := clock_timestamp();
  v_tabla text; v_filtro text; v_pk text; v_tipo text; v_cols text;
  v_json jsonb; v_ultimo text; v_n integer; v_txt text; v_total integer; v_resp bigint;
  c_pagina integer := 500;
  v_grupo bigint; v_carpeta text; v_pag jsonb; v_x jsonb;
begin
  select * into r from public.respaldos_automaticos where id = p_id for update;
  if r.id is null or r.estado <> 'EN PROCESO' then return coalesce(r.estado, 'no existe'); end if;
  -- Lista por organización y módulo: «grupo|tabla», solo lo que tiene registros (script 822).
  if r.tablas_lista = array['*'] then
    select array_agg(g.grupo || '|' || g.tabla order by coalesce(o.codigo, 0), g.grupo, public.respaldo_modulo(g.tabla), g.tabla), count(distinct g.tabla) into r.tablas_lista, r.tablas
    from public.respaldo_grupos_int() g left join public.organizaciones o on o.id = g.grupo where g.filas > 0 and (r.organizacion_id is null or g.grupo in (0, r.organizacion_id));
    r.resumen := '{}'::jsonb;
    update public.respaldos_automaticos set tablas_lista = r.tablas_lista, tablas = r.tablas, resumen = r.resumen where id = r.id;
  end if;
  if r.resumen is not null then c_pagina := 2000; end if;
  v_total := coalesce(array_length(r.tablas_lista, 1), 0);
  loop
    if r.tabla_idx >= v_total then
      -- Fin: cierre del archivo, resultado e historial.
      insert into public.respaldos_automaticos_partes (automatico_id, orden, contenido)
      values (r.id, r.partes + 1, E'\nset session_replication_role = origin;\ncommit;\n');
      r.partes := r.partes + 1; r.bytes := r.bytes + octet_length(E'\nset session_replication_role = origin;\ncommit;\n');
      update public.respaldos_automaticos set estado = 'EXITOSO', fin = clock_timestamp(), partes = r.partes, bytes = r.bytes,
        registros = r.registros, tabla_idx = r.tabla_idx, llave_ultima = null, desde_pos = 0, resumen = r.resumen,
        detalle = case when r.resumen is null then format('%s tablas · %s registros · generado en el servidor por partes; se copia a la carpeta desde la pantalla de Backup.', v_total, r.registros)
          else format('%s organizaciones · %s módulos · %s tablas · %s registros · generado en el servidor; se copia a la carpeta desde la pantalla de Backup.',
            (select count(distinct split_part(k, '/', 1)) from jsonb_object_keys(r.resumen) k where k not like '00 %'), (select count(*) from jsonb_object_keys(r.resumen) k), r.tablas, r.registros) end
      where id = r.id;
      insert into public.respaldos (organizacion_id, localidad_id, archivo, ruta, tablas, registros, bytes, origen, estado, detalle, automatico_id)
      select organizacion_id, localidad_id, archivo, 'SERVIDOR (Supabase)', tablas, registros, bytes, 'AUTOMÁTICO', estado, detalle, id
      from public.respaldos_automaticos where id = r.id returning id into v_resp;
      update public.respaldos_automaticos set respaldo_id = v_resp where id = r.id;
      update public.backup_programacion set ultimo = now(), ultimo_estado = 'EXITOSO',
        ultimo_detalle = (select detalle from public.respaldos_automaticos where id = r.id) where id = 1;
      -- Solo los últimos 3 conservan su contenido (los anteriores ya se copiaron a la carpeta).
      delete from public.respaldos_automaticos_partes where automatico_id not in (
        select id from public.respaldos_automaticos where estado = 'EXITOSO' and (partes > 0 or contenido is not null) order by inicio desc limit 3);
      update public.respaldos_automaticos set contenido = null, partes = 0
      where (partes > 0 or contenido is not null) and id not in (
        select id from public.respaldos_automaticos where estado = 'EXITOSO' and (partes > 0 or contenido is not null) order by inicio desc limit 3);
      return 'EXITOSO';
    end if;
    exit when clock_timestamp() - t0 > make_interval(secs => p_segundos);

    v_tabla := r.tablas_lista[r.tabla_idx + 1]; v_grupo := null; v_carpeta := null;
    if position('|' in v_tabla) > 0 then
      v_grupo := split_part(v_tabla, '|', 1)::bigint; v_tabla := split_part(v_tabla, '|', 2);
      v_carpeta := public.respaldo_carpeta(v_grupo) || '/' || public.respaldo_modulo(v_tabla);
    end if;
    if to_regclass(format('public.%I', v_tabla)) is null then
      r.tabla_idx := r.tabla_idx + 1; r.llave_ultima := null; r.desde_pos := 0; continue;
    end if;
    v_pk := null; v_tipo := null;
    if v_grupo is not null then
      v_pag := public.respaldo_grupo_pagina_int(v_tabla, v_grupo, r.llave_ultima, r.desde_pos, c_pagina);
      v_json := v_pag -> 'filas'; v_ultimo := v_pag ->> 'ultimo'; v_n := (v_pag ->> 'n')::integer; if (v_pag ->> 'llave')::boolean then v_pk := 'id'; end if;
    else
    v_filtro := public.respaldo_filtro(v_tabla, r.organizacion_id, r.localidad_id);
    select a.attname::text, pg_catalog.format_type(a.atttypid, a.atttypmod) into v_pk, v_tipo
    from pg_catalog.pg_index i join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
    where i.indrelid = format('public.%I', v_tabla)::regclass and i.indisprimary and i.indnatts = 1;
    if v_pk is not null then
      execute format('select coalesce(jsonb_agg(to_jsonb(t) order by t.%1$I), ''[]''::jsonb), (array_agg(t.%1$I::text order by t.%1$I desc))[1], count(*) '
        || 'from (select * from public.%2$I where (%3$s) and ($1 is null or %1$I > $1::%4$s) order by %1$I limit %5$s) t',
        v_pk, v_tabla, v_filtro, v_tipo, c_pagina) into v_json, v_ultimo, v_n using r.llave_ultima;
    else
      execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb), count(*) from (select * from public.%I where %s order by 1 limit %s offset %s) t',
        v_tabla, v_filtro, c_pagina, r.desde_pos) into v_json, v_n;
    end if;
    end if;
    v_txt := case when r.llave_ultima is null and r.desde_pos = 0
      then format(E'\n-- %s%s\n', v_tabla, case when v_n = 0 then ': sin registros' else '' end) else '' end;
    if v_n > 0 then
      v_cols := (select string_agg(quote_ident(c), ', ') from unnest(public.respaldo_columnas(v_tabla)) c);
      v_txt := v_txt || format(E'insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I, %L::jsonb) on conflict do nothing;\n',
        v_tabla, v_cols, v_cols, v_tabla, v_json::text);
    end if;
    if v_txt <> '' then
      insert into public.respaldos_automaticos_partes (automatico_id, orden, contenido, carpeta) values (r.id, r.partes + 1, v_txt, v_carpeta);
      r.partes := r.partes + 1; r.bytes := r.bytes + octet_length(v_txt);
    end if;
    r.registros := r.registros + v_n;
    if v_carpeta is not null then
      v_x := coalesce(r.resumen -> v_carpeta, '{"t": 0, "r": 0, "b": 0}'::jsonb);
      r.resumen := r.resumen || jsonb_build_object(v_carpeta, jsonb_build_object('t', (v_x ->> 't')::bigint + case when r.llave_ultima is null and r.desde_pos = 0 then 1 else 0 end, 'r', (v_x ->> 'r')::bigint + v_n, 'b', (v_x ->> 'b')::bigint + octet_length(v_txt)));
    end if;
    if v_n < c_pagina then r.tabla_idx := r.tabla_idx + 1; r.llave_ultima := null; r.desde_pos := 0;
    elsif v_pk is not null then r.llave_ultima := v_ultimo;
    else r.desde_pos := r.desde_pos + v_n;
    end if;
  end loop;
  update public.respaldos_automaticos set partes = r.partes, bytes = r.bytes, registros = r.registros, tabla_idx = r.tabla_idx,
    llave_ultima = r.llave_ultima, desde_pos = r.desde_pos, resumen = r.resumen,
    detalle = case when v_carpeta is not null then format('Generando: %s · %s · paso %s de %s · %s registros.', replace(v_carpeta, '/', ' › '), v_tabla, least(r.tabla_idx + 1, v_total), v_total, r.registros)
      else format('Generando por partes: tabla %s de %s (%s) · %s registros.', least(r.tabla_idx + 1, v_total), v_total,
      coalesce(r.tablas_lista[r.tabla_idx + 1], '—'), r.registros) end
  where id = r.id;
  update public.backup_programacion set ultimo_estado = 'EN PROCESO',
    ultimo_detalle = (select detalle from public.respaldos_automaticos where id = r.id) where id = 1;
  return 'EN PROCESO';
end;
$function$;

-- Archivos que salen de un backup automático: uno por organización y módulo, con las partes que lo forman.
create or replace function public.backup_automatico_indice(p_id bigint)
returns table (carpeta text, desde integer, hasta integer, tablas bigint, registros bigint, bytes bigint) language plpgsql stable security definer set search_path to '' as $$
begin
  if not exists (select 1 from public.respaldos_automaticos a where a.id = p_id and public.respaldo_permitido(a.organizacion_id, a.localidad_id)) then raise exception 'Tu usuario no puede copiar este backup.' using errcode = '42501'; end if;
  return query select p.carpeta, min(p.orden), max(p.orden), (a.resumen -> p.carpeta ->> 't')::bigint, (a.resumen -> p.carpeta ->> 'r')::bigint, (a.resumen -> p.carpeta ->> 'b')::bigint
    from public.respaldos_automaticos_partes p join public.respaldos_automaticos a on a.id = p.automatico_id where p.automatico_id = p_id and p.carpeta is not null group by p.carpeta, a.resumen order by 2;
end $$;

-- Un backup automático solo lo lee quien puede respaldar ese alcance (el de toda la base, el Super Administrador Global).
do $$ declare r record; d text; begin
  for r in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('backup_automatico_contenido', 'backup_automatico_parte', 'backup_automatico_trozo', 'backup_copiado') loop
    d := replace(pg_get_functiondef(r.oid), chr(13), '');
    if d not like '%respaldo_permitido%' then
      if d not like '%if not public.es_admin() then%' then raise exception 'La función % cambió: revisa el script 822.', r.oid::regprocedure; end if;
      execute replace(d, 'if not public.es_admin() then', 'if not exists (select 1 from public.respaldos_automaticos a where a.id = p_id and public.respaldo_permitido(a.organizacion_id, a.localidad_id)) then');
    end if;
  end loop;
end $$;

revoke all on function public.respaldo_modulo(text), public.respaldo_carpeta(bigint), public.respaldo_filtro_grupo(text, bigint), public.respaldo_origen(text, integer), public.respaldo_grupos_int(text[]), public.respaldo_grupo_pagina_int(text, bigint, text, bigint, integer) from public, anon, authenticated;
revoke all on function public.ejecutar_backup_programado(boolean), public.backup_avanzar(bigint, integer) from public, anon, authenticated;
revoke all on function public.respaldo_catalogo(), public.respaldo_grupos(text[]), public.respaldo_carpetas(), public.respaldo_grupo_pagina(text, bigint, text, bigint, integer), public.backup_automatico_indice(bigint) from public, anon;
grant execute on function public.respaldo_catalogo(), public.respaldo_grupos(text[]), public.respaldo_carpetas(), public.respaldo_grupo_pagina(text, bigint, text, bigint, integer), public.backup_automatico_indice(bigint) to authenticated;
notify pgrst, 'reload schema';
