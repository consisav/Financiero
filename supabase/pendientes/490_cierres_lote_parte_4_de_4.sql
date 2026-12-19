-- Lote del 02 al 14-12-2026 («Datos Tecnoasla - AAPOS del 02-12-2026 al 14-12-2026»): mismo proceso del script 269, solo con los registros de este lote.
-- Script 490 · Organizaciones 4 (Tecnoalsa) y 7 (AAPOS): encabezados de los cierres contables del sistema anterior, de «CON_CIERRES.xlsx»
--   (31 cierres: 4 tipo 1: 3, 4 tipo 2: 1, 4 tipo 4: 3, 7 tipo 1: 12, 7 tipo 4: 12; organización 4 de 2026-10 a 2026-12, organización 7 de 2026-01 a 2026-12)
--   → cierres_contables_anteriores, con la lógica de los scripts 216 y 240: año, mes, tipo de cierre, resultado del ejercicio, fecha y usuario.
--   Todas sus columnas ya existen (script 215). Tipos de cierre usados: 1, 2, 4 (catálogo común, script 224). Sus saldos los carga el script 490.
--   No se marcan meses cerrados en cierres_mes (igual que los scripts 215 y 240). Se puede ejecutar de nuevo: actualiza.
set lock_timeout = '20s';

do $tipos$
declare v_faltan text;
begin
  select string_agg(t::text, ', ') into v_faltan from unnest(array[1, 2, 4]) t where not exists (select 1 from public.tipos_cierre x where x.codigo = t);
  if v_faltan is not null then raise exception 'Tipos de cierre que no existen (ejecuta antes el script 224): %.', v_faltan; end if;
end $tipos$;

insert into public.cierres_contables_anteriores (organizacion_id, localidad_id, anio, mes, tipo_cierre, resultado_ejercicio, fecha, usuario)
select l.organizacion_id, l.id, v.anio, v.mes, v.tipo, v.res, (v.f::timestamp at time zone 'America/Guatemala'), v.usr
from (values
  (1::integer, 2026::integer, 10::integer, 1::integer, 0::numeric, '2026-12-02 19:32:53'::text, 'SYS'::text),
  (1, 2026, 10, 2, 0, '2026-12-02 19:40:11', 'JES'),
  (1, 2026, 10, 4, 0, '2026-12-02 19:40:12', 'SYS'),
  (1, 2026, 11, 1, 0, '2026-12-14 09:07:00', 'SYS'),
  (1, 2026, 11, 4, 0, '2026-12-14 09:07:01', 'SYS'),
  (1, 2026, 12, 1, 0, '2026-12-10 14:36:09', 'SYS'),
  (1, 2026, 12, 4, 0, '2026-12-10 14:36:09', 'SYS')
) as v (loc, anio, mes, tipo, res, f, usr)
join public.organizaciones g on g.codigo::text = '4' join public.localidades l on l.organizacion_id = g.id and l.correlativo = v.loc
where exists (select 1 from public.tipos_cierre x where x.codigo = v.tipo)
on conflict (localidad_id, anio, mes, tipo_cierre) do update set resultado_ejercicio = excluded.resultado_ejercicio, fecha = excluded.fecha, usuario = excluded.usuario;

insert into public.cierres_contables_anteriores (organizacion_id, localidad_id, anio, mes, tipo_cierre, resultado_ejercicio, fecha, usuario)
select l.organizacion_id, l.id, v.anio, v.mes, v.tipo, v.res, (v.f::timestamp at time zone 'America/Guatemala'), v.usr
from (values
  (1::integer, 2026::integer, 1::integer, 1::integer, 0::numeric, '2026-12-13 18:47:19'::text, 'SYS'::text),
  (1, 2026, 1, 4, 0, '2026-12-13 18:47:19', 'SYS'),
  (1, 2026, 2, 1, 0, '2026-12-13 18:47:21', 'SYS'),
  (1, 2026, 2, 4, 0, '2026-12-13 18:47:21', 'SYS'),
  (1, 2026, 3, 1, 0, '2026-12-13 18:47:22', 'SYS'),
  (1, 2026, 3, 4, 0, '2026-12-13 18:47:22', 'SYS'),
  (1, 2026, 4, 1, 0, '2026-12-13 18:47:23', 'SYS'),
  (1, 2026, 4, 4, 0, '2026-12-13 18:47:23', 'SYS'),
  (1, 2026, 5, 1, 0, '2026-12-13 18:47:25', 'SYS'),
  (1, 2026, 5, 4, 0, '2026-12-13 18:47:25', 'SYS'),
  (1, 2026, 6, 1, 0, '2026-12-13 18:47:26', 'SYS'),
  (1, 2026, 6, 4, 0, '2026-12-13 18:47:26', 'SYS'),
  (1, 2026, 7, 1, 0, '2026-12-13 18:47:27', 'SYS'),
  (1, 2026, 7, 4, 0, '2026-12-13 18:47:27', 'SYS'),
  (1, 2026, 8, 1, 0, '2026-12-13 18:47:29', 'SYS'),
  (1, 2026, 8, 4, 0, '2026-12-13 18:47:29', 'SYS'),
  (1, 2026, 9, 1, 0, '2026-12-13 18:47:30', 'SYS'),
  (1, 2026, 9, 4, 0, '2026-12-13 18:47:30', 'SYS'),
  (1, 2026, 10, 1, 0, '2026-12-13 18:47:31', 'SYS'),
  (1, 2026, 10, 4, 0, '2026-12-13 18:47:31', 'SYS'),
  (1, 2026, 11, 1, 0, '2026-12-13 18:47:33', 'SYS'),
  (1, 2026, 11, 4, 0, '2026-12-13 18:47:33', 'SYS'),
  (1, 2026, 12, 1, 0, '2026-12-13 18:35:56', 'SYS'),
  (1, 2026, 12, 4, 0, '2026-12-13 18:35:56', 'SYS')
) as v (loc, anio, mes, tipo, res, f, usr)
join public.organizaciones g on g.codigo::text = '7' join public.localidades l on l.organizacion_id = g.id and l.correlativo = v.loc
where exists (select 1 from public.tipos_cierre x where x.codigo = v.tipo)
on conflict (localidad_id, anio, mes, tipo_cierre) do update set resultado_ejercicio = excluded.resultado_ejercicio, fecha = excluded.fecha, usuario = excluded.usuario;

select o.codigo::text as organizacion, count(c.id) as cierres
from public.organizaciones o left join public.cierres_contables_anteriores c on c.organizacion_id = o.id
where o.codigo::text in ('4', '7') group by o.codigo order by 1;
