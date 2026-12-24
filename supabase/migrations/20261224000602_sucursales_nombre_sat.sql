-- 602 · Nombre con el que cada sucursal está inscrita en la SAT. El script con los datos de la organización 6 queda en
-- supabase/pendientes (solo local) y vuelve a crear esta columna si falta.
alter table public.sucursales add column if not exists nombre_sat text;
comment on column public.sucursales.nombre_sat is 'Nombre comercial con el que la sucursal está inscrita en la SAT';
notify pgrst, 'reload schema';
