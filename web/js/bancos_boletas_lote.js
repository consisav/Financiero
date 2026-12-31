// Boletas de pago · «Consulta de transferencias por lote» de la banca en línea de G&T (Excel, al exterior o locales).
//   Cada fila es un pago: se carga como una boleta independiente con su número de operación, beneficiario, cuenta, banco y valor.
//   Como el Excel no trae un comprobante por pago, se arma la imagen de esa fila con todos sus datos: es el respaldo de la boleta.
//   Las filas que el banco no finalizó no se cargan y quedan en el resumen con su motivo.
(function () {
  const XLSX_URL = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const limpio = (s) => String(s ?? '').replace(/\s+/g, ' ').trim(), num = (v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : Math.round((parseFloat(String(v ?? '').replace(/[^\d.-]/g, '')) || 0) * 100) / 100);
  const esExcel = (f) => /\.xlsx?$/i.test(f?.name || '');
  const cargarXlsx = () => (window.XLSX ? Promise.resolve() : new Promise((ok, mal) => { const s = document.createElement('script'); s.src = XLSX_URL; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar el lector de Excel. Revisa la conexión')); document.head.appendChild(s); }));
  const FASES = [['carga', 'Carga'], ['revisar', 'Revisión'], ['pagar', 'Pago'], ['finalizada', 'Finalizada']];

  // El detalle trae la cuenta completa (IBAN o CLABE) y el banco muestra solo una parte: se usa la completa.
  function cuentaReal(l) {
    const c = String(l?.cuenta || '').toUpperCase().replace(/[^0-9A-Z]/g, ''), m = String(l?.descripcion || '').toUpperCase().match(/\b(?:IBAN|CLABE)\s*:?\s*([0-9A-Z]{12,34})/)?.[1]; return m && c && m.length > c.length && m.includes(c) ? m : l?.cuenta || '';
  }
  function interpretar(filas) {
    const titulo = filas.slice(0, 6).map((f) => limpio(f?.[0])).find(Boolean) || '', t = norm(titulo);
    if (/^estado de cuenta/.test(t)) throw new Error('Es un estado de cuenta: cárgalo en Bancos › Estado de cuenta');
    if (!/consulta de transferencias( al exterior)? por lote/.test(t)) throw new Error('El Excel no es una consulta de transferencias por lote');
    const ext = /exterior/.test(t), h = filas.findIndex((f) => (f || []).some((c) => /^monto$/.test(norm(c))) && (f || []).some((c) => /^(no de operacion|autorizacion)$/.test(norm(c)))); if (h < 0) throw new Error('No se encontró el encabezado de la consulta');
    const enc = filas[h].map(norm), col = (re) => enc.findIndex((c) => re.test(c)), C = ext ? { proceso: col(/^no de proceso$/), op: col(/^no de operacion$/), nombre: col(/beneficiario$/), cuenta: col(/^cuenta/), moneda: col(/^moneda$/), banco: col(/^banco/), det: col(/^detalle/), monto: col(/^monto$/), etapa: col(/^etapa/) }
      : { proceso: col(/^lote$/), op: col(/^autorizacion$/), det: col(/^concepto$/), cuenta: col(/^cuenta$/), monto: col(/^monto$/), etapa: col(/^etapa/), nombre: col(/beneficiario/), banco: col(/^banco/), moneda: col(/^moneda$/) };
    const dato = (k) => { const f = filas.slice(0, h).find((x) => norm(x?.[0]).startsWith(k)); return limpio(f?.[1]); }, cab = { titulo, desde: dato('fecha inicial'), hasta: dato('fecha final'), generado: dato('generado'), usuario: dato('usuario') };
    const fase = (f, k) => { const i = col(new RegExp(`^${k}`)); if (i < 0) return null; const sig = enc.findIndex((c, j) => j > i && c), xs = f.slice(i, sig < 0 ? i + 3 : sig).map(limpio), d = xs.find((x) => /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(x)); if (!d) return null; const [a, b, y] = d.split('/'); return { fecha: `${y}-${b.padStart(2, '0')}-${a.padStart(2, '0')}`, hora: xs.find((x) => /^\d{1,2}:\d{2}/.test(x)) || '', usuario: xs.find((x) => x && x !== d && !/^\d{1,2}:\d{2}/.test(x)) || '' }; };
    const val = (f, k) => (C[k] >= 0 ? f[C[k]] : ''), out = [];
    filas.slice(h + 1).forEach((f) => {
      if (!f || !limpio(val(f, 'proceso')) || !(num(val(f, 'monto')) > 0)) return;
      const F = Object.fromEntries(FASES.map(([k]) => [k, fase(f, k)]));
      out.push({ ext, cab, proceso: limpio(val(f, 'proceso')), op: limpio(val(f, 'op')), nombre: limpio(val(f, 'nombre')), cuenta: limpio(val(f, 'cuenta')).replace(/X+$/i, ''), moneda: limpio(val(f, 'moneda')), banco: limpio(val(f, 'banco')), det: limpio(val(f, 'det')), monto: num(val(f, 'monto')), etapa: limpio(val(f, 'etapa')), fases: F });
    });
    if (!out.length) throw new Error('La consulta no trae transferencias'); return out;
  }
  // Imagen con los datos de la fila, como comprobante del pago.
  async function imagen(x, archivo, n, total) {
    const W = 1000, dos = (v) => String(v).padStart(2, '0'), fe = (p) => (p ? `${p.fecha.split('-').reverse().join('/')} ${p.hora}${p.usuario ? ` · ${p.usuario}` : ''}` : '—'), sim = x.ext ? '$' : 'Q';
    const ds = [['No. de proceso', x.proceso], [x.ext ? 'No. de operación' : 'Autorización', x.op], ...(x.nombre ? [['Beneficiario', x.nombre]] : []), [x.ext ? 'Cuenta del beneficiario' : 'Cuenta debitada', x.cuenta], ...(x.banco ? [['Banco destino', x.banco]] : []), ['Detalle', x.det], ['Monto', `${sim} ${x.monto.toLocaleString('en-US', { minimumFractionDigits: 2 })}`], ['Etapa', x.etapa], ...FASES.map(([k, t]) => [t, fe(x.fases[k])])];
    const c = document.createElement('canvas'), g = c.getContext('2d'), F = (p, b) => { g.font = `${b ? '700' : '400'} ${p}px Arial, sans-serif`; };
    const partir = (t, w) => { const ls = ['']; String(t || '—').split(/(?<=[\s.:/])/).forEach((p) => { let q = p; while (g.measureText(ls[ls.length - 1] + q).width > w) { if (ls[ls.length - 1]) { ls.push(''); continue; } let k = q.length; while (k > 1 && g.measureText(q.slice(0, k)).width > w) k -= 1; ls[ls.length - 1] = q.slice(0, k); q = q.slice(k); ls.push(''); } ls[ls.length - 1] += q; }); return ls; };
    F(20); const fs = ds.map(([t, v]) => [t, partir(v, W - 330)]), alto = 170 + fs.reduce((s, y) => s + y[1].length * 27 + 15, 0) + 66; c.width = W; c.height = alto;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, alto); g.fillStyle = '#12395f'; g.fillRect(0, 0, W, 96); g.fillStyle = '#ffffff'; F(24, 1); g.fillText(x.cab.titulo, 32, 42); F(16); g.fillText(`G&T Continental · del ${x.cab.desde} al ${x.cab.hasta} · generado el ${x.cab.generado} por ${x.cab.usuario}`, 32, 72);
    let y = 138; fs.forEach(([t, ls], i) => { const al = ls.length * 27 + 15; if (i % 2 === 0) { g.fillStyle = '#f2f6fa'; g.fillRect(24, y - 27, W - 48, al); } g.fillStyle = '#5a6b7b'; F(17); g.fillText(t, 38, y); g.fillStyle = '#16212b'; F(20, t === 'Monto' || t === 'Beneficiario'); ls.forEach((l, k) => g.fillText(l, 292, y + k * 27)); y += al; });
    const h = new Date(); g.fillStyle = '#5a6b7b'; F(14); g.fillText(`Fila ${n} de ${total} del archivo ${archivo}. Imagen generada por el sistema el ${dos(h.getDate())}/${dos(h.getMonth() + 1)}/${h.getFullYear()} con los datos de la consulta del banco.`, 32, alto - 26);
    const b = await new Promise((ok) => { c.toBlob(ok, 'image/png'); }); return new File([b], `${x.proceso} ${x.op}.png`.replace(/[^\w. -]+/g, '_'), { type: 'image/png' });
  }
  async function leer(file, avance = () => {}) {
    avance('Leyendo el Excel del banco…'); await cargarXlsx();
    const w = window.XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: 'array' }), xs = interpretar(window.XLSX.utils.sheet_to_json(w.Sheets[w.SheetNames[0]], { header: 1, raw: true, defval: null })), out = [];
    // De la más antigua a la más reciente, como se hicieron los pagos.
    const orden = [...xs].reverse();
    for (const [i, x] of orden.entries()) {
      if (!/^finalizad/i.test(x.etapa) || !x.op) { out.push({ rechazo: `El banco todavía no la finaliza (${x.etapa || 'sin etapa'})`, lote: x.op || x.proceso, monto_total: x.monto }); continue; }
      const fin = x.fases.finalizada || x.fases.pagar || x.fases.carga, compra = /compra de d[oó]lares/i.test(x.det), usd = compra ? num(x.det.match(/([\d,]+(?:\.\d+)?)\s*\.?\s*T/i)?.[1]) || null : null, tc = compra ? parseFloat(x.det.match(/T\.?C\.?\s*([\d.]+)/i)?.[1]) || null : null;
      const h = (p) => (p ? `${p.fecha} ${p.hora || '00:00:00'}` : null), traspaso = compra || /traspaso|transferencia entre cuentas/i.test(x.det);
      const l = { cuenta: x.ext ? x.cuenta : '', identificador: x.proceso, nombre: x.nombre || (compra ? 'Compra de dólares' : ''), banco: x.banco, descripcion: x.det, estatus: x.etapa, monto: x.monto, operada: true, tipo: 'PAGO', facturas: [], numeros: traspaso ? [] : window.BOLETA_LECTOR.facturas(x.det).filter((n) => !x.cuenta.includes(n) && /\bFAC/i.test(x.det)) };
      l.cuenta_real = cuentaReal(l);
      out.push({ banco: 'G&T', convenio: x.ext ? 'TRANSFERENCIA AL EXTERIOR' : 'TRANSFERENCIA POR LOTE', tipo_convenio: x.proceso, lote: x.op, corto: /^\d{10}$/.test(x.op) ? x.op.slice(0, 2) + x.op.slice(4) : '', banco_documento: /^\d{10}$/.test(x.op) ? x.op.slice(0, 2) + x.op.slice(4) : null,
        cuenta_debitar: x.ext ? '' : x.cuenta, moneda: x.ext || /\$|usd/i.test(x.moneda) ? 'USD' : 'GTQ', monto_total: x.monto, fecha: fin?.fecha || '', fecha_creacion: h(x.fases.carga), fecha_aplicacion: h(fin), usuario_creador: x.fases.carga?.usuario || x.cab.usuario, operaciones: 1,
        datos: { formato: 'LOTE', naturaleza: 'DEBITO', clase: traspaso ? 'TRASPASO' : 'PAGO', usd, tc, consulta: file.name, ...(x.banco ? { banco_destino: x.banco } : {}) }, clase: x.ext ? 'EXTERIOR' : 'LOCAL', deLote: true, lineas: [l], archivo: await imagen(x, file.name, xs.indexOf(x) + 1, xs.length) });
    }
    return out;
  }
  window.BOLETA_LOTE = { esExcel, leer, interpretar, cuentaReal };
})();
