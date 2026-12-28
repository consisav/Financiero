-- 686 · Hospital y clínicas: cada usuario ve y cambia solo los datos de sus empresas.
-- Agrega una regla restrictiva por tabla, encima de las que ya existen: repetir un script anterior no la quita.
-- Se puede ejecutar varias veces y no cambia datos. Vuelve a ejecutarlo si se agregan tablas nuevas al módulo.
begin;
set lock_timeout = '20s';

do $$ begin
  if to_regprocedure('public.hos_org_mia(bigint)') is null then raise exception 'Ejecuta primero el script 685.'; end if;
end $$;

-- Freno para las funciones que escriben con permisos altos (cobrar, egresar, aplicar paquetes...): la empresa debe ser del usuario.
-- Sin usuario (SQL Editor, cargas) se permite.
create or replace function public.hos_empresa_propia() returns trigger language plpgsql security definer set search_path = '' as $f$
declare v jsonb; v_org bigint;
begin
  if (select auth.uid()) is not null and not public.es_superadmin_global() then
    foreach v in array case tg_op when 'INSERT' then array[to_jsonb(new)] when 'DELETE' then array[to_jsonb(old)] else array[to_jsonb(old), to_jsonb(new)] end loop
      if tg_nargs = 0 then select organizacion_id into v_org from public.localidades where id = (v->>'localidad_id')::bigint;
      else execute format('select organizacion_id from public.%I where id = $1', tg_argv[0]) into v_org using (v->>tg_argv[1])::bigint; end if;
      -- Al borrar en cascada, el registro principal ya no está: se validó al borrarlo a él.
      if v_org is null and tg_op = 'DELETE' then continue; end if;
      if v_org is null or not public.hos_org_mia(v_org) then raise exception 'Estos datos son de una empresa a la que no tienes acceso.'; end if;
    end loop;
  end if;
  return coalesce(new, old);
end;
$f$;
revoke execute on function public.hos_empresa_propia() from public, anon, authenticated;

do $$
declare t record; v_faltan text;
  c_mias constant text := '((select public.es_superadmin_global()) or organizacion_id = any ((select public.mis_organizaciones())::bigint[]))';
begin
  -- Tablas con su propia empresa.
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname ~ '^(hos|med|far|ceye|lab|img|cli)_'
      and (select count(*) from pg_attribute a where a.attrelid = c.oid and a.attname in ('organizacion_id', 'localidad_id') and not a.attisdropped) = 2 loop
    execute format('alter table public.%I enable row level security', t.relname);
    execute format('drop policy if exists "solo mis empresas" on public.%I', t.relname);
    execute format('create policy "solo mis empresas" on public.%I as restrictive for all to authenticated using (%s) with check (%s)', t.relname, c_mias, c_mias);
    execute format('drop trigger if exists aa_empresa_propia on public.%I', t.relname);
    execute format('create trigger aa_empresa_propia before insert or update or delete on public.%I for each row execute function public.hos_empresa_propia()', t.relname);
  end loop;
  -- Detalles: siguen a su registro principal.
  for t in select * from (values ('ceye_ciclo_items', 'ceye_ciclos', 'ciclo_id'), ('cli_cobro_lineas', 'cli_cobros', 'cobro_id'), ('cli_consulta_diagnosticos', 'cli_consultas', 'consulta_id'), ('cli_expedientes', 'hos_pacientes', 'paciente_id'),
      ('cli_ordenes', 'cli_consultas', 'consulta_id'), ('cli_recetas', 'cli_consultas', 'consulta_id'), ('cli_tarifas', 'cli_servicios', 'servicio_id'), ('hos_cargos', 'hos_admisiones', 'admision_id'), ('hos_epicrisis', 'hos_admisiones', 'admision_id'),
      ('hos_kardex', 'hos_admisiones', 'admision_id'), ('hos_notas', 'hos_admisiones', 'admision_id'), ('hos_ordenes', 'hos_admisiones', 'admision_id'), ('hos_tarifas', 'hos_servicios', 'servicio_id'), ('hos_paquete_sala_items', 'hos_paquetes_sala', 'paquete_id'),
      ('lab_perfil_pruebas', 'lab_pruebas', 'perfil_id'), ('lab_resultado_lineas', 'lab_resultados', 'resultado_id'), ('med_kit_items', 'med_kits', 'kit_id')) x(relname, padre, col) where to_regclass('public.' || x.relname) is not null loop
    execute format('alter table public.%I enable row level security', t.relname);
    execute format('drop policy if exists "solo mis empresas" on public.%I', t.relname);
    execute format('create policy "solo mis empresas" on public.%I as restrictive for all to authenticated using (%I in (select p.id from public.%I p)) with check (%I in (select p.id from public.%I p))', t.relname, t.col, t.padre, t.col, t.padre);
    execute format('drop trigger if exists aa_empresa_propia on public.%I', t.relname);
    execute format('create trigger aa_empresa_propia before insert or update or delete on public.%I for each row execute function public.hos_empresa_propia(%L, %L)', t.relname, t.padre, t.col);
  end loop;
  -- cli_diagnosticos es el catálogo general de enfermedades (CIE), igual para todos y sin datos de pacientes.
  select string_agg(c.relname, ', ') into v_faltan from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p') and c.relname ~ '^(hos|med|far|ceye|lab|img|cli)_' and c.relname <> 'cli_diagnosticos'
    and not exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polname = 'solo mis empresas');
  if v_faltan is not null then raise exception 'Quedaron tablas sin limitar por empresa: %', v_faltan; end if;
end $$;

notify pgrst, 'reload schema';
commit;
select count(*) || ' tablas de hospital y clínicas limitadas por empresa.' as resultado from pg_policies where policyname = 'solo mis empresas';
