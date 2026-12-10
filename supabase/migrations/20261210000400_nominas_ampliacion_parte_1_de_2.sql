-- Nóminas · ampliación (parte 1 de 2): catálogos nuevos (jornadas, bancos para el pago, motivos de baja y ausencia),
-- mantenimientos legales (tabla de ISR de asalariados, salarios mínimos, días de asueto, cuotas IGSS/INTECAP/IRTRA),
-- datos adicionales del empleado (Informe del Empleador) y cuentas de la provisión de prestaciones.
-- Requiere el script 155 (Nóminas). Se puede ejecutar más de una vez.

-- ============ Catálogos por empresa ============
create table if not exists public.nom_jornadas (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  codigo text not null, nombre text not null,
  horas_dia numeric(4, 2) not null check (horas_dia > 0 and horas_dia <= 12),
  horas_semana numeric(5, 2) not null check (horas_semana > 0 and horas_semana <= 72),
  hora_entrada time, hora_salida time, descripcion text, activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, codigo)
);
create table if not exists public.nom_bancos_pago (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  codigo integer not null, banco text not null, cuenta_empresa text, tipo_cuenta text not null default 'MONETARIA' check (tipo_cuenta in ('MONETARIA', 'AHORRO')),
  formato text not null default 'EXCEL' check (formato in ('EXCEL', 'CSV', 'TXT')), separador text not null default ',', encabezado boolean not null default true,
  observaciones text, activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, codigo)
);
create table if not exists public.nom_motivos (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  tipo text not null check (tipo in ('BAJA', 'AUSENCIA')), codigo text not null, nombre text not null,
  indemniza boolean not null default false, con_goce boolean not null default false, base_legal text, activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, codigo)
);

-- ============ Mantenimientos legales (comunes a todas las empresas) ============
create table if not exists public.nom_isr_tablas (
  id bigint generated always as identity primary key,
  anio integer not null unique check (anio between 2000 and 2999),
  deduccion_personal numeric(14, 2) not null default 48000, limite_tramo numeric(14, 2) not null default 300000,
  tasa_1 numeric(5, 2) not null default 5, tasa_2 numeric(5, 2) not null default 7,
  base_legal text default 'Decreto 10-2012, arts. 72 y 73', activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);
create table if not exists public.nom_salarios_minimos (
  id bigint generated always as identity primary key,
  anio integer not null check (anio between 2000 and 2999),
  actividad text not null check (actividad in ('NO AGRÍCOLA', 'AGRÍCOLA', 'EXPORTADORA Y DE MAQUILA')),
  circunscripcion text not null default 'CIRCUNSCRIPCIÓN 1',
  salario_diario numeric(12, 2) not null default 0, salario_mensual numeric(12, 2) not null default 0, bonificacion numeric(12, 2) not null default 250,
  acuerdo text, activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (anio, actividad, circunscripcion)
);
create table if not exists public.nom_asuetos (
  id bigint generated always as identity primary key,
  localidad_id bigint references public.localidades (id),
  fecha date not null, nombre text not null,
  tipo text not null default 'NACIONAL' check (tipo in ('NACIONAL', 'LOCAL', 'EMPRESA')),
  medio_dia boolean not null default false, activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);
create unique index if not exists nom_asuetos_unico on public.nom_asuetos (coalesce(localidad_id, 0), fecha);
create table if not exists public.nom_cuotas_igss (
  id bigint generated always as identity primary key,
  vigente_desde date not null, tipo_patrono text not null default 'GENERAL',
  laboral numeric(6, 3) not null default 4.83, igss_patronal numeric(6, 3) not null default 10.67,
  intecap numeric(6, 3) not null default 1, irtra numeric(6, 3) not null default 1,
  base_legal text, activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (vigente_desde, tipo_patrono)
);

insert into public.nom_isr_tablas (anio, deduccion_personal, limite_tramo, tasa_1, tasa_2)
select y, 48000, 300000, 5, 7 from generate_series(2024, 2027) y on conflict (anio) do nothing;
insert into public.nom_cuotas_igss (vigente_desde, tipo_patrono, laboral, igss_patronal, intecap, irtra, base_legal)
values ('2000-01-01', 'GENERAL', 4.83, 10.67, 1, 1, 'Acuerdos de Junta Directiva del IGSS 1123 y 1124; INTECAP Decreto 17-72; IRTRA Decreto 1528')
on conflict (vigente_desde, tipo_patrono) do nothing;

-- ============ Empleado: datos del Informe del Empleador ============
alter table public.nom_empleados add column if not exists direccion text;
alter table public.nom_empleados add column if not exists nacionalidad text default 'GUATEMALTECA';
alter table public.nom_empleados add column if not exists estado_civil text;
alter table public.nom_empleados add column if not exists hijos integer default 0;
alter table public.nom_empleados add column if not exists escolaridad text;
alter table public.nom_empleados add column if not exists profesion text;
alter table public.nom_empleados add column if not exists pueblo text;
alter table public.nom_empleados add column if not exists idioma text;
alter table public.nom_empleados add column if not exists discapacidad boolean default false;
alter table public.nom_empleados add column if not exists irtra_carne text;
alter table public.nom_empleados add column if not exists licencia text;
alter table public.nom_empleados add column if not exists contacto_emergencia text;
alter table public.nom_empleados add column if not exists telefono_emergencia text;
alter table public.nom_empleados add column if not exists tipo_cuenta text default 'MONETARIA';
-- Jornadas propias de la empresa (además de diurna, mixta y nocturna).
alter table public.nom_empleados drop constraint if exists nom_empleados_jornada_check;

-- ============ Parámetros: provisión de prestaciones ============
alter table public.nom_parametros add column if not exists prov_pct_indemnizacion numeric(6, 3) not null default 9.72;
alter table public.nom_parametros add column if not exists prov_pct_aguinaldo numeric(6, 3) not null default 8.33;
alter table public.nom_parametros add column if not exists prov_pct_bono14 numeric(6, 3) not null default 8.33;
alter table public.nom_parametros add column if not exists prov_pct_vacaciones numeric(6, 3) not null default 4.17;
alter table public.nom_parametros add column if not exists cta_gasto_indemnizacion text;
alter table public.nom_parametros add column if not exists cta_gasto_aguinaldo text;
alter table public.nom_parametros add column if not exists cta_gasto_bono14 text;
alter table public.nom_parametros add column if not exists cta_gasto_vacaciones text;
alter table public.nom_parametros add column if not exists cta_prov_indemnizacion text;
alter table public.nom_parametros add column if not exists cta_prov_aguinaldo text;
alter table public.nom_parametros add column if not exists cta_prov_bono14 text;
alter table public.nom_parametros add column if not exists cta_prov_vacaciones text;

-- ============ Novedades: horas en asueto (pago doble) y ajuste anual de ISR ============
alter table public.nom_novedades drop constraint if exists nom_novedades_clase_check;
alter table public.nom_novedades add constraint nom_novedades_clase_check
  check (clase in ('HORAS EXTRA', 'HORAS ASUETO', 'AUSENCIA', 'SUSPENSIÓN IGSS', 'INGRESO', 'DESCUENTO', 'AJUSTE ISR'));

-- ============ Catálogos por omisión de una empresa ============
create or replace function public.nom_asegurar_catalogos_2(p_localidad bigint) returns void
language plpgsql security invoker set search_path = '' as $$
declare v_org bigint;
begin
  select organizacion_id into v_org from public.localidades where id = p_localidad;
  if v_org is null then raise exception 'La empresa no existe.'; end if;
  insert into public.nom_jornadas (organizacion_id, localidad_id, codigo, nombre, horas_dia, horas_semana, descripcion)
  select v_org, p_localidad, x.c, x.n, x.d, x.s, x.t from (values
    ('DIURNA', 'JORNADA DIURNA', 8::numeric, 48::numeric, 'Entre 6:00 y 18:00 (Código de Trabajo art. 116)'),
    ('MIXTA', 'JORNADA MIXTA', 7, 42, 'Parte diurna y parte nocturna (art. 117)'),
    ('NOCTURNA', 'JORNADA NOCTURNA', 6, 36, 'Entre 18:00 y 6:00 (art. 116)')) as x(c, n, d, s, t)
  on conflict (localidad_id, codigo) do nothing;
  insert into public.nom_motivos (organizacion_id, localidad_id, tipo, codigo, nombre, indemniza, con_goce, base_legal)
  select v_org, p_localidad, x.t, x.c, x.n, x.i, x.g, x.b from (values
    ('BAJA', 'REN', 'RENUNCIA', false, false, 'Código de Trabajo art. 83'),
    ('BAJA', 'DIN', 'DESPIDO INJUSTIFICADO', true, false, 'Código de Trabajo arts. 78 y 82'),
    ('BAJA', 'DJU', 'DESPIDO JUSTIFICADO', false, false, 'Código de Trabajo art. 77'),
    ('BAJA', 'FCO', 'FIN DE CONTRATO', false, false, 'Código de Trabajo art. 86'),
    ('BAJA', 'MAC', 'MUTUO ACUERDO', false, false, 'Código de Trabajo art. 86'),
    ('BAJA', 'FAL', 'FALLECIMIENTO', false, false, 'Código de Trabajo art. 85'),
    ('AUSENCIA', 'PCG', 'PERMISO CON GOCE DE SALARIO', false, true, 'Código de Trabajo art. 61 literal ñ'),
    ('AUSENCIA', 'PSG', 'PERMISO SIN GOCE DE SALARIO', false, false, null),
    ('AUSENCIA', 'FIN', 'FALTA INJUSTIFICADA', false, false, null)) as x(t, c, n, i, g, b)
  on conflict (localidad_id, codigo) do nothing;
end;
$$;

-- ============ Auditoría y permisos ============
do $$
declare t text;
begin
  foreach t in array array['nom_jornadas', 'nom_bancos_pago', 'nom_motivos', 'nom_isr_tablas', 'nom_salarios_minimos', 'nom_asuetos', 'nom_cuotas_igss'] loop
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
revoke execute on function public.nom_asegurar_catalogos_2(bigint) from public, anon;
grant execute on function public.nom_asegurar_catalogos_2(bigint) to authenticated;

notify pgrst, 'reload schema';
select 'nóminas ampliación parte 1 de 2 aplicada' as resultado;
