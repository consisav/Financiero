// Exportaciones con las mismas funciones de las pólizas de importación (script 527):
//   Registrar → Costear → Despachar de bodega, con Reversar (con motivo) y Anular.
//   · DUCA de exportación (comercio_duca.js con op.exportacion): PDF, procesamiento, aplicar a la exportación y etapas
//     de salida (autorización de embarque, embarcada).
//   · Productos del inventario con foto, existencia, costo editable, venta en quetzales, gastos prorrateados y margen.
//   · Gastos de exportación con su factura (XML FEL, ZIP, PDF o foto) o manuales: com_exportacion_gastos.
//   · Cobros del cliente del exterior con comprobante: com_exportacion_cobros.
//   · Documentos adjuntos por tipo (Exportación / Ambas), etiquetas de código de barras, PDF y Excel.
// Venta = valor total de la exportación × tipo de cambio. Costo = costo del inventario + gastos + flete y seguro que paga el
// exportador según el Incoterm. Gastos y flete se reparten entre los productos por su valor.
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};
  const BUCKET = 'comercio-exterior', FOTO_BUCKET = 'productos';
  const TIPOS_GASTO = ['AGENTE ADUANAL', 'FLETE INTERNO', 'FLETE INTERNACIONAL', 'SEGURO', 'ALMACENAJE', 'CERTIFICADOS Y PERMISOS', 'TRÁMITES', 'OTROS'];
  const REGLAS = [[/SEGURO|ASEGURADORA/, 'SEGURO'], [/NAVIER|MARITIM|AEROLINEA|CARGO|FREIGHT|INTERNACIONAL|CONSOLIDAD/, 'FLETE INTERNACIONAL'],
    [/ALMACEN|BODEGAJE|TERMINAL|PORTUARI|MUELLE|CONTENEDOR/, 'ALMACENAJE'], [/FLETE|TRANSPORT|CAMION|FURGON|ACARREO|TRASLADO/, 'FLETE INTERNO'],
    [/ADUAN|AGENTE|DESADUAN|DUCA|HONORARIO/, 'AGENTE ADUANAL'], [/CERTIFICAD|FITOSANIT|SANITARI|ORIGEN|MAGA|PERMISO|LICENCIA|VUPE|AGEXPORT/, 'CERTIFICADOS Y PERMISOS'], [/TRAMITE|VISAD|MINISTERIO/, 'TRÁMITES']];
  const FORMAS = ['TRANSFERENCIA', 'CARTA DE CRÉDITO', 'COBRANZA', 'DEPÓSITO', 'CHEQUE', 'OTRO'];
  const sinAcento = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const base = (n) => String(n || '').split(/[\\/›]/).pop().trim().replace(/\.[^.]+$/, '').toLowerCase();
  const nitNormal = (n) => String(n || '').toUpperCase().replace(/[^0-9K]/g, '');
  const proponer = (x) => { const t = sinAcento(`${x.nombre_emisor} ${(x.items || []).map((i) => i.descripcion).join(' ')}`); return (REGLAS.find(([re]) => re.test(t)) || [0, 'OTROS'])[1]; };
  const dia = (d) => (d ? fmt.fechaDia(String(d).slice(0, 10)) : '—');
  const yo = () => String(window.FIN.perfil?.()?.usuario || window.FIN.perfil?.()?.nombre || '').toUpperCase() || null;

  window.PANTALLAS['com-exportaciones'] = function (cont) {
    const { baseComercio, marca, kpi, botonesExp, empresaDe, faltaScript, etqProd, col, q, r2, r4, num, sum, exportar, leerTodo, adjuntosDoc } = window.COM_EXT;
    const ctx = montar(cont, { titulo: 'Exportaciones', icono: 'ti-file-export', clase: 'bk-movimientos bm-solo cx-rep pr-rep com-pol com-expo', grupo: 'Import. y export. · Exportaciones' });
    const { sb } = ctx;
    const f = { anio: new Date().getFullYear(), estado: 'TODAS' };
    let B = null, lista0 = [], actual = null, lineas = [], gastos = [], cobros = null, nueva = false, despacho = null, reversa = null;
    let costos = new Map(), exis = new Map(), falta527 = false;
    const G = { rev: [], ocupado: '', manual: false };
    const m = (v) => fmt.monto(num(v));
    const cant = (v) => num(v).toLocaleString('es-GT', { maximumFractionDigits: 4 });
    const mon = () => ctx.moneda(actual?.moneda_id)?.iso || 'ME';
    const errTxt = (e) => (/com_exportacion_cobros|com_costear_exportacion|com_reversar_exportacion|com_anular_exportacion|foto_ruta|autorizacion|numero_factura|xml_ruta|motivo_|schema cache|could not find the function/i.test(e?.message || '') && !/permiso|motivo de|no existe|ya |bodega|partida|productos/i.test(e?.message || '') ? 'Falta ejecutar en Supabase el script 527 (exportaciones completas).' : window.UI.traducirError(e));
    // Estado de trabajo: registrada (editable) → costeada → despachada.
    const costeada = () => !!actual?.costeada_en, despachada = () => !!actual?.inventario_en;
    const editable = () => ctx.admin && actual && actual.estado === 'REGISTRADA' && !costeada();

    // ---------- DUCA de exportación ----------
    const D = window.COM_DUCA.controlador({ ctx, cont, base: () => B, poliza: () => (nueva ? null : actual), lineas: () => lineas, recargar: (solo) => (solo ? pintar() : cargar()),
      op: { fk: 'exportacion_id', carpeta: 'exportacion', doc: 'exportación', exportacion: true, form: 'form.com-exp', encabezado: (x) => deDuca(x).enc, aplicar: aplicarDuca, guardarLineas: (id, x) => guardarLineasDuca(id, x, false) } });
    const AX = adjuntosDoc({ ctx, cont, tabla: 'com_exportacion_adjuntos', fk: 'exportacion_id', operacion: 'EXPORTACIÓN', carpeta: 'exportacion', script: '458', registro: () => (nueva ? null : actual), recargar: () => { D.estado.tab = 'adjuntos'; return cargar(); } });
    const digitos = (t) => String(t || '').replace(/\D/g, '');
    function deDuca(x) {
      const v = x.valores || {}, usd = ctx.monedas.find((y) => y.iso === 'USD');
      const partidaDe = (cod) => { const d = digitos(cod); return B.partidas.find((a) => digitos(a.codigo) === d) || B.partidas.find((a) => digitos(a.codigo).length >= 8 && d.startsWith(digitos(a.codigo))); };
      const bl = (x.documentos || []).find((a) => [705, 714, 740, 741].includes(a.codigo));
      const facturas = ((x.facturas || []).length ? x.facturas.map((a) => a.numero) : (x.documentos || []).filter((a) => a.codigo === 380).map((a) => a.numero)).filter((a, i, l) => l.indexOf(a) === i);
      const enc = { duca: x.numero || null, fecha: x.fecha_aceptacion || null, cliente_nombre: (x.importador?.nombre || '').toUpperCase() || null, pais_destino: (x.pais_destino || x.importador?.pais || '').toUpperCase() || null,
        incoterm: B.incoterms.some((a) => a.codigo === v.incoterm) ? v.incoterm : null, moneda_id: usd?.id || null, tipo_cambio: v.tasa || null, factura: facturas.join(', ') || null,
        documento_transporte: bl?.numero || null, flete: v.transporte ?? null, seguro: v.seguro ?? null,
        aduana_id: B.aduanas.find((a) => [x.aduana_salida, x.aduana_registro].includes(a.codigo))?.id || null };
      Object.keys(enc).forEach((k) => { if (enc[k] == null || enc[k] === '') delete enc[k]; });
      return { v, enc, partidaDe, bl };
    }
    async function guardarLineasDuca(id, x, borrar) {
      const { partidaDe } = deDuca(x);
      if (borrar) { const r = await sb.from('com_exportacion_lineas').delete().eq('exportacion_id', id); if (r.error) throw r.error; }
      if (!(x.lineas || []).length) return;
      const r = await sb.from('com_exportacion_lineas').insert(x.lineas.map((l, i) => { const pr = productoAuto(l.descripcion);
        return { exportacion_id: id, linea: i + 1, producto_id: pr?.id || null, descripcion: (l.descripcion || `LÍNEA ${l.linea}`).toUpperCase(), partida_id: partidaDe(l.partida)?.id || null, cantidad: l.cantidad > 0 ? l.cantidad : 1, peso: l.peso_neto || 0, valor: l.valor || 0 }; }));
      if (r.error) throw r.error;
    }
    async function aplicarDuca(x) {
      if (!editable()) return window.FIN.aviso('La exportación ya está costeada o despachada: reviértela para aplicar la DUCA');
      const { v, enc, bl } = deDuca(x);
      const msg = [`¿Aplicar la DUCA ${x.numero} a la exportación ${actual.numero}?`, '',
        `Encabezado: ${x.tipo || 'DUCA'} ${x.numero}, fecha ${dia(x.fecha_aceptacion)}, cliente ${x.importador?.nombre || '—'}, destino ${enc.pais_destino || '—'}, Incoterm ${v.incoterm || '—'}, tasa ${v.tasa || '—'}${bl ? `, BL ${bl.numero}` : ''}.`,
        `Productos: ${x.lineas.length} línea(s) por $ ${m(v.transaccion)}${lineas.length ? `; reemplazan las ${lineas.length} línea(s) que tiene ahora` : ''}.`].join('\n');
      if (!confirm(msg)) return;
      try {
        const r = await sb.from('com_exportaciones').update(enc).eq('id', actual.id); if (r.error) throw r.error;
        await guardarLineasDuca(actual.id, x, lineas.length > 0);
        await cargar(); await totalizar();
        window.FIN.aviso(`DUCA aplicada: ${x.lineas.length} producto(s) en la exportación`); return cargar();
      } catch (e) { window.FIN.aviso(window.UI.traducirError(e)); cargar(); }
    }

    // ---------- Carga ----------
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-file-export'); return; }
      try { B = await baseComercio(ctx); } catch (e) { return faltaScript(ctx, e); }
      let qy = sb.from('com_exportaciones').select('*').eq('localidad_id', ctx.sel.loc).gte('fecha', `${f.anio}-01-01`).lte('fecha', `${f.anio}-12-31`).order('numero', { ascending: false });
      if (f.estado !== 'TODAS') qy = qy.eq('estado', f.estado);
      lista0 = (await qy).data || [];
      actual = lista0.find((x) => x.id === id) || (nueva ? null : lista0[0]) || null;
      if (despacho && actual?.id !== despacho.id) despacho = null;
      if (reversa && actual?.id !== reversa.id) reversa = null;
      if (actual) {
        const [l, g, c] = await Promise.all([sb.from('com_exportacion_lineas').select('*').eq('exportacion_id', actual.id).order('linea'), sb.from('com_exportacion_gastos').select('*').eq('exportacion_id', actual.id).order('id'),
          sb.from('com_exportacion_cobros').select('*').eq('exportacion_id', actual.id).order('fecha').order('id')]);
        lineas = l.data || []; gastos = g.data || []; cobros = c.error ? null : c.data || []; falta527 = !!c.error;
        const pids = [...new Set(lineas.map((x) => x.producto_id).filter(Boolean))];
        const [pc, ex] = pids.length ? await Promise.all([sb.from('productos').select('id, precio_costo').in('id', pids), sb.from('existencias').select('producto_id, bodega_id, existencia').eq('localidad_id', ctx.sel.loc).in('producto_id', pids)]) : [{ data: [] }, { data: [] }];
        costos = new Map((pc.data || []).map((p) => [p.id, num(p.precio_costo)]));
        exis = new Map(); (ex.data || []).forEach((x) => { const k = `${x.producto_id}|${x.bodega_id}`; exis.set(k, (exis.get(k) || 0) + num(x.existencia)); });
      } else { lineas = []; gastos = []; cobros = []; }
      await AX.cargar(); await D.cargar();
      ctx.filtros(`<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}" min="2000" max="2999"></label><label class="campo"><span>Estado</span><select name="estado">${['TODAS', 'REGISTRADA', 'DESPACHADA', 'ANULADA'].map((x) => `<option ${f.estado === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <label class="campo"><span>Exportación</span><select name="exp">${lista0.map((x) => `<option value="${x.id}" ${actual?.id === x.id ? 'selected' : ''}>No. ${x.numero} · ${esc(x.duca || 'sin DUCA')} · ${esc(x.cliente_nombre)} · ${esc(x.pais_destino)} · ${x.estado}</option>`).join('') || '<option value="">Sin exportaciones</option>'}</select></label>`,
        `${ctx.admin ? '<button type="button" class="boton primario-sm" data-accion="nueva"><i class="ti ti-plus" aria-hidden="true"></i> Nueva exportación</button>' : ''}${botonesExp}`);
      pintar();
    }
    async function totalizar() {
      if (!actual) return;
      const fob = sum(lineas.map((l) => l.valor)), tot = fob + num(actual.flete) + num(actual.seguro);
      await sb.from('com_exportaciones').update({ valor_fob: r2(fob), valor_total: r2(tot), valor_q: r2(tot * num(actual.tipo_cambio)) }).eq('id', actual.id);
    }
    async function totalGastos() { if (actual) await sb.from('com_exportaciones').update({ gastos_q: r2(sum(gastos.map((g) => g.monto_q))) }).eq('id', actual.id); }

    // ---------- Cálculo: venta, costo, gastos, flete a cargo y margen por producto ----------
    const cuDe = (l) => (num(l.costo_unitario_q) > 0 ? num(l.costo_unitario_q) : costos.get(l.producto_id) || 0);
    function calc() {
      const x = actual, tc = num(x.tipo_cambio) || 1, inc = B.incoterms.find((i) => i.codigo === x.incoterm), vendedorPaga = inc ? !inc.flete_comprador : false;
      const yaFlete = gastos.some((g) => ['FLETE INTERNACIONAL', 'SEGURO'].includes(g.tipo));
      const fleteDef = vendedorPaga && !yaFlete ? r2((num(x.flete) + num(x.seguro)) * tc) : 0, flete = costeada() ? num(x.flete_cargo_q) : fleteDef;
      const gastosQ = r2(sum(gastos.map((g) => g.monto_q))), fobM = sum(lineas.map((l) => num(l.valor))), cargoVenta = (num(x.flete) + num(x.seguro)) * tc;
      const ls = lineas.map((l) => {
        const parte = fobM ? num(l.valor) / fobM : lineas.length ? 1 / lineas.length : 0, cu = cuDe(l), costo = r2(num(l.cantidad) * cu);
        const venta = r2(num(l.valor) * tc + cargoVenta * parte), g = r2((gastosQ + flete) * parte), util = r2(venta - costo - g);
        return { l, parte, cu, estimado: !(num(l.costo_unitario_q) > 0), costo, venta, g, util, margen: venta ? util / venta : 0 };
      });
      const venta = r2(sum(ls.map((v) => v.venta))), costo = r2(sum(ls.map((v) => v.costo))), util = r2(venta - costo - gastosQ - flete);
      return { tc, inc, vendedorPaga, fleteDef, flete, gastosQ, ls, venta, costo, total: r2(costo + gastosQ + flete), util, margen: venta ? util / venta : 0, cobrado: r2(sum((cobros || []).map((c) => c.monto))), cobradoQ: r2(sum((cobros || []).map((c) => c.monto_q))) };
    }
    // ---------- Detalle de los indicadores: por producto, gastos y composición ----------
    const dLin = (C, t) => (C.ls.length ? () => { const dc = window.DETALLE.col;
      return { titulo: t, columnas: [dc('Producto'), dc('Cantidad', 'numero'), dc('Venta Q', 'monto'), dc('Costo unitario Q', 'numero'), dc('Costo Q', 'monto')], filas: C.ls.map((v) => ({ valores: [v.l.descripcion || '', num(v.l.cantidad), v.venta, r4(v.cu), v.costo] })), total: [`Total (${C.ls.length})`, '', C.venta, '', C.costo] }; } : null);
    const dGas = (C) => (gastos.length ? () => { const dc = window.DETALLE.col;
      return { titulo: 'Gastos de exportación', columnas: [dc('Fecha'), dc('Tipo'), dc('Proveedor'), dc('Documento'), dc('Monto Q', 'monto')], filas: gastos.map((g) => ({ valores: [fmt.fechaDia(g.fecha), g.tipo, g.proveedor || '', g.documento || '', r2(g.monto_q)] })), total: [`Total (${gastos.length})`, '', '', '', C.gastosQ] }; } : null);
    const dTot = (C, t) => (C.ls.length ? () => { const dc = window.DETALLE.col, ut = t === 'Utilidad', s = ut ? -1 : 1;
      return { titulo: t, columnas: [dc('Concepto'), dc('Monto Q', 'monto')], filas: [...(ut ? [{ valores: ['Venta', C.venta], det: dLin(C, 'Venta') }] : []), { valores: ['Costo del inventario', s * C.costo], det: dLin(C, 'Costo del inventario') }, { valores: ['Gastos de exportación', s * C.gastosQ], det: dGas(C) }, { valores: ['Flete y seguro a cargo', s * C.flete] }], total: [t, ut ? C.util : C.total] }; } : null);
    const pct = (v) => `${(v * 100).toFixed(1)} %`;
    const clsMargen = (v) => (v < 0 ? 'cxe-neg' : v < 0.1 ? 'cxe-bajo' : 'cxe-pos');

    // ---------- Fotografía de cada producto exportado ----------
    const fotoUrl = new Map();
    const puedeFoto = () => ctx.admin && actual && actual.estado !== 'ANULADA';
    function celdaFoto(l) {
      const ed = puedeFoto(), inp = `<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" data-foto-l="${l.id}" hidden>`;
      if (l.foto_ruta) return `<span class="cxf"><button type="button" class="cxf-img" data-foto-ver="${l.id}" title="Ver la foto en grande"><img data-foto-ruta="${esc(l.foto_ruta)}" alt="Foto de ${esc(l.descripcion)}"></button>${ed ? `<label class="cxf-mini" title="Cambiar la foto">${inp}<i class="ti ti-camera" aria-hidden="true"></i></label><button type="button" class="cxf-mini cxf-x" data-foto-q="${l.id}" title="Quitar la foto"><i class="ti ti-x" aria-hidden="true"></i></button>` : ''}</span>`;
      return ed ? `<label class="cxf cxf-vacia" title="Adjuntar la foto del producto">${inp}<i class="ti ti-camera-plus" aria-hidden="true"></i></label>` : '<span class="cxf cxf-no" title="Sin foto"><i class="ti ti-photo-off" aria-hidden="true"></i></span>';
    }
    async function mostrarFotos() {
      const imgs = [...cont.querySelectorAll('img[data-foto-ruta]')], faltan = [...new Set(imgs.map((i) => i.dataset.fotoRuta).filter((r) => !fotoUrl.has(r)))];
      if (faltan.length) { const r = await sb.storage.from(FOTO_BUCKET).createSignedUrls(faltan, 3600); (r.data || []).forEach((x) => { if (x.signedUrl) fotoUrl.set(x.path, x.signedUrl); }); }
      cont.querySelectorAll('img[data-foto-ruta]').forEach((i) => { const u = fotoUrl.get(i.dataset.fotoRuta); if (u && i.getAttribute('src') !== u) i.src = u; });
    }
    async function reducirFoto(file) {
      try {
        const bm = await Promise.race([createImageBitmap(file), new Promise((_, no) => setTimeout(() => no(new Error('tiempo')), 6000))]), k = Math.min(1, 1600 / Math.max(bm.width, bm.height));
        if (k === 1 && file.size < 1500000) return file;
        const cv = document.createElement('canvas'); cv.width = Math.round(bm.width * k); cv.height = Math.round(bm.height * k);
        cv.getContext('2d').drawImage(bm, 0, 0, cv.width, cv.height);
        const b = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
        return b && b.size < file.size ? b : file;
      } catch (e) { return file; }
    }
    const refrescarFoto = (l) => { cont.querySelectorAll(`[data-foto-cel="${l.id}"]`).forEach((td) => { td.innerHTML = celdaFoto(l); }); mostrarFotos(); };
    async function subirFoto(id, file) {
      const l = lineas.find((x) => x.id === id); if (!l || !file) return;
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return window.FIN.aviso('La foto debe ser JPG, PNG o WEBP');
      const b = await reducirFoto(file); if (b.size > 10485760) return window.FIN.aviso('La imagen pasa de 10 MB');
      const tipo = b.type || file.type, ruta = `${ctx.sel.loc}/exportacion-${actual.id}/linea-${l.id}-${Date.now()}.${tipo === 'image/png' ? 'png' : tipo === 'image/webp' ? 'webp' : 'jpg'}`;
      window.FIN.aviso(`Subiendo la foto de la línea ${l.linea}…`);
      const up = await sb.storage.from(FOTO_BUCKET).upload(ruta, b, { contentType: tipo, upsert: false }); if (up.error) return window.FIN.aviso(errTxt(up.error));
      const r = await sb.from('com_exportacion_lineas').update({ foto_ruta: ruta }).eq('id', l.id);
      if (r.error) { await sb.storage.from(FOTO_BUCKET).remove([ruta]); return window.FIN.aviso(errTxt(r.error)); }
      if (l.foto_ruta) await sb.storage.from(FOTO_BUCKET).remove([l.foto_ruta]);
      l.foto_ruta = ruta; window.FIN.aviso(`Foto de la línea ${l.linea} adjuntada`); refrescarFoto(l);
    }
    async function quitarFoto(id) {
      const l = lineas.find((x) => x.id === id); if (!l?.foto_ruta || !confirm(`¿Quitar la foto de la línea ${l.linea}?`)) return;
      const r = await sb.from('com_exportacion_lineas').update({ foto_ruta: null }).eq('id', l.id); if (r.error) return window.FIN.aviso(errTxt(r.error));
      await sb.storage.from(FOTO_BUCKET).remove([l.foto_ruta]); l.foto_ruta = null; refrescarFoto(l);
    }
    function verFoto(id) {
      const l = lineas.find((x) => x.id === id), u = l && fotoUrl.get(l.foto_ruta); if (!u) return;
      const v = document.createElement('div'); v.className = 'modal-velo cxf-velo';
      v.innerHTML = `<figure class="cxf-grande"><img src="${u}" alt="Foto de ${esc(l.descripcion)}"><figcaption>Línea ${l.linea} · ${esc(l.descripcion)}</figcaption><button type="button" class="icono-boton" aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></figure>`;
      v.addEventListener('click', (e) => { if (e.target === v || e.target.closest('button')) v.remove(); });
      document.body.appendChild(v);
    }

    // ---------- Asociación automática del producto por la descripción ----------
    const normTxt = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
    const VACIAS = new Set(['DE', 'DEL', 'LA', 'EL', 'LOS', 'LAS', 'CON', 'PARA', 'POR', 'Y', 'EN', 'A', 'AL', 'SIN', 'UN', 'UNA']);
    const palabras = (t) => normTxt(t).split(' ').filter((w) => w && !VACIAS.has(w));
    function productoAuto(desc) {
      const d = normTxt(desc); if (!d || !B) return null;
      const dw = new Set(palabras(desc));
      const cand = B.productos.map((p) => {
        const n = normTxt(p.nombre), c = normTxt(p.codigo_producto);
        if (n && n === d) return { p, s: 3 };
        if (c && c.length >= 4 && ` ${d} `.includes(` ${c} `)) return { p, s: 2.5 };
        const pw = palabras(p.nombre); if (pw.length < 2) return { p, s: 0 };
        const hit = pw.filter((w) => dw.has(w)).length, fr = hit / pw.length;
        return { p, s: fr >= 0.75 ? fr + Math.min(hit, 12) / 100 : 0 };
      }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
      if (!cand.length || (cand[1] && cand[1].s === cand[0].s)) return null;
      return cand[0].p;
    }
    const prodDeTexto = (t) => (t ? B.productos.find((x) => etqProd(x) === t || x.codigo_producto === t || String(x.codigo) === t) || null : null);

    // ---------- Etiquetas de código de barras ----------
    function imprimirEtiquetas(items) {
      const xs = items.filter((x) => x.p);
      if (!xs.length) return window.FIN.aviso('Vincula primero los productos de las líneas');
      window.ETIQUETAS.abrir({ loc: ctx.sel.loc, titulo: `Exportación No. ${actual.numero} · ${actual.cliente_nombre}`, documento: `Exportación ${actual.numero}`, articulos: xs.map((x) => ({ producto_id: x.p.id, cantidad: x.n })), alGenerar: (id, c) => { const p = B.productos.find((y) => y.id === id); if (p) p.codigo_barras = c; } });
    }
    const unidades = (l) => Math.max(1, Math.round(num(l?.cantidad) || 1));
    function etiquetasLinea(l, p) { return p ? imprimirEtiquetas([{ p, n: unidades(l) }]) : window.FIN.aviso('Vincula el producto del inventario'); }
    const etiquetasTodas = imprimirEtiquetas;

    // ---------- Encabezado ----------
    const opt = (lst, sel, val, txt, vacio = true) => `${vacio ? '<option value="">—</option>' : ''}${lst.map((x) => `<option value="${x[val]}" ${String(sel ?? '') === String(x[val]) ? 'selected' : ''}>${esc(txt(x))}</option>`).join('')}`;
    function encabezado(x) {
      const v = x || { fecha: fmt.hoy(), incoterm: 'FOB', tipo_cambio: 7.7, moneda_id: ctx.monedas.find((y) => y.iso === 'USD')?.id };
      const ed = ctx.admin && (!x || (x.estado === 'REGISTRADA' && !x.costeada_en)), dis = ed ? '' : 'disabled';
      const t = (k, l, c = '') => `<label class="campo ${c}"><span>${l}</span><input name="${k}" value="${esc(String(v[k] ?? ''))}" ${dis}></label>`;
      const n = (k, l, st = '0.01') => `<label class="campo"><span>${l}</span><input type="number" step="${st}" min="0" name="${k}" value="${v[k] ?? ''}" ${dis}></label>`;
      return `<form class="com-exp" novalidate><div class="sat-g">${t('duca', 'DUCA de exportación')}<label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${v.fecha || ''}" ${dis}></label>${t('cliente_nombre', 'Cliente del exterior *', 'sat-ancho')}${t('pais_destino', 'País de destino *')}
        <label class="campo"><span>Incoterm</span><select name="incoterm" ${dis}>${opt(B.incoterms, v.incoterm, 'codigo', (i) => `${i.codigo} · ${i.nombre}`)}</select></label><label class="campo"><span>Moneda</span><select name="moneda_id" ${dis}>${opt(ctx.monedas, v.moneda_id, 'id', (y) => `${y.iso} · ${y.nombre}`, false)}</select></label>${n('tipo_cambio', 'Tipo de cambio', '0.000001')}${t('factura', 'Factura de exportación')}
        <label class="campo"><span>Aduana de salida</span><select name="aduana_id" ${dis}>${opt(B.aduanas, v.aduana_id, 'id', (a) => `${a.codigo} · ${a.nombre}`)}</select></label><label class="campo"><span>Agente aduanal</span><select name="agente_id" ${dis}>${opt(B.agentes, v.agente_id, 'id', (a) => a.nombre)}</select></label><label class="campo"><span>Transportista</span><select name="transportista_id" ${dis}>${opt(B.transportistas, v.transportista_id, 'id', (a) => a.nombre)}</select></label>${t('documento_transporte', 'BL / guía aérea / carta de porte')}
        ${n('flete', 'Flete internacional (moneda)')}${n('seguro', 'Seguro (moneda)')}<label class="campo"><span>Bodega de salida</span><select name="bodega_id" ${dis}>${opt(B.bodegas, v.bodega_id, 'id', (b) => `${b.codigo} · ${b.nombre}`)}</select></label>${t('observaciones', 'Observaciones', 'sat-ancho')}</div>
        <p class="modal-error tk-error" role="alert"></p>${ed ? `<div class="pr-nueva-acc">${x ? '' : '<button type="button" class="boton secundario-sm" data-accion="cancelar">Cancelar</button>'}<button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> ${x ? 'Guardar encabezado' : 'Crear exportación'}</button></div>` : x ? '<p class="pr-guia"><i class="ti ti-lock" aria-hidden="true"></i> Encabezado de solo consulta: la exportación ya está costeada o despachada (Reversar para corregirla).</p>' : ''}</form>`;
    }
    const leerEnc = (el) => ({ duca: el.duca.value.trim() || null, fecha: el.fecha.value, cliente_nombre: el.cliente_nombre.value.trim().toUpperCase(), pais_destino: el.pais_destino.value.trim().toUpperCase(), incoterm: el.incoterm.value || null, moneda_id: Number(el.moneda_id.value) || null, tipo_cambio: num(el.tipo_cambio.value) || 1, factura: el.factura.value.trim() || null,
      aduana_id: Number(el.aduana_id.value) || null, agente_id: Number(el.agente_id.value) || null, transportista_id: Number(el.transportista_id.value) || null, documento_transporte: el.documento_transporte.value.trim() || null, flete: num(el.flete.value), seguro: num(el.seguro.value), bodega_id: Number(el.bodega_id.value) || null, observaciones: el.observaciones.value.trim() || null });

    // ---------- Productos: costo, venta, gastos y margen ----------
    function vistaProductos(C) {
      const ed = editable(), bod = actual.bodega_id || B.bodegas[0]?.id;
      const form = ed ? `<form class="pf-modform com-elin" novalidate><label class="campo sat-ancho"><span>Producto del inventario</span><input name="producto" list="cxe-prods" placeholder="Nombre o código" autocomplete="off"></label><label class="campo"><span>Descripción</span><input name="descripcion"></label><label class="campo"><span>Partida</span><select name="partida">${opt(B.partidas, '', 'id', (p) => p.codigo)}</select></label><label class="campo"><span>Cantidad</span><input type="number" name="cantidad" step="any" min="0"></label><label class="campo"><span>Peso kg</span><input type="number" name="peso" step="any" min="0" value="0"></label><label class="campo"><span>Valor (${esc(mon())})</span><input type="number" name="valor" step="0.01" min="0"></label><button type="submit" class="boton primario-sm"><i class="ti ti-plus" aria-hidden="true"></i> Agregar producto</button><p class="modal-error tk-error" role="alert"></p></form><datalist id="cxe-prods">${B.productos.map((p) => `<option value="${esc(etqProd(p))}"></option>`).join('')}</datalist>` : '';
      const filas = C.ls.map((v) => { const l = v.l, pr = B.productos.find((y) => y.id === l.producto_id), pa = B.partidas.find((y) => y.id === l.partida_id), ex = pr ? exis.get(`${pr.id}|${bod}`) || 0 : null;
        const sub = [pr ? (pr.codigo_producto || `Artículo ${pr.codigo}`) : 'sin producto del inventario', pa?.codigo].filter(Boolean).join(' · ');
        return `<tr data-l="${l.id}"><td class="cxc-n">${l.linea}</td><td class="cxf-cel" data-foto-cel="${l.id}">${celdaFoto(l)}</td><td class="cxc-p"><div title="${esc(l.descripcion)}">${esc(l.descripcion)}</div><small class="${pr ? '' : 'pc-rojo'}">${esc(sub)}</small></td>
          <td class="num">${cant(l.cantidad)}</td><td class="num ${ex != null && ex < num(l.cantidad) && !despachada() ? 'cxe-neg' : ''}" title="Existencia en ${esc(B.bodegas.find((b) => b.id === bod)?.nombre || 'la bodega')}">${ex == null ? '—' : cant(ex)}</td><td class="num">${m(l.valor)}</td><td class="num">${m(v.venta)}</td>
          <td class="num cxe-cu">${ed ? `<input type="number" step="0.0001" min="0" data-cu="${l.id}" value="${r4(v.cu)}" class="${v.estimado ? 'cxe-est' : ''}" title="${v.estimado ? 'Costo del producto en el inventario: corrígelo si hace falta' : 'Costo corregido'}" aria-label="Costo unitario de la línea ${l.linea}">` : `${m(v.cu)}${v.estimado ? '<small>inventario</small>' : ''}`}</td>
          <td class="num cxc-f">${m(v.costo)}</td><td class="num">${m(v.g)}</td><td class="num cxc-f">${m(v.util)}</td><td class="num ${clsMargen(v.margen)}">${pct(v.margen)}</td>
          <td class="cin-etq"><button type="button" class="icono-boton" data-etq="${l.id}" ${pr?.codigo_barras ? '' : 'disabled'} title="${pr?.codigo_barras ? `Imprimir etiquetas · ${esc(pr.codigo_barras)}` : 'Sin código de barras'}" aria-label="Etiquetas de la línea ${l.linea}"><i class="ti ti-barcode" aria-hidden="true"></i></button>${ed ? `<button type="button" class="icono-boton rp-peligro" data-quitar-l="${l.id}" title="Quitar el producto" aria-label="Quitar la línea ${l.linea}"><i class="ti ti-trash" aria-hidden="true"></i></button>` : ''}</td></tr>`; }).join('');
      return `${form}<div class="du-tabla cxc-tabla cxe-tabla"><table><colgroup><col class="cxc-c-n"><col class="cxf-c"><col><col span="10" class="cxc-c-m"><col class="cxe-c-acc"></colgroup>
        <thead><tr><th>#</th><th class="cxf-th" title="Fotografía del producto">Foto</th><th>Producto</th><th class="num">Cantidad</th><th class="num" title="Existencia en la bodega de salida">Existencia</th><th class="num">Valor ${esc(mon())}</th><th class="num" title="Valor × tipo de cambio, con el flete y el seguro facturados repartidos por valor">Venta Q</th><th class="num">Costo unit. Q</th><th class="num">Costo Q</th><th class="num" title="Gastos de exportación y flete a cargo, repartidos por valor">Gastos Q</th><th class="num">Utilidad Q</th><th class="num">Margen</th><th class="cin-etq">Etiq.</th></tr></thead>
        <tbody>${filas || '<tr><td colspan="13" class="tk-vacio">Sin productos: agrégalos arriba o aplica la DUCA.</td></tr>'}</tbody>
        ${lineas.length ? `<tfoot><tr><td colspan="3">Total · ${lineas.length} producto(s)</td><td class="num">${cant(sum(lineas.map((l) => l.cantidad)))}</td><td></td><td class="num">${m(sum(lineas.map((l) => l.valor)))}</td><td class="num">${m(C.venta)}</td><td></td><td class="num">${m(C.costo)}</td><td class="num">${m(C.gastosQ + C.flete)}</td><td class="num">${m(C.util)}</td><td class="num ${clsMargen(C.margen)}">${pct(C.margen)}</td><td class="cin-etq"><button type="button" class="icono-boton" data-accion="etq-todas" title="Etiquetas de todos los productos (una por unidad)" aria-label="Etiquetas de todos los productos"><i class="ti ti-barcode" aria-hidden="true"></i></button></td></tr></tfoot>` : ''}</table></div>`;
    }
    function vistaCosteo(C) {
      const partes = [['Costo del inventario', C.costo, 'fob'], ['Gastos de exportación', C.gastosQ, 'gas'], ['Flete y seguro a cargo', C.flete, 'fle'], ['Utilidad', Math.max(C.util, 0), 'seg']];
      const tot = Math.max(C.venta, C.total), p = (v) => (tot ? ((num(v) / tot) * 100).toFixed(1) : '0.0');
      const porTipo = TIPOS_GASTO.map((t) => [t, r2(sum(gastos.filter((g) => g.tipo === t).map((g) => g.monto_q)))]).filter((x) => x[1]);
      return `<div class="cxc-comp"><b class="cxc-tit">Composición de la venta</b>
        <div class="cxc-barra" role="img" aria-label="Composición de la venta">${partes.filter((x) => num(x[1]) > 0).map(([t, v, k]) => `<i class="cxc-${k}" style="flex:${num(v)}" title="${t}: ${q(v)} · ${p(v)} %"></i>`).join('')}</div>
        <div class="cxc-ley">${partes.map(([t, v, k]) => `<span><i class="cxc-${k}"></i>${t} <b>${p(v)} %</b></span>`).join('')}</div>
        <span class="cxc-meta">Incoterm ${esc(actual.incoterm || '—')}${C.inc ? ` · ${C.vendedorPaga ? 'el flete lo paga el exportador' : 'el flete lo paga el comprador'}` : ''} · ${esc(mon())} × ${actual.tipo_cambio}</span></div>
        <div class="cxe-res"><dl>
          <div><dt>Venta (valor total × tipo de cambio)</dt><dd>${q(C.venta)}</dd></div>
          <div><dt>(−) Costo del inventario${C.ls.some((v) => v.estimado) ? ' <small>incluye costos del inventario sin corregir</small>' : ''}</dt><dd>${q(C.costo)}</dd></div>
          ${porTipo.map(([t, v]) => `<div class="cxe-sub"><dt>(−) ${esc(t.toLowerCase())}</dt><dd>${q(v)}</dd></div>`).join('') || '<div class="cxe-sub"><dt>(−) Gastos de exportación</dt><dd>Q 0.00</dd></div>'}
          <div><dt>(−) Flete y seguro a cargo del exportador${costeada() ? '' : C.fleteDef ? ' <small>según el Incoterm</small>' : ''}</dt><dd>${q(C.flete)}</dd></div>
          <div class="cxe-fin ${clsMargen(C.margen)}"><dt>Utilidad bruta · margen ${pct(C.margen)}</dt><dd>${q(C.util)}</dd></div>
        </dl>${costeada() ? `<p class="pr-guia"><i class="ti ti-circle-check" aria-hidden="true"></i> Costeada por ${esc(actual.costeada_por || '—')} · ${dia(actual.costeada_en)}</p>` : '<p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Corrige los costos unitarios en la pestaña Productos y pulsa «Costear» para fijarlos.</p>'}</div>`;
    }

    // ---------- Gastos de exportación con factura ----------
    const editableG = () => ctx.admin && actual && actual.estado !== 'ANULADA';
    function filaFactura(x, origen, archivos = {}) {
      const usd = x.moneda && !['GTQ', 'Q'].includes(String(x.moneda).toUpperCase()), k = usd ? num(actual.tipo_cambio) || 1 : 1, iva = r2(num(x.iva) * k);
      return { sel: true, origen, x, xml: archivos.xml || null, pdf: archivos.pdf || null, tipo: proponer(x), monto: r2(num(x.gran_total) * k - iva), iva, proveedor: (x.nombre_emisor || '').toUpperCase(), nit: x.nit_emisor || '', documento: [x.serie, x.numero].filter(Boolean).join('-'), estado: 'NUEVA' };
    }
    async function leerFacturas(files) {
      if (!editableG()) return window.FIN.aviso('La exportación está anulada');
      const lista = [...files], xmls = lista.filter((x) => /\.(xml|zip)$/i.test(x.name)), pdfs = lista.filter((x) => /\.(pdf|jpe?g|png|webp)$/i.test(x.name));
      if (!xmls.length && !pdfs.length) return window.FIN.aviso('Solo se aceptan XML FEL, ZIP, PDF o fotos (JPG, PNG)');
      G.ocupado = 'Leyendo las facturas…'; pintarGastos();
      try {
        const leidos = xmls.length && window.CARGA_XML_FEL ? await window.CARGA_XML_FEL.leerArchivos(xmls) : [];
        const usados = new Set();
        leidos.forEach((x) => {
          if (x.error || x.anulacion) { G.rev.push({ sel: false, estado: 'ERROR', x, motivo: x.anulacion ? 'Es una anulación, no una factura.' : x.error }); return; }
          const xml = xmls.find((y) => y.name === x.archivo) || null, pdf = pdfs.find((y) => !usados.has(y) && (base(y.name) === base(x.archivo) || (x.numero && base(y.name).includes(String(x.numero).toLowerCase())))) || null;
          if (pdf) usados.add(pdf); G.rev.push(filaFactura(x, 'XML', { xml, pdf }));
        });
        for (const [k, fl] of pdfs.filter((y) => !usados.has(y)).entries()) {
          G.ocupado = `Interpretando ${k + 1}: ${fl.name}`; pintarGastos();
          let x = null; try { x = window.LECTOR_FACTURA ? await window.LECTOR_FACTURA.leer(fl, (t) => { G.ocupado = t; pintarGastos(); }, {}) : null; } catch (e) { x = null; }
          const r = x?.gran_total ? filaFactura({ ...x, archivo: fl.name }, 'PDF', { pdf: fl }) : { sel: true, origen: 'PDF', x: { archivo: fl.name, items: [] }, pdf: fl, tipo: 'OTROS', monto: 0, iva: 0, proveedor: '', nit: x?.nit_emisor || '', documento: base(fl.name).toUpperCase(), estado: 'NUEVA', motivo: 'No se encontraron los montos: escríbelos.' };
          G.rev.push(r);
        }
        const auts = [...new Set(G.rev.map((r) => r.x?.numero_autorizacion).filter(Boolean).map((a) => a.toUpperCase()))];
        if (auts.length) {
          const [a, b] = await Promise.all([sb.from('com_exportacion_gastos').select('exportacion_id, autorizacion').in('autorizacion', [...auts, ...auts.map((y) => y.toLowerCase())]), sb.from('com_gastos').select('poliza_id, autorizacion').in('autorizacion', [...auts, ...auts.map((y) => y.toLowerCase())])]);
          G.rev.forEach((r) => { const au = r.x?.numero_autorizacion?.toUpperCase(); if (!au) return; const e1 = (a.data || []).find((y) => String(y.autorizacion).toUpperCase() === au), e2 = (b.data || []).find((y) => String(y.autorizacion).toUpperCase() === au);
            if (e1 || e2) { r.estado = 'YA'; r.sel = false; r.motivo = e1 ? (e1.exportacion_id === actual.id ? 'Ya está en esta exportación.' : 'Ya está registrada en otra exportación.') : 'Ya está registrada como gasto de una póliza de importación.'; } });
        }
      } catch (e) { window.FIN.aviso(window.UI.traducirError(e)); }
      G.ocupado = ''; pintarGastos();
    }
    async function subirArchivo(file, i, ext) {
      const ruta = `${ctx.sel.loc}/exportacion-${actual.id}/gasto-${Date.now()}-${i}.${ext}`;
      const up = await sb.storage.from(BUCKET).upload(ruta, file, { contentType: ext === 'xml' ? 'text/xml' : file.type || 'application/pdf', upsert: false });
      if (up.error) throw up.error; return ruta;
    }
    async function registrarFacturas() {
      const sel = G.rev.filter((r) => r.sel && r.estado !== 'ERROR' && r.estado !== 'YA');
      if (!sel.length) return window.FIN.aviso('Marca al menos una factura');
      const malo = sel.find((r) => !(num(r.monto) > 0)); if (malo) return window.FIN.aviso(`Escribe el monto de ${malo.x?.archivo || 'la factura'}`);
      G.ocupado = 'Registrando los gastos…'; pintarGastos();
      const subidos = [];
      try {
        const filas = [];
        for (const [i, r] of sel.entries()) {
          const xml = r.xml ? await subirArchivo(r.xml, `${i}x`, 'xml') : null; if (xml) subidos.push(xml);
          const pdfExt = r.pdf ? (/\.png$/i.test(r.pdf.name) ? 'png' : /\.jpe?g$/i.test(r.pdf.name) ? 'jpg' : /\.webp$/i.test(r.pdf.name) ? 'webp' : 'pdf') : null;
          const pdf = r.pdf ? await subirArchivo(r.pdf, `${i}p`, pdfExt) : null; if (pdf) subidos.push(pdf);
          const prov = B.proveedores.find((p) => nitNormal(p.nit || '') && nitNormal(p.nit) === nitNormal(r.nit)) || B.proveedores.find((p) => p.nombre_comercial === r.proveedor);
          filas.push({ exportacion_id: actual.id, tipo: r.tipo, proveedor: (prov?.nombre_comercial || r.proveedor || '').toUpperCase() || null, proveedor_id: prov?.id || null, documento: r.documento || null, fecha: String(r.x?.fecha_emision || fmt.hoy()).slice(0, 10),
            monto_q: r2(r.monto), iva_q: r2(r.iva), nit: nitNormal(r.nit) || null, autorizacion: r.x?.numero_autorizacion || null, serie: r.x?.serie || null, numero_factura: r.x?.numero || null, moneda: r.x?.moneda || 'GTQ',
            total_factura: r.x?.gran_total ?? null, origen: r.origen, extras: { productos: r.x?.items || [], certificador: r.x?.nombre_certificador || null }, xml_ruta: xml, xml_nombre: r.xml?.name || null, pdf_ruta: pdf, pdf_nombre: r.pdf?.name || null, registrado_por: yo() });
        }
        const ins = await sb.from('com_exportacion_gastos').insert(filas); if (ins.error) throw ins.error;
        G.rev = []; G.ocupado = ''; window.FIN.aviso(`${filas.length} gasto(s) registrados en la exportación`);
        gastos = (await sb.from('com_exportacion_gastos').select('*').eq('exportacion_id', actual.id).order('id')).data || []; await totalGastos();
        D.estado.tab = 'gastos'; return cargar();
      } catch (e) { if (subidos.length) await sb.storage.from(BUCKET).remove(subidos); G.ocupado = ''; pintarGastos(); window.FIN.aviso(errTxt(e)); }
    }
    function vistaGastos(C) {
      const ed = editableG();
      const zona = ed ? `<label class="cxe-soltar"><input type="file" multiple accept=".xml,.zip,.pdf,image/jpeg,image/png,image/webp" data-gas-archivos hidden><i class="ti ti-file-invoice" aria-hidden="true"></i><span><b>Arrastra aquí las facturas de los gastos</b><small>XML FEL (o un .zip) con su PDF, o el PDF / la foto de la factura · se leen y se revisan antes de registrar</small></span></label>
        <button type="button" class="boton secundario-sm" data-accion="gas-manual"><i class="ti ti-pencil-plus" aria-hidden="true"></i> Gasto manual</button>` : '';
      const ocup = G.ocupado ? `<p class="du-nota du-ocupado"><i class="ti ti-loader-2 du-gira" aria-hidden="true"></i> ${esc(G.ocupado)}</p>` : '';
      const rev = G.rev.length ? `<div class="cxe-rev"><div class="cxe-rev-t"><b><i class="ti ti-checklist" aria-hidden="true"></i> Revisión de ${G.rev.length} factura(s)</b><span><button type="button" class="boton secundario-sm" data-accion="gas-limpiar">Descartar</button><button type="button" class="boton primario-sm" data-accion="gas-registrar"><i class="ti ti-device-floppy" aria-hidden="true"></i> Registrar ${G.rev.filter((r) => r.sel && !['ERROR', 'YA'].includes(r.estado)).length} gasto(s)</button></span></div>
        <div class="du-tabla"><table><thead><tr><th></th><th>Archivo</th><th>Proveedor · NIT</th><th>Documento</th><th>Tipo de gasto</th><th class="num">Monto Q sin IVA</th><th class="num">IVA Q</th><th>Estado</th></tr></thead><tbody>${G.rev.map((r, i) => { const ok = !['ERROR', 'YA'].includes(r.estado);
          return `<tr data-rev="${i}" class="${ok ? '' : 'cxe-rev-no'}"><td><input type="checkbox" data-rv="sel" ${r.sel ? 'checked' : ''} ${ok ? '' : 'disabled'} aria-label="Registrar"></td><td class="du-desc" title="${esc(r.x?.archivo || '')}">${esc(r.x?.archivo || '')}${r.xml && r.pdf ? ' <small>+ PDF</small>' : ''}</td>
          <td>${ok ? `<input data-rv="proveedor" value="${esc(r.proveedor || '')}" list="cxe-provs" aria-label="Proveedor"><small><input data-rv="nit" value="${esc(r.nit || '')}" placeholder="NIT" aria-label="NIT"></small>` : esc(r.x?.nombre_emisor || '')}</td><td>${ok ? `<input data-rv="documento" value="${esc(r.documento || '')}" aria-label="Documento">` : esc(r.documento || '')}</td>
          <td>${ok ? `<select data-rv="tipo" aria-label="Tipo de gasto">${TIPOS_GASTO.map((t) => `<option ${r.tipo === t ? 'selected' : ''}>${t}</option>`).join('')}</select>` : ''}</td><td class="num">${ok ? `<input type="number" step="0.01" min="0" data-rv="monto" value="${r2(r.monto)}" aria-label="Monto">` : ''}</td><td class="num">${ok ? `<input type="number" step="0.01" min="0" data-rv="iva" value="${r2(r.iva)}" aria-label="IVA">` : ''}</td>
          <td class="${ok ? (r.motivo ? 'pc-rojo' : 'du-ok') : 'pc-rojo'}">${esc(r.motivo || (r.origen === 'XML' ? 'Leída del XML' : 'Leída del PDF'))}</td></tr>`; }).join('')}</tbody></table></div><datalist id="cxe-provs">${B.proveedores.map((p) => `<option value="${esc(p.nombre_comercial)}"></option>`).join('')}</datalist></div>` : '';
      const manual = ed && G.manual ? `<form class="pf-modform cxe-gman" novalidate><label class="campo"><span>Tipo</span><select name="tipo">${TIPOS_GASTO.map((t) => `<option>${t}</option>`).join('')}</select></label><label class="campo sat-ancho"><span>Proveedor</span><input name="proveedor" list="cxe-provs2" autocomplete="off"></label><label class="campo"><span>NIT</span><input name="nit"></label><label class="campo"><span>Documento</span><input name="documento"></label><label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${fmt.hoy()}"></label><label class="campo"><span>Monto Q sin IVA</span><input type="number" name="monto" step="0.01" min="0"></label><label class="campo"><span>IVA Q</span><input type="number" name="iva" step="0.01" min="0" value="0"></label><button type="submit" class="boton primario-sm"><i class="ti ti-plus" aria-hidden="true"></i> Agregar</button><datalist id="cxe-provs2">${B.proveedores.map((p) => `<option value="${esc(p.nombre_comercial)}"></option>`).join('')}</datalist></form>` : '';
      const lista = `<div class="du-tabla cxe-gtabla"><table><thead><tr><th>Fecha</th><th>Tipo</th><th>Proveedor</th><th>Documento</th><th class="num">Monto Q</th><th class="num">IVA Q</th><th>Archivos</th><th></th></tr></thead><tbody>${gastos.map((g) => `<tr data-g="${g.id}"><td>${dia(g.fecha)}</td><td>${esc(g.tipo)}</td><td>${esc(g.proveedor || '—')}${g.nit ? `<small>NIT ${esc(g.nit)}</small>` : ''}</td><td>${esc(g.documento || '—')}${g.autorizacion ? `<small title="${esc(g.autorizacion)}">FEL ${esc(String(g.autorizacion).slice(0, 8))}…</small>` : ''}</td><td class="num">${m(g.monto_q)}</td><td class="num">${m(g.iva_q)}</td>
        <td class="cxe-arch">${g.xml_ruta ? `<button type="button" class="boton secundario-sm" data-ver-arch="${esc(g.xml_ruta)}"><i class="ti ti-file-code" aria-hidden="true"></i> XML</button>` : ''}${g.pdf_ruta ? `<button type="button" class="boton secundario-sm" data-ver-arch="${esc(g.pdf_ruta)}"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button>` : ''}${!g.xml_ruta && !g.pdf_ruta ? '<span class="du-nota">—</span>' : ''}</td>
        <td>${ed ? `<button type="button" class="icono-boton rp-peligro" data-quitar-g="${g.id}" title="Quitar el gasto" aria-label="Quitar el gasto"><i class="ti ti-trash" aria-hidden="true"></i></button>` : ''}</td></tr>`).join('') || '<tr><td colspan="8" class="tk-vacio">Sin gastos de exportación.</td></tr>'}</tbody>
        ${gastos.length ? `<tfoot><tr><td colspan="4">Total · ${gastos.length} gasto(s)${C.flete ? ` · más flete y seguro a cargo ${q(C.flete)}` : ''}</td><td class="num">${m(C.gastosQ)}</td><td class="num">${m(sum(gastos.map((g) => g.iva_q)))}</td><td colspan="2"></td></tr></tfoot>` : ''}</table></div>`;
      return `<div class="cxe-gas">${zona ? `<div class="cxe-gas-top">${zona}</div>` : ''}${ocup}${rev}${manual}${lista}</div>`;
    }
    function pintarGastos() { const p = cont.querySelector('.du-p-gastos'); if (p && actual) { p.innerHTML = vistaGastos(calc()); } }

    // ---------- Cobros del cliente del exterior ----------
    function vistaCobros(C) {
      if (falta527 || cobros == null) return '<p class="pr-guia pc-rojo"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Falta ejecutar en Supabase el script 527 (exportaciones completas) para registrar los cobros.</p>';
      const ed = ctx.admin && actual.estado !== 'ANULADA', total = r2(sum(lineas.map((l) => l.valor)) + num(actual.flete) + num(actual.seguro)), saldo = r2(total - C.cobrado);
      const form = ed ? `<form class="pf-modform cxe-cob" novalidate><label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${fmt.hoy()}" max="${fmt.hoy()}"></label><label class="campo"><span>Forma de pago</span><select name="forma">${FORMAS.map((x) => `<option>${x}</option>`).join('')}</select></label><label class="campo"><span>Banco</span><input name="banco"></label><label class="campo"><span>Referencia</span><input name="referencia"></label>
        <label class="campo"><span>Monto (${esc(mon())})</span><input type="number" name="monto" step="0.01" min="0" value="${saldo > 0 ? saldo : ''}"></label><label class="campo"><span>Tipo de cambio</span><input type="number" name="tc" step="0.000001" min="0" value="${actual.tipo_cambio}"></label><label class="campo cxe-comp"><span>Comprobante</span><input type="file" name="comprobante" accept="application/pdf,image/jpeg,image/png,image/webp"></label><button type="submit" class="boton primario-sm"><i class="ti ti-cash" aria-hidden="true"></i> Registrar cobro</button></form>` : '';
      const dif = r2(C.cobradoQ - C.cobrado * C.tc);
      // Detalle: qué forma el valor, los cobros y la diferencia del tipo de cambio de cada cobro.
      const dc = window.DETALLE.col, valor = [...lineas.map((l) => [l.descripcion || '', num(l.valor)]), ['Flete', num(actual.flete)], ['Seguro', num(actual.seguro)]].filter((v) => v[1]).map(([t, v]) => ({ valores: [t, r2(v)] }));
      const dV = valor.length ? () => ({ titulo: `Valor de la exportación No. ${actual.numero}`, columnas: [dc('Concepto'), dc(`Valor ${mon()}`, 'monto')], filas: valor, total: true }) : null;
      const dCob = cobros.length ? () => ({ titulo: `Cobros de la exportación No. ${actual.numero}`, sub: `Tipo de cambio de la exportación ${C.tc}`, columnas: [dc('Fecha'), dc('Forma de pago'), dc('Referencia'), dc(`Monto ${mon()}`, 'monto'), dc('Tipo de cambio', 'numero'), dc('Monto Q', 'monto'), dc('Diferencial Q', 'monto')],
        filas: cobros.map((c) => ({ valores: [dia(c.fecha), c.forma_pago, [c.banco, c.referencia].filter(Boolean).join(' · '), r2(c.monto), num(c.tipo_cambio), r2(c.monto_q), r2(num(c.monto_q) - num(c.monto) * C.tc)] })), total: [`Total (${cobros.length})`, '', '', C.cobrado, '', C.cobradoQ, dif] }) : null;
      const dS = () => ({ titulo: `Saldo de la exportación No. ${actual.numero}`, columnas: [dc('Concepto'), dc(`Monto ${mon()}`, 'monto')], filas: [{ valores: ['Valor de la exportación', total], det: dV }, ...cobros.map((c) => ({ valores: [`Cobro ${dia(c.fecha)} · ${c.forma_pago}`, -r2(c.monto)] }))], total: ['Saldo', saldo] });
      return `<div class="ec-kpis cxe-ckpis">${kpi(`Valor total ${esc(mon())}`, m(total), '', dV)}${kpi(`Cobrado ${esc(mon())}`, m(C.cobrado), '', dCob)}${kpi(`Saldo ${esc(mon())}`, m(saldo), saldo > 0.005 ? 'cxe-saldo' : 'ec-fin', dS)}${kpi('Cobrado Q', m(C.cobradoQ), '', dCob)}${kpi('Diferencial cambiario Q', `${dif >= 0 ? '+' : ''}${m(dif)}`, '', dCob)}</div>${form}
        <div class="du-tabla"><table><thead><tr><th>Fecha</th><th>Forma de pago</th><th>Banco · referencia</th><th class="num">Monto ${esc(mon())}</th><th class="num">T. cambio</th><th class="num">Monto Q</th><th>Comprobante</th><th>Registró</th><th></th></tr></thead><tbody>
        ${cobros.map((c) => `<tr><td>${dia(c.fecha)}</td><td>${esc(c.forma_pago)}</td><td>${esc([c.banco, c.referencia].filter(Boolean).join(' · ') || '—')}</td><td class="num">${m(c.monto)}</td><td class="num">${num(c.tipo_cambio)}</td><td class="num">${m(c.monto_q)}</td><td>${c.comprobante_ruta ? `<button type="button" class="boton secundario-sm" data-ver-arch="${esc(c.comprobante_ruta)}"><i class="ti ti-eye" aria-hidden="true"></i> Ver</button>` : '—'}</td><td>${esc(c.usuario || '')}</td><td>${ed ? `<button type="button" class="icono-boton rp-peligro" data-quitar-c="${c.id}" title="Quitar el cobro" aria-label="Quitar el cobro"><i class="ti ti-trash" aria-hidden="true"></i></button>` : ''}</td></tr>`).join('') || '<tr><td colspan="9" class="tk-vacio">Sin cobros registrados.</td></tr>'}</tbody>
        ${cobros.length ? `<tfoot><tr><td colspan="3">Total · ${cobros.length} cobro(s)</td><td class="num">${m(C.cobrado)}</td><td></td><td class="num">${m(C.cobradoQ)}</td><td colspan="3"></td></tr></tfoot>` : ''}</table></div>`;
    }

    // ---------- Despacho de bodega ----------
    function vistaDespacho(C) {
      const x = actual, d = despacho, bod = Number(d.bodega) || null, P = D.pestanas(), nDoc = num(P?.tabs.find((o) => o.k === 'documentos')?.n), nAdj = num(AX.n());
      const filas = C.ls.map((v) => { const l = v.l, pv = B.productos.find((y) => y.id === l.producto_id), au = pv ? null : productoAuto(l.descripcion), pr = d.vinc.has(l.id) ? d.vinc.get(l.id) : pv || au, ex = pr && bod ? exis.get(`${pr.id}|${bod}`) || 0 : null, corto = ex != null && ex < num(l.cantidad);
        return `<tr data-desp="${l.id}"><td class="cxc-n">${l.linea}</td><td class="cxf-cel" data-foto-cel="${l.id}">${celdaFoto(l)}</td><td class="cin-pp"><span class="cin-desc" title="${esc(l.descripcion)}">${esc(l.descripcion)}</span></td><td class="cin-pi"><span class="cin-ic">${au && !d.vinc.has(l.id) ? '<i class="ti ti-wand cin-auto" title="Asociado automáticamente: revísalo" aria-label="automático"></i>' : pr ? '<i class="ti ti-link" title="Vinculado" aria-label="vinculado"></i>' : '<i class="ti ti-alert-circle cin-no" title="Sin producto: no sale de la bodega" aria-label="sin producto"></i>'}</span><input class="cin-prod ${pr ? '' : 'cxi-falta'}" list="cxe-prods-desp" value="${esc(pr ? etqProd(pr) : '')}" placeholder="Vincular producto del inventario…" aria-label="Producto de la línea ${l.linea}"></td>
          <td class="cin-etq"><button type="button" class="icono-boton" data-etq-d="${l.id}" ${pr?.codigo_barras ? '' : 'disabled'} title="${pr?.codigo_barras ? `Imprimir etiquetas · ${esc(pr.codigo_barras)}` : 'Sin código de barras'}" aria-label="Etiquetas de la línea ${l.linea}"><i class="ti ti-barcode" aria-hidden="true"></i></button></td>
          <td class="num">${cant(l.cantidad)}</td><td class="num ${corto ? 'cxe-neg' : ''}" title="${corto ? 'La existencia no alcanza' : ''}">${ex == null ? '—' : cant(ex)}</td><td class="num">${m(v.cu)}</td><td class="num cxc-f">${m(v.costo)}</td></tr>`; }).join('');
      const cortos = (filas.match(/cxe-neg/g) || []).length, sinP = (filas.match(/cin-prod cxi-falta/g) || []).length;
      return `<div class="modal-velo cin-velo"><form class="modal cin cxe-desp" role="dialog" aria-modal="true" aria-label="Despacho de bodega" novalidate>
        <header class="modal-cab"><h2><i class="ti ti-truck-delivery" aria-hidden="true"></i> Despacho de bodega · exportación No. ${x.numero}</h2><button type="button" class="icono-boton" data-accion="desp-x" aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header>
        <div class="modal-cuerpo">
          <div class="cin-top"><label class="campo cin-bod"><span>Bodega de salida</span><select name="desp_bodega"><option value="">— Elige la bodega —</option>${B.bodegas.map((b) => `<option value="${b.id}" ${bod === b.id ? 'selected' : ''}>${esc(b.nombre)}</option>`).join('')}</select></label>
            <label class="cin-ck"><input type="checkbox" name="desp_docs" ${d.docs ? 'checked' : ''}><span><b>1. Documentos completos</b><small>Factura de exportación, BL, certificados · Documentos de la DUCA ${nDoc} · Adjuntos ${nAdj}</small></span></label>
            <label class="cin-ck"><input type="checkbox" name="desp_gastos" ${d.gastos ? 'checked' : ''}><span><b>2. Gastos completos</b><small>${gastos.length} gasto(s) · ${q(C.gastosQ)}${C.flete ? ` + flete a cargo ${q(C.flete)}` : ''}</small></span></label></div>
          <div class="cin-t"><b>3. Productos que salen de la bodega</b><button type="button" class="boton secundario-sm cin-etq-todas" data-accion="desp-etq-todas"><i class="ti ti-barcode" aria-hidden="true"></i> Imprimir etiquetas</button>${sinP ? `<span class="cin-falta-n"><i class="ti ti-alert-circle" aria-hidden="true"></i> ${sinP} sin producto</span>` : ''}${cortos ? `<span class="cin-falta-n"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${cortos} sin existencia suficiente</span>` : ''}${D.avisoIngreso() ? `<span class="cin-lev" title="${esc(D.avisoIngreso())}"><i class="ti ti-alert-triangle" aria-hidden="true"></i> DUCA sin autorización de embarque</span>` : ''}</div>
          <div class="du-tabla cxc-tabla cin-tabla"><table><colgroup><col class="cin-c-n"><col class="cxf-c"><col class="cin-c-d"><col class="cin-c-p"><col class="cin-c-e"><col span="4"></colgroup><thead><tr><th>#</th><th class="cxf-th">Foto</th><th>Descripción</th><th>Producto del inventario</th><th class="cin-etq">Etiq.</th><th class="num">Cant.</th><th class="num">Existencia</th><th class="num">Costo<small>unitario</small></th><th class="num">Costo<small>total</small></th></tr></thead>
            <tbody>${filas}</tbody><tfoot><tr><td colspan="5">Total · ${C.ls.length} producto(s)</td><td class="num">${cant(sum(lineas.map((l) => l.cantidad)))}</td><td></td><td></td><td class="num">${m(C.costo)}</td></tr></tfoot></table></div>
          <datalist id="cxe-prods-desp">${B.productos.map((y) => `<option value="${esc(etqProd(y))}"></option>`).join('')}</datalist>
        </div>
        <footer class="modal-pie cin-pie"><div class="cin-pie-t"><p class="modal-error cin-err" role="alert"></p><p class="cin-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Sale del inventario al costo de la exportación con el movimiento «SALIDA - DESPACHO EXPORTACIÓN».</p></div><button type="button" class="boton secundario-sm" data-accion="desp-x">Cancelar</button><button type="button" class="boton primario-sm" data-accion="desp-ok" disabled><i class="ti ti-truck-delivery" aria-hidden="true"></i> Despachar de bodega</button></footer>
      </form></div>`;
    }
    function despListo() {
      const fm = cont.querySelector('.cxe-desp'); if (!fm) return;
      const ok = fm.elements.desp_docs.checked && fm.elements.desp_gastos.checked && !!fm.elements.desp_bodega.value;
      fm.querySelector('[data-accion="desp-ok"]').disabled = !ok; fm.querySelector('.cin-err').textContent = ok ? '' : 'Marca las dos confirmaciones y elige la bodega.';
    }
    function leerDespacho() {
      const fm = cont.querySelector('.cxe-desp'); if (!fm) return;
      despacho.bodega = Number(fm.elements.desp_bodega.value) || null; despacho.docs = fm.elements.desp_docs.checked; despacho.gastos = fm.elements.desp_gastos.checked;
      fm.querySelectorAll('tr[data-desp]').forEach((tr) => { const id = Number(tr.dataset.desp), t = tr.querySelector('.cin-prod').value.trim(); const p = prodDeTexto(t); if (t && !p) return; despacho.vinc.set(id, p); });
    }
    async function despachar() {
      leerDespacho();
      const fm = cont.querySelector('.cxe-desp'), err = fm.querySelector('.cin-err'), d = despacho, x = actual;
      if (!d.docs || !d.gastos || !d.bodega) return despListo();
      const malo = [...fm.querySelectorAll('tr[data-desp]')].find((tr) => { const t = tr.querySelector('.cin-prod').value.trim(); return t && !prodDeTexto(t); });
      if (malo) { err.textContent = `No se encontró el producto de la línea ${lineas.find((l) => l.id === Number(malo.dataset.desp))?.linea}.`; return; }
      const con = lineas.filter((l) => d.vinc.get(l.id) || (!d.vinc.has(l.id) && l.producto_id)); if (!con.length) { err.textContent = 'Vincula al menos un producto del inventario.'; return; }
      const cortos = con.filter((l) => { const p = d.vinc.get(l.id) || B.productos.find((y) => y.id === l.producto_id); return (exis.get(`${p.id}|${d.bodega}`) || 0) < num(l.cantidad); });
      const msg = [`${D.avisoIngreso() ? `${D.avisoIngreso()}\n\n` : ''}¿Despachar ${con.length} producto(s) de la exportación ${x.numero} desde ${B.bodegas.find((b) => b.id === d.bodega)?.nombre}?`,
        cortos.length ? `\n${cortos.length} producto(s) no tienen existencia suficiente: la existencia quedará negativa.` : '', lineas.length - con.length ? `\n${lineas.length - con.length} línea(s) sin producto no salen de la bodega.` : ''].join('');
      if (!confirm(msg)) return;
      const btn = fm.querySelector('[data-accion="desp-ok"]'); btn.disabled = true; err.textContent = '';
      for (const l of lineas) { if (!d.vinc.has(l.id)) continue; const p = d.vinc.get(l.id); if ((p?.id || null) === (l.producto_id || null)) continue;
        const r = await sb.from('com_exportacion_lineas').update({ producto_id: p?.id || null }).eq('id', l.id); if (r.error) { btn.disabled = false; err.textContent = window.UI.traducirError(r.error); return; } }
      const r = await sb.rpc('com_salida_exportacion', { p_id: x.id, p_bodega: d.bodega });
      if (r.error) { btn.disabled = false; err.textContent = errTxt(r.error); return; }
      despacho = null; window.FIN.aviso(`Exportación ${x.numero} despachada: ${r.data} producto(s) salieron de la bodega`); return cargar();
    }

    // ---------- Reversar ----------
    function vistaReversa() {
      const x = actual, des = despachada();
      const op = (v, t, d, on, dis) => `<label class="crv-op ${dis ? 'crv-dis' : ''}"><input type="radio" name="rev_hasta" value="${v}" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}><span><b>${t}</b><small>${d}</small></span></label>`;
      return `<div class="modal-velo cin-velo"><form class="modal crv" role="dialog" aria-modal="true" aria-label="Reversar exportación" novalidate>
        <header class="modal-cab"><h2><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Reversar exportación No. ${x.numero}</h2><button type="button" class="icono-boton" data-accion="rev-x" aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header>
        <div class="modal-cuerpo">
          <p class="crv-est">Estado actual: ${marca(x.estado)}${costeada() ? ' <span class="pc-marca editando">COSTEADA</span>' : ''}</p>
          ${op('COSTEADA', 'Solo el despacho de bodega', des ? 'Regresa al kardex los productos de la exportación; queda costeada.' : 'Disponible cuando la exportación ya salió de la bodega.', false, !des)}
          ${op('REGISTRADA', 'Todos los procesos', 'Vuelve a «Registrada» sin costeo: se pueden editar encabezado, productos, costos y DUCA.', true, false)}
          <p class="crv-av"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Si la exportación tiene partida contable vigente, primero hay que anularla. Gastos, cobros y documentos no se borran.</p>
          <label class="campo"><span>Motivo de la reversión</span><input name="rev_motivo" maxlength="300" placeholder="Ej.: cambió la cantidad embarcada" autocomplete="off"></label>
        </div>
        <footer class="modal-pie cin-pie"><div class="cin-pie-t"><p class="modal-error cin-err crv-err" role="alert"></p></div><button type="button" class="boton secundario-sm" data-accion="rev-x">Cancelar</button><button type="button" class="boton primario-sm rp-peligro" data-accion="rev-ok"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Reversar</button></footer>
      </form></div>`;
    }
    async function hacerReversa() {
      const fm = cont.querySelector('.crv'), err = fm.querySelector('.crv-err'), x = actual;
      const hasta = fm.querySelector('[name=rev_hasta]:checked')?.value, motivo = fm.elements.rev_motivo.value.trim();
      if (!hasta) { err.textContent = 'Elige hasta dónde reversar.'; return; }
      if (!motivo) { err.textContent = 'Escribe el motivo de la reversión.'; fm.elements.rev_motivo.focus(); return; }
      if (!confirm(`¿Reversar la exportación ${x.numero} ${hasta === 'REGISTRADA' ? 'a «Registrada» sin costeo' : 'quitando solo el despacho de bodega'}?`)) return;
      const btn = fm.querySelector('[data-accion="rev-ok"]'); btn.disabled = true; err.textContent = '';
      const { data, error } = await sb.rpc('com_reversar_exportacion', { p_id: x.id, p_hasta: hasta, p_motivo: motivo });
      if (error) { btn.disabled = false; err.textContent = errTxt(error); return; }
      reversa = null; window.FIN.aviso(`Exportación ${x.numero} reversada${data?.movimientos ? ` · ${data.movimientos} movimiento(s) quitados del kardex` : ''}`); return cargar();
    }

    // ---------- PDF y Excel ----------
    function cfg() {
      const x = actual, C = calc(), mo = mon();
      return { titulo: `Exportación No. ${x.numero}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Exportacion', archivo: `exportacion_${x.numero}`, firmas: ['Elaboró', 'Revisó', 'Autorizó'],
        parametros: [`Empresa: ${empresaDe(ctx)}`, `DUCA: ${x.duca || '—'}`, `Cliente: ${x.cliente_nombre} · ${x.pais_destino}`, `Incoterm ${x.incoterm || '—'} · ${mo} × ${x.tipo_cambio}`, `Estado: ${x.estado}${costeada() ? ' · costeada' : ''}`, `Gastos ${q(C.gastosQ)} · flete a cargo ${q(C.flete)} · margen ${pct(C.margen)}`],
        columnas: [col('#', 'entero', 5), col('Código', 'texto', 10), col('Descripción', 'texto', 34), col('Partida', 'texto', 11), col('Cantidad', 'numero', 9), col('Peso kg', 'numero', 9), col(`Valor ${mo}`, 'monto', 12), col('Venta Q', 'monto', 13), col('Costo unit. Q', 'numero', 11), col('Costo Q', 'monto', 13), col('Gastos Q', 'monto', 11), col('Utilidad Q', 'monto', 12), col('Margen', 'porcentaje', 8)],
        filas: [...C.ls.map((v) => { const l = v.l, pr = B.productos.find((y) => y.id === l.producto_id); return { valores: [l.linea, pr ? (pr.codigo_producto || String(pr.codigo)) : '', l.descripcion, B.partidas.find((p) => p.id === l.partida_id)?.codigo || '', num(l.cantidad), num(l.peso), r2(l.valor), v.venta, r4(v.cu), v.costo, v.g, v.util, v.margen] }; }),
          { valores: ['Total', '', '', '', r2(sum(lineas.map((l) => l.cantidad))), r2(sum(lineas.map((l) => l.peso))), r2(sum(lineas.map((l) => l.valor))), C.venta, '', C.costo, r2(C.gastosQ + C.flete), C.util, C.margen], tipo: 'total' }],
        graficas: window.GRAFICAS ? [window.GRAFICAS.barras('Resultado de la exportación (Q)', [['Venta', C.venta], ['Costo inventario', C.costo], ['Gastos', C.gastosQ], ['Flete a cargo', C.flete], ['Utilidad', C.util]].map(([t, v]) => ({ etiqueta: t, valor: v, texto: q(v) })))] : [] };
    }

    // ---------- Pantalla ----------
    function pintar() {
      if (nueva) { ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="cl-banda">Nueva exportación</div>${D.html()}${encabezado(null)}</div>`; D.ajustar(); return; }
      const x = actual;
      if (!x) { ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><p class="ck-elige"><i class="ti ti-file-export" aria-hidden="true"></i> No hay exportaciones${f.estado !== 'TODAS' ? ` ${f.estado.toLowerCase()}s` : ''} en ${f.anio}. ${ctx.admin ? 'Crea una con «Nueva exportación».' : ''}</p></div>`; return; }
      const C = calc(), P = D.pestanas(), adm = ctx.admin, anul = x.estado === 'ANULADA';
      const paso = anul ? -1 : despachada() ? 3 : costeada() ? 2 : 1;
      const pest = [{ k: 'encabezado', t: '<i class="ti ti-forms" aria-hidden="true"></i> Encabezado', html: encabezado(x) },
        { k: 'productos', t: '<i class="ti ti-package-export" aria-hidden="true"></i> Productos', n: lineas.length, html: vistaProductos(C) },
        { k: 'costeo', t: '<i class="ti ti-calculator" aria-hidden="true"></i> Costeo y margen', html: vistaCosteo(C) },
        ...(P ? P.tabs : []),
        { k: 'gastos', t: '<i class="ti ti-receipt" aria-hidden="true"></i> Gastos', n: gastos.length, html: vistaGastos(C) },
        { k: 'cobros', t: '<i class="ti ti-cash" aria-hidden="true"></i> Cobros', n: cobros ? cobros.length : null, html: vistaCobros(C) },
        { k: 'adjuntos', t: '<i class="ti ti-paperclip" aria-hidden="true"></i> Adjuntos', n: AX.n(), html: AX.vista() }];
      const T = pest.some((o) => o.k === D.estado.tab) ? D.estado.tab : editable() && !lineas.length ? 'encabezado' : 'productos';
      const acc = [
        adm && x.estado === 'REGISTRADA' && !costeada() ? '<button type="button" class="boton primario-sm" data-accion="costear"><i class="ti ti-calculator" aria-hidden="true"></i> Costear</button>' : '',
        adm && x.estado === 'REGISTRADA' && costeada() && !despachada() ? '<button type="button" class="boton primario-sm" data-accion="despachar"><i class="ti ti-truck-delivery" aria-hidden="true"></i> Despachar de bodega</button>' : '',
        adm && !anul && (costeada() || despachada()) ? '<button type="button" class="boton secundario-sm" data-accion="reversar" title="Deshacer el despacho y/o el costeo"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Reversar</button>' : '',
        adm && !anul && !despachada() ? '<button type="button" class="boton secundario-sm" data-accion="anular"><i class="ti ti-ban" aria-hidden="true"></i> Anular</button>' : ''].join('');
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico cxp cxe">
        <section class="pr-cab"><div class="pr-id"><small>Exportación</small><b>No. ${x.numero}</b>${marca(x.estado)}${costeada() && !despachada() && !anul ? '<span class="pc-marca editando">COSTEADA</span>' : ''}</div>
          <div class="pr-datos"><span><small>DUCA</small>${esc(x.duca || 'sin número')}</span><span><small>Cliente</small>${esc(x.cliente_nombre)}</span><span><small>Destino</small>${esc(x.pais_destino)}</span><span><small>Incoterm</small>${esc(x.incoterm || '—')} · ${esc(mon())} × ${x.tipo_cambio}</span><span><small>Elaboró</small>${esc(x.usuario || '')}</span>${x.costeada_por ? `<span><small>Costeó</small>${esc(x.costeada_por)}</span>` : ''}${x.inventario_por ? `<span><small>Despachó</small>${esc(x.inventario_por)} · ${esc(B.bodegas.find((b) => b.id === x.bodega_id)?.nombre || '')}</span>` : ''}${x.motivo_anulacion ? `<span class="pc-rojo"><small>Anulada</small>${esc(x.motivo_anulacion)}</span>` : ''}${x.motivo_reversion && !anul ? `<span title="${esc(x.motivo_reversion)}"><small>Última reversión</small>${esc(x.reversada_por || '')}</span>` : ''}</div>
          <ol class="pf-ciclo cxp-ciclo">${['Registrar', 'Costear', 'Despachar de bodega'].map((t, i) => `<li class="${anul ? '' : i < paso ? 'hecho' : i === paso ? 'actual' : ''}">${t}</li>`).join('')}</ol><div class="pr-acc">${acc}</div></section>
        <div class="cxp-fila"><div class="ec-kpis cxp-kpis">${kpi('Venta', q(C.venta), '', dLin(C, 'Venta'))}${kpi('Costo del inventario', q(C.costo), '', dLin(C, 'Costo del inventario'))}${kpi('Gastos de exportación', q(C.gastosQ), '', dGas(C))}${kpi('Flete y seguro a cargo', q(C.flete))}${kpi('Costo total', q(C.total), 'ec-fin', dTot(C, 'Costo total'))}${kpi(`Utilidad · ${pct(C.margen)}`, q(C.util), clsMargen(C.margen), dTot(C, 'Utilidad'))}</div>${C.ls.some((v) => !v.l.producto_id) && lineas.length ? `<p class="pr-guia pc-rojo"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${C.ls.filter((v) => !v.l.producto_id).length} producto(s) sin vincular al inventario: no salen de la bodega ni tienen costo.</p>` : ''}</div>
        <div class="cxp-cuerpo"><aside class="cxp-lado">${D.lado()}</aside>
          <div class="du-datos cxp-trabajo"><div class="du-tabs" role="tablist">${pest.map((o) => D.tabBtn(T, o)).join('')}${P ? P.herr : ''}</div>${pest.map((o) => D.tabPan(T, o)).join('')}</div></div></div>${despacho ? vistaDespacho(C) : ''}${reversa ? vistaReversa() : ''}`;
      mostrarFotos(); if (despacho) despListo();
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }

    // ---------- Eventos ----------
    cont.addEventListener('change', async (e) => {
      const t = e.target;
      if (t.matches('[data-foto-l]')) { const fl = t.files?.[0]; subirFoto(Number(t.dataset.fotoL), fl); t.value = ''; return; }
      if (t.matches('[data-gas-archivos]')) { const fs = [...(t.files || [])]; t.value = ''; return leerFacturas(fs); }
      if (t.closest('.crv')) return;
      if (t.closest('.cxe-desp')) { if (t.name === 'desp_bodega' || t.classList.contains('cin-prod')) { leerDespacho(); return pintar(); } return despListo(); }
      if (t.matches('[data-rv]')) { const r = G.rev[Number(t.closest('tr[data-rev]').dataset.rev)], k = t.dataset.rv; if (!r) return; if (k === 'sel') r.sel = t.checked; else if (['monto', 'iva'].includes(k)) r[k] = r2(num(t.value)); else r[k] = k === 'tipo' ? t.value : t.value.trim().toUpperCase(); if (k === 'sel') pintarGastos(); return; }
      if (t.matches('[data-cu]')) {
        const l = lineas.find((y) => y.id === Number(t.dataset.cu)), v = r4(num(t.value)); if (!l || v < 0) return;
        const r = await sb.from('com_exportacion_lineas').update({ costo_unitario_q: v, costo_q: r2(num(l.cantidad) * v) }).eq('id', l.id);
        if (r.error) return window.FIN.aviso(window.UI.traducirError(r.error));
        l.costo_unitario_q = v; l.costo_q = r2(num(l.cantidad) * v); window.FIN.aviso(`Costo de la línea ${l.linea} guardado`); D.estado.tab = 'productos'; return pintar();
      }
      if (t.closest('.cxe-cob, .cxe-gman, .com-elin')) return;
      if (AX.change(e)) return; if (D.change(e)) return;
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(null);
      if (!t.closest('.bk-filtros')) return;
      if (t.name === 'anio') { f.anio = Number(t.value) || f.anio; return cargar(null); }
      if (t.name === 'estado') { f.estado = t.value; return cargar(null); }
      if (t.name === 'exp') { nueva = false; G.rev = []; return cargar(Number(t.value)); }
    });
    cont.addEventListener('input', (e) => { if (!e.target.matches?.('.cxe-desp .cin-prod')) return; const tr = e.target.closest('tr[data-desp]'), b = tr?.querySelector('[data-etq-d]'), p = prodDeTexto(e.target.value.trim()); if (b) b.disabled = !p?.codigo_barras; });
    ['dragover', 'dragleave', 'drop'].forEach((ty) => cont.addEventListener(ty, (e) => {
      const z = e.target.closest?.('.cxe-soltar'); if (!z) return;
      if (ty === 'dragover') { e.preventDefault(); z.classList.add('du-encima'); }
      if (ty === 'dragleave') z.classList.remove('du-encima');
      if (ty === 'drop') { e.preventDefault(); z.classList.remove('du-encima'); leerFacturas(e.dataTransfer.files || []); }
    }));
    cont.addEventListener('submit', async (e) => {
      if (e.target.matches('.du-etapa-form')) return D.submit(e);
      if (e.target.matches('.cxa-form')) return AX.submit(e);
      e.preventDefault();
      const el = e.target.elements, err = e.target.querySelector('.modal-error');
      if (e.target.matches('.com-exp')) {
        const v = leerEnc(el); if (!v.cliente_nombre || !v.pais_destino) { err.textContent = 'Escribe el cliente y el país de destino.'; return; }
        const r = nueva ? await sb.from('com_exportaciones').insert({ ...v, organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, numero: 0 }).select('id').single() : await sb.from('com_exportaciones').update(v).eq('id', actual.id).select('id').single();
        if (r.error) { err.textContent = errTxt(r.error); return; }
        const conDuca = nueva && D.estado.borrador; if (conDuca) await D.trasCrear(r.data.id);
        nueva = false; await cargar(r.data.id); await totalizar(); if (!conDuca) window.FIN.aviso('Exportación guardada'); return cargar(r.data.id);
      }
      if (e.target.matches('.com-elin')) {
        const t = el.producto.value.trim(), pr = prodDeTexto(t);
        if (t && !pr) { err.textContent = 'No se encontró el producto: elígelo de la lista o déjalo vacío y escribe la descripción.'; return; }
        if (!(num(el.cantidad.value) > 0) || !(num(el.valor.value) > 0)) { err.textContent = 'Escribe la cantidad y el valor.'; return; }
        const { error } = await sb.from('com_exportacion_lineas').insert({ exportacion_id: actual.id, linea: Math.max(0, ...lineas.map((l) => l.linea)) + 1, producto_id: pr?.id || null, descripcion: (el.descripcion.value.trim() || pr?.nombre || 'PRODUCTO').toUpperCase(), partida_id: Number(el.partida.value) || null, cantidad: num(el.cantidad.value), peso: num(el.peso.value), valor: num(el.valor.value) });
        if (error) { err.textContent = window.UI.traducirError(error); return; }
        D.estado.tab = 'productos'; await cargar(); await totalizar(); return cargar();
      }
      if (e.target.matches('.cxe-gman')) {
        if (!(num(el.monto.value) > 0)) return window.FIN.aviso('Escribe el monto del gasto');
        const prov = B.proveedores.find((p) => p.nombre_comercial === el.proveedor.value.trim());
        const { error } = await sb.from('com_exportacion_gastos').insert({ exportacion_id: actual.id, tipo: el.tipo.value, proveedor: (el.proveedor.value.trim() || '').toUpperCase() || null, proveedor_id: prov?.id || null, nit: nitNormal(el.nit.value) || null, documento: el.documento.value.trim().toUpperCase() || null, fecha: el.fecha.value || fmt.hoy(), monto_q: r2(num(el.monto.value)), iva_q: r2(num(el.iva.value)), registrado_por: yo() });
        if (error) return window.FIN.aviso(errTxt(error));
        G.manual = false; gastos = (await sb.from('com_exportacion_gastos').select('*').eq('exportacion_id', actual.id).order('id')).data || []; await totalGastos(); D.estado.tab = 'gastos'; return cargar();
      }
      if (e.target.matches('.cxe-cob')) {
        const monto = r2(num(el.monto.value)), tc = num(el.tc.value), fl = el.comprobante.files?.[0];
        if (!(monto > 0)) return window.FIN.aviso('Escribe el monto cobrado');
        if (!(tc > 0)) return window.FIN.aviso('Escribe el tipo de cambio');
        if (fl && fl.size > 15728640) return window.FIN.aviso('El comprobante pasa de 15 MB');
        let ruta = null;
        if (fl) { const ext = /\.pdf$/i.test(fl.name) ? 'pdf' : /\.png$/i.test(fl.name) ? 'png' : /\.webp$/i.test(fl.name) ? 'webp' : 'jpg'; ruta = `${ctx.sel.loc}/exportacion-${actual.id}/cobro-${Date.now()}.${ext}`;
          const up = await sb.storage.from(BUCKET).upload(ruta, fl, { contentType: fl.type || 'application/pdf', upsert: false }); if (up.error) return window.FIN.aviso(window.UI.traducirError(up.error)); }
        const { error } = await sb.from('com_exportacion_cobros').insert({ exportacion_id: actual.id, fecha: el.fecha.value || fmt.hoy(), forma_pago: el.forma.value, banco: el.banco.value.trim().toUpperCase() || null, referencia: el.referencia.value.trim().toUpperCase() || null, monto, tipo_cambio: tc, monto_q: r2(monto * tc), comprobante_ruta: ruta, comprobante_nombre: fl?.name || null, usuario: yo() });
        if (error) { if (ruta) await sb.storage.from(BUCKET).remove([ruta]); return window.FIN.aviso(errTxt(error)); }
        window.FIN.aviso(`Cobro de ${mon()} ${m(monto)} registrado`); D.estado.tab = 'cobros'; return cargar();
      }
    });
    cont.addEventListener('click', async (e) => {
      const fc = e.target.closest('.cxf-cel');
      if (fc) { const v = e.target.closest('[data-foto-ver]'), qx = e.target.closest('[data-foto-q]'); if (v) verFoto(Number(v.dataset.fotoVer)); else if (qx) await quitarFoto(Number(qx.dataset.fotoQ)); return; }
      if (e.target.closest('[data-duca]')) return D.click(e);
      if (e.target.closest('[data-adj]')) return AX.click(e);
      const ex = e.target.closest('[data-exp]'); if (ex) return actual ? exportar(cfg(), ex.dataset.exp) : null;
      const va = e.target.closest('[data-ver-arch]');
      if (va) { const w = window.open('', '_blank'); const r = await sb.storage.from(BUCKET).createSignedUrl(va.dataset.verArch, 600); if (r.error) { if (w) w.close(); return window.FIN.aviso(window.UI.traducirError(r.error)); } if (w) w.location = r.data.signedUrl; else window.open(r.data.signedUrl, '_blank'); return; }
      const et = e.target.closest('[data-etq]'); if (et) { const l = lineas.find((y) => y.id === Number(et.dataset.etq)); return etiquetasLinea(l, B.productos.find((y) => y.id === l?.producto_id)); }
      const etd = e.target.closest('[data-etq-d]'); if (etd) { const tr = etd.closest('tr[data-desp]'), l = lineas.find((y) => y.id === Number(tr.dataset.desp)); return etiquetasLinea(l, prodDeTexto(tr.querySelector('.cin-prod').value.trim())); }
      const ql = e.target.closest('[data-quitar-l]');
      if (ql && editable()) { const l = lineas.find((y) => y.id === Number(ql.dataset.quitarL)); if (!l || !confirm(`¿Quitar la línea ${l.linea} «${l.descripcion}»?`)) return; const r = await sb.from('com_exportacion_lineas').delete().eq('id', l.id); if (r.error) return window.FIN.aviso(window.UI.traducirError(r.error)); if (l.foto_ruta) await sb.storage.from(FOTO_BUCKET).remove([l.foto_ruta]); D.estado.tab = 'productos'; await cargar(); await totalizar(); return cargar(); }
      const qg = e.target.closest('[data-quitar-g]');
      if (qg && editableG()) { const g = gastos.find((y) => y.id === Number(qg.dataset.quitarG)); if (!g || !confirm(`¿Quitar el gasto ${g.tipo.toLowerCase()} de ${g.proveedor || 'sin proveedor'} por ${q(g.monto_q)}? Se borran sus archivos.`)) return;
        const r = await sb.from('com_exportacion_gastos').delete().eq('id', g.id); if (r.error) return window.FIN.aviso(errTxt(r.error));
        const rs = [g.xml_ruta, g.pdf_ruta].filter(Boolean); if (rs.length) await sb.storage.from(BUCKET).remove(rs);
        gastos = gastos.filter((y) => y.id !== g.id); await totalGastos(); D.estado.tab = 'gastos'; return cargar(); }
      const qc = e.target.closest('[data-quitar-c]');
      if (qc && ctx.admin) { const c = (cobros || []).find((y) => y.id === Number(qc.dataset.quitarC)); if (!c || !confirm(`¿Quitar el cobro del ${dia(c.fecha)} por ${mon()} ${m(c.monto)}?`)) return; const r = await sb.from('com_exportacion_cobros').delete().eq('id', c.id); if (r.error) return window.FIN.aviso(errTxt(r.error)); if (c.comprobante_ruta) await sb.storage.from(BUCKET).remove([c.comprobante_ruta]); D.estado.tab = 'cobros'; return cargar(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'nueva') { nueva = true; actual = null; D.limpiar(); return pintar(); }
      if (a === 'cancelar') { nueva = false; D.limpiar(); return cargar(); }
      if (a === 'gas-manual') { G.manual = !G.manual; return pintarGastos(); }
      if (a === 'gas-limpiar') { G.rev = []; return pintarGastos(); }
      if (a === 'gas-registrar') return registrarFacturas();
      if (a === 'etq-todas') return etiquetasTodas(lineas.map((l) => ({ p: B.productos.find((y) => y.id === l.producto_id), n: unidades(l) })));
      if (a === 'desp-etq-todas') return etiquetasTodas([...cont.querySelectorAll('.cxe-desp tr[data-desp]')].map((tr) => ({ p: prodDeTexto(tr.querySelector('.cin-prod').value.trim()), n: unidades(lineas.find((l) => l.id === Number(tr.dataset.desp))) })));
      if (a === 'costear') {
        const C = calc(); if (!lineas.length) return window.FIN.aviso('Agrega los productos de la exportación');
        const sinCosto = C.ls.filter((v) => !(v.cu > 0)).length;
        if (!confirm(`¿Costear la exportación ${actual.numero}?\n\nVenta ${q(C.venta)} · costo del inventario ${q(C.costo)} · gastos ${q(C.gastosQ)} · flete a cargo ${q(C.flete)}\nUtilidad ${q(C.util)} · margen ${pct(C.margen)}${sinCosto ? `\n\n${sinCosto} producto(s) sin costo (Q 0.00).` : ''}`)) return;
        const { error } = await sb.rpc('com_costear_exportacion', { p_id: actual.id, p_lineas: C.ls.map((v) => ({ id: v.l.id, costo_unitario_q: r4(v.cu) })), p_flete_q: C.fleteDef });
        if (error) return window.FIN.aviso(errTxt(error)); window.FIN.aviso('Exportación costeada'); return cargar();
      }
      if (a === 'despachar') { despacho = { id: actual.id, bodega: actual.bodega_id || B.bodegas[0]?.id || null, docs: false, gastos: false, vinc: new Map() }; return pintar(); }
      if (a === 'desp-x') { despacho = null; return pintar(); }
      if (a === 'desp-ok') return despachar();
      if (a === 'reversar') { reversa = { id: actual.id }; return pintar(); }
      if (a === 'rev-x') { reversa = null; return pintar(); }
      if (a === 'rev-ok') return hacerReversa();
      if (a === 'anular') { const mo = prompt(`Motivo de la anulación de la exportación ${actual.numero}:`); if (!mo || !mo.trim()) return; const { error } = await sb.rpc('com_anular_exportacion', { p_id: actual.id, p_motivo: mo.trim() }); if (error) return window.FIN.aviso(errTxt(error)); window.FIN.aviso(`Exportación ${actual.numero} anulada`); return cargar(); }
    });
    iniciar();
  };
})();
