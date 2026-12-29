-- 701 · Reporte de boletas de pago: permiso que faltaba.
--   El reporte lee banco_boleta_aplicaciones con los permisos del usuario, y esa función usa banco_boleta_aplica (un cálculo que
--   no lee ninguna tabla), que no estaba permitida: el reporte daba «permission denied for function banco_boleta_aplica».
--   Se puede repetir: solo asigna el permiso.
revoke all on function public.banco_boleta_aplica(numeric, numeric, numeric) from public, anon;
grant execute on function public.banco_boleta_aplica(numeric, numeric, numeric) to authenticated;
notify pgrst, 'reload schema';
select 'Script 701 aplicado: el reporte de boletas se lee sin error de permisos' as resultado;
