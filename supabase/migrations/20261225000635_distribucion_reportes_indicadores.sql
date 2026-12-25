-- 635 · Distribución y Rutas: reportes de indicadores en el menú (OTIF, utilización de flota y costo logístico), para asignarlos en los permisos.
-- Los reportes leen los datos que ya existen; este script no cambia ninguno. Se puede ejecutar de nuevo.
do $$
declare v_mod bigint; v_orden integer; x record;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'DYR' limit 1;
  if v_mod is null then return; end if;
  for x in select * from (values ('dr-rep-otif', 'Cumplimiento de entregas (OTIF)'), ('dr-rep-flota', 'Utilización de flota'), ('dr-rep-costos', 'Costo logístico')) o(clave, nombre) loop
    if not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = x.clave) then
      select coalesce(max(orden), 0) + 1 into v_orden from public.opciones_sistema;
      insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, 'reportes', 'Reportes', x.clave, x.nombre, v_orden);
    end if;
  end loop;
  update public.opciones_sistema set nombre = 'Devoluciones y causa raíz' where modulo_id = v_mod and clave = 'dr-rep-devoluciones' and nombre = 'Devoluciones y no entregas';
end $$;
select clave, nombre, grupo, subgrupo from public.opciones_sistema where clave in ('dr-rep-otif', 'dr-rep-flota', 'dr-rep-costos', 'dr-rep-devoluciones') order by clave;
