-- 629 · Copia los clientes de la empresa 4-01 a la empresa de prueba 1-01.
--   No copia los que tienen solo números en el nombre o en la razón social, ni los que ya existen en 1-01
--   (mismo documento; si es Consumidor final, mismo nombre). Se puede ejecutar de nuevo: solo agrega los que falten.
--   La empresa 4-01 no se modifica. Vendedor, tipo de precio y bodega se ligan solo si 1-01 tiene uno con el mismo nombre.
do $$
declare o public.localidades; d public.localidades; r record; v_libre integer; v_n integer := 0;
begin
  select * into strict o from public.localidades where codigo = '4-01';
  select * into strict d from public.localidades where codigo = '1-01';
  perform pg_advisory_xact_lock(4817, d.id::integer);
  select greatest(coalesce(max(codigo), 0), 0) into v_libre from public.clientes where localidad_id in (o.id, d.id);
  for r in
    select c.*, exists (select 1 from public.clientes y where y.localidad_id = d.id and y.codigo = c.codigo) as ocupado,
      (select min(x.id) from public.vendedores x, public.vendedores y where y.id = c.vendedor_id and x.localidad_id = d.id and upper(trim(x.nombre)) = upper(trim(y.nombre))) as vend,
      (select min(x.id) from public.tipos_precio x, public.tipos_precio y where y.id = c.tipo_precio_id and x.localidad_id = d.id and upper(trim(x.nombre)) = upper(trim(y.nombre))) as prec,
      (select min(x.id) from public.bodegas x, public.bodegas y where y.id = c.bodega_id and x.localidad_id = d.id and upper(trim(x.nombre)) = upper(trim(y.nombre))) as bod
    from public.clientes c
    where c.localidad_id = o.id
      -- Solo números (con o sin guiones, puntos, espacios o la K final de un NIT).
      and regexp_replace(upper(c.nombre), '[^0-9A-ZÁÉÍÓÚÜÑ]', '', 'g') !~ '^[0-9]*K?$'
      and (nullif(trim(c.razon_social), '') is null or regexp_replace(upper(c.razon_social), '[^0-9A-ZÁÉÍÓÚÜÑ]', '', 'g') !~ '^[0-9]+K?$')
      and not exists (select 1 from public.clientes y where y.localidad_id = d.id and y.tipo_documento = c.tipo_documento and y.documento = c.documento and (c.tipo_documento <> 'CF' or y.nombre = c.nombre))
    order by c.codigo
  loop
    -- Conserva el número del cliente; si en 1-01 ya está ocupado recibe uno nuevo.
    if r.ocupado then v_libre := v_libre + 1; end if;
    insert into public.clientes (organizacion_id, localidad_id, codigo, tipo_documento, documento, nombre, razon_social, estado, tipo_cliente, contacto, telefono, correo,
      vendedor_id, tipo_precio_id, bodega_id, modo_entrega, aplicar_detalle, pais_id, departamento_id, municipio_id, codigo_postal, direccion,
      forma_pago, dias_credito, monto_credito, exp_pais_id, exp_consignatario, exp_direccion, exp_codigo_comprador, exp_incoterm)
    values (d.organizacion_id, d.id, case when r.ocupado then v_libre else r.codigo end, r.tipo_documento, r.documento, r.nombre, r.razon_social, r.estado, r.tipo_cliente, r.contacto, r.telefono, r.correo,
      r.vend, r.prec, r.bod, r.modo_entrega, r.aplicar_detalle, r.pais_id, r.departamento_id, r.municipio_id, r.codigo_postal, r.direccion,
      r.forma_pago, r.dias_credito, r.monto_credito, r.exp_pais_id, r.exp_consignatario, r.exp_direccion, r.exp_codigo_comprador, r.exp_incoterm);
    v_n := v_n + 1;
  end loop;
  perform set_config('fin.copiados', v_n::text, false);
end $$;
select current_setting('fin.copiados') as clientes_copiados,
  (select count(*) from public.clientes c join public.localidades l on l.id = c.localidad_id where l.codigo = '4-01') as clientes_en_4_01,
  (select count(*) from public.clientes c join public.localidades l on l.id = c.localidad_id where l.codigo = '4-01'
     and (regexp_replace(upper(c.nombre), '[^0-9A-ZÁÉÍÓÚÜÑ]', '', 'g') ~ '^[0-9]*K?$' or regexp_replace(upper(coalesce(c.razon_social, '')), '[^0-9A-ZÁÉÍÓÚÜÑ]', '', 'g') ~ '^[0-9]+K?$')) as excluidos_por_numericos,
  (select count(*) from public.clientes c join public.localidades l on l.id = c.localidad_id where l.codigo = '1-01') as clientes_en_1_01;
