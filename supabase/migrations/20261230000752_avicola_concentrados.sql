-- 752 · Concentrados avícolas: catálogo por tipo, precio por saco o quintal, venta e inventario propio.
-- El concentrado es el producto de clase ALIMENTO de la bodega avícola: el que mezcla la granja o el que se compra hecho para revender. Va después del 745 al 751 y se puede repetir.
do $$ begin if to_regprocedure('public.avi_venta_guardar(bigint,jsonb)') is null or to_regprocedure('public.avi_asiento_int(bigint,text,bigint)') is null then raise exception 'Aplica primero los scripts 745 a 751.'; end if; end $$;

-- ---------- 1. Tipos de concentrado ----------
create table if not exists public.avi_concentrado_tipos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  codigo text not null, nombre text not null, uso text, semana_desde integer check (semana_desde >= 0), semana_hasta integer check (semana_hasta >= semana_desde), orden integer not null default 1, activo boolean not null default true, unique (localidad_id, codigo), unique (localidad_id, nombre), unique (id, localidad_id));
comment on table public.avi_concentrado_tipos is 'Clasificación de los concentrados: inicio, crecimiento, postura, engorde, medicado…';
alter table public.avi_insumos add column if not exists concentrado_tipo_id bigint, add column if not exists lb_saco numeric(10,3) not null default 100;
comment on column public.avi_insumos.lb_saco is 'Libras de cada saco del concentrado.';
do $$
declare t text := 'avi_concentrado_tipos'; c text;
begin
  if not exists (select 1 from pg_constraint where conname = 'avi_insumos_concentrado_tipo_fk') then alter table public.avi_insumos add constraint avi_insumos_concentrado_tipo_fk foreign key (concentrado_tipo_id, localidad_id) references public.avi_concentrado_tipos (id, localidad_id); end if;
  if not exists (select 1 from pg_constraint where conname = 'avi_insumos_lb_saco_check') then alter table public.avi_insumos add constraint avi_insumos_lb_saco_check check (lb_saco > 0); end if;
  execute format('alter table public.%I add column if not exists es_ejemplo boolean not null default (coalesce(current_setting(''avi.ejemplo'', true), '''') = ''si'')', t);
  foreach c in array array['creado_por uuid', 'creado_por_nombre text', 'creado_en timestamptz default now()', 'modificado_por uuid', 'modificado_por_nombre text', 'modificado_en timestamptz'] loop execute format('alter table public.%I add column if not exists %s', t, c); end loop;
  execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
  execute format('drop trigger if exists %I on public.%I', t || '_a_preparar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.avi_preparar()', t || '_a_preparar', t);
  execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  foreach c in array array['leer', 'crear', 'modificar', 'quitar'] loop execute format('drop policy if exists %I on public.%I', t || ': ' || c, t); end loop;
  execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.avi_organizaciones())::bigint[]))', t || ': leer', t);
  c := 'organizacion_id = any ((select public.avi_editables())::bigint[])';
  execute format('create policy %I on public.%I for insert to authenticated with check (%s)', t || ': crear', t, c); execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', t || ': modificar', t, c, c); execute format('create policy %I on public.%I for delete to authenticated using (%s)', t || ': quitar', t, c);
end $$;
create index if not exists avi_concentrado_tipos_organizacion_idx on public.avi_concentrado_tipos (organizacion_id);
create index if not exists avi_insumos_concentrado_tipo_idx on public.avi_insumos (concentrado_tipo_id);

-- ---------- 2. La venta distingue el concentrado de la materia prima ----------
alter table public.avi_venta_lineas drop constraint if exists avi_venta_lineas_clase_check;
alter table public.avi_venta_lineas add constraint avi_venta_lineas_clase_check check (clase in ('HUEVO', 'GALLINA', 'MATERIA PRIMA', 'CONCENTRADO', 'GALLINAZA'));
update public.avi_venta_lineas n set clase = 'CONCENTRADO' from public.avi_insumos i where i.id = n.insumo_id and i.tipo = 'ALIMENTO' and n.clase = 'MATERIA PRIMA';
create or replace function public.avi_venta_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); f date := public.avi_fecha_int(p_loc, (p->>'fecha')::date); v_fo text := p->>'forma'; v_pct numeric; v_tot numeric := 0; v_n integer := 0; v_val numeric; v public.avi_ventas; x record; v_u numeric; v_ac numeric := 0; v_l numeric; v_ej boolean; v_mv bigint; l public.avi_lotes; v_d text; v_id bigint; v_k numeric; v_h date; v_c text;
begin
  if public.avi_t_int(p->>'cliente') is null then raise exception 'Escribe el cliente.'; end if; if v_fo not in ('CONTADO', 'CRÉDITO', 'FACTURADA') then raise exception 'Elige la forma de pago.'; end if;
  select count(*), coalesce(sum(round((y->>'cantidad')::numeric * (y->>'precio')::numeric, 2)), 0) into v_n, v_tot from jsonb_array_elements(p->'lineas') y where (y->>'cantidad')::numeric > 0;
  if v_n = 0 then raise exception 'Agrega al menos un renglón con su cantidad.'; end if; if v_tot <= 0 then raise exception 'Escribe el precio.'; end if;
  select iva_pct into v_pct from public.avi_parametros where localidad_id = p_loc; v_val := case when coalesce((p->>'con_iva')::boolean, false) then round(v_tot / (1 + coalesce(v_pct, 0) / 100), 2) else v_tot end;
  if (p->>'vence')::date < f then raise exception 'El vencimiento no puede ser anterior a la fecha.'; end if;
  select public.avi_ej_int() or exists (select 1 from jsonb_array_elements(p->'lineas') y where exists (select 1 from public.avi_insumos i where i.id = (y->>'insumo_id')::bigint and i.es_ejemplo) or exists (select 1 from public.avi_lotes t where t.id = (y->>'lote_id')::bigint and t.es_ejemplo)) into v_ej;
  if v_fo = 'CONTADO' then v_mv := public.avi_banco_int(p_loc, p, f, v_tot, 'VENTA AVÍCOLA ' || coalesce(p->>'documento', ''), p->>'cliente', true, v_ej); end if;
  perform pg_advisory_xact_lock(4907, p_loc::integer);
  insert into public.avi_ventas (organizacion_id, localidad_id, numero, fecha, cliente, nit, documento, forma, medio, cuenta_bancaria_id, referencia, movimiento_id, vence, valor, iva, total, observaciones, es_ejemplo)
  values (v_org, p_loc, (select coalesce(max(numero), 0) + 1 from public.avi_ventas where localidad_id = p_loc), f, public.avi_t_int(p->>'cliente'), public.avi_t_int(p->>'nit'), public.avi_t_int(p->>'documento'), v_fo, case when v_fo = 'CONTADO' then p->>'medio' end, case when v_fo = 'CONTADO' and p->>'medio' <> 'EFECTIVO' then (p->>'cuenta_bancaria_id')::bigint end, public.avi_t_int(p->>'referencia'), v_mv, case when v_fo = 'CRÉDITO' then (p->>'vence')::date end, v_val, v_tot - v_val, v_tot, public.avi_t_int(p->>'observaciones'), v_ej) returning * into v;
  for x in select y.*, row_number() over () n from jsonb_to_recordset(p->'lineas') as y(clase text, tamano_id bigint, color text, insumo_id bigint, lote_id bigint, galpon_id bigint, presentacion text, unidades numeric, cantidad numeric, precio numeric, peso_lb numeric, aves integer) where y.cantidad > 0 loop
    if x.precio is null or x.precio < 0 then raise exception 'Escribe el precio.'; end if; v_l := round(x.cantidad * x.precio, 2); v_l := case when x.n = v_n then v_val - v_ac else round(v_l * v_val / v_tot, 2) end; v_ac := v_ac + v_l; v_k := 0;
    -- unidades: huevos, aves o libras que salen; cantidad: cartones, cajas, quintales… a los que se les puso precio.
    if x.clase = 'HUEVO' then
      v_u := round(x.cantidad * coalesce(x.unidades, 1)); select 'HUEVO ' || nombre || ' ' || x.color into v_d from public.avi_tamanos where id = x.tamano_id and localidad_id = p_loc; if v_d is null then raise exception 'Elige el tamaño y el color del huevo.'; end if;
      insert into public.avi_venta_lineas (organizacion_id, localidad_id, venta_id, clase, tamano_id, color, descripcion, presentacion, unidades, cantidad, precio, valor) values (v_org, p_loc, v.id, 'HUEVO', x.tamano_id, x.color, v_d, coalesce(x.presentacion, 'UNIDAD'), v_u, x.cantidad, x.precio, v_l);
      insert into public.avi_huevos (organizacion_id, localidad_id, tamano_id, color, fecha, tipo, cantidad, venta_id) values (v_org, p_loc, x.tamano_id, x.color, f, 'VENTA', -v_u, v.id); perform public.avi_huevo_revisa_int(x.tamano_id, x.color);
    elsif x.clase = 'GALLINA' then
      l := public.avi_lote_int(p_loc, x.lote_id); if x.galpon_id is null then raise exception 'Elige la nave de las gallinas.'; end if; v_u := coalesce(x.aves, x.cantidad); if v_u <= 0 or v_u <> trunc(v_u) then raise exception 'Escribe cuántas gallinas salen.'; end if;
      select max(retiro_hasta) into v_h from public.avi_sanidad where lote_id = l.id and estado = 'HECHO' and (galpon_id is null or galpon_id = x.galpon_id); if v_h >= f then raise exception 'La parvada % está en retiro de medicamento hasta el %.', l.codigo, to_char(v_h, 'DD/MM/YYYY'); end if;
      perform public.avi_ave_int(l, x.galpon_id, f, 'VENTA', -v_u::integer, 'VENTA ' || v.numero, null, v.id);
      insert into public.avi_venta_lineas (organizacion_id, localidad_id, venta_id, clase, lote_id, galpon_id, descripcion, presentacion, unidades, cantidad, precio, peso_lb, valor) values (v_org, p_loc, v.id, 'GALLINA', l.id, x.galpon_id, 'GALLINA DE DESCARTE · PARVADA ' || l.codigo, coalesce(x.presentacion, 'UNIDAD'), v_u, x.cantidad, x.precio, case when x.presentacion = 'LIBRA' then x.cantidad else x.peso_lb end, v_l);
    elsif x.clase in ('MATERIA PRIMA', 'CONCENTRADO') then
      v_u := round(x.cantidad * coalesce(x.unidades, 1), 3); select nombre, case tipo when 'ALIMENTO' then 'CONCENTRADO' else 'MATERIA PRIMA' end into v_d, v_c from public.avi_insumos where id = x.insumo_id and localidad_id = p_loc; if v_d is null then raise exception 'Elige el producto.'; end if;
      v_k := -public.avi_mov_int(p_loc, x.insumo_id, f, 'VENTA', -v_u, null, jsonb_build_object('venta', v.id));
      insert into public.avi_venta_lineas (organizacion_id, localidad_id, venta_id, clase, insumo_id, descripcion, presentacion, unidades, cantidad, precio, valor, costo) values (v_org, p_loc, v.id, v_c, x.insumo_id, v_d, coalesce(x.presentacion, 'UNIDAD'), v_u, x.cantidad, x.precio, v_l, v_k);
    elsif x.clase = 'GALLINAZA' then insert into public.avi_venta_lineas (organizacion_id, localidad_id, venta_id, clase, galpon_id, descripcion, presentacion, unidades, cantidad, precio, valor) values (v_org, p_loc, v.id, 'GALLINAZA', x.galpon_id, 'GALLINAZA', coalesce(x.presentacion, 'QUINTAL'), x.cantidad * coalesce(x.unidades, 1), x.cantidad, x.precio, v_l);
    else raise exception 'Elige qué se vende.'; end if;
  end loop;
  return v.id;
end;
$f$;

-- ---------- 3. Pólizas y cuentas (las mismas funciones del 747) ----------
create or replace function public.avi_asiento_int(p_loc bigint, p_origen text, p_ref bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare d public.avi_documentos; v public.avi_ventas; g public.avi_pagos; j jsonb := '[]'; o jsonb := '[]'; f date; a date; v_est text := 'VIGENTE'; v_tipo text := 'PD'; v_desc text; v_mov bigint; r jsonb; x record; v_c text; v_falta text[] := '{}';
begin
  if p_origen = 'COMPRA AVÍCOLA' then
    select * into d from public.avi_documentos where id = p_ref and localidad_id = p_loc; if d.id is null or d.es_ejemplo or d.forma = 'TRASLADO' then return null; end if;
    f := d.fecha; v_est := d.estado; v_mov := d.movimiento_id; v_tipo := case d.forma when 'CONTADO' then 'PE' else 'PC' end; v_desc := d.tipo || ' AVÍCOLA: ' || d.descripcion || coalesce(' · ' || d.proveedor, '') || coalesce(' · DOC. ' || d.documento, '');
    if d.estado = 'VIGENTE' and d.tipo = 'COMPRA' then for x in select i.tipo, sum(m.valor) s from public.avi_movs m join public.avi_insumos i on i.id = m.insumo_id where m.documento_id = d.id group by 1 order by 1 loop j := j || public.avi_ln_int(public.avi_inv_int(x.tipo), x.s, d.descripcion); end loop;
    else j := public.avi_ln_int(case d.tipo when 'AVES' then 'AVES EN PRODUCCIÓN' when 'INVERSIÓN' then 'NAVES Y EQUIPO' else case when d.rubro = 'MANO DE OBRA' then 'MANO DE OBRA' else 'GASTOS DE GRANJA' end end, d.base, d.descripcion); end if;
    j := j || public.avi_ln_int('IVA POR COBRAR', d.iva, 'IVA · ' || d.descripcion) || public.avi_ln_int(case when d.forma = 'CRÉDITO' then 'CUENTAS POR PAGAR' when d.cuenta_bancaria_id is null then 'CAJA' else 'BANCO' end, -d.total, coalesce(d.proveedor, d.descripcion), d.cuenta_bancaria_id);
  elsif p_origen in ('PAGO AVÍCOLA', 'COBRO AVÍCOLA') then
    select * into g from public.avi_pagos where id = p_ref and localidad_id = p_loc; if g.id is null or g.es_ejemplo or (g.venta_id is not null) <> (p_origen like 'COBRO%') then return null; end if;
    f := g.fecha; v_est := g.estado; v_mov := g.movimiento_id; v_tipo := case when g.venta_id is not null then 'PI' else 'PE' end;
    if g.venta_id is not null then select * into v from public.avi_ventas where id = g.venta_id; v_desc := 'COBRO AVÍCOLA: ' || v.cliente || ' · VENTA ' || v.numero; j := public.avi_ln_int(case when g.cuenta_bancaria_id is null then 'CAJA' else 'BANCO' end, g.valor, v.cliente, g.cuenta_bancaria_id) || public.avi_ln_int('CUENTAS POR COBRAR', -g.valor, v.cliente);
    else select * into d from public.avi_documentos where id = g.documento_id; v_desc := 'PAGO AVÍCOLA: ' || coalesce(d.proveedor, '') || ' · ' || d.descripcion; j := public.avi_ln_int('CUENTAS POR PAGAR', g.valor, d.proveedor) || public.avi_ln_int(case when g.cuenta_bancaria_id is null then 'CAJA' else 'BANCO' end, -g.valor, d.proveedor, g.cuenta_bancaria_id); end if;
  elsif p_origen = 'VENTA AVÍCOLA' then
    select * into v from public.avi_ventas where id = p_ref and localidad_id = p_loc; if v.id is null or v.es_ejemplo then return null; end if;
    f := v.fecha; v_est := v.estado; v_mov := v.movimiento_id; v_tipo := case v.forma when 'CONTADO' then 'PI' else 'PD' end; v_desc := 'VENTA AVÍCOLA ' || v.numero || ': ' || v.cliente || coalesce(' · DOC. ' || v.documento, '');
    -- Si la factura ya está en Facturación, aquí solo va el costo de la materia prima vendida.
    if v.forma <> 'FACTURADA' then
      j := public.avi_ln_int(case when v.forma = 'CRÉDITO' then 'CUENTAS POR COBRAR' when v.cuenta_bancaria_id is null then 'CAJA' else 'BANCO' end, v.total, v.cliente, v.cuenta_bancaria_id);
      for x in select clase, sum(valor) s from public.avi_venta_lineas where venta_id = v.id group by 1 order by 1 loop j := j || public.avi_ln_int('VENTA DE ' || x.clase, -x.s, v_desc); end loop; j := j || public.avi_ln_int('IVA POR PAGAR', -v.iva, 'IVA · ' || v_desc);
    end if;
    for x in select i.tipo, sum(n.costo) s from public.avi_venta_lineas n join public.avi_insumos i on i.id = n.insumo_id where n.venta_id = v.id group by 1 loop j := j || public.avi_ln_int(case x.tipo when 'ALIMENTO' then 'COSTO DE CONCENTRADO VENDIDO' else 'COSTO DE MATERIA PRIMA VENDIDA' end, x.s, v_desc) || public.avi_ln_int(public.avi_inv_int(x.tipo), -x.s, v_desc); end loop;
    if jsonb_array_length(j) = 0 then return null; end if;
  elsif p_origen = 'MES AVÍCOLA' then
    a := to_date(p_ref::text || '01', 'YYYYMMDD'); f := (a + interval '1 month - 1 day')::date; v_desc := 'COSTOS DE LA GRANJA AVÍCOLA · ' || to_char(a, 'MM/YYYY');
    for x in select public.avi_inv_int(i.tipo) c, sum(m.valor) s from public.avi_movs m join public.avi_insumos i on i.id = m.insumo_id where m.localidad_id = p_loc and not m.es_ejemplo and m.fecha between a and f and m.tipo in ('MEZCLA', 'CONSUMO', 'SANIDAD', 'AJUSTE', 'USO') group by 1 order by 1 loop j := j || public.avi_ln_int(x.c, x.s, 'MEZCLAS, CONSUMO Y AJUSTES'); end loop;
    for x in select case m.tipo when 'CONSUMO' then 'COSTO DE ALIMENTO' when 'SANIDAD' then 'COSTO DE SANIDAD' when 'USO' then 'EMPAQUE Y LIMPIEZA' when 'AJUSTE' then 'MERMAS Y AJUSTES' else 'MEZCLA' end c, -sum(m.valor) s from public.avi_movs m where m.localidad_id = p_loc and not m.es_ejemplo and m.fecha between a and f and m.tipo in ('CONSUMO', 'SANIDAD', 'AJUSTE', 'USO') group by 1 order by 1 loop j := j || public.avi_ln_int(x.c, x.s, v_desc); end loop;
    select coalesce(sum(public.avi_aves_acum_int(l.id, f) - public.avi_aves_acum_int(l.id, a - 1)), 0) s into x from public.avi_lotes l where l.localidad_id = p_loc and not l.es_ejemplo and l.estado <> 'ANULADO' and l.fecha_ingreso <= f; j := j || public.avi_ln_int('COSTO DE AVES', x.s, 'DESGASTE DE LAS PARVADAS') || public.avi_ln_int('AVES EN PRODUCCIÓN', -x.s, 'DESGASTE DE LAS PARVADAS');
    select coalesce(sum(public.avi_inversion_acum_int(q, f) - public.avi_inversion_acum_int(q, a - 1)), 0) s into x from public.avi_documentos q where q.localidad_id = p_loc and not q.es_ejemplo and q.tipo = 'INVERSIÓN' and q.estado = 'VIGENTE' and q.fecha <= f; j := j || public.avi_ln_int('DEPRECIACIÓN', x.s, 'NAVES Y EQUIPO') || public.avi_ln_int('DEPRECIACIÓN ACUMULADA', -x.s, 'NAVES Y EQUIPO');
    if jsonb_array_length(j) = 0 then v_est := 'ANULADO'; end if;
  else return null; end if;
  for r in select * from jsonb_array_elements(j) loop
    if r->>'banco' is not null then select coalesce(nullif(trim(k.cuenta_codigo), ''), c.codigo) into v_c from public.cuentas_bancarias k left join public.cuentas c on c.id = k.cuenta_id where k.id = (r->>'banco')::bigint;
    else select nullif(trim(k.cuenta_codigo), '') into v_c from public.avi_cuentas k where k.localidad_id = p_loc and k.concepto = r->>'concepto'; end if;
    if v_c is null then v_falta := array_append(v_falta, case when r->>'banco' is not null then 'CUENTA CONTABLE DE LA CUENTA BANCARIA' else r->>'concepto' end); end if;
    o := o || jsonb_build_object('cuenta', v_c, 'debe', greatest((r->>'valor')::numeric, 0), 'haber', greatest(-(r->>'valor')::numeric, 0), 'concepto', r->>'texto', 'que', r->>'concepto'); v_c := null;
  end loop;
  return jsonb_build_object('fecha', f, 'estado', v_est, 'tipo', v_tipo, 'desc', left(upper(v_desc), 300), 'movimiento', v_mov, 'monto', (select coalesce(sum((y->>'debe')::numeric), 0) from jsonb_array_elements(o) y), 'lineas', o, 'faltan', (select coalesce(jsonb_agg(distinct y), '[]') from unnest(v_falta) y));
end;
$f$;
create or replace function public.avi_conceptos_int() returns text[] language sql immutable set search_path = '' as $f$ select array['CAJA', 'CUENTAS POR COBRAR', 'CUENTAS POR PAGAR', 'IVA POR COBRAR', 'IVA POR PAGAR', 'INVENTARIO DE MATERIA PRIMA', 'INVENTARIO DE ALIMENTO', 'INVENTARIO DE MEDICINA Y EMPAQUE', 'AVES EN PRODUCCIÓN', 'NAVES Y EQUIPO', 'DEPRECIACIÓN ACUMULADA', 'VENTA DE HUEVO', 'VENTA DE GALLINA', 'VENTA DE MATERIA PRIMA', 'VENTA DE CONCENTRADO', 'VENTA DE GALLINAZA', 'COSTO DE ALIMENTO', 'COSTO DE SANIDAD', 'COSTO DE AVES', 'COSTO DE MATERIA PRIMA VENDIDA', 'COSTO DE CONCENTRADO VENDIDO', 'EMPAQUE Y LIMPIEZA', 'MERMAS Y AJUSTES', 'DEPRECIACIÓN', 'MANO DE OBRA', 'GASTOS DE GRANJA'] $f$;
-- Las cuentas nuevas empiezan con las de materia prima; se cambian en Catálogos › Cuentas contables.
insert into public.avi_cuentas (organizacion_id, localidad_id, concepto, cuenta_codigo)
select a.organizacion_id, a.localidad_id, x.c, a.cuenta_codigo from public.avi_cuentas a join (values ('VENTA DE MATERIA PRIMA', 'VENTA DE CONCENTRADO'), ('COSTO DE MATERIA PRIMA VENDIDA', 'COSTO DE CONCENTRADO VENDIDO')) x(o, c) on x.o = a.concepto
on conflict (localidad_id, concepto) do nothing;

-- ---------- 4. Tipos de partida y clasificación automática ----------
create or replace function public.avi_concentrado_tipo_int(p_loc bigint, p_insumo bigint) returns bigint language sql stable security definer set search_path = '' as $f$
  select t.id from public.avi_formulas f join public.avi_fases e on e.id = f.fase_id
  join public.avi_concentrado_tipos t on t.localidad_id = p_loc and t.activo and t.nombre = case when e.nombre like 'INICI%' then 'INICIO' when e.nombre like 'POSTURA%' then 'POSTURA' else e.nombre end
  where f.localidad_id = p_loc and f.insumo_id = p_insumo order by f.activo desc, f.id limit 1
$f$;
create or replace function public.avi_concentrados_base(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); n integer;
begin
  insert into public.avi_concentrado_tipos (organizacion_id, localidad_id, codigo, nombre, uso, semana_desde, semana_hasta, orden, es_ejemplo)
  select v_org, p_loc, x.*, false from (values ('CO-01', 'INICIO', 'Pollitas recién llegadas', 1, 5, 1), ('CO-02', 'CRECIMIENTO', 'Aves en crecimiento', 6, 10, 2), ('CO-03', 'DESARROLLO', 'Aves antes de la prepostura', 11, 15, 3), ('CO-04', 'PREPOSTURA', 'Preparación para poner', 16, 18, 4), ('CO-05', 'POSTURA', 'Gallinas en producción', 19, null::integer, 5), ('CO-06', 'ENGORDE', 'Pollo de engorde', null::integer, null::integer, 6), ('CO-07', 'MEDICADO', 'Con medicamento: respeta sus días de retiro', null, null, 7), ('CO-08', 'OTRAS ESPECIES', 'Para otros animales', null, null, 8)) x
  where not exists (select 1 from public.avi_concentrado_tipos where localidad_id = p_loc); get diagnostics n = row_count;
  update public.avi_insumos i set concentrado_tipo_id = q.t from (select id, public.avi_concentrado_tipo_int(p_loc, id) t from public.avi_insumos where localidad_id = p_loc and tipo = 'ALIMENTO' and concentrado_tipo_id is null) q where q.id = i.id and q.t is not null;
  return n;
end;
$f$;
-- El concentrado de una fórmula nueva toma el tipo de su etapa, si todavía no tiene.
create or replace function public.avi_formula_tipo_int() returns trigger language plpgsql security definer set search_path = '' as $f$
begin
  update public.avi_insumos set concentrado_tipo_id = public.avi_concentrado_tipo_int(new.localidad_id, id) where id = new.insumo_id and concentrado_tipo_id is null and public.avi_concentrado_tipo_int(new.localidad_id, id) is not null; return null;
end;
$f$;
drop trigger if exists avi_formulas_z_tipo on public.avi_formulas;
create trigger avi_formulas_z_tipo after insert or update of fase_id on public.avi_formulas for each row execute function public.avi_formula_tipo_int();
create or replace function public.avi_catalogos_base(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); n integer := 0; k integer;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cargar los catálogos.'; end if;
  insert into public.avi_parametros (organizacion_id, localidad_id) values (v_org, p_loc) on conflict (localidad_id) do nothing; get diagnostics k = row_count; n := n + k;
  insert into public.avi_cuentas (organizacion_id, localidad_id, concepto) select v_org, p_loc, c from unnest(public.avi_conceptos_int()) c on conflict (localidad_id, concepto) do nothing; get diagnostics k = row_count; n := n + k;
  -- Las cuentas comunes se copian del cultivo si la empresa ya las tiene asignadas.
  if k > 0 and to_regclass('public.cul_cuentas') is not null then update public.avi_cuentas a set cuenta_codigo = c.cuenta_codigo from public.cul_cuentas c where a.localidad_id = p_loc and c.localidad_id = p_loc and c.etapa = 0 and c.concepto = a.concepto and a.cuenta_codigo is null and a.concepto in ('CAJA', 'CUENTAS POR COBRAR', 'CUENTAS POR PAGAR', 'IVA POR COBRAR', 'IVA POR PAGAR'); end if;
  insert into public.avi_razas (organizacion_id, localidad_id, nombre, color_huevo) select v_org, p_loc, x.a, x.b from (values ('PONEDORA MARRÓN', 'MARRÓN'), ('PONEDORA BLANCA', 'BLANCO')) x(a, b) where not exists (select 1 from public.avi_razas where localidad_id = p_loc); get diagnostics k = row_count; n := n + k;
  insert into public.avi_fases (organizacion_id, localidad_id, numero, nombre, semana_desde, semana_hasta, proteina_min, energia_min, calcio_min) select v_org, p_loc, x.* from (values (1, 'INICIACIÓN', 1, 5, 20, 2900, 1), (2, 'CRECIMIENTO', 6, 10, 18, 2800, 1), (3, 'DESARROLLO', 11, 15, 15.5, 2750, 1), (4, 'PREPOSTURA', 16, 18, 16.5, 2750, 2.3), (5, 'POSTURA 1', 19, 45, 16.8, 2750, 3.8), (6, 'POSTURA 2', 46, 65, 16, 2700, 4), (7, 'POSTURA 3', 66, 150, 15.3, 2700, 4.2)) x where not exists (select 1 from public.avi_fases where localidad_id = p_loc); get diagnostics k = row_count; n := n + k;
  insert into public.avi_tamanos (organizacion_id, localidad_id, orden, nombre, clase, peso_desde, peso_hasta) select v_org, p_loc, x.a, x.b, x.c, x.d, x.e from (values (1, 'MINI', 'TAMAÑO', 0, 43), (2, 'PEQUEÑO', 'TAMAÑO', 43, 50), (3, 'MEDIANO', 'TAMAÑO', 50, 57), (4, 'GRANDE', 'TAMAÑO', 57, 64), (5, 'JUMBO', 'TAMAÑO', 64, null::numeric), (6, 'SUCIO O FISURADO', 'SEGUNDA', 0, null)) x(a, b, c, d, e) where not exists (select 1 from public.avi_tamanos where localidad_id = p_loc); get diagnostics k = row_count; n := n + k;
  insert into public.avi_insumos (organizacion_id, localidad_id, codigo, nombre, tipo, unidad, proteina, energia, calcio) select v_org, p_loc, x.* from (values ('MP-01', 'MAÍZ FINO', 'MATERIA PRIMA', 'LIBRA', 8, 3350, 0.02), ('MP-02', 'MAÍZ QUEBRADO', 'MATERIA PRIMA', 'LIBRA', 8, 3350, 0.02), ('MP-03', 'HARINA DE SOYA', 'MATERIA PRIMA', 'LIBRA', 46, 2400, 0.3), ('MP-04', 'NÚCLEO DE POSTURA', 'MATERIA PRIMA', 'LIBRA', 0, 0, 20), ('MP-05', 'CARBONATO DE CALCIO', 'MATERIA PRIMA', 'LIBRA', 0, 0, 38), ('MP-06', 'AFRECHO DE TRIGO', 'MATERIA PRIMA', 'LIBRA', 15.5, 1300, 0.12), ('MP-07', 'ACEITE VEGETAL', 'MATERIA PRIMA', 'LIBRA', 0, 8800, 0), ('MP-08', 'SAL', 'MATERIA PRIMA', 'LIBRA', 0, 0, 0),
    ('ME-01', 'VACUNA NEWCASTLE Y BRONQUITIS', 'MEDICINA', 'DOSIS', 0, 0, 0), ('ME-02', 'VITAMINAS Y ELECTROLITOS', 'MEDICINA', 'LITRO', 0, 0, 0), ('EM-01', 'CARTÓN PARA 30 HUEVOS', 'EMPAQUE', 'UNIDAD', 0, 0, 0), ('LI-01', 'DESINFECTANTE', 'LIMPIEZA', 'GALÓN', 0, 0, 0)) x where not exists (select 1 from public.avi_insumos where localidad_id = p_loc and not es_ejemplo); get diagnostics k = row_count; n := n + k;
  insert into public.avi_plan (organizacion_id, localidad_id, semana, tipo, nombre, via) select v_org, p_loc, x.* from (values (1, 'VACUNA', 'MAREK', 'SUBCUTÁNEA'), (2, 'VACUNA', 'NEWCASTLE Y BRONQUITIS', 'OCULAR'), (3, 'VACUNA', 'GUMBORO', 'AGUA DE BEBIDA'), (6, 'VACUNA', 'NEWCASTLE Y BRONQUITIS, REFUERZO', 'OCULAR'), (9, 'VACUNA', 'VIRUELA AVIAR', 'PUNCIÓN EN EL ALA'), (11, 'VACUNA', 'CORIZA', 'INTRAMUSCULAR'), (16, 'VACUNA', 'NEWCASTLE, BRONQUITIS Y BAJA DE POSTURA', 'INTRAMUSCULAR'), (30, 'VISITA', 'REVISIÓN DEL VETERINARIO', null::text), (45, 'VISITA', 'REVISIÓN DEL VETERINARIO', null), (60, 'VISITA', 'REVISIÓN DEL VETERINARIO', null)) x where not exists (select 1 from public.avi_plan where localidad_id = p_loc); get diagnostics k = row_count; n := n + k;
  -- Curva general de referencia, semana por semana. La guía de cada línea de aves la sustituye.
  insert into public.avi_curva (organizacion_id, localidad_id, semana, postura_pct, consumo_g, peso_huevo_g, peso_ave_g)
  with q(s, p, c, h, a) as (values (1, 0, 12, 0, 70), (4, 0, 32, 0, 280), (8, 0, 55, 0, 680), (12, 0, 68, 0, 1030), (16, 0, 78, 0, 1320), (17, 0, 80, 0, 1400), (18, 5, 84, 45, 1470), (19, 22, 90, 47.5, 1550), (20, 50, 95, 50, 1620), (21, 74, 100, 52, 1670), (22, 87, 103, 54, 1710), (24, 93, 107, 56.5, 1780), (26, 95, 110, 58, 1820), (30, 95, 112, 60, 1880), (35, 94, 112, 61.5, 1910), (40, 92.8, 112, 62.3, 1930), (50, 90, 112, 63.3, 1950), (60, 86, 112, 64, 1960), (70, 81, 112, 64.6, 1970), (80, 75, 112, 65, 1980), (90, 68, 112, 65.3, 1980), (100, 60, 112, 65.5, 1980))
  select v_org, p_loc, w, round(i.p + (j.p - i.p) * t, 2), round(i.c + (j.c - i.c) * t, 2), round(case when i.h = 0 then 0 else i.h + (j.h - i.h) * t end, 2), round(i.a + (j.a - i.a) * t, 2)
  from generate_series(1, 100) w join lateral (select * from q where s <= w order by s desc limit 1) i on true join lateral (select * from q where s >= w order by s limit 1) j on true cross join lateral (select case when j.s = i.s then 0 else (w - i.s)::numeric / (j.s - i.s) end t) z
  where not exists (select 1 from public.avi_curva where localidad_id = p_loc and raza_id is null); get diagnostics k = row_count; n := n + k;
  if to_regprocedure('public.avi_naves_base(bigint)') is not null then n := n + public.avi_naves_base(p_loc); end if;
  if to_regprocedure('public.avi_concentrados_base(bigint)') is not null then n := n + public.avi_concentrados_base(p_loc); end if;
  return n;
end;
$f$;

-- Crea o cambia un concentrado. El precio se escribe por quintal, con IVA, y se guarda por libra.
create or replace function public.avi_concentrado_guardar(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); i public.avi_insumos; v_n text := public.avi_t_int(p->>'nombre'); v_c text := public.avi_t_int(p->>'codigo'); v_id bigint; k integer; v_s numeric := coalesce((p->>'lb_saco')::numeric, 100); v_p numeric := coalesce((p->>'precio_quintal')::numeric, 0); v_t bigint := (p->>'concentrado_tipo_id')::bigint;
begin
  if v_n is null then raise exception 'Escribe el nombre del concentrado.'; end if; if v_s <= 0 then raise exception 'Escribe cuántas libras trae el saco.'; end if; if v_p < 0 then raise exception 'El precio no puede ser negativo.'; end if;
  if v_t is null or not exists (select 1 from public.avi_concentrado_tipos where id = v_t and localidad_id = p_loc) then raise exception 'Elige el tipo de concentrado.'; end if;
  if p_id is not null then select * into i from public.avi_insumos where id = p_id and localidad_id = p_loc and tipo = 'ALIMENTO' for update; if i.id is null then raise exception 'El concentrado no existe.'; end if; end if;
  if exists (select 1 from public.avi_insumos where localidad_id = p_loc and tipo = 'ALIMENTO' and nombre = v_n and id is distinct from p_id) then raise exception 'Ya hay un concentrado con ese nombre.'; end if;
  if v_c is null then v_c := i.codigo; end if;
  if v_c is null then select count(*) + 1 into k from public.avi_insumos where localidad_id = p_loc and tipo = 'ALIMENTO'; while exists (select 1 from public.avi_insumos where localidad_id = p_loc and codigo = 'AL-' || lpad(k::text, 2, '0')) loop k := k + 1; end loop; v_c := 'AL-' || lpad(k::text, 2, '0'); end if;
  if exists (select 1 from public.avi_insumos where localidad_id = p_loc and codigo = v_c and id is distinct from p_id) then raise exception 'El código % ya lo usa otro producto.', v_c; end if;
  if p_id is null then
    insert into public.avi_insumos (organizacion_id, localidad_id, codigo, nombre, tipo, unidad, concentrado_tipo_id, lb_saco, precio_venta, existencia_min, proteina, energia, calcio, dias_retiro)
    values (v_org, p_loc, v_c, v_n, 'ALIMENTO', 'LIBRA', v_t, v_s, round(v_p / 100, 4), coalesce((p->>'existencia_min')::numeric, 0), coalesce((p->>'proteina')::numeric, 0), coalesce((p->>'energia')::numeric, 0), coalesce((p->>'calcio')::numeric, 0), coalesce((p->>'dias_retiro')::integer, 0)) returning id into v_id;
  else
    update public.avi_insumos set codigo = v_c, nombre = v_n, concentrado_tipo_id = v_t, lb_saco = v_s, precio_venta = round(v_p / 100, 4), existencia_min = coalesce((p->>'existencia_min')::numeric, existencia_min), proteina = coalesce((p->>'proteina')::numeric, proteina), energia = coalesce((p->>'energia')::numeric, energia), calcio = coalesce((p->>'calcio')::numeric, calcio), dias_retiro = coalesce((p->>'dias_retiro')::integer, dias_retiro), activo = coalesce((p->>'activo')::boolean, activo) where id = p_id returning id into v_id;
    if i.nombre <> v_n then update public.avi_formulas set nombre = v_n where insumo_id = p_id and nombre = i.nombre; end if;
  end if;
  return v_id;
end;
$f$;
revoke execute on function public.avi_concentrado_tipo_int(bigint, bigint), public.avi_formula_tipo_int(), public.avi_concentrados_base(bigint) from public, anon, authenticated;
revoke execute on function public.avi_concentrado_guardar(bigint, bigint, jsonb) from public, anon; grant execute on function public.avi_concentrado_guardar(bigint, bigint, jsonb) to authenticated;

-- ---------- 5. Empresas que ya usan el módulo, y menú ----------
do $$
declare x record; v_mod bigint; v_orden integer; v_cl text := current_setting('request.jwt.claims', true);
begin
  perform set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true);
  for x in select localidad_id from public.avi_parametros loop perform public.avi_concentrados_base(x.localidad_id); end loop;
  perform set_config('request.jwt.claims', coalesce(v_cl, ''), true);
  select id into v_mod from public.modulos_sistema where siglas = 'AVI' limit 1; select coalesce(max(orden), 0) into v_orden from public.opciones_sistema;
  for x in select * from (values (1, 'catalogos', 'Alimento y sanidad', 'avi-concentrado-tipos', 'Tipos de concentrado'), (2, 'servicios', 'Alimento', 'avi-concentrados', 'Concentrados: venta y Kardex')) o(n, grupo, subgrupo, clave, nombre) loop
    if v_mod is not null and not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = x.clave) then insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, x.grupo, x.subgrupo, x.clave, x.nombre, v_orden + x.n); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
select (select count(*) from public.avi_concentrado_tipos) tipos, (select count(*) from public.avi_insumos where tipo = 'ALIMENTO') concentrados, (select count(*) from public.avi_insumos where tipo = 'ALIMENTO' and concentrado_tipo_id is null) sin_clasificar, (select count(*) from public.avi_cuentas where concepto like '%CONCENTRADO%') cuentas;
