-- 608 · Activos fijos · Responsables: empleado a cargo, puesto y departamento tomados de Nóminas.
--   · af_responsables.empleado_id: el empleado que está a cargo de los activos (Nóminas › Empleados).
--   · af_responsables.puesto_id: del catálogo de Puestos. af_responsables.departamento_id: de Unidades organizacionales.
--   · Los textos «puesto», «departamento» y «dpi» se conservan (son los que salen impresos si el catálogo cambia).
--   · Si el texto ya escrito coincide con el catálogo de la empresa, queda enlazado. No borra nada.
-- Requiere los scripts 397, 399 y 410. Se puede ejecutar más de una vez.

alter table public.af_responsables
  add column if not exists empleado_id bigint references public.nom_empleados (id) on delete set null,
  add column if not exists puesto_id bigint references public.nom_puestos (id) on delete set null,
  add column if not exists departamento_id bigint references public.nom_departamentos (id) on delete set null;
comment on column public.af_responsables.empleado_id is 'Empleado que está a cargo de los activos.';
comment on column public.af_responsables.puesto_id is 'Puesto del catálogo de Nóminas.';
comment on column public.af_responsables.departamento_id is 'Unidad organizacional (nom_departamentos).';
create index if not exists af_responsables_empleado on public.af_responsables (empleado_id);

-- El empleado, el puesto y el departamento son de la misma empresa que el responsable.
create or replace function public.af_validar_responsable() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.empleado_id is not null and not exists (select 1 from public.nom_empleados e where e.id = new.empleado_id and e.localidad_id = new.localidad_id) then
    raise exception 'El empleado no es de la empresa del responsable.';
  end if;
  if new.puesto_id is not null and not exists (select 1 from public.nom_puestos p where p.id = new.puesto_id and p.localidad_id = new.localidad_id) then
    raise exception 'El puesto no es de la empresa del responsable.';
  end if;
  if new.departamento_id is not null and not exists (select 1 from public.nom_departamentos d where d.id = new.departamento_id and d.localidad_id = new.localidad_id) then
    raise exception 'El departamento no es de la empresa del responsable.';
  end if;
  return new;
end;
$$;
drop trigger if exists af_responsables_validar on public.af_responsables;
create trigger af_responsables_validar before insert or update of empleado_id, puesto_id, departamento_id, localidad_id on public.af_responsables
  for each row execute function public.af_validar_responsable();

-- Enlaza lo que ya estaba escrito y coincide con un solo registro del catálogo.
update public.af_responsables r set puesto_id = x.id
  from (select localidad_id, upper(trim(nombre)) n, min(id) id from public.nom_puestos group by 1, 2 having count(*) = 1) x
  where r.puesto_id is null and x.localidad_id = r.localidad_id and x.n = upper(trim(r.puesto));
update public.af_responsables r set departamento_id = x.id
  from (select localidad_id, upper(trim(nombre)) n, min(id) id from public.nom_departamentos group by 1, 2 having count(*) = 1) x
  where r.departamento_id is null and x.localidad_id = r.localidad_id and x.n = upper(trim(r.departamento));
update public.af_responsables r set empleado_id = x.id
  from (select localidad_id, regexp_replace(dpi, '[^0-9]', '', 'g') n, min(id) id from public.nom_empleados where dpi is not null group by 1, 2 having count(*) = 1) x
  where r.empleado_id is null and x.localidad_id = r.localidad_id and x.n <> '' and x.n = regexp_replace(r.dpi, '[^0-9]', '', 'g');

notify pgrst, 'reload schema';
select 'Script 608 aplicado: empleado, puesto y departamento de los responsables de activos' as resultado;
