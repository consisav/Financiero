-- Script 540 · parte 54 de 58: proceso de compras (sin datos: se sube al repositorio). Ejecutar después de las partes de datos (2 a 53).
-- Se puede ejecutar de nuevo: lo que ya existe se actualiza.
set lock_timeout = '20s';

-- Columnas de los scripts 326, 328, 329, 330 y 531 (ya existen; por si falta alguna).
alter table public.localidades add column if not exists localidad_anterior text;
alter table public.compras add column if not exists origen_anterior text;
alter table public.compras add column if not exists compra_anterior integer;
alter table public.compras add column if not exists sucursal_anterior text;
alter table public.compras add column if not exists archivo_anterior integer;
alter table public.compras add column if not exists migrada_sat boolean;
alter table public.compras add column if not exists revisada_anterior text;
alter table public.compras add column if not exists tipo_documento_anterior text;
alter table public.compras add column if not exists tipo_docto_anterior integer;
alter table public.compras add column if not exists clasificacion_anterior integer;
alter table public.compras add column if not exists moneda_integracion integer;
alter table public.compras add column if not exists fecha_presentacion_anterior date;
alter table public.compras add column if not exists transaccion_tipo_anterior text;
alter table public.compras add column if not exists forma_pago_anterior text;
alter table public.compras add column if not exists galones_super_anterior numeric;
alter table public.compras add column if not exists galones_regular_anterior numeric;
alter table public.compras add column if not exists galones_diesel_anterior numeric;
alter table public.compras add column if not exists modulo_factura integer;
alter table public.compras add column if not exists usuario_modifica_anterior text;
alter table public.compras add column if not exists fecha_modifica_anterior date;
alter table public.compras add column if not exists tipo_compra_anterior text;
alter table public.compras add column if not exists poliza_anio integer;
alter table public.compras add column if not exists poliza_mes integer;
alter table public.compras add column if not exists poliza_numero integer;
alter table public.compras add column if not exists pct_iva numeric;
alter table public.compras add column if not exists valor_cambio_anterior numeric;
alter table public.compras add column if not exists documento_anterior text;
alter table public.compras add column if not exists proveedor_anterior integer;
alter table public.compras add column if not exists transaccion_anterior integer;
alter table public.compras add column if not exists fecha_ingreso_anterior timestamp;
alter table public.compras add column if not exists usuario_anula_anterior text;
alter table public.compras add column if not exists fecha_anula_anterior timestamp;
alter table public.compras add column if not exists exento_anterior numeric;
alter table public.compras add column if not exists fecha_documento_anterior text;
alter table public.compras add column if not exists cuenta_contable_anterior text;
create unique index if not exists compras_origen_anterior_uk on public.compras (localidad_id, origen_anterior, compra_anterior) where origen_anterior is not null;
alter table public.proveedores add column if not exists codigo_sistema_anterior text;
alter table public.proveedores add column if not exists nit_anterior text;
alter table public.proveedores add column if not exists fax text;
alter table public.proveedores add column if not exists origen text;
alter table public.proveedores add column if not exists mostrar boolean;
alter table public.proveedores add column if not exists banco_anterior integer;
alter table public.proveedores add column if not exists tipo_anterior integer;
alter table public.proveedores add column if not exists proveedor_anterior integer;
alter table public.proveedores add column if not exists origen_anterior text;
alter table public.proveedores add column if not exists fecha_respaldo_anterior timestamp;
alter table public.compra_lineas add column if not exists cuenta_codigo_anterior text;
alter table public.compra_lineas add column if not exists debe_anterior numeric(18, 2);
alter table public.compra_lineas add column if not exists haber_anterior numeric(18, 2);
alter table public.compra_lineas add column if not exists reconstruida boolean not null default false;
alter table public.partidas add column if not exists origen_anterior text;
alter table public.partidas add column if not exists estado_anterior text;
alter table public.partidas add column if not exists modulo_anterior integer;
alter table public.partidas add column if not exists tipo_anterior text;
alter table public.partidas add column if not exists aprobada_anterior text;
alter table public.partidas add column if not exists clasificacion_anterior text;
alter table public.partidas add column if not exists transaccion_anterior integer;
alter table public.partidas add column if not exists transaccion_id bigint references public.transacciones_contables (id) on delete set null;
alter table public.partidas add column if not exists moneda_integracion integer;
alter table public.partidas add column if not exists valor_cambio_anterior numeric(18, 6);
alter table public.partidas add column if not exists numero_anual_anterior integer;
alter table public.partidas add column if not exists documento_anterior text;
alter table public.partidas add column if not exists correlativo_auxiliar_anterior integer;
alter table public.partida_lineas add column if not exists debe_mi numeric(18, 2);
alter table public.partida_lineas add column if not exists haber_mi numeric(18, 2);
alter table public.partida_lineas add column if not exists cuenta_codigo_anterior text;
alter table public.partida_lineas add column if not exists debito_anterior numeric(18, 2);
alter table public.partida_lineas add column if not exists credito_anterior numeric(18, 2);
alter table public.partida_lineas add column if not exists origen_anterior text;
alter table public.partida_lineas add column if not exists fecha_cierre_anterior date;
alter table public.partida_lineas add column if not exists clasificacion_anterior text;
alter table public.partida_lineas add column if not exists valor_cambio_anterior numeric(18, 6);
alter table public.cargas_sat add column if not exists archivo_anterior integer;
alter table public.cargas_sat add column if not exists usuario_anterior text;
alter table public.cargas_sat add column if not exists fecha_anterior timestamp;
alter table public.cargas_sat add column if not exists columnas_ad_anterior text;
alter table public.cargas_sat add column if not exists origen_anterior text;
alter table public.cargas_sat add column if not exists tipo_carga text not null default 'COMPRAS';
alter table public.cargas_sat add column if not exists facturas_generadas boolean;
alter table public.cargas_sat add column if not exists caja_anterior integer;
alter table public.cargas_sat add column if not exists subcaja_anterior integer;
alter table public.cargas_sat add column if not exists preferencia_letra_anterior text;
alter table public.cargas_sat add column if not exists sucursal_anterior text;
alter table public.carga_sat_lineas add column if not exists centro_costo_anterior text;
alter table public.carga_sat_lineas add column if not exists orden_excel_anterior integer;
alter table public.carga_sat_ventas_lineas add column if not exists orden_excel_anterior integer;
alter table public.cargas_sat add column if not exists poliza_anio_anterior integer;
alter table public.cargas_sat add column if not exists poliza_mes_anterior integer;
alter table public.cargas_sat add column if not exists poliza_transaccion_anterior integer;
alter table public.cargas_sat add column if not exists poliza_numero_anterior integer;
alter table public.cargas_sat add column if not exists poliza_usuario_anterior text;
alter table public.cargas_sat add column if not exists poliza_fecha_anterior timestamp;
alter table public.carga_sat_lineas add column if not exists fecha_emision_anterior text;
alter table public.carga_sat_lineas add column if not exists otras_cargas_anterior text;
alter table public.carga_sat_ventas_lineas add column if not exists centro_costo_anterior text;
alter table public.carga_sat_ventas_lineas add column if not exists fecha_emision_anterior text;
alter table public.carga_sat_ventas_lineas add column if not exists otras_cargas_anterior text;
create unique index if not exists cargas_sat_archivo_anterior_tipo on public.cargas_sat (localidad_id, tipo_carga, archivo_anterior) where archivo_anterior is not null;
alter table public.ventas_libro_documentos_anteriores add column if not exists iva numeric(18, 2);

-- Tablas de carga (texto): cada fila con su número; volver a ejecutar una parte actualiza sus filas. La última parte las borra.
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

delete from public.mig540_resultado where n between 0 and 29;
-- Proveedores, compras y detalle contable de compras (reglas del script 328, solo agrega o completa).
set lock_timeout = '20s';
do $$
declare t text; n bigint; e bigint;
begin
  for t, e in select * from (values ('mig540_proveedores', 38), ('mig540_compras', 7340), ('mig540_detalle', 15614), ('mig540_ventas', 535), ('mig540_ventas_docs', 530), ('mig540_polizas', 22), ('mig540_polizas_lineas', 72), ('mig540_archivos', 101), ('mig540_sat_lineas', 15328)) as x(t, e) loop
    execute format('select count(*) from public.%I', t) into n;
    if n <> e then raise exception 'Faltan datos en %: hay % filas y se esperaban %. Ejecuta las partes de datos que falten (cada parte se puede ejecutar de nuevo sin duplicar).', t, n, e; end if;
  end loop;
end;
$$;

-- Empresas del lote que no existen (se omiten sus registros).
insert into public.mig540_resultado
select 0, 'org ' || x.org, 'Empresa que no existe (LOCALIDAD ' || x.loc || ' del sistema anterior): registros omitidos', count(*)
from (select org, loc from public.mig540_compras union all select org, loc from public.mig540_ventas union all select org, loc from public.mig540_polizas
      union all select org, loc from public.mig540_archivos) x
where not exists (select 1 from public.mig540_emp e where e.org = x.org and e.loc = x.loc)
group by x.org, x.loc;

-- ---------- Proveedores: lista de Consisav y los que usan las compras de cada empresa ----------
insert into public.proveedores_anteriores (sistema, codigo, nombre, nit, telefonos, contacto, direccion, fax, descripcion_general, tipo_proveedor, origen, critico, nombre_comercial,
  efectuar_retencion, nombre_emision, cuenta_bancaria, banco, estado, codigo_sistema_anterior, pendiente_revisar, mostrar, dias_credito, fecha_respaldo)
select 'CONSISAV', proveedor::int, nullif(trim(nombre), ''), nullif(trim(nit), ''), nullif(trim(telefonos), ''), nullif(trim(contacto), ''), nullif(trim(direccion), ''),
  nullif(trim(fax), ''), nullif(trim(descripcion_general), ''), nullif(trim(tipo_proveedor), '')::int, nullif(trim(origen), ''), nullif(trim(critico), '') = 'S',
  nullif(trim(nombre_comercial), ''), nullif(trim(efectuar_retencion), '') = 'S', nullif(trim(nombre_emision), ''), nullif(trim(cuenta_bancaria), ''), nullif(trim(banco), '')::int,
  nullif(trim(estado), ''), nullif(trim(cod_anterior), ''), nullif(trim(pendiente_revisar), '') = 'S', nullif(trim(mostrar), '') = 'S', nullif(trim(dias_credito), '')::int,
  nullif(trim(fecha_bk), '')::timestamp
from public.mig540_proveedores
on conflict (sistema, codigo) do update set nombre = excluded.nombre, nit = excluded.nit, telefonos = excluded.telefonos, contacto = excluded.contacto, direccion = excluded.direccion,
  fax = excluded.fax, descripcion_general = excluded.descripcion_general, tipo_proveedor = excluded.tipo_proveedor, origen = excluded.origen, critico = excluded.critico,
  nombre_comercial = excluded.nombre_comercial, efectuar_retencion = excluded.efectuar_retencion, nombre_emision = excluded.nombre_emision, cuenta_bancaria = excluded.cuenta_bancaria,
  banco = excluded.banco, estado = excluded.estado, codigo_sistema_anterior = excluded.codigo_sistema_anterior, pendiente_revisar = excluded.pendiente_revisar,
  mostrar = excluded.mostrar, dias_credito = excluded.dias_credito, fecha_respaldo = excluded.fecha_respaldo;

drop table if exists t540_pv;
create temp table t540_pv on commit drop as
  select e.org, u.codigo, e.loc_id, e.org_id, a.nombre, a.nit, a.telefonos, a.contacto, a.direccion, a.fax, a.descripcion_general, a.tipo_proveedor, a.origen, a.critico,
         a.nombre_comercial, a.efectuar_retencion, a.nombre_emision, a.cuenta_bancaria, a.banco, a.estado, a.codigo_sistema_anterior, a.pendiente_revisar, a.mostrar,
         a.dias_credito, a.fecha_respaldo,
         case when a.nit ~ '^([0-9]{1,12}-?[0-9K]|CF|C/F)$' and regexp_replace(a.nit, '[^1-9K]', '', 'g') <> '' then a.nit end as nit_ok
  from (select distinct org, loc, proveedor::int as codigo from public.mig540_compras) u
  join public.mig540_emp e on e.org = u.org and e.loc = u.loc
  left join public.proveedores_anteriores a on a.sistema = 'CONSISAV' and a.codigo = u.codigo
  where not exists (select 1 from public.proveedores p where p.localidad_id = e.loc_id and p.codigo = u.codigo);
-- NIT repetido en la misma empresa (en el lote o con otro proveedor ya registrado): queda vacío y el del archivo en nit_anterior.
update t540_pv t set nit_ok = null from (
  select loc_id, codigo, row_number() over (partition by loc_id, nit_ok order by codigo) as rn from t540_pv where nit_ok is not null and nit_ok not in ('CF', 'C/F')) d
where d.loc_id = t.loc_id and d.codigo = t.codigo and d.rn > 1;
update t540_pv t set nit_ok = null
where t.nit_ok is not null and t.nit_ok not in ('CF', 'C/F') and exists (select 1 from public.proveedores p where p.localidad_id = t.loc_id and p.nit = t.nit_ok);
with i as (
  insert into public.proveedores (organizacion_id, localidad_id, codigo, nit, nit_anterior, nombre_comercial, nombre_fiscal, nombre_emision, direccion, telefonos, contacto, fax,
    concepto_gastos, servicio_critico, pendiente_revisar, tipo_proveedor_id, tipo_anterior, estado, dias_credito, efectuar_retencion, banco_id, banco_anterior, cuenta_bancaria,
    origen, mostrar, codigo_sistema_anterior, fecha_respaldo_anterior, proveedor_anterior, origen_anterior)
  select t.org_id, t.loc_id, t.codigo, t.nit_ok, t.nit,
    case when t.codigo = 999999 then 'SIN PROVEEDOR ASIGNADO' else coalesce(t.nombre_comercial, t.nombre, 'PROVEEDOR ' || t.codigo) end, t.nombre, t.nombre_emision, t.direccion, t.telefonos,
    t.contacto, t.fax, coalesce(t.descripcion_general, 'POR DEFINIR'), coalesce(t.critico, false), coalesce(t.pendiente_revisar, t.nombre is null),
    (select e.registro_id from public.equivalencias_anteriores e where e.sistema = 'CONSISAV' and e.catalogo = 'tipos_proveedor' and e.codigo_anterior = t.tipo_proveedor),
    t.tipo_proveedor, case t.estado when 'I' then 'INACTIVO' when 'B' then 'BLOQUEADO' else 'ACTIVO' end, coalesce(t.dias_credito, 0), coalesce(t.efectuar_retencion, false),
    (select b.id from public.bancos b where b.localidad_id = t.loc_id and b.codigo = t.banco), t.banco, t.cuenta_bancaria, t.origen, t.mostrar, t.codigo_sistema_anterior,
    t.fecha_respaldo, t.codigo, 'MIGRADO'
  from t540_pv t
  returning organizacion_id, nit_anterior is not null and nit is null as sin_nit)
insert into public.mig540_resultado
select 1, 'org ' || o.codigo, 'Proveedores nuevos en sus empresas', count(*) from i join public.organizaciones o on o.id = i.organizacion_id group by o.codigo
union all
select 1, 'org ' || o.codigo, 'Proveedores nuevos con NIT inválido o repetido (queda en nit_anterior)', count(*) filter (where sin_nit) from i join public.organizaciones o on o.id = i.organizacion_id group by o.codigo;

-- Proveedores que ya existen en la empresa: los migrados toman los datos del archivo; los registrados en el sistema solo completan lo vacío.
-- El NIT solo cambia si el del archivo es válido y ningún otro proveedor de la empresa lo usa.
with a as (
  select distinct on (p.id) p.id, p.origen_anterior = 'MIGRADO' as migrado, x.*,
    case when x.nit ~ '^([0-9]{1,12}-?[0-9K]|CF|C/F)$' and regexp_replace(x.nit, '[^1-9K]', '', 'g') <> ''
          and (x.nit in ('CF', 'C/F') or not exists (select 1 from public.proveedores o where o.localidad_id = p.localidad_id and o.nit = x.nit and o.id <> p.id)) then x.nit end as nit_ok
  from (select distinct org, loc, proveedor::int as codigo from public.mig540_compras) u
  join public.mig540_emp e on e.org = u.org and e.loc = u.loc
  join public.proveedores p on p.localidad_id = e.loc_id and p.codigo = u.codigo
  join public.proveedores_anteriores x on x.sistema = 'CONSISAV' and x.codigo = u.codigo
  order by p.id),
u as (
  update public.proveedores p set
    nombre_fiscal = case when a.migrado then coalesce(a.nombre, p.nombre_fiscal) else coalesce(p.nombre_fiscal, a.nombre) end,
    nombre_emision = case when a.migrado then coalesce(a.nombre_emision, p.nombre_emision) else coalesce(p.nombre_emision, a.nombre_emision) end,
    direccion = case when a.migrado then coalesce(a.direccion, p.direccion) else coalesce(p.direccion, a.direccion) end,
    telefonos = case when a.migrado then coalesce(a.telefonos, p.telefonos) else coalesce(p.telefonos, a.telefonos) end,
    contacto = case when a.migrado then coalesce(a.contacto, p.contacto) else coalesce(p.contacto, a.contacto) end,
    fax = case when a.migrado then coalesce(a.fax, p.fax) else coalesce(p.fax, a.fax) end,
    nit = case when a.migrado then coalesce(a.nit_ok, p.nit) else coalesce(p.nit, a.nit_ok) end,
    nit_anterior = coalesce(a.nit, p.nit_anterior),
    dias_credito = case when a.migrado then coalesce(a.dias_credito, p.dias_credito) else p.dias_credito end,
    efectuar_retencion = case when a.migrado then coalesce(a.efectuar_retencion, p.efectuar_retencion) else p.efectuar_retencion end,
    estado = case when a.migrado then case a.estado when 'I' then 'INACTIVO' when 'B' then 'BLOQUEADO' else 'ACTIVO' end else p.estado end,
    cuenta_bancaria = coalesce(p.cuenta_bancaria, a.cuenta_bancaria), banco_anterior = coalesce(a.banco, p.banco_anterior),
    codigo_sistema_anterior = coalesce(a.codigo_sistema_anterior, p.codigo_sistema_anterior), fecha_respaldo_anterior = coalesce(a.fecha_respaldo, p.fecha_respaldo_anterior),
    proveedor_anterior = coalesce(p.proveedor_anterior, a.codigo)
  from a where p.id = a.id
  returning p.organizacion_id, a.migrado)
insert into public.mig540_resultado
select 1, 'org ' || o.codigo, 'Proveedores que ya existían (los migrados se actualizaron; los del sistema solo completaron lo vacío)', count(*)
from u join public.organizaciones o on o.id = u.organizacion_id group by o.codigo;

-- ---------- Compras ----------
-- Carga de datos históricos: los períodos fiscales cerrados no la bloquean.
select set_config('fin.migracion', 'si', true);
drop table if exists t540_c;
create temp table t540_c on commit drop as
  select e.org, e.org_id, e.loc_id, m.compra::int as compra, upper(trim(m.documento)) as documento, nullif(trim(m.documento_ant), '') as documento_ant,
         nullif(trim(m.fecha_doc), '')::date as fecha_doc, nullif(trim(m.fecha_doc_ant), '') as fecha_doc_ant, m.proveedor::int as proveedor, m.valor::numeric as valor,
         nullif(trim(m.descripcion), '') as descripcion, nullif(nullif(trim(m.tipo_trx), ''), '0')::int as tipo_trx, nullif(trim(m.usuario), '') as usuario,
         nullif(trim(m.fecha_ingreso), '')::timestamp as fecha_ingreso, trim(m.estado) as estado, nullif(trim(m.usuario_anula), '') as usuario_anula,
         nullif(trim(m.fecha_anula), '')::timestamp as fecha_anula, nullif(trim(m.moneda_int), '')::int as moneda_int, nullif(trim(m.valor_cambio), '')::numeric as valor_cambio,
         nullif(trim(m.fecha_modifica), '')::date as fecha_modifica, nullif(trim(m.anio), '')::int as anio, nullif(trim(m.mes), '')::int as mes, nullif(trim(m.poliza), '')::int as poliza,
         nullif(trim(m.clasif), '')::int as clasif, nullif(trim(m.pct_iva), '')::numeric as pct_iva, nullif(trim(m.usuario_modifica), '') as usuario_modifica,
         coalesce(nullif(upper(trim(m.serie)), ''), null) as serie, nullif(trim(m.sucursal), '') as sucursal, nullif(upper(trim(m.nit)), '') as nit, nullif(trim(m.tipo_docto), '')::int as tipo_docto,
         coalesce(nullif(trim(m.gal_super), '')::numeric, 0) as gs, coalesce(nullif(trim(m.gal_regular), '')::numeric, 0) as gr, coalesce(nullif(trim(m.gal_diesel), '')::numeric, 0) as gd,
         coalesce(nullif(trim(m.exento), '')::numeric, 0) as exento_ant, nullif(trim(m.fecha_pres), '')::date as fecha_pres, nullif(trim(m.archivo), '')::int as archivo,
         nullif(trim(m.migrada_sat), '') = 'S' as migrada_sat, nullif(trim(m.cuenta_con), '') as cuenta_con,
         td.registro_id as td_id, cl.registro_id as cl_id, coalesce(t.es_recibo, false) as recibo,
         g.idp_super, g.idp_regular, g.idp_diesel,
         (select c.id from public.compras c where c.localidad_id = e.loc_id and c.origen_anterior = 'VARIAS' and c.compra_anterior = m.compra::int) as ex_id
  from public.mig540_compras m
  join public.mig540_emp e on e.org = m.org and e.loc = m.loc
  left join public.equivalencias_anteriores td on td.sistema = 'CONSISAV' and td.catalogo = 'tipos_documento_compra' and td.codigo_anterior = nullif(trim(m.tipo_docto), '')::int
  left join public.tipos_documento_compra t on t.id = td.registro_id
  left join public.equivalencias_anteriores cl on cl.sistema = 'CONSISAV' and cl.catalogo = 'clasificaciones_compra' and cl.codigo_anterior = nullif(trim(m.clasif), '')::int
  left join lateral (select x.idp_super, x.idp_regular, x.idp_diesel from public.parametros_generales x where x.localidad_id = e.loc_id order by x.id limit 1) g on true;

-- Compras con valor cero o negativo: a la tabla de referencia (como en el script 328).
with i as (
  insert into public.compras_anteriores_sin_valor (organizacion_id, localidad_id, compra, documento, serie, fecha_documento, fecha_documento_anterior, proveedor_codigo, proveedor_id, nit,
    valor_total, exento, tipo_docto_anterior, tipo_documento_id, clasificacion_anterior, clasificacion_id, estado, descripcion, usuario, fecha_ingreso, transaccion_anterior,
    moneda_integracion, valor_cambio, poliza_anio, poliza_mes, poliza_numero, pct_iva, sucursal, archivo, migrada_sat, fecha_presentacion, cuenta_contable_anterior,
    galones_super, galones_regular, galones_diesel, usuario_anula, fecha_anula, usuario_modifica, fecha_modifica)
  select c.org_id, c.loc_id, c.compra, c.documento, c.serie, c.fecha_doc, c.fecha_doc_ant, c.proveedor, (select p.id from public.proveedores p where p.localidad_id = c.loc_id and p.codigo = c.proveedor),
    c.nit, c.valor, c.exento_ant, c.tipo_docto, c.td_id, c.clasif, c.cl_id, c.estado, c.descripcion, c.usuario, c.fecha_ingreso, c.tipo_trx, c.moneda_int, c.valor_cambio, c.anio, c.mes,
    c.poliza, c.pct_iva, c.sucursal, c.archivo, c.migrada_sat, c.fecha_pres, c.cuenta_con, c.gs, c.gr, c.gd, c.usuario_anula, c.fecha_anula, c.usuario_modifica, c.fecha_modifica
  from t540_c c where not (c.valor > 0) and c.ex_id is null
  on conflict (localidad_id, compra) do update set documento = excluded.documento, serie = excluded.serie, fecha_documento = excluded.fecha_documento,
    fecha_documento_anterior = excluded.fecha_documento_anterior, proveedor_codigo = excluded.proveedor_codigo, proveedor_id = excluded.proveedor_id, nit = excluded.nit,
    valor_total = excluded.valor_total, exento = excluded.exento, tipo_docto_anterior = excluded.tipo_docto_anterior, tipo_documento_id = excluded.tipo_documento_id,
    clasificacion_anterior = excluded.clasificacion_anterior, clasificacion_id = excluded.clasificacion_id, estado = excluded.estado, descripcion = excluded.descripcion,
    usuario = excluded.usuario, fecha_ingreso = excluded.fecha_ingreso, transaccion_anterior = excluded.transaccion_anterior, moneda_integracion = excluded.moneda_integracion,
    valor_cambio = excluded.valor_cambio, poliza_anio = excluded.poliza_anio, poliza_mes = excluded.poliza_mes, poliza_numero = excluded.poliza_numero, pct_iva = excluded.pct_iva,
    sucursal = excluded.sucursal, archivo = excluded.archivo, migrada_sat = excluded.migrada_sat, fecha_presentacion = excluded.fecha_presentacion,
    cuenta_contable_anterior = excluded.cuenta_contable_anterior, galones_super = excluded.galones_super, galones_regular = excluded.galones_regular,
    galones_diesel = excluded.galones_diesel, usuario_anula = excluded.usuario_anula, fecha_anula = excluded.fecha_anula, usuario_modifica = excluded.usuario_modifica,
    fecha_modifica = excluded.fecha_modifica
  returning organizacion_id)
insert into public.mig540_resultado select 2, 'org ' || o.codigo, 'Compras con valor cero o negativo (en compras_anteriores_sin_valor)', count(*)
from i join public.organizaciones o on o.id = i.organizacion_id group by o.codigo;
delete from t540_c where not (valor > 0) and ex_id is null;

-- IDP: el exento de Consisav ya lo incluye; el sistema lo calcula aparte por los galones.
alter table t540_c add column idp numeric, add column exento numeric, add column gal_cero boolean, add column doc_final text, add column tipo_doc text;
update t540_c set idp = round(gs * coalesce(idp_super, 0) + gr * coalesce(idp_regular, 0) + gd * coalesce(idp_diesel, 0), 2);
update t540_c set exento = least(greatest(exento_ant - idp, 0), valor), gal_cero = false;
update t540_c set gal_cero = true, exento = least(exento_ant, valor), idp = 0 where valor - exento - idp < 0;
update t540_c set doc_final = documento, tipo_doc = case when recibo then 'RECIBO' else 'FACTURA' end;

-- Documento que ya tiene otra compra vigente en la empresa: « (MIGRADA)» si es del sistema, « (n)» si es otra compra migrada.
do $$
declare r record; v_doc text; k int;
begin
  for r in select c.ctid as fila, c.* from t540_c c where c.ex_id is null and c.estado = 'V' loop
    v_doc := r.documento; k := 1;
    while exists (select 1 from public.compras x where x.localidad_id = r.loc_id and x.estado = 'ACTIVA' and x.tipo_documento = r.tipo_doc
                    and upper(coalesce(x.proveedor_codigo, x.proveedor_nombre)) = r.proveedor::text and upper(coalesce(x.serie, '')) = coalesce(r.serie, '') and upper(x.documento) = v_doc)
       or exists (select 1 from t540_c y where y.ctid <> r.fila and y.loc_id = r.loc_id and y.estado = 'V' and y.tipo_doc = r.tipo_doc and y.proveedor = r.proveedor
                    and coalesce(y.serie, '') = coalesce(r.serie, '') and y.doc_final = v_doc) loop
      if k = 1 and exists (select 1 from public.compras x where x.localidad_id = r.loc_id and x.estado = 'ACTIVA' and x.origen_anterior is null and x.tipo_documento = r.tipo_doc
                    and upper(coalesce(x.proveedor_codigo, x.proveedor_nombre)) = r.proveedor::text and upper(coalesce(x.serie, '')) = coalesce(r.serie, '') and upper(x.documento) = v_doc) then
        v_doc := r.documento || ' (MIGRADA)';
      else
        k := k + 1; v_doc := r.documento || ' (' || k || ')';
      end if;
    end loop;
    if v_doc <> r.documento then update t540_c set doc_final = v_doc where ctid = r.fila; end if;
  end loop;
end;
$$;

alter table public.compras disable trigger compras_preparar;
-- Las compras registradas en el sistema con números del lote pasan después del último.
with mx as (select loc_id, max(compra) as maximo from t540_c where ex_id is null group by loc_id),
q as (select c.id, mx.loc_id, mx.maximo, row_number() over (partition by c.localidad_id order by c.numero) as fila
      from public.compras c join mx on mx.loc_id = c.localidad_id
      where (c.origen_anterior is null or c.origen_anterior <> 'VARIAS') and c.numero <= mx.maximo
        and exists (select 1 from t540_c t where t.loc_id = c.localidad_id and t.ex_id is null and t.compra = c.numero)),
u as (update public.compras c set numero = greatest((select coalesce(max(numero), 0) from public.compras where localidad_id = q.loc_id), q.maximo) + q.fila
      from q where c.id = q.id returning c.organizacion_id)
insert into public.mig540_resultado select 3, 'org ' || o.codigo, 'Compras registradas en el sistema que pasaron a números después de las migradas', count(*)
from u join public.organizaciones o on o.id = u.organizacion_id group by o.codigo;

with x as (
  insert into public.compras (organizacion_id, localidad_id, numero, tipo_documento, tipo_documento_id, serie, documento, fecha_documento, fecha_ingreso, tipo_tercero,
    proveedor_id, proveedor_codigo, proveedor_nombre, nit, beneficiario, transaccion_id, descripcion, moneda_id, tipo_cambio, valor_total, forma_pago, estado, anulado_por, anulado_en,
    motivo_anulacion, usuario, mes_presentacion, anio_presentacion, clasificacion_id, galones_super, galones_regular, galones_diesel, exento,
    origen_anterior, compra_anterior, modulo_factura, usuario_modifica_anterior, fecha_modifica_anterior, tipo_compra_anterior, poliza_anio, poliza_mes, poliza_numero, pct_iva,
    valor_cambio_anterior, documento_anterior, proveedor_anterior, transaccion_anterior, fecha_ingreso_anterior, usuario_anula_anterior, fecha_anula_anterior, exento_anterior,
    fecha_documento_anterior, cuenta_contable_anterior, sucursal_anterior, archivo_anterior, migrada_sat, revisada_anterior, tipo_documento_anterior, tipo_docto_anterior,
    clasificacion_anterior, moneda_integracion, fecha_presentacion_anterior, transaccion_tipo_anterior, forma_pago_anterior, galones_super_anterior, galones_regular_anterior,
    galones_diesel_anterior)
  select c.org_id, c.loc_id, c.compra, c.tipo_doc, c.td_id, c.serie, c.doc_final,
    coalesce(c.fecha_doc, c.fecha_ingreso::date), coalesce(c.fecha_ingreso::date, c.fecha_doc), 'PROVEEDOR SERVICIOS',
    p.id, c.proveedor::text, upper(coalesce(nullif(trim(p.nombre_emision), ''), p.nombre_comercial, 'PROVEEDOR ' || c.proveedor)), c.nit,
    upper(coalesce(nullif(trim(p.beneficiario), ''), p.nombre_comercial, 'PROVEEDOR ' || c.proveedor)),
    (select x.id from public.transacciones_contables x where x.localidad_id = c.loc_id and x.numero = c.tipo_trx), c.descripcion,
    (select id from public.monedas where iso = 'GTQ'), 1, c.valor, 'CHEQUE',
    case when c.estado = 'A' then 'ANULADA' else 'ACTIVA' end, case when c.estado = 'A' then coalesce(c.usuario_anula, 'SISTEMA ANTERIOR') end,
    case when c.estado = 'A' then coalesce(c.fecha_anula, c.fecha_ingreso) at time zone 'America/Guatemala' end, case when c.estado = 'A' then 'ANULADA EN EL SISTEMA ANTERIOR' end,
    c.usuario, extract(month from c.fecha_pres)::int, extract(year from c.fecha_pres)::int, c.cl_id,
    case when c.gal_cero then 0 else c.gs end, case when c.gal_cero then 0 else c.gr end, case when c.gal_cero then 0 else c.gd end, c.exento,
    'VARIAS', c.compra, 10, c.usuario_modifica, c.fecha_modifica, 'V', c.anio, c.mes, c.poliza, c.pct_iva,
    c.valor_cambio, coalesce(c.documento_ant, case when c.doc_final <> c.documento then c.documento end), c.proveedor, c.tipo_trx, c.fecha_ingreso, c.usuario_anula, c.fecha_anula,
    case when c.exento <> c.exento_ant then c.exento_ant end,
    c.fecha_doc_ant, c.cuenta_con, c.sucursal, c.archivo, c.migrada_sat, 'N', 'F', c.tipo_docto,
    c.clasif, c.moneda_int, c.fecha_pres, 'L', 'C', case when c.gal_cero then c.gs end, case when c.gal_cero then c.gr end, case when c.gal_cero then c.gd end
  from t540_c c
  left join public.proveedores p on p.localidad_id = c.loc_id and p.codigo = c.proveedor
  where c.ex_id is null
  returning organizacion_id, documento like '% (%)' as cambiado)
insert into public.mig540_resultado
select 4, 'org ' || o.codigo, 'Compras nuevas', count(*) from x join public.organizaciones o on o.id = x.organizacion_id group by o.codigo
union all
select 5, 'org ' || o.codigo, 'Compras nuevas cuyo documento ya tenía otra compra vigente (llevan « (MIGRADA)» o « (n)»)', count(*) filter (where cambiado)
from x join public.organizaciones o on o.id = x.organizacion_id group by o.codigo;

-- Compras que ya estaban migradas: se actualizan con el archivo. Si ya tienen pagos (liquidaciones o cheques/notas) o su partida contable en el
-- sistema, conservan valor, exento, estado, documento y proveedor para no descuadrar saldos ni partidas; todo lo demás se actualiza.
alter table t540_c add column bloqueada boolean not null default false, add column doc_libre boolean not null default true;
update t540_c t set bloqueada = true from public.compras c where c.id = t.ex_id and c.partida_id is not null;
do $$
declare t text;
begin
  foreach t in array array['compra_liquidaciones', 'compra_documentos_banco'] loop
    if to_regclass('public.' || t) is not null then
      execute format('update t540_c x set bloqueada = true where x.ex_id in (select compra_id from public.%I)', t);
    end if;
  end loop;
end;
$$;
-- El documento solo cambia si ninguna otra compra vigente de la empresa tiene ese mismo documento del mismo proveedor.
update t540_c t set doc_libre = false
where t.ex_id is not null and exists (select 1 from public.compras x where x.localidad_id = t.loc_id and x.id <> t.ex_id and x.estado = 'ACTIVA'
  and x.tipo_documento = t.tipo_doc and upper(coalesce(x.proveedor_codigo, x.proveedor_nombre)) = t.proveedor::text and upper(coalesce(x.serie, '')) = coalesce(t.serie, '')
  and upper(x.documento) = t.documento);
with u as (
  update public.compras c set
    -- Datos que mueven saldos y partidas: solo en compras sin pagos ni partida.
    valor_total = case when t.bloqueada or not (t.valor > 0) then c.valor_total else t.valor end,
    exento = case when t.bloqueada then c.exento else t.exento end,
    galones_super = case when t.bloqueada then c.galones_super when t.gal_cero then 0 else t.gs end,
    galones_regular = case when t.bloqueada then c.galones_regular when t.gal_cero then 0 else t.gr end,
    galones_diesel = case when t.bloqueada then c.galones_diesel when t.gal_cero then 0 else t.gd end,
    estado = case when t.bloqueada then c.estado when t.estado = 'A' then 'ANULADA' else 'ACTIVA' end,
    anulado_por = case when t.bloqueada then c.anulado_por when t.estado = 'A' then coalesce(t.usuario_anula, 'SISTEMA ANTERIOR') end,
    anulado_en = case when t.bloqueada then c.anulado_en when t.estado = 'A' then coalesce(t.fecha_anula, t.fecha_ingreso) at time zone 'America/Guatemala' end,
    motivo_anulacion = case when t.bloqueada then c.motivo_anulacion when t.estado = 'A' then 'ANULADA EN EL SISTEMA ANTERIOR' end,
    documento = case when t.bloqueada or not t.doc_libre then c.documento else t.documento end,
    serie = case when t.bloqueada or not t.doc_libre then c.serie else t.serie end,
    proveedor_id = case when t.bloqueada then c.proveedor_id else coalesce(p.id, c.proveedor_id) end,
    proveedor_codigo = case when t.bloqueada then c.proveedor_codigo else t.proveedor::text end,
    proveedor_nombre = case when t.bloqueada or p.id is null then c.proveedor_nombre else upper(coalesce(nullif(trim(p.nombre_emision), ''), p.nombre_comercial)) end,
    nit = case when t.bloqueada then c.nit else coalesce(t.nit, c.nit) end,
    -- Datos informativos: siempre.
    tipo_documento = case when t.bloqueada then c.tipo_documento else t.tipo_doc end, tipo_documento_id = coalesce(t.td_id, c.tipo_documento_id),
    fecha_documento = coalesce(t.fecha_doc, c.fecha_documento), descripcion = coalesce(t.descripcion, c.descripcion),
    transaccion_id = coalesce((select x.id from public.transacciones_contables x where x.localidad_id = t.loc_id and x.numero = t.tipo_trx), c.transaccion_id),
    clasificacion_id = coalesce(t.cl_id, c.clasificacion_id), pct_iva = coalesce(t.pct_iva, c.pct_iva),
    mes_presentacion = coalesce(extract(month from t.fecha_pres)::int, c.mes_presentacion), anio_presentacion = coalesce(extract(year from t.fecha_pres)::int, c.anio_presentacion),
    poliza_anio = t.anio, poliza_mes = t.mes, poliza_numero = t.poliza, archivo_anterior = t.archivo, migrada_sat = t.migrada_sat,
    fecha_presentacion_anterior = t.fecha_pres, usuario_modifica_anterior = t.usuario_modifica, fecha_modifica_anterior = t.fecha_modifica,
    cuenta_contable_anterior = t.cuenta_con, sucursal_anterior = t.sucursal, clasificacion_anterior = t.clasif, transaccion_anterior = t.tipo_trx,
    valor_cambio_anterior = t.valor_cambio, proveedor_anterior = t.proveedor, fecha_ingreso_anterior = t.fecha_ingreso, usuario_anula_anterior = t.usuario_anula,
    fecha_anula_anterior = t.fecha_anula, exento_anterior = case when t.exento <> t.exento_ant then t.exento_ant end, fecha_documento_anterior = t.fecha_doc_ant,
    tipo_docto_anterior = t.tipo_docto, moneda_integracion = t.moneda_int, documento_anterior = coalesce(t.documento_ant, c.documento_anterior)
  from t540_c t left join public.proveedores p on p.localidad_id = t.loc_id and p.codigo = t.proveedor
  where c.id = t.ex_id
  returning c.organizacion_id, t.bloqueada and (t.valor <> c.valor_total or t.estado = 'A') as distinta, not t.doc_libre as doc_ocupado)
insert into public.mig540_resultado
select 6, 'org ' || o.codigo, 'Compras que ya estaban migradas (actualizadas con el archivo)', count(*) from u join public.organizaciones o on o.id = u.organizacion_id group by o.codigo
union all
select 7, 'org ' || o.codigo, 'Compras ya migradas con pagos o partida y otro valor o estado en el archivo (conservan valor y estado)', count(*) filter (where distinta)
from u join public.organizaciones o on o.id = u.organizacion_id group by o.codigo
union all
select 7, 'org ' || o.codigo, 'Compras ya migradas cuyo documento del archivo ya lo tiene otra compra vigente (conservan su documento)', count(*) filter (where doc_ocupado)
from u join public.organizaciones o on o.id = u.organizacion_id group by o.codigo;
alter table public.compras enable trigger compras_preparar;

-- ---------- Detalle contable de compras ----------
drop table if exists t540_d;
create temp table t540_d on commit drop as
  select e.org, e.loc_id, d.compra::int as compra, d.linea::int as linea, trim(d.cuenta) as cuenta, nullif(trim(d.debito), '')::numeric as debito, nullif(trim(d.credito), '')::numeric as credito,
         c.id as compra_id,
         (select k.id from public.cuentas k join public.catalogos_cuentas g on g.id = k.catalogo_id where g.localidad_id = e.loc_id and k.codigo = trim(d.cuenta)
          order by (g.version = 1) desc, g.activo desc, g.version desc limit 1) as cuenta_id
  from public.mig540_detalle d
  join public.mig540_emp e on e.org = d.org and e.loc = d.loc
  left join public.compras c on c.localidad_id = e.loc_id and c.origen_anterior = 'VARIAS' and c.compra_anterior = d.compra::int;
alter table t540_d add column dd numeric, add column hh numeric, add column cargar boolean;
update t540_d set dd = greatest(coalesce(debito, 0), 0) + greatest(-coalesce(credito, 0), 0), hh = greatest(coalesce(credito, 0), 0) + greatest(-coalesce(debito, 0), 0);
-- Se carga (y actualiza) en las compras sin partida contable cuyo detalle es reconstruido por el sistema o vino de una migración anterior;
-- el detalle escrito en el sistema no se toca.
update t540_d d set cargar = d.compra_id is not null
  and not exists (select 1 from public.compras c where c.id = d.compra_id and c.partida_id is not null)
  and not exists (select 1 from public.compra_lineas l where l.compra_id = d.compra_id and not l.reconstruida and l.cuenta_codigo_anterior is null);
alter table public.compra_lineas disable trigger compra_lineas_validar;
delete from public.compra_lineas l where l.compra_id in (select compra_id from t540_d where cargar)
  and (l.reconstruida or not exists (select 1 from t540_d d where d.cargar and d.compra_id = l.compra_id and d.linea = l.linea and d.cuenta_id is not null and round(d.dd - d.hh, 2) <> 0));
with x as (
  insert into public.compra_lineas (compra_id, linea, cuenta_id, debe, haber, cuenta_codigo_anterior, debe_anterior, haber_anterior)
  select compra_id, linea, cuenta_id, round(greatest(dd - hh, 0), 2), round(greatest(hh - dd, 0), 2), cuenta, debito, credito
  from t540_d where cargar and cuenta_id is not null and round(dd - hh, 2) <> 0
  on conflict (compra_id, linea) do update set cuenta_id = excluded.cuenta_id, debe = excluded.debe, haber = excluded.haber,
    cuenta_codigo_anterior = excluded.cuenta_codigo_anterior, debe_anterior = excluded.debe_anterior, haber_anterior = excluded.haber_anterior
  returning compra_id)
insert into public.mig540_resultado select 8, 'org ' || o.codigo, 'Líneas del detalle contable de compras cargadas o actualizadas', count(*)
from x join public.compras c on c.id = x.compra_id join public.organizaciones o on o.id = c.organizacion_id group by o.codigo;
alter table public.compra_lineas enable trigger compra_lineas_validar;
insert into public.mig540_resultado
select 9, 'org ' || org, 'Líneas de detalle de compras con detalle escrito en el sistema o con partida (no se cambiaron)', count(*) from t540_d where compra_id is not null and not cargar group by org
union all select 9, 'org ' || org, 'Líneas de detalle de compras sin valor (no se migran)', count(*) from t540_d where compra_id is null group by org
union all select 9, 'org ' || org, 'Líneas de detalle en cero (omitidas)', count(*) from t540_d where cargar and round(dd - hh, 2) = 0 group by org
union all select 9, 'org ' || org, 'Líneas de detalle con una cuenta que no está en el catálogo (omitidas): ' || string_agg(distinct cuenta, ', '), count(*)
  from t540_d where cargar and cuenta_id is null and round(dd - hh, 2) <> 0 group by org;
select set_config('fin.migracion', '', true);
