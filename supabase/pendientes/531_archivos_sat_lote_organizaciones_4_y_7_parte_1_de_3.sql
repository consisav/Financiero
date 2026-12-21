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
--   Partes: 1 (esta) estructura; 2 datos (CONTIENE NOMBRES Y NIT: no se sube al repositorio); 3 proceso y resumen.
--   Ejecutar: ejecutar.ps1 531 (las 3 partes en una sola transacción). Se puede ejecutar de nuevo: no duplica.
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
