// Lector de facturas en PDF o en foto (JPG, PNG): saca los datos de una factura FEL sin su XML.
//   1) El código QR de la FEL (autorización, NIT del emisor y monto), con jsQR.
//   2) El texto del PDF (pdf.js) o, si es una foto o un PDF escaneado, el texto leído con OCR (Tesseract, español).
//   3) Serie y número salen de la autorización (los primeros 8 caracteres y los 8 siguientes en hexadecimal).
// Devuelve los mismos campos que el lector de XML (numero_autorizacion, serie, numero, nit_emisor, nombre_emisor,
// fecha_emision, gran_total, iva, moneda) y cómo se leyeron. Todo ocurre en el navegador: el archivo no sale de él.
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
  window.LECTOR_FACTURA = { leer, analizar, paginas };
})();
