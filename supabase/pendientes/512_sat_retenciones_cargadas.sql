-- Script 512 · Integraciones SAT · Retenciones del período: retenciones cargadas desde un archivo.
--   sat_retenciones_cargadas: constancias de retención de IVA e ISR cargadas desde un archivo (Excel o CSV, por ejemplo
--     el que se descarga de la Agencia Virtual de la SAT) en la pantalla Procesos › Impuestos › Retenciones del período.
--     sentido COMPRAS: retenciones efectuadas a proveedores (la empresa es el agente de retención).
--     sentido VENTAS: retenciones recibidas de clientes (la empresa es la retenida).
--   Cada archivo cargado es un lote (lote) que se puede revertir completo. Una constancia no se repite por empresa,
--   sentido e impuesto. Las retenciones de ventas se suman a las de recibos en la liquidación del IVA y del ISR; las de
--   compras, a las registradas en las facturas de compra (sin duplicar la misma constancia).
--   Solo crea la tabla; no cambia datos. Se puede ejecutar más de una vez.
set lock_timeout = '20s';

create table if not exists public.sat_retenciones_cargadas (
  id bigint generated always as identity primary key,
  organizacion_id bigint references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  periodo date not null check (extract(day from periodo) = 1),
  sentido text not null check (sentido in ('COMPRAS', 'VENTAS')),
  tipo text not null check (tipo in ('IVA', 'ISR')),
  constancia text,
  fecha date,
  nit text,
  nombre text,
  serie text,
  numero text,
  autorizacion text,
  base numeric(18, 2) not null default 0,
  porcentaje numeric(9, 4),
  monto numeric(18, 2) not null check (monto > 0),
  compra_id bigint references public.compras (id) on delete set null,
  lote uuid not null,
  archivo text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);
comment on table public.sat_retenciones_cargadas is 'Constancias de retención de IVA e ISR cargadas desde un archivo: COMPRAS (efectuadas a proveedores) y VENTAS (recibidas de clientes), por período fiscal.';
create unique index if not exists sat_retenciones_cargadas_unica on public.sat_retenciones_cargadas (localidad_id, sentido, tipo, constancia) where constancia is not null;
create index if not exists sat_retenciones_cargadas_periodo on public.sat_retenciones_cargadas (localidad_id, periodo);
create index if not exists sat_retenciones_cargadas_lote on public.sat_retenciones_cargadas (lote);
create index if not exists sat_retenciones_cargadas_compra on public.sat_retenciones_cargadas (compra_id);

drop trigger if exists sat_retenciones_cargadas_auditar on public.sat_retenciones_cargadas;
create trigger sat_retenciones_cargadas_auditar before insert or update on public.sat_retenciones_cargadas for each row execute function public.auditar();
alter table public.sat_retenciones_cargadas enable row level security;
drop policy if exists "sat_retenciones_cargadas: leer" on public.sat_retenciones_cargadas;
create policy "sat_retenciones_cargadas: leer" on public.sat_retenciones_cargadas for select to authenticated using (public.usuario_activo());
drop policy if exists "sat_retenciones_cargadas: crear" on public.sat_retenciones_cargadas;
create policy "sat_retenciones_cargadas: crear" on public.sat_retenciones_cargadas for insert to authenticated with check (public.puede_editar_catalogos());
drop policy if exists "sat_retenciones_cargadas: modificar" on public.sat_retenciones_cargadas;
create policy "sat_retenciones_cargadas: modificar" on public.sat_retenciones_cargadas for update to authenticated using (public.puede_editar_catalogos()) with check (public.puede_editar_catalogos());
drop policy if exists "sat_retenciones_cargadas: quitar" on public.sat_retenciones_cargadas;
create policy "sat_retenciones_cargadas: quitar" on public.sat_retenciones_cargadas for delete to authenticated using (public.puede_editar_catalogos());
grant select, insert, update, delete on public.sat_retenciones_cargadas to authenticated;

notify pgrst, 'reload schema';
select 'Retenciones cargadas (script 512) aplicado' as resultado;
