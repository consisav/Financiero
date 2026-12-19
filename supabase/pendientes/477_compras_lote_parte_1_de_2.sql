-- Lote del 02 al 14-12-2026 («Datos Tecnoasla - AAPOS del 02-12-2026 al 14-12-2026»): mismo proceso del script 229, solo con los registros de este lote.
-- Script 477 · parte 1 de 2 · Organización 4 (TECNOALSA): compras (ACT_COMPRAS.xlsx), 30 compras (de 4-01 2055 a 4-01 2084).
-- Se ejecuta después de la parte 0 y del script 476 (proveedores). Se puede ejecutar de nuevo: la segunda vez solo actualiza.
-- Si la tabla de compras está ocupada por otra consulta, falla a los 20 segundos en vez de quedarse esperando.
set lock_timeout = '20s';

do $compras$
declare
  v_org bigint; v_gtq bigint; v_l record; v_n int := 0; v_a int := 0; v_ren int := 0; v_k int; v_prov int := 0; v_reg int := 0; v_doc int := 0;
begin
  select id into v_org from public.organizaciones where codigo::text = '4';
  if v_org is null then raise exception 'No existe la organización 4: ejecuta antes el script 221.'; end if;
  select id into v_gtq from public.monedas where iso = 'GTQ';
  -- Carga de datos históricos: los períodos fiscales cerrados no la bloquean.
  perform set_config('fin.migracion', 'si', true);
  -- La numeración y el estado vienen del archivo: el trigger que los asigna se suspende durante la carga.
  alter table public.compras disable trigger compras_preparar;

  -- a) Las compras que no vienen del sistema anterior pasan a números después del último del archivo
  --    (4-01 hasta 2084), para que cada compra migrada conserve su número.
  for v_l in select l.id, x.maximo from (values (1, 2084)) as x(loc, maximo)
             join public.localidades l on l.organizacion_id = v_org and l.correlativo = x.loc loop
    update public.compras c set numero = greatest((select coalesce(max(numero), 0) from public.compras where localidad_id = v_l.id), v_l.maximo) + q.fila
    from (select id, row_number() over (order by numero) as fila from public.compras
          where localidad_id = v_l.id and (origen_anterior is null or origen_anterior <> 'VARIAS') and numero <= v_l.maximo) q
    where c.id = q.id;
    get diagnostics v_k = row_count; v_ren := v_ren + v_k;
  end loop;

  -- b) Regímenes ISR y proveedores que usan las compras y no existen: se crean (el proveedor, para revisarlo).
  insert into public.regimenes_isr (codigo, nombre)
  select x.c, 'RÉGIMEN ISR ' || x.c || ' (CREADO AL MIGRAR PROVEEDORES)' from unnest(array[1, 2, 3, 4, 6, 9]) as x(c)
  where not exists (select 1 from public.regimenes_isr g where g.codigo = x.c);
  get diagnostics v_reg = row_count;
  insert into public.proveedores (organizacion_id, localidad_id, codigo, nombre_comercial, concepto_gastos, pendiente_revisar)
  select v_org, l.id, x.codigo, case when x.codigo = 999999 then 'SIN PROVEEDOR ASIGNADO' else 'PROVEEDOR ' || x.codigo || ' (CREADO AL MIGRAR COMPRAS)' end, 'POR DEFINIR', true
  from (values (1, 1296), (1, 128), (1, 36), (1, 373), (1, 635), (1, 1278), (1, 1579), (1, 339), (1, 1785), (1, 611), (1, 1289), (1, 1595), (1, 1499), (1, 341), (1, 1279), (1, 1743), (1, 1284), (1, 1310), (1, 158), (1, 562)) as x(loc, codigo)
  join public.localidades l on l.organizacion_id = v_org and l.correlativo = x.loc
  where not exists (select 1 from public.proveedores p where p.localidad_id = l.id and p.codigo = x.codigo);
  get diagnostics v_prov = row_count;

  -- c) Las compras. ESTADO V/A = ACTIVA/ANULADA; TIPO_COMPRA M/V = proveedor de productos/servicios; quetzales con cambio 1
  --    (VALOR_CAMBIO queda en valor_cambio_anterior); FECHA_ESTIMADA_PAGO = fecha de vencimiento; CALCULAR_RETENCION S/N.
  --    IVA_ESPECIAL, ISR_ESPECIAL, IVA_IMPORTACION, ITP (turismo), DAI y VALOR_CTA_AJENA van a sus columnas.
  --    Documento que ya tiene otra compra vigente registrada en el sistema (p. ej. cargada de la SAT): se le agrega « (MIGRADA)».
  with m (loc, compra, tipo_doc, serie, documento, documento_ant, fecha_documento, fecha_ingreso, fecha_venc, proveedor, proveedor_ant, descripcion, transaccion, valor_total, valor_cambio, estado, usuario, usr_anula, f_anula, usr_mod, f_mod, tipo_compra, poliza_anio, poliza_mes, poliza_numero, pct_iva, pct_retencion, valor_retencion, retencion, formulario, exento, exento_ant, propina, transferencia, fecha_transf, banco, clasif_pago, original, contrasena, cuenta_bancaria, numero_cheque, regimen, anio_pres, anio_pres_ant, mes_pres, gal_super, gal_regular, gal_diesel, trans_ret, fecha_ret, orden_compra, usr_autoriza, tipo_periodo, pago_inmediato, modulo, clasif, fecha_doc_ant, fecha_venc_ant, iva_esp, isr_esp, iva_imp, itp, dai, cta_ajena, subtotal, proyecto, tipo_oper, rubro, tipo_rubro, cuenta_cont, centro, estado_conta, descuentos, banco_prov, penalizacion) as (values
      (1::integer, 2055::integer, 4::integer, 'IMP'::text, '6555Q'::text, null::text, '2026-11-26'::date, '2026-12-03 09:38:25'::timestamp, '2026-11-26'::date, 1296::integer, 1296::integer, 'compra generada automaticamente para Ingreso 267'::text, 1070::integer, 14120.87::numeric, 1::numeric, 'V'::text, 'JES'::text, null::text, null::timestamp, 'JES'::text, '2026-12-05 00:00:00'::timestamp, 'V'::text, null::integer, null::integer, null::integer, 12::numeric, 5::numeric, 0::numeric, false::boolean, null::text, 0::numeric, null::numeric, null::numeric, null::text, null::date, null::integer, 0::integer, true::boolean, null::text, null::text, null::text, 6::integer, 2026::integer, null::integer, 11::integer, 0::numeric, 0::numeric, 0::numeric, null::integer, null::date, '267'::text, null::text, null::text, null::boolean, 40::integer, 9::integer, null::text, null::text, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 15291.65::numeric, 0::integer, 0::integer, null::integer, null::text, null::text, null::text, 'N'::text, 0::numeric, null::integer, null::numeric),
      (1, 2056, 4, '26C984AC', '716852903', null, '2026-12-01', '2026-12-04 11:40:32', '2026-12-01', 128, 128, 'SERVICIOS PRESTADOS DURANTE LOS PROCESOS DE IMPORTACION DEL PROVEEDOR COMTEC POR VALOR DE 641.29 DOLARES CON UNA TC DE 7.64909', 1006, 4905.28, 1, 'V', 'JES', null, null, 'JES', '2026-12-06 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2057, 4, '4ED38DF7', '3537520512', null, '2026-11-27', '2026-12-06 07:11:14', '2026-11-27', 36, 36, 'ALMACENAJE, MANEJO, SEGURIDAD Y SERVICIOS ADUANEROS', 1006, 284.4, 1, 'V', 'JES', null, null, 'JES', '2026-12-06 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2058, 4, '8C4AD48A', '2943961296', null, '2026-11-25', '2026-12-06 07:21:18', '2026-11-25', 128, 128, 'SERVICIOS PRESTADOS DURANTE LOS PROCESOS DE IMPORTACION DECOMTEC INDUSTRIES LTD', 1006, 376.88, 1, 'V', 'JES', null, null, 'JES', '2026-12-06 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2059, 4, '6BE52506', '632311128', null, '2026-11-25', '2026-12-06 07:27:42', '2026-11-25', 373, 373, 'PORITY FG2 CLEAR', 1014, 939.7, 1, 'V', 'JES', null, null, 'JES', '2026-12-06 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2060, 4, '0F7D5C9E', '3779153259', null, '2026-11-25', '2026-12-06 07:47:00', '2026-11-25', 373, 373, 'COASTAL SYNBL 75W90', 1014, 1368, 1, 'V', 'JES', null, null, 'JES', '2026-12-06 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2061, 4, 'BAB01432', '1191199179', null, '2026-11-27', '2026-12-06 07:52:59', '2026-11-27', 128, 128, 'SERVICIOS PRESTADOS DURANTE LOS PROCESOS DE IMPORTACION', 1006, 377.13, 1, 'V', 'JES', null, null, 'JES', '2026-12-06 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2062, 4, '37FF8F91', '2164543208', null, '2026-11-30', '2026-12-06 08:01:17', '2026-11-30', 635, 635, 'HOSTING WEB, FIREWALL, SERVICIOS Y SOPORTE TECNICO EN WEB', 1011, 1750, 1, 'V', 'JES', null, null, 'JES', '2026-12-06 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2063, 4, '97A07903', '511787480', null, '2026-11-30', '2026-12-06 08:10:21', '2026-11-30', 128, 128, 'SERVICIOS PRESTADOS DURANTE LOS PROCESOS DE IMPORTACION DE INOX HORNOS Y EQUIPOS', 1006, 376.82, 1, 'V', 'JES', null, null, 'JES', '2026-12-06 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2064, 5, '31268E36', '783632553', null, '2026-11-30', '2026-12-06 08:35:07', '2026-11-30', 1278, 1278, 'SERVICIO DE LIMPIEZA DEL 16 AL 30 DE NOVIEMBRE', 1011, 1768.42, 1, 'V', 'JES', null, null, 'JES', '2026-12-06 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 1, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 189.47, 78.95, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2065, 4, '642C72B0', '2090093515', null, '2026-12-01', '2026-12-06 18:18:50', '2026-12-01', 1579, 1579, 'SERVICIO DE ARRENDAMIENTO DE LA OFIBODEGA 206 POR UN VALOR DE 2266.00 DOLARES CON UNA TC DE 7.64909', 1011, 17332.84, 1, 'V', 'JES', null, null, 'JES', '2026-12-06 00:00:00', 'V', null, null, null, 12, 5, 773.79, true, null, 0, null, null, null, null, null, 0, true, null, null, null, 9, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2066, 9, 'A5E21B86', '1112819733', null, '2026-12-06', '2026-12-06 18:43:29', '2026-12-06', 339, 339, 'SERVICIO DE CONSULTORIA GERENCIA Y FINANCIERA', 1011, 4860, 1, 'V', 'JES', null, null, 'JES', '2026-12-06 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2067, 4, 'B4B63F44', '1308901536', null, '2026-12-03', '2026-12-06 18:47:51', '2026-12-03', 1785, 1785, 'BOLA COLOR 23 WEI', 1014, 697, 1, 'V', 'JES', null, null, 'JES', '2026-12-06 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2068, 4, 'IMP', 'INV/2026/00318', null, '2026-12-03', '2026-12-09 12:43:49', '2026-12-03', 611, 611, 'compra generada automaticamente para Ingreso 268', 1070, 13522.03, 1, 'V', 'JES', null, null, 'JES', '2026-12-09 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 6, 2026, null, 12, 0, 0, 0, null, null, '268', null, null, null, 40, 9, null, null, 0, 0, 0, 0, 0, 0, 14575.56, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2069, 4, 'B587A28F', '1724008966', null, '2026-11-30', '2026-12-10 13:56:55', '2026-11-30', 1289, 1289, 'SERVICIO DE ARRENDAMIENTO APARTAMENTO 307 VILLAS ALMORETO', 1011, 8000, 1, 'V', 'JES', null, null, 'JES', '2026-12-10 00:00:00', 'V', null, null, null, 12, 5, 357.14, true, null, 0, null, null, null, null, null, 0, true, null, null, null, 1, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2070, 4, 'DA232F51', '1187595724', null, '2026-12-03', '2026-12-10 14:24:26', '2026-12-03', 1595, 1595, 'SERVICIO DE INTERNET DE LA OFIBODEGA 206', 1011, 500, 1, 'V', 'JES', null, null, 'JES', '2026-12-10 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2071, 4, '47386606', '927025614', null, '2026-12-10', '2026-12-10 14:28:00', '2026-12-10', 1499, 1499, 'CUOTA 19/49 DEL LEASING 11250003906', 1011, 5101.76, 1, 'V', 'JES', null, null, 'JES', '2026-12-10 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 2, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2072, 4, 'DEF44AAB', '3312665415', null, '2026-12-04', '2026-12-10 14:39:47', '2026-12-04', 36, 36, 'CUSTODIA Y SERVICIOS ADUANEROS', 1006, 282, 1, 'V', 'JES', null, null, 'JES', '2026-12-10 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2073, 4, 'E72682CA', '497436362', null, '2026-12-04', '2026-12-10 14:42:42', '2026-12-04', 36, 36, 'ALMACENAJE, SERVICIOS ADUSANEROS, MENEJO Y SEGURIDAD', 1006, 455.58, 1, 'V', 'JES', null, null, 'JES', '2026-12-10 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2074, 4, '016FD223', '243168052', null, '2026-12-04', '2026-12-10 14:45:46', '2026-12-04', 36, 36, 'SEGURIDAD, ALMACENAJE, MANEJO Y SERVICIOS ADUANEROS', 1006, 452.63, 1, 'V', 'JES', null, null, 'JES', '2026-12-10 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2075, 4, '2439DA03', '2191804265', null, '2026-12-07', '2026-12-10 14:51:41', '2026-12-07', 341, 341, 'TRASLADO DE 2 VITRINAS HACIA SIQUINALA', 1011, 1800, 1, 'V', 'JES', null, null, 'JES', '2026-12-10 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2076, 5, '34D7B527', '998850716', null, '2026-12-08', '2026-12-10 15:05:42', '2026-12-08', 1279, 1279, 'SERVICIO DE MENSAJERIA', 1011, 1131.79, 1, 'V', 'JES', null, null, 'JES', '2026-12-10 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 1, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 121.26, 50.53, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2077, 9, 'E105644E', '2263107602', null, '2026-12-08', '2026-12-10 15:11:42', '2026-12-08', 1743, 1743, 'REPARACION DE ESTANTERIA', 1011, 1500, 1, 'V', 'JES', null, null, 'JES', '2026-12-10 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2078, 9, '8ED548A4', '616972533', null, '2026-12-08', '2026-12-10 15:15:59', '2026-12-08', 1743, 1743, 'MATERIALES PARA LA REPARACION DE ESTANTEIRAS', 1011, 1000, 1, 'V', 'JES', null, null, 'JES', '2026-12-10 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2079, 9, '53F7463E', '2327203109', null, '2026-12-03', '2026-12-10 15:19:26', '2026-12-03', 1743, 1743, 'SERVICIOS DE INSTALACION DE RODOS, SOLDADURA DE PIEZAS Y ARMADO DE CANALES Y PIEZAS', 1011, 1000, 1, 'V', 'JES', null, null, 'JES', '2026-12-10 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2080, 4, 'IMP', '001-001-000006622', null, '2026-12-02', '2026-12-11 07:43:01', '2026-12-02', 1284, 1284, 'compra generada automaticamente para Ingreso 269', 1070, 8395.69, 1, 'V', 'JES', null, null, 'JES', '2026-12-11 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 6, 2026, null, 12, 0, 0, 0, null, null, '269', null, null, null, 40, 9, null, null, 0, 0, 0, 0, 0, 0, 9716.63, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2081, 4, 'IMP', '292724', null, '2026-11-27', '2026-12-11 08:02:31', '2026-11-27', 1310, 1310, 'compra generada automaticamente para Ingreso 270', 1070, 11912.9, 1, 'V', 'JES', null, null, 'JES', '2026-12-11 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 6, 2026, null, 11, 0, 0, 0, null, null, '270', null, null, null, 40, 9, null, null, 0, 0, 0, 0, 0, 0, 13236.74, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2082, 4, 'BA9B1D8B', '959163951', null, '2026-12-11', '2026-12-14 16:40:46', '2026-12-11', 128, 128, 'SERVICIOS PRESTADOS DURANTE LOS PROCESOS DE IMPORTACION', 1006, 377.21, 1, 'V', 'JES', null, null, 'JES', '2026-12-14 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2083, 4, '95C43689', '3064221060', null, '2026-12-10', '2026-12-14 16:45:52', '2026-12-10', 158, 158, 'RETENEDORES', 1014, 223.79, 1, 'V', 'JES', null, null, 'JES', '2026-12-14 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2084, 4, '78B71643', '2668906537', null, '2026-12-09', '2026-12-14 16:58:23', '2026-12-09', 562, 562, 'SERVICIOS CONTRATADOS DEL NUMERO 5018 1703', 1011, 1650, 1, 'V', 'JES', null, null, 'JES', '2026-12-14 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null)),
  x as (
    insert into public.compras (organizacion_id, localidad_id, numero, tipo_documento, tipo_documento_id, serie, documento, fecha_documento, fecha_ingreso, fecha_vencimiento,
           tipo_tercero, proveedor_id, proveedor_codigo, proveedor_nombre, nit, beneficiario, transaccion_id, descripcion, moneda_id, tipo_cambio, valor_total,
           forma_pago, estado, anulado_por, anulado_en, motivo_anulacion, usuario, mes_presentacion, anio_presentacion, pago_inmediato, dias_credito, factura_original,
           regimen_isr_id, clasificacion_id, galones_super, galones_regular, galones_diesel, exento, retencion, retencion_valor, retencion_formulario, retencion_fecha, orden_compra,
           iva_especial, isr_especial, iva_importacion, turismo_itp, dai, valor_cuenta_ajena,
           origen_anterior, compra_anterior, modulo_factura, numero_cheque, usuario_modifica_anterior, fecha_modifica_anterior, tipo_compra_anterior, poliza_anio, poliza_mes, poliza_numero,
           pct_iva, pct_retencion, propina, fecha_transferencia, clasificacion_pago, usuario_autoriza, tipo_periodo_compra, transaccion_retencion, valor_cambio_anterior,
           documento_anterior, proveedor_anterior, transaccion_anterior, regimen_isr_anterior, fecha_ingreso_anterior, usuario_anula_anterior, fecha_anula_anterior,
           cuenta_bancaria_anterior, transferencia_anterior, banco_anterior, contrasena_anterior, exento_anterior, anio_presentacion_anterior, retencion_valor_anterior, fecha_documento_anterior, fecha_vencimiento_anterior,
           subtotal_anterior, proyecto_anterior, tipo_operacion_anterior, rubro_anterior, tipo_rubro_anterior, cuenta_contable_anterior, centro_costo_anterior, estado_conta_anterior,
           descuentos_anterior, banco_proveedor_anterior, penalizacion_vencimiento_anterior)
    select v_org, l.id, m.compra, case when t.es_recibo then 'RECIBO' else 'FACTURA' end, t.id, m.serie,
           case when m.estado = 'V' and exists (select 1 from public.compras c where c.localidad_id = l.id and c.origen_anterior is null and c.estado = 'ACTIVA'
             and c.tipo_documento = case when t.es_recibo then 'RECIBO' else 'FACTURA' end and upper(coalesce(c.proveedor_codigo, c.proveedor_nombre)) = m.proveedor::text
             and upper(coalesce(c.serie, '')) = coalesce(m.serie, '') and upper(c.documento) = m.documento) then m.documento || ' (MIGRADA)' else m.documento end,
           coalesce(m.fecha_documento, m.fecha_ingreso::date), coalesce(m.fecha_ingreso::date, m.fecha_documento), m.fecha_venc,
           case when m.tipo_compra = 'M' then 'PROVEEDOR PRODUCTOS' else 'PROVEEDOR SERVICIOS' end, p.id, m.proveedor::text,
           upper(coalesce(p.nombre_comercial, 'PROVEEDOR ' || m.proveedor)), p.nit, coalesce(p.beneficiario, upper(p.nombre_comercial)),
           (select x.id from public.transacciones_contables x where x.localidad_id = l.id and x.numero = m.transaccion), m.descripcion, v_gtq, 1, m.valor_total,
           'CHEQUE', case when m.estado = 'A' then 'ANULADA' else 'ACTIVA' end, case when m.estado = 'A' then coalesce(m.usr_anula, 'SISTEMA ANTERIOR') end,
           case when m.estado = 'A' then coalesce(m.f_anula, m.fecha_ingreso) at time zone 'America/Guatemala' end, case when m.estado = 'A' then 'ANULADA EN EL SISTEMA ANTERIOR' end,
           m.usuario, m.mes_pres, m.anio_pres, coalesce(m.pago_inmediato, false),
           case when coalesce(m.pago_inmediato, false) or m.fecha_venc is null then 0 else greatest(m.fecha_venc - coalesce(m.fecha_documento, m.fecha_ingreso::date), 0) end, coalesce(m.original, true),
           (select g.id from public.regimenes_isr g where g.codigo = m.regimen), (select k.id from public.clasificaciones_compra k where k.codigo = m.clasif),
           m.gal_super, m.gal_regular, m.gal_diesel, m.exento, coalesce(m.retencion, false), case when m.retencion then coalesce(m.valor_retencion, 0) else 0 end,
           case when m.retencion then m.formulario end, case when m.retencion then m.fecha_ret end, m.orden_compra,
           m.iva_esp, m.isr_esp, m.iva_imp, m.itp, m.dai, m.cta_ajena,
           'VARIAS', m.compra, m.modulo, m.numero_cheque, m.usr_mod, m.f_mod::date, m.tipo_compra, m.poliza_anio, m.poliza_mes, m.poliza_numero,
           m.pct_iva, m.pct_retencion, m.propina, m.fecha_transf, m.clasif_pago, m.usr_autoriza, m.tipo_periodo, m.trans_ret, m.valor_cambio,
           m.documento_ant, m.proveedor_ant, m.transaccion, m.regimen, m.fecha_ingreso, m.usr_anula, m.f_anula,
           m.cuenta_bancaria, m.transferencia, m.banco, m.contrasena, m.exento_ant, m.anio_pres_ant, m.valor_retencion, m.fecha_doc_ant, m.fecha_venc_ant,
           m.subtotal, m.proyecto, m.tipo_oper, m.rubro, m.tipo_rubro, m.cuenta_cont, m.centro, m.estado_conta, m.descuentos, m.banco_prov, m.penalizacion
    from m
    join public.localidades l on l.organizacion_id = v_org and l.correlativo = m.loc
    left join public.proveedores p on p.localidad_id = l.id and p.codigo = m.proveedor
    left join public.tipos_documento_compra t on t.codigo = m.tipo_doc
    on conflict (localidad_id, origen_anterior, compra_anterior) where origen_anterior is not null do update set
      tipo_documento = excluded.tipo_documento, tipo_documento_id = excluded.tipo_documento_id, serie = excluded.serie, documento = excluded.documento,
      fecha_documento = excluded.fecha_documento, fecha_ingreso = excluded.fecha_ingreso, fecha_vencimiento = excluded.fecha_vencimiento, tipo_tercero = excluded.tipo_tercero,
      proveedor_id = excluded.proveedor_id, proveedor_codigo = excluded.proveedor_codigo, proveedor_nombre = excluded.proveedor_nombre, nit = excluded.nit, beneficiario = excluded.beneficiario,
      transaccion_id = excluded.transaccion_id, descripcion = excluded.descripcion, valor_total = excluded.valor_total, estado = excluded.estado, anulado_por = excluded.anulado_por,
      anulado_en = excluded.anulado_en, motivo_anulacion = excluded.motivo_anulacion, usuario = excluded.usuario, mes_presentacion = excluded.mes_presentacion,
      anio_presentacion = excluded.anio_presentacion, pago_inmediato = excluded.pago_inmediato, dias_credito = excluded.dias_credito, factura_original = excluded.factura_original,
      regimen_isr_id = excluded.regimen_isr_id, clasificacion_id = excluded.clasificacion_id, exento = excluded.exento, retencion = excluded.retencion, retencion_valor = excluded.retencion_valor,
      retencion_formulario = excluded.retencion_formulario, retencion_fecha = excluded.retencion_fecha, orden_compra = excluded.orden_compra,
      iva_especial = excluded.iva_especial, isr_especial = excluded.isr_especial, iva_importacion = excluded.iva_importacion, turismo_itp = excluded.turismo_itp,
      dai = excluded.dai, valor_cuenta_ajena = excluded.valor_cuenta_ajena, modulo_factura = excluded.modulo_factura,
      numero_cheque = excluded.numero_cheque, usuario_modifica_anterior = excluded.usuario_modifica_anterior, fecha_modifica_anterior = excluded.fecha_modifica_anterior,
      tipo_compra_anterior = excluded.tipo_compra_anterior, poliza_anio = excluded.poliza_anio, poliza_mes = excluded.poliza_mes, poliza_numero = excluded.poliza_numero,
      pct_iva = excluded.pct_iva, pct_retencion = excluded.pct_retencion, propina = excluded.propina, fecha_transferencia = excluded.fecha_transferencia,
      clasificacion_pago = excluded.clasificacion_pago, usuario_autoriza = excluded.usuario_autoriza, tipo_periodo_compra = excluded.tipo_periodo_compra,
      transaccion_retencion = excluded.transaccion_retencion, valor_cambio_anterior = excluded.valor_cambio_anterior, documento_anterior = excluded.documento_anterior,
      proveedor_anterior = excluded.proveedor_anterior, transaccion_anterior = excluded.transaccion_anterior, regimen_isr_anterior = excluded.regimen_isr_anterior,
      fecha_ingreso_anterior = excluded.fecha_ingreso_anterior, usuario_anula_anterior = excluded.usuario_anula_anterior, fecha_anula_anterior = excluded.fecha_anula_anterior,
      cuenta_bancaria_anterior = excluded.cuenta_bancaria_anterior, transferencia_anterior = excluded.transferencia_anterior, banco_anterior = excluded.banco_anterior,
      contrasena_anterior = excluded.contrasena_anterior, exento_anterior = excluded.exento_anterior, anio_presentacion_anterior = excluded.anio_presentacion_anterior,
      retencion_valor_anterior = excluded.retencion_valor_anterior, fecha_documento_anterior = excluded.fecha_documento_anterior,
      fecha_vencimiento_anterior = excluded.fecha_vencimiento_anterior, subtotal_anterior = excluded.subtotal_anterior, proyecto_anterior = excluded.proyecto_anterior,
      tipo_operacion_anterior = excluded.tipo_operacion_anterior, rubro_anterior = excluded.rubro_anterior, tipo_rubro_anterior = excluded.tipo_rubro_anterior,
      cuenta_contable_anterior = excluded.cuenta_contable_anterior, centro_costo_anterior = excluded.centro_costo_anterior, estado_conta_anterior = excluded.estado_conta_anterior,
      descuentos_anterior = excluded.descuentos_anterior, banco_proveedor_anterior = excluded.banco_proveedor_anterior,
      penalizacion_vencimiento_anterior = excluded.penalizacion_vencimiento_anterior
    returning (xmax = 0) as nueva, documento like '% (MIGRADA)' as migrada)
  select count(*) filter (where nueva), count(*) filter (where not nueva), count(*) filter (where migrada) into v_n, v_a, v_doc from x;
  alter table public.compras enable trigger compras_preparar;
  perform set_config('fin.migracion', '', true);

  raise notice '%', format('Compras de la organización 4 (parte 1 de 2): %s nuevas, %s actualizadas.%s%s%s%s',
    v_n, v_a,
    case when v_ren > 0 then format(' %s compras registradas en el sistema pasaron a números después de las migradas.', v_ren) else '' end,
    case when v_prov > 0 then format(' %s proveedores creados (no venían en ACT_PROVEEDORES).', v_prov) else '' end,
    case when v_reg > 0 then format(' %s regímenes ISR creados.', v_reg) else '' end,
    case when v_doc > 0 then format(' %s documentos ya registrados en el sistema llevan « (MIGRADA)».', v_doc) else '' end);
end;
$compras$;
