-- 527 · Exportaciones con las funciones de las importaciones:
--   · Gastos de exportación con su factura (XML FEL / PDF): NIT, serie, número, autorización y archivos.
--   · Fotografía de cada producto exportado (bucket privado «productos»).
--   · Cobros del cliente del exterior (com_exportacion_cobros) con su comprobante.
--   · Flujo Registrar → Costear → Despachar de bodega: com_costear_exportacion, com_salida_exportacion (estado DESPACHADA,
--     kardex «SALIDA - DESPACHO EXPORTACIÓN»), com_reversar_exportacion (con motivo) y com_anular_exportacion.
-- La DUCA de exportación usa com_ducas.exportacion_id (script 455). Requiere 455, 456 y 458. Se puede ejecutar más de una vez.
set lock_timeout = '20s';

-- ---------- Encabezado: anulación y reversión ----------
alter table public.com_exportaciones add column if not exists motivo_anulacion text;
alter table public.com_exportaciones add column if not exists anulada_por text;
alter table public.com_exportaciones add column if not exists anulada_en timestamptz;
alter table public.com_exportaciones add column if not exists motivo_reversion text;
alter table public.com_exportaciones add column if not exists reversada_por text;
alter table public.com_exportaciones add column if not exists reversada_en timestamptz;

-- ---------- Líneas: fotografía del producto ----------
alter table public.com_exportacion_lineas add column if not exists foto_ruta text;
comment on column public.com_exportacion_lineas.foto_ruta is 'Fotografía del producto exportado en el bucket privado productos.';

-- ---------- Gastos con factura ----------
alter table public.com_exportacion_gastos add column if not exists proveedor_id bigint;
alter table public.com_exportacion_gastos add column if not exists nit text;
alter table public.com_exportacion_gastos add column if not exists autorizacion text;
alter table public.com_exportacion_gastos add column if not exists serie text;
alter table public.com_exportacion_gastos add column if not exists numero_factura text;
alter table public.com_exportacion_gastos add column if not exists moneda text not null default 'GTQ';
alter table public.com_exportacion_gastos add column if not exists total_factura numeric(14, 2);
alter table public.com_exportacion_gastos add column if not exists origen text not null default 'MANUAL';
alter table public.com_exportacion_gastos add column if not exists extras jsonb not null default '{}'::jsonb;
alter table public.com_exportacion_gastos add column if not exists xml_ruta text;
alter table public.com_exportacion_gastos add column if not exists xml_nombre text;
alter table public.com_exportacion_gastos add column if not exists pdf_ruta text;
alter table public.com_exportacion_gastos add column if not exists pdf_nombre text;
alter table public.com_exportacion_gastos add column if not exists registrado_por text;
alter table public.com_exportacion_gastos add column if not exists registrado_en timestamptz not null default now();
create unique index if not exists com_exportacion_gastos_aut_uq on public.com_exportacion_gastos (upper(autorizacion)) where autorizacion is not null;
comment on column public.com_exportacion_gastos.origen is 'MANUAL, XML (archivo FEL) o PDF (factura leída del PDF o la foto).';

-- ---------- Cobros del cliente del exterior ----------
create table if not exists public.com_exportacion_cobros (
  id bigint generated always as identity primary key,
  exportacion_id bigint not null references public.com_exportaciones (id) on delete cascade,
  fecha date not null default current_date,
  forma_pago text not null default 'TRANSFERENCIA' check (forma_pago in ('TRANSFERENCIA', 'CARTA DE CRÉDITO', 'COBRANZA', 'DEPÓSITO', 'CHEQUE', 'OTRO')),
  referencia text, banco text,
  monto numeric(16, 2) not null check (monto > 0),
  tipo_cambio numeric(12, 6) not null default 1 check (tipo_cambio > 0),
  monto_q numeric(16, 2) not null default 0,
  comprobante_ruta text, comprobante_nombre text, observaciones text, usuario text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);
create index if not exists com_exportacion_cobros_exp on public.com_exportacion_cobros (exportacion_id);
comment on table public.com_exportacion_cobros is 'Cobros recibidos del cliente del exterior por una exportación (en la moneda de la exportación y en quetzales).';
do $$
begin
  execute 'alter table public.com_exportacion_cobros enable row level security';
  execute 'drop policy if exists "com_exportacion_cobros: leer" on public.com_exportacion_cobros';
  execute 'create policy "com_exportacion_cobros: leer" on public.com_exportacion_cobros for select to authenticated using (true)';
  execute 'drop policy if exists "com_exportacion_cobros: crear" on public.com_exportacion_cobros';
  execute 'create policy "com_exportacion_cobros: crear" on public.com_exportacion_cobros for insert to authenticated with check (public.puede_editar_catalogos())';
  execute 'drop policy if exists "com_exportacion_cobros: modificar" on public.com_exportacion_cobros';
  execute 'create policy "com_exportacion_cobros: modificar" on public.com_exportacion_cobros for update to authenticated using (public.puede_editar_catalogos()) with check (public.puede_editar_catalogos())';
  execute 'drop policy if exists "com_exportacion_cobros: quitar" on public.com_exportacion_cobros';
  execute 'create policy "com_exportacion_cobros: quitar" on public.com_exportacion_cobros for delete to authenticated using (public.puede_editar_catalogos())';
  execute 'drop trigger if exists com_exportacion_cobros_auditar on public.com_exportacion_cobros';
  execute 'create trigger com_exportacion_cobros_auditar before insert or update on public.com_exportacion_cobros for each row execute function public.auditar()';
end;
$$;

-- ---------- Costear: costo de cada línea, gastos y flete a cargo del exportador ----------
-- p_lineas: [{ id, costo_unitario_q }]; p_flete_q: flete y seguro que paga el exportador (según el Incoterm).
create or replace function public.com_costear_exportacion(p_id bigint, p_lineas jsonb, p_flete_q numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.com_exportaciones; e jsonb; v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para costear exportaciones.'; end if;
  select * into x from public.com_exportaciones where id = p_id for update;
  if x.id is null then raise exception 'La exportación no existe.'; end if;
  if x.estado <> 'REGISTRADA' then raise exception 'La exportación % está %: ya no se costea.', x.numero, lower(x.estado); end if;
  if x.inventario_en is not null then raise exception 'La exportación % ya salió de la bodega.', x.numero; end if;
  if not exists (select 1 from public.com_exportacion_lineas where exportacion_id = x.id) then raise exception 'Agrega los productos de la exportación.'; end if;
  for e in select * from jsonb_array_elements(coalesce(p_lineas, '[]'::jsonb)) loop
    if coalesce((e->>'costo_unitario_q')::numeric, 0) < 0 then raise exception 'El costo no puede ser negativo.'; end if;
    update public.com_exportacion_lineas set costo_unitario_q = round(coalesce((e->>'costo_unitario_q')::numeric, 0), 4),
      costo_q = round(cantidad * coalesce((e->>'costo_unitario_q')::numeric, 0), 2)
    where id = (e->>'id')::bigint and exportacion_id = x.id;
  end loop;
  update public.com_exportaciones set
    costo_q = (select coalesce(sum(costo_q), 0) from public.com_exportacion_lineas where exportacion_id = x.id),
    gastos_q = (select coalesce(sum(monto_q), 0) from public.com_exportacion_gastos where exportacion_id = x.id),
    flete_cargo_q = round(greatest(coalesce(p_flete_q, 0), 0), 2), costeada_por = v_quien, costeada_en = now()
  where id = x.id returning * into x;
  return jsonb_build_object('costo_q', x.costo_q, 'gastos_q', x.gastos_q, 'flete_cargo_q', x.flete_cargo_q);
end;
$$;
revoke execute on function public.com_costear_exportacion(bigint, jsonb, numeric) from public, anon;
grant execute on function public.com_costear_exportacion(bigint, jsonb, numeric) to authenticated;

-- ---------- Despacho de bodega: salida al costo, queda DESPACHADA ----------
create or replace function public.com_salida_exportacion(p_id bigint, p_bodega bigint) returns integer
language plpgsql security definer set search_path = '' as $$
declare x public.com_exportaciones; v_n integer; v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para dar salida al inventario.'; end if;
  select * into x from public.com_exportaciones where id = p_id for update;
  if x.id is null then raise exception 'La exportación no existe.'; end if;
  if x.estado = 'ANULADA' then raise exception 'La exportación está anulada.'; end if;
  if x.inventario_en is not null then raise exception 'La exportación % ya salió de la bodega.', x.numero; end if;
  if p_bodega is null or not exists (select 1 from public.bodegas b where b.id = p_bodega and b.localidad_id = x.localidad_id) then raise exception 'Elige la bodega de salida.'; end if;
  if not exists (select 1 from public.com_exportacion_lineas l where l.exportacion_id = x.id and l.producto_id is not null) then
    raise exception 'La exportación no tiene productos del inventario (vincula el producto en cada línea).';
  end if;
  update public.com_exportacion_lineas l set costo_unitario_q = coalesce(r.precio_costo, 0), costo_q = round(l.cantidad * coalesce(r.precio_costo, 0), 2)
  from public.productos r where r.id = l.producto_id and l.exportacion_id = x.id and l.costo_unitario_q = 0;
  insert into public.inventario_movimientos (organizacion_id, localidad_id, producto_id, bodega_id, fecha, cantidad, costo_unitario, origen, lote, usuario, exportacion_linea_id, documento_fisico, observaciones)
  select x.organizacion_id, x.localidad_id, l.producto_id, p_bodega, current_date, -l.cantidad, l.costo_unitario_q, 'EXPORTACIÓN', '', v_quien, l.id,
         coalesce(x.duca, 'EXPORTACIÓN ' || x.numero), 'DESPACHO EXPORTACIÓN ' || x.numero || ' · ' || x.cliente_nombre || ' · ' || x.pais_destino
  from public.com_exportacion_lineas l where l.exportacion_id = x.id and l.producto_id is not null;
  get diagnostics v_n = row_count;
  update public.com_exportaciones set bodega_id = p_bodega, inventario_por = v_quien, inventario_en = now(), estado = 'DESPACHADA',
    costo_q = (select coalesce(sum(costo_q), 0) from public.com_exportacion_lineas where exportacion_id = x.id)
  where id = x.id;
  return v_n;
end;
$$;

create or replace function public.com_revertir_salida_exportacion(p_id bigint) returns integer
language plpgsql security definer set search_path = '' as $$
declare x public.com_exportaciones; v_n integer;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para revertir la salida.'; end if;
  select * into x from public.com_exportaciones where id = p_id for update;
  if x.inventario_en is null then raise exception 'La exportación no ha salido de la bodega.'; end if;
  if exists (select 1 from public.partidas_generadas g join public.partidas p on p.id = g.partida_id and p.estado = 'VIGENTE'
             where g.localidad_id = x.localidad_id and g.origen = 'EXPORTACIÓN' and g.referencia_id = x.id) then
    raise exception 'La exportación ya tiene partida contable: anúlala antes de revertir la salida.';
  end if;
  delete from public.inventario_movimientos where exportacion_linea_id in (select id from public.com_exportacion_lineas where exportacion_id = x.id);
  get diagnostics v_n = row_count;
  update public.com_exportaciones set inventario_por = null, inventario_en = null, estado = case when estado = 'DESPACHADA' then 'REGISTRADA' else estado end where id = x.id;
  return v_n;
end;
$$;

-- ---------- Reversar: solo el despacho (queda costeada) o todos los procesos (vuelve a registrada sin costeo) ----------
create or replace function public.com_reversar_exportacion(p_id bigint, p_hasta text, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x public.com_exportaciones; v_mov integer := 0; v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para reversar exportaciones.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribe el motivo de la reversión.'; end if;
  if p_hasta not in ('COSTEADA', 'REGISTRADA') then raise exception 'Opción de reversión no válida.'; end if;
  select * into x from public.com_exportaciones where id = p_id for update;
  if x.id is null then raise exception 'La exportación no existe.'; end if;
  if x.estado = 'ANULADA' then raise exception 'La exportación está anulada.'; end if;
  if p_hasta = 'COSTEADA' and x.inventario_en is null then raise exception 'La exportación no ha salido de la bodega.'; end if;
  if x.inventario_en is null and x.costeada_en is null then raise exception 'La exportación no tiene procesos que reversar.'; end if;
  if exists (select 1 from public.partidas_generadas g join public.partidas p on p.id = g.partida_id and p.estado = 'VIGENTE'
             where g.localidad_id = x.localidad_id and g.origen = 'EXPORTACIÓN' and g.referencia_id = x.id) then
    raise exception 'La exportación tiene partida contable vigente: anúlala antes de reversar.';
  end if;
  if x.inventario_en is not null then
    delete from public.inventario_movimientos where exportacion_linea_id in (select id from public.com_exportacion_lineas where exportacion_id = x.id);
    get diagnostics v_mov = row_count;
  end if;
  update public.com_exportaciones set inventario_por = null, inventario_en = null, estado = 'REGISTRADA',
    costeada_por = case when p_hasta = 'REGISTRADA' then null else costeada_por end,
    costeada_en = case when p_hasta = 'REGISTRADA' then null else costeada_en end,
    motivo_reversion = trim(p_motivo), reversada_por = v_quien, reversada_en = now()
  where id = x.id;
  return jsonb_build_object('movimientos', v_mov);
end;
$$;
revoke execute on function public.com_reversar_exportacion(bigint, text, text) from public, anon;
grant execute on function public.com_reversar_exportacion(bigint, text, text) to authenticated;

-- ---------- Anular (solo sin salida de bodega) ----------
create or replace function public.com_anular_exportacion(p_id bigint, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $$
declare x public.com_exportaciones; v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para anular exportaciones.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribe el motivo de la anulación.'; end if;
  select * into x from public.com_exportaciones where id = p_id for update;
  if x.id is null then raise exception 'La exportación no existe.'; end if;
  if x.estado = 'ANULADA' then raise exception 'La exportación ya está anulada.'; end if;
  if x.inventario_en is not null then raise exception 'La exportación ya salió de la bodega: reversa el despacho antes de anularla.'; end if;
  update public.com_exportaciones set estado = 'ANULADA', motivo_anulacion = trim(p_motivo), anulada_por = v_quien, anulada_en = now() where id = x.id;
end;
$$;
revoke execute on function public.com_anular_exportacion(bigint, text) from public, anon;
grant execute on function public.com_anular_exportacion(bigint, text) to authenticated;

-- Despachos anteriores: el estado acompaña a la salida de bodega.
update public.com_exportaciones set estado = 'DESPACHADA' where inventario_en is not null and estado = 'REGISTRADA';
update public.inventario_movimientos m set observaciones = 'DESPACHO ' || m.observaciones
 where m.origen = 'EXPORTACIÓN' and m.observaciones like 'EXPORTACIÓN %';

notify pgrst, 'reload schema';
select 'Exportaciones: gastos con factura, fotos, cobros, costeo, despacho, reversión y anulación aplicado' as resultado;
