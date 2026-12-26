-- 654 · Nóminas: transacción contable automática y póliza de cada nómina.
--   · Cada tipo de planilla puede tener su transacción contable; si no se elige, se propone la de nómina de la empresa
--     y, si no hay ninguna, se crea «CONTABILIZACIÓN DE NÓMINA (AUTOMÁTICA)» con las cuentas de Nóminas › Parámetros.
--   · Al registrar el pago se genera la póliza. Si falta una cuenta o el mes contable está cerrado, el pago queda
--     registrado y el motivo se guarda en «partida_error»: la póliza se genera después con su botón.
--   · El gasto se reparte entre las cuentas de ventas, administración y operación según el departamento del empleado.
--   · Las nóminas especiales también tienen póliza. La provisión de prestaciones ya puede generar su partida.
-- Se puede ejecutar más de una vez. No borra datos.

alter table public.nom_tipos_planilla add column if not exists transaccion_id bigint references public.transacciones_contables (id) on delete set null;
alter table public.nom_planillas add column if not exists transaccion_id bigint references public.transacciones_contables (id) on delete set null;
alter table public.nom_planillas add column if not exists partida_error text;
alter table public.nom_nominas_especiales add column if not exists transaccion_id bigint references public.transacciones_contables (id) on delete set null;
alter table public.nom_nominas_especiales add column if not exists partida_id bigint references public.partidas (id) on delete set null;
alter table public.nom_nominas_especiales add column if not exists partida_error text;

-- El detalle de una cuenta contable (conciliación bancaria) busca sus líneas por cuenta.
create index if not exists partida_lineas_cuenta_id_idx on public.partida_lineas (cuenta_id);

create or replace function public.nom_normal(p text) returns text language sql immutable set search_path to '' as $f$
  select upper(translate(coalesce(p, ''), 'áéíóúüÁÉÍÓÚÜ', 'aeiouuAEIOUU'));
$f$;

-- Área del gasto por el nombre de la cuenta o del departamento: V ventas, T operación o técnica, A administración.
create or replace function public.nom_area_gasto(p text) returns text language sql immutable set search_path to '' as $f$
  select case when n ~ '^GV\M|VENTA|COMERCIAL|MERCADEO' then 'V'
              when n ~ '^GT\M|TECNIC|TALLER|OPERATIV|OPERACION|PRODUCCION|SERVICIO' then 'T'
              when n ~ '^GA\M|ADMON|ADMINISTRA|GERENCIA|CONTAB|FINANC|RECURSOS HUMANOS' then 'A' end
  from (select public.nom_normal(p) n) x;
$f$;

-- Concepto de nómina de una cuenta de la transacción: por su columna para nóminas o por el nombre de la cuenta.
create or replace function public.nom_concepto_cuenta(p_columna text, p_nombre text, p_tipo text) returns text language sql immutable set search_path to '' as $f$
  select case
    when c in ('SUELDOS', 'BONIFICACION INCENTIVO', 'PRESTACIONES', 'CUOTA PATRONAL GASTO', 'IGSS LABORAL POR PAGAR', 'IGSS PATRONAL POR PAGAR', 'ISR POR PAGAR', 'PRESTAMOS', 'OTROS DESCUENTOS', 'LIQUIDO') then c
    when n ~ 'POR PAGAR|^CXP|RETENID|ISR ' then
      case when n ~ 'LABORAL' then 'IGSS LABORAL POR PAGAR' when n ~ 'PATRONAL' then 'IGSS PATRONAL POR PAGAR'
           when n ~ '\mISR\M' then 'ISR POR PAGAR' when n ~ 'SUELDOS? |SUELDOS$|SALARIOS' then 'LIQUIDO' end
    when n ~ 'PRESTAMO|ANTICIPO|COBRAR.*EMPLEADO' then 'PRESTAMOS'
    when n ~ 'CUOTA PATRONAL' then 'CUOTA PATRONAL GASTO'
    when n ~ 'BONO 14|42-92|BONIFICACION ANUAL' then case when p_tipo = 'BONO 14' then 'PRESTACIONES' end
    when n ~ 'AGUINALDO' then case when p_tipo = 'AGUINALDO' then 'PRESTACIONES' end
    when n ~ 'BONIFICACION' and n !~ 'META' then 'BONIFICACION INCENTIVO'
    when n ~ 'SUELDO|SALARIO' then 'SUELDOS' end
  from (select public.nom_normal(trim(p_columna)) c, public.nom_normal(p_nombre) n) x;
$f$;

-- Transacción de nómina propuesta para la empresa (la que registra la planilla, no la que la paga).
create or replace function public.nom_transaccion_sugerida(p_loc bigint) returns bigint language sql stable security definer set search_path to '' as $f$
  select t.id
  from public.transacciones_contables t cross join lateral (select public.nom_normal(t.descripcion) n) x
  where t.localidad_id = p_loc and t.estado = 'ACTIVO' and t.aplica_poliza
    and (x.n ~ 'REGISTRO.*NOMINA|CONTABILIZACION.*NOMINA|PLANILLA.*(COMPLETA|GENERAL)')
  order by coalesce(t.automatica, false) and x.n like 'CONTABILIZACION DE NOMINA (AUTOMATICA)%' desc,
    case when x.n ~ 'REGISTRO.*NOMINA|PLANILLA.*COMPLETA' then 1 when x.n ~ 'CONTABILIZACION' then 2 else 3 end, t.numero
  limit 1;
$f$;

-- Crea la transacción automática con las cuentas de Parámetros cuando la empresa no tiene una de nómina.
create or replace function public.nom_asegurar_transaccion(p_loc bigint) returns bigint language plpgsql security definer set search_path to '' as $f$
declare v_id bigint := public.nom_transaccion_sugerida(p_loc); pr public.nom_parametros;
begin
  if v_id is not null then return v_id; end if;
  select * into pr from public.nom_parametros where localidad_id = p_loc;
  if pr.id is null then return null; end if;
  if not exists (select 1 from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id where k.localidad_id = p_loc and k.activo and c.codigo = pr.cta_sueldos) then return null; end if;
  insert into public.transacciones_contables (organizacion_id, localidad_id, descripcion, estado, aplica_poliza, modulo, automatica)
  values (pr.organizacion_id, p_loc, 'CONTABILIZACIÓN DE NÓMINA (AUTOMÁTICA)', 'ACTIVO', true, 'NÓMINAS', true) returning id into v_id;
  insert into public.transaccion_cuentas (transaccion_id, linea, cuenta_codigo, cuenta_id, naturaleza, orden, operacion, columna_nomina)
  select v_id, row_number() over (order by x.o), x.cod, z.id, x.nat, row_number() over (order by x.o), 'OTRO', x.col
  from (values (1, pr.cta_sueldos, 'D', 'SUELDOS'), (2, pr.cta_bonificacion, 'D', 'BONIFICACION INCENTIVO'), (3, coalesce(pr.cta_bono14_aguinaldo, pr.cta_sueldos), 'D', 'PRESTACIONES'),
    (4, pr.cta_igss_patronal, 'D', 'CUOTA PATRONAL GASTO'), (5, pr.cta_igss_por_pagar, 'H', 'IGSS LABORAL POR PAGAR'), (6, pr.cta_igss_por_pagar, 'H', 'IGSS PATRONAL POR PAGAR'),
    (7, pr.cta_isr_por_pagar, 'H', 'ISR POR PAGAR'), (8, pr.cta_prestamos, 'H', 'PRESTAMOS'), (9, coalesce(pr.cta_otros_descuentos, pr.cta_sueldos_por_pagar), 'H', 'OTROS DESCUENTOS'),
    (10, pr.cta_sueldos_por_pagar, 'H', 'LIQUIDO')) as x(o, cod, nat, col)
  join lateral (select c.id from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id where k.localidad_id = p_loc and k.activo and c.codigo = x.cod order by k.version desc limit 1) z on true;
  return v_id;
end;
$f$;

-- Líneas de la póliza de una nómina con la cuenta que le toca a cada concepto (cuenta nula = falta configurarla).
-- La transacción elegida en el tipo de planilla manda sobre Parámetros; la propuesta solo completa lo que falte ahí.
create or replace function public.nom_lineas_poliza(p_id bigint, p_especial boolean) returns table (orden bigint, concepto text, cuenta_id bigint, codigo text, nombre text, debe numeric, haber numeric)
language plpgsql stable security definer set search_path to '' as $f$
declare v_loc bigint; v_tipo text; v_trx bigint; v_manda boolean; v_cat bigint; pr public.nom_parametros;
begin
  if p_especial then
    select n.localidad_id, 'ESPECIAL', t.transaccion_id into v_loc, v_tipo, v_trx from public.nom_nominas_especiales n left join public.nom_tipos_planilla t on t.id = n.tipo_planilla_id where n.id = p_id;
  else
    select n.localidad_id, n.tipo, t.transaccion_id into v_loc, v_tipo, v_trx from public.nom_planillas n left join public.nom_tipos_planilla t on t.id = n.tipo_planilla_id where n.id = p_id;
  end if;
  v_manda := v_trx is not null;
  v_trx := coalesce(v_trx, public.nom_transaccion_sugerida(v_loc));
  select k.id into v_cat from public.catalogos_cuentas k where k.localidad_id = v_loc and k.activo order by k.version desc limit 1;
  select * into pr from public.nom_parametros where localidad_id = v_loc;
  return query
  with base as (
    select coalesce(public.nom_area_gasto(d.nombre), 'A') area, l.salario + l.monto_horas_extra + l.otros_ingresos sueldos, l.bonificacion bono, l.prestaciones prest, l.igss_patronal patr, l.igss_laboral lab, l.isr, l.prestamos pres, l.otros_descuentos otros, l.liquido liq
    from public.nom_planilla_lineas l left join public.nom_departamentos d on d.id = l.departamento_id where not p_especial and l.planilla_id = p_id
    union all
    -- La nómina especial no guarda la cuota patronal: se calcula en la misma proporción que el IGSS laboral descontado.
    select coalesce(public.nom_area_gasto(d.nombre), 'A'), l.sueldo_ordinario + l.valor_horas_extras, l.valor_bonificacion, 0, case when coalesce(pr.igss_laboral, 0) > 0 then round(l.igss * pr.igss_patronal / pr.igss_laboral, 2) else 0 end, l.igss, 0, 0, l.descuento, l.liquido
    from public.nom_nomina_especial_lineas l left join public.nom_departamentos d on d.id = l.departamento_id where p_especial and l.nomina_id = p_id
  ), val as (
    select x.o, b.area, x.col, x.txt, x.par, sum(x.debe) debe, sum(x.haber) haber
    from base b cross join lateral (values
      (1, 'SUELDOS', 'SUELDOS, HORAS EXTRA Y OTROS INGRESOS', pr.cta_sueldos, b.sueldos, 0::numeric),
      (2, 'BONIFICACION INCENTIVO', 'BONIFICACIÓN INCENTIVO', pr.cta_bonificacion, b.bono, 0),
      (3, 'PRESTACIONES', 'BONO 14, AGUINALDO, VACACIONES E INDEMNIZACIÓN', coalesce(pr.cta_bono14_aguinaldo, pr.cta_sueldos), b.prest, 0),
      (4, 'CUOTA PATRONAL GASTO', 'CUOTA PATRONAL IGSS, INTECAP E IRTRA', pr.cta_igss_patronal, b.patr, 0),
      (5, 'IGSS LABORAL POR PAGAR', 'IGSS LABORAL POR PAGAR', pr.cta_igss_por_pagar, 0, b.lab),
      (6, 'IGSS PATRONAL POR PAGAR', 'CUOTA PATRONAL POR PAGAR', pr.cta_igss_por_pagar, 0, b.patr),
      (7, 'ISR POR PAGAR', 'ISR ASALARIADOS POR PAGAR', pr.cta_isr_por_pagar, 0, b.isr),
      (8, 'PRESTAMOS', 'ANTICIPOS Y PRÉSTAMOS A EMPLEADOS', pr.cta_prestamos, 0, b.pres),
      (9, 'OTROS DESCUENTOS', 'OTROS DESCUENTOS', coalesce(pr.cta_otros_descuentos, pr.cta_sueldos_por_pagar), 0, b.otros),
      (10, 'LIQUIDO', 'SUELDOS POR PAGAR (LÍQUIDO)', pr.cta_sueldos_por_pagar, 0, b.liq)) as x(o, col, txt, par, debe, haber)
    group by 1, 2, 3, 4, 5 having sum(x.debe) <> 0 or sum(x.haber) <> 0
  ), cta as (   -- cuentas de movimiento vigentes del catálogo
    select c.id, c.codigo cod, c.nombre nom from public.cuentas c where c.catalogo_id = v_cat and c.vigente and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = c.id)
  ), trx as (
    select distinct public.nom_concepto_cuenta(l.columna_nomina, c.nom, v_tipo) col, public.nom_area_gasto(c.nom) area, c.cod
    from public.transaccion_cuentas l join cta c on c.cod = l.cuenta_codigo where l.transaccion_id = v_trx
  ), eleg as (
    select v.*, (select c.cod from cta c where c.cod = v.par) c_par,
      coalesce((select min(t.cod) from trx t where t.col = v.col and t.area = v.area having count(*) = 1),
               (select min(t.cod) from trx t where t.col = v.col and t.area is null having count(*) = 1),
               (select min(t.cod) from trx t where t.col = v.col having count(*) = 1),
               (select min(t.cod) from trx t where t.col = v.col and t.area = 'A' having count(*) = 1)) c_trx
    from val v
  ), fin as (
    select e.o, e.txt, case when v_manda then coalesce(e.c_trx, e.c_par) else coalesce(e.c_par, e.c_trx) end cod, sum(e.debe) debe, sum(e.haber) haber from eleg e group by 1, 2, 3
  ), fin2 as (  -- otros descuentos sin cuenta propia van a la del líquido
    select f.o, f.txt, coalesce(f.cod, case when f.o = 9 then (select y.cod from fin y where y.o = 10 limit 1) end) cod, f.debe, f.haber from fin f
  )
  select row_number() over (order by f.o, f.cod), f.txt, c.id, f.cod, c.nom, f.debe, f.haber from fin2 f left join cta c on c.cod = f.cod order by f.o, f.cod;
end;
$f$;

-- Vista previa para la pantalla: transacción que se usará y líneas de la póliza.
create or replace function public.nom_vista_poliza(p_id bigint, p_especial boolean default false) returns jsonb language plpgsql stable security definer set search_path to '' as $f$
declare v_loc bigint; v_trx bigint; v_sug boolean;
begin
  if not public.usuario_activo() then raise exception 'No tienes acceso.'; end if;
  if p_especial then select n.localidad_id, t.transaccion_id into v_loc, v_trx from public.nom_nominas_especiales n left join public.nom_tipos_planilla t on t.id = n.tipo_planilla_id where n.id = p_id;
  else select n.localidad_id, t.transaccion_id into v_loc, v_trx from public.nom_planillas n left join public.nom_tipos_planilla t on t.id = n.tipo_planilla_id where n.id = p_id; end if;
  v_sug := v_trx is null; v_trx := coalesce(v_trx, public.nom_transaccion_sugerida(v_loc));
  return jsonb_build_object('transaccion_id', v_trx, 'sugerida', v_sug,
    'lineas', coalesce((select jsonb_agg(to_jsonb(l) order by l.orden) from public.nom_lineas_poliza(p_id, p_especial) l), '[]'::jsonb));
end;
$f$;

-- Genera la póliza (interno).
create or replace function public.nom_poliza_int(p_id bigint, p_especial boolean) returns bigint language plpgsql security definer set search_path to '' as $f$
declare v_partida bigint; v_tipo bigint; v_gtq bigint; v_falta text; v_trx bigint; v_d numeric; v_h numeric; n record;
begin
  if p_especial then
    select x.organizacion_id, x.localidad_id, x.numero, 'ESPECIAL'::text tipo, extract(year from x.fecha_final)::int anio, extract(month from x.fecha_final)::int mes, 0 quincena, x.estado, x.partida_id, t.transaccion_id into n
    from public.nom_nominas_especiales x left join public.nom_tipos_planilla t on t.id = x.tipo_planilla_id where x.id = p_id for update of x;
  else
    select x.organizacion_id, x.localidad_id, x.numero, x.tipo, x.anio, x.mes, x.quincena, x.estado, x.partida_id, t.transaccion_id into n
    from public.nom_planillas x left join public.nom_tipos_planilla t on t.id = x.tipo_planilla_id where x.id = p_id for update of x;
  end if;
  if n.numero is null then raise exception 'La nómina no existe.'; end if;
  if n.estado not in ('APROBADA', 'PAGADA') then raise exception 'Se contabiliza una nómina aprobada o pagada.'; end if;
  if exists (select 1 from public.partidas where id = n.partida_id and estado = 'VIGENTE') then raise exception 'La nómina ya tiene su póliza vigente.'; end if;
  v_trx := coalesce(n.transaccion_id, public.nom_asegurar_transaccion(n.localidad_id));
  select string_agg(distinct l.concepto, ', ') filter (where l.cuenta_id is null), sum(l.debe), sum(l.haber) into v_falta, v_d, v_h from public.nom_lineas_poliza(p_id, p_especial) l;
  if v_d is null then raise exception 'La nómina no tiene valores para contabilizar.'; end if;
  if v_falta is not null then raise exception 'Faltan cuentas de movimiento para: %. Elígelas en la transacción de nómina o en Nóminas › Parámetros.', v_falta; end if;
  if v_d <> v_h then raise exception 'La póliza no cuadra: debe % y haber %.', v_d, v_h; end if;
  select id into v_tipo from public.tipos_partida where siglas = 'PN'; if v_tipo is null then select id into v_tipo from public.tipos_partida order by codigo limit 1; end if;
  select id into v_gtq from public.monedas where iso = 'GTQ' limit 1;
  insert into public.partidas (organizacion_id, localidad_id, anio, mes, tipo_partida_id, descripcion, moneda_id, tipo_cambio, justificacion, transaccion_id)
  values (n.organizacion_id, n.localidad_id, n.anio, n.mes, v_tipo, left(format('PLANILLA %s No. %s · %s/%s%s', n.tipo, n.numero, lpad(n.mes::text, 2, '0'), n.anio, case when n.quincena > 0 then ' Q' || n.quincena else '' end), 300), v_gtq, 1, 'Generada desde Nóminas · planilla ' || n.numero, v_trx)
  returning id into v_partida;
  insert into public.partida_lineas (partida_id, linea, cuenta_id, concepto, debe, haber)
  select v_partida, l.orden, l.cuenta_id, l.concepto, l.debe, l.haber from public.nom_lineas_poliza(p_id, p_especial) l;
  if p_especial then update public.nom_nominas_especiales set partida_id = v_partida, transaccion_id = v_trx, partida_error = null where id = p_id;
  else
    perform set_config('fin.nomina', 'si', true);
    update public.nom_planillas set partida_id = v_partida, transaccion_id = v_trx, partida_error = null where id = p_id;
    perform set_config('fin.nomina', '', true);
  end if;
  return v_partida;
end;
$f$;

create or replace function public.nom_generar_partida(p_id bigint) returns bigint language plpgsql security definer set search_path to '' as $f$
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para contabilizar planillas.'; end if;
  return public.nom_poliza_int(p_id, false);
end;
$f$;
create or replace function public.nom_generar_partida_especial(p_id bigint) returns bigint language plpgsql security definer set search_path to '' as $f$
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para contabilizar planillas.'; end if;
  return public.nom_poliza_int(p_id, true);
end;
$f$;

-- Al pagar la nómina se genera su póliza; un error de contabilidad no detiene el pago.
create or replace function public.nom_poliza_al_pagar() returns trigger language plpgsql security definer set search_path to '' as $f$
declare v_esp boolean := tg_table_name = 'nom_nominas_especiales'; v_error text;
begin
  if exists (select 1 from public.partidas where id = new.partida_id and estado = 'VIGENTE') then return null; end if;
  if exists (select 1 from public.nom_tipos_planilla t where t.id = new.tipo_planilla_id and not t.genera_partida) then return null; end if;
  begin
    perform public.nom_poliza_int(new.id, v_esp);
  exception when others then
    v_error := sqlerrm;
    if v_esp then update public.nom_nominas_especiales set partida_error = v_error where id = new.id;
    else
      perform set_config('fin.nomina', 'si', true);
      update public.nom_planillas set partida_error = v_error where id = new.id;
      perform set_config('fin.nomina', '', true);
    end if;
  end;
  return null;
end;
$f$;
drop trigger if exists nom_planillas_poliza on public.nom_planillas;
create trigger nom_planillas_poliza after update of estado on public.nom_planillas for each row when (new.estado = 'PAGADA' and old.estado is distinct from 'PAGADA') execute function public.nom_poliza_al_pagar();
drop trigger if exists nom_nominas_especiales_poliza on public.nom_nominas_especiales;
create trigger nom_nominas_especiales_poliza after update of estado on public.nom_nominas_especiales for each row when (new.estado = 'PAGADA' and old.estado is distinct from 'PAGADA') execute function public.nom_poliza_al_pagar();

revoke all on function public.nom_transaccion_sugerida(bigint), public.nom_asegurar_transaccion(bigint), public.nom_lineas_poliza(bigint, boolean), public.nom_vista_poliza(bigint, boolean), public.nom_poliza_int(bigint, boolean),
  public.nom_generar_partida(bigint), public.nom_generar_partida_especial(bigint), public.nom_poliza_al_pagar() from public, anon, authenticated;
grant execute on function public.nom_vista_poliza(bigint, boolean), public.nom_generar_partida(bigint), public.nom_generar_partida_especial(bigint) to authenticated;

-- La partida de la provisión de prestaciones se rechazaba porque su origen no estaba entre los permitidos.
do $d$
declare v_def text; v_origenes text[];
begin
  if to_regclass('public.partidas_generadas') is not null then
    select array_agg(distinct m[1]) into v_origenes from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), '''([^'']+)''', 'g') m
    where c.conrelid = 'public.partidas_generadas'::regclass and c.conname = 'partidas_generadas_origen_check';
    if v_origenes is not null and array_to_string(v_origenes, ',') not like '%PROVISIÓN NÓMINA%' then
      alter table public.partidas_generadas drop constraint partidas_generadas_origen_check;
      execute format('alter table public.partidas_generadas add constraint partidas_generadas_origen_check check (origen in (%s))', (select string_agg(quote_literal(x), ', ') from unnest(v_origenes || 'PROVISIÓN NÓMINA'::text) x));
    end if;
  end if;
  for v_def in select pg_get_functiondef(p.oid) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'con_generar_partida' loop
    if position('''PROVISIÓN NÓMINA''' in v_def) = 0 and position('not in (''RECURRENTE''' in v_def) > 0 then
      execute replace(v_def, 'not in (''RECURRENTE''', 'not in (''PROVISIÓN NÓMINA'', ''RECURRENTE''');
    end if;
  end loop;
end;
$d$;

notify pgrst, 'reload schema';

select l.codigo empresa, l.nombre_comercial, t.numero transaccion, t.descripcion transaccion_de_nomina,
  (select count(*) from public.nom_planillas p where p.localidad_id = l.id and p.estado = 'PAGADA' and p.partida_id is null) pagadas_sin_poliza
from public.nom_parametros n join public.localidades l on l.id = n.localidad_id
left join public.transacciones_contables t on t.id = public.nom_transaccion_sugerida(l.id) order by l.codigo;
