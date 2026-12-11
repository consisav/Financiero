-- 413 · Nóminas › Procesos, fase 3 (menú 400 del sistema anterior):
--   410 Detalle de salarios: la planilla ordinaria guarda su tipo de planilla y su forma de pago.
--   411 Nóminas especiales (temporales): nómina de un tipo de planilla EXTRAORDINARIA con período libre, empleados
--       cargados, base salarial, bono decreto, días, inasistencias, horas extra, descuento, IGSS, líquido y cheque.
--   Registra ambas pantallas en el menú de roles. Requiere los scripts 400 y 404. Se puede ejecutar más de una vez.
alter table public.nom_planillas
  add column if not exists tipo_planilla_id bigint references public.nom_tipos_planilla (id),
  add column if not exists forma_pago text;

create table if not exists public.nom_nominas_especiales (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  tipo_planilla_id bigint references public.nom_tipos_planilla (id),
  numero integer not null default 0,
  descripcion text,
  fecha_inicio date not null, fecha_final date not null, fecha_pago date not null,
  cuenta_bancaria text, transaccion text, beneficiario text, cheque_general text,
  empleados integer not null default 0,
  total_ingresos numeric(14, 2) not null default 0, total_descuentos numeric(14, 2) not null default 0, total_liquido numeric(14, 2) not null default 0,
  estado text not null default 'ABIERTA' check (estado in ('ABIERTA', 'CALCULADA', 'APROBADA', 'PAGADA', 'ANULADA')),
  elaborado_por text, aprobado_por text, pagado_por text, motivo_anulacion text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, numero),
  check (fecha_final >= fecha_inicio)
);
create table if not exists public.nom_nomina_especial_lineas (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  nomina_id bigint not null references public.nom_nominas_especiales (id) on delete cascade,
  empleado_id bigint not null references public.nom_empleados (id),
  departamento_id bigint references public.nom_departamentos (id),
  base_salarial numeric(14, 2) not null default 0, bono_decreto numeric(14, 2) not null default 0,
  dias_laborados numeric(8, 2) not null default 0, inasistencias numeric(8, 2) not null default 0,
  horas_extras numeric(8, 2) not null default 0, descuento numeric(14, 2) not null default 0,
  valor_horas_extras numeric(14, 2) not null default 0, valor_bonificacion numeric(14, 2) not null default 0,
  sueldo_ordinario numeric(14, 2) not null default 0, igss numeric(14, 2) not null default 0,
  liquido numeric(14, 2) not null default 0, numero_cheque text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (nomina_id, empleado_id)
);
create index if not exists nom_nomina_especial_lineas_nomina on public.nom_nomina_especial_lineas (nomina_id);

create or replace function public.nom_especial_numerar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.numero, 0) <= 0 then
    perform pg_advisory_xact_lock(hashtext('nom_especial'), new.localidad_id::int);
    select coalesce(max(n.numero), 0) + 1 into new.numero from public.nom_nominas_especiales n where n.localidad_id = new.localidad_id;
  end if;
  return new;
end;
$$;
drop trigger if exists nom_nominas_especiales_numerar on public.nom_nominas_especiales;
create trigger nom_nominas_especiales_numerar before insert on public.nom_nominas_especiales for each row execute function public.nom_especial_numerar();

-- Totales de la nómina = suma de sus líneas.
create or replace function public.nom_especial_totales() returns trigger
language plpgsql security definer set search_path = public as $$
declare v bigint := coalesce(new.nomina_id, old.nomina_id);
begin
  update public.nom_nominas_especiales n set
    empleados = (select count(*) from public.nom_nomina_especial_lineas l where l.nomina_id = v),
    total_ingresos = coalesce((select sum(sueldo_ordinario + valor_horas_extras + valor_bonificacion) from public.nom_nomina_especial_lineas l where l.nomina_id = v), 0),
    total_descuentos = coalesce((select sum(igss + descuento) from public.nom_nomina_especial_lineas l where l.nomina_id = v), 0),
    total_liquido = coalesce((select sum(liquido) from public.nom_nomina_especial_lineas l where l.nomina_id = v), 0)
  where n.id = v;
  return null;
end;
$$;
drop trigger if exists nom_nomina_especial_lineas_totales on public.nom_nomina_especial_lineas;
create trigger nom_nomina_especial_lineas_totales after insert or update or delete on public.nom_nomina_especial_lineas for each row execute function public.nom_especial_totales();

do $$
declare t text;
begin
  foreach t in array array['nom_nominas_especiales', 'nom_nomina_especial_lineas'] loop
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
revoke execute on function public.nom_especial_numerar() from public, anon;
revoke execute on function public.nom_especial_totales() from public, anon;

-- Menú de roles (permisos iguales a «Planillas»).
do $$
declare v_mod bigint; v_ref bigint; v_id bigint; v_orden integer; o record;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'NOM' order by codigo limit 1;
  if v_mod is null then raise notice 'No existe el módulo NOM: se omite el menú.'; return; end if;
  select id into v_ref from public.opciones_sistema where modulo_id = v_mod and clave = 'nom-planilla' order by id limit 1;
  if v_ref is null then select id into v_ref from public.opciones_sistema where modulo_id = v_mod and clave = 'nom-empleados' order by id limit 1; end if;
  select coalesce(max(orden), 0) into v_orden from public.opciones_sistema;
  for o in select * from (values
    (1, 'procesos', 'Planillas', 'nom-detalle-salarios', 'Detalle de salarios'),
    (2, 'procesos', 'Planillas', 'nom-nominas-especiales', 'Nóminas especiales')) as x(n, grupo, subgrupo, clave, nombre) loop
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
select 'nóminas · detalle de salarios y nóminas especiales aplicados' as resultado;
