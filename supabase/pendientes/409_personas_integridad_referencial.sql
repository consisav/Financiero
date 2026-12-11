-- Datos Personas: integridad referencial.
-- Una persona que ya está ligada a otro registro (empleado, cliente, paciente, factura, cualquier tabla con una
-- llave foránea a personas o una columna persona_id / *_persona_id) no puede cambiar sus datos de identidad
-- (tipo, nombres, apellidos, DPI, NIT, fecha de nacimiento) ni eliminarse. El resto (dirección, teléfonos, correo,
-- datos laborales, crédito…) sí se puede modificar.
--   public.persona_referencias(p_persona) → [{ tabla, columna, cantidad }] para mostrar dónde se usa.
--   Trigger personas_proteger: bloquea en la base de datos el cambio de identidad y el borrado (aunque se intente
--   desde otra pantalla o desde la API).
-- Los clientes ligados por NIT o DPI (sin persona_id) también cuentan.
-- Se puede ejecutar más de una vez.

create or replace function public.persona_referencias(p_persona bigint)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r record;
  n bigint;
  res jsonb := '[]'::jsonb;
  v_nit text; v_dpi text; v_org bigint;
begin
  if p_persona is null then return res; end if;
  -- Llaves foráneas a personas y columnas persona_id / *_persona_id (enteras) de cualquier tabla pública.
  for r in
    select distinct c.relname as tabla, a.attname as columna
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid and c.relkind in ('r', 'p')
    join pg_namespace s on s.oid = c.relnamespace and s.nspname = 'public'
    where a.attnum > 0 and not a.attisdropped and c.relname <> 'personas'
      and a.atttypid in ('bigint'::regtype, 'integer'::regtype)
      and (a.attname = 'persona_id' or a.attname like '%\_persona\_id' escape '\'
        or exists (select 1 from pg_constraint k where k.contype = 'f' and k.conrelid = c.oid
                     and k.confrelid = 'public.personas'::regclass and k.conkey = array[a.attnum]))
  loop
    execute format('select count(*) from public.%I where %I = $1', r.tabla, r.columna) into n using p_persona;
    if n > 0 then res := res || jsonb_build_object('tabla', r.tabla, 'columna', r.columna, 'cantidad', n); end if;
  end loop;
  -- Clientes ligados por documento (NIT o DPI) en la misma organización.
  select upper(regexp_replace(coalesce(nit, ''), '[\s-]', '', 'g')), regexp_replace(coalesce(dpi, ''), '\D', '', 'g'), organizacion_id
    into v_nit, v_dpi, v_org from public.personas where id = p_persona;
  if to_regclass('public.clientes') is not null and (coalesce(v_nit, '') not in ('', 'CF', 'C/F') or coalesce(v_dpi, '') <> '') then
    execute 'select count(*) from public.clientes where organizacion_id = $1 and documento = any($2)'
      into n using v_org, array_remove(array[case when v_nit in ('', 'CF', 'C/F') then null else v_nit end, nullif(v_dpi, '')], null);
    if n > 0 then res := res || jsonb_build_object('tabla', 'clientes', 'columna', 'documento', 'cantidad', n); end if;
  end if;
  return res;
end;
$$;
revoke execute on function public.persona_referencias(bigint) from public, anon;
grant execute on function public.persona_referencias(bigint) to authenticated;

create or replace function public.personas_proteger() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_refs jsonb;
  v_txt text;
begin
  if tg_op = 'UPDATE' and (new.tipo_id, new.nombres, new.apellidos, new.dpi, new.nit, new.fecha_nacimiento)
       is not distinct from (old.tipo_id, old.nombres, old.apellidos, old.dpi, old.nit, old.fecha_nacimiento) then
    return new;
  end if;
  v_refs := public.persona_referencias(old.id);
  if jsonb_array_length(v_refs) = 0 then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  select string_agg(format('%s (%s)', x->>'tabla', x->>'cantidad'), ', ') into v_txt from jsonb_array_elements(v_refs) x;
  if tg_op = 'DELETE' then
    raise exception 'PERSONA_REFERENCIADA: la persona % está ligada a %; no se puede eliminar.', old.codigo, v_txt;
  end if;
  raise exception 'PERSONA_REFERENCIADA: la persona % está ligada a %; no se pueden cambiar tipo, nombres, apellidos, DPI, NIT ni fecha de nacimiento.', old.codigo, v_txt;
end;
$$;
revoke execute on function public.personas_proteger() from public, anon;

drop trigger if exists personas_proteger on public.personas;
create trigger personas_proteger before update or delete on public.personas
  for each row execute function public.personas_proteger();

notify pgrst, 'reload schema';
select 'personas · integridad referencial aplicada' as resultado;
