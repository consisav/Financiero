-- Script 540 · Lote de Consisav «Datos Contables Consisav del 05-11-2026 al 20-12-2026» (exportado el 21-12-2026).
--   Mismo proceso de los scripts 326 (partidas), 328 (proveedores, compras y detalle contable), 329 (libro de ventas) y 330/531 (archivos SAT),
--   solo con los registros de este lote. Organizaciones del sistema anterior → organizaciones del sistema (después de los traslados del 30-11-2026):
--     CONSISAV-8 → 8, CONSISAV-9 → 9, CONSISAV-11 → 11, CONSISAV-12 → 12. Cada empresa se busca por su código anterior (localidades.localidad_anterior):
--     LOCALIDAD n de CONSISAV-8 = empresa con localidad_anterior 13-… y empresa_anterior n (CONSISAV-9 = 14-…, CONSISAV-11 = 16-…, CONSISAV-12 = 17-…).
--   Archivos:
--     ACT_PROVEEDORES: 38 proveedores nuevos de la lista de Consisav (proveedores_anteriores).
--     ACT_COMPRAS: 7340 compras (organización 8: 2111, 9: 1685, 11: 3544); 142 con valor cero o negativo van a compras_anteriores_sin_valor;
--       18 documentos repetidos en el archivo llevan « (2)»; 0 fechas de documento fuera de rango.
--     ACT_DETALLE_CONTABLE_COMPRAS: 15614 líneas (organización 9: 5055, 11: 10559; las compras de la organización 8 no traen detalle en este lote).
--     CON_VENTAS: 535 resúmenes diarios del libro de ventas; CON_DETALLE_VENTAS: 530 documentos (0 fuera del rango de su resumen).
--     CON_POLIZAS: 22 pólizas y CON_DETALLE_POLIZAS: 72 líneas (organización 12: 22).
--     CON_ARCHIVOS_FACTURAS: 51 archivos de facturas recibidas y CON_DETALLE_ARCHIVOS_FAC: 7346 facturas (18 repetidas en otro archivo).
--     CON_ARCHIVOS_FAC_VENTAS: 50 archivos de facturas emitidas y CON_DETALLE_ARCHIVOS_VEN: 8000 facturas (0 repetidas en otro archivo).
--   Reglas del lote (lo que ya existe se actualiza, sin romper lo que depende de ello):
--     · Compras: las nuevas se agregan con su número (COMPRA); las que ya estaban migradas se actualizan con el archivo. Si ya tienen pagos
--       (liquidaciones, cheques o notas) o su partida en el sistema, conservan valor, exento, estado, documento y proveedor y se informa.
--       Un documento que ya tiene otra compra vigente lleva « (MIGRADA)» o « (n)». Las compras registradas en el sistema con números del archivo pasan después del último.
--     · Detalle contable: se carga o actualiza en las compras sin partida cuyo detalle es del sistema anterior o reconstruido; el escrito en el sistema no se toca.
--     · Proveedores: se crean los que faltan; los migrados se actualizan y los registrados en el sistema solo completan lo vacío.
--     · Libro de ventas, documentos y pólizas migradas: se agregan o actualizan (las líneas migradas que ya no vienen se quitan). Una póliza registrada
--       en el sistema con el mismo número no se toca y se informa.
--     · Archivos SAT: los nuevos se agregan y los que ya estaban se actualizan; las facturas ya generadas en compras o caja chica conservan montos y clasificación.
--   Partes: 1 estructura; 2 a 53 datos (CONTIENEN NOMBRES Y NIT: no se suben al repositorio); 54 a 58 proceso
--   (compras, ventas, partidas, archivos SAT y resumen; la última borra las tablas de carga).
--   Cada parte se puede ejecutar sola y de nuevo (no duplica): las de datos crean su tabla de carga; las de proceso traen la estructura que necesitan.
--   Ejecutar: ejecutar.ps1 540, o cada parte en el SQL Editor en orden (las de datos en cualquier orden, antes de las de proceso).
-- Parte 1 de 58: estructura, empresas del lote y tablas de carga (sin datos de personas ni de empresas).
set lock_timeout = '20s';

-- Columnas de los scripts 326, 328, 329, 330 y 531 (ya existen; por si falta alguna).
alter table public.localidades add column if not exists localidad_anterior text;
alter table public.compras add column if not exists origen_anterior text;
alter table public.compras add column if not exists compra_anterior integer;
alter table public.compras add column if not exists sucursal_anterior text;
alter table public.compras add column if not exists archivo_anterior integer;
alter table public.compras add column if not exists migrada_sat boolean;
alter table public.compras add column if not exists revisada_anterior text;
alter table public.compras add column if not exists tipo_documento_anterior text;
alter table public.compras add column if not exists tipo_docto_anterior integer;
alter table public.compras add column if not exists clasificacion_anterior integer;
alter table public.compras add column if not exists moneda_integracion integer;
alter table public.compras add column if not exists fecha_presentacion_anterior date;
alter table public.compras add column if not exists transaccion_tipo_anterior text;
alter table public.compras add column if not exists forma_pago_anterior text;
alter table public.compras add column if not exists galones_super_anterior numeric;
alter table public.compras add column if not exists galones_regular_anterior numeric;
alter table public.compras add column if not exists galones_diesel_anterior numeric;
alter table public.compras add column if not exists modulo_factura integer;
alter table public.compras add column if not exists usuario_modifica_anterior text;
alter table public.compras add column if not exists fecha_modifica_anterior date;
alter table public.compras add column if not exists tipo_compra_anterior text;
alter table public.compras add column if not exists poliza_anio integer;
alter table public.compras add column if not exists poliza_mes integer;
alter table public.compras add column if not exists poliza_numero integer;
alter table public.compras add column if not exists pct_iva numeric;
alter table public.compras add column if not exists valor_cambio_anterior numeric;
alter table public.compras add column if not exists documento_anterior text;
alter table public.compras add column if not exists proveedor_anterior integer;
alter table public.compras add column if not exists transaccion_anterior integer;
alter table public.compras add column if not exists fecha_ingreso_anterior timestamp;
alter table public.compras add column if not exists usuario_anula_anterior text;
alter table public.compras add column if not exists fecha_anula_anterior timestamp;
alter table public.compras add column if not exists exento_anterior numeric;
alter table public.compras add column if not exists fecha_documento_anterior text;
alter table public.compras add column if not exists cuenta_contable_anterior text;
create unique index if not exists compras_origen_anterior_uk on public.compras (localidad_id, origen_anterior, compra_anterior) where origen_anterior is not null;
alter table public.proveedores add column if not exists codigo_sistema_anterior text;
alter table public.proveedores add column if not exists nit_anterior text;
alter table public.proveedores add column if not exists fax text;
alter table public.proveedores add column if not exists origen text;
alter table public.proveedores add column if not exists mostrar boolean;
alter table public.proveedores add column if not exists banco_anterior integer;
alter table public.proveedores add column if not exists tipo_anterior integer;
alter table public.proveedores add column if not exists proveedor_anterior integer;
alter table public.proveedores add column if not exists origen_anterior text;
alter table public.proveedores add column if not exists fecha_respaldo_anterior timestamp;
alter table public.compra_lineas add column if not exists cuenta_codigo_anterior text;
alter table public.compra_lineas add column if not exists debe_anterior numeric(18, 2);
alter table public.compra_lineas add column if not exists haber_anterior numeric(18, 2);
alter table public.compra_lineas add column if not exists reconstruida boolean not null default false;
alter table public.partidas add column if not exists origen_anterior text;
alter table public.partidas add column if not exists estado_anterior text;
alter table public.partidas add column if not exists modulo_anterior integer;
alter table public.partidas add column if not exists tipo_anterior text;
alter table public.partidas add column if not exists aprobada_anterior text;
alter table public.partidas add column if not exists clasificacion_anterior text;
alter table public.partidas add column if not exists transaccion_anterior integer;
alter table public.partidas add column if not exists transaccion_id bigint references public.transacciones_contables (id) on delete set null;
alter table public.partidas add column if not exists moneda_integracion integer;
alter table public.partidas add column if not exists valor_cambio_anterior numeric(18, 6);
alter table public.partidas add column if not exists numero_anual_anterior integer;
alter table public.partidas add column if not exists documento_anterior text;
alter table public.partidas add column if not exists correlativo_auxiliar_anterior integer;
alter table public.partida_lineas add column if not exists debe_mi numeric(18, 2);
alter table public.partida_lineas add column if not exists haber_mi numeric(18, 2);
alter table public.partida_lineas add column if not exists cuenta_codigo_anterior text;
alter table public.partida_lineas add column if not exists debito_anterior numeric(18, 2);
alter table public.partida_lineas add column if not exists credito_anterior numeric(18, 2);
alter table public.partida_lineas add column if not exists origen_anterior text;
alter table public.partida_lineas add column if not exists fecha_cierre_anterior date;
alter table public.partida_lineas add column if not exists clasificacion_anterior text;
alter table public.partida_lineas add column if not exists valor_cambio_anterior numeric(18, 6);
alter table public.cargas_sat add column if not exists archivo_anterior integer;
alter table public.cargas_sat add column if not exists usuario_anterior text;
alter table public.cargas_sat add column if not exists fecha_anterior timestamp;
alter table public.cargas_sat add column if not exists columnas_ad_anterior text;
alter table public.cargas_sat add column if not exists origen_anterior text;
alter table public.cargas_sat add column if not exists tipo_carga text not null default 'COMPRAS';
alter table public.cargas_sat add column if not exists facturas_generadas boolean;
alter table public.cargas_sat add column if not exists caja_anterior integer;
alter table public.cargas_sat add column if not exists subcaja_anterior integer;
alter table public.cargas_sat add column if not exists preferencia_letra_anterior text;
alter table public.cargas_sat add column if not exists sucursal_anterior text;
alter table public.carga_sat_lineas add column if not exists centro_costo_anterior text;
alter table public.carga_sat_lineas add column if not exists orden_excel_anterior integer;
alter table public.carga_sat_ventas_lineas add column if not exists orden_excel_anterior integer;
alter table public.cargas_sat add column if not exists poliza_anio_anterior integer;
alter table public.cargas_sat add column if not exists poliza_mes_anterior integer;
alter table public.cargas_sat add column if not exists poliza_transaccion_anterior integer;
alter table public.cargas_sat add column if not exists poliza_numero_anterior integer;
alter table public.cargas_sat add column if not exists poliza_usuario_anterior text;
alter table public.cargas_sat add column if not exists poliza_fecha_anterior timestamp;
alter table public.carga_sat_lineas add column if not exists fecha_emision_anterior text;
alter table public.carga_sat_lineas add column if not exists otras_cargas_anterior text;
alter table public.carga_sat_ventas_lineas add column if not exists centro_costo_anterior text;
alter table public.carga_sat_ventas_lineas add column if not exists fecha_emision_anterior text;
alter table public.carga_sat_ventas_lineas add column if not exists otras_cargas_anterior text;
create unique index if not exists cargas_sat_archivo_anterior_tipo on public.cargas_sat (localidad_id, tipo_carga, archivo_anterior) where archivo_anterior is not null;
alter table public.ventas_libro_documentos_anteriores add column if not exists iva numeric(18, 2);

-- Tablas de carga (texto): cada fila con su número; volver a ejecutar una parte actualiza sus filas. La última parte las borra.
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
