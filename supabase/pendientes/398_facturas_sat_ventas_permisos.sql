-- 398 · Facturas de ventas de la SAT (carga_sat_ventas_lineas): mismos permisos que las de compras (carga_sat_lineas).
-- La tabla se creó en el script 380 con «like carga_sat_lineas», que copia columnas e índices pero no la seguridad por
-- filas. Este script activa la seguridad por filas y copia las políticas y los permisos de carga_sat_lineas, para que la
-- pantalla Integraciones SAT › Obtener Facturas Ventas pueda leer y guardar solo las facturas de las empresas del usuario.
-- Además agrega la búsqueda por fecha. No borra datos. Se puede ejecutar varias veces.
do $$
declare p record; v_roles text; v_n int := 0;
begin
  execute 'alter table public.carga_sat_ventas_lineas enable row level security';
  for p in select * from pg_policies where schemaname = 'public' and tablename = 'carga_sat_lineas' loop
    execute format('drop policy if exists %I on public.carga_sat_ventas_lineas', p.policyname);
    select string_agg(case when r = 'public' then 'public' else quote_ident(r) end, ', ') into v_roles from unnest(p.roles) r;
    execute format('create policy %I on public.carga_sat_ventas_lineas as %s for %s to %s%s%s',
      p.policyname, p.permissive, p.cmd, v_roles,
      case when p.qual is not null then format(' using (%s)', p.qual) else '' end,
      case when p.with_check is not null then format(' with check (%s)', p.with_check) else '' end);
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then
    raise exception 'carga_sat_lineas no tiene políticas que copiar: revisa la tabla antes de continuar.';
  end if;
  execute 'revoke all on public.carga_sat_ventas_lineas from anon';
  execute 'grant select, insert, update, delete on public.carga_sat_ventas_lineas to authenticated';
  raise notice 'carga_sat_ventas_lineas: % políticas copiadas de carga_sat_lineas.', v_n;
end;
$$;

create index if not exists carga_sat_ventas_lineas_fecha on public.carga_sat_ventas_lineas (localidad_id, fecha_emision);
