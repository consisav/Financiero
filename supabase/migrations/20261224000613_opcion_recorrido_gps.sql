-- 613 · Distribución y Rutas: opción «Recorrido GPS por rutero» en la lista de opciones del sistema (roles y accesos).
-- Se puede ejecutar más de una vez.
do $$
declare v_mod bigint; v_orden integer;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'DYR' limit 1;
  if v_mod is null or exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = 'dr-rep-gps') then return; end if;
  select coalesce(max(orden), 0) + 1 into v_orden from public.opciones_sistema;
  insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, 'reportes', 'Reportes', 'dr-rep-gps', 'Recorrido GPS por rutero', v_orden);
end $$;
select clave, nombre from public.opciones_sistema where clave = 'dr-rep-gps';
