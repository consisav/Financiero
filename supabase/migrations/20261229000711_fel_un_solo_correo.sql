-- =============================================================================
-- 711 · FEL: un solo correo por emisor y por receptor en el XML del DTE
-- El esquema de la SAT que valida COFIDI no acepta «a@x.com, b@x.com» en
-- CorreoEmisor y rechazaba el documento con el código 997. Ahora va el primero
-- que sea válido, y lo mismo se aplica al correo del cliente. Lo registrado en
-- Integraciones SAT no cambia. Se puede repetir.
-- =============================================================================

-- ===== Parte 1 · Primer correo válido de un texto =====
create or replace function public.sat_fel_correo(p_texto text) returns text
language sql immutable set search_path to '' as $$
  select lower((regexp_match(p_texto, '[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}'))[1]);
$$;

-- ===== Parte 2 · XML del DTE con ese correo =====
CREATE OR REPLACE FUNCTION public.sat_fel_xml_dte(p_origen text, p_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  f public.facturas_venta; n public.notas_venta; o public.facturas_venta; e public.sat_emisores; c public.clientes;
  v_org bigint; v_loc bigint; v_tipo text; v_exp boolean := false; v_exento boolean := false; v_gen boolean := false; v_mon text; v_fecha timestamptz;
  v_nit text; v_ext text; v_nom text; v_dir text; v_correo text; v_noint text; v_doc_total numeric; v_rec jsonb;
  v_est integer; v_dir_em text; v_cp_em text; v_mun_em text; v_dep_em text;
  v_cp text; v_mun text; v_dep text; v_pais text;
  l record; v_items text := ''; v_frases text := ''; v_comp text := ''; v_lin integer := 0;
  v_q numeric; v_pu numeric; v_pr numeric; v_de numeric; v_to numeric; v_gr numeric; v_iv numeric; v_desc text;
  v_tiva numeric := 0; v_gran numeric := 0; v_err text[] := '{}'; v_xml text; v_esc integer;
  v_aut text; v_serie text; v_num text; v_femi timestamptz; v_isr numeric; v_riva numeric; v_venc date;
begin
  if p_origen = 'FACTURA' then
    select * into f from public.facturas_venta where id = p_id;
    if f.id is null then raise exception 'La factura no existe.'; end if;
    v_org := f.organizacion_id; v_loc := f.localidad_id; v_tipo := coalesce(nullif(trim(f.tipo_dte), ''), 'FACT'); v_fecha := f.fecha_emision;
    v_nit := f.nit; v_ext := f.nit_externo; v_nom := f.nombre; v_dir := f.direccion; v_correo := f.correo; v_noint := coalesce(nullif(trim(f.no_interno), ''), 'F-' || f.numero);
    v_exp := nullif(trim(f.incoterm), '') is not null or upper(coalesce(f.tipo_factura, '') || ' ' || coalesce(f.tipo_documento, '')) like '%EXPORTA%';
    v_exento := coalesce(f.exento_iva, false) or v_exp; v_gen := coalesce(f.generico, false);
    v_mon := coalesce((select iso from public.monedas where id = f.moneda_id), 'GTQ');
    v_doc_total := case when v_mon = 'GTQ' then f.total else coalesce(f.total_mi, f.total) end;
    if f.cliente_id is not null then select * into c from public.clientes where id = f.cliente_id; end if;
  elsif p_origen = 'NOTA' then
    select * into n from public.notas_venta where id = p_id;
    if n.id is null then raise exception 'La nota no existe.'; end if;
    v_org := n.organizacion_id; v_loc := n.localidad_id; v_fecha := n.fecha_emision;
    v_tipo := coalesce(nullif(trim(n.tipo_dte), ''), case upper(n.tipo) when 'CRÉDITO' then 'NCRE' when 'DÉBITO' then 'NDEB' else 'NABN' end);
    v_nit := n.nit; v_ext := n.nit_externo; v_nom := n.nombre; v_dir := n.direccion; v_correo := n.correo;
    v_noint := 'N' || case v_tipo when 'NCRE' then 'C' when 'NDEB' then 'D' else 'A' end || '-' || n.numero;
    if n.factura_id is not null then select * into o from public.facturas_venta where id = n.factura_id; end if;
    v_exp := o.id is not null and (nullif(trim(o.incoterm), '') is not null or upper(coalesce(o.tipo_factura, '')) like '%EXPORTA%');
    v_exento := coalesce(n.exento_iva, false) or coalesce(o.exento_iva, false) or v_exp;
    v_mon := coalesce((select iso from public.monedas where id = n.moneda_id), 'GTQ');
    v_doc_total := case when v_mon = 'GTQ' then n.valor else coalesce(n.valor_mi, n.valor) end;
    if n.cliente_id is not null then select * into c from public.clientes where id = n.cliente_id; end if;
    v_aut := coalesce(nullif(trim(o.autorizacion), ''), nullif(trim(n.autorizacion_documento_anterior), ''));
    v_serie := coalesce(nullif(trim(o.serie), ''), nullif(trim(n.serie_documento_anterior), ''));
    v_num := coalesce(nullif(trim(o.numero_dte), ''), nullif(trim(n.dte_documento_anterior), ''));
    v_femi := coalesce(o.fecha_emision, n.emision_documento_anterior at time zone 'America/Guatemala');
    if v_tipo in ('NCRE', 'NDEB') and v_aut is null then v_err := v_err || 'La nota no tiene la autorización de la factura de origen.'; end if;
  else
    raise exception 'Origen no válido: %', p_origen;
  end if;
  -- «FEXP» es un tipo interno: ante la SAT es una factura (FACT) con el atributo Exp="SI".
  if v_tipo = 'FEXP' then v_tipo := 'FACT'; v_exp := true; v_exento := true; end if;

  -- Emisor y establecimiento
  select * into e from public.sat_emisores where localidad_id = v_loc order by id limit 1;
  if e.id is null or nullif(trim(e.nit), '') is null then raise exception 'Configura el emisor FEL (NIT, nombre y afiliación) de este establecimiento en Integraciones SAT.'; end if;
  select s.codigo, s.direccion, s.codigo_postal, s.municipio, s.departamento into v_est, v_dir_em, v_cp_em, v_mun_em, v_dep_em
    from public.sat_establecimientos s where s.localidad_id = v_loc and coalesce(s.activo, true) order by s.codigo limit 1;

  -- Receptor
  v_rec := public.sat_fel_id_receptor(v_nit, v_ext, c.tipo_documento, v_exp);
  if c.id is not null then
    select m.nombre, nullif(m.cod_postal, '') into v_mun, v_cp from public.municipios m where m.id = c.municipio_id;
    select d.nombre into v_dep from public.departamentos d where d.id = c.departamento_id;
    select p.iso2 into v_pais from public.paises p where p.id = coalesce(case when v_exp then c.exp_pais_id end, c.pais_id);
    v_cp := coalesce(nullif(trim(c.codigo_postal), ''), v_cp);
  end if;
  v_pais := coalesce(nullif(trim(v_pais), ''), case when v_exp then null else 'GT' end, 'GT');
  v_cp := coalesce(v_cp, case when v_pais = 'GT' then '01001' else '00000' end);

  -- Frases del emisor (una por tipo, como las certificó el sistema anterior): las de tipo 4 (exenciones) solo cuando el
  -- documento va exento, con su escenario: 1 exportación, 9 medicamentos genéricos, 22 notas cuyo origen no lleva IVA.
  v_esc := case when not v_exento then null when v_exp then 1 when p_origen = 'NOTA' then 22 when v_gen then 9 end;
  select string_agg(format('<dte:Frase TipoFrase="%s" CodigoEscenario="%s"/>', z.tipo, z.escenario), '' order by z.tipo) into v_frases
    from (select distinct on (s.tipo) s.tipo, s.escenario
            from public.sat_emisor_frases ef join public.sat_frases s on s.id = ef.frase_id
           where ef.localidad_id = v_loc
             and (s.tipo <> 4 or (v_exento and s.escenario = coalesce(v_esc, (select min(s2.escenario) from public.sat_emisor_frases e2 join public.sat_frases s2 on s2.id = e2.frase_id
                                                                             where e2.localidad_id = v_loc and s2.tipo = 4 and s2.escenario not in (1, 9, 22)))))
           order by s.tipo, s.escenario) z;

  -- Ítems con su IVA
  for l in
    select x.linea, x.descripcion, x.tipo, x.cantidad, x.unidad_medida, x.lote, x.fecha_vencimiento,
           case when v_mon = 'GTQ' then x.precio else coalesce(x.precio_mi, x.precio) end pu,
           case when v_mon = 'GTQ' then x.total else coalesce(x.total_mi, x.total) end tot,
           case when v_mon = 'GTQ' then x.descuento else coalesce(x.descuento_mi, x.descuento) end des
      from (select linea, descripcion, tipo, cantidad, unidad_medida, lote, fecha_vencimiento, precio, precio_mi, total, total_mi, descuento, descuento_mi
              from public.factura_venta_lineas where p_origen = 'FACTURA' and factura_id = p_id
            union all
            select linea, descripcion, tipo, cantidad, unidad_medida, lote, fecha_vencimiento, precio, precio_mi, total, total_mi, 0, 0
              from public.nota_venta_lineas where p_origen = 'NOTA' and nota_id = p_id) x
     order by x.linea
  loop
    v_lin := v_lin + 1;
    v_q := coalesce(nullif(l.cantidad, 0), 1); v_to := round(coalesce(l.tot, 0), 2); v_de := round(coalesce(l.des, 0), 2); v_pu := coalesce(l.pu, 0);
    if v_de > 0 and abs(round(v_q * v_pu, 2) - v_de - v_to) <= 0.01 then v_pr := round(v_q * v_pu, 2); else v_pr := v_to; v_de := 0; end if;
    if abs(round(v_q * v_pu, 2) - v_pr) > 0.01 then v_pu := round(v_pr / v_q, 6); end if;
    if v_to <= 0 then v_err := v_err || format('La línea %s no tiene valor.', l.linea); end if;
    v_desc := coalesce(nullif(trim(l.descripcion), ''), 'PRODUCTO');
    if nullif(trim(l.lote), '') is not null then v_desc := v_desc || ' LOTE: ' || trim(l.lote) || coalesce(' VENCE: ' || to_char(l.fecha_vencimiento, 'DD/MM/YYYY'), ''); end if;
    v_gran := v_gran + v_to;
    v_items := v_items || format('<dte:Item NumeroLinea="%s" BienOServicio="%s"><dte:Cantidad>%s</dte:Cantidad><dte:UnidadMedida>%s</dte:UnidadMedida><dte:Descripcion>%s</dte:Descripcion><dte:PrecioUnitario>%s</dte:PrecioUnitario><dte:Precio>%s</dte:Precio><dte:Descuento>%s</dte:Descuento>',
      v_lin, case when upper(coalesce(l.tipo, '')) like 'SERV%' then 'S' else 'B' end, public.sat_fel_q(v_q), public.sat_fel_x(upper(left(coalesce(nullif(trim(l.unidad_medida), ''), 'UND'), 3))),
      public.sat_fel_x(left(v_desc, 1000)), public.sat_fel_n(v_pu, 6), public.sat_fel_n(v_pr), public.sat_fel_n(v_de));
    if v_tipo not in ('NABN', 'FPEQ') then
      if v_exento then v_gr := v_to; v_iv := 0; else v_gr := round(v_to / 1.12, 2); v_iv := round(v_to / 1.12 * 0.12, 2); end if;
      v_tiva := v_tiva + v_iv;
      v_items := v_items || format('<dte:Impuestos><dte:Impuesto><dte:NombreCorto>IVA</dte:NombreCorto><dte:CodigoUnidadGravable>%s</dte:CodigoUnidadGravable><dte:MontoGravable>%s</dte:MontoGravable><dte:MontoImpuesto>%s</dte:MontoImpuesto></dte:Impuesto></dte:Impuestos>',
        case when v_exento then 2 else 1 end, public.sat_fel_n(v_gr), public.sat_fel_n(v_iv));
    end if;
    v_items := v_items || format('<dte:Total>%s</dte:Total></dte:Item>', public.sat_fel_n(v_to));
  end loop;
  if v_lin = 0 then v_err := v_err || 'El documento no tiene líneas.'; end if;
  if abs(v_gran - coalesce(v_doc_total, 0)) > 0.05 then v_err := v_err || format('La suma de las líneas (%s) no cuadra con el total del documento (%s).', public.sat_fel_n(v_gran), public.sat_fel_n(v_doc_total)); end if;

  -- Complementos
  if v_exp and v_tipo in ('FACT', 'FCAM') then
    if coalesce(nullif(trim(f.incoterm), ''), nullif(trim(c.exp_incoterm), '')) is null then v_err := v_err || 'La factura de exportación no tiene INCOTERM.'; end if;
    v_comp := v_comp || format('<dte:Complemento IDComplemento="Exportacion" NombreComplemento="Exportacion" URIComplemento="http://www.sat.gob.gt/face2/ComplementoExportaciones/0.1.0"><cex:Exportacion xmlns:cex="http://www.sat.gob.gt/face2/ComplementoExportaciones/0.1.0" Version="1"><cex:NombreConsignatarioODestinatario>%s</cex:NombreConsignatarioODestinatario><cex:DireccionConsignatarioODestinatario>%s</cex:DireccionConsignatarioODestinatario>%s<cex:NombreComprador>%s</cex:NombreComprador><cex:DireccionComprador>%s</cex:DireccionComprador>%s<cex:INCOTERM>%s</cex:INCOTERM>%s</cex:Exportacion></dte:Complemento>',
      public.sat_fel_x(coalesce(nullif(trim(c.exp_consignatario), ''), nullif(trim(f.envio_nombre), ''), v_nom)),
      public.sat_fel_x(coalesce(nullif(trim(c.exp_direccion), ''), nullif(trim(f.envio_direccion), ''), nullif(trim(f.direccion_envio), ''), v_dir, 'CIUDAD')),
      coalesce('<cex:CodigoConsignatarioODestinatario>' || public.sat_fel_x(nullif(trim(c.exp_codigo_comprador), '')) || '</cex:CodigoConsignatarioODestinatario>', ''),
      public.sat_fel_x(v_nom), public.sat_fel_x(coalesce(nullif(trim(v_dir), ''), 'CIUDAD')),
      coalesce('<cex:CodigoComprador>' || public.sat_fel_x(nullif(trim(c.exp_codigo_comprador), '')) || '</cex:CodigoComprador>', ''),
      public.sat_fel_x(upper(coalesce(nullif(trim(f.incoterm), ''), nullif(trim(c.exp_incoterm), ''), ''))),
      case when nullif(trim(e.codigo_exportador), '') is not null then format('<cex:NombreExportador>%s</cex:NombreExportador><cex:CodigoExportador>%s</cex:CodigoExportador>', public.sat_fel_x(e.nombre_emisor), public.sat_fel_x(e.codigo_exportador)) else '' end);
  end if;
  if v_tipo = 'FCAM' then
    v_venc := coalesce(f.fecha_cobro, (v_fecha at time zone 'America/Guatemala')::date + coalesce(f.dias_credito, 0));
    v_comp := v_comp || format('<dte:Complemento IDComplemento="AbonosFacturaCambiaria" NombreComplemento="AbonosFacturaCambiaria" URIComplemento="http://www.sat.gob.gt/dte/fel/CompCambiaria/0.1.0"><cfc:AbonosFacturaCambiaria xmlns:cfc="http://www.sat.gob.gt/dte/fel/CompCambiaria/0.1.0" Version="1"><cfc:Abono><cfc:NumeroAbono>1</cfc:NumeroAbono><cfc:FechaVencimiento>%s</cfc:FechaVencimiento><cfc:MontoAbono>%s</cfc:MontoAbono></cfc:Abono></cfc:AbonosFacturaCambiaria></dte:Complemento>',
      to_char(v_venc, 'YYYY-MM-DD'), public.sat_fel_n(v_gran));
  end if;
  if v_tipo = 'FESP' then
    v_isr := coalesce(nullif(f.monto_retencion_isr, 0), round(v_gran / 1.12 * 0.05, 2)); v_riva := coalesce(nullif(f.monto_retencion_iva, 0), v_tiva);
    v_comp := v_comp || format('<dte:Complemento IDComplemento="FESP" NombreComplemento="RetencionesFacturaEspecial" URIComplemento="#RetencionesFacturaEspecial"><cfe:RetencionesFacturaEspecial xmlns:cfe="http://www.sat.gob.gt/face2/ComplementoFacturaEspecial/0.1.0" Version="1"><cfe:RetencionISR>%s</cfe:RetencionISR><cfe:RetencionIVA>%s</cfe:RetencionIVA><cfe:TotalMenosRetenciones>%s</cfe:TotalMenosRetenciones></cfe:RetencionesFacturaEspecial></dte:Complemento>',
      public.sat_fel_n(v_isr), public.sat_fel_n(v_riva), public.sat_fel_n(v_gran - v_isr - v_riva));
  end if;
  if v_tipo in ('NCRE', 'NDEB') then
    v_comp := v_comp || format('<dte:Complemento IDComplemento="ReferenciasNota" NombreComplemento="ReferenciasNota" URIComplemento="http://www.sat.gob.gt/face2/ComplementoReferenciaNota/0.1.0"><cno:ReferenciasNota xmlns:cno="http://www.sat.gob.gt/face2/ComplementoReferenciaNota/0.1.0" Version="1" NumeroAutorizacionDocumentoOrigen="%s" FechaEmisionDocumentoOrigen="%s" MotivoAjuste="%s"%s%s/></dte:Complemento>',
      public.sat_fel_x(upper(coalesce(v_aut, ''))), coalesce(to_char(v_femi at time zone 'America/Guatemala', 'YYYY-MM-DD'), ''), public.sat_fel_x(left(coalesce(nullif(trim(n.motivo), ''), 'AJUSTE'), 255)),
      coalesce(' SerieDocumentoOrigen="' || public.sat_fel_x(v_serie) || '"', ''), coalesce(' NumeroDocumentoOrigen="' || public.sat_fel_x(v_num) || '"', ''));
  end if;

  v_xml := '<?xml version="1.0" encoding="UTF-8"?>'
    || '<dte:GTDocumento xmlns:ds="http://www.w3.org/2000/09/xmldsig#" xmlns:cfc="http://www.sat.gob.gt/dte/fel/CompCambiaria/0.1.0" xmlns:cno="http://www.sat.gob.gt/face2/ComplementoReferenciaNota/0.1.0" xmlns:cex="http://www.sat.gob.gt/face2/ComplementoExportaciones/0.1.0" xmlns:cfe="http://www.sat.gob.gt/face2/ComplementoFacturaEspecial/0.1.0" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" Version="0.1" xmlns:dte="http://www.sat.gob.gt/dte/fel/0.2.0">'
    || '<dte:SAT ClaseDocumento="dte"><dte:DTE ID="DatosCertificados"><dte:DatosEmision ID="DatosEmision">'
    || format('<dte:DatosGenerales Tipo="%s"%s FechaHoraEmision="%s" CodigoMoneda="%s"/>', v_tipo, case when v_exp then ' Exp="SI"' else '' end,
         to_char(coalesce(v_fecha, now()) at time zone 'America/Guatemala', 'YYYY-MM-DD"T"HH24:MI:SS') || '-06:00', v_mon)
    || format('<dte:Emisor NITEmisor="%s" NombreEmisor="%s" CodigoEstablecimiento="%s" NombreComercial="%s"%s AfiliacionIVA="%s"><dte:DireccionEmisor><dte:Direccion>%s</dte:Direccion><dte:CodigoPostal>%s</dte:CodigoPostal><dte:Municipio>%s</dte:Municipio><dte:Departamento>%s</dte:Departamento><dte:Pais>%s</dte:Pais></dte:DireccionEmisor></dte:Emisor>',
         public.sat_fel_x(upper(regexp_replace(e.nit, '[-. ]', '', 'g'))), public.sat_fel_x(e.nombre_emisor), coalesce(v_est, 1), public.sat_fel_x(coalesce(nullif(trim(e.nombre_comercial), ''), e.nombre_emisor)),
         coalesce(' CorreoEmisor="' || public.sat_fel_x(public.sat_fel_correo(e.correo_emisor)) || '"', ''), public.sat_fel_x(coalesce(nullif(trim(e.afiliacion_iva), ''), 'GEN')),
         public.sat_fel_x(coalesce(nullif(trim(v_dir_em), ''), nullif(trim(e.direccion), ''), 'CIUDAD')), public.sat_fel_x(coalesce(nullif(trim(v_cp_em), ''), nullif(trim(e.codigo_postal), ''), '01001')),
         public.sat_fel_x(coalesce(nullif(trim(v_mun_em), ''), nullif(trim(e.municipio), ''), '.')), public.sat_fel_x(coalesce(nullif(trim(v_dep_em), ''), nullif(trim(e.departamento), ''), '.')), public.sat_fel_x(coalesce(nullif(trim(e.pais), ''), 'GT')))
    || format('<dte:Receptor IDReceptor="%s"%s NombreReceptor="%s"%s><dte:DireccionReceptor><dte:Direccion>%s</dte:Direccion><dte:CodigoPostal>%s</dte:CodigoPostal><dte:Municipio>%s</dte:Municipio><dte:Departamento>%s</dte:Departamento><dte:Pais>%s</dte:Pais></dte:DireccionReceptor></dte:Receptor>',
         public.sat_fel_x(v_rec ->> 'id'), coalesce(' TipoEspecial="' || (v_rec ->> 'especial') || '"', ''), public.sat_fel_x(coalesce(nullif(trim(v_nom), ''), 'CONSUMIDOR FINAL')),
         coalesce(' CorreoReceptor="' || nullif(public.sat_fel_x(public.sat_fel_correo(v_correo)), '') || '"', ''),
         public.sat_fel_x(coalesce(nullif(trim(v_dir), ''), 'CIUDAD')), public.sat_fel_x(v_cp), public.sat_fel_x(coalesce(nullif(trim(v_mun), ''), '.')), public.sat_fel_x(coalesce(nullif(trim(v_dep), ''), '.')), public.sat_fel_x(v_pais))
    || coalesce('<dte:Frases>' || nullif(v_frases, '') || '</dte:Frases>', '')
    || '<dte:Items>' || v_items || '</dte:Items>'
    || '<dte:Totales>' || case when v_tipo not in ('NABN', 'FPEQ') then format('<dte:TotalImpuestos><dte:TotalImpuesto NombreCorto="IVA" TotalMontoImpuesto="%s"/></dte:TotalImpuestos>', public.sat_fel_n(v_tiva)) else '' end
    || format('<dte:GranTotal>%s</dte:GranTotal></dte:Totales>', public.sat_fel_n(v_gran))
    || coalesce('<dte:Complementos>' || nullif(v_comp, '') || '</dte:Complementos>', '')
    || '</dte:DatosEmision></dte:DTE>'
    || format('<dte:Adenda><NoInterno>%s</NoInterno></dte:Adenda>', public.sat_fel_x(v_noint))
    || '</dte:SAT></dte:GTDocumento>';

  return jsonb_build_object('xml', v_xml, 'organizacion_id', v_org, 'localidad_id', v_loc, 'tipo_dte', v_tipo, 'no_interno', v_noint, 'gran_total', v_gran,
    'total_iva', v_tiva, 'nit_emisor', upper(regexp_replace(e.nit, '[-. ]', '', 'g')), 'receptor', v_rec ->> 'id', 'exportacion', v_exp, 'exento', v_exento, 'errores', to_jsonb(v_err));
end;
$function$;

notify pgrst, 'reload schema';
