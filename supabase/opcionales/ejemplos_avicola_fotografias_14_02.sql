-- Fotografías de ejemplo de Administración Avícola en la empresa 14-02: 23 ilustraciones rotuladas «EJEMPLO» (12 de galpones, 3 de aves, 2 de huevo, 2 de equipo, 1 de limpieza y 3 de casos de enfermedad).
-- Los archivos ejemplo-01.jpg a ejemplo-23.jpg ya están en el almacén avicola-fotos. Se puede repetir: no duplica. Se retiran con quitar_ejemplos_avicola_14_02.sql.
do $$
declare x record; v_id bigint; n integer := 0; h date;
begin
  if to_regprocedure('public.avi_foto_guardar(bigint,jsonb)') is null then raise exception 'No está instalado el módulo avícola.'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true);
  perform set_config('avi.ejemplo', 'si', true); h := public.avi_hoy();
  for x in
    with f(k, nave, clase, dias, nota) as (
      select i, i, 'NAVE', 60 - i, 'Vista exterior del galpón ' || i from generate_series(1, 12) i
      union all values (13, 1, 'AVES', 6, 'Aves activas y bien distribuidas en el piso'), (14, 2, 'AVES', 5, 'Revisión de uniformidad de la parvada'), (15, 3, 'AVES', 4, 'Estado del plumaje en la ronda de la mañana'),
        (16, 1, 'HUEVO', 3, 'Huevo marrón recién recolectado'), (17, 4, 'HUEVO', 3, 'Huevo claro listo para clasificar'), (18, 5, 'EQUIPO', 8, 'Controlador de ambiente en funcionamiento'), (19, 6, 'EQUIPO', 7, 'Línea de comederos y bebederos'), (20, 10, 'LIMPIEZA', 10, 'Lavado y desinfección del galpón'))
    select f.k, f.clase, f.dias, f.nota, g.id galpon, null::bigint caso, null::date desde from f join public.avi_galpones g on g.localidad_id = 883 and g.es_ejemplo and g.codigo = 'EJ-' || f.nave
    union all
    select 20 + c.r, 'SANIDAD', 0, 'Caso en observación: aves separadas y revisadas', null, c.id, c.fecha from (select id, fecha, row_number() over (order by fecha desc, id) r from public.avi_casos where localidad_id = 883 and es_ejemplo) c where c.r <= 3
    order by 1
  loop
    continue when exists (select 1 from public.avi_fotos where ruta = format('19/883/ejemplo-%s.jpg', lpad(x.k::text, 2, '0')));
    v_id := public.avi_foto_guardar(883, jsonb_strip_nulls(jsonb_build_object('ruta', format('19/883/ejemplo-%s.jpg', lpad(x.k::text, 2, '0')), 'galpon_id', x.galpon, 'caso_id', x.caso, 'clase', x.clase, 'nota', x.nota, 'fecha', coalesce(x.desde, h - x.dias))));
    if x.clase = 'NAVE' then perform public.avi_foto_editar(v_id, '{"principal": true}'); end if; n := n + 1;
  end loop;
  perform set_config('avi.ejemplo', '', true);
  raise notice 'Fotografías de ejemplo agregadas: %.', n;
end $$;
select clase, count(*) fotografias, count(*) filter (where principal) principales from public.avi_fotos where localidad_id = 883 and es_ejemplo group by clase order by clase;
