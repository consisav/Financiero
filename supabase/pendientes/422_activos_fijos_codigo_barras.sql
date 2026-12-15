-- Activos fijos · código de barras del activo.
-- Guarda en la ficha el código de una etiqueta que el activo ya traiga (de otro sistema o del fabricante). El lector
-- de la pantalla Altas de activos busca por este código, por el código del activo (el que imprime la etiqueta), la
-- serie o la placa. No se repite dentro de la misma empresa.
-- Requiere el script 399 (activos fijos). Se puede ejecutar más de una vez.

alter table public.af_activos add column if not exists codigo_barras text;
comment on column public.af_activos.codigo_barras is 'Código de barras de una etiqueta existente; si está vacío, la etiqueta usa el código del activo.';
create unique index if not exists af_activos_codigo_barras_uk on public.af_activos (localidad_id, upper(codigo_barras)) where codigo_barras is not null;

notify pgrst, 'reload schema';
select 'activos fijos · código de barras aplicado' as resultado;
