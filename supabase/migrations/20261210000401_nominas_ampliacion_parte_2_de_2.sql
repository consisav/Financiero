-- Nóminas · ampliación (parte 2 de 2): acciones de personal, suspensiones IGSS y licencias, embargos judiciales,
-- provisión mensual de prestaciones, cierre de nómina (un mes cerrado no acepta movimientos), descuento de embargos al
-- pagar la planilla y registro de las pantallas nuevas en el menú de roles. Requiere la parte 1. Se puede ejecutar más de una vez.

create table if not exists public.nom_acciones (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  numero integer not null,
  empleado_id bigint not null references public.nom_empleados (id),
  tipo text not null check (tipo in ('CONTRATACIÓN', 'AUMENTO DE SALARIO', 'CAMBIO DE PUESTO', 'TRASLADO', 'CAMBIO DE JORNADA', 'BAJA', 'REINGRESO')),
  fecha_vigencia date not null,
  antes jsonb not null default '{}'::jsonb, despues jsonb not null default '{}'::jsonb,
  motivo text, autorizo text, observaciones text,
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'APLICADA', 'ANULADA')),
  aplicada_por text, aplicada_en timestamptz, motivo_anulacion text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, numero)
);
create table if not exists public.nom_suspensiones (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  numero integer not null,
  empleado_id bigint not null references public.nom_empleados (id),
  tipo text not null check (tipo in ('ENFERMEDAD', 'MATERNIDAD', 'ACCIDENTE', 'LICENCIA CON GOCE', 'LICENCIA SIN GOCE')),
  desde date not null, hasta date not null, dias integer not null check (dias > 0),
  dias_empresa integer not null default 0 check (dias_empresa >= 0),
  certificado text, observaciones text,
  estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADA')), motivo_anulacion text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, numero), check (hasta >= desde)
);
create table if not exists public.nom_embargos (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  numero integer not null,
  empleado_id bigint not null references public.nom_empleados (id),
  tipo text not null default 'ALIMENTOS' check (tipo in ('ALIMENTOS', 'OTRO')),
  juzgado text, expediente text, beneficiario text, beneficiario_dpi text,
  forma text not null default 'MONTO' check (forma in ('MONTO', 'PORCENTAJE')),
  valor numeric(12, 2) not null check (valor > 0),
  tope_pct numeric(5, 2) not null default 50 check (tope_pct > 0 and tope_pct <= 100),
  monto_total numeric(14, 2), saldo numeric(14, 2),
  desde date not null default current_date, hasta date,
  estado text not null default 'ACTIVO' check (estado in ('ACTIVO', 'FINALIZADO', 'ANULADO')), observaciones text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, numero)
);
create table if not exists public.nom_provisiones (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  anio integer not null, mes integer not null check (mes between 1 and 12),
  empleados integer not null default 0, base numeric(14, 2) not null default 0,
  indemnizacion numeric(14, 2) not null default 0, aguinaldo numeric(14, 2) not null default 0,
  bono14 numeric(14, 2) not null default 0, vacaciones numeric(14, 2) not null default 0, total numeric(14, 2) not null default 0,
  partida_id bigint, estado text not null default 'APLICADA' check (estado in ('APLICADA', 'REVERSADA')), motivo_reversion text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);
create unique index if not exists nom_provisiones_mes on public.nom_provisiones (localidad_id, anio, mes) where estado = 'APLICADA';
create table if not exists public.nom_provision_lineas (
  id bigint generated always as identity primary key,
  provision_id bigint not null references public.nom_provisiones (id) on delete cascade,
  empleado_id bigint not null references public.nom_empleados (id), departamento_id bigint,
  base numeric(12, 2) not null default 0, indemnizacion numeric(12, 2) not null default 0, aguinaldo numeric(12, 2) not null default 0,
  bono14 numeric(12, 2) not null default 0, vacaciones numeric(12, 2) not null default 0, total numeric(12, 2) not null default 0
);
create table if not exists public.nom_cierres (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  anio integer not null, mes integer not null check (mes between 1 and 12),
  estado text not null default 'CERRADO' check (estado in ('CERRADO', 'REABIERTO')),
  empleados integer not null default 0, total_ingresos numeric(14, 2) not null default 0, total_liquido numeric(14, 2) not null default 0,
  total_patronal numeric(14, 2) not null default 0, provision numeric(14, 2) not null default 0, motivo_reapertura text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, anio, mes)
);
create index if not exists nom_acciones_empleado on public.nom_acciones (empleado_id);
create index if not exists nom_suspensiones_empleado on public.nom_suspensiones (empleado_id, desde);
create index if not exists nom_embargos_empleado on public.nom_embargos (empleado_id);
create index if not exists nom_provision_lineas_prov on public.nom_provision_lineas (provision_id);

-- ============ Un mes cerrado no acepta movimientos ============
create or replace function public.nom_validar_mes_abierto() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r jsonb := to_jsonb(coalesce(new, old)); v_loc bigint; v_anio integer; v_mes integer; v_fecha date;
begin
  v_loc := (r ->> 'localidad_id')::bigint;
  if tg_table_name in ('nom_novedades', 'nom_planillas', 'nom_provisiones') then
    v_anio := (r ->> 'anio')::integer; v_mes := (r ->> 'mes')::integer;
  else
    v_fecha := case tg_table_name when 'nom_acciones' then (r ->> 'fecha_vigencia')::date when 'nom_suspensiones' then (r ->> 'desde')::date end;
    v_anio := extract(year from v_fecha); v_mes := extract(month from v_fecha);
  end if;
  if exists (select 1 from public.nom_cierres c where c.localidad_id = v_loc and c.anio = v_anio and c.mes = v_mes and c.estado = 'CERRADO') then
    raise exception 'La nómina de %/% está cerrada: reábrela en Nóminas › Procesos › Cierre de nómina para registrar movimientos.', lpad(v_mes::text, 2, '0'), v_anio;
  end if;
  return coalesce(new, old);
end;
$$;
revoke execute on function public.nom_validar_mes_abierto() from public, anon, authenticated;
drop trigger if exists nom_novedades_mes_abierto on public.nom_novedades;
create trigger nom_novedades_mes_abierto before insert or update or delete on public.nom_novedades for each row execute function public.nom_validar_mes_abierto();
drop trigger if exists nom_planillas_mes_abierto on public.nom_planillas;
create trigger nom_planillas_mes_abierto before insert on public.nom_planillas for each row execute function public.nom_validar_mes_abierto();
drop trigger if exists nom_acciones_mes_abierto on public.nom_acciones;
create trigger nom_acciones_mes_abierto before insert on public.nom_acciones for each row execute function public.nom_validar_mes_abierto();
drop trigger if exists nom_suspensiones_mes_abierto on public.nom_suspensiones;
create trigger nom_suspensiones_mes_abierto before insert on public.nom_suspensiones for each row execute function public.nom_validar_mes_abierto();
drop trigger if exists nom_provisiones_mes_abierto on public.nom_provisiones;
create trigger nom_provisiones_mes_abierto before insert or update on public.nom_provisiones for each row execute function public.nom_validar_mes_abierto();

-- ============ Pago de la planilla: también baja el saldo de los embargos con tope ============
create or replace function public.nom_cambiar_estado_planilla(p_id bigint, p_accion text, p_motivo text default null) returns void language plpgsql security definer set search_path = '' as $$
declare
  p public.nom_planillas;
  v_quien text := coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA');
  l record; g record;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para operar planillas.'; end if;
  select * into p from public.nom_planillas where id = p_id for update;
  if p.id is null then raise exception 'La planilla no existe.'; end if;
  perform set_config('fin.nomina', 'si', true);
  if upper(p_accion) = 'APROBAR' then
    if p.estado <> 'CALCULADA' then raise exception 'Solo se aprueba una planilla calculada.'; end if;
    if p.empleados = 0 then raise exception 'La planilla no tiene empleados.'; end if;
    if v_quien = p.elaborado_por and not public.es_superadmin() then raise exception 'Segregación de funciones: quien calculó la planilla no puede aprobarla.'; end if;
    update public.nom_planillas set estado = 'APROBADA', aprobado_por = v_quien, aprobado_en = now() where id = p.id;
  elsif upper(p_accion) = 'PAGAR' then
    if p.estado <> 'APROBADA' then raise exception 'Solo se paga una planilla aprobada.'; end if;
    for l in select empleado_id, prestamos from public.nom_planilla_lineas where planilla_id = p.id and prestamos > 0 loop
      update public.nom_prestamos x set saldo = greatest(0, x.saldo - least(x.cuota, x.saldo)), estado = case when x.saldo - least(x.cuota, x.saldo) <= 0.004 then 'PAGADO' else 'ACTIVO' end
      where x.empleado_id = l.empleado_id and x.estado = 'ACTIVO';
    end loop;
    for g in select (e ->> 'id')::bigint as id, (e ->> 'monto')::numeric as monto
             from public.nom_planilla_lineas, jsonb_array_elements(coalesce(detalle -> 'embargos', '[]'::jsonb)) e where planilla_id = p.id loop
      update public.nom_embargos x set saldo = greatest(0, x.saldo - g.monto), estado = case when x.saldo - g.monto <= 0.004 then 'FINALIZADO' else x.estado end
      where x.id = g.id and x.saldo is not null and x.estado = 'ACTIVO';
    end loop;
    update public.nom_novedades set planilla_id = p.id where localidad_id = p.localidad_id and anio = p.anio and mes = p.mes and planilla_id is null and (quincena = 0 or quincena = p.quincena) and p.tipo = 'ORDINARIA'
      and empleado_id in (select empleado_id from public.nom_planilla_lineas where planilla_id = p.id);
    if p.tipo = 'LIQUIDACIÓN' then
      update public.nom_empleados e set estado = 'BAJA', fecha_baja = coalesce(e.fecha_baja, p.fecha_pago) where e.id in (select empleado_id from public.nom_planilla_lineas where planilla_id = p.id);
    end if;
    update public.nom_planillas set estado = 'PAGADA', pagado_por = v_quien, pagado_en = now() where id = p.id;
  elsif upper(p_accion) = 'ANULAR' then
    if p.estado not in ('CALCULADA', 'APROBADA') then raise exception 'Una planilla pagada no se anula (revierte su partida y registra una planilla de ajuste).'; end if;
    if coalesce(trim(p_motivo), '') = '' then raise exception 'Escribe el motivo de la anulación.'; end if;
    update public.nom_planillas set estado = 'ANULADA', anulado_por = v_quien, motivo_anulacion = trim(p_motivo) where id = p.id;
  else raise exception 'Acción desconocida: %.', p_accion;
  end if;
  perform set_config('fin.nomina', '', true);
end;
$$;
revoke execute on function public.nom_cambiar_estado_planilla(bigint, text, text) from public, anon;
grant execute on function public.nom_cambiar_estado_planilla(bigint, text, text) to authenticated;

-- ============ Auditoría y permisos ============
do $$
declare t text;
begin
  foreach t in array array['nom_acciones', 'nom_suspensiones', 'nom_embargos', 'nom_provisiones', 'nom_provision_lineas', 'nom_cierres'] loop
    if t <> 'nom_provision_lineas' then
      execute format('drop trigger if exists %I on public.%I', t || '_auditar', t);
      execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    end if;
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

-- ============ Pantallas nuevas en el menú de roles (opciones_sistema) ============
do $$
declare v_mod bigint; v_ref bigint; v_id bigint; v_orden integer; o record;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'NOM' order by codigo limit 1;
  if v_mod is null then raise notice 'No existe el módulo NOM: se omite el menú.'; return; end if;
  select id into v_ref from public.opciones_sistema where modulo_id = v_mod and clave = 'nom-empleados' order by id limit 1;
  if v_ref is null then select id into v_ref from public.opciones_sistema where clave = 'presupuesto' order by id limit 1; end if;
  select coalesce(max(orden), 0) into v_orden from public.opciones_sistema;
  for o in select * from (values
    (1, 'catalogos', 'Configuración', 'nom-jornadas', 'Jornadas y horarios'), (2, 'catalogos', 'Configuración', 'nom-bancos-pago', 'Bancos para el pago'),
    (3, 'catalogos', 'Configuración', 'nom-motivos', 'Motivos de baja y ausencia'),
    (4, 'registros', 'Movimientos de personal', 'nom-acciones', 'Acciones de personal'), (5, 'registros', 'Movimientos de personal', 'nom-suspensiones', 'Suspensiones IGSS y licencias'),
    (6, 'registros', 'Movimientos de personal', 'nom-embargos', 'Embargos judiciales'),
    (7, 'mantenimientos', 'Tablas legales', 'nom-isr-tabla', 'Tabla de ISR de asalariados'), (8, 'mantenimientos', 'Tablas legales', 'nom-salarios-minimos', 'Salarios mínimos'),
    (9, 'mantenimientos', 'Tablas legales', 'nom-asuetos', 'Días de asueto'), (10, 'mantenimientos', 'Tablas legales', 'nom-cuotas-igss', 'Cuotas IGSS, INTECAP e IRTRA'),
    (11, 'procesos', 'Cierre y pagos', 'nom-provision', 'Provisión de prestaciones'), (12, 'procesos', 'Cierre y pagos', 'nom-pago-banco', 'Pago bancario'),
    (13, 'procesos', 'Cierre y pagos', 'nom-ajuste-isr', 'Ajuste anual de ISR'), (14, 'procesos', 'Cierre y pagos', 'nom-cierre', 'Cierre de nómina'),
    (15, 'reportes', 'Personal', 'nom-tablero', 'Tablero de personal'), (16, 'reportes', 'Personal', 'nom-informe-empleador', 'Informe del Empleador'),
    (17, 'reportes', 'Personal', 'nom-constancias', 'Constancias'), (18, 'reportes', 'Personal', 'nom-pendientes', 'Vacaciones y préstamos pendientes')) as x(n, grupo, subgrupo, clave, nombre) loop
    select id into v_id from public.opciones_sistema where modulo_id = v_mod and clave = o.clave;
    if v_id is null then insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, o.grupo, o.subgrupo, o.clave, o.nombre, v_orden + o.n) returning id into v_id;
    else update public.opciones_sistema set grupo = o.grupo, subgrupo = o.subgrupo, nombre = o.nombre, activo = true where id = v_id; end if;
    if v_ref is not null then
      insert into public.rol_accesos (rol_id, opcion_id, ver, crear, modificar, anular, imprimir)
      select a.rol_id, v_id, a.ver, a.crear, a.modificar, a.anular, a.imprimir from public.rol_accesos a where a.opcion_id = v_ref on conflict do nothing;
    end if;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
select 'nóminas ampliación parte 2 de 2 aplicada' as resultado;
