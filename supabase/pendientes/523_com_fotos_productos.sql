-- 523 · Importaciones: fotografía de cada producto importado y su paso al inventario.
--   com_poliza_lineas.foto_ruta: foto del producto de una línea de la póliza, en el bucket privado «productos»
--     (el mismo de la imagen del artículo en Ventas › Productos y servicios).
--   com_linea_foto(línea, ruta): adjunta, cambia o quita (ruta nula) la foto de una línea. Si la póliza ya está
--     ingresada y la línea tiene producto, la foto pasa también a la imagen del producto.
--   com_fotos_a_productos(póliza): pone la foto de cada línea como imagen de su producto (al ingresar a bodega).
-- Se puede ejecutar más de una vez.
set lock_timeout = '20s';

alter table public.com_poliza_lineas add column if not exists foto_ruta text;
comment on column public.com_poliza_lineas.foto_ruta is 'Ruta de la fotografía del producto importado en el bucket privado productos.';

create or replace function public.com_linea_foto(p_linea bigint, p_ruta text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  l public.com_poliza_lineas; v_est text; v_ruta text := nullif(trim(p_ruta), '');
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para cambiar fotografías de productos.'; end if;
  select * into l from public.com_poliza_lineas where id = p_linea for update;
  if l.id is null then raise exception 'La línea de la póliza no existe.'; end if;
  select estado into v_est from public.com_polizas where id = l.poliza_id;
  if v_est = 'ANULADA' then raise exception 'La póliza está anulada.'; end if;
  perform set_config('fin.comercio', 'si', true);
  update public.com_poliza_lineas set foto_ruta = v_ruta where id = l.id;
  perform set_config('fin.comercio', '', true);
  if v_est = 'INGRESADA' and l.producto_id is not null and v_ruta is not null then
    update public.productos set imagen_ruta = v_ruta, imagen_nombre = regexp_replace(v_ruta, '^.*/', ''),
      imagen_tipo = case when v_ruta ~* '\.png$' then 'image/png' when v_ruta ~* '\.webp$' then 'image/webp' else 'image/jpeg' end
     where id = l.producto_id;
  end if;
  return l.foto_ruta;
end $$;

create or replace function public.com_fotos_a_productos(p_id bigint)
returns integer language plpgsql security definer set search_path = '' as $$
declare v_n integer := 0;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para cambiar fotografías de productos.'; end if;
  update public.productos pr set imagen_ruta = x.foto_ruta, imagen_nombre = regexp_replace(x.foto_ruta, '^.*/', ''),
      imagen_tipo = case when x.foto_ruta ~* '\.png$' then 'image/png' when x.foto_ruta ~* '\.webp$' then 'image/webp' else 'image/jpeg' end
    from (select distinct on (producto_id) producto_id, foto_ruta from public.com_poliza_lineas
           where poliza_id = p_id and producto_id is not null and foto_ruta is not null order by producto_id, linea desc) x
   where pr.id = x.producto_id and pr.imagen_ruta is distinct from x.foto_ruta;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke all on function public.com_linea_foto(bigint, text) from public, anon;
revoke all on function public.com_fotos_a_productos(bigint) from public, anon;
grant execute on function public.com_linea_foto(bigint, text) to authenticated;
grant execute on function public.com_fotos_a_productos(bigint) to authenticated;

notify pgrst, 'reload schema';
select 'Importaciones · fotografías de productos importados aplicado' as resultado;
