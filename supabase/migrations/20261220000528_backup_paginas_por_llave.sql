-- 528 · Backup manual: que termine completo con la base grande.
--   1) La tabla respaldos_automaticos guarda dentro el contenido de los backups automáticos (cientos de MB por fila):
--      el backup manual la leía como cualquier otra y la consulta fallaba al armar una respuesta de ese tamaño, por lo
--      que el backup se cortaba a la mitad. Ahora queda fuera del respaldo (igual que en el backup del servidor).
--   2) Las páginas se leían con OFFSET: en tablas grandes cada página recorría todas las anteriores y podía pasar el
--      límite de tiempo. respaldo_pagina lee por la llave primaria (después de la última leída), siempre rápido.
--   Solo reemplaza funciones de lectura: se puede ejecutar más de una vez.

create or replace function public.respaldo_tablas(p_org bigint, p_loc bigint)
returns table (tabla text, filas bigint, general boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  t record;
  v_filtro text;
begin
  if not public.respaldo_permitido(p_org, p_loc) then
    raise exception 'Solo un administrador puede respaldar otras organizaciones o todas; tú puedes respaldar tu organización y tu localidad.';
  end if;
  for t in select table_name::text as nombre from information_schema.tables
           where table_schema = 'public' and table_type = 'BASE TABLE' and table_name not in ('respaldos_automaticos')
           order by table_name loop
    v_filtro := public.respaldo_filtro(t.nombre, p_org, p_loc);
    tabla := t.nombre;
    general := v_filtro = 'true' and (p_org is not null or p_loc is not null);
    execute format('select count(*) from public.%I where %s', t.nombre, v_filtro) into filas;
    return next;
  end loop;
end;
$$;

-- Una página de una tabla: {filas, ultimo, llave}. Con llave primaria de una columna lee las filas posteriores a
-- p_despues (la última llave de la página anterior); sin ella, por posición (p_desde) como antes.
create or replace function public.respaldo_pagina(p_tabla text, p_org bigint, p_loc bigint, p_despues text default null,
  p_desde integer default 0, p_cantidad integer default 1000)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_pk text; v_tipo text; v_filtro text; v_filas jsonb; v_ultimo text;
  v_n integer := least(greatest(coalesce(p_cantidad, 1000), 1), 5000);
begin
  if not public.respaldo_permitido(p_org, p_loc) then
    raise exception 'Solo un administrador puede respaldar otras organizaciones o todas.';
  end if;
  if p_tabla = 'respaldos_automaticos' or not exists (select 1 from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE' and table_name = p_tabla) then
    raise exception 'La tabla % no se respalda.', p_tabla;
  end if;
  select a.attname::text, pg_catalog.format_type(a.atttypid, a.atttypmod) into v_pk, v_tipo
  from pg_catalog.pg_index i join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
  where i.indrelid = format('public.%I', p_tabla)::regclass and i.indisprimary and i.indnatts = 1;
  v_filtro := public.respaldo_filtro(p_tabla, p_org, p_loc);
  if v_pk is not null then
    execute format('select coalesce(jsonb_agg(to_jsonb(t) order by t.%1$I), ''[]''::jsonb), (array_agg(t.%1$I::text order by t.%1$I desc))[1] '
      || 'from (select * from public.%2$I where (%3$s) and ($1 is null or %1$I > $1::%4$s) order by %1$I limit %5$s) t',
      v_pk, p_tabla, v_filtro, v_tipo, v_n) into v_filas, v_ultimo using p_despues;
  else
    execute format('select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from (select * from public.%I where %s order by 1 limit %s offset %s) t',
      p_tabla, v_filtro, v_n, greatest(coalesce(p_desde, 0), 0)) into v_filas;
  end if;
  return jsonb_build_object('filas', v_filas, 'ultimo', v_ultimo, 'llave', v_pk is not null);
end;
$$;
revoke execute on function public.respaldo_pagina(text, bigint, bigint, text, integer, integer) from public, anon;
grant execute on function public.respaldo_pagina(text, bigint, bigint, text, integer, integer) to authenticated;

notify pgrst, 'reload schema';
