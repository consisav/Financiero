-- 747 · Administración Avícola: contabilidad automática, catálogos base y datos de ejemplo. Va después del 746 y se puede repetir.
--   Compras, gastos, ventas, cobros y pagos generan su póliza al guardarse. El alimento, la sanidad, las mermas, las aves y la depreciación van en una póliza por mes.

do $d$
declare o text[]; n text;
begin
  select array_agg(distinct m[1]) into o from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), $x$'([^']+)'::text$x$, 'g') m where c.conname = 'partidas_generadas_origen_check' and c.conrelid = 'public.partidas_generadas'::regclass;
  if o is null then raise exception 'No se encontró la lista de orígenes de las pólizas.'; end if;
  foreach n in array array['COMPRA AVÍCOLA', 'VENTA AVÍCOLA', 'PAGO AVÍCOLA', 'COBRO AVÍCOLA', 'MES AVÍCOLA'] loop
    if not (n = any (o)) then o := o || n; end if; if not (('REVERSIÓN · ' || n) = any (o)) then o := o || ('REVERSIÓN · ' || n); end if;
  end loop;
  alter table public.partidas_generadas drop constraint partidas_generadas_origen_check;
  execute format('alter table public.partidas_generadas add constraint partidas_generadas_origen_check check (origen in (%s))', (select string_agg(quote_literal(y), ', ' order by y) from unnest(o) y));
end $d$;

-- ---------- 1. Desgaste de las aves y de la inversión ----------
-- Acumulado hasta un día: así la suma de los meses siempre da el valor completo.
create or replace function public.avi_aves_acum_int(p_lote bigint, p_dia date) returns numeric language sql stable security definer set search_path = '' as $f$
  select case when l.estado = 'CERRADO' and p_dia >= l.fecha_cierre then c.v else round(greatest(c.v - l.valor_residual * l.aves_iniciales, 0) * least(greatest(p_dia - l.fecha_ingreso + 1, 0), q.n) / q.n, 2) end
  from public.avi_lotes l cross join lateral (select coalesce(sum(base), 0) v from public.avi_documentos where lote_id = l.id and tipo = 'AVES' and estado = 'VIGENTE') c cross join lateral (select greatest(l.fecha_nacimiento + l.semana_descarte * 7 - l.fecha_ingreso, 1) n) q where l.id = p_lote and l.estado <> 'ANULADO';
$f$;
create or replace function public.avi_inversion_acum_int(d public.avi_documentos, p_dia date) returns numeric language sql stable set search_path = '' as $f$
  select round(d.base * least(greatest(p_dia - d.fecha + 1, 0), q.n) / q.n, 2) from (select greatest((d.fecha + make_interval(months => d.vida_meses))::date - d.fecha, 1) n) q;
$f$;

-- ---------- 2. Asiento de cada operación ----------
create or replace function public.avi_ln_int(p_concepto text, p_valor numeric, p_texto text, p_banco bigint default null) returns jsonb language sql immutable set search_path = '' as $f$
  select case when round(coalesce(p_valor, 0), 2) = 0 then '[]'::jsonb else jsonb_build_array(jsonb_build_object('concepto', p_concepto, 'valor', round(p_valor, 2), 'texto', p_texto, 'banco', p_banco)) end;
$f$;
create or replace function public.avi_inv_int(p_tipo text) returns text language sql immutable set search_path = '' as $f$ select 'INVENTARIO DE ' || case p_tipo when 'MATERIA PRIMA' then 'MATERIA PRIMA' when 'ALIMENTO' then 'ALIMENTO' else 'MEDICINA Y EMPAQUE' end $f$;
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
create or replace function public.avi_sincronizar_int(p_loc bigint, p_origen text, p_ref bigint) returns bigint language plpgsql security definer set search_path = '' as $f$
declare a jsonb; f date; v_id bigint;
begin
  perform pg_advisory_xact_lock(4908, p_loc::integer); a := public.avi_asiento_int(p_loc, p_origen, p_ref); v_id := public.salud_partida_vigente(p_loc, p_origen, p_ref);
  if a is null or a->>'estado' <> 'VIGENTE' or (a->>'monto')::numeric = 0 then if v_id is not null then perform public.salud_descontabilizar_int(p_loc, p_origen, p_ref, 'SE ANULÓ LA OPERACIÓN DE LA GRANJA'); end if; return null; end if;
  if v_id is not null then return v_id; end if; f := (a->>'fecha')::date;
  if p_origen = 'MES AVÍCOLA' and f >= public.avi_hoy() then raise exception 'El mes todavía no termina.'; end if;
  if jsonb_array_length(a->'faltan') > 0 then raise exception 'Falta la cuenta contable de: %.', (select string_agg(x, ', ') from jsonb_array_elements_text(a->'faltan') x); end if;
  if public.periodo_cerrado(p_loc, extract(year from f)::integer, extract(month from f)::integer) then raise exception 'El mes %/% está cerrado en Contabilidad.', extract(month from f), extract(year from f); end if;
  v_id := public.con_generar_partida_int(p_loc, extract(year from f)::integer, extract(month from f)::integer, a->>'tipo', a->>'desc', a->'lineas', p_origen, p_ref, (a->>'monto')::numeric, (f + time '12:00') at time zone 'America/Guatemala', 'PARTIDA DEL MES', null, null);
  if a->>'movimiento' is not null then perform set_config('fin.banco', 'si', true); update public.movimientos_bancarios set partida_id = v_id where id = (a->>'movimiento')::bigint and estado = 'ACTIVO'; perform set_config('fin.banco', '', true); end if;
  return v_id;
end;
$f$;
-- La operación no se detiene: lo que no se puede contabilizar queda pendiente con su motivo.
create or replace function public.avi_auto_int() returns trigger language plpgsql security definer set search_path = '' as $f$
declare v_o text := case tg_table_name when 'avi_documentos' then 'COMPRA AVÍCOLA' when 'avi_ventas' then 'VENTA AVÍCOLA' else null end;
begin
  if tg_table_name = 'avi_pagos' then v_o := case when to_jsonb(new)->>'venta_id' is not null then 'COBRO AVÍCOLA' else 'PAGO AVÍCOLA' end; end if;
  if new.es_ejemplo then return null; end if;
  if exists (select 1 from public.avi_parametros where localidad_id = new.localidad_id and not contabiliza_auto) and public.salud_partida_vigente(new.localidad_id, v_o, new.id) is null then return null; end if;
  begin perform public.avi_sincronizar_int(new.localidad_id, v_o, new.id); exception when others then raise warning 'Póliza pendiente de % %: %', v_o, new.id, sqlerrm; end; return null;
end;
$f$;
do $$ declare t text; begin foreach t in array array['avi_documentos', 'avi_ventas', 'avi_pagos'] loop
  execute format('drop trigger if exists %I on public.%I', t || '_z_poliza', t);
  execute format('create constraint trigger %I after insert or update on public.%I deferrable initially deferred for each row execute function public.avi_auto_int()', t || '_z_poliza', t);
end loop; end $$;

create or replace function public.avi_ops_int(p_loc bigint, p_desde date, p_hasta date) returns table (origen text, ref bigint, fecha date) language sql stable security definer set search_path = '' as $f$
  select 'COMPRA AVÍCOLA', id, fecha from public.avi_documentos where localidad_id = p_loc and not es_ejemplo and fecha between p_desde and p_hasta
  union all select 'VENTA AVÍCOLA', id, fecha from public.avi_ventas where localidad_id = p_loc and not es_ejemplo and fecha between p_desde and p_hasta
  union all select case when venta_id is not null then 'COBRO AVÍCOLA' else 'PAGO AVÍCOLA' end, id, fecha from public.avi_pagos where localidad_id = p_loc and not es_ejemplo and fecha between p_desde and p_hasta
  union all select 'MES AVÍCOLA', to_char(m, 'YYYYMM')::bigint, (m + interval '1 month - 1 day')::date from generate_series(date_trunc('month', p_desde::timestamp), p_hasta::timestamp, interval '1 month') m
    where exists (select 1 from public.avi_movs where localidad_id = p_loc and not es_ejemplo and fecha < m + interval '1 month') or exists (select 1 from public.avi_documentos where localidad_id = p_loc and not es_ejemplo and fecha < m + interval '1 month' and tipo in ('AVES', 'INVERSIÓN'));
$f$;
create or replace function public.avi_operaciones(p_loc bigint, p_desde date, p_hasta date) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare r record; a jsonb; v jsonb := '[]'; p public.partidas; v_s text; v_m text;
begin
  if not exists (select 1 from public.localidades where id = p_loc and organizacion_id = any (public.avi_organizaciones())) then raise exception 'No tienes permiso para ver esa empresa.'; end if;
  if p_hasta - p_desde > 400 then raise exception 'Elige un periodo de hasta un año.'; end if;
  for r in select * from public.avi_ops_int(p_loc, p_desde, p_hasta) order by 3, 1, 2 loop
    a := public.avi_asiento_int(p_loc, r.origen, r.ref); p := null; v_m := null; select * into p from public.partidas where id = public.salud_partida_vigente(p_loc, r.origen, r.ref);
    if a is null then
      if r.origen = 'COMPRA AVÍCOLA' then select jsonb_build_object('desc', tipo || ' AVÍCOLA: ' || descripcion, 'monto', total) into a from public.avi_documentos where id = r.ref and estado = 'VIGENTE'; else select jsonb_build_object('desc', 'VENTA AVÍCOLA ' || numero || ': ' || cliente, 'monto', total) into a from public.avi_ventas where id = r.ref and estado = 'VIGENTE'; end if;
      if a is null then continue; end if; v_s := 'EN OTRO MÓDULO'; v_m := 'La póliza sale de ' || case when r.origen = 'COMPRA AVÍCOLA' then 'Compras, Nóminas o Activos fijos.' else 'Facturación.' end;
    elsif a->>'estado' <> 'VIGENTE' or (a->>'monto')::numeric = 0 then if p.id is null then continue; end if; v_s := 'POR ANULAR'; v_m := 'La operación se anuló y su póliza sigue vigente.';
    elsif p.id is not null then v_s := 'CONTABILIZADA'; if (a->>'monto')::numeric is distinct from (select monto from public.partidas_generadas where partida_id = p.id and origen = r.origen order by id desc limit 1) then v_m := 'El monto cambió después de contabilizar.'; end if;
    else v_s := 'PENDIENTE'; v_m := case when r.origen = 'MES AVÍCOLA' and r.fecha >= public.avi_hoy() then 'El mes todavía no termina.' when jsonb_array_length(a->'faltan') > 0 then 'Falta la cuenta contable de: ' || (select string_agg(x, ', ') from jsonb_array_elements_text(a->'faltan') x) || '.' when public.periodo_cerrado(p_loc, extract(year from r.fecha)::integer, extract(month from r.fecha)::integer) then 'El mes está cerrado en Contabilidad.' else 'Lista para contabilizar.' end; end if;
    v := v || jsonb_build_object('id', r.origen || '|' || r.ref, 'origen', r.origen, 'ref', r.ref, 'fecha', r.fecha, 'descripcion', a->>'desc', 'monto', (a->>'monto')::numeric, 'lineas', a->'lineas', 'situacion', v_s, 'motivo', v_m, 'partida_id', p.id, 'partida', case when p.id is not null then p.mes || '-' || p.numero || '/' || p.anio end);
  end loop; return v;
end;
$f$;
create or replace function public.avi_contabilizar(p_loc bigint, p_desde date, p_hasta date) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare r record; n integer := 0; err jsonb := '[]'; a jsonb; v bigint;
begin
  perform public.avi_loc_int(p_loc); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede contabilizar.'; end if; if p_hasta - p_desde > 400 then raise exception 'Elige un periodo de hasta un año.'; end if;
  for r in select o.*, public.salud_partida_vigente(p_loc, o.origen, o.ref) ya from public.avi_ops_int(p_loc, p_desde, p_hasta) o where not (o.origen = 'MES AVÍCOLA' and o.fecha >= public.avi_hoy()) order by o.origen = 'MES AVÍCOLA', o.fecha, o.origen, o.ref loop
    begin v := public.avi_sincronizar_int(p_loc, r.origen, r.ref); if v is distinct from r.ya then n := n + 1; end if; exception when others then a := public.avi_asiento_int(p_loc, r.origen, r.ref); err := err || jsonb_build_array((a->>'desc') || ': ' || sqlerrm); end;
  end loop; return jsonb_build_object('creadas', n, 'errores', err);
end;
$f$;
-- Quita la póliza de costos de un mes para poder corregir sus registros.
create or replace function public.avi_mes_quitar(p_loc bigint, p_mes bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
begin
  perform public.avi_loc_int(p_loc); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede quitar la póliza.'; end if;
  if public.salud_partida_vigente(p_loc, 'MES AVÍCOLA', p_mes) is null then raise exception 'Ese mes no tiene póliza de costos.'; end if; perform public.salud_descontabilizar_int(p_loc, 'MES AVÍCOLA', p_mes, public.avi_motivo_int(p_motivo));
end;
$f$;

-- ---------- 3. Catálogos base ----------
create or replace function public.avi_conceptos_int() returns text[] language sql immutable set search_path = '' as $f$ select array['CAJA', 'CUENTAS POR COBRAR', 'CUENTAS POR PAGAR', 'IVA POR COBRAR', 'IVA POR PAGAR', 'INVENTARIO DE MATERIA PRIMA', 'INVENTARIO DE ALIMENTO', 'INVENTARIO DE MEDICINA Y EMPAQUE', 'AVES EN PRODUCCIÓN', 'NAVES Y EQUIPO', 'DEPRECIACIÓN ACUMULADA', 'VENTA DE HUEVO', 'VENTA DE GALLINA', 'VENTA DE MATERIA PRIMA', 'VENTA DE CONCENTRADO', 'VENTA DE GALLINAZA', 'COSTO DE ALIMENTO', 'COSTO DE SANIDAD', 'COSTO DE AVES', 'COSTO DE MATERIA PRIMA VENDIDA', 'COSTO DE CONCENTRADO VENDIDO', 'EMPAQUE Y LIMPIEZA', 'MERMAS Y AJUSTES', 'DEPRECIACIÓN', 'MANO DE OBRA', 'GASTOS DE GRANJA'] $f$;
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

-- ---------- 4. Datos de ejemplo ----------
-- Cuatro naves ficticias con 75 días de registros. No llegan a Contabilidad ni a Bancos y se quitan con el mismo botón.
create or replace function public.avi_ejemplo(p_loc bigint, p_quitar boolean default false) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); h date := public.avi_hoy(); d0 date := public.avi_hoy() - 75; t text; n integer := 0; k integer; i integer; g bigint[] := '{}'; l bigint[] := '{}'; m bigint[] := '{}'; al bigint[] := '{}'; fo bigint[] := '{}'; v_id bigint; x record; c record; f date; s integer; v_a integer; v_h integer; v_z numeric; v_p numeric; v_lb numeric; r1 bigint; r2 bigint; v_ln jsonb; v_t integer; v_ac integer; v_col text; v_ingr integer;
  ed integer[] := array[42, 64, 84, 29]; av integer[] := array[2400, 2200, 2000, 1800]; fa numeric[] := array[0.985, 0.955, 0.90, 1.0]; co numeric[] := array[52, 36, 16, 60];
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede usar los datos de ejemplo.'; end if;
  if p_quitar then
    if to_regprocedure('public.avi_ejemplo_naves(bigint,boolean)') is not null then n := public.avi_ejemplo_naves(p_loc, true); end if;
    if to_regclass('public.avi_jornadas') is not null then delete from public.avi_jornadas where localidad_id = p_loc and reparto_id in (select id from public.avi_nomina_repartos where localidad_id = p_loc and es_ejemplo); end if;
    if to_regclass('public.avi_cierres') is not null then delete from public.avi_cierres where localidad_id = p_loc and es_ejemplo; end if;
    if to_regclass('public.avi_planificaciones') is not null then delete from public.avi_planificaciones where localidad_id = p_loc and es_ejemplo; delete from public.avi_planificacion_lineas where localidad_id = p_loc and (galpon_id in (select id from public.avi_galpones where localidad_id = p_loc and es_ejemplo) or insumo_id in (select id from public.avi_insumos where localidad_id = p_loc and es_ejemplo)); end if;
    foreach t in array array['avi_atendidos', 'avi_lecturas', 'avi_equipos', 'avi_huevos', 'avi_aves', 'avi_movs', 'avi_pagos', 'avi_venta_lineas', 'avi_ventas', 'avi_sanidad', 'avi_clasificaciones', 'avi_diario', 'avi_mezclas', 'avi_documentos', 'avi_nomina_repartos', 'avi_lotes', 'avi_razas', 'avi_formula_lineas', 'avi_formulas', 'avi_insumos', 'avi_galpones'] loop execute format('delete from public.%I where localidad_id = $1 and es_ejemplo', t) using p_loc; get diagnostics k = row_count; n := n + k; end loop;
    if to_regclass('public.avi_granjas') is not null then delete from public.avi_granjas where localidad_id = p_loc and es_ejemplo; end if;
    return n;
  end if;
  if exists (select 1 from public.avi_lotes where localidad_id = p_loc) then raise exception 'Ya hay parvadas registradas: los datos de ejemplo solo se cargan en una granja vacía.'; end if;
  perform public.avi_catalogos_base(p_loc); perform set_config('avi.ejemplo', 'si', true);
  select id into r1 from public.avi_razas where localidad_id = p_loc and color_huevo = 'MARRÓN' and activo order by id limit 1; select id into r2 from public.avi_razas where localidad_id = p_loc and color_huevo = 'BLANCO' and activo order by id limit 1; r1 := coalesce(r1, r2); r2 := coalesce(r2, r1);
  for i in 1..4 loop insert into public.avi_galpones (organizacion_id, localidad_id, codigo, nombre, area, sistema, area_m2, capacidad) values (v_org, p_loc, 'EJ-' || i, 'EJEMPLO · NAVE ' || i, case when i < 3 then 'ÁREA NORTE' else 'ÁREA SUR' end, case when i = 4 then 'PISO' else 'JAULA' end, 420, 2600) returning id into v_id; g := g || v_id; end loop;
  for x in select * from (values ('EJ-MP1', 'EJEMPLO · MAÍZ FINO', 'MATERIA PRIMA', 'LIBRA', 8, 3350, 0.02, 1.62), ('EJ-MP2', 'EJEMPLO · MAÍZ QUEBRADO', 'MATERIA PRIMA', 'LIBRA', 8, 3350, 0.02, 1.58), ('EJ-MP3', 'EJEMPLO · HARINA DE SOYA', 'MATERIA PRIMA', 'LIBRA', 46, 2400, 0.3, 0), ('EJ-MP4', 'EJEMPLO · NÚCLEO DE POSTURA', 'MATERIA PRIMA', 'LIBRA', 0, 0, 20, 0), ('EJ-MP5', 'EJEMPLO · CARBONATO DE CALCIO', 'MATERIA PRIMA', 'LIBRA', 0, 0, 38, 0), ('EJ-MP6', 'EJEMPLO · ACEITE VEGETAL', 'MATERIA PRIMA', 'LIBRA', 0, 8800, 0, 0), ('EJ-ME1', 'EJEMPLO · VACUNA NEWCASTLE', 'MEDICINA', 'DOSIS', 0, 0, 0, 0), ('EJ-EM1', 'EJEMPLO · CARTÓN PARA 30 HUEVOS', 'EMPAQUE', 'UNIDAD', 0, 0, 0, 0)) y(a, b, c, u, pr, en, ca, pv) loop
    insert into public.avi_insumos (organizacion_id, localidad_id, codigo, nombre, tipo, unidad, proteina, energia, calcio, precio_venta, existencia_min) values (v_org, p_loc, x.a, x.b, x.c, x.u, x.pr, x.en, x.ca, x.pv, case when x.c = 'MATERIA PRIMA' then 1500 else 500 end) returning id into v_id; m := m || v_id; end loop;
  fo := fo || public.avi_formula_guardar(p_loc, null, jsonb_build_object('nombre', 'EJEMPLO · POSTURA 1', 'fase_id', (select id from public.avi_fases where localidad_id = p_loc and nombre = 'POSTURA 1' limit 1), 'lineas', jsonb_build_array(jsonb_build_object('insumo_id', m[1], 'porcentaje', 30), jsonb_build_object('insumo_id', m[2], 'porcentaje', 27), jsonb_build_object('insumo_id', m[3], 'porcentaje', 27), jsonb_build_object('insumo_id', m[4], 'porcentaje', 5), jsonb_build_object('insumo_id', m[5], 'porcentaje', 8.5), jsonb_build_object('insumo_id', m[6], 'porcentaje', 2.5))));
  fo := fo || public.avi_formula_guardar(p_loc, null, jsonb_build_object('nombre', 'EJEMPLO · POSTURA 2', 'fase_id', (select id from public.avi_fases where localidad_id = p_loc and nombre = 'POSTURA 2' limit 1), 'lineas', jsonb_build_array(jsonb_build_object('insumo_id', m[1], 'porcentaje', 32), jsonb_build_object('insumo_id', m[2], 'porcentaje', 27.5), jsonb_build_object('insumo_id', m[3], 'porcentaje', 25), jsonb_build_object('insumo_id', m[4], 'porcentaje', 5), jsonb_build_object('insumo_id', m[5], 'porcentaje', 9), jsonb_build_object('insumo_id', m[6], 'porcentaje', 1.5))));
  select array_agg(insumo_id order by id) into al from public.avi_formulas where id = any (fo);
  for i in 1..4 loop l := l || public.avi_lote_guardar(p_loc, null, jsonb_build_object('codigo', 'EJEMPLO-' || i, 'raza_id', case when i = 4 then r2 else r1 end, 'fecha_nacimiento', h - ed[i] * 7, 'fecha_ingreso', d0, 'aves', av[i], 'galpon_id', g[i], 'semana_descarte', 85, 'valor_residual', 12, 'proveedor', 'INCUBADORA DE EJEMPLO', 'total', av[i] * co[i], 'forma', 'CONTADO', 'medio', 'EFECTIVO')); end loop;
  perform public.avi_documento_guardar(p_loc, jsonb_build_object('tipo', 'INVERSIÓN', 'rubro', 'NAVES Y EQUIPO', 'descripcion', 'JAULAS, COMEDEROS Y VENTILACIÓN', 'fecha', d0, 'forma', 'CONTADO', 'medio', 'EFECTIVO', 'total', 268800, 'iva', 28800, 'vida_meses', 120));
  -- Materia prima cada 25 días y mezcla cada semana.
  for i in 0..2 loop
    perform public.avi_documento_guardar(p_loc, jsonb_build_object('tipo', 'COMPRA', 'rubro', 'MATERIA PRIMA', 'descripcion', 'MATERIA PRIMA PARA ALIMENTO', 'fecha', d0 + i * 25, 'proveedor', case when i = 1 then 'GRANOS DE EJEMPLO DOS' else 'GRANOS DE EJEMPLO UNO' end, 'documento', 'EJ-' || (100 + i), 'forma', case when i = 0 then 'CONTADO' else 'CRÉDITO' end, 'medio', 'EFECTIVO', 'vence', d0 + i * 25 + 30, 'iva', 11400,
      'lineas', jsonb_build_array(jsonb_build_object('insumo_id', m[1], 'cantidad', 19800, 'valor', 19800 * (1.40 + i * 0.03)), jsonb_build_object('insumo_id', m[2], 'cantidad', 17600, 'valor', 17600 * (1.35 + i * 0.03)), jsonb_build_object('insumo_id', m[3], 'cantidad', 16700, 'valor', 16700 * 2.55), jsonb_build_object('insumo_id', m[4], 'cantidad', 3250, 'valor', 3250 * 4.4), jsonb_build_object('insumo_id', m[5], 'cantidad', 5700, 'valor', 5700 * 0.45), jsonb_build_object('insumo_id', m[6], 'cantidad', 1350, 'valor', 1350 * 6.1))));
  end loop;
  perform public.avi_documento_guardar(p_loc, jsonb_build_object('tipo', 'COMPRA', 'rubro', 'MEDICINA Y EMPAQUE', 'descripcion', 'VACUNA Y CARTONES', 'fecha', d0, 'proveedor', 'AGROVETERINARIA DE EJEMPLO', 'forma', 'CONTADO', 'medio', 'EFECTIVO', 'iva', 0, 'lineas', jsonb_build_array(jsonb_build_object('insumo_id', m[7], 'cantidad', 10000, 'valor', 1800), jsonb_build_object('insumo_id', m[8], 'cantidad', 21000, 'valor', 10500))));
  perform public.avi_inventario_ajustar(p_loc, jsonb_build_object('tipo', 'USO', 'insumo_id', m[8], 'cantidad', 17500, 'fecha', h, 'motivo', 'EMPAQUE DEL PERIODO'));
  for i in 0..2 loop for x in select * from (values ('MANO DE OBRA', 'PLANILLA DE LA GRANJA', 13800, 0), ('ENERGÍA Y AGUA', 'ENERGÍA Y AGUA', 3360, 360), ('MANTENIMIENTO', 'REPARACIÓN DE BEBEDEROS', 896, 96)) y(r, q, tt, iv) loop
    perform public.avi_documento_guardar(p_loc, jsonb_build_object('tipo', 'GASTO', 'rubro', x.r, 'descripcion', x.q, 'fecha', least(d0 + 24 + i * 25, h), 'forma', 'CONTADO', 'medio', 'EFECTIVO', 'total', x.tt, 'iva', x.iv)); end loop; end loop;
  for s in 0..75 loop
    f := d0 + s;
    if s % 7 = 0 then perform public.avi_mezclar(p_loc, jsonb_build_object('formula_id', fo[1], 'fecha', f, 'libras', case when s = 0 then 8600 else 7300 end, 'responsable', 'ENCARGADO DE EJEMPLO')); perform public.avi_mezclar(p_loc, jsonb_build_object('formula_id', fo[2], 'fecha', f, 'libras', case when s = 0 then 8200 else 7200 end, 'responsable', 'ENCARGADO DE EJEMPLO')); end if;
    for i in 1..4 loop
      select * into c from public.avi_curva where localidad_id = p_loc and raza_id is null and semana = greatest(1, (f - (h - ed[i] * 7)) / 7 + 1); v_a := public.avi_poblacion_int(l[i], g[i], f);
      v_p := c.postura_pct * fa[i] / 100 + sin(s * 1.7 + i) * 0.008 - case when i = 2 and s > 72 then 0.09 else 0 end; v_h := greatest(0, round(v_a * v_p)); v_lb := round(v_a * c.consumo_g * (1 + sin(s * 0.9 + i)::numeric * 0.015) / 453.592, 1);
      perform public.avi_diario_guardar(p_loc, jsonb_build_object('lote_id', l[i], 'galpon_id', g[i], 'fecha', f, 'huevos', v_h, 'rotos', round(v_h * 0.006), 'mortalidad', case when i = 3 and s % 4 = 0 then 3 when (s + i) % 5 = 0 then 1 else 0 end, 'causa', case when i = 3 and s % 4 = 0 then 'PROLAPSO' end, 'alimento_id', al[case when i in (1, 4) then 1 else 2 end], 'alimento_lb', v_lb, 'agua_l', round(v_lb * 0.4536 * case when i = 2 and s > 72 then 1.5 else 2 end, 0), 'peso_huevo_g', round(c.peso_huevo_g + sin(s + i)::numeric * 0.4, 1), 'horas_luz', 16, 'responsable', 'ENCARGADO DE EJEMPLO'));
      -- Clasificación cada tres días, repartida según el peso promedio.
      if s % 3 = 2 then
        v_t := public.avi_huevos_int(l[i], g[i]); v_ac := round(v_t * 0.015); v_ln := jsonb_build_array(jsonb_build_object('tamano_id', (select id from public.avi_tamanos where localidad_id = p_loc and clase = 'SEGUNDA' order by orden limit 1), 'cantidad', v_ac));
        for x in select id, peso_hasta, row_number() over (order by orden desc) u from public.avi_tamanos where localidad_id = p_loc and clase = 'TAMAÑO' and activo order by orden loop
          v_z := case when x.peso_hasta is null or x.u = 1 then 1 else 1 / (1 + exp(-1.702 * (x.peso_hasta - c.peso_huevo_g) / 4.6)) end; k := least(v_t, round(v_t * 0.015 + v_t * 0.985 * v_z)) - v_ac; if x.u = 1 then k := v_t - v_ac; end if; v_ln := v_ln || jsonb_build_object('tamano_id', x.id, 'cantidad', greatest(k, 0)); v_ac := v_ac + greatest(k, 0); end loop;
        perform public.avi_clasificar(p_loc, jsonb_build_object('lote_id', l[i], 'galpon_id', g[i], 'fecha', f, 'detalle', v_ln, 'responsable', 'ENCARGADO DE EJEMPLO'));
      end if;
    end loop;
    if s % 3 = 2 then
      select jsonb_agg(jsonb_build_object('clase', 'HUEVO', 'tamano_id', q.tamano_id, 'color', q.color, 'presentacion', 'CARTÓN', 'unidades', 30, 'cantidad', q.ct, 'precio', case z.nombre when 'MINI' then 26 when 'PEQUEÑO' then 30 when 'MEDIANO' then 34 when 'GRANDE' then 37 when 'JUMBO' then 40 else 20 end)) into v_ln from (select tamano_id, color, floor(sum(cantidad) * 0.92 / 30) ct from public.avi_huevos where localidad_id = p_loc group by 1, 2) q join public.avi_tamanos z on z.id = q.tamano_id where q.ct > 0;
      if v_ln is not null then v_id := public.avi_venta_guardar(p_loc, jsonb_build_object('fecha', f, 'cliente', (array['DISTRIBUIDORA DE EJEMPLO', 'TIENDA DE EJEMPLO', 'PANADERÍA DE EJEMPLO'])[1 + (s / 3) % 3], 'documento', 'EJ-' || (500 + s), 'forma', case when (s / 3) % 3 = 0 then 'CRÉDITO' else 'CONTADO' end, 'medio', 'EFECTIVO', 'vence', f + 15, 'con_iva', true, 'lineas', v_ln));
        if (s / 3) % 3 = 0 and s < 50 then perform public.avi_pagar('COBRO', v_id, jsonb_build_object('fecha', least(f + 15, h), 'valor', (select total from public.avi_ventas where id = v_id), 'medio', 'EFECTIVO')); end if; end if;
    end if;
  end loop;
  perform public.avi_venta_guardar(p_loc, jsonb_build_object('fecha', h - 6, 'cliente', 'COMPRADOR DE GALLINA DE EJEMPLO', 'forma', 'CONTADO', 'medio', 'EFECTIVO', 'con_iva', true, 'lineas', jsonb_build_array(jsonb_build_object('clase', 'GALLINA', 'lote_id', l[3], 'galpon_id', g[3], 'presentacion', 'UNIDAD', 'cantidad', 260, 'precio', 28), jsonb_build_object('clase', 'GALLINAZA', 'galpon_id', g[3], 'presentacion', 'QUINTAL', 'cantidad', 60, 'precio', 18))));
  perform public.avi_venta_guardar(p_loc, jsonb_build_object('fecha', h - 4, 'cliente', 'VECINO DE EJEMPLO', 'forma', 'CONTADO', 'medio', 'EFECTIVO', 'con_iva', true, 'lineas', jsonb_build_array(jsonb_build_object('clase', 'MATERIA PRIMA', 'insumo_id', m[1], 'presentacion', 'QUINTAL', 'unidades', 100, 'cantidad', 12, 'precio', 178))));
  perform public.avi_sanidad_guardar(p_loc, null, jsonb_build_object('lote_id', l[1], 'galpon_id', g[1], 'tipo', 'VACUNA', 'nombre', 'NEWCASTLE Y BRONQUITIS, REFUERZO', 'via', 'AGUA DE BEBIDA', 'fecha', h - 20, 'insumo_id', m[7], 'cantidad', 2400, 'responsable', 'VETERINARIO DE EJEMPLO'));
  perform public.avi_sanidad_guardar(p_loc, null, jsonb_build_object('lote_id', l[2], 'galpon_id', g[2], 'tipo', 'VISITA', 'nombre', 'REVISIÓN POR BAJA DE POSTURA', 'fecha_plan', h + 1));
  for i in 1..4 loop insert into public.avi_equipos (organizacion_id, localidad_id, galpon_id, codigo, nombre, tipo, ultimo_servicio, dias_servicio) values (v_org, p_loc, g[i], 'EJ-S' || i, 'EJEMPLO · SENSOR DE AMBIENTE ' || i, 'SENSOR', h - 100, case when i = 3 then 90 else 180 end) returning id into v_id;
    insert into public.avi_lecturas (organizacion_id, localidad_id, galpon_id, equipo_id, momento, temperatura, humedad, amoniaco, co2, luz, ventilacion, origen) select v_org, p_loc, g[i], v_id, q, round((22.5 + 3.6 * sin((extract(hour from q) - 3) / 24 * 6.2832) + i * 0.2)::numeric, 1), round((62 - 7 * sin((extract(hour from q) - 3) / 24 * 6.2832))::numeric, 1), round((case when i = 3 then 19 else 9 end + 4 * abs(sin(extract(epoch from q) / 50000)))::numeric, 1), 1400 + i * 90, 25, 'ENCENDIDA', 'SENSOR' from generate_series(now() - interval '7 days', now() - interval '5 minutes', interval '3 hours') q; end loop;
  if to_regprocedure('public.avi_ejemplo_naves(bigint,boolean)') is not null then perform public.avi_ejemplo_naves(p_loc, false); end if;
  perform set_config('avi.ejemplo', '', true); return (select count(*) from public.avi_diario where localidad_id = p_loc and es_ejemplo);
end;
$f$;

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
select 'Administración Avícola: contabilidad, catálogos base y ejemplo instalados. Carga los catálogos desde el Tablero de la granja.' resultado;
