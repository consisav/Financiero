-- Retira de la empresa 1-01 las tareas de ejemplo de Cultivo y Avícola, con sus registros.
-- Para que borre, cambia 'NO' por 'SI'. Las tareas reales se conservan.
do $$
declare confirmar text := 'NO'; ts bigint[];
begin
  if upper(confirmar) <> 'SI' then raise notice 'No se borró nada: cambia NO por SI para confirmar.'; return; end if;
  select array_agg(id) into ts from public.nom_tareas where localidad_id = 1 and descripcion like 'EJEMPLO · %';
  delete from public.nom_tarea_registros where tarea_id = any (ts);
  delete from public.nom_tareas where id = any (ts);
  raise notice 'Tareas retiradas: %', coalesce(cardinality(ts), 0);
end $$;
