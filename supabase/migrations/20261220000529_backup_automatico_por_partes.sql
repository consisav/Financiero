-- 529 · Backup automático del servidor por partes (para la base grande).
--   Antes el backup automático armaba todo el respaldo en memoria dentro de una sola transacción: con la base de cientos de
--   MB el servidor se quedaba sin memoria, mantenía las tablas tomadas durante minutos y por eso se pausó y se limitó a 150 MB.
--   Ahora se genera en varios pasos cortos:
--     · Cuando llega la hora (o con «Probar ahora») se crea el backup EN PROCESO con la lista de tablas.
--     · pg_cron, cada minuto, avanza unos 20 segundos: lee las tablas de 500 en 500 por la llave primaria y guarda cada
--       página como una parte en respaldos_automaticos_partes. Así no se acumula en memoria ni bloquea las tablas.
--     · Al terminar queda EXITOSO en el historial y la pantalla copia las partes, una por una, a la carpeta de destino.
--     · Si un paso falla (el servidor se reinicia) o pasan 6 horas sin terminar, queda ERROR y espera el próximo horario.
--   Se conservan las partes de los últimos 3 backups automáticos. Reactiva el trabajo de pg_cron (estaba pausado) y deja el
--   próximo backup en su siguiente horario. Se puede ejecutar más de una vez.

alter table public.respaldos_automaticos add column if not exists partes integer not null default 0;
alter table public.respaldos_automaticos add column if not exists tablas_lista text[];
alter table public.respaldos_automaticos add column if not exists tabla_idx integer not null default 0;
alter table public.respaldos_automaticos add column if not exists llave_ultima text;
alter table public.respaldos_automaticos add column if not exists desde_pos bigint not null default 0;

create table if not exists public.respaldos_automaticos_partes (
  automatico_id bigint not null references public.respaldos_automaticos (id) on delete cascade,
  orden         integer not null,
  contenido     text not null,
  primary key (automatico_id, orden)
);
alter table public.respaldos_automaticos_partes enable row level security;   -- sin políticas: se lee con backup_automatico_trozo

-- Avanza un backup EN PROCESO durante unos segundos; al terminar lo deja EXITOSO. Devuelve el estado.
create or replace function public.backup_avanzar(p_id bigint, p_segundos integer default 20) returns text
language plpgsql volatile security definer set search_path = '' as $$
declare
  r public.respaldos_automaticos;
  t0 timestamptz := clock_timestamp();
  v_tabla text; v_filtro text; v_pk text; v_tipo text; v_cols text;
  v_json jsonb; v_ultimo text; v_n integer; v_txt text; v_total integer; v_resp bigint;
  c_pagina constant integer := 500;
begin
  select * into r from public.respaldos_automaticos where id = p_id for update;
  if r.id is null or r.estado <> 'EN PROCESO' then return coalesce(r.estado, 'no existe'); end if;
  v_total := coalesce(array_length(r.tablas_lista, 1), 0);
  loop
    if r.tabla_idx >= v_total then
      -- Fin: cierre del archivo, resultado e historial.
      insert into public.respaldos_automaticos_partes (automatico_id, orden, contenido)
      values (r.id, r.partes + 1, E'\nset session_replication_role = origin;\ncommit;\n');
      r.partes := r.partes + 1; r.bytes := r.bytes + octet_length(E'\nset session_replication_role = origin;\ncommit;\n');
      update public.respaldos_automaticos set estado = 'EXITOSO', fin = clock_timestamp(), partes = r.partes, bytes = r.bytes,
        registros = r.registros, tabla_idx = r.tabla_idx, llave_ultima = null, desde_pos = 0,
        detalle = format('%s tablas · %s registros · generado en el servidor por partes; se copia a la carpeta desde la pantalla de Backup.', v_total, r.registros)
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

    v_tabla := r.tablas_lista[r.tabla_idx + 1];
    if to_regclass(format('public.%I', v_tabla)) is null then
      r.tabla_idx := r.tabla_idx + 1; r.llave_ultima := null; r.desde_pos := 0; continue;
    end if;
    v_filtro := public.respaldo_filtro(v_tabla, r.organizacion_id, r.localidad_id);
    v_pk := null; v_tipo := null;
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
    v_txt := case when r.llave_ultima is null and r.desde_pos = 0
      then format(E'\n-- %s%s\n', v_tabla, case when v_n = 0 then ': sin registros' else '' end) else '' end;
    if v_n > 0 then
      v_cols := (select string_agg(quote_ident(c), ', ') from unnest(public.respaldo_columnas(v_tabla)) c);
      v_txt := v_txt || format(E'insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I, %L::jsonb) on conflict do nothing;\n',
        v_tabla, v_cols, v_cols, v_tabla, v_json::text);
    end if;
    if v_txt <> '' then
      insert into public.respaldos_automaticos_partes (automatico_id, orden, contenido) values (r.id, r.partes + 1, v_txt);
      r.partes := r.partes + 1; r.bytes := r.bytes + octet_length(v_txt);
    end if;
    r.registros := r.registros + v_n;
    if v_n < c_pagina then r.tabla_idx := r.tabla_idx + 1; r.llave_ultima := null; r.desde_pos := 0;
    elsif v_pk is not null then r.llave_ultima := v_ultimo;
    else r.desde_pos := r.desde_pos + v_n;
    end if;
  end loop;
  update public.respaldos_automaticos set partes = r.partes, bytes = r.bytes, registros = r.registros, tabla_idx = r.tabla_idx,
    llave_ultima = r.llave_ultima, desde_pos = r.desde_pos,
    detalle = format('Generando por partes: tabla %s de %s (%s) · %s registros.', least(r.tabla_idx + 1, v_total), v_total,
      coalesce(r.tablas_lista[r.tabla_idx + 1], '—'), r.registros)
  where id = r.id;
  update public.backup_programacion set ultimo_estado = 'EN PROCESO',
    ultimo_detalle = (select detalle from public.respaldos_automaticos where id = r.id) where id = 1;
  return 'EN PROCESO';
end;
$$;
revoke execute on function public.backup_avanzar(bigint, integer) from public, anon, authenticated;

-- Lo llama pg_cron cada minuto (y «Probar ahora» con p_forzar): continúa el backup en proceso o inicia uno cuando toca.
create or replace function public.ejecutar_backup_programado(p_forzar boolean default false) returns text
language plpgsql volatile security definer set search_path = '' as $$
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
  select * into o from public.organizaciones where id = coalesce(p.organizacion_id, (select organizacion_id from public.localidades where id = p.localidad_id));
  select * into l from public.localidades where id = p.localidad_id;
  v_alcance := coalesce('org' || (select codigo from public.organizaciones where id = p.organizacion_id), 'TODAS') || '_' ||
               coalesce('loc' || (select codigo from public.localidades where id = p.localidad_id), 'TODAS');
  insert into public.respaldos_automaticos (programado_para, organizacion_id, localidad_id, archivo, tablas, tablas_lista, detalle)
  values (case when p_forzar then now() else p.proximo end, p.organizacion_id, p.localidad_id,
          format('backup_bd_%s_%s_auto.sql', v_alcance, to_char(now() at time zone 'America/Guatemala', 'YYYYMMDD_HH24MISS')),
          coalesce(array_length(v_tablas, 1), 0), v_tablas, 'Iniciado: se genera por partes en el servidor.')
  returning id into v_id;
  v_cab := concat_ws(E'\n',
    '-- Backup de la base de datos · Financiero CONSISAV (Supabase) · AUTOMÁTICO',
    format('-- Generado: %s (hora de Guatemala) · proceso programado', to_char(now() at time zone 'America/Guatemala', 'DD/MM/YYYY HH24:MI:SS')),
    format('-- Organización: %s · Localidad: %s', coalesce(o.codigo || ' · ' || o.nombre, 'TODAS'), coalesce(l.codigo || ' · ' || l.nombre_comercial, 'TODAS')),
    format('-- Tablas: %s', coalesce(array_length(v_tablas, 1), 0)),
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
$$;
revoke execute on function public.ejecutar_backup_programado(boolean) from public, anon, authenticated;

-- Lectura de una parte para copiarla a la carpeta.
create or replace function public.backup_automatico_trozo(p_id bigint, p_orden integer) returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.es_admin() then raise exception 'Solo un administrador descarga los backups automáticos.'; end if;
  return (select contenido from public.respaldos_automaticos_partes where automatico_id = p_id and orden = p_orden);
end;
$$;
revoke execute on function public.backup_automatico_trozo(bigint, integer) from public, anon;
grant execute on function public.backup_automatico_trozo(bigint, integer) to authenticated;

-- Trabajo de pg_cron: cada minuto, activo, y el próximo backup en su siguiente horario (no de inmediato).
do $cron$
begin
  if exists (select 1 from cron.job where jobname = 'financiero-backup-programado') then
    perform cron.unschedule('financiero-backup-programado');
  end if;
  perform cron.schedule('financiero-backup-programado', '* * * * *', 'select public.ejecutar_backup_programado()');
end;
$cron$;
update public.backup_programacion
set proximo = case when activo then public.backup_siguiente(frecuencia, dia_semana, semana_mes, hora, now()) end
where id = 1 and (proximo is null or proximo < now());

-- Resultado: el trabajo activo y el próximo backup.
select j.jobname, j.schedule, j.active, (select proximo at time zone 'America/Guatemala' from public.backup_programacion where id = 1) as proximo_backup
from cron.job j where j.jobname = 'financiero-backup-programado';

notify pgrst, 'reload schema';
