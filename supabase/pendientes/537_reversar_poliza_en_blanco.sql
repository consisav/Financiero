-- 537 · Importaciones: reversar la póliza «en blanco».
-- com_reversar_poliza(póliza, hasta, motivo) acepta un tercer nivel:
--   hasta = 'LIQUIDADA'  → quita del kardex las entradas de la póliza ingresada y la regresa a «Liquidada».
--   hasta = 'REGISTRADA' → además deshace la liquidación: vuelve a «Registrada» (conserva DUCA, mercancías, gastos y adjuntos).
--   hasta = 'EN BLANCO'  → reversa todo y borra lo relacionado con la póliza: la DUCA (contenido procesado, etapas y PDF),
--                          las mercancías con sus fotos, los gastos, los recibos y los documentos adjuntos. Quedan solo el número
--                          y el encabezado de la póliza, en «Registrada», para cargar todo de nuevo. No se puede deshacer.
-- Devuelve las rutas de los archivos para que la pantalla los quite del almacenamiento (no se borran las fotos que ya son la
-- imagen de un producto). No reversa si la póliza tiene partida contable vigente. Los precios de Ventas no se tocan.
-- Requiere los scripts 520, 521 y 523. Se puede ejecutar más de una vez.
set lock_timeout = '20s';

create or replace function public.com_reversar_poliza(p_id bigint, p_hasta text, p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.com_polizas; v_col record; v_n integer := 0; v_arch jsonb := '[]'::jsonb; v_fotos jsonb := '[]'::jsonb;
  v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para reversar pólizas.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribe el motivo de la reversión.'; end if;
  if p_hasta not in ('LIQUIDADA', 'REGISTRADA', 'EN BLANCO') then raise exception 'Indica hasta dónde reversar (LIQUIDADA, REGISTRADA o EN BLANCO).'; end if;
  select * into p from public.com_polizas where id = p_id for update;
  if p.id is null then raise exception 'La póliza no existe.'; end if;
  if p.estado = 'ANULADA' then raise exception 'La póliza % está anulada.', p.numero; end if;
  if p_hasta <> 'EN BLANCO' and p.estado not in ('LIQUIDADA', 'INGRESADA') then raise exception 'La póliza % está %: no hay procesos que reversar.', p.numero, lower(p.estado); end if;
  if p_hasta = 'LIQUIDADA' and p.estado <> 'INGRESADA' then raise exception 'La póliza % no ha ingresado a bodega.', p.numero; end if;
  if exists (select 1 from public.partidas_generadas g join public.partidas t on t.id = g.partida_id and t.estado = 'VIGENTE'
             where g.localidad_id = p.localidad_id and g.origen = 'IMPORTACIÓN' and g.referencia_id = p.id) then
    raise exception 'La póliza % tiene partida contable vigente: anúlala antes de reversar.', p.numero;
  end if;
  if p.estado = 'INGRESADA' then
    delete from public.inventario_movimientos where importacion_linea_id in (select id from public.com_poliza_lineas where poliza_id = p.id);
    get diagnostics v_n = row_count;
  end if;
  perform set_config('fin.comercio', 'si', true);
  update public.com_polizas set estado = case when p_hasta = 'EN BLANCO' then 'REGISTRADA' else p_hasta end, ingresada_por = null, ingresada_en = null,
    liquidada_por = case when p_hasta = 'LIQUIDADA' then liquidada_por end,
    liquidada_en = case when p_hasta = 'LIQUIDADA' then liquidada_en end,
    reversada_por = v_quien, reversada_en = now(), motivo_reversion = trim(p_motivo)
  where id = p.id;

  if p_hasta = 'EN BLANCO' then
    -- Archivos del bucket «comercio-exterior»: PDF de la DUCA, adjuntos, facturas de gastos y comprobantes de recibos.
    select coalesce(jsonb_agg(distinct r) filter (where r is not null and r <> ''), '[]'::jsonb) into v_arch from (
      select pdf_ruta r from public.com_ducas where poliza_id = p.id
      union all select pdf_ruta from public.com_poliza_adjuntos where poliza_id = p.id
      union all select to_jsonb(g) ->> 'xml_ruta' from public.com_gastos g where g.poliza_id = p.id
      union all select to_jsonb(g) ->> 'pdf_ruta' from public.com_gastos g where g.poliza_id = p.id
      union all select to_jsonb(c) ->> 'comprobante_ruta' from public.com_recibos c where c.poliza_id = p.id
      union all select to_jsonb(c) ->> 'factura_xml_ruta' from public.com_recibos c where c.poliza_id = p.id
      union all select to_jsonb(c) ->> 'factura_pdf_ruta' from public.com_recibos c where c.poliza_id = p.id) x;
    -- Fotos de las mercancías (bucket «productos»), salvo las que ya son la imagen de un producto.
    select coalesce(jsonb_agg(distinct l.foto_ruta), '[]'::jsonb) into v_fotos from public.com_poliza_lineas l
     where l.poliza_id = p.id and coalesce(l.foto_ruta, '') <> '' and not exists (select 1 from public.productos pr where pr.imagen_ruta = l.foto_ruta);

    delete from public.com_ducas where poliza_id = p.id;               -- con sus etapas (en cascada)
    delete from public.com_poliza_adjuntos where poliza_id = p.id;
    delete from public.com_recibos where poliza_id = p.id;             -- con sus líneas (en cascada)
    delete from public.com_gastos where poliza_id = p.id;
    delete from public.com_poliza_lineas where poliza_id = p.id;
    -- Totales de la liquidación en cero y sin número de DUCA (solo las columnas que existan).
    for v_col in select column_name from information_schema.columns where table_schema = 'public' and table_name = 'com_polizas'
              and column_name in ('fob_q', 'flete_q', 'seguro_q', 'cif_q', 'dai_q', 'iva_q', 'gastos_q', 'costo_total_q') loop
      execute format('update public.com_polizas set %I = 0 where id = $1', v_col.column_name) using p.id;
    end loop;
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'com_polizas' and column_name = 'duca') then
      update public.com_polizas set duca = null where id = p.id;
    end if;
  end if;
  perform set_config('fin.comercio', '', true);
  return jsonb_build_object('estado', case when p_hasta = 'EN BLANCO' then 'REGISTRADA' else p_hasta end, 'movimientos', v_n,
    'archivos', v_arch, 'fotos', v_fotos);
end;
$$;
revoke execute on function public.com_reversar_poliza(bigint, text, text) from public, anon;
grant execute on function public.com_reversar_poliza(bigint, text, text) to authenticated;

notify pgrst, 'reload schema';
