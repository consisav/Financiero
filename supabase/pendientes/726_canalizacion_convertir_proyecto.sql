-- 726 · Canalización Clientes: al convertir un prospecto en negociación se conserva su proyecto del Financiero.
-- Se puede repetir. El script 717 ya trae esta misma versión.
begin;
create or replace function public.can_convertir(p_id bigint) returns bigint
language plpgsql security definer set search_path to '' as $$
declare t public.can_tratos; v bigint; g bigint;
begin
  select * into t from public.can_tratos where id = p_id for update;
  if t.id is null or not t.organizacion_id = any (public.can_orgs(true)) then raise exception 'No tienes permiso para convertir este prospecto.' using errcode = '42501'; end if;
  if t.tipo <> 'PROSPECTO' then raise exception 'Solo se convierten prospectos.'; end if;
  select id into v from public.can_tratos where prospecto_id = t.id limit 1; if v is not null then return v; end if;
  if t.estado = 'PERDIDO' then raise exception 'El prospecto está descartado: regrésalo a una etapa abierta antes de convertirlo.'; end if;
  insert into public.can_tratos (localidad_id, tipo, titulo, compania_id, contacto_id, cliente_id, valor, origen, prioridad, responsable_id, cierre_previsto, notas, prospecto_id, proyecto_id)
  values (t.localidad_id, 'NEGOCIO', t.titulo, t.compania_id, t.contacto_id, t.cliente_id, t.valor, t.origen, t.prioridad, t.responsable_id, t.cierre_previsto, t.notas, t.id, t.proyecto_id) returning id into v;
  update public.can_actividades set trato_id = v where trato_id = t.id and hecha_en is null;
  select id into g from public.can_etapas where localidad_id = t.localidad_id and tipo = 'PROSPECTO' and cierre = 'GANADA' and activo order by orden limit 1;
  if g is not null then update public.can_tratos set etapa_id = g where id = t.id; end if;
  return v;
end $$;
revoke all on function public.can_convertir(bigint) from public, anon; grant execute on function public.can_convertir(bigint) to authenticated;
notify pgrst, 'reload schema';
commit;
