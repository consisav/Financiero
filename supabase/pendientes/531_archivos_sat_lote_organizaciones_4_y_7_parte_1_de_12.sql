-- Script 531 · Organizaciones 4 (Tecnoalsa) y 7 (AAPOS): lote de los archivos de facturas SAT del sistema anterior exportado el 21-12-2026
--   («Carga de Archivos SAT Tecnoalsa-AAPOS»). Mismo proceso de los scripts 263 y 264, solo agrega y completa:
--     CON_ARCHIVOS_FACTURAS (468 archivos de facturas recibidas: 4-01: 453, 7-01: 15) y CON_ARCHIVOS_FAC_VENTAS (13 de emitidas: 4-01: 1, 7-01: 12)
--       → cargas_sat (Compras › Carga Facturas SAT; tipo_carga COMPRAS o VENTAS). CAJA y SUBCAJA = la subcaja de caja chica.
--     CON_ARCHIVOS_FAC_MIG (13): la póliza que generó cada archivo de ventas (mes, año, transacción y número) → columnas nuevas de cargas_sat;
--       si la póliza migrada se encuentra (una sola), queda enlazada en partida_id.
--     CON_DETALLE_ARCHIVOS_FAC (4465 filas) → carga_sat_lineas; CON_DETALLE_ARCHIVOS_VEN (417) → carga_sat_ventas_lineas.
--   Reglas:
--     · Una factura va una sola vez por empresa (llave: número de autorización). 52 filas repetidas en otro archivo se guardan una vez, en el
--       primero, con los demás en otras_cargas_anterior. Sin autorización (no FEL): «SIN AUTORIZACION tipo serie-número NIT nit».
--     · Lo ya cargado NO se cambia (puede estar clasificado, con cuenta o generado en compras): solo se llenan los datos que estén vacíos.
--       Las facturas y archivos nuevos se agregan. La clasificación y la cuenta se ligan solas a su catálogo.
--     · Fechas ISO (con - o /) y día/mes/año; sin zona horaria, hora de Guatemala. 2 fechas que no son fecha quedan en fecha_emision_anterior.
--   Partes: 1 (esta) estructura y tablas de carga; 2 a 11 datos (CONTIENEN NOMBRES Y NIT: no se suben al repositorio); 12 proceso, resumen
--   y borrado de las tablas de carga.
--   Ejecutar: ejecutar.ps1 531 (todas en una sola transacción), o en el SQL Editor de Supabase una por una, en orden, de la 1 a la 12.
set lock_timeout = '20s';

alter table public.cargas_sat add column if not exists poliza_anio_anterior integer;
alter table public.cargas_sat add column if not exists poliza_mes_anterior integer;
alter table public.cargas_sat add column if not exists poliza_transaccion_anterior integer;
alter table public.cargas_sat add column if not exists poliza_numero_anterior integer;
alter table public.cargas_sat add column if not exists poliza_usuario_anterior text;
alter table public.cargas_sat add column if not exists poliza_fecha_anterior timestamp;
alter table public.carga_sat_lineas add column if not exists centro_costo_anterior text;
alter table public.carga_sat_lineas add column if not exists orden_excel_anterior integer;
alter table public.carga_sat_lineas add column if not exists fecha_emision_anterior text;
alter table public.carga_sat_lineas add column if not exists otras_cargas_anterior text;
alter table public.carga_sat_ventas_lineas add column if not exists centro_costo_anterior text;
alter table public.carga_sat_ventas_lineas add column if not exists orden_excel_anterior integer;
alter table public.carga_sat_ventas_lineas add column if not exists fecha_emision_anterior text;
alter table public.carga_sat_ventas_lineas add column if not exists otras_cargas_anterior text;
create unique index if not exists cargas_sat_archivo_anterior_tipo on public.cargas_sat (localidad_id, tipo_carga, archivo_anterior) where archivo_anterior is not null;

-- Tablas de carga (texto). Esta parte las vacía, para poder empezar de nuevo; la última parte las borra.
create table if not exists public.mig531_archivos (tipo text, org text, loc text, archivo text, nombre text, fecha text, usuario text, caja text, subcaja text, columnas_ad text, generadas text, preferencia text, pol_mes text, pol_anio text, pol_trans text, poliza text, pol_usuario text, pol_fecha text);
create table if not exists public.mig531_lineas (tipo text, org text, loc text, archivo text, linea text, orden_excel text, fecha_emision text, fecha_ant text, otras text, autorizacion text, tipo_dte text, serie text, numero text, nit text, nombre_emisor text, clas_emisor text, exportacion text, cod_estab text, nombre_estab text, id_receptor text, nombre_receptor text, nit_cert text, nombre_cert text, estado text, moneda text, gran_total text, iva text, anulada text, fecha_anulada text, petroleo text, turismo_hosp text, turismo_pasaje text, timbre text, bomberos text, tasa_municipal text, bebidas_alcohol text, tabaco text, cemento text, bebidas_no_alcohol text, tarifa_portuaria text, clasificacion text, cuenta text, centro_costo text, observaciones text);
truncate public.mig531_archivos, public.mig531_lineas;
alter table public.mig531_archivos enable row level security;
alter table public.mig531_lineas enable row level security;
revoke all on public.mig531_archivos, public.mig531_lineas from anon, authenticated;
