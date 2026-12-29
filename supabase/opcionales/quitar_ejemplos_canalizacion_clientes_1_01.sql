-- =============================================================================
-- QUITAR los ejemplos «PRUEBA · » de Canalización Clientes en la empresa de prueba 1-01.
--   BORRA DATOS. Cambia NO por SI para confirmar. Las facturas ligadas no se tocan: solo se quita el enlace.
--   Si convertiste en venta una cotización de ejemplo, se detiene sin borrar nada.
-- =============================================================================
do $$
declare confirmar constant text := 'NO'; L constant bigint := 1; tr bigint[]; co bigint[]; ct bigint[];
begin
  if confirmar <> 'SI' then raise notice 'No se borró nada: cambia NO por SI para confirmar.'; return; end if;
  if (select codigo from public.localidades where id = L and organizacion_id = 1) is distinct from '1-01' then raise exception 'La localidad 1 no es la empresa de prueba 1-01.'; end if;
  tr := array(select id from public.can_tratos where localidad_id = L and titulo like 'PRUEBA · %'); co := array(select id from public.can_contactos where localidad_id = L and nombre like 'PRUEBA · %');
  ct := array(select c.id from public.can_documentos d join public.cotizaciones_venta c on c.id = d.cotizacion_id where d.trato_id = any (tr) and c.nombre like 'PRUEBA · %');
  if exists (select 1 from public.cotizaciones_venta where id = any (ct) and venta_id is not null) then raise exception 'Una cotización de ejemplo ya se convirtió en venta: anula primero esa venta.'; end if;
  delete from public.can_campanas where localidad_id = L and nombre like 'PRUEBA · %';
  delete from public.can_reglas where localidad_id = L and nombre like 'PRUEBA · %';
  delete from public.can_secuencias where localidad_id = L and nombre like 'PRUEBA · %';
  delete from public.can_plantillas where localidad_id = L and nombre like 'PRUEBA · %';
  delete from public.can_formularios where localidad_id = L and nombre like 'PRUEBA · %';
  delete from public.can_conversaciones where contacto_id = any (co);
  delete from public.can_cobros where localidad_id = L and concepto like 'PRUEBA · %';
  delete from public.can_documentos where trato_id = any (tr);
  delete from public.cotizacion_venta_lineas where cotizacion_id = any (ct); delete from public.cotizaciones_venta where id = any (ct);
  update public.can_tratos set prospecto_id = null where prospecto_id = any (tr);
  delete from public.can_tratos where id = any (tr);
  delete from public.can_contactos where id = any (co);
  delete from public.can_companias where localidad_id = L and nombre like 'PRUEBA · %';
  delete from public.proyecto_fases where proyecto_id in (select id from public.proyectos where localidad_id = L and codigo = 'PRUEBA-CRM');
  delete from public.proyectos where localidad_id = L and codigo = 'PRUEBA-CRM';
end $$;
select 'Quedan ' || count(*) || ' prospectos y negociaciones de ejemplo' as resultado from public.can_tratos where localidad_id = 1 and titulo like 'PRUEBA · %';
