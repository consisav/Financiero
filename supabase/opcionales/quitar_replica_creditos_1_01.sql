-- OPCIONAL · Borra de 1-01 los créditos que se copiaron de 5-01. No toca 5-01 ni lo que no vino en la copia. No se puede deshacer.
--   Si en 1-01 se operaron recibos o solicitudes sobre los créditos copiados, avisa y no borra nada, salvo que cambies también v_todo a true.
do $$
declare v_confirmar text := 'NO';  -- cambia NO por SI para borrar
  v_todo boolean := false;           -- true borra también lo operado en 1-01 después de la copia
begin
  if v_confirmar <> 'SI' then raise notice 'No se borró nada: cambia NO por SI.'; return; end if;
  perform public.cre_replica_quitar((select id from public.localidades where codigo = '1-01'), v_todo);
end $$;
