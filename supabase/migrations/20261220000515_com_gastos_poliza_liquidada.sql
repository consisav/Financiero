-- 515 · Importaciones: gastos con factura también en pólizas LIQUIDADAS.
-- Las facturas de gastos en el país (aduana hasta la bodega) llegan después de liquidar. Esta función
-- registra o quita gastos de una póliza REGISTRADA o LIQUIDADA; si está liquidada, guarda en el mismo paso
-- el costo recalculado de cada línea y de la póliza. No se permite si la póliza ya entró a bodega o si ya
-- tiene partida contable vigente (ese costo ya se usó). Requiere el script 514. Se puede ejecutar más de una vez.
create or replace function public.com_gastos_actualizar(p_poliza bigint, p_nuevos jsonb, p_quitar bigint[], p_lineas jsonb, p_totales jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare p public.com_polizas; x jsonb; v_n integer := 0; v_q integer := 0;
  v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para cambiar los gastos de la póliza.'; end if;
  select * into p from public.com_polizas where id = p_poliza for update;
  if p.id is null then raise exception 'La póliza no existe.'; end if;
  if p.estado not in ('REGISTRADA', 'LIQUIDADA') then raise exception 'La póliza % está %: sus gastos ya no cambian.', p.numero, lower(p.estado); end if;
  if p.estado = 'LIQUIDADA' and exists (select 1 from public.partidas_generadas g join public.partidas t on t.id = g.partida_id and t.estado = 'VIGENTE'
      where g.localidad_id = p.localidad_id and g.origen = 'IMPORTACIÓN' and g.referencia_id = p.id) then
    raise exception 'La póliza % ya tiene partida contable: anúlala antes de cambiar sus gastos.', p.numero;
  end if;
  perform set_config('fin.comercio', 'si', true);
  if p_quitar is not null and array_length(p_quitar, 1) > 0 then
    delete from public.com_gastos where poliza_id = p.id and id = any (p_quitar);
    get diagnostics v_q = row_count;
  end if;
  for x in select * from jsonb_array_elements(coalesce(p_nuevos, '[]'::jsonb)) loop
    insert into public.com_gastos (poliza_id, tipo, proveedor, documento, fecha, monto_q, iva_q, al_costo, nit, autorizacion, serie, numero_factura, moneda,
      total_factura, origen, extras, xml_ruta, xml_nombre, pdf_ruta, pdf_nombre, registrado_por)
    values (p.id, x->>'tipo', x->>'proveedor', x->>'documento', coalesce((x->>'fecha')::date, current_date), (x->>'monto_q')::numeric, coalesce((x->>'iva_q')::numeric, 0),
      coalesce((x->>'al_costo')::boolean, true), x->>'nit', x->>'autorizacion', x->>'serie', x->>'numero_factura', coalesce(x->>'moneda', 'GTQ'),
      (x->>'total_factura')::numeric, coalesce(x->>'origen', 'MANUAL'), coalesce(x->'extras', '{}'::jsonb), x->>'xml_ruta', x->>'xml_nombre', x->>'pdf_ruta', x->>'pdf_nombre', v_quien);
    v_n := v_n + 1;
  end loop;
  if p.estado = 'LIQUIDADA' then
    for x in select * from jsonb_array_elements(coalesce(p_lineas, '[]'::jsonb)) loop
      update public.com_poliza_lineas set gastos_q = (x->>'gastos_q')::numeric, costo_total_q = (x->>'costo_total_q')::numeric, costo_unitario_q = (x->>'costo_unitario_q')::numeric
       where id = (x->>'id')::bigint and poliza_id = p.id;
    end loop;
    update public.com_polizas set gastos_q = (p_totales->>'gastos_q')::numeric, costo_total_q = (p_totales->>'costo_total_q')::numeric where id = p.id;
  end if;
  perform set_config('fin.comercio', '', true);
  return v_n + v_q;
end;
$$;
revoke execute on function public.com_gastos_actualizar(bigint, jsonb, bigint[], jsonb, jsonb) from public, anon;
grant execute on function public.com_gastos_actualizar(bigint, jsonb, bigint[], jsonb, jsonb) to authenticated;

notify pgrst, 'reload schema';
select 'Importaciones · gastos con factura en pólizas liquidadas aplicado' as resultado;
