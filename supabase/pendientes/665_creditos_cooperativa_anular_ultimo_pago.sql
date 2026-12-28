-- Script 665 · Créditos Cooperativa: los botones «Anular» siguen la misma regla que «Reversar pago».
--   Un recibo de pago de crédito solo se anula si es el último pago activo de ese crédito, y las cuotas vuelven a sus valores anteriores.
--   Los recibos sin crédito (ingresos, aportaciones, retiros, intereses de ahorro) se anulan como siempre.
-- Requiere 656 y 664. Se puede ejecutar de nuevo; si se repite el 656 hay que repetir este. No contiene datos.
set lock_timeout = '20s';
-- Solo si el 667 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regproc('public.cre_contabilizar_int') is null then execute $ant$
create or replace function public.cre_anular_recibo(p_recibo bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare r public.cre_recibos; c public.cre_creditos; m public.aho_movimientos;
begin
  select * into r from public.cre_recibos where id = p_recibo for update;
  perform public.cre_exige(r.organizacion_id);
  if r.estado = 'ANULADO' then raise exception 'El recibo ya está anulado.'; end if;
  if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo de la anulación.'; end if;
  if r.tipo in ('COMPENSACIÓN', 'PENALIZACIÓN') then raise exception 'Este recibo lo creó un proceso y no se anula por separado.'; end if;
  if exists (select 1 from public.partidas where id = r.partida_id and estado = 'VIGENTE') then raise exception 'El recibo tiene su partida contable vigente: anúlala primero en Contabilidad.'; end if;
  -- Un pago de crédito sigue las reglas de «Reversar pago»: solo el último activo, y las cuotas vuelven a sus valores anteriores.
  if r.credito_id is not null and r.movimiento = 'INGRESO' then perform public.cre_reversar_int(r.id, p_motivo); return; end if;
  if r.credito_id is not null then
    select * into c from public.cre_creditos where id = r.credito_id for update;
    if c.estado not in ('ACTIVO', 'JURÍDICO', 'FINALIZADO') then raise exception 'El crédito está % y el recibo ya no se anula.', lower(c.estado); end if;
    if c.congelado_en is not null then raise exception 'El crédito está congelado.'; end if;
    if exists (select 1 from public.cre_recibos where credito_id = c.id and id > r.id and estado = 'OPERADO' and (tipo = 'CAPITAL' or r.tipo = 'CAPITAL')) then raise exception 'Hay recibos posteriores que dependen de este: anula primero los más recientes.'; end if;
    if r.tipo = 'CAPITAL' then
      if exists (select 1 from public.cre_eventos where credito_id = c.id and automatico and id > (r.respaldo->>'evento')::bigint and evento in ('EXONERAR INTERÉS', 'FECHA', 'AMPLIAR', 'MORA', 'EXONERAR MORA')) then raise exception 'El crédito se ajustó después de este abono: ya no se puede anular.'; end if;
      update public.cre_cuotas q set interes = (x->>'interes')::numeric, capital = (x->>'capital')::numeric, otros = (x->>'otros')::numeric from jsonb_array_elements(r.respaldo->'cuotas') x where q.id = (x->>'id')::bigint;
      update public.cre_creditos set abonos_capital = abonos_capital - r.capital where id = c.id;
    else
      update public.cre_cuotas q set pag_capital = pag_capital - l.capital, pag_interes = pag_interes - l.interes, pag_otros = pag_otros - l.otros, pag_mora = pag_mora - l.mora, pag_gastos = pag_gastos - l.gastos
      from public.cre_recibo_lineas l where l.recibo_id = r.id and q.id = l.cuota_id;
    end if;
    if c.estado = 'FINALIZADO' then update public.cre_creditos set estado = 'ACTIVO' where id = c.id; end if;
    perform public.cre_evento_int(c.id, 'RECIBO ANULADO', format('Recibo %s-%s por Q %s. Motivo: %s', r.serie, r.numero, r.valor, trim(p_motivo)));
  end if;
  if r.tipo in ('APORTACIÓN', 'RETIRO') then
    select * into m from public.aho_movimientos where recibo_id = r.id for update;
    perform 1 from public.aho_cuentas where id = m.cuenta_id for update;
    if r.tipo = 'APORTACIÓN' and public.aho_disponible(m.cuenta_id) < m.valor then raise exception 'La aportación ya se usó en un retiro o certificado.'; end if;
    update public.aho_movimientos set anulado = true where id = m.id;
  elsif r.tipo = 'INTERÉS AHORRO' then
    update public.aho_intereses set estado = 'PENDIENTE', recibo_id = null where recibo_id = r.id;
  end if;
  update public.cre_recibos set estado = 'ANULADO', motivo_anulacion = trim(p_motivo), anulado_en = now() where id = r.id;
end;
$f$
$ant$; end if; end $guarda$;
revoke execute on function public.cre_anular_recibo(bigint, text) from public, anon;
grant execute on function public.cre_anular_recibo(bigint, text) to authenticated;
notify pgrst, 'reload schema';
select 'Créditos Cooperativa: Anular sigue la regla del último pago.' as resultado;
