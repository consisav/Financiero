-- Cierre de Actividades en Avícola, Cultivos y Concentrados: un administrador o un rol superior cierra lo que hizo cada empleado
-- entre dos fechas, de uno o todos los galpones, invernaderos o líneas, y de uno o todos los empleados. Lo cerrado ya no se cambia hasta reabrirlo.
-- «Cierre del día o periodo» pasa a llamarse «Cierre de Producción». Se puede repetir.
create table if not exists public.nom_actividad_cierres (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id),
  numero integer not null, negocio text not null check (negocio in ('AVÍCOLA', 'CULTIVO', 'CONCENTRADOS')),
  desde date not null, hasta date not null check (hasta >= desde),
  lugar_id bigint, lugar text, empleado_id bigint references public.nom_empleados (id), empleado text,
  estado text not null default 'CERRADO' check (estado in ('CERRADO', 'REABIERTO')),
  resumen jsonb not null default '{}', observaciones text, motivo_reapertura text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz not null default now(), modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, negocio, numero)
);
create index if not exists nom_actividad_cierres_fecha_idx on public.nom_actividad_cierres (localidad_id, negocio, hasta);
create index if not exists nom_actividad_cierres_organizacion_idx on public.nom_actividad_cierres (organizacion_id);
create index if not exists nom_actividad_cierres_empleado_idx on public.nom_actividad_cierres (empleado_id);
alter table public.nom_asignacion_empleados add column if not exists cierre_id bigint references public.nom_actividad_cierres (id);
create index if not exists nom_asignacion_empleados_cierre_idx on public.nom_asignacion_empleados (cierre_id) where cierre_id is not null;

alter table public.nom_actividad_cierres enable row level security;
revoke all on public.nom_actividad_cierres from anon, authenticated; grant select on public.nom_actividad_cierres to authenticated;
drop policy if exists "nom_actividad_cierres: leer" on public.nom_actividad_cierres;
create policy "nom_actividad_cierres: leer" on public.nom_actividad_cierres for select to authenticated using ((select public.usuario_activo()) and ((select public.es_superadmin_global()) or organizacion_id = any ((select public.mis_organizaciones())::bigint[])));
-- Cada usuario solo ve sus empresas (igual que el script 806).
drop policy if exists "solo mis localidades" on public.nom_actividad_cierres;
create policy "solo mis localidades" on public.nom_actividad_cierres as restrictive for all to authenticated
  using ((select public.es_superadmin_global()) or localidad_id = any ((select public.mis_localidades())::bigint[])) with check ((select public.es_superadmin_global()) or localidad_id = any ((select public.mis_localidades())::bigint[]));
drop trigger if exists nom_actividad_cierres_auditar on public.nom_actividad_cierres;
create trigger nom_actividad_cierres_auditar before insert or update on public.nom_actividad_cierres for each row execute function public.auditar();
drop trigger if exists zz_limitar_empresa on public.nom_actividad_cierres;
create trigger zz_limitar_empresa before insert or delete or update on public.nom_actividad_cierres for each row execute function public.limitar_empresa();

-- Lo cerrado no se cambia: ni sus horas, ni su valor, ni la asignación, ni sus materiales. La nómina sí puede seguir enlazando su pago.
create or replace function public.nom_cierre_protege() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_n integer; v_cambia boolean := true; v_asig bigint;
begin
  if tg_table_name = 'nom_asignacion_empleados' then
    if old.cierre_id is null then return case when tg_op = 'DELETE' then old else new end; end if;
    if tg_op = 'UPDATE' then v_cambia := (new.asignacion_id, new.empleado_id, new.fecha, new.estado, new.hora_inicio, new.hora_fin, new.horas, new.cantidad, new.valor, new.observacion) is distinct from (old.asignacion_id, old.empleado_id, old.fecha, old.estado, old.hora_inicio, old.hora_fin, old.horas, old.cantidad, old.valor, old.observacion); end if;
    if v_cambia then select numero into v_n from public.nom_actividad_cierres where id = old.cierre_id; end if;
  else
    if tg_table_name = 'nom_asignaciones' then
      v_asig := old.id; if tg_op = 'UPDATE' then v_cambia := (new.fecha, new.tipo_id, new.actividad, new.galpon_id, new.avi_lote_id, new.invernadero_id, new.cul_lote_id, new.con_linea_id, new.con_orden_id, new.area_trabajo, new.estado) is distinct from (old.fecha, old.tipo_id, old.actividad, old.galpon_id, old.avi_lote_id, old.invernadero_id, old.cul_lote_id, old.con_linea_id, old.con_orden_id, old.area_trabajo, old.estado); end if;
    else
      v_asig := case when tg_op = 'INSERT' then new.asignacion_id else old.asignacion_id end; if tg_op = 'UPDATE' then v_cambia := (new.asignacion_id, new.cantidad, new.estado, new.avi_insumo_id, new.cul_insumo_id) is distinct from (old.asignacion_id, old.cantidad, old.estado, old.avi_insumo_id, old.cul_insumo_id); end if;
    end if;
    if v_cambia then select c.numero into v_n from public.nom_asignacion_empleados y join public.nom_actividad_cierres c on c.id = y.cierre_id where y.asignacion_id = v_asig limit 1; end if;
  end if;
  if v_n is not null then raise exception 'La actividad está en el cierre de actividades No. %: un administrador debe reabrirlo para cambiarla.', v_n; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists nom_cierre_protege on public.nom_asignacion_empleados;
create trigger nom_cierre_protege before delete or update on public.nom_asignacion_empleados for each row execute function public.nom_cierre_protege();
drop trigger if exists nom_cierre_protege on public.nom_asignaciones;
create trigger nom_cierre_protege before delete or update on public.nom_asignaciones for each row execute function public.nom_cierre_protege();
drop trigger if exists nom_cierre_protege on public.nom_asignacion_recursos;
create trigger nom_cierre_protege before insert or delete or update on public.nom_asignacion_recursos for each row execute function public.nom_cierre_protege();

-- Cierres que tocan el periodo y a qué cierre pertenece cada actividad.
create or replace function public.nom_act_cierres(p_loc bigint, p_desde date, p_hasta date, p_negocio text) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_org bigint := public.nom_asig_lee_int(p_loc); v_ve boolean := public.nom_asig_puede(v_org, p_negocio);
begin
  perform public.exigir_empresa(p_loc);
  return jsonb_build_object('puede', public.puede_editar_catalogos() and v_ve,
    'marcas', coalesce((select jsonb_object_agg(y.id, c.numero) from public.nom_asignacion_empleados y join public.nom_actividad_cierres c on c.id = y.cierre_id where y.localidad_id = p_loc and c.negocio = p_negocio and y.fecha between p_desde and p_hasta), '{}'),
    'cierres', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'numero', c.numero, 'desde', c.desde, 'hasta', c.hasta, 'lugar', c.lugar, 'empleado', c.empleado, 'estado', c.estado, 'resumen', case when v_ve then c.resumen else c.resumen - 'valor' end, 'observaciones', c.observaciones, 'motivo', c.motivo_reapertura, 'por', c.creado_por_nombre, 'en', c.creado_en, 'reabrio', case when c.estado = 'REABIERTO' then c.modificado_por_nombre end) order by c.numero desc)
      from public.nom_actividad_cierres c where c.localidad_id = p_loc and c.negocio = p_negocio and c.desde <= p_hasta and c.hasta >= p_desde), '[]'));
end $$;

-- p: negocio, desde, hasta, lugar_id (vacío = todos, 0 = sin lugar), empleado_id (vacío = todos), pendientes (ABIERTAS o NO REALIZADAS), observaciones.
create or replace function public.nom_act_cerrar(p_loc bigint, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_org bigint := public.nom_asig_lee_int(p_loc); v_ng text := p->>'negocio'; d date := (p->>'desde')::date; h date := (p->>'hasta')::date; v_lg bigint := nullif(p->>'lugar_id', '')::bigint; v_em bigint := nullif(p->>'empleado_id', '')::bigint;
  v_hoy date := (now() at time zone 'America/Guatemala')::date; v_obs text := nullif(left(btrim(p->>'observaciones'), 500), ''); v_ids bigint[]; x record; c public.nom_actividad_cierres; v_ab integer; v_res jsonb;
begin
  perform public.exigir_empresa(p_loc);
  if not public.puede_editar_catalogos() or not public.nom_asig_puede(v_org, v_ng) then raise exception 'Solo un administrador o un rol superior puede cerrar las actividades.'; end if;
  if v_ng is null or v_ng not in ('AVÍCOLA', 'CULTIVO', 'CONCENTRADOS') then raise exception 'Elige el sistema.'; end if;
  if d is null or h is null or h < d or h - d > 366 then raise exception 'Revisa la fecha inicial y la fecha final.'; end if;
  if h > v_hoy then raise exception 'Todavía no se pueden cerrar actividades de un día que no ha llegado.'; end if;
  perform pg_advisory_xact_lock(8150, p_loc::integer);
  select array_agg(q.id) into v_ids from (select y.id from public.nom_asignacion_empleados y join public.nom_asignaciones a on a.id = y.asignacion_id
    where a.localidad_id = p_loc and a.negocio = v_ng and a.estado = 'VIGENTE' and a.fecha between d and h and y.cierre_id is null and (v_em is null or y.empleado_id = v_em)
      and (v_lg is null or coalesce(a.galpon_id, a.invernadero_id, a.con_linea_id, 0) = v_lg) order by y.id for update of y) q;
  if v_ids is null then raise exception 'No hay actividades por cerrar con esos parámetros.'; end if;
  if p->>'pendientes' = 'NO REALIZADAS' then
    for x in select id, observacion from public.nom_asignacion_empleados where id = any (v_ids) and estado = 'ASIGNADA' order by id loop
      perform public.nom_asig_marcar_int(x.id, 'NO REALIZADA', null, null, coalesce(nullif(btrim(x.observacion), '') || ' · ', '') || 'Sin realizar al cierre de actividades', 'CIERRE', public.dr_geo_usuario());
    end loop;
  end if;
  select count(*) into v_ab from public.nom_asignacion_empleados where id = any (v_ids) and estado in ('ASIGNADA', 'EN PROCESO');
  select jsonb_build_object('actividades', count(*), 'empleados', count(distinct empleado_id), 'terminadas', count(*) filter (where estado = 'TERMINADA'), 'no_realizadas', count(*) filter (where estado = 'NO REALIZADA'), 'horas', coalesce(sum(horas), 0), 'valor', coalesce(sum(valor), 0), 'abiertas', v_ab)
    into v_res from public.nom_asignacion_empleados where id = any (v_ids) and estado in ('TERMINADA', 'NO REALIZADA');
  if (v_res->>'actividades')::integer = 0 then raise exception 'Las % actividades del periodo siguen sin terminar: registra sus horas o ciérralas como no realizadas.', v_ab; end if;
  insert into public.nom_actividad_cierres (organizacion_id, localidad_id, numero, negocio, desde, hasta, lugar_id, lugar, empleado_id, empleado, resumen, observaciones)
  values (v_org, p_loc, (select coalesce(max(numero), 0) + 1 from public.nom_actividad_cierres where localidad_id = p_loc and negocio = v_ng), v_ng, d, h, v_lg,
    case when v_lg = 0 then 'Sin lugar' when v_lg is null then null when v_ng = 'AVÍCOLA' then (select nombre from public.avi_galpones where id = v_lg) when v_ng = 'CULTIVO' then (select nombre from public.cul_invernaderos where id = v_lg) else (select nombre from public.con_lineas where id = v_lg) end,
    v_em, (select trim(nombres || ' ' || coalesce(apellidos, '')) from public.nom_empleados where id = v_em), v_res, v_obs) returning * into c;
  update public.nom_asignacion_empleados set cierre_id = c.id where id = any (v_ids) and estado in ('TERMINADA', 'NO REALIZADA');
  return v_res || jsonb_build_object('id', c.id, 'numero', c.numero);
end $$;

create or replace function public.nom_act_reabrir(p_id bigint, p_motivo text) returns integer language plpgsql security definer set search_path to '' as $$
declare c public.nom_actividad_cierres; n integer; v_m text := nullif(left(btrim(p_motivo), 300), '');
begin
  select * into c from public.nom_actividad_cierres where id = p_id for update; if c.id is null then raise exception 'El cierre no existe.'; end if;
  perform public.exigir_empresa(c.localidad_id);
  if not public.puede_editar_catalogos() or not public.nom_asig_puede(c.organizacion_id, c.negocio) then raise exception 'Solo un administrador o un rol superior puede reabrir un cierre de actividades.'; end if;
  if c.estado <> 'CERRADO' then raise exception 'El cierre ya está reabierto.'; end if; if v_m is null then raise exception 'Escribe el motivo.'; end if;
  update public.nom_actividad_cierres set estado = 'REABIERTO', motivo_reapertura = v_m where id = c.id;
  update public.nom_asignacion_empleados set cierre_id = null where cierre_id = c.id; get diagnostics n = row_count; return n;
end $$;
revoke all on function public.nom_act_cierres(bigint, date, date, text), public.nom_act_cerrar(bigint, jsonb), public.nom_act_reabrir(bigint, text), public.nom_cierre_protege() from public, anon;
grant execute on function public.nom_act_cierres(bigint, date, date, text), public.nom_act_cerrar(bigint, jsonb), public.nom_act_reabrir(bigint, text) to authenticated;

update public.opciones_sistema set nombre = 'Cierre de Producción' where clave = 'avi-cierre' and nombre <> 'Cierre de Producción';
insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select x.m, 'procesos', 'Cierre', x.c, 'Cierre de Actividades', x.o from (values (46, 'avi-cierre-actividades', 1093), (33, 'cul-cierre-actividades', 979), (55, 'con-cierre-actividades', 1182)) x(m, c, o)
where exists (select 1 from public.modulos_sistema where id = x.m) and not exists (select 1 from public.opciones_sistema s where s.modulo_id = x.m and s.clave = x.c);
notify pgrst, 'reload schema';
