-- 785. Pago a destajo o fijo en planilla.
--   · Cada empleado se paga «Fijo en planilla» (su salario) o «A destajo» (el valor de sus actividades terminadas).
--   · La nómina ordinaria suma lo pendiente de pagar hasta el fin del período y deja cada actividad unida a su planilla: no se paga dos veces.
--   · Al anular la planilla, o al quitar a la persona de ella, sus actividades vuelven a quedar por pagar.
-- Necesita el 779 y el 783, que ya traen estas mismas funciones. Se puede ejecutar varias veces: no borra datos.
-- Cómo se le paga a cada empleado: fijo en planilla o a destajo (785).
alter table public.nom_empleados add column if not exists modalidad_pago text not null default 'FIJO' check (modalidad_pago in ('FIJO', 'DESTAJO')), add column if not exists destajo_desde date;
alter table public.nom_asignacion_empleados add column if not exists planilla_id bigint references public.nom_planillas (id) on delete set null;
create index if not exists nom_asignacion_empleados_planilla_idx on public.nom_asignacion_empleados (planilla_id) where planilla_id is not null;

create or replace function public.nom_asig_mo_int(p_loc bigint, p_desde date, p_hasta date) returns table (id bigint, valor numeric, es_real boolean, planilla_id bigint, reparto_id bigint) language sql stable security definer set search_path to '' as $$
  with k as (select coalesce(max(igss_patronal), 0) p, coalesce(max(prov_pct_indemnizacion + prov_pct_aguinaldo + prov_pct_bono14 + prov_pct_vacaciones), 0) v from public.nom_parametros where localidad_id = p_loc),
  x as (select y.id, y.valor val, y.horas, y.empleado_id, y.fecha, coalesce(aj.reparto_id, cj.reparto_id) rep, coalesce(ar.planilla_id, cr.planilla_id) pla, aj.reparto_id is not null avi
    from public.nom_asignacion_empleados y join public.nom_asignaciones a on a.id = y.asignacion_id and a.estado = 'VIGENTE' left join public.avi_jornadas aj on aj.id = y.avi_jornada_id left join public.avi_nomina_repartos ar on ar.id = aj.reparto_id left join public.cul_jornadas cj on cj.id = y.cul_jornada_id left join public.cul_nomina_repartos cr on cr.id = cj.reparto_id
    where y.localidad_id = p_loc and y.fecha between p_desde and p_hasta and y.horas > 0)
  select x.id, round(case when x.rep is not null then x.horas * (l.total_ingresos + l.igss_patronal + case when n.quincena > 0 and e.frecuencia_pago = 'QUINCENAL' then (l.salario + l.monto_horas_extra) * k.v / 100 else 0 end)
      / nullif(case when x.avi then (select sum(j.horas) from public.avi_jornadas j where j.reparto_id = x.rep and j.empleado_id = x.empleado_id) else (select sum(j.horas) from public.cul_jornadas j where j.reparto_id = x.rep and j.empleado_id = x.empleado_id) end, 0)
    when e.modalidad_pago = 'DESTAJO' and x.fecha >= e.destajo_desde then coalesce(x.val, 0) * (1 + (k.p + k.v) / 100) + x.horas * coalesce(e.bonificacion, 0) / 240
    else x.horas * (e.salario_base * (1 + (k.p + k.v) / 100) + coalesce(e.bonificacion, 0)) / 240 end, 2), x.rep is not null, x.pla, x.rep
  from x cross join k join public.nom_empleados e on e.id = x.empleado_id left join public.nom_planillas n on n.id = x.pla left join public.nom_planilla_lineas l on l.planilla_id = x.pla and l.empleado_id = x.empleado_id;
$$;

create or replace function public.nom_asig_catalogos(p_loc bigint, p_negocio text default null) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_org bigint := public.nom_asig_lee_int(p_loc);
begin
  return jsonb_build_object('puede', public.nom_asig_puede(v_org, coalesce(p_negocio, '')), 'negocios', coalesce((select jsonb_agg(n) from (select distinct negocio n from public.nom_tarea_tipos where localidad_id = p_loc and public.nom_asig_puede(v_org, negocio)) q), '[]'),
    'tipos', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'negocio', negocio, 'grupo', grupo, 'nombre', nombre, 'activo', activo) order by negocio, codigo) from public.nom_tarea_tipos where localidad_id = p_loc and (p_negocio is null or negocio = p_negocio)), '[]'),
    'empleados', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'codigo', e.codigo, 'nombre', trim(e.nombres || ' ' || coalesce(e.apellidos, '')), 'area', e.area, 'puesto', u.nombre, 'usuario', e.perfil_id is not null, 'destajo', case when e.modalidad_pago = 'DESTAJO' then e.destajo_desde end) order by e.nombres, e.apellidos) from public.nom_empleados e left join public.nom_puestos u on u.id = e.puesto_id where e.localidad_id = p_loc and e.estado <> 'BAJA'), '[]'),
    'naves', case when p_negocio is null or p_negocio = 'AVÍCOLA' then coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'codigo', g.codigo, 'nombre', g.nombre, 'ejemplo', g.es_ejemplo, 'lotes', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'codigo', q.codigo, 'n', q.n) order by q.codigo) from (select l.id, l.codigo, sum(v.cantidad) n from public.avi_aves v join public.avi_lotes l on l.id = v.lote_id and l.estado = 'ACTIVO' where v.galpon_id = g.id group by l.id, l.codigo having sum(v.cantidad) > 0) q), '[]')) order by g.codigo) from public.avi_galpones g where g.localidad_id = p_loc and g.activo), '[]') else '[]'::jsonb end,
    'invernaderos', case when p_negocio is null or p_negocio = 'CULTIVO' then coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'codigo', i.codigo, 'nombre', i.nombre, 'areas', coalesce((select jsonb_agg(z.nombre order by z.orden, z.nombre) from public.cul_invernadero_areas z where z.invernadero_id = i.id), '[]'), 'lotes', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'codigo', q.codigo, 'n', q.n) order by q.codigo) from (select l.id, l.codigo, sum(u.plantas) n from public.cul_ubicaciones u join public.cul_lotes l on l.id = u.lote_id and l.estado = 'ACTIVO' where u.invernadero_id = i.id and u.estado <> 'ANULADO' and u.fecha_salida is null group by l.id, l.codigo) q), '[]')) order by i.codigo) from public.cul_invernaderos i where i.localidad_id = p_loc and i.estado <> 'FUERA DE SERVICIO'), '[]') else '[]'::jsonb end,
    'areas', coalesce((select jsonb_agg(jsonb_build_object('negocio', negocio, 'nombre', area_trabajo)) from (select distinct negocio, area_trabajo from public.nom_asignaciones where localidad_id = p_loc and area_trabajo is not null and estado = 'VIGENTE') q), '[]'),
    'avi_insumos', case when p_negocio is null or p_negocio = 'AVÍCOLA' then coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'codigo', i.codigo, 'nombre', i.nombre, 'tipo', i.tipo, 'unidad', i.unidad, 'ejemplo', i.es_ejemplo, 'hay', coalesce(m.c, 0)) order by i.tipo, i.nombre) from public.avi_insumos i left join (select insumo_id, sum(cantidad) c from public.avi_movs where localidad_id = p_loc group by 1) m on m.insumo_id = i.id where i.localidad_id = p_loc and i.activo), '[]') else '[]'::jsonb end,
    'cul_insumos', case when p_negocio is null or p_negocio = 'CULTIVO' then coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'codigo', i.codigo, 'nombre', i.nombre, 'tipo', i.rubro, 'unidad', i.unidad, 'bodegas', coalesce(m.b, '[]')) order by i.rubro, i.nombre) from public.cul_insumos i left join (select insumo_id, jsonb_agg(jsonb_build_object('id', bodega_id, 'hay', c)) b from (select insumo_id, bodega_id, sum(cantidad) c from public.cul_inventario_mov where localidad_id = p_loc and estado = 'VIGENTE' group by 1, 2 having sum(cantidad) > 0) q group by 1) m on m.insumo_id = i.id where i.localidad_id = p_loc and i.activo), '[]') else '[]'::jsonb end,
    'bodegas', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre) order by nombre) from public.cul_bodegas where localidad_id = p_loc and activo), '[]'));
end $$;

create or replace function public.nom_asig_kardex(p_loc bigint, p_desde date, p_hasta date, p_negocio text default null) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_org bigint := public.nom_asig_lee_int(p_loc);
begin
  if p_desde is null or p_hasta < p_desde or p_hasta - p_desde > 366 then raise exception 'Elige un período de hasta un año.'; end if;
  return jsonb_build_object(
    'asignaciones', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'numero', a.numero, 'fecha', a.fecha, 'tipo_id', a.tipo_id, 'tipo', t.nombre, 'grupo', t.grupo, 'negocio', a.negocio, 'actividad', a.actividad, 'galpon_id', a.galpon_id, 'avi_lote_id', a.avi_lote_id, 'invernadero_id', a.invernadero_id, 'cul_lote_id', a.cul_lote_id,
        'lugar', coalesce('Nave ' || g.codigo || ' · ' || g.nombre, 'Invernadero ' || i.codigo || ' · ' || i.nombre), 'lote', coalesce(al.codigo, cl.codigo), 'area', a.area_trabajo, 'plan', to_char(a.hora_plan, 'HH24:MI'), 'instrucciones', a.instrucciones, 'estado', a.estado, 'motivo', a.motivo_anulacion, 'ejemplo', coalesce(g.es_ejemplo or al.es_ejemplo, cl.es_ejemplo, false), 'creado', a.creado_por_nombre, 'puede', public.nom_asig_puede(v_org, a.negocio)) order by a.fecha, a.numero)
      from public.nom_asignaciones a join public.nom_tarea_tipos t on t.id = a.tipo_id left join public.avi_galpones g on g.id = a.galpon_id left join public.avi_lotes al on al.id = a.avi_lote_id left join public.cul_invernaderos i on i.id = a.invernadero_id left join public.cul_lotes cl on cl.id = a.cul_lote_id
      where a.localidad_id = p_loc and a.fecha between p_desde and p_hasta and (p_negocio is null or a.negocio = p_negocio)), '[]'),
    'empleados', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'asig', y.asignacion_id, 'empleado_id', y.empleado_id, 'codigo', e.codigo, 'nombre', trim(e.nombres || ' ' || coalesce(e.apellidos, '')), 'estado', y.estado, 'inicio', to_char(y.hora_inicio, 'HH24:MI'), 'fin', to_char(y.hora_fin, 'HH24:MI'), 'horas', y.horas, 'cantidad', y.cantidad, 'valor', case when public.nom_asig_puede(v_org, a.negocio) then y.valor end, 'destajo', e.modalidad_pago = 'DESTAJO' and a.fecha >= e.destajo_desde, 'nomina', np.numero, 'nomina_estado', np.estado, 'observacion', y.observacion, 'origen', y.origen, 'usuario', y.usuario, 'enviada', coalesce(y.avi_jornada_id, y.cul_jornada_id) is not null, 'nota', y.nota_jornada,
        'costo', case when public.nom_asig_puede(v_org, a.negocio) then m.valor end, 'real', m.es_real) order by y.fecha, a.numero, y.hora_inicio nulls last, e.nombres)
      from public.nom_asignacion_empleados y join public.nom_asignaciones a on a.id = y.asignacion_id join public.nom_empleados e on e.id = y.empleado_id left join public.nom_planillas np on np.id = y.planilla_id left join public.nom_asig_mo_int(p_loc, p_desde, p_hasta) m on m.id = y.id
      where a.localidad_id = p_loc and a.fecha between p_desde and p_hasta and (p_negocio is null or a.negocio = p_negocio)), '[]'),
    'recursos', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'asig', r.asignacion_id, 'clase', r.clase, 'nombre', r.descripcion, 'cantidad', r.cantidad, 'unidad', r.unidad, 'valor', r.valor, 'estado', r.estado, 'motivo', r.motivo_anulacion, 'bodega', b.nombre, 'inventario', num_nonnulls(r.avi_insumo_id, r.cul_insumo_id) > 0) order by a.fecha, a.numero, r.id)
      from public.nom_asignacion_recursos r join public.nom_asignaciones a on a.id = r.asignacion_id left join public.cul_bodegas b on b.id = r.cul_bodega_id where a.localidad_id = p_loc and a.fecha between p_desde and p_hasta and (p_negocio is null or a.negocio = p_negocio)), '[]'));
end $$;

-- Al pasar a destajo queda desde cuándo; para volver a fijo no puede tener actividades por pagar.
create or replace function public.nom_empleado_modalidad() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_n integer; v_q numeric;
begin
  if new.modalidad_pago = 'DESTAJO' then
    new.destajo_desde := coalesce(new.destajo_desde, (now() at time zone 'America/Guatemala')::date);
  else
    if tg_op = 'UPDATE' and old.modalidad_pago = 'DESTAJO' then
      select count(*), sum(y.valor) into v_n, v_q from public.nom_asignacion_empleados y join public.nom_asignaciones a on a.id = y.asignacion_id and a.estado = 'VIGENTE' where y.empleado_id = new.id and y.planilla_id is null and y.estado = 'TERMINADA' and y.valor > 0 and y.fecha >= old.destajo_desde;
      if v_n > 0 then raise exception 'Tiene % actividades a destajo por pagar (Q %): genera primero su nómina.', v_n, v_q; end if;
    end if;
    new.destajo_desde := null;
  end if;
  return new;
end $$;
drop trigger if exists nom_empleados_modalidad on public.nom_empleados;
create trigger nom_empleados_modalidad before insert or update of modalidad_pago, destajo_desde on public.nom_empleados for each row execute function public.nom_empleado_modalidad();

-- Lo que la nómina de un período debe pagar a destajo. Incluye lo terminado antes que nadie ha pagado.
create or replace function public.nom_destajo_periodo(p_loc bigint, p_anio integer, p_mes integer, p_quincena integer default 0) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_org bigint := public.nom_asig_lee_int(p_loc); v_fin date := case when p_quincena = 1 then make_date(p_anio, p_mes, 15) else (make_date(p_anio, p_mes, 1) + interval '1 month - 1 day')::date end;
begin
  return coalesce((select jsonb_object_agg(q.empleado_id, q.j) from (
    select y.empleado_id, jsonb_build_object('valor', coalesce(sum(y.valor) filter (where y.valor > 0), 0), 'tareas', count(*) filter (where y.valor > 0), 'sin_valor', count(*) filter (where coalesce(y.valor, 0) = 0),
      'ids', coalesce(jsonb_agg(y.id order by y.fecha, y.id) filter (where y.valor > 0), '[]'), 'filas', coalesce(jsonb_agg(jsonb_build_object('fecha', y.fecha, 'actividad', a.actividad, 'cantidad', y.cantidad, 'horas', y.horas, 'valor', y.valor) order by y.fecha, y.id) filter (where y.valor > 0), '[]')) j
    from public.nom_asignacion_empleados y join public.nom_asignaciones a on a.id = y.asignacion_id and a.estado = 'VIGENTE' join public.nom_empleados e on e.id = y.empleado_id and e.modalidad_pago = 'DESTAJO' left join public.nom_planillas n on n.id = y.planilla_id
    where y.localidad_id = p_loc and e.organizacion_id = v_org and y.estado = 'TERMINADA' and y.fecha between e.destajo_desde and v_fin
      and (n.id is null or n.estado = 'ANULADA' or (n.estado = 'CALCULADA' and n.anio = p_anio and n.mes = p_mes and n.quincena = p_quincena))
    group by y.empleado_id) q), '{}');
end $$;

-- La línea de la planilla toma sus actividades y revisa que sumen lo que paga.
create or replace function public.nom_linea_destajo() returns trigger language plpgsql security definer set search_path to '' as $$
declare n public.nom_planillas; e public.nom_empleados; v_ids bigint[]; v_n integer; v_q numeric;
begin
  if tg_op = 'DELETE' then
    update public.nom_asignacion_empleados set planilla_id = null where planilla_id = old.planilla_id and empleado_id = old.empleado_id; return old;
  end if;
  select * into n from public.nom_planillas where id = new.planilla_id;
  if n.tipo <> 'ORDINARIA' then return new; end if;
  select * into e from public.nom_empleados where id = new.empleado_id;
  if e.modalidad_pago = 'DESTAJO' and not coalesce(new.detalle, '{}') ? 'destajo' and e.destajo_desde <= (case when n.quincena = 1 then make_date(n.anio, n.mes, 15) else (make_date(n.anio, n.mes, 1) + interval '1 month - 1 day')::date end) then
    raise exception '% % se paga a destajo: recarga la página y vuelve a generar la nómina.', e.nombres, e.apellidos;
  end if;
  select array_agg(x::bigint) into v_ids from jsonb_array_elements_text(coalesce(new.detalle #> '{destajo,ids}', '[]')) x;
  if v_ids is null then
    if coalesce((new.detalle #>> '{destajo,valor}')::numeric, 0) <> 0 then raise exception 'El destajo de % % no tiene actividades que lo respalden.', e.nombres, e.apellidos; end if;
    return new;
  end if;
  update public.nom_asignacion_empleados y set planilla_id = n.id from public.nom_asignaciones a
    where a.id = y.asignacion_id and a.estado = 'VIGENTE' and y.id = any (v_ids) and y.empleado_id = e.id and y.localidad_id = n.localidad_id and y.estado = 'TERMINADA' and y.valor > 0
      and (y.planilla_id is null or y.planilla_id = n.id or exists (select 1 from public.nom_planillas o where o.id = y.planilla_id and o.estado = 'ANULADA'));
  select count(*), coalesce(sum(valor), 0) into v_n, v_q from public.nom_asignacion_empleados where planilla_id = n.id and empleado_id = e.id;
  if v_n <> cardinality(v_ids) or v_q <> coalesce((new.detalle #>> '{destajo,valor}')::numeric, 0) or new.salario < v_q then raise exception 'Las actividades a destajo de % % cambiaron: vuelve a generar la nómina.', e.nombres, e.apellidos; end if;
  return new;
end $$;
drop trigger if exists nom_planilla_lineas_destajo on public.nom_planilla_lineas;
create trigger nom_planilla_lineas_destajo after insert or delete on public.nom_planilla_lineas for each row execute function public.nom_linea_destajo();

-- Al aprobar, el destajo debe seguir igual a lo calculado; al anular, las actividades quedan libres.
create or replace function public.nom_planilla_destajo() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_t text;
begin
  if new.estado = old.estado then return new; end if;
  if new.estado = 'ANULADA' then update public.nom_asignacion_empleados set planilla_id = null where planilla_id = new.id;
  elsif new.estado = 'APROBADA' then
    select string_agg(trim(e.nombres || ' ' || coalesce(e.apellidos, '')), ', ') into v_t from public.nom_planilla_lineas l join public.nom_empleados e on e.id = l.empleado_id
      where l.planilla_id = new.id and l.detalle ? 'destajo' and coalesce((l.detalle #>> '{destajo,valor}')::numeric, 0) <> (select coalesce(sum(y.valor), 0) from public.nom_asignacion_empleados y join public.nom_asignaciones a on a.id = y.asignacion_id and a.estado = 'VIGENTE' where y.planilla_id = new.id and y.empleado_id = l.empleado_id and y.estado = 'TERMINADA');
    if v_t is not null then raise exception 'Cambió el destajo de %: vuelve a calcular la nómina antes de aprobarla.', v_t; end if;
  end if;
  return new;
end $$;
drop trigger if exists nom_planillas_destajo on public.nom_planillas;
create trigger nom_planillas_destajo after update of estado on public.nom_planillas for each row execute function public.nom_planilla_destajo();

-- Lo que ya está en una nómina aprobada o pagada no se cambia.
create or replace function public.nom_destajo_protege() returns trigger language plpgsql security definer set search_path to '' as $$
declare n record; v_cambia boolean;
begin
  if tg_table_name = 'nom_asignaciones' then
    if new.estado = 'ANULADA' and old.estado <> 'ANULADA' then
      select p.numero, p.estado into n from public.nom_asignacion_empleados y join public.nom_planillas p on p.id = y.planilla_id where y.asignacion_id = new.id and p.estado in ('APROBADA', 'PAGADA') limit 1;
      if found then raise exception 'La nómina % (%) ya paga esta asignación a destajo: no se anula.', n.numero, lower(n.estado); end if;
    end if;
    return new;
  end if;
  if tg_op = 'DELETE' then v_cambia := true; else v_cambia := new.valor is distinct from old.valor or new.estado is distinct from old.estado or new.empleado_id is distinct from old.empleado_id or new.fecha is distinct from old.fecha; end if;
  if old.planilla_id is not null and v_cambia then
    select numero, estado into n from public.nom_planillas where id = old.planilla_id and estado in ('APROBADA', 'PAGADA');
    if found then raise exception 'La nómina % (%) ya paga esta actividad a destajo: no se cambia.', n.numero, lower(n.estado); end if;
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists nom_asignacion_empleados_destajo on public.nom_asignacion_empleados;
create trigger nom_asignacion_empleados_destajo before update or delete on public.nom_asignacion_empleados for each row execute function public.nom_destajo_protege();
drop trigger if exists nom_asignaciones_destajo on public.nom_asignaciones;
create trigger nom_asignaciones_destajo before update of estado on public.nom_asignaciones for each row execute function public.nom_destajo_protege();

do $$ declare f text; begin
  foreach f in array array['nom_asig_catalogos(bigint,text)', 'nom_asig_kardex(bigint,date,date,text)', 'nom_destajo_periodo(bigint,integer,integer,integer)'] loop
    execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f); end loop;
  foreach f in array array['nom_asig_mo_int(bigint,date,date)', 'nom_empleado_modalidad()', 'nom_linea_destajo()', 'nom_planilla_destajo()', 'nom_destajo_protege()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f); end loop;
end $$;
notify pgrst, 'reload schema';
select 'Pago a destajo o fijo en planilla instalado.' as resultado;
