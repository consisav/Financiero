-- 583 · Varias cuentas contables en la Carga Facturas SAT (compras a caja chica).
--   · parametros_cargas.aplica_varias_cuentas: en Parámetros de cargas; si está activo, la carga a caja chica muestra en cada
--     factura la distribución de gastos por varias cuentas contables.
--   · carga_sat_lineas: cuenta y valor de gasto 2, 3 y 4 y cuenta y valor de diferencia. La propuesta contable carga a cada
--     cuenta su valor y a la cuenta general (la de la factura) el resto de la base.
-- Requiere los scripts 580, 581 y 582. Las partes van en orden y el script se puede ejecutar más de una vez.

-- Parte 1 · Columnas
alter table public.parametros_cargas add column if not exists aplica_varias_cuentas boolean not null default false;
comment on column public.parametros_cargas.aplica_varias_cuentas is 'La carga a caja chica permite distribuir el gasto de cada factura en varias cuentas contables (script 583).';
alter table public.carga_sat_lineas
  add column if not exists cuenta2_id bigint references public.cuentas(id) on delete set null,
  add column if not exists valor2 numeric(14,2),
  add column if not exists cuenta3_id bigint references public.cuentas(id) on delete set null,
  add column if not exists valor3 numeric(14,2),
  add column if not exists cuenta4_id bigint references public.cuentas(id) on delete set null,
  add column if not exists valor4 numeric(14,2),
  add column if not exists cuenta_diferencia_id bigint references public.cuentas(id) on delete set null,
  add column if not exists valor_diferencia numeric(14,2);

-- Parte 2 · Validación: cuentas del catálogo de la empresa y valores que no pasan del total de la factura
create or replace function public.validar_distribucion_carga_sat() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_id bigint;
begin
  foreach v_id in array array[new.cuenta2_id, new.cuenta3_id, new.cuenta4_id, new.cuenta_diferencia_id] loop
    if v_id is not null and not exists (
         select 1 from public.cuentas x join public.catalogos_cuentas k on k.id = x.catalogo_id
         where x.id = v_id and k.localidad_id = new.localidad_id) then
      raise exception 'Las cuentas de la distribución deben ser del catálogo de la misma empresa.';
    end if;
  end loop;
  if coalesce(new.valor2, 0) < 0 or coalesce(new.valor3, 0) < 0 or coalesce(new.valor4, 0) < 0 or coalesce(new.valor_diferencia, 0) < 0 then
    raise exception 'Los valores de la distribución no pueden ser negativos.';
  end if;
  if coalesce(new.valor2, 0) + coalesce(new.valor3, 0) + coalesce(new.valor4, 0) + coalesce(new.valor_diferencia, 0) > coalesce(new.gran_total, 0) then
    raise exception 'La distribución pasa del total de la factura.';
  end if;
  return new;
end;
$$;
drop trigger if exists carga_sat_lineas_distribucion on public.carga_sat_lineas;
create trigger carga_sat_lineas_distribucion before insert or update of cuenta2_id, valor2, cuenta3_id, valor3, cuenta4_id, valor4, cuenta_diferencia_id, valor_diferencia
  on public.carga_sat_lineas for each row execute function public.validar_distribucion_carga_sat();

-- Parte 3 · Propuesta contable: el gasto se reparte entre la cuenta general y las de la distribución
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
  -- Distribución de gastos (script 583): las cuentas 2, 3, 4 y diferencia llevan su valor; la cuenta general, el resto de la base.
  for v_n in 1..4 loop
    declare v_cta bigint; v_val numeric;
    begin
      v_cta := case v_n when 1 then l.cuenta2_id when 2 then l.cuenta3_id when 3 then l.cuenta4_id else l.cuenta_diferencia_id end;
      v_val := round(coalesce(case v_n when 1 then l.valor2 when 2 then l.valor3 when 3 then l.valor4 else l.valor_diferencia end, 0), 2);
      if v_cta is not null and v_val <> 0 then
        v_rep := v_rep + v_val;
        v_dist := v_dist || jsonb_build_array(jsonb_build_object('cuenta_id', v_cta, 'centro_id', v_cen_a, 'debe', case when v_nota then 0 else v_val end, 'haber', case when v_nota then v_val else 0 end));
      end if;
    end;
  end loop;
  return jsonb_build_array(jsonb_build_object('cuenta_id', v_a, 'centro_id', v_cen_a, 'debe', case when v_nota then 0 else v_base - v_rep end, 'haber', case when v_nota then v_base - v_rep else 0 end))
    || v_dist
    || case when v_iva <> 0 then jsonb_build_array(jsonb_build_object('cuenta_id', v_b, 'centro_id', null, 'debe', case when v_nota then 0 else v_iva end, 'haber', case when v_nota then v_iva else 0 end)) else '[]'::jsonb end
    || jsonb_build_array(jsonb_build_object('cuenta_id', v_c, 'centro_id', v_cen_c, 'debe', case when v_nota then v_total else 0 end, 'haber', case when v_nota then 0 else v_total end));
end;
$$;
grant execute on function public.carga_sat_detalle_propuesto(text, bigint) to authenticated;

notify pgrst, 'reload schema';
select 'Varias cuentas contables en la Carga SAT (583) aplicadas' as resultado;
