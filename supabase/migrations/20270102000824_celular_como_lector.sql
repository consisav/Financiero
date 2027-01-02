-- 824 · Inventarios › Procesos › Celular como lector (pantalla en el catálogo de opciones, para Roles módulos).
-- La pantalla solo aparece en la empresa 1-01: lo controla el menú (soloEmpresa). No crea tablas ni cambia el inventario.
-- Se puede repetir: si la opción ya existe, no hace nada.
insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select 3, 'procesos', 'Procesos de inventario', 'lector-celular', 'Celular como lector', 89
where exists (select 1 from public.modulos_sistema where id = 3) and not exists (select 1 from public.opciones_sistema s where s.modulo_id = 3 and s.clave = 'lector-celular');
notify pgrst, 'reload schema';
