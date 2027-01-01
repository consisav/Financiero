-- 728 · Cultivo de Tomate: tablas, privacidad, permisos y menú.
--   Lotes de producción por etapa, labores, mediciones, plagas, aplicaciones con carencia, cortes, tarimas, embarques, costos y ventas.
--   No cambia datos existentes. Se puede repetir. Sigue el script 729 (procesos).
do $$ begin if to_regclass('public.cul_documentos') is not null then raise exception 'El script 730 del cultivo ya está instalado y es más nuevo: el 728 no se repite.'; end if; end $$;

-- ---------- 1. Permisos ----------
create or replace function public.cul_organizaciones() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id
    where p.id = (select auth.uid()) and p.activo and r.modulo = 'cultivo' and r.puede_ver));
$f$;
create or replace function public.cul_editables() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id
    where p.id = (select auth.uid()) and p.activo and r.modulo = 'cultivo' and r.puede_ver and r.puede_editar));
$f$;
revoke execute on function public.cul_organizaciones(), public.cul_editables() from public, anon;
grant execute on function public.cul_organizaciones(), public.cul_editables() to authenticated;

-- ---------- 2. Catálogos ----------
create table if not exists public.cul_parametros (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null unique references public.localidades(id),
  dias_semilla integer not null default 35 check (dias_semilla between 10 and 90), dias_esqueje integer not null default 30 check (dias_esqueje between 10 and 90),
  costo_hora numeric(12,2) not null default 0 check (costo_hora >= 0), kg_caja numeric(10,2) not null default 12 check (kg_caja > 0),
  frio_min numeric(5,2) not null default 10, frio_max numeric(5,2) not null default 13, dias_aviso integer not null default 7 check (dias_aviso between 1 and 60),
  check (frio_max > frio_min));
create table if not exists public.cul_cuentas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  concepto text not null, cuenta_codigo text, unique (localidad_id, concepto));
create table if not exists public.cul_fincas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo integer not null, nombre text not null, ubicacion text, altitud numeric(8,1), activo boolean not null default true, es_ejemplo boolean not null default false, unique (localidad_id, codigo));
create table if not exists public.cul_variedades (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo integer not null, nombre text not null, tipo text not null default 'MANZANO', habito text not null default 'INDETERMINADO' check (habito in ('DETERMINADO', 'SEMIDETERMINADO', 'INDETERMINADO')),
  densidad numeric(8,2) not null default 2.2 check (densidad > 0), rinde_campo numeric(8,2) not null default 0, rinde_macro numeric(8,2) not null default 0, rinde_inver numeric(8,2) not null default 0,
  precio_kg numeric(10,2) not null default 0, producto_id bigint references public.productos(id) on delete set null, activo boolean not null default true, unique (localidad_id, codigo));
create table if not exists public.cul_etapas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  numero integer not null check (numero between 1 and 8), nombre text not null, corto text not null, dia_inicio integer not null, dia_fin integer not null,
  temp_min numeric(5,1), temp_max numeric(5,1), ph_min numeric(4,2), ph_max numeric(4,2), hum_min numeric(5,1), hum_max numeric(5,1), presupuesto_m2 numeric(10,2) not null default 0,
  check (dia_fin > dia_inicio), unique (localidad_id, numero));
create table if not exists public.cul_labores_base (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  etapa integer not null check (etapa between 1 and 8), ruta text not null default 'AMBAS' check (ruta in ('AMBAS', 'SEMILLA', 'ESQUEJE')), dia integer not null, nombre text not null,
  tipo text not null default 'LABOR' check (tipo in ('LABOR', 'RIEGO', 'NUTRICIÓN', 'REVISIÓN', 'TRASPLANTE', 'COSECHA', 'ENVÍO')), activo boolean not null default true);
create table if not exists public.cul_plagas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo integer not null, nombre text not null, tipo text not null default 'PLAGA' check (tipo in ('PLAGA', 'ENFERMEDAD', 'FISIOLÓGICO')), umbral numeric(10,2) not null default 1, unidad text not null default 'POR PLANTA', activo boolean not null default true, unique (localidad_id, codigo));
create table if not exists public.cul_fitosanitarios (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo integer not null, nombre text not null, tipo text not null default 'INSECTICIDA', registro_maga text, producto_id bigint references public.productos(id) on delete set null,
  carencia_dias integer not null default 0 check (carencia_dias between 0 and 120), reingreso_horas integer not null default 24 check (reingreso_horas between 0 and 720), dosis text, activo boolean not null default true, es_ejemplo boolean not null default false, unique (localidad_id, codigo));
create table if not exists public.cul_requisitos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  destino text not null, orden integer not null default 1, documento text not null, activo boolean not null default true, unique (localidad_id, destino, documento));

-- ---------- 3. Producción ----------
create table if not exists public.cul_lotes (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo text not null, finca_id bigint not null references public.cul_fincas(id), variedad_id bigint not null references public.cul_variedades(id),
  ruta text not null check (ruta in ('SEMILLA', 'ESQUEJE')), sistema text not null check (sistema in ('CAMPO ABIERTO', 'MACROTÚNEL', 'INVERNADERO')),
  area_m2 numeric(12,2) not null check (area_m2 > 0), plantas integer not null default 0, fecha_siembra date not null, fecha_trasplante date not null, trasplante_real date,
  destino text not null, responsable text, rendimiento_esperado numeric(14,2) not null default 0, precio_esperado numeric(10,2) not null default 0, presupuesto numeric(14,2) not null default 0,
  estado text not null default 'ACTIVO' check (estado in ('ACTIVO', 'CERRADO', 'ANULADO')), fecha_cierre date, motivo_anulacion text, observaciones text, es_ejemplo boolean not null default false, unique (localidad_id, codigo));
create table if not exists public.cul_labores (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  lote_id bigint not null references public.cul_lotes(id) on delete cascade, etapa integer not null, nombre text not null, tipo text not null default 'LABOR', dia integer, fecha_plan date not null,
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'HECHA', 'OMITIDA')), fecha_hecha date, responsable text, horas numeric(10,2) not null default 0, observaciones text);
create table if not exists public.cul_mediciones (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  lote_id bigint not null references public.cul_lotes(id) on delete cascade, fecha date not null, temp_max numeric(5,1), temp_min numeric(5,1), humedad numeric(5,1) check (humedad between 0 and 100), ph numeric(4,2) check (ph between 0 and 14), ce numeric(6,2), riego_l numeric(12,1), observaciones text,
  unique (lote_id, fecha));
create table if not exists public.cul_monitoreos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  lote_id bigint not null references public.cul_lotes(id) on delete cascade, plaga_id bigint not null references public.cul_plagas(id), fecha date not null, conteo numeric(10,2) not null check (conteo >= 0), observaciones text, unique (lote_id, plaga_id, fecha));
create table if not exists public.cul_aplicaciones (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  lote_id bigint not null references public.cul_lotes(id) on delete cascade, fitosanitario_id bigint not null references public.cul_fitosanitarios(id), plaga_id bigint references public.cul_plagas(id), fecha date not null,
  dosis text, cantidad numeric(14,4) not null default 0, carencia_dias integer not null, reingreso_horas integer not null, libre_desde date not null, aplicador text, observaciones text,
  estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text);
create table if not exists public.cul_cortes (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  lote_id bigint not null references public.cul_lotes(id) on delete cascade, numero integer not null, fecha date not null, hora time, cuadrilla text, color text not null default 'PINTÓN',
  kg_grande numeric(12,2) not null default 0 check (kg_grande >= 0), kg_mediano numeric(12,2) not null default 0 check (kg_mediano >= 0), kg_local numeric(12,2) not null default 0 check (kg_local >= 0), kg_rechazo numeric(12,2) not null default 0 check (kg_rechazo >= 0),
  kg_total numeric(12,2) generated always as (kg_grande + kg_mediano + kg_local + kg_rechazo) stored, motivo_rechazo text, bodega_id bigint references public.bodegas(id), inv_movimiento_id bigint,
  estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text);
create table if not exists public.cul_embarques (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  numero integer not null, fecha_salida date not null, destino text not null, cliente text, transporte text, placa text, exportacion_id bigint references public.com_exportaciones(id) on delete set null,
  estado text not null default 'EN PREPARACIÓN' check (estado in ('EN PREPARACIÓN', 'DESPACHADO', 'ANULADO')), despachado_en timestamptz, despachado_por text, motivo_anulacion text, observaciones text, es_ejemplo boolean not null default false, unique (localidad_id, numero));
create table if not exists public.cul_tarimas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo text not null, corte_id bigint not null references public.cul_cortes(id) on delete cascade, lote_id bigint not null references public.cul_lotes(id) on delete cascade, embarque_id bigint references public.cul_embarques(id) on delete set null,
  fecha date not null, cajas integer not null check (cajas > 0), kg numeric(12,2) not null check (kg > 0), temperatura numeric(5,2), unique (localidad_id, codigo));
create table if not exists public.cul_embarque_requisitos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  embarque_id bigint not null references public.cul_embarques(id) on delete cascade, orden integer not null, documento text not null, listo boolean not null default false, referencia text, fecha date, unique (embarque_id, documento));
create table if not exists public.cul_temperaturas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  embarque_id bigint not null references public.cul_embarques(id) on delete cascade, momento timestamptz not null default now(), temperatura numeric(5,2) not null, observaciones text);
create table if not exists public.cul_contabilizaciones (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  lote_id bigint not null references public.cul_lotes(id), tipo text not null check (tipo in ('COSTOS', 'CIERRE')), anio integer not null, mes integer not null, monto numeric(14,2) not null, partida_id bigint);
create table if not exists public.cul_costos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  lote_id bigint not null references public.cul_lotes(id) on delete cascade, etapa integer not null, fecha date not null, rubro text not null check (rubro in ('MANO DE OBRA', 'INSUMOS', 'MATERIAL DE SIEMBRA', 'FITOSANITARIOS', 'RIEGO Y ENERGÍA', 'DEPRECIACIÓN', 'EMPAQUE', 'TRANSPORTE', 'OTROS')),
  descripcion text not null, cantidad numeric(14,4), valor numeric(14,2) not null check (valor >= 0), origen text not null default 'MANUAL' check (origen in ('MANUAL', 'LABOR', 'APLICACIÓN')), labor_id bigint references public.cul_labores(id) on delete cascade, aplicacion_id bigint references public.cul_aplicaciones(id) on delete cascade,
  producto_id bigint references public.productos(id), inv_movimiento_id bigint, contabilizacion_id bigint references public.cul_contabilizaciones(id), estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text);
create table if not exists public.cul_ventas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  lote_id bigint not null references public.cul_lotes(id) on delete cascade, fecha date not null, cliente text, documento text, kg numeric(12,2) not null check (kg > 0), valor numeric(14,2) not null check (valor >= 0), estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text);

-- ---------- 4. Empresa, códigos y referencias ----------
create or replace function public.cul_preparar() returns trigger language plpgsql security definer set search_path = '' as $f$
declare v_org bigint; v_n bigint; x record; j jsonb;
begin
  select organizacion_id into v_org from public.localidades where id = new.localidad_id;
  if v_org is null then raise exception 'La empresa no existe.'; end if;
  if tg_op = 'UPDATE' and new.localidad_id <> old.localidad_id then raise exception 'El registro no se puede cambiar de empresa.'; end if;
  new.organizacion_id := v_org; j := to_jsonb(new);
  for x in select * from (values ('finca_id', 'cul_fincas'), ('variedad_id', 'cul_variedades'), ('lote_id', 'cul_lotes'), ('plaga_id', 'cul_plagas'), ('fitosanitario_id', 'cul_fitosanitarios'), ('corte_id', 'cul_cortes'), ('embarque_id', 'cul_embarques'), ('exportacion_id', 'com_exportaciones'), ('producto_id', 'productos'), ('bodega_id', 'bodegas')) as r(k, t) loop
    continue when j->>x.k is null;
    v_n := null; execute format('select 1 from public.%I where id = $1 and localidad_id = $2', x.t) into v_n using (j->>x.k)::bigint, new.localidad_id;
    if v_n is null then raise exception 'El registro elegido no es de la empresa (%).', x.k; end if;
  end loop;
  -- Lo que se anota directo en un lote exige que siga activo.
  if tg_table_name in ('cul_mediciones', 'cul_monitoreos') and not exists (select 1 from public.cul_lotes l where l.id = (j->>'lote_id')::bigint and l.estado = 'ACTIVO') then raise exception 'El lote está cerrado o anulado.'; end if;
  return new;
end;
$f$;
revoke execute on function public.cul_preparar() from public, anon, authenticated;

do $$
declare t text; c text; v_libre text[] := array['cul_fincas', 'cul_variedades', 'cul_etapas', 'cul_labores_base', 'cul_plagas', 'cul_fitosanitarios', 'cul_requisitos', 'cul_mediciones', 'cul_monitoreos', 'cul_temperaturas']; v_admin text[] := array['cul_parametros', 'cul_cuentas'];
begin
  foreach t in array v_libre || v_admin || array['cul_lotes', 'cul_labores', 'cul_aplicaciones', 'cul_cortes', 'cul_embarques', 'cul_tarimas', 'cul_embarque_requisitos', 'cul_contabilizaciones', 'cul_costos', 'cul_ventas'] loop
    foreach c in array array['creado_por uuid', 'creado_por_nombre text', 'creado_en timestamptz default now()', 'modificado_por uuid', 'modificado_por_nombre text', 'modificado_en timestamptz'] loop execute format('alter table public.%I add column if not exists %s', t, c); end loop;
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('drop trigger if exists %I on public.%I', t || '_a_preparar', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.cul_preparar()', t || '_a_preparar', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    foreach c in array array['leer', 'crear', 'modificar', 'quitar'] loop execute format('drop policy if exists %I on public.%I', t || ': ' || c, t); end loop;
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.cul_organizaciones())::bigint[]))', t || ': leer', t);
    if t = any (v_libre || v_admin) then
      c := case when t = any (v_admin) then 'organizacion_id = any ((select public.cul_editables())::bigint[]) and (select public.puede_editar_catalogos())' else 'organizacion_id = any ((select public.cul_editables())::bigint[])' end;
      execute format('grant insert, update, delete on public.%I to authenticated', t);
      execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || ': crear', t, c);
      execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || ': modificar', t, c, c);
      execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || ': quitar', t, c);
    end if;
  end loop;
end $$;

create index if not exists cul_lotes_loc_idx on public.cul_lotes (localidad_id, estado, fecha_siembra);
create index if not exists cul_lotes_org_idx on public.cul_lotes (organizacion_id);
create index if not exists cul_lotes_finca_idx on public.cul_lotes (finca_id);
create index if not exists cul_lotes_variedad_idx on public.cul_lotes (variedad_id);
create index if not exists cul_labores_lote_idx on public.cul_labores (lote_id, fecha_plan);
create index if not exists cul_labores_loc_idx on public.cul_labores (localidad_id, estado, fecha_plan);
create index if not exists cul_mediciones_loc_idx on public.cul_mediciones (localidad_id, fecha);
create index if not exists cul_monitoreos_loc_idx on public.cul_monitoreos (localidad_id, fecha);
create index if not exists cul_monitoreos_plaga_idx on public.cul_monitoreos (plaga_id);
create index if not exists cul_aplicaciones_loc_idx on public.cul_aplicaciones (localidad_id, fecha);
create index if not exists cul_aplicaciones_lote_idx on public.cul_aplicaciones (lote_id, libre_desde);
create index if not exists cul_aplicaciones_fito_idx on public.cul_aplicaciones (fitosanitario_id);
create index if not exists cul_cortes_loc_idx on public.cul_cortes (localidad_id, fecha);
create unique index if not exists cul_cortes_numero_idx on public.cul_cortes (lote_id, numero);
create index if not exists cul_tarimas_corte_idx on public.cul_tarimas (corte_id);
create index if not exists cul_tarimas_lote_idx on public.cul_tarimas (lote_id);
create index if not exists cul_tarimas_embarque_idx on public.cul_tarimas (embarque_id);
create index if not exists cul_embarques_loc_idx on public.cul_embarques (localidad_id, fecha_salida);
create index if not exists cul_temperaturas_emb_idx on public.cul_temperaturas (embarque_id, momento);
create index if not exists cul_costos_loc_idx on public.cul_costos (localidad_id, fecha);
create index if not exists cul_costos_lote_idx on public.cul_costos (lote_id, etapa);
create index if not exists cul_costos_labor_idx on public.cul_costos (labor_id);
create index if not exists cul_costos_aplic_idx on public.cul_costos (aplicacion_id);
create index if not exists cul_costos_conta_idx on public.cul_costos (contabilizacion_id);
create index if not exists cul_ventas_loc_idx on public.cul_ventas (localidad_id, fecha);
create index if not exists cul_ventas_lote_idx on public.cul_ventas (lote_id);
create index if not exists cul_conta_lote_idx on public.cul_contabilizaciones (lote_id);
create index if not exists cul_conta_loc_idx on public.cul_contabilizaciones (localidad_id, anio, mes);

-- ---------- 5. Vistas ----------
create or replace view public.cul_lotes_resumen with (security_invoker = true) as
select l.*, f.nombre finca, f.altitud, v.nombre variedad, v.tipo variedad_tipo, v.habito, v.producto_id, coalesce(l.trasplante_real, l.fecha_trasplante) dia_cero,
  coalesce(c.costo, 0) costo, coalesce(k.kg, 0) kg_cortado, coalesce(k.kg_exp, 0) kg_exportable, coalesce(k.kg_rech, 0) kg_rechazo, coalesce(k.n, 0) cortes, coalesce(s.kg, 0) kg_vendido, coalesce(s.valor, 0) venta, a.libre_desde
from public.cul_lotes l join public.cul_fincas f on f.id = l.finca_id join public.cul_variedades v on v.id = l.variedad_id
left join lateral (select sum(x.valor) costo from public.cul_costos x where x.lote_id = l.id and x.estado = 'VIGENTE') c on true
left join lateral (select sum(x.kg_total) kg, sum(x.kg_grande + x.kg_mediano) kg_exp, sum(x.kg_rechazo) kg_rech, count(*) n from public.cul_cortes x where x.lote_id = l.id and x.estado = 'VIGENTE') k on true
left join lateral (select sum(x.kg) kg, sum(x.valor) valor from public.cul_ventas x where x.lote_id = l.id and x.estado = 'VIGENTE') s on true
left join lateral (select max(x.libre_desde) libre_desde from public.cul_aplicaciones x where x.lote_id = l.id and x.estado = 'VIGENTE') a on true;
create or replace view public.cul_costos_resumen with (security_invoker = true) as
select c.*, l.codigo lote, l.es_ejemplo, p.nombre producto, k.partida_id, case when t.id is not null then t.mes || '-' || t.numero || '/' || t.anio end partida
from public.cul_costos c join public.cul_lotes l on l.id = c.lote_id left join public.productos p on p.id = c.producto_id left join public.cul_contabilizaciones k on k.id = c.contabilizacion_id left join public.partidas t on t.id = k.partida_id and t.estado = 'VIGENTE';
do $$ declare v text; begin foreach v in array array['cul_lotes_resumen', 'cul_costos_resumen'] loop execute format('revoke all on public.%I from anon, authenticated', v); execute format('grant select on public.%I to authenticated', v); end loop; end $$;

-- ---------- 6. Módulo, permisos y menú ----------
do $$
declare v_mod bigint; v_cod integer; v_orden integer; o record;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'CUL' limit 1;
  if v_mod is null then
    select coalesce(max(codigo), 0) + 1 into v_cod from public.modulos_sistema where modulo_mayor_id is null and codigo < 100;
    insert into public.modulos_sistema (codigo, siglas, descripcion, activo) values (v_cod, 'CUL', 'ADMINISTRACIÓN DE CULTIVOS', true) returning id into v_mod;
  end if;
  insert into public.rol_modulos (rol_id, modulo, puede_ver, puede_editar) select id, 'cultivo', true, true from public.roles where id in ('superadministrador', 'administrador') on conflict (rol_id, modulo) do nothing;
  select coalesce(max(orden), 0) into v_orden from public.opciones_sistema;
  for o in select * from (values
    (1, 'catalogos', 'Fincas y variedades', 'cul-fincas', 'Fincas'), (2, 'catalogos', 'Fincas y variedades', 'cul-variedades', 'Variedades de tomate'),
    (3, 'catalogos', 'Plantilla del cultivo', 'cul-etapas', 'Etapas y condiciones'), (4, 'catalogos', 'Plantilla del cultivo', 'cul-labores-base', 'Labores por etapa'),
    (5, 'catalogos', 'Sanidad', 'cul-plagas', 'Plagas y enfermedades'), (6, 'catalogos', 'Sanidad', 'cul-fitosanitarios', 'Productos fitosanitarios'),
    (7, 'catalogos', 'Parámetros', 'cul-requisitos', 'Requisitos por destino'), (8, 'catalogos', 'Parámetros', 'cul-parametros', 'Parámetros generales'), (9, 'catalogos', 'Parámetros', 'cul-cuentas', 'Cuentas contables'),
    (10, 'mantenimientos', 'Producción', 'cul-tablero', 'Tablero de producción'), (11, 'mantenimientos', 'Producción', 'cul-lotes', 'Lotes de producción'), (12, 'mantenimientos', 'Producción', 'cul-labores', 'Labores de campo'), (13, 'mantenimientos', 'Producción', 'cul-sanidad', 'Sanidad y carencia'),
    (14, 'servicios', 'Cosecha y envío', 'cul-cosecha', 'Cosecha y clasificación'), (15, 'servicios', 'Cosecha y envío', 'cul-embarques', 'Empaque y exportación'),
    (16, 'procesos', 'Procesos', 'cul-contabilizar', 'Contabilización'),
    (17, 'consultas', 'Consultas', 'cul-costos', 'Costos y ganancia por lote'), (18, 'consultas', 'Consultas', 'cul-trazabilidad', 'Trazabilidad'),
    (19, 'reportes', 'Reportes', 'cul-reportes', 'Reportes del cultivo')) as x(n, grupo, subgrupo, clave, nombre) loop
    if not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = o.clave) then
      insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, o.grupo, o.subgrupo, o.clave, o.nombre, v_orden + o.n);
    end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
select 'Cultivo de Tomate: tablas, privacidad, permisos y menú instalados. Sigue el script 729.' resultado;
