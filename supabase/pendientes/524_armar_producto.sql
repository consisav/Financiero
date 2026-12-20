-- 524 · Ventas › Catálogos › Productos › Armar producto.
--   Une varios productos del inventario en un producto nuevo (un kit o conjunto) en una sola operación:
--   1. Crea el producto nuevo (o usa uno ya creado) con el costo de la suma de sus componentes.
--   2. Saca los componentes de la bodega (salida «DESPACHO ARMADO», origen ARMADO).
--   3. Ingresa el producto armado a la misma bodega al costo de sus componentes (ingreso «ARMADO DE PRODUCTO»).
--   4. Guarda sus precios de venta por tipo de precio (la suma de los precios de los componentes, editable).
--   inv_armados / inv_armado_lineas guardan cada armado con su número, componentes y costos.
--   inv_anular_armado(id, motivo) quita los movimientos del kardex; el producto y sus precios se conservan.
-- Se puede ejecutar más de una vez.
set lock_timeout = '20s';

create table if not exists public.inv_armados (
  id bigint generated always as identity primary key,
  organizacion_id bigint, localidad_id bigint not null,
  numero integer not null,
  fecha date not null default current_date,
  bodega_id bigint not null,
  producto_id bigint not null,
  producto_nuevo boolean not null default false,
  cantidad numeric(14, 4) not null check (cantidad > 0),
  costo_total numeric(14, 2) not null default 0,
  costo_unitario numeric(14, 4) not null default 0,
  observaciones text,
  estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')),
  usuario text, creado_en timestamptz not null default now(),
  anulado_por text, anulado_en timestamptz, motivo_anulacion text,
  unique (localidad_id, numero)
);
comment on table public.inv_armados is 'Armado de productos: varios productos del inventario forman un producto nuevo (salen de la bodega y entra el armado al costo de sus componentes).';

create table if not exists public.inv_armado_lineas (
  id bigint generated always as identity primary key,
  armado_id bigint not null references public.inv_armados (id) on delete cascade,
  producto_id bigint not null,
  cantidad_unidad numeric(14, 4) not null check (cantidad_unidad > 0),
  cantidad_total numeric(14, 4) not null check (cantidad_total > 0),
  costo_unitario numeric(14, 4) not null default 0,
  costo_total numeric(14, 2) not null default 0
);
create index if not exists inv_armado_lineas_armado on public.inv_armado_lineas (armado_id);

alter table public.inv_armados enable row level security;
alter table public.inv_armado_lineas enable row level security;
drop policy if exists "inv_armados: leer" on public.inv_armados;
create policy "inv_armados: leer" on public.inv_armados for select to authenticated using (public.usuario_activo());
drop policy if exists "inv_armado_lineas: leer" on public.inv_armado_lineas;
create policy "inv_armado_lineas: leer" on public.inv_armado_lineas for select to authenticated using (public.usuario_activo());
grant select on public.inv_armados, public.inv_armado_lineas to authenticated;

-- Kardex: origen ARMADO (se conservan los orígenes que ya admite la restricción) y vínculo con el armado.
alter table public.inventario_movimientos add column if not exists armado_id bigint;
create index if not exists inventario_movimientos_armado on public.inventario_movimientos (armado_id) where armado_id is not null;
do $$
declare v_def text; v_vals text[]; v_arr text;
begin
  select pg_get_constraintdef(c.oid) into v_def from pg_constraint c
  where c.conrelid = 'public.inventario_movimientos'::regclass and c.conname = 'inventario_movimientos_origen_check';
  if v_def is null then return; end if;
  -- La restricción puede venir como ARRAY['A'::text, 'B'::text] o como un solo literal '{A,B,"C D"}'::text[].
  v_arr := substring(v_def from '''(\{[^'']*\})''');
  if v_arr is not null then v_vals := v_arr::text[];
  else select array_agg(distinct m[1]) into v_vals from regexp_matches(v_def, '''([^'']+)''', 'g') as m;
  end if;
  if 'ARMADO' = any (v_vals) then return; end if;
  -- Se conservan además los orígenes que ya tengan los movimientos, para que ninguna fila quede fuera.
  select array_agg(distinct x order by x) into v_vals
    from unnest(v_vals || array['ARMADO'] || array(select distinct origen from public.inventario_movimientos where origen is not null)) x;
  execute 'alter table public.inventario_movimientos drop constraint inventario_movimientos_origen_check';
  execute format('alter table public.inventario_movimientos add constraint inventario_movimientos_origen_check check (origen = any (%L::text[]))', v_vals);
end;
$$;

-- p_datos: { localidad_id, bodega_id, fecha, cantidad, observaciones,
--   producto_id (opcional: armar un producto que ya existe) o producto: { nombre, codigo_producto, clasificacion_id, tipo_producto_id, tipo_medida_id, presentacion_id },
--   componentes: [{ producto_id, cantidad }]  (cantidad por cada unidad armada),
--   precios: [{ tipo_precio_id, precio }] }
create or replace function public.inv_armar_producto(p_datos jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_loc bigint := (p_datos->>'localidad_id')::bigint; v_org bigint;
  v_bod bigint := (p_datos->>'bodega_id')::bigint;
  v_fecha date := coalesce((p_datos->>'fecha')::date, current_date);
  v_cant numeric := coalesce((p_datos->>'cantidad')::numeric, 0);
  v_prod bigint := nullif(p_datos->>'producto_id', '')::bigint; v_nuevo boolean := false;
  v_p jsonb := p_datos->'producto'; v_nombre text;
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
  select p.id, sum(e.cant), sum(e.cant) * v_cant, coalesce(p.precio_costo, 0), p.nombre
    from (select (j->>'producto_id')::bigint pid, (j->>'cantidad')::numeric cant from jsonb_array_elements(p_datos->'componentes') j) e
    join public.productos p on p.id = e.pid and p.localidad_id = v_loc
   where e.cant > 0 group by p.id, p.precio_costo, p.nombre;
  if (select count(*) from pg_temp.tmp_armado) <> (select count(distinct (j->>'producto_id')::bigint) from jsonb_array_elements(p_datos->'componentes') j) then
    raise exception 'Revisa los productos marcados: alguno no es de esta empresa o no tiene cantidad.';
  end if;
  if v_prod is not null and exists (select 1 from pg_temp.tmp_armado where producto_id = v_prod) then raise exception 'El producto armado no puede ser uno de sus componentes.'; end if;
  for c in select * from pg_temp.tmp_armado loop
    select coalesce(sum(existencia), 0) into v_ex from public.existencias where producto_id = c.producto_id and bodega_id = v_bod;
    if v_ex < c.cant_t then v_falta := v_falta || format(E'\n· %s: hay %s, se necesitan %s', c.nombre, trim(to_char(v_ex, 'FM999G999G990D####')), trim(to_char(c.cant_t, 'FM999G999G990D####'))); end if;
  end loop;
  if v_falta <> '' then raise exception 'No hay existencia suficiente en la bodega:%', v_falta; end if;
  select coalesce(sum(round(cant_t * cu, 2)), 0) into v_costo from pg_temp.tmp_armado;
  v_cu := round(v_costo / v_cant, 4);

  -- 1. Producto nuevo (o el ya existente) con el costo unitario del armado.
  if v_prod is null then
    v_nombre := upper(trim(coalesce(v_p->>'nombre', '')));
    if v_nombre = '' then raise exception 'Escribe el nombre del producto nuevo.'; end if;
    if exists (select 1 from public.productos where localidad_id = v_loc and upper(nombre) = v_nombre) then raise exception 'Ya existe un producto llamado «%»: elígelo como producto existente o cambia el nombre.', v_nombre; end if;
    insert into public.productos (codigo, organizacion_id, localidad_id, nombre, codigo_producto, clasificacion_id, tipo_producto_id, tipo_medida_id, presentacion_id, precio_costo, estado, bodega_id)
    values (0, v_org, v_loc, v_nombre, nullif(upper(trim(v_p->>'codigo_producto')), ''), nullif(v_p->>'clasificacion_id', '')::bigint, nullif(v_p->>'tipo_producto_id', '')::bigint,
            nullif(v_p->>'tipo_medida_id', '')::bigint, nullif(v_p->>'presentacion_id', '')::bigint, v_cu, 'ACTIVO', v_bod)
    returning id into v_prod;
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
  select v_org, v_loc, producto_id, v_bod, v_fecha, -cant_t, cu, 'ARMADO', '', v_quien, v_id, 'ARMADO ' || v_num, 'DESPACHO ARMADO ' || v_num || ' · componente de ' || (select nombre from public.productos where id = v_prod)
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

  return jsonb_build_object('id', v_id, 'numero', v_num, 'producto_id', v_prod, 'producto_nuevo', v_nuevo, 'costo_total', v_costo, 'costo_unitario', v_cu, 'componentes', v_n);
end;
$$;

create or replace function public.inv_anular_armado(p_id bigint, p_motivo text)
returns integer language plpgsql security definer set search_path = '' as $$
declare a public.inv_armados; v_n integer; v_ex numeric;
  v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para anular armados.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribe el motivo de la anulación.'; end if;
  select * into a from public.inv_armados where id = p_id for update;
  if a.id is null then raise exception 'El armado no existe.'; end if;
  if a.estado = 'ANULADO' then raise exception 'El armado % ya está anulado.', a.numero; end if;
  select coalesce(sum(existencia), 0) into v_ex from public.existencias where producto_id = a.producto_id and bodega_id = a.bodega_id;
  if v_ex < a.cantidad then raise exception 'Ya se vendieron o movieron unidades del producto armado (quedan % de %): no se puede anular.', v_ex, a.cantidad; end if;
  delete from public.inventario_movimientos where armado_id = a.id;
  get diagnostics v_n = row_count;
  update public.inv_armados set estado = 'ANULADO', anulado_por = v_quien, anulado_en = now(), motivo_anulacion = trim(p_motivo) where id = a.id;
  return v_n;
end;
$$;

revoke all on function public.inv_armar_producto(jsonb) from public, anon;
revoke all on function public.inv_anular_armado(bigint, text) from public, anon;
grant execute on function public.inv_armar_producto(jsonb) to authenticated;
grant execute on function public.inv_anular_armado(bigint, text) to authenticated;

notify pgrst, 'reload schema';
select 'Ventas · armar producto aplicado' as resultado;
