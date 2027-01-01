-- 791 · El módulo de almacenes pasa a llamarse «Almacenes y Logística». Solo cambia el nombre. Se puede ejecutar de nuevo.
update public.modulos_sistema set descripcion = 'ALMACENES Y LOGÍSTICA' where siglas = 'ALM';
notify pgrst, 'reload schema';
