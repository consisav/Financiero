-- 766 · Administración Avícola: la nómina completa llega a costos y a ventas.
-- El personal de producción ya se carga al costo de las naves (749). Aquí se agrega el personal de ventas y de administración de la granja:
-- qué parte de su tiempo le dedica, y su costo de cada nómina como gasto de venta o de administración en Ganancia neta.
-- La nómina ya tiene su póliza: esto no genera otra. Se puede repetir.

create table if not exists public.avi_apoyo (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  empleado_id bigint not null references public.nom_empleados(id), pct_ventas numeric(5,2) not null default 0 check (pct_ventas between 0 and 100), pct_administracion numeric(5,2) not null default 0 check (pct_administracion between 0 and 100),
  check (pct_ventas + pct_administracion between 0 and 100));
create unique index if not exists avi_apoyo_empleado_uq on public.avi_apoyo (localidad_id, empleado_id);
create table if not exists public.avi_nomina_ventas (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  planilla_id bigint not null references public.nom_planillas(id), empleado_id bigint not null references public.nom_empleados(id), fecha date not null, funcion text not null check (funcion in ('VENTAS', 'ADMINISTRACIÓN')),
  porcentaje numeric(5,2) not null, valor numeric(14,2) not null check (valor > 0), estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text);
create unique index if not exists avi_nomina_ventas_vigente_uq on public.avi_nomina_ventas (planilla_id, empleado_id, funcion) where estado = 'VIGENTE';
create index if not exists avi_nomina_ventas_loc_fecha_idx on public.avi_nomina_ventas (localidad_id, fecha);

do $$
declare t text; c text;
begin
  foreach t in array array['avi_apoyo', 'avi_nomina_ventas'] loop
    execute format('alter table public.%I add column if not exists es_ejemplo boolean not null default (coalesce(current_setting(''avi.ejemplo'', true), '''') = ''si'')', t);
    foreach c in array array['creado_por uuid', 'creado_por_nombre text', 'creado_en timestamptz default now()', 'modificado_por uuid', 'modificado_por_nombre text', 'modificado_en timestamptz'] loop execute format('alter table public.%I add column if not exists %s', t, c); end loop;
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('drop trigger if exists %I on public.%I', t || '_a_preparar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.avi_preparar()', t || '_a_preparar', t);
    -- Son sueldos: solo se leen con avi_apoyo_datos, que da el detalle a los administradores.
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t);
    foreach c in array array['organizacion_id', 'empleado_id'] loop execute format('create index if not exists %I on public.%I (%I)', t || '_' || replace(c, '_id', '') || '_idx', t, c); end loop;
  end loop;
end $$;

create or replace function public.avi_apoyo_guardar(p_loc bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := public.avi_loc_int(p_loc); e public.nom_empleados; v numeric := coalesce(nullif(p->>'pct_ventas', '')::numeric, 0); a numeric := coalesce(nullif(p->>'pct_administracion', '')::numeric, 0);
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede asignar este personal.'; end if;
  select * into e from public.nom_empleados where id = (p->>'empleado_id')::bigint and localidad_id = p_loc; if e.id is null then raise exception 'Elige el empleado.'; end if;
  if e.area <> 'ADMINISTRATIVA' then raise exception 'El personal de producción ya se carga al costo de las naves: aquí va solo el administrativo y de ventas.'; end if;
  if v < 0 or a < 0 or v + a > 100 then raise exception 'La parte de ventas y la de administración juntas van de 0 a 100 %%.'; end if;
  if v + a = 0 then delete from public.avi_apoyo where localidad_id = p_loc and empleado_id = e.id; return; end if;
  insert into public.avi_apoyo (organizacion_id, localidad_id, empleado_id, pct_ventas, pct_administracion) values (v_org, p_loc, e.id, v, a)
  on conflict (localidad_id, empleado_id) do update set pct_ventas = excluded.pct_ventas, pct_administracion = excluded.pct_administracion;
end $f$;

create or replace function public.avi_nomina_ventas_cargar(p_planilla bigint) returns numeric language plpgsql security definer set search_path = '' as $f$
declare n public.nom_planillas; f date; v numeric; v_ej boolean;
begin
  select * into n from public.nom_planillas where id = p_planilla for update; if n.id is null then raise exception 'La planilla no existe.'; end if;
  perform public.avi_exige(n.organizacion_id); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cargar la nómina a las ventas.'; end if;
  if n.tipo <> 'ORDINARIA' then raise exception 'Solo se carga la nómina ordinaria: el aguinaldo, el Bono 14 y las vacaciones ya van en la provisión.'; end if;
  if n.estado not in ('APROBADA', 'PAGADA') then raise exception 'Aprueba la nómina antes de cargarla a las ventas.'; end if;
  if exists (select 1 from public.avi_nomina_ventas where planilla_id = n.id and estado = 'VIGENTE') then raise exception 'Esta nómina ya está cargada a las ventas.'; end if;
  select exists (select 1 from public.avi_lotes where localidad_id = n.localidad_id and es_ejemplo) into v_ej; if v_ej and not public.avi_ej_int() then raise exception 'Quita primero los datos de ejemplo de la granja.'; end if;
  f := least(public.avi_hoy(), case when n.quincena = 1 then make_date(n.anio, n.mes, 15) else (make_date(n.anio, n.mes, 1) + interval '1 month - 1 day')::date end);
  -- El mismo costo que se carga a las naves: ingresos, cuota patronal y prestaciones de quien cobra por quincena.
  insert into public.avi_nomina_ventas (organizacion_id, localidad_id, planilla_id, empleado_id, fecha, funcion, porcentaje, valor)
  select n.organizacion_id, n.localidad_id, n.id, z.empleado_id, f, y.fu, y.p, round(z.costo * y.p / 100, 2) from (
    select l.empleado_id, a.pct_ventas, a.pct_administracion, l.total_ingresos + l.igss_patronal + case when n.quincena > 0 and e.frecuencia_pago = 'QUINCENAL' then coalesce((select sum(round((l.salario + l.monto_horas_extra) * w.p / 100, 2)) from public.nom_parametros q cross join lateral (values (q.prov_pct_indemnizacion), (q.prov_pct_aguinaldo), (q.prov_pct_bono14), (q.prov_pct_vacaciones)) w(p) where q.localidad_id = n.localidad_id), 0) else 0 end costo
    from public.nom_planilla_lineas l join public.nom_empleados e on e.id = l.empleado_id join public.avi_apoyo a on a.empleado_id = l.empleado_id and a.localidad_id = n.localidad_id where l.planilla_id = n.id and coalesce(l.area, e.area) = 'ADMINISTRATIVA') z
  cross join lateral (values ('VENTAS', z.pct_ventas), ('ADMINISTRACIÓN', z.pct_administracion)) y(fu, p) where round(z.costo * y.p / 100, 2) > 0;
  select sum(valor) into v from public.avi_nomina_ventas where planilla_id = n.id and estado = 'VIGENTE'; if v is null then raise exception 'La nómina no tiene personal de ventas o administración de la granja: asígnalo primero.'; end if;
  return v;
end $f$;

create or replace function public.avi_nomina_ventas_anular(p_planilla bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare n public.nom_planillas; m text := public.avi_motivo_int(p_motivo);
begin
  select * into n from public.nom_planillas where id = p_planilla for update; perform public.avi_exige(n.organizacion_id); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede anular la carga de la nómina.'; end if;
  update public.avi_nomina_ventas set estado = 'ANULADO', motivo_anulacion = m where planilla_id = n.id and estado = 'VIGENTE'; if not found then raise exception 'Ya está anulado.'; end if;
end $f$;

-- Todos ven el gasto por fecha y función; el personal, los sueldos y las planillas, solo un administrador.
create or replace function public.avi_apoyo_datos(p_loc bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare v_org bigint; v_ad boolean;
begin
  select organizacion_id into v_org from public.localidades where id = p_loc; if v_org is null or not (v_org = any (public.avi_organizaciones())) then raise exception 'No tienes permiso para ver la granja en esta organización.'; end if; v_ad := public.puede_editar_catalogos();
  return jsonb_build_object('gastos', (select coalesce(jsonb_agg(jsonb_build_object('fecha', fecha, 'funcion', funcion, 'valor', s) order by fecha, funcion), '[]') from (select fecha, funcion, sum(valor) s from public.avi_nomina_ventas where localidad_id = p_loc and estado = 'VIGENTE' group by 1, 2) q),
    'personal', case when v_ad then (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'codigo', e.codigo, 'nombre', trim(e.nombres || ' ' || coalesce(e.apellidos, '')), 'puesto', u.nombre, 'pct_ventas', coalesce(a.pct_ventas, 0), 'pct_administracion', coalesce(a.pct_administracion, 0)) order by e.codigo), '[]') from public.nom_empleados e left join public.avi_apoyo a on a.empleado_id = e.id and a.localidad_id = p_loc left join public.nom_puestos u on u.id = e.puesto_id where e.localidad_id = p_loc and e.area = 'ADMINISTRATIVA' and (e.fecha_baja is null or a.id is not null)) else '[]'::jsonb end,
    'detalle', case when v_ad then (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'planilla_id', x.planilla_id, 'numero', n.numero, 'anio', n.anio, 'mes', n.mes, 'quincena', n.quincena, 'fecha', x.fecha, 'empleado', trim(e.nombres || ' ' || coalesce(e.apellidos, '')), 'funcion', x.funcion, 'porcentaje', x.porcentaje, 'valor', x.valor) order by x.fecha desc, e.codigo, x.funcion desc), '[]') from public.avi_nomina_ventas x join public.nom_planillas n on n.id = x.planilla_id join public.nom_empleados e on e.id = x.empleado_id where x.localidad_id = p_loc and x.estado = 'VIGENTE') else '[]'::jsonb end,
    'planillas', case when v_ad then (select coalesce(jsonb_agg(n.id), '[]') from public.nom_planillas n where n.localidad_id = p_loc and n.tipo = 'ORDINARIA' and n.estado in ('APROBADA', 'PAGADA') and not exists (select 1 from public.avi_nomina_ventas x where x.planilla_id = n.id and x.estado = 'VIGENTE') and exists (select 1 from public.nom_planilla_lineas l join public.avi_apoyo a on a.empleado_id = l.empleado_id and a.localidad_id = p_loc where l.planilla_id = n.id)) else '[]'::jsonb end);
end $f$;

-- Una nómina cargada a las ventas tampoco se anula sin quitar antes esa carga.
create or replace function public.avi_apoyo_protege() returns trigger language plpgsql security definer set search_path = '' as $f$
begin
  if exists (select 1 from public.avi_nomina_ventas where planilla_id = old.id and estado = 'VIGENTE') then raise exception 'La nómina % está cargada a las ventas de la granja: anula primero esa carga en Administración Avícola › Personal de las naves.', old.numero; end if;
  return new;
end $f$;
drop trigger if exists nom_planillas_z_avicola_ventas on public.nom_planillas;
create trigger nom_planillas_z_avicola_ventas before update of estado on public.nom_planillas for each row when (new.estado = 'ANULADA' and old.estado <> 'ANULADA') execute function public.avi_apoyo_protege();

-- «Quitar ejemplo» también retira estas cargas.
do $do$
declare v text := pg_get_functiondef('public.avi_ejemplo(bigint,boolean)'::regprocedure);
begin
  if v not like '%avi_nomina_ventas%' then
    if position('''avi_nomina_repartos'', ''avi_lotes''' in v) = 0 then raise exception 'La función de ejemplos cambió: revisa el script 751.'; end if;
    execute replace(v, '''avi_nomina_repartos'', ''avi_lotes''', '''avi_nomina_repartos'', ''avi_nomina_ventas'', ''avi_apoyo'', ''avi_lotes''');
  end if;
end $do$;

revoke execute on function public.avi_apoyo_protege() from public, anon, authenticated;
revoke execute on function public.avi_apoyo_guardar(bigint, jsonb), public.avi_nomina_ventas_cargar(bigint), public.avi_nomina_ventas_anular(bigint, text), public.avi_apoyo_datos(bigint) from public, anon;
grant execute on function public.avi_apoyo_guardar(bigint, jsonb), public.avi_nomina_ventas_cargar(bigint), public.avi_nomina_ventas_anular(bigint, text), public.avi_apoyo_datos(bigint) to authenticated;
notify pgrst, 'reload schema';
