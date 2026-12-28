-- Script 460 · Caja y Bancos · Procesos: carga del estado de cuenta bancario y cierre mensual de bancos.
--   Carga del estado de cuenta: el archivo del banco (Excel o CSV; Banco Industrial, Banrural, G&T, BAM u otro con las
--     columnas Fecha, Documento, Descripción, Débito, Crédito y Saldo) se guarda por cuenta bancaria y mes con sus líneas.
--     banco_ec_cruzar enlaza cada línea con el depósito, cheque o nota del sistema (mismo valor y sentido; primero por
--     número de documento y luego por la fecha más cercana). Lo que solo está en el banco (comisiones, intereses, ISR,
--     transferencias) se registra con banco_ec_registrar_nota como nota de débito o crédito con su detalle contable y su
--     partida. banco_ec_aplicar marca conciliados los movimientos enlazados y deja el saldo del banco en la conciliación
--     del mes; banco_ec_reversar lo deshace.
--   Cierre mensual: bancos_cierre_revision muestra por cuenta el saldo en libros, el del banco, el contable y el estado de
--     su conciliación; bancos_cerrar_mes cierra el mes de todas las cuentas de la empresa (cada conciliación debe estar
--     cerrada), guarda los saldos y desde entonces no se registran, modifican, anulan ni eliminan depósitos, notas ni
--     cheques con fecha de ese mes (conciliarlos sí). bancos_reabrir_mes lo reabre con motivo (solo el último mes cerrado).
--   Requiere el script 42 (bancos) y el 51 (cheques). Se puede ejecutar más de una vez.
set lock_timeout = '20s';

-- ============ Estado de cuenta ============
create table if not exists public.banco_estados_cuenta (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  cuenta_bancaria_id bigint not null references public.cuentas_bancarias (id),
  anio integer not null, mes integer not null check (mes between 1 and 12),
  formato text, archivo text,
  saldo_inicial numeric(18, 2) not null default 0, saldo_final numeric(18, 2) not null default 0,
  total_debitos numeric(18, 2) not null default 0, total_creditos numeric(18, 2) not null default 0,
  estado text not null default 'CARGADO' check (estado in ('CARGADO', 'APLICADO')),
  usuario text, aplicado_por text, aplicado_en timestamptz,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (cuenta_bancaria_id, anio, mes)
);
comment on table public.banco_estados_cuenta is 'Estado de cuenta del banco cargado por cuenta bancaria y mes (script 460).';
create index if not exists banco_estados_cuenta_loc on public.banco_estados_cuenta (localidad_id, anio, mes);

create table if not exists public.banco_ec_lineas (
  id bigint generated always as identity primary key,
  estado_cuenta_id bigint not null references public.banco_estados_cuenta (id) on delete cascade,
  linea integer not null,
  fecha date not null,
  documento text, descripcion text,
  debito numeric(18, 2) not null default 0 check (debito >= 0),
  credito numeric(18, 2) not null default 0 check (credito >= 0),
  saldo numeric(18, 2),
  movimiento_id bigint references public.movimientos_bancarios (id) on delete set null,
  estado text not null default 'PENDIENTE' check (estado in ('PENDIENTE', 'ENLAZADA', 'IGNORADA')),
  automatica boolean not null default false,
  check (debito = 0 or credito = 0), check (debito + credito > 0),
  unique (estado_cuenta_id, linea)
);
create index if not exists banco_ec_lineas_mov on public.banco_ec_lineas (movimiento_id) where movimiento_id is not null;

create or replace function public.preparar_banco_estado_cuenta() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cb public.cuentas_bancarias;
begin
  select * into cb from public.cuentas_bancarias where id = new.cuenta_bancaria_id;
  if cb.id is null or cb.localidad_id <> new.localidad_id then raise exception 'La cuenta bancaria no es de la empresa.'; end if;
  new.organizacion_id := (select organizacion_id from public.localidades where id = new.localidad_id);
  if tg_op = 'INSERT' then
    new.usuario := coalesce((select upper(p.usuario) from public.perfiles p where p.id = (select auth.uid())), 'SISTEMA');
    new.estado := 'CARGADO'; new.aplicado_por := null; new.aplicado_en := null;
  else
    new.cuenta_bancaria_id := old.cuenta_bancaria_id; new.anio := old.anio; new.mes := old.mes; new.usuario := old.usuario;
    if current_setting('fin.banco_ec', true) is distinct from 'si' then
      new.estado := old.estado; new.aplicado_por := old.aplicado_por; new.aplicado_en := old.aplicado_en;
      if old.estado = 'APLICADO' and (new.saldo_final <> old.saldo_final or new.saldo_inicial <> old.saldo_inicial) then
        raise exception 'El estado de cuenta ya se aplicó a la conciliación: revierte la aplicación para modificarlo.';
      end if;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists banco_estados_cuenta_preparar on public.banco_estados_cuenta;
create trigger banco_estados_cuenta_preparar before insert or update on public.banco_estados_cuenta for each row execute function public.preparar_banco_estado_cuenta();
drop trigger if exists banco_estados_cuenta_auditar on public.banco_estados_cuenta;
create trigger banco_estados_cuenta_auditar before insert or update on public.banco_estados_cuenta for each row execute function public.auditar();

-- Un estado de cuenta aplicado no se borra ni cambian sus líneas (se revierte primero).
create or replace function public.validar_banco_ec() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_estado text;
begin
  if current_setting('fin.banco_ec', true) = 'si' then return coalesce(new, old); end if;
  if tg_table_name = 'banco_estados_cuenta' then
    if old.estado = 'APLICADO' then raise exception 'El estado de cuenta ya se aplicó a la conciliación: revierte la aplicación para quitarlo.'; end if;
    return old;
  end if;
  select estado into v_estado from public.banco_estados_cuenta where id = coalesce(new.estado_cuenta_id, old.estado_cuenta_id);
  if v_estado = 'APLICADO' then raise exception 'El estado de cuenta ya se aplicó a la conciliación: revierte la aplicación para cambiar sus líneas.'; end if;
  return coalesce(new, old);
end;
$$;
drop trigger if exists banco_estados_cuenta_validar on public.banco_estados_cuenta;
create trigger banco_estados_cuenta_validar before delete on public.banco_estados_cuenta for each row execute function public.validar_banco_ec();
drop trigger if exists banco_ec_lineas_validar on public.banco_ec_lineas;
create trigger banco_ec_lineas_validar before insert or update or delete on public.banco_ec_lineas for each row execute function public.validar_banco_ec();

-- Número de documento comparable: solo dígitos y sin ceros a la izquierda (o el texto en mayúsculas si no tiene dígitos).
create or replace function public.banco_doc_norm(p text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(ltrim(regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g'), '0'), ''), nullif(upper(regexp_replace(coalesce(p, ''), '\s', '', 'g')), ''));
$$;

-- Enlaza las líneas pendientes con los movimientos del sistema que no están conciliados ni enlazados.
-- (Si ya está el script 694, que la reemplaza por la que cuadra las boletas de pago, no se toca.)
do $guarda$ begin if to_regclass('public.banco_boletas') is null then execute $ant$
create or replace function public.banco_ec_cruzar(p_estado bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e public.banco_estados_cuenta; l public.banco_ec_lineas; v_mov bigint; v_n integer := 0; v_ini date; v_fin date;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cruzar estados de cuenta.'; end if;
  select * into e from public.banco_estados_cuenta where id = p_estado for update;
  if e.id is null then raise exception 'El estado de cuenta no existe.'; end if;
  if e.estado = 'APLICADO' then raise exception 'El estado de cuenta ya se aplicó.'; end if;
  v_ini := make_date(e.anio, e.mes, 1); v_fin := (v_ini + interval '1 month - 1 day')::date;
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
      update public.banco_ec_lineas set movimiento_id = v_mov, estado = 'ENLAZADA', automatica = true where id = l.id;
      v_n := v_n + 1;
    end if;
  end loop;
  return jsonb_build_object('enlazadas', v_n,
    'pendientes', (select count(*) from public.banco_ec_lineas where estado_cuenta_id = e.id and estado = 'PENDIENTE'));
end;
$$;
$ant$; end if; end $guarda$;

-- Registra como nota de débito o crédito una línea que solo está en el banco, con su detalle contable (cuenta del banco
-- contra la cuenta elegida, en quetzales al tipo de cambio) y su partida, y la deja enlazada.
create or replace function public.banco_ec_registrar_nota(p_linea bigint, p_cuenta bigint, p_descripcion text default null, p_tipo_cambio numeric default 1)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  l public.banco_ec_lineas; e public.banco_estados_cuenta; cb public.cuentas_bancarias;
  v_tipo text; v_valor numeric; v_ml numeric; v_tc numeric := coalesce(nullif(p_tipo_cambio, 0), 1); v_id bigint; v_folio integer; v_partida text := null; v_aviso text := null;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede registrar notas bancarias.'; end if;
  select * into l from public.banco_ec_lineas where id = p_linea for update;
  if l.id is null then raise exception 'La línea no existe.'; end if;
  if l.estado <> 'PENDIENTE' then raise exception 'La línea ya está enlazada o ignorada.'; end if;
  select * into e from public.banco_estados_cuenta where id = l.estado_cuenta_id;
  if e.estado = 'APLICADO' then raise exception 'El estado de cuenta ya se aplicó.'; end if;
  select * into cb from public.cuentas_bancarias where id = e.cuenta_bancaria_id;
  if cb.cuenta_id is null then raise exception 'La cuenta bancaria % no tiene cuenta contable: defínela en Bancos · Cuentas bancarias.', cb.numero; end if;
  if not exists (select 1 from public.cuentas c join public.catalogos_cuentas k on k.id = c.catalogo_id where c.id = p_cuenta and k.localidad_id = e.localidad_id)
     or exists (select 1 from public.cuentas h where h.cuenta_mayor_id = p_cuenta) then
    raise exception 'Elige una cuenta contable de movimiento de la empresa.';
  end if;
  if p_cuenta = cb.cuenta_id then raise exception 'La contrapartida no puede ser la misma cuenta del banco.'; end if;
  if (select iso from public.monedas where id = cb.moneda_id) = 'GTQ' then v_tc := 1; end if;
  v_tipo := case when l.debito > 0 then 'NOTA_DEBITO' else 'NOTA_CREDITO' end;
  v_valor := greatest(l.debito, l.credito); v_ml := round(v_valor * v_tc, 2);
  insert into public.movimientos_bancarios (organizacion_id, localidad_id, cuenta_bancaria_id, tipo, folio, numero_documento, fecha, moneda_id, tipo_cambio, valor, descripcion, tipo_tercero, tipo_operacion)
  values (e.organizacion_id, e.localidad_id, cb.id, v_tipo, 0, nullif(trim(l.documento), ''), l.fecha, cb.moneda_id, v_tc, v_valor,
          upper(coalesce(nullif(trim(p_descripcion), ''), l.descripcion, case when v_tipo = 'NOTA_DEBITO' then 'CARGO BANCARIO' else 'ABONO BANCARIO' end)), 'OTRO', 'ESTADO DE CUENTA')
  returning id, folio into v_id, v_folio;
  insert into public.movimiento_lineas (movimiento_id, linea, cuenta_id, debe, haber) values
    (v_id, 1, case when v_tipo = 'NOTA_DEBITO' then p_cuenta else cb.cuenta_id end, v_ml, 0),
    (v_id, 2, case when v_tipo = 'NOTA_DEBITO' then cb.cuenta_id else p_cuenta end, 0, v_ml);
  update public.banco_ec_lineas set movimiento_id = v_id, estado = 'ENLAZADA', automatica = false where id = l.id;
  begin
    v_partida := public.procesar_movimiento_bancario(v_id, 'PARTIDA') ->> 'partida';
  exception when others then
    v_aviso := 'La nota quedó sin partida: ' || sqlerrm;
  end;
  return jsonb_build_object('id', v_id, 'folio', v_folio, 'tipo', v_tipo, 'partida', v_partida, 'aviso', v_aviso);
end;
$$;

-- Aplica el estado de cuenta: concilia los movimientos enlazados y deja el saldo final en la conciliación del mes.
create or replace function public.banco_ec_aplicar(p_estado bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e public.banco_estados_cuenta; cb public.cuentas_bancarias; c public.conciliaciones; v_n integer; v_tc numeric := 1; v_fin date;
  v_quien text := coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede aplicar estados de cuenta.'; end if;
  select * into e from public.banco_estados_cuenta where id = p_estado for update;
  if e.id is null then raise exception 'El estado de cuenta no existe.'; end if;
  if e.estado = 'APLICADO' then raise exception 'El estado de cuenta ya se aplicó.'; end if;
  select * into cb from public.cuentas_bancarias where id = e.cuenta_bancaria_id;
  select * into c from public.conciliaciones where cuenta_bancaria_id = e.cuenta_bancaria_id and anio = e.anio and mes = e.mes;
  if c.estado = 'CERRADA' then raise exception 'La conciliación de %/% ya está cerrada: reversa su cierre para aplicar el estado de cuenta.', e.mes, e.anio; end if;
  v_fin := (make_date(e.anio, e.mes, 1) + interval '1 month - 1 day')::date;
  if (select iso from public.monedas where id = cb.moneda_id) <> 'GTQ' then
    v_tc := coalesce((select t.valor_venta from public.tipos_cambio t where t.moneda_id = cb.moneda_id and t.fecha <= v_fin order by t.fecha desc limit 1), 1);
  end if;
  perform set_config('fin.banco', 'si', true);
  update public.movimientos_bancarios m set conciliado = true, fecha_conciliado = least(l.fecha, v_fin)
  from public.banco_ec_lineas l where l.estado_cuenta_id = e.id and l.estado = 'ENLAZADA' and l.movimiento_id = m.id and m.estado = 'ACTIVO';
  get diagnostics v_n = row_count;
  if c.id is null then
    insert into public.conciliaciones (organizacion_id, localidad_id, cuenta_bancaria_id, anio, mes, saldo_banco, saldo_banco_ml, observaciones)
    values (e.organizacion_id, e.localidad_id, e.cuenta_bancaria_id, e.anio, e.mes, e.saldo_final, round(e.saldo_final * v_tc, 2), 'Saldo del estado de cuenta cargado (' || coalesce(e.archivo, 'archivo') || ').');
  else
    update public.conciliaciones set saldo_banco = e.saldo_final, saldo_banco_ml = round(e.saldo_final * v_tc, 2) where id = c.id;
  end if;
  perform set_config('fin.banco', '', true);
  perform set_config('fin.banco_ec', 'si', true);
  update public.banco_estados_cuenta set estado = 'APLICADO', aplicado_por = v_quien, aplicado_en = now() where id = e.id;
  perform set_config('fin.banco_ec', '', true);
  return jsonb_build_object('conciliados', v_n, 'saldo_banco', e.saldo_final);
end;
$$;

create or replace function public.banco_ec_reversar(p_estado bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e public.banco_estados_cuenta; v_n integer;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede revertir estados de cuenta.'; end if;
  select * into e from public.banco_estados_cuenta where id = p_estado for update;
  if e.id is null then raise exception 'El estado de cuenta no existe.'; end if;
  if e.estado <> 'APLICADO' then raise exception 'El estado de cuenta no se ha aplicado.'; end if;
  if exists (select 1 from public.conciliaciones where cuenta_bancaria_id = e.cuenta_bancaria_id and anio = e.anio and mes = e.mes and estado = 'CERRADA') then
    raise exception 'La conciliación de %/% está cerrada: reversa su cierre primero.', e.mes, e.anio;
  end if;
  perform set_config('fin.banco', 'si', true);
  update public.movimientos_bancarios m set conciliado = false, fecha_conciliado = null
  from public.banco_ec_lineas l where l.estado_cuenta_id = e.id and l.estado = 'ENLAZADA' and l.movimiento_id = m.id;
  get diagnostics v_n = row_count;
  perform set_config('fin.banco', '', true);
  perform set_config('fin.banco_ec', 'si', true);
  update public.banco_estados_cuenta set estado = 'CARGADO', aplicado_por = null, aplicado_en = null where id = e.id;
  perform set_config('fin.banco_ec', '', true);
  return jsonb_build_object('desconciliados', v_n);
end;
$$;

-- ============ Cierre mensual ============
create table if not exists public.bancos_cierres (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  anio integer not null, mes integer not null check (mes between 1 and 12),
  estado text not null default 'CERRADO' check (estado in ('CERRADO', 'ABIERTO')),
  saldos jsonb not null default '[]'::jsonb,
  cerrado_por text, cerrado_en timestamptz, reabierto_por text, reabierto_en timestamptz, motivo_reapertura text,
  creado_por uuid, creado_por_nombre text, creado_en timestamptz, modificado_por uuid, modificado_por_nombre text, modificado_en timestamptz,
  unique (localidad_id, anio, mes)
);
comment on table public.bancos_cierres is 'Cierre mensual de bancos por empresa: saldos de cada cuenta al cierre y bloqueo de los documentos del mes (script 460).';
drop trigger if exists bancos_cierres_auditar on public.bancos_cierres;
create trigger bancos_cierres_auditar before insert or update on public.bancos_cierres for each row execute function public.auditar();

create or replace function public.banco_mes_cerrado(p_loc bigint, p_fecha date) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_fecha is not null and exists (select 1 from public.bancos_cierres c where c.localidad_id = p_loc and c.estado = 'CERRADO'
                                          and c.anio = extract(year from p_fecha)::integer and c.mes = extract(month from p_fecha)::integer);
$$;

-- Revisión del mes: cada cuenta bancaria activa (o con movimientos en el mes) con sus saldos y su conciliación.
create or replace function public.bancos_cierre_revision(p_loc bigint, p_anio integer, p_mes integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_fin date := (make_date(p_anio, p_mes, 1) + interval '1 month - 1 day')::date; v_ini date := make_date(p_anio, p_mes, 1); r jsonb;
begin
  if not public.usuario_activo() then raise exception 'Sin acceso.'; end if;
  select coalesce(jsonb_agg(x order by x->>'banco', x->>'numero'), '[]'::jsonb) into r from (
    select jsonb_build_object(
      'cuenta_bancaria_id', cb.id, 'numero', cb.numero, 'nombre', cb.nombre, 'banco', coalesce(b.siglas, b.nombre), 'moneda', mo.iso,
      'saldo_libros', public.saldo_cuenta_bancaria(cb.id, v_fin),
      'saldo_contable', case when cb.cuenta_id is null then null else public.saldo_contable_cuenta_bancaria(cb.id, p_anio, p_mes) end,
      'conciliacion', c.estado, 'saldo_banco', c.saldo_banco, 'conciliacion_id', c.id,
      'movimientos', (select count(*) from public.movimientos_bancarios m where m.cuenta_bancaria_id = cb.id and m.estado = 'ACTIVO' and m.fecha between v_ini and v_fin),
      'sin_partida', (select count(*) from public.movimientos_bancarios m where m.cuenta_bancaria_id = cb.id and m.estado = 'ACTIVO' and m.fecha between v_ini and v_fin and m.partida_id is null),
      'estado_cuenta', (select e.estado from public.banco_estados_cuenta e where e.cuenta_bancaria_id = cb.id and e.anio = p_anio and e.mes = p_mes)) as x
    from public.cuentas_bancarias cb
    left join public.bancos b on b.id = cb.banco_id
    left join public.monedas mo on mo.id = cb.moneda_id
    left join public.conciliaciones c on c.cuenta_bancaria_id = cb.id and c.anio = p_anio and c.mes = p_mes
    where cb.localidad_id = p_loc and (cb.activo or exists (select 1 from public.movimientos_bancarios m where m.cuenta_bancaria_id = cb.id and m.fecha between v_ini and v_fin))
  ) t;
  return jsonb_build_object('cuentas', r, 'cierre', (select to_jsonb(c) from public.bancos_cierres c where c.localidad_id = p_loc and c.anio = p_anio and c.mes = p_mes));
end;
$$;

create or replace function public.bancos_cerrar_mes(p_loc bigint, p_anio integer, p_mes integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_quien text := coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA');
  v_rev jsonb; v_falta text;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede cerrar el mes de bancos.'; end if;
  if p_mes not between 1 and 12 then raise exception 'Mes no válido.'; end if;
  if exists (select 1 from public.bancos_cierres where localidad_id = p_loc and anio = p_anio and mes = p_mes and estado = 'CERRADO') then
    raise exception 'El mes %/% ya está cerrado.', p_mes, p_anio;
  end if;
  v_rev := public.bancos_cierre_revision(p_loc, p_anio, p_mes) -> 'cuentas';
  select string_agg(x->>'banco' || ' ' || (x->>'numero'), ', ') into v_falta from jsonb_array_elements(v_rev) x where coalesce(x->>'conciliacion', '') <> 'CERRADA';
  if v_falta is not null then raise exception 'Primero cierra la conciliación de %/% de: %.', p_mes, p_anio, v_falta; end if;
  insert into public.bancos_cierres (organizacion_id, localidad_id, anio, mes, estado, saldos, cerrado_por, cerrado_en)
  values ((select organizacion_id from public.localidades where id = p_loc), p_loc, p_anio, p_mes, 'CERRADO', v_rev, v_quien, now())
  on conflict (localidad_id, anio, mes) do update set estado = 'CERRADO', saldos = excluded.saldos, cerrado_por = v_quien, cerrado_en = now();
  return jsonb_build_object('cuentas', jsonb_array_length(v_rev));
end;
$$;

create or replace function public.bancos_reabrir_mes(p_loc bigint, p_anio integer, p_mes integer, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_quien text := coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA');
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede reabrir el mes de bancos.'; end if;
  if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo de la reapertura.'; end if;
  if not exists (select 1 from public.bancos_cierres where localidad_id = p_loc and anio = p_anio and mes = p_mes and estado = 'CERRADO') then
    raise exception 'El mes %/% no está cerrado.', p_mes, p_anio;
  end if;
  if exists (select 1 from public.bancos_cierres where localidad_id = p_loc and estado = 'CERRADO' and (anio * 12 + mes) > (p_anio * 12 + p_mes)) then
    raise exception 'Hay meses posteriores cerrados: reábrelos primero, del más reciente al más antiguo.';
  end if;
  update public.bancos_cierres set estado = 'ABIERTO', reabierto_por = v_quien, reabierto_en = now(), motivo_reapertura = trim(p_motivo)
  where localidad_id = p_loc and anio = p_anio and mes = p_mes;
  return jsonb_build_object('reabierto', true);
end;
$$;

-- Bloqueo de los documentos de un mes cerrado (conciliar, imprimir y generar la partida siguen permitidos).
create or replace function public.validar_cierre_bancos() returns trigger
language plpgsql security definer set search_path = '' as $$
declare m public.movimientos_bancarios;
begin
  if tg_table_name = 'movimientos_bancarios' then
    if tg_op = 'INSERT' then
      if public.banco_mes_cerrado(new.localidad_id, new.fecha) then raise exception 'El mes %/% de bancos está cerrado: no se registran documentos con esa fecha.', extract(month from new.fecha), extract(year from new.fecha); end if;
      return new;
    elsif tg_op = 'DELETE' then
      if public.banco_mes_cerrado(old.localidad_id, old.fecha) then raise exception 'El mes %/% de bancos está cerrado: el documento % no se elimina.', extract(month from old.fecha), extract(year from old.fecha), old.folio; end if;
      return old;
    end if;
    if (public.banco_mes_cerrado(old.localidad_id, old.fecha) or public.banco_mes_cerrado(new.localidad_id, new.fecha))
       and (new.fecha is distinct from old.fecha or new.valor is distinct from old.valor or new.moneda_id is distinct from old.moneda_id
            or new.tipo_cambio is distinct from old.tipo_cambio or new.cuenta_bancaria_id is distinct from old.cuenta_bancaria_id
            or new.estado is distinct from old.estado or new.numero_documento is distinct from old.numero_documento) then
      raise exception 'El mes %/% de bancos está cerrado: el documento % no cambia ni se anula.', extract(month from old.fecha), extract(year from old.fecha), old.folio;
    end if;
    return new;
  end if;
  -- movimiento_lineas: el detalle contable de un documento de un mes cerrado no cambia.
  select * into m from public.movimientos_bancarios where id = coalesce(new.movimiento_id, old.movimiento_id);
  if m.id is not null and public.banco_mes_cerrado(m.localidad_id, m.fecha) then
    raise exception 'El mes %/% de bancos está cerrado: el detalle contable del documento % no cambia.', extract(month from m.fecha), extract(year from m.fecha), m.folio;
  end if;
  return coalesce(new, old);
end;
$$;
drop trigger if exists movimientos_bancarios_cierre on public.movimientos_bancarios;
create trigger movimientos_bancarios_cierre before insert or update or delete on public.movimientos_bancarios for each row execute function public.validar_cierre_bancos();
drop trigger if exists movimiento_lineas_cierre on public.movimiento_lineas;
create trigger movimiento_lineas_cierre before insert or update or delete on public.movimiento_lineas for each row execute function public.validar_cierre_bancos();

-- Con el mes de bancos cerrado, sus conciliaciones no se reabren ni cambian.
create or replace function public.validar_cierre_conciliacion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.bancos_cierres c where c.localidad_id = old.localidad_id and c.anio = old.anio and c.mes = old.mes and c.estado = 'CERRADO') then
    raise exception 'El mes %/% de bancos está cerrado: su conciliación no cambia. Reabre el mes en Procesos · Cierre mensual.', old.mes, old.anio;
  end if;
  return coalesce(new, old);
end;
$$;
drop trigger if exists conciliaciones_cierre on public.conciliaciones;
create trigger conciliaciones_cierre before update or delete on public.conciliaciones for each row execute function public.validar_cierre_conciliacion();

-- ============ Seguridad ============
do $$
declare t text;
begin
  foreach t in array array['banco_estados_cuenta', 'banco_ec_lineas', 'bancos_cierres'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "%s: leer" on public.%I', t, t);
    execute format('create policy "%s: leer" on public.%I for select to authenticated using (public.usuario_activo())', t, t);
    if t <> 'bancos_cierres' then
      execute format('drop policy if exists "%s: crear" on public.%I', t, t);
      execute format('create policy "%s: crear" on public.%I for insert to authenticated with check (public.puede_editar_catalogos())', t, t);
      execute format('drop policy if exists "%s: modificar" on public.%I', t, t);
      execute format('create policy "%s: modificar" on public.%I for update to authenticated using (public.puede_editar_catalogos()) with check (public.puede_editar_catalogos())', t, t);
      execute format('drop policy if exists "%s: quitar" on public.%I', t, t);
      execute format('create policy "%s: quitar" on public.%I for delete to authenticated using (public.puede_editar_catalogos())', t, t);
      execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    else
      execute format('grant select on public.%I to authenticated', t);
    end if;
  end loop;
end;
$$;
do $$
declare f text;
begin
  foreach f in array array['public.banco_ec_cruzar(bigint)', 'public.banco_ec_registrar_nota(bigint, bigint, text, numeric)', 'public.banco_ec_aplicar(bigint)',
                           'public.banco_ec_reversar(bigint)', 'public.bancos_cierre_revision(bigint, integer, integer)', 'public.bancos_cerrar_mes(bigint, integer, integer)',
                           'public.bancos_reabrir_mes(bigint, integer, integer, text)', 'public.banco_mes_cerrado(bigint, date)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  foreach f in array array['public.preparar_banco_estado_cuenta()', 'public.validar_banco_ec()', 'public.validar_cierre_bancos()', 'public.validar_cierre_conciliacion()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end;
$$;

-- ============ Menú (opciones del sistema con los accesos de Conciliación bancaria) ============
do $$
declare v_mod bigint; v_ref bigint; v_orden integer; v_id bigint; o record;
begin
  select id into v_mod from public.modulos_sistema where siglas = 'CYB' and modulo_mayor_id is null order by codigo limit 1;
  if v_mod is null then raise notice 'No existe el módulo CYB: se omite el menú.'; return; end if;
  select id into v_ref from public.opciones_sistema where modulo_id = v_mod and clave = 'conciliacion-bancaria' order by id limit 1;
  select coalesce(max(orden), 0) into v_orden from public.opciones_sistema;
  for o in select * from (values
    (1, 'procesos', 'Procesos', 'carga-estado-cuenta', 'Carga Estado de Cuenta Bancario'),
    (2, 'procesos', 'Procesos', 'cierre-mensual-bancos', 'Cierre mensual')) as x(n, grupo, subgrupo, clave, nombre) loop
    select id into v_id from public.opciones_sistema where modulo_id = v_mod and clave = o.clave;
    if v_id is null then
      insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden) values (v_mod, o.grupo, o.subgrupo, o.clave, o.nombre, v_orden + o.n) returning id into v_id;
    else
      update public.opciones_sistema set grupo = o.grupo, subgrupo = o.subgrupo, nombre = o.nombre, activo = true where id = v_id;
    end if;
    if v_ref is not null and v_id <> v_ref then
      insert into public.rol_accesos (rol_id, opcion_id, ver, crear, modificar, anular, imprimir)
      select a.rol_id, v_id, a.ver, a.crear, a.modificar, a.anular, a.imprimir from public.rol_accesos a where a.opcion_id = v_ref on conflict do nothing;
    end if;
  end loop;
end;
$$;

notify pgrst, 'reload schema';
select 'Caja y Bancos · carga del estado de cuenta y cierre mensual instalados' as resultado;
