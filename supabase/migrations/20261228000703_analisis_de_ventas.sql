-- 703 · Análisis de Ventas (Facturación y ventas · Procesos).
--   1) analisis_ventas_datos: notas de crédito y abono por producto, vendedor de cada factura e historial de compra de cada cliente,
--      para la pantalla que reúne costo, gastos, precios, clientes y venta prevista. Las ventas y sus costos salen de ganancia_lineas (702).
--   2) Registra la pantalla en Roles módulos y da consulta a los mismos roles que ya ven «Cálculo de la ganancia neta».
--   Solo lectura de datos existentes. Se puede repetir.
create or replace function public.analisis_ventas_datos(p_localidad bigint, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare v_org bigint; v_ini date := least(p_desde, p_hasta - 730); v jsonb;
begin
  select organizacion_id into v_org from public.localidades where id = p_localidad;
  if v_org is null or not public.ganancia_ve(v_org) then raise exception 'Este reporte necesita permiso de Contabilidad y de Facturación en la empresa.' using errcode = '42501'; end if;
  with fac as materialized (
    select f.id, (f.fecha_emision at time zone 'America/Guatemala')::date fecha, f.nombre, f.contacto, f.telefono,
      -- Mismo cliente: por su código; si la factura no lo tiene, por su NIT; y si es consumidor final, por su nombre.
      case when f.cliente_id is not null then 'C' || f.cliente_id
        when upper(regexp_replace(coalesce(nullif(f.nit, ''), nullif(f.nit_externo, ''), nullif(f.nit_anterior, ''), 'CF'), '[^0-9A-Za-z]', '', 'g')) not in ('CF', '') then 'N' || upper(regexp_replace(coalesce(nullif(f.nit, ''), nullif(f.nit_externo, ''), f.nit_anterior), '[^0-9A-Za-z]', '', 'g'))
        else 'X' || upper(btrim(coalesce(f.nombre, ''))) end clave,
      coalesce(nullif(btrim(ve.nombre), ''), nullif(btrim(f.vendedor_nombre_anterior), '')) vendedor,
      (f.total - coalesce(f.iva, 0)) * case when m.iso <> 'GTQ' and abs(coalesce(f.total_mi, 0) - f.total) <= 0.02 then coalesce(nullif(f.tipo_cambio, 0), 1) else 1 end neto
    from public.facturas_venta f left join public.monedas m on m.id = f.moneda_id left join public.vendedores ve on ve.id = f.vendedor_id
    where f.localidad_id = p_localidad and f.estado <> 'ANULADA' and f.fecha_emision < (p_hasta + 1)::timestamp at time zone 'America/Guatemala'
  ), dias as (
    select clave, fecha, round(sum(neto), 2) neto from fac where fecha >= v_ini group by 1, 2
  ), cli as (
    select clave, min(fecha) primera from fac group by 1
  ), ult as (
    select distinct on (clave) clave, nombre, vendedor from fac where fecha >= v_ini order by clave, fecha desc, id desc
  ), con as (
    select distinct on (clave) clave, nullif(btrim(contacto), '') contacto, nullif(btrim(telefono), '') telefono from fac where fecha >= v_ini and (nullif(btrim(contacto), '') is not null or nullif(btrim(telefono), '') is not null) order by clave, fecha desc, id desc
  ), notas as (
    select n.id, n.valor from public.notas_venta n where n.localidad_id = p_localidad and n.tipo in ('CRÉDITO', 'ABONO') and n.estado <> 'ANULADA'
      and n.fecha_emision >= p_desde::timestamp at time zone 'America/Guatemala' and n.fecha_emision < (p_hasta + 1)::timestamp at time zone 'America/Guatemala'
  )
  select jsonb_build_object(
    'notas', jsonb_build_object('documentos', (select count(*) from notas), 'total', (select coalesce(round(sum(valor), 2), 0) from notas),
      'productos', (select coalesce(jsonb_agg(z), '[]') from (select l.producto_id, sum(l.cantidad) cantidad, round(sum(l.total), 2) total from public.nota_venta_lineas l join notas on notas.id = l.nota_id where l.producto_id is not null group by 1) z)),
    'vendedores', (select coalesce(jsonb_object_agg(id, vendedor), '{}') from fac where vendedor is not null and fecha >= least(p_desde - 366, v_ini)),
    'clientes', (select coalesce(jsonb_agg(jsonb_build_object('clave', u.clave, 'nombre', u.nombre, 'vendedor', u.vendedor, 'contacto', con.contacto, 'telefono', con.telefono, 'primera', cli.primera, 'compras', d.compras)), '[]')
      from ult u join cli using (clave) left join con using (clave) join lateral (select jsonb_agg(jsonb_build_array(x.fecha, x.neto) order by x.fecha) compras from dias x where x.clave = u.clave) d on true)
  ) into v;
  return v;
end $$;
revoke all on function public.analisis_ventas_datos(bigint, date, date) from public, anon;
grant execute on function public.analisis_ventas_datos(bigint, date, date) to authenticated;

insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select m.id, 'procesos', 'Ventas Inteligentes', 'analisis-ventas', 'Análisis de Ventas', (select coalesce(max(orden), 0) + 1 from public.opciones_sistema)
from public.modulos_sistema m where m.codigo = 2 and m.modulo_mayor_id is null
  and not exists (select 1 from public.opciones_sistema o where o.modulo_id = m.id and o.clave = 'analisis-ventas');

insert into public.rol_accesos (rol_id, opcion_id, ver, crear, modificar, anular, imprimir)
select a.rol_id, n.id, true, false, false, false, a.imprimir
from public.rol_accesos a join public.opciones_sistema g on g.id = a.opcion_id and g.clave = 'ganancia-neta' join public.opciones_sistema n on n.modulo_id = g.modulo_id and n.clave = 'analisis-ventas'
where a.ver on conflict (rol_id, opcion_id) do nothing;

notify pgrst, 'reload schema';
select 'Script 703 aplicado: Análisis de Ventas' as resultado;
