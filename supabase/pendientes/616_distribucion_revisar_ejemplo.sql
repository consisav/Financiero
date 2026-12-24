-- 616 · Distribución y Rutas: revisa si los datos de ejemplo (script 614) están en la empresa 1-01. Solo lee: no cambia nada.
with e as (select l.id, l.codigo, l.nombre_comercial from public.localidades l join public.organizaciones o on o.id = l.organizacion_id where o.codigo = 1 and l.codigo = '1-01'),
t(n, tabla, elemento, esperado) as (values (1, 'dr_zonas', 'Zonas', 5), (2, 'dr_vehiculos', 'Vehículos', 5), (3, 'dr_ruteros', 'Ruteros', 5), (4, 'dr_puntos', 'Puntos de entrega', 25), (5, 'dr_rutas', 'Rutas', 5), (6, 'dr_viajes', 'Viajes', 20), (7, 'dr_posiciones', 'Posiciones GPS', 576)),
c as (select 1 as n, count(*) as hay from public.dr_zonas where localidad_id in (select id from e)
  union all select 2, count(*) from public.dr_vehiculos where localidad_id in (select id from e)
  union all select 3, count(*) from public.dr_ruteros where localidad_id in (select id from e)
  union all select 4, count(*) from public.dr_puntos where localidad_id in (select id from e)
  union all select 5, count(*) from public.dr_rutas where localidad_id in (select id from e)
  union all select 6, count(*) from public.dr_viajes where localidad_id in (select id from e)
  union all select 7, count(*) from public.dr_posiciones where localidad_id in (select id from e))
select 0 as n, 'Empresa 1-01' as elemento, coalesce((select 'SÍ EXISTE · ' || nombre_comercial from e), 'NO EXISTE') as resultado, '' as lectura
union all
select t.n, t.elemento, c.hay || ' (el ejemplo crea ' || t.esperado || case when t.n = 7 then ' o menos' else '' end || ')',
  case when not has_table_privilege('authenticated', 'public.' || t.tabla, 'select') then 'SIN PERMISO DE LECTURA'
    when not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = t.tabla and p.cmd in ('SELECT', 'ALL')) then 'SIN POLÍTICA DE LECTURA'
    else (select string_agg(p.permissive || ': ' || p.qual, ' | ') from pg_policies p where p.schemaname = 'public' and p.tablename = t.tabla and p.cmd in ('SELECT', 'ALL')) end
from t join c using (n)
union all
select 8, 'Viajes de hoy', count(*) || ' (el ejemplo crea 5)', '' from public.dr_viajes where localidad_id in (select id from e) and fecha = (now() at time zone 'America/Guatemala')::date
order by 1;
