-- 415 · Nóminas: al pagar una planilla de LIQUIDACIÓN los préstamos del empleado quedan cancelados
-- (la liquidación descuenta el saldo completo; antes solo se rebajaba una cuota y el préstamo quedaba con saldo).
-- Las planillas ordinarias siguen rebajando la cuota de cada préstamo.
create or replace function public.nom_cambiar_estado_planilla(p_id bigint, p_accion text, p_motivo text default null) returns void language plpgsql security definer set search_path = '' as $$
declare
  p public.nom_planillas;
  v_quien text := coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA');
  l record; g record;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para operar planillas.'; end if;
  select * into p from public.nom_planillas where id = p_id for update;
  if p.id is null then raise exception 'La planilla no existe.'; end if;
  perform set_config('fin.nomina', 'si', true);
  if upper(p_accion) = 'APROBAR' then
    if p.estado <> 'CALCULADA' then raise exception 'Solo se aprueba una planilla calculada.'; end if;
    if p.empleados = 0 then raise exception 'La planilla no tiene empleados.'; end if;
    if v_quien = p.elaborado_por and not public.es_superadmin() then raise exception 'Segregación de funciones: quien calculó la planilla no puede aprobarla.'; end if;
    update public.nom_planillas set estado = 'APROBADA', aprobado_por = v_quien, aprobado_en = now() where id = p.id;
  elsif upper(p_accion) = 'PAGAR' then
    if p.estado <> 'APROBADA' then raise exception 'Solo se paga una planilla aprobada.'; end if;
    for l in select empleado_id, prestamos from public.nom_planilla_lineas where planilla_id = p.id and prestamos > 0 loop
      if p.tipo = 'LIQUIDACIÓN' then
        -- La liquidación descuenta el saldo completo de los préstamos: al pagarla quedan cancelados.
        update public.nom_prestamos x set saldo = 0, estado = 'PAGADO'
        where x.empleado_id = l.empleado_id and x.estado = 'ACTIVO';
      else
        update public.nom_prestamos x set saldo = greatest(0, x.saldo - least(x.cuota, x.saldo)), estado = case when x.saldo - least(x.cuota, x.saldo) <= 0.004 then 'PAGADO' else 'ACTIVO' end
        where x.empleado_id = l.empleado_id and x.estado = 'ACTIVO';
      end if;
    end loop;
    for g in select (e ->> 'id')::bigint as id, (e ->> 'monto')::numeric as monto
             from public.nom_planilla_lineas, jsonb_array_elements(coalesce(detalle -> 'embargos', '[]'::jsonb)) e where planilla_id = p.id loop
      update public.nom_embargos x set saldo = greatest(0, x.saldo - g.monto), estado = case when x.saldo - g.monto <= 0.004 then 'FINALIZADO' else x.estado end
      where x.id = g.id and x.saldo is not null and x.estado = 'ACTIVO';
    end loop;
    update public.nom_novedades set planilla_id = p.id where localidad_id = p.localidad_id and anio = p.anio and mes = p.mes and planilla_id is null and (quincena = 0 or quincena = p.quincena) and p.tipo = 'ORDINARIA'
      and empleado_id in (select empleado_id from public.nom_planilla_lineas where planilla_id = p.id);
    if p.tipo = 'LIQUIDACIÓN' then
      update public.nom_empleados e set estado = 'BAJA', fecha_baja = coalesce(e.fecha_baja, p.fecha_pago) where e.id in (select empleado_id from public.nom_planilla_lineas where planilla_id = p.id);
    end if;
    update public.nom_planillas set estado = 'PAGADA', pagado_por = v_quien, pagado_en = now() where id = p.id;
  elsif upper(p_accion) = 'ANULAR' then
    if p.estado not in ('CALCULADA', 'APROBADA') then raise exception 'Una planilla pagada no se anula (revierte su partida y registra una planilla de ajuste).'; end if;
    if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribe el motivo de la anulación.'; end if;
    update public.nom_planillas set estado = 'ANULADA', anulado_por = v_quien, motivo_anulacion = trim(p_motivo) where id = p.id;
  else raise exception 'Acción desconocida: %.', p_accion;
  end if;
  perform set_config('fin.nomina', '', true);
end;
$$;
revoke execute on function public.nom_cambiar_estado_planilla(bigint, text, text) from public, anon;
grant execute on function public.nom_cambiar_estado_planilla(bigint, text, text) to authenticated;

-- Liquidaciones ya pagadas: cancela los préstamos que quedaron con saldo de empleados liquidados.
update public.nom_prestamos x set saldo = 0, estado = 'PAGADO'
where x.estado = 'ACTIVO' and exists (
  select 1 from public.nom_planilla_lineas l join public.nom_planillas p on p.id = l.planilla_id
  where p.tipo = 'LIQUIDACIÓN' and p.estado = 'PAGADA' and l.empleado_id = x.empleado_id and l.prestamos > 0
    and p.fecha_pago >= x.fecha);
