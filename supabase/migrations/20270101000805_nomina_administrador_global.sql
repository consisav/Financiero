-- El administrador global puede provisionar, desembolsar y anular el desembolso de nóminas de cualquier organización,
-- igual que en el resto del sistema. Antes solo podía en las organizaciones asignadas a su usuario y recibía «La planilla no existe».
-- Se puede repetir. Si se repite un script anterior que cree estas funciones, repetir este.
do $$
declare x record; d text; v_a constant text := 'id = p_id and organizacion_id = any (public.mis_organizaciones())'; v_b constant text := 'id = p_id and (public.es_superadmin_global() or organizacion_id = any (public.mis_organizaciones()))';
begin
  for x in select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('nom_planilla_provisionar', 'nom_planilla_desembolsar', 'nom_planilla_desembolso_anular') loop
    d := pg_get_functiondef(x.oid);
    if position(v_a in d) > 0 then execute replace(d, v_a, v_b); raise notice '% corregida.', x.proname; end if;
  end loop;
end $$;
select p.proname as funcion, p.prosrc like '%es_superadmin_global()%' as corregida from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('nom_planilla_provisionar', 'nom_planilla_desembolsar', 'nom_planilla_desembolso_anular') order by 1;
