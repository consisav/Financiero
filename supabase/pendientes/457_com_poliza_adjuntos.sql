-- Script 457 · Importaciones: documentos adjuntos de la póliza (además de la DUCA).
--   com_poliza_adjuntos: varios documentos por póliza (factura del exterior, BL o guía, certificado de origen, permisos,
--     facturas de gastos, etc.), cada uno con su número correlativo, la descripción y el PDF en el bucket privado
--     «comercio-exterior» (el mismo de la DUCA, con sus mismos permisos).
--   Requiere los scripts 156 (Importaciones y exportaciones) y 455 (DUCA). Se puede ejecutar más de una vez.
set lock_timeout = '20s';

create table if not exists public.com_poliza_adjuntos (
  id bigint generated always as identity primary key,
  poliza_id bigint not null references public.com_polizas (id) on delete cascade,
  numero integer not null check (numero > 0),
  descripcion text not null check (btrim(descripcion) <> ''),
  pdf_ruta text, pdf_nombre text, pdf_tamano integer, pdf_subido_por text, pdf_subido_en timestamptz,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (poliza_id, numero)
);
comment on table public.com_poliza_adjuntos is 'Documentos adjuntos de una póliza de importación: número, descripción y PDF (bucket privado comercio-exterior).';
create index if not exists com_poliza_adjuntos_poliza on public.com_poliza_adjuntos (poliza_id, numero);

drop trigger if exists com_poliza_adjuntos_auditar on public.com_poliza_adjuntos;
create trigger com_poliza_adjuntos_auditar before insert or update on public.com_poliza_adjuntos for each row execute function public.auditar();

alter table public.com_poliza_adjuntos enable row level security;
drop policy if exists "com_poliza_adjuntos: leer" on public.com_poliza_adjuntos;
create policy "com_poliza_adjuntos: leer" on public.com_poliza_adjuntos for select to authenticated using (true);
drop policy if exists "com_poliza_adjuntos: crear" on public.com_poliza_adjuntos;
create policy "com_poliza_adjuntos: crear" on public.com_poliza_adjuntos for insert to authenticated with check (public.puede_editar_catalogos());
drop policy if exists "com_poliza_adjuntos: modificar" on public.com_poliza_adjuntos;
create policy "com_poliza_adjuntos: modificar" on public.com_poliza_adjuntos for update to authenticated using (public.puede_editar_catalogos()) with check (public.puede_editar_catalogos());
drop policy if exists "com_poliza_adjuntos: quitar" on public.com_poliza_adjuntos;
create policy "com_poliza_adjuntos: quitar" on public.com_poliza_adjuntos for delete to authenticated using (public.puede_editar_catalogos());
grant select, insert, update, delete on public.com_poliza_adjuntos to authenticated;

notify pgrst, 'reload schema';
select 'Importaciones · documentos adjuntos de la póliza instalados' as resultado;
