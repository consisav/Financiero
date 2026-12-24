-- 593 · Recibos de cobro: documentos de pago (depósitos y transferencias) y consulta de documentos de liquidación de facturas.
--   · Pestaña «Documento de pago» de Recibos: los depósitos o transferencias con que se pagó el recibo. «Contabilizar» crea el documento
--     bancario de cada uno (depósito o nota de crédito) con su partida: cuenta del banco al debe y cuentas por cobrar (CXC) al haber.
--     Si el documento ya está en Bancos se enlaza, sin crear otro ni otra partida.
--   · Pantalla «Documentos de Liquidación de Facturas» (Facturación/Ventas · Registros · Recibos): cada pago de una factura con su recibo,
--     su depósito o su transferencia.
-- Parte 1: tabla. Parte 2: funciones de los documentos de pago. Parte 3: consulta de liquidación. Parte 4: menú.
-- Se ejecuta después del script 592. Se puede ejecutar más de una vez.

-- Parte 1 · Documentos de pago del recibo
create table if not exists public.recibo_venta_documentos (
  id bigint generated always as identity primary key,
  recibo_id bigint not null references public.recibos_venta (id) on delete cascade,
  linea integer not null default 1,
  tipo text not null check (tipo in ('DEPOSITO', 'TRANSFERENCIA')),
  fecha date not null,
  cuenta_bancaria_id bigint not null references public.cuentas_bancarias (id),
  numero text not null,
  valor numeric(18, 2) not null check (valor > 0),
  tipo_cambio numeric not null default 1 check (tipo_cambio > 0),
  descripcion text,
  transaccion_id bigint,
  movimiento_id bigint references public.movimientos_bancarios (id) on delete set null,
  enlazado boolean not null default false,
  usuario text,
  fecha_operacion timestamptz not null default now()
);
comment on table public.recibo_venta_documentos is 'Depósitos y transferencias con que se pagó un recibo de cobro (script 593), con su documento bancario.';
comment on column public.recibo_venta_documentos.valor is 'Valor en la moneda del recibo.';
comment on column public.recibo_venta_documentos.enlazado is 'Verdadero si el documento bancario ya existía y solo se enlazó; falso si lo creó «Contabilizar».';
create index if not exists recibo_venta_documentos_recibo on public.recibo_venta_documentos (recibo_id);
create index if not exists recibo_venta_documentos_movimiento on public.recibo_venta_documentos (movimiento_id);
create index if not exists factura_venta_pagos_recibo on public.factura_venta_pagos (recibo_id);
create index if not exists factura_venta_pagos_movimiento on public.factura_venta_pagos (movimiento_id);
alter table public.recibo_venta_documentos enable row level security;
drop policy if exists "recibo_venta_documentos: leer" on public.recibo_venta_documentos;
create policy "recibo_venta_documentos: leer" on public.recibo_venta_documentos for select to authenticated using (public.usuario_activo());
revoke all on public.recibo_venta_documentos from anon, authenticated;
grant select on public.recibo_venta_documentos to authenticated;
notify pgrst, 'reload schema';

-- Parte 2 · Guardar, contabilizar, enlazar y quitar el enlace
-- Un recibo con documentos contabilizados no cambia de valor, no se anula ni se elimina: antes se anula su documento en Bancos.
create or replace function public.validar_recibo_con_documentos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if tg_op = 'UPDATE' then
    if not (new.estado is distinct from old.estado and new.estado = 'ANULADO') and new.valor is not distinct from old.valor
       and new.moneda_id is not distinct from old.moneda_id then return new; end if;
  end if;
  select string_agg(case m.tipo when 'DEPOSITO' then 'depósito ' else 'nota de crédito ' end || m.folio, ', ' order by m.folio) into v
    from public.recibo_venta_documentos d join public.movimientos_bancarios m on m.id = d.movimiento_id
    where d.recibo_id = old.id and not d.enlazado and m.estado = 'ACTIVO';
  if v is not null then raise exception 'El recibo tiene documentos bancarios contabilizados (%): anúlalos primero en Bancos.', v; end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
drop trigger if exists recibos_venta_documentos_validar on public.recibos_venta;
create trigger recibos_venta_documentos_validar before update or delete on public.recibos_venta for each row execute function public.validar_recibo_con_documentos();

-- Los pagos del recibo quedan ligados a su documento bancario cuando es uno solo.
create or replace function public.recibo_documentos_ligar_pagos(p_recibo bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_mov bigint; v_n integer; v_cta bigint;
begin
  select count(distinct m.id), min(m.id), min(m.cuenta_bancaria_id) into v_n, v_mov, v_cta
    from public.recibo_venta_documentos d join public.movimientos_bancarios m on m.id = d.movimiento_id and m.estado = 'ACTIVO' where d.recibo_id = p_recibo;
  if v_n <> 1 then v_mov := null; v_cta := null; end if;
  update public.factura_venta_pagos set movimiento_id = v_mov, cuenta_bancaria_id = v_cta
    where recibo_id = p_recibo and origen_anterior is null and movimiento_id is distinct from v_mov;
end;
$$;

-- p_docs: [{ id (si ya existe), tipo, fecha, cuenta_bancaria_id, numero, valor, tipo_cambio, descripcion }]. Los contabilizados o enlazados no cambian.
create or replace function public.recibo_documentos_guardar(p_recibo bigint, p_docs jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  r public.recibos_venta; x jsonb; d public.recibo_venta_documentos; v_n integer := 0; v_id bigint; v_quedan bigint[] := '{}'; v_cta public.cuentas_bancarias;
  v_quien text := coalesce((select upper(p.usuario) from public.perfiles p where p.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede registrar los documentos de pago.'; end if;
  select * into r from public.recibos_venta where id = p_recibo for update;
  if r.id is null then raise exception 'El recibo no existe.'; end if;
  if r.estado = 'ANULADO' then raise exception 'El recibo está anulado.'; end if;
  if jsonb_typeof(coalesce(p_docs, '[]'::jsonb)) <> 'array' then raise exception 'Los documentos de pago no son válidos.'; end if;
  for x in select * from jsonb_array_elements(coalesce(p_docs, '[]'::jsonb)) loop
    v_n := v_n + 1;
    v_id := nullif(x ->> 'id', '')::bigint;
    if v_id is not null then
      select * into d from public.recibo_venta_documentos where id = v_id and recibo_id = r.id;
      if d.id is null then raise exception 'El documento de pago % no es del recibo.', v_n; end if;
      if exists (select 1 from public.movimientos_bancarios m where m.id = d.movimiento_id and m.estado = 'ACTIVO') then
        update public.recibo_venta_documentos set linea = v_n where id = d.id;
        v_quedan := v_quedan || d.id;
        continue;
      end if;
    end if;
    if coalesce(x ->> 'tipo', '') not in ('DEPOSITO', 'TRANSFERENCIA') then raise exception 'Documento %: elige si es depósito o transferencia.', v_n; end if;
    if nullif(x ->> 'fecha', '') is null then raise exception 'Documento %: indica la fecha.', v_n; end if;
    if nullif(trim(x ->> 'numero'), '') is null then raise exception 'Documento %: escribe el número de documento.', v_n; end if;
    if coalesce(nullif(x ->> 'valor', '')::numeric, 0) <= 0 then raise exception 'Documento %: el valor debe ser mayor que cero.', v_n; end if;
    select * into v_cta from public.cuentas_bancarias where id = nullif(x ->> 'cuenta_bancaria_id', '')::bigint;
    if v_cta.id is null then raise exception 'Documento %: elige la cuenta bancaria.', v_n; end if;
    if v_cta.localidad_id <> r.localidad_id then raise exception 'Documento %: la cuenta bancaria no es de la empresa del recibo.', v_n; end if;
    if v_id is null then
      insert into public.recibo_venta_documentos (recibo_id, linea, tipo, fecha, cuenta_bancaria_id, numero, valor, tipo_cambio, descripcion, usuario)
      values (r.id, v_n, x ->> 'tipo', (x ->> 'fecha')::date, v_cta.id, upper(trim(x ->> 'numero')), round((x ->> 'valor')::numeric, 2),
              coalesce(nullif(nullif(x ->> 'tipo_cambio', '')::numeric, 0), 1), upper(nullif(trim(x ->> 'descripcion'), '')), v_quien)
      returning id into v_id;
    else
      update public.recibo_venta_documentos set linea = v_n, tipo = x ->> 'tipo', fecha = (x ->> 'fecha')::date, cuenta_bancaria_id = v_cta.id, numero = upper(trim(x ->> 'numero')),
        valor = round((x ->> 'valor')::numeric, 2), tipo_cambio = coalesce(nullif(nullif(x ->> 'tipo_cambio', '')::numeric, 0), 1), descripcion = upper(nullif(trim(x ->> 'descripcion'), '')),
        movimiento_id = null, enlazado = false, usuario = v_quien, fecha_operacion = now() where id = v_id;
    end if;
    v_quedan := v_quedan || v_id;
  end loop;
  if exists (select 1 from public.recibo_venta_documentos q join public.movimientos_bancarios m on m.id = q.movimiento_id and m.estado = 'ACTIVO'
             where q.recibo_id = r.id and not (q.id = any (v_quedan))) then
    raise exception 'Un documento de pago contabilizado o enlazado no se quita: anula su documento en Bancos o quita su enlace.';
  end if;
  delete from public.recibo_venta_documentos where recibo_id = r.id and not (id = any (v_quedan));
  return v_n;
end;
$$;

-- Crea el documento bancario de cada documento de pago pendiente. p_cuenta: cuenta del haber (por omisión, la de integración CXC).
create or replace function public.recibo_contabilizar(p_recibo bigint, p_cuenta bigint default null, p_transaccion bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.recibos_venta; d record; cb public.cuentas_bancarias; v_suma numeric; v_haber bigint; v_id bigint; v_folio integer; v_tc numeric; v_ml numeric;
  v_rec text; v_iso text; v_cod text; v_n integer := 0; v_lista text[] := '{}'; v_avisos text[] := '{}'; v_partida text; v_facts text;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede contabilizar el recibo.'; end if;
  select * into r from public.recibos_venta where id = p_recibo for update;
  if r.id is null then raise exception 'El recibo no existe.'; end if;
  if r.estado = 'ANULADO' then raise exception 'El recibo está anulado.'; end if;
  select sum(valor) into v_suma from public.recibo_venta_documentos where recibo_id = r.id;
  if v_suma is null then raise exception 'Agrega los documentos de pago del recibo.'; end if;
  if abs(v_suma - r.valor) > 0.005 then
    raise exception 'Los documentos de pago suman % y el recibo es de %: deben ser iguales.', to_char(v_suma, 'FM999,999,999,990.00'), to_char(r.valor, 'FM999,999,999,990.00');
  end if;
  select iso into v_iso from public.monedas where id = r.moneda_id;
  select k.codigo::text into v_cod from public.clientes k where k.id = r.cliente_id;
  v_rec := concat_ws('-', nullif(trim(r.serie), ''), nullif(trim(r.recibo_fisico::text), ''));
  if v_rec = '' then v_rec := r.numero::text; end if;
  select string_agg(coalesce(f.serie || '-' || f.numero_dte, 'INT ' || f.numero), ', ' order by f.fecha_emision, f.numero) into v_facts
    from public.factura_venta_pagos p join public.facturas_venta f on f.id = p.factura_id where p.recibo_id = r.id;
  perform set_config('fin.banco', 'si', true);
  for d in select q.* from public.recibo_venta_documentos q left join public.movimientos_bancarios m on m.id = q.movimiento_id and m.estado = 'ACTIVO'
           where q.recibo_id = r.id and m.id is null order by q.linea, q.id loop
    select * into cb from public.cuentas_bancarias where id = d.cuenta_bancaria_id;
    if cb.cuenta_id is null then raise exception 'La cuenta bancaria % no tiene cuenta contable: defínela en Bancos · Cuentas bancarias.', cb.numero; end if;
    perform pg_advisory_xact_lock(5930, cb.id::integer);
    select m.folio into v_folio from public.movimientos_bancarios m where m.cuenta_bancaria_id = cb.id and m.estado = 'ACTIVO' and m.tipo in ('DEPOSITO', 'NOTA_CREDITO')
      and upper(trim(m.numero_documento)) = d.numero limit 1;
    if found then raise exception 'El documento % ya está en Bancos en la cuenta % (folio %): usa «Enlazar» para no duplicarlo.', d.numero, cb.numero, v_folio; end if;
    -- Cuenta del haber: la indicada (del mismo catálogo que la cuenta bancaria) o la de integración CXC.
    if p_cuenta is not null then
      select cu.id into v_haber from public.cuentas cu where cu.id = p_cuenta and cu.catalogo_id = (select b.catalogo_id from public.cuentas b where b.id = cb.cuenta_id)
        and not exists (select 1 from public.cuentas h where h.cuenta_mayor_id = cu.id);
      if v_haber is null then raise exception 'La cuenta contable del crédito no es una cuenta de movimiento del catálogo de la cuenta bancaria.'; end if;
    else
      select cu.id into v_haber from public.cuentas_integracion ci join public.catalogos_cuentas k on k.localidad_id = r.localidad_id
        join public.cuentas cu on cu.catalogo_id = k.id and cu.codigo = ci.cuenta_codigo
        where ci.localidad_id = r.localidad_id and ci.clave = 'CXC' order by k.activo desc nulls last, k.id desc limit 1;
      if v_haber is null then raise exception 'Define la cuenta de integración CXC (Contabilidad · Cuentas de integración) o elige la cuenta del crédito.'; end if;
    end if;
    v_tc := case when v_iso = 'GTQ' then 1 else d.tipo_cambio end;
    v_ml := round(d.valor * v_tc, 2);
    insert into public.movimientos_bancarios (organizacion_id, localidad_id, cuenta_bancaria_id, tipo, numero_documento, fecha, moneda_id, tipo_cambio, valor,
                                              descripcion, tipo_tercero, tercero_codigo, tercero_nombre, tipo_operacion, deposito_por, transaccion_id)
    values (r.organizacion_id, r.localidad_id, cb.id, case when d.tipo = 'DEPOSITO' then 'DEPOSITO' else 'NOTA_CREDITO' end, d.numero, d.fecha, r.moneda_id, v_tc, d.valor,
            left(upper(coalesce(d.descripcion, nullif(trim(r.descripcion), ''), concat_ws(' · ', 'RECIBO ' || v_rec, v_facts))), 300), 'CLIENTE', v_cod, r.nombre, 'DEPOSITOS_RECIBOS', r.nombre, p_transaccion)
    returning id, folio into v_id, v_folio;
    insert into public.movimiento_documentos (movimiento_id, tipo, serie, numero, tercero, nombre, valor, valor_ml, abono, abono_ml, fecha, estado)
    values (v_id, 'RECIBO', r.serie, coalesce(nullif(trim(r.recibo_fisico::text), ''), r.numero::text), v_cod, r.nombre, r.valor, round(r.valor * v_tc, 2), d.valor, v_ml, r.fecha, 'APLICADO');
    insert into public.movimiento_lineas (movimiento_id, linea, cuenta_id, debe, haber) values (v_id, 1, cb.cuenta_id, v_ml, 0), (v_id, 2, v_haber, 0, v_ml);
    update public.recibo_venta_documentos set movimiento_id = v_id, enlazado = false, transaccion_id = p_transaccion where id = d.id;
    v_n := v_n + 1;
    v_partida := null;
    begin
      v_partida := public.procesar_movimiento_bancario(v_id, 'PARTIDA') ->> 'partida';
    exception when others then
      v_avisos := v_avisos || (d.numero || ': ' || sqlerrm);
    end;
    perform set_config('fin.banco', 'si', true);
    v_lista := v_lista || (case when d.tipo = 'DEPOSITO' then 'Depósito ' else 'Nota de crédito ' end || v_folio || coalesce(' (partida ' || v_partida || ')', ''));
  end loop;
  perform set_config('fin.banco', '', true);
  if v_n = 0 then raise exception 'Los documentos de pago del recibo ya están contabilizados.'; end if;
  perform public.recibo_documentos_ligar_pagos(r.id);
  return jsonb_build_object('creados', v_n, 'documentos', array_to_string(v_lista, ', '), 'aviso', nullif(array_to_string(v_avisos, ' · '), ''));
end;
$$;

-- Enlaza un documento de pago con el depósito o la nota de crédito que ya está en Bancos (no crea documento ni partida).
create or replace function public.recibo_documento_enlazar(p_doc bigint, p_movimiento bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.recibo_venta_documentos; r public.recibos_venta; m public.movimientos_bancarios; v_usado numeric;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede enlazar los documentos de pago.'; end if;
  select * into d from public.recibo_venta_documentos where id = p_doc for update;
  if d.id is null then raise exception 'El documento de pago no existe.'; end if;
  select * into r from public.recibos_venta where id = d.recibo_id;
  if r.estado = 'ANULADO' then raise exception 'El recibo está anulado.'; end if;
  if exists (select 1 from public.movimientos_bancarios x where x.id = d.movimiento_id and x.estado = 'ACTIVO') then raise exception 'El documento de pago ya tiene su documento bancario.'; end if;
  select * into m from public.movimientos_bancarios where id = p_movimiento for update;
  if m.id is null or m.estado <> 'ACTIVO' or m.tipo not in ('DEPOSITO', 'NOTA_CREDITO') then raise exception 'Elige un depósito o una nota de crédito vigente.'; end if;
  if m.localidad_id <> r.localidad_id then raise exception 'El documento bancario no es de la empresa del recibo.'; end if;
  if m.moneda_id is distinct from r.moneda_id then raise exception 'El documento bancario es en otra moneda que el recibo.'; end if;
  select coalesce(sum(q.valor), 0) into v_usado from public.recibo_venta_documentos q where q.movimiento_id = m.id;
  if v_usado + d.valor > m.valor + 0.005 then
    raise exception 'El documento bancario es de % y ya tiene % en recibos: no alcanza para %.', to_char(m.valor, 'FM999,999,999,990.00'), to_char(v_usado, 'FM999,999,999,990.00'), to_char(d.valor, 'FM999,999,999,990.00');
  end if;
  update public.recibo_venta_documentos set movimiento_id = m.id, enlazado = true, tipo = case when m.tipo = 'DEPOSITO' then 'DEPOSITO' else 'TRANSFERENCIA' end,
    cuenta_bancaria_id = m.cuenta_bancaria_id, numero = coalesce(nullif(upper(trim(m.numero_documento)), ''), numero), fecha = m.fecha, tipo_cambio = m.tipo_cambio where id = d.id;
  perform public.recibo_documentos_ligar_pagos(r.id);
end;
$$;
create or replace function public.recibo_documento_desenlazar(p_doc bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.recibo_venta_documentos;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede quitar el enlace.'; end if;
  select * into d from public.recibo_venta_documentos where id = p_doc for update;
  if d.id is null then raise exception 'El documento de pago no existe.'; end if;
  if not d.enlazado then raise exception 'El documento bancario se creó desde el recibo: anúlalo en Bancos.'; end if;
  update public.recibo_venta_documentos set movimiento_id = null, enlazado = false where id = d.id;
  perform public.recibo_documentos_ligar_pagos(d.recibo_id);
end;
$$;
revoke all on function public.validar_recibo_con_documentos() from public, anon, authenticated;
revoke all on function public.recibo_documentos_ligar_pagos(bigint) from public, anon, authenticated;
revoke all on function public.recibo_documentos_guardar(bigint, jsonb), public.recibo_contabilizar(bigint, bigint, bigint),
  public.recibo_documento_enlazar(bigint, bigint), public.recibo_documento_desenlazar(bigint) from public, anon;
grant execute on function public.recibo_documentos_guardar(bigint, jsonb), public.recibo_contabilizar(bigint, bigint, bigint),
  public.recibo_documento_enlazar(bigint, bigint), public.recibo_documento_desenlazar(bigint) to authenticated;
notify pgrst, 'reload schema';

-- Parte 3 · Documentos de liquidación de facturas
-- Cada pago de una factura con su recibo y sus depósitos o transferencias (con los permisos de quien consulta).
-- «en_bancos» es falso cuando el documento solo está anotado en el recibo o en el pago (todavía no es un documento bancario).
create or replace function public.ventas_documentos_liquidacion(p_localidad bigint, p_tipo text default 'TODOS', p_documento text default null, p_nombre text default null,
  p_factura text default null, p_cliente bigint default null, p_desde date default null, p_hasta date default null, p_limite integer default 1000)
returns jsonb language sql stable security invoker set search_path = '' as $$
with pagos as materialized (
  select p.id, p.fecha, p.forma, p.documento, p.banco, p.valor, p.movimiento_id, p.nota_anterior, p.cuenta_bancaria_id, p.cuenta_bancaria_anterior,
         f.id factura_id, coalesce(f.serie || '-' || f.numero_dte, 'Interna ' || f.numero) factura, f.numero factura_numero, f.total, f.saldo, f.nombre, f.cliente_codigo,
         r.id recibo_id, r.numero recibo_numero, r.serie recibo_serie, r.recibo_fisico::text recibo_fisico, r.fecha recibo_fecha, r.valor recibo_valor,
         r.forma r_forma, r.cuenta_bancaria r_cuenta, r.banco r_banco, r.documento r_documento, r.valor_documento r_valor
  from public.factura_venta_pagos p join public.facturas_venta f on f.id = p.factura_id left join public.recibos_venta r on r.id = p.recibo_id
  where f.localidad_id = p_localidad and f.estado <> 'ANULADA'
    and (p_desde is null or p.fecha >= p_desde) and (p_hasta is null or p.fecha <= p_hasta)
    and (p_cliente is null or f.cliente_id = p_cliente)
    and (nullif(trim(p_nombre), '') is null or f.nombre ilike '%' || trim(p_nombre) || '%' or f.cliente_codigo::text = trim(p_nombre))
    and (nullif(trim(p_factura), '') is null or concat_ws('-', f.serie, f.numero_dte) ilike '%' || trim(p_factura) || '%' or f.numero::text = trim(p_factura))
), docs as (
  -- Documentos de pago del recibo
  select p.id pago, d.tipo, cb.numero cuenta, coalesce(nullif(trim(m.numero_documento), ''), d.numero) numero, coalesce(m.fecha, d.fecha) fecha, d.valor, m.id mov
    from pagos p join public.recibo_venta_documentos d on d.recibo_id = p.recibo_id
    left join public.movimientos_bancarios m on m.id = d.movimiento_id and m.estado = 'ACTIVO' left join public.cuentas_bancarias cb on cb.id = d.cuenta_bancaria_id
  union all
  -- Documento bancario ligado al pago
  select p.id, case m.tipo when 'DEPOSITO' then 'DEPOSITO' else 'TRANSFERENCIA' end, cb.numero, coalesce(nullif(trim(m.numero_documento), ''), m.folio::text), m.fecha, m.valor, m.id
    from pagos p join public.movimientos_bancarios m on m.id = p.movimiento_id and m.estado = 'ACTIVO' left join public.cuentas_bancarias cb on cb.id = m.cuenta_bancaria_id
    where not exists (select 1 from public.recibo_venta_documentos d where d.recibo_id = p.recibo_id)
  union all
  -- Solo anotado: en el pago (nota del sistema anterior o pago directo) o en el encabezado del recibo
  select p.id, case when p.nota_anterior is not null then 'TRANSFERENCIA' when coalesce(p.r_forma, p.forma) = 'DEPÓSITO' then 'DEPOSITO' else 'TRANSFERENCIA' end,
         coalesce(cb.numero, p.cuenta_bancaria_anterior, nullif(trim(p.r_cuenta), ''), nullif(trim(p.r_banco), ''), p.banco),
         coalesce(p.nota_anterior::text, case when p.recibo_id is null then p.documento else p.r_documento end),
         coalesce(p.recibo_fecha, p.fecha), case when p.recibo_id is null then p.valor else coalesce(nullif(p.r_valor, 0), p.recibo_valor) end, null
    from pagos p left join public.cuentas_bancarias cb on cb.id = p.cuenta_bancaria_id
    where not exists (select 1 from public.recibo_venta_documentos d where d.recibo_id = p.recibo_id)
      and not exists (select 1 from public.movimientos_bancarios m where m.id = p.movimiento_id and m.estado = 'ACTIVO')
      and (p.nota_anterior is not null or (coalesce(p.r_forma, p.forma) in ('DEPÓSITO', 'TRANSFERENCIA')
           and nullif(trim(case when p.recibo_id is null then p.documento else p.r_documento end), '') is not null))
), porpago as (
  select d.pago,
         jsonb_agg(jsonb_build_object('cuenta', d.cuenta, 'numero', d.numero, 'fecha', d.fecha, 'valor', d.valor, 'mov', d.mov, 'en_bancos', d.mov is not null) order by d.fecha, d.numero) filter (where d.tipo = 'DEPOSITO') dep,
         jsonb_agg(jsonb_build_object('cuenta', d.cuenta, 'numero', d.numero, 'fecha', d.fecha, 'valor', d.valor, 'mov', d.mov, 'en_bancos', d.mov is not null) order by d.fecha, d.numero) filter (where d.tipo = 'TRANSFERENCIA') tra,
         bool_and(d.mov is not null) bancos, bool_or(d.numero ilike '%' || trim(p_documento) || '%') coincide
  from docs d group by d.pago
), filas as materialized (
  select p.*, x.dep, x.tra from pagos p left join porpago x on x.pago = p.id
  where (coalesce(p_tipo, 'TODOS') = 'TODOS' or (p_tipo = 'RECIBOS' and p.recibo_id is not null) or (p_tipo = 'DEPOSITOS' and x.dep is not null)
         or (p_tipo = 'TRANSFERENCIAS' and x.tra is not null) or (p_tipo = 'SIN_BANCO' and x.bancos is not true))
    and (nullif(trim(p_documento), '') is null or x.coincide or p.recibo_fisico = trim(p_documento) or p.recibo_numero::text = trim(p_documento)
         or concat_ws('-', p.recibo_serie, p.recibo_fisico) ilike '%' || trim(p_documento) || '%')
), facts as (select factura_id, max(total) total, max(saldo) saldo from filas group by factura_id
), lim as (select * from filas order by fecha desc, id desc limit greatest(1, least(coalesce(p_limite, 1000), 20000)))
select jsonb_build_object(
  'n', (select count(*) from filas), 'abono', (select coalesce(sum(valor), 0) from filas),
  'total_facturas', (select coalesce(sum(total), 0) from facts), 'saldo', (select coalesce(sum(saldo), 0) from facts),
  'facturas', (select count(*) from facts), 'liquidadas', (select count(*) from facts where saldo <= 0.005),
  'filas', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'fecha', l.fecha, 'forma', l.forma, 'abono', l.valor, 'factura_id', l.factura_id, 'factura', l.factura, 'factura_numero', l.factura_numero,
      'total', l.total, 'saldo', l.saldo, 'nombre', l.nombre, 'cliente_codigo', l.cliente_codigo, 'recibo_id', l.recibo_id, 'recibo_numero', l.recibo_numero, 'recibo_serie', l.recibo_serie, 'recibo_fisico', l.recibo_fisico,
      'recibo_fecha', l.recibo_fecha, 'recibo_valor', l.recibo_valor, 'depositos', coalesce(l.dep, '[]'::jsonb), 'transferencias', coalesce(l.tra, '[]'::jsonb)) order by l.fecha desc, l.id desc) from lim l), '[]'::jsonb));
$$;
revoke all on function public.ventas_documentos_liquidacion(bigint, text, text, text, text, bigint, date, date, integer) from public, anon;
grant execute on function public.ventas_documentos_liquidacion(bigint, text, text, text, text, bigint, date, date, integer) to authenticated;
notify pgrst, 'reload schema';

-- Parte 4 · Menú: «Documentos de Liquidación de Facturas» debajo de «Consulta de Recibos», con sus mismos permisos
do $$
declare v_ref public.opciones_sistema; v_id bigint;
begin
  select * into v_ref from public.opciones_sistema where grupo = 'registros' and clave = 'consulta-de-recibos' order by id limit 1;
  if v_ref.id is null then raise notice 'No existe la opción Consulta de Recibos: se omite el menú.'; return; end if;
  select id into v_id from public.opciones_sistema where modulo_id = v_ref.modulo_id and clave = 'documentos-liquidacion-facturas' order by id limit 1;
  if v_id is null then
    update public.opciones_sistema set orden = orden + 1 where orden > v_ref.orden;
    insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
    values (v_ref.modulo_id, 'registros', v_ref.subgrupo, 'documentos-liquidacion-facturas', 'Documentos de Liquidación de Facturas', v_ref.orden + 1) returning id into v_id;
  end if;
  insert into public.rol_accesos (rol_id, opcion_id, ver, crear, modificar, anular, imprimir)
  select a.rol_id, v_id, a.ver, false, false, false, a.imprimir from public.rol_accesos a where a.opcion_id = v_ref.id on conflict do nothing;
end;
$$;
select 'Documentos de pago de recibos y documentos de liquidación de facturas instalados' as resultado;
