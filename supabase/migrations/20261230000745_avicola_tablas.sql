-- 745 · Administración Avícola: tablas, privacidad, permisos y menú.
--   Materia prima y alimento, naves, parvadas, postura diaria, clasificación por tamaño, sanidad, ambiente, compras, ventas y pagos.
--   No cambia datos existentes. Se puede repetir. Sigue el script 746 (procesos).

-- ---------- 1. Permisos ----------
create or replace function public.avi_organizaciones() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id
    where p.id = (select auth.uid()) and p.activo and r.modulo = 'avicola' and r.puede_ver));
$f$;
create or replace function public.avi_editables() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id
    where p.id = (select auth.uid()) and p.activo and r.modulo = 'avicola' and r.puede_ver and r.puede_editar));
$f$;
revoke execute on function public.avi_organizaciones(), public.avi_editables() from public, anon;
grant execute on function public.avi_organizaciones(), public.avi_editables() to authenticated;

-- ---------- 2. Catálogos ----------
create table if not exists public.avi_parametros (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null unique references public.localidades(id),
  iva_pct numeric(5,2) not null default 12 check (iva_pct between 0 and 50), contabiliza_auto boolean not null default true,
  huevos_carton integer not null default 30 check (huevos_carton > 0), cartones_caja integer not null default 12 check (cartones_caja > 0),
  semana_descarte integer not null default 80 check (semana_descarte between 30 and 150), valor_residual numeric(10,2) not null default 0 check (valor_residual >= 0),
  postura_aviso numeric(5,2) not null default 5 check (postura_aviso > 0), mortalidad_aviso numeric(5,2) not null default 0.10 check (mortalidad_aviso > 0), consumo_aviso numeric(5,2) not null default 10 check (consumo_aviso > 0),
  dias_alimento integer not null default 7 check (dias_alimento between 1 and 60), dias_huevo integer not null default 7 check (dias_huevo between 1 and 60), minutos_sensor integer not null default 60 check (minutos_sensor between 5 and 1440),
  temp_min numeric(5,2) not null default 18, temp_max numeric(5,2) not null default 27, humedad_min numeric(5,2) not null default 40, humedad_max numeric(5,2) not null default 75, amoniaco_max numeric(6,2) not null default 20, co2_max numeric(8,2) not null default 3000,
  ganancia jsonb not null default '{}'::jsonb, check (temp_max > temp_min and humedad_max > humedad_min));
create table if not exists public.avi_cuentas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  concepto text not null, cuenta_codigo text, unique (localidad_id, concepto));
create table if not exists public.avi_galpones (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo text not null, nombre text not null, area text, sistema text not null default 'JAULA' check (sistema in ('JAULA', 'PISO', 'AVIARIO', 'LIBRE')), area_m2 numeric(10,2) check (area_m2 >= 0), capacidad integer not null default 0 check (capacidad >= 0), nidos integer check (nidos >= 0), activo boolean not null default true, unique (localidad_id, codigo));
create table if not exists public.avi_razas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  nombre text not null, color_huevo text not null default 'MARRÓN' check (color_huevo in ('MARRÓN', 'BLANCO')), activo boolean not null default true, unique (localidad_id, nombre));
create table if not exists public.avi_curva (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  raza_id bigint references public.avi_razas(id) on delete cascade, semana integer not null check (semana between 1 and 150), postura_pct numeric(5,2) not null default 0 check (postura_pct between 0 and 100), consumo_g numeric(6,2) not null default 0 check (consumo_g >= 0), peso_huevo_g numeric(6,2) not null default 0 check (peso_huevo_g >= 0), peso_ave_g numeric(8,2) not null default 0 check (peso_ave_g >= 0));
create unique index if not exists avi_curva_semana_idx on public.avi_curva (localidad_id, coalesce(raza_id, 0), semana);
create table if not exists public.avi_fases (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  numero integer not null, nombre text not null, semana_desde integer not null check (semana_desde >= 1), semana_hasta integer not null, proteina_min numeric(5,2) not null default 0, energia_min numeric(7,2) not null default 0, calcio_min numeric(5,2) not null default 0, activo boolean not null default true, unique (localidad_id, numero), check (semana_hasta >= semana_desde));
create table if not exists public.avi_tamanos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  orden integer not null, nombre text not null, clase text not null default 'TAMAÑO' check (clase in ('TAMAÑO', 'SEGUNDA')), peso_desde numeric(6,2) not null default 0, peso_hasta numeric(6,2), precio_carton numeric(10,2) not null default 0 check (precio_carton >= 0), activo boolean not null default true, unique (localidad_id, nombre));
create table if not exists public.avi_insumos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo text not null, nombre text not null, tipo text not null check (tipo in ('MATERIA PRIMA', 'ALIMENTO', 'MEDICINA', 'EMPAQUE', 'LIMPIEZA')), unidad text not null default 'LIBRA' check (unidad in ('LIBRA', 'UNIDAD', 'DOSIS', 'LITRO', 'GALÓN', 'KILO')),
  existencia_min numeric(14,3) not null default 0 check (existencia_min >= 0), precio_venta numeric(12,4) not null default 0 check (precio_venta >= 0), proteina numeric(6,3) not null default 0, energia numeric(8,2) not null default 0, calcio numeric(6,3) not null default 0, dias_retiro integer not null default 0 check (dias_retiro >= 0), activo boolean not null default true,
  unique (localidad_id, codigo), check (tipo not in ('MATERIA PRIMA', 'ALIMENTO') or unidad = 'LIBRA'));
create table if not exists public.avi_plan (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  semana integer not null check (semana between 1 and 150), tipo text not null default 'VACUNA' check (tipo in ('VACUNA', 'TRATAMIENTO', 'VISITA', 'LIMPIEZA')), nombre text not null, via text, activo boolean not null default true);
create table if not exists public.avi_formulas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  nombre text not null, fase_id bigint references public.avi_fases(id), insumo_id bigint not null references public.avi_insumos(id), notas text, activo boolean not null default true, unique (localidad_id, nombre));
create table if not exists public.avi_formula_lineas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  formula_id bigint not null references public.avi_formulas(id) on delete cascade, insumo_id bigint not null references public.avi_insumos(id), porcentaje numeric(8,4) not null check (porcentaje > 0 and porcentaje <= 100), unique (formula_id, insumo_id));

-- ---------- 3. Operación ----------
create table if not exists public.avi_lotes (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo text not null, raza_id bigint not null references public.avi_razas(id), fecha_nacimiento date not null, fecha_ingreso date not null, aves_iniciales integer not null check (aves_iniciales > 0), semana_descarte integer not null check (semana_descarte between 30 and 150), valor_residual numeric(10,2) not null default 0,
  proveedor text, observaciones text, estado text not null default 'ACTIVO' check (estado in ('ACTIVO', 'CERRADO', 'ANULADO')), fecha_cierre date, motivo_anulacion text, unique (localidad_id, codigo), check (fecha_ingreso >= fecha_nacimiento));
create table if not exists public.avi_documentos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  tipo text not null check (tipo in ('COMPRA', 'AVES', 'GASTO', 'INVERSIÓN')), rubro text not null, descripcion text not null, fecha date not null, proveedor text, documento text, forma text not null check (forma in ('CONTADO', 'CRÉDITO', 'TRASLADO')), medio text, cuenta_bancaria_id bigint references public.cuentas_bancarias(id), referencia text, movimiento_id bigint, vence date,
  base numeric(14,2) not null check (base >= 0), iva numeric(14,2) not null default 0 check (iva >= 0), total numeric(14,2) not null, vida_meses integer check (vida_meses between 1 and 600), lote_id bigint references public.avi_lotes(id), galpon_id bigint references public.avi_galpones(id), estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text);
create table if not exists public.avi_mezclas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  formula_id bigint not null references public.avi_formulas(id), fecha date not null, libras numeric(14,3) not null check (libras > 0), costo numeric(14,2) not null default 0, responsable text, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text);
create table if not exists public.avi_diario (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  lote_id bigint not null references public.avi_lotes(id), galpon_id bigint not null references public.avi_galpones(id), fecha date not null, aves integer not null check (aves > 0), huevos integer not null default 0 check (huevos >= 0), rotos integer not null default 0 check (rotos >= 0),
  mortalidad integer not null default 0 check (mortalidad >= 0), causa text, alimento_id bigint references public.avi_insumos(id), alimento_lb numeric(12,2) not null default 0 check (alimento_lb >= 0), agua_l numeric(12,2) check (agua_l >= 0), peso_huevo_g numeric(6,2) check (peso_huevo_g between 20 and 120), peso_ave_g numeric(8,2) check (peso_ave_g between 20 and 6000), horas_luz numeric(4,1) check (horas_luz between 0 and 24),
  responsable text, observaciones text, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text, check (rotos <= huevos));
create unique index if not exists avi_diario_dia_idx on public.avi_diario (lote_id, galpon_id, fecha) where estado = 'VIGENTE';
create table if not exists public.avi_clasificaciones (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  lote_id bigint not null references public.avi_lotes(id), galpon_id bigint not null references public.avi_galpones(id), fecha date not null, total integer not null check (total > 0), responsable text, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text);
create table if not exists public.avi_sanidad (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  lote_id bigint not null references public.avi_lotes(id), galpon_id bigint references public.avi_galpones(id), plan_id bigint references public.avi_plan(id) on delete set null, tipo text not null check (tipo in ('VACUNA', 'TRATAMIENTO', 'VISITA', 'LIMPIEZA')), nombre text not null, via text, fecha_plan date not null, fecha date, insumo_id bigint references public.avi_insumos(id), cantidad numeric(14,3) check (cantidad >= 0), dias_retiro integer not null default 0 check (dias_retiro between 0 and 365), retiro_hasta date, responsable text, observaciones text, estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'HECHO', 'OMITIDO', 'ANULADO')), motivo text);
create table if not exists public.avi_ventas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  numero integer not null, fecha date not null, cliente text not null, nit text, documento text, forma text not null check (forma in ('CONTADO', 'CRÉDITO', 'FACTURADA')), medio text, cuenta_bancaria_id bigint references public.cuentas_bancarias(id), referencia text, movimiento_id bigint, vence date,
  valor numeric(14,2) not null check (valor >= 0), iva numeric(14,2) not null default 0 check (iva >= 0), total numeric(14,2) not null check (total > 0), observaciones text, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text, unique (localidad_id, numero));
create table if not exists public.avi_venta_lineas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  venta_id bigint not null references public.avi_ventas(id) on delete cascade, clase text not null check (clase in ('HUEVO', 'GALLINA', 'MATERIA PRIMA', 'GALLINAZA')), tamano_id bigint references public.avi_tamanos(id), color text check (color in ('MARRÓN', 'BLANCO')), insumo_id bigint references public.avi_insumos(id), lote_id bigint references public.avi_lotes(id), galpon_id bigint references public.avi_galpones(id),
  descripcion text not null, presentacion text not null, unidades numeric(14,3) not null check (unidades > 0), cantidad numeric(14,3) not null check (cantidad > 0), precio numeric(14,4) not null check (precio >= 0), peso_lb numeric(12,2) check (peso_lb >= 0), valor numeric(14,2) not null check (valor >= 0), costo numeric(14,2) not null default 0);
create table if not exists public.avi_pagos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  documento_id bigint references public.avi_documentos(id), venta_id bigint references public.avi_ventas(id), fecha date not null, valor numeric(14,2) not null check (valor > 0), medio text not null, cuenta_bancaria_id bigint references public.cuentas_bancarias(id), referencia text, movimiento_id bigint, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text, check ((documento_id is null) <> (venta_id is null)));
-- Existencias: insumos, aves y huevos. Entradas en positivo y salidas en negativo.
create table if not exists public.avi_movs (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  insumo_id bigint not null references public.avi_insumos(id), fecha date not null, tipo text not null check (tipo in ('COMPRA', 'MEZCLA', 'CONSUMO', 'SANIDAD', 'AJUSTE', 'VENTA', 'USO')), cantidad numeric(14,3) not null check (cantidad <> 0), valor numeric(14,2) not null, documento_id bigint references public.avi_documentos(id), mezcla_id bigint references public.avi_mezclas(id), diario_id bigint references public.avi_diario(id), sanidad_id bigint references public.avi_sanidad(id), venta_id bigint references public.avi_ventas(id), lote_id bigint references public.avi_lotes(id), galpon_id bigint references public.avi_galpones(id), nota text);
create table if not exists public.avi_aves (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  lote_id bigint not null references public.avi_lotes(id), galpon_id bigint not null references public.avi_galpones(id), fecha date not null, tipo text not null check (tipo in ('INGRESO', 'MORTALIDAD', 'DESCARTE', 'VENTA', 'TRASLADO', 'AJUSTE')), cantidad integer not null check (cantidad <> 0), diario_id bigint references public.avi_diario(id), venta_id bigint references public.avi_ventas(id), motivo text);
create table if not exists public.avi_huevos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  tamano_id bigint not null references public.avi_tamanos(id), color text not null check (color in ('MARRÓN', 'BLANCO')), fecha date not null, tipo text not null check (tipo in ('CLASIFICACIÓN', 'VENTA', 'MERMA', 'AJUSTE')), cantidad integer not null check (cantidad <> 0), clasificacion_id bigint references public.avi_clasificaciones(id), venta_id bigint references public.avi_ventas(id), lote_id bigint references public.avi_lotes(id), galpon_id bigint references public.avi_galpones(id), nota text);
-- Ambiente: equipos, lecturas y avisos atendidos.
create table if not exists public.avi_equipos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  galpon_id bigint not null references public.avi_galpones(id), codigo text not null, nombre text not null, tipo text not null default 'SENSOR' check (tipo in ('SENSOR', 'CONTROLADOR', 'VENTILADOR', 'PANEL HÚMEDO', 'ENTRADA DE AIRE', 'ILUMINACIÓN', 'COMEDERO', 'BEBEDERO', 'BANDA DE HUEVO', 'ALARMA', 'OTRO')), estado text not null default 'OPERANDO' check (estado in ('OPERANDO', 'EN REVISIÓN', 'FUERA DE SERVICIO')), ultimo_servicio date, dias_servicio integer not null default 0 check (dias_servicio >= 0), activo boolean not null default true, unique (localidad_id, codigo));
-- La clave de cada equipo se guarda aparte y solo como huella: nadie la puede leer.
create table if not exists public.avi_equipo_claves (equipo_id bigint primary key references public.avi_equipos(id) on delete cascade, huella text not null unique, creada_en timestamptz not null default now(), ultimo_envio timestamptz);
alter table public.avi_equipo_claves enable row level security; revoke all on public.avi_equipo_claves from anon, authenticated;
create table if not exists public.avi_lecturas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  galpon_id bigint not null references public.avi_galpones(id), equipo_id bigint references public.avi_equipos(id) on delete set null, momento timestamptz not null default now(), temperatura numeric(5,2) check (temperatura between -20 and 60), humedad numeric(5,2) check (humedad between 0 and 100), amoniaco numeric(7,2) check (amoniaco between 0 and 1000), co2 numeric(8,2) check (co2 between 0 and 50000), presion numeric(7,2) check (presion between -500 and 500), luz numeric(8,2) check (luz between 0 and 100000), ventilacion text check (ventilacion in ('ENCENDIDA', 'APAGADA', 'FALLA')), origen text not null default 'MANUAL' check (origen in ('MANUAL', 'SENSOR')),
  check (temperatura is not null or humedad is not null or amoniaco is not null or co2 is not null or presion is not null or luz is not null or ventilacion is not null));
create table if not exists public.avi_atendidos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  clave text not null, nota text not null, unique (localidad_id, clave));

-- ---------- 4. Empresa, ejemplos y referencias ----------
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
declare t text; c text; v_libre text[] := array['avi_galpones', 'avi_razas', 'avi_curva', 'avi_fases', 'avi_tamanos', 'avi_insumos', 'avi_plan', 'avi_equipos', 'avi_lecturas', 'avi_atendidos']; v_admin text[] := array['avi_parametros', 'avi_cuentas'];
begin
  foreach t in array v_libre || v_admin || array['avi_formulas', 'avi_formula_lineas', 'avi_lotes', 'avi_documentos', 'avi_mezclas', 'avi_diario', 'avi_clasificaciones', 'avi_sanidad', 'avi_ventas', 'avi_venta_lineas', 'avi_pagos', 'avi_movs', 'avi_aves', 'avi_huevos'] loop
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
    if t = any (v_libre || v_admin) then
      c := case when t = any (v_admin) then 'organizacion_id = any ((select public.avi_editables())::bigint[]) and (select public.puede_editar_catalogos())' else 'organizacion_id = any ((select public.avi_editables())::bigint[])' end;
      execute format('grant insert, update, delete on public.%I to authenticated', t);
      execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || ': crear', t, c);
      execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || ': modificar', t, c, c);
      execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || ': quitar', t, c);
    end if;
  end loop;
  -- Índice de cada tabla por empresa y fecha, y de cada relación.
  for t, c in select k.table_name, k.column_name from information_schema.columns k where k.table_schema = 'public' and k.table_name like 'avi\_%' and k.column_name in ('organizacion_id', 'raza_id', 'fase_id', 'insumo_id', 'alimento_id', 'formula_id', 'tamano_id', 'lote_id', 'galpon_id', 'documento_id', 'mezcla_id', 'diario_id', 'sanidad_id', 'clasificacion_id', 'venta_id', 'plan_id', 'equipo_id', 'cuenta_bancaria_id') and k.table_name <> 'avi_equipo_claves' loop
    execute format('create index if not exists %I on public.%I (%I)', t || '_' || replace(c, '_id', '') || '_idx', t, c);
  end loop;
  for t, c in select k.table_name, k.column_name from information_schema.columns k where k.table_schema = 'public' and k.table_name like 'avi\_%' and k.column_name in ('fecha', 'momento', 'fecha_plan') loop
    execute format('create index if not exists %I on public.%I (localidad_id, %I)', t || '_loc_' || c || '_idx', t, c);
  end loop;
end $$;

-- ---------- 5. Módulo, permisos y menú ----------
do $$
declare v_mod bigint; v_cod integer; v_orden integer; o record;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'AVI' limit 1;
  if v_mod is null then
    select coalesce(max(codigo), 0) + 1 into v_cod from public.modulos_sistema where modulo_mayor_id is null and codigo < 100;
    insert into public.modulos_sistema (codigo, siglas, descripcion, activo) values (v_cod, 'AVI', 'ADMINISTRACIÓN AVÍCOLA', true) returning id into v_mod;
  end if;
  insert into public.rol_modulos (rol_id, modulo, puede_ver, puede_editar) select id, 'avicola', true, true from public.roles where id in ('superadministrador', 'administrador') on conflict (rol_id, modulo) do nothing;
  select coalesce(max(orden), 0) into v_orden from public.opciones_sistema;
  for o in select * from (values
    (1, 'catalogos', 'Granja', 'avi-galpones', 'Naves'), (2, 'catalogos', 'Granja', 'avi-razas', 'Líneas de aves'), (3, 'catalogos', 'Granja', 'avi-curva', 'Curva de postura'), (4, 'catalogos', 'Granja', 'avi-equipos', 'Equipos y sensores'),
    (5, 'catalogos', 'Alimento y sanidad', 'avi-insumos', 'Materias primas e insumos'), (6, 'catalogos', 'Alimento y sanidad', 'avi-fases', 'Etapas de alimentación'), (7, 'catalogos', 'Alimento y sanidad', 'avi-plan', 'Plan sanitario'),
    (8, 'catalogos', 'Venta y contabilidad', 'avi-tamanos', 'Tamaños de huevo'), (9, 'catalogos', 'Venta y contabilidad', 'avi-parametros', 'Parámetros generales'), (10, 'catalogos', 'Venta y contabilidad', 'avi-cuentas', 'Cuentas contables'),
    (11, 'mantenimientos', 'Granja', 'avi-tablero', 'Tablero de la granja'), (12, 'mantenimientos', 'Granja', 'avi-diario', 'Registro diario'), (13, 'mantenimientos', 'Granja', 'avi-huevos', 'Clasificación de huevo'), (14, 'mantenimientos', 'Granja', 'avi-lotes', 'Parvadas y descarte'), (15, 'mantenimientos', 'Cuidado de las aves', 'avi-sanidad', 'Sanidad'), (16, 'mantenimientos', 'Cuidado de las aves', 'avi-ambiente', 'Ambiente de las naves'),
    (17, 'servicios', 'Alimento', 'avi-compras', 'Compras y gastos'), (18, 'servicios', 'Alimento', 'avi-formulas', 'Fórmulas y mezclas'), (19, 'servicios', 'Alimento', 'avi-inventario', 'Existencias y kardex'), (20, 'servicios', 'Ventas', 'avi-ventas', 'Ventas'), (21, 'servicios', 'Ventas', 'avi-saldos', 'Por cobrar y por pagar'),
    (22, 'procesos', 'Costos y ganancia', 'avi-costos', 'Costos y rentabilidad'), (23, 'procesos', 'Costos y ganancia', 'avi-ganancia', 'Ganancia neta avícola'), (24, 'procesos', 'Contabilidad', 'avi-contabilizar', 'Contabilización avícola'),
    (25, 'consultas', 'Análisis', 'avi-rendimiento', 'Rendimiento por nave'), (26, 'consultas', 'Análisis', 'avi-proyeccion', 'Proyección y descarte'), (27, 'reportes', 'Reportes', 'avi-reportes', 'Reportes avícolas')) as x(n, grupo, subgrupo, clave, nombre) loop
    if not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = o.clave) then
      insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, o.grupo, o.subgrupo, o.clave, o.nombre, v_orden + o.n);
    end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
select 'Administración Avícola: tablas, privacidad, permisos y menú instalados. Sigue el script 746.' resultado;
