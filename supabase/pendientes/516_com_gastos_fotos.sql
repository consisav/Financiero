-- 516 · Importaciones: la factura de un gasto también puede ser una foto (JPG, PNG o WEBP).
-- La pestaña Gastos de la póliza interpreta facturas en PDF o en foto; el archivo se guarda con el gasto
-- en el bucket privado de comercio exterior. Solo amplía los tipos de archivo: se puede ejecutar más de una vez.
update storage.buckets
   set allowed_mime_types = array['application/pdf', 'text/xml', 'application/xml', 'image/jpeg', 'image/png', 'image/webp']
 where id = 'comercio-exterior';
select 'Importaciones · fotos de facturas de gastos aplicado' as resultado;
