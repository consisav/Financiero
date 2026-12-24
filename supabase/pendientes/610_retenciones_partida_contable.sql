-- 610 · Partida contable de las constancias de retención aplicadas (requiere el script 609).
--   Compras: DEBE la cuenta por pagar de cada compra · HABER retenciones por pagar (ISR / IVA).
--   Ventas:  DEBE retenciones por acreditar (ISR / IVA) · HABER la cuenta por cobrar de cada factura.
--   · Se genera desde Integraciones SAT · Retenciones del período («Contabilizar»), después de revisarla.
--   · Lo que la compra o la factura ya tiene contabilizado como retención no se vuelve a contabilizar.
--   · Una retención contabilizada no se puede quitar, cambiar ni revertir hasta anular su partida.
-- No genera ninguna partida al ejecutarse. Se puede ejecutar más de una vez.
set lock_timeout = '20s';

do $$ begin
  if to_regclass('public.sat_retencion_documentos') is null then raise exception 'Primero ejecuta el script 609.'; end if;
end $$;

-- Parte 1 · Partida de cada retención aplicada
alter table public.sat_retencion_documentos add column if not exists partida_id bigint references public.partidas (id) on delete set null;
comment on column public.sat_retencion_documentos.partida_id is 'Partida que contabilizó la retención (script 610). Si la partida está anulada, la retención queda pendiente de contabilizar.';
create index if not exists sat_retencion_documentos_partida on public.sat_retencion_documentos (partida_id) where partida_id is not null;

create or replace function public.retencion_doc_contabilizada() returns trigger language plpgsql security definer set search_path to '' as $$
declare p public.partidas;
begin
  select * into p from public.partidas where id = old.partida_id and estado <> 'ANULADA';
  if p.id is not null then
    raise exception 'La retención ya está contabilizada en la partida %-% de %: anula primero esa partida.', p.mes, p.numero, p.anio;
  end if;
  return old;
end; $$;
drop trigger if exists sat_retencion_documentos_contabilizada on public.sat_retencion_documentos;
create trigger sat_retencion_documentos_contabilizada before delete on public.sat_retencion_documentos
  for each row when (old.partida_id is not null) execute function public.retencion_doc_contabilizada();

-- Parte 2 · Retenciones aplicadas de un período, con su cuenta y su estado contable (uso interno)
create or replace function public.retenciones_contables_int(p_loc bigint, p_anio integer, p_mes integer)
returns table (doc_id bigint, retencion_id bigint, sentido text, tipo text, constancia text, nombre text, documento text, monto numeric,
               cuenta_codigo text, cuenta_nombre text, estado text, partida_id bigint, partida text)
language sql stable security definer set search_path to '' as $$
  with d as (
    select x.id, x.retencion_id, x.compra_id, x.factura_id, x.partida_id, s.sentido, s.tipo, s.constancia, s.nombre, x.monto as aplicado,
           case when s.tipo = 'ISR' then 'IVA' else 'ISR' end as otro
    from public.sat_retencion_documentos x join public.sat_retenciones_cargadas s on s.id = x.retencion_id
    where s.localidad_id = p_loc and s.periodo = make_date(p_anio, p_mes, 1)
  ), m as (
    -- Compras: la parte que de verdad rebajó la cuenta por pagar
    select d.*, concat_ws('-', nullif(c.serie, ''), coalesce(nullif(c.documento, ''), 'Compra ' || c.numero)) as doc,
           round(d.aplicado * least(1, coalesce(c.retenido / nullif(c.retencion_total, 0), 0)), 2) as valor,
           c.cuenta_pagar_id as cuenta_doc
    from d join public.compras_saldo c on c.id = d.compra_id
    union all
    -- Ventas: el pago «RETENCIÓN» de la factura
    select d.*, concat_ws('-', nullif(f.serie, ''), coalesce(nullif(f.numero_dte, ''), 'Interna ' || f.numero)),
           coalesce(case when abs(p.valor - round(d.aplicado / t.tc, 2)) < 0.005 then d.aplicado else round(p.valor * t.tc, 2) end, 0), null
    from d join public.facturas_venta f on f.id = d.factura_id
    cross join lateral (select case when (select iso from public.monedas where id = f.moneda_id) = 'GTQ' then 1 else coalesce(nullif(f.tipo_cambio, 0), 1) end as tc) t
    left join public.factura_venta_pagos p on p.retencion_doc_id = d.id
  ), l as (
    select m.id as doc, k.codigo, k.nombre as cuenta, case when m.sentido = 'COMPRAS' then z.haber else z.debe end as v
    from m cross join lateral (
      select cl.cuenta_id, coalesce(cl.debe, 0) as debe, coalesce(cl.haber, 0) as haber from public.compra_lineas cl where cl.compra_id = m.compra_id
      union all select fl.cuenta_id, coalesce(fl.debe, 0), coalesce(fl.haber, 0) from public.factura_venta_contable fl where fl.factura_id = m.factura_id) z
    left join public.cuentas k on k.id = z.cuenta_id
    where case when m.sentido = 'COMPRAS' then z.haber else z.debe end > 0
  ), e as (
    select m.*,
      exists (select 1 from l where l.doc = m.id) as con_detalle,
      -- Ya está en el detalle: una línea por el mismo monto (además de la del proveedor o cliente) o una cuenta de retenciones de ese impuesto
      exists (select 1 from l where l.doc = m.id
              and ((abs(l.v - m.aplicado) <= 0.05 and (select count(*) from l y where y.doc = m.id) > 1)
                or (l.cuenta ~* 'reten' and not (l.cuenta ~* m.otro and l.cuenta !~* m.tipo)))) as en_detalle,
      (select l.codigo from l where l.doc = m.id and l.codigo is not null and l.cuenta !~* '(reten|impuesto|\mi\.?s\.?r\M|\miva\M|caja|banco|efectivo)' order by l.v desc limit 1) as cta
    from m
  )
  select e.id, e.retencion_id, e.sentido, e.tipo, e.constancia, e.nombre, e.doc, e.valor, k.codigo,
         (select c.nombre from public.cuentas c join public.catalogos_cuentas g on g.id = c.catalogo_id where g.localidad_id = p_loc and c.codigo = k.codigo order by g.activo desc, g.version desc limit 1),
         case when p.id is not null then 'CONTABILIZADA' when e.en_detalle then 'EN DOCUMENTO' when e.valor <= 0 then 'SIN SALDO'
              when not e.con_detalle then 'SIN DETALLE' else 'PENDIENTE' end,
         p.id, p.mes || '-' || p.numero || ' de ' || p.anio
  from e
  left join public.partidas p on p.id = e.partida_id and p.estado <> 'ANULADA'
  cross join lateral (select coalesce(e.cta, (select c.codigo from public.cuentas c where c.id = e.cuenta_doc),
                                      (select g.codigo from (select public.con_cuenta_clave(p_loc, case when e.sentido = 'COMPRAS' then 'CXP' else 'CXC' end) as codigo) g
                                         where not exists (select 1 from public.cuentas h join public.cuentas y on y.id = h.cuenta_mayor_id join public.catalogos_cuentas w on w.id = y.catalogo_id
                                                           where w.localidad_id = p_loc and y.codigo = g.codigo))) as codigo) k
  order by e.sentido, e.tipo, e.id;
$$;
revoke all on function public.retenciones_contables_int(bigint, integer, integer) from public, anon, authenticated;

create or replace function public.retenciones_contables(p_loc bigint, p_anio integer, p_mes integer)
returns table (doc_id bigint, retencion_id bigint, sentido text, tipo text, constancia text, nombre text, documento text, monto numeric,
               cuenta_codigo text, cuenta_nombre text, estado text, partida_id bigint, partida text)
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede contabilizar retenciones.'; end if;
  return query select * from public.retenciones_contables_int(p_loc, p_anio, p_mes);
end; $$;

-- Parte 3 · Generar: una partida de compras y otra de ventas.
--   p_docs: retenciones elegidas [doc_id]. p_cuentas: {"COMPRAS|ISR": "código", "COMPRAS|IVA": …, "VENTAS|ISR": …, "VENTAS|IVA": …}; quedan guardadas en Cuentas de integración.
--     "COMPRAS|CTA" y "VENTAS|CTA": cuenta por pagar o por cobrar de los documentos que no tienen la suya.
create or replace function public.retenciones_contabilizar(p_loc bigint, p_anio integer, p_mes integer, p_docs bigint[], p_cuentas jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_sent text; v_filas jsonb; v_lineas jsonb; v_id bigint; v_res jsonb := '[]'::jsonb; p public.partidas; r record; v_cod text; v_n integer; v_mal text;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede contabilizar retenciones.'; end if;
  if coalesce(cardinality(p_docs), 0) = 0 then raise exception 'Elige las retenciones que se contabilizan.'; end if;
  if public.periodo_cerrado(p_loc, p_anio, p_mes) then raise exception 'El mes % de % está cerrado: no admite partidas.', p_mes, p_anio; end if;
  -- Dos personas a la vez no generan la misma partida
  perform 1 from public.sat_retencion_documentos where id = any (p_docs) order by id for update;
  select jsonb_agg(to_jsonb(x)) into v_filas from public.retenciones_contables_int(p_loc, p_anio, p_mes) x where x.doc_id = any (p_docs);
  if jsonb_array_length(coalesce(v_filas, '[]'::jsonb)) <> (select count(distinct u) from unnest(p_docs) u) then
    raise exception 'Una de las retenciones elegidas ya no está aplicada en este período: vuelve a abrir la ventana.';
  end if;
  select string_agg(coalesce(x ->> 'constancia', x ->> 'documento'), ', ') into v_mal from jsonb_array_elements(v_filas) x where x ->> 'estado' not in ('PENDIENTE', 'SIN DETALLE') or (x ->> 'monto')::numeric <= 0;
  if v_mal is not null then raise exception 'Estas retenciones ya están contabilizadas o no rebajaron saldo: %.', v_mal; end if;
  -- Cuenta por pagar o por cobrar elegida en la pantalla, para los documentos sin la suya
  select string_agg(x ->> 'documento', ', ') into v_mal from jsonb_array_elements(v_filas) x
    where coalesce(nullif(x ->> 'cuenta_codigo', ''), nullif(trim(p_cuentas ->> ((x ->> 'sentido') || '|CTA')), '')) is null;
  if v_mal is not null then raise exception 'No se encontró la cuenta por pagar o por cobrar de: %. Elígela en la ventana.', v_mal; end if;

  foreach v_sent in array array['COMPRAS', 'VENTAS'] loop
    v_lineas := '[]'::jsonb;
    for r in select x ->> 'tipo' as tipo, sum((x ->> 'monto')::numeric) as total from jsonb_array_elements(v_filas) x where x ->> 'sentido' = v_sent group by 1 order by 1 loop
      v_cod := nullif(trim(p_cuentas ->> (v_sent || '|' || r.tipo)), '');
      if v_cod is null then raise exception 'Elige la cuenta de las retenciones de % (%).', r.tipo, lower(v_sent); end if;
      insert into public.cuentas_integracion (organizacion_id, localidad_id, clave, cuenta_codigo, nota)
        select l.organizacion_id, l.id, 'RET_' || r.tipo || case when v_sent = 'VENTAS' then '_COBRAR' else '' end, v_cod, 'Elegida al contabilizar retenciones' from public.localidades l where l.id = p_loc
        on conflict (localidad_id, clave) do update set cuenta_codigo = excluded.cuenta_codigo where public.cuentas_integracion.cuenta_codigo is distinct from excluded.cuenta_codigo;
      v_lineas := v_lineas || jsonb_build_object('cuenta', v_cod, 'concepto', 'RETENCIONES DE ' || r.tipo || case when v_sent = 'COMPRAS' then ' A PROVEEDORES' else ' DE CLIENTES' end,
        'debe', case when v_sent = 'VENTAS' then r.total else 0 end, 'haber', case when v_sent = 'COMPRAS' then r.total else 0 end);
    end loop;
    continue when jsonb_array_length(v_lineas) = 0;
    -- Una línea por documento en la cuenta por pagar o por cobrar
    select case when v_sent = 'COMPRAS' then g.docs || v_lineas else v_lineas || g.docs end, g.n into v_lineas, v_n
    from (select count(*)::integer as n, jsonb_agg(jsonb_build_object('cuenta', coalesce(z.cuenta_codigo, trim(p_cuentas ->> (v_sent || '|CTA'))),
                   'concepto', concat_ws(' · ', 'RET. ' || z.tipo || coalesce(' ' || z.constancia, ''), z.documento, z.nombre),
                   'debe', case when v_sent = 'COMPRAS' then z.monto else 0 end, 'haber', case when v_sent = 'VENTAS' then z.monto else 0 end) order by z.cuenta_codigo, z.doc_id) as docs
          from public.retenciones_contables_int(p_loc, p_anio, p_mes) z where z.doc_id = any (p_docs) and z.sentido = v_sent) g;
    v_id := public.con_generar_partida_int(p_loc, p_anio, p_mes, 'PD',
      (case when v_sent = 'COMPRAS' then 'RETENCIONES EFECTUADAS A PROVEEDORES' else 'RETENCIONES RECIBIDAS DE CLIENTES' end) || ' ' || lpad(p_mes::text, 2, '0') || '/' || p_anio,
      v_lineas, null, null, null, null, 'PARTIDA DEL MES', null, null);
    update public.sat_retencion_documentos d set partida_id = v_id from public.sat_retenciones_cargadas s
      where d.id = any (p_docs) and s.id = d.retencion_id and s.sentido = v_sent;
    select * into p from public.partidas where id = v_id;
    v_res := v_res || jsonb_build_object('id', v_id, 'sentido', v_sent, 'mes', p.mes, 'numero', p.numero, 'anio', p.anio, 'total', p.total_debe, 'retenciones', v_n);
  end loop;
  return v_res;
end; $$;
revoke all on function public.retenciones_contables(bigint, integer, integer), public.retenciones_contabilizar(bigint, integer, integer, bigint[], jsonb) from public, anon;
grant execute on function public.retenciones_contables(bigint, integer, integer), public.retenciones_contabilizar(bigint, integer, integer, bigint[], jsonb) to authenticated;

notify pgrst, 'reload schema';

-- Resultado: retenciones aplicadas por empresa y período, según su estado contable (no se generó ninguna partida)
select l.codigo || ' · ' || l.nombre_comercial as empresa, to_char(m.periodo, 'MM/YYYY') as periodo, x.sentido, x.estado, count(*) as retenciones, sum(x.monto) as monto
from (select distinct localidad_id, periodo from public.sat_retenciones_cargadas) m join public.localidades l on l.id = m.localidad_id
cross join lateral public.retenciones_contables_int(m.localidad_id, extract(year from m.periodo)::integer, extract(month from m.periodo)::integer) x
group by 1, 2, 3, 4, m.periodo order by 1, m.periodo, 3, 4;
