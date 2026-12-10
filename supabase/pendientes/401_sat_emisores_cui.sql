-- Integraciones SAT · Datos del emisor: CUI (DPI) del propietario cuando la empresa es una persona individual.
-- Las facturas de compra que llegan a nombre de ese DPI (y no del NIT) se reconocen como de la empresa al cargar
-- el archivo de la SAT o los XML FEL. Solo agrega la columna; no cambia datos. Se puede ejecutar más de una vez.

alter table public.sat_emisores add column if not exists cui text;

comment on column public.sat_emisores.cui is 'CUI (DPI) de 13 dígitos del propietario (persona individual); las facturas recibidas a su nombre se aceptan como de la empresa.';

notify pgrst, 'reload schema';
select 'CUI en Datos del emisor aplicado' as resultado;
