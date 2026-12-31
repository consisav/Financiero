-- 765: entrega confirmada por el cliente y comisiones, para las ventas de Administración Avícola y de Cultivo de Tomate.
--   El cliente confirma en el celular de quien entrega, con su firma o con la fotografía de su huella. La persona que entrega es siempre
--   el usuario conectado y la fecha y hora (con segundos) las pone el servidor. Una entrega no se edita: se anula con su motivo.
--   Se puede ejecutar varias veces. Requiere 728 a 756.

-- ---------- 1. Tablas ----------
create table if not exists public.ent_entregas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id),
  modulo text not null check (modulo in ('AVI', 'CUL')), numero bigint not null, avi_venta_id bigint references public.avi_ventas (id) on delete cascade, cul_venta_id bigint references public.cul_ventas (id) on delete cascade,
  cliente text, documento text, entregado_en timestamptz not null default clock_timestamp(), entregado_por uuid not null, entregado_por_nombre text not null,
  recibe text not null, recibe_documento text, metodo text not null check (metodo in ('FIRMA', 'HUELLA')), prueba_ruta text not null unique, foto_ruta text unique, latitud numeric(9, 6), longitud numeric(9, 6), precision_m numeric(10, 1),
  valor numeric(14, 2) not null default 0, observaciones text, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text,
  check ((modulo = 'AVI') = (avi_venta_id is not null)), check ((modulo = 'CUL') = (cul_venta_id is not null)), unique (localidad_id, modulo, numero));
create table if not exists public.ent_entrega_lineas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id), modulo text not null,
  entrega_id bigint not null references public.ent_entregas (id) on delete cascade, avi_linea_id bigint references public.avi_venta_lineas (id) on delete cascade,
  clase text not null, descripcion text not null, unidad text not null, cantidad numeric(14, 3) not null check (cantidad > 0), base numeric(14, 4) not null, base_unidad text not null, valor numeric(14, 2) not null default 0);
comment on column public.ent_entrega_lineas.base is 'Cantidad en la medida de la comisión por unidad: huevo en cartones, gallinas por ave, los demás en quintales; tomate en kilos.';
create table if not exists public.ent_comisiones (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id), modulo text not null check (modulo in ('AVI', 'CUL')),
  usuario_id uuid references public.perfiles (id), usuario_nombre text, clase text, forma text not null check (forma in ('PORCENTAJE', 'UNIDAD')), valor numeric(14, 4) not null check (valor >= 0),
  desde date not null, hasta date, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text, check (hasta is null or hasta >= desde), check (forma <> 'PORCENTAJE' or valor <= 100));

create or replace function public.ent_orgs(p_mod text, p_editar boolean default false) returns bigint[] language sql stable security definer set search_path = '' as $f$
  select case when p_mod = 'AVI' then case when p_editar then public.avi_editables() else public.avi_organizaciones() end when p_mod = 'CUL' then case when p_editar then public.cul_editables() else public.cul_organizaciones() end else '{}'::bigint[] end;
$f$;
do $$
declare t text; c text;
begin
  foreach t in array array['ent_entregas', 'ent_entrega_lineas', 'ent_comisiones'] loop
    foreach c in array array['creado_por uuid', 'creado_por_nombre text', 'creado_en timestamptz default now()', 'modificado_por uuid', 'modificado_por_nombre text', 'modificado_en timestamptz'] loop execute format('alter table public.%I add column if not exists %s', t, c); end loop;
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || ': leer', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and ((modulo = ''AVI'' and organizacion_id = any ((select public.avi_organizaciones())::bigint[])) or (modulo = ''CUL'' and organizacion_id = any ((select public.cul_organizaciones())::bigint[]))))', t || ': leer', t);
    execute format('create index if not exists %I on public.%I (organizacion_id)', t || '_org_idx', t);
  end loop;
end $$;
create index if not exists ent_entregas_fecha_idx on public.ent_entregas (localidad_id, modulo, entregado_en);
create index if not exists ent_entregas_avi_idx on public.ent_entregas (avi_venta_id);
create index if not exists ent_entregas_cul_idx on public.ent_entregas (cul_venta_id);
create index if not exists ent_entregas_por_idx on public.ent_entregas (entregado_por);
create index if not exists ent_entrega_lineas_entrega_idx on public.ent_entrega_lineas (entrega_id);
create index if not exists ent_entrega_lineas_avi_idx on public.ent_entrega_lineas (avi_linea_id);
create index if not exists ent_entrega_lineas_loc_idx on public.ent_entrega_lineas (localidad_id, modulo);
create index if not exists ent_comisiones_loc_idx on public.ent_comisiones (localidad_id, modulo, desde);
create index if not exists ent_comisiones_usuario_idx on public.ent_comisiones (usuario_id);

-- ---------- 2. Ventas con lo entregado y lo pendiente ----------
create or replace function public.ent_ventas_int(p_mod text, p_loc bigint, p_desde date, p_hasta date, p_venta bigint) returns table (venta_id bigint, numero text, fecha date, cliente text, documento text, forma text, total numeric, entregas integer, ultima timestamptz, lineas jsonb) language plpgsql stable security definer set search_path = '' as $f$
declare v_carton numeric;
begin
  if p_mod = 'AVI' then
    select nullif(p.huevos_carton, 0) into v_carton from public.avi_parametros p where p.localidad_id = p_loc limit 1; v_carton := coalesce(v_carton, 30);
    return query select v.id, v.numero::text, v.fecha, v.cliente, v.documento, v.forma, v.total, e.n, e.u, l.ls from public.avi_ventas v
      left join lateral (select count(*)::integer n, max(x.entregado_en) u from public.ent_entregas x where x.avi_venta_id = v.id and x.estado = 'VIGENTE') e on true
      left join lateral (select jsonb_agg(jsonb_build_object('id', n.id, 'clase', n.clase, 'descripcion', case n.clase when 'HUEVO' then concat_ws(' ', 'HUEVO', (select t.nombre from public.avi_tamanos t where t.id = n.tamano_id), n.color) when 'GALLINA' then concat_ws(' · ', 'GALLINA', (select o.codigo from public.avi_lotes o where o.id = n.lote_id)) else coalesce(n.descripcion, n.clase) end,
          'unidad', n.presentacion, 'cantidad', n.cantidad, 'valor', n.valor, 'base', case when n.clase = 'HUEVO' then n.unidades / v_carton when n.clase in ('CONCENTRADO', 'MATERIA PRIMA') then n.unidades / 100 else n.unidades end, 'base_unidad', case n.clase when 'HUEVO' then 'CARTÓN' when 'GALLINA' then 'AVE' else 'QUINTAL' end,
          'entregada', coalesce(d.c, 0), 'valor_entregado', coalesce(d.v, 0)) order by n.id) ls from public.avi_venta_lineas n
        left join lateral (select sum(k.cantidad) c, sum(k.valor) v from public.ent_entrega_lineas k join public.ent_entregas x on x.id = k.entrega_id where k.avi_linea_id = n.id and x.estado = 'VIGENTE') d on true where n.venta_id = v.id) l on true
      where v.localidad_id = p_loc and v.estado = 'VIGENTE' and (p_venta is null or v.id = p_venta) and (p_desde is null or v.fecha >= p_desde) and (p_hasta is null or v.fecha <= p_hasta);
  else
    -- La exportación lleva sus propios documentos de embarque: aquí solo van las ventas locales.
    return query select v.id, v.id::text, v.fecha, v.cliente, v.documento, v.forma, v.valor + v.iva, e.n, e.u, jsonb_build_array(jsonb_build_object('id', v.id, 'clase', 'TOMATE', 'descripcion', concat_ws(' · ', case when v.kg > 0 then 'TOMATE' else 'VENTA DEL LOTE' end, r.nombre, 'LOTE ' || o.codigo), 'unidad', case when v.kg > 0 then 'KG' else 'UNIDAD' end,
        'cantidad', case when v.kg > 0 then v.kg else 1 end, 'valor', v.valor, 'base', coalesce(v.kg, 0), 'base_unidad', 'KG', 'entregada', e.c, 'valor_entregado', e.v))
      from public.cul_ventas v left join public.cul_lotes o on o.id = v.lote_id left join public.cul_variedades r on r.id = o.variedad_id
      left join lateral (select count(distinct x.id)::integer n, max(x.entregado_en) u, coalesce(sum(k.cantidad), 0) c, coalesce(sum(k.valor), 0) v from public.ent_entregas x join public.ent_entrega_lineas k on k.entrega_id = x.id where x.cul_venta_id = v.id and x.estado = 'VIGENTE') e on true
      where v.localidad_id = p_loc and v.estado = 'VIGENTE' and v.embarque_id is null and (p_venta is null or v.id = p_venta) and (p_desde is null or v.fecha >= p_desde) and (p_hasta is null or v.fecha <= p_hasta);
  end if;
end;
$f$;
create or replace function public.ent_ventas(p_mod text, p_loc bigint, p_desde date, p_hasta date) returns table (venta_id bigint, numero text, fecha date, cliente text, documento text, forma text, total numeric, entregas integer, ultima timestamptz, lineas jsonb) language plpgsql stable security definer set search_path = '' as $f$
begin
  if not exists (select 1 from public.localidades l where l.id = p_loc and l.organizacion_id = any (public.ent_orgs(p_mod))) then raise exception 'No tienes permiso para ver las entregas de esta empresa.'; end if;
  return query select * from public.ent_ventas_int(p_mod, p_loc, p_desde, p_hasta, null) x order by x.fecha desc, x.venta_id desc;
end;
$f$;

-- ---------- 3. Entregar y anular ----------
create or replace function public.ent_exige_int(p_mod text, p_org bigint) returns void language plpgsql stable security definer set search_path = '' as $f$
begin
  if p_mod = 'AVI' then perform public.avi_exige(p_org); elsif p_mod = 'CUL' then perform public.cul_exige(p_org); else raise exception 'Módulo no válido.'; end if;
end;
$f$;
create or replace function public.ent_archivo_int(p_mod text, p_org bigint, p_loc bigint, p_ruta text) returns boolean language sql stable security definer set search_path = '' as $f$
  select p_ruta like p_mod || '/' || p_org || '/' || p_loc || '/%' and exists (select 1 from storage.objects where bucket_id = 'entregas' and name = p_ruta);
$f$;
create or replace function public.ent_entregar(p_mod text, p_venta bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint; v_loc bigint; v_estado text; v_emb bigint; v record; x jsonb; l jsonb; q numeric; pend numeric; val numeric; tot numeric := 0; n integer := 0; v_id bigint; v_nom text; v_rec text := nullif(upper(trim(p->>'recibe')), '');
begin
  if p_mod = 'AVI' then select organizacion_id, localidad_id, estado into v_org, v_loc, v_estado from public.avi_ventas where id = p_venta for update;
  else select organizacion_id, localidad_id, estado, embarque_id into v_org, v_loc, v_estado, v_emb from public.cul_ventas where id = p_venta for update; end if;
  perform public.ent_exige_int(p_mod, v_org);
  if v_estado <> 'VIGENTE' then raise exception 'La venta está anulada.'; end if; if v_emb is not null then raise exception 'Las exportaciones se entregan con los documentos de su embarque.'; end if;
  if length(coalesce(v_rec, '')) < 3 then raise exception 'Escribe el nombre de quien recibe.'; end if;
  if coalesce(p->>'metodo', '') not in ('FIRMA', 'HUELLA') then raise exception 'Elige si confirma con firma o con huella.'; end if;
  if not public.ent_archivo_int(p_mod, v_org, v_loc, p->>'ruta') then raise exception 'La firma o la huella no se guardó: inténtalo de nuevo.'; end if;
  if exists (select 1 from public.ent_entregas where prueba_ruta = p->>'ruta') then raise exception 'Esta entrega ya quedó registrada.'; end if;
  if nullif(p->>'foto', '') is not null and not public.ent_archivo_int(p_mod, v_org, v_loc, p->>'foto') then raise exception 'La fotografía no se guardó: inténtalo de nuevo.'; end if;
  select * into v from public.ent_ventas_int(p_mod, v_loc, null, null, p_venta); select coalesce(nullif(trim(nombre), ''), usuario) into v_nom from public.perfiles where id = (select auth.uid());
  perform pg_advisory_xact_lock(4911, v_loc::integer);
  insert into public.ent_entregas (organizacion_id, localidad_id, modulo, numero, avi_venta_id, cul_venta_id, cliente, documento, entregado_por, entregado_por_nombre, recibe, recibe_documento, metodo, prueba_ruta, foto_ruta, latitud, longitud, precision_m, observaciones)
    values (v_org, v_loc, p_mod, (select coalesce(max(e.numero), 0) + 1 from public.ent_entregas e where e.localidad_id = v_loc and e.modulo = p_mod), case p_mod when 'AVI' then p_venta end, case p_mod when 'CUL' then p_venta end, v.cliente, v.documento, (select auth.uid()), v_nom, left(v_rec, 120), left(nullif(upper(trim(p->>'documento')), ''), 30), p->>'metodo', p->>'ruta', nullif(p->>'foto', ''), (p->>'latitud')::numeric, (p->>'longitud')::numeric, (p->>'precision')::numeric, left(nullif(upper(trim(p->>'observaciones')), ''), 500)) returning id into v_id;
  for x in select * from jsonb_array_elements(case when jsonb_typeof(p->'lineas') = 'array' then p->'lineas' else '[]' end) loop
    q := round(coalesce((x->>'cantidad')::numeric, 0), 3); if q = 0 then continue; end if; if q < 0 then raise exception 'La cantidad no puede ser negativa.'; end if;
    select y into l from jsonb_array_elements(v.lineas) y where (y->>'id')::bigint = (x->>'id')::bigint; if l is null then raise exception 'El producto no es de esta venta.'; end if;
    if exists (select 1 from public.ent_entrega_lineas k where k.entrega_id = v_id and (p_mod = 'CUL' or k.avi_linea_id = (x->>'id')::bigint)) then raise exception 'Un producto viene repetido.'; end if;
    pend := (l->>'cantidad')::numeric - (l->>'entregada')::numeric; if q > pend then raise exception '%: quedan % por entregar.', l->>'descripcion', trim(to_char(pend, 'FM999,999,990.###'), '.'); end if;
    -- La última parte toma el resto, para que lo entregado sume exactamente el valor de la venta.
    val := case when q = pend then (l->>'valor')::numeric - (l->>'valor_entregado')::numeric else round((l->>'valor')::numeric * q / (l->>'cantidad')::numeric, 2) end;
    insert into public.ent_entrega_lineas (organizacion_id, localidad_id, modulo, entrega_id, avi_linea_id, clase, descripcion, unidad, cantidad, base, base_unidad, valor)
      values (v_org, v_loc, p_mod, v_id, case p_mod when 'AVI' then (x->>'id')::bigint end, l->>'clase', l->>'descripcion', l->>'unidad', q, round((l->>'base')::numeric * q / (l->>'cantidad')::numeric, 4), l->>'base_unidad', val);
    tot := tot + val; n := n + 1;
  end loop;
  if n = 0 then raise exception 'Escribe la cantidad que se entrega.'; end if;
  update public.ent_entregas set valor = tot where id = v_id; return v_id;
end;
$f$;
create or replace function public.ent_entrega_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare e public.ent_entregas;
begin
  select * into e from public.ent_entregas where id = p_id for update; if e.id is null then raise exception 'La entrega no existe.'; end if; perform public.ent_exige_int(e.modulo, e.organizacion_id);
  if e.entregado_por <> (select auth.uid()) and not public.puede_editar_catalogos() then raise exception 'La anula quien la entregó o un administrador.'; end if;
  if e.estado <> 'VIGENTE' then raise exception 'La entrega ya está anulada.'; end if; if length(coalesce(trim(p_motivo), '')) < 5 then raise exception 'Escribe el motivo.'; end if;
  update public.ent_entregas set estado = 'ANULADO', motivo_anulacion = upper(trim(p_motivo)) where id = e.id;
end;
$f$;
-- Una venta entregada no se anula sin anular antes su entrega.
create or replace function public.ent_venta_anulada() returns trigger language plpgsql security definer set search_path = '' as $f$
declare n bigint;
begin
  if new.estado = 'ANULADO' and old.estado <> 'ANULADO' then
    select e.numero into n from public.ent_entregas e where e.estado = 'VIGENTE' and case tg_argv[0] when 'AVI' then e.avi_venta_id = new.id else e.cul_venta_id = new.id end limit 1;
    if n is not null then raise exception 'El cliente ya recibió esta venta (entrega %): anula primero la entrega.', n; end if;
  end if;
  return new;
end;
$f$;
drop trigger if exists avi_ventas_entregada on public.avi_ventas; create trigger avi_ventas_entregada before update of estado on public.avi_ventas for each row execute function public.ent_venta_anulada('AVI');
drop trigger if exists cul_ventas_entregada on public.cul_ventas; create trigger cul_ventas_entregada before update of estado on public.cul_ventas for each row execute function public.ent_venta_anulada('CUL');

-- ---------- 4. Comisiones ----------
-- Se aplica la regla más precisa: persona y producto, persona, producto y, al final, la general. La nueva sustituye a la anterior desde su fecha.
create or replace function public.ent_comision_guardar(p_mod text, p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint; v_id bigint; u uuid := nullif(p->>'usuario_id', '')::uuid; c text := nullif(p->>'clase', ''); d date := (p->>'desde')::date; h date := nullif(p->>'hasta', '')::date; f text := p->>'forma'; v numeric := round((p->>'valor')::numeric, 4); v_nom text;
begin
  select organizacion_id into v_org from public.localidades where id = p_loc; perform public.ent_exige_int(p_mod, v_org); if not public.puede_editar_catalogos() then raise exception 'Las comisiones las define un administrador.'; end if;
  if d is null then raise exception 'Escribe desde qué fecha se aplica.'; end if; if h < d then raise exception 'La fecha final debe ser igual o posterior a la inicial.'; end if;
  if coalesce(f, '') not in ('PORCENTAJE', 'UNIDAD') then raise exception 'Elige cómo se calcula la comisión.'; end if; if coalesce(v, -1) < 0 or (f = 'PORCENTAJE' and v > 100) then raise exception 'Revisa el valor de la comisión.'; end if;
  if p_mod = 'CUL' then c := null; elsif c is not null and c not in ('HUEVO', 'GALLINA', 'CONCENTRADO', 'MATERIA PRIMA', 'GALLINAZA') then raise exception 'Producto no válido.'; end if;
  if p_mod = 'AVI' and f = 'UNIDAD' and c is null then raise exception 'Para pagar por unidad elige el producto: cada uno se mide distinto.'; end if;
  if u is not null then select coalesce(nullif(trim(nombre), ''), usuario) into v_nom from public.perfiles where id = u and (organizacion_id = v_org or es_global or id = (select auth.uid()) or p_loc = any (localidades_adicionales) or exists (select 1 from public.ent_entregas e where e.entregado_por = u and e.localidad_id = p_loc)); if v_nom is null then raise exception 'La persona elegida no es de la empresa.'; end if; end if;
  perform pg_advisory_xact_lock(4912, p_loc::integer);
  update public.ent_comisiones r set hasta = d - 1 where r.localidad_id = p_loc and r.modulo = p_mod and r.estado = 'VIGENTE' and r.usuario_id is not distinct from u and r.clase is not distinct from c and r.desde < d and coalesce(r.hasta, 'infinity') >= d;
  if exists (select 1 from public.ent_comisiones r where r.localidad_id = p_loc and r.modulo = p_mod and r.estado = 'VIGENTE' and r.usuario_id is not distinct from u and r.clase is not distinct from c and r.desde >= d and r.desde <= coalesce(h, 'infinity')) then raise exception 'Ya hay una comisión igual desde esa fecha o después: anúlala primero.'; end if;
  insert into public.ent_comisiones (organizacion_id, localidad_id, modulo, usuario_id, usuario_nombre, clase, forma, valor, desde, hasta) values (v_org, p_loc, p_mod, u, v_nom, c, f, v, d, h) returning id into v_id; return v_id;
end;
$f$;
create or replace function public.ent_comision_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare r public.ent_comisiones;
begin
  select * into r from public.ent_comisiones where id = p_id for update; if r.id is null then raise exception 'La comisión no existe.'; end if; perform public.ent_exige_int(r.modulo, r.organizacion_id); if not public.puede_editar_catalogos() then raise exception 'Las comisiones las define un administrador.'; end if;
  if r.estado <> 'VIGENTE' then raise exception 'La comisión ya está anulada.'; end if; if length(coalesce(trim(p_motivo), '')) < 5 then raise exception 'Escribe el motivo.'; end if;
  update public.ent_comisiones set estado = 'ANULADO', motivo_anulacion = upper(trim(p_motivo)) where id = r.id;
end;
$f$;
-- Lo entregado, línea por línea, con la comisión que le corresponde.
create or replace function public.ent_detalle(p_mod text, p_loc bigint, p_desde date, p_hasta date) returns table (id bigint, entrega_id bigint, numero bigint, entregado_en timestamptz, entregado_por uuid, persona text, cliente text, documento text, clase text, descripcion text, unidad text, cantidad numeric, base numeric, base_unidad text, valor numeric, regla_id bigint, regla_forma text, regla_valor numeric, comision numeric) language plpgsql stable security definer set search_path = '' as $f$
begin
  if not exists (select 1 from public.localidades l where l.id = p_loc and l.organizacion_id = any (public.ent_orgs(p_mod))) then raise exception 'No tienes permiso para ver las entregas de esta empresa.'; end if;
  return query select k.id, e.id, e.numero, e.entregado_en, e.entregado_por, e.entregado_por_nombre, e.cliente, e.documento, k.clase, k.descripcion, k.unidad, k.cantidad, k.base, k.base_unidad, k.valor, r.id, r.forma, r.valor, round(case r.forma when 'PORCENTAJE' then k.valor * r.valor / 100 when 'UNIDAD' then k.base * r.valor else 0 end, 2)
    from public.ent_entregas e join public.ent_entrega_lineas k on k.entrega_id = e.id
    left join lateral (select c.id, c.forma, c.valor from public.ent_comisiones c where c.localidad_id = e.localidad_id and c.modulo = e.modulo and c.estado = 'VIGENTE' and (c.usuario_id is null or c.usuario_id = e.entregado_por) and (c.clase is null or c.clase = k.clase)
      and (e.entregado_en at time zone 'America/Guatemala')::date between c.desde and coalesce(c.hasta, 'infinity'::date) order by (c.usuario_id is not null) desc, (c.clase is not null) desc, c.desde desc limit 1) r on true
    where e.localidad_id = p_loc and e.modulo = p_mod and e.estado = 'VIGENTE' and e.entregado_en >= p_desde::timestamp at time zone 'America/Guatemala' and e.entregado_en < (p_hasta + 1)::timestamp at time zone 'America/Guatemala' order by e.entregado_en desc, k.id;
end;
$f$;
-- Personas que pueden entregar o que ya entregaron.
create or replace function public.ent_personas(p_mod text, p_loc bigint) returns table (id uuid, nombre text) language plpgsql stable security definer set search_path = '' as $f$
declare v_org bigint;
begin
  select l.organizacion_id into v_org from public.localidades l where l.id = p_loc and l.organizacion_id = any (public.ent_orgs(p_mod)); if v_org is null then raise exception 'No tienes permiso para ver las entregas de esta empresa.'; end if;
  return query select p.id, coalesce(nullif(trim(p.nombre), ''), p.usuario) from public.perfiles p where p.id = (select auth.uid()) or exists (select 1 from public.ent_entregas e where e.entregado_por = p.id and e.localidad_id = p_loc and e.modulo = p_mod)
    or (p.activo and (p.organizacion_id = v_org or p_loc = any (p.localidades_adicionales)) and exists (select 1 from public.rol_modulos r where r.rol_id = p.rol_id and r.modulo = case p_mod when 'AVI' then 'avicola' else 'cultivo' end and r.puede_editar)) order by 2;
end;
$f$;

-- ---------- 5. Firmas, huellas y fotografías (privadas) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('entregas', 'entregas', false, 3145728, array['image/jpeg', 'image/png']) on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
create or replace function public.ent_ruta_puede(p_ruta text, p_editar boolean) returns boolean language sql stable security definer set search_path = '' as $f$
  select public.usuario_activo() and exists (select 1 from public.localidades l where l.id::text = split_part(p_ruta, '/', 3) and l.organizacion_id::text = split_part(p_ruta, '/', 2) and l.organizacion_id = any (public.ent_orgs(split_part(p_ruta, '/', 1), p_editar)));
$f$;
create or replace function public.ent_ruta_libre(p_ruta text) returns boolean language sql stable security definer set search_path = '' as $f$ select not exists (select 1 from public.ent_entregas where prueba_ruta = p_ruta or foto_ruta = p_ruta) $f$;
drop policy if exists "entregas: leer" on storage.objects;
create policy "entregas: leer" on storage.objects for select to authenticated using (bucket_id = 'entregas' and public.ent_ruta_puede(objects.name, false));
drop policy if exists "entregas: subir" on storage.objects;
create policy "entregas: subir" on storage.objects for insert to authenticated with check (bucket_id = 'entregas' and public.ent_ruta_puede(objects.name, true));
-- Solo se quita lo que se subió y no llegó a guardarse: la prueba de una entrega no se borra ni se cambia.
drop policy if exists "entregas: quitar" on storage.objects;
create policy "entregas: quitar" on storage.objects for delete to authenticated using (bucket_id = 'entregas' and public.ent_ruta_puede(objects.name, true) and public.ent_ruta_libre(objects.name));

-- ---------- 6. Permisos y menú ----------
do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('ent_orgs', 'ent_ventas_int', 'ent_exige_int', 'ent_archivo_int', 'ent_venta_anulada', 'ent_ventas', 'ent_entregar', 'ent_entrega_anular', 'ent_comision_guardar', 'ent_comision_anular', 'ent_detalle', 'ent_personas', 'ent_ruta_puede', 'ent_ruta_libre') loop execute format('revoke execute on function %s from public, anon, authenticated', f); end loop;
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('ent_ventas', 'ent_entregar', 'ent_entrega_anular', 'ent_comision_guardar', 'ent_comision_anular', 'ent_detalle', 'ent_personas', 'ent_ruta_puede', 'ent_ruta_libre') loop execute format('grant execute on function %s to authenticated', f); end loop;
end $$;
do $$
declare x record; v_mod bigint;
begin
  for x in select * from (values ('AVI', 'Ventas', 'avi-entregas'), ('CUL', 'Finanzas del cultivo', 'cul-entregas')) y (m, s, c) loop
    select id into v_mod from public.modulos_sistema where siglas = x.m limit 1; continue when v_mod is null;
    if not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = x.c) then insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, 'servicios', x.s, x.c, 'Entregas y comisiones', (select coalesce(max(orden), 0) + 1 from public.opciones_sistema)); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
