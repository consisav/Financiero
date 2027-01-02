-- 807 · La opción «Asignación de personal por actividad» se llama «Asignación por actividad» (Cultivos y Avícola). Repetible.
update public.opciones_sistema set nombre = 'Asignación por actividad' where clave in ('cul-kardex-actividades', 'avi-kardex-actividades') and nombre <> 'Asignación por actividad';
notify pgrst, 'reload schema';
