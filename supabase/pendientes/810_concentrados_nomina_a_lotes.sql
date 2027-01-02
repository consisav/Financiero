-- 810 · Concentrados: reparto de la nómina de producción al costo de las órdenes (lotes).
-- El costo de cada empleado del área «Producción avícola» (ingresos, cuota patronal y prestaciones) se reparte según sus horas: al lote en que trabajó; si solo anotó
-- la línea, a los lotes de esa línea; si no anotó horas, a todos los lotes del periodo. Cuando hay varios lotes se reparte por su peso mezclado.
-- No genera pólizas: la nómina ya está en Contabilidad. Antes: scripts 796, 797 y 808. Se puede repetir. Después: 806.
create table if not exists public.con_nomina_repartos (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades,
  planilla_id bigint not null references public.nom_planillas, desde date not null, hasta date not null, total numeric(14,2) not null, horas numeric(12,2) not null default 0, estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text);
create table if not exists public.con_nomina_lineas (id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones, localidad_id bigint not null references public.localidades,
  reparto_id bigint not null references public.con_nomina_repartos on delete cascade, orden_id bigint not null references public.con_ordenes on delete cascade, horas numeric(12,2) not null default 0, valor numeric(14,2) not null);
create unique index if not exists con_nomina_repartos_vigente on public.con_nomina_repartos (planilla_id) where estado = 'VIGENTE';

do $d$
declare t text; c record;
begin
  foreach t in array array['con_nomina_repartos', 'con_nomina_lineas'] loop
    execute format('alter table public.%I add column if not exists es_ejemplo boolean not null default false, add column if not exists creado_por uuid, add column if not exists creado_por_nombre text, add column if not exists creado_en timestamptz default now(), add column if not exists modificado_por uuid, add column if not exists modificado_por_nombre text, add column if not exists modificado_en timestamptz', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create index if not exists %I on public.%I (organizacion_id)', t || '_org', t); execute format('create index if not exists %I on public.%I (localidad_id)', t || '_loc', t);
    for c in select a.attname from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1] where k.contype = 'f' and k.conrelid = ('public.' || t)::regclass and a.attname not in ('organizacion_id', 'localidad_id') loop
      execute format('create index if not exists %I on public.%I (%I)', t || '_' || c.attname, t, c.attname); end loop;
    execute format('drop trigger if exists %I on public.%I', t || '_a_preparar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.con_preparar()', t || '_a_preparar', t);
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    -- Se guarda el total por lote, sin nombres ni sueldos: lo lee quien ve el costo de la planta.
    execute format('drop policy if exists leer on public.%I', t); execute format('create policy leer on public.%I for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.con_organizaciones())::bigint[]))', t);
    execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t);
  end loop;
end $d$;

create or replace function public.con_nomina_planillas(p_loc bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare v_org bigint; begin
  perform public.exigir_empresa(p_loc); select organizacion_id into v_org from public.localidades where id = p_loc;
  if v_org is null or not (v_org = any (public.con_organizaciones())) then raise exception 'No tienes permiso para ver la planta de concentrados en esta empresa.'; end if;
  if not public.puede_editar_catalogos() then return '[]'::jsonb; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'numero', n.numero, 'anio', n.anio, 'mes', n.mes, 'quincena', n.quincena, 'estado', n.estado, 'empleados', z.c, 'reparto', r.id, 'total', r.total, 'horas', r.horas, 'lotes', (select count(*) from public.con_nomina_lineas l where l.reparto_id = r.id),
      'desde', make_date(n.anio, n.mes, case when n.quincena = 2 then 16 else 1 end), 'hasta', case when n.quincena = 1 then make_date(n.anio, n.mes, 15) else (make_date(n.anio, n.mes, 1) + interval '1 month - 1 day')::date end) order by n.anio desc, n.mes desc, n.quincena desc, n.numero desc), '[]')
    from public.nom_planillas n join lateral (select count(*) c from public.nom_planilla_lineas l where l.planilla_id = n.id and l.area = 'PRODUCCIÓN AVÍCOLA') z on z.c > 0 left join public.con_nomina_repartos r on r.planilla_id = n.id and r.estado = 'VIGENTE'
    where n.localidad_id = p_loc and n.tipo = 'ORDINARIA' and n.estado <> 'ANULADA');
end $f$;

create or replace function public.con_nomina_cargar(p_planilla bigint) returns bigint language plpgsql security definer set search_path = '' as $f$
declare n public.nom_planillas; v_ini date; v_fin date; v_r bigint; v_tot numeric; v_n integer; v_v numeric; v_h numeric; v_ac numeric := 0; k integer := 0; x record;
begin
  select * into n from public.nom_planillas where id = p_planilla for update; if n.id is null then raise exception 'La planilla no existe.'; end if;
  perform public.exigir_empresa(n.localidad_id); perform public.con_loc_int(n.localidad_id);
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cargar la nómina a los lotes.'; end if;
  if n.tipo <> 'ORDINARIA' then raise exception 'Solo se carga la nómina ordinaria.'; end if; if n.estado not in ('APROBADA', 'PAGADA') then raise exception 'Aprueba la nómina antes de cargarla a los lotes.'; end if;
  if exists (select 1 from public.con_nomina_repartos where planilla_id = n.id and estado = 'VIGENTE') then raise exception 'Esta nómina ya está cargada a los lotes.'; end if;
  if not exists (select 1 from public.nom_planilla_lineas where planilla_id = n.id and area = 'PRODUCCIÓN AVÍCOLA') then raise exception 'La nómina no tiene personal de producción de la planta.'; end if;
  v_ini := make_date(n.anio, n.mes, case when n.quincena = 2 then 16 else 1 end); v_fin := case when n.quincena = 1 then make_date(n.anio, n.mes, 15) else (make_date(n.anio, n.mes, 1) + interval '1 month - 1 day')::date end;
  -- El personal real no se mezcla con los lotes de ejemplo.
  if exists (select 1 from public.con_ordenes o where o.localidad_id = n.localidad_id and o.es_ejemplo and o.fecha between v_ini and v_fin and o.mezcladas_lb > 0 and o.estado <> 'ANULADA')
    and exists (select 1 from public.nom_planilla_lineas l join public.nom_empleados e on e.id = l.empleado_id where l.planilla_id = n.id and l.area = 'PRODUCCIÓN AVÍCOLA' and e.nombres not like 'PRUEBA · %') then raise exception 'Quita primero los datos de ejemplo de la planta.'; end if;
  create temp table if not exists con_nr (orden_id bigint, horas numeric, valor numeric) on commit drop; delete from con_nr where true;
  create temp table if not exists con_ne (empleado_id bigint, costo numeric) on commit drop; delete from con_ne where true;
  insert into con_ne select l.empleado_id, l.total_ingresos + l.igss_patronal + case when n.quincena > 0 and e.frecuencia_pago = 'QUINCENAL' then coalesce((select sum(round((l.salario + l.monto_horas_extra) * y.p / 100, 2)) from public.nom_parametros q cross join lateral (values (q.prov_pct_indemnizacion), (q.prov_pct_aguinaldo), (q.prov_pct_bono14), (q.prov_pct_vacaciones)) y(p) where q.localidad_id = n.localidad_id), 0) else 0 end
    from public.nom_planilla_lineas l join public.nom_empleados e on e.id = l.empleado_id where l.planilla_id = n.id and l.area = 'PRODUCCIÓN AVÍCOLA';
  select round(sum(costo), 2) into v_tot from con_ne;
  with ord as (
    select o.id, o.linea_id, o.mezcladas_lb lb from public.con_ordenes o where o.localidad_id = n.localidad_id and o.fecha between v_ini and v_fin and o.mezcladas_lb > 0 and o.estado <> 'ANULADA'
  ), hor as (
    select y.empleado_id, d.id orden_id, case when d.id is null and exists (select 1 from ord z where z.linea_id = a.con_linea_id) then a.con_linea_id end linea_id, sum(y.horas) h
    from public.nom_asignacion_empleados y join public.nom_asignaciones a on a.id = y.asignacion_id and a.estado = 'VIGENTE' join con_ne e on e.empleado_id = y.empleado_id left join ord d on d.id = a.con_orden_id
    where y.localidad_id = n.localidad_id and y.fecha between v_ini and v_fin and y.estado = 'TERMINADA' and y.horas > 0 group by 1, 2, 3
  ), par as (
    select h.orden_id, h.linea_id, coalesce(h.h, 0) h, case when h.empleado_id is null then e.costo else e.costo * h.h / sum(h.h) over (partition by e.empleado_id) end v from con_ne e left join hor h on h.empleado_id = e.empleado_id
  ), fin as (
    select orden_id, h, v from par where orden_id is not null
    union all select o.id, p.h * o.lb / sum(o.lb) over (partition by p.k), p.v * o.lb / sum(o.lb) over (partition by p.k) from (select row_number() over () k, linea_id, sum(h) h, sum(v) v from par where orden_id is null group by linea_id) p join ord o on p.linea_id is null or o.linea_id = p.linea_id)
  insert into con_nr select orden_id, round(sum(h), 2), sum(v) from fin group by 1;
  select count(*), coalesce(sum(horas), 0), round(coalesce(sum(valor), 0), 2) into v_n, v_h, v_v from con_nr;
  if v_n = 0 or abs(v_v - v_tot) > 0.05 then raise exception 'No hay lotes mezclados del % al % para repartir esta nómina.', to_char(v_ini, 'DD/MM/YYYY'), to_char(v_fin, 'DD/MM/YYYY'); end if;
  insert into public.con_nomina_repartos (organizacion_id, localidad_id, planilla_id, desde, hasta, total, horas) values (n.organizacion_id, n.localidad_id, n.id, v_ini, v_fin, v_tot, v_h) returning id into v_r;
  for x in select * from con_nr order by valor, orden_id loop
    k := k + 1; v_v := case when k = v_n then v_tot - v_ac else round(x.valor, 2) end; v_ac := v_ac + v_v;
    insert into public.con_nomina_lineas (organizacion_id, localidad_id, reparto_id, orden_id, horas, valor) values (n.organizacion_id, n.localidad_id, v_r, x.orden_id, x.horas, v_v);
  end loop;
  return v_r;
end $f$;

create or replace function public.con_nomina_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare r public.con_nomina_repartos; v_m text := public.avi_motivo_int(p_motivo);
begin
  select * into r from public.con_nomina_repartos where id = p_id for update; if r.id is null then raise exception 'El registro no existe.'; end if;
  perform public.exigir_empresa(r.localidad_id); perform public.con_loc_int(r.localidad_id);
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede anular la carga de la nómina.'; end if; if r.estado <> 'VIGENTE' then raise exception 'Ya está anulada.'; end if;
  update public.con_nomina_repartos set estado = 'ANULADO', motivo_anulacion = v_m where id = r.id;
end $f$;

-- Con la nómina cargada no se anula la planilla ni se deshace el lote: se perdería parte del costo.
create or replace function public.con_nomina_protege() returns trigger language plpgsql security definer set search_path = '' as $f$
begin
  if tg_table_name = 'nom_planillas' then
    if exists (select 1 from public.con_nomina_repartos where planilla_id = old.id and estado = 'VIGENTE') then raise exception 'La nómina % está cargada a los lotes de concentrado: anula primero esa carga en Administración de Concentrados › Costos por lote › Nómina.', old.numero; end if;
    return new;
  elsif tg_table_name = 'con_ordenes' then
    if exists (select 1 from public.con_nomina_lineas l join public.con_nomina_repartos r on r.id = l.reparto_id and r.estado = 'VIGENTE' where l.orden_id = old.id) then raise exception 'El lote % tiene mano de obra de una nómina: anula primero esa carga en Costos por lote › Nómina.', old.lote; end if;
    return new;
  end if;
  -- Se retiró un lote (datos de ejemplo): el reparto ya no está completo y la nómina vuelve a quedar por cargar.
  delete from public.con_nomina_repartos where id = old.reparto_id; return null;
end $f$;
drop trigger if exists nom_planillas_z_concentrados on public.nom_planillas;
create trigger nom_planillas_z_concentrados before update of estado on public.nom_planillas for each row when (new.estado = 'ANULADA' and old.estado <> 'ANULADA') execute function public.con_nomina_protege();
drop trigger if exists con_ordenes_z_nomina on public.con_ordenes;
create trigger con_ordenes_z_nomina before update on public.con_ordenes for each row when ((new.estado = 'ANULADA' and old.estado <> 'ANULADA') or (new.mezcladas_lb is null and old.mezcladas_lb is not null)) execute function public.con_nomina_protege();
drop trigger if exists con_nomina_lineas_completa on public.con_nomina_lineas;
create trigger con_nomina_lineas_completa after delete on public.con_nomina_lineas for each row execute function public.con_nomina_protege();

revoke execute on function public.con_nomina_planillas(bigint), public.con_nomina_cargar(bigint), public.con_nomina_anular(bigint, text), public.con_nomina_protege() from public, anon, authenticated;
grant execute on function public.con_nomina_planillas(bigint), public.con_nomina_cargar(bigint), public.con_nomina_anular(bigint, text) to authenticated;
notify pgrst, 'reload schema';
