-- 754: planificación de producción y venta, y su comparación con lo ejecutado, en Administración Avícola y en Cultivo de Tomate.
--   Un plan tiene su periodo y sus líneas de producción y de venta. Lo ejecutado sale de los registros de cada módulo: aquí no se captura dos veces.
--   Se puede ejecutar varias veces. Requiere 728 a 753.

-- ==================== ADMINISTRACIÓN AVÍCOLA ====================
create table if not exists public.avi_planificaciones (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id), numero bigint not null,
  nombre text not null, desde date not null, hasta date not null, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text, observaciones text, check (hasta >= desde), unique (localidad_id, numero));
create table if not exists public.avi_planificacion_lineas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id), plan_id bigint not null references public.avi_planificaciones (id) on delete cascade,
  tipo text not null check (tipo in ('PRODUCCIÓN', 'VENTA')), clase text not null check (clase in ('HUEVO', 'GALLINA', 'CONCENTRADO', 'MATERIA PRIMA', 'GALLINAZA')), galpon_id bigint references public.avi_galpones (id), tamano_id bigint references public.avi_tamanos (id), insumo_id bigint references public.avi_insumos (id),
  cliente text, cantidad numeric(14, 2) not null check (cantidad > 0), precio numeric(14, 4) not null default 0 check (precio >= 0), valor numeric(14, 2) generated always as (round(cantidad * precio, 2)) stored);
comment on column public.avi_planificacion_lineas.cantidad is 'Huevo en cartones; concentrado, materia prima y gallinaza en quintales; gallinas por unidad.';
do $$
declare t text; c text;
begin
  foreach t in array array['avi_planificaciones', 'avi_planificacion_lineas'] loop
    execute format('alter table public.%I add column if not exists es_ejemplo boolean not null default (coalesce(current_setting(''avi.ejemplo'', true), '''') = ''si'')', t);
    foreach c in array array['creado_por uuid', 'creado_por_nombre text', 'creado_en timestamptz default now()', 'modificado_por uuid', 'modificado_por_nombre text', 'modificado_en timestamptz'] loop execute format('alter table public.%I add column if not exists %s', t, c); end loop;
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || ': leer', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.avi_organizaciones())::bigint[]))', t || ': leer', t);
    execute format('create index if not exists %I on public.%I (organizacion_id)', t || '_org_idx', t);
  end loop;
end $$;
create index if not exists avi_planificaciones_fecha_idx on public.avi_planificaciones (localidad_id, desde, hasta);
create index if not exists avi_planificacion_lineas_plan_idx on public.avi_planificacion_lineas (plan_id);
create index if not exists avi_planificacion_lineas_loc_idx on public.avi_planificacion_lineas (localidad_id, tipo);
create index if not exists avi_planificacion_lineas_galpon_idx on public.avi_planificacion_lineas (galpon_id);
create index if not exists avi_planificacion_lineas_tamano_idx on public.avi_planificacion_lineas (tamano_id);
create index if not exists avi_planificacion_lineas_insumo_idx on public.avi_planificacion_lineas (insumo_id);

-- Cada línea tiene su fecha inicial y final, dentro de las del plan.
create or replace function public.plan_linea_fechas() returns trigger language plpgsql security definer set search_path = '' as $f$
declare a date; b date;
begin
  execute format('select desde, hasta from public.%I where id = $1', tg_argv[0]) into a, b using new.plan_id;
  new.desde := coalesce(new.desde, a); new.hasta := coalesce(new.hasta, b);
  if new.hasta < new.desde then raise exception 'La fecha final de la línea debe ser igual o posterior a la inicial.'; end if;
  if new.desde < a or new.hasta > b then raise exception 'Las fechas de la línea deben estar dentro del plan: del % al %.', to_char(a, 'DD/MM/YYYY'), to_char(b, 'DD/MM/YYYY'); end if;
  return new;
end;
$f$;
revoke execute on function public.plan_linea_fechas() from public, anon, authenticated;
alter table public.avi_planificacion_lineas add column if not exists desde date, add column if not exists hasta date;
update public.avi_planificacion_lineas l set desde = coalesce(l.desde, p.desde), hasta = coalesce(l.hasta, p.hasta) from public.avi_planificaciones p where p.id = l.plan_id and (l.desde is null or l.hasta is null);
alter table public.avi_planificacion_lineas alter column desde set not null, alter column hasta set not null;
drop trigger if exists avi_planificacion_lineas_a_fechas on public.avi_planificacion_lineas;
create trigger avi_planificacion_lineas_a_fechas before insert or update on public.avi_planificacion_lineas for each row execute function public.plan_linea_fechas('avi_planificaciones');

-- Una línea del plan. Sin datos (p nulo) la quita. No admite dos líneas iguales.
create or replace function public.avi_planificar_linea(p_plan bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v public.avi_planificaciones; r public.avi_planificacion_lineas; v_id bigint;
begin
  select * into v from public.avi_planificaciones where id = p_plan for update; perform public.avi_exige(v.organizacion_id); if v.estado <> 'VIGENTE' then raise exception 'El plan está anulado.'; end if;
  if p is null then delete from public.avi_planificacion_lineas where id = p_id and plan_id = v.id; if not found then raise exception 'La línea no existe.'; end if; return p_id; end if;
  r.desde := coalesce(nullif(p->>'desde', '')::date, v.desde); r.hasta := coalesce(nullif(p->>'hasta', '')::date, v.hasta);
  r.tipo := p->>'tipo'; r.clase := p->>'clase'; r.cliente := nullif(upper(trim(p->>'cliente')), ''); r.cantidad := round((p->>'cantidad')::numeric, 2); r.precio := round(coalesce((p->>'precio')::numeric, 0), 4);
  r.galpon_id := nullif(p->>'galpon_id', '')::bigint; r.tamano_id := nullif(p->>'tamano_id', '')::bigint; r.insumo_id := nullif(p->>'insumo_id', '')::bigint;
  if coalesce(r.tipo, '') not in ('PRODUCCIÓN', 'VENTA') then raise exception 'Elige producción o venta.'; end if; if coalesce(r.cantidad, 0) <= 0 then raise exception 'Escribe la cantidad planificada.'; end if;
  if r.tipo = 'PRODUCCIÓN' then r.cliente := null; if coalesce(r.clase, '') not in ('HUEVO', 'CONCENTRADO') then raise exception 'Se planifica la producción de huevo y de concentrado.'; end if; end if;
  if r.clase is null then raise exception 'Elige el producto.'; end if;
  if r.clase <> 'HUEVO' then r.tamano_id := null; end if; if r.clase not in ('CONCENTRADO', 'MATERIA PRIMA') then r.insumo_id := null; end if;
  if not ((r.tipo = 'PRODUCCIÓN' and r.clase = 'HUEVO') or (r.tipo = 'VENTA' and r.clase in ('GALLINA', 'GALLINAZA'))) then r.galpon_id := null; end if;
  if r.galpon_id is not null and not exists (select 1 from public.avi_galpones where id = r.galpon_id and localidad_id = v.localidad_id) then raise exception 'La nave elegida no es de la empresa.'; end if;
  if r.tamano_id is not null and not exists (select 1 from public.avi_tamanos where id = r.tamano_id and localidad_id = v.localidad_id) then raise exception 'El tamaño elegido no es de la empresa.'; end if;
  if r.insumo_id is not null and not exists (select 1 from public.avi_insumos where id = r.insumo_id and localidad_id = v.localidad_id and tipo = case r.clase when 'CONCENTRADO' then 'ALIMENTO' else 'MATERIA PRIMA' end) then raise exception 'El producto elegido no corresponde a su tipo.'; end if;
  if exists (select 1 from public.avi_planificacion_lineas x where x.plan_id = v.id and x.id is distinct from p_id and x.tipo = r.tipo and x.clase = r.clase and x.galpon_id is not distinct from r.galpon_id and x.tamano_id is not distinct from r.tamano_id and x.insumo_id is not distinct from r.insumo_id and x.cliente is not distinct from r.cliente and x.desde <= r.hasta and x.hasta >= r.desde) then raise exception 'El plan ya tiene una línea igual en esas fechas: cambia su cantidad o sus fechas.'; end if;
  if p_id is null then insert into public.avi_planificacion_lineas (organizacion_id, localidad_id, plan_id, tipo, clase, galpon_id, tamano_id, insumo_id, cliente, cantidad, precio, desde, hasta) values (v.organizacion_id, v.localidad_id, v.id, r.tipo, r.clase, r.galpon_id, r.tamano_id, r.insumo_id, r.cliente, r.cantidad, r.precio, r.desde, r.hasta) returning id into v_id;
  else update public.avi_planificacion_lineas set tipo = r.tipo, clase = r.clase, galpon_id = r.galpon_id, tamano_id = r.tamano_id, insumo_id = r.insumo_id, cliente = r.cliente, cantidad = r.cantidad, precio = r.precio, desde = r.desde, hasta = r.hasta where id = p_id and plan_id = v.id returning id into v_id; if v_id is null then raise exception 'La línea no existe.'; end if; end if;
  return v_id;
end;
$f$;
-- Crea o cambia un plan. Al crearlo puede traer sus líneas.
create or replace function public.avi_planificar(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v public.avi_planificaciones; v_org bigint; x jsonb; a date := (p->>'desde')::date; b date := (p->>'hasta')::date; v_nom text := nullif(upper(trim(p->>'nombre')), '');
begin
  if v_nom is null then raise exception 'Escribe el nombre del plan.'; end if; if a is null or b is null or b < a then raise exception 'Revisa las fechas del plan.'; end if; if b - a > 731 then raise exception 'Un plan abarca hasta dos años.'; end if;
  if p_id is not null then
    select * into v from public.avi_planificaciones where id = p_id for update; perform public.avi_exige(v.organizacion_id); if v.estado <> 'VIGENTE' then raise exception 'El plan está anulado.'; end if;
    update public.avi_planificaciones set nombre = v_nom, desde = a, hasta = b, observaciones = nullif(upper(trim(p->>'observaciones')), '') where id = v.id;
    -- Las líneas que abarcaban todo el plan siguen al plan; las demás se ajustan a las fechas nuevas.
    update public.avi_planificacion_lineas l set desde = case when l.desde = v.desde or l.desde > b or l.hasta < a then a else greatest(l.desde, a) end, hasta = case when l.hasta = v.hasta or l.desde > b or l.hasta < a then b else least(l.hasta, b) end where l.plan_id = v.id and (a <> v.desde or b <> v.hasta); return v.id;
  end if;
  select organizacion_id into v_org from public.localidades where id = p_loc; perform public.avi_exige(v_org); perform pg_advisory_xact_lock(4910, p_loc::integer);
  if jsonb_typeof(p->'lineas') = 'array' and jsonb_array_length(p->'lineas') > 500 then raise exception 'Un plan admite hasta 500 líneas.'; end if;
  insert into public.avi_planificaciones (organizacion_id, localidad_id, numero, nombre, desde, hasta, observaciones) values (v_org, p_loc, (select coalesce(max(numero), 0) + 1 from public.avi_planificaciones where localidad_id = p_loc), v_nom, a, b, nullif(upper(trim(p->>'observaciones')), '')) returning * into v;
  for x in select * from jsonb_array_elements(case when jsonb_typeof(p->'lineas') = 'array' then p->'lineas' else '[]' end) loop perform public.avi_planificar_linea(v.id, null, x); end loop;
  return v.id;
end;
$f$;
create or replace function public.avi_planificar_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare v public.avi_planificaciones;
begin
  select * into v from public.avi_planificaciones where id = p_id for update; perform public.avi_exige(v.organizacion_id); if v.estado <> 'VIGENTE' then raise exception 'El plan ya está anulado.'; end if; if length(coalesce(trim(p_motivo), '')) < 5 then raise exception 'Escribe el motivo.'; end if;
  update public.avi_planificaciones set estado = 'ANULADO', motivo_anulacion = upper(trim(p_motivo)) where id = v.id;
end;
$f$;
do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('avi_planificar', 'avi_planificar_linea', 'avi_planificar_anular') loop execute format('revoke execute on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f); end loop;
end $$;
do $$
declare v_mod bigint; v_orden integer; x record;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'AVI' limit 1; if v_mod is null then return; end if;
  for x in select * from (values ('servicios', 'avi-planificacion', 'Planificación de producción y venta'), ('procesos', 'avi-plan-ejecutado', 'Planificado contra ejecutado')) y (g, c, n) loop
    select coalesce(max(orden), 0) + 1 into v_orden from public.opciones_sistema;
    if not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = x.c) then insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, x.g, 'Planificación', x.c, x.n, v_orden); end if;
  end loop;
end $$;

-- Al quitar los ejemplos avícolas se quitan también sus planes.
do $$
declare v text := pg_get_functiondef('public.avi_ejemplo(bigint,boolean)'::regprocedure);
begin
  if v like '%public.avi_planificaciones%' then return; end if;
  v := replace(v, '    foreach t in array array[''avi_atendidos'',', '    if to_regclass(''public.avi_planificaciones'') is not null then delete from public.avi_planificaciones where localidad_id = p_loc and es_ejemplo; delete from public.avi_planificacion_lineas where localidad_id = p_loc and (galpon_id in (select id from public.avi_galpones where localidad_id = p_loc and es_ejemplo) or insumo_id in (select id from public.avi_insumos where localidad_id = p_loc and es_ejemplo)); end if;' || chr(10) || '    foreach t in array array[''avi_atendidos'',');
  if v not like '%public.avi_planificaciones%' then raise exception 'No se pudo actualizar la función de ejemplos: ejecuta otra vez el 747 y el 753, y luego este.'; end if; execute v;
end $$;

-- ==================== CULTIVO DE TOMATE ====================
create table if not exists public.cul_planificaciones (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id), numero bigint not null,
  nombre text not null, desde date not null, hasta date not null, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text, observaciones text, check (hasta >= desde), unique (localidad_id, numero));
create table if not exists public.cul_planificacion_lineas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id), plan_id bigint not null references public.cul_planificaciones (id) on delete cascade,
  tipo text not null check (tipo in ('PRODUCCIÓN', 'VENTA')), clase text not null default 'TOMATE' check (clase = 'TOMATE'), variedad_id bigint references public.cul_variedades (id), lote_id bigint references public.cul_lotes (id) on delete cascade, calidad text check (calidad in ('GRANDE', 'MEDIANO', 'LOCAL')), mercado text check (mercado in ('LOCAL', 'EXPORTACIÓN')),
  cliente text, cantidad numeric(14, 2) not null check (cantidad > 0), precio numeric(14, 4) not null default 0 check (precio >= 0), valor numeric(14, 2) generated always as (round(cantidad * precio, 2)) stored);
comment on column public.cul_planificacion_lineas.cantidad is 'Kilos de fruta aprovechable.';
do $$
declare t text; c text;
begin
  foreach t in array array['cul_planificaciones', 'cul_planificacion_lineas'] loop
    execute format('alter table public.%I add column if not exists es_ejemplo boolean not null default (coalesce(current_setting(''cul.ejemplo'', true), '''') = ''si'')', t);
    foreach c in array array['creado_por uuid', 'creado_por_nombre text', 'creado_en timestamptz default now()', 'modificado_por uuid', 'modificado_por_nombre text', 'modificado_en timestamptz'] loop execute format('alter table public.%I add column if not exists %s', t, c); end loop;
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || ': leer', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.cul_organizaciones())::bigint[]))', t || ': leer', t);
    execute format('create index if not exists %I on public.%I (organizacion_id)', t || '_org_idx', t);
  end loop;
end $$;
create index if not exists cul_planificaciones_fecha_idx on public.cul_planificaciones (localidad_id, desde, hasta);
create index if not exists cul_planificacion_lineas_plan_idx on public.cul_planificacion_lineas (plan_id);
create index if not exists cul_planificacion_lineas_loc_idx on public.cul_planificacion_lineas (localidad_id, tipo);
create index if not exists cul_planificacion_lineas_variedad_idx on public.cul_planificacion_lineas (variedad_id);
create index if not exists cul_planificacion_lineas_lote_idx on public.cul_planificacion_lineas (lote_id);

-- Cada línea tiene su fecha inicial y final, dentro de las del plan.
alter table public.cul_planificacion_lineas add column if not exists desde date, add column if not exists hasta date;
update public.cul_planificacion_lineas l set desde = coalesce(l.desde, p.desde), hasta = coalesce(l.hasta, p.hasta) from public.cul_planificaciones p where p.id = l.plan_id and (l.desde is null or l.hasta is null);
alter table public.cul_planificacion_lineas alter column desde set not null, alter column hasta set not null;
drop trigger if exists cul_planificacion_lineas_a_fechas on public.cul_planificacion_lineas;
create trigger cul_planificacion_lineas_a_fechas before insert or update on public.cul_planificacion_lineas for each row execute function public.plan_linea_fechas('cul_planificaciones');

-- Una línea del plan. Sin datos (p nulo) la quita. No admite dos líneas iguales.
create or replace function public.cul_planificar_linea(p_plan bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v public.cul_planificaciones; r public.cul_planificacion_lineas; v_id bigint;
begin
  select * into v from public.cul_planificaciones where id = p_plan for update; perform public.cul_exige(v.organizacion_id); if v.estado <> 'VIGENTE' then raise exception 'El plan está anulado.'; end if;
  if p is null then delete from public.cul_planificacion_lineas where id = p_id and plan_id = v.id; if not found then raise exception 'La línea no existe.'; end if; return p_id; end if;
  r.desde := coalesce(nullif(p->>'desde', '')::date, v.desde); r.hasta := coalesce(nullif(p->>'hasta', '')::date, v.hasta);
  r.tipo := p->>'tipo'; r.clase := p->>'clase'; r.cliente := nullif(upper(trim(p->>'cliente')), ''); r.cantidad := round((p->>'cantidad')::numeric, 2); r.precio := round(coalesce((p->>'precio')::numeric, 0), 4);
  r.variedad_id := nullif(p->>'variedad_id', '')::bigint; r.lote_id := nullif(p->>'lote_id', '')::bigint; r.calidad := nullif(p->>'calidad', ''); r.mercado := nullif(p->>'mercado', '');
  if coalesce(r.tipo, '') not in ('PRODUCCIÓN', 'VENTA') then raise exception 'Elige producción o venta.'; end if; if coalesce(r.cantidad, 0) <= 0 then raise exception 'Escribe la cantidad planificada.'; end if;
  if r.lote_id is not null then select variedad_id into r.variedad_id from public.cul_lotes where id = r.lote_id and localidad_id = v.localidad_id and estado <> 'ANULADO'; if not found then raise exception 'El lote elegido no es de la empresa.'; end if;
  elsif r.variedad_id is not null and not exists (select 1 from public.cul_variedades where id = r.variedad_id and localidad_id = v.localidad_id) then raise exception 'La variedad elegida no es de la empresa.'; end if;
  r.clase := 'TOMATE'; if r.tipo = 'PRODUCCIÓN' then r.mercado := null; r.cliente := null; else r.calidad := null; end if;
  if exists (select 1 from public.cul_planificacion_lineas x where x.plan_id = v.id and x.id is distinct from p_id and x.tipo = r.tipo and x.clase = r.clase and x.variedad_id is not distinct from r.variedad_id and x.lote_id is not distinct from r.lote_id and x.calidad is not distinct from r.calidad and x.mercado is not distinct from r.mercado and x.cliente is not distinct from r.cliente and x.desde <= r.hasta and x.hasta >= r.desde) then raise exception 'El plan ya tiene una línea igual en esas fechas: cambia su cantidad o sus fechas.'; end if;
  if p_id is null then insert into public.cul_planificacion_lineas (organizacion_id, localidad_id, plan_id, tipo, clase, variedad_id, lote_id, calidad, mercado, cliente, cantidad, precio, desde, hasta) values (v.organizacion_id, v.localidad_id, v.id, r.tipo, r.clase, r.variedad_id, r.lote_id, r.calidad, r.mercado, r.cliente, r.cantidad, r.precio, r.desde, r.hasta) returning id into v_id;
  else update public.cul_planificacion_lineas set tipo = r.tipo, clase = r.clase, variedad_id = r.variedad_id, lote_id = r.lote_id, calidad = r.calidad, mercado = r.mercado, cliente = r.cliente, cantidad = r.cantidad, precio = r.precio, desde = r.desde, hasta = r.hasta where id = p_id and plan_id = v.id returning id into v_id; if v_id is null then raise exception 'La línea no existe.'; end if; end if;
  return v_id;
end;
$f$;
-- Crea o cambia un plan. Al crearlo puede traer sus líneas.
create or replace function public.cul_planificar(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v public.cul_planificaciones; v_org bigint; x jsonb; a date := (p->>'desde')::date; b date := (p->>'hasta')::date; v_nom text := nullif(upper(trim(p->>'nombre')), '');
begin
  if v_nom is null then raise exception 'Escribe el nombre del plan.'; end if; if a is null or b is null or b < a then raise exception 'Revisa las fechas del plan.'; end if; if b - a > 731 then raise exception 'Un plan abarca hasta dos años.'; end if;
  if p_id is not null then
    select * into v from public.cul_planificaciones where id = p_id for update; perform public.cul_exige(v.organizacion_id); if v.estado <> 'VIGENTE' then raise exception 'El plan está anulado.'; end if;
    update public.cul_planificaciones set nombre = v_nom, desde = a, hasta = b, observaciones = nullif(upper(trim(p->>'observaciones')), '') where id = v.id;
    -- Las líneas que abarcaban todo el plan siguen al plan; las demás se ajustan a las fechas nuevas.
    update public.cul_planificacion_lineas l set desde = case when l.desde = v.desde or l.desde > b or l.hasta < a then a else greatest(l.desde, a) end, hasta = case when l.hasta = v.hasta or l.desde > b or l.hasta < a then b else least(l.hasta, b) end where l.plan_id = v.id and (a <> v.desde or b <> v.hasta); return v.id;
  end if;
  select organizacion_id into v_org from public.localidades where id = p_loc; perform public.cul_exige(v_org); perform pg_advisory_xact_lock(4911, p_loc::integer);
  if jsonb_typeof(p->'lineas') = 'array' and jsonb_array_length(p->'lineas') > 500 then raise exception 'Un plan admite hasta 500 líneas.'; end if;
  insert into public.cul_planificaciones (organizacion_id, localidad_id, numero, nombre, desde, hasta, observaciones) values (v_org, p_loc, (select coalesce(max(numero), 0) + 1 from public.cul_planificaciones where localidad_id = p_loc), v_nom, a, b, nullif(upper(trim(p->>'observaciones')), '')) returning * into v;
  for x in select * from jsonb_array_elements(case when jsonb_typeof(p->'lineas') = 'array' then p->'lineas' else '[]' end) loop perform public.cul_planificar_linea(v.id, null, x); end loop;
  return v.id;
end;
$f$;
create or replace function public.cul_planificar_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare v public.cul_planificaciones;
begin
  select * into v from public.cul_planificaciones where id = p_id for update; perform public.cul_exige(v.organizacion_id); if v.estado <> 'VIGENTE' then raise exception 'El plan ya está anulado.'; end if; if length(coalesce(trim(p_motivo), '')) < 5 then raise exception 'Escribe el motivo.'; end if;
  update public.cul_planificaciones set estado = 'ANULADO', motivo_anulacion = upper(trim(p_motivo)) where id = v.id;
end;
$f$;
do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('cul_planificar', 'cul_planificar_linea', 'cul_planificar_anular') loop execute format('revoke execute on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f); end loop;
end $$;
do $$
declare v_mod bigint; v_orden integer; x record;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'CUL' limit 1; if v_mod is null then return; end if;
  for x in select * from (values ('servicios', 'cul-planificacion', 'Planificación de producción y venta'), ('procesos', 'cul-plan-ejecutado', 'Planificado contra ejecutado')) y (g, c, n) loop
    select coalesce(max(orden), 0) + 1 into v_orden from public.opciones_sistema;
    if not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = x.c) then insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, x.g, 'Planificación', x.c, x.n, v_orden); end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
select (select count(*) from public.avi_planificaciones) planes_avicolas, (select count(*) from public.cul_planificaciones) planes_de_cultivo, (select count(*) from public.opciones_sistema where clave in ('avi-planificacion', 'avi-plan-ejecutado', 'cul-planificacion', 'cul-plan-ejecutado')) en_menu;
