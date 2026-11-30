-- Script 336 · Organización 10 (CONSISAV): facturación electrónica (FEL) del sistema anterior desde «Datos FEL CONSISAV» (.xls).
--   Archivos: CONS_CLIENTES (314), CONS_FACTURAS (1946), CONS_DETALLE_FACTURAS (4125), CONS_COMENTARIOS_DET_FACT (33), CONS_NOTAS_ELECTRONICAS (6), CONS_DETALLE_NOTAS_ELECT (7), CONS_ANULACION_DTE (234), CONS_DET_ANULACION_DTE (234), CONS_FEL_DTE (2250), CONS_FEL_DTE_EMISOR (2250), CONS_FEL_DTE_RECEPTOR (2250), CONS_FEL_RESULTADO (2507), CONS_FEL_IMPUESTOS (2246), CONS_FEL_DTE_NOTAS (15), CONS_FEL_ANULACIONES (265), CONS_FEL_DTE_ADENDAS (2231), CONS_FEL_ITEMS (5538), CONS_FEL_ITEMS_IMPUESTOS (5538), CONS_FEL_DTE_FRASES (2247), CONS_FEL_COMENTARIOS_ITEMS (39), CONS_FEL_ID (10000), CONS_TIPOS_DOCUMENTOS_DTE (14), CONS_TIPOS_FRASES_DTE (4), CONS_COD_ESCENARIO_DTE (17), CONS_INCOTERM (11), CONS_FRASES_DTE (10), CONS_CORRELATIVO_INTERNO_DTE (7), CONS_CONEXION_DTE (12).
--   Las localidades 1 a 4 de los archivos son las empresas que eran 15-01 a 15-04 y que el script 332 pasó a la organización 10 (localidades.localidad_anterior).
--   Destino: clientes; facturas_venta, factura_venta_lineas y factura_venta_comentarios; notas_venta y nota_venta_lineas; anulaciones_dte; correlativos_dte;
--   historial FEL en sat_dte (con emisor, receptor, resultado e impuestos), sat_dte_items, sat_dte_frases, sat_dte_adendas, sat_dte_anulaciones y sat_fel_ids;
--   emisores, establecimientos, frases del emisor y conexión con COFIDI; catálogos de tipos de documento FEL, frases, escenarios e Incoterms.
--   Esta migración es la parte 0 (estructura y catálogos). Las partes con datos contienen datos de empresas y clientes y solo están en la copia local.
--   No se migran: REQUESTOR, USUARIO y CONTRASEÑA de CONS_CONEXION_DTE (credenciales: secretos del servidor); CONS_FEL_PROCESO_XML.sql y
--   CONS_CONSULTA_NIT.sql (solo la estructura de las tablas, sin datos).
--   Columnas vacías en los archivos: CONS_CLIENTES.VENDEDOR, CONS_CLIENTES.DIRECCION_ENVIO, CONS_CLIENTES.NOMBRE_CONSIGNATARIO, CONS_CLIENTES.DIRECCION_CONSIGNATARIO, CONS_CLIENTES.CODIGO_CONSIGNATARIO, CONS_CLIENTES.NOMBRE_COMPRADOR, CONS_CLIENTES.DIRECCION_COMPRADOR, CONS_CLIENTES.CODIGO_COMPRADOR, CONS_FACTURAS.SERIE_FACTURA, CONS_FACTURAS.FACTURA_FISICA, CONS_FACTURAS.FECHA, CONS_FACTURAS.CODIGO_POSTAL, CONS_FACTURAS.VENDEDOR, CONS_FACTURAS.NOMBRE_VENDEDOR, CONS_FACTURAS.METODO_PAGO, CONS_FACTURAS.CONTRASEÑA, CONS_FACTURAS.INCOTERM, CONS_FACTURAS.TRANSACCION, CONS_FACTURAS.AÑO_POLIZA, CONS_FACTURAS.MES_POLIZA, CONS_FACTURAS.POLIZA, CONS_FACTURAS.RETENCION_ISR, CONS_FACTURAS.RETENCION_IVA, CONS_FACTURAS.NOMBRE_CONSIGNATARIO, CONS_FACTURAS.DIRECCION_CONSIGNATARIO, CONS_NOTAS_ELECTRONICAS.PERSONA, CONS_NOTAS_ELECTRONICAS.DPI, CONS_NOTAS_ELECTRONICAS.CODIGO_POSTAL, CONS_NOTAS_ELECTRONICAS.OBSERVACIONES, CONS_NOTAS_ELECTRONICAS.TRANSACCION, CONS_NOTAS_ELECTRONICAS.AÑO_POLIZA, CONS_NOTAS_ELECTRONICAS.MES_POLIZA, CONS_NOTAS_ELECTRONICAS.POLIZA, CONS_NOTAS_ELECTRONICAS.USUARIO_ANULA, CONS_NOTAS_ELECTRONICAS.FECHA_ANULA, CONS_ANULACION_DTE.NUMERO_AUTORIZACION, CONS_ANULACION_DTE.SERIE_ELECTRONICA, CONS_ANULACION_DTE.NUMERO_DTE, CONS_ANULACION_DTE.USR_MODIFICA, CONS_ANULACION_DTE.FECHA_MODIFICA, CONS_FEL_DTE.NUMERO_ACCESO, CONS_FEL_DTE.EXPORTACION, CONS_FEL_DTE_RECEPTOR.TIPO_ESPECIAL, CONS_FEL_DTE_NOTAS.REGIMEN_ANTIGUO, CONS_FEL_ITEMS_IMPUESTOS.CANTIDAD_UNIDADES_GRAVABLES.

-- Script 336 · parte 0 de 9 · Organización 10 (CONSISAV): estructura y catálogos de la facturación FEL del sistema anterior. Sin datos de empresas ni de clientes.
--   Se ejecuta UNA vez, antes de las partes 1 a 9. Solo agrega lo que falta (columnas, tablas, índices y catálogos); si ya existe, no lo cambia.
--   · Columnas que traen datos los archivos «Datos FEL CONSISAV» y no existían (127 revisadas: se crean solo las que falten).
--   · Tablas que usan los archivos y pueden faltar: correlativos_dte (CONS_CORRELATIVO_INTERNO_DTE), factura_venta_comentarios (CONS_COMENTARIOS_DET_FACT),
--     sat_dte_anulaciones (CONS_FEL_ANULACIONES) y sat_fel_ids (CONS_FEL_ID), con seguridad por filas.
--   · Índices únicos para cargar sin duplicar: notas por su número anterior y anulaciones de documentos por su número anterior.
--   · Catálogos: tipos de documento FEL de la organización 10 (CONS_TIPOS_DOCUMENTOS_DTE), tipos de frase (CONS_TIPOS_FRASES_DTE),
--     escenarios de frases (CONS_COD_ESCENARIO_DTE) e Incoterms (CONS_INCOTERM).
set lock_timeout = '20s';
do $chk$
begin
  if not exists (select 1 from public.organizaciones where id = 10) then raise exception 'No existe la organización 10.'; end if;
  if (select count(*) from public.localidades where organizacion_id = 10 and localidad_anterior like '15-%') < 4 then
    raise exception 'Faltan las empresas 15-01 a 15-04 en la organización 10 (ejecuta antes el script 332).';
  end if;
end $chk$;
do $col$
declare r record; v_n int := 0;
begin
  for r in select * from (values
    ('facturas_venta', 'factura_anterior', 'integer'),
    ('facturas_venta', 'id_anterior', 'integer'),
    ('facturas_venta', 'no_interno', 'text'),
    ('facturas_venta', 'no_interno_anterior', 'text'),
    ('facturas_venta', 'moneda_anterior', 'integer'),
    ('facturas_venta', 'valor_cambio_anterior', 'numeric(18, 8)'),
    ('facturas_venta', 'estado_anterior', 'text'),
    ('facturas_venta', 'total_anterior', 'numeric(18, 2)'),
    ('facturas_venta', 'total_mi_anterior', 'numeric(18, 2)'),
    ('facturas_venta', 'total_iva_anterior', 'numeric(18, 2)'),
    ('facturas_venta', 'codigo_documento_anterior', 'integer'),
    ('facturas_venta', 'tipo_documento_anterior', 'text'),
    ('facturas_venta', 'tipo_factura_anterior', 'text'),
    ('facturas_venta', 'forma_pago_anterior', 'integer'),
    ('facturas_venta', 'dias_credito_anterior', 'integer'),
    ('facturas_venta', 'fecha_estimada_pago_anterior', 'date'),
    ('facturas_venta', 'clasificacion_anterior', 'integer'),
    ('facturas_venta', 'exento_iva_anterior', 'text'),
    ('facturas_venta', 'agente_retenedor_anterior', 'text'),
    ('facturas_venta', 'serie_electronica_anterior', 'text'),
    ('facturas_venta', 'numero_dte_anterior', 'text'),
    ('facturas_venta', 'fecha_emision_anterior', 'timestamp'),
    ('facturas_venta', 'fecha_certificacion_anterior', 'timestamp'),
    ('facturas_venta', 'usuario_ingresa_anterior', 'text'),
    ('facturas_venta', 'fecha_ingresa_anterior', 'timestamp'),
    ('facturas_venta', 'usuario_modifica_anterior', 'text'),
    ('facturas_venta', 'fecha_modifica_anterior', 'timestamp'),
    ('facturas_venta', 'usuario_anula_anterior', 'text'),
    ('facturas_venta', 'fecha_anula_anterior', 'timestamp'),
    ('facturas_venta', 'nombre_cliente_anterior', 'text'),
    ('facturas_venta', 'nit_anterior', 'text'),
    ('facturas_venta', 'vehiculos_anterior', 'text'),
    ('facturas_venta', 'origen_anterior', 'text'),
    ('factura_venta_lineas', 'descuento', 'numeric(18, 2)'),
    ('factura_venta_lineas', 'descuento_mi', 'numeric(18, 2)'),
    ('factura_venta_lineas', 'clasificacion_anterior', 'text'),
    ('factura_venta_lineas', 'origen_anterior', 'text'),
    ('clientes', 'origen_anterior', 'text'),
    ('clientes', 'nit_anterior', 'text'),
    ('clientes', 'nit_repetido_anterior', 'boolean'),
    ('clientes', 'estado_anterior', 'text'),
    ('clientes', 'credito_dias_anterior', 'integer'),
    ('clientes', 'pais_anterior', 'integer'),
    ('clientes', 'departamento_anterior', 'integer'),
    ('clientes', 'municipio_anterior', 'integer'),
    ('clientes', 'forma_pago_anterior', 'integer'),
    ('clientes', 'tipo_cliente_anterior', 'integer'),
    ('clientes', 'agente_retenedor', 'boolean'),
    ('clientes', 'usuario_ingresa_anterior', 'text'),
    ('clientes', 'fecha_ingresa_anterior', 'timestamp'),
    ('clientes', 'usuario_modifica_anterior', 'text'),
    ('clientes', 'fecha_modifica_anterior', 'timestamp'),
    ('notas_venta', 'nota_anterior', 'integer'),
    ('notas_venta', 'tipo_nota_anterior', 'text'),
    ('notas_venta', 'id_anterior', 'integer'),
    ('notas_venta', 'no_interno_anterior', 'text'),
    ('notas_venta', 'moneda_anterior', 'integer'),
    ('notas_venta', 'estado_anterior', 'text'),
    ('notas_venta', 'codigo_documento_anterior', 'integer'),
    ('notas_venta', 'tipo_dte', 'text'),
    ('notas_venta', 'clasificacion_anterior', 'integer'),
    ('notas_venta', 'tipo_ajuste_anterior', 'integer'),
    ('notas_venta', 'documento_anterior', 'integer'),
    ('notas_venta', 'id_documento_anterior', 'integer'),
    ('notas_venta', 'no_interno_documento_anterior', 'text'),
    ('notas_venta', 'autorizacion_documento_anterior', 'text'),
    ('notas_venta', 'serie_documento_anterior', 'text'),
    ('notas_venta', 'dte_documento_anterior', 'text'),
    ('notas_venta', 'emision_documento_anterior', 'timestamp'),
    ('notas_venta', 'certificacion_documento_anterior', 'timestamp'),
    ('notas_venta', 'clasificacion_nota_anterior', 'text'),
    ('notas_venta', 'usuario_ingresa_anterior', 'text'),
    ('notas_venta', 'fecha_ingresa_anterior', 'timestamp'),
    ('notas_venta', 'usuario_modifica_anterior', 'text'),
    ('notas_venta', 'fecha_modifica_anterior', 'timestamp'),
    ('nota_venta_lineas', 'clasificacion_anterior', 'text'),
    ('nota_venta_lineas', 'descuento_anterior', 'numeric(18, 2)'),
    ('nota_venta_lineas', 'descuento_mi_anterior', 'numeric(18, 2)'),
    ('nota_venta_lineas', 'valor_total_anterior', 'numeric(18, 2)'),
    ('nota_venta_lineas', 'valor_total_mi_anterior', 'numeric(18, 2)'),
    ('nota_venta_lineas', 'valor_unitario_mi_anterior', 'numeric(18, 6)'),
    ('anulaciones_dte', 'anulacion_anterior', 'integer'),
    ('anulaciones_dte', 'id_anterior', 'integer'),
    ('anulaciones_dte', 'estado_anterior', 'text'),
    ('anulaciones_dte', 'tipo_documento_anterior', 'integer'),
    ('anulaciones_dte', 'documento_anterior', 'integer'),
    ('anulaciones_dte', 'id_documento_anterior', 'integer'),
    ('anulaciones_dte', 'no_interno_anterior', 'text'),
    ('anulaciones_dte', 'autorizacion_anterior', 'text'),
    ('anulaciones_dte', 'serie_anterior', 'text'),
    ('anulaciones_dte', 'numero_dte_anterior', 'text'),
    ('anulaciones_dte', 'emision_documento_anterior', 'timestamp'),
    ('anulaciones_dte', 'certificacion_documento_anterior', 'timestamp'),
    ('anulaciones_dte', 'valor_documento_anterior', 'numeric(18, 2)'),
    ('anulaciones_dte', 'origen_anterior', 'text'),
    ('sat_dte', 'emisor_codigo_anterior', 'integer'),
    ('sat_dte', 'emisor_nombre', 'text'),
    ('sat_dte', 'emisor_nombre_comercial', 'text'),
    ('sat_dte', 'emisor_correo', 'text'),
    ('sat_dte', 'emisor_direccion', 'text'),
    ('sat_dte', 'emisor_codigo_postal', 'text'),
    ('sat_dte', 'emisor_municipio', 'text'),
    ('sat_dte', 'emisor_departamento', 'text'),
    ('sat_dte', 'emisor_pais', 'text'),
    ('sat_dte', 'receptor_direccion_anterior', 'text'),
    ('sat_dte', 'receptor_codigo_postal', 'text'),
    ('sat_dte', 'receptor_municipio', 'text'),
    ('sat_dte', 'receptor_departamento', 'text'),
    ('sat_dte', 'receptor_pais', 'text'),
    ('sat_dte', 'impuesto_nombre', 'text'),
    ('sat_dte', 'resultado_anterior', 'text'),
    ('sat_dte', 'resultado_proceso', 'integer'),
    ('sat_dte', 'resultado_certificacion', 'text'),
    ('sat_dte', 'motivo_error_anterior', 'text'),
    ('sat_dte', 'no_interno_resultado', 'text'),
    ('sat_dte', 'nota_complemento', 'text'),
    ('sat_dte', 'nota_uri_complemento', 'text'),
    ('sat_dte', 'nota_version', 'integer'),
    ('sat_dte_items', 'impuesto_nombre', 'text'),
    ('sat_dte_items', 'codigo_unidad_gravable', 'integer'),
    ('sat_dte_items', 'total_impuesto_linea', 'numeric(16, 2)'),
    ('sat_dte_items', 'precio_total_descuento', 'numeric(16, 2)'),
    ('sat_dte_frases', 'orden', 'integer'),
    ('sat_dte_adendas', 'adenda', 'integer'),
    ('sat_frases', 'exento_iva', 'boolean'),
    ('sat_fel_conexiones', 'dato_consulta', 'text'),
    ('sat_fel_conexiones', 'url_anterior', 'text')
  ) as x(tabla, col, tipo) loop
    if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = r.tabla and column_name = r.col) then
      execute format('alter table public.%I add column %I %s', r.tabla, r.col, r.tipo);
      v_n := v_n + 1;
    end if;
  end loop;
  raise notice '%', format('Facturación FEL de CONSISAV: %s columnas nuevas (las demás ya existían).', v_n);
end $col$;
create table if not exists public.correlativos_dte (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones(id),
  localidad_id bigint not null references public.localidades(id),
  documento integer not null check (documento > 0),
  descripcion text not null,
  serie text not null,
  correlativo bigint not null default 0,
  unique (localidad_id, documento)
);
create table if not exists public.factura_venta_comentarios (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  factura_id bigint references public.facturas_venta (id) on delete cascade,
  factura_anterior bigint not null,
  linea integer,
  comentario integer,
  descripcion text,
  creado_en timestamptz not null default now()
);
create unique index if not exists factura_venta_comentarios_uk on public.factura_venta_comentarios (localidad_id, factura_anterior, linea, comentario) nulls not distinct;
create index if not exists factura_venta_comentarios_factura on public.factura_venta_comentarios (factura_id);
create table if not exists public.sat_dte_anulaciones (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint references public.localidades (id),
  id_anterior bigint not null,
  dte_id bigint references public.sat_dte (id) on delete set null,
  no_interno text, fecha_emision_documento timestamptz, fecha_hora_anulacion timestamptz, id_receptor text, nit_emisor text, motivo text, numero_documento text,
  creado_en timestamptz not null default now(),
  unique (organizacion_id, id_anterior)
);
create table if not exists public.sat_fel_ids (
  organizacion_id bigint not null references public.organizaciones (id),
  id_anterior bigint not null,
  estado text,
  dte_id bigint references public.sat_dte (id) on delete set null,
  primary key (organizacion_id, id_anterior)
);
create index if not exists sat_dte_autorizacion on public.sat_dte (organizacion_id, autorizacion);
do $seg$
declare t text;
begin
  foreach t in array array['correlativos_dte', 'factura_venta_comentarios', 'sat_dte_anulaciones', 'sat_fel_ids'] loop
    execute format('alter table public.%I enable row level security', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t) then
      execute format('create policy %I on public.%I for select to authenticated using (public.usuario_activo())', t || ': leer', t);
      execute format('create policy %I on public.%I for all to authenticated using (public.puede_editar_catalogos()) with check (public.puede_editar_catalogos())', t || ': escribir', t);
    end if;
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $seg$;
-- Índices únicos de la carga (se crean solo si no hay ya uno igual).
do $idx$
begin
  if not exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'facturas_venta' and indexdef ilike '%unique%(localidad_id, factura_anterior)%') then
    create unique index facturas_venta_factura_anterior on public.facturas_venta (localidad_id, factura_anterior) where factura_anterior is not null;
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'notas_venta' and indexdef ilike '%unique%(localidad_id, nota_anterior)%') then
    create unique index notas_venta_nota_anterior on public.notas_venta (localidad_id, nota_anterior) where nota_anterior is not null;
  end if;
  if not exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'anulaciones_dte' and indexdef ilike '%unique%(localidad_id, anulacion_anterior)%') then
    create unique index anulaciones_dte_anulacion_anterior on public.anulaciones_dte (localidad_id, anulacion_anterior) where anulacion_anterior is not null;
  end if;
  -- Dos líneas del sistema anterior traen cantidad vacía: se permite cantidad 0 solo en líneas migradas (igual que el script 131).
  if not exists (select 1 from pg_constraint where conrelid = 'public.factura_venta_lineas'::regclass and conname = 'factura_venta_lineas_cantidad_check'
                   and pg_get_constraintdef(oid) ilike '%origen_anterior%') then
    alter table public.factura_venta_lineas drop constraint if exists factura_venta_lineas_cantidad_check;
    alter table public.factura_venta_lineas add constraint factura_venta_lineas_cantidad_check check (cantidad > 0 or (origen_anterior = 'MIGRADO' and cantidad >= 0));
  end if;
  -- Un documento por empresa, salvo los NIT que ya venían repetidos del sistema anterior (igual que el script 128).
  if not exists (select 1 from pg_indexes where schemaname = 'public' and tablename = 'clientes' and indexname = 'clientes_documento_key' and indexdef ilike '%nit_repetido_anterior%') then
    drop index if exists public.clientes_documento_key;
    alter table public.clientes drop constraint if exists clientes_documento_key;
    create unique index clientes_documento_key on public.clientes (localidad_id, tipo_documento, documento)
      where tipo_documento <> 'CF' and coalesce(nit_repetido_anterior, false) = false;
  end if;
end $idx$;

-- Tipos de documento FEL de la organización 10 (CONS_TIPOS_DOCUMENTOS_DTE).
insert into public.sat_tipos_documento_fel (organizacion_id, codigo, tipo_dte, descripcion)
select 10, v.c::int, v.t, v.d from (values ('1', 'FACT', 'FACTURA'), ('2', 'FACT', 'FACTURA EXPORTACION'), ('3', 'FCAM', 'FACTURA CAMBIARIA'), ('4', 'FPEQ', 'FACTURA PEQUEÑO CONTRIBUYENTE'), ('5', 'FCAP', 'FACTURA CAMBIARIA PEQUEÑO CONTRIBUYENTE'), ('6', 'FESP', 'FACTURA ESPECIAL'), ('7', 'NABN', 'NOTA DE ABONO'), ('8', 'NABN', 'NOTA DE ABONO EXPORTACIÓN'), ('9', 'RECI', 'RECIBO'), ('10', 'NDEB', 'NOTA DE DÉBITO'), ('11', 'NCRE', 'NOTA DE CRÉDITO'), ('12', 'NDEB', 'NOTA DE DÉBITO EXPORTACIÓN'), ('13', 'NCRE', 'NOTA DE CRÉDITO EXPORTACIÓN'), ('14', 'FACT', 'FACTURA VEHÍCULOS')) v(c, t, d)
on conflict (organizacion_id, codigo) do update set tipo_dte = excluded.tipo_dte, descripcion = excluded.descripcion;
-- Tipos de frase (CONS_TIPOS_FRASES_DTE; catálogo común): se crean los que falten.
insert into public.sat_tipos_frase (codigo, nombre, descripcion)
values (1, 'Frase de retención del ISR', 'Indica el régimen al que se encuentra inscrito el EMISOR para que el RECEPTOR sepa si debe efectuarle o no la respectiva retención.'), (2, 'Frase de retención del IVA', 'Indica si el EMISOR es Agente de Retención del IVA. Si el RECEPTOR también lo es sabrá que no debe efectuar la respectiva retención.'), (3, 'Frase de no genera derecho a crédito fiscal del IVA', 'Cuando el emisor se encuentre afiliado al régimen de pequeño contribuyente, para que el receptor sepa que la factura no genera derecho a crédito fiscal.'), (4, 'Frase de exento o no afecto al IVA', 'Existen facturas que por diferentes motivos: a) NO deben incluir el IVA. b) Deben incluir la base legal por la cual no incluyen el IVA (art. 11 Reglamento de la Ley del IVA y art. 29 literal “a” Ley del IVA).')
on conflict (codigo) do nothing;
-- Escenarios de frases (CONS_COD_ESCENARIO_DTE; catálogo común): se crean los que falten y se completa si es exento de IVA.
insert into public.sat_frases (tipo, escenario, descripcion, texto, exento_iva)
select v.t, v.e, v.d, v.x, v.ex from (values (1, 1, 'Sujeto a pagos trimestrales ISR', 'Afiliado al ISR Régimen Sobre las Utilidades de Actividades Lucrativas.', false), (1, 2, 'Sujeto a retención definitiva ISR', 'Afiliado al ISR Régimen Opcional Simplificado Sobre Ingresos de Actividades Lucrativas (y NO cuenta con una Resolución de la SAT que le permitiría hacer el pago directo y le evitaría ser objeto de retención)', false), (1, 3, 'Sujeto a pago directo ISR (número de resolución y fecha)', 'Afiliado al ISR Régimen Opcional Simplificado Sobre Ingresos de Actividades Lucrativas (y SÍ cuenta con una Resolución de la SAT que le permite hacer el pago directo y le evita ser objeto de retención)', false), (2, 1, 'Agente de Retención del IVA', 'Es Agente de Retención del IVA', false), (3, 1, 'No genera derecho a crédito fiscal', 'Es pequeño contribuyente del IVA', true), (4, 1, 'Exenta del IVA (art. 7 núm. 2 Ley del IVA)', 'Cuando el vendedor exporta bienes o servicios', true), (4, 2, 'Exenta del IVA (art. 7 núm. 4 Ley del IVA)', 'Servicios que presten las instituciones fiscalizadas por la Superintendencia de Bancos y las bolsas de valores autorizadas para operar en el país.', true), (4, 3, 'Exenta del IVA (art. 7 núm. 5 Ley del IVA)', 'Cuando una cooperativa le vende bienes o servicios a sus asociados, cooperativas, federaciones, centrales de servicios y confederaciones de cooperativas.', true), (4, 4, 'Exenta del IVA (art. 7 núm. 9 Ley del IVA)', 'Aportes y donaciones a asociaciones, fundaciones e instituciones, educativas, culturales de asistencia o de servicio social y las religiosas no lucrativas.', true), (4, 5, 'Exenta del IVA (art. 7 núm. 10 Ley del IVA)', 'Pagos por el derecho de ser miembro y las cuotas periódicas a las asociaciones o instituciones sociales, gremiales, culturales, científicas, educativas y deportivas, así como a los colegios de profesionales y los partidos políticos.', true), (4, 6, 'Exenta del IVA (art. 7 núm. 13 Ley del IVA)', 'Servicios exentos que prestan las asociaciones, fundaciones e instituciones educativas, de asistencia o de servicio social y las religiosas, y otras.', true), (4, 7, 'Exenta del IVA (art. 7 núm. 14 Ley del IVA)', 'Venta de activos de Bancos o Sociedades Financieras a las que la Superintendencia de Bancos haya aprobado un plan de regulación o en que exista Junta de Exclusión de activos y pasivos, cuando se transfieran a otros Bancos o sociedades financieras, previa autorización de la Junta Monetaria. Esta exención tendrá validez siempre que la operación no sea para eludir responsabilidades civiles, penales, o de otra naturaleza.', true), (4, 8, 'Exenta del IVA (art. 8 núm. 1 Ley del IVA)', 'Servicios exentos centros educativos privados en lo que respecta a la matrícula de inscripción, colegiaturas y derechos de examen, de los cursos que tengan autorizados por la autoridad competente.', true), (4, 9, 'Exenta del IVA (art. 7 núm. 15 Ley del IVA)', 'Cuando una compañía farmacéutica le vende medicamentos genéricos o antirretrovirales a determinados pacientes.', true), (4, 10, 'Vehículos. Esta factura no incluye IVA (art. 55 Ley del IVA)', 'Cuando se vende un vehículo terrestre del modelo de dos o más años anteriores al del año en curso.', true), (4, 11, 'No afecta al IVA (Decreto 29-89 Ley de Maquila)', 'Cuando el vendedor vende bienes o servicios de producción local a empresas calificadas bajo el decreto 29-89. Base legal: artículo 12 bis literal g del decreto 29-89 Ley de Maquila; artículo 11 del Acuerdo Gubernativo 5-2013 Reglamento de la Ley del IVA.', true), (4, 12, 'No afecta al IVA (Decreto 65-89 Ley de Zonas Francas)', 'Cuando el vendedor vende bienes o servicios de producción local a empresas calificadas bajo el decreto 65-89. Base legal: artículo 22 bis literal e del decreto 29-89 Ley de Zonas Francas', true)) v(t, e, d, x, ex)
on conflict (tipo, escenario) do update set exento_iva = coalesce(public.sat_frases.exento_iva, excluded.exento_iva);
-- Incoterms (CONS_INCOTERM): se crean los que falten en el catálogo de comercio exterior.
do $inc$
begin
  if to_regclass('public.com_incoterms') is not null then
    insert into public.com_incoterms (codigo, nombre, grupo, flete_comprador, seguro_comprador, descripcion)
    select v.c, v.n, left(v.c, 1), v.f, v.s, v.d from (values ('EXW', 'En fábrica', true, true, 'EX FÁBRICA'), ('FCA', 'Franco transportista', true, true, 'FRANCO EN EL MEDIO DE TRANSPORTE'), ('FAS', 'Franco al costado del buque', true, true, 'FRANCO AL COSTADO DE LA NAVE'), ('FOB', 'Franco a bordo', true, true, 'FRANCO A BORDO'), ('CFR', 'Costo y flete', false, true, 'COSTO Y FLETE'), ('CIF', 'Costo, seguro y flete', false, false, 'COSTO, SEGURO Y FLETE'), ('CPT', 'Transporte pagado hasta', false, true, 'TRANSPORTE PAGADO HASTA'), ('CIP', 'Transporte y seguro pagados hasta', false, false, 'TRANSPORTE Y SEGURO PAGADO HASTA'), ('DDP', 'Entregada derechos pagados', false, false, 'ENTREGADO CON LOS DERECHOS ADUANEROS PAGADOS'), ('DAT', 'Entregada en terminal', false, false, 'ENTREGADO EN TERMINAL'), ('DAP', 'Entregada en lugar', false, false, 'ENTREGADO EN UN PUNTO')) v(c, n, f, s, d)
    on conflict (codigo) do nothing;
  end if;
end $inc$;
analyze public.sat_dte;
notify pgrst, 'reload schema';
