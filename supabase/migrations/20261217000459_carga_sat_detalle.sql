-- Script 459 · Carga Facturas SAT: detalle contable de cada factura y póliza de las ventas.
--   carga_sat_detalle: detalle contable editable de cada factura de una carga (línea, cuenta, centro de costo, débito y
--     crédito), de compras (carga_sat_lineas) o de ventas (carga_sat_ventas_lineas). Mientras una factura no tiene detalle
--     guardado se usa la propuesta del sistema:
--       compras: gasto (cuenta de la factura o la de gastos del proveedor) e IVA crédito al debe; proveedor al haber.
--       ventas: clientes al debe; ventas e IVA débito al haber (las notas de crédito al revés).
--   carga_sat_detalle_propuesto(tipo, linea): la propuesta de una factura.
--   carga_sat_guardar_detalle(tipo, linea, lineas): guarda el detalle editado (lista vacía: vuelve a la propuesta).
--   generar_facturas_sat(carga): ahora usa el detalle guardado de cada factura (debe cuadrar) para la compra; en caja chica
--     toma de él la cuenta de gasto y el centro de costo. Sin detalle guardado genera igual que antes.
--   generar_poliza_ventas_sat(carga, fecha) / reversar_poliza_ventas_sat(carga): una partida contable con el detalle de
--     todas las facturas emitidas vigentes de una carga de ventas, agrupada por cuenta y centro; reversar la anula.
--   Cuentas de integración usadas en la propuesta: CXC, CXP, IVA_CREDITO, IVA_DEBITO y la nueva VENTAS_LOCALES (si no
--     están configuradas se busca por nombre en el catálogo).
--   Requiere los scripts 140 (Carga Facturas SAT), 158 (cierre contable) y 264/380 (cargas de ventas). Se puede ejecutar más de una vez.
set lock_timeout = '20s';

-- ============ Orígenes de partidas automáticas ============
-- Se conservan los que ya admite la restricción y se agregan los que faltan (también los de comercio exterior, script 456).
do $$
declare r record; v_vals text[]; v_nuevos text[] := array['VENTAS SAT', 'IMPORTACIÓN', 'EXPORTACIÓN']; v text; v_cambia boolean;
begin
  for r in select c.conname, pg_get_constraintdef(c.oid) as def from pg_constraint c
           where c.conrelid = 'public.partidas_generadas'::regclass and c.contype = 'c' and pg_get_constraintdef(c.oid) ilike '%origen%' loop
    -- Valores entre comillas: ARRAY['A'::text, …] o '{A,"B C"}'::text[].
    select array_agg(distinct trim(both '"' from x)) into v_vals
    from regexp_matches(r.def, '''([^'']+)''', 'g') as m, regexp_split_to_table(trim(both '{}' from m[1]), ',') as x;
    v_cambia := false;
    foreach v in array v_nuevos loop
      if not (v = any (coalesce(v_vals, '{}'))) then v_vals := array_append(v_vals, v); v_cambia := true; end if;
    end loop;
    if v_cambia then
      execute format('alter table public.partidas_generadas drop constraint %I', r.conname);
      execute format('alter table public.partidas_generadas add constraint %I check (origen in (%s))', r.conname,
                     (select string_agg(quote_literal(x), ', ' order by x) from unnest(v_vals) x));
    end if;
  end loop;
end;
$$;

-- ============ Póliza de la carga de ventas ============
alter table public.cargas_sat add column if not exists partida_id bigint references public.partidas (id) on delete set null;

-- ============ Detalle contable de cada factura ============
create table if not exists public.carga_sat_detalle (
  id bigint generated always as identity primary key,
  carga_id bigint not null references public.cargas_sat (id) on delete cascade,
  compra_linea_id bigint references public.carga_sat_lineas (id) on delete cascade,
  venta_linea_id bigint references public.carga_sat_ventas_lineas (id) on delete cascade,
  linea integer not null check (linea > 0),
  cuenta_id bigint not null references public.cuentas (id),
  centro_id bigint references public.centros_costo (id),
  debe numeric(18, 2) not null default 0 check (debe >= 0),
  haber numeric(18, 2) not null default 0 check (haber >= 0),
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  check (num_nonnulls(compra_linea_id, venta_linea_id) = 1),
  check (debe = 0 or haber = 0),
  check (debe + haber > 0)
);
comment on table public.carga_sat_detalle is 'Detalle contable editado de cada factura de una carga SAT (compras o ventas). Sin filas: se usa la propuesta del sistema.';
create unique index if not exists carga_sat_detalle_compra on public.carga_sat_detalle (compra_linea_id, linea) where compra_linea_id is not null;
create unique index if not exists carga_sat_detalle_venta on public.carga_sat_detalle (venta_linea_id, linea) where venta_linea_id is not null;
create index if not exists carga_sat_detalle_carga on public.carga_sat_detalle (carga_id);
create index if not exists carga_sat_detalle_cuenta on public.carga_sat_detalle (cuenta_id);

drop trigger if exists carga_sat_detalle_auditar on public.carga_sat_detalle;
create trigger carga_sat_detalle_auditar before insert or update on public.carga_sat_detalle for each row execute function public.auditar();
alter table public.carga_sat_detalle enable row level security;
drop policy if exists "carga_sat_detalle: leer" on public.carga_sat_detalle;
create policy "carga_sat_detalle: leer" on public.carga_sat_detalle for select to authenticated using (public.usuario_activo());
drop policy if exists "carga_sat_detalle: crear" on public.carga_sat_detalle;
create policy "carga_sat_detalle: crear" on public.carga_sat_detalle for insert to authenticated with check (public.puede_editar_catalogos());
drop policy if exists "carga_sat_detalle: modificar" on public.carga_sat_detalle;
create policy "carga_sat_detalle: modificar" on public.carga_sat_detalle for update to authenticated using (public.puede_editar_catalogos()) with check (public.puede_editar_catalogos());
drop policy if exists "carga_sat_detalle: quitar" on public.carga_sat_detalle;
create policy "carga_sat_detalle: quitar" on public.carga_sat_detalle for delete to authenticated using (public.puede_editar_catalogos());
grant select, insert, update, delete on public.carga_sat_detalle to authenticated;

-- Cuenta de movimiento de la empresa para una clave de integración (por código) o, si no está configurada, por su nombre.
create or replace function public.carga_sat_cuenta(p_loc bigint, p_clave text, p_patron text, p_patron2 text default null, p_patron3 text default null)
returns bigint language plpgsql stable security definer set search_path = '' as $$
declare v_cod text; v_id bigint;
begin
  v_cod := public.con_cuenta_clave(p_loc, p_clave);
  if v_cod is not null then
    select x.id into v_id from public.cuentas x join public.catalogos_cuentas k on k.id = x.catalogo_id
    where k.localidad_id = p_loc and x.codigo = v_cod order by k.activo desc, k.version desc limit 1;
    if v_id is not null then return v_id; end if;
  end if;
  v_id := public.cuenta_sat(p_loc, p_patron, p_patron2);
  if v_id is null and p_patron3 is not null then v_id := public.cuenta_sat(p_loc, p_patron3); end if;
  return v_id;
end;
$$;

-- Propuesta de detalle de una factura: [{cuenta_id, centro_id, debe, haber}] (cuenta_id nulo si no se encontró la cuenta).
create or replace function public.carga_sat_detalle_propuesto(p_tipo text, p_linea bigint)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  l record; c public.cargas_sat; k public.clasificaciones_compra; p public.proveedores;
  v_total numeric; v_iva numeric; v_a bigint; v_b bigint; v_c bigint; v_nota boolean; v_cen bigint; v_caja_iva bigint;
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
  v_total := round(l.gran_total, 2);
  v_nota := upper(coalesce(l.tipo_dte, '')) in ('NCRE', 'NABN');

  if p_tipo = 'VENTAS' then
    v_iva := round(l.iva, 2);
    v_a := public.carga_sat_cuenta(c.localidad_id, 'CXC', 'CLIENTES%', null, '%CLIENTES%');
    v_b := public.carga_sat_cuenta(c.localidad_id, 'VENTAS_LOCALES', 'VENTAS%', null, '%VENTAS%');
    v_c := public.carga_sat_cuenta(c.localidad_id, 'IVA_DEBITO', '%IVA%', 'D[EÉ]BITO', '%IVA%POR PAGAR%');
    return jsonb_build_array(
      jsonb_build_object('cuenta_id', v_a, 'centro_id', null, 'debe', case when v_nota then 0 else v_total end, 'haber', case when v_nota then v_total else 0 end),
      jsonb_build_object('cuenta_id', v_b, 'centro_id', null, 'debe', case when v_nota then v_total - v_iva else 0 end, 'haber', case when v_nota then 0 else v_total - v_iva end))
      || case when v_iva <> 0 then jsonb_build_array(
      jsonb_build_object('cuenta_id', v_c, 'centro_id', null, 'debe', case when v_nota then v_iva else 0 end, 'haber', case when v_nota then 0 else v_iva end)) else '[]'::jsonb end;
  end if;

  -- Compras: como generar_facturas_sat.
  select * into k from public.clasificaciones_compra where id = l.clasificacion_id;
  select * into p from public.proveedores where localidad_id = c.localidad_id and upper(replace(nit, '-', '')) = l.nit_emisor
  order by (estado = 'ACTIVO') desc, id limit 1;
  v_iva := case when k.id is null or k.aplica_iva then round(l.iva, 2) else 0 end;
  v_a := coalesce(l.cuenta_id, p.cuenta_gasto_id);
  if c.caja_periodo_id is not null then
    -- Caja chica: el crédito es la cuenta de la caja; su IVA y su centro de costo si los tiene.
    select j.cuenta_id, j.cuenta_iva_id, j.centro_costo_id into v_c, v_caja_iva, v_cen
    from public.caja_periodos pp join public.cajas_chicas j on j.id = pp.caja_id where pp.id = c.caja_periodo_id;
  end if;
  v_b := coalesce(v_caja_iva, public.carga_sat_cuenta(c.localidad_id, 'IVA_CREDITO', '%IVA%', '(COBRAR|CR[EÉ]DITO)', '%IVA%'));
  if c.caja_periodo_id is null then
    v_c := coalesce(
      (select x.cuenta_pagar_id from public.compras x where x.localidad_id = c.localidad_id and x.nit = l.nit_emisor and x.cuenta_pagar_id is not null order by x.id desc limit 1),
      public.carga_sat_cuenta(c.localidad_id, 'CXP', 'PROVEEDORES VARIOS%', null, 'PROVEEDORES%'));
  end if;
  return jsonb_build_array(jsonb_build_object('cuenta_id', v_a, 'centro_id', v_cen, 'debe', v_total - v_iva, 'haber', 0))
    || case when v_iva <> 0 then jsonb_build_array(jsonb_build_object('cuenta_id', v_b, 'centro_id', null, 'debe', v_iva, 'haber', 0)) else '[]'::jsonb end
    || jsonb_build_array(jsonb_build_object('cuenta_id', v_c, 'centro_id', null, 'debe', 0, 'haber', v_total));
end;
$$;

-- Guarda el detalle editado de una factura (reemplaza el anterior). Lista vacía: vuelve a la propuesta.
create or replace function public.carga_sat_guardar_detalle(p_tipo text, p_linea bigint, p_lineas jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  l record; c public.cargas_sat; e jsonb; v_n integer := 0; v_cta bigint; v_cen bigint; v_d numeric; v_h numeric;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para cambiar el detalle contable.'; end if;
  if p_tipo = 'VENTAS' then
    select * into l from public.carga_sat_ventas_lineas where id = p_linea;
  elsif p_tipo = 'COMPRAS' then
    select * into l from public.carga_sat_lineas where id = p_linea;
  else
    raise exception 'Tipo de carga no válido.';
  end if;
  if l.id is null then raise exception 'La factura no existe.'; end if;
  select * into c from public.cargas_sat where id = l.carga_id;
  if p_tipo = 'COMPRAS' and l.generado then raise exception 'La factura % ya se generó: su detalle no cambia.', l.numero; end if;
  if p_tipo = 'VENTAS' and c.partida_id is not null and exists (select 1 from public.partidas x where x.id = c.partida_id and x.estado <> 'ANULADA') then
    raise exception 'La carga ya tiene su póliza: revérsala para cambiar el detalle.';
  end if;
  if p_tipo = 'VENTAS' then delete from public.carga_sat_detalle where venta_linea_id = l.id;
  else delete from public.carga_sat_detalle where compra_linea_id = l.id; end if;
  for e in select * from jsonb_array_elements(coalesce(p_lineas, '[]'::jsonb)) loop
    v_d := round(coalesce(nullif(e->>'debe', '')::numeric, 0), 2); v_h := round(coalesce(nullif(e->>'haber', '')::numeric, 0), 2);
    if v_d = 0 and v_h = 0 then continue; end if;
    v_n := v_n + 1;
    if v_d < 0 or v_h < 0 then raise exception 'Línea %: los montos no pueden ser negativos.', v_n; end if;
    if v_d <> 0 and v_h <> 0 then raise exception 'Línea %: lleva débito o crédito, no los dos.', v_n; end if;
    v_cta := nullif(e->>'cuenta_id', '')::bigint; v_cen := nullif(e->>'centro_id', '')::bigint;
    if v_cta is null then raise exception 'Línea %: falta la cuenta contable.', v_n; end if;
    if not exists (select 1 from public.cuentas x join public.catalogos_cuentas k on k.id = x.catalogo_id
                   where x.id = v_cta and k.localidad_id = c.localidad_id and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = x.id)) then
      raise exception 'Línea %: la cuenta no es una cuenta de movimiento del catálogo de la empresa.', v_n;
    end if;
    if v_cen is not null and not exists (select 1 from public.centros_costo x join public.catalogos_centros k on k.id = x.catalogo_id
                                         where x.id = v_cen and k.localidad_id = c.localidad_id) then
      raise exception 'Línea %: el centro de costo no es de la empresa.', v_n;
    end if;
    insert into public.carga_sat_detalle (carga_id, compra_linea_id, venta_linea_id, linea, cuenta_id, centro_id, debe, haber)
    values (c.id, case when p_tipo = 'COMPRAS' then l.id end, case when p_tipo = 'VENTAS' then l.id end, v_n, v_cta, v_cen, v_d, v_h);
  end loop;
  return v_n;
end;
$$;

-- ============ Generar compras o documentos de caja (script 140, ahora con el detalle guardado) ============
create or replace function public.generar_facturas_sat(p_carga bigint) returns jsonb
language plpgsql set search_path = '' as $$
declare
  c public.cargas_sat;
  l public.carga_sat_lineas;
  p public.proveedores;
  k public.clasificaciones_compra;
  v_gen integer := 0; v_ya integer := 0; v_omit integer := 0; v_err integer := 0; v_anul integer := 0;
  v_tipo text; v_tipo_id bigint; v_moneda bigint; v_compra public.compras; v_doc bigint; v_otros numeric; v_fecha date;
  v_gasto bigint; v_iva_cta bigint; v_pagar bigint; v_existe bigint; v_caja_tipo text; v_caja_clas text;
  v_det boolean; v_dd numeric; v_dh numeric; v_centro bigint;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para generar facturas.'; end if;
  perform set_config('fin.sat', 'si', true);
  select * into c from public.cargas_sat where id = p_carga;
  if c.id is null then raise exception 'La carga no existe.'; end if;
  v_iva_cta := public.cuenta_sat(c.localidad_id, '%IVA%', '(COBRAR|CR[EÉ]DITO)');
  if v_iva_cta is null then v_iva_cta := public.cuenta_sat(c.localidad_id, '%IVA%'); end if;
  for l in select * from public.carga_sat_lineas where carga_id = p_carga and not generado order by linea loop
    begin
      if l.anulada or upper(coalesce(l.estado, 'VIGENTE')) <> 'VIGENTE' then
        update public.carga_sat_lineas set resultado = 'Anulada en la SAT: no se genera.' where id = l.id; v_anul := v_anul + 1; continue;
      end if;
      if upper(coalesce(l.tipo_dte, '')) in ('NCRE', 'NDEB', 'NABN') then
        update public.carga_sat_lineas set resultado = 'Es una nota: regístrala en Notas crédito compras.' where id = l.id; v_omit := v_omit + 1; continue;
      end if;
      if l.clasificacion_id is null then
        update public.carga_sat_lineas set resultado = 'Falta la clasificación.' where id = l.id; v_omit := v_omit + 1; continue;
      end if;
      -- Detalle contable editado: debe cuadrar.
      select count(*) > 0, coalesce(sum(debe), 0), coalesce(sum(haber), 0) into v_det, v_dd, v_dh from public.carga_sat_detalle where compra_linea_id = l.id;
      if v_det and (abs(v_dd - v_dh) >= 0.005 or v_dd = 0) then
        update public.carga_sat_lineas set resultado = 'El detalle contable no cuadra: débito Q' || v_dd || ', crédito Q' || v_dh || '.' where id = l.id; v_omit := v_omit + 1; continue;
      end if;
      select * into k from public.clasificaciones_compra where id = l.clasificacion_id;
      select * into p from public.proveedores where localidad_id = c.localidad_id and upper(replace(nit, '-', '')) = l.nit_emisor
      order by (estado = 'ACTIVO') desc, id limit 1;
      v_gasto := coalesce(l.cuenta_id, p.cuenta_gasto_id); v_centro := null;
      if v_det then
        -- Cuenta de gasto y centro: el débito mayor que no es el IVA.
        select d.cuenta_id, d.centro_id into v_gasto, v_centro from public.carga_sat_detalle d
        where d.compra_linea_id = l.id and d.debe > 0 and d.cuenta_id is distinct from v_iva_cta
          and not exists (select 1 from public.cuentas x where x.id = d.cuenta_id and x.nombre ilike '%IVA%') order by d.debe desc, d.linea limit 1;
        v_gasto := coalesce(v_gasto, l.cuenta_id, p.cuenta_gasto_id);
      end if;
      v_fecha := (l.fecha_emision at time zone 'America/Guatemala')::date;
      -- Impuestos que no llevan IVA (no son parte de la base): petróleo, timbre, bomberos, tasa municipal, bebidas,
      -- tabaco, cemento y tarifa portuaria.
      v_otros := round(l.petroleo + l.timbre_prensa + l.bomberos + l.tasa_municipal + l.bebidas_alcohol + l.tabaco + l.cemento + l.bebidas_no_alcohol + l.tarifa_portuaria, 2);

      if c.caja_periodo_id is not null then
        -- Documento de la subcaja chica.
        select d.id into v_existe from public.caja_documentos d where d.periodo_id = c.caja_periodo_id
          and d.nit is not distinct from l.nit_emisor and coalesce(d.serie, '') = upper(coalesce(l.serie, '')) and d.documento = upper(l.numero) limit 1;
        if v_existe is not null then
          update public.carga_sat_lineas set generado = true, caja_documento_id = v_existe, resultado = 'Ya estaba en la subcaja: solo se enlazó.' where id = l.id;
          v_ya := v_ya + 1; continue;
        end if;
        if v_gasto is null then
          update public.carga_sat_lineas set resultado = 'Falta la cuenta contable.' where id = l.id; v_omit := v_omit + 1; continue;
        end if;
        v_caja_tipo := case upper(l.tipo_dte) when 'FPEQ' then 'FACTURA PEQUEÑO CONTRIBUYENTE' when 'FESP' then 'FACTURA ESPECIAL' when 'RECI' then 'RECIBO' else 'FACTURA ELECTRÓNICA' end;
        v_caja_clas := case when k.nombre ilike 'SERVICIO%' then 'SERVICIOS' when k.nombre ilike 'COMBUSTIBLE%' then 'COMBUSTIBLE'
                            when k.nombre ilike 'IMPORTACI%' then 'IMPORTACIÓN' when k.nombre ilike 'BIENES%' then 'BIENES' else 'OTROS' end;
        insert into public.caja_documentos (periodo_id, serie, documento, tipo_documento, tipo_documento_id, fecha, nit, proveedor_codigo, proveedor_id, proveedor_nombre,
          moneda_id, clasificacion, clasificacion_id, total, exento, inguat, timbre_prensa, porcentaje_iva, justificacion, cuenta_gasto_id, centro_costo_id, contable)
        values (c.caja_periodo_id, l.serie, l.numero, v_caja_tipo,
          (select t.id from public.tipos_documento_compra t where t.nombre = v_caja_tipo limit 1), v_fecha, l.nit_emisor, p.codigo::text, p.id,
          coalesce(p.nombre_fiscal, p.nombre_comercial, l.nombre_emisor),
          coalesce((select m.id from public.monedas m where upper(m.iso) = upper(l.moneda) limit 1), (select m.id from public.monedas m order by m.codigo limit 1)),
          v_caja_clas, k.id, round(l.gran_total, 2),
          case when k.aplica_iva or upper(l.tipo_dte) = 'FPEQ' then round(l.petroleo + l.bomberos + l.tasa_municipal + l.bebidas_alcohol + l.tabaco + l.cemento + l.bebidas_no_alcohol + l.tarifa_portuaria, 2) else round(l.gran_total - l.turismo_hospedaje - l.timbre_prensa, 2) end,
          round(l.turismo_hospedaje, 2), round(l.timbre_prensa, 2), case when k.aplica_iva then 12 else 0 end,
          coalesce(l.observaciones, l.nombre_emisor), v_gasto, v_centro, true)
        returning id into v_doc;
        update public.carga_sat_lineas set generado = true, caja_documento_id = v_doc, resultado = 'Documento de caja generado.' where id = l.id;
        v_gen := v_gen + 1;
      else
        -- Compra con su detalle contable.
        select x.id into v_existe from public.compras x where x.localidad_id = c.localidad_id and x.estado <> 'ANULADA'
          and x.nit is not distinct from l.nit_emisor and coalesce(x.serie, '') = upper(coalesce(l.serie, '')) and x.documento = upper(l.numero) limit 1;
        if v_existe is not null then
          update public.carga_sat_lineas set generado = true, compra_id = v_existe, resultado = 'La compra ya existía: solo se enlazó.' where id = l.id;
          v_ya := v_ya + 1; continue;
        end if;
        if v_gasto is null then
          update public.carga_sat_lineas set resultado = 'Falta la cuenta contable (ni el archivo ni el proveedor la tienen).' where id = l.id; v_omit := v_omit + 1; continue;
        end if;
        v_tipo := case upper(l.tipo_dte) when 'FPEQ' then 'FACTURA PEQUEÑO CONTRIBUYENTE' when 'FESP' then 'FACTURA ESPECIAL' when 'RECI' then 'RECIBO' else 'FACTURA ELECTRÓNICA' end;
        select t.id into v_tipo_id from public.tipos_documento_compra t where t.nombre = v_tipo limit 1;
        v_moneda := coalesce((select m.id from public.monedas m where upper(m.iso) = upper(l.moneda) limit 1), (select m.id from public.monedas m order by m.codigo limit 1));
        -- Cuenta por pagar: la del crédito mayor del detalle editado, la de la última compra de ese NIT, la más usada en la
        -- empresa o la de proveedores varios.
        v_pagar := null;
        if v_det then
          select d.cuenta_id into v_pagar from public.carga_sat_detalle d where d.compra_linea_id = l.id and d.haber > 0 order by d.haber desc, d.linea limit 1;
        end if;
        v_pagar := coalesce(v_pagar,
          (select x.cuenta_pagar_id from public.compras x where x.localidad_id = c.localidad_id and x.nit = l.nit_emisor and x.cuenta_pagar_id is not null order by x.id desc limit 1),
          (select x.cuenta_pagar_id from public.compras x where x.localidad_id = c.localidad_id and x.cuenta_pagar_id is not null group by 1 order by count(*) desc limit 1),
          public.cuenta_sat(c.localidad_id, 'PROVEEDORES VARIOS%'), public.cuenta_sat(c.localidad_id, 'PROVEEDORES%'));
        insert into public.compras (organizacion_id, localidad_id, tipo_documento_id, tipo_dte, serie, documento, fecha_documento, fecha_ingreso,
          proveedor_id, proveedor_codigo, proveedor_nombre, nit, descripcion, moneda_id, tipo_cambio, valor_total, clasificacion_id,
          aplica_inguat, inguat, turismo_itp, exento, dias_credito, forma_pago, cuenta_pagar_id, mes_presentacion, anio_presentacion, origen_anterior)
        values (c.organizacion_id, c.localidad_id, v_tipo_id, v_tipo, l.serie, l.numero, v_fecha, current_date,
          p.id, p.codigo::text, coalesce(p.nombre_fiscal, p.nombre_comercial, l.nombre_emisor), l.nit_emisor,
          coalesce(l.observaciones, 'CARGA SAT ' || l.numero_autorizacion), v_moneda, 1, round(l.gran_total, 2), k.id,
          l.turismo_hospedaje > 0, round(l.turismo_hospedaje, 2), round(l.turismo_pasaje, 2), v_otros,
          coalesce(p.dias_credito, 0), coalesce(nullif(p.forma_pago, ''), 'CHEQUE'), v_pagar,
          extract(month from v_fecha)::integer, extract(year from v_fecha)::integer, 'CARGA SAT')
        returning * into v_compra;
        if v_det then
          insert into public.compra_lineas (compra_id, linea, cuenta_id, debe, haber, centro_id)
          select v_compra.id, row_number() over (order by d.linea), d.cuenta_id, d.debe, d.haber, d.centro_id
          from public.carga_sat_detalle d where d.compra_linea_id = l.id;
        else
          insert into public.compra_lineas (compra_id, linea, cuenta_id, debe, haber)
          select v_compra.id, row_number() over (order by o), cta, d, h from (values
            (1, v_gasto, v_compra.valor_total - v_compra.iva, 0::numeric),
            (2, v_iva_cta, v_compra.iva, 0::numeric),
            (3, v_pagar, 0::numeric, v_compra.valor_total)) as x(o, cta, d, h)
          where cta is not null and (d <> 0 or h <> 0);
        end if;
        update public.carga_sat_lineas set generado = true, compra_id = v_compra.id,
          resultado = 'Compra ' || v_compra.numero || ' generada' || case when v_det then ' con el detalle contable editado.' else '.' end
            || case when v_det then '' when v_pagar is null then ' Falta la cuenta por pagar en su detalle contable.' when v_compra.iva > 0 and v_iva_cta is null then ' Falta la cuenta de IVA en su detalle contable.' else '' end
        where id = l.id;
        v_gen := v_gen + 1;
      end if;
    exception when others then
      update public.carga_sat_lineas set resultado = 'Error: ' || sqlerrm where id = l.id;
      v_err := v_err + 1;
    end;
  end loop;
  update public.cargas_sat set estado = case when exists (select 1 from public.carga_sat_lineas where carga_id = p_carga and generado) then 'GENERADA' else 'CARGADA' end where id = p_carga;
  return jsonb_build_object('generadas', v_gen, 'enlazadas', v_ya, 'omitidas', v_omit, 'errores', v_err, 'anuladas', v_anul);
end;
$$;

-- ============ Póliza de una carga de ventas ============
-- Una partida con el detalle (guardado o propuesto) de todas las facturas emitidas vigentes, agrupada por cuenta y centro.
-- Fecha: la indicada o el último día del mes de la factura más reciente.
create or replace function public.generar_poliza_ventas_sat(p_carga bigint, p_fecha date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.cargas_sat; l public.carga_sat_ventas_lineas; e jsonb; v_det jsonb; v_d numeric; v_h numeric;
  v_todo jsonb := '[]'::jsonb; v_mal text[] := '{}'; v_n integer := 0; v_fecha date; v_lineas jsonb; v_cat bigint; v_id bigint; p public.partidas;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede generar la póliza.'; end if;
  select * into c from public.cargas_sat where id = p_carga for update;
  if c.id is null then raise exception 'La carga no existe.'; end if;
  if c.partida_id is not null and exists (select 1 from public.partidas x where x.id = c.partida_id and x.estado <> 'ANULADA') then
    raise exception 'La carga ya tiene su póliza: revérsala primero si necesitas generarla de nuevo.';
  end if;
  for l in select * from public.carga_sat_ventas_lineas where carga_id = p_carga and not anulada and upper(coalesce(estado, 'VIGENTE')) = 'VIGENTE' order by linea loop
    select jsonb_agg(jsonb_build_object('cuenta_id', d.cuenta_id, 'centro_id', d.centro_id, 'debe', d.debe, 'haber', d.haber) order by d.linea) into v_det
    from public.carga_sat_detalle d where d.venta_linea_id = l.id;
    if v_det is null then v_det := public.carga_sat_detalle_propuesto('VENTAS', l.id); end if;
    v_d := 0; v_h := 0;
    for e in select * from jsonb_array_elements(v_det) loop
      v_d := v_d + coalesce((e->>'debe')::numeric, 0); v_h := v_h + coalesce((e->>'haber')::numeric, 0);
      if nullif(e->>'cuenta_id', '') is null and (coalesce((e->>'debe')::numeric, 0) <> 0 or coalesce((e->>'haber')::numeric, 0) <> 0) then v_d := -1; end if;
    end loop;
    if v_d < 0 or abs(v_d - v_h) >= 0.005 then
      v_mal := array_append(v_mal, trim(coalesce(l.tipo_dte, '') || ' ' || coalesce(l.serie, '') || ' ' || coalesce(l.numero, '')));
      continue;
    end if;
    v_todo := v_todo || v_det;
    v_n := v_n + 1;
  end loop;
  if cardinality(v_mal) > 0 then
    raise exception '% factura(s) sin cuenta o con el detalle que no cuadra: %.', cardinality(v_mal),
      array_to_string(v_mal[1:5], ', ') || case when cardinality(v_mal) > 5 then ' y otras' else '' end;
  end if;
  if v_n = 0 then raise exception 'La carga no tiene facturas vigentes para la póliza.'; end if;
  v_fecha := coalesce(p_fecha, (select (date_trunc('month', max(fecha_emision at time zone 'America/Guatemala')) + interval '1 month - 1 day')::date
                                from public.carga_sat_ventas_lineas where carga_id = p_carga and not anulada), current_date);
  select x.catalogo_id into v_cat from jsonb_array_elements(v_todo) t join public.cuentas x on x.id = nullif(t->>'cuenta_id', '')::bigint limit 1;
  select jsonb_agg(jsonb_build_object('cuenta', x.codigo, 'centro_id', g.centro_id,
                                      'debe', case when g.neto > 0 then g.neto else 0 end, 'haber', case when g.neto < 0 then -g.neto else 0 end,
                                      'concepto', 'VENTAS SEGÚN CARGA SAT ' || c.numero) order by g.neto < 0, x.codigo)
  into v_lineas
  from (select nullif(t->>'cuenta_id', '')::bigint as cuenta_id, nullif(t->>'centro_id', '')::bigint as centro_id,
               round(sum(coalesce((t->>'debe')::numeric, 0)) - sum(coalesce((t->>'haber')::numeric, 0)), 2) as neto
        from jsonb_array_elements(v_todo) t group by 1, 2) g
  join public.cuentas x on x.id = g.cuenta_id where g.neto <> 0;
  v_id := public.con_generar_partida_int(c.localidad_id, extract(year from v_fecha)::integer, extract(month from v_fecha)::integer, 'PD',
            'VENTAS SEGÚN CARGA SAT ' || c.numero || coalesce(' · ' || c.archivo, ''), v_lineas, 'VENTAS SAT', c.id, null,
            v_fecha::timestamptz, 'PARTIDA DEL MES', null, v_cat);
  update public.cargas_sat set partida_id = v_id, estado = 'GENERADA' where id = c.id;
  select * into p from public.partidas where id = v_id;
  update public.carga_sat_ventas_lineas set resultado = 'En la póliza ' || p.mes || '-' || p.numero || ' de ' || p.anio || '.'
  where carga_id = p_carga and not anulada and upper(coalesce(estado, 'VIGENTE')) = 'VIGENTE';
  return jsonb_build_object('id', v_id, 'numero', p.numero, 'anio', p.anio, 'mes', p.mes, 'total', p.total_debe, 'facturas', v_n);
end;
$$;

create or replace function public.reversar_poliza_ventas_sat(p_carga bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c public.cargas_sat; p public.partidas;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede reversar la póliza.'; end if;
  select * into c from public.cargas_sat where id = p_carga for update;
  if c.id is null then raise exception 'La carga no existe.'; end if;
  if c.partida_id is null then raise exception 'La carga no tiene póliza.'; end if;
  select * into p from public.partidas where id = c.partida_id;
  if p.id is not null and p.estado <> 'ANULADA' then
    perform public.cambiar_estado_partida(p.id, 'ANULAR', 'Reversión de la póliza de la carga SAT ' || c.numero);
  end if;
  update public.cargas_sat set partida_id = null, estado = 'CARGADA' where id = c.id;
  update public.carga_sat_ventas_lineas set resultado = null where carga_id = p_carga;
  return jsonb_build_object('partida', p.id, 'numero', p.numero, 'mes', p.mes, 'anio', p.anio);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['public.carga_sat_cuenta(bigint, text, text, text, text)', 'public.carga_sat_detalle_propuesto(text, bigint)',
                           'public.carga_sat_guardar_detalle(text, bigint, jsonb)', 'public.generar_facturas_sat(bigint)',
                           'public.generar_poliza_ventas_sat(bigint, date)', 'public.reversar_poliza_ventas_sat(bigint)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;

notify pgrst, 'reload schema';
select 'Carga Facturas SAT · detalle contable por factura y póliza de ventas instalados' as resultado;
