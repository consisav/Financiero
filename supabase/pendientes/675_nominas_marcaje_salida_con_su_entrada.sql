-- 675 · Marcaje: una salida solo se marca si está registrada su entrada, y el administrador marca con un botón.
-- Requiere 673 y 674. Se puede volver a ejecutar. Si se repite el 673, hay que repetir este después.
--   · Salida almuerzo y Salida empresa piden la Entrada empresa.
--   · Entrada almuerzo pide la Salida almuerzo.
--   · Salida empresa pide la Entrada almuerzo cuando ya se marcó la Salida almuerzo. El almuerzo sigue siendo opcional.
-- La regla vale igual para el celular, para los botones de la pantalla y para las correcciones.

create or replace function public.nom_marcaje_impide(p_empleado bigint, p_jornada date, p_tipo text, p_en timestamptz) returns text language plpgsql stable security definer set search_path = '' as $$
declare m record; v text[]; v_falta text;
begin
  for m in select tipo, marcado_en from public.nom_marcajes where empleado_id = p_empleado and jornada = p_jornada and estado = 'VÁLIDO' order by marcado_en loop
    v := v || m.tipo;
    if m.tipo = p_tipo then return format('Ya se marcó %s a las %s.', p_tipo, to_char(m.marcado_en at time zone 'America/Guatemala', 'HH24:MI:SS')); end if;
    if (public.nom_marcaje_orden(m.tipo) > public.nom_marcaje_orden(p_tipo) and m.marcado_en <= p_en) or (public.nom_marcaje_orden(m.tipo) < public.nom_marcaje_orden(p_tipo) and m.marcado_en >= p_en) then
      return format('%s no puede quedar %s de %s, marcada a las %s.', p_tipo, case when m.marcado_en <= p_en then 'después' else 'antes' end, m.tipo, to_char(m.marcado_en at time zone 'America/Guatemala', 'HH24:MI:SS')); end if;
  end loop;
  v := coalesce(v, '{}');
  v_falta := case when p_tipo in ('SALIDA ALMUERZO', 'SALIDA EMPRESA') and not 'ENTRADA EMPRESA' = any (v) then 'ENTRADA EMPRESA'
    when p_tipo = 'ENTRADA ALMUERZO' and not 'SALIDA ALMUERZO' = any (v) then 'SALIDA ALMUERZO'
    when p_tipo = 'SALIDA EMPRESA' and 'SALIDA ALMUERZO' = any (v) and not 'ENTRADA ALMUERZO' = any (v) then 'ENTRADA ALMUERZO' end;
  if v_falta is not null then return format('No se puede marcar %s: falta registrar %s.', p_tipo, v_falta); end if;
  return null;
end $$;
revoke all on function public.nom_marcaje_impide(bigint, date, text, timestamptz) from public, anon, authenticated;

-- Marca con la hora del servidor desde la pantalla del administrador. Queda como MANUAL, con su usuario.
create or replace function public.nom_marcaje_ahora(p_empleado bigint, p_jornada date, p_tipo text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare e public.nom_empleados; v_jor date; v_id bigint;
begin
  select * into e from public.nom_empleados where id = p_empleado; perform public.nom_marcaje_permiso(e.organizacion_id);
  if e.estado = 'BAJA' then raise exception 'El empleado está de baja.'; end if;
  select public.nom_jornada(now(), t.hora_inicio, t.hora_fin) into v_jor from (select 1) u left join public.nom_turnos t on t.id = e.turno_id;
  if v_jor is distinct from p_jornada then raise exception 'A esta hora su turno pertenece al día de trabajo %: elige esa fecha para marcar.', to_char(v_jor, 'DD/MM/YYYY'); end if;
  v_id := public.nom_marcaje_manual(p_empleado, v_jor, p_tipo, (now() at time zone 'America/Guatemala')::time, 'MARCADO POR EL ADMINISTRADOR');
  return (select marcado_en from public.nom_marcajes where id = v_id);
end $$;
revoke all on function public.nom_marcaje_ahora(bigint, date, text) from public, anon;
grant execute on function public.nom_marcaje_ahora(bigint, date, text) to authenticated;

notify pgrst, 'reload schema';
select 'Listo: las salidas piden su entrada y el administrador puede marcar con un botón.' as resultado;
