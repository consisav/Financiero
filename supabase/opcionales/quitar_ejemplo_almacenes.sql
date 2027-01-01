-- Quita los datos de ejemplo de Almacenes y Logística (los marcados como prueba). Cambia NO por SI para ejecutarlo.
--   Las ubicaciones y los artículos de ejemplo que ya se usaron en operaciones reales se conservan como propios.
do $$
declare v_confirmar text := 'NO'; r record;
begin
  if v_confirmar <> 'SI' then raise notice 'No se quitó nada: cambia NO por SI.'; return; end if;
  if to_regclass('public.alm_dl_habilitaciones') is not null then delete from public.alm_dl_habilitaciones where ejemplo; end if;
  if to_regclass('public.alm_fl_documentos') is not null then
    delete from public.alm_fl_documentos where ejemplo and master_id is not null; update public.alm_fl_documentos set desde_id = null where ejemplo; delete from public.alm_fl_documentos where ejemplo; delete from public.alm_fl_salidas s where ejemplo and not exists (select 1 from public.alm_fl_documentos where salida_id = s.id); delete from public.alm_fl_tarifas where ejemplo;
    for r in select id from public.alm_fl_catalogos where ejemplo loop begin delete from public.alm_fl_catalogos where id = r.id; exception when foreign_key_violation then update public.alm_fl_catalogos set ejemplo = false where id = r.id; end; end loop;
  end if;
  delete from public.alm_portales where ejemplo; delete from public.alm_equipos where ejemplo; delete from public.alm_adjuntos where ejemplo or documento_id in (select id from public.alm_documentos where ejemplo) or vehiculo_id in (select id from public.alm_vehiculos where ejemplo);
  delete from public.alm_eventos where ejemplo or documento_id in (select id from public.alm_documentos where ejemplo); delete from public.alm_pagos where ejemplo; delete from public.alm_cargos where ejemplo; delete from public.alm_cobros where ejemplo; delete from public.alm_recurrentes where ejemplo;
  delete from public.alm_conteo_lineas where existencia_id in (select id from public.alm_existencias where ejemplo); delete from public.alm_conteos c where c.ejemplo and not exists (select 1 from public.alm_conteo_lineas where conteo_id = c.id);
  delete from public.alm_tareas where ejemplo; delete from public.alm_movimientos where ejemplo; delete from public.alm_vehiculos where ejemplo; delete from public.alm_existencias where ejemplo;
  update public.alm_documentos set embarque_id = null where ejemplo; delete from public.alm_documentos where ejemplo; delete from public.alm_reglas where ejemplo; delete from public.alm_tarifas where ejemplo;
  for r in select id from public.alm_articulos where ejemplo loop begin if exists (select 1 from public.alm_existencias e join public.alm_articulos a on a.producto_id = e.producto_id where a.id = r.id) then update public.alm_articulos set ejemplo = false where id = r.id; else delete from public.alm_articulos where id = r.id; end if; end; end loop;
  for r in select id from public.alm_ubicaciones where ejemplo loop begin delete from public.alm_ubicaciones where id = r.id; exception when foreign_key_violation then update public.alm_ubicaciones set ejemplo = false where id = r.id; end; end loop;
  raise notice 'Ejemplos retirados.';
end $$;
