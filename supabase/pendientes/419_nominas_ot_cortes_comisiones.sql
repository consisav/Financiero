-- Nóminas › Departamento técnico › Comisiones por órdenes de trabajo, fase 2:
--   · Cortes de comisiones: período, aprobación (usuario, fecha y hora), autorización firmada adjunta y la nómina
--     de comisiones que se generó con el corte. Las órdenes marcadas para pagar quedan en el corte al aprobarlo.
--   · Clase de planilla COMISIONES (Parámetros › Tipos de planillas) y el tipo «NÓMINA DE COMISIONES» en cada empresa
--     que ya tiene tipos de planilla; planillas de tipo COMISIONES.
--   La autorización firmada se guarda en el bucket «ordenes-trabajo» (script 417).
--   Requiere los scripts 155, 405, 408, 409, 414, 417 y 418. Se puede ejecutar más de una vez.

-- ============ Clase y tipo de planilla COMISIONES ============
do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid = 'public.nom_tipos_planilla'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%BONO 14%' loop
    execute format('alter table public.nom_tipos_planilla drop constraint %I', c.conname);
  end loop;
  for c in select conname from pg_constraint where conrelid = 'public.nom_planillas'::regclass and contype = 'c' and pg_get_constraintdef(oid) ilike '%BONO 14%' loop
    execute format('alter table public.nom_planillas drop constraint %I', c.conname);
  end loop;
end;
$$;
alter table public.nom_tipos_planilla add constraint nom_tipos_planilla_clase_check
  check (clase in ('ORDINARIA', 'BONO 14', 'AGUINALDO', 'LIQUIDACIÓN', 'EXTRAORDINARIA', 'COMISIONES'));
alter table public.nom_planillas add constraint nom_planillas_tipo_check
  check (tipo in ('ORDINARIA', 'BONO 14', 'AGUINALDO', 'LIQUIDACIÓN', 'COMISIONES'));

-- Tipo «NÓMINA DE COMISIONES» en cada empresa con tipos de planilla: IGSS sí, ISR no (se suma al ISR anual),
-- sin bonificación incentivo (ya va en la ordinaria), con descuentos y partida.
insert into public.nom_tipos_planilla (organizacion_id, localidad_id, codigo, nombre, clase, frecuencia, calcula_igss, calcula_isr, incluye_bonificacion, incluye_descuentos, genera_partida, descripcion, activo)
select t.organizacion_id, t.localidad_id, max(t.codigo) + 1, 'NÓMINA DE COMISIONES', 'COMISIONES', 'ÚNICA', true, false, false, true, true,
       'Comisiones de los técnicos por órdenes de trabajo (cortes aprobados).', true
from public.nom_tipos_planilla t
where not exists (select 1 from public.nom_tipos_planilla x where x.localidad_id = t.localidad_id and x.clase = 'COMISIONES')
group by t.organizacion_id, t.localidad_id;

-- ============ Cortes de comisiones ============
create table if not exists public.nom_ot_comision_cortes (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  numero integer not null default 0,
  desde date not null, hasta date not null,
  estado text not null default 'CALCULADO' check (estado in ('CALCULADO', 'APROBADO')),
  ordenes integer not null default 0,
  total_ordenes numeric(14, 2) not null default 0,
  total_comision numeric(14, 2) not null default 0,
  elaborado_por text, elaborado_en timestamptz,
  aprobado_por text, aprobado_en timestamptz,
  adj_autorizacion text,
  planilla_id bigint references public.nom_planillas (id) on delete set null,
  observaciones text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, numero),
  check (hasta >= desde)
);
create index if not exists nom_ot_comision_cortes_loc on public.nom_ot_comision_cortes (localidad_id, numero desc);

alter table public.nom_ordenes_trabajo add column if not exists comision_corte_id bigint references public.nom_ot_comision_cortes (id) on delete set null;
create index if not exists nom_ordenes_trabajo_corte on public.nom_ordenes_trabajo (comision_corte_id);

-- Número correlativo, quién elaboró y quién aprobó (usuario, fecha y hora del servidor). Revertir la aprobación
-- solo se permite si la nómina del corte no está aprobada ni pagada; al revertir, las órdenes quedan libres.
create or replace function public.nom_ot_corte_preparar() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_quien text := coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA');
        v_est text;
begin
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('nom_ot_corte'), new.localidad_id::int);
    select coalesce(max(c.numero), 0) + 1 into new.numero from public.nom_ot_comision_cortes c where c.localidad_id = new.localidad_id;
    new.estado := 'CALCULADO'; new.elaborado_por := v_quien; new.elaborado_en := now();
    new.aprobado_por := null; new.aprobado_en := null;
    return new;
  end if;
  new.numero := old.numero; new.elaborado_por := old.elaborado_por; new.elaborado_en := old.elaborado_en;
  if old.estado = 'CALCULADO' and new.estado = 'APROBADO' then
    new.aprobado_por := v_quien; new.aprobado_en := now();
  elsif old.estado = 'APROBADO' and new.estado = 'CALCULADO' then
    if old.planilla_id is not null then
      select p.estado into v_est from public.nom_planillas p where p.id = old.planilla_id;
      if v_est in ('APROBADA', 'PAGADA') then
        raise exception 'La nómina de comisiones del corte % está %: no se revierte la aprobación.', old.numero, lower(v_est);
      end if;
    end if;
    new.aprobado_por := null; new.aprobado_en := null;
    update public.nom_ordenes_trabajo set comision_corte_id = null where comision_corte_id = old.id;
  elsif old.estado = 'APROBADO' then
    -- Aprobado: solo cambian la nómina, la autorización firmada y las observaciones.
    new.desde := old.desde; new.hasta := old.hasta; new.aprobado_por := old.aprobado_por; new.aprobado_en := old.aprobado_en;
    new.ordenes := old.ordenes; new.total_ordenes := old.total_ordenes; new.total_comision := old.total_comision;
  end if;
  return new;
end;
$$;
revoke execute on function public.nom_ot_corte_preparar() from public, anon, authenticated;
drop trigger if exists nom_ot_comision_cortes_preparar on public.nom_ot_comision_cortes;
create trigger nom_ot_comision_cortes_preparar before insert or update on public.nom_ot_comision_cortes for each row execute function public.nom_ot_corte_preparar();

do $$
declare t text := 'nom_ot_comision_cortes';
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
  execute format('create policy %I on public.%I for delete to authenticated using (public.puede_editar_catalogos() and estado = ''CALCULADO'')', t || ': quitar', t);
  execute format('revoke all on public.%I from anon', t);
  execute format('grant select, insert, update, delete on public.%I to authenticated', t);
end;
$$;

notify pgrst, 'reload schema';
select 'comisiones · cortes y nómina de comisiones aplicado' as resultado;
