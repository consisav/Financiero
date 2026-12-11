-- Nóminas · Mantenimientos › Días de asueto: asuetos nacionales de Guatemala 2026 y 2027 (comunes a todas las empresas).
-- Código de Trabajo art. 127 (asuetos con goce de salario): 1 de enero; Jueves, Viernes y Sábado Santo; 1 de mayo;
-- 30 de junio; 15 de septiembre; 20 de octubre; 1 de noviembre; medio día del 24 y del 31 de diciembre; 25 de diciembre.
-- Decreto 19-2018: el Día del Ejército se goza en lunes (2026: lunes 29 de junio; 2027: lunes 28 de junio).
-- El 1 de mayo y el 20 de octubre no se trasladan. La fiesta del municipio de cada empresa se agrega aparte (tipo LOCAL).
-- Requiere el script 400. Se puede ejecutar más de una vez: no duplica fechas ya registradas.

-- Si ya estaba el 30 de junio en martes o miércoles (antes de aplicar el Decreto 19-2018), se corrige al lunes.
update public.nom_asuetos set fecha = date '2026-06-29', nombre = 'DÍA DEL EJÉRCITO (30 DE JUNIO, DECRETO 19-2018)'
 where localidad_id is null and fecha = date '2026-06-30';
update public.nom_asuetos set fecha = date '2027-06-28', nombre = 'DÍA DEL EJÉRCITO (30 DE JUNIO, DECRETO 19-2018)'
 where localidad_id is null and fecha = date '2027-06-30';

insert into public.nom_asuetos (fecha, nombre, tipo, medio_dia, activo)
select v.fecha, v.nombre, 'NACIONAL', v.medio, true
from (values
  ('2026-01-01'::date, 'AÑO NUEVO', false),
  ('2026-04-02'::date, 'JUEVES SANTO', false),
  ('2026-04-03'::date, 'VIERNES SANTO', false),
  ('2026-04-04'::date, 'SÁBADO SANTO', false),
  ('2026-05-01'::date, 'DÍA DEL TRABAJO', false),
  ('2026-06-29'::date, 'DÍA DEL EJÉRCITO (30 DE JUNIO, DECRETO 19-2018)', false),
  ('2026-09-15'::date, 'DÍA DE LA INDEPENDENCIA', false),
  ('2026-10-20'::date, 'REVOLUCIÓN DE 1944', false),
  ('2026-11-01'::date, 'DÍA DE TODOS LOS SANTOS', false),
  ('2026-12-24'::date, 'NOCHEBUENA (MEDIO DÍA)', true),
  ('2026-12-25'::date, 'NAVIDAD', false),
  ('2026-12-31'::date, 'FIN DE AÑO (MEDIO DÍA)', true),
  ('2027-01-01'::date, 'AÑO NUEVO', false),
  ('2027-03-25'::date, 'JUEVES SANTO', false),
  ('2027-03-26'::date, 'VIERNES SANTO', false),
  ('2027-03-27'::date, 'SÁBADO SANTO', false),
  ('2027-05-01'::date, 'DÍA DEL TRABAJO', false),
  ('2027-06-28'::date, 'DÍA DEL EJÉRCITO (30 DE JUNIO, DECRETO 19-2018)', false),
  ('2027-09-15'::date, 'DÍA DE LA INDEPENDENCIA', false),
  ('2027-10-20'::date, 'REVOLUCIÓN DE 1944', false),
  ('2027-11-01'::date, 'DÍA DE TODOS LOS SANTOS', false),
  ('2027-12-24'::date, 'NOCHEBUENA (MEDIO DÍA)', true),
  ('2027-12-25'::date, 'NAVIDAD', false),
  ('2027-12-31'::date, 'FIN DE AÑO (MEDIO DÍA)', true)
) as v(fecha, nombre, medio)
where not exists (select 1 from public.nom_asuetos a where a.localidad_id is null and a.fecha = v.fecha);

select fecha, to_char(fecha, 'TMDay') as dia, nombre, medio_dia from public.nom_asuetos
 where localidad_id is null and extract(year from fecha) in (2026, 2027) order by fecha;
