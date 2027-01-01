-- 789 · Gestión de Almacenes (2 de 3): procesos.
--   Recibir, ubicar, reservar por FIFO, LIFO, FEFO o LEFO, recolectar, despachar, entregar, reabastecer, contar, cobrar y contabilizar.
--   Necesita el script 788. Se puede ejecutar de nuevo.

-- ---------- 1. Base ----------
create or replace function public.alm_hoy() returns date language sql stable set search_path = '' as $f$ select (now() at time zone 'America/Guatemala')::date $f$;
create or replace function public.alm_quien() returns text language sql stable security definer set search_path = '' as $f$ select coalesce((select upper(p.usuario) from public.perfiles p where p.id = (select auth.uid())), 'SISTEMA') $f$;
-- Exige permiso para operar y ordena las operaciones de la empresa una detrás de otra, para que dos personas no tomen la misma existencia.
create or replace function public.alm_opera_int(p_loc bigint) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v bigint := (select organizacion_id from public.localidades where id = p_loc);
begin
  if v is null or not (v = any (public.alm_editables())) then raise exception 'No tienes permiso para operar los almacenes de esta empresa.' using errcode = '42501'; end if;
  perform pg_advisory_xact_lock(4788, p_loc::integer); return v;
end $f$;
create or replace function public.alm_param_int(p_loc bigint) returns public.alm_parametros language plpgsql security definer set search_path = '' as $f$
declare v public.alm_parametros;
begin
  select * into v from public.alm_parametros where localidad_id = p_loc;
  if v.id is null then insert into public.alm_parametros (organizacion_id, localidad_id) select organizacion_id, id from public.localidades where id = p_loc on conflict (localidad_id) do nothing; select * into v from public.alm_parametros where localidad_id = p_loc; end if;
  return v;
end $f$;
create or replace function public.alm_evento_int(p_doc bigint, p_titulo text, p_texto text, p_clave text) returns void language plpgsql security definer set search_path = '' as $f$
begin
  insert into public.alm_eventos (organizacion_id, localidad_id, documento_id, cliente_id, titulo, texto, visible, usuario, ejemplo)
  select d.organizacion_id, d.localidad_id, d.id, d.cliente_id, p_titulo, p_texto, d.cliente_id is not null and coalesce(((public.alm_param_int(d.localidad_id)).avisos->>p_clave)::boolean, false), public.alm_quien(), d.ejemplo from public.alm_documentos d where d.id = p_doc;
end $f$;
create or replace function public.alm_numero_int(p_loc bigint, p_tipo text) returns integer language sql stable security definer set search_path = '' as $f$ select coalesce(max(numero), 0) + 1 from public.alm_documentos where localidad_id = p_loc and tipo = p_tipo $f$;
-- ¿Cabe en la ubicación, por peso y por volumen? Al sugerir también cuenta lo que ya va en camino.
create or replace function public.alm_cabe_int(p_ubicacion bigint, p_producto bigint, p_cantidad numeric, p_camino boolean default false) returns boolean language sql stable security definer set search_path = '' as $f$
  select (u.peso_max is null or coalesce(x.kg, 0) + p_cantidad * coalesce(a.peso, 0) <= u.peso_max) and (u.volumen_max is null or coalesce(x.m3, 0) + p_cantidad * coalesce(a.largo * a.ancho * a.alto, 0) / 1000000 <= u.volumen_max)
  from public.alm_ubicaciones u left join public.alm_articulos a on a.localidad_id = u.localidad_id and a.producto_id = p_producto
  left join lateral (select sum(e.cantidad * b.peso) kg, sum(e.cantidad * b.largo * b.ancho * b.alto) / 1000000 m3 from (select z.producto_id, z.cantidad from public.alm_existencias z where z.ubicacion_id = u.id and z.cantidad > 0 union all select z.producto_id, z.cantidad from public.alm_tareas z where p_camino and z.hacia_id = u.id and z.estado = 'PENDIENTE' and z.tipo in ('UBICAR', 'REABASTECER')) e join public.alm_articulos b on b.localidad_id = u.localidad_id and b.producto_id = e.producto_id) x on true
  where u.id = p_ubicacion
$f$;
create or replace function public.alm_entra_int(p_ubicacion bigint, p_producto bigint, p_cliente bigint, p_lote text, p_serie text, p_vence date, p_paleta text, p_cantidad numeric, p_costo numeric, p_recibo bigint, p_ingreso timestamptz, p_tipo text, p_doc bigint, p_nota text, p_ejemplo boolean, p_reserva numeric default 0) returns bigint language plpgsql security definer set search_path = '' as $f$
declare u public.alm_ubicaciones; v bigint; v_s text := upper(btrim(coalesce(p_serie, ''))); v_l text := upper(btrim(coalesce(p_lote, '')));
begin
  select * into u from public.alm_ubicaciones where id = p_ubicacion; if u.id is null or not u.activo then raise exception 'La ubicación no existe o está desactivada.'; end if;
  if not public.alm_cabe_int(p_ubicacion, p_producto, p_cantidad) then raise exception 'No cabe en la ubicación %: supera su peso o su volumen máximo.', u.codigo; end if;
  if v_s <> '' and exists (select 1 from public.alm_existencias e where e.localidad_id = u.localidad_id and e.producto_id = p_producto and e.serie = v_s and e.cantidad > 0) then raise exception 'El número de serie % ya está en existencia.', v_s; end if;
  if v_s <> '' and p_cantidad <> 1 then raise exception 'Cada número de serie es una sola unidad.'; end if;
  insert into public.alm_existencias as e (organizacion_id, localidad_id, bodega_id, ubicacion_id, producto_id, cliente_id, lote, serie, vence, paleta, cantidad, reservada, costo, ingreso, recibo_id, ejemplo)
  values (u.organizacion_id, u.localidad_id, u.bodega_id, u.id, p_producto, p_cliente, v_l, v_s, p_vence, upper(btrim(coalesce(p_paleta, ''))), p_cantidad, p_reserva, coalesce(p_costo, 0), coalesce(p_ingreso, now()), p_recibo, coalesce(p_ejemplo, false))
  on conflict (ubicacion_id, producto_id, cliente_id, lote, serie, vence, paleta, recibo_id) do update set costo = round((e.cantidad * e.costo + excluded.cantidad * excluded.costo) / (e.cantidad + excluded.cantidad), 4), ingreso = case when e.cantidad = 0 then excluded.ingreso else least(e.ingreso, excluded.ingreso) end, cantidad = e.cantidad + excluded.cantidad, reservada = e.reservada + excluded.reservada
  returning id into v;
  insert into public.alm_movimientos (organizacion_id, localidad_id, bodega_id, tipo, producto_id, ubicacion_id, cantidad, costo, cliente_id, lote, serie, vence, paleta, documento_id, nota, usuario, ejemplo)
  values (u.organizacion_id, u.localidad_id, u.bodega_id, p_tipo, p_producto, u.id, p_cantidad, coalesce(p_costo, 0), p_cliente, v_l, v_s, p_vence, upper(btrim(coalesce(p_paleta, ''))), p_doc, p_nota, public.alm_quien(), coalesce(p_ejemplo, false));
  return v;
end $f$;
create or replace function public.alm_sale_int(p_existencia bigint, p_cantidad numeric, p_libera numeric, p_tipo text, p_doc bigint, p_nota text) returns public.alm_existencias language plpgsql security definer set search_path = '' as $f$
declare e public.alm_existencias;
begin
  select * into e from public.alm_existencias where id = p_existencia for update; if e.id is null then raise exception 'La existencia ya no está disponible.'; end if;
  if not (p_cantidad > 0) then raise exception 'La cantidad debe ser mayor que cero.'; end if;
  if p_cantidad > e.cantidad - e.reservada + p_libera then raise exception 'Solo hay % disponible en la ubicación %.', e.cantidad - e.reservada + p_libera, (select codigo from public.alm_ubicaciones where id = e.ubicacion_id); end if;
  update public.alm_existencias set cantidad = cantidad - p_cantidad, reservada = greatest(0, reservada - p_libera) where id = e.id;
  insert into public.alm_movimientos (organizacion_id, localidad_id, bodega_id, tipo, producto_id, ubicacion_id, cantidad, costo, cliente_id, lote, serie, vence, paleta, documento_id, nota, usuario, ejemplo)
  values (e.organizacion_id, e.localidad_id, e.bodega_id, p_tipo, e.producto_id, e.ubicacion_id, -p_cantidad, e.costo, e.cliente_id, e.lote, e.serie, e.vence, e.paleta, p_doc, p_nota, public.alm_quien(), e.ejemplo);
  return e;
end $f$;
create or replace function public.alm_mover_int(p_existencia bigint, p_hacia bigint, p_cantidad numeric, p_libera numeric, p_reserva boolean, p_tipo text, p_doc bigint, p_nota text, p_paleta text default null) returns bigint language plpgsql security definer set search_path = '' as $f$
declare e public.alm_existencias; u public.alm_ubicaciones;
begin
  select * into u from public.alm_ubicaciones where id = p_hacia; select * into e from public.alm_existencias where id = p_existencia;
  if u.id is null or e.id is null or u.localidad_id <> e.localidad_id then raise exception 'Elige una ubicación de la misma empresa.'; end if;
  if u.id = e.ubicacion_id then raise exception 'La mercadería ya está en la ubicación %.', u.codigo; end if;
  if u.bloqueada then raise exception 'La ubicación % está bloqueada.', u.codigo; end if;
  e := public.alm_sale_int(p_existencia, p_cantidad, p_libera, p_tipo, p_doc, p_nota);
  return public.alm_entra_int(u.id, e.producto_id, e.cliente_id, e.lote, e.serie, e.vence, coalesce(p_paleta, e.paleta), p_cantidad, e.costo, e.recibo_id, e.ingreso, p_tipo, p_doc, p_nota, e.ejemplo, case when p_reserva then p_cantidad else 0 end);
end $f$;
-- Dónde conviene guardar: primero las reglas, luego la ubicación fija del artículo, luego donde ya hay del mismo y al final la primera libre.
create or replace function public.alm_sugerir_int(p_bodega bigint, p_producto bigint, p_cliente bigint, p_cantidad numeric) returns bigint language plpgsql stable security definer set search_path = '' as $f$
declare v bigint; r record; v_loc bigint := (select localidad_id from public.bodegas where id = p_bodega); v_cla bigint := (select clasificacion_id from public.productos where id = p_producto); a public.alm_articulos;
begin
  for r in select * from public.alm_reglas x where x.localidad_id = v_loc and x.tipo = 'UBICACIÓN' and x.activo and (x.cliente_id is null or x.cliente_id = p_cliente) and (x.producto_id is null or x.producto_id = p_producto) and (x.clasificacion_id is null or x.clasificacion_id = v_cla) and p_cantidad >= x.cantidad_min and (x.desde is null or x.desde <= public.alm_hoy()) and (x.hasta is null or x.hasta >= public.alm_hoy()) order by x.prioridad, x.id loop
    select u.id into v from public.alm_ubicaciones u where u.bodega_id = p_bodega and u.activo and not u.bloqueada and (u.id = r.ubicacion_id or (r.ubicacion_id is null and u.zona = r.zona)) and public.alm_cabe_int(u.id, p_producto, p_cantidad, true)
      order by exists (select 1 from public.alm_existencias e where e.ubicacion_id = u.id and e.cantidad > 0 and e.producto_id <> p_producto), u.secuencia, u.codigo limit 1;
    if v is not null then return v; end if;
  end loop;
  select * into a from public.alm_articulos where localidad_id = v_loc and producto_id = p_producto;
  select u.id into v from public.alm_ubicaciones u where u.id = a.ubicacion_id and u.bodega_id = p_bodega and u.activo and not u.bloqueada and public.alm_cabe_int(u.id, p_producto, p_cantidad, true) and (a.maximo = 0 or coalesce((select sum(e.cantidad) from public.alm_existencias e where e.ubicacion_id = u.id and e.producto_id = p_producto), 0) + coalesce((select sum(z.cantidad) from public.alm_tareas z where z.hacia_id = u.id and z.producto_id = p_producto and z.estado = 'PENDIENTE'), 0) + p_cantidad <= a.maximo);
  if v is not null then return v; end if;
  select u.id into v from public.alm_ubicaciones u where u.bodega_id = p_bodega and u.activo and not u.bloqueada and u.zona in ('ALMACENAMIENTO', 'REABASTO') and public.alm_cabe_int(u.id, p_producto, p_cantidad, true)
    order by not exists (select 1 from public.alm_existencias e where e.ubicacion_id = u.id and e.cantidad > 0 and e.producto_id = p_producto), exists (select 1 from public.alm_existencias e where e.ubicacion_id = u.id and e.cantidad > 0 union all select 1 from public.alm_tareas z where z.hacia_id = u.id and z.estado = 'PENDIENTE' and z.tipo = 'UBICAR'), u.secuencia, u.codigo limit 1;
  return v;
end $f$;
-- Cargos automáticos según las tarifas: la del cliente manda sobre la general del mismo concepto.
create or replace function public.alm_cargar_evento_int(p_doc bigint, p_base text, p_cantidad numeric) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.alm_documentos;
begin
  select * into d from public.alm_documentos where id = p_doc; if d.cliente_id is null or not (p_cantidad > 0) or not (public.alm_param_int(d.localidad_id)).cargos_auto then return; end if;
  insert into public.alm_cargos (organizacion_id, localidad_id, cliente_id, fecha, concepto, cantidad, tarifa, monto, moneda_id, documento_id, tarifa_id, clave, ejemplo)
  select d.organizacion_id, d.localidad_id, d.cliente_id, public.alm_hoy(), t.concepto, p_cantidad, t.tarifa, greatest(round(p_cantidad * t.tarifa, 2), t.minimo), t.moneda_id, d.id, t.id, case when p_base like 'UNIDAD%' then null else p_base || ':' || d.id || ':' || t.id end, d.ejemplo
  from public.alm_tarifas t where t.localidad_id = d.localidad_id and t.activo and t.base = p_base and (t.cliente_id = d.cliente_id or (t.cliente_id is null and not exists (select 1 from public.alm_tarifas z where z.localidad_id = t.localidad_id and z.activo and z.base = t.base and z.concepto = t.concepto and z.cliente_id = d.cliente_id)))
  on conflict (localidad_id, clave) where clave is not null and estado <> 'ANULADO' do nothing;
end $f$;

-- ---------- 2. Documentos ----------
-- Precio de venta: el del cliente en el catálogo, con la regla que le toca; nunca baja solo del mínimo del artículo.
create or replace function public.alm_precio(p_loc bigint, p_producto bigint, p_cliente bigint, p_cantidad numeric) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare v_base numeric; v numeric; r public.alm_reglas; v_min numeric; v_cla bigint;
begin
  if not ((select organizacion_id from public.localidades where id = p_loc) = any (public.alm_organizaciones())) then raise exception 'No tienes acceso a esta empresa.'; end if;
  select x.precio into v_base from public.producto_precios x where x.localidad_id = p_loc and x.producto_id = p_producto order by (x.tipo_precio_id = (select tipo_precio_id from public.clientes where id = p_cliente)) desc nulls last, x.tipo_precio_id limit 1;
  select clasificacion_id into v_cla from public.productos where id = p_producto and localidad_id = p_loc; select precio_minimo into v_min from public.alm_articulos where localidad_id = p_loc and producto_id = p_producto;
  select * into r from public.alm_reglas x where x.localidad_id = p_loc and x.tipo = 'PRECIO' and x.activo and (x.cliente_id is null or x.cliente_id = p_cliente) and (x.producto_id is null or x.producto_id = p_producto) and (x.clasificacion_id is null or x.clasificacion_id = v_cla) and p_cantidad >= x.cantidad_min and (x.desde is null or x.desde <= public.alm_hoy()) and (x.hasta is null or x.hasta >= public.alm_hoy()) order by x.prioridad, x.cantidad_min desc, x.id limit 1;
  v := coalesce(r.precio, round(coalesce(v_base, 0) * (1 - coalesce(r.descuento_pct, 0) / 100), 2)); if coalesce(v_min, 0) > v then v := v_min; end if;
  return jsonb_build_object('precio', v, 'base', coalesce(v_base, 0), 'minimo', coalesce(v_min, 0), 'regla', r.nombre);
end $f$;
create or replace function public.alm_doc_guardar_int(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_loc bigint := (p->>'localidad_id')::bigint; v_id bigint := (p->>'id')::bigint; v_tipo text := p->>'tipo'; v_org bigint; d public.alm_documentos; l record; v_cli bigint := (p->>'cliente_id')::bigint; v_tc numeric := coalesce((p->>'tipo_cambio')::numeric, 1); v_cond uuid := (p->>'conductor_id')::uuid; v_mon bigint; v_ords bigint[]; n integer;
begin
  select organizacion_id into v_org from public.localidades where id = v_loc;
  if v_id is not null then
    select * into d from public.alm_documentos where id = v_id and localidad_id = v_loc for update; if d.id is null then raise exception 'El documento no existe.'; end if; v_tipo := d.tipo;
    if d.estado not in ('ESPERADO', 'PENDIENTE', 'PROGRAMADA', 'ABIERTO') or exists (select 1 from public.alm_lineas x where x.documento_id = v_id and (x.asignada > 0 or x.hecha > 0)) then raise exception 'El documento % está %: ya no se modifica.', d.numero, lower(d.estado); end if;
  end if;
  if v_tipo not in ('RECIBO', 'ORDEN', 'RECOLECCIÓN', 'EMBARQUE') then raise exception 'Elige el tipo de documento.'; end if;
  if not exists (select 1 from public.bodegas b where b.id = (p->>'bodega_id')::bigint and b.localidad_id = v_loc) then raise exception 'Elige una bodega de esta empresa.'; end if;
  if v_cli is not null and not exists (select 1 from public.clientes c where c.id = v_cli and c.localidad_id = v_loc) then raise exception 'El cliente no es de esta empresa.'; end if;
  if (p->>'proveedor_id') is not null and not exists (select 1 from public.proveedores c where c.id = (p->>'proveedor_id')::bigint and c.localidad_id = v_loc) then raise exception 'El proveedor no es de esta empresa.'; end if;
  if v_cond is not null and not exists (select 1 from public.perfiles c where c.id = v_cond and c.activo and (c.es_global or c.organizacion_id = v_org)) then raise exception 'Elige un conductor de esta organización.'; end if;
  if v_tipo in ('ORDEN', 'RECOLECCIÓN') and v_cli is null and nullif(btrim(p->>'tercero'), '') is null then raise exception 'Escribe el cliente.'; end if;
  if v_tipo <> 'EMBARQUE' and jsonb_array_length(coalesce(p->'lineas', '[]')) = 0 then raise exception 'Agrega al menos un producto.'; end if;
  v_mon := coalesce((p->>'moneda_id')::bigint, (select id from public.monedas where iso = 'GTQ' order by id limit 1)); if (select iso from public.monedas where id = v_mon) = 'GTQ' then v_tc := 1; end if;
  if v_id is null then
    insert into public.alm_documentos (organizacion_id, localidad_id, bodega_id, tipo, numero, fecha, estado, origen, origen_id, ejemplo) values (v_org, v_loc, (p->>'bodega_id')::bigint, v_tipo, public.alm_numero_int(v_loc, v_tipo), coalesce((p->>'fecha')::date, public.alm_hoy()),
      case v_tipo when 'RECIBO' then 'ESPERADO' when 'EMBARQUE' then 'ABIERTO' else 'PENDIENTE' end, coalesce(p->>'origen', 'PANTALLA'), (p->>'origen_id')::bigint, coalesce((p->>'ejemplo')::boolean, false)) returning * into d; v_id := d.id;
  end if;
  update public.alm_documentos set bodega_id = (p->>'bodega_id')::bigint, fecha = coalesce((p->>'fecha')::date, fecha), compromiso = (p->>'compromiso')::date, cliente_id = v_cli, proveedor_id = (p->>'proveedor_id')::bigint, tercero = left(coalesce(nullif(btrim(p->>'tercero'), ''), (select nombre from public.clientes where id = v_cli), (select nombre_comercial from public.proveedores where id = (p->>'proveedor_id')::bigint)), 200),
    referencia = nullif(left(btrim(p->>'referencia'), 100), ''), cruce = coalesce((p->>'cruce')::boolean, false), prioridad = coalesce((p->>'prioridad')::integer, 3), moneda_id = v_mon, tipo_cambio = v_tc, direccion = nullif(left(btrim(p->>'direccion'), 400), ''), contacto = nullif(left(btrim(p->>'contacto'), 150), ''), telefono = nullif(left(btrim(p->>'telefono'), 40), ''),
    transportista = nullif(left(btrim(p->>'transportista'), 150), ''), placa = nullif(upper(left(btrim(p->>'placa'), 20)), ''), guia = nullif(left(btrim(p->>'guia'), 60), ''), sello = nullif(left(btrim(p->>'sello'), 60), ''), conductor_id = v_cond, conductor = coalesce((select nombre from public.perfiles where id = v_cond), nullif(left(btrim(p->>'conductor'), 150), '')), observaciones = nullif(left(btrim(p->>'observaciones'), 1000), ''),
    estado = case when v_tipo = 'RECOLECCIÓN' then case when v_cond is null then 'PENDIENTE' else 'PROGRAMADA' end else estado end where id = v_id;
  if v_tipo <> 'EMBARQUE' then
    delete from public.alm_lineas where documento_id = v_id; n := 0;
    for l in select * from jsonb_to_recordset(p->'lineas') as x(producto_id bigint, descripcion text, cantidad numeric, precio numeric, costo numeric, lote text, serie text, vence date, bultos integer, peso numeric, largo numeric, ancho numeric, alto numeric) loop
      n := n + 1; if not (l.cantidad > 0) then raise exception 'La línea % necesita una cantidad mayor que cero.', n; end if;
      if l.producto_id is null and v_tipo <> 'RECOLECCIÓN' then raise exception 'La línea % necesita un producto del catálogo.', n; end if;
      if l.producto_id is not null and not exists (select 1 from public.productos x where x.id = l.producto_id and x.localidad_id = v_loc) then raise exception 'El producto de la línea % no es de esta empresa.', n; end if;
      if v_tipo = 'ORDEN' and round(coalesce(l.precio, 0) * v_tc, 2) < coalesce((select a.precio_minimo from public.alm_articulos a where a.localidad_id = v_loc and a.producto_id = l.producto_id), 0) and not (coalesce((p->>'autoriza_precio')::boolean, false) and public.puede_editar_catalogos()) and coalesce(p->>'origen', '') not in ('PORTAL', 'PENDIENTE', 'RECIBO', 'COTIZACIÓN') then
        raise exception 'La línea % está por debajo del precio mínimo del artículo. Solo un administrador puede autorizarla.', n; end if;
      insert into public.alm_lineas (documento_id, linea, producto_id, descripcion, cantidad, precio, costo, lote, serie, vence, bultos, peso, largo, ancho, alto)
      values (v_id, n, l.producto_id, left(coalesce(nullif(btrim(l.descripcion), ''), (select nombre from public.productos where id = l.producto_id), 'Carga'), 300), l.cantidad, coalesce(l.precio, 0), coalesce(l.costo, 0), nullif(upper(btrim(l.lote)), ''), nullif(upper(btrim(l.serie)), ''), l.vence, l.bultos, l.peso, l.largo, l.ancho, l.alto);
    end loop;
    update public.alm_documentos set total = (select coalesce(sum(round(x.cantidad * case when v_tipo = 'RECIBO' then x.costo else x.precio end, 2)), 0) from public.alm_lineas x where x.documento_id = v_id) where id = v_id;
  else
    select coalesce(array_agg(x::bigint), '{}') into v_ords from jsonb_array_elements_text(coalesce(p->'ordenes', '[]')) x;
    if exists (select 1 from unnest(v_ords) o left join public.alm_documentos z on z.id = o and z.localidad_id = v_loc and z.tipo = 'ORDEN' and z.estado in ('PENDIENTE', 'ASIGNADA', 'RECOLECTADA') and (z.embarque_id is null or z.embarque_id = v_id) where z.id is null) then raise exception 'Una de las órdenes ya se despachó, se anuló o está en otro embarque.'; end if;
    update public.alm_documentos set embarque_id = null where embarque_id = v_id and not (id = any (v_ords)); update public.alm_documentos set embarque_id = v_id where id = any (v_ords);
    update public.alm_documentos set total = (select coalesce(sum(round(z.total * z.tipo_cambio, 2)), 0) from public.alm_documentos z where z.embarque_id = v_id) where id = v_id;
  end if;
  if v_tipo = 'RECOLECCIÓN' then
    update public.alm_tareas set estado = 'ANULADA' where documento_id = v_id and estado = 'PENDIENTE';
    insert into public.alm_tareas (organizacion_id, localidad_id, bodega_id, tipo, documento_id, cantidad, prioridad, perfil_id, perfil_nombre, ejemplo) select d.organizacion_id, v_loc, (p->>'bodega_id')::bigint, 'RECOGER', v_id, (select sum(cantidad) from public.alm_lineas where documento_id = v_id), coalesce((p->>'prioridad')::integer, 3), v_cond, (select nombre from public.perfiles where id = v_cond), d.ejemplo;
  end if;
  return v_id;
end $f$;
create or replace function public.alm_doc_guardar(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v bigint; v_nuevo boolean := (p->>'id') is null; d public.alm_documentos;
begin
  perform public.alm_opera_int((p->>'localidad_id')::bigint); v := public.alm_doc_guardar_int(p - 'origen' - 'origen_id' - 'ejemplo' || jsonb_build_object('origen', case when p->>'origen' = 'EDI' then 'EDI' else 'PANTALLA' end));
  select * into d from public.alm_documentos where id = v;
  if v_nuevo then
    perform public.alm_evento_int(v, case d.tipo when 'RECIBO' then 'Entrante anunciado' when 'ORDEN' then 'Orden registrada' when 'EMBARQUE' then 'Embarque abierto' else 'Recolección solicitada' end, null, case d.tipo when 'RECIBO' then 'recibo' when 'ORDEN' then 'orden' when 'EMBARQUE' then 'embarque' else 'recoleccion' end);
    if d.tipo = 'ORDEN' and (public.alm_param_int(d.localidad_id)).asignar_auto then perform public.alm_asignar_int(v); end if;
  end if; return v;
end $f$;
-- Crea el documento con lo que ya está registrado: cotización, orden de compra, recolección o recibo.
create or replace function public.alm_doc_crear_desde(p_loc bigint, p_origen text, p_id bigint, p_bodega bigint) returns bigint language plpgsql security definer set search_path = '' as $f$
declare j jsonb; v bigint; c record; v_tipo text := case when p_origen in ('ORDEN DE COMPRA', 'RECOLECCIÓN', 'IMPORTACIÓN') or (p_origen = 'TRASLADO' and exists (select 1 from public.documentos_inventario where id = p_id and bodega_destino_id = p_bodega)) then 'RECIBO' else 'ORDEN' end;
begin
  perform public.alm_opera_int(p_loc);
  select id into v from public.alm_documentos where localidad_id = p_loc and tipo = v_tipo and origen = p_origen and origen_id = p_id and estado <> 'ANULADO' and not ejemplo and (p_origen <> 'ORDEN DE COMPRA' or estado in ('ESPERADO', 'PARCIAL')) limit 1;
  if v is not null then raise exception 'Ya se creó el documento % con ese origen.', (select numero from public.alm_documentos where id = v); end if;
  if p_origen = 'COTIZACIÓN' then
    select * into c from public.cotizaciones_venta where id = p_id and localidad_id = p_loc; if c.id is null or c.estado in ('RECHAZADA', 'ANULADA') then raise exception 'La cotización no está disponible.'; end if;
    j := jsonb_build_object('cliente_id', c.cliente_id, 'tercero', c.nombre, 'referencia', 'Cotización ' || c.numero, 'direccion', c.direccion, 'contacto', c.contacto, 'telefono', c.telefono, 'autoriza_precio', true,
      'lineas', (select jsonb_agg(jsonb_build_object('producto_id', l.producto_id, 'descripcion', l.descripcion, 'cantidad', l.cantidad, 'precio', round(l.precio * (1 - l.descuento_pct / 100), 4)) order by l.linea) from public.cotizacion_venta_lineas l where l.cotizacion_id = p_id and l.producto_id is not null));
  elsif p_origen = 'ORDEN DE COMPRA' then
    select * into c from public.ordenes_compra where id = p_id and localidad_id = p_loc; if c.id is null or c.estado not in ('APROBADA', 'RECIBIDA PARCIAL', 'AUTORIZADA') then raise exception 'La orden de compra no está autorizada o ya se recibió.'; end if;
    j := jsonb_build_object('proveedor_id', c.proveedor_id, 'referencia', 'Orden de compra ' || c.folio, 'compromiso', c.fecha_entrega, 'moneda_id', c.moneda_id, 'tipo_cambio', coalesce(nullif(c.tipo_cambio, 0), 1),
      'lineas', (select jsonb_agg(jsonb_build_object('producto_id', l.producto_id, 'cantidad', l.saldo, 'costo', l.precio_unitario) order by l.linea) from public.orden_lineas_saldo l where l.orden_id = p_id and l.aprueba and l.saldo > 0));
  elsif p_origen = 'FACTURA' then
    select * into c from public.facturas_venta where id = p_id and localidad_id = p_loc; if c.id is null or c.estado <> 'FACTURADA' then raise exception 'La factura no existe o está anulada.'; end if;
    j := jsonb_build_object('cliente_id', c.cliente_id, 'tercero', c.nombre, 'referencia', 'Factura ' || coalesce(nullif(concat_ws('-', c.serie, c.numero_dte), ''), c.numero::text), 'direccion', coalesce(c.direccion_envio, c.envio_direccion, c.direccion), 'contacto', c.contacto, 'telefono', c.telefono, 'autoriza_precio', true,
      'lineas', (select jsonb_agg(jsonb_build_object('producto_id', l.producto_id, 'descripcion', l.descripcion, 'cantidad', l.cantidad, 'precio', l.precio, 'lote', (select e.lote from public.alm_existencias e where e.bodega_id = p_bodega and e.producto_id = l.producto_id and e.cantidad > 0 and nullif(btrim(l.lote), '') is not null and upper(e.lote) = upper(btrim(l.lote)) limit 1)) order by l.linea) from public.factura_venta_lineas l where l.factura_id = p_id and l.producto_id is not null and l.cantidad > 0));
  elsif p_origen = 'ENVÍO' then
    select * into c from public.envios_venta where id = p_id and localidad_id = p_loc; if c.id is null or c.estado = 'ANULADO' then raise exception 'El envío no existe o está anulado.'; end if;
    j := jsonb_build_object('cliente_id', c.cliente_id, 'tercero', c.nombre, 'referencia', 'Envío ' || c.numero, 'direccion', c.direccion, 'contacto', c.contacto, 'telefono', c.telefono, 'autoriza_precio', true,
      'lineas', (select jsonb_agg(jsonb_build_object('producto_id', l.producto_id, 'descripcion', l.descripcion, 'cantidad', l.cantidad, 'precio', l.precio, 'lote', (select e.lote from public.alm_existencias e where e.bodega_id = p_bodega and e.producto_id = l.producto_id and e.cantidad > 0 and nullif(btrim(l.lote), '') is not null and upper(e.lote) = upper(btrim(l.lote)) limit 1)) order by l.linea) from public.envio_venta_lineas l where l.envio_id = p_id and l.producto_id is not null and l.cantidad > 0));
  elsif p_origen = 'IMPORTACIÓN' then
    select * into c from public.com_polizas where id = p_id and localidad_id = p_loc; if c.id is null or c.estado in ('ANULADA', 'REVERSADA') then raise exception 'La póliza de importación no está disponible.'; end if;
    j := jsonb_build_object('proveedor_id', c.proveedor_id, 'tercero', c.proveedor_nombre, 'referencia', 'Importación ' || c.numero, 'compromiso', c.fecha_llegada,
      'lineas', (select jsonb_agg(jsonb_build_object('producto_id', l.producto_id, 'descripcion', l.descripcion, 'cantidad', l.cantidad, 'costo', l.costo_unitario_q, 'lote', l.lote, 'vence', l.fecha_vencimiento) order by l.linea) from public.com_poliza_lineas l where l.poliza_id = p_id and l.producto_id is not null and l.cantidad > 0));
  elsif p_origen in ('TRASLADO', 'DESPACHO') then
    select * into c from public.documentos_inventario where id = p_id and localidad_id = p_loc and tipo = p_origen; if c.id is null or c.estado = 'ANULADO' then raise exception 'El documento de Inventarios no existe o está anulado.'; end if;
    if p_bodega not in (c.bodega_id, coalesce(c.bodega_destino_id, c.bodega_id)) then raise exception 'Elige la bodega de origen o la de destino del documento.'; end if;
    j := jsonb_build_object('tercero', case when p_origen = 'TRASLADO' then (select nombre from public.bodegas where id = case when v_tipo = 'RECIBO' then c.bodega_id else c.bodega_destino_id end) else coalesce(c.receptor, c.descripcion, 'Despacho de inventario') end, 'referencia', initcap(p_origen) || ' ' || c.numero, 'direccion', c.direccion_entrega, 'autoriza_precio', true,
      'lineas', (select jsonb_agg(jsonb_build_object('producto_id', l.producto_id, 'cantidad', l.cantidad, 'costo', coalesce(l.costo_unitario, 0), 'lote', l.lote, 'vence', l.fecha_vencimiento) order by l.linea) from public.documento_inventario_lineas l where l.documento_id = p_id and l.cantidad > 0));
  elsif p_origen in ('RECIBO', 'RECOLECCIÓN') then
    select * into c from public.alm_documentos where id = p_id and localidad_id = p_loc and tipo = p_origen and estado <> 'ANULADO'; if c.id is null then raise exception 'El documento de origen no existe.'; end if;
    j := jsonb_build_object('cliente_id', c.cliente_id, 'tercero', c.tercero, 'referencia', initcap(p_origen) || ' ' || c.numero, 'direccion', case when p_origen = 'RECIBO' then c.direccion end, 'contacto', c.contacto, 'telefono', c.telefono, 'autoriza_precio', true, 'ejemplo', c.ejemplo,
      'lineas', (select jsonb_agg(jsonb_build_object('producto_id', l.producto_id, 'descripcion', l.descripcion, 'cantidad', case when p_origen = 'RECIBO' then l.hecha else l.cantidad end, 'lote', l.lote, 'serie', l.serie, 'vence', l.vence, 'bultos', l.bultos, 'peso', l.peso, 'precio', l.precio, 'costo', l.costo) order by l.linea) from public.alm_lineas l where l.documento_id = p_id and l.producto_id is not null and (p_origen <> 'RECIBO' or l.hecha > 0)));
  else raise exception 'Elige de dónde se crea.'; end if;
  if j->'lineas' is null or jsonb_typeof(j->'lineas') = 'null' then raise exception 'No hay líneas con producto del catálogo por cargar.'; end if;
  v := public.alm_doc_guardar_int(j || jsonb_build_object('localidad_id', p_loc, 'tipo', v_tipo, 'bodega_id', p_bodega, 'origen', p_origen, 'origen_id', p_id));
  perform public.alm_evento_int(v, case v_tipo when 'RECIBO' then 'Entrante anunciado' else 'Orden registrada' end, j->>'referencia', case v_tipo when 'RECIBO' then 'recibo' else 'orden' end);
  if v_tipo = 'ORDEN' and (public.alm_param_int(p_loc)).asignar_auto then perform public.alm_asignar_int(v); end if; return v;
end $f$;

-- ---------- 3. Recibir ----------
-- Costo completo en quetzales: el de compra más la parte que le toca de flete, seguro, aduana y otros gastos, según su valor.
create or replace function public.alm_costo_int(p_doc bigint, p_producto bigint) returns numeric language sql stable security definer set search_path = '' as $f$
  with d as (select * from public.alm_documentos where id = p_doc), g as (select coalesce(sum((x->>'monto')::numeric), 0) t from d, jsonb_array_elements(d.costos) x), l as (select producto_id, sum(cantidad) q, sum(cantidad * costo) * (select tipo_cambio from d) v from public.alm_lineas where documento_id = p_doc group by 1), s as (select sum(q) q, sum(v) v from l)
  select round((l.v + g.t * case when s.v > 0 then l.v / s.v else l.q / s.q end) / l.q, 4) from l, g, s where l.producto_id = p_producto
$f$;
create or replace function public.alm_recibo_costos_guardar(p_doc bigint, p_costos jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.alm_documentos;
begin
  select * into d from public.alm_documentos where id = p_doc and tipo = 'RECIBO'; if d.id is null or d.estado = 'ANULADO' then raise exception 'El recibo no existe o está anulado.'; end if; perform public.alm_opera_int(d.localidad_id);
  if exists (select 1 from jsonb_array_elements(p_costos) x where not ((x->>'monto')::numeric >= 0) or nullif(btrim(x->>'concepto'), '') is null) then raise exception 'Cada gasto necesita su concepto y un monto válido.'; end if;
  update public.alm_documentos set costos = p_costos where id = p_doc;
  update public.alm_existencias e set costo = public.alm_costo_int(p_doc, e.producto_id) where e.recibo_id = p_doc and e.cantidad > 0;
end $f$;
create or replace function public.alm_recibir_int(p_doc bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.alm_documentos; u public.alm_ubicaciones; r record; l public.alm_lineas; a public.alm_articulos; s text; v_ex bigint; v_sug bigint; v_series text[]; v_tot numeric := 0; v_zona text; o record;
begin
  select * into d from public.alm_documentos where id = p_doc for update; if d.tipo <> 'RECIBO' or d.estado not in ('ESPERADO', 'PARCIAL') then raise exception 'El recibo % está %.', d.numero, lower(d.estado); end if;
  for r in select * from jsonb_to_recordset(p->'lineas') as x(id bigint, cantidad numeric, lote text, vence date, series jsonb, paleta text, ubicacion_id bigint, peso numeric, largo numeric, ancho numeric, alto numeric) where coalesce(x.cantidad, 0) > 0 loop
    select * into l from public.alm_lineas where id = r.id and documento_id = d.id for update; if l.id is null then raise exception 'La línea no es de este recibo.'; end if;
    select * into a from public.alm_articulos where localidad_id = d.localidad_id and producto_id = l.producto_id;
    if a.control_lote and nullif(btrim(coalesce(r.lote, l.lote)), '') is null then raise exception '%: escribe el número de lote.', l.descripcion; end if; if a.control_vence and coalesce(r.vence, l.vence) is null then raise exception '%: escribe la fecha de vencimiento.', l.descripcion; end if;
    select array_agg(upper(btrim(x))) into v_series from jsonb_array_elements_text(coalesce(r.series, '[]')) x where btrim(x) <> ''; if v_series is null and l.serie is not null and r.cantidad = 1 then v_series := array[l.serie]; end if;
    if a.control_serie and coalesce(array_length(v_series, 1), 0) <> r.cantidad then raise exception '%: escribe % números de serie (llevas %).', l.descripcion, r.cantidad, coalesce(array_length(v_series, 1), 0); end if;
    u := null; select * into u from public.alm_ubicaciones where id = r.ubicacion_id and bodega_id = d.bodega_id; v_zona := case when d.cruce then 'CRUCE' else 'RECEPCIÓN' end;
    if u.id is null then select * into u from public.alm_ubicaciones where bodega_id = d.bodega_id and zona = v_zona and activo and not bloqueada order by secuencia, codigo limit 1; end if;
    if u.id is null then raise exception 'La bodega no tiene una ubicación de %: créala en «Ubicaciones y zonas».', lower(v_zona); end if;
    foreach s in array coalesce(case when a.control_serie or v_series is not null then v_series end, array['']) loop
      v_ex := public.alm_entra_int(u.id, l.producto_id, d.cliente_id, coalesce(r.lote, l.lote), s, coalesce(r.vence, l.vence), r.paleta, case when s = '' then r.cantidad else 1 end, public.alm_costo_int(d.id, l.producto_id), d.id, now(), 'RECIBO', d.id, null, d.ejemplo);
      if u.zona = 'RECEPCIÓN' then
        v_sug := public.alm_sugerir_int(d.bodega_id, l.producto_id, d.cliente_id, case when s = '' then r.cantidad else 1 end);
        insert into public.alm_tareas (organizacion_id, localidad_id, bodega_id, tipo, documento_id, linea_id, existencia_id, producto_id, cantidad, desde_id, hacia_id, lote, serie, vence, secuencia, prioridad, ejemplo)
        values (d.organizacion_id, d.localidad_id, d.bodega_id, 'UBICAR', d.id, l.id, v_ex, l.producto_id, case when s = '' then r.cantidad else 1 end, u.id, v_sug, upper(btrim(coalesce(r.lote, l.lote, ''))), s, coalesce(r.vence, l.vence), coalesce((select secuencia from public.alm_ubicaciones where id = v_sug), 0), d.prioridad, d.ejemplo);
      end if;
    end loop;
    update public.alm_lineas set hecha = hecha + r.cantidad, lote = coalesce(nullif(upper(btrim(r.lote)), ''), lote), vence = coalesce(r.vence, vence), peso = coalesce(r.peso, peso), largo = coalesce(r.largo, largo), ancho = coalesce(r.ancho, ancho), alto = coalesce(r.alto, alto) where id = l.id; v_tot := v_tot + r.cantidad;
  end loop;
  if v_tot = 0 then raise exception 'Escribe lo que recibiste en al menos una línea.'; end if;
  update public.alm_documentos set estado = case when exists (select 1 from public.alm_lineas where documento_id = d.id and hecha < cantidad) then 'PARCIAL' else 'RECIBIDO' end, recibido_en = coalesce(recibido_en, now()) where id = d.id;
  perform public.alm_evento_int(d.id, 'Mercadería recibida', trim_scale(v_tot) || ' unidades', 'recibo');
  perform public.alm_cargar_evento_int(d.id, 'RECIBO', 1); perform public.alm_cargar_evento_int(d.id, 'UNIDAD RECIBIDA', v_tot);
  -- Cruce de andén: lo que llega se reserva de una vez para las órdenes que lo están esperando.
  if d.cruce then for o in select z.id from public.alm_documentos z where z.localidad_id = d.localidad_id and z.bodega_id = d.bodega_id and z.tipo = 'ORDEN' and z.estado in ('PENDIENTE', 'ASIGNADA', 'RECOLECTADA') and exists (select 1 from public.alm_lineas x join public.alm_lineas y on y.producto_id = x.producto_id and y.documento_id = d.id where x.documento_id = z.id and x.cantidad > x.hecha + x.asignada) order by z.prioridad, z.fecha, z.id loop perform public.alm_asignar_int(o.id); end loop; end if;
end $f$;
create or replace function public.alm_recibir(p_doc bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$ begin perform public.alm_opera_int((select localidad_id from public.alm_documentos where id = p_doc)); perform public.alm_recibir_int(p_doc, p); end $f$;

-- ---------- 4. Reservar y crear las tareas de recolección ----------
create or replace function public.alm_asignar_int(p_doc bigint) returns numeric language plpgsql security definer set search_path = '' as $f$
declare d public.alm_documentos; l record; e record; v_falta numeric; v numeric; v_met text; v_des bigint; v_pend numeric := 0; q public.alm_parametros;
begin
  select * into d from public.alm_documentos where id = p_doc for update; if d.tipo <> 'ORDEN' or d.estado not in ('PENDIENTE', 'ASIGNADA', 'RECOLECTADA') then raise exception 'La orden % está %.', d.numero, lower(d.estado); end if; q := public.alm_param_int(d.localidad_id);
  select id into v_des from public.alm_ubicaciones where bodega_id = d.bodega_id and zona = 'DESPACHO' and activo and not bloqueada order by secuencia, codigo limit 1; if v_des is null then raise exception 'La bodega no tiene una ubicación de despacho: créala en «Ubicaciones y zonas».'; end if;
  for l in select x.*, coalesce(a.metodo, q.metodo) met from public.alm_lineas x left join public.alm_articulos a on a.localidad_id = d.localidad_id and a.producto_id = x.producto_id where x.documento_id = d.id and x.producto_id is not null and x.cantidad > x.hecha + x.asignada order by x.linea loop
    v_falta := l.cantidad - l.hecha - l.asignada; v_met := l.met;
    for e in select z.*, u.secuencia sec from public.alm_existencias z join public.alm_ubicaciones u on u.id = z.ubicacion_id where z.localidad_id = d.localidad_id and z.bodega_id = d.bodega_id and z.producto_id = l.producto_id and z.cantidad > z.reservada and u.zona in ('ALMACENAMIENTO', 'REABASTO', 'RECOLECCIÓN', 'CRUCE') and u.activo and not u.bloqueada
        and (z.cliente_id is null or z.cliente_id = d.cliente_id) and (z.vence is null or z.vence > public.alm_hoy() + q.dias_vence) and (l.lote is null or z.lote = l.lote) and (l.serie is null or z.serie = l.serie)
        order by (u.zona <> 'CRUCE'), (z.cliente_id is null), case when v_met = 'FIFO' then z.ingreso end asc, case when v_met = 'LIFO' then z.ingreso end desc, case when v_met = 'FEFO' then z.vence end asc nulls last, case when v_met = 'LEFO' then z.vence end desc nulls last, (u.zona <> 'RECOLECCIÓN'), z.ingreso, u.secuencia, z.id loop
      exit when v_falta <= 0; v := least(v_falta, e.cantidad - e.reservada); update public.alm_existencias set reservada = reservada + v where id = e.id;
      insert into public.alm_tareas (organizacion_id, localidad_id, bodega_id, tipo, documento_id, linea_id, existencia_id, producto_id, cantidad, desde_id, hacia_id, lote, serie, vence, secuencia, prioridad, ejemplo) values (d.organizacion_id, d.localidad_id, d.bodega_id, 'RECOLECTAR', d.id, l.id, e.id, l.producto_id, v, e.ubicacion_id, v_des, e.lote, e.serie, e.vence, e.sec, d.prioridad, d.ejemplo);
      update public.alm_lineas set asignada = asignada + v where id = l.id; v_falta := v_falta - v;
    end loop; v_pend := v_pend + v_falta;
  end loop;
  perform public.alm_orden_estado_int(d.id); return v_pend;
end $f$;
create or replace function public.alm_orden_estado_int(p_doc bigint) returns void language sql security definer set search_path = '' as $f$
  update public.alm_documentos d set estado = case when x.asi > 0 then 'ASIGNADA' when x.hec > 0 then 'RECOLECTADA' else 'PENDIENTE' end from (select coalesce(sum(asignada), 0) asi, coalesce(sum(hecha), 0) hec from public.alm_lineas where documento_id = p_doc) x where d.id = p_doc and d.tipo = 'ORDEN' and d.estado in ('PENDIENTE', 'ASIGNADA', 'RECOLECTADA')
$f$;
create or replace function public.alm_asignar(p_doc bigint) returns numeric language plpgsql security definer set search_path = '' as $f$ begin perform public.alm_opera_int((select localidad_id from public.alm_documentos where id = p_doc)); return public.alm_asignar_int(p_doc); end $f$;

-- ---------- 5. Tareas ----------
create or replace function public.alm_tarea_hacer_int(p_id bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare t public.alm_tareas; v numeric; v_hacia bigint; v_llego bigint; d public.alm_documentos;
begin
  select * into t from public.alm_tareas where id = p_id for update; if t.id is null or t.estado <> 'PENDIENTE' then raise exception 'La tarea ya se hizo o se anuló.'; end if;
  v := coalesce((p->>'cantidad')::numeric, t.cantidad); v_hacia := coalesce((p->>'ubicacion_id')::bigint, t.hacia_id); if v < 0 or v > t.cantidad then raise exception 'La cantidad va de 0 a %.', trim_scale(t.cantidad); end if;
  if t.tipo in ('RECOGER', 'ENTREGAR') then
    select * into d from public.alm_documentos where id = t.documento_id;
    if t.tipo = 'ENTREGAR' then perform public.alm_entregar_int(t.documento_id, p); return; end if;
    update public.alm_documentos set estado = 'COMPLETADA', entregado_en = now(), recibe = nullif(left(btrim(p->>'recibe'), 150), ''), firma = case when length(p->>'firma') < 200000 and p->>'firma' like 'data:image/png;base64,%' then p->>'firma' end where id = d.id;
    update public.alm_tareas set estado = 'HECHA', hecha = cantidad, nota = nullif(left(p->>'nota', 300), ''), hecha_en = now(), hecha_por = public.alm_quien() where id = t.id;
    perform public.alm_evento_int(d.id, 'Carga recogida', nullif(left(p->>'nota', 300), ''), 'recoleccion'); perform public.alm_cargar_evento_int(d.id, 'RECOLECCIÓN', 1);
    if exists (select 1 from public.alm_lineas where documento_id = d.id and producto_id is not null) then v_llego := public.alm_doc_guardar_int(jsonb_build_object('localidad_id', d.localidad_id, 'tipo', 'RECIBO', 'bodega_id', d.bodega_id, 'cliente_id', d.cliente_id, 'tercero', d.tercero, 'referencia', 'Recolección ' || d.numero, 'origen', 'RECOLECCIÓN', 'origen_id', d.id, 'ejemplo', d.ejemplo,
      'lineas', (select jsonb_agg(jsonb_build_object('producto_id', producto_id, 'descripcion', descripcion, 'cantidad', cantidad, 'lote', lote, 'serie', serie, 'vence', vence, 'bultos', bultos, 'peso', peso, 'costo', costo) order by linea) from public.alm_lineas where documento_id = d.id and producto_id is not null))); end if;
    return;
  end if;
  if v > 0 then
    if v_hacia is null then raise exception 'Elige la ubicación de destino.'; end if;
    v_llego := public.alm_mover_int(t.existencia_id, v_hacia, v, case t.tipo when 'RECOLECTAR' then v else 0 end, t.tipo = 'RECOLECTAR', case t.tipo when 'UBICAR' then 'UBICACIÓN' when 'RECOLECTAR' then 'RECOLECCIÓN' else 'REABASTO' end, t.documento_id, null, p->>'paleta');
  end if;
  if t.tipo = 'RECOLECTAR' then
    if v < t.cantidad then update public.alm_existencias set reservada = greatest(0, reservada - (t.cantidad - v)) where id = t.existencia_id; end if;
    update public.alm_lineas set asignada = greatest(0, asignada - t.cantidad), hecha = hecha + v where id = t.linea_id;
  elsif v < t.cantidad and t.tipo = 'UBICAR' then
    insert into public.alm_tareas (organizacion_id, localidad_id, bodega_id, tipo, documento_id, linea_id, existencia_id, producto_id, cantidad, desde_id, hacia_id, lote, serie, vence, secuencia, prioridad, ejemplo) values (t.organizacion_id, t.localidad_id, t.bodega_id, 'UBICAR', t.documento_id, t.linea_id, t.existencia_id, t.producto_id, t.cantidad - v, t.desde_id, null, t.lote, t.serie, t.vence, t.secuencia, t.prioridad, t.ejemplo);
  end if;
  update public.alm_tareas set estado = 'HECHA', hecha = v, hacia_id = v_hacia, llego_id = v_llego, nota = nullif(left(p->>'nota', 300), ''), hecha_en = now(), hecha_por = public.alm_quien() where id = t.id;
  if t.tipo = 'RECOLECTAR' then perform public.alm_orden_estado_int(t.documento_id); end if;
end $f$;
create or replace function public.alm_tarea_hacer(p_id bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$ begin perform public.alm_opera_int((select localidad_id from public.alm_tareas where id = p_id)); perform public.alm_tarea_hacer_int(p_id, p); end $f$;
create or replace function public.alm_tareas_asignar(p_loc bigint, p_ids bigint[], p_perfil uuid) returns integer language plpgsql security definer set search_path = '' as $f$
declare n integer; v_org bigint := public.alm_opera_int(p_loc); v_nom text := (select nombre from public.perfiles where id = p_perfil and activo and (es_global or organizacion_id = (select organizacion_id from public.localidades where id = p_loc)));
begin
  if p_perfil is not null and v_nom is null then raise exception 'Elige un usuario activo de la organización.'; end if;
  update public.alm_tareas set perfil_id = p_perfil, perfil_nombre = v_nom where id = any (p_ids) and localidad_id = p_loc and estado = 'PENDIENTE'; get diagnostics n = row_count; return n;
end $f$;

-- ---------- 6. Despachar, entregar, anular y liquidar ----------
create or replace function public.alm_despachar_int(p_doc bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.alm_documentos; t record; o record; v numeric := 0; v_res jsonb; v_id bigint;
begin
  select * into d from public.alm_documentos where id = p_doc for update;
  if d.tipo = 'EMBARQUE' then
    if d.estado <> 'ABIERTO' then raise exception 'El embarque % está %.', d.numero, lower(d.estado); end if; if not exists (select 1 from public.alm_documentos where embarque_id = d.id) then raise exception 'El embarque no tiene órdenes.'; end if;
    if exists (select 1 from public.alm_documentos where embarque_id = d.id and estado not in ('RECOLECTADA', 'DESPACHADA')) then raise exception 'Falta recolectar la orden %.', (select min(numero) from public.alm_documentos where embarque_id = d.id and estado not in ('RECOLECTADA', 'DESPACHADA')); end if;
    for o in select id from public.alm_documentos where embarque_id = d.id and estado = 'RECOLECTADA' order by numero loop perform public.alm_despachar_int(o.id); end loop;
    update public.alm_documentos set estado = 'EN RUTA', despachado_en = now() where id = d.id; perform public.alm_evento_int(d.id, 'Embarque en ruta', concat_ws(' · ', d.transportista, d.placa, d.guia), 'embarque'); return;
  end if;
  if d.tipo <> 'ORDEN' or d.estado <> 'RECOLECTADA' then raise exception 'La orden % está %: primero se recolecta.', d.numero, lower(d.estado); end if;
  for t in select * from public.alm_tareas where documento_id = d.id and tipo = 'RECOLECTAR' and estado = 'HECHA' and hecha > 0 loop perform public.alm_sale_int(t.llego_id, t.hecha, t.hecha, 'DESPACHO', d.id, null); v := v + t.hecha; end loop;
  -- Lo que no se surtió queda en una orden pendiente nueva.
  select jsonb_agg(jsonb_build_object('producto_id', producto_id, 'descripcion', descripcion, 'cantidad', cantidad - hecha, 'precio', precio, 'lote', lote, 'serie', serie) order by linea) into v_res from public.alm_lineas where documento_id = d.id and cantidad > hecha;
  update public.alm_documentos set estado = 'DESPACHADA', despachado_en = now() where id = d.id;
  if v_res is not null then v_id := public.alm_doc_guardar_int(jsonb_build_object('localidad_id', d.localidad_id, 'tipo', 'ORDEN', 'bodega_id', d.bodega_id, 'cliente_id', d.cliente_id, 'tercero', d.tercero, 'referencia', 'Pendiente de la orden ' || d.numero, 'direccion', d.direccion, 'contacto', d.contacto, 'telefono', d.telefono, 'prioridad', greatest(1, d.prioridad - 1), 'compromiso', d.compromiso, 'moneda_id', d.moneda_id, 'tipo_cambio', d.tipo_cambio, 'origen', 'PENDIENTE', 'origen_id', d.id, 'autoriza_precio', true, 'ejemplo', d.ejemplo, 'lineas', v_res)); end if;
  insert into public.alm_tareas (organizacion_id, localidad_id, bodega_id, tipo, documento_id, cantidad, prioridad, perfil_id, perfil_nombre, ejemplo) select d.organizacion_id, d.localidad_id, d.bodega_id, 'ENTREGAR', d.id, v, d.prioridad, coalesce(e.conductor_id, d.conductor_id), coalesce(e.conductor, d.conductor), d.ejemplo from (select 1) z left join public.alm_documentos e on e.id = d.embarque_id;
  perform public.alm_evento_int(d.id, 'Orden despachada', trim_scale(v) || ' unidades', 'orden'); perform public.alm_cargar_evento_int(d.id, 'ORDEN', 1); perform public.alm_cargar_evento_int(d.id, 'UNIDAD DESPACHADA', v);
end $f$;
create or replace function public.alm_despachar(p_doc bigint) returns void language plpgsql security definer set search_path = '' as $f$ begin perform public.alm_opera_int((select localidad_id from public.alm_documentos where id = p_doc)); perform public.alm_despachar_int(p_doc); end $f$;
create or replace function public.alm_entregar_int(p_doc bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.alm_documentos;
begin
  select * into d from public.alm_documentos where id = p_doc for update; if d.tipo <> 'ORDEN' or d.estado <> 'DESPACHADA' then raise exception 'La orden % está %.', d.numero, lower(d.estado); end if;
  if nullif(btrim(p->>'recibe'), '') is null then raise exception 'Escribe quién recibe.'; end if;
  update public.alm_documentos set estado = 'ENTREGADA', entregado_en = now(), recibe = left(btrim(p->>'recibe'), 150), firma = case when length(p->>'firma') < 200000 and p->>'firma' like 'data:image/png;base64,%' then p->>'firma' end where id = d.id;
  update public.alm_tareas set estado = 'HECHA', hecha = cantidad, nota = nullif(left(p->>'nota', 300), ''), hecha_en = now(), hecha_por = public.alm_quien() where documento_id = d.id and tipo = 'ENTREGAR' and estado = 'PENDIENTE';
  perform public.alm_evento_int(d.id, 'Orden entregada', 'Recibe: ' || left(btrim(p->>'recibe'), 150), 'orden');
  if d.embarque_id is not null and not exists (select 1 from public.alm_documentos where embarque_id = d.embarque_id and estado <> 'ENTREGADA') then update public.alm_documentos set estado = 'ENTREGADO', entregado_en = now() where id = d.embarque_id and estado = 'EN RUTA'; end if;
end $f$;
create or replace function public.alm_entregar(p_doc bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$ begin perform public.alm_opera_int((select localidad_id from public.alm_documentos where id = p_doc)); perform public.alm_entregar_int(p_doc, p); end $f$;
create or replace function public.alm_doc_anular(p_doc bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.alm_documentos; t record;
begin
  perform public.alm_opera_int((select localidad_id from public.alm_documentos where id = p_doc)); select * into d from public.alm_documentos where id = p_doc for update;
  if nullif(btrim(p_motivo), '') is null then raise exception 'Escribe el motivo de la anulación.'; end if; if d.estado = 'ANULADO' then raise exception 'El documento ya está anulado.'; end if;
  if d.tipo = 'RECIBO' and d.estado <> 'ESPERADO' then raise exception 'El recibo ya tiene mercadería: corrige con un ajuste o un conteo.'; end if;
  if d.tipo = 'ORDEN' and d.estado in ('DESPACHADA', 'ENTREGADA') then raise exception 'La orden ya salió del almacén: registra un recibo por la devolución.'; end if;
  if d.tipo = 'RECOLECCIÓN' and d.estado = 'COMPLETADA' then raise exception 'La carga ya se recogió.'; end if; if d.tipo = 'EMBARQUE' and d.estado <> 'ABIERTO' then raise exception 'El embarque ya salió.'; end if;
  for t in select * from public.alm_tareas where documento_id = d.id and tipo = 'RECOLECTAR' loop
    if t.estado = 'PENDIENTE' then update public.alm_existencias set reservada = greatest(0, reservada - t.cantidad) where id = t.existencia_id;
    elsif t.estado = 'HECHA' and t.hecha > 0 then
      update public.alm_existencias set reservada = greatest(0, reservada - t.hecha) where id = t.llego_id;
      insert into public.alm_tareas (organizacion_id, localidad_id, bodega_id, tipo, documento_id, existencia_id, producto_id, cantidad, desde_id, hacia_id, lote, serie, vence, prioridad, ejemplo) values (t.organizacion_id, t.localidad_id, t.bodega_id, 'UBICAR', d.id, t.llego_id, t.producto_id, t.hecha, t.hacia_id, t.desde_id, t.lote, t.serie, t.vence, 2, t.ejemplo);
    end if;
  end loop;
  update public.alm_tareas set estado = 'ANULADA' where documento_id = d.id and estado = 'PENDIENTE' and tipo <> 'UBICAR'; update public.alm_lineas set asignada = 0 where documento_id = d.id;
  update public.alm_documentos set embarque_id = null where embarque_id = d.id;
  update public.alm_documentos set estado = 'ANULADO', motivo = left(btrim(p_motivo), 300), embarque_id = null where id = d.id; perform public.alm_evento_int(d.id, 'Documento anulado', left(btrim(p_motivo), 300), case d.tipo when 'RECIBO' then 'recibo' when 'ORDEN' then 'orden' when 'EMBARQUE' then 'embarque' else 'recoleccion' end);
end $f$;

-- ---------- 7. Mover, ajustar y saldo inicial ----------
create or replace function public.alm_mover(p_existencia bigint, p_hacia bigint, p_cantidad numeric, p_nota text) returns void language plpgsql security definer set search_path = '' as $f$
declare e public.alm_existencias; v_b bigint; v_p numeric;
begin
  select * into e from public.alm_existencias where id = p_existencia; perform public.alm_opera_int(e.localidad_id); select bodega_id into v_b from public.alm_ubicaciones where id = p_hacia;
  select coalesce(sum(cantidad), 0) into v_p from public.alm_tareas where existencia_id = e.id and estado = 'PENDIENTE' and tipo in ('UBICAR', 'REABASTECER');
  perform public.alm_mover_int(p_existencia, p_hacia, p_cantidad, 0, false, case when v_b = e.bodega_id then 'UBICACIÓN' else 'TRASLADO' end, null, nullif(left(btrim(p_nota), 300), ''));
  -- Las tareas de guardar que ya no tienen qué mover se cierran.
  if v_p > e.cantidad - e.reservada - p_cantidad then update public.alm_tareas set estado = 'ANULADA', nota = 'Se movió a mano' where existencia_id = e.id and estado = 'PENDIENTE' and tipo in ('UBICAR', 'REABASTECER'); end if;
end $f$;
-- p: { existencia_id, cantidad (la que queda), motivo } o { ubicacion_id, producto_id, cliente_id, lote, serie, vence, paleta, cantidad, costo, motivo } para lo que no estaba.
create or replace function public.alm_ajustar(p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare e public.alm_existencias; u public.alm_ubicaciones; v numeric := (p->>'cantidad')::numeric; v_m text := nullif(left(btrim(p->>'motivo'), 300), '');
begin
  if v_m is null then raise exception 'Escribe el motivo del ajuste.'; end if;
  if (p->>'existencia_id') is not null then
    select * into e from public.alm_existencias where id = (p->>'existencia_id')::bigint; perform public.alm_opera_int(e.localidad_id); if v < 0 then raise exception 'La cantidad no puede ser negativa.'; end if; if v = e.cantidad then raise exception 'La cantidad es la misma.'; end if;
    if v < e.cantidad then perform public.alm_sale_int(e.id, e.cantidad - v, 0, 'AJUSTE', null, v_m); else if e.serie <> '' then raise exception 'Cada número de serie es una sola unidad.'; end if; perform public.alm_entra_int(e.ubicacion_id, e.producto_id, e.cliente_id, e.lote, e.serie, e.vence, e.paleta, v - e.cantidad, e.costo, e.recibo_id, e.ingreso, 'AJUSTE', null, v_m, e.ejemplo); end if; return;
  end if;
  select * into u from public.alm_ubicaciones where id = (p->>'ubicacion_id')::bigint; if u.id is null then raise exception 'Elige la ubicación.'; end if; perform public.alm_opera_int(u.localidad_id); if not (v > 0) then raise exception 'La cantidad debe ser mayor que cero.'; end if;
  if not exists (select 1 from public.productos where id = (p->>'producto_id')::bigint and localidad_id = u.localidad_id) then raise exception 'Elige un producto de esta empresa.'; end if; if (p->>'cliente_id') is not null and not exists (select 1 from public.clientes where id = (p->>'cliente_id')::bigint and localidad_id = u.localidad_id) then raise exception 'El cliente no es de esta empresa.'; end if;
  perform public.alm_entra_int(u.id, (p->>'producto_id')::bigint, (p->>'cliente_id')::bigint, p->>'lote', p->>'serie', (p->>'vence')::date, p->>'paleta', v, coalesce((p->>'costo')::numeric, 0), null, now(), 'AJUSTE', null, v_m, false);
end $f$;
-- Trae lo que el inventario general tiene en la bodega y todavía no está ubicado. No cambia el inventario general.
create or replace function public.alm_cargar_inicial(p_bodega bigint, p_ubicacion bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare r record; n integer := 0; v_loc bigint := (select localidad_id from public.bodegas where id = p_bodega);
begin
  perform public.alm_opera_int(v_loc); if not exists (select 1 from public.alm_ubicaciones where id = p_ubicacion and bodega_id = p_bodega) then raise exception 'Elige una ubicación de esa bodega.'; end if;
  for r in select x.producto_id, x.existencia - coalesce((select sum(e.cantidad) from public.alm_existencias e where e.bodega_id = p_bodega and e.producto_id = x.producto_id and e.cliente_id is null and not e.ejemplo), 0) q, p.precio_costo c from public.existencias x join public.productos p on p.id = x.producto_id where x.bodega_id = p_bodega and x.existencia > 0 loop
    if r.q > 0 then perform public.alm_entra_int(p_ubicacion, r.producto_id, null, '', '', null, '', round(r.q, 2), coalesce(r.c, 0), null, now(), 'SALDO INICIAL', null, 'Saldo del inventario general', false); n := n + 1; end if;
  end loop; return n;
end $f$;

-- ---------- 8. Reabastecer y contar ----------
create or replace function public.alm_reabastecer_int(p_loc bigint, p_bodega bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare a record; e record; v numeric; v_f numeric; n integer := 0; q public.alm_parametros := public.alm_param_int(p_loc);
begin
  for a in select x.*, u.bodega_id bod, u.secuencia sec, coalesce(x.metodo, q.metodo) met, coalesce((select sum(z.cantidad - z.reservada) from public.alm_existencias z where z.ubicacion_id = x.ubicacion_id and z.producto_id = x.producto_id), 0) hay from public.alm_articulos x join public.alm_ubicaciones u on u.id = x.ubicacion_id and u.activo and not u.bloqueada
           where x.localidad_id = p_loc and x.activo and x.minimo > 0 and (p_bodega is null or u.bodega_id = p_bodega) and not exists (select 1 from public.alm_tareas t where t.producto_id = x.producto_id and t.hacia_id = x.ubicacion_id and t.tipo = 'REABASTECER' and t.estado = 'PENDIENTE') loop
    continue when a.hay >= a.minimo; v_f := greatest(a.maximo, a.minimo) - a.hay;
    for e in select z.*, z.cantidad - z.reservada - coalesce((select sum(t.cantidad) from public.alm_tareas t where t.existencia_id = z.id and t.estado = 'PENDIENTE' and t.tipo in ('UBICAR', 'REABASTECER')), 0) libre from public.alm_existencias z join public.alm_ubicaciones u on u.id = z.ubicacion_id and u.zona in ('ALMACENAMIENTO', 'REABASTO') and not u.bloqueada where z.bodega_id = a.bod and z.producto_id = a.producto_id and z.ubicacion_id <> a.ubicacion_id and z.cantidad > z.reservada and (z.vence is null or z.vence > public.alm_hoy() + q.dias_vence)
        order by case when a.met in ('FEFO', 'LEFO') then z.vence end nulls last, z.ingreso, z.id loop
      exit when v_f <= 0; v := least(v_f, e.libre); continue when v <= 0;
      insert into public.alm_tareas (organizacion_id, localidad_id, bodega_id, tipo, existencia_id, producto_id, cantidad, desde_id, hacia_id, lote, serie, vence, secuencia, prioridad, ejemplo) values (a.organizacion_id, p_loc, a.bod, 'REABASTECER', e.id, a.producto_id, v, e.ubicacion_id, a.ubicacion_id, e.lote, e.serie, e.vence, a.sec, case when a.hay <= 0 then 1 else 3 end, e.ejemplo); v_f := v_f - v; n := n + 1;
    end loop;
  end loop; return n;
end $f$;
create or replace function public.alm_reabastecer_generar(p_loc bigint, p_bodega bigint) returns integer language plpgsql security definer set search_path = '' as $f$ begin perform public.alm_opera_int(p_loc); return public.alm_reabastecer_int(p_loc, p_bodega); end $f$;
-- p: { localidad_id, bodega_id, tipo, zona, clase, pasillo, maximo }. El cíclico elige lo que lleva más tiempo sin contarse, primero la clase A.
create or replace function public.alm_conteo_crear(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_loc bigint := (p->>'localidad_id')::bigint; v_org bigint := public.alm_opera_int(v_loc); v bigint; n integer; v_ci boolean := p->>'tipo' = 'CÍCLICO'; v_bod bigint := (p->>'bodega_id')::bigint;
begin
  if not exists (select 1 from public.bodegas where id = v_bod and localidad_id = v_loc) then raise exception 'Elige la bodega.'; end if;
  insert into public.alm_conteos (organizacion_id, localidad_id, bodega_id, numero, fecha, tipo, criterio, ejemplo) values (v_org, v_loc, v_bod, (select coalesce(max(numero), 0) + 1 from public.alm_conteos where localidad_id = v_loc), public.alm_hoy(), case when v_ci then 'CÍCLICO' else 'FÍSICO' end, nullif(concat_ws(' · ', 'Zona ' || nullif(p->>'zona', ''), 'Clase ' || nullif(p->>'clase', ''), 'Pasillo ' || nullif(p->>'pasillo', '')), ''), coalesce((p->>'ejemplo')::boolean, false)) returning id into v;
  insert into public.alm_conteo_lineas (conteo_id, existencia_id, ubicacion_id, producto_id, lote, serie, sistema)
  select v, x.id, x.ubicacion_id, x.producto_id, x.lote, x.serie, x.cantidad from (
    select e.*, u.secuencia, coalesce(a.clase, 'C') cl, (select max(l.contada_en) from public.alm_conteo_lineas l where l.existencia_id = e.id and l.contada_en is not null) ult from public.alm_existencias e join public.alm_ubicaciones u on u.id = e.ubicacion_id left join public.alm_articulos a on a.localidad_id = e.localidad_id and a.producto_id = e.producto_id
    where e.bodega_id = v_bod and e.cantidad > 0 and (coalesce(p->>'zona', '') = '' or u.zona = p->>'zona') and (coalesce(p->>'clase', '') = '' or coalesce(a.clase, 'C') = p->>'clase') and (coalesce(p->>'pasillo', '') = '' or u.pasillo = p->>'pasillo')
      and not exists (select 1 from public.alm_conteo_lineas l join public.alm_conteos c on c.id = l.conteo_id and c.estado = 'ABIERTO' where l.existencia_id = e.id)) x
  where not v_ci or x.ult is null or x.ult < now() - (case x.cl when 'A' then 30 when 'B' then 60 else 90 end || ' days')::interval order by case when v_ci then x.cl end, case when v_ci then x.ult end nulls first, x.secuencia, x.id limit case when v_ci then greatest(1, coalesce((p->>'maximo')::integer, 20)) end;
  get diagnostics n = row_count; if n = 0 then raise exception 'No hay existencias por contar con ese criterio.'; end if; return v;
end $f$;
create or replace function public.alm_conteo_guardar(p_id bigint, p_lineas jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.alm_conteos;
begin
  select * into c from public.alm_conteos where id = p_id; perform public.alm_opera_int(c.localidad_id); if c.estado <> 'ABIERTO' then raise exception 'El conteo % está %.', c.numero, lower(c.estado); end if;
  update public.alm_conteo_lineas l set contada = x.contada, sistema = (select e.cantidad from public.alm_existencias e where e.id = l.existencia_id), contada_por = case when x.contada is null then null else public.alm_quien() end, contada_en = case when x.contada is null then null else now() end from jsonb_to_recordset(p_lineas) as x(id bigint, contada numeric) where l.id = x.id and l.conteo_id = p_id and l.contada is distinct from x.contada;
end $f$;
-- La diferencia se mide contra la existencia del momento en que se contó, así que los movimientos hechos durante el conteo no se pierden.
create or replace function public.alm_conteo_aplicar(p_id bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare c public.alm_conteos; l record; e public.alm_existencias; v numeric; n integer := 0;
begin
  select * into c from public.alm_conteos where id = p_id for update; perform public.alm_opera_int(c.localidad_id); if c.estado <> 'ABIERTO' then raise exception 'El conteo % está %.', c.numero, lower(c.estado); end if;
  if exists (select 1 from public.alm_conteo_lineas where conteo_id = p_id and contada is null) then raise exception 'Faltan % líneas por contar.', (select count(*) from public.alm_conteo_lineas where conteo_id = p_id and contada is null); end if;
  for l in select * from public.alm_conteo_lineas where conteo_id = p_id order by id loop
    select * into e from public.alm_existencias where id = l.existencia_id for update;
    v := l.contada - l.sistema; update public.alm_conteo_lineas set diferencia = v where id = l.id; continue when v = 0; n := n + 1;
    if v < 0 then
      if -v > e.cantidad - e.reservada then raise exception 'El conteo deja la ubicación % con menos de lo reservado: recolecta o libera esas órdenes primero.', (select codigo from public.alm_ubicaciones where id = e.ubicacion_id); end if; perform public.alm_sale_int(e.id, -v, 0, 'CONTEO', null, 'Conteo ' || c.numero);
    else perform public.alm_entra_int(e.ubicacion_id, e.producto_id, e.cliente_id, e.lote, '', e.vence, e.paleta, v, e.costo, e.recibo_id, e.ingreso, 'CONTEO', null, 'Conteo ' || c.numero, e.ejemplo); end if;
  end loop; update public.alm_conteos set estado = 'APLICADO', aplicado_en = now(), aplicado_por = public.alm_quien() where id = p_id; return n;
end $f$;
create or replace function public.alm_conteo_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.alm_conteos;
begin select * into c from public.alm_conteos where id = p_id; perform public.alm_opera_int(c.localidad_id); if c.estado <> 'ABIERTO' then raise exception 'El conteo % está %.', c.numero, lower(c.estado); end if; update public.alm_conteos set estado = 'ANULADO', motivo = left(p_motivo, 300) where id = p_id; end $f$;

-- ---------- 9. Cobros ----------
create or replace function public.alm_cargo_guardar(p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare v_loc bigint := (p->>'localidad_id')::bigint; v_org bigint := public.alm_opera_int(v_loc);
begin
  if not exists (select 1 from public.clientes where id = (p->>'cliente_id')::bigint and localidad_id = v_loc) then raise exception 'Elige el cliente.'; end if; if nullif(btrim(p->>'concepto'), '') is null then raise exception 'Escribe el concepto.'; end if; if not ((p->>'cantidad')::numeric > 0 and (p->>'tarifa')::numeric >= 0) then raise exception 'Revisa la cantidad y la tarifa.'; end if;
  insert into public.alm_cargos (organizacion_id, localidad_id, cliente_id, fecha, concepto, cantidad, tarifa, monto, moneda_id) values (v_org, v_loc, (p->>'cliente_id')::bigint, coalesce((p->>'fecha')::date, public.alm_hoy()), left(btrim(p->>'concepto'), 200), (p->>'cantidad')::numeric, (p->>'tarifa')::numeric, round((p->>'cantidad')::numeric * (p->>'tarifa')::numeric, 2), (p->>'moneda_id')::bigint);
end $f$;
create or replace function public.alm_cargo_anular(p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$
begin perform public.alm_opera_int((select localidad_id from public.alm_cargos where id = p_id)); update public.alm_cargos set estado = 'ANULADO' where id = p_id and estado = 'PENDIENTE'; if not found then raise exception 'El cargo ya se cobró o se anuló.'; end if; end $f$;
-- Almacenaje del periodo: suma lo que hubo cada día de la mercadería de cada cliente, por unidad, paleta, kilo o metro cúbico.
create or replace function public.alm_cargos_almacenaje_generar(p_loc bigint, p_desde date, p_hasta date) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.alm_opera_int(p_loc); n integer;
begin
  if p_hasta < p_desde or p_hasta - p_desde > 100 then raise exception 'Elige un periodo de hasta 100 días.'; end if; if p_hasta >= public.alm_hoy() then raise exception 'El periodo termina antes de hoy: el día de hoy todavía puede cambiar.'; end if;
  insert into public.alm_cargos (organizacion_id, localidad_id, cliente_id, fecha, concepto, cantidad, tarifa, monto, moneda_id, tarifa_id, clave, ejemplo)
  select v_org, p_loc, x.cliente_id, p_hasta, t.concepto || ' del ' || to_char(p_desde, 'DD/MM/YYYY') || ' al ' || to_char(p_hasta, 'DD/MM/YYYY'), round(x.q, 2), t.tarifa, greatest(round(x.q * t.tarifa, 2), t.minimo), t.moneda_id, t.id, 'DÍAS:' || x.cliente_id || ':' || t.id || ':' || p_desde || ':' || p_hasta, x.ej
  from public.alm_tarifas t join lateral (
    select m.cliente_id, bool_or(m.ejemplo) ej, sum(m.cantidad * (p_hasta + 1 - greatest((m.fecha at time zone 'America/Guatemala')::date, p_desde)) * case t.base when 'UNIDAD-DÍA' then 1 when 'PALETA-DÍA' then 1 / nullif(a.por_paleta, 0) when 'KILO-DÍA' then a.peso else a.largo * a.ancho * a.alto / 1000000 end) q
    from public.alm_movimientos m left join public.alm_articulos a on a.localidad_id = m.localidad_id and a.producto_id = m.producto_id where m.localidad_id = p_loc and m.cliente_id is not null and (m.fecha at time zone 'America/Guatemala')::date <= p_hasta and (t.cliente_id is null or m.cliente_id = t.cliente_id) group by 1) x on x.q > 0
  where t.localidad_id = p_loc and t.activo and t.base like '%-DÍA' and (t.cliente_id is not null or not exists (select 1 from public.alm_tarifas z where z.localidad_id = p_loc and z.activo and z.base = t.base and z.concepto = t.concepto and z.cliente_id = x.cliente_id))
  on conflict (localidad_id, clave) where clave is not null and estado <> 'ANULADO' do nothing; get diagnostics n = row_count; return n;
end $f$;
create or replace function public.alm_contabilizar_int(p_loc bigint, p_origen text, p_ref bigint) returns bigint language plpgsql security definer set search_path = '' as $f$
declare q public.alm_parametros := public.alm_param_int(p_loc); c public.alm_cobros; g public.alm_pagos; j jsonb; f date; v_t text; v_d text; v_falta text; v bigint; v_tot numeric; v_iva numeric;
begin
  v := public.salud_partida_vigente(p_loc, p_origen, p_ref); if v is not null then return v; end if;
  if p_origen = 'COBRO DE ALMACÉN' then
    select * into c from public.alm_cobros where id = p_ref and localidad_id = p_loc; if c.id is null or c.estado = 'ANULADO' or c.ejemplo or c.factura_id is not null then return null; end if; f := c.fecha; v_t := 'PD'; v_d := 'SERVICIOS DE ALMACÉN · COBRO ' || c.numero || ' · ' || (select nombre from public.clientes where id = c.cliente_id); v_tot := round(c.total * c.tipo_cambio, 2); v_iva := round(c.iva * c.tipo_cambio, 2);
    j := jsonb_build_array(jsonb_build_object('k', 'CLIENTES', 'debe', v_tot), jsonb_build_object('k', 'INGRESOS', 'haber', v_tot - v_iva), jsonb_build_object('k', 'IVA', 'haber', v_iva));
  else
    select * into g from public.alm_pagos where id = p_ref and localidad_id = p_loc; select * into c from public.alm_cobros where id = g.cobro_id; if g.id is null or g.estado <> 'CONFIRMADO' or g.ejemplo or c.factura_id is not null then return null; end if; f := g.fecha; v_t := 'PI'; v_tot := round(g.valor * c.tipo_cambio, 2); v_d := 'PAGO DEL COBRO DE ALMACÉN ' || c.numero || ' · ' || (select nombre from public.clientes where id = c.cliente_id) || coalesce(' · ' || g.referencia, '');
    j := jsonb_build_array(jsonb_build_object('k', case when g.forma = 'EFECTIVO' then 'CAJA' else 'BANCO' end, 'debe', v_tot), jsonb_build_object('k', 'CLIENTES', 'haber', v_tot));
  end if;
  select string_agg(x->>'k', ', ') into v_falta from jsonb_array_elements(j) x where coalesce((x->>'debe')::numeric, (x->>'haber')::numeric, 0) > 0 and nullif(btrim(q.cuentas->>(x->>'k')), '') is null; if v_falta is not null then raise exception 'Falta la cuenta contable de: %. Asígnala en «Parámetros del almacén».', v_falta; end if;
  if public.periodo_cerrado(p_loc, extract(year from f)::integer, extract(month from f)::integer) then raise exception 'El mes %/% está cerrado en Contabilidad.', extract(month from f), extract(year from f); end if;
  select jsonb_agg(jsonb_build_object('cuenta', q.cuentas->>(x->>'k'), 'concepto', v_d, 'debe', coalesce((x->>'debe')::numeric, 0), 'haber', coalesce((x->>'haber')::numeric, 0))) into j from jsonb_array_elements(j) x;
  return public.con_generar_partida_int(p_loc, extract(year from f)::integer, extract(month from f)::integer, v_t, v_d, j, p_origen, p_ref, v_tot, (f + time '12:00') at time zone 'America/Guatemala', 'PARTIDA DEL MES', null, null);
end $f$;
create or replace function public.alm_contabilizar(p_loc bigint, p_desde date, p_hasta date) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare r record; n integer := 0; err jsonb := '[]'; v_ya bigint;
begin
  perform public.alm_opera_int(p_loc); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede contabilizar.'; end if;
  for r in select 'COBRO DE ALMACÉN' o, id, numero, fecha from public.alm_cobros where localidad_id = p_loc and estado <> 'ANULADO' and not ejemplo and fecha between p_desde and p_hasta union all select 'PAGO DE ALMACÉN', g.id, c.numero, g.fecha from public.alm_pagos g join public.alm_cobros c on c.id = g.cobro_id where g.localidad_id = p_loc and g.estado = 'CONFIRMADO' and not g.ejemplo and g.fecha between p_desde and p_hasta order by 4, 1, 2 loop
    v_ya := public.salud_partida_vigente(p_loc, r.o, r.id); continue when v_ya is not null; begin if public.alm_contabilizar_int(p_loc, r.o, r.id) is not null then n := n + 1; end if; exception when others then err := err || jsonb_build_array(r.o || ' ' || r.numero || ': ' || sqlerrm); end;
  end loop; return jsonb_build_object('creadas', n, 'errores', err);
end $f$;
create or replace function public.alm_cobrar_int(p_loc bigint, p_cliente bigint, p_moneda bigint, p_ids bigint[], p_fecha date, p_vence date, p_tc numeric, p_doc bigint, p_obs text) returns bigint language plpgsql security definer set search_path = '' as $f$
declare q public.alm_parametros := public.alm_param_int(p_loc); v bigint; v_s numeric; v_i numeric; v_n integer; v_ej boolean;
begin
  select sum(monto), count(*), bool_or(ejemplo) into v_s, v_n, v_ej from (select monto, ejemplo from public.alm_cargos where id = any (p_ids) and localidad_id = p_loc and cliente_id = p_cliente and moneda_id = p_moneda and estado = 'PENDIENTE' for update) z;
  if v_n = 0 or v_n <> cardinality(p_ids) then raise exception 'Algún cargo ya se cobró, se anuló o es de otro cliente o moneda.'; end if; if not (v_s > 0) then raise exception 'El cobro no tiene valor.'; end if; if p_vence < p_fecha then raise exception 'El vencimiento no puede ser antes de la fecha.'; end if;
  v_i := round(v_s * q.iva_pct / 100, 2);
  insert into public.alm_cobros (organizacion_id, localidad_id, numero, fecha, vence, cliente_id, moneda_id, tipo_cambio, subtotal, iva, total, documento_id, observaciones, ejemplo) values (q.organizacion_id, p_loc, (select coalesce(max(numero), 0) + 1 from public.alm_cobros where localidad_id = p_loc), p_fecha, p_vence, p_cliente, p_moneda, case when (select iso from public.monedas where id = p_moneda) = 'GTQ' then 1 else coalesce(p_tc, 1) end, v_s, v_i, v_s + v_i, p_doc, nullif(left(btrim(p_obs), 500), ''), v_ej) returning id into v;
  update public.alm_cargos set estado = 'COBRADO', cobro_id = v where id = any (p_ids);
  insert into public.alm_eventos (organizacion_id, localidad_id, cobro_id, cliente_id, titulo, texto, visible, usuario, ejemplo) select organizacion_id, p_loc, id, p_cliente, 'Cobro emitido', 'Cobro ' || numero || ' · vence ' || to_char(vence, 'DD/MM/YYYY'), coalesce((q.avisos->>'cobro')::boolean, false), public.alm_quien(), v_ej from public.alm_cobros where id = v;
  if q.contabilizar_auto and not v_ej then perform public.alm_contabilizar_int(p_loc, 'COBRO DE ALMACÉN', v); end if; return v;
end $f$;
create or replace function public.alm_cobrar(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_loc bigint := (p->>'localidad_id')::bigint; v_h date := public.alm_hoy();
begin perform public.alm_opera_int(v_loc); return public.alm_cobrar_int(v_loc, (p->>'cliente_id')::bigint, (p->>'moneda_id')::bigint, (select array_agg(x::bigint) from jsonb_array_elements_text(p->'cargos') x), coalesce((p->>'fecha')::date, v_h), coalesce((p->>'vence')::date, v_h + (public.alm_param_int(v_loc)).dias_credito), (p->>'tipo_cambio')::numeric, null, p->>'observaciones'); end $f$;
-- Liquidar en un paso: carga el servicio del embarque y emite un cobro por cliente con todo lo pendiente de sus órdenes.
create or replace function public.alm_embarque_liquidar(p_doc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare d public.alm_documentos; r record; n integer := 0; v_h date := public.alm_hoy(); q public.alm_parametros; v_tc numeric;
begin
  select * into d from public.alm_documentos where id = p_doc; perform public.alm_opera_int(d.localidad_id); q := public.alm_param_int(d.localidad_id); if d.tipo <> 'EMBARQUE' or d.estado not in ('EN RUTA', 'ENTREGADO') then raise exception 'El embarque % está %.', d.numero, lower(d.estado); end if;
  for r in select min(id) id from public.alm_documentos where embarque_id = d.id and cliente_id is not null group by cliente_id loop perform public.alm_cargar_evento_int(r.id, 'EMBARQUE', 1); end loop;
  for r in select c.cliente_id, c.moneda_id, array_agg(c.id) ids, sum(c.monto) s from public.alm_cargos c join public.alm_documentos o on o.id = c.documento_id and o.embarque_id = d.id where c.estado = 'PENDIENTE' group by 1, 2 having sum(c.monto) > 0 loop
    select coalesce((select x.valor_venta from public.tipos_cambio x where x.moneda_id = r.moneda_id order by x.fecha desc limit 1), 1) into v_tc; perform public.alm_cobrar_int(d.localidad_id, r.cliente_id, r.moneda_id, r.ids, v_h, v_h + q.dias_credito, v_tc, d.id, 'Embarque ' || d.numero); n := n + 1;
  end loop; update public.alm_documentos set estado = 'LIQUIDADO' where id = d.id; return n;
end $f$;
create or replace function public.alm_cobro_recalcular_int(p_id bigint) returns void language sql security definer set search_path = '' as $f$ update public.alm_cobros c set pagado = x.p, estado = case when x.p >= c.total then 'PAGADO' else 'EMITIDO' end from (select coalesce(sum(valor), 0) p from public.alm_pagos where cobro_id = p_id and estado = 'CONFIRMADO') x where c.id = p_id and c.estado <> 'ANULADO' and c.factura_id is null $f$;
-- El pago que no es en efectivo entra a Bancos. Si el depósito ya estaba registrado (por el estado de cuenta o una boleta) con el mismo valor, se enlaza en lugar de repetirlo.
create or replace function public.alm_pago_banco_int(p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare g public.alm_pagos; c public.alm_cobros; v_q numeric; v_m bigint; v_propio boolean := true; v_tipo text;
begin
  select * into g from public.alm_pagos where id = p_id; if g.forma = 'EFECTIVO' or g.ejemplo or g.movimiento_id is not null or g.estado <> 'CONFIRMADO' then return; end if; select * into c from public.alm_cobros where id = g.cobro_id;
  if g.cuenta_bancaria_id is null or not exists (select 1 from public.cuentas_bancarias where id = g.cuenta_bancaria_id and localidad_id = g.localidad_id) then raise exception 'Elige la cuenta bancaria donde entró el pago.'; end if; if nullif(btrim(g.referencia), '') is null then raise exception 'Escribe el número del depósito o de la transferencia.'; end if;
  v_q := case (select moneda_id from public.cuentas_bancarias where id = g.cuenta_bancaria_id) when c.moneda_id then g.valor else round(g.valor * c.tipo_cambio, 2) end; if not exists (select 1 from public.cuentas_bancarias b join public.monedas m on m.id = b.moneda_id where b.id = g.cuenta_bancaria_id and (m.id = c.moneda_id or m.iso = 'GTQ')) then raise exception 'La cuenta bancaria es de otra moneda: elige una en quetzales o en la moneda del cobro.'; end if; v_tipo := case when g.forma in ('DEPÓSITO', 'CHEQUE') then 'DEPOSITO' else 'NOTA_CREDITO' end;
  select m.id into v_m from public.movimientos_bancarios m where m.cuenta_bancaria_id = g.cuenta_bancaria_id and m.estado = 'ACTIVO' and m.tipo in ('DEPOSITO', 'NOTA_CREDITO') and upper(btrim(m.numero_documento)) = upper(btrim(g.referencia)) and abs(m.valor - v_q) < 0.005 and not exists (select 1 from public.alm_pagos z where z.movimiento_id = m.id and z.estado <> 'ANULADO') order by m.id limit 1;
  if v_m is not null then v_propio := false; else v_m := public.lot_movimiento_int(g.localidad_id, g.cuenta_bancaria_id, v_tipo, g.referencia, g.fecha, v_q, 'PAGO DEL COBRO DE ALMACÉN ' || c.numero, null, (select nombre from public.clientes where id = c.cliente_id)); end if;
  update public.alm_pagos set movimiento_id = v_m, movimiento_propio = v_propio where id = g.id;
end $f$;
create or replace function public.alm_pago_guardar(p_cobro bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.alm_cobros; v bigint;
begin
  select * into c from public.alm_cobros where id = p_cobro; perform public.alm_opera_int(c.localidad_id); select * into c from public.alm_cobros where id = p_cobro; if c.estado <> 'EMITIDO' then raise exception 'El cobro % está %.', c.numero, lower(c.estado); end if; if c.factura_id is not null then raise exception 'Este cobro ya se facturó: registra el pago con un recibo en Facturación.'; end if; if (p->>'valor')::numeric > c.total - c.pagado then raise exception 'El pago supera el saldo de %.', c.total - c.pagado; end if; if (p->>'fecha')::date < c.fecha then raise exception 'El pago no puede ser antes del cobro.'; end if;
  insert into public.alm_pagos (organizacion_id, localidad_id, cobro_id, fecha, forma, referencia, valor, cuenta_bancaria_id, ejemplo) values (c.organizacion_id, c.localidad_id, c.id, (p->>'fecha')::date, p->>'forma', nullif(left(btrim(p->>'referencia'), 100), ''), (p->>'valor')::numeric, case when p->>'forma' <> 'EFECTIVO' then (p->>'cuenta_bancaria_id')::bigint end, c.ejemplo) returning id into v; perform public.alm_pago_banco_int(v);
  perform public.alm_cobro_recalcular_int(c.id); if (public.alm_param_int(c.localidad_id)).contabilizar_auto and not c.ejemplo then perform public.alm_contabilizar_int(c.localidad_id, 'PAGO DE ALMACÉN', v); end if;
end $f$;
create or replace function public.alm_pago_estado(p_id bigint, p_estado text, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare g public.alm_pagos; c public.alm_cobros;
begin
  select * into g from public.alm_pagos where id = p_id; perform public.alm_opera_int(g.localidad_id); select * into c from public.alm_cobros where id = g.cobro_id;
  if p_estado = 'CONFIRMADO' then if g.estado <> 'INFORMADO' then raise exception 'El pago ya está %.', lower(g.estado); end if; if c.factura_id is not null then raise exception 'Este cobro ya se facturó: registra el pago con un recibo en Facturación.'; end if; if g.valor > c.total - c.pagado then raise exception 'El pago supera el saldo del cobro.'; end if; update public.alm_pagos set estado = 'CONFIRMADO' where id = g.id; perform public.alm_pago_banco_int(g.id); if (public.alm_param_int(c.localidad_id)).contabilizar_auto and not c.ejemplo then perform public.alm_contabilizar_int(c.localidad_id, 'PAGO DE ALMACÉN', g.id); end if;
  elsif p_estado = 'ANULADO' then if g.estado = 'ANULADO' then raise exception 'El pago ya está anulado.'; end if; if nullif(btrim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if; if public.salud_partida_vigente(g.localidad_id, 'PAGO DE ALMACÉN', g.id) is not null then perform public.salud_descontabilizar_int(g.localidad_id, 'PAGO DE ALMACÉN', g.id, 'SE ANULÓ EL PAGO'); end if; if g.movimiento_id is not null and g.movimiento_propio then perform public.lot_movimiento_anular_int(g.movimiento_id, p_motivo); end if; update public.alm_pagos set estado = 'ANULADO', motivo = left(p_motivo, 300) where id = g.id;
  else raise exception 'Acción no válida.'; end if; perform public.alm_cobro_recalcular_int(c.id);
end $f$;
create or replace function public.alm_cobro_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.alm_cobros;
begin
  select * into c from public.alm_cobros where id = p_id; perform public.alm_opera_int(c.localidad_id); if c.estado = 'ANULADO' then raise exception 'El cobro ya está anulado.'; end if; if nullif(btrim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if; if c.factura_id is not null then raise exception 'El cobro está enlazado a una factura: anula la factura o quita el enlace primero.'; end if; if exists (select 1 from public.alm_pagos where cobro_id = p_id and estado <> 'ANULADO') then raise exception 'El cobro tiene pagos: anúlalos primero.'; end if;
  if public.salud_partida_vigente(c.localidad_id, 'COBRO DE ALMACÉN', c.id) is not null then perform public.salud_descontabilizar_int(c.localidad_id, 'COBRO DE ALMACÉN', c.id, 'SE ANULÓ EL COBRO'); end if;
  update public.alm_cobros set estado = 'ANULADO', motivo = left(p_motivo, 300) where id = p_id; update public.alm_cargos set estado = 'PENDIENTE', cobro_id = null where cobro_id = p_id;
end $f$;
create or replace function public.alm_cobro_factura_guardar(p_id bigint, p_factura text) returns void language plpgsql security definer set search_path = '' as $f$ begin perform public.alm_opera_int((select localidad_id from public.alm_cobros where id = p_id)); update public.alm_cobros set factura = nullif(left(btrim(p_factura), 80), '') where id = p_id; end $f$;
-- Factura recurrente: crea el cargo de cada periodo que ya llegó y su cobro.
create or replace function public.alm_recurrentes_int(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare r record; v bigint; n integer := 0; q public.alm_parametros := public.alm_param_int(p_loc); v_tc numeric; v_f date; k integer;
begin
  for r in select * from public.alm_recurrentes where localidad_id = p_loc and activo and proxima <= public.alm_hoy() and (hasta is null or proxima <= hasta) loop
    v_f := r.proxima; k := 0;
    while v_f <= public.alm_hoy() and (r.hasta is null or v_f <= r.hasta) and k < 12 loop
      insert into public.alm_cargos (organizacion_id, localidad_id, cliente_id, fecha, concepto, cantidad, tarifa, monto, moneda_id, recurrente_id, clave, ejemplo) values (r.organizacion_id, p_loc, r.cliente_id, v_f, r.concepto || ' · ' || to_char(v_f, 'DD/MM/YYYY'), 1, r.monto, r.monto, r.moneda_id, r.id, 'RECURRENTE:' || r.id || ':' || v_f, r.ejemplo) on conflict (localidad_id, clave) where clave is not null and estado <> 'ANULADO' do nothing returning id into v;
      if v is not null then select coalesce((select x.valor_venta from public.tipos_cambio x where x.moneda_id = r.moneda_id order by x.fecha desc limit 1), 1) into v_tc; perform public.alm_cobrar_int(p_loc, r.cliente_id, r.moneda_id, array[v], v_f, v_f + q.dias_credito, v_tc, null, 'Factura recurrente'); n := n + 1; end if;
      v_f := case r.frecuencia when 'SEMANAL' then v_f + 7 when 'QUINCENAL' then v_f + 15 when 'MENSUAL' then (v_f + interval '1 month')::date when 'TRIMESTRAL' then (v_f + interval '3 months')::date else (v_f + interval '1 year')::date end; k := k + 1; v := null;
    end loop; update public.alm_recurrentes set proxima = v_f where id = r.id;
  end loop; return n;
end $f$;
create or replace function public.alm_recurrentes_generar(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$ begin perform public.alm_opera_int(p_loc); return public.alm_recurrentes_int(p_loc); end $f$;
-- Cada madrugada: facturas recurrentes y tareas de reabastecimiento de las empresas que ya usan el módulo.
create or replace function public.alm_diario_int() returns void language plpgsql security definer set search_path = '' as $f$
declare r record;
begin for r in select localidad_id from public.alm_parametros where diario_auto loop begin perform pg_advisory_xact_lock(4788, r.localidad_id::integer); perform public.alm_recurrentes_int(r.localidad_id); perform public.alm_reabastecer_int(r.localidad_id, null); exception when others then raise warning 'Almacenes, empresa %: %', r.localidad_id, sqlerrm; end; end loop; end $f$;
do $$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('almacenes-diario', '20 11 * * *', 'select public.alm_diario_int()'); end if; end $$;

-- ---------- 10. Fotografías, documentos y portal del cliente ----------
create or replace function public.alm_adjuntar(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_loc bigint := coalesce((select localidad_id from public.alm_documentos where id = (p->>'documento_id')::bigint), (select localidad_id from public.alm_vehiculos where id = (p->>'vehiculo_id')::bigint)); v_org bigint := public.alm_opera_int(v_loc); v bigint;
begin insert into public.alm_adjuntos (organizacion_id, localidad_id, documento_id, vehiculo_id, nombre, clase, datos, visible, usuario) values (v_org, v_loc, (p->>'documento_id')::bigint, (p->>'vehiculo_id')::bigint, left(coalesce(nullif(btrim(p->>'nombre'), ''), 'Adjunto'), 150), case when p->>'datos' like 'data:application/pdf%' then 'DOCUMENTO' else 'FOTOGRAFÍA' end, p->>'datos', coalesce((p->>'visible')::boolean, false), public.alm_quien()) returning id into v; return v; end $f$;
create or replace function public.alm_adjunto_quitar(p_id bigint) returns void language plpgsql security definer set search_path = '' as $f$ begin perform public.alm_opera_int((select localidad_id from public.alm_adjuntos where id = p_id)); delete from public.alm_adjuntos where id = p_id; end $f$;
create or replace function public.alm_adjunto_mostrar_guardar(p_id bigint, p_visible boolean) returns void language plpgsql security definer set search_path = '' as $f$ begin perform public.alm_opera_int((select localidad_id from public.alm_adjuntos where id = p_id)); update public.alm_adjuntos set visible = p_visible where id = p_id; end $f$;
-- El enlace se muestra una sola vez: en la base solo queda su huella.
create or replace function public.alm_portal_crear(p_loc bigint, p_cliente bigint, p_nombre text, p_solicita boolean) returns text language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.alm_opera_int(p_loc); v text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede dar acceso a un cliente.'; end if; if not exists (select 1 from public.clientes where id = p_cliente and localidad_id = p_loc) then raise exception 'Elige un cliente de esta empresa.'; end if;
  insert into public.alm_portales (organizacion_id, localidad_id, cliente_id, huella, nombre, solicita) values (v_org, p_loc, p_cliente, public.dr_huella(v), left(coalesce(nullif(btrim(p_nombre), ''), 'Acceso del cliente'), 120), coalesce(p_solicita, true)); return v;
end $f$;
create or replace function public.alm_portal_accion(p_id bigint, p_activo boolean) returns void language plpgsql security definer set search_path = '' as $f$ begin perform public.alm_opera_int((select localidad_id from public.alm_portales where id = p_id)); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cambiar el acceso de un cliente.'; end if; update public.alm_portales set activo = p_activo where id = p_id; end $f$;
create or replace function public.alm_portal_int(p_token text) returns public.alm_portales language plpgsql stable security definer set search_path = '' as $f$
declare v public.alm_portales; begin if length(coalesce(p_token, '')) = 64 then select * into v from public.alm_portales where huella = public.dr_huella(p_token) and activo; end if; if v.id is null then raise exception 'El enlace no es válido o se desactivó.'; end if; return v; end $f$;
create or replace function public.alm_portal_ver(p_token text) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare t public.alm_portales := public.alm_portal_int(p_token); q public.alm_parametros;
begin
  update public.alm_portales set visto_en = now(), visitas = visitas + 1 where id = t.id and (visto_en is null or visto_en < now() - interval '30 minutes'); select * into q from public.alm_parametros where localidad_id = t.localidad_id;
  return jsonb_build_object('empresa', (select nombre_comercial from public.localidades where id = t.localidad_id), 'cliente', (select nombre from public.clientes where id = t.cliente_id), 'solicita', t.solicita, 'enlace_pago', q.enlace_pago, 'ahora', now(),
    'existencias', coalesce((select jsonb_agg(x order by x.nombre, x.vence) from (select p.id producto_id, coalesce(p.codigo_producto, p.codigo::text) codigo, p.nombre, e.lote, e.vence, sum(e.cantidad) cantidad, sum(e.cantidad - e.reservada) disponible, string_agg(nullif(e.serie, ''), ', ') series from public.alm_existencias e join public.productos p on p.id = e.producto_id where e.localidad_id = t.localidad_id and e.cliente_id = t.cliente_id and e.cantidad > 0 group by p.id, e.lote, e.vence limit 500) x), '[]'),
    'documentos', coalesce((select jsonb_agg(x order by x.fecha desc, x.id desc) from (select d.id, d.tipo, d.numero, d.fecha, d.compromiso, d.estado, d.referencia, d.recibido_en, d.despachado_en, d.entregado_en, d.recibe, m.numero embarque, m.estado embarque_estado, m.transportista, m.guia, m.placa, (select jsonb_agg(jsonb_build_object('d', l.descripcion, 'c', l.cantidad, 'h', l.hecha, 'l', l.lote, 's', l.serie) order by l.linea) from public.alm_lineas l where l.documento_id = d.id) lineas,
      (select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'clase', a.clase) order by a.id) from public.alm_adjuntos a where a.documento_id = d.id and a.visible) adjuntos from public.alm_documentos d left join public.alm_documentos m on m.id = d.embarque_id where d.localidad_id = t.localidad_id and d.cliente_id = t.cliente_id and d.tipo <> 'EMBARQUE' order by d.id desc limit 100) x), '[]'),
    'cobros', coalesce((select jsonb_agg(x order by x.fecha desc, x.id desc) from (select c.id, c.numero, c.fecha, c.vence, m.simbolo, c.total, c.pagado, c.estado, c.factura, (select coalesce(sum(g.valor), 0) from public.alm_pagos g where g.cobro_id = c.id and g.estado = 'INFORMADO') informado from public.alm_cobros c join public.monedas m on m.id = c.moneda_id where c.localidad_id = t.localidad_id and c.cliente_id = t.cliente_id and c.estado <> 'ANULADO' order by c.id desc limit 60) x), '[]'),
    'avisos', coalesce((select jsonb_agg(x order by x.fecha desc) from (select e.id, e.fecha, e.titulo, e.texto, d.tipo, d.numero from public.alm_eventos e left join public.alm_documentos d on d.id = e.documento_id where e.localidad_id = t.localidad_id and e.cliente_id = t.cliente_id and e.visible order by e.fecha desc limit 40) x), '[]'));
end $f$;
create or replace function public.alm_portal_adjunto(p_token text, p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare t public.alm_portales := public.alm_portal_int(p_token); begin return (select jsonb_build_object('nombre', a.nombre, 'datos', a.datos) from public.alm_adjuntos a join public.alm_documentos d on d.id = a.documento_id where a.id = p_id and a.visible and d.cliente_id = t.cliente_id and d.localidad_id = t.localidad_id); end $f$;
-- p: { tipo: ORDEN o RECOLECCIÓN, direccion, contacto, telefono, compromiso, observaciones, lineas: [{ producto_id, descripcion, cantidad, bultos, peso }] }
create or replace function public.alm_portal_solicitar(p_token text, p jsonb) returns integer language plpgsql security definer set search_path = '' as $f$
declare t public.alm_portales := public.alm_portal_int(p_token); v bigint; v_bod bigint; v_l jsonb; v_t text := case when p->>'tipo' = 'ORDEN' then 'ORDEN' else 'RECOLECCIÓN' end;
begin
  if not t.solicita then raise exception 'Este enlace es solo de consulta.'; end if; perform pg_advisory_xact_lock(4788, t.localidad_id::integer);
  if (select count(*) from public.alm_documentos where localidad_id = t.localidad_id and cliente_id = t.cliente_id and origen = 'PORTAL' and creado_en > now() - interval '1 day') >= 30 then raise exception 'Llegaste al máximo de solicitudes por día. Comunícate con el almacén.'; end if;
  if jsonb_typeof(p->'lineas') <> 'array' or jsonb_array_length(p->'lineas') not between 1 and 60 then raise exception 'Agrega de 1 a 60 líneas.'; end if;
  if nullif(btrim(p->>'direccion'), '') is null then raise exception 'Escribe la dirección.'; end if; if (p->>'compromiso')::date < public.alm_hoy() then raise exception 'La fecha ya pasó.'; end if;
  if v_t = 'ORDEN' and exists (select 1 from jsonb_array_elements(p->'lineas') l where not exists (select 1 from public.alm_existencias e where e.localidad_id = t.localidad_id and e.cliente_id = t.cliente_id and e.producto_id = (l->>'producto_id')::bigint and e.cantidad > 0)) then raise exception 'Solo puedes pedir la mercadería que tienes en el almacén.'; end if;
  select jsonb_agg(jsonb_build_object('producto_id', case when v_t = 'ORDEN' then (l->>'producto_id')::bigint end, 'descripcion', case when v_t = 'ORDEN' then null else left(l->>'descripcion', 200) end, 'cantidad', least((l->>'cantidad')::numeric, 9999999), 'bultos', least((l->>'bultos')::numeric, 99999)::integer, 'peso', least((l->>'peso')::numeric, 9999999))) into v_l from jsonb_array_elements(p->'lineas') l;
  v_bod := coalesce((select bodega_id from public.alm_existencias where localidad_id = t.localidad_id and cliente_id = t.cliente_id and cantidad > 0 group by 1 order by sum(cantidad) desc limit 1), (select bodega_id from public.alm_ubicaciones where localidad_id = t.localidad_id and activo group by 1 order by count(*) desc limit 1)); if v_bod is null then raise exception 'El almacén todavía no está listo para recibir solicitudes.'; end if;
  v := public.alm_doc_guardar_int(jsonb_build_object('localidad_id', t.localidad_id, 'tipo', v_t, 'bodega_id', v_bod, 'cliente_id', t.cliente_id, 'direccion', p->>'direccion', 'contacto', p->>'contacto', 'telefono', p->>'telefono', 'compromiso', p->>'compromiso', 'observaciones', p->>'observaciones', 'origen', 'PORTAL', 'origen_id', t.id, 'ejemplo', t.ejemplo, 'lineas', v_l));
  perform public.alm_evento_int(v, case v_t when 'ORDEN' then 'Orden solicitada en línea' else 'Recolección solicitada en línea' end, null, case v_t when 'ORDEN' then 'orden' else 'recoleccion' end); return (select numero from public.alm_documentos where id = v);
end $f$;
create or replace function public.alm_portal_pago_informar(p_token text, p_cobro bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare t public.alm_portales := public.alm_portal_int(p_token); c public.alm_cobros;
begin
  select * into c from public.alm_cobros where id = p_cobro and localidad_id = t.localidad_id and cliente_id = t.cliente_id and estado = 'EMITIDO' for update; if c.id is null then raise exception 'El cobro ya no tiene saldo.'; end if; if nullif(btrim(p->>'referencia'), '') is null then raise exception 'Escribe el número de la boleta o de la autorización.'; end if;
  if (select coalesce(sum(valor), 0) from public.alm_pagos where cobro_id = c.id and estado = 'INFORMADO') + (p->>'valor')::numeric > c.total - c.pagado then raise exception 'El valor supera el saldo pendiente.'; end if; if (p->>'fecha')::date > public.alm_hoy() or (p->>'fecha')::date < c.fecha then raise exception 'Revisa la fecha del pago.'; end if;
  insert into public.alm_pagos (organizacion_id, localidad_id, cobro_id, fecha, forma, referencia, valor, estado, origen, ejemplo) values (c.organizacion_id, c.localidad_id, c.id, (p->>'fecha')::date, case when p->>'forma' in ('TRANSFERENCIA', 'DEPÓSITO', 'CHEQUE', 'TARJETA', 'PAGO EN LÍNEA') then p->>'forma' else 'TRANSFERENCIA' end, left(btrim(p->>'referencia'), 100), round((p->>'valor')::numeric, 2), 'INFORMADO', 'PORTAL', c.ejemplo);
end $f$;

-- ---------- 11. Quién puede ejecutar cada proceso ----------
do $$
declare r record;
begin
  for r in select p.oid::regprocedure::text f, p.proname n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'alm\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    if r.n in ('alm_portal_ver', 'alm_portal_adjunto', 'alm_portal_solicitar', 'alm_portal_pago_informar') then execute format('grant execute on function %s to anon, authenticated', r.f);
    elsif r.n not like '%\_int' and r.n <> 'alm_misma_empresa' and r.n <> 'alm_quien' then execute format('grant execute on function %s to authenticated', r.f); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
