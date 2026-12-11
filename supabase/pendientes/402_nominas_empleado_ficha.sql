-- Nóminas · ficha del empleado con el diseño del sistema anterior (Empleados):
--   el empleado se liga a la ficha general de Datos Personas (persona_id), con tipo de empleado, turno, reloj, locker,
--   inicio y fin del puesto, días de vacaciones, IGSS suspendido, IRTRA y tipo de sangre;
--   y las pestañas de la ficha: descuentos y bonificaciones fijas por empleado (nom_empleado_conceptos) y
--   responsabilidades y récords (nom_empleado_registros).
-- Requiere los scripts 155 (Nóminas), 182 (Datos Personas) y 400 (Nóminas · ampliación). Se puede ejecutar más de una vez.

-- ============ Catálogos por empresa ============
create table if not exists public.nom_tipos_empleado (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  codigo integer not null, nombre text not null, activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, codigo)
);
create table if not exists public.nom_turnos (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  codigo integer not null, nombre text not null, hora_inicio time, hora_fin time, activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, codigo)
);

-- ============ Ficha del empleado ============
alter table public.nom_empleados add column if not exists persona_id bigint references public.personas (id) on delete set null;
alter table public.nom_empleados add column if not exists tipo_empleado_id bigint references public.nom_tipos_empleado (id) on delete set null;
alter table public.nom_empleados add column if not exists turno_id bigint references public.nom_turnos (id) on delete set null;
alter table public.nom_empleados add column if not exists marca_reloj boolean not null default false;
alter table public.nom_empleados add column if not exists paga_extras boolean not null default false;
alter table public.nom_empleados add column if not exists clave_reloj text;
alter table public.nom_empleados add column if not exists locker text;
alter table public.nom_empleados add column if not exists inicio_puesto date;
alter table public.nom_empleados add column if not exists fin_puesto date;
alter table public.nom_empleados add column if not exists empleado_anterior text;
alter table public.nom_empleados add column if not exists dias_vacaciones integer not null default 15;
alter table public.nom_empleados add column if not exists suspendido_igss boolean not null default false;
alter table public.nom_empleados add column if not exists paga_irtra boolean not null default false;
alter table public.nom_empleados add column if not exists tipo_sangre text;
create index if not exists nom_empleados_persona on public.nom_empleados (persona_id);
-- Una persona es un solo empleado por empresa.
create unique index if not exists nom_empleados_persona_unica on public.nom_empleados (localidad_id, persona_id) where persona_id is not null;

-- Descuentos y bonificaciones fijas del empleado: se aplican en cada planilla ordinaria mientras no estén suspendidos.
--   valor: monto mensual (la quincena toma la mitad); porcentaje: % del salario del período.
create table if not exists public.nom_empleado_conceptos (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  empleado_id bigint not null references public.nom_empleados (id) on delete cascade,
  concepto_id bigint not null references public.nom_conceptos (id),
  porcentaje numeric(7, 3) not null default 0 check (porcentaje >= 0 and porcentaje <= 100),
  valor numeric(14, 2) not null default 0 check (valor >= 0),
  parte_salario boolean not null default false,
  suspender boolean not null default false,
  observaciones text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (empleado_id, concepto_id)
);
create index if not exists nom_empleado_conceptos_loc on public.nom_empleado_conceptos (localidad_id);

-- Responsabilidades (equipo, herramientas, fondos a cargo) y récords (llamadas de atención, reconocimientos, capacitaciones).
create table if not exists public.nom_empleado_registros (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  empleado_id bigint not null references public.nom_empleados (id) on delete cascade,
  tipo text not null check (tipo in ('RESPONSABILIDAD', 'RECORD')),
  fecha date not null default current_date,
  clase text, descripcion text not null, valor numeric(14, 2) not null default 0, documento text,
  devuelto boolean not null default false,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);
create index if not exists nom_empleado_registros_emp on public.nom_empleado_registros (empleado_id, tipo);

-- ============ Catálogos iniciales ============
create or replace function public.nom_asegurar_catalogos_3(p_localidad bigint) returns void
language plpgsql security definer set search_path = public as $$
declare v_org bigint;
begin
  if not public.puede_editar_catalogos() then return; end if;
  select organizacion_id into v_org from public.localidades where id = p_localidad;
  if v_org is null then return; end if;
  insert into public.nom_tipos_empleado (organizacion_id, localidad_id, codigo, nombre)
  select v_org, p_localidad, x.c, x.n from (values (1, 'GERENTE GENERAL'), (2, 'ADMINISTRATIVO'), (3, 'OPERATIVO'), (4, 'VENTAS'), (5, 'TEMPORAL')) as x(c, n)
  on conflict (localidad_id, codigo) do nothing;
  insert into public.nom_turnos (organizacion_id, localidad_id, codigo, nombre, hora_inicio, hora_fin)
  select v_org, p_localidad, x.c, x.n, x.i::time, x.f::time from (values (1, 'MATUTINO', '07:00', '15:00'), (2, 'VESPERTINO', '14:00', '22:00'), (3, 'NOCTURNO', '22:00', '06:00'), (4, 'ADMINISTRATIVO', '08:00', '17:00')) as x(c, n, i, f)
  on conflict (localidad_id, codigo) do nothing;
end;
$$;

-- ============ Auditoría y permisos ============
do $$
declare t text;
begin
  foreach t in array array['nom_tipos_empleado', 'nom_turnos', 'nom_empleado_conceptos', 'nom_empleado_registros'] loop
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
  end loop;
end;
$$;
revoke execute on function public.nom_asegurar_catalogos_3(bigint) from public, anon;
grant execute on function public.nom_asegurar_catalogos_3(bigint) to authenticated;

notify pgrst, 'reload schema';
select 'nóminas · ficha del empleado aplicada' as resultado;
