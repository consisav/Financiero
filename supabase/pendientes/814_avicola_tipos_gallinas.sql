-- Administración Avícola: tipos de gallinas para la venta (pollita, polla, gallina en postura, de descarte, gallo…), con su edad, peso y precio.
-- La venta de gallinas guarda el tipo vendido. Las ventas anteriores no cambian.
-- Se puede repetir. Si después se repite un script que vuelva a crear avi_venta_guardar o avi_catalogos_base, repite también este.
create table if not exists public.avi_gallinas (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  codigo text not null, nombre text not null,
  clase text not null default 'DESCARTE' check (clase in ('POLLITA', 'POLLA', 'POSTURA', 'DESCARTE', 'GALLO', 'OTRA')),
  raza_id bigint references public.avi_razas (id),
  semana_desde integer not null default 0 check (semana_desde >= 0), semana_hasta integer not null default 150,
  peso_lb numeric not null default 0 check (peso_lb >= 0),
  cobro text not null default 'UNIDAD' check (cobro in ('UNIDAD', 'LIBRA')),
  precio numeric not null default 0 check (precio >= 0),
  activo boolean not null default true,
  es_ejemplo boolean not null default (coalesce(current_setting('avi.ejemplo', true), '') = 'si'),
  creado_por uuid, creado_por_nombre text, creado_en timestamptz not null default now(), modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  check (semana_hasta >= semana_desde), unique (localidad_id, codigo), unique (localidad_id, nombre), unique (id, localidad_id)
);
create index if not exists avi_gallinas_organizacion_idx on public.avi_gallinas (organizacion_id);
create index if not exists avi_gallinas_raza_idx on public.avi_gallinas (raza_id);
alter table public.avi_gallinas enable row level security;
grant select, insert, update, delete on public.avi_gallinas to authenticated;
revoke all on public.avi_gallinas from anon; revoke truncate, references, trigger on public.avi_gallinas from authenticated;

do $$ declare t text; begin
  foreach t in array array['leer', 'crear', 'modificar', 'quitar'] loop execute format('drop policy if exists %I on public.avi_gallinas', 'avi_gallinas: ' || t); end loop;
end $$;
create policy "avi_gallinas: leer" on public.avi_gallinas for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.avi_organizaciones())::bigint[]));
create policy "avi_gallinas: crear" on public.avi_gallinas for insert to authenticated with check (organizacion_id = any ((select public.avi_editables())::bigint[]));
create policy "avi_gallinas: modificar" on public.avi_gallinas for update to authenticated using (organizacion_id = any ((select public.avi_editables())::bigint[])) with check (organizacion_id = any ((select public.avi_editables())::bigint[]));
create policy "avi_gallinas: quitar" on public.avi_gallinas for delete to authenticated using (organizacion_id = any ((select public.avi_editables())::bigint[]));
-- Cada usuario solo ve y modifica sus empresas (igual que el script 806).
drop policy if exists "solo mis localidades" on public.avi_gallinas;
create policy "solo mis localidades" on public.avi_gallinas as restrictive for all to authenticated
  using ((select public.es_superadmin_global()) or localidad_id = any ((select public.mis_localidades())::bigint[])) with check ((select public.es_superadmin_global()) or localidad_id = any ((select public.mis_localidades())::bigint[]));

drop trigger if exists avi_gallinas_a_preparar on public.avi_gallinas;
create trigger avi_gallinas_a_preparar before insert or update on public.avi_gallinas for each row execute function public.avi_preparar();
drop trigger if exists avi_gallinas_auditar on public.avi_gallinas;
create trigger avi_gallinas_auditar before insert or update on public.avi_gallinas for each row execute function public.auditar();
drop trigger if exists zz_limitar_empresa on public.avi_gallinas;
create trigger zz_limitar_empresa before insert or delete or update on public.avi_gallinas for each row execute function public.limitar_empresa();

-- Un tipo ya vendido no se puede borrar: se deja inactivo.
alter table public.avi_venta_lineas add column if not exists gallina_id bigint;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'avi_venta_lineas_gallina_fkey') then
    alter table public.avi_venta_lineas add constraint avi_venta_lineas_gallina_fkey foreign key (gallina_id, localidad_id) references public.avi_gallinas (id, localidad_id); end if;
end $$;
create index if not exists avi_venta_lineas_gallina_idx on public.avi_venta_lineas (gallina_id, localidad_id) where gallina_id is not null;

-- Tipos de partida: las edades y los pesos son una referencia y los precios quedan en cero para que los escriba la granja.
create or replace function public.avi_gallinas_base(p_loc bigint) returns integer language plpgsql security definer set search_path to '' as $$
declare v_org bigint; n integer;
begin
  -- Sin sesión es el propio script; con sesión se revisan los permisos.
  if (select auth.uid()) is not null then
    perform public.avi_loc_int(p_loc); perform public.exigir_empresa(p_loc);
    if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cargar los catálogos.'; end if;
  end if;
  select organizacion_id into v_org from public.localidades where id = p_loc;
  insert into public.avi_gallinas (organizacion_id, localidad_id, codigo, nombre, clase, semana_desde, semana_hasta, peso_lb, cobro)
  select v_org, p_loc, x.* from (values
    ('G-01', 'POLLITA DE UN DÍA', 'POLLITA', 0, 1, 0.09, 'UNIDAD'), ('G-02', 'POLLA EN CRECIMIENTO', 'POLLA', 2, 15, 2, 'UNIDAD'), ('G-03', 'POLLA LISTA PARA POSTURA', 'POLLA', 16, 20, 3.2, 'UNIDAD'),
    ('G-04', 'GALLINA EN POSTURA', 'POSTURA', 21, 75, 4, 'UNIDAD'), ('G-05', 'GALLINA DE DESCARTE', 'DESCARTE', 76, 150, 4.2, 'UNIDAD'), ('G-06', 'GALLINA DE DESCARTE POR LIBRA', 'DESCARTE', 76, 150, 4.2, 'LIBRA'), ('G-07', 'GALLO', 'GALLO', 20, 150, 6, 'UNIDAD')) x
  where not exists (select 1 from public.avi_gallinas where localidad_id = p_loc);
  get diagnostics n = row_count; return n;
end $$;
revoke all on function public.avi_gallinas_base(bigint) from public, anon;
grant execute on function public.avi_gallinas_base(bigint) to authenticated;

do $$ declare s text; n text; x record;
begin
  -- La venta guarda el tipo elegido y lo usa como descripción.
  s := replace(pg_get_functiondef('public.avi_venta_guardar(bigint,jsonb)'::regprocedure), chr(13), '');
  if position('gallina_id' in s) = 0 then
    n := replace(s, 'peso_lb numeric, aves integer)', 'peso_lb numeric, aves integer, gallina_id bigint)');
    n := replace(n, '      perform public.avi_ave_int(l, x.galpon_id, f, ''VENTA''', '      v_d := ''GALLINA DE DESCARTE''; if x.gallina_id is not null then select g.nombre into v_d from public.avi_gallinas g where g.id = x.gallina_id and g.localidad_id = p_loc and g.activo; if v_d is null then raise exception ''Elige el tipo de gallina.''; end if; end if;
      perform public.avi_ave_int(l, x.galpon_id, f, ''VENTA''');
    n := replace(n, 'venta_id, clase, lote_id, galpon_id, descripcion, presentacion, unidades, cantidad, precio, peso_lb, valor) values (v_org, p_loc, v.id, ''GALLINA'', l.id, x.galpon_id, ''GALLINA DE DESCARTE · PARVADA '' || l.codigo,', 'venta_id, clase, gallina_id, lote_id, galpon_id, descripcion, presentacion, unidades, cantidad, precio, peso_lb, valor) values (v_org, p_loc, v.id, ''GALLINA'', x.gallina_id, l.id, x.galpon_id, v_d || '' · PARVADA '' || l.codigo,');
    if (length(n) - length(replace(n, 'gallina_id', ''))) / 10 <> 5 then raise exception 'La función avi_venta_guardar cambió: revisa el script 814.'; end if;
    execute n;
  end if;
  s := replace(pg_get_functiondef('public.avi_catalogos_base(bigint)'::regprocedure), chr(13), '');
  if position('avi_gallinas_base' in s) = 0 then
    n := regexp_replace(s, '\n  return n;\s*\nend;', E'\n  n := n + public.avi_gallinas_base(p_loc);\n  return n;\nend;');
    if n = s then raise exception 'La función avi_catalogos_base cambió: revisa el script 814.'; end if;
    execute n;
  end if;
  for x in select distinct g.localidad_id from public.avi_galpones g loop perform public.avi_gallinas_base(x.localidad_id); end loop;
end $$;

insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select o.modulo_id, 'catalogos', 'Productos', 'avi-gallinas', 'Tipos de gallinas para venta', o.orden from public.opciones_sistema o
where o.clave = 'avi-productos' and not exists (select 1 from public.opciones_sistema x where x.modulo_id = o.modulo_id and x.clave = 'avi-gallinas');
notify pgrst, 'reload schema';
