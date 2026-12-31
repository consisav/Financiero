-- 781. Asignación del personal en bloque: un tipo de actividad y una fecha para varias naves o invernaderos, lotes y áreas, con varias personas.
-- Se puede ejecutar varias veces. Necesita el 779. No cambia nada existente: solo agrega un proceso que usa los del 779.
--   p = { tipo_id, fecha, hora_plan, actividad, instrucciones, lugares: [ { galpon_id, avi_lote_id, invernadero_id, cul_lote_id, area_trabajo, empleados: [ { id, cantidad, valor, inicio, fin, observacion } ] } ] }
-- Si ya había una asignación igual (tipo, fecha, lugar, lote, área y actividad), agrega ahí a las personas. Se guarda todo o nada.
alter table public.nom_asignacion_empleados add column if not exists cantidad numeric(14, 3) check (cantidad >= 0), add column if not exists valor numeric(14, 2) check (valor >= 0);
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
revoke all on function public.nom_asig_planificar(bigint, jsonb) from public, anon;
grant execute on function public.nom_asig_planificar(bigint, jsonb) to authenticated;
notify pgrst, 'reload schema';
select 'Asignación del personal en bloque instalada.' as resultado;
