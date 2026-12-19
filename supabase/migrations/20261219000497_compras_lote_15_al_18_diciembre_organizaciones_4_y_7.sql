-- Lote del 15 al 18-12-2026 («Datos Tecnoalsa - AAPOS del 15-12-2026 al 18-12-2026»): mismo proceso del script 229, solo con los registros de este lote.
-- Script 497 · parte 0 de 2: columnas nuevas de compras y clasificaciones de compras (ACT_CLASIFICACIONES_COMPRAS.xlsx, 11).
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

-- Lote del 15 al 18-12-2026 («Datos Tecnoalsa - AAPOS del 15-12-2026 al 18-12-2026»): mismo proceso del script 229, solo con los registros de este lote.
-- Script 497 · parte 1 de 2 · Organización 4 (TECNOALSA): compras (ACT_COMPRAS.xlsx), 1 compras (de 4-01 2085 a 4-01 2085).
-- Se ejecuta después de la parte 0 y del script 495 (proveedores). Se puede ejecutar de nuevo: la segunda vez solo actualiza.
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
  --    (4-01 hasta 2085), para que cada compra migrada conserve su número.
  for v_l in select l.id, x.maximo from (values (1, 2085)) as x(loc, maximo)
             join public.localidades l on l.organizacion_id = v_org and l.correlativo = x.loc loop
    update public.compras c set numero = greatest((select coalesce(max(numero), 0) from public.compras where localidad_id = v_l.id), v_l.maximo) + q.fila
    from (select id, row_number() over (order by numero) as fila from public.compras
          where localidad_id = v_l.id and (origen_anterior is null or origen_anterior <> 'VARIAS') and numero <= v_l.maximo) q
    where c.id = q.id;
    get diagnostics v_k = row_count; v_ren := v_ren + v_k;
  end loop;

  -- b) Regímenes ISR y proveedores que usan las compras y no existen: se crean (el proveedor, para revisarlo).
  insert into public.regimenes_isr (codigo, nombre)
  select x.c, 'RÉGIMEN ISR ' || x.c || ' (CREADO AL MIGRAR PROVEEDORES)' from unnest(array[8]) as x(c)
  where not exists (select 1 from public.regimenes_isr g where g.codigo = x.c);
  get diagnostics v_reg = row_count;
  insert into public.proveedores (organizacion_id, localidad_id, codigo, nombre_comercial, concepto_gastos, pendiente_revisar)
  select v_org, l.id, x.codigo, case when x.codigo = 999999 then 'SIN PROVEEDOR ASIGNADO' else 'PROVEEDOR ' || x.codigo || ' (CREADO AL MIGRAR COMPRAS)' end, 'POR DEFINIR', true
  from (values (1, 1781)) as x(loc, codigo)
  join public.localidades l on l.organizacion_id = v_org and l.correlativo = x.loc
  where not exists (select 1 from public.proveedores p where p.localidad_id = l.id and p.codigo = x.codigo);
  get diagnostics v_prov = row_count;

  -- c) Las compras. ESTADO V/A = ACTIVA/ANULADA; TIPO_COMPRA M/V = proveedor de productos/servicios; quetzales con cambio 1
  --    (VALOR_CAMBIO queda en valor_cambio_anterior); FECHA_ESTIMADA_PAGO = fecha de vencimiento; CALCULAR_RETENCION S/N.
  --    IVA_ESPECIAL, ISR_ESPECIAL, IVA_IMPORTACION, ITP (turismo), DAI y VALOR_CTA_AJENA van a sus columnas.
  --    Documento que ya tiene otra compra vigente registrada en el sistema (p. ej. cargada de la SAT): se le agrega « (MIGRADA)».
  with m (loc, compra, tipo_doc, serie, documento, documento_ant, fecha_documento, fecha_ingreso, fecha_venc, proveedor, proveedor_ant, descripcion, transaccion, valor_total, valor_cambio, estado, usuario, usr_anula, f_anula, usr_mod, f_mod, tipo_compra, poliza_anio, poliza_mes, poliza_numero, pct_iva, pct_retencion, valor_retencion, retencion, formulario, exento, exento_ant, propina, transferencia, fecha_transf, banco, clasif_pago, original, contrasena, cuenta_bancaria, numero_cheque, regimen, anio_pres, anio_pres_ant, mes_pres, gal_super, gal_regular, gal_diesel, trans_ret, fecha_ret, orden_compra, usr_autoriza, tipo_periodo, pago_inmediato, modulo, clasif, fecha_doc_ant, fecha_venc_ant, iva_esp, isr_esp, iva_imp, itp, dai, cta_ajena, subtotal, proyecto, tipo_oper, rubro, tipo_rubro, cuenta_cont, centro, estado_conta, descuentos, banco_prov, penalizacion) as (values
      (1::integer, 2085::integer, 11::integer, '422457'::text, '593552'::text, null::text, '2026-11-05'::date, '2026-12-16 19:52:30'::timestamp, '2026-11-05'::date, 1781::integer, 1781::integer, 'SERVICIOS DE CAPACITACION EN LA UNIVERSIDAD POR VALOR DE 821.43 DOLARES CON UNA TC- 7.82'::text, 1011::integer, 6423.58::numeric, 1::numeric, 'V'::text, 'JES'::text, null::text, null::timestamp, 'JES'::text, '2026-12-16 00:00:00'::timestamp, 'V'::text, null::integer, null::integer, null::integer, 0::numeric, 5::numeric, 0::numeric, false::boolean, null::text, 6423.58::numeric, null::numeric, null::numeric, null::text, null::date, null::integer, 0::integer, true::boolean, null::text, null::text, null::text, 8::integer, 2026::integer, null::integer, 11::integer, 0::numeric, 0::numeric, 0::numeric, null::integer, null::date, null::text, null::text, 'C'::text, true::boolean, 10::integer, 2::integer, null::text, null::text, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::integer, 0::integer, null::integer, null::text, null::text, null::text, 'N'::text, 0::numeric, null::integer, null::numeric)),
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

-- Lote del 15 al 18-12-2026 («Datos Tecnoalsa - AAPOS del 15-12-2026 al 18-12-2026»): mismo proceso del script 229, solo con los registros de este lote.
-- Script 497 · parte 2 de 2 · Organización 7 (AAPOS): compras (ACT_COMPRAS.xlsx), 42 compras (de 7-01 2262 a 7-01 2303).
-- Se ejecuta después de la parte 0 y del script 495 (proveedores). Se puede ejecutar de nuevo: la segunda vez solo actualiza.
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
  --    (7-01 hasta 2303), para que cada compra migrada conserve su número.
  for v_l in select l.id, x.maximo from (values (1, 2303)) as x(loc, maximo)
             join public.localidades l on l.organizacion_id = v_org and l.correlativo = x.loc loop
    update public.compras c set numero = greatest((select coalesce(max(numero), 0) from public.compras where localidad_id = v_l.id), v_l.maximo) + q.fila
    from (select id, row_number() over (order by numero) as fila from public.compras
          where localidad_id = v_l.id and (origen_anterior is null or origen_anterior <> 'VARIAS') and numero <= v_l.maximo) q
    where c.id = q.id;
    get diagnostics v_k = row_count; v_ren := v_ren + v_k;
  end loop;

  -- b) Regímenes ISR y proveedores que usan las compras y no existen: se crean (el proveedor, para revisarlo).
  insert into public.regimenes_isr (codigo, nombre)
  select x.c, 'RÉGIMEN ISR ' || x.c || ' (CREADO AL MIGRAR PROVEEDORES)' from unnest(array[2, 3, 4, 8, 9]) as x(c)
  where not exists (select 1 from public.regimenes_isr g where g.codigo = x.c);
  get diagnostics v_reg = row_count;
  insert into public.proveedores (organizacion_id, localidad_id, codigo, nombre_comercial, concepto_gastos, pendiente_revisar)
  select v_org, l.id, x.codigo, case when x.codigo = 999999 then 'SIN PROVEEDOR ASIGNADO' else 'PROVEEDOR ' || x.codigo || ' (CREADO AL MIGRAR COMPRAS)' end, 'POR DEFINIR', true
  from (values (1, 719), (1, 690), (1, 408), (1, 614), (1, 72), (1, 73), (1, 20), (1, 382), (1, 85), (1, 65), (1, 732), (1, 57), (1, 670), (1, 34), (1, 33), (1, 32), (1, 42), (1, 56), (1, 770), (1, 208), (1, 842), (1, 843), (1, 844), (1, 327), (1, 152), (1, 822), (1, 623), (1, 757), (1, 110), (1, 48), (1, 66), (1, 61), (1, 23), (1, 417)) as x(loc, codigo)
  join public.localidades l on l.organizacion_id = v_org and l.correlativo = x.loc
  where not exists (select 1 from public.proveedores p where p.localidad_id = l.id and p.codigo = x.codigo);
  get diagnostics v_prov = row_count;

  -- c) Las compras. ESTADO V/A = ACTIVA/ANULADA; TIPO_COMPRA M/V = proveedor de productos/servicios; quetzales con cambio 1
  --    (VALOR_CAMBIO queda en valor_cambio_anterior); FECHA_ESTIMADA_PAGO = fecha de vencimiento; CALCULAR_RETENCION S/N.
  --    IVA_ESPECIAL, ISR_ESPECIAL, IVA_IMPORTACION, ITP (turismo), DAI y VALOR_CTA_AJENA van a sus columnas.
  --    Documento que ya tiene otra compra vigente registrada en el sistema (p. ej. cargada de la SAT): se le agrega « (MIGRADA)».
  with m (loc, compra, tipo_doc, serie, documento, documento_ant, fecha_documento, fecha_ingreso, fecha_venc, proveedor, proveedor_ant, descripcion, transaccion, valor_total, valor_cambio, estado, usuario, usr_anula, f_anula, usr_mod, f_mod, tipo_compra, poliza_anio, poliza_mes, poliza_numero, pct_iva, pct_retencion, valor_retencion, retencion, formulario, exento, exento_ant, propina, transferencia, fecha_transf, banco, clasif_pago, original, contrasena, cuenta_bancaria, numero_cheque, regimen, anio_pres, anio_pres_ant, mes_pres, gal_super, gal_regular, gal_diesel, trans_ret, fecha_ret, orden_compra, usr_autoriza, tipo_periodo, pago_inmediato, modulo, clasif, fecha_doc_ant, fecha_venc_ant, iva_esp, isr_esp, iva_imp, itp, dai, cta_ajena, subtotal, proyecto, tipo_oper, rubro, tipo_rubro, cuenta_cont, centro, estado_conta, descuentos, banco_prov, penalizacion) as (values
      (1::integer, 2262::integer, 9::integer, 'E57D9A25'::text, '1820345200'::text, null::text, '2026-12-02'::date, '2026-12-15 08:35:32'::timestamp, '2026-12-02'::date, 719::integer, 719::integer, 'POR LA VENTA DE OBRA DE ARTE EN EL EVENTO SUBASTA 2026'::text, 1103::integer, 10802.5::numeric, 1::numeric, 'V'::text, 'HEM'::text, null::text, null::timestamp, 'HEM'::text, '2026-12-15 00:00:00'::timestamp, 'V'::text, null::integer, null::integer, null::integer, 0::numeric, 5::numeric, 0::numeric, false::boolean, null::text, 0::numeric, null::numeric, null::numeric, null::text, null::date, null::integer, 0::integer, true::boolean, null::text, null::text, null::text, 4::integer, 2026::integer, null::integer, 12::integer, 0::numeric, 0::numeric, 0::numeric, null::integer, null::date, null::text, null::text, 'C'::text, true::boolean, 10::integer, 10::integer, null::text, null::text, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 0::numeric, 10::integer, 2::integer, null::integer, null::text, null::text, null::text, 'N'::text, 0::numeric, null::integer, null::numeric),
      (1, 2263, 9, '2372D23E', '1705789451', null, '2026-12-02', '2026-12-15 08:37:05', '2026-12-02', 719, 719, 'POR LA VENTA DE OBRA DE ARTE EN EL EVENTO SUBASTA 2026', 1103, 1676.25, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-15 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 10, 2, null, null, null, null, 'N', 0, null, null),
      (1, 2264, 9, 'A140D99F', '2989443161', null, '2026-12-02', '2026-12-15 08:38:41', '2026-12-02', 719, 719, 'POR LA VENTA DE OBRA DE ARTE EN EL EVENTO SUBASTA 2026', 1103, 1755, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-15 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 10, 2, null, null, null, null, 'N', 0, null, null),
      (1, 2265, 9, '7791CFD2', '2856078616', null, '2026-12-15', '2026-12-15 14:05:04', '2026-12-15', 690, 690, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 8000, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-15 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2266, 9, '943DAF56', '1034046362', null, '2026-12-14', '2026-12-15 14:06:41', '2026-12-14', 408, 408, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 7500, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-15 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2267, 9, '74AD7201', '2846181863', null, '2026-12-14', '2026-12-15 14:09:34', '2026-12-14', 614, 614, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 8000, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-15 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 8, 20203, 'E', '5201', '52010345', 'N', 0, null, null),
      (1, 2268, 9, '3764683A', '2292924855', null, '2026-12-15', '2026-12-15 14:11:24', '2026-12-15', 72, 72, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 6500, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-15 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2269, 9, '7C48B324', '4221585180', null, '2026-12-15', '2026-12-15 14:13:45', '2026-12-15', 73, 73, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 10000, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-15 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 4, 8, 22401, 'E', null, null, 'N', 0, null, null),
      (1, 2270, 9, '7DECF5BE', '95110164', null, '2026-12-14', '2026-12-15 14:15:48', '2026-12-14', 20, 20, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 18000, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-15 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2271, 9, 'A5F89482', '371543790', null, '2026-12-15', '2026-12-15 14:18:10', '2026-12-15', 382, 382, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 13668.48, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-15 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 8, 20205, 'E', '5201', '52010345', 'N', 0, null, null),
      (1, 2272, 9, '4F7F3A3F', '880297496', null, '2026-12-15', '2026-12-15 14:20:47', '2026-12-15', 85, 85, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 12500, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-15 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2273, 9, 'D3850ACE', '2941274328', null, '2026-12-15', '2026-12-15 14:23:52', '2026-12-15', 65, 65, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 7000, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-15 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 3, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2274, 9, '95E36C7E', '533810344', null, '2026-12-14', '2026-12-15 14:27:38', '2026-12-14', 732, 732, 'SERVICIOS PRESTADOS DEL 01 AL 18 DE DICIEMBRE 2026', 1103, 2700, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-15 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2275, 9, '856E49B3', '3529789360', null, '2026-12-15', '2026-12-15 15:15:57', '2026-12-15', 57, 57, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 15000, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-15 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2276, 9, '2712CEEE', '4001120832', null, '2026-12-14', '2026-12-15 15:24:19', '2026-12-14', 670, 670, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 13000, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-15 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2277, 9, 'B121F141', '3111603408', null, '2026-12-15', '2026-12-15 15:28:59', '2026-12-15', 34, 34, 'SERVICIOS PRESTADOS DEL 01 AL 30 DE JUNIO 2026', 1103, 8000, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-15 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 3, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2278, 9, '78103B06', '3222161595', null, '2026-12-15', '2026-12-15 15:35:19', '2026-12-15', 34, 34, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 8000, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-15 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 3, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2279, 9, '476EE634', '2373665877', null, '2026-12-15', '2026-12-16 08:34:21', '2026-12-15', 33, 33, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 7000, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-16 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2280, 9, '03F108EB', '2438154781', null, '2026-12-15', '2026-12-16 08:35:32', '2026-12-15', 32, 32, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 5500, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-16 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2281, 9, '6F3A8E18', '1418283141', null, '2026-12-16', '2026-12-16 08:59:38', '2026-12-16', 42, 42, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 10000, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-16 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2282, 4, '0856DAD3', '320423679', null, '2026-12-15', '2026-12-16 09:10:16', '2026-12-15', 56, 56, 'SERVICIOS NOTARIALES LEGALIZACIONES DPI,NOMBRAMIENTO LEGAL Y FIRMA DE ACTA DE MINISTERIO DE GOBERNACION ***ING. ACOLI**', 1103, 1092, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-16 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 21001, 'E', '5201', '52010115', 'N', 0, null, null),
      (1, 2283, 4, '13271391', '493504818', null, '2026-12-15', '2026-12-16 09:14:01', '2026-12-15', 770, 770, 'ELABORACION DE MANTAS VINILICAS FULL COLOR + ENVIO ENTREGA PREMIOS 2026', 1103, 615, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-16 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 9, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 20720, 'E', '5201', '52010108', 'N', 0, null, null),
      (1, 2284, 4, 'BD672ED5', '1194938301', null, '2026-12-15', '2026-12-16 09:20:07', '2026-12-15', 208, 208, 'COMPRA DE MATERIALES PARA PINTAR EN MUSEO ***CONVENIO***', 1103, 3112.19, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-16 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 22401, 'E', '5201', '52010326', 'N', 0, null, null),
      (1, 2285, 4, 'A481B5BC', '1421099925', null, '2026-12-14', '2026-12-16 09:30:40', '2026-12-14', 842, 842, 'FABRICACION DE TARIMA EN METAL Y PLYWOOD PARA USO EN MUSEO ***CONVENIO***', 1103, 25467, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-16 00:00:00', 'V', null, null, null, 12, 5, 1136.92, true, null, 0, null, null, null, null, null, 0, true, null, null, null, 9, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 22401, 'E', '5201', '52010326', 'N', 0, null, null),
      (1, 2286, 4, '174108C1', '1108692234', null, '2026-12-09', '2026-12-16 09:38:59', '2026-12-09', 843, 843, 'ELABORACION PROYECTO DE LINEA GRAFICA PARA MUSEO ***CONVENIO***', 1103, 10000, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-16 00:00:00', 'V', null, null, null, 12, 5, 446.43, true, null, 0, null, null, null, null, null, 0, true, null, null, null, 9, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 22401, 'E', '5201', '52010326', 'N', 0, null, null),
      (1, 2287, 4, '68BE0120', '759122719', null, '2026-12-15', '2026-12-16 10:14:17', '2026-12-15', 844, 844, 'ABONO 1 DE 3 DICIEMBRE 2026 SOBRE ANTICIPO 60% PROYECTO DE TRANSFORMACION DIGITAL DLS. 28,429.41 T.C. 7.80 Q. 221,749.40', 1103, 221749.4, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-16 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 5, 2, 22401, 'E', null, null, 'N', 0, null, null),
      (1, 2288, 11, 'EVA', '122026', null, '2026-12-31', '2026-12-16 10:32:57', '2026-12-31', 327, 327, 'SERVICIOS DE LIMPIEZA EN OFICINA 2-2 DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 2000, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-16 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 8, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 6, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 22101, 'E', '5201', '52010123', 'N', 0, null, null),
      (1, 2289, 9, 'A54610E0', '3284619218', null, '2026-12-16', '2026-12-16 11:39:51', '2026-12-16', 152, 152, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 18000, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-16 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 3, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2290, 9, 'F4431667', '3598860332', null, '2026-12-16', '2026-12-16 12:30:54', '2026-12-16', 822, 822, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 40320, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-16 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2291, 9, 'B9C4F060', '575751592', null, '2026-12-16', '2026-12-16 14:07:50', '2026-12-16', 623, 623, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 10000, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-16 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2292, 9, 'B3C5D46D', '4222829460', null, '2026-12-16', '2026-12-16 14:12:23', '2026-12-16', 757, 757, 'DESMONTAR, RE-HACER E INTALACION DE 10 MODULOS DE MADERA EN EL MUSEO ***CONVENIO***', 1103, 7150, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-16 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 22401, 'E', '5201', '52010326', 'N', 0, null, null),
      (1, 2293, 9, 'E8280BC3', '183517440', null, '2026-12-17', '2026-12-17 11:22:31', '2026-12-17', 65, 65, 'BONIFICACION RIFA 1 MILLON DE AMIGOS 2026 POR LA VENTA DE TICKETS', 1103, 5332.5, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-17 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 22401, 'E', '5201', '52010126', 'N', 0, null, null),
      (1, 2294, 4, '03431686', '1215581245', null, '2026-12-16', '2026-12-17 11:27:34', '2026-12-16', 110, 110, 'SERVICIO A MOTOCICLETA DE PREMIO RIFA 2026', 1103, 1247, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-17 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 2, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 22521, 'E', '5201', '52010127', 'N', 0, null, null),
      (1, 2295, 4, '33489DC9', '599803381', null, '2026-12-16', '2026-12-17 11:33:30', '2026-12-16', 110, 110, 'SERVICIO A MOTOCICLETA DE PREMIO RIFA 2026', 1103, 603, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-17 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 2, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 22521, 'E', '5201', '52010127', 'N', 0, null, null),
      (1, 2296, 4, 'CF661F0E', '499925639', null, '2026-12-16', '2026-12-17 11:35:40', '2026-12-16', 110, 110, 'SERVICIO A MOTOCICLETA DE PREMIO RIFA 2026', 1103, 671, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-17 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 2, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 22521, 'E', '5201', '52010127', 'N', 0, null, null),
      (1, 2297, 4, '9156DBD4', '1197034640', null, '2026-12-16', '2026-12-17 11:37:13', '2026-12-16', 110, 110, 'TRASLADO DE 3 MOTOS REALIZADOS SERVICIOS ENTREGA PREMIOS RIFA 2026', 1103, 936, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-17 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 2, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 2, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 21202, 'E', '5201', '52010113', 'N', 0, null, null),
      (1, 2298, 4, 'E9D80D34', '2846904169', null, '2026-12-16', '2026-12-17 11:45:40', '2026-12-16', 48, 48, 'ELABORACION EN PVC CHEQUE RIFA A OSSHP,LLAVE DE CASA GANADORA Y NUMEROS PARA CHEQUES TODO EN ALTA RESOLUSION', 1103, 725, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-17 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 22518, 'E', '5201', '52010127', 'N', 0, null, null),
      (1, 2299, 9, '02758671', '2466334097', null, '2026-12-17', '2026-12-17 11:52:39', '2026-12-17', 66, 66, 'SERVICIO DE TRANSPORTE DE UNA MOTOCICLETA, PREMIO RIFA 2026, DE MISTER BODEGUITA ZONA 13 A ANTIGUA GUATEMALA', 1103, 500, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-17 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 2, 21202, 'E', '5201', '52010113', 'N', 0, null, null),
      (1, 2300, 4, '3A6EF38A', '2493991074', null, '2026-12-16', '2026-12-17 12:09:35', '2026-12-16', 61, 61, 'POR LA COMPRA DE AGUA PURA EMBOTELLADA EN 600ML-70 Y 300ML A LA FECHA DEL 16/12/2026', 1103, 686, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-18 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 20614, 'E', '5201', '52010342', 'N', 0, null, null),
      (1, 2301, 9, 'A8A12315', '1409631059', null, '2026-12-17', '2026-12-17 12:41:48', '2026-12-17', 23, 23, 'SERVICIOS PRESTADOS DEL 01 AL 31 DE DICIEMBRE 2026', 1103, 18000, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-17 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 1, 8, 20201, 'E', '5201', '52010140', 'N', 0, null, null),
      (1, 2302, 9, '2927DA9E', '4101196429', null, '2026-12-17', '2026-12-18 08:59:26', '2026-12-17', 417, 417, 'SUPERVICION TECNICA DE LA INSTALACION DE PUNTOS DE RED FASE PROYECTO DE DIGITALIZACION EJECUTADA DEL 16/11/2026 AL 31/12/2026', 1103, 9816.67, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-18 00:00:00', 'V', null, null, null, 0, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 4, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 10, null, null, 0, 0, 0, 0, 0, 0, 0, 5, 2, 22401, 'E', null, null, 'N', 0, null, null),
      (1, 2303, 4, 'C085E72C', '4142810843', null, '2026-12-18', '2026-12-18 12:50:39', '2026-12-18', 48, 48, 'ELABORACION DE 5 SELLOS AUTOMATICOS PARA USO DEL MUSEO ***CONVENIO***', 1103, 550, 1, 'V', 'HEM', null, null, 'HEM', '2026-12-18 00:00:00', 'V', null, null, null, 12, 5, 0, false, null, 0, null, null, null, null, null, 0, true, null, null, null, 3, 2026, null, 12, 0, 0, 0, null, null, null, null, 'C', true, 10, 4, null, null, 0, 0, 0, 0, 0, 0, 0, 3, 2, 22401, 'E', '5201', '52010326', 'N', 0, null, null)),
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
