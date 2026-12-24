-- 594 · Documentos de pago de los recibos migrados.
--   Los depósitos y las notas de crédito migrados a Bancos traen el número interno del recibo que cobraron (recibo_anterior), pero ese vínculo
--   no estaba en la pestaña «Documento de pago» de Recibos. Este script lo lleva a la tabla del script 593.
--   · No crea ni cambia documentos bancarios, partidas, recibos, pagos ni saldos: solo agrega el enlace (enlazado = verdadero).
--   · No toca los recibos que ya tienen documentos de pago ni los anulados.
-- Parte 1: por número de recibo. Parte 2: por cuenta, número y valor del documento. Parte 3: «Liquidada» como en el sistema
--   anterior. Parte 4: resultado por empresa y año.
-- Se ejecuta después del script 593. Se puede ejecutar más de una vez (por ejemplo, después de migrar otro lote de Bancos).

-- Parte 1 · El documento bancario dice de qué recibo es (misma empresa y mismo número interno del recibo).
-- Se exige además el mismo valor o el mismo cliente, para no enlazar por una coincidencia de números.
insert into public.recibo_venta_documentos (recibo_id, linea, tipo, fecha, cuenta_bancaria_id, numero, valor, tipo_cambio, descripcion, transaccion_id, movimiento_id, enlazado, usuario, fecha_operacion)
select r.id, row_number() over (partition by r.id order by m.fecha, m.id), case m.tipo when 'DEPOSITO' then 'DEPOSITO' else 'TRANSFERENCIA' end, coalesce(m.fecha, r.fecha), m.cuenta_bancaria_id,
       coalesce(nullif(upper(trim(m.numero_documento)), ''), m.folio::text), m.valor, case when coalesce(m.tipo_cambio, 0) > 0 then m.tipo_cambio else 1 end,
       upper(nullif(trim(m.descripcion), '')), m.transaccion_id, m.id, true, coalesce(nullif(trim(m.usuario), ''), 'MIGRADO'), coalesce(m.fecha_operacion, m.creado_en, now())
from public.recibos_venta r
join public.movimientos_bancarios m on m.localidad_id = r.localidad_id and trim(m.recibo_anterior) = r.recibo_anterior::text
where r.recibo_anterior is not null and r.estado <> 'ANULADO'
  and m.tipo in ('DEPOSITO', 'NOTA_CREDITO') and m.estado = 'ACTIVO' and m.valor > 0 and m.cuenta_bancaria_id is not null
  and m.moneda_id is not distinct from r.moneda_id
  and (abs(m.valor - r.valor) <= 0.005 or m.cliente_codigo_anterior = r.cliente_codigo_anterior)
  and not exists (select 1 from public.recibo_venta_documentos d where d.recibo_id = r.id)
  and not exists (select 1 from public.recibo_venta_documentos d where d.movimiento_id = m.id);

-- Parte 2 · Documentos bancarios que no dicen el recibo: se enlazan solo si la cuenta, el número y el valor son los mismos que tiene
-- anotados el recibo, y si esa coincidencia es única (un solo documento para el recibo y un solo recibo para el documento).
with r as (
  select x.id, x.localidad_id, x.moneda_id, x.fecha, x.valor, regexp_replace(upper(x.cuenta_bancaria), '[^0-9A-Z]', '', 'g') cuenta, ltrim(regexp_replace(upper(x.documento), '[^0-9A-Z]', '', 'g'), '0') numero
  from public.recibos_venta x
  where x.estado <> 'ANULADO' and x.valor > 0 and x.documento ~ '[0-9]{4}' and nullif(trim(x.cuenta_bancaria), '') is not null
    and not exists (select 1 from public.recibo_venta_documentos d where d.recibo_id = x.id)
), m as (
  select x.*, regexp_replace(upper(b.numero), '[^0-9A-Z]', '', 'g') cuenta, ltrim(regexp_replace(upper(x.numero_documento), '[^0-9A-Z]', '', 'g'), '0') numero
  from public.movimientos_bancarios x join public.cuentas_bancarias b on b.id = x.cuenta_bancaria_id
  where x.tipo in ('DEPOSITO', 'NOTA_CREDITO') and x.estado = 'ACTIVO' and nullif(trim(x.recibo_anterior), '') is null
    and not exists (select 1 from public.recibo_venta_documentos d where d.movimiento_id = x.id)
), pares as (
  select r.id recibo_id, m.id mov, count(*) over (partition by r.id) del_recibo, count(*) over (partition by m.id) del_mov
  from r join m on m.localidad_id = r.localidad_id and m.cuenta = r.cuenta and m.numero = r.numero and m.valor = r.valor and m.moneda_id is not distinct from r.moneda_id
    and abs(m.fecha - r.fecha) <= 60
)
insert into public.recibo_venta_documentos (recibo_id, linea, tipo, fecha, cuenta_bancaria_id, numero, valor, tipo_cambio, descripcion, transaccion_id, movimiento_id, enlazado, usuario, fecha_operacion)
select p.recibo_id, 1, case m.tipo when 'DEPOSITO' then 'DEPOSITO' else 'TRANSFERENCIA' end, m.fecha, m.cuenta_bancaria_id, upper(trim(m.numero_documento)), m.valor,
       case when coalesce(m.tipo_cambio, 0) > 0 then m.tipo_cambio else 1 end, upper(nullif(trim(m.descripcion), '')), m.transaccion_id, m.id, true,
       coalesce(nullif(trim(m.usuario), ''), 'MIGRADO'), coalesce(m.fecha_operacion, m.creado_en, now())
from pares p join public.movimientos_bancarios m on m.id = p.mov
where p.del_recibo = 1 and p.del_mov = 1;

-- Parte 3 · Documentos de Liquidación de Facturas: «Liquidada» sigue al recibo (LIQUIDADO, o con su documento en Bancos), como en el sistema
-- anterior; una factura pagada con un recibo que todavía no se liquida aparece sin marcar aunque su saldo sea cero.
-- El permiso de lectura (usuario activo, el mismo de esas tablas) se revisa una sola vez y no en cada fila: así la consulta no pasa del
-- tiempo máximo de Supabase, que dejaba la pantalla sin datos.
create or replace function public.ventas_documentos_liquidacion(p_localidad bigint, p_tipo text default 'TODOS', p_documento text default null, p_nombre text default null,
  p_factura text default null, p_cliente bigint default null, p_desde date default null, p_hasta date default null, p_limite integer default 1000)
returns jsonb language sql stable security definer set search_path = '' as $$
with pagos as materialized (
  select p.id, p.fecha, p.forma, p.documento, p.banco, p.valor, p.movimiento_id, p.nota_anterior, p.cuenta_bancaria_id, p.cuenta_bancaria_anterior,
         f.id factura_id, coalesce(f.serie || '-' || f.numero_dte, 'Interna ' || f.numero) factura, f.numero factura_numero, f.total, f.saldo, f.nombre, f.cliente_codigo,
         r.id recibo_id, r.numero recibo_numero, r.serie recibo_serie, r.recibo_fisico::text recibo_fisico, r.fecha recibo_fecha, r.valor recibo_valor, r.situacion recibo_situacion,
         r.forma r_forma, r.cuenta_bancaria r_cuenta, r.banco r_banco, r.documento r_documento, r.valor_documento r_valor
  from public.factura_venta_pagos p join public.facturas_venta f on f.id = p.factura_id left join public.recibos_venta r on r.id = p.recibo_id
  where (select public.usuario_activo()) and f.localidad_id = p_localidad and f.estado <> 'ANULADA'
    and (p_desde is null or p.fecha >= p_desde) and (p_hasta is null or p.fecha <= p_hasta)
    and (p_cliente is null or f.cliente_id = p_cliente)
    and (nullif(trim(p_nombre), '') is null or f.nombre ilike '%' || trim(p_nombre) || '%' or f.cliente_codigo::text = trim(p_nombre))
    and (nullif(trim(p_factura), '') is null or concat_ws('-', f.serie, f.numero_dte) ilike '%' || trim(p_factura) || '%' or f.numero::text = trim(p_factura))
), docs as (
  -- Documentos de pago del recibo
  select p.id pago, d.tipo, cb.numero cuenta, coalesce(nullif(trim(m.numero_documento), ''), d.numero) numero, coalesce(m.fecha, d.fecha) fecha, d.valor, m.id mov
    from pagos p join public.recibo_venta_documentos d on d.recibo_id = p.recibo_id
    left join public.movimientos_bancarios m on m.id = d.movimiento_id and m.estado = 'ACTIVO' left join public.cuentas_bancarias cb on cb.id = d.cuenta_bancaria_id
  union all
  -- Documento bancario ligado al pago
  select p.id, case m.tipo when 'DEPOSITO' then 'DEPOSITO' else 'TRANSFERENCIA' end, cb.numero, coalesce(nullif(trim(m.numero_documento), ''), m.folio::text), m.fecha, m.valor, m.id
    from pagos p join public.movimientos_bancarios m on m.id = p.movimiento_id and m.estado = 'ACTIVO' left join public.cuentas_bancarias cb on cb.id = m.cuenta_bancaria_id
    where not exists (select 1 from public.recibo_venta_documentos d where d.recibo_id = p.recibo_id)
  union all
  -- Solo anotado: en el pago (nota del sistema anterior o pago directo) o en el encabezado del recibo
  select p.id, case when p.nota_anterior is not null then 'TRANSFERENCIA' when coalesce(p.r_forma, p.forma) = 'DEPÓSITO' then 'DEPOSITO' else 'TRANSFERENCIA' end,
         coalesce(cb.numero, p.cuenta_bancaria_anterior, nullif(trim(p.r_cuenta), ''), nullif(trim(p.r_banco), ''), p.banco),
         coalesce(p.nota_anterior::text, case when p.recibo_id is null then p.documento else p.r_documento end),
         coalesce(p.recibo_fecha, p.fecha), case when p.recibo_id is null then p.valor else coalesce(nullif(p.r_valor, 0), p.recibo_valor) end, null
    from pagos p left join public.cuentas_bancarias cb on cb.id = p.cuenta_bancaria_id
    where not exists (select 1 from public.recibo_venta_documentos d where d.recibo_id = p.recibo_id)
      and not exists (select 1 from public.movimientos_bancarios m where m.id = p.movimiento_id and m.estado = 'ACTIVO')
      and (p.nota_anterior is not null or (coalesce(p.r_forma, p.forma) in ('DEPÓSITO', 'TRANSFERENCIA')
           and nullif(trim(case when p.recibo_id is null then p.documento else p.r_documento end), '') is not null))
), porpago as (
  select d.pago,
         jsonb_agg(jsonb_build_object('cuenta', d.cuenta, 'numero', d.numero, 'fecha', d.fecha, 'valor', d.valor, 'mov', d.mov, 'en_bancos', d.mov is not null) order by d.fecha, d.numero) filter (where d.tipo = 'DEPOSITO') dep,
         jsonb_agg(jsonb_build_object('cuenta', d.cuenta, 'numero', d.numero, 'fecha', d.fecha, 'valor', d.valor, 'mov', d.mov, 'en_bancos', d.mov is not null) order by d.fecha, d.numero) filter (where d.tipo = 'TRANSFERENCIA') tra,
         bool_and(d.mov is not null) bancos, bool_or(d.numero ilike '%' || trim(p_documento) || '%') coincide
  from docs d group by d.pago
), filas as materialized (
  select p.*, x.dep, x.tra, case when p.recibo_id is null then p.saldo <= 0.005 else p.recibo_situacion = 'LIQUIDADO' or coalesce(x.bancos, false) end liquidada from pagos p left join porpago x on x.pago = p.id
  where (coalesce(p_tipo, 'TODOS') = 'TODOS' or (p_tipo = 'RECIBOS' and p.recibo_id is not null) or (p_tipo = 'DEPOSITOS' and x.dep is not null)
         or (p_tipo = 'TRANSFERENCIAS' and x.tra is not null) or (p_tipo = 'SIN_BANCO' and x.bancos is not true))
    and (nullif(trim(p_documento), '') is null or x.coincide or p.recibo_fisico = trim(p_documento) or p.recibo_numero::text = trim(p_documento)
         or concat_ws('-', p.recibo_serie, p.recibo_fisico) ilike '%' || trim(p_documento) || '%')
), facts as (select factura_id, max(total) total, max(saldo) saldo, bool_and(coalesce(liquidada, false)) liquidada from filas group by factura_id
), lim as (select * from filas order by fecha desc, id desc limit greatest(1, least(coalesce(p_limite, 1000), 20000)))
select jsonb_build_object(
  'n', (select count(*) from filas), 'abono', (select coalesce(sum(valor), 0) from filas),
  'total_facturas', (select coalesce(sum(total), 0) from facts), 'saldo', (select coalesce(sum(saldo), 0) from facts),
  'facturas', (select count(*) from facts), 'liquidadas', (select count(*) from facts where liquidada and saldo <= 0.005),
  'filas', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'fecha', l.fecha, 'forma', l.forma, 'abono', l.valor, 'factura_id', l.factura_id, 'factura', l.factura, 'factura_numero', l.factura_numero,
      'total', l.total, 'saldo', l.saldo, 'liquidada', coalesce(l.liquidada, false), 'nombre', l.nombre, 'cliente_codigo', l.cliente_codigo, 'recibo_id', l.recibo_id, 'recibo_numero', l.recibo_numero, 'recibo_serie', l.recibo_serie, 'recibo_fisico', l.recibo_fisico,
      'recibo_fecha', l.recibo_fecha, 'recibo_valor', l.recibo_valor, 'depositos', coalesce(l.dep, '[]'::jsonb), 'transferencias', coalesce(l.tra, '[]'::jsonb)) order by l.fecha desc, l.id desc) from lim l), '[]'::jsonb));
$$;
revoke all on function public.ventas_documentos_liquidacion(bigint, text, text, text, text, bigint, date, date, integer) from public, anon;
grant execute on function public.ventas_documentos_liquidacion(bigint, text, text, text, text, bigint, date, date, integer) to authenticated;
notify pgrst, 'reload schema';

-- Parte 4 · Resultado (solo consulta): recibos vigentes por empresa y año.
--   con_documento: ya muestran su documento de pago. no_cuadran: sus documentos no suman el valor del recibo.
--   por_buscar: no lo muestran, pero en Bancos hay un documento libre por el mismo valor (hasta 10 días antes o después): se revisan con «Buscar en Bancos».
--   no_esta_en_bancos: su documento no se encontró en los movimientos bancarios.
--   ultimo_recibo y ultimo_en_bancos: hasta qué fecha hay recibos y depósitos o notas de crédito de la empresa.
with r as (
  select x.id, x.localidad_id, x.fecha, x.valor, x.moneda_id, d.n, d.suma
  from public.recibos_venta x
  left join (select recibo_id, count(*) n, sum(valor) suma from public.recibo_venta_documentos where movimiento_id is not null group by recibo_id) d on d.recibo_id = x.id
  where x.estado <> 'ANULADO'
), libres as (
  select m.localidad_id, m.fecha, m.valor, m.moneda_id from public.movimientos_bancarios m
  where m.tipo in ('DEPOSITO', 'NOTA_CREDITO') and m.estado = 'ACTIVO' and not exists (select 1 from public.recibo_venta_documentos d where d.movimiento_id = m.id)
), e as (
  select r.*, r.n is null and exists (select 1 from libres l where l.localidad_id = r.localidad_id and l.valor = r.valor and l.moneda_id is not distinct from r.moneda_id and abs(l.fecha - r.fecha) <= 10) posible from r
)
select o.codigo || '-' || lpad(l.correlativo::text, 2, '0') as empresa, extract(year from e.fecha)::integer as anio, count(*) as recibos,
       count(e.n) as con_documento, count(*) filter (where abs(e.suma - e.valor) > 0.005) as no_cuadran,
       count(*) filter (where e.posible) as por_buscar, count(*) filter (where e.n is null and not e.posible) as no_esta_en_bancos,
       max(e.fecha) as ultimo_recibo,
       (select max(m.fecha) from public.movimientos_bancarios m where m.localidad_id = e.localidad_id and m.tipo in ('DEPOSITO', 'NOTA_CREDITO') and m.estado = 'ACTIVO') as ultimo_en_bancos
from e join public.localidades l on l.id = e.localidad_id join public.organizaciones o on o.id = l.organizacion_id
group by 1, 2, e.localidad_id order by 1, 2 desc;
