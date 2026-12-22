-- Script 540 · parte 55 de 58: proceso de ventas (sin datos: se sube al repositorio). Ejecutar después de la parte 54.
-- Libro de ventas del sistema anterior (reglas del script 329): resúmenes diarios y sus documentos. Se agregan o actualizan.
set lock_timeout = '20s';
with x as (
  insert into public.ventas_libro_anteriores (organizacion_id, localidad_id, fecha, serie, tipo_docto, tipo_documento_anterior, tipo_docto2_anterior, documento_inicial, documento_final,
    total_documentos, servicios, productos, exentos, exportaciones, neto, iva, total, cuadrado, estado, valor_retencion, transaccion_anterior, transaccion_id, proveedor_anterior,
    proveedor_id, nombre_proveedor_anterior, nit, sucursal, poliza_anio, poliza_mes, poliza_numero, archivo_anterior, migrada_sat, fecha_anterior)
  select e.org_id, e.loc_id, m.fecha::date, coalesce(nullif(trim(m.serie), ''), ''), coalesce(nullif(trim(m.tipo_docto), '')::int, 0), nullif(trim(m.tipo_documento), '')::int,
    nullif(trim(m.tipo_docto2), ''), nullif(trim(m.docto_inicial), ''), nullif(trim(m.docto_final), ''), nullif(trim(m.total_doctos), '')::int,
    nullif(trim(m.servicios), '')::numeric, nullif(trim(m.productos), '')::numeric, nullif(trim(m.exentos), '')::numeric, nullif(trim(m.exportaciones), '')::numeric,
    nullif(trim(m.neto), '')::numeric, nullif(trim(m.iva), '')::numeric, nullif(trim(m.total), '')::numeric, nullif(trim(m.cuadrado), '') = 'S', nullif(trim(m.estado), ''),
    nullif(trim(m.valor_retencion), '')::numeric, nullif(trim(m.tipo_transaccion), '')::int,
    (select x.id from public.transacciones_contables x where x.localidad_id = e.loc_id and x.numero = nullif(trim(m.tipo_transaccion), '')::int), nullif(trim(m.proveedor), '')::int,
    (select p.id from public.proveedores p where p.localidad_id = e.loc_id and p.codigo = case when nullif(trim(m.proveedor), '')::int = 0 then 999999 else nullif(trim(m.proveedor), '')::int end),
    nullif(trim(m.nombre_proveedor), ''), nullif(trim(m.nit), ''), nullif(trim(m.sucursal), ''), nullif(trim(m.anio_poliza), '')::int, nullif(trim(m.mes_poliza), '')::int,
    nullif(trim(m.poliza), '')::int, nullif(trim(m.archivo), '')::int, nullif(trim(m.migrada_sat), '') = 'S', coalesce(nullif(trim(m.fecha_ant), ''), '')
  from public.mig540_ventas m join public.mig540_emp e on e.org = m.org and e.loc = m.loc
  on conflict (localidad_id, fecha, serie, tipo_docto, fecha_anterior) do update set tipo_documento_anterior = excluded.tipo_documento_anterior, tipo_docto2_anterior = excluded.tipo_docto2_anterior,
    documento_inicial = excluded.documento_inicial, documento_final = excluded.documento_final, total_documentos = excluded.total_documentos, servicios = excluded.servicios,
    productos = excluded.productos, exentos = excluded.exentos, exportaciones = excluded.exportaciones, neto = excluded.neto, iva = excluded.iva, total = excluded.total,
    cuadrado = excluded.cuadrado, estado = excluded.estado, valor_retencion = excluded.valor_retencion, transaccion_anterior = excluded.transaccion_anterior,
    transaccion_id = excluded.transaccion_id, proveedor_anterior = excluded.proveedor_anterior, proveedor_id = excluded.proveedor_id,
    nombre_proveedor_anterior = excluded.nombre_proveedor_anterior, nit = excluded.nit, sucursal = excluded.sucursal, poliza_anio = excluded.poliza_anio,
    poliza_mes = excluded.poliza_mes, poliza_numero = excluded.poliza_numero, archivo_anterior = excluded.archivo_anterior, migrada_sat = excluded.migrada_sat
  returning organizacion_id, (xmax = 0) as nuevo)
insert into public.mig540_resultado
select 30, 'org ' || o.codigo, 'Libro de ventas: resúmenes diarios nuevos', count(*) filter (where nuevo) from x join public.organizaciones o on o.id = x.organizacion_id group by o.codigo
union all
select 31, 'org ' || o.codigo, 'Libro de ventas: resúmenes diarios que ya estaban (actualizados)', count(*) filter (where not nuevo) from x join public.organizaciones o on o.id = x.organizacion_id group by o.codigo;

with x as (
  insert into public.ventas_libro_documentos_anteriores (venta_id, documento, servicios, productos, exentos, exportaciones, serie_electronica, iva, fuera_de_rango)
  select v.id, coalesce(nullif(trim(m.documento), ''), 'S/N'), nullif(trim(m.servicios), '')::numeric, nullif(trim(m.productos), '')::numeric, nullif(trim(m.exentos), '')::numeric,
    nullif(trim(m.exportaciones), '')::numeric, nullif(trim(m.serie_electronica), ''), nullif(trim(m.iva), '')::numeric, coalesce(nullif(trim(m.fuera_rango), ''), '') = 'S'
  from public.mig540_ventas_docs m join public.mig540_emp e on e.org = m.org and e.loc = m.loc
  join public.ventas_libro_anteriores v on v.localidad_id = e.loc_id and v.fecha = m.fecha::date and v.serie = coalesce(nullif(trim(m.serie), ''), '')
    and v.tipo_docto = coalesce(nullif(trim(m.tipo_docto), '')::int, 0) and v.fecha_anterior = coalesce(nullif(trim(m.fecha_ant), ''), '')
  on conflict (venta_id, documento) do update set servicios = excluded.servicios, productos = excluded.productos, exentos = excluded.exentos, exportaciones = excluded.exportaciones,
    serie_electronica = excluded.serie_electronica, iva = excluded.iva, fuera_de_rango = excluded.fuera_de_rango
  returning venta_id, (xmax = 0) as nuevo)
insert into public.mig540_resultado
select 32, 'org ' || o.codigo, 'Libro de ventas: documentos nuevos', count(*) filter (where nuevo)
from x join public.ventas_libro_anteriores v on v.id = x.venta_id join public.organizaciones o on o.id = v.organizacion_id group by o.codigo
union all
select 33, 'org ' || o.codigo, 'Libro de ventas: documentos que ya estaban (actualizados)', count(*) filter (where not nuevo)
from x join public.ventas_libro_anteriores v on v.id = x.venta_id join public.organizaciones o on o.id = v.organizacion_id group by o.codigo;
