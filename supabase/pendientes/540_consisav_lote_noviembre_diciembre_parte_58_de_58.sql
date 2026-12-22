-- Script 540 · parte 58 de 58: proceso de resumen (sin datos: se sube al repositorio). Ejecutar después de las partes de datos (2 a 53).
-- Se puede ejecutar de nuevo: lo que ya existe se actualiza.
-- Resumen del lote y borrado de las tablas de carga.
insert into public.mig540_resultado
select 90, 'org ' || o.codigo, 'TOTAL compras migradas de Consisav en la organización', count(*)
from public.compras c join public.organizaciones o on o.id = c.organizacion_id
where c.origen_anterior = 'VARIAS' and o.codigo::text in (select distinct org from public.mig540_emp) group by o.codigo;
create temp table t540_res on commit drop as select * from public.mig540_resultado where cantidad > 0 or n in (4, 30, 44, 56, 60);
drop table if exists public.mig540_proveedores;
drop table if exists public.mig540_compras;
drop table if exists public.mig540_detalle;
drop table if exists public.mig540_ventas;
drop table if exists public.mig540_ventas_docs;
drop table if exists public.mig540_polizas;
drop table if exists public.mig540_polizas_lineas;
drop table if exists public.mig540_archivos;
drop table if exists public.mig540_sat_lineas;
drop table if exists public.mig540_emp;
drop table if exists public.mig540_resultado;
select n, organizacion, que, cantidad from t540_res order by n, organizacion, que;
