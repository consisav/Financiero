-- 796 · Administración de Concentrados: planta de alimento balanceado, de la recepción de la materia prima al despacho.
-- Recepción, limpieza y secado · silos y bodegas · fórmulas por especie y etapa · dosificación, molienda, mezclado y formado ·
-- calidad e inocuidad · purgas y limpiezas entre especies · empaque, despacho y trazabilidad.
-- La materia prima, las fórmulas, las compras, las ventas y el Kardex son los de la bodega de alimento que ya existía (tablas avi_*),
-- así que los costos, los saldos y las pólizas siguen siendo uno solo.
-- Los límites técnicos son valores sugeridos: los confirma el nutricionista o el responsable de calidad.
-- Se puede repetir. Si se vuelve a correr 795, 745 o 767, repetir este.
begin;

-- ---------- 1. Permisos ----------
create or replace function public.con_organizaciones() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where public.modulo_en_org(o.id, 'concentrados') and (public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id
    where p.id = (select auth.uid()) and p.activo and r.modulo = 'concentrados' and r.puede_ver)));
$f$;
create or replace function public.con_editables() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where public.modulo_en_org(o.id, 'concentrados') and (public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id
    where p.id = (select auth.uid()) and p.activo and r.modulo = 'concentrados' and r.puede_ver and r.puede_editar)));
$f$;
-- La bodega de alimento la comparten la granja y la planta: la opera quien tenga cualquiera de los dos módulos.
create or replace function public.avi_organizaciones() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where (public.modulo_en_org(o.id, 'avicola') or public.modulo_en_org(o.id, 'concentrados')) and (public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id
    where p.id = (select auth.uid()) and p.activo and r.modulo in ('avicola', 'concentrados') and public.modulo_en_org(o.id, r.modulo) and r.puede_ver)));
$f$;
create or replace function public.avi_editables() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where (public.modulo_en_org(o.id, 'avicola') or public.modulo_en_org(o.id, 'concentrados')) and (public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id
    where p.id = (select auth.uid()) and p.activo and r.modulo in ('avicola', 'concentrados') and public.modulo_en_org(o.id, r.modulo) and r.puede_ver and r.puede_editar)));
$f$;
create or replace function public.con_loc_int(p_loc bigint) returns bigint language plpgsql stable security definer set search_path = '' as $f$
declare v bigint; begin
  select organizacion_id into v from public.localidades where id = p_loc; if v is null then raise exception 'La empresa no existe.'; end if;
  if not (v = any (public.con_editables())) then raise exception 'No tienes permiso para operar la planta de concentrados en esta empresa.'; end if; return v;
end $f$;

-- ---------- 2. Tablas ----------
create table if not exists public.con_parametros (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null unique references public.localidades,
  tolerancia_pct numeric not null default 1 check (tolerancia_pct >= 0), tolerancia_micro_pct numeric not null default 0.5 check (tolerancia_micro_pct >= 0), mezcla_min numeric not null default 4, liquidos_min numeric not null default 2, cv_max numeric not null default 10,
  pellet_temp_min numeric not null default 75, durabilidad_min numeric not null default 85, extrusion_temp_min numeric not null default 110, gelatinizacion_min numeric not null default 80, enfriado_dif_max numeric not null default 6,
  merma_max_pct numeric not null default 2, purga_lb numeric not null default 100, revision_dias integer not null default 7, vence_aviso_dias integer not null default 15, costo_proceso_qq numeric not null default 0);
create table if not exists public.con_especies (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades,
  codigo text not null, nombre text not null, clave text not null check (clave in ('GALLINA', 'CABALLO', 'PERRO', 'CERDO', 'CONEJO', 'OTRA')), formas text, cuidado text, activo boolean not null default true, unique (localidad_id, codigo));
create table if not exists public.con_etapas (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades, especie_id bigint not null references public.con_especies,
  codigo text not null, nombre text not null, forma text not null check (forma in ('HARINA', 'MIGAJA', 'PELLET', 'CUBO', 'TEXTURIZADO', 'CROQUETA')), proteina_min numeric, grasa_min numeric, fibra_max numeric, humedad_max numeric not null default 13, calcio_min numeric, calcio_max numeric, fosforo_min numeric, almidon_max numeric,
  particula_min numeric, particula_max numeric, aflatoxina_max numeric, fumonisina_max numeric, don_max numeric, dias_vida integer not null default 60 check (dias_vida > 0), activo boolean not null default true, unique (localidad_id, codigo));
create table if not exists public.con_lineas (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades,
  codigo text not null, nombre text not null, especies text[] not null default '{}', capacidad_qq_h numeric, exclusiva boolean not null default false, notas text, activo boolean not null default true, unique (localidad_id, codigo));
create table if not exists public.con_equipos (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades, linea_id bigint references public.con_lineas,
  codigo text not null, nombre text not null, tipo text not null check (tipo in ('TOLVA', 'CRIBA', 'IMÁN', 'SECADOR', 'BÁSCULA', 'MOLINO', 'MEZCLADORA', 'PELETIZADORA', 'EXTRUSORA', 'ENFRIADOR', 'RECUBRIDOR', 'ENSACADORA')), capacidad text, estado text not null default 'OPERATIVO' check (estado in ('OPERATIVO', 'EN SERVICIO', 'FUERA DE SERVICIO')),
  ultimo_servicio date, dias_servicio integer, ultima_calibracion date, dias_calibracion integer, activo boolean not null default true, unique (localidad_id, codigo));
create table if not exists public.con_silos (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades,
  codigo text not null, nombre text not null, tipo text not null check (tipo in ('SILO', 'BODEGA', 'TANQUE')), grupo text not null check (grupo in ('GRANO', 'HARINA PROTEICA', 'ADITIVO', 'LÍQUIDO', 'TERMINADO', 'GENERAL')), capacidad_lb numeric not null check (capacidad_lb > 0), ventilado boolean not null default true, temp_max numeric not null default 30, humedad_max numeric not null default 65, activo boolean not null default true, unique (localidad_id, codigo));
create table if not exists public.con_materias (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades, insumo_id bigint not null unique references public.avi_insumos,
  grupo text not null check (grupo in ('GRANO', 'HARINA PROTEICA', 'ADITIVO', 'LÍQUIDO')), humedad_max numeric, impureza_max numeric, proteina_min numeric, aflatoxina_max numeric, origen_animal boolean not null default false, medicado boolean not null default false, alergeno text, especies_no text[] not null default '{}', notas text);
create table if not exists public.con_reglas (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades,
  de text not null check (de in ('MEDICADO', 'ORIGEN ANIMAL', 'GALLINA', 'CABALLO', 'PERRO', 'CERDO', 'CONEJO', 'OTRA')), a text not null check (a in ('GALLINA', 'CABALLO', 'PERRO', 'CERDO', 'CONEJO', 'OTRA')), accion text not null check (accion in ('LIBRE', 'PURGA', 'LIMPIEZA SECA', 'LIMPIEZA HÚMEDA', 'PROHIBIDO')), purga_lb numeric, motivo text, unique (localidad_id, de, a));
create table if not exists public.con_recepciones (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades, numero integer not null, lote text not null, fecha date not null, insumo_id bigint not null references public.avi_insumos, proveedor text, placa text, piloto text,
  bruto numeric not null, tara numeric not null default 0, neto numeric not null check (neto > 0), humedad numeric, impureza numeric, proteina numeric, aflatoxina numeric, temperatura numeric, plagas boolean not null default false, olor_ok boolean not null default true, descuento_pct numeric not null default 0, pagar_lb numeric not null,
  equipo_limpieza_id bigint references public.con_equipos, criba_lb numeric, metal_g numeric, iman_ok boolean, limpias_lb numeric, equipo_secado_id bigint references public.con_equipos, humedad_final numeric, secado_temp numeric, secado_horas numeric, secas_lb numeric,
  silo_id bigint references public.con_silos, libras numeric, documento_id bigint references public.avi_documentos on delete set null, estado text not null default 'RECIBIDA' check (estado in ('RECIBIDA', 'LIMPIA', 'SECA', 'ALMACENADA', 'RECHAZADA', 'ANULADA')), responsable text, observaciones text, motivo text, unique (localidad_id, numero));
create table if not exists public.con_ordenes (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades, numero integer not null, lote text not null, fecha date not null, formula_id bigint not null references public.avi_formulas, etapa_id bigint not null references public.con_etapas, linea_id bigint not null references public.con_lineas,
  libras numeric not null check (libras > 0), turno text, responsable text, ruta text[] not null, estado text not null default 'PLANIFICADA' check (estado in ('PLANIFICADA', 'EN PROCESO', 'EN CALIDAD', 'LIBERADA', 'RETENIDA', 'TERMINADA', 'ANULADA')), clases text[] not null default '{}', inicio date, mezcla_id bigint references public.avi_mezclas on delete set null, mezcladas_lb numeric, costo numeric, merma_lb numeric, observaciones text, motivo text, unique (localidad_id, numero));
create table if not exists public.con_fases (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades, orden_id bigint not null references public.con_ordenes on delete cascade, paso integer not null, fase text not null, equipo_id bigint references public.con_equipos, fecha date not null, inicio time, fin time, responsable text, valores jsonb not null default '{}', conforme boolean not null default true, desviacion text, notas text, unique (orden_id, fase));
create table if not exists public.con_pesajes (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades, orden_id bigint not null references public.con_ordenes on delete cascade, insumo_id bigint not null references public.avi_insumos, silo_id bigint references public.con_silos, teorico numeric not null, pesado numeric not null check (pesado >= 0), diferencia_pct numeric not null, tolerancia_pct numeric not null, conforme boolean not null);
create table if not exists public.con_empaques (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades, orden_id bigint not null references public.con_ordenes, fecha date not null, lb_saco numeric not null check (lb_saco > 0), sacos integer not null check (sacos > 0), silo_id bigint references public.con_silos, equipo_id bigint references public.con_equipos, sellado_ok boolean not null default true, etiqueta_ok boolean not null default true, vence date not null, responsable text, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo text);
create table if not exists public.con_silo_movs (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades, silo_id bigint not null references public.con_silos, insumo_id bigint not null references public.avi_insumos, recepcion_id bigint references public.con_recepciones, orden_id bigint references public.con_ordenes, empaque_id bigint references public.con_empaques, despacho_id bigint, fecha date not null, tipo text not null check (tipo in ('ENTRADA', 'DOSIFICACIÓN', 'TRASLADO', 'MERMA', 'AJUSTE', 'EMPAQUE', 'DESPACHO')), libras numeric not null check (libras <> 0), nota text);
create table if not exists public.con_silo_revisiones (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades, silo_id bigint not null references public.con_silos, fecha date not null, temperatura numeric, humedad numeric, ventilacion_ok boolean not null default true, plagas boolean not null default false, olor_ok boolean not null default true, conforme boolean not null, accion text, responsable text);
create table if not exists public.con_analisis (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades, numero integer not null, orden_id bigint references public.con_ordenes, recepcion_id bigint references public.con_recepciones, fecha date not null, laboratorio text, humedad numeric, proteina numeric, grasa numeric, fibra numeric, calcio numeric, fosforo numeric, almidon numeric, particula numeric, aflatoxina numeric, fumonisina numeric, don numeric, salmonella text check (salmonella in ('AUSENTE', 'PRESENTE')), conforme boolean not null, desviacion text, responsable text, notas text, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo text, check ((orden_id is null) <> (recepcion_id is null)), unique (localidad_id, numero));
create table if not exists public.con_limpiezas (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades, numero integer not null, linea_id bigint not null references public.con_lineas, fecha date not null, tipo text not null check (tipo in ('PURGA', 'LIMPIEZA SECA', 'LIMPIEZA HÚMEDA')), anterior_id bigint references public.con_ordenes, siguiente_id bigint references public.con_ordenes, purga_lb numeric, destino text, metodo text, validada boolean not null default false, responsable text, notas text, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo text, unique (localidad_id, numero));
create table if not exists public.con_despachos (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades, numero integer not null, fecha date not null, cliente text not null, direccion text, piloto text, placa text, vehiculo_limpio boolean not null default true, venta_id bigint references public.avi_ventas on delete set null, motivo_rotacion text, responsable text, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo text, unique (localidad_id, numero));
create table if not exists public.con_despacho_lineas (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades, despacho_id bigint not null references public.con_despachos on delete cascade, empaque_id bigint not null references public.con_empaques, sacos integer not null check (sacos > 0), precio numeric);

-- Columnas comunes, índices, seguridad y auditoría.
create or replace function public.con_preparar() returns trigger language plpgsql security definer set search_path = '' as $f$
declare v_org bigint; begin
  select organizacion_id into v_org from public.localidades where id = new.localidad_id; if v_org is null then raise exception 'La empresa no existe.'; end if;
  if tg_op = 'UPDATE' and new.localidad_id <> old.localidad_id then raise exception 'El registro no se puede cambiar de empresa.'; end if;
  new.organizacion_id := v_org; new.es_ejemplo := case when tg_op = 'UPDATE' then old.es_ejemplo else new.es_ejemplo or coalesce(current_setting('avi.ejemplo', true), '') = 'si' end; return new;
end $f$;
do $d$
declare t text; c record; v_cat text[] := array['con_parametros', 'con_especies', 'con_etapas', 'con_lineas', 'con_equipos', 'con_silos', 'con_materias', 'con_reglas'];
begin
  foreach t in array v_cat || array['con_recepciones', 'con_ordenes', 'con_fases', 'con_pesajes', 'con_empaques', 'con_silo_movs', 'con_silo_revisiones', 'con_analisis', 'con_limpiezas', 'con_despachos', 'con_despacho_lineas'] loop
    execute format('alter table public.%I add column if not exists es_ejemplo boolean not null default false, add column if not exists creado_por uuid, add column if not exists creado_por_nombre text, add column if not exists creado_en timestamptz default now(), add column if not exists modificado_por uuid, add column if not exists modificado_por_nombre text, add column if not exists modificado_en timestamptz', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create index if not exists %I on public.%I (organizacion_id)', t || '_org', t); execute format('create index if not exists %I on public.%I (localidad_id)', t || '_loc', t);
    for c in select a.attname from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1] where k.contype = 'f' and k.conrelid = ('public.' || t)::regclass and a.attname not in ('organizacion_id', 'localidad_id') loop
      execute format('create index if not exists %I on public.%I (%I)', t || '_' || c.attname, t, c.attname); end loop;
    execute format('drop trigger if exists %I on public.%I', t || '_a_preparar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.con_preparar()', t || '_a_preparar', t);
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('drop policy if exists leer on public.%I', t); execute format('create policy leer on public.%I for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.con_organizaciones())::bigint[]))', t);
    execute format('drop policy if exists crear on public.%I', t); execute format('drop policy if exists modificar on public.%I', t); execute format('drop policy if exists quitar on public.%I', t);
    execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t);
    if t = any (v_cat) then
      execute format('grant insert, update, delete on public.%I to authenticated', t);
      execute format('create policy crear on public.%I for insert to authenticated with check (organizacion_id = any ((select public.con_editables())::bigint[]))', t);
      execute format('create policy modificar on public.%I for update to authenticated using (organizacion_id = any ((select public.con_editables())::bigint[])) with check (organizacion_id = any ((select public.con_editables())::bigint[]))', t);
      execute format('create policy quitar on public.%I for delete to authenticated using (organizacion_id = any ((select public.con_editables())::bigint[]))', t);
    end if;
  end loop;
end $d$;

create index if not exists con_silo_movs_despacho on public.con_silo_movs (despacho_id);

-- ---------- 3. Piezas ----------
create or replace function public.con_exige_int(p_cond boolean, p_msg text) returns void language plpgsql immutable set search_path = '' as $f$ begin if p_cond is not true then raise exception '%', p_msg; end if; end $f$;
create or replace function public.con_num_int(p_tabla text, p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare n integer; begin perform pg_advisory_xact_lock(7960, p_loc::integer); execute format('select coalesce(max(numero), 0) + 1 from public.%I where localidad_id = $1', p_tabla) into n using p_loc; return n; end $f$;
create or replace function public.con_ruta_int(p_forma text) returns text[] language sql immutable set search_path = '' as $f$
  select array['DOSIFICACIÓN', 'MOLIENDA', 'MEZCLADO'] || case p_forma when 'HARINA' then '{}'::text[] when 'MIGAJA' then array['PELETIZADO', 'ENFRIADO', 'MIGAJADO'] when 'TEXTURIZADO' then array['MELAZADO', 'ENFRIADO'] when 'CROQUETA' then array['EXTRUSIÓN', 'SECADO', 'RECUBRIMIENTO', 'ENFRIADO'] else array['PELETIZADO', 'ENFRIADO'] end;
$f$;
-- De dónde sale lo que se pesa: primero el lote más antiguo de ese silo.
create or replace function public.con_silo_sacar_int(p_silo bigint, p_insumo bigint, p_lb numeric, p_fecha date, p_tipo text, p_orden bigint, p_nota text default null) returns void language plpgsql security definer set search_path = '' as $f$
declare s public.con_silos; x record; q numeric := p_lb; v numeric;
begin
  select * into s from public.con_silos where id = p_silo for update;
  for x in select m.recepcion_id r, m.empaque_id e, sum(m.libras) c, min(m.fecha) f from public.con_silo_movs m where m.silo_id = p_silo and m.insumo_id = p_insumo group by 1, 2 having sum(m.libras) > 0.0005 order by min(m.fecha), 1 loop
    exit when q <= 0.0005; v := least(q, x.c);
    insert into public.con_silo_movs (organizacion_id, localidad_id, silo_id, insumo_id, recepcion_id, empaque_id, orden_id, fecha, tipo, libras, nota) values (s.organizacion_id, s.localidad_id, p_silo, p_insumo, x.r, x.e, p_orden, p_fecha, p_tipo, -v, p_nota); q := q - v;
  end loop;
  if q > 0.005 then raise exception 'En % solo hay % libras de ese producto y se necesitan %.', s.nombre, trim_scale(round(p_lb - q, 1)), trim_scale(round(p_lb, 1)); end if;
end $f$;
create or replace function public.con_silo_entrar_int(p_silo bigint, p_insumo bigint, p_lb numeric, p_fecha date, p_tipo text, p_recepcion bigint, p_empaque bigint default null, p_orden bigint default null, p_nota text default null) returns void language plpgsql security definer set search_path = '' as $f$
declare s public.con_silos; v_g text; v_hay numeric; v_otro text;
begin
  select * into s from public.con_silos where id = p_silo for update; if s.id is null or not s.activo then raise exception 'Elige un silo o bodega activo.'; end if;
  select case when i.tipo = 'ALIMENTO' then 'TERMINADO' else m.grupo end into v_g from public.avi_insumos i left join public.con_materias m on m.insumo_id = i.id where i.id = p_insumo and i.localidad_id = s.localidad_id;
  if v_g is null then raise exception 'Registra primero la ficha de esa materia prima en «Fichas de materia prima».'; end if;
  if s.grupo <> 'GENERAL' and s.grupo <> v_g then raise exception '% es para %: no se mezcla con %.', s.nombre, lower(s.grupo), lower(v_g); end if;
  select coalesce(sum(libras), 0) into v_hay from public.con_silo_movs where silo_id = s.id;
  if v_hay + p_lb > s.capacidad_lb then raise exception 'No cabe en %: quedan % libras libres.', s.nombre, trim_scale(round(greatest(s.capacidad_lb - v_hay, 0), 0)); end if;
  if s.tipo <> 'BODEGA' then select i.nombre into v_otro from public.con_silo_movs m join public.avi_insumos i on i.id = m.insumo_id where m.silo_id = s.id and m.insumo_id <> p_insumo group by i.nombre having sum(m.libras) > 0.5 limit 1; if v_otro is not null then raise exception '% todavía tiene %: vacíalo antes de cambiar de producto.', s.nombre, v_otro; end if; end if;
  insert into public.con_silo_movs (organizacion_id, localidad_id, silo_id, insumo_id, recepcion_id, empaque_id, orden_id, fecha, tipo, libras, nota) values (s.organizacion_id, s.localidad_id, s.id, p_insumo, p_recepcion, p_empaque, p_orden, p_fecha, p_tipo, p_lb, p_nota);
end $f$;
create or replace function public.con_silo_revisa_int(p_loc bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare x record; begin
  for x in select s.nombre s, i.nombre i from public.con_silo_movs m join public.con_silos s on s.id = m.silo_id join public.avi_insumos i on i.id = m.insumo_id where m.localidad_id = p_loc group by s.nombre, i.nombre, m.silo_id, m.insumo_id, m.recepcion_id, m.empaque_id having sum(m.libras) < -0.01 limit 1 loop raise exception 'No se puede: % de % ya se usó.', x.i, x.s; end loop;
end $f$;

-- ---------- 4. Recepción, limpieza y secado ----------
create or replace function public.con_recepcion_guardar(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.con_loc_int(p_loc); r public.con_recepciones; m public.con_materias; v_id bigint; n integer; f date := public.avi_fecha_int(p_loc, (p->>'fecha')::date); v_b numeric := (p->>'bruto')::numeric; v_t numeric := coalesce((p->>'tara')::numeric, 0); h numeric := (p->>'humedad')::numeric; i numeric := (p->>'impureza')::numeric; v_d numeric := 0; v_i bigint := (p->>'insumo_id')::bigint;
begin
  perform public.con_exige_int(exists (select 1 from public.avi_insumos where id = v_i and localidad_id = p_loc and tipo = 'MATERIA PRIMA'), 'Elige la materia prima.'); perform public.con_exige_int(coalesce(v_b, 0) > v_t and v_t >= 0, 'El peso bruto debe ser mayor que la tara.');
  perform public.con_exige_int(public.avi_t_int(p->>'proveedor') is not null, 'Escribe el proveedor.'); perform public.con_exige_int(coalesce(h, 0) between 0 and 60 and coalesce(i, 0) between 0 and 50, 'Revisa la humedad y la impureza.');
  select * into m from public.con_materias where insumo_id = v_i; if m.id is null then raise exception 'Registra primero la ficha de esa materia prima en «Fichas de materia prima».'; end if;
  -- El agua y la basura de más no se pagan.
  if h > m.humedad_max then v_d := v_d + (h - m.humedad_max) / (100 - m.humedad_max) * 100; end if; if i > m.impureza_max then v_d := v_d + i - m.impureza_max; end if; v_d := round(v_d, 2);
  if p_id is null then
    n := public.con_num_int('con_recepciones', p_loc);
    insert into public.con_recepciones (organizacion_id, localidad_id, numero, lote, fecha, insumo_id, proveedor, bruto, neto, pagar_lb) values (v_org, p_loc, n, 'MP-' || to_char(f, 'YYMMDD') || '-' || lpad(n::text, 3, '0'), f, v_i, public.avi_t_int(p->>'proveedor'), v_b, v_b - v_t, v_b - v_t) returning id into v_id;
  else
    select * into r from public.con_recepciones where id = p_id and localidad_id = p_loc for update; if r.id is null or r.estado <> 'RECIBIDA' then raise exception 'Solo se corrige una recepción que todavía no se limpia.'; end if; v_id := r.id;
  end if;
  update public.con_recepciones set fecha = f, insumo_id = v_i, proveedor = public.avi_t_int(p->>'proveedor'), placa = public.avi_t_int(p->>'placa'), piloto = public.avi_t_int(p->>'piloto'), bruto = v_b, tara = v_t, neto = v_b - v_t, humedad = h, impureza = i, proteina = (p->>'proteina')::numeric, aflatoxina = (p->>'aflatoxina')::numeric, temperatura = (p->>'temperatura')::numeric,
    plagas = coalesce((p->>'plagas')::boolean, false), olor_ok = coalesce((p->>'olor_ok')::boolean, true), descuento_pct = v_d, pagar_lb = round((v_b - v_t) * (1 - v_d / 100), 1), responsable = public.avi_t_int(p->>'responsable'), observaciones = public.avi_t_int(p->>'observaciones') where id = v_id;
  return v_id;
end $f$;
create or replace function public.con_recepcion_fase(p_id bigint, p_accion text, p jsonb default '{}') returns void language plpgsql security definer set search_path = '' as $f$
declare r public.con_recepciones; m public.con_materias; v numeric; hf numeric; v_doc bigint; c jsonb; v_lb numeric;
begin
  select * into r from public.con_recepciones where id = p_id for update; if r.id is null then raise exception 'La recepción no existe.'; end if; perform public.con_loc_int(r.localidad_id); select * into m from public.con_materias where insumo_id = r.insumo_id;
  if r.estado in ('ALMACENADA', 'RECHAZADA', 'ANULADA') then raise exception 'Esa recepción ya está %.', lower(r.estado); end if;
  if p_accion = 'LIMPIAR' then
    perform public.con_exige_int(r.estado = 'RECIBIDA', 'Ya se limpió.'); v := coalesce((p->>'criba_lb')::numeric, 0); perform public.con_exige_int(v >= 0 and v < r.neto, 'Revisa las libras que retiró la criba.');
    perform public.con_exige_int(coalesce((p->>'iman_ok')::boolean, false), 'El producto debe pasar por el imán antes de seguir: los metales dañan el molino y llegan al animal.');
    update public.con_recepciones set estado = 'LIMPIA', equipo_limpieza_id = (p->>'equipo_id')::bigint, criba_lb = v, metal_g = coalesce((p->>'metal_g')::numeric, 0), iman_ok = true, limpias_lb = neto - v where id = r.id;
  elsif p_accion = 'SECAR' then
    perform public.con_exige_int(r.estado = 'LIMPIA', 'Primero registra la limpieza.'); hf := (p->>'humedad_final')::numeric; perform public.con_exige_int(hf > 0 and hf < r.humedad, 'La humedad final debe ser menor que la de entrada.');
    update public.con_recepciones set estado = 'SECA', equipo_secado_id = (p->>'equipo_id')::bigint, humedad_final = hf, secado_temp = (p->>'temperatura')::numeric, secado_horas = (p->>'horas')::numeric, secas_lb = round(limpias_lb * (100 - humedad) / (100 - hf), 1) where id = r.id;
  elsif p_accion = 'ALMACENAR' then
    perform public.con_exige_int(r.estado in ('LIMPIA', 'SECA'), 'Primero registra la limpieza.');
    if coalesce(r.humedad_final, r.humedad) > m.humedad_max then raise exception 'Trae % %% de humedad y el máximo es % %%: sécalo antes de guardarlo.', trim_scale(coalesce(r.humedad_final, r.humedad)), trim_scale(m.humedad_max); end if;
    if r.aflatoxina > m.aflatoxina_max then raise exception 'La aflatoxina (% ppb) pasa del límite de % ppb: rechaza el producto.', trim_scale(r.aflatoxina), trim_scale(m.aflatoxina_max); end if;
    if r.plagas then raise exception 'Llegó con plagas: fumiga y corrige la recepción, o recházala.'; end if;
    if exists (select 1 from public.con_analisis where recepcion_id = r.id and estado = 'VIGENTE' and not conforme) then raise exception 'Tiene un análisis no conforme: recházala.'; end if;
    v_lb := coalesce(r.secas_lb, r.limpias_lb); perform public.con_silo_entrar_int((p->>'silo_id')::bigint, r.insumo_id, v_lb, r.fecha, 'ENTRADA', r.id); c := p->'compra'; v_doc := (p->>'documento_id')::bigint;
    if v_doc is not null and not exists (select 1 from public.avi_documentos where id = v_doc and localidad_id = r.localidad_id and tipo = 'COMPRA' and estado = 'VIGENTE') then raise exception 'Elige una compra vigente.'; end if;
    -- La compra se paga por el peso con descuento, pero a la bodega entra lo que de verdad quedó: la merma encarece la libra.
    if v_doc is null and coalesce((c->>'precio_quintal')::numeric, 0) > 0 then
      v := round(r.pagar_lb / 100 * (c->>'precio_quintal')::numeric, 2);
      v_doc := public.avi_documento_guardar(r.localidad_id, c || jsonb_build_object('tipo', 'COMPRA', 'rubro', 'MATERIA PRIMA', 'descripcion', 'RECEPCIÓN ' || r.lote, 'fecha', r.fecha, 'proveedor', r.proveedor, 'iva', case when coalesce((c->>'con_iva')::boolean, false) then round(v - v / (1 + coalesce((select iva_pct from public.avi_parametros where localidad_id = r.localidad_id), 12) / 100), 2) else 0 end, 'lineas', jsonb_build_array(jsonb_build_object('insumo_id', r.insumo_id, 'cantidad', v_lb, 'valor', v))));
    end if;
    update public.con_recepciones set estado = 'ALMACENADA', silo_id = (p->>'silo_id')::bigint, libras = v_lb, documento_id = v_doc where id = r.id;
  elsif p_accion = 'RECHAZAR' then update public.con_recepciones set estado = 'RECHAZADA', motivo = public.avi_motivo_int(p->>'motivo') where id = r.id;
  else raise exception 'Acción no válida.'; end if;
end $f$;

-- ---------- 5. Silos y bodegas ----------
create or replace function public.con_silo_mover(p_loc bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.con_loc_int(p_loc); f date := public.avi_fecha_int(p_loc, (p->>'fecha')::date); t text := p->>'tipo'; s bigint := (p->>'silo_id')::bigint; i bigint := (p->>'insumo_id')::bigint; q numeric := (p->>'libras')::numeric; v_hay numeric; v_n text := public.avi_t_int(p->>'nota'); x record; k bigint;
begin
  perform public.con_exige_int(exists (select 1 from public.con_silos where id = s and localidad_id = p_loc), 'Elige el silo o bodega.'); select coalesce(sum(libras), 0) into v_hay from public.con_silo_movs where silo_id = s and insumo_id = i;
  if t = 'TRASLADO' then
    perform public.con_exige_int(q > 0, 'Escribe cuántas libras.'); perform public.con_exige_int((p->>'destino_id')::bigint is distinct from s, 'Elige otro destino.'); select coalesce(max(id), 0) into k from public.con_silo_movs; perform public.con_silo_sacar_int(s, i, q, f, 'TRASLADO', null, v_n);
    for x in select recepcion_id, empaque_id, libras from public.con_silo_movs where id > k and silo_id = s and insumo_id = i and tipo = 'TRASLADO' order by id loop perform public.con_silo_entrar_int((p->>'destino_id')::bigint, i, -x.libras, f, 'TRASLADO', x.recepcion_id, x.empaque_id, null, v_n); end loop;
  elsif t = 'MERMA' then perform public.con_exige_int(q > 0, 'Escribe cuántas libras.'); perform public.con_exige_int(v_n is not null, 'Escribe el motivo de la merma.'); perform public.con_silo_sacar_int(s, i, q, f, 'MERMA', null, v_n); perform public.avi_mov_int(p_loc, i, f, 'AJUSTE', -q, null, jsonb_build_object('nota', 'MERMA DE SILO: ' || v_n));
  -- El conteo solo corrige dónde está el producto; la existencia contable se ajusta en Existencias y Kardex.
  elsif t = 'AJUSTE' then perform public.con_exige_int(q >= 0, 'Escribe las libras contadas.'); if q > v_hay then perform public.con_silo_entrar_int(s, i, q - v_hay, f, 'AJUSTE', null, null, null, coalesce(v_n, 'CONTEO')); elsif q < v_hay then perform public.con_silo_sacar_int(s, i, v_hay - q, f, 'AJUSTE', null, coalesce(v_n, 'CONTEO')); end if;
  else raise exception 'Elige qué vas a registrar.'; end if;
end $f$;
create or replace function public.con_silo_revisar(p_loc bigint, p jsonb) returns boolean language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.con_loc_int(p_loc); s public.con_silos; v boolean; a text := public.avi_t_int(p->>'accion'); pl boolean := coalesce((p->>'plagas')::boolean, false); ol boolean := coalesce((p->>'olor_ok')::boolean, true); ve boolean := coalesce((p->>'ventilacion_ok')::boolean, true);
begin
  select * into s from public.con_silos where id = (p->>'silo_id')::bigint and localidad_id = p_loc; if s.id is null then raise exception 'Elige el silo o bodega.'; end if;
  v := not pl and ol and ve and coalesce((p->>'temperatura')::numeric <= s.temp_max, true) and coalesce((p->>'humedad')::numeric <= s.humedad_max, true); if not v and a is null then raise exception 'Está fuera de límite: escribe qué se hizo para corregirlo.'; end if;
  insert into public.con_silo_revisiones (organizacion_id, localidad_id, silo_id, fecha, temperatura, humedad, ventilacion_ok, plagas, olor_ok, conforme, accion, responsable) values (v_org, p_loc, s.id, public.avi_fecha_int(p_loc, (p->>'fecha')::date), (p->>'temperatura')::numeric, (p->>'humedad')::numeric, ve, pl, ol, v, a, public.avi_t_int(p->>'responsable')); return v;
end $f$;

-- ---------- 6. Órdenes de producción ----------
-- Qué hay que hacer en la línea antes de empezar: compara la orden con la última que pasó por ahí.
create or replace function public.con_exigencia_int(p_orden bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare o public.con_ordenes; a public.con_ordenes; v_e text; v_ac text; v_lb numeric; v_mo text; v_hecha boolean; c text[] := array['LIBRE', 'PURGA', 'LIMPIEZA SECA', 'LIMPIEZA HÚMEDA', 'PROHIBIDO'];
begin
  select * into o from public.con_ordenes where id = p_orden; select e.clave into v_e from public.con_etapas t join public.con_especies e on e.id = t.especie_id where t.id = o.etapa_id;
  select * into a from public.con_ordenes where linea_id = o.linea_id and id <> o.id and inicio is not null and estado <> 'ANULADA' order by inicio desc, id desc limit 1;
  if a.id is null then return jsonb_build_object('accion', 'LIBRE', 'hecha', true); end if;
  select r.accion, r.purga_lb, r.motivo into v_ac, v_lb, v_mo from public.con_reglas r where r.localidad_id = o.localidad_id and r.a = v_e and r.de = any (a.clases) order by array_position(c, r.accion) desc, r.id limit 1; v_ac := coalesce(v_ac, 'LIBRE');
  select exists (select 1 from public.con_limpiezas l where l.linea_id = o.linea_id and l.estado = 'VIGENTE' and l.validada and l.anterior_id = a.id and array_position(c, l.tipo) >= array_position(c, v_ac) and (v_ac <> 'PURGA' or l.tipo <> 'PURGA' or coalesce(l.purga_lb, 0) >= coalesce(v_lb, 0))) into v_hecha;
  return jsonb_build_object('accion', v_ac, 'hecha', v_ac = 'LIBRE' or (v_hecha and v_ac <> 'PROHIBIDO'), 'purga_lb', v_lb, 'motivo', v_mo, 'anterior_id', a.id, 'anterior', a.lote);
end $f$;
create or replace function public.con_exigencia(p_orden bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
begin if not exists (select 1 from public.con_ordenes where id = p_orden and organizacion_id = any (public.con_organizaciones())) then raise exception 'La orden no existe.'; end if; return public.con_exigencia_int(p_orden); end $f$;
create or replace function public.con_orden_guardar(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.con_loc_int(p_loc); o public.con_ordenes; e public.con_etapas; v_cl text; l public.con_lineas; n integer; v_id bigint; f date := (p->>'fecha')::date; v_f bigint := (p->>'formula_id')::bigint; v_no text; v_c text[];
begin
  perform public.con_exige_int(f is not null, 'Escribe la fecha.'); perform public.con_exige_int(coalesce((p->>'libras')::numeric, 0) > 0, 'Escribe cuántas libras se van a producir.'); perform public.con_exige_int(exists (select 1 from public.avi_formulas where id = v_f and localidad_id = p_loc and activo), 'Elige una fórmula activa.');
  select * into e from public.con_etapas where id = (p->>'etapa_id')::bigint and localidad_id = p_loc; if e.id is null then raise exception 'Elige la especie y la etapa.'; end if; select clave into v_cl from public.con_especies where id = e.especie_id;
  select * into l from public.con_lineas where id = (p->>'linea_id')::bigint and localidad_id = p_loc and activo; if l.id is null then raise exception 'Elige la línea de producción.'; end if; if l.especies <> '{}' and not (v_cl = any (l.especies)) then raise exception 'En % no se produce alimento para esa especie.', l.nombre; end if;
  select string_agg(i.nombre, ', ') into v_no from public.avi_formula_lineas n_ join public.con_materias m on m.insumo_id = n_.insumo_id join public.avi_insumos i on i.id = m.insumo_id where n_.formula_id = v_f and v_cl = any (m.especies_no); if v_no is not null then raise exception 'Esa fórmula lleva un ingrediente prohibido para la especie: %.', v_no; end if;
  select array_remove(array[v_cl, case when bool_or(m.medicado) then 'MEDICADO' end, case when bool_or(m.origen_animal) then 'ORIGEN ANIMAL' end], null) into v_c from public.avi_formula_lineas n_ left join public.con_materias m on m.insumo_id = n_.insumo_id where n_.formula_id = v_f;
  if p_id is null then n := public.con_num_int('con_ordenes', p_loc); insert into public.con_ordenes (organizacion_id, localidad_id, numero, lote, fecha, formula_id, etapa_id, linea_id, libras, ruta) values (v_org, p_loc, n, 'PT-' || to_char(f, 'YYMMDD') || '-' || lpad(n::text, 3, '0'), f, v_f, e.id, l.id, (p->>'libras')::numeric, public.con_ruta_int(e.forma)) returning id into v_id;
  else select * into o from public.con_ordenes where id = p_id and localidad_id = p_loc for update; if o.id is null or o.estado <> 'PLANIFICADA' then raise exception 'Solo se corrige una orden que todavía no empieza.'; end if; v_id := o.id; end if;
  update public.con_ordenes set fecha = f, formula_id = v_f, etapa_id = e.id, linea_id = l.id, libras = (p->>'libras')::numeric, ruta = public.con_ruta_int(e.forma), clases = v_c, turno = public.avi_t_int(p->>'turno'), responsable = public.avi_t_int(p->>'responsable'), observaciones = public.avi_t_int(p->>'observaciones') where id = v_id; return v_id;
end $f$;
create or replace function public.con_orden_fase(p_orden bigint, p jsonb) returns boolean language plpgsql security definer set search_path = '' as $f$
declare o public.con_ordenes; e public.con_etapas; c public.con_parametros; q public.con_equipos; v_fase text := p->>'fase'; v_n integer; v jsonb := coalesce(p->'valores', '{}'); d text[] := '{}'; x record; f date; v_ex jsonb; v_tol numeric; v_t numeric; v_dif numeric; v_ok boolean; v_id bigint; v_lb numeric := 0; v_c numeric := 0; v_nota text := public.avi_t_int(p->>'notas'); v_h numeric; v_tipo text[];
begin
  select * into o from public.con_ordenes where id = p_orden for update; if o.id is null then raise exception 'La orden no existe.'; end if; perform public.con_loc_int(o.localidad_id); f := public.avi_fecha_int(o.localidad_id, (p->>'fecha')::date);
  if o.estado not in ('PLANIFICADA', 'EN PROCESO') then raise exception 'La orden está %: ya no admite fases.', lower(o.estado); end if; select count(*) into v_n from public.con_fases where orden_id = o.id; if o.ruta[v_n + 1] is distinct from v_fase then raise exception 'Sigue la fase de %.', lower(o.ruta[v_n + 1]); end if;
  select * into e from public.con_etapas where id = o.etapa_id; select * into c from public.con_parametros where localidad_id = o.localidad_id; if c.id is null then raise exception 'Carga primero los catálogos base de la planta.'; end if;
  select * into q from public.con_equipos where id = (p->>'equipo_id')::bigint and localidad_id = o.localidad_id;
  v_tipo := case v_fase when 'DOSIFICACIÓN' then array['BÁSCULA'] when 'MOLIENDA' then array['MOLINO'] when 'MIGAJADO' then array['MOLINO'] when 'MEZCLADO' then array['MEZCLADORA'] when 'MELAZADO' then array['MEZCLADORA', 'RECUBRIDOR'] when 'PELETIZADO' then array['PELETIZADORA'] when 'EXTRUSIÓN' then array['EXTRUSORA'] when 'SECADO' then array['SECADOR'] when 'ENFRIADO' then array['ENFRIADOR'] else array['RECUBRIDOR'] end;
  if q.id is null or not (q.tipo = any (v_tipo)) then raise exception 'Elige el equipo (%).', lower(array_to_string(v_tipo, ' o ')); end if; if q.estado <> 'OPERATIVO' then raise exception '% está %.', q.nombre, lower(q.estado); end if;
  if q.dias_calibracion > 0 and coalesce(q.ultima_calibracion, '2000-01-01') + q.dias_calibracion < f then d := d || ('calibración vencida de ' || q.nombre); end if;
  if v_fase = 'DOSIFICACIÓN' then
    v_ex := public.con_exigencia_int(o.id); if v_ex->>'accion' = 'PROHIBIDO' then raise exception 'No se puede producir después del lote % en la misma línea: %. Usa otra línea.', v_ex->>'anterior', lower(coalesce(v_ex->>'motivo', 'riesgo de contaminación')); end if;
    if not (v_ex->>'hecha')::boolean then raise exception 'Antes registra y valida en la línea: % después del lote % (%).', lower(v_ex->>'accion'), v_ex->>'anterior', lower(coalesce(v_ex->>'motivo', 'riesgo de contaminación cruzada')); end if;
    for x in select n.insumo_id, i.nombre, n.porcentaje * o.libras / 100 teo, m.grupo, (y.j->>'pesado')::numeric pesado, (y.j->>'silo_id')::bigint silo from public.avi_formula_lineas n join public.avi_insumos i on i.id = n.insumo_id left join public.con_materias m on m.insumo_id = n.insumo_id left join lateral (select j from jsonb_array_elements(p->'pesajes') j where (j->>'insumo_id')::bigint = n.insumo_id limit 1) y on true where n.formula_id = o.formula_id order by n.porcentaje desc loop
      if x.pesado is null then raise exception 'Falta el peso de %.', x.nombre; end if; v_t := round(x.teo, 3); v_dif := round((x.pesado - v_t) / nullif(v_t, 0) * 100, 2); v_tol := case when x.grupo = 'ADITIVO' then c.tolerancia_micro_pct else c.tolerancia_pct end; v_ok := abs(v_dif) <= v_tol; if not v_ok then d := d || (lower(x.nombre) || ' ' || case when v_dif > 0 then '+' else '' end || trim_scale(v_dif) || ' %'); end if;
      insert into public.con_pesajes (organizacion_id, localidad_id, orden_id, insumo_id, silo_id, teorico, pesado, diferencia_pct, tolerancia_pct, conforme) values (o.organizacion_id, o.localidad_id, o.id, x.insumo_id, x.silo, v_t, x.pesado, v_dif, v_tol, v_ok); if x.silo is not null and x.pesado > 0 then perform public.con_silo_sacar_int(x.silo, x.insumo_id, x.pesado, f, 'DOSIFICACIÓN', o.id); end if;
    end loop;
  elsif v_fase in ('MOLIENDA', 'MIGAJADO') then v_h := (v->>'particula')::numeric; perform public.con_exige_int(v_h > 0, 'Escribe el tamaño de partícula.'); if v_h < e.particula_min or (v_h > e.particula_max and v_fase = 'MOLIENDA') then d := d || ('partícula de ' || trim_scale(v_h) || ' micras'); end if;
  elsif v_fase = 'MEZCLADO' then
    perform public.con_exige_int((v->>'minutos')::numeric > 0, 'Escribe los minutos de mezcla.'); if (v->>'minutos')::numeric < c.mezcla_min then d := d || 'tiempo de mezcla corto'::text; end if; if coalesce((v->>'liquidos_lb')::numeric, 0) > 0 and coalesce((v->>'minutos_liquidos')::numeric, 0) < c.liquidos_min then d := d || 'poco tiempo después de agregar los líquidos'::text; end if; if (v->>'cv_pct')::numeric > c.cv_max then d := d || ('homogeneidad: variación de ' || trim_scale((v->>'cv_pct')::numeric) || ' %'); end if;
    -- Aquí la materia prima se vuelve alimento: sale de la bodega lo que de verdad se pesó y el costo pasa al producto.
    select sum(pesado) into v_lb from public.con_pesajes where orden_id = o.id; insert into public.avi_mezclas (organizacion_id, localidad_id, formula_id, fecha, libras, responsable) values (o.organizacion_id, o.localidad_id, o.formula_id, f, v_lb, 'ORDEN ' || o.lote) returning id into v_id;
    for x in select insumo_id, sum(pesado) l from public.con_pesajes where orden_id = o.id group by insumo_id having sum(pesado) > 0 order by insumo_id loop v_c := v_c - public.avi_mov_int(o.localidad_id, x.insumo_id, f, 'MEZCLA', -x.l, null, jsonb_build_object('mezcla', v_id)); end loop;
    perform public.avi_mov_int(o.localidad_id, (select insumo_id from public.avi_formulas where id = o.formula_id), f, 'MEZCLA', v_lb, v_c, jsonb_build_object('mezcla', v_id)); update public.avi_mezclas set costo = v_c where id = v_id; update public.con_ordenes set mezcla_id = v_id, mezcladas_lb = v_lb, costo = v_c where id = o.id;
  elsif v_fase = 'PELETIZADO' then perform public.con_exige_int((v->>'temperatura')::numeric > 0, 'Escribe la temperatura.'); if (v->>'temperatura')::numeric < c.pellet_temp_min then d := d || ('temperatura de ' || trim_scale((v->>'temperatura')::numeric) || ' °C'); end if; if (v->>'durabilidad')::numeric < c.durabilidad_min then d := d || ('durabilidad de ' || trim_scale((v->>'durabilidad')::numeric) || ' %'); end if;
  elsif v_fase = 'EXTRUSIÓN' then perform public.con_exige_int((v->>'temperatura')::numeric > 0, 'Escribe la temperatura.'); if (v->>'temperatura')::numeric < c.extrusion_temp_min then d := d || ('temperatura de ' || trim_scale((v->>'temperatura')::numeric) || ' °C'); end if; if (v->>'gelatinizacion')::numeric < c.gelatinizacion_min then d := d || ('gelatinización de ' || trim_scale((v->>'gelatinizacion')::numeric) || ' %'); end if;
  elsif v_fase = 'SECADO' then perform public.con_exige_int((v->>'humedad_salida')::numeric > 0, 'Escribe la humedad de salida.'); if (v->>'humedad_salida')::numeric > e.humedad_max then d := d || ('humedad de salida de ' || trim_scale((v->>'humedad_salida')::numeric) || ' %'); end if;
  elsif v_fase = 'ENFRIADO' then perform public.con_exige_int((v->>'temp_salida')::numeric is not null and (v->>'temp_ambiente')::numeric is not null, 'Escribe la temperatura de salida y la del ambiente.'); if (v->>'temp_salida')::numeric - (v->>'temp_ambiente')::numeric > c.enfriado_dif_max then d := d || 'salió caliente: puede condensar humedad en el saco'::text; end if;
  elsif v_fase = 'RECUBRIMIENTO' then perform public.con_exige_int(coalesce((v->>'grasa_pct')::numeric, 0) + coalesce((v->>'palatable_pct')::numeric, 0) > 0, 'Escribe cuánta grasa o palatable se aplicó.');
  elsif v_fase = 'MELAZADO' then perform public.con_exige_int(coalesce((v->>'melaza_pct')::numeric, 0) + coalesce((v->>'aceite_pct')::numeric, 0) > 0, 'Escribe cuánta melaza o aceite se aplicó.'); end if;
  if d <> '{}' and v_nota is null then raise exception 'Fuera de límite: %. Escribe en Notas qué se hizo.', array_to_string(d, '; '); end if;
  insert into public.con_fases (organizacion_id, localidad_id, orden_id, paso, fase, equipo_id, fecha, inicio, fin, responsable, valores, conforme, desviacion, notas) values (o.organizacion_id, o.localidad_id, o.id, v_n + 1, v_fase, q.id, f, (p->>'inicio')::time, (p->>'fin')::time, public.avi_t_int(p->>'responsable'), v, d = '{}', nullif(array_to_string(d, '; '), ''), v_nota);
  update public.con_ordenes set estado = case when v_n + 1 = cardinality(ruta) then 'EN CALIDAD' else 'EN PROCESO' end, inicio = coalesce(inicio, f) where id = o.id; return d = '{}';
end $f$;
create or replace function public.con_orden_estado(p_id bigint, p_accion text, p jsonb default '{}') returns void language plpgsql security definer set search_path = '' as $f$
declare o public.con_ordenes; x public.con_fases; v numeric; v_m text; v_i bigint; f date;
begin
  select * into o from public.con_ordenes where id = p_id for update; if o.id is null then raise exception 'La orden no existe.'; end if; perform public.con_loc_int(o.localidad_id); if o.estado = 'ANULADA' then raise exception 'La orden está anulada.'; end if; select insumo_id into v_i from public.avi_formulas where id = o.formula_id;
  if p_accion = 'LIBERAR' then
    perform public.con_exige_int(o.estado in ('EN CALIDAD', 'RETENIDA'), 'Solo se libera un lote en calidad o retenido.'); perform public.con_exige_int(exists (select 1 from public.con_analisis where orden_id = o.id and estado = 'VIGENTE'), 'Registra primero su análisis de calidad.');
    if (select not conforme from public.con_analisis where orden_id = o.id and estado = 'VIGENTE' order by fecha desc, id desc limit 1) then
      if (select salmonella = 'PRESENTE' from public.con_analisis where orden_id = o.id and estado = 'VIGENTE' order by fecha desc, id desc limit 1) then raise exception 'No se libera un lote con salmonella presente: reprocésalo y vuelve a analizarlo.'; end if; v_m := public.avi_motivo_int(p->>'motivo'); end if; update public.con_ordenes set estado = 'LIBERADA', motivo = v_m where id = o.id;
  elsif p_accion = 'RETENER' then perform public.con_exige_int(o.estado in ('EN CALIDAD', 'LIBERADA', 'TERMINADA'), 'Solo se retiene un lote ya producido.'); update public.con_ordenes set estado = 'RETENIDA', motivo = public.avi_motivo_int(p->>'motivo') where id = o.id;
  elsif p_accion = 'TERMINAR' then
    perform public.con_exige_int(o.estado = 'LIBERADA', 'Primero libera el lote.'); select sum(lb_saco * sacos) into v from public.con_empaques where orden_id = o.id and estado = 'VIGENTE'; perform public.con_exige_int(v > 0, 'Registra primero su empaque.'); v := round(o.mezcladas_lb - v, 3); f := public.avi_fecha_int(o.localidad_id, coalesce((p->>'fecha')::date, public.avi_hoy()));
    -- Lo que se perdió en el proceso sale de la bodega: su costo queda en la cuenta de ajustes.
    if v > 0.005 then perform public.avi_mov_int(o.localidad_id, v_i, f, 'AJUSTE', -v, null, jsonb_build_object('nota', 'MERMA DE PROCESO ' || o.lote)); end if; update public.con_ordenes set estado = 'TERMINADA', merma_lb = v where id = o.id;
  elsif p_accion = 'DESHACER' then
    perform public.con_exige_int(o.estado in ('EN PROCESO', 'EN CALIDAD'), 'Solo se corrige una orden en proceso.'); perform public.con_exige_int(not exists (select 1 from public.con_empaques where orden_id = o.id and estado = 'VIGENTE') and not exists (select 1 from public.con_analisis where orden_id = o.id and estado = 'VIGENTE'), 'Anula primero su análisis y su empaque.');
    select * into x from public.con_fases where orden_id = o.id order by paso desc limit 1; delete from public.con_fases where id = x.id; if x.fase = 'MEZCLADO' and o.mezcla_id is not null then perform public.avi_mezcla_anular(o.mezcla_id, 'CORRECCIÓN DE LA ORDEN ' || o.lote); update public.con_ordenes set mezcla_id = null, mezcladas_lb = null, costo = null where id = o.id; end if;
    if x.fase = 'DOSIFICACIÓN' then delete from public.con_silo_movs where orden_id = o.id and tipo = 'DOSIFICACIÓN'; delete from public.con_pesajes where orden_id = o.id; end if; update public.con_ordenes set estado = case when x.paso = 1 then 'PLANIFICADA' else 'EN PROCESO' end, inicio = case when x.paso > 1 then inicio end where id = o.id;
  elsif p_accion = 'ANULAR' then
    v_m := public.avi_motivo_int(p->>'motivo'); perform public.con_exige_int(not exists (select 1 from public.con_empaques where orden_id = o.id and estado = 'VIGENTE'), 'Anula primero su empaque.'); if o.mezcla_id is not null then perform public.avi_mezcla_anular(o.mezcla_id, v_m); end if; delete from public.con_silo_movs where orden_id = o.id; update public.con_ordenes set estado = 'ANULADA', motivo = v_m where id = o.id;
  else raise exception 'Acción no válida.'; end if;
end $f$;

-- ---------- 7. Calidad, purgas, empaque y despacho ----------
create or replace function public.con_analisis_guardar(p_loc bigint, p jsonb) returns boolean language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.con_loc_int(p_loc); o public.con_ordenes; r public.con_recepciones; a public.con_analisis; e public.con_etapas; m public.con_materias; d text[] := '{}';
begin
  a := jsonb_populate_record(null::public.con_analisis, p - 'id' - 'orden_id' - 'recepcion_id' - 'estado'); a.fecha := public.avi_fecha_int(p_loc, a.fecha);
  perform public.con_exige_int(num_nonnulls(a.humedad, a.proteina, a.grasa, a.fibra, a.calcio, a.fosforo, a.almidon, a.particula, a.aflatoxina, a.fumonisina, a.don, a.salmonella) > 0, 'Escribe al menos un resultado.');
  if p->>'orden_id' is not null then
    select * into o from public.con_ordenes where id = (p->>'orden_id')::bigint and localidad_id = p_loc for update; perform public.con_exige_int(o.estado in ('EN CALIDAD', 'RETENIDA', 'LIBERADA'), 'Elige un lote que ya salió de producción.'); select * into e from public.con_etapas where id = o.etapa_id;
    d := array_remove(array[case when a.humedad > e.humedad_max then 'humedad alta' end, case when a.proteina < e.proteina_min then 'proteína baja' end, case when a.grasa < e.grasa_min then 'grasa baja' end, case when a.fibra > e.fibra_max then 'fibra alta' end, case when a.calcio < e.calcio_min then 'calcio bajo' end, case when a.calcio > e.calcio_max then 'calcio alto' end, case when a.fosforo < e.fosforo_min then 'fósforo bajo' end, case when a.almidon > e.almidon_max then 'almidón alto' end,
      case when a.particula < e.particula_min or a.particula > e.particula_max then 'partícula fuera de rango' end, case when a.aflatoxina > e.aflatoxina_max then 'aflatoxina alta' end, case when a.fumonisina > e.fumonisina_max then 'fumonisina alta' end, case when a.don > e.don_max then 'vomitoxina alta' end, case when a.salmonella = 'PRESENTE' then 'salmonella presente' end], null);
  else
    select * into r from public.con_recepciones where id = (p->>'recepcion_id')::bigint and localidad_id = p_loc; perform public.con_exige_int(r.id is not null and r.estado <> 'ANULADA', 'Elige qué lote se analizó.'); select * into m from public.con_materias where insumo_id = r.insumo_id;
    d := array_remove(array[case when a.humedad > m.humedad_max and r.estado not in ('RECIBIDA', 'LIMPIA') then 'humedad alta' end, case when a.proteina < m.proteina_min then 'proteína baja' end, case when a.aflatoxina > m.aflatoxina_max then 'aflatoxina alta' end, case when a.salmonella = 'PRESENTE' then 'salmonella presente' end], null);
  end if;
  insert into public.con_analisis (organizacion_id, localidad_id, numero, orden_id, recepcion_id, fecha, laboratorio, humedad, proteina, grasa, fibra, calcio, fosforo, almidon, particula, aflatoxina, fumonisina, don, salmonella, conforme, desviacion, responsable, notas)
  values (v_org, p_loc, public.con_num_int('con_analisis', p_loc), o.id, r.id, a.fecha, public.avi_t_int(a.laboratorio), a.humedad, a.proteina, a.grasa, a.fibra, a.calcio, a.fosforo, a.almidon, a.particula, a.aflatoxina, a.fumonisina, a.don, a.salmonella, d = '{}', nullif(array_to_string(d, '; '), ''), public.avi_t_int(a.responsable), public.avi_t_int(a.notas));
  if o.id is not null then update public.con_ordenes set estado = case when d <> '{}' then 'RETENIDA' when estado = 'EN CALIDAD' and coalesce((p->>'liberar')::boolean, true) then 'LIBERADA' else estado end, motivo = case when d <> '{}' then upper(array_to_string(d, '; ')) else motivo end where id = o.id; end if; return d = '{}';
end $f$;
create or replace function public.con_limpieza_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.con_loc_int(p_loc); v_id bigint; v_a bigint := (p->>'anterior_id')::bigint; l bigint := (p->>'linea_id')::bigint; t text := p->>'tipo';
begin
  perform public.con_exige_int(exists (select 1 from public.con_lineas where id = l and localidad_id = p_loc), 'Elige la línea.'); perform public.con_exige_int(t in ('PURGA', 'LIMPIEZA SECA', 'LIMPIEZA HÚMEDA'), 'Elige qué se hizo.'); if t = 'PURGA' then perform public.con_exige_int((p->>'purga_lb')::numeric > 0, 'Escribe cuántas libras se usaron en la purga.'); perform public.con_exige_int(public.avi_t_int(p->>'destino') is not null, 'Escribe a dónde fue el material de la purga.'); end if;
  if coalesce((p->>'validada')::boolean, false) then perform public.con_exige_int(public.avi_t_int(p->>'metodo') is not null, 'Escribe cómo se verificó.'); end if;
  if v_a is null then select id into v_a from public.con_ordenes where linea_id = l and inicio is not null and estado <> 'ANULADA' order by inicio desc, id desc limit 1; end if;
  insert into public.con_limpiezas (organizacion_id, localidad_id, numero, linea_id, fecha, tipo, anterior_id, siguiente_id, purga_lb, destino, metodo, validada, responsable, notas) values (v_org, p_loc, public.con_num_int('con_limpiezas', p_loc), l, public.avi_fecha_int(p_loc, (p->>'fecha')::date), t, v_a, (p->>'siguiente_id')::bigint, (p->>'purga_lb')::numeric, public.avi_t_int(p->>'destino'), public.avi_t_int(p->>'metodo'), coalesce((p->>'validada')::boolean, false), public.avi_t_int(p->>'responsable'), public.avi_t_int(p->>'notas')) returning id into v_id; return v_id;
end $f$;
create or replace function public.con_empacar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.con_loc_int(p_loc); o public.con_ordenes; f date := public.avi_fecha_int(p_loc, (p->>'fecha')::date); v_id bigint; v_lb numeric := (p->>'lb_saco')::numeric * (p->>'sacos')::integer; v_ya numeric; v_s bigint := (p->>'silo_id')::bigint;
begin
  select * into o from public.con_ordenes where id = (p->>'orden_id')::bigint and localidad_id = p_loc for update; perform public.con_exige_int(o.estado in ('EN CALIDAD', 'LIBERADA'), 'Elige un lote que ya salió de producción.'); perform public.con_exige_int(v_lb > 0, 'Escribe las libras por saco y cuántos sacos.');
  select coalesce(sum(lb_saco * sacos), 0) into v_ya from public.con_empaques where orden_id = o.id and estado = 'VIGENTE'; if v_ya + v_lb > o.mezcladas_lb + 0.01 then raise exception 'Solo quedan % libras por empacar de ese lote.', trim_scale(round(o.mezcladas_lb - v_ya, 1)); end if;
  perform public.con_exige_int(coalesce((p->>'sellado_ok')::boolean, false) and coalesce((p->>'etiqueta_ok')::boolean, false), 'Verifica el sello y la etiqueta (especie, etapa, lote y vencimiento) antes de guardar.'); perform public.con_exige_int(v_s is not null, 'Elige en qué bodega queda.');
  insert into public.con_empaques (organizacion_id, localidad_id, orden_id, fecha, lb_saco, sacos, silo_id, equipo_id, vence, responsable) values (v_org, p_loc, o.id, f, (p->>'lb_saco')::numeric, (p->>'sacos')::integer, v_s, (p->>'equipo_id')::bigint, coalesce((p->>'vence')::date, f + (select dias_vida from public.con_etapas where id = o.etapa_id)), public.avi_t_int(p->>'responsable')) returning id into v_id;
  perform public.con_silo_entrar_int(v_s, (select insumo_id from public.avi_formulas where id = o.formula_id), v_lb, f, 'EMPAQUE', null, v_id, o.id); return v_id;
end $f$;
create or replace function public.con_despachar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.con_loc_int(p_loc); f date := public.avi_fecha_int(p_loc, (p->>'fecha')::date); v_id bigint; x record; v_hay integer; v_n integer := 0; v_ant text; v_li jsonb := '[]'; v_v bigint; v_r text := public.avi_t_int(p->>'motivo_rotacion'); y record; q numeric; v numeric;
begin
  perform public.con_exige_int(public.avi_t_int(p->>'cliente') is not null, 'Escribe el cliente.'); perform public.con_exige_int(coalesce((p->>'vehiculo_limpio')::boolean, false), 'Confirma que el vehículo está limpio, seco y sin restos de otros productos.');
  insert into public.con_despachos (organizacion_id, localidad_id, numero, fecha, cliente, direccion, piloto, placa, motivo_rotacion, responsable) values (v_org, p_loc, public.con_num_int('con_despachos', p_loc), f, public.avi_t_int(p->>'cliente'), public.avi_t_int(p->>'direccion'), public.avi_t_int(p->>'piloto'), public.avi_t_int(p->>'placa'), v_r, public.avi_t_int(p->>'responsable')) returning id into v_id;
  for x in select e.*, o.estado oe, o.lote, fo.insumo_id, i.nombre, (j->>'sacos')::integer sale, (j->>'precio')::numeric precio from jsonb_array_elements(p->'lineas') j join public.con_empaques e on e.id = (j->>'empaque_id')::bigint and e.localidad_id = p_loc and e.estado = 'VIGENTE' join public.con_ordenes o on o.id = e.orden_id join public.avi_formulas fo on fo.id = o.formula_id join public.avi_insumos i on i.id = fo.insumo_id where (j->>'sacos')::integer > 0 loop
    v_n := v_n + 1; if x.oe not in ('LIBERADA', 'TERMINADA') then raise exception 'El lote % está %: no se puede despachar.', x.lote, lower(x.oe); end if; if x.vence < f then raise exception 'El lote % venció el %.', x.lote, to_char(x.vence, 'DD/MM/YYYY'); end if;
    select x.sacos - coalesce(sum(l.sacos), 0) into v_hay from public.con_despacho_lineas l join public.con_despachos d on d.id = l.despacho_id and d.estado = 'VIGENTE' where l.empaque_id = x.id; if x.sale > v_hay then raise exception 'Del lote % solo quedan % sacos.', x.lote, v_hay; end if;
    -- Rotación: sale primero lo que vence primero.
    select o2.lote into v_ant from public.con_empaques e2 join public.con_ordenes o2 on o2.id = e2.orden_id and o2.estado in ('LIBERADA', 'TERMINADA') join public.avi_formulas f2 on f2.id = o2.formula_id where e2.localidad_id = p_loc and e2.estado = 'VIGENTE' and f2.insumo_id = x.insumo_id and e2.vence < x.vence and e2.vence >= f and not exists (select 1 from jsonb_array_elements(p->'lineas') j where (j->>'empaque_id')::bigint = e2.id)
      and e2.sacos > coalesce((select sum(l.sacos) from public.con_despacho_lineas l join public.con_despachos d on d.id = l.despacho_id and d.estado = 'VIGENTE' where l.empaque_id = e2.id), 0) order by e2.vence limit 1; if v_ant is not null and v_r is null then raise exception 'El lote % vence antes: despáchalo primero o escribe por qué no.', v_ant; end if;
    insert into public.con_despacho_lineas (organizacion_id, localidad_id, despacho_id, empaque_id, sacos, precio) values (v_org, p_loc, v_id, x.id, x.sale, x.precio); q := x.sale * x.lb_saco;
    for y in select silo_id, sum(libras) c from public.con_silo_movs where empaque_id = x.id group by silo_id having sum(libras) > 0.0005 order by silo_id loop exit when q <= 0.0005; v := least(q, y.c); insert into public.con_silo_movs (organizacion_id, localidad_id, silo_id, insumo_id, empaque_id, orden_id, despacho_id, fecha, tipo, libras) values (v_org, p_loc, y.silo_id, x.insumo_id, x.id, x.orden_id, v_id, f, 'DESPACHO', -v); q := q - v; end loop;
    v_li := v_li || jsonb_build_array(jsonb_build_object('clase', 'CONCENTRADO', 'insumo_id', x.insumo_id, 'presentacion', 'SACO', 'unidades', x.lb_saco, 'cantidad', x.sale, 'precio', x.precio));
  end loop;
  perform public.con_exige_int(v_n > 0, 'Agrega al menos un lote con sus sacos.');
  if coalesce(p->>'venta_id', '') <> '' then v_v := (p->>'venta_id')::bigint; perform public.con_exige_int(exists (select 1 from public.avi_ventas where id = v_v and localidad_id = p_loc and estado = 'VIGENTE'), 'Elige una venta vigente.');
  elsif p->'venta' is not null and jsonb_typeof(p->'venta') = 'object' then v_v := public.avi_venta_guardar(p_loc, (p->'venta') || jsonb_build_object('fecha', f, 'cliente', p->>'cliente', 'lineas', v_li)); end if;
  update public.con_despachos set venta_id = v_v where id = v_id; return v_id;
end $f$;
create or replace function public.con_anular(p_que text, p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare t text := case p_que when 'RECEPCIÓN' then 'con_recepciones' when 'ANÁLISIS' then 'con_analisis' when 'LIMPIEZA' then 'con_limpiezas' when 'EMPAQUE' then 'con_empaques' when 'DESPACHO' then 'con_despachos' end; l bigint; e text; m text := public.avi_motivo_int(p_motivo); k bigint;
begin
  if t is null then raise exception 'Acción no válida.'; end if; execute format('select localidad_id, estado from public.%I where id = $1 for update', t) into l, e using p_id; if l is null then raise exception 'El registro no existe.'; end if; perform public.con_loc_int(l); if e in ('ANULADO', 'ANULADA') then raise exception 'Ya está anulado.'; end if;
  if p_que = 'RECEPCIÓN' then perform public.con_exige_int(not exists (select 1 from public.con_silo_movs where recepcion_id = p_id and tipo <> 'ENTRADA'), 'Ya se usó ese lote: no se puede anular.'); delete from public.con_silo_movs where recepcion_id = p_id; select documento_id into k from public.con_recepciones where id = p_id; if k is not null and exists (select 1 from public.avi_documentos where id = k and estado = 'VIGENTE' and descripcion = 'RECEPCIÓN ' || (select lote from public.con_recepciones where id = p_id)) then perform public.avi_documento_anular(k, m); end if;
  elsif p_que = 'ANÁLISIS' then update public.con_ordenes set estado = 'EN CALIDAD', motivo = null where id = (select orden_id from public.con_analisis where id = p_id) and estado in ('LIBERADA', 'RETENIDA');
  elsif p_que = 'EMPAQUE' then perform public.con_exige_int(not exists (select 1 from public.con_despacho_lineas x join public.con_despachos d on d.id = x.despacho_id and d.estado = 'VIGENTE' where x.empaque_id = p_id), 'Anula primero el despacho de esos sacos.'); perform public.con_exige_int((select o.estado from public.con_empaques x join public.con_ordenes o on o.id = x.orden_id where x.id = p_id) <> 'TERMINADA', 'La orden ya está terminada.'); delete from public.con_silo_movs where empaque_id = p_id;
  elsif p_que = 'DESPACHO' then delete from public.con_silo_movs where despacho_id = p_id; select venta_id into k from public.con_despachos where id = p_id; if k is not null and exists (select 1 from public.avi_ventas where id = k and estado = 'VIGENTE') then perform public.avi_venta_anular(k, m); end if; end if;
  execute format('update public.%I set estado = $2, motivo = $3 where id = $1', t) using p_id, case when t = 'con_recepciones' then 'ANULADA' else 'ANULADO' end, m;
end $f$;

-- ---------- 8. Catálogos base: valores sugeridos ----------
create or replace function public.con_base(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare o bigint := public.con_loc_int(p_loc); n integer := 0; k integer;
begin
  insert into public.avi_parametros (organizacion_id, localidad_id) select o, p_loc where not exists (select 1 from public.avi_parametros where localidad_id = p_loc);
  insert into public.con_parametros (organizacion_id, localidad_id) values (o, p_loc) on conflict do nothing; get diagnostics k = row_count; n := n + k;
  insert into public.con_especies (organizacion_id, localidad_id, codigo, nombre, clave, formas, cuidado) select o, p_loc, v.* from (values
    ('ES-01', 'GALLINAS Y POLLOS', 'GALLINA', 'HARINA, MIGAJA O PELLET PEQUEÑO', 'PARTÍCULA PAREJA PARA QUE NO ESCOJAN; EN POSTURA, CALCIO Y FÓSFORO EN SU PUNTO.'),
    ('ES-02', 'CABALLOS', 'CABALLO', 'PELLET, CUBO O TEXTURIZADO', 'SIN POLVO NI MOHO Y CON EL ALMIDÓN CONTROLADO. NUNCA DESPUÉS DE UN ALIMENTO CON IONÓFOROS.'),
    ('ES-03', 'PERROS', 'PERRO', 'CROQUETA EXTRUIDA', 'COCCIÓN COMPLETA DEL ALMIDÓN, HUMEDAD BAJA Y GRASA APLICADA AL FINAL.'),
    ('ES-04', 'CERDOS', 'CERDO', 'HARINA O PELLET', 'MOLIENDA FINA Y VIGILAR VOMITOXINA Y FUMONISINA.'),
    ('ES-05', 'CONEJOS', 'CONEJO', 'PELLET', 'FIBRA ALTA Y PELLET FIRME, CON POCO POLVO.')) v(a, b, c, d, e) on conflict do nothing; get diagnostics k = row_count; n := n + k;
  insert into public.con_etapas (organizacion_id, localidad_id, especie_id, codigo, nombre, forma, proteina_min, grasa_min, fibra_max, humedad_max, calcio_min, calcio_max, fosforo_min, almidon_max, particula_min, particula_max, aflatoxina_max, fumonisina_max, don_max, dias_vida)
  select o, p_loc, e.id, v.c, v.n, v.f, v.pr, v.gr, v.fi, v.hu, v.ca, v.cb, v.fo, v.al, v.pa, v.pb, v.af, v.fu, v.don, v.dv from (values
    ('GALLINA', 'GA-01', 'INICIACIÓN DE POLLITA', 'MIGAJA', 19, 3, 5, 13, 0.9, 1.3, 0.4, null, 600, 900, 20, 50, 5, 60), ('GALLINA', 'GA-02', 'POSTURA EN HARINA', 'HARINA', 15, 2.5, 6, 13, 3.5, 5, 0.35, null, 800, 1300, 20, 50, 5, 45),
    ('GALLINA', 'GA-03', 'ENGORDE DE POLLO', 'MIGAJA', 19, 4, 5, 13, 0.8, 1.2, 0.4, null, 600, 1000, 20, 50, 5, 60), ('GALLINA', 'GA-04', 'POSTURA EN PELLET', 'PELLET', 15, 2.5, 6, 13, 3.5, 5, 0.35, null, 600, 1000, 20, 50, 5, 60),
    ('CABALLO', 'CA-01', 'MANTENIMIENTO', 'PELLET', 11, 3, 18, 12.5, 0.5, 1.5, 0.3, 30, 600, 1200, 20, 5, 5, 90), ('CABALLO', 'CA-02', 'DEPORTE Y TRABAJO', 'TEXTURIZADO', 12, 5, 14, 13, 0.6, 1.5, 0.35, 35, 800, 2500, 20, 5, 5, 60), ('CABALLO', 'CA-03', 'YEGUA Y POTRO', 'CUBO', 14, 4, 15, 12.5, 0.8, 1.8, 0.5, 28, 600, 1200, 20, 5, 5, 90),
    ('PERRO', 'PE-01', 'ADULTO', 'CROQUETA', 21, 9, 5, 10, 0.6, 2.2, 0.5, null, 300, 600, 20, 10, 2, 365), ('PERRO', 'PE-02', 'CACHORRO', 'CROQUETA', 27, 12, 4, 10, 1, 1.8, 0.8, null, 300, 600, 20, 10, 2, 365),
    ('CERDO', 'CE-01', 'CRECIMIENTO', 'HARINA', 16, 3, 6, 13, 0.6, 1, 0.45, null, 500, 700, 20, 20, 5, 45), ('CONEJO', 'CO-01', 'TODA ETAPA', 'PELLET', 16, 2.5, 18, 12.5, 0.6, 1.3, 0.4, null, 500, 900, 20, 5, 5, 90)
  ) v(e, c, n, f, pr, gr, fi, hu, ca, cb, fo, al, pa, pb, af, fu, don, dv) join public.con_especies e on e.localidad_id = p_loc and e.clave = v.e on conflict do nothing; get diagnostics k = row_count; n := n + k;
  insert into public.con_lineas (organizacion_id, localidad_id, codigo, nombre, especies, capacidad_qq_h, exclusiva, notas) select o, p_loc, v.* from (values
    ('L-01', 'LÍNEA DE AVES', array['GALLINA'], 60::numeric, false, 'HARINA Y MIGAJA.'), ('L-02', 'LÍNEA DE PELETIZADO', array['GALLINA', 'CABALLO', 'CERDO', 'CONEJO'], 40, false, 'COMPARTIDA: EXIGE PURGA O LIMPIEZA AL CAMBIAR DE ESPECIE.'), ('L-03', 'LÍNEA DE PERROS', array['PERRO'], 25, true, 'EXCLUSIVA: LLEVA HARINAS DE ORIGEN ANIMAL.'),
    ('L-04', 'LÍNEA DE TEXTURIZADOS', array['CABALLO'], 30, true, 'MEZCLAS CON MELAZA PARA CABALLOS.'), ('L-05', 'LÍNEA DE MEDICADOS', array['GALLINA', 'CERDO'], 20, true, 'SOLO ALIMENTOS CON MEDICAMENTO.')) v(a, b, c, d, e, f) on conflict do nothing; get diagnostics k = row_count; n := n + k;
  insert into public.con_equipos (organizacion_id, localidad_id, linea_id, codigo, nombre, tipo, capacidad, ultimo_servicio, dias_servicio, ultima_calibracion, dias_calibracion) select o, p_loc, null, v.c, v.n, v.t, v.q, public.avi_hoy() - 20, 90, case when v.t = 'BÁSCULA' then public.avi_hoy() - 40 end, case when v.t = 'BÁSCULA' then 90 end from (values
    ('EQ-01', 'TOLVA DE RECEPCIÓN', 'TOLVA', '200 QUINTALES'), ('EQ-02', 'CRIBA VIBRATORIA', 'CRIBA', '80 QUINTALES POR HORA'), ('EQ-03', 'IMÁN DE PARRILLA', 'IMÁN', 'EN LÍNEA'), ('EQ-04', 'SECADOR DE GRANOS', 'SECADOR', '40 QUINTALES POR HORA'), ('EQ-05', 'BÁSCULA DE MACROS', 'BÁSCULA', '20 QUINTALES'), ('EQ-06', 'BÁSCULA DE MICROS', 'BÁSCULA', '50 LIBRAS'), ('EQ-07', 'MOLINO DE MARTILLOS', 'MOLINO', '60 QUINTALES POR HORA'), ('EQ-08', 'MOLINO DE RODILLOS', 'MOLINO', '40 QUINTALES POR HORA'),
    ('EQ-09', 'MEZCLADORA HORIZONTAL', 'MEZCLADORA', '20 QUINTALES'), ('EQ-10', 'MEZCLADORA VERTICAL', 'MEZCLADORA', '10 QUINTALES'), ('EQ-11', 'PELETIZADORA', 'PELETIZADORA', '40 QUINTALES POR HORA'), ('EQ-12', 'EXTRUSORA', 'EXTRUSORA', '25 QUINTALES POR HORA'), ('EQ-13', 'ENFRIADOR DE CONTRAFLUJO', 'ENFRIADOR', '40 QUINTALES POR HORA'), ('EQ-14', 'TAMBOR RECUBRIDOR', 'RECUBRIDOR', '25 QUINTALES POR HORA'), ('EQ-15', 'ENSACADORA Y COSEDORA', 'ENSACADORA', '120 SACOS POR HORA')) v(c, n, t, q) on conflict do nothing; get diagnostics k = row_count; n := n + k;
  insert into public.con_silos (organizacion_id, localidad_id, codigo, nombre, tipo, grupo, capacidad_lb, ventilado, temp_max, humedad_max) select o, p_loc, v.* from (values
    ('SI-01', 'SILO 1 DE GRANO', 'SILO', 'GRANO', 60000::numeric, true, 30::numeric, 65::numeric), ('SI-02', 'SILO 2 DE GRANO', 'SILO', 'GRANO', 60000, true, 30, 65), ('SI-03', 'SILO 3 DE GRANO', 'SILO', 'GRANO', 40000, true, 30, 65), ('BO-01', 'BODEGA DE HARINAS', 'BODEGA', 'HARINA PROTEICA', 50000, true, 30, 65), ('BO-02', 'CUARTO DE ADITIVOS', 'BODEGA', 'ADITIVO', 20000, true, 25, 60), ('TQ-01', 'TANQUE DE ACEITE', 'TANQUE', 'LÍQUIDO', 15000, false, 40, 100), ('TQ-02', 'TANQUE DE MELAZA', 'TANQUE', 'LÍQUIDO', 15000, false, 40, 100), ('TQ-03', 'TANQUE DE PALATABLE', 'TANQUE', 'LÍQUIDO', 5000, false, 40, 100), ('BO-03', 'BODEGA DE PRODUCTO TERMINADO', 'BODEGA', 'TERMINADO', 80000, true, 30, 65)) v(a, b, c, d, e, f, g, h) on conflict do nothing; get diagnostics k = row_count; n := n + k;
  insert into public.con_reglas (organizacion_id, localidad_id, de, a, accion, purga_lb, motivo) select o, p_loc, d.d, a.a, case when d.d = a.a then 'LIBRE' when d.d = 'MEDICADO' then case a.a when 'CABALLO' then 'PROHIBIDO' when 'PERRO' then 'LIMPIEZA HÚMEDA' when 'CONEJO' then 'LIMPIEZA HÚMEDA' else 'PURGA' end when d.d = 'ORIGEN ANIMAL' then case a.a when 'PERRO' then 'LIBRE' when 'CABALLO' then 'LIMPIEZA HÚMEDA' when 'CONEJO' then 'LIMPIEZA HÚMEDA' else 'LIMPIEZA SECA' end when a.a = 'PERRO' then 'LIMPIEZA SECA' else 'PURGA' end, 100,
    case when d.d = a.a then null when d.d = 'MEDICADO' then case a.a when 'CABALLO' then 'LOS COCCIDIOSTÁTICOS IONÓFOROS PUEDEN MATAR A UN CABALLO' else 'RESIDUOS DE MEDICAMENTO' end when d.d = 'ORIGEN ANIMAL' then 'RESTOS DE HARINAS DE ORIGEN ANIMAL' else 'MEZCLA DE INGREDIENTES Y ALÉRGENOS ENTRE ESPECIES' end
    from unnest(array['MEDICADO', 'ORIGEN ANIMAL', 'GALLINA', 'CABALLO', 'PERRO', 'CERDO', 'CONEJO']) d(d) cross join unnest(array['GALLINA', 'CABALLO', 'PERRO', 'CERDO', 'CONEJO']) a(a) on conflict do nothing; get diagnostics k = row_count; n := n + k;
  -- Ficha de cada materia prima según su nombre; lo demás queda como aditivo para que se revise.
  insert into public.con_materias (organizacion_id, localidad_id, insumo_id, grupo, humedad_max, impureza_max, proteina_min, aflatoxina_max, origen_animal, medicado, alergeno, especies_no)
  select o, p_loc, i.id, g.g, case g.g when 'GRANO' then 14 when 'HARINA PROTEICA' then 12 end, case g.g when 'GRANO' then 2 when 'HARINA PROTEICA' then 1 end, case when i.nombre like '%SOYA%' then 44 end, case when g.g in ('GRANO', 'HARINA PROTEICA') then 20 end, g.an, g.me, case when i.nombre like '%SOYA%' then 'SOYA' when i.nombre ~ 'TRIGO|AFRECHO' then 'GLUTEN' end, case when g.me then array['CABALLO', 'PERRO', 'CONEJO'] when g.an then array['CABALLO', 'CONEJO'] else '{}'::text[] end
  from public.avi_insumos i cross join lateral (select case when i.nombre ~ 'ACEITE|MELAZA|GRASA|PALATABLE' then 'LÍQUIDO' when i.nombre ~ 'HARINA|AFRECHO|CARNE|ALFALFA|GLUTEN' then 'HARINA PROTEICA' when i.nombre ~ 'MA[IÍ]Z|SORGO|AVENA|ARROZ|CEBADA|TRIGO' then 'GRANO' else 'ADITIVO' end g, i.nombre ~ 'CARNE|HUESO|SANGRE|PESCADO|PLUMA' an, i.nombre ~ 'MEDICAD|COCCIDIOST' me) g where i.localidad_id = p_loc and i.tipo = 'MATERIA PRIMA' on conflict do nothing; get diagnostics k = row_count; n := n + k;
  return n;
end $f$;

-- ---------- 9. Módulo y menú ----------
do $d$
declare v_mod bigint; v_cod integer; v_o integer; x record;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'CDO' limit 1;
  if v_mod is null then select coalesce(max(codigo), 0) + 1 into v_cod from public.modulos_sistema where modulo_mayor_id is null and codigo < 100; insert into public.modulos_sistema (codigo, siglas, descripcion, activo) values (v_cod, 'CDO', 'ADMINISTRACIÓN DE CONCENTRADOS', true) returning id into v_mod; end if;
  insert into public.rol_modulos (rol_id, modulo, puede_ver, puede_editar) select id, 'concentrados', true, true from public.roles where id in ('superadministrador', 'administrador') on conflict (rol_id, modulo) do nothing;
  select coalesce(max(orden), 0) into v_o from public.opciones_sistema;
  for x in select v.*, row_number() over () n from (values
    ('catalogos', 'Producto', 'con-especies', 'Especies'), ('catalogos', 'Producto', 'con-etapas', 'Especificaciones por etapa'), ('catalogos', 'Producto', 'con-tipos', 'Tipos de concentrado'), ('catalogos', 'Producto', 'con-insumos', 'Materias primas e insumos'), ('catalogos', 'Producto', 'con-materias', 'Fichas de materia prima'),
    ('catalogos', 'Planta y reglas', 'con-lineas', 'Líneas de producción'), ('catalogos', 'Planta y reglas', 'con-equipos', 'Equipos de la planta'), ('catalogos', 'Planta y reglas', 'con-silos', 'Silos y bodegas'), ('catalogos', 'Planta y reglas', 'con-reglas', 'Reglas entre especies'), ('catalogos', 'Planta y reglas', 'con-parametros', 'Parámetros de la planta'), ('catalogos', 'Planta y reglas', 'con-cuentas', 'Cuentas contables'),
    ('mantenimientos', 'Recepción y almacenamiento', 'con-tablero', 'Tablero de la planta'), ('mantenimientos', 'Recepción y almacenamiento', 'con-recepcion', 'Recepción, limpieza y secado'), ('mantenimientos', 'Recepción y almacenamiento', 'con-almacen', 'Existencia en silos y bodegas'),
    ('mantenimientos', 'Producción', 'con-formulas', 'Fórmulas por especie'), ('mantenimientos', 'Producción', 'con-ordenes', 'Órdenes de producción'), ('mantenimientos', 'Producción', 'con-fases', 'Bitácora de fases'), ('mantenimientos', 'Producción', 'con-limpiezas', 'Purgas y limpiezas'),
    ('servicios', 'Calidad y salida', 'con-calidad', 'Calidad e inocuidad'), ('servicios', 'Calidad y salida', 'con-empaque', 'Empaque y etiquetado'), ('servicios', 'Calidad y salida', 'con-despacho', 'Despacho y rotación'), ('servicios', 'Compras y ventas', 'con-compras', 'Compras y gastos'), ('servicios', 'Compras y ventas', 'con-venta', 'Concentrados: venta y Kardex'), ('servicios', 'Compras y ventas', 'con-ventas', 'Ventas'), ('servicios', 'Compras y ventas', 'con-saldos', 'Cobros y pagos'),
    ('procesos', 'Costos y contabilidad', 'con-costos', 'Costos por lote'), ('procesos', 'Costos y contabilidad', 'con-contabilizar', 'Contabilización de concentrados'), ('consultas', 'Consultas', 'con-trazabilidad', 'Trazabilidad de lotes'), ('consultas', 'Consultas', 'con-inventario', 'Existencias y Kardex'), ('consultas', 'Consultas', 'con-operaciones', 'Operaciones financieras'), ('reportes', 'Reportes', 'con-reportes', 'Reportes de la planta')) v(g, s, c, no) loop
    if not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = x.c) then insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, x.g, x.s, x.c, x.no, v_o + x.n); end if;
  end loop;
end $d$;

-- ---------- 10. Quién puede llamar qué ----------
do $d$ declare x record; begin
  for x in select p.oid::regprocedure f, p.proname n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'con\_%' and p.prosecdef is not null and p.proname in ('con_organizaciones', 'con_editables', 'con_loc_int', 'con_preparar', 'con_exige_int', 'con_num_int', 'con_ruta_int', 'con_silo_sacar_int', 'con_silo_entrar_int', 'con_silo_revisa_int', 'con_exigencia_int', 'con_recepcion_guardar', 'con_recepcion_fase', 'con_silo_mover', 'con_silo_revisar', 'con_exigencia', 'con_orden_guardar', 'con_orden_fase', 'con_orden_estado', 'con_analisis_guardar', 'con_limpieza_guardar', 'con_empacar', 'con_despachar', 'con_anular', 'con_base') loop
    execute format('revoke execute on function %s from public, anon, authenticated', x.f); if x.n !~ '_int$' and x.n <> 'con_preparar' then execute format('grant execute on function %s to authenticated', x.f); end if;
  end loop;
end $d$;

commit;
notify pgrst, 'reload schema';
