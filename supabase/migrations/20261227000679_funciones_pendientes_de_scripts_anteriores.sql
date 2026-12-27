-- Script 679 · Funciones de scripts anteriores que la aplicación usa y que en producción no estaban o seguían en una versión previa.
--   1. Eliminar cuentas y centros de costo sin uso (script 124). Además de las llaves foráneas, ahora revisa las tablas que guardan la cuenta o el
--      centro por su código (parámetros, nómina, activos fijos, créditos, gastos de ruta, partidas recurrentes, intercompañía).
--   2. Resumen contable de cada subcaja (script 186). Quita la vista caja_periodos_contable, que la aplicación ya no usa (no guarda datos).
--   3. Integración de movimientos con el documento de origen de cada línea (script 218).
--   4. Integración por cuenta con todas las cuentas (script 211).
--   5. Clínicas: el cobro toma el precio del servicio cuando no se indica otro (script 159). No cambia los cobros ya registrados.
-- Cada parte se puede ejecutar sola y repetir. No borra ni cambia registros.
set lock_timeout = '20s';

-- 1 ------------------------------------------------------------------------------------------------------------------------------------------
create or replace function public.referencias_catalogo(p_tabla text, p_id bigint)
returns table (tabla text, columna text, filas bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  r record;
  n bigint;
  v_cod text;
  v_loc bigint;
  v_ya text[] := '{}';
begin
  if p_tabla not in ('cuentas', 'centros_costo') then raise exception 'Tabla no permitida: %', p_tabla; end if;
  if not public.usuario_activo() then raise exception 'Usuario sin acceso.'; end if;
  -- Llaves foráneas: también las de varias columnas, por la que apunta al id.
  for r in
    select distinct c.conrelid::regclass::text as t, a.attname::text as col, (c.conrelid = c.confrelid) as propia
    from pg_catalog.pg_constraint c
    cross join lateral unnest(c.conkey, c.confkey) as k(hija, madre)
    join pg_catalog.pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.hija
    join pg_catalog.pg_attribute m on m.attrelid = c.confrelid and m.attnum = k.madre and m.attname = 'id'
    where c.contype = 'f' and c.confrelid = format('public.%I', p_tabla)::regclass
  loop
    execute format('select count(*) from %s where %I = $1', r.t, r.col) into n using p_id;
    if n > 0 then
      tabla := case when r.propia then case p_tabla when 'cuentas' then 'sub-cuentas' else 'sub-centros' end else replace(r.t, 'public.', '') end;
      columna := r.col; filas := n; v_ya := v_ya || replace(r.t, 'public.', '');
      return next;
    end if;
  end loop;
  -- Tablas de la empresa que guardan el código en lugar del id.
  if p_tabla = 'cuentas' then
    select c.codigo, k.localidad_id into v_cod, v_loc from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id where c.id = p_id;
  else
    select c.codigo, k.localidad_id into v_cod, v_loc from public.centros_costo c join public.catalogos_centros k on k.id = c.catalogo_id where c.id = p_id;
  end if;
  if v_cod is null or v_loc is null then return; end if;
  for r in
    select c.table_name::text as t, c.column_name::text as col
    from information_schema.columns c
    join information_schema.tables b on b.table_schema = c.table_schema and b.table_name = c.table_name and b.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.data_type = 'text' and c.table_name !~ '^mig[0-9]' and c.table_name <> all (v_ya)
      and exists (select 1 from information_schema.columns x where x.table_schema = 'public' and x.table_name = c.table_name and x.column_name = 'localidad_id')
      and case when p_tabla = 'cuentas' then c.column_name ~ '^cuenta' and c.column_name !~ '(_anterior|_alcance|bancaria|banco|titular|_empresa)' else c.column_name in ('centro_codigo', 'centro_costo') end
  loop
    execute format('select count(*) from public.%I where localidad_id = $1 and %I = $2', r.t, r.col) into n using v_loc, v_cod;
    if n > 0 then tabla := r.t; columna := r.col; filas := n; return next; end if;
  end loop;
  if p_tabla = 'cuentas' then
    select count(*) into n from public.partida_recurrente_lineas l join public.partidas_recurrentes p on p.id = l.recurrente_id where p.localidad_id = v_loc and l.cuenta_codigo = v_cod;
    if n > 0 then tabla := 'partidas_recurrentes'; columna := 'cuenta_codigo'; filas := n; return next; end if;
    select count(*) into n from public.cuentas_intercompania i where (i.localidad_a_id = v_loc and i.cuenta_a = v_cod) or (i.localidad_b_id = v_loc and i.cuenta_b = v_cod);
    if n > 0 then tabla := 'cuentas_intercompania'; columna := 'cuenta'; filas := n; return next; end if;
  end if;
end;
$$;

create or replace function public.eliminar_registro_catalogo(p_tabla text, p_id bigint)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_usos text;
  v_codigo text;
begin
  if p_tabla not in ('cuentas', 'centros_costo') then raise exception 'Tabla no permitida: %', p_tabla; end if;
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador elimina registros del catálogo.'; end if;
  execute format('select codigo from public.%I where id = $1', p_tabla) into v_codigo using p_id;
  if v_codigo is null then raise exception 'El registro ya no existe.'; end if;
  select string_agg(format('%s (%s)', x.tabla, x.filas), ', ') into v_usos from public.referencias_catalogo(p_tabla, p_id) x;
  if v_usos is not null then raise exception 'No se puede eliminar % porque se usa en: %.', v_codigo, v_usos; end if;
  execute format('delete from public.%I where id = $1', p_tabla) using p_id;
  return v_codigo;
end;
$$;
revoke all on function public.referencias_catalogo(text, bigint) from public, anon;
revoke all on function public.eliminar_registro_catalogo(text, bigint) from public, anon;
grant execute on function public.referencias_catalogo(text, bigint) to authenticated;
grant execute on function public.eliminar_registro_catalogo(text, bigint) to authenticated;

-- 2 ------------------------------------------------------------------------------------------------------------------------------------------
drop view if exists public.caja_periodos_contable;
create index if not exists caja_periodos_caja_id_idx on public.caja_periodos (caja_id);

create or replace function public.caja_resumen_contable(p_cajas bigint[])
returns table (id bigint, caja_id bigint, lineas integer, debe numeric, haber numeric)
language sql stable security definer set search_path = '' as $$
  select p.id, p.caja_id, coalesce(x.lineas, 0)::integer, coalesce(x.debe, 0)::numeric(18, 2), coalesce(x.haber, 0)::numeric(18, 2)
  from public.caja_periodos p
  left join lateral (select count(*) as lineas, sum(l.debe) as debe, sum(l.haber) as haber
                     from public.caja_lineas l where l.periodo_id = p.id) x on true
  where p.caja_id = any(p_cajas) and public.usuario_activo();
$$;
revoke execute on function public.caja_resumen_contable(bigint[]) from public, anon;
grant execute on function public.caja_resumen_contable(bigint[]) to authenticated;

-- 3 ------------------------------------------------------------------------------------------------------------------------------------------
drop function if exists public.con_int_lineas(bigint, date, date, text, text);
create or replace function public.con_int_lineas(p_loc bigint, p_desde date, p_hasta date, p_cuenta text default null, p_centro text default null)
 returns table (partida_id bigint, anio integer, mes integer, siglas text, numero integer, fecha date, partida_desc text,
                cuenta text, cuenta_nombre text, centro text, centro_nombre text, debe numeric, haber numeric, concepto text,
                tipo_doc text, documento text, fecha_doc date, doc_desc text, transaccion integer, origen text, doc_id bigint)
 language sql stable security definer set search_path to '' as $function$
  with p as (
    select x.id, x.anio, x.mes, x.numero, least(greatest((x.fecha at time zone 'America/Guatemala')::date, make_date(x.anio, x.mes, 1)), (make_date(x.anio, x.mes, 1) + interval '1 month - 1 day')::date) as fecha, x.descripcion, t.siglas, coalesce(tc.numero, x.transaccion_anterior) as transaccion
      from public.partidas x left join public.tipos_partida t on t.id = x.tipo_partida_id left join public.transacciones_contables tc on tc.id = x.transaccion_id
     where x.localidad_id = p_loc and x.estado = 'VIGENTE'
       and least(greatest((x.fecha at time zone 'America/Guatemala')::date, make_date(x.anio, x.mes, 1)), (make_date(x.anio, x.mes, 1) + interval '1 month - 1 day')::date) between p_desde and p_hasta),
  -- Pólizas del Cierre Preliminar: se abren en los documentos que juntaron.
  pre as (select c.id as cierre_id, c.partida_id, c.transaccion_id from public.cierres_preliminares c join p on p.id = c.partida_id where c.estado = 'GENERADO'),
  -- Documento ligado directamente a la partida (uno por partida).
  docs as (
    select distinct on (d.partida_id) d.partida_id, d.tipo_doc, d.documento, d.fecha_doc, d.doc_desc, d.transaccion, d.origen, d.doc_id from (
      select m.partida_id, case m.tipo when 'CHEQUE' then 'CHQ' when 'DEPOSITO' then 'DEP' when 'NOTA_CREDITO' then 'NCB' else 'NDB' end as tipo_doc,
             cb.numero || ' - ' || coalesce(nullif(trim(m.numero_documento), ''), m.folio::text) as documento, m.fecha as fecha_doc,
             coalesce(nullif(trim(m.descripcion), ''), m.tercero_nombre) as doc_desc, m.transaccion_anterior as transaccion, 'BANCO' as origen, m.id as doc_id
        from public.movimientos_bancarios m join public.cuentas_bancarias cb on cb.id = m.cuenta_bancaria_id
       where m.localidad_id = p_loc and m.partida_id is not null and m.estado = 'ACTIVO'
      union all
      select c.partida_id, 'COM', concat_ws('-', nullif(trim(c.serie), ''), c.documento), c.fecha_documento, c.proveedor_nombre || coalesce(' · ' || nullif(trim(c.descripcion), ''), ''), c.transaccion_anterior, 'COMPRA', c.id
        from public.compras c where c.localidad_id = p_loc and c.partida_id is not null and c.estado = 'ACTIVA'
      union all
      select n.partida_id, case when n.tipo = 'NOTA DE DÉBITO' then 'NDP' else 'NCP' end, concat_ws('-', nullif(trim(n.serie), ''), n.documento), n.fecha, n.proveedor_nombre, null::integer, 'NOTA_COMPRA', n.id
        from public.notas_compra n where n.localidad_id = p_loc and n.partida_id is not null
      union all
      select f.partida_id, 'FAC', coalesce(concat_ws('-', nullif(trim(f.serie), ''), nullif(trim(f.numero_dte), '')), f.numero::text),
             (f.fecha_emision at time zone 'America/Guatemala')::date, f.nombre, null::integer, 'VENTA', f.id
        from public.facturas_venta f where f.localidad_id = p_loc and f.partida_id is not null and f.estado = 'FACTURADA'
      union all
      select k.partida_id, 'CAJ', 'Liquidación ' || k.numero, make_date(k.anio, k.mes, 1), 'Caja chica', null::integer, 'CAJA', k.id
        from public.caja_periodos k where k.localidad_id = p_loc and k.partida_id is not null
      union all
      select n.partida_id, 'NOM', 'Planilla ' || n.numero, n.fecha_pago, coalesce(n.descripcion, 'Planilla ' || lower(n.tipo)), null::integer, 'NOMINA', n.id
        from public.nom_planillas n where n.localidad_id = p_loc and n.partida_id is not null
      union all
      select r.partida_id, 'REC', 'Recibo ' || r.numero, r.fecha, 'Cobro ' || lower(r.forma), null::integer, 'COBRO', r.id
        from public.cli_cobros r where r.localidad_id = p_loc and r.partida_id is not null and r.estado = 'PAGADO'
    ) d join p on p.id = d.partida_id order by d.partida_id, d.tipo_doc),
  -- Detalle de los documentos de las pólizas del Cierre Preliminar.
  pre_lin as (
    select x.partida_id, l.cuenta_id, l.centro_id, coalesce(l.debe, 0) as debe, coalesce(l.haber, 0) as haber, 'COM' as tipo_doc,
           concat_ws('-', nullif(trim(c.serie), ''), c.documento) as documento, c.fecha_documento as fecha_doc, c.proveedor_nombre as doc_desc, c.transaccion_anterior as transaccion, 'COMPRA' as origen, c.id as doc_id
      from pre x join public.cierre_preliminar_documentos d on d.cierre_id = x.cierre_id and d.origen = 'COMPRA'
      join public.compras c on c.id = d.documento_id join public.compra_lineas l on l.compra_id = c.id
    union all
    select x.partida_id, l.cuenta_id, l.centro_id, coalesce(l.debe, 0), coalesce(l.haber, 0),
           case m.tipo when 'CHEQUE' then 'CHQ' when 'DEPOSITO' then 'DEP' when 'NOTA_CREDITO' then 'NCB' else 'NDB' end,
           cb.numero || ' - ' || coalesce(nullif(trim(m.numero_documento), ''), m.folio::text), m.fecha, coalesce(nullif(trim(m.descripcion), ''), m.tercero_nombre), m.transaccion_anterior, 'BANCO', m.id
      from pre x join public.cierre_preliminar_documentos d on d.cierre_id = x.cierre_id and d.origen = 'BANCO'
      join public.movimientos_bancarios m on m.id = d.documento_id join public.cuentas_bancarias cb on cb.id = m.cuenta_bancaria_id
      join public.movimiento_lineas l on l.movimiento_id = m.id
    union all
    select x.partida_id, l.cuenta_id, l.centro_id, l.debe, l.haber, 'FAC',
           coalesce(concat_ws('-', nullif(trim(f.serie), ''), nullif(trim(f.numero_dte), '')), f.numero::text), (f.fecha_emision at time zone 'America/Guatemala')::date, f.nombre, null::integer, 'VENTA', f.id
      from pre x join public.cierre_preliminar_documentos d on d.cierre_id = x.cierre_id and d.origen = 'VENTA'
      join public.facturas_venta f on f.id = d.documento_id join public.factura_venta_contable l on l.factura_id = f.id
    union all
    -- Facturas sin detalle contable: la plantilla de la transacción (como al generar la póliza).
    select x.partida_id, t.cuenta_id, t.centro_id,
           case when t.naturaleza = 'D' then v.monto else 0 end, case when t.naturaleza = 'H' then v.monto else 0 end, 'FAC',
           coalesce(concat_ws('-', nullif(trim(f.serie), ''), nullif(trim(f.numero_dte), '')), f.numero::text), (f.fecha_emision at time zone 'America/Guatemala')::date, f.nombre, null::integer, 'VENTA', f.id
      from pre x join public.cierre_preliminar_documentos d on d.cierre_id = x.cierre_id and d.origen = 'VENTA'
      join public.facturas_venta f on f.id = d.documento_id
      join public.transaccion_cuentas t on t.transaccion_id = x.transaccion_id
      cross join lateral (select round(case when coalesce((select y.iso from public.monedas y where y.id = f.moneda_id), 'GTQ') = 'GTQ' then 1 else f.tipo_cambio end
                                       * case t.operacion when 'TOTAL' then f.total when 'SUBTOTAL' then f.total - f.iva when 'IMPUESTO' then f.iva
                                                          when 'RETENCIÓN' then f.monto_retencion_iva + f.monto_retencion_isr else 0 end, 2) as monto) v
     where not exists (select 1 from public.factura_venta_contable l where l.factura_id = f.id)),
  lin as (
    select l.partida_id, l.cuenta_id, l.centro_id, l.debe, l.haber, l.concepto, d.tipo_doc, d.documento, d.fecha_doc, d.doc_desc, d.transaccion, d.origen, d.doc_id
      from p join public.partida_lineas l on l.partida_id = p.id left join docs d on d.partida_id = p.id
     where not exists (select 1 from pre x where x.partida_id = p.id)
    union all
    select y.partida_id, y.cuenta_id, y.centro_id, y.debe, y.haber, null, y.tipo_doc, y.documento, y.fecha_doc, y.doc_desc, y.transaccion, y.origen, y.doc_id
      from pre_lin y where y.debe <> 0 or y.haber <> 0)
  select p.id, p.anio, p.mes, p.siglas, p.numero, p.fecha, p.descripcion,
         k.codigo, k.nombre, cc.codigo, cc.nombre, l.debe, l.haber, l.concepto,
         coalesce(l.tipo_doc, 'POL'), coalesce(l.documento, coalesce(p.siglas, 'PD') || ' ' || p.mes || '-' || p.numero), coalesce(l.fecha_doc, p.fecha),
         coalesce(nullif(trim(l.concepto), ''), l.doc_desc, p.descripcion), coalesce(l.transaccion, p.transaccion), l.origen, l.doc_id
    from lin l join p on p.id = l.partida_id
    join public.cuentas k on k.id = l.cuenta_id
    left join public.centros_costo cc on cc.id = l.centro_id
   where (p_cuenta is null or k.codigo like p_cuenta || '%')
     and (p_centro is null or (p_centro = '*' and cc.codigo is not null) or cc.codigo like p_centro || '%');
$function$;

create or replace function public.con_integracion_movimientos(p_loc bigint, p_desde date, p_hasta date, p_cuenta text default null, p_centro text default null)
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_saldos jsonb; v_filas jsonb; v_total integer; v_cuenta text := nullif(trim(p_cuenta), ''); v_centro text := nullif(trim(p_centro), '');
  v_nc text; v_ncc text; v_codigos text[];
begin
  if not public.usuario_activo() then raise exception 'Usuario no autorizado.'; end if;
  if p_desde > p_hasta then raise exception 'La fecha inicial es posterior a la final.'; end if;
  if v_cuenta is not null then
    select k.nombre into v_nc from public.cuentas k join public.catalogos_cuentas c on c.id = k.catalogo_id
     where c.localidad_id = p_loc and k.codigo = v_cuenta order by c.activo desc, c.version desc limit 1;
  end if;
  if v_centro is not null and v_centro <> '*' then
    select x.nombre into v_ncc from public.centros_costo x join public.catalogos_centros c on c.id = x.catalogo_id
     where c.localidad_id = p_loc and x.codigo = v_centro order by c.activo desc, c.version desc limit 1;
  end if;
  -- Saldo anterior: por cuenta; en la integración por centro de costo, por centro y cuenta («centro|cuenta»).
  if v_centro is null then
    select coalesce(jsonb_object_agg(s.cuenta, s.saldo), '{}'::jsonb) into v_saldos from public.con_int_saldos(p_loc, p_desde, v_cuenta, null) s;
  else
    select coalesce(jsonb_object_agg(s.centro || '|' || s.cuenta, s.saldo), '{}'::jsonb) into v_saldos from public.con_int_saldos_centro(p_loc, p_desde, v_cuenta, v_centro) s;
  end if;
  with l as (select * from public.con_int_lineas(p_loc, p_desde, p_hasta, v_cuenta, v_centro))
  select count(*)::integer,
         coalesce((select jsonb_agg(jsonb_build_object('p', z.partida_id, 'pt', coalesce(z.siglas, 'PD') || ' ' || z.mes || '-' || z.numero,
                    'c', z.cuenta, 'cn', z.cuenta_nombre, 'cc', z.centro, 'ccn', z.centro_nombre, 't', z.tipo_doc, 'doc', z.documento,
                    'f', z.fecha, 'fd', z.fecha_doc, 'd', z.debe, 'h', z.haber, 'desc', z.doc_desc, 'tr', z.transaccion, 'o', z.origen, 'oi', z.doc_id)
                    order by case when v_centro is null then '' else z.centro end, z.cuenta, z.fecha, z.anio, z.mes, z.numero, z.fecha_doc, z.documento)
                   from (select * from l order by case when v_centro is null then '' else l.centro end, l.cuenta, l.fecha, l.anio, l.mes, l.numero, l.fecha_doc, l.documento limit 20000) z), '[]'::jsonb)
    into v_total, v_filas from l;
  v_codigos := array(select distinct x ->> 'c' from jsonb_array_elements(v_filas) x
                     union select split_part(k, '|', 2) from jsonb_object_keys(v_saldos) k where k like '%|%'
                     union select k from jsonb_object_keys(v_saldos) k where k not like '%|%'
                     union select v_cuenta);
  return jsonb_build_object('cuenta', v_cuenta, 'cuenta_nombre', v_nc, 'centro', v_centro, 'centro_nombre', v_ncc,
                            'saldos', v_saldos, 'total', v_total, 'filas', v_filas, 'nat', public.con_int_naturalezas(p_loc, v_codigos));
end;
$function$;

revoke execute on function public.con_int_lineas(bigint, date, date, text, text) from public, anon, authenticated;
grant execute on function public.con_integracion_movimientos(bigint, date, date, text, text) to authenticated;
revoke execute on function public.con_integracion_movimientos(bigint, date, date, text, text) from public, anon;

-- 4 ------------------------------------------------------------------------------------------------------------------------------------------
create or replace function public.con_integracion_cuenta(p_loc bigint, p_cuenta text, p_desde date, p_hasta date)
 returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_cuenta text := nullif(trim(p_cuenta), ''); v_saldos jsonb; v_filas jsonb; v_total integer; v_nombre text; v_codigos text[];
begin
  if not public.usuario_activo() then raise exception 'Usuario no autorizado.'; end if;
  if p_desde > p_hasta then raise exception 'La fecha inicial es posterior a la final.'; end if;
  if v_cuenta is not null then
    select k.nombre into v_nombre from public.cuentas k join public.catalogos_cuentas c on c.id = k.catalogo_id
     where c.localidad_id = p_loc and k.codigo = v_cuenta order by c.activo desc, c.version desc limit 1;
  end if;
  select coalesce(jsonb_object_agg(s.cuenta, s.saldo), '{}'::jsonb) into v_saldos from public.con_int_saldos(p_loc, p_desde, v_cuenta) s;
  -- Una fila por partida; sin cuenta elegida, una por partida y cuenta.
  with g as (
    select case when v_cuenta is null then l.cuenta else v_cuenta end as cuenta, min(l.cuenta_nombre) as cuenta_nombre,
           l.partida_id, l.anio, l.mes, l.siglas, l.numero, l.fecha, l.partida_desc, sum(l.debe) as debe, sum(l.haber) as haber
      from public.con_int_lineas(p_loc, p_desde, p_hasta, v_cuenta) l
     group by 1, l.partida_id, l.anio, l.mes, l.siglas, l.numero, l.fecha, l.partida_desc)
  select count(*)::integer,
         coalesce((select jsonb_agg(jsonb_build_object('c', z.cuenta, 'cn', z.cuenta_nombre, 'id', z.partida_id, 'anio', z.anio, 'mes', z.mes, 'tipo', z.siglas,
                    'numero', z.numero, 'fecha', z.fecha, 'descripcion', z.partida_desc, 'debe', z.debe, 'haber', z.haber)
                    order by z.cuenta, z.fecha, z.anio, z.mes, z.numero)
                   from (select * from g order by g.cuenta, g.fecha, g.anio, g.mes, g.numero limit 20000) z), '[]'::jsonb)
    into v_total, v_filas from g;
  v_codigos := array(select distinct x ->> 'c' from jsonb_array_elements(v_filas) x union select jsonb_object_keys(v_saldos) union select v_cuenta);
  return jsonb_build_object('cuenta', v_cuenta, 'nombre', v_nombre, 'saldos', v_saldos,
                            'saldo_inicial', (select coalesce(sum(value::numeric), 0) from jsonb_each_text(v_saldos)),
                            'total', v_total, 'filas', v_filas, 'nats', public.con_int_naturalezas(p_loc, v_codigos),
                            'nat', coalesce((public.con_int_naturalezas(p_loc, array[v_cuenta]) ->> v_cuenta)::integer, 1));
end;
$function$;

revoke execute on function public.con_integracion_cuenta(bigint, text, date, date) from public, anon;
grant execute on function public.con_integracion_cuenta(bigint, text, date, date) to authenticated;

-- 5 ------------------------------------------------------------------------------------------------------------------------------------------
create or replace function public.cli_cobrar(p_loc bigint, p_paciente bigint, p_cita bigint, p_consulta bigint, p_aseguradora bigint, p_lineas jsonb,
  p_forma text, p_referencia text default null, p_factura text default null, p_nit text default null, p_nombre text default null)
 returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_org bigint := (select organizacion_id from public.localidades where id = p_loc);
  ag public.hos_aseguradoras; e jsonb; sv public.cli_servicios; t public.cli_tarifas; pv public.cli_paquetes_vendidos;
  v_id bigint; v_cant numeric; v_precio numeric; v_total numeric; v_pac numeric; v_ase numeric; v_rec numeric; v_mov bigint; v_pid bigint; v_costo numeric;
  v_tpac numeric := 0; v_tase numeric := 0; v_tt numeric := 0; v_n integer := 0;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para cobrar.'; end if;
  if v_org is null then raise exception 'La localidad no existe.'; end if;
  if p_aseguradora is not null then select * into ag from public.hos_aseguradoras where id = p_aseguradora; end if;
  perform set_config('fin.clinica', 'si', true);
  insert into public.cli_cobros (organizacion_id, localidad_id, numero, paciente_id, cita_id, consulta_id, aseguradora_id, forma, referencia, factura, nit, nombre_factura, cajero)
  values (v_org, p_loc, 0, p_paciente, p_cita, p_consulta, p_aseguradora, coalesce(p_forma, 'EFECTIVO'), nullif(trim(p_referencia), ''), nullif(trim(p_factura), ''), nullif(trim(p_nit), ''), nullif(trim(p_nombre), ''), public.cli_quien())
  returning id into v_id;
  for e in select * from jsonb_array_elements(coalesce(p_lineas, '[]'::jsonb)) loop
    v_cant := coalesce((e->>'cantidad')::numeric, 1); sv := null; t := null; pv := null; v_rec := 0; v_mov := null;
    if e->>'servicio_id' is not null then select * into sv from public.cli_servicios where id = (e->>'servicio_id')::bigint; end if;
    v_precio := coalesce(nullif(e->>'precio', '')::numeric, sv.precio, 0);
    if p_aseguradora is not null and sv.id is not null then select * into t from public.cli_tarifas where aseguradora_id = p_aseguradora and servicio_id = sv.id; if t.id is not null then v_precio := t.precio; end if; end if;
    v_total := round(v_cant * v_precio, 2);
    if e->>'paquete_vendido_id' is not null then
      select * into pv from public.cli_paquetes_vendidos where id = (e->>'paquete_vendido_id')::bigint for update;
      if pv.estado <> 'ACTIVO' or pv.usadas >= pv.sesiones then raise exception 'El paquete % no tiene sesiones disponibles.', pv.numero; end if;
      if pv.vence is not null and pv.vence < current_date then raise exception 'El paquete % venció el %.', pv.numero, to_char(pv.vence, 'DD/MM/YYYY'); end if;
      v_rec := case when pv.usadas + 1 = pv.sesiones then pv.monto - pv.reconocido else round(pv.monto / pv.sesiones, 2) end;
      update public.cli_paquetes_vendidos set usadas = usadas + 1, reconocido = reconocido + v_rec, estado = case when usadas + 1 >= sesiones then 'AGOTADO' else estado end where id = pv.id;
      v_total := 0; v_pac := 0; v_ase := 0;
    elsif p_aseguradora is not null then
      v_pac := least(v_total, case when t.id is not null then t.copago * v_cant else round(v_total * coalesce(ag.coaseguro_pct, 0) / 100, 2) end);
      v_ase := v_total - v_pac;
    else v_pac := v_total; v_ase := 0; end if;
    v_pid := coalesce(nullif(e->>'producto_id', '')::bigint, case when sv.tipo = 'INSUMO' or coalesce(sv.cantidad_insumo, 0) > 0 then sv.producto_id end);
    if v_pid is not null and nullif(e->>'bodega_id', '') is not null then
      select precio_costo into v_costo from public.productos where id = v_pid;
      insert into public.inventario_movimientos (organizacion_id, localidad_id, producto_id, bodega_id, fecha, cantidad, costo_unitario, origen, lote, usuario, documento_fisico, observaciones)
      values (v_org, p_loc, v_pid, (e->>'bodega_id')::bigint, (now() at time zone 'America/Guatemala')::date, -(case when sv.tipo = 'INSUMO' or sv.id is null then v_cant else v_cant * sv.cantidad_insumo end), coalesce(v_costo, 0), 'DESPACHO', coalesce(e->>'lote', ''), public.cli_quien(), 'COBRO CLÍNICA ' || v_id, 'Insumo de consulta')
      returning id into v_mov;
    end if;
    insert into public.cli_cobro_lineas (cobro_id, servicio_id, tipo, descripcion, medico_id, cantidad, precio, total, parte_paciente, parte_aseguradora, paquete_vendido_id, reconocido, producto_id, movimiento_id)
    values (v_id, sv.id, coalesce(sv.tipo, e->>'tipo', 'OTRO'), coalesce(nullif(e->>'descripcion', ''), sv.nombre, 'SERVICIO'), nullif(e->>'medico_id', '')::bigint, v_cant, v_precio, v_total, v_pac, v_ase, pv.id, v_rec, v_pid, v_mov);
    v_tt := v_tt + v_total; v_tpac := v_tpac + v_pac; v_tase := v_tase + v_ase; v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Agrega al menos un servicio.'; end if;
  update public.cli_cobros set total = v_tt, parte_paciente = v_tpac, parte_aseguradora = v_tase, forma = case when v_tpac = 0 then 'SIN COBRO' else forma end where id = v_id;
  perform set_config('fin.clinica', '', true);
  return jsonb_build_object('id', v_id, 'numero', (select numero from public.cli_cobros where id = v_id), 'total', v_tt, 'paciente', v_tpac, 'aseguradora', v_tase);
end;
$$;
revoke execute on function public.cli_cobrar(bigint, bigint, bigint, bigint, bigint, jsonb, text, text, text, text, text) from public, anon;
grant execute on function public.cli_cobrar(bigint, bigint, bigint, bigint, bigint, jsonb, text, text, text, text, text) to authenticated;

notify pgrst, 'reload schema';
select 'Funciones pendientes de scripts anteriores: listas.' as resultado;
