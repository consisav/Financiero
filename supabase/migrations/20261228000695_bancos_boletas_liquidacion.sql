-- 695 · Boletas de pago a proveedores: contabilización y liquidación automáticas.
--   · La boleta se contabiliza sola aunque una factura todavía no esté en compras (regla de cada empresa): ese valor queda en la
--     cuenta por pagar del proveedor y, cuando la factura se registra, se liquida con la boleta.
--   · Al señalar la boleta en el estado de cuenta, la línea queda identificada con su proveedor.
--   · Pasos de la boleta con su usuario y su hora: cargada, registrada, verificada, aplicada en cuentas por pagar, contabilizada y cerrada.
--     Los documentos quedan guardados desde que se cargan. Reporte de todas las boletas con su estado.
--   · Vista de los pagos de cada boleta por proveedor, para el estado de cuenta, las notas y las cuentas por pagar.
-- Se puede ejecutar varias veces: no borra ni cambia lo registrado. Requiere 694.
begin;

alter table public.banco_boleta_reglas add column if not exists sin_registrar boolean not null default true;
comment on column public.banco_boleta_reglas.sin_registrar is 'true: la boleta se contabiliza sola aunque tenga facturas sin registrar en compras; se liquidan al registrarlas.';

-- ---------- Pasos: 1 cargada, 2 registrada, 3 verificada, 4 aplicada en cuentas por pagar, 5 contabilizada, 6 cerrada ----------
alter table public.banco_boletas add column if not exists cargada_en timestamptz, add column if not exists cargada_por text,
  add column if not exists verificada_en timestamptz, add column if not exists verificada_por text, add column if not exists verificada_auto boolean not null default false,
  add column if not exists aplicada_en timestamptz, add column if not exists contabilizada_en timestamptz, add column if not exists contabilizada_por text,
  add column if not exists cerrada_en timestamptz, add column if not exists cerrada_por text, add column if not exists cerrada_auto boolean not null default false, add column if not exists reapertura_motivo text;

-- Documentos cargados: quedan guardados desde que se arrastran, con lo que se leyó de ellos, hasta que se registran.
create table if not exists public.banco_boleta_cargas (
  id bigint generated always as identity primary key,
  organizacion_id bigint not null references public.organizaciones (id),
  localidad_id bigint not null references public.localidades (id),
  ruta text not null unique, archivo text, tipo text, tamano bigint,
  datos jsonb not null default '{}'::jsonb,
  boleta_id bigint references public.banco_boletas (id) on delete set null,
  usuario text, cargada_en timestamptz not null default now()
);
create index if not exists banco_boleta_cargas_loc on public.banco_boleta_cargas (localidad_id) where boleta_id is null;
alter table public.banco_boleta_cargas enable row level security;
revoke all on public.banco_boleta_cargas from anon, authenticated;
grant select on public.banco_boleta_cargas to authenticated;
drop policy if exists "banco_boleta_cargas: leer" on public.banco_boleta_cargas;
create policy "banco_boleta_cargas: leer" on public.banco_boleta_cargas for select to authenticated
  using (public.usuario_activo() and ((select public.es_superadmin_global()) or organizacion_id = any ((select public.mis_organizaciones())::bigint[])));

create or replace function public.banco_boleta_quien() returns text
language sql stable security definer set search_path = '' as $f$ select coalesce((select upper(x.usuario) from public.perfiles x where x.id = (select auth.uid())), 'SISTEMA') $f$;

-- Guarda un documento recién cargado o lo que se le corrigió en la revisión (con su id).
do $guarda$ begin if to_regclass('public.banco_boleta_reversiones') is null then execute $q$
create or replace function public.banco_boleta_cargar(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare c public.banco_boleta_cargas; v_loc bigint := nullif(p ->> 'localidad_id', '')::bigint; v_org bigint;
begin
  if nullif(p ->> 'id', '') is not null then
    select * into c from public.banco_boleta_cargas where id = (p ->> 'id')::bigint for update;
    if c.id is null then raise exception 'El documento cargado ya no existe.'; end if;
    perform public.banco_boleta_permiso(c.localidad_id);
    if c.boleta_id is null then update public.banco_boleta_cargas set datos = coalesce(p -> 'datos', '{}'::jsonb) where id = c.id; end if;
  else
    perform public.banco_boleta_permiso(v_loc);
    select organizacion_id into v_org from public.localidades where id = v_loc;
    if coalesce(p ->> 'ruta', '') not like format('%s/%s/%%', v_org, v_loc) then raise exception 'El archivo no corresponde a la empresa.'; end if;
    insert into public.banco_boleta_cargas (organizacion_id, localidad_id, ruta, archivo, tipo, tamano, datos, usuario)
    values (v_org, v_loc, p ->> 'ruta', p ->> 'archivo', p ->> 'tipo', nullif(p ->> 'tamano', '')::bigint, coalesce(p -> 'datos', '{}'::jsonb), public.banco_boleta_quien()) returning * into c;
  end if;
  return jsonb_build_object('id', c.id, 'usuario', c.usuario, 'cargada_en', c.cargada_en);
end $f$;$q$; end if; end $guarda$; -- el script 697 trae la versión vigente

-- Quita de la revisión un documento cargado que no se registró. Devuelve la ruta para borrar el archivo.
create or replace function public.banco_boleta_descartar(p_carga bigint) returns text
language plpgsql security definer set search_path = '' as $f$
declare c public.banco_boleta_cargas;
begin
  select * into c from public.banco_boleta_cargas where id = p_carga for update;
  if c.id is null then return null; end if;
  perform public.banco_boleta_permiso(c.localidad_id);
  if c.boleta_id is not null then raise exception 'El documento ya se registró: anula la boleta.'; end if;
  delete from public.banco_boleta_cargas where id = c.id;
  return c.ruta;
end $f$;

-- Facturas de la boleta que todavía no están en compras.
create or replace function public.banco_boleta_sin_liquidar(p_boleta bigint) returns integer
language sql stable security definer set search_path = '' as $f$
  select count(*)::integer from public.banco_boleta_facturas f join public.banco_boleta_lineas l on l.id = f.linea_id where l.boleta_id = p_boleta and l.operada and f.compra_id is null and nullif(trim(f.numero), '') is not null
$f$;

do $guarda$ begin if to_regclass('public.banco_boleta_reversiones') is null then execute $q$
create or replace function public.banco_boleta_pasos_tg() returns trigger
language plpgsql security definer set search_path = '' as $f$
declare c public.banco_boleta_cargas;
begin
  if tg_op = 'INSERT' then
    if new.ruta is not null then select * into c from public.banco_boleta_cargas where ruta = new.ruta and localidad_id = new.localidad_id; end if;
    new.cargada_en := coalesce(c.cargada_en, now()); new.cargada_por := coalesce(c.usuario, new.usuario);
    return new;
  end if;
  if old.cerrada_en is not null and new.cerrada_en is not null and (new.movimiento_id is distinct from old.movimiento_id or new.estado is distinct from old.estado or new.lote is distinct from old.lote) then
    raise exception 'La boleta del lote % está cerrada: reábrela primero.', old.lote;
  end if;
  if new.movimiento_id is distinct from old.movimiento_id then
    if new.movimiento_id is null then new.contabilizada_en := null; new.contabilizada_por := null; new.aplicada_en := null;
    else
      new.contabilizada_en := now(); new.contabilizada_por := public.banco_boleta_quien();
      if new.verificada_en is null then new.verificada_en := now(); new.verificada_por := new.contabilizada_por; new.verificada_auto := true; end if;
      new.aplicada_en := case when (new.nota_propia and public.banco_boleta_sin_liquidar(new.id) = 0) or (not new.nota_propia and exists (select 1 from public.movimiento_documentos d where d.movimiento_id = new.movimiento_id)) then now() end;
    end if;
  end if;
  return new;
end $f$;$q$; end if; end $guarda$; -- el script 697 trae la versión vigente
drop trigger if exists banco_boletas_pasos on public.banco_boletas;
create trigger banco_boletas_pasos before insert or update on public.banco_boletas for each row execute function public.banco_boleta_pasos_tg();

create or replace function public.banco_boleta_carga_tg() returns trigger
language plpgsql security definer set search_path = '' as $f$
begin
  if tg_op = 'INSERT' then
    update public.banco_boleta_cargas set boleta_id = new.id where ruta = new.ruta and boleta_id is null;
    return null;
  end if;
  -- Modificada: hay que verificarla otra vez.
  new.verificada_en := null; new.verificada_por := null; new.verificada_auto := false;
  return new;
end $f$;
drop trigger if exists banco_boletas_carga on public.banco_boletas;
create trigger banco_boletas_carga after insert on public.banco_boletas for each row execute function public.banco_boleta_carga_tg();
drop trigger if exists banco_boletas_modificada on public.banco_boletas;
create trigger banco_boletas_modificada before update of lote on public.banco_boletas for each row execute function public.banco_boleta_carga_tg();

-- Boletas registradas antes de este script.
update public.banco_boletas b set cargada_en = b.creado_en, cargada_por = b.usuario where b.cargada_en is null;

-- La boleta aplicada se cierra sola cuando su nota queda conciliada con el banco, y se reabre si se revierte la conciliación.
create or replace function public.banco_boleta_conciliada_tg() returns trigger
language plpgsql security definer set search_path = '' as $f$
begin
  if new.conciliado then update public.banco_boletas set cerrada_en = now(), cerrada_por = public.banco_boleta_quien(), cerrada_auto = true where movimiento_id = new.id and estado = 'REGISTRADA' and aplicada_en is not null and cerrada_en is null;
  else update public.banco_boletas set cerrada_en = null, cerrada_por = null, cerrada_auto = false where movimiento_id = new.id and cerrada_auto and cerrada_en is not null; end if;
  return null;
end $f$;
drop trigger if exists movimientos_bancarios_boleta on public.movimientos_bancarios;
create trigger movimientos_bancarios_boleta after update of conciliado on public.movimientos_bancarios for each row
  when (new.conciliado is distinct from old.conciliado) execute function public.banco_boleta_conciliada_tg();

create or replace function public.banco_boleta_paso(p_boleta bigint, p_paso text, p_motivo text default null) returns void
language plpgsql security definer set search_path = '' as $f$
declare b public.banco_boletas; v text;
begin
  select * into b from public.banco_boletas where id = p_boleta for update;
  if b.id is null then raise exception 'La boleta no existe.'; end if;
  perform public.banco_boleta_permiso(b.localidad_id);
  if b.estado = 'ANULADA' then raise exception 'La boleta está anulada.'; end if;
  if p_paso = 'VERIFICAR' then
    v := public.banco_boleta_falta(b.id, true); if v is not null then raise exception '%', v; end if;
    if b.verificada_en is not null then raise exception 'La boleta ya está verificada.'; end if;
    update public.banco_boletas set verificada_en = now(), verificada_por = public.banco_boleta_quien(), verificada_auto = false where id = b.id;
  elsif p_paso = 'CERRAR' then
    if b.cerrada_en is not null then raise exception 'La boleta ya está cerrada.'; end if;
    if b.contabilizada_en is null then raise exception 'La boleta todavía no está contabilizada.'; end if;
    if b.aplicada_en is null then raise exception 'La boleta tiene facturas sin registrar en compras: regístralas y liquídalas antes de cerrarla.'; end if;
    update public.banco_boletas set cerrada_en = now(), cerrada_por = public.banco_boleta_quien(), cerrada_auto = false where id = b.id;
  elsif p_paso = 'REABRIR' then
    if b.cerrada_en is null then raise exception 'La boleta no está cerrada.'; end if;
    if nullif(trim(p_motivo), '') is null then raise exception 'Escribe el motivo para reabrir la boleta.'; end if;
    update public.banco_boletas set cerrada_en = null, cerrada_por = null, cerrada_auto = false, reapertura_motivo = trim(p_motivo) where id = b.id;
  else raise exception 'Paso no válido.'; end if;
end $f$;

-- Lo que le falta a una boleta para contabilizarse sola (null: está completa).
do $guarda$ begin if to_regclass('public.banco_boleta_reversiones') is null then execute $q$
create or replace function public.banco_boleta_falta(p_boleta bigint, p_minimo boolean default false) returns text
language plpgsql stable security definer set search_path = '' as $f$
declare v text;
begin
  select string_agg(coalesce(l.nombre, 'línea ' || l.linea), ', ' order by l.linea) into v from public.banco_boleta_lineas l where l.boleta_id = p_boleta and l.operada and l.proveedor_id is null;
  if v is not null then return 'Falta elegir el proveedor de: ' || v || '.'; end if;
  select string_agg(coalesce(l.nombre, 'línea ' || l.linea), ', ' order by l.linea) into v from public.banco_boleta_lineas l where l.boleta_id = p_boleta and l.operada
    and l.monto <> coalesce((select sum(f.abono) from public.banco_boleta_facturas f where f.linea_id = l.id), 0);
  if v is not null then return 'Las facturas no suman lo pagado a: ' || v || '.'; end if;
  if p_minimo or coalesce((select r.sin_registrar from public.banco_boletas b join public.banco_boleta_reglas r on r.localidad_id = b.localidad_id where b.id = p_boleta), true) then return null; end if;
  select string_agg(distinct coalesce(l.nombre, '') || coalesce(' (' || f.numero || ')', ''), ', ') into v from public.banco_boleta_lineas l join public.banco_boleta_facturas f on f.linea_id = l.id
    where l.boleta_id = p_boleta and l.operada and f.compra_id is null;
  if v is not null then return 'Hay facturas sin registrar en compras: ' || v || '.'; end if;
  return null;
end $f$;$q$; end if; end $guarda$; -- el script 697 trae la versión vigente

create or replace function public.banco_boleta_reglas_sin_registrar(p_loc bigint, p_si boolean) returns void
language plpgsql security definer set search_path = '' as $f$
begin
  perform public.banco_boleta_permiso(p_loc);
  insert into public.banco_boleta_reglas (localidad_id, sin_registrar) values (p_loc, coalesce(p_si, true))
  on conflict (localidad_id) do update set sin_registrar = excluded.sin_registrar;
end $f$;

-- Liquida las facturas que se registraron en compras después de la boleta: las busca por su número y su proveedor, les aplica el
-- pago y, si la boleta ya está contabilizada, las agrega a los documentos de su nota de débito. La partida no cambia.
-- p_auto: si la factura usa otra cuenta por pagar que la contabilizada, no la toca y lo avisa.
do $guarda$ begin if to_regclass('public.banco_boleta_reversiones') is null then execute $q$
create or replace function public.banco_boleta_vincular_int(p_boleta bigint, p_auto boolean) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare b public.banco_boletas; cb public.cuentas_bancarias; m public.movimientos_bancarios; x record; c record; v_gtq boolean; v_resta numeric; v_ab numeric; v_pend numeric; v_num text; v_quedan text[]; v_n integer := 0; v_val numeric := 0; v_doc bigint; v_a jsonb; v_dif boolean := false; v_aviso text;
begin
  select * into b from public.banco_boletas where id = p_boleta for update;
  if b.id is null or b.estado <> 'REGISTRADA' then return jsonb_build_object('facturas', 0, 'valor', 0); end if;
  select * into m from public.movimientos_bancarios where id = b.movimiento_id and estado = 'ACTIVO';
  if m.id is not null and not b.nota_propia then return jsonb_build_object('facturas', 0, 'valor', 0, 'aviso', format('La nota de débito %s se registró aparte: liquida sus facturas en la nota.', m.folio)); end if;
  select * into cb from public.cuentas_bancarias where id = b.cuenta_bancaria_id;
  v_gtq := (select iso from public.monedas where id = cb.moneda_id) = 'GTQ';
  begin
    for x in select f.id, f.linea_id, f.numero, f.abono, l.proveedor_id, p.codigo, coalesce(p.nombre_comercial, p.nombre_fiscal) nombre from public.banco_boleta_facturas f join public.banco_boleta_lineas l on l.id = f.linea_id join public.proveedores p on p.id = l.proveedor_id
             where l.boleta_id = b.id and l.operada and f.compra_id is null and nullif(trim(f.numero), '') is not null order by l.linea, f.id loop
      v_resta := x.abono; v_quedan := '{}';
      v_doc := null;
      if m.id is not null then
        select d.id into v_doc from public.movimiento_documentos d where d.movimiento_id = m.id and d.compra_id is null and d.numero = x.numero and d.abono = x.abono and d.tercero is not distinct from x.codigo::text order by d.id limit 1;
        if v_doc is null then continue; end if;
      end if;
      foreach v_num in array regexp_split_to_array(trim(x.numero), '\s*,\s*') loop
        select s.* into c from public.compras_saldo s where s.localidad_id = b.localidad_id and s.estado = 'ACTIVA' and s.documento = v_num and s.pendiente > 0
          and (s.proveedor_id = x.proveedor_id or (s.proveedor_id is null and s.proveedor_codigo::text = x.codigo::text))
          and not exists (select 1 from public.banco_boleta_facturas o join public.banco_boleta_lineas ol on ol.id = o.linea_id where ol.boleta_id = b.id and o.compra_id = s.id)
          order by s.fecha_documento desc, s.id desc limit 1;
        v_pend := case when c.id is null then null when c.moneda_id = cb.moneda_id then c.pendiente when v_gtq then round(c.pendiente * coalesce(nullif(c.tipo_cambio, 0), 1), 2) end;
        v_ab := least(coalesce(v_pend, 0), v_resta);
        if v_ab <= 0 then v_quedan := v_quedan || v_num; continue; end if;
        insert into public.banco_boleta_facturas (linea_id, numero, compra_id, abono) values (x.linea_id, v_num, c.id, v_ab);
        if m.id is not null then
          insert into public.movimiento_documentos (movimiento_id, tipo, serie, numero, tercero, nombre, valor, valor_ml, abono, abono_ml, fecha, estado, compra_id)
          select m.id, 'FACTURA', c.serie, c.documento, x.codigo::text, x.nombre, n.v, round(n.v * m.tipo_cambio, 2), v_ab, round(v_ab * m.tipo_cambio, 2), c.fecha_documento, 'APLICADO', c.id
          from (select case when c.moneda_id = cb.moneda_id then c.neto else round(c.neto * c.tipo_cambio, 2) end v) n;
        end if;
        v_resta := v_resta - v_ab; v_n := v_n + 1; v_val := v_val + v_ab;
      end loop;
      if v_resta = x.abono then continue; end if;
      if v_resta > 0 then
        v_num := coalesce(nullif(array_to_string(v_quedan, ', '), ''), 'SIN FACTURA');
        update public.banco_boleta_facturas set abono = v_resta, numero = nullif(v_num, 'SIN FACTURA') where id = x.id;
        if v_doc is not null then update public.movimiento_documentos set numero = v_num, valor = v_resta, valor_ml = round(v_resta * m.tipo_cambio, 2), abono = v_resta, abono_ml = round(v_resta * m.tipo_cambio, 2) where id = v_doc; end if;
      else
        delete from public.banco_boleta_facturas where id = x.id;
        if v_doc is not null then delete from public.movimiento_documentos where id = v_doc; end if;
      end if;
    end loop;
    -- La cuenta por pagar de las facturas debe ser la que se cargó en la partida.
    if v_n > 0 and m.id is not null then
      v_a := public.banco_boleta_asiento(b.localidad_id, cb.id, public.banco_boleta_detalle(b.id), m.tipo_cambio);
      select exists (select 1 from (select (z ->> 'cuenta_id')::bigint cta, sum((z ->> 'debe')::numeric) v from jsonb_array_elements(v_a -> 'lineas') z group by 1) a
        full join (select cuenta_id cta, sum(debe) v from public.movimiento_lineas where movimiento_id = m.id group by 1) d using (cta) where abs(coalesce(a.v, 0) - coalesce(d.v, 0)) > 0.02) into v_dif;
      if v_dif then
        v_aviso := format('Lote %s: las facturas usan otra cuenta por pagar que la partida; reversa la boleta y contabilízala de nuevo.', b.lote);
        if p_auto then raise exception using errcode = 'P0695', message = v_aviso; end if;
      end if;
    end if;
  exception when sqlstate 'P0695' then v_n := 0; v_val := 0; v_aviso := format('Lote %s: hay facturas por liquidar con otra cuenta por pagar que la partida; revísala en Boletas de Pago a Proveedores.', b.lote);
  end;
  -- Con todas sus facturas liquidadas, la boleta queda aplicada en cuentas por pagar (y cerrada si ya se concilió).
  if v_n > 0 and m.id is not null and public.banco_boleta_sin_liquidar(b.id) = 0 then
    update public.banco_boletas set aplicada_en = coalesce(aplicada_en, now()), cerrada_en = case when m.conciliado then coalesce(cerrada_en, now()) else cerrada_en end, cerrada_por = case when m.conciliado then coalesce(cerrada_por, public.banco_boleta_quien()) else cerrada_por end,
      cerrada_auto = cerrada_auto or (m.conciliado and cerrada_en is null) where id = b.id;
  end if;
  return jsonb_build_object('facturas', v_n, 'valor', v_val, 'aviso', v_aviso);
end $f$;$q$; end if; end $guarda$; -- el script 697 trae la versión vigente

create or replace function public.banco_boleta_vincular(p_boleta bigint) returns jsonb
language plpgsql security definer set search_path = '' as $f$
begin
  perform public.banco_boleta_permiso((select localidad_id from public.banco_boletas where id = p_boleta));
  return public.banco_boleta_vincular_int(p_boleta, false);
end $f$;

-- Todas las boletas de la empresa con facturas por liquidar; las que no se habían contabilizado se contabilizan según la regla.
create or replace function public.banco_boleta_vincular_todas(p_loc bigint) returns jsonb
language plpgsql security definer set search_path = '' as $f$
declare x record; r jsonb; v_n integer := 0; v_val numeric := 0; v_av text[] := '{}';
begin
  perform public.banco_boleta_permiso(p_loc);
  for x in select distinct b.id from public.banco_boletas b join public.banco_boleta_lineas l on l.boleta_id = b.id join public.banco_boleta_facturas f on f.linea_id = l.id
           where b.localidad_id = p_loc and b.estado = 'REGISTRADA' and l.operada and f.compra_id is null and nullif(trim(f.numero), '') is not null order by b.id loop
    begin
      r := public.banco_boleta_vincular_int(x.id, true);
      v_n := v_n + (r ->> 'facturas')::integer; v_val := v_val + (r ->> 'valor')::numeric;
      if r ->> 'aviso' is not null and r ->> 'aviso' not like 'La nota de débito%' then v_av := v_av || (r ->> 'aviso'); end if;
    exception when others then v_av := v_av || sqlerrm;
    end;
  end loop;
  return jsonb_build_object('facturas', v_n, 'valor', v_val, 'avisos', to_jsonb(v_av));
end $f$;

-- La línea del estado de cuenta con boleta queda identificada: tipo proveedor y, si la boleta es de uno solo, ese proveedor.
create or replace function public.banco_ec_linea_identificar() returns trigger
language plpgsql security definer set search_path = '' as $f$
declare v_n integer; v_p bigint;
begin
  select count(distinct l.proveedor_id), max(l.proveedor_id) into v_n, v_p from public.banco_boleta_lineas l where l.boleta_id = new.boleta_id and l.operada;
  if v_n > 0 then new.tercero_tipo := 'PROVEEDOR'; new.cliente_id := null; new.proveedor_id := case when v_n = 1 then v_p end; end if;
  return new;
end $f$;
drop trigger if exists banco_ec_lineas_boleta_identificar on public.banco_ec_lineas;
create trigger banco_ec_lineas_boleta_identificar before update of boleta_id on public.banco_ec_lineas for each row
  when (new.boleta_id is not null) execute function public.banco_ec_linea_identificar();

do $g$
declare f text;
begin
  foreach f in array array['banco_boleta_falta(bigint, boolean)', 'banco_boleta_vincular_int(bigint, boolean)', 'banco_ec_linea_identificar()', 'banco_boleta_quien()', 'banco_boleta_sin_liquidar(bigint)', 'banco_boleta_pasos_tg()', 'banco_boleta_carga_tg()', 'banco_boleta_conciliada_tg()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['banco_boleta_reglas_sin_registrar(bigint, boolean)', 'banco_boleta_vincular(bigint)', 'banco_boleta_vincular_todas(bigint)', 'banco_boleta_cargar(jsonb)', 'banco_boleta_descartar(bigint)', 'banco_boleta_paso(bigint, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $g$;

-- Pagos de cada boleta por proveedor, con sus facturas.
create or replace view public.banco_boleta_pagos with (security_invoker = true) as
select l.id, l.boleta_id, b.localidad_id, b.movimiento_id, b.lote, b.fecha, l.linea, l.proveedor_id, p.codigo as proveedor_codigo, coalesce(p.nombre_comercial, p.nombre_fiscal, l.nombre) as proveedor, l.monto,
       f.facturas, coalesce(f.sin_registrar, 0) as sin_registrar
from public.banco_boleta_lineas l join public.banco_boletas b on b.id = l.boleta_id and b.estado = 'REGISTRADA'
left join public.proveedores p on p.id = l.proveedor_id
left join lateral (select string_agg(coalesce(x.numero, 'SIN FACTURA'), ', ' order by x.id) facturas, count(*) filter (where x.compra_id is null) sin_registrar from public.banco_boleta_facturas x where x.linea_id = l.id) f on true
where l.operada;
revoke all on public.banco_boleta_pagos from anon, authenticated;
grant select on public.banco_boleta_pagos to authenticated;

-- Boletas con su nota de débito, su partida, su línea del estado de cuenta y su paso.
drop view if exists public.banco_boletas_reporte;
drop view if exists public.banco_boletas_vista;
create view public.banco_boletas_vista with (security_invoker = true) as
select b.*, m.folio as nota_folio, m.conciliado, p.id as partida_id, p.numero as partida_numero, p.mes as partida_mes, p.anio as partida_anio,
       e.linea_id as ec_linea_id, e.fecha as ec_fecha, e.documento as ec_documento, e.estado as ec_estado,
       case when b.estado = 'ANULADA' then 'ANULADA' when m.id is null then case when e.linea_id is not null then 'POR CONTABILIZAR EN BANCO' else 'POR CONTABILIZAR' end
            when m.conciliado then 'CONCILIADA' when e.estado = 'ENLAZADA' then 'CUADRADA' else 'CONTABILIZADA' end as situacion,
       case when b.estado = 'ANULADA' then 'ANULADA' when b.cerrada_en is not null then 'CERRADA' when m.id is not null then 'CONTABILIZADA' when b.verificada_en is not null then 'VERIFICADA' else 'REGISTRADA' end as paso,
       (select count(*) from public.banco_boleta_facturas f join public.banco_boleta_lineas l on l.id = f.linea_id where l.boleta_id = b.id and l.operada and f.compra_id is null and nullif(trim(f.numero), '') is not null) as sin_liquidar
from public.banco_boletas b
left join public.movimientos_bancarios m on m.id = b.movimiento_id and m.estado = 'ACTIVO'
left join public.partidas p on p.id = m.partida_id
left join lateral (select l.id linea_id, l.fecha, l.documento, l.estado from public.banco_ec_lineas l where (m.id is not null and l.movimiento_id = m.id) or (m.id is null and l.boleta_id = b.id) order by l.id limit 1) e on true;

-- Reporte: todas las boletas cargadas, también las que no se han registrado.
create view public.banco_boletas_reporte with (security_invoker = true) as
select 'B' || v.id as clave, v.id as boleta_id, null::bigint as carga_id, v.organizacion_id, v.localidad_id, v.numero, v.lote, v.cuenta_bancaria_id, v.cuenta_debitar, v.fecha, v.valor, v.convenio, v.archivo, v.paso, v.situacion, v.sin_liquidar,
       v.cargada_en, v.cargada_por, v.creado_en as registrada_en, v.usuario as registrada_por, v.verificada_en, v.verificada_por, v.aplicada_en, v.contabilizada_en, v.contabilizada_por, v.cerrada_en, v.cerrada_por,
       v.movimiento_id, v.nota_folio, v.partida_id, v.partida_mes, v.partida_numero, v.ec_fecha, v.ec_documento, v.motivo_anulacion,
       (select string_agg(distinct coalesce(p.nombre_comercial, p.nombre_fiscal, l.nombre), ', ') from public.banco_boleta_lineas l left join public.proveedores p on p.id = l.proveedor_id where l.boleta_id = v.id) as proveedores
from public.banco_boletas_vista v
union all
select 'C' || c.id, null, c.id, c.organizacion_id, c.localidad_id, null, nullif(c.datos ->> 'lote', ''), nullif(c.datos ->> 'cuenta_bancaria_id', '')::bigint, c.datos ->> 'cuenta_debitar', nullif(c.datos ->> 'fecha', '')::date, nullif(c.datos ->> 'monto_total', '')::numeric, c.datos ->> 'convenio', c.archivo, 'CARGADA', 'POR REGISTRAR', 0,
       c.cargada_en, c.usuario, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null,
       (select string_agg(distinct coalesce(p.nombre_comercial, x ->> 'nombre'), ', ') from jsonb_array_elements(case when jsonb_typeof(c.datos -> 'lineas') = 'array' then c.datos -> 'lineas' else '[]'::jsonb end) x left join public.proveedores p on p.id = nullif(x ->> 'prov', '')::bigint)
from public.banco_boleta_cargas c where c.boleta_id is null;
revoke all on public.banco_boletas_vista, public.banco_boletas_reporte from anon, authenticated;
grant select on public.banco_boletas_vista, public.banco_boletas_reporte to authenticated;

insert into public.opciones_sistema (modulo_id, grupo, subgrupo, clave, nombre, orden)
select o.modulo_id, 'reportes', 'Reportes', 'reporte-boletas-pago', 'Reporte de Boletas de Pago', (select max(orden) + 1 from public.opciones_sistema)
from public.opciones_sistema o where o.clave = 'carga-estado-cuenta' and not exists (select 1 from public.opciones_sistema x where x.clave = 'reporte-boletas-pago') limit 1;

notify pgrst, 'reload schema';
commit;
select 'Script 695 aplicado: liquidación automática de las boletas de pago' as resultado;
