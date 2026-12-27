-- 676 · Nóminas: la póliza se genera sola al generar la nómina (antes, al registrar el pago).
--   · Todos los tipos de planilla quedan con su transacción contable predeterminada; los nuevos también la reciben.
--   · Al guardar las líneas de cualquier nómina (mensual, quincenal, comisiones, Bono 14, aguinaldo, vacaciones, liquidación
--     o especial) se crea su póliza; si la nómina se recalcula, la misma póliza se actualiza, y si se anula, se anula.
--   · En la liquidación cada prestación va a su cuenta: indemnización, aguinaldo, Bono 14 y vacaciones.
--   · Contabiliza las nóminas vigentes que ya existían sin póliza.
--   · Si falta una cuenta o el mes está cerrado, la nómina se guarda igual y el motivo queda en «partida_error».
-- Requiere el 654; si el 654 se vuelve a ejecutar, hay que ejecutar este después. Se puede ejecutar más de una vez.

create or replace function public.nom_concepto_cuenta(p_columna text, p_nombre text, p_tipo text) returns text language sql immutable set search_path to '' as $f$
  select case
    when c in ('SUELDOS', 'BONIFICACION INCENTIVO', 'PRESTACIONES', 'CUOTA PATRONAL GASTO', 'IGSS LABORAL POR PAGAR', 'IGSS PATRONAL POR PAGAR', 'ISR POR PAGAR', 'PRESTAMOS', 'OTROS DESCUENTOS', 'LIQUIDO') then c
    when n ~ 'POR PAGAR|^CXP|RETENID|ISR ' then
      case when n ~ 'LABORAL' then 'IGSS LABORAL POR PAGAR' when n ~ 'PATRONAL' then 'IGSS PATRONAL POR PAGAR'
           when n ~ '\mISR\M' then 'ISR POR PAGAR' when n ~ 'SUELDOS? |SUELDOS$|SALARIOS' then 'LIQUIDO' end
    when n ~ 'PRESTAMO|ANTICIPO|COBRAR.*EMPLEADO' then 'PRESTAMOS'
    when n ~ 'CUOTA PATRONAL' then 'CUOTA PATRONAL GASTO'
    when n ~ 'BONO 14|42-92|BONIFICACION ANUAL' then 'BONO 14'
    when n ~ 'AGUINALDO' then 'AGUINALDO'
    when n ~ 'INDEMNIZA' then 'INDEMNIZACION'
    when n ~ 'VACACION' then 'VACACIONES'
    when n ~ 'PRESTACION' then 'PRESTACIONES'
    when n ~ 'BONIFICACION' and n !~ 'META' then 'BONIFICACION INCENTIVO'
    when n ~ 'SUELDO|SALARIO' then 'SUELDOS' end
  from (select public.nom_normal(trim(p_columna)) c, public.nom_normal(p_nombre) n) x;
$f$;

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
  with base0 as (
    select coalesce(public.nom_area_gasto(d.nombre), 'A') area, l.salario + l.monto_horas_extra + l.otros_ingresos sueldos, l.bonificacion bono, l.prestaciones prest, coalesce(l.detalle, '{}'::jsonb) det, l.igss_patronal patr, l.igss_laboral lab, l.isr, l.prestamos pres, l.otros_descuentos otros, l.liquido liq
    from public.nom_planilla_lineas l left join public.nom_departamentos d on d.id = l.departamento_id where not p_especial and l.planilla_id = p_id
    union all
    -- La nómina especial no guarda la cuota patronal: se calcula en la misma proporción que el IGSS laboral descontado.
    select coalesce(public.nom_area_gasto(d.nombre), 'A'), l.sueldo_ordinario + l.valor_horas_extras, l.valor_bonificacion, 0, '{}'::jsonb, case when coalesce(pr.igss_laboral, 0) > 0 then round(l.igss * pr.igss_patronal / pr.igss_laboral, 2) else 0 end, l.igss, 0, 0, l.descuento, l.liquido
    from public.nom_nomina_especial_lineas l left join public.nom_departamentos d on d.id = l.departamento_id where p_especial and l.nomina_id = p_id
  ), dif as (   -- centavos de redondeo de cada empleado: manda lo descontado y lo pagado
    select b.*, case when abs(b.lab + b.isr + b.pres + b.otros + b.liq - b.sueldos - b.bono - b.prest) <= 0.05 then b.lab + b.isr + b.pres + b.otros + b.liq - b.sueldos - b.bono - b.prest else 0 end aj from base0 b
  ), base as (
    select d.area, d.sueldos + case when d.sueldos <> 0 or d.prest = 0 then d.aj else 0 end sueldos, d.bono, d.prest + case when d.sueldos = 0 and d.prest <> 0 then d.aj else 0 end prest, d.det, d.patr, d.lab, d.isr, d.pres, d.otros, d.liq from dif d
  ), pres as (   -- de qué prestación es cada valor: en la liquidación sale del detalle, en las demás del tipo de nómina
    select b.area, y.c, sum(y.v) v from base b cross join lateral (
      select z.*, greatest(z.b14, z.agu, z.vac, z.ind) mayor, b.prest - z.b14 - z.agu - z.vac - z.ind resto from (select
        case when v_tipo = 'BONO 14' then b.prest when v_tipo = 'LIQUIDACIÓN' and jsonb_typeof(b.det -> 'bono14') = 'number' then (b.det ->> 'bono14')::numeric else 0 end b14,
        case when v_tipo = 'AGUINALDO' then b.prest when v_tipo = 'LIQUIDACIÓN' and jsonb_typeof(b.det -> 'aguinaldo') = 'number' then (b.det ->> 'aguinaldo')::numeric else 0 end agu,
        case when v_tipo = 'VACACIONES' then b.prest when v_tipo = 'LIQUIDACIÓN' and jsonb_typeof(b.det -> 'vacaciones') = 'number' then (b.det ->> 'vacaciones')::numeric else 0 end vac,
        case when v_tipo = 'LIQUIDACIÓN' and jsonb_typeof(b.det -> 'indemnizacion') = 'number' then (b.det ->> 'indemnizacion')::numeric else 0 end ind) z) d
    cross join lateral (values
      -- Los centavos del redondeo van a la prestación mayor; si el detalle no suma lo pagado, todo queda como prestaciones.
      ('BONO 14', case when abs(d.resto) > 0.05 then 0 when d.b14 = d.mayor then d.b14 + d.resto else d.b14 end),
      ('AGUINALDO', case when abs(d.resto) > 0.05 then 0 when d.agu = d.mayor and d.b14 < d.mayor then d.agu + d.resto else d.agu end),
      ('VACACIONES', case when abs(d.resto) > 0.05 then 0 when d.vac = d.mayor and greatest(d.b14, d.agu) < d.mayor then d.vac + d.resto else d.vac end),
      ('INDEMNIZACION', case when abs(d.resto) > 0.05 then 0 when d.ind = d.mayor and greatest(d.b14, d.agu, d.vac) < d.mayor then d.ind + d.resto else d.ind end),
      ('PRESTACIONES', case when abs(d.resto) > 0.05 then b.prest else 0 end)) as y(c, v)
    group by 1, 2 having sum(y.v) <> 0
  ), val as (
    select x.o, b.area, x.col, x.txt, x.par, sum(x.debe) debe, sum(x.haber) haber
    from base b cross join lateral (values
      (1, 'SUELDOS', 'SUELDOS, HORAS EXTRA Y OTROS INGRESOS', pr.cta_sueldos, b.sueldos, 0::numeric),
      (2, 'BONIFICACION INCENTIVO', 'BONIFICACIÓN INCENTIVO', pr.cta_bonificacion, b.bono, 0),
      (4, 'CUOTA PATRONAL GASTO', 'CUOTA PATRONAL IGSS, INTECAP E IRTRA', pr.cta_igss_patronal, b.patr, 0),
      (5, 'IGSS LABORAL POR PAGAR', 'IGSS LABORAL POR PAGAR', pr.cta_igss_por_pagar, 0, b.lab),
      (6, 'IGSS PATRONAL POR PAGAR', 'CUOTA PATRONAL POR PAGAR', pr.cta_igss_por_pagar, 0, b.patr),
      (7, 'ISR POR PAGAR', 'ISR ASALARIADOS POR PAGAR', pr.cta_isr_por_pagar, 0, b.isr),
      (8, 'PRESTAMOS', 'ANTICIPOS Y PRÉSTAMOS A EMPLEADOS', pr.cta_prestamos, 0, b.pres),
      (9, 'OTROS DESCUENTOS', 'OTROS DESCUENTOS', coalesce(pr.cta_otros_descuentos, pr.cta_sueldos_por_pagar), 0, b.otros),
      (10, 'LIQUIDO', 'SUELDOS POR PAGAR (LÍQUIDO)', pr.cta_sueldos_por_pagar, 0, b.liq)) as x(o, col, txt, par, debe, haber)
    group by 1, 2, 3, 4, 5 having sum(x.debe) <> 0 or sum(x.haber) <> 0
    union all
    select 3, p.area, p.c, case p.c when 'PRESTACIONES' then 'PRESTACIONES LABORALES' when 'INDEMNIZACION' then 'INDEMNIZACIÓN' else p.c end, coalesce(pr.cta_bono14_aguinaldo, pr.cta_sueldos), p.v, 0 from pres p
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
               (select min(t.cod) from trx t where t.col = v.col and t.area = 'A' having count(*) = 1),
               case when v.o = 3 then coalesce((select min(t.cod) from trx t where t.col = 'PRESTACIONES' and t.area = v.area having count(*) = 1), (select min(t.cod) from trx t where t.col = 'PRESTACIONES' having count(*) = 1)) end) c_trx
    from val v
  ), fin as (
    select e.o, e.txt, case when v_manda then coalesce(e.c_trx, e.c_par) else coalesce(e.c_par, e.c_trx) end cod, sum(e.debe) debe, sum(e.haber) haber from eleg e group by 1, 2, 3
  ), fin2 as (  -- otros descuentos sin cuenta propia van a la del líquido
    select f.o, f.txt, coalesce(f.cod, case when f.o = 9 then (select y.cod from fin y where y.o = 10 limit 1) end) cod, f.debe, f.haber from fin f
  )
  select row_number() over (order by f.o, f.txt, f.cod), f.txt, c.id, f.cod, c.nom, f.debe, f.haber from fin2 f left join cta c on c.cod = f.cod order by f.o, f.txt, f.cod;
end;
$f$;

-- Crea la póliza de una nómina o actualiza la vigente (interno).
create or replace function public.nom_poliza_int(p_id bigint, p_especial boolean) returns bigint language plpgsql security definer set search_path to '' as $f$
declare v_partida bigint; v_tipo bigint; v_gtq bigint; v_falta text; v_trx bigint; v_d numeric; v_h numeric; n record; pv public.partidas; v_desc text; v_lineas bigint; v_cambia boolean;
  v_nom text := coalesce(current_setting('fin.nomina', true), '');
begin
  if p_especial then
    select x.organizacion_id, x.localidad_id, x.numero, 'ESPECIAL'::text tipo, extract(year from x.fecha_final)::int anio, extract(month from x.fecha_final)::int mes, 0 quincena, x.estado, x.partida_id, t.transaccion_id into n
    from public.nom_nominas_especiales x left join public.nom_tipos_planilla t on t.id = x.tipo_planilla_id where x.id = p_id for update of x;
    select count(*) into v_lineas from public.nom_nomina_especial_lineas where nomina_id = p_id;
  else
    select x.organizacion_id, x.localidad_id, x.numero, x.tipo, x.anio, x.mes, x.quincena, x.estado, x.partida_id, t.transaccion_id into n
    from public.nom_planillas x left join public.nom_tipos_planilla t on t.id = x.tipo_planilla_id where x.id = p_id for update of x;
    select count(*) into v_lineas from public.nom_planilla_lineas where planilla_id = p_id;
  end if;
  if n.numero is null then raise exception 'La nómina no existe.'; end if;
  if n.estado = 'ANULADA' then raise exception 'La nómina está anulada: no se contabiliza.'; end if;
  select * into pv from public.partidas where id = n.partida_id and estado = 'VIGENTE' for update;
  if v_lineas = 0 then
    -- Se está recalculando: la póliza queda sin líneas hasta que se guarden las nuevas.
    if pv.id is not null then delete from public.partida_lineas where partida_id = pv.id; end if;
    return pv.id;
  end if;
  v_trx := coalesce(n.transaccion_id, public.nom_asegurar_transaccion(n.localidad_id));
  select string_agg(distinct l.concepto, ', ') filter (where l.cuenta_id is null), sum(l.debe), sum(l.haber) into v_falta, v_d, v_h from public.nom_lineas_poliza(p_id, p_especial) l;
  if v_d is null then raise exception 'La nómina no tiene valores para contabilizar.'; end if;
  if v_falta is not null then raise exception 'Faltan cuentas de movimiento para: %. Elígelas en la transacción de nómina o en Nóminas › Parámetros.', v_falta; end if;
  if v_d <> v_h then raise exception 'La póliza no cuadra: debe % y haber %.', v_d, v_h; end if;
  v_desc := left(format('PLANILLA %s No. %s · %s/%s%s', n.tipo, n.numero, lpad(n.mes::text, 2, '0'), n.anio, case when n.quincena > 0 then ' Q' || n.quincena else '' end), 300);
  if pv.id is not null and (pv.anio <> n.anio or pv.mes <> n.mes) then
    -- La nómina cambió de mes: la póliza anterior se anula y se registra en el mes que corresponde.
    perform public.nom_poliza_anular_int(pv.id, 'La nómina cambió de período');
    pv := null;
  end if;
  if pv.id is null then
    select id into v_tipo from public.tipos_partida where siglas = 'PN'; if v_tipo is null then select id into v_tipo from public.tipos_partida order by codigo limit 1; end if;
    select id into v_gtq from public.monedas where iso = 'GTQ' limit 1;
    insert into public.partidas (organizacion_id, localidad_id, anio, mes, tipo_partida_id, descripcion, moneda_id, tipo_cambio, justificacion, transaccion_id)
    values (n.organizacion_id, n.localidad_id, n.anio, n.mes, v_tipo, v_desc, v_gtq, 1, 'Generada desde Nóminas · planilla ' || n.numero, v_trx)
    returning id into v_partida;
    v_cambia := true;
  else
    v_partida := pv.id;
    if pv.transaccion_id is distinct from v_trx then update public.partidas set transaccion_id = v_trx where id = v_partida; end if;
    -- Sin cambios no se toca: así conserva su aprobación.
    select exists ((select l.orden, l.cuenta_id, l.concepto, l.debe, l.haber from public.nom_lineas_poliza(p_id, p_especial) l
                    except select x.linea, x.cuenta_id, x.concepto, x.debe, x.haber from public.partida_lineas x where x.partida_id = v_partida)
                   union all
                   (select x.linea, x.cuenta_id, x.concepto, x.debe, x.haber from public.partida_lineas x where x.partida_id = v_partida
                    except select l.orden, l.cuenta_id, l.concepto, l.debe, l.haber from public.nom_lineas_poliza(p_id, p_especial) l)) into v_cambia;
    if v_cambia then delete from public.partida_lineas where partida_id = v_partida; end if;
  end if;
  if v_cambia then
    insert into public.partida_lineas (partida_id, linea, cuenta_id, concepto, debe, haber)
    select v_partida, l.orden, l.cuenta_id, l.concepto, l.debe, l.haber from public.nom_lineas_poliza(p_id, p_especial) l;
  end if;
  if p_especial then update public.nom_nominas_especiales set partida_id = v_partida, transaccion_id = v_trx, partida_error = null where id = p_id and (partida_id is distinct from v_partida or transaccion_id is distinct from v_trx or partida_error is not null);
  else
    perform set_config('fin.nomina', 'si', true);
    update public.nom_planillas set partida_id = v_partida, transaccion_id = v_trx, partida_error = null where id = p_id and (partida_id is distinct from v_partida or transaccion_id is distinct from v_trx or partida_error is not null);
    perform set_config('fin.nomina', v_nom, true);
  end if;
  return v_partida;
end;
$f$;

-- Anula la póliza de una nómina (interno). Una póliza definitiva o de un mes cerrado no se anula.
create or replace function public.nom_poliza_anular_int(p_partida bigint, p_motivo text) returns void language plpgsql security definer set search_path to '' as $f$
declare p public.partidas; v_antes text := coalesce(current_setting('fin.partida', true), '');
begin
  select * into p from public.partidas where id = p_partida and estado = 'VIGENTE' for update;
  if p.id is null then return; end if;
  if p.definitiva then raise exception 'La póliza %-% de la nómina es definitiva: ya no se puede anular.', p.mes, p.numero; end if;
  perform set_config('fin.partida', 'si', true);
  update public.partidas set estado = 'ANULADA', aprobada = false, anulada_en = now(), motivo_anulacion = left(p_motivo, 300),
    anulada_por = coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA') where id = p.id;
  perform set_config('fin.partida', v_antes, true);
end;
$f$;

-- Contabiliza sin detener la nómina: si algo falta, guarda el motivo (interno).
create or replace function public.nom_poliza_auto(p_id bigint, p_especial boolean) returns void language plpgsql security definer set search_path to '' as $f$
declare v_estado text; v_partida bigint; v_genera boolean; v_error text; v_nom text := coalesce(current_setting('fin.nomina', true), '');
begin
  if p_especial then select x.estado, x.partida_id, coalesce(t.genera_partida, true) into v_estado, v_partida, v_genera from public.nom_nominas_especiales x left join public.nom_tipos_planilla t on t.id = x.tipo_planilla_id where x.id = p_id;
  else select x.estado, x.partida_id, coalesce(t.genera_partida, true) into v_estado, v_partida, v_genera from public.nom_planillas x left join public.nom_tipos_planilla t on t.id = x.tipo_planilla_id where x.id = p_id; end if;
  if v_estado is null or v_estado = 'ANULADA' or not v_genera then return; end if;
  -- La nómina especial abierta todavía se está llenando; si ya tenía póliza, se mantiene al día.
  if v_estado = 'ABIERTA' and not exists (select 1 from public.partidas where id = v_partida and estado = 'VIGENTE') then return; end if;
  begin
    perform public.nom_poliza_int(p_id, p_especial);
  exception when others then
    v_error := sqlerrm;
    if p_especial then update public.nom_nominas_especiales set partida_error = v_error where id = p_id;
    else
      perform set_config('fin.nomina', 'si', true);
      update public.nom_planillas set partida_error = v_error where id = p_id;
      perform set_config('fin.nomina', v_nom, true);
    end if;
  end;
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

-- Al guardar, cambiar o quitar líneas de la nómina.
create or replace function public.nom_poliza_lineas() returns trigger language plpgsql security definer set search_path to '' as $f$
declare r record;
begin
  if tg_table_name = 'nom_nomina_especial_lineas' then
    for r in select distinct c.nomina_id id from cambio c loop perform public.nom_poliza_auto(r.id, true); end loop;
  else
    for r in select distinct c.planilla_id id from cambio c loop perform public.nom_poliza_auto(r.id, false); end loop;
  end if;
  return null;
end;
$f$;
do $d$
declare t text;
begin
  foreach t in array array['nom_planilla_lineas', 'nom_nomina_especial_lineas'] loop
    execute format('drop trigger if exists %1$s_poliza_i on public.%1$s; drop trigger if exists %1$s_poliza_u on public.%1$s; drop trigger if exists %1$s_poliza_d on public.%1$s', t);
    execute format('create trigger %1$s_poliza_i after insert on public.%1$s referencing new table as cambio for each statement execute function public.nom_poliza_lineas()', t);
    execute format('create trigger %1$s_poliza_u after update on public.%1$s referencing new table as cambio for each statement execute function public.nom_poliza_lineas()', t);
    execute format('create trigger %1$s_poliza_d after delete on public.%1$s referencing old table as cambio for each statement execute function public.nom_poliza_lineas()', t);
  end loop;
end;
$d$;

-- Al cambiar de estado: calculada, aprobada o pagada se asegura la póliza; anulada, se anula con ella.
create or replace function public.nom_poliza_al_pagar() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  if new.estado = 'ANULADA' then perform public.nom_poliza_anular_int(new.partida_id, format('Anulación de la nómina %s: %s', new.numero, coalesce(new.motivo_anulacion, '')));
  else perform public.nom_poliza_auto(new.id, tg_table_name = 'nom_nominas_especiales'); end if;
  return null;
end;
$f$;
drop trigger if exists nom_planillas_poliza on public.nom_planillas;
create trigger nom_planillas_poliza after update of estado on public.nom_planillas for each row when (new.estado is distinct from old.estado) execute function public.nom_poliza_al_pagar();
drop trigger if exists nom_nominas_especiales_poliza on public.nom_nominas_especiales;
create trigger nom_nominas_especiales_poliza after update of estado on public.nom_nominas_especiales for each row when (new.estado is distinct from old.estado) execute function public.nom_poliza_al_pagar();

-- Transacción predeterminada en los tipos de planilla.
create or replace function public.nom_tipo_transaccion() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  if new.transaccion_id is null then new.transaccion_id := public.nom_transaccion_sugerida(new.localidad_id); end if;
  return new;
end;
$f$;
drop trigger if exists nom_tipos_planilla_transaccion on public.nom_tipos_planilla;
create trigger nom_tipos_planilla_transaccion before insert on public.nom_tipos_planilla for each row execute function public.nom_tipo_transaccion();
update public.nom_tipos_planilla t set transaccion_id = public.nom_transaccion_sugerida(t.localidad_id)
where t.transaccion_id is null and public.nom_transaccion_sugerida(t.localidad_id) is not null;

revoke all on function public.nom_lineas_poliza(bigint, boolean), public.nom_poliza_int(bigint, boolean), public.nom_poliza_anular_int(bigint, text), public.nom_poliza_auto(bigint, boolean), public.nom_poliza_lineas(),
  public.nom_poliza_al_pagar(), public.nom_tipo_transaccion(), public.nom_generar_partida(bigint), public.nom_generar_partida_especial(bigint) from public, anon, authenticated;
grant execute on function public.nom_generar_partida(bigint), public.nom_generar_partida_especial(bigint) to authenticated;

-- Contabiliza las nóminas vigentes que todavía no tienen póliza.
do $d$
declare r record;
begin
  for r in select p.id from public.nom_planillas p left join public.partidas x on x.id = p.partida_id and x.estado = 'VIGENTE'
    where p.estado <> 'ANULADA' and x.id is null and exists (select 1 from public.nom_planilla_lineas l where l.planilla_id = p.id) order by p.localidad_id, p.anio, p.mes, p.numero
  loop perform public.nom_poliza_auto(r.id, false); end loop;
  for r in select p.id from public.nom_nominas_especiales p left join public.partidas x on x.id = p.partida_id and x.estado = 'VIGENTE'
    where p.estado not in ('ANULADA', 'ABIERTA') and x.id is null and exists (select 1 from public.nom_nomina_especial_lineas l where l.nomina_id = p.id) order by p.localidad_id, p.numero
  loop perform public.nom_poliza_auto(r.id, true); end loop;
end;
$d$;

notify pgrst, 'reload schema';

select l.codigo empresa, p.numero nomina, p.tipo, p.estado, x.mes || '-' || x.numero poliza, x.total_debe debe, x.total_haber haber, p.partida_error pendiente
from public.nom_planillas p join public.localidades l on l.id = p.localidad_id left join public.partidas x on x.id = p.partida_id
where p.estado <> 'ANULADA' order by 1, 2;
