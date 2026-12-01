-- Lote del 18-11 al 30-11-2026 de la organización 3 («Informacion Futura del 18-11-2026 al 30-11-2026»): mismo proceso del script 244, solo con los registros de este lote.
-- Script 359 · parte 1 de 2 · Inventario de la organización 3, lote del 18-11-2026 al 30-11-2026: traslados y despachos de medicamentos, con la lógica del script 147.
-- Archivos: ACT_TRASLADOS y ACT_DETALLE_TRASLADOS; ACT_DESPACHOS_MED, ACT_DETALLE_DESPACHOS_MED y ACT_SUBDETALLE_DESPACHOS_MED (costo de cada lote). El lote no trae ajustes.
-- Al final, cada despacho nuevo queda también como envío (Ventas › Envíos), igual que el script 160, en quetzales (script 219).
-- Ajustes por producto (0), ajustes por lotes (0), traslados (5) y despachos de medicamentos (0) con sus 6 líneas.
-- Si el documento o la línea ya existen (empresa + tipo + número, y documento + línea), se actualizan.
-- Los documentos operados en el sistema anterior no generan movimientos aquí: su movimiento está en el kardex
-- histórico (partes 147_kardex). Se ejecuta después del script 146 y antes de las partes del kardex.
select set_config('fin.docinv', 'si', false);

-- Bodega 7 de Futura Farma (la usan ajustes por lotes y el kardex anterior), si no existe.
insert into public.bodegas (organizacion_id, localidad_id, codigo, nombre)
select l.organizacion_id, l.id, 7, 'BODEGA 7' from public.localidades l join public.organizaciones o on o.id = l.organizacion_id and o.codigo = 3
where l.correlativo = 1 and not exists (select 1 from public.bodegas b where b.localidad_id = l.id and b.codigo = 7);

insert into public.documentos_inventario (organizacion_id, localidad_id, tipo, numero, fecha, estado, bodega_id, bodega_destino_id, motivo_id, direccion, descripcion, usuario, usuario_nombre,
  operado_por, operado_en, anulado_por, anulado_en, origen_anterior, estado_anterior, fecha_conta, tipo_traslado, receptor, tipo_receptor, cliente_codigo, empleado_codigo, tipo_precio_codigo,
  pct_iva, fecha_entrega, tipo_despacho, efectivo, tarjeta, empresa_codigo, aplicar_desglose, direccion_entrega, nombre_repenvio, direccion_repenvio, valor_total)
select l.organizacion_id, l.id, v.tipo, v.numero, coalesce((v.fecha::timestamp at time zone 'America/Guatemala'), now()), v.estado, b.id, bd.id, m.id, v.direccion, v.descripcion, v.usuario, '',
  case when v.estado = 'OPERADO' then v.usuario end, case when v.estado = 'OPERADO' then (v.operado::timestamp at time zone 'America/Guatemala') end,
  case when v.estado = 'ANULADO' then v.usuario end, case when v.estado = 'ANULADO' then (v.anulado::timestamp at time zone 'America/Guatemala') end, 'MIGRADO', v.estado_ant, (v.conta::timestamp at time zone 'America/Guatemala'), v.tipo_traslado,
  v.receptor, v.tipo_receptor, v.cliente, v.empleado, v.tipo_precio, v.pct_iva, v.entrega::date, v.tipo_despacho, v.efectivo, v.tarjeta, v.empresa, v.desglose, v.dir_ent, v.nombre_rep, v.dir_rep, coalesce(v.valor, 0)
from (values
(1::integer, 'TRASLADO'::text, 144::integer, '2026-11-18 09:28:11'::text, 'OPERADO'::text, 5::integer, 2::integer, NULL::integer, NULL::text, 'VELANTYX'::text, 'KER'::text, '2026-11-18 10:44:25'::text, NULL::text, 'E'::text, '2026-11-18 10:44:25'::text, 'E'::text, NULL::text, NULL::text, NULL::numeric, NULL::numeric, NULL::text, NULL::numeric, NULL::text, NULL::text, NULL::numeric, NULL::numeric, NULL::numeric, NULL::text, NULL::text, NULL::text, NULL::text, NULL::numeric),
(1, 'TRASLADO', 145, '2026-11-25 11:38:41', 'OPERADO', 4, 2, NULL, NULL, 'GQG', 'KER', '2026-11-25 11:39:11', NULL, 'E', '2026-11-25 11:39:11', 'E', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
(1, 'TRASLADO', 146, '2026-11-25 13:00:02', 'OPERADO', 5, 9, NULL, NULL, 'VENCIDOS', 'KER', '2026-11-25 13:52:44', NULL, 'E', '2026-11-25 13:52:44', 'E', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
(1, 'TRASLADO', 147, '2026-11-25 13:54:13', 'OPERADO', 4, 2, NULL, NULL, NULL, 'KER', '2026-11-25 13:54:34', NULL, 'E', '2026-11-25 13:54:34', 'E', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL),
(1, 'TRASLADO', 148, '2026-11-27 11:07:08', 'OPERADO', 4, 2, NULL, NULL, 'VANESA MONROY', 'KER', '2026-11-27 11:14:07', NULL, 'E', '2026-11-27 11:14:07', 'E', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL)
) as v(loc, tipo, numero, fecha, estado, bodega, destino, motivo, direccion, descripcion, usuario, operado, anulado, estado_ant, conta, tipo_traslado,
       receptor, tipo_receptor, cliente, empleado, tipo_precio, pct_iva, entrega, tipo_despacho, efectivo, tarjeta, empresa, desglose, dir_ent, nombre_rep, dir_rep, valor)
join public.localidades l on l.correlativo = v.loc join public.organizaciones o on o.id = l.organizacion_id and o.codigo = 3
join public.bodegas b on b.localidad_id = l.id and b.codigo = v.bodega
left join public.bodegas bd on bd.localidad_id = l.id and bd.codigo = v.destino
left join public.motivos_ajuste m on m.organizacion_id = l.organizacion_id and m.codigo = v.motivo
on conflict (localidad_id, tipo, numero) do update set fecha = excluded.fecha, estado = excluded.estado, bodega_id = excluded.bodega_id, bodega_destino_id = excluded.bodega_destino_id,
  motivo_id = excluded.motivo_id, direccion = excluded.direccion, descripcion = excluded.descripcion, usuario = excluded.usuario, operado_por = excluded.operado_por, operado_en = excluded.operado_en,
  anulado_por = excluded.anulado_por, anulado_en = excluded.anulado_en, estado_anterior = excluded.estado_anterior, fecha_conta = excluded.fecha_conta, tipo_traslado = excluded.tipo_traslado,
  receptor = excluded.receptor, tipo_receptor = excluded.tipo_receptor, cliente_codigo = excluded.cliente_codigo, empleado_codigo = excluded.empleado_codigo, tipo_precio_codigo = excluded.tipo_precio_codigo,
  pct_iva = excluded.pct_iva, fecha_entrega = excluded.fecha_entrega, tipo_despacho = excluded.tipo_despacho, efectivo = excluded.efectivo, tarjeta = excluded.tarjeta, empresa_codigo = excluded.empresa_codigo,
  aplicar_desglose = excluded.aplicar_desglose, direccion_entrega = excluded.direccion_entrega, nombre_repenvio = excluded.nombre_repenvio, direccion_repenvio = excluded.direccion_repenvio, valor_total = excluded.valor_total
  where documentos_inventario.origen_anterior = 'MIGRADO';

insert into public.documento_inventario_lineas (documento_id, linea, producto_id, lote, fecha_fabricacion, fecha_vencimiento, nuevo_lote, nueva_fabricacion, nuevo_vencimiento, cantidad, costo_unitario,
  precio_unitario, precio_total, tipo_precio_codigo, entregado, linea_anterior)
select d.id, v.linea, p.id, v.lote, v.fab::date, v.venc::date, v.nlote, v.nfab::date, v.nvenc::date, coalesce(v.cantidad, 0), coalesce(v.costo, 0), v.precio, v.ptotal, v.tprecio, v.entregado, v.lant
from (values
(1::integer, 'TRASLADO'::text, 144::integer, 1::integer, 155::integer, 'LBC-036'::text, '2025-08-30 00:00:00'::text, '2027-08-30 00:00:00'::text, NULL::text, NULL::text, NULL::text, 20::numeric, 48.8::numeric, NULL::numeric, NULL::numeric, NULL::numeric, 'N'::text, 1::integer),
(1, 'TRASLADO', 145, 1, 136, 'IP0C2264', '2026-05-29 00:00:00', '2028-03-29 00:00:00', NULL, NULL, NULL, 50, 6.8, NULL, NULL, NULL, 'N', 1),
(1, 'TRASLADO', 146, 1, 155, 'LBC-032', '2024-11-01 00:00:00', '2026-08-31 00:00:00', NULL, NULL, NULL, 822, 48.8, NULL, NULL, NULL, 'N', 1),
(1, 'TRASLADO', 146, 2, 155, 'LBC-031', '2024-11-01 00:00:00', '2026-08-31 00:00:00', NULL, NULL, NULL, 185, 48.8, NULL, NULL, NULL, 'N', 2),
(1, 'TRASLADO', 147, 1, 136, 'IP0C2264', '2026-05-29 00:00:00', '2028-03-29 00:00:00', NULL, NULL, NULL, 50, 6.8, NULL, NULL, NULL, 'N', 1),
(1, 'TRASLADO', 148, 1, 136, 'IP0C2265', '2026-05-29 00:00:00', '2028-03-29 00:00:00', NULL, NULL, NULL, 5, 6.8, NULL, NULL, NULL, 'N', 1)
) as v(loc, tipo, numero, linea, producto, lote, fab, venc, nlote, nfab, nvenc, cantidad, costo, precio, ptotal, tprecio, entregado, lant)
join public.localidades l on l.correlativo = v.loc join public.organizaciones o on o.id = l.organizacion_id and o.codigo = 3
join public.documentos_inventario d on d.localidad_id = l.id and d.tipo = v.tipo and d.numero = v.numero and d.origen_anterior = 'MIGRADO'
join public.productos p on p.localidad_id = l.id and p.codigo = v.producto
on conflict (documento_id, linea) do update set producto_id = excluded.producto_id, lote = excluded.lote, fecha_fabricacion = excluded.fecha_fabricacion, fecha_vencimiento = excluded.fecha_vencimiento,
  nuevo_lote = excluded.nuevo_lote, nueva_fabricacion = excluded.nueva_fabricacion, nuevo_vencimiento = excluded.nuevo_vencimiento, cantidad = excluded.cantidad, costo_unitario = excluded.costo_unitario,
  precio_unitario = excluded.precio_unitario, precio_total = excluded.precio_total, tipo_precio_codigo = excluded.tipo_precio_codigo, entregado = excluded.entregado, linea_anterior = excluded.linea_anterior;

-- Total de los ajustes con su detalle.
update public.documentos_inventario d set valor_total = x.t
from (select documento_id, round(sum(costo_total), 2) as t from public.documento_inventario_lineas group by 1) x
where x.documento_id = d.id and d.origen_anterior = 'MIGRADO' and d.tipo <> 'DESPACHO';

select set_config('fin.docinv', '', false);
select tipo, count(*) as documentos, sum((select count(*) from public.documento_inventario_lineas l where l.documento_id = d.id)) as lineas
from public.documentos_inventario d where d.origen_anterior = 'MIGRADO' group by tipo order by tipo;

-- ===== Envíos desde los despachos de medicamentos (mismo SQL del script 160: solo crea los que faltan) =====
alter table public.envios_venta add column if not exists documento_inventario_id bigint references public.documentos_inventario (id) on delete set null;
create unique index if not exists envios_venta_documento_idx on public.envios_venta (documento_inventario_id) where documento_inventario_id is not null;

insert into public.envios_venta (organizacion_id, localidad_id, numero, fecha, estado, bodega_id, cliente_id, cliente_codigo, nombre, nit, telefono, direccion, forma_pago, dias_credito,
  tipo_precio_id, total, observaciones, usuario, anulado_por, anulado_en, creado_en, documento_inventario_id)
select d.organizacion_id, d.localidad_id,
       case when exists (select 1 from public.envios_venta x where x.localidad_id = d.localidad_id and x.numero = d.numero) then null else d.numero end,
       (d.fecha at time zone 'America/Guatemala')::date,
       case when d.estado = 'ANULADO' then 'ANULADO' else 'EMITIDO' end,
       d.bodega_id, c.id, coalesce(c.codigo::text, d.cliente_codigo::text),
       coalesce(nullif(trim(c.nombre), ''), nullif(trim(d.receptor), ''), nullif(trim(d.nombre_repenvio), ''), 'CLIENTE'),
       c.documento, c.telefono,
       coalesce(nullif(trim(d.direccion_entrega), ''), nullif(trim(d.direccion_repenvio), ''), nullif(trim(d.direccion), ''), c.direccion),
       'CONTADO', 0, tp.id, coalesce(d.valor_total, 0),
       concat_ws(' · ', nullif(trim(d.descripcion), ''), 'Despacho de medicamentos No. ' || d.numero || ' del sistema anterior', case when nullif(trim(d.nombre_repenvio), '') is not null then 'Reporte de envío: ' || trim(d.nombre_repenvio) end),
       coalesce(d.usuario, 'MIGRADO'), d.anulado_por, d.anulado_en, d.fecha, d.id
from public.documentos_inventario d
left join public.clientes c on c.localidad_id = d.localidad_id and c.codigo::text = d.cliente_codigo::text
left join public.tipos_precio tp on tp.localidad_id = d.localidad_id and tp.codigo::text = d.tipo_precio_codigo::text
where d.tipo = 'DESPACHO'
  and not exists (select 1 from public.envios_venta e where e.documento_inventario_id = d.id);

insert into public.envio_venta_lineas (envio_id, linea, producto_id, producto_codigo, descripcion, cantidad, precio, total, lote, fecha_vencimiento, fecha_fabricacion)
select e.id, row_number() over (partition by e.id order by l.linea, l.id), l.producto_id, p.codigo::text, coalesce(p.nombre, 'PRODUCTO'),
       abs(l.cantidad), coalesce(l.precio_unitario, 0), coalesce(l.precio_total, abs(l.cantidad) * coalesce(l.precio_unitario, 0)), nullif(trim(l.lote), ''), l.fecha_vencimiento, l.fecha_fabricacion
from public.envios_venta e
join public.documento_inventario_lineas l on l.documento_id = e.documento_inventario_id
left join public.productos p on p.id = l.producto_id
where not exists (select 1 from public.envio_venta_lineas x where x.envio_id = e.id);

-- Total del envío según sus líneas cuando el documento no traía valor.
update public.envios_venta e set total = s.t
from (select envio_id, sum(total) t from public.envio_venta_lineas group by envio_id) s
where s.envio_id = e.id and e.documento_inventario_id is not null and coalesce(e.total, 0) = 0;


-- Moneda de los envíos nuevos (script 219).
update public.envios_venta e set moneda_id = (select m.id from public.monedas m where upper(m.iso) = 'GTQ' order by m.id limit 1) where e.moneda_id is null;

notify pgrst, 'reload schema';

-- Lote del 18-11 al 30-11-2026 de la organización 3 («Informacion Futura del 18-11-2026 al 30-11-2026»): mismo proceso del script 244, solo con los registros de este lote.
-- Script 359 · parte 2 de 2 · Kardex del sistema anterior del 18-11-2026 al 30-11-2026 (ACT_INVENTARIO_MEDICAMENTOS.xls, 154 movimientos), con la lógica del script 147.
-- Organización 3: Futura Farma (1) y Mavisa (2). Continúa el kardex del script 147: cada movimiento se identifica por empresa, bodega, producto y REGISTRO.
-- Las facturas (238) y notas de compras (243) migradas no mueven inventario: su salida o entrada es la de este kardex.
-- Un movimiento de un producto que no existe en la empresa no se carga (los productos nuevos de este lote se crean antes, en el script de productos).
-- Se ejecuta después del script 147 (documentos). Si el movimiento ya existe (empresa + bodega + producto + registro), se actualiza.
-- La cantidad lleva el signo de su tipo de movimiento (+ entrada / − salida).
-- Al final van 0 saldos iniciales (registro 0) para que la existencia sea la del sistema anterior.
insert into public.inventario_movimientos (organizacion_id, localidad_id, producto_id, bodega_id, fecha, cantidad, costo_unitario, origen, lote, fecha_vencimiento, usuario, creado_en,
  tipo_movimiento, registro_anterior, no_doc_anterior, linea_anterior, documento_fisico, observaciones, existencias_anterior, existencia_acumulada, existencia_lote, costo_total, costo_movimiento,
  costo_promedio, estado_anterior, fecha_movimiento, fecha_fabricacion, origen_anterior)
select l.organizacion_id, l.id, p.id, b.id, v.fdoc::date, t.tipo_operacion * coalesce(v.cant, 0), coalesce(v.cu, 0), public.origen_tipo_movimiento(v.tipo), nullif(trim(v.lote), ''), v.fvenc::date, v.usr,
  coalesce((v.fmov::timestamp at time zone 'America/Guatemala'), now()), v.tipo, v.reg, v.nodoc, v.linea, trim(v.docf), v.obs, v.exi, v.exa, v.exl, v.ct, v.cmov, v.cprom, v.est, (v.fmov::timestamp at time zone 'America/Guatemala'), v.ffab::date, 'MIGRADO'
from (values
(1::integer, 2::integer, 136::integer, 9::integer, 3::integer, 145::integer, 1::integer, '2026-11-25 11:38:41'::text, 50::numeric, 0::numeric, 'MOVIMIENTO AUTOMATICO DE: INGRESO'::text, 'KER'::text, 24.4916::numeric, 1224.58::numeric, 'IP0C2264'::text, '2028-03-29 00:00:00'::text, '145'::text, 50::numeric, 50::numeric, 1224.58::numeric, 24.4916::numeric, 'V'::text, '2026-11-25 11:39:11'::text, '2026-05-29 00:00:00'::text),
(1,2,136,10,19,5984,1,'2026-11-25 00:00:00',50,50,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',24.4916,0,'IP0C2264','2028-03-29 00:00:00','FE-2970',0,0,1224.58,24.4916,'V','2026-11-25 11:44:49','2026-05-29 00:00:00'),
(1,2,136,15,3,148,1,'2026-11-27 11:07:08',5,0,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',24.4916,122.458,'IP0C2265','2028-03-29 00:00:00','148',5,5,122.458,24.4916,'V','2026-11-27 11:14:07','2026-05-29 00:00:00'),
(1,2,136,16,19,5986,1,'2026-11-27 00:00:00',5,5,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',24.4916,0,'IP0C2265','2028-03-29 00:00:00','FE-2972',0,0,122.458,24.4916,'V','2026-11-27 11:15:24','2026-05-29 00:00:00'),
(1,2,136,14,40,148,1,'2026-11-27 11:07:08',5,5,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',24.4916,0,'IP0C2264','2028-03-29 00:00:00','148',0,0,122.458,24.4916,'V','2026-11-27 11:12:44','2026-05-29 00:00:00'),
(1,2,136,13,3,148,1,'2026-11-27 11:07:08',5,0,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',24.4916,122.458,'IP0C2264','2028-03-29 00:00:00','148',5,5,122.458,24.4916,'V','2026-11-27 11:07:43','2026-05-29 00:00:00'),
(1,2,136,12,19,5985,1,'2026-11-25 00:00:00',50,50,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',24.4916,0,'IP0C2264','2028-03-29 00:00:00','FE-2971',0,0,1224.58,24.4916,'V','2026-11-25 13:57:17','2026-05-29 00:00:00'),
(1,2,136,11,3,147,1,'2026-11-25 13:54:13',50,0,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',24.4916,1224.58,'IP0C2264','2028-03-29 00:00:00','147',50,50,1224.58,24.4916,'V','2026-11-25 13:54:34','2026-05-29 00:00:00'),
(1,2,140,103,3,144,1,'2026-11-18 09:28:11',20,5,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',50.9502,1273.755,'TPS-030','2027-10-31 00:00:00','144',25,25,1019.004,50.9502,'V','2026-11-18 09:30:32','2025-10-31 00:00:00'),
(1,2,140,101,19,5977,1,'2026-11-18 00:00:00',100,155,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',50.9502,2802.261,'TPS-032','2028-02-25 00:00:00','FE-2963',55,0,5095.02,50.9502,'V','2026-11-18 09:01:53','2026-02-25 00:00:00'),
(1,2,140,102,19,5977,2,'2026-11-18 00:00:00',50,55,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',50.9502,254.751,'TPS-030','2027-10-31 00:00:00','FE-2963',5,5,2547.51,50.9502,'V','2026-11-18 09:01:53','2025-10-31 00:00:00'),
(1,2,152,79,1,515,1,'2026-11-25 00:00:00',446,169,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',221.48,137711.9509,'ET0I2261','2028-09-23 00:00:00','1790461957',615,600,98780.08,223.9219,'V','2026-11-25 09:07:32','2026-09-23 00:00:00'),
(1,2,152,84,19,5987,1,'2026-11-30 00:00:00',25,194,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',226.262,38238.278,'ET0I2261','2028-09-23 00:00:00','FE-2973',169,154,5656.55,226.262,'V','2026-11-30 13:58:30','2026-09-23 00:00:00'),
(1,2,152,83,1,517,1,'2026-11-30 00:00:00',25,169,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',286.08,43894.8308,'ET0I2261','2028-09-23 00:00:00','3233104387',194,179,7152,226.262,'V','2026-11-30 11:50:27','2026-09-23 00:00:00'),
(1,2,152,82,19,5983,1,'2026-11-25 00:00:00',150,319,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',217.4132,36742.8308,'ET0I2261','2028-09-23 00:00:00','FE-2969',169,154,32611.98,217.4132,'V','2026-11-25 09:43:24','2026-09-23 00:00:00'),
(1,2,152,81,1,516,1,'2026-11-25 00:00:00',150,169,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',210.08,69354.8011,'ET0I2261','2028-09-23 00:00:00','4030025576',319,304,31512,217.4132,'V','2026-11-25 09:36:22','2026-09-23 00:00:00'),
(1,2,152,80,19,5982,1,'2026-11-25 00:00:00',446,615,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',223.9219,37842.8011,'ET0I2261','2028-09-23 00:00:00','FE-2968',169,154,99869.1674,223.9219,'V','2026-11-25 09:19:28','2026-09-23 00:00:00'),
(1,2,155,59,19,5978,1,'2026-11-18 00:00:00',20,20,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',48.8,0,'LBC-036','2027-08-30 00:00:00','FE-2964',0,0,976,48.8,'V','2026-11-18 10:55:15','2025-08-30 00:00:00'),
(1,2,155,58,3,144,1,'2026-11-18 09:28:11',20,0,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',48.8,976,'LBC-036','2027-08-30 00:00:00','144',20,20,976,48.8,'V','2026-11-18 10:44:25','2025-08-30 00:00:00'),
(1,2,156,36,19,5981,1,'2026-11-23 00:00:00',1,1,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',3100,0,'260120AV','2028-01-31 00:00:00','FE-2967',0,0,3100,3100,'V','2026-11-23 13:32:49','2026-01-31 00:00:00'),
(1,2,156,34,19,5980,1,'2026-11-23 00:00:00',1,1,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',3100,0,'260120AV','2028-01-31 00:00:00','FE-2966',0,0,3100,3100,'V','2026-11-23 13:03:05','2026-01-31 00:00:00'),
(1,2,156,33,1,513,1,'2026-11-23 00:00:00',1,0,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',3100,3100,'260120AV','2028-01-31 00:00:00','325011580',1,1,3100,3100,'V','2026-11-23 13:02:11','2026-01-31 00:00:00'),
(1,2,156,35,1,514,1,'2026-11-23 00:00:00',1,0,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',3100,3100,'260120AV','2028-01-31 00:00:00','3671408902',1,1,3100,3100,'V','2026-11-23 13:32:21','2026-01-31 00:00:00'),
(1,2,156,37,1,518,1,'2026-11-30 00:00:00',91,0,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',2845.32,258924.12,'260120AV','2028-01-31 00:00:00','2478458639',91,91,258924.12,2845.32,'V','2026-11-30 11:56:04','2026-01-31 00:00:00'),
(1,3,142,138,19,5979,1,'2026-11-18 00:00:00',5,3743,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',31.2,116625.6,'ADS107DX25','2028-05-31 00:00:00','FE-2965',3738,3738,156,31.2,'V','2026-11-18 14:00:52','2026-05-15 00:00:00'),
(1,4,136,129,4,148,1,'2026-11-27 11:07:08',5,17157,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',6.8,116633.6,'IP0C2264','2028-03-29 00:00:00','148',17152,1244,34,6.8,'V','2026-11-27 11:07:43','2026-05-29 00:00:00'),
(1,4,136,127,4,145,1,'2026-11-25 11:38:41',50,17257,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',6.8,117007.6,'IP0C2264','2028-03-29 00:00:00','145',17207,1299,340,6.8,'V','2026-11-25 11:39:11','2026-05-29 00:00:00'),
(1,4,136,128,4,147,1,'2026-11-25 13:54:13',50,17207,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',6.8,116667.6,'IP0C2264','2028-03-29 00:00:00','147',17157,1249,340,6.8,'V','2026-11-25 13:54:34','2026-05-29 00:00:00'),
(1,4,136,131,4,148,1,'2026-11-27 11:07:08',5,17157,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',6.8,116633.6,'IP0C2265','2028-03-29 00:00:00','148',17152,8083,34,6.8,'V','2026-11-27 11:14:07','2026-05-29 00:00:00'),
(1,4,136,130,41,148,1,'2026-11-27 11:07:08',5,17152,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',6.8,116667.6,'IP0C2264','2028-03-29 00:00:00','148',17157,1249,34,6.8,'V','2026-11-27 11:12:44','2026-05-29 00:00:00'),
(1,4,139,113,19,5988,1,'2026-11-30 00:00:00',6000,38587,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',4.8,156417.6,'MP0B0265','2028-02-28 00:00:00','FE-2974',32587,32587,28800,4.8,'V','2026-11-30 14:50:45','2026-05-29 00:00:00'),
(1,5,140,340,4,144,1,'2026-11-18 09:28:11',20,724,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',7.28,5125.12,'TPS-030','2027-10-31 00:00:00','144',704,704,145.6,7.28,'V','2026-11-18 09:30:32','2025-10-31 00:00:00'),
(1,5,155,79,4,146,1,'2026-11-25 13:00:02',822,1845,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',48.8,49922.4,'LBC-032','2026-08-31 00:00:00','146',1023,0,40113.6,48.8,'V','2026-11-25 13:52:44','2024-11-01 00:00:00'),
(1,5,155,80,4,146,2,'2026-11-25 13:00:02',185,1023,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',48.8,40894.4,'LBC-031','2026-08-31 00:00:00','146',838,0,9028,48.8,'V','2026-11-25 13:52:44','2024-11-01 00:00:00'),
(1,5,155,78,4,144,1,'2026-11-18 09:28:11',20,1865,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',48.8,90036,'LBC-036','2027-08-30 00:00:00','144',1845,838,976,48.8,'V','2026-11-18 10:44:25','2025-08-30 00:00:00'),
(1,9,155,3,3,146,1,'2026-11-25 13:00:02',822,28,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',48.8,41480,'LBC-032','2026-08-31 00:00:00','146',850,822,40113.6,48.8,'V','2026-11-25 13:52:44','2024-11-01 00:00:00'),
(1,9,155,4,3,146,2,'2026-11-25 13:00:02',185,850,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',48.8,50508,'LBC-031','2026-08-31 00:00:00','146',1035,185,9028,48.8,'V','2026-11-25 13:52:44','2024-11-01 00:00:00'),
(2,1,13,457,19,7419,2,'2026-11-20 00:00:00',25,1240,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',15.1999,18467.8785,'F250013','2028-10-20 00:00:00','FE-7384',1215,525,379.9975,15.1999,'V','2026-11-20 12:57:37','2025-10-20 00:00:00'),
(2,1,13,455,20,7410,6,'2026-11-19 00:00:00',50,1240,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',15.1999,19607.871,'F250013','2028-10-20 00:00:00','FE-7375',1290,600,759.995,15.1999,'V','2026-11-19 15:26:26','2025-10-20 00:00:00'),
(2,1,13,454,19,7410,6,'2026-11-19 00:00:00',50,1290,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',15.1999,18847.876,'F250013','2028-10-20 00:00:00','FE-7375',1240,550,759.995,15.1999,'V','2026-11-19 14:18:00','2025-10-20 00:00:00'),
(2,1,13,456,19,7413,6,'2026-11-19 00:00:00',50,1290,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',15.1999,18847.876,'F250013','2028-10-20 00:00:00','FE-7378',1240,550,759.995,15.1999,'V','2026-11-19 15:27:17','2025-10-20 00:00:00'),
(2,1,14,412,19,7441,1,'2026-11-26 00:00:00',100,3274,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8041,21596.2134,'F260021','2029-02-18 00:00:00','FE-7406',3174,1425,680.41,6.8041,'V','2026-11-26 09:03:34','2026-02-18 00:00:00'),
(2,1,22,648,19,7444,1,'2026-11-27 00:00:00',303,1553,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',25,31250,'S260491','2028-04-08 00:00:00','FE-7409',1250,697,7575,25,'V','2026-11-27 07:35:07','2026-04-08 00:00:00'),
(2,1,22,646,19,7412,1,'2026-11-19 00:00:00',12,1665,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',25,41325,'S260485','2028-04-06 00:00:00','FE-7377',1653,259,300,25,'V','2026-11-19 14:59:48','2026-04-06 00:00:00'),
(2,1,22,645,20,7409,1,'2026-11-19 00:00:00',12,1653,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',25,41625,'S260485','2028-04-06 00:00:00','FE-7374',1665,271,300,25,'V','2026-11-19 14:58:53','2026-04-06 00:00:00'),
(2,1,22,647,19,7434,1,'2026-11-24 00:00:00',100,1653,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',25,38825,'S260485','2028-04-06 00:00:00','FE-7399',1553,159,2500,25,'V','2026-11-24 14:03:56','2026-04-06 00:00:00'),
(2,1,22,644,19,7409,1,'2026-11-19 00:00:00',12,1665,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',25,41325,'S260485','2028-04-06 00:00:00','FE-7374',1653,259,300,25,'V','2026-11-19 12:11:40','2026-04-06 00:00:00'),
(2,1,24,42,19,7405,1,'2026-11-18 00:00:00',2,61,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',89.2781,5267.4079,'N260123','2028-01-27 00:00:00','FE-7370',59,59,178.5562,89.2781,'V','2026-11-18 15:41:14','2026-01-27 00:00:00'),
(2,1,25,316,19,7407,1,'2026-11-19 00:00:00',50,1000,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',14,13300,'K260061','2028-08-28 00:00:00','FE-7372',950,950,700,14,'V','2026-11-19 12:09:14','2026-08-28 00:00:00'),
(2,1,25,317,19,7440,2,'2026-11-26 00:00:00',50,950,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',14,12600,'K260061','2028-08-28 00:00:00','FE-7405',900,900,700,14,'V','2026-11-26 08:18:25','2026-08-28 00:00:00'),
(2,1,27,512,19,7420,2,'2026-11-20 00:00:00',144,2679,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',24.9404,63223.914,'A260117','2028-01-27 00:00:00','FE-7385',2535,0,3591.4176,24.9404,'V','2026-11-20 14:13:40','2026-01-27 00:00:00'),
(2,1,27,515,19,7428,1,'2026-11-24 00:00:00',300,1669,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',24.9404,34143.4076,'A260577','2028-05-15 00:00:00','FE-7393',1369,1369,7482.12,24.9404,'V','2026-11-24 14:07:06','2026-05-15 00:00:00'),
(2,1,27,514,19,7426,2,'2026-11-24 00:00:00',10,1679,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',24.9404,41625.5276,'A260577','2028-05-15 00:00:00','FE-7391',1669,1669,249.404,24.9404,'V','2026-11-24 12:59:14','2026-05-15 00:00:00'),
(2,1,27,513,19,7420,3,'2026-11-20 00:00:00',856,2535,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',24.9404,41874.9316,'A260577','2028-05-15 00:00:00','FE-7385',1679,1679,21348.9824,24.9404,'V','2026-11-20 14:13:40','2026-05-15 00:00:00'),
(2,1,27,516,19,7446,1,'2026-11-27 00:00:00',5,1369,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',24.9404,34018.7056,'A260577','2028-05-15 00:00:00','FE-7411',1364,1364,124.702,24.9404,'V','2026-11-27 11:09:41','2026-05-15 00:00:00'),
(2,1,28,423,19,7434,3,'2026-11-24 00:00:00',40,18992,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.8786,433595.2272,'C250047','2028-03-06 00:00:00','FE-7399',18952,11096,915.144,22.8786,'V','2026-11-24 14:03:56','2025-03-06 00:00:00'),
(2,1,30,696,19,7422,4,'2026-11-20 00:00:00',500,9286,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',12.5276,110067.4936,'C250098','2028-05-30 00:00:00','FE-7387',8786,4286,6263.8,12.5276,'V','2026-11-20 14:21:51','2025-05-30 00:00:00'),
(2,1,35,258,19,7426,4,'2026-11-24 00:00:00',10,1960,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6,11700,'L250176','2028-09-30 00:00:00','FE-7391',1950,1950,60,6,'V','2026-11-24 12:59:14','2025-09-30 00:00:00'),
(2,1,40,939,19,7401,1,'2026-11-18 00:00:00',30,3875,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',8.9994,34602.693,'K260064','2029-09-03 00:00:00','FE-7366',3845,3840,269.982,8.9994,'V','2026-11-18 09:07:20','2026-09-03 00:00:00'),
(2,1,40,941,19,7407,3,'2026-11-19 00:00:00',50,3815,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',8.9994,33882.741,'K260064','2029-09-03 00:00:00','FE-7372',3765,3760,449.97,8.9994,'V','2026-11-19 12:09:14','2026-09-03 00:00:00'),
(2,1,40,942,19,7419,1,'2026-11-20 00:00:00',50,3765,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',8.9994,33432.771,'K260064','2029-09-03 00:00:00','FE-7384',3715,3710,449.97,8.9994,'V','2026-11-20 12:57:37','2026-09-03 00:00:00'),
(2,1,40,940,19,7408,1,'2026-11-19 00:00:00',30,3845,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',8.9994,34332.711,'K260064','2029-09-03 00:00:00','FE-7373',3815,3810,269.982,8.9994,'V','2026-11-19 12:08:19','2026-09-03 00:00:00'),
(2,1,41,214,19,7422,6,'2026-11-20 00:00:00',200,2211,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',10.7,21517.7,'N250970','2028-11-18 00:00:00','FE-7387',2011,2011,2140,10.7,'V','2026-11-20 14:21:51','2025-11-18 00:00:00'),
(2,1,41,213,19,7413,7,'2026-11-19 00:00:00',10,2221,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',10.7,23657.7,'N250970','2028-11-18 00:00:00','FE-7378',2211,2211,107,10.7,'V','2026-11-19 15:27:17','2025-11-18 00:00:00'),
(2,1,51,324,19,7410,1,'2026-11-19 00:00:00',1000,3865,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.05,14468.25,'F260002','2029-01-04 00:00:00','FE-7375',2865,2850,5050,5.05,'V','2026-11-19 14:18:00','2026-01-04 00:00:00'),
(2,1,51,329,19,7449,1,'2026-11-30 00:00:00',200,2565,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.05,11943.25,'F260002','2029-01-04 00:00:00','FE-7414',2365,2350,1010,5.05,'V','2026-11-30 10:33:43','2026-01-04 00:00:00'),
(2,1,51,323,19,7402,2,'2026-11-18 00:00:00',100,3965,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.05,19518.25,'F260002','2029-01-04 00:00:00','FE-7367',3865,3850,505,5.05,'V','2026-11-18 09:08:59','2026-01-04 00:00:00'),
(2,1,51,325,20,7410,1,'2026-11-19 00:00:00',1000,2865,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',5.05,19518.25,'F260002','2029-01-04 00:00:00','FE-7375',3865,3850,5050,5.05,'V','2026-11-19 15:26:26','2026-01-04 00:00:00'),
(2,1,51,327,19,7432,1,'2026-11-24 00:00:00',250,2865,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.05,13205.75,'F260002','2029-01-04 00:00:00','FE-7397',2615,2600,1262.5,5.05,'V','2026-11-24 13:56:17','2026-01-04 00:00:00'),
(2,1,51,326,19,7413,1,'2026-11-19 00:00:00',1000,3865,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.05,14468.25,'F260002','2029-01-04 00:00:00','FE-7378',2865,2850,5050,5.05,'V','2026-11-19 15:27:17','2026-01-04 00:00:00'),
(2,1,51,322,19,7401,2,'2026-11-18 00:00:00',100,4065,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.05,20023.25,'F260002','2029-01-04 00:00:00','FE-7366',3965,3950,505,5.05,'V','2026-11-18 09:07:20','2026-01-04 00:00:00'),
(2,1,51,328,19,7433,1,'2026-11-24 00:00:00',50,2615,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.05,12953.25,'F260002','2029-01-04 00:00:00','FE-7398',2565,2550,252.5,5.05,'V','2026-11-24 13:57:26','2026-01-04 00:00:00'),
(2,1,155,407,19,7406,1,'2026-11-19 00:00:00',100,8479,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,57154.8348,'L260063','2029-07-02 00:00:00','FE-7371',8379,979,682.12,6.8212,'V','2026-11-19 11:32:38','2026-07-02 00:00:00'),
(2,1,155,406,19,7402,3,'2026-11-18 00:00:00',100,8579,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,57836.9548,'L260063','2029-07-02 00:00:00','FE-7367',8479,1079,682.12,6.8212,'V','2026-11-18 09:08:59','2026-07-02 00:00:00'),
(2,1,155,413,19,7439,1,'2026-11-26 00:00:00',200,7179,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,47605.1548,'L260064','2029-07-04 00:00:00','FE-7404',6979,179,1364.24,6.8212,'V','2026-11-26 07:14:57','2026-07-04 00:00:00'),
(2,1,155,412,19,7436,2,'2026-11-25 00:00:00',221,7400,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,48969.3948,'L260064','2029-07-04 00:00:00','FE-7401',7179,379,1507.4852,6.8212,'V','2026-11-25 11:27:27','2026-07-04 00:00:00'),
(2,1,155,411,19,7436,1,'2026-11-25 00:00:00',179,7579,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,50476.88,'L260063','2029-07-02 00:00:00','FE-7401',7400,0,1220.9948,6.8212,'V','2026-11-25 11:27:27','2026-07-02 00:00:00'),
(2,1,155,410,19,7431,1,'2026-11-24 00:00:00',100,7679,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,51697.8748,'L260063','2029-07-02 00:00:00','FE-7396',7579,179,682.12,6.8212,'V','2026-11-24 13:54:48','2026-07-02 00:00:00'),
(2,1,155,409,19,7430,1,'2026-11-24 00:00:00',200,7879,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,52379.9948,'L260063','2029-07-02 00:00:00','FE-7395',7679,279,1364.24,6.8212,'V','2026-11-24 13:52:23','2026-07-02 00:00:00'),
(2,1,155,408,19,7422,2,'2026-11-20 00:00:00',500,8379,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,53744.2348,'L260063','2029-07-02 00:00:00','FE-7387',7879,479,3410.6,6.8212,'V','2026-11-20 14:21:51','2026-07-02 00:00:00'),
(2,1,158,258,19,7431,4,'2026-11-24 00:00:00',100,10998,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',2.1997,23972.3306,'A260531','2028-05-18 00:00:00','FE-7396',10898,2199,219.97,2.1997,'V','2026-11-24 13:54:48','2026-05-18 00:00:00'),
(2,1,158,259,19,7445,1,'2026-11-27 00:00:00',20,10898,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',2.1997,23928.3366,'A260531','2028-05-18 00:00:00','FE-7410',10878,2179,43.994,2.1997,'V','2026-11-27 10:03:10','2026-05-18 00:00:00'),
(2,1,161,414,19,7410,3,'2026-11-19 00:00:00',500,20824,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4938,30359.9912,'A260552','2028-05-09 00:00:00','FE-7375',20324,10200,746.9,1.4938,'V','2026-11-19 14:18:00','2026-05-09 00:00:00'),
(2,1,161,417,19,7422,3,'2026-11-20 00:00:00',1000,20324,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4938,28866.1912,'A260552','2028-05-09 00:00:00','FE-7387',19324,9200,1493.8,1.4938,'V','2026-11-20 14:21:51','2026-05-09 00:00:00'),
(2,1,161,418,19,7431,3,'2026-11-24 00:00:00',100,19324,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4938,28716.8112,'A260418','2028-04-21 00:00:00','FE-7396',19224,21,149.38,1.4938,'V','2026-11-24 13:54:48','2026-04-21 00:00:00'),
(2,1,161,416,19,7413,3,'2026-11-19 00:00:00',500,20824,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4938,30359.9912,'A260552','2028-05-09 00:00:00','FE-7378',20324,10200,746.9,1.4938,'V','2026-11-19 15:27:17','2026-05-09 00:00:00'),
(2,1,161,415,20,7410,3,'2026-11-19 00:00:00',500,20324,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',1.4938,31106.8912,'A260552','2028-05-09 00:00:00','FE-7375',20824,10700,746.9,1.4938,'V','2026-11-19 15:26:26','2026-05-09 00:00:00'),
(2,1,162,271,20,7448,2,'2026-11-30 00:00:00',10,3059,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',19.9126,61111.7694,'N260235','2029-02-15 00:00:00','FE-7413',3069,569,199.126,19.9126,'V','2026-11-30 10:31:46','2026-02-15 00:00:00'),
(2,1,162,270,19,7448,2,'2026-11-30 00:00:00',10,3069,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',19.9126,60912.6434,'N260235','2029-02-15 00:00:00','FE-7413',3059,559,199.126,19.9126,'V','2026-11-30 09:11:46','2026-02-15 00:00:00'),
(2,1,162,272,19,7449,3,'2026-11-30 00:00:00',10,3069,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',19.9126,60912.6434,'N260235','2029-02-15 00:00:00','FE-7414',3059,559,199.126,19.9126,'V','2026-11-30 10:33:43','2026-02-15 00:00:00'),
(2,1,164,190,19,7448,1,'2026-11-30 00:00:00',100,4269,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',3.4,14174.6,'A250751','2028-10-24 00:00:00','FE-7413',4169,1468,340,3.4,'V','2026-11-30 09:11:46','2025-10-24 00:00:00'),
(2,1,164,191,20,7448,1,'2026-11-30 00:00:00',100,4169,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',3.4,14514.6,'A250751','2028-10-24 00:00:00','FE-7413',4269,1568,340,3.4,'V','2026-11-30 10:31:46','2025-10-24 00:00:00'),
(2,1,164,188,19,7440,1,'2026-11-26 00:00:00',100,4389,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',3.4,14582.6,'A250751','2028-10-24 00:00:00','FE-7405',4289,1588,340,3.4,'V','2026-11-26 08:18:25','2025-10-24 00:00:00'),
(2,1,164,187,19,7422,1,'2026-11-20 00:00:00',400,4789,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',3.4,14922.6,'A250751','2028-10-24 00:00:00','FE-7387',4389,1688,1360,3.4,'V','2026-11-20 14:21:51','2025-10-24 00:00:00'),
(2,1,164,189,19,7442,1,'2026-11-26 00:00:00',20,4289,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',3.4,14514.6,'A250751','2028-10-24 00:00:00','FE-7407',4269,1568,68,3.4,'V','2026-11-26 14:21:42','2025-10-24 00:00:00'),
(2,1,164,192,19,7449,2,'2026-11-30 00:00:00',130,4269,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',3.4,14072.6,'A250751','2028-10-24 00:00:00','FE-7414',4139,1438,442,3.4,'V','2026-11-30 10:33:43','2025-10-24 00:00:00'),
(2,1,165,167,19,7431,2,'2026-11-24 00:00:00',100,3856,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.6534,6210.1704,'A260250','2029-02-24 00:00:00','FE-7396',3756,650,165.34,1.6534,'V','2026-11-24 13:54:48','2026-02-24 00:00:00'),
(2,1,165,168,19,7445,3,'2026-11-27 00:00:00',10,3756,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.6534,6193.6364,'A250793','2028-10-05 00:00:00','FE-7410',3746,96,16.534,1.6534,'V','2026-11-27 10:03:10','2025-10-05 00:00:00'),
(2,1,165,166,1,318,1,'2026-11-17 00:00:00',1000,2856,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',1.7,6375.5576,'A260356','2029-03-21 00:00:00','1113214263',3856,1000,1700,1.6534,'V','2026-11-18 09:10:01','2026-03-21 00:00:00'),
(2,1,167,402,19,7447,1,'2026-11-27 00:00:00',100,33721,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.8,60517.8,'A260393','2029-04-08 00:00:00','FE-7412',33621,12480,180,1.8,'V','2026-11-27 12:11:16','2026-04-08 00:00:00'),
(2,1,167,398,19,7420,1,'2026-11-20 00:00:00',2000,40921,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.8,70057.8,'A260393','2029-04-08 00:00:00','FE-7385',38921,17780,3600,1.8,'V','2026-11-20 14:13:40','2026-04-08 00:00:00'),
(2,1,167,400,19,7439,2,'2026-11-26 00:00:00',200,36921,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.8,66097.8,'A260393','2029-04-08 00:00:00','FE-7404',36721,15580,360,1.8,'V','2026-11-26 07:14:57','2026-04-08 00:00:00'),
(2,1,167,397,19,7414,1,'2026-11-20 00:00:00',220,41141,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.8,73657.8,'A260393','2029-04-08 00:00:00','FE-7379',40921,19780,396,1.8,'V','2026-11-20 08:13:36','2026-04-08 00:00:00'),
(2,1,167,401,19,7443,1,'2026-11-26 00:00:00',3000,36721,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.8,60697.8,'A260393','2029-04-08 00:00:00','FE-7408',33721,12580,5400,1.8,'V','2026-11-26 15:01:06','2026-04-08 00:00:00'),
(2,1,167,399,19,7425,1,'2026-11-24 00:00:00',2000,38921,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.8,66457.8,'A260393','2029-04-08 00:00:00','FE-7390',36921,15780,3600,1.8,'V','2026-11-24 11:43:30','2026-04-08 00:00:00'),
(2,1,170,175,19,7410,5,'2026-11-19 00:00:00',300,8425,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.3,10562.5,'A260093','2028-01-24 00:00:00','FE-7375',8125,8125,390,1.3,'V','2026-11-19 14:18:00','2026-01-24 00:00:00'),
(2,1,170,176,20,7410,5,'2026-11-19 00:00:00',300,8125,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',1.3,10952.5,'A260093','2028-01-24 00:00:00','FE-7375',8425,8425,390,1.3,'V','2026-11-19 15:26:26','2026-01-24 00:00:00'),
(2,1,170,178,19,7445,2,'2026-11-27 00:00:00',10,8125,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.3,10549.5,'A260093','2028-01-24 00:00:00','FE-7410',8115,8115,13,1.3,'V','2026-11-27 10:03:10','2026-01-24 00:00:00'),
(2,1,170,177,19,7413,5,'2026-11-19 00:00:00',300,8425,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.3,10562.5,'A260093','2028-01-24 00:00:00','FE-7378',8125,8125,390,1.3,'V','2026-11-19 15:27:17','2026-01-24 00:00:00'),
(2,1,171,35,19,7437,1,'2026-11-25 00:00:00',200,280,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6,480,'L250184','2027-10-12 00:00:00','FE-7402',80,80,1200,6,'V','2026-11-25 14:02:41','2025-10-12 00:00:00'),
(2,1,172,182,19,7410,2,'2026-11-19 00:00:00',30,1305,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.9134,29214.585,'L260026','2029-03-24 00:00:00','FE-7375',1275,175,687.402,22.9134,'V','2026-11-19 14:18:00','2026-03-24 00:00:00'),
(2,1,172,183,20,7410,2,'2026-11-19 00:00:00',30,1275,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',22.9134,29901.987,'L260026','2029-03-24 00:00:00','FE-7375',1305,205,687.402,22.9134,'V','2026-11-19 15:26:26','2026-03-24 00:00:00'),
(2,1,172,185,19,7422,5,'2026-11-20 00:00:00',100,1275,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.9134,26923.245,'L260026','2029-03-24 00:00:00','FE-7387',1175,75,2291.34,22.9134,'V','2026-11-20 14:21:51','2026-03-24 00:00:00'),
(2,1,172,184,19,7413,2,'2026-11-19 00:00:00',30,1305,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.9134,29214.585,'L260026','2029-03-24 00:00:00','FE-7378',1275,175,687.402,22.9134,'V','2026-11-19 15:27:17','2026-03-24 00:00:00'),
(2,1,182,179,19,7434,2,'2026-11-24 00:00:00',300,21025,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4967,31019.1075,'A260373','2029-03-29 00:00:00','FE-7399',20725,229,449.01,1.4967,'V','2026-11-24 14:03:56','2026-03-29 00:00:00'),
(2,1,182,178,19,7426,1,'2026-11-24 00:00:00',10,21035,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4967,31468.1175,'A260373','2029-03-29 00:00:00','FE-7391',21025,529,14.967,1.4967,'V','2026-11-24 12:59:14','2026-03-29 00:00:00'),
(2,1,182,175,19,7410,4,'2026-11-19 00:00:00',200,21235,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4967,31483.0845,'A260373','2029-03-29 00:00:00','FE-7375',21035,539,299.34,1.4967,'V','2026-11-19 14:18:00','2026-03-29 00:00:00'),
(2,1,182,176,20,7410,4,'2026-11-19 00:00:00',200,21035,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',1.4967,31782.4245,'A260373','2029-03-29 00:00:00','FE-7375',21235,739,299.34,1.4967,'V','2026-11-19 15:26:26','2026-03-29 00:00:00'),
(2,1,182,177,19,7413,4,'2026-11-19 00:00:00',200,21235,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4967,31483.0845,'A260373','2029-03-29 00:00:00','FE-7378',21035,539,299.34,1.4967,'V','2026-11-19 15:27:17','2026-03-29 00:00:00'),
(2,1,197,12,19,7421,1,'2026-11-20 00:00:00',30,120,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',10,900,'F250023','2027-11-12 00:00:00','FE-7386',90,70,300,10,'V','2026-11-20 14:17:17','2025-11-12 00:00:00'),
(2,1,198,56,19,7438,1,'2026-11-26 00:00:00',20,711,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',25,17275,'T260038','2028-03-14 00:00:00','FE-7403',691,516,500,25,'V','2026-11-26 07:10:43','2026-03-14 00:00:00'),
(2,1,198,55,19,7423,1,'2026-11-20 00:00:00',4,715,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',25,17775,'T260038','2028-03-14 00:00:00','FE-7388',711,536,100,25,'V','2026-11-20 14:32:57','2026-03-14 00:00:00'),
(2,1,207,19,19,7407,2,'2026-11-19 00:00:00',50,4243,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',12,50316,'N250911','2028-11-06 00:00:00','FE-7372',4193,2844,600,12,'V','2026-11-19 12:09:14','2025-11-06 00:00:00'),
(2,1,207,20,19,7417,1,'2026-11-20 00:00:00',50,4193,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',12,49716,'N250911','2028-11-06 00:00:00','FE-7382',4143,2794,600,12,'V','2026-11-20 12:49:08','2025-11-06 00:00:00'),
(2,1,207,18,19,7402,1,'2026-11-18 00:00:00',100,4343,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',12,50916,'N250911','2028-11-06 00:00:00','FE-7367',4243,2894,1200,12,'V','2026-11-18 09:08:59','2025-11-06 00:00:00'),
(2,1,207,22,19,7426,3,'2026-11-24 00:00:00',10,4093,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',12,48996,'N250911','2028-11-06 00:00:00','FE-7391',4083,2734,120,12,'V','2026-11-24 12:59:14','2025-11-06 00:00:00'),
(2,1,207,24,19,7445,4,'2026-11-27 00:00:00',10,3783,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',12,45276,'N250911','2028-11-06 00:00:00','FE-7410',3773,2424,120,12,'V','2026-11-27 10:03:10','2025-11-06 00:00:00'),
(2,1,207,23,19,7435,1,'2026-11-24 00:00:00',300,4083,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',12,45396,'N250911','2028-11-06 00:00:00','FE-7400',3783,2434,3600,12,'V','2026-11-24 14:04:59','2025-11-06 00:00:00'),
(2,1,207,21,19,7424,1,'2026-11-23 00:00:00',50,4143,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',12,49116,'N250911','2028-11-06 00:00:00','FE-7389',4093,2744,600,12,'V','2026-11-23 11:58:48','2025-11-06 00:00:00'),
(2,9,166,142,19,7404,1,'2026-11-18 00:00:00',200,1833,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5,8165,'EM40I2502','2027-08-31 00:00:00','FE-7369',1633,1133,1000,5,'V','2026-11-18 14:29:17','2025-03-01 00:00:00'),
(2,9,166,141,20,7403,1,'2026-11-18 00:00:00',200,1633,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',5,9165,'EM40I2502','2027-08-31 00:00:00','FE-7368',1833,1333,1000,5,'V','2026-11-18 14:17:39','2025-03-01 00:00:00'),
(2,9,166,140,19,7403,1,'2026-11-18 00:00:00',200,1833,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5,8165,'EM40I2502','2027-08-31 00:00:00','FE-7368',1633,1133,1000,5,'V','2026-11-18 14:13:57','2025-03-01 00:00:00'),
(2,9,166,144,19,7429,1,'2026-11-24 00:00:00',5,1613,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5,8040,'EM40I2502','2027-08-31 00:00:00','FE-7394',1608,1108,25,5,'V','2026-11-24 13:50:14','2025-03-01 00:00:00'),
(2,9,166,143,19,7418,2,'2026-11-20 00:00:00',20,1633,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5,8065,'EM40I2502','2027-08-31 00:00:00','FE-7383',1613,1113,100,5,'V','2026-11-20 12:56:07','2025-03-01 00:00:00'),
(2,9,174,172,19,7415,1,'2026-11-20 00:00:00',40,1695,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',4.3,7116.5,'260102','2028-12-31 00:00:00','FE-7380',1655,1655,172,4.3,'V','2026-11-20 09:04:59','2026-01-31 00:00:00'),
(2,9,174,171,19,7411,1,'2026-11-19 00:00:00',200,1895,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',4.3,7288.5,'260102','2028-12-31 00:00:00','FE-7376',1695,1695,860,4.3,'V','2026-11-19 14:19:12','2026-01-31 00:00:00'),
(2,9,178,88,20,7403,3,'2026-11-18 00:00:00',54,67,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',22.5207,2725.0047,'A0625225','2027-05-31 00:00:00','FE-7368',121,100,1216.1178,22.5207,'V','2026-11-18 14:17:39','2025-05-31 00:00:00'),
(2,9,178,87,20,7403,2,'2026-11-18 00:00:00',21,46,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',22.5207,1508.8869,'A062522505','2027-05-31 00:00:00','FE-7368',67,21,472.9347,22.5207,'V','2026-11-18 14:17:39','2025-05-31 00:00:00'),
(2,9,178,86,19,7403,3,'2026-11-18 00:00:00',54,100,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.5207,1035.9522,'A0625225','2027-05-31 00:00:00','FE-7368',46,46,1216.1178,22.5207,'V','2026-11-18 14:13:57','2025-05-31 00:00:00'),
(2,9,178,85,19,7403,2,'2026-11-18 00:00:00',21,121,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.5207,2252.07,'A062522505','2027-05-31 00:00:00','FE-7368',100,0,472.9347,22.5207,'V','2026-11-18 14:13:57','2025-05-31 00:00:00'),
(2,9,178,89,7,319,1,'2026-11-18 00:00:00',100,121,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',22,525.0047,'A0625225','2027-05-31 00:00:00','4184359422',21,0,2200,25.0002,'V','2026-11-18 14:25:54','2025-05-31 00:00:00'),
(2,9,178,91,19,7404,2,'2026-11-18 00:00:00',75,121,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.5207,1035.9522,'A062522505','2027-05-31 00:00:00','FE-7369',46,46,1689.0525,22.5207,'V','2026-11-18 14:29:17','2025-05-31 00:00:00'),
(2,9,178,90,1,319,1,'2026-11-18 00:00:00',100,21,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',22,2725.0042,'A062522505','2027-05-31 00:00:00','4184359422',121,121,2200,22.5207,'V','2026-11-18 14:26:11','2025-05-31 00:00:00'),
(2,9,178,84,1,319,1,'2026-11-18 00:00:00',100,21,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',22,2725,'A0625225','2027-05-31 00:00:00','4184359422',121,100,2200,22.5207,'V','2026-11-18 14:07:24','2025-05-31 00:00:00'),
(2,9,178,92,19,7418,1,'2026-11-20 00:00:00',46,46,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.5207,0,'A062522505','2027-05-31 00:00:00','FE-7383',0,0,1035.9522,22.5207,'V','2026-11-20 12:56:07','2025-05-31 00:00:00'),
(2,13,211,2,1,320,4,'2026-11-20 00:00:00',4,5,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',193.1518,1738.3661,'26E03D','2031-04-30 00:00:00','97994459',9,9,772.6071,193.1518,'V','2026-11-20 11:10:16',NULL),
(2,13,211,3,19,7416,1,'2026-11-20 00:00:00',9,9,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',193.1518,0,'26E03D','2031-04-30 00:00:00','FE-7381',0,0,1738.3662,193.1518,'V','2026-11-20 11:21:12',NULL),
(2,13,212,2,19,7416,3,'2026-11-20 00:00:00',5,5,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',193.1518,0,'25G03G','2030-06-30 00:00:00','FE-7381',0,0,965.759,193.1518,'V','2026-11-20 11:21:12',NULL),
(2,13,212,1,1,320,1,'2026-11-20 00:00:00',5,0,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',193.1518,965.7589,'25G03G','2030-06-30 00:00:00','97994459',5,5,965.7589,193.1518,'V','2026-11-20 11:10:16',NULL),
(2,13,213,2,19,7416,4,'2026-11-20 00:00:00',5,6,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',193.1518,193.1518,'26A26C','2030-12-30 00:00:00','FE-7381',1,1,965.759,193.1518,'V','2026-11-20 11:21:12',NULL),
(2,13,213,1,1,320,2,'2026-11-20 00:00:00',6,0,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',193.1518,1158.9107,'26A26C','2030-12-30 00:00:00','97994459',6,6,1158.9107,193.1518,'V','2026-11-20 11:10:16',NULL),
(2,13,214,2,1,320,3,'2026-11-20 00:00:00',5,5,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',193.1518,1931.5179,'25G21A','2030-06-30 00:00:00','97994459',10,10,965.7589,193.1518,'V','2026-11-20 11:10:16',NULL),
(2,13,214,3,19,7416,2,'2026-11-20 00:00:00',10,10,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',193.1518,0,'25G21A','2030-06-30 00:00:00','FE-7381',0,0,1931.518,193.1518,'V','2026-11-20 11:21:12',NULL),
(2,13,235,2,19,7427,1,'2026-11-24 00:00:00',3,6,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',110.0446,330.1338,'ZA28KBB5D','2028-05-27 00:00:00','FE-7392',3,3,330.1338,110.0446,'V','2026-11-24 13:00:44',NULL)
) as v(loc, bod, prod, reg, tipo, nodoc, linea, fdoc, cant, exi, obs, usr, cu, ct, lote, fvenc, docf, exa, exl, cmov, cprom, est, fmov, ffab)
join public.localidades l on l.correlativo = v.loc join public.organizaciones o on o.id = l.organizacion_id and o.codigo = 3
join public.bodegas b on b.localidad_id = l.id and b.codigo = v.bod
join public.productos p on p.localidad_id = l.id and p.codigo = v.prod
join public.tipos_movimiento_inventario t on t.codigo = v.tipo
on conflict (localidad_id, bodega_id, producto_id, registro_anterior) where registro_anterior is not null do update set
  fecha = excluded.fecha, cantidad = excluded.cantidad, costo_unitario = excluded.costo_unitario, origen = excluded.origen, lote = excluded.lote, fecha_vencimiento = excluded.fecha_vencimiento,
  usuario = excluded.usuario, tipo_movimiento = excluded.tipo_movimiento, no_doc_anterior = excluded.no_doc_anterior, linea_anterior = excluded.linea_anterior, documento_fisico = excluded.documento_fisico,
  observaciones = excluded.observaciones, existencias_anterior = excluded.existencias_anterior, existencia_acumulada = excluded.existencia_acumulada, existencia_lote = excluded.existencia_lote,
  costo_total = excluded.costo_total, costo_movimiento = excluded.costo_movimiento, costo_promedio = excluded.costo_promedio, estado_anterior = excluded.estado_anterior,
  fecha_movimiento = excluded.fecha_movimiento, fecha_fabricacion = excluded.fecha_fabricacion, origen_anterior = excluded.origen_anterior;

select count(*) as movimientos_migrados from public.inventario_movimientos where origen_anterior = 'MIGRADO';
