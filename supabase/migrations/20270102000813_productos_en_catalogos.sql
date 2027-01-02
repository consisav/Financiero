-- Administración de Cultivos, Administración Avícola y Administración de Concentrados: la definición de sus productos se abre también desde sus propios Catálogos.
-- Registra las tres opciones para los permisos por rol. Los productos son los mismos de Inventarios › Catálogos: no se duplica ni se mueve ningún dato.
-- Se puede repetir.
insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select o.modulo_id, 'catalogos', case v.clave when 'con-productos' then 'Producto' else 'Productos' end, v.clave, v.nombre, o.orden
from (values ('cul-fincas', 'cul-productos', 'Productos de cultivo'), ('avi-galpones', 'avi-productos', 'Productos avícolas'), ('con-especies', 'con-productos', 'Productos de concentrados')) v(junto, clave, nombre)
join public.opciones_sistema o on o.clave = v.junto
where not exists (select 1 from public.opciones_sistema x where x.modulo_id = o.modulo_id and x.clave = v.clave);
notify pgrst, 'reload schema';
