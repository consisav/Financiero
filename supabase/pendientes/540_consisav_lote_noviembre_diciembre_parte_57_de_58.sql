-- Script 540 · parte 57 de 58: proceso de archivos sat (sin datos: se sube al repositorio). Ejecutar después de las partes de datos (2 a 53).
-- Se puede ejecutar de nuevo: lo que ya existe se actualiza.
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

delete from public.mig540_resultado where n between 50 and 79;
-- Archivos de facturas SAT del sistema anterior (reglas de los scripts 330 y 531): los nuevos se agregan; lo ya cargado se actualiza (lo generado en compras o caja chica conserva sus montos).
set lock_timeout = '20s';

-- ---------- Archivos ----------
create temp table t540_a on commit drop as
  select a.*, e.org_id, e.loc_id,
    (select p.id from public.caja_periodos p join public.cajas_chicas c on c.id = p.caja_id
      where c.localidad_id = e.loc_id and c.codigo::text = a.caja and p.numero::text = a.subcaja limit 1) as periodo_id,
    (select min(x.id) from public.partidas x where x.localidad_id = e.loc_id and x.anio::text = a.pol_anio and x.mes::text = a.pol_mes
       and x.numero::text = a.poliza and x.transaccion_anterior = a.pol_trans::int and x.estado <> 'ANULADA' having count(*) = 1) as partida_id
  from public.mig540_archivos a left join public.mig540_emp e on e.org = a.org and e.loc = a.loc;


with u as (
  update public.cargas_sat c set
    archivo = coalesce(nullif(a.nombre, ''), c.archivo), caja_periodo_id = coalesce(c.caja_periodo_id, a.periodo_id), partida_id = coalesce(c.partida_id, a.partida_id),
    usuario_anterior = coalesce(a.usuario, c.usuario_anterior), fecha_anterior = coalesce(a.fecha::timestamp, c.fecha_anterior),
    columnas_ad_anterior = coalesce(a.columnas_ad, c.columnas_ad_anterior), facturas_generadas = coalesce(case a.generadas when 'S' then true when 'N' then false end, c.facturas_generadas),
    caja_anterior = coalesce(a.caja::int, c.caja_anterior), subcaja_anterior = coalesce(a.subcaja::int, c.subcaja_anterior),
    preferencia_letra_anterior = coalesce(a.preferencia, c.preferencia_letra_anterior), sucursal_anterior = coalesce(nullif(a.sucursal, ''), c.sucursal_anterior), origen_anterior = coalesce(c.origen_anterior, 'MIGRADO'),
    poliza_anio_anterior = coalesce(a.pol_anio::int, c.poliza_anio_anterior), poliza_mes_anterior = coalesce(a.pol_mes::int, c.poliza_mes_anterior),
    poliza_transaccion_anterior = coalesce(a.pol_trans::int, c.poliza_transaccion_anterior), poliza_numero_anterior = coalesce(a.poliza::int, c.poliza_numero_anterior),
    poliza_usuario_anterior = coalesce(a.pol_usuario, c.poliza_usuario_anterior), poliza_fecha_anterior = coalesce(a.pol_fecha::timestamp, c.poliza_fecha_anterior)
  from t540_a a where a.loc_id is not null and c.localidad_id = a.loc_id and c.tipo_carga = a.tipo and c.archivo_anterior = a.archivo::int
  returning a.org, a.tipo)
insert into public.mig540_resultado select 51, 'org ' || org, 'Archivos SAT de ' || lower(tipo) || ' que ya estaban (actualizados; su caja y partida en el sistema se conservan)', count(*) from u group by org, tipo;

with i as (
  insert into public.cargas_sat (organizacion_id, localidad_id, archivo, fecha, caja_periodo_id, partida_id, estado, archivo_anterior, tipo_carga, usuario_anterior, fecha_anterior,
    columnas_ad_anterior, facturas_generadas, caja_anterior, subcaja_anterior, preferencia_letra_anterior, origen_anterior, poliza_anio_anterior, poliza_mes_anterior,
    poliza_transaccion_anterior, poliza_numero_anterior, poliza_usuario_anterior, poliza_fecha_anterior, sucursal_anterior)
  select a.org_id, a.loc_id, coalesce(nullif(a.nombre, ''), 'ARCHIVO ' || a.archivo), coalesce(a.fecha::date, current_date), a.periodo_id, a.partida_id,
    case when a.generadas = 'S' or a.partida_id is not null then 'GENERADA' else 'CARGADA' end, a.archivo::int, a.tipo, a.usuario, a.fecha::timestamp,
    a.columnas_ad, case a.generadas when 'S' then true when 'N' then false end, a.caja::int, a.subcaja::int, a.preferencia, 'MIGRADO', a.pol_anio::int, a.pol_mes::int,
    a.pol_trans::int, a.poliza::int, a.pol_usuario, a.pol_fecha::timestamp, nullif(a.sucursal, '')
  from t540_a a
  where a.loc_id is not null and not exists (select 1 from public.cargas_sat c where c.localidad_id = a.loc_id and c.tipo_carga = a.tipo and c.archivo_anterior = a.archivo::int)
  order by a.loc_id, a.tipo, a.archivo::int
  returning organizacion_id, tipo_carga)
insert into public.mig540_resultado select 52, 'org ' || e.org, 'Archivos SAT de ' || lower(i.tipo_carga) || ' nuevos', count(*) from i join (select distinct org, org_id from public.mig540_emp) e on e.org_id = i.organizacion_id group by e.org, i.tipo_carga;

insert into public.mig540_resultado select 53, 'org ' || org, 'Archivos con una subcaja que no existe (queda su número)', count(*) from t540_a where loc_id is not null and caja is not null and periodo_id is null group by org;
insert into public.mig540_resultado select 54, 'org ' || org, 'Archivos de ventas enlazados a su póliza migrada', count(*) from t540_a where tipo = 'VENTAS' and partida_id is not null group by org;
insert into public.mig540_resultado select 55, 'org ' || org, 'Archivos de ventas cuya póliza no se encontró (queda su número)', count(*) from t540_a where tipo = 'VENTAS' and poliza is not null and partida_id is null group by org;

-- ---------- Facturas ----------
create temp table t540_l on commit drop as
  select m.*, e.loc_id, c.id as carga_id
  from public.mig540_sat_lineas m
  join public.mig540_emp e on e.org = m.org and e.loc = m.loc
  join public.cargas_sat c on c.localidad_id = e.loc_id and c.tipo_carga = m.tipo and c.archivo_anterior = m.archivo::int;

-- Recibidas nuevas (el disparador de la tabla liga la clasificación y la cuenta).
with i as (
  insert into public.carga_sat_lineas (carga_id, localidad_id, linea, orden_excel_anterior, fecha_emision, fecha_emision_anterior, otras_cargas_anterior, numero_autorizacion, tipo_dte, serie, numero,
    nit_emisor, nombre_emisor, clasificacion_emisor, exportacion, codigo_establecimiento, nombre_establecimiento, id_receptor, nombre_receptor, nit_certificador, nombre_certificador, estado, moneda,
    gran_total, iva, anulada, fecha_anulacion, petroleo, turismo_hospedaje, turismo_pasaje, timbre_prensa, bomberos, tasa_municipal, bebidas_alcohol, tabaco, cemento, bebidas_no_alcohol,
    tarifa_portuaria, clasificacion, cuenta_codigo, centro_costo_anterior, observaciones)
  select carga_id, loc_id, linea::int, orden_excel::int, fecha_emision::timestamptz, fecha_ant, otras, autorizacion, tipo_dte, serie, numero, nit, nombre_emisor, clas_emisor, exportacion, cod_estab,
    nombre_estab, id_receptor, nombre_receptor, nit_cert, nombre_cert, estado, moneda, gran_total::numeric, iva::numeric, anulada = 'S', fecha_anulada::timestamptz, petroleo::numeric,
    turismo_hosp::numeric, turismo_pasaje::numeric, timbre::numeric, bomberos::numeric, tasa_municipal::numeric, bebidas_alcohol::numeric, tabaco::numeric, cemento::numeric,
    bebidas_no_alcohol::numeric, tarifa_portuaria::numeric, clasificacion, cuenta, centro_costo, observaciones
  from t540_l where tipo = 'COMPRAS'
  on conflict (localidad_id, numero_autorizacion) do nothing
  returning localidad_id, cuenta_codigo is not null and cuenta_id is null as sin_cuenta, clasificacion is not null and clasificacion_id is null as sin_clas)
insert into public.mig540_resultado select 56, 'org ' || e.org, 'Facturas recibidas nuevas', count(*) from i join public.mig540_emp e on e.loc_id = i.localidad_id group by e.org
union all select 57, 'org ' || e.org, 'Facturas recibidas nuevas con una cuenta que no está en el catálogo (queda su código)', count(*) filter (where sin_cuenta) from i join public.mig540_emp e on e.loc_id = i.localidad_id group by e.org
union all select 58, 'org ' || e.org, 'Facturas recibidas nuevas con una clasificación que no existe (queda su sigla)', count(*) filter (where sin_clas) from i join public.mig540_emp e on e.loc_id = i.localidad_id group by e.org;

-- Recibidas que ya estaban: se actualizan con el archivo. Las ya generadas (en compras o caja chica) conservan montos, clasificación y cuenta;
-- las pendientes toman la clasificación y la cuenta del archivo cuando las trae (el disparador las vuelve a ligar).
with u as (
  update public.carga_sat_lineas d set
    tipo_dte = coalesce(m.tipo_dte, d.tipo_dte), serie = coalesce(m.serie, d.serie), numero = coalesce(m.numero, d.numero),
    nombre_emisor = coalesce(m.nombre_emisor, d.nombre_emisor), clasificacion_emisor = coalesce(m.clas_emisor, d.clasificacion_emisor), exportacion = coalesce(m.exportacion, d.exportacion),
    codigo_establecimiento = coalesce(m.cod_estab, d.codigo_establecimiento), nombre_establecimiento = coalesce(m.nombre_estab, d.nombre_establecimiento),
    id_receptor = coalesce(m.id_receptor, d.id_receptor), nombre_receptor = coalesce(m.nombre_receptor, d.nombre_receptor), nit_certificador = coalesce(m.nit_cert, d.nit_certificador),
    nombre_certificador = coalesce(m.nombre_cert, d.nombre_certificador), estado = coalesce(m.estado, d.estado), moneda = coalesce(m.moneda, d.moneda),
    anulada = coalesce(m.anulada = 'S', d.anulada), fecha_anulacion = coalesce(m.fecha_anulada::timestamptz, d.fecha_anulacion),
    observaciones = coalesce(m.observaciones, d.observaciones), centro_costo_anterior = coalesce(m.centro_costo, d.centro_costo_anterior),
    orden_excel_anterior = coalesce(m.orden_excel::int, d.orden_excel_anterior), otras_cargas_anterior = coalesce(m.otras, d.otras_cargas_anterior),
    fecha_emision_anterior = coalesce(m.fecha_ant, d.fecha_emision_anterior),
    -- Montos: d.generado
    fecha_emision = case when d.generado then d.fecha_emision else coalesce(m.fecha_emision::timestamptz, d.fecha_emision) end,
    nit_emisor = case when d.generado then d.nit_emisor else coalesce(m.nit, d.nit_emisor) end,
    gran_total = case when d.generado then d.gran_total else coalesce(m.gran_total::numeric, d.gran_total) end,
    iva = case when d.generado then d.iva else coalesce(m.iva::numeric, d.iva) end,
    petroleo = case when d.generado then d.petroleo else coalesce(m.petroleo::numeric, d.petroleo) end,
    turismo_hospedaje = case when d.generado then d.turismo_hospedaje else coalesce(m.turismo_hosp::numeric, d.turismo_hospedaje) end,
    turismo_pasaje = case when d.generado then d.turismo_pasaje else coalesce(m.turismo_pasaje::numeric, d.turismo_pasaje) end,
    timbre_prensa = case when d.generado then d.timbre_prensa else coalesce(m.timbre::numeric, d.timbre_prensa) end,
    bomberos = case when d.generado then d.bomberos else coalesce(m.bomberos::numeric, d.bomberos) end,
    tasa_municipal = case when d.generado then d.tasa_municipal else coalesce(m.tasa_municipal::numeric, d.tasa_municipal) end,
    bebidas_alcohol = case when d.generado then d.bebidas_alcohol else coalesce(m.bebidas_alcohol::numeric, d.bebidas_alcohol) end,
    tabaco = case when d.generado then d.tabaco else coalesce(m.tabaco::numeric, d.tabaco) end,
    cemento = case when d.generado then d.cemento else coalesce(m.cemento::numeric, d.cemento) end,
    bebidas_no_alcohol = case when d.generado then d.bebidas_no_alcohol else coalesce(m.bebidas_no_alcohol::numeric, d.bebidas_no_alcohol) end,
    tarifa_portuaria = case when d.generado then d.tarifa_portuaria else coalesce(m.tarifa_portuaria::numeric, d.tarifa_portuaria) end,
    clasificacion = case when d.generado or m.clasificacion is null then d.clasificacion else m.clasificacion end,
    clasificacion_id = case when d.generado or m.clasificacion is null then d.clasificacion_id end,
    cuenta_codigo = case when d.generado or m.cuenta is null then d.cuenta_codigo else m.cuenta end,
    cuenta_id = case when d.generado or m.cuenta is null then d.cuenta_id end
  from t540_l m
  where m.tipo = 'COMPRAS' and d.localidad_id = m.loc_id and d.numero_autorizacion = m.autorizacion and d.carga_id = m.carga_id
  returning d.localidad_id, d.generado)
insert into public.mig540_resultado select 59, 'org ' || e.org, 'Facturas recibidas que ya estaban, actualizadas (las ya generadas conservan montos y clasificación)', count(*)
from u join public.mig540_emp e on e.loc_id = u.localidad_id group by e.org;

-- Emitidas nuevas (esta tabla no tiene el disparador: la cuenta se liga aquí).
with i as (
  insert into public.carga_sat_ventas_lineas (carga_id, localidad_id, linea, orden_excel_anterior, fecha_emision, fecha_emision_anterior, otras_cargas_anterior, numero_autorizacion, tipo_dte, serie,
    numero, nit_emisor, nombre_emisor, clasificacion_emisor, exportacion, codigo_establecimiento, nombre_establecimiento, id_receptor, nombre_receptor, nit_certificador, nombre_certificador,
    estado, moneda, gran_total, iva, anulada, fecha_anulacion, petroleo, turismo_hospedaje, turismo_pasaje, timbre_prensa, bomberos, tasa_municipal, bebidas_alcohol, tabaco, cemento,
    bebidas_no_alcohol, tarifa_portuaria, clasificacion, cuenta_codigo, cuenta_id, centro_costo_anterior, observaciones)
  select m.carga_id, m.loc_id, m.linea::int, m.orden_excel::int, m.fecha_emision::timestamptz, m.fecha_ant, m.otras, m.autorizacion, m.tipo_dte, m.serie, m.numero, m.nit, m.nombre_emisor,
    m.clas_emisor, m.exportacion, m.cod_estab, m.nombre_estab, m.id_receptor, m.nombre_receptor, m.nit_cert, m.nombre_cert, m.estado, m.moneda, m.gran_total::numeric, m.iva::numeric,
    m.anulada = 'S', m.fecha_anulada::timestamptz, m.petroleo::numeric, m.turismo_hosp::numeric, m.turismo_pasaje::numeric, m.timbre::numeric, m.bomberos::numeric, m.tasa_municipal::numeric,
    m.bebidas_alcohol::numeric, m.tabaco::numeric, m.cemento::numeric, m.bebidas_no_alcohol::numeric, m.tarifa_portuaria::numeric, upper(m.clasificacion), m.cuenta,
    (select x.id from public.cuentas x join public.catalogos_cuentas k on k.id = x.catalogo_id
      where k.localidad_id = m.loc_id and replace(x.codigo, '.', '') = replace(m.cuenta, '.', '') order by k.activo desc, k.version desc limit 1),
    m.centro_costo, m.observaciones
  from t540_l m where m.tipo = 'VENTAS'
  on conflict (localidad_id, numero_autorizacion) do nothing
  returning localidad_id)
insert into public.mig540_resultado select 60, 'org ' || e.org, 'Facturas emitidas nuevas', count(*) from i join public.mig540_emp e on e.loc_id = i.localidad_id group by e.org;

-- Emitidas que ya estaban: se actualizan con el archivo; la cuenta se vuelve a ligar si el archivo la trae.
with u as (
  update public.carga_sat_ventas_lineas d set
    tipo_dte = coalesce(m.tipo_dte, d.tipo_dte), serie = coalesce(m.serie, d.serie), numero = coalesce(m.numero, d.numero),
    nombre_emisor = coalesce(m.nombre_emisor, d.nombre_emisor), clasificacion_emisor = coalesce(m.clas_emisor, d.clasificacion_emisor), exportacion = coalesce(m.exportacion, d.exportacion),
    codigo_establecimiento = coalesce(m.cod_estab, d.codigo_establecimiento), nombre_establecimiento = coalesce(m.nombre_estab, d.nombre_establecimiento),
    id_receptor = coalesce(m.id_receptor, d.id_receptor), nombre_receptor = coalesce(m.nombre_receptor, d.nombre_receptor), nit_certificador = coalesce(m.nit_cert, d.nit_certificador),
    nombre_certificador = coalesce(m.nombre_cert, d.nombre_certificador), estado = coalesce(m.estado, d.estado), moneda = coalesce(m.moneda, d.moneda),
    anulada = coalesce(m.anulada = 'S', d.anulada), fecha_anulacion = coalesce(m.fecha_anulada::timestamptz, d.fecha_anulacion),
    observaciones = coalesce(m.observaciones, d.observaciones), centro_costo_anterior = coalesce(m.centro_costo, d.centro_costo_anterior),
    orden_excel_anterior = coalesce(m.orden_excel::int, d.orden_excel_anterior), otras_cargas_anterior = coalesce(m.otras, d.otras_cargas_anterior),
    fecha_emision_anterior = coalesce(m.fecha_ant, d.fecha_emision_anterior),
    -- Montos: false
    fecha_emision = case when false then d.fecha_emision else coalesce(m.fecha_emision::timestamptz, d.fecha_emision) end,
    nit_emisor = case when false then d.nit_emisor else coalesce(m.nit, d.nit_emisor) end,
    gran_total = case when false then d.gran_total else coalesce(m.gran_total::numeric, d.gran_total) end,
    iva = case when false then d.iva else coalesce(m.iva::numeric, d.iva) end,
    petroleo = case when false then d.petroleo else coalesce(m.petroleo::numeric, d.petroleo) end,
    turismo_hospedaje = case when false then d.turismo_hospedaje else coalesce(m.turismo_hosp::numeric, d.turismo_hospedaje) end,
    turismo_pasaje = case when false then d.turismo_pasaje else coalesce(m.turismo_pasaje::numeric, d.turismo_pasaje) end,
    timbre_prensa = case when false then d.timbre_prensa else coalesce(m.timbre::numeric, d.timbre_prensa) end,
    bomberos = case when false then d.bomberos else coalesce(m.bomberos::numeric, d.bomberos) end,
    tasa_municipal = case when false then d.tasa_municipal else coalesce(m.tasa_municipal::numeric, d.tasa_municipal) end,
    bebidas_alcohol = case when false then d.bebidas_alcohol else coalesce(m.bebidas_alcohol::numeric, d.bebidas_alcohol) end,
    tabaco = case when false then d.tabaco else coalesce(m.tabaco::numeric, d.tabaco) end,
    cemento = case when false then d.cemento else coalesce(m.cemento::numeric, d.cemento) end,
    bebidas_no_alcohol = case when false then d.bebidas_no_alcohol else coalesce(m.bebidas_no_alcohol::numeric, d.bebidas_no_alcohol) end,
    tarifa_portuaria = case when false then d.tarifa_portuaria else coalesce(m.tarifa_portuaria::numeric, d.tarifa_portuaria) end,
    clasificacion = coalesce(upper(m.clasificacion), d.clasificacion),
    cuenta_codigo = coalesce(m.cuenta, d.cuenta_codigo),
    cuenta_id = case when m.cuenta is null then d.cuenta_id else coalesce((select x.id from public.cuentas x join public.catalogos_cuentas k on k.id = x.catalogo_id
      where k.localidad_id = m.loc_id and replace(x.codigo, '.', '') = replace(m.cuenta, '.', '') order by k.activo desc, k.version desc limit 1), d.cuenta_id) end
  from t540_l m
  where m.tipo = 'VENTAS' and d.localidad_id = m.loc_id and d.numero_autorizacion = m.autorizacion and d.carga_id = m.carga_id
  returning d.localidad_id)
insert into public.mig540_resultado select 61, 'org ' || e.org, 'Facturas emitidas que ya estaban, actualizadas', count(*) from u join public.mig540_emp e on e.loc_id = u.localidad_id group by e.org;

-- Facturas que ya estaban en otro archivo (de la misma empresa): no se mueven.
insert into public.mig540_resultado select 62, 'org ' || m.org, 'Facturas ' || case m.tipo when 'COMPRAS' then 'recibidas' else 'emitidas' end || ' que ya estaban en otro archivo (no se mueven)', count(*)
from t540_l m where exists (select 1 from public.carga_sat_lineas d where m.tipo = 'COMPRAS' and d.localidad_id = m.loc_id and d.numero_autorizacion = m.autorizacion and d.carga_id <> m.carga_id)
   or exists (select 1 from public.carga_sat_ventas_lineas d where m.tipo = 'VENTAS' and d.localidad_id = m.loc_id and d.numero_autorizacion = m.autorizacion and d.carga_id <> m.carga_id)
group by m.org, m.tipo;

-- Totales en el sistema después del lote.
insert into public.mig540_resultado select 70, 'org ' || e.org, 'TOTAL archivos SAT de ' || lower(c.tipo_carga) || ' migrados', count(*)
from public.cargas_sat c join public.mig540_emp e on e.loc_id = c.localidad_id where c.archivo_anterior is not null group by e.org, c.tipo_carga;
insert into public.mig540_resultado select 71, 'org ' || e.org, 'TOTAL facturas recibidas en archivos migrados', count(*)
from public.carga_sat_lineas d join public.cargas_sat c on c.id = d.carga_id join public.mig540_emp e on e.loc_id = c.localidad_id where c.archivo_anterior is not null and c.tipo_carga = 'COMPRAS' group by e.org;
insert into public.mig540_resultado select 72, 'org ' || e.org, 'TOTAL facturas emitidas en archivos migrados', count(*)
from public.carga_sat_ventas_lineas d join public.cargas_sat c on c.id = d.carga_id join public.mig540_emp e on e.loc_id = c.localidad_id group by e.org;

