-- 736. Cultivo de Tomate: inventario propio, aparte del inventario de productos y bodegas del sistema.
-- Requiere 728 a 735. Se puede repetir y no borra datos.
--   · Bodegas de proceso: una por cada fase. Su contenido (plantas, fruta y tarimas) sale solo de los lotes, cortes y tarimas.
--   · Bodegas de insumos: fertilizantes, fitosanitarios, material de siembra, empaque, sanitización y materiales.
--   · Catálogo propio por grupos y tipos, con las características de cada tipo, sus variedades y fotografías.
--   · Entradas, consumos, traslados y ajustes propios, con costo promedio y póliza. No usa ni cambia productos, bodegas ni kardex del sistema.
--   · En Inventarios sale únicamente en las empresas que usan el cultivo.

do $$ begin if to_regprocedure('public.cul_cuentas_proponer(bigint)') is null then raise exception 'Ejecuta antes los scripts 728 a 735.'; end if; end $$;

-- ---------- 1. Tablas ----------
create table if not exists public.cul_bodegas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo text not null, nombre text not null, tipo text not null check (tipo in ('PROCESO', 'INSUMOS')), etapa integer check (etapa between 1 and 8), rubro text, responsable text, activo boolean not null default true,
  unique (localidad_id, codigo), check ((tipo = 'PROCESO') = (etapa is not null)));
create unique index if not exists cul_bodegas_etapa_idx on public.cul_bodegas (localidad_id, etapa) where tipo = 'PROCESO';
create table if not exists public.cul_insumo_tipos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo integer not null, grupo text not null check (grupo in ('SEMILLAS Y MATERIAL GENÉTICO', 'SUSTRATOS Y BANDEJAS', 'SUELO, RIEGO Y CONDUCCIÓN', 'CONTROL DE CLIMA Y ESTRUCTURAS', 'FERTILIZANTES Y ENMIENDAS', 'FITOSANITARIOS Y MANEJO INTEGRADO', 'EMPAQUE Y SANITIZACIÓN')),
  nombre text not null, rubro text not null check (rubro in ('FERTILIZANTES', 'FITOSANITARIOS', 'MATERIAL DE SIEMBRA', 'EMPAQUE', 'SANITIZACIÓN E INOCUIDAD', 'INSUMOS')), unidad text not null default 'UNIDAD', dibujo text not null default 'saco',
  caracteristicas text not null default '', descripcion text, activo boolean not null default true, unique (localidad_id, codigo), unique (localidad_id, nombre));
comment on column public.cul_insumo_tipos.caracteristicas is 'Una por renglón: «Nombre: texto», «Nombre: número» o «Nombre: OPCIÓN A, OPCIÓN B».';
create table if not exists public.cul_insumos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo integer not null, nombre text not null, rubro text not null check (rubro in ('FERTILIZANTES', 'FITOSANITARIOS', 'MATERIAL DE SIEMBRA', 'EMPAQUE', 'SANITIZACIÓN E INOCUIDAD', 'INSUMOS')), unidad text not null default 'UNIDAD',
  minimo numeric(14,3) not null default 0 check (minimo >= 0), maximo numeric(14,3) not null default 0 check (maximo >= 0), costo numeric(16,6) not null default 0 check (costo >= 0), activo boolean not null default true,
  unique (localidad_id, codigo), unique (localidad_id, nombre));
create table if not exists public.cul_inventario_mov (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  insumo_id bigint not null references public.cul_insumos(id), bodega_id bigint not null references public.cul_bodegas(id), fecha date not null, tipo text not null check (tipo in ('ENTRADA', 'CONSUMO', 'TRASLADO', 'AJUSTE')),
  cantidad numeric(14,3) not null check (cantidad <> 0), costo_unitario numeric(16,6) not null default 0, valor numeric(14,2) not null default 0, lote_id bigint references public.cul_lotes(id) on delete cascade, etapa integer check (etapa between 1 and 8),
  lote_proveedor text, vence date, grupo bigint, documento_id bigint references public.cul_documentos(id) on delete cascade, detalle text, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text);
create index if not exists cul_bodegas_org_idx on public.cul_bodegas (organizacion_id);
create index if not exists cul_insumos_org_idx on public.cul_insumos (organizacion_id);
create index if not exists cul_inventario_mov_loc_idx on public.cul_inventario_mov (localidad_id, fecha);
create index if not exists cul_inventario_mov_org_idx on public.cul_inventario_mov (organizacion_id);
create index if not exists cul_inventario_mov_insumo_idx on public.cul_inventario_mov (insumo_id, bodega_id);
create index if not exists cul_inventario_mov_bodega_idx on public.cul_inventario_mov (bodega_id);
create index if not exists cul_inventario_mov_lote_idx on public.cul_inventario_mov (lote_id);
create index if not exists cul_inventario_mov_doc_idx on public.cul_inventario_mov (documento_id);
create index if not exists cul_inventario_mov_grupo_idx on public.cul_inventario_mov (grupo);
create index if not exists cul_costos_producto_idx on public.cul_costos (producto_id);
create index if not exists cul_cortes_bodega_idx on public.cul_cortes (bodega_id);
create index if not exists cul_fitosanitarios_prod_idx on public.cul_fitosanitarios (producto_id);
alter table public.cul_insumos add column if not exists tipo_id bigint references public.cul_insumo_tipos(id), add column if not exists variedad_id bigint references public.cul_variedades(id) on delete set null, add column if not exists marca text, add column if not exists presentacion text,
  add column if not exists ingrediente text, add column if not exists registro_maga text, add column if not exists descripcion text, add column if not exists etapas integer[] not null default '{}', add column if not exists caracteristicas jsonb not null default '{}';
-- Fotografías de un insumo, de un tipo (ejemplo) o de una variedad. La primera es la principal.
create table if not exists public.cul_fotos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  insumo_id bigint references public.cul_insumos(id) on delete cascade, tipo_id bigint references public.cul_insumo_tipos(id) on delete cascade, variedad_id bigint references public.cul_variedades(id) on delete cascade, ruta text not null unique, titulo text, principal boolean not null default false,
  lote_id bigint references public.cul_lotes(id) on delete cascade, etapa integer check (etapa between 1 and 8));
-- Si ya estaba la primera versión de este script, se completa la tabla.
alter table public.cul_fotos add column if not exists lote_id bigint references public.cul_lotes(id) on delete cascade, add column if not exists etapa integer check (etapa between 1 and 8);
alter table public.cul_fotos drop constraint if exists cul_fotos_check;
create index if not exists cul_insumo_tipos_org_idx on public.cul_insumo_tipos (organizacion_id);
create index if not exists cul_insumos_tipo_idx on public.cul_insumos (tipo_id);
create index if not exists cul_insumos_variedad_idx on public.cul_insumos (variedad_id);
create index if not exists cul_fotos_org_idx on public.cul_fotos (organizacion_id);
create index if not exists cul_fotos_loc_idx on public.cul_fotos (localidad_id);
create index if not exists cul_fotos_insumo_idx on public.cul_fotos (insumo_id);
create index if not exists cul_fotos_tipo_idx on public.cul_fotos (tipo_id);
create index if not exists cul_fotos_variedad_idx on public.cul_fotos (variedad_id);
comment on table public.cul_bodegas is 'Bodegas propias del cultivo: una por fase (PROCESO) y las de insumos. Aparte de las bodegas del sistema.';
comment on table public.cul_insumos is 'Insumos propios del cultivo, con costo promedio. Aparte de los productos del sistema.';

do $$
declare t text; c text;
begin
  foreach t in array array['cul_bodegas', 'cul_insumo_tipos', 'cul_insumos', 'cul_fotos', 'cul_inventario_mov'] loop
    foreach c in array array['creado_por uuid', 'creado_por_nombre text', 'creado_en timestamptz default now()', 'modificado_por uuid', 'modificado_por_nombre text', 'modificado_en timestamptz'] loop execute format('alter table public.%I add column if not exists %s', t, c); end loop;
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('drop trigger if exists %I on public.%I', t || '_a_preparar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.cul_preparar()', t || '_a_preparar', t);
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || ': leer', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.cul_organizaciones())::bigint[]))', t || ': leer', t);
  end loop;
end $$;

-- Los enlaces del cultivo pasan de los productos y bodegas del sistema a los propios. Si ya hubiera datos enlazados, se detiene sin tocar nada.
do $$
declare x record; v_n bigint;
begin
  for x in select * from (values ('cul_fertilizantes', 'producto_id', 'cul_insumos', ' on delete set null'), ('cul_fitosanitarios', 'producto_id', 'cul_insumos', ' on delete set null'), ('cul_costos', 'producto_id', 'cul_insumos', ''), ('cul_cortes', 'bodega_id', 'cul_bodegas', '')) as r(t, c, a, b) loop
    continue when exists (select 1 from pg_constraint where conrelid = ('public.' || x.t)::regclass and contype = 'f' and confrelid = ('public.' || x.a)::regclass);
    execute format('select count(*) from public.%I where %I is not null', x.t, x.c) into v_n;
    if v_n > 0 then raise exception 'La tabla % ya tiene % registros enlazados al inventario del sistema: hay que trasladarlos primero.', x.t, v_n; end if;
    execute format('alter table public.%I drop constraint if exists %I', x.t, x.t || '_' || x.c || '_fkey');
    execute format('alter table public.%I add constraint %I foreign key (%I) references public.%I(id)%s', x.t, x.t || '_' || x.c || '_fkey', x.c, x.a, x.b);
  end loop;
  -- La fruta se lleva en las bodegas de proceso: la variedad ya no se enlaza a un producto del sistema.
  if not exists (select 1 from pg_constraint where conrelid = 'public.cul_variedades'::regclass and conname = 'cul_variedades_sin_producto') then
    if exists (select 1 from public.cul_variedades where producto_id is not null) then raise exception 'Hay variedades enlazadas a un producto del sistema: quita el enlace primero.'; end if;
    alter table public.cul_variedades add constraint cul_variedades_sin_producto check (producto_id is null);
  end if;
end $$;
alter table public.cul_documentos drop constraint if exists cul_documentos_tipo_check;
alter table public.cul_documentos add constraint cul_documentos_tipo_check check (tipo in ('GASTO', 'INVERSIÓN', 'COMPRA'));

-- ---------- 2. Existencia y costo ----------
create or replace function public.cul_insumo_existencia_int(p_insumo bigint, p_bodega bigint default null) returns numeric language sql stable security definer set search_path = '' as $f$
  select coalesce(sum(cantidad), 0) from public.cul_inventario_mov where insumo_id = p_insumo and estado = 'VIGENTE' and (p_bodega is null or bodega_id = p_bodega);
$f$;
-- Bloquea el insumo y comprueba que él y la bodega sean de la empresa.
create or replace function public.cul_insumo_int(p_loc bigint, p_insumo bigint, p_bodega bigint) returns public.cul_insumos language plpgsql security definer set search_path = '' as $f$
declare r public.cul_insumos;
begin
  select * into r from public.cul_insumos where id = p_insumo and localidad_id = p_loc for update; if r.id is null then raise exception 'Elige el insumo del cultivo.'; end if;
  if not exists (select 1 from public.cul_bodegas where id = p_bodega and localidad_id = p_loc and activo) then raise exception 'Elige la bodega del cultivo de %.', r.nombre; end if;
  return r;
end;
$f$;
-- Costo de un lote. Con insumo, sale de la bodega del cultivo al costo promedio y con la cuenta de su clase.
create or replace function public.cul_costo_int(l public.cul_lotes, p_fecha date, p_etapa integer, p_rubro text, p_desc text, p_valor numeric, p_origen text, p_labor bigint, p_aplic bigint, p_producto bigint, p_bodega bigint, p_cant numeric) returns bigint language plpgsql security definer set search_path = '' as $f$
declare r public.cul_insumos; v_e numeric; v_mov bigint; v_valor numeric := p_valor; v_id bigint; v_rubro text := p_rubro; v_et integer := coalesce(p_etapa, public.cul_etapa_de(l.id, p_fecha)); v_c numeric := round(p_cant, 3);
begin
  if p_producto is not null then
    r := public.cul_insumo_int(l.localidad_id, p_producto, p_bodega); v_rubro := r.rubro;
    if coalesce(v_c, 0) <= 0 then raise exception 'Escribe la cantidad de %.', r.nombre; end if;
    v_e := public.cul_insumo_existencia_int(r.id, p_bodega);
    if v_e < v_c then raise exception 'No alcanza la existencia de %: hay % y se piden %.', r.nombre, trim_scale(v_e), trim_scale(v_c); end if;
    v_valor := round(v_c * r.costo, 2);
    insert into public.cul_inventario_mov (organizacion_id, localidad_id, insumo_id, bodega_id, fecha, tipo, cantidad, costo_unitario, valor, lote_id, etapa, detalle)
    values (l.organizacion_id, l.localidad_id, r.id, p_bodega, p_fecha, 'CONSUMO', -v_c, r.costo, -v_valor, l.id, v_et, left(coalesce(nullif(p_desc, ''), p_rubro), 250)) returning id into v_mov;
  end if;
  insert into public.cul_costos (organizacion_id, localidad_id, lote_id, etapa, fecha, rubro, descripcion, cantidad, valor, origen, labor_id, aplicacion_id, producto_id, inv_movimiento_id)
  values (l.organizacion_id, l.localidad_id, l.id, v_et, p_fecha, v_rubro, left(coalesce(nullif(p_desc, ''), v_rubro), 250), p_cant, coalesce(v_valor, 0), p_origen, p_labor, p_aplic, p_producto, v_mov) returning id into v_id;
  return v_id;
end;
$f$;

-- ---------- 3. Entradas, traslados, ajustes y anulación ----------
create or replace function public.cul_insumo_entrada(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); f date; r public.cul_insumos; x record; v_total numeric := 0; v_iva numeric := round(coalesce((p->>'iva')::numeric, 0), 2); v_base numeric; v_resto numeric; v_parte numeric; v_e numeric; v_doc bigint; n integer := 0; t integer := 0; v_rub text[] := '{}'; v_nom text[] := '{}'; v_forma text := coalesce(nullif(p->>'forma', ''), 'CONTADO');
begin
  perform public.cul_exige(v_org); f := public.cul_fecha((p->>'fecha')::date);
  -- Siempre en el mismo orden, para que dos entradas a la vez no se bloqueen.
  for x in select (e->>'producto_id')::bigint i, (e->>'bodega_id')::bigint b, (e->>'cantidad')::numeric c, round(coalesce((e->>'valor')::numeric, 0), 2) v, (e->>'vence')::date ve from jsonb_array_elements(coalesce(p->'lineas', '[]')) e order by 1, 2 loop
    r := public.cul_insumo_int(p_loc, x.i, x.b); t := t + 1; v_total := v_total + x.v;
    if round(coalesce(x.c, 0), 3) <= 0 then raise exception 'Escribe la cantidad de %.', r.nombre; end if;
    if x.v < 0 or (x.v = 0 and v_forma <> 'TRASLADO') then raise exception 'Escribe el valor de %.', r.nombre; end if;
    if x.ve < f then raise exception 'El vencimiento de % es anterior a la entrada.', r.nombre; end if;
    if not r.rubro = any (v_rub) then v_rub := v_rub || r.rubro; end if; v_nom := v_nom || r.nombre;
  end loop;
  if t = 0 then raise exception 'Agrega al menos un insumo.'; end if;
  if v_iva < 0 or v_iva > v_total then raise exception 'El IVA no puede ser mayor que el total.'; end if;
  v_base := v_total - v_iva; v_resto := v_base;
  v_doc := public.cul_documento_int(p_loc, 'COMPRA', case when array_length(v_rub, 1) = 1 then v_rub[1] else 'INSUMOS' end, (p - 'lote_id' - 'etapa' - 'embarque_id' - 'finca_id') || jsonb_build_object('forma', v_forma, 'modulo', 'COMPRA', 'descripcion', left(array_to_string(v_nom, ', '), 250), 'vence', p->>'vence_pago'), v_base, v_iva, null, false);
  for x in select (e->>'producto_id')::bigint i, (e->>'bodega_id')::bigint b, round((e->>'cantidad')::numeric, 3) c, round(coalesce((e->>'valor')::numeric, 0), 2) v, nullif(upper(trim(e->>'lote')), '') lp, (e->>'vence')::date ve from jsonb_array_elements(p->'lineas') e order by 1, 2 loop
    n := n + 1; v_parte := case when n = t then v_resto when v_total = 0 then 0 else round(v_base * x.v / v_total, 2) end; v_resto := v_resto - v_parte;
    v_e := greatest(public.cul_insumo_existencia_int(x.i), 0);
    update public.cul_insumos set costo = round((v_e * costo + v_parte) / (v_e + x.c), 6) where id = x.i;
    insert into public.cul_inventario_mov (organizacion_id, localidad_id, insumo_id, bodega_id, fecha, tipo, cantidad, costo_unitario, valor, lote_proveedor, vence, documento_id, detalle)
    values (v_org, p_loc, x.i, x.b, f, 'ENTRADA', x.c, round(v_parte / x.c, 6), v_parte, x.lp, x.ve, v_doc, case when v_forma = 'TRASLADO' then 'EXISTENCIA INICIAL O COMPRA YA REGISTRADA' else concat_ws(' · ', 'COMPRA', nullif(upper(trim(p->>'proveedor')), ''), nullif(upper(trim(p->>'documento')), '')) end);
  end loop;
  return v_doc;
end;
$f$;
create or replace function public.cul_insumo_traslado(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); f date; r public.cul_insumos; v_de bigint := (p->>'de')::bigint; v_a bigint := (p->>'a')::bigint; c numeric := round((p->>'cantidad')::numeric, 3); v_e numeric; v_id bigint;
begin
  perform public.cul_exige(v_org); f := public.cul_fecha((p->>'fecha')::date);
  if v_de = v_a then raise exception 'Elige dos bodegas distintas.'; end if;
  r := public.cul_insumo_int(p_loc, (p->>'producto_id')::bigint, v_de); r := public.cul_insumo_int(p_loc, r.id, v_a);
  if coalesce(c, 0) <= 0 then raise exception 'Escribe la cantidad de %.', r.nombre; end if;
  v_e := public.cul_insumo_existencia_int(r.id, v_de); if v_e < c then raise exception 'No alcanza la existencia de %: hay % y se piden %.', r.nombre, trim_scale(v_e), trim_scale(c); end if;
  insert into public.cul_inventario_mov (organizacion_id, localidad_id, insumo_id, bodega_id, fecha, tipo, cantidad, costo_unitario, valor, detalle)
  values (v_org, p_loc, r.id, v_de, f, 'TRASLADO', -c, r.costo, -round(c * r.costo, 2), left('PASA A ' || (select nombre from public.cul_bodegas where id = v_a) || coalesce(' · ' || nullif(upper(trim(p->>'observaciones')), ''), ''), 250)) returning id into v_id;
  update public.cul_inventario_mov set grupo = v_id where id = v_id;
  insert into public.cul_inventario_mov (organizacion_id, localidad_id, insumo_id, bodega_id, fecha, tipo, cantidad, costo_unitario, valor, grupo, detalle)
  values (v_org, p_loc, r.id, v_a, f, 'TRASLADO', c, r.costo, round(c * r.costo, 2), v_id, left('VIENE DE ' || (select nombre from public.cul_bodegas where id = v_de) || coalesce(' · ' || nullif(upper(trim(p->>'observaciones')), ''), ''), 250));
  return v_id;
end;
$f$;
-- Ajuste: se escribe lo contado y el sistema calcula la diferencia.
create or replace function public.cul_insumo_ajuste(p_loc bigint, p jsonb) returns numeric language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); f date; r public.cul_insumos; b bigint := (p->>'bodega_id')::bigint; v_d numeric; v_m text := nullif(upper(trim(p->>'motivo')), '');
begin
  perform public.cul_exige(v_org); f := public.cul_fecha((p->>'fecha')::date); r := public.cul_insumo_int(p_loc, (p->>'producto_id')::bigint, b);
  if (p->>'contado') is null or (p->>'contado')::numeric < 0 then raise exception 'Escribe la cantidad contada.'; end if; if v_m is null then raise exception 'Escribe el motivo.'; end if;
  v_d := round((p->>'contado')::numeric, 3) - public.cul_insumo_existencia_int(r.id, b); if v_d = 0 then raise exception 'Lo contado es igual a la existencia: no hay nada que ajustar.'; end if;
  insert into public.cul_inventario_mov (organizacion_id, localidad_id, insumo_id, bodega_id, fecha, tipo, cantidad, costo_unitario, valor, detalle) values (v_org, p_loc, r.id, b, f, 'AJUSTE', v_d, r.costo, round(v_d * r.costo, 2), left(concat_ws(' · ', v_m, nullif(upper(trim(p->>'observaciones')), '')), 250));
  return v_d;
end;
$f$;
-- Deshace la entrada de una compra: devuelve el costo promedio y exige que la mercadería siga en su bodega.
create or replace function public.cul_compra_anular_int(p_doc bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare m record; r public.cul_insumos; v_e numeric;
begin
  for m in select * from public.cul_inventario_mov where documento_id = p_doc and tipo = 'ENTRADA' and estado = 'VIGENTE' order by insumo_id, bodega_id, id loop
    select * into r from public.cul_insumos where id = m.insumo_id for update;
    if public.cul_insumo_existencia_int(r.id, m.bodega_id) < m.cantidad then raise exception 'Ya se usó parte de %: no se puede anular la entrada.', r.nombre; end if;
    v_e := public.cul_insumo_existencia_int(r.id);
    if v_e - m.cantidad > 0 then update public.cul_insumos set costo = greatest(round((v_e * costo - m.valor) / (v_e - m.cantidad), 6), 0) where id = r.id; end if;
    update public.cul_inventario_mov set estado = 'ANULADO', motivo_anulacion = p_motivo where id = m.id;
  end loop;
end;
$f$;
create or replace function public.cul_insumo_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare m public.cul_inventario_mov; c public.cul_costos; r public.cul_insumos; v_m text := nullif(upper(trim(p_motivo)), ''); x record;
begin
  select * into m from public.cul_inventario_mov where id = p_id; perform public.cul_exige(m.organizacion_id); if m.estado = 'ANULADO' then raise exception 'Ya está anulado.'; end if; if v_m is null then raise exception 'Escribe el motivo.'; end if;
  if m.tipo = 'ENTRADA' then perform public.cul_documento_anular_int(m.documento_id, v_m); return; end if;
  if m.tipo = 'CONSUMO' then
    select * into c from public.cul_costos where inv_movimiento_id = m.id and estado = 'VIGENTE';
    if c.labor_id is not null then raise exception 'Este consumo viene de una labor: vuélvela a pendiente desde su lote.'; elsif c.aplicacion_id is not null then raise exception 'Este consumo viene de una aplicación: anúlala desde Plagas y enfermedades.'; end if;
    perform public.cul_costo_anular(c.id, v_m); return;
  end if;
  select * into r from public.cul_insumos where id = m.insumo_id for update;
  for x in select * from public.cul_inventario_mov where estado = 'VIGENTE' and (id = m.id or grupo = m.grupo) and cantidad > 0 loop
    if public.cul_insumo_existencia_int(r.id, x.bodega_id) < x.cantidad then raise exception 'Ya se usó parte de %: no se puede anular.', r.nombre; end if;
  end loop;
  update public.cul_inventario_mov set estado = 'ANULADO', motivo_anulacion = v_m where estado = 'VIGENTE' and (id = m.id or grupo = m.grupo);
end;
$f$;

-- ---------- 4. Catálogos: bodegas e insumos ----------
create or replace function public.cul_bodega_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); b public.cul_bodegas; v_nom text := nullif(upper(trim(p->>'nombre')), ''); v_r text := nullif(p->>'rubro', ''); v_act boolean := coalesce((p->>'activo')::boolean, true); v_id bigint;
begin
  perform public.cul_exige(v_org); perform pg_advisory_xact_lock(4906, p_loc::integer); if v_nom is null then raise exception 'Escribe el nombre de la bodega.'; end if;
  if (p->>'id') is null then
    insert into public.cul_bodegas (organizacion_id, localidad_id, codigo, nombre, tipo, rubro, responsable) select v_org, p_loc, 'I' || coalesce(max(substring(codigo from '^I(\d+)$')::integer), 0) + 1, v_nom, 'INSUMOS', v_r, nullif(upper(trim(p->>'responsable')), '') from public.cul_bodegas where localidad_id = p_loc returning id into v_id;
    return v_id;
  end if;
  select * into b from public.cul_bodegas where id = (p->>'id')::bigint and localidad_id = p_loc for update; if b.id is null then raise exception 'La bodega no existe.'; end if;
  if not v_act and b.tipo = 'PROCESO' then raise exception 'Las bodegas de proceso siempre están activas.'; end if;
  if not v_act and exists (select 1 from public.cul_inventario_mov where bodega_id = b.id and estado = 'VIGENTE' group by insumo_id having sum(cantidad) <> 0) then raise exception 'La bodega aún tiene existencia: trasládala primero.'; end if;
  update public.cul_bodegas set nombre = v_nom, rubro = case when b.tipo = 'INSUMOS' then v_r end, responsable = nullif(upper(trim(p->>'responsable')), ''), activo = v_act where id = b.id; return b.id;
end;
$f$;
create or replace function public.cul_insumo_tipo_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); r public.cul_insumo_tipos; v_id bigint := (p->>'id')::bigint; v_nom text := nullif(upper(trim(p->>'nombre')), ''); v_act boolean := coalesce((p->>'activo')::boolean, true);
begin
  perform public.cul_exige(v_org); perform pg_advisory_xact_lock(4906, p_loc::integer); if v_nom is null then raise exception 'Escribe el nombre del tipo.'; end if;
  if exists (select 1 from public.cul_insumo_tipos where localidad_id = p_loc and nombre = v_nom and id is distinct from v_id) then raise exception 'Ya existe un tipo con ese nombre.'; end if;
  if v_id is null then
    insert into public.cul_insumo_tipos (organizacion_id, localidad_id, codigo, grupo, nombre, rubro, unidad, dibujo, caracteristicas, descripcion) select v_org, p_loc, coalesce(max(codigo), 0) + 1, p->>'grupo', v_nom, p->>'rubro', coalesce(nullif(upper(trim(p->>'unidad')), ''), 'UNIDAD'), coalesce(nullif(p->>'dibujo', ''), 'saco'), coalesce(trim(p->>'caracteristicas'), ''), nullif(trim(p->>'descripcion'), '') from public.cul_insumo_tipos where localidad_id = p_loc returning id into v_id; return v_id;
  end if;
  select * into r from public.cul_insumo_tipos where id = v_id and localidad_id = p_loc for update; if r.id is null then raise exception 'El tipo no existe.'; end if;
  if r.rubro <> p->>'rubro' and exists (select 1 from public.cul_inventario_mov m join public.cul_insumos i on i.id = m.insumo_id where i.tipo_id = r.id and m.estado = 'VIGENTE') then raise exception 'El tipo ya tiene productos con movimientos: no se cambia su cuenta contable.'; end if;
  if not v_act and exists (select 1 from public.cul_insumos where tipo_id = r.id and activo) then raise exception 'El tipo tiene productos activos.'; end if;
  update public.cul_insumo_tipos set grupo = p->>'grupo', nombre = v_nom, rubro = p->>'rubro', unidad = coalesce(nullif(upper(trim(p->>'unidad')), ''), 'UNIDAD'), dibujo = coalesce(nullif(p->>'dibujo', ''), r.dibujo), caracteristicas = coalesce(trim(p->>'caracteristicas'), ''), descripcion = nullif(trim(p->>'descripcion'), ''), activo = v_act where id = r.id;
  update public.cul_insumos set rubro = p->>'rubro' where tipo_id = r.id and rubro <> p->>'rubro'; return r.id;
end;
$f$;
-- Fertilizantes y fitosanitarios quedan listos para fertilizar y aplicar: se crean o actualizan en su catálogo con los datos de la etiqueta.
create or replace function public.cul_insumo_enlazar_int(p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare i public.cul_insumos; t public.cul_insumo_tipos; c jsonb; v_t text;
begin
  select * into i from public.cul_insumos where id = p_id; select * into t from public.cul_insumo_tipos where id = i.tipo_id; c := i.caracteristicas;
  if i.rubro = 'FERTILIZANTES' and (c ?| array['N %', 'P₂O₅ %', 'K₂O %', 'CaO %', 'MgO %'] or exists (select 1 from public.cul_fertilizantes where producto_id = i.id)) then
    v_t := coalesce(nullif(c->>'Forma', ''), case when t.nombre like '%ORGÁNIC%' then 'ORGÁNICO' when t.nombre like '%ENMIENDA%' then 'ENMIENDA' else 'SOLUBLE' end); if v_t not in ('SOLUBLE', 'GRANULADO', 'FOLIAR', 'ORGÁNICO', 'ENMIENDA') then v_t := 'SOLUBLE'; end if;
    if not exists (select 1 from public.cul_fertilizantes where producto_id = i.id) then insert into public.cul_fertilizantes (organizacion_id, localidad_id, codigo, nombre, producto_id) select i.organizacion_id, i.localidad_id, coalesce(max(codigo), 0) + 1, i.nombre, i.id from public.cul_fertilizantes where localidad_id = i.localidad_id; end if;
    update public.cul_fertilizantes set nombre = i.nombre, tipo = v_t, n = coalesce((c->>'N %')::numeric, 0), p = coalesce((c->>'P₂O₅ %')::numeric, 0), k = coalesce((c->>'K₂O %')::numeric, 0), ca = coalesce((c->>'CaO %')::numeric, 0), mg = coalesce((c->>'MgO %')::numeric, 0), registro_maga = i.registro_maga, activo = i.activo where producto_id = i.id;
  -- Sin la carencia de la etiqueta no se puede aplicar: no se supone que sea cero.
  elsif i.rubro = 'FITOSANITARIOS' and (c->>'Carencia (días)' is not null or exists (select 1 from public.cul_fitosanitarios where producto_id = i.id)) then
    if c->>'Carencia (días)' is null then raise exception 'Escribe la carencia en días que indica la etiqueta: % ya se usa en las aplicaciones.', i.nombre; end if;
    if not exists (select 1 from public.cul_fitosanitarios where producto_id = i.id) then insert into public.cul_fitosanitarios (organizacion_id, localidad_id, codigo, nombre, producto_id) select i.organizacion_id, i.localidad_id, coalesce(max(codigo), 0) + 1, i.nombre, i.id from public.cul_fitosanitarios where localidad_id = i.localidad_id; end if;
    update public.cul_fitosanitarios set nombre = i.nombre, tipo = case when t.nombre in ('INSECTICIDA', 'FUNGICIDA', 'BACTERICIDA', 'HERBICIDA', 'ACARICIDA', 'NEMATICIDA', 'BIOLÓGICO') then t.nombre else 'OTRO' end, carencia_dias = (c->>'Carencia (días)')::numeric::integer, reingreso_horas = coalesce((c->>'Reingreso (horas)')::numeric::integer, reingreso_horas), dosis = coalesce(c->>'Dosis de etiqueta', dosis), registro_maga = i.registro_maga, activo = i.activo where producto_id = i.id;
  end if;
end;
$f$;
create or replace function public.cul_insumo_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); r public.cul_insumos; t public.cul_insumo_tipos; v_nom text := nullif(upper(trim(p->>'nombre')), ''); v_u text; v_act boolean := coalesce((p->>'activo')::boolean, true); v_id bigint := (p->>'id')::bigint;
begin
  perform public.cul_exige(v_org); perform pg_advisory_xact_lock(4906, p_loc::integer); if v_nom is null then raise exception 'Escribe el nombre del producto.'; end if;
  select * into t from public.cul_insumo_tipos where id = (p->>'tipo_id')::bigint and localidad_id = p_loc; if t.id is null then raise exception 'Elige el tipo del producto.'; end if; v_u := coalesce(nullif(upper(trim(p->>'unidad')), ''), t.unidad);
  if coalesce((p->>'maximo')::numeric, 0) > 0 and (p->>'maximo')::numeric < coalesce((p->>'minimo')::numeric, 0) then raise exception 'El máximo no puede ser menor que el mínimo.'; end if;
  if exists (select 1 from public.cul_insumos where localidad_id = p_loc and nombre = v_nom and id is distinct from v_id) then raise exception 'Ya existe un producto con ese nombre.'; end if;
  if v_id is null then insert into public.cul_insumos (organizacion_id, localidad_id, codigo, nombre, rubro, unidad) select v_org, p_loc, coalesce(max(codigo), 0) + 1, v_nom, t.rubro, v_u from public.cul_insumos where localidad_id = p_loc returning id into v_id; end if;
  select * into r from public.cul_insumos where id = v_id and localidad_id = p_loc for update; if r.id is null then raise exception 'El producto no existe.'; end if;
  if (r.rubro <> t.rubro or r.unidad <> v_u) and exists (select 1 from public.cul_inventario_mov where insumo_id = r.id and estado = 'VIGENTE') then raise exception 'El producto ya tiene movimientos: no se cambia su unidad ni a un tipo con otra cuenta contable.'; end if;
  if not v_act and public.cul_insumo_existencia_int(r.id) <> 0 then raise exception 'El producto aún tiene existencia.'; end if;
  update public.cul_insumos set nombre = v_nom, rubro = t.rubro, tipo_id = t.id, unidad = v_u, minimo = coalesce((p->>'minimo')::numeric, 0), maximo = coalesce((p->>'maximo')::numeric, 0), marca = nullif(upper(trim(p->>'marca')), ''), presentacion = nullif(upper(trim(p->>'presentacion')), ''), ingrediente = nullif(upper(trim(p->>'ingrediente')), ''),
    registro_maga = nullif(upper(trim(p->>'registro_maga')), ''), descripcion = nullif(trim(p->>'descripcion'), ''), variedad_id = (p->>'variedad_id')::bigint, etapas = coalesce((select array_agg(x::integer order by x::integer) from jsonb_array_elements_text(coalesce(p->'etapas', '[]')) x where x::integer between 1 and 8), '{}'),
    caracteristicas = jsonb_strip_nulls(coalesce(p->'caracteristicas', '{}')), activo = v_act where id = r.id;
  perform public.cul_insumo_enlazar_int(r.id); return r.id;
end;
$f$;
-- ---------- Fotografías ----------
-- Las funciones de fotografías (guardar, principal, editar y quitar) están en el script 737.

-- Tipos, bodegas y productos de partida, sin existencia. Son editables; los fertilizantes salen de su catálogo y quedan enlazados.
create or replace function public.cul_inventario_base_int(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); n integer := 0; k integer; v_etq text := 'Confirma registro, dosis y carencia en la etiqueta antes de usarlo.';
  v_sem constant text := E'Casa semillera: texto\nTipo de fruto: BOLA, MANZANO, COCINA O SALADETTE, CHERRY, UVA\nHábito: DETERMINADO, SEMIDETERMINADO, INDETERMINADO\nResistencias: texto\nGerminación %: número\nSemillas por sobre: número\nTratamiento de la semilla: texto';
  v_fit constant text := E'Grupo de modo de acción (IRAC o FRAC): texto\nControla: texto\nFormulación: LÍQUIDO, POLVO MOJABLE, GRÁNULO, CEBO\nDosis de etiqueta: texto\nCarencia (días): número\nReingreso (horas): número\nBanda toxicológica: VERDE, AZUL, AMARILLA, ROJA';
  v_nut constant text := E'Forma: SOLUBLE, GRANULADO, FOLIAR\nN %: número\nP₂O₅ %: número\nK₂O %: número\nCaO %: número\nMgO %: número\nS %: número\nB %: número\nZn %: número\nCompatibilidad en tanque: texto';
begin
  insert into public.cul_bodegas (organizacion_id, localidad_id, codigo, nombre, tipo, etapa, rubro) select v_org, p_loc, x.* from (values
    ('P1', 'BODEGA DE BANDEJAS', 'PROCESO', 1, null), ('P2', 'BODEGA DE TERRENO', 'PROCESO', 2, null), ('P3', 'BODEGA DE TRASPLANTE', 'PROCESO', 3, null), ('P4', 'BODEGA DE CRECIMIENTO', 'PROCESO', 4, null), ('P5', 'BODEGA DE FLORACIÓN', 'PROCESO', 5, null), ('P6', 'BODEGA DE FRUCTIFICACIÓN', 'PROCESO', 6, null), ('P7', 'BODEGA DE COSECHA', 'PROCESO', 7, null), ('P8', 'CUARTO FRÍO Y EMBARQUES', 'PROCESO', 8, null),
    ('I1', 'BODEGA DE FERTILIZANTES', 'INSUMOS', null, 'FERTILIZANTES'), ('I2', 'BODEGA DE FITOSANITARIOS', 'INSUMOS', null, 'FITOSANITARIOS'), ('I3', 'BODEGA DE SEMILLA Y SUSTRATO', 'INSUMOS', null, 'MATERIAL DE SIEMBRA'), ('I4', 'BODEGA DE EMPAQUE', 'INSUMOS', null, 'EMPAQUE'), ('I5', 'BODEGA DE SANITIZACIÓN', 'INSUMOS', null, 'SANITIZACIÓN E INOCUIDAD'), ('I6', 'BODEGA DE RIEGO, CLIMA Y MATERIALES', 'INSUMOS', null, 'INSUMOS')) as x(a, b, c, d, e)
  on conflict do nothing; get diagnostics k = row_count; n := n + k;
  if not exists (select 1 from public.cul_insumo_tipos where localidad_id = p_loc) then
    insert into public.cul_insumo_tipos (organizacion_id, localidad_id, codigo, grupo, nombre, rubro, unidad, dibujo, caracteristicas, descripcion) select v_org, p_loc, row_number() over (), x.* from (values
      ('SEMILLAS Y MATERIAL GENÉTICO', 'HÍBRIDO COMERCIAL F1', 'MATERIAL DE SIEMBRA', 'UNIDAD', 'semilla', v_sem, 'Uniforme, de alto rendimiento y con paquete de resistencias. No se guarda semilla del fruto.'),
      ('SEMILLAS Y MATERIAL GENÉTICO', 'VARIEDAD DE POLINIZACIÓN ABIERTA', 'MATERIAL DE SIEMBRA', 'UNIDAD', 'semilla', v_sem, 'Conserva sus características de una siembra a otra.'),
      ('SEMILLAS Y MATERIAL GENÉTICO', 'SEMILLA CRIOLLA U ORGÁNICA', 'MATERIAL DE SIEMBRA', 'UNIDAD', 'semilla', v_sem, 'Para menor escala o conservación local. Exige aislamiento, sanidad y trazabilidad.'),
      ('SEMILLAS Y MATERIAL GENÉTICO', 'ESQUEJE O PLÁNTULA', 'MATERIAL DE SIEMBRA', 'UNIDAD', 'esqueje', E'Planta madre: texto\nVivero o procedencia: texto\nEdad (días): número\nAltura (cm): número\nHojas verdaderas: número', 'Brote enraizado o plántula lista para el trasplante.'),
      ('SUSTRATOS Y BANDEJAS', 'SUSTRATO', 'MATERIAL DE SIEMBRA', 'SACO', 'saco', E'Composición: texto\npH: número\nConductividad (dS/m): número\nRetención de agua: BAJA, MEDIA, ALTA\nEsterilizado: SÍ, NO', 'Mezcla para la bandeja. Cuida la madurez y las sales.'),
      ('SUSTRATOS Y BANDEJAS', 'BANDEJA GERMINADORA', 'MATERIAL DE SIEMBRA', 'UNIDAD', 'bandeja', E'Cavidades: número\nMaterial: PLÁSTICO, POLIESTIRENO, BIODEGRADABLE\nReutilizable: SÍ, NO\nDesinfección: texto', 'Se desinfecta antes de cada siembra.'),
      ('SUSTRATOS Y BANDEJAS', 'ENRAIZADOR Y NUTRICIÓN DE INICIO', 'MATERIAL DE SIEMBRA', 'KG', 'frasco', E'Fórmula: texto\nDosis: texto\nConductividad máxima (dS/m): número\nEdad de uso (días): número', 'Apoyo a la plántula según su etapa y la conductividad.'),
      ('SUELO, RIEGO Y CONDUCCIÓN', 'ACOLCHADO PLÁSTICO', 'INSUMOS', 'ROLLO', 'acolchado', E'Color: NEGRO, GRIS, PLATA Y NEGRO, BLANCO Y NEGRO\nCalibre (micras): número\nAncho (m): número\nLargo (m): número\nDistancia entre agujeros (cm): número', 'Conserva la humedad y reduce malezas.'),
      ('SUELO, RIEGO Y CONDUCCIÓN', 'RIEGO POR GOTEO', 'INSUMOS', 'ROLLO', 'goteo', E'Componente: CINTILLA, MANGUERA, CONECTOR, VÁLVULA, FILTRO, INYECTOR\nDistancia entre goteros (cm): número\nCaudal (L/h): número\nCalibre (mil): número\nPresión (psi): número', 'Agua y fertirriego en la zona de la raíz.'),
      ('SUELO, RIEGO Y CONDUCCIÓN', 'TUTORADO Y AMARRE', 'INSUMOS', 'UNIDAD', 'tutor', E'Componente: TUTOR, RAFIA O HILO, GRAPA, ALAMBRE, GANCHO\nMaterial: texto\nLargo (m): número\nReutilizable: SÍ, NO', 'Conduce la planta y facilita la poda.'),
      ('SUELO, RIEGO Y CONDUCCIÓN', 'HERRAMIENTA DE CAMPO', 'INSUMOS', 'UNIDAD', 'herramienta', E'Uso: texto\nMaterial: texto\nDesinfección: texto', 'Se desinfecta entre plantas o entre lotes.'),
      ('CONTROL DE CLIMA Y ESTRUCTURAS', 'CUBIERTA PLÁSTICA', 'INSUMOS', 'ROLLO', 'invernadero', E'Uso: MICROTÚNEL, MACROTÚNEL, INVERNADERO\nCalibre (micras): número\nAncho (m): número\nTratamiento UV (meses): número\nTransmisión de luz %: número', 'Protege de la lluvia y modera la temperatura.'),
      ('CONTROL DE CLIMA Y ESTRUCTURAS', 'MALLA', 'INSUMOS', 'ROLLO', 'malla', E'Uso: ANTIVIRUS, SOMBRA, ANTIGRANIZO\nTrama (hilos por pulgada): texto\nSombra %: número\nAncho (m): número', 'Reduce el paso de vectores, el sol o el granizo.'),
      ('CONTROL DE CLIMA Y ESTRUCTURAS', 'ESTRUCTURA', 'INSUMOS', 'UNIDAD', 'invernadero', E'Uso: MICROTÚNEL, MACROTÚNEL, INVERNADERO\nMaterial: METAL, MADERA, BAMBÚ, PVC\nMedida: texto', 'Piezas y repuestos. La estructura completa se registra como inversión del cultivo.'),
      ('CONTROL DE CLIMA Y ESTRUCTURAS', 'SENSOR Y MEDICIÓN', 'INSUMOS', 'UNIDAD', 'sensor', E'Mide: TEMPERATURA, HUMEDAD, pH, CONDUCTIVIDAD, HUMEDAD DEL SUELO, LLUVIA\nRango: texto\nPrecisión: texto\nÚltima calibración: texto', 'Instrumentos para el control de clima y de riego.'),
      ('CONTROL DE CLIMA Y ESTRUCTURAS', 'VENTILACIÓN Y NEBULIZACIÓN', 'INSUMOS', 'UNIDAD', 'ventilador', E'Componente: VENTILADOR, EXTRACTOR, NEBULIZADOR, CORTINA\nCapacidad: texto\nVoltaje: número', 'Baja la temperatura y renueva el aire.'),
      ('FERTILIZANTES Y ENMIENDAS', 'MACRONUTRIENTE', 'FERTILIZANTES', 'KG', 'saco', v_nut, 'Aporta nitrógeno, fósforo o potasio.'),
      ('FERTILIZANTES Y ENMIENDAS', 'NUTRIENTE SECUNDARIO O MICRONUTRIENTE', 'FERTILIZANTES', 'KG', 'frasco', v_nut, 'Calcio, magnesio, azufre, boro y zinc: floración, amarre y prevención de la pudrición apical.'),
      ('FERTILIZANTES Y ENMIENDAS', 'ABONO ORGÁNICO', 'FERTILIZANTES', 'SACO', 'organico', E'N %: número\nP₂O₅ %: número\nK₂O %: número\nMateria orgánica %: número\nHumedad %: número\nCompostado: SÍ, NO\nProcedencia: texto', 'Compost, bocashi, lombricompost o gallinaza ya compostada.'),
      ('FERTILIZANTES Y ENMIENDAS', 'ENMIENDA DE SUELO', 'FERTILIZANTES', 'KG', 'saco', E'Efecto en el pH: SUBE, BAJA, NEUTRO\nCaO %: número\nMgO %: número\nPureza %: número', 'Corrige el pH o la estructura según el análisis de suelo.'),
      ('FITOSANITARIOS Y MANEJO INTEGRADO', 'INSECTICIDA', 'FITOSANITARIOS', 'LITRO', 'atomizador', v_fit, 'Mosca blanca, minadores, trips y gusanos. Rota el modo de acción.'),
      ('FITOSANITARIOS Y MANEJO INTEGRADO', 'ACARICIDA', 'FITOSANITARIOS', 'LITRO', 'atomizador', v_fit, 'Araña roja y ácaro del bronceado.'),
      ('FITOSANITARIOS Y MANEJO INTEGRADO', 'FUNGICIDA', 'FITOSANITARIOS', 'KG', 'atomizador', v_fit, 'Tizones, Alternaria, oídio y fusariosis.'),
      ('FITOSANITARIOS Y MANEJO INTEGRADO', 'BACTERICIDA', 'FITOSANITARIOS', 'KG', 'atomizador', v_fit, 'Mancha y cáncer bacterianos.'),
      ('FITOSANITARIOS Y MANEJO INTEGRADO', 'NEMATICIDA', 'FITOSANITARIOS', 'KG', 'atomizador', v_fit, 'Nematodos de la raíz.'),
      ('FITOSANITARIOS Y MANEJO INTEGRADO', 'HERBICIDA', 'FITOSANITARIOS', 'LITRO', 'atomizador', v_fit, 'Malezas entre camellones.'),
      ('FITOSANITARIOS Y MANEJO INTEGRADO', 'BIOLÓGICO', 'FITOSANITARIOS', 'KG', 'biologico', v_fit, 'Hongos, bacterias o extractos de bajo impacto.'),
      ('FITOSANITARIOS Y MANEJO INTEGRADO', 'TRAMPA Y MONITOREO', 'INSUMOS', 'UNIDAD', 'trampa', E'Color o atrayente: texto\nPlaga: texto\nTrampas por hectárea: número\nCambio (días): número', 'Detecta la plaga antes de aplicar.'),
      ('EMPAQUE Y SANITIZACIÓN', 'CAJA Y ENVASE', 'EMPAQUE', 'UNIDAD', 'caja', E'Material: CARTÓN, PLÁSTICO, MADERA\nCapacidad (kg): número\nMedida (cm): texto\nReutilizable: SÍ, NO', 'Cosecha, mercado local o exportación.'),
      ('EMPAQUE Y SANITIZACIÓN', 'TARIMA Y SUJECIÓN', 'EMPAQUE', 'UNIDAD', 'tarima', E'Componente: TARIMA, ESQUINERO, FLEJE, PELÍCULA\nMedida: texto\nTratamiento NIMF 15: SÍ, NO', 'La madera para exportar lleva el sello NIMF 15.'),
      ('EMPAQUE Y SANITIZACIÓN', 'ETIQUETA', 'EMPAQUE', 'UNIDAD', 'etiqueta', E'Uso: LOTE, CAJA, TARIMA\nMedida: texto\nIdioma: texto', 'Lleva el lote para la trazabilidad.'),
      ('EMPAQUE Y SANITIZACIÓN', 'DESINFECTANTE Y LIMPIEZA', 'SANITIZACIÓN E INOCUIDAD', 'LITRO', 'frasco', E'Ingrediente: texto\nConcentración: texto\nTiempo de contacto (min): número\nUso: MANOS, SUPERFICIES, HERRAMIENTAS, BANDEJAS, AGUA', 'Manos, herramientas, bandejas y superficies.'),
      ('EMPAQUE Y SANITIZACIÓN', 'EQUIPO DE PROTECCIÓN', 'SANITIZACIÓN E INOCUIDAD', 'UNIDAD', 'guante', E'Protege: MANOS, RESPIRACIÓN, OJOS, CUERPO, PIES\nTalla: texto\nMaterial: texto\nReutilizable: SÍ, NO', 'Para aplicar productos y manipular fruta.')) as x(g, nom, r, u, d, c, des);
    get diagnostics k = row_count; n := n + k;
  end if;
  if not exists (select 1 from public.cul_insumos where localidad_id = p_loc) then
    insert into public.cul_insumos (organizacion_id, localidad_id, codigo, nombre, rubro, unidad, tipo_id, ingrediente, descripcion, etapas, caracteristicas)
    select v_org, p_loc, row_number() over (order by t.codigo, x.o, x.nombre), x.nombre, t.rubro, coalesce(x.unidad, t.unidad), t.id, x.ing, x.des, x.et::integer[], x.car
    from (
      select 0 o, case when z.nombre like 'CAL %' then 'ENMIENDA DE SUELO' when z.n + z.p + z.k > 0 and z.ca = 0 then 'MACRONUTRIENTE' else 'NUTRIENTE SECUNDARIO O MICRONUTRIENTE' end tipo, upper(z.nombre) nombre, null::text unidad, null::text ing, null::text des, case when z.nombre like 'CAL %' then '{2}' else '{2,4,5,6,7}' end et,
        jsonb_strip_nulls(jsonb_build_object('Forma', case when z.tipo in ('SOLUBLE', 'GRANULADO', 'FOLIAR') then z.tipo end, 'N %', nullif(z.n, 0), 'P₂O₅ %', nullif(z.p, 0), 'K₂O %', nullif(z.k, 0), 'CaO %', nullif(z.ca, 0), 'MgO %', nullif(z.mg, 0))) car
      from (select distinct on (upper(nombre)) * from public.cul_fertilizantes where localidad_id = p_loc and activo order by upper(nombre), id) z
      union all select 1, 'HÍBRIDO COMERCIAL F1', h || ' F1', null, null, 'Confirma con la casa semillera el tipo de fruto, el hábito y las resistencias.', '{1}', '{}'::jsonb from unnest(array['TOLIMAN', 'TACANA', 'CULMA', 'JUMAY', 'LACANDON', 'RETANA', 'TABARÉ', 'DANIELA', 'DOMINIQUE', 'ALBORAN', 'TEQUILA', 'TOINTER']) h
      union all select 2, v.t, v.n, v.u, v.i, coalesce(v.d, case when v.t in ('INSECTICIDA', 'ACARICIDA', 'FUNGICIDA', 'BACTERICIDA', 'NEMATICIDA', 'BIOLÓGICO') then v_etq end), v.e, v.c::jsonb from (values
        ('SEMILLA CRIOLLA U ORGÁNICA', 'SEMILLA CRIOLLA DE TOMATE', null, null, null, '{1}', '{}'), ('ESQUEJE O PLÁNTULA', 'ESQUEJE ENRAIZADO', null, null, null, '{1,3}', '{}'), ('ESQUEJE O PLÁNTULA', 'PLÁNTULA EN BANDEJA', null, null, null, '{1,3}', '{}'),
        ('SUSTRATO', 'BOCASHI PARA BANDEJA', null, null, null, '{1}', '{"Composición": "MATERIA ORGÁNICA FERMENTADA"}'), ('SUSTRATO', 'CASCARILLA DE ARROZ CARBONIZADA', null, null, null, '{1}', '{"Composición": "CASCARILLA DE ARROZ"}'), ('SUSTRATO', 'LOMBRICOMPOST PARA BANDEJA', null, null, null, '{1}', '{"Composición": "LOMBRICOMPOST"}'), ('SUSTRATO', 'TURBA', null, null, null, '{1}', '{"Composición": "TURBA"}'),
        ('BANDEJA GERMINADORA', 'BANDEJA DE 128 CAVIDADES', null, null, null, '{1}', '{"Cavidades": 128}'), ('BANDEJA GERMINADORA', 'BANDEJA DE 200 CAVIDADES', null, null, null, '{1}', '{"Cavidades": 200}'), ('ENRAIZADOR Y NUTRICIÓN DE INICIO', 'ENRAIZADOR', null, null, null, '{1,3}', '{}'), ('ENRAIZADOR Y NUTRICIÓN DE INICIO', 'FÓRMULA BALANCEADA DE INICIO', null, null, null, '{1,3}', '{}'),
        ('ACOLCHADO PLÁSTICO', 'ACOLCHADO NEGRO', null, null, null, '{2}', '{"Color": "NEGRO"}'), ('ACOLCHADO PLÁSTICO', 'ACOLCHADO GRIS', null, null, null, '{2}', '{"Color": "GRIS"}'), ('RIEGO POR GOTEO', 'CINTILLA DE RIEGO', null, null, null, '{2}', '{"Componente": "CINTILLA"}'), ('RIEGO POR GOTEO', 'CONECTOR DE CINTILLA', 'UNIDAD', null, null, '{2}', '{"Componente": "CONECTOR"}'), ('RIEGO POR GOTEO', 'FILTRO DE RIEGO', 'UNIDAD', null, null, '{2}', '{"Componente": "FILTRO"}'),
        ('TUTORADO Y AMARRE', 'TUTOR', null, null, null, '{4}', '{"Componente": "TUTOR"}'), ('TUTORADO Y AMARRE', 'RAFIA', 'ROLLO', null, null, '{4,5,6}', '{"Componente": "RAFIA O HILO"}'), ('TUTORADO Y AMARRE', 'GRAPA PARA TOMATE', null, null, null, '{4,5,6}', '{"Componente": "GRAPA"}'), ('HERRAMIENTA DE CAMPO', 'TIJERA DE PODA', null, null, null, '{4,5,6,7}', '{"Uso": "PODA Y COSECHA"}'),
        ('CUBIERTA PLÁSTICA', 'PLÁSTICO PARA INVERNADERO', null, null, null, '{2}', '{"Uso": "INVERNADERO"}'), ('CUBIERTA PLÁSTICA', 'PLÁSTICO PARA MACROTÚNEL', null, null, null, '{2}', '{"Uso": "MACROTÚNEL"}'), ('MALLA', 'MALLA ANTIVIRUS', null, null, null, '{1,2}', '{"Uso": "ANTIVIRUS"}'), ('MALLA', 'MALLA SOMBRA', null, null, null, '{1,2}', '{"Uso": "SOMBRA"}'), ('ESTRUCTURA', 'ARCO DE MACROTÚNEL', null, null, null, '{2}', '{"Uso": "MACROTÚNEL"}'),
        ('SENSOR Y MEDICIÓN', 'TERMOHIGRÓMETRO', null, null, null, '{1,3,4,5,6,8}', '{"Mide": "TEMPERATURA"}'), ('SENSOR Y MEDICIÓN', 'MEDIDOR DE pH Y CONDUCTIVIDAD', null, null, null, '{1,2,4,5,6}', '{"Mide": "pH"}'), ('SENSOR Y MEDICIÓN', 'TENSIÓMETRO', null, null, null, '{4,5,6}', '{"Mide": "HUMEDAD DEL SUELO"}'), ('VENTILACIÓN Y NEBULIZACIÓN', 'EXTRACTOR DE AIRE', null, null, null, '{4,5,6}', '{"Componente": "EXTRACTOR"}'), ('VENTILACIÓN Y NEBULIZACIÓN', 'NEBULIZADOR', null, null, null, '{1,4,5}', '{"Componente": "NEBULIZADOR"}'),
        ('NUTRIENTE SECUNDARIO O MICRONUTRIENTE', 'BORO', null, 'BORO', null, '{5}', '{}'), ('NUTRIENTE SECUNDARIO O MICRONUTRIENTE', 'SULFATO DE ZINC', null, 'ZINC', null, '{4,5}', '{}'), ('ABONO ORGÁNICO', 'COMPOST', null, null, null, '{2}', '{}'), ('ABONO ORGÁNICO', 'BOCASHI', null, null, null, '{2}', '{}'), ('ABONO ORGÁNICO', 'LOMBRICOMPOST', null, null, null, '{2,4}', '{}'), ('ABONO ORGÁNICO', 'GALLINAZA COMPOSTADA', null, null, 'Úsala solo compostada: cuida la madurez, las sales y la inocuidad.', '{2}', '{"Compostado": "SÍ"}'),
        ('INSECTICIDA', 'ACETAMIPRID', null, 'ACETAMIPRID', null, '{4,5,6}', '{"Controla": "MOSCA BLANCA", "Grupo de modo de acción (IRAC o FRAC)": "IRAC 4A"}'), ('INSECTICIDA', 'SPINOSAD', null, 'SPINOSAD', null, '{4,5,6}', '{"Controla": "TRIPS, MINADORES Y GUSANOS", "Grupo de modo de acción (IRAC o FRAC)": "IRAC 5"}'), ('ACARICIDA', 'ABAMECTINA', null, 'ABAMECTINA', null, '{4,5,6}', '{"Controla": "ÁCAROS Y MINADORES", "Grupo de modo de acción (IRAC o FRAC)": "IRAC 6"}'),
        ('FUNGICIDA', 'AZOXISTROBINA', null, 'AZOXISTROBINA', null, '{4,5,6}', '{"Controla": "TIZONES Y ALTERNARIA", "Grupo de modo de acción (IRAC o FRAC)": "FRAC 11"}'), ('FUNGICIDA', 'AZUFRE', null, 'AZUFRE', null, '{4,5,6}', '{"Controla": "OÍDIO", "Grupo de modo de acción (IRAC o FRAC)": "FRAC M02"}'), ('BACTERICIDA', 'HIDRÓXIDO DE COBRE', null, 'HIDRÓXIDO DE COBRE', null, '{4,5,6}', '{"Controla": "MANCHA BACTERIANA", "Grupo de modo de acción (IRAC o FRAC)": "FRAC M01"}'), ('NEMATICIDA', 'PURPUREOCILLIUM LILACINUM', null, 'PURPUREOCILLIUM LILACINUM', null, '{2,3}', '{"Controla": "NEMATODOS"}'),
        ('BIOLÓGICO', 'BACILLUS THURINGIENSIS', null, 'BACILLUS THURINGIENSIS', null, '{4,5,6}', '{"Controla": "GUSANOS", "Grupo de modo de acción (IRAC o FRAC)": "IRAC 11A"}'), ('BIOLÓGICO', 'BEAUVERIA BASSIANA', null, 'BEAUVERIA BASSIANA', null, '{4,5}', '{"Controla": "MOSCA BLANCA Y TRIPS"}'), ('BIOLÓGICO', 'TRICHODERMA', null, 'TRICHODERMA SPP.', null, '{1,2,3}', '{"Controla": "HONGOS DEL SUELO"}'), ('BIOLÓGICO', 'EXTRACTO DE NEEM', 'LITRO', 'AZADIRACTINA', null, '{4,5,6}', '{"Controla": "MOSCA BLANCA Y MINADORES"}'),
        ('TRAMPA Y MONITOREO', 'TRAMPA AMARILLA', null, null, null, '{1,3,4,5,6}', '{"Color o atrayente": "AMARILLO", "Plaga": "MOSCA BLANCA Y MINADORES"}'), ('TRAMPA Y MONITOREO', 'TRAMPA AZUL', null, null, null, '{4,5,6}', '{"Color o atrayente": "AZUL", "Plaga": "TRIPS"}'),
        ('CAJA Y ENVASE', 'CAJA DE CARTÓN', null, null, null, '{8}', '{"Material": "CARTÓN"}'), ('CAJA Y ENVASE', 'CAJA PLÁSTICA DE COSECHA', null, null, null, '{7}', '{"Material": "PLÁSTICO", "Reutilizable": "SÍ"}'), ('TARIMA Y SUJECIÓN', 'TARIMA DE MADERA TRATADA', null, null, null, '{8}', '{"Componente": "TARIMA", "Tratamiento NIMF 15": "SÍ"}'), ('TARIMA Y SUJECIÓN', 'ESQUINERO', null, null, null, '{8}', '{"Componente": "ESQUINERO"}'), ('TARIMA Y SUJECIÓN', 'FLEJE', 'ROLLO', null, null, '{8}', '{"Componente": "FLEJE"}'), ('ETIQUETA', 'ETIQUETA DE LOTE', null, null, null, '{7,8}', '{"Uso": "LOTE"}'),
        ('DESINFECTANTE Y LIMPIEZA', 'SOLUCIÓN CLORADA', null, 'HIPOCLORITO', null, '{1,2,7,8}', '{"Uso": "BANDEJAS"}'), ('DESINFECTANTE Y LIMPIEZA', 'JABÓN DE MANOS', null, null, null, '{7,8}', '{"Uso": "MANOS"}'), ('EQUIPO DE PROTECCIÓN', 'GUANTES', 'PAR', null, null, '{4,5,6,7,8}', '{"Protege": "MANOS"}'), ('EQUIPO DE PROTECCIÓN', 'MASCARILLA CON FILTRO', null, null, null, '{4,5,6}', '{"Protege": "RESPIRACIÓN"}')) as v(t, n, u, i, d, e, c)) x
    join public.cul_insumo_tipos t on t.localidad_id = p_loc and t.nombre = x.tipo on conflict (localidad_id, nombre) do nothing;
    get diagnostics k = row_count; n := n + k;
  end if;
  update public.cul_fertilizantes z set producto_id = i.id from public.cul_insumos i where z.localidad_id = p_loc and z.producto_id is null and i.localidad_id = p_loc and i.rubro = 'FERTILIZANTES' and i.nombre = upper(z.nombre); get diagnostics k = row_count; n := n + k;
  -- Enfermedades y muestras de partida, si está instalado el script 737.
  if to_regprocedure('public.cul_enfermedades_base_int(bigint)') is not null then execute 'select public.cul_enfermedades_base_int($1)' into k using p_loc; n := n + coalesce(k, 0); end if;
  return n;
end;
$f$;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('cultivo-fotos', 'cultivo-fotos', false, 3145728, array['image/jpeg']) on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- ---------- 5. Contabilidad y procesos anteriores ----------
create or replace function public.cul_compra_debe_int(p_doc bigint) returns jsonb language sql stable security definer set search_path = '' as $f$
  select coalesce(jsonb_agg(public.cul_ln_int(x.rubro, 0, x.v, 'ENTRADA DE ' || x.rubro) order by x.rubro), '[]'::jsonb) from (select i.rubro, sum(m.valor) v from public.cul_inventario_mov m join public.cul_insumos i on i.id = m.insumo_id where m.documento_id = p_doc and m.tipo = 'ENTRADA' and m.estado = 'VIGENTE' group by 1) x;
$f$;
-- Cambia en las funciones de los scripts 728 a 730 solo lo que tocaba el inventario del sistema. El 730 la llama si se repite.
create or replace function public.cul_inventario_propio_int() returns void language plpgsql security definer set search_path = '' as $f$
declare x record; v_def text; v_o text[]; v_n text[];
begin
  for x in select * from (values
    ('cul_origenes_int', '''INVERSIÓN DE CULTIVO'', ''PAGO', '''INVERSIÓN DE CULTIVO'', ''COMPRA DE CULTIVO'', ''AJUSTE DE CULTIVO'', ''PAGO'),
    ('cul_preparar', '(''producto_id'', ''productos''), (''bodega_id'', ''bodegas'')', '(''producto_id'', ''cul_insumos''), (''insumo_id'', ''cul_insumos''), (''tipo_id'', ''cul_insumo_tipos''), (''bodega_id'', ''cul_bodegas'')'),
    ('cul_costo_anular_int', 'delete from public.inventario_movimientos where id = c.inv_movimiento_id;', 'update public.cul_inventario_mov set estado = ''ANULADO'', motivo_anulacion = p_motivo where id = c.inv_movimiento_id;'),
    ('cul_documento_anular_int', 'perform public.lot_movimiento_anular_int(d.movimiento_id, v_m);', 'perform public.cul_compra_anular_int(d.id, v_m); perform public.lot_movimiento_anular_int(d.movimiento_id, v_m);'),
    ('cul_documento_anular', 'case v when ''FERTILIZACIÓN''', 'case v when ''COMPRA'' then ''una entrada del inventario de cultivo'' when ''FERTILIZACIÓN'''),
    ('cul_gasto_int', 'public.cul_documento_int(p_loc, ''GASTO'', p->>''rubro'', p || ''{"forma": "TRASLADO"}''', 'public.cul_documento_int(p_loc, ''GASTO'', (select rubro from public.cul_costos where id = v_c), p || ''{"forma": "TRASLADO"}'''),
    ('cul_catalogos_base', '  return n;', '  n := n + public.cul_inventario_base_int(p_loc);
  return n;'),
    ('cul_asiento_int', 'elsif p_origen in (''GASTO DE CULTIVO'', ''INVERSIÓN DE CULTIVO'') then', 'elsif p_origen in (''GASTO DE CULTIVO'', ''INVERSIÓN DE CULTIVO'', ''COMPRA DE CULTIVO'') then'),
    ('cul_asiento_int', 'else j := jsonb_build_array(public.cul_ln_int(''INVERSIÓN · ''', 'elsif d.tipo = ''COMPRA'' then j := public.cul_compra_debe_int(d.id); if jsonb_array_length(j) = 0 then return null; end if;
    else j := jsonb_build_array(public.cul_ln_int(''INVERSIÓN · '''),
    ('cul_asiento_int', '  elsif p_origen = ''CIERRE DE CULTIVO'' then', '  elsif p_origen = ''AJUSTE DE CULTIVO'' then
    select mv.fecha, case mv.estado when ''VIGENTE'' then ''OPERADO'' else mv.estado end, ''AJUSTE DE INVENTARIO DE CULTIVO: '' || pr.nombre || '' · '' || mv.detalle, mv.valor, pr.rubro into f, v_est, v_desc, v_t, v_c from public.cul_inventario_mov mv join public.cul_insumos pr on pr.id = mv.insumo_id where mv.id = p_ref and mv.localidad_id = p_loc and mv.tipo = ''AJUSTE'';
    if f is null then return null; end if;
    j := jsonb_build_array(public.cul_ln_int(case when v_t > 0 then v_c else ''OTROS'' end, 0, abs(v_t), v_desc)); h := jsonb_build_array(public.cul_ln_int(case when v_t > 0 then ''OTROS'' else v_c end, 0, -abs(v_t), v_desc)); v_c := null;
  elsif p_origen = ''CIERRE DE CULTIVO'' then'),
    ('cul_ops_int', '  union select case when g.documento_id', '  union select ''AJUSTE DE CULTIVO'', m.id, m.fecha from public.cul_inventario_mov m where m.localidad_id = p_loc and m.tipo = ''AJUSTE'' and m.fecha between p_desde and p_hasta
  union select case when g.documento_id'),
    ('cul_auto_int', 'if tg_table_name = ''cul_costos'' then', 'if tg_table_name = ''cul_inventario_mov'' then v_o := ''AJUSTE DE CULTIVO''; v_r := new.id; elsif tg_table_name = ''cul_costos'' then')) as r(fn, viejo, nuevo) loop
    select replace(pg_get_functiondef(p.oid), chr(13), '') into v_def from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = x.fn; x.viejo := replace(x.viejo, chr(13), ''); x.nuevo := replace(x.nuevo, chr(13), '');
    continue when position(x.nuevo in v_def) > 0;
    if v_def is null or (length(v_def) - length(replace(v_def, x.viejo, ''))) <> length(x.viejo) then raise exception 'No se pudo actualizar %: su texto no es el esperado.', x.fn; end if;
    execute replace(v_def, x.viejo, x.nuevo);
  end loop;
  select array_agg(m[1]) into v_o from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), '''([^'']+)''', 'g') m where c.conrelid = 'public.partidas_generadas'::regclass and c.conname = 'partidas_generadas_origen_check';
  select array_agg(distinct y) into v_n from unnest(v_o || public.cul_origenes_int() || (select array_agg('REVERSIÓN · ' || z) from unnest(public.cul_origenes_int()) z)) y;
  if v_o is not null and not v_o @> v_n then
    alter table public.partidas_generadas drop constraint partidas_generadas_origen_check;
    execute format('alter table public.partidas_generadas add constraint partidas_generadas_origen_check check (origen in (%s))', (select string_agg(quote_literal(y), ', ' order by y) from unnest(v_n) y));
  end if;
  drop view if exists public.cul_costos_resumen;
  create view public.cul_costos_resumen with (security_invoker = true) as
  select c.*, l.codigo lote, l.es_ejemplo, p.nombre producto, d.forma, d.proveedor, d.documento, d.modulo, d.embarque_id, t.id partida_id, t.mes || '-' || t.numero || '/' || t.anio partida
  from public.cul_costos c join public.cul_lotes l on l.id = c.lote_id left join public.cul_insumos p on p.id = c.producto_id left join public.cul_documentos d on d.id = c.documento_id
  left join lateral (select q.id, q.mes, q.numero, q.anio from public.partidas_generadas g join public.partidas q on q.id = g.partida_id and q.estado = 'VIGENTE' where g.localidad_id = c.localidad_id and g.referencia_id = coalesce(c.labor_id, c.aplicacion_id, case when c.origen = 'DEPRECIACIÓN' then c.documento_id * 1000000 + extract(year from c.fecha)::integer * 100 + extract(month from c.fecha)::integer else c.documento_id end)
    and g.origen = case when c.labor_id is not null then 'LABOR DE CULTIVO' when c.aplicacion_id is not null then 'APLICACIÓN DE CULTIVO' when c.origen = 'DEPRECIACIÓN' then 'DEPRECIACIÓN DE CULTIVO' else 'GASTO DE CULTIVO' end order by q.id desc limit 1) t on true;
  revoke all on public.cul_costos_resumen from anon, authenticated; grant select on public.cul_costos_resumen to authenticated;
end;
$f$;
select public.cul_inventario_propio_int();
drop trigger if exists cul_inventario_mov_z_poliza on public.cul_inventario_mov;
create constraint trigger cul_inventario_mov_z_poliza after insert or update on public.cul_inventario_mov deferrable initially deferred for each row when (new.tipo = 'AJUSTE') execute function public.cul_auto_int();

-- Bodegas e insumos de partida en las empresas que ya usan el cultivo.
do $$ declare r record; begin for r in select localidad_id from public.cul_parametros p where exists (select 1 from public.cul_etapas e where e.localidad_id = p.localidad_id) loop perform public.cul_inventario_base_int(r.localidad_id); end loop; end $$;

-- ---------- 6. Consulta por bodegas y fases ----------
-- Organizaciones donde la persona puede consultar este inventario.
create or replace function public.cul_inventario_orgs() returns bigint[] language sql stable security definer set search_path = '' as $f$
  select coalesce(array_agg(o.id), '{}'::bigint[]) from public.organizaciones o
  where public.usuario_activo() and (public.es_superadmin_global() or (o.id = any (public.mis_organizaciones()) and exists (
    select 1 from public.perfiles p join public.rol_modulos r on r.rol_id = p.rol_id where p.id = (select auth.uid()) and p.activo and r.modulo in ('inventarios', 'cultivo') and r.puede_ver)));
$f$;

create or replace function public.cul_inventario_empresas() returns jsonb language sql stable security definer set search_path = '' as $f$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.localidad_id, 'organizacion_id', p.organizacion_id) order by p.localidad_id), '[]'::jsonb)
  from public.cul_parametros p where p.organizacion_id = any (public.cul_inventario_orgs()) and exists (select 1 from public.cul_etapas e where e.localidad_id = p.localidad_id);
$f$;

-- Lo que entró, pasó y salió de las bodegas de proceso.
create or replace function public.cul_mov_proceso_int(p_loc bigint, p_desde date, p_hasta date) returns table (lote_id bigint, lote text, orden integer, fecha date, fase integer, tipo text, entra numeric, sale numeric, unidad text, detalle text) language sql stable security definer set search_path = '' as $f$
    select l.id lote_id, l.codigo lote, m.* from public.cul_lotes l cross join lateral (
      select 1 orden, l.fecha_siembra fecha, 1 fase, 'SIEMBRA' tipo, l.plantas::numeric entra, 0::numeric sale, 'plantas' unidad, case l.ruta when 'ESQUEJE' then 'POR ESQUEJE' else 'POR SEMILLA' end detalle
      union all select 2, l.trasplante_real, 3, 'TRASPLANTE', 0, 0, 'plantas', l.plantas || ' PLANTAS PASAN AL CAMPO' where l.trasplante_real is not null
      union all select 3, k.fecha, 7, 'CORTE', k.kg_total, 0, 'kg', 'CORTE ' || k.numero from public.cul_cortes k where k.lote_id = l.id and k.estado = 'VIGENTE'
      union all select 4, k.fecha, 7, 'RECHAZO', 0, k.kg_rechazo, 'kg', coalesce(k.motivo_rechazo, 'CORTE ' || k.numero) from public.cul_cortes k where k.lote_id = l.id and k.estado = 'VIGENTE' and k.kg_rechazo > 0
      union all select 5, t.fecha, 8, 'EMPAQUE', 0, 0, 'kg', count(*) || ' TARIMAS CON ' || trim_scale(sum(t.kg)) || ' KG' from public.cul_tarimas t where t.lote_id = l.id group by t.fecha
      union all select 6, w.fecha, case when w.embarque_id is null then 7 else 8 end, case when w.embarque_id is null then 'VENTA LOCAL' else 'EXPORTACIÓN' end, 0, w.kg, 'kg', concat_ws(' · ', w.cliente, w.documento) from public.cul_ventas w where w.lote_id = l.id and w.estado = 'VIGENTE'
      union all select 7, l.fecha_cierre, 8, 'CIERRE', 0, l.plantas, 'plantas', 'TERMINÓ EL CICLO DEL LOTE' where l.estado = 'CERRADO' and l.fecha_cierre is not null) m
    where l.localidad_id = p_loc and l.estado <> 'ANULADO' and m.fecha between p_desde and p_hasta;
$f$;
-- Kardex del cultivo. Sin costos, la respuesta no lleva ningún valor. La fruta vendida sale al costo por kilo del lote, igual que en el inventario.
create or replace function public.cul_kardex(p_loc bigint, p_desde date, p_hasta date, p_costos boolean default false) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); v_ini jsonb; v_mov jsonb; v_pro jsonb;
begin
  if v_org is null or not (v_org = any (public.cul_inventario_orgs())) then raise exception 'No tienes permiso para ver el inventario de esta empresa.'; end if;
  if p_desde is null or p_hasta is null or p_desde > p_hasta then raise exception 'Revisa las fechas del periodo.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('insumo_id', x.insumo_id, 'bodega_id', x.bodega_id, 'cantidad', x.c) || case when p_costos then jsonb_build_object('valor', x.v) else '{}' end), '[]') into v_ini
  from (select insumo_id, bodega_id, sum(cantidad) c, sum(valor) v from public.cul_inventario_mov where localidad_id = p_loc and estado = 'VIGENTE' and fecha < p_desde group by 1, 2 having sum(cantidad) <> 0 or sum(valor) <> 0) x;
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'fecha', m.fecha, 'tipo', m.tipo, 'insumo_id', m.insumo_id, 'bodega_id', m.bodega_id, 'cantidad', m.cantidad, 'lote', l.codigo, 'lote_id', m.lote_id, 'etapa', m.etapa, 'lote_proveedor', m.lote_proveedor, 'vence', m.vence, 'detalle', m.detalle)
    || case when p_costos then jsonb_build_object('costo', m.costo_unitario, 'valor', m.valor) else '{}' end order by m.fecha, m.id), '[]') into v_mov
  from public.cul_inventario_mov m left join public.cul_lotes l on l.id = m.lote_id where m.localidad_id = p_loc and m.estado = 'VIGENTE' and m.fecha between p_desde and p_hasta;
  -- Producción: toda la historia hasta la fecha final, porque el saldo se arrastra por lote.
  with kg as (select l.id, coalesce(c.costo, 0) / nullif(case when l.estado = 'CERRADO' or public.cul_etapa_de(l.id, public.cul_hoy()) >= 8 then coalesce(k.bueno, 0) else greatest(l.rendimiento_esperado, coalesce(k.bueno, 0)) end, 0) por_kg
      from public.cul_lotes l left join lateral (select sum(valor) costo from public.cul_costos where lote_id = l.id and estado = 'VIGENTE') c on true left join lateral (select sum(kg_total - kg_rechazo) bueno from public.cul_cortes where lote_id = l.id and estado = 'VIGENTE') k on true where p_costos and l.localidad_id = p_loc),
    m as (select x.lote_id, x.orden, x.fecha, x.fase, x.tipo, x.entra, x.sale, x.unidad, x.detalle, case when x.tipo in ('VENTA LOCAL', 'EXPORTACIÓN') then -round(x.sale * coalesce(g.por_kg, 0), 2) else 0 end valor from public.cul_mov_proceso_int(p_loc, '-infinity', p_hasta) x left join kg g on g.id = x.lote_id
      union all select c.lote_id, 0, c.fecha, c.etapa, 'COSTO', 0, 0, '', c.rubro, sum(c.valor) from public.cul_costos c join public.cul_lotes l on l.id = c.lote_id where p_costos and l.localidad_id = p_loc and l.estado <> 'ANULADO' and c.estado = 'VIGENTE' and c.fecha <= p_hasta group by c.lote_id, c.fecha, c.etapa, c.rubro)
  select coalesce(jsonb_agg(case when p_costos then to_jsonb(m) else to_jsonb(m) - 'valor' end order by m.fecha, m.orden), '[]') into v_pro from m;
  return jsonb_build_object('hoy', public.cul_hoy(), 'inicial', v_ini, 'movimientos', v_mov, 'proceso', v_pro,
    'bodegas', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'codigo', b.codigo, 'nombre', b.nombre, 'tipo', b.tipo, 'etapa', b.etapa) order by b.tipo, b.codigo), '[]') from public.cul_bodegas b where b.localidad_id = p_loc),
    'insumos', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'codigo', i.codigo, 'nombre', i.nombre, 'unidad', i.unidad, 'ingrediente', i.ingrediente, 'tipo_id', t.id, 'tipo', t.nombre, 'grupo', t.grupo, 'dibujo', t.dibujo) order by t.codigo, i.nombre), '[]') from public.cul_insumos i left join public.cul_insumo_tipos t on t.id = i.tipo_id where i.localidad_id = p_loc),
    'lotes', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'codigo', l.codigo, 'estado', l.estado, 'variedad', v.nombre, 'tipo', v.tipo, 'finca', f.nombre, 'sistema', l.sistema, 'plantas', l.plantas, 'siembra', l.fecha_siembra, 'cierre', l.fecha_cierre, 'dia_cero', coalesce(l.trasplante_real, l.fecha_trasplante), 'trasplantado', l.trasplante_real is not null) order by l.codigo), '[]') from public.cul_lotes l join public.cul_variedades v on v.id = l.variedad_id join public.cul_fincas f on f.id = l.finca_id where l.localidad_id = p_loc and l.estado <> 'ANULADO'),
    'etapas', (select coalesce(jsonb_agg(jsonb_build_object('numero', numero, 'nombre', nombre, 'corto', corto, 'dia_inicio', dia_inicio) order by numero), '[]') from public.cul_etapas where localidad_id = p_loc));
end;
$f$;
create or replace function public.cul_inventario(p_loc bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); h date := public.cul_hoy(); v_lotes jsonb; v_tar jsonb; v_mov jsonb; v_bod jsonb; v_ins jsonb; v_im jsonb;
begin
  if v_org is null or not (v_org = any (public.cul_inventario_orgs())) then raise exception 'No tienes permiso para ver el inventario de esta empresa.'; end if;
  -- Lotes activos y los cerrados que aún tienen fruta sin vender.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.etapa, x.codigo), '[]') into v_lotes from (
    select l.id, l.codigo, l.estado, l.es_ejemplo, f.nombre finca, v.nombre variedad, l.ruta, l.sistema, l.area_m2, l.plantas, l.fecha_siembra, coalesce(l.trasplante_real, l.fecha_trasplante) dia_cero, l.trasplante_real is not null trasplantado, l.responsable, l.destino,
      l.rendimiento_esperado, public.cul_etapa_de(l.id, h) etapa, coalesce(c.costo, 0) costo, coalesce(k.bueno, 0) kg_bueno, coalesce(k.rechazo, 0) kg_rechazo, coalesce(k.grande, 0) kg_grande, coalesce(k.mediano, 0) kg_mediano, coalesce(k.loc, 0) kg_local, k.ultimo ultimo_corte,
      coalesce(s.vendido, 0) kg_vendido, coalesce(s.directo, 0) kg_directo, coalesce(t.kg, 0) kg_tarimas, greatest(0, coalesce(k.bueno, 0) - coalesce(s.directo, 0) - coalesce(t.kg, 0)) kg_libre, a.libre_desde
    from public.cul_lotes l join public.cul_fincas f on f.id = l.finca_id join public.cul_variedades v on v.id = l.variedad_id
    left join lateral (select sum(valor) costo from public.cul_costos where lote_id = l.id and estado = 'VIGENTE') c on true
    left join lateral (select sum(kg_total - kg_rechazo) bueno, sum(kg_rechazo) rechazo, sum(kg_grande) grande, sum(kg_mediano) mediano, sum(kg_local) loc, max(fecha) ultimo from public.cul_cortes where lote_id = l.id and estado = 'VIGENTE') k on true
    left join lateral (select sum(kg) vendido, sum(kg) filter (where embarque_id is null) directo from public.cul_ventas where lote_id = l.id and estado = 'VIGENTE') s on true
    left join lateral (select sum(kg) kg from public.cul_tarimas where lote_id = l.id) t on true
    left join lateral (select max(libre_desde) libre_desde from public.cul_aplicaciones where lote_id = l.id and estado = 'VIGENTE') a on true
    where l.localidad_id = p_loc and l.estado in ('ACTIVO', 'CERRADO')) x
  where x.estado = 'ACTIVO' or x.kg_libre > 0.005 or exists (select 1 from public.cul_tarimas t left join public.cul_embarques e on e.id = t.embarque_id where t.lote_id = x.id and not exists (select 1 from public.cul_ventas w where w.lote_id = x.id and w.embarque_id = t.embarque_id and w.estado = 'VIGENTE'));
  -- Tarimas que no se han facturado.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.id), '[]') into v_tar from (
    select t.id, t.codigo, t.lote_id, t.fecha, t.cajas, t.kg, t.calibre, t.temperatura, e.numero embarque, e.estado embarque_estado, e.fecha_salida, e.destino
    from public.cul_tarimas t join public.cul_lotes l on l.id = t.lote_id left join public.cul_embarques e on e.id = t.embarque_id
    where t.localidad_id = p_loc and l.estado <> 'ANULADO' and not exists (select 1 from public.cul_ventas w where w.lote_id = t.lote_id and w.embarque_id = t.embarque_id and w.estado = 'VIGENTE')) x;
  -- Movimientos del último año: lo que entró, pasó y salió del cultivo.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.fecha desc, x.lote, x.orden desc), '[]') into v_mov from public.cul_mov_proceso_int(p_loc, h - 365, h) x;
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'codigo', b.codigo, 'nombre', b.nombre, 'tipo', b.tipo, 'etapa', b.etapa, 'rubro', b.rubro, 'responsable', b.responsable, 'activo', b.activo) order by b.tipo desc, b.etapa, length(b.codigo), b.codigo), '[]') into v_bod from public.cul_bodegas b where b.localidad_id = p_loc;
  -- Insumos con su existencia por bodega, lo consumido por fase y las entradas que quedan por vencer.
  select coalesce(jsonb_agg(to_jsonb(x) order by x.rubro, x.nombre), '[]') into v_ins from (
    select i.id, i.codigo, i.nombre, i.rubro, i.unidad, i.costo, i.minimo, i.maximo, i.activo, i.tipo_id, i.variedad_id, i.marca, i.presentacion, i.ingrediente, i.registro_maga, i.descripcion, i.etapas,
      i.caracteristicas || coalesce((select jsonb_strip_nulls(jsonb_build_object('N %', nullif(z.n, 0), 'P₂O₅ %', nullif(z.p, 0), 'K₂O %', nullif(z.k, 0), 'CaO %', nullif(z.ca, 0), 'MgO %', nullif(z.mg, 0))) from public.cul_fertilizantes z where z.producto_id = i.id limit 1), '{}')
        || coalesce((select jsonb_strip_nulls(jsonb_build_object('Carencia (días)', z.carencia_dias, 'Reingreso (horas)', z.reingreso_horas, 'Dosis de etiqueta', z.dosis)) from public.cul_fitosanitarios z where z.producto_id = i.id limit 1), '{}') caracteristicas, coalesce(e.t, 0) existencia, coalesce(e.b, '[]'::jsonb) bodegas, coalesce(q.f, '[]'::jsonb) fases, coalesce(q.r, 0) consumo_30, coalesce(n.v, '[]'::jsonb) entradas
    from public.cul_insumos i
    left join lateral (select sum(z.c) t, jsonb_agg(jsonb_build_object('id', z.bodega_id, 'cantidad', z.c)) filter (where z.c <> 0) b from (select bodega_id, sum(cantidad) c from public.cul_inventario_mov where insumo_id = i.id and estado = 'VIGENTE' group by 1) z) e on true
    left join lateral (select jsonb_agg(jsonb_build_object('etapa', z.etapa, 'cantidad', z.c, 'valor', z.v) order by z.etapa) f, sum(z.r) r from (select etapa, -sum(cantidad) c, -sum(valor) v, coalesce(-sum(cantidad) filter (where fecha > h - 30), 0) r from public.cul_inventario_mov where insumo_id = i.id and tipo = 'CONSUMO' and estado = 'VIGENTE' group by 1) z) q on true
    left join lateral (select jsonb_agg(jsonb_build_object('cantidad', cantidad, 'vence', vence) order by vence nulls last) v from public.cul_inventario_mov where insumo_id = i.id and tipo = 'ENTRADA' and estado = 'VIGENTE') n on true
    where i.localidad_id = p_loc) x;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.fecha desc, x.id desc), '[]') into v_im from (
    select m.id, m.fecha, m.tipo, m.insumo_id, m.bodega_id, m.cantidad, m.valor, m.lote_id, l.codigo lote, m.etapa, m.lote_proveedor, m.vence, m.detalle from public.cul_inventario_mov m left join public.cul_lotes l on l.id = m.lote_id
    where m.localidad_id = p_loc and m.estado = 'VIGENTE' and m.fecha between h - 365 and h) x;
  return jsonb_build_object('hoy', h, 'editar', v_org = any (public.cul_editables()), 'bodegas', v_bod, 'tipos', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'codigo', t.codigo, 'grupo', t.grupo, 'nombre', t.nombre, 'rubro', t.rubro, 'unidad', t.unidad, 'dibujo', t.dibujo, 'caracteristicas', t.caracteristicas, 'descripcion', t.descripcion, 'activo', t.activo) order by t.codigo), '[]') from public.cul_insumo_tipos t where t.localidad_id = p_loc),
    'fotos', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'insumo_id', x.insumo_id, 'tipo_id', x.tipo_id, 'variedad_id', x.variedad_id, 'etapa', x.etapa, 'ruta', x.ruta, 'titulo', x.titulo, 'nota', x.nota, 'principal', x.principal) order by x.principal desc, x.id), '[]') from public.cul_fotos x where x.localidad_id = p_loc and x.lote_id is null and num_nonnulls(x.insumo_id, x.tipo_id, x.variedad_id, x.etapa) = 1),
    'variedades', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'codigo', x.codigo, 'nombre', x.nombre, 'tipo', x.tipo, 'habito', x.habito, 'densidad', x.densidad, 'rinde_campo', x.rinde_campo, 'rinde_macro', x.rinde_macro, 'rinde_inver', x.rinde_inver, 'precio_kg', x.precio_kg, 'activo', x.activo) order by x.codigo), '[]') from public.cul_variedades x where x.localidad_id = p_loc), 'insumos', v_ins, 'mov_insumos', v_im, 'lotes', v_lotes, 'tarimas', v_tar, 'movimientos', v_mov,
    'etapas', (select coalesce(jsonb_agg(jsonb_build_object('numero', numero, 'nombre', nombre, 'corto', corto, 'dia_inicio', dia_inicio, 'dia_fin', dia_fin) order by numero), '[]') from public.cul_etapas where localidad_id = p_loc),
    'frio', (select jsonb_build_object('min', frio_min, 'max', frio_max, 'iva', iva_pct) from public.cul_parametros where localidad_id = p_loc));
end;
$f$;

-- Fotografías: espacio privado, organización/empresa.
drop policy if exists "cultivo fotos: leer" on storage.objects;
create policy "cultivo fotos: leer" on storage.objects for select to authenticated using (bucket_id = 'cultivo-fotos' and (storage.foldername(objects.name))[1] in (select x::text from unnest((select public.cul_inventario_orgs())::bigint[]) x));
drop policy if exists "cultivo fotos: subir" on storage.objects;
create policy "cultivo fotos: subir" on storage.objects for insert to authenticated with check (bucket_id = 'cultivo-fotos' and exists (select 1 from public.localidades l where l.id::text = (storage.foldername(objects.name))[2] and l.organizacion_id::text = (storage.foldername(objects.name))[1] and l.organizacion_id = any ((select public.cul_editables())::bigint[])));
-- Solo se borra un archivo que ya no está en ninguna ficha.
drop policy if exists "cultivo fotos: quitar" on storage.objects;
create policy "cultivo fotos: quitar" on storage.objects for delete to authenticated using (bucket_id = 'cultivo-fotos' and (storage.foldername(objects.name))[1] in (select x::text from unnest((select public.cul_editables())::bigint[]) x) and not exists (select 1 from public.cul_fotos f where f.ruta = objects.name));

do $$
declare f record;
begin
  for f in select p.oid::regprocedure::text firma, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('cul_inventario_orgs', 'cul_mov_proceso_int', 'cul_kardex', 'cul_insumo_tipo_guardar', 'cul_insumo_enlazar_int', 'cul_inventario_empresas', 'cul_inventario', 'cul_insumo_existencia_int', 'cul_insumo_int', 'cul_costo_int', 'cul_insumo_entrada', 'cul_insumo_traslado', 'cul_insumo_ajuste', 'cul_compra_anular_int', 'cul_insumo_anular', 'cul_bodega_guardar', 'cul_insumo_guardar', 'cul_inventario_base_int', 'cul_compra_debe_int', 'cul_inventario_propio_int') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.firma); if f.proname !~ '_int$' then execute format('grant execute on function %s to authenticated', f.firma); end if;
  end loop;
end $$;

insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select m.id, x.g, 'Inventario de cultivo', x.c, x.n, (select coalesce(max(orden), 0) from public.opciones_sistema) + x.o from public.modulos_sistema m, (values ('mantenimientos', 'inventario-cultivo', 'Inventario de cultivo', 1), ('catalogos', 'catalogo-cultivo', 'Catálogo de productos de cultivo', 2), ('mantenimientos', 'kardex-cultivo-con-costos', 'Kardex de cultivo con costos', 3), ('mantenimientos', 'kardex-cultivo-sin-costos', 'Kardex de cultivo sin costos', 4), ('reportes', 'reportes-cultivo', 'Reportes de inventario de cultivo', 5)) as x(g, c, n, o)
where m.siglas = 'INV' and not exists (select 1 from public.opciones_sistema y where y.modulo_id = m.id and y.clave = x.c);

notify pgrst, 'reload schema';
select 'Inventarios: inventario propio del cultivo instalado, con bodegas de proceso y de insumos.' resultado;
