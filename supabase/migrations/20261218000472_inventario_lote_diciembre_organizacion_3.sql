-- Lote del 01-12 al 17-12-2026 de la organización 3 («Información Futura del 01-12-2026 al 17-12-2026»): mismo proceso del script 244, solo con los registros de este lote.
-- Script 472 · parte 1 de 2 · Inventario de la organización 3, lote del 01-12-2026 al 17-12-2026: traslados y despachos de medicamentos, con la lógica del script 147.
-- Archivos: ACT_TRASLADOS y ACT_DETALLE_TRASLADOS; ACT_DESPACHOS_MED, ACT_DETALLE_DESPACHOS_MED y ACT_SUBDETALLE_DESPACHOS_MED (costo de cada lote). El lote no trae ajustes.
-- Al final, cada despacho nuevo queda también como envío (Ventas › Envíos), igual que el script 160, en quetzales (script 219).
-- Ajustes por producto (0), ajustes por lotes (0), traslados (0) y despachos de medicamentos (1) con sus 1 líneas.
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
(2::integer, 'DESPACHO'::text, 19::integer, '2026-12-04 10:11:27'::text, 'OPERADO'::text, 8::integer, NULL::integer, NULL::integer, 'DISMINUIR'::text, 'MUESTRA BRONCONEMOX'::text, 'OLM'::text, '2026-12-04 10:12:14'::text, NULL::text, 'O'::text, '2026-12-04 10:12:14'::text, NULL::text, 'NO ASIGNADO'::text, 'N'::text, 0::numeric, 2::numeric, 'P'::text, 12::numeric, '2026-12-04 00:00:00'::text, 'O'::text, 42.1::numeric, 0::numeric, 1::numeric, 'S'::text, NULL::text, NULL::text, NULL::text, 42.1::numeric)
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
(2::integer, 'DESPACHO'::text, 19::integer, 1::integer, 71::integer, '12856'::text, NULL::text, '2028-09-30 00:00:00'::text, NULL::text, NULL::text, NULL::text, 1::numeric, 42.1::numeric, 42.1::numeric, 42.1::numeric, 6::numeric, NULL::text, 1::integer)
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

-- Lote del 01-12 al 17-12-2026 de la organización 3 («Información Futura del 01-12-2026 al 17-12-2026»): mismo proceso del script 244, solo con los registros de este lote.
-- Script 472 · parte 2 de 2 · Kardex del sistema anterior del 01-12-2026 al 17-12-2026 (ACT_INVENTARIO_MEDICAMENTOS.xls, 300 movimientos), con la lógica del script 147.
-- Organización 3: Futura Farma (1) y Mavisa (2). Continúa el kardex del script 147: cada movimiento se identifica por empresa, bodega, producto y REGISTRO.
-- Las facturas del script 470 migradas no mueven inventario: su salida o entrada es la de este kardex.
-- Un movimiento de un producto que no existe en la empresa no se carga.
-- Se ejecuta después del script 147 (documentos). Si el movimiento ya existe (empresa + bodega + producto + registro), se actualiza.
-- La cantidad lleva el signo de su tipo de movimiento (+ entrada / − salida).
-- Al final van 0 saldos iniciales (registro 0) para que la existencia sea la del sistema anterior.
-- Tipo 47: no viene en el catálogo del sistema anterior (llega hasta el 46). Sus 17 movimientos de este lote tienen cantidad 0 y dicen
-- «MOVIMIENTO AUTOMATICO DE:»: se crea sin efecto en la existencia (operación 0), solo si todavía no existe.
insert into public.tipos_movimiento_inventario (codigo, descripcion, siglas, tipo_operacion, clasificacion)
values (47, 'MOVIMIENTO AUTOMÁTICO (SISTEMA ANTERIOR)', 'MAU', 0, 'NUL') on conflict (codigo) do nothing;

insert into public.inventario_movimientos (organizacion_id, localidad_id, producto_id, bodega_id, fecha, cantidad, costo_unitario, origen, lote, fecha_vencimiento, usuario, creado_en,
  tipo_movimiento, registro_anterior, no_doc_anterior, linea_anterior, documento_fisico, observaciones, existencias_anterior, existencia_acumulada, existencia_lote, costo_total, costo_movimiento,
  costo_promedio, estado_anterior, fecha_movimiento, fecha_fabricacion, origen_anterior)
select l.organizacion_id, l.id, p.id, b.id, v.fdoc::date, t.tipo_operacion * coalesce(v.cant, 0), coalesce(v.cu, 0), public.origen_tipo_movimiento(v.tipo), nullif(trim(v.lote), ''), v.fvenc::date, v.usr,
  coalesce((v.fmov::timestamp at time zone 'America/Guatemala'), now()), v.tipo, v.reg, v.nodoc, v.linea, trim(v.docf), v.obs, v.exi, v.exa, v.exl, v.ct, v.cmov, v.cprom, v.est, (v.fmov::timestamp at time zone 'America/Guatemala'), v.ffab::date, 'MIGRADO'
from (values
(1::integer, 2::integer, 140::integer, 104::integer, 1::integer, 520::integer, 1::integer, '2026-11-30 00:00:00'::text, 500::numeric, 25::numeric, 'MOVIMIENTO AUTOMATICO DE: INGRESO'::text, 'KER'::text, 45::numeric, 23773.755::numeric, 'TPS-032'::text, '2028-02-25 00:00:00'::text, '2862563869'::text, 525::numeric, 500::numeric, 22500::numeric, 45.2833::numeric, 'V'::text, '2026-12-02 14:51:45'::text, '2026-04-25 00:00:00'::text),
(1,2,141,12,19,5999,1,'2026-12-04 00:00:00',225,376,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',124.9783,18871.7233,'20TCF-009','2028-05-01 00:00:00','FE-2985',151,1,28120.1175,124.9783,'V','2026-12-04 12:01:09','2026-05-01 00:00:00'),
(1,2,141,13,19,5999,2,'2026-12-04 00:00:00',150,151,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',124.9783,124.9783,'20TCF-010','2028-05-25 00:00:00','FE-2985',1,0,18746.745,124.9783,'V','2026-12-04 12:01:09','2026-05-25 00:00:00'),
(1,2,141,11,25,42,2,'2026-12-02 00:00:00',150,226,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',124.9783,46991.8408,'20TCF-010','2028-05-25 00:00:00','NC-70',376,150,18746.745,124.9783,'V','2026-12-03 16:18:45','2026-05-25 00:00:00'),
(1,2,141,10,25,42,1,'2026-12-02 00:00:00',225,1,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',124.9783,28245.0958,'20TCF-009','2028-05-01 00:00:00','NC-70',226,226,28120.1175,124.9783,'V','2026-12-03 16:18:45','2026-05-01 00:00:00'),
(1,2,152,90,20,6005,1,'2026-12-07 00:00:00',529,5,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',219.7547,117349.0098,'ET0I2261','2028-09-23 00:00:00','FE-2991',534,529,116250.2363,219.7547,'V','2026-12-07 07:50:16','2026-09-23 00:00:00'),
(1,2,152,96,19,6010,1,'2026-12-11 00:00:00',174,579,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',341.3691,138254.4855,'ET0I2261','2028-09-23 00:00:00','FE-2996',405,400,59398.2234,341.3691,'V','2026-12-11 14:47:54','2026-09-23 00:00:00'),
(1,2,152,88,1,523,1,'2026-12-07 00:00:00',375,159,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',221.48,117348.9945,'ET0I2261','2028-09-23 00:00:00','3100721163',534,529,83055,219.7547,'V','2026-12-07 07:43:53','2026-09-23 00:00:00'),
(1,2,152,87,19,6004,1,'2026-12-04 00:00:00',300,459,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',215.6855,34293.9945,'ET0I2261','2028-09-23 00:00:00','FE-2990',159,154,64705.65,215.6855,'V','2026-12-04 07:52:12','2026-09-23 00:00:00'),
(1,2,152,85,19,6001,1,'2026-12-03 00:00:00',10,169,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',226.262,35975.658,'ET0B1267','2028-02-27 00:00:00','FE-2987',159,5,2262.62,226.262,'V','2026-12-03 09:05:27','2026-03-27 00:00:00'),
(1,2,152,86,1,521,1,'2026-12-03 00:00:00',300,159,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',210.08,98999.658,'ET0I2261','2028-09-23 00:00:00','2102936183',459,454,63024,215.6855,'V','2026-12-03 11:38:51','2026-09-23 00:00:00'),
(1,2,152,97,19,6011,1,'2026-12-11 00:00:00',400,405,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',341.3691,1706.8455,'ET0I2261','2028-09-23 00:00:00','FE-2997',5,0,136547.64,341.3691,'V','2026-12-11 15:27:01','2026-09-23 00:00:00'),
(1,2,152,91,19,6006,1,'2026-12-07 00:00:00',529,534,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',219.7547,1098.7735,'ET0I2261','2028-09-23 00:00:00','FE-2992',5,0,116250.2363,219.7547,'V','2026-12-07 07:50:55','2026-09-23 00:00:00'),
(1,2,152,92,20,6006,1,'2026-12-07 00:00:00',529,5,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',219.7547,117349.0098,'ET0I2261','2028-09-23 00:00:00','FE-2992',534,529,116250.2363,219.7547,'V','2026-12-07 10:22:25','2026-09-23 00:00:00'),
(1,2,152,93,19,6007,1,'2026-12-07 00:00:00',529,534,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',219.7547,1098.7735,'ET0I2261','2028-09-23 00:00:00','FE-2993',5,0,116250.2363,219.7547,'V','2026-12-07 10:23:10','2026-09-23 00:00:00'),
(1,2,152,94,1,524,1,'2026-12-11 00:00:00',174,5,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',210.08,37652.6935,'ET0I2261','2028-09-23 00:00:00','1534477824',179,174,36553.92,210.3502,'V','2026-12-11 14:32:20','2026-09-23 00:00:00'),
(1,2,152,95,1,525,1,'2026-12-11 00:00:00',400,179,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',400,197652.6858,'ET0I2261','2028-09-23 00:00:00','3240972117',579,574,160000,341.3691,'V','2026-12-11 14:34:53','2026-09-23 00:00:00'),
(1,2,152,89,19,6005,1,'2026-12-07 00:00:00',529,534,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',219.7547,1098.7735,'ET0I2261','2028-09-23 00:00:00','FE-2991',5,0,116250.2363,219.7547,'V','2026-12-07 07:48:50','2026-09-23 00:00:00'),
(1,2,154,6,19,6002,1,'2026-12-03 00:00:00',81,162,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',928.8482,75236.7042,'60TCF-007','2028-06-30 00:00:00','FE-2988',81,81,75236.7042,928.8482,'V','2026-12-03 14:09:31','2026-06-30 00:00:00'),
(1,2,154,5,1,522,1,'2026-12-02 00:00:00',162,0,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',928.8482,150473.4107,'60TCF-007','2028-06-30 00:00:00','3803860410',162,162,150473.4107,928.8482,'V','2026-12-03 14:01:04','2026-06-30 00:00:00'),
(1,2,154,7,19,6003,1,'2026-12-03 00:00:00',81,81,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',928.8482,0,'60TCF-007','2028-06-30 00:00:00','FE-2989',0,0,75236.7042,928.8482,'V','2026-12-03 15:09:47','2026-06-30 00:00:00'),
(1,2,156,46,19,6000,1,'2026-12-02 00:00:00',13,13,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',2845.32,0,'260120AV','2028-01-31 00:00:00','FE-2986',0,0,36989.16,2845.32,'V','2026-12-02 07:44:58','2026-01-31 00:00:00'),
(1,2,156,45,20,5990,1,'2026-12-01 00:00:00',13,0,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',2845.32,36989.16,'260120AV','2028-01-31 00:00:00','FE-2976',13,13,36989.16,2845.32,'V','2026-12-02 07:30:10','2026-01-31 00:00:00'),
(1,2,156,38,19,5989,1,'2026-12-01 00:00:00',13,91,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',2845.32,221934.96,'260120AV','2028-01-31 00:00:00','FE-2975',78,78,36989.16,2845.32,'V','2026-12-01 06:08:12','2026-01-31 00:00:00'),
(1,2,156,39,19,5990,1,'2026-12-01 00:00:00',13,78,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',2845.32,184945.8,'260120AV','2028-01-31 00:00:00','FE-2976',65,65,36989.16,2845.32,'V','2026-12-01 06:24:15','2026-01-31 00:00:00'),
(1,2,156,40,19,5991,1,'2026-12-01 00:00:00',13,65,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',2845.32,147956.64,'260120AV','2028-01-31 00:00:00','FE-2977',52,52,36989.16,2845.32,'V','2026-12-01 06:33:46','2026-01-31 00:00:00'),
(1,2,156,41,19,5992,1,'2026-12-01 00:00:00',13,52,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',2845.32,110967.48,'260120AV','2028-01-31 00:00:00','FE-2978',39,39,36989.16,2845.32,'V','2026-12-01 06:44:19','2026-01-31 00:00:00'),
(1,2,156,42,19,5993,1,'2026-12-01 00:00:00',13,39,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',2845.32,73978.32,'260120AV','2028-01-31 00:00:00','FE-2979',26,26,36989.16,2845.32,'V','2026-12-01 06:55:37','2026-01-31 00:00:00'),
(1,2,156,43,19,5994,1,'2026-12-01 00:00:00',13,26,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',2845.32,36989.16,'260120AV','2028-01-31 00:00:00','FE-2980',13,13,36989.16,2845.32,'V','2026-12-01 07:07:51','2026-01-31 00:00:00'),
(1,2,156,44,19,5995,1,'2026-12-01 00:00:00',13,13,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',2845.32,0,'260120AV','2028-01-31 00:00:00','FE-2981',0,0,36989.16,2845.32,'V','2026-12-01 07:20:13','2026-01-31 00:00:00'),
(1,3,142,139,19,6012,1,'2026-12-15 00:00:00',1,3738,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',31.2,116594.4,'ADS107DX25','2028-05-31 00:00:00','FE-2998',3737,3737,31.2,31.2,'V','2026-12-15 09:07:32','2026-05-15 00:00:00'),
(1,4,136,133,19,6008,1,'2026-12-11 00:00:00',1550,17052,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',6.8,105413.6,'IP0C2265','2028-03-29 00:00:00','FE-2994',15502,6533,10540,6.8,'V','2026-12-11 13:53:52','2026-05-29 00:00:00'),
(1,4,136,134,19,6009,1,'2026-12-11 00:00:00',15,15502,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',6.8,105311.6,'IP0C2264','2028-03-29 00:00:00','FE-2995',15487,1134,102,6.8,'V','2026-12-11 14:15:13','2026-05-29 00:00:00'),
(1,4,136,132,19,5997,1,'2026-12-01 00:00:00',100,17152,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',6.8,115953.6,'IP0C2264','2028-03-29 00:00:00','FE-2983',17052,1149,680,6.8,'V','2026-12-01 14:44:49','2026-05-29 00:00:00'),
(1,4,139,114,19,5996,1,'2026-12-01 00:00:00',9000,32587,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',4.8,113217.6,'MP0B0265','2028-02-28 00:00:00','FE-2982',23587,23587,43200,4.8,'V','2026-12-01 07:48:50','2026-05-29 00:00:00'),
(1,4,139,115,20,5996,1,'2026-12-01 00:00:00',9000,23587,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',4.8,156417.6,'MP0B0265','2028-02-28 00:00:00','FE-2982',32587,32587,43200,4.8,'V','2026-12-02 07:10:24','2026-05-29 00:00:00'),
(1,4,139,116,19,5998,1,'2026-12-02 00:00:00',9000,32587,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',4.8,113217.6,'MP0B0265','2028-02-28 00:00:00','FE-2984',23587,23587,43200,4.8,'V','2026-12-02 07:12:28','2026-05-29 00:00:00'),
(2,1,4,344,19,7473,1,'2026-12-07 00:00:00',25,700,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22,14850,'K260077','2029-09-18 00:00:00','FE-7438',675,675,550,22,'V','2026-12-07 08:59:58','2026-09-18 00:00:00'),
(2,1,4,347,19,7511,1,'2026-12-15 00:00:00',50,675,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22,13750,'K260077','2029-09-18 00:00:00','FE-7476',625,625,1100,22,'V','2026-12-15 13:45:42','2026-09-18 00:00:00'),
(2,1,4,340,19,7459,1,'2026-12-03 00:00:00',25,900,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22,19250,'K260077','2029-09-18 00:00:00','FE-7424',875,875,550,22,'V','2026-12-03 10:21:32','2026-09-18 00:00:00'),
(2,1,4,341,19,7462,1,'2026-12-03 00:00:00',100,875,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',22,17050,'K260077','2029-09-18 00:00:00','FE-7427',775,775,2200,22,'V','2026-12-03 11:51:01','2026-09-18 00:00:00'),
(2,1,4,338,1,321,1,'2026-12-01 00:00:00',1000,0,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',22,22000,'K260077','2029-09-18 00:00:00','2592031753',1000,1000,22000,22,'V','2026-12-01 14:03:48','2026-09-18 00:00:00'),
(2,1,4,346,19,7474,1,'2026-12-07 00:00:00',25,700,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22,14850,'K260077','2029-09-18 00:00:00','FE-7439',675,675,550,22,'V','2026-12-07 09:00:27','2026-09-18 00:00:00'),
(2,1,4,342,19,7465,3,'2026-12-04 00:00:00',100,775,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22,14850,'K260077','2029-09-18 00:00:00','FE-7430',675,675,2200,22,'V','2026-12-04 07:59:07','2026-09-18 00:00:00'),
(2,1,4,343,20,7459,1,'2026-12-03 00:00:00',25,675,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',22,15400,'K260077','2029-09-18 00:00:00','FE-7424',700,700,550,22,'V','2026-12-07 08:59:18','2026-09-18 00:00:00'),
(2,1,4,345,20,7473,1,'2026-12-07 00:00:00',25,675,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',22,15400,'K260077','2029-09-18 00:00:00','FE-7438',700,700,550,22,'V','2026-12-07 09:00:09','2026-09-18 00:00:00'),
(2,1,4,339,19,7455,1,'2026-12-02 00:00:00',100,1000,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22,19800,'K260077','2029-09-18 00:00:00','FE-7420',900,900,2200,22,'V','2026-12-02 10:05:00','2026-09-18 00:00:00'),
(2,1,9,220,20,7473,3,'2026-12-07 00:00:00',50,11982,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',4.5,54144,'L240027','2027-11-28 00:00:00','FE-7438',12032,12032,225,4.5,'V','2026-12-07 09:00:09','2024-11-28 00:00:00'),
(2,1,9,217,19,7459,3,'2026-12-03 00:00:00',50,12032,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',4.5,53919,'L240027','2027-11-28 00:00:00','FE-7424',11982,11982,225,4.5,'V','2026-12-03 10:21:32','2024-11-28 00:00:00'),
(2,1,9,218,20,7459,3,'2026-12-03 00:00:00',50,11982,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',4.5,54144,'L240027','2027-11-28 00:00:00','FE-7424',12032,12032,225,4.5,'V','2026-12-07 08:59:18','2024-11-28 00:00:00'),
(2,1,9,219,19,7473,3,'2026-12-07 00:00:00',50,12032,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',4.5,53919,'L240027','2027-11-28 00:00:00','FE-7438',11982,11982,225,4.5,'V','2026-12-07 08:59:58','2024-11-28 00:00:00'),
(2,1,9,221,19,7474,3,'2026-12-07 00:00:00',50,12032,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',4.5,53919,'L240027','2027-11-28 00:00:00','FE-7439',11982,11982,225,4.5,'V','2026-12-07 09:00:27','2024-11-28 00:00:00'),
(2,1,12,150,19,7493,3,'2026-12-11 00:00:00',10,305,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.9972,1769.174,'C250024','2028-02-05 00:00:00','FE-7458',295,295,59.972,5.9972,'V','2026-12-11 14:01:04','2025-02-05 00:00:00'),
(2,1,12,149,19,7483,3,'2026-12-11 00:00:00',10,315,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.9972,1829.146,'C250024','2028-02-05 00:00:00','FE-7448',305,305,59.972,5.9972,'V','2026-12-11 07:23:12','2025-02-05 00:00:00'),
(2,1,13,461,19,7488,2,'2026-12-11 00:00:00',10,1065,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',15.1999,16035.8945,'F250013','2028-10-20 00:00:00','FE-7453',1055,365,151.999,15.1999,'V','2026-12-11 07:37:03','2025-10-20 00:00:00'),
(2,1,13,460,19,7480,1,'2026-12-11 00:00:00',30,1095,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',15.1999,16187.8935,'F250013','2028-10-20 00:00:00','FE-7445',1065,375,455.997,15.1999,'V','2026-12-11 07:17:17','2025-10-20 00:00:00'),
(2,1,13,459,19,7462,2,'2026-12-03 00:00:00',100,1195,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',15.1999,16643.8905,'F250013','2028-10-20 00:00:00','FE-7427',1095,405,1519.99,15.1999,'V','2026-12-03 11:51:01','2025-10-20 00:00:00'),
(2,1,13,458,19,7455,5,'2026-12-02 00:00:00',20,1215,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',15.1999,18163.8805,'F250013','2028-10-20 00:00:00','FE-7420',1195,505,303.998,15.1999,'V','2026-12-02 10:05:00','2025-10-20 00:00:00'),
(2,1,13,462,19,7499,4,'2026-12-14 00:00:00',20,1055,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',15.1999,15731.8965,'F250013','2028-10-20 00:00:00','FE-7464',1035,345,303.998,15.1999,'V','2026-12-14 12:08:34','2025-10-20 00:00:00'),
(2,1,13,463,1,322,2,'2026-12-11 00:00:00',500,1035,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',15.2,23331.8965,'F260080','2029-06-26 00:00:00','1199197816',1535,1000,7600,15.1999,'V','2026-12-14 14:53:13','2026-06-26 00:00:00'),
(2,1,16,852,19,7499,6,'2026-12-14 00:00:00',50,12258,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.1999,63480.3792,'F250038','2028-12-18 00:00:00','FE-7464',12208,50,259.995,5.1999,'V','2026-12-14 12:08:34','2025-12-18 00:00:00'),
(2,1,16,850,25,172,1,'2026-12-11 00:00:00',20,12288,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',5.1999,64000.3692,'F260001','2029-01-02 00:00:00','NC-171',12308,11127,103.998,5.1999,'V','2026-12-11 12:17:29','2026-01-02 00:00:00'),
(2,1,16,849,19,7491,1,'2026-12-11 00:00:00',15,12303,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.1999,63896.3712,'F260001','2029-01-02 00:00:00','FE-7456',12288,11107,77.9985,5.1999,'V','2026-12-11 08:51:48','2026-01-02 00:00:00'),
(2,1,16,848,19,7488,1,'2026-12-11 00:00:00',50,12353,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.1999,63974.3697,'F260001','2029-01-02 00:00:00','FE-7453',12303,11122,259.995,5.1999,'V','2026-12-11 07:37:03','2026-01-02 00:00:00'),
(2,1,16,847,19,7484,1,'2026-12-11 00:00:00',100,12453,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.1999,64234.3647,'F260001','2029-01-02 00:00:00','FE-7449',12353,11172,519.99,5.1999,'V','2026-12-11 07:24:22','2026-01-02 00:00:00'),
(2,1,16,846,19,7478,1,'2026-12-11 00:00:00',300,12753,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.1999,64754.3547,'F260001','2029-01-02 00:00:00','FE-7443',12453,11272,1559.97,5.1999,'V','2026-12-11 06:46:19','2026-01-02 00:00:00'),
(2,1,16,845,19,7477,2,'2026-12-11 00:00:00',50,12803,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.1999,66314.3247,'F250038','2028-12-18 00:00:00','FE-7442',12753,150,259.995,5.1999,'V','2026-12-11 06:45:11','2025-12-18 00:00:00'),
(2,1,16,851,19,7497,1,'2026-12-14 00:00:00',50,12308,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.1999,63740.3742,'F250038','2028-12-18 00:00:00','FE-7462',12258,100,259.995,5.1999,'V','2026-12-14 10:06:55','2025-12-18 00:00:00'),
(2,1,21,263,19,7481,2,'2026-12-11 00:00:00',50,549,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',20,9980,'N250915','2028-11-11 00:00:00','FE-7446',499,499,1000,20,'V','2026-12-11 07:14:56','2025-11-11 00:00:00'),
(2,1,21,264,19,7480,2,'2026-12-11 00:00:00',100,499,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',20,7980,'N250915','2028-11-11 00:00:00','FE-7445',399,399,2000,20,'V','2026-12-11 07:17:17','2025-11-11 00:00:00'),
(2,1,21,265,19,7483,1,'2026-12-11 00:00:00',50,399,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',20,6980,'N250915','2028-11-11 00:00:00','FE-7448',349,349,1000,20,'V','2026-12-11 07:23:12','2025-11-11 00:00:00'),
(2,1,21,266,19,7495,4,'2026-12-11 00:00:00',100,349,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',20,4980,'N250915','2028-11-11 00:00:00','FE-7460',249,249,2000,20,'V','2026-12-14 08:09:43','2025-11-11 00:00:00'),
(2,1,21,267,20,7495,4,'2026-12-11 00:00:00',100,249,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',20,6980,'N250915','2028-11-11 00:00:00','FE-7460',349,349,2000,20,'V','2026-12-16 07:07:47','2025-11-11 00:00:00'),
(2,1,21,268,19,7513,4,'2026-12-16 00:00:00',100,349,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',20,4980,'N250915','2028-11-11 00:00:00','FE-7478',249,249,2000,20,'V','2026-12-16 07:09:17','2025-11-11 00:00:00'),
(2,1,21,262,47,381,5,'2026-09-09 00:00:00',0,549,'MOVIMIENTO AUTOMATICO DE:','AEV',5,10980,'N250915','2028-11-11 00:00:00','381',549,549,3095,20,'V','2026-12-10 17:26:41','2025-11-11 00:00:00'),
(2,1,22,649,19,7455,10,'2026-12-02 00:00:00',15,1250,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',25,30875,'S250050','2027-04-06 00:00:00','FE-7420',1235,379,375,25,'V','2026-12-02 10:05:00','2025-04-06 00:00:00'),
(2,1,22,652,19,7507,4,'2026-12-15 00:00:00',4,1235,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',25,30775,'S250050','2027-04-06 00:00:00','FE-7472',1231,375,100,25,'V','2026-12-15 09:05:30','2025-04-06 00:00:00'),
(2,1,22,651,1,322,5,'2026-12-11 00:00:00',500,735,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',25,30875,'S260490','2028-04-07 00:00:00','1199197816',1235,500,12500,25,'V','2026-12-14 14:53:13','2026-04-07 00:00:00'),
(2,1,22,650,19,7457,1,'2026-12-02 00:00:00',500,1235,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',25,18375,'S260491','2028-04-08 00:00:00','FE-7422',735,197,12500,25,'V','2026-12-02 11:44:00','2026-04-08 00:00:00'),
(2,1,24,43,1,322,12,'2026-12-11 00:00:00',340,59,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',85,34167.4079,'N260123','2028-01-27 00:00:00','1199197816',399,399,28900,85.6326,'V','2026-12-14 14:53:13','2026-01-27 00:00:00'),
(2,1,24,44,19,7503,1,'2026-12-15 00:00:00',335,399,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',85.6326,5480.4864,'N260123','2028-01-27 00:00:00','FE-7468',64,64,28686.921,85.6326,'V','2026-12-15 07:39:16','2026-01-27 00:00:00'),
(2,1,25,318,19,7455,12,'2026-12-02 00:00:00',50,900,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',14,11900,'K260061','2028-08-28 00:00:00','FE-7420',850,850,700,14,'V','2026-12-02 10:05:00','2026-08-28 00:00:00'),
(2,1,25,320,19,7507,2,'2026-12-15 00:00:00',10,750,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',14,10360,'K260061','2028-08-28 00:00:00','FE-7472',740,740,140,14,'V','2026-12-15 09:05:30','2026-08-28 00:00:00'),
(2,1,25,319,19,7465,2,'2026-12-04 00:00:00',100,850,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',14,10500,'K260061','2028-08-28 00:00:00','FE-7430',750,750,1400,14,'V','2026-12-04 07:59:07','2026-08-28 00:00:00'),
(2,1,26,109,20,7495,9,'2026-12-11 00:00:00',10,490,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',15,7500,'K260073','2029-09-15 00:00:00','FE-7460',500,500,150,15,'V','2026-12-16 07:07:47','2026-09-15 00:00:00'),
(2,1,26,108,19,7495,9,'2026-12-11 00:00:00',10,500,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',15,7350,'K260073','2029-09-15 00:00:00','FE-7460',490,490,150,15,'V','2026-12-14 08:09:43','2026-09-15 00:00:00'),
(2,1,26,107,1,321,2,'2026-12-01 00:00:00',500,0,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',15,7500,'K260073','2029-09-15 00:00:00','2592031753',500,500,7500,15,'V','2026-12-01 14:03:48','2026-09-15 00:00:00'),
(2,1,26,110,19,7513,9,'2026-12-16 00:00:00',10,500,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',15,7350,'K260073','2029-09-15 00:00:00','FE-7478',490,490,150,15,'V','2026-12-16 07:09:17','2026-09-15 00:00:00'),
(2,1,27,522,19,7507,5,'2026-12-15 00:00:00',4,2504,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',18.9857,47464.25,'A260577','2028-05-15 00:00:00','FE-7472',2500,1000,75.9428,18.9857,'V','2026-12-15 09:05:30','2026-05-15 00:00:00'),
(2,1,27,523,19,7518,1,'2026-12-17 00:00:00',1500,2500,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',18.9857,18985.7,'A260117','2028-01-27 00:00:00','FE-7483',1000,0,28478.55,18.9857,'V','2026-12-17 14:34:13','2026-01-27 00:00:00'),
(2,1,27,524,19,7518,2,'2026-12-17 00:00:00',100,1000,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',18.9857,17087.13,'A260577','2028-05-15 00:00:00','FE-7483',900,900,1898.57,18.9857,'V','2026-12-17 14:34:13','2026-05-15 00:00:00'),
(2,1,27,519,19,7482,3,'2026-12-11 00:00:00',50,1154,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',24.9404,27534.2016,'A260577','2028-05-15 00:00:00','FE-7447',1104,1104,1247.02,24.9404,'V','2026-12-11 07:20:40','2026-05-15 00:00:00'),
(2,1,27,520,19,7496,2,'2026-12-14 00:00:00',100,1104,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',24.9404,25040.1616,'A260577','2028-05-15 00:00:00','FE-7461',1004,1004,2494.04,24.9404,'V','2026-12-14 10:02:48','2026-05-15 00:00:00'),
(2,1,27,521,1,322,6,'2026-12-11 00:00:00',1500,1004,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',15,47540.1616,'A260117','2028-01-27 00:00:00','1199197816',2504,1500,22500,18.9857,'V','2026-12-14 14:53:13','2026-01-27 00:00:00'),
(2,1,27,517,19,7455,13,'2026-12-02 00:00:00',200,1364,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',24.9404,29030.6256,'A260577','2028-05-15 00:00:00','FE-7420',1164,1164,4988.08,24.9404,'V','2026-12-02 10:05:00','2026-05-15 00:00:00'),
(2,1,27,518,19,7465,1,'2026-12-04 00:00:00',10,1164,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',24.9404,28781.2216,'A260577','2028-05-15 00:00:00','FE-7430',1154,1154,249.404,24.9404,'V','2026-12-04 07:59:07','2026-05-15 00:00:00'),
(2,1,28,426,19,7469,1,'2026-12-04 00:00:00',22,18887,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.8786,431604.789,'C250047','2028-03-06 00:00:00','FE-7434',18865,11059,503.3292,22.8786,'V','2026-12-04 13:24:14','2025-03-06 00:00:00'),
(2,1,28,428,19,7499,2,'2026-12-14 00:00:00',20,18845,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.8786,430689.645,'C250047','2028-03-06 00:00:00','FE-7464',18825,11019,457.572,22.8786,'V','2026-12-14 12:08:34','2025-03-06 00:00:00'),
(2,1,28,427,19,7492,2,'2026-12-11 00:00:00',20,18865,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.8786,431147.217,'C250047','2028-03-06 00:00:00','FE-7457',18845,11039,457.572,22.8786,'V','2026-12-11 11:22:52','2025-03-06 00:00:00'),
(2,1,28,425,19,7458,1,'2026-12-03 00:00:00',15,18902,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.8786,432108.1182,'C250047','2028-03-06 00:00:00','FE-7423',18887,11081,343.179,22.8786,'V','2026-12-03 08:40:44','2025-03-06 00:00:00'),
(2,1,28,424,19,7455,14,'2026-12-02 00:00:00',50,18952,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.8786,432451.2972,'C240141','2027-07-31 00:00:00','FE-7420',18902,7805,1143.93,22.8786,'V','2026-12-02 10:05:00','2024-07-31 00:00:00'),
(2,1,29,343,19,7496,1,'2026-12-14 00:00:00',300,6835,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.7,11109.5,'A260047','2029-01-12 00:00:00','FE-7461',6535,6535,510,1.7,'V','2026-12-14 10:02:48','2026-01-12 00:00:00'),
(2,1,29,344,19,7499,1,'2026-12-14 00:00:00',50,6535,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.7,11024.5,'A260047','2029-01-12 00:00:00','FE-7464',6485,6485,85,1.7,'V','2026-12-14 12:08:34','2026-01-12 00:00:00'),
(2,1,29,336,19,7455,15,'2026-12-02 00:00:00',200,7505,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',2.6947,19684.7835,'A260047','2029-01-12 00:00:00','FE-7420',7305,7258,538.94,2.6947,'V','2026-12-02 10:05:00','2026-01-12 00:00:00'),
(2,1,29,342,19,7491,4,'2026-12-11 00:00:00',20,6855,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.7,11619.5,'A260047','2029-01-12 00:00:00','FE-7456',6835,6835,34,1.7,'V','2026-12-11 08:51:48','2026-01-12 00:00:00'),
(2,1,29,339,47,381,8,'2026-09-09 00:00:00',0,6905,'MOVIMIENTO AUTOMATICO DE:','AEV',1.8,11738.5,'A250719','2028-09-22 00:00:00','381',6905,47,84.6,1.7,'V','2026-12-10 17:26:41','2025-09-22 00:00:00'),
(2,1,29,338,47,381,7,'2026-09-09 00:00:00',0,6905,'MOVIMIENTO AUTOMATICO DE:','AEV',1.8,11738.5,'A260047','2029-01-12 00:00:00','381',6905,6858,9630,1.7,'V','2026-12-10 17:26:41','2026-01-12 00:00:00'),
(2,1,29,341,19,7480,5,'2026-12-11 00:00:00',3,6858,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.7,11653.5,'A260047','2029-01-12 00:00:00','FE-7445',6855,6855,5.1,1.7,'V','2026-12-11 07:17:17','2026-01-12 00:00:00'),
(2,1,29,340,19,7480,4,'2026-12-11 00:00:00',47,6905,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.7,11658.6,'A250719','2028-09-22 00:00:00','FE-7445',6858,0,79.9,1.7,'V','2026-12-11 07:17:17','2025-09-22 00:00:00'),
(2,1,29,337,19,7467,1,'2026-12-04 00:00:00',400,7305,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',2.6947,18606.9035,'A260047','2029-01-12 00:00:00','FE-7432',6905,6858,1077.88,2.6947,'V','2026-12-04 12:51:34','2026-01-12 00:00:00'),
(2,1,30,698,19,7518,3,'2026-12-17 00:00:00',600,8286,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',12.5276,96287.1336,'C250098','2028-05-30 00:00:00','FE-7483',7686,3186,7516.56,12.5276,'V','2026-12-17 14:34:13','2025-05-30 00:00:00'),
(2,1,30,697,19,7455,16,'2026-12-02 00:00:00',500,8786,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',12.5276,103803.6936,'C250098','2028-05-30 00:00:00','FE-7420',8286,3786,6263.8,12.5276,'V','2026-12-02 10:05:00','2025-05-30 00:00:00'),
(2,1,35,263,19,7477,1,'2026-12-11 00:00:00',40,1885,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6,11070,'L250176','2028-09-30 00:00:00','FE-7442',1845,1845,240,6,'V','2026-12-11 06:45:11','2025-09-30 00:00:00'),
(2,1,35,259,19,7455,20,'2026-12-02 00:00:00',30,1950,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6,11520,'L250176','2028-09-30 00:00:00','FE-7420',1920,1920,180,6,'V','2026-12-02 10:05:00','2025-09-30 00:00:00'),
(2,1,35,262,19,7476,3,'2026-12-07 00:00:00',35,1920,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6,11310,'L250176','2028-09-30 00:00:00','FE-7441',1885,1885,210,6,'V','2026-12-07 16:05:20','2025-09-30 00:00:00'),
(2,1,35,261,20,7475,4,'2026-12-07 00:00:00',250,1670,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',6,11520,'L250176','2028-09-30 00:00:00','FE-7440',1920,1920,1500,6,'V','2026-12-07 15:40:02','2025-09-30 00:00:00'),
(2,1,35,260,19,7475,4,'2026-12-07 00:00:00',250,1920,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6,10020,'L250176','2028-09-30 00:00:00','FE-7440',1670,1670,1500,6,'V','2026-12-07 14:54:17','2025-09-30 00:00:00'),
(2,1,35,264,19,7495,5,'2026-12-11 00:00:00',30,1845,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6,10890,'L250176','2028-09-30 00:00:00','FE-7460',1815,1815,180,6,'V','2026-12-14 08:09:43','2025-09-30 00:00:00'),
(2,1,35,266,19,7513,5,'2026-12-16 00:00:00',30,1845,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6,10890,'L250176','2028-09-30 00:00:00','FE-7478',1815,1815,180,6,'V','2026-12-16 07:09:17','2025-09-30 00:00:00'),
(2,1,35,265,20,7495,5,'2026-12-11 00:00:00',30,1815,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',6,11070,'L250176','2028-09-30 00:00:00','FE-7460',1845,1845,180,6,'V','2026-12-16 07:07:47','2025-09-30 00:00:00'),
(2,1,40,950,19,7499,5,'2026-12-14 00:00:00',30,2755,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',8.9994,24523.365,'K260064','2029-09-03 00:00:00','FE-7464',2725,2720,269.982,8.9994,'V','2026-12-14 12:08:34','2026-09-03 00:00:00'),
(2,1,40,949,19,7498,2,'2026-12-14 00:00:00',50,2805,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',8.9994,24793.347,'K260064','2029-09-03 00:00:00','FE-7463',2755,2750,449.97,8.9994,'V','2026-12-14 11:40:23','2026-09-03 00:00:00'),
(2,1,40,948,19,7482,1,'2026-12-11 00:00:00',30,2835,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',8.9994,25243.317,'K260064','2029-09-03 00:00:00','FE-7447',2805,2800,269.982,8.9994,'V','2026-12-11 07:20:40','2026-09-03 00:00:00'),
(2,1,40,947,19,7481,1,'2026-12-11 00:00:00',50,2885,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',8.9994,25513.299,'K260064','2029-09-03 00:00:00','FE-7446',2835,2830,449.97,8.9994,'V','2026-12-11 07:14:56','2026-09-03 00:00:00'),
(2,1,40,953,19,7500,3,'2026-12-15 00:00:00',20,3455,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',8.9995,30913.2825,'K260048','2029-07-30 00:00:00','FE-7465',3435,70,179.99,8.9995,'V','2026-12-15 07:24:31','2026-07-30 00:00:00'),
(2,1,40,951,1,322,10,'2026-12-11 00:00:00',640,2725,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',9,30283.365,'K260064','2029-09-03 00:00:00','1199197816',3365,3360,5760,8.9995,'V','2026-12-14 14:53:13','2026-09-03 00:00:00'),
(2,1,40,952,1,322,11,'2026-12-11 00:00:00',90,3365,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',9,31093.3175,'K260048','2029-07-30 00:00:00','1199197816',3455,90,810,8.9995,'V','2026-12-14 14:53:13','2026-07-30 00:00:00'),
(2,1,40,946,19,7466,1,'2026-12-04 00:00:00',30,2915,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',8.9994,25963.269,'K260064','2029-09-03 00:00:00','FE-7431',2885,2880,269.982,8.9994,'V','2026-12-04 09:28:56','2026-09-03 00:00:00'),
(2,1,40,945,19,7462,5,'2026-12-03 00:00:00',200,3115,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',8.9994,26233.251,'K260064','2029-09-03 00:00:00','FE-7427',2915,2910,1799.88,8.9994,'V','2026-12-03 11:51:01','2026-09-03 00:00:00'),
(2,1,40,944,19,7455,22,'2026-12-02 00:00:00',500,3615,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',8.9994,28033.131,'K260064','2029-09-03 00:00:00','FE-7420',3115,3110,4499.7,8.9994,'V','2026-12-02 10:05:00','2026-09-03 00:00:00'),
(2,1,40,943,19,7451,4,'2026-12-01 00:00:00',100,3715,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',8.9994,32532.831,'K260064','2029-09-03 00:00:00','FE-7416',3615,3610,899.94,8.9994,'V','2026-12-01 12:26:08','2026-09-03 00:00:00'),
(2,1,41,215,19,7483,2,'2026-12-11 00:00:00',30,2011,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',10.7,21196.7,'N250970','2028-11-18 00:00:00','FE-7448',1981,1981,321,10.7,'V','2026-12-11 07:23:12','2025-11-18 00:00:00'),
(2,1,51,336,19,7514,2,'2026-12-16 00:00:00',5,1655,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.05,8332.5,'F260002','2029-01-04 00:00:00','FE-7479',1650,1635,25.25,5.05,'V','2026-12-16 15:18:52','2026-01-04 00:00:00'),
(2,1,51,332,19,7461,1,'2026-12-03 00:00:00',200,2365,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.05,10933.25,'F260002','2029-01-04 00:00:00','FE-7426',2165,2150,1010,5.05,'V','2026-12-03 10:24:21','2026-01-04 00:00:00'),
(2,1,51,331,19,7450,1,'2026-12-01 00:00:00',200,2565,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.05,11943.25,'F260002','2029-01-04 00:00:00','FE-7415',2365,2350,1010,5.05,'V','2026-12-01 08:30:03','2026-01-04 00:00:00'),
(2,1,51,335,19,7502,1,'2026-12-15 00:00:00',10,1665,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.05,8357.75,'F260002','2029-01-04 00:00:00','FE-7467',1655,1640,50.5,5.05,'V','2026-12-15 07:32:11','2026-01-04 00:00:00'),
(2,1,51,330,20,7449,1,'2026-11-30 00:00:00',200,2365,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',5.05,12953.25,'F260002','2029-01-04 00:00:00','FE-7414',2565,2550,1010,5.05,'V','2026-12-01 08:29:10','2026-01-04 00:00:00'),
(2,1,51,333,19,7496,3,'2026-12-14 00:00:00',400,2165,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.05,8913.25,'F260002','2029-01-04 00:00:00','FE-7461',1765,1750,2020,5.05,'V','2026-12-14 10:02:48','2026-01-04 00:00:00'),
(2,1,51,334,19,7500,1,'2026-12-15 00:00:00',100,1765,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5.05,8408.25,'F260002','2029-01-04 00:00:00','FE-7465',1665,1650,505,5.05,'V','2026-12-15 07:24:31','2026-01-04 00:00:00'),
(2,1,52,1100,19,7494,5,'2026-12-11 00:00:00',50,6088,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.7224,40589.8512,'N260243','2029-02-19 00:00:00','FE-7459',6038,5938,336.12,6.7224,'V','2026-12-11 15:01:46','2026-02-19 00:00:00'),
(2,1,52,1099,19,7472,3,'2026-12-04 00:00:00',750,6838,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.7224,40925.9712,'N260243','2029-02-19 00:00:00','FE-7437',6088,5988,5041.8,6.7224,'V','2026-12-04 14:56:09','2026-02-19 00:00:00'),
(2,1,155,421,20,7473,2,'2026-12-07 00:00:00',200,5229,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',6.8212,37032.2948,'L260062','2029-07-08 00:00:00','FE-7438',5429,929,1364.24,6.8212,'V','2026-12-07 09:00:09','2026-07-08 00:00:00'),
(2,1,155,419,20,7459,2,'2026-12-03 00:00:00',200,5229,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',6.8212,37032.2948,'L260062','2029-07-08 00:00:00','FE-7424',5429,929,1364.24,6.8212,'V','2026-12-07 08:59:18','2026-07-08 00:00:00'),
(2,1,155,418,19,7472,1,'2026-12-04 00:00:00',1000,6229,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,35668.0548,'L260062','2029-07-08 00:00:00','FE-7437',5229,729,6821.2,6.8212,'V','2026-12-04 14:56:09','2026-07-08 00:00:00'),
(2,1,155,417,19,7459,2,'2026-12-03 00:00:00',200,6429,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,42489.2548,'L260062','2029-07-08 00:00:00','FE-7424',6229,1729,1364.24,6.8212,'V','2026-12-03 10:21:32','2026-07-08 00:00:00'),
(2,1,155,416,19,7455,4,'2026-12-02 00:00:00',371,6800,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,43853.4948,'L260062','2029-07-08 00:00:00','FE-7420',6429,1929,2530.6652,6.8212,'V','2026-12-02 10:05:00','2026-07-08 00:00:00'),
(2,1,155,415,19,7455,3,'2026-12-02 00:00:00',129,6929,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,46384.16,'L260064','2029-07-04 00:00:00','FE-7420',6800,0,879.9348,6.8212,'V','2026-12-02 10:05:00','2026-07-04 00:00:00'),
(2,1,155,414,19,7451,2,'2026-12-01 00:00:00',50,6979,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,47264.0948,'L260064','2029-07-04 00:00:00','FE-7416',6929,129,341.06,6.8212,'V','2026-12-01 12:26:08','2026-07-04 00:00:00'),
(2,1,155,426,1,322,1,'2026-12-11 00:00:00',3000,5064,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',7,55542.5568,'L260069','2029-09-07 00:00:00','1199197816',8064,3000,21000,6.8877,'V','2026-12-14 14:53:13','2026-09-07 00:00:00'),
(2,1,155,422,19,7474,2,'2026-12-07 00:00:00',200,5429,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,35668.0548,'L260062','2029-07-08 00:00:00','FE-7439',5229,729,1364.24,6.8212,'V','2026-12-07 09:00:27','2026-07-08 00:00:00'),
(2,1,155,425,19,7494,4,'2026-12-11 00:00:00',50,5114,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,34542.5568,'L260062','2029-07-08 00:00:00','FE-7459',5064,564,341.06,6.8212,'V','2026-12-11 15:01:46','2026-07-08 00:00:00'),
(2,1,155,424,19,7491,2,'2026-12-11 00:00:00',15,5129,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,34883.6168,'L260062','2029-07-08 00:00:00','FE-7456',5114,614,102.318,6.8212,'V','2026-12-11 08:51:48','2026-07-08 00:00:00'),
(2,1,155,423,19,7489,3,'2026-12-11 00:00:00',100,5229,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,34985.9348,'L260062','2029-07-08 00:00:00','FE-7454',5129,629,682.12,6.8212,'V','2026-12-11 07:40:05','2026-07-08 00:00:00'),
(2,1,155,427,19,7514,1,'2026-12-16 00:00:00',5,8064,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8877,55507.9743,'L260062','2029-07-08 00:00:00','FE-7479',8059,559,34.4385,6.8877,'V','2026-12-16 15:18:52','2026-07-08 00:00:00'),
(2,1,155,420,19,7473,2,'2026-12-07 00:00:00',200,5429,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6.8212,35668.0548,'L260062','2029-07-08 00:00:00','FE-7438',5229,729,1364.24,6.8212,'V','2026-12-07 08:59:58','2026-07-08 00:00:00'),
(2,1,158,260,19,7491,5,'2026-12-11 00:00:00',10,10878,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',2.1997,23906.3396,'A260531','2028-05-18 00:00:00','FE-7456',10868,2169,21.997,2.1997,'V','2026-12-11 08:51:48','2026-05-18 00:00:00'),
(2,1,159,39,19,7516,1,'2026-12-17 00:00:00',5,12,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',124.9218,874.4526,'S260301','2029-03-07 00:00:00','FE-7481',7,7,624.609,124.9218,'V','2026-12-17 07:57:58','2026-03-07 00:00:00'),
(2,1,159,38,20,7515,1,'2026-12-17 00:00:00',7,5,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',124.9218,1499.0616,'S260301','2029-03-07 00:00:00','FE-7480',12,12,874.4526,124.9218,'V','2026-12-17 07:57:07','2026-03-07 00:00:00'),
(2,1,159,37,19,7515,1,'2026-12-17 00:00:00',7,12,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',124.9218,624.609,'S260301','2029-03-07 00:00:00','FE-7480',5,5,874.4526,124.9218,'V','2026-12-17 07:51:38','2026-03-07 00:00:00'),
(2,1,161,419,19,7455,8,'2026-12-02 00:00:00',300,19224,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4938,28268.6712,'A260552','2028-05-09 00:00:00','FE-7420',18924,8900,448.14,1.4938,'V','2026-12-02 10:05:00','2026-05-09 00:00:00'),
(2,1,161,424,19,7500,4,'2026-12-15 00:00:00',100,18474,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4938,27447.0812,'A260552','2028-05-09 00:00:00','FE-7465',18374,8350,149.38,1.4938,'V','2026-12-15 07:24:31','2026-05-09 00:00:00'),
(2,1,161,423,19,7495,2,'2026-12-11 00:00:00',200,18674,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4938,27596.4612,'A260552','2028-05-09 00:00:00','FE-7460',18474,8450,298.76,1.4938,'V','2026-12-14 08:09:43','2026-05-09 00:00:00'),
(2,1,161,427,19,7513,2,'2026-12-16 00:00:00',200,18674,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4938,27596.4612,'A260552','2028-05-09 00:00:00','FE-7478',18474,8450,298.76,1.4938,'V','2026-12-16 07:09:17','2026-05-09 00:00:00'),
(2,1,161,425,20,7487,1,'2026-12-11 00:00:00',100,18374,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',1.4938,27596.4612,'A260552','2028-05-09 00:00:00','FE-7452',18474,8450,149.38,1.4938,'V','2026-12-15 08:48:54','2026-05-09 00:00:00'),
(2,1,161,422,19,7494,3,'2026-12-11 00:00:00',100,18774,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4938,27895.2212,'A260552','2028-05-09 00:00:00','FE-7459',18674,8650,149.38,1.4938,'V','2026-12-11 15:01:46','2026-05-09 00:00:00'),
(2,1,161,421,19,7487,1,'2026-12-11 00:00:00',100,18874,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4938,28044.6012,'A260552','2028-05-09 00:00:00','FE-7452',18774,8750,149.38,1.4938,'V','2026-12-11 07:29:07','2026-05-09 00:00:00'),
(2,1,161,420,19,7464,1,'2026-12-04 00:00:00',50,18924,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4938,28193.9812,'A260552','2028-05-09 00:00:00','FE-7429',18874,8850,74.69,1.4938,'V','2026-12-04 07:33:24','2026-05-09 00:00:00'),
(2,1,161,426,20,7495,2,'2026-12-11 00:00:00',200,18474,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',1.4938,27895.2212,'A260552','2028-05-09 00:00:00','FE-7460',18674,8650,298.76,1.4938,'V','2026-12-16 07:07:47','2026-05-09 00:00:00'),
(2,1,162,273,20,7449,3,'2026-11-30 00:00:00',10,3059,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',19.9126,61111.7694,'N260235','2029-02-15 00:00:00','FE-7414',3069,569,199.126,19.9126,'V','2026-12-01 08:29:10','2026-02-15 00:00:00'),
(2,1,162,281,1,322,4,'2026-12-11 00:00:00',1000,2529,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',20,70358.9654,'N260811','2029-07-16 00:00:00','1199197816',3529,3500,20000,19.9374,'V','2026-12-14 14:53:13','2026-07-16 00:00:00'),
(2,1,162,278,19,7472,2,'2026-12-04 00:00:00',300,2849,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',19.9126,50757.2174,'N260235','2029-02-15 00:00:00','FE-7437',2549,49,5973.78,19.9126,'V','2026-12-04 14:56:09','2026-02-15 00:00:00'),
(2,1,162,276,19,7456,1,'2026-12-02 00:00:00',100,3029,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',19.9126,58324.0054,'N260235','2029-02-15 00:00:00','FE-7421',2929,429,1991.26,19.9126,'V','2026-12-02 10:08:29','2026-02-15 00:00:00'),
(2,1,162,280,19,7494,6,'2026-12-11 00:00:00',10,2539,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',19.9126,50358.9654,'N260235','2029-02-15 00:00:00','FE-7459',2529,29,199.126,19.9126,'V','2026-12-11 15:01:46','2026-02-15 00:00:00'),
(2,1,162,275,19,7455,9,'2026-12-02 00:00:00',30,3059,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',19.9126,60315.2654,'N260235','2029-02-15 00:00:00','FE-7420',3029,529,597.378,19.9126,'V','2026-12-02 10:05:00','2026-02-15 00:00:00'),
(2,1,162,279,19,7493,2,'2026-12-11 00:00:00',10,2549,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',19.9126,50558.0914,'N260235','2029-02-15 00:00:00','FE-7458',2539,39,199.126,19.9126,'V','2026-12-11 14:01:04','2026-02-15 00:00:00'),
(2,1,162,274,19,7450,3,'2026-12-01 00:00:00',10,3069,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',19.9126,60912.6434,'N260235','2029-02-15 00:00:00','FE-7415',3059,559,199.126,19.9126,'V','2026-12-01 08:30:03','2026-02-15 00:00:00'),
(2,1,162,277,19,7465,5,'2026-12-04 00:00:00',80,2929,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',19.9126,56730.9974,'N260235','2029-02-15 00:00:00','FE-7430',2849,349,1593.008,19.9126,'V','2026-12-04 07:59:07','2026-02-15 00:00:00'),
(2,1,163,366,19,7489,2,'2026-12-11 00:00:00',100,6668,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',4,26272,'A250853','2027-04-29 00:00:00','FE-7454',6568,6565,400,4,'V','2026-12-11 07:40:05','2025-10-29 00:00:00'),
(2,1,163,363,19,7473,4,'2026-12-07 00:00:00',21,6718,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',4,26788,'A250853','2027-04-29 00:00:00','FE-7438',6697,6694,84,4,'V','2026-12-07 08:59:58','2025-10-29 00:00:00'),
(2,1,163,362,20,7459,4,'2026-12-03 00:00:00',21,6697,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',4,26872,'A250853','2027-04-29 00:00:00','FE-7424',6718,6715,84,4,'V','2026-12-07 08:59:18','2025-10-29 00:00:00'),
(2,1,163,364,20,7473,4,'2026-12-07 00:00:00',21,6697,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',4,26872,'A250853','2027-04-29 00:00:00','FE-7438',6718,6715,84,4,'V','2026-12-07 09:00:09','2025-10-29 00:00:00'),
(2,1,163,360,19,7455,6,'2026-12-02 00:00:00',300,7018,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',4,26872,'A250853','2027-04-29 00:00:00','FE-7420',6718,6715,1200,4,'V','2026-12-02 10:05:00','2025-10-29 00:00:00'),
(2,1,163,361,19,7459,4,'2026-12-03 00:00:00',21,6718,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',4,26788,'A250853','2027-04-29 00:00:00','FE-7424',6697,6694,84,4,'V','2026-12-03 10:21:32','2025-10-29 00:00:00'),
(2,1,163,365,19,7481,3,'2026-12-11 00:00:00',50,6718,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',4,26672,'A250853','2027-04-29 00:00:00','FE-7446',6668,6665,200,4,'V','2026-12-11 07:14:56','2025-10-29 00:00:00'),
(2,1,164,198,19,7493,1,'2026-12-11 00:00:00',60,3669,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',3.4,12270.6,'A250751','2028-10-24 00:00:00','FE-7458',3609,908,204,3.4,'V','2026-12-11 14:01:04','2025-10-24 00:00:00'),
(2,1,164,195,19,7455,2,'2026-12-02 00:00:00',200,4139,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',3.4,13392.6,'A250751','2028-10-24 00:00:00','FE-7420',3939,1238,680,3.4,'V','2026-12-02 10:05:00','2025-10-24 00:00:00'),
(2,1,164,194,19,7450,2,'2026-12-01 00:00:00',130,4269,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',3.4,14072.6,'A250751','2028-10-24 00:00:00','FE-7415',4139,1438,442,3.4,'V','2026-12-01 08:30:03','2025-10-24 00:00:00'),
(2,1,164,196,19,7480,6,'2026-12-11 00:00:00',200,3939,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',3.4,12712.6,'A250751','2028-10-24 00:00:00','FE-7445',3739,1038,680,3.4,'V','2026-12-11 07:17:17','2025-10-24 00:00:00'),
(2,1,164,197,19,7483,4,'2026-12-11 00:00:00',70,3739,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',3.4,12474.6,'A250751','2028-10-24 00:00:00','FE-7448',3669,968,238,3.4,'V','2026-12-11 07:23:12','2025-10-24 00:00:00'),
(2,1,164,193,20,7449,2,'2026-11-30 00:00:00',130,4139,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',3.4,14514.6,'A250751','2028-10-24 00:00:00','FE-7414',4269,1568,442,3.4,'V','2026-12-01 08:29:10','2025-10-24 00:00:00'),
(2,1,165,169,19,7455,7,'2026-12-02 00:00:00',200,3746,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.6534,5862.9564,'A260250','2029-02-24 00:00:00','FE-7420',3546,450,330.68,1.6534,'V','2026-12-02 10:05:00','2026-02-24 00:00:00'),
(2,1,165,172,1,322,3,'2026-12-11 00:00:00',2000,3231,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',1.7,8742.1354,'A260356','2029-03-21 00:00:00','1199197816',5231,3000,3400,1.6712,'V','2026-12-14 14:53:13','2026-03-21 00:00:00'),
(2,1,165,171,19,7496,4,'2026-12-14 00:00:00',300,3531,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.6534,5342.1354,'A260250','2029-02-24 00:00:00','FE-7461',3231,135,496.02,1.6534,'V','2026-12-14 10:02:48','2026-02-24 00:00:00'),
(2,1,165,170,19,7491,3,'2026-12-11 00:00:00',15,3546,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.6534,5838.1554,'A260250','2029-02-24 00:00:00','FE-7456',3531,435,24.801,1.6534,'V','2026-12-11 08:51:48','2026-02-24 00:00:00'),
(2,1,165,173,19,7502,2,'2026-12-15 00:00:00',20,5231,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.6712,8708.6232,'A260250','2029-02-24 00:00:00','FE-7467',5211,115,33.424,1.6712,'V','2026-12-15 07:32:11','2026-02-24 00:00:00'),
(2,1,167,403,19,7470,2,'2026-12-04 00:00:00',100,33621,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.8,60337.8,'A260393','2029-04-08 00:00:00','FE-7435',33521,12380,180,1.8,'V','2026-12-04 14:00:49','2026-04-08 00:00:00'),
(2,1,167,404,19,7495,7,'2026-12-11 00:00:00',100,33521,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.8,60157.8,'A260393','2029-04-08 00:00:00','FE-7460',33421,12280,180,1.8,'V','2026-12-14 08:09:43','2026-04-08 00:00:00'),
(2,1,167,405,1,322,9,'2026-12-11 00:00:00',20000,33421,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',1.8,96157.8,'A260822','2029-08-10 00:00:00','1199197816',53421,20000,36000,1.8,'V','2026-12-14 14:53:13','2026-08-10 00:00:00'),
(2,1,167,406,19,7501,1,'2026-12-15 00:00:00',1000,53421,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.8,94357.8,'A260393','2029-04-08 00:00:00','FE-7466',52421,11280,1800,1.8,'V','2026-12-15 08:24:08','2026-04-08 00:00:00'),
(2,1,167,407,19,7508,3,'2026-12-15 00:00:00',100,52421,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.8,94177.8,'A260393','2029-04-08 00:00:00','FE-7473',52321,11180,180,1.8,'V','2026-12-15 09:14:39','2026-04-08 00:00:00'),
(2,1,167,408,20,7495,7,'2026-12-11 00:00:00',100,52321,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',1.8,94357.8,'A260393','2029-04-08 00:00:00','FE-7460',52421,11280,180,1.8,'V','2026-12-16 07:07:47','2026-04-08 00:00:00'),
(2,1,167,409,19,7513,7,'2026-12-16 00:00:00',100,52421,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.8,94177.8,'A260393','2029-04-08 00:00:00','FE-7478',52321,11180,180,1.8,'V','2026-12-16 07:09:17','2026-04-08 00:00:00'),
(2,1,167,410,19,7517,1,'2026-12-17 00:00:00',3000,52321,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',1.8,88777.8,'A260393','2029-04-08 00:00:00','FE-7482',49321,8180,5400,1.8,'V','2026-12-17 10:26:48','2026-04-08 00:00:00'),
(2,1,167,411,19,7518,6,'2026-12-17 00:00:00',5000,49321,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.8,79777.8,'A260393','2029-04-08 00:00:00','FE-7483',44321,3180,9000,1.8,'V','2026-12-17 14:34:13','2026-04-08 00:00:00'),
(2,1,168,168,20,7495,8,'2026-12-11 00:00:00',100,15811,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',1.7,27048.7,'A260784','2028-07-12 00:00:00','FE-7460',15911,15911,170,1.7,'V','2026-12-16 07:07:47','2026-07-12 00:00:00'),
(2,1,168,167,19,7499,7,'2026-12-14 00:00:00',20,15831,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.7,26878.7,'A260784','2028-07-12 00:00:00','FE-7464',15811,15811,34,1.7,'V','2026-12-14 12:08:34','2026-07-12 00:00:00'),
(2,1,168,166,19,7495,8,'2026-12-11 00:00:00',100,15931,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.7,26912.7,'A260784','2028-07-12 00:00:00','FE-7460',15831,15831,170,1.7,'V','2026-12-14 08:09:43','2026-07-12 00:00:00'),
(2,1,168,165,19,7468,1,'2026-12-04 00:00:00',1000,16931,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.7,27082.7,'A260784','2028-07-12 00:00:00','FE-7433',15931,15931,1700,1.7,'V','2026-12-04 13:03:03','2026-07-12 00:00:00'),
(2,1,168,164,19,7451,1,'2026-12-01 00:00:00',100,17031,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.7,28782.7,'A260784','2028-07-12 00:00:00','FE-7416',16931,16931,170,1.7,'V','2026-12-01 12:26:08','2026-07-12 00:00:00'),
(2,1,168,169,19,7513,8,'2026-12-16 00:00:00',100,15911,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.7,26878.7,'A260784','2028-07-12 00:00:00','FE-7478',15811,15811,170,1.7,'V','2026-12-16 07:09:17','2026-07-12 00:00:00'),
(2,1,170,179,19,7451,3,'2026-12-01 00:00:00',100,8115,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.3,10419.5,'A260093','2028-01-24 00:00:00','FE-7416',8015,8015,130,1.3,'V','2026-12-01 12:26:08','2026-01-24 00:00:00'),
(2,1,170,180,19,7455,18,'2026-12-02 00:00:00',200,8015,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.3,10159.5,'A260093','2028-01-24 00:00:00','FE-7420',7815,7815,260,1.3,'V','2026-12-02 10:05:00','2026-01-24 00:00:00'),
(2,1,170,182,19,7494,1,'2026-12-11 00:00:00',100,7615,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.3,9769.5,'A260093','2028-01-24 00:00:00','FE-7459',7515,7515,130,1.3,'V','2026-12-11 15:01:46','2026-01-24 00:00:00'),
(2,1,170,181,19,7479,1,'2026-12-11 00:00:00',200,7815,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.3,9899.5,'A260093','2028-01-24 00:00:00','FE-7444',7615,7615,260,1.3,'V','2026-12-11 06:47:45','2026-01-24 00:00:00'),
(2,1,170,184,19,7518,5,'2026-12-17 00:00:00',1000,7505,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.3,8456.5,'A260093','2028-01-24 00:00:00','FE-7483',6505,6505,1300,1.3,'V','2026-12-17 14:34:13','2026-01-24 00:00:00'),
(2,1,170,183,19,7502,3,'2026-12-15 00:00:00',10,7515,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.3,9756.5,'A260093','2028-01-24 00:00:00','FE-7467',7505,7505,13,1.3,'V','2026-12-15 07:32:11','2026-01-24 00:00:00'),
(2,1,171,39,19,7499,9,'2026-12-14 00:00:00',10,40,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6,180,'L250184','2027-10-12 00:00:00','FE-7464',30,30,60,6,'V','2026-12-14 12:08:34','2025-10-12 00:00:00'),
(2,1,171,40,47,417,1,'2026-10-26 00:00:00',0,30,'MOVIMIENTO AUTOMATICO DE:','AEV',1,150,'L250180','2027-10-07 00:00:00','417',30,0,250,5,'V','2026-12-17 12:03:38','2025-10-07 00:00:00'),
(2,1,171,38,19,7476,2,'2026-12-07 00:00:00',40,80,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6,240,'L250184','2027-10-12 00:00:00','FE-7441',40,40,240,6,'V','2026-12-07 16:05:20','2025-10-12 00:00:00'),
(2,1,171,37,20,7475,2,'2026-12-07 00:00:00',80,0,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',6,480,'L250184','2027-10-12 00:00:00','FE-7440',80,80,480,6,'V','2026-12-07 15:40:02','2025-10-12 00:00:00'),
(2,1,171,36,19,7475,2,'2026-12-07 00:00:00',80,80,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',6,0,'L250184','2027-10-12 00:00:00','FE-7440',0,0,480,6,'V','2026-12-07 14:54:17','2025-10-12 00:00:00'),
(2,1,172,192,1,322,8,'2026-12-11 00:00:00',1000,545,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',23,35487.803,'L260027','2029-03-26 00:00:00','1199197816',1545,1000,23000,22.9695,'V','2026-12-14 14:53:13','2026-03-26 00:00:00'),
(2,1,172,193,19,7507,1,'2026-12-15 00:00:00',20,1545,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.9695,35028.4875,'L260027','2029-03-26 00:00:00','FE-7472',1525,980,459.39,22.9695,'V','2026-12-15 09:05:30','2026-03-26 00:00:00'),
(2,1,172,194,19,7508,1,'2026-12-15 00:00:00',20,1525,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.9695,34569.0975,'L260027','2029-03-26 00:00:00','FE-7473',1505,960,459.39,22.9695,'V','2026-12-15 09:14:39','2026-03-26 00:00:00'),
(2,1,172,195,20,7495,6,'2026-12-11 00:00:00',40,1505,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',22.9695,35487.8775,'L260041','2029-04-20 00:00:00','FE-7460',1545,580,918.78,22.9695,'V','2026-12-16 07:07:47','2026-04-20 00:00:00'),
(2,1,172,196,19,7513,6,'2026-12-16 00:00:00',40,1545,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.9695,34569.0975,'L260041','2029-04-20 00:00:00','FE-7478',1505,540,918.78,22.9695,'V','2026-12-16 07:09:17','2026-04-20 00:00:00'),
(2,1,172,186,19,7455,21,'2026-12-02 00:00:00',300,1175,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.9134,20049.225,'L260027','2029-03-26 00:00:00','FE-7420',875,200,6874.02,22.9134,'V','2026-12-02 10:05:00','2026-03-26 00:00:00'),
(2,1,172,187,19,7470,3,'2026-12-04 00:00:00',20,875,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.9134,19590.957,'L260026','2029-03-24 00:00:00','FE-7435',855,55,458.268,22.9134,'V','2026-12-04 14:00:49','2026-03-24 00:00:00'),
(2,1,172,188,19,7472,4,'2026-12-04 00:00:00',50,855,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.9134,18445.287,'L260026','2029-03-24 00:00:00','FE-7437',805,5,1145.67,22.9134,'V','2026-12-04 14:56:09','2026-03-24 00:00:00'),
(2,1,172,189,19,7472,5,'2026-12-04 00:00:00',200,805,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.9134,13862.607,'L260027','2029-03-26 00:00:00','FE-7437',605,0,4582.68,22.9134,'V','2026-12-04 14:56:09','2026-03-26 00:00:00'),
(2,1,172,190,19,7492,3,'2026-12-11 00:00:00',20,605,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.9134,13404.339,'L260041','2029-04-20 00:00:00','FE-7457',585,580,458.268,22.9134,'V','2026-12-11 11:22:52','2026-04-20 00:00:00'),
(2,1,172,191,19,7495,6,'2026-12-11 00:00:00',40,585,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',22.9134,12487.803,'L260041','2029-04-20 00:00:00','FE-7460',545,540,916.536,22.9134,'V','2026-12-14 08:09:43','2026-04-20 00:00:00'),
(2,1,173,209,19,7518,4,'2026-12-17 00:00:00',100,451,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',37,12987,'K260071','2029-09-12 00:00:00','FE-7483',351,351,3700,37,'V','2026-12-17 14:34:13','2026-09-12 00:00:00'),
(2,1,173,207,19,7462,3,'2026-12-03 00:00:00',100,556,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',37,16872,'K260071','2029-09-12 00:00:00','FE-7427',456,456,3700,37,'V','2026-12-03 11:51:01','2026-09-12 00:00:00'),
(2,1,173,208,19,7507,3,'2026-12-15 00:00:00',5,456,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',37,16687,'K260071','2029-09-12 00:00:00','FE-7472',451,451,185,37,'V','2026-12-15 09:05:30','2026-09-12 00:00:00'),
(2,1,173,206,19,7455,17,'2026-12-02 00:00:00',200,756,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',37,20572,'K260071','2029-09-12 00:00:00','FE-7420',556,556,7400,37,'V','2026-12-02 10:05:00','2026-09-12 00:00:00'),
(2,1,173,205,19,7454,1,'2026-12-01 00:00:00',4,760,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',37,27972,'K260071','2029-09-12 00:00:00','FE-7419',756,756,148,37,'V','2026-12-01 14:09:17','2026-09-12 00:00:00'),
(2,1,173,204,19,7453,1,'2026-12-01 00:00:00',100,860,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',37,28120,'K260071','2029-09-12 00:00:00','FE-7418',760,760,3700,37,'V','2026-12-01 14:06:03','2026-09-12 00:00:00'),
(2,1,173,203,1,321,3,'2026-12-01 00:00:00',860,0,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',37,31820,'K260071','2029-09-12 00:00:00','2592031753',860,860,31820,37,'V','2026-12-01 14:03:48','2026-09-12 00:00:00'),
(2,1,180,17,47,381,9,'2026-09-09 00:00:00',0,126,'MOVIMIENTO AUTOMATICO DE:','AEV',1.5,189,'A260529','2028-05-03 00:00:00','381',126,126,369,1.5,'V','2026-12-10 17:26:41','2026-05-03 00:00:00'),
(2,1,182,189,19,7513,3,'2026-12-16 00:00:00',100,20345,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4967,30300.6915,'A260574','2029-04-29 00:00:00','FE-7478',20245,8228,149.67,1.4967,'V','2026-12-16 07:09:17','2026-04-29 00:00:00'),
(2,1,182,188,20,7495,3,'2026-12-11 00:00:00',100,20245,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',1.4967,30450.3615,'A260574','2029-04-29 00:00:00','FE-7460',20345,8328,149.67,1.4967,'V','2026-12-16 07:07:47','2026-04-29 00:00:00'),
(2,1,182,187,19,7504,1,'2026-12-15 00:00:00',10,20255,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4967,30300.6915,'A260373','2029-03-29 00:00:00','FE-7469',20245,119,14.967,1.4967,'V','2026-12-15 07:53:23','2026-03-29 00:00:00'),
(2,1,182,186,19,7499,8,'2026-12-14 00:00:00',20,20275,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4967,30315.6585,'A260574','2029-04-29 00:00:00','FE-7464',20255,8228,29.934,1.4967,'V','2026-12-14 12:08:34','2026-04-29 00:00:00'),
(2,1,182,185,19,7495,3,'2026-12-11 00:00:00',100,20375,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4967,30345.5925,'A260574','2029-04-29 00:00:00','FE-7460',20275,8248,149.67,1.4967,'V','2026-12-14 08:09:43','2026-04-29 00:00:00'),
(2,1,182,184,19,7476,1,'2026-12-07 00:00:00',50,20425,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4967,30495.2625,'A260574','2029-04-29 00:00:00','FE-7441',20375,8348,74.835,1.4967,'V','2026-12-07 16:05:20','2026-04-29 00:00:00'),
(2,1,182,183,20,7475,1,'2026-12-07 00:00:00',300,20125,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',1.4967,30570.0975,'A260574','2029-04-29 00:00:00','FE-7440',20425,8398,449.01,1.4967,'V','2026-12-07 15:40:02','2026-04-29 00:00:00'),
(2,1,182,182,19,7475,1,'2026-12-07 00:00:00',300,20425,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4967,30121.0875,'A260574','2029-04-29 00:00:00','FE-7440',20125,8098,449.01,1.4967,'V','2026-12-07 14:54:17','2026-04-29 00:00:00'),
(2,1,182,181,19,7470,1,'2026-12-04 00:00:00',200,20625,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4967,30570.0975,'A260574','2029-04-29 00:00:00','FE-7435',20425,8398,299.34,1.4967,'V','2026-12-04 14:00:49','2026-04-29 00:00:00'),
(2,1,182,180,19,7455,11,'2026-12-02 00:00:00',100,20725,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.4967,30869.4375,'A260373','2029-03-29 00:00:00','FE-7420',20625,129,149.67,1.4967,'V','2026-12-02 10:05:00','2026-03-29 00:00:00'),
(2,1,191,5,47,381,14,'2026-09-09 00:00:00',0,0,'MOVIMIENTO AUTOMATICO DE:','AEV',2.2,0,'A260534','2029-05-06 00:00:00','381',0,0,9108,4,'V','2026-12-10 17:26:41','2026-05-06 00:00:00'),
(2,1,191,6,47,381,15,'2026-09-09 00:00:00',0,0,'MOVIMIENTO AUTOMATICO DE:','AEV',2.2,0,'A260270','2029-09-09 00:00:00','381',0,0,297,4,'V','2026-12-10 17:26:41','2026-03-09 00:00:00'),
(2,1,197,13,19,7463,1,'2026-12-03 00:00:00',20,90,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',10,700,'F250023','2027-11-12 00:00:00','FE-7428',70,50,200,10,'V','2026-12-03 11:52:29','2025-11-12 00:00:00'),
(2,1,197,14,19,7508,2,'2026-12-15 00:00:00',50,70,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',10,200,'F250023','2027-11-12 00:00:00','FE-7473',20,0,500,10,'V','2026-12-15 09:14:39','2025-11-12 00:00:00'),
(2,1,198,63,19,7499,3,'2026-12-14 00:00:00',30,516,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',25,12150,'T260038','2028-03-14 00:00:00','FE-7464',486,311,750,25,'V','2026-12-14 12:08:34','2026-03-14 00:00:00'),
(2,1,198,62,19,7498,1,'2026-12-14 00:00:00',50,566,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',25,12900,'T260038','2028-03-14 00:00:00','FE-7463',516,341,1250,25,'V','2026-12-14 11:40:23','2026-03-14 00:00:00'),
(2,1,198,61,19,7494,2,'2026-12-11 00:00:00',10,576,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',25,14150,'T260038','2028-03-14 00:00:00','FE-7459',566,391,250,25,'V','2026-12-11 15:01:46','2026-03-14 00:00:00'),
(2,1,198,64,1,322,7,'2026-12-11 00:00:00',500,486,'MOVIMIENTO AUTOMATICO DE: INGRESO','KER',25,24650,'F260095','2028-07-30 00:00:00','1199197816',986,675,12500,25,'V','2026-12-14 14:53:13','2026-07-30 00:00:00'),
(2,1,198,57,19,7466,2,'2026-12-04 00:00:00',15,691,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',25,16900,'T260038','2028-03-14 00:00:00','FE-7431',676,501,375,25,'V','2026-12-04 09:28:56','2026-03-14 00:00:00'),
(2,1,198,59,19,7486,1,'2026-12-11 00:00:00',40,636,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',25,14900,'T260038','2028-03-14 00:00:00','FE-7451',596,421,1000,25,'V','2026-12-11 07:27:49','2026-03-14 00:00:00'),
(2,1,198,60,19,7492,1,'2026-12-11 00:00:00',20,596,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',25,14400,'T260038','2028-03-14 00:00:00','FE-7457',576,401,500,25,'V','2026-12-11 11:22:52','2026-03-14 00:00:00'),
(2,1,198,66,19,7510,1,'2026-12-15 00:00:00',125,966,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',25,21025,'T260038','2028-03-14 00:00:00','FE-7475',841,166,3125,25,'V','2026-12-15 09:52:40','2026-03-14 00:00:00'),
(2,1,198,65,19,7500,2,'2026-12-15 00:00:00',20,986,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',25,24150,'T260038','2028-03-14 00:00:00','FE-7465',966,291,500,25,'V','2026-12-15 07:24:31','2026-03-14 00:00:00'),
(2,1,198,58,19,7482,2,'2026-12-11 00:00:00',40,676,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',25,15900,'T260038','2028-03-14 00:00:00','FE-7447',636,461,1000,25,'V','2026-12-11 07:20:40','2026-03-14 00:00:00'),
(2,1,202,7,47,381,3,'2026-09-09 00:00:00',0,4023,'MOVIMIENTO AUTOMATICO DE:','AEV',2,20115,'A250751','2028-10-24 00:00:00','381',4023,2848,5736,5,'V','2026-12-10 17:26:41','2025-10-24 00:00:00'),
(2,1,202,6,47,381,2,'2026-09-09 00:00:00',0,4023,'MOVIMIENTO AUTOMATICO DE:','AEV',2,20115,'A260003','2029-01-31 00:00:00','381',4023,900,1800,5,'V','2026-12-10 17:26:41','2026-01-01 00:00:00'),
(2,1,202,5,47,381,1,'2026-09-09 00:00:00',0,4023,'MOVIMIENTO AUTOMATICO DE:','AEV',2,20115,'A260213','2029-02-22 00:00:00','381',4023,275,550,5,'V','2026-12-10 17:26:41','2026-02-22 00:00:00'),
(2,1,203,5,47,381,4,'2026-09-09 00:00:00',0,50,'MOVIMIENTO AUTOMATICO DE:','AEV',0.8,85,'A250558','2028-08-26 00:00:00','381',50,50,3016,1.7,'V','2026-12-10 17:26:41','2025-08-26 00:00:00'),
(2,1,203,6,19,7480,3,'2026-12-11 00:00:00',50,50,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.7,0,'A250558','2028-08-26 00:00:00','FE-7445',0,0,85,1.7,'V','2026-12-11 07:17:17','2025-08-26 00:00:00'),
(2,1,205,2,47,381,6,'2026-09-09 00:00:00',0,280,'MOVIMIENTO AUTOMATICO DE:','AEV',1.5,420,'A260574','2029-04-29 00:00:00','381',280,280,420,1.5,'V','2026-12-10 17:26:41','2026-04-29 00:00:00'),
(2,1,207,32,19,7484,2,'2026-12-11 00:00:00',200,2973,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',7,19411,'N250911','2028-11-06 00:00:00','FE-7449',2773,1424,1400,7,'V','2026-12-11 07:24:22','2025-11-06 00:00:00'),
(2,1,207,31,47,381,16,'2026-09-09 00:00:00',0,2973,'MOVIMIENTO AUTOMATICO DE:','AEV',5,20811,'N260277','2029-03-29 00:00:00','381',2973,1349,5,7,'V','2026-12-10 17:26:41','2026-03-29 00:00:00'),
(2,1,207,30,47,381,12,'2026-09-09 00:00:00',0,2973,'MOVIMIENTO AUTOMATICO DE:','AEV',5,20811,'Z250163','2028-08-02 00:00:00','381',2973,0,745,7,'V','2026-12-10 17:26:41','2025-08-02 00:00:00'),
(2,1,207,29,47,381,11,'2026-09-09 00:00:00',0,2973,'MOVIMIENTO AUTOMATICO DE:','AEV',5,20811,'N250911','2028-11-06 00:00:00','381',2973,1624,20875,7,'V','2026-12-10 17:26:41','2025-11-06 00:00:00'),
(2,1,207,37,19,7513,1,'2026-12-16 00:00:00',400,2523,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',7,14861,'N250911','2028-11-06 00:00:00','FE-7478',2123,774,2800,7,'V','2026-12-16 07:09:17','2025-11-06 00:00:00'),
(2,1,207,35,19,7495,1,'2026-12-11 00:00:00',400,2523,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',7,14861,'N250911','2028-11-06 00:00:00','FE-7460',2123,774,2800,7,'V','2026-12-14 08:09:43','2025-11-06 00:00:00'),
(2,1,207,27,19,7465,4,'2026-12-04 00:00:00',150,3123,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',12,35676,'N250911','2028-11-06 00:00:00','FE-7430',2973,1624,1800,12,'V','2026-12-04 07:59:07','2025-11-06 00:00:00'),
(2,1,207,28,47,381,10,'2026-09-09 00:00:00',0,2973,'MOVIMIENTO AUTOMATICO DE:','AEV',5,20811,'N260277','2029-02-23 00:00:00','381',2973,1349,6740,7,'V','2026-12-10 17:26:41','2026-02-23 00:00:00'),
(2,1,207,36,20,7495,1,'2026-12-11 00:00:00',400,2123,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',7,17661,'N250911','2028-11-06 00:00:00','FE-7460',2523,1174,2800,7,'V','2026-12-16 07:07:47','2025-11-06 00:00:00'),
(2,1,207,25,19,7455,19,'2026-12-02 00:00:00',500,3773,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',12,39276,'N250911','2028-11-06 00:00:00','FE-7420',3273,1924,6000,12,'V','2026-12-02 10:05:00','2025-11-06 00:00:00'),
(2,1,207,26,19,7461,2,'2026-12-03 00:00:00',150,3273,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',12,37476,'N250911','2028-11-06 00:00:00','FE-7426',3123,1774,1800,12,'V','2026-12-03 10:24:21','2025-11-06 00:00:00'),
(2,1,207,34,19,7489,1,'2026-12-11 00:00:00',200,2723,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',7,17661,'N250911','2028-11-06 00:00:00','FE-7454',2523,1174,1400,7,'V','2026-12-11 07:40:05','2025-11-06 00:00:00'),
(2,1,207,33,19,7488,3,'2026-12-11 00:00:00',50,2773,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',7,19061,'N250911','2028-11-06 00:00:00','FE-7453',2723,1374,350,7,'V','2026-12-11 07:37:03','2025-11-06 00:00:00'),
(2,1,208,7,19,7475,3,'2026-12-07 00:00:00',100,100,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',7,0,'L250180','2027-10-07 00:00:00','FE-7440',0,0,700,7,'V','2026-12-07 14:54:17','2025-10-07 00:00:00'),
(2,1,208,9,47,381,13,'2026-09-09 00:00:00',0,100,'MOVIMIENTO AUTOMATICO DE:','AEV',2,500,'L250180','2027-10-07 00:00:00','381',100,100,300,5,'V','2026-12-10 17:26:41','2025-10-07 00:00:00'),
(2,1,208,8,20,7475,3,'2026-12-07 00:00:00',100,0,'MOVIMIENTO AUTOMATICO DE: INGRESO','AVC',7,700,'L250180','2027-10-07 00:00:00','FE-7440',100,100,700,7,'V','2026-12-07 15:40:02','2025-10-07 00:00:00'),
(2,1,208,6,19,7462,4,'2026-12-03 00:00:00',50,150,'MOVIMIENTO AUTOMATICO DE: EGRESO','KER',7,700,'L250180','2027-10-07 00:00:00','FE-7427',100,100,350,7,'V','2026-12-03 11:51:01','2025-10-07 00:00:00'),
(2,1,208,10,19,7485,1,'2026-12-11 00:00:00',100,100,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5,0,'L250180','2027-10-07 00:00:00','FE-7450',0,0,500,5,'V','2026-12-11 07:29:46','2025-10-07 00:00:00'),
(2,8,71,7,2,19,1,'2026-12-04 00:00:00',1,7,'MOVIMIENTO AUTOMATICO DE: EGRESO','OLM',42.1,252.6,'12856','2028-09-30 00:00:00','19',6,6,42.1,42.1,'V','2026-12-04 10:12:14',NULL),
(2,9,166,145,19,7452,2,'2026-12-01 00:00:00',50,1608,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5,7790,'EM40I2502','2027-08-31 00:00:00','FE-7417',1558,1058,250,5,'V','2026-12-01 12:25:13','2025-03-01 00:00:00'),
(2,9,166,146,19,7512,2,'2026-12-15 00:00:00',50,1558,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',5,7540,'EM40I2502','2027-08-31 00:00:00','FE-7477',1508,1008,250,5,'V','2026-12-15 15:51:49','2025-03-01 00:00:00'),
(2,9,174,173,19,7452,1,'2026-12-01 00:00:00',50,1655,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',4.3,6901.5,'260102','2028-12-31 00:00:00','FE-7417',1605,1605,215,4.3,'V','2026-12-01 12:25:13','2026-01-31 00:00:00'),
(2,9,174,176,19,7512,1,'2026-12-15 00:00:00',200,1295,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',4.3,4708.5,'260102','2028-12-31 00:00:00','FE-7477',1095,1095,860,4.3,'V','2026-12-15 15:51:49','2026-01-31 00:00:00'),
(2,9,174,174,19,7471,1,'2026-12-04 00:00:00',300,1605,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',4.3,5611.5,'260102','2028-12-31 00:00:00','FE-7436',1305,1305,1290,4.3,'V','2026-12-04 14:01:54','2026-01-31 00:00:00'),
(2,9,174,175,19,7505,2,'2026-12-15 00:00:00',10,1305,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',4.3,5568.5,'260102','2028-12-31 00:00:00','FE-7470',1295,1295,43,4.3,'V','2026-12-15 07:54:54','2026-01-31 00:00:00'),
(2,9,181,42,19,7490,1,'2026-12-11 00:00:00',10,1225,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.1309,1374.0435,'250212','2028-02-28 00:00:00','FE-7455',1215,715,11.309,1.1309,'V','2026-12-11 07:42:20','2025-02-28 00:00:00'),
(2,9,181,43,19,7509,1,'2026-12-15 00:00:00',300,1215,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',1.1309,1034.7735,'250212','2028-02-28 00:00:00','FE-7474',915,415,339.27,1.1309,'V','2026-12-15 09:51:16','2025-02-28 00:00:00'),
(2,9,187,22,19,7460,1,'2026-12-03 00:00:00',200,6152,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',2.5,14880,'250805','2028-07-31 00:00:00','FE-7425',5952,5952,500,2.5,'V','2026-12-03 10:45:17','2025-08-01 00:00:00'),
(2,9,187,23,19,7505,1,'2026-12-15 00:00:00',10,5952,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',2.5,14855,'250805','2028-07-31 00:00:00','FE-7470',5942,5942,25,2.5,'V','2026-12-15 07:54:54','2025-08-01 00:00:00'),
(2,12,201,7,19,7506,1,'2026-12-15 00:00:00',4,10,'MOVIMIENTO AUTOMATICO DE: EGRESO','AVC',7.75,46.5,'A5B035','2027-01-31 00:00:00','FE-7471',6,6,31,7.75,'V','2026-12-15 07:56:18','2025-02-01 00:00:00')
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
