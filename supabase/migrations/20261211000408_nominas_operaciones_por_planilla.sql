-- Nóminas · Parámetros › Tipos de planillas: factor, días mínimos y el detalle «Operaciones por nómina»
-- (descuentos y bonificaciones que se incluyen en el cálculo de cada tipo de planilla, con su porcentaje o valor).
-- Requiere el script 404. Se puede ejecutar más de una vez.

alter table public.nom_tipos_planilla add column if not exists factor numeric(6, 2) not null default 1;
alter table public.nom_tipos_planilla add column if not exists dias_minimo integer not null default 0;
alter table public.nom_tipos_planilla drop constraint if exists nom_tipos_planilla_factor_check;
alter table public.nom_tipos_planilla add constraint nom_tipos_planilla_factor_check check (factor > 0 and factor <= 12);
alter table public.nom_tipos_planilla drop constraint if exists nom_tipos_planilla_dias_minimo_check;
alter table public.nom_tipos_planilla add constraint nom_tipos_planilla_dias_minimo_check check (dias_minimo between 0 and 31);
-- Las quincenales pagan la mitad del salario mensual.
update public.nom_tipos_planilla set factor = 0.5 where frecuencia = 'QUINCENAL' and factor = 1;

create table if not exists public.nom_tipo_planilla_operaciones (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  tipo_planilla_id bigint not null references public.nom_tipos_planilla (id) on delete cascade,
  concepto_id bigint not null references public.nom_conceptos (id),
  porcentaje numeric(7, 3) not null default 0 check (porcentaje >= 0 and porcentaje <= 100),
  valor numeric(14, 2) not null default 0 check (valor >= 0),
  activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (tipo_planilla_id, concepto_id)
);
create index if not exists nom_tipo_planilla_operaciones_tipo on public.nom_tipo_planilla_operaciones (tipo_planilla_id);

do $$
declare t text := 'nom_tipo_planilla_operaciones';
begin
  execute format('drop trigger if exists %I on public.%I', t || '_auditar', t);
  execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
  execute format('alter table public.%I enable row level security', t);
  execute format('drop policy if exists %I on public.%I', t || ': leer', t);
  execute format('create policy %I on public.%I for select to authenticated using (public.usuario_activo())', t || ': leer', t);
  execute format('drop policy if exists %I on public.%I', t || ': crear', t);
  execute format('create policy %I on public.%I for insert to authenticated with check (public.puede_editar_catalogos())', t || ': crear', t);
  execute format('drop policy if exists %I on public.%I', t || ': modificar', t);
  execute format('create policy %I on public.%I for update to authenticated using (public.puede_editar_catalogos()) with check (public.puede_editar_catalogos())', t || ': modificar', t);
  execute format('drop policy if exists %I on public.%I', t || ': quitar', t);
  execute format('create policy %I on public.%I for delete to authenticated using (public.puede_editar_catalogos())', t || ': quitar', t);
  execute format('revoke all on public.%I from anon', t);
  execute format('grant select, insert, update, delete on public.%I to authenticated', t);
end;
$$;

notify pgrst, 'reload schema';
select 'nóminas · operaciones por tipo de planilla aplicadas' as resultado;
