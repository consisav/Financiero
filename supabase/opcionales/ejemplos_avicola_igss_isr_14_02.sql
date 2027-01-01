-- Pago del IGSS y del ISR retenido de octubre y noviembre de 2026 de la nómina avícola de ejemplo, empresa 14-02 (datos ficticios).
-- Los valores salen de las pólizas de sus nóminas. Cada pago deja su nota de débito en la cuenta PRUEBA-AVICOLA y su póliza.
-- Antes: ejemplos_avicola_nomina_completa_14_02.sql. Se puede repetir: si ya está, no hace nada. Se retira con quitar_ejemplos_avicola_14_02.sql.
do $$
declare b public.cuentas_bancarias; v_ban bigint; x record; v_m bigint; v_pa bigint;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', coalesce(auth.uid(), (select id from public.perfiles where activo and es_global and rol_id = 'superadministrador' order by creado_en limit 1)), 'role', 'authenticated')::text, true);
  select * into b from public.cuentas_bancarias where localidad_id = 883 and numero = 'PRUEBA-AVICOLA';
  if b.id is null then raise exception 'Ejecuta antes ejemplos_avicola_nomina_completa_14_02.sql.'; end if;
  select l.cuenta_id into v_ban from public.nom_planillas n join public.movimientos_bancarios m on m.id = n.pago_movimiento_id join public.partida_lineas l on l.partida_id = m.partida_id where m.cuenta_bancaria_id = b.id and l.haber > 0 limit 1;
  if v_ban is null then raise exception 'La cuenta bancaria no tiene cuenta contable.'; end if;
  for x in
    select v.*, q.total, q.lineas from (values (10, 'IGSS', '2026-11-18'::date, 'INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL'), (10, 'ISR', '2026-11-13', 'SUPERINTENDENCIA DE ADMINISTRACIÓN TRIBUTARIA'), (11, 'IGSS', '2026-12-18', 'INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL'), (11, 'ISR', '2026-12-14', 'SUPERINTENDENCIA DE ADMINISTRACIÓN TRIBUTARIA')) v (mes, que, f, a)
    cross join lateral (select sum(z.s) total, jsonb_agg(jsonb_build_object('cuenta', z.id, 'concepto', z.concepto, 'debe', z.s, 'haber', 0)) lineas from (
      select l.cuenta_id id, l.concepto, sum(l.haber) s from public.nom_planillas n join public.partida_lineas l on l.partida_id = n.partida_id
      where n.localidad_id = 883 and n.anio = 2026 and n.mes = v.mes and n.tipo = 'ORDINARIA' and n.estado = 'PAGADA' and l.haber > 0
        and l.concepto = any (case v.que when 'IGSS' then array['IGSS LABORAL POR PAGAR', 'CUOTA PATRONAL POR PAGAR'] else array['ISR ASALARIADOS POR PAGAR'] end)
        and exists (select 1 from public.nom_planilla_lineas y join public.nom_empleados e on e.id = y.empleado_id where y.planilla_id = n.id and e.localidad_id = 883 and e.codigo between 211 and 221 and e.nombres like 'PRUEBA · %')
      group by 1, 2) z) q
  loop
    continue when coalesce(x.total, 0) <= 0 or exists (select 1 from public.movimientos_bancarios where cuenta_bancaria_id = b.id and numero_documento = format('PRUEBA-AVI-%s-%s', x.que, x.mes));
    v_m := public.lot_movimiento_int(883, b.id, 'NOTA_DEBITO', format('PRUEBA-AVI-%s-%s', x.que, x.mes), x.f, x.total, format('PRUEBA · PAGO DE %s DE NÓMINA · %s/2026', x.que, x.mes), null, x.a);
    perform set_config('fin.partida', 'si', true); perform set_config('fin.fecha_partida', ((x.f + time '12:00') at time zone 'America/Guatemala')::text, true);
    insert into public.partidas (organizacion_id, localidad_id, anio, mes, tipo_partida_id, descripcion, moneda_id, tipo_cambio, fecha, justificacion)
    values (b.organizacion_id, 883, 2026, extract(month from x.f)::integer, (select id from public.tipos_partida where siglas = 'PE'), format('PRUEBA · PAGO DE %s DE NÓMINA · %s/2026', x.que, x.mes), (select id from public.monedas where iso = 'GTQ' limit 1), 1, (x.f + time '12:00') at time zone 'America/Guatemala', 'Ejemplo de nómina avícola · movimiento ' || v_m) returning id into v_pa;
    perform set_config('fin.fecha_partida', '', true);
    insert into public.partida_lineas (partida_id, linea, cuenta_id, concepto, debe, haber)
    select v_pa, row_number() over (order by z.o, z.c), z.i, z.c, z.d, z.h from (select 1 o, (q->>'cuenta')::bigint i, q->>'concepto' c, (q->>'debe')::numeric d, 0::numeric h from jsonb_array_elements(x.lineas) q union all select 2, v_ban, format('PAGO DE %s', x.que), 0, x.total) z;
    perform set_config('fin.partida', 'si', true); update public.partidas set aprobada = true, aprobada_por = 'EJEMPLO', aprobada_en = now() where id = v_pa; perform set_config('fin.partida', '', true);
    perform set_config('fin.banco', 'si', true); update public.movimientos_bancarios set partida_id = v_pa where id = v_m; perform set_config('fin.banco', '', true);
  end loop;
end $$;
select m.fecha, m.numero_documento, m.valor, p.mes || '-' || p.numero poliza, (select sum(debe) - sum(haber) from public.partida_lineas where partida_id = p.id) diferencia
from public.movimientos_bancarios m join public.partidas p on p.id = m.partida_id where m.localidad_id = 883 and m.numero_documento ~ '^PRUEBA-AVI-(IGSS|ISR)-' order by m.fecha;
