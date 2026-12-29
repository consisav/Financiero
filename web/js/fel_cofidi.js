// Certificación en línea con COFIDI (Edge Function «fel-cofidi», migración 166).
// window.FEL_COFIDI.enviar(sb, { origen: 'FACTURA'|'NOTA', id, proceso: 'CERTIFICAR'|'ANULAR'|'CONSULTAR', motivo })
// devuelve { ok, estado, mensaje, autorizacion, serie, numero_dte, ... } o lanza un Error con el motivo.
// Al certificar, si el último envío del documento se quedó sin respuesta, primero consulta en COFIDI para no
// certificarlo dos veces.
(function () {
  async function invocar(sb, body) {
    const { data, error } = await sb.functions.invoke('fel-cofidi', { body });
    if (error) {
      let detalle = error.message || String(error);
      try { const j = await error.context?.json?.(); if (j?.error) detalle = j.error; } catch (_) { /* sin cuerpo */ }
      if (error.context?.status === 404 || /Failed to send|not found|404/i.test(detalle)) throw new Error('La función «fel-cofidi» no está instalada en Supabase (Edge Functions).');
      throw new Error(detalle);
    }
    if (data && data.ok === false && data.error && !data.estado) throw new Error(data.error);
    return data;
  }

  async function enviar(sb, { origen, id, proceso = 'CERTIFICAR', motivo = null }) {
    if (proceso === 'CERTIFICAR') {
      const campo = origen === 'NOTA' ? 'nota_venta_id' : 'factura_venta_id';
      const { data: ult } = await sb.from('sat_fel_procesos').select('id, estado, http_status').eq(campo, id).eq('proceso', 'CERTIFICAR').order('id', { ascending: false }).limit(1).maybeSingle();
      if (ult && (ult.estado === 'ENVIADO' || (ult.estado === 'ERROR' && !ult.http_status))) {
        const c = await invocar(sb, { origen, id, proceso: 'CONSULTAR' });
        if (c?.ok) return c;
      }
    }
    return invocar(sb, { origen, id, proceso, motivo });
  }

  // ---------- Archivo XML del documento ----------
  // ACTUAL: el que se enviaría ahora · ENVIADO: el último que recibió COFIDI, tal como salió · CERTIFICADO: el que devolvió.
  const texto = (x) => { const t = String(x || '').trim(); if (!t || t.startsWith('<')) return t; try { return new TextDecoder().decode(Uint8Array.from(atob(t), (c) => c.charCodeAt(0))); } catch (_) { return t; } };
  async function xml(sb, { origen, id, cual = 'ACTUAL' }) {
    if (cual === 'ACTUAL') {
      const { data, error } = await sb.rpc('sat_fel_xml_dte', { p_origen: origen, p_id: id });
      if (error) throw new Error(error.message);
      return { xml: data.xml, nombre: `${data.tipo_dte}_${data.no_interno}`, errores: data.errores || [] };
    }
    const cert = cual === 'CERTIFICADO', campo = cert ? 'xml_certificado' : 'xml_dte';
    const { data, error } = await sb.from('sat_fel_procesos').select(`id, tipo_dte, no_interno, estado, ${campo}`).eq(origen === 'NOTA' ? 'nota_venta_id' : 'factura_venta_id', id).eq('proceso', 'CERTIFICAR').not(campo, 'is', null).order('id', { ascending: false }).limit(1).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error(cert ? 'COFIDI no ha devuelto el XML certificado de este documento.' : 'Este documento todavía no se ha enviado a COFIDI.');
    return { xml: texto(data[campo]), nombre: `${data.tipo_dte}_${data.no_interno}_${cert ? 'certificado' : `enviado_${data.id}`}`, errores: [] };
  }
  async function descargarXml(sb, op) {
    try {
      const r = await xml(sb, op), a = document.createElement('a'), nombre = `${r.nombre.replace(/[^\w.-]+/g, '-')}.xml`;
      a.href = URL.createObjectURL(new Blob([r.xml], { type: 'application/xml' })); a.download = nombre; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      if (r.errores.length) alert(`Se generó ${nombre}, pero el documento tiene pendientes: ${r.errores.join(' ')}`); else window.FIN.aviso(`Archivo generado: ${nombre}`);
    } catch (e) { alert(`No se generó el XML: ${e.message}`); }
  }
  const botonesXml = (hay, certificado) => `<div class="vf-pr-notas"><span>Archivo XML para COFIDI</span>${[['ACTUAL', 'Generar XML', 'ti-file-code', 'El XML que se enviaría ahora, con los datos actuales'], ['ENVIADO', 'Enviado', 'ti-file-upload', 'El último XML que se envió a COFIDI, sin cambios'], ...(certificado ? [['CERTIFICADO', 'Certificado', 'ti-file-certificate', 'El XML que devolvió COFIDI']] : [])].map(([k, t, i, n]) => `<button type="button" class="boton secundario-sm" data-accion="xml-fel" data-xml="${k}" ${hay ? `title="${n}"` : 'disabled title="Registra primero el documento"'}><i class="ti ${i}" aria-hidden="true"></i> ${t}</button>`).join('')}</div>`;

  window.FEL_COFIDI = { enviar, xml, descargarXml, botonesXml };
})();
