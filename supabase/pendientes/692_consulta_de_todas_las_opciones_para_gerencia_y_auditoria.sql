-- 692 · Administrador del Sistema, Gerente, Sub Gerente y Auditor: consulta de todas las opciones de Roles módulos.
--   Ver e imprimir: no crea, modifica ni anula. Se puede repetir: un permiso que ya exista no se cambia.
insert into public.rol_accesos (rol_id, opcion_id, ver, crear, modificar, anular, imprimir)
select r.id, o.id, true, false, false, false, true
from public.roles_funcionales r cross join public.opciones_sistema o
where r.codigo in (2, 4, 5, 6)
on conflict (rol_id, opcion_id) do nothing;

select 'Script 692 aplicado: ' || string_agg(x.nombre || ' ' || x.n, ', ' order by x.nombre) as resultado
from (select r.nombre, count(*) n from public.rol_accesos a join public.roles_funcionales r on r.id = a.rol_id where r.codigo in (2, 4, 5, 6) and a.ver group by 1) x;
