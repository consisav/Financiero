-- Cultivo de Tomate: opción «Cálculo de costos» en Procesos. Solo la registra en el menú; el cálculo se hace con los costos que ya existen.
insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select m.id, 'procesos', 'Costos', 'cul-calculo', 'Cálculo de costos', (select coalesce(max(orden), 0) + 1 from public.opciones_sistema) from public.modulos_sistema m
where m.siglas = 'CUL' and not exists (select 1 from public.opciones_sistema y where y.modulo_id = m.id and y.clave = 'cul-calculo');

notify pgrst, 'reload schema';
select 'Cálculo de costos agregado a los procesos del cultivo.' resultado;
