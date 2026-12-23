-- 581 · Contabilidad › Objetos contables › Transacciones: sucursal a la que aplica la transacción.
-- sucursal_id es una empresa (localidad) de la misma organización que la transacción. Vacía = la misma empresa de la
-- transacción. Se puede ejecutar más de una vez.

alter table public.transacciones_contables add column if not exists sucursal_id bigint references public.localidades(id) on delete set null;
comment on column public.transacciones_contables.sucursal_id is 'Sucursal (empresa de la misma organización) a la que aplica la transacción; vacía = la misma empresa (script 581).';
create index if not exists transacciones_contables_sucursal on public.transacciones_contables (sucursal_id) where sucursal_id is not null;

create or replace function public.validar_sucursal_transaccion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.sucursal_id is not null and not exists (
       select 1 from public.localidades s join public.localidades t on t.organizacion_id = s.organizacion_id
       where s.id = new.sucursal_id and t.id = new.localidad_id) then
    raise exception 'La sucursal debe ser una empresa de la misma organización.';
  end if;
  return new;
end;
$$;
drop trigger if exists transacciones_contables_sucursal on public.transacciones_contables;
create trigger transacciones_contables_sucursal before insert or update of sucursal_id, localidad_id on public.transacciones_contables
  for each row execute function public.validar_sucursal_transaccion();

notify pgrst, 'reload schema';
select 'Sucursal de las transacciones (581) aplicada' as resultado;
