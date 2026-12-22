-- Script 540 · parte 54 de 58: proceso de compras (sin datos: se sube al repositorio). Ejecutar después de la parte 53.
-- Proveedores, compras y detalle contable de compras (reglas del script 328, solo agrega o completa).
set lock_timeout = '20s';
do $$
declare t text; n bigint; e bigint;
begin
  for t, e in select * from (values ('mig540_proveedores', 38), ('mig540_compras', 7340), ('mig540_detalle', 15614), ('mig540_ventas', 535), ('mig540_ventas_docs', 530), ('mig540_polizas', 22), ('mig540_polizas_lineas', 72), ('mig540_archivos', 101), ('mig540_sat_lineas', 15328)) as x(t, e) loop
    execute format('select count(*) from public.%I', t) into n;
    if n <> e then raise exception 'Faltan datos en %: hay % filas y se esperaban %. Ejecuta de nuevo desde la parte 1.', t, n, e; end if;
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
  on conflict (localidad_id, compra) do update set poliza_anio = excluded.poliza_anio, poliza_mes = excluded.poliza_mes, poliza_numero = excluded.poliza_numero,
    archivo = excluded.archivo, migrada_sat = excluded.migrada_sat, fecha_presentacion = excluded.fecha_presentacion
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

-- Compras que ya estaban migradas: solo se completan sus datos del sistema anterior.
with u as (
  update public.compras c set poliza_anio = t.anio, poliza_mes = t.mes, poliza_numero = t.poliza, archivo_anterior = t.archivo, migrada_sat = t.migrada_sat,
    fecha_presentacion_anterior = t.fecha_pres, usuario_modifica_anterior = t.usuario_modifica, fecha_modifica_anterior = t.fecha_modifica,
    cuenta_contable_anterior = t.cuenta_con, sucursal_anterior = t.sucursal, clasificacion_anterior = t.clasif, transaccion_anterior = t.tipo_trx,
    mes_presentacion = coalesce(c.mes_presentacion, extract(month from t.fecha_pres)::int), anio_presentacion = coalesce(c.anio_presentacion, extract(year from t.fecha_pres)::int),
    clasificacion_id = coalesce(c.clasificacion_id, t.cl_id)
  from t540_c t where c.id = t.ex_id
  returning c.organizacion_id, (c.valor_total <> t.valor or upper(c.documento) not like t.documento || '%') as distinta)
insert into public.mig540_resultado
select 6, 'org ' || o.codigo, 'Compras que ya estaban migradas (se completaron sus datos del sistema anterior)', count(*) from u join public.organizaciones o on o.id = u.organizacion_id group by o.codigo
union all
select 7, 'org ' || o.codigo, 'Compras ya migradas con otro valor o documento en el archivo (no se cambiaron)', count(*) filter (where distinta)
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
-- Se carga en las compras sin detalle o con detalle reconstruido por el sistema (ese se reemplaza).
update t540_d d set cargar = d.compra_id is not null
  and not exists (select 1 from public.compra_lineas l where l.compra_id = d.compra_id and not l.reconstruida);
alter table public.compra_lineas disable trigger compra_lineas_validar;
delete from public.compra_lineas l where l.reconstruida and l.compra_id in (select compra_id from t540_d where cargar);
with x as (
  insert into public.compra_lineas (compra_id, linea, cuenta_id, debe, haber, cuenta_codigo_anterior, debe_anterior, haber_anterior)
  select compra_id, linea, cuenta_id, round(greatest(dd - hh, 0), 2), round(greatest(hh - dd, 0), 2), cuenta, debito, credito
  from t540_d where cargar and cuenta_id is not null and round(dd - hh, 2) <> 0
  on conflict (compra_id, linea) do nothing
  returning compra_id)
insert into public.mig540_resultado select 8, 'org ' || o.codigo, 'Líneas del detalle contable de compras nuevas', count(*)
from x join public.compras c on c.id = x.compra_id join public.organizaciones o on o.id = c.organizacion_id group by o.codigo;
alter table public.compra_lineas enable trigger compra_lineas_validar;
insert into public.mig540_resultado
select 9, 'org ' || org, 'Líneas de detalle de compras que ya tenían detalle en el sistema (no se cambiaron)', count(*) from t540_d where compra_id is not null and not cargar group by org
union all select 9, 'org ' || org, 'Líneas de detalle de compras sin valor (no se migran)', count(*) from t540_d where compra_id is null group by org
union all select 9, 'org ' || org, 'Líneas de detalle en cero (omitidas)', count(*) from t540_d where cargar and round(dd - hh, 2) = 0 group by org
union all select 9, 'org ' || org, 'Líneas de detalle con una cuenta que no está en el catálogo (omitidas): ' || string_agg(distinct cuenta, ', '), count(*)
  from t540_d where cargar and cuenta_id is null and round(dd - hh, 2) <> 0 group by org;
select set_config('fin.migracion', '', true);
