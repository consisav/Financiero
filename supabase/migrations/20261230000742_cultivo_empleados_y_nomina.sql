-- 742 · Nómina administrativa y de producción en fincas, enlazada con el cultivo.
--   1. Área de cada empleado (ADMINISTRATIVA o PRODUCCIÓN EN FINCAS) y cada cuánto se le paga; la nómina guarda el área de cada línea.
--   2. Tareas diarias del personal de campo por lote (cul_jornadas).
--   3. Pago de la nómina desde Bancos, provisión de prestaciones por nómina y carga de la nómina de producción al costo de los lotes.
-- Se puede repetir. Si se repite el 676 o alguno del 728 al 740, repetir después este.
do $$ begin if to_regclass('public.cul_costos') is null or to_regprocedure('public.nom_poliza_int(bigint,boolean)') is null then raise exception 'Faltan los scripts 676 (nóminas) o 728 a 740 (cultivo).'; end if; end $$;

-- ===================== 1. Áreas =====================
alter table public.nom_empleados add column if not exists area text not null default 'ADMINISTRATIVA', add column if not exists frecuencia_pago text;
alter table public.nom_planillas add column if not exists area text not null default 'GENERAL', add column if not exists pago_movimiento_id bigint references public.movimientos_bancarios(id) on delete set null;
alter table public.nom_planilla_lineas add column if not exists area text;
alter table public.nom_empleados drop constraint if exists nom_empleados_area_ck, drop constraint if exists nom_empleados_frecuencia_ck;
alter table public.nom_empleados add constraint nom_empleados_area_ck check (area in ('ADMINISTRATIVA', 'PRODUCCIÓN EN FINCAS', 'PRODUCCIÓN AVÍCOLA')), add constraint nom_empleados_frecuencia_ck check (frecuencia_pago in ('MENSUAL', 'QUINCENAL'));
alter table public.nom_planillas drop constraint if exists nom_planillas_area_ck;
alter table public.nom_planillas add constraint nom_planillas_area_ck check (area in ('GENERAL', 'ADMINISTRATIVA', 'PRODUCCIÓN EN FINCAS', 'PRODUCCIÓN AVÍCOLA'));
create index if not exists nom_planillas_pago_idx on public.nom_planillas (pago_movimiento_id) where pago_movimiento_id is not null;
comment on column public.nom_empleados.area is 'Área de la nómina: ADMINISTRATIVA o PRODUCCIÓN EN FINCAS.';
comment on column public.nom_empleados.frecuencia_pago is 'Cada cuánto se paga al empleado; vacío = la frecuencia de la empresa.';

create or replace function public.nom_linea_area() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  new.area := coalesce((select e.area from public.nom_empleados e where e.id = new.empleado_id), 'ADMINISTRATIVA');
  return new;
end $f$;
drop trigger if exists nom_planilla_lineas_a_area on public.nom_planilla_lineas;
create trigger nom_planilla_lineas_a_area before insert on public.nom_planilla_lineas for each row execute function public.nom_linea_area();

-- La póliza lleva a las cuentas de producción lo del personal de producción en fincas, sea cual sea su unidad organizacional.
do $d$
declare d text; v text := $v$select coalesce(public.nom_area_gasto(d.nombre), 'A') area, l.salario + l.monto_horas_extra$v$;
begin
  d := pg_get_functiondef('public.nom_lineas_poliza(bigint,boolean)'::regprocedure);
  if d not like '%PRODUCCIÓN%' then
    if position(v in d) = 0 then raise exception 'nom_lineas_poliza cambió: revisar el script 742.'; end if;
    execute replace(d, v, $n$select case when l.area like 'PRODUCCIÓN%' then 'T' else coalesce(public.nom_area_gasto(d.nombre), 'A') end area, l.salario + l.monto_horas_extra$n$);
  end if;
end $d$;

-- ===================== 2. Tareas diarias y carga de la nómina =====================
create table if not exists public.cul_nomina_repartos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  planilla_id bigint not null references public.nom_planillas(id) on delete cascade, fecha date not null, total numeric(14,2) not null, aplicado numeric(14,2) not null, ya_cargado numeric(14,2) not null default 0, horas numeric(12,2) not null default 0,
  detalle jsonb not null default '[]', estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text);
create unique index if not exists cul_nomina_repartos_uno on public.cul_nomina_repartos (planilla_id) where estado = 'VIGENTE';
create index if not exists cul_nomina_repartos_fecha_idx on public.cul_nomina_repartos (localidad_id, fecha);
create index if not exists cul_nomina_repartos_planilla_idx on public.cul_nomina_repartos (planilla_id);
create table if not exists public.cul_jornadas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  empleado_id bigint not null references public.nom_empleados(id), fecha date not null, lote_id bigint references public.cul_lotes(id) on delete cascade, etapa integer check (etapa between 1 and 8),
  labor_id bigint references public.cul_labores(id) on delete set null, actividad text not null, horas numeric(5,2) not null check (horas > 0 and horas <= 16), observaciones text, reparto_id bigint references public.cul_nomina_repartos(id) on delete set null);
create index if not exists cul_jornadas_fecha_idx on public.cul_jornadas (localidad_id, fecha);
create index if not exists cul_jornadas_empleado_idx on public.cul_jornadas (empleado_id, fecha);
create index if not exists cul_jornadas_lote_idx on public.cul_jornadas (lote_id);
create index if not exists cul_jornadas_labor_idx on public.cul_jornadas (labor_id);
create index if not exists cul_jornadas_reparto_idx on public.cul_jornadas (reparto_id);
alter table public.cul_costos add column if not exists nomina_id bigint references public.cul_nomina_repartos(id) on delete cascade, add column if not exists cubierto_id bigint references public.cul_nomina_repartos(id) on delete set null;
create index if not exists cul_costos_nomina_idx on public.cul_costos (nomina_id) where nomina_id is not null;
create index if not exists cul_costos_cubierto_idx on public.cul_costos (cubierto_id) where cubierto_id is not null;
comment on column public.cul_costos.nomina_id is 'Costo que viene de cargar una nómina de producción en fincas.';
comment on column public.cul_costos.cubierto_id is 'Nómina que ya incluye esta mano de obra: se descontó para no cobrarla dos veces.';
do $d$
declare r record; t text; c text;
begin
  for r in select conname from pg_constraint where conrelid = 'public.cul_costos'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%origen%' loop execute format('alter table public.cul_costos drop constraint %I', r.conname); end loop;
  alter table public.cul_costos add constraint cul_costos_origen_check check (origen in ('MANUAL', 'LABOR', 'APLICACIÓN', 'DEPRECIACIÓN', 'NÓMINA'));
  foreach t in array array['cul_jornadas', 'cul_nomina_repartos'] loop
    foreach c in array array['creado_por uuid', 'creado_por_nombre text', 'creado_en timestamptz default now()', 'modificado_por uuid', 'modificado_por_nombre text', 'modificado_en timestamptz'] loop execute format('alter table public.%I add column if not exists %s', t, c); end loop;
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('drop trigger if exists %I on public.%I', t || '_a_preparar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.cul_preparar()', t || '_a_preparar', t);
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || ': leer', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.cul_organizaciones())::bigint[]))', t || ': leer', t);
  end loop;
end $d$;

create or replace function public.cul_jornada_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path to '' as $f$
declare e public.nom_empleados; l public.cul_lotes; b public.cul_labores; j public.cul_jornadas; f date := public.cul_fecha((p->>'fecha')::date); v_id bigint := nullif(p->>'id', '')::bigint; v_h numeric := round((p->>'horas')::numeric, 2); v_a text := left(upper(trim(coalesce(p->>'actividad', ''))), 200); v_s numeric;
begin
  perform public.cul_exige((select organizacion_id from public.localidades where id = p_loc));
  if v_id is not null then
    select * into j from public.cul_jornadas where id = v_id and localidad_id = p_loc for update; if j.id is null then raise exception 'La tarea no existe.'; end if;
    if j.reparto_id is not null then raise exception 'La tarea ya está en una nómina cargada al cultivo: anula esa carga para corregirla.'; end if;
  end if;
  select * into e from public.nom_empleados where id = (p->>'empleado_id')::bigint and localidad_id = p_loc for update; if e.id is null then raise exception 'Elige el empleado.'; end if;
  if e.area <> 'PRODUCCIÓN EN FINCAS' then raise exception 'Las tareas de campo son del personal de producción en fincas: % es de la nómina administrativa.', trim(e.nombres || ' ' || coalesce(e.apellidos, '')); end if;
  if f < e.fecha_ingreso or (e.fecha_baja is not null and f > e.fecha_baja) then raise exception 'El empleado no estaba activo en esa fecha.'; end if;
  if coalesce(v_h, 0) <= 0 or v_h > 16 then raise exception 'Escribe las horas: de 0.5 a 16.'; end if;
  if nullif(p->>'labor_id', '') is not null then select * into b from public.cul_labores where id = (p->>'labor_id')::bigint and localidad_id = p_loc; if b.id is null then raise exception 'La labor no existe.'; end if; end if;
  if nullif(p->>'lote_id', '') is not null then
    l := public.cul_lote_int((p->>'lote_id')::bigint); if l.localidad_id <> p_loc then raise exception 'El lote no es de la empresa.'; end if;
    if f < l.fecha_siembra then raise exception 'El lote % se sembró el %.', l.codigo, to_char(l.fecha_siembra, 'DD/MM/YYYY'); end if;
  end if;
  if b.id is not null and b.lote_id is distinct from l.id then raise exception 'La labor es de otro lote.'; end if;
  if v_a = '' then v_a := coalesce(b.nombre, ''); end if; if v_a = '' then raise exception 'Escribe la actividad.'; end if;
  select coalesce(sum(horas), 0) into v_s from public.cul_jornadas where empleado_id = e.id and fecha = f and id is distinct from v_id;
  if v_s + v_h > 16 then raise exception 'El empleado ya tiene % horas ese día: no pueden pasar de 16.', trim_scale(v_s); end if;
  if v_id is null then
    insert into public.cul_jornadas (organizacion_id, localidad_id, empleado_id, fecha, lote_id, etapa, labor_id, actividad, horas, observaciones)
    values (e.organizacion_id, p_loc, e.id, f, l.id, case when l.id is not null then coalesce(b.etapa, public.cul_etapa_de(l.id, f)) end, b.id, v_a, v_h, nullif(trim(p->>'observaciones'), '')) returning id into v_id;
  else
    update public.cul_jornadas set empleado_id = e.id, fecha = f, lote_id = l.id, etapa = case when l.id is not null then coalesce(b.etapa, public.cul_etapa_de(l.id, f)) end, labor_id = b.id, actividad = v_a, horas = v_h, observaciones = nullif(trim(p->>'observaciones'), '') where id = v_id;
  end if;
  return v_id;
end $f$;

create or replace function public.cul_jornada_quitar(p_id bigint) returns void language plpgsql security definer set search_path to '' as $f$
declare j public.cul_jornadas;
begin
  select * into j from public.cul_jornadas where id = p_id for update; perform public.cul_exige(j.organizacion_id);
  if j.reparto_id is not null then raise exception 'La tarea ya está en una nómina cargada al cultivo: anula esa carga para quitarla.'; end if;
  delete from public.cul_jornadas where id = j.id;
end $f$;

-- ===================== 3. Pago, provisión y carga al cultivo =====================
-- Cuenta de una prestación: la de la transacción de nómina (por área) y, si no hay, la de Parámetros de nómina.
create or replace function public.nom_cuenta_prestacion_int(p_loc bigint, p_concepto text, p_area text) returns text language sql stable security definer set search_path to '' as $f$
  with cat as (select id from public.catalogos_cuentas where localidad_id = p_loc and activo order by version desc limit 1),
  x as (select c.codigo, public.nom_area_gasto(c.nombre) area from public.transaccion_cuentas t join public.cuentas c on c.codigo = t.cuenta_codigo and c.catalogo_id = (select id from cat) and c.vigente
        where t.transaccion_id = public.nom_transaccion_sugerida(p_loc) and public.nom_normal(t.columna_nomina) = p_concepto),
  k as (select case when p_area is null then case p_concepto when 'BONO 14' then cta_prov_bono14 when 'AGUINALDO' then cta_prov_aguinaldo when 'VACACIONES' then cta_prov_vacaciones else cta_prov_indemnizacion end
                    else case p_concepto when 'BONO 14' then cta_gasto_bono14 when 'AGUINALDO' then cta_gasto_aguinaldo when 'VACACIONES' then cta_gasto_vacaciones else cta_gasto_indemnizacion end end::text c from public.nom_parametros where localidad_id = p_loc)
  select case when p_area is null then coalesce(nullif((select c from k), ''), (select min(codigo) from x where area is null)) else coalesce((select min(codigo) from x where area = p_area), nullif((select c from k), ''), (select min(codigo) from x where area = 'A')) end;
$f$;

-- Prestaciones que gana cada empleado de pago quincenal en la nómina, por área y concepto.
create or replace function public.nom_provision_int(p_id bigint, p_finca boolean default null) returns table (area text, concepto text, valor numeric, gasto text, pasivo text) language sql stable security definer set search_path to '' as $f$
  select x.a, x.c, x.v, public.nom_cuenta_prestacion_int(x.loc, x.c, x.a), public.nom_cuenta_prestacion_int(x.loc, x.c, null) from (
    select p.localidad_id loc, case when l.area like 'PRODUCCIÓN%' then 'T' else coalesce(public.nom_area_gasto(d.nombre), 'A') end a, y.c, sum(round((l.salario + l.monto_horas_extra) * y.pct / 100, 2)) v
    from public.nom_planillas p join public.nom_planilla_lineas l on l.planilla_id = p.id join public.nom_empleados e on e.id = l.empleado_id and e.frecuencia_pago = 'QUINCENAL' left join public.nom_departamentos d on d.id = l.departamento_id
    join public.nom_parametros k on k.localidad_id = p.localidad_id
    cross join lateral (values ('INDEMNIZACION', k.prov_pct_indemnizacion), ('AGUINALDO', k.prov_pct_aguinaldo), ('BONO 14', k.prov_pct_bono14), ('VACACIONES', k.prov_pct_vacaciones)) y(c, pct)
    where p.id = p_id and p.tipo = 'ORDINARIA' and p.quincena > 0 and (p_finca is null or (l.area = 'PRODUCCIÓN EN FINCAS') = p_finca) group by 1, 2, 3) x where x.v > 0;
$f$;

create or replace function public.nom_planilla_provisionar(p_id bigint) returns bigint language plpgsql security definer set search_path to '' as $f$
declare p public.nom_planillas; v_l jsonb; v_t numeric;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para contabilizar planillas.'; end if;
  select * into p from public.nom_planillas where id = p_id and (public.es_superadmin_global() or organizacion_id = any (public.mis_organizaciones())) for update;
  if p.id is null then raise exception 'La planilla no existe.'; end if;
  if p.estado not in ('APROBADA', 'PAGADA') then raise exception 'Aprueba la nómina antes de provisionar sus prestaciones.'; end if;
  if public.salud_partida_vigente(p.localidad_id, 'PROVISIÓN DE NÓMINA', p.id) is not null then raise exception 'Las prestaciones de esta nómina ya están provisionadas.'; end if;
  if exists (select 1 from public.nom_provision_int(p.id) where gasto is null or pasivo is null) then raise exception 'Faltan cuentas de prestaciones: elígelas en Nóminas › Parámetros.'; end if;
  select jsonb_agg(jsonb_build_object('cuenta', c, 'concepto', t, 'debe', d, 'haber', h) order by h > 0, c), sum(d) into v_l, v_t from (
    select gasto c, 'PROVISIÓN ' || replace(concepto, 'INDEMNIZACION', 'INDEMNIZACIÓN') t, sum(valor) d, 0::numeric h from public.nom_provision_int(p.id) group by 1, 2
    union all select pasivo, 'PROVISIÓN ' || replace(concepto, 'INDEMNIZACION', 'INDEMNIZACIÓN'), 0, sum(valor) from public.nom_provision_int(p.id) group by 1, 2) x;
  if v_l is null then raise exception 'La nómina no tiene empleados de pago quincenal: provisiona el mes en Provisión de prestaciones.'; end if;
  return public.con_generar_partida_int(p.localidad_id, p.anio, p.mes, 'PD', format('PROVISIÓN DE PRESTACIONES · NÓMINA No. %s · %s/%s Q%s', p.numero, lpad(p.mes::text, 2, '0'), p.anio, p.quincena), v_l, 'PROVISIÓN DE NÓMINA', p.id, v_t, now(), 'PARTIDA DEL MES', null, null);
end $f$;

create or replace function public.nom_planilla_desembolsar(p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path to '' as $f$
declare n public.nom_planillas; b public.cuentas_bancarias; f date := public.cul_fecha((p->>'fecha')::date); v_m bigint; v_pa bigint; v_cta text; v_ban text; v_med text := coalesce(p->>'medio', 'TRANSFERENCIA'); v_d text;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para pagar planillas.'; end if;
  select * into n from public.nom_planillas where id = p_id and (public.es_superadmin_global() or organizacion_id = any (public.mis_organizaciones())) for update;
  if n.id is null then raise exception 'La planilla no existe.'; end if;
  if n.estado <> 'PAGADA' then raise exception 'Registra primero el pago de la nómina en Procesar Nómina.'; end if;
  if n.pago_movimiento_id is not null then raise exception 'El pago de esta nómina ya está en Bancos.'; end if;
  if n.total_liquido <= 0 then raise exception 'La nómina no tiene líquido por pagar.'; end if;
  if v_med not in ('TRANSFERENCIA', 'CHEQUE') then raise exception 'Elige cómo se pagó.'; end if;
  select * into b from public.cuentas_bancarias where id = (p->>'cuenta_bancaria_id')::bigint and localidad_id = n.localidad_id; if b.id is null then raise exception 'Elige la cuenta bancaria de la empresa.'; end if;
  select coalesce(nullif(trim(b.cuenta_codigo), ''), (select codigo from public.cuentas where id = b.cuenta_id)) into v_ban; if v_ban is null then raise exception 'La cuenta bancaria no tiene cuenta contable.'; end if;
  select l.codigo into v_cta from public.nom_lineas_poliza(n.id, false) l where l.concepto like 'SUELDOS POR PAGAR%' limit 1;
  if v_cta is null then raise exception 'Falta la cuenta de sueldos por pagar en la transacción de nómina.'; end if;
  if public.periodo_cerrado(n.localidad_id, extract(year from f)::integer, extract(month from f)::integer) then raise exception 'El mes está cerrado en Contabilidad.'; end if;
  v_d := format('PAGO DE NÓMINA No. %s · %s/%s%s', n.numero, lpad(n.mes::text, 2, '0'), n.anio, case when n.quincena > 0 then ' Q' || n.quincena else '' end);
  v_m := public.lot_movimiento_int(n.localidad_id, b.id, case v_med when 'CHEQUE' then 'CHEQUE' else 'NOTA_DEBITO' end, p->>'referencia', f, n.total_liquido, v_d, null, 'EMPLEADOS DE LA NÓMINA');
  v_pa := public.con_generar_partida_int(n.localidad_id, extract(year from f)::integer, extract(month from f)::integer, 'PE', v_d, jsonb_build_array(jsonb_build_object('cuenta', v_cta, 'concepto', 'SUELDOS POR PAGAR · NÓMINA ' || n.numero, 'debe', n.total_liquido, 'haber', 0),
    jsonb_build_object('cuenta', v_ban, 'concepto', v_d, 'debe', 0, 'haber', n.total_liquido)), 'PAGO DE NÓMINA', n.id, n.total_liquido, (f + time '12:00') at time zone 'America/Guatemala', 'PARTIDA DEL MES', null, null);
  perform set_config('fin.banco', 'si', true); update public.movimientos_bancarios set partida_id = v_pa where id = v_m; perform set_config('fin.banco', '', true);
  perform set_config('fin.nomina', 'si', true); update public.nom_planillas set pago_movimiento_id = v_m where id = n.id; perform set_config('fin.nomina', '', true);
  return v_m;
end $f$;

create or replace function public.nom_planilla_desembolso_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path to '' as $f$
declare n public.nom_planillas; v_x text := upper(trim(coalesce(p_motivo, '')));
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para anular pagos.'; end if; if v_x = '' then raise exception 'Escribe el motivo.'; end if;
  select * into n from public.nom_planillas where id = p_id and (public.es_superadmin_global() or organizacion_id = any (public.mis_organizaciones())) for update;
  if n.pago_movimiento_id is null then raise exception 'La nómina no tiene pago en Bancos.'; end if;
  perform public.lot_movimiento_anular_int(n.pago_movimiento_id, v_x);
  if public.salud_partida_vigente(n.localidad_id, 'PAGO DE NÓMINA', n.id) is not null then perform public.salud_descontabilizar_int(n.localidad_id, 'PAGO DE NÓMINA', n.id, v_x); end if;
  perform set_config('fin.nomina', 'si', true); update public.nom_planillas set pago_movimiento_id = null where id = n.id; perform set_config('fin.nomina', '', true);
end $f$;

-- Reparte la nómina de producción en fincas entre los lotes, según las horas de cada tarea. Lo que no tiene lote se reparte por área.
-- La mano de obra que el lote ya tenía por esas mismas labores se descuenta, para no cobrarla dos veces.
create or replace function public.cul_nomina_repartir(p_id bigint, p_fecha date default null) returns bigint language plpgsql security definer set search_path to '' as $f$
declare n public.nom_planillas; v_ini date; v_fin date; f date; v_r bigint; v_tot numeric; v_ya numeric := 0; v_apl numeric; v_hor numeric; v_det jsonb; v_x text; x record; v_dif numeric; v_t text; v_area numeric;
begin
  select * into n from public.nom_planillas where id = p_id for update; if n.id is null then raise exception 'La planilla no existe.'; end if;
  perform public.cul_exige(n.organizacion_id); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cargar la nómina al cultivo.'; end if;
  if n.tipo <> 'ORDINARIA' then raise exception 'Solo se carga al cultivo la nómina ordinaria.'; end if;
  if n.estado not in ('APROBADA', 'PAGADA') then raise exception 'Aprueba la nómina antes de cargarla al cultivo.'; end if;
  if exists (select 1 from public.cul_nomina_repartos where planilla_id = n.id and estado = 'VIGENTE') then raise exception 'Esta nómina ya está cargada al cultivo.'; end if;
  if not exists (select 1 from public.nom_planilla_lineas where planilla_id = n.id and area = 'PRODUCCIÓN EN FINCAS') then raise exception 'La nómina no tiene personal de producción en fincas.'; end if;
  if not exists (select 1 from public.partidas where id = n.partida_id and estado = 'VIGENTE') then raise exception 'Contabiliza primero la nómina.'; end if;
  if exists (select 1 from public.nom_provision_int(n.id)) and public.salud_partida_vigente(n.localidad_id, 'PROVISIÓN DE NÓMINA', n.id) is null then raise exception 'Provisiona primero las prestaciones de la nómina.'; end if;
  v_ini := make_date(n.anio, n.mes, case when n.quincena = 2 then 16 else 1 end);
  v_fin := case when n.quincena = 1 then make_date(n.anio, n.mes, 15) else (make_date(n.anio, n.mes, 1) + interval '1 month - 1 day')::date end;
  f := public.cul_fecha(coalesce(p_fecha, least(v_fin, public.cul_hoy()))); if f < v_ini then raise exception 'La fecha no puede ser anterior al período de la nómina.'; end if;
  select sum(area_m2) into v_area from public.cul_lotes where localidad_id = n.localidad_id and estado = 'ACTIVO' and not es_ejemplo and fecha_siembra <= f;
  if v_area is null then raise exception 'No hay lotes activos para recibir la nómina.'; end if;

  create temp table if not exists cul_nr (lote_id bigint, etapa integer, horas numeric, valor numeric, ya numeric) on commit drop; delete from cul_nr where true;
  with emp as (   -- costo de cada empleado: ingresos, cuota patronal y prestaciones
    select l.empleado_id, l.total_ingresos + l.igss_patronal + case when n.quincena > 0 and e.frecuencia_pago = 'QUINCENAL' then (select sum(round((l.salario + l.monto_horas_extra) * y.p / 100, 2)) from public.nom_parametros k cross join lateral (values (k.prov_pct_indemnizacion), (k.prov_pct_aguinaldo), (k.prov_pct_bono14), (k.prov_pct_vacaciones)) y(p) where k.localidad_id = n.localidad_id) else 0 end costo
    from public.nom_planilla_lineas l join public.nom_empleados e on e.id = l.empleado_id where l.planilla_id = n.id and l.area = 'PRODUCCIÓN EN FINCAS'
  ), jor as (
    select j.empleado_id, j.lote_id, j.etapa, sum(j.horas) h from public.cul_jornadas j where j.localidad_id = n.localidad_id and j.fecha between v_ini and v_fin and j.reparto_id is null and j.empleado_id in (select empleado_id from emp) group by 1, 2, 3
  ), par as (
    select e.empleado_id, j.lote_id, j.etapa, coalesce(j.h, 0) h, case when j.empleado_id is null then e.costo else e.costo * j.h / sum(j.h) over (partition by e.empleado_id) end v from emp e left join jor j on j.empleado_id = e.empleado_id
  ), lot as (
    select lote_id, etapa, h, v from par where lote_id is not null
    union all select l.id, public.cul_etapa_de(l.id, f), p.h * l.area_m2 / v_area, p.v * l.area_m2 / v_area from (select sum(h) h, sum(v) v from par where lote_id is null having count(*) > 0) p cross join public.cul_lotes l where l.localidad_id = n.localidad_id and l.estado = 'ACTIVO' and not l.es_ejemplo and l.fecha_siembra <= f)
  insert into cul_nr select lote_id, etapa, round(sum(h), 2), round(sum(v), 2), 0 from lot group by 1, 2;
  select string_agg(l.codigo, ', ') into v_x from public.cul_lotes l where l.id in (select lote_id from cul_nr) and l.estado <> 'ACTIVO';
  if v_x is not null then raise exception 'Hay tareas en lotes que ya no están activos (%): reábrelos o cambia esas tareas.', v_x; end if;

  -- Cuentas de gasto que se trasladan al cultivo: las mismas de la póliza de la nómina y de su provisión.
  with s as (select sum(l.salario + l.monto_horas_extra + l.otros_ingresos) su, sum(l.bonificacion) bo, sum(l.igss_patronal) pa from public.nom_planilla_lineas l where l.planilla_id = n.id and l.area = 'PRODUCCIÓN EN FINCAS'),
  q as (select pz.concepto, pz.codigo, pz.nombre, pz.debe from public.nom_lineas_poliza(n.id, false) pz where pz.debe > 0),
  g as (select y.t, y.v, coalesce((select min(codigo) from q where concepto = y.t and public.nom_area_gasto(nombre) = 'T'), (select min(codigo) from q where concepto = y.t)) c from s cross join lateral (values ('SUELDOS, HORAS EXTRA Y OTROS INGRESOS', s.su), ('BONIFICACIÓN INCENTIVO', s.bo), ('CUOTA PATRONAL IGSS, INTECAP E IRTRA', s.pa)) y(t, v)),
  z as (select g.t, g.c, coalesce((select debe from q where concepto = g.t and codigo = g.c and abs(debe - g.v) <= 0.1 limit 1), g.v) v from g where g.v > 0 union all select 'PROVISIÓN ' || replace(concepto, 'INDEMNIZACION', 'INDEMNIZACIÓN'), gasto, sum(valor) from public.nom_provision_int(n.id, true) group by 1, 2)
  select jsonb_agg(jsonb_build_object('concepto', t, 'cuenta', c, 'valor', v)), sum(v) into v_det, v_tot from z;
  if exists (select 1 from jsonb_array_elements(v_det) y where y->>'cuenta' is null) then raise exception 'La póliza de la nómina no tiene la cuenta de gasto de producción.'; end if;
  -- Los centavos del redondeo van al lote con más valor.
  select v_tot - sum(valor) into v_dif from cul_nr; if abs(v_dif) > 1 then raise exception 'El reparto no cuadra con la nómina: diferencia de Q%.', v_dif; end if;
  update cul_nr set valor = valor + v_dif where ctid = (select ctid from cul_nr order by valor desc limit 1);

  -- Mano de obra que ya se había cargado por esas labores.
  update cul_nr r set ya = least(r.valor, y.v) from (select c.lote_id, c.etapa, sum(c.valor) v from public.cul_costos c where c.estado = 'VIGENTE' and c.origen = 'LABOR' and c.rubro = 'MANO DE OBRA' and c.cubierto_id is null and c.labor_id in (select labor_id from public.cul_jornadas where localidad_id = n.localidad_id and fecha between v_ini and v_fin and reparto_id is null and labor_id is not null and empleado_id in (select empleado_id from public.nom_planilla_lineas where planilla_id = n.id and area = 'PRODUCCIÓN EN FINCAS')) group by 1, 2) y where y.lote_id = r.lote_id and y.etapa = r.etapa;
  select sum(ya), sum(valor - ya), sum(horas) into v_ya, v_apl, v_hor from cul_nr;
  insert into public.cul_nomina_repartos (organizacion_id, localidad_id, planilla_id, fecha, total, aplicado, ya_cargado, horas, detalle) values (n.organizacion_id, n.localidad_id, n.id, f, v_tot, v_apl, v_ya, v_hor, v_det) returning id into v_r;
  update public.cul_costos c set cubierto_id = v_r where c.estado = 'VIGENTE' and c.origen = 'LABOR' and c.rubro = 'MANO DE OBRA' and c.cubierto_id is null and c.labor_id in (select labor_id from public.cul_jornadas where localidad_id = n.localidad_id and fecha between v_ini and v_fin and reparto_id is null and labor_id is not null and empleado_id in (select empleado_id from public.nom_planilla_lineas where planilla_id = n.id and area = 'PRODUCCIÓN EN FINCAS'));
  update public.cul_jornadas set reparto_id = v_r where localidad_id = n.localidad_id and fecha between v_ini and v_fin and reparto_id is null and empleado_id in (select empleado_id from public.nom_planilla_lineas where planilla_id = n.id and area = 'PRODUCCIÓN EN FINCAS');
  v_t := format('NÓMINA No. %s · %s/%s%s', n.numero, lpad(n.mes::text, 2, '0'), n.anio, case when n.quincena > 0 then ' · ' || n.quincena || '.ª QUINCENA' else '' end);
  for x in select * from cul_nr where valor - ya > 0 order by lote_id, etapa loop
    insert into public.cul_costos (organizacion_id, localidad_id, lote_id, etapa, fecha, rubro, descripcion, cantidad, valor, origen, nomina_id) values (n.organizacion_id, n.localidad_id, x.lote_id, x.etapa, f, 'MANO DE OBRA', v_t, x.horas, x.valor - x.ya, 'NÓMINA', v_r);
  end loop;
  return v_r;
end $f$;

create or replace function public.cul_nomina_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path to '' as $f$
declare r public.cul_nomina_repartos; v_x text := upper(trim(coalesce(p_motivo, ''))); v_l text;
begin
  select * into r from public.cul_nomina_repartos where id = p_id for update; perform public.cul_exige(r.organizacion_id);
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede anular la carga de la nómina.'; end if;
  if r.estado = 'ANULADO' then raise exception 'Ya está anulado.'; end if; if v_x = '' then raise exception 'Escribe el motivo.'; end if;
  select string_agg(distinct l.codigo, ', ') into v_l from public.cul_costos c join public.cul_lotes l on l.id = c.lote_id where c.nomina_id = r.id and c.estado = 'VIGENTE' and l.estado = 'CERRADO';
  if v_l is not null then raise exception 'Los lotes % ya están cerrados: reábrelos antes de anular.', v_l; end if;
  update public.cul_nomina_repartos set estado = 'ANULADO', motivo_anulacion = v_x where id = r.id;
  update public.cul_costos set estado = 'ANULADO', motivo_anulacion = v_x where nomina_id = r.id and estado = 'VIGENTE';
  update public.cul_costos set cubierto_id = null where cubierto_id = r.id; update public.cul_jornadas set reparto_id = null where reparto_id = r.id;
end $f$;

-- Una nómina ya cargada al cultivo no se anula sin quitar antes la carga.
create or replace function public.cul_nomina_protege() returns trigger language plpgsql security definer set search_path to '' as $f$
begin
  if exists (select 1 from public.cul_nomina_repartos where planilla_id = old.id and estado = 'VIGENTE') then raise exception 'La nómina % está cargada al cultivo: anula primero esa carga en Cultivo › Personal y nómina.', old.numero; end if;
  if public.salud_partida_vigente(old.localidad_id, 'PROVISIÓN DE NÓMINA', old.id) is not null then perform public.salud_descontabilizar_int(old.localidad_id, 'PROVISIÓN DE NÓMINA', old.id, 'SE ANULÓ LA NÓMINA'); end if;
  return new;
end $f$;
drop trigger if exists nom_planillas_z_cultivo on public.nom_planillas;
create trigger nom_planillas_z_cultivo before update of estado on public.nom_planillas for each row when (new.estado = 'ANULADA' and old.estado <> 'ANULADA') execute function public.cul_nomina_protege();

-- ===================== 4. Póliza de la carga: las mismas funciones del cultivo =====================
create or replace function public.cul_origen_costo_int(c public.cul_costos) returns text language sql immutable set search_path to '' as $f$
  select case when c.nomina_id is not null then 'NÓMINA DE CULTIVO' when c.labor_id is not null then 'LABOR DE CULTIVO' when c.aplicacion_id is not null then 'APLICACIÓN DE CULTIVO' when c.documento_id is null then null when c.origen = 'DEPRECIACIÓN' then 'DEPRECIACIÓN DE CULTIVO' else 'GASTO DE CULTIVO' end;
$f$;
create or replace function public.cul_ref_costo_int(c public.cul_costos) returns bigint language sql immutable set search_path to '' as $f$
  select coalesce(c.nomina_id, c.labor_id, c.aplicacion_id, case when c.origen = 'DEPRECIACIÓN' then c.documento_id * 1000000 + extract(year from c.fecha)::integer * 100 + extract(month from c.fecha)::integer else c.documento_id end);
$f$;
do $d$
declare d text; r record;
begin
  for r in select * from (values
    ('cul_origenes_int', $a$'LABOR DE CULTIVO', $a$, $b$'NÓMINA DE CULTIVO', 'LABOR DE CULTIVO', $b$),
    ('cul_debe_int', $a$case p_origen when 'LABOR DE CULTIVO'$a$, $b$case p_origen when 'NÓMINA DE CULTIVO' then c.nomina_id = p_ref when 'LABOR DE CULTIVO'$b$),
    ('cul_asiento_int', $a$if r->>'banco' is not null then select coalesce($a$, $b$if r->>'cuenta' is not null then v_c := r->>'cuenta'; elsif r->>'banco' is not null then select coalesce($b$),
    ('cul_asiento_int', $a$  elsif p_origen = 'CIERRE DE CULTIVO' then$a$, $b$  elsif p_origen = 'NÓMINA DE CULTIVO' then
    select n.fecha, case n.estado when 'VIGENTE' then 'OPERADO' else n.estado end, format('NÓMINA DE PRODUCCIÓN EN FINCAS No. %s CARGADA AL CULTIVO · %s/%s%s', pl.numero, lpad(pl.mes::text, 2, '0'), pl.anio, case when pl.quincena > 0 then ' Q' || pl.quincena else '' end), n.ya_cargado, n.detalle into f, v_est, v_desc, v_t, r
    from public.cul_nomina_repartos n join public.nom_planillas pl on pl.id = n.planilla_id where n.id = p_ref and n.localidad_id = p_loc;
    if f is null then return null; end if;
    j := public.cul_debe_int(p_loc, p_origen, p_ref); if v_t > 0 then j := j || public.cul_ln_int('MANO DE OBRA', 0, v_t, 'MANO DE OBRA QUE YA ESTABA EN LOS LOTES'); end if;
    select coalesce(jsonb_agg(public.cul_ln_int(x->>'concepto', 0, -(x->>'valor')::numeric, 'TRASLADO AL CULTIVO · ' || (x->>'concepto')) || jsonb_build_object('cuenta', x->>'cuenta')), '[]') into h from jsonb_array_elements(r) x;
  elsif p_origen = 'CIERRE DE CULTIVO' then$b$)) as t(f, a, b) loop
    select replace(pg_get_functiondef(p.oid), chr(13), '') into d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = r.f; r.a := replace(r.a, chr(13), ''); r.b := replace(r.b, chr(13), '');
    if position(r.b in d) = 0 then
      if position(r.a in d) = 0 then raise exception '% cambió: revisar el script 742.', r.f; end if;
      execute replace(d, r.a, r.b);
    end if;
  end loop;
end $d$;

-- Orígenes de las pólizas nuevas, sin quitar ninguno de los que ya existen.
do $d$
declare o text[]; n text;
begin
  select array_agg(distinct m[1]) into o from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), $x$'([^']+)'::text$x$, 'g') m where c.conname = 'partidas_generadas_origen_check' and c.conrelid = 'public.partidas_generadas'::regclass;
  if o is null then raise exception 'No se encontró la lista de orígenes de las pólizas.'; end if;
  foreach n in array array['PROVISIÓN DE NÓMINA', 'PAGO DE NÓMINA', 'NÓMINA DE CULTIVO'] loop
    if not (n = any (o)) then o := o || n; end if; if not (('REVERSIÓN · ' || n) = any (o)) then o := o || ('REVERSIÓN · ' || n); end if;
  end loop;
  alter table public.partidas_generadas drop constraint partidas_generadas_origen_check;
  execute format('alter table public.partidas_generadas add constraint partidas_generadas_origen_check check (origen in (%s))', (select string_agg(quote_literal(y), ', ' order by y) from unnest(o) y));
end $d$;

-- ===================== 5. Permisos y menú =====================
do $d$
declare f record;
begin
  for f in select p.oid::regprocedure firma, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('nom_linea_area', 'cul_jornada_guardar', 'cul_jornada_quitar', 'nom_cuenta_prestacion_int', 'nom_provision_int', 'nom_planilla_provisionar', 'nom_planilla_desembolsar', 'nom_planilla_desembolso_anular', 'cul_nomina_repartir', 'cul_nomina_anular', 'cul_nomina_protege', 'cul_origen_costo_int', 'cul_ref_costo_int') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.firma);
    if f.proname not like '%\_int' and f.proname not in ('nom_linea_area', 'cul_nomina_protege') then execute format('grant execute on function %s to authenticated', f.firma); end if;
  end loop;
end $d$;
insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select m.id, 'mantenimientos', 'Producción', 'cul-personal', 'Personal y nómina', (select coalesce(max(orden), 0) + 1 from public.opciones_sistema) from public.modulos_sistema m
where m.siglas = 'CUL' and not exists (select 1 from public.opciones_sistema y where y.modulo_id = m.id and y.clave = 'cul-personal');

notify pgrst, 'reload schema';
select 'Nómina administrativa y de producción en fincas, enlazada con el cultivo.' resultado;
