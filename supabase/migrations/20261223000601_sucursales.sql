-- 601 · Sucursales de cada localidad (empresa).
--   Una empresa puede tener varias sucursales: identificación, datos legales de Guatemala (establecimiento de la SAT, patente de
--   comercio, licencia sanitaria), encargado, contacto, ubicación y operación (horario, centro de costo y bodega).
--   El NIT y la razón social no se repiten: son los de la empresa. El número de la sucursal es el mismo que se escribe en las
--   transacciones contables (script 581) y en las cargas SAT (script 582). Se puede ejecutar varias veces.

create table if not exists public.sucursales (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  numero integer not null check (numero > 0),
  codigo text,                                  -- 1-01-02 (empresa 1-01, sucursal 2)
  nombre text not null check (btrim(nombre) <> ''),
  tipo text not null default 'SUCURSAL' check (tipo in ('CASA MATRIZ', 'SUCURSAL', 'BODEGA', 'PUNTO DE VENTA', 'OFICINA')),
  fecha_apertura date,
  establecimiento_id bigint references public.sat_establecimientos (id) on delete set null,
  emite_fel boolean not null default false,
  patente_registro text, patente_folio text, patente_libro text,
  actividad_economica text,
  licencia_sanitaria text, licencia_vence date,
  encargado_nombre text, encargado_puesto text,
  encargado_dpi text check (encargado_dpi ~ '^[0-9]{13}$'),
  encargado_telefono text, encargado_correo text,
  telefonos text, whatsapp text, correos text,
  pais_id bigint references public.paises (id),
  departamento_id bigint references public.departamentos (id),
  municipio_id bigint references public.municipios (id),
  zona integer check (zona between 0 and 99),
  codigo_postal text, direccion text, referencia text,
  latitud numeric(9,6) check (latitud between -90 and 90),
  longitud numeric(9,6) check (longitud between -180 and 180),
  horario text,
  centro_costo_id bigint references public.centros_costo (id),
  bodega_id bigint references public.bodegas (id),
  activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz not null default now(),
  modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  constraint sucursales_numero_key unique (localidad_id, numero),
  constraint sucursales_coordenadas_check check ((latitud is null) = (longitud is null))
);
create index if not exists sucursales_organizacion on public.sucursales (organizacion_id);
create unique index if not exists sucursales_una_matriz on public.sucursales (localidad_id) where tipo = 'CASA MATRIZ' and activo;

-- Número y código, y que el establecimiento, el centro de costo y la bodega sean de la misma empresa u organización.
create or replace function public.preparar_sucursal() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_codigo text;
begin
  if tg_op = 'UPDATE' then new.localidad_id := old.localidad_id; end if;
  select l.organizacion_id, l.codigo into new.organizacion_id, v_codigo from public.localidades l where l.id = new.localidad_id for update;
  if v_codigo is null then raise exception 'La empresa de la sucursal no existe.'; end if;
  if new.numero is null then
    select coalesce(max(s.numero), 0) + 1 into new.numero from public.sucursales s where s.localidad_id = new.localidad_id;
  end if;
  if tg_op = 'UPDATE' and new.numero <> old.numero and exists (
       select 1 from public.transacciones_contables t where t.localidad_id = new.localidad_id and to_jsonb(t) ->> 'sucursal' = old.numero::text) then
    raise exception 'La sucursal % ya se usa en transacciones contables: su número no se puede cambiar.', old.numero;
  end if;
  new.codigo := v_codigo || '-' || case when new.numero < 10 then '0' else '' end || new.numero;
  if new.establecimiento_id is not null and not exists (select 1 from public.sat_establecimientos e where e.id = new.establecimiento_id and e.localidad_id = new.localidad_id) then
    raise exception 'El establecimiento de la SAT no es de esta empresa.';
  end if;
  if new.centro_costo_id is not null and not exists (select 1 from public.centros_costo c where c.id = new.centro_costo_id and c.organizacion_id = new.organizacion_id) then
    raise exception 'El centro de costo no es de esta organización.';
  end if;
  if new.bodega_id is not null and not exists (select 1 from public.bodegas b where b.id = new.bodega_id and b.localidad_id = new.localidad_id) then
    raise exception 'La bodega no es de esta empresa.';
  end if;
  return new;
end $$;
revoke execute on function public.preparar_sucursal() from public, anon, authenticated;

drop trigger if exists sucursales_preparar on public.sucursales;
create trigger sucursales_preparar before insert or update on public.sucursales for each row execute function public.preparar_sucursal();
drop trigger if exists sucursales_auditar on public.sucursales;
create trigger sucursales_auditar before insert or update on public.sucursales for each row execute function public.auditar();

-- Cada usuario ve y modifica solo las de su organización. No hay permiso de eliminar: la sucursal se desactiva.
alter table public.sucursales enable row level security;
revoke all on public.sucursales from anon, authenticated;
grant select, insert, update on public.sucursales to authenticated;
drop policy if exists "sucursales: leer" on public.sucursales;
create policy "sucursales: leer" on public.sucursales for select to authenticated using (public.usuario_activo());
drop policy if exists "sucursales: crear" on public.sucursales;
create policy "sucursales: crear" on public.sucursales for insert to authenticated with check (public.puede_editar_catalogos());
drop policy if exists "sucursales: modificar" on public.sucursales;
create policy "sucursales: modificar" on public.sucursales for update to authenticated using (public.puede_editar_catalogos()) with check (public.puede_editar_catalogos());
drop policy if exists "sucursales: solo de la propia organizacion" on public.sucursales;
create policy "sucursales: solo de la propia organizacion" on public.sucursales as restrictive for all to authenticated
  using ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones())))
  with check ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones())));

notify pgrst, 'reload schema';

select 'Sucursales instaladas' as resultado, (select count(*) from public.localidades) as empresas, (select count(*) from public.sucursales) as sucursales;
