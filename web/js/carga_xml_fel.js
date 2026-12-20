// Compras · Procesos y Ventas · Procesos · Carga XML FEL (pasos guiados).
//   Carga las facturas electrónicas desde sus archivos XML (los que envían los proveedores por correo o los que se
//   descargan del certificador), sin el archivo de la SAT: se pueden soltar muchos .xml juntos o un .zip.
//   1 Subir: lee cada XML (GTDocumento o GTAnulacionDocumento de la FEL) con emisor, receptor, certificación, totales,
//     impuestos especiales y el detalle de productos.
//   2 Validar: que esté certificado, que el NIT de la empresa sea el receptor (compras) o el emisor (ventas), que no
//     venga repetido, cuáles ya estaban cargadas (se actualizan) y si el total cuadra con el detalle. Un XML de
//     anulación marca su factura como anulada.
//   3 Guardar: crea una carga igual que Carga Facturas SAT (cargas_sat con carga_sat_lineas o carga_sat_ventas_lineas);
//     el detalle de productos queda en «extras». Las compras se clasifican y generan después en Carga Facturas SAT.
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};
  const JSZIP = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';
  const MAX = 3000;
  const nitN = (s) => String(s || '').toUpperCase().replace(/[^0-9K]/g, '');
  const normal = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  // Impuestos de la FEL (NombreCorto) → columna de la carga.
  const IMPUESTOS = [[/^IVA$/, 'iva'], [/^PETROLEO/, 'petroleo'], [/^TURISMO HOSPEDAJE/, 'turismo_hospedaje'], [/^TURISMO PASAJE/, 'turismo_pasaje'],
    [/^TIMBRE/, 'timbre_prensa'], [/^BOMBEROS/, 'bomberos'], [/^TASA MUNICIPAL/, 'tasa_municipal'], [/^BEBIDAS NO ALCOHOL/, 'bebidas_no_alcohol'],
    [/^BEBIDAS/, 'bebidas_alcohol'], [/^TABACO/, 'tabaco'], [/^CEMENTO/, 'cemento'], [/^TARIFA PORTUARIA/, 'tarifa_portuaria']];
  const ESPECIALES = { petroleo: 'Petróleo', turismo_hospedaje: 'Turismo hospedaje', turismo_pasaje: 'Turismo pasaje', timbre_prensa: 'Timbre de prensa', bomberos: 'Bomberos', tasa_municipal: 'Tasa municipal', bebidas_alcohol: 'Bebidas alcohólicas', bebidas_no_alcohol: 'Bebidas no alcohólicas', tabaco: 'Tabaco', cemento: 'Cemento', tarifa_portuaria: 'Tarifa portuaria' };
  const MODOS = {
    COMPRAS: { titulo: 'Facturas recibidas', icono: 'ti-shopping-cart', propio: 'id_receptor', propioTxt: 'receptor', otro: 'nit_emisor', otroNombre: 'nombre_emisor', otroTxt: 'Emisor', tabla: 'carga_sat_lineas',
      ir: ['#/compras/carga-facturas-sat', 'Clasificar y generar en Carga Facturas SAT'], nota: 'Facturas que te emitieron tus proveedores: el NIT de la empresa debe venir como receptor.' },
    VENTAS: { titulo: 'Facturas emitidas', icono: 'ti-receipt', propio: 'nit_emisor', propioTxt: 'emisor', otro: 'id_receptor', otroNombre: 'nombre_receptor', otroTxt: 'Cliente', tabla: 'carga_sat_ventas_lineas',
      ir: ['#/facturacion/facturas-fel-anteriores', 'Ver en Facturas FEL anteriores'], nota: 'Facturas que emitió la empresa: el NIT de la empresa debe venir como emisor.' }
  };
  const ESTADOS = { NUEVA: ['aprobada', 'Nueva'], YA: ['pendiente', 'Se actualiza'], AVISO: ['pendiente', 'Revisar'], ANULA: ['anulada', 'Anulación'], ERROR: ['anulada', 'Rechazada'], REPETIDA: ['anulada', 'Repetida'] };

  let cargaZip = null;
  const libZip = () => cargaZip || (cargaZip = new Promise((ok, mal) => {
    if (window.JSZip) return ok(window.JSZip);
    const s = document.createElement('script'); s.src = JSZIP; s.onload = () => ok(window.JSZip); s.onerror = () => { cargaZip = null; mal(new Error('No se pudo cargar el lector de archivos .zip. Revisa la conexión.')); };
    document.head.appendChild(s);
  }));

  // ---------- Lectura del XML FEL ----------
  const uno = (n, t) => (n ? n.getElementsByTagNameNS('*', t)[0] || null : null);
  const todos = (n, t) => (n ? [...n.getElementsByTagNameNS('*', t)] : []);
  const tx = (n) => (n ? n.textContent.trim() : '');
  const at = (n, a) => (n ? (n.getAttribute(a) || '').trim() : '');
  const num = (v) => { const n = Number(String(v ?? '').replace(/[,\s]/g, '')); return isNaN(n) ? 0 : n; };
  const iso = (v) => { if (!v) return null; const d = new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(v) ? v : `${v.length <= 10 ? `${v}T00:00:00` : v}-06:00`); return isNaN(d) ? null : d.toISOString(); };
  const campoImpuesto = (n) => { const k = IMPUESTOS.find(([re]) => re.test(normal(n))); return k ? k[1] : null; };

  function leerXml(texto, archivo) {
    const doc = new DOMParser().parseFromString(texto.replace(/^﻿/, ''), 'application/xml');
    if (doc.getElementsByTagName('parsererror').length || !doc.documentElement) return { archivo, error: 'No es un XML válido.' };
    const raiz = doc.documentElement.localName;
    if (raiz === 'GTAnulacionDocumento' || uno(doc, 'AnulacionDTE')) {
      const dg = uno(uno(doc, 'AnulacionDTE') || doc, 'DatosGenerales');
      const aut = at(dg, 'NumeroDocumentoAAnular');
      if (!aut) return { archivo, error: 'La anulación no indica el documento que anula.' };
      return { archivo, anulacion: true, numero_autorizacion: aut, nit_emisor: at(dg, 'NITEmisor'), id_receptor: at(dg, 'IDReceptor'), fecha_anulacion: iso(at(dg, 'FechaHoraAnulacion')), motivo: at(dg, 'MotivoAnulacion') };
    }
    if (raiz !== 'GTDocumento' && !uno(doc, 'DatosEmision')) return { archivo, error: 'No es un documento de la FEL (falta GTDocumento).' };
    const dg = uno(doc, 'DatosGenerales'), em = uno(doc, 'Emisor'), re = uno(doc, 'Receptor'), ce = uno(doc, 'Certificacion');
    const aut = uno(ce, 'NumeroAutorizacion');
    const x = {
      archivo, fecha_emision: iso(at(dg, 'FechaHoraEmision')), tipo_dte: at(dg, 'Tipo'), moneda: at(dg, 'CodigoMoneda') || 'GTQ',
      numero_autorizacion: tx(aut), serie: at(aut, 'Serie'), numero: at(aut, 'Numero'),
      nit_emisor: at(em, 'NITEmisor'), nombre_emisor: at(em, 'NombreEmisor'), codigo_establecimiento: at(em, 'CodigoEstablecimiento'), nombre_establecimiento: at(em, 'NombreComercial'),
      clasificacion_emisor: at(em, 'AfiliacionIVA'), id_receptor: at(re, 'IDReceptor'), nombre_receptor: at(re, 'NombreReceptor'),
      nit_certificador: tx(uno(ce, 'NITCertificador')), nombre_certificador: tx(uno(ce, 'NombreCertificador')),
      estado: 'VIGENTE', anulada: false, gran_total: num(tx(uno(uno(doc, 'Totales'), 'GranTotal')))
    };
    todos(uno(doc, 'Totales'), 'TotalImpuesto').forEach((t) => { const k = campoImpuesto(at(t, 'NombreCorto')); if (k) x[k] = r2((x[k] || 0) + num(at(t, 'TotalMontoImpuesto'))); });
    x.items = todos(doc, 'Item').map((it) => ({
      linea: Number(at(it, 'NumeroLinea')) || null, tipo: at(it, 'BienOServicio') === 'S' ? 'Servicio' : 'Bien', cantidad: num(tx(uno(it, 'Cantidad'))), medida: tx(uno(it, 'UnidadMedida')),
      descripcion: tx(uno(it, 'Descripcion')), precio_unitario: num(tx(uno(it, 'PrecioUnitario'))), descuento: num(tx(uno(it, 'Descuento'))), total: num(tx(uno(it, 'Total'))),
      impuestos: todos(it, 'Impuesto').map((i) => ({ nombre: tx(uno(i, 'NombreCorto')), monto: num(tx(uno(i, 'MontoImpuesto'))) }))
    }));
    if (!x.numero_autorizacion) return { ...x, error: 'No está certificado: falta el número de autorización de la SAT.' };
    return x;
  }

  async function leerArchivos(files) {
    const out = [];
    for (const f of files) {
      if (out.length >= MAX) break;
      if (/\.zip$/i.test(f.name)) {
        const Z = await libZip();
        const zip = await Z.loadAsync(await f.arrayBuffer());
        const xs = Object.values(zip.files).filter((z) => !z.dir && /\.xml$/i.test(z.name));
        if (!xs.length) out.push({ archivo: f.name, error: 'El .zip no trae archivos XML.' });
        for (const z of xs) out.push(leerXml(await z.async('string'), `${f.name} › ${z.name.split('/').pop()}`));
      } else if (/\.xml$/i.test(f.name)) out.push(leerXml(await f.text(), f.name));
      else out.push({ archivo: f.name, error: 'Solo se aceptan archivos .xml o .zip (el PDF de la factura no trae los datos).' });
    }
    return out;
  }

  // Para otras pantallas (Obtener Facturas: artículos de una factura desde su XML).
  window.CARGA_XML_FEL = { leerArchivos };

  // ---------- Pantalla ----------
  window.PANTALLAS['carga-xml-fel'] = function (cont, m) {
    const ventasMod = m && m.id === 'facturacion';
    const ctx = montar(cont, { titulo: 'Carga XML FEL', icono: 'ti-file-code', clase: 'bk-movimientos bm-solo vf-facturas sat-sat xf', grupo: ventasMod ? 'Ventas · Procesos' : 'Compras · Procesos' });
    const { sb } = ctx;
    let modo = ventasMod ? 'VENTAS' : 'COMPRAS', emp = null, docs = [], filtro = 'TODAS', buscar = '', abiertas = new Set(), ocupado = false, guardada = null, arrastre = false;
    const M = () => MODOS[modo];

    async function iniciar() {
      if (!(await ctx.cargarBase())) return;
      ctx.filtros('', '');
      await cargarEmpresa();
    }
    let turno = 0;
    async function cargarEmpresa() {
      const t = ++turno;
      emp = null; docs = []; guardada = null;
      if (ctx.sel.loc) {
        const { data } = await sb.from('sat_emisores').select('*').eq('localidad_id', ctx.sel.loc).maybeSingle();
        if (t !== turno) return;
        const l = ctx.localidad(ctx.sel.loc);
        emp = { nit: data?.nit || l?.nit || '', cui: nitN(data?.cui), nombre: data?.nombre_emisor || l?.nombre_comercial || '' };
      }
      pintar();
    }

    // Valida los documentos leídos contra la empresa, entre sí y contra lo ya cargado.
    async function validar(leidos) {
      const propio = nitN(emp?.nit);
      // En personas individuales el receptor puede venir con el CUI (DPI) registrado en Datos del emisor.
      const esPropio = (v) => { const n = nitN(v); return !!n && (n === propio || (!!emp?.cui && n === emp.cui)); };
      const vistos = new Map();
      const lista = leidos.map((x, i) => ({ ...x, id: i + 1 }));
      const auts = [...new Set(lista.filter((x) => !x.error).map((x) => x.numero_autorizacion))];
      const previas = new Map();
      for (let i = 0; i < auts.length; i += 300) {
        const { data } = await sb.from(M().tabla).select('numero_autorizacion, anulada, carga_id').eq('localidad_id', ctx.sel.loc).in('numero_autorizacion', auts.slice(i, i + 300));
        (data || []).forEach((p) => { if (auts.includes(p.numero_autorizacion)) previas.set(p.numero_autorizacion, p); });
      }
      lista.forEach((x) => {
        x.avisos = [];
        if (x.error) { x.estado_xml = 'ERROR'; x.motivo = x.error; return; }
        if (x.anulacion) return;
        if (!propio) { x.estado_xml = 'ERROR'; x.motivo = 'La empresa no tiene NIT en Datos del emisor.'; return; }
        const nitPropio = nitN(x[M().propio]);
        if (!esPropio(nitPropio)) {
          x.estado_xml = 'ERROR';
          const otroModo = modo === 'COMPRAS' ? esPropio(x.nit_emisor) : esPropio(x.id_receptor);
          x.motivo = otroModo ? `Es una factura ${modo === 'COMPRAS' ? 'emitida por la empresa: cárgala en Facturas emitidas' : 'recibida: cárgala en Facturas recibidas'}.` : /^\d{13}$/.test(nitPropio) && !emp.cui ? `El ${M().propioTxt} es el CUI (DPI) ${nitPropio}. Si es el DPI del propietario, regístralo en Integraciones SAT › Datos del emisor.` : `El ${M().propioTxt} es ${x[M().propio] || '—'}, no el NIT de la empresa (${emp.nit}${emp.cui ? ` ni su CUI ${emp.cui}` : ''}).`;
          return;
        }
        if (vistos.has(x.numero_autorizacion)) { x.estado_xml = 'REPETIDA'; x.motivo = `Ya viene en ${vistos.get(x.numero_autorizacion)}.`; return; }
        vistos.set(x.numero_autorizacion, x.archivo);
        const suma = r2(x.items.reduce((t, i) => t + i.total, 0));
        if (x.items.length && Math.abs(suma - x.gran_total) > 0.05) x.avisos.push(`El total (${fmt.monto(x.gran_total)}) no cuadra con el detalle (${fmt.monto(suma)}).`);
        if (x.moneda && x.moneda !== 'GTQ') x.avisos.push(`Moneda ${x.moneda}: revisa el tipo de cambio al generar.`);
        if (previas.has(x.numero_autorizacion)) { x.estado_xml = 'YA'; x.motivo = 'Ya estaba cargada: se actualiza sin perder su clasificación.'; }
        else x.estado_xml = x.avisos.length ? 'AVISO' : 'NUEVA';
        if (x.avisos.length && x.estado_xml !== 'YA') x.motivo = x.avisos.join(' ');
      });
      lista.filter((x) => x.anulacion && !x.error).forEach((x) => {
        x.estado_xml = 'ANULA';
        const d = lista.find((y) => ['NUEVA', 'YA', 'AVISO'].includes(y.estado_xml) && y.numero_autorizacion === x.numero_autorizacion);
        if (d) { d.anulada = true; d.estado = 'ANULADO'; d.fecha_anulacion = x.fecha_anulacion; x.motivo = `Anula ${d.tipo_dte} ${d.serie}-${d.numero} de este lote.`; }
        else if (previas.has(x.numero_autorizacion)) { x.previa = true; x.motivo = 'Anula una factura ya cargada: se marcará como anulada.'; }
        else { x.estado_xml = 'ERROR'; x.motivo = 'Anula una factura que no está cargada ni viene en este lote.'; }
      });
      // Una factura del lote anulada por un XML del mismo lote se guarda como anulada.
      lista.forEach((x) => { if (x.anulada && x.estado_xml !== 'ERROR' && x.estado_xml !== 'REPETIDA') x.motivo = `Anulada${x.fecha_anulacion ? ` el ${fecha(x.fecha_anulacion)}` : ''}: se guarda como anulada.`; });
      return lista;
    }

    async function subir(files) {
      const error = ctx.pDet.querySelector('.tk-error');
      if (error) error.textContent = '';
      if (!files.length) return;
      ocupado = true; guardada = null; pintar();
      try {
        const leidos = await leerArchivos(files);
        // Un archivo que se suelta de nuevo junto a los anteriores se suma al lote.
        const previos = docs.map(({ id, estado_xml, motivo, avisos, previa, ...x }) => x);
        docs = await validar([...previos.filter((p) => !leidos.some((l) => l.archivo === p.archivo)), ...leidos]);
        filtro = 'TODAS'; abiertas = new Set();
      } catch (e) { ocupado = false; pintar(); ctx.pDet.querySelector('.tk-error').textContent = e.message; return; }
      ocupado = false; pintar();
    }

    async function guardar() {
      const validas = docs.filter((x) => ['NUEVA', 'YA', 'AVISO'].includes(x.estado_xml));
      const anulaPrevias = docs.filter((x) => x.estado_xml === 'ANULA' && x.previa);
      if (!validas.length && !anulaPrevias.length) return;
      ocupado = true; pintar();
      try {
        let r = null;
        if (validas.length) {
          const lineas = validas.map((x) => {
            const { archivo, items, avisos, motivo, estado_xml, id, error, anulacion, previa, ...l } = x;
            l.iva = l.iva || 0;
            l.extras = { origen: 'XML FEL', archivo, productos: items };
            return l;
          });
          const columnas = new Set(lineas.flatMap((l) => Object.keys(l)));
          const nombre = files0 || `XML FEL · ${validas.length} documentos`;
          r = await window.CARGA_SAT.guardar(sb, { org: ctx.sel.org, loc: ctx.sel.loc, archivo: nombre, datos: { lineas, columnas }, tipo: modo });
        }
        for (const a of anulaPrevias) {
          const u = await sb.from(M().tabla).update({ anulada: true, estado: 'ANULADO', fecha_anulacion: a.fecha_anulacion }).eq('localidad_id', ctx.sel.loc).eq('numero_autorizacion', a.numero_autorizacion);
          if (u.error) throw u.error;
        }
        guardada = { carga: r, nuevas: validas.filter((x) => x.estado_xml !== 'YA').length, actualizadas: validas.filter((x) => x.estado_xml === 'YA').length, anuladas: anulaPrevias.length + validas.filter((x) => x.anulada).length };
        window.FIN.aviso(`${validas.length} facturas guardadas${guardada.anuladas ? ` · ${guardada.anuladas} anuladas` : ''}`);
      } catch (e) { ocupado = false; pintar(); ctx.pDet.querySelector('.tk-error').textContent = e.message || String(e); return; }
      ocupado = false; pintar();
    }
    let files0 = '';

    // ---------- Pintado ----------
    const fecha = (v) => (v ? new Date(v).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala', day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
    function visibles() {
      const q = normal(buscar);
      return docs.filter((x) => {
        if (filtro === 'LISTAS' && !['NUEVA', 'YA', 'AVISO'].includes(x.estado_xml)) return false;
        if (filtro === 'REVISAR' && !['AVISO', 'YA', 'ANULA'].includes(x.estado_xml) && !x.anulada) return false;
        if (filtro === 'RECHAZADAS' && !['ERROR', 'REPETIDA'].includes(x.estado_xml)) return false;
        return !q || normal(`${x.archivo} ${x.nombre_emisor || ''} ${x.nit_emisor || ''} ${x.nombre_receptor || ''} ${x.id_receptor || ''} ${x.serie || ''} ${x.numero || ''}`).includes(q);
      });
    }
    function pintar() {
      if (!ctx.sel.loc) { ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-file-code'); return; }
      const ed = ctx.admin;
      const validas = docs.filter((x) => ['NUEVA', 'YA', 'AVISO'].includes(x.estado_xml));
      const rech = docs.filter((x) => ['ERROR', 'REPETIDA'].includes(x.estado_xml));
      const anula = docs.filter((x) => x.estado_xml === 'ANULA');
      const vig = validas.filter((x) => !x.anulada);
      const tot = r2(vig.reduce((t, x) => t + x.gran_total, 0)), iva = r2(vig.reduce((t, x) => t + (x.iva || 0), 0));
      const fechas = validas.map((x) => x.fecha_emision).filter(Boolean).sort();
      const p = guardada ? 3 : docs.length ? 2 : 1;
      const vis = visibles();
      const cuenta = { TODAS: docs.length, LISTAS: validas.length, REVISAR: docs.filter((x) => ['AVISO', 'YA', 'ANULA'].includes(x.estado_xml) || x.anulada).length, RECHAZADAS: rech.length };
      ctx.pDet.innerHTML = `
        <div class="tk-form ta-form bm-form vf-form sat-form xf-form">
          <header class="tk-titulo bm-titulo">
            <div class="tk-titulo-texto"><small>Facturas electrónicas desde sus archivos XML · ${esc(ctx.localidad(ctx.sel.loc)?.codigo || '')} ${esc(ctx.localidad(ctx.sel.loc)?.nombre_comercial || '')}</small><h2>${guardada ? 'Lote guardado' : docs.length ? `Lote de ${docs.length} archivo${docs.length === 1 ? '' : 's'}` : 'Nuevo lote'}</h2></div>
            <div class="tk-marcas"><span class="pc-marca xf-nit"><i class="ti ti-id" aria-hidden="true"></i> NIT empresa ${esc(emp?.nit || 'sin definir')}</span></div>
            <div class="tk-titulo-acciones">
              <div class="rp-pestanas xf-modo" role="tablist">${Object.entries(MODOS).map(([k, d]) => `<button type="button" role="tab" data-modo="${k}" class="${modo === k ? 'activa' : ''}" ${docs.length && !guardada ? 'title="Al cambiar se limpia el lote"' : ''}><i class="ti ${d.icono}" aria-hidden="true"></i> ${d.titulo}</button>`).join('')}</div>
              ${docs.length ? '<button type="button" class="boton secundario-sm" data-accion="limpiar"><i class="ti ti-plus" aria-hidden="true"></i> Nuevo lote</button>' : ''}
            </div>
          </header>
          <p class="modal-error tk-error" role="alert"></p>
          <ol class="sat-pasos">${[['Subir XML o ZIP', 'ti-upload'], ['Validar', 'ti-shield-check'], [modo === 'COMPRAS' ? 'Guardar y clasificar' : 'Guardar', 'ti-device-floppy']].map(([t, i], n) => `<li class="${p > n + 1 ? 'hecho' : p === n + 1 ? 'actual' : ''}"><b>${p > n + 1 ? '<i class="ti ti-check" aria-hidden="true"></i>' : n + 1}</b><span><i class="ti ${i}" aria-hidden="true"></i> ${t}</span></li>`).join('')}</ol>

          <section class="bm-bloque dpb-banda vf sat-carga xf-carga">
            <div class="xf-g ${docs.length ? 'con-lote' : ''}">
              ${ed ? `<label class="xf-zona ${docs.length ? 'compacta' : ''} ${arrastre ? 'sobre' : ''} ${ocupado ? 'ocupada' : ''}" data-zona>
                <input type="file" accept=".xml,.zip" multiple data-accion="archivos" hidden>
                <i class="ti ${ocupado ? 'ti-loader-2 xf-gira' : 'ti-file-code'}" aria-hidden="true"></i>
                <b>${ocupado ? 'Leyendo archivos…' : docs.length ? 'Agregar más archivos al lote' : 'Arrastra aquí los XML de las facturas'}</b>
                <small>o haz clic para elegirlos · varios .xml a la vez o un .zip · hasta ${MAX.toLocaleString('es-GT')} documentos</small>
              </label>` : ''}
              ${docs.length ? '' : `<div class="xf-info">
                <span class="sat-r">${M().titulo}</span>
                <p class="sat-nota">${M().nota}</p>
                <ul class="xf-reglas">
                  <li><i class="ti ti-certificate" aria-hidden="true"></i> Solo documentos certificados (con número de autorización)</li>
                  <li><i class="ti ti-copy-off" aria-hidden="true"></i> Una factura repetida se toma una sola vez</li>
                  <li><i class="ti ti-refresh" aria-hidden="true"></i> Si ya estaba cargada, se actualiza sin perder lo clasificado</li>
                  <li><i class="ti ti-ban" aria-hidden="true"></i> El XML de anulación marca su factura como anulada</li>
                  <li><i class="ti ti-list-details" aria-hidden="true"></i> Guarda el detalle de productos de cada factura</li>
                </ul>
              </div>`}
            </div>
          </section>

          ${guardada ? `<section class="bm-bloque xf-listo">
            <i class="ti ti-circle-check" aria-hidden="true"></i>
            <div><b>${guardada.carga ? `Carga ${esc(String(guardada.carga.id ? (guardada.carga.numero || guardada.carga.id) : ''))} guardada` : 'Anulaciones aplicadas'}</b>
            <small>${guardada.nuevas} nuevas · ${guardada.actualizadas} actualizadas${guardada.anuladas ? ` · ${guardada.anuladas} anuladas` : ''}${modo === 'COMPRAS' ? ' · falta clasificarlas y generar las compras' : ''}</small></div>
            <a class="boton primario-sm" href="${M().ir[0]}"><i class="ti ti-arrow-right" aria-hidden="true"></i> ${M().ir[1]}</a>
          </section>` : ''}

          ${docs.length ? `
          <div class="rm-kpis sat-kpis xf-kpis">
            <div class="rm-kpi"><span>Listas para guardar</span><b>${validas.length} <small>de ${docs.length}</small></b></div>
            <div class="rm-kpi"><span>Total vigente</span><b>Q ${fmt.monto(tot)}</b></div>
            <div class="rm-kpi"><span>IVA</span><b>Q ${fmt.monto(iva)}</b></div>
            <div class="rm-kpi"><span>Período</span><b class="xf-per">${fechas.length ? `${fecha(fechas[0])}<small> al ${fecha(fechas[fechas.length - 1])}</small>` : '—'}</b></div>
            <div class="rm-kpi ${rech.length ? 'sat-alerta' : ''}"><span>Rechazadas</span><b>${rech.length}${anula.length ? ` <small>· ${anula.length} anulación${anula.length === 1 ? '' : 'es'}</small>` : ''}</b></div>
          </div>
          <section class="bm-bloque sat-revision">
            <div class="sat-barra">
              <div class="rp-pestanas sat-filtros" role="tablist">${[['TODAS', 'Todas'], ['LISTAS', 'Listas'], ['REVISAR', 'Para revisar'], ['RECHAZADAS', 'Rechazadas']].filter(([k]) => cuenta[k] || k === 'TODAS' || k === filtro).map(([k, t]) => `<button type="button" role="tab" data-filtro="${k}" class="${filtro === k ? 'activa' : ''}">${t} <b>${cuenta[k]}</b></button>`).join('')}</div>
              <label class="campo sat-buscar"><span class="sr-only">Buscar</span><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-accion="buscar" value="${esc(buscar)}" placeholder="${modo === 'COMPRAS' ? 'Proveedor' : 'Cliente'}, NIT, serie, número o archivo"></label>
            </div>
            <div class="pc-lineas sat-tabla xf-tabla"><table>
              <thead><tr><th class="sat-c-x"></th><th>Documento</th><th>${M().otroTxt}</th><th class="xf-c-arch">Archivo</th><th class="num">Productos</th><th class="num">Total</th><th class="num">IVA</th><th class="xf-c-est">Validación</th></tr></thead>
              <tbody>${vis.map(fila).join('') || '<tr><td colspan="8" class="tk-vacio">No hay documentos con ese filtro.</td></tr>'}</tbody>
              ${vis.length ? `<tfoot><tr><td></td><td colspan="3">${vis.length} documentos</td><td></td><td class="num">${fmt.monto(vis.filter((x) => !x.error && !x.anulacion).reduce((t, x) => t + (x.gran_total || 0), 0))}</td><td class="num">${fmt.monto(vis.filter((x) => !x.error && !x.anulacion).reduce((t, x) => t + (x.iva || 0), 0))}</td><td></td></tr></tfoot>` : ''}
            </table></div>
          </section>
          ${ed && !guardada ? `<footer class="sat-generar">
            <p>${validas.length ? `Se guardarán ${validas.length} factura${validas.length === 1 ? '' : 's'} (${validas.filter((x) => x.estado_xml !== 'YA').length} nuevas, ${validas.filter((x) => x.estado_xml === 'YA').length} se actualizan)${rech.length ? `; ${rech.length} rechazada${rech.length === 1 ? '' : 's'} no se guarda${rech.length === 1 ? '' : 'n'}` : ''}.` : anula.some((x) => x.previa) ? 'Solo hay anulaciones de facturas ya cargadas.' : 'No hay facturas válidas para guardar.'}</p>
            <button type="button" class="boton primario-sm" data-accion="guardar" ${validas.length || anula.some((x) => x.previa) ? '' : 'disabled'}><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar ${validas.length ? `${validas.length} facturas` : 'anulaciones'}</button>
          </footer>` : ''}` : `<section class="bm-bloque sat-vacio">${ctx.vacio('Sube los XML de las facturas para empezar. No necesitas el archivo de la SAT.', 'ti-file-code')}</section>`}
        </div>`;
      if (ocupado) ctx.pDet.querySelectorAll('button, input, select').forEach((x) => { x.disabled = true; });
    }
    function fila(x) {
      const ab = abiertas.has(x.id);
      const est = ESTADOS[x.estado_xml] || ESTADOS.ERROR;
      const otro = x[M().otro], otroN = x[M().otroNombre];
      const doc = x.anulacion ? '<b>Anulación</b>' : x.numero_autorizacion && !x.error ? `<b>${esc(x.tipo_dte || '')} ${esc(x.serie || '')}</b><small>${esc(x.numero || '')} · ${fecha(x.fecha_emision)}</small>` : '<b>—</b>';
      return `<tr data-x="${x.id}" class="${ab ? 'abierta' : ''} ${x.anulada || ['ERROR', 'REPETIDA'].includes(x.estado_xml) ? 'sat-anulada' : ''}">
        <td class="sat-c-x">${!x.error && !x.anulacion ? `<button type="button" class="icono-boton" data-abrir="${x.id}" aria-expanded="${ab}" aria-label="Ver detalle"><i class="ti ti-chevron-${ab ? 'down' : 'right'}" aria-hidden="true"></i></button>` : ''}</td>
        <td>${doc}</td>
        <td>${x.anulacion ? `<b>NIT ${esc(x.nit_emisor || '')}</b><small>${esc(x.motivo_anulacion || '')}${esc(x.fecha_anulacion ? fecha(x.fecha_anulacion) : '')}</small>` : otroN || otro ? `<b title="${esc(otroN || '')}">${esc(otroN || '')}</b><small>NIT ${esc(otro || '')}</small>` : ''}</td>
        <td class="xf-c-arch"><span title="${esc(x.archivo)}"><i class="ti ti-file-code" aria-hidden="true"></i> ${esc(x.archivo)}</span></td>
        <td class="num">${x.items ? x.items.length : ''}</td>
        <td class="num">${!x.error && !x.anulacion ? `${x.moneda && x.moneda !== 'GTQ' ? `<small>${esc(x.moneda)}</small>` : ''}${fmt.monto(x.gran_total)}` : ''}</td>
        <td class="num">${!x.error && !x.anulacion ? fmt.monto(x.iva || 0) : ''}</td>
        <td class="xf-c-est"><span class="pc-marca ${x.anulada ? 'anulada' : est[0]}">${x.anulada ? 'Anulada' : est[1]}</span>${x.motivo ? `<small>${esc(x.motivo)}</small>` : ''}</td>
      </tr>${ab ? `<tr class="sat-detalle"><td></td><td colspan="7">${detalle(x)}</td></tr>` : ''}`;
    }
    function detalle(x) {
      const dato = (t, v) => `<div><span>${t}</span><b>${esc(v == null || v === '' ? '—' : String(v))}</b></div>`;
      const fh = (v) => (v ? new Date(v).toLocaleString('es-GT', { timeZone: 'America/Guatemala' }) : '');
      const esp = Object.keys(ESPECIALES).filter((k) => Number(x[k]));
      return `<div class="sat-det">
        <div class="sat-det-g"><h4>Documento</h4>${dato('Autorización', x.numero_autorizacion)}${dato('Emisión', fh(x.fecha_emision))}${dato('Tipo', x.tipo_dte)}${dato('Moneda', x.moneda)}</div>
        <div class="sat-det-g"><h4>Emisor</h4>${dato('NIT', x.nit_emisor)}${dato('Nombre', x.nombre_emisor)}${dato('Establecimiento', `${x.codigo_establecimiento || ''} ${x.nombre_establecimiento || ''}`.trim())}${dato('Afiliación IVA', x.clasificacion_emisor)}</div>
        <div class="sat-det-g"><h4>Receptor y certificador</h4>${dato('Receptor', `${x.id_receptor || ''} ${x.nombre_receptor || ''}`.trim())}${dato('Certificador', `${x.nit_certificador || ''} ${x.nombre_certificador || ''}`.trim())}</div>
        <div class="sat-det-g"><h4>Impuestos especiales</h4>${esp.length ? esp.map((k) => dato(ESPECIALES[k], fmt.monto(x[k]))).join('') : '<p class="sat-nota">Sin impuestos especiales.</p>'}</div>
        <div class="xf-productos"><h4>Detalle de productos y servicios</h4><table>
          <thead><tr><th>#</th><th>Tipo</th><th>Descripción</th><th class="num">Cantidad</th><th>Medida</th><th class="num">Precio unitario</th><th class="num">Descuento</th><th class="num">Impuestos</th><th class="num">Total</th></tr></thead>
          <tbody>${x.items.map((i) => `<tr><td>${i.linea || ''}</td><td>${i.tipo}</td><td>${esc(i.descripcion)}</td><td class="num">${i.cantidad}</td><td>${esc(i.medida)}</td><td class="num">${fmt.monto(i.precio_unitario)}</td><td class="num">${fmt.monto(i.descuento)}</td><td class="num" title="${esc(i.impuestos.map((k) => `${k.nombre} ${fmt.monto(k.monto)}`).join(' · '))}">${fmt.monto(i.impuestos.reduce((t, k) => t + k.monto, 0))}</td><td class="num">${fmt.monto(i.total)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td colspan="8">Gran total</td><td class="num">${fmt.monto(x.gran_total)}</td></tr></tfoot>
        </table></div>
        ${x.avisos && x.avisos.length ? `<p class="sat-resultado"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${esc(x.avisos.join(' '))}</p>` : ''}
      </div>`;
    }

    // ---------- Eventos ----------
    ctx.pDet.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.accion === 'archivos') { const fs = [...t.files]; files0 = fs.length === 1 ? fs[0].name : ''; subir(fs); t.value = ''; }
    });
    ctx.pDet.addEventListener('input', (e) => {
      if (e.target.dataset.accion === 'buscar') { buscar = e.target.value; const pos = e.target.selectionStart; pintar(); const i = ctx.pDet.querySelector('[data-accion="buscar"]'); i.focus(); i.setSelectionRange(pos, pos); }
    });
    ctx.pDet.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.modo && b.dataset.modo !== modo) { modo = b.dataset.modo; docs = []; guardada = null; filtro = 'TODAS'; buscar = ''; pintar(); return; }
      if (b.dataset.filtro) { filtro = b.dataset.filtro; pintar(); return; }
      if (b.dataset.abrir) { const id = Number(b.dataset.abrir); abiertas.has(id) ? abiertas.delete(id) : abiertas.add(id); pintar(); return; }
      if (b.dataset.accion === 'limpiar') { docs = []; guardada = null; filtro = 'TODAS'; buscar = ''; files0 = ''; pintar(); return; }
      if (b.dataset.accion === 'guardar') guardar();
    });
    ['dragenter', 'dragover'].forEach((ev) => ctx.pDet.addEventListener(ev, (e) => {
      if (!e.target.closest('[data-zona]') || ocupado) return;
      e.preventDefault(); if (!arrastre) { arrastre = true; e.target.closest('[data-zona]').classList.add('sobre'); }
    }));
    ctx.pDet.addEventListener('dragleave', (e) => { const z = e.target.closest('[data-zona]'); if (z && !z.contains(e.relatedTarget)) { arrastre = false; z.classList.remove('sobre'); } });
    ctx.pDet.addEventListener('drop', (e) => {
      if (!e.target.closest('[data-zona]')) return;
      e.preventDefault(); arrastre = false;
      if (ocupado) return;
      const fs = [...(e.dataTransfer?.files || [])]; files0 = fs.length === 1 ? fs[0].name : ''; subir(fs);
    });
    cont.addEventListener('change', (e) => { const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') { files0 = ''; cargarEmpresa(); } });
    iniciar();
  };
})();
