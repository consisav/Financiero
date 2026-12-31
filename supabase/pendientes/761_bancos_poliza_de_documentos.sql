-- 761 · Bancos: póliza donde quedó contabilizado cada documento bancario.
--   Los documentos creados aquí llevan su póliza (partida_id). Los del sistema anterior se contabilizaban juntos, en una póliza
--   resumen por tipo de transacción y mes: se busca la vigente más reciente que mueve la cuenta contable del banco y cubre el valor.
-- Se puede volver a ejecutar; no modifica datos.
begin;
create or replace function public.banco_documentos_poliza(p_movs bigint[])
returns table (movimiento_id bigint, partida_id bigint, anio integer, mes integer, numero integer, resumen boolean)
language sql stable security definer set search_path = '' as $$
  select m.id, p.id, p.anio, p.mes, p.numero, m.partida_id is null
  from public.movimientos_bancarios m
  join public.cuentas_bancarias b on b.id = m.cuenta_bancaria_id
  cross join lateral (
    select x.id, x.anio, x.mes, x.numero from public.partidas x
    where x.id = m.partida_id
       or (m.partida_id is null and m.transaccion_anterior is not null and x.localidad_id = m.localidad_id and x.transaccion_anterior = m.transaccion_anterior
           and x.anio = extract(year from m.fecha) and x.mes = extract(month from m.fecha) and x.estado = 'VIGENTE' and x.total_debe >= m.valor_ml - 0.01
           and exists (select 1 from public.partida_lineas l where l.partida_id = x.id and l.cuenta_id = b.cuenta_id))
    order by x.fecha desc, x.numero desc limit 1) p
  where m.id = any (p_movs) and (select public.usuario_activo());
$$;
revoke all on function public.banco_documentos_poliza(bigint[]) from public, anon;
grant execute on function public.banco_documentos_poliza(bigint[]) to authenticated;
notify pgrst, 'reload schema';
commit;
