// Lector del inventario de activos fijos: convierte un Excel, CSV, PDF o una hoja escaneada en filas de activos.
//   1) Excel y CSV: cada hoja se lee como una matriz (SheetJS). 2) PDF con texto: los textos se ubican en la columna de su
//   encabezado (pdf.js). 3) PDF escaneado o foto: el texto se lee con OCR (Tesseract, español) y sigue el mismo camino.
// Las columnas se reconocen por su encabezado y el tipo de activo por su columna, el título del grupo, el código o la
// descripción. Todo ocurre en el navegador. La pantalla de revisión está en activos_fijos_importar.js.
(function () {
  const XLSXJS = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs';
  const WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
  const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  const script = (src, glob) => (window[glob] ? Promise.resolve(window[glob]) : new Promise((ok, mal) => {
    const s = document.createElement('script'); s.src = src; s.onload = () => ok(window[glob]); s.onerror = () => mal(new Error('No se pudo cargar el lector de archivos: revisa la conexión.')); document.head.appendChild(s);
  }));
  const norm = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

  // ---------- Valores ----------
  function numero(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    let t = String(v ?? '').trim(); if (!t || !/\d/.test(t) || /[A-PR-Z]{2,}/i.test(t.replace(/GTQ|QTZ|US|USD/gi, ''))) return null;
    const neg = /^\(.*\)$|^-|-$/.test(t.replace(/\s/g, ''));
    t = t.replace(/[^\d.,]/g, '').replace(/^[.,]+|[.,]+$/g, '');
    t = /,\d{1,2}$/.test(t) && !/\.\d{1,2}$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    const n = Number(t); return t && Number.isFinite(n) ? (neg ? -n : n) : null;
  }
  const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'], INGLES = { JAN: 1, APR: 4, AUG: 8, DEC: 12, SET: 9 };
  const mesDe = (t) => (MESES.indexOf(t.slice(0, 3)) + 1) || INGLES[t.slice(0, 3)] || 0;
  const iso = (a, m, d) => { a = Number(a); m = Number(m); d = Number(d); if (a < 100) a += a > 60 ? 1900 : 2000; const f = new Date(Date.UTC(a, m - 1, d)); return a >= 1950 && a <= 2100 && f.getUTCMonth() === m - 1 && f.getUTCDate() === d ? f.toISOString().slice(0, 10) : null; };
  function fecha(v) {
    if (v == null || v === '') return null;
    const serial = typeof v === 'number' ? v : /^\d{5}(\.\d+)?$/.test(String(v).trim()) ? Number(v) : null;
    if (serial != null) return serial > 18000 && serial < 73000 ? new Date(Math.round((Math.floor(serial) - 25569) * 864e5)).toISOString().slice(0, 10) : null;
    const t = norm(v); let m;
    if ((m = t.match(/\b(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return iso(m[1], m[2], m[3]);
    if ((m = t.match(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/))) return iso(m[3], m[2], m[1]) || iso(m[3], m[1], m[2]);
    if ((m = t.match(/\b(\d{1,2})[-/. ]+(?:DE )?([A-Z]{3,10})\.?[-/., ]+(?:DEL? )?(\d{4}|\d{2})\b/)) && mesDe(m[2])) return iso(m[3], mesDe(m[2]), m[1]);
    return null;
  }

  // ---------- Columnas ----------
  const CAMPOS = { codigo: 'Código', codigo_barras: 'Código de barras', descripcion: 'Descripción', tipo: 'Tipo de activo', marca: 'Marca', modelo: 'Modelo', serie: 'Serie', placa: 'Placa', color: 'Color', fecha: 'Fecha de compra', fecha_uso: 'Inicio de uso',
    factura_serie: 'Serie de la factura', factura: 'Número de factura', nit: 'NIT del proveedor', proveedor: 'Proveedor', costo: 'Costo', iva: 'IVA', residual: 'Valor residual', vida: 'Vida útil', pct: '% de depreciación', mensual: 'Depreciación mensual',
    acumulada: 'Depreciación acumulada', libros: 'Valor en libros', ubicacion: 'Ubicación', responsable: 'Responsable', estado: 'Estado', observaciones: 'Observaciones' };
  // El orden importa: lo más específico primero.
  const REGLAS = [['codigo_barras', /BARRA/], ['factura_serie', /SERIE.*(FACT|FEL|DTE)|(FACT|FEL).*SERIE/], ['nit', /\bN\.?I\.?T\b/], ['residual', /RESIDUAL|RESCATE|DESECHO|SALVAMENTO/], ['acumulada', /ACUM/], ['libros', /LIBROS|NETO|POR DEPRECIAR|SALDO/],
    ['mensual', /MENSUAL|CUOTA|DEP.*\bMES\b/], ['pct', /%|PORCENTAJE|\bTASA\b/], ['vida', /VIDA|\bANOS\b|\bMESES\b/], ['iva', /^(MONTO |VALOR )?(DEL? )?I\.?V\.?A\.?$/], ['costo', /COSTO|VALOR|PRECIO|IMPORTE|MONTO/],
    ['fecha_uso', /INICIO|PUESTA|FECHA.*(USO|ALTA)|EN USO DESDE/], ['fecha', /FECHA|ADQUISICION|^COMPRA/], ['responsable', /RESPONSABLE|ASIGNAD|CUSTODI|ENCARGAD|USUARIO|EMPLEADO/], ['proveedor', /PROVEEDOR|VENDEDOR|COMPRADO A/],
    ['factura', /FACTURA|^FACT\b|DOCUMENTO|\bDTE\b|COMPROBANTE/], ['tipo', /^TIPO|CATEGORIA|CLASE|CLASIFICACION|RUBRO|^GRUPO|FAMILIA/], ['codigo', /CODIGO|^COD\b|^CLAVE|ETIQUETA|^ID\b|(NO\.?|NUM(ERO)?\.?|#) ?(DE |DEL )?(ACTIVO|INVENTARIO|BIEN)|^INVENTARIO$/],
    ['serie', /SERIE|SERIAL|CHASIS|\bVIN\b|S\/N/], ['marca', /MARCA/], ['modelo', /MODELO|^LINEA$/], ['placa', /PLACA/], ['color', /COLOR/], ['ubicacion', /UBICACION|^AREA|DEPARTAMENTO|OFICINA|SEDE|LUGAR|BODEGA/], ['observaciones', /OBSERV|^NOTAS?$|COMENTARIO/],
    ['estado', /ESTADO|CONDICION|STATUS/], ['descripcion', /DESCRIPCION|^ACTIVO|^BIEN|ARTICULO|NOMBRE|DETALLE|CONCEPTO|^EQUIPO$/], ['costo', /^TOTAL$/]];
  const campoDe = (t) => { const x = norm(t); return !x || x.length > 60 || (/^\d/.test(x) && !/%/.test(x)) ? null : (REGLAS.find(([, r]) => r.test(x)) || [])[0] || null; };
  function columnas(cab) {
    const col = {};
    cab.forEach((t, i) => {
      const c = campoDe(t); if (!c) return;
      if (col[c] == null) { col[c] = i; return; }
      // Varias columnas para lo mismo: la depreciación acumulada más reciente y el costo sin IVA.
      const a = norm(cab[col[c]]), b = norm(t);
      if (c === 'acumulada' && (fecha(a) || '9') <= (fecha(b) || '9')) col[c] = i;
      if (c === 'costo' && !/SIN IVA|BASE/.test(a) && (/SIN IVA|BASE/.test(b) || (/UNIT/.test(a) && /TOTAL/.test(b)))) col[c] = i;
    });
    return col;
  }
  const puntos = (cab) => { const c = columnas(cab); return c.descripcion == null ? 0 : Object.keys(c).length; };
  const vacia = (v) => v == null || String(v).trim() === '';
  // Encabezado: el renglón (o dos seguidos) que más columnas reconoce entre los primeros 60.
  function encabezado(filas) {
    let mejor = null;
    for (let r = 0; r < Math.min(60, filas.length); r++) {
      const p = puntos(filas[r]); if (p >= 3 && (!mejor || p > mejor.p)) mejor = { r, n: 1, p, cab: filas[r].map((x) => String(x ?? '').trim()) };
      const s = filas[r + 1]; if (!s || filas[r].filter((x) => !vacia(x)).length < 3 || s.some((x) => typeof x === 'number' || fecha(x))) continue;
      const j = Array.from({ length: Math.max(filas[r].length, s.length) }, (_, i) => [filas[r][i], s[i]].filter((x) => !vacia(x)).join(' ')), pj = puntos(j);
      if (pj >= 3 && (!mejor || pj > mejor.p)) mejor = { r, n: 2, p: pj, cab: j };
    }
    return mejor;
  }

  // ---------- Tipo de activo ----------
  const CLASES = [['VEH', /VEHICUL|AUTOMOV|CAMION|PICK ?-?UP|MOTOCIC|\bMOTO\b|SEDAN|REMOLQUE|\bPANEL\b/], ['CMP', /COMPUT|LAPTOP|IMPRESOR|MONITOR|SERVIDOR|\bUPS\b|\bCPU\b|TABLET|ROUTER|SOFTWARE|ESCANER|SCANNER|TECLADO|NOTEBOOK|\bDISCO\b/],
    ['HER', /HERRAMIENT|TALADRO|ESMERIL|SOLDADOR|\bPRENSA|EXTRACTOR|SIERRA|\bGATO\b|\bPLUMA\b/], ['MOB', /MOBILIARI|\bMUEBLE|ESCRITORIO|SILLA|SILLON|ARCHIV|\bMESA|LIBRER|\bSOFA|EQUIPO DE OFICINA|TELEVIS|AIRE ACONDI|ESTANT|REFRIGER|MICROONDAS|BALANZA/],
    ['MAQ', /MAQUINA|MONTACARGA|COMPRESOR|GENERADOR|PLANTA ELECTRICA|BOMBA/], ['TER', /TERRENO|\bLOTE\b|\bFINCA\b/], ['EDI', /EDIFICI|CONSTRUCCION/], ['INM', /INMUEBLE|MEJORAS|INSTALACION/]];
  function tipoDe(texto, tipos, desc = false) {
    const t = norm(texto); if (!t) return null;
    if (!desc) { const x = tipos.find((k) => norm(k.nombre) === t || norm(k.codigo) === t); if (x) return x; }
    for (const [cod, re] of CLASES) if (re.test(t)) { const x = tipos.find((k) => norm(k.codigo) === cod) || tipos.find((k) => re.test(norm(k.nombre))); if (x) return x; }
    if (desc) return null;
    const pal = (s) => norm(s).split(/[^A-Z0-9]+/).filter((w) => w.length > 3), a = pal(t);
    return tipos.map((k) => { const b = pal(k.nombre); return { k, n: b.length ? b.filter((w) => a.includes(w)).length / b.length : 0 }; }).filter((x) => x.n >= 0.5).sort((x, y) => y.n - x.n)[0]?.k || null;
  }

  // ---------- De la matriz a los activos ----------
  const TOTAL = /^(SUB ?-?TOTAL|TOTAL|GRAN TOTAL|SUMA|SUMAN|VAN|VIENEN)\b/;
  // hoja: { nombre, filas }. col: columnas corregidas por la persona ({ campo: índice }); sin ellas se detectan.
  function interpretar(hoja, tipos, col0) {
    const filas = hoja.filas, enc = encabezado(filas) || { r: filas.findIndex((f) => f.filter((x) => !vacia(x)).length >= 3), n: 1, p: 0 };
    if (enc.r < 0) enc.r = 0;
    if (!enc.cab) enc.cab = (filas[enc.r] || []).map((x) => String(x ?? '').trim());
    const col = col0 || columnas(enc.cab), out = [];
    const antes = filas.slice(0, enc.r).flat().filter((x) => typeof x === 'string').map(norm);
    const corte = antes.map((t) => (/(^|\b)AL? (\d|MES|FECHA)|CORTE|HASTA|SALDOS/.test(t) ? fecha(t.replace(/^.*?\b(?:HASTA EL|AL)\b/, '')) : null)).find(Boolean) || null;
    const cabAc = col.acumulada != null ? fecha(enc.cab[col.acumulada]) : null;
    const cabCosto = col.costo != null ? norm(enc.cab[col.costo]) : '';
    let grupo = null;
    for (let i = enc.r + enc.n; i < filas.length; i++) {
      const f = filas[i], llenas = f.filter((x) => !vacia(x)); if (!llenas.length) continue;
      const v = (k) => (col[k] == null || vacia(f[col[k]]) ? null : f[col[k]]), txt = (k) => { const x = v(k); return x == null ? null : String(x).replace(/\s+/g, ' ').trim().toUpperCase() || null; };
      const uno = norm(llenas.find((x) => typeof x === 'string') || '');
      if (TOTAL.test(uno) || (col.descripcion != null && TOTAL.test(norm(v('descripcion'))))) continue;
      if (llenas.length === 1) { if (/[A-Z]{3}/.test(uno)) grupo = String(llenas[0]).trim(); continue; }
      if (puntos(f) >= 3 && !f.some((x) => typeof x === 'number')) continue; // encabezado repetido en otra hoja
      const desc = txt('descripcion'), costo = numero(v('costo'));
      if (!desc || /^[\d.,\s-]+$/.test(desc)) continue;
      if (costo == null && !v('codigo') && !v('serie') && !fecha(v('fecha'))) { if (llenas.length === 2 && tipoDe(desc, tipos)) grupo = desc; continue; }
      const x = { fila: i + 1, codigo: txt('codigo'), codigo_barras: txt('codigo_barras'), descripcion: desc, marca: txt('marca'), modelo: txt('modelo'), serie: txt('serie'), placa: txt('placa'), color: txt('color'),
        fecha: fecha(v('fecha')) || fecha(v('fecha_uso')), fecha_uso: fecha(v('fecha_uso')), fecha_txt: v('fecha') != null && !fecha(v('fecha')) ? String(v('fecha')) : null, factura_serie: txt('factura_serie'), factura: txt('factura'), nit: txt('nit'), proveedor: txt('proveedor'),
        valor: costo, iva: numero(v('iva')), residual: numero(v('residual')), ubicacion: txt('ubicacion'), responsable: txt('responsable'), observaciones: v('observaciones') != null ? String(v('observaciones')).trim() : null, estado_txt: txt('estado') };
      ['serie', 'placa', 'factura', 'factura_serie', 'nit', 'marca', 'modelo', 'color', 'proveedor'].forEach((k) => { if (x[k] && /^(N\/?A|S\/?[NF]|NINGUN[OA]|-+|0|SIN SERIE|SIN FACTURA|SIN PLACA|NO TIENE)$/.test(x[k])) x[k] = null; });
      // Tipo: su columna, el prefijo del código, el título del grupo o, como sugerencia, la descripción.
      const pre = x.codigo ? tipos.find((t) => { const p = norm(t.prefijo || `${t.codigo}-`); return p && norm(x.codigo).startsWith(p); }) : null;
      const t = tipoDe(txt('tipo'), tipos) || pre || tipoDe(grupo, tipos);
      x.tipo_id = t?.id || null; if (!t) { x.tipo_id = tipoDe(desc, tipos, true)?.id || null; x.tipo_sugerido = !!x.tipo_id; }
      // Depreciación: acumulada o costo menos valor en libros; vida útil en meses, por su columna, el % anual o la cuota.
      const libros = numero(v('libros')), ac = numero(v('acumulada'));
      x.dep = ac != null ? Math.abs(ac) : libros != null && costo != null && libros <= costo ? Math.round((costo - libros) * 100) / 100 : null;
      const vd = numero(v('vida')), pc = numero(v('pct')), mn = numero(v('mensual'));
      const cv = col.vida != null ? norm(enc.cab[col.vida]) : '', tv = norm(v('vida'));
      if (vd > 0) x.vida = Math.round(/MES/.test(cv + tv) ? vd : /ANO/.test(cv + tv) || vd <= 20 ? vd * 12 : vd);
      else if (pc > 0) x.vida = Math.round(1200 / (pc < 1 ? pc * 100 : pc));
      else if (mn > 0 && costo > 0) x.vida = Math.round((costo - (x.residual || 0)) / mn);
      if (!(x.vida > 0 && x.vida <= 1200)) x.vida = null;
      out.push(x);
    }
    return { cab: enc.cab, col, activos: out, corte: cabAc || corte, conIva: /CON IVA|IVA INCL|INCLUYE IVA|TOTAL FACT/.test(cabCosto), puntos: enc.p };
  }

  // ---------- PDF y OCR: textos con su posición a una matriz ----------
  // paginas: [[{ s, x0, x1, y, h }]]
  function matriz(paginas, tipos) {
    const mediana = (a) => { const b = [...a].sort((x, y) => x - y); return b[Math.floor(b.length / 2)] || 10; };
    const H = mediana(paginas.flat().map((i) => i.h));
    const lineas = [];
    paginas.forEach((its, p) => {
      const rs = [];
      its.filter((i) => i.s.trim()).sort((a, b) => a.y - b.y || a.x0 - b.x0).forEach((i) => { const l = rs[rs.length - 1]; if (l && Math.abs(l.y - i.y) < H * 0.45) l.i.push(i); else rs.push({ p, y: i.y, i: [i] }); });
      rs.forEach((l) => {
        l.c = [];
        l.i.sort((a, b) => a.x0 - b.x0).forEach((i) => { const u = l.c[l.c.length - 1], g = u ? i.x0 - u.x1 : 0; if (u && g < Math.max(i.h, H) * 0.62) { u.s += (g > H * 0.12 && !/\s$/.test(u.s) ? ' ' : '') + i.s; u.x1 = Math.max(u.x1, i.x1); } else l.c.push({ s: i.s, x0: i.x0, x1: i.x1 }); });
        l.c.forEach((c) => { c.s = c.s.replace(/\s+/g, ' ').trim(); });
        lineas.push(l);
      });
    });
    // Encabezado de uno a tres renglones seguidos.
    const unir = (ls) => { const cs = ls[0].c.map((c) => ({ ...c })); ls.slice(1).forEach((l) => l.c.forEach((c) => { const o = cs.find((k) => Math.min(k.x1, c.x1) - Math.max(k.x0, c.x0) > 0); if (o) { o.s += ` ${c.s}`; o.x0 = Math.min(o.x0, c.x0); o.x1 = Math.max(o.x1, c.x1); } else cs.push({ ...c }); })); return cs.sort((a, b) => a.x0 - b.x0); };
    let enc = null;
    for (let i = 0; i < lineas.length; i++) for (let n = 1; n <= 3 && i + n <= lineas.length; n++) {
      const g = lineas.slice(i, i + n); if (g.some((l, k) => l.p !== g[0].p || (k && l.y - g[k - 1].y > H * 1.9))) break;
      if (n > 1 && g[n - 1].c.some((c) => /^Q?\s*[\d,]+\.\d{2}$/.test(c.s) || fecha(c.s))) break;
      const cs = unir(g), p = puntos(cs.map((c) => c.s));
      // Mismo puntaje: el segundo renglón completa los títulos («Valor con» + «IVA») si no trae datos.
      const completa = enc && p === enc.p && i === enc.i && n > enc.n && cs.length === enc.cs.length && !/[0-9]/.test(g[n - 1].c.map((c) => c.s).join(''));
      if (p >= 3 && (!enc || p > enc.p || completa)) enc = { i, n, p, cs };
    }
    if (!enc) return { nombre: 'PDF', filas: lineas.map((l) => l.c.map((c) => c.s)) };
    const C = enc.cs, filas = lineas.slice(0, enc.i).map((l) => [l.c.map((c) => c.s).join(' ')]); filas.push(C.map((c) => c.s));
    const de = (c) => { let k = 0, m = Infinity; C.forEach((h, i) => { const sol = Math.min(h.x1, c.x1) - Math.max(h.x0, c.x0) > 0 ? 0 : H, d = Math.min(Math.abs(c.x0 - h.x0), Math.abs(c.x1 - h.x1), Math.abs((c.x0 + c.x1 - h.x0 - h.x1) / 2)) + sol; if (d < m) { m = d; k = i; } }); return k; };
    const cuerpo = lineas.slice(enc.i + enc.n).map((l) => { const f = []; l.c.forEach((c) => { const k = de(c); f[k] = f[k] ? `${f[k]} ${c.s}` : c.s; }); return { p: l.p, y: l.y, f, n: l.c.length, x0: l.c[0].x0, t: l.c.map((c) => c.s).join(' ') }; });
    const col = columnas(C.map((c) => c.s));
    const ancla = (l) => l.n >= 3 && (l.f[col.costo] != null || l.f[col.fecha] != null || l.f[col.codigo] != null) && puntos(l.f.map((x) => x || '')) < 3;
    // Un renglón pegado al anterior, sin código ni fecha y con menos celdas, es la continuación de ese activo.
    let an = cuerpo.filter(ancla);
    an.forEach((l, i) => { const a = an[i - 1]; if (a && a.p === l.p && l.y - a.y <= H * 1.6 && l.n < a.n && l.f[col.codigo] == null && l.f[col.fecha] == null && (a.f[col.codigo] != null || a.f[col.fecha] != null)) { l.sigue = true; } });
    an = an.filter((l) => !l.sigue);
    cuerpo.forEach((l) => {
      if (!l.sigue && ancla(l)) { l.sale = true; return; }
      if (puntos(l.f.map((x) => x || '')) >= 3) return;
      const t = norm(l.t); if (TOTAL.test(t)) return;
      const grupo = l.n === 1 && l.x0 < C[0].x0 + H * 2 && (tipos.some((k) => norm(k.nombre) === t) || /^(EQUIPO|MOBILIARIO|VEHICULO|HERRAMIENTA|MAQUINARIA|EDIFICIO|TERRENO|INMUEBLE|OTROS)/.test(t));
      if (grupo) { l.sale = true; l.f = [l.t]; return; }
      // Renglón que continúa la celda de un activo (descripción o proveedor largos): se une al más cercano.
      const cerca = an.filter((a) => a.p === l.p && Math.abs(a.y - l.y) <= H * 2.1).sort((a, b) => Math.abs(a.y - l.y) - Math.abs(b.y - l.y) || a.y - b.y)[0];
      if (cerca) { (cerca.mas = cerca.mas || []).push(l); return; }
      // Fila partida entre dos páginas: lo que sigue antes del primer activo de la página es del último de la anterior.
      const pri = an.find((a) => a.p === l.p && /[0-9]/.test(a.t)), ult = an.filter((a) => a.p === l.p - 1).pop();
      if (ult && (!pri || l.y < pri.y) && !/PAGINA|FECHA|USUARIO|EMPRESA|INVENTARIO|REPORTE|^[0-9]+( ?(DE|[/]) ?[0-9]+)?$/.test(t) && cuerpo.some((h) => h.p === l.p && h.y < l.y && puntos(h.f.map((x) => x || '')) >= 3)) { l.abajo = true; (ult.mas = ult.mas || []).push(l); }
    });
    an.forEach((a) => (a.mas || []).forEach((l) => l.f.forEach((s, k) => { if (s) a.f[k] = !a.f[k] ? s : l.y < a.y && !l.abajo ? `${s} ${a.f[k]}` : `${a.f[k]} ${s}`; })));
    cuerpo.filter((l) => l.sale).forEach((l) => filas.push(Array.from({ length: l.f.length }, (_, i) => l.f[i] ?? null)));
    return { nombre: 'PDF', filas };
  }

  let pdfjs = null, obrero = null;
  async function reconocer(lienzo, avance, n, de) {
    const T = await script(TESS, 'Tesseract');
    if (!obrero) { avance('Preparando la lectura de imágenes (la primera vez tarda un poco)…'); obrero = await T.createWorker('spa'); }
    avance(`Leyendo la hoja escaneada ${n} de ${de}…`);
    const { data } = await obrero.recognize(lienzo);
    return (data.words || []).filter((w) => w.confidence > 10 && !/^[|_—\-\[\]]+$/.test(w.text)).map((w) => ({ s: w.text, x0: w.bbox.x0, x1: w.bbox.x1, y: (w.baseline?.y0 ?? w.bbox.y1), h: Math.max(8, (w.bbox.y1 - w.bbox.y0) * 1.25) }));
  }
  async function deImagen(file, avance) {
    const bmp = await createImageBitmap(file), k = Math.min(3, 2800 / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    return { paginas: [await reconocer(c, avance, 1, 1)], ocr: true };
  }
  async function dePdf(file, avance) {
    if (!pdfjs) { pdfjs = await import(PDFJS); pdfjs.GlobalWorkerOptions.workerSrc = WORKER; }
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise, paginas = []; let ocr = false;
    const N = Math.min(doc.numPages, 60); let escaneadas = 0;
    for (let n = 1; n <= N; n++) {
      avance(`Leyendo la página ${n} de ${N}…`);
      const pg = await doc.getPage(n), v = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
      let its = tc.items.filter((i) => i.str?.trim()).map((i) => { const [x, y] = v.convertToViewportPoint(i.transform[4], i.transform[5]), h = Math.hypot(i.transform[2], i.transform[3]) || i.height || 9; return { s: i.str, x0: x, x1: x + i.width, y, h }; });
      if (its.length < 5 && escaneadas < 15) {
        const e = Math.min(4, 2800 / Math.max(v.width, v.height)), vp = pg.getViewport({ scale: e }), c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: g, viewport: vp }).promise;
        its = (await reconocer(c, avance, n, N)).map((i) => ({ ...i, x0: i.x0 / e, x1: i.x1 / e, y: i.y / e, h: i.h / e })); ocr = true; escaneadas += 1;
      }
      paginas.push(its);
    }
    return { paginas, ocr };
  }
  async function deExcel(file, csv) {
    const X = await script(XLSXJS, 'XLSX'), buf = await file.arrayBuffer(); let w;
    if (csv) { let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { t = new TextDecoder('windows-1252').decode(buf); } w = X.read(t, { type: 'string', raw: true }); }
    else w = X.read(new Uint8Array(buf), { type: 'array', cellDates: false });
    return w.SheetNames.map((n) => ({ nombre: n, filas: X.utils.sheet_to_json(w.Sheets[n], { header: 1, raw: true, defval: null, blankrows: true }) })).filter((h) => h.filas.some((f) => f.some((x) => !vacia(x))));
  }
  const EXT = (f) => (f.name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
  const TIPO = { xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel', csv: 'text/csv', pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
  // Devuelve { hojas: [{ nombre, filas }], ocr, mejor: índice de la hoja con más columnas reconocidas }.
  async function leer(file, tipos, avance = () => {}) {
    const e = EXT(file); if (!TIPO[e]) throw new Error('El inventario debe ser Excel, CSV, PDF o una foto (JPG o PNG).');
    if (file.size > 20971520) throw new Error('El archivo pesa más de 20 MB.');
    let hojas, ocr = false;
    if (['xlsx', 'xls', 'csv'].includes(e)) { avance('Leyendo el archivo…'); hojas = await deExcel(file, e === 'csv'); }
    else { const r = e === 'pdf' ? await dePdf(file, avance) : await deImagen(file, avance); ocr = r.ocr; hojas = [matriz(r.paginas, tipos)]; }
    if (!hojas.length || !hojas.some((h) => h.filas.length)) throw new Error('El archivo no tiene información que se pueda leer.');
    const p = hojas.map((h) => (encabezado(h.filas)?.p || 0) * 1000 + Math.min(999, interpretar(h, tipos).activos.length));
    return { hojas, ocr, mejor: p.indexOf(Math.max(...p)) };
  }
  window.AF_LECTOR = { leer, interpretar, matriz, tipoDe, numero, fecha, norm, CAMPOS, tipoArchivo: (f) => TIPO[EXT(f)], ext: EXT };
})();
