-- Importaciones y exportaciones (script 456): integración con inventarios y contabilidad, costeo y rentabilidad.
--   Importaciones: antes del ingreso a bodega de una póliza liquidada se puede elegir la bodega y vincular productos
--   a las líneas que no tienen código; la partida contable de la póliza se genera desde la pantalla de integración.
--   Exportaciones: gastos de exportación, costo de la mercadería por línea, salida de bodega (kardex) y su partida.
-- Requiere los scripts 156 (comercio exterior) y 158 (cierre contable: con_generar_partida_int).

-- ============ Importaciones: preparar el ingreso a bodega de una póliza liquidada ============
create or replace function public.com_preparar_ingreso(p_id bigint, p_bodega bigint, p_vinculos jsonb default '[]'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.com_polizas; x jsonb;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para preparar el ingreso.'; end if;
  select * into p from public.com_polizas where id = p_id for update;
  if p.id is null then raise exception 'La póliza no existe.'; end if;
  if p.estado <> 'LIQUIDADA' then raise exception 'La póliza % está %: solo se prepara una póliza liquidada.', p.numero, lower(p.estado); end if;
  if p_bodega is not null and not exists (select 1 from public.bodegas b where b.id = p_bodega and b.localidad_id = p.localidad_id) then
    raise exception 'La bodega no es de la empresa de la póliza.';
  end if;
  perform set_config('fin.comercio', 'si', true);
  if p_bodega is not null then update public.com_polizas set bodega_id = p_bodega where id = p.id; end if;
  for x in select * from jsonb_array_elements(coalesce(p_vinculos, '[]'::jsonb)) loop
    if (x->>'producto_id') is not null and not exists (select 1 from public.productos r where r.id = (x->>'producto_id')::bigint and r.localidad_id = p.localidad_id) then
      raise exception 'El producto no es de la empresa de la póliza.';
    end if;
    update public.com_poliza_lineas set producto_id = nullif(x->>'producto_id', '')::bigint where id = (x->>'linea_id')::bigint and poliza_id = p.id;
  end loop;
  perform set_config('fin.comercio', '', true);
end;
$$;

-- ============ Exportaciones: costeo, gastos y salida de bodega ============
alter table public.com_exportaciones add column if not exists bodega_id bigint references public.bodegas (id);
alter table public.com_exportaciones add column if not exists costo_q numeric(16, 2) not null default 0;
alter table public.com_exportaciones add column if not exists gastos_q numeric(16, 2) not null default 0;
alter table public.com_exportaciones add column if not exists flete_cargo_q numeric(16, 2) not null default 0;
alter table public.com_exportaciones add column if not exists costeada_por text;
alter table public.com_exportaciones add column if not exists costeada_en timestamptz;
alter table public.com_exportaciones add column if not exists inventario_por text;
alter table public.com_exportaciones add column if not exists inventario_en timestamptz;
alter table public.com_exportacion_lineas add column if not exists costo_unitario_q numeric(16, 4) not null default 0;
alter table public.com_exportacion_lineas add column if not exists costo_q numeric(16, 2) not null default 0;

create table if not exists public.com_exportacion_gastos (
  id bigint generated always as identity primary key,
  exportacion_id bigint not null references public.com_exportaciones (id) on delete cascade,
  tipo text not null check (tipo in ('AGENTE ADUANAL', 'FLETE INTERNO', 'FLETE INTERNACIONAL', 'SEGURO', 'ALMACENAJE', 'CERTIFICADOS Y PERMISOS', 'TRÁMITES', 'OTROS')),
  proveedor text, documento text, fecha date, monto_q numeric(14, 2) not null check (monto_q >= 0), iva_q numeric(14, 2) not null default 0 check (iva_q >= 0),
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);
create index if not exists com_exportacion_gastos_exp on public.com_exportacion_gastos (exportacion_id);

-- Kardex: nuevo origen EXPORTACIÓN (se conservan los orígenes que ya admite la restricción) y vínculo con la línea.
alter table public.inventario_movimientos add column if not exists exportacion_linea_id bigint;
do $$
declare v_def text; v_vals text[];
begin
  select pg_get_constraintdef(c.oid) into v_def from pg_constraint c
  where c.conrelid = 'public.inventario_movimientos'::regclass and c.conname = 'inventario_movimientos_origen_check';
  if v_def is null or v_def like '%EXPORTACIÓN%' then return; end if;
  select array_agg(distinct m[1]) into v_vals from regexp_matches(v_def, '''([^'']+)''', 'g') as m;
  v_vals := array_append(v_vals, 'EXPORTACIÓN');
  execute 'alter table public.inventario_movimientos drop constraint inventario_movimientos_origen_check';
  execute format('alter table public.inventario_movimientos add constraint inventario_movimientos_origen_check check (origen = any (%L::text[]))', v_vals);
end;
$$;

-- Salida de bodega de la exportación al costo de cada línea (o el costo del producto si la línea no se ha costeado).
create or replace function public.com_salida_exportacion(p_id bigint, p_bodega bigint) returns integer
language plpgsql security definer set search_path = '' as $$
declare x public.com_exportaciones; v_n integer; v_quien text := coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para dar salida al inventario.'; end if;
  select * into x from public.com_exportaciones where id = p_id for update;
  if x.id is null then raise exception 'La exportación no existe.'; end if;
  if x.estado = 'ANULADA' then raise exception 'La exportación está anulada.'; end if;
  if x.inventario_en is not null then raise exception 'La exportación % ya salió de la bodega.', x.numero; end if;
  if p_bodega is null or not exists (select 1 from public.bodegas b where b.id = p_bodega and b.localidad_id = x.localidad_id) then raise exception 'Elige la bodega de salida.'; end if;
  if not exists (select 1 from public.com_exportacion_lineas l where l.exportacion_id = x.id and l.producto_id is not null) then
    raise exception 'La exportación no tiene productos del inventario (vincula el producto en cada línea).';
  end if;
  update public.com_exportacion_lineas l set costo_unitario_q = coalesce(r.precio_costo, 0), costo_q = round(l.cantidad * coalesce(r.precio_costo, 0), 2)
  from public.productos r where r.id = l.producto_id and l.exportacion_id = x.id and l.costo_unitario_q = 0;
  insert into public.inventario_movimientos (organizacion_id, localidad_id, producto_id, bodega_id, fecha, cantidad, costo_unitario, origen, lote, usuario, exportacion_linea_id, documento_fisico, observaciones)
  select x.organizacion_id, x.localidad_id, l.producto_id, p_bodega, x.fecha, -l.cantidad, l.costo_unitario_q, 'EXPORTACIÓN', '', v_quien, l.id,
         coalesce(x.duca, 'EXPORTACIÓN ' || x.numero), 'EXPORTACIÓN ' || x.numero || ' · ' || x.cliente_nombre || ' · ' || x.pais_destino
  from public.com_exportacion_lineas l where l.exportacion_id = x.id and l.producto_id is not null;
  get diagnostics v_n = row_count;
  update public.com_exportaciones set bodega_id = p_bodega, inventario_por = v_quien, inventario_en = now(),
    costo_q = (select coalesce(sum(costo_q), 0) from public.com_exportacion_lineas where exportacion_id = x.id)
  where id = x.id;
  return v_n;
end;
$$;

create or replace function public.com_revertir_salida_exportacion(p_id bigint) returns integer
language plpgsql security definer set search_path = '' as $$
declare x public.com_exportaciones; v_n integer;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para revertir la salida.'; end if;
  select * into x from public.com_exportaciones where id = p_id for update;
  if x.inventario_en is null then raise exception 'La exportación no ha salido de la bodega.'; end if;
  if exists (select 1 from public.partidas_generadas g join public.partidas p on p.id = g.partida_id and p.estado = 'VIGENTE'
             where g.localidad_id = x.localidad_id and g.origen = 'EXPORTACIÓN' and g.referencia_id = x.id) then
    raise exception 'La exportación ya tiene partida contable: anúlala antes de revertir la salida.';
  end if;
  delete from public.inventario_movimientos where exportacion_linea_id in (select id from public.com_exportacion_lineas where exportacion_id = x.id);
  get diagnostics v_n = row_count;
  update public.com_exportaciones set inventario_por = null, inventario_en = null where id = x.id;
  return v_n;
end;
$$;

-- ============ Partida contable de una póliza o una exportación ============
-- Usa el generador interno del cierre contable (script 158): partida aprobada y control en partidas_generadas.
create or replace function public.com_generar_partida(p_origen text, p_ref bigint, p_fecha date, p_descripcion text, p_lineas jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_loc bigint; v_id bigint; p public.partidas;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede generar partidas automáticas.'; end if;
  if p_fecha is null then raise exception 'Indica la fecha de la partida.'; end if;
  if p_origen = 'IMPORTACIÓN' then
    select localidad_id into v_loc from public.com_polizas where id = p_ref and estado in ('LIQUIDADA', 'INGRESADA');
  elsif p_origen = 'EXPORTACIÓN' then
    select localidad_id into v_loc from public.com_exportaciones where id = p_ref and estado <> 'ANULADA';
  else
    raise exception 'Origen no válido.';
  end if;
  if v_loc is null then raise exception 'El documento no existe o todavía no se puede contabilizar (la póliza debe estar liquidada).'; end if;
  if exists (select 1 from public.partidas_generadas g join public.partidas x on x.id = g.partida_id and x.estado = 'VIGENTE'
             where g.localidad_id = v_loc and g.origen = p_origen and g.referencia_id = p_ref) then
    raise exception 'El documento ya tiene su partida contable: anúlala primero si necesitas generarla de nuevo.';
  end if;
  v_id := public.con_generar_partida_int(v_loc, extract(year from p_fecha)::integer, extract(month from p_fecha)::integer, 'PD', p_descripcion, p_lineas,
                                          p_origen, p_ref, null, p_fecha::timestamptz, 'PARTIDA DEL MES', null, null);
  select * into p from public.partidas where id = v_id;
  return jsonb_build_object('id', v_id, 'numero', p.numero, 'anio', p.anio, 'mes', p.mes, 'total', p.total_debe);
end;
$$;

-- ============ Auditoría, permisos y menú ============
drop trigger if exists com_exportacion_gastos_auditar on public.com_exportacion_gastos;
create trigger com_exportacion_gastos_auditar before insert or update on public.com_exportacion_gastos for each row execute function public.auditar();
alter table public.com_exportacion_gastos enable row level security;
drop policy if exists "com_exportacion_gastos: leer" on public.com_exportacion_gastos;
create policy "com_exportacion_gastos: leer" on public.com_exportacion_gastos for select to authenticated using (true);
drop policy if exists "com_exportacion_gastos: crear" on public.com_exportacion_gastos;
create policy "com_exportacion_gastos: crear" on public.com_exportacion_gastos for insert to authenticated with check (public.puede_editar_catalogos());
drop policy if exists "com_exportacion_gastos: modificar" on public.com_exportacion_gastos;
create policy "com_exportacion_gastos: modificar" on public.com_exportacion_gastos for update to authenticated using (public.puede_editar_catalogos()) with check (public.puede_editar_catalogos());
drop policy if exists "com_exportacion_gastos: quitar" on public.com_exportacion_gastos;
create policy "com_exportacion_gastos: quitar" on public.com_exportacion_gastos for delete to authenticated using (public.puede_editar_catalogos());
grant select, insert, update, delete on public.com_exportacion_gastos to authenticated;

do $$
declare f text;
begin
  foreach f in array array['public.com_preparar_ingreso(bigint, bigint, jsonb)', 'public.com_salida_exportacion(bigint, bigint)', 'public.com_revertir_salida_exportacion(bigint)',
                           'public.com_generar_partida(text, bigint, date, text, jsonb)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;

-- Opciones del menú: Registros › Comercio exterior › Importaciones y Exportaciones (con los permisos de las pólizas).
do $$
declare v_mod bigint; v_ref bigint; v_id bigint; v_orden integer; o record;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'IMP' order by codigo limit 1;
  if v_mod is null then raise notice 'No existe el módulo IMP: se omite el menú.'; return; end if;
  select id into v_ref from public.opciones_sistema where modulo_id = v_mod and clave = 'com-polizas' order by id limit 1;
  select coalesce(max(orden), 0) into v_orden from public.opciones_sistema;
  for o in select * from (values
    (1, 'registros', 'Comercio exterior · Importaciones', 'com-polizas', 'Pólizas de importación'),
    (2, 'registros', 'Comercio exterior · Importaciones', 'com-liquidacion', 'Costeo de importaciones'),
    (3, 'registros', 'Comercio exterior · Importaciones', 'com-imp-inventario', 'Integración con inventarios'),
    (4, 'registros', 'Comercio exterior · Importaciones', 'com-imp-rentabilidad', 'Rentabilidad'),
    (5, 'registros', 'Comercio exterior · Importaciones', 'com-imp-contable', 'Integración contable'),
    (6, 'registros', 'Comercio exterior · Exportaciones', 'com-exportaciones', 'Exportaciones'),
    (7, 'registros', 'Comercio exterior · Exportaciones', 'com-exp-costeo', 'Costeo de exportaciones'),
    (8, 'registros', 'Comercio exterior · Exportaciones', 'com-exp-inventario', 'Integración con inventarios'),
    (9, 'registros', 'Comercio exterior · Exportaciones', 'com-exp-rentabilidad', 'Rentabilidad'),
    (10, 'registros', 'Comercio exterior · Exportaciones', 'com-exp-contable', 'Integración contable')) as x(n, grupo, subgrupo, clave, nombre) loop
    select id into v_id from public.opciones_sistema where modulo_id = v_mod and clave = o.clave;
    if v_id is null then
      insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, o.grupo, o.subgrupo, o.clave, o.nombre, v_orden + o.n) returning id into v_id;
    else
      update public.opciones_sistema set grupo = o.grupo, subgrupo = o.subgrupo, nombre = o.nombre, activo = true where id = v_id;
    end if;
    if v_ref is not null and v_id <> v_ref then
      insert into public.rol_accesos (rol_id, opcion_id, ver, crear, modificar, anular, imprimir)
      select a.rol_id, v_id, a.ver, a.crear, a.modificar, a.anular, a.imprimir from public.rol_accesos a where a.opcion_id = v_ref on conflict do nothing;
    end if;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
select 'Comercio exterior: integración con inventarios y contabilidad, costeo y rentabilidad de importaciones y exportaciones instalados.' as resultado;
