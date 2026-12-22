-- Script 540 · parte 56 de 58: proceso de partidas (sin datos: se sube al repositorio). Ejecutar después de las partes de datos (2 a 53).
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

delete from public.mig540_resultado where n between 40 and 49;
-- Partidas contables (pólizas) del sistema anterior (reglas del script 326). Una partida migrada antes se actualiza; una registrada en el sistema
-- con el mismo número (o número anual) no se toca y se informa.
set lock_timeout = '20s';
drop table if exists t540_p;
create temp table t540_p on commit drop as
  select m.pid::int as pid, m.org, e.org_id, e.loc_id, m.loc, m.anio::int as anio, m.mes::int as mes, m.numero::int as numero, m.anual::int as anual,
         nullif(m.fecha, '')::numeric as fecha, m.descripcion, m.estado, nullif(m.modulo, '')::int as modulo, m.tipo, m.usuario, m.aprobada, nullif(m.fecha_aprob, '')::numeric as fecha_aprob,
         m.usuario_aprob, m.clasif, nullif(m.transaccion, '')::int as transaccion, nullif(m.moneda_int, '')::int as moneda_int, nullif(m.cambio, '')::numeric as cambio, m.documento,
         nullif(m.corr_aux, '')::int as corr_aux, m.siglas, m.clasificacion,
         (select k.id from public.catalogos_cuentas k where k.localidad_id = e.loc_id order by (k.version = 1) desc, k.activo desc, k.version desc limit 1) as cat_id
  from public.mig540_polizas m join public.mig540_emp e on e.org = m.org and e.loc = m.loc;
insert into public.mig540_resultado select 40, 'org ' || org, 'Pólizas de empresas sin catálogo de cuentas (omitidas)', count(*) from t540_p where cat_id is null group by org;
delete from t540_p where cat_id is null;

-- Transacciones contables que usan las pólizas y no existen en la empresa (nombre: la descripción de su primera póliza).
with i as (
  insert into public.transacciones_contables (organizacion_id, localidad_id, numero, descripcion, estado, aplica_poliza)
  select distinct on (t.loc_id, t.transaccion) t.org_id, t.loc_id, t.transaccion, left(t.descripcion, 200), 'ACTIVO', true
  from t540_p t where t.transaccion is not null
    and not exists (select 1 from public.transacciones_contables c where c.localidad_id = t.loc_id and c.numero = t.transaccion)
  order by t.loc_id, t.transaccion, t.fecha
  returning organizacion_id)
insert into public.mig540_resultado select 41, 'org ' || o.codigo, 'Transacciones contables creadas para las pólizas', count(*) from i join public.organizaciones o on o.id = i.organizacion_id group by o.codigo;

alter table t540_p add column ex_id bigint, add column ex_origen text, add column choque boolean not null default false, add column tp_id bigint, add column tr_id bigint,
  add column f timestamptz, add column fa timestamptz;
update t540_p t set ex_id = e.id, ex_origen = e.origen_anterior from public.partidas e where e.localidad_id = t.loc_id and e.anio = t.anio and e.mes = t.mes and e.numero = t.numero;
update t540_p t set tp_id = coalesce((select tp.id from public.tipos_partida tp where tp.siglas = t.siglas), (select tp.id from public.tipos_partida tp where tp.siglas = 'PD')),
  tr_id = (select c.id from public.transacciones_contables c where c.localidad_id = t.loc_id and c.numero = t.transaccion),
  f = (timestamp '1899-12-30' + make_interval(secs => round(t.fecha * 86400))) at time zone 'America/Guatemala',
  fa = (timestamp '1899-12-30' + make_interval(secs => round(t.fecha_aprob * 86400))) at time zone 'America/Guatemala';
update t540_p p set choque = true
where (p.ex_id is not null and p.ex_origen is distinct from 'MIGRADO')
   or exists (select 1 from public.partidas e where e.localidad_id = p.loc_id and e.anio = p.anio and e.numero_anual = p.anual and e.id is distinct from p.ex_id);
insert into public.mig540_resultado select 42, 'org ' || org, 'Pólizas con el número de una partida registrada en el sistema (no se cambiaron): '
  || string_agg(format('%s-%s-%s', anio, lpad(mes::text, 2, '0'), numero), ', ' order by anio, mes, numero), count(*) from t540_p where choque group by org;

alter table public.partidas disable trigger partidas_preparar;
alter table public.partidas disable trigger partidas_mes_cerrado;
alter table public.partida_lineas disable trigger partida_lineas_preparar;
alter table public.partida_lineas disable trigger partida_lineas_mes_cerrado;
alter table public.partida_lineas disable trigger partida_lineas_totalizar;

with u as (
  update public.partidas p set catalogo_id = t.cat_id, numero_anual = t.anual, fecha = coalesce(t.f, make_date(t.anio, t.mes, 1)::timestamptz), usuario = upper(t.usuario),
    tipo_partida_id = t.tp_id, descripcion = t.descripcion, origen = case when t.tipo = 'A' then 'AUTOMÁTICA' else 'MANUAL' end,
    estado = case when upper(t.estado) = 'V' then 'VIGENTE' else 'ANULADA' end, clasificacion = t.clasificacion,
    aprobada = upper(t.aprobada) = 'S', aprobada_por = case when upper(t.aprobada) = 'S' then upper(coalesce(t.usuario_aprob, t.usuario)) end,
    aprobada_en = case when upper(t.aprobada) = 'S' then coalesce(t.fa, t.f) end,
    origen_anterior = 'MIGRADO', estado_anterior = t.estado, modulo_anterior = t.modulo, tipo_anterior = t.tipo, aprobada_anterior = t.aprobada,
    clasificacion_anterior = t.clasif, transaccion_anterior = t.transaccion, transaccion_id = t.tr_id, moneda_integracion = t.moneda_int,
    valor_cambio_anterior = t.cambio, documento_anterior = t.documento, correlativo_auxiliar_anterior = t.corr_aux
  from t540_p t where p.id = t.ex_id and not t.choque
  returning p.organizacion_id)
insert into public.mig540_resultado select 43, 'org ' || o.codigo, 'Pólizas que ya estaban migradas (actualizadas)', count(*) from u join public.organizaciones o on o.id = u.organizacion_id group by o.codigo;

with ins as (
  insert into public.partidas (organizacion_id, localidad_id, catalogo_id, anio, mes, numero, numero_anual, fecha, usuario, tipo_partida_id, descripcion, moneda_id,
    tipo_cambio, origen, estado, aprobada, aprobada_por, aprobada_en, definitiva, clasificacion, origen_anterior, estado_anterior, modulo_anterior, tipo_anterior,
    aprobada_anterior, clasificacion_anterior, transaccion_anterior, transaccion_id, moneda_integracion, valor_cambio_anterior, documento_anterior, correlativo_auxiliar_anterior)
  select t.org_id, t.loc_id, t.cat_id, t.anio, t.mes, t.numero, t.anual, coalesce(t.f, make_date(t.anio, t.mes, 1)::timestamptz), upper(t.usuario), t.tp_id, t.descripcion,
    (select id from public.monedas where iso = 'GTQ'), 1, case when t.tipo = 'A' then 'AUTOMÁTICA' else 'MANUAL' end, case when upper(t.estado) = 'V' then 'VIGENTE' else 'ANULADA' end,
    upper(t.aprobada) = 'S', case when upper(t.aprobada) = 'S' then upper(coalesce(t.usuario_aprob, t.usuario)) end,
    case when upper(t.aprobada) = 'S' then coalesce(t.fa, t.f) end, false, t.clasificacion, 'MIGRADO', t.estado, t.modulo, t.tipo, t.aprobada, t.clasif,
    t.transaccion, t.tr_id, t.moneda_int, t.cambio, t.documento, t.corr_aux
  from t540_p t where t.ex_id is null and not t.choque
  returning id, organizacion_id, localidad_id, anio, mes, numero),
u as (update t540_p t set ex_id = ins.id from ins where t.loc_id = ins.localidad_id and t.anio = ins.anio and t.mes = ins.mes and t.numero = ins.numero returning ins.organizacion_id)
insert into public.mig540_resultado select 44, 'org ' || o.codigo, 'Pólizas nuevas', count(*) from u join public.organizaciones o on o.id = u.organizacion_id group by o.codigo;

-- Detalle: los negativos pasan al otro lado y débito y crédito en la misma línea se compensan (queda la diferencia).
drop table if exists t540_pl;
create temp table t540_pl on commit drop as
  select t.org, t.ex_id as partida_id, l.linea::int as linea, l.codigo, nullif(l.debito, '')::numeric as debito, nullif(l.credito, '')::numeric as credito,
         nullif(l.debito_mi, '')::numeric as debito_mi, nullif(l.credito_mi, '')::numeric as credito_mi, nullif(l.fecha_cierre, '')::int as fecha_cierre, l.clasif,
         nullif(l.cambio, '')::numeric as cambio, (select c.id from public.cuentas c where c.catalogo_id = t.cat_id and c.codigo = l.codigo) as cuenta_id
  from public.mig540_polizas_lineas l join t540_p t on t.pid = l.pid::int and not t.choque;
alter table t540_pl add column dd numeric, add column hh numeric;
update t540_pl set dd = greatest(coalesce(debito, 0), 0) + greatest(-coalesce(credito, 0), 0), hh = greatest(coalesce(credito, 0), 0) + greatest(-coalesce(debito, 0), 0);
-- Líneas migradas antes que ya no vienen en el archivo (o que ahora quedan en cero): se quitan para que la póliza quede igual al sistema anterior.
with b as (
  delete from public.partida_lineas l where l.origen_anterior = 'MIGRADO' and l.partida_id in (select ex_id from t540_p where not choque and ex_id is not null)
    and not exists (select 1 from t540_pl p where p.partida_id = l.partida_id and p.linea = l.linea and p.cuenta_id is not null and round(p.dd - p.hh, 2) <> 0)
  returning l.partida_id)
insert into public.mig540_resultado select 47, 'org ' || o.codigo, 'Líneas de pólizas migradas que ya no vienen en el archivo (quitadas)', count(*)
from b join public.partidas p on p.id = b.partida_id join public.organizaciones o on o.id = p.organizacion_id group by o.codigo;
with x as (
  insert into public.partida_lineas (partida_id, linea, cuenta_id, debe, haber, debe_mi, haber_mi, cuenta_codigo_anterior, debito_anterior, credito_anterior,
    origen_anterior, fecha_cierre_anterior, clasificacion_anterior, valor_cambio_anterior)
  select partida_id, linea, cuenta_id, round(greatest(dd - hh, 0), 2), round(greatest(hh - dd, 0), 2), debito_mi, credito_mi, codigo, debito, credito,
    'MIGRADO', date '1899-12-30' + fecha_cierre, clasif, cambio
  from t540_pl where cuenta_id is not null and round(dd - hh, 2) <> 0
  on conflict (partida_id, linea) do update set cuenta_id = excluded.cuenta_id, debe = excluded.debe, haber = excluded.haber, debe_mi = excluded.debe_mi,
    haber_mi = excluded.haber_mi, cuenta_codigo_anterior = excluded.cuenta_codigo_anterior, debito_anterior = excluded.debito_anterior,
    credito_anterior = excluded.credito_anterior, origen_anterior = 'MIGRADO', fecha_cierre_anterior = excluded.fecha_cierre_anterior,
    clasificacion_anterior = excluded.clasificacion_anterior, valor_cambio_anterior = excluded.valor_cambio_anterior
  returning partida_id)
insert into public.mig540_resultado select 45, 'org ' || o.codigo, 'Líneas de pólizas cargadas', count(*)
from x join public.partidas p on p.id = x.partida_id join public.organizaciones o on o.id = p.organizacion_id group by o.codigo;
insert into public.mig540_resultado
select 46, 'org ' || org, 'Líneas de pólizas en cero (omitidas)', count(*) from t540_pl where round(dd - hh, 2) = 0 group by org
union all select 46, 'org ' || org, 'Líneas de pólizas con una cuenta que no está en el catálogo (omitidas): ' || string_agg(distinct codigo, ', '), count(*)
  from t540_pl where cuenta_id is null and round(dd - hh, 2) <> 0 group by org;

update public.partidas p set total_debe = coalesce(s.d, 0), total_haber = coalesce(s.h, 0)
from t540_p t left join (select partida_id, sum(debe) d, sum(haber) h from public.partida_lineas
                         where partida_id in (select ex_id from t540_p where not choque) group by partida_id) s on s.partida_id = t.ex_id
where p.id = t.ex_id and not t.choque;

alter table public.partidas enable trigger partidas_preparar;
alter table public.partidas enable trigger partidas_mes_cerrado;
alter table public.partida_lineas enable trigger partida_lineas_preparar;
alter table public.partida_lineas enable trigger partida_lineas_mes_cerrado;
alter table public.partida_lineas enable trigger partida_lineas_totalizar;
