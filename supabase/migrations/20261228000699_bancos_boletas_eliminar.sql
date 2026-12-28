-- 699 · Boletas de pago: eliminar documentos y boletas con justificación.
--   Quita del proceso, definitivamente, un documento cargado o una boleta en cualquier paso. Si la boleta está contabilizada, antes
--   se reversa todo lo que registró: aplicación en banco, estado de cuenta, nota de débito, partida y cuentas por pagar.
--   Queda una constancia con el motivo, quién y cuándo, y una copia de los datos. Repetible: no cambia datos por sí solo.
begin;

create table if not exists public.banco_boletas_eliminadas (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  numero integer not null,
  boleta_numero integer, lote text, cuenta_bancaria_id bigint references public.cuentas_bancarias (id), fecha date, valor numeric,
  archivo text, ruta text, paso text not null,
  nota_folio integer, reversion_numero integer,
  motivo text not null check (length(trim(motivo)) > 0),
  datos jsonb not null,
  usuario text, eliminada_en timestamptz not null default now(),
  unique (localidad_id, numero)
);
create index if not exists banco_boletas_eliminadas_ruta on public.banco_boletas_eliminadas (ruta);
comment on table public.banco_boletas_eliminadas is 'Constancia de cada documento o boleta de pago que se eliminó, con su justificación. No se modifica ni se borra.';
alter table public.banco_boletas_eliminadas enable row level security;
drop policy if exists banco_boletas_eliminadas_ver on public.banco_boletas_eliminadas;
create policy banco_boletas_eliminadas_ver on public.banco_boletas_eliminadas for select to authenticated using (public.usuario_activo() and public.hos_org_mia(organizacion_id));
revoke all on public.banco_boletas_eliminadas from anon, authenticated;
grant select on public.banco_boletas_eliminadas to authenticated;

-- Los documentos de reversión se conservan aunque la boleta ya no exista.
alter table public.banco_boleta_reversiones alter column boleta_id drop not null;
alter table public.banco_boleta_reversiones drop constraint if exists banco_boleta_reversiones_boleta_id_fkey;
alter table public.banco_boleta_reversiones add constraint banco_boleta_reversiones_boleta_id_fkey foreign key (boleta_id) references public.banco_boletas (id) on delete set null;

-- El número de una boleta eliminada no se vuelve a usar.
create or replace function public.banco_boleta_numero_tg() returns trigger
language plpgsql security definer set search_path = '' as $f$
begin
  new.numero := greatest(new.numero, (select coalesce(max(e.boleta_numero), 0) + 1 from public.banco_boletas_eliminadas e where e.localidad_id = new.localidad_id));
  return new;
end $f$;
drop trigger if exists banco_boletas_numero on public.banco_boletas;
create trigger banco_boletas_numero before insert on public.banco_boletas for each row execute function public.banco_boleta_numero_tg();

-- p_boleta: una boleta registrada; p_carga: un documento cargado que no se ha registrado.
create or replace function public.banco_boleta_eliminar(p_boleta bigint, p_carga bigint, p_motivo text) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare b public.banco_boletas; c public.banco_boleta_cargas; m public.movimientos_bancarios; v_mot text := nullif(trim(p_motivo), ''); v_paso text; v_d jsonb; v_r jsonb := '{}'::jsonb; v_num integer; v_ruta text;
begin
  if p_boleta is not null then
    select * into b from public.banco_boletas where id = p_boleta for update;
    if b.id is null then raise exception 'La boleta no existe.'; end if;
    perform public.banco_boleta_permiso(b.localidad_id);
  else
    select * into c from public.banco_boleta_cargas where id = p_carga for update;
    if c.id is null then raise exception 'El documento cargado ya no existe.'; end if;
    perform public.banco_boleta_permiso(c.localidad_id);
    if c.boleta_id is not null then raise exception 'El documento ya se registró: elimina la boleta.'; end if;
  end if;
  if v_mot is null then raise exception 'Escribe la justificación para eliminar.'; end if;
  v_mot := left(v_mot, 300);
  if b.id is not null then
    select v.paso, to_jsonb(v) into v_paso, v_d from public.banco_boletas_vista v where v.id = b.id;
    v_d := jsonb_build_object('boleta', v_d, 'lineas', (select coalesce(jsonb_agg(to_jsonb(l) || jsonb_build_object('facturas', (select coalesce(jsonb_agg(to_jsonb(f) order by f.id), '[]'::jsonb) from public.banco_boleta_facturas f where f.linea_id = l.id)) order by l.linea), '[]'::jsonb) from public.banco_boleta_lineas l where l.boleta_id = b.id),
      'reversiones', (select coalesce(jsonb_agg(r.numero order by r.numero), '[]'::jsonb) from public.banco_boleta_reversiones r where r.boleta_id = b.id));
    select * into m from public.movimientos_bancarios where id = b.movimiento_id;
    if m.id is not null then
      if m.estado = 'ACTIVO' and b.nota_propia and m.conciliado then perform public.banco_boleta_aplicar_banco(b.id, null, true); end if;
      v_r := public.banco_boleta_reversar(b.id, 'ELIMINACIÓN: ' || v_mot);
    end if;
    update public.banco_ec_lineas set boleta_id = null where boleta_id = b.id;
  else
    v_paso := 'CARGADA'; v_d := jsonb_build_object('carga', to_jsonb(c));
  end if;
  perform pg_advisory_xact_lock(699, coalesce(b.localidad_id, c.localidad_id)::integer);
  select coalesce(max(numero), 0) + 1 into v_num from public.banco_boletas_eliminadas where localidad_id = coalesce(b.localidad_id, c.localidad_id);
  v_ruta := coalesce(b.ruta, c.ruta);
  insert into public.banco_boletas_eliminadas (organizacion_id, localidad_id, numero, boleta_numero, lote, cuenta_bancaria_id, fecha, valor, archivo, ruta, paso, nota_folio, reversion_numero, motivo, datos, usuario)
  values (coalesce(b.organizacion_id, c.organizacion_id), coalesce(b.localidad_id, c.localidad_id), v_num, b.numero, coalesce(b.lote, c.datos ->> 'lote'),
    coalesce(b.cuenta_bancaria_id, (select k.id from public.cuentas_bancarias k where k.id::text = c.datos ->> 'cuenta_bancaria_id')),
    coalesce(b.fecha, case when c.datos ->> 'fecha' ~ '^\d{4}-\d{2}-\d{2}$' then (c.datos ->> 'fecha')::date end), coalesce(b.valor, case when c.datos ->> 'monto_total' ~ '^\d+(\.\d+)?$' then (c.datos ->> 'monto_total')::numeric end),
    coalesce(b.archivo, c.archivo), v_ruta, coalesce(v_paso, 'REGISTRADA'), m.folio, (v_r ->> 'reversion')::integer, v_mot, v_d, public.banco_boleta_quien());
  if b.id is not null then
    delete from public.banco_boleta_cargas where boleta_id = b.id or (ruta = b.ruta and localidad_id = b.localidad_id);
    delete from public.banco_boletas where id = b.id;
  else delete from public.banco_boleta_cargas where id = c.id; end if;
  return jsonb_build_object('constancia', v_num, 'ruta', v_ruta, 'folio', m.folio, 'anulada', coalesce((v_r ->> 'anulada')::boolean, false), 'reversion', v_r -> 'reversion');
end $f$;
revoke all on function public.banco_boleta_eliminar(bigint, bigint, text), public.banco_boleta_numero_tg() from public, anon, authenticated;
grant execute on function public.banco_boleta_eliminar(bigint, bigint, text) to authenticated;

-- El archivo de un documento eliminado lo puede borrar quien lo eliminó, aunque lo haya subido otra persona.
drop policy if exists "banco boletas: quitar eliminadas" on storage.objects;
create policy "banco boletas: quitar eliminadas" on storage.objects for delete to authenticated using (bucket_id = 'banco-boletas' and public.puede_editar_catalogos()
  and exists (select 1 from public.banco_boletas_eliminadas e where e.ruta = objects.name) and not exists (select 1 from public.banco_boletas b where b.ruta = objects.name) and not exists (select 1 from public.banco_boleta_cargas c where c.ruta = objects.name));

notify pgrst, 'reload schema';
commit;
select 'Script 699 aplicado: eliminar boletas con justificación' as resultado;
