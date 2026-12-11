-- 411 · Nóminas › Procesos: registra en el menú de roles (opciones_sistema) las pantallas nuevas
--   Liquidación Bono 14, Liquidación Aguinaldo y Cambio de estado a empleados (y Órdenes de trabajo del script 408).
--   Copia los permisos que cada rol ya tiene sobre «Planillas». Las liquidaciones usan las tablas de planillas existentes:
--   no crea tablas. Se puede ejecutar más de una vez.
do $$
declare v_mod bigint; v_ref bigint; v_id bigint; v_orden integer; o record;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'NOM' order by codigo limit 1;
  if v_mod is null then raise notice 'No existe el módulo NOM: se omite el menú.'; return; end if;
  select id into v_ref from public.opciones_sistema where modulo_id = v_mod and clave = 'nom-planilla' order by id limit 1;
  if v_ref is null then select id into v_ref from public.opciones_sistema where modulo_id = v_mod and clave = 'nom-empleados' order by id limit 1; end if;
  select coalesce(max(orden), 0) into v_orden from public.opciones_sistema;
  for o in select * from (values
    (1, 'procesos', 'Planillas', 'nom-liq-bono14', 'Liquidación Bono 14'),
    (2, 'procesos', 'Planillas', 'nom-liq-aguinaldo', 'Liquidación Aguinaldo'),
    (3, 'procesos', 'Planillas', 'nom-cambio-estado', 'Cambio de estado a empleados'),
    (4, 'registros', 'Departamento técnico', 'nom-ordenes-trabajo', 'Órdenes de trabajo')) as x(n, grupo, subgrupo, clave, nombre) loop
    select id into v_id from public.opciones_sistema where modulo_id = v_mod and clave = o.clave;
    if v_id is null then insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, o.grupo, o.subgrupo, o.clave, o.nombre, v_orden + o.n) returning id into v_id;
    else update public.opciones_sistema set grupo = o.grupo, subgrupo = o.subgrupo, nombre = o.nombre, activo = true where id = v_id; end if;
    if v_ref is not null then
      insert into public.rol_accesos (rol_id, opcion_id, ver, crear, modificar, anular, imprimir)
      select a.rol_id, v_id, a.ver, a.crear, a.modificar, a.anular, a.imprimir from public.rol_accesos a where a.opcion_id = v_ref on conflict do nothing;
    end if;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
select clave, nombre, grupo, subgrupo from public.opciones_sistema where clave in ('nom-liq-bono14', 'nom-liq-aguinaldo', 'nom-cambio-estado', 'nom-ordenes-trabajo') order by orden;
