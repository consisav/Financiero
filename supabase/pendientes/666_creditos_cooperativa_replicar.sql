-- Script 666 · Créditos Cooperativa: replicar los créditos de una empresa en otra.
--   cre_replicar(origen, destino): copia catálogos, asociados, solicitudes, garantías, créditos, cuotas, liquidaciones, recibos, eventos y documentos.
--     · La empresa de destino debe estar vacía en este módulo. El original no se modifica y las dos quedan independientes.
--     · La cuenta bancaria de cada recibo queda escrita (banco y número), sin enlazarla: es de otra empresa. Las partidas y movimientos bancarios no se copian.
--     · Los archivos no se duplican: la copia apunta a los mismos, y solo los abre quien tiene acceso a la organización de origen.
--     · No copia ahorros a plazo ni el histórico del sistema anterior.
--   cre_replica_quitar(destino): quita solo lo que se copió; si después se operó algo sobre la copia, avisa y no borra. Con true quita también lo operado después.
--   Las dos se ejecutan solo desde el SQL Editor. Este script no copia nada por sí mismo. Requiere 655 y 659. Se puede ejecutar de nuevo.
set lock_timeout = '20s';
create table if not exists public.cre_replicas (
  destino bigint not null references public.localidades(id), tabla text not null, origen_id bigint not null, copia_id bigint not null,
  creado_en timestamptz not null default now(), primary key (destino, tabla, origen_id));
alter table public.cre_replicas enable row level security;
revoke all on public.cre_replicas from public, anon, authenticated;
comment on table public.cre_replicas is 'Qué registro de créditos se copió de una empresa a otra. Solo lo usan cre_replicar y cre_replica_quitar.';

create or replace function public.cre_replica_tablas() returns text[] language sql immutable set search_path = '' as $f$
  select array['cre_listas','cre_amortizaciones','cre_tipos','cre_dimensionales','cre_carteras','cre_terceros','cre_parametros','cre_cuentas','cre_plantillas','cre_asociados','cre_beneficiarios',
    'cre_solicitudes','cre_garantias','cre_creditos','cre_cuotas','cre_liquidacion','cre_recibos','cre_recibo_lineas','cre_eventos','cre_documentos'];
$f$;

create or replace function public.cre_replicar(p_origen bigint, p_destino bigint) returns json language plpgsql security definer set search_path = '' as $f$
declare v_org bigint; t text; c record; v_cols text; v_vals text; v_ref text; v_n bigint; v_res json; v_t text[] := public.cre_replica_tablas();
begin
  select organizacion_id into v_org from public.localidades where id = p_destino;
  if v_org is null or p_origen = p_destino or not exists (select 1 from public.localidades where id = p_origen) then raise exception 'La empresa de origen o de destino no es válida.'; end if;
  perform pg_advisory_xact_lock(4666, p_destino::integer);
  if exists (select 1 from public.cre_replicas where destino = p_destino) then raise exception 'La empresa de destino ya tiene una réplica. Quítala con cre_replica_quitar antes de repetir.'; end if;
  foreach t in array v_t loop
    execute format('select count(*) from public.%I where localidad_id = $1', t) into v_n using p_destino;
    if v_n > 0 then raise exception 'La empresa de destino ya tiene datos en %: no se copia nada.', t; end if;
  end loop;
  foreach t in array v_t loop
    execute format('alter table public.%I disable trigger user', t);
    execute format('insert into public.cre_replicas (destino, tabla, origen_id, copia_id) select $2, %L, x.id, nextval(pg_get_serial_sequence(%L, ''id'')) from (select id from public.%I where localidad_id = $1 order by id) x', t, 'public.' || t, t) using p_origen, p_destino;
    v_cols := ''; v_vals := '';
    for c in select a.attname::text n, (select k.confrelid::regclass::text from pg_catalog.pg_constraint k where k.conrelid = a.attrelid and k.contype = 'f' and k.conkey = array[a.attnum] limit 1) ref
      from pg_catalog.pg_attribute a where a.attrelid = ('public.' || t)::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = '' order by a.attnum loop
      v_ref := replace(c.ref, 'public.', '');
      v_cols := v_cols || ', ' || quote_ident(c.n);
      v_vals := v_vals || ', ' || case
        when c.n = 'id' then 'm.copia_id' when c.n = 'organizacion_id' then '$3' when c.n = 'localidad_id' then '$2'
        when v_ref = any (v_t) then format('(select f.copia_id from public.cre_replicas f where f.destino = $2 and f.tabla = %L and f.origen_id = x.%I)', v_ref, c.n)
        when v_ref in ('departamentos', 'municipios') or (v_ref is null and c.n <> 'cuenta_codigo') then format('x.%I', c.n)
        else 'null' end; -- cuentas bancarias, partidas, movimientos, ahorros y cuentas contables son de la otra empresa
    end loop;
    execute format('insert into public.%I (%s) overriding system value select %s from public.%I x join public.cre_replicas m on m.destino = $2 and m.tabla = %L and m.origen_id = x.id where x.localidad_id = $1', t, substr(v_cols, 3), substr(v_vals, 3), t, t) using p_origen, p_destino, v_org;
  end loop;
  -- La cuenta del recibo queda escrita con su banco.
  update public.cre_recibos r set respaldo = coalesce(r.respaldo, '{}') || jsonb_strip_nulls(jsonb_build_object('cuenta', b.numero, 'banco', k.nombre))
    from public.cre_replicas m join public.cre_recibos o on o.id = m.origen_id join public.cuentas_bancarias b on b.id = o.cuenta_bancaria_id left join public.bancos k on k.id = b.banco_id
    where m.destino = p_destino and m.tabla = 'cre_recibos' and r.id = m.copia_id;
  -- El respaldo de un abono a capital guarda el evento y las cuotas: pasan a ser los de la copia.
  update public.cre_recibos r set respaldo = r.respaldo || jsonb_build_object(
      'evento', (select f.copia_id from public.cre_replicas f where f.destino = p_destino and f.tabla = 'cre_eventos' and f.origen_id = (r.respaldo->>'evento')::bigint),
      'cuotas', (select jsonb_agg(x || jsonb_build_object('id', f.copia_id)) from jsonb_array_elements(r.respaldo->'cuotas') x join public.cre_replicas f on f.destino = p_destino and f.tabla = 'cre_cuotas' and f.origen_id = (x->>'id')::bigint))
    where r.localidad_id = p_destino and r.respaldo ? 'cuotas';
  foreach t in array v_t loop execute format('alter table public.%I enable trigger user', t); end loop;
  select json_object_agg(z.tabla, z.n) into v_res from (select tabla, count(*) n from public.cre_replicas where destino = p_destino group by tabla) z;
  return v_res;
end $f$;

drop function if exists public.cre_replica_quitar(bigint);
create or replace function public.cre_replica_quitar(p_destino bigint, p_todo boolean default false) returns json language plpgsql security definer set search_path = '' as $f$
declare t text; v_t text[] := public.cre_replica_tablas(); i integer; v_res json;
begin
  select json_object_agg(z.tabla, z.n) into v_res from (select tabla, count(*) n from public.cre_replicas where destino = p_destino group by tabla) z;
  if v_res is null then raise exception 'Esa empresa no tiene una réplica.'; end if;
  foreach t in array v_t loop execute format('alter table public.%I disable trigger user', t); end loop;
  for i in reverse array_length(v_t, 1)..1 loop
    if p_todo then execute format('delete from public.%I where localidad_id = $1', v_t[i]) using p_destino;
    else
      begin
        execute format('delete from public.%I x using public.cre_replicas m where m.destino = $1 and m.tabla = %L and x.id = m.copia_id and x.localidad_id = $1', v_t[i], v_t[i]) using p_destino;
      exception when foreign_key_violation then raise exception 'En la réplica se operaron registros nuevos (en % hay datos ligados): no se borró nada. Para quitar también lo nuevo usa cre_replica_quitar(empresa, true).', v_t[i];
      end;
    end if;
  end loop;
  foreach t in array v_t loop execute format('alter table public.%I enable trigger user', t); end loop;
  delete from public.cre_replicas where destino = p_destino;
  return v_res;
end $f$;
revoke execute on function public.cre_replicar(bigint, bigint), public.cre_replica_quitar(bigint, boolean), public.cre_replica_tablas() from public, anon, authenticated;
select 'Créditos Cooperativa: réplica entre empresas instalada.' as resultado;
