-- 412 · Nóminas › Procesos › Liquidación de vacaciones (416 del sistema anterior).
--   Amplía nom_vacaciones (el goce de vacaciones) con el cálculo del pago: promedio de salarios ordinario,
--   extraordinario y bonificación, días pagados, salario diario, pago, IGSS, anticipo, préstamos, otras
--   deducciones, líquido, estado, fecha de pago y cheque. Los goces ya registrados quedan como REGISTRADA.
--   No borra datos. Se puede ejecutar más de una vez.
alter table public.nom_vacaciones
  add column if not exists fecha_retorno date,
  add column if not exists anio_vacacional text,
  add column if not exists descripcion text,
  add column if not exists descripcion_dias text,
  add column if not exists base_promedio text not null default 'TRIMESTRE',
  add column if not exists salario_base numeric(14, 2) not null default 0,
  add column if not exists promedio_ordinario numeric(14, 2) not null default 0,
  add column if not exists promedio_extra numeric(14, 2) not null default 0,
  add column if not exists promedio_bonificacion numeric(14, 2) not null default 0,
  add column if not exists dias_pagados numeric(8, 2) not null default 0,
  add column if not exists pago_ordinario numeric(14, 2) not null default 0,
  add column if not exists pago_extra numeric(14, 2) not null default 0,
  add column if not exists pago_bonificacion numeric(14, 2) not null default 0,
  add column if not exists igss numeric(14, 2) not null default 0,
  add column if not exists igss_anticipo numeric(14, 2) not null default 0,
  add column if not exists prestamos numeric(14, 2) not null default 0,
  add column if not exists otras_deducciones numeric(14, 2) not null default 0,
  add column if not exists liquido numeric(14, 2) not null default 0,
  add column if not exists estado text not null default 'REGISTRADA',
  add column if not exists fecha_pago date,
  add column if not exists cheque text,
  add column if not exists detalle jsonb,
  add column if not exists calculado_por text,
  add column if not exists pagado_por text,
  add column if not exists motivo_anulacion text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'nom_vacaciones_estado_chk') then
    alter table public.nom_vacaciones add constraint nom_vacaciones_estado_chk check (estado in ('REGISTRADA', 'CALCULADA', 'PAGADA', 'ANULADA'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'nom_vacaciones_base_chk') then
    alter table public.nom_vacaciones add constraint nom_vacaciones_base_chk check (base_promedio in ('TRIMESTRE', 'ANIO'));
  end if;
end $$;

-- Registro en el menú de roles (permisos iguales a «Planillas»): Liquidación de vacaciones y Liquidación por persona.
do $$
declare v_mod bigint; v_ref bigint; v_id bigint; v_orden integer; o record;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'NOM' order by codigo limit 1;
  if v_mod is null then raise notice 'No existe el módulo NOM: se omite el menú.'; return; end if;
  select id into v_ref from public.opciones_sistema where modulo_id = v_mod and clave = 'nom-planilla' order by id limit 1;
  if v_ref is null then select id into v_ref from public.opciones_sistema where modulo_id = v_mod and clave = 'nom-empleados' order by id limit 1; end if;
  select coalesce(max(orden), 0) into v_orden from public.opciones_sistema;
  for o in select * from (values
    (1, 'procesos', 'Planillas', 'nom-liq-vacaciones', 'Liquidación de vacaciones'),
    (2, 'procesos', 'Planillas', 'nom-liq-persona', 'Liquidación por persona')) as x(n, grupo, subgrupo, clave, nombre) loop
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
select estado, count(*) as registros from public.nom_vacaciones group by estado order by estado;
