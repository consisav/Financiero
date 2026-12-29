-- 721 · Canalización Clientes: un administrador reparte las extensiones de la central, aunque la persona no haya conectado su teléfono.
-- Requiere el 720. Se puede repetir.
create or replace function public.can_tel_asignar(p_loc bigint, p jsonb) returns integer
language plpgsql security definer set search_path to '' as $$
declare v integer := 0; n integer; x record;
begin
  perform public.can_tel_permiso(p_loc); if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede asignar las extensiones.' using errcode = '42501'; end if;
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) > 500 then raise exception 'La lista de extensiones no es válida.'; end if;
  perform pg_advisory_xact_lock(hashtext('can_tel_ext'), p_loc::integer);
  if exists (select 1 from jsonb_to_recordset(p) as d(perfil uuid, numero integer) where d.numero is not null and d.numero not between 100 and 9999) then raise exception 'Cada extensión debe estar entre 100 y 9999.'; end if;
  if exists (select 1 from jsonb_to_recordset(p) as d(perfil uuid, numero integer) group by d.perfil having count(*) > 1) then raise exception 'Hay una persona repetida.'; end if;
  if exists (select 1 from jsonb_to_recordset(p) as d(perfil uuid, numero integer) where d.numero is not null
      and not exists (select 1 from jsonb_array_elements(public.can_responsables(p_loc)) r where (r ->> 'id')::uuid = d.perfil) and not exists (select 1 from public.can_tel_extensiones e where e.localidad_id = p_loc and e.perfil_id = d.perfil)) then raise exception 'Una de las personas no tiene acceso a esta empresa.'; end if;
  -- Se revisa cómo quedaría la lista completa: así dos personas pueden intercambiar su número.
  if exists (select 1 from (select d.numero from jsonb_to_recordset(p) as d(perfil uuid, numero integer) where d.numero is not null
      union all select e.numero::integer from public.can_tel_extensiones e where e.localidad_id = p_loc and not exists (select 1 from jsonb_to_recordset(p) as d(perfil uuid, numero integer) where d.perfil = e.perfil_id)) t group by t.numero having count(*) > 1) then raise exception 'Hay dos personas con la misma extensión.'; end if;
  for x in select d.perfil, d.numero, e.id, e.numero antes from jsonb_to_recordset(p) as d(perfil uuid, numero integer) left join public.can_tel_extensiones e on e.localidad_id = p_loc and e.perfil_id = d.perfil where d.numero is distinct from e.numero::integer loop
    if x.id is not null and public.can_tel_ocupada(p_loc, x.perfil) then raise exception '% está en una llamada. Espera a que termine.', public.can_tel_nombre(x.perfil); end if;
    v := v + 1;
    if x.id is not null and x.numero is null then delete from public.can_tel_extensiones where id = x.id;
    elsif x.id is not null then
      -- Número libre provisional, para no chocar mientras se cambian los demás.
      select max(g) into n from generate_series(100, 9999) g where not exists (select 1 from public.can_tel_extensiones e where e.localidad_id = p_loc and e.numero = g) and not exists (select 1 from jsonb_to_recordset(p) as d(perfil uuid, numero integer) where d.numero = g);
      update public.can_tel_extensiones set numero = n where id = x.id;
    end if;
  end loop;
  insert into public.can_tel_extensiones (localidad_id, perfil_id, numero) select p_loc, d.perfil, d.numero from jsonb_to_recordset(p) as d(perfil uuid, numero integer) where d.numero is not null
    on conflict (localidad_id, perfil_id) do update set numero = excluded.numero where public.can_tel_extensiones.numero <> excluded.numero;
  return v;
end $$;
revoke all on function public.can_tel_asignar(bigint, jsonb) from public, anon; grant execute on function public.can_tel_asignar(bigint, jsonb) to authenticated;

notify pgrst, 'reload schema';
select 'Script 721 aplicado: asignar extensiones de la central' as resultado;
