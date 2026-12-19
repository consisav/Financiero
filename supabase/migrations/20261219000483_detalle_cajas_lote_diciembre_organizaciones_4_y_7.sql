-- Lote del 02 al 14-12-2026 («Datos Tecnoasla - AAPOS del 02-12-2026 al 14-12-2026»): mismo proceso del script 256, solo con los registros de este lote.
-- Script 483 · Detalle contable de las cajas chicas de las organizaciones 4 (Tecnoalsa) y 7 (AAPOS), de «CON_DETCON_CAJAS.xlsx» (200 líneas: 7-01: 200).
--   Se ejecuta después de los scripts 254 (cajas y subcajas) y 255 (documentos), en orden. Se puede ejecutar de nuevo: actualiza.
--   Misma lógica del script 184: cada línea (MOVIMIENTO y LINEA del sistema anterior) queda en su subcaja con un número correlativo, en el orden del
--   movimiento; la cuenta se busca en el catálogo de la localidad (VERSION). Al final cada línea se liga a su documento (mismo MOVIMIENTO) y su
--   concepto dice el documento y el proveedor, como en los scripts 123 y 188.
--   Columnas nuevas en caja_lineas (traen datos y no existían): centro_costo_id y centro_costo_anterior (CENTRO_COSTO, ligado al catálogo de centros,
--   script 224) y documento_id (el documento de la subcaja). Las demás son las de los scripts 121 y 184 (movimiento, línea, cuenta, versión, debe y haber en dólares).
--   0 líneas traían un monto negativo y pasan al lado contrario en positivo: .
-- Parte 1 de 1 · Organización 7 (AAPOS): 200 líneas.
set lock_timeout = '20s';
alter table public.caja_lineas add column if not exists movimiento_anterior integer;
alter table public.caja_lineas add column if not exists linea_anterior integer;
alter table public.caja_lineas add column if not exists cuenta_codigo_anterior text;
alter table public.caja_lineas add column if not exists version_cuenta_anterior integer;
alter table public.caja_lineas add column if not exists debe_mi numeric(18, 2);
alter table public.caja_lineas add column if not exists haber_mi numeric(18, 2);
alter table public.caja_lineas add column if not exists centro_costo_id bigint references public.centros_costo(id) on delete set null;
alter table public.caja_lineas add column if not exists centro_costo_anterior text;
alter table public.caja_lineas add column if not exists documento_id bigint references public.caja_documentos(id) on delete set null;
create index if not exists caja_lineas_documento_idx on public.caja_lineas (documento_id);

do $lineas$
declare
  v_org bigint; r record; v_loc bigint; v_per bigint; v_cta bigint; v_cc bigint; v_nuevo boolean; v_faltan text[] := '{}';
  l_n int := 0; l_a int := 0; l_s int := 0; l_c int := 0; l_doc int := 0;
begin
  select id into v_org from public.organizaciones where codigo::text = '7';
  if v_org is null then raise exception 'No existe la organización 7.'; end if;
  -- Como en el script 184: las líneas de subcajas liquidadas también se cargan.
  alter table public.caja_lineas disable trigger user;
  for r in select * from (values
    (1::integer, 1::integer, 43::integer, 1::integer, 6::integer, 1::integer, '11101001'::text, 1::integer, '1110100101'::text, 0::numeric, 87.9::numeric, null::numeric, 87.9::numeric),
    (1, 1, 43, 2, 6, 3, '5201', 1, '52010127', 87.9, 0, 87.9, null),
    (1, 1, 43, 3, 7, 1, '11101001', 1, '1110100101', 0, 55, null, 55),
    (1, 1, 43, 4, 7, 3, '5201', 1, '52010127', 55, 0, 55, null),
    (1, 1, 43, 5, 8, 1, '11101001', 1, '1110100101', 0, 80.02, null, 80.02),
    (1, 1, 43, 6, 8, 3, '5201', 1, '52010117', 80.02, 0, 80.02, null),
    (1, 1, 43, 7, 9, 1, '11101001', 1, '1110100101', 0, 70, null, 70),
    (1, 1, 43, 8, 9, 3, '5201', 1, '52010117', 70, 0, 70, null),
    (1, 1, 43, 9, 10, 1, '11101001', 1, '1110100101', 0, 525, null, 525),
    (1, 1, 43, 10, 10, 3, '5201', 1, '52010113', 525, 0, 525, null),
    (1, 1, 43, 11, 11, 1, '11101001', 1, '1110100101', 0, 175, null, 175),
    (1, 1, 43, 12, 11, 3, '5201', 1, '52010113', 175, 0, 175, null),
    (1, 1, 43, 13, 12, 1, '11101001', 1, '1110100101', 0, 875.5, null, 875.5),
    (1, 1, 43, 14, 12, 3, '5201', 1, '52010127', 875.5, 0, 875.5, null),
    (1, 1, 43, 15, 13, 1, '11101001', 1, '1110100101', 0, 10, null, 10),
    (1, 1, 43, 16, 13, 3, '5201', 1, '52010127', 10, 0, 10, null),
    (1, 1, 43, 17, 14, 1, '11101001', 1, '1110100101', 0, 87.75, null, 87.75),
    (1, 1, 43, 18, 14, 3, '5201', 1, '52010127', 87.75, 0, 87.75, null),
    (1, 1, 43, 19, 15, 1, '11101001', 1, '1110100101', 0, 280.5, null, 280.5),
    (1, 1, 43, 20, 15, 3, '5201', 1, '52010127', 280.5, 0, 280.5, null),
    (1, 1, 43, 21, 16, 1, '11101001', 1, '1110100101', 0, 129, null, 129),
    (1, 1, 43, 22, 16, 3, '5201', 1, '52010127', 129, 0, 129, null),
    (1, 1, 43, 23, 17, 1, '11101001', 1, '1110100101', 0, 175, null, 175),
    (1, 1, 43, 24, 17, 3, '5201', 1, '52010113', 175, 0, 175, null),
    (1, 1, 43, 25, 18, 1, '11101001', 1, '1110100101', 0, 350, null, 350),
    (1, 1, 43, 26, 18, 3, '5201', 1, '52010127', 350, 0, 350, null),
    (1, 1, 43, 27, 19, 1, '11101001', 1, '1110100101', 0, 26.99, null, 26.99),
    (1, 1, 43, 28, 19, 3, '5201', 1, '52010127', 26.99, 0, 26.99, null),
    (1, 1, 43, 29, 20, 1, '11101001', 1, '1110100101', 0, 300, null, 300),
    (1, 1, 43, 30, 20, 3, '5201', 1, '52010127', 300, 0, 300, null),
    (1, 1, 43, 31, 21, 1, '11101001', 1, '1110100101', 0, 60, null, 60),
    (1, 1, 43, 32, 21, 3, '5201', 1, '52010127', 60, 0, 60, null),
    (1, 1, 52, 1, 32, 1, '11101001', 1, '1110100101', 0, 254.2, null, 254.2),
    (1, 1, 52, 2, 32, 3, '5201', 1, '52010127', 254.2, 0, 254.2, null),
    (1, 1, 52, 3, 33, 1, '11101001', 1, '1110100101', 0, 256.47, null, 256.47),
    (1, 1, 52, 4, 33, 3, '5201', 1, '52010127', 256.47, 0, 256.47, null),
    (1, 1, 52, 5, 34, 1, '11101001', 1, '1110100101', 0, 200, null, 200),
    (1, 1, 52, 6, 34, 3, '5201', 1, '52010117', 200, 0, 200, null),
    (1, 1, 52, 7, 35, 1, '11101001', 1, '1110100101', 0, 260, null, 260),
    (1, 1, 52, 8, 35, 3, '5201', 1, '52010127', 260, 0, 260, null),
    (1, 1, 52, 9, 36, 1, '11101001', 1, '1110100101', 0, 379.6, null, 379.6),
    (1, 1, 52, 10, 36, 3, '5201', 1, '52010127', 379.6, 0, 379.6, null),
    (1, 1, 52, 11, 37, 1, '11101001', 1, '1110100101', 0, 156, null, 156),
    (1, 1, 52, 12, 37, 3, '5201', 1, '52010127', 156, 0, 156, null),
    (1, 1, 52, 13, 38, 1, '11101001', 1, '1110100101', 0, 39, null, 39),
    (1, 1, 52, 14, 38, 3, '5201', 1, '52010127', 39, 0, 39, null),
    (1, 1, 52, 15, 39, 1, '11101001', 1, '1110100101', 0, 342, null, 342),
    (1, 1, 52, 16, 39, 3, '5201', 1, '52010127', 342, 0, 342, null),
    (1, 1, 56, 1, 52, 1, '11101001', 1, '1110100101', 0, 20, null, 20),
    (1, 1, 56, 2, 52, 3, '5201', 1, '52010127', 20, 0, 20, null),
    (1, 1, 56, 3, 53, 1, '11101001', 1, '1110100101', 0, 125, null, 125),
    (1, 1, 56, 4, 53, 3, '5201', 1, '52010117', 125, 0, 125, null),
    (1, 1, 56, 5, 54, 1, '11101001', 1, '1110100101', 0, 884.13, null, 884.13),
    (1, 1, 56, 6, 54, 3, '5201', 1, '52010121', 884.13, 0, 884.13, null),
    (1, 1, 56, 7, 55, 1, '11101001', 1, '1110100101', 0, 969, null, 969),
    (1, 1, 56, 8, 55, 3, '5201', 1, '52010127', 969, 0, 969, null),
    (1, 1, 56, 9, 56, 1, '11101001', 1, '1110100101', 0, 745, null, 745),
    (1, 1, 56, 10, 56, 3, '5201', 1, '52010127', 745, 0, 745, null),
    (1, 1, 56, 11, 57, 1, '11101001', 1, '1110100101', 0, 100, null, 100),
    (1, 1, 56, 12, 57, 3, '5201', 1, '52010117', 100, 0, 100, null),
    (1, 1, 56, 13, 58, 1, '11101001', 1, '1110100101', 0, 15, null, 15),
    (1, 1, 56, 14, 58, 3, '5201', 1, '52010127', 15, 0, 15, null),
    (1, 1, 56, 15, 59, 1, '11101001', 1, '1110100101', 0, 251.9, null, 251.9),
    (1, 1, 56, 16, 59, 3, '5201', 1, '52010127', 251.9, 0, 251.9, null),
    (1, 1, 56, 17, 60, 1, '11101001', 1, '1110100101', 0, 100, null, 100),
    (1, 1, 56, 18, 60, 3, '5201', 1, '52010117', 100, 0, 100, null),
    (1, 1, 56, 19, 61, 1, '11101001', 1, '1110100101', 0, 44, null, 44),
    (1, 1, 56, 20, 61, 3, '5201', 1, '52010127', 44, 0, 44, null),
    (1, 1, 56, 21, 62, 1, '11101001', 1, '1110100101', 0, 100, null, 100),
    (1, 1, 56, 22, 62, 3, '5201', 1, '52010117', 100, 0, 100, null),
    (1, 1, 56, 23, 63, 1, '11101001', 1, '1110100101', 0, 18, null, 18),
    (1, 1, 56, 24, 63, 3, '5201', 1, '52010127', 18, 0, 18, null),
    (1, 1, 56, 25, 64, 1, '11101001', 1, '1110100101', 0, 729, null, 729),
    (1, 1, 56, 26, 64, 3, '5201', 1, '52010118', 729, 0, 729, null),
    (1, 1, 56, 27, 65, 1, '11101001', 1, '1110100101', 0, 219.9, null, 219.9),
    (1, 1, 56, 28, 65, 3, '5201', 1, '52010127', 219.9, 0, 219.9, null),
    (1, 1, 56, 29, 66, 1, '11101001', 1, '1110100101', 0, 100, null, 100),
    (1, 1, 56, 30, 66, 3, '5201', 1, '52010117', 100, 0, 100, null),
    (1, 1, 58, 1, 63, 1, '11101001', 1, '1110100101', 0, 14, null, 14),
    (1, 1, 58, 2, 63, 3, '5201', 1, '52010127', 14, 0, 14, null),
    (1, 1, 58, 3, 64, 1, '11101001', 1, '1110100101', 0, 10, null, 10),
    (1, 1, 58, 4, 64, 3, '5201', 1, '52010127', 10, 0, 10, null),
    (1, 1, 58, 5, 65, 1, '11101001', 1, '1110100101', 0, 65, null, 65),
    (1, 1, 58, 6, 65, 3, '5201', 1, '52010127', 65, 0, 65, null),
    (1, 1, 58, 7, 66, 1, '11101001', 1, '1110100101', 0, 763.4, null, 763.4),
    (1, 1, 58, 8, 66, 3, '5201', 1, '52010121', 763.4, 0, 763.4, null),
    (1, 1, 58, 9, 67, 1, '11101001', 1, '1110100101', 0, 969, null, 969),
    (1, 1, 58, 10, 67, 3, '5201', 1, '52010127', 969, 0, 969, null),
    (1, 1, 58, 11, 68, 1, '11101001', 1, '1110100101', 0, 729, null, 729),
    (1, 1, 58, 12, 68, 3, '5201', 1, '52010118', 729, 0, 729, null),
    (1, 1, 58, 13, 69, 1, '11101001', 1, '1110100101', 0, 15, null, 15),
    (1, 1, 58, 14, 69, 3, '5201', 1, '52010127', 15, 0, 15, null),
    (1, 1, 58, 15, 70, 1, '11101001', 1, '1110100101', 0, 150, null, 150),
    (1, 1, 58, 16, 70, 3, '5201', 1, '52010117', 150, 0, 150, null),
    (1, 1, 58, 17, 71, 1, '11101001', 1, '1110100101', 0, 10, null, 10),
    (1, 1, 58, 18, 71, 3, '5201', 1, '52010127', 10, 0, 10, null),
    (1, 1, 58, 19, 72, 1, '11101001', 1, '1110100101', 0, 18, null, 18),
    (1, 1, 58, 20, 72, 3, '5201', 1, '52010127', 18, 0, 18, null),
    (1, 1, 58, 21, 73, 1, '11101001', 1, '1110100101', 0, 72.99, null, 72.99),
    (1, 1, 58, 22, 73, 3, '5201', 1, '52010127', 72.99, 0, 72.99, null),
    (1, 1, 58, 23, 74, 1, '11101001', 1, '1110100101', 0, 100, null, 100),
    (1, 1, 58, 24, 74, 3, '5201', 1, '52010117', 100, 0, 100, null),
    (1, 1, 58, 25, 75, 1, '11101001', 1, '1110100101', 0, 229.9, null, 229.9),
    (1, 1, 58, 26, 75, 3, '5201', 1, '52010127', 229.9, 0, 229.9, null),
    (1, 1, 58, 27, 76, 1, '11101001', 1, '1110100101', 0, 100, null, 100),
    (1, 1, 58, 28, 76, 3, '5201', 1, '52010117', 100, 0, 100, null),
    (1, 1, 58, 29, 77, 1, '11101001', 1, '1110100101', 0, 114.95, null, 114.95),
    (1, 1, 58, 30, 77, 3, '5201', 1, '52010127', 114.95, 0, 114.95, null),
    (1, 1, 58, 31, 78, 1, '11101001', 1, '1110100101', 0, 257.45, null, 257.45),
    (1, 1, 58, 32, 78, 3, '5201', 1, '52010127', 257.45, 0, 257.45, null),
    (1, 1, 58, 33, 79, 1, '11101001', 1, '1110100101', 0, 65, null, 65),
    (1, 1, 58, 34, 79, 3, '5201', 1, '52010127', 65, 0, 65, null),
    (1, 1, 58, 35, 80, 1, '11101001', 1, '1110100101', 0, 15, null, 15),
    (1, 1, 58, 36, 80, 3, '5201', 1, '52010127', 15, 0, 15, null),
    (1, 1, 58, 37, 81, 1, '11101001', 1, '1110100101', 0, 10, null, 10),
    (1, 1, 58, 38, 81, 3, '5201', 1, '52010127', 10, 0, 10, null),
    (1, 1, 58, 39, 82, 1, '11101001', 1, '1110100101', 0, 96, null, 96),
    (1, 1, 58, 40, 82, 3, '5201', 1, '52010127', 96, 0, 96, null),
    (1, 1, 58, 41, 83, 1, '11101001', 1, '1110100101', 0, 40, null, 40),
    (1, 1, 58, 42, 83, 3, '5201', 1, '52010127', 40, 0, 40, null),
    (1, 1, 58, 43, 84, 1, '11101001', 1, '1110100101', 0, 145, null, 145),
    (1, 1, 58, 44, 84, 3, '5201', 1, '52010127', 145, 0, 145, null),
    (1, 1, 58, 45, 85, 1, '11101001', 1, '1110100101', 0, 74.95, null, 74.95),
    (1, 1, 58, 46, 85, 3, '5201', 1, '52010127', 74.95, 0, 74.95, null),
    (1, 1, 58, 47, 86, 1, '11101001', 1, '1110100101', 0, 10, null, 10),
    (1, 1, 58, 48, 86, 3, '5201', 1, '52010127', 10, 0, 10, null),
    (1, 1, 58, 49, 87, 1, '11101001', 1, '1110100101', 0, 150, null, 150),
    (1, 1, 58, 50, 87, 3, '5201', 1, '52010117', 150, 0, 150, null),
    (1, 1, 60, 1, 19, 1, '11101001', 1, '1110100101', 0, 102, null, 102),
    (1, 1, 60, 2, 19, 3, '5201', 1, '52010127', 102, 0, 102, null),
    (1, 1, 60, 3, 20, 1, '11101001', 1, '1110100101', 0, 120, null, 120),
    (1, 1, 60, 4, 20, 3, '5201', 1, '52010127', 120, 0, 120, null),
    (1, 1, 60, 5, 21, 1, '11101001', 1, '1110100101', 0, 60, null, 60),
    (1, 1, 60, 6, 21, 3, '5201', 1, '52010127', 60, 0, 60, null),
    (1, 1, 60, 7, 22, 1, '11101001', 1, '1110100101', 0, 204, null, 204),
    (1, 1, 60, 8, 22, 3, '5201', 1, '52010127', 204, 0, 204, null),
    (1, 1, 60, 9, 23, 1, '11101001', 1, '1110100101', 0, 10, null, 10),
    (1, 1, 60, 10, 23, 3, '5201', 1, '52010127', 10, 0, 10, null),
    (1, 1, 60, 11, 24, 1, '11101001', 1, '1110100101', 0, 10, null, 10),
    (1, 1, 60, 12, 24, 3, '5201', 1, '52010127', 10, 0, 10, null),
    (1, 1, 60, 13, 25, 1, '11101001', 1, '1110100101', 0, 10, null, 10),
    (1, 1, 60, 14, 25, 3, '5201', 1, '52010127', 10, 0, 10, null),
    (1, 1, 60, 15, 26, 1, '11101001', 1, '1110100101', 0, 10, null, 10),
    (1, 1, 60, 16, 26, 3, '5201', 1, '52010127', 10, 0, 10, null),
    (1, 1, 60, 17, 27, 1, '11101001', 1, '1110100101', 0, 200, null, 200),
    (1, 1, 60, 18, 27, 3, '5201', 1, '52010117', 200, 0, 200, null),
    (1, 1, 60, 19, 28, 1, '11101001', 1, '1110100101', 0, 90, null, 90),
    (1, 1, 60, 20, 28, 3, '5201', 1, '52010127', 90, 0, 90, null),
    (1, 1, 60, 21, 29, 1, '11101001', 1, '1110100101', 0, 10, null, 10),
    (1, 1, 60, 22, 29, 3, '5201', 1, '52010127', 10, 0, 10, null),
    (1, 1, 60, 23, 30, 1, '11101001', 1, '1110100101', 0, 30.5, null, 30.5),
    (1, 1, 60, 24, 30, 3, '5201', 1, '52010127', 30.5, 0, 30.5, null),
    (1, 1, 60, 25, 31, 1, '11101001', 1, '1110100101', 0, 150, null, 150),
    (1, 1, 60, 26, 31, 3, '5201', 1, '52010117', 150, 0, 150, null),
    (1, 1, 60, 27, 32, 1, '11101001', 1, '1110100101', 0, 92.85, null, 92.85),
    (1, 1, 60, 28, 32, 3, '5201', 1, '52010127', 92.85, 0, 92.85, null),
    (1, 1, 60, 29, 33, 1, '11101001', 1, '1110100101', 0, 10.24, null, 10.24),
    (1, 1, 60, 30, 33, 3, '5201', 1, '52010127', 10.24, 0, 10.24, null),
    (1, 1, 60, 31, 34, 1, '11101001', 1, '1110100101', 0, 45.58, null, 45.58),
    (1, 1, 60, 32, 34, 3, '5201', 1, '52010127', 45.58, 0, 45.58, null),
    (1, 1, 60, 33, 35, 1, '11101001', 1, '1110100101', 0, 125, null, 125),
    (1, 1, 60, 34, 35, 3, '5201', 1, '52010127', 125, 0, 125, null),
    (1, 1, 60, 35, 36, 1, '11101001', 1, '1110100101', 0, 260, null, 260),
    (1, 1, 60, 36, 36, 3, '5201', 1, '52010127', 260, 0, 260, null),
    (1, 1, 60, 37, 37, 1, '11101001', 1, '1110100101', 0, 200, null, 200),
    (1, 1, 60, 38, 37, 3, '5201', 1, '52010117', 200, 0, 200, null),
    (1, 1, 60, 39, 38, 1, '11101001', 1, '1110100101', 0, 50, null, 50),
    (1, 1, 60, 40, 38, 3, '5201', 1, '52010117', 50, 0, 50, null),
    (1, 1, 60, 41, 39, 1, '11101001', 1, '1110100101', 0, 116.25, null, 116.25),
    (1, 1, 60, 42, 39, 3, '5201', 1, '52010127', 116.25, 0, 116.25, null),
    (1, 1, 60, 43, 40, 1, '11101001', 1, '1110100101', 0, 200, null, 200),
    (1, 1, 60, 44, 40, 3, '5201', 1, '52010127', 200, 0, 200, null),
    (1, 1, 60, 45, 41, 1, '11101001', 1, '1110100101', 0, 200, null, 200),
    (1, 1, 60, 46, 41, 3, '5201', 1, '52010127', 200, 0, 200, null),
    (1, 3, 36, 1, 1, 1, '11101001', 1, '1110100102', 0, 280, null, 280),
    (1, 3, 36, 2, 1, 3, '5201', 1, '52010327', 280, 0, 280, null),
    (1, 3, 36, 3, 2, 1, '11101001', 1, '1110100102', 0, 103.25, null, 103.25),
    (1, 3, 36, 4, 2, 3, '5201', 1, '52010327', 103.25, 0, 103.25, null),
    (1, 3, 36, 5, 3, 1, '11101001', 1, '1110100102', 0, 35, null, 35),
    (1, 3, 36, 6, 3, 3, '5201', 1, '52010308', 35, 0, 35, null),
    (1, 3, 36, 7, 4, 1, '11101001', 1, '1110100102', 0, 220, null, 220),
    (1, 3, 36, 8, 4, 3, '5201', 1, '52010327', 220, 0, 220, null),
    (1, 3, 36, 9, 5, 1, '11101001', 1, '1110100102', 0, 138.25, null, 138.25),
    (1, 3, 36, 10, 5, 3, '5201', 1, '52010342', 138.25, 0, 138.25, null),
    (1, 3, 36, 11, 6, 1, '11101001', 1, '1110100102', 0, 25, null, 25),
    (1, 3, 36, 12, 6, 3, '5201', 1, '52010327', 25, 0, 25, null),
    (1, 3, 36, 13, 7, 1, '11101001', 1, '1110100102', 0, 50, null, 50),
    (1, 3, 36, 14, 7, 3, '5201', 1, '52010342', 50, 0, 50, null),
    (1, 3, 36, 15, 8, 1, '11101001', 1, '1110100102', 0, 39.5, null, 39.5),
    (1, 3, 36, 16, 8, 3, '5201', 1, '52010327', 39.5, 0, 39.5, null),
    (1, 3, 36, 17, 9, 1, '11101001', 1, '1110100102', 0, 30, null, 30),
    (1, 3, 36, 18, 9, 3, '5201', 1, '52010327', 30, 0, 30, null),
    (1, 3, 36, 19, 10, 1, '11101001', 1, '1110100102', 0, 135, null, 135),
    (1, 3, 36, 20, 10, 3, '5201', 1, '52010327', 135, 0, 135, null),
    (1, 3, 36, 21, 11, 1, '11101001', 1, '1110100102', 0, 400, null, 400),
    (1, 3, 36, 22, 11, 3, '5201', 1, '52010342', 400, 0, 400, null),
    (1, 3, 36, 23, 12, 1, '11101001', 1, '1110100102', 0, 141, null, 141),
    (1, 3, 36, 24, 12, 3, '5201', 1, '52010342', 141, 0, 141, null),
    (1, 3, 36, 25, 13, 1, '11101001', 1, '1110100102', 0, 400, null, 400),
    (1, 3, 36, 26, 13, 3, '5201', 1, '52010342', 400, 0, 400, null)) as x(loc, caja, numero, linea, movimiento, linea_ant, codigo, version, centro, debe, haber, debe_mi, haber_mi) loop
    select id into v_loc from public.localidades where organizacion_id = v_org and correlativo = r.loc;
    v_per := null;
    select p.id into v_per from public.caja_periodos p join public.cajas_chicas c on c.id = p.caja_id where c.localidad_id = v_loc and c.codigo = r.caja and p.numero = r.numero;
    if v_per is null then l_s := l_s + 1; continue; end if;
    v_cta := null; v_cc := null;
    select k.id into v_cta from public.cuentas k join public.catalogos_cuentas g on g.id = k.catalogo_id
    where g.localidad_id = v_loc and k.codigo = r.codigo order by (g.version = r.version) desc, g.activo desc, g.version desc limit 1;
    if v_cta is null then l_c := l_c + 1; v_faltan := array_append(v_faltan, format('7-0%s %s', r.loc, r.codigo)); continue; end if;
    if r.centro is not null then
      select x.id into v_cc from public.centros_costo x join public.catalogos_centros k on k.id = x.catalogo_id
      where k.localidad_id = v_loc and x.codigo = r.centro order by (k.version = r.version) desc, k.version desc limit 1;
    end if;
    insert into public.caja_lineas (periodo_id, linea, cuenta_id, concepto, debe, haber, movimiento_anterior, linea_anterior, cuenta_codigo_anterior, version_cuenta_anterior,
      debe_mi, haber_mi, centro_costo_id, centro_costo_anterior)
    values (v_per, r.linea, v_cta, 'MOVIMIENTO ' || r.movimiento, r.debe, r.haber, r.movimiento, r.linea_ant, r.codigo, r.version, r.debe_mi, r.haber_mi, v_cc, r.centro)
    on conflict (periodo_id, linea) do update set cuenta_id = excluded.cuenta_id, concepto = excluded.concepto, debe = excluded.debe, haber = excluded.haber,
      movimiento_anterior = excluded.movimiento_anterior, linea_anterior = excluded.linea_anterior, cuenta_codigo_anterior = excluded.cuenta_codigo_anterior,
      version_cuenta_anterior = excluded.version_cuenta_anterior, debe_mi = excluded.debe_mi, haber_mi = excluded.haber_mi,
      centro_costo_id = excluded.centro_costo_id, centro_costo_anterior = excluded.centro_costo_anterior
    returning (xmax = 0) into v_nuevo;
    if v_nuevo then l_n := l_n + 1; else l_a := l_a + 1; end if;
  end loop;

  -- Cada línea queda ligada a su documento de la subcaja (mismo MOVIMIENTO, script 482) y su concepto dice el documento y el proveedor.
  update public.caja_lineas l set documento_id = d.id,
    concepto = left(format('MOV %s · %s %s · %s', d.movimiento_anterior,
      case d.tipo_documento when 'RECIBO' then 'REC' when 'FACTURA PEQUEÑO CONTRIBUYENTE' then 'FPC' when 'FACTURA ESPECIAL' then 'FESP' when 'OTRO' then 'DOC' else 'FACT' end,
      concat_ws('-', d.serie, d.documento), d.proveedor_nombre), 200)
  from public.caja_documentos d, public.caja_periodos p
  where p.id = l.periodo_id and p.organizacion_id = v_org and d.periodo_id = l.periodo_id and d.movimiento_anterior = l.movimiento_anterior
    and l.movimiento_anterior is not null and l.documento_id is distinct from d.id;
  get diagnostics l_doc = row_count;
  alter table public.caja_lineas enable trigger user;

  raise notice '%', format('Detalle contable de cajas de la organización 7: %s líneas nuevas, %s actualizadas, %s ligadas a su documento, %s sin subcaja (ejecuta antes el 254), %s sin cuenta.',
    l_n, l_a, l_doc, l_s, l_c);
  if l_c > 0 then raise notice 'Cuentas que no existen en el catálogo de la localidad (líneas omitidas): %.', (select string_agg(distinct x, ', ') from unnest(v_faltan) x); end if;
end;
$lineas$;

notify pgrst, 'reload schema';
