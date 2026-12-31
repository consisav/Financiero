-- 772 · Compras: Recepción de mercadería y Notas de crédito de proveedores.
--   Recepción: la bodega cuenta lo que llega de cada orden autorizada. Lo aceptado crea el ingreso de siempre (ingresos_compra) y puede
--   entrar de una vez al inventario; lo que no se acepta (faltante, dañado, vencido, equivocado) queda como reclamo al proveedor.
--   Notas de crédito: los reclamos por acreditar, las notas de crédito de la SAT que nadie ha registrado y las ya registradas. Registrar
--   una crea la nota de siempre (notas_compra), que se contabiliza y descarga en Notas crédito compras.
--   No genera pólizas ni borra datos. Se puede ejecutar de nuevo.

create table if not exists public.compra_diferencias (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  orden_id bigint not null references public.ordenes_compra (id),
  orden_linea_id bigint not null references public.orden_compra_lineas (id),
  ingreso_id bigint references public.ingresos_compra (id),
  proveedor_id bigint not null references public.proveedores (id),
  producto_id bigint not null references public.productos (id),
  fecha date not null default ((now() at time zone 'America/Guatemala')::date),
  tipo text not null check (tipo in ('FALTANTE', 'DAÑADO', 'VENCIDO', 'PRODUCTO EQUIVOCADO', 'OTRO')),
  cantidad numeric(14,3) not null check (cantidad > 0),
  valor_unitario numeric(18,4) not null default 0 check (valor_unitario >= 0),
  moneda_id bigint not null references public.monedas (id),
  tipo_cambio numeric(18,6) not null default 1,
  serie text,
  documento text,
  observacion text,
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'ACREDITADA', 'REPUESTA', 'DESCARTADA')),
  nota_id bigint references public.notas_compra (id) on delete set null,
  motivo_cierre text,
  cerrado_por text,
  cerrado_en timestamptz,
  usuario text,
  creado_por uuid,
  creado_por_nombre text,
  creado_en timestamptz,
  modificado_por uuid,
  modificado_por_nombre text,
  modificado_en timestamptz
);
create index if not exists ix_compra_diferencias_localidad_fecha on public.compra_diferencias (localidad_id, fecha);
create index if not exists ix_compra_diferencias_pendientes on public.compra_diferencias (localidad_id, proveedor_id) where estado = 'PENDIENTE';
create index if not exists ix_compra_diferencias_orden on public.compra_diferencias (orden_id);
create index if not exists ix_compra_diferencias_orden_linea on public.compra_diferencias (orden_linea_id);
create index if not exists ix_compra_diferencias_ingreso on public.compra_diferencias (ingreso_id);
create index if not exists ix_compra_diferencias_nota on public.compra_diferencias (nota_id);
create index if not exists ix_compra_diferencias_producto on public.compra_diferencias (producto_id);
create index if not exists ix_compra_diferencias_proveedor on public.compra_diferencias (proveedor_id);
create index if not exists ix_compra_diferencias_organizacion on public.compra_diferencias (organizacion_id);
create index if not exists ix_compra_diferencias_moneda on public.compra_diferencias (moneda_id);
create index if not exists ix_carga_sat_lineas_notas on public.carga_sat_lineas (localidad_id, fecha_emision) where tipo_dte in ('NCRE', 'NABN', 'NDEB');

alter table public.compra_diferencias enable row level security;
drop policy if exists "compra_diferencias: leer" on public.compra_diferencias;
create policy "compra_diferencias: leer" on public.compra_diferencias for select to authenticated using ((select public.usuario_activo()));
revoke all on public.compra_diferencias from anon, authenticated;
grant select on public.compra_diferencias to authenticated;
drop trigger if exists compra_diferencias_auditar on public.compra_diferencias;
create trigger compra_diferencias_auditar before insert or update on public.compra_diferencias for each row execute function public.auditar();

-- Quién hace el movimiento, igual que en los demás documentos de compras.
create or replace function public.com_quien_int() returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA');
$$;
revoke all on function public.com_quien_int() from public, anon, authenticated;

-- Si se anula la nota, sus reclamos vuelven a estar por acreditar; si se anula el ingreso, se descartan los suyos.
create or replace function public.compra_diferencias_seguir() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.estado is not distinct from old.estado then return null; end if;
  if tg_table_name = 'notas_compra' then
    if new.estado = 'ANULADA' then
      update public.compra_diferencias set estado = 'PENDIENTE', nota_id = null, motivo_cierre = null, cerrado_por = null, cerrado_en = null where nota_id = new.id and estado = 'ACREDITADA';
    end if;
  elsif new.estado = 'ANULADO' then
    update public.compra_diferencias set estado = 'DESCARTADA', motivo_cierre = 'SE ANULÓ EL INGRESO ' || new.numero, cerrado_por = public.com_quien_int(), cerrado_en = now() where ingreso_id = new.id and estado = 'PENDIENTE';
  end if;
  return null;
end $$;
revoke all on function public.compra_diferencias_seguir() from public, anon, authenticated;
drop trigger if exists notas_compra_diferencias on public.notas_compra;
create trigger notas_compra_diferencias after update of estado on public.notas_compra for each row execute function public.compra_diferencias_seguir();
drop trigger if exists ingresos_compra_diferencias on public.ingresos_compra;
create trigger ingresos_compra_diferencias after update of estado on public.ingresos_compra for each row execute function public.compra_diferencias_seguir();

-- ---------- Recepción ----------
-- Órdenes con mercadería por recibir. Los días cuentan desde la entrega ofrecida; sin ella, desde la fecha de la orden.
create or replace function public.com_rec_ordenes(p_localidad bigint) returns jsonb language sql stable set search_path = '' as $$
  with o as (select x.* from public.ordenes_compra x where x.localidad_id = p_localidad and x.estado in ('AUTORIZADA', 'RECIBIDA PARCIAL')),
  l as (select s.orden_id, count(*) lineas, count(*) filter (where s.saldo > 0) por_recibir, sum(s.cantidad_aprobada) aprobado, sum(s.recibido) recibido, sum(s.saldo) saldo, sum(s.saldo * s.precio_unitario) valor
        from public.orden_lineas_saldo s where s.orden_id in (select id from o) and s.aprueba group by 1)
  select jsonb_build_object('dia', (now() at time zone 'America/Guatemala')::date, 'ordenes', coalesce((select jsonb_agg(jsonb_build_object(
    'id', o.id, 'numero', o.numero, 'folio', o.folio, 'fecha', o.fecha, 'entrega', o.fecha_entrega, 'estado', o.estado, 'proveedor_id', o.proveedor_id, 'proveedor', p.nombre_comercial, 'nit', p.nit,
    'bodega', b.codigo || ' · ' || b.nombre, 'moneda_id', o.moneda_id, 'simbolo', m.simbolo, 'cambio', public.cambio_a_base(o.moneda_id, o.tipo_cambio), 'lineas', l.lineas, 'por_recibir', l.por_recibir, 'aprobado', l.aprobado, 'recibido', l.recibido, 'saldo', l.saldo, 'valor', round(l.valor, 2),
    'dias', (now() at time zone 'America/Guatemala')::date - coalesce(o.fecha_entrega, o.fecha), 'observaciones', o.observaciones_proveedor,
    'sin_aplicar', (select count(*) from public.ingresos_compra i where i.orden_id = o.id and i.estado = 'VIGENTE'), 'reclamos', (select count(*) from public.compra_diferencias d where d.orden_id = o.id and d.estado = 'PENDIENTE'))
    order by coalesce(o.fecha_entrega, o.fecha), o.folio)
    from o join l on l.orden_id = o.id and l.saldo > 0 join public.proveedores p on p.id = o.proveedor_id join public.bodegas b on b.id = o.bodega_id join public.monedas m on m.id = o.moneda_id), '[]'::jsonb));
$$;

-- Los productos de la orden, con lo que falta y lo que ya está contado en ingresos sin aplicar.
create or replace function public.com_rec_orden(p_orden bigint) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'linea', s.linea, 'producto_id', s.producto_id, 'codigo', coalesce(nullif(p.codigo_producto, ''), p.codigo::text), 'barras', p.codigo_barras, 'nombre', p.nombre, 'medida', t.nombre,
    'aprobado', s.cantidad_aprobada, 'recibido', s.recibido, 'saldo', s.saldo, 'precio', s.precio_unitario, 'observaciones', s.observaciones,
    'contado', coalesce((select sum(il.cantidad) from public.ingreso_lineas il join public.ingresos_compra i on i.id = il.ingreso_id and i.estado = 'VIGENTE' where il.orden_linea_id = s.id), 0)) order by s.linea), '[]'::jsonb)
  from public.orden_lineas_saldo s join public.productos p on p.id = s.producto_id left join public.tipos_medida t on t.id = p.tipo_medida_id
  where s.orden_id = p_orden and s.aprueba;
$$;

-- Guarda la recepción completa o nada: ingreso con lo aceptado, reclamos con lo no aceptado y, si se pide, su entrada al inventario.
create or replace function public.com_rec_guardar(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  o public.ordenes_compra; v_ing bigint; v_num integer; v_mal text; v_n integer := 0; v_d integer := 0; v_fecha date; v_dia date := (now() at time zone 'America/Guatemala')::date;
  v_serie text := nullif(upper(trim(p->>'serie')), ''); v_doc text := nullif(upper(trim(p->>'documento')), '');
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede recibir mercadería.'; end if;
  select * into o from public.ordenes_compra where id = (p->>'orden_id')::bigint for update;
  if o.id is null then raise exception 'La orden de compra no existe.'; end if;
  if o.estado not in ('AUTORIZADA', 'RECIBIDA PARCIAL') then raise exception 'La orden % está %: ya no se recibe.', o.numero, lower(o.estado); end if;
  v_fecha := coalesce((p->>'fecha')::date, v_dia);
  if v_fecha > v_dia then raise exception 'La fecha de recepción no puede ser posterior a hoy.'; end if;
  if v_fecha < o.fecha then raise exception 'La fecha de recepción no puede ser anterior a la orden (%).', to_char(o.fecha, 'DD/MM/YYYY'); end if;
  create temp table if not exists tmp_rec (linea_id bigint, cantidad numeric, lote text, vence date, fabricacion date, rechazo numeric, tipo text, obs text, orden integer) on commit drop;
  truncate pg_temp.tmp_rec;
  insert into pg_temp.tmp_rec
  select (x->>'linea_id')::bigint, coalesce((x->>'cantidad')::numeric, 0), nullif(upper(trim(x->>'lote')), ''), nullif(x->>'vence', '')::date, nullif(x->>'fabricacion', '')::date,
         coalesce((x->>'rechazo')::numeric, 0), nullif(x->>'tipo', ''), nullif(upper(trim(x->>'observacion')), ''), n::integer
  from jsonb_array_elements(p->'lineas') with ordinality e(x, n);
  delete from pg_temp.tmp_rec where cantidad = 0 and rechazo = 0;
  if not exists (select 1 from pg_temp.tmp_rec) then raise exception 'Escribe la cantidad que llegó de al menos un producto.'; end if;
  if exists (select 1 from pg_temp.tmp_rec where cantidad < 0 or rechazo < 0) then raise exception 'Las cantidades no pueden ser negativas.'; end if;
  if exists (select 1 from pg_temp.tmp_rec r where not exists (select 1 from public.orden_compra_lineas l where l.id = r.linea_id and l.orden_id = o.id and l.aprueba)) then raise exception 'Un producto no es de la orden %.', o.numero; end if;
  -- Lo aceptado, más lo que ya está contado sin aplicar, no puede pasar de lo pendiente.
  select string_agg(pr.nombre, ', ') into v_mal
  from (select linea_id, sum(cantidad) cant from pg_temp.tmp_rec group by 1) r join public.orden_lineas_saldo s on s.id = r.linea_id join public.productos pr on pr.id = s.producto_id
  where r.cant > 0 and r.cant + coalesce((select sum(il.cantidad) from public.ingreso_lineas il join public.ingresos_compra i on i.id = il.ingreso_id and i.estado = 'VIGENTE' where il.orden_linea_id = r.linea_id), 0) > s.saldo;
  if v_mal is not null then raise exception 'Se recibe más de lo pendiente de la orden en: %.', v_mal; end if;
  select string_agg(distinct pr.nombre, ', ') into v_mal from pg_temp.tmp_rec r join public.orden_compra_lineas l on l.id = r.linea_id join public.productos pr on pr.id = l.producto_id where r.rechazo > 0 and r.tipo is null;
  if v_mal is not null then raise exception 'Elige por qué no se acepta: %.', v_mal; end if;
  select string_agg(distinct pr.nombre, ', ') into v_mal from pg_temp.tmp_rec r join public.orden_compra_lineas l on l.id = r.linea_id join public.productos pr on pr.id = l.producto_id where r.cantidad > 0 and r.vence <= v_fecha;
  if v_mal is not null then raise exception 'Ya está vencido y no se puede aceptar: %.', v_mal; end if;
  if exists (select 1 from pg_temp.tmp_rec where fabricacion > coalesce(vence, v_fecha) or fabricacion > v_fecha) then raise exception 'Revisa las fechas de fabricación y vencimiento.'; end if;

  if exists (select 1 from pg_temp.tmp_rec where cantidad > 0) then
    insert into public.ingresos_compra (organizacion_id, localidad_id, numero, fecha_ingreso, orden_id, bodega_id, proveedor_id, moneda_id, tipo_cambio, forma_pago, dias_credito, serie, documento, fecha_documento, observaciones)
    values (o.organizacion_id, o.localidad_id, 0, v_fecha, o.id, o.bodega_id, o.proveedor_id, o.moneda_id, o.tipo_cambio, o.forma_pago, o.dias_credito, v_serie, v_doc, nullif(p->>'fecha_documento', '')::date, nullif(trim(p->>'observaciones'), ''))
    returning id, numero into v_ing, v_num;
    insert into public.ingreso_lineas (ingreso_id, linea, orden_linea_id, producto_id, lote, fecha_vencimiento, fecha_fabricacion, cantidad, costo_unitario)
    select v_ing, row_number() over (order by r.orden), l.id, l.producto_id, r.lote, r.vence, r.fabricacion, r.cantidad, l.precio_unitario
    from pg_temp.tmp_rec r join public.orden_compra_lineas l on l.id = r.linea_id where r.cantidad > 0;
    get diagnostics v_n = row_count;
  end if;
  insert into public.compra_diferencias (organizacion_id, localidad_id, orden_id, orden_linea_id, ingreso_id, proveedor_id, producto_id, fecha, tipo, cantidad, valor_unitario, moneda_id, tipo_cambio, serie, documento, observacion, usuario)
  select o.organizacion_id, o.localidad_id, o.id, l.id, v_ing, o.proveedor_id, l.producto_id, v_fecha, r.tipo, r.rechazo, l.precio_unitario, o.moneda_id, o.tipo_cambio, v_serie, v_doc, r.obs, public.com_quien_int()
  from pg_temp.tmp_rec r join public.orden_compra_lineas l on l.id = r.linea_id where r.rechazo > 0;
  get diagnostics v_d = row_count;
  -- La factura la registra Contabilidad en Ingreso de compras: aquí nunca se genera.
  if v_ing is not null and coalesce((p->>'aplicar')::boolean, false) then perform public.procesar_ingreso(v_ing, 'APLICAR', false, null); end if;
  return jsonb_build_object('ingreso_id', v_ing, 'numero', v_num, 'productos', v_n, 'reclamos', v_d, 'estado', (select estado from public.ordenes_compra where id = o.id));
end $$;

-- Lo recibido en un período, producto por producto, y lo que no se aceptó.
create or replace function public.com_rec_historial(p_localidad bigint, p_desde date, p_hasta date) returns jsonb language plpgsql stable set search_path = '' as $$
begin
  if p_hasta - p_desde > 366 then raise exception 'Elige un período de un año o menos.'; end if;
  return jsonb_build_object(
    'ingresos', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'numero', i.numero, 'fecha', i.fecha_ingreso, 'estado', i.estado, 'orden_id', o.id, 'orden', o.numero, 'proveedor_id', i.proveedor_id, 'proveedor', p.nombre_comercial, 'nit', p.nit, 'bodega', b.codigo || ' · ' || b.nombre,
        'documento', concat_ws('-', i.serie, i.documento), 'compra', c.numero, 'usuario', i.usuario, 'en', i.creado_en, 'aplicado_por', i.aplicado_por, 'motivo', i.motivo_anulacion, 'observaciones', i.observaciones, 'simbolo', m.simbolo, 'cambio', public.cambio_a_base(i.moneda_id, i.tipo_cambio),
        'lineas', (select coalesce(jsonb_agg(jsonb_build_object('producto_id', l.producto_id, 'codigo', coalesce(nullif(pr.codigo_producto, ''), pr.codigo::text), 'nombre', pr.nombre, 'lote', l.lote, 'vence', l.fecha_vencimiento, 'cantidad', l.cantidad, 'costo', l.costo_unitario) order by l.linea), '[]'::jsonb) from public.ingreso_lineas l join public.productos pr on pr.id = l.producto_id where l.ingreso_id = i.id)) order by i.numero desc)
      from public.ingresos_compra i join public.ordenes_compra o on o.id = i.orden_id join public.proveedores p on p.id = i.proveedor_id join public.bodegas b on b.id = i.bodega_id join public.monedas m on m.id = i.moneda_id left join public.compras c on c.id = i.compra_id
      where i.localidad_id = p_localidad and i.fecha_ingreso between p_desde and p_hasta), '[]'::jsonb),
    'reclamos', public.com_dif_lista(null, p_localidad, p_desde, p_hasta, false));
end $$;

-- Reclamos de una o varias empresas. Con p_abiertos, los pendientes de cualquier fecha más los del período.
create or replace function public.com_dif_lista(p_org bigint, p_localidad bigint, p_desde date, p_hasta date, p_abiertos boolean default true) returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'loc', d.localidad_id, 'loc_codigo', lo.codigo, 'fecha', d.fecha, 'tipo', d.tipo, 'cantidad', d.cantidad, 'valor_unitario', d.valor_unitario, 'valor', round(d.cantidad * d.valor_unitario, 2), 'cambio', public.cambio_a_base(d.moneda_id, d.tipo_cambio),
    'moneda_id', d.moneda_id, 'producto_id', d.producto_id, 'simbolo', m.simbolo, 'orden', o.numero, 'ingreso_id', d.ingreso_id, 'ingreso', i.numero, 'documento', concat_ws('-', d.serie, d.documento), 'proveedor_id', d.proveedor_id, 'proveedor', p.nombre_comercial, 'nit', p.nit, 'codigo', coalesce(nullif(pr.codigo_producto, ''), pr.codigo::text), 'producto', pr.nombre,
    'observacion', d.observacion, 'estado', d.estado, 'nota_id', d.nota_id, 'nota', n.numero, 'motivo', d.motivo_cierre, 'cerrado_por', d.cerrado_por, 'usuario', d.usuario) order by d.fecha desc, d.id desc), '[]'::jsonb)
  from public.compra_diferencias d join public.localidades lo on lo.id = d.localidad_id join public.ordenes_compra o on o.id = d.orden_id join public.proveedores p on p.id = d.proveedor_id join public.productos pr on pr.id = d.producto_id join public.monedas m on m.id = d.moneda_id
  left join public.ingresos_compra i on i.id = d.ingreso_id left join public.notas_compra n on n.id = d.nota_id
  where (p_localidad is null or d.localidad_id = p_localidad) and (p_org is null or d.organizacion_id = p_org) and (d.fecha between p_desde and p_hasta or (p_abiertos and d.estado = 'PENDIENTE'));
$$;

-- Cierra un reclamo sin nota (el proveedor repuso el producto, o ya no se reclama) o lo abre de nuevo.
create or replace function public.com_dif_cerrar(p_ids bigint[], p_estado text, p_motivo text default null) returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cerrar reclamos.'; end if;
  if p_estado not in ('PENDIENTE', 'REPUESTA', 'DESCARTADA') then raise exception 'Acción no válida.'; end if;
  if p_estado = 'DESCARTADA' and nullif(trim(p_motivo), '') is null then raise exception 'Escribe por qué ya no se reclama.'; end if;
  if exists (select 1 from public.compra_diferencias where id = any (p_ids) and estado = 'ACREDITADA') then raise exception 'Un reclamo ya tiene su nota de crédito: anula primero la nota.'; end if;
  update public.compra_diferencias set estado = p_estado, motivo_cierre = case when p_estado = 'PENDIENTE' then null else nullif(upper(trim(p_motivo)), '') end,
    cerrado_por = case when p_estado = 'PENDIENTE' then null else public.com_quien_int() end, cerrado_en = case when p_estado = 'PENDIENTE' then null else now() end
  where id = any (p_ids) and estado <> p_estado;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'El reclamo ya cambió. Actualiza la pantalla.'; end if;
  return v_n;
end $$;

-- ---------- Notas de crédito ----------
-- Notas registradas del período, notas de la SAT sin registrar y reclamos por acreditar, de una empresa o de toda la organización.
create or replace function public.com_nc_tablero(p_org bigint, p_localidad bigint, p_desde date, p_hasta date) returns jsonb language plpgsql stable set search_path = '' as $$
declare v jsonb; v_locs bigint[];
begin
  if p_org is null and p_localidad is null then raise exception 'Elige la organización o la empresa.'; end if;
  if p_hasta - p_desde > 1100 then raise exception 'Elige un período de tres años o menos.'; end if;
  select array_agg(l.id) into v_locs from public.localidades l where (p_localidad is null or l.id = p_localidad) and (p_org is null or l.organizacion_id = p_org);
  with pv as (select distinct on (p.localidad_id, x.n) p.localidad_id, x.n nit, p.id, p.nombre_comercial from public.proveedores p, lateral (select regexp_replace(upper(p.nit), '[^0-9A-Z]', '', 'g') n) x
              where p.localidad_id = any (v_locs) and x.n not in ('', 'CF') order by p.localidad_id, x.n, (p.estado = 'ACTIVO') desc, p.id),
  nt as (select n.localidad_id, n.numero_autorizacion aut, coalesce(n.serie, '') ser, n.documento doc from public.notas_compra n where n.localidad_id = any (v_locs) and n.estado <> 'ANULADA'),
  s as (select c.id, c.localidad_id, (c.fecha_emision at time zone 'America/Guatemala')::date fecha, c.tipo_dte, upper(coalesce(c.serie, '')) serie, upper(c.numero) numero, upper(c.numero_autorizacion) aut, regexp_replace(upper(c.nit_emisor), '[^0-9A-Z]', '', 'g') nit, c.nombre_emisor, c.moneda, abs(round(c.gran_total, 2)) valor
        from public.carga_sat_lineas c where c.localidad_id = any (v_locs) and c.tipo_dte in ('NCRE', 'NABN', 'NDEB') and not c.anulada and not c.generado and c.gran_total <> 0
          and c.fecha_emision >= (p_desde::timestamp at time zone 'America/Guatemala') and c.fecha_emision < ((p_hasta + 1)::timestamp at time zone 'America/Guatemala')),
  sl as (select s.* from s where not exists (select 1 from nt where nt.localidad_id = s.localidad_id and nt.aut = s.aut) and not exists (select 1 from nt where nt.localidad_id = s.localidad_id and nt.ser = s.serie and nt.doc = s.numero))
  select jsonb_build_object(
    'sat', coalesce((select jsonb_agg(jsonb_build_object('id', sl.id, 'loc', sl.localidad_id, 'loc_codigo', l.codigo, 'fecha', sl.fecha, 'tipo', sl.tipo_dte, 'serie', sl.serie, 'numero', sl.numero, 'aut', sl.aut, 'nit', sl.nit, 'proveedor_id', pv.id, 'proveedor', coalesce(pv.nombre_comercial, sl.nombre_emisor), 'emisor', sl.nombre_emisor, 'moneda', sl.moneda, 'valor', sl.valor) order by sl.fecha desc, sl.id desc)
      from sl join public.localidades l on l.id = sl.localidad_id left join pv on pv.localidad_id = sl.localidad_id and pv.nit = sl.nit), '[]'::jsonb),
    'notas', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'loc', n.localidad_id, 'loc_codigo', l.codigo, 'numero', n.numero, 'tipo', n.tipo, 'fecha', n.fecha, 'documento', concat_ws('-', n.serie, n.documento), 'aut', n.numero_autorizacion, 'proveedor_id', n.proveedor_id, 'proveedor', coalesce(n.proveedor_nombre, p.nombre_comercial), 'nit', coalesce(n.nit, p.nit), 'ajuste', n.tipo_ajuste, 'motivo', n.motivo, 'estado', n.estado,
        'valor', n.valor, 'simbolo', m.simbolo, 'cambio', public.cambio_a_base(n.moneda_id, n.tipo_cambio), 'compra', c.numero, 'factura', concat_ws('-', c.serie, c.documento), 'partida', x.mes || '-' || x.numero, 'usuario', n.usuario) order by n.fecha desc, n.id desc)
      from public.notas_compra n join public.localidades l on l.id = n.localidad_id join public.proveedores p on p.id = n.proveedor_id join public.monedas m on m.id = n.moneda_id left join public.compras c on c.id = n.compra_id left join public.partidas x on x.id = n.partida_id
      where n.localidad_id = any (v_locs) and n.fecha between p_desde and p_hasta), '[]'::jsonb),
    'reclamos', public.com_dif_lista(p_org, p_localidad, p_desde, p_hasta, true)) into v;
  return v;
end $$;

-- Registra la nota del proveedor (de la SAT o escrita a mano), con los reclamos que cubre. Queda VIGENTE: se contabiliza en Notas crédito compras.
create or replace function public.com_nc_registrar(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.carga_sat_lineas; pv public.proveedores; c public.compras; v_loc bigint := (p->>'localidad_id')::bigint; v_ids bigint[]; v_tipo text := 'NOTA DE CRÉDITO';
  v_serie text := nullif(upper(trim(p->>'serie')), ''); v_doc text := nullif(upper(trim(p->>'documento')), ''); v_aut text := nullif(upper(trim(p->>'autorizacion')), ''); v_fecha date := (p->>'fecha')::date; v_valor numeric := round((p->>'valor')::numeric, 2);
  v_mon bigint := (p->>'moneda_id')::bigint; v_cambio numeric := coalesce((p->>'tipo_cambio')::numeric, 1); v_rec numeric := 0; v_id bigint; v_num integer; v_ya integer; v_l integer := 0;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede registrar notas de proveedores.'; end if;
  if (p->>'sat_id') is not null then
    select * into s from public.carga_sat_lineas where id = (p->>'sat_id')::bigint for update;
    if s.id is null or s.tipo_dte not in ('NCRE', 'NABN', 'NDEB') then raise exception 'La nota de la SAT no existe.'; end if;
    if s.anulada then raise exception 'La nota está anulada en la SAT.'; end if;
    v_loc := s.localidad_id; v_serie := nullif(upper(trim(s.serie)), ''); v_doc := upper(trim(s.numero)); v_aut := upper(trim(s.numero_autorizacion)); v_valor := abs(round(s.gran_total, 2));
    v_fecha := (s.fecha_emision at time zone 'America/Guatemala')::date; if s.tipo_dte = 'NDEB' then v_tipo := 'NOTA DE DÉBITO'; end if;
    select id into v_mon from public.monedas where iso = coalesce(nullif(upper(trim(s.moneda)), ''), 'GTQ'); if v_mon is null then raise exception 'La moneda % de la nota no está en el catálogo.', s.moneda; end if;
  end if;
  if v_doc is null then raise exception 'Escribe el número de la nota.'; end if;
  if v_fecha is null or v_fecha > (now() at time zone 'America/Guatemala')::date then raise exception 'Revisa la fecha de la nota.'; end if;
  if coalesce(v_valor, 0) <= 0 then raise exception 'Escribe el valor de la nota.'; end if;
  if v_mon is null or v_cambio <= 0 then raise exception 'Revisa la moneda y el tipo de cambio.'; end if;
  select * into pv from public.proveedores where id = (p->>'proveedor_id')::bigint and localidad_id = v_loc;
  if pv.id is null then raise exception 'Elige el proveedor de la empresa.'; end if;
  if s.id is not null and regexp_replace(upper(coalesce(pv.nit, '')), '[^0-9A-Z]', '', 'g') <> regexp_replace(upper(coalesce(s.nit_emisor, '')), '[^0-9A-Z]', '', 'g') then raise exception 'El NIT del proveedor no es el del emisor de la nota (%).', s.nit_emisor; end if;
  if (p->>'compra_id') is not null then
    select * into c from public.compras where id = (p->>'compra_id')::bigint and localidad_id = v_loc and proveedor_id = pv.id and estado = 'ACTIVA';
    if c.id is null then raise exception 'La factura de referencia no es de ese proveedor o está anulada.'; end if;
    if c.moneda_id <> v_mon then raise exception 'La factura de referencia es de otra moneda.'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('com_nc_registrar'), v_loc::integer);
  select numero into v_ya from public.notas_compra n where n.localidad_id = v_loc and n.estado <> 'ANULADA' and (n.numero_autorizacion = v_aut or (n.proveedor_id = pv.id and coalesce(n.serie, '') = coalesce(v_serie, '') and n.documento = v_doc)) limit 1;
  if v_ya is not null then raise exception 'Esa nota ya está registrada: es la nota %.', v_ya; end if;
  select coalesce(array_agg(x::bigint), '{}') into v_ids from jsonb_array_elements_text(coalesce(p->'reclamos', '[]'::jsonb)) x;
  if cardinality(v_ids) > 0 then
    if v_tipo <> 'NOTA DE CRÉDITO' then raise exception 'Los reclamos solo se acreditan con una nota de crédito.'; end if;
    perform 1 from public.compra_diferencias where id = any (v_ids) for update;
    if (select count(*) from public.compra_diferencias where id = any (v_ids) and estado = 'PENDIENTE' and localidad_id = v_loc and proveedor_id = pv.id and moneda_id = v_mon) <> cardinality(v_ids) then raise exception 'Un reclamo ya se cerró o es de otro proveedor, empresa o moneda. Actualiza la pantalla.'; end if;
    select sum(round(cantidad * valor_unitario, 2)) into v_rec from public.compra_diferencias where id = any (v_ids);
    if v_rec > v_valor then raise exception 'Los reclamos elegidos suman % y la nota es de %: quita alguno.', v_rec, v_valor; end if;
  end if;
  insert into public.notas_compra (organizacion_id, localidad_id, numero, tipo, numero_autorizacion, serie, documento, fecha, moneda_id, tipo_cambio, valor, proveedor_id, proveedor_codigo, proveedor_nombre, nit, compra_id, bodega_id, motivo, tipo_ajuste)
  values (pv.organizacion_id, v_loc, 0, v_tipo, v_aut, v_serie, v_doc, v_fecha, v_mon, v_cambio, v_valor, pv.id, pv.codigo::text, coalesce(nullif(trim(pv.nombre_fiscal), ''), pv.nombre_comercial), pv.nit, c.id, c.bodega_id, p->>'motivo', coalesce(nullif(p->>'tipo_ajuste', ''), 'DEVOLUCIÓN'))
  returning id, numero into v_id, v_num;
  -- Lo reclamado nunca entró al inventario, así que la nota no lo saca.
  insert into public.nota_compra_lineas (nota_id, linea, producto_id, descripcion, cantidad, precio, inventario)
  select v_id, row_number() over (order by d.id), d.producto_id, left(d.tipo || ' · ' || pr.nombre, 200), d.cantidad, d.valor_unitario, false from public.compra_diferencias d join public.productos pr on pr.id = d.producto_id where d.id = any (v_ids);
  get diagnostics v_l = row_count;
  if v_valor > v_rec then
    insert into public.nota_compra_lineas (nota_id, linea, descripcion, cantidad, precio, inventario) values (v_id, v_l + 1, left(coalesce(nullif(trim(p->>'motivo'), ''), p->>'tipo_ajuste', 'NOTA DEL PROVEEDOR'), 200), 1, v_valor - v_rec, false);
  end if;
  update public.compra_diferencias set estado = 'ACREDITADA', nota_id = v_id, cerrado_por = public.com_quien_int(), cerrado_en = now(), motivo_cierre = 'NOTA ' || v_num where id = any (v_ids);
  return jsonb_build_object('id', v_id, 'numero', v_num, 'fecha', v_fecha, 'reclamos', cardinality(v_ids));
end $$;

do $$ declare f text; begin
  foreach f in array array['com_rec_ordenes(bigint)', 'com_rec_orden(bigint)', 'com_rec_guardar(jsonb)', 'com_rec_historial(bigint,date,date)', 'com_dif_lista(bigint,bigint,date,date,boolean)', 'com_dif_cerrar(bigint[],text,text)', 'com_nc_tablero(bigint,bigint,date,date)', 'com_nc_registrar(jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
select 'Compras: recepción de mercadería y notas de crédito de proveedores instaladas.' as resultado;
