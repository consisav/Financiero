-- Diez cierres de ejemplo de la granja en la empresa 14-02 (datos ficticios): nueve días y una semana, hasta hace seis días. Se puede repetir: si ya están, no hace nada.
-- Antes: script 753 y ejemplos_avicola_14_02.sql. No generan pólizas. Se retiran con quitar_ejemplos_avicola_14_02.sql.
do $$
declare o constant bigint := 883; h date := public.avi_hoy(); i integer; t jsonb; a date; b date;
begin
  if to_regprocedure('public.avi_cierre_guardar(bigint,jsonb)') is null then raise exception 'Aplica primero el script 753.'; end if;
  if not exists (select 1 from public.avi_lotes where localidad_id = o and es_ejemplo) then raise exception 'Carga primero ejemplos_avicola_14_02.sql.'; end if;
  if exists (select 1 from public.avi_cierres where localidad_id = o and es_ejemplo) then raise notice 'Los cierres de ejemplo ya estaban cargados.'; return; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true);
  perform set_config('avi.ejemplo', 'si', true);
  -- Variedad de formas de cobro y de pago en los ejemplos.
  update public.avi_ventas set medio = (array['EFECTIVO', 'TRANSFERENCIA', 'DEPÓSITO', 'CHEQUE', 'TARJETA DE CRÉDITO', 'TARJETA DE DÉBITO', 'PAGO EN LÍNEA', 'EFECTIVO'])[1 + id % 8], referencia = case when id % 8 not in (0, 7) then 'EJ-' || (5000 + id) end where localidad_id = o and es_ejemplo and forma = 'CONTADO' and cuenta_bancaria_id is null;
  update public.avi_pagos set medio = (array['TRANSFERENCIA', 'EFECTIVO', 'CHEQUE', 'DEPÓSITO', 'EFECTIVO'])[1 + id % 5], referencia = case when id % 5 not in (1, 4) then 'EJ-' || (7000 + id) end where localidad_id = o and es_ejemplo and cuenta_bancaria_id is null;
  update public.avi_documentos set medio = (array['EFECTIVO', 'TRANSFERENCIA', 'CHEQUE'])[1 + id % 3], referencia = case when id % 3 <> 0 then 'EJ-' || (8000 + id) end where localidad_id = o and es_ejemplo and forma = 'CONTADO' and cuenta_bancaria_id is null;
  for i in 0..9 loop
    if i = 0 then a := h - 21; b := h - 15; else a := h - 15 + i; b := a; end if; t := public.avi_cierre_totales_int(o, a, b);
    perform public.avi_cierre_guardar(o, jsonb_build_object('desde', a, 'hasta', b, 'efectivo_contado', (t->>'efectivo')::numeric - case i when 4 then 25 when 7 then -10.5 else 0 end, 'contabilizar', false, 'observaciones', case i when 0 then 'EJEMPLO · CIERRE DE LA SEMANA' when 4 then 'EJEMPLO · FALTARON Q25.00 EN CAJA' when 7 then 'EJEMPLO · SOBRARON Q10.50 EN CAJA' else 'EJEMPLO · CIERRE DEL DÍA' end));
  end loop;
  perform set_config('avi.ejemplo', '', true);
end $$;
select numero, desde, hasta, ventas, gastos, resultado, cobrado, efectivo_esperado, efectivo_contado from public.avi_cierres where localidad_id = 883 order by numero;
