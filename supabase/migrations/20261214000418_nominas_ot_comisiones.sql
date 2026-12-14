-- Nóminas › Departamento técnico › Comisiones por órdenes de trabajo.
-- Guarda en cada orden el % de comisión, su valor (calculado con el % sobre el total de la orden, corregible) y si
-- se marca para pagar. Requiere el script 409 (órdenes de trabajo). Se puede ejecutar más de una vez.

alter table public.nom_ordenes_trabajo
  add column if not exists comision_pct numeric(6, 2),
  add column if not exists comision_valor numeric(14, 2),
  add column if not exists comision_pagar boolean not null default false;

comment on column public.nom_ordenes_trabajo.comision_pct is 'Porcentaje de comisión de la orden (sobre el total de la orden).';
comment on column public.nom_ordenes_trabajo.comision_valor is 'Valor de la comisión de la orden (el % sobre el total, o el que se escribió).';
comment on column public.nom_ordenes_trabajo.comision_pagar is 'La comisión de la orden está marcada para pagar.';

notify pgrst, 'reload schema';
select 'órdenes de trabajo · comisiones aplicado' as resultado;
