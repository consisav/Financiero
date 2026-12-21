-- 534 · Armar producto: nombre, código de producto, código de barras y fecha automáticos.
-- Reemplaza inv_armar_producto (script 526). El usuario ya no define ni altera estos datos:
--  · Nombre del producto nuevo: «KIT » + los componentes (primero el de mayor costo; con su cantidad por unidad
--    cuando no es 1), separados por « + ». Si ese nombre ya existe en la empresa se le agrega (2), (3)…
--  · Código de producto: ARM- + el número de artículo que asigna el sistema.
--  · Código de barras: el interno EAN-13 de la empresa.
--  · Fecha: la de hoy en Guatemala; usuario y hora: los de la sesión al grabar.
-- Requiere los scripts 524 a 526. Se puede ejecutar más de una vez.

create or replace function public.inv_armar_producto(p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_loc bigint := (p_datos->>'localidad_id')::bigint; v_org bigint;
  v_bod bigint := (p_datos->>'bodega_id')::bigint;
  v_fecha date := (now() at time zone 'America/Guatemala')::date;
  v_cant numeric := coalesce((p_datos->>'cantidad')::numeric, 0);
  v_prod bigint := nullif(p_datos->>'producto_id', '')::bigint; v_nuevo boolean := false;
  v_p jsonb := p_datos->'producto'; v_nombre text; v_base text; v_k integer := 1; v_codigo bigint; v_cprod text;
  v_id bigint; v_num integer; v_costo numeric := 0; v_cu numeric; v_n integer := 0;
  c record; v_ex numeric; v_falta text := '';
  v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
  v_ahora timestamptz := now(); x record;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para armar productos.'; end if;
  select organizacion_id into v_org from public.localidades where id = v_loc;
  if v_org is null then raise exception 'Elige la empresa.'; end if;
  if v_bod is null or not exists (select 1 from public.bodegas b where b.id = v_bod and b.localidad_id = v_loc) then raise exception 'Elige la bodega.'; end if;
  if v_cant <= 0 then raise exception 'Indica cuántas unidades vas a armar.'; end if;
  if jsonb_array_length(coalesce(p_datos->'componentes', '[]'::jsonb)) < 1 then raise exception 'Marca al menos un producto para armar.'; end if;

  -- Componentes: suma por producto, costo del catálogo (precio de costo) y existencia en la bodega.
  create temp table if not exists tmp_armado (producto_id bigint primary key, cant_u numeric, cant_t numeric, cu numeric, nombre text) on commit drop;
  truncate pg_temp.tmp_armado;
  insert into pg_temp.tmp_armado (producto_id, cant_u, cant_t, cu, nombre)
  select p.id, sum(e.cant), sum(e.cant) * v_cant, round(coalesce(max(e.costo), p.precio_costo, 0), 4), p.nombre
    from (select (j->>'producto_id')::bigint pid, (j->>'cantidad')::numeric cant, nullif(j->>'costo', '')::numeric costo from jsonb_array_elements(p_datos->'componentes') j) e
    join public.productos p on p.id = e.pid and p.localidad_id = v_loc
   where e.cant > 0 group by p.id, p.precio_costo, p.nombre;
  if (select count(*) from pg_temp.tmp_armado) <> (select count(distinct (j->>'producto_id')::bigint) from jsonb_array_elements(p_datos->'componentes') j) then
    raise exception 'Revisa los productos marcados: alguno no es de esta empresa o no tiene cantidad.';
  end if;
  if exists (select 1 from pg_temp.tmp_armado where cu < 0) then raise exception 'El costo de un componente no puede ser negativo.'; end if;
  if v_prod is not null and exists (select 1 from pg_temp.tmp_armado where producto_id = v_prod) then raise exception 'El producto armado no puede ser uno de sus componentes.'; end if;
  for c in select * from pg_temp.tmp_armado loop
    select coalesce(sum(existencia), 0) into v_ex from public.existencias where producto_id = c.producto_id and bodega_id = v_bod;
    if v_ex < c.cant_t then v_falta := v_falta || format(E'\n· %s: hay %s, se necesitan %s', c.nombre, trim(to_char(v_ex, 'FM999G999G990D####')), trim(to_char(c.cant_t, 'FM999G999G990D####'))); end if;
  end loop;
  if v_falta <> '' then raise exception 'No hay existencia suficiente en la bodega:%', v_falta; end if;
  select coalesce(sum(round(cant_t * cu, 2)), 0) into v_costo from pg_temp.tmp_armado;
  v_cu := round(v_costo / v_cant, 4);
  -- Costos corregidos en la pantalla: se guardan en el catálogo de cada componente si así se pidió.
  if coalesce((p_datos->>'actualizar_costos')::boolean, false) then
    update public.productos p set precio_costo = t.cu from pg_temp.tmp_armado t where p.id = t.producto_id and coalesce(p.precio_costo, 0) <> t.cu;
  end if;
  -- 1. Producto nuevo (o el ya existente) con el costo unitario del armado.
  if v_prod is null then
    -- Nombre automático a partir de los componentes.
    select left('KIT ' || string_agg(case when cant_u <> 1 then rtrim(rtrim(to_char(cant_u, 'FM9999999990.0000'), '0'), '.') || ' ' else '' end || upper(trim(nombre)), ' + '
                 order by cu * cant_u desc, upper(trim(nombre)), producto_id), 190)
      into v_base from pg_temp.tmp_armado;
    v_nombre := v_base;
    while exists (select 1 from public.productos where localidad_id = v_loc and upper(nombre) = v_nombre) loop
      v_k := v_k + 1; v_nombre := v_base || ' (' || v_k || ')';
    end loop;
    insert into public.productos (codigo, organizacion_id, localidad_id, nombre, codigo_producto, clasificacion_id, tipo_producto_id, tipo_medida_id, presentacion_id, precio_costo, estado, bodega_id)
    values (0, v_org, v_loc, v_nombre, null, nullif(v_p->>'clasificacion_id', '')::bigint, nullif(v_p->>'tipo_producto_id', '')::bigint,
            nullif(v_p->>'tipo_medida_id', '')::bigint, nullif(v_p->>'presentacion_id', '')::bigint, v_cu, 'ACTIVO', v_bod)
    returning id, codigo into v_prod, v_codigo;
    -- Código de producto automático: ARM- + artículo (si otro producto ya lo usa, se le agrega el id).
    v_cprod := 'ARM-' || v_codigo;
    if exists (select 1 from public.productos where localidad_id = v_loc and id <> v_prod and upper(codigo_producto) = v_cprod) then v_cprod := v_cprod || '-' || v_prod; end if;
    update public.productos
       set codigo_producto = v_cprod,
           codigo_barras = coalesce(nullif(trim(codigo_barras), ''), public.producto_codigo_barras_interno(localidad_id, codigo))
     where id = v_prod;
    v_nuevo := true;
  else
    if not exists (select 1 from public.productos where id = v_prod and localidad_id = v_loc) then raise exception 'El producto a armar no es de esta empresa.'; end if;
    update public.productos set precio_costo = v_cu where id = v_prod;
  end if;

  select coalesce(max(numero), 0) + 1 into v_num from public.inv_armados where localidad_id = v_loc;
  insert into public.inv_armados (organizacion_id, localidad_id, numero, fecha, bodega_id, producto_id, producto_nuevo, cantidad, costo_total, costo_unitario, observaciones, usuario)
  values (v_org, v_loc, v_num, v_fecha, v_bod, v_prod, v_nuevo, v_cant, v_costo, v_cu, nullif(trim(p_datos->>'observaciones'), ''), v_quien)
  returning id into v_id;
  insert into public.inv_armado_lineas (armado_id, producto_id, cantidad_unidad, cantidad_total, costo_unitario, costo_total)
  select v_id, producto_id, cant_u, cant_t, cu, round(cant_t * cu, 2) from pg_temp.tmp_armado;

  -- 2. Salida de los componentes y 3. ingreso del producto armado.
  insert into public.inventario_movimientos (organizacion_id, localidad_id, producto_id, bodega_id, fecha, cantidad, costo_unitario, origen, lote, usuario, armado_id, documento_fisico, observaciones)
  select v_org, v_loc, producto_id, v_bod, v_fecha, -cant_t, cu, 'ARMADO', '', v_quien, v_id, 'ARMADO ' || v_num, 'DESPACHO UNIFICACIÓN PRODUCTO ' || v_num || ' · componente de ' || (select nombre from public.productos where id = v_prod)
    from pg_temp.tmp_armado;
  get diagnostics v_n = row_count;
  insert into public.inventario_movimientos (organizacion_id, localidad_id, producto_id, bodega_id, fecha, cantidad, costo_unitario, origen, lote, usuario, armado_id, documento_fisico, observaciones)
  values (v_org, v_loc, v_prod, v_bod, v_fecha, v_cant, v_cu, 'ARMADO', '', v_quien, v_id, 'ARMADO ' || v_num, 'INGRESO ARMADO ' || v_num || ' · ' || v_n || ' componente(s)');

  -- 4. Precios de venta por tipo de precio.
  for x in select (j->>'tipo_precio_id')::bigint tp, round((j->>'precio')::numeric, 2) pr from jsonb_array_elements(coalesce(p_datos->'precios', '[]'::jsonb)) j
            where (j->>'precio') is not null and (j->>'precio')::numeric >= 0 loop
    update public.producto_precios set precio = x.pr, estado = 'ACTIVO', fecha = v_ahora, usuario_modifica = v_quien, fecha_modifica = v_ahora
     where producto_id = v_prod and tipo_precio_id = x.tp;
    if not found then
      insert into public.producto_precios (producto_id, tipo_precio_id, precio, estado, fecha, usuario_ingresa, fecha_ingresa)
      values (v_prod, x.tp, x.pr, 'ACTIVO', v_ahora, v_quien, v_ahora);
    end if;
  end loop;

  return (select jsonb_build_object('id', v_id, 'numero', v_num, 'producto_id', v_prod, 'producto_nuevo', v_nuevo, 'costo_total', v_costo, 'costo_unitario', v_cu, 'componentes', v_n,
                 'nombre', p.nombre, 'codigo', p.codigo, 'codigo_producto', p.codigo_producto, 'codigo_barras', p.codigo_barras, 'fecha', v_fecha, 'usuario', v_quien)
            from public.productos p where p.id = v_prod);
end;
$$;

grant execute on function public.inv_armar_producto(jsonb) to authenticated;

notify pgrst, 'reload schema';
select 'Armar producto · nombre, código, código de barras y fecha automáticos aplicado' as resultado;
