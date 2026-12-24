-- 599 · Chequeras: cheques utilizados y número del siguiente cheque según los cheques emitidos.
-- Se puede ejecutar varias veces. No cambia ningún cheque ni ningún saldo.

-- Número de un cheque (nulo si el documento no es un número).
create or replace function public.numero_de_cheque(p_numero text) returns bigint
language sql immutable set search_path = '' as $$
  select case when trim(p_numero) ~ '^[0-9]{1,15}$' then trim(p_numero)::bigint end;
$$;

-- Utilizados: cheques emitidos (activos o anulados) de la cuenta dentro de su chequera. Si la cuenta trae
-- un contador mayor (cheques emitidos antes de usar el sistema), se respeta.
create or replace function public.cheques_utilizados_cuenta(p_cuenta bigint) returns integer
language sql volatile security definer set search_path = '' as $$
  select greatest(coalesce(cb.cheques_utilizados, 0), (
           select count(distinct public.numero_de_cheque(m.numero_documento))
           from public.movimientos_bancarios m
           where m.cuenta_bancaria_id = cb.id and m.tipo = 'CHEQUE'
             and public.numero_de_cheque(m.numero_documento) between cb.cheque_inicial and cb.cheque_final))::integer
  from public.cuentas_bancarias cb where cb.id = p_cuenta;
$$;

-- Siguiente cheque: el que sigue al mayor emitido de la chequera. La misma cuenta del banco puede estar en
-- varias localidades de la organización y compartir la chequera: se toman en cuenta los cheques de todas.
create or replace function public.siguiente_cheque(p_cuenta bigint) returns bigint
language sql volatile security definer set search_path = '' as $$
  select greatest(cb.cheque_inicial + coalesce(cb.cheques_utilizados, 0), coalesce((
           select max(public.numero_de_cheque(m.numero_documento)) + 1
           from public.cuentas_bancarias h
           join public.movimientos_bancarios m on m.cuenta_bancaria_id = h.id and m.tipo = 'CHEQUE'
           where h.organizacion_id = cb.organizacion_id
             and (h.id = cb.id or regexp_replace(h.numero, '[^0-9]', '', 'g') = regexp_replace(cb.numero, '[^0-9]', '', 'g'))
             and public.numero_de_cheque(m.numero_documento) between cb.cheque_inicial and cb.cheque_final), 0))::bigint
  from public.cuentas_bancarias cb
  where cb.id = p_cuenta and cb.cheque_inicial is not null and cb.cheque_final is not null;
$$;

-- Lo que leen las pantallas: una fila por cuenta con chequera de la localidad.
create or replace function public.chequeras_localidad(p_localidad bigint)
returns table (cuenta_id bigint, utilizados integer, siguiente bigint)
language sql volatile security definer set search_path = '' as $$
  select cb.id, public.cheques_utilizados_cuenta(cb.id), public.siguiente_cheque(cb.id)
  from public.cuentas_bancarias cb
  where cb.localidad_id = p_localidad and cb.cheque_inicial is not null and cb.cheque_final is not null
    and public.usuario_activo();
$$;

revoke all on function public.cheques_utilizados_cuenta(bigint) from public, anon, authenticated;
revoke all on function public.siguiente_cheque(bigint) from public, anon, authenticated;
revoke all on function public.chequeras_localidad(bigint) from public, anon;
grant execute on function public.chequeras_localidad(bigint) to authenticated;

-- Chequera nueva (cambia el cheque inicial): el contador vuelve a empezar.
create or replace function public.reiniciar_chequera() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.cheque_inicial is distinct from old.cheque_inicial and new.cheques_utilizados is not distinct from old.cheques_utilizados then
    new.cheques_utilizados := 0;
  end if;
  return new;
end;
$$;
drop trigger if exists cuentas_bancarias_chequera on public.cuentas_bancarias;
create trigger cuentas_bancarias_chequera before update of cheque_inicial on public.cuentas_bancarias
  for each row execute function public.reiniciar_chequera();

-- Al emitir un cheque se usa el mismo número que muestran las pantallas (solo cambia esa línea de la función).
do $$
declare
  v_def text := pg_get_functiondef('public.asignar_cheque()'::regprocedure);
  v_antes constant text := 'v_numero := cb.cheque_inicial + cb.cheques_utilizados;';
  v_ahora constant text := 'v_numero := public.siguiente_cheque(cb.id);';
begin
  if position(v_ahora in v_def) > 0 then
    raise notice '599: la emisión de cheques ya usaba la numeración nueva.';
  elsif position(v_antes in v_def) > 0 then
    execute replace(v_def, v_antes, v_ahora);
    raise notice '599: la emisión de cheques ya usa la numeración nueva.';
  else
    raise exception '599: la función asignar_cheque no es la esperada; no se cambió nada.';
  end if;
end;
$$;

notify pgrst, 'reload schema';

select l.codigo as empresa, cb.numero as cuenta, cb.cheque_inicial as inicial, cb.cheque_final as final,
       cb.cheque_final - cb.cheque_inicial + 1 as cheques, public.cheques_utilizados_cuenta(cb.id) as utilizados,
       cb.cheque_final - cb.cheque_inicial + 1 - public.cheques_utilizados_cuenta(cb.id) as disponibles,
       public.siguiente_cheque(cb.id) as siguiente
from public.cuentas_bancarias cb join public.localidades l on l.id = cb.localidad_id
where cb.cheque_inicial is not null and cb.cheque_final is not null
order by l.codigo, cb.numero;
