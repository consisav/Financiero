-- Script 458 · Import. y export.: catálogo de tipos de documento y documentos adjuntos de la exportación.
--   com_tipos_documento: tipos de documento clasificados por operación (IMPORTACIÓN, EXPORTACIÓN o AMBAS). Es la lista de
--     valores de los documentos adjuntos de la póliza de importación y de la exportación.
--   com_poliza_adjuntos: se agrega tipo_documento_id (la descripción guarda el nombre del tipo).
--   com_exportacion_adjuntos: documentos adjuntos de la exportación (numeral, tipo de documento y PDF en el bucket
--     privado «comercio-exterior», el mismo de la DUCA, con sus mismos permisos).
--   Requiere los scripts 156, 455 y 457. Se puede ejecutar más de una vez.
set lock_timeout = '20s';

create table if not exists public.com_tipos_documento (
  id bigint generated always as identity primary key,
  codigo integer not null unique check (codigo > 0),
  operacion text not null default 'IMPORTACIÓN' check (operacion in ('IMPORTACIÓN', 'EXPORTACIÓN', 'AMBAS')),
  nombre text not null check (btrim(nombre) <> ''),
  activo boolean not null default true,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);
comment on table public.com_tipos_documento is 'Tipos de documento de comercio exterior por operación: lista de valores de los documentos adjuntos de pólizas y exportaciones.';

insert into public.com_tipos_documento (codigo, operacion, nombre) values
  (1, 'IMPORTACIÓN', 'DUCA sin firma'),
  (2, 'IMPORTACIÓN', 'DUCA con firma'),
  (3, 'IMPORTACIÓN', 'DVA 351 resumida'),
  (4, 'IMPORTACIÓN', 'DVA 351 detallada'),
  (5, 'IMPORTACIÓN', 'Declaración completa'),
  (6, 'IMPORTACIÓN', 'Constancia de pagos aduanales'),
  (7, 'IMPORTACIÓN', 'Factura de trámites aduanales'),
  (8, 'EXPORTACIÓN', 'DUCA de exportación sin firma'),
  (9, 'EXPORTACIÓN', 'DUCA de exportación con firma'),
  (10, 'EXPORTACIÓN', 'Factura comercial de exportación'),
  (11, 'EXPORTACIÓN', 'Lista de empaque'),
  (12, 'EXPORTACIÓN', 'Certificado de origen'),
  (13, 'EXPORTACIÓN', 'Conocimiento de embarque (BL) o guía'),
  (14, 'EXPORTACIÓN', 'Certificado fitosanitario')
on conflict (codigo) do nothing;

-- Documentos de la póliza: tipo de documento del catálogo.
alter table public.com_poliza_adjuntos add column if not exists tipo_documento_id bigint references public.com_tipos_documento (id);
create index if not exists com_poliza_adjuntos_tipo on public.com_poliza_adjuntos (tipo_documento_id);

-- Documentos de la exportación.
create table if not exists public.com_exportacion_adjuntos (
  id bigint generated always as identity primary key,
  exportacion_id bigint not null references public.com_exportaciones (id) on delete cascade,
  numero integer not null check (numero > 0),
  tipo_documento_id bigint references public.com_tipos_documento (id),
  descripcion text not null check (btrim(descripcion) <> ''),
  pdf_ruta text, pdf_nombre text, pdf_tamano integer, pdf_subido_por text, pdf_subido_en timestamptz,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (exportacion_id, numero)
);
comment on table public.com_exportacion_adjuntos is 'Documentos adjuntos de una exportación: número, tipo de documento y PDF (bucket privado comercio-exterior).';
create index if not exists com_exportacion_adjuntos_tipo on public.com_exportacion_adjuntos (tipo_documento_id);

do $$
declare t text;
begin
  foreach t in array array['com_tipos_documento', 'com_exportacion_adjuntos'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: leer" on public.%I', t, t);
    execute format('create policy "%s: leer" on public.%I for select to authenticated using (true)', t, t);
    execute format('drop policy if exists "%s: crear" on public.%I', t, t);
    execute format('create policy "%s: crear" on public.%I for insert to authenticated with check (public.puede_editar_catalogos())', t, t);
    execute format('drop policy if exists "%s: modificar" on public.%I', t, t);
    execute format('create policy "%s: modificar" on public.%I for update to authenticated using (public.puede_editar_catalogos()) with check (public.puede_editar_catalogos())', t, t);
    execute format('drop policy if exists "%s: quitar" on public.%I', t, t);
    execute format('create policy "%s: quitar" on public.%I for delete to authenticated using (public.puede_editar_catalogos())', t, t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end;
$$;

notify pgrst, 'reload schema';
select 'Import. y export. · tipos de documento y adjuntos de la exportación instalados' as resultado;
