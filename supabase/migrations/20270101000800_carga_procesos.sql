-- 800 · Almacenes y Logística, carga y fletes (2 de 3): cálculo, guardado, estados, cobro, costos, portal y consultas.
--   Necesita el 799. Se puede ejecutar de nuevo.

-- ---------- 1. Medidas y montos ----------
-- Un máster suma la carga de sus casas; un embarque directo o una casa, la suya.
create or replace function public.alm_fl_medidas_int(p_doc bigint) returns table (bultos numeric, peso numeric, m3 numeric, cobrable numeric, contenedores numeric) language sql stable security definer set search_path = '' as $f$
  select coalesce(sum(c.bultos), 0), coalesce(sum(c.peso), 0), coalesce(sum(c.volumen), 0), round(greatest(coalesce(sum(c.peso), 0), coalesce(sum(c.volumen), 0) * d.kg_m3), 2), (select count(*)::numeric from public.alm_fl_contenedores k where k.documento_id = d.id)
  from public.alm_fl_documentos d left join public.alm_fl_carga c on c.documento_id = d.id or (d.nivel = 'MÁSTER' and c.documento_id in (select h.id from public.alm_fl_documentos h where h.master_id = d.id and h.estado <> 'ANULADA')) where d.id = p_doc group by d.id, d.kg_m3
$f$;
-- La cantidad de un cargo sale de la carga; solo «FIJO» usa la que se escribe.
create or replace function public.alm_fl_recalcular_int(p_doc bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare m record; d public.alm_fl_documentos;
begin
  select * into d from public.alm_fl_documentos where id = p_doc; select * into m from public.alm_fl_medidas_int(p_doc);
  update public.alm_fl_cargos c set cantidad = x.q, monto = case when x.q = 0 then 0 else greatest(round(x.q * c.tarifa, 2), c.minimo) end
  from (select k.id, case k.base when 'EMBARQUE' then 1 when 'KILO COBRABLE' then m.cobrable when 'METRO CÚBICO' then m.m3 when 'TONELADA O M³' then round(greatest(m.peso / 1000, m.m3), 4) when 'BULTO' then m.bultos when 'VALOR %' then d.valor_declarado / 100
      when 'CONTENEDOR' then (select count(*) from public.alm_fl_contenedores z where z.documento_id = p_doc and (k.contenedor_id is null or z.tipo_id = k.contenedor_id)) else k.cantidad end q from public.alm_fl_cargos k where k.documento_id = p_doc and k.auto is null) x
  where c.id = x.id and c.factura is null and c.pagado is null and not exists (select 1 from public.alm_cargos a where a.id = c.cargo_id and a.estado <> 'ANULADO');
end $f$;
-- Nombres de la lista de personas restringidas que aparecen en el documento, sin importar tildes ni mayúsculas.
create or replace function public.alm_fl_restringido_int(p_loc bigint, p_texto text) returns text language sql stable security definer set search_path = '' as $f$
  select string_agg(c.nombre, ', ') from public.alm_fl_catalogos c where c.localidad_id = p_loc and c.clase = 'RESTRINGIDO' and c.activo
    and position(btrim(regexp_replace(translate(upper(c.nombre), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'), '[^A-Z0-9]+', ' ', 'g')) in regexp_replace(translate(upper(coalesce(p_texto, '')), 'ÁÉÍÓÚÜÑ', 'AEIOUUN'), '[^A-Z0-9]+', ' ', 'g')) > 0
$f$;
create or replace function public.alm_fl_abierto_int(p_doc bigint) returns public.alm_fl_documentos language plpgsql security definer set search_path = '' as $f$
declare d public.alm_fl_documentos;
begin
  select * into d from public.alm_fl_documentos where id = p_doc; if d.id is null then raise exception 'El documento no existe.'; end if; perform public.alm_opera_int(d.localidad_id);
  select * into d from public.alm_fl_documentos where id = p_doc for update; if d.estado in ('CONVERTIDA', 'CERRADA', 'ANULADA') then raise exception 'El documento % está %: ya no se modifica.', d.numero, lower(d.estado); end if; return d;
end $f$;
create or replace function public.alm_fl_evento_int(p_doc bigint, p_titulo text, p_nota text, p_visible boolean) returns void language sql security definer set search_path = '' as $f$
  insert into public.alm_fl_eventos (organizacion_id, localidad_id, documento_id, titulo, nota, visible, usuario, ejemplo) select organizacion_id, localidad_id, id, p_titulo, p_nota, p_visible and cliente_id is not null, public.alm_quien(), ejemplo from public.alm_fl_documentos where id = p_doc $f$;

-- ---------- 2. Guardar ----------
-- p: datos del documento + carga: [..], contenedores: [..], cargos: [..]. En la carga, «cont» es la posición del contenedor en su lista.
create or replace function public.alm_fl_guardar_int(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_loc bigint := (p->>'localidad_id')::bigint; v_id bigint := (p->>'id')::bigint; v_org bigint; d public.alm_fl_documentos; x public.alm_fl_documentos; r record; n integer := 0; v_cont bigint[] := '{}'; v_k bigint; v_vivos bigint[] := '{}'; v_t text; v_gtq boolean;
begin
  select organizacion_id into v_org from public.localidades where id = v_loc;
  if v_id is null then
    if coalesce(p->>'clase', '') not in ('COTIZACIÓN', 'RESERVA', 'OPERACIÓN') then raise exception 'Elige el tipo de documento.'; end if;
    insert into public.alm_fl_documentos (organizacion_id, localidad_id, clase, numero, estado, fecha, modo, sentido, moneda_id, origen, desde_id, ejemplo)
    values (v_org, v_loc, p->>'clase', (select coalesce(max(numero), 0) + 1 from public.alm_fl_documentos where localidad_id = v_loc and clase = p->>'clase'), case p->>'clase' when 'COTIZACIÓN' then 'BORRADOR' when 'RESERVA' then 'SOLICITADA' else 'ABIERTA' end,
      coalesce((p->>'fecha')::date, public.alm_hoy()), p->>'modo', p->>'sentido', (p->>'moneda_id')::bigint, coalesce(p->>'origen', 'PANTALLA'), (p->>'desde_id')::bigint, coalesce((p->>'ejemplo')::boolean, false)) returning * into d;
  else
    select * into d from public.alm_fl_documentos where id = v_id and localidad_id = v_loc for update; if d.id is null then raise exception 'El documento no existe.'; end if;
    if d.estado in ('CONVERTIDA', 'CERRADA', 'ANULADA') then raise exception 'El documento % está %: ya no se modifica.', d.numero, lower(d.estado); end if;
  end if;
  x := jsonb_populate_record(d, p - array['id', 'organizacion_id', 'localidad_id', 'clase', 'numero', 'estado', 'origen', 'desde_id', 'ejemplo', 'motivo', 'creado_por', 'creado_por_nombre', 'creado_en', 'modificado_por', 'modificado_por_nombre', 'modificado_en', 'arribo', 'entregado']);
  if x.cliente_id is null and nullif(btrim(x.tercero), '') is null and x.nivel <> 'MÁSTER' then raise exception 'Escribe el cliente.'; end if;
  if x.origen_id is null or x.destino_id is null then raise exception 'Elige el origen y el destino.'; end if; if x.origen_id = x.destino_id then raise exception 'El origen y el destino son el mismo lugar.'; end if;
  if x.llega < x.sale then raise exception 'La llegada es antes que la salida.'; end if; if x.corte > x.sale then raise exception 'El corte es después de la salida.'; end if;
  if x.nivel <> 'CASA' then x.master_id := null; end if; if d.clase <> 'OPERACIÓN' then x.nivel := 'DIRECTO'; x.master_id := null; end if;
  if x.nivel <> 'MÁSTER' and exists (select 1 from public.alm_fl_documentos h where h.master_id = d.id) then raise exception 'Este máster ya tiene casas: quítalas antes de cambiar su nivel.'; end if;
  if x.master_id is not null and not exists (select 1 from public.alm_fl_documentos h where h.id = x.master_id and h.localidad_id = v_loc and h.nivel = 'MÁSTER' and h.estado not in ('ANULADA', 'CERRADA') and h.modo = x.modo) then raise exception 'Elige un máster abierto de esta empresa y del mismo medio de transporte.'; end if;
  select iso = 'GTQ' into v_gtq from public.monedas where id = x.moneda_id; if v_gtq is null then raise exception 'Elige la moneda.'; end if; if v_gtq then x.tipo_cambio := 1; end if;
  if (x.moneda_id <> d.moneda_id or x.tipo_cambio <> d.tipo_cambio) and exists (select 1 from public.alm_fl_cargos c left join public.alm_cargos a on a.id = c.cargo_id where c.documento_id = d.id and (c.factura is not null or c.pagado is not null or a.estado <> 'ANULADO')) then raise exception 'Ya hay cargos cobrados o pagados: la moneda y el tipo de cambio no se cambian.'; end if;
  x.tercero := left(coalesce((select nombre from public.clientes where id = x.cliente_id), nullif(btrim(x.tercero), '')), 200);
  v_t := public.alm_fl_restringido_int(v_loc, concat_ws(' | ', x.tercero, x.embarcador, x.consignatario, x.notificar)); if v_t is not null then raise exception 'No se puede continuar: % está en la lista de personas restringidas.', v_t; end if;
  update public.alm_fl_documentos set (nivel, master_id, fecha, vence, cliente_id, tercero, modo, sentido, servicio, incoterm, origen_id, destino_id, recepcion, entrega, salida_id, transportista_id, agente_id, nave, viaje, corte, sale, llega, embarcador, consignatario, notificar, guia, guia_master, flete, valor_declarado, kg_m3, vendedor_id, comision_pct, agente_pct, moneda_id, tipo_cambio, referencia, declaracion, terminos, observaciones)
    = (x.nivel, x.master_id, x.fecha, x.vence, x.cliente_id, x.tercero, x.modo, x.sentido, left(x.servicio, 60), left(x.incoterm, 10), x.origen_id, x.destino_id, left(x.recepcion, 300), left(x.entrega, 300), x.salida_id, x.transportista_id, x.agente_id, left(x.nave, 120), left(x.viaje, 60), x.corte, x.sale, x.llega, left(x.embarcador, 600), left(x.consignatario, 600), left(x.notificar, 600), nullif(upper(btrim(left(x.guia, 60))), ''), nullif(upper(btrim(left(x.guia_master, 60))), ''), x.flete, x.valor_declarado, x.kg_m3, x.vendedor_id, x.comision_pct, x.agente_pct, x.moneda_id, x.tipo_cambio, left(x.referencia, 100), left(x.declaracion, 60), left(x.terminos, 2000), left(x.observaciones, 1000)) where id = d.id;
  if p ? 'contenedores' then
    for r in select y.*, o.i from jsonb_array_elements(p->'contenedores') with ordinality o(j, i), lateral jsonb_to_record(o.j) y(id bigint, tipo_id bigint, numero text, sello text, tara numeric, dias_libres integer, tarifa_demora numeric, lugar_devolucion text) order by o.i loop
      if r.tipo_id is null then raise exception 'Elige el tipo del contenedor %.', r.i; end if;
      if r.id is not null then update public.alm_fl_contenedores set tipo_id = r.tipo_id, numero = nullif(upper(regexp_replace(r.numero, '[^A-Za-z0-9]', '', 'g')), ''), sello = nullif(btrim(r.sello), ''), tara = r.tara, dias_libres = coalesce(r.dias_libres, 0), tarifa_demora = coalesce(r.tarifa_demora, 0), lugar_devolucion = left(r.lugar_devolucion, 200) where id = r.id and documento_id = d.id returning id into v_k; if v_k is null then raise exception 'El contenedor % ya no existe.', r.i; end if;
      else insert into public.alm_fl_contenedores (organizacion_id, localidad_id, documento_id, tipo_id, numero, sello, tara, dias_libres, tarifa_demora, lugar_devolucion, ejemplo) values (v_org, v_loc, d.id, r.tipo_id, nullif(upper(regexp_replace(r.numero, '[^A-Za-z0-9]', '', 'g')), ''), nullif(btrim(r.sello), ''), r.tara, coalesce(r.dias_libres, 0), coalesce(r.tarifa_demora, 0), left(r.lugar_devolucion, 200), d.ejemplo) returning id into v_k; end if;
      v_cont := v_cont || v_k; v_k := null;
    end loop; delete from public.alm_fl_contenedores where documento_id = d.id and not (id = any (v_cont));
  end if;
  if p ? 'carga' then
    delete from public.alm_fl_carga where documento_id = d.id; n := 0;
    for r in select y.* from jsonb_array_elements(p->'carga') with ordinality o(j, i), lateral jsonb_to_record(o.j) y(cont integer, recibo_id bigint, producto_id bigint, descripcion text, marcas text, empaque text, bultos numeric, cantidad numeric, peso numeric, largo numeric, ancho numeric, alto numeric, volumen numeric, partida text, pais text, valor numeric, onu text, clase_peligro text) order by o.i loop
      n := n + 1; if nullif(btrim(r.descripcion), '') is null then raise exception 'Describe la carga de la línea %.', n; end if; if not (r.bultos >= 1) then raise exception 'La línea % necesita al menos un bulto.', n; end if;
      if nullif(btrim(r.clase_peligro), '') is not null and nullif(btrim(r.onu), '') is null then raise exception 'La línea % es mercancía peligrosa: escribe su número ONU.', n; end if;
      if r.recibo_id is not null and not exists (select 1 from public.alm_documentos z where z.id = r.recibo_id and z.localidad_id = v_loc and z.tipo = 'RECIBO') then raise exception 'El recibo de la línea % no es de esta empresa.', n; end if;
      if r.producto_id is not null and not exists (select 1 from public.productos z where z.id = r.producto_id and z.localidad_id = v_loc) then raise exception 'El producto de la línea % no es de esta empresa.', n; end if;
      insert into public.alm_fl_carga (organizacion_id, localidad_id, documento_id, linea, contenedor_id, recibo_id, producto_id, descripcion, marcas, empaque, bultos, cantidad, peso, largo, ancho, alto, volumen, partida, pais, valor, onu, clase_peligro)
      values (v_org, v_loc, d.id, n, case when r.cont between 1 and cardinality(v_cont) then v_cont[r.cont] end, r.recibo_id, r.producto_id, left(btrim(r.descripcion), 300), left(r.marcas, 200), left(r.empaque, 60), round(r.bultos)::integer, coalesce(r.cantidad, 0), coalesce(r.peso, 0), nullif(r.largo, 0), nullif(r.ancho, 0), nullif(r.alto, 0),
        case when r.largo > 0 and r.ancho > 0 and r.alto > 0 then round(r.largo * r.ancho * r.alto * round(r.bultos) / 1000000, 4) else coalesce(r.volumen, 0) end, left(r.partida, 20), left(r.pais, 60), coalesce(r.valor, 0), nullif(upper(btrim(left(r.onu, 10))), ''), nullif(btrim(left(r.clase_peligro, 20)), ''));
    end loop;
  end if;
  if p ? 'cargos' then
    n := 0;
    for r in select y.* from jsonb_array_elements(p->'cargos') with ordinality o(j, i), lateral jsonb_to_record(o.j) y(id bigint, tipo text, concepto_id bigint, descripcion text, base text, contenedor_id bigint, cantidad numeric, tarifa numeric, minimo numeric, cliente_id bigint, acreedor_id bigint, tercero text) order by o.i loop
      n := n + 1; if not (r.tarifa >= 0) then raise exception 'Revisa la tarifa del cargo %.', n; end if; v_t := left(coalesce(nullif(btrim(r.descripcion), ''), (select nombre from public.alm_fl_catalogos where id = r.concepto_id)), 200); if v_t is null then raise exception 'Elige el concepto del cargo %.', n; end if;
      if r.acreedor_id is not null and not exists (select 1 from public.alm_fl_catalogos z where z.id = r.acreedor_id and z.localidad_id = v_loc and z.clase in ('TRANSPORTISTA', 'AGENTE')) then raise exception 'A quién se paga el cargo % no es de esta empresa.', n; end if;
      if r.id is not null then
        update public.alm_fl_cargos c set linea = n, tipo = r.tipo, concepto_id = r.concepto_id, descripcion = v_t, base = r.base, contenedor_id = case when r.base = 'CONTENEDOR' then r.contenedor_id end, cantidad = case when r.base = 'FIJO' then coalesce(r.cantidad, 1) else c.cantidad end, tarifa = r.tarifa, minimo = coalesce(r.minimo, 0), cliente_id = case when r.tipo = 'INGRESO' then r.cliente_id end, acreedor_id = case when r.tipo = 'COSTO' then r.acreedor_id end, tercero = left(r.tercero, 200)
          where c.id = r.id and c.documento_id = d.id and c.auto is null and c.factura is null and c.pagado is null and not exists (select 1 from public.alm_cargos a where a.id = c.cargo_id and a.estado <> 'ANULADO'); v_k := r.id;
      else insert into public.alm_fl_cargos (organizacion_id, localidad_id, documento_id, linea, tipo, concepto_id, descripcion, base, contenedor_id, cantidad, tarifa, minimo, cliente_id, acreedor_id, tercero, ejemplo) values (v_org, v_loc, d.id, n, r.tipo, r.concepto_id, v_t, r.base, case when r.base = 'CONTENEDOR' then r.contenedor_id end, coalesce(r.cantidad, 1), r.tarifa, coalesce(r.minimo, 0), case when r.tipo = 'INGRESO' then r.cliente_id end, case when r.tipo = 'COSTO' then r.acreedor_id end, left(r.tercero, 200), d.ejemplo) returning id into v_k; end if;
      v_vivos := v_vivos || v_k;
    end loop;
    if exists (select 1 from public.alm_fl_cargos c left join public.alm_cargos a on a.id = c.cargo_id where c.documento_id = d.id and not (c.id = any (v_vivos)) and (c.factura is not null or c.pagado is not null or a.estado <> 'ANULADO')) then raise exception 'Un cargo que ya se cobró o se pagó no se puede quitar.'; end if;
    delete from public.alm_fl_cargos where documento_id = d.id and not (id = any (v_vivos));
  end if;
  perform public.alm_fl_recalcular_int(d.id); if x.master_id is not null then perform public.alm_fl_recalcular_int(x.master_id); end if; if d.master_id is not null and d.master_id is distinct from x.master_id then perform public.alm_fl_recalcular_int(d.master_id); end if;
  if v_id is null then perform public.alm_fl_evento_int(d.id, case d.clase when 'COTIZACIÓN' then 'Cotización creada' when 'RESERVA' then 'Reserva creada' else 'Embarque abierto' end, null, d.clase <> 'COTIZACIÓN'); end if;
  return d.id;
end $f$;
create or replace function public.alm_fl_guardar(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
begin perform public.alm_opera_int((p->>'localidad_id')::bigint); return public.alm_fl_guardar_int((p - 'ejemplo') || '{"origen": "PANTALLA"}'); end $f$;

-- ---------- 3. Copiar y convertir ----------
-- De cotización a reserva o embarque, de reserva a embarque, o una copia nueva de la misma clase.
create or replace function public.alm_fl_copiar(p_id bigint, p_clase text) returns bigint language plpgsql security definer set search_path = '' as $f$
declare d public.alm_fl_documentos; v bigint; v_mismo boolean; j jsonb; v_cont bigint[];
begin
  select * into d from public.alm_fl_documentos where id = p_id; if d.id is null then raise exception 'El documento no existe.'; end if; perform public.alm_opera_int(d.localidad_id); select * into d from public.alm_fl_documentos where id = p_id for update; v_mismo := p_clase = d.clase;
  if not v_mismo then
    if not ((d.clase = 'COTIZACIÓN' and p_clase in ('RESERVA', 'OPERACIÓN')) or (d.clase = 'RESERVA' and p_clase = 'OPERACIÓN')) then raise exception 'Ese documento no se puede convertir así.'; end if;
    if d.estado = 'CONVERTIDA' then raise exception 'El documento % ya se convirtió.', d.numero; end if; if d.estado in ('ANULADA', 'RECHAZADA') then raise exception 'El documento % está %.', d.numero, lower(d.estado); end if;
    if d.clase = 'COTIZACIÓN' and d.estado <> 'ACEPTADA' then raise exception 'Primero marca la cotización como aceptada.'; end if;
  end if;
  select coalesce(array_agg(id order by id), '{}') into v_cont from public.alm_fl_contenedores where documento_id = p_id;
  j := to_jsonb(d) - array['id', 'numero', 'estado', 'guia', 'master_id', 'vence', 'motivo', 'fecha'] || jsonb_build_object('clase', p_clase, 'nivel', case when v_mismo then d.nivel else 'DIRECTO' end, 'desde_id', case when v_mismo then null else d.id end, 'origen', case when v_mismo then 'COPIA' else d.clase end,
    'contenedores', coalesce((select jsonb_agg(jsonb_build_object('tipo_id', k.tipo_id, 'numero', case when not v_mismo then k.numero end, 'sello', case when not v_mismo then k.sello end, 'tara', k.tara, 'dias_libres', k.dias_libres, 'tarifa_demora', k.tarifa_demora, 'lugar_devolucion', k.lugar_devolucion) order by k.id) from public.alm_fl_contenedores k where k.documento_id = p_id), '[]'),
    'carga', coalesce((select jsonb_agg(to_jsonb(c) - 'id' || jsonb_build_object('cont', array_position(v_cont, c.contenedor_id), 'recibo_id', case when not v_mismo then c.recibo_id end) order by c.linea) from public.alm_fl_carga c where c.documento_id = p_id), '[]'),
    'cargos', coalesce((select jsonb_agg(jsonb_build_object('tipo', c.tipo, 'concepto_id', c.concepto_id, 'descripcion', c.descripcion, 'base', c.base, 'contenedor_id', c.contenedor_id, 'cantidad', c.cantidad, 'tarifa', c.tarifa, 'minimo', c.minimo, 'cliente_id', c.cliente_id, 'acreedor_id', c.acreedor_id, 'tercero', c.tercero) order by c.linea) from public.alm_fl_cargos c where c.documento_id = p_id and c.auto is null), '[]'));
  if v_mismo then j := j - array['salida_id', 'nave', 'viaje', 'corte', 'sale', 'llega', 'guia_master', 'declaracion']; end if;
  v := public.alm_fl_guardar_int(j); if not v_mismo then update public.alm_fl_documentos set estado = 'CONVERTIDA' where id = p_id; end if; return v;
end $f$;

-- ---------- 4. Estados, seguimiento y cierre ----------
create or replace function public.alm_fl_utilidad_int(p_doc bigint) returns numeric language sql stable security definer set search_path = '' as $f$
  with d as (select * from public.alm_fl_documentos where id = p_doc), h as (select z.id, m.cobrable from d join public.alm_fl_documentos z on z.master_id = d.master_id and z.estado <> 'ANULADA' cross join lateral public.alm_fl_medidas_int(z.id) m),
  f as (select case when sum(cobrable) > 0 then sum(cobrable) filter (where id = p_doc) / sum(cobrable) else 1.0 / nullif(count(*), 0) end k from h)
  select round(coalesce((select sum(case c.tipo when 'INGRESO' then c.monto else -c.monto end) from public.alm_fl_cargos c where c.documento_id = p_doc and c.auto is null), 0) * (select tipo_cambio from d)
    + coalesce((select sum(case c.tipo when 'INGRESO' then c.monto else -c.monto end) * max(m.tipo_cambio) from d join public.alm_fl_documentos m on m.id = d.master_id and m.estado <> 'ANULADA' join public.alm_fl_cargos c on c.documento_id = m.id and c.auto is null), 0) * coalesce((select k from f), 0), 2)
$f$;
create or replace function public.alm_fl_estado(p_id bigint, p_estado text, p_motivo text default null, p_autoriza boolean default false) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.alm_fl_documentos; s public.alm_fl_salidas; r record; v_u numeric; v_n integer;
begin
  select * into d from public.alm_fl_documentos where id = p_id; if d.id is null then raise exception 'El documento no existe.'; end if; perform public.alm_opera_int(d.localidad_id); select * into d from public.alm_fl_documentos where id = p_id for update;
  if d.estado = p_estado then return; end if;
  if p_estado = 'ANULADA' then
    if nullif(btrim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if; if d.estado in ('CONVERTIDA', 'CERRADA', 'ANULADA') then raise exception 'El documento está %: no se puede anular.', lower(d.estado); end if;
    if exists (select 1 from public.alm_fl_cargos c left join public.alm_cargos a on a.id = c.cargo_id where c.documento_id = p_id and (c.factura is not null or c.pagado is not null or a.estado <> 'ANULADO')) then raise exception 'Tiene cargos cobrados o pagados: anúlalos primero.'; end if;
    if exists (select 1 from public.alm_fl_documentos where master_id = p_id and estado <> 'ANULADA') then raise exception 'El máster tiene casas: quítalas o anúlalas primero.'; end if;
    update public.alm_fl_documentos set estado = 'CONFIRMADA' where id = d.desde_id and clase = 'RESERVA' and estado = 'CONVERTIDA'; update public.alm_fl_documentos set estado = 'ACEPTADA' where id = d.desde_id and clase = 'COTIZACIÓN' and estado = 'CONVERTIDA';
  elsif p_estado = 'ABIERTA' and d.estado = 'CERRADA' then
    if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede reabrir un embarque.'; end if;
    if exists (select 1 from public.alm_fl_cargos where documento_id = p_id and auto is not null and (pagado is not null or factura is not null)) then raise exception 'La participación o la comisión ya se pagó: quita el pago antes de reabrir.'; end if;
    delete from public.alm_fl_cargos where documento_id = p_id and auto is not null; update public.alm_fl_documentos set estado = case when entregado is not null then 'ENTREGADA' when arribo is not null then 'ARRIBADA' else 'ABIERTA' end, motivo = null where id = p_id; perform public.alm_fl_evento_int(p_id, 'Embarque reabierto', p_motivo, false); return;
  elsif p_estado = 'CERRADA' then
    if d.clase <> 'OPERACIÓN' or d.estado in ('CERRADA', 'ANULADA') then raise exception 'Solo se cierra un embarque abierto.'; end if; if d.estado <> 'ENTREGADA' and not p_autoriza then raise exception 'El embarque todavía no se ha entregado.'; end if;
    if d.nivel = 'MÁSTER' and exists (select 1 from public.alm_fl_documentos where master_id = p_id and estado not in ('CERRADA', 'ANULADA')) then raise exception 'Cierra primero las casas de este máster.'; end if;
    select count(*) into v_n from public.alm_fl_cargos c left join public.alm_cargos a on a.id = c.cargo_id where c.documento_id = p_id and c.tipo = 'INGRESO' and c.monto > 0 and coalesce(a.estado, 'ANULADO') = 'ANULADO'; if v_n > 0 and not p_autoriza then raise exception 'Faltan % cargos por pasar a cobro.', v_n; end if;
    if d.nivel <> 'MÁSTER' then
      v_u := greatest(0, public.alm_fl_utilidad_int(p_id)); delete from public.alm_fl_cargos where documento_id = p_id and auto is not null and pagado is null and factura is null;
      if d.agente_pct > 0 and d.agente_id is not null and v_u > 0 then insert into public.alm_fl_cargos (organizacion_id, localidad_id, documento_id, linea, tipo, descripcion, cantidad, tarifa, monto, acreedor_id, auto, ejemplo) values (d.organizacion_id, d.localidad_id, p_id, 900, 'COSTO', 'Participación del agente · ' || d.agente_pct || ' % de la utilidad', 1, round(v_u * d.agente_pct / 100 / d.tipo_cambio, 2), round(v_u * d.agente_pct / 100 / d.tipo_cambio, 2), d.agente_id, 'AGENTE', d.ejemplo); v_u := v_u * (1 - d.agente_pct / 100); end if;
      if d.comision_pct > 0 and d.vendedor_id is not null and v_u > 0 then insert into public.alm_fl_cargos (organizacion_id, localidad_id, documento_id, linea, tipo, descripcion, cantidad, tarifa, monto, tercero, auto, ejemplo) values (d.organizacion_id, d.localidad_id, p_id, 901, 'COSTO', 'Comisión del vendedor · ' || d.comision_pct || ' % de la utilidad', 1, round(v_u * d.comision_pct / 100 / d.tipo_cambio, 2), round(v_u * d.comision_pct / 100 / d.tipo_cambio, 2), (select nombre from public.vendedores where id = d.vendedor_id), 'COMISIÓN', d.ejemplo); end if;
    end if;
  elsif not ((d.clase = 'COTIZACIÓN' and d.estado in ('BORRADOR', 'ENVIADA', 'ACEPTADA', 'RECHAZADA') and p_estado in ('BORRADOR', 'ENVIADA', 'ACEPTADA', 'RECHAZADA')) or (d.clase = 'RESERVA' and d.estado in ('SOLICITADA', 'CONFIRMADA') and p_estado in ('SOLICITADA', 'CONFIRMADA'))) then raise exception 'El documento no puede pasar de % a %.', lower(d.estado), lower(p_estado); end if;
  if p_estado in ('ENVIADA', 'ACEPTADA') and not exists (select 1 from public.alm_fl_cargos where documento_id = p_id and tipo = 'INGRESO' and monto > 0) then raise exception 'La cotización no tiene precios: agrega los cargos de venta.'; end if;
  if p_estado = 'ACEPTADA' and d.vence < public.alm_hoy() and not p_autoriza then raise exception 'La cotización venció el %.', to_char(d.vence, 'DD/MM/YYYY'); end if;
  if p_estado = 'CONFIRMADA' and d.salida_id is not null and not p_autoriza then
    select * into s from public.alm_fl_salidas where id = d.salida_id; if s.estado <> 'PROGRAMADA' then raise exception 'Ese viaje ya %.', case s.estado when 'CANCELADA' then 'se canceló' else 'salió' end; end if; if s.corte < public.alm_hoy() then raise exception 'El corte del viaje fue el %.', to_char(s.corte, 'DD/MM/YYYY'); end if;
    select coalesce(sum(m.m3), 0) m3, coalesce(sum(m.peso), 0) peso into r from public.alm_fl_documentos z cross join lateral public.alm_fl_medidas_int(z.id) m where z.salida_id = d.salida_id and z.nivel <> 'MÁSTER' and (z.id = p_id or (z.clase = 'RESERVA' and z.estado = 'CONFIRMADA') or (z.clase = 'OPERACIÓN' and z.estado <> 'ANULADA'));
    if r.m3 > s.volumen or r.peso > s.peso then raise exception 'No hay espacio en el viaje: con esta reserva irían % m³ y % kg.', round(r.m3, 2), round(r.peso); end if;
  end if;
  update public.alm_fl_documentos set estado = p_estado, motivo = case when p_estado in ('ANULADA', 'RECHAZADA') then left(p_motivo, 300) end where id = p_id;
  if p_estado = 'ANULADA' and d.master_id is not null then perform public.alm_fl_recalcular_int(d.master_id); end if;
  perform public.alm_fl_evento_int(p_id, case p_estado when 'BORRADOR' then 'Cotización en borrador' when 'ENVIADA' then 'Cotización enviada' when 'ACEPTADA' then 'Cotización aceptada' when 'RECHAZADA' then 'Cotización rechazada' when 'SOLICITADA' then 'Reserva por confirmar' when 'CONFIRMADA' then 'Reserva confirmada' when 'CERRADA' then 'Embarque cerrado' else 'Documento anulado' end, p_motivo, p_estado in ('ENVIADA', 'CONFIRMADA'));
end $f$;
-- Un evento del catálogo puede mover el estado del embarque. Lo que se registra en el máster también se registra en sus casas.
create or replace function public.alm_fl_evento(p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.alm_fl_documentos := public.alm_fl_abierto_int((p->>'documento_id')::bigint); e public.alm_fl_catalogos; z record; v_f timestamptz := coalesce((p->>'fecha')::timestamp at time zone 'America/Guatemala', now()); v_dia date; v_ord text[] := array['ABIERTA', 'EN TRÁNSITO', 'ARRIBADA', 'LIBERADA', 'ENTREGADA'];
begin
  if d.clase = 'COTIZACIÓN' then raise exception 'El seguimiento empieza con la reserva.'; end if; if v_f > now() + interval '10 minutes' then raise exception 'La fecha del evento todavía no llega.'; end if; v_dia := (v_f at time zone 'America/Guatemala')::date;
  select * into e from public.alm_fl_catalogos where id = (p->>'evento_id')::bigint and localidad_id = d.localidad_id and clase = 'EVENTO'; if e.id is null then raise exception 'Elige el evento.'; end if;
  if e.efecto is not null and d.clase <> 'OPERACIÓN' then raise exception 'Convierte la reserva en embarque para registrar este evento.'; end if;
  for z in select * from public.alm_fl_documentos where id = d.id or (master_id = d.id and estado not in ('CERRADA', 'ANULADA')) loop
    insert into public.alm_fl_eventos (organizacion_id, localidad_id, documento_id, evento_id, fecha, titulo, lugar, nota, visible, usuario, ejemplo) values (z.organizacion_id, z.localidad_id, z.id, e.id, v_f, e.nombre, left(p->>'lugar', 200), left(p->>'nota', 500), coalesce((p->>'visible')::boolean, true) and z.cliente_id is not null, public.alm_quien(), z.ejemplo);
    if e.efecto is not null and array_position(v_ord, e.efecto) > array_position(v_ord, z.estado) then update public.alm_fl_documentos set estado = e.efecto where id = z.id; end if;
    if e.efecto = 'ARRIBADA' then update public.alm_fl_documentos set arribo = coalesce(arribo, v_dia) where id = z.id; elsif e.efecto = 'ENTREGADA' then update public.alm_fl_documentos set entregado = coalesce(entregado, v_dia) where id = z.id; end if;
  end loop;
end $f$;
create or replace function public.alm_fl_contenedor(p_id bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare k public.alm_fl_contenedores;
begin
  select * into k from public.alm_fl_contenedores where id = p_id; if k.id is null then raise exception 'El contenedor no existe.'; end if; perform public.alm_opera_int(k.localidad_id); if exists (select 1 from public.alm_fl_documentos where id = k.documento_id and estado in ('ANULADA', 'CONVERTIDA')) then raise exception 'El documento de este contenedor ya no está vigente.'; end if;
  if greatest((p->>'descargado')::date, (p->>'retirado')::date, (p->>'devuelto')::date) > public.alm_hoy() then raise exception 'La fecha todavía no llega.'; end if;
  update public.alm_fl_contenedores set numero = coalesce(nullif(upper(regexp_replace(p->>'numero', '[^A-Za-z0-9]', '', 'g')), ''), numero), sello = nullif(btrim(p->>'sello'), ''), descargado = (p->>'descargado')::date, retirado = (p->>'retirado')::date, devuelto = (p->>'devuelto')::date, dias_libres = coalesce((p->>'dias_libres')::integer, dias_libres), tarifa_demora = coalesce((p->>'tarifa_demora')::numeric, tarifa_demora), lugar_devolucion = left(p->>'lugar_devolucion', 200) where id = p_id;
end $f$;
create or replace function public.alm_fl_tarea(p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.alm_fl_documentos;
begin
  if p->>'id' is not null then
    perform public.alm_opera_int((select localidad_id from public.alm_fl_tareas where id = (p->>'id')::bigint));
    if (p->>'quitar')::boolean then delete from public.alm_fl_tareas where id = (p->>'id')::bigint; else update public.alm_fl_tareas set hecha_en = case when (p->>'hecha')::boolean then now() end, hecha_por = case when (p->>'hecha')::boolean then public.alm_quien() end where id = (p->>'id')::bigint; end if; return;
  end if;
  select * into d from public.alm_fl_documentos where id = (p->>'documento_id')::bigint; perform public.alm_opera_int(d.localidad_id); if nullif(btrim(p->>'titulo'), '') is null or p->>'fecha' is null then raise exception 'Escribe la tarea y su fecha.'; end if;
  if p->>'perfil_id' is not null and not exists (select 1 from public.perfiles c where c.id = (p->>'perfil_id')::uuid and c.activo and (c.es_global or c.organizacion_id = d.organizacion_id)) then raise exception 'Elige un responsable de esta organización.'; end if;
  insert into public.alm_fl_tareas (organizacion_id, localidad_id, documento_id, titulo, fecha, perfil_id, usuario, ejemplo) values (d.organizacion_id, d.localidad_id, d.id, left(btrim(p->>'titulo'), 200), (p->>'fecha')::date, (p->>'perfil_id')::uuid, public.alm_quien(), d.ejemplo);
end $f$;
create or replace function public.alm_fl_adjunto(p jsonb) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare d public.alm_fl_documentos; a public.alm_fl_adjuntos; v bigint;
begin
  if p->>'id' is not null then
    select * into a from public.alm_fl_adjuntos where id = (p->>'id')::bigint; if a.id is null then raise exception 'El archivo ya no existe.'; end if;
    if p->>'accion' = 'leer' then if not (a.organizacion_id = any (public.alm_organizaciones())) then raise exception 'No tienes acceso a este archivo.' using errcode = '42501'; end if; return jsonb_build_object('nombre', a.nombre, 'datos', a.datos); end if;
    perform public.alm_opera_int(a.localidad_id); if p->>'accion' = 'quitar' then delete from public.alm_fl_adjuntos where id = a.id; else update public.alm_fl_adjuntos set visible = (p->>'visible')::boolean where id = a.id; end if; return null;
  end if;
  select * into d from public.alm_fl_documentos where id = (p->>'documento_id')::bigint; perform public.alm_opera_int(d.localidad_id);
  insert into public.alm_fl_adjuntos (organizacion_id, localidad_id, documento_id, nombre, datos, visible, usuario, ejemplo) values (d.organizacion_id, d.localidad_id, d.id, left(coalesce(nullif(btrim(p->>'nombre'), ''), 'Adjunto'), 150), p->>'datos', coalesce((p->>'visible')::boolean, false), public.alm_quien(), d.ejemplo) returning id into v; return to_jsonb(v);
end $f$;

-- ---------- 5. Cobro al cliente y costos ----------
-- Los cargos de venta pasan a «Cobros del almacén», donde se emiten, se facturan, se pagan y se contabilizan.
create or replace function public.alm_fl_cobrar(p_ids bigint[]) returns integer language plpgsql security definer set search_path = '' as $f$
declare r record; v bigint; n integer := 0;
begin
  perform public.alm_opera_int((select localidad_id from public.alm_fl_cargos where id = p_ids[1]));
  for r in select c.*, d.clase, d.estado, d.numero, d.moneda_id, d.ejemplo ej, coalesce(c.cliente_id, d.cliente_id) cli from public.alm_fl_cargos c join public.alm_fl_documentos d on d.id = c.documento_id where c.id = any (p_ids) order by c.linea loop
    if r.localidad_id <> (select localidad_id from public.alm_fl_cargos where id = p_ids[1]) then raise exception 'Los cargos son de empresas distintas.'; end if;
    if r.tipo <> 'INGRESO' or r.monto <= 0 then raise exception '«%» no es un cargo de venta con valor.', r.descripcion; end if; if r.clase <> 'OPERACIÓN' or r.estado in ('ANULADA', 'CERRADA') then raise exception 'Solo se cobra un embarque abierto.'; end if;
    if r.cli is null then raise exception 'Elige en el embarque % un cliente del catálogo para poder cobrarle.', r.numero; end if; if exists (select 1 from public.alm_cargos where id = r.cargo_id and estado <> 'ANULADO') then raise exception '«%» ya está en Cobros.', r.descripcion; end if;
    insert into public.alm_cargos (organizacion_id, localidad_id, cliente_id, fecha, concepto, cantidad, tarifa, monto, moneda_id, clave, ejemplo) values (r.organizacion_id, r.localidad_id, r.cli, public.alm_hoy(), left(r.descripcion || ' · Embarque ' || r.numero, 200), 1, r.monto, r.monto, r.moneda_id, 'FLETE:' || r.id, r.ej) returning id into v;
    update public.alm_fl_cargos set cargo_id = v where id = r.id; n := n + 1;
  end loop; return n;
end $f$;
-- p: { factura, factura_fecha, pagado, quitar }
create or replace function public.alm_fl_costo(p_ids bigint[], p jsonb) returns integer language plpgsql security definer set search_path = '' as $f$
declare n integer;
begin
  perform public.alm_opera_int((select localidad_id from public.alm_fl_cargos where id = p_ids[1])); if (select count(distinct localidad_id) from public.alm_fl_cargos where id = any (p_ids)) > 1 then raise exception 'Los costos son de empresas distintas.'; end if;
  if exists (select 1 from public.alm_fl_cargos c join public.alm_fl_documentos d on d.id = c.documento_id where c.id = any (p_ids) and (c.tipo <> 'COSTO' or d.clase <> 'OPERACIÓN' or d.estado = 'ANULADA')) then raise exception 'Solo se registran costos de embarques vigentes.'; end if;
  if (p->>'pagado')::date > public.alm_hoy() or (p->>'factura_fecha')::date > public.alm_hoy() then raise exception 'La fecha todavía no llega.'; end if;
  update public.alm_fl_cargos set factura = case when (p->>'quitar')::boolean then null else coalesce(nullif(left(btrim(p->>'factura'), 60), ''), factura) end, factura_fecha = case when (p->>'quitar')::boolean then null else coalesce((p->>'factura_fecha')::date, factura_fecha) end, pagado = case when (p->>'quitar')::boolean then null else coalesce((p->>'pagado')::date, pagado) end where id = any (p_ids); get diagnostics n = row_count; return n;
end $f$;
-- Del almacén al embarque y del embarque al almacén.
create or replace function public.alm_fl_traer(p_doc bigint, p_recibos bigint[]) returns integer language plpgsql security definer set search_path = '' as $f$
declare d public.alm_fl_documentos := public.alm_fl_abierto_int(p_doc); n integer; k integer := (select coalesce(max(linea), 0) from public.alm_fl_carga where documento_id = p_doc);
begin
  if exists (select 1 from unnest(p_recibos) r left join public.alm_documentos z on z.id = r and z.localidad_id = d.localidad_id and z.tipo = 'RECIBO' and z.estado in ('RECIBIDO', 'PARCIAL') where z.id is null) then raise exception 'Uno de los recibos no está recibido o es de otra empresa.'; end if;
  if exists (select 1 from public.alm_documentos z where z.id = any (p_recibos) and z.ejemplo <> d.ejemplo) then raise exception 'No se mezclan datos de prueba con datos reales.'; end if;
  if exists (select 1 from public.alm_fl_carga c join public.alm_fl_documentos z on z.id = c.documento_id where c.recibo_id = any (p_recibos) and z.clase = d.clase and z.estado <> 'ANULADA') then raise exception 'Uno de los recibos ya está en un embarque.'; end if;
  insert into public.alm_fl_carga (organizacion_id, localidad_id, documento_id, linea, recibo_id, producto_id, descripcion, empaque, bultos, cantidad, peso, largo, ancho, alto, volumen, valor)
  select d.organizacion_id, d.localidad_id, p_doc, k + row_number() over (order by z.numero, l.linea), z.id, l.producto_id, l.descripcion, 'CAJA', b.n, l.hecha, coalesce(nullif(l.peso, 0), round(l.hecha * a.peso, 2), 0), nullif(l.largo, 0), nullif(l.ancho, 0), nullif(l.alto, 0),
    coalesce(case when l.largo > 0 and l.ancho > 0 and l.alto > 0 then round(l.largo * l.ancho * l.alto * b.n / 1000000, 4) end, round(l.hecha * a.largo * a.ancho * a.alto / 1000000, 4), 0), round(l.hecha * l.costo, 2)
  from public.alm_documentos z join public.alm_lineas l on l.documento_id = z.id and l.hecha > 0 left join public.alm_articulos a on a.localidad_id = z.localidad_id and a.producto_id = l.producto_id cross join lateral (select greatest(1, coalesce(l.bultos, ceil(l.hecha / nullif(a.por_caja, 0)), ceil(l.hecha)))::integer n) b where z.id = any (p_recibos);
  get diagnostics n = row_count; perform public.alm_fl_recalcular_int(p_doc); if d.master_id is not null then perform public.alm_fl_recalcular_int(d.master_id); end if; return n;
end $f$;
create or replace function public.alm_fl_entrante(p_doc bigint, p_bodega bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare d public.alm_fl_documentos := public.alm_fl_abierto_int(p_doc); v bigint; j jsonb;
begin
  if d.clase <> 'OPERACIÓN' or d.sentido not in ('IMPORTACIÓN', 'NACIONAL', 'TRÁNSITO') then raise exception 'El entrante se crea desde un embarque que llega.'; end if;
  if exists (select 1 from public.alm_documentos where localidad_id = d.localidad_id and origen = 'FLETE' and origen_id = p_doc and estado <> 'ANULADO') then raise exception 'Este embarque ya tiene su entrante en el almacén.'; end if;
  select jsonb_agg(jsonb_build_object('producto_id', producto_id, 'descripcion', descripcion, 'cantidad', case when cantidad > 0 then cantidad else bultos end, 'bultos', bultos, 'peso', peso, 'largo', largo, 'ancho', ancho, 'alto', alto, 'costo', case when valor > 0 then round(valor / case when cantidad > 0 then cantidad else bultos end, 4) end) order by linea) into j from public.alm_fl_carga where documento_id = p_doc and producto_id is not null;
  if j is null then raise exception 'Enlaza al menos una línea de la carga con un producto del catálogo.'; end if;
  v := public.alm_doc_guardar_int(jsonb_build_object('localidad_id', d.localidad_id, 'tipo', 'RECIBO', 'bodega_id', p_bodega, 'cliente_id', d.cliente_id, 'tercero', d.tercero, 'compromiso', greatest(d.llega, public.alm_hoy()), 'referencia', coalesce(d.guia, d.guia_master, 'EMBARQUE ' || d.numero), 'transportista', (select nombre from public.alm_fl_catalogos where id = d.transportista_id), 'guia', coalesce(d.guia, d.guia_master), 'moneda_id', d.moneda_id, 'tipo_cambio', d.tipo_cambio, 'origen', 'FLETE', 'origen_id', p_doc, 'ejemplo', d.ejemplo, 'lineas', j)); return (select numero from public.alm_documentos where id = v);
end $f$;
