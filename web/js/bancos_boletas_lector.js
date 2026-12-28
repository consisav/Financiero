// Lector de boletas de pago de la banca en línea («Pago Electrónico» de Banco Industrial y formatos parecidos).
//   Devuelve el maestro (lote, cuenta debitada, fechas, convenio, total) y el detalle (un renglón por proveedor pagado).
//   PDF con texto: se lee directo. PDF escaneado o fotografía: con reconocimiento de texto (OCR); se revisa antes de registrar.
(function () {
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
  const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const numero = (s) => { const t = String(s ?? '').replace(/[^\d.,-]/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.'); const n = parseFloat(t); return Number.isFinite(n) ? Math.round(n * 100) / 100 : null; };
  let pdfjs = null, obrero = null;
  const script = (src, global) => new Promise((ok, mal) => { if (window[global]) return ok(window[global]); const s = document.createElement('script'); s.src = src; s.onload = () => ok(window[global]); s.onerror = () => mal(new Error('No se pudo cargar el lector. Revisa la conexión.')); document.head.appendChild(s); });

  // El banco escribe mes/día/año. Si el primer número pasa de 12 viene día/mes; si resulta en una fecha futura, se prueba al revés.
  function fechaHora(s) {
    const m = String(s || '').match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\D+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/); if (!m) return null;
    let [, a, b, y, h, mi, se] = m; a = Number(a); b = Number(b);
    const arma = (mes, dia) => (mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31 ? `${y}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}` : null);
    const hoy = new Date(Date.now() + 86400000).toISOString().slice(0, 10), md = arma(a, b), dm = arma(b, a);
    const f = md && (md <= hoy || !dm || dm > hoy) ? md : dm || md; if (!f) return null;
    return { fecha: f, hora: h ? `${f} ${h.padStart(2, '0')}:${mi}:${se || '00'}` : null };
  }
  // Trozos de una misma línea con separación de un espacio se juntan (en el OCR cada palabra viene suelta).
  function juntar(items, ocr) {
    const xs = items.slice().sort((a, b) => a.y - b.y || a.x0 - b.x0), filas = [];
    xs.forEach((i) => { const f = filas.find((r) => Math.abs(r.y - i.y) <= Math.max(2.2, i.h * (ocr ? 0.5 : 0.3))); if (f) f.xs.push(i); else filas.push({ y: i.y, xs: [i] }); });
    const out = [];
    filas.forEach((f) => { let u = null; f.xs.sort((a, b) => a.x0 - b.x0).forEach((i) => { if (u && i.x0 - u.x1 < i.h * 0.62) { u.s += ` ${i.s}`; u.x1 = i.x1; } else { u = { ...i, y: f.y }; out.push(u); } }); });
    return out;
  }
  // Renglones de la descripción: el banco la parte cada 9 caracteres. Un número de 9 dígitos que sigue en el renglón de abajo
  // con 1 a 3 dígitos es el mismo número («154135931» + «0 Y» = 1541359310).
  function unir(rs) {
    let t = '';
    rs.forEach((r, i) => {
      const sigue = i && /^\d{9}$/.test(rs[i - 1].trim()), s = sigue ? r.trim().replace(/^[oO](?=\s?[yY]?$)/, '0') : r.trim(); // el OCR lee el cero como «o»
      t += sigue && /^\d{1,3}(\D|$)/.test(s) ? s : `${i ? ' ' : ''}${s}`;
    });
    return t.replace(/(\d)(?=[A-Z])/g, '$1 ').replace(/\s+/g, ' ').trim();
  }
  // Números de factura de la descripción; «CUENTA 959163» (cuenta del cliente con el proveedor) no es factura.
  function facturas(desc) {
    const t = String(desc || '').toUpperCase().replace(/\b(CUENTA|CTA|NIT|LOTE|CODIGO|CLIENTE)\.?\s*(NO\.?|#)?\s*\d+/g, ' ');
    const k = t.search(/\b(FAC|FACT|FACTS|FACS|FACTURA|FACTURAS|NO|NOS)\b/), cola = k >= 0 ? t.slice(k) : t;
    const xs = cola.match(k >= 0 ? /\b\d{2,12}\b/g : /\b\d{6,12}\b/g) || [];
    return [...new Set(xs.map((x) => x.replace(/^0+(?=\d)/, '')))];
  }
  const COLS = [['no', /^no$/], ['cuenta', /^cuenta$/], ['id', /^id$/], ['nombre', /^(false|nombre|beneficiario|titular)/], ['desc', /^(descripcion|concepto)$/], ['estatus', /^(estatus|estado)$/],
    ['monto', /^(monto|valor)$/], ['oper', /^operacion$/], ['fact', /^facturas?$/], ['aut', /^autorizacion$/]];

  function interpretar(paginas, ocr) {
    const r = { empresa: '', convenio: '', tipo_convenio: '', usuario_creador: '', cuenta_debitar: '', lote: '', operaciones: null, monto_total: null, fecha: null, fecha_creacion: null, fecha_aplicacion: null, lineas: [], debito: null };
    paginas.forEach((its) => {
      const xs = juntar(its, ocr);
      const dato = (re) => {
        const e = xs.find((x) => re.test(norm(x.s))); if (!e) return '';
        const m = String(e.s).match(/^[^:]+:\s*(\S.*)$/); if (m) return m[1];
        return xs.filter((x) => x !== e && Math.abs(x.y - e.y) < e.h * 0.75 && x.x0 > e.x1 - 2 && x.x0 - e.x1 < e.h * 16).sort((a, b) => a.x0 - b.x0)[0]?.s || '';
      };
      if (!r.lote) {
        r.empresa = dato(/^nombre de la empresa/) || r.empresa; r.lote = dato(/^no de lote/).replace(/\s/g, ''); r.usuario_creador = dato(/^usuario creador/); r.operaciones = parseInt(dato(/^operaciones/), 10) || null;
        r.convenio = dato(/^nombre del convenio/); r.tipo_convenio = dato(/^tipo (de )?convenio/); const mt = dato(/^monto total/), mo = `${mt} ${dato(/^moneda/)}`; r.monto_total = numero(mt); r.moneda = /\$|USD|DOL/i.test(mo) ? 'USD' : /\bQ|GTQ|QUETZ/i.test(mo) ? 'GTQ' : null; r.cuenta_debitar = dato(/^cuenta a debitar/).replace(/[^\d-]/g, '');
        const fa = fechaHora(dato(/^fecha de aplicacion/)), fc = fechaHora(dato(/^fecha de creacion/));
        if (fa) { r.fecha = fa.fecha; r.fecha_aplicacion = fa.hora; } if (fc) { r.fecha_creacion = fc.hora; r.fecha = r.fecha || fc.fecha; }
      }
      // Encabezado de la tabla: la fila que trae «Cuenta», «Monto» y «Estatus».
      const cab = xs.find((x) => /^(estatus|estado)$/.test(norm(x.s)) && xs.some((z) => Math.abs(z.y - x.y) < x.h && /^(monto|valor)$/.test(norm(z.s))));
      const col = {}; let tope = cab ? cab.y + cab.h * 0.6 : 0;
      if (cab) xs.filter((x) => Math.abs(x.y - cab.y) < cab.h * 0.8).forEach((x) => { const c = COLS.find(([k, re]) => !col[k] && re.test(norm(x.s))); if (c) col[c[0]] = (x.x0 + x.x1) / 2; });
      else {
        // Encabezado ilegible (letras blancas en una fotografía): las columnas se ubican por la cuenta y el monto del primer pago.
        const p = xs.filter((x) => /^[\d,]+\.\d{2}$/.test(x.s.trim())).map((x) => ({ x, c: xs.find((z) => /^\d{6,}$/.test(z.s.trim()) && z.x1 < x.x0 && Math.abs(z.y - x.y) < x.h) }))
          .filter(({ x, c }) => c && xs.some((z) => Math.abs(z.y - x.y) < x.h && z.x0 > x.x1 && /^(cre|deb)/.test(norm(z.s)))).sort((q, z) => q.x.y - z.x.y)[0]; if (!p) return;
        const a = (p.c.x0 + p.c.x1) / 2, e = ((p.x.x0 + p.x.x1) / 2 - a) / 265;
        Object.entries({ no: -43, cuenta: 0, id: 42, nombre: 88, desc: 148, estatus: 208, monto: 265, oper: 319, fact: 379, aut: 436 }).forEach(([n, d]) => { col[n] = a + d * e; }); tope = p.x.y - p.x.h;
      }
      const cs = Object.entries(col).sort((a, b) => a[1] - b[1]); if (cs.length < 5) return;
      const paso = (cs[cs.length - 1][1] - cs[0][1]) / (cs.length - 1);
      const de = (x) => { const c = (x.x0 + x.x1) / 2; const m = cs.reduce((a, b) => (Math.abs(b[1] - c) < Math.abs(a[1] - c) ? b : a)); return Math.abs(m[1] - c) < paso * 0.95 ? m[0] : null; };
      const cuerpo = xs.filter((x) => x.y > tope).map((x) => ({ ...x, k: de(x) })).filter((x) => x.k);
      // Cada renglón empieza donde está su monto (o su número).
      const ini = cuerpo.filter((x) => x.k === 'monto' && numero(x.s) != null && /\d[.,]\d{2}$/.test(x.s.trim())).sort((a, b) => a.y - b.y);
      ini.forEach((m, i) => {
        const a = m.y - m.h * 0.6, b = ini[i + 1] ? ini[i + 1].y - m.h * 0.6 : Infinity, mios = cuerpo.filter((x) => x.y >= a && x.y < b).sort((p, q) => p.y - q.y || p.x0 - q.x0);
        const t = (k) => mios.filter((x) => x.k === k).map((x) => x.s.trim()), uno = (k) => t(k).join(' ');
        const monto = numero(m.s), oper = norm(uno('oper'));
        if (/^deb/.test(oper)) { r.debito = { cuenta: uno('cuenta').replace(/[^\d-]/g, ''), monto }; return; }
        const desc = unir(t('desc')), est = uno('estatus'), ne = norm(est), num = parseInt(uno('aut').replace(/\D/g, ''), 10);
        r.lineas.push({ cuenta: uno('cuenta').replace(/[^\d-]/g, ''), identificador: uno('id') === '0' ? '' : uno('id'), nombre: uno('nombre').replace(/\s+/g, ' '), descripcion: desc, estatus: est, monto,
          operada: !ne || (/\bok\b|exito|aplicad|operad|realizad|acreditad/.test(ne) && !/\bno\b|rechaz|error|fallid/.test(ne)), num_facturas: num > 0 && num < 1000 ? num : null, numeros: facturas(desc) });
      });
    });
    if (!r.cuenta_debitar && r.debito) r.cuenta_debitar = r.debito.cuenta;
    if (!r.monto_total && r.debito) r.monto_total = r.debito.monto;
    return r;
  }

  async function reconocer(lienzo, avance) {
    const T = await script(TESS, 'Tesseract');
    if (!obrero) { avance('Preparando la lectura de imágenes (la primera vez tarda un poco)…'); obrero = await T.createWorker('spa'); }
    avance('Leyendo la boleta escaneada…');
    const { data } = await obrero.recognize(lienzo);
    return (data.words || []).filter((w) => w.confidence > 20 && !/^[|_—\-[\]]+$/.test(w.text)).map((w) => ({ s: w.text, x0: w.bbox.x0, x1: w.bbox.x1, y: w.bbox.y1, h: Math.max(8, w.bbox.y1 - w.bbox.y0) }));
  }
  async function leer(file, avance = () => {}) {
    const paginas = []; let ocr = false;
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
      if (!pdfjs) { pdfjs = await import(`${PDFJS}pdf.min.mjs`); pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS}pdf.worker.min.mjs`; }
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise, n = Math.min(doc.numPages, 40);
      for (let i = 1; i <= n; i += 1) {
        const pg = await doc.getPage(i), v = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
        let its = tc.items.filter((x) => x.str?.trim()).map((x) => { const [x0, y] = v.convertToViewportPoint(x.transform[4], x.transform[5]); return { s: x.str.trim(), x0, x1: x0 + x.width, y, h: Math.hypot(x.transform[2], x.transform[3]) || 8 }; });
        if (its.length < 8 && i <= 10) {
          const e = Math.min(4, 2600 / Math.max(v.width, v.height)), vp = pg.getViewport({ scale: e }), c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
          await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; its = await reconocer(c, avance); ocr = true;
        }
        paginas.push(its);
      }
      doc.destroy();
    } else {
      const bmp = await createImageBitmap(file), k = Math.min(3, 2600 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
      c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
      paginas.push(await reconocer(c, avance)); ocr = true;
    }
    return { ...interpretar(paginas, ocr), ocr };
  }
  window.BOLETA_LECTOR = { leer, interpretar, facturas, unir, fechaHora, norm };
})();
