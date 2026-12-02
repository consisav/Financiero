-- Script 381 · parte 1 de 4 · (misma estructura del script 380) Organización 10 (CONSISAV): datos de «Facturas Cargadas Consisav en otro Servidor» (otro servidor del sistema anterior;
--   sus empresas 25, 26 y 24 son las empresas 1, 2 y 3 de la organización 10; las facturas emitidas son de otra empresa de la organización, que se ubica por su NIT).
--   Estructura: columnas nuevas, tablas de carga (se llenan con las partes siguientes y la última las borra) y la función que ubica cada empresa.
--   Sin datos de personas ni de empresas: se sube al repositorio.
set lock_timeout = '20s';

-- Columnas nuevas (vienen con datos en CON_CAJAS y no existían).
alter table public.cajas_chicas add column if not exists transaccion_anterior integer;
alter table public.cajas_chicas add column if not exists estado_anterior text;
alter table public.cajas_chicas add column if not exists cuenta_caja_anterior text;
alter table public.cajas_chicas add column if not exists centro_costo_anterior text;
alter table public.cajas_chicas add column if not exists centro_alterno_anterior text;
-- Subcajas que se crean al migrar (CON_SUBCAJAS no vino en estos archivos).
alter table public.caja_periodos add column if not exists creada_al_migrar boolean;
-- Columnas de los scripts 263, 264, 328 y 330 (por si faltan).
alter table public.cargas_sat add column if not exists archivo_anterior integer;
alter table public.cargas_sat add column if not exists usuario_anterior text;
alter table public.cargas_sat add column if not exists fecha_anterior timestamp;
alter table public.cargas_sat add column if not exists columnas_ad_anterior text;
alter table public.cargas_sat add column if not exists origen_anterior text;
alter table public.cargas_sat add column if not exists tipo_carga text not null default 'COMPRAS';
alter table public.cargas_sat add column if not exists facturas_generadas boolean;
alter table public.cargas_sat add column if not exists caja_anterior integer;
alter table public.cargas_sat add column if not exists subcaja_anterior integer;
alter table public.cargas_sat add column if not exists preferencia_letra_anterior text;
create unique index if not exists cargas_sat_archivo_anterior_tipo on public.cargas_sat (localidad_id, tipo_carga, archivo_anterior) where archivo_anterior is not null;
alter table public.carga_sat_lineas add column if not exists fecha_emision_anterior text;
alter table public.carga_sat_lineas add column if not exists otras_cargas_anterior text;
create table if not exists public.carga_sat_ventas_lineas (like public.carga_sat_lineas including defaults including identity including constraints);
alter table public.carga_sat_ventas_lineas add column if not exists otras_cargas_anterior text;
create unique index if not exists carga_sat_ventas_lineas_autorizacion on public.carga_sat_ventas_lineas (localidad_id, numero_autorizacion);

-- Tablas de carga.
create table if not exists public.mig380_cajas (loc int, caja int, nombre text, descripcion text, responsable text, usuario text, monto numeric, transaccion int, estado text, tipo text,
  cuenta_caja text, version int, usuario_liquida text, centro text, centro_alterno text, tipo_movimiento text, carga_masiva boolean);
create table if not exists public.mig380_archivos (tipo text, loc int, archivo int, nombre text, fecha timestamp, usuario text, caja int, subcaja int, columnas_ad text, generadas boolean, preferencia text);
create table if not exists public.mig380_lineas (tipo text, loc int, archivo int, linea int, fecha_emision text, otras text, autorizacion text, tipo_dte text, serie text, numero text, nit text,
  nombre_emisor text, clas_emisor text, exportacion text, cod_estab text, nombre_estab text, id_receptor text, nombre_receptor text, nit_cert text, nombre_cert text, estado text, moneda text,
  gran_total numeric, iva numeric, anulada text, fecha_anulada text, petroleo numeric, turismo_hosp numeric, turismo_pasaje numeric, timbre numeric, bomberos numeric, tasa_municipal numeric,
  bebidas_alcohol numeric, tabaco numeric, cemento numeric, bebidas_no_alcohol numeric, tarifa_portuaria numeric, observaciones text);
create table if not exists public.mig380_movimientos (loc int, caja int, subcaja int, movimiento int, documento text, serie text, tipo_doc int, fecha_doc timestamp, proveedor int, nit text,
  nombre text, autorizacion text, valor numeric, descripcion text, clasif int, moneda_int int, cambio numeric, pct_iva numeric, usuario text, f_ingreso timestamp, anticipo boolean,
  valor_retencion numeric, exento numeric, propina numeric, calcular_retencion boolean, pct_retencion numeric, total_factura numeric, cuenta text, version int, timbre numeric,
  gal_super numeric, gal_regular numeric, gal_diesel numeric, inguat numeric, tipo_factura text, tipo_gasto text, persona_gasto text, f_presentacion timestamp);
do $$
declare t text;
begin
  foreach t in array array['mig380_cajas', 'mig380_archivos', 'mig380_lineas', 'mig380_movimientos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('truncate public.%I', t);
  end loop;
end;
$$;

-- Empresa de la organización 10: la del correlativo indicado si su NIT coincide (o no tiene NIT); si no, la única con ese NIT.
create or replace function public.mig380_localidad(p_correlativo int, p_nit text) returns bigint
language plpgsql set search_path = '' as $fn$
declare v_org bigint; v_id bigint; v_nit text; v_n int; v_nombre text;
begin
  select id into v_org from public.organizaciones where codigo::text = '10';
  if v_org is null then raise exception 'No existe la organización 10.'; end if;
  if p_correlativo is not null then
    select id, regexp_replace(upper(coalesce(nit, '')), '[^0-9K]', '', 'g'), nombre_comercial into v_id, v_nit, v_nombre
    from public.localidades where organizacion_id = v_org and correlativo = p_correlativo;
    if v_id is not null and (v_nit = '' or v_nit = p_nit) then return v_id; end if;
  end if;
  select count(*), min(id) into v_n, v_id from public.localidades where organizacion_id = v_org and regexp_replace(upper(coalesce(nit, '')), '[^0-9K]', '', 'g') = p_nit;
  if v_n = 1 then return v_id; end if;
  raise exception 'No encuentro en la organización 10 la empresa % con NIT % (%). Revisa el NIT de sus empresas (Organizaciones) y ejecuta de nuevo.',
    coalesce('10-0' || p_correlativo, 'de las facturas emitidas'), p_nit,
    case when v_n > 1 then v_n || ' empresas tienen ese NIT' when v_id is null and p_correlativo is not null and v_nombre is null then 'la empresa no existe'
         else 'la empresa ' || coalesce(v_nombre, '') || ' tiene otro NIT y ninguna tiene este' end;
end;
$fn$;
revoke execute on function public.mig380_localidad(int, text) from public, anon, authenticated;

notify pgrst, 'reload schema';
