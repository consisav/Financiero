-- Script 663 · Créditos Cooperativa: menú Operaciones y fotografía del asociado.
--   1. Asociados y Solicitudes de crédito pasan a Operaciones (grupo «mantenimientos»), antes de Administrar créditos.
--      Los permisos de cada rol no cambian: van unidos a la opción, no al grupo.
--   2. Si la misma persona está en varias empresas de la organización (mismo documento y mismo nombre) y solo una ficha
--      tiene fotografía, las demás la muestran también.
-- Requiere 655 y 662. Se puede ejecutar de nuevo. No contiene datos personales.
set lock_timeout = '20s';
do $$
declare v_mod bigint; v_ini integer;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'CRE' limit 1;
  select min(orden) into v_ini from public.opciones_sistema where modulo_id = v_mod and clave in ('cre-asociados', 'cre-solicitudes', 'cre-creditos', 'cre-recibos-pago', 'cre-asignar-cartera', 'cre-cartera', 'cre-cotizaciones', 'cre-eventos');
  update public.opciones_sistema o set grupo = x.grupo, subgrupo = x.subgrupo, orden = v_ini + x.n
  from (values (0, 'cre-cotizaciones', 'registros', 'Registros'), (1, 'cre-eventos', 'registros', 'Registros'), (2, 'cre-asociados', 'mantenimientos', 'Créditos'), (3, 'cre-solicitudes', 'mantenimientos', 'Créditos'),
    (4, 'cre-creditos', 'mantenimientos', 'Créditos'), (5, 'cre-recibos-pago', 'mantenimientos', 'Créditos'), (6, 'cre-asignar-cartera', 'mantenimientos', 'Cartera'), (7, 'cre-cartera', 'mantenimientos', 'Cartera')) as x(n, clave, grupo, subgrupo)
  where o.modulo_id = v_mod and o.clave = x.clave;
end $$;

update public.cre_asociados a set foto_ruta = b.foto_ruta
from (select distinct on (organizacion_id, documento, upper(trim(nombre))) organizacion_id, documento, upper(trim(nombre)) as nombre, foto_ruta
  from public.cre_asociados where foto_ruta is not null and length(regexp_replace(coalesce(documento, ''), '\D', '', 'g')) >= 8 order by organizacion_id, documento, upper(trim(nombre)), id desc) b
where a.foto_ruta is null and a.organizacion_id = b.organizacion_id and a.documento = b.documento and upper(trim(a.nombre)) = b.nombre;
notify pgrst, 'reload schema';
select 'Créditos Cooperativa: menú Operaciones y fotografías listos.' as resultado, (select count(*) from public.cre_asociados where foto_ruta is not null) as asociados_con_foto;
