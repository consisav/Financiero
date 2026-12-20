-- 519 · Importaciones y exportaciones: parámetros generales por empresa.
-- Importación: gastos operativos, rentabilidad, descuento máximo después de la rentabilidad, base del cálculo,
-- prorrateo y seguro presunto. Exportación: gastos de operación, rentabilidad esperada, Incoterm, moneda y si
-- la empresa es exportadora calificada. Guatemala: IVA de importación y de exportación, fuente del tipo de
-- cambio, aduana por defecto y decimales del costo unitario. Se puede ejecutar más de una vez.
set lock_timeout = '20s';

create table if not exists public.com_parametros (
  localidad_id bigint primary key references public.localidades (id) on delete cascade,
  organizacion_id bigint references public.organizaciones (id) on delete cascade,
  imp_gastos_operativos_pct numeric(7, 3) not null default 0 check (imp_gastos_operativos_pct between 0 and 100),
  imp_rentabilidad_pct numeric(7, 3) not null default 0 check (imp_rentabilidad_pct between 0 and 1000),
  imp_descuento_max_pct numeric(7, 3) not null default 0 check (imp_descuento_max_pct between 0 and 100),
  imp_rentabilidad_base text not null default 'COSTO' check (imp_rentabilidad_base in ('COSTO', 'VENTA')),
  imp_metodo_prorrateo text not null default 'VALOR' check (imp_metodo_prorrateo in ('VALOR', 'PESO', 'CANTIDAD')),
  imp_seguro_presunto_pct numeric(7, 3) not null default 0 check (imp_seguro_presunto_pct between 0 and 100),
  exp_gastos_operacion_pct numeric(7, 3) not null default 0 check (exp_gastos_operacion_pct between 0 and 100),
  exp_rentabilidad_pct numeric(7, 3) not null default 0 check (exp_rentabilidad_pct between 0 and 1000),
  exp_incoterm text default 'FOB',
  exp_moneda text not null default 'USD',
  exp_calificado boolean not null default false,
  iva_importacion_pct numeric(7, 3) not null default 12 check (iva_importacion_pct between 0 and 100),
  iva_exportacion_pct numeric(7, 3) not null default 0 check (iva_exportacion_pct between 0 and 100),
  tipo_cambio_fuente text not null default 'BANGUAT' check (tipo_cambio_fuente in ('BANGUAT', 'MANUAL')),
  aduana_id bigint references public.com_aduanas (id) on delete set null,
  decimales_costo integer not null default 4 check (decimales_costo in (2, 4)),
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);
comment on table public.com_parametros is 'Parámetros generales de importaciones y exportaciones por empresa (localidad).';

alter table public.com_parametros enable row level security;
drop trigger if exists com_parametros_auditar on public.com_parametros;
create trigger com_parametros_auditar before insert or update on public.com_parametros for each row execute function public.auditar();
drop policy if exists "com_parametros: leer" on public.com_parametros;
create policy "com_parametros: leer" on public.com_parametros for select to authenticated using (true);
drop policy if exists "com_parametros: crear" on public.com_parametros;
create policy "com_parametros: crear" on public.com_parametros for insert to authenticated with check (public.puede_editar_catalogos());
drop policy if exists "com_parametros: modificar" on public.com_parametros;
create policy "com_parametros: modificar" on public.com_parametros for update to authenticated using (public.puede_editar_catalogos()) with check (public.puede_editar_catalogos());
drop policy if exists "com_parametros: quitar" on public.com_parametros;
create policy "com_parametros: quitar" on public.com_parametros for delete to authenticated using (public.puede_editar_catalogos());

notify pgrst, 'reload schema';
select 'Importaciones y exportaciones · parámetros generales aplicado' as resultado;
