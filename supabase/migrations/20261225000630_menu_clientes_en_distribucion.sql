-- 630 · Distribución y Rutas: opción «Clientes» en Catálogos, para asignarla en los permisos. Se puede ejecutar de nuevo.
--   La pantalla muestra los clientes con «Aplica Ruta» marcado (script 628).
do $$
declare v_mod bigint; v_orden integer;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'DYR' limit 1;
  if v_mod is null or exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = 'dr-clientes') then return; end if;
  select coalesce(max(orden), 0) + 1 into v_orden from public.opciones_sistema;
  insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, 'catalogos', 'Distribución', 'dr-clientes', 'Clientes', v_orden);
end $$;
select clave, nombre, grupo, subgrupo from public.opciones_sistema where clave = 'dr-clientes';
