-- 749 · Administración Avícola: naves avícolas y todos sus procesos.
--   Granjas y ficha de cada nave, procesos internos y externos con sus puntos de control, bitácora, enfermedades, casos, muestras de laboratorio,
--   fotografías, horas del personal y carga de la nómina de producción avícola al costo de cada nave.
--   No borra datos. Se puede repetir. Requiere 742 (áreas de nómina) y 745 a 747. Si se repite el 742, repetir después el 747 y este.
do $$ begin if to_regprocedure('public.avi_ejemplo(bigint,boolean)') is null or to_regclass('public.cul_jornadas') is null then raise exception 'Faltan los scripts 742 (áreas de nómina) o 745 a 747 (Administración Avícola).'; end if; end $$;

-- ---------- 1. Granjas y ficha de la nave ----------
create table if not exists public.avi_granjas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo text not null, nombre text not null, municipio text, departamento text, direccion text, registro_sanitario text, responsable text, notas text, activo boolean not null default true, unique (localidad_id, codigo));
alter table public.avi_galpones add column if not exists granja_id bigint references public.avi_granjas(id), add column if not exists clase text not null default 'POSTURA', add column if not exists largo_m numeric(8,2), add column if not exists ancho_m numeric(8,2), add column if not exists alto_m numeric(6,2),
  add column if not exists ventilacion text not null default 'NATURAL', add column if not exists temp_min numeric(5,2), add column if not exists temp_max numeric(5,2), add column if not exists humedad_min numeric(5,2), add column if not exists humedad_max numeric(5,2), add column if not exists dias_descanso integer, add column if not exists responsable text, add column if not exists notas text;
alter table public.avi_galpones drop constraint if exists avi_galpones_ficha_ck;
alter table public.avi_galpones add constraint avi_galpones_ficha_ck check (clase in ('POSTURA', 'CRÍA Y LEVANTE', 'REPRODUCTORAS', 'CUARENTENA', 'ENFERMERÍA') and ventilacion in ('NATURAL', 'EXTRACTORES', 'TÚNEL', 'AMBIENTE CONTROLADO')
  and coalesce(largo_m, 0) >= 0 and coalesce(ancho_m, 0) >= 0 and coalesce(alto_m, 0) >= 0 and coalesce(dias_descanso, 0) between 0 and 180 and coalesce(temp_max > temp_min, true) and coalesce(humedad_max > humedad_min, true));
alter table public.avi_parametros add column if not exists dias_descanso integer not null default 21;
alter table public.avi_parametros drop constraint if exists avi_parametros_descanso_ck; alter table public.avi_parametros add constraint avi_parametros_descanso_ck check (dias_descanso between 0 and 180);

-- ---------- 2. Procesos, sanidad, fotografías y personal ----------
create table if not exists public.avi_procesos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  numero integer not null, nombre text not null, grupo text not null default 'OPERACIÓN' check (grupo in ('OPERACIÓN', 'LIMPIEZA', 'BIOSEGURIDAD', 'CALIDAD E INOCUIDAD', 'MANTENIMIENTO')), ambito text not null default 'INTERNO' check (ambito in ('INTERNO', 'EXTERNO')),
  por_nave boolean not null default true, cada_dias integer check (cada_dias between 1 and 1095), puntos text, referencia text, activo boolean not null default true, unique (localidad_id, nombre));
comment on column public.avi_procesos.puntos is 'Puntos de control separados por punto y coma.';
create table if not exists public.avi_registros (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  proceso_id bigint not null references public.avi_procesos(id), galpon_id bigint references public.avi_galpones(id), lote_id bigint references public.avi_lotes(id), fecha date not null, puntos jsonb not null default '[]'::jsonb, resultado text not null check (resultado in ('CONFORME', 'NO CONFORME')),
  accion text, corregido_en date, entidad text, documento text, responsable text, supervisado_por text, observaciones text, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text, check (resultado = 'CONFORME' or accion is not null), check (corregido_en is null or corregido_en >= fecha));
create table if not exists public.avi_enfermedades (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  nombre text not null, clase text not null default 'VIRAL' check (clase in ('VIRAL', 'BACTERIANA', 'PARASITARIA', 'HONGOS', 'NUTRICIONAL', 'AMBIENTAL O MANEJO')), signos text, prevencion text, manejo text, notificable boolean not null default false, activo boolean not null default true, unique (localidad_id, nombre));
create table if not exists public.avi_casos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  galpon_id bigint not null references public.avi_galpones(id), lote_id bigint references public.avi_lotes(id), enfermedad_id bigint references public.avi_enfermedades(id), fecha date not null, severidad text not null default 'LEVE' check (severidad in ('LEVE', 'MODERADA', 'GRAVE')), diagnostico text not null default 'SOSPECHA' check (diagnostico in ('SOSPECHA', 'CONFIRMADO', 'DESCARTADO')),
  aves_afectadas integer not null default 0 check (aves_afectadas >= 0), signos text not null, manejo text, atendido_por text, notificado_en date, situacion text not null default 'ABIERTO' check (situacion in ('ABIERTO', 'CERRADO')), fecha_cierre date, cierre text, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text, check (situacion = 'ABIERTO' or fecha_cierre >= fecha));
create table if not exists public.avi_muestras (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  galpon_id bigint references public.avi_galpones(id), lote_id bigint references public.avi_lotes(id), caso_id bigint references public.avi_casos(id), codigo text not null, tipo text not null check (tipo in ('SANGRE', 'HECES', 'ÓRGANOS', 'HISOPADO', 'HUEVO', 'AGUA', 'ALIMENTO', 'SUPERFICIES')), analisis text not null, laboratorio text, fecha date not null,
  fecha_resultado date, resultado text, conforme boolean, valor numeric(12,2) not null default 0 check (valor >= 0), estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text, unique (localidad_id, codigo), check (fecha_resultado is null or fecha_resultado >= fecha));
create table if not exists public.avi_fotos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  galpon_id bigint references public.avi_galpones(id), lote_id bigint references public.avi_lotes(id), caso_id bigint references public.avi_casos(id), muestra_id bigint references public.avi_muestras(id), enfermedad_id bigint references public.avi_enfermedades(id), registro_id bigint references public.avi_registros(id),
  ruta text not null unique, fecha date not null, clase text not null default 'NAVE' check (clase in ('NAVE', 'AVES', 'HUEVO', 'EQUIPO', 'LIMPIEZA', 'SANIDAD', 'OTRO')), nota text, principal boolean not null default false, check (num_nonnulls(galpon_id, lote_id, caso_id, muestra_id, enfermedad_id, registro_id) >= 1));
create table if not exists public.avi_nomina_repartos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  planilla_id bigint not null references public.nom_planillas(id), fecha date not null, total numeric(14,2) not null check (total > 0), horas numeric(12,2) not null default 0, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text);
create unique index if not exists avi_nomina_repartos_vigente_idx on public.avi_nomina_repartos (planilla_id) where estado = 'VIGENTE';
create table if not exists public.avi_jornadas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  empleado_id bigint not null references public.nom_empleados(id), galpon_id bigint references public.avi_galpones(id), proceso_id bigint references public.avi_procesos(id), fecha date not null, actividad text not null, horas numeric(5,2) not null check (horas > 0 and horas <= 16), observaciones text, reparto_id bigint references public.avi_nomina_repartos(id));
alter table public.avi_documentos add column if not exists reparto_id bigint references public.avi_nomina_repartos(id);

-- ---------- 3. Empresa, ejemplos y referencias (la misma función del 745) ----------
create or replace function public.avi_preparar() returns trigger language plpgsql security definer set search_path = '' as $f$
declare v_org bigint; v_e boolean; x record; j jsonb;
begin
  select organizacion_id into v_org from public.localidades where id = new.localidad_id;
  if v_org is null then raise exception 'La empresa no existe.'; end if;
  if tg_op = 'UPDATE' and new.localidad_id <> old.localidad_id then raise exception 'El registro no se puede cambiar de empresa.'; end if;
  new.organizacion_id := v_org; if tg_op = 'UPDATE' then new.es_ejemplo := old.es_ejemplo; end if; j := to_jsonb(new);
  for x in select * from (values ('galpon_id', 'avi_galpones'), ('raza_id', 'avi_razas'), ('fase_id', 'avi_fases'), ('tamano_id', 'avi_tamanos'), ('insumo_id', 'avi_insumos'), ('alimento_id', 'avi_insumos'), ('formula_id', 'avi_formulas'), ('lote_id', 'avi_lotes'), ('documento_id', 'avi_documentos'), ('venta_id', 'avi_ventas'), ('equipo_id', 'avi_equipos'), ('plan_id', 'avi_plan'),
    ('granja_id', 'avi_granjas'), ('proceso_id', 'avi_procesos'), ('enfermedad_id', 'avi_enfermedades'), ('caso_id', 'avi_casos'), ('muestra_id', 'avi_muestras'), ('registro_id', 'avi_registros'), ('reparto_id', 'avi_nomina_repartos'), ('despacho_id', 'avi_despachos'), ('formato_id', 'avi_calidad_formatos'), ('control_id', 'avi_calidad_documentos')) as r(k, t) loop
    continue when j->>x.k is null;
    v_e := null; execute format('select es_ejemplo from public.%I where id = $1 and localidad_id = $2', x.t) into v_e using (j->>x.k)::bigint, new.localidad_id;
    if v_e is null then raise exception 'El registro elegido no es de la empresa (%).', x.k; end if;
    -- Lo que se anota sobre un ejemplo también es ejemplo: no llega a Contabilidad ni a Bancos.
    if v_e and x.t in ('avi_galpones', 'avi_insumos', 'avi_formulas', 'avi_lotes', 'avi_documentos', 'avi_ventas', 'avi_granjas', 'avi_casos', 'avi_muestras', 'avi_registros', 'avi_despachos', 'avi_calidad_documentos') then new.es_ejemplo := true; end if;
  end loop;
  return new;
end;
$f$;
revoke execute on function public.avi_preparar() from public, anon, authenticated;

do $$
declare t text; c text; v_libre text[] := array['avi_granjas', 'avi_procesos', 'avi_enfermedades'];
begin
  foreach t in array v_libre || array['avi_registros', 'avi_casos', 'avi_muestras', 'avi_fotos', 'avi_jornadas', 'avi_nomina_repartos'] loop
    execute format('alter table public.%I add column if not exists es_ejemplo boolean not null default (coalesce(current_setting(''avi.ejemplo'', true), '''') = ''si'')', t);
    foreach c in array array['creado_por uuid', 'creado_por_nombre text', 'creado_en timestamptz default now()', 'modificado_por uuid', 'modificado_por_nombre text', 'modificado_en timestamptz'] loop execute format('alter table public.%I add column if not exists %s', t, c); end loop;
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('drop trigger if exists %I on public.%I', t || '_a_preparar', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.avi_preparar()', t || '_a_preparar', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    foreach c in array array['leer', 'crear', 'modificar', 'quitar'] loop execute format('drop policy if exists %I on public.%I', t || ': ' || c, t); end loop;
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.avi_organizaciones())::bigint[]))', t || ': leer', t);
    if t = any (v_libre) then
      c := 'organizacion_id = any ((select public.avi_editables())::bigint[])';
      execute format('grant insert, update, delete on public.%I to authenticated', t);
      execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || ': crear', t, c);
      execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || ': modificar', t, c, c);
      execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || ': quitar', t, c);
    end if;
  end loop;
  for t, c in select k.table_name, k.column_name from information_schema.columns k where k.table_schema = 'public' and k.table_name = any (array['avi_granjas', 'avi_procesos', 'avi_enfermedades', 'avi_registros', 'avi_casos', 'avi_muestras', 'avi_fotos', 'avi_jornadas', 'avi_nomina_repartos', 'avi_galpones', 'avi_documentos']) and k.column_name in ('organizacion_id', 'galpon_id', 'lote_id', 'proceso_id', 'enfermedad_id', 'caso_id', 'muestra_id', 'registro_id', 'granja_id', 'empleado_id', 'planilla_id', 'reparto_id') loop
    execute format('create index if not exists %I on public.%I (%I)', t || '_' || replace(c, '_id', '') || '_idx', t, c);
  end loop;
  foreach t in array array['avi_registros', 'avi_casos', 'avi_muestras', 'avi_fotos', 'avi_jornadas', 'avi_nomina_repartos'] loop execute format('create index if not exists %I on public.%I (localidad_id, fecha)', t || '_loc_fecha_idx', t); end loop;
end $$;

-- ---------- 4. Bitácora de procesos ----------
create or replace function public.avi_registro_guardar(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); r public.avi_registros; q public.avi_procesos; f date := (p->>'fecha')::date; g bigint := nullif(p->>'galpon_id', '')::bigint; v_l bigint; v_p jsonb; v_r text; v_a text := public.avi_t_int(p->>'accion'); v_id bigint; v_c date := nullif(p->>'corregido_en', '')::date;
begin
  if f is null or f > public.avi_hoy() or v_c > public.avi_hoy() then raise exception 'Escribe una fecha que no sea posterior a hoy.'; end if;
  select * into q from public.avi_procesos where id = (p->>'proceso_id')::bigint and localidad_id = p_loc; if q.id is null then raise exception 'Elige el proceso.'; end if;
  if q.por_nave and g is null then raise exception 'Elige la nave.'; end if;
  if p_id is not null then select * into r from public.avi_registros where id = p_id and localidad_id = p_loc for update; if r.id is null or r.estado <> 'VIGENTE' then raise exception 'El registro no se puede cambiar.'; end if; end if;
  select coalesce(jsonb_agg(jsonb_build_object('t', upper(trim(y->>'t')), 'ok', (y->>'ok')::boolean)), '[]') into v_p from jsonb_array_elements(coalesce(p->'puntos', '[]')) y where nullif(trim(y->>'t'), '') is not null;
  v_r := case when exists (select 1 from jsonb_array_elements(v_p) y where (y->>'ok')::boolean is false) or p->>'resultado' = 'NO CONFORME' then 'NO CONFORME' else 'CONFORME' end;
  if v_r = 'NO CONFORME' and v_a is null then raise exception 'Hay un punto que no se cumplió: escribe la acción correctiva.'; end if; if v_c < f then raise exception 'La corrección no puede ser anterior al registro.'; end if;
  select a.lote_id into v_l from public.avi_aves a where a.galpon_id = g and a.fecha <= f group by a.lote_id having sum(a.cantidad) > 0 order by sum(a.cantidad) desc limit 1;
  if p_id is null then
    insert into public.avi_registros (organizacion_id, localidad_id, proceso_id, galpon_id, lote_id, fecha, puntos, resultado, accion, corregido_en, entidad, documento, responsable, supervisado_por, observaciones)
    values (v_org, p_loc, q.id, g, v_l, f, v_p, v_r, v_a, v_c, public.avi_t_int(p->>'entidad'), public.avi_t_int(p->>'documento'), public.avi_t_int(p->>'responsable'), public.avi_t_int(p->>'supervisado_por'), public.avi_t_int(p->>'observaciones')) returning id into v_id;
  else
    update public.avi_registros set proceso_id = q.id, galpon_id = g, lote_id = v_l, fecha = f, puntos = v_p, resultado = v_r, accion = v_a, corregido_en = v_c, entidad = public.avi_t_int(p->>'entidad'), documento = public.avi_t_int(p->>'documento'), responsable = public.avi_t_int(p->>'responsable'), supervisado_por = public.avi_t_int(p->>'supervisado_por'), observaciones = public.avi_t_int(p->>'observaciones') where id = r.id; v_id := r.id;
  end if;
  return v_id;
end;
$f$;

-- ---------- 5. Casos de enfermedad y muestras ----------
create or replace function public.avi_caso_guardar(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); c public.avi_casos; f date := (p->>'fecha')::date; g bigint := nullif(p->>'galpon_id', '')::bigint; v_l bigint; v_n integer; v_a integer := coalesce((p->>'aves_afectadas')::integer, 0); v_s text := public.avi_t_int(p->>'signos'); v_id bigint; v_e bigint := nullif(p->>'enfermedad_id', '')::bigint; v_x date := nullif(p->>'notificado_en', '')::date;
begin
  if f is null or f > public.avi_hoy() or v_x > public.avi_hoy() then raise exception 'Escribe una fecha que no sea posterior a hoy.'; end if; if g is null then raise exception 'Elige la nave.'; end if; if v_s is null then raise exception 'Describe los signos que se observan.'; end if;
  if p->>'diagnostico' = 'CONFIRMADO' and v_e is null then raise exception 'Elige la enfermedad confirmada.'; end if;
  if p_id is not null then select * into c from public.avi_casos where id = p_id and localidad_id = p_loc for update; if c.id is null or c.estado <> 'VIGENTE' then raise exception 'El caso no se puede cambiar.'; end if; if c.situacion = 'CERRADO' then raise exception 'El caso está cerrado: reábrelo para cambiarlo.'; end if; end if;
  select a.lote_id, sum(a.cantidad) into v_l, v_n from public.avi_aves a where a.galpon_id = g and a.fecha <= f group by a.lote_id having sum(a.cantidad) > 0 order by 2 desc limit 1;
  if v_a > coalesce((select sum(a.cantidad) from public.avi_aves a where a.galpon_id = g and a.fecha < f), v_n, 0) and v_a > coalesce(v_n, 0) then raise exception 'La nave tenía % aves ese día: revisa cuántas están afectadas.', coalesce(v_n, 0); end if;
  if p_id is null then
    insert into public.avi_casos (organizacion_id, localidad_id, galpon_id, lote_id, enfermedad_id, fecha, severidad, diagnostico, aves_afectadas, signos, manejo, atendido_por, notificado_en)
    values (v_org, p_loc, g, v_l, v_e, f, coalesce(p->>'severidad', 'LEVE'), coalesce(p->>'diagnostico', 'SOSPECHA'), v_a, v_s, public.avi_t_int(p->>'manejo'), public.avi_t_int(p->>'atendido_por'), v_x) returning id into v_id;
  else
    update public.avi_casos set galpon_id = g, lote_id = v_l, enfermedad_id = v_e, fecha = f, severidad = coalesce(p->>'severidad', severidad), diagnostico = coalesce(p->>'diagnostico', diagnostico), aves_afectadas = v_a, signos = v_s, manejo = public.avi_t_int(p->>'manejo'), atendido_por = public.avi_t_int(p->>'atendido_por'), notificado_en = v_x where id = c.id; v_id := c.id;
  end if;
  return v_id;
end;
$f$;
create or replace function public.avi_caso_estado(p_id bigint, p_accion text, p jsonb default '{}') returns void language plpgsql security definer set search_path = '' as $f$
declare c public.avi_casos; f date := (p->>'fecha')::date;
begin
  select * into c from public.avi_casos where id = p_id for update; perform public.avi_exige(c.organizacion_id); if c.estado <> 'VIGENTE' then raise exception 'El caso está anulado.'; end if;
  if p_accion = 'CERRAR' then
    if f is null or f > public.avi_hoy() or f < c.fecha then raise exception 'Revisa la fecha de cierre.'; end if; if public.avi_t_int(p->>'cierre') is null then raise exception 'Escribe cómo terminó el caso.'; end if;
    update public.avi_casos set situacion = 'CERRADO', fecha_cierre = f, cierre = public.avi_t_int(p->>'cierre') where id = c.id;
  elsif p_accion = 'REABRIR' then update public.avi_casos set situacion = 'ABIERTO', fecha_cierre = null, cierre = null where id = c.id;
  else raise exception 'Acción no válida.'; end if;
end;
$f$;
create or replace function public.avi_muestra_guardar(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); m public.avi_muestras; f date := (p->>'fecha')::date; fr date := nullif(p->>'fecha_resultado', '')::date; g bigint := nullif(p->>'galpon_id', '')::bigint; k bigint := nullif(p->>'caso_id', '')::bigint; v_l bigint; v_id bigint; v_cod text; n integer; v_a text := public.avi_t_int(p->>'analisis'); v_c boolean := case p->>'conforme' when 'SI' then true when 'NO' then false end;
begin
  if f is null or f > public.avi_hoy() or fr > public.avi_hoy() then raise exception 'Escribe una fecha que no sea posterior a hoy.'; end if; if fr < f then raise exception 'El resultado no puede ser anterior a la muestra.'; end if; if v_a is null then raise exception 'Escribe qué se analiza.'; end if;
  if fr is not null and public.avi_t_int(p->>'resultado') is null then raise exception 'Escribe el resultado del laboratorio.'; end if; if fr is null and public.avi_t_int(p->>'resultado') is not null then raise exception 'Escribe la fecha del resultado.'; end if;
  if k is not null then select galpon_id into g from public.avi_casos where id = k and localidad_id = p_loc and estado = 'VIGENTE'; if g is null then raise exception 'El caso no existe.'; end if; end if;
  select a.lote_id into v_l from public.avi_aves a where a.galpon_id = g and a.fecha <= f group by a.lote_id having sum(a.cantidad) > 0 order by sum(a.cantidad) desc limit 1;
  if p_id is null then
    perform pg_advisory_xact_lock(4907, p_loc::integer); select count(*) + 1 into n from public.avi_muestras where localidad_id = p_loc;
    loop v_cod := 'M' || to_char(f, 'YY') || '-' || lpad(n::text, 3, '0'); exit when not exists (select 1 from public.avi_muestras where localidad_id = p_loc and codigo = v_cod); n := n + 1; end loop;
    insert into public.avi_muestras (organizacion_id, localidad_id, galpon_id, lote_id, caso_id, codigo, tipo, analisis, laboratorio, fecha, fecha_resultado, resultado, conforme, valor)
    values (v_org, p_loc, g, v_l, k, v_cod, p->>'tipo', v_a, public.avi_t_int(p->>'laboratorio'), f, fr, public.avi_t_int(p->>'resultado'), case when fr is not null then v_c end, coalesce((p->>'valor')::numeric, 0)) returning id into v_id;
  else
    select * into m from public.avi_muestras where id = p_id and localidad_id = p_loc for update; if m.id is null or m.estado <> 'VIGENTE' then raise exception 'La muestra no se puede cambiar.'; end if;
    update public.avi_muestras set galpon_id = g, lote_id = v_l, caso_id = k, tipo = p->>'tipo', analisis = v_a, laboratorio = public.avi_t_int(p->>'laboratorio'), fecha = f, fecha_resultado = fr, resultado = public.avi_t_int(p->>'resultado'), conforme = case when fr is not null then v_c end, valor = coalesce((p->>'valor')::numeric, 0) where id = m.id; v_id := m.id;
  end if;
  return v_id;
end;
$f$;
-- Anular un registro de la bitácora, un caso o una muestra: queda guardado con su motivo.
create or replace function public.avi_anular(p_que text, p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare v_t text := case p_que when 'REGISTRO' then 'avi_registros' when 'CASO' then 'avi_casos' when 'MUESTRA' then 'avi_muestras' end; v_o bigint; v_e text;
begin
  if v_t is null then raise exception 'Acción no válida.'; end if;
  execute format('select organizacion_id, estado from public.%I where id = $1 for update', v_t) into v_o, v_e using p_id; perform public.avi_exige(v_o); if v_e <> 'VIGENTE' then raise exception 'Ya está anulado.'; end if;
  if p_que = 'CASO' and exists (select 1 from public.avi_muestras where caso_id = p_id and estado = 'VIGENTE') then raise exception 'El caso tiene muestras: anúlalas primero.'; end if;
  execute format('update public.%I set estado = ''ANULADO'', motivo_anulacion = $2 where id = $1', v_t) using p_id, public.avi_motivo_int(p_motivo);
end;
$f$;

-- ---------- 6. Fotografías (privadas: solo quien ve la granja) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('avicola-fotos', 'avicola-fotos', false, 3145728, array['image/jpeg']) on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "avicola fotos: leer" on storage.objects;
create policy "avicola fotos: leer" on storage.objects for select to authenticated using (bucket_id = 'avicola-fotos' and (storage.foldername(objects.name))[1] in (select x::text from unnest((select public.avi_organizaciones())::bigint[]) x));
drop policy if exists "avicola fotos: subir" on storage.objects;
create policy "avicola fotos: subir" on storage.objects for insert to authenticated with check (bucket_id = 'avicola-fotos' and exists (select 1 from public.localidades l where l.id::text = (storage.foldername(objects.name))[2] and l.organizacion_id::text = (storage.foldername(objects.name))[1] and l.organizacion_id = any ((select public.avi_editables())::bigint[])));
create or replace function public.avi_foto_libre_int(p_ruta text) returns boolean language sql stable security definer set search_path = '' as $f$ select not exists (select 1 from public.avi_fotos where ruta = p_ruta) $f$;
revoke execute on function public.avi_foto_libre_int(text) from public, anon; grant execute on function public.avi_foto_libre_int(text) to authenticated;
drop policy if exists "avicola fotos: quitar" on storage.objects;
create policy "avicola fotos: quitar" on storage.objects for delete to authenticated using (bucket_id = 'avicola-fotos' and (storage.foldername(objects.name))[1] in (select x::text from unnest((select public.avi_editables())::bigint[]) x) and public.avi_foto_libre_int(objects.name));
create or replace function public.avi_foto_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); v_id bigint; f date := coalesce((p->>'fecha')::date, public.avi_hoy());
begin
  if f > public.avi_hoy() then raise exception 'La fecha no puede ser posterior a hoy.'; end if;
  if p->>'ruta' not like v_org || '/' || p_loc || '/%' or not exists (select 1 from storage.objects where bucket_id = 'avicola-fotos' and name = p->>'ruta') then raise exception 'La fotografía no se subió.'; end if;
  insert into public.avi_fotos (organizacion_id, localidad_id, galpon_id, lote_id, caso_id, muestra_id, enfermedad_id, registro_id, ruta, fecha, clase, nota)
  values (v_org, p_loc, (p->>'galpon_id')::bigint, (p->>'lote_id')::bigint, (p->>'caso_id')::bigint, (p->>'muestra_id')::bigint, (p->>'enfermedad_id')::bigint, (p->>'registro_id')::bigint, p->>'ruta', f, coalesce(p->>'clase', 'NAVE'), nullif(trim(p->>'nota'), '')) returning id into v_id;
  return v_id;
end;
$f$;
create or replace function public.avi_foto_editar(p_id bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare x public.avi_fotos;
begin
  select * into x from public.avi_fotos where id = p_id for update; perform public.avi_exige(x.organizacion_id); if (p->>'fecha')::date > public.avi_hoy() then raise exception 'La fecha no puede ser posterior a hoy.'; end if;
  if (p->>'principal')::boolean then update public.avi_fotos set principal = false where localidad_id = x.localidad_id and principal and id <> x.id and galpon_id is not distinct from x.galpon_id and caso_id is not distinct from x.caso_id and enfermedad_id is not distinct from x.enfermedad_id and muestra_id is not distinct from x.muestra_id and registro_id is not distinct from x.registro_id; end if;
  update public.avi_fotos set fecha = coalesce((p->>'fecha')::date, fecha), clase = coalesce(p->>'clase', clase), nota = case when p ? 'nota' then nullif(trim(p->>'nota'), '') else nota end, principal = coalesce((p->>'principal')::boolean, principal) where id = x.id;
end;
$f$;
create or replace function public.avi_foto_quitar(p_id bigint) returns text language plpgsql security definer set search_path = '' as $f$
declare x public.avi_fotos; begin select * into x from public.avi_fotos where id = p_id for update; perform public.avi_exige(x.organizacion_id); delete from public.avi_fotos where id = x.id; return x.ruta; end;
$f$;

-- ---------- 7. Personal: área de nómina, horas por nave y carga de la nómina ----------
alter table public.nom_empleados drop constraint if exists nom_empleados_area_ck; alter table public.nom_empleados add constraint nom_empleados_area_ck check (area in ('ADMINISTRATIVA', 'PRODUCCIÓN EN FINCAS', 'PRODUCCIÓN AVÍCOLA'));
alter table public.nom_planillas drop constraint if exists nom_planillas_area_ck; alter table public.nom_planillas add constraint nom_planillas_area_ck check (area in ('GENERAL', 'ADMINISTRATIVA', 'PRODUCCIÓN EN FINCAS', 'PRODUCCIÓN AVÍCOLA'));
-- La póliza y la provisión llevan a las cuentas de producción a las dos áreas de producción.
do $d$
declare d text; f text;
begin
  foreach f in array array['public.nom_lineas_poliza(bigint,boolean)', 'public.nom_provision_int(bigint,boolean)'] loop
    d := pg_get_functiondef(f::regprocedure);
    if d not like '%like ''PRODUCCIÓN\%''%' then
      if position('case when l.area = ''PRODUCCIÓN EN FINCAS'' then ''T''' in d) = 0 then raise exception '% cambió: revisar el script 749.', f; end if;
      execute replace(d, 'case when l.area = ''PRODUCCIÓN EN FINCAS'' then ''T''', 'case when l.area like ''PRODUCCIÓN%'' then ''T''');
    end if;
  end loop;
end $d$;

create or replace function public.avi_jornada_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); e public.nom_empleados; j public.avi_jornadas; f date := (p->>'fecha')::date; v_id bigint := nullif(p->>'id', '')::bigint; v_h numeric := round((p->>'horas')::numeric, 2); v_a text := public.avi_t_int(p->>'actividad'); g bigint := nullif(p->>'galpon_id', '')::bigint; q bigint := nullif(p->>'proceso_id', '')::bigint; v_s numeric;
begin
  if f is null or f > public.avi_hoy() then raise exception 'Escribe una fecha que no sea posterior a hoy.'; end if;
  if v_id is not null then select * into j from public.avi_jornadas where id = v_id and localidad_id = p_loc for update; if j.id is null then raise exception 'La tarea no existe.'; end if; if j.reparto_id is not null then raise exception 'La tarea ya está en una nómina cargada a las naves: anula esa carga para corregirla.'; end if; end if;
  select * into e from public.nom_empleados where id = (p->>'empleado_id')::bigint and localidad_id = p_loc for update; if e.id is null then raise exception 'Elige el empleado.'; end if;
  if e.area <> 'PRODUCCIÓN AVÍCOLA' then raise exception 'Las horas en naves son del personal de producción avícola: % está en otra área de la nómina.', trim(e.nombres || ' ' || coalesce(e.apellidos, '')); end if;
  if f < e.fecha_ingreso or (e.fecha_baja is not null and f > e.fecha_baja) then raise exception 'El empleado no estaba activo en esa fecha.'; end if;
  if exists (select 1 from public.avi_nomina_repartos r join public.nom_planillas n on n.id = r.planilla_id join public.nom_planilla_lineas l on l.planilla_id = n.id and l.empleado_id = e.id where r.localidad_id = p_loc and r.estado = 'VIGENTE' and n.anio = extract(year from f) and n.mes = extract(month from f) and (coalesce(n.quincena, 0) = 0 or n.quincena = case when extract(day from f) <= 15 then 1 else 2 end)) then raise exception 'La nómina de esa fecha ya se cargó a las naves: anula la carga para agregar horas.'; end if;
  if coalesce(v_h, 0) <= 0 or v_h > 16 then raise exception 'Escribe las horas: de 0.5 a 16.'; end if;
  if v_a is null and q is not null then select nombre into v_a from public.avi_procesos where id = q and localidad_id = p_loc; end if; if v_a is null then raise exception 'Escribe la actividad.'; end if;
  select coalesce(sum(horas), 0) into v_s from public.avi_jornadas where empleado_id = e.id and fecha = f and id is distinct from v_id; if v_s + v_h > 16 then raise exception 'El empleado ya tiene % horas ese día: no pueden pasar de 16.', trim_scale(v_s); end if;
  if v_id is null then insert into public.avi_jornadas (organizacion_id, localidad_id, empleado_id, galpon_id, proceso_id, fecha, actividad, horas, observaciones) values (v_org, p_loc, e.id, g, q, f, v_a, v_h, public.avi_t_int(p->>'observaciones')) returning id into v_id;
  else update public.avi_jornadas set empleado_id = e.id, galpon_id = g, proceso_id = q, fecha = f, actividad = v_a, horas = v_h, observaciones = public.avi_t_int(p->>'observaciones') where id = v_id; end if;
  return v_id;
end;
$f$;
create or replace function public.avi_jornada_quitar(p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare j public.avi_jornadas;
begin
  select * into j from public.avi_jornadas where id = p_id for update; perform public.avi_exige(j.organizacion_id); if j.reparto_id is not null then raise exception 'La tarea ya está en una nómina cargada a las naves: anula esa carga para quitarla.'; end if; delete from public.avi_jornadas where id = j.id;
end;
$f$;
-- Costo de cada empleado (ingresos, cuota patronal y prestaciones) repartido por sus horas en cada nave; sin horas o sin nave, por las aves de cada una.
create or replace function public.avi_nomina_cargar(p_planilla bigint, p_fecha date default null) returns bigint language plpgsql security definer set search_path = '' as $f$
declare n public.nom_planillas; v_ini date; v_fin date; f date; v_r bigint; v_tot numeric; v_hor numeric; x record; v_t text; v_ac numeric := 0; k integer := 0; v_n integer; v_v numeric; v_ej boolean;
begin
  select * into n from public.nom_planillas where id = p_planilla for update; if n.id is null then raise exception 'La planilla no existe.'; end if;
  perform public.avi_exige(n.organizacion_id); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cargar la nómina a las naves.'; end if;
  if n.tipo <> 'ORDINARIA' then raise exception 'Solo se carga la nómina ordinaria.'; end if; if n.estado not in ('APROBADA', 'PAGADA') then raise exception 'Aprueba la nómina antes de cargarla a las naves.'; end if;
  if exists (select 1 from public.avi_nomina_repartos where planilla_id = n.id and estado = 'VIGENTE') then raise exception 'Esta nómina ya está cargada a las naves.'; end if;
  if not exists (select 1 from public.nom_planilla_lineas where planilla_id = n.id and area = 'PRODUCCIÓN AVÍCOLA') then raise exception 'La nómina no tiene personal de producción avícola.'; end if;
  v_ini := make_date(n.anio, n.mes, case when n.quincena = 2 then 16 else 1 end); v_fin := case when n.quincena = 1 then make_date(n.anio, n.mes, 15) else (make_date(n.anio, n.mes, 1) + interval '1 month - 1 day')::date end;
  f := public.avi_fecha_int(n.localidad_id, coalesce(p_fecha, least(v_fin, public.avi_hoy()))); if f < v_ini then raise exception 'La fecha no puede ser anterior al período de la nómina.'; end if;
  select exists (select 1 from public.avi_lotes where localidad_id = n.localidad_id and es_ejemplo) into v_ej; if v_ej and not public.avi_ej_int() then raise exception 'Quita primero los datos de ejemplo de la granja.'; end if;
  create temp table if not exists avi_nr (galpon_id bigint, horas numeric, valor numeric) on commit drop; delete from avi_nr where true;
  with emp as (
    select l.empleado_id, l.total_ingresos + l.igss_patronal + case when n.quincena > 0 and e.frecuencia_pago = 'QUINCENAL' then coalesce((select sum(round((l.salario + l.monto_horas_extra) * y.p / 100, 2)) from public.nom_parametros q cross join lateral (values (q.prov_pct_indemnizacion), (q.prov_pct_aguinaldo), (q.prov_pct_bono14), (q.prov_pct_vacaciones)) y(p) where q.localidad_id = n.localidad_id), 0) else 0 end costo
    from public.nom_planilla_lineas l join public.nom_empleados e on e.id = l.empleado_id where l.planilla_id = n.id and l.area = 'PRODUCCIÓN AVÍCOLA'
  ), jor as (
    select j.empleado_id, j.galpon_id, sum(j.horas) h from public.avi_jornadas j where j.localidad_id = n.localidad_id and j.fecha between v_ini and v_fin and j.reparto_id is null and j.empleado_id in (select empleado_id from emp) group by 1, 2
  ), par as (
    select j.galpon_id, coalesce(j.h, 0) h, case when j.empleado_id is null then e.costo else e.costo * j.h / sum(j.h) over (partition by e.empleado_id) end v from emp e left join jor j on j.empleado_id = e.empleado_id
  ), av as (select a.galpon_id, sum(a.cantidad)::numeric c from public.avi_aves a where a.localidad_id = n.localidad_id and a.fecha <= f group by 1 having sum(a.cantidad) > 0
  ), nav as (
    select galpon_id, h, v from par where galpon_id is not null
    union all select av.galpon_id, p.h * av.c / (select sum(c) from av), p.v * av.c / (select sum(c) from av) from (select sum(h) h, sum(v) v from par where galpon_id is null having count(*) > 0) p cross join av)
  insert into avi_nr select galpon_id, round(sum(h), 2), sum(v) from nav group by 1;
  select round(sum(l.total_ingresos + l.igss_patronal + case when n.quincena > 0 and e.frecuencia_pago = 'QUINCENAL' then coalesce((select sum(round((l.salario + l.monto_horas_extra) * y.p / 100, 2)) from public.nom_parametros q cross join lateral (values (q.prov_pct_indemnizacion), (q.prov_pct_aguinaldo), (q.prov_pct_bono14), (q.prov_pct_vacaciones)) y(p) where q.localidad_id = n.localidad_id), 0) else 0 end), 2)
    into v_tot from public.nom_planilla_lineas l join public.nom_empleados e on e.id = l.empleado_id where l.planilla_id = n.id and l.area = 'PRODUCCIÓN AVÍCOLA';
  select count(*), coalesce(sum(horas), 0), round(coalesce(sum(valor), 0), 2) into v_n, v_hor, v_v from avi_nr;
  if v_n = 0 or abs(v_v - v_tot) > 0.05 then raise exception 'No hay naves con aves para repartir la nómina: anota las horas por nave.'; end if;
  insert into public.avi_nomina_repartos (organizacion_id, localidad_id, planilla_id, fecha, total, horas) values (n.organizacion_id, n.localidad_id, n.id, f, v_tot, v_hor) returning id into v_r;
  update public.avi_jornadas set reparto_id = v_r where localidad_id = n.localidad_id and fecha between v_ini and v_fin and reparto_id is null and empleado_id in (select empleado_id from public.nom_planilla_lineas where planilla_id = n.id and area = 'PRODUCCIÓN AVÍCOLA');
  v_t := format('NÓMINA No. %s · %s/%s%s', n.numero, lpad(n.mes::text, 2, '0'), n.anio, case when n.quincena > 0 then ' · ' || n.quincena || '.ª QUINCENA' else '' end);
  for x in select * from avi_nr order by valor, galpon_id loop
    k := k + 1; v_v := case when k = v_n then v_tot - v_ac else round(x.valor, 2) end; v_ac := v_ac + v_v; continue when v_v <= 0;
    -- Ya contabilizada en Nóminas: aquí solo se reconoce en el costo de la nave.
    insert into public.avi_documentos (organizacion_id, localidad_id, tipo, rubro, descripcion, fecha, forma, base, iva, total, galpon_id, reparto_id) values (n.organizacion_id, n.localidad_id, 'GASTO', 'MANO DE OBRA', v_t, f, 'TRASLADO', v_v, 0, v_v, x.galpon_id, v_r);
  end loop;
  return v_r;
end;
$f$;
create or replace function public.avi_nomina_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare r public.avi_nomina_repartos; v_m text := public.avi_motivo_int(p_motivo);
begin
  select * into r from public.avi_nomina_repartos where id = p_id for update; perform public.avi_exige(r.organizacion_id); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede anular la carga de la nómina.'; end if;
  if r.estado <> 'VIGENTE' then raise exception 'Ya está anulado.'; end if; perform public.avi_fecha_int(r.localidad_id, r.fecha); perform set_config('avi.reparto', 'si', true);
  update public.avi_documentos set estado = 'ANULADO', motivo_anulacion = v_m where reparto_id = r.id and estado = 'VIGENTE'; update public.avi_jornadas set reparto_id = null where reparto_id = r.id;
  update public.avi_nomina_repartos set estado = 'ANULADO', motivo_anulacion = v_m where id = r.id; perform set_config('avi.reparto', '', true);
end;
$f$;
-- El costo que viene de una nómina se quita anulando su carga, y una nómina cargada no se anula sin quitarla antes.
create or replace function public.avi_reparto_protege() returns trigger language plpgsql security definer set search_path = '' as $f$
begin
  if tg_table_name = 'avi_documentos' then
    if coalesce(current_setting('avi.reparto', true), '') <> 'si' then raise exception 'Este costo viene de una nómina: anula su carga en Personal de las naves.'; end if;
  elsif exists (select 1 from public.avi_nomina_repartos where planilla_id = old.id and estado = 'VIGENTE') then raise exception 'La nómina % está cargada a las naves avícolas: anula primero esa carga en Administración Avícola › Personal de las naves.', old.numero; end if;
  return new;
end;
$f$;
drop trigger if exists avi_documentos_z_reparto on public.avi_documentos;
create trigger avi_documentos_z_reparto before update of estado on public.avi_documentos for each row when (new.estado = 'ANULADO' and old.estado <> 'ANULADO' and old.reparto_id is not null) execute function public.avi_reparto_protege();
drop trigger if exists nom_planillas_z_avicola on public.nom_planillas;
create trigger nom_planillas_z_avicola before update of estado on public.nom_planillas for each row when (new.estado = 'ANULADA' and old.estado <> 'ANULADA') execute function public.avi_reparto_protege();
-- Lo que la granja necesita ver del personal: su nombre y área, sin salarios.
create or replace function public.avi_personal(p_loc bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare v_org bigint; v_ad boolean;
begin
  select organizacion_id into v_org from public.localidades where id = p_loc; if v_org is null or not (v_org = any (public.avi_organizaciones())) then raise exception 'No tienes permiso para ver la granja en esta organización.'; end if; v_ad := public.puede_editar_catalogos();
  return jsonb_build_object('empleados', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'codigo', e.codigo, 'nombre', trim(e.nombres || ' ' || coalesce(e.apellidos, '')), 'activo', e.fecha_baja is null) order by e.codigo), '[]') from public.nom_empleados e where e.localidad_id = p_loc and (e.area = 'PRODUCCIÓN AVÍCOLA' or exists (select 1 from public.avi_jornadas j where j.empleado_id = e.id))),
    'planillas', case when v_ad then (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'numero', n.numero, 'anio', n.anio, 'mes', n.mes, 'quincena', n.quincena, 'estado', n.estado, 'empleados', z.c, 'reparto', r.id, 'fecha', r.fecha, 'total', r.total, 'horas', r.horas) order by n.anio desc, n.mes desc, n.quincena desc, n.numero desc), '[]')
      from public.nom_planillas n join lateral (select count(*) c from public.nom_planilla_lineas l where l.planilla_id = n.id and l.area = 'PRODUCCIÓN AVÍCOLA') z on z.c > 0 left join public.avi_nomina_repartos r on r.planilla_id = n.id and r.estado = 'VIGENTE' where n.localidad_id = p_loc and n.tipo = 'ORDINARIA' and n.estado <> 'ANULADA') else '[]'::jsonb end);
end;
$f$;

-- ---------- 8. Catálogos base de procesos y enfermedades ----------
create or replace function public.avi_naves_base(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); n integer := 0; k integer;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cargar los catálogos.'; end if;
  insert into public.avi_procesos (organizacion_id, localidad_id, numero, nombre, grupo, ambito, por_nave, cada_dias, puntos, referencia)
  select v_org, p_loc, x.* from (values
    (1, 'REVISIÓN DIARIA DE LA NAVE', 'OPERACIÓN', 'INTERNO', true, 1, 'Aves tranquilas y repartidas; Agua corriendo en todos los bebederos; Alimento en todos los comederos; Ventilación y cortinas en su punto; Aves muertas retiradas', null::text),
    (2, 'RECOLECCIÓN DE HUEVO', 'OPERACIÓN', 'INTERNO', true, 1, 'Nidos y bandas limpios; Al menos dos recolecciones; Huevo sucio y fisurado aparte; Cartones limpios', null),
    (3, 'CONTROL DE PESO DE AVES', 'OPERACIÓN', 'INTERNO', true, 28, 'Se pesó al menos el 1 % de las aves; Peso promedio dentro de la guía; Uniformidad mayor al 80 %', null),
    (4, 'PROGRAMA DE LUZ', 'OPERACIÓN', 'INTERNO', true, 30, 'Horas de luz según la edad; Focos quemados cambiados; Reloj a la hora correcta', null),
    (5, 'LIMPIEZA DE BEBEDEROS Y TUBERÍA', 'LIMPIEZA', 'INTERNO', true, 7, 'Tubería purgada; Niples o copas sin fuga; Tanque lavado', null),
    (6, 'LIMPIEZA DE COMEDEROS Y PASILLOS', 'LIMPIEZA', 'INTERNO', true, 7, 'Sin alimento viejo ni mohoso; Pasillos barridos; Telarañas y polvo retirados', null),
    (7, 'RETIRO DE GALLINAZA', 'LIMPIEZA', 'INTERNO', true, 30, 'Gallinaza retirada y cubierta; Sin humedad ni larvas; Transporte cubierto', null),
    (8, 'LAVADO Y DESINFECCIÓN ENTRE PARVADAS', 'LIMPIEZA', 'INTERNO', true, null, 'Aves, alimento y gallinaza fuera de la nave; Lavado con detergente a presión; Desinfectante aplicado y ventilado; Equipo revisado; Descanso sanitario cumplido', null),
    (9, 'CAMBIO DE PEDILUVIO Y RODALUVIO', 'BIOSEGURIDAD', 'INTERNO', false, 2, 'Solución nueva; Dosis medida; Señalizado', null),
    (10, 'CONTROL DE VISITAS Y VEHÍCULOS', 'BIOSEGURIDAD', 'INTERNO', false, 1, 'Visita anotada; 48 horas sin contacto con otras aves; Ropa y botas de la granja; Vehículo desinfectado', null),
    (11, 'CONTROL DE ROEDORES', 'BIOSEGURIDAD', 'INTERNO', false, 15, 'Estaciones revisadas; Cebos repuestos; Sin rastros en bodegas', null),
    (12, 'CONTROL DE MOSCAS Y ÁCAROS', 'BIOSEGURIDAD', 'INTERNO', true, 15, 'Conteo de moscas anotado; Jaulas sin ácaros; Producto aplicado según etiqueta', null),
    (13, 'DISPOSICIÓN DE AVES MUERTAS', 'BIOSEGURIDAD', 'INTERNO', false, 1, 'Retiradas el mismo día; Fosa o composta cerrada; Recipientes desinfectados', null),
    (14, 'REVISIÓN DE MALLAS CONTRA AVES SILVESTRES', 'BIOSEGURIDAD', 'INTERNO', true, 30, 'Sin agujeros; Puertas cierran; Sin nidos en el techo', null),
    (15, 'CLORO Y PH DEL AGUA', 'CALIDAD E INOCUIDAD', 'INTERNO', false, 1, 'Cloro libre dentro del rango; pH dentro del rango; Tanque tapado', 'Rangos según tu laboratorio o veterinario'),
    (16, 'TEMPERATURA DE LA BODEGA DE HUEVO', 'CALIDAD E INOCUIDAD', 'INTERNO', false, 1, 'Temperatura dentro del rango; Huevo sobre tarimas; Primero en entrar, primero en salir', null),
    (17, 'REVISIÓN DEL ALIMENTO RECIBIDO O MEZCLADO', 'CALIDAD E INOCUIDAD', 'INTERNO', false, 7, 'Sin moho ni mal olor; Humedad aceptable; Muestra guardada; Sacos sobre tarimas', null),
    (18, 'RETIRO DE MEDICAMENTOS CUMPLIDO', 'CALIDAD E INOCUIDAD', 'INTERNO', true, null, 'Días de retiro cumplidos; Huevo de la nave separado; Autorizado por el veterinario', null),
    (19, 'HIGIENE Y EQUIPO DEL PERSONAL', 'CALIDAD E INOCUIDAD', 'INTERNO', false, 1, 'Manos lavadas; Uniforme y botas limpios; Personal sin síntomas de enfermedad; Equipo de protección completo', 'Seguridad ocupacional: Acuerdo Gubernativo 229-2014'),
    (20, 'MANTENIMIENTO DE VENTILADORES Y EXTRACTORES', 'MANTENIMIENTO', 'INTERNO', true, 60, 'Aspas limpias; Fajas tensas; Sin ruido ni vibración', null),
    (21, 'PRUEBA DE PLANTA ELÉCTRICA Y ALARMAS', 'MANTENIMIENTO', 'INTERNO', false, 15, 'Arranca sola; Combustible suficiente; Alarma suena y avisa', null),
    (22, 'CALIBRACIÓN DE BÁSCULAS Y SENSORES', 'MANTENIMIENTO', 'EXTERNO', false, 180, 'Certificado recibido; Diferencia dentro de lo permitido', null),
    (23, 'VISITA DEL MÉDICO VETERINARIO', 'CALIDAD E INOCUIDAD', 'EXTERNO', true, 90, 'Informe recibido; Recomendaciones aplicadas', null),
    (24, 'ANÁLISIS DE AGUA EN LABORATORIO', 'CALIDAD E INOCUIDAD', 'EXTERNO', false, 180, 'Informe recibido; Sin coliformes fecales', null),
    (25, 'MONITOREO DE SALMONELA', 'CALIDAD E INOCUIDAD', 'EXTERNO', true, 90, 'Muestra enviada; Resultado negativo', null),
    (26, 'INSPECCIÓN SANITARIA OFICIAL', 'BIOSEGURIDAD', 'EXTERNO', false, 365, 'Documentos al día; Observaciones atendidas', 'Ley de Sanidad Vegetal y Animal, Decreto 36-98'),
    (27, 'FUMIGACIÓN CONTRATADA', 'BIOSEGURIDAD', 'EXTERNO', false, 90, 'Producto autorizado; Constancia recibida; Aves y huevo protegidos', null)) x(a, b, c, d, e, f, g, h)
  where not exists (select 1 from public.avi_procesos where localidad_id = p_loc); get diagnostics k = row_count; n := n + k;
  insert into public.avi_enfermedades (organizacion_id, localidad_id, nombre, clase, signos, prevencion, manejo, notificable)
  select v_org, p_loc, x.* from (values
    ('ENFERMEDAD DE NEWCASTLE', 'VIRAL', 'Tos y estornudo, diarrea verde, cuello torcido, caída fuerte de la postura y huevo deforme o sin cáscara.', 'Vacunar según el plan, controlar visitas y evitar el contacto con aves silvestres.', 'Aislar la nave, detener movimientos y llamar de inmediato al veterinario.', true),
    ('INFLUENZA AVIAR', 'VIRAL', 'Muertes repentinas, cresta y patas moradas, cara hinchada y caída brusca de postura y consumo.', 'Mallas en buen estado, control estricto de visitas y vehículos, agua tratada.', 'No mover aves ni huevo y avisar de inmediato a la autoridad de sanidad animal.', true),
    ('BRONQUITIS INFECCIOSA', 'VIRAL', 'Ronquido, estornudo, huevo arrugado, pálido o de clara aguada.', 'Vacunar según el plan y mantener buena ventilación.', 'Mejorar temperatura y ventilación y vigilar infecciones bacterianas.', false),
    ('LARINGOTRAQUEÍTIS INFECCIOSA', 'VIRAL', 'Dificultad para respirar con el cuello estirado, sangre en el pico y muertes por asfixia.', 'No mezclar edades ni introducir aves de origen desconocido.', 'Aislar la nave y seguir la indicación del veterinario sobre vacunación.', true),
    ('ENFERMEDAD DE GUMBORO', 'VIRAL', 'Aves jóvenes decaídas, temblor, diarrea blanca y plumas erizadas.', 'Vacunar a tiempo y desinfectar bien entre parvadas.', 'Dar soporte con agua y vitaminas; el daño a las defensas es permanente.', false),
    ('ENFERMEDAD DE MAREK', 'VIRAL', 'Parálisis de una pata o ala, pérdida de peso y tumores internos.', 'Vacunar en la incubadora y criar lejos de aves adultas.', 'No tiene tratamiento: retirar las aves afectadas.', false),
    ('VIRUELA AVIAR', 'VIRAL', 'Costras en cresta y párpados; en la forma húmeda, placas en la boca.', 'Vacunar por punción y controlar mosquitos.', 'Retirar las aves graves y evitar infecciones en las costras.', false),
    ('SÍNDROME DE BAJA POSTURA', 'VIRAL', 'Huevo sin color, cáscara blanda o sin cáscara, en aves que parecen sanas.', 'Vacunar antes del inicio de postura.', 'Confirmar en laboratorio y separar el huevo sin cáscara.', false),
    ('CORIZA INFECCIOSA', 'BACTERIANA', 'Cara hinchada, secreción de mal olor en la nariz y ojos llorosos.', 'No mezclar edades; vacunar donde la enfermedad es frecuente.', 'Tratamiento recetado por el veterinario y respeto de los días de retiro.', false),
    ('MICOPLASMOSIS', 'BACTERIANA', 'Ronquido persistente, espuma en los ojos y postura por debajo de la curva.', 'Comprar aves de origen libre y reducir el amoníaco y el polvo.', 'Tratamiento recetado por el veterinario; corregir la ventilación.', false),
    ('SALMONELOSIS', 'BACTERIANA', 'Puede no dar signos; diarrea, decaimiento y mortalidad en aves jóvenes.', 'Control de roedores, alimento y agua limpios, monitoreo periódico.', 'Separar el huevo de la nave y seguir la indicación oficial: es un riesgo para las personas.', true),
    ('COLIBACILOSIS', 'BACTERIANA', 'Decaimiento, abdomen inflamado y muertes sostenidas al inicio de la postura.', 'Agua clorada, tubería limpia y menos amoníaco.', 'Corregir agua y ventilación; tratamiento con receta.', false),
    ('CÓLERA AVIAR', 'BACTERIANA', 'Muertes repentinas, barbillas hinchadas y diarrea amarilla.', 'Control de roedores y retiro diario de aves muertas.', 'Tratamiento con receta y desinfección profunda.', false),
    ('COCCIDIOSIS', 'PARASITARIA', 'Diarrea con sangre, palidez y bajo crecimiento en aves de piso.', 'Cama seca y programa de prevención en la recría.', 'Tratamiento con receta y cambio de la cama húmeda.', false),
    ('LOMBRICES INTESTINALES', 'PARASITARIA', 'Aves flacas, yema pálida, postura baja y lombrices en las heces.', 'Desparasitar según el análisis de heces y mantener la cama seca.', 'Desparasitar con receta y respetar el retiro.', false),
    ('ÁCARO ROJO', 'PARASITARIA', 'Aves inquietas de noche, palidez y manchas de sangre en el huevo.', 'Revisar uniones de jaulas y nidos cada 15 días.', 'Limpieza y producto autorizado en la nave; repetir a la semana.', false),
    ('ASPERGILOSIS', 'HONGOS', 'Respiración agitada sin ruido y muertes en aves jóvenes.', 'No usar cama ni alimento con moho.', 'Cambiar la cama y retirar el alimento dañado.', false),
    ('HÍGADO GRASO', 'NUTRICIONAL', 'Muerte repentina de aves pesadas con cresta pálida.', 'Ajustar la energía del alimento y vigilar el peso.', 'Revisar la fórmula con el nutricionista.', false),
    ('FATIGA DE JAULA', 'NUTRICIONAL', 'Aves echadas que no se levantan y huesos frágiles; cáscara delgada.', 'Calcio y fósforo suficientes desde la prepostura.', 'Dar calcio en partícula gruesa y revisar la fórmula.', false),
    ('GOLPE DE CALOR', 'AMBIENTAL O MANEJO', 'Jadeo, alas separadas, menor consumo, cáscara delgada y muertes por la tarde.', 'Ventilación, sombra, agua fresca y alimento en horas frescas.', 'Enfriar la nave de inmediato y dar electrolitos.', false),
    ('PICAJE Y PROLAPSO', 'AMBIENTAL O MANEJO', 'Heridas en cola y cloaca, plumas arrancadas.', 'Densidad correcta, luz moderada y peso uniforme al iniciar la postura.', 'Separar las aves heridas y bajar la intensidad de la luz.', false)) x
  where not exists (select 1 from public.avi_enfermedades where localidad_id = p_loc); get diagnostics k = row_count; return n + k;
end;
$f$;

-- ---------- 9. Ejemplos de los procesos de las naves (los llama avi_ejemplo del 747) ----------
create or replace function public.avi_ejemplo_naves(p_loc bigint, p_quitar boolean) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); h date := public.avi_hoy(); t text; n integer := 0; k integer; g bigint[]; v_gr bigint; x record; v_c bigint; r record; i integer;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede usar los datos de ejemplo.'; end if;
  if p_quitar then
    if to_regprocedure('public.avi_ejemplo_calidad(bigint,boolean)') is not null then n := public.avi_ejemplo_calidad(p_loc, true); end if;
    if exists (select 1 from public.avi_fotos where localidad_id = p_loc and es_ejemplo) then raise exception 'Quita primero las fotografías que agregaste a los datos de ejemplo.'; end if;
    foreach t in array array['avi_jornadas', 'avi_muestras', 'avi_casos', 'avi_registros'] loop execute format('delete from public.%I where localidad_id = $1 and es_ejemplo', t) using p_loc; get diagnostics k = row_count; n := n + k; end loop; return n;
  end if;
  perform public.avi_naves_base(p_loc); perform set_config('avi.ejemplo', 'si', true);
  insert into public.avi_granjas (organizacion_id, localidad_id, codigo, nombre, municipio, responsable) values (v_org, p_loc, 'EJ-G', 'EJEMPLO · GRANJA LAS POSTURAS', 'MUNICIPIO DE EJEMPLO', 'ENCARGADO DE EJEMPLO') on conflict (localidad_id, codigo) do update set nombre = excluded.nombre returning id into v_gr;
  update public.avi_galpones set granja_id = v_gr, largo_m = 42, ancho_m = 10, alto_m = 3.5, ventilacion = case when codigo = 'EJ-1' then 'TÚNEL' else 'EXTRACTORES' end, responsable = 'ENCARGADO DE EJEMPLO' where localidad_id = p_loc and es_ejemplo;
  insert into public.avi_galpones (organizacion_id, localidad_id, codigo, nombre, area, sistema, area_m2, capacidad, granja_id, largo_m, ancho_m, alto_m, ventilacion, responsable) values (v_org, p_loc, 'EJ-5', 'EJEMPLO · NAVE 5', 'ÁREA SUR', 'JAULA', 420, 2600, v_gr, 42, 10, 3.5, 'EXTRACTORES', 'ENCARGADO DE EJEMPLO') on conflict (localidad_id, codigo) do nothing;
  select array_agg(id order by codigo) into g from public.avi_galpones where localidad_id = p_loc and es_ejemplo;
  -- Registros de cada proceso según cada cuánto toca; algunos no conformes con su acción.
  for r in select * from public.avi_procesos where localidad_id = p_loc and activo and cada_dias is not null loop
    for i in 0..least(9, 60 / r.cada_dias) loop
      for x in select q from unnest(case when r.por_nave then g[1:4] else array[null::bigint] end) q loop
        k := (r.numero * 7 + i * 3 + coalesce(x.q, 0)) % 23;
        perform public.avi_registro_guardar(p_loc, null, jsonb_build_object('proceso_id', r.id, 'galpon_id', x.q, 'fecha', h - i * r.cada_dias - (case when r.numero % 9 = 5 then r.cada_dias + 3 else 0 end), 'responsable', case when k % 2 = 0 then 'OPERARIO UNO' else 'OPERARIO DOS' end, 'supervisado_por', 'ENCARGADO DE EJEMPLO', 'entidad', case when r.ambito = 'EXTERNO' then 'EMPRESA DE EJEMPLO' end,
          'puntos', (select jsonb_agg(jsonb_build_object('t', trim(p.a), 'ok', not (k = 5 and p.o = 1)) order by p.o) from regexp_split_to_table(r.puntos, ';') with ordinality p(a, o)), 'accion', case when k = 5 then 'SE CORRIGIÓ Y SE VOLVIÓ A REVISAR' end, 'corregido_en', case when k = 5 and i > 0 then h - i * r.cada_dias end)); n := n + 1;
      end loop;
    end loop;
  end loop;
  insert into public.avi_casos (organizacion_id, localidad_id, galpon_id, lote_id, enfermedad_id, fecha, severidad, diagnostico, aves_afectadas, signos, manejo, atendido_por)
  select v_org, p_loc, g[3], (select lote_id from public.avi_aves where galpon_id = g[3] limit 1), (select id from public.avi_enfermedades where localidad_id = p_loc and nombre = 'MICOPLASMOSIS'), h - 12, 'MODERADA', 'SOSPECHA', 140, 'RONQUIDO EN LAS NOCHES Y POSTURA POR DEBAJO DE LA CURVA', 'SE MEJORÓ LA VENTILACIÓN Y SE TOMÓ MUESTRA DE SANGRE', 'VETERINARIO DE EJEMPLO' returning id into v_c;
  perform public.avi_muestra_guardar(p_loc, null, jsonb_build_object('caso_id', v_c, 'tipo', 'SANGRE', 'analisis', 'SEROLOGÍA DE MICOPLASMA', 'laboratorio', 'LABORATORIO DE EJEMPLO', 'fecha', h - 11, 'valor', 650));
  insert into public.avi_casos (organizacion_id, localidad_id, galpon_id, lote_id, enfermedad_id, fecha, severidad, diagnostico, aves_afectadas, signos, manejo, atendido_por, situacion, fecha_cierre, cierre)
  select v_org, p_loc, g[2], (select lote_id from public.avi_aves where galpon_id = g[2] limit 1), (select id from public.avi_enfermedades where localidad_id = p_loc and nombre = 'ÁCARO ROJO'), h - 48, 'LEVE', 'CONFIRMADO', 300, 'AVES INQUIETAS Y MANCHAS EN EL HUEVO', 'LIMPIEZA DE JAULAS Y PRODUCTO AUTORIZADO', 'VETERINARIO DE EJEMPLO', 'CERRADO', h - 30, 'SIN ÁCAROS EN DOS REVISIONES SEGUIDAS';
  perform public.avi_muestra_guardar(p_loc, null, jsonb_build_object('tipo', 'AGUA', 'analisis', 'COLIFORMES Y DUREZA', 'laboratorio', 'LABORATORIO DE EJEMPLO', 'fecha', h - 40, 'fecha_resultado', h - 34, 'resultado', 'SIN COLIFORMES FECALES', 'conforme', 'SI', 'valor', 480));
  perform public.avi_muestra_guardar(p_loc, null, jsonb_build_object('galpon_id', g[1], 'tipo', 'HISOPADO', 'analisis', 'SALMONELA', 'laboratorio', 'LABORATORIO DE EJEMPLO', 'fecha', h - 25, 'fecha_resultado', h - 19, 'resultado', 'NEGATIVO', 'conforme', 'SI', 'valor', 520));
  if to_regprocedure('public.avi_ejemplo_calidad(bigint,boolean)') is not null then n := n + public.avi_ejemplo_calidad(p_loc, false); end if;
  return n + 6;
end;
$f$;

-- ---------- 10. Permisos de las funciones y menú ----------
do $$
declare f record; v_mod bigint; v_orden integer; o record;
begin
  for f in select p.oid::regprocedure::text n, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('avi_registro_guardar', 'avi_caso_guardar', 'avi_caso_estado', 'avi_muestra_guardar', 'avi_anular', 'avi_foto_guardar', 'avi_foto_editar', 'avi_foto_quitar', 'avi_jornada_guardar', 'avi_jornada_quitar', 'avi_nomina_cargar', 'avi_nomina_anular', 'avi_personal', 'avi_naves_base', 'avi_ejemplo_naves', 'avi_reparto_protege') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.n);
    if f.proname not in ('avi_ejemplo_naves', 'avi_reparto_protege') then execute format('grant execute on function %s to authenticated', f.n); end if;
  end loop;
  select id into v_mod from public.modulos_sistema where siglas = 'AVI' limit 1; select coalesce(max(orden), 0) into v_orden from public.opciones_sistema;
  update public.opciones_sistema set nombre = 'Naves avícolas' where modulo_id = v_mod and clave = 'avi-galpones'; update public.opciones_sistema set nombre = 'Rendimiento por nave' where modulo_id = v_mod and clave = 'avi-rendimiento';
  update public.opciones_sistema set nombre = replace(replace(nombre, 'galpones', 'naves'), 'Galpones', 'Naves') where modulo_id = v_mod and nombre ilike '%galpones%';
  for o in select * from (values (1, 'catalogos', 'Granja', 'avi-granjas', 'Granjas'), (2, 'catalogos', 'Alimento y sanidad', 'avi-enfermedades-base', 'Enfermedades de las aves'), (3, 'catalogos', 'Granja', 'avi-procesos', 'Procesos y puntos de control'),
    (4, 'mantenimientos', 'Naves avícolas', 'avi-naves', 'Naves avícolas'), (5, 'mantenimientos', 'Naves avícolas', 'avi-bitacora', 'Bitácora de procesos'), (6, 'mantenimientos', 'Naves avícolas', 'avi-inocuidad', 'Bioseguridad y calidad'), (7, 'mantenimientos', 'Naves avícolas', 'avi-personal', 'Personal de las naves'), (8, 'mantenimientos', 'Naves avícolas', 'avi-fotografias', 'Fotografías de las naves'),
    (9, 'mantenimientos', 'Cuidado de las aves', 'avi-enfermedades', 'Enfermedades y muestras'), (10, 'procesos', 'Costos y ganancia', 'avi-calculo-ventas', 'Cálculo de ventas'), (11, 'procesos', 'Costos y ganancia', 'avi-compras-ventas', 'Compras contra ventas'), (12, 'consultas', 'Análisis', 'avi-trazabilidad', 'Trazabilidad del huevo')) as x(n, grupo, subgrupo, clave, nombre) loop
    if not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = o.clave) then insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, o.grupo, o.subgrupo, o.clave, o.nombre, v_orden + o.n); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
select 'Naves avícolas y sus procesos instalados.' resultado;
