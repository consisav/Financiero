-- 580 · Integraciones SAT › Catálogos › Parámetros › Parámetros de cargas.
-- Una fila por empresa con las reglas de la Carga Facturas SAT de compras:
--   · destino: COMPRAS (compras directas) o CAJA_CHICA, y la caja chica cuando aplica. La pantalla de carga lo deja
--     preseleccionado en cada carga nueva.
--   · aplica_sucursales: las demás empresas (sucursales) de la organización que no tienen parámetros propios usan estos.
--   · consultar_transaccion y transaccion_id: si se consulta, la transacción contable propone las cuentas (después de la
--     del proveedor); si no, la propuesta usa solo las cuentas de abajo.
--   · cuentas: gasto (subtotal), IVA crédito fiscal, IDP / otros impuestos, proveedores (compras directas), caja chica
--     (crédito) y centro de costo. Se usan cuando la transacción, la caja o el proveedor no traen la suya.
-- Rehace carga_sat_detalle_propuesto (script 536) para tomar estos parámetros. Las partes van en orden (la 3 usa la 2) y el
-- script se puede ejecutar más de una vez: lo existente se actualiza.

-- Parte 1 · Tabla
create table if not exists public.parametros_cargas (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones(id) on delete cascade,
  localidad_id bigint not null references public.localidades(id) on delete cascade,
  destino text not null default 'COMPRAS',
  caja_id bigint references public.cajas_chicas(id) on delete set null,
  aplica_sucursales boolean not null default false,
  consultar_transaccion boolean not null default true,
  transaccion_id bigint references public.transacciones_contables(id) on delete set null,
  cuenta_gasto_id bigint references public.cuentas(id) on delete set null,
  cuenta_iva_id bigint references public.cuentas(id) on delete set null,
  cuenta_otros_impuestos_id bigint references public.cuentas(id) on delete set null,
  cuenta_proveedores_id bigint references public.cuentas(id) on delete set null,
  cuenta_caja_id bigint references public.cuentas(id) on delete set null,
  centro_costo_id bigint references public.centros_costo(id) on delete set null,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz default now(),
  modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);
alter table public.parametros_cargas add column if not exists cuenta_otros_impuestos_id bigint references public.cuentas(id) on delete set null;
create unique index if not exists parametros_cargas_localidad on public.parametros_cargas (localidad_id);
do $$ begin
  alter table public.parametros_cargas add constraint parametros_cargas_destino check (destino in ('COMPRAS', 'CAJA_CHICA'));
exception when duplicate_object then null; end $$;
comment on table public.parametros_cargas is 'Parámetros de la Carga Facturas SAT de compras por empresa: destino, alcance, transacción y cuentas (script 580).';

-- Parte 2 · Validación, auditoría y permisos
create or replace function public.preparar_parametros_cargas() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then new.localidad_id := old.localidad_id; end if;
  select organizacion_id into new.organizacion_id from public.localidades where id = new.localidad_id;
  if new.organizacion_id is null then raise exception 'La empresa no existe.'; end if;
  new.destino := upper(coalesce(new.destino, 'COMPRAS'));
  if new.destino = 'COMPRAS' then new.caja_id := null; end if;
  if new.caja_id is not null and not exists (select 1 from public.cajas_chicas where id = new.caja_id and localidad_id = new.localidad_id) then
    raise exception 'La caja chica debe ser de la misma empresa.';
  end if;
  if new.transaccion_id is not null and not exists (select 1 from public.transacciones_contables where id = new.transaccion_id and localidad_id = new.localidad_id) then
    raise exception 'La transacción contable debe ser de la misma empresa.';
  end if;
  if exists (select 1 from unnest(array[new.cuenta_gasto_id, new.cuenta_iva_id, new.cuenta_otros_impuestos_id, new.cuenta_proveedores_id, new.cuenta_caja_id]) u
             where u is not null and not exists (select 1 from public.cuentas x join public.catalogos_cuentas k on k.id = x.catalogo_id
                                                  where x.id = u and k.localidad_id = new.localidad_id)) then
    raise exception 'Las cuentas contables deben ser del catálogo de la misma empresa.';
  end if;
  return new;
end;
$$;
drop trigger if exists parametros_cargas_preparar on public.parametros_cargas;
create trigger parametros_cargas_preparar before insert or update on public.parametros_cargas for each row execute function public.preparar_parametros_cargas();
drop trigger if exists parametros_cargas_auditar on public.parametros_cargas;
create trigger parametros_cargas_auditar before insert or update on public.parametros_cargas for each row execute function public.auditar();

alter table public.parametros_cargas enable row level security;
drop policy if exists "parametros_cargas: leer" on public.parametros_cargas;
create policy "parametros_cargas: leer" on public.parametros_cargas for select to authenticated using (public.usuario_activo());
drop policy if exists "parametros_cargas: crear" on public.parametros_cargas;
create policy "parametros_cargas: crear" on public.parametros_cargas for insert to authenticated with check (public.puede_editar_catalogos());
drop policy if exists "parametros_cargas: modificar" on public.parametros_cargas;
create policy "parametros_cargas: modificar" on public.parametros_cargas for update to authenticated using (public.puede_editar_catalogos()) with check (public.puede_editar_catalogos());
grant select, insert, update on public.parametros_cargas to authenticated;

-- Parámetros que rigen a una empresa: los suyos o los de la empresa de la organización que aplica a sucursales.
create or replace function public.parametros_carga_de(p_loc bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(q) from public.parametros_cargas q
  where q.localidad_id = p_loc
     or (q.aplica_sucursales and q.organizacion_id = (select organizacion_id from public.localidades where id = p_loc))
  order by (q.localidad_id = p_loc) desc, q.id
  limit 1
$$;
grant execute on function public.parametros_carga_de(bigint) to authenticated;

-- Parte 3 · Propuesta contable de la Carga SAT con los parámetros de cargas
create or replace function public.carga_sat_detalle_propuesto(p_tipo text, p_linea bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  l record; c public.cargas_sat; k public.clasificaciones_compra; p public.proveedores;
  v_total numeric; v_iva numeric; v_base numeric; v_nota boolean;
  v_tx bigint; v_txc bigint; v_ga jsonb; v_iv jsonb; v_pa jsonb;
  v_a bigint; v_b bigint; v_c bigint; v_cen_a bigint; v_cen_b bigint; v_cen_c bigint; v_caja_iva bigint; v_caja_cta bigint; v_caja_cen bigint;
  v_par jsonb; pc jsonb;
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
  v_tx := case when coalesce((pc->>'consultar_transaccion')::boolean, true) then coalesce(
    case when v_iva = 0 then nullif(to_jsonb(p)->>'transaccion_exencion_id', '')::bigint end,
    nullif(to_jsonb(p)->>'transaccion_id', '')::bigint,
    nullif(pc->>'transaccion_id', '')::bigint,
    (select x.transaccion_id from public.compras x where x.localidad_id = c.localidad_id and x.nit = l.nit_emisor
       and x.transaccion_id is not null and coalesce(x.estado, '') <> 'ANULADA' order by x.id desc limit 1),
    v_txc,
    nullif(v_par->>'transaccion_compras_id', '')::bigint,
    (select x.transaccion_id from public.compras x where x.localidad_id = c.localidad_id and x.transaccion_id is not null
       and coalesce(x.estado, '') <> 'ANULADA' group by 1 order by count(*) desc limit 1)) end;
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
  return jsonb_build_array(jsonb_build_object('cuenta_id', v_a, 'centro_id', v_cen_a, 'debe', case when v_nota then 0 else v_base end, 'haber', case when v_nota then v_base else 0 end))
    || case when v_iva <> 0 then jsonb_build_array(jsonb_build_object('cuenta_id', v_b, 'centro_id', null, 'debe', case when v_nota then 0 else v_iva end, 'haber', case when v_nota then v_iva else 0 end)) else '[]'::jsonb end
    || jsonb_build_array(jsonb_build_object('cuenta_id', v_c, 'centro_id', v_cen_c, 'debe', case when v_nota then v_total else 0 end, 'haber', case when v_nota then 0 else v_total end));
end;
$$;
grant execute on function public.carga_sat_detalle_propuesto(text, bigint) to authenticated;

notify pgrst, 'reload schema';
select 'Parámetros de cargas (580) aplicado' as resultado;
