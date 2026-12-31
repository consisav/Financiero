-- 763 · Estado de cuenta: volver a cargarlo actualiza el que ya existe, sin reversarlo.
--   Las líneas que ya estaban conservan su documento, su boleta y su liquidación; se agregan las nuevas y se corrigen las que el banco cambió.
--   Una línea por revisar que el archivo completo ya no trae se quita; si está enlazada u omitida, se conserva y se avisa.
--   Si estaba aplicado a la conciliación y hay cambios, vuelve a «Cargado» conservando sus enlaces. Un mes con la conciliación cerrada no cambia.
-- Se puede volver a ejecutar; al instalarlo no modifica datos. Requiere 760 y 762.
begin;
create or replace function public.banco_ec_actualizar(p_estado bigint, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e public.banco_estados_cuenta; v_ini date; v_fin date; v_vi date; v_vf date; v_si numeric := (p ->> 'saldo_inicial')::numeric; v_sf numeric := (p ->> 'saldo_final')::numeric; v_todo boolean; v_n integer; v_nue integer; v_cam integer; v_qui integer := 0; v_con integer; v_igual integer; v_apl boolean; x record; v_deb numeric; v_cre numeric;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cargar estados de cuenta.'; end if;
  select * into e from public.banco_estados_cuenta where id = p_estado for update;
  if e.id is null then raise exception 'El estado de cuenta no existe.'; end if;
  if not coalesce(public.hos_org_mia(e.organizacion_id), false) then raise exception 'Sin acceso a la empresa.'; end if;
  if exists (select 1 from public.conciliaciones where cuenta_bancaria_id = e.cuenta_bancaria_id and anio = e.anio and mes = e.mes and estado = 'CERRADA') then raise exception 'La conciliación de %/% está cerrada: reversa su cierre para actualizar el estado de cuenta.', e.mes, e.anio; end if;
  if jsonb_typeof(p -> 'lineas') is distinct from 'array' or jsonb_array_length(p -> 'lineas') = 0 then raise exception 'El archivo no trae líneas.'; end if;
  create temp table if not exists pg_temp.tmp_ec (o integer, fecha date, documento text, descripcion text, debito numeric, credito numeric, saldo numeric, id bigint) on commit drop;
  truncate pg_temp.tmp_ec;
  insert into pg_temp.tmp_ec select o, (l ->> 'fecha')::date, nullif(trim(l ->> 'documento'), ''), l ->> 'descripcion', round(coalesce((l ->> 'debito')::numeric, 0), 2), round(coalesce((l ->> 'credito')::numeric, 0), 2), (l ->> 'saldo')::numeric, null
  from jsonb_array_elements(p -> 'lineas') with ordinality j(l, o);
  select min(fecha), max(fecha) into v_ini, v_fin from pg_temp.tmp_ec;
  select min(fecha), max(fecha), count(*) into v_vi, v_vf, v_n from public.banco_ec_lineas where estado_cuenta_id = e.id;
  -- 1. La misma línea: número, valor y fecha; 2. con la fecha corregida; 3. con el número corregido por el banco.
  for x in select 1 k union all select 2 union all select 3 order by 1 loop
    with a as (select t.o, t.fecha, t.debito, t.credito, public.banco_doc_norm(t.documento) d, t.saldo from pg_temp.tmp_ec t where t.id is null),
    b as (select l.id, l.linea, l.fecha, l.debito, l.credito, public.banco_doc_norm(l.documento) d, l.saldo from public.banco_ec_lineas l where l.estado_cuenta_id = e.id and not exists (select 1 from pg_temp.tmp_ec z where z.id = l.id)),
    ka as (select a.*, row_number() over (partition by a.debito, a.credito, case when x.k < 3 then a.d end, case when x.k <> 2 then a.fecha end, case when x.k = 3 then a.saldo end order by a.fecha, a.o) r from a where x.k <> 3 or a.saldo is not null),
    kb as (select b.*, row_number() over (partition by b.debito, b.credito, case when x.k < 3 then b.d end, case when x.k <> 2 then b.fecha end, case when x.k = 3 then b.saldo end order by b.fecha, b.linea) r from b where x.k <> 3 or b.saldo is not null)
    update pg_temp.tmp_ec t set id = kb.id from ka join kb on kb.debito = ka.debito and kb.credito = ka.credito and kb.r = ka.r
      and case x.k when 1 then kb.d is not distinct from ka.d and kb.fecha = ka.fecha when 2 then kb.d = ka.d and abs(kb.fecha - ka.fecha) <= 10 else kb.fecha = ka.fecha and kb.saldo = ka.saldo end
    where t.o = ka.o;
  end loop;
  select count(*) filter (where id is not null), count(*) filter (where id is null) into v_igual, v_nue from pg_temp.tmp_ec;
  -- Si se cruzan las fechas y ninguna línea coincide, no es el mismo estado de cuenta.
  if v_n > 0 and v_igual = 0 and v_ini <= v_vf and v_fin >= v_vi then return jsonb_build_object('distinto', true, 'lineas', v_n); end if;
  select count(*) into v_cam from pg_temp.tmp_ec t join public.banco_ec_lineas l on l.id = t.id
  where (l.fecha, coalesce(l.documento, ''), coalesce(l.descripcion, ''), coalesce(l.saldo, -1)) is distinct from (t.fecha, coalesce(t.documento, ''), coalesce(t.descripcion, ''), coalesce(t.saldo, l.saldo, -1));
  -- El archivo es completo si cubre las fechas de lo cargado y sus saldos cuadran.
  v_todo := v_n = 0 or (v_ini <= v_vi and v_fin >= v_vf and v_si is not null and v_sf is not null and abs(v_si + (select sum(credito - debito) from pg_temp.tmp_ec) - v_sf) <= 0.01);
  v_apl := e.estado = 'APLICADO';
  select count(*) into v_con from public.banco_ec_lineas l where l.estado_cuenta_id = e.id and not exists (select 1 from pg_temp.tmp_ec t where t.id = l.id);
  if v_nue = 0 and v_cam = 0 and (v_con = 0 or not v_todo) then return jsonb_build_object('nuevas', 0, 'cambiadas', 0, 'quitadas', 0, 'conservadas', v_con, 'iguales', v_igual, 'aplicado', v_apl, 'sin_cambios', true); end if;
  if v_apl then perform public.banco_ec_reversar(e.id); end if;
  if v_todo then
    delete from public.banco_ec_lineas l where l.estado_cuenta_id = e.id and l.estado = 'PENDIENTE' and l.movimiento_id is null and l.boleta_id is null and l.liquidacion is null and not exists (select 1 from pg_temp.tmp_ec t where t.id = l.id);
    get diagnostics v_qui = row_count;
  end if;
  update public.banco_ec_lineas set linea = linea + 1000000 where estado_cuenta_id = e.id;
  update public.banco_ec_lineas l set fecha = t.fecha, documento = t.documento, descripcion = t.descripcion, saldo = coalesce(t.saldo, l.saldo) from pg_temp.tmp_ec t where t.id = l.id
    and (l.fecha, coalesce(l.documento, ''), coalesce(l.descripcion, ''), coalesce(l.saldo, -1)) is distinct from (t.fecha, coalesce(t.documento, ''), coalesce(t.descripcion, ''), coalesce(t.saldo, l.saldo, -1));
  for x in select * from pg_temp.tmp_ec where id is null order by o loop
    insert into public.banco_ec_lineas (estado_cuenta_id, linea, fecha, documento, descripcion, debito, credito, saldo) values (e.id, 2000000 + x.o, x.fecha, x.documento, x.descripcion, x.debito, x.credito, x.saldo) returning id into v_n;
    update pg_temp.tmp_ec set id = v_n where o = x.o;
  end loop;
  v_con := v_con - v_qui;
  update public.banco_ec_lineas l set linea = q.n from (
    select y.id, row_number() over (order by case when v_con > 0 then y.fecha end, t.o nulls last, y.linea) n from public.banco_ec_lineas y left join pg_temp.tmp_ec t on t.id = y.id where y.estado_cuenta_id = e.id) q where q.id = l.id;
  select sum(debito), sum(credito) into v_deb, v_cre from public.banco_ec_lineas where estado_cuenta_id = e.id;
  v_si := case when v_vi is null or v_ini <= v_vi then coalesce(v_si, e.saldo_inicial) else e.saldo_inicial end;
  v_sf := case when v_vf is null or v_fin >= v_vf then coalesce(v_sf, v_si + v_cre - v_deb) else e.saldo_final end;
  update public.banco_estados_cuenta set archivo = coalesce(p ->> 'archivo', archivo), formato = coalesce(p ->> 'formato', formato), saldo_inicial = round(v_si, 2), saldo_final = round(v_sf, 2), total_debitos = v_deb, total_creditos = v_cre where id = e.id;
  return jsonb_build_object('nuevas', v_nue, 'cambiadas', v_cam, 'quitadas', v_qui, 'conservadas', v_con, 'iguales', v_igual, 'aplicado', v_apl);
end $$;
revoke all on function public.banco_ec_actualizar(bigint, jsonb) from public, anon;
grant execute on function public.banco_ec_actualizar(bigint, jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
