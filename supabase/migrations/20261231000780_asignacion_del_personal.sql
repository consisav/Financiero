-- 780. «Asignación del personal»: en Avícola y en Cultivo, el kardex de actividades (779) queda debajo de «Planificación de producción y venta».
-- Se puede ejecutar varias veces. Necesita el 779. Solo cambia el nombre y el lugar de la opción; conserva los permisos ya marcados.
do $$
declare r record; v public.opciones_sistema;
begin
  for r in select * from (values ('avi-kardex-actividades', 'avi-planificacion'), ('cul-kardex-actividades', 'cul-planificacion')) as x(clave, tras) loop
    select * into v from public.opciones_sistema where clave = r.tras limit 1; if v.id is null then continue; end if;
    if exists (select 1 from public.opciones_sistema where clave = r.clave and nombre in ('Asignación del personal', 'Asignación de personal por actividad') and grupo = v.grupo and subgrupo is not distinct from v.subgrupo) then continue; end if;
    update public.opciones_sistema set orden = orden + 1 where orden > v.orden;
    update public.opciones_sistema set nombre = 'Asignación del personal', modulo_id = v.modulo_id, grupo = v.grupo, subgrupo = v.subgrupo, orden = v.orden + 1 where clave = r.clave;
  end loop;
end $$;
notify pgrst, 'reload schema';
select string_agg(clave || ' → ' || subgrupo || ' / ' || nombre, '; ' order by clave) as resultado from public.opciones_sistema where clave in ('avi-kardex-actividades', 'cul-kardex-actividades');
