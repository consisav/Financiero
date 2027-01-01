-- Retira de la empresa 14-03 los ejemplos de la planta de alimento: los propios de Concentrados y los que llegaron de la granja (fórmulas, mezclas, compras y ventas «EJEMPLO»).
-- Para que borre, cambia 'NO' por 'SI'. Con 'NO' no toca nada. Las materias primas generales y los datos reales se conservan.
do $$
declare confirmar text := 'NO'; n integer;
begin
  if upper(confirmar) <> 'SI' then raise notice 'No se borró nada: cambia NO por SI para confirmar.'; return; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true);
  n := public.con_ejemplo(884, true);
  -- Ficha de planta de los productos de ejemplo.
  delete from public.con_materias where localidad_id = 884 and insumo_id in (select id from public.avi_insumos where localidad_id = 884 and es_ejemplo);
  n := n + public.avi_ejemplo(884, true);
  raise notice 'Ejemplos de concentrados retirados: % registros.', n;
end $$;
select (select count(*) from public.con_ordenes where localidad_id = 884) ordenes, (select count(*) from public.avi_insumos where localidad_id = 884 and es_ejemplo) productos_de_ejemplo, (select count(*) from public.avi_ventas where localidad_id = 884) ventas;
