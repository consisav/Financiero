-- 773 · Órdenes de compra: cerrar el saldo que el proveedor ya no entregará, y reabrirlo.
--   Solo en órdenes recibidas en parte; la que no ha recibido nada se anula. La orden pasa a RECIBIDA y lo pendiente deja de esperarse.
--   No mueve inventario ni genera pólizas. Se puede ejecutar de nuevo.
alter table public.ordenes_compra add column if not exists saldo_cerrado boolean not null default false,
  add column if not exists saldo_cerrado_por text, add column if not exists saldo_cerrado_en timestamptz, add column if not exists saldo_cerrado_motivo text;

create or replace function public.recalcular_orden(p_orden bigint) returns void language plpgsql security definer set search_path = '' as $$
declare v_pend numeric; v_rec numeric;
begin
  select coalesce(sum(greatest(l.cantidad_aprobada - coalesce(r.recibido, 0), 0)) filter (where l.aprueba), 0), coalesce(sum(r.recibido), 0) into v_pend, v_rec
  from public.orden_compra_lineas l
  left join lateral (select sum(il.cantidad) as recibido from public.ingreso_lineas il join public.ingresos_compra i on i.id = il.ingreso_id and i.estado = 'APLICADO' where il.orden_linea_id = l.id) r on true
  where l.orden_id = p_orden;
  perform set_config('fin.orden', 'si', true);
  -- Si ya no queda nada recibido, el cierre del saldo pierde sentido.
  update public.ordenes_compra set estado = case when v_rec = 0 then 'AUTORIZADA' when v_pend > 0 and not saldo_cerrado then 'RECIBIDA PARCIAL' else 'RECIBIDA' end,
    saldo_cerrado = saldo_cerrado and v_rec > 0
  where id = p_orden and estado in ('AUTORIZADA', 'RECIBIDA PARCIAL', 'RECIBIDA');
  perform set_config('fin.orden', '', true);
end;
$$;

create or replace function public.com_orden_saldo(p_orden bigint, p_cerrar boolean, p_motivo text default null) returns text language plpgsql security definer set search_path = '' as $$
declare o public.ordenes_compra;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cerrar el saldo de una orden.'; end if;
  select * into o from public.ordenes_compra where id = p_orden for update;
  if o.id is null then raise exception 'La orden de compra no existe.'; end if;
  if p_cerrar then
    if o.estado <> 'RECIBIDA PARCIAL' then raise exception 'Solo se cierra el saldo de una orden recibida en parte. Si no ha llegado nada, anula la orden.'; end if;
    if nullif(trim(p_motivo), '') is null then raise exception 'Escribe por qué ya no se espera lo pendiente.'; end if;
    if exists (select 1 from public.ingresos_compra where orden_id = o.id and estado = 'VIGENTE') then raise exception 'La orden tiene un conteo sin aplicar: aplícalo o anúlalo primero.'; end if;
  elsif not o.saldo_cerrado then raise exception 'El saldo de la orden no está cerrado.'; end if;
  perform set_config('fin.orden', 'si', true);
  update public.ordenes_compra set saldo_cerrado = p_cerrar, saldo_cerrado_por = case when p_cerrar then public.com_quien_int() end, saldo_cerrado_en = case when p_cerrar then now() end,
    saldo_cerrado_motivo = case when p_cerrar then upper(trim(p_motivo)) end where id = o.id;
  perform public.recalcular_orden(o.id);
  return (select estado from public.ordenes_compra where id = o.id);
end;
$$;
revoke all on function public.com_orden_saldo(bigint, boolean, text) from public, anon;
grant execute on function public.com_orden_saldo(bigint, boolean, text) to authenticated;
notify pgrst, 'reload schema';
select 'Cierre del saldo de las órdenes de compra instalado.' as resultado;
