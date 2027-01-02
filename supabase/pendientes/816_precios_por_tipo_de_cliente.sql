-- Precios por producto y tipo de cliente (A, B y C) en Avícola, Cultivos y Concentrados, con el catálogo de clientes y su tipo.
-- El precio A es el precio normal del producto: se guarda en su propio catálogo y aquí se ve con IVA. B y C son de esta tabla; si faltan, se cobra el A.
-- Al registrar una venta el cliente nuevo entra al catálogo y la venta guarda con qué tipo se cobró. Se puede repetir.
create table if not exists public.agro_clientes (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id),
  codigo integer not null, nombre text not null check (length(btrim(nombre)) >= 2), nit text, telefono text, direccion text,
  tipo text not null default 'A' check (tipo in ('A', 'B', 'C')), activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz not null default now(), modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, codigo)
);
create unique index if not exists agro_clientes_nombre_idx on public.agro_clientes (localidad_id, upper(nombre));
create index if not exists agro_clientes_organizacion_idx on public.agro_clientes (organizacion_id);
create table if not exists public.agro_precios (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id), localidad_id bigint not null references public.localidades (id),
  clase text not null check (clase in ('HUEVO', 'GALLINA', 'INSUMO', 'GALLINAZA', 'VARIEDAD')), ref_id bigint not null default 0,
  tipo text not null check (tipo in ('A', 'B', 'C')), precio numeric not null check (precio > 0),
  creado_por uuid, creado_por_nombre text, creado_en timestamptz not null default now(), modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, clase, ref_id, tipo)
);
create index if not exists agro_precios_organizacion_idx on public.agro_precios (organizacion_id);
alter table public.avi_ventas add column if not exists tipo_cliente text check (tipo_cliente in ('A', 'B', 'C'));
alter table public.cul_ventas add column if not exists tipo_cliente text check (tipo_cliente in ('A', 'B', 'C'));

do $$
declare t text;
begin
  foreach t in array array['agro_clientes', 'agro_precios'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || ': leer', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and ((select public.es_superadmin_global()) or organizacion_id = any ((select public.mis_organizaciones())::bigint[])))', t || ': leer', t);
    -- Cada usuario solo ve sus empresas (igual que el script 806).
    execute format('drop policy if exists "solo mis localidades" on public.%I', t);
    execute format('create policy "solo mis localidades" on public.%I as restrictive for all to authenticated using ((select public.es_superadmin_global()) or localidad_id = any ((select public.mis_localidades())::bigint[])) with check ((select public.es_superadmin_global()) or localidad_id = any ((select public.mis_localidades())::bigint[]))', t);
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('drop trigger if exists zz_limitar_empresa on public.%I', t); execute format('create trigger zz_limitar_empresa before insert or delete or update on public.%I for each row execute function public.limitar_empresa()', t);
  end loop;
end $$;

create or replace function public.agro_iva_int(p_loc bigint) returns numeric language sql stable security definer set search_path to '' as $$
  select 1 + coalesce((select iva_pct from public.avi_parametros where localidad_id = p_loc), 12) / 100 $$;

-- El huevo y la variedad guardan su precio A sin IVA en su catálogo; aquí queda además el precio exacto con IVA mientras no cambie allá.
-- Productos que se venden en cada sistema, con su precio A, B y C con IVA.
create or replace function public.agro_base(p_loc bigint, p_negocio text) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_org bigint := public.nom_asig_lee_int(p_loc); v_iva numeric := public.agro_iva_int(p_loc);
begin
  perform public.exigir_empresa(p_loc);
  return jsonb_build_object('puede', public.nom_asig_puede(v_org, p_negocio), 'iva', v_iva,
    'productos', coalesce((select jsonb_agg(jsonb_build_object('clase', x.clase, 'ref', x.ref, 'codigo', x.codigo, 'nombre', x.nombre, 'grupo', x.grupo, 'unidad', x.unidad, 'a', nullif(round(x.a, 2), 0),
        'b', (select precio from public.agro_precios q where q.localidad_id = p_loc and q.clase = x.clase and q.ref_id = x.ref and q.tipo = 'B'), 'c', (select precio from public.agro_precios q where q.localidad_id = p_loc and q.clase = x.clase and q.ref_id = x.ref and q.tipo = 'C')) order by x.g, x.o, x.nombre)
      from (select 1 g, t.orden::numeric o, 'HUEVO' clase, t.id ref, null::text codigo, 'HUEVO ' || t.nombre nombre, 'HUEVO' grupo, 'CARTÓN' unidad, coalesce((select precio from public.agro_precios q where q.localidad_id = p_loc and q.clase = 'HUEVO' and q.ref_id = t.id and q.tipo = 'A' and round(q.precio / v_iva, 2) = t.precio_carton), t.precio_carton * v_iva) a from public.avi_tamanos t where p_negocio = 'AVÍCOLA' and t.localidad_id = p_loc and t.activo
        union all select 2, 0, 'GALLINA', g.id, g.codigo, g.nombre, 'GALLINA', g.cobro, g.precio from public.avi_gallinas g where p_negocio = 'AVÍCOLA' and g.localidad_id = p_loc and g.activo
        union all select case i.tipo when 'ALIMENTO' then 3 else 4 end, 0, 'INSUMO', i.id, i.codigo::text, i.nombre, case i.tipo when 'ALIMENTO' then 'CONCENTRADO' else i.tipo end, case i.unidad when 'LIBRA' then 'QUINTAL' else i.unidad end, i.precio_venta * case i.unidad when 'LIBRA' then 100 else 1 end
          from public.avi_insumos i where p_negocio in ('AVÍCOLA', 'CONCENTRADOS') and i.localidad_id = p_loc and i.activo and i.tipo <> 'MEDICINA'
        union all select 5, 0, 'GALLINAZA', 0, null, 'GALLINAZA', 'GALLINAZA', 'QUINTAL', (select precio from public.agro_precios q where q.localidad_id = p_loc and q.clase = 'GALLINAZA' and q.ref_id = 0 and q.tipo = 'A') where p_negocio = 'AVÍCOLA'
        union all select 1, 0, 'VARIEDAD', v.id, v.codigo::text, v.nombre, v.tipo, 'KILO', coalesce((select precio from public.agro_precios q where q.localidad_id = p_loc and q.clase = 'VARIEDAD' and q.ref_id = v.id and q.tipo = 'A' and round(q.precio / v_iva, 2) = v.precio_kg), v.precio_kg * v_iva) from public.cul_variedades v where p_negocio = 'CULTIVO' and v.localidad_id = p_loc and v.activo) x), '[]'),
    'clientes', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'codigo', c.codigo, 'nombre', c.nombre, 'nit', c.nit, 'telefono', c.telefono, 'direccion', c.direccion, 'tipo', c.tipo, 'activo', c.activo) order by c.nombre) from public.agro_clientes c where c.localidad_id = p_loc), '[]'));
end $$;

-- p: [{clase, ref, a, b, c}] con IVA. Vacío o cero quita el precio B o C.
create or replace function public.agro_precios_guardar(p_loc bigint, p_negocio text, p jsonb) returns integer language plpgsql security definer set search_path to '' as $$
declare v_org bigint := public.nom_asig_lee_int(p_loc); v_iva numeric := public.agro_iva_int(p_loc); x record; t record; n integer := 0; v_hay jsonb;
begin
  perform public.exigir_empresa(p_loc); if not public.nom_asig_puede(v_org, p_negocio) then raise exception 'No tienes permiso para cambiar los precios de esta empresa.'; end if;
  v_hay := public.agro_base(p_loc, p_negocio)->'productos';
  for x in select j.*, b.a a0, b.b b0, b.c c0, b.nombre, b.unidad from jsonb_to_recordset(p) as j(clase text, ref bigint, a numeric, b numeric, c numeric) left join jsonb_to_recordset(v_hay) as b(clase text, ref bigint, a numeric, b numeric, c numeric, nombre text, unidad text) on b.clase = j.clase and b.ref = j.ref loop
    if x.nombre is null then raise exception 'Uno de los productos ya no está en el catálogo. Actualiza la pantalla.'; end if;
    if least(x.a, x.b, x.c) < 0 then raise exception '%: el precio no puede ser negativo.', x.nombre; end if;
    if coalesce(x.a, 0) = 0 and coalesce(x.b, x.c, 0) > 0 then raise exception '%: escribe primero el precio A.', x.nombre; end if;
    if coalesce(x.a, 0) <> coalesce(x.a0, 0) then
      n := n + 1;
      if x.clase = 'HUEVO' then update public.avi_tamanos set precio_carton = round(coalesce(x.a, 0) / v_iva, 2) where id = x.ref and localidad_id = p_loc;
      elsif x.clase = 'GALLINA' then update public.avi_gallinas set precio = coalesce(x.a, 0) where id = x.ref and localidad_id = p_loc;
      elsif x.clase = 'INSUMO' then update public.avi_insumos set precio_venta = case when unidad = 'LIBRA' then coalesce(x.a, 0) / 100 else coalesce(x.a, 0) end where id = x.ref and localidad_id = p_loc;
      elsif x.clase = 'VARIEDAD' then update public.cul_variedades set precio_kg = round(coalesce(x.a, 0) / v_iva, 2) where id = x.ref and localidad_id = p_loc; end if;
    end if;
    for t in select * from (values ('A', x.a, x.a0), ('B', x.b, x.b0), ('C', x.c, x.c0)) q(k, v, v0) where (k <> 'A' or x.clase in ('GALLINAZA', 'HUEVO', 'VARIEDAD')) and coalesce(v, 0) <> coalesce(v0, 0) loop
      if t.k <> 'A' then n := n + 1; end if;
      if coalesce(t.v, 0) = 0 then delete from public.agro_precios where localidad_id = p_loc and clase = x.clase and ref_id = x.ref and tipo = t.k;
      else insert into public.agro_precios (organizacion_id, localidad_id, clase, ref_id, tipo, precio) values (v_org, p_loc, x.clase, x.ref, t.k, round(t.v, 2)) on conflict (localidad_id, clase, ref_id, tipo) do update set precio = excluded.precio; end if;
    end loop;
  end loop;
  return n;
end $$;

create or replace function public.agro_cliente_int(p_org bigint, p_loc bigint, p_nombre text, p_tipo text) returns bigint language plpgsql security definer set search_path to '' as $$
declare v bigint; v_n text := upper(regexp_replace(btrim(p_nombre), '\s+', ' ', 'g'));
begin
  if length(coalesce(v_n, '')) < 2 then return null; end if;
  select id into v from public.agro_clientes where localidad_id = p_loc and upper(nombre) = v_n; if v is not null then return v; end if;
  perform pg_advisory_xact_lock(8160, p_loc::integer);
  insert into public.agro_clientes (organizacion_id, localidad_id, codigo, nombre, tipo) values (p_org, p_loc, (select coalesce(max(codigo), 0) + 1 from public.agro_clientes where localidad_id = p_loc), v_n, coalesce(p_tipo, 'A')) on conflict do nothing returning id into v;
  return v;
end $$;

create or replace function public.agro_cliente_guardar(p_loc bigint, p_negocio text, p jsonb) returns bigint language plpgsql security definer set search_path to '' as $$
declare v_org bigint := public.nom_asig_lee_int(p_loc); v bigint := nullif(p->>'id', '')::bigint; v_n text := upper(regexp_replace(btrim(p->>'nombre'), '\s+', ' ', 'g'));
begin
  perform public.exigir_empresa(p_loc); if not public.nom_asig_puede(v_org, p_negocio) then raise exception 'No tienes permiso para cambiar los clientes de esta empresa.'; end if;
  if length(coalesce(v_n, '')) < 2 then raise exception 'Escribe el nombre del cliente.'; end if; if coalesce(p->>'tipo', '') not in ('A', 'B', 'C') then raise exception 'Elige el tipo de cliente: A, B o C.'; end if;
  if exists (select 1 from public.agro_clientes where localidad_id = p_loc and upper(nombre) = v_n and id is distinct from v) then raise exception 'Ya existe un cliente con ese nombre.'; end if;
  if v is null then v := public.agro_cliente_int(v_org, p_loc, v_n, p->>'tipo'); elsif not exists (select 1 from public.agro_clientes where id = v and localidad_id = p_loc) then raise exception 'El cliente no existe.'; end if;
  update public.agro_clientes set nombre = v_n, tipo = p->>'tipo', nit = nullif(upper(btrim(p->>'nit')), ''), telefono = nullif(btrim(p->>'telefono'), ''), direccion = nullif(upper(btrim(p->>'direccion')), ''), activo = coalesce((p->>'activo')::boolean, true) where id = v;
  return v;
end $$;

-- Toda venta guarda con qué tipo se cobró; si el cliente es nuevo, entra al catálogo.
create or replace function public.agro_venta_tipo() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_t text := nullif(current_setting('fin.tipo_cliente', true), ''); v bigint;
begin
  if nullif(btrim(new.cliente), '') is not null then v := public.agro_cliente_int(new.organizacion_id, new.localidad_id, new.cliente, v_t); end if;
  new.tipo_cliente := coalesce(new.tipo_cliente, v_t, (select tipo from public.agro_clientes where id = v), 'A'); return new;
end $$;
drop trigger if exists agro_venta_tipo on public.avi_ventas; create trigger agro_venta_tipo before insert on public.avi_ventas for each row execute function public.agro_venta_tipo();
drop trigger if exists agro_venta_tipo on public.cul_ventas; create trigger agro_venta_tipo before insert on public.cul_ventas for each row execute function public.agro_venta_tipo();

-- Registra la venta con su tipo de cliente usando el proceso de cada sistema: p_id es la empresa, o el lote en Cultivos.
create or replace function public.agro_vender(p_proceso text, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path to '' as $$
declare v bigint; v_t text := nullif(p->>'tipo_cliente', '');
begin
  if v_t is not null and v_t not in ('A', 'B', 'C') then raise exception 'Elige el tipo de cliente: A, B o C.'; end if;
  perform set_config('fin.tipo_cliente', coalesce(v_t, ''), true); p := p - 'tipo_cliente';
  case p_proceso when 'AVI' then v := public.avi_venta_guardar(p_id, p); when 'CUL' then v := public.cul_venta_guardar(p_id, p); when 'CON' then v := public.con_despachar(p_id, p); else raise exception 'Elige el sistema.'; end case;
  perform set_config('fin.tipo_cliente', '', true); return v;
end $$;
revoke all on function public.agro_iva_int(bigint), public.agro_base(bigint, text), public.agro_precios_guardar(bigint, text, jsonb), public.agro_cliente_int(bigint, bigint, text, text), public.agro_cliente_guardar(bigint, text, jsonb), public.agro_venta_tipo(), public.agro_vender(text, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.agro_base(bigint, text), public.agro_precios_guardar(bigint, text, jsonb), public.agro_cliente_guardar(bigint, text, jsonb), public.agro_vender(text, bigint, jsonb) to authenticated;

-- Los clientes de las ventas ya registradas entran como tipo A.
insert into public.agro_clientes (organizacion_id, localidad_id, codigo, nombre)
select q.organizacion_id, q.localidad_id, coalesce((select max(codigo) from public.agro_clientes c where c.localidad_id = q.localidad_id), 0) + row_number() over (partition by q.localidad_id order by q.n), q.n
from (select organizacion_id, localidad_id, upper(regexp_replace(btrim(cliente), '\s+', ' ', 'g')) n from public.avi_ventas where length(btrim(cliente)) >= 2 union select organizacion_id, localidad_id, upper(regexp_replace(btrim(cliente), '\s+', ' ', 'g')) from public.cul_ventas where length(btrim(cliente)) >= 2) q
where not exists (select 1 from public.agro_clientes c where c.localidad_id = q.localidad_id and upper(c.nombre) = q.n);

insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select x.m, 'catalogos', 'Precios y clientes', x.c, x.n, x.o from (values (46, 'avi-precios', 'Precios por tipo de cliente', 1059), (46, 'avi-clientes-tipo', 'Clientes y su tipo', 1060), (33, 'cul-precios', 'Precios por tipo de cliente', 965), (33, 'cul-clientes-tipo', 'Clientes y su tipo', 966), (55, 'con-precios', 'Precios por tipo de cliente', 1160), (55, 'con-clientes-tipo', 'Clientes y su tipo', 1161)) x(m, c, n, o)
where exists (select 1 from public.modulos_sistema where id = x.m) and not exists (select 1 from public.opciones_sistema s where s.modulo_id = x.m and s.clave = x.c);
notify pgrst, 'reload schema';
