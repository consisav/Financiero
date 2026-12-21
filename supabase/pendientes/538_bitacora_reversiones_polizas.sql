-- 538 · Importaciones: bitácora de reversiones y eliminaciones de pólizas, con restauración.
--   com_bitacora_reversiones: cada reversión guarda quién, cuándo, el motivo, el nivel (solo ingreso, procesos o póliza en
--     blanco), las partes que se quitaron y una FOTO completa de la póliza antes del cambio: encabezado con su liquidación,
--     movimientos del kardex, DUCA con sus etapas, mercancías, gastos, recibos con sus líneas y documentos adjuntos.
--   com_poliza_foto(póliza): arma esa foto.
--   com_reversar_poliza(póliza, hasta, motivo): igual que en el script 537, pero antes guarda la foto en la bitácora y ya no
--     pide borrar los archivos (PDF, XML y fotos se conservan para poder restaurar).
--   com_restaurar_reversion(bitácora, motivo): devuelve la póliza al estado de la foto con todos sus cálculos y documentos
--     (reemplaza lo que tenga ahora; ese estado actual también queda en la bitácora, así que la restauración se puede deshacer).
-- Requiere los scripts 520, 521, 523 y 537. Se puede ejecutar más de una vez.
set lock_timeout = '20s';

create table if not exists public.com_bitacora_reversiones (
  id bigint generated always as identity primary key,
  organizacion_id bigint,
  localidad_id bigint not null,
  poliza_id bigint references public.com_polizas (id) on delete set null,
  poliza_numero integer,
  duca text,
  proveedor text,
  accion text not null default 'REVERSIÓN' check (accion in ('REVERSIÓN', 'RESTAURACIÓN')),
  nivel text,
  estado_antes text,
  estado_despues text,
  partes jsonb not null default '[]'::jsonb,
  totales jsonb not null default '{}'::jsonb,
  motivo text,
  usuario text,
  fecha timestamptz not null default now(),
  foto jsonb not null,
  restaurada_por text,
  restaurada_en timestamptz,
  restaurada_motivo text
);
create index if not exists com_bitacora_reversiones_loc on public.com_bitacora_reversiones (localidad_id, fecha desc);
create index if not exists com_bitacora_reversiones_poliza on public.com_bitacora_reversiones (poliza_id, fecha desc);
comment on table public.com_bitacora_reversiones is 'Bitácora de reversiones y eliminaciones de pólizas de importación con la foto del estado anterior para restaurarlo.';
alter table public.com_bitacora_reversiones enable row level security;
drop policy if exists "com_bitacora_reversiones: leer" on public.com_bitacora_reversiones;
create policy "com_bitacora_reversiones: leer" on public.com_bitacora_reversiones for select to authenticated using (true);
grant select on public.com_bitacora_reversiones to authenticated;

-- Foto completa de la póliza.
create or replace function public.com_poliza_foto(p_id bigint)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'poliza', (select to_jsonb(p) from public.com_polizas p where p.id = p_id),
    'lineas', coalesce((select jsonb_agg(to_jsonb(l) order by l.linea, l.id) from public.com_poliza_lineas l where l.poliza_id = p_id), '[]'::jsonb),
    'movimientos', coalesce((select jsonb_agg(to_jsonb(m) order by m.id) from public.inventario_movimientos m
                              where m.importacion_linea_id in (select id from public.com_poliza_lineas where poliza_id = p_id)), '[]'::jsonb),
    'ducas', coalesce((select jsonb_agg(to_jsonb(d)) from public.com_ducas d where d.poliza_id = p_id), '[]'::jsonb),
    'etapas', coalesce((select jsonb_agg(to_jsonb(e) order by e.id) from public.com_duca_etapas e
                         where e.duca_id in (select id from public.com_ducas where poliza_id = p_id)), '[]'::jsonb),
    'adjuntos', coalesce((select jsonb_agg(to_jsonb(a) order by a.numero, a.id) from public.com_poliza_adjuntos a where a.poliza_id = p_id), '[]'::jsonb),
    'gastos', coalesce((select jsonb_agg(to_jsonb(g) order by g.id) from public.com_gastos g where g.poliza_id = p_id), '[]'::jsonb),
    'recibos', coalesce((select jsonb_agg(to_jsonb(r) order by r.numero, r.id) from public.com_recibos r where r.poliza_id = p_id), '[]'::jsonb),
    'recibo_lineas', coalesce((select jsonb_agg(to_jsonb(x) order by x.id) from public.com_recibo_lineas x
                                where x.recibo_id in (select id from public.com_recibos where poliza_id = p_id)), '[]'::jsonb));
$$;
revoke execute on function public.com_poliza_foto(bigint) from public, anon;

-- Partes que tiene la foto (para la bitácora).
create or replace function public.com_foto_partes(f jsonb, p_nivel text)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_agg(x) filter (where x is not null) from (values
    (case when jsonb_array_length(f->'movimientos') > 0 and p_nivel is distinct from 'RESTAURACIÓN' then jsonb_build_object('parte', 'Kardex', 'cantidad', jsonb_array_length(f->'movimientos'), 'detalle', 'Movimientos de entrada a la bodega') end),
    (case when f->'poliza'->>'estado' in ('LIQUIDADA', 'INGRESADA') and p_nivel in ('REGISTRADA', 'EN BLANCO') then jsonb_build_object('parte', 'Liquidación', 'cantidad', 1, 'detalle', 'Costeo de la póliza (CIF, DAI, IVA, gastos y costo unitario)') end),
    (case when p_nivel in ('EN BLANCO', 'RESTAURACIÓN') and jsonb_array_length(f->'ducas') > 0 then jsonb_build_object('parte', 'DUCA', 'cantidad', 1, 'detalle', concat_ws(' · ', f->'ducas'->0->>'pdf_nombre', 'etapa ' || lower(f->'ducas'->0->>'etapa'), jsonb_array_length(f->'etapas') || ' etapa(s)')) end),
    (case when p_nivel in ('EN BLANCO', 'RESTAURACIÓN') and jsonb_array_length(f->'lineas') > 0 then jsonb_build_object('parte', 'Mercancías', 'cantidad', jsonb_array_length(f->'lineas'), 'detalle', 'Productos de la póliza con sus fotos') end),
    (case when p_nivel in ('EN BLANCO', 'RESTAURACIÓN') and jsonb_array_length(f->'gastos') > 0 then jsonb_build_object('parte', 'Gastos', 'cantidad', jsonb_array_length(f->'gastos'), 'detalle', 'Facturas de gastos locales') end),
    (case when p_nivel in ('EN BLANCO', 'RESTAURACIÓN') and jsonb_array_length(f->'recibos') > 0 then jsonb_build_object('parte', 'Recibos', 'cantidad', jsonb_array_length(f->'recibos'), 'detalle', 'Recibos de gastos con sus líneas') end),
    (case when p_nivel in ('EN BLANCO', 'RESTAURACIÓN') and jsonb_array_length(f->'adjuntos') > 0 then jsonb_build_object('parte', 'Adjuntos', 'cantidad', jsonb_array_length(f->'adjuntos'), 'detalle', 'Documentos adjuntos (PDF)') end)
  ) t(x);
$$;

create or replace function public.com_bitacora_registrar(p_foto jsonb, p_accion text, p_nivel text, p_despues text, p_motivo text, p_quien text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint; p jsonb := p_foto->'poliza';
begin
  insert into public.com_bitacora_reversiones (organizacion_id, localidad_id, poliza_id, poliza_numero, duca, proveedor, accion, nivel, estado_antes, estado_despues,
    partes, totales, motivo, usuario, foto)
  values ((p->>'organizacion_id')::bigint, (p->>'localidad_id')::bigint, (p->>'id')::bigint, (p->>'numero')::integer,
    coalesce(nullif(p->>'duca', ''), p_foto->'ducas'->0->'datos'->>'duca'), p->>'proveedor_nombre', p_accion, p_nivel, p->>'estado', p_despues,
    coalesce(public.com_foto_partes(p_foto, case when p_accion = 'RESTAURACIÓN' then 'RESTAURACIÓN' else p_nivel end), '[]'::jsonb),
    jsonb_build_object('cif_q', p->'cif_q', 'dai_q', p->'dai_q', 'iva_q', p->'iva_q', 'gastos_q', p->'gastos_q', 'costo_total_q', p->'costo_total_q',
      'lineas', jsonb_array_length(p_foto->'lineas'), 'gastos', jsonb_array_length(p_foto->'gastos'), 'adjuntos', jsonb_array_length(p_foto->'adjuntos'),
      'recibos', jsonb_array_length(p_foto->'recibos'), 'movimientos', jsonb_array_length(p_foto->'movimientos')),
    trim(p_motivo), p_quien, p_foto)
  returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.com_bitacora_registrar(jsonb, text, text, text, text, text) from public, anon, authenticated;

create or replace function public.com_reversar_poliza(p_id bigint, p_hasta text, p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.com_polizas; v_col record; v_n integer := 0; v_foto jsonb; v_bit bigint;
  v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
  v_despues text := case when p_hasta = 'EN BLANCO' then 'REGISTRADA' else p_hasta end;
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
  -- Foto del estado actual en la bitácora (para consultarlo y restaurarlo).
  v_foto := public.com_poliza_foto(p.id);
  v_bit := public.com_bitacora_registrar(v_foto, 'REVERSIÓN', p_hasta, v_despues, p_motivo, v_quien);

  if p.estado = 'INGRESADA' then
    delete from public.inventario_movimientos where importacion_linea_id in (select id from public.com_poliza_lineas where poliza_id = p.id);
    get diagnostics v_n = row_count;
  end if;
  perform set_config('fin.comercio', 'si', true);
  update public.com_polizas set estado = v_despues, ingresada_por = null, ingresada_en = null,
    liquidada_por = case when p_hasta = 'LIQUIDADA' then liquidada_por end,
    liquidada_en = case when p_hasta = 'LIQUIDADA' then liquidada_en end,
    reversada_por = v_quien, reversada_en = now(), motivo_reversion = trim(p_motivo)
  where id = p.id;
  if p_hasta = 'EN BLANCO' then
    delete from public.com_ducas where poliza_id = p.id;
    delete from public.com_poliza_adjuntos where poliza_id = p.id;
    delete from public.com_recibos where poliza_id = p.id;
    delete from public.com_gastos where poliza_id = p.id;
    delete from public.com_poliza_lineas where poliza_id = p.id;
    for v_col in select column_name from information_schema.columns where table_schema = 'public' and table_name = 'com_polizas'
              and column_name in ('fob_q', 'flete_q', 'seguro_q', 'cif_q', 'dai_q', 'iva_q', 'gastos_q', 'costo_total_q') loop
      execute format('update public.com_polizas set %I = 0 where id = $1', v_col.column_name) using p.id;
    end loop;
    if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'com_polizas' and column_name = 'duca') then
      update public.com_polizas set duca = null where id = p.id;
    end if;
  end if;
  perform set_config('fin.comercio', '', true);
  -- Los archivos se conservan (la bitácora los usa para restaurar): ya no se devuelven rutas para borrar.
  return jsonb_build_object('estado', v_despues, 'movimientos', v_n, 'bitacora', v_bit, 'archivos', '[]'::jsonb, 'fotos', '[]'::jsonb);
end;
$$;
revoke execute on function public.com_reversar_poliza(bigint, text, text) from public, anon;
grant execute on function public.com_reversar_poliza(bigint, text, text) to authenticated;

-- Inserta las filas de la foto en su tabla (mismos id; solo columnas que no son calculadas).
create or replace function public.com_foto_insertar(p_tabla text, p_filas jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_cols text; v_n integer := 0;
begin
  if p_filas is null or jsonb_array_length(p_filas) = 0 then return 0; end if;
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into v_cols
    from information_schema.columns where table_schema = 'public' and table_name = p_tabla and is_generated = 'NEVER';
  execute format('insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I, $1)', p_tabla, v_cols, v_cols, p_tabla) using p_filas;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
revoke execute on function public.com_foto_insertar(text, jsonb) from public, anon, authenticated;

create or replace function public.com_restaurar_reversion(p_bitacora bigint, p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  b public.com_bitacora_reversiones; p public.com_polizas; f jsonb; v_cols text; v_bit bigint;
  v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para restaurar pólizas.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribe el motivo de la restauración.'; end if;
  select * into b from public.com_bitacora_reversiones where id = p_bitacora for update;
  if b.id is null then raise exception 'El registro de la bitácora no existe.'; end if;
  if b.restaurada_en is not null then raise exception 'Este registro ya se restauró el %.', to_char(b.restaurada_en at time zone 'America/Guatemala', 'DD/MM/YYYY HH24:MI'); end if;
  f := b.foto;
  select * into p from public.com_polizas where id = coalesce(b.poliza_id, (f->'poliza'->>'id')::bigint) for update;
  if p.id is null then raise exception 'La póliza ya no existe: no se puede restaurar.'; end if;
  if p.estado = 'ANULADA' then raise exception 'La póliza % está anulada: no se puede restaurar.', p.numero; end if;
  if exists (select 1 from public.partidas_generadas g join public.partidas t on t.id = g.partida_id and t.estado = 'VIGENTE'
             where g.localidad_id = p.localidad_id and g.origen = 'IMPORTACIÓN' and g.referencia_id = p.id) then
    raise exception 'La póliza % tiene partida contable vigente: anúlala antes de restaurar.', p.numero;
  end if;

  -- El estado actual también queda en la bitácora (la restauración se puede deshacer).
  v_bit := public.com_bitacora_registrar(public.com_poliza_foto(p.id), 'RESTAURACIÓN', 'RESTAURACIÓN', f->'poliza'->>'estado',
    format('Restauración del registro No. %s: %s', b.id, trim(p_motivo)), v_quien);

  perform set_config('fin.comercio', 'si', true);
  update public.com_polizas set estado = 'REGISTRADA' where id = p.id;
  -- Quita lo actual…
  delete from public.inventario_movimientos where importacion_linea_id in (select id from public.com_poliza_lineas where poliza_id = p.id);
  delete from public.com_ducas where poliza_id = p.id;
  delete from public.com_poliza_adjuntos where poliza_id = p.id;
  delete from public.com_recibos where poliza_id = p.id;
  delete from public.com_gastos where poliza_id = p.id;
  delete from public.com_poliza_lineas where poliza_id = p.id;
  -- …y pone lo de la foto, con los mismos id (los PDF, XML y fotos siguen en el almacenamiento).
  perform public.com_foto_insertar('com_poliza_lineas', f->'lineas');
  perform public.com_foto_insertar('com_ducas', f->'ducas');
  perform public.com_foto_insertar('com_duca_etapas', f->'etapas');
  update public.com_duca_etapas e set usuario = x.usuario from jsonb_populate_recordset(null::public.com_duca_etapas, f->'etapas') x where e.id = x.id;
  perform public.com_foto_insertar('com_poliza_adjuntos', f->'adjuntos');
  perform public.com_foto_insertar('com_gastos', f->'gastos');
  perform public.com_foto_insertar('com_recibos', f->'recibos');
  perform public.com_foto_insertar('com_recibo_lineas', f->'recibo_lineas');
  perform public.com_foto_insertar('inventario_movimientos', f->'movimientos');
  -- Encabezado con su liquidación y estado tal como estaban.
  select string_agg(format('%I = r.%I', column_name, column_name), ', ') into v_cols
    from information_schema.columns where table_schema = 'public' and table_name = 'com_polizas' and is_generated = 'NEVER'
     and column_name not in ('id', 'reversada_por', 'reversada_en', 'motivo_reversion') and is_identity = 'NO';
  execute format('update public.com_polizas t set %s from jsonb_populate_record(null::public.com_polizas, $1) r where t.id = $2', v_cols) using f->'poliza', p.id;
  perform set_config('fin.comercio', '', true);

  update public.com_bitacora_reversiones set restaurada_por = v_quien, restaurada_en = now(), restaurada_motivo = trim(p_motivo) where id = b.id;
  return jsonb_build_object('poliza', p.id, 'numero', p.numero, 'estado', f->'poliza'->>'estado', 'bitacora', v_bit,
    'lineas', jsonb_array_length(f->'lineas'), 'movimientos', jsonb_array_length(f->'movimientos'));
end;
$$;
revoke execute on function public.com_restaurar_reversion(bigint, text) from public, anon;
grant execute on function public.com_restaurar_reversion(bigint, text) to authenticated;

notify pgrst, 'reload schema';
