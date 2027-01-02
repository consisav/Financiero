-- 809 · Submenú «Asignación de Actividades» dentro de Planificación, en Cultivos, Avícola y Concentrados: Tipo de Actividad, Invernaderos, Galpones o Líneas, y Personal Específico.
--   Solo acomoda las opciones en el catálogo que usan los permisos por rol; no cambia ningún permiso. Repetible.
update public.opciones_sistema set subgrupo = 'Planificación · Asignación de Actividades'
 where clave in ('cul-kardex-actividades', 'cul-asignacion-invernadero', 'cul-asignacion-persona', 'avi-kardex-actividades', 'avi-asignacion-nave', 'avi-asignacion-persona', 'con-kardex-actividades', 'con-asignacion-linea', 'con-asignacion-persona')
   and subgrupo is distinct from 'Planificación · Asignación de Actividades';
notify pgrst, 'reload schema';
