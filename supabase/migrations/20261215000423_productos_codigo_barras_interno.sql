-- Inventarios › Productos · código de barras interno por empresa (EAN-13 de uso interno).
-- Formato: 2 · organización (2 dígitos) · localidad (2 dígitos) · artículo (7 dígitos) · dígito verificador.
-- Ejemplo: TECNOALSA (organización 4, localidad 1), artículo 3 → 2 04 01 0000003 ?. El prefijo 2 es el rango
-- que el estándar GS1 reserva para uso interno, así que no choca con los códigos de los fabricantes y lo lee
-- cualquier lector. Como lleva la organización y la localidad, no se repite entre empresas.
--  · Genera el código a todos los productos de todas las empresas que no tengan código de barras (los que ya
--    tienen uno, por ejemplo el del fabricante, se respetan).
--  · Los productos nuevos reciben su código al crearse si se dejan sin código de barras.
--  · La pantalla de productos usa productos_generar_codigos_barras(localidad) para generar los que falten.
-- Se puede ejecutar más de una vez.

create or replace function public.ean13_digito(p text) returns integer language sql immutable as $$
  select (10 - (sum(substr(p, i, 1)::int * case when i % 2 = 0 then 3 else 1 end) % 10)::int) % 10
  from generate_series(1, 12) i
$$;

create or replace function public.producto_codigo_barras_interno(p_localidad bigint, p_codigo bigint) returns text
language sql stable set search_path = public as $$
  select b || public.ean13_digito(b)
  from (select '2'
         || lpad(right(coalesce(nullif(regexp_replace(o.codigo::text, '\D', '', 'g'), ''), '0'), 2), 2, '0')
         || lpad(right(coalesce(l.correlativo, 0)::text, 2), 2, '0')
         || lpad(right(p_codigo::text, 7), 7, '0') as b
        from public.localidades l join public.organizaciones o on o.id = l.organizacion_id
        where l.id = p_localidad) x
$$;
comment on function public.producto_codigo_barras_interno(bigint, bigint) is 'Código de barras interno EAN-13 de un artículo: 2 + organización + localidad + artículo + verificador.';

-- Genera el código a los productos de la empresa que no tienen código de barras. Devuelve cuántos generó.
create or replace function public.productos_generar_codigos_barras(p_localidad bigint) returns integer
language plpgsql set search_path = public as $$
declare n integer;
begin
  update public.productos p set codigo_barras = public.producto_codigo_barras_interno(p.localidad_id, p.codigo)
  where p.localidad_id = p_localidad and coalesce(trim(p.codigo_barras), '') = '' and p.codigo > 0
    and not exists (select 1 from public.productos q where q.id <> p.id and q.codigo_barras = public.producto_codigo_barras_interno(p.localidad_id, p.codigo));
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function public.productos_generar_codigos_barras(bigint) to authenticated;
grant execute on function public.producto_codigo_barras_interno(bigint, bigint) to authenticated;

-- Productos nuevos sin código de barras: se les asigna el interno (corre después del trigger que numera el artículo).
create or replace function public.productos_codigo_barras_auto() returns trigger language plpgsql set search_path = public as $$
begin
  if coalesce(trim(new.codigo_barras), '') = '' and coalesce(new.codigo, 0) > 0 then
    new.codigo_barras := public.producto_codigo_barras_interno(new.localidad_id, new.codigo);
  end if;
  return new;
end $$;
drop trigger if exists zz_productos_codigo_barras on public.productos;
create trigger zz_productos_codigo_barras before insert on public.productos for each row execute function public.productos_codigo_barras_auto();

-- Generación inicial: todas las empresas.
select l.id as localidad_id, o.codigo as organizacion, l.correlativo as localidad, l.nombre_comercial,
       public.productos_generar_codigos_barras(l.id) as codigos_generados
from public.localidades l join public.organizaciones o on o.id = l.organizacion_id
where exists (select 1 from public.productos p where p.localidad_id = l.id)
order by o.codigo, l.correlativo;
