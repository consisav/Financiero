-- =============================================================================
-- 712 · FEL: la conexión debe apuntar al web service de COFIDI, no al portal
-- Con la URL del portal (…/invoice/login) COFIDI devolvía su página de inicio de
-- sesión y el sistema solo decía «COFIDI no aceptó el documento». Ahora:
--   1. las conexiones con la dirección del portal quedan con la del web service
--      del mismo servidor (no cambia el ambiente ni los secretos),
--   2. no se puede volver a guardar la dirección del portal, y
--   3. si la respuesta es una página web, el mensaje dice qué corregir.
-- Se puede repetir.
-- =============================================================================

-- ===== Parte 1 · Dirección de las conexiones =====
update public.sat_fel_conexiones set url = regexp_replace(url, '^(https?://[^/]+)/.*$', '\1/webservicefront/factwsfront.asmx'), modificado_en = now()
 where url ~* '^https?://[^/]*cofidi[^/]*/invoice(/|$)';

-- ===== Parte 2 · Control de la dirección =====
alter table public.sat_fel_conexiones drop constraint if exists sat_fel_conexiones_url_web_service;
alter table public.sat_fel_conexiones add constraint sat_fel_conexiones_url_web_service check (url is null or (url ~* '^https?://' and url !~* '/invoice(/|$)|/login([/?.]|$)'));

-- ===== Parte 3 · Mensaje cuando responde una página web =====
CREATE OR REPLACE FUNCTION public.sat_fel_registrar_respuesta(p_id bigint, p_http integer, p_respuesta text, p_error text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p public.sat_fel_procesos; v_ok boolean; v_hint text; v_desc text; v_ts text; v_fecha timestamptz; v_serie text; v_num text; v_aut text; v_b64 text; v_xml text; v_estado text; v_dte bigint;
  t text := coalesce(p_respuesta, '');
  tag text;
begin
  select * into p from public.sat_fel_procesos where id = p_id for update;
  if p.id is null then raise exception 'El envío % no existe.', p_id; end if;
  -- Una página web en lugar de la respuesta SOAP: la conexión apunta al portal y el documento no llegó al certificador.
  if p_error is null and t ~* '^\s*<(!doctype\s+html|html)' then
    p_error := 'La dirección de la conexión abre una página web y no el web service de COFIDI: el documento no llegó al certificador. Corrige la URL en Integraciones SAT › Conexión del certificador (termina en factwsfront.asmx).';
  end if;
  -- Extrae el texto de una etiqueta con o sin prefijo de espacio de nombres.
  v_ok := lower(coalesce((regexp_match(t, '<(?:\w+:)?Result>\s*([^<]*?)\s*</(?:\w+:)?Result>'))[1], '')) = 'true';
  v_hint := (regexp_match(t, '<(?:\w+:)?Hint>([^<]*)</(?:\w+:)?Hint>'))[1];
  v_desc := (regexp_match(t, '<(?:\w+:)?Description>([^<]*)</(?:\w+:)?Description>'))[1];
  v_ts := (regexp_match(t, '<(?:\w+:)?TimeStamp>\s*([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2})'))[1];
  v_serie := (regexp_match(t, '<(?:\w+:)?Batch>([^<]*)</(?:\w+:)?Batch>'))[1];
  v_num := (regexp_match(t, '<(?:\w+:)?Serial>([^<]*)</(?:\w+:)?Serial>'))[1];
  v_aut := upper((regexp_match(t, '<(?:\w+:)?DocumentGUID>([^<]*)</(?:\w+:)?DocumentGUID>'))[1]);
  v_b64 := coalesce((regexp_match(t, '<(?:\w+:)?ResponseData1>([^<]*)</(?:\w+:)?ResponseData1>'))[1], (regexp_match(t, '<(?:\w+:)?ResponseData2>([^<]*)</(?:\w+:)?ResponseData2>'))[1]);
  if v_ts is not null then v_fecha := (replace(v_ts, 'T', ' ')::timestamp) at time zone 'America/Guatemala'; end if;
  if nullif(v_b64, '') is not null then
    begin v_xml := convert_from(decode(regexp_replace(v_b64, '\s', '', 'g'), 'base64'), 'UTF8'); exception when others then v_xml := null; end;
  end if;
  if p_error is not null or coalesce(p_http, 0) <> 200 then v_estado := 'ERROR';
  elsif not v_ok then v_estado := 'RECHAZADO';
  elsif p.proceso = 'CERTIFICAR' then v_estado := 'CERTIFICADO';
  elsif p.proceso = 'ANULAR' then v_estado := 'ANULADO';
  else v_estado := 'ENCONTRADO'; end if;

  update public.sat_fel_procesos set estado = v_estado, http_status = p_http, respuesta = left(t, 200000), resultado = case when v_ok then 'true' else 'false' end, hint = v_hint,
    motivo_error = coalesce(p_error, case when not v_ok then coalesce(nullif(v_desc, ''), v_hint, 'COFIDI no aceptó el documento.') end),
    autorizacion = v_aut, serie = v_serie, numero_dte = v_num, fecha_certificacion = coalesce(v_fecha, case when v_ok then now() end), xml_certificado = v_xml, respondido_en = now()
   where id = p_id;

  perform set_config('fin.sat', 'si', true); perform set_config('fin.factura', 'si', true);
  if v_estado in ('CERTIFICADO', 'ENCONTRADO') and v_aut is not null then
    if p.origen = 'FACTURA' then
      update public.facturas_venta set autorizacion = v_aut, serie = v_serie, numero_dte = v_num, fecha_certificacion = coalesce(v_fecha, now()) where id = p.factura_venta_id and nullif(trim(autorizacion), '') is null;
    else
      update public.notas_venta set autorizacion = v_aut, serie = v_serie, numero_dte = v_num, fecha_certificacion = coalesce(v_fecha, now()) where id = p.nota_venta_id and nullif(trim(autorizacion), '') is null;
    end if;
    -- Repositorio de DTE: el documento certificado en línea queda junto al historial migrado.
    if not exists (select 1 from public.sat_dte where localidad_id = p.localidad_id and upper(autorizacion) = v_aut) then
      insert into public.sat_dte (organizacion_id, localidad_id, id_anterior, tipo_dte, no_interno, fecha_emision, moneda, gran_total, total_iva, emisor_nit, receptor_nit, receptor_nombre, receptor_correo,
                                  serie, numero_dte, autorizacion, fecha_certificacion, resultado, factura_venta_id, nota_venta_id, origen)
      select p.organizacion_id, p.localidad_id, -p.id, p.tipo_dte, p.no_interno, d.fecha_emision, coalesce((select iso from public.monedas where id = d.moneda_id), 'GTQ'), p.gran_total, coalesce(d.iva, 0),
             p.nit_emisor, d.nit, d.nombre, d.correo, v_serie, v_num, v_aut, coalesce(v_fecha, now()), 'CERTIFICADO', p.factura_venta_id, p.nota_venta_id, 'EN LÍNEA'
        from (select fecha_emision, moneda_id, iva, nit, nombre, correo from public.facturas_venta where id = p.factura_venta_id
              union all select fecha_emision, moneda_id, null, nit, nombre, correo from public.notas_venta where id = p.nota_venta_id) d
      limit 1 returning id into v_dte;
    end if;
  elsif v_estado = 'ANULADO' then
    if p.origen = 'FACTURA' then
      update public.facturas_venta set estado = 'ANULADA', motivo_anulacion = coalesce(motivo_anulacion, p.motivo), anulada_en = coalesce(anulada_en, now()), anulada_por = coalesce(anulada_por, upper(p.creado_por_nombre)) where id = p.factura_venta_id and estado <> 'ANULADA';
    else
      update public.notas_venta set estado = 'ANULADA', motivo_anulacion = coalesce(motivo_anulacion, p.motivo), anulada_en = coalesce(anulada_en, now()), anulada_por = coalesce(anulada_por, upper(p.creado_por_nombre)) where id = p.nota_venta_id and estado <> 'ANULADA';
    end if;
    update public.sat_dte set estado = 'ANULADO', anulado_en = now(), motivo_anulacion = p.motivo where localidad_id = p.localidad_id and upper(autorizacion) = (select upper(autorizacion) from public.facturas_venta where id = p.factura_venta_id union all select upper(autorizacion) from public.notas_venta where id = p.nota_venta_id limit 1);
  end if;
  perform set_config('fin.sat', '', true); perform set_config('fin.factura', '', true);

  return jsonb_build_object('id', p_id, 'estado', v_estado, 'ok', v_estado in ('CERTIFICADO', 'ANULADO', 'ENCONTRADO'), 'autorizacion', v_aut, 'serie', v_serie, 'numero_dte', v_num,
    'fecha_certificacion', coalesce(v_fecha, case when v_ok then now() end),
    'mensaje', case v_estado when 'CERTIFICADO' then 'Documento certificado por COFIDI.' when 'ANULADO' then 'Documento anulado en la SAT.' when 'ENCONTRADO' then 'COFIDI tiene el documento certificado: se registró su autorización.'
                             when 'RECHAZADO' then coalesce(nullif(v_desc, ''), v_hint, 'COFIDI no aceptó el documento.') else coalesce(p_error, 'COFIDI respondió con el código ' || coalesce(p_http::text, '—') || '.') end);
end;
$function$;

notify pgrst, 'reload schema';
