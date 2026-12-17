-- Script 455 · Importaciones: la DUCA de la póliza (PDF adjunto, datos procesados y etapas aduaneras).
--   com_ducas: una por póliza de importación (o por exportación): el PDF en el bucket privado «comercio-exterior»,
--     quién la confirmó, el contenido procesado (jsonb: partes, aduanas, valores, tributos, mercancías, documentos de soporte)
--     y la etapa actual con el resultado del selectivo.
--   com_duca_etapas: historial de etapas (elaborada, transmitida, aceptada, tributos pagados, selectivo, verificación,
--     levante, retirada; también retenida, rechazada y anulada) con fecha, nota y usuario.
--   Va en tablas propias para que las etapas sigan avanzando aunque la póliza ya esté liquidada o ingresada.
--   Requiere el script 156 (Importaciones y exportaciones). Se puede ejecutar más de una vez.
set lock_timeout = '20s';

create table if not exists public.com_ducas (
  id bigint generated always as identity primary key,
  poliza_id bigint unique references public.com_polizas (id) on delete cascade,
  exportacion_id bigint unique references public.com_exportaciones (id) on delete cascade,
  pdf_ruta text, pdf_nombre text, pdf_tamano integer, pdf_subido_por text, pdf_subido_en timestamptz,
  confirmada_por text, confirmada_en timestamptz,
  datos jsonb, procesada_por text, procesada_en timestamptz,
  etapa text not null default 'ELABORADA' check (etapa in ('ELABORADA', 'TRANSMITIDA', 'ACEPTADA', 'PAGADA', 'SELECTIVO', 'VERIFICACION', 'LEVANTE', 'RETIRADA', 'RETENIDA', 'RECHAZADA', 'ANULADA')),
  selectivo text check (selectivo in ('VERDE', 'ROJO')),
  fecha_aceptacion date, fecha_vencimiento date,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  check ((poliza_id is null) <> (exportacion_id is null))
);
comment on table public.com_ducas is 'DUCA de una póliza de importación o de una exportación: PDF adjunto, confirmación, contenido procesado y etapa aduanera.';
comment on column public.com_ducas.pdf_ruta is 'Ruta del PDF en el bucket privado comercio-exterior.';
comment on column public.com_ducas.datos is 'Contenido de la DUCA procesado desde el PDF (partes, aduanas, valores, tributos, mercancías y documentos de soporte).';

create table if not exists public.com_duca_etapas (
  id bigint generated always as identity primary key,
  duca_id bigint not null references public.com_ducas (id) on delete cascade,
  etapa text not null check (etapa in ('ELABORADA', 'TRANSMITIDA', 'ACEPTADA', 'PAGADA', 'SELECTIVO', 'VERIFICACION', 'LEVANTE', 'RETIRADA', 'RETENIDA', 'RECHAZADA', 'ANULADA')),
  selectivo text check (selectivo in ('VERDE', 'ROJO')),
  fecha date not null default current_date,
  nota text,
  usuario text,
  creado_en timestamptz not null default now()
);
create index if not exists com_duca_etapas_duca on public.com_duca_etapas (duca_id, fecha, id);
comment on table public.com_duca_etapas is 'Historial de etapas de la DUCA con su fecha, nota y usuario.';

-- Usuario de cada etapa y etapa actual de la DUCA (con el resultado del selectivo).
create or replace function public.com_duca_etapa() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.usuario := coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), new.usuario, 'SISTEMA');
  end if;
  return new;
end;
$$;
drop trigger if exists com_duca_etapas_preparar on public.com_duca_etapas;
create trigger com_duca_etapas_preparar before insert on public.com_duca_etapas for each row execute function public.com_duca_etapa();

create or replace function public.com_duca_actualizar() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_id bigint := coalesce(new.duca_id, old.duca_id); u record;
begin
  select etapa, selectivo into u from public.com_duca_etapas where duca_id = v_id order by fecha desc, id desc limit 1;
  update public.com_ducas d set etapa = coalesce(u.etapa, 'ELABORADA'),
    selectivo = coalesce((select e.selectivo from public.com_duca_etapas e where e.duca_id = v_id and e.selectivo is not null order by e.fecha desc, e.id desc limit 1), null)
  where d.id = v_id;
  return null;
end;
$$;
drop trigger if exists com_duca_etapas_actualizar on public.com_duca_etapas;
create trigger com_duca_etapas_actualizar after insert or update or delete on public.com_duca_etapas for each row execute function public.com_duca_actualizar();

-- Auditoría, permisos (los mismos de Importaciones) y bucket privado del PDF.
drop trigger if exists com_ducas_auditar on public.com_ducas;
create trigger com_ducas_auditar before insert or update on public.com_ducas for each row execute function public.auditar();
do $$
declare t text;
begin
  foreach t in array array['com_ducas', 'com_duca_etapas'] loop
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
revoke execute on function public.com_duca_etapa() from public, anon, authenticated;
revoke execute on function public.com_duca_actualizar() from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comercio-exterior', 'comercio-exterior', false, 15728640, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "comercio exterior pdf: leer" on storage.objects;
create policy "comercio exterior pdf: leer" on storage.objects for select to authenticated
  using (bucket_id = 'comercio-exterior' and public.usuario_activo());
drop policy if exists "comercio exterior pdf: subir" on storage.objects;
create policy "comercio exterior pdf: subir" on storage.objects for insert to authenticated
  with check (bucket_id = 'comercio-exterior' and public.puede_editar_catalogos());
drop policy if exists "comercio exterior pdf: cambiar" on storage.objects;
create policy "comercio exterior pdf: cambiar" on storage.objects for update to authenticated
  using (bucket_id = 'comercio-exterior' and public.puede_editar_catalogos()) with check (bucket_id = 'comercio-exterior' and public.puede_editar_catalogos());
drop policy if exists "comercio exterior pdf: quitar" on storage.objects;
create policy "comercio exterior pdf: quitar" on storage.objects for delete to authenticated
  using (bucket_id = 'comercio-exterior' and public.puede_editar_catalogos());

notify pgrst, 'reload schema';
select 'Importaciones · DUCA de la póliza (PDF, contenido procesado y etapas) aplicado' as resultado;
