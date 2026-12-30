-- 735. Cultivo de Tomate: «almácigo» pasa a llamarse «bandeja» en todo el módulo, incluidos los datos de prueba.
-- Requiere 728 a 734. Se puede repetir: si ya no queda la palabra, no cambia nada. No borra datos.

create or replace function public.cul_bandeja_int(t text) returns text language sql immutable set search_path = '' as $f$
  select replace(replace(replace(replace(replace(replace(replace(replace(t,
    'SUSTRATO, BANDEJAS Y ÁREA DEL ALM' || 'ÁCIGO', 'SUSTRATO Y ÁREA DE BANDEJAS'), 'DEL ALM' || 'ÁCIGO', 'DE LA BANDEJA'), 'del alm' || 'ácigo', 'de la bandeja'), 'El alm' || 'ácigo', 'La bandeja'),
    'ALM' || 'ÁCIGO', 'BANDEJA'), 'Alm' || 'ácigo', 'Bandeja'), 'alm' || 'ácigo', 'bandeja'), 'ALM' || 'ACIGO', 'BANDEJA');
$f$;
revoke all on function public.cul_bandeja_int(text) from public, anon, authenticated;

do $$
declare r record; n integer; t integer := 0; f integer := 0;
begin
  -- Programas: catálogos base, formatos de calidad y lotes de ejemplo.
  for r in select p.oid, pg_get_functiondef(p.oid) d from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname like 'cul\_%' and p.proname <> 'cul_bandeja_int' loop
    if public.cul_bandeja_int(r.d) <> r.d then execute public.cul_bandeja_int(r.d); f := f + 1; end if;
  end loop;
  -- Datos ya cargados, reales y de prueba.
  for r in select c.table_name, c.column_name from information_schema.columns c join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name and x.table_type = 'BASE TABLE'
           where c.table_schema = 'public' and c.table_name like 'cul\_%' and c.data_type = 'text' and c.is_generated = 'NEVER' and c.column_name not in ('creado_por_nombre', 'modificado_por_nombre') loop
    execute format('update public.%I set %I = public.cul_bandeja_int(%I) where public.cul_bandeja_int(%I) <> %I', r.table_name, r.column_name, r.column_name, r.column_name, r.column_name);
    get diagnostics n = row_count; t := t + n;
  end loop;
  update public.cul_calidad_formatos set puntos = public.cul_bandeja_int(puntos::text)::jsonb where public.cul_bandeja_int(puntos::text) <> puntos::text; get diagnostics n = row_count; t := t + n;
  raise notice 'Programas: %, datos: %', f, t;
end $$;
notify pgrst, 'reload schema';
select 'Cultivo de Tomate: la primera etapa ahora se llama «Bandeja o enraizamiento».' resultado;
