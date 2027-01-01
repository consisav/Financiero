-- 791 · El módulo de almacenes pasa a llamarse «Gestión de Almacenes y Logística». Solo cambia el nombre. Se puede ejecutar de nuevo.
update public.modulos_sistema set descripcion = 'GESTIÓN DE ALMACENES Y LOGÍSTICA' where siglas = 'ALM';
notify pgrst, 'reload schema';
