-- Script 540 · parte 55 de 58: proceso de ventas (sin datos: se sube al repositorio). Ejecutar después de las partes de datos (2 a 53).
-- Se puede ejecutar de nuevo: lo que ya existe se actualiza.
create table if not exists public.mig540_proveedores (fila int, proveedor text, nombre text, nit text, telefonos text, contacto text, direccion text, fax text, descripcion_general text, tipo_proveedor text, origen text, critico text, nombre_comercial text, efectuar_retencion text, nombre_emision text, cuenta_bancaria text, banco text, estado text, cod_anterior text, pendiente_revisar text, mostrar text, dias_credito text, fecha_bk text);
alter table public.mig540_proveedores add column if not exists fila int;
delete from public.mig540_proveedores where fila is null;
create unique index if not exists mig540_proveedores_fila_uk on public.mig540_proveedores (fila);
alter table public.mig540_proveedores enable row level security;
revoke all on public.mig540_proveedores from anon, authenticated;
create table if not exists public.mig540_compras (fila int, org text, loc text, compra text, documento text, documento_ant text, fecha_doc text, fecha_doc_ant text, proveedor text, valor text, descripcion text, tipo_trx text, usuario text, fecha_ingreso text, estado text, usuario_anula text, fecha_anula text, moneda_int text, valor_cambio text, fecha_modifica text, anio text, mes text, poliza text, clasif text, pct_iva text, usuario_modifica text, serie text, sucursal text, nit text, tipo_docto text, gal_super text, gal_regular text, gal_diesel text, exento text, fecha_pres text, archivo text, migrada_sat text, cuenta_con text);
alter table public.mig540_compras add column if not exists fila int;
delete from public.mig540_compras where fila is null;
create unique index if not exists mig540_compras_fila_uk on public.mig540_compras (fila);
alter table public.mig540_compras enable row level security;
revoke all on public.mig540_compras from anon, authenticated;
create table if not exists public.mig540_detalle (fila int, org text, loc text, compra text, linea text, cuenta text, debito text, credito text);
alter table public.mig540_detalle add column if not exists fila int;
delete from public.mig540_detalle where fila is null;
create unique index if not exists mig540_detalle_fila_uk on public.mig540_detalle (fila);
alter table public.mig540_detalle enable row level security;
revoke all on public.mig540_detalle from anon, authenticated;
create table if not exists public.mig540_ventas (fila int, org text, loc text, fecha text, serie text, tipo_docto text, docto_inicial text, docto_final text, total_doctos text, servicios text, productos text, exentos text, neto text, iva text, total text, cuadrado text, tipo_transaccion text, proveedor text, nit text, exportaciones text, sucursal text, anio_poliza text, mes_poliza text, poliza text, nombre_proveedor text, tipo_documento text, tipo_docto2 text, estado text, valor_retencion text, archivo text, migrada_sat text, fecha_ant text);
alter table public.mig540_ventas add column if not exists fila int;
delete from public.mig540_ventas where fila is null;
create unique index if not exists mig540_ventas_fila_uk on public.mig540_ventas (fila);
alter table public.mig540_ventas enable row level security;
revoke all on public.mig540_ventas from anon, authenticated;
create table if not exists public.mig540_ventas_docs (fila int, org text, loc text, fecha text, serie text, tipo_docto text, documento text, servicios text, productos text, exentos text, exportaciones text, serie_electronica text, iva text, fuera_rango text, fecha_ant text);
alter table public.mig540_ventas_docs add column if not exists fila int;
delete from public.mig540_ventas_docs where fila is null;
create unique index if not exists mig540_ventas_docs_fila_uk on public.mig540_ventas_docs (fila);
alter table public.mig540_ventas_docs enable row level security;
revoke all on public.mig540_ventas_docs from anon, authenticated;
create table if not exists public.mig540_polizas (fila int, pid text, org text, loc text, anio text, mes text, numero text, anual text, fecha text, descripcion text, estado text, modulo text, tipo text, usuario text, aprobada text, fecha_aprob text, usuario_aprob text, clasif text, transaccion text, moneda_int text, cambio text, documento text, corr_aux text, siglas text, clasificacion text);
alter table public.mig540_polizas add column if not exists fila int;
delete from public.mig540_polizas where fila is null;
create unique index if not exists mig540_polizas_fila_uk on public.mig540_polizas (fila);
alter table public.mig540_polizas enable row level security;
revoke all on public.mig540_polizas from anon, authenticated;
create table if not exists public.mig540_polizas_lineas (fila int, pid text, linea text, codigo text, debito text, credito text, debito_mi text, credito_mi text, fecha_cierre text, clasif text, cambio text);
alter table public.mig540_polizas_lineas add column if not exists fila int;
delete from public.mig540_polizas_lineas where fila is null;
create unique index if not exists mig540_polizas_lineas_fila_uk on public.mig540_polizas_lineas (fila);
alter table public.mig540_polizas_lineas enable row level security;
revoke all on public.mig540_polizas_lineas from anon, authenticated;
create table if not exists public.mig540_archivos (fila int, tipo text, org text, loc text, archivo text, nombre text, fecha text, usuario text, caja text, subcaja text, columnas_ad text, generadas text, preferencia text, sucursal text, pol_mes text, pol_anio text, pol_trans text, poliza text, pol_usuario text, pol_fecha text);
alter table public.mig540_archivos add column if not exists fila int;
delete from public.mig540_archivos where fila is null;
create unique index if not exists mig540_archivos_fila_uk on public.mig540_archivos (fila);
alter table public.mig540_archivos enable row level security;
revoke all on public.mig540_archivos from anon, authenticated;
create table if not exists public.mig540_sat_lineas (fila int, tipo text, org text, loc text, archivo text, linea text, orden_excel text, fecha_emision text, fecha_ant text, otras text, autorizacion text, tipo_dte text, serie text, numero text, nit text, nombre_emisor text, clas_emisor text, exportacion text, cod_estab text, nombre_estab text, id_receptor text, nombre_receptor text, nit_cert text, nombre_cert text, estado text, moneda text, gran_total text, iva text, anulada text, fecha_anulada text, petroleo text, turismo_hosp text, turismo_pasaje text, timbre text, bomberos text, tasa_municipal text, bebidas_alcohol text, tabaco text, cemento text, bebidas_no_alcohol text, tarifa_portuaria text, clasificacion text, cuenta text, centro_costo text, observaciones text);
alter table public.mig540_sat_lineas add column if not exists fila int;
delete from public.mig540_sat_lineas where fila is null;
create unique index if not exists mig540_sat_lineas_fila_uk on public.mig540_sat_lineas (fila);
alter table public.mig540_sat_lineas enable row level security;
revoke all on public.mig540_sat_lineas from anon, authenticated;
create table if not exists public.mig540_resultado (n int, organizacion text, que text, cantidad bigint);
alter table public.mig540_resultado enable row level security;
revoke all on public.mig540_resultado from anon, authenticated;
-- Empresas del lote: organización del sistema anterior (org) y su LOCALIDAD (loc) → empresa del sistema, por su código anterior (13-n a 17-n).
drop table if exists public.mig540_emp;
create table public.mig540_emp as
  -- La LOCALIDAD sale de empresa_anterior (el número del sistema anterior): el código anterior de las empresas de 3 dígitos quedó cortado
  -- (la 205 quedó como 13-20, igual que la 20), por eso de localidad_anterior solo se toma la organización.
  select (split_part(l.localidad_anterior, '-', 1)::int - 5)::text as org, l.empresa_anterior::int::text as loc, o.id as org_id, min(l.id) as loc_id, count(*) as empresas
  from public.localidades l join public.organizaciones o on o.id = l.organizacion_id
  where l.localidad_anterior ~ '^1[3-7]-[0-9]+$' and l.empresa_anterior ~ '^[0-9]+$' and o.codigo::text = (split_part(l.localidad_anterior, '-', 1)::int - 5)::text
  group by 1, 2, 3;
alter table public.mig540_emp enable row level security;
revoke all on public.mig540_emp from anon, authenticated;
do $$
declare v_dup text;
begin
  if not exists (select 1 from public.mig540_emp) then
    raise exception 'No encuentro las empresas de Consisav trasladadas (localidades.localidad_anterior 13-n a 17-n y empresa_anterior en las organizaciones 8 a 12). Ejecuta antes los scripts 332 a 343.';
  end if;
  select string_agg(format('%s-%s (%s empresas)', org, loc, empresas), ', ') into v_dup from public.mig540_emp where empresas > 1;
  if v_dup is not null then raise notice 'Códigos anteriores repetidos (se usa la primera empresa): %', v_dup; end if;
end;
$$;

delete from public.mig540_resultado where n between 30 and 39;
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
