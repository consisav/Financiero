-- =============================================================================
-- 718 · Canalización Clientes enlazada con el Financiero
--   Clientes del catálogo ↔ compañías y contactos (se mantienen al día solos),
--   ficha con facturas, saldos, recibos, notas, cotizaciones, ventas, envíos,
--   pedidos, proyectos y productos; las cotizaciones mueven la negociación y la
--   factura de la venta se liga sola; el cobro se da por pagado cuando la factura
--   queda sin saldo; indicadores de lo facturado.
--   Los enlaces automáticos nunca detienen una operación del Financiero.
-- Se puede repetir: no borra datos. Requiere el 717.
-- =============================================================================

-- ===== Parte 1 · Relaciones =====
-- Si un cliente se elimina del Financiero, la compañía se conserva sin enlace.
do $$ declare t text; begin
  foreach t in array array['can_companias', 'can_contactos', 'can_tratos'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_cliente_id_fkey');
    execute format('alter table public.%I add constraint %I foreign key (cliente_id) references public.clientes(id) on delete set null', t, t || '_cliente_id_fkey');
  end loop;
end $$;
alter table public.can_cobros add column if not exists factura_id bigint references public.facturas_venta(id) on delete set null;
alter table public.can_tratos add column if not exists proyecto_id bigint references public.proyectos(id) on delete set null;
create index if not exists can_cobros_factura_id on public.can_cobros (factura_id) where factura_id is not null;
create index if not exists can_tratos_proyecto_id on public.can_tratos (proyecto_id) where proyecto_id is not null;

create or replace function public.can_enlace_preparar() returns trigger
language plpgsql security definer set search_path to '' as $$
declare n jsonb := to_jsonb(new);
begin
  if (n ->> 'factura_id') is not null and not exists (select 1 from public.facturas_venta x where x.id = (n ->> 'factura_id')::bigint and x.localidad_id = new.localidad_id) then raise exception 'La factura no es de esta empresa.'; end if;
  if (n ->> 'proyecto_id') is not null and not exists (select 1 from public.proyectos x where x.id = (n ->> 'proyecto_id')::bigint and x.localidad_id = new.localidad_id) then raise exception 'El proyecto no es de esta empresa.'; end if;
  return new;
end $$;
revoke all on function public.can_enlace_preparar() from public, anon, authenticated;
drop trigger if exists a_preparar_enlace on public.can_cobros;
create trigger a_preparar_enlace before insert or update on public.can_cobros for each row execute function public.can_enlace_preparar();
drop trigger if exists a_preparar_enlace on public.can_tratos;
create trigger a_preparar_enlace before insert or update on public.can_tratos for each row execute function public.can_enlace_preparar();

-- ===== Parte 2 · Clientes del catálogo ↔ compañías y contactos =====
create or replace function public.can_nit(p text) returns text language sql immutable set search_path to '' as $$
  select case when d in ('', 'CF', 'CFINAL', 'CONSUMIDORFINAL', 'CONSUMIDORFINA', '0') then null else d end from (select upper(regexp_replace(coalesce(p, ''), '[^0-9A-Za-z]', '', 'g')) d) x;
$$;
-- Un cliente tiene una sola compañía activa: si aparecen dos, sus registros pasan a la primera.
create or replace function public.can_cliente_sincronizar(p_cliente bigint) returns bigint
language plpgsql security definer set search_path to '' as $$
declare k public.clientes; m public.can_companias; v_nit text; v_con text; c public.can_contactos;
begin
  select * into k from public.clientes where id = p_cliente; if k.id is null then return null; end if;
  v_nit := public.can_nit(k.documento);
  select * into m from public.can_companias where cliente_id = k.id order by activo desc, id limit 1;
  if m.id is null and v_nit is not null then select * into m from public.can_companias where localidad_id = k.localidad_id and cliente_id is null and activo and public.can_nit(nit) = v_nit order by id limit 1; end if;
  if m.id is null then
    insert into public.can_companias (localidad_id, nombre, nit, telefono, correo, direccion, cliente_id, activo)
    values (k.localidad_id, coalesce(nullif(btrim(k.nombre), ''), 'Cliente ' || k.codigo), case when v_nit is null then null else k.documento end, nullif(btrim(k.telefono), ''), nullif(btrim(k.correo), ''), nullif(btrim(k.direccion), ''), k.id, k.estado = 'ACTIVO') returning * into m;
  else
    update public.can_companias x set nombre = coalesce(nullif(btrim(k.nombre), ''), x.nombre), nit = case when v_nit is null then x.nit else k.documento end, telefono = coalesce(nullif(btrim(k.telefono), ''), x.telefono),
      correo = coalesce(nullif(btrim(k.correo), ''), x.correo), direccion = coalesce(nullif(btrim(k.direccion), ''), x.direccion), cliente_id = k.id, activo = (k.estado = 'ACTIVO')
     where x.id = m.id and (x.nombre, x.nit, x.telefono, x.correo, x.direccion, x.cliente_id, x.activo) is distinct from
      (coalesce(nullif(btrim(k.nombre), ''), x.nombre), case when v_nit is null then x.nit else k.documento end, coalesce(nullif(btrim(k.telefono), ''), x.telefono), coalesce(nullif(btrim(k.correo), ''), x.correo), coalesce(nullif(btrim(k.direccion), ''), x.direccion), k.id, k.estado = 'ACTIVO');
    if exists (select 1 from public.can_companias where cliente_id = k.id and id <> m.id) then
      update public.can_contactos set compania_id = m.id where compania_id in (select id from public.can_companias where cliente_id = k.id and id <> m.id);
      update public.can_tratos set compania_id = m.id where compania_id in (select id from public.can_companias where cliente_id = k.id and id <> m.id);
      update public.can_companias set cliente_id = null, activo = false where cliente_id = k.id and id <> m.id;
    end if;
  end if;
  update public.can_tratos set cliente_id = k.id where compania_id = m.id and cliente_id is null;
  update public.can_tratos set compania_id = m.id where cliente_id = k.id and compania_id is null;
  -- Contacto: solo si el cliente tiene con quién o cómo comunicarse.
  v_con := nullif(btrim(k.contacto), ''); if v_con !~ '[[:alpha:]]{3}' then v_con := null; end if;
  if v_con is not null or nullif(btrim(k.telefono), '') is not null or nullif(btrim(k.correo), '') is not null then
    v_con := coalesce(v_con, nullif(btrim(k.nombre), ''), m.nombre);
    select * into c from public.can_contactos where localidad_id = k.localidad_id and (cliente_id = k.id or (compania_id = m.id and upper(btrim(nombre)) = upper(v_con))) order by (cliente_id is not null) desc, id limit 1;
    if c.id is null then
      insert into public.can_contactos (localidad_id, compania_id, nombre, telefono, correo, origen, cliente_id, activo) values (k.localidad_id, m.id, v_con, nullif(btrim(k.telefono), ''), nullif(btrim(k.correo), ''), 'CLIENTE ACTUAL', k.id, k.estado = 'ACTIVO');
    else
      update public.can_contactos x set compania_id = coalesce(x.compania_id, m.id), cliente_id = k.id, telefono = coalesce(x.telefono, nullif(btrim(k.telefono), '')), correo = coalesce(x.correo, nullif(btrim(k.correo), ''))
       where x.id = c.id and (x.compania_id is null or x.cliente_id is distinct from k.id or (x.telefono is null and nullif(btrim(k.telefono), '') is not null) or (x.correo is null and nullif(btrim(k.correo), '') is not null));
    end if;
  end if;
  return m.id;
end $$;
revoke all on function public.can_cliente_sincronizar(bigint) from public, anon, authenticated;

create or replace function public.can_cliente_seguir() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  begin perform public.can_cliente_sincronizar(new.id); exception when others then raise warning 'Canalización: cliente % sin enlazar: %', new.id, sqlerrm; end;
  return null;
end $$;
revoke all on function public.can_cliente_seguir() from public, anon, authenticated;
-- Al final de la transacción: así, lo que crea la propia canalización ya está ligado cuando se revisa.
drop trigger if exists zz_canalizacion on public.clientes;
create constraint trigger zz_canalizacion after insert or update of nombre, documento, contacto, telefono, correo, direccion, estado on public.clientes deferrable initially deferred for each row execute function public.can_cliente_seguir();
create or replace function public.can_compania_seguir() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if exists (select 1 from public.can_companias where cliente_id = new.cliente_id and id <> new.id) then
    begin perform public.can_cliente_sincronizar(new.cliente_id); exception when others then raise warning 'Canalización: %', sqlerrm; end;
  end if;
  return null;
end $$;
revoke all on function public.can_compania_seguir() from public, anon, authenticated;
drop trigger if exists zz_unir_cliente on public.can_companias;
create constraint trigger zz_unir_cliente after insert or update of cliente_id on public.can_companias deferrable initially deferred for each row when (new.cliente_id is not null) execute function public.can_compania_seguir();

-- Etapas y piezas de arranque de una empresa (las mismas del 717), para prepararla desde un script.
create or replace function public.can_arrancar(p_loc bigint) returns boolean
language plpgsql security definer set search_path to '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('can_iniciar'), p_loc::integer);
  if exists (select 1 from public.can_etapas where localidad_id = p_loc) then return false; end if;
  insert into public.can_etapas (localidad_id, tipo, nombre, color, orden, probabilidad, cierre) values
    (p_loc, 'PROSPECTO', 'Nuevo', 'cian', 1, 5, 'ABIERTA'), (p_loc, 'PROSPECTO', 'Contactado', 'azul', 2, 10, 'ABIERTA'), (p_loc, 'PROSPECTO', 'Calificado', 'violeta', 3, 20, 'ABIERTA'),
    (p_loc, 'PROSPECTO', 'Convertido', 'verde', 8, 100, 'GANADA'), (p_loc, 'PROSPECTO', 'Descartado', 'pizarra', 9, 0, 'PERDIDA'),
    (p_loc, 'NEGOCIO', 'Necesidad identificada', 'cian', 1, 20, 'ABIERTA'), (p_loc, 'NEGOCIO', 'Cotización enviada', 'azul', 2, 45, 'ABIERTA'), (p_loc, 'NEGOCIO', 'Negociación', 'violeta', 3, 70, 'ABIERTA'), (p_loc, 'NEGOCIO', 'Cierre en trámite', 'ambar', 4, 90, 'ABIERTA'),
    (p_loc, 'NEGOCIO', 'Ganada', 'verde', 8, 100, 'GANADA'), (p_loc, 'NEGOCIO', 'Perdida', 'pizarra', 9, 0, 'PERDIDA');
  insert into public.can_secuencias (localidad_id, nombre, descripcion, pasos) values (p_loc, 'Primer seguimiento', 'Contacto inicial de un prospecto nuevo en una semana.',
    '[{"dias":0,"tipo":"LLAMADA","asunto":"Llamar para presentarse"},{"dias":2,"tipo":"WHATSAPP","asunto":"Enviar información solicitada"},{"dias":7,"tipo":"LLAMADA","asunto":"Confirmar interés y acordar reunión"}]');
  insert into public.can_plantillas (localidad_id, nombre, canal, asunto, texto) values
    (p_loc, 'Saludo inicial', 'WHATSAPP', null, 'Hola {nombre}, le saluda {usuario} de {empresa}. Gracias por su interés. ¿En qué horario le puedo llamar?'),
    (p_loc, 'Seguimiento de cotización', 'CORREO', 'Seguimiento a su cotización', E'Estimado(a) {nombre}:\n\nQuedo a la orden para resolver sus dudas sobre la cotización que le enviamos.\n\n{usuario}\n{empresa}');
  return true;
end $$;
revoke all on function public.can_arrancar(bigint) from public, anon, authenticated;
do $$ declare r record; begin
  for r in select distinct localidad_id l from public.clientes loop perform public.can_arrancar(r.l); end loop;
  for r in select id from public.clientes order by id loop perform public.can_cliente_sincronizar(r.id); end loop;
end $$;

-- ===== Parte 3 · Cotizaciones, ventas y facturas que mueven la negociación =====
-- La negociación solo avanza: nunca regresa de etapa ni reabre una cerrada.
create or replace function public.can_trato_avanzar(p_trato bigint, p_estado text, p_motivo text) returns void
language plpgsql security definer set search_path to '' as $$
declare t public.can_tratos; a integer; e public.can_etapas;
begin
  select * into t from public.can_tratos where id = p_trato; if t.id is null or t.estado <> 'ABIERTO' then return; end if;
  select orden into a from public.can_etapas where id = t.etapa_id;
  if p_estado = 'CONVERTIDA' then select * into e from public.can_etapas where localidad_id = t.localidad_id and tipo = t.tipo and activo and cierre = 'GANADA' order by orden limit 1;
  elsif p_estado = 'RECHAZADA' then
    if exists (select 1 from public.can_documentos d join public.cotizaciones_venta q on q.id = d.cotizacion_id where d.trato_id = t.id and q.estado not in ('RECHAZADA', 'ANULADA')) then return; end if;
    select * into e from public.can_etapas where localidad_id = t.localidad_id and tipo = t.tipo and activo and cierre = 'PERDIDA' order by orden limit 1;
  elsif p_estado = 'ACEPTADA' then select * into e from public.can_etapas where localidad_id = t.localidad_id and tipo = t.tipo and activo and cierre = 'ABIERTA' and orden > a order by orden desc limit 1;
  elsif p_estado = 'ENVIADA' then select * into e from public.can_etapas where localidad_id = t.localidad_id and tipo = t.tipo and activo and cierre = 'ABIERTA' and nombre ilike 'cotiza%' and orden > a order by orden limit 1; end if;
  if e.id is not null then update public.can_tratos set etapa_id = e.id, motivo_perdida = case when e.cierre = 'PERDIDA' then coalesce(nullif(btrim(p_motivo), ''), 'Cotización rechazada') end where id = t.id; end if;
end $$;
revoke all on function public.can_trato_avanzar(bigint, text, text) from public, anon, authenticated;

create or replace function public.can_cotizacion_seguir() returns trigger
language plpgsql security definer set search_path to '' as $$
declare q public.cotizaciones_venta; v bigint; m bigint;
begin
  begin
    select * into q from public.cotizaciones_venta where id = new.id; if q.id is null then return null; end if;
    select trato_id into v from public.can_documentos where cotizacion_id = q.id;
    if v is null then
      if q.estado in ('ANULADA', 'RECHAZADA') or not exists (select 1 from public.can_etapas where localidad_id = q.localidad_id and tipo = 'NEGOCIO') then return null; end if;
      if q.cliente_id is not null then m := public.can_cliente_sincronizar(q.cliente_id); end if;
      insert into public.can_tratos (localidad_id, tipo, titulo, compania_id, contacto_id, cliente_id, valor, origen, responsable_id, cierre_previsto, notas)
      values (q.localidad_id, 'NEGOCIO', left('Cotización ' || q.numero || ' · ' || q.nombre, 160), m, (select id from public.can_contactos where compania_id = m and activo order by (cliente_id is not null) desc, id limit 1), q.cliente_id, greatest(coalesce(q.total, 0), 0),
        case when q.cliente_id is not null then 'CLIENTE ACTUAL' else 'OTRO' end, coalesce((select p.id from public.vendedores x join public.perfiles p on p.id = x.perfil_id where x.id = q.vendedor_id), auth.uid()), q.vence, 'Creada desde la cotización del Financiero.') returning id into v;
      insert into public.can_documentos (localidad_id, trato_id, cotizacion_id) values (q.localidad_id, v, q.id) on conflict (cotizacion_id) do nothing;
    end if;
    update public.can_tratos set valor = q.total where id = v and estado = 'ABIERTO' and q.estado not in ('ANULADA', 'RECHAZADA') and valor is distinct from q.total and q.total >= 0;
    perform public.can_trato_avanzar(v, q.estado, q.motivo);
  exception when others then raise warning 'Canalización: cotización % sin enlazar: %', new.id, sqlerrm; end;
  return null;
end $$;
revoke all on function public.can_cotizacion_seguir() from public, anon, authenticated;
drop trigger if exists zz_canalizacion on public.cotizaciones_venta;
create constraint trigger zz_canalizacion after insert or update of estado, total on public.cotizaciones_venta deferrable initially deferred for each row execute function public.can_cotizacion_seguir();

create or replace function public.can_venta_seguir() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  begin
    insert into public.can_documentos (localidad_id, trato_id, factura_id)
      select d.localidad_id, d.trato_id, new.factura_id from public.cotizaciones_venta q join public.can_documentos d on d.cotizacion_id = q.id where q.venta_id = new.id limit 1 on conflict (factura_id) do nothing;
  exception when others then raise warning 'Canalización: venta % sin enlazar: %', new.id, sqlerrm; end;
  return null;
end $$;
revoke all on function public.can_venta_seguir() from public, anon, authenticated;
drop trigger if exists zz_canalizacion on public.ventas_inteligentes;
create constraint trigger zz_canalizacion after insert or update of factura_id on public.ventas_inteligentes deferrable initially deferred for each row when (new.factura_id is not null) execute function public.can_venta_seguir();

create or replace function public.can_factura_seguir() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  begin update public.can_cobros set estado = 'PAGADO', medio = coalesce(medio, 'Financiero'), referencia = coalesce(referencia, 'Factura ' || coalesce(new.numero_dte, new.numero::text) || ' sin saldo') where factura_id = new.id and estado in ('PENDIENTE', 'ENVIADO');
  exception when others then raise warning 'Canalización: cobro de la factura %: %', new.id, sqlerrm; end;
  return null;
end $$;
revoke all on function public.can_factura_seguir() from public, anon, authenticated;
drop trigger if exists zz_canalizacion on public.facturas_venta;
create trigger zz_canalizacion after update on public.facturas_venta for each row when (new.saldo <= 0 and old.saldo > 0 and new.estado <> 'ANULADA') execute function public.can_factura_seguir();

-- ===== Parte 4 · Lo que muestra Canalización Clientes =====
-- Facturas de cada compañía: por el cliente del catálogo o, si la factura no lo trae, por el NIT.
create or replace function public.can_clientes_resumen(p_loc bigint) returns jsonb
language sql stable security definer set search_path to '' as $$
  with ok as (select id from public.localidades where id = p_loc and organizacion_id = any (public.can_orgs(false))), h as (select (now() at time zone 'America/Guatemala')::date d),
  k as materialized (select c.id, c.cliente_id, public.can_nit(c.nit) nit from public.can_companias c join ok on ok.id = c.localidad_id where c.activo),
  n as materialized (select nit, min(id) id from k where nit is not null group by nit),
  f as (select coalesce(a.id, b.id) id, x.total, x.saldo, x.fecha_emision, coalesce(x.fecha_cobro::date, x.fecha_emision::date + coalesce(x.dias_credito, 0)) vence
          from public.facturas_venta x join ok on ok.id = x.localidad_id left join k a on a.cliente_id = x.cliente_id left join n b on x.cliente_id is null and b.nit = public.can_nit(x.nit)
         where x.estado <> 'ANULADA' and coalesce(a.id, b.id) is not null)
  select coalesce(jsonb_object_agg(id, jsonb_build_array(n, total, saldo, vencido, ultima)), '{}') from (select id, count(*) n, sum(total) total, sum(saldo) saldo, coalesce(sum(saldo) filter (where saldo > 0 and vence < (select d from h)), 0) vencido, max(fecha_emision)::date ultima from f group by id) z;
$$;
revoke all on function public.can_clientes_resumen(bigint) from public, anon; grant execute on function public.can_clientes_resumen(bigint) to authenticated;

create or replace function public.can_compania_ver(p_id bigint) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare m public.can_companias; k public.clientes; v_nit text; ids bigint[]; r jsonb; v_hoy date := (now() at time zone 'America/Guatemala')::date;
begin
  select * into m from public.can_companias where id = p_id and organizacion_id = any (public.can_orgs(false)); if m.id is null then raise exception 'La compañía no existe o no tienes acceso.' using errcode = '42501'; end if;
  select * into k from public.clientes where id = m.cliente_id; v_nit := public.can_nit(m.nit);
  select coalesce(array_agg(id), '{}') into ids from (
    select id from public.facturas_venta where cliente_id = m.cliente_id and localidad_id = m.localidad_id
    union select id from public.facturas_venta where v_nit is not null and cliente_id is null and localidad_id = m.localidad_id and nit in (m.nit, v_nit, left(v_nit, -1) || '-' || right(v_nit, 1))) x;
  select jsonb_build_object(
    'cliente', case when k.id is not null then jsonb_build_object('id', k.id, 'codigo', k.codigo, 'documento', k.documento, 'estado', k.estado, 'forma_pago', k.forma_pago, 'dias_credito', k.dias_credito, 'monto_credito', k.monto_credito, 'vendedor', (select nombre from public.vendedores where id = k.vendedor_id)) end,
    'resumen', (select jsonb_build_object('n', count(*), 'total', coalesce(sum(total), 0), 'saldo', coalesce(sum(saldo), 0), 'vencido', coalesce(sum(saldo) filter (where saldo > 0 and coalesce(fecha_cobro::date, fecha_emision::date + coalesce(dias_credito, 0)) < v_hoy), 0), 'primera', min(fecha_emision)::date, 'ultima', max(fecha_emision)::date, 'anio', coalesce(sum(total) filter (where fecha_emision >= v_hoy - 365), 0)) from public.facturas_venta where id = any (ids) and estado <> 'ANULADA'),
    'facturas', (select coalesce(jsonb_agg(z), '[]') from (select id, numero, numero_dte, fecha_emision fecha, estado, total, saldo, coalesce(fecha_cobro::date, fecha_emision::date + coalesce(dias_credito, 0)) vence from public.facturas_venta where id = any (ids) order by (saldo > 0) desc, fecha_emision desc, id desc limit 60) z),
    'meses', (select coalesce(jsonb_agg(z order by z.mes), '[]') from (select to_char(fecha_emision, 'YYYY-MM') mes, sum(total) total from public.facturas_venta where id = any (ids) and estado <> 'ANULADA' and fecha_emision >= date_trunc('month', v_hoy::timestamp) - interval '11 months' group by 1) z),
    'productos', (select coalesce(jsonb_agg(z), '[]') from (select coalesce(l.descripcion, l.producto_codigo::text) nombre, sum(l.cantidad) cantidad, sum(l.total) total from public.factura_venta_lineas l join public.facturas_venta f on f.id = l.factura_id where l.factura_id = any (ids) and f.estado <> 'ANULADA' group by 1 order by 3 desc nulls last limit 12) z),
    'recibos', (select coalesce(jsonb_agg(z), '[]') from (select id, coalesce(serie || ' ', '') || coalesce(numero::text, recibo_fisico::text, '') numero, fecha, estado, forma, valor from public.recibos_venta where cliente_id = m.cliente_id and localidad_id = m.localidad_id order by fecha desc nulls last, id desc limit 40) z),
    'notas', (select coalesce(jsonb_agg(z), '[]') from (select id, coalesce(numero_dte, numero::text) numero, tipo, fecha_emision fecha, estado, valor from public.notas_venta where cliente_id = m.cliente_id and localidad_id = m.localidad_id order by fecha_emision desc nulls last limit 30) z),
    'cotizaciones', (select coalesce(jsonb_agg(z), '[]') from (select q.id, q.numero, q.fecha, q.estado, q.total valor, d.trato_id from public.cotizaciones_venta q left join public.can_documentos d on d.cotizacion_id = q.id where q.localidad_id = m.localidad_id and (q.cliente_id = m.cliente_id or d.trato_id in (select id from public.can_tratos where compania_id = m.id)) order by q.id desc limit 30) z),
    'ventas', (select coalesce(jsonb_agg(z), '[]') from (select id, numero, fecha, estado, total valor from public.ventas_inteligentes where cliente_id = m.cliente_id and localidad_id = m.localidad_id order by id desc limit 20) z),
    'envios', (select coalesce(jsonb_agg(z), '[]') from (select id, numero, fecha, estado, total valor from public.envios_venta where cliente_id = m.cliente_id and localidad_id = m.localidad_id order by id desc limit 20) z),
    'pedidos', (select coalesce(jsonb_agg(z), '[]') from (select id, numero, fecha, estado, documento from public.dr_pedidos where cliente_id = m.cliente_id and localidad_id = m.localidad_id order by id desc limit 20) z),
    'proyectos', case when public.gestion_ve(m.organizacion_id, array['contabilidad']) then (select coalesce(jsonb_agg(z), '[]') from (select p.id, p.codigo, p.nombre, p.inicio fecha, p.estado, p.contrato valor from public.proyectos p where p.localidad_id = m.localidad_id and (upper(btrim(p.cliente)) = upper(btrim(m.nombre)) or p.id in (select proyecto_id from public.can_tratos where compania_id = m.id)) order by p.id desc limit 20) z) else '[]' end
  ) into r;
  return r;
end $$;
revoke all on function public.can_compania_ver(bigint) from public, anon; grant execute on function public.can_compania_ver(bigint) to authenticated;

-- Compradores que facturan en la empresa y todavía no son compañía (empresas sin catálogo de clientes o facturas con NIT nuevo).
create or replace function public.can_facturados(p_loc bigint, p_buscar text default null) returns jsonb
language sql stable security definer set search_path to '' as $$
  with k as (select public.can_nit(nit) nit from public.can_companias where localidad_id = p_loc and nit is not null),
  f as (select public.can_nit(x.nit) d, max(x.nit) nit, (array_agg(x.nombre order by x.fecha_emision desc))[1] nombre, count(*) n, sum(x.total) total, sum(x.saldo) saldo, max(x.fecha_emision)::date ultima, max(nullif(btrim(x.telefono), '')) telefono, max(nullif(btrim(x.correo), '')) correo, max(nullif(btrim(x.direccion), '')) direccion
          from public.facturas_venta x join public.localidades l on l.id = x.localidad_id where x.localidad_id = p_loc and l.organizacion_id = any (public.can_orgs(false)) and x.cliente_id is null and x.estado <> 'ANULADA'
           and (coalesce(btrim(p_buscar), '') = '' or x.nombre ilike '%' || btrim(p_buscar) || '%' or x.nit ilike btrim(p_buscar) || '%') group by 1)
  select coalesce(jsonb_agg(z), '[]') from (select nit, nombre, n, total, saldo, ultima, telefono, correo, direccion from f where d is not null and nombre is not null and not exists (select 1 from k where k.nit = f.d) order by total desc limit 200) z;
$$;
revoke all on function public.can_facturados(bigint, text) from public, anon; grant execute on function public.can_facturados(bigint, text) to authenticated;

-- Indicadores de lo facturado para los informes.
create or replace function public.can_informe(p_loc bigint, p_desde date, p_hasta date) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare r jsonb; v_hoy date := (now() at time zone 'America/Guatemala')::date;
begin
  if not exists (select 1 from public.localidades where id = p_loc and organizacion_id = any (public.can_orgs(false))) then raise exception 'No tienes acceso a esta empresa.' using errcode = '42501'; end if;
  with f as materialized (select id, cliente_id, nit, nombre, total, vendedor_id, fecha_emision from public.facturas_venta where localidad_id = p_loc and estado <> 'ANULADA' and fecha_emision >= p_desde and fecha_emision < p_hasta + 1)
  select jsonb_build_object(
    'total', (select coalesce(sum(total), 0) from f), 'n', (select count(*) from f), 'compradores', (select count(distinct coalesce(cliente_id::text, public.can_nit(nit), nombre)) from f),
    'saldo', (select coalesce(sum(saldo), 0) from public.facturas_venta where localidad_id = p_loc and estado <> 'ANULADA' and saldo > 0),
    'vencido', (select coalesce(sum(saldo), 0) from public.facturas_venta where localidad_id = p_loc and estado <> 'ANULADA' and saldo > 0 and coalesce(fecha_cobro::date, fecha_emision::date + coalesce(dias_credito, 0)) < v_hoy),
    'meses', (select coalesce(jsonb_agg(z order by z.mes), '[]') from (select to_char(fecha_emision, 'YYYY-MM') mes, sum(total) total, count(*) n from f group by 1) z),
    'clientes', (select coalesce(jsonb_agg(z), '[]') from (select (array_agg(nombre order by fecha_emision desc))[1] nombre, sum(total) total, count(*) n from f group by coalesce(cliente_id::text, public.can_nit(nit), nombre) order by 2 desc nulls last limit 10) z),
    'vendedores', (select coalesce(jsonb_agg(z), '[]') from (select coalesce(v.nombre, 'Sin vendedor') nombre, sum(f.total) total, count(*) n from f left join public.vendedores v on v.id = f.vendedor_id group by 1 order by 2 desc nulls last limit 10) z),
    'productos', (select coalesce(jsonb_agg(z), '[]') from (select coalesce(l.descripcion, l.producto_codigo::text) nombre, sum(l.total) total, sum(l.cantidad) n from public.factura_venta_lineas l join f on f.id = l.factura_id group by 1 order by 2 desc nulls last limit 10) z),
    'dormidos', (select coalesce(jsonb_agg(z), '[]') from (select c.id, c.nombre, x.ultima, x.total from public.can_companias c join (select cliente_id, max(fecha_emision)::date ultima, sum(total) total from public.facturas_venta where localidad_id = p_loc and estado <> 'ANULADA' and cliente_id is not null group by 1) x on x.cliente_id = c.cliente_id and x.ultima < v_hoy - 90 where c.localidad_id = p_loc and c.activo order by x.total desc nulls last limit 15) z)
  ) into r;
  return r;
end $$;
revoke all on function public.can_informe(bigint, date, date) from public, anon; grant execute on function public.can_informe(bigint, date, date) to authenticated;

notify pgrst, 'reload schema';
select 'Script 718 aplicado: Canalización Clientes enlazada con el Financiero' as resultado;
