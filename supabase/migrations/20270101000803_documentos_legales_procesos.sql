-- 803 · Almacenes y Logística, documentos legales del embarque (2 de 2): qué aplica, control por etapa, revisión, consultas y portal.
--   Necesita el 802. Se puede ejecutar de nuevo.

-- ---------- 1. Qué documentos exige un embarque ----------
create or replace function public.alm_dl_aplican_int(p_doc bigint) returns table (regla_id bigint, limite date) language sql stable security definer set search_path = '' as $f$
  with d as (select d.*, t.categorias cats, coalesce(t.preferencia, false) pref, coalesce(t.exencion, false) exen, coalesce(t.diferencia, false) dif, coalesce(t.regimen, 'DEFINITIVO') regimen, coalesce(t.valor_usd, case when m.iso = 'USD' then nullif(d.valor_declarado, 0) end) usd,
      coalesce(o.pais, '') po, coalesce(e.pais, '') pe, exists (select 1 from public.alm_fl_carga c where c.documento_id = d.id and c.onu is not null) onu, exists (select 1 from public.alm_fl_contenedores c where c.documento_id = d.id) cont
    from public.alm_fl_documentos d join public.monedas m on m.id = d.moneda_id left join public.alm_dl_tramites t on t.documento_id = d.id left join public.alm_fl_catalogos o on o.id = d.origen_id left join public.alm_fl_catalogos e on e.id = d.destino_id where d.id = p_doc),
  x as (select d.*, (case when d.sentido = 'EXPORTACIÓN' then pe else po end) = any (array['Guatemala', 'El Salvador', 'Honduras', 'Nicaragua', 'Costa Rica', 'Panamá']) ca from d)
  select r.id, case when r.plazo_ref is not null then (case r.plazo_ref when 'SALIDA' then x.sale else coalesce(x.arribo, x.llega) end) + trunc(coalesce(r.plazo_horas, 0) / 24.0)::integer else case r.etapa when 'SALIDA' then x.sale when 'ENTREGA' then x.entregado else coalesce(x.arribo, x.llega) end end
  from x join public.alm_dl_reglas r on r.localidad_id = x.localidad_id and r.activo
  where (r.modos = '{}' or x.modo = any (r.modos)) and (r.sentidos = '{}' or x.sentido = any (r.sentidos)) and (r.nivel = 'TODOS' or (r.nivel = 'CARGA' and x.nivel <> 'MÁSTER') or (r.nivel = 'TRANSPORTE' and x.nivel <> 'CASA'))
    and (r.categorias = '{}' or r.categorias && coalesce(x.cats, '{}')) and case r.condicion when 'SIEMPRE' then true when 'CENTROAMÉRICA' then x.ca when 'FUERA DE CENTROAMÉRICA' then not x.ca when 'PREFERENCIA' then x.pref when 'EXENCIÓN' then x.exen when 'TEMPORAL' then x.regimen in ('TEMPORAL', 'TRÁNSITO')
      when 'PELIGROSA' then x.onu when 'CONTENEDOR' then x.cont when 'VALOR' then x.regimen not in ('TEMPORAL', 'TRÁNSITO', 'DEPÓSITO ADUANERO') and coalesce(x.usd, 1001) > 1000 when 'DIFERENCIA' then x.dif end
$f$;
-- Pone al día la lista del embarque: agrega lo nuevo, quita lo que dejó de aplicar si nadie lo tocó y corrige las fechas límite.
create or replace function public.alm_dl_sincronizar_int(p_doc bigint) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.alm_fl_documentos;
begin
  select * into d from public.alm_fl_documentos where id = p_doc; if d.id is null or d.clase <> 'OPERACIÓN' or d.estado in ('CERRADA', 'ANULADA') then return; end if;
  delete from public.alm_dl_papeles p where p.documento_id = p_doc and p.regla_id is not null and p.estado = 'PENDIENTE' and p.numero is null and p.adjunto_id is null and p.nota is null and not exists (select 1 from public.alm_dl_aplican_int(p_doc) a where a.regla_id = p.regla_id);
  insert into public.alm_dl_papeles as p (organizacion_id, localidad_id, documento_id, regla_id, nombre, etapa, bloquea, cliente, limite, emisor, ejemplo)
  select d.organizacion_id, d.localidad_id, d.id, r.id, r.nombre, r.etapa, r.bloquea, r.cliente, a.limite, r.entidad, d.ejemplo from public.alm_dl_aplican_int(p_doc) a join public.alm_dl_reglas r on r.id = a.regla_id
  on conflict (documento_id, regla_id) do update set nombre = excluded.nombre, etapa = excluded.etapa, bloquea = excluded.bloquea, cliente = excluded.cliente, limite = excluded.limite
    where (p.nombre, p.etapa, p.bloquea, p.cliente, p.limite) is distinct from (excluded.nombre, excluded.etapa, excluded.bloquea, excluded.cliente, excluded.limite);
end $f$;
-- Corre al final de cada operación que cambie el embarque, su carga o sus contenedores.
create or replace function public.alm_dl_cambio() returns trigger language plpgsql security definer set search_path = '' as $f$
declare j jsonb := to_jsonb(coalesce(new, old)); begin perform public.alm_dl_sincronizar_int(coalesce((j->>'documento_id')::bigint, (j->>'id')::bigint)); return null; end $f$;
drop trigger if exists alm_dl_cambio_doc on public.alm_fl_documentos;
create constraint trigger alm_dl_cambio_doc after insert or update of nivel, modo, sentido, origen_id, destino_id, sale, llega, arribo, entregado, valor_declarado, moneda_id on public.alm_fl_documentos deferrable initially deferred for each row when (new.clase = 'OPERACIÓN') execute function public.alm_dl_cambio();
drop trigger if exists alm_dl_cambio_carga on public.alm_fl_carga;
create constraint trigger alm_dl_cambio_carga after insert or update or delete on public.alm_fl_carga deferrable initially deferred for each row execute function public.alm_dl_cambio();
drop trigger if exists alm_dl_cambio_cont on public.alm_fl_contenedores;
create constraint trigger alm_dl_cambio_cont after insert or delete on public.alm_fl_contenedores deferrable initially deferred for each row execute function public.alm_dl_cambio();
-- Al cambiar una regla se ponen al día los embarques abiertos de la empresa.
create or replace function public.alm_dl_regla_cambio() returns trigger language plpgsql security definer set search_path = '' as $f$
begin perform public.alm_dl_sincronizar_int(d.id) from public.alm_fl_documentos d where d.localidad_id = new.localidad_id and d.clase = 'OPERACIÓN' and d.estado not in ('CERRADA', 'ANULADA'); return null; end $f$;
drop trigger if exists alm_dl_regla_cambio on public.alm_dl_reglas;
create trigger alm_dl_regla_cambio after update on public.alm_dl_reglas for each row when (row(old.nombre, old.etapa, old.modos, old.sentidos, old.nivel, old.condicion, old.categorias, old.bloquea, old.cliente, old.plazo_ref, old.plazo_horas, old.activo) is distinct from row(new.nombre, new.etapa, new.modos, new.sentidos, new.nivel, new.condicion, new.categorias, new.bloquea, new.cliente, new.plazo_ref, new.plazo_horas, new.activo)) execute function public.alm_dl_regla_cambio();
create or replace function public.alm_dl_base(p_loc bigint) returns integer language plpgsql security definer set search_path = '' as $f$
declare n integer;
begin
  perform public.alm_opera_int(p_loc); n := public.alm_dl_base_int(p_loc);
  perform public.alm_dl_sincronizar_int(d.id) from public.alm_fl_documentos d where d.localidad_id = p_loc and d.clase = 'OPERACIÓN' and d.estado not in ('CERRADA', 'ANULADA'); return n;
end $f$;

-- ---------- 2. Control por etapa: sin sus documentos, el embarque no avanza ----------
create or replace function public.alm_dl_orden_int(p_etapa text) returns integer language sql immutable set search_path = '' as $f$ select array_position(array['SALIDA', 'LLEGADA', 'LIBERACIÓN', 'ENTREGA'], p_etapa) $f$;
create or replace function public.alm_dl_listo_int(p_estado text, p_vence date) returns boolean language sql stable set search_path = '' as $f$ select p_estado = 'NO APLICA' or (p_estado = 'APROBADO' and (p_vence is null or p_vence >= public.alm_hoy())) $f$;
create or replace function public.alm_dl_faltan_int(p_doc bigint, p_etapa text) returns text language sql stable security definer set search_path = '' as $f$
  select string_agg(p.nombre || case when p.estado = 'APROBADO' then ' (vencido)' else '' end, '; ' order by p.id) from public.alm_dl_papeles p where p.documento_id = p_doc and p.bloquea and public.alm_dl_orden_int(p.etapa) <= public.alm_dl_orden_int(p_etapa) and not public.alm_dl_listo_int(p.estado, p.vence) $f$;
create or replace function public.alm_dl_control() returns trigger language plpgsql security definer set search_path = '' as $f$
declare v_e text := case new.estado when 'EN TRÁNSITO' then 'SALIDA' when 'LIBERADA' then 'LIBERACIÓN' when 'ENTREGADA' then 'LIBERACIÓN' when 'CERRADA' then 'ENTREGA' end; v_f text;
begin
  -- Lo que ya avanzó no se vuelve a revisar: reabrir o regresar de estado no pide documentos.
  if v_e is null or old.estado in ('CERRADA', 'ANULADA') then return new; end if; v_f := public.alm_dl_faltan_int(new.id, v_e); if v_f is null then return new; end if;
  if exists (select 1 from public.alm_dl_autorizaciones a where a.documento_id = new.id and public.alm_dl_orden_int(a.etapa) >= public.alm_dl_orden_int(v_e)) then return new; end if;
  raise exception 'Documentos pendientes del embarque % para %: %. Complétalos en la pestaña «Documentos legales» o pide la autorización de un administrador.', new.numero, case v_e when 'SALIDA' then 'salir' when 'LIBERACIÓN' then 'liberar la carga' else 'cerrar' end, v_f;
end $f$;
drop trigger if exists alm_dl_control on public.alm_fl_documentos;
create trigger alm_dl_control before update of estado on public.alm_fl_documentos for each row when (new.clase = 'OPERACIÓN' and new.estado is distinct from old.estado) execute function public.alm_dl_control();
create or replace function public.alm_dl_autorizar(p_doc bigint, p_etapa text, p_motivo text) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.alm_fl_documentos := public.alm_fl_abierto_int(p_doc); v text;
begin
  if not public.puede_editar_catalogos() then raise exception 'Solo un administrador puede autorizar un embarque con documentos pendientes.'; end if; if nullif(btrim(p_motivo), '') is null then raise exception 'Escribe el motivo.'; end if; if public.alm_dl_orden_int(p_etapa) is null then raise exception 'Elige la etapa.'; end if;
  v := public.alm_dl_faltan_int(p_doc, p_etapa); if v is null then raise exception 'No hay documentos obligatorios pendientes hasta esa etapa.'; end if;
  insert into public.alm_dl_autorizaciones (organizacion_id, localidad_id, documento_id, etapa, motivo, faltaba, usuario, ejemplo) values (d.organizacion_id, d.localidad_id, d.id, p_etapa, left(btrim(p_motivo), 500), v, public.alm_quien(), d.ejemplo);
  perform public.alm_fl_evento_int(p_doc, 'Autorizado con documentos pendientes', left(btrim(p_motivo) || ' · Faltaba: ' || v, 500), false);
end $f$;

-- ---------- 3. Trámite y revisión de cada documento ----------
create or replace function public.alm_dl_tramite(p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare d public.alm_fl_documentos := public.alm_fl_abierto_int((p->>'documento_id')::bigint); x public.alm_dl_tramites;
begin
  if d.clase <> 'OPERACIÓN' then raise exception 'El trámite de aduana empieza con el embarque.'; end if;
  insert into public.alm_dl_tramites (documento_id, organizacion_id, localidad_id) values (d.id, d.organizacion_id, d.localidad_id) on conflict do nothing; select * into x from public.alm_dl_tramites where documento_id = d.id;
  x := jsonb_populate_record(x, p - array['documento_id', 'organizacion_id', 'localidad_id', 'modificado_por', 'modificado_en']);
  if greatest(x.transmitida, x.revision, x.levante, x.pagado) > public.alm_hoy() then raise exception 'La fecha todavía no llega.'; end if; if x.levante < x.transmitida then raise exception 'El levante es antes que la declaración.'; end if;
  update public.alm_dl_tramites set (regimen, aduana, agente_aduanero, categorias, preferencia, exencion, diferencia, duca, transmitida, selectivo, revision, levante, valor_usd, dai, iva, otros, pagado, archivo, notas, modificado_por, modificado_en)
    = (x.regimen, left(x.aduana, 120), left(x.agente_aduanero, 160), coalesce(x.categorias, '{}'), coalesce(x.preferencia, false), coalesce(x.exencion, false), coalesce(x.diferencia, false), nullif(upper(btrim(left(x.duca, 60))), ''), x.transmitida, x.selectivo, x.revision, x.levante, x.valor_usd, coalesce(x.dai, 0), coalesce(x.iva, 0), coalesce(x.otros, 0), x.pagado, left(x.archivo, 200), left(x.notas, 1000), public.alm_quien(), now()) where documento_id = d.id;
  if nullif(btrim(x.duca), '') is not null then update public.alm_fl_documentos set declaracion = upper(btrim(left(x.duca, 60))) where id = d.id and declaracion is distinct from upper(btrim(left(x.duca, 60))); end if;
  perform public.alm_dl_sincronizar_int(d.id);
end $f$;
-- p: { id | documento_id + nombre + etapa, estado, numero, emisor, emitido, vence, adjunto_id, original, motivo, nota, bloquea, quitar }
create or replace function public.alm_dl_papel(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $f$
declare k public.alm_dl_papeles; x public.alm_dl_papeles; d public.alm_fl_documentos; r public.alm_dl_reglas;
begin
  if p->>'id' is not null then select * into k from public.alm_dl_papeles where id = (p->>'id')::bigint; if k.id is null then raise exception 'El documento ya no está en la lista.'; end if; end if;
  d := public.alm_fl_abierto_int(coalesce(k.documento_id, (p->>'documento_id')::bigint)); if d.clase <> 'OPERACIÓN' then raise exception 'Los documentos se controlan desde el embarque.'; end if;
  if (p->>'quitar')::boolean then if k.regla_id is not null then raise exception 'Lo exige una regla: márcalo como «No aplica» y escribe el motivo.'; end if; delete from public.alm_dl_papeles where id = k.id; return null; end if;
  if k.id is null then
    if nullif(btrim(p->>'nombre'), '') is null then raise exception 'Escribe el nombre del documento.'; end if;
    insert into public.alm_dl_papeles (organizacion_id, localidad_id, documento_id, nombre, etapa, bloquea, limite, ejemplo) values (d.organizacion_id, d.localidad_id, d.id, left(btrim(p->>'nombre'), 200), p->>'etapa', coalesce((p->>'bloquea')::boolean, false), (p->>'limite')::date, d.ejemplo) returning * into k;
  end if;
  x := jsonb_populate_record(k, p - array['id', 'organizacion_id', 'localidad_id', 'documento_id', 'regla_id', 'nombre', 'etapa', 'bloquea', 'cliente', 'limite', 'ejemplo', 'creado_en', 'recibido_en', 'revisado_en', 'revisado_por']); select * into r from public.alm_dl_reglas where id = k.regla_id;
  if x.emitido > public.alm_hoy() then raise exception 'La fecha de emisión todavía no llega.'; end if; if x.vence < x.emitido then raise exception 'El documento vence antes de su emisión.'; end if;
  if x.adjunto_id is not null and not exists (select 1 from public.alm_fl_adjuntos a where a.id = x.adjunto_id and a.documento_id = d.id) then raise exception 'El archivo es de otro embarque.'; end if;
  if x.estado in ('RECHAZADO', 'NO APLICA') and nullif(btrim(x.motivo), '') is null then raise exception 'Escribe el motivo.'; end if;
  if x.estado = 'APROBADO' then
    if nullif(btrim(x.numero), '') is null and x.adjunto_id is null then raise exception 'Para aprobar «%» escribe su número o adjunta el archivo.', k.nombre; end if;
    if r.con_numero and nullif(btrim(x.numero), '') is null then raise exception 'Escribe el número de «%».', k.nombre; end if; if r.con_vencimiento and x.vence is null and nullif(btrim(x.nota), '') is null then raise exception 'Escribe hasta cuándo vale «%», o anota por qué no vence.', k.nombre; end if;
    if x.vence < public.alm_hoy() then raise exception '«%» venció el %.', k.nombre, to_char(x.vence, 'DD/MM/YYYY'); end if;
  end if;
  update public.alm_dl_papeles set estado = x.estado, numero = nullif(btrim(left(x.numero, 80)), ''), emisor = left(x.emisor, 200), emitido = x.emitido, vence = x.vence, adjunto_id = x.adjunto_id, original = coalesce(x.original, false), nota = nullif(btrim(left(x.nota, 500)), ''), motivo = case when x.estado in ('RECHAZADO', 'NO APLICA') then left(btrim(x.motivo), 300) end,
    recibido_en = case when x.estado in ('RECIBIDO', 'APROBADO', 'RECHAZADO') then coalesce(k.recibido_en, now()) end, revisado_en = case when x.estado in ('APROBADO', 'RECHAZADO', 'NO APLICA') then case when x.estado = k.estado then k.revisado_en else now() end end, revisado_por = case when x.estado in ('APROBADO', 'RECHAZADO', 'NO APLICA') then case when x.estado = k.estado then k.revisado_por else public.alm_quien() end end where id = k.id;
  if x.estado <> k.estado and x.estado in ('APROBADO', 'RECHAZADO', 'NO APLICA') then perform public.alm_fl_evento_int(d.id, case x.estado when 'APROBADO' then 'Documento aprobado' when 'RECHAZADO' then 'Documento rechazado' else 'Documento que no aplica' end, concat_ws(' · ', k.nombre, x.numero, x.motivo), false); end if;
  -- El número de la DUCA aprobada pasa al trámite y al embarque.
  if x.estado = 'APROBADO' and r.codigo like 'DUCA%' then
    insert into public.alm_dl_tramites (documento_id, organizacion_id, localidad_id, duca, transmitida, modificado_por) values (d.id, d.organizacion_id, d.localidad_id, upper(btrim(x.numero)), x.emitido, public.alm_quien()) on conflict (documento_id) do update set duca = excluded.duca, transmitida = coalesce(excluded.transmitida, public.alm_dl_tramites.transmitida);
    update public.alm_fl_documentos set declaracion = left(upper(btrim(x.numero)), 60) where id = d.id;
  end if; return k.id;
end $f$;

-- ---------- 4. Consultas ----------
create or replace function public.alm_dl_datos(p_loc bigint, p_que text, p jsonb default '{}') returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare v_org bigint := (select organizacion_id from public.localidades where id = p_loc); v_d date := (p->>'desde')::date; v_h date := (p->>'hasta')::date; v_id bigint := (p->>'id')::bigint; v_hoy date := public.alm_hoy();
begin
  if v_org is null or not (v_org = any (public.alm_organizaciones())) then raise exception 'No tienes acceso a los almacenes de esta empresa.' using errcode = '42501'; end if;
  if p_que = 'reglas' then
    return coalesce((select jsonb_agg(to_jsonb(r) - array['organizacion_id', 'localidad_id', 'creado_por', 'creado_por_nombre', 'creado_en', 'modificado_por'] order by r.orden, r.id) from public.alm_dl_reglas r where r.localidad_id = p_loc), '[]');
  elsif p_que = 'expediente' then
    -- Un embarque trae su lista; una cotización o una reserva, lo que se le va a pedir.
    return (select jsonb_build_object('reglas', (select count(*) from public.alm_dl_reglas where localidad_id = p_loc), 'tramite', (select to_jsonb(t) from public.alm_dl_tramites t where t.documento_id = d.id),
      'papeles', case when d.clase = 'OPERACIÓN' then coalesce((select jsonb_agg(to_jsonb(k) || jsonb_build_object('codigo', r.codigo, 'entidad', r.entidad, 'base_legal', r.base_legal, 'fuente', r.fuente, 'respaldo', r.respaldo, 'papel', r.papel, 'ayuda', r.notas, 'con_numero', r.con_numero, 'con_vencimiento', r.con_vencimiento, 'archivo', a.nombre, 'listo', public.alm_dl_listo_int(k.estado, k.vence)) order by public.alm_dl_orden_int(k.etapa), r.orden nulls last, k.id) from public.alm_dl_papeles k left join public.alm_dl_reglas r on r.id = k.regla_id left join public.alm_fl_adjuntos a on a.id = k.adjunto_id where k.documento_id = d.id), '[]')
        else coalesce((select jsonb_agg(jsonb_build_object('nombre', r.nombre, 'etapa', r.etapa, 'entidad', r.entidad, 'base_legal', r.base_legal, 'fuente', r.fuente, 'respaldo', r.respaldo, 'bloquea', r.bloquea, 'cliente', r.cliente, 'limite', x.limite, 'ayuda', r.notas) order by public.alm_dl_orden_int(r.etapa), r.orden) from public.alm_dl_aplican_int(d.id) x join public.alm_dl_reglas r on r.id = x.regla_id), '[]') end,
      'autorizaciones', coalesce((select jsonb_agg(to_jsonb(z) order by z.id desc) from public.alm_dl_autorizaciones z where z.documento_id = d.id), '[]'),
      'licencias', coalesce((select jsonb_agg(jsonb_build_object('titular', h.titular, 'nombre', h.nombre, 'documento', h.documento, 'vence', h.vence) order by h.vence) from public.alm_dl_habilitaciones h where h.localidad_id = p_loc and h.activo and h.vence <= v_hoy + h.aviso and h.ejemplo <= d.ejemplo and (h.titular = 'EMPRESA' or h.cliente_id = d.cliente_id or h.catalogo_id = d.transportista_id)), '[]')) from public.alm_fl_documentos d where d.id = v_id and d.localidad_id = p_loc);
  elsif p_que = 'control' then
    return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'numero', d.numero, 'nivel', d.nivel, 'estado', d.estado, 'fecha', d.fecha, 'tercero', d.tercero, 'modo', d.modo, 'sentido', d.sentido, 'origen', o.nombre, 'destino', e.nombre, 'transportista', x.nombre, 'sale', d.sale, 'llega', d.llega, 'arribo', d.arribo, 'guia', coalesce(d.guia, d.guia_master), 'ejemplo', d.ejemplo,
        'duca', coalesce(t.duca, d.declaracion), 'transmitida', t.transmitida, 'levante', t.levante, 'selectivo', t.selectivo, 'agente', t.agente_aduanero, 'regimen', t.regimen, 'usd', coalesce(t.valor_usd, 0), 'dai', coalesce(t.dai, 0), 'iva', coalesce(t.iva, 0), 'otros', coalesce(t.otros, 0), 'pagado', t.pagado, 'archivo', t.archivo, 'conserva', (coalesce(t.transmitida, d.arribo, d.sale, d.fecha) + interval '5 years')::date,
        'total', c.total, 'listos', c.listos, 'revisar', c.revisar, 'tarde', c.tarde, 'pronto', c.pronto, 'vencidos', c.vencidos, 'etapas', c.etapas, 'autorizado', (select count(*) from public.alm_dl_autorizaciones z where z.documento_id = d.id), 'faltan', public.alm_dl_faltan_int(d.id, case d.estado when 'ABIERTA' then 'SALIDA' when 'EN TRÁNSITO' then 'LIBERACIÓN' when 'ARRIBADA' then 'LIBERACIÓN' else 'ENTREGA' end)) order by c.tarde desc, coalesce(d.arribo, d.llega), d.numero)
      from public.alm_fl_documentos d left join public.alm_dl_tramites t on t.documento_id = d.id left join public.alm_fl_catalogos o on o.id = d.origen_id left join public.alm_fl_catalogos e on e.id = d.destino_id left join public.alm_fl_catalogos x on x.id = d.transportista_id
      cross join lateral (select count(*) total, count(*) filter (where k.l) listos, count(*) filter (where k.estado = 'RECIBIDO') revisar, count(*) filter (where not k.l and k.limite < v_hoy) tarde, count(*) filter (where not k.l and k.limite between v_hoy and v_hoy + 3) pronto, count(*) filter (where k.estado = 'APROBADO' and k.vence < v_hoy) vencidos,
          (select jsonb_object_agg(y.etapa, jsonb_build_array(y.l, y.n)) from (select q.etapa, count(*) n, count(*) filter (where public.alm_dl_listo_int(q.estado, q.vence)) l from public.alm_dl_papeles q where q.documento_id = d.id group by 1) y) etapas
        from (select q.*, public.alm_dl_listo_int(q.estado, q.vence) l from public.alm_dl_papeles q where q.documento_id = d.id) k) c
      where d.localidad_id = p_loc and d.clase = 'OPERACIÓN' and d.estado <> 'ANULADA' and (d.fecha between coalesce(v_d, d.fecha) and coalesce(v_h, d.fecha) or (d.estado <> 'CERRADA' and not coalesce((p->>'solo')::boolean, false)))), '[]');
  elsif p_que = 'papeles' then
    return coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'doc_id', d.id, 'doc', d.numero, 'fecha', d.fecha, 'tercero', d.tercero, 'modo', d.modo, 'sentido', d.sentido, 'embarque', d.estado, 'nombre', k.nombre, 'codigo', r.codigo, 'etapa', k.etapa, 'entidad', coalesce(r.entidad, k.emisor), 'bloquea', k.bloquea, 'cliente', k.cliente, 'limite', k.limite, 'estado', k.estado, 'numero', k.numero, 'emitido', k.emitido, 'vence', k.vence, 'adjunto_id', k.adjunto_id, 'original', k.original, 'motivo', k.motivo, 'recibido', k.recibido_en, 'revisado', k.revisado_en, 'revisa', k.revisado_por, 'base_legal', r.base_legal, 'respaldo', r.respaldo, 'listo', public.alm_dl_listo_int(k.estado, k.vence), 'ejemplo', k.ejemplo) order by k.limite nulls last, d.numero, k.id)
      from public.alm_dl_papeles k join public.alm_fl_documentos d on d.id = k.documento_id left join public.alm_dl_reglas r on r.id = k.regla_id where k.localidad_id = p_loc and d.estado <> 'ANULADA' and (d.fecha between coalesce(v_d, d.fecha) and coalesce(v_h, d.fecha) or (d.estado <> 'CERRADA' and not coalesce((p->>'solo')::boolean, false)))), '[]');
  elsif p_que = 'autorizaciones' then
    return coalesce((select jsonb_agg(to_jsonb(z) || jsonb_build_object('doc', d.numero, 'tercero', d.tercero) order by z.fecha desc) from public.alm_dl_autorizaciones z join public.alm_fl_documentos d on d.id = z.documento_id where z.localidad_id = p_loc and (z.fecha at time zone 'America/Guatemala')::date between coalesce(v_d, '2000-01-01') and coalesce(v_h, v_hoy)), '[]');
  elsif p_que = 'licencias' then
    return coalesce((select jsonb_agg(to_jsonb(h) || jsonb_build_object('cliente', c.nombre, 'transportista', x.nombre) order by h.vence nulls last, h.id) from public.alm_dl_habilitaciones h left join public.clientes c on c.id = h.cliente_id left join public.alm_fl_catalogos x on x.id = h.catalogo_id where h.localidad_id = p_loc), '[]');
  end if; raise exception 'Consulta desconocida.';
end $f$;

-- ---------- 5. Portal: el cliente ve qué documentos debe entregar y los envía ----------
create or replace function public.alm_dl_portal(p_token text) returns jsonb language plpgsql stable security definer set search_path = '' as $f$
declare t public.alm_portales := public.alm_portal_int(p_token);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'doc_id', k.documento_id, 'nombre', k.nombre, 'estado', case when public.alm_dl_listo_int(k.estado, k.vence) then 'APROBADO' when k.estado = 'APROBADO' then 'VENCIDO' else k.estado end, 'limite', k.limite, 'motivo', case when k.estado = 'RECHAZADO' then k.motivo end, 'ayuda', r.notas) order by public.alm_dl_orden_int(k.etapa), k.id)
    from public.alm_dl_papeles k join public.alm_fl_documentos d on d.id = k.documento_id left join public.alm_dl_reglas r on r.id = k.regla_id where d.localidad_id = t.localidad_id and d.cliente_id = t.cliente_id and d.nivel <> 'MÁSTER' and d.estado not in ('CERRADA', 'ANULADA') and k.cliente and k.estado <> 'NO APLICA'), '[]');
end $f$;
create or replace function public.alm_dl_portal_enviar(p_token text, p_id bigint, p jsonb) returns void language plpgsql security definer set search_path = '' as $f$
declare t public.alm_portales := public.alm_portal_int(p_token); k public.alm_dl_papeles; v bigint;
begin
  if not t.solicita then raise exception 'Este enlace es solo de consulta.'; end if; perform pg_advisory_xact_lock(4803, t.localidad_id::integer);
  select q.* into k from public.alm_dl_papeles q join public.alm_fl_documentos d on d.id = q.documento_id where q.id = p_id and q.cliente and d.localidad_id = t.localidad_id and d.cliente_id = t.cliente_id and d.nivel <> 'MÁSTER' and d.estado not in ('CERRADA', 'ANULADA') for update of q;
  if k.id is null or k.estado = 'NO APLICA' or public.alm_dl_listo_int(k.estado, k.vence) then raise exception 'Este documento ya no se está pidiendo.'; end if;
  if (select count(*) from public.alm_fl_adjuntos a join public.alm_fl_documentos d on d.id = a.documento_id where d.cliente_id = t.cliente_id and d.localidad_id = t.localidad_id and a.usuario = 'Portal del cliente' and a.fecha > now() - interval '1 day') >= 40 then raise exception 'Llegaste al máximo de archivos por día. Comunícate con el almacén.'; end if;
  insert into public.alm_fl_adjuntos (organizacion_id, localidad_id, documento_id, nombre, datos, visible, usuario, ejemplo) values (k.organizacion_id, k.localidad_id, k.documento_id, left(k.nombre, 150), p->>'datos', true, 'Portal del cliente', k.ejemplo) returning id into v;
  update public.alm_dl_papeles set estado = 'RECIBIDO', adjunto_id = v, numero = coalesce(nullif(btrim(left(p->>'numero', 80)), ''), numero), motivo = null, recibido_en = now(), revisado_en = null, revisado_por = null, vence = case when vence < public.alm_hoy() then null else vence end where id = k.id;
  perform public.alm_fl_evento_int(k.documento_id, 'El cliente envió un documento', k.nombre, true);
end $f$;

-- ---------- 6. Quién puede ejecutar cada función ----------
do $$
declare r record;
begin
  for r in select p.oid::regprocedure f, p.proname n from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'alm\_dl\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    if r.n like 'alm\_dl\_portal%' then execute format('grant execute on function %s to anon, authenticated', r.f); elsif r.n in ('alm_dl_base', 'alm_dl_autorizar', 'alm_dl_tramite', 'alm_dl_papel', 'alm_dl_datos') then execute format('grant execute on function %s to authenticated', r.f); end if;
  end loop;
end $$;
notify pgrst, 'reload schema';
