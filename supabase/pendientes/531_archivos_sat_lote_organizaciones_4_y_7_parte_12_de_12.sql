-- Script 531 · parte 12 de 12: archivos y facturas del lote (las tablas mig531_* las llenan las partes 2 a 11). Al final borra las tablas de carga.
-- Si una parte de datos se ejecutó dos veces, las filas repetidas se toman una sola vez.
create temp table t531_emp on commit drop as
  select distinct on (o.codigo::text, l.correlativo::text) o.codigo::text as org, l.correlativo::text as loc, o.id as org_id, l.id as loc_id
  from public.organizaciones o join public.localidades l on l.organizacion_id = o.id where o.codigo::text in ('4', '7') order by o.codigo::text, l.correlativo::text, l.id;

-- ---------- Archivos ----------
create temp table t531_a on commit drop as
  select a.*, e.org_id, e.loc_id,
    (select p.id from public.caja_periodos p join public.cajas_chicas c on c.id = p.caja_id
      where c.localidad_id = e.loc_id and c.codigo::text = a.caja and p.numero::text = a.subcaja limit 1) as periodo_id,
    (select min(x.id) from public.partidas x where x.localidad_id = e.loc_id and x.anio::text = a.pol_anio and x.mes::text = a.pol_mes
       and x.numero::text = a.poliza and x.transaccion_anterior = a.pol_trans::int and x.estado <> 'ANULADA' having count(*) = 1) as partida_id
  from (select distinct * from mig531_archivos) a left join t531_emp e on e.org = a.org and e.loc = a.loc;

create temp table t531_r (n int, organizacion text, que text, cantidad bigint) on commit drop;
insert into t531_r select 0, 'org ' || org, 'Empresas que no existen (omitidas): LOCALIDAD ' || loc, count(*) from t531_a where loc_id is null group by org, loc;

with u as (
  update public.cargas_sat c set
    archivo = coalesce(c.archivo, nullif(a.nombre, '')), caja_periodo_id = coalesce(c.caja_periodo_id, a.periodo_id), partida_id = coalesce(c.partida_id, a.partida_id),
    usuario_anterior = coalesce(c.usuario_anterior, a.usuario), fecha_anterior = coalesce(c.fecha_anterior, a.fecha::timestamp),
    columnas_ad_anterior = coalesce(c.columnas_ad_anterior, a.columnas_ad), facturas_generadas = coalesce(c.facturas_generadas, case a.generadas when 'S' then true when 'N' then false end),
    caja_anterior = coalesce(c.caja_anterior, a.caja::int), subcaja_anterior = coalesce(c.subcaja_anterior, a.subcaja::int),
    preferencia_letra_anterior = coalesce(c.preferencia_letra_anterior, a.preferencia), origen_anterior = coalesce(c.origen_anterior, 'MIGRADO'),
    poliza_anio_anterior = coalesce(c.poliza_anio_anterior, a.pol_anio::int), poliza_mes_anterior = coalesce(c.poliza_mes_anterior, a.pol_mes::int),
    poliza_transaccion_anterior = coalesce(c.poliza_transaccion_anterior, a.pol_trans::int), poliza_numero_anterior = coalesce(c.poliza_numero_anterior, a.poliza::int),
    poliza_usuario_anterior = coalesce(c.poliza_usuario_anterior, a.pol_usuario), poliza_fecha_anterior = coalesce(c.poliza_fecha_anterior, a.pol_fecha::timestamp)
  from t531_a a where a.loc_id is not null and c.localidad_id = a.loc_id and c.tipo_carga = a.tipo and c.archivo_anterior = a.archivo::int
  returning a.org, a.tipo)
insert into t531_r select 1, 'org ' || org, 'Archivos SAT de ' || lower(tipo) || ' que ya estaban (solo se llenó lo vacío)', count(*) from u group by org, tipo;

with i as (
  insert into public.cargas_sat (organizacion_id, localidad_id, archivo, fecha, caja_periodo_id, partida_id, estado, archivo_anterior, tipo_carga, usuario_anterior, fecha_anterior,
    columnas_ad_anterior, facturas_generadas, caja_anterior, subcaja_anterior, preferencia_letra_anterior, origen_anterior, poliza_anio_anterior, poliza_mes_anterior,
    poliza_transaccion_anterior, poliza_numero_anterior, poliza_usuario_anterior, poliza_fecha_anterior)
  select a.org_id, a.loc_id, coalesce(nullif(a.nombre, ''), 'ARCHIVO ' || a.archivo), coalesce(a.fecha::date, current_date), a.periodo_id, a.partida_id,
    case when a.generadas = 'S' or a.partida_id is not null then 'GENERADA' else 'CARGADA' end, a.archivo::int, a.tipo, a.usuario, a.fecha::timestamp,
    a.columnas_ad, case a.generadas when 'S' then true when 'N' then false end, a.caja::int, a.subcaja::int, a.preferencia, 'MIGRADO', a.pol_anio::int, a.pol_mes::int,
    a.pol_trans::int, a.poliza::int, a.pol_usuario, a.pol_fecha::timestamp
  from t531_a a
  where a.loc_id is not null and not exists (select 1 from public.cargas_sat c where c.localidad_id = a.loc_id and c.tipo_carga = a.tipo and c.archivo_anterior = a.archivo::int)
  order by a.loc_id, a.tipo, a.archivo::int
  returning organizacion_id, tipo_carga)
insert into t531_r select 2, 'org ' || e.org, 'Archivos SAT de ' || lower(i.tipo_carga) || ' nuevos', count(*) from i join (select distinct org, org_id from t531_emp) e on e.org_id = i.organizacion_id group by e.org, i.tipo_carga;

insert into t531_r select 3, 'org ' || org, 'Archivos con una subcaja que no existe (queda su número)', count(*) from t531_a where loc_id is not null and caja is not null and periodo_id is null group by org;
insert into t531_r select 4, 'org ' || org, 'Archivos de ventas enlazados a su póliza migrada', count(*) from t531_a where tipo = 'VENTAS' and partida_id is not null group by org;
insert into t531_r select 5, 'org ' || org, 'Archivos de ventas cuya póliza no se encontró (queda su número)', count(*) from t531_a where tipo = 'VENTAS' and poliza is not null and partida_id is null group by org;

-- ---------- Facturas ----------
create temp table t531_l on commit drop as
  select m.*, e.loc_id, c.id as carga_id
  from (select distinct * from mig531_lineas) m
  join t531_emp e on e.org = m.org and e.loc = m.loc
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
  from t531_l where tipo = 'COMPRAS'
  on conflict (localidad_id, numero_autorizacion) do nothing
  returning localidad_id, cuenta_codigo is not null and cuenta_id is null as sin_cuenta, clasificacion is not null and clasificacion_id is null as sin_clas)
insert into t531_r select 6, 'org ' || e.org, 'Facturas recibidas nuevas', count(*) from i join t531_emp e on e.loc_id = i.localidad_id group by e.org
union all select 7, 'org ' || e.org, 'Facturas recibidas nuevas con una cuenta que no está en el catálogo (queda su código)', count(*) filter (where sin_cuenta) from i join t531_emp e on e.loc_id = i.localidad_id group by e.org
union all select 8, 'org ' || e.org, 'Facturas recibidas nuevas con una clasificación que no existe (queda su sigla)', count(*) filter (where sin_clas) from i join t531_emp e on e.loc_id = i.localidad_id group by e.org;

-- Recibidas que ya estaban: solo se llena lo vacío.
with u as (
  update public.carga_sat_lineas d set
    clasificacion = case when d.clasificacion_id is null and d.clasificacion is null then m.clasificacion else d.clasificacion end,
    cuenta_codigo = case when d.cuenta_id is null and d.cuenta_codigo is null then m.cuenta else d.cuenta_codigo end,
    observaciones = coalesce(d.observaciones, m.observaciones), centro_costo_anterior = coalesce(d.centro_costo_anterior, m.centro_costo),
    orden_excel_anterior = coalesce(d.orden_excel_anterior, m.orden_excel::int), otras_cargas_anterior = coalesce(d.otras_cargas_anterior, m.otras),
    fecha_emision_anterior = coalesce(d.fecha_emision_anterior, m.fecha_ant)
  from t531_l m
  where m.tipo = 'COMPRAS' and d.localidad_id = m.loc_id and d.numero_autorizacion = m.autorizacion
    and ((d.clasificacion_id is null and d.clasificacion is null and m.clasificacion is not null) or (d.cuenta_id is null and d.cuenta_codigo is null and m.cuenta is not null)
      or (d.observaciones is null and m.observaciones is not null) or (d.centro_costo_anterior is null and m.centro_costo is not null)
      or (d.orden_excel_anterior is null and m.orden_excel is not null) or (d.otras_cargas_anterior is null and m.otras is not null)
      or (d.fecha_emision_anterior is null and m.fecha_ant is not null))
  returning d.localidad_id)
insert into t531_r select 9, 'org ' || e.org, 'Facturas recibidas que ya estaban, completadas', count(*) from u join t531_emp e on e.loc_id = u.localidad_id group by e.org;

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
  from t531_l m where m.tipo = 'VENTAS'
  on conflict (localidad_id, numero_autorizacion) do nothing
  returning localidad_id)
insert into t531_r select 10, 'org ' || e.org, 'Facturas emitidas nuevas', count(*) from i join t531_emp e on e.loc_id = i.localidad_id group by e.org;

with u as (
  update public.carga_sat_ventas_lineas d set
    cuenta_codigo = coalesce(d.cuenta_codigo, m.cuenta),
    cuenta_id = coalesce(d.cuenta_id, (select x.id from public.cuentas x join public.catalogos_cuentas k on k.id = x.catalogo_id
      where k.localidad_id = m.loc_id and replace(x.codigo, '.', '') = replace(m.cuenta, '.', '') order by k.activo desc, k.version desc limit 1)),
    centro_costo_anterior = coalesce(d.centro_costo_anterior, m.centro_costo), observaciones = coalesce(d.observaciones, m.observaciones),
    fecha_emision_anterior = coalesce(d.fecha_emision_anterior, m.fecha_ant)
  from t531_l m
  where m.tipo = 'VENTAS' and d.localidad_id = m.loc_id and d.numero_autorizacion = m.autorizacion
    and ((d.cuenta_codigo is null and m.cuenta is not null) or (d.centro_costo_anterior is null and m.centro_costo is not null) or (d.observaciones is null and m.observaciones is not null))
  returning d.localidad_id)
insert into t531_r select 11, 'org ' || e.org, 'Facturas emitidas que ya estaban, completadas', count(*) from u join t531_emp e on e.loc_id = u.localidad_id group by e.org;

-- Facturas que ya estaban en otro archivo (de la misma empresa): no se mueven.
insert into t531_r select 12, 'org ' || m.org, 'Facturas ' || case m.tipo when 'COMPRAS' then 'recibidas' else 'emitidas' end || ' que ya estaban en otro archivo (no se mueven)', count(*)
from t531_l m where exists (select 1 from public.carga_sat_lineas d where m.tipo = 'COMPRAS' and d.localidad_id = m.loc_id and d.numero_autorizacion = m.autorizacion and d.carga_id <> m.carga_id)
   or exists (select 1 from public.carga_sat_ventas_lineas d where m.tipo = 'VENTAS' and d.localidad_id = m.loc_id and d.numero_autorizacion = m.autorizacion and d.carga_id <> m.carga_id)
group by m.org, m.tipo;

-- Totales en el sistema después del lote.
insert into t531_r select 20, 'org ' || e.org, 'TOTAL archivos SAT de ' || lower(c.tipo_carga) || ' migrados', count(*)
from public.cargas_sat c join t531_emp e on e.loc_id = c.localidad_id where c.archivo_anterior is not null group by e.org, c.tipo_carga;
insert into t531_r select 21, 'org ' || e.org, 'TOTAL facturas recibidas en archivos migrados', count(*)
from public.carga_sat_lineas d join public.cargas_sat c on c.id = d.carga_id join t531_emp e on e.loc_id = c.localidad_id where c.archivo_anterior is not null and c.tipo_carga = 'COMPRAS' group by e.org;
insert into t531_r select 22, 'org ' || e.org, 'TOTAL facturas emitidas en archivos migrados', count(*)
from public.carga_sat_ventas_lineas d join public.cargas_sat c on c.id = d.carga_id join t531_emp e on e.loc_id = c.localidad_id group by e.org;

-- Sin filas cargadas no se sigue (faltó ejecutar las partes de datos).
do $$ begin
  if (select count(*) from (select distinct * from public.mig531_lineas) x) <> 4830 or (select count(*) from (select distinct * from public.mig531_archivos) x) <> 481 then
    raise exception 'Faltan datos: se esperaban 481 archivos y 4830 facturas en las tablas de carga. Ejecuta de nuevo desde la parte 1.';
  end if;
end $$;
drop table public.mig531_lineas;
drop table public.mig531_archivos;
select n, organizacion, que, cantidad from t531_r where cantidad > 0 or n in (6, 10) order by n, organizacion, que;
