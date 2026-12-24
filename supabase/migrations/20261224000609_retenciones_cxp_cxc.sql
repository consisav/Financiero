-- 609 · Retenciones aplicadas a cuentas por pagar y cuentas por cobrar.
--   Compras: la retención registrada en la factura o cargada en Integraciones SAT · Retenciones del período rebaja el pendiente de
--     la compra y aparece como abono «RETENCIÓN» en el estado de cuenta del proveedor, la antigüedad y los pagos por generar.
--   Ventas: la constancia de retención recibida se registra como pago «RETENCIÓN» de su factura: rebaja su saldo, el estado de
--     cuenta del cliente y la antigüedad.
--   · Al cargar una constancia se busca su factura (autorización o serie, número y NIT). Si no la encuentra, se elige en la pantalla.
--   · No se rebaja dos veces: si la factura ya tenía registrada la misma retención, vale la constancia; y nunca se rebaja más que
--     lo que queda por pagar (las facturas ya pagadas completas no cambian).
--   · Al revertir la carga o quitar la aplicación, el saldo vuelve a como estaba.
-- Al final aplica las constancias ya cargadas y muestra el resultado por empresa. Se puede ejecutar más de una vez.
set lock_timeout = '20s';

-- Parte 1 · A qué facturas se aplica cada constancia
create table if not exists public.sat_retencion_documentos (
  id bigint generated always as identity primary key,
  localidad_id bigint not null references public.localidades (id),
  retencion_id bigint not null references public.sat_retenciones_cargadas (id) on delete cascade,
  compra_id bigint references public.compras (id) on delete cascade,
  factura_id bigint references public.facturas_venta (id) on delete cascade,
  monto numeric(18, 2) not null check (monto > 0),
  origen text not null default 'AUTOMÁTICA' check (origen in ('AUTOMÁTICA', 'MANUAL')),
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  check ((compra_id is null) <> (factura_id is null))
);
comment on table public.sat_retencion_documentos is 'Facturas de compra o de venta a las que se aplica cada constancia de retención cargada (monto en quetzales).';
create unique index if not exists sat_retencion_documentos_compra on public.sat_retencion_documentos (compra_id, retencion_id) where compra_id is not null;
create unique index if not exists sat_retencion_documentos_factura on public.sat_retencion_documentos (factura_id, retencion_id) where factura_id is not null;
create index if not exists sat_retencion_documentos_retencion on public.sat_retencion_documentos (retencion_id);
create index if not exists sat_retencion_documentos_localidad on public.sat_retencion_documentos (localidad_id);
drop trigger if exists sat_retencion_documentos_auditar on public.sat_retencion_documentos;
create trigger sat_retencion_documentos_auditar before insert or update on public.sat_retencion_documentos for each row execute function public.auditar();
alter table public.sat_retencion_documentos enable row level security;
drop policy if exists "sat_retencion_documentos: leer" on public.sat_retencion_documentos;
create policy "sat_retencion_documentos: leer" on public.sat_retencion_documentos for select to authenticated using (public.usuario_activo());
revoke all on public.sat_retencion_documentos from anon, authenticated;
grant select on public.sat_retencion_documentos to authenticated;

-- Parte 2 · Pago «RETENCIÓN» en las facturas de venta
alter table public.factura_venta_pagos add column if not exists retencion_doc_id bigint references public.sat_retencion_documentos (id) on delete cascade;
comment on column public.factura_venta_pagos.retencion_doc_id is 'Constancia de retención que rebaja la factura (script 609); se maneja en Integraciones SAT · Retenciones del período.';
create unique index if not exists factura_venta_pagos_retencion_doc on public.factura_venta_pagos (retencion_doc_id) where retencion_doc_id is not null;
alter table public.factura_venta_pagos drop constraint if exists factura_venta_pagos_forma_check;
alter table public.factura_venta_pagos add constraint factura_venta_pagos_forma_check
  check (forma in ('EFECTIVO', 'CHEQUE', 'DEPÓSITO', 'TRANSFERENCIA', 'TARJETA', 'NOTA DE CRÉDITO', 'RETENCIÓN'));

-- La pantalla de la factura borra y vuelve a grabar sus pagos: los de retención no se tocan desde ahí.
create or replace function public.proteger_pago_retencion() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if current_setting('fin.retencion', true) = 'si' then return coalesce(new, old); end if;
  if tg_op = 'INSERT' then
    if new.forma = 'RETENCIÓN' then return null; end if;
    return new;
  end if;
  if old.retencion_doc_id is null then return coalesce(new, old); end if;
  -- Si se borró la constancia o la factura, el pago se va con ella.
  if tg_op = 'DELETE' and (not exists (select 1 from public.sat_retencion_documentos d where d.id = old.retencion_doc_id)
                           or not exists (select 1 from public.facturas_venta f where f.id = old.factura_id)) then return old; end if;
  return null;
end; $$;
drop trigger if exists factura_venta_pagos_retencion on public.factura_venta_pagos;
create trigger factura_venta_pagos_retencion before insert or update or delete on public.factura_venta_pagos for each row execute function public.proteger_pago_retencion();

-- Parte 3 · Saldo de las compras con la retención rebajada
--   retencion_total: lo retenido (la constancia, si está cargada; si no, lo registrado en la factura), en la moneda de la compra.
--   retenido: lo que efectivamente rebaja (no más que lo que queda por pagar).
create or replace view public.compras_saldo with (security_invoker = true) as
SELECT c.id,
    c.organizacion_id,
    c.localidad_id,
    c.numero,
    c.tipo_documento,
    c.serie,
    c.documento,
    c.fecha_documento,
    c.fecha_ingreso,
    c.fecha_vencimiento,
    c.tipo_tercero,
    c.proveedor_codigo,
    c.proveedor_nombre,
    c.nit,
    c.beneficiario,
    c.transaccion_id,
    c.descripcion,
    c.moneda_id,
    c.tipo_cambio,
    c.valor_total,
    c.bonificaciones,
    c.notas_credito,
    c.descuentos_nd,
    c.forma_pago,
    c.cuenta_bancaria_id,
    c.banco_destino_id,
    c.cuenta_destino,
    c.cuenta_pagar_id,
    c.estado,
    c.anulado_por,
    c.anulado_en,
    c.motivo_anulacion,
    c.partida_id,
    c.usuario,
    c.creado_por,
    c.creado_por_nombre,
    c.creado_en,
    c.modificado_por,
    c.modificado_por_nombre,
    c.modificado_en,
    c.proveedor_id,
    c.tipo_dte,
    c.mes_presentacion,
    c.anio_presentacion,
    c.pago_inmediato,
    c.dias_credito,
    c.contrasena,
    c.contrasena_fecha,
    c.factura_original,
    c.regimen_isr_id,
    c.clasificacion,
    c.tipo_operacion,
    c.rubro_id,
    c.bodega_id,
    c.galones_super,
    c.galones_regular,
    c.galones_diesel,
    c.idp,
    c.exento,
    c.no_deducible,
    c.iva_especial,
    c.isr_especial,
    c.aplica_inguat,
    c.inguat,
    c.turismo_itp,
    c.iva_importacion,
    c.dai,
    c.valor_cuenta_ajena,
    c.retencion,
    c.retencion_formulario,
    c.retencion_valor,
    c.retencion_fecha,
    c.iva,
    c.base,
    c.compra_inventario,
    c.orden_compra,
    c.tipo_documento_id,
    c.clasificacion_id,
    c.contrasena_id,
    c.valor_total - c.bonificaciones - c.notas_credito - c.descuentos_nd - COALESCE(n.ajuste, 0::numeric) AS neto,
    COALESCE(p.pagado, 0::numeric) AS pagado,
    c.valor_total - c.bonificaciones - c.notas_credito - c.descuentos_nd - COALESCE(n.ajuste, 0::numeric) - COALESCE(p.pagado, 0::numeric)
      - CASE WHEN c.estado = 'ACTIVA' THEN LEAST(t.total, GREATEST(c.valor_total - c.bonificaciones - c.notas_credito - c.descuentos_nd - COALESCE(n.ajuste, 0::numeric) - COALESCE(p.pagado, 0::numeric), 0::numeric)) ELSE 0::numeric END AS pendiente,
    COALESCE(p.pagos, 0::bigint) AS pagos,
    p.ultimo_pago,
    t.total AS retencion_total,
    CASE WHEN c.estado = 'ACTIVA' THEN LEAST(t.total, GREATEST(c.valor_total - c.bonificaciones - c.notas_credito - c.descuentos_nd - COALESCE(n.ajuste, 0::numeric) - COALESCE(p.pagado, 0::numeric), 0::numeric)) ELSE 0::numeric END AS retenido,
    t.fecha AS retencion_abono_fecha,
    t.documento AS retencion_abono_documento
   FROM public.compras c
     LEFT JOIN LATERAL ( SELECT sum(x.valor) AS pagado,
            count(*) AS pagos,
            string_agg(x.txt, ', '::text ORDER BY x.fecha, x.orden) AS ultimo_pago
           FROM ( SELECT d.abono_compra AS valor,
                    m.fecha,
                    m.id AS orden,
                        CASE
                            WHEN m.tipo = 'CHEQUE'::text THEN 'CH '::text
                            ELSE 'TRF '::text
                        END || COALESCE(m.numero_documento, m.folio::text) AS txt
                   FROM public.movimiento_documentos d
                     JOIN public.movimientos_bancarios m ON m.id = d.movimiento_id AND m.estado = 'ACTIVO'::text
                  WHERE d.compra_id = c.id
                UNION ALL
                 SELECT rd.valor,
                    r.fecha_final,
                    r.id,
                    'ANT '::text || r.numero
                   FROM public.regularizacion_documentos rd
                     JOIN public.regularizaciones_anticipo r ON r.id = rd.regularizacion_id AND r.estado = 'OPERADA'::text
                  WHERE rd.compra_id = c.id
                UNION ALL
                 SELECT lq.abono_aplicado,
                    lq.fecha::date AS fecha,
                    lq.id,
                    'LIQ '::text || COALESCE('CH '::text || lq.numero_cheque, 'NOTA '::text || lq.nota::text, lq.documento::text)
                   FROM public.compra_liquidaciones lq
                  WHERE lq.compra_id = c.id AND lq.aplica_saldo AND lq.abono_aplicado > 0::numeric) x) p ON true
     LEFT JOIN LATERAL ( SELECT sum(
                CASE
                    WHEN nc.tipo = 'NOTA DE CRÉDITO'::text THEN nc.valor
                    ELSE - nc.valor
                END) AS ajuste
           FROM public.notas_compra nc
          WHERE nc.compra_id = c.id AND nc.estado = 'OPERADA'::text) n ON true
     LEFT JOIN LATERAL ( SELECT round(COALESCE(k.isr / y.tc, y.isr) + COALESCE(k.iva / y.tc, y.iva), 2) AS total,
            GREATEST(COALESCE(k.fecha, c.retencion_fecha, c.fecha_documento), c.fecha_documento) AS fecha,
            COALESCE(k.documento, NULLIF(concat_ws(' '::text, CASE WHEN y.isr > 0::numeric THEN 'ISR'::text END, CASE WHEN y.iva > 0::numeric THEN 'IVA'::text END, c.retencion_formulario), ''::text)) AS documento
           FROM ( SELECT CASE WHEN c.retencion THEN COALESCE(c.retencion_valor, 0::numeric) ELSE 0::numeric END AS isr,
                    COALESCE(c.retencion_iva, 0::numeric) AS iva,
                    CASE WHEN (SELECT mo.iso FROM public.monedas mo WHERE mo.id = c.moneda_id) = 'GTQ'::text THEN 1::numeric ELSE COALESCE(NULLIF(c.tipo_cambio, 0::numeric), 1::numeric) END AS tc) y
             CROSS JOIN ( SELECT sum(rd.monto) FILTER (WHERE rc.tipo = 'ISR'::text) AS isr,
                    sum(rd.monto) FILTER (WHERE rc.tipo = 'IVA'::text) AS iva,
                    max(COALESCE(rc.fecha, (rc.periodo + '1 mon -1 days'::interval)::date)) AS fecha,
                    string_agg(concat_ws(' '::text, rc.tipo, rc.constancia), ', '::text ORDER BY rc.fecha, rc.id) AS documento
                   FROM public.sat_retencion_documentos rd
                     JOIN public.sat_retenciones_cargadas rc ON rc.id = rd.retencion_id
                  WHERE rd.compra_id = c.id) k) t ON true;

create or replace view public.compra_abonos with (security_invoker = true) as
SELECT d.compra_id,
    m.fecha,
    d.abono_compra AS valor,
        CASE
            WHEN m.tipo = 'CHEQUE'::text THEN 'CHEQUE'::text
            ELSE 'TRANSFERENCIA'::text
        END AS origen,
    COALESCE(m.numero_documento, m.folio::text) AS documento,
    m.id AS movimiento_id,
    NULL::bigint AS regularizacion_id,
    NULL::bigint AS liquidacion_id
   FROM public.movimiento_documentos d
     JOIN public.movimientos_bancarios m ON m.id = d.movimiento_id AND m.estado = 'ACTIVO'::text
  WHERE d.compra_id IS NOT NULL AND d.abono_compra > 0::numeric
UNION ALL
 SELECT rd.compra_id,
    r.fecha_final AS fecha,
    rd.valor,
    'ANTICIPO'::text AS origen,
    'REG. '::text || r.numero AS documento,
    NULL::bigint AS movimiento_id,
    r.id AS regularizacion_id,
    NULL::bigint AS liquidacion_id
   FROM public.regularizacion_documentos rd
     JOIN public.regularizaciones_anticipo r ON r.id = rd.regularizacion_id AND r.estado = 'OPERADA'::text
UNION ALL
 SELECT lq.compra_id,
    lq.fecha::date AS fecha,
    lq.abono_aplicado AS valor,
    'LIQUIDACIÓN ANTERIOR'::text AS origen,
    COALESCE('CH '::text || lq.numero_cheque, 'NOTA '::text || lq.nota::text, 'DOCTO. '::text || lq.documento::text) AS documento,
    NULL::bigint AS movimiento_id,
    NULL::bigint AS regularizacion_id,
    lq.id AS liquidacion_id
   FROM public.compra_liquidaciones lq
  WHERE lq.aplica_saldo AND lq.abono_aplicado > 0::numeric
UNION ALL
 SELECT s.id AS compra_id,
    s.retencion_abono_fecha AS fecha,
    s.retenido::numeric(18,2) AS valor,
    'RETENCIÓN'::text AS origen,
    s.retencion_abono_documento AS documento,
    NULL::bigint AS movimiento_id,
    NULL::bigint AS regularizacion_id,
    NULL::bigint AS liquidacion_id
   FROM public.compras_saldo s
  WHERE s.retenido > 0::numeric;
grant select on public.compras_saldo, public.compra_abonos to authenticated;

-- Parte 4 · Aplicar y quitar
create or replace function public.retencion_aplicar_interna(p_retencion bigint, p_docs jsonb default null) returns integer
language plpgsql security definer set search_path to '' as $$
declare
  r public.sat_retenciones_cargadas; d record; f public.facturas_venta; v_compra boolean; v_ids bigint[]; v_id bigint; v_n integer := 0; v_doc bigint;
  v_nit text; v_num text; v_ser text; v_aut text; v_docs jsonb := '[]'::jsonb; v_tc numeric; v_ya numeric; v_tot numeric; v_otros numeric; v_val numeric; v_fin date;
begin
  select * into r from public.sat_retenciones_cargadas where id = p_retencion for update;
  if r.id is null then raise exception 'La constancia de retención no existe.'; end if;
  v_compra := r.sentido = 'COMPRAS';
  v_nit := upper(regexp_replace(coalesce(r.nit, ''), '[^0-9A-Za-z]', '', 'g'));
  if p_docs is not null then
    for d in select (x ->> 'id')::bigint as id, round((x ->> 'monto')::numeric, 2) as monto from jsonb_array_elements(p_docs) x loop
      if v_compra and not exists (select 1 from public.compras c where c.id = d.id and c.localidad_id = r.localidad_id and c.estado = 'ACTIVA')
         or not v_compra and not exists (select 1 from public.facturas_venta v where v.id = d.id and v.localidad_id = r.localidad_id and v.estado <> 'ANULADA') then
        raise exception 'Una de las facturas elegidas no es de la empresa o está anulada.';
      end if;
      if coalesce(d.monto, 0) <= 0 then raise exception 'Escribe el monto que se aplica a cada factura.'; end if;
    end loop;
    if (select sum(round((x ->> 'monto')::numeric, 2)) from jsonb_array_elements(p_docs) x) > r.monto + 0.005 then
      raise exception 'Lo aplicado pasa del monto de la constancia (%).', to_char(r.monto, 'FM999,999,999,990.00');
    end if;
    v_docs := p_docs;
  else
    -- Una factura por renglón del detalle, o la factura de la constancia.
    for d in
      select x ->> 'serie' as serie, x ->> 'numero' as numero, null::text as aut, round((x ->> 'monto')::numeric, 2) as monto, x ->> 'doc' as doc
        from jsonb_array_elements(case when jsonb_typeof(to_jsonb(r) -> 'detalle') = 'array' then to_jsonb(r) -> 'detalle' else '[]'::jsonb end) x
        where jsonb_array_length(case when jsonb_typeof(to_jsonb(r) -> 'detalle') = 'array' then to_jsonb(r) -> 'detalle' else '[]'::jsonb end) > 1
      union all
      select r.serie, r.numero, r.autorizacion, r.monto, null
        where jsonb_array_length(case when jsonb_typeof(to_jsonb(r) -> 'detalle') = 'array' then to_jsonb(r) -> 'detalle' else '[]'::jsonb end) <= 1
    loop
      -- Las liquidaciones de tarjeta no son facturas.
      continue when coalesce(d.monto, 0) <= 0 or d.doc = 'LIQUIDACION';
      v_num := ltrim(regexp_replace(coalesce(d.numero, ''), '[^0-9]', '', 'g'), '0');
      v_ser := upper(regexp_replace(coalesce(d.serie, ''), '[^0-9A-Za-z]', '', 'g'));
      v_aut := upper(regexp_replace(coalesce(d.aut, ''), '[^0-9A-Za-z]', '', 'g'));
      v_ids := null;
      if v_compra then
        if d.doc is null and r.compra_id is not null then
          select array_agg(c.id) into v_ids from public.compras c where c.id = r.compra_id and c.localidad_id = r.localidad_id and c.estado = 'ACTIVA';
        end if;
        if v_ids is null and v_num <> '' then
          select array_agg(c.id) into v_ids from public.compras c
            where c.localidad_id = r.localidad_id and c.estado = 'ACTIVA' and ltrim(regexp_replace(coalesce(c.documento, ''), '[^0-9]', '', 'g'), '0') = v_num
              and v_nit <> '' and upper(regexp_replace(coalesce(c.nit, ''), '[^0-9A-Za-z]', '', 'g')) = v_nit;
          if cardinality(v_ids) > 1 then
            select array_agg(c.id) into v_ids from public.compras c where c.id = any (v_ids) and upper(regexp_replace(coalesce(c.serie, ''), '[^0-9A-Za-z]', '', 'g')) = v_ser;
          end if;
        end if;
      else
        if length(v_aut) >= 30 then
          select array_agg(v.id) into v_ids from public.facturas_venta v
            where v.localidad_id = r.localidad_id and v.estado <> 'ANULADA' and upper(regexp_replace(coalesce(v.autorizacion, ''), '[^0-9A-Za-z]', '', 'g')) = v_aut;
        end if;
        if v_ids is null and v_num <> '' then
          select array_agg(v.id) into v_ids from public.facturas_venta v
            where v.localidad_id = r.localidad_id and v.estado <> 'ANULADA' and ltrim(regexp_replace(coalesce(v.numero_dte, ''), '[^0-9]', '', 'g'), '0') = v_num
              and v_nit <> '' and upper(regexp_replace(coalesce(v.nit, ''), '[^0-9A-Za-z]', '', 'g')) = v_nit;
          if cardinality(v_ids) > 1 then
            select array_agg(v.id) into v_ids from public.facturas_venta v where v.id = any (v_ids) and upper(regexp_replace(coalesce(v.serie, ''), '[^0-9A-Za-z]', '', 'g')) = v_ser;
          end if;
        end if;
      end if;
      if cardinality(v_ids) = 1 then v_docs := v_docs || jsonb_build_object('id', v_ids[1], 'monto', d.monto); end if;
    end loop;
  end if;

  perform set_config('fin.retencion', 'si', true);
  -- Se reemplaza lo aplicado antes. La búsqueda automática sin resultado no borra lo que ya se había elegido.
  if p_docs is not null or jsonb_array_length(v_docs) > 0 then
    delete from public.sat_retencion_documentos where retencion_id = r.id;
  end if;
  v_fin := coalesce(r.fecha, (r.periodo + interval '1 month - 1 day')::date);
  for d in select (x ->> 'id')::bigint as id, sum(round((x ->> 'monto')::numeric, 2)) as monto from jsonb_array_elements(v_docs) x group by 1 order by 1 loop
    insert into public.sat_retencion_documentos (localidad_id, retencion_id, compra_id, factura_id, monto, origen)
      values (r.localidad_id, r.id, case when v_compra then d.id end, case when not v_compra then d.id end, d.monto, case when p_docs is null then 'AUTOMÁTICA' else 'MANUAL' end)
      returning id into v_doc;
    v_n := v_n + 1;
    if not v_compra then
      select * into f from public.facturas_venta where id = d.id for update;
      v_tc := case when (select iso from public.monedas where id = f.moneda_id) = 'GTQ' then 1 else coalesce(nullif(f.tipo_cambio, 0), 1) end;
      -- Lo que ya rebajó esta misma retención: en la propia factura o con un recibo de retención.
      select (case when r.tipo = 'IVA' then coalesce(f.monto_retencion_iva, 0) else coalesce(f.monto_retencion_isr, 0) end)
             + coalesce((select sum(p.valor) from public.factura_venta_pagos p join public.recibos_venta q on q.id = p.recibo_id
                         where p.factura_id = f.id and q.clase = 'RETENCIÓN' and q.estado <> 'ANULADO' and coalesce(q.tipo_retencion, 'IVA') = r.tipo), 0) into v_ya;
      select coalesce(sum(round(x.monto / v_tc, 2)), 0), coalesce(sum(p.valor), 0) into v_tot, v_otros
        from public.sat_retencion_documentos x join public.sat_retenciones_cargadas s on s.id = x.retencion_id and s.tipo = r.tipo
        left join public.factura_venta_pagos p on p.retencion_doc_id = x.id where x.factura_id = f.id;
      v_val := least(round(d.monto / v_tc, 2), v_tot - v_ya - v_otros, f.saldo);
      if v_val > 0 then
        insert into public.factura_venta_pagos (factura_id, fecha, forma, documento, valor, usuario, retencion_doc_id)
          values (f.id, greatest(v_fin, (f.fecha_emision at time zone 'America/Guatemala')::date), 'RETENCIÓN', concat_ws(' ', r.tipo, r.constancia), v_val, 'RETENCIONES', v_doc);
      end if;
    end if;
  end loop;
  perform set_config('fin.retencion', '', true);
  return v_n;
end; $$;
revoke all on function public.retencion_aplicar_interna(bigint, jsonb) from public, anon, authenticated;

-- p_docs nulo: vuelve a buscar la factura. Con p_docs [{id, monto en Q}]: las facturas elegidas.
create or replace function public.retencion_aplicar(p_retencion bigint, p_docs jsonb default null) returns integer
language plpgsql security definer set search_path to '' as $$
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede aplicar retenciones.'; end if;
  if p_docs is not null and (jsonb_typeof(p_docs) <> 'array' or jsonb_array_length(p_docs) = 0) then raise exception 'Elige la factura a la que se aplica la retención.'; end if;
  return public.retencion_aplicar_interna(p_retencion, p_docs);
end; $$;
create or replace function public.retencion_quitar(p_retencion bigint) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede quitar la aplicación de una retención.'; end if;
  delete from public.sat_retencion_documentos where retencion_id = p_retencion;
end; $$;
revoke all on function public.retencion_aplicar(bigint, jsonb), public.retencion_quitar(bigint) from public, anon;
grant execute on function public.retencion_aplicar(bigint, jsonb), public.retencion_quitar(bigint) to authenticated;

-- Al cargar la constancia se aplica sola; si algo falla, la carga no se detiene y queda por aplicar.
create or replace function public.retencion_al_cargar() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  begin
    perform public.retencion_aplicar_interna(new.id);
  exception when others then
    raise warning 'Retención % sin aplicar: %', new.id, sqlerrm;
  end;
  return null;
end; $$;
drop trigger if exists sat_retenciones_cargadas_aplicar on public.sat_retenciones_cargadas;
create trigger sat_retenciones_cargadas_aplicar after insert on public.sat_retenciones_cargadas for each row execute function public.retencion_al_cargar();

-- Parte 5 · Constancias que ya estaban cargadas
do $$
declare x record;
begin
  for x in select s.id from public.sat_retenciones_cargadas s where not exists (select 1 from public.sat_retencion_documentos d where d.retencion_id = s.id) order by s.fecha nulls last, s.id loop
    begin perform public.retencion_aplicar_interna(x.id); exception when others then raise warning 'Retención % sin aplicar: %', x.id, sqlerrm; end;
  end loop;
end $$;

notify pgrst, 'reload schema';

-- Resultado: lo rebajado por empresa
select l.codigo || ' · ' || l.nombre_comercial as empresa,
       coalesce(c.n, 0) as compras_rebajadas, coalesce(c.q, 0) as rebajado_cxp,
       coalesce(v.n, 0) as facturas_rebajadas, coalesce(v.q, 0) as rebajado_cxc,
       (select count(*) from public.sat_retenciones_cargadas s where s.localidad_id = l.id and not exists (select 1 from public.sat_retencion_documentos d where d.retencion_id = s.id)) as constancias_sin_factura
from public.localidades l
left join (select localidad_id, count(*) n, sum(retenido) q from public.compras_saldo where retenido > 0 group by 1) c on c.localidad_id = l.id
left join (select f.localidad_id, count(distinct f.id) n, sum(p.valor) q from public.factura_venta_pagos p join public.facturas_venta f on f.id = p.factura_id where p.retencion_doc_id is not null group by 1) v on v.localidad_id = l.id
where c.n > 0 or v.n > 0 or exists (select 1 from public.sat_retenciones_cargadas s where s.localidad_id = l.id)
order by l.codigo;
