-- 522 · Importaciones: modificar un recibo de gastos pendiente de factura.
-- com_recibo_actualizar(recibo, datos, detalle, líneas, totales) cambia proveedor, NIT, fecha y hora, forma y referencia de
-- pago, observaciones y el detalle de gastos; sustituye su costo provisional en la póliza y aplica el costeo recalculado.
-- El número del recibo no cambia. Solo recibos PENDIENTES (los liquidados o anulados ya no se modifican) y nunca con
-- partida contable vigente. Requiere 521. Se puede ejecutar más de una vez.

create or replace function public.com_recibo_actualizar(p_recibo bigint, p_datos jsonb, p_detalle jsonb, p_lineas jsonb, p_totales jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.com_recibos; p public.com_polizas; v_total numeric := 0; x jsonb; v_i integer := 0; v_fecha timestamptz;
  v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para modificar recibos.'; end if;
  select * into r from public.com_recibos where id = p_recibo for update;
  if r.id is null then raise exception 'El recibo no existe.'; end if;
  if r.estado <> 'PENDIENTE' then raise exception 'El recibo % está %: ya no se puede modificar.', r.numero, lower(r.estado); end if;
  select * into p from public.com_polizas where id = r.poliza_id for update;
  perform public.com_validar_cambio_gastos(p);
  if coalesce(trim(p_datos->>'proveedor_nombre'), '') = '' then raise exception 'Elige el proveedor del recibo.'; end if;
  if jsonb_array_length(coalesce(p_detalle, '[]'::jsonb)) = 0 then raise exception 'Agrega el detalle de los gastos del recibo.'; end if;
  if exists (select 1 from jsonb_array_elements(p_detalle) d where coalesce((d->>'monto')::numeric, 0) <= 0) then raise exception 'Cada gasto del recibo debe tener monto.'; end if;
  select coalesce(sum((d->>'monto')::numeric), 0) into v_total from jsonb_array_elements(p_detalle) d;
  v_fecha := coalesce((p_datos->>'fecha')::timestamptz, r.fecha);

  update public.com_recibos set proveedor_id = (p_datos->>'proveedor_id')::bigint, proveedor_nombre = upper(trim(p_datos->>'proveedor_nombre')),
    nit = nullif(trim(p_datos->>'nit'), ''), fecha = v_fecha, total = v_total, forma_pago = nullif(p_datos->>'forma_pago', ''),
    referencia_pago = nullif(trim(p_datos->>'referencia_pago'), ''), observaciones = nullif(trim(p_datos->>'observaciones'), '')
  where id = r.id;

  perform set_config('fin.comercio', 'si', true);
  delete from public.com_recibo_lineas where recibo_id = r.id;
  delete from public.com_gastos where poliza_id = p.id and origen = 'RECIBO' and extras->>'recibo_id' = r.id::text;
  for x in select * from jsonb_array_elements(p_detalle) loop
    v_i := v_i + 1;
    insert into public.com_recibo_lineas (recibo_id, linea, tipo, descripcion, monto, al_costo)
    values (r.id, v_i, coalesce(nullif(x->>'tipo', ''), 'OTROS'), nullif(trim(x->>'descripcion'), ''), (x->>'monto')::numeric, coalesce((x->>'al_costo')::boolean, true));
    insert into public.com_gastos (poliza_id, tipo, proveedor, documento, fecha, monto_q, iva_q, al_costo, nit, moneda, origen, extras, registrado_por, proveedor_id)
    values (p.id, coalesce(nullif(x->>'tipo', ''), 'OTROS'), upper(trim(p_datos->>'proveedor_nombre')), 'RECIBO ' || r.numero, v_fecha::date, (x->>'monto')::numeric, 0,
            coalesce((x->>'al_costo')::boolean, true), nullif(trim(p_datos->>'nit'), ''), 'GTQ', 'RECIBO',
            jsonb_build_object('recibo_id', r.id, 'recibo_numero', r.numero, 'linea', v_i, 'provisional', true, 'detalle', x->>'descripcion'), v_quien, (p_datos->>'proveedor_id')::bigint);
  end loop;
  perform public.com_aplicar_costeo(p.id, p_lineas, p_totales);
  perform set_config('fin.comercio', '', true);
  return jsonb_build_object('id', r.id, 'numero', r.numero, 'total', v_total);
end;
$$;

revoke execute on function public.com_recibo_actualizar(bigint, jsonb, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.com_recibo_actualizar(bigint, jsonb, jsonb, jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';
select 'Importaciones · modificar recibos de gastos aplicado' as resultado;
