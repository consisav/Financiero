-- 764 · Boletas de pago: el mismo documento impreso con otro número no se registra dos veces.
--   Un banco puede imprimir la misma operación como lote (5001999888) y como nota de débito (50999888). Se reconoce por la cuenta, la fecha,
--   el valor, si es débito o crédito, y los últimos seis dígitos del número.
--   · Al cargarla se rechaza y dice de cuál es copia. Lo ya registrado queda señalado y no se puede contabilizar.
-- Se puede volver a ejecutar; no modifica datos. Si se vuelve a ejecutar el 697, el 755 o el 762, ejecutar este después.
begin;
create or replace function public.banco_doc_mismo(a text, b text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce((select x = y or (x ~ '^\d{8,}$' and y ~ '^\d{8,}$' and length(x) <> length(y) and right(x, 6) = right(y, 6) and left(x, 2) = left(y, 2)) from (select public.banco_doc_norm(a) x, public.banco_doc_norm(b) y) q), false);
$$;
create or replace function public.banco_doc_parecido(a text, b text) returns boolean language sql immutable set search_path = '' as $$
  select coalesce((select x <> y and x ~ '^\d{7,}$' and y ~ '^\d{7,}$' and (
      (length(x) = length(y) and (select count(*) from generate_series(1, length(x)) i where substr(x, i, 1) <> substr(y, i, 1)) = 1)
      or (length(x) = length(y) + 1 and exists (select 1 from generate_series(1, length(x)) i where left(x, i - 1) || substr(x, i + 1) = y))
      or (length(y) = length(x) + 1 and exists (select 1 from generate_series(1, length(y)) i where left(y, i - 1) || substr(y, i + 1) = x))
      or right(x, length(y)) = y or right(y, length(x)) = x or public.banco_doc_mismo(x, y))
    from (select public.banco_doc_norm(a) x, public.banco_doc_norm(b) y) q), false);
$$;
revoke all on function public.banco_doc_mismo(text, text) from public, anon, authenticated;
-- Boletas vigentes que son el mismo documento que los datos indicados: primero la contabilizada, después la que trae más detalle.
create or replace function public.banco_boleta_gemelas(p_cta bigint, p_lote text, p_fecha date, p_valor numeric, p_credito boolean, p_id bigint) returns setof public.banco_boletas
language sql stable security definer set search_path = '' as $$
  select b.* from public.banco_boletas b
  where b.cuenta_bancaria_id = p_cta and b.estado = 'REGISTRADA' and b.id is distinct from p_id and abs(b.fecha - p_fecha) <= 1 and p_valor in (b.valor, b.monto_total)
    and (coalesce(b.datos ->> 'naturaleza', '') = 'CREDITO') = coalesce(p_credito, false) and public.banco_doc_mismo(b.lote, p_lote)
  order by exists (select 1 from public.movimientos_bancarios m where m.id = b.movimiento_id and m.estado = 'ACTIVO') desc,
    (select count(*) from public.banco_boleta_lineas l where l.boleta_id = b.id and (l.proveedor_id is not null or l.nombre is not null)) desc, b.id;
$$;
revoke all on function public.banco_boleta_gemelas(bigint, text, date, numeric, boolean, bigint) from public, anon, authenticated;
-- Boletas pendientes que repiten otra: cuál es la original y si ya está contabilizada.
create or replace function public.banco_boletas_repetidas(p_loc bigint, p_id bigint default null) returns table (id bigint, original_id bigint, numero integer, lote text, folio integer, tipo text, partida_id bigint, poliza text)
language sql stable security definer set search_path = '' as $$
  select a.id, o.id, o.numero::integer, o.lote, m.folio::integer, m.tipo, m.partida_id, (select p.mes || '-' || p.numero from public.partidas p where p.id = m.partida_id)
  from public.banco_boletas a
  cross join lateral (select g.* from public.banco_boleta_gemelas(a.cuenta_bancaria_id, a.lote, a.fecha, a.valor, coalesce(a.datos ->> 'naturaleza', '') = 'CREDITO', a.id) g limit 1) o
  left join public.movimientos_bancarios m on m.id = o.movimiento_id and m.estado = 'ACTIVO'
  where a.localidad_id = p_loc and (p_id is null or a.id = p_id) and a.estado = 'REGISTRADA' and coalesce(public.hos_org_mia(a.organizacion_id), false)
    and not exists (select 1 from public.movimientos_bancarios x where x.id = a.movimiento_id and x.estado = 'ACTIVO')
    and (m.id is not null or a.id not in (select w.id from (select z.id, (select count(*) from public.banco_boleta_lineas l where l.boleta_id = z.id and (l.proveedor_id is not null or l.nombre is not null)) n from public.banco_boletas z where z.id in (a.id, o.id)) w order by w.n desc, w.id limit 1));
$$;
revoke all on function public.banco_boletas_repetidas(bigint, bigint) from public, anon;
grant execute on function public.banco_boletas_repetidas(bigint, bigint) to authenticated;

-- No se registra ni se contabiliza dos veces, venga de donde venga.
create or replace function public.banco_boleta_repetida_tg() returns trigger language plpgsql security definer set search_path = '' as $$
declare o public.banco_boletas; v_f integer;
begin
  if new.estado <> 'REGISTRADA' then return new; end if;
  if tg_op = 'UPDATE' then
    if new.movimiento_id is not null and new.movimiento_id is distinct from old.movimiento_id then
      select g.* into o from public.banco_boleta_gemelas(new.cuenta_bancaria_id, new.lote, new.fecha, new.valor, coalesce(new.datos ->> 'naturaleza', '') = 'CREDITO', new.id) g join public.movimientos_bancarios m on m.id = g.movimiento_id and m.estado = 'ACTIVO' limit 1;
      if o.id is not null then select folio into v_f from public.movimientos_bancarios where id = o.movimiento_id;
        raise exception 'Es el mismo documento que la boleta % (lote %), ya contabilizada con la nota %: no se registra dos veces.', o.numero, o.lote, v_f; end if;
    end if;
    if old.estado = 'REGISTRADA' and (new.cuenta_bancaria_id, upper(new.lote), new.fecha, new.valor) is not distinct from (old.cuenta_bancaria_id, upper(old.lote), old.fecha, old.valor) then return new; end if;
  end if;
  select * into o from public.banco_boleta_gemelas(new.cuenta_bancaria_id, new.lote, new.fecha, new.valor, coalesce(new.datos ->> 'naturaleza', '') = 'CREDITO', new.id) limit 1;
  if o.id is not null then raise exception 'Es el mismo documento que la boleta % (lote %): no se registra dos veces.', o.numero, o.lote; end if;
  return new;
end $$;
revoke all on function public.banco_boleta_repetida_tg() from public, anon, authenticated;
drop trigger if exists banco_boletas_repetida on public.banco_boletas;
create trigger banco_boletas_repetida before insert or update on public.banco_boletas for each row execute function public.banco_boleta_repetida_tg();

-- Al cargar: también busca el mismo documento con otro número. Al registrar pendientes: dice de cuál es copia.
do $do$
declare v text; a text; b text;
begin
  v := pg_get_functiondef('public.banco_boleta_ingresada(jsonb)'::regprocedure);
  if v not like '%banco_doc_mismo%' then
    v := replace(v, 'v_h text := nullif(p ->> ''huella'', '''');', 'v_h text := nullif(p ->> ''huella'', ''''); v_f date := nullif(p ->> ''fecha'', '''')::date; v_v numeric := nullif(p ->> ''valor'', '''')::numeric; v_cr boolean := coalesce((p ->> ''credito'')::boolean, false);');
    a := 'and ((b.cuenta_bancaria_id = v_cta and upper(b.lote) = v_lote)';
    if position(a in v) = 0 then raise exception 'No se pudo actualizar banco_boleta_ingresada: ejecuta antes el 697.'; end if;
    v := replace(v, a, a || ' or (b.cuenta_bancaria_id = v_cta and abs(b.fecha - v_f) <= 1 and v_v in (b.valor, b.monto_total) and (coalesce(b.datos ->> ''naturaleza'', '''') = ''CREDITO'') = v_cr and public.banco_doc_mismo(b.lote, v_lote))');
    a := 'and ((nullif(c.datos ->> ''cuenta_bancaria_id'', '''')::bigint = v_cta and upper(trim(c.datos ->> ''lote'')) = v_lote)';
    if position(a in v) = 0 then raise exception 'No se pudo actualizar banco_boleta_ingresada: ejecuta antes el 697.'; end if;
    v := replace(v, a, a || ' or (nullif(c.datos ->> ''cuenta_bancaria_id'', '''')::bigint = v_cta and nullif(c.datos ->> ''fecha'', '''') = v_f::text and nullif(c.datos ->> ''monto_total'', '''')::numeric = v_v and (coalesce(c.datos -> ''datos'' ->> ''naturaleza'', '''') = ''CREDITO'') = v_cr and public.banco_doc_mismo(c.datos ->> ''lote'', v_lote))');
    execute v;
  end if;
  v := pg_get_functiondef('public.banco_boleta_cargar(jsonb)'::regprocedure);
  if v not like '%''credito''%' then
    a := '''cuenta_bancaria_id'', p -> ''datos'' ->> ''cuenta_bancaria_id''';
    if position(a in v) = 0 then raise exception 'No se pudo actualizar banco_boleta_cargar: ejecuta antes el 695.'; end if;
    execute replace(v, a, a || ', ''fecha'', p -> ''datos'' ->> ''fecha'', ''valor'', p -> ''datos'' ->> ''monto_total'', ''credito'', coalesce(p -> ''datos'' -> ''datos'' ->> ''naturaleza'', '''') = ''CREDITO''');
  end if;
  v := pg_get_functiondef('public.banco_auto_procesar(bigint,bigint,boolean)'::regprocedure);
  if v not like '%banco_boletas_repetidas%' then
    a := 'if coalesce(b.datos ->> ''naturaleza'', '''') <> ''CREDITO'' and exists (select 1 from public.banco_ec_lineas q';
    if position(a in v) = 0 then raise exception 'No se pudo actualizar banco_auto_procesar: ejecuta antes el 762.'; end if;
    b := 'select format(''Es el mismo documento que la boleta %s (lote %s)%s: no se registra dos veces.'', q.numero, q.lote, case when q.folio is not null then '', ya contabilizada con la nota '' || q.folio else '''' end) into v_mot from public.banco_boletas_repetidas(p_loc, b.id) q;
      if v_mot is not null then raise exception ''%'', v_mot; end if;
      ';
    execute replace(v, a, b || a);
  end if;
end $do$;
notify pgrst, 'reload schema';
commit;
