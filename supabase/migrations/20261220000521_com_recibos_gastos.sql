-- 521 · Importaciones: recibos de gastos (pagos a proveedores que todavía no envían su factura).
-- Cada recibo pertenece a una póliza (DUCA) y se numera desde 1 dentro de ella. Su detalle entra a los gastos de la póliza
-- como costo PROVISIONAL (origen RECIBO); al llegar la factura, «Liquidar con factura» sustituye ese costo provisional por
-- el de la factura (base sin IVA, repartida entre las líneas del recibo) y recalcula el costo de la póliza.
-- Si la póliza ya ingresó a bodega, también se actualiza el costo unitario de sus entradas en el kardex.
-- com_gastos_actualizar ahora acepta pólizas INGRESADAS (y actualiza el kardex). Nada se cambia con partida contable vigente.
-- Requiere 514-517 (gastos con factura). Se puede ejecutar más de una vez.
set lock_timeout = '20s';

create table if not exists public.com_recibos (
  id bigint generated always as identity primary key,
  organizacion_id bigint references public.organizaciones (id) on delete cascade,
  localidad_id bigint not null references public.localidades (id) on delete cascade,
  poliza_id bigint not null references public.com_polizas (id) on delete cascade,
  numero integer not null,
  proveedor_id bigint, proveedor_nombre text not null, nit text,
  fecha timestamptz not null default now(), usuario text,
  total numeric(16, 2) not null default 0,
  forma_pago text check (forma_pago is null or forma_pago in ('TRANSFERENCIA', 'DEPÓSITO', 'CHEQUE', 'EFECTIVO', 'TARJETA')),
  referencia_pago text, comprobante_ruta text, comprobante_nombre text,
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'LIQUIDADO', 'ANULADO')),
  observaciones text,
  factura_serie text, factura_numero text, factura_autorizacion text, factura_fecha date, factura_total numeric(16, 2), factura_iva numeric(16, 2),
  factura_xml_ruta text, factura_xml_nombre text, factura_pdf_ruta text, factura_pdf_nombre text,
  liquidado_por text, liquidado_en timestamptz, anulado_por text, anulado_en timestamptz, motivo_anulacion text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (poliza_id, numero)
);
create index if not exists com_recibos_localidad on public.com_recibos (localidad_id, poliza_id);
comment on table public.com_recibos is 'Recibos de gastos de importación pagados al proveedor, pendientes o liquidados con su factura.';

create table if not exists public.com_recibo_lineas (
  id bigint generated always as identity primary key,
  recibo_id bigint not null references public.com_recibos (id) on delete cascade,
  linea integer not null,
  tipo text not null, descripcion text,
  monto numeric(16, 2) not null check (monto > 0),
  al_costo boolean not null default true
);
create index if not exists com_recibo_lineas_recibo on public.com_recibo_lineas (recibo_id);

alter table public.com_recibos enable row level security;
alter table public.com_recibo_lineas enable row level security;
drop trigger if exists com_recibos_auditar on public.com_recibos;
create trigger com_recibos_auditar before insert or update on public.com_recibos for each row execute function public.auditar();
drop policy if exists "com_recibos: leer" on public.com_recibos;
create policy "com_recibos: leer" on public.com_recibos for select to authenticated using (true);
drop policy if exists "com_recibos: modificar" on public.com_recibos;
create policy "com_recibos: modificar" on public.com_recibos for update to authenticated using (public.puede_editar_catalogos()) with check (public.puede_editar_catalogos());
drop policy if exists "com_recibo_lineas: leer" on public.com_recibo_lineas;
create policy "com_recibo_lineas: leer" on public.com_recibo_lineas for select to authenticated using (true);
grant select, update on public.com_recibos to authenticated;
grant select on public.com_recibo_lineas to authenticated;

-- Costeo recalculado en la pantalla: líneas y totales de la póliza; en una póliza ingresada, también el costo del kardex.
create or replace function public.com_aplicar_costeo(p_id bigint, p_lineas jsonb, p_totales jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare v_estado text; x jsonb;
begin
  select estado into v_estado from public.com_polizas where id = p_id;
  if v_estado not in ('LIQUIDADA', 'INGRESADA') then return; end if;
  perform set_config('fin.comercio', 'si', true);
  for x in select * from jsonb_array_elements(coalesce(p_lineas, '[]'::jsonb)) loop
    update public.com_poliza_lineas set gastos_q = (x->>'gastos_q')::numeric, costo_total_q = (x->>'costo_total_q')::numeric, costo_unitario_q = (x->>'costo_unitario_q')::numeric
     where id = (x->>'id')::bigint and poliza_id = p_id;
  end loop;
  if p_totales is not null and p_totales ? 'costo_total_q' then
    update public.com_polizas set gastos_q = (p_totales->>'gastos_q')::numeric, costo_total_q = (p_totales->>'costo_total_q')::numeric where id = p_id;
  end if;
  if v_estado = 'INGRESADA' then
    update public.inventario_movimientos m set costo_unitario = l.costo_unitario_q
      from public.com_poliza_lineas l where l.poliza_id = p_id and m.importacion_linea_id = l.id and m.costo_unitario is distinct from l.costo_unitario_q;
  end if;
end;
$$;
revoke execute on function public.com_aplicar_costeo(bigint, jsonb, jsonb) from public, anon, authenticated;

create or replace function public.com_validar_cambio_gastos(p public.com_polizas)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p.id is null then raise exception 'La póliza no existe.'; end if;
  if p.estado not in ('REGISTRADA', 'LIQUIDADA', 'INGRESADA') then raise exception 'La póliza % está %: sus gastos ya no cambian.', p.numero, lower(p.estado); end if;
  if p.estado <> 'REGISTRADA' and exists (select 1 from public.partidas_generadas g join public.partidas t on t.id = g.partida_id and t.estado = 'VIGENTE'
      where g.localidad_id = p.localidad_id and g.origen = 'IMPORTACIÓN' and g.referencia_id = p.id) then
    raise exception 'La póliza % ya tiene partida contable: anúlala antes de cambiar sus gastos.', p.numero;
  end if;
end;
$$;
revoke execute on function public.com_validar_cambio_gastos(public.com_polizas) from public, anon, authenticated;

-- Gastos de la póliza (pantalla Gastos): igual que en 517, ahora también con la póliza INGRESADA (actualiza el kardex).
create or replace function public.com_gastos_actualizar(p_poliza bigint, p_nuevos jsonb, p_quitar bigint[], p_lineas jsonb, p_totales jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare p public.com_polizas; x jsonb; v_n integer := 0; v_q integer := 0;
  v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para cambiar los gastos de la póliza.'; end if;
  select * into p from public.com_polizas where id = p_poliza for update;
  perform public.com_validar_cambio_gastos(p);
  perform set_config('fin.comercio', 'si', true);
  if p_quitar is not null and array_length(p_quitar, 1) > 0 then
    if exists (select 1 from public.com_gastos where poliza_id = p.id and id = any (p_quitar) and origen = 'RECIBO' and coalesce((extras->>'provisional')::boolean, false)) then
      raise exception 'Un gasto provisional de recibo se quita anulando el recibo (Registros › Recibos de gastos).';
    end if;
    delete from public.com_gastos where poliza_id = p.id and id = any (p_quitar);
    get diagnostics v_q = row_count;
  end if;
  for x in select * from jsonb_array_elements(coalesce(p_nuevos, '[]'::jsonb)) loop
    insert into public.com_gastos (poliza_id, tipo, proveedor, documento, fecha, monto_q, iva_q, al_costo, nit, autorizacion, serie, numero_factura, moneda,
      total_factura, origen, extras, xml_ruta, xml_nombre, pdf_ruta, pdf_nombre, registrado_por, proveedor_id)
    values (p.id, x->>'tipo', x->>'proveedor', x->>'documento', coalesce((x->>'fecha')::date, current_date), (x->>'monto_q')::numeric, coalesce((x->>'iva_q')::numeric, 0),
      coalesce((x->>'al_costo')::boolean, true), x->>'nit', x->>'autorizacion', x->>'serie', x->>'numero_factura', coalesce(x->>'moneda', 'GTQ'),
      (x->>'total_factura')::numeric, coalesce(x->>'origen', 'MANUAL'), coalesce(x->'extras', '{}'::jsonb), x->>'xml_ruta', x->>'xml_nombre', x->>'pdf_ruta', x->>'pdf_nombre', v_quien, (x->>'proveedor_id')::bigint);
    v_n := v_n + 1;
  end loop;
  perform public.com_aplicar_costeo(p.id, p_lineas, p_totales);
  perform set_config('fin.comercio', '', true);
  return v_n + v_q;
end;
$$;
revoke execute on function public.com_gastos_actualizar(bigint, jsonb, bigint[], jsonb, jsonb) from public, anon;
grant execute on function public.com_gastos_actualizar(bigint, jsonb, bigint[], jsonb, jsonb) to authenticated;

-- Registrar un recibo: encabezado, detalle y su costo provisional en los gastos de la póliza.
create or replace function public.com_recibo_registrar(p_poliza bigint, p_recibo jsonb, p_detalle jsonb, p_lineas jsonb, p_totales jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p public.com_polizas; v_id bigint; v_num integer; v_total numeric := 0; x jsonb; v_i integer := 0; v_fecha timestamptz;
  v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para registrar recibos.'; end if;
  select * into p from public.com_polizas where id = p_poliza for update;
  perform public.com_validar_cambio_gastos(p);
  if coalesce(trim(p_recibo->>'proveedor_nombre'), '') = '' then raise exception 'Elige el proveedor del recibo.'; end if;
  if jsonb_array_length(coalesce(p_detalle, '[]'::jsonb)) = 0 then raise exception 'Agrega el detalle de los gastos del recibo.'; end if;
  select coalesce(sum((d->>'monto')::numeric), 0) into v_total from jsonb_array_elements(p_detalle) d;
  if v_total <= 0 then raise exception 'El total del recibo debe ser mayor que cero.'; end if;
  perform pg_advisory_xact_lock(5210, p.id::integer);
  select coalesce(max(numero), 0) + 1 into v_num from public.com_recibos where poliza_id = p.id;
  v_fecha := coalesce((p_recibo->>'fecha')::timestamptz, now());
  insert into public.com_recibos (organizacion_id, localidad_id, poliza_id, numero, proveedor_id, proveedor_nombre, nit, fecha, usuario, total, forma_pago, referencia_pago, observaciones)
  values (p.organizacion_id, p.localidad_id, p.id, v_num, (p_recibo->>'proveedor_id')::bigint, upper(trim(p_recibo->>'proveedor_nombre')), nullif(trim(p_recibo->>'nit'), ''),
          v_fecha, v_quien, v_total, nullif(p_recibo->>'forma_pago', ''), nullif(trim(p_recibo->>'referencia_pago'), ''), nullif(trim(p_recibo->>'observaciones'), ''))
  returning id into v_id;
  perform set_config('fin.comercio', 'si', true);
  for x in select * from jsonb_array_elements(p_detalle) loop
    v_i := v_i + 1;
    insert into public.com_recibo_lineas (recibo_id, linea, tipo, descripcion, monto, al_costo)
    values (v_id, v_i, coalesce(nullif(x->>'tipo', ''), 'OTROS'), nullif(trim(x->>'descripcion'), ''), (x->>'monto')::numeric, coalesce((x->>'al_costo')::boolean, true));
    insert into public.com_gastos (poliza_id, tipo, proveedor, documento, fecha, monto_q, iva_q, al_costo, nit, moneda, origen, extras, registrado_por, proveedor_id)
    values (p.id, coalesce(nullif(x->>'tipo', ''), 'OTROS'), upper(trim(p_recibo->>'proveedor_nombre')), 'RECIBO ' || v_num, v_fecha::date, (x->>'monto')::numeric, 0,
            coalesce((x->>'al_costo')::boolean, true), nullif(trim(p_recibo->>'nit'), ''), 'GTQ', 'RECIBO',
            jsonb_build_object('recibo_id', v_id, 'recibo_numero', v_num, 'linea', v_i, 'provisional', true, 'detalle', x->>'descripcion'), v_quien, (p_recibo->>'proveedor_id')::bigint);
  end loop;
  perform public.com_aplicar_costeo(p.id, p_lineas, p_totales);
  perform set_config('fin.comercio', '', true);
  return jsonb_build_object('id', v_id, 'numero', v_num, 'total', v_total);
end;
$$;

-- Liquidar el recibo con la factura del proveedor: el costo provisional se sustituye por el de la factura.
-- p_gastos: los gastos de la factura ya repartidos por la pantalla (uno por línea del recibo).
create or replace function public.com_recibo_liquidar(p_recibo bigint, p_factura jsonb, p_gastos jsonb, p_lineas jsonb, p_totales jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare r public.com_recibos; p public.com_polizas; x jsonb; v_n integer := 0;
  v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para liquidar recibos.'; end if;
  select * into r from public.com_recibos where id = p_recibo for update;
  if r.id is null then raise exception 'El recibo no existe.'; end if;
  if r.estado <> 'PENDIENTE' then raise exception 'El recibo % está %.', r.numero, lower(r.estado); end if;
  select * into p from public.com_polizas where id = r.poliza_id for update;
  perform public.com_validar_cambio_gastos(p);
  if coalesce(trim(p_factura->>'numero'), '') = '' then raise exception 'Escribe el número de la factura.'; end if;
  if coalesce((p_factura->>'total')::numeric, 0) <= 0 then raise exception 'Escribe el total de la factura.'; end if;
  if jsonb_array_length(coalesce(p_gastos, '[]'::jsonb)) = 0 then raise exception 'Faltan los gastos de la factura.'; end if;
  perform set_config('fin.comercio', 'si', true);
  delete from public.com_gastos where poliza_id = p.id and origen = 'RECIBO' and extras->>'recibo_id' = r.id::text;
  for x in select * from jsonb_array_elements(p_gastos) loop
    insert into public.com_gastos (poliza_id, tipo, proveedor, documento, fecha, monto_q, iva_q, al_costo, nit, autorizacion, serie, numero_factura, moneda,
      total_factura, origen, extras, xml_ruta, xml_nombre, pdf_ruta, pdf_nombre, registrado_por, proveedor_id)
    values (p.id, x->>'tipo', r.proveedor_nombre, x->>'documento', coalesce((p_factura->>'fecha')::date, current_date), (x->>'monto_q')::numeric, coalesce((x->>'iva_q')::numeric, 0),
      coalesce((x->>'al_costo')::boolean, true), coalesce(nullif(p_factura->>'nit', ''), r.nit), nullif(p_factura->>'autorizacion', ''), nullif(p_factura->>'serie', ''), p_factura->>'numero', 'GTQ',
      (p_factura->>'total')::numeric, 'RECIBO', jsonb_build_object('recibo_id', r.id, 'recibo_numero', r.numero, 'linea', (x->>'linea')::integer, 'provisional', false, 'detalle', x->>'detalle'),
      nullif(p_factura->>'xml_ruta', ''), nullif(p_factura->>'xml_nombre', ''), nullif(p_factura->>'pdf_ruta', ''), nullif(p_factura->>'pdf_nombre', ''), v_quien, r.proveedor_id);
    v_n := v_n + 1;
  end loop;
  update public.com_recibos set estado = 'LIQUIDADO', factura_serie = nullif(p_factura->>'serie', ''), factura_numero = p_factura->>'numero',
    factura_autorizacion = nullif(p_factura->>'autorizacion', ''), factura_fecha = (p_factura->>'fecha')::date, factura_total = (p_factura->>'total')::numeric,
    factura_iva = coalesce((p_factura->>'iva')::numeric, 0), factura_xml_ruta = nullif(p_factura->>'xml_ruta', ''), factura_xml_nombre = nullif(p_factura->>'xml_nombre', ''),
    factura_pdf_ruta = nullif(p_factura->>'pdf_ruta', ''), factura_pdf_nombre = nullif(p_factura->>'pdf_nombre', ''), liquidado_por = v_quien, liquidado_en = now()
  where id = r.id;
  perform public.com_aplicar_costeo(p.id, p_lineas, p_totales);
  perform set_config('fin.comercio', '', true);
  return v_n;
end;
$$;

-- Anular un recibo pendiente: se quita su costo provisional de la póliza.
create or replace function public.com_recibo_anular(p_recibo bigint, p_motivo text, p_lineas jsonb, p_totales jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.com_recibos; p public.com_polizas;
  v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para anular recibos.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribe el motivo de la anulación.'; end if;
  select * into r from public.com_recibos where id = p_recibo for update;
  if r.id is null then raise exception 'El recibo no existe.'; end if;
  if r.estado <> 'PENDIENTE' then raise exception 'Solo se anula un recibo pendiente (el recibo % está %).', r.numero, lower(r.estado); end if;
  select * into p from public.com_polizas where id = r.poliza_id for update;
  perform public.com_validar_cambio_gastos(p);
  perform set_config('fin.comercio', 'si', true);
  delete from public.com_gastos where poliza_id = p.id and origen = 'RECIBO' and extras->>'recibo_id' = r.id::text;
  update public.com_recibos set estado = 'ANULADO', anulado_por = v_quien, anulado_en = now(), motivo_anulacion = trim(p_motivo) where id = r.id;
  perform public.com_aplicar_costeo(p.id, p_lineas, p_totales);
  perform set_config('fin.comercio', '', true);
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['public.com_recibo_registrar(bigint, jsonb, jsonb, jsonb, jsonb)', 'public.com_recibo_liquidar(bigint, jsonb, jsonb, jsonb, jsonb)',
                           'public.com_recibo_anular(bigint, text, jsonb, jsonb)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
select 'Importaciones · recibos de gastos aplicado' as resultado;
