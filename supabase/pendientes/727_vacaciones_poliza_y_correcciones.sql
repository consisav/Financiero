-- 727 · Correcciones encontradas al redactar los manuales.
--   1. Nóminas › Liquidación de vacaciones: al registrar el pago se genera su póliza; al reversarlo, se anula.
--      Debe: provisión de vacaciones (si está elegida en Nóminas › Parámetros), el gasto de vacaciones o el de la transacción de nómina.
--      Haber: IGSS laboral, préstamos, otras deducciones y el líquido en sueldos por pagar, con las cuentas de la nómina.
--      La cuota patronal se calcula en la misma proporción que el IGSS descontado, como en las nóminas especiales.
--      Si falta una cuenta o el mes está cerrado, el pago se registra igual y el motivo queda en «partida_error».
--      No contabiliza vacaciones pagadas antes de este script: esas se generan una por una desde la pantalla.
--   2. Lotificaciones › Contabilización: «Generar pendientes» respeta el filtro «Operación».
--   3. Créditos: los parámetros y las cuentas contables solo los cambia un administrador.
--   4. Créditos: la cuenta de cartera de un tipo de crédito debe ser una cuenta de movimiento del catálogo.
-- Requiere 412, 655, 676 y 683. Se puede ejecutar más de una vez.
begin;

-- ---------- 1. Póliza de las vacaciones ----------
alter table public.nom_vacaciones add column if not exists partida_id bigint references public.partidas (id) on delete set null;
alter table public.nom_vacaciones add column if not exists transaccion_id bigint references public.transacciones_contables (id) on delete set null;
alter table public.nom_vacaciones add column if not exists partida_error text;
create index if not exists nom_vacaciones_partida_id_idx on public.nom_vacaciones (partida_id);
create index if not exists nom_vacaciones_transaccion_id_idx on public.nom_vacaciones (transaccion_id);

create or replace function public.nom_vac_lineas_poliza(p_id bigint) returns table (orden bigint, concepto text, cuenta_id bigint, codigo text, nombre text, debe numeric, haber numeric)
language plpgsql stable security definer set search_path to '' as $f$
declare v public.nom_vacaciones; pr public.nom_parametros; v_area text; v_trx bigint; v_cat bigint; v_patr numeric;
begin
  select * into v from public.nom_vacaciones where id = p_id;
  if v.id is null then return; end if;
  select * into pr from public.nom_parametros where localidad_id = v.localidad_id;
  select coalesce(public.nom_area_gasto(d.nombre), 'A') into v_area from public.nom_empleados e left join public.nom_departamentos d on d.id = e.departamento_id where e.id = v.empleado_id;
  v_trx := coalesce(v.transaccion_id, public.nom_transaccion_sugerida(v.localidad_id));
  select k.id into v_cat from public.catalogos_cuentas k where k.localidad_id = v.localidad_id and k.activo order by k.version desc limit 1;
  v_patr := case when coalesce(pr.igss_laboral, 0) > 0 then round(coalesce(v.igss, 0) * pr.igss_patronal / pr.igss_laboral, 2) else 0 end;
  return query
  with cta as (   -- cuentas de movimiento vigentes del catálogo
    select c.id, c.codigo cod, c.nombre nom from public.cuentas c where c.catalogo_id = v_cat and c.vigente and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = c.id)
  ), trx as (
    select distinct public.nom_concepto_cuenta(l.columna_nomina, c.nom, 'VACACIONES') col, public.nom_area_gasto(c.nom) area, c.cod
    from public.transaccion_cuentas l join cta c on c.cod = l.cuenta_codigo where l.transaccion_id = v_trx
  ), val as (
    select * from (values
      (1, 'VACACIONES', 'VACACIONES', coalesce(pr.cta_prov_vacaciones, pr.cta_gasto_vacaciones, pr.cta_bono14_aguinaldo), coalesce(v.pago_ordinario, 0) + coalesce(v.pago_extra, 0) + coalesce(v.pago_bonificacion, 0), 0::numeric),
      (2, 'CUOTA PATRONAL GASTO', 'CUOTA PATRONAL IGSS, INTECAP E IRTRA', pr.cta_igss_patronal, v_patr, 0),
      (3, 'IGSS LABORAL POR PAGAR', 'IGSS LABORAL POR PAGAR', pr.cta_igss_por_pagar, 0, coalesce(v.igss, 0) + coalesce(v.igss_anticipo, 0)),
      (4, 'IGSS PATRONAL POR PAGAR', 'CUOTA PATRONAL POR PAGAR', pr.cta_igss_por_pagar, 0, v_patr),
      (5, 'PRESTAMOS', 'ANTICIPOS Y PRÉSTAMOS A EMPLEADOS', pr.cta_prestamos, 0, coalesce(v.prestamos, 0)),
      (6, 'OTROS DESCUENTOS', 'OTROS DESCUENTOS', pr.cta_otros_descuentos, 0, coalesce(v.otras_deducciones, 0)),
      (7, 'LIQUIDO', 'SUELDOS POR PAGAR (LÍQUIDO)', pr.cta_sueldos_por_pagar, 0, coalesce(v.liquido, 0))) as x(o, col, txt, par, debe, haber)
    where x.debe <> 0 or x.haber <> 0
  ), eleg as (   -- primero la cuenta de los parámetros; si no está, la de la transacción de nómina
    select a.*, coalesce((select c.cod from cta c where c.cod = a.par),
      (select min(t.cod) from trx t where t.col = a.col and t.area = v_area having count(*) = 1),
      (select min(t.cod) from trx t where t.col = a.col and t.area is null having count(*) = 1),
      (select min(t.cod) from trx t where t.col = a.col having count(*) = 1),
      (select min(t.cod) from trx t where t.col = a.col and t.area = 'A' having count(*) = 1),
      case when a.o = 1 then coalesce((select min(t.cod) from trx t where t.col = 'PRESTACIONES' and t.area = v_area having count(*) = 1), (select min(t.cod) from trx t where t.col = 'PRESTACIONES' having count(*) = 1)) end) cod
    from val a
  ), fin as (   -- otros descuentos sin cuenta propia van a la del líquido
    select e.o, e.txt, coalesce(e.cod, case when e.o = 6 then (select y.cod from eleg y where y.o = 7) end) cod, e.debe, e.haber from eleg e
  )
  select row_number() over (order by f.o), f.txt, c.id, f.cod, c.nom, f.debe, f.haber from fin f left join cta c on c.cod = f.cod order by f.o;
end;
$f$;

-- Crea la póliza de unas vacaciones pagadas (interno). Si ya tiene una vigente, la devuelve.
create or replace function public.nom_vac_poliza_int(p_id bigint) returns bigint language plpgsql security definer set search_path to '' as $f$
declare v public.nom_vacaciones; v_emp text; v_falta text; v_d numeric; v_h numeric; v_partida bigint; v_trx bigint; v_tipo bigint; v_gtq bigint;
begin
  select * into v from public.nom_vacaciones where id = p_id for update;
  if v.id is null then raise exception 'El registro de vacaciones no existe.'; end if;
  if v.estado <> 'PAGADA' or v.fecha_pago is null then raise exception 'La póliza se genera al registrar el pago de las vacaciones.'; end if;
  if exists (select 1 from public.partidas where id = v.partida_id and estado = 'VIGENTE') then return v.partida_id; end if;
  v_trx := public.nom_asegurar_transaccion(v.localidad_id);
  update public.nom_vacaciones set transaccion_id = v_trx where id = p_id and transaccion_id is distinct from v_trx;
  select string_agg(distinct l.concepto, ', ') filter (where l.cuenta_id is null), sum(l.debe), sum(l.haber) into v_falta, v_d, v_h from public.nom_vac_lineas_poliza(p_id) l;
  if v_d is null then raise exception 'Las vacaciones no tienen valores para contabilizar.'; end if;
  if v_falta is not null then raise exception 'Faltan cuentas de movimiento para: %. Elígelas en la transacción de nómina o en Nóminas › Parámetros.', v_falta; end if;
  if v_d <> v_h then raise exception 'La póliza no cuadra: debe % y haber %.', v_d, v_h; end if;
  select e.codigo::text into v_emp from public.nom_empleados e where e.id = v.empleado_id;
  select id into v_tipo from public.tipos_partida where siglas = 'PN'; if v_tipo is null then select id into v_tipo from public.tipos_partida order by codigo limit 1; end if;
  select id into v_gtq from public.monedas where iso = 'GTQ' limit 1;
  insert into public.partidas (organizacion_id, localidad_id, anio, mes, tipo_partida_id, descripcion, moneda_id, tipo_cambio, justificacion, transaccion_id)
  values (v.organizacion_id, v.localidad_id, extract(year from v.fecha_pago)::int, extract(month from v.fecha_pago)::int, v_tipo,
    left(format('PAGO DE VACACIONES · EMPLEADO %s · DEL %s AL %s', coalesce(v_emp, ''), to_char(v.desde, 'DD/MM/YYYY'), to_char(v.hasta, 'DD/MM/YYYY')), 300), v_gtq, 1, 'Generada desde Nóminas · liquidación de vacaciones ' || v.id, v_trx)
  returning id into v_partida;
  insert into public.partida_lineas (partida_id, linea, cuenta_id, concepto, debe, haber)
  select v_partida, l.orden, l.cuenta_id, l.concepto, l.debe, l.haber from public.nom_vac_lineas_poliza(p_id) l;
  update public.nom_vacaciones set partida_id = v_partida, partida_error = null where id = p_id;
  return v_partida;
end;
$f$;

create or replace function public.nom_vac_poliza_estado() returns trigger language plpgsql security definer set search_path to '' as $f$
declare v_error text;
begin
  if new.estado = 'PAGADA' then
    begin perform public.nom_vac_poliza_int(new.id);
    exception when others then v_error := sqlerrm; update public.nom_vacaciones set partida_error = v_error where id = new.id; end;
  elsif old.estado = 'PAGADA' then
    -- Si la póliza es definitiva o el mes está cerrado, el pago tampoco se reversa.
    perform public.nom_poliza_anular_int(new.partida_id, 'Reversión del pago de vacaciones');
    update public.nom_vacaciones set partida_error = null where id = new.id and partida_error is not null;
  end if;
  return null;
end;
$f$;
drop trigger if exists nom_vacaciones_poliza on public.nom_vacaciones;
create trigger nom_vacaciones_poliza after update of estado on public.nom_vacaciones for each row when (new.estado is distinct from old.estado) execute function public.nom_vac_poliza_estado();

-- Unas vacaciones con póliza vigente no se borran: primero se reversa el pago.
create or replace function public.nom_vac_no_borrar() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  if exists (select 1 from public.partidas where id = old.partida_id and estado = 'VIGENTE') then raise exception 'Estas vacaciones ya tienen póliza: reversa primero el pago en Liquidación de vacaciones.'; end if;
  return old;
end;
$f$;
drop trigger if exists nom_vacaciones_no_borrar on public.nom_vacaciones;
create trigger nom_vacaciones_no_borrar before delete on public.nom_vacaciones for each row execute function public.nom_vac_no_borrar();

create or replace function public.nom_vac_generar_partida(p_id bigint) returns bigint language plpgsql security definer set search_path to '' as $f$
begin
  if not public.puede_editar_catalogos() or not exists (select 1 from public.nom_vacaciones v where v.id = p_id and (public.es_superadmin_global() or v.organizacion_id = any (public.mis_organizaciones()))) then raise exception 'No tienes permiso para contabilizar estas vacaciones.'; end if;
  return public.nom_vac_poliza_int(p_id);
end;
$f$;
create or replace function public.nom_vac_vista_poliza(p_id bigint) returns jsonb language plpgsql stable security definer set search_path to '' as $f$
declare v public.nom_vacaciones;
begin
  select * into v from public.nom_vacaciones where id = p_id;
  if v.id is null or not public.usuario_activo() or not (public.es_superadmin_global() or v.organizacion_id = any (public.mis_organizaciones())) then raise exception 'No tienes acceso.'; end if;
  return jsonb_build_object('transaccion_id', coalesce(v.transaccion_id, public.nom_transaccion_sugerida(v.localidad_id)), 'sugerida', v.transaccion_id is null,
    'lineas', coalesce((select jsonb_agg(to_jsonb(l) order by l.orden) from public.nom_vac_lineas_poliza(p_id) l), '[]'::jsonb));
end;
$f$;
revoke all on function public.nom_vac_lineas_poliza(bigint), public.nom_vac_poliza_int(bigint), public.nom_vac_poliza_estado(), public.nom_vac_no_borrar(), public.nom_vac_generar_partida(bigint), public.nom_vac_vista_poliza(bigint) from public, anon, authenticated;
grant execute on function public.nom_vac_generar_partida(bigint), public.nom_vac_vista_poliza(bigint) to authenticated;

-- ---------- 2. Lotificaciones: generar solo las pendientes de una operación ----------
drop function if exists public.lot_contabilizar_lote(bigint, date, date);
create or replace function public.lot_contabilizar_lote(p_loc bigint, p_desde date, p_hasta date, p_origen text default null) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare x record; n integer := 0; v_mal jsonb := '[]'::jsonb;
begin
  perform public.lot_exige((select organizacion_id from public.localidades where id = p_loc));
  for x in select o.origen, o.ref, o.tipo || ' ' || o.documento t from public.lot_operaciones o where o.localidad_id = p_loc and o.situacion = 'PENDIENTE' and (p_origen is null or o.origen = p_origen) and o.fecha between coalesce(p_desde, '1900-01-01') and coalesce(p_hasta, public.lot_hoy()) order by o.fecha, case o.origen when 'FACTURA' then 1 else 2 end, o.ref limit 300 loop
    begin perform public.lot_contabilizar_int(x.origen, x.ref); n := n + 1; exception when others then v_mal := v_mal || jsonb_build_object('operacion', x.t, 'motivo', sqlerrm); end;
  end loop;
  return jsonb_build_object('hechas', n, 'errores', v_mal);
end;
$f$;
revoke all on function public.lot_contabilizar_lote(bigint, date, date, text) from public, anon, authenticated;
grant execute on function public.lot_contabilizar_lote(bigint, date, date, text) to authenticated;

-- ---------- 3. Créditos: parámetros y cuentas solo para administradores ----------
-- Son reglas restrictivas: se suman a las del 655, así que repetir aquel script no las quita.
do $d$
declare t text;
begin
  foreach t in array array['cre_parametros', 'cre_cuentas'] loop
    execute format('drop policy if exists %I on public.%I', t || ': administra crear', t);
    execute format('drop policy if exists %I on public.%I', t || ': administra modificar', t);
    execute format('drop policy if exists %I on public.%I', t || ': administra quitar', t);
    execute format('create policy %I on public.%I as restrictive for insert to authenticated with check ((select public.puede_editar_catalogos()))', t || ': administra crear', t);
    execute format('create policy %I on public.%I as restrictive for update to authenticated using ((select public.puede_editar_catalogos())) with check ((select public.puede_editar_catalogos()))', t || ': administra modificar', t);
    execute format('create policy %I on public.%I as restrictive for delete to authenticated using ((select public.puede_editar_catalogos()))', t || ': administra quitar', t);
  end loop;
end;
$d$;

-- ---------- 4. Créditos: cuenta de cartera del tipo de crédito ----------
create or replace function public.cre_tipo_cuenta() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  new.cuenta_cartera := nullif(trim(new.cuenta_cartera), '');
  -- Las cargas y réplicas de datos no pasan por aquí: traen su propio catálogo.
  if (select auth.uid()) is not null and new.cuenta_cartera is not null and (tg_op = 'INSERT' or new.cuenta_cartera is distinct from old.cuenta_cartera) and not exists (
    select 1 from public.cuentas c where c.catalogo_id = (select k.id from public.catalogos_cuentas k where k.localidad_id = new.localidad_id and k.activo order by k.version desc limit 1)
      and c.codigo = new.cuenta_cartera and c.vigente and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = c.id)) then
    raise exception 'La cuenta % no es una cuenta de movimiento del catálogo de la empresa.', new.cuenta_cartera;
  end if;
  return new;
end;
$f$;
revoke all on function public.cre_tipo_cuenta() from public, anon, authenticated;
drop trigger if exists cre_tipos_cuenta on public.cre_tipos;
create trigger cre_tipos_cuenta before insert or update of cuenta_cartera on public.cre_tipos for each row execute function public.cre_tipo_cuenta();

notify pgrst, 'reload schema';
commit;
