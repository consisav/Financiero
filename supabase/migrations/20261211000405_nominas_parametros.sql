-- Nóminas · Catálogos › Parámetros Nóminas: tipos de planillas, tipos de préstamos y operaciones para liquidaciones;
-- y en los conceptos (tipos de descuentos y de bonificaciones) la forma de cálculo, el valor sugerido y la marca «básico».
-- Requiere los scripts 155, 400 y 402. Se puede ejecutar más de una vez.

-- ============ Tipos de planillas ============
create table if not exists public.nom_tipos_planilla (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  codigo integer not null, nombre text not null,
  clase text not null default 'ORDINARIA' check (clase in ('ORDINARIA', 'BONO 14', 'AGUINALDO', 'LIQUIDACIÓN', 'EXTRAORDINARIA')),
  frecuencia text not null default 'MENSUAL' check (frecuencia in ('MENSUAL', 'QUINCENAL', 'SEMANAL', 'ÚNICA')),
  calcula_igss boolean not null default true, calcula_isr boolean not null default true,
  incluye_bonificacion boolean not null default true, incluye_descuentos boolean not null default true,
  genera_partida boolean not null default true, cuenta_codigo text, descripcion text, activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, codigo)
);

-- ============ Tipos de préstamos ============
create table if not exists public.nom_tipos_prestamo (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  codigo integer not null, nombre text not null,
  clase text not null default 'PRÉSTAMO' check (clase in ('PRÉSTAMO', 'ANTICIPO')),
  tasa_interes numeric(6, 3) not null default 0 check (tasa_interes >= 0 and tasa_interes <= 100),
  cuotas_maximas integer not null default 12 check (cuotas_maximas between 1 and 120),
  porcentaje_maximo numeric(6, 2) not null default 100 check (porcentaje_maximo > 0 and porcentaje_maximo <= 1000),
  requiere_autorizacion boolean not null default true, cuenta_codigo text, descripcion text, activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, codigo)
);

-- ============ Operaciones para liquidaciones ============
create table if not exists public.nom_operaciones_liquidacion (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  codigo integer not null, nombre text not null,
  clase text not null default 'INGRESO' check (clase in ('INGRESO', 'DESCUENTO')),
  calculo text not null default 'OTRO' check (calculo in ('SALARIO PENDIENTE', 'BONIFICACIÓN PENDIENTE', 'INDEMNIZACIÓN', 'AGUINALDO', 'BONO 14', 'VACACIONES', 'IGSS', 'PRÉSTAMOS', 'OTRO')),
  renuncia boolean not null default true, despido_justificado boolean not null default true,
  despido_injustificado boolean not null default true, fin_contrato boolean not null default true,
  base_legal text, cuenta_codigo text, orden integer not null default 0, activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, codigo)
);

-- ============ Tipos de descuentos y de bonificaciones (nom_conceptos) ============
alter table public.nom_conceptos add column if not exists calculo text not null default 'MONTO';
alter table public.nom_conceptos drop constraint if exists nom_conceptos_calculo_check;
alter table public.nom_conceptos add constraint nom_conceptos_calculo_check check (calculo in ('MONTO', 'PORCENTAJE'));
alter table public.nom_conceptos add column if not exists valor numeric(14, 3) not null default 0;
alter table public.nom_conceptos add column if not exists basico boolean not null default false;
alter table public.nom_conceptos add column if not exists descripcion text;

-- ============ Valores iniciales ============
create or replace function public.nom_asegurar_catalogos_4(p_localidad bigint) returns void
language plpgsql security definer set search_path = public as $$
declare v_org bigint;
begin
  if not public.puede_editar_catalogos() then return; end if;
  select organizacion_id into v_org from public.localidades where id = p_localidad;
  if v_org is null then return; end if;
  insert into public.nom_tipos_planilla (organizacion_id, localidad_id, codigo, nombre, clase, frecuencia, calcula_igss, calcula_isr, incluye_bonificacion, incluye_descuentos)
  select v_org, p_localidad, x.c, x.n, x.k, x.f, x.ig, x.isr, x.b, x.d from (values
    (1, 'PLANILLA ORDINARIA MENSUAL', 'ORDINARIA', 'MENSUAL', true, true, true, true),
    (2, 'PLANILLA ORDINARIA QUINCENAL', 'ORDINARIA', 'QUINCENAL', true, true, true, true),
    (3, 'BONO 14 (DECRETO 42-92)', 'BONO 14', 'ÚNICA', false, false, false, false),
    (4, 'AGUINALDO (DECRETO 76-78)', 'AGUINALDO', 'ÚNICA', false, false, false, false),
    (5, 'LIQUIDACIÓN LABORAL', 'LIQUIDACIÓN', 'ÚNICA', true, false, true, true),
    (6, 'PLANILLA EXTRAORDINARIA', 'EXTRAORDINARIA', 'ÚNICA', true, true, false, false)) as x(c, n, k, f, ig, isr, b, d)
  on conflict (localidad_id, codigo) do nothing;
  insert into public.nom_tipos_prestamo (organizacion_id, localidad_id, codigo, nombre, clase, tasa_interes, cuotas_maximas, porcentaje_maximo)
  select v_org, p_localidad, x.c, x.n, x.k, x.t, x.q, x.p from (values
    (1, 'ANTICIPO DE SALARIO', 'ANTICIPO', 0, 1, 50),
    (2, 'PRÉSTAMO PERSONAL', 'PRÉSTAMO', 0, 12, 200),
    (3, 'PRÉSTAMO DE EMERGENCIA', 'PRÉSTAMO', 0, 6, 100)) as x(c, n, k, t, q, p)
  on conflict (localidad_id, codigo) do nothing;
  insert into public.nom_operaciones_liquidacion (organizacion_id, localidad_id, codigo, nombre, clase, calculo, renuncia, despido_justificado, despido_injustificado, fin_contrato, base_legal, orden)
  select v_org, p_localidad, x.c, x.n, x.k, x.cal, x.r, x.dj, x.di, x.fc, x.b, x.c from (values
    (1, 'SALARIO PENDIENTE DE PAGO', 'INGRESO', 'SALARIO PENDIENTE', true, true, true, true, 'Código de Trabajo art. 88'),
    (2, 'BONIFICACIÓN INCENTIVO PENDIENTE', 'INGRESO', 'BONIFICACIÓN PENDIENTE', true, true, true, true, 'Decreto 37-2001'),
    (3, 'INDEMNIZACIÓN POR TIEMPO DE SERVICIO', 'INGRESO', 'INDEMNIZACIÓN', false, false, true, false, 'Código de Trabajo art. 82; Constitución art. 102 literal o'),
    (4, 'AGUINALDO PROPORCIONAL', 'INGRESO', 'AGUINALDO', true, true, true, true, 'Decreto 76-78'),
    (5, 'BONO 14 PROPORCIONAL', 'INGRESO', 'BONO 14', true, true, true, true, 'Decreto 42-92'),
    (6, 'VACACIONES NO GOZADAS', 'INGRESO', 'VACACIONES', true, true, true, true, 'Código de Trabajo arts. 130 y 133'),
    (7, 'CUOTA LABORAL IGSS', 'DESCUENTO', 'IGSS', true, true, true, true, 'Acuerdo 1123 de Junta Directiva del IGSS'),
    (8, 'SALDO DE PRÉSTAMOS Y ANTICIPOS', 'DESCUENTO', 'PRÉSTAMOS', true, true, true, true, null)) as x(c, n, k, cal, r, dj, di, fc, b)
  on conflict (localidad_id, codigo) do nothing;
end;
$$;

-- ============ Auditoría y permisos ============
do $$
declare t text;
begin
  foreach t in array array['nom_tipos_planilla', 'nom_tipos_prestamo', 'nom_operaciones_liquidacion'] loop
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
revoke execute on function public.nom_asegurar_catalogos_4(bigint) from public, anon;
grant execute on function public.nom_asegurar_catalogos_4(bigint) to authenticated;

notify pgrst, 'reload schema';
select 'nóminas · parámetros aplicados' as resultado;
