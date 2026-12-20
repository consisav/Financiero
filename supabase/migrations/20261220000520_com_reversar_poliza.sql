-- 520 · Importaciones: reversar los procesos de una póliza.
-- com_reversar_poliza(póliza, hasta, motivo):
--   hasta = 'LIQUIDADA'  → quita del kardex las entradas de la póliza ingresada y la regresa a «Liquidada».
--   hasta = 'REGISTRADA' → además deshace la liquidación: la póliza vuelve a «Registrada» y se puede editar y liquidar de nuevo.
-- No reversa si la póliza tiene partida contable vigente (hay que anularla primero). Los precios guardados en Ventas
-- al ingresar a bodega no se tocan. Guarda quién reversó, cuándo y el motivo. Se puede ejecutar más de una vez.
set lock_timeout = '20s';

alter table public.com_polizas add column if not exists reversada_por text;
alter table public.com_polizas add column if not exists reversada_en timestamptz;
alter table public.com_polizas add column if not exists motivo_reversion text;

create or replace function public.com_reversar_poliza(p_id bigint, p_hasta text, p_motivo text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.com_polizas; v_n integer := 0;
  v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para reversar pólizas.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribe el motivo de la reversión.'; end if;
  if p_hasta not in ('LIQUIDADA', 'REGISTRADA') then raise exception 'Indica hasta dónde reversar (LIQUIDADA o REGISTRADA).'; end if;
  select * into p from public.com_polizas where id = p_id for update;
  if p.id is null then raise exception 'La póliza no existe.'; end if;
  if p.estado not in ('LIQUIDADA', 'INGRESADA') then raise exception 'La póliza % está %: no hay procesos que reversar.', p.numero, lower(p.estado); end if;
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
  update public.com_polizas set estado = p_hasta, ingresada_por = null, ingresada_en = null,
    liquidada_por = case when p_hasta = 'REGISTRADA' then null else liquidada_por end,
    liquidada_en = case when p_hasta = 'REGISTRADA' then null else liquidada_en end,
    reversada_por = v_quien, reversada_en = now(), motivo_reversion = trim(p_motivo)
  where id = p.id;
  perform set_config('fin.comercio', '', true);
  return jsonb_build_object('estado', p_hasta, 'movimientos', v_n);
end;
$$;
revoke execute on function public.com_reversar_poliza(bigint, text, text) from public, anon;
grant execute on function public.com_reversar_poliza(bigint, text, text) to authenticated;

notify pgrst, 'reload schema';
