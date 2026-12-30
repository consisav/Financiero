-- 737 · Cultivo de Tomate: invernaderos y ubicación de las plantas, fotografías por fase y lote, catálogo de enfermedades, muestras de revisión y plantas enfermas.
-- Requiere los scripts 728 a 736. Se puede repetir: no pisa lo que ya cambiaste en los catálogos.
do $$ begin if to_regclass('public.cul_fotos') is null then raise exception 'Ejecuta antes el script 736.'; end if; end $$;

-- ---------- 1. Tablas ----------
alter table public.cul_plagas add column if not exists agente text, add column if not exists cientifico text, add column if not exists partes text, add column if not exists sintomas text, add column if not exists favorece text, add column if not exists revision text,
  add column if not exists manejo text, add column if not exists etapas integer[] not null default '{}', add column if not exists en_conteo boolean not null default true;
alter table public.cul_plagas drop constraint if exists cul_plagas_agente_check;
alter table public.cul_plagas add constraint cul_plagas_agente_check check (agente in ('HONGO U OOMICETO', 'BACTERIA', 'VIRUS', 'NEMATODO', 'INSECTO', 'ÁCARO', 'FISIOLÓGICO', 'OTRO'));
comment on column public.cul_plagas.agente is 'Tipo de enfermedad según lo que la causa.';
comment on column public.cul_plagas.en_conteo is 'Se cuenta al registrar un monitoreo.';

-- Muestra que se toma en cada proceso de revisión.
create table if not exists public.cul_muestras_base (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  etapa integer not null check (etapa between 1 and 8), nombre text not null, material text not null, cantidad integer not null default 1 check (cantidad > 0), unidad text not null default 'PLANTAS', cada_dias integer not null default 0 check (cada_dias between 0 and 365),
  laboratorio boolean not null default false, instrucciones text, activo boolean not null default true, unique (localidad_id, etapa, nombre));
create table if not exists public.cul_muestras (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  numero integer not null, lote_id bigint not null references public.cul_lotes(id) on delete cascade, etapa integer not null check (etapa between 1 and 8), muestra_base_id bigint references public.cul_muestras_base(id) on delete set null, nombre text not null, material text,
  fecha date not null, cantidad integer not null check (cantidad > 0), unidad text not null default 'PLANTAS', lugar text, responsable text, laboratorio text, documento text,
  estado text not null default 'TOMADA' check (estado in ('TOMADA', 'EN LABORATORIO', 'CON RESULTADO', 'ANULADA')), resultado text check (resultado in ('SANA', 'SOSPECHOSA', 'ENFERMA')), fecha_resultado date, observaciones text, motivo_anulacion text, unique (localidad_id, numero));
-- Plantas enfermas encontradas en un lote, en la fase en que estaba.
create table if not exists public.cul_casos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  numero integer not null, lote_id bigint not null references public.cul_lotes(id) on delete cascade, etapa integer not null check (etapa between 1 and 8), plaga_id bigint not null references public.cul_plagas(id), muestra_id bigint references public.cul_muestras(id) on delete set null,
  fecha date not null, revisadas integer not null check (revisadas > 0), enfermas integer not null check (enfermas >= 0), eliminadas integer not null default 0 check (eliminadas >= 0), severidad text not null default 'LEVE' check (severidad in ('LEVE', 'MODERADA', 'SEVERA')),
  sector text, accion text, responsable text, estado text not null default 'EN OBSERVACIÓN' check (estado in ('EN OBSERVACIÓN', 'EN TRATAMIENTO', 'CONTROLADA', 'ANULADA')), fecha_control date, observaciones text, motivo_anulacion text,
  unique (localidad_id, numero), check (enfermas <= revisadas and eliminadas <= enfermas));

-- Invernaderos, macrotúneles, casas malla y viveros, con su microclima y las fases para las que sirven.
create table if not exists public.cul_invernaderos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo text not null, nombre text not null, finca_id bigint not null references public.cul_fincas(id), tipo text not null default 'INVERNADERO' check (tipo in ('VIVERO', 'INVERNADERO', 'MACROTÚNEL', 'CASA MALLA')),
  largo_m numeric(8,2) check (largo_m > 0), ancho_m numeric(8,2) check (ancho_m > 0), alto_m numeric(6,2) check (alto_m > 0), area_m2 numeric(12,2) not null check (area_m2 > 0), camas integer not null default 0 check (camas >= 0), capacidad integer not null check (capacidad > 0),
  etapas integer[] not null default '{3,4,5,6,7}' check (cardinality(etapas) > 0), dia_min numeric(5,1) not null default 25, dia_max numeric(5,1) not null default 30, noche_min numeric(5,1) not null default 15, noche_max numeric(5,1) not null default 18, hum_min numeric(5,1) not null default 60, hum_max numeric(5,1) not null default 70,
  cubierta text, ventilacion text, responsable text, observaciones text, estado text not null default 'EN SERVICIO' check (estado in ('EN SERVICIO', 'EN MANTENIMIENTO', 'FUERA DE SERVICIO')), es_ejemplo boolean not null default false,
  unique (localidad_id, codigo), check (dia_max >= dia_min and noche_max >= noche_min and hum_max >= hum_min));
-- El tipo sale de un catálogo propio de la empresa: propone las fases, las plantas por m² y el microclima.
alter table public.cul_invernaderos drop constraint if exists cul_invernaderos_tipo_check;
create table if not exists public.cul_invernadero_tipos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo integer not null, nombre text not null, descripcion text, dibujo text not null default 'invernadero' check (dibujo in ('bandeja', 'invernadero', 'malla')), etapas integer[] not null default '{3,4,5,6,7}' check (cardinality(etapas) > 0), plantas_m2 numeric(8,2) not null default 2.5 check (plantas_m2 > 0),
  dia_min numeric(5,1) not null default 25, dia_max numeric(5,1) not null default 30, noche_min numeric(5,1) not null default 15, noche_max numeric(5,1) not null default 18, hum_min numeric(5,1) not null default 60, hum_max numeric(5,1) not null default 70, cubierta text, ventilacion text, activo boolean not null default true,
  unique (localidad_id, codigo), unique (localidad_id, nombre), check (dia_max >= dia_min and noche_max >= noche_min and hum_max >= hum_min));
-- Dónde se guarda cada etapa: invernadero principal de sus plantas, bodega de sus materiales y bodega de su fruta. Los demás invernaderos que la reciben están en cul_invernaderos.etapas.
create table if not exists public.cul_etapa_lugares (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id), etapa integer not null check (etapa between 1 and 8),
  invernadero_id bigint references public.cul_invernaderos(id) on delete set null, bodega_id bigint references public.cul_bodegas(id) on delete set null, bodega_fruta_id bigint references public.cul_bodegas(id) on delete set null, observaciones text, unique (localidad_id, etapa));
create index if not exists cul_invernadero_tipos_org_idx on public.cul_invernadero_tipos (organizacion_id);
create index if not exists cul_etapa_lugares_org_idx on public.cul_etapa_lugares (organizacion_id);
create index if not exists cul_etapa_lugares_inv_idx on public.cul_etapa_lugares (invernadero_id);
create index if not exists cul_etapa_lugares_bod_idx on public.cul_etapa_lugares (bodega_id);
create index if not exists cul_etapa_lugares_fruta_idx on public.cul_etapa_lugares (bodega_fruta_id);
-- División del espacio: área interna (nave de cultivo) y área externa (perímetro y apoyo).
create table if not exists public.cul_invernadero_areas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id), invernadero_id bigint not null references public.cul_invernaderos(id) on delete cascade,
  zona text not null check (zona in ('INTERNA', 'EXTERNA')), nombre text not null, funcion text not null, cantidad numeric(12,2) check (cantidad >= 0), unidad text, estado text not null default 'POR INSTALAR' check (estado in ('EN USO', 'POR INSTALAR', 'REPARAR')), nota text, orden integer not null default 0, unique (invernadero_id, zona, nombre));
-- Dónde están las plantas de cada lote. Una fila abierta (sin salida) es la ubicación actual.
create table if not exists public.cul_ubicaciones (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id), lote_id bigint not null references public.cul_lotes(id) on delete cascade, invernadero_id bigint not null references public.cul_invernaderos(id) on delete cascade,
  etapa integer not null check (etapa between 1 and 8), plantas integer not null check (plantas > 0), camas text, fecha_entrada date not null, fecha_salida date, motivo_salida text, origen_id bigint references public.cul_ubicaciones(id) on delete set null, responsable text, observaciones text,
  estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADA')), motivo_anulacion text, check (fecha_salida is null or fecha_salida >= fecha_entrada));
create index if not exists cul_invernaderos_org_idx on public.cul_invernaderos (organizacion_id);
create index if not exists cul_invernaderos_finca_idx on public.cul_invernaderos (finca_id);
create index if not exists cul_invernadero_areas_org_idx on public.cul_invernadero_areas (organizacion_id);
create index if not exists cul_invernadero_areas_loc_idx on public.cul_invernadero_areas (localidad_id);
create index if not exists cul_ubicaciones_org_idx on public.cul_ubicaciones (organizacion_id);
create index if not exists cul_ubicaciones_loc_idx on public.cul_ubicaciones (localidad_id, fecha_entrada);
create index if not exists cul_ubicaciones_lote_idx on public.cul_ubicaciones (lote_id);
create index if not exists cul_ubicaciones_invernadero_idx on public.cul_ubicaciones (invernadero_id);
create index if not exists cul_ubicaciones_origen_idx on public.cul_ubicaciones (origen_id);

alter table public.cul_fotos add column if not exists invernadero_id bigint references public.cul_invernaderos(id) on delete cascade;
create index if not exists cul_fotos_invernadero_idx on public.cul_fotos (invernadero_id);
alter table public.cul_fotos add column if not exists plaga_id bigint references public.cul_plagas(id) on delete cascade, add column if not exists muestra_base_id bigint references public.cul_muestras_base(id) on delete cascade,
  add column if not exists muestra_id bigint references public.cul_muestras(id) on delete set null, add column if not exists caso_id bigint references public.cul_casos(id) on delete set null, add column if not exists clase text, add column if not exists fecha date, add column if not exists nota text;
alter table public.cul_fotos drop constraint if exists cul_fotos_de_check;
-- De catálogo (un producto, tipo, variedad, enfermedad, muestra o fase) o de un lote en una de sus fases.
alter table public.cul_fotos add constraint cul_fotos_de_check check (case when lote_id is null then num_nonnulls(insumo_id, tipo_id, variedad_id, plaga_id, muestra_base_id, invernadero_id, etapa) = 1 and muestra_id is null and caso_id is null else etapa is not null and num_nonnulls(insumo_id, tipo_id, variedad_id, plaga_id, muestra_base_id, invernadero_id) = 0 end);
alter table public.cul_fotos drop constraint if exists cul_fotos_clase_check;
alter table public.cul_fotos add constraint cul_fotos_clase_check check (clase in ('PLANTAS', 'TERRENO', 'LABORES', 'RIEGO Y FERTILIZACIÓN', 'CLIMA Y ESTRUCTURAS', 'PLAGAS Y ENFERMEDADES', 'MUESTRAS', 'CALIDAD Y SANITIZACIÓN', 'COSECHA', 'EMPAQUE Y EMBARQUE', 'OTRO'));

create index if not exists cul_fotos_lote_idx on public.cul_fotos (lote_id, etapa);
create index if not exists cul_fotos_plaga_idx on public.cul_fotos (plaga_id);
create index if not exists cul_fotos_muestra_base_idx on public.cul_fotos (muestra_base_id);
create index if not exists cul_fotos_muestra_idx on public.cul_fotos (muestra_id);
create index if not exists cul_fotos_caso_idx on public.cul_fotos (caso_id);
create index if not exists cul_muestras_base_org_idx on public.cul_muestras_base (organizacion_id);
create index if not exists cul_muestras_org_idx on public.cul_muestras (organizacion_id);
create index if not exists cul_muestras_loc_idx on public.cul_muestras (localidad_id, fecha);
create index if not exists cul_muestras_lote_idx on public.cul_muestras (lote_id);
create index if not exists cul_muestras_muestra_base_idx on public.cul_muestras (muestra_base_id);
create index if not exists cul_casos_org_idx on public.cul_casos (organizacion_id);
create index if not exists cul_casos_loc_idx on public.cul_casos (localidad_id, fecha);
create index if not exists cul_casos_lote_idx on public.cul_casos (lote_id);
create index if not exists cul_casos_plaga_idx on public.cul_casos (plaga_id);
create index if not exists cul_casos_muestra_idx on public.cul_casos (muestra_id);

do $$
declare t text; c text; v_ed constant text := 'organizacion_id = any ((select public.cul_editables())::bigint[])';
begin
  foreach t in array array['cul_muestras_base', 'cul_muestras', 'cul_casos', 'cul_invernaderos', 'cul_invernadero_areas', 'cul_ubicaciones', 'cul_invernadero_tipos', 'cul_etapa_lugares'] loop
    foreach c in array array['creado_por uuid', 'creado_por_nombre text', 'creado_en timestamptz default now()', 'modificado_por uuid', 'modificado_por_nombre text', 'modificado_en timestamptz'] loop execute format('alter table public.%I add column if not exists %s', t, c); end loop;
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('drop trigger if exists %I on public.%I', t || '_a_preparar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.cul_preparar()', t || '_a_preparar', t);
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t);
    foreach c in array array['leer', 'crear', 'modificar', 'quitar'] loop execute format('drop policy if exists %I on public.%I', t || ': ' || c, t); end loop;
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.cul_organizaciones())::bigint[]))', t || ': leer', t);
    if t in ('cul_muestras_base', 'cul_invernadero_areas') then
      execute format('grant insert, update, delete on public.%I to authenticated', t);
      execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || ': crear', t, v_ed);
      execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || ': modificar', t, v_ed, v_ed);
      execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || ': quitar', t, v_ed);
    end if;
  end loop;
end $$;

-- ---------- 2. Fotografías ----------
-- La primera fotografía de cada cosa, o de cada fase de un lote, es la principal.
create or replace function public.cul_foto_hermanas_int(x public.cul_fotos) returns setof bigint language sql stable security definer set search_path = '' as $f$
  select f.id from public.cul_fotos f where f.localidad_id = x.localidad_id and f.insumo_id is not distinct from x.insumo_id and f.tipo_id is not distinct from x.tipo_id and f.variedad_id is not distinct from x.variedad_id
    and f.plaga_id is not distinct from x.plaga_id and f.muestra_base_id is not distinct from x.muestra_base_id and f.invernadero_id is not distinct from x.invernadero_id and f.lote_id is not distinct from x.lote_id and f.etapa is not distinct from x.etapa;
$f$;
create or replace function public.cul_foto_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); x public.cul_fotos; v_lote bigint := (p->>'lote_id')::bigint; v_et integer := (p->>'etapa')::integer; m public.cul_muestras; c public.cul_casos;
begin
  perform public.cul_exige(v_org);
  if p->>'ruta' not like v_org || '/' || p_loc || '/%' or not exists (select 1 from storage.objects where bucket_id = 'cultivo-fotos' and name = p->>'ruta') then raise exception 'La fotografía no se subió.'; end if;
  if (p->>'muestra_id') is not null then select * into m from public.cul_muestras where id = (p->>'muestra_id')::bigint and localidad_id = p_loc; if m.id is null then raise exception 'La muestra no existe.'; end if; v_lote := m.lote_id; v_et := m.etapa; end if;
  if (p->>'caso_id') is not null then select * into c from public.cul_casos where id = (p->>'caso_id')::bigint and localidad_id = p_loc; if c.id is null then raise exception 'El registro de enfermedad no existe.'; end if; v_lote := c.lote_id; v_et := c.etapa; end if;
  if v_lote is not null and not exists (select 1 from public.cul_lotes where id = v_lote and localidad_id = p_loc and estado <> 'ANULADO') then raise exception 'El lote no existe.'; end if;
  if v_lote is not null and v_et is null then raise exception 'Elige la fase de la fotografía.'; end if;
  if (p->>'invernadero_id') is not null and not exists (select 1 from public.cul_invernaderos where id = (p->>'invernadero_id')::bigint and localidad_id = p_loc) then raise exception 'El invernadero no existe.'; end if;
  insert into public.cul_fotos (organizacion_id, localidad_id, insumo_id, tipo_id, variedad_id, plaga_id, muestra_base_id, invernadero_id, lote_id, etapa, muestra_id, caso_id, ruta, titulo, clase, fecha, nota)
  values (v_org, p_loc, (p->>'insumo_id')::bigint, (p->>'tipo_id')::bigint, (p->>'variedad_id')::bigint, (p->>'plaga_id')::bigint, (p->>'muestra_base_id')::bigint, (p->>'invernadero_id')::bigint, v_lote, v_et, m.id, c.id, p->>'ruta', nullif(upper(trim(p->>'titulo')), ''),
    case when v_lote is not null then coalesce(nullif(p->>'clase', ''), case when c.id is not null then 'PLAGAS Y ENFERMEDADES' when m.id is not null then 'MUESTRAS' else 'PLANTAS' end) end, case when v_lote is not null then public.cul_fecha(coalesce((p->>'fecha')::date, public.cul_hoy())) end, nullif(left(trim(p->>'nota'), 300), '')) returning * into x;
  if not exists (select 1 from public.cul_fotos f where f.id in (select public.cul_foto_hermanas_int(x)) and f.principal) then update public.cul_fotos set principal = true where id = x.id; end if;
  return x.id;
end;
$f$;
create or replace function public.cul_foto_principal(p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare x public.cul_fotos;
begin
  select * into x from public.cul_fotos where id = p_id; perform public.cul_exige(x.organizacion_id);
  update public.cul_fotos set principal = (id = x.id) where id in (select public.cul_foto_hermanas_int(x)) and principal is distinct from (id = x.id);
end;
$f$;
-- Corrige el proceso, la fecha y la nota de una fotografía de un lote.
create or replace function public.cul_foto_editar(p_id bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare x public.cul_fotos;
begin
  select * into x from public.cul_fotos where id = p_id; perform public.cul_exige(x.organizacion_id);
  if x.lote_id is null then raise exception 'Solo se corrigen los datos de las fotografías de un lote.'; end if;
  update public.cul_fotos set clase = coalesce(nullif(p->>'clase', ''), clase), fecha = public.cul_fecha((p->>'fecha')::date), nota = nullif(left(trim(p->>'nota'), 300), '') where id = x.id;
end;
$f$;
-- Quita el registro y devuelve la ruta, para que la pantalla borre el archivo.
create or replace function public.cul_foto_quitar(p_id bigint) returns text language plpgsql security definer set search_path = '' as $f$
declare x public.cul_fotos;
begin
  select * into x from public.cul_fotos where id = p_id; perform public.cul_exige(x.organizacion_id); delete from public.cul_fotos where id = x.id;
  if x.principal then update public.cul_fotos set principal = true where id = (select min(h) from public.cul_foto_hermanas_int(x) h); end if;
  return x.ruta;
end;
$f$;

-- ---------- 3. Muestras y plantas enfermas ----------
create or replace function public.cul_lote_activo_int(p_id bigint) returns public.cul_lotes language plpgsql stable security definer set search_path = '' as $f$
declare l public.cul_lotes;
begin
  select * into l from public.cul_lotes where id = p_id; if l.id is null then raise exception 'Elige el lote.'; end if; perform public.cul_exige(l.organizacion_id);
  if l.estado <> 'ACTIVO' then raise exception 'El lote está cerrado o anulado.'; end if; return l;
end;
$f$;
create or replace function public.cul_muestra_guardar(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare x public.cul_muestras; l public.cul_lotes; b public.cul_muestras_base; f date; v_est text; v_res text := nullif(p->>'resultado', '');
begin
  if (p->>'id') is not null then select * into x from public.cul_muestras where id = (p->>'id')::bigint; perform public.cul_exige(x.organizacion_id); if x.estado = 'ANULADA' then raise exception 'La muestra está anulada.'; end if; end if;
  l := public.cul_lote_activo_int(coalesce(x.lote_id, (p->>'lote_id')::bigint)); f := public.cul_fecha((p->>'fecha')::date); if f < l.fecha_siembra then raise exception 'La fecha es anterior a la siembra del lote.'; end if;
  select * into b from public.cul_muestras_base where id = (p->>'muestra_base_id')::bigint and localidad_id = l.localidad_id;
  if coalesce((p->>'cantidad')::integer, 0) <= 0 then raise exception 'Escribe cuántas unidades se revisaron.'; end if;
  if nullif(trim(coalesce(p->>'nombre', b.nombre)), '') is null then raise exception 'Escribe qué muestra se tomó.'; end if;
  if v_res is not null and (p->>'fecha_resultado')::date < f then raise exception 'El resultado no puede ser anterior a la muestra.'; end if;
  v_est := case when v_res is not null then 'CON RESULTADO' when nullif(trim(p->>'laboratorio'), '') is not null then 'EN LABORATORIO' else 'TOMADA' end;
  if x.id is null then
    perform pg_advisory_xact_lock(hashtextextended('cul_muestras' || l.localidad_id, 0));
    insert into public.cul_muestras (organizacion_id, localidad_id, numero, lote_id, etapa, nombre, fecha, cantidad) values (l.organizacion_id, l.localidad_id, (select coalesce(max(numero), 0) + 1 from public.cul_muestras where localidad_id = l.localidad_id), l.id, public.cul_etapa_de(l.id, f), 'MUESTRA', f, 1) returning * into x;
  end if;
  update public.cul_muestras set etapa = public.cul_etapa_de(l.id, f), muestra_base_id = b.id, nombre = upper(trim(coalesce(nullif(p->>'nombre', ''), b.nombre))), material = upper(nullif(trim(coalesce(p->>'material', b.material)), '')), fecha = f, cantidad = (p->>'cantidad')::integer, unidad = upper(coalesce(nullif(trim(p->>'unidad'), ''), b.unidad, 'PLANTAS')),
    lugar = upper(nullif(trim(p->>'lugar'), '')), responsable = upper(nullif(trim(p->>'responsable'), '')), laboratorio = upper(nullif(trim(p->>'laboratorio'), '')), documento = upper(nullif(trim(p->>'documento'), '')), estado = v_est, resultado = v_res,
    fecha_resultado = case when v_res is not null then public.cul_fecha(coalesce((p->>'fecha_resultado')::date, f)) end, observaciones = nullif(trim(p->>'observaciones'), '') where id = x.id;
  return x.id;
end;
$f$;
-- Lo que se registra en % de plantas pasa al monitoreo, para que el tablero y los documentos de calidad lo tomen en cuenta. Si ese día ya hay un conteo propio, queda el mayor.
create or replace function public.cul_caso_conteo_int(p_lote bigint, p_plaga bigint, p_fecha date) returns void language plpgsql security definer set search_path = '' as $f$
declare v numeric; g public.cul_plagas; l public.cul_lotes;
begin
  select * into g from public.cul_plagas where id = p_plaga; select * into l from public.cul_lotes where id = p_lote; if g.unidad is distinct from '% DE PLANTAS' then return; end if;
  select max(round(100.0 * enfermas / revisadas, 2)) into v from public.cul_casos where lote_id = p_lote and plaga_id = p_plaga and fecha = p_fecha and estado <> 'ANULADA';
  delete from public.cul_monitoreos where lote_id = p_lote and plaga_id = p_plaga and fecha = p_fecha and observaciones = 'REGISTRO DE ENFERMEDAD';
  if v is not null then insert into public.cul_monitoreos (organizacion_id, localidad_id, lote_id, plaga_id, fecha, conteo, observaciones) values (l.organizacion_id, l.localidad_id, p_lote, p_plaga, p_fecha, v, 'REGISTRO DE ENFERMEDAD')
    on conflict (lote_id, plaga_id, fecha) do update set conteo = greatest(public.cul_monitoreos.conteo, excluded.conteo); end if;
end;
$f$;
create or replace function public.cul_caso_guardar(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare x public.cul_casos; v public.cul_casos; l public.cul_lotes; f date; r integer := (p->>'revisadas')::integer; e integer := coalesce((p->>'enfermas')::integer, 0); q integer := coalesce((p->>'eliminadas')::integer, 0); v_est text := coalesce(nullif(p->>'estado', ''), 'EN OBSERVACIÓN');
begin
  if (p->>'id') is not null then select * into x from public.cul_casos where id = (p->>'id')::bigint; perform public.cul_exige(x.organizacion_id); if x.estado = 'ANULADA' then raise exception 'El registro está anulado.'; end if; end if;
  l := public.cul_lote_activo_int(coalesce(x.lote_id, (p->>'lote_id')::bigint)); f := public.cul_fecha((p->>'fecha')::date); if f < l.fecha_siembra then raise exception 'La fecha es anterior a la siembra del lote.'; end if;
  if not exists (select 1 from public.cul_plagas where id = (p->>'plaga_id')::bigint and localidad_id = l.localidad_id) then raise exception 'Elige la enfermedad.'; end if;
  if coalesce(r, 0) <= 0 then raise exception 'Escribe cuántas plantas se revisaron.'; end if;
  if e <= 0 then raise exception 'Escribe cuántas plantas están enfermas.'; end if;
  if e > r then raise exception 'Las plantas enfermas no pueden ser más que las revisadas.'; end if;
  if q > e then raise exception 'Las plantas eliminadas no pueden ser más que las enfermas.'; end if;
  if r > l.plantas and l.plantas > 0 then raise exception 'El lote tiene % plantas.', l.plantas; end if;
  if v_est not in ('EN OBSERVACIÓN', 'EN TRATAMIENTO', 'CONTROLADA') then raise exception 'Elige la situación.'; end if;
  if (p->>'muestra_id') is not null and not exists (select 1 from public.cul_muestras where id = (p->>'muestra_id')::bigint and lote_id = l.id and estado <> 'ANULADA') then raise exception 'La muestra es de otro lote.'; end if;
  if v_est = 'CONTROLADA' and (p->>'fecha_control')::date < f then raise exception 'La fecha de control no puede ser anterior al registro.'; end if;
  v := x;
  if x.id is null then
    perform pg_advisory_xact_lock(hashtextextended('cul_casos' || l.localidad_id, 0));
    insert into public.cul_casos (organizacion_id, localidad_id, numero, lote_id, etapa, plaga_id, fecha, revisadas, enfermas) values (l.organizacion_id, l.localidad_id, (select coalesce(max(numero), 0) + 1 from public.cul_casos where localidad_id = l.localidad_id), l.id, public.cul_etapa_de(l.id, f), (p->>'plaga_id')::bigint, f, r, e) returning * into x;
  end if;
  update public.cul_casos set etapa = public.cul_etapa_de(l.id, f), plaga_id = (p->>'plaga_id')::bigint, muestra_id = (p->>'muestra_id')::bigint, fecha = f, revisadas = r, enfermas = e, eliminadas = q, severidad = coalesce(nullif(p->>'severidad', ''), 'LEVE'), sector = upper(nullif(trim(p->>'sector'), '')), accion = nullif(trim(p->>'accion'), ''),
    responsable = upper(nullif(trim(p->>'responsable'), '')), estado = v_est, fecha_control = case when v_est = 'CONTROLADA' then public.cul_fecha(coalesce((p->>'fecha_control')::date, public.cul_hoy())) end, observaciones = nullif(trim(p->>'observaciones'), '') where id = x.id;
  if (p->>'muestra_id') is not null then update public.cul_muestras set resultado = 'ENFERMA', estado = 'CON RESULTADO', fecha_resultado = coalesce(fecha_resultado, greatest(f, fecha)) where id = (p->>'muestra_id')::bigint and resultado is distinct from 'ENFERMA'; end if;
  if v.id is not null and (v.plaga_id, v.fecha) is distinct from ((p->>'plaga_id')::bigint, f) then perform public.cul_caso_conteo_int(l.id, v.plaga_id, v.fecha); end if;
  perform public.cul_caso_conteo_int(l.id, (p->>'plaga_id')::bigint, f);
  -- Sus fotografías siguen a la fase del registro.
  update public.cul_fotos z set etapa = c.etapa from public.cul_casos c where c.id = x.id and z.caso_id = c.id and z.etapa <> c.etapa;
  return x.id;
end;
$f$;
create or replace function public.cul_sanidad_anular(p_que text, p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.cul_casos; m public.cul_muestras;
begin
  if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  if p_que = 'MUESTRA' then
    select * into m from public.cul_muestras where id = p_id; perform public.cul_exige(m.organizacion_id); if m.estado = 'ANULADA' then raise exception 'Ya está anulado.'; end if;
    if exists (select 1 from public.cul_casos where muestra_id = m.id and estado <> 'ANULADA') then raise exception 'La muestra tiene un registro de enfermedad: anúlalo primero.'; end if;
    update public.cul_muestras set estado = 'ANULADA', motivo_anulacion = upper(trim(p_motivo)) where id = m.id;
  else
    select * into c from public.cul_casos where id = p_id; perform public.cul_exige(c.organizacion_id); if c.estado = 'ANULADA' then raise exception 'Ya está anulado.'; end if;
    perform public.cul_lote_activo_int(c.lote_id);
    update public.cul_casos set estado = 'ANULADA', motivo_anulacion = upper(trim(p_motivo)) where id = c.id; perform public.cul_caso_conteo_int(c.lote_id, c.plaga_id, c.fecha);
  end if;
end;
$f$;

-- ---------- 3b. Invernaderos y ubicación de las plantas ----------
create or replace function public.cul_invernadero_tipos_base_int(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); n integer;
begin
  -- Solo la primera vez: después la lista es de la empresa. Los tipos que ya usan sus invernaderos siempre quedan en ella.
  if not exists (select 1 from public.cul_invernadero_tipos where localidad_id = p_loc) then
    insert into public.cul_invernadero_tipos (organizacion_id, localidad_id, codigo, nombre, descripcion, dibujo, etapas, plantas_m2)
    select v_org, p_loc, c, t, d, i, e::integer[], m from (values (1, 'VIVERO', 'Bandejas y pilones hasta el trasplante', 'bandeja', '{1,2}', 100), (2, 'INVERNADERO', 'Nave cerrada con control de clima y tutoreo alto', 'invernadero', '{3,4,5,6,7}', 2.5),
      (3, 'MACROTÚNEL', 'Estructura de arcos con plástico y cortinas', 'invernadero', '{3,4,5,6,7}', 2.5), (4, 'CASA MALLA', 'Malla contra insectos, sin plástico', 'malla', '{3,4,5,6,7}', 2.5)) x(c, t, d, i, e, m);
  end if; get diagnostics n = row_count;
  insert into public.cul_invernadero_tipos (organizacion_id, localidad_id, codigo, nombre)
  select v_org, p_loc, (select max(codigo) from public.cul_invernadero_tipos where localidad_id = p_loc) + row_number() over (), t from (select distinct tipo t from public.cul_invernaderos where localidad_id = p_loc) z where not exists (select 1 from public.cul_invernadero_tipos y where y.localidad_id = p_loc and y.nombre = z.t);
  -- Cada etapa empieza con su bodega de materiales y, desde la cosecha, con la de la fruta. Se cambia en Catálogos › Invernaderos.
  insert into public.cul_etapa_lugares (organizacion_id, localidad_id, etapa, bodega_id, bodega_fruta_id)
  select v_org, p_loc, e.numero, (select b.id from public.cul_bodegas b where b.localidad_id = p_loc and b.tipo = 'PROCESO' and b.etapa = e.numero order by b.id limit 1), case when e.numero >= 7 then (select b.id from public.cul_bodegas b where b.localidad_id = p_loc and b.tipo = 'PROCESO' and b.etapa = 8 order by b.id limit 1) end
  from public.cul_etapas e where e.localidad_id = p_loc and e.numero between 1 and 8 on conflict (localidad_id, etapa) do nothing;
  return coalesce(n, 0);
end;
$f$;
create or replace function public.cul_invernadero_tipo_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); x public.cul_invernadero_tipos; v_n text := upper(nullif(trim(p->>'nombre'), '')); v_et integer[]; v_act boolean := coalesce((p->>'activo')::boolean, true); v_uso integer;
begin
  perform public.cul_exige(v_org); perform pg_advisory_xact_lock(hashtextextended('cul_invernadero_tipos' || p_loc, 0));
  if v_n is null then raise exception 'Escribe el nombre del tipo.'; end if;
  if (p->>'id') is not null then select * into x from public.cul_invernadero_tipos where id = (p->>'id')::bigint and localidad_id = p_loc; if x.id is null then raise exception 'El tipo no existe.'; end if; end if;
  if exists (select 1 from public.cul_invernadero_tipos where localidad_id = p_loc and nombre = v_n and id is distinct from x.id) then raise exception 'Ya existe el tipo %.', v_n; end if;
  v_et := (select array_agg(y::integer order by y::integer) from jsonb_array_elements_text(coalesce(p->'etapas', '[]')) y where y::integer between 1 and 8); if v_et is null then raise exception 'Elige al menos una fase.'; end if;
  if coalesce((p->>'plantas_m2')::numeric, 0) <= 0 then raise exception 'Escribe cuántas plantas caben por m².'; end if;
  if (p->>'dia_min')::numeric > (p->>'dia_max')::numeric or (p->>'noche_min')::numeric > (p->>'noche_max')::numeric or (p->>'hum_min')::numeric > (p->>'hum_max')::numeric then raise exception 'En cada rango, el mínimo no puede ser mayor que el máximo.'; end if;
  if x.id is null then insert into public.cul_invernadero_tipos (organizacion_id, localidad_id, codigo, nombre) values (v_org, p_loc, (select coalesce(max(codigo), 0) + 1 from public.cul_invernadero_tipos where localidad_id = p_loc), v_n) returning * into x;
  else
    select count(*) into v_uso from public.cul_invernaderos where localidad_id = p_loc and tipo = x.nombre; if not v_act and v_uso > 0 then raise exception 'Lo usan % invernaderos: cámbiales el tipo primero.', v_uso; end if;
    if v_n <> x.nombre then update public.cul_invernaderos set tipo = v_n where localidad_id = p_loc and tipo = x.nombre; end if;
  end if;
  update public.cul_invernadero_tipos set nombre = v_n, descripcion = nullif(trim(p->>'descripcion'), ''), dibujo = coalesce(nullif(p->>'dibujo', ''), 'invernadero'), etapas = v_et, plantas_m2 = (p->>'plantas_m2')::numeric, dia_min = coalesce((p->>'dia_min')::numeric, 25), dia_max = coalesce((p->>'dia_max')::numeric, 30), noche_min = coalesce((p->>'noche_min')::numeric, 15), noche_max = coalesce((p->>'noche_max')::numeric, 18),
    hum_min = coalesce((p->>'hum_min')::numeric, 60), hum_max = coalesce((p->>'hum_max')::numeric, 70), cubierta = upper(nullif(trim(p->>'cubierta'), '')), ventilacion = upper(nullif(trim(p->>'ventilacion'), '')), activo = v_act where id = x.id;
  return x.id;
end;
$f$;
-- Define dónde se guarda una etapa: qué invernaderos reciben sus plantas, cuál es el principal y qué bodegas llevan sus materiales y su fruta.
create or replace function public.cul_etapa_lugar_guardar(p_loc bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); n integer := (p->>'etapa')::integer; v_ids bigint[] := coalesce((select array_agg(y::bigint) from jsonb_array_elements_text(case when jsonb_typeof(p->'invernaderos') = 'array' then p->'invernaderos' else '[]' end) y), '{}'); v_pri bigint := nullif(p->>'invernadero_id', '')::bigint; i record; b bigint;
begin
  perform public.cul_exige(v_org); if n is null or not exists (select 1 from public.cul_etapas where localidad_id = p_loc and numero = n) then raise exception 'Elige la etapa.'; end if;
  if exists (select 1 from unnest(v_ids) y where not exists (select 1 from public.cul_invernaderos where id = y and localidad_id = p_loc)) then raise exception 'El invernadero no existe.'; end if;
  if v_pri is not null and not (v_pri = any (v_ids)) then raise exception 'El invernadero principal debe estar entre los que reciben la etapa.'; end if;
  foreach b in array array[nullif(p->>'bodega_id', '')::bigint, nullif(p->>'bodega_fruta_id', '')::bigint] loop if b is not null and not exists (select 1 from public.cul_bodegas where id = b and localidad_id = p_loc and activo) then raise exception 'La bodega no existe o está inactiva.'; end if; end loop;
  for i in select * from public.cul_invernaderos where localidad_id = p_loc and (n = any (etapas)) <> (id = any (v_ids)) for update loop
    if i.id = any (v_ids) then update public.cul_invernaderos set etapas = (select array_agg(y order by y) from unnest(i.etapas || n) y) where id = i.id;
    else
      if cardinality(i.etapas) = 1 then raise exception '% se quedaría sin etapas: asígnale otra primero.', i.nombre; end if;
      if exists (select 1 from public.cul_ubicaciones u where u.invernadero_id = i.id and u.estado = 'VIGENTE' and u.fecha_salida is null and public.cul_etapa_de(u.lote_id, public.cul_hoy()) = n) then raise exception '% tiene plantas en esa etapa: muévelas primero.', i.nombre; end if;
      update public.cul_invernaderos set etapas = array_remove(i.etapas, n) where id = i.id;
    end if;
  end loop;
  insert into public.cul_etapa_lugares (organizacion_id, localidad_id, etapa) values (v_org, p_loc, n) on conflict (localidad_id, etapa) do nothing;
  update public.cul_etapa_lugares set invernadero_id = v_pri, bodega_id = nullif(p->>'bodega_id', '')::bigint, bodega_fruta_id = nullif(p->>'bodega_fruta_id', '')::bigint, observaciones = nullif(trim(p->>'observaciones'), '') where localidad_id = p_loc and etapa = n;
end;
$f$;
create or replace function public.cul_invernadero_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); x public.cul_invernaderos; n public.cul_invernaderos; v_uso integer; v_et integer[]; v_mal text;
begin
  perform public.cul_exige(v_org);
  if (p->>'id') is not null then select * into x from public.cul_invernaderos where id = (p->>'id')::bigint and localidad_id = p_loc; if x.id is null then raise exception 'El invernadero no existe.'; end if; end if;
  if nullif(trim(p->>'nombre'), '') is null then raise exception 'Escribe el nombre del invernadero.'; end if;
  if not exists (select 1 from public.cul_fincas where id = (p->>'finca_id')::bigint and localidad_id = p_loc) then raise exception 'Elige la finca.'; end if;
  v_et := (select array_agg(y::integer order by y::integer) from jsonb_array_elements_text(coalesce(p->'etapas', '[]')) y where y::integer between 1 and 8); if v_et is null then raise exception 'Elige al menos una fase.'; end if;
  perform public.cul_invernadero_tipos_base_int(p_loc); if not exists (select 1 from public.cul_invernadero_tipos where localidad_id = p_loc and nombre = coalesce(nullif(p->>'tipo', ''), 'INVERNADERO') and (activo or nombre = x.tipo)) then raise exception 'Elige el tipo de invernadero.'; end if;
  n := jsonb_populate_record(x, p); n.area_m2 := coalesce(nullif(n.area_m2, 0), round(n.largo_m * n.ancho_m, 2));
  if coalesce(n.area_m2, 0) <= 0 then raise exception 'Escribe el área, o el largo y el ancho.'; end if; if coalesce(n.capacidad, 0) <= 0 then raise exception 'Escribe cuántas plantas caben.'; end if;
  if n.dia_min > n.dia_max or n.noche_min > n.noche_max or n.hum_min > n.hum_max then raise exception 'En cada rango, el mínimo no puede ser mayor que el máximo.'; end if;
  if x.id is not null then
    select coalesce(sum(plantas), 0) into v_uso from public.cul_ubicaciones where invernadero_id = x.id and estado = 'VIGENTE' and fecha_salida is null;
    if n.capacidad < v_uso then raise exception 'Hay % plantas adentro: la capacidad no puede ser menor.', v_uso; end if;
    if v_uso > 0 and coalesce(p->>'estado', 'EN SERVICIO') = 'FUERA DE SERVICIO' then raise exception 'Hay % plantas adentro: muévelas primero.', v_uso; end if;
  else
    perform pg_advisory_xact_lock(hashtextextended('cul_invernaderos' || p_loc, 0));
    insert into public.cul_invernaderos (organizacion_id, localidad_id, codigo, nombre, finca_id, area_m2, capacidad) values (v_org, p_loc, 'INV-' || lpad((select coalesce(max(substring(codigo from '^INV-([0-9]+)$')::integer), 0) + 1 from public.cul_invernaderos where localidad_id = p_loc)::text, 2, '0'), 'NUEVO', (p->>'finca_id')::bigint, 1, 1) returning * into x;
    -- Las dos áreas con su equipo de partida; se marca lo que ya está en uso.
    insert into public.cul_invernadero_areas (organizacion_id, localidad_id, invernadero_id, orden, zona, nombre, funcion)
    select v_org, p_loc, x.id, row_number() over (), z, a, f from (values ('INTERNA', 'CAMAS DE SIEMBRA O SUSTRATO', 'DESARROLLO DE LA PLANTA'), ('INTERNA', 'CINTAS DE RIEGO', 'NUTRICIÓN Y RIEGO'), ('INTERNA', 'ACOLCHADO', 'DESARROLLO DE LA PLANTA'), ('INTERNA', 'TUTOREO', 'DESARROLLO DE LA PLANTA'), ('INTERNA', 'SENSORES', 'CONTROL DE CLIMA'),
      ('EXTERNA', 'CABEZAL DE RIEGO', 'NUTRICIÓN Y RIEGO'), ('EXTERNA', 'RESERVORIO DE AGUA', 'NUTRICIÓN Y RIEGO'), ('EXTERNA', 'BODEGA DE INSUMOS', 'LOGÍSTICA'), ('EXTERNA', 'ÁREA DE EMPAQUE', 'ACOPIO Y COMERCIALIZACIÓN'), ('EXTERNA', 'FOSA DE DESECHOS', 'BIOSEGURIDAD'), ('EXTERNA', 'BARRERA CONTRA INSECTOS', 'BIOSEGURIDAD')) t(z, a, f);
  end if;
  update public.cul_invernaderos set nombre = upper(trim(p->>'nombre')), finca_id = (p->>'finca_id')::bigint, tipo = coalesce(nullif(p->>'tipo', ''), 'INVERNADERO'), largo_m = n.largo_m, ancho_m = n.ancho_m, alto_m = n.alto_m, area_m2 = n.area_m2, camas = coalesce(n.camas, 0), capacidad = n.capacidad, etapas = v_et,
    dia_min = coalesce(n.dia_min, 25), dia_max = coalesce(n.dia_max, 30), noche_min = coalesce(n.noche_min, 15), noche_max = coalesce(n.noche_max, 18), hum_min = coalesce(n.hum_min, 60), hum_max = coalesce(n.hum_max, 70), cubierta = upper(nullif(trim(p->>'cubierta'), '')), ventilacion = upper(nullif(trim(p->>'ventilacion'), '')),
    responsable = upper(nullif(trim(p->>'responsable'), '')), observaciones = nullif(trim(p->>'observaciones'), ''), estado = coalesce(nullif(p->>'estado', ''), 'EN SERVICIO') where id = x.id;
  return x.id;
end;
$f$;
-- Ubica plantas de un lote en un invernadero, o las mueve desde otro (origen_id). Solo entra lo que cabe y en la fase que corresponde.
create or replace function public.cul_ubicar(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare l public.cul_lotes; i public.cul_invernaderos; o public.cul_ubicaciones; f date := public.cul_fecha((p->>'fecha')::date); n integer := (p->>'plantas')::integer; v_et integer; v_uso integer; v_ub integer; v_id bigint;
begin
  if (p->>'origen_id') is not null then select * into o from public.cul_ubicaciones where id = (p->>'origen_id')::bigint; if o.id is null or o.estado <> 'VIGENTE' or o.fecha_salida is not null then raise exception 'Esas plantas ya no están ahí: actualiza la pantalla.'; end if; end if;
  l := public.cul_lote_activo_int(coalesce(o.lote_id, (p->>'lote_id')::bigint)); perform 1 from public.cul_lotes where id = l.id for update;
  select * into i from public.cul_invernaderos where id = (p->>'invernadero_id')::bigint and localidad_id = l.localidad_id for update; if i.id is null then raise exception 'Elige el invernadero.'; end if;
  if i.estado <> 'EN SERVICIO' then raise exception '% no está en servicio.', i.nombre; end if;
  if coalesce(n, 0) <= 0 then raise exception 'Escribe cuántas plantas entran.'; end if; if f < l.fecha_siembra then raise exception 'La fecha es anterior a la siembra del lote.'; end if;
  v_et := public.cul_etapa_de(l.id, f);
  if not (v_et = any (i.etapas) or v_et + 1 = any (i.etapas)) then raise exception '% no es para la fase de % en que está el lote.', i.nombre, (select lower(corto) from public.cul_etapas where localidad_id = l.localidad_id and numero = v_et); end if;
  if o.id is not null then
    if o.invernadero_id = i.id and coalesce(upper(trim(p->>'camas')), '') = coalesce(o.camas, '') then raise exception 'Las plantas ya están en ese invernadero.'; end if;
    if n > o.plantas then raise exception 'Ahí solo hay % plantas.', o.plantas; end if; if f < o.fecha_entrada then raise exception 'La fecha es anterior a su entrada.'; end if;
  else
    -- Cuentan las que están adentro y las que se retiraron: esas ya no se vuelven a ubicar.
    select coalesce(sum(u.plantas), 0) into v_ub from public.cul_ubicaciones u where u.lote_id = l.id and u.estado = 'VIGENTE' and (u.fecha_salida is null or not exists (select 1 from public.cul_ubicaciones y where y.origen_id = u.id and y.estado = 'VIGENTE'));
    if v_ub + n > l.plantas then raise exception 'Al lote le quedan % plantas por ubicar.', greatest(0, l.plantas - v_ub); end if;
  end if;
  select coalesce(sum(plantas), 0) into v_uso from public.cul_ubicaciones where invernadero_id = i.id and estado = 'VIGENTE' and fecha_salida is null; if o.invernadero_id = i.id then v_uso := v_uso - n; end if;
  if v_uso + n > i.capacidad then raise exception 'En % caben % plantas más.', i.nombre, greatest(0, i.capacidad - v_uso); end if;
  if o.id is not null then
    -- Si solo se mueve una parte, el resto sigue donde estaba con su misma fecha de entrada.
    if n < o.plantas then insert into public.cul_ubicaciones (organizacion_id, localidad_id, lote_id, invernadero_id, etapa, plantas, camas, fecha_entrada, origen_id, responsable, observaciones) values (o.organizacion_id, o.localidad_id, o.lote_id, o.invernadero_id, o.etapa, o.plantas - n, o.camas, o.fecha_entrada, o.origen_id, o.responsable, o.observaciones); end if;
    update public.cul_ubicaciones set plantas = n, fecha_salida = f, motivo_salida = 'PASA A ' || i.nombre where id = o.id;
  end if;
  insert into public.cul_ubicaciones (organizacion_id, localidad_id, lote_id, invernadero_id, etapa, plantas, camas, fecha_entrada, origen_id, responsable, observaciones)
  values (l.organizacion_id, l.localidad_id, l.id, i.id, v_et, n, upper(nullif(trim(p->>'camas'), '')), f, o.id, upper(nullif(trim(p->>'responsable'), '')), nullif(trim(p->>'observaciones'), '')) returning id into v_id;
  return v_id;
end;
$f$;
create or replace function public.cul_ubicacion_retirar(p_id bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare o public.cul_ubicaciones; f date := public.cul_fecha((p->>'fecha')::date); n integer;
begin
  select * into o from public.cul_ubicaciones where id = p_id for update; perform public.cul_exige(o.organizacion_id); if o.estado <> 'VIGENTE' or o.fecha_salida is not null then raise exception 'Esas plantas ya no están ahí: actualiza la pantalla.'; end if;
  n := coalesce((p->>'plantas')::integer, o.plantas); if n <= 0 then raise exception 'Escribe cuántas plantas salen.'; end if; if n > o.plantas then raise exception 'Ahí solo hay % plantas.', o.plantas; end if; if f < o.fecha_entrada then raise exception 'La fecha es anterior a su entrada.'; end if;
  if nullif(trim(p->>'motivo'), '') is null then raise exception 'Escribe el motivo.'; end if;
  if n < o.plantas then insert into public.cul_ubicaciones (organizacion_id, localidad_id, lote_id, invernadero_id, etapa, plantas, camas, fecha_entrada, origen_id, responsable, observaciones) values (o.organizacion_id, o.localidad_id, o.lote_id, o.invernadero_id, o.etapa, o.plantas - n, o.camas, o.fecha_entrada, o.origen_id, o.responsable, o.observaciones); end if;
  update public.cul_ubicaciones set plantas = n, fecha_salida = f, motivo_salida = upper(trim(p->>'motivo')) where id = o.id;
end;
$f$;
-- Anula la última ubicación. Si las plantas venían de otro invernadero, vuelven a él.
create or replace function public.cul_ubicacion_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare u public.cul_ubicaciones; o public.cul_ubicaciones; i public.cul_invernaderos; v_uso integer;
begin
  select * into u from public.cul_ubicaciones where id = p_id for update; perform public.cul_exige(u.organizacion_id); if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  if u.estado = 'ANULADA' then raise exception 'Ya está anulado.'; end if; perform public.cul_lote_activo_int(u.lote_id);
  if u.fecha_salida is not null then
    if exists (select 1 from public.cul_ubicaciones where origen_id = u.id and estado = 'VIGENTE') then raise exception 'Las plantas ya salieron de ahí: anula primero el movimiento siguiente.'; end if;
    -- Se habían retirado: se deshace el retiro y vuelven a su lugar.
    select * into i from public.cul_invernaderos where id = u.invernadero_id for update; select coalesce(sum(plantas), 0) into v_uso from public.cul_ubicaciones where invernadero_id = i.id and estado = 'VIGENTE' and fecha_salida is null;
    if v_uso + u.plantas > i.capacidad then raise exception 'En % caben % plantas más.', i.nombre, greatest(0, i.capacidad - v_uso); end if;
    update public.cul_ubicaciones set fecha_salida = null, motivo_salida = null where id = u.id; return;
  end if;
  select * into o from public.cul_ubicaciones where id = u.origen_id;
  if o.id is not null then
    if o.plantas <> u.plantas or o.fecha_salida is null then raise exception 'Parte de esas plantas ya se movió: usa Mover para regresarlas.'; end if;
    select * into i from public.cul_invernaderos where id = o.invernadero_id for update; select coalesce(sum(plantas), 0) into v_uso from public.cul_ubicaciones where invernadero_id = i.id and estado = 'VIGENTE' and fecha_salida is null and id <> u.id;
    if v_uso + o.plantas > i.capacidad then raise exception 'En % caben % plantas más.', i.nombre, greatest(0, i.capacidad - v_uso); end if;
    update public.cul_ubicaciones set fecha_salida = null, motivo_salida = null where id = o.id;
  end if;
  update public.cul_ubicaciones set estado = 'ANULADA', motivo_anulacion = upper(trim(p_motivo)) where id = u.id;
end;
$f$;
-- Al cerrar o anular un lote, sus plantas dejan libre el invernadero.
create or replace function public.cul_lote_libera_int() returns trigger language plpgsql security definer set search_path = '' as $f$
begin
  update public.cul_ubicaciones set fecha_salida = greatest(fecha_entrada, coalesce(new.fecha_cierre, public.cul_hoy())), motivo_salida = case new.estado when 'CERRADO' then 'CIERRE DEL LOTE' else 'LOTE ANULADO' end where lote_id = new.id and estado = 'VIGENTE' and fecha_salida is null; return null;
end;
$f$;
drop trigger if exists cul_lotes_z_libera on public.cul_lotes;
create trigger cul_lotes_z_libera after update of estado on public.cul_lotes for each row when (new.estado <> 'ACTIVO' and old.estado = 'ACTIVO') execute function public.cul_lote_libera_int();

-- ---------- 4. Catálogos de partida ----------
-- Guía general para reconocerlas en el campo. Los límites y los manejos se ajustan con el agrónomo.
create or replace function public.cul_enfermedades_base_int(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); n integer := 0; k integer; x record; v_cod integer;
begin
  perform public.cul_invernadero_tipos_base_int(p_loc);
  for x in select * from (values
    ('MOSCA BLANCA', 'PLAGA', 'INSECTO', 'Bemisia tabaci', 'HOJAS', 'Insectos blancos en el envés, hojas pegajosas y con fumagina. Transmite virus.', 'Clima cálido y seco, y maleza hospedera cerca del lote.', 'Voltea hojas del tercio medio temprano por la mañana y cuenta adultos.', 'Malla antivirus, trampas amarillas, control biológico y rotación del modo de acción.', '1,3,4,5,6', 4, 'ADULTOS POR PLANTA'),
    ('TRIPS', 'PLAGA', 'INSECTO', 'Frankliniella occidentalis', 'FLORES Y HOJAS', 'Manchas plateadas con puntos negros y flores que caen. Transmite el virus del bronceado.', 'Clima seco y flores abiertas en los alrededores.', 'Sacude flores sobre una hoja blanca y cuenta.', 'Trampas azules, limpieza de maleza en flor y control biológico.', '4,5,6', 3, 'POR FLOR'),
    ('MINADOR', 'PLAGA', 'INSECTO', 'Liriomyza spp.', 'HOJAS', 'Caminos claros y sinuosos dentro de la hoja.', 'Clima cálido y uso repetido de insecticidas que eliminan a sus enemigos naturales.', 'Cuenta minas con larva viva en hojas del tercio medio.', 'Quita hojas muy dañadas y conserva los parasitoides.', '1,3,4,5', 3, 'MINAS POR HOJA'),
    ('TIZÓN TARDÍO', 'ENFERMEDAD', 'HONGO U OOMICETO', 'Phytophthora infestans', 'HOJAS, TALLO Y FRUTO', 'Manchas verde oscuro o pardas de aspecto húmedo, con moho blanco en el envés. Avanza en pocos días.', 'Noches frescas, lluvia o neblina y hojas mojadas por muchas horas.', 'Revisa las partes bajas y húmedas del lote después de lluvia o neblina.', 'Ventila, evita mojar el follaje, saca lo enfermo del lote y aplica preventivos según el clima.', '3,4,5,6,7', 1, '% DE PLANTAS'),
    ('TIZÓN TEMPRANO', 'ENFERMEDAD', 'HONGO U OOMICETO', 'Alternaria spp.', 'HOJAS, TALLO Y FRUTO', 'Manchas pardas con anillos, primero en las hojas de abajo.', 'Humedad y calor alternados, y plantas con poca nutrición.', 'Revisa las hojas bajas.', 'Quita hojas bajas, usa cobertura, rota el cultivo y nutre bien.', '4,5,6,7', 2, '% DE PLANTAS'),
    ('VIROSIS', 'ENFERMEDAD', 'VIRUS', 'Varios virus', 'PLANTA COMPLETA', 'Hojas amarillas, enrolladas o con mosaico, y planta que deja de crecer.', 'Insectos que lo transmiten y plántula infectada.', 'Marca las plantas sospechosas y envía hojas jóvenes al laboratorio para saber qué virus es.', 'No tiene cura: saca la planta, controla al insecto y usa variedades resistentes.', '1,3,4,5,6', 1, '% DE PLANTAS'),
    ('PUDRICIÓN APICAL', 'FISIOLÓGICO', 'FISIOLÓGICO', 'Falta de calcio en el fruto', 'FRUTO', 'Mancha oscura y hundida en la punta del fruto.', 'Riego irregular, sales altas y crecimiento muy rápido.', 'Revisa frutos en crecimiento de los primeros racimos.', 'Riego parejo, calcio disponible y conductividad en rango.', '6,7', 3, '% DE FRUTOS'),
    ('MAL DEL TALLUELO', 'ENFERMEDAD', 'HONGO U OOMICETO', 'Pythium spp. y Rhizoctonia solani', 'TALLO Y RAÍZ', 'La plántula se adelgaza al nivel del sustrato y se cae.', 'Sustrato muy mojado, bandejas sin desinfectar y poca ventilación.', 'Revisa bandejas completas y busca manchones de plántulas caídas.', 'Desinfecta bandejas, riega menos y ventila.', '1,3', 1, '% DE PLANTAS'),
    ('MARCHITEZ POR FUSARIUM', 'ENFERMEDAD', 'HONGO U OOMICETO', 'Fusarium oxysporum f. sp. lycopersici', 'RAÍZ Y TALLO', 'Hojas amarillas de un solo lado y tejido café dentro del tallo.', 'Suelo ácido y cálido con cultivos anteriores enfermos.', 'Corta el tallo a lo largo y busca el color café.', 'Variedades resistentes, plantas injertadas, rotación y corrección del pH.', '4,5,6,7', 1, '% DE PLANTAS'),
    ('MARCHITEZ BACTERIANA', 'ENFERMEDAD', 'BACTERIA', 'Ralstonia solanacearum', 'RAÍZ Y TALLO', 'La planta verde se marchita de golpe y el tallo cortado suelta un hilo lechoso en agua.', 'Suelo cálido y encharcado, y agua o herramientas contaminadas.', 'Pon un trozo de tallo en un vaso con agua limpia y observa si sale el hilo.', 'Saca la planta con su suelo, aísla el sector y desinfecta herramientas.', '3,4,5,6,7', 1, '% DE PLANTAS'),
    ('MANCHA BACTERIANA', 'ENFERMEDAD', 'BACTERIA', 'Xanthomonas spp.', 'HOJAS Y FRUTO', 'Puntos oscuros pequeños con borde amarillo y costras en el fruto.', 'Lluvia con viento, calor y semilla contaminada.', 'Revisa hojas nuevas y frutos verdes.', 'Semilla tratada, no trabajar con plantas mojadas y cobre según etiqueta.', '1,4,5,6', 1, '% DE PLANTAS'),
    ('CÁNCER BACTERIANO', 'ENFERMEDAD', 'BACTERIA', 'Clavibacter michiganensis', 'TALLO, HOJAS Y FRUTO', 'Borde de la hoja seco, tallo rajado y manchas en el fruto con halo claro.', 'Semilla o plántula infectada, y poda sin desinfectar.', 'Revisa después de cada poda y envía tallo al laboratorio.', 'Semilla certificada, desinfección entre plantas y eliminación de las enfermas.', '4,5,6,7', 1, '% DE PLANTAS'),
    ('OÍDIO', 'ENFERMEDAD', 'HONGO U OOMICETO', 'Leveillula taurica y Oidium spp.', 'HOJAS', 'Manchas amarillas arriba y polvo blanco en la hoja.', 'Ambiente seco con noches húmedas y follaje denso.', 'Revisa hojas maduras por los dos lados.', 'Poda para ventilar y azufre según etiqueta.', '5,6,7', 2, '% DE PLANTAS'),
    ('MOHO GRIS', 'ENFERMEDAD', 'HONGO U OOMICETO', 'Botrytis cinerea', 'FLORES, TALLO Y FRUTO', 'Moho gris sobre flores, heridas de poda y frutos.', 'Clima fresco, humedad alta y poca ventilación.', 'Revisa cortes de poda y flores viejas.', 'Poda en horas secas, ventila y retira restos.', '5,6,7,8', 2, '% DE PLANTAS'),
    ('MOHO DE LA HOJA', 'ENFERMEDAD', 'HONGO U OOMICETO', 'Passalora fulva', 'HOJAS', 'Manchas amarillas arriba y moho verde oliva abajo.', 'Invernadero o túnel con humedad alta.', 'Revisa el envés de las hojas bajas.', 'Baja la humedad, amplía la ventilación y usa variedades resistentes.', '4,5,6', 2, '% DE PLANTAS'),
    ('RIZADO AMARILLO', 'ENFERMEDAD', 'VIRUS', 'Virus del rizado amarillo del tomate (TYLCV)', 'PLANTA COMPLETA', 'Hojas pequeñas, curvas hacia arriba y amarillas en el borde. Las flores caen.', 'Mosca blanca en las primeras semanas.', 'Revisa los brotes nuevos y envía hojas jóvenes al laboratorio.', 'Malla antivirus, control de mosca blanca, eliminar plantas y variedades resistentes.', '1,3,4,5', 1, '% DE PLANTAS'),
    ('BRONCEADO DEL TOMATE', 'ENFERMEDAD', 'VIRUS', 'Virus del bronceado del tomate (TSWV)', 'HOJAS Y FRUTO', 'Hojas con tono de bronce y frutos con anillos.', 'Trips que vienen de flores y maleza.', 'Revisa hojas nuevas y frutos con anillos.', 'Control de trips, eliminar plantas y variedades resistentes.', '4,5,6', 1, '% DE PLANTAS'),
    ('MOSAICO Y RUGOSO', 'ENFERMEDAD', 'VIRUS', 'Virus del mosaico del tomate y del fruto rugoso (ToMV, ToBRFV)', 'HOJAS Y FRUTO', 'Mosaico verde claro y oscuro, hojas angostas y frutos manchados o rugosos.', 'Se pasa con las manos, la ropa y las herramientas.', 'Revisa después de podas y tutoreo. Confirma en laboratorio.', 'Lavado de manos, herramientas desinfectadas, semilla analizada y eliminación de plantas.', '1,3,4,5,6,7', 1, '% DE PLANTAS'),
    ('ANTRACNOSIS', 'ENFERMEDAD', 'HONGO U OOMICETO', 'Colletotrichum spp.', 'FRUTO', 'Manchas redondas y hundidas en el fruto maduro.', 'Fruto maduro en contacto con suelo húmedo.', 'Revisa la fruta madura en el corte.', 'Cosecha a tiempo, cobertura y tutoreo.', '7,8', 2, '% DE FRUTOS'),
    ('PUDRICIÓN BLANDA', 'ENFERMEDAD', 'BACTERIA', 'Pectobacterium spp.', 'FRUTO', 'El fruto se ablanda, suelta agua y huele mal.', 'Golpes, agua de lavado sucia y calor en el empaque.', 'Abre cajas al azar y busca frutos blandos.', 'Agua limpia con desinfectante, evitar golpes y enfriar pronto.', '7,8', 1, '% DE FRUTOS'),
    ('NEMATODO AGALLADOR', 'PLAGA', 'NEMATODO', 'Meloidogyne spp.', 'RAÍZ', 'Raíces con nudos, y plantas débiles por manchones.', 'Suelo arenoso y cálido con tomate repetido.', 'Saca plantas débiles y revisa la raíz. Envía suelo y raíz al laboratorio.', 'Rotación, materia orgánica, control biológico y variedades resistentes.', '2,3,4,5,6', 1, '% DE PLANTAS'),
    ('PARATRIOZA', 'PLAGA', 'INSECTO', 'Bactericera cockerelli', 'HOJAS', 'Hojas amarillas o moradas que se curvan. Transmite la bacteria del permanente del tomate.', 'Papa, chile o tomate viejo cerca del lote.', 'Revisa el envés de las hojas y trampas amarillas en los bordes.', 'Trampas, barreras y eliminación de residuos del cultivo anterior.', '3,4,5,6', 1, 'ADULTOS POR TRAMPA'),
    ('ARAÑA ROJA', 'PLAGA', 'ÁCARO', 'Tetranychus urticae', 'HOJAS', 'Puntos amarillos y telaraña fina en el envés.', 'Clima seco y polvo.', 'Usa lupa en el envés de hojas del borde del lote.', 'Baja el polvo, conserva ácaros depredadores y rota acaricidas.', '4,5,6,7', 5, 'POR HOJA'),
    ('ÁCARO DEL BRONCEADO', 'PLAGA', 'ÁCARO', 'Aculops lycopersici', 'TALLO Y HOJAS', 'Tallo y hojas bajas de color bronce que se secan hacia arriba.', 'Clima caliente y seco.', 'Usa lupa en el tallo bajo.', 'Azufre o acaricida según etiqueta y retiro de residuos.', '4,5,6,7', 1, '% DE PLANTAS'),
    ('GUSANO DEL FRUTO', 'PLAGA', 'INSECTO', 'Helicoverpa zea y Spodoptera spp.', 'FRUTO Y HOJAS', 'Frutos perforados cerca del cáliz y con excremento.', 'Maíz cercano y maleza.', 'Busca huevos en hojas junto a la flor y frutos perforados.', 'Trampas con feromona, Bacillus thuringiensis en larvas pequeñas y recoger fruta dañada.', '5,6,7', 1, '% DE FRUTOS'),
    ('PULGONES', 'PLAGA', 'INSECTO', 'Myzus persicae y otros', 'BROTES', 'Brotes enrollados y pegajosos. Transmite virus.', 'Brotes tiernos y exceso de nitrógeno.', 'Revisa los brotes nuevos.', 'Conserva mariquitas y crisopas, y modera el nitrógeno.', '1,3,4', 5, 'POR BROTE'),
    ('RAJADURA DEL FRUTO', 'FISIOLÓGICO', 'FISIOLÓGICO', 'Cambios bruscos de agua', 'FRUTO', 'Grietas alrededor del cáliz o a lo largo del fruto.', 'Lluvia o riego fuerte después de días secos.', 'Revisa frutos que cambian de color.', 'Riego parejo y cosecha antes de lluvias fuertes.', '6,7', 3, '% DE FRUTOS'),
    ('GOLPE DE SOL', 'FISIOLÓGICO', 'FISIOLÓGICO', 'Exceso de sol', 'FRUTO', 'Mancha blanca o amarilla del lado que recibe el sol.', 'Poda excesiva y pérdida de hojas.', 'Revisa frutos sin hojas que los cubran.', 'Poda moderada y malla sombra.', '6,7', 3, '% DE FRUTOS'),
    ('CAÍDA DE FLORES', 'FISIOLÓGICO', 'FISIOLÓGICO', 'Temperatura fuera de rango', 'FLORES', 'Flores que se secan y caen sin formar fruto.', 'Noches muy cálidas o frías, y falta de agua o boro.', 'Cuenta flores caídas por racimo.', 'Ventila o abriga, y revisa riego y boro.', '5', 10, '% DE FLORES')
  ) as t(nombre, tipo, agente, cientifico, partes, sintomas, favorece, revision, manejo, etapas, umbral, unidad) loop
    update public.cul_plagas set agente = x.agente, cientifico = coalesce(cientifico, x.cientifico), partes = coalesce(partes, x.partes), sintomas = coalesce(sintomas, x.sintomas), favorece = coalesce(favorece, x.favorece), revision = coalesce(revision, x.revision), manejo = coalesce(manejo, x.manejo),
      etapas = case when etapas = '{}' then string_to_array(x.etapas, ',')::integer[] else etapas end where localidad_id = p_loc and nombre = x.nombre and agente is null;
    if not exists (select 1 from public.cul_plagas where localidad_id = p_loc and nombre = x.nombre) then
      select coalesce(max(codigo), 0) + 1 into v_cod from public.cul_plagas where localidad_id = p_loc;
      insert into public.cul_plagas (organizacion_id, localidad_id, codigo, nombre, tipo, agente, cientifico, partes, sintomas, favorece, revision, manejo, etapas, umbral, unidad, en_conteo) values (v_org, p_loc, v_cod, x.nombre, x.tipo, x.agente, x.cientifico, x.partes, x.sintomas, x.favorece, x.revision, x.manejo, string_to_array(x.etapas, ',')::integer[], x.umbral, x.unidad, false); n := n + 1;
    end if;
  end loop;
  if not exists (select 1 from public.cul_muestras_base where localidad_id = p_loc) then
    insert into public.cul_muestras_base (organizacion_id, localidad_id, etapa, nombre, material, cantidad, unidad, cada_dias, laboratorio, instrucciones) values
      (v_org, p_loc, 1, 'REVISIÓN DE PLÁNTULAS', 'PLÁNTULA', 50, 'PLÁNTULAS', 3, false, 'Revisa bandejas de distintos lugares. Busca plántulas caídas, manchas y hojas deformes.'),
      (v_org, p_loc, 1, 'ANÁLISIS DE SUSTRATO', 'SUSTRATO', 1, 'MUESTRAS', 0, true, 'Mezcla sustrato de varias bandejas antes de sembrar: pH, sales y hongos.'),
      (v_org, p_loc, 2, 'ANÁLISIS DE SUELO', 'SUELO', 15, 'SUBMUESTRAS', 0, true, 'Camina en zigzag, toma submuestras a 20 cm, mézclalas y envía un kilo.'),
      (v_org, p_loc, 2, 'ANÁLISIS DE NEMATODOS', 'SUELO Y RAÍZ', 10, 'SUBMUESTRAS', 0, true, 'Toma suelo húmedo con raíces y consérvalo fresco hasta entregarlo.'),
      (v_org, p_loc, 3, 'REVISIÓN DEL TRASPLANTE', 'PLANTA', 50, 'PLANTAS', 3, false, 'Cuenta plantas prendidas, marchitas y cortadas al nivel del suelo.'),
      (v_org, p_loc, 4, 'REVISIÓN DE HOJAS Y TRAMPAS', 'HOJA', 50, 'PLANTAS', 7, false, 'Diez plantas en cinco puntos del lote. Mira el envés de las hojas y cuenta las trampas.'),
      (v_org, p_loc, 4, 'PLANTA SOSPECHOSA', 'PLANTA', 3, 'PLANTAS', 0, true, 'Envía plantas con síntoma reciente, con raíz y suelo, en papel y dentro de hielera.'),
      (v_org, p_loc, 5, 'REVISIÓN DE FLORES', 'FLOR', 50, 'PLANTAS', 7, false, 'Sacude flores sobre papel blanco, cuenta trips y mira el cuaje.'),
      (v_org, p_loc, 5, 'ANÁLISIS FOLIAR', 'HOJA', 30, 'HOJAS', 0, true, 'Toma la hoja madura más reciente de plantas de todo el lote.'),
      (v_org, p_loc, 6, 'REVISIÓN DE FRUTO Y FOLLAJE', 'FRUTO', 50, 'PLANTAS', 7, false, 'Mira frutos de los primeros racimos, hojas bajas y heridas de poda.'),
      (v_org, p_loc, 7, 'REVISIÓN DE FRUTO AL CORTE', 'FRUTO', 100, 'FRUTOS', 3, false, 'Toma frutos de varias cajas y anota manchas, grietas y perforaciones.'),
      (v_org, p_loc, 7, 'RESIDUOS DE PLAGUICIDAS', 'FRUTO', 1, 'MUESTRAS', 0, true, 'Envía fruta del lote antes del embarque, después de cumplir la carencia.'),
      (v_org, p_loc, 8, 'REVISIÓN DE FRUTA EMPACADA', 'FRUTO', 100, 'FRUTOS', 1, false, 'Abre cajas al azar por tarima y busca fruta blanda o con moho.');
    get diagnostics k = row_count; n := n + k;
  end if;
  return n;
end;
$f$;
do $$ declare r record; begin for r in select localidad_id from public.cul_parametros p where exists (select 1 from public.cul_etapas e where e.localidad_id = p.localidad_id) loop perform public.cul_enfermedades_base_int(r.localidad_id); end loop; end $$;

-- Datos ficticios de los lotes de ejemplo: invernaderos, ubicación, muestras y plantas enfermas. Se quitan con ellos.
create or replace function public.cul_ejemplo_apoyo_int(p_loc bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare h date := public.cul_hoy(); v_f bigint := (select id from public.cul_fincas where localidad_id = p_loc and es_ejemplo order by id desc limit 1); l record; v_viv bigint; v_i bigint; v_m bigint; n integer; e integer;
begin
  v_viv := public.cul_invernadero_guardar(p_loc, jsonb_build_object('nombre', 'VIVERO DE EJEMPLO', 'tipo', 'VIVERO', 'finca_id', v_f, 'largo_m', 40, 'ancho_m', 15, 'alto_m', 4, 'camas', 12, 'capacidad', 60000, 'etapas', '[1,2]'::jsonb, 'cubierta', 'PLÁSTICO Y MALLA ANTIVIRUS', 'ventilacion', 'LATERAL', 'responsable', 'ENCARGADO DE EJEMPLO'));
  update public.cul_invernaderos set es_ejemplo = true where id = v_viv; update public.cul_invernadero_areas set estado = 'EN USO' where invernadero_id = v_viv and nombre not in ('ACOLCHADO', 'TUTOREO');
  for l in select x.*, public.cul_etapa_de(x.id, h) et from public.cul_lotes x where x.localidad_id = p_loc and x.es_ejemplo order by x.codigo loop
    if l.et <= 2 then perform public.cul_ubicar(jsonb_build_object('lote_id', l.id, 'invernadero_id', v_viv, 'plantas', l.plantas, 'camas', 'MESAS 1 A 6', 'fecha', greatest(l.fecha_siembra, h - 20)));
    elsif l.sistema <> 'CAMPO ABIERTO' and l.codigo <> 'EJ-06' then
      v_i := public.cul_invernadero_guardar(p_loc, jsonb_build_object('nombre', case l.sistema when 'INVERNADERO' then 'NAVE ' else 'MACROTÚNEL ' end || right(l.codigo, 2) || ' DE EJEMPLO', 'tipo', l.sistema, 'finca_id', v_f, 'area_m2', l.area_m2, 'camas', round(l.area_m2 / 100), 'capacidad', round(l.plantas * 1.15), 'etapas', '[3,4,5,6,7]'::jsonb, 'cubierta', 'PLÁSTICO DE LARGA VIDA', 'ventilacion', 'CENITAL Y LATERAL', 'responsable', 'ENCARGADO DE EJEMPLO'));
      update public.cul_invernaderos set es_ejemplo = true where id = v_i; update public.cul_invernadero_areas set estado = case when nombre = 'SENSORES' and l.codigo = 'EJ-04' then 'REPARAR' else 'EN USO' end where invernadero_id = v_i and nombre <> 'FOSA DE DESECHOS';
      perform public.cul_ubicar(jsonb_build_object('lote_id', l.id, 'invernadero_id', v_i, 'plantas', l.plantas, 'camas', 'TODAS', 'fecha', l.trasplante_real));
    end if;
    if l.et between 1 and 7 and l.codigo in ('EJ-01', 'EJ-02', 'EJ-03', 'EJ-04', 'EJ-05', 'EJ-08') then
      v_m := public.cul_muestra_guardar(jsonb_build_object('lote_id', l.id, 'muestra_base_id', (select id from public.cul_muestras_base where localidad_id = p_loc and etapa = l.et and not laboratorio order by id limit 1), 'fecha', greatest(l.fecha_siembra, h - 2), 'cantidad', 50, 'lugar', 'CENTRO DEL LOTE', 'responsable', 'ENCARGADO DE EJEMPLO', 'resultado', case when l.codigo in ('EJ-01', 'EJ-08') then 'SANA' end, 'fecha_resultado', greatest(l.fecha_siembra, h - 1)));
      if l.codigo in ('EJ-02', 'EJ-03', 'EJ-04') then
        perform public.cul_caso_guardar(jsonb_build_object('lote_id', l.id, 'plaga_id', (select id from public.cul_plagas where localidad_id = p_loc and nombre = case l.codigo when 'EJ-02' then 'MOHO GRIS' when 'EJ-03' then 'OÍDIO' else 'TIZÓN TEMPRANO' end limit 1), 'muestra_id', v_m, 'fecha', h - 1, 'revisadas', 50, 'enfermas', case l.codigo when 'EJ-02' then 4 when 'EJ-03' then 1 else 2 end, 'eliminadas', case l.codigo when 'EJ-02' then 2 else 0 end,
          'severidad', case l.codigo when 'EJ-02' then 'MODERADA' else 'LEVE' end, 'sector', 'CAMA 4', 'accion', 'Se retiraron hojas enfermas y se ventiló.', 'responsable', 'ENCARGADO DE EJEMPLO', 'estado', case l.codigo when 'EJ-02' then 'EN TRATAMIENTO' when 'EJ-03' then 'EN OBSERVACIÓN' else 'CONTROLADA' end, 'fecha_control', h));
      end if;
    end if;
  end loop;
end;
$f$;
do $$
declare v_def text; x record;
begin
  for x in select * from (values ('where l.finca_id = f.id);', 'where l.finca_id = f.id) and not exists (select 1 from public.cul_invernaderos i where i.finca_id = f.id);', 'i.finca_id = f.id'), ('    delete from public.cul_embarques where localidad_id = p_loc and es_ejemplo;', '    delete from public.cul_invernaderos where localidad_id = p_loc and es_ejemplo;
    delete from public.cul_embarques where localidad_id = p_loc and es_ejemplo;', 'from public.cul_invernaderos where'), ('  end loop;
  return n;
end;', '  end loop;
  perform public.cul_ejemplo_apoyo_int(p_loc);
  return n;
end;', 'cul_ejemplo_apoyo_int')) r(viejo, nuevo, marca) loop
    select replace(pg_get_functiondef(p.oid), chr(13), '') into v_def from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'cul_ejemplo'; x.viejo := replace(x.viejo, chr(13), ''); x.nuevo := replace(x.nuevo, chr(13), ''); continue when position(x.marca in v_def) > 0;
    if v_def is null or (length(v_def) - length(replace(v_def, x.viejo, ''))) <> length(x.viejo) then raise exception 'No se pudo actualizar cul_ejemplo: su texto no es el esperado.'; end if;
    execute replace(v_def, x.viejo, x.nuevo);
  end loop;
end $$;

-- ---------- 5. Permisos y menú ----------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure::text firma, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('cul_foto_hermanas_int', 'cul_foto_guardar', 'cul_foto_principal', 'cul_foto_editar', 'cul_foto_quitar', 'cul_lote_activo_int', 'cul_muestra_guardar', 'cul_caso_conteo_int', 'cul_caso_guardar', 'cul_sanidad_anular', 'cul_enfermedades_base_int', 'cul_invernadero_guardar', 'cul_invernadero_tipos_base_int', 'cul_invernadero_tipo_guardar', 'cul_etapa_lugar_guardar', 'cul_ubicar', 'cul_ubicacion_retirar', 'cul_ubicacion_anular', 'cul_lote_libera_int', 'cul_ejemplo_apoyo_int') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.firma);
    if f.proname not like '%\_int' then execute format('grant execute on function %s to authenticated', f.firma); end if;
  end loop;
end $$;
insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select m.id, x.g, x.s, x.c, x.n, (select coalesce(max(orden), 0) from public.opciones_sistema) + x.o from public.modulos_sistema m, (values ('catalogos', 'Fincas y variedades', 'cul-invernaderos', 'Invernaderos', 1), ('mantenimientos', 'Producción', 'cul-ubicaciones', 'Ubicación de plantas', 2), ('mantenimientos', 'Producción', 'cul-fotografias', 'Fotografías por fase y lote', 3), ('mantenimientos', 'Controles', 'cul-enfermedades', 'Enfermedades y muestras', 4), ('reportes', 'Reportes', 'cul-rep-enfermedades', 'Reportes de enfermedades', 5)) as x(g, s, c, n, o)
where m.siglas = 'CUL' and not exists (select 1 from public.opciones_sistema y where y.modulo_id = m.id and y.clave = x.c);

notify pgrst, 'reload schema';
select 'Cultivo: invernaderos, ubicación de plantas, fotografías, enfermedades y muestras instalados.' resultado;
