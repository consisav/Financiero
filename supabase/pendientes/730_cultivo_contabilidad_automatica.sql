-- 730 · Cultivo de Tomate: contabilidad automática por etapa. Necesita el 728 y el 729. Se puede repetir.
--   Gastos, pagos, inversión, depreciación, ingresos, cobros y cierre del lote generan su póliza al guardarse, con la cuenta de cada etapa.
--   Exportación: los gastos del embarque se reparten a sus lotes por kilos; su factura en dólares, su cobro y el diferencial cambiario se contabilizan y quedan también en Comercio exterior.
--   Lo pagado o cobrado por banco entra también a Caja y Bancos. Lo que ya se registró en Compras, Nóminas o Facturación solo se traslada: no se duplica.
--   La operación nunca se detiene: si falta una cuenta o el mes está cerrado queda pendiente con su motivo. Los lotes de ejemplo no se contabilizan.
set lock_timeout = '20s';

-- ---------- 1. Tablas y columnas ----------
alter table public.cul_parametros add column if not exists contabiliza_auto boolean not null default true, add column if not exists iva_pct numeric(5,2) not null default 12 check (iva_pct between 0 and 50);
-- Cuenta por concepto y etapa: la etapa 0 es la general y se usa cuando la etapa no tiene la suya.
alter table public.cul_cuentas add column if not exists etapa integer not null default 0 check (etapa between 0 and 8);
alter table public.cul_cuentas drop constraint if exists cul_cuentas_localidad_id_concepto_key;
create unique index if not exists cul_cuentas_concepto_etapa_idx on public.cul_cuentas (localidad_id, concepto, etapa);

create table if not exists public.cul_documentos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  tipo text not null check (tipo in ('GASTO', 'INVERSIÓN')), fecha date not null, lote_id bigint references public.cul_lotes(id) on delete cascade, etapa integer check (etapa between 1 and 8), rubro text not null, descripcion text not null,
  finca_id bigint references public.cul_fincas(id) on delete set null, embarque_id bigint references public.cul_embarques(id) on delete cascade, clase text, modulo text not null default 'GASTO', com_gasto_id bigint references public.com_exportacion_gastos(id) on delete set null,
  proveedor text, documento text, forma text not null check (forma in ('TRASLADO', 'CONTADO', 'CRÉDITO')), medio text check (medio in ('EFECTIVO', 'CHEQUE', 'TRANSFERENCIA')), cuenta_bancaria_id bigint references public.cuentas_bancarias(id), referencia text, vence date,
  base numeric(14,2) not null check (base >= 0), iva numeric(14,2) not null default 0 check (iva >= 0), total numeric(14,2) generated always as (base + iva) stored,
  vida_meses integer check (vida_meses between 1 and 600), residual numeric(14,2) not null default 0 check (residual >= 0), movimiento_id bigint references public.movimientos_bancarios(id),
  estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text);
create table if not exists public.cul_pagos (
  id bigint generated always as identity primary key, organizacion_id bigint not null references public.organizaciones(id), localidad_id bigint not null references public.localidades(id),
  documento_id bigint references public.cul_documentos(id) on delete cascade, venta_id bigint references public.cul_ventas(id) on delete cascade, embarque_id bigint references public.cul_embarques(id) on delete cascade, fecha date not null, valor numeric(14,2) not null check (valor > 0),
  aplicado numeric(14,2) not null check (aplicado > 0), valor_me numeric(14,2), tipo_cambio numeric(12,6), com_cobro_id bigint references public.com_exportacion_cobros(id) on delete set null,
  medio text not null check (medio in ('EFECTIVO', 'CHEQUE', 'TRANSFERENCIA')), cuenta_bancaria_id bigint references public.cuentas_bancarias(id), referencia text, movimiento_id bigint references public.movimientos_bancarios(id),
  estado text not null default 'VIGENTE' check (estado in ('VIGENTE', 'ANULADO')), motivo_anulacion text, check (num_nonnulls(documento_id, venta_id, embarque_id) = 1));
-- Factura de exportación: una por embarque, en la moneda del cliente.
alter table public.cul_embarques add column if not exists factura text, add column if not exists factura_fecha date, add column if not exists factura_estado text check (factura_estado in ('VIGENTE', 'ANULADA')), add column if not exists factura_forma text check (factura_forma in ('CRÉDITO', 'FACTURADA')), add column if not exists moneda text not null default 'USD',
  add column if not exists tipo_cambio numeric(12,6), add column if not exists valor_me numeric(14,2), add column if not exists valor_q numeric(14,2), add column if not exists vence date, add column if not exists incoterm text, add column if not exists duca text, add column if not exists exportacion_propia boolean not null default false;
comment on table public.cul_documentos is 'Gastos e inversiones del cultivo con su forma de pago. El gasto se reparte en cul_costos por lote y etapa.';
comment on table public.cul_pagos is 'Pagos de gastos e inversiones al crédito y cobros de ventas al crédito.';
alter table public.cul_costos add column if not exists documento_id bigint references public.cul_documentos(id) on delete cascade;
alter table public.cul_costos drop constraint if exists cul_costos_rubro_check;
alter table public.cul_costos drop constraint if exists cul_costos_origen_check;
alter table public.cul_costos add constraint cul_costos_origen_check check (origen in ('MANUAL', 'LABOR', 'APLICACIÓN', 'DEPRECIACIÓN'));
alter table public.cul_ventas add column if not exists etapa integer, add column if not exists iva numeric(14,2) not null default 0 check (iva >= 0), add column if not exists forma text not null default 'CRÉDITO' check (forma in ('CONTADO', 'CRÉDITO', 'FACTURADA')),
  add column if not exists medio text check (medio in ('EFECTIVO', 'CHEQUE', 'TRANSFERENCIA')), add column if not exists cuenta_bancaria_id bigint references public.cuentas_bancarias(id), add column if not exists referencia text, add column if not exists vence date, add column if not exists movimiento_id bigint references public.movimientos_bancarios(id),
  add column if not exists embarque_id bigint references public.cul_embarques(id) on delete cascade, add column if not exists inv_movimiento_id bigint;

do $$
declare t text; c text;
begin
  foreach t in array array['cul_documentos', 'cul_pagos'] loop
    foreach c in array array['creado_por uuid', 'creado_por_nombre text', 'creado_en timestamptz default now()', 'modificado_por uuid', 'modificado_por_nombre text', 'modificado_en timestamptz'] loop execute format('alter table public.%I add column if not exists %s', t, c); end loop;
    execute format('drop trigger if exists %I on public.%I', t || '_auditar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.auditar()', t || '_auditar', t);
    execute format('drop trigger if exists %I on public.%I', t || '_a_preparar', t); execute format('create trigger %I before insert or update on public.%I for each row execute function public.cul_preparar()', t || '_a_preparar', t);
    execute format('alter table public.%I enable row level security', t); execute format('revoke all on public.%I from anon, authenticated', t); execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || ': leer', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.usuario_activo()) and organizacion_id = any ((select public.cul_organizaciones())::bigint[]))', t || ': leer', t);
  end loop;
end $$;
create index if not exists cul_documentos_loc_idx on public.cul_documentos (localidad_id, fecha);
create index if not exists cul_documentos_lote_idx on public.cul_documentos (lote_id);
create index if not exists cul_documentos_banco_idx on public.cul_documentos (cuenta_bancaria_id);
create index if not exists cul_documentos_mov_idx on public.cul_documentos (movimiento_id);
create index if not exists cul_documentos_finca_idx on public.cul_documentos (finca_id);
create index if not exists cul_documentos_embarque_idx on public.cul_documentos (embarque_id);
create index if not exists cul_documentos_comgasto_idx on public.cul_documentos (com_gasto_id);
create index if not exists cul_pagos_embarque_idx on public.cul_pagos (embarque_id);
create index if not exists cul_pagos_comcobro_idx on public.cul_pagos (com_cobro_id);
create index if not exists cul_ventas_embarque_idx on public.cul_ventas (embarque_id);
create index if not exists cul_pagos_loc_idx on public.cul_pagos (localidad_id, fecha);
create index if not exists cul_pagos_doc_idx on public.cul_pagos (documento_id);
create index if not exists cul_pagos_venta_idx on public.cul_pagos (venta_id);
create index if not exists cul_pagos_banco_idx on public.cul_pagos (cuenta_bancaria_id);
create index if not exists cul_pagos_mov_idx on public.cul_pagos (movimiento_id);
create index if not exists cul_costos_documento_idx on public.cul_costos (documento_id);
create index if not exists cul_ventas_banco_idx on public.cul_ventas (cuenta_bancaria_id);
create index if not exists cul_ventas_mov_idx on public.cul_ventas (movimiento_id);
create index if not exists partidas_generadas_ref_idx on public.partidas_generadas (localidad_id, origen, referencia_id);

-- Conceptos que llevan cuenta contable.
create or replace function public.cul_conceptos_int() returns text[] language sql immutable set search_path = '' as $f$
  select array['CULTIVO EN PROCESO', 'PRODUCTO COSECHADO', 'COSTO DE VENTA', 'MANO DE OBRA', 'INSUMOS', 'MATERIAL DE SIEMBRA', 'FITOSANITARIOS', 'FERTILIZANTES', 'SANITIZACIÓN E INOCUIDAD', 'RIEGO Y ENERGÍA', 'EMPAQUE', 'TRANSPORTE', 'EXPORTACIÓN', 'OTROS', 'DEPRECIACIÓN', 'CAJA', 'CUENTAS POR PAGAR', 'CUENTAS POR COBRAR', 'IVA POR COBRAR', 'IVA POR PAGAR', 'VENTAS DE TOMATE', 'VENTAS DE EXPORTACIÓN', 'DIFERENCIAL CAMBIARIO',
    'INVERSIÓN · ESTRUCTURAS', 'INVERSIÓN · SISTEMA DE RIEGO', 'INVERSIÓN · MAQUINARIA Y EQUIPO', 'INVERSIÓN · OTROS ACTIVOS', 'DEPRECIACIÓN ACUMULADA'];
$f$;
create or replace function public.cul_rubros_int() returns text[] language sql immutable set search_path = '' as $f$ select array['MANO DE OBRA', 'INSUMOS', 'MATERIAL DE SIEMBRA', 'FITOSANITARIOS', 'FERTILIZANTES', 'SANITIZACIÓN E INOCUIDAD', 'RIEGO Y ENERGÍA', 'DEPRECIACIÓN', 'EMPAQUE', 'TRANSPORTE', 'EXPORTACIÓN', 'OTROS'] $f$;
create or replace function public.cul_catalogos_base(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); n integer := 0; k integer;
begin
  perform public.cul_exige(v_org);
  insert into public.cul_parametros (organizacion_id, localidad_id) values (v_org, p_loc) on conflict (localidad_id) do nothing; get diagnostics k = row_count; n := n + k;
  insert into public.cul_cuentas (organizacion_id, localidad_id, concepto, etapa) select v_org, p_loc, x, 0 from unnest(public.cul_conceptos_int()) x on conflict (localidad_id, concepto, etapa) do nothing; get diagnostics k = row_count; n := n + k;
  insert into public.cul_etapas (organizacion_id, localidad_id, numero, nombre, corto, dia_inicio, dia_fin, temp_min, temp_max, ph_min, ph_max, hum_min, hum_max, presupuesto_m2)
  select v_org, p_loc, x.* from (values
    (1, 'BANDEJA O ENRAIZAMIENTO', 'BANDEJA', -35, -15, 18, 27, 5.5, 6.5, 75, 90, 2.80), (2, 'PREPARACIÓN DEL TERRENO', 'TERRENO', -15, 0, 10, 35, 6.0, 6.5, 40, 90, 7.60),
    (3, 'TRASPLANTE', 'TRASPLANTE', 0, 7, 15, 27, 6.0, 6.5, 60, 80, 1.80), (4, 'CRECIMIENTO VEGETATIVO', 'VEGETATIVO', 7, 35, 13, 30, 6.0, 6.5, 60, 75, 6.40),
    (5, 'FLORACIÓN Y CUAJADO', 'FLORACIÓN', 35, 50, 10, 35, 6.0, 6.5, 60, 75, 4.80), (6, 'FRUCTIFICACIÓN Y MADURACIÓN', 'FRUCTIFICACIÓN', 50, 85, 12, 32, 6.0, 6.5, 55, 75, 5.80),
    (7, 'COSECHA', 'COSECHA', 85, 120, 12, 32, 6.0, 6.5, 50, 75, 5.20), (8, 'POSCOSECHA Y ENVÍO', 'POSCOSECHA', 120, 127, 10, 27, 6.0, 6.5, 50, 95, 3.60)) x on conflict (localidad_id, numero) do nothing; get diagnostics k = row_count; n := n + k;
  if not exists (select 1 from public.cul_labores_base where localidad_id = p_loc) then
    insert into public.cul_labores_base (organizacion_id, localidad_id, etapa, ruta, dia, nombre, tipo) select v_org, p_loc, x.* from (values
      (1, 'SEMILLA', -35, 'SEMBRAR EN BANDEJAS CON SUSTRATO LIMPIO', 'LABOR'), (1, 'SEMILLA', -25, 'REVISAR GERMINACIÓN (7 A 14 DÍAS, 20 A 25 °C)', 'REVISIÓN'), (1, 'SEMILLA', -20, 'FERTILIZAR Y CLASIFICAR PLÁNTULAS', 'NUTRICIÓN'), (1, 'SEMILLA', -3, 'ENDURECER PLÁNTULAS: 3 A 6 HOJAS VERDADERAS', 'REVISIÓN'),
      (1, 'ESQUEJE', -30, 'ELEGIR PLANTA MADRE SANA Y LIBRE DE VIRUS', 'REVISIÓN'), (1, 'ESQUEJE', -30, 'CORTAR BROTES DE 10 A 15 CM CON HERRAMIENTA DESINFECTADA', 'LABOR'), (1, 'ESQUEJE', -30, 'APLICAR ENRAIZADOR Y SEMBRAR EN BANDEJA', 'LABOR'), (1, 'ESQUEJE', -22, 'REVISAR HUMEDAD Y RAÍZ EN EL MICROTÚNEL', 'REVISIÓN'), (1, 'ESQUEJE', -5, 'ACLIMATAR LOS PILONES', 'LABOR'),
      (2, 'AMBAS', -15, 'ANALIZAR EL SUELO Y PREPARAR CAMELLONES', 'LABOR'), (2, 'AMBAS', -12, 'CORREGIR PH Y APLICAR ENMIENDA', 'NUTRICIÓN'), (2, 'AMBAS', -10, 'INSTALAR CINTA DE RIEGO Y ACOLCHADO', 'LABOR'), (2, 'AMBAS', -3, 'PROBAR EL RIEGO Y DESINFECTAR', 'RIEGO'),
      (3, 'AMBAS', 0, 'TRASPLANTAR EN HORAS FRESCAS', 'TRASPLANTE'), (3, 'AMBAS', 1, 'RIEGO DE ASIENTO SIN ENCHARCAR', 'RIEGO'), (3, 'AMBAS', 5, 'REPONER PLANTAS PERDIDAS', 'LABOR'),
      (4, 'AMBAS', 10, 'COLOCAR TUTORES O RAFIA', 'LABOR'), (4, 'AMBAS', 14, 'PRIMERA PODA DE BROTES LATERALES', 'LABOR'), (4, 'AMBAS', 15, 'FERTIRRIEGO DE CRECIMIENTO', 'NUTRICIÓN'), (4, 'AMBAS', 21, 'SEGUNDA PODA Y DESHOJE BAJO', 'LABOR'), (4, 'AMBAS', 28, 'TERCERA PODA Y AMARRE', 'LABOR'), (4, 'AMBAS', 30, 'AJUSTAR FERTIRRIEGO SEGÚN ANÁLISIS', 'NUTRICIÓN'),
      (5, 'AMBAS', 35, 'FAVORECER LA POLINIZACIÓN', 'LABOR'), (5, 'AMBAS', 38, 'APLICAR CALCIO Y BORO', 'NUTRICIÓN'), (5, 'AMBAS', 42, 'DESPUNTAR RACIMOS', 'LABOR'), (5, 'AMBAS', 46, 'CONTAR RACIMOS Y CUAJADO', 'REVISIÓN'),
      (6, 'AMBAS', 52, 'ACLAREO DE FRUTOS', 'LABOR'), (6, 'AMBAS', 60, 'SUBIR POTASIO EN EL FERTIRRIEGO', 'NUTRICIÓN'), (6, 'AMBAS', 70, 'VIGILAR PUDRICIÓN APICAL', 'REVISIÓN'), (6, 'AMBAS', 80, 'ESTIMAR LA COSECHA Y AVISAR AL COMPRADOR', 'REVISIÓN'),
      (7, 'AMBAS', 85, 'PRIMER CORTE: REVISAR COLOR Y CARENCIA', 'COSECHA'), (7, 'AMBAS', 92, 'SEGUNDO CORTE', 'COSECHA'), (7, 'AMBAS', 99, 'TERCER CORTE', 'COSECHA'), (7, 'AMBAS', 106, 'CUARTO CORTE', 'COSECHA'), (7, 'AMBAS', 113, 'QUINTO CORTE', 'COSECHA'),
      (8, 'AMBAS', 120, 'PREENFRIAR Y CLASIFICAR', 'ENVÍO'), (8, 'AMBAS', 121, 'EMPACAR Y PALETIZAR', 'ENVÍO'), (8, 'AMBAS', 122, 'TRAMITAR CERTIFICADO FITOSANITARIO (MAGA)', 'ENVÍO'), (8, 'AMBAS', 123, 'EMITIR FACTURA Y DUCA', 'ENVÍO'), (8, 'AMBAS', 125, 'DESPACHAR EN TRANSPORTE REFRIGERADO', 'ENVÍO'), (8, 'AMBAS', 126, 'RETIRAR RASTROJO Y CERRAR EL LOTE', 'LABOR')) x; get diagnostics k = row_count; n := n + k;
  end if;
  insert into public.cul_variedades (organizacion_id, localidad_id, codigo, nombre, tipo, habito, densidad, rinde_campo, rinde_macro, rinde_inver, precio_kg)
  select v_org, p_loc, x.* from (values (1, 'MANZANO', 'MANZANO', 'INDETERMINADO', 2.2, 6.0, 9.5, 12.0, 6.00), (2, 'SALADETTE', 'SALADETTE', 'DETERMINADO', 2.4, 6.5, 9.0, 11.0, 5.00), (3, 'CHERRY', 'CHERRY', 'INDETERMINADO', 2.5, 3.0, 5.0, 7.0, 12.00)) x on conflict (localidad_id, codigo) do nothing; get diagnostics k = row_count; n := n + k;
  insert into public.cul_plagas (organizacion_id, localidad_id, codigo, nombre, tipo, umbral, unidad)
  select v_org, p_loc, x.* from (values (1, 'MOSCA BLANCA', 'PLAGA', 4, 'ADULTOS POR PLANTA'), (2, 'TRIPS', 'PLAGA', 3, 'POR FLOR'), (3, 'MINADOR', 'PLAGA', 3, 'MINAS POR HOJA'), (4, 'TIZÓN TARDÍO', 'ENFERMEDAD', 1, '% DE PLANTAS'), (5, 'TIZÓN TEMPRANO', 'ENFERMEDAD', 2, '% DE PLANTAS'), (6, 'VIROSIS', 'ENFERMEDAD', 1, '% DE PLANTAS'), (7, 'PUDRICIÓN APICAL', 'FISIOLÓGICO', 3, '% DE FRUTOS')) x on conflict (localidad_id, codigo) do nothing; get diagnostics k = row_count; n := n + k;
  if not exists (select 1 from public.cul_requisitos where localidad_id = p_loc) then
    insert into public.cul_requisitos (organizacion_id, localidad_id, destino, orden, documento) select v_org, p_loc, d.d, r.o, r.t
    from (values ('EL SALVADOR', 'C'), ('HONDURAS', 'C'), ('ESTADOS UNIDOS', 'NU'), ('CANADÁ', 'N'), ('MERCADO LOCAL', 'L')) d(d, g)
    join (values ('CNL', 1, 'PRODUCTO PREENFRIADO Y CLASIFICADO'), ('CNL', 2, 'EMPACADO Y PALETIZADO'), ('CNL', 3, 'FACTURA'), ('CN', 4, 'CERTIFICADO FITOSANITARIO (MAGA)'), ('CN', 5, 'DUCA'), ('CN', 6, 'CARTA DE PORTE O DOCUMENTO DE TRANSPORTE'), ('CNL', 7, 'TRANSPORTE REFRIGERADO ASIGNADO'), ('CN', 8, 'LICENCIA SANITARIA DE FUNCIONAMIENTO VIGENTE (MAGA)'), ('CN', 9, 'LICENCIA SANITARIA DE TRANSPORTE VIGENTE (MAGA)'), ('CN', 10, 'CONSTANCIA DE INSPECCIÓN DEL EMBARQUE (PIPAA O MAGA)'), ('N', 11, 'ANÁLISIS MICROBIOLÓGICO Y DE RESIDUOS SEGÚN EL DESTINO'), ('N', 12, 'PERMISO Y REQUISITOS DEL PAÍS DE DESTINO'), ('U', 13, 'SITIO DE PRODUCCIÓN REGISTRADO Y APROBADO (MAGA Y APHIS)'), ('U', 14, 'EMPACADO ANTES DE 24 HORAS DEL CORTE Y PROTEGIDO CON MALLA'), ('U', 15, 'CAJAS ROTULADAS CON EL SITIO DE PRODUCCIÓN')) r(g, o, t) on exists (select 1 from regexp_split_to_table(d.g, '') z where position(z in r.g) > 0); get diagnostics k = row_count; n := n + k;
  end if;
  if to_regprocedure('public.cul_catalogos_controles_int(bigint)') is not null then execute 'select public.cul_catalogos_controles_int($1)' into k using p_loc; n := n + k; end if;
  return n;
end;
$f$;

-- ---------- 2. Orígenes de las pólizas ----------
create or replace function public.cul_origenes_int() returns text[] language sql immutable set search_path = '' as $f$
  select array['LABOR DE CULTIVO', 'APLICACIÓN DE CULTIVO', 'GASTO DE CULTIVO', 'INVERSIÓN DE CULTIVO', 'PAGO DE CULTIVO', 'DEPRECIACIÓN DE CULTIVO', 'VENTA DE CULTIVO', 'COBRO DE CULTIVO', 'EXPORTACIÓN DE CULTIVO', 'CIERRE DE CULTIVO'];
$f$;
do $$
declare v_o text[]; v_n text[];
begin
  select array_agg(m[1]) into v_o from pg_constraint c, regexp_matches(pg_get_constraintdef(c.oid), '''([^'']+)''', 'g') m where c.conrelid = 'public.partidas_generadas'::regclass and c.conname = 'partidas_generadas_origen_check';
  select array_agg(distinct x) into v_n from unnest(v_o || public.cul_origenes_int() || (select array_agg('REVERSIÓN · ' || y) from unnest(public.cul_origenes_int()) y)) x;
  if v_o is null or v_o @> v_n then return; end if;
  alter table public.partidas_generadas drop constraint partidas_generadas_origen_check;
  execute format('alter table public.partidas_generadas add constraint partidas_generadas_origen_check check (origen in (%s))', (select string_agg(quote_literal(x), ', ' order by x) from unnest(v_n) x));
end $$;
-- Un costo pertenece a la póliza de su labor, aplicación, gasto o depreciación.
create or replace function public.cul_origen_costo_int(c public.cul_costos) returns text language sql immutable set search_path = '' as $f$
  select case when c.labor_id is not null then 'LABOR DE CULTIVO' when c.aplicacion_id is not null then 'APLICACIÓN DE CULTIVO' when c.documento_id is null then null when c.origen = 'DEPRECIACIÓN' then 'DEPRECIACIÓN DE CULTIVO' else 'GASTO DE CULTIVO' end;
$f$;
create or replace function public.cul_ref_costo_int(c public.cul_costos) returns bigint language sql immutable set search_path = '' as $f$
  select coalesce(c.labor_id, c.aplicacion_id, case when c.origen = 'DEPRECIACIÓN' then c.documento_id * 1000000 + extract(year from c.fecha)::integer * 100 + extract(month from c.fecha)::integer else c.documento_id end);
$f$;

-- ---------- 3. Asiento de cada operación ----------
-- Renglón: valor positivo al debe y negativo al haber.
create or replace function public.cul_ln_int(p_concepto text, p_etapa integer, p_valor numeric, p_texto text, p_banco bigint default null) returns jsonb language sql immutable set search_path = '' as $f$
  select jsonb_build_object('concepto', p_concepto, 'etapa', coalesce(p_etapa, 0), 'valor', round(coalesce(p_valor, 0), 2), 'texto', p_texto, 'banco', p_banco);
$f$;
-- Renglones del costo: el debe por lote y etapa.
create or replace function public.cul_debe_int(p_loc bigint, p_origen text, p_ref bigint) returns jsonb language sql stable security definer set search_path = '' as $f$
  select coalesce(jsonb_agg(public.cul_ln_int('CULTIVO EN PROCESO', x.etapa, x.v, 'LOTE ' || x.codigo || ' · ' || coalesce(e.corto, 'ETAPA ' || x.etapa)) order by x.codigo, x.etapa), '[]'::jsonb)
  from (select c.lote_id, l.codigo, c.etapa, sum(c.valor) v from public.cul_costos c join public.cul_lotes l on l.id = c.lote_id where c.localidad_id = p_loc and c.estado = 'VIGENTE' and c.valor > 0 and not l.es_ejemplo
        and case p_origen when 'LABOR DE CULTIVO' then c.labor_id = p_ref when 'APLICACIÓN DE CULTIVO' then c.aplicacion_id = p_ref when 'GASTO DE CULTIVO' then c.documento_id = p_ref and c.origen = 'MANUAL'
                         when 'DEPRECIACIÓN DE CULTIVO' then c.documento_id = p_ref / 1000000 and c.origen = 'DEPRECIACIÓN' and to_char(c.fecha, 'YYYYMM')::bigint = p_ref % 1000000 end
        group by 1, 2, 3) x left join public.cul_etapas e on e.localidad_id = p_loc and e.numero = x.etapa;
$f$;
create or replace function public.cul_asiento_int(p_loc bigint, p_origen text, p_ref bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare j jsonb := '[]'; h jsonb := '[]'; f date; v_est text := 'OPERADO'; v_tipo text := 'PD'; v_desc text; b public.cul_labores; a public.cul_aplicaciones; d public.cul_documentos; g public.cul_pagos; v public.cul_ventas; l public.cul_lotes; v_mov bigint; v_t numeric; v_kg numeric; v_vend numeric; m public.cul_embarques; r jsonb; o jsonb := '[]'; v_c text; v_falta text[] := '{}';
begin
  if p_origen in ('LABOR DE CULTIVO', 'APLICACIÓN DE CULTIVO') then
    if p_origen like 'LABOR%' then select * into b from public.cul_labores where id = p_ref and localidad_id = p_loc; else select * into a from public.cul_aplicaciones where id = p_ref and localidad_id = p_loc; end if;
    if b.id is null and a.id is null then return null; end if;
    select * into l from public.cul_lotes where id = coalesce(b.lote_id, a.lote_id);
    f := coalesce(b.fecha_hecha, b.fecha_plan, a.fecha); j := public.cul_debe_int(p_loc, p_origen, p_ref);
    v_desc := case when b.id is not null then 'LABOR DE CULTIVO: ' || b.nombre else 'APLICACIÓN: ' || (select nombre from public.cul_fitosanitarios where id = a.fitosanitario_id) end || ' · LOTE ' || l.codigo;
    select coalesce(jsonb_agg(public.cul_ln_int(x.rubro, x.etapa, -x.v, x.rubro || ' · LOTE ' || l.codigo) order by x.rubro, x.etapa), '[]') into h from (select rubro, etapa, sum(valor) v from public.cul_costos where estado = 'VIGENTE' and valor > 0 and (labor_id = b.id or aplicacion_id = a.id) group by 1, 2) x;
  elsif p_origen in ('GASTO DE CULTIVO', 'INVERSIÓN DE CULTIVO') then
    select * into d from public.cul_documentos where id = p_ref and localidad_id = p_loc and tipo = split_part(p_origen, ' ', 1); if d.id is null then return null; end if;
    f := d.fecha; v_est := case d.estado when 'VIGENTE' then 'OPERADO' else d.estado end; v_mov := d.movimiento_id; v_tipo := case d.forma when 'CONTADO' then 'PE' when 'CRÉDITO' then 'PC' else 'PD' end;
    v_desc := d.tipo || ' DE CULTIVO: ' || d.descripcion || coalesce(' · ' || d.proveedor, '') || coalesce(' · DOC. ' || d.documento, '');
    if d.tipo = 'GASTO' then j := public.cul_debe_int(p_loc, p_origen, p_ref); if jsonb_array_length(j) = 0 then return null; end if;
    else j := jsonb_build_array(public.cul_ln_int('INVERSIÓN · ' || d.rubro, d.etapa, d.base, d.descripcion)); end if;
    if d.iva > 0 then j := j || public.cul_ln_int('IVA POR COBRAR', 0, d.iva, 'IVA · ' || d.descripcion); end if;
    if d.forma = 'TRASLADO' then
      if d.tipo = 'GASTO' then select coalesce(jsonb_agg(public.cul_ln_int(d.rubro, x.etapa, -x.v, d.rubro || ' · ' || d.descripcion) order by x.etapa), '[]') into h from (select etapa, sum(valor) v from public.cul_costos where documento_id = d.id and origen = 'MANUAL' and estado = 'VIGENTE' and valor > 0 group by 1) x;
      else return null; end if; -- Ya registrada como activo en Compras o Activos fijos: aquí solo se deprecia.
    else h := jsonb_build_array(public.cul_ln_int(case when d.forma = 'CRÉDITO' then 'CUENTAS POR PAGAR' when d.cuenta_bancaria_id is null then 'CAJA' else 'BANCO' end, d.etapa, -d.total, coalesce(d.proveedor, d.descripcion), d.cuenta_bancaria_id)); end if;
  elsif p_origen in ('PAGO DE CULTIVO', 'COBRO DE CULTIVO') then
    select * into g from public.cul_pagos where id = p_ref and localidad_id = p_loc; if g.id is null or (g.documento_id is not null) = (p_origen like 'COBRO%') then return null; end if;
    f := g.fecha; v_est := case g.estado when 'VIGENTE' then 'OPERADO' else g.estado end; v_mov := g.movimiento_id;
    if g.documento_id is not null then
      select * into d from public.cul_documentos where id = g.documento_id; v_tipo := 'PE'; v_desc := 'PAGO DE ' || d.tipo || ' DE CULTIVO: ' || d.descripcion || coalesce(' · ' || d.proveedor, ''); if exists (select 1 from public.cul_lotes where id = d.lote_id and es_ejemplo) then return null; end if;
      -- El pago se reparte entre las etapas del gasto que cancela.
      if d.tipo = 'GASTO' then
        select coalesce(jsonb_agg(public.cul_ln_int('CUENTAS POR PAGAR', x.etapa, x.v, coalesce(d.proveedor, d.descripcion)) order by x.etapa), '[]') into j from (select etapa, round(g.valor * sum(valor) / nullif(sum(sum(valor)) over (), 0), 2) v from public.cul_costos where documento_id = d.id and estado = 'VIGENTE' group by 1) x;
        if not exists (select 1 from public.cul_cuentas where localidad_id = p_loc and concepto = 'CUENTAS POR PAGAR' and etapa > 0 and cuenta_codigo is not null) or (select coalesce(sum((x->>'valor')::numeric), 0) from jsonb_array_elements(j) x) <> g.valor then j := jsonb_build_array(public.cul_ln_int('CUENTAS POR PAGAR', d.etapa, g.valor, coalesce(d.proveedor, d.descripcion))); end if;
      else j := jsonb_build_array(public.cul_ln_int('CUENTAS POR PAGAR', d.etapa, g.valor, coalesce(d.proveedor, d.descripcion))); end if;
      h := jsonb_build_array(public.cul_ln_int(case when g.cuenta_bancaria_id is null then 'CAJA' else 'BANCO' end, d.etapa, -g.valor, v_desc, g.cuenta_bancaria_id));
    elsif g.embarque_id is not null then
      select * into m from public.cul_embarques where id = g.embarque_id; v_tipo := 'PI'; v_desc := 'COBRO DE EXPORTACIÓN DE TOMATE · EMBARQUE ' || m.numero || coalesce(' · ' || m.cliente, '');
      j := jsonb_build_array(public.cul_ln_int(case when g.cuenta_bancaria_id is null then 'CAJA' else 'BANCO' end, 8, g.valor, v_desc, g.cuenta_bancaria_id)); h := jsonb_build_array(public.cul_ln_int('CUENTAS POR COBRAR', 8, -g.aplicado, coalesce(m.cliente, 'CLIENTE')));
      if g.valor <> g.aplicado then h := h || public.cul_ln_int('DIFERENCIAL CAMBIARIO', 8, g.aplicado - g.valor, case when g.valor > g.aplicado then 'GANANCIA' else 'PÉRDIDA' end || ' CAMBIARIA · EMBARQUE ' || m.numero); end if;
    else
      select * into v from public.cul_ventas where id = g.venta_id; select * into l from public.cul_lotes where id = v.lote_id; if l.es_ejemplo then return null; end if;
      v_tipo := 'PI'; v_desc := 'COBRO DE VENTA DE TOMATE · LOTE ' || l.codigo || coalesce(' · ' || v.cliente, '');
      j := jsonb_build_array(public.cul_ln_int(case when g.cuenta_bancaria_id is null then 'CAJA' else 'BANCO' end, v.etapa, g.valor, v_desc, g.cuenta_bancaria_id)); h := jsonb_build_array(public.cul_ln_int('CUENTAS POR COBRAR', v.etapa, -g.valor, coalesce(v.cliente, 'CLIENTE')));
    end if;
  elsif p_origen = 'EXPORTACIÓN DE CULTIVO' then
    select * into m from public.cul_embarques where id = p_ref and localidad_id = p_loc; if m.factura_estado is null or m.factura_forma = 'FACTURADA' or m.es_ejemplo then return null; end if;
    f := m.factura_fecha; v_est := case m.factura_estado when 'VIGENTE' then 'OPERADO' else m.factura_estado end; v_tipo := 'PV'; v_desc := 'EXPORTACIÓN DE TOMATE · EMBARQUE ' || m.numero || ' · ' || m.destino || coalesce(' · ' || m.cliente, '') || coalesce(' · FACTURA ' || m.factura, '') || ' · ' || m.moneda || ' ' || m.valor_me || ' AL ' || trim_scale(m.tipo_cambio);
    j := jsonb_build_array(public.cul_ln_int('CUENTAS POR COBRAR', 8, m.valor_q, coalesce(m.cliente, 'CLIENTE')));
    select coalesce(jsonb_agg(public.cul_ln_int('VENTAS DE EXPORTACIÓN', 8, -x.valor, trim_scale(x.kg) || ' KG · LOTE ' || y.codigo) order by y.codigo), '[]') into h from public.cul_ventas x join public.cul_lotes y on y.id = x.lote_id where x.embarque_id = m.id and x.estado = 'VIGENTE';
  elsif p_origen = 'DEPRECIACIÓN DE CULTIVO' then
    select * into d from public.cul_documentos where id = p_ref / 1000000 and localidad_id = p_loc; if d.id is null then return null; end if;
    f := (to_date((p_ref % 1000000)::text, 'YYYYMM') + interval '1 month - 1 day')::date; v_tipo := 'PDA'; v_desc := 'DEPRECIACIÓN DE CULTIVO: ' || d.descripcion || ' · ' || to_char(f, 'MM/YYYY'); j := public.cul_debe_int(p_loc, p_origen, p_ref);
    select coalesce(jsonb_agg(public.cul_ln_int('DEPRECIACIÓN ACUMULADA', (x->>'etapa')::integer, -(x->>'valor')::numeric, d.descripcion)), '[]') into h from jsonb_array_elements(j) x;
  elsif p_origen = 'VENTA DE CULTIVO' then
    select * into v from public.cul_ventas where id = p_ref and localidad_id = p_loc; select * into l from public.cul_lotes where id = v.lote_id; if v.id is null or l.es_ejemplo or v.forma = 'FACTURADA' or v.embarque_id is not null then return null; end if;
    f := v.fecha; v_est := case v.estado when 'VIGENTE' then 'OPERADO' else v.estado end; v_mov := v.movimiento_id; v_tipo := 'PV'; v_desc := 'VENTA DE TOMATE · LOTE ' || l.codigo || coalesce(' · ' || v.cliente, '') || coalesce(' · DOC. ' || v.documento, '');
    j := jsonb_build_array(public.cul_ln_int(case when v.forma = 'CRÉDITO' then 'CUENTAS POR COBRAR' when v.cuenta_bancaria_id is null then 'CAJA' else 'BANCO' end, v.etapa, v.valor + v.iva, coalesce(v.cliente, 'CLIENTE'), case when v.forma = 'CONTADO' then v.cuenta_bancaria_id end));
    h := jsonb_build_array(public.cul_ln_int('VENTAS DE TOMATE', v.etapa, -v.valor, trim_scale(v.kg) || ' KG · LOTE ' || l.codigo)); if v.iva > 0 then h := h || public.cul_ln_int('IVA POR PAGAR', 0, -v.iva, 'IVA · ' || v_desc); end if;
  elsif p_origen = 'CIERRE DE CULTIVO' then
    select * into l from public.cul_lotes where id = p_ref and localidad_id = p_loc; if l.id is null or l.es_ejemplo then return null; end if;
    if l.estado <> 'CERRADO' then v_est := 'ANULADO'; f := public.cul_hoy(); else f := l.fecha_cierre; end if; v_desc := 'CIERRE DEL LOTE DE CULTIVO ' || l.codigo;
    select coalesce(sum(valor), 0) into v_t from public.cul_costos where lote_id = l.id and estado = 'VIGENTE';
    select coalesce(sum(kg_total - kg_rechazo), 0) into v_kg from public.cul_cortes where lote_id = l.id and estado = 'VIGENTE'; select coalesce(sum(kg), 0) into v_vend from public.cul_ventas where lote_id = l.id and estado = 'VIGENTE' and forma <> 'FACTURADA';
    -- Lo vendido desde aquí va al costo de venta; el resto queda como producto cosechado (Facturación lleva su propio costo).
    v_vend := case when v_kg > 0 then round(v_t * least(1, v_vend / v_kg), 2) else 0 end;
    if v_vend > 0 then j := j || public.cul_ln_int('COSTO DE VENTA', 7, v_vend, 'COSTO DE LO VENDIDO · LOTE ' || l.codigo); end if; if v_t - v_vend > 0 then j := j || public.cul_ln_int('PRODUCTO COSECHADO', 7, v_t - v_vend, 'COSECHA SIN VENDER · LOTE ' || l.codigo); end if;
    select coalesce(jsonb_agg(public.cul_ln_int('CULTIVO EN PROCESO', x.etapa, -x.v, 'CIERRE · ' || coalesce(e.corto, 'ETAPA ' || x.etapa)) order by x.etapa), '[]') into h from (select etapa, sum(valor) v from public.cul_costos where lote_id = l.id and estado = 'VIGENTE' and valor > 0 group by 1) x left join public.cul_etapas e on e.localidad_id = p_loc and e.numero = x.etapa;
  else return null; end if;
  -- Cuenta de cada renglón: la de la etapa y, si no tiene, la general.
  for r in select * from jsonb_array_elements(j || h) loop
    if r->>'banco' is not null then select coalesce(nullif(trim(k.cuenta_codigo), ''), c.codigo) into v_c from public.cuentas_bancarias k left join public.cuentas c on c.id = k.cuenta_id where k.id = (r->>'banco')::bigint;
    else select nullif(trim(k.cuenta_codigo), '') into v_c from public.cul_cuentas k where k.localidad_id = p_loc and k.concepto = r->>'concepto' and k.etapa in (0, (r->>'etapa')::integer) and nullif(trim(k.cuenta_codigo), '') is not null order by k.etapa desc limit 1; end if;
    if v_c is null then v_falta := array_append(v_falta, case when r->>'banco' is not null then 'CUENTA CONTABLE DE LA CUENTA BANCARIA' else r->>'concepto' end); end if;
    o := o || jsonb_build_object('cuenta', v_c, 'debe', greatest((r->>'valor')::numeric, 0), 'haber', greatest(-(r->>'valor')::numeric, 0), 'concepto', r->>'texto', 'que', r->>'concepto', 'etapa', (r->>'etapa')::integer); v_c := null;
  end loop;
  return jsonb_build_object('fecha', f, 'estado', v_est, 'tipo', v_tipo, 'desc', left(upper(v_desc), 300), 'movimiento', v_mov, 'monto', (select coalesce(sum((x->>'debe')::numeric), 0) from jsonb_array_elements(o) x), 'lineas', o,
    'faltan', (select coalesce(jsonb_agg(distinct x), '[]') from unnest(v_falta) x), 'etapas', (select coalesce(jsonb_agg(distinct (x->>'etapa')::integer), '[]') from jsonb_array_elements(o) x where (x->>'etapa')::integer > 0));
end;
$f$;

-- ---------- 4. Generar o anular la póliza ----------
create or replace function public.cul_sincronizar_int(p_loc bigint, p_origen text, p_ref bigint, p_motivo text default null) returns bigint language plpgsql security definer set search_path = '' as $f$
declare a jsonb; f date; v_id bigint; v_n integer;
begin
  perform pg_advisory_xact_lock(4904, p_loc::integer);
  a := public.cul_asiento_int(p_loc, p_origen, p_ref); v_id := public.salud_partida_vigente(p_loc, p_origen, p_ref);
  if a is null or a->>'estado' <> 'OPERADO' or (a->>'monto')::numeric = 0 then
    if v_id is not null then perform public.salud_descontabilizar_int(p_loc, p_origen, p_ref, coalesce(p_motivo, 'SE ANULÓ LA OPERACIÓN DEL CULTIVO')); end if;
    return null;
  end if;
  if v_id is not null then return v_id; end if;
  if jsonb_array_length(a->'faltan') > 0 then raise exception 'Falta la cuenta contable de: %.', (select string_agg(x, ', ') from jsonb_array_elements_text(a->'faltan') x); end if;
  f := (a->>'fecha')::date;
  if public.periodo_cerrado(p_loc, extract(year from f)::integer, extract(month from f)::integer) then raise exception 'El mes %/% está cerrado en Contabilidad.', extract(month from f), extract(year from f); end if;
  if p_origen = 'CIERRE DE CULTIVO' then
    select count(*) into v_n from (select distinct public.cul_origen_costo_int(c) o, public.cul_ref_costo_int(c) r from public.cul_costos c where c.lote_id = p_ref and c.estado = 'VIGENTE' and c.valor > 0) x where x.o is null or public.salud_partida_vigente(p_loc, x.o, x.r) is null;
    if v_n > 0 then raise exception 'El lote tiene % operaciones de costo sin póliza: contabilízalas primero.', v_n; end if;
  end if;
  v_id := public.con_generar_partida_int(p_loc, extract(year from f)::integer, extract(month from f)::integer, a->>'tipo', a->>'desc', a->'lineas', p_origen, p_ref, (a->>'monto')::numeric, (f + time '12:00') at time zone 'America/Guatemala', 'PARTIDA DEL MES', null, null);
  if a->>'movimiento' is not null then
    perform set_config('fin.banco', 'si', true); update public.movimientos_bancarios set partida_id = v_id where id = (a->>'movimiento')::bigint and estado = 'ACTIVO'; perform set_config('fin.banco', '', true);
  end if;
  return v_id;
end;
$f$;
-- Al confirmar cada operación. La operación no se detiene: lo que no se puede contabilizar queda pendiente con su motivo.
create or replace function public.cul_auto_int() returns trigger language plpgsql security definer set search_path = '' as $f$
declare v_o text; v_r bigint;
begin
  if tg_table_name = 'cul_costos' then v_o := public.cul_origen_costo_int(new); v_r := public.cul_ref_costo_int(new);
  elsif tg_table_name = 'cul_documentos' then v_o := new.tipo || ' DE CULTIVO'; v_r := new.id;
  elsif tg_table_name = 'cul_pagos' then v_o := case when new.documento_id is not null then 'PAGO' else 'COBRO' end || ' DE CULTIVO'; v_r := new.id;
  elsif tg_table_name = 'cul_embarques' then v_o := 'EXPORTACIÓN DE CULTIVO'; v_r := new.id;
  elsif tg_table_name = 'cul_ventas' then v_o := 'VENTA DE CULTIVO'; v_r := new.id;
  else v_o := 'CIERRE DE CULTIVO'; v_r := new.id; end if;
  if v_o is null then return null; end if;
  if exists (select 1 from public.cul_parametros where localidad_id = new.localidad_id and not contabiliza_auto) and public.salud_partida_vigente(new.localidad_id, v_o, v_r) is null then return null; end if;
  begin perform public.cul_sincronizar_int(new.localidad_id, v_o, v_r); exception when others then raise warning 'Póliza pendiente de % %: %', v_o, v_r, sqlerrm; end;
  return null;
end;
$f$;
do $$
declare t text;
begin
  foreach t in array array['cul_documentos', 'cul_costos', 'cul_ventas', 'cul_pagos'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_z_poliza', t);
    execute format('create constraint trigger %I after insert or update on public.%I deferrable initially deferred for each row execute function public.cul_auto_int()', t || '_z_poliza', t);
  end loop;
  drop trigger if exists cul_embarques_z_poliza on public.cul_embarques;
  create constraint trigger cul_embarques_z_poliza after update on public.cul_embarques deferrable initially deferred for each row when (old.factura_estado is distinct from new.factura_estado) execute function public.cul_auto_int();
  drop trigger if exists cul_lotes_z_poliza on public.cul_lotes;
  create constraint trigger cul_lotes_z_poliza after update on public.cul_lotes deferrable initially deferred for each row when (old.estado is distinct from new.estado) execute function public.cul_auto_int();
end $$;

-- ---------- 5. Pago, cobro y movimiento bancario ----------
-- Devuelve el movimiento de Caja y Bancos o nulo si es efectivo. Los lotes de ejemplo no tocan Bancos.
create or replace function public.cul_banco_int(p_loc bigint, p jsonb, p_fecha date, p_valor numeric, p_desc text, p_nombre text, p_entra boolean, p_ejemplo boolean) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_m text := coalesce(p->>'medio', ''); v_b bigint := (p->>'cuenta_bancaria_id')::bigint; b public.cuentas_bancarias; v_t text; v_id bigint; v_doc text := nullif(upper(trim(p->>'referencia')), '');
begin
  if v_m not in ('EFECTIVO', 'CHEQUE', 'TRANSFERENCIA') then raise exception 'Elige cómo se %.', case when p_entra then 'cobró' else 'pagó' end; end if;
  if p_ejemplo or v_m = 'EFECTIVO' then return null; end if;
  if v_b is null then raise exception 'Elige la cuenta bancaria.'; end if;
  v_t := case when p_entra then case when v_m = 'TRANSFERENCIA' then 'NOTA_CREDITO' else 'DEPOSITO' end when v_m = 'CHEQUE' then 'CHEQUE' else 'NOTA_DEBITO' end;
  select * into b from public.cuentas_bancarias where id = v_b and localidad_id = p_loc; if b.id is null then raise exception 'Elige la cuenta bancaria de la empresa.'; end if;
  -- Cobro en dólares a una cuenta en dólares: entra en su moneda y al cambio del día.
  if p_entra and (p->>'valor_me')::numeric > 0 and (select iso from public.monedas where id = b.moneda_id) = p->>'moneda' and p->>'moneda' <> 'GTQ' then
    if v_doc is null then raise exception 'Indica el número del depósito para registrarlo en Bancos.'; end if;
    if exists (select 1 from public.movimientos_bancarios where cuenta_bancaria_id = b.id and estado = 'ACTIVO' and tipo in ('DEPOSITO', 'NOTA_CREDITO') and upper(trim(numero_documento)) = v_doc) then raise exception 'El depósito % ya está en Bancos en la cuenta %.', v_doc, b.numero; end if;
    insert into public.movimientos_bancarios (organizacion_id, localidad_id, cuenta_bancaria_id, tipo, numero_documento, fecha, moneda_id, tipo_cambio, valor, descripcion, tipo_tercero, tercero_nombre, deposito_por)
    values (b.organizacion_id, p_loc, b.id, v_t, v_doc, p_fecha, b.moneda_id, (p->>'tipo_cambio')::numeric, (p->>'valor_me')::numeric, left(upper(p_desc), 300), 'OTRO', p_nombre, p_nombre) returning id into v_id;
    return v_id;
  end if;
  return public.lot_movimiento_int(p_loc, v_b, v_t, p->>'referencia', p_fecha, p_valor, p_desc, null, coalesce(nullif(trim(p_nombre), ''), 'CULTIVO'));
end;
$f$;
-- Encabezado del gasto o la inversión, con su pago si es de contado.
create or replace function public.cul_documento_int(p_loc bigint, p_tipo text, p_rubro text, p jsonb, p_base numeric, p_iva numeric, p_lote bigint, p_ejemplo boolean) returns bigint language plpgsql security definer set search_path = '' as $f$
declare f date := public.cul_fecha((p->>'fecha')::date); v_f text := coalesce(nullif(p->>'forma', ''), 'TRASLADO'); v_d text := left(coalesce(nullif(upper(trim(p->>'descripcion')), ''), p_rubro), 250); v_id bigint; v_m bigint; v_c boolean;
begin
  if p_iva < 0 or p_base < 0 then raise exception 'El IVA no puede ser mayor que el total.'; end if;
  if v_f = 'CRÉDITO' and nullif(trim(p->>'proveedor'), '') is null then raise exception 'Escribe el proveedor de la compra al crédito.'; end if;
  if v_f = 'TRASLADO' and p_iva > 0 then raise exception 'Un gasto ya registrado se traslada sin IVA.'; end if;
  if v_f = 'CRÉDITO' and (p->>'vence')::date < f then raise exception 'El vencimiento no puede ser anterior a la fecha.'; end if;
  if v_f = 'CONTADO' then v_m := public.cul_banco_int(p_loc, p, f, p_base + p_iva, p_tipo || ' DE CULTIVO: ' || v_d, p->>'proveedor', false, p_ejemplo); end if;
  v_c := v_f = 'CONTADO' and p->>'medio' <> 'EFECTIVO';
  insert into public.cul_documentos (organizacion_id, localidad_id, tipo, fecha, lote_id, etapa, rubro, descripcion, proveedor, documento, forma, medio, cuenta_bancaria_id, referencia, vence, base, iva, vida_meses, residual, movimiento_id, finca_id, embarque_id, clase, modulo)
  values ((select organizacion_id from public.localidades where id = p_loc), p_loc, p_tipo, f, p_lote, (p->>'etapa')::integer, p_rubro, v_d, nullif(upper(trim(p->>'proveedor')), ''), nullif(upper(trim(p->>'documento')), ''), v_f, case when v_f = 'CONTADO' then p->>'medio' end, case when v_c then (p->>'cuenta_bancaria_id')::bigint end,
    case when v_c then coalesce((select numero_documento from public.movimientos_bancarios where id = v_m), nullif(upper(trim(p->>'referencia')), '')) end, case when v_f = 'CRÉDITO' then coalesce((p->>'vence')::date, f + 30) end, p_base, p_iva, (p->>'vida_meses')::integer, coalesce((p->>'residual')::numeric, 0), v_m, (p->>'finca_id')::bigint, (p->>'embarque_id')::bigint, nullif(p->>'clase', ''), coalesce(nullif(p->>'modulo', ''), 'GASTO')) returning id into v_id;
  return v_id;
end;
$f$;
create or replace function public.cul_costo_anular_int(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.cul_costos;
begin
  select * into c from public.cul_costos where id = p_id for update; if c.estado = 'ANULADO' then return; end if;
  delete from public.inventario_movimientos where id = c.inv_movimiento_id;
  update public.cul_costos set estado = 'ANULADO', motivo_anulacion = p_motivo, inv_movimiento_id = null where id = c.id;
end;
$f$;
-- Gasto: con lote, en la etapa elegida; sin lote se reparte entre los activos según su área, cada uno en su etapa. Devuelve cuántos lotes lo recibieron.
create or replace function public.cul_gasto_int(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); f date := public.cul_fecha((p->>'fecha')::date); v_iva numeric := round(coalesce((p->>'iva')::numeric, 0), 2); v numeric := round((p->>'total')::numeric, 2) - round(coalesce((p->>'iva')::numeric, 0), 2); l public.cul_lotes; m public.cul_embarques; x record; v_peso numeric; v_resto numeric; v_parte numeric; n integer := 0; t integer; v_d bigint; v_c bigint; v_g bigint; v_et integer := (p->>'etapa')::integer; v_l bigint := (p->>'lote_id')::bigint; v_e bigint := (p->>'embarque_id')::bigint; v_f bigint := (p->>'finca_id')::bigint; v_clases text[] := array['AGENTE ADUANAL', 'FLETE INTERNO', 'FLETE INTERNACIONAL', 'SEGURO', 'ALMACENAJE', 'CERTIFICADOS Y PERMISOS', 'TRÁMITES', 'OTROS'];
begin
  perform public.cul_exige(v_org);
  if not coalesce(p->>'rubro' = any (public.cul_rubros_int()), false) then raise exception 'Elige el tipo de gasto.'; end if;
  if v_l is not null and p->>'producto_id' is not null then
    l := public.cul_lote_int(v_l); if l.localidad_id <> p_loc then raise exception 'El lote no es de la empresa.'; end if;
    if l.es_ejemplo then raise exception 'El lote es de ejemplo: no usa el inventario.'; end if;
    v_c := public.cul_costo_int(l, f, v_et, p->>'rubro', p->>'descripcion', null, 'MANUAL', null, null, (p->>'producto_id')::bigint, (p->>'bodega_id')::bigint, (p->>'cantidad')::numeric);
    v_d := public.cul_documento_int(p_loc, 'GASTO', p->>'rubro', p || '{"forma": "TRASLADO"}', (select valor from public.cul_costos where id = v_c), 0, l.id, false);
    update public.cul_costos set documento_id = v_d where id = v_c; return v_d;
  end if;
  if coalesce(v, 0) <= 0 then raise exception 'Escribe el valor.'; end if;
  if v_e is not null then
    select * into m from public.cul_embarques where id = v_e and localidad_id = p_loc for update; if m.id is null or m.estado = 'ANULADO' then raise exception 'El embarque no existe o está anulado.'; end if;
    if m.es_ejemplo then raise exception 'El embarque es de ejemplo: no lleva gastos.'; end if;
    v_l := null; v_et := 8; if not coalesce(p->>'clase' = any (v_clases), false) then raise exception 'Elige la clase del gasto de exportación.'; end if;
  end if;
  if v_l is not null then l := public.cul_lote_int(v_l); if l.localidad_id <> p_loc then raise exception 'El lote no es de la empresa.'; end if; end if;
  -- Lotes que reciben el gasto: el elegido; los del embarque por kilos; o los activos de la finca o de la empresa por área.
  perform 1 from public.cul_lotes where localidad_id = p_loc and estado = 'ACTIVO' order by id for update;
  create temp table if not exists cul_rep (lote_id bigint, peso numeric) on commit drop; delete from cul_rep where true;
  if v_l is not null then insert into cul_rep values (v_l, 1);
  elsif v_e is not null then insert into cul_rep select lote_id, sum(kg) from public.cul_tarimas where embarque_id = v_e group by 1;
  else insert into cul_rep select id, area_m2 from public.cul_lotes where localidad_id = p_loc and estado = 'ACTIVO' and not es_ejemplo and fecha_siembra <= f and (v_f is null or finca_id = v_f); end if;
  select sum(peso), count(*) into v_peso, t from cul_rep;
  if t = 0 then raise exception '%', case when v_e is not null then 'Agrega primero las tarimas del embarque.' else 'No hay lotes activos para repartir el gasto.' end; end if;
  v_d := public.cul_documento_int(p_loc, 'GASTO', p->>'rubro', p, v, v_iva, v_l, coalesce(l.es_ejemplo, false)); v_resto := v;
  for x in select * from cul_rep order by lote_id loop
    select * into l from public.cul_lotes where id = x.lote_id; if l.estado <> 'ACTIVO' then raise exception 'El lote % está %: reábrelo para cargarle el gasto.', l.codigo, lower(l.estado); end if;
    n := n + 1; v_parte := case when n = t then v_resto else round(v * x.peso / v_peso, 2) end; v_resto := v_resto - v_parte;
    v_c := public.cul_costo_int(l, f, v_et, p->>'rubro', coalesce(nullif(p->>'descripcion', ''), p->>'rubro') || case when t = 1 then '' when v_e is not null then ' (EMBARQUE ' || m.numero || ', POR KILOS)' else ' (REPARTIDO POR ÁREA)' end, v_parte, 'MANUAL', null, null, null, null, null);
    update public.cul_costos set documento_id = v_d where id = v_c;
  end loop;
  -- El mismo gasto queda en la exportación de Comercio exterior.
  if m.exportacion_id is not null then
    insert into public.com_exportacion_gastos (exportacion_id, tipo, proveedor, documento, fecha, monto_q, iva_q, numero_factura) values (m.exportacion_id, p->>'clase', nullif(upper(trim(p->>'proveedor')), ''), nullif(upper(trim(p->>'documento')), ''), f, v, v_iva, nullif(upper(trim(p->>'documento')), '')) returning id into v_g;
    update public.cul_documentos set com_gasto_id = v_g where id = v_d;
  end if;
  return v_d;
end;
$f$;
-- Devuelve cuántos lotes recibieron el gasto.
create or replace function public.cul_costo_agregar(p_loc bigint, p jsonb) returns integer language plpgsql security definer set search_path = '' as $f$
declare v bigint := public.cul_gasto_int(p_loc, p - 'modulo'); begin return (select count(*) from public.cul_costos where documento_id = v and estado = 'VIGENTE'); end;
$f$;
create or replace function public.cul_documento_anular_int(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.cul_documentos; c record; v_m text := upper(trim(p_motivo));
begin
  select * into d from public.cul_documentos where id = p_id for update; perform public.cul_exige(d.organizacion_id);
  if d.estado = 'ANULADO' then raise exception 'Ya está anulado.'; end if; if nullif(v_m, '') is null then raise exception 'Escribe el motivo.'; end if;
  if exists (select 1 from public.cul_pagos where documento_id = d.id and estado = 'VIGENTE') then raise exception 'Tiene pagos registrados: anúlalos primero.'; end if;
  if d.tipo = 'INVERSIÓN' and exists (select 1 from public.cul_costos where documento_id = d.id and estado = 'VIGENTE') then raise exception 'La inversión ya tiene depreciación cargada a los lotes: no se puede anular.'; end if;
  if exists (select 1 from public.cul_costos k join public.cul_lotes l on l.id = k.lote_id where k.documento_id = d.id and k.estado = 'VIGENTE' and l.estado <> 'ACTIVO') then raise exception 'El gasto pertenece a un lote cerrado: reábrelo primero.'; end if;
  delete from public.com_exportacion_gastos where id = d.com_gasto_id;
  for c in select id from public.cul_costos where documento_id = d.id and estado = 'VIGENTE' loop perform public.cul_costo_anular_int(c.id, v_m); end loop;
  perform public.lot_movimiento_anular_int(d.movimiento_id, v_m);
  update public.cul_documentos set estado = 'ANULADO', motivo_anulacion = v_m where id = d.id;
end;
$f$;
create or replace function public.cul_documento_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare v text := (select modulo from public.cul_documentos where id = p_id);
begin if v <> 'GASTO' then raise exception 'Este gasto viene de %: anúlalo desde ahí.', case v when 'FERTILIZACIÓN' then 'una fertilización' else 'un control sanitario' end; end if; perform public.cul_documento_anular_int(p_id, p_motivo); end;
$f$;
create or replace function public.cul_costo_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare c public.cul_costos;
begin
  select * into c from public.cul_costos where id = p_id; perform public.cul_exige(c.organizacion_id);
  if c.origen <> 'MANUAL' then raise exception 'Este costo viene de una %: corrígelo desde ahí.', lower(c.origen); end if;
  if c.documento_id is not null then perform public.cul_documento_anular(c.documento_id, p_motivo); return; end if;
  if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  perform public.cul_lote_int(c.lote_id); perform public.cul_costo_anular_int(p_id, upper(trim(p_motivo)));
end;
$f$;
create or replace function public.cul_pagar(p_tipo text, p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare d public.cul_documentos; v public.cul_ventas; l public.cul_lotes; f date := public.cul_fecha((p->>'fecha')::date); v_v numeric := round((p->>'valor')::numeric, 2); v_s numeric; v_m bigint; v_id bigint; v_c boolean := p_tipo = 'COBRO'; v_loc bigint; v_ej boolean;
begin
  if v_c then select * into v from public.cul_ventas where id = p_id for update; perform public.cul_exige(v.organizacion_id); select * into l from public.cul_lotes where id = v.lote_id; v_loc := v.localidad_id;
    if v.estado <> 'VIGENTE' or v.forma <> 'CRÉDITO' then raise exception 'Solo se cobra una venta al crédito vigente.'; end if; if f < v.fecha then raise exception 'El cobro no puede ser anterior a la venta.'; end if; v_s := v.valor + v.iva;
  else select * into d from public.cul_documentos where id = p_id for update; perform public.cul_exige(d.organizacion_id); select * into l from public.cul_lotes where id = d.lote_id; v_loc := d.localidad_id;
    if d.estado <> 'VIGENTE' or d.forma <> 'CRÉDITO' then raise exception 'Solo se paga una compra al crédito vigente.'; end if; if f < d.fecha then raise exception 'El pago no puede ser anterior a la compra.'; end if; v_s := d.total; end if;
  v_ej := coalesce(l.es_ejemplo, false);
  if exists (select 1 from public.cul_ventas where id = v.id and embarque_id is not null) then raise exception 'Esta venta es de una exportación: cóbrala desde su embarque.'; end if;
  select v_s - coalesce(sum(valor), 0) into v_s from public.cul_pagos where estado = 'VIGENTE' and (venta_id = v.id or documento_id = d.id);
  if coalesce(v_v, 0) <= 0 then raise exception 'Escribe el valor.'; end if; if v_v > v_s then raise exception 'El saldo es de Q%.', v_s; end if;
  v_m := public.cul_banco_int(v_loc, p, f, v_v, case when v_c then 'COBRO DE VENTA DE TOMATE · LOTE ' || l.codigo else 'PAGO DE CULTIVO: ' || d.descripcion end, coalesce(v.cliente, d.proveedor), v_c, v_ej);
  insert into public.cul_pagos (organizacion_id, localidad_id, documento_id, venta_id, fecha, valor, aplicado, medio, cuenta_bancaria_id, referencia, movimiento_id)
  values (coalesce(v.organizacion_id, d.organizacion_id), v_loc, d.id, v.id, f, v_v, v_v, p->>'medio', case when p->>'medio' <> 'EFECTIVO' then (p->>'cuenta_bancaria_id')::bigint end, coalesce((select numero_documento from public.movimientos_bancarios where id = v_m), nullif(upper(trim(p->>'referencia')), '')), v_m) returning id into v_id;
  return v_id;
end;
$f$;
create or replace function public.cul_pago_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare g public.cul_pagos;
begin
  select * into g from public.cul_pagos where id = p_id for update; perform public.cul_exige(g.organizacion_id);
  if g.estado = 'ANULADO' then raise exception 'Ya está anulado.'; end if; if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  delete from public.com_exportacion_cobros where id = g.com_cobro_id;
  perform public.lot_movimiento_anular_int(g.movimiento_id, upper(trim(p_motivo))); update public.cul_pagos set estado = 'ANULADO', motivo_anulacion = upper(trim(p_motivo)) where id = g.id;
end;
$f$;

-- ---------- 6. Inversión y depreciación ----------
create or replace function public.cul_inversion_guardar(p_loc bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare v_iva numeric := round(coalesce((p->>'iva')::numeric, 0), 2); v numeric := round((p->>'total')::numeric, 2) - round(coalesce((p->>'iva')::numeric, 0), 2);
begin
  perform public.cul_exige((select organizacion_id from public.localidades where id = p_loc));
  if not coalesce(p->>'clase' = any (array['ESTRUCTURAS', 'SISTEMA DE RIEGO', 'MAQUINARIA Y EQUIPO', 'OTROS ACTIVOS']), false) then raise exception 'Elige el tipo de inversión.'; end if;
  if coalesce(v, 0) <= 0 then raise exception 'Escribe el valor.'; end if; if (p->>'etapa')::integer is null then raise exception 'Elige la etapa que la usa.'; end if;
  if coalesce((p->>'vida_meses')::integer, 0) <= 0 then raise exception 'Escribe la vida útil en meses.'; end if; if coalesce((p->>'residual')::numeric, 0) >= v then raise exception 'El valor residual debe ser menor que el costo.'; end if;
  if nullif(trim(p->>'descripcion'), '') is null then raise exception 'Escribe la descripción.'; end if;
  return public.cul_documento_int(p_loc, 'INVERSIÓN', p->>'clase', p, v, v_iva, null, false);
end;
$f$;
-- Reparte la cuota del mes entre los lotes que estaban en producción, por área. Repetirla no la duplica.
create or replace function public.cul_depreciar_int(p_loc bigint, p_anio integer, p_mes integer) returns integer language plpgsql security definer set search_path = '' as $f$
declare v_fin date := (make_date(p_anio, p_mes, 1) + interval '1 month - 1 day')::date; d record; l public.cul_lotes; v_q numeric; v_area numeric; v_resto numeric; v_parte numeric; t integer; k integer; n integer := 0; v_c bigint;
begin
  if v_fin >= public.cul_hoy() then raise exception 'La depreciación se genera cuando termina el mes.'; end if;
  perform pg_advisory_xact_lock(4905, p_loc::integer);
  select sum(area_m2), count(*) into v_area, t from public.cul_lotes where localidad_id = p_loc and estado = 'ACTIVO' and not es_ejemplo and fecha_siembra <= v_fin; if t = 0 then return 0; end if;
  for d in select x.*, coalesce((select sum(valor) from public.cul_costos c where c.documento_id = x.id and c.estado = 'VIGENTE'), 0) acum from public.cul_documentos x where x.localidad_id = p_loc and x.tipo = 'INVERSIÓN' and x.estado = 'VIGENTE' and x.vida_meses > 0 and x.fecha <= v_fin
    and not exists (select 1 from public.cul_costos c where c.documento_id = x.id and c.estado = 'VIGENTE' and date_trunc('month', c.fecha) = make_date(p_anio, p_mes, 1)) order by x.id loop
    v_q := least(round((d.base - d.residual) / d.vida_meses, 2), d.base - d.residual - d.acum); continue when v_q <= 0; k := 0; v_resto := v_q; n := n + 1;
    for l in select * from public.cul_lotes where localidad_id = p_loc and estado = 'ACTIVO' and not es_ejemplo and fecha_siembra <= v_fin order by id loop
      k := k + 1; v_parte := case when k = t then v_resto else round(v_q * l.area_m2 / v_area, 2) end; v_resto := v_resto - v_parte;
      v_c := public.cul_costo_int(l, v_fin, null, 'DEPRECIACIÓN', 'DEPRECIACIÓN DE ' || d.descripcion, v_parte, 'DEPRECIACIÓN', null, null, null, null, null); update public.cul_costos set documento_id = d.id where id = v_c;
    end loop;
  end loop;
  return n;
end;
$f$;
create or replace function public.cul_depreciar(p_loc bigint, p_anio integer, p_mes integer) returns integer language plpgsql security definer set search_path = '' as $f$
begin perform public.cul_exige((select organizacion_id from public.localidades where id = p_loc)); return public.cul_depreciar_int(p_loc, p_anio, p_mes); end;
$f$;
-- El día 1 de cada mes se deprecia el mes anterior de todas las empresas con inversiones.
create or replace function public.cul_depreciar_todo_int() returns integer language plpgsql security definer set search_path = '' as $f$
declare x bigint; f date := (date_trunc('month', public.cul_hoy()) - interval '1 day')::date; n integer := 0;
begin
  for x in select distinct d.localidad_id from public.cul_documentos d left join public.cul_parametros p on p.localidad_id = d.localidad_id where d.tipo = 'INVERSIÓN' and d.estado = 'VIGENTE' and coalesce(p.contabiliza_auto, true) loop
    begin n := n + public.cul_depreciar_int(x, extract(year from f)::integer, extract(month from f)::integer); exception when others then raise warning 'Depreciación del cultivo en %: %', x, sqlerrm; end;
  end loop; return n;
end;
$f$;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.schedule('cultivo-depreciacion', '20 6 1 * *', 'select public.cul_depreciar_todo_int()'); end if;
end $$;

-- ---------- 7. Ventas y estado del lote ----------
create or replace function public.cul_venta_guardar(p_lote bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare l public.cul_lotes := public.cul_lote_int(p_lote); v_id bigint; v_kg numeric := (p->>'kg')::numeric; v_libre numeric; f date := public.cul_fecha((p->>'fecha')::date); v_iva numeric := round(coalesce((p->>'iva')::numeric, 0), 2); v numeric := round((p->>'total')::numeric, 2) - round(coalesce((p->>'iva')::numeric, 0), 2); v_f text := coalesce(nullif(p->>'forma', ''), 'CRÉDITO'); v_m bigint; v_c boolean; v_pr bigint; v_inv bigint; v_ex numeric; v_b bigint := (p->>'bodega_id')::bigint;
begin
  if coalesce(v_kg, 0) <= 0 then raise exception 'Escribe los kilos vendidos.'; end if; if coalesce(v, 0) <= 0 then raise exception 'Escribe el total de la venta.'; end if;
  select coalesce((select sum(kg_total - kg_rechazo) from public.cul_cortes where lote_id = l.id and estado = 'VIGENTE'), 0) - coalesce((select sum(kg) from public.cul_ventas where lote_id = l.id and estado = 'VIGENTE'), 0) into v_libre;
  if v_kg > v_libre + 0.005 then raise exception 'El lote solo tiene % kg cosechados sin vender.', trim_scale(v_libre); end if;
  if v_f = 'CRÉDITO' and nullif(trim(p->>'cliente'), '') is null then raise exception 'Escribe el cliente de la venta al crédito.'; end if;
  if v_f = 'FACTURADA' and nullif(trim(p->>'documento'), '') is null then raise exception 'Escribe el número de la factura.'; end if;
  if v_f = 'CONTADO' then v_m := public.cul_banco_int(l.localidad_id, p, f, v + v_iva, 'VENTA DE TOMATE · LOTE ' || l.codigo, p->>'cliente', true, l.es_ejemplo); end if;
  v_c := v_f = 'CONTADO' and p->>'medio' <> 'EFECTIVO';
  -- La fruta sale de la bodega donde entró con el corte. La venta facturada la descarga Facturación.
  select producto_id into v_pr from public.cul_variedades where id = l.variedad_id;
  if v_b is not null and v_pr is not null and v_f <> 'FACTURADA' and not l.es_ejemplo then
    perform pg_advisory_xact_lock(4901, v_pr::integer); select coalesce(sum(cantidad), 0) into v_ex from public.inventario_movimientos where producto_id = v_pr and bodega_id = v_b and localidad_id = l.localidad_id;
    if v_ex < v_kg then raise exception 'La bodega solo tiene % kg de tomate.', trim_scale(v_ex); end if;
    insert into public.inventario_movimientos (organizacion_id, localidad_id, producto_id, bodega_id, fecha, cantidad, costo_unitario, origen, lote, usuario, documento_fisico, observaciones)
    values (l.organizacion_id, l.localidad_id, v_pr, v_b, f, -v_kg, case when l.rendimiento_esperado > 0 then round(l.presupuesto / l.rendimiento_esperado, 4) else 0 end, 'VENTA', l.codigo, coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA'), left('VENTA ' || coalesce(p->>'documento', l.codigo), 60), 'VENTA DEL LOTE ' || l.codigo) returning id into v_inv;
  end if;
  insert into public.cul_ventas (organizacion_id, localidad_id, lote_id, etapa, fecha, cliente, documento, kg, valor, iva, forma, medio, cuenta_bancaria_id, referencia, vence, movimiento_id, inv_movimiento_id)
  values (l.organizacion_id, l.localidad_id, l.id, greatest(7, public.cul_etapa_de(l.id, f)), f, nullif(upper(trim(p->>'cliente')), ''), nullif(upper(trim(p->>'documento')), ''), v_kg, v, v_iva, v_f, case when v_f = 'CONTADO' then p->>'medio' end, case when v_c then (p->>'cuenta_bancaria_id')::bigint end, case when v_c then nullif(upper(trim(p->>'referencia')), '') end, case when v_f = 'CRÉDITO' then coalesce((p->>'vence')::date, f + 30) end, v_m, v_inv) returning id into v_id;
  return v_id;
end;
$f$;
create or replace function public.cul_venta_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare v public.cul_ventas;
begin
  select * into v from public.cul_ventas where id = p_id for update; perform public.cul_lote_int(v.lote_id);
  if v.estado = 'ANULADO' then raise exception 'Ya está anulada.'; end if; if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  if v.embarque_id is not null then raise exception 'Esta venta es de una exportación: anula la factura del embarque.'; end if;
  if exists (select 1 from public.cul_pagos where venta_id = v.id and estado = 'VIGENTE') then raise exception 'Tiene cobros registrados: anúlalos primero.'; end if;
  perform public.lot_movimiento_anular_int(v.movimiento_id, upper(trim(p_motivo)));
  update public.cul_ventas set estado = 'ANULADO', motivo_anulacion = upper(trim(p_motivo)), inv_movimiento_id = null where id = v.id;
  delete from public.inventario_movimientos where id = v.inv_movimiento_id;
end;
$f$;

-- ---------- 7b. Exportación: factura del embarque, cobro en moneda extranjera y enlace con Comercio exterior ----------
create or replace function public.cul_embarque_facturar(p_id bigint, p jsonb) returns numeric language plpgsql security definer set search_path = '' as $f$
declare m public.cul_embarques; f date := public.cul_fecha((p->>'fecha')::date); v_me numeric := round((p->>'valor_me')::numeric, 2); v_mon text := coalesce(nullif(p->>'moneda', ''), 'USD'); v_tc numeric := (p->>'tipo_cambio')::numeric; v_q numeric; v_f text := coalesce(nullif(p->>'forma', ''), 'CRÉDITO'); v_kg numeric; v_resto numeric; v_parte numeric; v_libre numeric; x record; n integer := 0; t integer; v_x bigint; v_g bigint; v_fac text := nullif(upper(trim(p->>'factura')), ''); v_cli text; v_dt text := nullif(upper(trim(p->>'duca')), '');
begin
  select * into m from public.cul_embarques where id = p_id for update; perform public.cul_exige(m.organizacion_id);
  if m.estado = 'ANULADO' then raise exception 'El embarque está anulado.'; end if; if m.es_ejemplo then raise exception 'El embarque es de ejemplo: no se factura.'; end if;
  if m.factura_estado = 'VIGENTE' then raise exception 'El embarque ya tiene la factura %.', m.factura; end if;
  if v_fac is null then raise exception 'Escribe el número de la factura de exportación.'; end if;
  v_cli := nullif(upper(trim(coalesce(nullif(p->>'cliente', ''), m.cliente))), ''); if v_cli is null then raise exception 'Escribe el cliente del exterior.'; end if;
  if v_mon = 'GTQ' then v_tc := 1; end if; if coalesce(v_me, 0) <= 0 or coalesce(v_tc, 0) <= 0 then raise exception 'Escribe el valor y el tipo de cambio.'; end if;
  select sum(kg), count(distinct lote_id) into v_kg, t from public.cul_tarimas where embarque_id = m.id; if coalesce(t, 0) = 0 then raise exception 'Agrega primero las tarimas del embarque.'; end if;
  if m.exportacion_id is not null and exists (select 1 from public.partidas_generadas g join public.partidas q on q.id = g.partida_id and q.estado = 'VIGENTE' where g.localidad_id = m.localidad_id and g.origen = 'EXPORTACIÓN' and g.referencia_id = m.exportacion_id) then v_f := 'FACTURADA'; end if;
  v_q := round(v_me * v_tc, 2); v_resto := v_q;
  for x in select a.lote_id, l.codigo, l.estado, sum(a.kg) kg from public.cul_tarimas a join public.cul_lotes l on l.id = a.lote_id where a.embarque_id = m.id group by 1, 2, 3 order by 1 loop
    if x.estado <> 'ACTIVO' then raise exception 'El lote % está %: reábrelo para facturar su fruta.', x.codigo, lower(x.estado); end if;
    select coalesce((select sum(kg_total - kg_rechazo) from public.cul_cortes where lote_id = x.lote_id and estado = 'VIGENTE'), 0) - coalesce((select sum(kg) from public.cul_ventas where lote_id = x.lote_id and estado = 'VIGENTE'), 0) into v_libre;
    if x.kg > v_libre + 0.005 then raise exception 'El lote % solo tiene % kg cosechados sin vender.', x.codigo, trim_scale(v_libre); end if;
    n := n + 1; v_parte := case when n = t then v_resto else round(v_q * x.kg / v_kg, 2) end; v_resto := v_resto - v_parte;
    insert into public.cul_ventas (organizacion_id, localidad_id, lote_id, etapa, fecha, cliente, documento, kg, valor, iva, forma, vence, embarque_id) values (m.organizacion_id, m.localidad_id, x.lote_id, 8, f, v_cli, v_fac, x.kg, v_parte, 0, v_f, f + 30, m.id);
  end loop;
  -- Expediente en Comercio exterior: se crea si el embarque no tiene uno.
  v_x := m.exportacion_id;
  if v_x is null then
    insert into public.com_exportaciones (organizacion_id, localidad_id, duca, fecha, cliente_nombre, pais_destino, incoterm, moneda_id, tipo_cambio, factura, valor_fob, flete, seguro, valor_total, valor_q, observaciones, usuario)
    values (m.organizacion_id, m.localidad_id, v_dt, f, v_cli, m.destino, nullif(p->>'incoterm', ''), (select id from public.monedas where iso = v_mon), v_tc, v_fac, v_me, 0, 0, v_me, v_q, 'EMBARQUE DE CULTIVO ' || m.numero, coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA')) returning id into v_x;
    insert into public.com_exportacion_lineas (exportacion_id, linea, producto_id, descripcion, cantidad, peso, valor, costo_unitario_q, costo_q)
    select v_x, row_number() over (order by l.codigo), va.producto_id, 'TOMATE ' || va.nombre || ' · LOTE ' || l.codigo, s.kg, s.kg, round(s.valor / v_tc, 2), round(coalesce(r.costo / nullif(r.kg_cortado - r.kg_rechazo, 0), 0), 4), round(s.kg * coalesce(r.costo / nullif(r.kg_cortado - r.kg_rechazo, 0), 0), 2)
    from public.cul_ventas s join public.cul_lotes l on l.id = s.lote_id join public.cul_variedades va on va.id = l.variedad_id join public.cul_lotes_resumen r on r.id = l.id where s.embarque_id = m.id and s.estado = 'VIGENTE';
    update public.com_exportaciones set costo_q = (select coalesce(sum(costo_q), 0) from public.com_exportacion_lineas where exportacion_id = v_x) where id = v_x;
  end if;
  for x in select * from public.cul_documentos where embarque_id = m.id and estado = 'VIGENTE' and (com_gasto_id is null or not exists (select 1 from public.com_exportacion_gastos g where g.id = com_gasto_id and g.exportacion_id = v_x)) loop
    insert into public.com_exportacion_gastos (exportacion_id, tipo, proveedor, documento, fecha, monto_q, iva_q, numero_factura) values (v_x, coalesce(x.clase, 'OTROS'), x.proveedor, x.documento, x.fecha, x.base, x.iva, x.documento) returning id into v_g; update public.cul_documentos set com_gasto_id = v_g where id = x.id;
  end loop;
  update public.com_exportaciones set gastos_q = (select coalesce(sum(monto_q), 0) from public.com_exportacion_gastos where exportacion_id = v_x) where id = v_x and costeada_en is null;
  update public.cul_embarques set factura = v_fac, factura_fecha = f, factura_estado = 'VIGENTE', factura_forma = v_f, moneda = v_mon, tipo_cambio = v_tc, valor_me = v_me, valor_q = v_q, vence = coalesce((p->>'vence')::date, f + 30), incoterm = nullif(p->>'incoterm', ''), duca = coalesce(v_dt, duca), cliente = v_cli, exportacion_propia = exportacion_id is null, exportacion_id = v_x where id = m.id;
  update public.cul_embarque_requisitos set listo = true, referencia = case when documento = 'DUCA' then v_dt else v_fac end, fecha = coalesce(fecha, f) where embarque_id = m.id and (documento = 'FACTURA' or (documento = 'DUCA' and v_dt is not null));
  return v_q;
end;
$f$;
create or replace function public.cul_embarque_factura_anular(p_id bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare m public.cul_embarques; v_m text := upper(trim(p_motivo));
begin
  select * into m from public.cul_embarques where id = p_id for update; perform public.cul_exige(m.organizacion_id);
  if m.factura_estado is distinct from 'VIGENTE' then raise exception 'El embarque no tiene factura vigente.'; end if; if nullif(v_m, '') is null then raise exception 'Escribe el motivo.'; end if;
  if exists (select 1 from public.cul_pagos where embarque_id = m.id and estado = 'VIGENTE') then raise exception 'Tiene cobros registrados: anúlalos primero.'; end if;
  if exists (select 1 from public.cul_ventas v join public.cul_lotes l on l.id = v.lote_id where v.embarque_id = m.id and v.estado = 'VIGENTE' and l.estado <> 'ACTIVO') then raise exception 'Un lote del embarque está cerrado: reábrelo primero.'; end if;
  if m.exportacion_propia and exists (select 1 from public.com_exportaciones where id = m.exportacion_id and inventario_en is not null) then raise exception 'La exportación ya salió de la bodega: revierte primero su salida en Comercio exterior.'; end if;
  update public.cul_ventas set estado = 'ANULADO', motivo_anulacion = v_m where embarque_id = m.id and estado = 'VIGENTE';
  update public.cul_embarques set factura_estado = 'ANULADA', exportacion_id = case when m.exportacion_propia then null else exportacion_id end, exportacion_propia = false where id = m.id;
  if m.exportacion_propia then update public.com_exportaciones set estado = 'ANULADA', motivo_anulacion = v_m, anulada_por = coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA'), anulada_en = now() where id = m.exportacion_id; end if;
end;
$f$;
create or replace function public.cul_embarque_cobrar(p_id bigint, p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare m public.cul_embarques; f date := public.cul_fecha((p->>'fecha')::date); v_me numeric := round((p->>'valor_me')::numeric, 2); v_tc numeric := (p->>'tipo_cambio')::numeric; v_sme numeric; v_sq numeric; v_q numeric; v_ap numeric; v_mov bigint; v_cob bigint; v_id bigint; v_ref text;
begin
  select * into m from public.cul_embarques where id = p_id for update; perform public.cul_exige(m.organizacion_id);
  if m.factura_estado is distinct from 'VIGENTE' or m.factura_forma <> 'CRÉDITO' then raise exception 'El embarque no tiene una factura de exportación por cobrar aquí.'; end if;
  if m.moneda = 'GTQ' then v_tc := 1; end if; if coalesce(v_me, 0) <= 0 or coalesce(v_tc, 0) <= 0 then raise exception 'Escribe el valor cobrado y el tipo de cambio.'; end if;
  if f < m.factura_fecha then raise exception 'El cobro no puede ser anterior a la factura.'; end if;
  select m.valor_me - coalesce(sum(valor_me), 0), m.valor_q - coalesce(sum(aplicado), 0) into v_sme, v_sq from public.cul_pagos where embarque_id = m.id and estado = 'VIGENTE';
  if v_me > v_sme then raise exception 'El saldo es de % %.', m.moneda, v_sme; end if;
  v_q := round(v_me * v_tc, 2); v_ap := case when v_me = v_sme then v_sq else round(v_me * m.tipo_cambio, 2) end;
  v_mov := public.cul_banco_int(m.localidad_id, p || jsonb_build_object('moneda', m.moneda, 'valor_me', v_me, 'tipo_cambio', v_tc), f, v_q, 'COBRO DE EXPORTACIÓN DE TOMATE · EMBARQUE ' || m.numero || ' · FACTURA ' || m.factura, m.cliente, true, false);
  v_ref := coalesce((select numero_documento from public.movimientos_bancarios where id = v_mov), nullif(upper(trim(p->>'referencia')), ''));
  if m.exportacion_id is not null then
    insert into public.com_exportacion_cobros (exportacion_id, fecha, forma_pago, referencia, banco, monto, tipo_cambio, monto_q, observaciones, usuario)
    values (m.exportacion_id, f, case p->>'medio' when 'TRANSFERENCIA' then 'TRANSFERENCIA' when 'CHEQUE' then 'CHEQUE' else 'OTRO' end, v_ref, (select numero from public.cuentas_bancarias where id = (p->>'cuenta_bancaria_id')::bigint), v_me, v_tc, v_q, 'COBRO REGISTRADO EN CULTIVO', coalesce((select upper(u.usuario) from public.perfiles u where u.id = (select auth.uid())), 'SISTEMA')) returning id into v_cob;
  end if;
  insert into public.cul_pagos (organizacion_id, localidad_id, embarque_id, fecha, valor, aplicado, valor_me, tipo_cambio, medio, cuenta_bancaria_id, referencia, movimiento_id, com_cobro_id)
  values (m.organizacion_id, m.localidad_id, m.id, f, v_q, v_ap, v_me, v_tc, p->>'medio', case when p->>'medio' <> 'EFECTIVO' then (p->>'cuenta_bancaria_id')::bigint end, v_ref, v_mov, v_cob) returning id into v_id;
  return v_id;
end;
$f$;
-- Un embarque facturado no cambia sus tarimas ni se anula. Una exportación del cultivo no se contabiliza dos veces.
create or replace function public.cul_embarque_cuidar_int() returns trigger language plpgsql security definer set search_path = '' as $f$
begin
  if tg_table_name = 'cul_tarimas' then
    if new.embarque_id is distinct from old.embarque_id and exists (select 1 from public.cul_embarques where id in (old.embarque_id, new.embarque_id) and factura_estado = 'VIGENTE') then raise exception 'El embarque ya está facturado: sus tarimas no cambian.'; end if;
  elsif tg_table_name = 'cul_embarques' then
    if new.estado = 'ANULADO' and old.estado <> 'ANULADO' and (new.factura_estado = 'VIGENTE' or exists (select 1 from public.cul_documentos where embarque_id = new.id and estado = 'VIGENTE')) then raise exception 'El embarque tiene factura o gastos vigentes: anúlalos primero.'; end if;
    if old.factura_estado = 'VIGENTE' and new.factura_estado = 'VIGENTE' and new.exportacion_id is distinct from old.exportacion_id then raise exception 'El embarque ya está facturado: su exportación no cambia.'; end if;
  elsif new.origen = 'EXPORTACIÓN' and exists (select 1 from public.cul_embarques where localidad_id = new.localidad_id and exportacion_id = new.referencia_id and factura_estado = 'VIGENTE' and factura_forma = 'CRÉDITO') then raise exception 'Esta exportación ya se contabilizó en Administración de Cultivos.';
  end if;
  return new;
end;
$f$;
drop trigger if exists cul_tarimas_facturado on public.cul_tarimas; create trigger cul_tarimas_facturado before update on public.cul_tarimas for each row execute function public.cul_embarque_cuidar_int();
drop trigger if exists cul_embarques_facturado on public.cul_embarques; create trigger cul_embarques_facturado before update on public.cul_embarques for each row execute function public.cul_embarque_cuidar_int();
drop trigger if exists partidas_generadas_cultivo on public.partidas_generadas; create trigger partidas_generadas_cultivo before insert on public.partidas_generadas for each row when (new.origen = 'EXPORTACIÓN') execute function public.cul_embarque_cuidar_int();
create or replace function public.cul_lote_estado(p_id bigint, p_accion text, p_motivo text default null, p_fecha date default null) returns void language plpgsql security definer set search_path = '' as $f$
declare l public.cul_lotes; f date; v_n integer;
begin
  if p_accion = 'REABRIR' then
    select * into l from public.cul_lotes where id = p_id for update; perform public.cul_exige(l.organizacion_id);
    if l.estado <> 'CERRADO' then raise exception 'Solo se reabre un lote cerrado.'; end if;
    update public.cul_lotes set estado = 'ACTIVO', fecha_cierre = null where id = l.id; return;
  end if;
  l := public.cul_lote_int(p_id);
  if p_accion = 'CERRAR' then
    f := public.cul_fecha(coalesce(p_fecha, public.cul_hoy()));
    if not exists (select 1 from public.cul_cortes where lote_id = l.id and estado = 'VIGENTE') then raise exception 'El lote no tiene cortes. Si se perdió, anúlalo con su motivo o registra el rechazo.'; end if;
    if exists (select 1 from public.cul_costos where lote_id = l.id and estado = 'VIGENTE' and fecha > f) or exists (select 1 from public.cul_cortes where lote_id = l.id and estado = 'VIGENTE' and fecha > f) or exists (select 1 from public.cul_ventas where lote_id = l.id and estado = 'VIGENTE' and fecha > f) then raise exception 'Hay costos, cortes o ventas posteriores a la fecha de cierre.'; end if;
    update public.cul_labores set estado = 'OMITIDA', observaciones = 'LOTE CERRADO' where lote_id = l.id and estado = 'PENDIENTE';
    update public.cul_lotes set estado = 'CERRADO', fecha_cierre = f where id = l.id;
  elsif p_accion = 'ANULAR' then
    if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
    select (select count(*) from public.cul_costos where lote_id = l.id and estado = 'VIGENTE') + (select count(*) from public.cul_cortes where lote_id = l.id and estado = 'VIGENTE') into v_n;
    if v_n > 0 then raise exception 'El lote tiene costos o cortes vigentes: anúlalos primero.'; end if;
    update public.cul_lotes set estado = 'ANULADO', motivo_anulacion = upper(trim(p_motivo)) where id = l.id;
  else raise exception 'Acción no válida.'; end if;
end;
$f$;

-- ---------- 8. Operaciones del periodo con su póliza ----------
create or replace function public.cul_ops_int(p_loc bigint, p_desde date, p_hasta date) returns table (origen text, ref bigint, fecha date) language sql stable security definer set search_path = '' as $f$
  select distinct public.cul_origen_costo_int(c), public.cul_ref_costo_int(c), c.fecha from public.cul_costos c join public.cul_lotes l on l.id = c.lote_id where c.localidad_id = p_loc and not l.es_ejemplo and c.valor > 0 and c.fecha between p_desde and p_hasta and public.cul_origen_costo_int(c) <> 'GASTO DE CULTIVO'
  union select d.tipo || ' DE CULTIVO', d.id, d.fecha from public.cul_documentos d left join public.cul_lotes l on l.id = d.lote_id where d.localidad_id = p_loc and not coalesce(l.es_ejemplo, false) and d.fecha between p_desde and p_hasta
  union select case when g.documento_id is not null then 'PAGO' else 'COBRO' end || ' DE CULTIVO', g.id, g.fecha from public.cul_pagos g left join public.cul_documentos d on d.id = g.documento_id left join public.cul_ventas v on v.id = g.venta_id left join public.cul_lotes l on l.id = coalesce(d.lote_id, v.lote_id) where g.localidad_id = p_loc and not coalesce(l.es_ejemplo, false) and g.fecha between p_desde and p_hasta
  union select 'VENTA DE CULTIVO', v.id, v.fecha from public.cul_ventas v join public.cul_lotes l on l.id = v.lote_id where v.localidad_id = p_loc and not l.es_ejemplo and v.embarque_id is null and v.fecha between p_desde and p_hasta
  union select 'EXPORTACIÓN DE CULTIVO', m.id, m.factura_fecha from public.cul_embarques m where m.localidad_id = p_loc and not m.es_ejemplo and m.factura_estado is not null and m.factura_fecha between p_desde and p_hasta
  union select 'CIERRE DE CULTIVO', l.id, l.fecha_cierre from public.cul_lotes l where l.localidad_id = p_loc and not l.es_ejemplo and l.estado = 'CERRADO' and l.fecha_cierre between p_desde and p_hasta;
$f$;
create or replace function public.cul_operaciones(p_loc bigint, p_desde date, p_hasta date) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare r record; a jsonb; v jsonb := '[]'; p public.partidas; v_s text; v_m text;
begin
  if not exists (select 1 from public.localidades where id = p_loc and organizacion_id = any (public.cul_organizaciones())) then raise exception 'No tienes permiso para ver esa empresa.'; end if;
  if p_hasta - p_desde > 400 then raise exception 'Elige un periodo de hasta un año.'; end if;
  for r in select * from public.cul_ops_int(p_loc, p_desde, p_hasta) order by 3, 1, 2 loop
    a := public.cul_asiento_int(p_loc, r.origen, r.ref); p := null; select * into p from public.partidas where id = public.salud_partida_vigente(p_loc, r.origen, r.ref); v_m := null;
    if a is null then
      if r.origen not in ('INVERSIÓN DE CULTIVO', 'VENTA DE CULTIVO', 'EXPORTACIÓN DE CULTIVO') then continue; end if;
      v_s := 'EN OTRO MÓDULO'; v_m := 'La póliza sale de ' || case when r.origen like 'VENTA%' then 'Facturación' when r.origen like 'EXPORT%' then 'Facturación o Comercio exterior' else 'Compras o Activos fijos' end || '.';
      a := case when r.origen like 'VENTA%' then (select jsonb_build_object('desc', 'VENTA DE TOMATE · LOTE ' || l.codigo || ' · DOC. ' || x.documento, 'monto', x.valor + x.iva, 'etapas', jsonb_build_array(x.etapa), 'estado', x.estado) from public.cul_ventas x join public.cul_lotes l on l.id = x.lote_id where x.id = r.ref)
        when r.origen like 'EXPORT%' then (select jsonb_build_object('desc', 'EXPORTACIÓN DE TOMATE · EMBARQUE ' || x.numero || ' · FACTURA ' || x.factura, 'monto', x.valor_q, 'etapas', '[8]'::jsonb, 'estado', replace(x.factura_estado, 'ANULADA', 'ANULADO')) from public.cul_embarques x where x.id = r.ref)
        else (select jsonb_build_object('desc', 'INVERSIÓN DE CULTIVO: ' || x.descripcion, 'monto', x.total, 'etapas', jsonb_build_array(x.etapa), 'estado', x.estado) from public.cul_documentos x where x.id = r.ref) end;
      if a->>'estado' = 'ANULADO' then continue; end if;
    elsif a->>'estado' <> 'OPERADO' or (a->>'monto')::numeric = 0 then if p.id is null then continue; end if; v_s := 'POR ANULAR'; v_m := 'La operación se anuló y su póliza sigue vigente.';
    elsif p.id is not null then v_s := 'CONTABILIZADA';
    else v_s := 'PENDIENTE'; v_m := case when jsonb_array_length(a->'faltan') > 0 then 'Falta la cuenta contable de: ' || (select string_agg(x, ', ') from jsonb_array_elements_text(a->'faltan') x) || '.' when public.periodo_cerrado(p_loc, extract(year from r.fecha)::integer, extract(month from r.fecha)::integer) then 'El mes está cerrado en Contabilidad.' else 'Lista para contabilizar.' end; end if;
    v := v || jsonb_build_object('id', r.origen || '|' || r.ref, 'origen', r.origen, 'ref', r.ref, 'fecha', r.fecha, 'descripcion', a->>'desc', 'monto', (a->>'monto')::numeric, 'etapas', a->'etapas', 'lineas', a->'lineas', 'situacion', v_s, 'motivo', v_m, 'partida_id', p.id, 'partida', case when p.id is not null then p.mes || '-' || p.numero || '/' || p.anio end);
  end loop;
  return v;
end;
$f$;
-- Contabiliza lo pendiente del mes: costos y pagos primero, los cierres de lote al final.
create or replace function public.cul_contabilizar(p_loc bigint, p_anio integer, p_mes integer) returns jsonb language plpgsql security definer set search_path = '' as $f$
declare r record; n integer := 0; err jsonb := '[]'; a jsonb; v bigint;
begin
  perform public.cul_exige((select organizacion_id from public.localidades where id = p_loc));
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede contabilizar.'; end if;
  for r in select o.*, public.salud_partida_vigente(p_loc, o.origen, o.ref) ya from public.cul_ops_int(p_loc, make_date(p_anio, p_mes, 1), (make_date(p_anio, p_mes, 1) + interval '1 month - 1 day')::date) o order by o.origen = 'CIERRE DE CULTIVO', o.fecha, o.origen, o.ref loop
    begin v := public.cul_sincronizar_int(p_loc, r.origen, r.ref); if v is distinct from r.ya then n := n + 1; end if;
    exception when others then a := public.cul_asiento_int(p_loc, r.origen, r.ref); err := err || jsonb_build_array((a->>'desc') || ': ' || sqlerrm); end;
  end loop;
  return jsonb_build_object('creadas', n, 'errores', err);
end;
$f$;

-- ---------- 9. Costos con su póliza ----------
drop view if exists public.cul_costos_resumen;
-- El control anterior por mes quedó sin uso: se quita solo si está vacío.
do $$ begin
  if to_regclass('public.cul_contabilizaciones') is null then return; end if;
  if not exists (select 1 from public.cul_contabilizaciones) then alter table public.cul_costos drop column if exists contabilizacion_id; drop table public.cul_contabilizaciones; end if;
end $$;
create view public.cul_costos_resumen with (security_invoker = true) as
select c.*, l.codigo lote, l.es_ejemplo, p.nombre producto, d.forma, d.proveedor, d.documento, d.modulo, d.embarque_id, t.id partida_id, t.mes || '-' || t.numero || '/' || t.anio partida
from public.cul_costos c join public.cul_lotes l on l.id = c.lote_id left join public.productos p on p.id = c.producto_id left join public.cul_documentos d on d.id = c.documento_id
left join lateral (select q.id, q.mes, q.numero, q.anio from public.partidas_generadas g join public.partidas q on q.id = g.partida_id and q.estado = 'VIGENTE' where g.localidad_id = c.localidad_id and g.referencia_id = coalesce(c.labor_id, c.aplicacion_id, case when c.origen = 'DEPRECIACIÓN' then c.documento_id * 1000000 + extract(year from c.fecha)::integer * 100 + extract(month from c.fecha)::integer else c.documento_id end)
  and g.origen = case when c.labor_id is not null then 'LABOR DE CULTIVO' when c.aplicacion_id is not null then 'APLICACIÓN DE CULTIVO' when c.origen = 'DEPRECIACIÓN' then 'DEPRECIACIÓN DE CULTIVO' else 'GASTO DE CULTIVO' end order by q.id desc limit 1) t on true;
revoke all on public.cul_costos_resumen from anon, authenticated; grant select on public.cul_costos_resumen to authenticated;
-- ---------- 10. Menú y permisos de las funciones ----------
do $$
declare v_mod bigint := (select id from public.modulos_sistema where siglas = 'CUL' limit 1); o record; f record;
begin
  for o in select * from (values ('servicios', 'Finanzas del cultivo', 'cul-gastos', 'Gastos y pagos'), ('servicios', 'Finanzas del cultivo', 'cul-inversiones', 'Inversiones y depreciación'), ('servicios', 'Finanzas del cultivo', 'cul-ingresos', 'Ingresos y cobros'), ('consultas', 'Consultas', 'cul-finanzas', 'Finanzas por etapa')) as x(grupo, subgrupo, clave, nombre) loop
    if v_mod is not null and not exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = o.clave) then
      insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) select v_mod, o.grupo, o.subgrupo, o.clave, o.nombre, coalesce(max(orden), 0) + 1 from public.opciones_sistema;
    end if;
  end loop;
  for f in select p.oid::regprocedure::text firma, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'cul\_%' and p.proname not in ('cul_preparar', 'cul_organizaciones', 'cul_editables') loop
    if f.proname = 'cul_cuenta' then execute format('drop function %s', f.firma); continue; end if;
    execute format('revoke all on function %s from public, anon, authenticated', f.firma);
    if f.proname !~ '_int$' and f.proname not in ('cul_exige', 'cul_fecha', 'cul_etapa_de') then execute format('grant execute on function %s to authenticated', f.firma); end if;
  end loop;
end $$;
-- Si el inventario propio del cultivo (736) ya está instalado, lo que este script vuelve a crear se deja como él lo necesita.
do $$ begin if to_regprocedure('public.cul_inventario_propio_int()') is not null then perform public.cul_inventario_propio_int(); end if; end $$;
notify pgrst, 'reload schema';
select 'Cultivo de Tomate: contabilidad automática por etapa instalada. Asigna las cuentas en Catálogos › Cuentas contables.' resultado;
