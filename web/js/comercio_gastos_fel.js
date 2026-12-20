// Importaciones · pestaña Gastos de la póliza: facturas de los gastos locales (agente aduanal, almacenaje,
// transporte…). Se arrastran los XML FEL (o un .zip, y sus PDF), se revisan y se registran en lote como
// gastos de la póliza, con sus artículos y sus archivos (script 514). También se pueden tomar de las
// compras descargadas de la SAT. En una póliza LIQUIDADA el costo se recalcula al registrar o quitar
// gastos (script 515); ya ingresada a bodega o con partida contable, no cambia.
(function () {
  const { esc } = window.UI;
  const BUCKET = 'comercio-exterior';
  const TIPOS = ['AGENTE ADUANAL', 'ALMACENAJE', 'TRANSPORTE INTERNO', 'MANEJO Y ESTIBA', 'FLETE LOCAL', 'SEGURO LOCAL', 'TRÁMITES', 'OTROS'];
  const REGLAS = [[/SEGURO|ASEGURADORA/, 'SEGURO LOCAL'], [/ESTIBA|MONTACARGA|MANIOBRA|MANEJO DE CARGA|DESCARGA/, 'MANEJO Y ESTIBA'],
    [/ALMACEN|BODEGAJE|TERMINAL|PORTUARI|MUELLE|CONTENEDOR/, 'ALMACENAJE'], [/FLETE/, 'FLETE LOCAL'], [/TRANSPORT|CAMION|FURGON|ACARREO|TRASLADO/, 'TRANSPORTE INTERNO'],
    [/ADUAN|AGENTE|DESADUAN|POLIZA|DUCA|HONORARIO/, 'AGENTE ADUANAL'], [/TRAMITE|MAGA|PERMISO|LICENCIA|CERTIFICAD|VISAD|MINISTERIO/, 'TRÁMITES']];
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const m2 = (n) => r2(n).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const sinAcento = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const base = (n) => String(n || '').split(/[\\/›]/).pop().trim().replace(/\.[^.]+$/, '').toLowerCase();
  const dia = (f) => { if (!f) return '—'; const s = String(f).slice(0, 10).split('-'); return s.length === 3 ? `${s[2]}/${s[1]}/${s[0]}` : f; };
  const falta514 = (e) => /autorizacion|numero_factura|xml_ruta|extras|origen|registrado_/.test(e?.message || '') && /column|columna|schema/i.test(e?.message || '');
  const VALE = ['NUEVA', 'PDF', 'LEIDA'];
  // NIT de Guatemala: sin guiones ni espacios; dígito verificador módulo 11 («K» cuando da 10).
  const nitNormal = (n) => String(n || '').toUpperCase().replace(/[^0-9K]/g, '');
  function nitValido(n) {
    const s = nitNormal(n); if (s.length < 2) return false;
    const c = s.slice(0, -1); if (!/^\d+$/.test(c)) return false;
    let suma = 0; for (let i = 0; i < c.length; i++) suma += Number(c[c.length - 1 - i]) * (i + 2);
    const r = (11 - (suma % 11)) % 11; return s.slice(-1) === (r === 10 ? 'K' : String(r));
  }
  const proponer = (x) => { const t = sinAcento(`${x.nombre_emisor} ${(x.items || []).map((i) => i.descripcion).join(' ')}`); return (REGLAS.find(([re]) => re.test(t)) || [0, 'OTROS'])[1]; };

  function controlador({ ctx, cont, poliza, gastos, recargar, costeo, recibos }) {
    const { sb } = ctx;
    let rev = [], avance = '', ocupado = false, ver = null, manual = false, sat = null, mover = null;
    const yo = () => String(window.FIN.perfil?.()?.usuario || window.FIN.perfil?.()?.nombre || '').toUpperCase() || null;
    const liquidada = () => poliza()?.estado === 'LIQUIDADA';
    const editable = () => ctx.admin && ['REGISTRADA', 'LIQUIDADA'].includes(poliza()?.estado);
    const falta515 = (e) => /com_gastos_actualizar/.test(e?.message || '');
    const q = (n) => `Q ${m2(n)}`;
    // Póliza liquidada: gastos y costo cambian juntos en la base (script 515), con confirmación del costo nuevo.
    async function actualizarLiquidada(nuevos, quitar) {
      const p = poliza(), quedan = gastos().filter((g) => !quitar.includes(g.id)).concat(nuevos);
      const C = costeo(quedan);
      if (!confirm(`La póliza ${p.numero} está liquidada: su costo se recalcula.\n\nGastos al costo ${q(p.gastos_q)} → ${q(C.tot.gastos_q)}\nCosto total ${q(p.costo_total_q)} → ${q(C.tot.costo_total_q)}\n\n¿Continuar?`)) return false;
      const { error: e } = await sb.rpc('com_gastos_actualizar', { p_poliza: p.id, p_nuevos: nuevos, p_quitar: quitar, p_lineas: C.lineas, p_totales: C.tot });
      if (e) throw (falta515(e) ? new Error('Falta ejecutar en Supabase el script 515 (gastos en pólizas liquidadas).') : e);
      return true;
    }
    // Proveedores de la empresa por NIT: el emisor de cada factura se liga a un proveedor real del catálogo.
    let provs = null, provLoc = null;
    async function cargarProvs(forzar) {
      if (provs && provLoc === ctx.sel.loc && !forzar) return;
      const { data } = await window.UI.todo(sb.from('proveedores').select('id, codigo, nombre_comercial, nit, estado').eq('localidad_id', ctx.sel.loc).order('id'));
      provs = { nit: new Map(), id: new Map() }; provLoc = ctx.sel.loc;
      (data || []).forEach((v) => { provs.id.set(v.id, v); const k = nitNormal(v.nit); if (k && (!provs.nit.has(k) || v.estado === 'ACTIVO' && provs.nit.get(k).estado !== 'ACTIVO')) provs.nit.set(k, v); });
    }
    let propios = null;
    async function cargarPropios() {
      if (propios?.loc === ctx.sel.loc) return propios;
      const { data } = await sb.from('sat_emisores').select('nit, nombre_emisor').eq('localidad_id', ctx.sel.loc).maybeSingle();
      const l = ctx.localidad?.(ctx.sel.loc);
      propios = { loc: ctx.sel.loc, nit: data?.nit || l?.nit || '', nombre: data?.nombre_emisor || l?.nombre_comercial || '' };
      return propios;
    }
    const esPropio = (n) => !!propios?.nit && nitNormal(n) === nitNormal(propios.nit);
    const nitDe = (r) => (r.nit != null ? r.nit : r.x?.nit_emisor || '');
    const provDe = (r) => provs?.nit.get(nitNormal(nitDe(r))) || null;
    const nombreDe = (r) => ((['PDF', 'LEIDA'].includes(r.estado) ? r.proveedor : r.x?.nombre_emisor) || '').trim().toUpperCase();
    const falta517 = (e) => /com_proveedor_por_nit|proveedor_id/.test(e?.message || '');
    const tc = () => Number(poliza()?.tipo_cambio) || 1;
    const aviso = (t) => window.FIN.aviso(t);
    const error = (e) => (falta514(e) ? 'Falta ejecutar en Supabase el script 514 (gastos con factura).' : window.UI.traducirError(e));

    // Una factura leída (XML o SAT) pasa a la revisión con su monto en quetzales sin IVA.
    function fila(x, origen, archivos = {}) {
      const usd = x.moneda && !['GTQ', 'Q'].includes(String(x.moneda).toUpperCase());
      const k = usd ? tc() : 1, iva = r2(Number(x.iva || 0) * k);
      return { sel: true, origen, x, xml: archivos.xml || null, pdf: archivos.pdf || null, tipo: proponer(x), costo: true, usd,
        monto: r2(Number(x.gran_total || 0) * k - iva), iva, estado: 'NUEVA' };
    }
    async function marcarDuplicadas() {
      const auts = [...new Set(rev.filter((r) => r.x?.numero_autorizacion).map((r) => r.x.numero_autorizacion.toUpperCase()))];
      if (!auts.length) return;
      const { data, error: e } = await sb.from('com_gastos').select('poliza_id, autorizacion, com_polizas(numero)').in('autorizacion', [...auts, ...auts.map((a) => a.toLowerCase())]);
      if (e) { if (falta514(e)) aviso('Falta ejecutar en Supabase el script 514 (gastos con factura).'); return; }
      const ya = new Map((data || []).map((g) => [String(g.autorizacion).toUpperCase(), g]));
      const vistas = new Set();
      rev.forEach((r) => {
        const a = r.x?.numero_autorizacion?.toUpperCase(); if (!a) return;
        const g = ya.get(a);
        if (g) { r.estado = 'YA'; r.sel = false; r.ya = g.poliza_id === poliza()?.id ? 'esta póliza' : `póliza ${g.com_polizas?.numero ?? g.poliza_id}`; }
        else if (vistas.has(a)) { r.estado = 'REPETIDA'; r.sel = false; }
        vistas.add(a);
      });
    }
    async function leer(files) {
      if (!editable()) return aviso('Los gastos solo se agregan a una póliza registrada o liquidada.');
      if (!window.CARGA_XML_FEL) return aviso('No se cargó el lector de XML FEL.');
      const lista = [...files], xmls = lista.filter((f) => /\.(xml|zip)$/i.test(f.name)), pdfs = lista.filter((f) => /\.(pdf|jpe?g|png|webp)$/i.test(f.name));
      const otros = lista.filter((f) => !/\.(xml|zip|pdf|jpe?g|png|webp)$/i.test(f.name));
      ocupado = true; pintarTab();
      try {
        await cargarProvs(true); await cargarPropios().catch(() => null);
        const leidos = xmls.length ? await window.CARGA_XML_FEL.leerArchivos(xmls) : [];
        const usados = new Set();
        leidos.forEach((x) => {
          if (x.error || x.anulacion) { rev.push({ sel: false, estado: 'ERROR', x, motivo: x.anulacion ? 'Es una anulación, no una factura.' : x.error }); return; }
          const xml = xmls.find((f) => f.name === x.archivo) || null;
          const pdf = pdfs.find((f) => !usados.has(f) && (base(f.name) === base(x.archivo) || (x.numero && base(f.name).includes(String(x.numero).toLowerCase())))) || null;
          if (pdf) usados.add(pdf);
          rev.push(fila(x, 'XML', { xml, pdf }));
        });
        // PDF o foto sin su XML: se interpreta (QR, texto u OCR) y se completa con la compra descargada de la SAT.
        const solos = pdfs.filter((f) => !usados.has(f));
        for (const [k, f] of solos.entries()) {
          avance = `Interpretando ${k + 1} de ${solos.length}: ${f.name}`; pintarTab();
          rev.push(await interpretar(f));
        }
        avance = '';
        otros.forEach((f) => rev.push({ sel: false, estado: 'ERROR', x: { archivo: f.name }, motivo: 'Solo se aceptan XML, ZIP, PDF o fotos (JPG, PNG).' }));
        await marcarDuplicadas();
      } catch (e) { aviso(window.UI.traducirError(e)); }
      ocupado = false; pintarTab();
    }
    // Lee un PDF o una foto de factura. Con la autorización busca la factura en las compras de la SAT de la empresa.
    async function interpretar(f) {
      const vacia = { sel: true, origen: 'PDF', x: { nombre_emisor: '', archivo: f.name, items: [] }, pdf: f, tipo: 'OTROS', costo: true, monto: 0, iva: 0, estado: 'PDF', documento: base(f.name).toUpperCase() };
      if (!window.LECTOR_FACTURA) return vacia;
      let x;
      try { x = await window.LECTOR_FACTURA.leer(f, (t) => { avance = t; pintarTab(); }, propios || {}); }
      catch (e) { return { ...vacia, motivo: e?.message || 'No se pudo leer el archivo.' }; }
      if (x.numero_autorizacion) {
        const { data } = await sb.from('carga_sat_lineas').select('id, fecha_emision, numero_autorizacion, serie, numero, nit_emisor, nombre_emisor, moneda, gran_total, iva, extras, anulada')
          .eq('localidad_id', ctx.sel.loc).in('numero_autorizacion', [x.numero_autorizacion, x.numero_autorizacion.toLowerCase()]).limit(1);
        const s0 = (data || [])[0];
        if (s0) { const r = fila({ ...s0, items: s0.extras?.productos || [], archivo: f.name }, 'PDF', { pdf: f }); r.satId = s0.id; r.leida = 'SAT'; if (s0.anulada) { r.estado = 'ERROR'; r.sel = false; r.motivo = 'La SAT la reporta anulada.'; } return r; }
      }
      if (!x.gran_total) return { ...vacia, x: { ...vacia.x, ...x }, motivo: 'No se encontraron los montos: escríbelos.' };
      if (x.nit_emisor) {
        const n1 = await sb.from('carga_sat_lineas').select('nombre_emisor').eq('localidad_id', ctx.sel.loc).eq('nit_emisor', x.nit_emisor).limit(1);
        let nombre = n1.data?.[0]?.nombre_emisor;
        if (!nombre) { const n2 = await sb.from('com_gastos').select('proveedor').eq('nit', x.nit_emisor).not('proveedor', 'is', null).limit(1); nombre = n2.data?.[0]?.proveedor; }
        if (nombre) { x.nombre_emisor = nombre; x.nombrePorNit = true; }
      }
      const r = fila(x, 'PDF', { pdf: f });
      return { ...r, estado: 'LEIDA', proveedor: x.nombre_emisor || '', documento: [x.serie, x.numero].filter(Boolean).join('-') || base(f.name).toUpperCase() };
    }
    async function subir(file, i, ext) {
      const ruta = `${ctx.sel.loc}/poliza-${poliza().id}/gasto-${Date.now()}-${i}.${ext}`;
      const up = await sb.storage.from(BUCKET).upload(ruta, file, { contentType: ext === 'xml' ? 'text/xml' : file.type || 'application/pdf', upsert: false });
      if (up.error) throw (/mime type .* not supported/i.test(up.error.message || '') ? new Error(`El almacenamiento todavía no acepta archivos ${ext.toUpperCase()}: ejecuta en Supabase el script 516 (fotos de facturas) y vuelve a registrar.`) : up.error);
      return ruta;
    }
    async function registrar() {
      const xs = rev.filter((r) => r.sel && VALE.includes(r.estado));
      if (!xs.length) return aviso('Marca las facturas que vas a registrar.');
      const sinMonto = xs.find((r) => !(r2(r.monto) > 0));
      if (sinMonto) return aviso(`Escribe el monto de ${sinMonto.x.archivo || sinMonto.x.nombre_emisor}.`);
      const malNit = xs.find((r) => !nitValido(nitDe(r)) || esPropio(nitDe(r)));
      if (malNit) return aviso(`Revisa el NIT del emisor de ${malNit.x.archivo || malNit.x.nombre_emisor || 'la factura'}: ${esPropio(nitDe(malNit)) ? 'es el NIT de la empresa (el receptor), escribe el del proveedor' : nitDe(malNit) ? 'no pasa la validación del dígito verificador' : 'escríbelo'}.`);
      const sinNombre = xs.find((r) => !provDe(r) && !nombreDe(r));
      if (sinNombre) return aviso(`Escribe el nombre del proveedor con NIT ${nitNormal(nitDe(sinNombre))}.`);
      ocupado = true; avance = 'Validando los proveedores…'; pintarTab();
      // Proveedores que no existen: se crean en el catálogo con su NIT validado (y el nombre de la SAT si lo tiene).
      let nuevosProv = 0;
      try {
        await cargarProvs(true);
        for (const r of xs) {
          if (provDe(r)) continue;
          const { data, error: e } = await sb.rpc('com_proveedor_por_nit', { p_loc: ctx.sel.loc, p_nit: nitNormal(nitDe(r)), p_nombre: nombreDe(r) });
          if (e) throw (falta517(e) ? new Error('Falta ejecutar en Supabase el script 517 (proveedores de los gastos).') : e);
          const v = (data || [])[0]; if (!v) continue;
          if (v.nuevo) nuevosProv += 1;
          provs.nit.set(nitNormal(v.nit), { id: v.id, codigo: v.codigo, nombre_comercial: v.nombre_comercial, nit: v.nit, estado: 'ACTIVO' }); provs.id.set(v.id, provs.nit.get(nitNormal(v.nit)));
        }
      } catch (e) { ocupado = false; avance = ''; aviso(window.UI.traducirError(e)); return pintarTab(); }
      avance = '';
      let ok = 0; const errores = [], listos = [], subidos = [];
      for (const [i, r] of xs.entries()) {
        const mios = [];
        try {
          const xmlRuta = r.xml ? await subir(r.xml, i, 'xml') : null; if (xmlRuta) mios.push(xmlRuta);
          const pdfRuta = r.pdf ? await subir(r.pdf, i, (r.pdf.name.match(/\.([a-z0-9]+)$/i)?.[1] || 'pdf').toLowerCase()) : null; if (pdfRuta) mios.push(pdfRuta);
          const x = r.x;
          const doc = ['PDF', 'LEIDA'].includes(r.estado) ? (r.documento || null) : [x.serie, x.numero].filter(Boolean).join('-') || null;
          const reg = {
            poliza_id: poliza().id, tipo: r.tipo, proveedor_id: provDe(r)?.id || null, proveedor: provDe(r)?.nombre_comercial || nombreDe(r) || null, documento: doc,
            fecha: x.fecha_emision ? String(x.fecha_emision).slice(0, 10) : new Date().toISOString().slice(0, 10), monto_q: r2(r.monto), iva_q: r2(r.iva), al_costo: r.costo,
            nit: nitNormal(nitDe(r)) || null, autorizacion: x.numero_autorizacion || null, serie: x.serie || null, numero_factura: x.numero || null, moneda: x.moneda || 'GTQ',
            total_factura: x.gran_total != null ? r2(x.gran_total) : null, origen: r.origen,
            extras: { productos: x.items || [], establecimiento: x.nombre_establecimiento || null, certificador: x.nombre_certificador || null, tipo_dte: x.tipo_dte || null, tipo_cambio: r.usd ? tc() : null, carga_sat_linea_id: r.satId || null },
            xml_ruta: xmlRuta, xml_nombre: r.xml?.name || null, pdf_ruta: pdfRuta, pdf_nombre: r.pdf?.name || null, registrado_por: yo()
          };
          if (liquidada()) { listos.push([r, reg]); subidos.push(...mios); continue; }
          const { error: e } = await sb.from('com_gastos').insert(reg);
          if (e) throw e;
          ok += 1; r.hecho = true;
        } catch (e) {
          if (mios.length) await sb.storage.from(BUCKET).remove(mios);
          errores.push(`${r.x.nombre_emisor || r.x.archivo}: ${error(e)}`);
          if (falta514(e) || /script 516/.test(e?.message || '')) break;
        }
      }
      if (listos.length) {
        try {
          if (await actualizarLiquidada(listos.map(([, reg]) => reg), [])) { ok = listos.length; listos.forEach(([r]) => { r.hecho = true; }); }
          else { if (subidos.length) await sb.storage.from(BUCKET).remove(subidos); ocupado = false; return pintarTab(); }
        } catch (e) { if (subidos.length) await sb.storage.from(BUCKET).remove(subidos); errores.push(error(e)); }
      }
      rev = rev.filter((r) => !r.hecho);
      ocupado = false;
      const np = nuevosProv ? ` Se agregaron ${nuevosProv} proveedor(es) nuevo(s) al catálogo.` : '';
      aviso((errores.length ? `Se registraron ${ok} gasto(s). No se pudo: ${errores.slice(0, 2).join(' · ')}` : `Se registraron ${ok} gasto(s) de la póliza${liquidada() ? ' y se recalculó su costo' : ''}.`) + np);
      await recargar();
    }

    // Compras descargadas de la SAT (Obtener Facturas) en las fechas de la póliza, aún sin gasto.
    async function buscarSat() {
      const p = poliza(); if (!p) return;
      const f = new Date(`${p.fecha}T12:00:00`), d = new Date(f), h = new Date(f);
      d.setDate(d.getDate() - 30); h.setDate(h.getDate() + 90);
      sat = { cargando: true, lista: [], filtro: '', desde: d.toISOString().slice(0, 10), hasta: h.toISOString().slice(0, 10) };
      pintarTab();
      await cargarSat();
    }
    async function cargarSat() {
      sat.cargando = true; pintarTab();
      const { data, error: e } = await sb.from('carga_sat_lineas').select('id, fecha_emision, numero_autorizacion, serie, numero, nit_emisor, nombre_emisor, moneda, gran_total, iva, extras, anulada')
        .eq('localidad_id', ctx.sel.loc).gte('fecha_emision', `${sat.desde}T00:00:00-06:00`).lte('fecha_emision', `${sat.hasta}T23:59:59-06:00`).order('fecha_emision').limit(1000);
      if (e) { sat = null; aviso(window.UI.traducirError(e)); return pintarTab(); }
      const auts = (data || []).map((x) => String(x.numero_autorizacion || '').toUpperCase()).filter(Boolean);
      const ya = new Set();
      for (let i = 0; i < auts.length; i += 150) {
        const parte = auts.slice(i, i + 150);
        const r = await sb.from('com_gastos').select('autorizacion').in('autorizacion', [...parte, ...parte.map((a) => a.toLowerCase())]);
        if (r.error) { if (falta514(r.error)) { sat = null; aviso('Falta ejecutar en Supabase el script 514 (gastos con factura).'); return pintarTab(); } break; }
        (r.data || []).forEach((g) => ya.add(String(g.autorizacion).toUpperCase()));
      }
      const enRev = new Set(rev.map((r) => r.x?.numero_autorizacion?.toUpperCase()).filter(Boolean));
      sat.lista = (data || []).filter((x) => !x.anulada && !ya.has(String(x.numero_autorizacion).toUpperCase()) && !enRev.has(String(x.numero_autorizacion).toUpperCase()))
        .map((x) => ({ ...x, marcada: false, items: x.extras?.productos || [] }));
      sat.cargando = false; pintarTab();
    }
    function agregarSat() {
      const xs = sat.lista.filter((x) => x.marcada);
      if (!xs.length) return aviso('Marca las facturas de gastos.');
      xs.forEach((x) => { const r = fila({ ...x, items: x.items }, 'SAT'); r.satId = x.id; rev.push(r); });
      sat = null; pintarTab();
    }

    // ---------- Vista ----------
    function vistaSat() {
      const t = sinAcento(sat.filtro);
      const xs = sat.lista.filter((x) => !t || sinAcento(`${x.nombre_emisor} ${x.nit_emisor} ${x.serie} ${x.numero}`).includes(t));
      return `<div class="cg-sat"><div class="cg-sat-cab"><b><i class="ti ti-cloud-download" aria-hidden="true"></i> Compras descargadas de la SAT</b>
        <label class="campo"><span>Desde</span><input type="date" data-cg-sat="desde" value="${sat.desde}"></label><label class="campo"><span>Hasta</span><input type="date" data-cg-sat="hasta" value="${sat.hasta}"></label>
        <label class="campo cg-sat-bus"><span>Buscar</span><input data-cg-sat="filtro" value="${esc(sat.filtro)}" placeholder="Emisor, NIT o número" autocomplete="off"></label>
        <button type="button" class="boton primario-sm" data-cg="sat-agregar"><i class="ti ti-arrow-down" aria-hidden="true"></i> Pasar a la revisión</button>
        <button type="button" class="boton secundario-sm" data-cg="sat-cerrar" aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></div>
        ${sat.cargando ? '<p class="vacio">Leyendo las compras de la SAT…</p>' : `<div class="cg-scroll"><table class="cg-t"><thead><tr><th class="cg-c"></th><th>Emisor</th><th>Factura</th><th>Fecha</th><th class="num">Total</th><th class="num">IVA</th></tr></thead><tbody>
        ${xs.map((x) => `<tr><td class="cg-c"><input type="checkbox" data-cg-sat-x="${x.id}" ${x.marcada ? 'checked' : ''} aria-label="Elegir"></td><td title="${esc(x.nit_emisor || '')}">${esc(x.nombre_emisor || '')}</td><td>${esc([x.serie, x.numero].filter(Boolean).join('-'))}</td><td>${dia(x.fecha_emision)}</td><td class="num">${x.moneda && x.moneda !== 'GTQ' ? 'US$ ' : ''}${m2(x.gran_total)}</td><td class="num">${m2(x.iva)}</td></tr>`).join('') || '<tr><td colspan="6" class="tk-vacio">No hay compras de la SAT sin registrar en esas fechas.</td></tr>'}</tbody></table></div>`}</div>`;
    }
    // Emisor en la revisión: proveedor del catálogo (por NIT) o «Nuevo proveedor» que se crea al registrar.
    // Emisor en la revisión: proveedor del catálogo (por NIT) o «Nuevo proveedor» que se crea al registrar.
    function vistaEmisor(r, vale, aMano) {
      const x = r.x || {}, nit = nitDe(r), propio = esPropio(nit), ok = nitValido(nit) && !propio, pv = ok ? provDe(r) : null;
      const marca = !vale ? '' : pv ? `<span class="cg-pv-m ok" title="Proveedor ${esc(String(pv.codigo))} del catálogo de la empresa"><i class="ti ti-truck" aria-hidden="true"></i>${esc(String(pv.codigo))}</span>`
        : ok ? `<span class="cg-pv-m az" title="Nuevo proveedor: NIT válido (dígito verificador)${x.nombrePorNit || ['XML', 'SAT'].includes(r.origen) || r.leida === 'SAT' ? ', nombre según la SAT' : ''}. Se agrega al catálogo al registrar."><i class="ti ti-user-plus" aria-hidden="true"></i>Nuevo</span>`
        : `<span class="cg-pv-m ro" title="${propio ? 'Es el NIT de la empresa (el receptor): escribe el NIT del proveedor' : nit ? 'El NIT no pasa la validación del dígito verificador' : 'Falta el NIT del emisor'}"><i class="ti ti-alert-triangle" aria-hidden="true"></i>${propio ? 'Empresa' : nit ? 'NIT' : 'Falta'}</span>`;
      const nombre = pv ? `<span class="cg-pv-n" title="${esc(pv.nombre_comercial)}">${esc(pv.nombre_comercial)}</span>` : aMano ? `<input class="cg-in" data-cg-r="proveedor" value="${esc(r.proveedor || '')}" placeholder="Nombre del proveedor">` : `<span class="cg-pv-n" title="${esc(x.nombre_emisor || '')}">${esc(x.nombre_emisor || x.archivo || '')}</span>`;
      const campoNit = vale ? `<input class="cg-in cg-nit ${ok ? '' : 'mal'}" data-cg-r="nit" value="${esc(nit)}" placeholder="NIT" aria-label="NIT del emisor">` : esc(nitNormal(nit));
      return [`<span class="cg-emi-l">${nombre}${marca}</span>`, campoNit];
    }
    function vistaRev() {
      if (!rev.length) return '';
      const marcadas = rev.filter((r) => r.sel && VALE.includes(r.estado));
      const est = (r) => ({ NUEVA: r.leida === 'SAT' ? '<span class="cg-chip ok" title="Leída del archivo y confirmada con la compra descargada de la SAT">Confirmada SAT</span>' : '<span class="cg-chip ok">Nueva</span>', LEIDA: `<span class="cg-chip az" title="${esc(`Leída ${r.x?.ocr ? 'con OCR de la imagen' : 'del texto del PDF'}${r.x?.fuente?.includes('QR') ? ' y su código QR' : ''}${r.x?.ivaEstimado ? '. El IVA se calculó (12 %).' : ''}`)}">Leída · revisa</span>`, PDF: `<span class="cg-chip am" title="${esc(r.motivo || '')}">Sin datos · escríbelos</span>`, YA: `<span class="cg-chip am">Ya en ${esc(r.ya)}</span>`, REPETIDA: '<span class="cg-chip am">Repetida</span>', ERROR: `<span class="cg-chip ro" title="${esc(r.motivo || '')}">${esc(r.motivo || 'Error')}</span>` })[r.estado];
      const filas = rev.map((r, i) => {
        const vale = VALE.includes(r.estado), x = r.x || {}, aMano = ['PDF', 'LEIDA'].includes(r.estado);
        const arch = [r.xml || r.origen === 'XML' ? '<i class="ti ti-file-code" title="XML" aria-hidden="true"></i>' : '', r.pdf ? `<i class="ti ti-${/\.pdf$/i.test(r.pdf.name) ? 'file-type-pdf' : 'photo'}" title="${esc(r.pdf.name)}" aria-hidden="true"></i>` : '', r.origen === 'SAT' ? '<i class="ti ti-cloud-download" title="De la SAT" aria-hidden="true"></i>' : ''].join('');
        return `<tr class="${vale ? '' : 'cg-off'}" data-cg-i="${i}"><td class="cg-c"><input type="checkbox" data-cg-r="sel" ${r.sel ? 'checked' : ''} ${vale ? '' : 'disabled'} aria-label="Incluir"></td>
          ${(() => { const [e1, e2] = vistaEmisor(r, vale, aMano); return `<td class="cg-emi" title="${esc(x.archivo || '')}">${e1}</td><td>${e2}</td>`; })()}
          <td>${aMano ? `<input class="cg-in" data-cg-r="documento" value="${esc(r.documento || '')}">` : esc([x.serie, x.numero].filter(Boolean).join('-'))} ${arch}</td>
          <td>${dia(x.fecha_emision)}</td>
          <td>${vale ? `<select data-cg-r="tipo" aria-label="Tipo de gasto">${TIPOS.map((t) => `<option ${t === r.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select>` : '—'}</td>
          <td class="num">${vale ? `<input type="number" step="0.01" min="0" class="cg-in cg-num" data-cg-r="monto" value="${r2(r.monto) || ''}" aria-label="Monto sin IVA">` : m2(r.monto)}${r.usd ? `<small>US$ × ${tc()}</small>` : ''}</td>
          <td class="num">${vale ? `<input type="number" step="0.01" min="0" class="cg-in cg-num" data-cg-r="iva" value="${r2(r.iva)}" aria-label="IVA">` : m2(r.iva)}</td>
          <td class="num cg-tot"><b>${m2(r2(r.monto) + r2(r.iva))}</b>${r.usd && x.gran_total ? `<small>US$ ${m2(x.gran_total)}</small>` : x.totalSupuesto ? '<small class="cg-aviso-t">revisa el total</small>' : ''}</td>
          <td class="cg-c"><input type="checkbox" data-cg-r="costo" ${r.costo ? 'checked' : ''} ${vale ? '' : 'disabled'} aria-label="Va al costo"></td>
          <td>${est(r)}</td><td class="cg-c cg-nw">${r.pdf || r.xml ? '<button type="button" class="cg-b" data-cg="rev-ver" title="Ver el archivo"><i class="ti ti-eye" aria-hidden="true"></i></button>' : ''}<button type="button" class="cg-b" data-cg="rev-quitar" aria-label="Quitar de la revisión"><i class="ti ti-x" aria-hidden="true"></i></button></td></tr>`;
      }).join('');
      return `<div class="cg-rev"><div class="cg-rev-cab"><b>Revisión · ${rev.length} archivo(s)</b><span>El tipo se propone por el emisor y la descripción; puedes cambiarlo.</span>
        <label class="boton secundario-sm cg-mas" title="Agregar más facturas (también puedes arrastrarlas aquí)"><i class="ti ti-paperclip" aria-hidden="true"></i> Agregar<input type="file" multiple accept=".xml,.zip,.pdf,.jpg,.jpeg,.png,.webp" data-cg-archivos hidden></label>
        <button type="button" class="boton secundario-sm" data-cg="rev-limpiar">Descartar</button>
        <button type="button" class="boton primario-sm" data-cg="registrar" ${ocupado ? 'disabled' : ''}><i class="ti ti-check" aria-hidden="true"></i> Registrar ${marcadas.length} gasto(s) · total Q ${m2(marcadas.reduce((t, r) => t + r2(r.monto) + r2(r.iva), 0))}</button></div>
        <div class="cg-scroll"><table class="cg-t cg-revt"><colgroup><col class="cg-wc"><col><col class="cg-w6"><col class="cg-w7"><col class="cg-w6"><col class="cg-w9"><col class="cg-w6"><col class="cg-w6"><col class="cg-w6"><col class="cg-wk"><col class="cg-w7"><col class="cg-wa"></colgroup>
        <thead><tr><th class="cg-c"></th><th>Emisor</th><th>NIT</th><th>Factura</th><th>Fecha</th><th>Tipo de gasto</th><th class="num">Sin IVA Q</th><th class="num">IVA Q</th><th class="num">Total Q</th><th class="cg-c">Costo</th><th>Estado</th><th></th></tr></thead><tbody>${filas}</tbody></table></div></div>`;
    }
    // Gastos que vienen de un recibo (script 521): provisionales hasta que el recibo se liquida con su factura.
    const provisional = (g) => g.origen === 'RECIBO' && g.extras?.provisional === true;
    // Documento en dos renglones: número arriba y serie / estado del recibo abajo, sin cortar.
    function docCelda(g, fac) {
      if (g.origen === 'RECIBO') {
        const n = esc(String(g.extras?.recibo_numero ?? ''));
        return provisional(g) ? `<b>Recibo ${n}</b><span class="cg-rec pv" title="Costo provisional: el recibo aún no tiene factura">Provisional</span>`
          : `<b>${esc(g.numero_factura || fac || '')}</b><small>${g.serie ? `Serie ${esc(g.serie)} · ` : ''}<span class="cg-rec">Liquidó recibo ${n}</span></small>`;
      }
      if (g.autorizacion) return `<b>${esc(g.numero_factura || fac || '')}</b>${g.serie ? `<small>Serie ${esc(g.serie)}</small>` : ''}`;
      return esc(fac || '');
    }
    // Facturas de los gastos (FEL o con archivo), agrupadas por documento, con su XML, PDF o foto.
    function vistaFacturas() {
      const gs = gastos().filter((g) => !provisional(g) && (g.autorizacion || g.xml_ruta || g.pdf_ruta));
      const grupos = new Map();
      for (const g of gs) {
        const k = g.autorizacion || `${g.nit || g.proveedor || ''}|${g.serie || ''}|${g.numero_factura || g.documento || g.id}`;
        if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(g);
      }
      const sin = gastos().filter((g) => !provisional(g) && !(g.autorizacion || g.xml_ruta || g.pdf_ruta)).length;
      const facs = [...grupos.values()].map((l) => {
        const g = l[0], total = r2(l.reduce((t, x) => t + r2(x.monto_q) + r2(x.iva_q), 0));
        const doc = g.autorizacion ? [g.serie, g.numero_factura].filter(Boolean).join('-') || g.documento : g.documento || g.pdf_nombre || g.xml_nombre || 'Factura';
        const xml = l.find((x) => x.xml_ruta)?.xml_ruta, pdf = l.find((x) => x.pdf_ruta);
        return { g, l, total, doc, xml, pdf, prov: provs?.id.get(g.proveedor_id)?.nombre_comercial || g.proveedor || '' };
      });
      if (!facs.length) return `<div class="cg-recs"><div class="cg-cab cg-cab-r"><b><i class="ti ti-file-invoice" aria-hidden="true"></i> Facturas de la DUCA</b></div><p class="cg-vacio"><i class="ti ti-file-off" aria-hidden="true"></i> Sin facturas cargadas: agrega el XML, PDF o foto de cada factura de gasto.</p></div>`;
      const tarjetas = facs.map((f) => `<div class="cg-rc cg-fc ${f.g.autorizacion ? '' : 'sa'}" data-cg-g="${f.g.id}">
          <span class="cg-rc-n" title="${esc(f.g.autorizacion ? `Autorización ${f.g.autorizacion}` : 'Sin autorización FEL')}">${esc(f.doc)}</span><span class="cg-rc-p" title="${esc(f.prov)}">${esc(f.prov)}</span>
          <span class="cg-rc-m">Q ${m2(f.total)}</span>
          <span class="cg-rc-e">${dia(f.g.fecha)} · ${esc(f.l.map((x) => x.tipo).filter((v, i, a) => a.indexOf(v) === i).join(', '))}${f.g.nit ? ` · NIT ${esc(f.g.nit)}` : ''}${f.l.length > 1 ? ` · ${f.l.length} gastos` : ''}${f.g.origen === 'RECIBO' ? ' · liquidó recibo' : ''}</span>
          <span class="cg-fc-b">${f.xml ? `<button type="button" class="cg-b" data-cg="abrir" data-ruta="${esc(f.xml)}" title="Ver el XML"><i class="ti ti-file-code" aria-hidden="true"></i> XML</button>` : ''}${f.pdf ? `<button type="button" class="cg-b" data-cg="abrir" data-ruta="${esc(f.pdf.pdf_ruta)}" title="Ver ${esc(f.pdf.pdf_nombre || 'la factura')}"><i class="ti ti-${/.pdf$/i.test(f.pdf.pdf_ruta) ? 'file-type-pdf' : 'photo'}" aria-hidden="true"></i> ${/.pdf$/i.test(f.pdf.pdf_ruta) ? 'PDF' : 'Foto'}</button>` : ''}<button type="button" class="cg-b ${ver === f.g.id ? 'on' : ''}" data-cg="ver" data-cg-ir="1" title="Ver el detalle y la vista previa en la lista"><i class="ti ti-eye${ver === f.g.id ? '-off' : ''}" aria-hidden="true"></i> Detalle</button></span></div>`).join('');
      const tot = r2(facs.reduce((t, f) => t + f.total, 0));
      return `<div class="cg-recs"><div class="cg-cab cg-cab-r"><b><i class="ti ti-file-invoice" aria-hidden="true"></i> Facturas de la DUCA</b><span class="cg-chip">${facs.length} factura(s) · Q ${m2(tot)}</span>${facs.some((f) => !f.xml) ? `<span class="cg-chip am" title="Facturas cargadas solo con PDF o foto: el XML trae todos los datos">${facs.filter((f) => !f.xml).length} sin XML</span>` : ''}${sin ? `<span class="cg-chip" title="Gastos registrados a mano, sin archivo de factura">${sin} gasto(s) sin factura</span>` : ''}</div>
        <div class="cg-rcs">${tarjetas}</div></div>`;
    }
    function vistaRecibos() {
      const rs = recibos ? recibos() : null; if (!rs) return '';
      const vig = rs.filter((r) => r.estado !== 'ANULADO'), pend = vig.filter((r) => r.estado === 'PENDIENTE');
      const fmt = (t) => String(t || '').slice(0, 10).split('-').reverse().join('/');
      const tarjetas = vig.map((r) => `<button type="button" class="cg-rc ${r.estado === 'PENDIENTE' ? 'pe' : 'li'}" data-cg="recibos" title="Abrir en Recibos de gastos">
          <span class="cg-rc-n">Recibo ${r.numero}</span><span class="cg-rc-p">${esc(r.proveedor_nombre)}</span>
          <span class="cg-rc-m">Q ${m2(r.total)}</span><span class="cg-rc-e">${r.estado === 'PENDIENTE' ? 'Pendiente de factura' : `Factura ${esc([r.factura_serie, r.factura_numero].filter(Boolean).join('-'))}`} · ${fmt(r.fecha)}</span></button>`).join('');
      return `<div class="cg-recs"><div class="cg-cab cg-cab-r"><b><i class="ti ti-receipt-2" aria-hidden="true"></i> Recibos de la DUCA</b><span class="cg-chip">${vig.length} recibo(s) · Q ${m2(vig.reduce((t, r) => t + Number(r.total || 0), 0))}</span>${pend.length ? `<span class="cg-chip am">${pend.length} pendiente(s) de factura · Q ${m2(pend.reduce((t, r) => t + Number(r.total || 0), 0))} provisional</span>` : ''}
        <span class="cg-cab-b"><button type="button" class="boton secundario-sm" data-cg="recibos"><i class="ti ti-receipt-2" aria-hidden="true"></i> ${vig.length ? 'Ver recibos' : 'Registrar recibo'}</button></span></div>
        ${vig.length ? `<div class="cg-rcs">${tarjetas}</div>` : '<p class="cg-vacio"><i class="ti ti-receipt-off" aria-hidden="true"></i> Sin recibos de gastos para esta póliza.</p>'}</div>`;
    }
    function vistaLista() {
      const gs = gastos(), ed = editable();
      const tot = (k, s) => r2(gs.filter((g) => !s || g.al_costo).reduce((t, g) => t + Number(g[k] || 0), 0));
      const filas = gs.map((g) => {
        const items = g.extras?.productos || [];
        const fac = g.autorizacion ? [g.serie, g.numero_factura].filter(Boolean).join('-') || g.documento : g.documento;
        const doc = docCelda(g, fac);
        const det = ver === g.id ? `<tr class="cg-items"><td colspan="9"><div class="cg-det"><div class="cg-det-i">${repartoGasto(g)}${items.length ? '<b class="cg-sub">Artículos de la factura</b>' : ''}${items.length ? `<table class="cg-t cg-art"><colgroup><col class="cg-wc"><col><col class="cg-w6"><col class="cg-w7"><col class="cg-w7"></colgroup><thead><tr><th>#</th><th>Descripción</th><th class="num">Cant.</th><th class="num">P. unit.</th><th class="num">Total</th></tr></thead><tbody>${items.map((it, k) => `<tr><td>${it.linea || k + 1}</td><td><span class="cg-bs">${it.tipo === 'Servicio' ? 'S' : 'B'}</span> ${esc(it.descripcion || '')}</td><td class="num">${Number(it.cantidad || 0).toLocaleString('es-GT')}</td><td class="num">${m2(it.precio_unitario)}</td><td class="num">${m2(it.total)}</td></tr>`).join('')}</tbody></table>` : '<p class="cg-nota">Este gasto no tiene artículos: se registró a mano o desde un PDF.</p>'}
          ${g.autorizacion ? `<p class="cg-nota">Autorización ${esc(g.autorizacion)}${g.nit ? ` · NIT ${esc(g.nit)}` : ''}${g.total_factura != null ? ` · Total factura ${g.moneda && g.moneda !== 'GTQ' ? 'US$' : 'Q'} ${m2(g.total_factura)}` : ''}${g.registrado_por ? ` · Registró ${esc(g.registrado_por)}` : ''}</p>` : ''}</div>${g.pdf_ruta || g.xml_ruta ? `<div class="cg-prev" data-cg-prev="${g.id}"><span class="cg-nota">Cargando el archivo…</span></div>` : '<div class="cg-prev"><span class="cg-nota">Este gasto no tiene archivo adjunto.</span></div>'}</div></td></tr>` : '';
        return `<tr data-cg-g="${g.id}" class="${ver === g.id ? 'cg-sel' : ''}"><td class="cg-wr">${esc(g.tipo)}</td><td class="cg-wr" title="${esc(`${provs?.id.get(g.proveedor_id)?.nombre_comercial || g.proveedor || ''}${g.nit ? ` · NIT ${g.nit}` : ''}`)}">${esc(provs?.id.get(g.proveedor_id)?.nombre_comercial || g.proveedor || '')}${g.proveedor_id ? ` <span class="cg-pv-c" title="Proveedor ${esc(String(provs?.id.get(g.proveedor_id)?.codigo ?? ''))} · NIT ${esc(g.nit || '')}"><i class="ti ti-truck" aria-hidden="true"></i>${esc(String(provs?.id.get(g.proveedor_id)?.codigo ?? ''))}</span>` : g.nit ? ' <span class="cg-pv-c" title="Sin proveedor del catálogo">NIT ' + esc(g.nit) + '</span>' : ''}</td><td class="cg-wr" title="${esc(fac || '')}">${doc}</td><td>${dia(g.fecha)}</td>
          <td class="num">${m2(g.monto_q)}</td><td class="num">${m2(g.iva_q)}</td><td class="num cg-tot" title="${esc(g.total_factura != null && g.moneda && g.moneda !== 'GTQ' ? `Factura en US$ ${m2(g.total_factura)}` : '')}"><b>${m2(r2(g.monto_q) + r2(g.iva_q))}</b></td><td class="cg-c">${g.al_costo ? '<i class="ti ti-check cg-si" aria-label="Sí"></i>' : '<span class="cg-no">No</span>'}</td>
          <td class="cg-acc">${g.xml_ruta ? `<button type="button" class="cg-b" data-cg="abrir" data-ruta="${esc(g.xml_ruta)}" title="Ver el XML"><i class="ti ti-file-code" aria-hidden="true"></i></button>` : ''}${g.pdf_ruta ? `<button type="button" class="cg-b" data-cg="abrir" data-ruta="${esc(g.pdf_ruta)}" title="Ver ${esc(g.pdf_nombre || 'la factura')}"><i class="ti ti-${/\.pdf$/i.test(g.pdf_ruta) ? 'file-type-pdf' : 'photo'}" aria-hidden="true"></i></button>` : ''}
            <button type="button" class="cg-b ${ver === g.id ? 'on' : ''}" data-cg="ver" title="Ver el detalle"><i class="ti ti-eye${ver === g.id ? '-off' : ''}" aria-hidden="true"></i></button>
            ${ed && !provisional(g) ? '<button type="button" class="cg-b ro" data-cg="quitar" title="Quitar el gasto"><i class="ti ti-trash" aria-hidden="true"></i></button>' : ''}</td></tr>${det}`;
      }).join('');
      if (!gs.length) return rev.length ? '' : '<p class="cg-vacio"><i class="ti ti-receipt-off" aria-hidden="true"></i> Sin gastos locales registrados.</p>';
      return `<div class="cg-scroll cg-scroll-l"><table class="cg-t cg-lista"><colgroup><col class="gl-t"><col class="gl-p"><col class="gl-d"><col class="gl-f"><col class="gl-m"><col class="gl-i"><col class="gl-m"><col class="gl-c"><col class="gl-a"></colgroup>
        <thead><tr><th>Tipo</th><th>Proveedor</th><th>Documento</th><th>Fecha</th><th class="num">Monto Q</th><th class="num">IVA Q</th><th class="num">Total Q</th><th class="cg-c">Costo</th><th class="cg-acc">Detalle</th></tr></thead>
        <tbody>${filas || '<tr><td colspan="9" class="tk-vacio">Sin gastos locales.</td></tr>'}</tbody>
        ${gs.length ? `<tfoot><tr><td colspan="4">Total · ${gs.length} gasto(s) · al costo Q ${m2(tot('monto_q', true))}</td><td class="num">${m2(tot('monto_q'))}</td><td class="num">${m2(tot('iva_q'))}</td><td class="num">${m2(tot('monto_q') + tot('iva_q'))}</td><td colspan="2"></td></tr></tfoot>` : ''}</table></div>`;
    }
    // Prorrateo de los gastos al costo en los productos (misma base que el flete y el seguro de la póliza).
    const METODO = { VALOR: 'valor FOB', PESO: 'peso', CANTIDAD: 'cantidad' };
    function vistaProrrateo() {
      if (!costeo) return '';
      // Facturas que van a la columna Gastos: las registradas al costo y las marcadas en la revisión (vista previa).
      const corto = (t) => String(t || '').replace(/,?\s*(S\.?\s?A\.?|SOCIEDAD ANONIMA|LIMITADA|LTDA\.?)\s*$/i, '').trim();
      const fs = [
        ...gastos().filter((g) => g.al_costo).map((g) => ({ nombre: provs?.id.get(g.proveedor_id)?.nombre_comercial || g.proveedor || g.tipo, doc: g.autorizacion ? [g.serie, g.numero_factura].filter(Boolean).join('-') : g.documento, tipo: g.tipo, monto: r2(g.monto_q), nueva: false })),
        ...rev.filter((r) => r.sel && r.costo && VALE.includes(r.estado) && r2(r.monto) > 0).map((r) => ({ nombre: provDe(r)?.nombre_comercial || nombreDe(r) || r.x?.archivo, doc: ['PDF', 'LEIDA'].includes(r.estado) ? r.documento : [r.x?.serie, r.x?.numero].filter(Boolean).join('-'), tipo: r.tipo, monto: r2(r.monto), nueva: true }))];
      let C, C0;
      try { C = costeo(fs.map((f) => ({ monto_q: f.monto, al_costo: true }))); C0 = costeo([]); } catch { return ''; }
      if (!C.productos?.length) return '';
      const reps = fs.map((f) => C.reparto(f.monto));
      // Más de 5 facturas: las primeras 4 y el resto junto.
      const MAX = 5, cols = fs.length <= MAX ? fs.map((f, k) => ({ ...f, vals: reps[k] }))
        : [...fs.slice(0, MAX - 1).map((f, k) => ({ ...f, vals: reps[k] })), { nombre: `Otras ${fs.length - MAX + 1}`, doc: '', tipo: '', monto: r2(fs.slice(MAX - 1).reduce((t, f) => t + f.monto, 0)), nueva: fs.slice(MAX - 1).some((f) => f.nueva), vals: C.productos.map((_, i) => r2(reps.slice(MAX - 1).reduce((t, v) => t + v[i], 0))) }];
      const total = r2(fs.reduce((t, f) => t + f.monto, 0)), asignado = r2(C.lineas.reduce((t, l) => t + Number(l.gastos_q || 0), 0)), cuadra = Math.abs(asignado - total) < 0.005;
      const nuevas = fs.filter((f) => f.nueva).length;
      const filas = C.productos.map((pr, i) => {
        const l = C.lineas[i], l0 = C0.lineas[i], pc = pr.parte * 100;
        return `<tr><td>${pr.linea ?? i + 1}</td><td title="${esc(pr.descripcion || '')}">${esc(pr.descripcion || '')}</td>
          <td><span class="cg-pc"><span class="cg-bar"><i style="width:${Math.min(100, pc).toFixed(1)}%"></i></span>${pc.toFixed(1)} %</span></td>
          ${cols.map((c) => `<td class="num ${c.nueva ? 'cg-fn' : ''}">${c.vals[i] ? m2(c.vals[i]) : '—'}</td>`).join('')}
          <td class="num cg-tot"><b>${m2(l.gastos_q)}</b></td><td class="num">${m2(l.costo_total_q)}</td>
          <td class="num" title="Sin gastos Q ${m2(l0?.costo_unitario_q)}">${pr.cantidad ? m2(l.costo_unitario_q) : '—'}</td></tr>`;
      }).join('');
      const cab = cols.map((c) => `<th class="num ${c.nueva ? 'cg-fn' : ''}" title="${esc(`${c.nombre || ''}${c.doc ? ` · ${c.doc}` : ''}${c.tipo ? ` · ${c.tipo}` : ''} · Q ${m2(c.monto)}${c.nueva ? ' · en revisión: se aplica al registrar' : ''}`)}">${esc(corto(c.nombre).slice(0, 16) || '—')}</th>`).join('');
      return `<div class="cg-pro"><div class="cg-cab"><b><i class="ti ti-arrows-split" aria-hidden="true"></i> Prorrateo de la columna Gastos</b>
        <span class="cg-chip">Por ${esc(METODO[C.metodo] || String(C.metodo).toLowerCase())} · igual que flete y seguro</span>
        <span class="cg-chip">${fs.length} factura(s) al costo · Q ${m2(total)}</span>
        ${nuevas ? `<span class="cg-chip az cg-fn-c" title="Las facturas en revisión se muestran como vista previa; se aplican al costo al registrarlas."><i class="ti ti-eye" aria-hidden="true"></i> Vista previa: ${nuevas} en revisión</span>` : ''}
        <span class="cg-cuadre ${cuadra ? 'ok' : 'ro'}"><i class="ti ti-${cuadra ? 'circle-check' : 'alert-triangle'}" aria-hidden="true"></i> ${cuadra ? 'Cuadra al centavo' : `Diferencia Q ${m2(total - asignado)}`}</span></div>
        ${fs.length ? '' : '<p class="cg-vacio">Aún no hay facturas al costo: al cargarlas, aquí se ve cuánto le toca a cada producto.</p>'}
        <div class="cg-scroll cg-scroll-l"><table class="cg-t cg-matriz"><colgroup><col class="cg-wc"><col><col class="cg-w8">${cols.map(() => '<col class="cg-w7">').join('')}<col class="cg-w7"><col class="cg-w8"><col class="cg-w7"></colgroup>
        <thead><tr><th>#</th><th>Producto</th><th>Participación</th>${cab}<th class="num">Gastos Q</th><th class="num">Costo total Q</th><th class="num" title="Costo unitario con los gastos">Unitario Q</th></tr></thead>
        <tbody>${filas}</tbody>
        <tfoot><tr><td colspan="2">Total · ${C.productos.length} producto(s)</td><td>100 %</td>${cols.map((c) => `<td class="num ${c.nueva ? 'cg-fn' : ''}">${m2(c.monto)}</td>`).join('')}<td class="num">${m2(asignado)}</td><td class="num">${m2(C.tot.costo_total_q)}</td><td class="num" title="Costo total sin gastos">${m2(C0.tot.costo_total_q)}</td></tr></tfoot></table></div></div>`;
    }
    // Cuánto de un gasto le tocó a cada producto.
    function repartoGasto(g) {
      if (!costeo || !g.al_costo) return g.al_costo ? '' : '<p class="cg-nota">Este gasto no va al costo: no se prorratea.</p>';
      let C; try { C = costeo(gastos()); } catch { return ''; }
      if (!C.productos?.length) return '';
      const rs = C.reparto(Number(g.monto_q || 0));
      return `<b class="cg-sub">Reparto de este gasto · Q ${m2(g.monto_q)}</b><table class="cg-t cg-art"><colgroup><col class="cg-wc"><col><col class="cg-w6"><col class="cg-w7"></colgroup><thead><tr><th>#</th><th>Producto</th><th class="num">%</th><th class="num">Q</th></tr></thead><tbody>${C.productos.map((pr, i) => `<tr><td>${pr.linea ?? i + 1}</td><td>${esc(pr.descripcion || '')}</td><td class="num">${(pr.parte * 100).toFixed(1)}</td><td class="num">${m2(rs[i])}</td></tr>`).join('')}</tbody></table>`;
    }
    function vistaManual() {
      return `<form class="pf-modform com-gas" novalidate><label class="campo"><span>Tipo</span><select name="tipo">${TIPOS.map((x) => `<option>${x}</option>`).join('')}</select></label><label class="campo"><span>Proveedor</span><input name="proveedor"></label><label class="campo"><span>Documento</span><input name="documento"></label><label class="campo"><span>Monto sin IVA Q</span><input type="number" name="monto" step="0.01" min="0"></label><label class="campo"><span>IVA Q</span><input type="number" name="iva" step="0.01" min="0" value="0"></label><label class="pc-check"><input type="checkbox" name="costo" checked> Va al costo</label><button type="submit" class="boton secundario-sm"><i class="ti ti-plus" aria-hidden="true"></i> Agregar gasto</button></form>`;
    }
    function vista() {
      const ed = editable(), p = poliza(), gs = gastos();
      const cab = `<div class="cg-cab"><b><i class="ti ti-receipt" aria-hidden="true"></i> Gastos locales</b><span class="cg-chip">${gs.length} registrado(s) · Q ${m2(gs.filter((g) => g.al_costo).reduce((t, g) => t + Number(g.monto_q || 0), 0))} al costo</span>${gs.some(provisional) ? `<span class="cg-chip am" title="Gastos de recibos todavía sin factura: se sustituyen al liquidar el recibo">Q ${m2(gs.filter(provisional).reduce((t, g) => t + Number(g.monto_q || 0), 0))} provisional de recibos</span>` : ''}${ed && liquidada() ? '<span class="cg-chip az" title="Póliza liquidada: al registrar o quitar gastos se recalcula su costo (se pide confirmar el costo nuevo). Si ya tiene partida contable, primero hay que anularla."><i class="ti ti-calculator" aria-hidden="true"></i> Liquidada: recalcula el costo</span>' : ''}
        ${ed ? `<span class="cg-cab-b">${gs.length ? `<button type="button" class="boton secundario-sm" data-cg="mover" title="Pasar los gastos registrados a otra póliza registrada"><i class="ti ti-arrows-exchange" aria-hidden="true"></i> Mover a otra póliza</button>` : ''}<button type="button" class="boton secundario-sm" data-cg="sat"><i class="ti ti-search" aria-hidden="true"></i> Buscar en compras SAT</button>${liquidada() ? '' : `<button type="button" class="boton secundario-sm ${manual ? 'on' : ''}" data-cg="manual"><i class="ti ti-pencil" aria-hidden="true"></i> Gasto manual</button>`}</span>` : ''}</div>`;
      if (!ed) return `${cab}${p && ctx.admin ? `<p class="cg-aviso"><i class="ti ti-lock" aria-hidden="true"></i> La póliza está ${esc(String(p.estado || '').toLowerCase())}: ${p.estado === 'INGRESADA' ? 'sus productos ya entraron a la bodega con el costo liquidado, así que sus gastos ya no cambian.' : 'sus gastos ya no cambian.'}</p>` : ''}${vistaLista()}${vistaFacturas()}${vistaRecibos()}${vistaProrrateo()}`;
      return `${cab}${manual && !liquidada() ? vistaManual() : ''}
        ${rev.length && !ocupado ? '' : `<label class="cg-drop ${ocupado ? 'ocupado' : ''}" title="XML FEL, PDF, fotos (JPG, PNG) o un ZIP. El XML trae todos los datos; el PDF o la foto se interpretan (código QR, texto y OCR) y se confirman con las compras de la SAT. Revisa los montos leídos."><i class="ti ti-${ocupado ? 'loader-2' : 'cloud-upload'}" aria-hidden="true"></i><span><b>${ocupado ? esc(avance || 'Trabajando…') : 'Arrastra aquí las facturas de los gastos en el país'}</b>${ocupado ? '' : '<small>XML FEL, PDF, foto o ZIP: se leen y se confirman con la SAT.</small>'}</span>
          <span class="boton secundario-sm"><i class="ti ti-paperclip" aria-hidden="true"></i> Elegir archivos</span><input type="file" multiple accept=".xml,.zip,.pdf,.jpg,.jpeg,.png,.webp" data-cg-archivos hidden></label>`}
        ${mover ? vistaMover() : ''}${sat ? vistaSat() : ''}${vistaRev()}${vistaLista()}${vistaFacturas()}${vistaRecibos()}${vistaProrrateo()}`;
    }
    // Vista previa del archivo de un gasto registrado (enlace firmado del bucket privado).
    async function vistaPrevia(g) {
      const caja = cont.querySelector(`[data-cg-prev="${g?.id}"]`); if (!g || !caja) return;
      const ruta = g.pdf_ruta || g.xml_ruta, r = await sb.storage.from(BUCKET).createSignedUrl(ruta, 600);
      if (r.error) { caja.innerHTML = `<span class="cg-nota">No se pudo abrir el archivo: ${esc(window.UI.traducirError(r.error))}</span>`; return; }
      const u = r.data.signedUrl, nombre = esc(g.pdf_nombre || g.xml_nombre || 'archivo');
      const abrir = `<button type="button" class="cg-b" data-cg="abrir" data-ruta="${esc(ruta)}" title="Abrir en otra pestaña"><i class="ti ti-external-link" aria-hidden="true"></i></button>`;
      caja.innerHTML = `<div class="cg-prev-cab"><i class="ti ti-paperclip" aria-hidden="true"></i> ${nombre} ${abrir}</div>${/\.(jpe?g|png|webp)$/i.test(ruta) ? `<img src="${u}" alt="Factura ${nombre}">` : /\.pdf$/i.test(ruta) ? `<iframe src="${u}" title="Factura ${nombre}"></iframe>` : '<span class="cg-nota">XML de la factura: ábrelo con el botón.</span>'}`;
    }
    // Mover los gastos registrados a otra póliza REGISTRADA de la empresa (facturas cargadas en la póliza equivocada).
    function vistaMover() {
      const gs = gastos(), tot = gs.reduce((t, g) => t + Number(g.monto_q || 0), 0);
      if (!mover.lista.length) return `<div class="cg-mover"><i class="ti ti-info-circle" aria-hidden="true"></i> No hay otra póliza registrada de esta empresa a la cual mover los gastos. <button type="button" class="cg-b" data-cg="mover-x" title="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></div>`;
      return `<div class="cg-mover"><i class="ti ti-arrows-exchange" aria-hidden="true"></i> Mover los ${gs.length} gasto(s) · Q ${m2(tot)} a la póliza
        <select data-cg-mover>${mover.lista.map((x) => `<option value="${x.id}" ${mover.destino === x.id ? 'selected' : ''}>No. ${x.numero} · ${esc(x.duca || 'sin DUCA')} · ${esc(x.proveedor_nombre || '')}</option>`).join('')}</select>
        <button type="button" class="boton primario-sm" data-cg="mover-ok"><i class="ti ti-check" aria-hidden="true"></i> Mover</button><button type="button" class="boton secundario-sm" data-cg="mover-x">Cancelar</button></div>`;
    }
    async function abrirMover() {
      const p = poliza();
      const { data, error: e } = await sb.from('com_polizas').select('id, numero, duca, proveedor_nombre, estado').eq('localidad_id', ctx.sel.loc).eq('estado', 'REGISTRADA').neq('id', p.id).order('numero', { ascending: false });
      if (e) return aviso(window.UI.traducirError(e));
      mover = { lista: data || [], destino: data?.[0]?.id ?? null }; pintarTab();
    }
    const CAMPOS_GASTO = ['tipo', 'proveedor', 'documento', 'fecha', 'monto_q', 'iva_q', 'al_costo', 'nit', 'autorizacion', 'serie', 'numero_factura', 'moneda', 'total_factura', 'origen', 'extras', 'xml_ruta', 'xml_nombre', 'pdf_ruta', 'pdf_nombre', 'proveedor_id'];
    async function moverGastos() {
      const p = poliza(), d = mover?.lista.find((x) => x.id === mover.destino), gs = gastos(); if (!d || !gs.length) return;
      if (gs.some((g) => g.origen === 'RECIBO')) return aviso('Esta póliza tiene gastos de recibos: los recibos pertenecen a su DUCA y no se mueven. Anula el recibo y regístralo en la otra póliza.');
      const C = costeo([]), liq = liquidada();
      if (!confirm(`¿Mover los ${gs.length} gasto(s) de la póliza ${p.numero} a la póliza ${d.numero}?${liq ? `

La póliza ${p.numero} está liquidada: su costo se recalcula sin gastos.
Costo total ${q(p.costo_total_q)} → ${q(C.tot.costo_total_q)}` : ''}

La póliza ${d.numero} los tomará en su costeo.`)) return;
      const nuevos = gs.map((g) => Object.fromEntries(CAMPOS_GASTO.map((k) => [k, k === 'extras' ? g[k] || {} : g[k] ?? null])));
      // Primero se agregan en la póliza destino y después se quitan de esta: si algo falla, no se pierde ninguna factura.
      const r1 = await sb.rpc('com_gastos_actualizar', { p_poliza: d.id, p_nuevos: nuevos, p_quitar: [], p_lineas: [], p_totales: {} });
      if (r1.error) return aviso(error(r1.error));
      const r2_ = await sb.rpc('com_gastos_actualizar', { p_poliza: p.id, p_nuevos: [], p_quitar: gs.map((g) => g.id), p_lineas: C.lineas, p_totales: C.tot });
      if (r2_.error) return aviso(`Los gastos se copiaron a la póliza ${d.numero}, pero no se pudieron quitar de la póliza ${p.numero}: ${error(r2_.error)} Quítalos aquí para no duplicarlos.`);
      mover = null;
      aviso(`Se movieron ${gs.length} gasto(s) a la póliza ${d.numero}.${liq ? ` La póliza ${p.numero} se recalculó.` : ''}`);
      await recargar();
    }
    function pintarTab() { const t = cont.querySelector('.cg-tab'); if (t) t.innerHTML = vista(); }

    // ---------- Eventos ----------
    async function click(e) {
      const b = e.target.closest('[data-cg]'); if (!b) return false;
      const a = b.dataset.cg, i = Number(b.closest('[data-cg-i]')?.dataset.cgI), gid = Number(b.closest('[data-cg-g]')?.dataset.cgG);
      if (a === 'manual') { manual = !manual; pintarTab(); }
      else if (a === 'recibos') { try { sessionStorage.setItem('com-recibos-poliza', String(poliza()?.id || '')); } catch (_) {} location.hash = `#/${location.hash.split('/')[1] || 'comercio'}/com-recibos`; }
      else if (a === 'mover') { if (mover) { mover = null; pintarTab(); } else await abrirMover(); }
      else if (a === 'mover-x') { mover = null; pintarTab(); }
      else if (a === 'mover-ok') await moverGastos();
      else if (a === 'sat') { if (sat) { sat = null; pintarTab(); } else await buscarSat(); }
      else if (a === 'sat-cerrar') { sat = null; pintarTab(); }
      else if (a === 'sat-agregar') { agregarSat(); await marcarDuplicadas(); pintarTab(); }
      else if (a === 'rev-quitar') { rev.splice(i, 1); pintarTab(); }
      else if (a === 'rev-limpiar') { rev = []; pintarTab(); }
      else if (a === 'registrar') { if (!ocupado) await registrar(); }
      else if (a === 'ver') { ver = ver === gid ? null : gid; pintarTab(); if (ver) { vistaPrevia(gastos().find((g) => g.id === ver)); if (b.dataset.cgIr) cont.querySelector(`tr[data-cg-g="${ver}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }
      else if (a === 'rev-ver') { const r = rev[i], f = r?.pdf || r?.xml; if (f) { const u = URL.createObjectURL(f); window.open(u, '_blank'); setTimeout(() => URL.revokeObjectURL(u), 60000); } }
      else if (a === 'abrir') {
        const w = window.open('', '_blank');
        const r = await sb.storage.from(BUCKET).createSignedUrl(b.dataset.ruta, 600);
        if (r.error) { if (w) w.close(); aviso(window.UI.traducirError(r.error)); } else if (w) w.location = r.data.signedUrl; else window.open(r.data.signedUrl, '_blank');
      } else if (a === 'quitar') {
        const g = gastos().find((x) => x.id === gid); if (!g) return true;
        if (liquidada()) {
          try { if (!(await actualizarLiquidada([], [gid]))) return true; } catch (e3) { aviso(error(e3)); return true; }
        } else {
          if (!confirm(`¿Quitar el gasto ${g.proveedor || g.tipo} de Q ${m2(g.monto_q)}?`)) return true;
          const { error: e2 } = await sb.from('com_gastos').delete().eq('id', gid);
          if (e2) { aviso(window.UI.traducirError(e2)); return true; }
        }
        const rutas = [g.xml_ruta, g.pdf_ruta].filter(Boolean); if (rutas.length) await sb.storage.from(BUCKET).remove(rutas);
        await recargar();
      }
      return true;
    }
    function change(e) {
      const t = e.target;
      if (t.matches('[data-cg-mover]')) { if (mover) mover.destino = Number(t.value); return true; }
      if (t.matches('[data-cg-archivos]')) { if (t.files?.length) leer(t.files); t.value = ''; return true; }
      if (t.matches('[data-cg-sat-x]')) { const x = sat?.lista.find((s) => s.id === Number(t.dataset.cgSatX)); if (x) x.marcada = t.checked; return true; }
      if (t.matches('[data-cg-sat]')) { if (!sat) return true; sat[t.dataset.cgSat] = t.value; if (t.dataset.cgSat === 'filtro') pintarTab(); else cargarSat(); return true; }
      const k = t.dataset.cgR; if (!k) return false;
      const r = rev[Number(t.closest('[data-cg-i]')?.dataset.cgI)]; if (!r) return true;
      if (k === 'sel' || k === 'costo') r[k === 'sel' ? 'sel' : 'costo'] = t.checked;
      else if (k === 'monto' || k === 'iva') r[k] = r2(t.value);
      else r[k] = t.value;
      if (k === 'nit') r.nit = nitNormal(t.value);
      if (k === 'sel' || k === 'monto' || k === 'nit') pintarTab();
      return true;
    }
    // Arrastrar y soltar sobre la zona de carga.
    cont.addEventListener('dragover', (e) => { const z = e.target.closest?.('.cg-drop, .cg-rev'); if (!z) return; e.preventDefault(); z.classList.add('sobre'); });
    cont.addEventListener('dragleave', (e) => { const z = e.target.closest?.('.cg-drop, .cg-rev'); if (z) z.classList.remove('sobre'); });
    cont.addEventListener('drop', (e) => { const z = e.target.closest?.('.cg-drop, .cg-rev'); if (!z) return; e.preventDefault(); z.classList.remove('sobre'); if (e.dataTransfer?.files?.length) leer(e.dataTransfer.files); });

    // Al cambiar de póliza se descarta la revisión pendiente.
    let polId = null;
    function html() { const id = poliza()?.id ?? null; if (id !== polId) { polId = id; rev = []; sat = null; ver = null; manual = false; mover = null; } if (ctx.sel.loc && provLoc !== ctx.sel.loc) cargarProvs().then(pintarTab).catch(() => {}); return `<div class="cg-tab">${vista()}</div>`; }
    // Bloque del prorrateo solo, para mostrarlo en la pestaña Costeo.
    const prorrateo = () => (gastos().some((x) => x.al_costo) ? vistaProrrateo() : '');
    return { html, click, change, prorrateo };
  }
  window.COM_GASTOS = { controlador };
})();
