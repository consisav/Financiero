-- Productos de Cultivos (14-01), Avícola (14-02) y Concentrados (14-03) en el catálogo general de Inventarios, con su clasificación, tipo,
-- medida, código, costo y precio. Lo nuevo que se agregue en cada sistema entra solo. La existencia sigue en el inventario propio de cada sistema.
-- Se puede repetir: no duplica ni cambia lo que ya se haya editado.
create table if not exists public.agro_productos (
  organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id),
  clase text not null check (clase in ('INSUMO', 'CULTIVO', 'VARIEDAD', 'HUEVO', 'GALLINA', 'GALLINAZA')), ref_id bigint not null,
  producto_id bigint not null references public.productos (id) on delete cascade, primary key (localidad_id, clase, ref_id)
);
create index if not exists agro_productos_producto_idx on public.agro_productos (producto_id);
create index if not exists agro_productos_organizacion_idx on public.agro_productos (organizacion_id);
alter table public.agro_productos enable row level security;
revoke all on public.agro_productos from anon, authenticated; grant select on public.agro_productos to authenticated;
drop policy if exists "agro_productos: leer" on public.agro_productos;
create policy "agro_productos: leer" on public.agro_productos for select to authenticated using ((select public.usuario_activo()) and ((select public.es_superadmin_global()) or organizacion_id = any ((select public.mis_organizaciones())::bigint[])));
drop policy if exists "solo mis localidades" on public.agro_productos;
create policy "solo mis localidades" on public.agro_productos as restrictive for all to authenticated
  using ((select public.es_superadmin_global()) or localidad_id = any ((select public.mis_localidades())::bigint[])) with check ((select public.es_superadmin_global()) or localidad_id = any ((select public.mis_localidades())::bigint[]));
drop trigger if exists zz_limitar_empresa on public.agro_productos;
create trigger zz_limitar_empresa before insert or delete or update on public.agro_productos for each row execute function public.limitar_empresa();

create or replace function public.agro_nombre_int(p text) returns text language sql immutable set search_path to '' as $$ select upper(btrim(regexp_replace(p, '^(EJEMPLO|PRUEBA) · ', ''))); $$;

-- Lo que cada sistema tiene en su catálogo. El precio es con IVA y por la misma unidad del producto.
create or replace function public.agro_productos_origen_int(p_loc bigint)
returns table (clase text, ref_id bigint, codigo text, nombre text, tipo text, unidad text, marca text, descripcion text, minimo numeric, maximo numeric, costo numeric, a numeric, b numeric, c numeric, activo boolean, es_real boolean, o integer) language sql stable security definer set search_path to '' as $$
  with pr as (select q.clase, q.ref_id, max(q.precio) filter (where q.tipo = 'A') a, max(q.precio) filter (where q.tipo = 'B') b, max(q.precio) filter (where q.tipo = 'C') c from public.agro_precios q where q.localidad_id = p_loc group by 1, 2), iva as (select public.agro_iva_int(p_loc) v)
  select 'INSUMO', i.id, i.codigo::text, public.agro_nombre_int(i.nombre), case i.tipo when 'ALIMENTO' then 'CONCENTRADO' else i.tipo end, i.unidad, null::text, null::text, i.existencia_min, i.existencia_min,
      coalesce((select case when sum(m.cantidad) > 0.0005 then sum(m.valor) / sum(m.cantidad) end from public.avi_movs m where m.insumo_id = i.id), (select m.valor / m.cantidad from public.avi_movs m where m.insumo_id = i.id and m.tipo = 'COMPRA' and m.cantidad > 0 order by m.fecha desc, m.id desc limit 1), 0),
      i.precio_venta, pr.b / case i.unidad when 'LIBRA' then 100 else 1 end, pr.c / case i.unidad when 'LIBRA' then 100 else 1 end, i.activo, not i.es_ejemplo, 1
    from public.avi_insumos i left join pr on pr.clase = 'INSUMO' and pr.ref_id = i.id where i.localidad_id = p_loc
  union all select 'HUEVO', t.id, 'HUE-' || lpad(t.orden::text, 2, '0'), 'HUEVO ' || public.agro_nombre_int(t.nombre), 'HUEVO', 'CARTÓN', null, 'Cartón de 30 huevos', 0, 0, 0, coalesce(pr.a, t.precio_carton * iva.v), pr.b, pr.c, t.activo, not t.es_ejemplo, 2
    from public.avi_tamanos t cross join iva left join pr on pr.clase = 'HUEVO' and pr.ref_id = t.id where t.localidad_id = p_loc
  union all select 'GALLINA', g.id, g.codigo, public.agro_nombre_int(g.nombre), 'GALLINAS', g.cobro, null, null, 0, 0, 0, g.precio, pr.b, pr.c, g.activo, not g.es_ejemplo, 3 from public.avi_gallinas g left join pr on pr.clase = 'GALLINA' and pr.ref_id = g.id where g.localidad_id = p_loc
  union all select 'GALLINAZA', 0, 'GALLINAZA', 'GALLINAZA', 'SUBPRODUCTOS', 'QUINTAL', null, null, 0, 0, 0, pr.a, pr.b, pr.c, true, true, 4 from (select 1) x left join pr on pr.clase = 'GALLINAZA' and pr.ref_id = 0 where exists (select 1 from public.avi_tamanos where localidad_id = p_loc)
  union all select 'CULTIVO', i.id, 'INS-' || lpad(i.codigo::text, 3, '0'), public.agro_nombre_int(i.nombre), i.rubro, i.unidad, i.marca, i.descripcion, i.minimo, greatest(i.maximo, i.minimo), i.costo, null, null, null, i.activo, i.nombre !~ '^(EJEMPLO|PRUEBA) · ', 5 from public.cul_insumos i where i.localidad_id = p_loc
  union all select 'VARIEDAD', v.id, 'VAR-' || lpad(v.codigo::text, 3, '0'), 'TOMATE ' || public.agro_nombre_int(v.nombre), 'COSECHA', 'KILO', null, null, 0, 0, 0, coalesce(pr.a, v.precio_kg * iva.v), pr.b, pr.c, v.activo, v.nombre !~ '^(EJEMPLO|PRUEBA) · ', 6
    from public.cul_variedades v cross join iva left join pr on pr.clase = 'VARIEDAD' and pr.ref_id = v.id where v.localidad_id = p_loc;
$$;

create or replace function public.agro_productos_cargar_int(p_loc bigint) returns integer language plpgsql security definer set search_path to '' as $$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); x record; v_cl bigint; v_tp bigint; v_me bigint; v_p bigint; v_n integer := 0; v_cod text; k text;
begin
  perform pg_advisory_xact_lock(8200, p_loc::integer);
  insert into public.tipos_precio (organizacion_id, localidad_id, codigo, nombre) select v_org, p_loc, q.n, q.t from (values (1, 'PRECIO A'), (2, 'PRECIO B'), (3, 'PRECIO C')) q(n, t)
    where not exists (select 1 from public.tipos_precio where localidad_id = p_loc);
  -- Primero los productos reales: si un ejemplo se llama igual, queda enlazado al mismo producto y no se repite.
  for x in select s.* from public.agro_productos_origen_int(p_loc) s where not exists (select 1 from public.agro_productos e where e.localidad_id = p_loc and e.clase = s.clase and e.ref_id = s.ref_id) order by s.es_real desc, s.o, s.codigo loop
    select id into v_cl from public.clasificaciones_producto where localidad_id = p_loc and upper(nombre) = x.tipo order by id limit 1;
    if v_cl is null then insert into public.clasificaciones_producto (organizacion_id, localidad_id, codigo, nombre) values (v_org, p_loc, (select coalesce(max(codigo), 0) + 1 from public.clasificaciones_producto where localidad_id = p_loc), x.tipo) returning id into v_cl; end if;
    select id into v_p from public.productos where localidad_id = p_loc and nombre = x.nombre and clasificacion_id = v_cl order by id limit 1;
    if v_p is null then
      select id into v_tp from public.tipos_producto where localidad_id = p_loc and clasificacion_id = v_cl order by id limit 1;
      if v_tp is null then insert into public.tipos_producto (clasificacion_id, organizacion_id, localidad_id, codigo, nombre) values (v_cl, v_org, p_loc, (select coalesce(max(codigo), 0) + 1 from public.tipos_producto where localidad_id = p_loc), x.tipo) returning id into v_tp; end if;
      select id into v_me from public.tipos_medida where localidad_id = p_loc and upper(nombre) = upper(x.unidad) limit 1;
      if v_me is null then insert into public.tipos_medida (organizacion_id, localidad_id, codigo, nombre) values (v_org, p_loc, (select coalesce(max(codigo), 0) + 1 from public.tipos_medida where localidad_id = p_loc), upper(x.unidad)) returning id into v_me; end if;
      v_cod := x.codigo; if exists (select 1 from public.productos where localidad_id = p_loc and upper(codigo_producto) = upper(v_cod)) then v_cod := v_cod || '-' || x.ref_id; end if;
      insert into public.productos (organizacion_id, localidad_id, codigo, nombre, codigo_producto, clasificacion_id, tipo_producto_id, tipo_medida_id, marca, descripcion, punto_minimo, minimo, maximo, precio_costo, estado)
      values (v_org, p_loc, 0, x.nombre, v_cod, v_cl, v_tp, v_me, x.marca, x.descripcion, coalesce(x.minimo, 0) > 0, coalesce(x.minimo, 0), coalesce(x.maximo, 0), round(greatest(coalesce(x.costo, 0), 0), 4), case when x.activo then 'ACTIVO' else 'INACTIVO' end) returning id into v_p; v_n := v_n + 1;
      insert into public.producto_precios (producto_id, localidad_id, producto_codigo, tipo_precio_id, precio, fecha)
      select v_p, p_loc, (select codigo from public.productos where id = v_p), t.id, round(q.v, 4), now() from (values (1, x.a), (2, x.b), (3, x.c)) q(n, v) join public.tipos_precio t on t.localidad_id = p_loc and t.codigo = q.n where q.v > 0;
    end if;
    insert into public.agro_productos (organizacion_id, localidad_id, clase, ref_id, producto_id) values (v_org, p_loc, x.clase, x.ref_id, v_p);
  end loop;
  return v_n;
end $$;

-- Mantiene el catálogo general al día con cada sistema: alta, cambio de nombre o de estado, y retiro. Nunca detiene lo que se hace en el sistema.
create or replace function public.agro_producto_al_dia() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_c text := tg_argv[0]; v_pre text := tg_argv[1]; v_loc bigint := case when tg_op = 'DELETE' then old.localidad_id else new.localidad_id end; v_p bigint;
begin
  if not exists (select 1 from public.agro_productos where localidad_id = v_loc) then return null; end if;
  begin
    if tg_op = 'INSERT' then perform public.agro_productos_cargar_int(v_loc); return null; end if;
    select producto_id into v_p from public.agro_productos where localidad_id = v_loc and clase = v_c and ref_id = old.id; if v_p is null then return null; end if;
    if tg_op = 'DELETE' then
      delete from public.agro_productos where localidad_id = v_loc and clase = v_c and ref_id = old.id;
      update public.productos set estado = 'INACTIVO' where id = v_p and estado = 'ACTIVO' and not exists (select 1 from public.agro_productos where producto_id = v_p); return null;
    end if;
    if new.nombre is distinct from old.nombre then update public.productos set nombre = v_pre || public.agro_nombre_int(new.nombre) where id = v_p and nombre = v_pre || public.agro_nombre_int(old.nombre); end if;
    if new.activo is distinct from old.activo and (new.activo or (select count(*) from public.agro_productos where producto_id = v_p) = 1) then update public.productos set estado = case when new.activo then 'ACTIVO' else 'INACTIVO' end where id = v_p; end if;
  exception when others then raise warning 'Catálogo de Inventarios: %', sqlerrm; end;
  return null;
end $$;
do $$ declare x record; begin
  for x in select * from (values ('avi_insumos', 'INSUMO', ''), ('avi_tamanos', 'HUEVO', 'HUEVO '), ('avi_gallinas', 'GALLINA', ''), ('cul_insumos', 'CULTIVO', ''), ('cul_variedades', 'VARIEDAD', 'TOMATE ')) q(t, c, p) loop
    execute format('drop trigger if exists zz_agro_producto on public.%I', x.t); execute format('create trigger zz_agro_producto after insert or delete or update of nombre, activo on public.%I for each row execute function public.agro_producto_al_dia(%L, %L)', x.t, x.c, x.p);
  end loop;
end $$;
revoke all on function public.agro_nombre_int(text), public.agro_productos_origen_int(bigint), public.agro_productos_cargar_int(bigint), public.agro_producto_al_dia() from public, anon, authenticated;

-- Carga de las tres empresas del grupo.
do $$ declare l bigint; begin foreach l in array array[882, 883, 884] loop if exists (select 1 from public.localidades where id = l and organizacion_id = 19) then raise notice 'Empresa %: % productos nuevos', l, public.agro_productos_cargar_int(l); end if; end loop; end $$;
notify pgrst, 'reload schema';
