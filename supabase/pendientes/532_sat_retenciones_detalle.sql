-- Script 532 · Retenciones del período: detalle de cada constancia leída de PDF (por ejemplo, las liquidaciones de tarjeta
-- de una constancia de RetenIVA: serie, número, fecha, tarifa, importe y retención de cada una).
alter table public.sat_retenciones_cargadas add column if not exists detalle jsonb;
comment on column public.sat_retenciones_cargadas.detalle is 'Detalle de la constancia: [{serie, numero, fecha, porcentaje, base, monto}]';
select 'Script 532 aplicado: sat_retenciones_cargadas.detalle' as resultado;
