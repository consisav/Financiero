-- Migraciones 424 a 453 · Organización 13 (GRUPO DESARROLLOS VIDELCO): estructura nueva (columnas del sistema anterior e índices) que crean los scripts
-- de la migración de «Información Videlco al 14-12-2026». Los scripts con los datos quedan solo en local (traen NIT, nombres y cuentas bancarias);
-- cada uno vuelve a crear esta estructura si falta (add column if not exists). Este archivo la deja registrada en el repositorio.
alter table public.localidades add column if not exists nombre_comercial_fel text; -- 424
alter table public.localidades add column if not exists zona integer; -- 424
alter table public.localidades add column if not exists nombre_lider text; -- 424
alter table public.localidades add column if not exists nacionalidad_representante text; -- 424
alter table public.localidades add column if not exists genero_representante text; -- 424
alter table public.localidades add column if not exists codigo_postal text; -- 424
alter table public.localidades add column if not exists codigo_establecimiento integer; -- 424
alter table public.localidades add column if not exists empresa_visual integer; -- 424
alter table public.localidades add column if not exists mostrar boolean not null default true; -- 424
alter table public.localidades add column if not exists codigo_exportador text; -- 424
alter table public.localidades add column if not exists pagina_web text; -- 424
alter table public.localidades add column if not exists utiliza_proyectos boolean not null default false; -- 424
alter table public.perfiles add column if not exists usuario_anterior text; -- 424
alter table public.perfiles add column if not exists fecha_creacion_anterior date; -- 424
alter table public.perfiles add column if not exists fecha_clave_anterior date; -- 424
alter table public.usuarios_migrados add column if not exists nivel_seguridad_anterior integer; -- 424
alter table public.tipos_cuenta add column if not exists version integer not null default 1; -- 424
alter table public.tipos_cuenta add column if not exists reporte_financiero text; -- 424
alter table public.tipos_cuenta add column if not exists operacion_balance integer; -- 424
alter table public.tipos_cuenta add column if not exists presupuesto boolean not null default false; -- 424
alter table public.tipos_cuenta add column if not exists tipo_estado_resultado text; -- 424
alter table public.parametros_generales add column if not exists pct_igss numeric(6,2); -- 424
alter table public.parametros_generales add column if not exists cuota_patronal numeric(6,2); -- 424
alter table public.parametros_generales add column if not exists pct_irtra numeric(6,2); -- 424
alter table public.parametros_generales add column if not exists pct_indemnizacion numeric(6,2); -- 424
alter table public.parametros_generales add column if not exists pct_aguinaldo numeric(6,2); -- 424
alter table public.parametros_generales add column if not exists pct_bono14 numeric(6,2); -- 424
alter table public.parametros_generales add column if not exists pct_vacaciones numeric(6,2); -- 424
alter table public.parametros_generales add column if not exists nombre_planillas text; -- 424
alter table public.parametros_generales add column if not exists nombre_caja_chica text; -- 424
alter table public.parametros_generales add column if not exists path_archivos text; -- 424
alter table public.parametros_generales add column if not exists path_backup_bdd text; -- 424
alter table public.parametros_generales add column if not exists path_backup_apl text; -- 424
alter table public.parametros_generales add column if not exists cuenta_principal_ingresos text; -- 424
alter table public.parametros_generales add column if not exists cuenta_principal_egresos text; -- 424
alter table public.parametros_generales add column if not exists cuenta_resultado_ejercicio text; -- 424
alter table public.parametros_generales add column if not exists cuenta_principal_perdida text; -- 424
alter table public.parametros_generales add column if not exists cuenta_principal_ganancia text; -- 424
alter table public.parametros_generales add column if not exists cuenta_dummy text; -- 424
alter table public.parametros_generales add column if not exists cuenta_dif_cambiario text; -- 424
alter table public.parametros_generales add column if not exists cuenta_idp text; -- 424
alter table public.parametros_generales add column if not exists cta_iva_retenido text; -- 424
alter table public.parametros_generales add column if not exists cta_iva_factura_especial text; -- 424
alter table public.parametros_generales add column if not exists cta_isr_factura_especial text; -- 424
alter table public.parametros_generales add column if not exists cta_isr_retenido text; -- 424
alter table public.parametros_generales add column if not exists version_actual_nomenclatura integer; -- 424
alter table public.parametros_generales add column if not exists fecha_version date; -- 424
alter table public.parametros_generales add column if not exists cheque_inicial integer; -- 424
alter table public.parametros_generales add column if not exists cheque_final integer; -- 424
alter table public.parametros_generales add column if not exists pct_retencion numeric(6,2); -- 424
alter table public.parametros_generales add column if not exists pct_retencion_agente numeric(6,2); -- 424
alter table public.parametros_generales add column if not exists no_ini_retencion integer; -- 424
alter table public.parametros_generales add column if not exists no_fin_retencion integer; -- 424
alter table public.parametros_generales add column if not exists fecha_ini_anticipos date; -- 424
alter table public.parametros_generales add column if not exists descripcion_poliza_resultados text; -- 424
alter table public.parametros_generales add column if not exists descripcion_poliza_balance text; -- 424
alter table public.parametros_generales add column if not exists descripcion_poliza_distrib text; -- 424
alter table public.parametros_generales add column if not exists descripcion_poliza_apertura text; -- 424
alter table public.parametros_generales add column if not exists path_retenciones text; -- 424
alter table public.parametros_generales add column if not exists path_retenciones_net text; -- 424
alter table public.parametros_generales add column if not exists path_retenciones_envio text; -- 424
alter table public.parametros_generales add column if not exists correo_retenciones text; -- 424
alter table public.parametros_generales add column if not exists correo_copia_o_ret text; -- 424
alter table public.parametros_generales add column if not exists correo_aviso_nocuadre text; -- 424
alter table public.parametros_generales add column if not exists nombre_envio text; -- 424
alter table public.parametros_generales add column if not exists puesto_envio text; -- 424
alter table public.parametros_generales add column if not exists prefijo_archivo text; -- 424
alter table public.parametros_generales add column if not exists sufijo_archivo text; -- 424
alter table public.parametros_generales add column if not exists no_establecimiento integer; -- 424
alter table public.parametros_generales add column if not exists meses_max_presenta_compras integer; -- 424
alter table public.parametros_generales add column if not exists registro_contador text; -- 424
alter table public.parametros_generales add column if not exists auditoria_externa boolean; -- 424
alter table public.parametros_generales add column if not exists resultados_acumulados boolean; -- 424
alter table public.parametros_firmantes add column if not exists usuario_anterior text; -- 424
alter table public.bancos add column if not exists pos boolean not null default false; -- 424
alter table public.bancos add column if not exists liquido_pos numeric(8,2); -- 424
alter table public.bancos add column if not exists iva_pos numeric(8,2); -- 424
alter table public.bancos add column if not exists comision_pos numeric(8,2); -- 424
alter table public.bancos add column if not exists retencion_pos numeric(8,2); -- 424
alter table public.cuentas add column if not exists mascara text; -- 425
alter table public.cuentas add column if not exists mostrar boolean not null default true; -- 425
alter table public.cuentas add column if not exists aplica_centro_costo boolean not null default false; -- 425
alter table public.objetos_contables add column if not exists version_nomenclatura integer; -- 425
alter table public.objetos_contables add column if not exists no_cuentas_anterior integer; -- 425
alter table public.transacciones_contables add column if not exists modulo text; -- 425
alter table public.transacciones_contables add column if not exists plantilla text; -- 425
alter table public.transacciones_contables add column if not exists automatica boolean; -- 425
alter table public.transacciones_contables add column if not exists version_nomenclatura integer; -- 425
alter table public.transacciones_contables add column if not exists transaccion_visual integer; -- 425
alter table public.transacciones_contables add column if not exists modo_generacion text; -- 425
alter table public.transacciones_contables add column if not exists tipo_transaccion text; -- 425
alter table public.transacciones_contables add column if not exists usuario_modifica_anterior text; -- 425
alter table public.transacciones_contables add column if not exists fecha_modifica_anterior date; -- 425
alter table public.transaccion_cuentas add column if not exists version integer; -- 425
alter table public.transaccion_cuentas add column if not exists operacion_anterior integer; -- 425
alter table public.transaccion_cuentas add column if not exists tipo_int_centro text; -- 425
alter table public.transaccion_cuentas add column if not exists centro_costo_anterior text; -- 425
alter table public.transaccion_cuentas add column if not exists gastos boolean; -- 425
alter table public.transacciones_contables add column if not exists usuario_ingresa_anterior text; -- 425
alter table public.transacciones_contables add column if not exists fecha_ingresa_anterior date; -- 425
alter table public.transacciones_contables add column if not exists tipo_operacion_anterior text; -- 425
alter table public.cuentas_bancarias add column if not exists cuenta_codigo text; -- 426
alter table public.cuentas_bancarias add column if not exists saldo_mensual numeric(18,2); -- 426
alter table public.cuentas_bancarias add column if not exists saldo_actual_anterior numeric(18,2); -- 426
alter table public.cuentas_bancarias add column if not exists moneda_local boolean; -- 426
alter table public.cuentas_bancarias add column if not exists version integer; -- 426
alter table public.cuentas_bancarias add column if not exists cuenta_contable text; -- 426
alter table public.cuentas_bancarias add column if not exists moneda_integracion integer; -- 426
alter table public.cuentas_bancarias add column if not exists principal boolean; -- 426
alter table public.cuentas_bancarias add column if not exists autoriza_cheque text; -- 426
alter table public.cuentas_bancarias add column if not exists revisa_cheque text; -- 426
alter table public.cuentas_bancarias add column if not exists anio_actual integer; -- 426
alter table public.cuentas_bancarias add column if not exists mes_actual integer; -- 426
alter table public.cuentas_bancarias add column if not exists reporte_continuo text; -- 426
alter table public.cuentas_bancarias add column if not exists centro_costo_anterior text; -- 426
alter table public.centros_costo add column if not exists nivel_anterior integer; -- 427
alter table public.centros_costo add column if not exists integracion_anterior text; -- 427
alter table public.centros_costo add column if not exists estado_anterior text; -- 427
alter table public.centros_costo add column if not exists creado_al_migrar boolean not null default false; -- 427
alter table public.centros_costo add column if not exists tipo_cuenta_id bigint references public.tipos_cuenta (id) on delete set null; -- 427
alter table public.centros_costo add column if not exists tipo_cuenta_anterior integer; -- 427
alter table public.centros_costo add column if not exists proyecto_anterior integer; -- 427
alter table public.centros_costo add column if not exists centro_mayor_anterior text; -- 427
comment on column public.centros_costo.centro_mayor_anterior is 'Centro mayor declarado en el sistema anterior (PRE_CENTROS.CENTRO_MAYOR), aunque no sea prefijo del código.'; -- 427
create index if not exists centros_cuentas_centro_idx on public.centros_cuentas (centro_id); -- 427
create index if not exists centros_cuentas_cuenta_idx on public.centros_cuentas (cuenta_id); -- 427
alter table public.proveedores add column if not exists fax text; -- 428
alter table public.proveedores add column if not exists origen text; -- 428
alter table public.proveedores add column if not exists mostrar boolean; -- 428
alter table public.proveedores add column if not exists cuenta_gasto_codigo text; -- 428
alter table public.proveedores add column if not exists version integer; -- 428
alter table public.proveedores add column if not exists regimen_isr_anterior integer; -- 428
alter table public.proveedores add column if not exists acreditaciones text; -- 428
alter table public.proveedores add column if not exists forma_pago_anterior text; -- 428
alter table public.proveedores add column if not exists tipo_anterior integer; -- 428
alter table public.proveedores add column if not exists proveedor_anterior integer; -- 428
alter table public.proveedores add column if not exists nit_anterior text; -- 428
alter table public.proveedores add column if not exists razon_social text; -- 428
alter table public.proveedores add column if not exists banco_anterior integer; -- 428
alter table public.proveedores add column if not exists origen_anterior text; -- 428
alter table public.proveedores add column if not exists emision_cheques text; -- 428
alter table public.proveedores add column if not exists transaccion_anterior integer; -- 428
alter table public.proveedores add column if not exists transaccion2_anterior integer; -- 428
alter table public.vendedores add column if not exists estado_anterior text; -- 429
alter table public.clientes add column if not exists origen_anterior text; -- 429
alter table public.clientes add column if not exists nit_anterior text; -- 429
alter table public.clientes add column if not exists nit_repetido_anterior boolean; -- 429
alter table public.clientes add column if not exists tipo_precio_anterior integer; -- 429
alter table public.clientes add column if not exists estado_anterior text; -- 429
alter table public.clientes add column if not exists credito_dias_anterior integer; -- 429
alter table public.clientes add column if not exists pais_anterior integer; -- 429
alter table public.clientes add column if not exists departamento_anterior integer; -- 429
alter table public.clientes add column if not exists municipio_anterior integer; -- 429
alter table public.clientes add column if not exists forma_pago_anterior integer; -- 429
alter table public.clientes add column if not exists vendedor_codigo_anterior integer; -- 429
alter table public.clientes add column if not exists tipo_cliente_anterior integer; -- 429
alter table public.clientes add column if not exists agente_retenedor boolean; -- 429
alter table public.clientes add column if not exists usuario_ingresa_anterior text; -- 429
alter table public.clientes add column if not exists fecha_ingresa_anterior timestamp; -- 429
alter table public.clientes add column if not exists usuario_modifica_anterior text; -- 429
alter table public.clientes add column if not exists fecha_modifica_anterior timestamp; -- 429
alter table public.clientes add column if not exists tiene_credito boolean; -- 429
alter table public.clientes add column if not exists bodega_anterior integer; -- 429
alter table public.clientes add column if not exists modo_entrega_anterior text; -- 429
alter table public.clientes add column if not exists tipo_docto_id_anterior text; -- 429
alter table public.tipos_medida add column if not exists codigo_anterior integer; -- 430
alter table public.tipos_precio add column if not exists codigo_anterior integer; -- 430
alter table public.tipos_precio add column if not exists factor_valor numeric(12, 4); -- 430
alter table public.clasificaciones_producto add column if not exists codigo_anterior integer; -- 431
alter table public.clasificaciones_producto add column if not exists creada_al_migrar boolean not null default false; -- 431
alter table public.tipos_producto add column if not exists codigo_anterior integer; -- 430
alter table public.tipos_producto add column if not exists cuenta_inventarios_anterior text; -- 430
alter table public.tipos_producto add column if not exists cuenta_facturacion_anterior text; -- 430
alter table public.tipos_producto add column if not exists version_anterior integer; -- 430
alter table public.tipos_producto add column if not exists siglas_anterior text; -- 430
alter table public.presentaciones_producto add column if not exists codigo_anterior integer; -- 430
create index if not exists tipos_producto_codigo_anterior_idx on public.tipos_producto (localidad_id, codigo_anterior); -- 430
alter table public.clasificaciones_producto add column if not exists cuenta_codigo_anterior text; -- 431
alter table public.clasificaciones_producto add column if not exists version_cuenta_anterior integer; -- 431
alter table public.clasificaciones_producto add column if not exists tipo_anterior text; -- 431
alter table public.clasificaciones_producto add column if not exists clasificacion_venta_anterior text; -- 431
alter table public.motivos_ajuste add column if not exists codigo_anterior integer; -- 431
alter table public.personas add column if not exists clave_anterior text; -- 432
alter table public.personas add column if not exists persona_anterior text; -- 432
alter table public.personas add column if not exists tipo_persona_anterior integer; -- 432
alter table public.personas add column if not exists estado_civil_anterior text; -- 432
alter table public.personas add column if not exists escolaridad_anterior integer; -- 432
alter table public.personas add column if not exists profesion_anterior integer; -- 432
alter table public.personas add column if not exists orden_cedula text; -- 432
alter table public.personas add column if not exists registro_cedula text; -- 432
alter table public.personas add column if not exists siglas_di text; -- 432
alter table public.personas add column if not exists numero_di text; -- 432
alter table public.personas add column if not exists direccion_casa text; -- 432
alter table public.personas add column if not exists aldea_codigo integer; -- 432
alter table public.personas add column if not exists pais_trabajo_id bigint; -- 432
alter table public.personas add column if not exists correo_2 text; -- 432
alter table public.personas add column if not exists zona_cobro integer; -- 432
alter table public.personas add column if not exists cuenta_bancaria text; -- 432
alter table public.personas add column if not exists banco_codigo integer; -- 432
alter table public.personas add column if not exists agente_retenedor boolean; -- 432
alter table public.personas add column if not exists entidad_venta integer; -- 432
alter table public.personas add column if not exists cuenta_propia boolean; -- 432
alter table public.personas add column if not exists empresa_propia boolean; -- 432
alter table public.personas add column if not exists mostrar boolean; -- 432
alter table public.personas add column if not exists autorizaciones_diarias integer; -- 432
alter table public.personas add column if not exists fecha_ingreso_anterior timestamp; -- 432
alter table public.personas add column if not exists usuario_ingresa_anterior text; -- 432
alter table public.personas add column if not exists fecha_actualizacion_anterior timestamp; -- 432
alter table public.personas add column if not exists usuario_actualiza_anterior text; -- 432
alter table public.personas add column if not exists revisado boolean; -- 432
alter table public.personas add column if not exists usuario_revisa text; -- 432
alter table public.personas add column if not exists fecha_revision timestamp; -- 432
alter table public.personas add column if not exists datos_anteriores jsonb; -- 432
create unique index if not exists personas_clave_anterior on public.personas (organizacion_id, clave_anterior) where clave_anterior is not null; -- 432
create index if not exists personas_nit_buscar on public.personas (organizacion_id, upper(nit)) where nit is not null; -- 432
alter table public.compras add column if not exists modulo_factura integer; -- 433
alter table public.compras add column if not exists numero_cheque text; -- 433
alter table public.compras add column if not exists usuario_modifica_anterior text; -- 433
alter table public.compras add column if not exists fecha_modifica_anterior date; -- 433
alter table public.compras add column if not exists tipo_compra_anterior text; -- 433
alter table public.compras add column if not exists poliza_anio integer; -- 433
alter table public.compras add column if not exists poliza_mes integer; -- 433
alter table public.compras add column if not exists poliza_numero integer; -- 433
alter table public.compras add column if not exists pct_iva numeric; -- 433
alter table public.compras add column if not exists pct_retencion numeric; -- 433
alter table public.compras add column if not exists propina numeric; -- 433
alter table public.compras add column if not exists fecha_transferencia date; -- 433
alter table public.compras add column if not exists clasificacion_pago integer; -- 433
alter table public.compras add column if not exists usuario_autoriza text; -- 433
alter table public.compras add column if not exists tipo_periodo_compra text; -- 433
alter table public.compras add column if not exists transaccion_retencion integer; -- 433
alter table public.compras add column if not exists valor_cambio_anterior numeric; -- 433
alter table public.compras add column if not exists origen_anterior text; -- 433
alter table public.compras add column if not exists compra_anterior integer; -- 433
alter table public.compras add column if not exists documento_anterior text; -- 433
alter table public.compras add column if not exists proveedor_anterior integer; -- 433
alter table public.compras add column if not exists transaccion_anterior integer; -- 433
alter table public.compras add column if not exists regimen_isr_anterior integer; -- 433
alter table public.compras add column if not exists fecha_ingreso_anterior timestamp; -- 433
alter table public.compras add column if not exists usuario_anula_anterior text; -- 433
alter table public.compras add column if not exists fecha_anula_anterior timestamp; -- 433
alter table public.compras add column if not exists cuenta_bancaria_anterior text; -- 433
alter table public.compras add column if not exists transferencia_anterior text; -- 433
alter table public.compras add column if not exists banco_anterior integer; -- 433
alter table public.compras add column if not exists contrasena_anterior text; -- 433
alter table public.compras add column if not exists exento_anterior numeric; -- 433
alter table public.compras add column if not exists anio_presentacion_anterior integer; -- 433
alter table public.compras add column if not exists retencion_valor_anterior numeric; -- 433
alter table public.compras add column if not exists fecha_documento_anterior text; -- 433
alter table public.compras add column if not exists fecha_vencimiento_anterior text; -- 433
alter table public.compras add column if not exists descuentos_anterior numeric; -- 433
alter table public.compras add column if not exists subtotal_anterior numeric; -- 433
alter table public.compras add column if not exists proyecto_anterior integer; -- 433
alter table public.compras add column if not exists tipo_operacion_anterior integer; -- 433
alter table public.compras add column if not exists rubro_anterior integer; -- 433
alter table public.compras add column if not exists tipo_rubro_anterior text; -- 433
alter table public.compras add column if not exists cuenta_contable_anterior text; -- 433
alter table public.compras add column if not exists centro_costo_anterior text; -- 433
alter table public.compras add column if not exists estado_conta_anterior text; -- 433
alter table public.compras add column if not exists banco_proveedor_anterior integer; -- 433
alter table public.compras add column if not exists penalizacion_vencimiento_anterior numeric; -- 433
create unique index if not exists compras_origen_anterior_uk on public.compras (localidad_id, origen_anterior, compra_anterior) where origen_anterior is not null; -- 433
alter table public.clasificaciones_compra add column if not exists tipo text; -- 433
alter table public.clasificaciones_compra add column if not exists columna text; -- 433
alter table public.clasificaciones_compra add column if not exists incluir_reporte_facturas boolean; -- 433
alter table public.compra_items add column if not exists cantidad_anterior numeric; -- 434
alter table public.compra_items add column if not exists costo_total_anterior numeric; -- 434
alter table public.compra_liquidaciones add column if not exists observaciones text; -- 436
alter table public.compra_liquidaciones add column if not exists anio_poliza integer; -- 436
alter table public.compra_liquidaciones add column if not exists mes_poliza integer; -- 436
alter table public.compra_liquidaciones add column if not exists poliza integer; -- 436
alter table public.compra_liquidaciones add column if not exists abono numeric(18, 2); -- 436
alter table public.compra_liquidaciones add column if not exists abono_aplicado numeric(18, 2); -- 436
alter table public.compra_liquidaciones add column if not exists excedente numeric(18, 2); -- 436
alter table public.compra_liquidaciones add column if not exists aplica_saldo boolean not null default true; -- 436
alter table public.cajas_chicas add column if not exists centro_costo_id bigint references public.centros_costo(id) on delete set null; -- 437
alter table public.cajas_chicas add column if not exists centro_costo_anterior text; -- 437
alter table public.cajas_chicas add column if not exists cuenta_x_pagar_id bigint references public.cuentas(id) on delete set null; -- 437
alter table public.cajas_chicas add column if not exists cuenta_x_pagar_anterior text; -- 437
alter table public.cajas_chicas add column if not exists proyecto_anterior integer; -- 437
alter table public.cajas_chicas add column if not exists verifica_liquidacion boolean; -- 437
alter table public.cajas_chicas add column if not exists origen_anterior text; -- 437
alter table public.cajas_chicas add column if not exists usuario_anterior text; -- 437
alter table public.cajas_chicas add column if not exists tipo_anterior text; -- 437
alter table public.cajas_chicas add column if not exists tipo_movimiento_anterior text; -- 437
alter table public.cajas_chicas add column if not exists version_cuenta_anterior integer; -- 437
alter table public.cajas_chicas add column if not exists transaccion_id bigint references public.transacciones_contables(id) on delete set null; -- 437
alter table public.cajas_chicas add column if not exists usuario_liquida text; -- 437
alter table public.cajas_chicas add column if not exists carga_masiva boolean not null default false; -- 437
alter table public.cajas_chicas add column if not exists cuenta_caja_id bigint references public.cuentas(id); -- 437
alter table public.caja_periodos add column if not exists cuenta_bancaria_anterior text; -- 437
alter table public.caja_periodos add column if not exists numero_nota_anterior integer; -- 437
alter table public.caja_periodos add column if not exists nota_anterior integer; -- 437
alter table public.caja_periodos add column if not exists estado_conta_anterior text; -- 437
alter table public.caja_periodos add column if not exists estado_caja_anterior text; -- 437
alter table public.caja_periodos add column if not exists fecha_cierre_anterior timestamp; -- 437
alter table public.caja_periodos add column if not exists usuario_cierre_anterior text; -- 437
alter table public.caja_periodos add column if not exists liquidacion_anterior numeric(18, 2); -- 437
alter table public.caja_periodos add column if not exists cuenta_bancaria2_anterior text; -- 437
alter table public.caja_periodos add column if not exists poliza_anterior integer; -- 437
alter table public.caja_periodos add column if not exists archivo_anterior integer; -- 437
alter table public.caja_periodos add column if not exists origen_anterior text; -- 437
alter table public.caja_periodos add column if not exists fecha_creacion_anterior timestamp; -- 437
alter table public.caja_periodos add column if not exists cuadrada boolean; -- 437
alter table public.caja_periodos add column if not exists liquidada_anterior boolean; -- 437
alter table public.caja_periodos add column if not exists fecha_liquidacion_anterior timestamp; -- 437
alter table public.caja_periodos add column if not exists usuario_liquida_anterior text; -- 437
alter table public.caja_periodos add column if not exists estado_anterior text; -- 437
alter table public.caja_documentos add column if not exists centro_costo_id bigint references public.centros_costo(id) on delete set null; -- 438
alter table public.caja_documentos add column if not exists proyecto_anterior integer; -- 438
alter table public.caja_documentos add column if not exists rubro_anterior text; -- 438
alter table public.caja_documentos add column if not exists tipo_rubro_anterior text; -- 438
alter table public.caja_documentos add column if not exists iva_importacion numeric(18, 2); -- 438
alter table public.caja_documentos add column if not exists dai numeric(18, 2); -- 438
alter table public.caja_documentos add column if not exists estado_conta_anterior text; -- 438
alter table public.caja_documentos add column if not exists origen_anterior text; -- 438
alter table public.caja_documentos add column if not exists movimiento_anterior integer; -- 438
alter table public.caja_documentos add column if not exists tipo_documento_anterior integer; -- 438
alter table public.caja_documentos add column if not exists tipo_documento_id bigint references public.tipos_documento_compra(id); -- 438
alter table public.caja_documentos add column if not exists clasificacion_anterior integer; -- 438
alter table public.caja_documentos add column if not exists clasificacion_id bigint references public.clasificaciones_compra(id); -- 438
alter table public.caja_documentos add column if not exists proveedor_id bigint references public.proveedores(id); -- 438
alter table public.caja_documentos add column if not exists valor_anterior numeric(18, 2); -- 438
alter table public.caja_documentos add column if not exists total_factura numeric(18, 2); -- 438
alter table public.caja_documentos add column if not exists moneda_integracion integer; -- 438
alter table public.caja_documentos add column if not exists valor_cambio_anterior numeric(18, 6); -- 438
alter table public.caja_documentos add column if not exists anticipo boolean; -- 438
alter table public.caja_documentos add column if not exists propina numeric(18, 2); -- 438
alter table public.caja_documentos add column if not exists porcentaje_retencion numeric(6, 2); -- 438
alter table public.caja_documentos add column if not exists aplica_inguat boolean; -- 438
alter table public.caja_documentos add column if not exists cuenta_codigo_anterior text; -- 438
alter table public.caja_documentos add column if not exists version_cuenta_anterior integer; -- 438
alter table public.caja_documentos add column if not exists cuenta_propina_id bigint references public.cuentas(id); -- 438
alter table public.caja_documentos add column if not exists cuenta_propina_codigo_anterior text; -- 438
alter table public.caja_documentos add column if not exists version_propina_anterior integer; -- 438
alter table public.caja_documentos add column if not exists tipo_factura text; -- 438
alter table public.caja_documentos add column if not exists tipo_gasto_anterior text; -- 438
alter table public.caja_documentos add column if not exists persona_gasto text; -- 438
alter table public.caja_documentos add column if not exists exento_anterior numeric(18, 2); -- 438
alter table public.caja_documentos add column if not exists fecha_ingreso_anterior timestamp; -- 438
alter table public.caja_documentos add column if not exists centro_costo_anterior text; -- 438
alter table public.caja_documentos add column if not exists proveedor_nombre_anterior text; -- 438
alter table public.caja_lineas add column if not exists movimiento_anterior integer; -- 439
alter table public.caja_lineas add column if not exists linea_anterior integer; -- 439
alter table public.caja_lineas add column if not exists cuenta_codigo_anterior text; -- 439
alter table public.caja_lineas add column if not exists version_cuenta_anterior integer; -- 439
alter table public.caja_lineas add column if not exists debe_mi numeric(18, 2); -- 439
alter table public.caja_lineas add column if not exists haber_mi numeric(18, 2); -- 439
alter table public.caja_lineas add column if not exists centro_costo_id bigint references public.centros_costo(id) on delete set null; -- 439
alter table public.caja_lineas add column if not exists centro_costo_anterior text; -- 439
alter table public.caja_lineas add column if not exists documento_id bigint references public.caja_documentos(id) on delete set null; -- 439
create index if not exists caja_lineas_documento_idx on public.caja_lineas (documento_id); -- 439
alter table public.movimientos_bancarios add column if not exists origen_anterior text; -- 444
alter table public.movimientos_bancarios add column if not exists proveedor_codigo_anterior integer; -- 444
alter table public.movimientos_bancarios add column if not exists procesado boolean; -- 444
alter table public.movimientos_bancarios add column if not exists tipo_anterior text; -- 444
alter table public.movimientos_bancarios add column if not exists conciliado_anterior text; -- 444
alter table public.movimientos_bancarios add column if not exists fecha_anulacion_anterior date; -- 440
alter table public.movimientos_bancarios add column if not exists motivo_anulacion_codigo integer; -- 440
alter table public.movimientos_bancarios add column if not exists moneda_integracion integer; -- 444
alter table public.movimientos_bancarios add column if not exists valor_cambio_anterior numeric(18, 6); -- 444
alter table public.movimientos_bancarios add column if not exists lugar text; -- 440
alter table public.movimientos_bancarios add column if not exists postfechado boolean; -- 440
alter table public.movimientos_bancarios add column if not exists usuario_modifica_anterior text; -- 442
alter table public.movimientos_bancarios add column if not exists fecha_modifica_anterior timestamp; -- 440
alter table public.movimientos_bancarios add column if not exists transaccion_anterior integer; -- 444
alter table public.movimientos_bancarios add column if not exists negociable_anterior text; -- 440
alter table public.movimientos_bancarios add column if not exists fecha_ingreso_anterior timestamp; -- 440
alter table public.movimientos_bancarios add column if not exists obviar_anticipo boolean; -- 440
alter table public.movimientos_bancarios add column if not exists observaciones_anulacion text; -- 440
alter table public.movimientos_bancarios add column if not exists valor_mi numeric(18, 2); -- 444
alter table public.movimientos_bancarios add column if not exists tipo_rubro text; -- 444
alter table public.movimientos_bancarios add column if not exists documento_mig text; -- 440
alter table public.movimientos_bancarios add column if not exists valor_anterior numeric(18, 2); -- 444
alter table public.movimientos_bancarios add column if not exists cuenta_bancaria_anterior text; -- 444
alter table public.movimientos_bancarios add column if not exists anio_poliza_anterior integer; -- 444
alter table public.movimientos_bancarios add column if not exists mes_poliza_anterior integer; -- 444
alter table public.movimientos_bancarios add column if not exists poliza_anterior integer; -- 444
alter table public.movimientos_bancarios add column if not exists tipo_transaccion_anterior integer; -- 440
alter table public.movimientos_bancarios add column if not exists rubro_fe integer; -- 444
alter table public.movimientos_bancarios add column if not exists anio_fl integer; -- 444
alter table public.movimientos_bancarios add column if not exists mes_fl integer; -- 444
alter table public.movimientos_bancarios add column if not exists semana_fl integer; -- 444
alter table public.movimientos_bancarios add column if not exists rubro_anterior integer; -- 444
alter table public.movimientos_bancarios add column if not exists linea_rubro_anterior integer; -- 444
alter table public.movimientos_bancarios add column if not exists tipo_nomina_anterior integer; -- 440
alter table public.movimientos_bancarios add column if not exists nomina_anterior integer; -- 440
alter table public.movimientos_bancarios add column if not exists proyecto_anterior integer; -- 444
alter table public.movimientos_bancarios add column if not exists revisado boolean; -- 440
alter table public.movimientos_bancarios add column if not exists estado_conta_anterior text; -- 444
alter table public.movimientos_bancarios add column if not exists tipo_operacion_anterior integer; -- 444
alter table public.movimientos_bancarios add column if not exists cheque_prefecha boolean; -- 440
alter table public.movimientos_bancarios add column if not exists prefechado_anterior text; -- 440
alter table public.movimientos_bancarios add column if not exists cuenta_banco_recibe text; -- 440
alter table public.movimientos_bancarios add column if not exists autoriza_recibe text; -- 440
alter table public.movimientos_bancarios add column if not exists proyecto_recibe integer; -- 440
alter table public.movimientos_bancarios add column if not exists codigo_banco text; -- 440
alter table public.movimiento_lineas add column if not exists debe_mi numeric(18, 2); -- 444
alter table public.movimiento_lineas add column if not exists haber_mi numeric(18, 2); -- 444
alter table public.movimiento_lineas add column if not exists cuenta_codigo_anterior text; -- 444
alter table public.movimiento_lineas add column if not exists version_cuenta_anterior integer; -- 444
alter table public.movimiento_lineas add column if not exists tipo_int_centro text; -- 444
alter table public.movimiento_lineas add column if not exists centro_costo_anterior text; -- 444
alter table public.movimientos_bancarios add column if not exists datos_anteriores jsonb; -- 445
comment on column public.movimientos_bancarios.datos_anteriores is 'Columnas del sistema anterior sin campo propio (constructora, urbanización, lote, desembolso, empleado, cierre…), con su nombre original.'; -- 445
alter table public.movimientos_bancarios add column if not exists deposito_anterior integer; -- 442
alter table public.movimientos_bancarios add column if not exists banco_anterior integer; -- 442
alter table public.movimientos_bancarios add column if not exists estatus_anterior text; -- 442
alter table public.movimientos_bancarios add column if not exists tipo_generacion_anterior text; -- 442
alter table public.movimientos_bancarios add column if not exists letra_deposito text; -- 442
alter table public.movimientos_bancarios add column if not exists cliente_codigo_anterior integer; -- 444
alter table public.movimientos_bancarios add column if not exists recibo_anterior text; -- 444
alter table public.movimientos_bancarios add column if not exists fecha_anterior timestamp; -- 444
alter table public.movimientos_bancarios add column if not exists fecha_modifica_anterior date; -- 442
alter table public.movimiento_lineas add column if not exists usuario_ingresa_anterior text; -- 442
alter table public.movimiento_lineas add column if not exists fecha_ingresa_anterior timestamp; -- 442
alter table public.movimiento_lineas add column if not exists usuario_modifica_anterior text; -- 442
alter table public.movimiento_lineas add column if not exists fecha_modifica_anterior timestamp; -- 442
create index if not exists movimientos_bancarios_deposito_anterior on public.movimientos_bancarios (localidad_id, tipo, deposito_anterior) where deposito_anterior is not null; -- 442
alter table public.movimientos_bancarios add column if not exists semana_rubro_anterior integer; -- 444
alter table public.movimientos_bancarios add column if not exists anio_rubro_anterior integer; -- 444
alter table public.movimientos_bancarios add column if not exists nota_anterior integer; -- 444
alter table public.movimientos_bancarios add column if not exists uso_nota text; -- 444
create index if not exists movimientos_bancarios_nota_anterior on public.movimientos_bancarios (cuenta_bancaria_id, tipo, nota_anterior) where nota_anterior is not null; -- 444
create index if not exists movimientos_bancarios_nota_localidad on public.movimientos_bancarios (localidad_id, nota_anterior) where nota_anterior is not null; -- 444
alter table public.conciliaciones add column if not exists saldo_anterior numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists numero_cheques integer; -- 446
alter table public.conciliaciones add column if not exists cheques_anulados integer; -- 446
alter table public.conciliaciones add column if not exists valor_cheques_anulados numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists valor_cheques numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists cheques_circulacion integer; -- 446
alter table public.conciliaciones add column if not exists valor_cheques_circulacion numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists cheques_cobrados integer; -- 446
alter table public.conciliaciones add column if not exists valor_cheques_cobrados numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists numero_depositos integer; -- 446
alter table public.conciliaciones add column if not exists valor_depositos numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists depositos_circulacion integer; -- 446
alter table public.conciliaciones add column if not exists valor_depositos_circulacion numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists notas_cre integer; -- 446
alter table public.conciliaciones add column if not exists valor_notas_cre numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists notas_cre_circulacion integer; -- 446
alter table public.conciliaciones add column if not exists valor_notas_cre_circulacion numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists notas_de integer; -- 446
alter table public.conciliaciones add column if not exists valor_notas_de numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists notas_de_circulacion integer; -- 446
alter table public.conciliaciones add column if not exists valor_notas_de_circulacion numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists saldo_actual numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists diferencias numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists fecha_inicial date; -- 446
alter table public.conciliaciones add column if not exists fecha_final date; -- 446
alter table public.conciliaciones add column if not exists mi_valor_cheques numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists mi_valor_cheques_anulados numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists mi_valor_cheques_circulacion numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists mi_valor_cheques_cobrados numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists mi_valor_depositos numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists mi_valor_depositos_circulacion numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists mi_valor_notas_cre numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists mi_valor_notas_cre_circulacion numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists mi_valor_notas_de numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists mi_valor_notas_de_circulacion numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists mi_saldo_anterior numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists mi_saldo_segun_banco numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists mi_saldo_actual numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists mi_diferencias numeric(18, 2); -- 446
alter table public.conciliaciones add column if not exists fecha_cierre_anterior date; -- 446
alter table public.conciliaciones add column if not exists origen_anterior text; -- 446
comment on column public.conciliaciones.origen_anterior is 'MIGRADO: conciliación del sistema anterior (sus totales del mes vienen en las columnas *_circulacion, valor_* y mi_*).'; -- 446
alter table public.facturas_venta add column if not exists factura_anterior integer; -- 448
alter table public.facturas_venta add column if not exists serie_fisica_anterior text; -- 448
alter table public.facturas_venta add column if not exists factura_fisica_anterior text; -- 448
alter table public.facturas_venta add column if not exists fecha_anterior date; -- 448
alter table public.facturas_venta add column if not exists id_anterior integer; -- 448
alter table public.facturas_venta add column if not exists no_interno_anterior text; -- 448
alter table public.facturas_venta add column if not exists moneda_anterior integer; -- 448
alter table public.facturas_venta add column if not exists estado_anterior text; -- 448
alter table public.facturas_venta add column if not exists total_anterior numeric(18, 2); -- 448
alter table public.facturas_venta add column if not exists bodega_anterior integer; -- 448
alter table public.facturas_venta add column if not exists bodega_nombre_anterior text; -- 448
alter table public.facturas_venta add column if not exists persona_anterior text; -- 448
alter table public.facturas_venta add column if not exists tipo_precio_anterior integer; -- 448
alter table public.facturas_venta add column if not exists vendedor_anterior integer; -- 448
alter table public.facturas_venta add column if not exists vendedor_nombre_anterior text; -- 448
alter table public.facturas_venta add column if not exists tipo_documento_anterior text; -- 448
alter table public.facturas_venta add column if not exists tipo_factura_anterior text; -- 448
alter table public.facturas_venta add column if not exists forma_pago_anterior integer; -- 448
alter table public.facturas_venta add column if not exists clasificacion_anterior integer; -- 448
alter table public.facturas_venta add column if not exists clasificacion_cc_anterior text; -- 448
alter table public.facturas_venta add column if not exists dias_credito_anterior integer; -- 448
alter table public.facturas_venta add column if not exists transaccion_anterior integer; -- 448
alter table public.facturas_venta add column if not exists usuario_ingresa_anterior text; -- 448
alter table public.facturas_venta add column if not exists fecha_ingresa_anterior timestamp; -- 448
alter table public.facturas_venta add column if not exists usuario_modifica_anterior text; -- 448
alter table public.facturas_venta add column if not exists fecha_modifica_anterior timestamp; -- 448
alter table public.facturas_venta add column if not exists codigo_documento_anterior integer; -- 448
alter table public.facturas_venta add column if not exists mensajero_nombre_anterior text; -- 448
alter table public.facturas_venta add column if not exists mensajero_dpi_anterior text; -- 448
alter table public.facturas_venta add column if not exists repenvio_nombre_anterior text; -- 448
alter table public.facturas_venta add column if not exists repenvio_direccion_anterior text; -- 448
alter table public.facturas_venta add column if not exists transaccion2_anterior integer; -- 448
alter table public.facturas_venta add column if not exists fecha_pago_anterior date; -- 448
alter table public.facturas_venta add column if not exists clasificacion_doc_anterior text; -- 448
alter table public.facturas_venta add column if not exists fechas_completas_anterior boolean; -- 448
alter table public.facturas_venta add column if not exists activar_despacho_anterior boolean; -- 448
alter table public.facturas_venta add column if not exists usuario_imprime_anterior text; -- 448
alter table public.facturas_venta add column if not exists fecha_imprime_anterior timestamp; -- 448
alter table public.facturas_venta add column if not exists estado_despacho_anterior text; -- 448
alter table public.facturas_venta add column if not exists modo_entrega_anterior text; -- 448
alter table public.facturas_venta add column if not exists autoriza_credito_extra_anterior boolean; -- 448
alter table public.facturas_venta add column if not exists usuario_autoriza_credito_anterior text; -- 448
alter table public.facturas_venta add column if not exists fecha_autoriza_credito_anterior timestamp; -- 448
alter table public.facturas_venta add column if not exists agente_retenedor_exp_anterior boolean; -- 448
alter table public.facturas_venta add column if not exists agente_retenedor_esp_anterior boolean; -- 448
alter table public.facturas_venta add column if not exists gastos_admon_anterior boolean; -- 448
alter table public.facturas_venta add column if not exists consignatario_nombre_anterior text; -- 448
alter table public.facturas_venta add column if not exists consignatario_direccion_anterior text; -- 448
alter table public.facturas_venta add column if not exists no_guia_anterior text; -- 448
alter table public.facturas_venta add column if not exists transporte_anterior text; -- 448
alter table public.facturas_venta add column if not exists piloto_anterior text; -- 448
alter table public.facturas_venta add column if not exists observaciones_transporte_anterior text; -- 448
alter table public.facturas_venta add column if not exists persona_entrega_anterior text; -- 448
alter table public.facturas_venta add column if not exists tipo_doc_identificacion_anterior text; -- 448
alter table public.facturas_venta add column if not exists observaciones_anterior text; -- 448
alter table public.facturas_venta add column if not exists retencion_isr_anterior numeric(18, 2); -- 448
alter table public.facturas_venta add column if not exists anio_poliza_anterior integer; -- 448
alter table public.facturas_venta add column if not exists mes_poliza_anterior integer; -- 448
alter table public.facturas_venta add column if not exists poliza_anterior integer; -- 448
alter table public.facturas_venta add column if not exists cotizacion_anterior integer; -- 448
alter table public.facturas_venta add column if not exists pct_descuento_anterior numeric(7, 2); -- 448
alter table public.facturas_venta add column if not exists estado_conta_anterior text; -- 448
alter table public.facturas_venta add column if not exists origen_mercaderia_anterior text; -- 448
alter table public.facturas_venta add column if not exists origen_anterior text; -- 448
alter table public.factura_venta_lineas add column if not exists unidad_medida_prod_anterior integer; -- 448
alter table public.factura_venta_lineas add column if not exists clasificacion_anterior text; -- 448
alter table public.factura_venta_lineas add column if not exists descuento numeric(18, 2); -- 448
alter table public.factura_venta_lineas add column if not exists descuento_mi numeric(18, 2); -- 448
alter table public.factura_venta_lineas add column if not exists codigo_producto_anterior text; -- 448
alter table public.factura_venta_lineas add column if not exists fechas_completas_anterior boolean; -- 448
alter table public.factura_venta_lineas add column if not exists aut_cambio_precio_anterior boolean; -- 448
alter table public.factura_venta_lineas add column if not exists costo_unitario numeric(18, 8); -- 448
alter table public.factura_venta_lineas add column if not exists costo_unitario_mi numeric(18, 8); -- 448
alter table public.factura_venta_lineas add column if not exists precio_costo_anterior numeric(18, 8); -- 448
alter table public.factura_venta_lineas add column if not exists precio_costo_total_anterior numeric(18, 2); -- 448
alter table public.factura_venta_lineas add column if not exists monto_impuesto_anterior numeric(18, 2); -- 448
alter table public.factura_venta_lineas add column if not exists valor_mi_anterior numeric(18, 2); -- 448
alter table public.factura_venta_lineas add column if not exists origen_anterior text; -- 448
alter table public.factura_venta_contable add column if not exists centro_costo_anterior text; -- 448
alter table public.factura_venta_contable add column if not exists debe_mi numeric(18, 2); -- 448
alter table public.factura_venta_contable add column if not exists haber_mi numeric(18, 2); -- 448
alter table public.factura_venta_contable add column if not exists cuenta_codigo_anterior text; -- 448
alter table public.factura_venta_contable add column if not exists version_cuenta_anterior integer; -- 448
create unique index if not exists facturas_venta_factura_anterior on public.facturas_venta (localidad_id, factura_anterior) where factura_anterior is not null; -- 448
create index if not exists facturas_venta_localidad_numero on public.facturas_venta (localidad_id, numero); -- 448
alter table public.facturas_venta add column if not exists datos_anteriores jsonb; -- 449
comment on column public.facturas_venta.datos_anteriores is 'Columnas del sistema anterior sin campo propio (constructora, urbanización, lote, desembolso, empleado, cierre…), con su nombre original.'; -- 449
alter table public.partidas add column if not exists origen_anterior text; -- 451
alter table public.partidas add column if not exists estado_anterior text; -- 451
alter table public.partidas add column if not exists modulo_anterior integer; -- 451
alter table public.partidas add column if not exists tipo_anterior text; -- 451
alter table public.partidas add column if not exists aprobada_anterior text; -- 451
alter table public.partidas add column if not exists clasificacion_anterior text; -- 451
alter table public.partidas add column if not exists transaccion_anterior integer; -- 451
alter table public.partidas add column if not exists transaccion_id bigint references public.transacciones_contables(id) on delete set null; -- 451
alter table public.partidas add column if not exists moneda_integracion integer; -- 451
alter table public.partidas add column if not exists valor_cambio_anterior numeric(18, 6); -- 451
alter table public.partidas add column if not exists anticipo boolean; -- 451
alter table public.partidas add column if not exists definitiva_anterior text; -- 451
alter table public.partidas add column if not exists revisada boolean; -- 451
alter table public.partidas add column if not exists numero_anual_anterior integer; -- 451
alter table public.partidas add column if not exists tipo_nomina_anterior integer; -- 451
alter table public.partidas add column if not exists nomina_anterior integer; -- 451
alter table public.partidas add column if not exists transaccion_generada integer; -- 451
alter table public.partidas add column if not exists nombre_transaccion_anterior text; -- 451
alter table public.partidas add column if not exists archivo_anterior text; -- 451
alter table public.partidas add column if not exists estado_conta_anterior text; -- 451
alter table public.partidas add column if not exists documento_origen_anterior text; -- 451
alter table public.partidas add column if not exists apertura_cierre_anterior text; -- 451
alter table public.partida_lineas add column if not exists debe_mi numeric(18, 2); -- 451
alter table public.partida_lineas add column if not exists haber_mi numeric(18, 2); -- 451
alter table public.partida_lineas add column if not exists cuenta_codigo_anterior text; -- 451
alter table public.partida_lineas add column if not exists version_cuenta_anterior integer; -- 451
alter table public.partida_lineas add column if not exists tipo_int_centro text; -- 451
alter table public.partida_lineas add column if not exists debito_anterior numeric(18, 2); -- 451
alter table public.partida_lineas add column if not exists credito_anterior numeric(18, 2); -- 451
alter table public.partida_lineas add column if not exists origen_anterior text; -- 451
alter table public.partida_lineas add column if not exists centro_costo_anterior text; -- 451
alter table public.partida_lineas add column if not exists datos_anteriores jsonb; -- 451

notify pgrst, 'reload schema';
