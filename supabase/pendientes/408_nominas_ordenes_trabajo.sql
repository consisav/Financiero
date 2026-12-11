-- Nóminas › Registros › Órdenes de trabajo (departamento técnico): la orden con los datos del cliente y del
-- equipo, el motivo, los horarios y la tarifa, los trabajos realizados, los técnicos (empleados) y los materiales
-- utilizados con su valor. Se imprime en PDF para que la firme el cliente.
-- Configuración por empresa: teléfono, correo, sitio web, redes, título del departamento, número inicial, tarifas,
-- condiciones y distribución de copias (impresos en la orden).
-- Requiere el script 400. Se puede ejecutar más de una vez.

create table if not exists public.nom_ot_config (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id) unique,
  departamento text not null default 'DEPARTAMENTO TÉCNICO',
  telefono text, correo text, sitio_web text, redes text,
  numero_inicial integer not null default 1 check (numero_inicial >= 1),
  tarifas text, condiciones text, copias text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);

create table if not exists public.nom_ordenes_trabajo (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  numero integer not null default 0,
  fecha_ingreso date not null default current_date,
  fecha_entrega date,
  tecnico_id bigint references public.nom_empleados (id),
  tecnico2_id bigint references public.nom_empleados (id),
  cliente_nombre text not null,
  cliente_direccion text, cliente_encargado text, cliente_telefono text, cliente_nit text,
  equipo text, modelo_serie text,
  motivo text check (motivo in ('MONTAJE', 'SERVICIO', 'REPARACIÓN', 'GARANTÍA', 'EMERGENCIA')),
  problema text, hora_inicio time, hora_salida time,
  tarifa text check (tarifa in ('A', 'B')),
  detalle_falla text, trabajos text, observaciones text,
  total numeric(14, 2) not null default 0,
  estado text not null default 'ABIERTA' check (estado in ('ABIERTA', 'TERMINADA', 'ENTREGADA', 'ANULADA')),
  motivo_anulacion text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, numero),
  check (fecha_entrega is null or fecha_entrega >= fecha_ingreso)
);
create index if not exists nom_ordenes_trabajo_fecha on public.nom_ordenes_trabajo (localidad_id, fecha_ingreso desc);

create table if not exists public.nom_orden_trabajo_materiales (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  orden_id bigint not null references public.nom_ordenes_trabajo (id) on delete cascade,
  linea integer not null default 1,
  cantidad numeric(12, 2), unidad text,
  descripcion text not null,
  valor numeric(14, 2) not null default 0 check (valor >= 0),
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);
create index if not exists nom_orden_trabajo_materiales_orden on public.nom_orden_trabajo_materiales (orden_id, linea);

-- Número correlativo por empresa: el siguiente al mayor, o el «número inicial» de la configuración si es mayor
-- (para seguir la numeración de los talonarios en papel).
create or replace function public.nom_ot_numerar() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.numero, 0) <= 0 then
    perform pg_advisory_xact_lock(hashtext('nom_ot'), new.localidad_id::int);
    select greatest(coalesce(max(o.numero), 0) + 1, coalesce((select c.numero_inicial from public.nom_ot_config c where c.localidad_id = new.localidad_id), 1))
      into new.numero from public.nom_ordenes_trabajo o where o.localidad_id = new.localidad_id;
  end if;
  return new;
end;
$$;
drop trigger if exists nom_ordenes_trabajo_numerar on public.nom_ordenes_trabajo;
create trigger nom_ordenes_trabajo_numerar before insert on public.nom_ordenes_trabajo for each row execute function public.nom_ot_numerar();

-- Total de la orden = suma de los materiales y la mano de obra.
create or replace function public.nom_ot_total() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_orden bigint := coalesce(new.orden_id, old.orden_id);
begin
  update public.nom_ordenes_trabajo set total = coalesce((select sum(valor) from public.nom_orden_trabajo_materiales where orden_id = v_orden), 0) where id = v_orden;
  return null;
end;
$$;
drop trigger if exists nom_orden_trabajo_materiales_total on public.nom_orden_trabajo_materiales;
create trigger nom_orden_trabajo_materiales_total after insert or update or delete on public.nom_orden_trabajo_materiales for each row execute function public.nom_ot_total();

do $$
declare t text;
begin
  foreach t in array array['nom_ot_config', 'nom_ordenes_trabajo', 'nom_orden_trabajo_materiales'] loop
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
revoke execute on function public.nom_ot_numerar() from public, anon;
revoke execute on function public.nom_ot_total() from public, anon;

notify pgrst, 'reload schema';
select 'nóminas · órdenes de trabajo aplicadas' as resultado;
