-- 731 · Cultivo de Tomate: fertilización, clima y sanitización. Necesita el 730. Se puede repetir.
--   Fertilizantes con su aporte y plan de nutrición por etapa · clima con lluvia, viento y radiación ·
--   controles sanitarios según el Acuerdo Gubernativo 72-2003 (MAGA, licencias sanitarias de alimentos vegetales no procesados; el tomate es hortaliza de alto riesgo).
--   Lo gastado en fertilizar y en cada control entra al costo del lote y a la contabilidad con el proceso del 730.
--   Las frecuencias, los límites y los kilos por hectárea son valores de partida: los ajusta el agrónomo o el responsable de inocuidad.
set lock_timeout = '20s';

-- ---------- 1. Tablas ----------
alter table public.cul_parametros add column if not exists categoria_maga text not null default 'A' check (categoria_maga in ('A', 'B', 'C', 'D')), add column if not exists exige_controles boolean not null default true,
  add column if not exists helada_c numeric(5,1) not null default 2, add column if not exists viento_max numeric(6,1) not null default 40, add column if not exists lluvia_max numeric(6,1) not null default 40;
comment on column public.cul_parametros.categoria_maga is 'Acuerdo Gubernativo 72-2003, artículo 15. A: exportadores · B: hoteles, supermercados y restaurantes · C: mayoreo · D: pequeños productores.';
alter table public.cul_mediciones add column if not exists lluvia_mm numeric(7,1) check (lluvia_mm >= 0), add column if not exists viento_kmh numeric(6,1) check (viento_kmh >= 0), add column if not exists radiacion numeric(7,1) check (radiacion >= 0);

create table if not exists public.cul_fertilizantes (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo integer not null, nombre text not null, tipo text not null default 'SOLUBLE' check (tipo in ('SOLUBLE', 'GRANULADO', 'FOLIAR', 'ORGÁNICO', 'ENMIENDA')), n numeric(6,2) not null default 0 check (n between 0 and 100), p numeric(6,2) not null default 0 check (p between 0 and 100), k numeric(6,2) not null default 0 check (k between 0 and 100),
  ca numeric(6,2) not null default 0 check (ca between 0 and 100), mg numeric(6,2) not null default 0 check (mg between 0 and 100), registro_maga text, producto_id bigint references public.productos(id) on delete set null, activo boolean not null default true, unique (localidad_id, codigo));
comment on table public.cul_fertilizantes is 'Fertilizantes y enmiendas con su porcentaje de N, P2O5, K2O, CaO y MgO.';
create table if not exists public.cul_plan_nutricion (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  etapa integer not null check (etapa between 1 and 8), n numeric(7,2) not null default 0 check (n >= 0), p numeric(7,2) not null default 0 check (p >= 0), k numeric(7,2) not null default 0 check (k >= 0), ca numeric(7,2) not null default 0 check (ca >= 0), mg numeric(7,2) not null default 0 check (mg >= 0),
  ce_min numeric(5,2), ce_max numeric(5,2), notas text, unique (localidad_id, etapa));
comment on table public.cul_plan_nutricion is 'Meta de nutrientes por etapa, en kilos por hectárea.';
create table if not exists public.cul_fertilizaciones (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  lote_id bigint not null references public.cul_lotes(id) on delete cascade, fertilizante_id bigint not null references public.cul_fertilizantes(id), etapa integer not null, fecha date not null, metodo text not null check (metodo in ('FERTIRRIEGO', 'AL SUELO', 'FOLIAR')), cantidad_kg numeric(12,3) not null check (cantidad_kg > 0),
  n numeric(12,3) not null default 0, p numeric(12,3) not null default 0, k numeric(12,3) not null default 0, ca numeric(12,3) not null default 0, mg numeric(12,3) not null default 0,
  agua_l numeric(12,1), ph numeric(4,2) check (ph between 0 and 14), ce numeric(6,2), responsable text, observaciones text, documento_id bigint references public.cul_documentos(id) on delete set null, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text);
create table if not exists public.cul_controles_base (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo integer not null, area text not null check (area in ('LICENCIAS', 'PERSONAL', 'AGUA', 'INSTALACIONES', 'EQUIPO', 'TRANSPORTE', 'LABORATORIO', 'PLAGAS', 'CADENA DE FRÍO', 'RESIDUOS')), nombre text not null, ambito text not null default 'FINCA' check (ambito in ('EMPRESA', 'FINCA', 'PERSONA', 'EMBARQUE')),
  frecuencia_dias integer not null default 0 check (frecuencia_dias between 0 and 1825), cat_a text not null default 'SÍ', cat_b text not null default 'SÍ', cat_c text not null default 'SÍ', cat_d text not null default 'SÍ', destino text, unidad text, limite_min numeric(12,3), limite_max numeric(12,3), bloquea boolean not null default false, base_legal text, activo boolean not null default true,
  check (cat_a in ('SÍ', 'CUANDO APLIQUE', 'NO') and cat_b in ('SÍ', 'CUANDO APLIQUE', 'NO') and cat_c in ('SÍ', 'CUANDO APLIQUE', 'NO') and cat_d in ('SÍ', 'CUANDO APLIQUE', 'NO')), unique (localidad_id, codigo));
comment on table public.cul_controles_base is 'Controles sanitarios que se revisan. La frecuencia 0 significa que rige el vencimiento del documento.';
create table if not exists public.cul_controles (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  control_id bigint not null references public.cul_controles_base(id), finca_id bigint references public.cul_fincas(id) on delete cascade, embarque_id bigint references public.cul_embarques(id) on delete cascade, persona text, fecha date not null, vence date, resultado text not null check (resultado in ('CUMPLE', 'NO CUMPLE')), valor numeric(12,3),
  producto text, dosis text, responsable text, referencia text, accion text, documento_id bigint references public.cul_documentos(id) on delete set null, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text);
comment on table public.cul_controles is 'Registro de limpieza, desinfección, análisis, licencias, tarjetas de salud y demás controles sanitarios.';

do $$
declare t text; c text; v_cat text[] := array['cul_fertilizantes', 'cul_plan_nutricion', 'cul_controles_base'];
begin
  foreach t in array v_cat || array['cul_fertilizaciones', 'cul_controles'] loop
    foreach c in array array['creado_por uuid', 'creado_por_nombre text', 'creado_en timestamptz default now()', 'modificado_por uuid', 'modificado_por_nombre text', 'modificado_en timestamptz'] loop execute format('alter table public.%I add column if not exists %s', t, c); end loop;
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('drop trigger if exists %I on public.%I', t || '_a_preparar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.cul_preparar()', t || '_a_preparar', t);
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t);
    foreach c in array array['leer', 'crear', 'modificar', 'quitar'] loop execute format('drop policy if exists %I on public.%I', t || ': ' || c, t); end loop;
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.cul_organizaciones())::bigint[]))', t || ': leer', t);
    if t = any (v_cat) then
      c := 'organizacion_id = any ((select public.cul_editables())::bigint[])'; execute format('grant insert, update, delete on public.%I to authenticated', t);
      execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || ': crear', t, c); execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || ': modificar', t, c, c); execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || ': quitar', t, c);
    end if;
  end loop;
end $$;
create index if not exists cul_fertilizaciones_loc_idx on public.cul_fertilizaciones (localidad_id, fecha);
create index if not exists cul_fertilizaciones_lote_idx on public.cul_fertilizaciones (lote_id, etapa);
create index if not exists cul_fertilizaciones_fert_idx on public.cul_fertilizaciones (fertilizante_id);
create index if not exists cul_fertilizaciones_doc_idx on public.cul_fertilizaciones (documento_id);
create index if not exists cul_fertilizantes_prod_idx on public.cul_fertilizantes (producto_id);
create index if not exists cul_controles_loc_idx on public.cul_controles (localidad_id, fecha);
create index if not exists cul_controles_control_idx on public.cul_controles (control_id, fecha desc);
create index if not exists cul_controles_finca_idx on public.cul_controles (finca_id);
create index if not exists cul_controles_emb_idx on public.cul_controles (embarque_id);
create index if not exists cul_controles_doc_idx on public.cul_controles (documento_id);

-- ---------- 2. Catálogos de partida ----------
create or replace function public.cul_catalogos_controles_int(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); n integer := 0; k integer;
begin
  if not exists (select 1 from public.cul_fertilizantes where localidad_id = p_loc) then
    insert into public.cul_fertilizantes (organizacion_id, localidad_id, codigo, nombre, tipo, n, p, k, ca, mg) select v_org, p_loc, x.* from (values
      (1, 'UREA 46-0-0', 'GRANULADO', 46, 0, 0, 0, 0), (2, 'FOSFATO MONOAMÓNICO SOLUBLE 12-61-0', 'SOLUBLE', 12, 61, 0, 0, 0), (3, 'NITRATO DE POTASIO 13-0-46', 'SOLUBLE', 13, 0, 46, 0, 0), (4, 'SULFATO DE POTASIO 0-0-50', 'SOLUBLE', 0, 0, 50, 0, 0),
      (5, 'NITRATO DE CALCIO 15.5-0-0 + 26 CaO', 'SOLUBLE', 15.5, 0, 0, 26, 0), (6, 'SULFATO DE MAGNESIO 16 MgO', 'SOLUBLE', 0, 0, 0, 0, 16), (7, 'TRIPLE QUINCE 15-15-15', 'GRANULADO', 15, 15, 15, 0, 0), (8, 'CAL DOLOMÍTICA 30 CaO + 20 MgO', 'ENMIENDA', 0, 0, 0, 30, 20)) x(c, nom, t, n, p, k, ca, mg); get diagnostics k = row_count; n := n + k;
  end if;
  insert into public.cul_plan_nutricion (organizacion_id, localidad_id, etapa, n, p, k, ca, mg, ce_min, ce_max, notas) select v_org, p_loc, x.*, 'VALOR DE PARTIDA: AJÚSTALO CON EL ANÁLISIS DE SUELO Y AGUA' from (values
    (1, 0, 0, 0, 0, 0, 1.0, 1.8), (2, 25, 40, 25, 60, 15, null::numeric, null::numeric), (3, 10, 20, 10, 5, 2, 1.2, 2.0), (4, 65, 25, 70, 35, 10, 1.5, 2.5), (5, 45, 20, 80, 35, 10, 1.8, 2.8), (6, 80, 20, 170, 45, 15, 2.0, 3.5), (7, 45, 10, 95, 25, 8, 2.0, 3.5), (8, 0, 0, 0, 0, 0, null, null)) x(e, n, p, k, ca, mg, c1, c2) on conflict (localidad_id, etapa) do nothing; get diagnostics k = row_count; n := n + k;
  if not exists (select 1 from public.cul_controles_base where localidad_id = p_loc) then
    insert into public.cul_controles_base (organizacion_id, localidad_id, codigo, area, nombre, ambito, frecuencia_dias, cat_a, cat_b, cat_c, cat_d, bloquea, base_legal, destino, unidad, limite_min, limite_max)
    select v_org, p_loc, row_number() over (), x.a, x.nom, x.am, x.fr, x.ca, x.cb, x.cc, x.cd, x.bl, x.ley, x.des, x.un, x.l1, x.l2 from (values
      ('LICENCIAS', 'LICENCIA SANITARIA DE FUNCIONAMIENTO: BUENAS PRÁCTICAS AGRÍCOLAS (BPA)', 'FINCA', 0, 'SÍ', 'SÍ', 'SÍ', 'SÍ', true, 'A. G. 72-2003, ART. 9 Y 14', null::text, null::text, null::numeric, null::numeric),
      ('LICENCIAS', 'LICENCIA SANITARIA DE FUNCIONAMIENTO: BUENAS PRÁCTICAS DE MANUFACTURA (EMPAQUE)', 'EMPRESA', 0, 'SÍ', 'SÍ', 'SÍ', 'CUANDO APLIQUE', true, 'A. G. 72-2003, ART. 9 Y 14', null, null, null, null),
      ('LICENCIAS', 'LICENCIA SANITARIA DE TRANSPORTE', 'EMPRESA', 0, 'SÍ', 'SÍ', 'SÍ', 'SÍ', true, 'A. G. 72-2003, ART. 12 Y 14', null, null, null, null),
      ('LICENCIAS', 'CONSTANCIA DE INSPECCIÓN DEL EMBARQUE (PIPAA O MAGA)', 'EMBARQUE', 0, 'SÍ', 'NO', 'NO', 'NO', true, 'A. G. 72-2003, ART. 14', null, null, null, null),
      ('LICENCIAS', 'SUPERVISIÓN PERIÓDICA DE LA FINCA', 'FINCA', 30, 'SÍ', 'SÍ', 'SÍ', 'CUANDO APLIQUE', false, 'A. G. 72-2003, ART. 15', null, null, null, null),
      ('PERSONAL', 'TARJETA DE SALUD', 'PERSONA', 0, 'SÍ', 'SÍ', 'SÍ', 'SÍ', false, 'A. G. 72-2003, ART. 12 Y 15', null, null, null, null),
      ('PERSONAL', 'TARJETA DE PULMONES', 'PERSONA', 0, 'SÍ', 'SÍ', 'SÍ', 'SÍ', false, 'A. G. 72-2003, ART. 12 Y 15', null, null, null, null),
      ('PERSONAL', 'ANÁLISIS DE HECES DEL PERSONAL QUE MANIPULA EL PRODUCTO', 'PERSONA', 180, 'SÍ', 'SÍ', 'CUANDO APLIQUE', 'CUANDO APLIQUE', false, 'A. G. 72-2003, ART. 15', null, null, null, null),
      ('PERSONAL', 'HIGIENE DEL PERSONAL: MANOS, UÑAS Y ROPA LIMPIA', 'FINCA', 1, 'SÍ', 'SÍ', 'SÍ', 'SÍ', false, 'A. G. 72-2003, ART. 15', null, null, null, null),
      ('AGUA', 'PROVISIÓN DE AGUA POTABLE: CLORO RESIDUAL', 'FINCA', 7, 'SÍ', 'SÍ', 'SÍ', 'CUANDO APLIQUE', false, 'A. G. 72-2003, ART. 15', null, 'MG/L', 0.5, 1.0),
      ('AGUA', 'ANÁLISIS DEL AGUA', 'FINCA', 180, 'SÍ', 'SÍ', 'SÍ', 'CUANDO APLIQUE', false, 'A. G. 72-2003, ART. 15', null, null, null, null),
      ('INSTALACIONES', 'BODEGA, ALMACÉN E INFRAESTRUCTURA ADECUADOS', 'FINCA', 30, 'SÍ', 'SÍ', 'SÍ', 'CUANDO APLIQUE', false, 'A. G. 72-2003, ART. 15', null, null, null, null),
      ('INSTALACIONES', 'LIMPIEZA DE LA PLANTA DE EMPAQUE', 'FINCA', 1, 'SÍ', 'SÍ', 'SÍ', 'SÍ', false, 'A. G. 72-2003, ART. 15', null, null, null, null),
      ('INSTALACIONES', 'SANITARIOS Y LAVAMANOS CON JABÓN Y ACCESORIOS', 'FINCA', 1, 'SÍ', 'SÍ', 'SÍ', 'CUANDO APLIQUE', false, 'A. G. 72-2003, ART. 15', null, null, null, null),
      ('INSTALACIONES', 'PEDILUVIO CON DESINFECTANTE', 'FINCA', 1, 'SÍ', 'SÍ', 'CUANDO APLIQUE', 'NO', false, 'A. G. 72-2003, ART. 15', null, null, null, null),
      ('EQUIPO', 'DESINFECCIÓN DE UTENSILIOS Y EQUIPO', 'FINCA', 1, 'SÍ', 'SÍ', 'CUANDO APLIQUE', 'NO', false, 'A. G. 72-2003, ART. 15', null, null, null, null),
      ('EQUIPO', 'LAVADO DE CANASTAS Y EMBALAJES', 'FINCA', 7, 'SÍ', 'SÍ', 'CUANDO APLIQUE', 'CUANDO APLIQUE', false, 'A. G. 72-2003, ART. 15', null, null, null, null),
      ('EQUIPO', 'EMBALAJE IDÓNEO Y ETIQUETAS ADECUADAS', 'EMBARQUE', 0, 'SÍ', 'SÍ', 'CUANDO APLIQUE', 'CUANDO APLIQUE', false, 'A. G. 72-2003, ART. 15', null, null, null, null),
      ('TRANSPORTE', 'LIMPIEZA Y DESINFECCIÓN DEL TRANSPORTE', 'EMBARQUE', 0, 'SÍ', 'SÍ', 'SÍ', 'SÍ', false, 'A. G. 72-2003, ART. 12 Y 15', null, null, null, null),
      ('LABORATORIO', 'ANÁLISIS MICROBIOLÓGICO DEL PRODUCTO', 'FINCA', 180, 'SÍ', 'CUANDO APLIQUE', 'CUANDO APLIQUE', 'CUANDO APLIQUE', false, 'A. G. 72-2003, ART. 14 Y 15', null, null, null, null),
      ('LABORATORIO', 'ANÁLISIS DE RESIDUOS QUÍMICOS', 'FINCA', 180, 'SÍ', 'CUANDO APLIQUE', 'CUANDO APLIQUE', 'CUANDO APLIQUE', false, 'A. G. 72-2003, ART. 14 Y 15', null, null, null, null),
      ('LABORATORIO', 'ANÁLISIS DE SUELO', 'FINCA', 365, 'CUANDO APLIQUE', 'CUANDO APLIQUE', 'CUANDO APLIQUE', 'CUANDO APLIQUE', false, 'PRÁCTICA RECOMENDADA', null, null, null, null),
      ('CADENA DE FRÍO', 'CUARTO FRÍO Y CADENA DE FRÍO', 'FINCA', 1, 'SÍ', 'SÍ', 'CUANDO APLIQUE', 'NO', false, 'A. G. 72-2003, ART. 15', null, '°C', 10, 13),
      ('RESIDUOS', 'RECOLECCIÓN DE BASURA', 'FINCA', 1, 'SÍ', 'SÍ', 'SÍ', 'SÍ', false, 'A. G. 72-2003, ART. 15', null, null, null, null),
      ('RESIDUOS', 'TRIPLE LAVADO Y ENTREGA DE ENVASES DE PLAGUICIDAS', 'FINCA', 30, 'CUANDO APLIQUE', 'CUANDO APLIQUE', 'CUANDO APLIQUE', 'CUANDO APLIQUE', false, 'PRÁCTICA RECOMENDADA', null, null, null, null),
      ('PLAGAS', 'TRAMPAS DE MOSCA DEL MEDITERRÁNEO DENTRO DEL INVERNADERO', 'FINCA', 7, 'SÍ', 'NO', 'NO', 'NO', true, 'EE. UU., 7 CFR 319.56-28 (ED. 2014)', 'ESTADOS UNIDOS', 'MOSCAS', 0, 0),
      ('PLAGAS', 'TRAMPAS DE MOSCA DEL MEDITERRÁNEO ALREDEDOR (500 M)', 'FINCA', 7, 'SÍ', 'NO', 'NO', 'NO', true, 'EE. UU., 7 CFR 319.56-28 (ED. 2014)', 'ESTADOS UNIDOS', 'MOSCAS POR TRAMPA Y SEMANA', 0, 0.69),
      ('PLAGAS', 'INVERNADERO CON DOBLE PUERTA Y MALLA DE 1.6 MM O MENOS', 'FINCA', 30, 'SÍ', 'NO', 'NO', 'NO', false, 'EE. UU., 7 CFR 319.56-28 (ED. 2014)', 'ESTADOS UNIDOS', 'MM', null, 1.6)) x(a, nom, am, fr, ca, cb, cc, cd, bl, ley, des, un, l1, l2); get diagnostics k = row_count; n := n + k;
  end if;
  return n;
end;
$f$;

-- ---------- 3. Fertilización ----------
create or replace function public.cul_fertilizar(p_lote bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare l public.cul_lotes := public.cul_lote_int(p_lote); z public.cul_fertilizantes; f date := public.cul_fecha((p->>'fecha')::date); v_kg numeric := (p->>'cantidad_kg')::numeric; v_e integer; v_id bigint; v_d bigint; j jsonb;
begin
  select * into z from public.cul_fertilizantes where id = (cul_fertilizar.p->>'fertilizante_id')::bigint and localidad_id = l.localidad_id; if z.id is null then raise exception 'Elige el fertilizante.'; end if;
  if coalesce(v_kg, 0) <= 0 then raise exception 'Escribe los kilos aplicados.'; end if; if f < l.fecha_siembra then raise exception 'La fertilización es anterior a la siembra del lote.'; end if;
  v_e := public.cul_etapa_de(l.id, f);
  j := p || jsonb_build_object('lote_id', l.id, 'etapa', v_e, 'rubro', 'FERTILIZANTES', 'descripcion', z.nombre, 'modulo', 'FERTILIZACIÓN');
  if z.producto_id is not null and p->>'bodega_id' is not null then v_d := public.cul_gasto_int(l.localidad_id, j || jsonb_build_object('producto_id', z.producto_id, 'cantidad', v_kg));
  elsif coalesce((p->>'total')::numeric, 0) > 0 then v_d := public.cul_gasto_int(l.localidad_id, j - 'producto_id'); end if;
  insert into public.cul_fertilizaciones (organizacion_id, localidad_id, lote_id, fertilizante_id, etapa, fecha, metodo, cantidad_kg, n, p, k, ca, mg, agua_l, ph, ce, responsable, observaciones, documento_id)
  values (l.organizacion_id, l.localidad_id, l.id, z.id, v_e, f, coalesce(nullif(p->>'metodo', ''), 'FERTIRRIEGO'), v_kg, v_kg * z.n / 100, v_kg * z.p / 100, v_kg * z.k / 100, v_kg * z.ca / 100, v_kg * z.mg / 100, (p->>'agua_l')::numeric, (p->>'ph')::numeric, (p->>'ce')::numeric, nullif(upper(trim(p->>'responsable')), ''), nullif(upper(trim(p->>'observaciones')), ''), v_d) returning id into v_id;
  return v_id;
end;
$f$;
create or replace function public.cul_fertilizacion_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare z public.cul_fertilizaciones;
begin
  select * into z from public.cul_fertilizaciones where id = p_id for update; perform public.cul_lote_int(z.lote_id);
  if z.estado = 'ANULADO' then raise exception 'Ya está anulada.'; end if; if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  if z.documento_id is not null then perform public.cul_documento_anular_int(z.documento_id, p_motivo); end if;
  update public.cul_fertilizaciones set estado = 'ANULADO', motivo_anulacion = upper(trim(p_motivo)) where id = z.id;
end;
$f$;

-- ---------- 4. Controles sanitarios ----------
create or replace function public.cul_control_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); b public.cul_controles_base; f date := public.cul_fecha((p->>'fecha')::date); v_v numeric := (p->>'valor')::numeric; v_r text := p->>'resultado'; v_ve date := (p->>'vence')::date; v_id bigint; v_d bigint; v_fin bigint := (p->>'finca_id')::bigint; v_emb bigint := (p->>'embarque_id')::bigint;
begin
  perform public.cul_exige(v_org);
  select * into b from public.cul_controles_base where id = (p->>'control_id')::bigint and localidad_id = p_loc; if b.id is null then raise exception 'Elige el control.'; end if;
  if b.ambito = 'FINCA' and v_fin is null then raise exception 'Elige la finca.'; end if; if b.ambito = 'EMBARQUE' and v_emb is null then raise exception 'Elige el embarque.'; end if;
  if b.ambito = 'PERSONA' and nullif(trim(p->>'persona'), '') is null then raise exception 'Escribe el nombre de la persona.'; end if;
  if b.unidad is not null and v_v is null then raise exception 'Escribe el valor medido (%).', lower(b.unidad); end if;
  -- Lo medido manda: fuera del límite no cumple, aunque se marque lo contrario.
  if v_v is not null and (v_v < b.limite_min or v_v > b.limite_max) then v_r := 'NO CUMPLE'; end if;
  if not coalesce(v_r in ('CUMPLE', 'NO CUMPLE'), false) then raise exception 'Elige si cumple o no cumple.'; end if;
  if v_r = 'NO CUMPLE' and nullif(trim(p->>'accion'), '') is null then raise exception 'No cumple: escribe la acción correctiva.'; end if;
  if b.frecuencia_dias = 0 and b.ambito <> 'EMBARQUE' and v_r = 'CUMPLE' and v_ve is null then raise exception 'Escribe la fecha de vencimiento del documento.'; end if;
  if v_ve < f then raise exception 'El vencimiento no puede ser anterior a la fecha.'; end if;
  if coalesce((p->>'total')::numeric, 0) > 0 then v_d := public.cul_gasto_int(p_loc, (p - 'embarque_id' - 'producto_id' - 'clase') || jsonb_build_object('referencia', p->>'referencia_pago', 'rubro', 'SANITIZACIÓN E INOCUIDAD', 'descripcion', b.nombre, 'modulo', 'CONTROL')); end if;
  insert into public.cul_controles (organizacion_id, localidad_id, control_id, finca_id, embarque_id, persona, fecha, vence, resultado, valor, producto, dosis, responsable, referencia, accion, documento_id)
  values (v_org, p_loc, b.id, v_fin, v_emb, nullif(upper(trim(p->>'persona')), ''), f, v_ve, v_r, v_v, nullif(upper(trim(p->>'producto')), ''), nullif(upper(trim(p->>'dosis')), ''), nullif(upper(trim(p->>'responsable')), ''), nullif(upper(trim(p->>'referencia')), ''), nullif(upper(trim(p->>'accion')), ''), v_d) returning id into v_id;
  return v_id;
end;
$f$;
create or replace function public.cul_control_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.cul_controles;
begin
  select * into c from public.cul_controles where id = p_id for update; perform public.cul_exige(c.organizacion_id);
  if c.estado = 'ANULADO' then raise exception 'Ya está anulado.'; end if; if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  if c.documento_id is not null then perform public.cul_documento_anular_int(c.documento_id, p_motivo); end if;
  update public.cul_controles set estado = 'ANULADO', motivo_anulacion = upper(trim(p_motivo)) where id = c.id;
end;
$f$;
-- Lo que impide despachar una exportación: licencias, inspección y trampas sin registro vigente que cumpla.
create or replace function public.cul_embarque_faltan(p_id bigint) returns text[] language plpgsql stable security definer set search_path = '' as $f$
declare m public.cul_embarques; v_cat text; r text[];
begin
  select * into m from public.cul_embarques where id = p_id; if not coalesce(m.organizacion_id = any (public.cul_organizaciones()), false) then raise exception 'No tienes permiso para ver ese embarque.'; end if;
  if m.destino = 'MERCADO LOCAL' then return '{}'; end if;
  select categoria_maga into v_cat from public.cul_parametros where localidad_id = m.localidad_id;
  select array_agg(distinct b.nombre || case when b.ambito = 'FINCA' then ' · ' || f.nombre else '' end order by b.nombre || case when b.ambito = 'FINCA' then ' · ' || f.nombre else '' end) into r
  from public.cul_controles_base b left join lateral (select distinct x.id, x.nombre from public.cul_tarimas t join public.cul_lotes l on l.id = t.lote_id join public.cul_fincas x on x.id = l.finca_id where t.embarque_id = m.id and b.ambito = 'FINCA') f on true
  left join lateral (select c.* from public.cul_controles c where c.control_id = b.id and c.estado = 'VIGENTE' and (b.ambito <> 'FINCA' or c.finca_id = f.id) and (b.ambito <> 'EMBARQUE' or c.embarque_id = m.id) order by c.fecha desc, c.id desc limit 1) u on true
  where b.localidad_id = m.localidad_id and b.activo and b.bloquea and b.ambito <> 'PERSONA' and (b.destino is null or b.destino = m.destino) and case coalesce(v_cat, 'A') when 'A' then b.cat_a when 'B' then b.cat_b when 'C' then b.cat_c else b.cat_d end = 'SÍ' and (b.ambito <> 'FINCA' or f.id is not null)
    and (u.id is null or u.resultado <> 'CUMPLE' or u.vence < public.cul_hoy() or (b.frecuencia_dias > 0 and u.fecha + b.frecuencia_dias < public.cul_hoy()));
  return coalesce(r, '{}');
end;
$f$;
create or replace function public.cul_embarque_sanidad_int() returns trigger language plpgsql security definer set search_path = '' as $f$
declare v text[];
begin
  if new.es_ejemplo or not coalesce((select exige_controles from public.cul_parametros where localidad_id = new.localidad_id), true) then return new; end if;
  v := public.cul_embarque_faltan(new.id);
  if cardinality(v) > 0 then raise exception 'Faltan controles sanitarios vigentes: %.', array_to_string(v, '; '); end if;
  return new;
end;
$f$;
drop trigger if exists cul_embarques_sanidad on public.cul_embarques;
create trigger cul_embarques_sanidad before update on public.cul_embarques for each row when (new.estado = 'DESPACHADO' and old.estado <> 'DESPACHADO') execute function public.cul_embarque_sanidad_int();

-- ---------- 5. Ejemplo ----------
create or replace function public.cul_ejemplo_controles(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); h date := public.cul_hoy(); v_f bigint; n integer := 0; k integer;
begin
  perform public.cul_exige(v_org); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cargar el ejemplo.'; end if;
  perform public.cul_catalogos_base(p_loc); select id into v_f from public.cul_fincas where localidad_id = p_loc and es_ejemplo limit 1; if v_f is null then return 0; end if;
  if exists (select 1 from public.cul_controles where finca_id = v_f) then return 0; end if;
  insert into public.cul_fertilizaciones (organizacion_id, localidad_id, lote_id, fertilizante_id, etapa, fecha, metodo, cantidad_kg, n, p, k, ca, mg, agua_l, ph, ce, responsable)
  select v_org, p_loc, l.id, z.id, e.numero, x.f, 'FERTIRRIEGO', q.kg, q.kg * z.n / 100, q.kg * z.p / 100, q.kg * z.k / 100, q.kg * z.ca / 100, q.kg * z.mg / 100, round(l.area_m2 * 3.5), 6.1, 2.2, 'ENCARGADO DE EJEMPLO'
  from public.cul_lotes l join public.cul_plan_nutricion y on y.localidad_id = p_loc and y.n > 0 join public.cul_etapas e on e.localidad_id = p_loc and e.numero = y.etapa
  cross join lateral (select coalesce(l.trasplante_real, l.fecha_trasplante) + (e.dia_inicio + e.dia_fin) / 2 f) x join public.cul_fertilizantes z on z.localidad_id = p_loc and z.codigo in (3, 5, 2) cross join lateral (select round(l.area_m2 / 10000 * case z.codigo when 3 then y.k / 0.46 when 5 then y.ca / 0.26 else y.p / 0.61 end * (0.82 + 0.05 * (l.id % 4)), 1) kg) q
  where l.localidad_id = p_loc and l.es_ejemplo and x.f <= h and q.kg > 0; get diagnostics k = row_count; n := n + k;
  insert into public.cul_controles (organizacion_id, localidad_id, control_id, finca_id, persona, fecha, vence, resultado, valor, responsable, referencia, accion)
  select v_org, p_loc, b.id, v_f, case when b.ambito = 'PERSONA' then 'PERSONA DE EJEMPLO' end, case when b.codigo = 17 then h - 9 when b.frecuencia_dias = 0 then h - 200 when b.frecuencia_dias >= 180 then h - 60 else h end, case when b.frecuencia_dias = 0 then h + case when b.codigo = 6 then 12 else 160 end end, case when b.codigo = 15 then 'NO CUMPLE' else 'CUMPLE' end, case when b.unidad is not null then coalesce((b.limite_min + b.limite_max) / 2, b.limite_max) end, 'ENCARGADO DE EJEMPLO', 'EJEMPLO', case when b.codigo = 15 then 'REPONER EL DESINFECTANTE' end
  from public.cul_controles_base b where b.localidad_id = p_loc and b.activo and b.ambito <> 'EMBARQUE' and b.codigo not in (11, 24, 25); get diagnostics k = row_count; n := n + k;
  update public.cul_mediciones m set lluvia_mm = case when extract(day from m.fecha)::integer % 3 = 0 then 12 else 0 end, viento_kmh = 9 + extract(day from m.fecha)::integer % 6, radiacion = 17.5 from public.cul_lotes l where l.id = m.lote_id and l.localidad_id = p_loc and l.es_ejemplo;
  return n;
end;
$f$;

-- ---------- 6. Menú y permisos ----------
do $$
declare v_mod bigint := (select id from public.modulos_sistema where siglas = 'CUL' limit 1); o record; f record;
begin
  for o in select * from (values ('mantenimientos', 'Controles', 'cul-nutricion', 'Fertilización por etapa'), ('mantenimientos', 'Controles', 'cul-clima', 'Control de clima'), ('mantenimientos', 'Controles', 'cul-sanitizacion', 'Sanitización e inocuidad'),
    ('catalogos', 'Nutrición e inocuidad', 'cul-fertilizantes', 'Fertilizantes'), ('catalogos', 'Nutrición e inocuidad', 'cul-plan-nutricion', 'Plan de nutrición'), ('catalogos', 'Nutrición e inocuidad', 'cul-controles-base', 'Controles sanitarios')) as x(grupo, subgrupo, clave, nombre) loop
    if v_mod is not null and not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = o.clave) then insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) select v_mod, o.grupo, o.subgrupo, o.clave, o.nombre, coalesce(max(orden), 0) + 1 from public.opciones_sistema; end if;
  end loop;
  for f in select p.oid::regprocedure::text firma, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('cul_catalogos_controles_int', 'cul_fertilizar', 'cul_fertilizacion_anular', 'cul_control_guardar', 'cul_control_anular', 'cul_embarque_faltan', 'cul_embarque_sanidad_int', 'cul_ejemplo_controles') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.firma); if f.proname !~ '_int$' then execute format('grant execute on function %s to authenticated', f.firma); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
select 'Cultivo de Tomate: fertilización, clima y sanitización instalados. Revisa las frecuencias en Catálogos › Controles sanitarios.' resultado;
