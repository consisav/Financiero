-- 678 · Distribución y Rutas: Reporte de Gastos (Registros › Datos operativos).
--   · Manuales: combustible, peajes, parqueos, alimentación, reparaciones, etc., con su factura, recibo o boleta (PDF o foto, hasta 10 MB).
--     Los registra la oficina o el propio piloto; los del piloto quedan «POR REVISAR» y se contabilizan cuando la oficina los aprueba.
--   · Logísticos: al cerrar un viaje se registran solos el combustible y los viáticos anotados en el cierre y los peajes que cruzó según el GPS,
--     menos lo que ya se registró a mano para ese viaje, para no duplicarlo. Si el viaje se reabre, se anulan.
--   · Depreciaciones: se consultan de Activos Fijos, que es donde se calculan y se contabilizan; aquí no se guardan.
--   · Contabilización: cada gasto aprobado genera su póliza; si cambia, se actualiza y si se anula, se anula.
--     Si falta una cuenta o el mes está cerrado, el gasto se guarda y el motivo queda en «partida_error».
--     Una factura que ya está en Compras no se contabiliza otra vez.
-- Los viajes cerrados antes de este script no se registran solos: se traen desde la pantalla. Requiere 454 y 632. Se puede ejecutar más de una vez.

-- ---------- Parte 1: tablas ----------
create table if not exists public.dr_gasto_cuentas (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  tipo text not null check (tipo in ('CONCEPTO', 'PAGO', 'IVA')),
  clave text not null,
  orden integer not null default 0,
  cuenta_codigo text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  constraint dr_gasto_cuentas_una unique (localidad_id, tipo, clave)
);
comment on table public.dr_gasto_cuentas is 'Cuenta contable de cada concepto de gasto de rutas, de cada forma de pago y del IVA, por empresa.';
create index if not exists dr_gasto_cuentas_organizacion on public.dr_gasto_cuentas (organizacion_id);

create table if not exists public.dr_gastos (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  numero integer not null,
  fecha date not null,
  origen text not null default 'MANUAL' check (origen in ('MANUAL', 'LOGISTICO')),
  concepto text not null,
  viaje_id bigint references public.dr_viajes (id),
  vehiculo_id bigint references public.dr_vehiculos (id),
  rutero_id bigint references public.dr_ruteros (id),
  tipo_documento text not null default 'RECIBO' check (tipo_documento in ('FACTURA', 'FACTURA PEQUEÑO CONTRIBUYENTE', 'RECIBO', 'BOLETA', 'SIN DOCUMENTO')),
  serie text, documento text, nit text, proveedor text,
  galones numeric(12, 3) check (galones >= 0),
  valor numeric(14, 2) not null check (valor >= 0),
  idp numeric(14, 2) not null default 0 check (idp >= 0),
  iva numeric(14, 2) not null default 0 check (iva >= 0),
  forma_pago text not null default 'CAJA CHICA' check (forma_pago in ('CAJA CHICA', 'ANTICIPO', 'REEMBOLSO', 'CREDITO', 'LOGISTICO')),
  descripcion text,
  documento_ruta text, documento_nombre text,
  estado text not null default 'APROBADO' check (estado in ('POR REVISAR', 'APROBADO', 'ANULADO')),
  revisado_por text, revisado_en timestamptz, motivo_anulacion text,
  partida_id bigint references public.partidas (id),
  partida_error text,
  compra_id bigint references public.compras (id) on delete set null,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  constraint dr_gastos_numero unique (localidad_id, numero)
);
comment on table public.dr_gastos is 'Gastos de las rutas: manuales (con su documento) y logísticos (se registran solos al cerrar el viaje), con su póliza.';
create unique index if not exists dr_gastos_viaje_concepto on public.dr_gastos (viaje_id, concepto) where origen = 'LOGISTICO';
create index if not exists dr_gastos_localidad_fecha on public.dr_gastos (localidad_id, fecha);
create index if not exists dr_gastos_viaje on public.dr_gastos (viaje_id);
create index if not exists dr_gastos_vehiculo on public.dr_gastos (vehiculo_id);
create index if not exists dr_gastos_rutero on public.dr_gastos (rutero_id);
create index if not exists dr_gastos_partida on public.dr_gastos (partida_id);
create index if not exists dr_gastos_compra on public.dr_gastos (compra_id);
create index if not exists dr_gastos_organizacion on public.dr_gastos (organizacion_id);

-- ---------- Parte 2: cuentas contables ----------
-- Cuenta de movimiento sugerida: primero las de gastos de venta (GV), que es a donde pertenece la distribución.
create or replace function public.dr_gasto_cuenta_sugerida(p_loc bigint, p_clase text, p_patron text) returns text language sql stable security definer set search_path = '' as $$
  select c.codigo from public.cuentas c
  where c.catalogo_id = (select k.id from public.catalogos_cuentas k where k.localidad_id = p_loc and k.activo order by k.version desc limit 1)
    and c.vigente and c.codigo ~ p_clase and c.nombre ~* p_patron and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = c.id)
  order by (c.nombre ~* '^GV\M') desc, (c.nombre ~* '^(GA|GT|GSLV)\M'), c.codigo limit 1;
$$;
revoke all on function public.dr_gasto_cuenta_sugerida(bigint, text, text) from public, anon, authenticated;

-- Agrega los renglones que falten con su cuenta sugerida; no cambia los que ya existen.
create or replace function public.dr_gasto_cuentas_int(p_loc bigint) returns void language plpgsql security definer set search_path = '' as $$
declare v_org bigint := (select l.organizacion_id from public.localidades l where l.id = p_loc);
begin
  insert into public.dr_gasto_cuentas (organizacion_id, localidad_id, tipo, clave, orden, cuenta_codigo)
  select v_org, p_loc, x.t, x.c, x.o, public.dr_gasto_cuenta_sugerida(p_loc, x.cl, x.p) from (values
    ('CONCEPTO', 'COMBUSTIBLE', 1, '^[56]', 'COMBUSTIBLE|GASOLINA'),
    ('CONCEPTO', 'PEAJE', 2, '^[56]', 'PEAJE'),
    ('CONCEPTO', 'PARQUEO', 3, '^[56]', 'PARQUEO'),
    ('CONCEPTO', 'VIÁTICOS', 4, '^[56]', 'VI[AÁ]TICO|ALIMENTACI[OÓ]N'),
    ('CONCEPTO', 'ALIMENTACIÓN', 5, '^[56]', 'ALIMENTACI[OÓ]N|VI[AÁ]TICO'),
    ('CONCEPTO', 'HOSPEDAJE', 6, '^[56]', 'HOSPEDAJE'),
    ('CONCEPTO', 'LUBRICANTES', 7, '^[56]', 'MANTENIMIENTO.*VEH[IÍ]CULO|LUBRICANTE'),
    ('CONCEPTO', 'REPARACIÓN Y MANTENIMIENTO', 8, '^[56]', '(MANTENIMIENTO|REPARACI).*VEH[IÍ]CULO'),
    ('CONCEPTO', 'LLANTAS', 9, '^[56]', 'LLANTA|MANTENIMIENTO.*VEH[IÍ]CULO'),
    ('CONCEPTO', 'LAVADO', 10, '^[56]', 'MANTENIMIENTO.*VEH[IÍ]CULO'),
    ('CONCEPTO', 'GRÚA Y AUXILIO', 11, '^[56]', 'GR[UÚ]A|MANTENIMIENTO.*VEH[IÍ]CULO'),
    ('CONCEPTO', 'CARGA Y DESCARGA', 12, '^[56]', 'FLETE'),
    ('CONCEPTO', 'FLETES', 13, '^[56]', 'FLETE'),
    ('CONCEPTO', 'PASAJES', 14, '^[56]', 'PASAJE|GASTOS DE VIAJE'),
    ('CONCEPTO', 'TELÉFONO E INTERNET', 15, '^[56]', 'TEL[EÉ]FONO'),
    ('CONCEPTO', 'MULTAS', 16, '^[56]', 'MULTA'),
    ('CONCEPTO', 'SEGURO', 17, '^[56]', 'SEGURO.*VEH[IÍ]CULO'),
    ('CONCEPTO', 'PERMISOS E IMPUESTOS', 18, '^[56]', 'IMPUESTOS Y CONTRIB|CIRCULACI[OÓ]N'),
    ('CONCEPTO', 'OTROS', 19, '^[56]', 'OTROS GASTOS|GASTOS VARIOS'),
    ('PAGO', 'CAJA CHICA', 1, '^1', '^CAJA CHICA'),
    ('PAGO', 'ANTICIPO', 2, '^1', '^ANTICIPOS? (DE|PARA|A) (VI[AÁ]TICOS?|PILOTOS?|EMPLEADOS?)$'),
    ('PAGO', 'REEMBOLSO', 3, '^2', '^(REEMBOLSOS?|GASTOS|VI[AÁ]TICOS) POR PAGAR|^OTRAS CUENTAS POR PAGAR'),
    ('PAGO', 'CREDITO', 4, '^2', '^OTRAS CUENTAS POR PAGAR|^PROVEEDORES LOCALES|^PROVEEDORES$'),
    ('PAGO', 'LOGISTICO', 5, '^1', '^CAJA CHICA'),
    ('IVA', 'IVA', 1, '^1', '^IVA.*CR[EÉ]DITO|^IVA POR COBRAR$')) as x(t, c, o, cl, p)
  on conflict (localidad_id, tipo, clave) do nothing;
end $$;
revoke all on function public.dr_gasto_cuentas_int(bigint) from public, anon, authenticated;

create or replace function public.dr_gasto_cuentas_asegurar(p_loc bigint) returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.puede_editar_catalogos() then return; end if;
  if not public.es_superadmin_global() and not exists (select 1 from public.localidades l where l.id = p_loc and l.organizacion_id = any (public.mis_organizaciones())) then raise exception 'La empresa no es de tu organización.'; end if;
  perform public.dr_gasto_cuentas_int(p_loc);
end $$;
revoke all on function public.dr_gasto_cuentas_asegurar(bigint) from public, anon;
grant execute on function public.dr_gasto_cuentas_asegurar(bigint) to authenticated;

-- ---------- Parte 3: póliza de cada gasto ----------
create or replace function public.dr_gasto_lineas(p_id bigint) returns table (orden integer, falta text, cuenta_id bigint, concepto text, debe numeric, haber numeric) language sql stable security definer set search_path = '' as $$
  with g as (select * from public.dr_gastos where id = p_id),
  x as (
    select 1 o, 'CONCEPTO' t, g.concepto c, g.concepto r, g.valor - g.iva d, 0::numeric h, g.localidad_id loc from g
    union all select 2, 'IVA', 'IVA', 'IVA CRÉDITO FISCAL', g.iva, 0, g.localidad_id from g where g.iva > 0
    union all select 3, 'PAGO', g.forma_pago, case g.forma_pago when 'CREDITO' then 'POR PAGAR AL PROVEEDOR' when 'REEMBOLSO' then 'POR REEMBOLSAR AL PILOTO' when 'ANTICIPO' then 'LIQUIDACIÓN DE ANTICIPO' when 'LOGISTICO' then 'GASTO DEL VIAJE' else g.forma_pago end, 0, g.valor, g.localidad_id from g)
  select x.o, case when c.id is null then x.r end, c.id, x.r, x.d, x.h
  from x left join public.dr_gasto_cuentas k on k.localidad_id = x.loc and k.tipo = x.t and k.clave = x.c
  left join lateral (select c.id from public.cuentas c where c.codigo = k.cuenta_codigo and c.vigente
      and c.catalogo_id = (select z.id from public.catalogos_cuentas z where z.localidad_id = x.loc and z.activo order by z.version desc limit 1)
      and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = c.id) limit 1) c on true
  where x.d <> 0 or x.h <> 0 order by x.o;
$$;
revoke all on function public.dr_gasto_lineas(bigint) from public, anon, authenticated;

-- Anula la póliza del gasto. Una definitiva o de un mes cerrado no se toca: el cambio del gasto se detiene.
create or replace function public.dr_gasto_poliza_anular(p_partida bigint, p_motivo text) returns void language plpgsql security definer set search_path = '' as $$
declare p public.partidas; v_antes text := coalesce(current_setting('fin.partida', true), '');
begin
  select * into p from public.partidas where id = p_partida and estado = 'VIGENTE' for update;
  if p.id is null then return; end if;
  if p.definitiva then raise exception 'La póliza %-% del gasto es definitiva: ya no se puede cambiar ni anular.', p.mes, p.numero; end if;
  perform set_config('fin.partida', 'si', true);
  update public.partidas set estado = 'ANULADA', aprobada = false, anulada_en = now(), motivo_anulacion = left(p_motivo, 300),
    anulada_por = coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA') where id = p.id;
  perform set_config('fin.partida', v_antes, true);
end $$;
revoke all on function public.dr_gasto_poliza_anular(bigint, text) from public, anon, authenticated;

-- Deja la póliza igual que el gasto: la crea, la actualiza o la anula.
create or replace function public.dr_gasto_poliza(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare g public.dr_gastos; pv public.partidas; v_partida bigint; v_compra bigint; v_falta text; v_desc text; v_error text; v_n integer; v_placa text;
  v_antes text := coalesce(current_setting('fin.drgasto', true), '');
begin
  select * into g from public.dr_gastos where id = p_id for update;
  if g.id is null then return; end if;
  select * into pv from public.partidas where id = g.partida_id and estado = 'VIGENTE';
  select v.placa into v_placa from public.dr_vehiculos v where v.id = g.vehiculo_id;
  -- La misma factura en Compras ya tiene (o tendrá) su propia póliza.
  if g.tipo_documento like 'FACTURA%' and g.documento is not null then
    select c.id into v_compra from public.compras c where c.localidad_id = g.localidad_id and coalesce(c.estado, '') !~* 'ANULAD'
      and upper(regexp_replace(coalesce(c.documento, ''), '\W', '', 'g')) = upper(regexp_replace(g.documento, '\W', '', 'g'))
      and upper(coalesce(c.serie, '')) = upper(coalesce(g.serie, ''))
      and (g.nit is null or c.nit is null or upper(regexp_replace(c.nit, '\W', '', 'g')) = upper(regexp_replace(g.nit, '\W', '', 'g'))) limit 1;
  end if;
  if g.estado <> 'APROBADO' or g.valor = 0 or v_compra is not null then
    if pv.id is not null then perform public.dr_gasto_poliza_anular(pv.id, case when v_compra is not null then 'La factura está en Compras' when g.valor = 0 then 'El gasto quedó en cero' else coalesce(g.motivo_anulacion, 'Gasto anulado') end); end if;
    perform set_config('fin.drgasto', 'si', true);
    update public.dr_gastos set partida_error = case when v_compra is not null and g.estado = 'APROBADO' then 'La factura ya está en Compras: se contabiliza allí.' end, compra_id = v_compra where id = g.id;
    perform set_config('fin.drgasto', v_antes, true);
    return;
  end if;
  begin
    if exists (select 1 from public.dr_vehiculos v where v.id = g.vehiculo_id and v.codigo like 'DEMO%') then raise exception 'Vehículo de demostración: no se contabiliza.'; end if;
    if not exists (select 1 from public.dr_gasto_cuentas k where k.localidad_id = g.localidad_id and k.clave = g.concepto) then perform public.dr_gasto_cuentas_int(g.localidad_id); end if;
    select string_agg(l.falta, ', ' order by l.orden) into v_falta from public.dr_gasto_lineas(p_id) l;
    if v_falta is not null then raise exception 'Falta la cuenta contable de: %. Elígela en la paleta Contabilización.', v_falta; end if;
    v_desc := left(concat_ws(' · ', 'GASTO DE RUTA No. ' || g.numero, g.concepto, v_placa, (select 'VIAJE ' || v.numero from public.dr_viajes v where v.id = g.viaje_id),
      nullif(concat_ws(' ', case when g.tipo_documento <> 'SIN DOCUMENTO' and g.documento is not null then g.tipo_documento end, g.serie, g.documento), ''), g.proveedor), 300);
    if pv.id is not null and (pv.anio <> extract(year from g.fecha) or pv.mes <> extract(month from g.fecha)) then
      perform public.dr_gasto_poliza_anular(pv.id, 'El gasto cambió de mes'); pv := null;
    end if;
    if pv.id is null then
      insert into public.partidas (organizacion_id, localidad_id, anio, mes, tipo_partida_id, descripcion, moneda_id, tipo_cambio, justificacion)
      values (g.organizacion_id, g.localidad_id, extract(year from g.fecha)::integer, extract(month from g.fecha)::integer, (select t.id from public.tipos_partida t order by (t.siglas = 'PD') desc, t.codigo limit 1), v_desc,
        (select m.id from public.monedas m where m.iso = 'GTQ' limit 1), 1, 'Generada desde Distribución y Rutas · gasto ' || g.numero) returning id into v_partida;
    else
      v_partida := pv.id;
      select count(*) into v_n from ((select l.cuenta_id, l.concepto, l.debe, l.haber from public.dr_gasto_lineas(p_id) l except select x.cuenta_id, x.concepto, x.debe, x.haber from public.partida_lineas x where x.partida_id = v_partida)
        union all (select x.cuenta_id, x.concepto, x.debe, x.haber from public.partida_lineas x where x.partida_id = v_partida except select l.cuenta_id, l.concepto, l.debe, l.haber from public.dr_gasto_lineas(p_id) l)) z;
      if pv.descripcion is distinct from v_desc then update public.partidas set descripcion = v_desc where id = v_partida; end if;
      if v_n > 0 then delete from public.partida_lineas where partida_id = v_partida; end if;
    end if;
    if pv.id is null or v_n > 0 then
      insert into public.partida_lineas (partida_id, linea, cuenta_id, concepto, debe, haber) select v_partida, row_number() over (order by l.orden), l.cuenta_id, l.concepto, l.debe, l.haber from public.dr_gasto_lineas(p_id) l;
    end if;
  exception when others then
    v_error := sqlerrm;
    -- Si ya tenía póliza, el cambio no se guarda: el gasto y su póliza siempre deben decir lo mismo.
    if g.partida_id is not null and exists (select 1 from public.partidas where id = g.partida_id and estado = 'VIGENTE') then raise exception '%', v_error; end if;
    v_partida := null;
  end;
  perform set_config('fin.drgasto', 'si', true);
  update public.dr_gastos set partida_id = coalesce(v_partida, partida_id), partida_error = v_error, compra_id = null where id = g.id;
  perform set_config('fin.drgasto', v_antes, true);
end $$;
revoke all on function public.dr_gasto_poliza(bigint) from public, anon, authenticated;

-- ---------- Parte 4: gastos logísticos de un viaje ----------
create or replace function public.dr_gastos_viaje(p_viaje bigint) returns integer language plpgsql security definer set search_path = '' as $$
declare v public.dr_viajes; x record; n integer := 0; v_id bigint; v_antes text := coalesce(current_setting('fin.drgasto', true), '');
begin
  select * into v from public.dr_viajes where id = p_viaje;
  if v.id is null then return 0; end if;
  for x in
    with pasos as (   -- cada entrada a un peaje; si vuelve a pasar después de 10 minutos, se cobra otra vez
      select g.id, g.costo_peaje, p.registrado_en en, lag(p.registrado_en) over (partition by g.id order by p.registrado_en) antes
      from public.dr_geocercas g join public.dr_posiciones p on p.viaje_id = v.id
      where v.estado = 'CERRADO' and g.localidad_id = v.localidad_id and g.activo and g.tipo = 'PEAJE' and g.costo_peaje > 0
        and (coalesce(cardinality(g.vehiculos), 0) = 0 or (select ve.tipo from public.dr_vehiculos ve where ve.id = v.vehiculo_id) = any (g.vehiculos))
        and public.dr_en_geocerca(g, p.latitud, p.longitud)
    ), auto as (
      select 'COMBUSTIBLE' c, coalesce(v.combustible_valor, 0) q, nullif(v.combustible_galones, 0) gal, 'ANOTADO EN EL CIERRE DEL VIAJE' d
      union all select 'VIÁTICOS', coalesce(v.viaticos, 0), null, 'ANOTADO EN EL CIERRE DEL VIAJE'
      union all select 'PEAJE', coalesce(sum(costo_peaje), 0), null, count(*) || ' PASO(S) POR PEAJE SEGÚN EL GPS' from pasos where antes is null or en - antes > interval '10 minutes'
    )
    select a.c, a.gal, a.d, case when v.estado = 'CERRADO' then greatest(0, a.q - coalesce((select sum(m.valor) from public.dr_gastos m where m.viaje_id = v.id and m.origen = 'MANUAL' and m.estado <> 'ANULADO'
      and (m.concepto = a.c or (a.c = 'VIÁTICOS' and m.concepto in ('ALIMENTACIÓN', 'HOSPEDAJE')))), 0)) else 0 end q from auto a
  loop
    select id into v_id from public.dr_gastos where viaje_id = v.id and concepto = x.c and origen = 'LOGISTICO';
    perform set_config('fin.drgasto', 'si', true);
    if v_id is null and x.q > 0 then
      insert into public.dr_gastos (organizacion_id, localidad_id, numero, fecha, origen, concepto, viaje_id, vehiculo_id, rutero_id, tipo_documento, galones, valor, forma_pago, descripcion, estado, revisado_por, revisado_en)
      values (v.organizacion_id, v.localidad_id, 0, v.fecha, 'LOGISTICO', x.c, v.id, v.vehiculo_id, v.piloto_id, 'SIN DOCUMENTO', x.gal, x.q, 'LOGISTICO', x.d, 'APROBADO', 'AUTOMÁTICO', now()) returning id into v_id;
    elsif v_id is not null then
      update public.dr_gastos set valor = x.q, fecha = v.fecha, vehiculo_id = v.vehiculo_id, rutero_id = v.piloto_id, galones = x.gal, descripcion = x.d,
        estado = case when x.q > 0 then 'APROBADO' else 'ANULADO' end, motivo_anulacion = case when x.q > 0 then null when v.estado <> 'CERRADO' then 'El viaje ya no está cerrado' else 'Cubierto por gastos manuales o sin valor en el cierre' end
      where id = v_id and (valor, fecha, vehiculo_id, rutero_id, descripcion, estado) is distinct from (x.q, v.fecha, v.vehiculo_id, v.piloto_id, x.d, case when x.q > 0 then 'APROBADO' else 'ANULADO' end);
    end if;
    perform set_config('fin.drgasto', v_antes, true);
    if v_id is not null then perform public.dr_gasto_poliza(v_id); if x.q > 0 then n := n + 1; end if; end if;
  end loop;
  return n;
end $$;
revoke all on function public.dr_gastos_viaje(bigint) from public, anon, authenticated;

create or replace function public.dr_viaje_gastos() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (new.estado = 'CERRADO') is distinct from (old.estado = 'CERRADO') or (new.estado = 'CERRADO' and (new.combustible_valor, new.viaticos, new.fecha) is distinct from (old.combustible_valor, old.viaticos, old.fecha)) then
    perform public.dr_gastos_viaje(new.id);
  end if;
  return null;
end $$;
revoke all on function public.dr_viaje_gastos() from public, anon, authenticated;
drop trigger if exists dr_viajes_gastos on public.dr_viajes;
create trigger dr_viajes_gastos after update on public.dr_viajes for each row execute function public.dr_viaje_gastos();

-- Desde la pantalla: trae los viajes cerrados de unas fechas.
create or replace function public.dr_gastos_traer(p_loc bigint, p_desde date, p_hasta date) returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para registrar gastos.'; end if;
  if not public.es_superadmin_global() and not exists (select 1 from public.localidades l where l.id = p_loc and l.organizacion_id = any (public.mis_organizaciones())) then raise exception 'La empresa no es de tu organización.'; end if;
  for r in select id from public.dr_viajes where localidad_id = p_loc and estado = 'CERRADO' and fecha between p_desde and p_hasta order by fecha, id loop n := n + public.dr_gastos_viaje(r.id); end loop;
  return n;
end $$;
revoke all on function public.dr_gastos_traer(bigint, date, date) from public, anon;
grant execute on function public.dr_gastos_traer(bigint, date, date) to authenticated;

-- Contabiliza los aprobados sin póliza de unas fechas y revisa si alguna factura ya entró en Compras.
create or replace function public.dr_gastos_contabilizar(p_loc bigint, p_desde date, p_hasta date) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if not public.puede_editar_catalogos() then raise exception 'No tienes permiso para contabilizar gastos.'; end if;
  if not public.es_superadmin_global() and not exists (select 1 from public.localidades l where l.id = p_loc and l.organizacion_id = any (public.mis_organizaciones())) then raise exception 'La empresa no es de tu organización.'; end if;
  for r in select g.id from public.dr_gastos g left join public.partidas p on p.id = g.partida_id and p.estado = 'VIGENTE'
    where g.localidad_id = p_loc and g.estado = 'APROBADO' and g.fecha between p_desde and p_hasta
      and (p.id is null or (g.tipo_documento like 'FACTURA%' and not p.definitiva and not public.periodo_cerrado(p_loc, p.anio, p.mes) and exists (select 1 from public.compras c where c.localidad_id = p_loc and c.documento = g.documento)))
    order by g.fecha, g.id loop perform public.dr_gasto_poliza(r.id); end loop;
  return (select jsonb_build_object('con_poliza', count(*) filter (where p.id is not null), 'pendientes', count(*) filter (where p.id is null))
    from public.dr_gastos g left join public.partidas p on p.id = g.partida_id and p.estado = 'VIGENTE' where g.localidad_id = p_loc and g.estado = 'APROBADO' and g.fecha between p_desde and p_hasta);
end $$;
revoke all on function public.dr_gastos_contabilizar(bigint, date, date) from public, anon;
grant execute on function public.dr_gastos_contabilizar(bigint, date, date) to authenticated;

-- ---------- Parte 5: revisión de cada gasto ----------
create or replace function public.dr_gasto_revisar() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_admin boolean := public.puede_editar_catalogos(); v_quien text;
begin
  if current_setting('fin.drgasto', true) = 'si' then
    if tg_op = 'INSERT' then
      perform pg_advisory_xact_lock(hashtext('dr_gasto'), new.localidad_id::integer);
      new.numero := coalesce((select max(numero) from public.dr_gastos where localidad_id = new.localidad_id), 0) + 1;
    end if;
    return new;
  end if;
  v_quien := coalesce((select upper(p.usuario) from public.perfiles p where p.id = (select auth.uid())), 'SISTEMA');
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtext('dr_gasto'), new.localidad_id::integer);
    new.numero := coalesce((select max(numero) from public.dr_gastos where localidad_id = new.localidad_id), 0) + 1;
    new.origen := 'MANUAL'; new.partida_id := null; new.partida_error := null; new.compra_id := null; new.revisado_por := null; new.revisado_en := null;
    if not v_admin then new.estado := 'POR REVISAR'; elsif new.estado = 'ANULADO' then new.estado := 'APROBADO'; end if;
  else
    if old.origen = 'LOGISTICO' then raise exception 'El gasto logístico sale del cierre del viaje: se cambia allí.'; end if;
    if old.estado = 'ANULADO' then raise exception 'El gasto % está anulado: ya no se modifica.', old.numero; end if;
    new.numero := old.numero; new.localidad_id := old.localidad_id; new.origen := old.origen; new.partida_id := old.partida_id; new.partida_error := old.partida_error; new.compra_id := old.compra_id;
    new.revisado_por := old.revisado_por; new.revisado_en := old.revisado_en;
    if not v_admin and (old.estado <> 'POR REVISAR' or new.estado = 'APROBADO') then raise exception 'La oficina ya revisó este gasto: ya no lo puedes cambiar.'; end if;
    if old.estado = 'APROBADO' and new.estado = 'POR REVISAR' then new.estado := 'APROBADO'; end if;
    if new.estado = 'ANULADO' and nullif(trim(new.motivo_anulacion), '') is null then raise exception 'Escribe el motivo de la anulación.'; end if;
  end if;
  if new.estado = 'APROBADO' and new.revisado_en is null then new.revisado_por := v_quien; new.revisado_en := now(); end if;
  if new.estado = 'ANULADO' then return new; end if;
  new.organizacion_id := (select l.organizacion_id from public.localidades l where l.id = new.localidad_id);
  if new.viaje_id is not null then
    select v.vehiculo_id, coalesce(new.rutero_id, v.piloto_id) into new.vehiculo_id, new.rutero_id from public.dr_viajes v where v.id = new.viaje_id and v.localidad_id = new.localidad_id and v.estado <> 'ANULADO';
    if not found then raise exception 'El viaje no es de la empresa o está anulado.'; end if;
  end if;
  if new.vehiculo_id is not null and not exists (select 1 from public.dr_vehiculos x where x.id = new.vehiculo_id and x.localidad_id = new.localidad_id) then raise exception 'El vehículo no es de la empresa.'; end if;
  if new.rutero_id is not null and not exists (select 1 from public.dr_ruteros x where x.id = new.rutero_id and x.localidad_id = new.localidad_id) then raise exception 'El piloto no es de la empresa.'; end if;
  if not v_admin and not exists (select 1 from public.dr_ruteros x where x.id = new.rutero_id and x.perfil_id = (select auth.uid()) and x.activo) then raise exception 'Solo puedes registrar tus propios gastos.'; end if;
  perform 1 from (values ('COMBUSTIBLE'), ('PEAJE'), ('PARQUEO'), ('VIÁTICOS'), ('ALIMENTACIÓN'), ('HOSPEDAJE'), ('LUBRICANTES'), ('REPARACIÓN Y MANTENIMIENTO'), ('LLANTAS'), ('LAVADO'), ('GRÚA Y AUXILIO'), ('CARGA Y DESCARGA'), ('FLETES'), ('PASAJES'), ('TELÉFONO E INTERNET'), ('MULTAS'), ('SEGURO'), ('PERMISOS E IMPUESTOS'), ('OTROS')) as c(k) where c.k = new.concepto;
  if not found then raise exception 'Elige el tipo de gasto.'; end if;
  new.serie := nullif(upper(trim(new.serie)), ''); new.documento := nullif(upper(trim(new.documento)), ''); new.nit := nullif(upper(regexp_replace(coalesce(new.nit, ''), '[^0-9A-Za-z]', '', 'g')), '');
  new.proveedor := nullif(upper(trim(new.proveedor)), ''); new.descripcion := nullif(upper(trim(new.descripcion)), '');
  if new.valor <= 0 then raise exception 'El valor del gasto debe ser mayor que cero.'; end if;
  if new.forma_pago = 'LOGISTICO' then raise exception 'Elige la forma de pago.'; end if;
  if new.tipo_documento like 'FACTURA%' and (new.documento is null or new.proveedor is null) then raise exception 'La factura necesita su número y el nombre del proveedor.'; end if;
  if new.concepto = 'OTROS' and new.descripcion is null then raise exception 'Describe el gasto.'; end if;
  if new.tipo_documento <> 'FACTURA' then new.iva := 0; end if;
  if new.concepto <> 'COMBUSTIBLE' then new.idp := 0; new.galones := null; end if;
  if new.idp > new.valor or new.iva > round((new.valor - new.idp) * 12 / 112, 2) + 0.05 then raise exception 'El IVA o el IDP no corresponden al valor del gasto.'; end if;
  if new.documento is not null and exists (select 1 from public.dr_gastos x where x.localidad_id = new.localidad_id and x.id is distinct from new.id and x.estado <> 'ANULADO' and x.tipo_documento = new.tipo_documento
      and x.documento = new.documento and coalesce(x.serie, '') = coalesce(new.serie, '') and coalesce(x.nit, x.proveedor, '') = coalesce(new.nit, new.proveedor, '')) then raise exception 'Ese documento ya está registrado en otro gasto.'; end if;
  if new.documento_ruta is not null and new.documento_ruta not like new.organizacion_id || '/' || new.localidad_id || '/%' then raise exception 'La ruta del archivo no corresponde a la empresa del gasto.'; end if;
  return new;
end $$;
revoke all on function public.dr_gasto_revisar() from public, anon, authenticated;
drop trigger if exists dr_gastos_revisar on public.dr_gastos;
create trigger dr_gastos_revisar before insert or update on public.dr_gastos for each row execute function public.dr_gasto_revisar();
drop trigger if exists dr_gastos_auditar on public.dr_gastos;
create trigger dr_gastos_auditar before insert or update on public.dr_gastos for each row execute function public.auditar();
drop trigger if exists dr_gasto_cuentas_auditar on public.dr_gasto_cuentas;
create trigger dr_gasto_cuentas_auditar before insert or update on public.dr_gasto_cuentas for each row execute function public.auditar();

create or replace function public.dr_gasto_despues() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if current_setting('fin.drgasto', true) = 'si' then return null; end if;
  perform public.dr_gasto_poliza(new.id);
  -- El gasto logístico del viaje solo lleva lo que falta por registrar a mano.
  if new.viaje_id is not null and exists (select 1 from public.dr_gastos where viaje_id = new.viaje_id and origen = 'LOGISTICO') then perform public.dr_gastos_viaje(new.viaje_id); end if;
  if tg_op = 'UPDATE' and old.viaje_id is distinct from new.viaje_id and exists (select 1 from public.dr_gastos where viaje_id = old.viaje_id and origen = 'LOGISTICO') then perform public.dr_gastos_viaje(old.viaje_id); end if;
  return null;
end $$;
revoke all on function public.dr_gasto_despues() from public, anon, authenticated;
drop trigger if exists dr_gastos_despues on public.dr_gastos;
create trigger dr_gastos_despues after insert or update on public.dr_gastos for each row execute function public.dr_gasto_despues();

-- ---------- Parte 6: permisos ----------
-- Registran la oficina y los pilotos activos de la empresa.
create or replace function public.dr_gasto_puede(p_loc bigint) returns boolean language sql stable security definer set search_path = '' as $$
  select public.puede_editar_catalogos() or (public.usuario_activo() and exists (select 1 from public.dr_ruteros r where r.perfil_id = (select auth.uid()) and r.activo and r.localidad_id = p_loc));
$$;
revoke all on function public.dr_gasto_puede(bigint) from public, anon;
grant execute on function public.dr_gasto_puede(bigint) to authenticated;

alter table public.dr_gastos enable row level security;
alter table public.dr_gasto_cuentas enable row level security;
revoke all on public.dr_gastos, public.dr_gasto_cuentas from anon, authenticated;
grant select, insert, update on public.dr_gastos to authenticated;
grant select, update on public.dr_gasto_cuentas to authenticated;
drop policy if exists "dr_gastos: leer" on public.dr_gastos;
create policy "dr_gastos: leer" on public.dr_gastos for select to authenticated using ((select public.usuario_activo()));
drop policy if exists "dr_gastos: crear" on public.dr_gastos;
create policy "dr_gastos: crear" on public.dr_gastos for insert to authenticated with check (public.dr_gasto_puede(localidad_id));
drop policy if exists "dr_gastos: modificar" on public.dr_gastos;
create policy "dr_gastos: modificar" on public.dr_gastos for update to authenticated using ((select public.puede_editar_catalogos()) or creado_por = (select auth.uid())) with check ((select public.puede_editar_catalogos()) or creado_por = (select auth.uid()));
drop policy if exists "dr_gastos: solo de la propia organizacion" on public.dr_gastos;
create policy "dr_gastos: solo de la propia organizacion" on public.dr_gastos as restrictive for all to authenticated
  using ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones())))
  with check ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones())));
drop policy if exists "dr_gasto_cuentas: leer" on public.dr_gasto_cuentas;
create policy "dr_gasto_cuentas: leer" on public.dr_gasto_cuentas for select to authenticated using ((select public.usuario_activo()));
drop policy if exists "dr_gasto_cuentas: modificar" on public.dr_gasto_cuentas;
create policy "dr_gasto_cuentas: modificar" on public.dr_gasto_cuentas for update to authenticated using ((select public.puede_editar_catalogos())) with check ((select public.puede_editar_catalogos()));
drop policy if exists "dr_gasto_cuentas: solo de la propia organizacion" on public.dr_gasto_cuentas;
create policy "dr_gasto_cuentas: solo de la propia organizacion" on public.dr_gasto_cuentas as restrictive for all to authenticated
  using ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones())))
  with check ((select public.es_superadmin_global()) or organizacion_id in (select unnest(public.mis_organizaciones())));

-- ---------- Parte 7: archivos (bucket privado, carpeta organización/empresa) ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('distribucion-gastos', 'distribucion-gastos', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "distribucion gastos: leer" on storage.objects;
create policy "distribucion gastos: leer" on storage.objects for select to authenticated using (bucket_id = 'distribucion-gastos' and public.usuario_activo()
  and ((select public.es_superadmin_global()) or (storage.foldername(name))[1] in (select unnest(public.mis_organizaciones())::text)));
drop policy if exists "distribucion gastos: subir" on storage.objects;
create policy "distribucion gastos: subir" on storage.objects for insert to authenticated with check (bucket_id = 'distribucion-gastos'
  and public.dr_gasto_puede(nullif(regexp_replace((storage.foldername(name))[2], '\D', '', 'g'), '')::bigint)
  and ((select public.es_superadmin_global()) or (storage.foldername(name))[1] in (select unnest(public.mis_organizaciones())::text)));
drop policy if exists "distribucion gastos: quitar" on storage.objects;
create policy "distribucion gastos: quitar" on storage.objects for delete to authenticated using (bucket_id = 'distribucion-gastos'
  and (public.puede_editar_catalogos() or owner = (select auth.uid()))
  and ((select public.es_superadmin_global()) or (storage.foldername(name))[1] in (select unnest(public.mis_organizaciones())::text)));

-- ---------- Parte 8: opción del menú ----------
do $$
declare v_mod bigint; v_orden integer;
begin
  select modulo_id into v_mod from public.opciones_sistema where clave = 'dr-bitacora' limit 1;
  if v_mod is null or exists (select 1 from public.opciones_sistema where modulo_id = v_mod and clave = 'dr-gastos') then return; end if;
  select coalesce(max(orden), 0) + 1 into v_orden from public.opciones_sistema;
  insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, 'registros', 'Datos operativos', 'dr-gastos', 'Reporte de Gastos', v_orden);
end $$;

notify pgrst, 'reload schema';
select 'Script 678 aplicado: Reporte de Gastos de Distribución y Rutas' as resultado;
