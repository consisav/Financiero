-- 677 · Nóminas: boletas de pago firmadas por cada empleado.
--   En Procesos › Detalle de salarios se adjunta la boleta firmada (PDF o foto, hasta 10 MB) de cada empleado de la nómina.
--   · Una boleta por empleado y nómina; se puede cambiar o quitar.
--   · Solo en nóminas aprobadas o pagadas: antes de aprobarla los montos todavía pueden cambiar.
--   · No se guarda en la línea de la planilla porque las líneas se reemplazan al recalcular.
--   · Los archivos van al bucket privado «nominas-documentos» (script 603), en la carpeta de su organización.
-- Requiere los scripts 401 y 603. Se puede ejecutar más de una vez.

-- ---------- Parte 1: tabla ----------
create table if not exists public.nom_boletas_firmadas (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  planilla_id bigint not null references public.nom_planillas (id) on delete cascade,
  empleado_id bigint not null references public.nom_empleados (id),
  documento_ruta text not null unique,
  documento_nombre text not null,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  constraint nom_boletas_firmadas_una unique (planilla_id, empleado_id)
);
comment on table public.nom_boletas_firmadas is 'Boleta de pago firmada por el empleado (PDF o foto) de cada nómina aprobada o pagada. Una por empleado y nómina.';
create index if not exists nom_boletas_firmadas_empleado on public.nom_boletas_firmadas (empleado_id);
create index if not exists nom_boletas_firmadas_localidad on public.nom_boletas_firmadas (localidad_id);
create index if not exists nom_boletas_firmadas_organizacion on public.nom_boletas_firmadas (organizacion_id);

-- ---------- Parte 2: revisión de cada boleta ----------
-- La organización y la empresa se toman de la nómina; el empleado debe estar en ella.
create or replace function public.nom_boleta_firmada_revisar() returns trigger
language plpgsql set search_path = '' as $$
declare p record;
begin
  select pl.estado, pl.localidad_id, l.organizacion_id into p
    from public.nom_planillas pl join public.localidades l on l.id = pl.localidad_id where pl.id = new.planilla_id;
  if not found then raise exception 'La nómina de la boleta no existe.'; end if;
  if p.estado not in ('APROBADA', 'PAGADA') then raise exception 'Las boletas firmadas se adjuntan cuando la nómina está aprobada o pagada.'; end if;
  if not exists (select 1 from public.nom_planilla_lineas x where x.planilla_id = new.planilla_id and x.empleado_id = new.empleado_id) then
    raise exception 'El empleado no está en esta nómina.';
  end if;
  new.organizacion_id := p.organizacion_id; new.localidad_id := p.localidad_id;
  if new.documento_ruta not like p.organizacion_id || '/' || p.localidad_id || '/boletas/%' then raise exception 'La ruta del archivo no corresponde a la empresa de la nómina.'; end if;
  return new;
end $$;
revoke all on function public.nom_boleta_firmada_revisar() from public, anon, authenticated;
drop trigger if exists nom_boletas_firmadas_revisar on public.nom_boletas_firmadas;
create trigger nom_boletas_firmadas_revisar before insert or update on public.nom_boletas_firmadas for each row execute function public.nom_boleta_firmada_revisar();
drop trigger if exists nom_boletas_firmadas_auditar on public.nom_boletas_firmadas;
create trigger nom_boletas_firmadas_auditar before insert or update on public.nom_boletas_firmadas for each row execute function public.auditar();

-- ---------- Parte 3: permisos ----------
alter table public.nom_boletas_firmadas enable row level security;
revoke all on public.nom_boletas_firmadas from anon, authenticated;
grant select, insert, update, delete on public.nom_boletas_firmadas to authenticated;
drop policy if exists "nom_boletas_firmadas: leer" on public.nom_boletas_firmadas;
create policy "nom_boletas_firmadas: leer" on public.nom_boletas_firmadas for select to authenticated using ((select public.usuario_activo()));
drop policy if exists "nom_boletas_firmadas: crear" on public.nom_boletas_firmadas;
create policy "nom_boletas_firmadas: crear" on public.nom_boletas_firmadas for insert to authenticated with check ((select public.puede_editar_catalogos()));
drop policy if exists "nom_boletas_firmadas: modificar" on public.nom_boletas_firmadas;
create policy "nom_boletas_firmadas: modificar" on public.nom_boletas_firmadas for update to authenticated using ((select public.puede_editar_catalogos())) with check ((select public.puede_editar_catalogos()));
drop policy if exists "nom_boletas_firmadas: quitar" on public.nom_boletas_firmadas;
create policy "nom_boletas_firmadas: quitar" on public.nom_boletas_firmadas for delete to authenticated using ((select public.puede_editar_catalogos()));
drop policy if exists "nom_boletas_firmadas: solo de la propia organizacion" on public.nom_boletas_firmadas;
create policy "nom_boletas_firmadas: solo de la propia organizacion" on public.nom_boletas_firmadas as restrictive for all to authenticated
  using ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones())))
  with check ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones())));

notify pgrst, 'reload schema';
select 'Script 677 aplicado: boletas de pago firmadas' as resultado;
