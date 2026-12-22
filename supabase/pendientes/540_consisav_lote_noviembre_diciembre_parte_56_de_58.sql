-- Script 540 · parte 56 de 58: proceso de partidas (sin datos: se sube al repositorio). Ejecutar después de la parte 55.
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
