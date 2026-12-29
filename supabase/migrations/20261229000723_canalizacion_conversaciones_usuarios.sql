-- =============================================================================
-- 723 · Canalización Clientes: conversaciones con los usuarios de la aplicación
--   «Registrar conversación» también acepta a un usuario del equipo, no solo a un
--   contacto. Estas conversaciones no cuentan como mensajes a clientes.
-- Se puede repetir: no borra datos. Requiere el 717 y el 719.
-- =============================================================================

-- ===== Parte 1 · Con quién es la conversación =====
alter table public.can_conversaciones add column if not exists perfil_id uuid references public.perfiles(id);
alter table public.can_conversaciones alter column contacto_id drop not null;
alter table public.can_conversaciones drop constraint if exists can_conversaciones_persona_check;
alter table public.can_conversaciones add constraint can_conversaciones_persona_check check (num_nonnulls(contacto_id, perfil_id) = 1 and (perfil_id is null or (trato_id is null and chat_id is null)));
create index if not exists can_conversaciones_perfil_id on public.can_conversaciones (perfil_id) where perfil_id is not null;

-- ===== Parte 2 · El usuario debe pertenecer a la empresa =====
create or replace function public.can_conversacion_usuario() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if (select auth.uid()) is null or (tg_op = 'UPDATE' and new.perfil_id is not distinct from old.perfil_id) then return new; end if;
  if new.perfil_id is not null and not exists (select 1 from jsonb_array_elements(public.can_responsables(new.localidad_id)) x where (x ->> 'id')::uuid = new.perfil_id) then raise exception 'El usuario no es de esta empresa.'; end if;
  return new;
end $$;
revoke all on function public.can_conversacion_usuario() from public, anon, authenticated;
drop trigger if exists b_usuario on public.can_conversaciones;
create trigger b_usuario before insert or update on public.can_conversaciones for each row execute function public.can_conversacion_usuario();

-- ===== Parte 3 · Desempeño: solo mensajes a clientes =====
create or replace function public.can_desempeno(p_loc bigint, p_desde date, p_hasta date) returns jsonb
language sql stable security definer set search_path to '' as $$
  with l as (select id, organizacion_id from public.localidades where id = p_loc and organizacion_id = any (public.can_orgs(false))), r as (select p_desde::timestamp at time zone 'America/Guatemala' a, (p_hasta + 1)::timestamp at time zone 'America/Guatemala' b),
  p as (select p.id, coalesce(nullif(btrim(p.nombre), ''), p.usuario) nombre from public.perfiles p, l where p.id in (select responsable_id from public.can_tratos where localidad_id = l.id union select responsable_id from public.can_actividades where localidad_id = l.id union select perfil_id from public.can_equipo where localidad_id = l.id union select creado_por from public.can_conversaciones where localidad_id = l.id))
  select coalesce(jsonb_agg(z order by z.ganado desc, z.nombre), '[]') from (select p.nombre, coalesce((select meta from public.can_equipo where localidad_id = p_loc and perfil_id = p.id), 0) meta,
    (select count(*) from public.can_actividades a, r where a.localidad_id = p_loc and a.responsable_id = p.id and a.hecha_en >= r.a and a.hecha_en < r.b) hechas, (select count(*) from public.can_actividades a where a.localidad_id = p_loc and a.responsable_id = p.id and a.hecha_en is null and a.vence < now()) vencidas,
    (select count(*) from public.can_conversaciones c, r where c.localidad_id = p_loc and c.creado_por = p.id and c.contacto_id is not null and c.direccion = 'SALIENTE' and c.creado_en >= r.a and c.creado_en < r.b) mensajes, (select count(*) from public.can_tratos t, r where t.localidad_id = p_loc and t.tipo = 'PROSPECTO' and t.responsable_id = p.id and t.creado_en >= r.a and t.creado_en < r.b) prospectos,
    (select count(*) from public.can_tratos t, r where t.localidad_id = p_loc and t.tipo = 'NEGOCIO' and t.estado = 'GANADO' and t.responsable_id = p.id and t.cerrado_en >= r.a and t.cerrado_en < r.b) ganadas, (select coalesce(sum(valor), 0) from public.can_tratos t, r where t.localidad_id = p_loc and t.tipo = 'NEGOCIO' and t.estado = 'GANADO' and t.responsable_id = p.id and t.cerrado_en >= r.a and t.cerrado_en < r.b) ganado from p) z;
$$;
revoke all on function public.can_desempeno(bigint, date, date) from public, anon; grant execute on function public.can_desempeno(bigint, date, date) to authenticated;

notify pgrst, 'reload schema';
select 'Script 723 aplicado: conversaciones con usuarios de Canalización Clientes' as resultado;
