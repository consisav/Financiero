-- 782. Avícola y Cultivo: «Asignación del personal» pasa a llamarse «Asignación de personal por actividad» y se agrega la misma asignación
-- con el orden invertido: «Asignación por nave» y «Asignación por invernadero» (primero el lugar con sus áreas, después la actividad y el personal).
-- Se puede ejecutar varias veces. Necesita el 780. Quien ya tenía permiso en la primera opción lo recibe también en la nueva.
do $$
declare r record; v public.opciones_sistema; v_id bigint;
begin
  for r in select * from (values ('avi-kardex-actividades', 'avi-asignacion-nave', 'Asignación por nave'), ('cul-kardex-actividades', 'cul-asignacion-invernadero', 'Asignación por invernadero')) as x(base, clave, nombre) loop
    update public.opciones_sistema set nombre = 'Asignación de personal por actividad' where clave = r.base and nombre <> 'Asignación de personal por actividad';
    if exists (select 1 from public.opciones_sistema where clave = r.clave) then continue; end if;
    select * into v from public.opciones_sistema where clave = r.base limit 1; if v.id is null then continue; end if;
    update public.opciones_sistema set orden = orden + 1 where orden > v.orden;
    insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v.modulo_id, v.grupo, v.subgrupo, r.clave, r.nombre, v.orden + 1) returning id into v_id;
    insert into public.rol_accesos (rol_id, opcion_id, ver, crear, modificar, anular, imprimir) select a.rol_id, v_id, a.ver, a.crear, a.modificar, a.anular, a.imprimir from public.rol_accesos a where a.opcion_id = v.id
      on conflict (rol_id, opcion_id) do update set ver = excluded.ver, crear = excluded.crear, modificar = excluded.modificar, anular = excluded.anular, imprimir = excluded.imprimir;
    insert into public.usuario_accesos (rol_usuario_id, opcion_id, ver, crear, modificar, anular, imprimir) select a.rol_usuario_id, v_id, a.ver, a.crear, a.modificar, a.anular, a.imprimir from public.usuario_accesos a where a.opcion_id = v.id
      on conflict (rol_usuario_id, opcion_id) do update set ver = excluded.ver, crear = excluded.crear, modificar = excluded.modificar, anular = excluded.anular, imprimir = excluded.imprimir;
  end loop;
end $$;
notify pgrst, 'reload schema';
select string_agg(clave || ' → ' || nombre, '; ' order by orden) as resultado from public.opciones_sistema where clave in ('avi-kardex-actividades', 'avi-asignacion-nave', 'cul-kardex-actividades', 'cul-asignacion-invernadero');
