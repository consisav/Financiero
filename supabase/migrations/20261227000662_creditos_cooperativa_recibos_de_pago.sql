-- Script 662 · Créditos Cooperativa: Recibos de pago (Mantenimientos › Créditos).
--   1. cre_pagar_conceptos: opera un recibo con el valor exacto de interés, capital, otros, mora y gastos de una o de varias cuotas.
--      Cada línea del recibo queda unida a su cuota y el concepto dice qué cuotas se pagaron.
--   2. Un documento del expediente puede quedar unido al recibo que respalda (boleta de depósito, cheque o transferencia).
--   3. Opción del menú «Recibos de pago».
-- Requiere 655, 656 y 660. Se puede ejecutar de nuevo. No contiene datos.
set lock_timeout = '20s';

-- p_lineas: [{"cuota": id, "interes": 0, "capital": 0, "otros": 0, "mora": 0, "gastos": 0}]
create or replace function public.cre_pagar_conceptos(p_credito bigint, p_fecha date, p_lineas jsonb, p_formas jsonb, p_concepto text default null) returns bigint
language plpgsql security definer set search_path = '' as $f$
declare c public.cre_creditos; q record; v_rec bigint; v_total numeric; v_n integer; v_nums text; t numeric[] := array[0, 0, 0, 0, 0]::numeric[];
begin
  c := public.cre_operable(p_credito);
  if p_lineas is null or jsonb_typeof(p_lineas) <> 'array' or jsonb_array_length(p_lineas) = 0 then raise exception 'Elige la cuota que se paga.'; end if;
  perform 1 from public.cre_cuotas where credito_id = c.id order by numero for update;
  if exists (select 1 from jsonb_to_recordset(p_lineas) x(cuota bigint) group by cuota having count(*) > 1) then raise exception 'Una cuota está repetida en el pago.'; end if;
  if exists (select 1 from jsonb_to_recordset(p_lineas) x(cuota bigint) left join public.cre_cuotas k on k.id = x.cuota and k.credito_id = c.id where k.id is null) then raise exception 'La cuota no es de este crédito.'; end if;
  if exists (select 1 from jsonb_to_recordset(p_lineas) x(interes numeric, capital numeric, otros numeric, mora numeric, gastos numeric) where least(x.interes, x.capital, x.otros, x.mora, x.gastos) < 0) then raise exception 'Los valores no pueden ser negativos.'; end if;
  select coalesce(sum(round(coalesce(x.interes, 0), 2) + round(coalesce(x.capital, 0), 2) + round(coalesce(x.otros, 0), 2) + round(coalesce(x.mora, 0), 2) + round(coalesce(x.gastos, 0), 2)), 0) into v_total
  from jsonb_to_recordset(p_lineas) x(interes numeric, capital numeric, otros numeric, mora numeric, gastos numeric);
  if v_total <= 0 then raise exception 'Escribe cuánto se paga.'; end if;
  select count(*), string_agg(k.numero::text, ', ' order by k.numero) into v_n, v_nums from jsonb_to_recordset(p_lineas) x(cuota bigint, interes numeric, capital numeric, otros numeric, mora numeric, gastos numeric) join public.cre_cuotas k on k.id = x.cuota
  where coalesce(x.interes, 0) + coalesce(x.capital, 0) + coalesce(x.otros, 0) + coalesce(x.mora, 0) + coalesce(x.gastos, 0) > 0;
  v_rec := public.cre_recibo_int(c.localidad_id, 'INGRESO', 'CUOTA', p_fecha, c.asociado_id, c.id,
    coalesce(nullif(trim(p_concepto), ''), 'PAGO DE CRÉDITO NO. ' || c.codigo || case when v_n = 1 then ' · CUOTA NO. ' else ' · CUOTAS NO. ' end || v_nums || ' · ASOCIADO NO. ' || (select codigo from public.cre_asociados where id = c.asociado_id)), p_formas - 'compensado', v_total);
  for q in select k.*, round(coalesce(x.interes, 0), 2) i, round(coalesce(x.capital, 0), 2) kp, round(coalesce(x.otros, 0), 2) o, round(coalesce(x.mora, 0), 2) m, round(coalesce(x.gastos, 0), 2) g
    from jsonb_to_recordset(p_lineas) x(cuota bigint, interes numeric, capital numeric, otros numeric, mora numeric, gastos numeric) join public.cre_cuotas k on k.id = x.cuota order by k.numero loop
    continue when q.i + q.kp + q.o + q.m + q.g = 0;
    if q.i > q.interes - q.pag_interes then raise exception 'La cuota No. % solo debe Q % de interés.', q.numero, q.interes - q.pag_interes; end if;
    if q.kp > q.capital - q.pag_capital then raise exception 'La cuota No. % solo debe Q % de capital.', q.numero, q.capital - q.pag_capital; end if;
    if q.o > q.otros - q.pag_otros then raise exception 'La cuota No. % solo debe Q % de otros cobros.', q.numero, q.otros - q.pag_otros; end if;
    if q.m > q.mora - q.pag_mora then raise exception 'La cuota No. % solo debe Q % de mora.', q.numero, q.mora - q.pag_mora; end if;
    if q.g > q.gastos - q.pag_gastos then raise exception 'La cuota No. % solo debe Q % de gastos administrativos.', q.numero, q.gastos - q.pag_gastos; end if;
    update public.cre_cuotas set pag_interes = pag_interes + q.i, pag_capital = pag_capital + q.kp, pag_otros = pag_otros + q.o, pag_mora = pag_mora + q.m, pag_gastos = pag_gastos + q.g where id = q.id;
    insert into public.cre_recibo_lineas (organizacion_id, localidad_id, recibo_id, cuota_id, capital, interes, otros, mora, gastos) values (0, c.localidad_id, v_rec, q.id, q.kp, q.i, q.o, q.m, q.g);
    t := array[t[1] + q.kp, t[2] + q.i, t[3] + q.o, t[4] + q.m, t[5] + q.g];
  end loop;
  update public.cre_recibos set capital = t[1], interes = t[2], otros = t[3], mora = t[4], gastos = t[5] where id = v_rec;
  perform public.cre_revisar_fin(c.id);
  return v_rec;
end;
$f$;
revoke execute on function public.cre_pagar_conceptos(bigint, date, jsonb, jsonb, text) from public, anon;
grant execute on function public.cre_pagar_conceptos(bigint, date, jsonb, jsonb, text) to authenticated;

-- ---------- Documentos de pago ----------
alter table public.cre_documentos add column if not exists recibo_id bigint references public.cre_recibos(id) on delete set null;
create index if not exists cre_documentos_recibo on public.cre_documentos (recibo_id) where recibo_id is not null;
create or replace function public.cre_documento_recibo() returns trigger language plpgsql security definer set search_path = '' as $f$
begin
  if new.recibo_id is not null and not exists (select 1 from public.cre_recibos where id = new.recibo_id and asociado_id = new.asociado_id) then raise exception 'El recibo no es de este asociado.'; end if;
  return new;
end;
$f$;
revoke execute on function public.cre_documento_recibo() from public, anon, authenticated;
drop trigger if exists cre_documentos_c_recibo on public.cre_documentos;
create trigger cre_documentos_c_recibo before insert or update of recibo_id, asociado_id on public.cre_documentos for each row execute function public.cre_documento_recibo();

-- ---------- Menú ----------
do $$
declare v_mod bigint; v_orden integer;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'CRE' limit 1;
  if v_mod is null or exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = 'cre-recibos-pago') then return; end if;
  select coalesce(max(orden), 0) + 1 into v_orden from public.opciones_sistema;
  insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, 'mantenimientos', 'Créditos', 'cre-recibos-pago', 'Recibos de pago', v_orden);
end $$;
notify pgrst, 'reload schema';
select 'Créditos Cooperativa: Recibos de pago instalado.' as resultado;
