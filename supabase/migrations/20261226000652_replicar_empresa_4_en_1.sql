-- 652 · Réplica de TODOS los módulos de la organización 4 en la empresa 1-01 (organización 1, localidad 1), de fondo.
--   Este único script instala el proceso y lo deja trabajando solo con pg_cron: cada minuto avanza unos segundos y, al terminar, se apaga.
--   El avance y el resultado se consultan con el script 653.
--
-- Qué hace
--   · Lee el catálogo de Postgres: toda tabla con organizacion_id o localidad_id, y sus tablas hijas, entra sola (también las de scripts futuros).
--   · Solo AGREGA. Ninguna fila que ya exista en la empresa 1 se modifica ni se borra: antes de empezar guarda la huella de cada una y al
--     final las compara. La organización 4 solo se lee.
--   · replica_empresas.mapa guarda, por cada registro de la 4, a cuál quedó en la 1 (lote identificable y repetible: no duplica).
--   · Catálogos: si la empresa 1 ya tiene el mismo (cuenta contable, NIT, DPI, placa, o mismo código Y mismo nombre) se ENLAZA con ese.
--     Mismo código con OTRO nombre: se agrega con un código nuevo y las referencias copiadas usan el nuevo.
--   · Documentos: conservan su número; solo si choca con uno de la empresa 1 toman el siguiente libre. El original queda en mapa.clave_original.
--   · Los disparadores se pausan por tabla y se reactivan en la misma transacción: no recalculan saldos, existencias ni partidas.
--
-- Decisiones
--   · Saldos de cierre (saldos_cierre, por centro, mensuales y cierres anteriores): si la empresa 1 ya tiene ese período, se conserva el suyo y NO se
--     copia el de la 4 (sumarlo cambiaría un saldo existente y copiar una parte lo dejaría descuadrado). Queda como OMITIDA en el mapa.
--   · Existencias: salen de los movimientos. Los movimientos copiados se suman a los de la 1; los suyos no cambian.
--   · Cierres de mes, inventario, bancos, nóminas, activos y fiscales: se copian REABIERTOS, para no bloquear los meses de la empresa 1.
--   · Documentos fiscales: se copian con su autorización como consulta. Un candado impide certificarlos, consultarlos o anularlos ante la SAT.
--   · No se copian: usuarios, permisos, emisor y conexión FEL, credenciales, dispositivos, celulares y mensajes de pilotos, respaldos ni bitácoras de reversión.
--   · Los archivos adjuntos no se duplican: la réplica apunta al mismo archivo.
--
-- Se puede ejecutar más de una vez: si está en proceso, continúa; si ya terminó, agrega solo lo nuevo de la organización 4.
set lock_timeout = '20s';

create schema if not exists replica_empresas;
do $$ declare r text; begin
  revoke all on schema replica_empresas from public;
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then execute format('revoke all on schema replica_empresas from %I', r); end if;
  end loop;
end $$;

create table if not exists replica_empresas.lote (
  id bigint generated always as identity primary key, clave text not null unique, origen_org bigint not null, destino_org bigint not null, destino_loc bigint not null,
  estado text not null default 'EN PROCESO', fase text not null default 'ANALIZAR', corrida integer not null default 1, vuelta integer not null default 1,
  iniciado_en timestamptz not null default now(), latido_en timestamptz, terminado_en timestamptz, ultimo_error text, medido bigint not null default 0);
create table if not exists replica_empresas.regla (tabla text primary key, politica text not null, grupo text[], motivo text);
create table if not exists replica_empresas.regla_columna (tabla text, columna text, tipo text not null, valor text not null, depende text[] not null default '{}', primary key (tabla, columna));
create table if not exists replica_empresas.plan (
  lote bigint not null, tabla text not null, orden integer, politica text not null, motivo text, pk text[], secuencia text, columnas text[], refs jsonb not null default '[]', indices jsonb not null default '[]',
  duena text, duena_col text, hija_se_agrega boolean not null default true, alcance_origen text, alcance_destino text, sql_lote text, cambian text[] not null default '{}', depende text[] not null default '{}',
  estado text not null default 'PENDIENTE', intentos integer not null default 0, marca bigint not null default 0, amarrar text[] not null default '{}', huella boolean not null default false, primary key (lote, tabla));
create table if not exists replica_empresas.mapa (
  n bigint generated always as identity, lote bigint not null, tabla text not null, origen text not null, destino text, accion text not null check (accion in ('COPIADA', 'ENLAZADA', 'OMITIDA')),
  loc bigint, motivo text, clave_original jsonb, clave_nueva jsonb, corrida integer not null, creado_en timestamptz not null default now(), primary key (lote, tabla, origen));
create index if not exists mapa_destino on replica_empresas.mapa (lote, tabla, destino);
create index if not exists mapa_n on replica_empresas.mapa (n);
create index if not exists mapa_avance on replica_empresas.mapa (lote, tabla, n);
create table if not exists replica_empresas.recodigo (lote bigint not null, tabla text not null, columna text not null, viejo text not null, loc bigint not null default 0, nuevo text not null, primary key (lote, tabla, columna, viejo, loc));
create table if not exists replica_empresas.ocupado (lote bigint not null, tabla text not null, grupo text not null, primary key (lote, tabla, grupo));
create table if not exists replica_empresas.huella (lote bigint not null, tabla text not null, clave text not null, huella bigint not null, primary key (lote, tabla, clave));
create table if not exists replica_empresas.llave (tabla text not null, col text not null, madre text not null, nn boolean not null, cascada boolean not null, a_id boolean not null, n integer not null);
create index if not exists llave_tabla on replica_empresas.llave (tabla, col);
create index if not exists llave_col on replica_empresas.llave (col);
create table if not exists replica_empresas.falla (lote bigint not null, tabla text not null, origen text not null, error text, vuelta integer, en timestamptz not null default now(), primary key (lote, tabla, origen));
create table if not exists replica_empresas.verificacion (
  lote bigint not null, corrida integer not null, tabla text not null, origen bigint, copiadas bigint, enlazadas bigint, omitidas bigint, sin_copiar bigint, antes bigint, despues bigint,
  previas_cambiadas bigint, difieren bigint not null default 0, fugas bigint, refs_vacias jsonb, suma_origen numeric, suma_destino numeric, correcta boolean, nota text, primary key (lote, corrida, tabla));

-- Solo las usa el proceso: nadie las ve desde la aplicación.
alter table replica_empresas.lote enable row level security;
alter table replica_empresas.regla enable row level security;
alter table replica_empresas.regla_columna enable row level security;
alter table replica_empresas.plan enable row level security;
alter table replica_empresas.mapa enable row level security;
alter table replica_empresas.recodigo enable row level security;
alter table replica_empresas.ocupado enable row level security;
alter table replica_empresas.huella enable row level security;
alter table replica_empresas.llave enable row level security;
alter table replica_empresas.falla enable row level security;
alter table replica_empresas.verificacion enable row level security;

-- ---------- Reglas ----------
truncate replica_empresas.regla, replica_empresas.regla_columna;
insert into replica_empresas.regla (tabla, politica, grupo, motivo) values
  ('organizaciones', 'EXCLUIR', null, 'La empresa 1 ya existe'), ('localidades', 'EXCLUIR', null, 'Todo queda en la localidad 1-01'),
  ('perfiles', 'EXCLUIR', null, 'Usuarios: no se duplican'), ('perfil_empresas', 'EXCLUIR', null, 'Permisos de usuarios'), ('usuarios_migrados', 'EXCLUIR', null, 'Usuarios: no se duplican'),
  ('rol_usuarios', 'EXCLUIR', null, 'Permisos de usuarios'), ('usuario_accesos', 'EXCLUIR', null, 'Permisos de usuarios'), ('acceso_sistemas', 'EXCLUIR', null, 'Permisos por empresa'),
  ('respaldos', 'EXCLUIR', null, 'Copias de seguridad de la organización 4'), ('com_bitacora_reversiones', 'EXCLUIR', null, 'Fotos para restaurar: llevan ids de la organización 4 y la restaurarían a ella'),
  ('replicas', 'EXCLUIR', null, 'Respaldos de réplicas anteriores'), ('replicaciones_catalogo', 'EXCLUIR', null, 'Respaldos de réplicas anteriores'),
  ('sat_fel_conexiones', 'EXCLUIR', null, 'Conexión y secretos del certificador'), ('sat_fel_ids', 'EXCLUIR', null, 'Control interno del certificador'),
  ('sat_fel_procesos', 'EXCLUIR', null, 'Envíos hechos al certificador'), ('sat_emisores', 'EXCLUIR', null, 'Identidad fiscal del emisor: la empresa 1 no debe emitir con el NIT de la 4'),
  ('sat_emisor_frases', 'EXCLUIR', null, 'Identidad fiscal del emisor'), ('sat_establecimientos', 'EXCLUIR', null, 'Identidad fiscal del emisor'),
  ('cuentas_intercompania', 'EXCLUIR', null, 'Relaciona localidades de la 4 entre sí: en una sola localidad no aplica'),
  ('ticket_adjuntos', 'EXCLUIR', null, 'La ruta del archivo es única: el adjunto queda solo en el ticket original'),
  ('dr_celulares', 'EXCLUIR', null, 'Teléfonos y enlaces personales de los pilotos'), ('dr_dispositivos', 'EXCLUIR', null, 'Claves de los GPS'), ('dr_telemetria_config', 'EXCLUIR', null, 'Conexión de telemetría'),
  ('dr_mensajes', 'EXCLUIR', null, 'Mensajes a personas'), ('dr_mensajes_piloto', 'EXCLUIR', null, 'Mensajes de personas'), ('dr_mensajes_piloto_voz', 'EXCLUIR', null, 'Mensajes de personas'),
  ('dr_ruteros_visto', 'EXCLUIR', null, 'Lectura de mensajes'), ('dr_push_claves', 'EXCLUIR', null, 'Claves de avisos'), ('dr_push_suscripciones', 'EXCLUIR', null, 'Avisos a celulares'),
  ('saldos_cierre', 'PERIODO', '{anio,mes,tipo_cierre}', null), ('saldos_cierre_centros', 'PERIODO', '{anio,mes,tipo_cierre}', null),
  ('cierres_contables_anteriores', 'PERIODO', '{anio,mes,tipo_cierre}', null), ('saldos_mensuales_anteriores', 'PERIODO', '{anio,mes}', null),
  ('catalogos_cuentas', 'ENLAZAR', null, null), ('cuentas', 'ENLAZAR', null, null), ('catalogos_centros', 'ENLAZAR', null, null), ('centros_costo', 'ENLAZAR', null, null),
  ('centros_cuentas', 'ENLAZAR', null, null), ('tipos_cuenta', 'ENLAZAR', null, null), ('cuentas_bancarias', 'ENLAZAR', null, null), ('cuentas_integracion', 'ENLAZAR', null, null),
  ('carga_sat_lineas', 'ENLAZAR', null, null), ('carga_sat_ventas_lineas', 'ENLAZAR', null, null), ('sat_retenciones_cargadas', 'ENLAZAR', null, null),
  ('presupuesto_rubro_cuentas', 'ENLAZAR', null, null), ('tipos_movimiento_organizacion', 'ENLAZAR', null, null), ('sat_tipos_documento_fel', 'ENLAZAR', null, null),
  ('objetos_contables', 'CATALOGO', null, null), ('transacciones_contables', 'CATALOGO', null, null);

-- Columnas con trato especial. s = fila de la 4. ref() traduce un id con el mapa; {L} es el lote y {D} la localidad de destino.
insert into replica_empresas.regla_columna (tabla, columna, tipo, valor, depende) values
  -- Cierres reabiertos: se conservan las cifras sin bloquear los meses de la empresa 1.
  ('cierres_mes', 'cerrado', 'EXPR', 'false', '{}'), ('cierres_mes', 'motivo_reapertura', 'EXPR', '''RÉPLICA DE LA ORGANIZACIÓN 4: SE COPIA ABIERTO''', '{}'),
  ('ejercicios_contables', 'estado', 'EXPR', '''ABIERTO''', '{}'), ('ejercicios_contables', 'motivo_reapertura', 'EXPR', '''RÉPLICA DE LA ORGANIZACIÓN 4: SE COPIA ABIERTO''', '{}'),
  ('bancos_cierres', 'estado', 'EXPR', '''ABIERTO''', '{}'), ('bancos_cierres', 'motivo_reapertura', 'EXPR', '''RÉPLICA DE LA ORGANIZACIÓN 4: SE COPIA ABIERTO''', '{}'),
  ('cierres_inventario', 'estado', 'EXPR', '''REABIERTO''', '{}'), ('cierres_inventario', 'motivo_reapertura', 'EXPR', '''RÉPLICA DE LA ORGANIZACIÓN 4: SE COPIA ABIERTO''', '{}'),
  ('af_cierres', 'estado', 'EXPR', '''REABIERTO''', '{}'), ('af_cierres', 'motivo_reapertura', 'EXPR', '''RÉPLICA DE LA ORGANIZACIÓN 4: SE COPIA ABIERTO''', '{}'),
  ('nom_cierres', 'estado', 'EXPR', '''REABIERTO''', '{}'), ('nom_cierres', 'motivo_reapertura', 'EXPR', '''RÉPLICA DE LA ORGANIZACIÓN 4: SE COPIA ABIERTO''', '{}'),
  ('sat_periodos_fiscales', 'estado', 'EXPR', '''REABIERTO''', '{}'), ('sat_periodos_fiscales', 'motivo_reapertura', 'EXPR', '''RÉPLICA DE LA ORGANIZACIÓN 4: SE COPIA ABIERTO''', '{}'),
  -- El catálogo contable vigente de la empresa 1 sigue siendo el suyo.
  ('catalogos_cuentas', 'activo', 'EXPR', 's.activo and not exists (select 1 from public.catalogos_cuentas y where y.localidad_id = {D} and y.activo)', '{}'),
  ('catalogos_centros', 'activo', 'EXPR', 's.activo and not exists (select 1 from public.catalogos_centros y where y.localidad_id = {D} and y.activo)', '{}'),
  -- Nada que llegue a personas reales ni a tareas programadas.
  ('dr_ruteros', 'perfil_id', 'EXPR', 'null::uuid', '{}'), ('dr_viajes', 'estado', 'EXPR', 'case when s.estado in (''EN RUTA'', ''CARGANDO'') then ''CERRADO'' else s.estado end', '{}'),
  ('reportes_gerenciales', 'activo', 'EXPR', 'false', '{}'), ('reportes_gerenciales', 'whatsapp', 'EXPR', 'null::text', '{}'), ('reportes_gerenciales', 'correos', 'EXPR', 'null::text', '{}'),
  -- Referencias que dependen de otra columna, en arreglos o dentro de json.
  ('partidas_generadas', 'referencia_id', 'EXPR', 'replica_empresas.ref({L}, case s.origen when ''DIFERIDO'' then ''diferidos'' when ''RECURRENTE'' then ''partidas_recurrentes'' when ''REVERSIÓN'' then ''partidas'' when ''IMPORTACIÓN'' then ''com_polizas'' when ''EXPORTACIÓN'' then ''com_exportaciones'' end, s.referencia_id)', '{diferidos,partidas_recurrentes,partidas,com_polizas,com_exportaciones}'),
  ('med_glosas', 'reclamo_id', 'EXPR', 'replica_empresas.ref({L}, case s.origen when ''HOSPITAL'' then ''hos_reclamos'' else ''cli_reclamos'' end, s.reclamo_id)', '{hos_reclamos,cli_reclamos}'),
  ('med_incobrables', 'referencia_id', 'EXPR', 'replica_empresas.ref({L}, case s.origen when ''CUENTA HOSPITALARIA'' then ''hos_admisiones'' when ''RECLAMO HOSPITAL'' then ''hos_reclamos'' when ''RECLAMO CLÍNICA'' then ''cli_reclamos'' when ''COBRO CLÍNICA'' then ''cli_cobros'' end, s.referencia_id)', '{hos_admisiones,hos_reclamos,cli_reclamos,cli_cobros}'),
  ('dr_ruteros', 'zonas_ids', 'EXPR', '(select coalesce(array_agg(replica_empresas.ref({L}, ''dr_zonas'', z.x) order by z.o), ''{}''::bigint[]) from unnest(s.zonas_ids) with ordinality z(x, o))', '{dr_zonas}'),
  ('com_gastos', 'extras', 'JSON', '{"recibo_id":"com_recibos","producto_id":"productos","proveedor_id":"proveedores"}', '{com_recibos,productos,proveedores}'),
  ('com_exportacion_gastos', 'extras', 'JSON', '{"recibo_id":"com_recibos","producto_id":"productos","proveedor_id":"proveedores"}', '{com_recibos,productos,proveedores}'),
  ('bancos_cierres', 'saldos', 'JSON', '{"id":"cuentas_bancarias","cuenta_id":"cuentas_bancarias","cuenta_bancaria_id":"cuentas_bancarias","conciliacion_id":"conciliaciones"}', '{cuentas_bancarias,conciliaciones}'),
  ('nom_planilla_lineas', 'detalle', 'JSON', '{"concepto_id":"nom_conceptos","empleado_id":"nom_empleados","departamento_id":"nom_departamentos","prestamo_id":"nom_prestamos","orden_id":"nom_ordenes_trabajo"}', '{nom_conceptos,nom_empleados,nom_departamentos,nom_ordenes_trabajo}'),
  ('nom_vacaciones', 'detalle', 'JSON', '{"concepto_id":"nom_conceptos","empleado_id":"nom_empleados","departamento_id":"nom_departamentos"}', '{nom_conceptos,nom_empleados,nom_departamentos}'),
  ('nom_acciones', 'antes', 'JSON', '{"puesto_id":"nom_puestos","departamento_id":"nom_departamentos","turno_id":"nom_turnos","tipo_planilla_id":"nom_tipos_planilla","tipo_empleado_id":"nom_tipos_empleado","empleado_id":"nom_empleados","centro_id":"centros_costo"}', '{nom_puestos,nom_departamentos,nom_turnos,nom_tipos_planilla,nom_tipos_empleado,centros_costo}'),
  ('nom_acciones', 'despues', 'JSON', '{"puesto_id":"nom_puestos","departamento_id":"nom_departamentos","turno_id":"nom_turnos","tipo_planilla_id":"nom_tipos_planilla","tipo_empleado_id":"nom_tipos_empleado","empleado_id":"nom_empleados","centro_id":"centros_costo"}', '{nom_puestos,nom_departamentos,nom_turnos,nom_tipos_planilla,nom_tipos_empleado,centros_costo}'),
  -- Ids sin llave foránea.
  ('af_activos', 'partida_alta_id', 'REF', 'partidas', '{}'), ('nom_departamentos', 'centro_id', 'REF', 'centros_costo', '{}'), ('presupuesto_lineas', 'centro_id', 'REF', 'centros_costo', '{}'),
  ('presupuestos', 'centro_id', 'REF', 'centros_costo', '{}'), ('cli_cobro_lineas', 'movimiento_id', 'REF', 'inventario_movimientos', '{}'), ('hos_cargos', 'movimiento_id', 'REF', 'inventario_movimientos', '{}'),
  ('far_devoluciones', 'movimiento_id', 'REF', 'inventario_movimientos', '{}'), ('far_devoluciones', 'cargo_devolucion_id', 'REF', 'hos_cargos', '{}'), ('hos_cargos', 'honorario_liq_id', 'REF', 'hos_honorarios', '{}'),
  ('cli_paquetes_vendidos', 'cobro_id', 'REF', 'cli_cobros', '{}'), ('hos_ordenes', 'cargo_id', 'REF', 'hos_cargos', '{}'), ('hos_pagos', 'cierre_id', 'REF', 'hos_cierres_caja', '{}'),
  ('hos_personal', 'empleado_id', 'REF', 'nom_empleados', '{}'), ('dr_ruteros', 'empleado_id', 'REF', 'nom_empleados', '{}'), ('dr_vehiculos', 'activo_fijo_id', 'REF', 'af_activos', '{}'),
  ('inventario_movimientos', 'importacion_linea_id', 'REF', 'com_poliza_lineas', '{}'), ('inventario_movimientos', 'exportacion_linea_id', 'REF', 'com_exportacion_lineas', '{}'),
  ('nom_ordenes_trabajo', 'factura_venta_id', 'REF', 'facturas_venta', '{}'), ('nom_novedades', 'planilla_id', 'REF', 'nom_planillas', '{}'), ('nom_planilla_lineas', 'departamento_id', 'REF', 'nom_departamentos', '{}'),
  ('nom_provision_lineas', 'departamento_id', 'REF', 'nom_departamentos', '{}'), ('recibo_venta_documentos', 'transaccion_id', 'REF', 'transacciones_contables', '{}');

-- ---------- Utilerías ----------
create or replace function replica_empresas.ref(p_lote bigint, p_tabla text, p_id bigint) returns bigint language sql stable set search_path = '' as $$
  select coalesce((select m.destino::bigint from replica_empresas.mapa m where m.lote = p_lote and m.tabla = p_tabla and m.origen = p_id::text), p_id) $$;

create or replace function replica_empresas.ref_json(p_lote bigint, p_claves jsonb, p jsonb) returns jsonb language plpgsql stable set search_path = '' as $$
begin
  if jsonb_typeof(p) = 'array' then return (select coalesce(jsonb_agg(replica_empresas.ref_json(p_lote, p_claves, x.v) order by x.o), '[]') from jsonb_array_elements(p) with ordinality x(v, o)); end if;
  if jsonb_typeof(p) <> 'object' then return p; end if;
  return (select coalesce(jsonb_object_agg(x.key, case when p_claves ? x.key and x.value #>> '{}' ~ '^\d{1,18}$'
      then case jsonb_typeof(x.value) when 'string' then to_jsonb(replica_empresas.ref(p_lote, p_claves ->> x.key, (x.value #>> '{}')::bigint)::text) else to_jsonb(replica_empresas.ref(p_lote, p_claves ->> x.key, (x.value #>> '{}')::bigint)) end
      else replica_empresas.ref_json(p_lote, p_claves, x.value) end), '{}') from jsonb_each(p) x);
end $$;

-- Código de texto o número de un catálogo que al copiarse recibió otro código.
create or replace function replica_empresas.codigo(p_lote bigint, p_tabla text, p_cols text[], p_loc bigint, p_valor text) returns text language sql stable set search_path = '' as $$
  select coalesce((select r.nuevo from replica_empresas.recodigo r where r.lote = p_lote and r.tabla = p_tabla and r.columna = any (p_cols) and r.viejo = p_valor and (p_loc is null or r.loc in (0, p_loc))
                   order by array_position(p_cols, r.columna) limit 1), p_valor) $$;

create or replace function replica_empresas.nombre(p jsonb) returns text language sql immutable set search_path = '' as $$
  select upper(regexp_replace(trim(coalesce(p ->> 'nombre', p ->> 'nombre_comercial', p ->> 'descripcion', p ->> 'nombre_fiscal', p ->> 'razon_social')), '\s+', ' ', 'g')) $$;

create or replace function replica_empresas.clave(p_pk text[], p_alias text) returns text language sql immutable set search_path = '' as $$
  select string_agg(format('%s.%I::text', p_alias, c), ' || ''|'' || ' order by o) from unnest(p_pk) with ordinality u(c, o) $$;

-- Condición «pertenece a la organización de origen / de destino», siguiendo a la tabla dueña cuando no tiene localidad.
create or replace function replica_empresas.alcance(p_lote bigint, p_tabla text, p_alias text, p_destino boolean, p_nivel integer default 1) returns text language plpgsql stable set search_path = '' as $$
declare l replica_empresas.lote; v_org bigint; v_loc text; v_tloc boolean; v_torg boolean; d record; v text := '';
begin
  select * into l from replica_empresas.lote where id = p_lote;
  v_org := case when p_destino then l.destino_org else l.origen_org end;
  select '(' || coalesce(string_agg(id::text, ',' order by id), '-1') || ')' into v_loc from public.localidades where organizacion_id = v_org;
  select bool_or(attname = 'localidad_id'), bool_or(attname = 'organizacion_id') into v_tloc, v_torg from pg_catalog.pg_attribute
   where attrelid = format('public.%I', p_tabla)::regclass and attnum > 0 and not attisdropped;
  if v_tloc and v_torg then return format('(%1$s.localidad_id in %2$s or (%1$s.localidad_id is null and %1$s.organizacion_id = %3$s))', p_alias, v_loc, v_org); end if;
  if v_tloc then return format('%s.localidad_id in %s', p_alias, v_loc); end if;
  if v_torg then return format('%s.organizacion_id = %s', p_alias, v_org); end if;
  if p_nivel > 9 then return 'false'; end if;
  for d in select x.t, x.c from replica_empresas.plan p, unnest(string_to_array(p.duena, ','), string_to_array(p.duena_col, ',')) x(t, c) where p.lote = p_lote and p.tabla = p_tabla loop
    v := v || case when v = '' then '' else ' or ' end || format('exists (select 1 from public.%1$I a%2$s where a%2$s.id = %3$s.%4$I and %5$s)', d.t, p_nivel, p_alias, d.c,
      replica_empresas.alcance(p_lote, d.t, 'a' || p_nivel, p_destino, p_nivel + 1));
  end loop;
  return case when v = '' then 'false' else '(' || v || ')' end;
end $$;

-- ---------- Plan: qué tablas, en qué orden y con qué reglas, según el catálogo de Postgres ----------
create or replace function replica_empresas.analizar(p_lote bigint) returns void language plpgsql set search_path = '' as $$
declare
  l replica_empresas.lote; r record; v_n integer; t record; c record; i record; v_refs jsonb; v_ind jsonb; v_sel text; v_ex text; v_cam text[]; v_dep text[]; v_cols text[]; v_pk text[]; v_ren text;
  -- Orden en que se busca la columna que puede cambiar si un número o código choca.
  v_renum constant text[] := array['numero', 'numero_anual', 'correlativo', 'folio', 'codigo', 'codigo_producto', 'codigo_barras', 'numero_documento', 'documento', 'expediente', 'id_anterior', 'registro_anterior', 'factura_anterior',
    'recibo_anterior', 'nota_anterior', 'compra_anterior', 'orden_anterior', 'clave_anterior', 'archivo_anterior', 'autorizacion'];
  v_fuerte constant text[] := array['nombre', 'nit', 'dpi', 'documento', 'placa', 'persona_id'];
  v_codigos constant jsonb := '{"producto_codigo":"productos","cliente_codigo":"clientes","proveedor_codigo":"proveedores","banco_codigo":"bancos","tipo_precio_codigo":"tipos_precio","activo_codigo":"af_activos","empleado_codigo":"nom_empleados"}';
begin
  select * into l from replica_empresas.lote where id = p_lote;
  delete from replica_empresas.plan where lote = p_lote; delete from replica_empresas.llave;
  insert into replica_empresas.llave (tabla, col, madre, nn, cascada, a_id, n)
  select k.relname, a.attname, m.relname, a.attnotnull, f.confdeltype = 'c', z.attname = 'id', a.attnum
  from pg_catalog.pg_constraint f join pg_catalog.pg_class k on k.oid = f.conrelid join pg_catalog.pg_class m on m.oid = f.confrelid
  join pg_catalog.pg_attribute a on a.attrelid = f.conrelid and a.attnum = f.conkey[1] join pg_catalog.pg_attribute z on z.attrelid = f.confrelid and z.attnum = f.confkey[1]
  where f.contype = 'f' and cardinality(f.conkey) = 1 and k.relkind = 'r' and k.relnamespace = 'public'::regnamespace and m.relnamespace = 'public'::regnamespace;
  analyze replica_empresas.llave;

  -- 1. Tablas con organización o localidad.
  insert into replica_empresas.plan (lote, tabla, politica, motivo)
  select p_lote, k.relname, case when g.politica = 'EXCLUIR' or k.relname ~ '(secreto|credencial|token|push|suscripcion|conexion|dispositivo)' or k.relname ~ '^(mig\d|t\d+$|salud_demo)' then 'EXCLUIR' else coalesce(g.politica, 'DOCUMENTO') end,
         coalesce(g.motivo, case when k.relname ~ '(secreto|credencial|token|push|suscripcion|conexion|dispositivo)' then 'Credenciales o dispositivos' when k.relname ~ '^(mig\d|t\d+$|salud_demo)' then 'Tabla temporal de migración' end)
  from pg_catalog.pg_class k left join replica_empresas.regla g on g.tabla = k.relname
  where k.relnamespace = 'public'::regnamespace and k.relkind = 'r'
    and exists (select 1 from pg_catalog.pg_attribute a where a.attrelid = k.oid and a.attname in ('organizacion_id', 'localidad_id') and not a.attisdropped);
  insert into replica_empresas.plan (lote, tabla, politica, motivo) select p_lote, 'organizaciones', 'EXCLUIR', 'La empresa 1 ya existe' on conflict do nothing;

  -- 2. Tablas hijas: la dueña es la llave foránea en cascada u obligatoria; si no hay, cualquiera de las opcionales.
  loop
    insert into replica_empresas.plan (lote, tabla, politica, motivo, duena, duena_col)
    select p_lote, x.tabla, case when g.politica = 'EXCLUIR' or p.politica = 'EXCLUIR' or x.tabla ~ '(secreto|credencial|token|push|suscripcion|conexion|dispositivo)' then 'EXCLUIR' else coalesce(g.politica, 'DOCUMENTO') end,
           coalesce(g.motivo, case when p.politica = 'EXCLUIR' then 'Depende de ' || x.madre || ', que no se copia' end), x.madre, x.col
    from (select distinct on (k.tabla) k.tabla, k.madre, k.col from replica_empresas.llave k
          where k.madre <> k.tabla and (k.cascada or k.nn) and k.madre not in ('perfiles', 'organizaciones', 'localidades')
            and (exists (select 1 from replica_empresas.plan p where p.lote = p_lote and p.tabla = k.madre)
              or exists (select 1 from replica_empresas.llave k2 join replica_empresas.plan p2 on p2.lote = p_lote and p2.tabla = k2.madre where k2.tabla = k.madre and k2.madre not in ('perfiles', 'organizaciones', 'localidades')))
          order by k.tabla, k.cascada desc, k.n) x
    join replica_empresas.plan p on p.lote = p_lote and p.tabla = x.madre left join replica_empresas.regla g on g.tabla = x.tabla
    where x.tabla !~ '^(mig\d|t\d+$|salud_demo)' on conflict do nothing;
    get diagnostics v_n = row_count; exit when v_n = 0;
  end loop;
  insert into replica_empresas.plan (lote, tabla, politica, duena, duena_col)
  select p_lote, k.tabla, coalesce(max(g.politica), 'DOCUMENTO'), string_agg(k.madre, ',' order by k.n), string_agg(k.col, ',' order by k.n)
  from replica_empresas.llave k join replica_empresas.plan p on p.lote = p_lote and p.tabla = k.madre and p.politica <> 'EXCLUIR' left join replica_empresas.regla g on g.tabla = k.tabla
  where k.madre <> k.tabla and k.tabla !~ '^(mig\d|t\d+$|salud_demo)' group by k.tabla on conflict do nothing;
  -- Dueña opcional (la DUCA es de una póliza O de una exportación): cuentan todas las dueñas en cascada.
  update replica_empresas.plan p set duena = q.madres, duena_col = q.cols
  from (select k.tabla, string_agg(k.madre, ',' order by k.n) madres, string_agg(k.col, ',' order by k.n) cols from replica_empresas.llave k join replica_empresas.plan m on m.lote = p_lote and m.tabla = k.madre and m.politica <> 'EXCLUIR'
        where k.cascada and k.madre <> k.tabla group by k.tabla) q
  where p.lote = p_lote and p.tabla = q.tabla and p.politica <> 'EXCLUIR' and p.duena is not null and exists (select 1 from replica_empresas.llave k where k.tabla = p.tabla and k.col = p.duena_col and k.cascada and not k.nn);
  analyze replica_empresas.plan;
  -- La condición «es de la 4» de cada tabla se arma una sola vez (alias z).
  update replica_empresas.plan p set alcance_origen = replica_empresas.alcance(p_lote, p.tabla, 'z', false) where p.lote = p_lote and p.politica <> 'EXCLUIR';

  -- 3. Columnas, llaves, referencias e índices únicos de cada tabla.
  for t in select p.*, format('public.%I', p.tabla)::regclass as oid from replica_empresas.plan p where p.lote = p_lote and p.politica <> 'EXCLUIR' loop
    select array_agg(a.attname::text order by k.o) into v_pk from pg_catalog.pg_index x, unnest(x.indkey) with ordinality k(n, o) join pg_catalog.pg_attribute a on a.attnum = k.n where x.indrelid = t.oid and x.indisprimary and a.attrelid = t.oid;
    if v_pk is null then update replica_empresas.plan set politica = 'EXCLUIR', motivo = 'Sin llave primaria: no se puede identificar cada registro' where lote = p_lote and tabla = t.tabla; continue; end if;
    select array_agg(a.attname::text order by a.attnum) into v_cols from pg_catalog.pg_attribute a where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '';
    v_refs := '[]'; v_sel := ''; v_cam := v_pk; v_dep := '{}';
    for c in
      select a.attname::text col, a.attnotnull nn, format_type(a.atttypid, null) tipo, g.tipo regla, g.valor, g.depende,
             (select k.madre from replica_empresas.llave k where k.tabla = t.tabla and k.col = a.attname and k.a_id order by k.madre limit 1) madre
      from pg_catalog.pg_attribute a left join replica_empresas.regla_columna g on g.tabla = t.tabla and g.columna = a.attname
      where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' order by a.attnum
    loop
      v_ex := null;
      if c.regla in ('EXPR', 'JSON') then
        v_ex := case c.regla when 'EXPR' then replace(replace(c.valor, '{L}', p_lote::text), '{D}', l.destino_loc::text) else format('replica_empresas.ref_json(%s, %L::jsonb, s.%I)', p_lote, c.valor, c.col) end; v_dep := v_dep || c.depende;
      elsif c.col = 'organizacion_id' or c.madre = 'organizaciones' then v_ex := format('case when s.%1$I = %2$s then %3$s::bigint else s.%1$I end', c.col, l.origen_org, l.destino_org);
      elsif c.col = 'localidad_id' or c.madre = 'localidades' then v_ex := format('case when s.%1$I in (select x.id from public.localidades x where x.organizacion_id = %2$s) then %3$s::bigint else s.%1$I end', c.col, l.origen_org, l.destino_loc);
      else
        -- Llave foránea, id declarado en las reglas o id sin llave cuyo nombre identifica a una sola tabla.
        if c.madre is null and c.regla = 'REF' then c.madre := c.valor; end if;
        if c.madre is null and c.col ~ '_id$' and c.tipo in ('bigint', 'integer') then
          select min(k.madre) into c.madre from replica_empresas.llave k where k.col = c.col having count(distinct k.madre) = 1;
          if c.madre is null and to_regclass('public.' || regexp_replace(c.col, '_id$', 's')) is not null then c.madre := regexp_replace(c.col, '_id$', 's'); end if;
          if c.madre is null then
            select min(x) into c.madre from (values ('partida_id', 'partidas'), ('cierre_id', 'cierres_inventario')) y(a, x) where y.a = c.col and to_regclass('public.' || x) is not null;
          end if;
        end if;
        if c.madre is not null and c.madre <> 'perfiles' and exists (select 1 from replica_empresas.plan p where p.lote = p_lote and p.tabla = c.madre) then
          if exists (select 1 from replica_empresas.plan p where p.lote = p_lote and p.tabla = c.madre and p.politica = 'EXCLUIR') then v_ex := format('null::%s', c.tipo);
          else
            v_ex := format('coalesce((select m.destino::%1$s from replica_empresas.mapa m where m.lote = %2$s and m.tabla = %3$L and m.origen = s.%4$I::text), case when s.%4$I is not null and not exists (select 1 from public.%3$I z where z.id = s.%4$I and %5$s) then s.%4$I end)',
              c.tipo, p_lote, c.madre, c.col, coalesce((select p.alcance_origen from replica_empresas.plan p where p.lote = p_lote and p.tabla = c.madre), 'false'));
            v_refs := v_refs || jsonb_build_object('col', c.col, 'madre', c.madre, 'nn', c.nn, 'tipo', c.tipo);
          end if;
        elsif v_codigos ? c.col and c.madre is null and t.tabla <> (v_codigos ->> c.col) and exists (select 1 from replica_empresas.plan p where p.lote = p_lote and p.tabla = v_codigos ->> c.col) then
          v_ex := format('replica_empresas.codigo(%s, %L, %L::text[], %s, s.%I::text)::%s', p_lote, v_codigos ->> c.col, case when c.tipo = 'text' then '{codigo_producto,codigo}' else '{codigo}' end,
            case when 'localidad_id' = any (v_cols) then 's.localidad_id' else 'null' end, c.col, c.tipo); v_dep := v_dep || (v_codigos ->> c.col);
        elsif c.col = 'tercero_codigo' and 'tipo_tercero' = any (v_cols) then
          v_ex := format('replica_empresas.codigo(%s, case when s.tipo_tercero like ''PROV%%'' then ''proveedores'' when s.tipo_tercero = ''CLIENTE'' then ''clientes'' end, ''{codigo}'', s.localidad_id, s.tercero_codigo)', p_lote); v_dep := v_dep || array['proveedores', 'clientes'];
        elsif (t.tabla = 'saldos_cierre' or t.tabla = 'centros_cuentas') and c.col = 'version' then
          v_ex := format('replica_empresas.codigo(%s, ''catalogos_cuentas'', ''{version}'', s.localidad_id, s.version::text)::integer', p_lote); v_dep := v_dep || array['catalogos_cuentas'];
        end if;
      end if;
      if v_ex is not null then v_sel := v_sel || format(' || jsonb_build_object(%L, %s)', c.col, v_ex); v_cam := v_cam || c.col; end if;
    end loop;

    -- Índices únicos: primero los que identifican de verdad (NIT, nombre, placa…).
    v_ind := '[]';
    for i in
      select x.indexrelid::regclass::text nombre, pg_get_expr(x.indpred, x.indrelid) pred, x.indnullsnotdistinct nd,
             (select array_agg(pg_get_indexdef(x.indexrelid, n, true) order by n) from generate_series(1, x.indnkeyatts) n) ex,
             (select array_agg(distinct a.attname::text) from pg_catalog.pg_attribute a, generate_series(1, x.indnkeyatts) n where a.attrelid = t.oid and a.attnum > 0 and not a.attisdropped
                and (a.attnum = x.indkey[n - 1] or (x.indkey[n - 1] = 0 and pg_get_indexdef(x.indexrelid, n, true) ~ ('\m' || a.attname || '\M')))) cols
      from pg_catalog.pg_index x where x.indrelid = t.oid and x.indisunique and x.indisvalid and not (x.indisprimary and v_pk = array['id'])
    loop
      if i.cols && array['codigo'] and t.politica = 'DOCUMENTO' and i.cols && array['localidad_id', 'organizacion_id'] then update replica_empresas.plan set politica = 'CATALOGO' where lote = p_lote and tabla = t.tabla; end if;
      select x into v_ren from unnest(v_renum) with ordinality u(x, o) where x = any (i.cols) order by o limit 1;
      v_ind := v_ind || jsonb_build_object('nombre', i.nombre, 'cols', i.cols, 'renum', v_ren, 'fuerte', i.cols && v_fuerte,
        'global', not (i.cols && (array['localidad_id', 'organizacion_id'] || array(select x ->> 'col' from jsonb_array_elements(v_refs) x))),
        'busca', format('select %s, to_jsonb(d) from public.%I d where ', replica_empresas.clave(v_pk, 'd'), t.tabla)
          || (select string_agg(format('%s %s (select %s from jsonb_populate_record(null::public.%I, $1))', e, case when i.nd then 'is not distinct from' else '=' end, e, t.tabla), ' and ') from unnest(i.ex) e)
          || case when i.pred is not null then format(' and (%s) and exists (select 1 from jsonb_populate_record(null::public.%I, $1) where %s)', i.pred, t.tabla, i.pred) else '' end || ' limit 1',
        'otros', (select string_agg(format('%s = (select %s from jsonb_populate_record(null::public.%I, $1))', e, e, t.tabla), ' and ') from unnest(i.ex) e where v_ren is null or e !~ ('\m' || v_ren || '\M')));
    end loop;
    v_ind := (select coalesce(jsonb_agg(x order by (x ->> 'fuerte')::boolean desc, x ->> 'nombre'), '[]') from jsonb_array_elements(v_ind) x);

    -- Consulta de cada tanda: fila original y fila traducida.
    v_ex := replica_empresas.alcance(p_lote, t.tabla, 's', false);
    update replica_empresas.plan p set pk = v_pk, columnas = v_cols, refs = v_refs, indices = v_ind, cambian = array(select distinct unnest(v_cam)),
      secuencia = case when v_pk = array['id'] then pg_get_serial_sequence(format('public.%I', t.tabla), 'id') end, alcance_destino = replica_empresas.alcance(p_lote, t.tabla, 'd', true),
      depende = array(select distinct x from unnest(v_dep || array(select x ->> 'madre' from jsonb_array_elements(v_refs) x) || coalesce(string_to_array(p.duena, ','), '{}')) x where x <> t.tabla),
      -- Las líneas de un registro enlazado no se agregan (cambiarían un registro de la empresa 1); los datos propios de catálogos sí.
      hija_se_agrega = t.duena is null or t.tabla in ('cuentas', 'cliente_creditos', 'producto_proveedores', 'cli_tarifas', 'hos_tarifas')
        or not exists (select 1 from replica_empresas.llave k where k.tabla = t.tabla and k.col = any (string_to_array(t.duena_col, ',')) and k.cascada),
      sql_lote = format('select %s o, %s l, to_jsonb(s) v, to_jsonb(s)%s w, %s g, %s d from public.%I s where %s and (select 1 from replica_empresas.mapa x where x.lote = %s and x.tabla = %L and x.origen = %s) is null %s order by %s limit $2',
        replica_empresas.clave(v_pk, 's'), case when 'localidad_id' = any (v_cols) then 's.localidad_id' else 'null::bigint' end, v_sel,
        case when t.politica = 'PERIODO' then (select 'concat_ws(''|'', ' || string_agg('s.' || quote_ident(x), ', ') || ')' from replica_empresas.regla g, unnest(g.grupo) x where g.tabla = t.tabla) else 'null::text' end,
        coalesce((select 'coalesce(' || string_agg(format('(select x.accion from replica_empresas.mapa x where x.lote = %s and x.tabla = %L and x.origen = s.%I::text)', p_lote, y.m, y.c), ', ') || ')' from unnest(string_to_array(t.duena, ','), string_to_array(t.duena_col, ',')) y(m, c)), 'null::text'),
        t.tabla, v_ex, p_lote, t.tabla, replica_empresas.clave(v_pk, 's'), case when v_pk = array['id'] then 'and s.id > $1' else 'and $1 >= 0' end, (select string_agg('s.' || quote_ident(x), ', ') from unnest(v_pk) x))
    where p.lote = p_lote and p.tabla = t.tabla;
  end loop;

  -- 4. Orden: primero las que no dependen de nadie. En los ciclos se ignoran las referencias opcionales, que se amarran al final.
  v_n := 0;
  loop
    select p.tabla into r from replica_empresas.plan p where p.lote = p_lote and p.politica <> 'EXCLUIR' and p.orden is null
      order by (select count(*) from unnest(p.depende) d join replica_empresas.plan q on q.lote = p_lote and q.tabla = d and q.orden is null and q.politica <> 'EXCLUIR'
                 where d = any (coalesce(string_to_array(p.duena, ','), '{}')) or exists (select 1 from jsonb_array_elements(p.refs) x where x ->> 'madre' = d and (x ->> 'nn')::boolean)),
               (select count(*) from unnest(p.depende) d join replica_empresas.plan q on q.lote = p_lote and q.tabla = d and q.orden is null and q.politica <> 'EXCLUIR'), p.tabla limit 1;
    exit when r.tabla is null;
    v_n := v_n + 1; update replica_empresas.plan set orden = v_n where lote = p_lote and tabla = r.tabla;
  end loop;
end $$;

-- ---------- Pausar y reactivar disparadores ----------
create or replace function replica_empresas.disparadores(p_tabla text, p_pausados jsonb default null) returns jsonb language plpgsql set search_path = '' as $$
declare r record; v jsonb := '{}';
begin
  if p_pausados is null then
    for r in select tgname, tgenabled from pg_catalog.pg_trigger where tgrelid = format('public.%I', p_tabla)::regclass and not tgisinternal and tgenabled <> 'D' loop
      execute format('alter table public.%I disable trigger %I', p_tabla, r.tgname); v := v || jsonb_build_object(r.tgname, r.tgenabled);
    end loop;
  else
    for r in select key, value from jsonb_each_text(p_pausados) loop
      execute format('alter table public.%I enable %s trigger %I', p_tabla, case r.value when 'A' then 'always' when 'R' then 'replica' else '' end, r.key);
    end loop;
  end if;
  return v;
end $$;

-- ---------- Una fila que choca con algo de la empresa 1 ----------
create or replace function replica_empresas.copiar_fila(p replica_empresas.plan, p_corrida integer, p_origen text, p_loc bigint, p_viejo jsonb, p_nuevo jsonb, p_agregar boolean, p_cols text) returns void language plpgsql set search_path = '' as $$
declare
  i jsonb; d_clave text; d jsonb; v_ren text; v_max numeric; v_max2 numeric; v_val text; v_nuevo jsonb := p_nuevo; v_orig jsonb := '{}'; v_cla jsonb := '{}'; v_choca boolean; v_vuelta integer := 0; v_k integer; v_nn boolean; v_texto boolean; v_mismo boolean; v_bloq boolean;
begin
  loop
    v_choca := false; v_vuelta := v_vuelta + 1;
    if v_vuelta > 60 then raise exception 'No se encontró un número libre para %', v_cla; end if;
    for i in select x from jsonb_array_elements(p.indices) x loop
      d_clave := null; execute i ->> 'busca' into d_clave, d using v_nuevo;
      if d_clave is null then continue; end if;
      v_choca := true; v_ren := i ->> 'renum'; v_mismo := replica_empresas.nombre(v_nuevo) is not distinct from replica_empresas.nombre(d);
      if not (i ->> 'global')::boolean then
        if p.politica = 'PERIODO' then
          insert into replica_empresas.mapa (lote, tabla, origen, accion, loc, corrida, motivo) values (p.lote, p.tabla, p_origen, 'OMITIDA', p_loc, p_corrida, 'La empresa 1 ya tiene el saldo de ese período'); return;
        end if;
        if v_ren is null or p.politica = 'ENLAZAR' or not p_agregar or (p.politica = 'CATALOGO' and ((i ->> 'fuerte')::boolean or (v_mismo and v_ren <> 'codigo_barras'))) then
          insert into replica_empresas.mapa (lote, tabla, origen, destino, accion, loc, corrida, motivo, clave_original)
          values (p.lote, p.tabla, p_origen, d_clave, 'ENLAZADA', p_loc, p_corrida, case when v_mismo then 'Ya existía en la empresa 1' else 'Ya existía en la empresa 1 con otro nombre: «' || coalesce(replica_empresas.nombre(d), '') || '»' end,
                  jsonb_strip_nulls(jsonb_build_object('codigo', p_viejo -> 'codigo', 'numero', p_viejo -> 'numero', 'nombre', replica_empresas.nombre(p_viejo))));
          -- Mismo NIT o nombre pero otro código: los textos copiados usarán el código del existente.
          if p_viejo ? 'codigo' and p_viejo ->> 'codigo' is distinct from d ->> 'codigo' and d ->> 'codigo' is not null then
            insert into replica_empresas.recodigo (lote, tabla, columna, viejo, loc, nuevo) values (p.lote, p.tabla, 'codigo', p_viejo ->> 'codigo', coalesce(p_loc, 0), d ->> 'codigo') on conflict do nothing;
          end if;
          return;
        end if;
      elsif v_ren is null then raise exception 'Choca con el índice % y no hay columna que se pueda cambiar', i ->> 'nombre';
      end if;
      if not p_agregar then exit; end if;
      -- Número o código nuevo.
      select a.attnotnull, format_type(a.atttypid, null) in ('text', 'character varying') into v_nn, v_texto from pg_catalog.pg_attribute a where a.attrelid = format('public.%I', p.tabla)::regclass and a.attname = v_ren;
      if v_ren in ('codigo_barras', 'autorizacion') and not v_nn then v_val := null;
      elsif v_texto then
        v_k := 1; v_val := coalesce(v_orig ->> v_ren, v_nuevo ->> v_ren);
        if v_cla ->> v_ren ~ '-R4-\d+$' then v_k := substring(v_cla ->> v_ren from '-R4-(\d+)$')::integer; elsif not v_cla ? v_ren then v_k := 0; end if;
        v_val := v_val || case when v_k = 0 then '-R4' else '-R4-' || (v_k + 1) end;
      else
        if i ->> 'otros' is null then execute format('select max(%1$I) from public.%2$I', v_ren, p.tabla) into v_max; v_max2 := 0;
        else
          execute format('select max(%1$I) from public.%2$I where %3$s', v_ren, p.tabla, i ->> 'otros') into v_max using v_nuevo;
          execute format('select max(%1$I) from public.%2$I where %3$s', v_ren, p.tabla, i ->> 'otros') into v_max2 using p_viejo;
        end if;
        v_val := (greatest(v_max, v_max2, 0) + 1)::bigint::text;
      end if;
      if not v_orig ? v_ren then v_orig := v_orig || jsonb_build_object(v_ren, p_viejo -> v_ren); end if;
      v_cla := v_cla || jsonb_build_object(v_ren, v_val); v_nuevo := v_nuevo || jsonb_build_object(v_ren, v_val);
      exit;
    end loop;
    exit when not v_choca or not p_agregar;
  end loop;
  if not p_agregar then
    insert into replica_empresas.mapa (lote, tabla, origen, accion, loc, corrida, motivo) values (p.lote, p.tabla, p_origen, 'OMITIDA', p_loc, p_corrida, 'Es detalle de un registro que ya existía en la empresa 1'); return;
  end if;
  execute format('insert into public.%1$I (%2$s) overriding system value select %2$s from jsonb_populate_record(null::public.%1$I, $1) returning %3$s', p.tabla, p_cols, replica_empresas.clave(p.pk, quote_ident(p.tabla))) into d_clave using v_nuevo;
  insert into replica_empresas.mapa (lote, tabla, origen, destino, accion, loc, corrida, motivo, clave_original, clave_nueva)
  values (p.lote, p.tabla, p_origen, d_clave, 'COPIADA', p_loc, p_corrida, case when v_cla <> '{}' then 'Número o código nuevo por choque con la empresa 1' end, nullif(v_orig, '{}'), nullif(v_cla, '{}'));
  for v_ren in select jsonb_object_keys(v_cla) loop
    if v_ren in ('codigo', 'codigo_producto') and v_cla ->> v_ren is not null then
      insert into replica_empresas.recodigo (lote, tabla, columna, viejo, loc, nuevo) values (p.lote, p.tabla, v_ren, p_viejo ->> v_ren, coalesce(p_loc, 0), v_cla ->> v_ren) on conflict do nothing;
    end if;
  end loop;
end $$;

-- ---------- Una tanda de una tabla. Devuelve cuántas filas leyó. ----------
create or replace function replica_empresas.copiar_tanda(p_lote bigint, p_tabla text, p_filas integer) returns integer language plpgsql set search_path = '' as $$
declare
  v_marca bigint; v_leidas integer; p replica_empresas.plan; l replica_empresas.lote; o text[]; loc bigint[]; v jsonb[]; w jsonb[]; g text[]; d text[]; n integer; k integer; v_tr jsonb; v_cols text; v_ok boolean; x jsonb; v_agr boolean[]; v_simple boolean; v_err text; v_faltan text; v_amarrar text[] := '{}';
begin
  select * into p from replica_empresas.plan where lote = p_lote and tabla = p_tabla; select * into l from replica_empresas.lote where id = p_lote;
  execute format('select array_agg(q.o), array_agg(q.l), array_agg(q.v), array_agg(q.w%s), array_agg(q.g), array_agg(q.d) from (%s) q', case when p.secuencia is not null then format(' || jsonb_build_object(''id'', nextval(%L))', p.secuencia) else '' end, p.sql_lote)
    into o, loc, v, w, g, d using p.marca, p_filas;
  n := coalesce(cardinality(o), 0); if n = 0 then return 0; end if;
  v_cols := (select string_agg(quote_ident(c), ', ') from unnest(p.columnas) c); v_simple := true;
  v_marca := case when p.pk = array['id'] then (v[n] ->> 'id')::bigint else p.marca end;
  if p.politica = 'PERIODO' then   -- Los períodos que la empresa 1 ya tiene se omiten completos.
    insert into replica_empresas.mapa (lote, tabla, origen, accion, loc, corrida, motivo)
    select p_lote, p_tabla, u.o, 'OMITIDA', u.l, l.corrida, 'La empresa 1 ya tiene saldos del período ' || u.g || ': se conserva el suyo' from unnest(o, loc, g) u(o, l, g) where exists (select 1 from replica_empresas.ocupado q where q.lote = p_lote and q.tabla = p_tabla and q.grupo = u.g);
    select array_agg(u.o order by u.i), array_agg(u.l order by u.i), array_agg(u.v order by u.i), array_agg(u.w order by u.i), array_agg(u.d order by u.i) into o, loc, v, w, d from unnest(o, loc, v, w, g, d) with ordinality u(o, l, v, w, g, d, i)
    where not exists (select 1 from replica_empresas.ocupado q where q.lote = p_lote and q.tabla = p_tabla and q.grupo = u.g);
  end if;
  v_leidas := n; n := coalesce(cardinality(o), 0);
  if n = 0 then update replica_empresas.plan set marca = v_marca where lote = p_lote and tabla = p_tabla; return v_leidas; end if;
  for k in 1..n loop
    v_agr[k] := coalesce(d[k], 'COPIADA') = 'COPIADA' or p.hija_se_agrega; if d[k] = 'OMITIDA' then v_agr[k] := false; end if; if not v_agr[k] then v_simple := false; end if;
    for x in select y from jsonb_array_elements(p.refs) y loop
      if v[k] ->> (x ->> 'col') is not null and w[k] ->> (x ->> 'col') is null then
        if (x ->> 'nn')::boolean then v_simple := false; elsif not (x ->> 'col') = any (v_amarrar) then v_amarrar := v_amarrar || (x ->> 'col'); end if;
      end if;
    end loop;
  end loop;
  v_tr := replica_empresas.disparadores(p_tabla);
  v_ok := false;
  if v_simple then
    begin   -- Camino rápido: toda la tanda junta. Si algo choca, fila por fila.
      execute format('insert into public.%1$I (%2$s) overriding system value select %3$s from unnest($1) with ordinality u(j, o), lateral jsonb_populate_record(null::public.%1$I, u.j) r order by u.o', p_tabla, v_cols, (select string_agg('r.' || quote_ident(c), ', ') from unnest(p.columnas) c)) using w;
      execute format('insert into replica_empresas.mapa (lote, tabla, origen, destino, accion, loc, corrida) select $1, $2, u.o, %s, ''COPIADA'', u.l, $3 from unnest($4, $5, $6) with ordinality u(o, l, j, i), lateral jsonb_populate_record(null::public.%I, u.j) r order by u.i', replica_empresas.clave(p.pk, 'r'), p_tabla)
        using p_lote, p_tabla, l.corrida, o, loc, w;
      v_ok := true;
    exception when others then v_ok := false; end;
  end if;
  if v_ok then delete from replica_empresas.falla where lote = p_lote and tabla = p_tabla and origen = any (o);
  else
    for k in 1..n loop
      begin
          v_faltan := null;
          if v_agr[k] then select string_agg(format('%s → %s %s', y ->> 'col', y ->> 'madre', v[k] ->> (y ->> 'col')), ', ') into v_faltan from jsonb_array_elements(p.refs) y where (y ->> 'nn')::boolean and w[k] ->> (y ->> 'col') is null and v[k] ->> (y ->> 'col') is not null; end if;
          if v_faltan is not null then
            -- Si lo que falta se omitió a propósito, esta fila también se omite; si no, se reintenta en la siguiente vuelta.
            if exists (select 1 from jsonb_array_elements(p.refs) y join replica_empresas.mapa m on m.lote = p_lote and m.tabla = y ->> 'madre' and m.origen = v[k] ->> (y ->> 'col') and m.accion = 'OMITIDA' where (y ->> 'nn')::boolean) then
              insert into replica_empresas.mapa (lote, tabla, origen, accion, loc, corrida, motivo) values (p_lote, p_tabla, o[k], 'OMITIDA', loc[k], l.corrida, 'Depende de un registro omitido: ' || v_faltan);
            else raise exception 'Aún no está copiado: %', v_faltan; end if;
          else perform replica_empresas.copiar_fila(p, l.corrida, o[k], loc[k], v[k], w[k], v_agr[k], v_cols); end if;
        delete from replica_empresas.falla where lote = p_lote and tabla = p_tabla and origen = o[k];
      exception when others then
        get stacked diagnostics v_err = message_text;
        insert into replica_empresas.falla (lote, tabla, origen, error, vuelta) values (p_lote, p_tabla, o[k], v_err, l.vuelta) on conflict (lote, tabla, origen) do update set error = excluded.error, vuelta = excluded.vuelta, en = now();
      end;
    end loop;
  end if;
  perform replica_empresas.disparadores(p_tabla, v_tr);
  update replica_empresas.plan set marca = v_marca, amarrar = array(select distinct unnest(amarrar || v_amarrar)) where lote = p_lote and tabla = p_tabla;
  return v_leidas;
end $$;

-- ---------- Enlace inicial de los catálogos contables: el activo de la 4 con el activo de la 1 ----------
create or replace function replica_empresas.enlazar_catalogos(p_lote bigint) returns void language plpgsql set search_path = '' as $$
declare l replica_empresas.lote; t text; s record; d record; v_max integer;
begin
  select * into l from replica_empresas.lote where id = p_lote;
  foreach t in array array['catalogos_cuentas', 'catalogos_centros'] loop
    execute format('select id, version from public.%I where localidad_id = $1 order by activo desc, version desc limit 1', t) into d using l.destino_loc;
    continue when d.id is null;
    for s in execute format('select distinct on (localidad_id) id, version, localidad_id from public.%I where localidad_id in (select id from public.localidades where organizacion_id = $1) order by localidad_id, activo desc, version desc', t) using l.origen_org loop
      insert into replica_empresas.mapa (lote, tabla, origen, destino, accion, loc, corrida, motivo) values (p_lote, t, s.id::text, d.id::text, 'ENLAZADA', s.localidad_id, l.corrida, 'Catálogo activo de la empresa 1') on conflict do nothing;
      if s.version <> d.version then insert into replica_empresas.recodigo (lote, tabla, columna, viejo, loc, nuevo) values (p_lote, t, 'version', s.version::text, s.localidad_id, d.version::text) on conflict do nothing; end if;
    end loop;
  end loop;
end $$;

-- ---------- Referencias circulares: se completan solo en las filas copiadas ----------
create or replace function replica_empresas.amarrar(p_lote bigint, p_tabla text) returns void language plpgsql set search_path = '' as $$
declare p replica_empresas.plan; l replica_empresas.lote; c text; x jsonb; v_tr jsonb;
begin
  select * into p from replica_empresas.plan where lote = p_lote and tabla = p_tabla; select * into l from replica_empresas.lote where id = p_lote;
  v_tr := replica_empresas.disparadores(p_tabla);
  foreach c in array p.amarrar loop
    select y into x from jsonb_array_elements(p.refs) y where y ->> 'col' = c;
    execute format('update public.%1$I d set %2$I = m2.destino::%3$s from replica_empresas.mapa m join public.%1$I s on %4$s = m.origen join replica_empresas.mapa m2 on m2.lote = m.lote and m2.tabla = %5$L and m2.origen = s.%2$I::text and m2.destino is not null
      where m.lote = $1 and m.tabla = %1$L and m.accion = ''COPIADA'' and m.corrida = $2 and %6$s = m.destino and d.%2$I is null',
      p_tabla, c, x ->> 'tipo', case when p.pk = array['id'] then 's.id::text' else replica_empresas.clave(p.pk, 's') end, x ->> 'madre', replica_empresas.clave(p.pk, 'd')) using p_lote, l.corrida;
  end loop;
  perform replica_empresas.disparadores(p_tabla, v_tr);
end $$;

-- ---------- Huella de lo que ya tenía la empresa 1 ----------
create or replace function replica_empresas.tomar_huella(p_lote bigint, p_tabla text) returns void language plpgsql set search_path = '' as $$
declare p replica_empresas.plan; v_grupo text[];
begin
  select * into p from replica_empresas.plan where lote = p_lote and tabla = p_tabla;
  execute format('insert into replica_empresas.huella (lote, tabla, clave, huella) select $1, $2, %s, hashtextextended(d::text, 0) from public.%I d where %s on conflict (lote, tabla, clave) do update set huella = excluded.huella', replica_empresas.clave(p.pk, 'd'), p_tabla, p.alcance_destino) using p_lote, p_tabla;
  if p.politica = 'PERIODO' then
    select grupo into v_grupo from replica_empresas.regla where tabla = p_tabla;
    execute format('insert into replica_empresas.ocupado (lote, tabla, grupo) select distinct $1, $2, concat_ws(''|'', %s) from public.%I d where %s and not exists (select 1 from replica_empresas.mapa m where m.lote = $1 and m.tabla = $2 and m.destino = %s and m.accion = ''COPIADA'') on conflict do nothing',
      (select string_agg('d.' || quote_ident(x), ', ') from unnest(v_grupo) x), p_tabla, p.alcance_destino, replica_empresas.clave(p.pk, 'd')) using p_lote, p_tabla;
  end if;
end $$;

-- ---------- Verificación. Devuelve true cuando la tabla quedó revisada completa. ----------
create or replace function replica_empresas.verificar(p_lote bigint, p_tabla text, p_filas integer) returns boolean language plpgsql set search_path = '' as $$
declare p replica_empresas.plan; l replica_empresas.lote; r replica_empresas.verificacion; v_hasta bigint; v_dif bigint; v_fug bigint := 0; x jsonb; k bigint; v_vac jsonb := '{}'; v_sum text; v_un text; v_nota text := '';
begin
  select * into p from replica_empresas.plan where lote = p_lote and tabla = p_tabla; select * into l from replica_empresas.lote where id = p_lote;
  v_un := format('replica_empresas.mapa m join public.%1$I s on %2$s = m.origen join public.%1$I d on %3$s = m.destino where m.lote = %4$s and m.tabla = %1$L and m.accion = ''COPIADA'' and m.corrida = %5$s', p_tabla,
    replica_empresas.clave(p.pk, 's'), replica_empresas.clave(p.pk, 'd'), p_lote, l.corrida);
  if p.pk = array['id'] then v_un := replace(replace(v_un, 's.id::text = m.origen', 's.id = m.origen::bigint'), 'd.id::text = m.destino', 'd.id = m.destino::bigint'); end if;
  if p.marca = 0 then insert into replica_empresas.verificacion (lote, corrida, tabla) values (p_lote, l.corrida, p_tabla) on conflict (lote, corrida, tabla) do update set difieren = 0; end if;
  -- Copia fiel: cada columna que no se traduce debe ser igual a la original.
  select max(n) into v_hasta from (select n from replica_empresas.mapa where lote = p_lote and tabla = p_tabla and n > p.marca order by n limit p_filas) q;
  if v_hasta is not null then
    execute format('select count(*) from %s and m.n > $1 and m.n <= $2 and (to_jsonb(s) - $3 - array(select jsonb_object_keys(coalesce(m.clave_nueva, ''{}'')))) <> (to_jsonb(d) - $3 - array(select jsonb_object_keys(coalesce(m.clave_nueva, ''{}''))))', v_un) into v_dif using p.marca, v_hasta, p.cambian;
    update replica_empresas.verificacion set difieren = difieren + v_dif where lote = p_lote and corrida = l.corrida and tabla = p_tabla;
    update replica_empresas.plan set marca = v_hasta where lote = p_lote and tabla = p_tabla;
    return false;
  end if;
  execute format('select count(*), count(*) filter (where not exists (select 1 from replica_empresas.mapa m where m.lote = $1 and m.tabla = $2 and m.origen = %s)) from public.%I z where %s', replica_empresas.clave(p.pk, 'z'), p_tabla, p.alcance_origen) into r.origen, r.sin_copiar using p_lote, p_tabla;
  select count(*) filter (where accion = 'COPIADA' and corrida = l.corrida), count(*) filter (where accion = 'ENLAZADA'), count(*) filter (where accion = 'OMITIDA') into r.copiadas, r.enlazadas, r.omitidas from replica_empresas.mapa where lote = p_lote and tabla = p_tabla;
  execute format('select count(*) from public.%I d where %s', p_tabla, p.alcance_destino) into r.despues;
  select count(*) into r.antes from replica_empresas.huella where lote = p_lote and tabla = p_tabla;
  execute format('select count(*) from replica_empresas.huella h left join public.%I d on %s = h.clave where h.lote = $1 and h.tabla = $2 and (%s is null or hashtextextended(d::text, 0) <> h.huella)', p_tabla, case when p.pk = array['id'] then 'd.id::text' else replica_empresas.clave(p.pk, 'd') end, format('d.%I', p.pk[1])) into r.previas_cambiadas using p_lote, p_tabla;
  -- Ninguna fila copiada debe apuntar a un registro de la organización 4.
  for x in select y from jsonb_array_elements(p.refs) y loop
    execute format('select count(*) filter (where d.%1$I is not null and exists (select 1 from replica_empresas.mapa z where z.lote = %2$s and z.tabla = %3$L and z.origen = d.%1$I::text)), count(*) filter (where s.%1$I is not null and d.%1$I is null) from %4$s', x ->> 'col', p_lote, x ->> 'madre', v_un) into k, v_dif;
    v_fug := v_fug + k; if v_dif > 0 then v_vac := v_vac || jsonb_build_object(x ->> 'col', v_dif); end if;
  end loop;
  -- Sumas de los importes (numéricos con decimales).
  select string_agg(format('coalesce(sum(@.%I), 0)', a.attname), ' + ') into v_sum from pg_catalog.pg_attribute a where a.attrelid = format('public.%I', p_tabla)::regclass and a.attnum > 0 and not a.attisdropped and a.atttypid = 'numeric'::regtype and not a.attname = any (p.cambian);
  if v_sum is not null then execute format('select %s, %s from %s', replace(v_sum, '@', 's'), replace(v_sum, '@', 'd'), v_un) into r.suma_origen, r.suma_destino; end if;
  if p_tabla = 'partidas' then
    execute format('select count(*) from %s and d.estado = ''VIGENTE'' and d.total_debe <> d.total_haber', v_un) into k; if k > 0 then v_nota := k || ' partidas ya venían descuadradas en la organización 4. '; end if;
    execute format('select count(*) from %s and (select coalesce(sum(q.debe), 0) - coalesce(sum(q.haber), 0) from public.partida_lineas q where q.partida_id = d.id) is distinct from (select coalesce(sum(q.debe), 0) - coalesce(sum(q.haber), 0) from public.partida_lineas q where q.partida_id = s.id)', v_un) into k;
    if k > 0 then v_nota := v_nota || k || ' partidas con líneas distintas a su original. '; end if;
  end if;
  update replica_empresas.verificacion v set origen = r.origen, copiadas = r.copiadas, enlazadas = r.enlazadas, omitidas = r.omitidas, sin_copiar = r.sin_copiar, antes = r.antes, despues = r.despues, previas_cambiadas = r.previas_cambiadas, fugas = v_fug, refs_vacias = nullif(v_vac, '{}'),
    suma_origen = r.suma_origen, suma_destino = r.suma_destino, nota = nullif(v_nota, ''), correcta = r.sin_copiar = 0 and v.difieren = 0 and v_fug = 0 and r.previas_cambiadas = 0 and r.suma_origen is not distinct from r.suma_destino and v_nota not like '%distintas%'
  where v.lote = p_lote and v.corrida = l.corrida and v.tabla = p_tabla;
  return true;
end $$;

-- ---------- Motor: avanza unos segundos y guarda dónde quedó ----------
create or replace function replica_empresas.avanzar(p_segundos numeric default 15, p_filas integer default 500) returns text language plpgsql set search_path = '' as $$
declare l replica_empresas.lote; p replica_empresas.plan; v_ini timestamptz := clock_timestamp(); v_n integer; v_err text; v_sig text; v_antes bigint; v_estado text;
begin
  if not pg_try_advisory_xact_lock(4652) then return 'Ya hay otra ejecución avanzando.'; end if;
  select * into l from replica_empresas.lote where estado = 'EN PROCESO' order by id limit 1;
  if l.id is null then
    begin if to_regnamespace('cron') is not null then perform cron.unschedule('financiero-replica-4-en-1'); end if; exception when others then null; end;
    return 'No hay réplica en proceso.';
  end if;
  perform set_config('lock_timeout', '4s', true);
  update replica_empresas.lote set latido_en = clock_timestamp() where id = l.id;
  while extract(epoch from clock_timestamp() - v_ini) < p_segundos loop
    select * into l from replica_empresas.lote where id = l.id;
    -- El mapa crece rápido: sin estadísticas al día el planificador elige recorrerlo entero.
    select coalesce(max(n), 0) into v_antes from replica_empresas.mapa;
    if v_antes > l.medido * 1.4 + 50 then analyze replica_empresas.mapa; analyze replica_empresas.recodigo; update replica_empresas.lote set medido = v_antes where id = l.id; end if;
    if l.fase = 'ANALIZAR' then
      perform replica_empresas.analizar(l.id); perform replica_empresas.enlazar_catalogos(l.id);
      update replica_empresas.lote set fase = 'HUELLA' where id = l.id; continue;
    end if;
    v_estado := case l.fase when 'HUELLA' then 'PENDIENTE' when 'COPIAR' then 'CON HUELLA' when 'AMARRAR' then 'COPIADA' when 'VERIFICAR' then 'AMARRADA' end;
    select * into p from replica_empresas.plan where lote = l.id and politica <> 'EXCLUIR' and estado = v_estado and intentos < 5 order by intentos, orden limit 1;
    if p.tabla is null then
      if l.fase = 'HUELLA' then v_sig := 'COPIAR';
      elsif l.fase = 'COPIAR' then
        -- Otra vuelta para lo que esperaba a otra tabla, mientras siga avanzando.
        select count(*) into v_antes from replica_empresas.falla where lote = l.id and vuelta = l.vuelta;
        if v_antes > 0 and l.vuelta < 5 then
          update replica_empresas.plan q set estado = 'CON HUELLA', marca = 0, intentos = 0 where q.lote = l.id and exists (select 1 from replica_empresas.falla f where f.lote = l.id and f.tabla = q.tabla);
          update replica_empresas.lote set vuelta = vuelta + 1 where id = l.id; continue;
        end if;
        v_sig := 'AMARRAR'; update replica_empresas.plan set intentos = 0, marca = 0 where lote = l.id;
      elsif l.fase = 'AMARRAR' then v_sig := 'VERIFICAR';
      else
        update replica_empresas.lote set estado = 'TERMINADO', fase = 'TERMINADO', terminado_en = clock_timestamp() where id = l.id;
        begin if to_regnamespace('cron') is not null then perform cron.unschedule('financiero-replica-4-en-1'); end if; exception when others then null; end;
        return 'TERMINADO';
      end if;
      update replica_empresas.plan set intentos = 0, estado = case when politica <> 'EXCLUIR' and intentos >= 5 then case l.fase when 'HUELLA' then 'CON HUELLA' when 'COPIAR' then 'COPIADA' else 'AMARRADA' end else estado end where lote = l.id;
      update replica_empresas.lote set fase = v_sig where id = l.id; continue;
    end if;
    begin
      if l.fase = 'HUELLA' then
        perform replica_empresas.tomar_huella(l.id, p.tabla); update replica_empresas.plan set estado = 'CON HUELLA', huella = true, intentos = 0 where lote = l.id and tabla = p.tabla;
      elsif l.fase = 'COPIAR' then
        -- Sin huella no se copia: es la garantía de que la empresa 1 no cambia.
        if not p.huella then raise exception 'No se pudo tomar la huella de la empresa 1 en %', p.tabla; end if;
        v_n := replica_empresas.copiar_tanda(l.id, p.tabla, p_filas); update replica_empresas.plan set estado = case when v_n < p_filas then 'COPIADA' else estado end, intentos = 0 where lote = l.id and tabla = p.tabla;
      elsif l.fase = 'AMARRAR' then
        if cardinality(p.amarrar) > 0 then perform replica_empresas.amarrar(l.id, p.tabla); end if; update replica_empresas.plan set estado = 'AMARRADA', intentos = 0 where lote = l.id and tabla = p.tabla;
      else
        if replica_empresas.verificar(l.id, p.tabla, p_filas * 4) then update replica_empresas.plan set estado = 'VERIFICADA', intentos = 0 where lote = l.id and tabla = p.tabla; end if;
      end if;
    exception when others then
      get stacked diagnostics v_err = message_text;
      update replica_empresas.plan set intentos = intentos + 1 where lote = l.id and tabla = p.tabla;
      update replica_empresas.lote set ultimo_error = l.fase || ' · ' || p.tabla || ': ' || v_err where id = l.id;
      insert into replica_empresas.falla (lote, tabla, origen, error, vuelta) values (l.id, p.tabla, '(' || l.fase || ')', v_err, 0) on conflict (lote, tabla, origen) do update set error = excluded.error, en = now();
      -- Tabla ocupada por un usuario: se suelta todo y se sigue en la próxima corrida.
      if sqlstate = '55P03' then update replica_empresas.plan set intentos = greatest(intentos - 1, 0) where lote = l.id and tabla = p.tabla; exit; end if;
    end;
  end loop;
  return 'EN PROCESO · ' || (select fase from replica_empresas.lote where id = l.id);
end $$;

-- ---------- Avance y resultado (los usa el script 653) ----------
create or replace function replica_empresas.avance() returns table (orden integer, dato text, valor text) language sql stable set search_path = '' as $$
  with l as (select * from replica_empresas.lote order by id desc limit 1), p as (select p.* from replica_empresas.plan p join l on l.id = p.lote where p.politica <> 'EXCLUIR'),
    m as (select m.accion, m.corrida, count(*) n, count(*) filter (where m.clave_nueva is not null) nuevos from replica_empresas.mapa m join l on l.id = m.lote group by 1, 2),
    v as (select v.* from replica_empresas.verificacion v join l on l.id = v.lote and l.corrida = v.corrida), f as (select f.* from replica_empresas.falla f join l on l.id = f.lote where f.vuelta > 0)
  select 1, 'Estado', estado || case when estado = 'EN PROCESO' then ' · ' || fase else '' end from l
  union all select 2, 'Resultado', case when l.estado <> 'TERMINADO' then 'Todavía trabajando: vuelve a consultar en unos minutos' when not exists (select 1 from v where correcta is not true) then 'CUADRA: todo se copió igual al original y la empresa 1 conserva intacto lo que tenía' else 'REVISAR: ' || (select count(*) from v where correcta is not true) || ' tablas con diferencias (abajo)' end from l
  union all select 3, 'Inicio, último avance y fin', concat_ws(' · ', to_char(l.iniciado_en at time zone 'America/Guatemala', 'DD/MM HH24:MI'), to_char(l.latido_en at time zone 'America/Guatemala', 'DD/MM HH24:MI:SS'), to_char(l.terminado_en at time zone 'America/Guatemala', 'DD/MM HH24:MI')) from l
  union all select 4, 'Tablas', (select count(*) from p where p.estado in ('COPIADA', 'AMARRADA', 'VERIFICADA')) || ' copiadas de ' || (select count(*) from p) || ' · ' || (select count(*) from p where p.estado = 'VERIFICADA') || ' verificadas'
  union all select 5, 'Registros agregados a la empresa 1', coalesce(sum(n), 0)::text from m where accion = 'COPIADA'
  union all select 6, 'De ellos, con número o código nuevo por choque', coalesce(sum(nuevos), 0)::text from m
  union all select 7, 'Enlazados con uno que ya existía', coalesce(sum(n), 0)::text from m where accion = 'ENLAZADA'
  union all select 7, 'De ellos, mismo código, NIT o documento pero otro nombre (conviene revisarlos)', count(*)::text from replica_empresas.mapa m join l on l.id = m.lote where m.accion = 'ENLAZADA' and m.motivo like '%otro nombre%'
  union all select 8, 'Omitidos (saldos de un período que la 1 ya tenía y detalles de registros enlazados)', coalesce(sum(n), 0)::text from m where accion = 'OMITIDA'
  union all select 9, 'Registros previos de la empresa 1 revisados', count(*)::text from replica_empresas.huella h join l on l.id = h.lote
  union all select 10, 'Previos que cambiaron durante el proceso (debe ser 0, salvo que un usuario los haya editado)', coalesce(sum(previas_cambiadas), 0)::text from v
  union all select 11, 'Registros que no se pudieron copiar', count(*)::text from f
  union all select 12, 'Aviso', ultimo_error from l where ultimo_error is not null and estado = 'EN PROCESO'
  union all select 20, 'No se copia · ' || p.tabla, p.motivo from replica_empresas.plan p join l on l.id = p.lote where p.politica = 'EXCLUIR' and p.tabla !~ '^(mig\d|t\d+$|salud_demo)'
  union all select 100, 'Revisar · ' || v.tabla, format('origen %s · copiadas %s · enlazadas %s · omitidas %s · sin copiar %s · difieren %s · apuntan a la 4: %s · previas cambiadas %s %s', v.origen, v.copiadas, v.enlazadas, v.omitidas, v.sin_copiar, v.difieren, v.fugas, v.previas_cambiadas, coalesce(v.nota, '')) from v where v.correcta is false
  union all select 200, 'Error · ' || f.tabla, count(*) || ' · ' || left(max(f.error), 200) from f group by f.tabla
  union all select 300, 'Tabla · ' || v.tabla, format('antes %s + agregados %s = ahora %s', v.antes, v.copiadas, v.despues) from v where v.copiadas > 0
  order by 1, 2 desc $$;

-- ---------- Candado fiscal: un documento replicado nunca llega a la SAT ----------
create or replace function replica_empresas.bloquear_fel() returns trigger language plpgsql security definer set search_path = '' as $$
declare v jsonb := to_jsonb(new); v_fac text := coalesce(v ->> 'factura_venta_id', v ->> 'factura_id'); v_nota text := coalesce(v ->> 'nota_venta_id', v ->> 'nota_id');
begin
  if exists (select 1 from replica_empresas.mapa m where m.accion = 'COPIADA' and ((m.tabla = 'facturas_venta' and m.destino = v_fac) or (m.tabla = 'notas_venta' and m.destino = v_nota))) then
    raise exception 'Este documento es una réplica de la organización 4: no se certifica, consulta ni anula ante la SAT. Hazlo en el documento original.';
  end if;
  return new;
end $$;
do $$ declare t text; begin
  foreach t in array array['sat_fel_procesos', 'anulaciones_dte'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists aa_replica_sin_fel on public.%I', t);
      execute format('create trigger aa_replica_sin_fel before insert on public.%I for each row execute function replica_empresas.bloquear_fel()', t);
    end if;
  end loop;
end $$;
do $$ declare r record; begin
  for r in select p.oid::regprocedure f from pg_proc p where p.pronamespace = 'replica_empresas'::regnamespace loop execute format('revoke all on function %s from public', r.f); end loop;
end $$;

-- ---------- Arranque ----------
do $$
declare v_o bigint; v_d bigint; v_l bigint; v_n integer; r replica_empresas.lote;
begin
  perform pg_advisory_xact_lock(4652);
  select count(*), min(id) into v_n, v_o from public.organizaciones where codigo = 4;
  if v_n <> 1 then raise exception 'No se encontró la organización de código 4.'; end if;
  select o.id, l.id into v_d, v_l from public.organizaciones o join public.localidades l on l.organizacion_id = o.id where o.codigo = 1 and l.codigo = '1-01';
  if v_l is null then raise exception 'No existe la empresa 1-01 en la organización de código 1.'; end if;
  select * into r from replica_empresas.lote where clave = 'ORG 4 → 1-01';
  if r.id is null then insert into replica_empresas.lote (clave, origen_org, destino_org, destino_loc) values ('ORG 4 → 1-01', v_o, v_d, v_l);
  elsif r.estado = 'TERMINADO' then   -- Nueva corrida: solo lo que se agregó en la 4 desde la anterior.
    delete from replica_empresas.huella where lote = r.id; delete from replica_empresas.ocupado where lote = r.id; delete from replica_empresas.falla where lote = r.id;
    update replica_empresas.lote set estado = 'EN PROCESO', fase = 'ANALIZAR', corrida = corrida + 1, vuelta = 1, iniciado_en = now(), terminado_en = null, ultimo_error = null where id = r.id;
  end if;
end $$;

do $$
begin
  begin create extension if not exists pg_cron; exception when others then null; end;
  if to_regprocedure('cron.schedule(text,text,text)') is null then raise exception 'sin cron'; end if;
  begin perform cron.unschedule('financiero-replica-4-en-1'); exception when others then null; end;
  perform cron.schedule('financiero-replica-4-en-1', '* * * * *', 'select replica_empresas.avanzar(15)');
exception when others then
  -- Sin pg_cron avanza aquí mismo; si no termina, se ejecuta otra vez este script.
  perform replica_empresas.avanzar(60);
end $$;

select case when l.estado = 'TERMINADO' then 'Terminado' when to_regprocedure('cron.schedule(text,text,text)') is not null then 'Proceso instalado y trabajando de fondo: ya puedes cerrar esta ventana' else 'Sin pg_cron: ejecuta otra vez este script hasta que diga TERMINADO' end as resultado,
       l.estado, l.fase, l.corrida, 'Consulta el avance con el script 653' as siguiente
from replica_empresas.lote l;
