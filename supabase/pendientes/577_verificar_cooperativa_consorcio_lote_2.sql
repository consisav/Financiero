-- 577 · Verificación (solo lectura) de los scripts 549 y 553 a 576 de Cooperativa-Consorcio (organizaciones 5 y 6).
-- Muestra, por script, cuántos registros hay en cada organización. Un script con 0 en las dos organizaciones no se ha ejecutado
-- (o su archivo no traía datos de esa organización). No cambia nada; puede ejecutarse cuantas veces se quiera.
with o as (select id, codigo from public.organizaciones where codigo in (5, 6)),
l as (select l.id, o.codigo from public.localidades l join o on o.id = l.organizacion_id),
x (script, contenido, org, n) as (
  select '547', 'Compras', l.codigo, count(c.id) from l left join public.compras c on c.localidad_id = l.id group by 3
  union all select '549', 'Compras: líneas contables con cuenta', l.codigo, count(cl.id) from l left join public.compras c on c.localidad_id = l.id left join public.compra_lineas cl on cl.compra_id = c.id and cl.cuenta_id is not null group by 3
  union all select '553', 'Parámetros generales', l.codigo, count(p.id) from l left join public.parametros_generales p on p.localidad_id = l.id group by 3
  union all select '553', 'Tipos de cuenta', l.codigo, count(t.id) from l left join public.tipos_cuenta t on t.localidad_id = l.id group by 3
  union all select '554', 'Cuentas contables', l.codigo, count(c.id) from l left join public.catalogos_cuentas k on k.localidad_id = l.id left join public.cuentas c on c.catalogo_id = k.id group by 3
  union all select '554', 'Transacciones contables', l.codigo, count(t.id) from l left join public.transacciones_contables t on t.localidad_id = l.id group by 3
  union all select '555', 'Cuentas bancarias', l.codigo, count(cb.id) from l left join public.cuentas_bancarias cb on cb.localidad_id = l.id group by 3
  union all select '556', 'Vendedores', l.codigo, count(v.id) from l left join public.vendedores v on v.localidad_id = l.id group by 3
  union all select '557', 'Tipos de medida', l.codigo, count(t.id) from l left join public.tipos_medida t on t.localidad_id = l.id group by 3
  union all select '557', 'Presentaciones de producto', l.codigo, count(t.id) from l left join public.presentaciones_producto t on t.localidad_id = l.id group by 3
  union all select '558', 'Clasificaciones de producto', l.codigo, count(t.id) from l left join public.clasificaciones_producto t on t.localidad_id = l.id group by 3
  union all select '558', 'Motivos de ajuste', o.codigo, count(t.id) from o left join public.motivos_ajuste t on t.organizacion_id = o.id group by 3
  union all select '559', 'Personas', l.codigo, count(p.id) from l left join public.personas p on p.localidad_id = l.id group by 3
  union all select '560', 'Cajas chicas', l.codigo, count(c.id) from l left join public.cajas_chicas c on c.localidad_id = l.id group by 3
  union all select '561', 'Documentos de caja', l.codigo, count(d.id) from l left join public.caja_periodos p on p.localidad_id = l.id left join public.caja_documentos d on d.periodo_id = p.id group by 3
  union all select '562', 'Cheques', l.codigo, count(m.id) from l left join public.movimientos_bancarios m on m.localidad_id = l.id and m.tipo = 'CHEQUE' group by 3
  union all select '563', 'Depósitos', l.codigo, count(m.id) from l left join public.movimientos_bancarios m on m.localidad_id = l.id and m.tipo = 'DEPOSITO' group by 3
  union all select '564', 'Notas de crédito y débito', l.codigo, count(m.id) from l left join public.movimientos_bancarios m on m.localidad_id = l.id and m.tipo in ('NOTA_CREDITO', 'NOTA_DEBITO') group by 3
  union all select '562-564', 'Detalle contable de bancos', l.codigo, count(ml.id) from l left join public.movimientos_bancarios m on m.localidad_id = l.id left join public.movimiento_lineas ml on ml.movimiento_id = m.id group by 3
  union all select '565', 'Conciliaciones', l.codigo, count(c.id) from l left join public.conciliaciones c on c.localidad_id = l.id group by 3
  union all select '566-567', 'Compras ligadas a nota o cheque', l.codigo, count(d.compra_id) from l left join public.compras c on c.localidad_id = l.id left join public.compra_documentos_banco d on d.compra_id = c.id group by 3
  union all select '568', 'Facturas de venta migradas', l.codigo, count(f.id) from l left join public.facturas_venta f on f.localidad_id = l.id and f.origen_anterior is not null group by 3
  union all select '569', 'Cargas SAT', l.codigo, count(c.id) from l left join public.cargas_sat c on c.localidad_id = l.id group by 3
  union all select '570', 'Detalle contable de cargas SAT', l.codigo, count(d.id) from l left join public.cargas_sat c on c.localidad_id = l.id left join public.carga_sat_detalle d on d.carga_id = c.id group by 3
  union all select '573', 'Partidas migradas', l.codigo, count(p.id) from l left join public.partidas p on p.localidad_id = l.id and p.origen_anterior = 'MIGRADO' group by 3
  union all select '574', 'Saldos de cierre', l.codigo, count(s.id) from l left join public.saldos_cierre s on s.localidad_id = l.id group by 3
  union all select '575', 'Cierres del sistema anterior', l.codigo, count(c.id) from l left join public.cierres_contables_anteriores c on c.localidad_id = l.id group by 3
  union all select '576', 'Movimientos de centros de costo', l.codigo, count(m.id) from l left join public.centro_costo_movimientos m on m.localidad_id = l.id group by 3
)
select script, contenido,
       sum(n) filter (where org = 5) as organizacion_5,
       sum(n) filter (where org = 6) as organizacion_6,
       case when sum(n) = 0 then 'PENDIENTE' else 'ok' end as estado
from x group by script, contenido order by script, contenido;
