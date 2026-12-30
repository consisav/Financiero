-- 746 · Administración Avícola: procesos. Va después del 745 y se puede repetir. Sigue el 747 (contabilidad y ejemplo).
--   Todo cambio de existencias de alimento, aves y huevos pasa por aquí para que siempre cuadre.

-- ---------- 1. Ayudas ----------
create or replace function public.avi_exige(p_org bigint) returns void language plpgsql stable security definer set search_path = '' as $f$
begin
  if p_org is null then raise exception 'El registro no existe.'; end if;
  if not (p_org = any (public.avi_editables())) then raise exception 'No tienes permiso para operar la granja en esta organización.'; end if;
end;
$f$;
create or replace function public.avi_loc_int(p_loc bigint) returns bigint language plpgsql stable security definer set search_path = '' as $f$
declare v bigint; begin select organizacion_id into v from public.localidades where id = p_loc; perform public.avi_exige(v); return v; end;
$f$;
create or replace function public.avi_hoy() returns date language sql stable set search_path = '' as $f$ select (now() at time zone 'America/Guatemala')::date $f$;
create or replace function public.avi_ej_int() returns boolean language sql stable set search_path = '' as $f$ select coalesce(current_setting('avi.ejemplo', true), '') = 'si' $f$;
create or replace function public.avi_t_int(p text) returns text language sql immutable set search_path = '' as $f$ select nullif(upper(trim(p)), '') $f$;
-- Fecha válida y mes sin póliza de costos: lo ya contabilizado no se cambia sin quitar antes su póliza.
create or replace function public.avi_fecha_int(p_loc bigint, p date) returns date language plpgsql stable security definer set search_path = '' as $f$
declare v_n bigint;
begin
  if p is null then raise exception 'Escribe la fecha.'; end if;
  if p > public.avi_hoy() then raise exception 'La fecha no puede ser posterior a hoy.'; end if;
  if not public.avi_ej_int() and public.salud_partida_vigente(p_loc, 'MES AVÍCOLA', to_char(p, 'YYYYMM')::bigint) is not null then raise exception 'El mes %/% ya tiene su póliza de costos: quítala en Contabilización avícola para cambiarlo.', extract(month from p), extract(year from p); end if;
  -- Un día con cierre completo no admite cambios (script 753).
  if not public.avi_ej_int() and to_regclass('public.avi_cierres') is not null then
    select numero into v_n from public.avi_cierres where localidad_id = p_loc and estado = 'VIGENTE' and completo and p between desde and hasta limit 1;
    if v_n is not null then raise exception 'El % está en el cierre avícola %: reábrelo en Cierre del día o periodo para cambiarlo.', to_char(p, 'DD/MM/YYYY'), v_n; end if;
  end if;
  return p;
end;
$f$;
create or replace function public.avi_motivo_int(p text) returns text language plpgsql immutable set search_path = '' as $f$
begin if nullif(trim(p), '') is null then raise exception 'Escribe el motivo.'; end if; return upper(trim(p)); end;
$f$;
-- Movimiento de un insumo. Las salidas salen al costo promedio; no se puede sacar lo que no hay.
create or replace function public.avi_mov_int(p_loc bigint, p_insumo bigint, p_fecha date, p_tipo text, p_cant numeric, p_valor numeric, p jsonb default '{}') returns numeric language plpgsql security definer set search_path = '' as $f$
declare i public.avi_insumos; c numeric; v numeric; cf numeric; v_val numeric;
begin
  select * into i from public.avi_insumos where id = p_insumo and localidad_id = p_loc for update; if i.id is null then raise exception 'Elige el producto.'; end if;
  if coalesce(p_cant, 0) = 0 then return 0; end if;
  select coalesce(sum(cantidad), 0), coalesce(sum(valor), 0), coalesce(sum(cantidad) filter (where fecha <= p_fecha), 0) into c, v, cf from public.avi_movs where insumo_id = i.id;
  if p_cant < 0 then
    if least(c, cf) + p_cant < -0.0005 then raise exception 'No alcanza % al %: hay % y se necesitan %.', i.nombre, to_char(p_fecha, 'DD/MM/YYYY'), trim_scale(round(greatest(least(c, cf), 0), 2)), trim_scale(round(-p_cant, 2)); end if;
    v_val := case when abs(c + p_cant) < 0.0005 then -v else round(v / c * p_cant, 2) end;
  else v_val := coalesce(p_valor, case when c > 0 then round(v / c * p_cant, 2) else 0 end); end if;
  insert into public.avi_movs (organizacion_id, localidad_id, insumo_id, fecha, tipo, cantidad, valor, documento_id, mezcla_id, diario_id, sanidad_id, venta_id, lote_id, galpon_id, nota)
  values (i.organizacion_id, p_loc, i.id, p_fecha, p_tipo, p_cant, v_val, (p->>'documento')::bigint, (p->>'mezcla')::bigint, (p->>'diario')::bigint, (p->>'sanidad')::bigint, (p->>'venta')::bigint, (p->>'lote')::bigint, (p->>'galpon')::bigint, p->>'nota');
  return v_val;
end;
$f$;
-- Al quitar una entrada se revisa que lo ya usado siga alcanzando en todas las fechas.
create or replace function public.avi_revisa_int(p_insumos bigint[]) returns void language plpgsql stable security definer set search_path = '' as $f$
declare x record;
begin
  select i.nombre, q.fecha into x from (select m.insumo_id, m.fecha, sum(sum(m.cantidad)) over (partition by m.insumo_id order by m.fecha) s from public.avi_movs m where m.insumo_id = any (p_insumos) group by 1, 2) q join public.avi_insumos i on i.id = q.insumo_id where q.s < -0.0005 limit 1;
  if x.nombre is not null then raise exception 'No se puede: % ya se usó y quedaría en negativo el %.', x.nombre, to_char(x.fecha, 'DD/MM/YYYY'); end if;
end;
$f$;
create or replace function public.avi_lote_int(p_loc bigint, p_id bigint) returns public.avi_lotes language plpgsql security definer set search_path = '' as $f$
declare l public.avi_lotes;
begin
  select * into l from public.avi_lotes where id = p_id and localidad_id = p_loc for update; if l.id is null then raise exception 'Elige la parvada.'; end if;
  if l.estado <> 'ACTIVO' then raise exception 'La parvada % está %.', l.codigo, lower(l.estado); end if; return l;
end;
$f$;
-- Movimiento de aves: la nave nunca queda en negativo en ninguna fecha.
create or replace function public.avi_ave_int(l public.avi_lotes, p_galpon bigint, p_fecha date, p_tipo text, p_cant integer, p_motivo text, p_diario bigint default null, p_venta bigint default null) returns void language plpgsql security definer set search_path = '' as $f$
declare v_min integer;
begin
  if coalesce(p_cant, 0) = 0 then return; end if;
  if p_fecha < l.fecha_ingreso then raise exception 'La parvada % ingresó el %.', l.codigo, to_char(l.fecha_ingreso, 'DD/MM/YYYY'); end if;
  insert into public.avi_aves (organizacion_id, localidad_id, lote_id, galpon_id, fecha, tipo, cantidad, motivo, diario_id, venta_id) values (l.organizacion_id, l.localidad_id, l.id, p_galpon, p_fecha, p_tipo, p_cant, p_motivo, p_diario, p_venta);
  select min(s) into v_min from (select sum(sum(cantidad)) over (order by fecha) s from public.avi_aves where lote_id = l.id and galpon_id = p_galpon group by fecha) q;
  if v_min < 0 then raise exception 'No hay tantas aves de la parvada % en esa nave: faltan %.', l.codigo, -v_min; end if;
end;
$f$;
create or replace function public.avi_poblacion_int(p_lote bigint, p_galpon bigint, p_fecha date) returns integer language sql stable security definer set search_path = '' as $f$
  select coalesce(sum(cantidad), 0)::integer from public.avi_aves where lote_id = p_lote and galpon_id = p_galpon and (fecha < p_fecha or (fecha = p_fecha and tipo in ('INGRESO', 'TRASLADO')));
$f$;
create or replace function public.avi_huevos_int(p_lote bigint, p_galpon bigint) returns integer language sql stable security definer set search_path = '' as $f$
  select (coalesce((select sum(huevos - rotos) from public.avi_diario where lote_id = p_lote and galpon_id = p_galpon and estado = 'VIGENTE'), 0) - coalesce((select sum(total) from public.avi_clasificaciones where lote_id = p_lote and galpon_id = p_galpon and estado = 'VIGENTE'), 0))::integer;
$f$;
create or replace function public.avi_huevo_revisa_int(p_tamano bigint, p_color text) returns void language plpgsql stable security definer set search_path = '' as $f$
declare v integer; v_n text;
begin
  select min(s) into v from (select sum(sum(cantidad)) over (order by fecha) s from public.avi_huevos where tamano_id = p_tamano and color = p_color group by fecha) q; select nombre into v_n from public.avi_tamanos where id = p_tamano;
  if v < 0 then raise exception 'No alcanza el huevo % %: faltan % unidades en esa fecha.', lower(v_n), lower(p_color), -v; end if;
end;
$f$;

-- ---------- 2. Parvadas y aves ----------
create or replace function public.avi_lote_guardar(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); l public.avi_lotes; f date := (p->>'fecha_ingreso')::date; n date := (p->>'fecha_nacimiento')::date; v_aves integer := (p->>'aves')::integer; v_g bigint := (p->>'galpon_id')::bigint; v_id bigint; v_cod text := public.avi_t_int(p->>'codigo'); k integer; pr public.avi_parametros;
begin
  select * into pr from public.avi_parametros where localidad_id = p_loc;
  if pr.id is null then raise exception 'Primero carga los catálogos base.'; end if;
  if n is null or f is null or n > f then raise exception 'Revisa la fecha de nacimiento y la de ingreso.'; end if;
  if p_id is not null then
    l := public.avi_lote_int(p_loc, p_id);
    update public.avi_lotes set codigo = coalesce(v_cod, codigo), raza_id = (p->>'raza_id')::bigint, fecha_nacimiento = least(n, l.fecha_ingreso), semana_descarte = coalesce((p->>'semana_descarte')::integer, semana_descarte), valor_residual = coalesce((p->>'valor_residual')::numeric, valor_residual), proveedor = public.avi_t_int(p->>'proveedor'), observaciones = public.avi_t_int(p->>'observaciones') where id = l.id;
    return l.id;
  end if;
  if not public.avi_ej_int() and exists (select 1 from public.avi_lotes where localidad_id = p_loc and es_ejemplo) then raise exception 'Quita primero los datos de ejemplo para registrar tus parvadas.'; end if;
  f := public.avi_fecha_int(p_loc, f); if coalesce(v_aves, 0) <= 0 then raise exception 'Escribe cuántas aves ingresan.'; end if; if v_g is null then raise exception 'Elige la nave.'; end if;
  perform pg_advisory_xact_lock(4906, p_loc::integer);
  if v_cod is null then select count(*) + 1 into k from public.avi_lotes where localidad_id = p_loc; loop v_cod := 'P' || to_char(f, 'YY') || '-' || lpad(k::text, 2, '0'); exit when not exists (select 1 from public.avi_lotes where localidad_id = p_loc and codigo = v_cod); k := k + 1; end loop; end if;
  insert into public.avi_lotes (organizacion_id, localidad_id, codigo, raza_id, fecha_nacimiento, fecha_ingreso, aves_iniciales, semana_descarte, valor_residual, proveedor, observaciones)
  values (v_org, p_loc, v_cod, (p->>'raza_id')::bigint, n, f, v_aves, coalesce((p->>'semana_descarte')::integer, pr.semana_descarte), coalesce((p->>'valor_residual')::numeric, pr.valor_residual), public.avi_t_int(p->>'proveedor'), public.avi_t_int(p->>'observaciones')) returning * into l;
  perform public.avi_ave_int(l, v_g, f, 'INGRESO', v_aves, null);
  if coalesce((p->>'total')::numeric, 0) > 0 then perform public.avi_documento_guardar(p_loc, p || jsonb_build_object('tipo', 'AVES', 'rubro', 'AVES', 'descripcion', v_aves || ' AVES · PARVADA ' || v_cod, 'fecha', f, 'lote_id', l.id)); end if;
  -- Calendario sanitario desde la edad de ingreso.
  insert into public.avi_sanidad (organizacion_id, localidad_id, lote_id, plan_id, tipo, nombre, via, fecha_plan) select v_org, p_loc, l.id, q.id, q.tipo, q.nombre, q.via, n + (q.semana - 1) * 7 from public.avi_plan q where q.localidad_id = p_loc and q.activo and n + (q.semana - 1) * 7 >= f;
  return l.id;
end;
$f$;
create or replace function public.avi_aves_mover(p_loc bigint, p_lote bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare l public.avi_lotes; f date; v_t text := p->>'tipo'; v_c integer := (p->>'cantidad')::integer; v_m text := public.avi_t_int(p->>'motivo'); g bigint := (p->>'galpon_id')::bigint; d bigint := (p->>'destino_id')::bigint;
begin
  perform public.avi_loc_int(p_loc); l := public.avi_lote_int(p_loc, p_lote); f := public.avi_fecha_int(p_loc, (p->>'fecha')::date);
  if v_t not in ('DESCARTE', 'TRASLADO', 'AJUSTE') then raise exception 'Elige qué se hará con las aves.'; end if; if g is null then raise exception 'Elige la nave.'; end if;
  if coalesce(v_c, 0) = 0 or (v_c < 0 and v_t <> 'AJUSTE') then raise exception 'Escribe cuántas aves.'; end if;
  if v_t = 'TRASLADO' then
    if d is null or d = g then raise exception 'Elige la nave de destino.'; end if;
    perform public.avi_ave_int(l, g, f, 'TRASLADO', -v_c, v_m); perform public.avi_ave_int(l, d, f, 'TRASLADO', v_c, v_m);
  else perform public.avi_ave_int(l, g, f, v_t, case when v_t = 'AJUSTE' then v_c else -v_c end, public.avi_motivo_int(p->>'motivo')); end if;
end;
$f$;
create or replace function public.avi_lote_estado(p_id bigint, p_accion text, p jsonb default '{}') returns void language plpgsql security definer set search_path = '' as $f$
declare l public.avi_lotes; f date; v integer;
begin
  select * into l from public.avi_lotes where id = p_id for update; perform public.avi_exige(l.organizacion_id);
  if p_accion = 'CERRAR' then
    if l.estado <> 'ACTIVO' then raise exception 'La parvada no está activa.'; end if; f := public.avi_fecha_int(l.localidad_id, (p->>'fecha')::date);
    select coalesce(sum(cantidad), 0) into v from public.avi_aves where lote_id = l.id; if v > 0 then raise exception 'Todavía quedan % aves: véndelas o regístralas como descarte antes de cerrar.', v; end if;
    if exists (select 1 from public.avi_aves where lote_id = l.id and fecha > f) or exists (select 1 from public.avi_diario where lote_id = l.id and estado = 'VIGENTE' and fecha > f) then raise exception 'Hay registros después de esa fecha.'; end if;
    update public.avi_lotes set estado = 'CERRADO', fecha_cierre = f where id = l.id; update public.avi_sanidad set estado = 'OMITIDO', motivo = 'PARVADA CERRADA' where lote_id = l.id and estado = 'PENDIENTE';
  elsif p_accion = 'REABRIR' then
    if l.estado <> 'CERRADO' then raise exception 'La parvada no está cerrada.'; end if; perform public.avi_fecha_int(l.localidad_id, l.fecha_cierre); update public.avi_lotes set estado = 'ACTIVO', fecha_cierre = null where id = l.id;
  elsif p_accion = 'ANULAR' then
    if l.estado <> 'ACTIVO' then raise exception 'La parvada no está activa.'; end if;
    if exists (select 1 from public.avi_diario where lote_id = l.id and estado = 'VIGENTE') or exists (select 1 from public.avi_documentos where lote_id = l.id and estado = 'VIGENTE') or exists (select 1 from public.avi_venta_lineas n join public.avi_ventas v on v.id = n.venta_id where n.lote_id = l.id and v.estado = 'VIGENTE') or exists (select 1 from public.avi_sanidad where lote_id = l.id and estado = 'HECHO') then raise exception 'La parvada ya tiene registros: anula primero su compra, sus registros diarios, su sanidad y sus ventas.'; end if;
    update public.avi_lotes set estado = 'ANULADO', motivo_anulacion = public.avi_motivo_int(p->>'motivo') where id = l.id; delete from public.avi_aves where lote_id = l.id; update public.avi_sanidad set estado = 'ANULADO', motivo = 'PARVADA ANULADA' where lote_id = l.id;
  else raise exception 'Acción no válida.'; end if;
end;
$f$;

-- ---------- 3. Registro diario, clasificación y huevo ----------
create or replace function public.avi_diario_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); l public.avi_lotes; f date; g bigint := (p->>'galpon_id')::bigint; d public.avi_diario; v_a integer; v_m integer := coalesce((p->>'mortalidad')::integer, 0); v_h integer := coalesce((p->>'huevos')::integer, 0); v_r integer := coalesce((p->>'rotos')::integer, 0); v_al bigint := (p->>'alimento_id')::bigint; v_lb numeric := coalesce((p->>'alimento_lb')::numeric, 0); v_ant bigint;
begin
  l := public.avi_lote_int(p_loc, (p->>'lote_id')::bigint); f := public.avi_fecha_int(p_loc, (p->>'fecha')::date); if g is null then raise exception 'Elige la nave.'; end if;
  select * into d from public.avi_diario where lote_id = l.id and galpon_id = g and fecha = f and estado = 'VIGENTE' for update; v_ant := d.alimento_id;
  if d.id is not null then delete from public.avi_movs where diario_id = d.id; delete from public.avi_aves where diario_id = d.id; end if;
  v_a := public.avi_poblacion_int(l.id, g, f); if v_a <= 0 then raise exception 'La parvada % no tenía aves en esa nave el %.', l.codigo, to_char(f, 'DD/MM/YYYY'); end if;
  if v_m > v_a then raise exception 'La mortalidad es mayor que las % aves de la nave.', v_a; end if; if v_r > v_h then raise exception 'Los huevos rotos no pueden ser más que los recogidos.'; end if;
  if v_h > v_a * 1.1 then raise exception 'Son más huevos que aves (% huevos, % aves): revisa la cantidad.', v_h, v_a; end if;
  if v_lb > 0 and not exists (select 1 from public.avi_insumos where id = v_al and localidad_id = p_loc and tipo = 'ALIMENTO') then raise exception 'Elige el alimento que se sirvió.'; end if;
  if d.id is null then insert into public.avi_diario (organizacion_id, localidad_id, lote_id, galpon_id, fecha, aves) values (v_org, p_loc, l.id, g, f, v_a) returning * into d; end if;
  update public.avi_diario set aves = v_a, huevos = v_h, rotos = v_r, mortalidad = v_m, causa = public.avi_t_int(p->>'causa'), alimento_id = case when v_lb > 0 then v_al end, alimento_lb = v_lb, agua_l = (p->>'agua_l')::numeric, peso_huevo_g = nullif((p->>'peso_huevo_g')::numeric, 0), peso_ave_g = nullif((p->>'peso_ave_g')::numeric, 0), horas_luz = (p->>'horas_luz')::numeric, responsable = public.avi_t_int(p->>'responsable'), observaciones = public.avi_t_int(p->>'observaciones') where id = d.id;
  perform public.avi_ave_int(l, g, f, 'MORTALIDAD', -v_m, public.avi_t_int(p->>'causa'), d.id);
  if v_lb > 0 then perform public.avi_mov_int(p_loc, v_al, f, 'CONSUMO', -v_lb, null, jsonb_build_object('diario', d.id, 'lote', l.id, 'galpon', g)); end if;
  if public.avi_huevos_int(l.id, g) < 0 then raise exception 'Ya se clasificaron más huevos de los que quedarían recogidos: anula antes la clasificación.'; end if;
  return d.id;
end;
$f$;
create or replace function public.avi_diario_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.avi_diario; l public.avi_lotes;
begin
  select * into d from public.avi_diario where id = p_id for update; perform public.avi_exige(d.organizacion_id); if d.estado <> 'VIGENTE' then raise exception 'Ya está anulado.'; end if; l := public.avi_lote_int(d.localidad_id, d.lote_id); perform public.avi_fecha_int(d.localidad_id, d.fecha);
  update public.avi_diario set estado = 'ANULADO', motivo_anulacion = public.avi_motivo_int(p_motivo) where id = d.id; delete from public.avi_movs where diario_id = d.id; delete from public.avi_aves where diario_id = d.id;
  if public.avi_huevos_int(d.lote_id, d.galpon_id) < 0 then raise exception 'Sus huevos ya se clasificaron: anula antes la clasificación.'; end if;
end;
$f$;
create or replace function public.avi_clasificar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); l public.avi_lotes; f date := public.avi_fecha_int(p_loc, (p->>'fecha')::date); g bigint := (p->>'galpon_id')::bigint; v_t integer; v_q integer; v_id bigint; v_col text;
begin
  l := public.avi_lote_int(p_loc, (p->>'lote_id')::bigint); if g is null then raise exception 'Elige la nave.'; end if;
  select coalesce(sum((x->>'cantidad')::integer), 0) into v_t from jsonb_array_elements(p->'detalle') x where (x->>'cantidad')::integer > 0; if v_t = 0 then raise exception 'Escribe cuántos huevos hay de cada tamaño.'; end if;
  v_q := public.avi_huevos_int(l.id, g); if v_t > v_q then raise exception 'Solo hay % huevos sin clasificar de esa parvada en esa nave.', v_q; end if;
  if f < (select min(fecha) from public.avi_diario where lote_id = l.id and galpon_id = g and estado = 'VIGENTE' and huevos > 0) then raise exception 'En esa fecha todavía no había huevos recogidos.'; end if;
  select color_huevo into v_col from public.avi_razas where id = l.raza_id;
  insert into public.avi_clasificaciones (organizacion_id, localidad_id, lote_id, galpon_id, fecha, total, responsable) values (v_org, p_loc, l.id, g, f, v_t, public.avi_t_int(p->>'responsable')) returning id into v_id;
  insert into public.avi_huevos (organizacion_id, localidad_id, tamano_id, color, fecha, tipo, cantidad, clasificacion_id, lote_id, galpon_id) select v_org, p_loc, (x->>'tamano_id')::bigint, v_col, f, 'CLASIFICACIÓN', (x->>'cantidad')::integer, v_id, l.id, g from jsonb_array_elements(p->'detalle') x where (x->>'cantidad')::integer > 0;
  return v_id;
end;
$f$;
create or replace function public.avi_clasificacion_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.avi_clasificaciones; x record; v jsonb;
begin
  select * into c from public.avi_clasificaciones where id = p_id for update; perform public.avi_exige(c.organizacion_id); if c.estado <> 'VIGENTE' then raise exception 'Ya está anulada.'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('t', tamano_id, 'c', color)), '[]') into v from public.avi_huevos where clasificacion_id = c.id;
  update public.avi_clasificaciones set estado = 'ANULADO', motivo_anulacion = public.avi_motivo_int(p_motivo) where id = c.id; delete from public.avi_huevos where clasificacion_id = c.id;
  for x in select (y->>'t')::bigint t, y->>'c' c from jsonb_array_elements(v) y loop perform public.avi_huevo_revisa_int(x.t, x.c); end loop;
end;
$f$;
-- Huevo que se quiebra o se pierde en bodega, o diferencia de conteo.
create or replace function public.avi_huevo_ajustar(p_loc bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); v_c integer := (p->>'cantidad')::integer; v_t text := p->>'tipo'; f date := public.avi_fecha_int(p_loc, (p->>'fecha')::date);
begin
  if v_t not in ('MERMA', 'AJUSTE') or coalesce(v_c, 0) = 0 or (v_t = 'MERMA' and v_c < 0) then raise exception 'Escribe la cantidad.'; end if;
  insert into public.avi_huevos (organizacion_id, localidad_id, tamano_id, color, fecha, tipo, cantidad, nota) values (v_org, p_loc, (p->>'tamano_id')::bigint, p->>'color', f, v_t, case when v_t = 'MERMA' then -v_c else v_c end, public.avi_motivo_int(p->>'motivo'));
  perform public.avi_huevo_revisa_int((p->>'tamano_id')::bigint, p->>'color');
end;
$f$;

-- ---------- 4. Compras, gastos e inversión ----------
create or replace function public.avi_banco_int(p_loc bigint, p jsonb, p_fecha date, p_valor numeric, p_desc text, p_nombre text, p_entra boolean, p_ejemplo boolean) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_m text := coalesce(p->>'medio', ''); v_b bigint := (p->>'cuenta_bancaria_id')::bigint;
begin
  if v_m not in ('EFECTIVO', 'TRANSFERENCIA', 'DEPÓSITO', 'CHEQUE', 'TARJETA DE CRÉDITO', 'TARJETA DE DÉBITO', 'PAGO EN LÍNEA') then raise exception 'Elige cómo se %.', case when p_entra then 'cobró' else 'pagó' end; end if;
  if p_ejemplo or v_m = 'EFECTIVO' then return null; end if;
  if v_b is null or not exists (select 1 from public.cuentas_bancarias where id = v_b and localidad_id = p_loc) then raise exception 'Elige la cuenta bancaria de la empresa.'; end if;
  return public.lot_movimiento_int(p_loc, v_b, case when p_entra then case when v_m in ('DEPÓSITO', 'CHEQUE') then 'DEPOSITO' else 'NOTA_CREDITO' end when v_m = 'CHEQUE' then 'CHEQUE' else 'NOTA_DEBITO' end, p->>'referencia', p_fecha, p_valor, p_desc, null, coalesce(nullif(trim(p_nombre), ''), 'GRANJA AVÍCOLA'));
end;
$f$;
-- p: { tipo, rubro, descripcion, fecha, proveedor, documento, forma, medio, cuenta_bancaria_id, referencia, vence, total, iva, vida_meses, lote_id, galpon_id, lineas: [{ insumo_id, cantidad, valor }] }
create or replace function public.avi_documento_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); f date := public.avi_fecha_int(p_loc, (p->>'fecha')::date); v_t text := p->>'tipo'; v_fo text := p->>'forma'; v_tot numeric; v_iva numeric := round(coalesce((p->>'iva')::numeric, 0), 2); v_base numeric; d public.avi_documentos; x record; v_n integer; v_ac numeric := 0; v_v numeric; v_ej boolean; v_mv bigint; v_s numeric;
begin
  if v_t not in ('COMPRA', 'AVES', 'GASTO', 'INVERSIÓN') then raise exception 'Elige qué vas a registrar.'; end if; if v_fo not in ('CONTADO', 'CRÉDITO', 'TRASLADO') then raise exception 'Elige la forma de pago.'; end if;
  if v_t = 'COMPRA' then select count(*), coalesce(sum(round((y->>'valor')::numeric, 2)), 0) into v_n, v_tot from jsonb_array_elements(p->'lineas') y where (y->>'cantidad')::numeric > 0; if v_n = 0 then raise exception 'Agrega al menos un producto con su cantidad.'; end if; else v_tot := round((p->>'total')::numeric, 2); end if;
  if coalesce(v_tot, 0) <= 0 then raise exception 'Escribe el valor.'; end if; if v_iva < 0 or v_iva >= v_tot then raise exception 'El IVA no puede ser igual o mayor que el total.'; end if; if v_fo = 'TRASLADO' then v_tot := v_tot - v_iva; v_iva := 0; end if; v_base := v_tot - v_iva;
  if v_t = 'INVERSIÓN' and coalesce((p->>'vida_meses')::integer, 0) < 1 then raise exception 'Escribe la vida útil en meses.'; end if; if v_t = 'AVES' and p->>'lote_id' is null then raise exception 'Elige la parvada.'; end if;
  if v_fo = 'CRÉDITO' and nullif(trim(p->>'proveedor'), '') is null then raise exception 'Escribe el proveedor.'; end if; if (p->>'vence')::date < f then raise exception 'El vencimiento no puede ser anterior a la fecha.'; end if;
  select public.avi_ej_int() or coalesce((select es_ejemplo from public.avi_lotes where id = (p->>'lote_id')::bigint), false) or coalesce((select es_ejemplo from public.avi_galpones where id = (p->>'galpon_id')::bigint), false) or exists (select 1 from jsonb_array_elements(coalesce(p->'lineas', '[]')) y join public.avi_insumos i on i.id = (y->>'insumo_id')::bigint where i.es_ejemplo) into v_ej;
  if v_fo = 'CONTADO' then v_mv := public.avi_banco_int(p_loc, p, f, v_tot, v_t || ' AVÍCOLA: ' || coalesce(p->>'descripcion', p->>'rubro', ''), p->>'proveedor', false, v_ej); end if;
  insert into public.avi_documentos (organizacion_id, localidad_id, tipo, rubro, descripcion, fecha, proveedor, documento, forma, medio, cuenta_bancaria_id, referencia, movimiento_id, vence, base, iva, total, vida_meses, lote_id, galpon_id, es_ejemplo)
  values (v_org, p_loc, v_t, coalesce(public.avi_t_int(p->>'rubro'), v_t), coalesce(public.avi_t_int(p->>'descripcion'), public.avi_t_int(p->>'rubro'), 'COMPRA DE INSUMOS'), f, public.avi_t_int(p->>'proveedor'), public.avi_t_int(p->>'documento'), v_fo, case when v_fo = 'CONTADO' then p->>'medio' end, case when v_fo = 'CONTADO' and p->>'medio' <> 'EFECTIVO' then (p->>'cuenta_bancaria_id')::bigint end,
    public.avi_t_int(p->>'referencia'), v_mv, case when v_fo = 'CRÉDITO' then (p->>'vence')::date end, v_base, v_iva, v_tot, case when v_t = 'INVERSIÓN' then (p->>'vida_meses')::integer end, (p->>'lote_id')::bigint, (p->>'galpon_id')::bigint, v_ej) returning * into d;
  if v_t = 'COMPRA' then
    v_s := v_base + case when v_fo = 'TRASLADO' then round(coalesce((p->>'iva')::numeric, 0), 2) else v_iva end;
    for x in select (y->>'insumo_id')::bigint i, (y->>'cantidad')::numeric c, round((y->>'valor')::numeric, 2) v, row_number() over () n from jsonb_array_elements(p->'lineas') y where (y->>'cantidad')::numeric > 0 loop
      v_v := case when x.n = v_n then v_base - v_ac else round(x.v * v_base / nullif(v_s, 0), 2) end; v_ac := v_ac + v_v; perform public.avi_mov_int(p_loc, x.i, f, 'COMPRA', x.c, v_v, jsonb_build_object('documento', d.id));
    end loop;
  end if;
  return d.id;
end;
$f$;
create or replace function public.avi_documento_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.avi_documentos; v_i bigint[];
begin
  select * into d from public.avi_documentos where id = p_id for update; perform public.avi_exige(d.organizacion_id); if d.estado <> 'VIGENTE' then raise exception 'Ya está anulado.'; end if; perform public.avi_fecha_int(d.localidad_id, d.fecha);
  if exists (select 1 from public.avi_pagos where documento_id = d.id and estado = 'VIGENTE') then raise exception 'Tiene pagos: anúlalos primero.'; end if;
  select array_agg(distinct insumo_id) into v_i from public.avi_movs where documento_id = d.id; update public.avi_documentos set estado = 'ANULADO', motivo_anulacion = public.avi_motivo_int(p_motivo) where id = d.id;
  delete from public.avi_movs where documento_id = d.id; if v_i is not null then perform public.avi_revisa_int(v_i); end if; if d.movimiento_id is not null then perform public.lot_movimiento_anular_int(d.movimiento_id, public.avi_motivo_int(p_motivo)); end if;
end;
$f$;
-- Conteo físico: la diferencia entra o sale al costo promedio. USO: empaque o limpieza que se gasta.
create or replace function public.avi_inventario_ajustar(p_loc bigint, p jsonb) returns numeric language plpgsql security definer set search_path = '' as $f$
declare f date; v_h numeric; v_d numeric; i bigint := (p->>'insumo_id')::bigint; v_t text := coalesce(p->>'tipo', 'AJUSTE');
begin
  perform public.avi_loc_int(p_loc); f := public.avi_fecha_int(p_loc, (p->>'fecha')::date);
  if v_t = 'USO' then if coalesce((p->>'cantidad')::numeric, 0) <= 0 then raise exception 'Escribe la cantidad.'; end if; perform public.avi_mov_int(p_loc, i, f, 'USO', -(p->>'cantidad')::numeric, null, jsonb_build_object('nota', public.avi_motivo_int(p->>'motivo'))); return -(p->>'cantidad')::numeric; end if;
  if (p->>'fisico')::numeric is null or (p->>'fisico')::numeric < 0 then raise exception 'Escribe lo que contaste.'; end if;
  select coalesce(sum(cantidad), 0) into v_h from public.avi_movs where insumo_id = i and fecha <= f; v_d := (p->>'fisico')::numeric - v_h; if abs(v_d) < 0.0005 then return 0; end if;
  perform public.avi_mov_int(p_loc, i, f, 'AJUSTE', v_d, null, jsonb_build_object('nota', public.avi_motivo_int(p->>'motivo'))); return v_d;
end;
$f$;

-- ---------- 5. Fórmulas y mezclas ----------
create or replace function public.avi_formula_guardar(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); v_id bigint := p_id; v_n text := public.avi_t_int(p->>'nombre'); v_s numeric; v_i bigint; k integer;
begin
  if v_n is null then raise exception 'Escribe el nombre de la fórmula.'; end if;
  select round(sum((x->>'porcentaje')::numeric), 3) into v_s from jsonb_array_elements(p->'lineas') x where (x->>'porcentaje')::numeric > 0; if v_s is distinct from 100.000 then raise exception 'Los ingredientes deben sumar 100 libras por quintal: suman %.', trim_scale(coalesce(v_s, 0)); end if;
  if exists (select 1 from jsonb_array_elements(p->'lineas') x join public.avi_insumos i on i.id = (x->>'insumo_id')::bigint where i.unidad <> 'LIBRA' or i.tipo = 'ALIMENTO') then raise exception 'Una fórmula solo lleva materias primas medidas en libras.'; end if;
  if v_id is null then
    select id into v_i from public.avi_insumos where localidad_id = p_loc and tipo = 'ALIMENTO' and nombre = v_n;
    if v_i is null then select count(*) + 1 into k from public.avi_insumos where localidad_id = p_loc and tipo = 'ALIMENTO'; while exists (select 1 from public.avi_insumos where localidad_id = p_loc and codigo = 'AL-' || lpad(k::text, 2, '0')) loop k := k + 1; end loop;
      insert into public.avi_insumos (organizacion_id, localidad_id, codigo, nombre, tipo, unidad) values (v_org, p_loc, 'AL-' || lpad(k::text, 2, '0'), v_n, 'ALIMENTO', 'LIBRA') returning id into v_i; end if;
    insert into public.avi_formulas (organizacion_id, localidad_id, nombre, fase_id, insumo_id, notas) values (v_org, p_loc, v_n, (p->>'fase_id')::bigint, v_i, public.avi_t_int(p->>'notas')) returning id into v_id;
  else
    update public.avi_formulas set nombre = v_n, fase_id = (p->>'fase_id')::bigint, notas = public.avi_t_int(p->>'notas'), activo = coalesce((p->>'activo')::boolean, activo) where id = v_id and localidad_id = p_loc returning insumo_id into v_i; if v_i is null then raise exception 'La fórmula no existe.'; end if;
    update public.avi_insumos set nombre = v_n where id = v_i; delete from public.avi_formula_lineas where formula_id = v_id;
  end if;
  insert into public.avi_formula_lineas (organizacion_id, localidad_id, formula_id, insumo_id, porcentaje) select v_org, p_loc, v_id, (x->>'insumo_id')::bigint, sum((x->>'porcentaje')::numeric) from jsonb_array_elements(p->'lineas') x where (x->>'porcentaje')::numeric > 0 group by 4;
  update public.avi_insumos i set proteina = q.a, energia = q.b, calcio = q.c from (select sum(n.porcentaje * m.proteina) / 100 a, sum(n.porcentaje * m.energia) / 100 b, sum(n.porcentaje * m.calcio) / 100 c from public.avi_formula_lineas n join public.avi_insumos m on m.id = n.insumo_id where n.formula_id = v_id) q where i.id = v_i;
  return v_id;
end;
$f$;
create or replace function public.avi_mezclar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); f date := public.avi_fecha_int(p_loc, (p->>'fecha')::date); q public.avi_formulas; v_lb numeric := round((p->>'libras')::numeric, 3); v_id bigint; x record; v_c numeric := 0; v_f text;
begin
  select * into q from public.avi_formulas where id = (p->>'formula_id')::bigint and localidad_id = p_loc; if q.id is null then raise exception 'Elige la fórmula.'; end if; if coalesce(v_lb, 0) <= 0 then raise exception 'Escribe cuánto se mezcló.'; end if;
  -- Se avisa de todo lo que falta, no solo de lo primero.
  select string_agg(i.nombre || ' (' || trim_scale(round(n.porcentaje * v_lb / 100 - coalesce(e.c, 0), 2)) || ' lb)', ', ' order by i.nombre) into v_f from public.avi_formula_lineas n join public.avi_insumos i on i.id = n.insumo_id left join lateral (select least(sum(m.cantidad), sum(m.cantidad) filter (where m.fecha <= f)) c from public.avi_movs m where m.insumo_id = n.insumo_id) e on true where n.formula_id = q.id and round(n.porcentaje * v_lb / 100, 3) > coalesce(e.c, 0) + 0.0005;
  if v_f is not null then raise exception 'Falta materia prima para esa mezcla: %.', v_f; end if;
  insert into public.avi_mezclas (organizacion_id, localidad_id, formula_id, fecha, libras, responsable) values (v_org, p_loc, q.id, f, v_lb, public.avi_t_int(p->>'responsable')) returning id into v_id;
  for x in select insumo_id, round(porcentaje * v_lb / 100, 3) c from public.avi_formula_lineas where formula_id = q.id order by insumo_id loop v_c := v_c - public.avi_mov_int(p_loc, x.insumo_id, f, 'MEZCLA', -x.c, null, jsonb_build_object('mezcla', v_id)); end loop;
  perform public.avi_mov_int(p_loc, q.insumo_id, f, 'MEZCLA', v_lb, v_c, jsonb_build_object('mezcla', v_id)); update public.avi_mezclas set costo = v_c where id = v_id; return v_id;
end;
$f$;
create or replace function public.avi_mezcla_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare m public.avi_mezclas; v_i bigint[];
begin
  select * into m from public.avi_mezclas where id = p_id for update; perform public.avi_exige(m.organizacion_id); if m.estado <> 'VIGENTE' then raise exception 'Ya está anulada.'; end if; perform public.avi_fecha_int(m.localidad_id, m.fecha);
  select array_agg(distinct insumo_id) into v_i from public.avi_movs where mezcla_id = m.id; update public.avi_mezclas set estado = 'ANULADO', motivo_anulacion = public.avi_motivo_int(p_motivo) where id = m.id; delete from public.avi_movs where mezcla_id = m.id; perform public.avi_revisa_int(v_i);
end;
$f$;

-- ---------- 6. Sanidad ----------
create or replace function public.avi_sanidad_guardar(p_loc bigint, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); s public.avi_sanidad; l public.avi_lotes; f date := (p->>'fecha')::date; v_id bigint := p_id; v_i bigint := (p->>'insumo_id')::bigint; v_c numeric := coalesce((p->>'cantidad')::numeric, 0); v_r integer;
begin
  if v_id is not null then select * into s from public.avi_sanidad where id = v_id and localidad_id = p_loc for update; if s.id is null then raise exception 'El registro no existe.'; end if; if s.estado not in ('PENDIENTE', 'OMITIDO') then raise exception 'Ya se registró: anúlalo para cambiarlo.'; end if; end if;
  l := public.avi_lote_int(p_loc, coalesce(s.lote_id, (p->>'lote_id')::bigint)); if public.avi_t_int(coalesce(p->>'nombre', s.nombre)) is null then raise exception 'Escribe la vacuna, el tratamiento o la visita.'; end if;
  if f is not null then f := public.avi_fecha_int(p_loc, f); if f < l.fecha_ingreso then raise exception 'La parvada ingresó el %.', to_char(l.fecha_ingreso, 'DD/MM/YYYY'); end if; elsif coalesce((p->>'fecha_plan')::date, s.fecha_plan) is null then raise exception 'Escribe la fecha.'; end if;
  v_r := coalesce((p->>'dias_retiro')::integer, (select dias_retiro from public.avi_insumos where id = v_i), 0);
  if v_id is null then insert into public.avi_sanidad (organizacion_id, localidad_id, lote_id, tipo, nombre, fecha_plan) values (v_org, p_loc, l.id, p->>'tipo', public.avi_t_int(p->>'nombre'), coalesce((p->>'fecha_plan')::date, f)) returning id into v_id; end if;
  update public.avi_sanidad set tipo = coalesce(p->>'tipo', tipo), nombre = coalesce(public.avi_t_int(p->>'nombre'), nombre), via = coalesce(public.avi_t_int(p->>'via'), via), galpon_id = (p->>'galpon_id')::bigint, fecha_plan = coalesce((p->>'fecha_plan')::date, fecha_plan), fecha = f, insumo_id = v_i, cantidad = nullif(v_c, 0), dias_retiro = v_r, retiro_hasta = case when f is not null and v_r > 0 then f + v_r end, responsable = public.avi_t_int(p->>'responsable'), observaciones = public.avi_t_int(p->>'observaciones'), estado = case when f is not null then 'HECHO' else 'PENDIENTE' end, motivo = null where id = v_id;
  if f is not null and v_i is not null and v_c > 0 then perform public.avi_mov_int(p_loc, v_i, f, 'SANIDAD', -v_c, null, jsonb_build_object('sanidad', v_id, 'lote', l.id, 'galpon', p->>'galpon_id')); end if;
  return v_id;
end;
$f$;
create or replace function public.avi_sanidad_estado(p_id bigint, p_accion text, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare s public.avi_sanidad;
begin
  select * into s from public.avi_sanidad where id = p_id for update; perform public.avi_exige(s.organizacion_id);
  if p_accion = 'OMITIR' and s.estado = 'PENDIENTE' then update public.avi_sanidad set estado = 'OMITIDO', motivo = public.avi_motivo_int(p_motivo) where id = s.id;
  elsif p_accion = 'ANULAR' and s.estado = 'HECHO' then perform public.avi_fecha_int(s.localidad_id, s.fecha); update public.avi_sanidad set estado = 'ANULADO', motivo = public.avi_motivo_int(p_motivo) where id = s.id; delete from public.avi_movs where sanidad_id = s.id;
  else raise exception 'Esa acción no se puede hacer con este registro.'; end if;
end;
$f$;

-- ---------- 7. Ventas, cobros y pagos ----------
-- p: { fecha, cliente, nit, documento, forma, medio, cuenta_bancaria_id, referencia, vence, con_iva, observaciones, lineas: [{ clase, tamano_id, color, insumo_id, lote_id, galpon_id, presentacion, unidades, cantidad, precio, peso_lb }] }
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
create or replace function public.avi_venta_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare v public.avi_ventas;
begin
  select * into v from public.avi_ventas where id = p_id for update; perform public.avi_exige(v.organizacion_id); if v.estado <> 'VIGENTE' then raise exception 'Ya está anulada.'; end if; perform public.avi_fecha_int(v.localidad_id, v.fecha);
  if exists (select 1 from public.avi_pagos where venta_id = v.id and estado = 'VIGENTE') then raise exception 'Tiene cobros: anúlalos primero.'; end if;
  if exists (select 1 from public.avi_venta_lineas n join public.avi_lotes l on l.id = n.lote_id where n.venta_id = v.id and l.estado <> 'ACTIVO') then raise exception 'La parvada de esas gallinas ya está cerrada: reábrela primero.'; end if;
  update public.avi_ventas set estado = 'ANULADO', motivo_anulacion = public.avi_motivo_int(p_motivo) where id = v.id; delete from public.avi_huevos where venta_id = v.id; delete from public.avi_aves where venta_id = v.id; delete from public.avi_movs where venta_id = v.id;
  if v.movimiento_id is not null then perform public.lot_movimiento_anular_int(v.movimiento_id, public.avi_motivo_int(p_motivo)); end if;
end;
$f$;
create or replace function public.avi_pagar(p_tipo text, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare d public.avi_documentos; v public.avi_ventas; v_v numeric := round((p->>'valor')::numeric, 2); f date := (p->>'fecha')::date; v_s numeric; v_m bigint; v_id bigint; v_c boolean := p_tipo = 'COBRO'; v_loc bigint; v_org bigint;
begin
  if v_c then select * into v from public.avi_ventas where id = p_id for update; v_loc := v.localidad_id; v_org := v.organizacion_id; perform public.avi_exige(v_org); if v.estado <> 'VIGENTE' or v.forma <> 'CRÉDITO' then raise exception 'Solo se cobra una venta al crédito vigente.'; end if; v_s := v.total;
  else select * into d from public.avi_documentos where id = p_id for update; v_loc := d.localidad_id; v_org := d.organizacion_id; perform public.avi_exige(v_org); if d.estado <> 'VIGENTE' or d.forma <> 'CRÉDITO' then raise exception 'Solo se paga una compra al crédito vigente.'; end if; v_s := d.total; end if;
  if f is null or f > public.avi_hoy() or f < coalesce(v.fecha, d.fecha) then raise exception 'Revisa la fecha: va desde el documento hasta hoy.'; end if;
  select v_s - coalesce(sum(valor), 0) into v_s from public.avi_pagos where estado = 'VIGENTE' and (venta_id = v.id or documento_id = d.id); if coalesce(v_v, 0) <= 0 then raise exception 'Escribe el valor.'; end if; if v_v > v_s then raise exception 'El saldo es de Q%.', v_s; end if;
  v_m := public.avi_banco_int(v_loc, p, f, v_v, case when v_c then 'COBRO DE VENTA AVÍCOLA ' || v.numero else 'PAGO AVÍCOLA: ' || d.descripcion end, coalesce(v.cliente, d.proveedor), v_c, coalesce(v.es_ejemplo, d.es_ejemplo) or public.avi_ej_int());
  insert into public.avi_pagos (organizacion_id, localidad_id, documento_id, venta_id, fecha, valor, medio, cuenta_bancaria_id, referencia, movimiento_id) values (v_org, v_loc, d.id, v.id, f, v_v, p->>'medio', case when p->>'medio' <> 'EFECTIVO' then (p->>'cuenta_bancaria_id')::bigint end, public.avi_t_int(p->>'referencia'), v_m) returning id into v_id; return v_id;
end;
$f$;
create or replace function public.avi_pago_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare g public.avi_pagos;
begin
  select * into g from public.avi_pagos where id = p_id for update; perform public.avi_exige(g.organizacion_id); if g.estado = 'ANULADO' then raise exception 'Ya está anulado.'; end if;
  update public.avi_pagos set estado = 'ANULADO', motivo_anulacion = public.avi_motivo_int(p_motivo) where id = g.id; if g.movimiento_id is not null then perform public.lot_movimiento_anular_int(g.movimiento_id, public.avi_motivo_int(p_motivo)); end if;
end;
$f$;

-- ---------- 8. Sensores ----------
-- Clave nueva para un equipo: se muestra una sola vez y reemplaza a la anterior.
create or replace function public.avi_equipo_clave(p_id bigint) returns text language plpgsql security definer set search_path = '' as $f$
declare e public.avi_equipos; v text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  select * into e from public.avi_equipos where id = p_id; perform public.avi_exige(e.organizacion_id); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede crear la clave.'; end if;
  insert into public.avi_equipo_claves (equipo_id, huella) values (e.id, encode(sha256(convert_to(v, 'UTF8')), 'hex')) on conflict (equipo_id) do update set huella = excluded.huella, creada_en = now(), ultimo_envio = null; return v;
end;
$f$;
-- La llama el equipo, sin usuario: su clave dice de qué nave es y solo puede agregar lecturas ahí.
create or replace function public.avi_lectura_sensor(p_clave text, p jsonb) returns text language plpgsql security definer set search_path = '' as $f$
declare k public.avi_equipo_claves; e public.avi_equipos;
begin
  select * into k from public.avi_equipo_claves where huella = encode(sha256(convert_to(coalesce(p_clave, ''), 'UTF8')), 'hex') for update; if k.equipo_id is null then raise exception 'Clave no válida.'; end if;
  select * into e from public.avi_equipos where id = k.equipo_id and activo; if e.id is null then raise exception 'Clave no válida.'; end if; if k.ultimo_envio > now() - interval '10 seconds' then raise exception 'Espera al menos 10 segundos entre lecturas.'; end if;
  insert into public.avi_lecturas (organizacion_id, localidad_id, galpon_id, equipo_id, momento, temperatura, humedad, amoniaco, co2, presion, luz, ventilacion, origen) values (e.organizacion_id, e.localidad_id, e.galpon_id, e.id, now(), (p->>'temperatura')::numeric, (p->>'humedad')::numeric, (p->>'amoniaco')::numeric, (p->>'co2')::numeric, (p->>'presion')::numeric, (p->>'luz')::numeric, upper(p->>'ventilacion'), 'SENSOR');
  update public.avi_equipo_claves set ultimo_envio = now() where equipo_id = e.id; return 'OK';
end;
$f$;

-- ---------- 9. Permisos ----------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure::text firma, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'avi\_%' and p.proname not in ('avi_organizaciones', 'avi_editables') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.firma);
    if f.proname !~ '_int$' and f.proname not in ('avi_exige', 'avi_preparar') then execute format('grant execute on function %s to authenticated', f.firma); end if;
    if f.proname = 'avi_lectura_sensor' then execute format('grant execute on function %s to anon', f.firma); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
select 'Administración Avícola: procesos instalados. Sigue el script 747.' resultado;
