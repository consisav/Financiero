-- Script 664 · Créditos Cooperativa: Reversar pago (Procesos).
--   1. cre_reversar_pago: reversa el último pago activo de un crédito y devuelve cada cuota a los valores que tenía.
--      Con p_confirmar = false solo muestra cómo quedaría, sin cambiar nada.
--      · Pago de cuota: se resta de cada cuota exactamente lo que el recibo le abonó.
--      · Abono a capital hecho en este sistema: se devuelven los valores guardados antes del abono.
--      · Abono a capital del sistema anterior (no guardaba esos valores): se recalculan con el plan del crédito,
--        solo en los créditos de interés con capital al final.
--   2. Opción del menú «Reversar pago», primera de Procesos.
-- Requiere 655, 656, 658 y 662. Se puede ejecutar de nuevo; si se repite el 658 hay que repetir este. No contiene datos.
set lock_timeout = '20s';

-- El último pago es el último que se operó; con la misma hora, el de número interno mayor.
create or replace function public.cre_ultimo_pago(p_credito bigint) returns bigint language sql stable security definer set search_path = '' as $f$
  select id from public.cre_recibos where credito_id = p_credito and estado = 'OPERADO' and movimiento = 'INGRESO' order by creado_en desc, id desc limit 1;
$f$;

-- Un recibo migrado que abonó a capital solo se anula desde el proceso de reversión, que sí devuelve ese capital.
create or replace function public.cre_recibo_migrado() returns trigger language plpgsql set search_path = '' as $f$
begin
  if old.clave_anterior is not null and old.estado = 'OPERADO' and new.estado = 'ANULADO' and (old.tipo = 'CAPITAL' or coalesce((old.respaldo->>'abono')::numeric, 0) > 0)
    and coalesce(current_setting('cre.reversar', true), '') <> old.id::text then
    raise exception 'El recibo abonó a capital en el sistema anterior: usa Procesos › Reversar pago.';
  end if;
  return new;
end;
$f$;

-- Devuelve a las cuotas el capital que un abono les quitó, cuando no hay valores guardados. p_desde: primera cuota que el abono cambió.
create or replace function public.cre_devolver_capital(p_credito bigint, p_valor numeric, p_desde integer) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.cre_creditos; v_k numeric; v_n integer; v_ult bigint;
begin
  select * into c from public.cre_creditos where id = p_credito;
  if c.metodo <> 'INTERÉS Y CAPITAL AL FINAL' then raise exception 'El abono a capital viene del sistema anterior, que no guardó los valores de las cuotas, y con amortización «%» no se pueden recalcular con certeza.', lower(c.metodo); end if;
  select id into v_ult from public.cre_cuotas where credito_id = c.id order by numero desc limit 1;
  if v_ult is null then raise exception 'El crédito no tiene cuotas.'; end if;
  if p_desde is not null then
    select sum(capital), count(*) into v_k, v_n from public.cre_cuotas where credito_id = c.id and numero >= p_desde;
    if v_k > 0 then
      update public.cre_cuotas set interes = round(interes * (v_k + p_valor) / v_k, 2) where credito_id = c.id and numero >= p_desde;
    else
      update public.cre_cuotas q set interes = p.interes from public.cre_plan_cuotas(p_valor, c.tasa, v_n, c.fecha, c.primera_cuota, c.metodo) p
      where q.credito_id = c.id and q.numero = p_desde + p.numero - 1 and q.interes = 0;
    end if;
  end if;
  update public.cre_cuotas set capital = capital + p_valor where id = v_ult;
  update public.cre_creditos set abonos_capital = abonos_capital - p_valor where id = c.id;
end;
$f$;

create or replace function public.cre_foto_credito(p_credito bigint) returns jsonb language sql stable security definer set search_path = '' as $f$
  select jsonb_build_object('estado', c.estado, 'capital_pendiente', c.capital_pendiente, 'interes_pendiente', c.interes_pendiente, 'otros_pendiente', c.otros_pendiente, 'mora_pendiente', c.mora_pendiente + c.gastos_pendiente,
    'saldo', c.capital_pendiente + c.interes_pendiente + c.otros_pendiente + c.mora_pendiente + c.gastos_pendiente, 'abonado', c.abonado, 'vencido', c.vencido, 'pagadas', c.pagadas, 'cuotas', c.cuotas)
  from public.cre_creditos_resumen c where c.id = p_credito;
$f$;

-- Solo si el 667 todavía no está: ese script trae la versión nueva y repetir este no la regresa.
do $guarda$ begin if to_regproc('public.cre_contabilizar_int') is null then execute $ant$
create or replace function public.cre_reversar_int(p_recibo bigint, p_motivo text) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare r public.cre_recibos; c public.cre_creditos; u public.cre_recibos; q record; v_desde integer; v_extra numeric := 0; v_x numeric; v_antes jsonb; v_cred jsonb; v_cambios jsonb; v_calculado boolean := false;
begin
  select * into c from public.cre_creditos where id = (select credito_id from public.cre_recibos where id = p_recibo) for update;
  if c.id is null then raise exception 'El recibo no es un pago de crédito.'; end if;
  select * into r from public.cre_recibos where id = p_recibo for update;
  if r.estado = 'ANULADO' then raise exception 'El recibo %-% ya está anulado.', r.serie, r.numero; end if;
  if r.id is distinct from public.cre_ultimo_pago(c.id) then
    select * into u from public.cre_recibos where id = public.cre_ultimo_pago(c.id);
    raise exception 'Solo se reversa el último pago activo del crédito %: es el recibo %-% del %.', c.codigo, u.serie, u.numero, to_char(u.fecha, 'DD/MM/YYYY');
  end if;
  if r.tipo not in ('CUOTA', 'CAPITAL') then raise exception 'El último pago lo creó otro proceso (%) y no se reversa por separado.', lower(r.tipo); end if;
  if c.estado not in ('ACTIVO', 'JURÍDICO', 'FINALIZADO') then raise exception 'El crédito está % y sus pagos ya no se reversan.', lower(c.estado); end if;
  if c.congelado_en is not null then raise exception 'El crédito está congelado: descongélalo para reversar el pago.'; end if;
  if exists (select 1 from public.partidas where id = r.partida_id and estado = 'VIGENTE') then raise exception 'El recibo tiene su partida contable vigente: anúlala primero en Contabilidad.'; end if;
  perform 1 from public.cre_cuotas where credito_id = c.id order by numero for update;
  select jsonb_object_agg(k.id::text, to_jsonb(k)) into v_antes from public.cre_cuotas k where k.credito_id = c.id;
  v_cred := public.cre_foto_credito(c.id); v_desde := public.cre_desde(c.id, r.fecha);

  if r.tipo = 'CAPITAL' and r.respaldo ? 'cuotas' then
    if exists (select 1 from public.cre_eventos where credito_id = c.id and automatico and id > (r.respaldo->>'evento')::bigint and evento in ('EXONERAR INTERÉS', 'FECHA', 'AMPLIAR', 'MORA', 'EXONERAR MORA')) then raise exception 'El crédito se ajustó después de este abono a capital: ya no se puede reversar.'; end if;
    update public.cre_cuotas k set interes = (x->>'interes')::numeric, capital = (x->>'capital')::numeric, otros = (x->>'otros')::numeric from jsonb_array_elements(r.respaldo->'cuotas') x where k.id = (x->>'id')::bigint;
    update public.cre_creditos set abonos_capital = abonos_capital - r.capital where id = c.id;
  elsif r.tipo = 'CAPITAL' then
    if r.valor <> r.capital then raise exception 'El recibo tiene otros cobros además del capital y no se puede reversar con este proceso.'; end if;
    v_extra := r.capital;
  else
    if not exists (select 1 from public.cre_recibo_lineas where recibo_id = r.id) then raise exception 'El recibo no tiene el detalle de las cuotas que pagó.'; end if;
    for q in select l.cuota_id, sum(l.capital) capital, sum(l.interes) interes, sum(l.otros) otros, sum(l.mora) mora, sum(l.gastos) gastos, k.numero, k.pag_capital, k.pag_interes, k.pag_otros, k.pag_mora, k.pag_gastos
      from public.cre_recibo_lineas l join public.cre_cuotas k on k.id = l.cuota_id where l.recibo_id = r.id group by l.cuota_id, k.id order by k.numero loop
      if q.interes > q.pag_interes or q.otros > q.pag_otros or q.mora > q.pag_mora or q.gastos > q.pag_gastos then raise exception 'La cuota No. % ya no tiene abonado lo que dice el recibo: revisa el crédito antes de reversar.', q.numero; end if;
      -- En lo migrado, el capital pagado de más en una cuota se guardó como abono a capital.
      v_x := 0;
      if r.clave_anterior is not null then
        select least(q.capital, greatest(0, sum(l.capital) - q.pag_capital)) into v_x from public.cre_recibo_lineas l join public.cre_recibos z on z.id = l.recibo_id and z.estado = 'OPERADO' where l.cuota_id = q.cuota_id;
      end if;
      if q.capital - v_x > q.pag_capital then raise exception 'La cuota No. % ya no tiene abonado lo que dice el recibo: revisa el crédito antes de reversar.', q.numero; end if;
      update public.cre_cuotas set pag_capital = pag_capital - (q.capital - v_x), pag_interes = pag_interes - q.interes, pag_otros = pag_otros - q.otros, pag_mora = pag_mora - q.mora, pag_gastos = pag_gastos - q.gastos where id = q.cuota_id;
      v_extra := v_extra + v_x;
    end loop;
  end if;
  if v_extra > 0 then
    if v_extra > c.abonos_capital then raise exception 'El crédito tiene abonos a capital por Q % y el recibo dice Q %: revisa el crédito antes de reversar.', c.abonos_capital, v_extra; end if;
    perform public.cre_devolver_capital(c.id, v_extra, v_desde); v_calculado := true;
  end if;
  if c.estado = 'FINALIZADO' and exists (select 1 from public.cre_cuotas where credito_id = c.id and saldo > 0) then update public.cre_creditos set estado = 'ACTIVO' where id = c.id; end if;
  perform public.cre_evento_int(c.id, 'PAGO REVERSADO', format('Recibo %s-%s del %s por Q %s. Motivo: %s', r.serie, r.numero, to_char(r.fecha, 'DD/MM/YYYY'), r.valor, trim(p_motivo)));
  perform set_config('cre.reversar', r.id::text, true);
  update public.cre_recibos set estado = 'ANULADO', motivo_anulacion = trim(p_motivo), anulado_en = now() where id = r.id;
  perform set_config('cre.reversar', '', true);
  select jsonb_agg(jsonb_build_object('numero', k.numero, 'fecha_pago', k.fecha_pago, 'antes', v_antes->(k.id::text), 'despues', to_jsonb(k)) order by k.numero) into v_cambios
  from public.cre_cuotas k where k.credito_id = c.id and to_jsonb(k) - 'modificado_en' - 'modificado_por' - 'modificado_por_nombre' is distinct from (v_antes->(k.id::text)) - 'modificado_en' - 'modificado_por' - 'modificado_por_nombre';
  return jsonb_build_object('recibo', r.id, 'calculado', v_calculado, 'antes', v_cred, 'despues', public.cre_foto_credito(c.id), 'cuotas', coalesce(v_cambios, '[]'::jsonb));
end;
$f$
$ant$; end if; end $guarda$;

create or replace function public.cre_reversar_pago(p_recibo bigint, p_motivo text default null, p_confirmar boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare v jsonb; v_org bigint;
begin
  select organizacion_id into v_org from public.cre_recibos where id = p_recibo;
  if v_org is null then raise exception 'El recibo no existe.'; end if;
  perform public.cre_exige(v_org);
  if p_confirmar then
    if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo de la reversión.'; end if;
    return public.cre_reversar_int(p_recibo, p_motivo);
  end if;
  -- Vista previa: se hace el mismo cálculo y se deshace.
  begin
    v := public.cre_reversar_int(p_recibo, 'VISTA PREVIA');
    raise exception using errcode = 'CR664', message = 'vista previa';
  exception when sqlstate 'CR664' then null;
  end;
  return v;
end;
$f$;
revoke execute on function public.cre_ultimo_pago(bigint), public.cre_recibo_migrado(), public.cre_devolver_capital(bigint, numeric, integer), public.cre_foto_credito(bigint), public.cre_reversar_int(bigint, text), public.cre_reversar_pago(bigint, text, boolean) from public, anon, authenticated;
grant execute on function public.cre_reversar_pago(bigint, text, boolean) to authenticated;

-- ---------- Menú ----------
do $$
declare v_mod bigint; v_orden integer;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'CRE' limit 1;
  if v_mod is null or exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = 'cre-reversar-pago') then return; end if;
  select min(orden) into v_orden from public.opciones_sistema where modulo_id = v_mod and grupo = 'procesos';
  update public.opciones_sistema set orden = orden + 1 where orden >= v_orden;
  insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, 'procesos', 'Procesos', 'cre-reversar-pago', 'Reversar pago', v_orden);
end $$;
notify pgrst, 'reload schema';
select 'Créditos Cooperativa: Reversar pago instalado.' as resultado;
