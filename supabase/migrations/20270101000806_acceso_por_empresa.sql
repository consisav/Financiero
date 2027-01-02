-- 806 · Acceso por empresa
-- Cada usuario consulta y modifica solo las empresas (localidades) que tiene asignadas. Antes el permiso abarcaba todo el grupo
-- y, en varias tablas, a cualquier usuario activo. El Super Administrador Global conserva todo; el Super Administrador de un grupo, su grupo.
-- Tres barreras: 1) regla restrictiva por tabla, 2) control de escritura también dentro de los procesos internos,
-- 3) control de empresa en las funciones de consulta que reciben la empresa o un registro.
-- Repetible. Si se vuelve a ejecutar un script viejo que recree funciones, o se crean tablas con localidad_id, volver a ejecutar este.
set lock_timeout = '8s';

-- ---------- Funciones de apoyo ----------
create or replace function public.mis_localidades() returns bigint[] language sql stable security definer set search_path to '' as $f$
  select coalesce(array_agg(distinct s.x), '{}'::bigint[]) from (
    select e.localidad_id x from public.perfil_empresas e join public.perfiles p on p.id = e.perfil_id
    where e.perfil_id = (select auth.uid()) and e.activo and p.activo
    union all
    select l.id from public.localidades l join public.perfiles p on p.id = (select auth.uid()) and p.activo
    where l.organizacion_id = any (public.organizaciones_super_de(p.id))) s;
$f$;

-- Grupos en los que el usuario es Super Administrador.
create or replace function public.mis_grupos() returns bigint[] language sql stable security definer set search_path to '' as $f$
  select public.organizaciones_super_de((select auth.uid()));
$f$;

-- Verdadero sin usuario de la app (procesos programados, enlaces públicos y editor SQL), para el Global y en las empresas asignadas.
create or replace function public.empresa_permitida(p_loc bigint) returns boolean language sql stable security definer set search_path to '' as $f$
  select p_loc is null or (select auth.uid()) is null or public.es_superadmin_global() or p_loc = any (public.mis_localidades());
$f$;

create or replace function public.empresa_mia(p_loc bigint) returns bigint language sql stable security definer set search_path to '' as $f$
  select case when public.empresa_permitida(p_loc) then p_loc end;
$f$;

create or replace function public.exigir_empresa(p_loc bigint) returns void language plpgsql stable security definer set search_path to '' as $f$
begin
  if not public.empresa_permitida(p_loc) then raise exception 'No tienes acceso a esa empresa.' using errcode = '42501'; end if;
end $f$;

create or replace function public.empresa_de(p_tabla text, p_id bigint) returns bigint language plpgsql stable security definer set search_path to '' as $f$
declare v bigint;
begin
  if p_id is not null then execute format('select localidad_id from public.%I where id = $1', p_tabla) into v using p_id; end if;
  return v;
end $f$;
revoke all on function public.empresa_de(text, bigint) from public, anon, authenticated;

create or replace function public.exigir_de(p_tabla text, p_id bigint) returns void language plpgsql stable security definer set search_path to '' as $f$
begin
  if (select auth.uid()) is null or public.es_superadmin_global() then return; end if;
  perform public.exigir_empresa(public.empresa_de(p_tabla, p_id));
end $f$;

create or replace function public.registro_mio(p_tabla text, p_id bigint) returns bigint language plpgsql stable security definer set search_path to '' as $f$
begin
  if (select auth.uid()) is null or public.es_superadmin_global() or public.empresa_permitida(public.empresa_de(p_tabla, p_id)) then return p_id; end if;
  return null;
end $f$;
revoke all on function public.exigir_de(text, bigint), public.registro_mio(text, bigint) from public, anon;
grant execute on function public.exigir_de(text, bigint), public.registro_mio(text, bigint), public.exigir_empresa(bigint), public.empresa_mia(bigint),
  public.empresa_permitida(bigint), public.mis_localidades(), public.mis_grupos() to authenticated, service_role;

-- ---------- 2) Control de escritura ----------
create or replace function public.limitar_empresa() returns trigger language plpgsql security definer set search_path to '' as $f$
declare v_uid uuid := (select auth.uid()); v_c text; v_l text;
begin
  if v_uid is not null then
    -- La lista se calcula una vez por operación y usuario.
    v_c := current_setting('fin.mis_empresas', true);
    if v_c is null or split_part(v_c, '|', 1) <> v_uid::text then
      v_l := case when public.es_superadmin_global() then '*' else ',' || array_to_string(public.mis_localidades(), ',') || ',' end;
      v_c := v_uid::text || '|' || v_l; perform set_config('fin.mis_empresas', v_c, true);
    end if;
    v_l := split_part(v_c, '|', 2);
    if v_l <> '*' then
      if tg_op <> 'DELETE' and new.localidad_id is not null and position(',' || new.localidad_id || ',' in v_l) = 0
         or tg_op <> 'INSERT' and old.localidad_id is not null and position(',' || old.localidad_id || ',' in v_l) = 0 then
        raise exception 'No tienes acceso a esa empresa.' using errcode = '42501';
      end if;
    end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $f$;

-- ---------- 1) Regla por tabla ----------
do $do$
declare r record; v text; v_dueno constant text[] := array['perfiles', 'perfil_empresas', 'acceso_sistemas'];
  v_resp constant text[] := array['respaldos', 'respaldos_automaticos', 'backup_programacion'];
begin
  -- Tablas con empresa.
  for r in select c.oid, c.relname t, a.attnotnull nn,
      exists (select 1 from pg_attribute o where o.attrelid = c.oid and o.attname = 'organizacion_id' and not o.attisdropped) org
    from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'localidad_id' and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname <> all (v_dueno) order by c.relname
  loop
    v := '(select public.es_superadmin_global()) or localidad_id = any ((select public.mis_localidades())::bigint[])';
    if r.t = any (v_resp) then v := v || ' or (localidad_id is null and organizacion_id = any ((select public.mis_grupos())::bigint[]))';
    elsif not r.nn and r.org then v := v || ' or (localidad_id is null and (organizacion_id is null or organizacion_id = any ((select public.mis_organizaciones())::bigint[])))';
    elsif not r.nn then v := v || ' or localidad_id is null'; end if;
    -- Un ticket también lo atiende quien lo tiene asignado, aunque sea de otra empresa.
    if r.t = 'tickets' then v := v || ' or (select auth.uid()) in (perfil_id, recurso_id)'; end if;
    execute format('drop policy if exists "solo mis localidades" on public.%I', r.t);
    execute format('create policy "solo mis localidades" on public.%I as restrictive for all to authenticated using (%s) with check (%s)', r.t, v, v);
    if r.t not in ('bitacora_cambios', 'tickets') then
      execute format('create or replace trigger zz_limitar_empresa before insert or update or delete on public.%I for each row execute function public.limitar_empresa()', r.t);
    end if;
  end loop;

  -- Tablas de detalle: siguen al documento del que dependen (su llave en cascada; si puede ir vacía, se revisan todas).
  for r in
    with s as (select c.oid, c.relname t from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        and not exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname in ('localidad_id', 'organizacion_id') and not a.attisdropped)
        and c.relname not in ('rol_accesos', 'rol_modulos', 'rol_usuarios', 'usuario_accesos', 'organizaciones', 'localidades')),
    f as (select s.oid, s.t, p.relname p, a.attname col, a.attnotnull nn,
        exists (select 1 from pg_attribute x where x.attrelid = p.oid and x.attname = 'localidad_id' and not x.attisdropped) loc
      from s join pg_constraint k on k.conrelid = s.oid and k.contype = 'f' and array_length(k.conkey, 1) = 1
        join pg_class p on p.oid = k.confrelid join pg_attribute a on a.attrelid = s.oid and a.attnum = k.conkey[1]
      where p.oid <> s.oid and (k.confdeltype = 'c'
        or (s.t, a.attname) in (('cuentas', 'catalogo_id'), ('proyecto_fases', 'proyecto_id'), ('proyecto_movimientos', 'proyecto_id'), ('proyecto_subcontratistas', 'proyecto_id')))),
    g as (select f.*, bool_or(f.nn) over (partition by f.oid) hay, row_number() over (partition by f.oid order by f.nn desc, f.loc desc, f.col) n from f
      where f.loc or f.p in (select t from s))
    select t, string_agg(case when nn then format('exists (select 1 from public.%I d where d.id = %I.%I)', p, t, col)
        else format('(%I.%I is null or exists (select 1 from public.%I d where d.id = %I.%I))', t, col, p, t, col) end, ' and ' order by col) q
    from g where (hay and n = 1) or not hay group by t order by t
  loop
    execute format('drop policy if exists "solo mis localidades" on public.%I', r.t);
    execute format('create policy "solo mis localidades" on public.%I as restrictive for all to authenticated using ((select public.es_superadmin_global()) or (%s)) with check ((select public.es_superadmin_global()) or (%s))', r.t, r.q, r.q);
  end loop;

  -- Tablas del grupo, sin empresa.
  for r in select c.relname t, a.attnotnull nn from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'organizacion_id' and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> all (v_dueno || 'localidades'::text)
      and not exists (select 1 from pg_attribute x where x.attrelid = c.oid and x.attname = 'localidad_id' and not x.attisdropped)
  loop
    v := '(select public.es_superadmin_global()) or organizacion_id = any ((select public.mis_organizaciones())::bigint[])' || case when r.nn then '' else ' or organizacion_id is null' end;
    execute format('drop policy if exists "solo mi grupo" on public.%I', r.t);
    execute format('create policy "solo mi grupo" on public.%I as restrictive for all to authenticated using (%s) with check (%s)', r.t, v, v);
  end loop;

  -- Copias entre empresas.
  foreach v in array array['replicas', 'replicaciones_catalogo'] loop
    execute format('drop policy if exists "solo mis localidades" on public.%I', v);
    execute format('create policy "solo mis localidades" on public.%I as restrictive for all to authenticated using ((select public.es_superadmin_global()) or (origen_localidad_id = any ((select public.mis_localidades())::bigint[]) and destino_localidad_id = any ((select public.mis_localidades())::bigint[])))', v);
  end loop;
  drop policy if exists "solo mis localidades" on public.cre_replicas;
  create policy "solo mis localidades" on public.cre_replicas as restrictive for all to authenticated using ((select public.es_superadmin_global()) or destino = any ((select public.mis_localidades())::bigint[]));
end $do$;

-- Empresas y grupos: el nombre se sigue viendo dentro del grupo; se modifica solo lo asignado.
drop policy if exists "modifica la suya" on public.localidades;
create policy "modifica la suya" on public.localidades as restrictive for update to authenticated using ((select public.es_superadmin_global()) or id = any ((select public.mis_localidades())::bigint[]));
drop policy if exists "crea en su grupo" on public.localidades;
create policy "crea en su grupo" on public.localidades as restrictive for insert to authenticated with check ((select public.es_superadmin_global()) or organizacion_id = any ((select public.mis_organizaciones())::bigint[]));
drop policy if exists "modifica el suyo" on public.organizaciones;
create policy "modifica el suyo" on public.organizaciones as restrictive for update to authenticated using ((select public.es_superadmin_global()) or id = any ((select public.mis_organizaciones())::bigint[]));

-- ---------- Nadie se da acceso a sí mismo ----------
create or replace function public.limitar_accesos() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  if (select auth.uid()) is not null and not public.es_superadmin_global()
     and coalesce(current_setting('fin.empresa_creada', true), '') <> new.localidad_id::text and not public.empresa_permitida(new.localidad_id) then
    raise exception 'Solo puedes dar acceso a las empresas que tú tienes asignadas.' using errcode = '42501';
  end if;
  return new;
end $f$;
create or replace trigger aa_limitar_accesos before insert or update on public.perfil_empresas for each row execute function public.limitar_accesos();
drop policy if exists "quita en las suyas" on public.perfil_empresas;
create policy "quita en las suyas" on public.perfil_empresas as restrictive for delete to authenticated using ((select public.es_superadmin_global()) or localidad_id = any ((select public.mis_localidades())::bigint[]));

create or replace function public.limitar_perfil() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  if (select auth.uid()) is not null and not public.es_superadmin_global() and new.organizacion_id is distinct from old.organizacion_id and new.organizacion_id is not null
     and not (new.organizacion_id = any (public.mis_organizaciones())) then
    raise exception 'No tienes acceso a ese grupo.' using errcode = '42501';
  end if;
  return new;
end $f$;
create or replace trigger aa_limitar_perfil before update of organizacion_id on public.perfiles for each row execute function public.limitar_perfil();

-- Quien crea una empresa en su grupo queda con acceso a ella (antes de que se siembren sus catálogos).
create or replace function public.asignar_empresa_creada() returns trigger language plpgsql security definer set search_path to '' as $f$
declare p public.perfiles;
begin
  select * into p from public.perfiles where id = (select auth.uid());
  if p.id is null or p.es_global or public.empresa_permitida(new.id) then return null; end if;
  perform set_config('fin.empresa_creada', new.id::text, true);
  insert into public.perfil_empresas (perfil_id, organizacion_id, localidad_id, rol_id) values (p.id, new.organizacion_id, new.id, p.rol_id) on conflict (perfil_id, localidad_id) do nothing;
  perform set_config('fin.empresa_creada', '', true); perform set_config('fin.mis_empresas', '', true);
  return null;
end $f$;
create or replace trigger aa_asignar_empresa_creada after insert on public.localidades for each row execute function public.asignar_empresa_creada();
revoke all on function public.limitar_empresa(), public.limitar_accesos(), public.limitar_perfil(), public.asignar_empresa_creada() from public, anon, authenticated;

-- ---------- Respaldos ----------
create or replace function public.respaldo_permitido(p_org bigint, p_loc bigint) returns boolean language sql stable security definer set search_path to '' as $f$
  select public.usuario_activo() and (public.es_superadmin_global()
    or (p_loc is not null and p_loc = any (public.mis_localidades()) and exists (select 1 from public.localidades l where l.id = p_loc and l.organizacion_id = p_org))
    or (p_loc is null and p_org = any (public.organizaciones_super_de((select auth.uid())))));
$f$;

-- ---------- 3) Control en las funciones internas ----------
do $do$
declare r record; v_d text; v_s text; v_g text; n int := 0;
  -- función | texto que se busca | texto con el que se reemplaza
  cambios constant text[] := array[
    'corp_permiso|  if (select count(*) from public.localidades where id = any (p_locs))|  if exists (select 1 from unnest(p_locs) x where not public.empresa_permitida(x)) then raise exception ''No tienes acceso a una de las empresas elegidas.'' using errcode = ''42501''; end if;~  if (select count(*) from public.localidades where id = any (p_locs))',
    'granja_saldos|  return (select coalesce|  if exists (select 1 from unnest(p_locs) x where not public.empresa_permitida(x)) then raise exception ''No tienes acceso a una de las empresas elegidas.'' using errcode = ''42501''; end if;~  return (select coalesce',
    'sat_fel_credencial_permiso|where l.id = p_loc|where l.id = public.empresa_mia(p_loc)',
    'consolidacion_saldos|where p.organizacion_id = p_org and|where p.organizacion_id = p_org and ((select public.es_superadmin_global()) or p.localidad_id = any ((select public.mis_localidades())::bigint[])) and',
    'cre_partida_vista|  if v_org is null or not|  perform public.exigir_empresa(v_loc);~  if v_org is null or not',
    'lot_partida_vista|  select jsonb_agg(jsonb_build_object(''id'', z.id|  perform public.exigir_empresa(v_loc);~  select jsonb_agg(jsonb_build_object(''id'', z.id',
    'sat_fel_xml_anulacion|  if v_loc is null then raise|  perform public.exigir_empresa(v_loc);~  if v_loc is null then raise',
    'nom_vista_poliza|  v_sug := v_trx is null;|  perform public.exigir_empresa(v_loc);~  v_sug := v_trx is null;',
    'nom_tareas_lugares|from public.localidades x where|from public.localidades x where public.empresa_permitida(x.id) and',
    'nom_tareas_al_dia|from public.nom_tareas where activo and|from public.nom_tareas where activo and public.empresa_permitida(localidad_id) and',
    'can_empresas|where l.activo and|where l.activo and public.empresa_permitida(l.id) and',
    'avi_empresas|where public.usuario_activo() and|where public.usuario_activo() and public.empresa_permitida(l.id) and',
    'caja_resumen_contable|where p.caja_id = any(p_cajas) and|where p.caja_id = any(p_cajas) and public.empresa_permitida(p.localidad_id) and',
    'banco_documentos_poliza|where m.id = any (p_movs) and|where m.id = any (p_movs) and public.empresa_permitida(m.localidad_id) and'];
  -- función | control que va al empezar
  inicio constant text[] := array[
    'sat_fel_xml_dte|public.exigir_de(''facturas_venta'', p_id)', 'nom_vac_vista_poliza|public.exigir_de(''nom_vacaciones'', p_id)', 'alm_cobro_facturas|public.exigir_de(''alm_cobros'', p_id)',
    'persona_referencias|public.exigir_de(''personas'', p_persona)', 'con_exigencia|public.exigir_de(''con_ordenes'', p_orden)', 'banco_boleta_rastro|public.exigir_de(''banco_boletas'', p_boleta)',
    'banco_chequera_cheques|public.exigir_de(''cuentas_bancarias'', p_cuenta)', 'cul_embarque_faltan|public.exigir_de(''cul_embarques'', p_id)', 'cul_calidad_faltan|public.exigir_de(''cul_embarques'', p_embarque)',
    'can_compania_ver|public.exigir_de(''can_companias'', p_id)',
    'carga_sat_detalle_propuesto|public.exigir_de(case when p_tipo = ''VENTAS'' then ''carga_sat_ventas_lineas'' else ''carga_sat_lineas'' end, p_linea)',
    'carga_sat_guardar_detalle|public.exigir_de(case when p_tipo = ''VENTAS'' then ''carga_sat_ventas_lineas'' else ''carga_sat_lineas'' end, p_linea)',
    'com_gastos_actualizar|public.exigir_de(''com_polizas'', p_poliza)', 'cargar_plantilla_cuentas|public.exigir_de(''catalogos_cuentas'', p_catalogo)',
    'recibo_documentos_guardar|public.exigir_de(''recibos_venta'', p_recibo)',
    'recibo_documento_enlazar|public.exigir_de(''recibos_venta'', (select d.recibo_id from public.recibo_venta_documentos d where d.id = p_doc))',
    'recibo_documento_desenlazar|public.exigir_de(''recibos_venta'', (select d.recibo_id from public.recibo_venta_documentos d where d.id = p_doc))',
    'recibo_documento_adjuntar|public.exigir_de(''recibos_venta'', (select d.recibo_id from public.recibo_venta_documentos d where d.id = p_doc))',
    'hos_paquete_sala_aplicar|public.exigir_de(''hos_admisiones'', p_admision)', 'hos_cargar_kit|public.exigir_de(''hos_admisiones'', p_admision)',
    'avi_equipo_clave|public.exigir_de(''avi_equipos'', p_id)', 'alm_conteo_guardar|public.exigir_de(''alm_conteos'', p_id)', 'banco_ec_cruzar|public.exigir_de(''banco_estados_cuenta'', p_estado)',
    'cul_calidad_prellenar|public.exigir_de(''cul_calidad_formatos'', p_formato)', 'avi_calidad_prellenar|public.exigir_de(''avi_calidad_formatos'', p_formato)',
    'lot_proyectar_cobros|public.exigir_de(''lot_urbanizaciones'', p_urbanizacion)', 'cre_solicitud_contable|public.exigir_de(''cre_solicitudes'', p_solicitud)',
    'cre_operar_credito|public.exigir_de(''cre_creditos'', p_credito)', 'cre_reversar_pago|public.exigir_de(''cre_recibos'', p_recibo)', 'lot_anular_pagos|public.exigir_de(''lot_contratos'', p_contrato)',
    'replicar_catalogo|public.exigir_empresa(x) from unnest(p_destinos || p_origen) x',
    'referencias_catalogo|public.exigir_empresa(k.localidad_id) from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id where p_tabla = ''cuentas'' and c.id = p_id'];
  -- función SQL | texto | reemplazo
  cuerpo constant text[] := array['saldo_cuenta_bancaria|cuentas_bancarias|p_cuenta', 'saldo_contable_cuenta_bancaria|cuentas_bancarias|p_cuenta', 'com_poliza_foto|com_polizas|p_id', 'banco_ec_registros|banco_estados_cuenta|p_estado'];
  c text;
begin
  for r in select p.oid, p.proname, p.prosrc, l.lanname, pg_get_functiondef(p.oid) def, p.proargnames[1:p.pronargs] args, p.prorettype = 'boolean'::regtype es_bool
    from pg_proc p join pg_language l on l.oid = p.prolang
    where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype and l.lanname in ('sql', 'plpgsql')
      and p.prosrc !~ '(exigir_empresa|exigir_de|empresa_permitida|empresa_mia|registro_mio|mis_localidades)\(' and has_function_privilege('authenticated', p.oid, 'execute')
      and p.proname not in ('empresa_permitida', 'empresa_mia', 'exigir_empresa', 'exigir_de', 'registro_mio', 'mis_localidades', 'respaldo_permitido', 'cambiar_empresa_activa', 'modulos_permitidos')
    union all
    select p.oid, p.proname, p.prosrc, l.lanname, pg_get_functiondef(p.oid), p.proargnames[1:p.pronargs], false from pg_proc p join pg_language l on l.oid = p.prolang
    where p.pronamespace = 'public'::regnamespace and p.proname in ('corp_permiso', 'sat_fel_credencial_permiso') and not has_function_privilege('authenticated', p.oid, 'execute')
      and p.prosrc !~ 'empresa_(permitida|mia)\('
  loop
    v_s := r.prosrc; v_g := null;
    foreach c in array cambios loop
      if split_part(c, '|', 1) = r.proname then
        v_s := replace(v_s, split_part(c, '|', 2), replace(split_part(c, '|', 3), '~', E'\n'));
        if v_s = r.prosrc then raise exception 'No se encontró dónde poner el control en %', r.proname; end if;
      end if;
    end loop;
    foreach c in array inicio loop if split_part(c, '|', 1) = r.proname then v_g := substr(c, strpos(c, '|') + 1); end if; end loop;
    foreach c in array cuerpo loop
      if split_part(c, '|', 1) = r.proname then
        v_s := regexp_replace(v_s, '\m' || split_part(c, '|', 3) || '\M', '(select public.registro_mio(''' || split_part(c, '|', 2) || ''', ' || split_part(c, '|', 3) || '))', 'g');
      end if;
    end loop;
    if v_s = r.prosrc and v_g is null then
      c := case when 'p_loc' = any (r.args) then 'p_loc' when 'p_localidad' = any (r.args) then 'p_localidad' end;
      if c is not null and r.lanname = 'plpgsql' then v_g := 'public.exigir_empresa(' || c || ')';
      elsif c is not null and not r.es_bool then v_s := regexp_replace(v_s, '\m' || c || '\M', '(select public.empresa_mia(' || c || '))', 'g'); end if;
    end if;
    if v_g is not null then
      v_s := regexp_replace(v_s, '(^|\n|;)(\s*)begin\M', E'\\1\\2begin\n  perform ' || replace(v_g, '\', '\\') || ';', 'i');
      if v_s = r.prosrc then raise exception 'No se pudo poner el control en %', r.proname; end if;
    end if;
    if v_s <> r.prosrc then
      v_d := replace(r.def, r.prosrc, v_s); execute v_d; n := n + 1;
    end if;
  end loop;
  raise notice 'Funciones con control de empresa: %', n;
end $do$;

-- ---------- Archivos ----------
-- Carpeta de la empresa dentro de la ruta: grupo/empresa/…, empresa/… o módulo/grupo/empresa/….
create or replace function public.archivo_mio(p_bucket text, p_ruta text, p_locs bigint[]) returns boolean language sql immutable set search_path to '' as $f$
  select case
    when p_bucket in ('avicola-fotos', 'avicola-calidad', 'cultivo-fotos', 'cultivo-calidad', 'banco-boletas', 'hospital-documentos', 'sat-retenciones', 'nominas-documentos', 'empleados', 'canalizacion', 'distribucion-gastos', 'recibos-documentos', 'activos-inventarios')
      then coalesce(nullif(regexp_replace(split_part(p_ruta, '/', 2), '\D', '', 'g'), '')::bigint = any (p_locs), false)
    when p_bucket in ('comercio-exterior', 'ordenes-trabajo', 'distribucion', 'bancos', 'activos-fijos', 'productos')
      then coalesce(nullif(regexp_replace(split_part(p_ruta, '/', 1), '\D', '', 'g'), '')::bigint = any (p_locs), false)
    when p_bucket = 'entregas' then coalesce(nullif(regexp_replace(split_part(p_ruta, '/', 3), '\D', '', 'g'), '')::bigint = any (p_locs), false)
    when p_bucket = 'creditos' and split_part(p_ruta, '/', 2) ~ '^\d{1,15}$' then split_part(p_ruta, '/', 2)::bigint = any (p_locs)
    else true end;
$f$;
revoke all on function public.archivo_mio(text, text, bigint[]) from public, anon; grant execute on function public.archivo_mio(text, text, bigint[]) to authenticated;
drop policy if exists "solo mis localidades" on storage.objects;
create policy "solo mis localidades" on storage.objects as restrictive for all to authenticated
  using ((select public.es_superadmin_global()) or public.archivo_mio(bucket_id, name, (select public.mis_localidades())::bigint[])) with check ((select public.es_superadmin_global()) or public.archivo_mio(bucket_id, name, (select public.mis_localidades())::bigint[]));

reset lock_timeout;
notify pgrst, 'reload schema';
