-- 739 · Cultivo de Tomate: opciones del centro de reportes.
-- Se puede ejecutar las veces que haga falta. No borra ni cambia datos.
insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select m.id, 'reportes', 'Reportes', x.c, x.n, (select coalesce(max(orden), 0) from public.opciones_sistema) + x.o
from public.modulos_sistema m, (values
  ('cul-rep-costos', 'Costos y finanzas', 1),
  ('cul-rep-materiales', 'Materiales e insumos', 2),
  ('cul-rep-procesos', 'Producción y procesos', 3),
  ('cul-rep-invernaderos', 'Invernaderos, plantas y clima', 4),
  ('cul-rep-cosecha', 'Cosecha, fruta y ventas', 5),
  ('cul-rep-calidad', 'Controles y calidad', 6)) as x(c, n, o)
where m.siglas = 'CUL' and not exists (select 1 from public.opciones_sistema y where y.modulo_id = m.id and y.clave = x.c);

update public.opciones_sistema y set nombre = 'Centro de reportes'
from public.modulos_sistema m where m.id = y.modulo_id and m.siglas = 'CUL' and y.clave = 'cul-reportes' and y.nombre is distinct from 'Centro de reportes';

notify pgrst, 'reload schema';

select y.clave, y.nombre from public.opciones_sistema y join public.modulos_sistema m on m.id = y.modulo_id where m.siglas = 'CUL' and y.grupo = 'reportes' order by y.orden;
