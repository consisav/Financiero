-- 514 · Importaciones: gastos locales con su factura (XML FEL y PDF).
-- La pestaña Gastos de la póliza lee las facturas FEL de los gastos en el país (agente aduanal, almacenaje,
-- transporte…) y las registra en lote. Cada gasto guarda los datos de la factura, sus artículos y los archivos.
-- Solo agrega columnas e índices: se puede ejecutar más de una vez sin riesgo.
alter table public.com_gastos add column if not exists nit text;
alter table public.com_gastos add column if not exists autorizacion text;
alter table public.com_gastos add column if not exists serie text;
alter table public.com_gastos add column if not exists numero_factura text;
alter table public.com_gastos add column if not exists moneda text not null default 'GTQ';
alter table public.com_gastos add column if not exists total_factura numeric(14, 2);
alter table public.com_gastos add column if not exists origen text not null default 'MANUAL';
alter table public.com_gastos add column if not exists extras jsonb not null default '{}'::jsonb;
alter table public.com_gastos add column if not exists xml_ruta text;
alter table public.com_gastos add column if not exists xml_nombre text;
alter table public.com_gastos add column if not exists pdf_ruta text;
alter table public.com_gastos add column if not exists pdf_nombre text;
alter table public.com_gastos add column if not exists registrado_por text;
alter table public.com_gastos add column if not exists registrado_en timestamptz not null default now();
comment on column public.com_gastos.autorizacion is 'Número de autorización FEL de la factura del gasto (una factura solo se registra una vez).';
comment on column public.com_gastos.extras is 'Datos de la factura: artículos (productos), establecimiento, certificador.';
comment on column public.com_gastos.origen is 'MANUAL, XML (archivo FEL) o SAT (compras descargadas de la SAT).';

-- Una factura de gasto solo se registra una vez (en cualquier póliza).
create unique index if not exists com_gastos_autorizacion_uq on public.com_gastos (upper(autorizacion)) where autorizacion is not null;

-- El bucket privado de comercio exterior acepta también el XML de la factura.
update storage.buckets set allowed_mime_types = array['application/pdf', 'text/xml', 'application/xml', 'image/jpeg', 'image/png', 'image/webp']
 where id = 'comercio-exterior';

notify pgrst, 'reload schema';
select 'Importaciones · gastos locales con factura (XML FEL y PDF) aplicado' as resultado;
