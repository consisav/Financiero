-- Script 552 · Verificación (solo lectura) de la migración de COOPERATIVA CONFIANZA (organización 5) y CONSORCIO MIGDALIA (organización 6).
-- No modifica nada. Compara lo que hay en la base con lo que traen los archivos del sistema anterior y dice qué script falta.
-- Esperado según los archivos (las compras con valor 0 o negativo no se migran: 1 en la org 5 y 27 en la org 6):
--   544  empresas de la org 5 desde la 5-08 eliminadas
--   545  428 centros de costo (org 5)
--   546  proveedores: 239 (org 5) y 1,116 (org 6)
--   547  compras: 596 (org 5) y 10,474 (org 6)
--   548  detalle de compras: 596 (org 5) y 10,474 (org 6)
--   549  partida contable de compras: necesita el catálogo de cuentas de cada empresa
--   550  liquidaciones de compras (pagos)
with o as (
  select id, codigo::text as org from public.organizaciones where codigo::text in ('5', '6')
), l as (
  select l.id, o.org, l.correlativo from public.localidades l join o on o.id = l.organizacion_id
), c as (
  select x.id, o.org from public.compras x join o on o.id = x.organizacion_id
), conteo as (
  select org,
    (select count(*) from l where l.org = o.org) as empresas,
    (select count(*) from l where l.org = o.org and l.correlativo >= 8) as empresas_desde_8,
    (select count(*) from public.centros_costo x where x.organizacion_id = o.id) as centros_costo,
    (select count(*) from public.proveedores x where x.organizacion_id = o.id) as proveedores,
    (select count(*) from c where c.org = o.org) as compras,
    (select count(*) from public.compra_items x join c on c.id = x.compra_id where c.org = o.org) as compras_detalle,
    (select count(*) from public.compra_lineas x join c on c.id = x.compra_id where c.org = o.org) as compras_contable,
    (select count(*) from public.compra_liquidaciones x join c on c.id = x.compra_id where c.org = o.org) as liquidaciones,
    (select count(*) from public.cuentas k join public.catalogos_cuentas g on g.id = k.catalogo_id join l on l.id = g.localidad_id where l.org = o.org) as cuentas_contables,
    (select count(*) from public.cuentas_bancarias b join l on l.id = b.localidad_id where l.org = o.org) as cuentas_bancarias
  from o
), esperado (org, paso, script, real_col, esperado) as (
  values
    ('5', '1. Empresas 5-08 en adelante eliminadas', '544', 'empresas_desde_8', 0),
    ('5', '2. Centros de costo', '545', 'centros_costo', 428),
    ('5', '3. Proveedores', '546', 'proveedores', 239),
    ('6', '3. Proveedores', '546', 'proveedores', 1116),
    ('5', '4. Compras', '547', 'compras', 596),
    ('6', '4. Compras', '547', 'compras', 10474),
    ('5', '5. Detalle de compras', '548', 'compras_detalle', 596),
    ('6', '5. Detalle de compras', '548', 'compras_detalle', 10474),
    ('5', '6. Partida contable de compras', '549', 'compras_contable', null),
    ('6', '6. Partida contable de compras', '549', 'compras_contable', null),
    ('5', '7. Liquidaciones de compras', '550', 'liquidaciones', null),
    ('6', '7. Liquidaciones de compras', '550', 'liquidaciones', null),
    ('5', '8. Catálogo de cuentas (base para 549)', '—', 'cuentas_contables', null),
    ('6', '8. Catálogo de cuentas (base para 549)', '—', 'cuentas_contables', null),
    ('5', '9. Cuentas bancarias (base para 550 y bancos)', '—', 'cuentas_bancarias', null),
    ('6', '9. Cuentas bancarias (base para 550 y bancos)', '—', 'cuentas_bancarias', null)
)
select e.org, e.paso, e.script,
  (to_jsonb(k) ->> e.real_col)::bigint as en_la_base,
  e.esperado,
  case
    when e.script = '544' then case when (to_jsonb(k) ->> e.real_col)::bigint = 0 then 'OK' else 'PENDIENTE: ejecutar 544' end
    when e.esperado is not null and (to_jsonb(k) ->> e.real_col)::bigint >= e.esperado then 'OK'
    when e.esperado is not null then 'PENDIENTE: ejecutar ' || e.script
    when (to_jsonb(k) ->> e.real_col)::bigint > 0 then 'OK (hay registros)'
    when e.script = '—' then 'FALTA: exportar del sistema anterior'
    else 'PENDIENTE: ejecutar ' || e.script
  end as resultado
from esperado e join conteo k on k.org = e.org
order by e.paso, e.org;
