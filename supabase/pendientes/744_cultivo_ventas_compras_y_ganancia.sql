-- Cultivo de Tomate: Cálculo de ventas, Compras contra ventas y Ganancia neta. Las pantallas calculan con los registros que ya existen;
-- aquí solo se guardan las tasas de la ganancia (ISR, comisión y gastos) y se agregan las opciones al menú. Se puede repetir.
alter table public.cul_parametros add column if not exists ganancia jsonb not null default '{}'::jsonb;

insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select m.id, 'procesos', 'Costos y ganancia', x.clave, x.nombre, (select coalesce(max(orden), 0) from public.opciones_sistema) + x.n
from public.modulos_sistema m, (values (1, 'cul-calculo-ventas', 'Cálculo de ventas'), (2, 'cul-compras-ventas', 'Compras contra ventas'), (3, 'cul-ganancia', 'Ganancia neta del cultivo')) x (n, clave, nombre)
where m.siglas = 'CUL' and not exists (select 1 from public.opciones_sistema y where y.modulo_id = m.id and y.clave = x.clave);
update public.opciones_sistema set subgrupo = 'Costos y ganancia' where clave = 'cul-calculo' and subgrupo <> 'Costos y ganancia';

notify pgrst, 'reload schema';
select 'Cálculo de ventas, Compras contra ventas y Ganancia neta agregados al cultivo.' resultado;
