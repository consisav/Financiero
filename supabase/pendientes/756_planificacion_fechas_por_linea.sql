-- 756: fecha inicial y final en cada línea de la planificación, en Administración Avícola y en Cultivo de Tomate.
--   Las líneas existentes toman las fechas de su plan. Se puede ejecutar varias veces. Requiere el 754.
begin;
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

-- Administración Avícola
alter table public.avi_planificacion_lineas add column if not exists desde date, add column if not exists hasta date;
update public.avi_planificacion_lineas l set desde = coalesce(l.desde, p.desde), hasta = coalesce(l.hasta, p.hasta) from public.avi_planificaciones p where p.id = l.plan_id and (l.desde is null or l.hasta is null);
alter table public.avi_planificacion_lineas alter column desde set not null, alter column hasta set not null;
drop trigger if exists avi_planificacion_lineas_a_fechas on public.avi_planificacion_lineas;
create trigger avi_planificacion_lineas_a_fechas before insert or update on public.avi_planificacion_lineas for each row execute function public.plan_linea_fechas('avi_planificaciones');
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

-- Cultivo de Tomate
alter table public.cul_planificacion_lineas add column if not exists desde date, add column if not exists hasta date;
update public.cul_planificacion_lineas l set desde = coalesce(l.desde, p.desde), hasta = coalesce(l.hasta, p.hasta) from public.cul_planificaciones p where p.id = l.plan_id and (l.desde is null or l.hasta is null);
alter table public.cul_planificacion_lineas alter column desde set not null, alter column hasta set not null;
drop trigger if exists cul_planificacion_lineas_a_fechas on public.cul_planificacion_lineas;
create trigger cul_planificacion_lineas_a_fechas before insert or update on public.cul_planificacion_lineas for each row execute function public.plan_linea_fechas('cul_planificaciones');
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
notify pgrst, 'reload schema';
commit;
