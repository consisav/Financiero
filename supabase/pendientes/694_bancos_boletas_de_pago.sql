-- 694 · Caja y Bancos · Procesos: boletas de pago a proveedores (lote de la banca en línea).
--   Cada boleta (PDF o fotografía del banco) se guarda con su maestro, su detalle por proveedor y las facturas que paga.
--   Contabilización automática: la boleta crea su nota de débito con la partida (cuentas por pagar contra el banco) y abona
--   las facturas. Al cargar el estado de cuenta, la línea del débito se cuadra sola con la boleta.
-- Se puede ejecutar varias veces: no borra ni cambia lo registrado. Requiere 460, 591 y 592 (estado de cuenta) y 686 (datos por empresa).
begin;

-- ---------- Parte 1: tablas ----------
create table if not exists public.banco_boletas (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  numero integer not null,
  cuenta_bancaria_id bigint not null references public.cuentas_bancarias (id),
  lote text not null check (length(trim(lote)) between 1 and 60),
  empresa text, convenio text, tipo_convenio text, usuario_creador text, cuenta_debitar text,
  fecha date not null,
  fecha_creacion timestamp, fecha_aplicacion timestamp,
  operaciones integer,
  monto_total numeric(18, 2) not null check (monto_total > 0),
  valor numeric(18, 2) not null check (valor >= 0),
  observaciones text,
  ruta text unique, archivo text, tipo text, tamano bigint,
  estado text not null default 'REGISTRADA' check (estado in ('REGISTRADA', 'ANULADA')),
  motivo_anulacion text,
  movimiento_id bigint references public.movimientos_bancarios (id) on delete set null,
  nota_propia boolean not null default false,
  usuario text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz not null default now(),
  modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, numero),
  check (estado = 'REGISTRADA' or nullif(trim(motivo_anulacion), '') is not null)
);
comment on table public.banco_boletas is 'Boletas de pago a proveedores (lote de la banca en línea). valor: suma de los créditos que el banco operó; movimiento_id: nota de débito que la contabiliza; nota_propia: la nota la creó la boleta.';
create unique index if not exists banco_boletas_lote on public.banco_boletas (cuenta_bancaria_id, upper(lote)) where estado = 'REGISTRADA';
create index if not exists banco_boletas_loc on public.banco_boletas (localidad_id, fecha);
create index if not exists banco_boletas_mov on public.banco_boletas (movimiento_id) where movimiento_id is not null;

create table if not exists public.banco_boleta_lineas (
  id bigint generated always as identity primary key,
  boleta_id bigint not null references public.banco_boletas (id) on delete cascade,
  linea integer not null,
  cuenta text, identificador text, nombre text, descripcion text, estatus text,
  monto numeric(18, 2) not null check (monto > 0),
  operada boolean not null default true,
  num_facturas integer,
  proveedor_id bigint references public.proveedores (id),
  unique (boleta_id, linea)
);
create index if not exists banco_boleta_lineas_prov on public.banco_boleta_lineas (proveedor_id) where proveedor_id is not null;

create table if not exists public.banco_boleta_facturas (
  id bigint generated always as identity primary key,
  linea_id bigint not null references public.banco_boleta_lineas (id) on delete cascade,
  numero text,
  compra_id bigint references public.compras (id),
  abono numeric(18, 2) not null check (abono > 0)
);
comment on table public.banco_boleta_facturas is 'Facturas que paga cada línea de la boleta. Sin compra_id: factura todavía no registrada en compras o valor sin factura.';
create index if not exists banco_boleta_facturas_linea on public.banco_boleta_facturas (linea_id);
create index if not exists banco_boleta_facturas_compra on public.banco_boleta_facturas (compra_id) where compra_id is not null;

-- Cuenta del banco de cada proveedor: se aprende de las boletas registradas.
create table if not exists public.banco_boleta_cuentas (
  localidad_id bigint not null references public.localidades (id),
  cuenta text not null,
  proveedor_id bigint not null references public.proveedores (id) on delete cascade,
  nombre text, modificado_en timestamptz not null default now(),
  primary key (localidad_id, cuenta)
);

-- Reglas de la contabilización automática de cada empresa.
create table if not exists public.banco_boleta_reglas (
  localidad_id bigint primary key references public.localidades (id),
  momento text not null default 'REGISTRAR' check (momento in ('REGISTRAR', 'CUADRAR', 'MANUAL')),
  cuenta_bienes_id bigint references public.cuentas (id),
  cuenta_servicios_id bigint references public.cuentas (id),
  cuenta_sin_factura_id bigint references public.cuentas (id),
  creado_por uuid, creado_por_nombre text, creado_en timestamptz not null default now(),
  modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz
);

alter table public.banco_ec_lineas add column if not exists boleta_id bigint references public.banco_boletas (id) on delete set null;
create index if not exists banco_ec_lineas_boleta on public.banco_ec_lineas (boleta_id) where boleta_id is not null;

drop trigger if exists banco_boletas_auditar on public.banco_boletas;
create trigger banco_boletas_auditar before insert or update on public.banco_boletas for each row execute function public.auditar();
drop trigger if exists banco_boleta_reglas_auditar on public.banco_boleta_reglas;
create trigger banco_boleta_reglas_auditar before insert or update on public.banco_boleta_reglas for each row execute function public.auditar();

-- ---------- Parte 2: permisos (solo lectura directa; se registra con las funciones de la parte 3) ----------
do $p$
declare t text;
begin
  foreach t in array array['banco_boletas', 'banco_boleta_lineas', 'banco_boleta_facturas', 'banco_boleta_cuentas', 'banco_boleta_reglas'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists "%s: leer" on public.%I', t, t);
  end loop;
end $p$;
create policy "banco_boletas: leer" on public.banco_boletas for select to authenticated
  using (public.usuario_activo() and ((select public.es_superadmin_global()) or organizacion_id = any ((select public.mis_organizaciones())::bigint[])));
create policy "banco_boleta_lineas: leer" on public.banco_boleta_lineas for select to authenticated
  using (exists (select 1 from public.banco_boletas b where b.id = boleta_id));
create policy "banco_boleta_facturas: leer" on public.banco_boleta_facturas for select to authenticated
  using (exists (select 1 from public.banco_boleta_lineas l where l.id = linea_id));
create policy "banco_boleta_cuentas: leer" on public.banco_boleta_cuentas for select to authenticated
  using (public.usuario_activo() and public.hos_org_mia((select o.organizacion_id from public.localidades o where o.id = localidad_id)));
create policy "banco_boleta_reglas: leer" on public.banco_boleta_reglas for select to authenticated
  using (public.usuario_activo() and public.hos_org_mia((select o.organizacion_id from public.localidades o where o.id = localidad_id)));

-- Archivos: bucket privado, carpeta organización/empresa/…
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('banco-boletas', 'banco-boletas', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "banco boletas: leer" on storage.objects;
create policy "banco boletas: leer" on storage.objects for select to authenticated using (bucket_id = 'banco-boletas' and public.usuario_activo()
  and ((select public.es_superadmin_global()) or (storage.foldername(objects.name))[1] = any ((select public.mis_organizaciones())::text[])));
drop policy if exists "banco boletas: subir" on storage.objects;
create policy "banco boletas: subir" on storage.objects for insert to authenticated with check (bucket_id = 'banco-boletas' and public.puede_editar_catalogos()
  and exists (select 1 from public.localidades l where l.id::text = (storage.foldername(objects.name))[2] and l.organizacion_id::text = (storage.foldername(objects.name))[1] and public.hos_org_mia(l.organizacion_id)));
-- Solo se quita un archivo recién subido que no quedó registrado (si falló el registro).
drop policy if exists "banco boletas: quitar" on storage.objects;
create policy "banco boletas: quitar" on storage.objects for delete to authenticated using (bucket_id = 'banco-boletas' and owner = (select auth.uid())
  and not exists (select 1 from public.banco_boletas b where b.ruta = objects.name));

-- ---------- Parte 3: funciones ----------
create or replace function public.banco_boleta_permiso(p_loc bigint) returns void
language plpgsql stable security definer set search_path = '' as $f$
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede registrar o contabilizar boletas de pago.'; end if;
  if not coalesce(public.hos_org_mia((select organizacion_id from public.localidades where id = p_loc)), false) then raise exception 'La boleta es de una empresa a la que no tienes acceso.'; end if;
end $f$;

-- Reglas vigentes: las guardadas o, mientras no se definan, las cuentas por pagar del catálogo reconocidas por su nombre.
do $guarda$ begin if to_regclass('public.banco_boleta_reversiones') is null then execute $q$
create or replace function public.banco_boleta_regla(p_loc bigint, p_catalogo bigint) returns public.banco_boleta_reglas
language plpgsql stable security definer set search_path = '' as $f$
declare r public.banco_boleta_reglas; v_gen bigint;
begin
  select * into r from public.banco_boleta_reglas where localidad_id = p_loc;
  if r.localidad_id is null then r.localidad_id := p_loc; r.momento := 'REGISTRAR'; end if;
  if r.cuenta_bienes_id is null or r.cuenta_servicios_id is null then
    select c.id into v_gen from public.cuentas c where c.catalogo_id = p_catalogo and c.vigente and upper(c.nombre) = 'PROVEEDORES LOCALES'
      and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = c.id) order by c.codigo limit 1;
    r.cuenta_bienes_id := coalesce(r.cuenta_bienes_id, (select c.id from public.cuentas c where c.catalogo_id = p_catalogo and c.vigente and upper(c.nombre) = 'CXP DE BIENES' order by c.codigo limit 1), v_gen);
    r.cuenta_servicios_id := coalesce(r.cuenta_servicios_id, (select c.id from public.cuentas c where c.catalogo_id = p_catalogo and c.vigente and upper(c.nombre) = 'CXP DE SERVICIOS' order by c.codigo limit 1), v_gen);
  end if;
  return r;
end $f$;$q$; end if; end $guarda$; -- el script 697 trae la versión vigente

-- Asiento de una boleta (registrada o en revisión). p_det: [{proveedor_id, compra_id, numero, abono}] en la moneda de la cuenta.
-- Cuenta por pagar: la de la compra; si no tiene, según su clasificación (bienes o servicios). Factura sin registrar: la cuenta
-- definida en las reglas o, si no hay, la cuenta por pagar con la que más se le ha pagado al proveedor.
do $guarda$ begin if to_regclass('public.banco_boleta_reversiones') is null then execute $q$
create or replace function public.banco_boleta_asiento(p_loc bigint, p_cuenta_bancaria bigint, p_det jsonb, p_tipo_cambio numeric default 1) returns jsonb
language plpgsql stable security definer set search_path = '' as $f$
declare cb public.cuentas_bancarias; r public.banco_boleta_reglas; v_cat bigint; v_tc numeric := coalesce(nullif(p_tipo_cambio, 0), 1); v_ls jsonb; v_tot numeric; v_err text; v_bancoc record;
begin
  if not public.usuario_activo() or not coalesce(public.hos_org_mia((select organizacion_id from public.localidades where id = p_loc)), false) then raise exception 'Sin acceso a la empresa.'; end if;
  select * into cb from public.cuentas_bancarias where id = p_cuenta_bancaria and localidad_id = p_loc;
  if cb.id is null then raise exception 'La cuenta bancaria no es de la empresa.'; end if;
  if cb.cuenta_id is null then return jsonb_build_object('lineas', '[]'::jsonb, 'error', format('La cuenta bancaria %s no tiene cuenta contable: defínela en Bancos · Cuentas bancarias.', cb.numero)); end if;
  select c.catalogo_id, c.codigo, c.nombre into v_bancoc from public.cuentas c where c.id = cb.cuenta_id; v_cat := v_bancoc.catalogo_id;
  if (select iso from public.monedas where id = cb.moneda_id) = 'GTQ' then v_tc := 1; end if;
  r := public.banco_boleta_regla(p_loc, v_cat);
  with d as (
    select o, nullif(x ->> 'proveedor_id', '')::bigint prov, nullif(x ->> 'compra_id', '')::bigint comp, nullif(trim(x ->> 'numero'), '') num, round((x ->> 'abono')::numeric, 2) abono
    from jsonb_array_elements(coalesce(p_det, '[]'::jsonb)) with ordinality j(x, o) where coalesce((x ->> 'abono')::numeric, 0) > 0),
  c as (
    select d.*, coalesce(p.nombre_comercial, p.nombre_fiscal, 'Sin proveedor') nom,
      case when d.comp is not null then coalesce(k.cuenta_pagar_id, case when upper(coalesce(k.clasificacion, '')) ~ '^(BIENES|COMBUSTIBLE)' then r.cuenta_bienes_id else r.cuenta_servicios_id end)
        else coalesce(r.cuenta_sin_factura_id,
          (select l.cuenta_id from public.movimientos_bancarios m join public.movimiento_lineas l on l.movimiento_id = m.id and l.debe > 0
            where m.localidad_id = p_loc and m.estado = 'ACTIVO' and m.tipo in ('NOTA_DEBITO', 'CHEQUE') and m.tercero_codigo = p.codigo::text and l.cuenta_id in (r.cuenta_bienes_id, r.cuenta_servicios_id)
            group by l.cuenta_id order by count(*) desc limit 1), r.cuenta_servicios_id) end cta
    from d left join public.proveedores p on p.id = d.prov left join public.compras k on k.id = d.comp),
  g as (select cta, prov, nom, min(o) o, sum(round(abono * v_tc, 2)) debe, string_agg(coalesce(num, 'SIN FACTURA'), ', ' order by o) docs from c group by cta, prov, nom)
  select coalesce(jsonb_agg(jsonb_build_object('cuenta_id', g.cta, 'cuenta', q.codigo, 'nombre', q.nombre, 'proveedor_id', g.prov, 'concepto', left(g.nom || ' · FAC ' || g.docs, 200), 'debe', g.debe, 'haber', 0) order by g.o), '[]'::jsonb),
         coalesce(sum(g.debe), 0),
         max(case when g.cta is null then 'Define las cuentas por pagar en las reglas de contabilización.' when q.catalogo_id is distinct from v_cat then 'Una cuenta por pagar de las reglas no es del catálogo de la cuenta bancaria.' end)
    into v_ls, v_tot, v_err from g left join public.cuentas q on q.id = g.cta;
  if v_tot > 0 then
    v_ls := v_ls || jsonb_build_array(jsonb_build_object('cuenta_id', cb.cuenta_id, 'cuenta', v_bancoc.codigo, 'nombre', v_bancoc.nombre, 'concepto', 'PAGO A PROVEEDORES', 'debe', 0, 'haber', v_tot));
  end if;
  return jsonb_build_object('lineas', v_ls, 'total', v_tot, 'error', v_err);
end $f$;$q$; end if; end $guarda$; -- el script 697 trae la versión vigente

do $guarda$ begin if to_regclass('public.banco_boleta_reversiones') is null then execute $q$
create or replace function public.banco_boleta_detalle(p_boleta bigint) returns jsonb
language sql stable security definer set search_path = '' as $f$
  select coalesce(jsonb_agg(jsonb_build_object('proveedor_id', l.proveedor_id, 'compra_id', f.compra_id, 'numero', f.numero, 'abono', f.abono) order by l.linea, f.id), '[]'::jsonb)
  from public.banco_boleta_lineas l join public.banco_boleta_facturas f on f.linea_id = l.id where l.boleta_id = p_boleta and l.operada;
$f$;$q$; end if; end $guarda$; -- el script 697 trae la versión vigente

-- Lo que le falta a una boleta para contabilizarse sola (null: está completa). p_minimo: solo lo indispensable para contabilizarla a mano.
-- Con el script 695 esta función ya tiene su versión nueva: no se regresa.
do $guarda$ begin if to_regprocedure('public.banco_boleta_vincular(bigint)') is null then execute $q$
create or replace function public.banco_boleta_falta(p_boleta bigint, p_minimo boolean default false) returns text
language plpgsql stable security definer set search_path = '' as $f$
declare v text;
begin
  select string_agg(coalesce(l.nombre, 'línea ' || l.linea), ', ' order by l.linea) into v from public.banco_boleta_lineas l where l.boleta_id = p_boleta and l.operada and l.proveedor_id is null;
  if v is not null then return 'Falta elegir el proveedor de: ' || v || '.'; end if;
  select string_agg(coalesce(l.nombre, 'línea ' || l.linea), ', ' order by l.linea) into v from public.banco_boleta_lineas l where l.boleta_id = p_boleta and l.operada
    and l.monto <> coalesce((select sum(f.abono) from public.banco_boleta_facturas f where f.linea_id = l.id), 0);
  if v is not null then return 'Las facturas no suman lo pagado a: ' || v || '.'; end if;
  if p_minimo then return null; end if;
  select string_agg(distinct coalesce(l.nombre, '') || coalesce(' (' || f.numero || ')', ''), ', ') into v from public.banco_boleta_lineas l join public.banco_boleta_facturas f on f.linea_id = l.id
    where l.boleta_id = p_boleta and l.operada and f.compra_id is null;
  if v is not null then return 'Hay facturas sin registrar en compras: ' || v || '.'; end if;
  return null;
end $f$$q$; end if; end $guarda$;

-- Línea del estado de cuenta que corresponde a la boleta: mismo débito, misma cuenta y hasta 7 días de diferencia.
do $guarda$ begin if to_regclass('public.banco_boleta_reversiones') is null then execute $q$
create or replace function public.banco_boleta_buscar_linea(p_boleta bigint) returns bigint
language sql stable security definer set search_path = '' as $f$
  select l.id from public.banco_boletas b
    join public.banco_estados_cuenta e on e.cuenta_bancaria_id = b.cuenta_bancaria_id and e.estado <> 'APLICADO'
    join public.banco_ec_lineas l on l.estado_cuenta_id = e.id and l.estado = 'PENDIENTE' and l.debito = b.valor and abs(l.fecha - b.fecha) <= 7 and (l.boleta_id is null or l.boleta_id = b.id)
  where b.id = p_boleta and b.estado = 'REGISTRADA' and b.valor > 0
  order by (l.boleta_id is not distinct from b.id) desc, (upper(coalesce(l.descripcion, '')) like '%PROVEEDOR%') desc, abs(l.fecha - b.fecha), l.linea limit 1;
$f$;$q$; end if; end $guarda$; -- el script 697 trae la versión vigente

-- Contabiliza la boleta: crea la nota de débito con sus facturas, su detalle contable y su partida, y la cuadra con el estado de cuenta.
do $guarda$ begin if to_regclass('public.banco_boleta_reversiones') is null then execute $q$
create or replace function public.banco_boleta_contabilizar(p_boleta bigint, p_forzar boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare b public.banco_boletas; cb public.cuentas_bancarias; v_falta text; v_a jsonb; v_id bigint; v_folio integer; v_part text; v_pid bigint; v_tc numeric := 1; v_np integer; v_prov public.proveedores; v_linea bigint; v_docs text; v_ya boolean := false; x record;
begin
  select * into b from public.banco_boletas where id = p_boleta for update;
  if b.id is null then raise exception 'La boleta no existe.'; end if;
  perform public.banco_boleta_permiso(b.localidad_id);
  if b.estado = 'ANULADA' then raise exception 'La boleta del lote % está anulada.', b.lote; end if;
  if b.movimiento_id is not null and exists (select 1 from public.movimientos_bancarios where id = b.movimiento_id and estado = 'ACTIVO') then raise exception 'La boleta del lote % ya está contabilizada.', b.lote; end if;
  if b.valor <= 0 then raise exception 'La boleta no tiene pagos operados por el banco.'; end if;
  select * into cb from public.cuentas_bancarias where id = b.cuenta_bancaria_id;

  -- Si la nota de débito del lote ya está en bancos (registrada a mano o cargada), se enlaza: no se duplica el pago.
  select m.id, m.folio into v_id, v_folio from public.movimientos_bancarios m
    where m.cuenta_bancaria_id = cb.id and m.tipo = 'NOTA_DEBITO' and m.estado = 'ACTIVO' and m.valor_cuenta = b.valor and abs(m.fecha - b.fecha) <= 7
      and public.banco_doc_norm(m.numero_documento) = public.banco_doc_norm(b.lote)
      and not exists (select 1 from public.banco_boletas o where o.movimiento_id = m.id and o.id <> b.id) order by abs(m.fecha - b.fecha), m.id limit 1;
  if v_id is not null then
    v_ya := true;
  else
    v_falta := public.banco_boleta_falta(b.id, p_forzar);
    if v_falta is not null then raise exception '%', v_falta; end if;
    if (select iso from public.monedas where id = cb.moneda_id) <> 'GTQ' then
      v_tc := (select t.valor_venta from public.tipos_cambio t where t.moneda_id = cb.moneda_id and t.fecha <= b.fecha order by t.fecha desc limit 1);
      if v_tc is null then raise exception 'No hay tipo de cambio para la fecha de la boleta.'; end if;
    end if;
    v_a := public.banco_boleta_asiento(b.localidad_id, cb.id, public.banco_boleta_detalle(b.id), v_tc);
    if v_a ->> 'error' is not null then raise exception '%', v_a ->> 'error'; end if;
    perform 1 from public.compras where id in (select f.compra_id from public.banco_boleta_facturas f join public.banco_boleta_lineas l on l.id = f.linea_id where l.boleta_id = b.id and l.operada) for update;
    for x in select s.numero, s.estado, s.pendiente, s.moneda_id, s.tipo_cambio, sum(f.abono) abono from public.banco_boleta_facturas f join public.banco_boleta_lineas l on l.id = f.linea_id join public.compras_saldo s on s.id = f.compra_id
             where l.boleta_id = b.id and l.operada group by 1, 2, 3, 4, 5 loop
      if x.estado <> 'ACTIVA' then raise exception 'La compra % está anulada.', x.numero; end if;
      if (case when x.moneda_id = cb.moneda_id then x.abono else round(x.abono / coalesce(nullif(x.tipo_cambio, 0), 1), 2) end) > x.pendiente + 0.01 then
        raise exception 'El abono a la compra % (%) pasa de su pendiente (%).', x.numero, to_char(x.abono, 'FM999,999,990.00'), to_char(x.pendiente, 'FM999,999,990.00');
      end if;
    end loop;
    select count(distinct l.proveedor_id), string_agg(distinct f.numero, ', ') into v_np, v_docs from public.banco_boleta_lineas l left join public.banco_boleta_facturas f on f.linea_id = l.id where l.boleta_id = b.id and l.operada;
    if v_np = 1 then select p.* into v_prov from public.proveedores p where p.id = (select max(l.proveedor_id) from public.banco_boleta_lineas l where l.boleta_id = b.id and l.operada); end if;
    perform set_config('fin.banco', 'si', true);
    insert into public.movimientos_bancarios (organizacion_id, localidad_id, cuenta_bancaria_id, tipo, numero_documento, fecha, moneda_id, tipo_cambio, valor, descripcion, tipo_tercero, tercero_codigo, tercero_nombre, tipo_operacion, deposito_por)
    values (b.organizacion_id, b.localidad_id, cb.id, 'NOTA_DEBITO', b.lote, b.fecha, cb.moneda_id, v_tc, b.valor, left('PAGO A PROVEEDORES LOTE ' || b.lote || coalesce(' · FAC ' || v_docs, ''), 300), 'PROVEEDOR SERVICIOS',
            v_prov.codigo::text, coalesce(v_prov.nombre_comercial, 'VARIOS PROVEEDORES'), 'PAGO A PROVEEDORES', coalesce(v_prov.nombre_comercial, 'VARIOS PROVEEDORES'))
    returning id, folio into v_id, v_folio;
    insert into public.movimiento_documentos (movimiento_id, tipo, serie, numero, tercero, nombre, valor, valor_ml, abono, abono_ml, fecha, estado, compra_id)
    select v_id, case when s.id is null then 'OTRO' else 'FACTURA' end, s.serie, coalesce(s.documento, f.numero, 'SIN FACTURA'), p.codigo::text, coalesce(p.nombre_comercial, p.nombre_fiscal),
           n.v, round(n.v * v_tc, 2), f.abono, round(f.abono * v_tc, 2), coalesce(s.fecha_documento, b.fecha), 'APLICADO', s.id
    from public.banco_boleta_facturas f join public.banco_boleta_lineas l on l.id = f.linea_id join public.proveedores p on p.id = l.proveedor_id
      left join public.compras_saldo s on s.id = f.compra_id
      cross join lateral (select case when s.id is null then f.abono when s.moneda_id = cb.moneda_id then s.neto else round(s.neto * s.tipo_cambio, 2) end v) n
    where l.boleta_id = b.id and l.operada order by l.linea, f.id;
    insert into public.movimiento_lineas (movimiento_id, linea, cuenta_id, debe, haber)
    select v_id, o, (z ->> 'cuenta_id')::bigint, (z ->> 'debe')::numeric, (z ->> 'haber')::numeric from jsonb_array_elements(v_a -> 'lineas') with ordinality j(z, o);
    v_part := public.procesar_movimiento_bancario(v_id, 'PARTIDA') ->> 'partida';
    -- La partida dice de qué proveedor y facturas es cada línea.
    select partida_id into v_pid from public.movimientos_bancarios where id = v_id;
    update public.partida_lineas pl set concepto = left('LOTE ' || b.lote || ' · ' || (z ->> 'concepto'), 200) from jsonb_array_elements(v_a -> 'lineas') with ordinality j(z, o) where pl.partida_id = v_pid and pl.linea = o;
    perform set_config('fin.banco', '', true);
  end if;
  update public.banco_boletas set movimiento_id = v_id, nota_propia = not v_ya where id = b.id;
  v_linea := public.banco_boleta_buscar_linea(b.id);
  if v_linea is not null and not exists (select 1 from public.banco_ec_lineas where movimiento_id = v_id) then
    update public.banco_ec_lineas set boleta_id = b.id, movimiento_id = v_id, estado = 'ENLAZADA', automatica = true, tercero_tipo = 'PROVEEDOR', liquidacion = null where id = v_linea;
  else v_linea := null; end if;
  return jsonb_build_object('movimiento_id', v_id, 'folio', v_folio, 'partida', coalesce(v_part, (select p.mes || '-' || p.numero from public.partidas p join public.movimientos_bancarios m on m.partida_id = p.id where m.id = v_id)), 'existente', v_ya, 'cuadrada', v_linea is not null);
end $f$;$q$; end if; end $guarda$; -- el script 697 trae la versión vigente

-- Deshace la contabilización: anula la partida y la nota que creó la boleta y suelta la línea del estado de cuenta.
do $guarda$ begin if to_regclass('public.banco_boleta_reversiones') is null then execute $q$
create or replace function public.banco_boleta_reversar(p_boleta bigint, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare b public.banco_boletas; m public.movimientos_bancarios;
begin
  select * into b from public.banco_boletas where id = p_boleta for update;
  if b.id is null then raise exception 'La boleta no existe.'; end if;
  perform public.banco_boleta_permiso(b.localidad_id);
  if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  select * into m from public.movimientos_bancarios where id = b.movimiento_id for update;
  if m.id is null then raise exception 'La boleta no está contabilizada.'; end if;
  if m.conciliado and m.estado = 'ACTIVO' then raise exception 'La nota de débito % ya está conciliada: revierte primero la aplicación del estado de cuenta.', m.folio; end if;
  update public.banco_ec_lineas set movimiento_id = null, estado = 'PENDIENTE', automatica = false where movimiento_id = m.id;
  if b.nota_propia and m.estado = 'ACTIVO' then
    if exists (select 1 from public.partidas where id = m.partida_id and estado = 'VIGENTE') then perform public.cambiar_estado_partida(m.partida_id, 'ANULAR', p_motivo); end if;
    perform public.procesar_movimiento_bancario(m.id, 'ANULAR', p_motivo);
  end if;
  update public.banco_boletas set movimiento_id = null, nota_propia = false where id = b.id;
  return jsonb_build_object('folio', m.folio, 'anulada', b.nota_propia);
end $f$;$q$; end if; end $guarda$; -- el script 697 trae la versión vigente

create or replace function public.banco_boleta_anular(p_boleta bigint, p_motivo text) returns void
language plpgsql security definer set search_path = '' as $f$
declare b public.banco_boletas;
begin
  select * into b from public.banco_boletas where id = p_boleta for update;
  if b.id is null then raise exception 'La boleta no existe.'; end if;
  perform public.banco_boleta_permiso(b.localidad_id);
  if b.estado = 'ANULADA' then raise exception 'La boleta ya está anulada.'; end if;
  if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo de la anulación.'; end if;
  if exists (select 1 from public.movimientos_bancarios where id = b.movimiento_id and estado = 'ACTIVO') then raise exception 'La boleta está contabilizada: primero reversa su contabilización.'; end if;
  update public.banco_ec_lineas set boleta_id = null where boleta_id = b.id and estado = 'PENDIENTE';
  update public.banco_boletas set estado = 'ANULADA', motivo_anulacion = trim(p_motivo) where id = b.id;
end $f$;

-- Registra la boleta (maestro, detalle y facturas) o modifica una sin contabilizar. Con la regla «al registrar» la contabiliza si está completa.
do $guarda$ begin if to_regclass('public.banco_boleta_reversiones') is null then execute $q$
create or replace function public.banco_boleta_guardar(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare b public.banco_boletas; v_loc bigint; v_org bigint; v_id bigint := nullif(p ->> 'id', '')::bigint; v_cb public.cuentas_bancarias; v_tot numeric := round((p ->> 'monto_total')::numeric, 2); v_sum numeric; v_ok numeric;
  l jsonb; v_lid bigint; v_ln integer := 0; v_num integer; v_lin bigint; r public.banco_boleta_reglas; v_falta text; v_c jsonb; v_aviso text; v_nuevo boolean := v_id is null;
begin
  if v_nuevo then v_loc := (p ->> 'localidad_id')::bigint;
  else
    select * into b from public.banco_boletas where id = v_id for update;
    if b.id is null then raise exception 'La boleta no existe.'; end if;
    v_loc := b.localidad_id;
    if b.estado = 'ANULADA' then raise exception 'La boleta está anulada.'; end if;
    if exists (select 1 from public.movimientos_bancarios where id = b.movimiento_id and estado = 'ACTIVO') then raise exception 'La boleta ya está contabilizada: reversa la contabilización para modificarla.'; end if;
  end if;
  perform public.banco_boleta_permiso(v_loc);
  select organizacion_id into v_org from public.localidades where id = v_loc;
  select * into v_cb from public.cuentas_bancarias where id = (p ->> 'cuenta_bancaria_id')::bigint and localidad_id = v_loc;
  if v_cb.id is null then raise exception 'Elige la cuenta bancaria de la empresa que se debitó.'; end if;
  if nullif(trim(p ->> 'lote'), '') is null then raise exception 'Escribe el número de lote de la boleta.'; end if;
  if nullif(p ->> 'fecha', '') is null then raise exception 'Escribe la fecha de aplicación de la boleta.'; end if;
  if jsonb_typeof(p -> 'lineas') is distinct from 'array' or jsonb_array_length(p -> 'lineas') = 0 then raise exception 'La boleta no tiene pagos en su detalle.'; end if;
  select sum(round((x ->> 'monto')::numeric, 2)), coalesce(sum(round((x ->> 'monto')::numeric, 2)) filter (where coalesce((x ->> 'operada')::boolean, true)), 0) into v_sum, v_ok from jsonb_array_elements(p -> 'lineas') x;
  -- El total del banco puede incluir o no los pagos rechazados.
  if v_sum is distinct from v_tot and v_ok is distinct from v_tot then raise exception 'El detalle suma % y el total de la boleta es %: deben ser iguales.', to_char(v_sum, 'FM999,999,990.00'), to_char(v_tot, 'FM999,999,990.00'); end if;
  if exists (select 1 from public.banco_boletas o where o.cuenta_bancaria_id = v_cb.id and upper(o.lote) = upper(trim(p ->> 'lote')) and o.estado = 'REGISTRADA' and o.id is distinct from v_id) then
    raise exception 'El lote % de esa cuenta ya está registrado.', trim(p ->> 'lote'); end if;
  if v_nuevo then
    if nullif(p ->> 'ruta', '') is not null and (p ->> 'ruta') not like format('%s/%s/%%', v_org, v_loc) then raise exception 'El archivo no corresponde a la empresa.'; end if;
    perform pg_advisory_xact_lock(694, v_loc::integer);
    select coalesce(max(numero), 0) + 1 into v_num from public.banco_boletas where localidad_id = v_loc;
    insert into public.banco_boletas (organizacion_id, localidad_id, numero, cuenta_bancaria_id, lote, empresa, convenio, tipo_convenio, usuario_creador, cuenta_debitar, fecha, fecha_creacion, fecha_aplicacion, operaciones, monto_total, valor, observaciones, ruta, archivo, tipo, tamano, usuario)
    values (v_org, v_loc, v_num, v_cb.id, trim(p ->> 'lote'), nullif(trim(p ->> 'empresa'), ''), nullif(trim(p ->> 'convenio'), ''), nullif(trim(p ->> 'tipo_convenio'), ''), nullif(trim(p ->> 'usuario_creador'), ''), nullif(trim(p ->> 'cuenta_debitar'), ''),
      (p ->> 'fecha')::date, nullif(p ->> 'fecha_creacion', '')::timestamp, nullif(p ->> 'fecha_aplicacion', '')::timestamp, nullif(p ->> 'operaciones', '')::integer, v_tot, v_ok, nullif(trim(p ->> 'observaciones'), ''),
      nullif(p ->> 'ruta', ''), nullif(p ->> 'archivo', ''), nullif(p ->> 'tipo', ''), nullif(p ->> 'tamano', '')::bigint, coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA'))
    returning id into v_id;
  else
    update public.banco_boletas set cuenta_bancaria_id = v_cb.id, lote = trim(p ->> 'lote'), fecha = (p ->> 'fecha')::date, monto_total = v_tot, valor = v_ok, observaciones = nullif(trim(p ->> 'observaciones'), '') where id = v_id;
    update public.banco_ec_lineas set boleta_id = null where boleta_id = v_id and estado = 'PENDIENTE';
    delete from public.banco_boleta_lineas where boleta_id = v_id;
  end if;
  for l in select x from jsonb_array_elements(p -> 'lineas') x loop
    v_ln := v_ln + 1;
    if nullif(l ->> 'proveedor_id', '') is not null and not exists (select 1 from public.proveedores where id = (l ->> 'proveedor_id')::bigint and localidad_id = v_loc) then raise exception 'El proveedor de la línea % no es de la empresa.', v_ln; end if;
    insert into public.banco_boleta_lineas (boleta_id, linea, cuenta, identificador, nombre, descripcion, estatus, monto, operada, num_facturas, proveedor_id)
    values (v_id, v_ln, nullif(trim(l ->> 'cuenta'), ''), nullif(trim(l ->> 'identificador'), ''), nullif(trim(l ->> 'nombre'), ''), nullif(trim(l ->> 'descripcion'), ''), nullif(trim(l ->> 'estatus'), ''), round((l ->> 'monto')::numeric, 2),
      coalesce((l ->> 'operada')::boolean, true), nullif(l ->> 'num_facturas', '')::integer, nullif(l ->> 'proveedor_id', '')::bigint) returning id into v_lid;
    if exists (select 1 from jsonb_array_elements(coalesce(l -> 'facturas', '[]'::jsonb)) f where nullif(f ->> 'compra_id', '') is not null
               and not exists (select 1 from public.compras c where c.id = (f ->> 'compra_id')::bigint and c.localidad_id = v_loc)) then raise exception 'Una factura de la línea % no es de la empresa.', v_ln; end if;
    insert into public.banco_boleta_facturas (linea_id, numero, compra_id, abono)
    select v_lid, nullif(trim(f ->> 'numero'), ''), nullif(f ->> 'compra_id', '')::bigint, round((f ->> 'abono')::numeric, 2) from jsonb_array_elements(coalesce(l -> 'facturas', '[]'::jsonb)) f where coalesce((f ->> 'abono')::numeric, 0) > 0;
    if nullif(trim(l ->> 'cuenta'), '') is not null and nullif(l ->> 'proveedor_id', '') is not null then
      insert into public.banco_boleta_cuentas (localidad_id, cuenta, proveedor_id, nombre) values (v_loc, trim(l ->> 'cuenta'), (l ->> 'proveedor_id')::bigint, nullif(trim(l ->> 'nombre'), ''))
      on conflict (localidad_id, cuenta) do update set proveedor_id = excluded.proveedor_id, nombre = excluded.nombre, modificado_en = now();
    end if;
  end loop;
  if exists (select f.compra_id from public.banco_boleta_facturas f join public.banco_boleta_lineas x on x.id = f.linea_id where x.boleta_id = v_id and f.compra_id is not null group by 1 having count(*) > 1) then raise exception 'Una factura está repetida en la boleta.'; end if;

  -- Si el débito ya está en un estado de cuenta cargado, queda señalado con su boleta.
  v_lin := public.banco_boleta_buscar_linea(v_id);
  if v_lin is not null then update public.banco_ec_lineas set boleta_id = v_id, tercero_tipo = 'PROVEEDOR' where id = v_lin; end if;
  r := public.banco_boleta_regla(v_loc, (select catalogo_id from public.cuentas where id = v_cb.cuenta_id));
  v_falta := public.banco_boleta_falta(v_id);
  if r.momento = 'REGISTRAR' or (r.momento = 'CUADRAR' and v_lin is not null) then
    if v_falta is not null then v_aviso := v_falta;
    else
      begin v_c := public.banco_boleta_contabilizar(v_id); exception when others then v_aviso := sqlerrm; end;
    end if;
  end if;
  return jsonb_build_object('id', v_id, 'numero', (select numero from public.banco_boletas where id = v_id), 'contable', v_c, 'aviso', v_aviso, 'linea', v_lin, 'momento', r.momento);
end $f$;$q$; end if; end $guarda$; -- el script 697 trae la versión vigente

create or replace function public.banco_boleta_reglas_guardar(p_loc bigint, p_momento text, p_bienes bigint, p_servicios bigint, p_sin_factura bigint) returns void
language plpgsql security definer set search_path = '' as $f$
begin
  perform public.banco_boleta_permiso(p_loc);
  if p_momento not in ('REGISTRAR', 'CUADRAR', 'MANUAL') then raise exception 'Elige cuándo se contabilizan las boletas.'; end if;
  if exists (select 1 from unnest(array[p_bienes, p_servicios, p_sin_factura]) u(id) where id is not null and (not exists (select 1 from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id where c.id = u.id and k.localidad_id = p_loc)
       or exists (select 1 from public.cuentas h where h.cuenta_mayor_id = u.id))) then raise exception 'Elige cuentas contables de movimiento de la empresa.'; end if;
  insert into public.banco_boleta_reglas (localidad_id, momento, cuenta_bienes_id, cuenta_servicios_id, cuenta_sin_factura_id) values (p_loc, p_momento, p_bienes, p_servicios, p_sin_factura)
  on conflict (localidad_id) do update set momento = excluded.momento, cuenta_bienes_id = excluded.cuenta_bienes_id, cuenta_servicios_id = excluded.cuenta_servicios_id, cuenta_sin_factura_id = excluded.cuenta_sin_factura_id;
end $f$;

create or replace function public.banco_boleta_reglas_ver(p_loc bigint, p_cuenta_bancaria bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $f$
begin
  if not public.usuario_activo() or not coalesce(public.hos_org_mia((select organizacion_id from public.localidades where id = p_loc)), false) then raise exception 'Sin acceso a la empresa.'; end if;
  return to_jsonb(public.banco_boleta_regla(p_loc, (select c.catalogo_id from public.cuentas_bancarias b join public.cuentas c on c.id = b.cuenta_id where b.id = p_cuenta_bancaria and b.localidad_id = p_loc)))
    || jsonb_build_object('guardadas', exists (select 1 from public.banco_boleta_reglas where localidad_id = p_loc));
end $f$;

-- Si la línea de la boleta se liquida o se enlaza a mano, la boleta queda contabilizada con ese documento.
create or replace function public.banco_ec_linea_boleta() returns trigger
language plpgsql security definer set search_path = '' as $f$
begin
  update public.banco_boletas b set movimiento_id = new.movimiento_id, nota_propia = false
  where b.id = new.boleta_id and b.estado = 'REGISTRADA' and b.movimiento_id is distinct from new.movimiento_id
    and not exists (select 1 from public.movimientos_bancarios m where m.id = b.movimiento_id and m.estado = 'ACTIVO');
  return null;
end $f$;
revoke all on function public.banco_ec_linea_boleta() from public, anon, authenticated;
drop trigger if exists banco_ec_lineas_boleta_enlace on public.banco_ec_lineas;
create trigger banco_ec_lineas_boleta_enlace after update of movimiento_id on public.banco_ec_lineas for each row
  when (new.boleta_id is not null and new.movimiento_id is not null) execute function public.banco_ec_linea_boleta();

-- Cruce del estado de cuenta (script 460), ahora también con las boletas de pago.
do $guarda$ begin if to_regprocedure('public.banco_boleta_aplicar_banco(bigint, date, boolean)') is null then execute $q$
create or replace function public.banco_ec_cruzar(p_estado bigint) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare e public.banco_estados_cuenta; l public.banco_ec_lineas; v_mov bigint; v_n integer := 0; v_ini date; v_fin date; v_bol bigint; v_nb integer := 0; r public.banco_boleta_reglas; v_cat bigint;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cruzar estados de cuenta.'; end if;
  select * into e from public.banco_estados_cuenta where id = p_estado for update;
  if e.id is null then raise exception 'El estado de cuenta no existe.'; end if;
  if e.estado = 'APLICADO' then raise exception 'El estado de cuenta ya se aplicó.'; end if;
  v_ini := make_date(e.anio, e.mes, 1); v_fin := (v_ini + interval '1 month - 1 day')::date;
  select c.catalogo_id into v_cat from public.cuentas_bancarias b join public.cuentas c on c.id = b.cuenta_id where b.id = e.cuenta_bancaria_id;
  r := public.banco_boleta_regla(e.localidad_id, v_cat);
  for l in select * from public.banco_ec_lineas where estado_cuenta_id = e.id and estado = 'PENDIENTE' order by linea loop
    select m.id into v_mov from public.movimientos_bancarios m
    where m.cuenta_bancaria_id = e.cuenta_bancaria_id and m.estado = 'ACTIVO' and not m.conciliado
      and m.valor_cuenta = case when l.debito > 0 then l.debito else l.credito end
      and (case when l.debito > 0 then m.tipo in ('CHEQUE', 'NOTA_DEBITO') else m.tipo in ('DEPOSITO', 'NOTA_CREDITO') end)
      and m.fecha <= v_fin + 5
      and not exists (select 1 from public.banco_ec_lineas x join public.banco_estados_cuenta y on y.id = x.estado_cuenta_id
                      where x.movimiento_id = m.id and y.cuenta_bancaria_id = e.cuenta_bancaria_id)
      and (public.banco_doc_norm(m.numero_documento) = public.banco_doc_norm(l.documento)
           or (m.tipo = 'CHEQUE' and m.fecha <= l.fecha + 3)
           or (m.tipo <> 'CHEQUE' and abs(m.fecha - l.fecha) <= 7))
    order by (public.banco_doc_norm(m.numero_documento) is not distinct from public.banco_doc_norm(l.documento)) desc, abs(m.fecha - l.fecha), m.id
    limit 1;
    if v_mov is not null then
      update public.banco_ec_lineas set movimiento_id = v_mov, estado = 'ENLAZADA', automatica = true,
        boleta_id = coalesce((select b.id from public.banco_boletas b where b.movimiento_id = v_mov and b.estado = 'REGISTRADA' limit 1), boleta_id) where id = l.id;
      v_n := v_n + 1;
      continue;
    end if;
    -- Débito sin documento en el sistema: la boleta de pago del mismo valor todavía sin contabilizar.
    if l.debito > 0 then
      select b.id into v_bol from public.banco_boletas b
      where b.cuenta_bancaria_id = e.cuenta_bancaria_id and b.estado = 'REGISTRADA' and b.valor = l.debito and abs(b.fecha - l.fecha) <= 7
        and not exists (select 1 from public.movimientos_bancarios m where m.id = b.movimiento_id and m.estado = 'ACTIVO')
        and not exists (select 1 from public.banco_ec_lineas x where x.boleta_id = b.id and x.id <> l.id)
      order by (b.id is not distinct from l.boleta_id) desc, abs(b.fecha - l.fecha), b.id limit 1;
      if v_bol is not null then
        update public.banco_ec_lineas set boleta_id = v_bol, tercero_tipo = 'PROVEEDOR' where id = l.id;
        v_nb := v_nb + 1;
        if r.momento <> 'MANUAL' and public.banco_boleta_falta(v_bol) is null then
          begin
            perform public.banco_boleta_contabilizar(v_bol);
            if exists (select 1 from public.banco_ec_lineas where id = l.id and estado = 'ENLAZADA') then v_n := v_n + 1; end if;
          exception when others then null; -- la línea queda por revisar con su boleta señalada
          end;
        end if;
      end if;
    end if;
  end loop;
  return jsonb_build_object('enlazadas', v_n, 'boletas', v_nb,
    'pendientes', (select count(*) from public.banco_ec_lineas where estado_cuenta_id = e.id and estado = 'PENDIENTE'));
end $f$;$q$; end if; end $guarda$; -- el script 698 trae la versión vigente

do $g$
declare f text;
begin
  foreach f in array array['banco_boleta_permiso(bigint)', 'banco_boleta_regla(bigint, bigint)', 'banco_boleta_detalle(bigint)', 'banco_boleta_falta(bigint, boolean)', 'banco_boleta_buscar_linea(bigint)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['banco_boleta_asiento(bigint, bigint, jsonb, numeric)', 'banco_boleta_contabilizar(bigint, boolean)', 'banco_boleta_reversar(bigint, text)', 'banco_boleta_anular(bigint, text)', 'banco_boleta_guardar(jsonb)',
                           'banco_boleta_reglas_guardar(bigint, text, bigint, bigint, bigint)', 'banco_boleta_reglas_ver(bigint, bigint)', 'banco_ec_cruzar(bigint)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $g$;

-- Boletas con su nota de débito, su partida y su línea del estado de cuenta.
do $guarda$ begin if to_regclass('public.banco_boleta_cargas') is null then execute $q$
create or replace view public.banco_boletas_vista with (security_invoker = true) as
select b.*, m.folio as nota_folio, m.conciliado, p.id as partida_id, p.numero as partida_numero, p.mes as partida_mes, p.anio as partida_anio,
       e.linea_id as ec_linea_id, e.fecha as ec_fecha, e.documento as ec_documento, e.estado as ec_estado,
       case when b.estado = 'ANULADA' then 'ANULADA' when m.id is null then case when e.linea_id is not null then 'POR CONTABILIZAR EN BANCO' else 'POR CONTABILIZAR' end
            when m.conciliado then 'CONCILIADA' when e.estado = 'ENLAZADA' then 'CUADRADA' else 'CONTABILIZADA' end as situacion
from public.banco_boletas b
left join public.movimientos_bancarios m on m.id = b.movimiento_id and m.estado = 'ACTIVO'
left join public.partidas p on p.id = m.partida_id
left join lateral (select l.id linea_id, l.fecha, l.documento, l.estado from public.banco_ec_lineas l where (m.id is not null and l.movimiento_id = m.id) or (m.id is null and l.boleta_id = b.id) order by l.id limit 1) e on true$q$; end if; end $guarda$; -- con el script 695 la vista ya tiene más columnas
revoke all on public.banco_boletas_vista from anon, authenticated;
grant select on public.banco_boletas_vista to authenticated;

-- ---------- Parte 4: opción del menú en Roles módulos ----------
insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select o.modulo_id, o.grupo, o.subgrupo, 'boletas-pago-proveedores', 'Boletas de Pago a Proveedores', (select max(orden) + 1 from public.opciones_sistema)
from public.opciones_sistema o where o.clave = 'carga-estado-cuenta' and not exists (select 1 from public.opciones_sistema x where x.clave = 'boletas-pago-proveedores') limit 1;

notify pgrst, 'reload schema';
commit;
select 'Script 694 aplicado: boletas de pago a proveedores' as resultado;
