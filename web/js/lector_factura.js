// Lector de facturas en PDF o en foto (JPG, PNG): saca los datos de una factura FEL sin su XML.
//   1) El código QR de la FEL (autorización, NIT del emisor y monto), con jsQR.
//   2) El texto del PDF (pdf.js) o, si es una foto o un PDF escaneado, el texto leído con OCR (Tesseract, español).
//   3) Serie y número salen de la autorización (los primeros 8 caracteres y los 8 siguientes en hexadecimal).
// Devuelve los mismos campos que el lector de XML (numero_autorizacion, serie, numero, nit_emisor, nombre_emisor,
// fecha_emision, gran_total, iva, moneda) y cómo se leyeron. Todo ocurre en el navegador: el archivo no sale de él.
// leerDetalle() lee además todas las hojas y el detalle de productos (cantidad, código, descripción, precio, descuento,
// total, lote y vencimiento): ubica las columnas por su encabezado y las confirma con cantidad × precio − descuento = total.
(function () {
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
  const WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
  const JSQR = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js';
  const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  let pdfjs = null, ocrWorker = null;
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const script = (src, glob) => (window[glob] ? Promise.resolve(window[glob]) : new Promise((ok, mal) => {
    const s = document.createElement('script'); s.src = src; s.onload = () => ok(window[glob]); s.onerror = () => mal(new Error('No se pudo cargar el lector de facturas: revisa la conexión.')); document.head.appendChild(s);
  }));
  async function cargarPdfjs() { if (!pdfjs) { pdfjs = await import(PDFJS); pdfjs.GlobalWorkerOptions.workerSrc = WORKER; } return pdfjs; }

  // Primera hoja del PDF: su texto por renglones y la hoja dibujada (para el QR o el OCR).
  async function hojaPdf(file) {
    const lib = await cargarPdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const pg = await doc.getPage(1), v1 = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
    const items = tc.items.filter((i) => i.str.trim()).map((i) => ({ s: i.str, x: i.transform[4], y: v1.height - i.transform[5] }));
    items.sort((a, b) => a.y - b.y || a.x - b.x);
    const lineas = [];
    items.forEach((i) => { const l = lineas[lineas.length - 1]; if (l && Math.abs(l.y - i.y) < 3) l.p.push(i); else lineas.push({ y: i.y, p: [i] }); });
    const texto = lineas.map((l) => l.p.sort((a, b) => a.x - b.x).map((i) => i.s).join(' ')).join('\n');
    const escala = Math.min(3, 2200 / Math.max(v1.width, v1.height));
    const vp = pg.getViewport({ scale: escala }), c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: g, viewport: vp }).promise;
    return { texto, lienzo: c };
  }
  async function lienzoImagen(file) {
    const bmp = await createImageBitmap(file);
    const k = Math.min(2.5, 2400 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    return c;
  }
  // Copia en gris con el contraste estirado: las fotos con sombra o poca luz se leen mejor.
  function realzar(c) {
    const d = document.createElement('canvas'); d.width = c.width; d.height = c.height;
    const g = d.getContext('2d'); g.drawImage(c, 0, 0);
    const im = g.getImageData(0, 0, d.width, d.height), px = im.data, hist = new Array(256).fill(0);
    for (let i = 0; i < px.length; i += 4) { const v = Math.round(px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114); px[i] = v; hist[v] += 1; }
    const n = px.length / 4; let a = 0, lo = 0, hi = 255;
    for (let v = 0; v < 256; v++) { a += hist[v]; if (a > n * 0.02) { lo = v; break; } }
    a = 0; for (let v = 255; v >= 0; v--) { a += hist[v]; if (a > n * 0.02) { hi = v; break; } }
    const k = 255 / Math.max(1, hi - lo);
    for (let i = 0; i < px.length; i += 4) { const v = Math.max(0, Math.min(255, (px[i] - lo) * k)); px[i] = px[i + 1] = px[i + 2] = v; }
    g.putImageData(im, 0, 0);
    return d;
  }
  // El QR se busca en la hoja completa y, si no aparece, por cuadrantes (en una foto suele quedar pequeño).
  async function leerQr(c) {
    const jsQR = await script(JSQR, 'jsQR');
    const probar = (x, y, w, h) => { const d = c.getContext('2d').getImageData(x, y, w, h); const r = jsQR(d.data, d.width, d.height, { inversionAttempts: 'attemptBoth' }); return r?.data || null; };
    const W = c.width, H = c.height;
    return probar(0, 0, W, H) || probar(0, 0, W / 2, H / 2) || probar(W / 2, 0, W / 2, H / 2) || probar(0, H / 2, W / 2, H / 2) || probar(W / 2, H / 2, W / 2, H / 2);
  }
  async function ocr(c, avance) {
    const T = await script(TESS, 'Tesseract');
    if (!ocrWorker) { avance?.('Preparando la lectura de imágenes (la primera vez tarda un poco)…'); ocrWorker = await T.createWorker('spa'); }
    const { data } = await ocrWorker.recognize(c);
    return data?.text || '';
  }

  // ---------- Interpretación ----------
  const sinAcento = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const num = (s) => { const t = String(s || '').replace(/[^\d.,]/g, ''); if (!t) return null; const n = Number(/,\d{2}$/.test(t) && !/\.\d{2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '')); return Number.isFinite(n) ? n : null; };
  const MONTO = /(?:Q|US\$|\$)?\s*(\d{1,3}(?:[,\s]\d{3})*(?:\.\d{2})|\d+\.\d{2})/g;
  const montos = (l) => [...l.matchAll(MONTO)].map((m) => num(m[1].replace(/\s/g, ''))).filter((n) => n != null);
  const AUT = /[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}/;
  // propios: NIT y nombre de la empresa que recibe la factura (no son del emisor).
  function analizar(texto, qr, propios = {}) {
    const U = sinAcento(texto), lineas = U.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    const Q = String(qr || '');
    // OCR: los ceros suelen leerse como «O» dentro de la autorización.
    const autTxt = (U.replace(/(?<=[0-9A-F-])O|O(?=[0-9A-F-])/g, '0').match(AUT) || [])[0];
    const aut = ((Q.match(/numero=([0-9A-F-]{36})/i) || [])[1] || autTxt || '').toUpperCase() || null;
    const x = { numero_autorizacion: aut, fuente: [] };
    if (Q) x.fuente.push('QR');
    if (aut) { x.serie = aut.slice(0, 8); x.numero = String(parseInt(aut.slice(9, 13) + aut.slice(14, 18), 16)); }
    else {
      x.serie = (U.match(/SERIE[:\s#]*([A-Z0-9]{1,10})/) || [])[1] || null;
      x.numero = (U.match(/(?:NUMERO|NO\.)\s*(?:DE\s*)?(?:DTE|FACTURA|DOCUMENTO)?[:\s#]*(\d{3,12})/) || [])[1] || null;
    }
    const limpio = (n) => String(n || '').toUpperCase().replace(/[^0-9K]/g, '');
    const propio = limpio(propios.nit), nomPropio = sinAcento(propios.nombre || '').replace(/[^A-Z]/g, '').slice(0, 10);
    const esPropio = (n) => !!propio && limpio(n) === propio;
    // NIT de cada renglón, en orden; el del receptor (la empresa) se descarta.
    const nits = [];
    // Acepta «NIT», «N.I.T.», «NIT Emisor», «NIT del vendedor» y el número con o sin guion o espacios.
    lineas.forEach((l, i) => { for (const m of l.replace(/N\.\s?I\.\s?T\.?/g, 'NIT').matchAll(/NIT\s*(?:DEL\s*)?(EMISOR|RECEPTOR|CLIENTE|COMPRADOR|VENDEDOR)?[:\s.#]*([0-9]{3,12}\s?-?\s?[0-9K])(?![0-9])/g)) nits.push({ i, nit: limpio(m[2]), rol: m[1] || '' }); });
    // Sin NIT de la empresa configurado: el NIT junto al nombre de la empresa también es del receptor.
    const conNombre = (i) => !!nomPropio && [lineas[i], lineas[i - 1]].some((l) => l && l.replace(/[^A-Z]/g, '').includes(nomPropio));
    nits.forEach((n) => { if (!n.rol && conNombre(n.i)) n.rol = 'RECEPTOR'; });
    const qrNit = limpio((Q.match(/emisor=([0-9Kk-]+)/i) || [])[1]);
    const elegido = (qrNit && !esPropio(qrNit) ? nits.find((n) => n.nit === qrNit) || { i: -1, nit: qrNit } : null)
      || nits.find((n) => /EMISOR|VENDEDOR/.test(n.rol) && !esPropio(n.nit)) || nits.find((n) => !/RECEPTOR|CLIENTE|COMPRADOR/.test(n.rol) && !esPropio(n.nit)) || null;
    x.nit_emisor = elegido?.nit || null;
    // Emisor: el renglón de letras antes de su NIT (después del NIT anterior), sin el nombre de la empresa.
    const iNit = elegido && elegido.i >= 0 ? elegido.i : lineas.findIndex((l) => /\bNIT\b/.test(l));
    const desde = elegido && elegido.i >= 0 ? Math.max(0, ...nits.filter((n) => n.i < elegido.i).map((n) => n.i + 1)) : 0;
    const cand = lineas.slice(desde, iNit > 0 ? iNit : 6).filter((l) => /[A-Z]{3}/.test(l) && !/FACTURA|DOCUMENTO TRIBUTARIO|ELECTRONIC|DTE|SERIE|NUMERO|AUTORIZACION|FECHA|CERTIFICADOR|SUJETO|CONTRIBUYENTE|PEQUENO|RECEPTOR|CLIENTE|NOMBRE DEL COMPRADOR/.test(l) && !(nomPropio && l.replace(/[^A-Z]/g, '').startsWith(nomPropio)));
    x.nombre_emisor = (cand.find((l) => /S\.?\s?A\.?|LIMITADA|LTDA|SOCIEDAD|AGENCIA|ALMACEN|TRANSPORT/.test(l)) || cand[0] || '').replace(/^NOMBRE( COMERCIAL)?[:\s]*/, '').slice(0, 120) || null;
    const f = U.match(/(\d{4})-(\d{2})-(\d{2})/) || (() => { const m = U.match(/\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})\b/); return m ? [m[0], m[3], m[2].padStart(2, '0'), m[1].padStart(2, '0')] : null; })();
    x.fecha_emision = f ? `${f[1]}-${f[2]}-${f[3]}` : null;
    x.moneda = /US\$|USD|DOLAR/.test(U) ? 'USD' : 'GTQ';
    // Total: el QR trae el monto; si no, el mayor monto de los renglones de «TOTAL» (sin «SUBTOTAL»).
    const qMonto = num((Q.match(/monto=([\d.,]+)/i) || [])[1]);
    // OCR suele leer «T0TAL»; sin renglón de total se toma el mayor monto del documento (marcado para revisar).
    const tot = lineas.filter((l) => /T[O0]TAL|GRAN\s*T|A PAGAR/.test(l) && !/SUB\s?T[O0]TAL|T[O0]TAL\s*(DE\s*)?(DESCUENTO|IMPUESTO|ITEMS|ARTICULOS|PRODUCTOS|UNIDADES)/.test(l)).flatMap(montos);
    const todos = lineas.flatMap(montos).filter((n) => n < 1e8);
    x.gran_total = r2(qMonto || (tot.length ? Math.max(...tot) : todos.length ? Math.max(...todos) : 0)) || null;
    if (!qMonto && !tot.length && x.gran_total) x.totalSupuesto = true;
    const ivas = lineas.filter((l) => /\bIVA\b/.test(l) && !/AFILIACION|SUJETO|REGIMEN|GENERAL/.test(l)).flatMap(montos).filter((n) => x.gran_total && n > 0 && n < x.gran_total * 0.2);
    if (ivas.length) x.iva = r2(Math.max(...ivas));
    else if (x.gran_total) { x.iva = r2(x.gran_total / 1.12 * 0.12); x.ivaEstimado = true; }
    if (x.gran_total) x.fuente.push('texto');
    return x;
  }

  async function leer(file, avance, propios = {}) {
    const esPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
    let texto = '', lienzo = null, comoOcr = false;
    if (esPdf) { const h = await hojaPdf(file); texto = h.texto; lienzo = h.lienzo; }
    else lienzo = await lienzoImagen(file);
    const claro = realzar(lienzo);
    let qr = null; try { qr = (await leerQr(lienzo)) || (await leerQr(claro)); } catch { /* sin QR */ }
    if (!esPdf || texto.replace(/\s/g, '').length < 40) {
      avance?.(`Leyendo ${file.name}…`); texto = await ocr(claro, avance); comoOcr = true;
      // Sin total con la copia realzada: se prueba con la original.
      if (!analizar(texto, qr, propios).gran_total) { const t2 = await ocr(lienzo, avance); if (analizar(t2, qr, propios).gran_total) texto = t2; }
    }
    const x = analizar(texto, qr, propios);
    return { ...x, archivo: file.name, ocr: comoOcr, texto: texto.slice(0, 4000), items: [] };
  }
  // Texto de cada hoja de un PDF (o de una foto), con OCR en las hojas escaneadas. Lo usan otros lectores (constancias).
  async function paginas(file, avance) {
    const esPdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
    if (!esPdf) { avance?.(`Leyendo ${file.name}…`); return [await ocr(realzar(await lienzoImagen(file)), avance)]; }
    const lib = await cargarPdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise, out = [];
    for (let n = 1; n <= Math.min(doc.numPages, 200); n++) {
      const pg = await doc.getPage(n), v1 = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
      // Celdas de una misma fila de tabla quedan en un renglón aunque estén centradas a distinta altura (tolerancia: media letra).
      const items = tc.items.filter((i) => i.str.trim()).map((i) => ({ s: i.str, x: i.transform[4], y: v1.height - i.transform[5], h: Math.abs(i.transform[3]) || i.height || 10 })).sort((a, b) => a.y - b.y || a.x - b.x);
      const lineas = [];
      items.forEach((i) => { const l = lineas[lineas.length - 1]; if (l && Math.abs(l.y - i.y) < Math.max(3, Math.min(l.h, i.h) * 0.45) && !l.p.some((p) => Math.abs(p.x - i.x) < 2)) l.p.push(i); else lineas.push({ y: i.y, h: i.h, p: [i] }); });
      let texto = lineas.map((l) => l.p.sort((a, b) => a.x - b.x).map((i) => i.s).join(' ')).join('\n');
      if (texto.replace(/\s/g, '').length < 40) {
        avance?.(`Leyendo la hoja ${n} de ${file.name}…`);
        const escala = Math.min(3, 2200 / Math.max(v1.width, v1.height)), vp = pg.getViewport({ scale: escala }), c = document.createElement('canvas');
        c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        await pg.render({ canvasContext: g, viewport: vp }).promise;
        texto = await ocr(realzar(c), avance);
      }
      out.push(texto);
    }
    return out;
  }
  // ---------- Detalle de productos ----------
  // Una palabra: { s, x0, x1, y0, y1 } en la escala de su hoja. Los textos del PDF y los del OCR llegan iguales.
  const COLS = [['lote', /^(LOTE|BATCH)/], ['vence', /^(VENCE|VENCIM|CADUCID|EXPIRA|F\.?VENC|VTO)/], ['cant', /^(CANT|CTD|QTY|UNIDADES$|UNDS?$)/], ['descto', /^(DESCUENTO|DESCTO|DCTO|DTO|DESC\.$)/],
    ['desc', /^(DESCRIP|PRODUCTO|DETALLE|ARTICULO|CONCEPTO|MERCADERIA)/], ['cod', /^(COD(IGO)?\b|SKU|REF(ERENCIA)?\b)/], ['um', /^(U\/?M$|MEDIDA|UNIDAD$|PRESENTACION)/], ['precio', /^(PRECIO|UNITARIO|UNIT\b|P\/?\.?\s?U|P\.?UNIT|C\/?U$)/],
    ['imp', /^(IMPUESTO|IVA)/], ['total', /^(TOTAL|IMPORTE|MONTO|SUBTOTAL|SUB-TOTAL|VALOR)/]];
  const limpia = (t) => sinAcento(t).replace(/^[^A-Z0-9]+|[^A-Z0-9.]+$/g, '');
  const tipoCol = (t) => (COLS.find(([, re]) => re.test(limpia(t))) || [])[0] || null;
  const FIN_TABLA = /^(SUB\s?-?TOTAL|T[O0]TAL(ES)?\b|GRAN\s?TOTAL|TOTAL A|SON:|\*?\s?(SUJETO|NO GENERA|NO RETENER|AGENTE)|CERTIFICADOR|DATOS DEL CERT|OBSERVACION|FORMA DE PAGO|GRACIAS|CANTIDAD EN LETRAS|TOTAL EN LETRAS|DESCUENTO\b.*\d)/;
  // Valores posibles de una cifra. El OCR cambia comas por puntos o los pierde: se ofrecen las lecturas y la cuenta del renglón decide.
  function cifras(t0) {
    let t = String(t0 || '').toUpperCase().replace(/^(GTQ|USD|US\$|Q\.?|\$)+/, '').replace(/[)(%*|]/g, '').replace(/[,.;:]+$/, '');
    if (!/\d/.test(t) || t.replace(/[\dOIL.,]/g, '')) return [];
    if (/[OIL]/.test(t) && (t.match(/\d/g) || []).length < (t.match(/[OIL]/g) || []).length) return [];
    t = t.replace(/O/g, '0').replace(/[IL]/g, '1');
    if (!/^[.,]?\d/.test(t)) return [];
    const k = Math.max(t.lastIndexOf('.'), t.lastIndexOf(',')), ent = (x) => x.replace(/[.,]/g, '');
    if (k < 0) return t.length > 9 ? [] : [[Number(t), 0]].concat(t.length > 3 ? [[Number(t) / 100, 2]] : []);
    const dec = t.length - k - 1, conDec = [Number(`${ent(t.slice(0, k)) || 0}.${ent(t.slice(k + 1)) || 0}`), 0];
    if (dec !== 3) return [conDec];
    const mil = [Number(ent(t)), 0];
    return t[k] === ',' ? [mil, [conDec[0], 1]] : [conDec, [mil[0], 1]];
  }
  const esDinero = (t) => /\d[.,]\d{2,6}\)?$/.test(t);
  const partir = (s, x0, x1, y0, y1, conf) => { // un texto del PDF trae varias palabras: se reparten a lo ancho
    const out = [], n = s.length || 1, re = /\S+/g; let m;
    while ((m = re.exec(s))) out.push({ s: m[0], x0: x0 + (x1 - x0) * m.index / n, x1: x0 + (x1 - x0) * (m.index + m[0].length) / n, y0, y1, conf });
    return out;
  };
  function filasDe(palabras) {
    const ps = palabras.filter((p) => p.s.trim() && !/^[|_\-—=~.·]+$/.test(p.s)).map((p) => ({ ...p, c: (p.y0 + p.y1) / 2, h: Math.max(1, p.y1 - p.y0) })).sort((a, b) => a.c - b.c);
    const hs = ps.map((p) => p.h).sort((a, b) => a - b), alto = hs[Math.floor(hs.length / 2)] || 10, filas = [];
    ps.forEach((p) => { const f = filas[filas.length - 1]; if (f && p.c - f.c < alto * 0.55) { f.p.push(p); f.c = f.p.reduce((t, q) => t + q.c, 0) / f.p.length; } else filas.push({ c: p.c, p: [p] }); });
    filas.forEach((f) => { f.p.sort((a, b) => a.x0 - b.x0);
      // «35.» y «50» separados por el OCR son una sola cifra.
      f.p = f.p.reduce((l, p) => { const a = l[l.length - 1]; if (a && /^(Q\.?)?\d[\d,]*[.,]$/.test(a.s) && /^\d{2}$/.test(p.s) && p.x0 - a.x1 < alto * 0.8) l[l.length - 1] = { ...a, s: a.s + p.s, x1: p.x1 }; else l.push(p); return l; }, []); f.t = f.p.map((p) => p.s).join(' '); f.u = sinAcento(f.t).trim(); });
    return { filas, alto };
  }
  // Encabezado de la tabla: el renglón con más nombres de columna (y los de junto, cuando el título ocupa dos).
  function encabezado(filas, alto) {
    let mejor = null;
    filas.forEach((f, i) => {
      if (esDinero(f.p[f.p.length - 1].s)) return;
      const ts = new Set(f.p.map((p) => tipoCol(p.s)).filter(Boolean)), n = ts.size;
      if (n >= 2 && (ts.has('desc') || ts.has('cant')) && (ts.has('total') || ts.has('precio') || n >= 3) && (!mejor || n > mejor.n)) mejor = { i, n };
    });
    if (!mejor) return null;
    let a = mejor.i, b = mejor.i;
    const suma = (k) => filas[k] && !filas[k].p.some((p) => esDinero(p.s)) && filas[k].p.filter((p) => tipoCol(p.s) || /^\(?(Q|CON|SIN|OTROS|NO\.?|#|B\/S|DE|LA|GTQ|USD)\)?$/i.test(p.s)).length >= Math.ceil(filas[k].p.length * 0.6);
    while (a > 0 && filas[a].c - filas[a - 1].c < alto * 1.9 && suma(a - 1)) a--;
    while (b < filas.length - 1 && filas[b + 1].c - filas[b].c < alto * 1.9 && suma(b + 1)) b++;
    const ps = filas.slice(a, b + 1).flatMap((f) => f.p), cols = [];
    ps.forEach((p) => {
      let t = tipoCol(p.s); if (!t) return;
      const junto = (q) => q !== p && q.x0 - p.x1 < alto * 1.2 && q.x1 > p.x0 - alto * 0.5 && Math.abs(q.c - p.c) < alto * 2;
      if (/^VALOR/.test(limpia(p.s)) && ps.some((q) => junto(q) && tipoCol(q.s) === 'precio')) t = 'precio';
      if (/^IVA/.test(limpia(p.s)) && ps.some((q) => /^(CON|SIN|INCLUIDO)$/.test(limpia(q.s)) && Math.abs(q.c - p.c) < alto)) return;
      const ya = cols.find((c) => c.t === t && p.x0 - c.x1 < alto * 1.5 && c.x0 - p.x1 < alto * 1.5);
      if (ya) { ya.x0 = Math.min(ya.x0, p.x0); ya.x1 = Math.max(ya.x1, p.x1); } else cols.push({ t, x0: p.x0, x1: p.x1 });
    });
    return { a, b, cols: cols.sort((x, y) => x.x0 - y.x0) };
  }
  const lejos = (p, c) => Math.max(0, c.x0 - p.x1, p.x0 - c.x1);
  const columna = (p, cols) => cols.reduce((m, c) => { const d = lejos(p, c); return !m || d < m.d || (d === m.d && Math.abs(c.x0 + c.x1 - p.x0 - p.x1) < Math.abs(m.c.x0 + m.c.x1 - p.x0 - p.x1)) ? { c, d } : m; }, null);
  // Celdas de un renglón: palabras a distancia de un espacio. Cada celda va a la columna que más cubre o a la más cercana.
  function celdas(f, cols, alto) {
    const cs = []; f.p.forEach((p) => { const c = cs[cs.length - 1]; if (c && p.x0 - c.x1 < alto * 0.62) { c.p.push(p); c.x1 = Math.max(c.x1, p.x1); } else cs.push({ x0: p.x0, x1: p.x1, p: [p] }); });
    const m = new Map(), dentro = (c, k) => Math.min(c.x1, k.x1) - Math.max(c.x0, k.x0);
    cs.forEach((c) => {
      const cub = cols.filter((k) => dentro(c, k) > 0);
      const varias = cub.length > 1 && cub.filter((k) => dentro(c, k) > (k.x1 - k.x0) * 0.5).length > 1;
      const k = varias ? null : cub.sort((a, b) => dentro(c, b) - dentro(c, a))[0] || columna(c, cols)?.c;
      c.p.forEach((p) => { let q = k || columna(p, cols)?.c; if (q?.t === 'cod' && varias && !/\d/.test(p.s)) q = cols.find((z) => z.t === 'desc') || q; m.set(p, q || null); });
    });
    return m;
  }
  const MESES3 = { ENE: 1, FEB: 2, MAR: 3, ABR: 4, MAY: 5, JUN: 6, JUL: 7, AGO: 8, SEP: 9, OCT: 10, NOV: 11, DIC: 12, JAN: 1, APR: 4, AUG: 8, DEC: 12 };
  // Vencimiento: 31/12/2028, 2028-12-31, 12/2028 o DIC-28 (sin día: el último del mes).
  function fechaVence(t) {
    const s = sinAcento(t); let m, y, mm, d;
    if ((m = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) [, y, mm, d] = m;
    else if ((m = s.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})/))) [, d, mm, y] = m;
    else if ((m = s.match(/\b(\d{1,2})[-/.](\d{4})\b/))) [, mm, y] = m;
    else if ((m = s.match(/\b([A-Z]{3})[A-Z]*[-/. ](\d{4}|\d{2})\b/)) && MESES3[m[1]]) { mm = MESES3[m[1]]; y = m[2]; }
    else return null;
    y = Number(y) < 100 ? 2000 + Number(y) : Number(y); mm = Number(mm);
    if (mm < 1 || mm > 12 || y < 2000 || y > 2100) return null;
    const ult = new Date(Date.UTC(y, mm, 0)).getUTCDate(), dd = d ? Number(d) : ult;
    return dd >= 1 && dd <= ult ? `${y}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}` : null;
  }
  // Un renglón de producto: las cifras que cumplen cantidad × precio − descuento = total; la posición de las columnas desempata.
  function renglon(f, cols, alto) {
    const conCols = cols.length > 0, tipo = conCols ? celdas(f, cols, alto) : new Map();
    const de = (p) => tipo.get(p)?.t || null;
    const cand = f.p.map((p) => ({ p, v: /^\d{6,}$/.test(p.s) || ['lote', 'vence', 'cod'].includes(de(p)) ? [] : cifras(p.s) })).filter((x) => x.v.length);
    if (!cand.length) return null;
    const din = cand.filter((x) => esDinero(x.p.s));
    let mejor = null;
    const pto = (x, t) => (!conCols ? 0 : de(x.p) === t ? 3 : ['cant', 'precio', 'descto', 'total', 'imp'].includes(de(x.p)) ? -1.5 : -0.5);
    const probar = (c, pr, d, t) => {
      const neto = c.n * pr.n - (d ? d.n : 0), tol = Math.max(0.03, Math.min(c.n * 0.0056, t.n * 0.01));
      if (c.n <= 0 || pr.n <= 0 || t.n <= 0 || Math.abs(neto - t.n) > tol || (d && !(d.n > 0))) return;
      let s = pto(c, 'cant') + pto(pr, 'precio') + pto(t, 'total') + (d ? pto(d, 'descto') : 0) - (c.pena + pr.pena + t.pena + (d?.pena || 0)) * 0.8;
      if (t.p.x0 > pr.p.x0) s += 1.5; if (t.p.x0 > c.p.x0) s += 1; if (c.p.x0 < pr.p.x0) s += 0.5;
      if (esDinero(t.p.s)) s += 1; if (esDinero(pr.p.s)) s += 0.7; if (d) s += 0.6;
      if (/[.,]\d{2}$/.test(c.p.s) && c.n > 20 && c.n === Math.round(t.n * 100) / 100) s -= 2;
      if (conCols && s < 3) return;
      if (!mejor || s > mejor.s) mejor = { s, c, pr, d, t };
    };
    const ops = cand.flatMap((x) => x.v.map(([n, pena]) => ({ p: x.p, n, pena })));
    if (ops.length <= 24) for (const c of ops) for (const pr of ops) { if (pr.p === c.p) continue; for (const t of ops) { if (t.p === c.p || t.p === pr.p) continue; probar(c, pr, null, t); for (const d of ops) if (d.p !== c.p && d.p !== pr.p && d.p !== t.p && d.n > 0) probar(c, pr, d, t); } }
    let r;
    if (mejor) r = { cantidad: mejor.c.n, precio_unitario: mejor.pr.n, descuento: mejor.d ? mejor.d.n : 0, total: mejor.t.n, usados: [mejor.c.p, mejor.pr.p, mejor.t.p, mejor.d?.p], duda: false };
    else {
      if (!conCols || !din.length) return null;
      const val = (t) => { const x = cand.filter((y) => de(y.p) === t); return x.length ? { n: x[x.length - 1].v[0][0], p: x[x.length - 1].p } : null; };
      const t = val('total'), pr = val('precio'), c = val('cant');
      if (!t && !pr) return null;
      const tt = t?.n || (pr.n * (c?.n || 1)), cc = c?.n || (pr?.n && Math.abs(tt / pr.n - Math.round(tt / pr.n)) < 0.01 ? Math.round(tt / pr.n) : 1);
      r = { cantidad: cc, precio_unitario: pr?.n || tt / (cc || 1), descuento: 0, total: tt, usados: [t?.p, pr?.p, c?.p], duda: true };
      // Solo una cifra mal leída: se recalcula con las otras dos.
      if (t && c && !pr) { r.precio_unitario = tt / cc; r.duda = false; }
    }
    const izq = r.usados.filter(Boolean), texto = [], codigos = [], lote = [], vence = [];
    const finDesc = cols.find((c) => c.t === 'desc');
    f.p.forEach((p, i) => {
      if (izq.includes(p)) return; const t = de(p), s = p.s;
      if (t === 'imp' || /^I\.?V\.?A\.?$/i.test(s)) return;
      // Vecinos que se colaron en otra columna: el código y el lote llevan número; lo demás es descripción.
      if (t === 'lote') { const sig = f.p.slice(i + 1).some((q) => de(q) === 'lote' && /\d/.test(q.s)); return sig || (!/\d/.test(s) && f.p.some((q) => q !== p && de(q) === 'lote')) ? texto.push(s) : lote.push(s); } if (t === 'vence') return vence.push(s);
      if (t === 'cod' && !/\d/.test(s) && f.p.some((q) => q !== p && de(q) === 'cod' && /\d/.test(q.s))) return texto.push(s);
      if (t === 'cod' || /^\d{6,14}$/.test(s)) return codigos.push(s.replace(/[|,;]+$/, ''));
      if (esDinero(s) && cifras(s).length && (!finDesc || p.x0 > finDesc.x1)) return;
      if (/^(BIEN|SERVICIO|B|S)$/i.test(s) && i < 4) return;
      if (/^(Q\.?|\$|GTQ|USD)$/i.test(s)) return;
      if (/^#?\d{1,3}[.)]?$/.test(s) && i === 0) return; // número de línea
      if (t === 'um' && /^(UND?|UNIDAD|UNI|CAJA|CJ|KG|LB|GAL|PZA?|PAR|DOC|LT|SERV?|EA)\.?$/i.test(s)) { r.medida = s; return; }
      texto.push(s);
    });
    return { ...r, usados: undefined, texto: texto.join(' '), codigos, lote: lote.join(' '), vence: vence.join(' '), c: f.c };
  }
  // «Lote: A123 Vence: 12/2028» dentro de la descripción.
  function loteDe(d0) {
    let d = String(d0 || ''), lote = '', vence = null;
    const mv = d.match(/(?:F\.?\s?VENC\w*|VENCE|VENCIMIENTO|VTO|CADUCA|EXP)\.?\s*[:.]?\s*((?:\d{1,4}[-/.]){1,2}\d{2,4}|[A-Za-z]{3,10}[-/. ]\d{2,4})/i);
    if (mv && fechaVence(mv[1])) { vence = fechaVence(mv[1]); d = d.replace(mv[0], ' '); }
    const ml = d.match(/\b(?:LOTE|BATCH|LOT)\b\.?\s*[:#.]?\s*([A-Z0-9][A-Z0-9\-/]{1,24})/i);
    if (ml && /\d/.test(ml[1])) { lote = ml[1].toUpperCase(); d = d.replace(ml[0], ' '); }
    return { descripcion: d.replace(/\s+/g, ' ').trim(), lote, vence };
  }
  // hojas: listas de palabras. total: el gran total de la factura, para comprobar la suma.
  function detalle(hojas, total = null) {
    const items = []; let cols = [];
    hojas.forEach((palabras) => {
      const { filas, alto } = filasDe(palabras), e = encabezado(filas, alto), antes = items.length;
      if (e) cols = e.cols;
      const sueltas = []; let fin = filas.length;
      for (let i = e ? e.b + 1 : 0; i < filas.length; i++) {
        const f = filas[i];
        if (e && FIN_TABLA.test(f.u)) { fin = i; break; }
        if (!e && FIN_TABLA.test(f.u)) continue;
        const r = renglon(f, e || cols.length ? cols : [], alto);
        if (r && (/[A-Z]{2}/i.test(r.texto) || r.codigos.length || (e && !r.duda)) && !(total && r.total > total * 1.5) && !/^(IVA|NIT|TEL|FECHA)\b/.test(sinAcento(r.texto))) items.push(r);
        else if (e && !f.p.some((p) => esDinero(p.s)) && /[A-Z0-9]{2}/.test(f.u) && f.u.length < 140 && !/^(PAGINA|PAG\.?|HOJA)\b/.test(f.u)) { const k = celdas(f, cols, alto), p = f.p.filter((q) => k.get(q)?.t !== 'imp' && !/^IVA$/i.test(q.s) && !(/^[\d.,]+$/.test(q.s) && ['total', 'precio', 'descto', 'cant'].includes(k.get(q)?.t))); if (p.length) sueltas.push({ ...f, p }); }
      }
      // Renglones sin cifras: continúan la descripción del producto más cercano (arriba, o abajo cuando la fila va centrada).
      const mios = items.slice(antes);
      sueltas.forEach((f) => {
        const cerca = mios.reduce((m, x) => { const d = Math.abs(x.c - f.c) + (x.c > f.c ? alto * 0.35 : 0); return !m || d < m.d ? { x, d } : m; }, null);
        if (!cerca || cerca.d > alto * 5) return; (cerca.x.c > f.c ? (cerca.x.pre = cerca.x.pre || []) : (cerca.x.post = cerca.x.post || [])).push(f.p.filter((p) => !/^#?\d{1,3}$/.test(p.s) || f.p.length > 1).map((p) => p.s).join(' '));
      });
    });
    return items.map((r, i) => {
      let d = [...(r.pre || []), r.texto, ...(r.post || [])].join(' ').replace(/\s+/g, ' ').trim(), lote = r.lote, vence = fechaVence(r.vence || '');
      const codigos = [...r.codigos];
      const lv = loteDe(d); lote = lote || lv.lote; vence = vence || lv.vence; d = lv.descripcion;
      // «CÓDIGO|DESCRIPCIÓN», como lo escriben algunos certificadores.
      const pz = d.split('|').map((x) => x.trim()).filter(Boolean); if (pz.length > 1 && /\d/.test(pz[0]) && !/\s/.test(pz[0])) { codigos.unshift(pz[0]); d = pz.slice(1).join(' '); }
      d = d.replace(/[|_]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s\-–:;,.*]+|[\s\-–:;,*]+$/g, '').toUpperCase();
      const pri = d.split(' ')[0]; if (/\d/.test(pri) && /^[A-Z0-9][A-Z0-9\-./]{3,}$/.test(pri) && !/^\d+(MG|ML|G|KG|LB|OZ|MM|CM|L|M|W|V)$/.test(pri) && d.includes(' ')) codigos.push(pri);
      return { linea: i + 1, tipo: 'Bien', cantidad: r.cantidad, medida: r.medida || '', descripcion: d, codigo: codigos[0] || '', codigos: [...new Set(codigos.map((x) => x.toUpperCase()))], precio_unitario: Math.round(r.precio_unitario * 1e6) / 1e6, descuento: r2(r.descuento), total: r2(r.total), lote: (lote || '').toUpperCase().replace(/^[^A-Z0-9]+|[^A-Z0-9]+$/g, ''), vence, duda: r.duda };
    });
  }
  const sumaDe = (its) => r2(its.reduce((t, i) => t + i.total, 0));
  // ¿Cuadra con el total? Con IVA incluido, sin IVA (×1.12) o con un descuento general. Entre dos lecturas gana la que cuadra.
  function cuadre(its, total) { const s = sumaDe(its), tol = Math.max(0.05, its.length * 0.02); if (!its.length || !total) return ''; if (Math.abs(s - total) <= tol) return 'SI'; return Math.abs(s * 1.12 - total) <= Math.max(0.1, its.length * 0.03) ? 'SIN IVA' : ''; }
  const nota = (its, total) => (cuadre(its, total) ? 1000 : 0) + its.length * 2 - its.filter((i) => i.duda).length * 1.5 - (total ? Math.min(20, Math.abs(sumaDe(its) - total) / total * 20) : 0);

  // OCR con la posición de cada palabra, enderezando la inclinación de la foto.
  async function ocrPalabras(c, avance, modo) {
    const T = await script(TESS, 'Tesseract');
    if (!ocrWorker) { avance?.('Preparando la lectura de imágenes (la primera vez tarda un poco)…'); ocrWorker = await T.createWorker('spa'); }
    await ocrWorker.setParameters({ tessedit_pageseg_mode: modo, preserve_interword_spaces: '1' });
    let data; try { ({ data } = await ocrWorker.recognize(c)); } finally { await ocrWorker.setParameters({ tessedit_pageseg_mode: '3', preserve_interword_spaces: '0' }); }
    const pend = (data.lines || []).filter((l) => l.baseline && l.baseline.x1 - l.baseline.x0 > c.width * 0.15).map((l) => (l.baseline.y1 - l.baseline.y0) / (l.baseline.x1 - l.baseline.x0)).sort((a, b) => a - b);
    const m = pend.length > 2 ? pend[Math.floor(pend.length / 2)] : 0;
    const ps = (data.words || []).filter((w) => w.confidence > 12 && w.text.trim()).map((w) => { const dy = Math.abs(m) < 0.2 ? m * (w.bbox.x0 + w.bbox.x1) / 2 : 0; return { s: w.text.trim(), x0: w.bbox.x0, x1: w.bbox.x1, y0: w.bbox.y0 - dy, y1: w.bbox.y1 - dy, conf: w.confidence }; });
    // Foto tomada de lado: las palabras salen más altas que anchas. El sentido de la lectura dice hacia dónde girarla.
    const largas = (data.words || []).filter((w) => w.confidence > 50 && w.text.trim().length > 3), altas = largas.filter((w) => w.bbox.y1 - w.bbox.y0 > (w.bbox.x1 - w.bbox.x0) * 1.3);
    let giro = 0;
    if (altas.length > 5 && altas.length > largas.length * 0.5) { let baja = 0; (data.lines || []).forEach((l) => (l.words || []).forEach((w, i, a) => { if (i) baja += Math.sign(w.bbox.y0 - a[i - 1].bbox.y0); })); giro = baja > 0 ? 270 : 90; }
    return { giro, texto: data.text || '', palabras: ps, conf: data.confidence || 0, pend: m };
  }
  // Foto derecha y sin las rayas de la tabla: el OCR confunde los bordes de las celdas con letras.
  function sinRayas(c0, pend) {
    let c = c0;
    if (Math.abs(pend) > 0.002 && Math.abs(pend) < 0.2) { c = document.createElement('canvas'); c.width = c0.width; c.height = c0.height; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.translate(c.width / 2, c.height / 2); x.rotate(-Math.atan(pend)); x.drawImage(c0, -c.width / 2, -c.height / 2); }
    const d = document.createElement('canvas'), W = d.width = c.width, H = d.height = c.height, g = d.getContext('2d'); g.drawImage(c, 0, 0);
    const im = g.getImageData(0, 0, W, H), px = im.data, N = W * H, gris = new Uint8Array(N), osc = new Uint8Array(N);
    for (let i = 0; i < N; i++) gris[i] = px[i * 4];
    // Umbral local (media de la zona): la sombra de la foto no cuenta como tinta.
    const S = new Float64Array((W + 1) * (H + 1)), R = Math.round(Math.max(W, H) / 60);
    for (let y = 0; y < H; y++) { let a = 0; for (let x = 0; x < W; x++) { a += gris[y * W + x]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + a; } }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - R), x1 = Math.min(W, x + R), y0 = Math.max(0, y - R), y1 = Math.min(H, y + R), n = (x1 - x0) * (y1 - y0);
      const med = (S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0]) / n, i = y * W + x;
      osc[i] = gris[i] < med * 0.86 ? 1 : 0; const v = Math.max(0, Math.min(255, 255 - (med - gris[i]) * 255 / Math.max(60, med * 0.72))); px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = v;
    }
    const borra = new Uint8Array(N), LH = Math.round(W * 0.05), LV = Math.round(H * 0.028);
    for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x <= W; x++) { if (x < W && osc[y * W + x]) n++; else { if (n >= LH) for (let k = x - n; k < x; k++) borra[y * W + k] = 1; n = 0; } } }
    for (let x = 0; x < W; x++) { let n = 0; for (let y = 0; y <= H; y++) { if (y < H && osc[y * W + x]) n++; else { if (n >= LV) for (let k = y - n; k < y; k++) borra[k * W + x] = 1; n = 0; } } }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (borra[y * W + x]) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const u = x + b, z = y + a; if (u >= 0 && z >= 0 && u < W && z < H) { const i = (z * W + u) * 4; px[i] = px[i + 1] = px[i + 2] = 255; } }
    g.putImageData(im, 0, 0); return d;
  }
  function girar(c, g) {
    const d = document.createElement('canvas'), de = g % 180 !== 0; d.width = de ? c.height : c.width; d.height = de ? c.width : c.height;
    const x = d.getContext('2d'); x.translate(d.width / 2, d.height / 2); x.rotate(g * Math.PI / 180); x.drawImage(c, -c.width / 2, -c.height / 2); return d;
  }
  // Hojas de un archivo: { lienzo, palabras | null, texto }. Hasta 12 hojas por PDF.
  async function hojasDe(file, avance) {
    if (!(/\.pdf$/i.test(file.name) || file.type === 'application/pdf')) return [{ lienzo: await lienzoImagen(file), palabras: null, texto: '' }];
    const lib = await cargarPdfjs(), doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise, out = [];
    for (let n = 1; n <= Math.min(doc.numPages, 12); n++) {
      if (doc.numPages > 1) avance?.(`Hoja ${n} de ${doc.numPages}…`);
      const pg = await doc.getPage(n), v1 = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
      const ps = tc.items.filter((i) => i.str.trim()).flatMap((i) => { const [x, y] = v1.convertToViewportPoint(i.transform[4], i.transform[5]), h = Math.hypot(i.transform[2], i.transform[3]) || 10; return partir(i.str, x, x + i.width, y - h * 0.8, y + h * 0.1, 100); });
      const esc = Math.min(3, 2400 / Math.max(v1.width, v1.height)), vp = pg.getViewport({ scale: esc }), c = document.createElement('canvas');
      c.width = Math.round(vp.width); c.height = Math.round(vp.height); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      await pg.render({ canvasContext: g, viewport: vp }).promise;
      const conTexto = ps.reduce((t, p) => t + p.s.length, 0) >= 40;
      out.push({ lienzo: c, palabras: conTexto ? ps : null, texto: conTexto ? filasDe(ps).filas.map((f) => f.t).join('\n') : '' });
    }
    return out;
  }
  // Vista para revisar la factura junto a lo leído.
  function vista(c) { const k = Math.min(1, 1500 / Math.max(c.width, c.height)), d = document.createElement('canvas'); d.width = Math.round(c.width * k); d.height = Math.round(c.height * k); d.getContext('2d').drawImage(c, 0, 0, d.width, d.height); return d.toDataURL('image/jpeg', 0.82); }

  // Maestro y detalle de una factura en PDF o fotos. Varios archivos son hojas de la misma factura.
  async function leerDetalle(files, avance, propios = {}) {
    const hojas = []; let qr = null, comoOcr = false;
    for (const f of [files].flat()) hojas.push(...await hojasDe(f, avance));
    for (const [k, h] of hojas.entries()) {
      h.claro = realzar(h.lienzo);
      if (!h.palabras) {
        comoOcr = true; avance?.(hojas.length > 1 ? `Leyendo la hoja ${k + 1} de ${hojas.length}…` : 'Leyendo la factura…');
        let o = await ocrPalabras(h.claro, avance, '3');
        if (o.giro) { h.lienzo = girar(h.lienzo, o.giro); h.claro = girar(h.claro, o.giro); o = await ocrPalabras(h.claro, avance, '3'); }
        else if (o.conf < 58 || o.palabras.length < 12) { // foto de lado o de cabeza
          const esc = Math.min(1, 1100 / Math.max(h.claro.width, h.claro.height)), ch = document.createElement('canvas'); ch.width = Math.round(h.claro.width * esc); ch.height = Math.round(h.claro.height * esc); ch.getContext('2d').drawImage(h.claro, 0, 0, ch.width, ch.height);
          let mejor = { g: 0, n: o.palabras.filter((p) => p.conf > 70 && p.s.length > 2).length };
          for (const g of [90, 270, 180]) { avance?.('Buscando la posición correcta de la foto…'); const r = await ocrPalabras(girar(ch, g), avance, '3'), n = r.palabras.filter((p) => p.conf > 70 && p.s.length > 2).length; if (n > mejor.n * 1.3) mejor = { g, n }; }
          if (mejor.g) { h.lienzo = girar(h.lienzo, mejor.g); h.claro = girar(h.claro, mejor.g); o = await ocrPalabras(h.claro, avance, '3'); }
        }
        h.palabras = o.palabras; h.texto = o.texto; h.ocr = true; h.conf = o.conf; h.pend = o.pend;
      }
      if (!qr) { try { qr = (await leerQr(h.lienzo)) || (await leerQr(h.claro)); } catch { /* sin QR */ } }
    }
    const unir = () => hojas.map((h) => h.texto).join('\n');
    let x = analizar(unir(), qr, propios), items = detalle(hojas.map((h) => h.palabras), x.gran_total);
    // La tabla no cuadra: se vuelve a leer como bloque uniforme y se queda la mejor lectura de cada hoja.
    if (comoOcr && (!cuadre(items, x.gran_total) || items.some((i) => i.duda))) {
      for (const modo of ['6', '4']) {
        avance?.('Comprobando el detalle de productos…');
        const otras = []; for (const h of hojas) { if (h.ocr && !h.limpio) h.limpio = sinRayas(h.claro, h.pend); otras.push(h.ocr ? await ocrPalabras(h.limpio, avance, modo) : h); }
        const x2 = analizar(otras.map((o) => o.texto).join('\n'), qr, propios), tot = x.totalSupuesto || !x.gran_total ? x2.gran_total || x.gran_total : x.gran_total;
        const it2 = detalle(otras.map((o) => o.palabras), tot);
        if (nota(it2, tot) > nota(items, x.gran_total)) { items = it2; if (x.totalSupuesto && x2.gran_total) { x.gran_total = x2.gran_total; x.totalSupuesto = x2.totalSupuesto; } }
        ['numero_autorizacion', 'serie', 'numero', 'nit_emisor', 'nombre_emisor', 'fecha_emision'].forEach((k) => { x[k] = x[k] || x2[k]; });
        if (x.totalSupuesto && !x2.totalSupuesto && x2.gran_total) { x.gran_total = x2.gran_total; x.totalSupuesto = false; }
        if (cuadre(items, x.gran_total) && !items.some((i) => i.duda)) break;
      }
    }
    // Sin renglón de total legible: la suma del detalle.
    if (items.length && x.totalSupuesto && !items.some((i) => i.duda) && sumaDe(items) >= x.gran_total) { x.gran_total = sumaDe(items); x.totalSupuesto = false; if (x.ivaEstimado) x.iva = r2(x.gran_total / 1.12 * 0.12); }
    // IVA escrito en los totales; si no está, el 12 % incluido.
    if (x.gran_total) { const iv = sinAcento(unir()).split(/\n+/).filter((l) => /^\W*(T[O0]TAL|I\.?V\.?A)/.test(l) && /\bI\.?V\.?A\b/.test(l)).flatMap((l) => montos(l.slice(l.search(/\bI\.?V\.?A\b/)))).filter((n) => n > 0 && n <= x.gran_total * 0.109); x.ivaEstimado = !iv.length; x.iva = iv.length ? r2(Math.max(...iv)) : r2(x.gran_total / 1.12 * 0.12); }
    const cu = cuadre(items, x.gran_total);
    if (cu === 'SIN IVA') items = items.map((i) => ({ ...i, precio_unitario: Math.round(i.precio_unitario * 1.12 * 1e6) / 1e6, descuento: r2(i.descuento * 1.12), total: r2(i.total * 1.12) }));
    return { ...x, ...emisorDe(unir(), x, propios), archivo: [files].flat().map((f) => f.name).join(', '), ocr: comoOcr, qr: !!qr, texto: unir().slice(0, 8000), items, cuadra: !!cu, sinIva: cu === 'SIN IVA', vistas: hojas.map((h) => vista(h.lienzo)) };
  }
  // Datos del emisor para darlo de alta como proveedor: dirección, teléfono, correo y régimen.
  function emisorDe(texto, x, propios) {
    const ls = texto.split(/\n+/).map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean), us = ls.map(sinAcento);
    const nitP = String(propios.nit || '').toUpperCase().replace(/[^0-9K]/g, '');
    // El bloque del emisor termina donde empiezan los datos de la empresa que compra.
    let fin = us.findIndex((l, i) => i > 1 && (/\b(RECEPTOR|CLIENTE|COMPRADOR|SENOR(ES)?|FACTURAR A|VENDIDO A)\b/.test(l) || (nitP.length > 4 && l.replace(/[^0-9K]/g, '').includes(nitP)) || /^CANT/.test(l)));
    if (fin < 0) fin = Math.min(us.length, 14);
    const zona = us.slice(0, fin), dir = zona.find((l) => /^(DIRECCION|DIR\.)/.test(l)) || zona.find((l) => /\b(AVENIDA|AVE?\.|CALLE|ZONA|KM\.?|KILOMETRO|CARRETERA|CALZADA|BOULEVARD|BLVD|COLONIA|LOTE \d|LOCAL \d|BODEGA \d|BARRIO|DIAGONAL)\b/.test(l) && !/CORREO|@/.test(l));
    const tel = (zona.join(' ').match(/(?:TEL(?:EFONOS?|S)?|PBX|CEL)\.?\s*[:.]?\s*((?:\+?\(?502\)?[\s-]?)?\d{4}[\s-]?\d{4}(?:\s*[/,y]\s*\d{4}[\s-]?\d{4})*)/i) || [])[1];
    const correo = (ls.slice(0, fin).join(' ').match(/[\w.+-]+@[\w-]+\.[\w.-]+/) || [])[0];
    return { direccion_emisor: (dir || '').replace(/^(DIRECCION|DIR\.)\s*(DEL EMISOR)?\s*[:.]?\s*/, '').replace(/\b(TEL|PBX|NIT)\b.*$/, '').trim().slice(0, 200) || null, telefono_emisor: tel ? tel.trim() : null, correo_emisor: correo ? correo.toLowerCase() : null, pequeno: /PEQUENO CONTRIBUYENTE|NO GENERA DERECHO A CREDITO/.test(sinAcento(texto)) };
  }
  window.LECTOR_FACTURA = { leer, leerDetalle, analizar, paginas, detalle, loteDe, vistas: async (files) => { const v = []; for (const f of files) v.push(...(await hojasDe(f)).map((h) => vista(h.lienzo))); return v; } };
})();
