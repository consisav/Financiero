-- 751 · Administración Avícola: ejemplos completos con su nómina.
-- 1) La nómina de los empleados de ejemplo se puede cargar a las naves de ejemplo (la real sigue bloqueada mientras haya ejemplos).
-- 2) «Quitar ejemplo» también retira las cargas de nómina, las líneas de aves y las granjas de ejemplo.
-- Antes: 747, 749 y 750. Se puede repetir. No borra nada por sí solo.
do $$
declare v text;
begin
  if to_regprocedure('public.avi_ejemplo_calidad(bigint,boolean)') is null then raise exception 'Faltan los scripts 747, 749 y 750.'; end if;
  v := pg_get_functiondef('public.avi_nomina_cargar(bigint,date)'::regprocedure);
  if v not like '%if v_ej and not public.avi_ej_int() then%' then
    v := replace(v, 'if v_ej then raise exception ''Quita primero los datos de ejemplo de la granja.''', 'if v_ej and not public.avi_ej_int() then raise exception ''Quita primero los datos de ejemplo de la granja.''');
    if v not like '%if v_ej and not public.avi_ej_int() then%' then raise exception 'No se pudo actualizar la carga de nómina: ejecuta otra vez el 749 y luego este.'; end if; execute v;
  end if;
  v := pg_get_functiondef('public.avi_ejemplo(bigint,boolean)'::regprocedure);
  if v not like '%''avi_nomina_repartos'', ''avi_lotes''%' then
    v := replace(v, '''avi_documentos'', ''avi_lotes''', '''avi_documentos'', ''avi_nomina_repartos'', ''avi_lotes'', ''avi_razas''');
    if v not like '%''avi_nomina_repartos'', ''avi_lotes''%' then raise exception 'No se pudo actualizar «Quitar ejemplo»: ejecuta otra vez el 747 y luego este.'; end if; execute v;
  end if;
end $$;
select 'Listo: ejemplos avícolas con nómina' resultado;
