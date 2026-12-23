-- 581 · Contabilidad › Objetos contables › Transacciones: número de sucursal a la que aplica la transacción
-- (1, 2, 3…, como en el sistema anterior). Vacío = no aplica a una sucursal en particular.
-- Se puede ejecutar más de una vez; si ya se ejecutó la versión anterior (sucursal_id ligada a localidades), la quita.

drop trigger if exists transacciones_contables_sucursal on public.transacciones_contables;
drop function if exists public.validar_sucursal_transaccion();
drop index if exists public.transacciones_contables_sucursal;
alter table public.transacciones_contables drop column if exists sucursal_id;

alter table public.transacciones_contables add column if not exists sucursal integer;
alter table public.transacciones_contables drop constraint if exists transacciones_contables_sucursal_positiva;
alter table public.transacciones_contables add constraint transacciones_contables_sucursal_positiva check (sucursal is null or sucursal > 0);
comment on column public.transacciones_contables.sucursal is 'Número de sucursal a la que aplica la transacción (1, 2, 3…); vacío = ninguna en particular (script 581).';

notify pgrst, 'reload schema';
select 'Sucursal de las transacciones (581) aplicada' as resultado;
