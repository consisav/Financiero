-- 783. Cantidad y valor de cada persona al asignar actividades (Avícola y Cultivo).
--   · La asignación es una por nave o invernadero y lote, con todas sus áreas de trabajo juntas: las horas, la cantidad y el valor no se repiten por área.
--   · La cantidad y el valor son un dato de la asignación: no generan pólizas ni cambian la nómina.
-- Necesita el 779 y el 781, que ya traen estas mismas funciones. Se puede ejecutar varias veces: no borra datos.
alter table public.nom_asignacion_empleados add column if not exists cantidad numeric(14, 3) check (cantidad >= 0), add column if not exists valor numeric(14, 2) check (valor >= 0);

-- Cómo se le paga a cada empleado: fijo en planilla o a destajo (785).
alter table public.nom_empleados add column if not exists modalidad_pago text not null default 'FIJO' check (modalidad_pago in ('FIJO', 'DESTAJO')), add column if not exists destajo_desde date;
alter table public.nom_asignacion_empleados add column if not exists planilla_id bigint references public.nom_planillas (id) on delete set null;

create or replace function public.nom_asig_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path to '' as $$
declare a public.nom_asignaciones; o public.nom_asignaciones; t public.nom_tarea_tipos; v_org bigint; v_ids bigint[]; v bigint; x public.nom_asignacion_empleados; v_t text; v_hay boolean;
begin
  if nullif(p->>'id', '') is not null then o := public.nom_asig_int((p->>'id')::bigint); p_loc := o.localidad_id; end if;
  select organizacion_id into v_org from public.localidades where id = p_loc; select * into t from public.nom_tarea_tipos where id = (p->>'tipo_id')::bigint and localidad_id = p_loc; if t.id is null then raise exception 'Elige el tipo de actividad.'; end if;
  if not public.nom_asig_puede(v_org, t.negocio) then raise exception 'No tienes permiso para asignar actividades en esta empresa.'; end if;
  a.fecha := (p->>'fecha')::date; if a.fecha is null then raise exception 'Escribe la fecha.'; end if;
  a.actividad := left(coalesce(nullif(btrim(p->>'actividad'), ''), t.nombre), 200); a.area_trabajo := nullif(left(upper(btrim(p->>'area_trabajo')), 500), ''); a.hora_plan := nullif(p->>'hora_plan', '')::time; a.instrucciones := nullif(left(btrim(p->>'instrucciones'), 1000), '');
  if t.negocio = 'AVÍCOLA' then
    a.galpon_id := nullif(p->>'galpon_id', '')::bigint; a.avi_lote_id := nullif(p->>'avi_lote_id', '')::bigint;
    if not exists (select 1 from public.avi_galpones where id = a.galpon_id and localidad_id = p_loc) then raise exception 'Elige la nave avícola.'; end if;
    select exists (select 1 from public.avi_aves v join public.avi_lotes l on l.id = v.lote_id and l.estado = 'ACTIVO' where v.galpon_id = a.galpon_id group by v.lote_id having sum(v.cantidad) > 0) into v_hay;
    if a.avi_lote_id is null and v_hay then raise exception 'Elige el lote de la nave.'; end if;
    if a.avi_lote_id is not null and a.avi_lote_id is distinct from o.avi_lote_id and not exists (select 1 from public.avi_aves v join public.avi_lotes l on l.id = v.lote_id and l.localidad_id = p_loc and l.estado <> 'ANULADO' where v.galpon_id = a.galpon_id and v.lote_id = a.avi_lote_id) then raise exception 'Ese lote no está en la nave elegida.'; end if;
  elsif t.negocio = 'CULTIVO' then
    a.invernadero_id := nullif(p->>'invernadero_id', '')::bigint; a.cul_lote_id := nullif(p->>'cul_lote_id', '')::bigint;
    if not exists (select 1 from public.cul_invernaderos where id = a.invernadero_id and localidad_id = p_loc) then raise exception 'Elige el invernadero.'; end if;
    select exists (select 1 from public.cul_ubicaciones u join public.cul_lotes l on l.id = u.lote_id and l.estado = 'ACTIVO' where u.invernadero_id = a.invernadero_id and u.estado <> 'ANULADO' and u.fecha_entrada <= a.fecha and (u.fecha_salida is null or u.fecha_salida >= a.fecha)) into v_hay;
    if a.cul_lote_id is null and v_hay then raise exception 'Elige el lote del invernadero.'; end if;
    if a.cul_lote_id is not null and a.cul_lote_id is distinct from o.cul_lote_id and not exists (select 1 from public.cul_ubicaciones u where u.invernadero_id = a.invernadero_id and u.lote_id = a.cul_lote_id and u.localidad_id = p_loc and u.estado <> 'ANULADO') then raise exception 'Ese lote no está en el invernadero elegido.'; end if;
  end if;
  if t.negocio in ('AVÍCOLA', 'CULTIVO') and a.area_trabajo is null then raise exception 'Indica el área de trabajo dentro %.', case t.negocio when 'AVÍCOLA' then 'de la nave' else 'del invernadero' end; end if;
  select array_agg(distinct y::bigint) into v_ids from jsonb_array_elements_text(coalesce(p->'empleados', '[]'::jsonb)) y; if v_ids is null then raise exception 'Asigna al menos un empleado.'; end if;
  if cardinality(v_ids) > 200 then raise exception 'Son demasiados empleados en una asignación.'; end if;
  if o.id is null then
    perform pg_advisory_xact_lock(hashtextextended('nom_asignaciones', p_loc));
    insert into public.nom_asignaciones (organizacion_id, localidad_id, numero, fecha, tipo_id, negocio, actividad, galpon_id, avi_lote_id, invernadero_id, cul_lote_id, area_trabajo, hora_plan, instrucciones)
    values (v_org, p_loc, (select coalesce(max(numero), 0) + 1 from public.nom_asignaciones where localidad_id = p_loc), a.fecha, t.id, t.negocio, a.actividad, a.galpon_id, a.avi_lote_id, a.invernadero_id, a.cul_lote_id, a.area_trabajo, a.hora_plan, a.instrucciones) returning * into o;
  else
    if (o.fecha, o.tipo_id, o.galpon_id, o.avi_lote_id, o.invernadero_id, o.cul_lote_id) is distinct from (a.fecha, t.id, a.galpon_id, a.avi_lote_id, a.invernadero_id, a.cul_lote_id)
      and (exists (select 1 from public.nom_asignacion_empleados where asignacion_id = o.id and estado <> 'ASIGNADA') or exists (select 1 from public.nom_asignacion_recursos where asignacion_id = o.id and estado = 'APLICADO')) then raise exception 'Ya tiene horas o consumos registrados: la fecha, el tipo, el lugar y el lote no cambian. Anúlala y crea otra.'; end if;
    if t.negocio <> o.negocio and exists (select 1 from public.nom_asignacion_recursos where asignacion_id = o.id and estado = 'ASIGNADO' and num_nonnulls(avi_insumo_id, cul_insumo_id) > 0) then raise exception 'Quita primero los materiales de la asignación.'; end if;
    update public.nom_asignaciones set fecha = a.fecha, tipo_id = t.id, negocio = t.negocio, actividad = a.actividad, galpon_id = a.galpon_id, avi_lote_id = a.avi_lote_id, invernadero_id = a.invernadero_id, cul_lote_id = a.cul_lote_id, area_trabajo = a.area_trabajo, hora_plan = a.hora_plan, instrucciones = a.instrucciones where id = o.id;
    select string_agg(trim(e.nombres || ' ' || coalesce(e.apellidos, '')), ', ') into v_t from public.nom_asignacion_empleados y join public.nom_empleados e on e.id = y.empleado_id where y.asignacion_id = o.id and not (y.empleado_id = any (v_ids)) and y.estado <> 'ASIGNADA';
    if v_t is not null then raise exception 'Ya marcaron en esta actividad y no se pueden quitar: %.', v_t; end if;
    delete from public.nom_asignacion_empleados where asignacion_id = o.id and not (empleado_id = any (v_ids)); update public.nom_asignacion_empleados set fecha = a.fecha where asignacion_id = o.id and fecha <> a.fecha;
  end if;
  foreach v in array v_ids loop
    if exists (select 1 from public.nom_asignacion_empleados where asignacion_id = o.id and empleado_id = v) then continue; end if;
    select trim(nombres || ' ' || coalesce(apellidos, '')) into v_t from public.nom_empleados where id = v and localidad_id = p_loc; if v_t is null then raise exception 'Hay un empleado que no es de la empresa.'; end if;
    if not exists (select 1 from public.nom_empleados where id = v and fecha_ingreso <= a.fecha and (fecha_baja is null or fecha_baja >= a.fecha) and (estado <> 'BAJA' or fecha_baja is not null)) then raise exception '% no estaba activo en esa fecha.', v_t; end if;
    insert into public.nom_asignacion_empleados (organizacion_id, localidad_id, asignacion_id, empleado_id, fecha) values (v_org, p_loc, o.id, v, a.fecha);
  end loop;
  return o.id;
end $$;

create or replace function public.nom_asig_planificar(p_loc bigint, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare t public.nom_tarea_tipos; a public.nom_asignaciones; x public.nom_asignacion_empleados; l jsonb; e jsonb; d jsonb; v_id bigint; v_act text; v_ids bigint[]; v_todos bigint[] := '{}'; v_asig bigint[] := '{}'; v_nuevas integer := 0; v_horas integer := 0; v_t text;
begin
  select * into t from public.nom_tarea_tipos where id = nullif(p->>'tipo_id', '')::bigint and localidad_id = p_loc; if t.id is null then raise exception 'Elige el tipo de actividad.'; end if;
  if not public.nom_asig_puede(t.organizacion_id, t.negocio) then raise exception 'No tienes permiso para asignar actividades en esta empresa.'; end if;
  if coalesce(jsonb_typeof(p->'lugares'), '') <> 'array' or jsonb_array_length(p->'lugares') = 0 then raise exception 'Marca al menos una nave o un invernadero.'; end if;
  if jsonb_array_length(p->'lugares') > 200 then raise exception 'Son demasiados lugares: marca hasta 200 a la vez.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('nom_asignaciones', p_loc));
  v_act := left(coalesce(nullif(btrim(p->>'actividad'), ''), t.nombre), 200);
  for l in select * from jsonb_array_elements(p->'lugares') loop
    select array_agg(distinct (y->>'id')::bigint) into v_ids from jsonb_array_elements(coalesce(l->'empleados', '[]'::jsonb)) y; if v_ids is null then raise exception 'Asigna al menos un empleado.'; end if;
    select * into a from public.nom_asignaciones where localidad_id = p_loc and estado = 'VIGENTE' and tipo_id = t.id and fecha = (p->>'fecha')::date and galpon_id is not distinct from nullif(l->>'galpon_id', '')::bigint and avi_lote_id is not distinct from nullif(l->>'avi_lote_id', '')::bigint
      and invernadero_id is not distinct from nullif(l->>'invernadero_id', '')::bigint and cul_lote_id is not distinct from nullif(l->>'cul_lote_id', '')::bigint and area_trabajo is not distinct from nullif(left(upper(btrim(l->>'area_trabajo')), 500), '') and actividad = v_act order by id limit 1;
    d := (p - 'lugares' - 'id') || jsonb_build_object('galpon_id', l->>'galpon_id', 'avi_lote_id', l->>'avi_lote_id', 'invernadero_id', l->>'invernadero_id', 'cul_lote_id', l->>'cul_lote_id', 'area_trabajo', l->>'area_trabajo');
    if a.id is null then v_nuevas := v_nuevas + 1; d := d || jsonb_build_object('empleados', to_jsonb(v_ids));
    else d := d || jsonb_build_object('id', a.id, 'hora_plan', coalesce(nullif(p->>'hora_plan', ''), a.hora_plan::text), 'instrucciones', coalesce(nullif(btrim(p->>'instrucciones'), ''), a.instrucciones), 'empleados', (select to_jsonb(array_agg(distinct q)) from (select empleado_id q from public.nom_asignacion_empleados where asignacion_id = a.id union select unnest(v_ids)) z)); end if;
    v_id := public.nom_asig_guardar(p_loc, d); if v_id = any (v_asig) then raise exception 'Hay un lugar repetido con la misma área.'; end if; v_asig := v_asig || v_id; v_todos := v_todos || v_ids;
    for e in select * from jsonb_array_elements(l->'empleados') loop
      select * into x from public.nom_asignacion_empleados where asignacion_id = v_id and empleado_id = (e->>'id')::bigint;
      if num_nonnulls(nullif(e->>'cantidad', ''), nullif(e->>'valor', '')) > 0 then
        if least(coalesce(nullif(e->>'cantidad', '')::numeric, 0), coalesce(nullif(e->>'valor', '')::numeric, 0)) < 0 then raise exception 'La cantidad y el valor no pueden ser negativos.'; end if;
        update public.nom_asignacion_empleados set cantidad = coalesce(nullif(e->>'cantidad', '')::numeric, cantidad), valor = coalesce(nullif(e->>'valor', '')::numeric, valor) where id = x.id;
      end if;
      if nullif(e->>'inicio', '') is not null then
        select trim(nombres || ' ' || coalesce(apellidos, '')) into v_t from public.nom_empleados where id = x.empleado_id;
        if x.estado <> 'ASIGNADA' then raise exception '% ya tiene horas en esta actividad: cámbialas en su ficha.', v_t; end if;
        begin perform public.nom_asig_horas(x.id, jsonb_build_object('accion', 'EDITAR', 'inicio', e->>'inicio', 'fin', e->>'fin', 'observacion', e->>'observacion')); exception when raise_exception then raise exception '%: %', v_t, sqlerrm; end; v_horas := v_horas + 1;
      elsif nullif(e->>'fin', '') is not null then raise exception 'Escribe la hora de inicio.';
      elsif nullif(btrim(e->>'observacion'), '') is not null then update public.nom_asignacion_empleados set observacion = left(btrim(e->>'observacion'), 500) where id = x.id; end if;
    end loop;
  end loop;
  return jsonb_build_object('asignaciones', cardinality(v_asig), 'nuevas', v_nuevas, 'empleados', (select count(distinct q) from unnest(v_todos) q), 'con_horas', v_horas, 'ids', to_jsonb(v_asig));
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

-- Corrige la cantidad y el valor desde la ficha de la asignación.
create or replace function public.nom_asig_monto(p_id bigint, p_cantidad numeric, p_valor numeric) returns void language plpgsql security definer set search_path to '' as $$
declare x public.nom_asignacion_empleados;
begin
  select * into x from public.nom_asignacion_empleados where id = p_id; perform public.nom_asig_int(x.asignacion_id);
  if least(coalesce(p_cantidad, 0), coalesce(p_valor, 0)) < 0 then raise exception 'La cantidad y el valor no pueden ser negativos.'; end if;
  update public.nom_asignacion_empleados set cantidad = p_cantidad, valor = p_valor where id = p_id;
end $$;
do $$ declare f text; begin
  foreach f in array array['nom_asig_guardar(bigint,jsonb)', 'nom_asig_planificar(bigint,jsonb)', 'nom_asig_kardex(bigint,date,date,text)', 'nom_asig_monto(bigint,numeric,numeric)'] loop
    execute format('revoke all on function public.%s from public, anon', f); execute format('grant execute on function public.%s to authenticated', f); end loop;
end $$;
notify pgrst, 'reload schema';
select 'Cantidad y valor por persona instalados.' as resultado;
