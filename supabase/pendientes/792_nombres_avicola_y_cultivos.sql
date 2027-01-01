-- 792 · Nombres de los sistemas: «Administración Avícola» y «Administración de Cultivos». Solo cambia textos. Se puede ejecutar de nuevo.
update public.modulos_sistema set descripcion = 'ADMINISTRACIÓN AVÍCOLA' where siglas = 'AVI';
update public.modulos_sistema set descripcion = 'ADMINISTRACIÓN DE CULTIVOS' where siglas = 'CUL';
do $$
declare r record;
begin
  for r in select p.oid, pg_get_functiondef(p.oid) d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname like 'cul\_%' and p.prosrc like '%Cultivo de Tomate%' loop
    execute replace(r.d, 'Cultivo de Tomate', 'Administración de Cultivos');
  end loop;
end $$;
notify pgrst, 'reload schema';
