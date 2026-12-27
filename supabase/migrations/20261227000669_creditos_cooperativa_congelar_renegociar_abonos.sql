-- 669 · Créditos Cooperativa: Congelar crédito, Renegociar crédito y Movimiento de abonos a capital
--   Las tres opciones del sistema anterior, en Procesos después de Reversar pago. Usan los procesos que ya existen (656) y agregan:
--   · cre_operar_credito: congela, descongela o abona a capital; sin confirmar solo muestra cómo quedaría y no guarda nada.
--   · cre_renegociar: en un paso crea la solicitud de renegociación con las condiciones y garantías, cancela los créditos y abre el nuevo.
--   · cre_abonos_capital: los abonos a capital con lo cobrado después de cada uno, para mostrar el capital anterior y el actual.
--   Requiere 656, 664 y 667. Se puede ejecutar más de una vez.
set lock_timeout = '20s';

create or replace function public.cre_foto_cuotas(p_credito bigint) returns jsonb language sql stable security definer set search_path = '' as $f$
  select coalesce(jsonb_object_agg(q.id, jsonb_build_object('numero', q.numero, 'fecha_pago', q.fecha_pago, 'interes', q.interes, 'capital', q.capital, 'otros', q.otros, 'mora', q.mora, 'gastos', q.gastos, 'abonado', q.abonado, 'saldo', q.saldo)), '{}'::jsonb)
  from public.cre_cuotas q where q.credito_id = p_credito;
$f$;

create or replace function public.cre_operar_credito(p_accion text, p_credito bigint, p_datos jsonb default '{}', p_motivo text default null, p_confirmar boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare v_org bigint; d jsonb := coalesce(p_datos, '{}'::jsonb); v_antes jsonb; v_cu jsonb; v_rec bigint; v jsonb; v_val numeric := round(coalesce(nullif(d->>'valor', '')::numeric, 0), 2);
begin
  select organizacion_id into v_org from public.cre_creditos where id = p_credito;
  if v_org is null then raise exception 'El crédito no existe.'; end if;
  perform public.cre_exige(v_org);
  if p_accion not in ('CONGELAR', 'DESCONGELAR', 'CAPITAL') then raise exception 'Acción no válida.'; end if;
  if p_confirmar and p_accion <> 'CAPITAL' and nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  begin
    perform 1 from public.cre_creditos where id = p_credito for update;
    v_antes := public.cre_foto_credito(p_credito); v_cu := public.cre_foto_cuotas(p_credito);
    if p_accion = 'CAPITAL' then
      if v_val <= 0 then raise exception 'Escribe el valor del abono.'; end if;
      v_rec := public.cre_abonar_capital(p_credito, v_val, (d->>'fecha')::date, case when p_confirmar then d->'formas' else jsonb_build_object('efectivo', v_val) end);
    else perform public.cre_ajustar(p_credito, p_accion, d, p_motivo); end if;
    v := jsonb_build_object('recibo', v_rec, 'antes', v_antes, 'despues', public.cre_foto_credito(p_credito), 'cuotas', (
      select coalesce(jsonb_agg(jsonb_build_object('numero', a.value->'numero', 'fecha_pago', a.value->'fecha_pago', 'antes', a.value, 'despues', b.value) order by (a.value->>'numero')::integer), '[]'::jsonb)
      from jsonb_each(v_cu) a join jsonb_each(public.cre_foto_cuotas(p_credito)) b on b.key = a.key where a.value <> b.value));
    -- Sin confirmar se hace el mismo cálculo y se deshace.
    if not p_confirmar then raise exception using errcode = 'CR669', message = 'vista previa'; end if;
  exception when sqlstate 'CR669' then null;
  end;
  return v;
end;
$f$;

create or replace function public.cre_renegociar(p_creditos bigint[], p_datos jsonb, p_confirmar boolean default false) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare c public.cre_creditos; x record; d jsonb := coalesce(p_datos, '{}'::jsonb); v_f date := coalesce(nullif(d->>'fecha', '')::date, public.cre_hoy()); v_int boolean := coalesce((d->>'exonera_interes')::boolean, false); v_mora boolean := coalesce((d->>'exonera_mora')::boolean, false);
  v_total numeric; v_sol bigint; v_id bigint; v jsonb; v_monto numeric; v_canc jsonb;
begin
  if coalesce(cardinality(p_creditos), 0) = 0 then raise exception 'Elige el crédito que se renegocia.'; end if;
  select * into c from public.cre_creditos where id = p_creditos[1];
  if c.id is null then raise exception 'El crédito no existe.'; end if;
  perform public.cre_exige(c.organizacion_id);
  if v_f > public.cre_hoy() then raise exception 'La fecha no puede ser futura.'; end if;
  if exists (select 1 from public.cre_creditos where id = any (p_creditos) and (asociado_id <> c.asociado_id or localidad_id <> c.localidad_id)) then raise exception 'Los créditos deben ser del mismo asociado.'; end if;
  for x in select codigo, estado from public.cre_creditos where id = any (p_creditos) and estado not in ('ACTIVO', 'JURÍDICO') limit 1 loop raise exception 'El crédito % está % y ya no se renegocia.', x.codigo, lower(x.estado); end loop;
  begin
    perform 1 from public.cre_creditos where id = any (p_creditos) order by id for update;
    -- Lo que se cancela: capital pendiente más el interés, la mora y los gastos que no se exoneran.
    select coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'codigo', y.codigo, 'capital', y.cap, 'interes', y.int, 'mora', y.mor, 'total', y.cap + y.int + y.mor) order by y.id), '[]'::jsonb), coalesce(sum(y.cap + y.int + y.mor), 0) into v_canc, v_total
    from (select k.id, k.codigo, coalesce(sum(q.capital - q.pag_capital), 0) cap, coalesce(sum(case when v_int or q.fecha_inicio >= v_f then 0 else q.interes - q.pag_interes + q.otros - q.pag_otros end), 0) int,
        coalesce(sum(case when v_mora then 0 else q.mora - q.pag_mora + q.gastos - q.pag_gastos end), 0) mor
      from public.cre_creditos k left join public.cre_cuotas q on q.credito_id = k.id and q.saldo > 0 where k.id = any (p_creditos) group by k.id, k.codigo) y;
    if v_total <= 0 then raise exception 'Los créditos elegidos ya no tienen saldo.'; end if;
    v_monto := round(coalesce(nullif(d->>'monto', '')::numeric, v_total), 2);
    if v_monto < v_total then raise exception 'El monto nuevo debe cubrir los Q % que se cancelan.', to_char(v_total, 'FM999,999,990.00'); end if;
    insert into public.cre_solicitudes (organizacion_id, localidad_id, clase, codigo, asociado_id, tipo_solicitud, creditos_anteriores, exonera_interes, exonera_mora, fecha, primera_cuota, tipo_id, amortizacion_id, destino_id, garantia_id, sector_id, cartera_id, notario_id, colaborador_id,
      monto, cuotas, tasa, tasa_mora, otros_cuota, comision, honorarios, observaciones, estado)
    values (0, c.localidad_id, 'SOLICITUD', '', c.asociado_id, 'RENEGOCIACIÓN', p_creditos, v_int, v_mora, v_f, coalesce(nullif(d->>'primera_cuota', '')::date, (v_f + interval '1 month')::date), coalesce(nullif(d->>'tipo_id', '')::bigint, c.tipo_id), coalesce(nullif(d->>'amortizacion_id', '')::bigint, c.amortizacion_id),
      case when d ? 'destino_id' then nullif(d->>'destino_id', '')::bigint else c.destino_id end, case when d ? 'garantia_id' then nullif(d->>'garantia_id', '')::bigint else c.garantia_id end, c.sector_id, c.cartera_id, c.notario_id, c.colaborador_id,
      v_monto, (d->>'cuotas')::integer, coalesce(nullif(d->>'tasa', '')::numeric, c.tasa), coalesce(nullif(d->>'tasa_mora', '')::numeric, c.tasa_mora), coalesce(nullif(d->>'otros_cuota', '')::numeric, 0), coalesce(nullif(d->>'comision', '')::numeric, 0), coalesce(nullif(d->>'honorarios', '')::numeric, 0),
      nullif(upper(trim(d->>'observaciones')), ''), 'FINALIZADO') returning id into v_sol;
    insert into public.cre_garantias (organizacion_id, localidad_id, solicitud_id, clase, descripcion, valor, datos)
    select g.organizacion_id, g.localidad_id, v_sol, g.clase, g.descripcion, g.valor, g.datos from public.cre_garantias g join public.cre_creditos k on k.solicitud_id = g.solicitud_id where k.id = any (p_creditos) order by g.id;
    v_id := public.cre_autorizar(v_sol);
    select jsonb_build_object('credito', k.id, 'codigo', k.codigo, 'monto', k.monto, 'cancelado', v_total, 'creditos', v_canc,
        'cancelado_real', (select coalesce(sum(valor), 0) from public.cre_liquidacion where credito_id = k.id and concepto like 'CANCELACIÓN%'),
        'liquido', (select coalesce(sum(valor), 0) from public.cre_liquidacion where credito_id = k.id and concepto = 'LÍQUIDO AL ASOCIADO'),
        'interes', (select sum(interes) from public.cre_cuotas where credito_id = k.id), 'n', (select count(*) from public.cre_cuotas where credito_id = k.id),
        'garantias', (select count(*) from public.cre_garantias where solicitud_id = v_sol),
        'plan', (select jsonb_agg(jsonb_build_object('numero', q.numero, 'fecha_pago', q.fecha_pago, 'interes', q.interes, 'capital', q.capital, 'otros', q.otros, 'total', q.interes + q.capital + q.otros) order by q.numero) from public.cre_cuotas q where q.credito_id = k.id))
      into v from public.cre_creditos k where k.id = v_id;
    if not p_confirmar then raise exception using errcode = 'CR669', message = 'vista previa'; end if;
  exception when sqlstate 'CR669' then null;
  end;
  return v;
end;
$f$;

create or replace view public.cre_abonos_capital with (security_invoker = true) as
select * from (select r.id, r.organizacion_id, r.localidad_id, r.credito_id, r.asociado_id, r.serie, r.numero, r.recibo_fisico, r.fecha, r.creado_en, r.creado_por_nombre, r.tipo, r.estado, r.concepto, r.capital, r.valor, r.motivo_anulacion,
    r.efectivo, r.cheque, r.deposito, r.transferencia, r.compensado, r.documento, r.cuenta_bancaria_id, r.respaldo, r.partida_id,
    -- Capital cobrado con recibos posteriores: sumado al capital pendiente de hoy da el saldo que quedó con este abono.
    coalesce(sum(case when r.estado = 'OPERADO' and r.movimiento = 'INGRESO' then r.capital else 0 end) over (partition by r.localidad_id, r.credito_id order by r.creado_en desc, r.id desc rows between unbounded preceding and 1 preceding), 0) capital_posterior
  from public.cre_recibos r where r.credito_id is not null) x where x.tipo = 'CAPITAL';

revoke all on public.cre_abonos_capital from anon, authenticated;
grant select on public.cre_abonos_capital to authenticated;
revoke all on function public.cre_foto_cuotas(bigint), public.cre_operar_credito(text, bigint, jsonb, text, boolean), public.cre_renegociar(bigint[], jsonb, boolean) from public, anon, authenticated;
grant execute on function public.cre_operar_credito(text, bigint, jsonb, text, boolean), public.cre_renegociar(bigint[], jsonb, boolean) to authenticated;

-- ---------- Menú: después de Reversar pago ----------
do $$
declare v_mod bigint; v_orden integer; x record;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'CRE' limit 1; if v_mod is null then return; end if;
  select orden into v_orden from public.opciones_sistema where modulo_id = v_mod and clave = 'cre-reversar-pago'; if v_orden is null then return; end if;
  for x in select * from (values (1, 'cre-congelar', 'Congelar crédito'), (2, 'cre-renegociar', 'Renegociar crédito'), (3, 'cre-abonos-capital', 'Movimiento de abonos a capital')) y(n, clave, nombre) order by n loop
    if exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = x.clave) then continue; end if;
    update public.opciones_sistema set orden = orden + 1 where orden >= v_orden + x.n;
    insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, 'procesos', 'Procesos', x.clave, x.nombre, v_orden + x.n);
  end loop;
end $$;
notify pgrst, 'reload schema';
select 'Créditos Cooperativa: congelar, renegociar y movimiento de abonos a capital instalados.' resultado;
