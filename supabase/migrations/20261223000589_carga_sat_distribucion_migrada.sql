-- 589 · Carga Facturas SAT: distribución en varias cuentas de las facturas migradas.
-- El sistema anterior guardaba por factura CUENTA1..CUENTA5 con VALOR1..VALOR5 (script 570: cuenta1_anterior..valor5_anterior):
--   CUENTA2..CUENTA4 = cuentas de gasto 2, 3 y 4, CUENTA5 = cuenta de diferencia (puede ser negativa); CUENTA1 = cuenta de gasto 1 (script 590).
-- Partes 1 a 3 (iguales a las del script 590): columnas de la cuenta de gasto 1, validación (la diferencia puede ser negativa por los redondeos
--   del sistema anterior; las demás no) y propuesta contable (un valor negativo va al lado contrario; sin cuenta general si la distribución cubre la base).
-- Parte 4: llena la distribución de las facturas migradas con las cuentas del catálogo vigente de su empresa, solo donde aún no tiene
--   ninguna (no toca lo editado en pantalla). La cuenta general es la de la factura; la cuenta de gasto 1 la llena el script 590.
-- Se puede ejecutar más de una vez.

-- Parte 1 · Columnas
alter table public.carga_sat_lineas
  add column if not exists cuenta1_id bigint references public.cuentas(id) on delete set null,
  add column if not exists valor1 numeric(14,2);
comment on column public.carga_sat_lineas.cuenta1_id is 'Cuenta de gasto 1 de la distribución (CUENTA1 del sistema anterior).';

-- Parte 2 · Validación
create or replace function public.validar_distribucion_carga_sat() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  foreach v_id in array array[new.cuenta1_id, new.cuenta2_id, new.cuenta3_id, new.cuenta4_id, new.cuenta_diferencia_id] loop
    if v_id is not null and not exists (
         select 1 from public.cuentas x join public.catalogos_cuentas k on k.id = x.catalogo_id
         where x.id = v_id and k.localidad_id = new.localidad_id) then
      raise exception 'Las cuentas de la distribución deben ser del catálogo de la misma empresa.';
    end if;
  end loop;
  if coalesce(new.valor1, 0) < 0 or coalesce(new.valor2, 0) < 0 or coalesce(new.valor3, 0) < 0 or coalesce(new.valor4, 0) < 0 then
    raise exception 'Los valores de la distribución no pueden ser negativos (solo la diferencia).';
  end if;
  if coalesce(new.valor1, 0) + coalesce(new.valor2, 0) + coalesce(new.valor3, 0) + coalesce(new.valor4, 0) + coalesce(new.valor_diferencia, 0) > coalesce(new.gran_total, 0) then
    raise exception 'La distribución pasa del total de la factura.';
  end if;
  return new;
end;
$$;
drop trigger if exists carga_sat_lineas_distribucion on public.carga_sat_lineas;
create trigger carga_sat_lineas_distribucion before insert or update of cuenta1_id, valor1, cuenta2_id, valor2, cuenta3_id, valor3, cuenta4_id, valor4, cuenta_diferencia_id, valor_diferencia
  on public.carga_sat_lineas for each row execute function public.validar_distribucion_carga_sat();

-- Parte 3 · Propuesta contable
create or replace function public.carga_sat_detalle_propuesto(p_tipo text, p_linea bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  l record; c public.cargas_sat; k public.clasificaciones_compra; p public.proveedores;
  v_total numeric; v_iva numeric; v_base numeric; v_nota boolean;
  v_tx bigint; v_txc bigint; v_ga jsonb; v_iv jsonb; v_pa jsonb;
  v_a bigint; v_b bigint; v_c bigint; v_cen_a bigint; v_cen_b bigint; v_cen_c bigint; v_caja_iva bigint; v_caja_cta bigint; v_caja_cen bigint;
  v_par jsonb; pc jsonb; v_dist jsonb := '[]'::jsonb; v_rep numeric := 0; v_n int;
begin
  if not public.usuario_activo() then raise exception 'No tienes acceso.'; end if;
  if p_tipo = 'VENTAS' then
    select * into l from public.carga_sat_ventas_lineas where id = p_linea;
  elsif p_tipo = 'COMPRAS' then
    select * into l from public.carga_sat_lineas where id = p_linea;
  else
    raise exception 'Tipo de carga no válido.';
  end if;
  if l.id is null then raise exception 'La factura no existe.'; end if;
  if l.anulada or upper(coalesce(l.estado, 'VIGENTE')) <> 'VIGENTE' then return '[]'::jsonb; end if;
  select * into c from public.cargas_sat where id = l.carga_id;
  select to_jsonb(q) into v_par from public.parametros_compras q where q.localidad_id = c.localidad_id limit 1;
  -- Parámetros de cargas (script 580): los de la empresa o, si no tiene, los de otra empresa de la organización que aplica a sucursales.
  pc := public.parametros_carga_de(c.localidad_id);
  v_total := round(l.gran_total, 2);
  v_nota := upper(coalesce(l.tipo_dte, '')) in ('NCRE', 'NABN');

  if p_tipo = 'VENTAS' then
    v_iva := round(l.iva, 2); v_base := v_total - v_iva;
    v_tx := nullif(v_par->>'transaccion_ventas_id', '')::bigint;
    v_ga := public.carga_sat_tx_cuenta(c.localidad_id, v_tx, 'D', array['TOTAL', 'OTRO', 'SUBTOTAL']);
    v_pa := public.carga_sat_tx_cuenta(c.localidad_id, v_tx, 'H', array['SUBTOTAL', 'OTRO', 'TOTAL']);
    v_iv := public.carga_sat_tx_cuenta(c.localidad_id, v_tx, 'H', array['IMPUESTO']);
    v_a := coalesce(nullif(v_ga->>'cuenta_id', '')::bigint, public.carga_sat_cuenta(c.localidad_id, 'CXC', 'CLIENTES%', null, '%CLIENTES%'));
    v_b := coalesce(nullif(v_pa->>'cuenta_id', '')::bigint, public.carga_sat_cuenta(c.localidad_id, 'VENTAS_LOCALES', 'VENTAS%', null, '%VENTAS%'));
    v_c := coalesce(nullif(v_iv->>'cuenta_id', '')::bigint, public.carga_sat_cuenta(c.localidad_id, 'IVA_DEBITO', '%IVA%', 'D[EÉ]BITO', '%IVA%POR PAGAR%'));
    v_cen_a := nullif(v_ga->>'centro_id', '')::bigint; v_cen_b := nullif(v_pa->>'centro_id', '')::bigint; v_cen_c := nullif(v_iv->>'centro_id', '')::bigint;
    return jsonb_build_array(
      jsonb_build_object('cuenta_id', v_a, 'centro_id', v_cen_a, 'debe', case when v_nota then 0 else v_total end, 'haber', case when v_nota then v_total else 0 end),
      jsonb_build_object('cuenta_id', v_b, 'centro_id', v_cen_b, 'debe', case when v_nota then v_base else 0 end, 'haber', case when v_nota then 0 else v_base end))
      || case when v_iva <> 0 then jsonb_build_array(
      jsonb_build_object('cuenta_id', v_c, 'centro_id', v_cen_c, 'debe', case when v_nota then v_iva else 0 end, 'haber', case when v_nota then 0 else v_iva end)) else '[]'::jsonb end;
  end if;

  -- Compras.
  select * into k from public.clasificaciones_compra where id = l.clasificacion_id;
  select * into p from public.proveedores where localidad_id = c.localidad_id and upper(replace(nit, '-', '')) = l.nit_emisor
  order by (estado = 'ACTIVO') desc, id limit 1;
  v_iva := case when k.id is null or k.aplica_iva then round(l.iva, 2) else 0 end;
  v_base := v_total - v_iva;
  if c.caja_periodo_id is not null then
    select j.cuenta_id, j.cuenta_iva_id, j.centro_costo_id, nullif(to_jsonb(j)->>'transaccion_id', '')::bigint
      into v_caja_cta, v_caja_iva, v_caja_cen, v_txc
    from public.caja_periodos pp join public.cajas_chicas j on j.id = pp.caja_id where pp.id = c.caja_periodo_id;
  end if;
  -- Si los parámetros de cargas dicen no consultar la transacción, se usan solo sus cuentas.
  -- La transacción elegida en la carga (sucursal, script 582) va primero; luego el orden de los parámetros de cargas.
  v_tx := coalesce(nullif(to_jsonb(c)->>'transaccion_id', '')::bigint, case when coalesce((pc->>'consultar_transaccion')::boolean, true) then coalesce(
    case when v_iva = 0 then nullif(to_jsonb(p)->>'transaccion_exencion_id', '')::bigint end,
    nullif(to_jsonb(p)->>'transaccion_id', '')::bigint,
    nullif(pc->>'transaccion_id', '')::bigint,
    (select x.transaccion_id from public.compras x where x.localidad_id = c.localidad_id and x.nit = l.nit_emisor
       and x.transaccion_id is not null and coalesce(x.estado, '') <> 'ANULADA' order by x.id desc limit 1),
    v_txc,
    nullif(v_par->>'transaccion_compras_id', '')::bigint,
    (select x.transaccion_id from public.compras x where x.localidad_id = c.localidad_id and x.transaccion_id is not null
       and coalesce(x.estado, '') <> 'ANULADA' group by 1 order by count(*) desc limit 1)) end);
  v_ga := public.carga_sat_tx_cuenta(c.localidad_id, v_tx, 'D', array['SUBTOTAL', 'OTRO', 'TOTAL']);
  v_iv := public.carga_sat_tx_cuenta(c.localidad_id, v_tx, 'D', array['IMPUESTO']);
  v_pa := public.carga_sat_tx_cuenta(c.localidad_id, v_tx, 'H', array['TOTAL', 'OTRO', 'SUBTOTAL']);

  v_a := coalesce(l.cuenta_id, p.cuenta_gasto_id, nullif(v_ga->>'cuenta_id', '')::bigint, nullif(pc->>'cuenta_gasto_id', '')::bigint,
    (select cl.cuenta_id from public.compra_lineas cl join public.compras x on x.id = cl.compra_id
      where x.localidad_id = c.localidad_id and x.nit = l.nit_emisor and coalesce(x.estado, '') <> 'ANULADA' and cl.debe > 0 and cl.cuenta_id is not null
        and not exists (select 1 from public.cuentas y where y.id = cl.cuenta_id and y.nombre ilike '%IVA%')
      order by x.id desc, cl.debe desc limit 1));
  v_cen_a := coalesce(v_caja_cen, nullif(v_ga->>'centro_id', '')::bigint, nullif(pc->>'centro_costo_id', '')::bigint);
  v_b := coalesce(v_caja_iva, nullif(v_iv->>'cuenta_id', '')::bigint, nullif(pc->>'cuenta_iva_id', '')::bigint, public.carga_sat_cuenta(c.localidad_id, 'IVA_CREDITO', '%IVA%', '(COBRAR|CR[EÉ]DITO)', '%IVA%'));
  if c.caja_periodo_id is not null then
    v_c := coalesce(v_caja_cta, nullif(pc->>'cuenta_caja_id', '')::bigint);
  else
    v_c := coalesce(nullif(v_pa->>'cuenta_id', '')::bigint, nullif(pc->>'cuenta_proveedores_id', '')::bigint,
      (select x.cuenta_pagar_id from public.compras x where x.localidad_id = c.localidad_id and x.nit = l.nit_emisor and x.cuenta_pagar_id is not null order by x.id desc limit 1),
      (select x.cuenta_pagar_id from public.compras x where x.localidad_id = c.localidad_id and x.cuenta_pagar_id is not null group by 1 order by count(*) desc limit 1),
      public.carga_sat_cuenta(c.localidad_id, 'CXP', 'PROVEEDORES VARIOS%', null, 'PROVEEDORES%'));
    v_cen_c := nullif(v_pa->>'centro_id', '')::bigint;
  end if;
  -- Distribución de gastos (scripts 583 y 590): las cuentas de gasto 1 a 4 y diferencia llevan su valor; la cuenta general, el resto de la base.
  for v_n in 1..5 loop
    declare v_cta bigint; v_val numeric;
    begin
      v_cta := case v_n when 1 then l.cuenta1_id when 2 then l.cuenta2_id when 3 then l.cuenta3_id when 4 then l.cuenta4_id else l.cuenta_diferencia_id end;
      v_val := round(coalesce(case v_n when 1 then l.valor1 when 2 then l.valor2 when 3 then l.valor3 when 4 then l.valor4 else l.valor_diferencia end, 0), 2);
      if v_cta is not null and v_val <> 0 then
        v_rep := v_rep + v_val;
        -- Un valor negativo (la diferencia del sistema anterior) va al lado contrario.
        v_dist := v_dist || jsonb_build_array(jsonb_build_object('cuenta_id', v_cta, 'centro_id', v_cen_a,
          'debe', case when (v_val > 0) <> v_nota then abs(v_val) else 0 end, 'haber', case when (v_val > 0) <> v_nota then 0 else abs(v_val) end));
      end if;
    end;
  end loop;
  -- La cuenta general lleva el resto de la base; si la distribución la cubre toda, no se agrega.
  return case when v_base - v_rep = 0 and jsonb_array_length(v_dist) > 0 then '[]'::jsonb
    else jsonb_build_array(jsonb_build_object('cuenta_id', v_a, 'centro_id', v_cen_a, 'debe', case when v_nota then 0 else v_base - v_rep end, 'haber', case when v_nota then v_base - v_rep else 0 end)) end
    || v_dist
    || case when v_iva <> 0 then jsonb_build_array(jsonb_build_object('cuenta_id', v_b, 'centro_id', null, 'debe', case when v_nota then 0 else v_iva end, 'haber', case when v_nota then v_iva else 0 end)) else '[]'::jsonb end
    || jsonb_build_array(jsonb_build_object('cuenta_id', v_c, 'centro_id', v_cen_c, 'debe', case when v_nota then v_total else 0 end, 'haber', case when v_nota then 0 else v_total end));
end;
$$;
grant execute on function public.carga_sat_detalle_propuesto(text, bigint) to authenticated;

-- Parte 4 · Distribución de las facturas migradas
with cta as (  -- Cuenta de cada código en los catálogos activos de la empresa (la de la versión más reciente).
  select distinct on (k.localidad_id, x.codigo) k.localidad_id, x.id, x.codigo
  from public.catalogos_cuentas k join public.cuentas x on x.catalogo_id = k.id
  where k.activo order by k.localidad_id, x.codigo, k.version desc),
m as (
  select l.id,
    c1.id as c1, c1.codigo as cod1,
    c2.id as c2, case when c2.id is not null then nullif(l.valor2_anterior, 0) end as v2,
    c3.id as c3, case when c3.id is not null then nullif(l.valor3_anterior, 0) end as v3,
    c4.id as c4, case when c4.id is not null then nullif(l.valor4_anterior, 0) end as v4,
    c5.id as c5, case when c5.id is not null then nullif(l.valor5_anterior, 0) end as v5
  from public.carga_sat_lineas l
    left join cta c1 on c1.localidad_id = l.localidad_id and c1.codigo = nullif(nullif(trim(l.cuenta1_anterior), ''), '0')
    left join cta c2 on c2.localidad_id = l.localidad_id and c2.codigo = nullif(nullif(trim(l.cuenta2_anterior), ''), '0')
    left join cta c3 on c3.localidad_id = l.localidad_id and c3.codigo = nullif(nullif(trim(l.cuenta3_anterior), ''), '0')
    left join cta c4 on c4.localidad_id = l.localidad_id and c4.codigo = nullif(nullif(trim(l.cuenta4_anterior), ''), '0')
    left join cta c5 on c5.localidad_id = l.localidad_id and c5.codigo = nullif(nullif(trim(l.cuenta5_anterior), ''), '0')
  where l.cuenta2_id is null and l.cuenta3_id is null and l.cuenta4_id is null and l.cuenta_diferencia_id is null
    and (coalesce(l.valor2_anterior, 0) <> 0 or coalesce(l.valor3_anterior, 0) <> 0 or coalesce(l.valor4_anterior, 0) <> 0
      or coalesce(l.valor5_anterior, 0) <> 0))
update public.carga_sat_lineas l set
  cuenta2_id = case when m.v2 is not null then m.c2 end, valor2 = m.v2,
  cuenta3_id = case when m.v3 is not null then m.c3 end, valor3 = m.v3,
  cuenta4_id = case when m.v4 is not null then m.c4 end, valor4 = m.v4,
  cuenta_diferencia_id = case when m.v5 is not null then m.c5 end, valor_diferencia = m.v5
from m
where l.id = m.id and coalesce(m.v2, 0) + coalesce(m.v3, 0) + coalesce(m.v4, 0) + coalesce(m.v5, 0) <= coalesce(l.gran_total, 0);

notify pgrst, 'reload schema';
select 'Distribución de las facturas migradas (589) aplicada' as resultado,
  (select count(*) from public.carga_sat_lineas where cuenta2_id is not null or cuenta3_id is not null or cuenta4_id is not null or cuenta_diferencia_id is not null) as facturas_con_distribucion;
