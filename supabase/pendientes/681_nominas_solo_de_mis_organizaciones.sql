-- 681 · Nóminas: cada usuario lee y modifica solo las de sus organizaciones.
-- Los datos de empleados, salarios, planillas, préstamos y provisiones pedían únicamente «usuario activo»; la pantalla
-- filtraba por empresa, pero la base no. Se agrega la misma regla restrictiva que ya usan las boletas firmadas.
-- Se puede ejecutar varias veces.
do $$
declare t text;
begin
  foreach t in array array['nom_empleados', 'nom_empleado_conceptos', 'nom_empleado_registros', 'nom_acciones', 'nom_embargos', 'nom_novedades', 'nom_planillas', 'nom_nominas_especiales',
    'nom_nomina_especial_lineas', 'nom_prestamos', 'nom_provisiones', 'nom_suspensiones', 'nom_vacaciones', 'nom_cierres'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop policy if exists %I on public.%I', t || ': organización', t);
    execute format('create policy %I on public.%I as restrictive for all to authenticated using ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones())))', t || ': organización', t);
  end loop;
end $$;

-- Las líneas no tienen organización propia: siguen la de su planilla o provisión.
drop policy if exists "nom_planilla_lineas: organización" on public.nom_planilla_lineas;
create policy "nom_planilla_lineas: organización" on public.nom_planilla_lineas as restrictive for all to authenticated
  using ((select public.es_superadmin_global()) or planilla_id in (select p.id from public.nom_planillas p where p.organizacion_id in (select unnest(public.mis_organizaciones()))));
drop policy if exists "nom_provision_lineas: organización" on public.nom_provision_lineas;
create policy "nom_provision_lineas: organización" on public.nom_provision_lineas as restrictive for all to authenticated
  using ((select public.es_superadmin_global()) or provision_id in (select p.id from public.nom_provisiones p where p.organizacion_id in (select unnest(public.mis_organizaciones()))));
