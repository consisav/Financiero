-- 518 · Verificación de los scripts de estructura recientes (455 a 529). SOLO LEE, no cambia nada.
-- Cada fila dice si el script quedó aplicado (APLICADO) o si falta ejecutarlo (FALTA). Los lotes de datos
-- se verifican con sus propios scripts: 494 (lote del 02 al 14-12) y 511 (lote del 15 al 18-12).
with c (script, que, ok) as (values
  (455, 'Tabla com_ducas', to_regclass('public.com_ducas') is not null),
  (456, 'Columna com_exportaciones.bodega_id', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'com_exportaciones' and column_name = 'bodega_id')),
  (457, 'Tabla com_poliza_adjuntos', to_regclass('public.com_poliza_adjuntos') is not null),
  (458, 'Tabla com_tipos_documento', to_regclass('public.com_tipos_documento') is not null),
  (459, 'Tabla carga_sat_detalle', to_regclass('public.carga_sat_detalle') is not null),
  (460, 'Tabla banco_estados_cuenta', to_regclass('public.banco_estados_cuenta') is not null),
  (481, 'Tabla compras_inventario_anteriores', to_regclass('public.compras_inventario_anteriores') is not null),
  (488, 'Columna factura_venta_pagos.origen_anterior', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'factura_venta_pagos' and column_name = 'origen_anterior')),
  (493, 'Tabla factura_venta_liquidaciones', to_regclass('public.factura_venta_liquidaciones') is not null),
  (512, 'Tabla sat_retenciones_cargadas', to_regclass('public.sat_retenciones_cargadas') is not null),
  (513, 'Función backup_automatico_parte', to_regprocedure('public.backup_automatico_parte(bigint, bigint, integer)') is not null),
  (514, 'Gastos con factura (com_gastos.autorizacion, extras, pdf_ruta)', (select count(*) = 3 from information_schema.columns where table_schema = 'public' and table_name = 'com_gastos' and column_name in ('autorizacion', 'extras', 'pdf_ruta'))),
  (514, 'Bucket comercio-exterior acepta XML', exists (select 1 from storage.buckets where id = 'comercio-exterior' and 'text/xml' = any (allowed_mime_types))),
  (515, 'Función com_gastos_actualizar', to_regprocedure('public.com_gastos_actualizar(bigint, jsonb, bigint[], jsonb, jsonb)') is not null),
  (516, 'Bucket comercio-exterior acepta fotos (JPG, PNG)', exists (select 1 from storage.buckets where id = 'comercio-exterior' and 'image/jpeg' = any (allowed_mime_types) and 'image/png' = any (allowed_mime_types))),
  (517, 'Columna com_gastos.proveedor_id', exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'com_gastos' and column_name = 'proveedor_id')),
  (517, 'Funciones nit_valido y com_proveedor_por_nit', to_regprocedure('public.nit_valido(text)') is not null and to_regprocedure('public.com_proveedor_por_nit(bigint, text, text)') is not null),
  (517, 'com_gastos_actualizar guarda el proveedor', coalesce((select pg_get_functiondef('public.com_gastos_actualizar(bigint, jsonb, bigint[], jsonb, jsonb)'::regprocedure) like '%proveedor_id%'
       where to_regprocedure('public.com_gastos_actualizar(bigint, jsonb, bigint[], jsonb, jsonb)') is not null), false)),
  (517, 'Prueba del NIT: 4567890-1 válido y 3344556 no válido', case when to_regprocedure('public.nit_valido(text)') is not null then public.nit_valido('4567890-1') and not public.nit_valido('3344556') else false end),
  (519, 'Tabla com_parametros (parámetros de importaciones y exportaciones)', to_regclass('public.com_parametros') is not null),
  (520, 'Función com_reversar_poliza (reversar procesos de la póliza)', to_regprocedure('public.com_reversar_poliza(bigint, text, text)') is not null),
  (521, 'Tablas com_recibos y com_recibo_lineas (recibos de gastos)', to_regclass('public.com_recibos') is not null and to_regclass('public.com_recibo_lineas') is not null),
  (521, 'Funciones com_recibo_registrar, com_recibo_liquidar y com_recibo_anular', to_regprocedure('public.com_recibo_registrar(bigint, jsonb, jsonb, jsonb, jsonb)') is not null and to_regprocedure('public.com_recibo_liquidar(bigint, jsonb, jsonb, jsonb, jsonb)') is not null and to_regprocedure('public.com_recibo_anular(bigint, text, jsonb, jsonb)') is not null),
  (521, 'com_gastos_actualizar acepta pólizas ingresadas', coalesce((select pg_get_functiondef('public.com_gastos_actualizar(bigint, jsonb, bigint[], jsonb, jsonb)'::regprocedure) like '%com_aplicar_costeo%'
       where to_regprocedure('public.com_gastos_actualizar(bigint, jsonb, bigint[], jsonb, jsonb)') is not null), false)),
  (522, 'Función com_recibo_actualizar (modificar recibos pendientes)', to_regprocedure('public.com_recibo_actualizar(bigint, jsonb, jsonb, jsonb, jsonb)') is not null),
  (523, 'Fotografías de productos importados (com_linea_foto y com_fotos_a_productos)', to_regprocedure('public.com_linea_foto(bigint, text)') is not null and to_regprocedure('public.com_fotos_a_productos(bigint)') is not null),
  (524, 'Armar producto (inv_armar_producto, inv_armados y origen ARMADO)', to_regprocedure('public.inv_armar_producto(jsonb)') is not null and to_regclass('public.inv_armados') is not null),
  (525, 'Armar producto con costos editables (inv_armar_producto con actualizar_costos)', coalesce(position('actualizar_costos' in pg_get_functiondef(to_regprocedure('public.inv_armar_producto(jsonb)'))), 0) > 0),
  (526, 'Despacho Unificación Producto (texto del despacho de inv_armar_producto)', coalesce(position('UNIFICACIÓN PRODUCTO' in pg_get_functiondef(to_regprocedure('public.inv_armar_producto(jsonb)'))), 0) > 0),
  (527, 'Exportaciones completas (cobros, reversar y anular exportaciones)', to_regclass('public.com_exportacion_cobros') is not null and to_regprocedure('public.com_reversar_exportacion(bigint, text, text)') is not null and to_regprocedure('public.com_costear_exportacion(bigint, jsonb, numeric)') is not null),
  (528, 'Backup manual por llave primaria (respaldo_pagina)', to_regprocedure('public.respaldo_pagina(text, bigint, bigint, text, integer, integer)') is not null),
  (529, 'Backup automático por partes (respaldos_automaticos_partes)', to_regclass('public.respaldos_automaticos_partes') is not null and to_regprocedure('public.backup_avanzar(bigint, integer)') is not null)
)
select case when ok then 'APLICADO' else 'FALTA' end as estado, script, que as verificacion from c order by ok, script;
