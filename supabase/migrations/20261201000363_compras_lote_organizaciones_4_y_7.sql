-- Lote del 18-11 al 01-12-2026 («Datos Tecnoasla - AAPOS del 18-11-2026 al 01-12-2026»): mismo proceso del script 229, solo con los registros de este lote.
-- Script 363 · parte 0 de 2: columnas nuevas de compras y clasificaciones de compras (ACT_CLASIFICACIONES_COMPRAS.xlsx, 11).
-- Se ejecuta UNA vez, antes de las partes 1 a 2. Si la tabla de compras está ocupada por otra consulta, falla a los 20 segundos.
set lock_timeout = '20s';
-- Columnas del sistema anterior (las de los scripts 89 y 198 y, nuevas, las de este archivo).
alter table public.compras add column if not exists modulo_factura integer;
alter table public.compras add column if not exists numero_cheque text;
alter table public.compras add column if not exists usuario_modifica_anterior text;
alter table public.compras add column if not exists fecha_modifica_anterior date;
alter table public.compras add column if not exists tipo_compra_anterior text;
alter table public.compras add column if not exists poliza_anio integer;
alter table public.compras add column if not exists poliza_mes integer;
alter table public.compras add column if not exists poliza_numero integer;
alter table public.compras add column if not exists pct_iva numeric;
alter table public.compras add column if not exists pct_retencion numeric;
alter table public.compras add column if not exists propina numeric;
alter table public.compras add column if not exists fecha_transferencia date;
alter table public.compras add column if not exists clasificacion_pago integer;
alter table public.compras add column if not exists usuario_autoriza text;
alter table public.compras add column if not exists tipo_periodo_compra text;
alter table public.compras add column if not exists transaccion_retencion integer;
alter table public.compras add column if not exists valor_cambio_anterior numeric;
alter table public.compras add column if not exists origen_anterior text;
alter table public.compras add column if not exists compra_anterior integer;
alter table public.compras add column if not exists documento_anterior text;
alter table public.compras add column if not exists proveedor_anterior integer;
alter table public.compras add column if not exists transaccion_anterior integer;
alter table public.compras add column if not exists regimen_isr_anterior integer;
alter table public.compras add column if not exists fecha_ingreso_anterior timestamp;
alter table public.compras add column if not exists usuario_anula_anterior text;
alter table public.compras add column if not exists fecha_anula_anterior timestamp;
alter table public.compras add column if not exists cuenta_bancaria_anterior text;
alter table public.compras add column if not exists transferencia_anterior text;
alter table public.compras add column if not exists banco_anterior integer;
alter table public.compras add column if not exists contrasena_anterior text;
alter table public.compras add column if not exists exento_anterior numeric;
alter table public.compras add column if not exists anio_presentacion_anterior integer;
alter table public.compras add column if not exists retencion_valor_anterior numeric;
alter table public.compras add column if not exists fecha_documento_anterior text;
alter table public.compras add column if not exists fecha_vencimiento_anterior text;
alter table public.compras add column if not exists descuentos_anterior numeric;
alter table public.compras add column if not exists subtotal_anterior numeric;
alter table public.compras add column if not exists proyecto_anterior integer;
alter table public.compras add column if not exists tipo_operacion_anterior integer;
alter table public.compras add column if not exists rubro_anterior integer;
alter table public.compras add column if not exists tipo_rubro_anterior text;
alter table public.compras add column if not exists cuenta_contable_anterior text;
alter table public.compras add column if not exists centro_costo_anterior text;
alter table public.compras add column if not exists estado_conta_anterior text;
alter table public.compras add column if not exists banco_proveedor_anterior integer;
alter table public.compras add column if not exists penalizacion_vencimiento_anterior numeric;
create unique index if not exists compras_origen_anterior_uk on public.compras (localidad_id, origen_anterior, compra_anterior) where origen_anterior is not null;

-- Clasificaciones de compras: catálogo común a todas las organizaciones (script 93). Se completan tipo, columna, reporte de facturas y
-- siglas donde no tengan; «libro de compras» y «aplica IVA» no se cambian (los usan las demás organizaciones): si difieren se informa.
alter table public.clasificaciones_compra add column if not exists tipo text;
alter table public.clasificaciones_compra add column if not exists columna text;
alter table public.clasificaciones_compra add column if not exists incluir_reporte_facturas boolean;
do $clasif$
declare v_n int := 0; v_dif text;
begin
  with m (codigo, nombre, libro, aplica_iva, tipo, columna, reporte, siglas) as (values
    (1::integer, 'NO IVA - NO LC'::text, false::boolean, false::boolean, 'N'::text, 'N'::text, false::boolean, null::text),
    (2, 'SERVICIOS', true, true, 'S', 'S', true, 'SER'),
    (3, 'BIENES EXENTOS', true, false, 'X', 'X', true, 'EXE'),
    (4, 'BIENES', true, true, 'B', 'B', true, 'COM'),
    (5, 'COMBUSTIBLES', true, true, 'C', 'C', true, 'GAS'),
    (6, 'SERVICIOS EXENTOS', true, false, 'E', 'E', true, 'EXE'),
    (7, 'COMPRAS MEDICAS', true, true, 'M', 'M', true, 'CME'),
    (8, 'GASTO NO DEDUCIBLE', true, false, 'N', 'N', false, 'GND'),
    (9, 'IMPORTACIONES', true, false, 'I', 'I', true, 'IMP'),
    (10, 'PEQUEÑO CONTRIBUYENTE', true, false, 'P', 'P', true, 'FPQ'),
    (11, 'EXENTOS IMPORTACION', true, false, 'B', null, false, 'IMPE')),
  nuevos as (
    insert into public.clasificaciones_compra (codigo, nombre, siglas, libro_compras, aplica_iva, tipo, columna, incluir_reporte_facturas)
    select m.codigo, m.nombre, case when upper(m.siglas) ~ '^[A-Z0-9]{1,6}$' then upper(m.siglas) end, coalesce(m.libro, true), coalesce(m.aplica_iva, true), m.tipo, m.columna, m.reporte
    from m where not exists (select 1 from public.clasificaciones_compra k where k.codigo = m.codigo)
      and not exists (select 1 from public.clasificaciones_compra k where upper(k.nombre) = upper(m.nombre))
    returning 1)
  select count(*) into v_n from nuevos;
  update public.clasificaciones_compra k set tipo = coalesce(k.tipo, m.tipo), columna = coalesce(k.columna, m.columna),
    incluir_reporte_facturas = coalesce(k.incluir_reporte_facturas, m.reporte),
    siglas = coalesce(k.siglas, case when upper(m.siglas) ~ '^[A-Z0-9]{1,6}$' then upper(m.siglas) end)
  from (values
    (1::integer, 'N'::text, 'N'::text, false::boolean, null::text),
    (2, 'S', 'S', true, 'SER'),
    (3, 'X', 'X', true, 'EXE'),
    (4, 'B', 'B', true, 'COM'),
    (5, 'C', 'C', true, 'GAS'),
    (6, 'E', 'E', true, 'EXE'),
    (7, 'M', 'M', true, 'CME'),
    (8, 'N', 'N', false, 'GND'),
    (9, 'I', 'I', true, 'IMP'),
    (10, 'P', 'P', true, 'FPQ'),
    (11, 'B', null, false, 'IMPE')) as m (codigo, tipo, columna, reporte, siglas)
  where k.codigo = m.codigo;
  select string_agg(format('%s %s (libro %s, IVA %s)', k.codigo, k.nombre, case when m.libro then 'S' else 'N' end, case when m.aplica_iva then 'S' else 'N' end), '; ') into v_dif
  from public.clasificaciones_compra k join (values
    (1::integer, false::boolean, false::boolean),
    (2, true, true),
    (3, true, false),
    (4, true, true),
    (5, true, true),
    (6, true, false),
    (7, true, true),
    (8, true, false),
    (9, true, false),
    (10, true, false),
    (11, true, false)) as m (codigo, libro, aplica_iva) on m.codigo = k.codigo
  where k.libro_compras is distinct from m.libro or k.aplica_iva is distinct from m.aplica_iva;
  raise notice '%', format('Clasificaciones de compras: %s nuevas.%s', v_n,
    case when v_dif is not null then ' En el sistema de Tecnoalsa/AAPOS estas tienen otro «libro de compras» o «aplica IVA» (no se cambian; revísalas en Compras · Catálogos): ' || v_dif || '.' else '' end);
end;
$clasif$;
notify pgrst, 'reload schema';

-- Lote del 18-11 al 01-12-2026 («Datos Tecnoasla - AAPOS del 18-11-2026 al 01-12-2026»): mismo proceso del script 229, solo con los registros de este lote.
-- Script 363 · parte 1 de 2 · Organización 4 (TECNOALSA): compras (ACT_COMPRAS.xlsx), 38 compras (de 4-01 2017 a 4-01 2054).
-- Se ejecuta después de la parte 0 y del script 362 (proveedores). Se puede ejecutar de nuevo: la segunda vez solo actualiza.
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
  --    (4-01 hasta 2054), para que cada compra migrada conserve su número.
  for v_l in select l.id, x.maximo from (values (1, 2054)) as x(loc, maximo)
             join public.localidades l on l.organizacion_id = v_org and l.correlativo = x.loc loop
    update public.compras c set numero = greatest((select coalesce(max(numero), 0) from public.compras where localidad_id = v_l.id), v_l.maximo) + q.fila
    from (select id, row_number() over (order by numero) as fila from public.compras
          where localidad_id = v_l.id and (origen_anterior is null or origen_anterior <> 'VARIAS') and numero <= v_l.maximo) q
    where c.id = q.id;
    get diagnostics v_k = row_count; v_ren := v_ren + v_k;
  end loop;

  -- b) Regímenes ISR y proveedores que usan las compras y no existen: se crean (el proveedor, para revisarlo).
  insert into public.regimenes_isr (codigo, nombre)
  select x.c, 'RÉGIMEN ISR ' || x.c || ' (CREADO AL MIGRAR PROVEEDORES)' from unnest(array[1, 2, 3, 4, 6, 8]) as x(c)
  where not exists (select 1 from public.regimenes_isr g where g.codigo = x.c);
  get diagnostics v_reg = row_count;
  insert into public.proveedores (organizacion_id, localidad_id, codigo, nombre_comercial, concepto_gastos, pendiente_revisar)
  select v_org, l.id, x.codigo, case when x.codigo = 999999 then 'SIN PROVEEDOR ASIGNADO' else 'PROVEEDOR ' || x.codigo || ' (CREADO AL MIGRAR COMPRAS)' end, 'POR DEFINIR', true
  from (values (1, 1781), (1, 151), (1, 1743), (1, 1499), (1, 1598), (1, 1324), (1, 1278), (1, 562), (1, 128), (1, 1782), (1, 1713), (1, 341), (1, 133), (1, 350), (1, 472), (1, 1349), (1, 617), (1, 1315), (1, 1783), (1, 1784), (1, 409), (1, 339), (1, 36), (1, 651), (1, 436), (1, 526), (1, 99), (1, 1329)) as x(loc, codigo)
  join public.localidades l on l.organizacion_id = v_org and l.correlativo = x.loc
  where not exists (select 1 from public.proveedores p where p.localidad_id = l.id and p.codigo = x.codigo);
  get diagnostics v_prov = row_count;

  -- c) Las compras. ESTADO V/A = ACTIVA/ANULADA; TIPO_COMPRA M/V = proveedor de productos/servicios; quetzales con cambio 1
  --    (VALOR_CAMBIO queda en valor_cambio_anterior); FECHA_ESTIMADA_PAGO = fecha de vencimiento; CALCULAR_RETENCION S/N.
  --    IVA_ESPECIAL, ISR_ESPECIAL, IVA_IMPORTACION, ITP (turismo), DAI y VALOR_CTA_AJENA van a sus columnas.
  --    Documento que ya tiene otra compra vigente registrada en el sistema (p. ej. cargada de la SAT): se le agrega « (MIGRADA)».
  with m (loc, compra, tipo_doc, serie, documento, documento_ant, fecha_documento, fecha_ingreso, fecha_venc, proveedor, proveedor_ant, descripcion, transaccion, valor_total, valor_cambio, estado, usuario, usr_anula, f_anula, usr_mod, f_mod, tipo_compra, poliza_anio, poliza_mes, poliza_numero, pct_iva, pct_retencion, valor_retencion, retencion, formulario, exento, exento_ant, propina, transferencia, fecha_transf, banco, clasif_pago, original, contrasena, cuenta_bancaria, numero_cheque, regimen, anio_pres, anio_pres_ant, mes_pres, gal_super, gal_regular, gal_diesel, trans_ret, fecha_ret, orden_compra, usr_autoriza, tipo_periodo, pago_inmediato, modulo, clasif, fecha_doc_ant, fecha_venc_ant, iva_esp, isr_esp, iva_imp, itp, dai, cta_ajena, subtotal, proyecto, tipo_oper, rubro, tipo_rubro, cuenta_cont, centro, estado_conta, descuentos, banco_prov, penalizacion) as (values
      (1::integer, 2017::integer, 11::integer, '415087'::text, '583289'::text, null::text, '2026-10-01'::date, '2026-11-18 18:59:39'::timestamp, '2026-10-01'::date, 1781::integer, 1781::integer, 'SERVICIOS DE CAPACITACION EN LA UNIVERSIDAD POR VALOR DE 821.43 CON UNA TC 7.79'::text, 1011::integer, 6398.94::numeric, 1::numeric, 'V'::text, 'JES'::text, null::text, null::timestamp, 'JES'::text, '2026-11-18 00:00:00'::timestamp, 'V'::text, null::integer, null::integer, null::integer, 0::numeric, 5::numeric, 0::numeric, false::boolean, null::text, 6398.94::numeric, null::numeric, null::numeric, null::text, null::date, null::integer, 0::integer, true::boolean, null::text, null::text, null::text, 8::integer, 2026::integer, null::integer, 10::integer, 0::numeric, 0::numeric, 0::numeric, null::integer, null::date, null::text, null::text, 'C'::text, true::boolean, 10::integer, 2::integer, null::text, null::text, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::integer, 0::integer, null::integer, null::text, null::text, null::text, 'N'::text, 0::numeric, null::integer, null::numeric),
      (1, 2018, 4, '821716845', '375079659', null, '2026-11-17', '2026-11-22 08:15:13', '2026-11-17', 151, 151, 'CONSUMO DE ELECTRIXIDAD DEL 17/10 L 17/11', 1011, 477.03, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 8, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2019, 9, '7456525C', '4274668642', null, '2026-11-03', '2026-11-22 08:32:21', '2026-11-03', 1743, 1743, 'BASE DEHORNO Y REPARACION DE PIEZAS EN BODEGA 206', 1011, 1425, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2020, 4, 'B6A9C597', '3999679476', null, '2026-11-05', '2026-11-22 08:38:03', '2026-11-05', 1499, 1499, 'CUOTA 18 DE 49 DEL LEASING 11250003906', 1011, 5101.76, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 2, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2021, 4, '52E8370C', '2748469005', null, '2026-11-09', '2026-11-22 08:50:06', '2026-11-09', 1598, 1598, 'BUSHING DE ACERO INOXIDABLE', 1014, 100, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 1, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2022, 9, '93EE78C3', '333596483', null, '2026-11-09', '2026-11-22 08:56:05', '2026-11-09', 1324, 1324, 'SERVICIOS PROFECIONALES DE CARACTER JURIDICO', 1011, 2100, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2023, 5, 'E6FC3E79', '3946335218', null, '2026-11-22', '2026-11-22 08:59:53', '2026-11-22', 1278, 1278, 'SERVICIOS DE LIMPIEZA DE LA 1RA QUINCENA DE NOVIEMBRE', 1011, 1556.21, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 1, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 166.74, 69.47, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2024, 4, '0CCB5492', '2734770261', null, '2026-11-05', '2026-11-22 09:05:52', '2026-11-05', 562, 562, 'SERVICIOS CONTRATADOS AL NUMERO 2506 6400', 1011, 1330, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2025, 4, '858E413C', '0278939674', null, '2026-11-09', '2026-11-22 09:09:45', '2026-11-09', 562, 562, 'SERVICIOS CONTRATADOS AL NUMERO 5018 1703 Y LAS CUOTAS CORRESPONDIENTES A LA COMPRA DE LOS CELULARES', 1011, 1650, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2026, 4, '751861D0', '3450030159', null, '2026-11-09', '2026-11-22 09:24:30', '2026-11-09', 128, 128, 'SERVICIOS PRESTADOS DURANTE PROCESOS DE IMPORTACION', 1006, 1416.51, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 640.45, 0, 485.19, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2027, 4, '46B5F28D', '3352577610', null, '2026-11-10', '2026-11-22 09:37:38', '2026-11-10', 1782, 1782, 'ORINGS 403,411 Y 422', 1014, 1552, 1, 'V', 'JES', null, null, 'JES', '2026-11-23 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2028, 4, '31F5C46D', '1318995910', null, '2026-11-10', '2026-11-22 09:43:32', '2026-11-10', 1713, 1713, 'PRIMA DE SEGURO F-340110 DE TRANSPORTE', 1011, 310.24, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2029, 4, 'D8A3A00B', '2328971512', null, '2026-11-11', '2026-11-22 09:51:26', '2026-11-11', 341, 341, 'SERVICIO DE TRANSPORTE DE HORNO A LA PANADERIA LA BERNA', 1011, 1200, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2030, 4, 'D0BCEE8B', '3279241503', null, '2026-11-11', '2026-11-22 17:44:28', '2026-11-11', 133, 133, 'UTILES DE OFICINA', 1014, 472.4, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2031, 4, 'CC3FDD67', '2033861574', null, '2026-11-11', '2026-11-22 17:48:16', '2026-11-11', 350, 350, 'CONTACTOR NXC 18 220V 60HZ', 1014, 330, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2032, 4, '8BD524AD', '2663727775', null, '2026-11-13', '2026-11-22 17:52:58', '2026-11-13', 128, 128, 'SERVICIOS PRESTADOS DURANTE PROCESOS DE IMPORTACIONES', 1006, 2697.51, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2033, 4, 'A94860BB', '2473478477', null, '2026-11-15', '2026-11-22 17:59:24', '2026-11-15', 341, 341, 'TRANSPORTE DE CAMARAS A SUPER FRESH SAN CRISTIBAL', 1011, 600, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2034, 4, '9D03437B', '1982482424', null, '2026-11-16', '2026-11-22 18:05:02', '2026-11-16', 472, 472, 'SIEMENS GUARDAMOTOR', 1014, 695.32, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2035, 4, '26184ED9', '959163951', null, '2026-11-16', '2026-11-22 18:08:06', '2026-11-16', 128, 128, 'SERVICIOS PRESTADOS DURANTE POROCESOS DE IMPORTACION', 1006, 1942.37, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 939.63, 0, 711.84, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2036, 4, '6D612B1B', '66408212', null, '2026-11-17', '2026-11-22 18:14:25', '2026-11-17', 128, 128, 'SERVICIOS PRESTADOS DURANTE LOS PROCESOS DE IMPORTACIONES', 1006, 349.04, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 58.11, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2037, 4, 'AC03FD72', '2012038004', null, '2026-11-18', '2026-11-22 18:21:12', '2026-11-18', 350, 350, 'RELE DE 8 PINES Y BASE DE 8 PINES', 1014, 195, 1, 'V', 'JES', null, null, 'JES', '2026-11-22 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2038, 4, 'IMP', 'F2026/293', null, '2026-11-19', '2026-11-23 08:57:34', '2026-11-19', 1349, 1349, 'compra generada automaticamente para Ingreso 263', 1070, 5289.14, 1, 'V', 'JES', null, null, 'JES', '2026-11-23 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 6, 2026, null, 11, 0, 0, 0, null, null, '263', null, null, null, 40, 9, null, null, 0, 0, 0, 0, 0, 0, 5401.14, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2039, 4, 'IMP', 'F1301/E', null, '2026-11-20', '2026-11-23 09:31:14', '2026-11-20', 617, 617, 'compra generada automaticamente para Ingreso 264', 1070, 13147.94, 1, 'V', 'JES', null, null, 'JES', '2026-11-23 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 6, 2026, null, 11, 0, 0, 0, null, null, '264', null, null, null, 40, 9, null, null, 0, 0, 0, 0, 0, 0, 14189.32, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2040, 4, 'IMP', 'GTLZR00002434', null, '2026-11-20', '2026-11-23 09:56:21', '2026-11-20', 1315, 1315, 'compra generada automaticamente para Ingreso 265', 1070, 4392.91, 1, 'V', 'JES', null, null, 'JES', '2026-11-23 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 6, 2026, null, 11, 0, 0, 0, null, null, '265', null, null, null, 40, 9, null, null, 0, 0, 0, 0, 0, 0, 4652.67, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2041, 4, 'IMP', 'CFDI FOLIO 3165', null, '2026-11-21', '2026-11-23 10:36:14', '2026-11-21', 1783, 1783, 'compra generada automaticamente para Ingreso 266', 1070, 2732.29, 1, 'V', 'JES', null, null, 'JES', '2026-11-23 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 6, 2026, null, 11, 0, 0, 0, null, null, '266', null, null, null, 40, 9, null, null, 0, 0, 0, 0, 0, 0, 3477.19, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2042, 4, '46BC204F', '493899194', null, '2026-10-15', '2026-11-24 11:43:06', '2026-11-15', 1784, 1784, 'COMPRA DE UNA CASA Y DEL TERRENO ASOCIADO A LA MISMA DE 124M2 EN LA INMOVILIARIA TERRAMONT SAN JOSE SOCIEDAD ANONIMA', 1014, 928450, 1, 'V', 'JES', null, null, 'JES', '2026-11-24 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 10, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2043, 4, 'AB07DE01', '2798732350', null, '2026-10-15', '2026-11-24 12:11:55', '2026-10-15', 1784, 1784, 'COUTA 1/92 CORRESPONDIENE AL VALOR DE LAS AREAS COMUNES DEL CONDOMINIO', 1011, 50, 1, 'V', 'JES', null, null, 'JES', '2026-11-24 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 10, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2044, 4, '61FE96B9', '4151594590', null, '2026-11-23', '2026-11-24 12:23:07', '2026-11-23', 409, 409, 'LICENCIAMIENTO DE POWERBOT BASIC MENSUAL POR VALOR DE 88.48 DOLARES CON UNA TC DE 7.64059', 1011, 676.04, 1, 'V', 'JES', null, null, 'JES', '2026-11-24 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2045, 9, '0343CFAF', '1037520295', null, '2026-11-25', '2026-11-26 07:08:18', '2026-11-25', 339, 339, 'SERVICIO DE REVISION Y REGISTRO CONTABLE', 1011, 5500, 1, 'V', 'JES', null, null, 'JES', '2026-11-26 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2046, 4, '93B9744D', '2560446038', null, '2026-11-16', '2026-11-27 06:41:54', '2026-11-16', 36, 36, 'CUSTODIA, ALMACENAJE Y SERVICIOS ADUANEROS DURANTE PROCESOS DE IMPORTACION', 1006, 283.39, 1, 'V', 'JES', null, null, 'JES', '2026-11-27 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2047, 4, '720D5DF7', '759776199', null, '2026-11-17', '2026-11-27 06:47:46', '2026-11-17', 651, 651, 'GUANTES DE LONA Y PIEL ENGUATADOS PARA ALTAS TEMPERATURAS', 1014, 4750, 1, 'V', 'JES', null, null, 'JES', '2026-11-27 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2048, 4, '4AAF16F8', '2603238664', null, '2026-11-19', '2026-11-27 06:53:26', '2026-11-19', 436, 436, 'SERVICIOS PRESTADOS DURANTE PROCESOS DE IMPORTACION', 1006, 650, 1, 'V', 'JES', null, null, 'JES', '2026-11-27 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2049, 4, 'BOO3D423', '2507427189', null, '2026-11-19', '2026-11-27 06:56:35', '2026-11-19', 526, 526, 'RODO POR CAPACIDAD DE 330 LBS GIRATOTIO RUEDA DE NYLON Y RODO POR CAPACIDAD DE 310 LBS', 1014, 1962.12, 1, 'V', 'JES', null, null, 'JES', '2026-11-27 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2050, 4, '9B81F486', '3408612970', null, '2026-11-19', '2026-11-27 07:05:50', '2026-11-19', 99, 99, 'SERVICIO CELULAR DEL NUMERO 4008 0300', 1011, 290, 1, 'V', 'JES', null, null, 'JES', '2026-11-27 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2051, 4, '63D5E28E', '3334687683', null, '2026-11-19', '2026-11-27 07:10:32', '2026-11-19', 99, 99, 'SERVICIO CELULAR DEL NUMERO 5202 1846', 1011, 175, 1, 'V', 'JES', null, null, 'JES', '2026-11-27 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2052, 4, '2A2E3781', '2058765702', null, '2026-11-19', '2026-11-27 07:17:01', '2026-11-19', 99, 99, 'SERVICIO CELULAR DEL NUMERO 5908 8664', 1011, 175, 1, 'V', 'JES', null, null, 'JES', '2026-11-27 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2053, 4, '36AEB612', '4199435340', null, '2026-11-05', '2026-11-30 12:20:29', '2026-11-05', 1329, 1329, 'VINIL ARLON PARA CONFECCION DE PUBLICIDAD', 1014, 144, 1, 'V', 'JES', null, null, 'JES', '2026-11-30 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null),
      (1, 2054, 9, '04F874DC', '954746831', null, '2026-11-30', '2026-11-30 12:37:21', '2026-11-30', 1743, 1743, 'FABRICACION DE ESTANTERIA DE 17 ESPACIOS', 1014, 5625, 1, 'V', 'JES', null, null, 'JES', '2026-11-30 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 0, 0, null, null, null, null, 'N', 0, null, null)),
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

-- Lote del 18-11 al 01-12-2026 («Datos Tecnoasla - AAPOS del 18-11-2026 al 01-12-2026»): mismo proceso del script 229, solo con los registros de este lote.
-- Script 363 · parte 2 de 2 · Organización 7 (AAPOS): compras (ACT_COMPRAS.xlsx), 60 compras (de 7-01 2109 a 7-01 2168).
-- Se ejecuta después de la parte 0 y del script 362 (proveedores). Se puede ejecutar de nuevo: la segunda vez solo actualiza.
-- Si la tabla de compras está ocupada por otra consulta, falla a los 20 segundos en vez de quedarse esperando.
set lock_timeout = '20s';

do $compras$
declare
  v_org bigint; v_gtq bigint; v_l record; v_n int := 0; v_a int := 0; v_ren int := 0; v_k int; v_prov int := 0; v_reg int := 0; v_doc int := 0;
begin
  select id into v_org from public.organizaciones where codigo::text = '7';
  if v_org is null then raise exception 'No existe la organización 7: ejecuta antes el script 221.'; end if;
  select id into v_gtq from public.monedas where iso = 'GTQ';
  -- Carga de datos históricos: los períodos fiscales cerrados no la bloquean.
  perform set_config('fin.migracion', 'si', true);
  -- La numeración y el estado vienen del archivo: el trigger que los asigna se suspende durante la carga.
  alter table public.compras disable trigger compras_preparar;

  -- a) Las compras que no vienen del sistema anterior pasan a números después del último del archivo
  --    (7-01 hasta 2168), para que cada compra migrada conserve su número.
  for v_l in select l.id, x.maximo from (values (1, 2168)) as x(loc, maximo)
             join public.localidades l on l.organizacion_id = v_org and l.correlativo = x.loc loop
    update public.compras c set numero = greatest((select coalesce(max(numero), 0) from public.compras where localidad_id = v_l.id), v_l.maximo) + q.fila
    from (select id, row_number() over (order by numero) as fila from public.compras
          where localidad_id = v_l.id and (origen_anterior is null or origen_anterior <> 'VARIAS') and numero <= v_l.maximo) q
    where c.id = q.id;
    get diagnostics v_k = row_count; v_ren := v_ren + v_k;
  end loop;

  -- b) Regímenes ISR y proveedores que usan las compras y no existen: se crean (el proveedor, para revisarlo).
  insert into public.regimenes_isr (codigo, nombre)
  select x.c, 'RÉGIMEN ISR ' || x.c || ' (CREADO AL MIGRAR PROVEEDORES)' from unnest(array[3, 4, 8, 9]) as x(c)
  where not exists (select 1 from public.regimenes_isr g where g.codigo = x.c);
  get diagnostics v_reg = row_count;
  insert into public.proveedores (organizacion_id, localidad_id, codigo, nombre_comercial, concepto_gastos, pendiente_revisar)
  select v_org, l.id, x.codigo, case when x.codigo = 999999 then 'SIN PROVEEDOR ASIGNADO' else 'PROVEEDOR ' || x.codigo || ' (CREADO AL MIGRAR COMPRAS)' end, 'POR DEFINIR', true
  from (values (1, 66), (1, 238), (1, 323), (1, 759), (1, 183), (1, 749), (1, 804), (1, 437), (1, 80), (1, 187), (1, 624), (1, 61), (1, 549), (1, 805), (1, 417), (1, 327), (1, 806), (1, 807), (1, 719), (1, 808), (1, 809), (1, 810), (1, 811), (1, 614), (1, 670), (1, 34), (1, 72), (1, 85), (1, 65), (1, 73), (1, 408), (1, 20), (1, 690), (1, 57), (1, 32), (1, 382), (1, 33), (1, 732), (1, 623), (1, 50), (1, 63), (1, 821), (1, 42), (1, 822), (1, 23), (1, 27), (1, 152), (1, 208), (1, 816)) as x(loc, codigo)
  join public.localidades l on l.organizacion_id = v_org and l.correlativo = x.loc
  where not exists (select 1 from public.proveedores p where p.localidad_id = l.id and p.codigo = x.codigo);
  get diagnostics v_prov = row_count;

  -- c) Las compras. ESTADO V/A = ACTIVA/ANULADA; TIPO_COMPRA M/V = proveedor de productos/servicios; quetzales con cambio 1
  --    (VALOR_CAMBIO queda en valor_cambio_anterior); FECHA_ESTIMADA_PAGO = fecha de vencimiento; CALCULAR_RETENCION S/N.
  --    IVA_ESPECIAL, ISR_ESPECIAL, IVA_IMPORTACION, ITP (turismo), DAI y VALOR_CTA_AJENA van a sus columnas.
  --    Documento que ya tiene otra compra vigente registrada en el sistema (p. ej. cargada de la SAT): se le agrega « (MIGRADA)».
  with m (loc, compra, tipo_doc, serie, documento, documento_ant, fecha_documento, fecha_ingreso, fecha_venc, proveedor, proveedor_ant, descripcion, transaccion, valor_total, valor_cambio, estado, usuario, usr_anula, f_anula, usr_mod, f_mod, tipo_compra, poliza_anio, poliza_mes, poliza_numero, pct_iva, pct_retencion, valor_retencion, retencion, formulario, exento, exento_ant, propina, transferencia, fecha_transf, banco, clasif_pago, original, contrasena, cuenta_bancaria, numero_cheque, regimen, anio_pres, anio_pres_ant, mes_pres, gal_super, gal_regular, gal_diesel, trans_ret, fecha_ret, orden_compra, usr_autoriza, tipo_periodo, pago_inmediato, modulo, clasif, fecha_doc_ant, fecha_venc_ant, iva_esp, isr_esp, iva_imp, itp, dai, cta_ajena, subtotal, proyecto, tipo_oper, rubro, tipo_rubro, cuenta_cont, centro, estado_conta, descuentos, banco_prov, penalizacion) as (values
      (1::integer, 2109::integer, 9::integer, 'E0E2466B'::text, '1390626323'::text, null::text, '2026-11-18'::date, '2026-11-18 10:58:08'::timestamp, '2026-11-18'::date, 66::integer, 66::integer, 'SERVICIO DE TRANSPORTE DE DONACION DE BOFASA VILLA CANALES PARA MR. BODEGUITAS ZONA 13'::text, 1103::integer, 1300::numeric, 1::numeric, 'V'::text, 'HEM'::text, null::text, null::timestamp, 'HEM'::text, '2026-11-18 00:00:00'::timestamp, 'V'::text, null::integer, null::integer, null::integer, 0::numeric, 5::numeric, 0::numeric, false::boolean, null::text, 0::numeric, null::numeric, null::numeric, null::text, null::date, null::integer, 0::integer, true::boolean, null::text, null::text, null::text, 4::integer, 2026::integer, null::integer, 11::integer, 0::numeric, 0::numeric, 0::numeric, null::integer, null::date, null::text, null::text, 'C'::text, true::boolean, 10::integer, 10::integer, null::text, null::text, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 1::integer, 2::integer, 21202::integer, 'E'::text, '5201'::text, '52010113'::text, 'N'::text, 0::numeric, null::integer, null::numeric),
      (1, 2110, 4, 'EFE6FA09', '593120686', null, '2026-11-17', '2026-11-18 11:01:00', '2026-11-17', 238, 238, 'POR LA ELABORACION DE LAMINAS VARIOS TAMAÑOS PARA COLOCAR EN LOS AGRADECIMIENTOS RIFA 2026', 1103, 3025.5, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-18 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 3, 21101, 'E', '5201', '52010112', 'N', 0, null, null),
      (1, 2111, 4, 'BF8A3192', '3037940630', null, '2026-11-17', '2026-11-18 11:21:28', '2026-11-17', 238, 238, 'ELABORACION DE 121 PLAQUITAS 2X5CM 84, 2X7.5CM 20 Y 2X10CM 17 PARA COLOCAR EN LOS AGRADECIMIENTOS RIFA 2026', 1103, 2178, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-18 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 21101, 'E', '5201', '52010112', 'N', 0, null, null),
      (1, 2112, 4, '56BA85B1', '3789375399', null, '2026-11-02', '2026-11-18 11:35:56', '2026-11-02', 323, 323, 'SERVICIOS DE HOSTING WEB,FIREWALL,SERVICIOS Y SOPORTE TECNICO EN WEB POR EL MES DE NOVIEMBRE 2026', 1103, 2150, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-18 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 20802, 'E', '5201', '52010109', 'N', 0, null, null),
      (1, 2113, 4, 'B4DDC65D', '3704899965', null, '2026-11-12', '2026-11-18 12:00:29', '2026-11-12', 759, 759, 'ELABORACION HERMANO PEDRO ESPECIAL RESINA EN TAMAÑOS PEQUEÑO, MEDIANO Y GRANDE CON SUS BASES EN MADERA', 1103, 34300, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-18 00:00:00', 'V', null, null, null, 12, 5, 1543.75, true, null, 0, null, null, null, null, null, 0, true, null, null, null, 9, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 3, 21101, 'E', '5201', '52010112', 'N', 0, null, null),
      (1, 2114, 4, '54D76724', '2520796627', null, '2026-11-06', '2026-11-18 12:40:40', '2026-11-06', 183, 183, 'POR EL ARRENDAMIENTO DE BODEGA Z04126 DEL 06/11/2026 AL 05/12/2026', 1103, 1888, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-18 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 21401, 'E', '5201', '52010116', 'N', 0, null, null),
      (1, 2115, 4, '26B074C3', '226840256', null, '2026-11-16', '2026-11-18 13:07:58', '2026-11-16', 183, 183, 'POR VALOR DE MORA EN EL PAGO DE RENTA DE BODEGA Z04126 AL 16/11/2026', 1103, 91.2, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-18 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 21401, 'E', '5201', '52010116', 'N', 0, null, null),
      (1, 2116, 4, 'EDAA9D70', '1458979247', null, '2026-11-17', '2026-11-18 14:30:08', '2026-11-17', 749, 749, 'EXTRACCION DE DESECHOS Y TRALADO DE MATERIAL DEL MUSEO DE ARTE COLONIAL PARA EL BOTADERO ***CONVENIO***', 1103, 1500, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-18 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 22401, 'E', '5201', '52010326', 'N', 0, null, null),
      (1, 2117, 4, '7B258783', '139084150', null, '2026-11-17', '2026-11-18 14:35:46', '2026-11-17', 804, 804, 'POR LA ELAVORACION DE 24 ALMUERZOS PARA ACTIVIDAD DEL MUSEO EL DÍA 20/11/2026 ***CONVENIO***', 1103, 1440, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-18 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 22401, 'E', '5201', '52010326', 'N', 0, null, null),
      (1, 2118, 4, '3EC0734F', '3264627983', null, '2026-11-11', '2026-11-18 14:45:30', '2026-11-11', 437, 437, 'POR LA COMPRA DE 4 TERMOMETROS DIGITALES PARA INTERIOR Y EXTERIOR PARA USO EN EL MUSEO ***CONVENIO***', 1103, 670, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-18 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 22401, 'E', '5201', '52010326', 'N', 0, null, null),
      (1, 2119, 4, 'A48FE970', '1167871077', null, '2026-11-11', '2026-11-18 14:52:31', '2026-11-11', 80, 80, 'POR LA COMPRA DE TINTAS PARA IMPRESORA CANON DE USO EN EL MUSEO ***CONVENIO***', 1103, 615, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-18 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 22401, 'E', '5201', '52010326', 'N', 0, null, null),
      (1, 2120, 4, 'CE7BB96C', '2115191951', null, '2026-11-11', '2026-11-18 15:07:42', '2026-11-11', 187, 187, 'COMPRA DE SELLO AUTOMATICO SOLICITADO POR EL MUSEO ***CONVENIO***', 1103, 210, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-18 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 22401, 'E', '5201', '52010326', 'N', 0, null, null),
      (1, 2121, 4, 'CA347947', '2613331150', null, '2026-11-16', '2026-11-19 09:01:10', '2026-11-16', 624, 624, 'POR LA VENTA DE PUMAS Y LIBROS CARLOS MERIDA DURANTE EL MES DE OCTUBRE 2026', 1103, 600, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-19 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 9, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 20658, 'E', '5201', '52010342', 'N', 0, null, null),
      (1, 2122, 4, 'BA2244FS', '3692250916', null, '2026-11-18', '2026-11-19 09:04:38', '2026-11-18', 61, 61, 'POR LA COMPRA DE BOTELLAS DE AGUA PURA DE 600ML-70 Y 300JL AL 18/11/2026', 1103, 403, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-19 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 20614, 'E', '5201', '52010342', 'N', 0, null, null),
      (1, 2123, 4, '014D4380', '1768112343', null, '2026-11-18', '2026-11-19 09:15:58', '2026-11-18', 549, 549, 'COMPRA DE VIVERES CORRESPONDIENTE AL MES DE NOVIEMBRE 2026', 1103, 10609, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-19 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 11, 2, 22401, 'E', null, null, 'N', 0, null, null),
      (1, 2124, 4, '4D216B20', '52511051', null, '2026-11-18', '2026-11-19 11:15:03', '2026-11-18', 805, 805, 'POR LA COMPRA DE TONER CARTRIDGE 4-PACK PARA USO EN MUSEO ***CONVENIO***', 1103, 2025, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-19 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 22401, 'E', '5201', '52010326', 'N', 0, null, null),
      (1, 2125, 9, '79120FB8', '443763280', null, '2026-11-17', '2026-11-19 12:25:26', '2026-11-17', 417, 417, 'SERVICIOS PRETADOS DEL 01 AL 13 DE NOVIEMBRE 2026 ***BAJA EL 13/11/2026***', 1103, 3683.33, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-19 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 5, 8, 22401, 'E', null, null, 'N', 0, null, null),
      (1, 2126, 11, 'CF11', '11/2026', null, '2026-11-30', '2026-11-19 14:12:45', '2026-11-30', 327, 327, 'SERVICIOS DE LIMPIEZA EN OFICINA 2-2 DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 2000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-19 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 8, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 6, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 22101, 'E', '5201', '52010123', 'N', 0, null, null),
      (1, 2127, 9, 'ECE2A3BA', '3536734302', null, '2026-11-19', '2026-11-20 09:49:55', '2026-11-19', 806, 806, 'POR LA VENTA DE OBRA DE ARTE EN EL EVENTO SUBASTA 2026', 1103, 2730, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-20 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 10, 2, null, null, null, null, 'N', 0, null, null),
      (1, 2128, 9, 'CE48A695', '1761757166', null, '2026-11-18', '2026-11-20 09:53:43', '2026-11-18', 807, 807, 'POR LA VENTA DE OBRA DE ARTE EN EL EVENTO SUBASTA 2026', 1103, 1365, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-20 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 10, 2, null, null, null, null, 'N', 0, null, null),
      (1, 2129, 9, 'C6E20FC9', '2005878084', null, '2026-11-19', '2026-11-20 09:57:58', '2026-11-19', 719, 719, 'POR LA VENTA DE OBRAS DE ARTE EN EL EVENTO SUBASTA 2026', 1103, 16575, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-20 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 10, 2, null, null, null, null, 'N', 0, null, null),
      (1, 2130, 9, '02D5BBF2', '1500398910', null, '2026-11-19', '2026-11-20 10:01:24', '2026-11-19', 808, 808, 'POR LA VENTA DE OBRAS DE ARTE EN EL EVENTO SUBASTA 2026', 1103, 8970, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-20 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 10, 2, null, null, null, null, 'N', 0, null, null),
      (1, 2131, 9, 'E51D08C8', '633294044', null, '2026-11-18', '2026-11-20 10:12:36', '2026-11-18', 809, 809, 'POR LA VENTA DE OBRA DE ARTE EN EL EVENTO SUBASTA 2026', 1103, 3705, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-20 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 10, 2, null, null, null, null, 'N', 0, null, null),
      (1, 2132, 4, '58624389', '3625272924', null, '2026-11-19', '2026-11-20 10:14:11', '2026-11-19', 810, 810, 'POR LA VENTA DE OBRA DE ARTE EN EL EVENTO SUBASTA 2026', 1103, 3861, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-20 00:00:00', 'V', null, null, null, 12, 5, 172.37, true, null, 0, null, null, null, null, null, 0, true, null, null, null, 9, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 10, 2, null, null, null, null, 'N', 0, null, null),
      (1, 2133, 9, 'C56F6F23', '564480725', null, '2026-11-19', '2026-11-20 10:17:04', '2026-11-19', 811, 811, 'POR LA VENTA DE OBRA DE ARTE EN EL EVENTO SUBASTA 2026', 1103, 3315, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-20 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 10, 2, null, null, null, null, 'N', 0, null, null),
      (1, 2134, 9, 'B64841B1', '3347073604', null, '2026-11-24', '2026-11-24 08:31:44', '2026-11-24', 614, 614, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 8000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-24 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 8, 20203, 'E', '5201', '52010345', 'N', 0, null, null),
      (1, 2135, 9, '25BFB9B5', '134955364', null, '2026-11-24', '2026-11-24 08:34:44', '2026-11-24', 670, 670, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 13000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-24 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2136, 9, '0BB072DE', '4048503584', null, '2026-11-24', '2026-11-24 08:37:23', '2026-11-24', 34, 34, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 8000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-24 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 3, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2137, 9, '3B97FE25', '4091495203', null, '2026-11-24', '2026-11-24 12:30:57', '2026-11-24', 34, 34, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE MAYO 2026', 1103, 8000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-24 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 3, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2138, 9, '4856791D', '546457880', null, '2026-11-24', '2026-11-24 12:36:25', '2026-11-24', 72, 72, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 6500, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-24 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2139, 9, 'B1EEF812', '2837989446', null, '2026-11-24', '2026-11-24 12:38:00', '2026-11-24', 85, 85, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 12500, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-24 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2140, 9, '2C888D45', '1280330361', null, '2026-11-24', '2026-11-24 12:47:14', '2026-11-24', 65, 65, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 7000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-24 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 3, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2141, 9, '39D5D264', '2775467631', null, '2026-11-24', '2026-11-24 14:02:36', '2026-11-24', 73, 73, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 10000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-24 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 4, 8, 22401, 'E', null, null, 'N', 0, null, null),
      (1, 2142, 9, '4A6AD925', '372130535', null, '2026-11-24', '2026-11-24 14:08:37', '2026-11-24', 408, 408, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 7500, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-24 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2143, 9, '6AB04E82', '2564571953', null, '2026-11-24', '2026-11-24 14:10:28', '2026-11-24', 20, 20, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 18000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-24 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2144, 9, 'BF160681', '1472806951', null, '2026-11-24', '2026-11-24 14:19:36', '2026-11-24', 690, 690, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 8000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-24 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2145, 9, '9A017F52', '3589228425', null, '2026-11-25', '2026-11-25 10:01:53', '2026-11-30', 57, 57, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 15000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-25 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2146, 9, 'AF6316E0', '3018017809', null, '2026-11-24', '2026-11-25 10:08:33', '2026-11-24', 32, 32, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 5500, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-25 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2147, 9, '1232AB3A', '2395295726', null, '2026-11-24', '2026-11-25 10:11:46', '2026-11-24', 382, 382, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 9633.12, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-25 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 8, 20205, 'E', '5201', '52010345', 'N', 0, null, null),
      (1, 2148, 9, 'BDA3E948', '2126725862', null, '2026-11-25', '2026-11-25 10:22:55', '2026-11-25', 33, 33, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 7000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-25 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2149, 9, '968B47B6', '2173583772', null, '2026-11-24', '2026-11-25 10:24:17', '2026-11-24', 732, 732, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 4500, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-25 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2150, 9, '377F4882', '2976334626', null, '2026-11-25', '2026-11-25 10:27:21', '2026-11-25', 623, 623, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 10000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-25 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2151, 4, '3E5E8704', '38948293', null, '2026-11-25', '2026-11-25 12:34:55', '2026-11-25', 50, 50, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 36000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-25 00:00:00', 'V', null, null, null, 12, 5, 1650, true, null, 0, null, null, null, null, null, 0, true, null, null, null, 9, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2152, 4, '597A6BCF', '1417431900', null, '2026-11-25', '2026-11-25 15:10:56', '2026-11-25', 61, 61, 'POR AL COMPRA DE AGUA PURA EN BOTELLA DE 600ML-70 A LA FECHA DEL 25/11/2026', 1103, 600, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-25 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 20614, 'E', '5201', '52010342', 'N', 0, null, null),
      (1, 2153, 9, '8EC614F2', '3375056779', null, '2026-11-26', '2026-11-26 08:59:22', '2026-11-26', 63, 63, 'BONIFICACION RIFA 1 MILLON DE AMIGOS 2026 POR LA VENTA DE TICKETS', 1103, 24143.75, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-26 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 22401, 'E', '5201', '52010126', 'N', 0, null, null),
      (1, 2154, 9, '08C88E2F', '4167190024', null, '2026-11-25', '2026-11-26 09:01:00', '2026-11-25', 33, 33, 'BONIFICACION RIFA 1 MILLON DE AMIGOS 2026 POR LA VENTA DE TICKETS', 1103, 1732.5, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-26 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 22401, 'E', '5201', '52010126', 'N', 0, null, null),
      (1, 2155, 9, '00BC01CA', '1612661073', null, '2026-11-26', '2026-11-26 09:04:10', '2026-11-26', 32, 32, 'BONIFICACION RIFA 1 MILLON DE AMIGOS 2026 POR LA VENTA DE TICKETS', 1103, 2632.5, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-26 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 22401, 'E', '5201', '52010126', 'N', 0, null, null),
      (1, 2156, 9, '42CA8041', '4244850718', null, '2026-11-25', '2026-11-26 09:12:47', '2026-11-25', 821, 821, 'BONIFICACION RIFA 1 MILLON DE AMIGOS 2026 POR LA VENTA DE TICKETS', 1103, 7656, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-26 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 22401, 'E', '5201', '52010126', 'N', 0, null, null),
      (1, 2157, 9, '3009594F', '1528252712', null, '2026-11-24', '2026-11-26 09:53:54', '2026-11-24', 42, 42, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 10000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-26 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2158, 9, '828F91DA', '2694596817', null, '2026-11-26', '2026-11-26 10:20:15', '2026-11-26', 822, 822, 'SERVICIOS PRESTADOS DEL 09 AL 30 DE NOVIEMBRE 2026', 1103, 29568, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-26 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2159, 9, '31C4C0C2', '3397012273', null, '2026-11-27', '2026-11-27 08:51:50', '2026-11-27', 23, 23, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 18000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-27 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2160, 4, 'E62AB005', '3348909854', null, '2026-11-26', '2026-11-27 09:54:07', '2026-11-26', 50, 50, 'BONIFICACION POR SERVICIOS PROFESIONALES', 1103, 242327, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-27 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 9, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 22501, 'E', '5201', '52010127', 'N', 0, null, null),
      (1, 2161, 4, 'BD3FA9AF', '2435401263', null, '2026-11-24', '2026-11-27 11:55:57', '2026-11-24', 183, 183, 'ARRENDAMIENTO DE BODEGA HI3022 DEL 24/11/2026 AL 23/12/2026', 1103, 1312, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-27 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 21401, 'E', '5201', '52010116', 'N', 0, null, null),
      (1, 2162, 9, '0C2EBC0E', '1800751912', null, '2026-11-27', '2026-11-27 12:11:17', '2026-11-27', 27, 27, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 18000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-27 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2163, 9, '7720FB45', '4056826760', null, '2026-11-29', '2026-11-30 08:19:18', '2026-11-29', 152, 152, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE NOVIEMBRE 2026', 1103, 18000, 1, 'V', 'HEM', null, null, 'HEM', '2026-11-30 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 3, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2164, 4, 'B0570855', '2417773507', null, '2026-11-23', '2026-12-01 09:27:59', '2026-11-23', 183, 183, 'ARRENDAMIENTO DE BODEGA Z04081 DEL 22/11/2026 AL 21/12/2026', 1103, 2104, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-01 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 21401, 'E', '5201', '52010116', 'N', 0, null, null),
      (1, 2165, 4, 'AF95E347', '3150792465', null, '2026-11-26', '2026-12-01 11:46:49', '2026-11-26', 208, 208, 'COMPRA DE MATERIALES ELECTRICOS Y ACCESORIOS PARA EL MUSEO ***CONVENIO***', 1103, 438.06, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-01 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 22401, 'E', '5201', '52010326', 'N', 0, null, null),
      (1, 2166, 4, '7CD29B7F', '1590316836', null, '2026-11-26', '2026-12-01 11:53:09', '2026-11-26', 804, 804, 'ELABORACION 55 REFACCIONES EVENTO MUSEO EL DÍA 29/11/2026 ***CONVENIO***', 1103, 2750, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-01 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 22401, 'E', '5201', '52010326', 'N', 0, null, null),
      (1, 2167, 4, 'E32EC269', '3803466833', null, '2026-11-28', '2026-12-01 14:12:05', '2026-11-28', 549, 549, 'POR LA COMPRA DE VIVERES PROYECTO QUIRIGUA', 1103, 14389, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-01 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 11, 2, 22401, 'E', null, null, 'N', 0, null, null),
      (1, 2168, 4, '54EE0079', '1343179064', null, '2026-11-11', '2026-12-01 15:48:07', '2026-11-11', 816, 816, 'ELABORACION DE BOQUITAS Y SERVICIO DE MESEROS PARA EL EVENTO SUBASTA 2026 ***Q. 800.00 CANCELÓ ROZAS BOTRAN***', 1103, 10300, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-01 00:00:00', 'V', null, null, null, 12, 5, 459.82, true, null, 0, null, null, null, null, null, 0, true, null, null, null, 9, 2026, null, 11, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 10, 2, null, null, null, null, 'N', 0, null, null)),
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

  raise notice '%', format('Compras de la organización 7 (parte 2 de 2): %s nuevas, %s actualizadas.%s%s%s%s',
    v_n, v_a,
    case when v_ren > 0 then format(' %s compras registradas en el sistema pasaron a números después de las migradas.', v_ren) else '' end,
    case when v_prov > 0 then format(' %s proveedores creados (no venían en ACT_PROVEEDORES).', v_prov) else '' end,
    case when v_reg > 0 then format(' %s regímenes ISR creados.', v_reg) else '' end,
    case when v_doc > 0 then format(' %s documentos ya registrados en el sistema llevan « (MIGRADA)».', v_doc) else '' end);
end;
$compras$;

notify pgrst, 'reload schema';
