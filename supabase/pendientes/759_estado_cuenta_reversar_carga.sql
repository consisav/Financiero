-- 759 · Estado de cuenta bancario: reversar una carga, volver a aplicarla e indicar dónde está registrado cada documento.
--   banco_ec_cargas_reversadas guarda la carga completa (encabezado y líneas) con quién, cuándo y por qué se reversó.
--   banco_ec_reversar_carga  quita la carga; si ya estaba aplicada, primero deja sus documentos sin conciliar. Los cheques, notas,
--                            depósitos y boletas registrados no se tocan.
--   banco_ec_reaplicar_carga la vuelve a cargar, en su cuenta o en otra de la misma empresa, y la cruza de nuevo con el sistema.
--   banco_ec_registros       dice, para cada línea por revisar, en qué área ya está el documento: cheques, depósitos, notas,
--                            boletas de pago, recibos de clientes u otro estado de cuenta.
-- Se puede volver a ejecutar; no borra nada al instalarse. Requiere 460, 591 y 694.
begin;
create table if not exists public.banco_ec_cargas_reversadas (
  id bigint generated always as identity primary key,
  organizacion_id bigint references public.organizaciones(id),
  localidad_id bigint not null references public.localidades(id),
  cuenta_bancaria_id bigint not null references public.cuentas_bancarias(id),
  anio integer not null, mes integer not null,
  archivo text, formato text, lineas integer not null default 0, enlazadas integer not null default 0,
  total_debitos numeric not null default 0, total_creditos numeric not null default 0,
  estaba_aplicada boolean not null default false,
  cargado_por text, cargado_en timestamptz,
  motivo text, reversado_por text, reversado_en timestamptz not null default now(),
  reaplicado_por text, reaplicado_en timestamptz, reaplicado_cuenta_id bigint references public.cuentas_bancarias(id),
  datos jsonb not null
);
create index if not exists banco_ec_cargas_reversadas_loc on public.banco_ec_cargas_reversadas (localidad_id, reversado_en desc);
create index if not exists banco_ec_cargas_reversadas_org on public.banco_ec_cargas_reversadas (organizacion_id);
create index if not exists banco_ec_cargas_reversadas_cta on public.banco_ec_cargas_reversadas (cuenta_bancaria_id, anio, mes);
create index if not exists banco_ec_cargas_reversadas_rea on public.banco_ec_cargas_reversadas (reaplicado_cuenta_id) where reaplicado_cuenta_id is not null;
alter table public.banco_ec_cargas_reversadas enable row level security;
drop policy if exists "banco_ec_cargas_reversadas: leer" on public.banco_ec_cargas_reversadas;
create policy "banco_ec_cargas_reversadas: leer" on public.banco_ec_cargas_reversadas for select to authenticated using ((select public.usuario_activo()));
revoke all on public.banco_ec_cargas_reversadas from anon, authenticated;
grant select on public.banco_ec_cargas_reversadas to authenticated;

create or replace function public.banco_ec_reversar_carga(p_estado bigint, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e public.banco_estados_cuenta; v_id bigint; v_n integer; v_enl integer; v_des integer := 0; v_ap boolean; v_l jsonb;
  v_quien text := coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede reversar cargas de estados de cuenta.'; end if;
  if nullif(btrim(p_motivo), '') is null then raise exception 'Escribe el motivo de la reversión.'; end if;
  select * into e from public.banco_estados_cuenta where id = p_estado for update;
  if e.id is null then raise exception 'El estado de cuenta no existe.'; end if;
  if exists (select 1 from public.bancos_cierres where localidad_id = e.localidad_id and anio = e.anio and mes = e.mes and estado = 'CERRADO') then
    raise exception 'El mes %/% de bancos está cerrado: reábrelo para reversar la carga.', e.mes, e.anio;
  end if;
  v_ap := e.estado = 'APLICADO';
  if v_ap then v_des := (public.banco_ec_reversar(e.id) ->> 'desconciliados')::integer; end if;
  select count(*), count(*) filter (where estado = 'ENLAZADA'), coalesce(jsonb_agg(to_jsonb(l) - 'id' - 'estado_cuenta_id' order by linea), '[]'::jsonb)
    into v_n, v_enl, v_l from public.banco_ec_lineas l where estado_cuenta_id = e.id;
  insert into public.banco_ec_cargas_reversadas (organizacion_id, localidad_id, cuenta_bancaria_id, anio, mes, archivo, formato, lineas, enlazadas,
      total_debitos, total_creditos, estaba_aplicada, cargado_por, cargado_en, motivo, reversado_por, datos)
    values (e.organizacion_id, e.localidad_id, e.cuenta_bancaria_id, e.anio, e.mes, e.archivo, e.formato, v_n, v_enl,
      coalesce(e.total_debitos, 0), coalesce(e.total_creditos, 0), v_ap, e.usuario, e.creado_en, btrim(p_motivo), v_quien,
      jsonb_build_object('saldo_inicial', e.saldo_inicial, 'saldo_final', e.saldo_final, 'lineas', v_l))
    returning id into v_id;
  delete from public.banco_estados_cuenta where id = e.id;
  return jsonb_build_object('id', v_id, 'lineas', v_n, 'desconciliados', v_des);
end $$;

create or replace function public.banco_ec_reaplicar_carga(p_carga bigint, p_cuenta bigint default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.banco_ec_cargas_reversadas; v_cta bigint; v_id bigint; v_r jsonb; v_misma boolean;
  v_quien text := coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede volver a aplicar cargas de estados de cuenta.'; end if;
  select * into c from public.banco_ec_cargas_reversadas where id = p_carga for update;
  if c.id is null then raise exception 'La carga reversada no existe.'; end if;
  if c.reaplicado_en is not null then raise exception 'Esta carga ya se volvió a aplicar.'; end if;
  v_cta := coalesce(p_cuenta, c.cuenta_bancaria_id); v_misma := v_cta = c.cuenta_bancaria_id;
  if not exists (select 1 from public.cuentas_bancarias where id = v_cta and localidad_id = c.localidad_id and activo) then
    raise exception 'La cuenta bancaria no es de la empresa o está inactiva.';
  end if;
  if exists (select 1 from public.bancos_cierres where localidad_id = c.localidad_id and anio = c.anio and mes = c.mes and estado = 'CERRADO') then
    raise exception 'El mes %/% de bancos está cerrado: reábrelo para volver a aplicar la carga.', c.mes, c.anio;
  end if;
  if exists (select 1 from public.banco_estados_cuenta where cuenta_bancaria_id = v_cta and anio = c.anio and mes = c.mes) then
    raise exception 'La cuenta ya tiene un estado de cuenta cargado en %/%: reversa esa carga antes de aplicar esta.', c.mes, c.anio;
  end if;
  insert into public.banco_estados_cuenta (localidad_id, organizacion_id, cuenta_bancaria_id, anio, mes, formato, archivo, saldo_inicial, saldo_final, total_debitos, total_creditos)
    values (c.localidad_id, c.organizacion_id, v_cta, c.anio, c.mes, c.formato, c.archivo, coalesce((c.datos ->> 'saldo_inicial')::numeric, 0), coalesce((c.datos ->> 'saldo_final')::numeric, 0), c.total_debitos, c.total_creditos)
    returning id into v_id;
  -- Vuelve lo que se había trabajado: líneas ignoradas, proveedor o cliente, detalle guardado y, en la misma cuenta, los enlaces que sigan vigentes.
  insert into public.banco_ec_lineas (estado_cuenta_id, linea, fecha, documento, descripcion, debito, credito, saldo, estado, movimiento_id, automatica, tercero_tipo, proveedor_id, cliente_id, liquidacion, boleta_id)
  select v_id, x.linea, x.fecha, x.documento, x.descripcion, x.debito, x.credito, x.saldo,
    case when x.estado = 'IGNORADA' then 'IGNORADA' when m.id is not null then 'ENLAZADA' else 'PENDIENTE' end, m.id, m.id is not null and coalesce(x.automatica, false),
    x.tercero_tipo, (select id from public.proveedores where id = x.proveedor_id), (select id from public.clientes where id = x.cliente_id), x.liquidacion,
    case when v_misma then (select id from public.banco_boletas where id = x.boleta_id and estado = 'REGISTRADA') end
  from jsonb_populate_recordset(null::public.banco_ec_lineas, c.datos -> 'lineas') x
  left join public.movimientos_bancarios m on v_misma and x.estado = 'ENLAZADA' and m.id = x.movimiento_id and m.estado = 'ACTIVO'
    and not exists (select 1 from public.banco_ec_lineas y where y.movimiento_id = m.id);
  update public.banco_ec_cargas_reversadas set reaplicado_por = v_quien, reaplicado_en = now(), reaplicado_cuenta_id = v_cta where id = c.id;
  v_r := public.banco_ec_cruzar(v_id);
  return v_r || jsonb_build_object('estado', v_id, 'cuenta', v_cta, 'anio', c.anio, 'mes', c.mes, 'lineas', c.lineas,
    'conciliadas', (select count(*) from public.banco_ec_lineas where estado_cuenta_id = v_id and estado = 'ENLAZADA'));
end $$;

-- Un renglón por documento encontrado. exacto = mismo número y valor; si no, mismo valor en fecha cercana.
create or replace function public.banco_ec_registros(p_estado bigint)
returns table (linea_id bigint, area text, registro_id bigint, documento text, fecha date, cuenta_bancaria_id bigint, tercero text, usuario text, conciliado boolean, exacto boolean)
language sql stable security definer set search_path = '' as $$
  with e as (select * from public.banco_estados_cuenta where id = p_estado and (select public.usuario_activo())),
  l as (select x.id, x.fecha, x.debito > 0 egreso, greatest(x.debito, x.credito) valor, public.banco_doc_norm(x.documento) doc
        from public.banco_ec_lineas x join e on e.id = x.estado_cuenta_id where x.estado = 'PENDIENTE'),
  r as (select min(fecha) - 45 ini, max(fecha) + 45 fin from l),
  m as (select b.*, public.banco_doc_norm(b.numero_documento) doc from public.movimientos_bancarios b, e, r
        where b.localidad_id = e.localidad_id and b.estado = 'ACTIVO' and b.fecha between r.ini and r.fin
          and not exists (select 1 from public.banco_ec_lineas y where y.movimiento_id = b.id and y.estado_cuenta_id = e.id)),
  t as (
    select l.id, m.tipo area, m.id rid, coalesce(m.numero_documento, m.folio::text) documento, m.fecha, m.cuenta_bancaria_id cta,
      coalesce(m.tercero_nombre, m.deposito_por, m.descripcion) tercero, m.usuario, m.conciliado, coalesce(m.doc = l.doc, false) exacto, 1 orden, abs(m.fecha - l.fecha) dias
    from l join m on m.valor_cuenta = l.valor and (m.tipo in ('CHEQUE', 'NOTA_DEBITO')) = l.egreso and (m.doc = l.doc or (m.cuenta_bancaria_id = (select e.cuenta_bancaria_id from e) and abs(m.fecha - l.fecha) <= 7))
    union all
    select l.id, 'BOLETA', b.id, coalesce(b.lote, b.banco_documento), b.fecha, b.cuenta_bancaria_id, b.empresa, b.usuario, false, coalesce(l.doc in (public.banco_doc_norm(b.lote), public.banco_doc_norm(b.banco_documento)), false), 2, abs(b.fecha - l.fecha)
    from l join public.banco_boletas b on l.egreso and b.valor = l.valor and b.estado = 'REGISTRADA' and b.localidad_id = (select e.localidad_id from e) and abs(b.fecha - l.fecha) <= 7
      and not exists (select 1 from public.movimientos_bancarios x where x.id = b.movimiento_id and x.estado = 'ACTIVO')
    union all
    select l.id, 'RECIBO', v.id, concat_ws(' ', nullif(v.serie, ''), coalesce(v.numero, v.recibo_anterior)), v.fecha, v.cuenta_bancaria_id, v.nombre, v.usuario, false, true, 3, abs(v.fecha - l.fecha)
    from l join public.recibos_venta v on not l.egreso and v.localidad_id = (select e.localidad_id from e) and v.estado = 'VIGENTE' and v.fecha between (select ini from r) and (select fin from r)
      and public.banco_doc_norm(v.documento) = l.doc and l.valor in (v.valor, v.valor_documento, v.valor_transferencia, v.valor_deposito, v.valor_cheque)
    union all
    select l.id, 'ESTADO_CUENTA', o.id, y.documento, y.fecha, o.cuenta_bancaria_id, o.archivo, o.usuario, o.estado = 'APLICADO', true, 4, abs(y.fecha - l.fecha)
    from l join public.banco_estados_cuenta o on o.localidad_id = (select e.localidad_id from e) and o.id <> p_estado
      join public.banco_ec_lineas y on y.estado_cuenta_id = o.id and greatest(y.debito, y.credito) = l.valor and (y.debito > 0) = l.egreso and y.fecha = l.fecha and public.banco_doc_norm(y.documento) = l.doc
  ), q as (select t.*, row_number() over (partition by id, exacto order by orden, dias, rid) n from t)
  select id, area, rid, documento, fecha, cta, tercero, usuario, conciliado, exacto from q
  where n <= 5 and (exacto or not exists (select 1 from q z where z.id = q.id and z.exacto)) order by id, exacto desc, n;
$$;
revoke all on function public.banco_ec_reversar_carga(bigint, text), public.banco_ec_reaplicar_carga(bigint, bigint), public.banco_ec_registros(bigint) from public, anon;
grant execute on function public.banco_ec_reversar_carga(bigint, text), public.banco_ec_reaplicar_carga(bigint, bigint), public.banco_ec_registros(bigint) to authenticated;
notify pgrst, 'reload schema';
commit;
