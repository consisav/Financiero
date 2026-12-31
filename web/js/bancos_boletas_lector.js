// Lector de boletas de pago de la banca en línea, en quetzales y en dólares. Formatos que reconoce:
//   · Banco Industrial: Pago Electrónico (lote con varios proveedores) y Detalle de Transferencia ACH.
//   · G&T Continental: Transferencia al Exterior, Transferencia ACH y Reporte de Transferencias a Terceros.
//   · Notas de crédito y de débito que emite el banco: lo recibido y lo cobrado, con su clase (traspaso, cliente, impuesto, pago…).
//   · Impuestos pagados en declaraguate (Banrural y los demás bancos): constancia de presentación del formulario.
//   · Los demás comprobantes (Banrural, BAC, Promerica…): por sus etiquetas (cuenta, monto, fecha, autorización, concepto).
//   Devuelve una lista de boletas, cada una con su maestro (lote, cuenta debitada, fechas, total) y su detalle (un renglón por pago).
//   PDF con texto: se lee directo. PDF escaneado o fotografía: con reconocimiento de texto (OCR); se revisa antes de registrar.
(function () {
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/';
  const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const numero = (s) => { const t = String(s ?? '').replace(/[^\d.,-]/g, '').replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.'); const n = parseFloat(t); return Number.isFinite(n) ? Math.round(n * 100) / 100 : null; };
  let pdfjs = null, obrero = null;
  const script = (src, global) => new Promise((ok, mal) => { if (window[global]) return ok(window[global]); const s = document.createElement('script'); s.src = src; s.onload = () => ok(window[global]); s.onerror = () => mal(new Error('No se pudo cargar el lector. Revisa la conexión.')); document.head.appendChild(s); });

  // El banco escribe mes/día/año. Si el primer número pasa de 12 viene día/mes; si resulta en una fecha futura, se prueba al revés.
  //   dm: el banco escribe día/mes/año (G&T, Banrural y los demás). También se leen los meses con letras (23/JUN/2026).
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'], MES_EN = { jan: 1, apr: 4, aug: 8, dec: 12, set: 9 };
  function fechaHora(s0, dmy) {
    const s = String(s0 || '').replace(/(\d{1,2})\s*(?:[/. -]|de)\s*([a-záéíóú]{3,10})\.?\s*(?:[/. -]|del?)\s*(\d{4})/i, (t, d, me, y) => { const k = norm(me).slice(0, 3), n = MES.indexOf(k) + 1 || MES_EN[k]; if (!n) return t; dmy = true; return `${d}/${n}/${y}`; });
    const m = s.match(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\D+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([ap])\.?\s*m)?)?/i); if (!m) return null;
    let [, a, b, y, h, mi, se, ap] = m; a = Number(a); b = Number(b); if (dmy && b <= 12) [a, b] = [b, a];
    if (h && ap) h = String((Number(h) % 12) + (/p/i.test(ap) ? 12 : 0));
    const arma = (mes, dia) => (mes >= 1 && mes <= 12 && dia >= 1 && dia <= 31 ? `${y}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}` : null);
    const hoy = new Date(Date.now() + 86400000).toISOString().slice(0, 10), md = arma(a, b), dm = arma(b, a);
    const f = md && (dmy || md <= hoy || !dm || dm > hoy) ? md : dm || md; if (!f) return null;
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
    const t = String(desc || '').toUpperCase().replace(/\b(CUENTA|CTA|NIT|LOTE|CODIGO|CLIENTE|ABA|SWIFT|TEL)\.?\s*:?\s*(NO\.?|#)?\s*\d+/g, ' ');
    const k = t.search(/\b(FAC|FACT|FACTS|FACS|FACTURA|FACTURAS|NO|NOS)\b/), cola = k >= 0 ? t.slice(k) : t;
    const xs = cola.match(k >= 0 ? /\b\d{2,12}\b/g : /\b\d{6,12}\b/g) || [];
    return [...new Set(xs.map((x) => x.replace(/^0+(?=\d)/, '')))];
  }
  const COLS = [['no', /^no$/], ['cuenta', /^(no de )?cuenta( destino| credito| a acreditar)?$/], ['id', /^id$/], ['nombre', /^(false|nombre|beneficiario|titular)/], ['desc', /^(descripcion|concepto)$/], ['estatus', /^(estatus|estado)$/],
    ['monto', /^(monto|valor|importe)$/], ['oper', /^operacion$/], ['fact', /^facturas?$/], ['aut', /^autorizacion$/]];

  // otro: tabla de un banco que no es el Pago Electrónico de Banco Industrial.
  function interpretar(paginas, ocr, otro = false) {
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
      const cab = xs.find((x) => /^(estatus|estado)$/.test(norm(x.s)) && xs.some((z) => Math.abs(z.y - x.y) < x.h && /^(monto|valor)$/.test(norm(z.s))))
        || (otro && xs.find((x) => /^(monto|valor|importe)$/.test(norm(x.s)) && xs.some((z) => Math.abs(z.y - x.y) < x.h && /^cuenta/.test(norm(z.s))) && xs.some((z) => Math.abs(z.y - x.y) < x.h && /^(nombre|beneficiario|titular)/.test(norm(z.s)))));
      const col = {}; let tope = cab ? cab.y + cab.h * 0.6 : 0;
      if (cab) xs.filter((x) => Math.abs(x.y - cab.y) < cab.h * 0.8).forEach((x) => { const c = COLS.find(([k, re]) => !col[k] && re.test(norm(x.s))); if (c) col[c[0]] = (x.x0 + x.x1) / 2; });
      else if (otro) return;
      else {
        // Encabezado ilegible (letras blancas en una fotografía): las columnas se ubican por la cuenta y el monto del primer pago.
        const p = xs.filter((x) => /^[\d,]+\.\d{2}$/.test(x.s.trim())).map((x) => ({ x, c: xs.find((z) => /^\d{6,}$/.test(z.s.trim()) && z.x1 < x.x0 && Math.abs(z.y - x.y) < x.h) }))
          .filter(({ x, c }) => c && xs.some((z) => Math.abs(z.y - x.y) < x.h && z.x0 > x.x1 && /^(cre|deb)/.test(norm(z.s)))).sort((q, z) => q.x.y - z.x.y)[0]; if (!p) return;
        const a = (p.c.x0 + p.c.x1) / 2, e = ((p.x.x0 + p.x.x1) / 2 - a) / 265;
        Object.entries({ no: -43, cuenta: 0, id: 42, nombre: 88, desc: 148, estatus: 208, monto: 265, oper: 319, fact: 379, aut: 436 }).forEach(([n, d]) => { col[n] = a + d * e; }); tope = p.x.y - p.x.h;
      }
      const cs = Object.entries(col).sort((a, b) => a[1] - b[1]); if (cs.length < (otro ? 3 : 5)) return;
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

  // ---------- Los demás comprobantes ----------
  const sinDos = (s) => String(s || '').replace(/^[\s:.;-]+|[\s:;-]+$/g, '').trim();
  const monedaDe = (s) => (/\$|\bUSD\b|D[OÓ]LAR/i.test(s) ? 'USD' : /\bQ\b|\bQ\.|\bQTZ\b|GTQ|QUETZAL/i.test(s) ? 'GTQ' : null);
  const PLATA = /(?:^|[^\d])((?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2})(?!\d)/;
  const plata = (s) => { const m = String(s || '').match(PLATA); return m ? numero(m[1]) : null; };
  // Banco que emite el comprobante; el banco destino no cuenta.
  const BANCOS = [['BANRURAL', /banrural/], ['G&T', /gytcontinental|g ?(&|y) ?t\b|get continental|(^|\n)\s*(gar |g&t |banco )?continental\b/], ['INDUSTRIAL', /\bbbgl\b|bi en l[ií]nea|corporaci[oó]n bi|bibanking/], ['BAC', /\bbac\b|credomatic|baccredomatic/], ['AGROMERCANTIL', /agromercantil|\bbam\b/],
    ['PROMERICA', /promerica/], ['FICOHSA', /ficohsa/], ['INTERBANCO', /interbanco|banco internacional/], ['CHN', /cr[eé]dito hipotecario|\bchn\b/], ['VIVIBANCO', /vivibanco/], ['INV', /\binv\b/]];
  function bancoDe(xs) {
    const dest = xs.filter((x) => /banco (destino|del beneficiario)|destino/.test(norm(x.s))), propios = xs.filter((x) => !dest.some((d) => x.y >= d.y - 2 && x.y - d.y < d.h * 3.4 && !/https?:/.test(x.s)));
    const t = propios.map((x) => x.s).join('\n').toLowerCase(); return BANCOS.find(([, re]) => re.test(t))?.[0] || null;
  }
  const NUEVA = () => ({ empresa: '', convenio: '', tipo_convenio: '', usuario_creador: '', cuenta_debitar: '', lote: '', operaciones: 1, monto_total: null, fecha: null, fecha_creacion: null, fecha_aplicacion: null, lineas: [], debito: null, avisos: [] });
  const pago = (o) => ({ cuenta: '', identificador: '', nombre: '', descripcion: '', estatus: '', monto: 0, operada: !/rechaz|anulad|error|fallid|denegad|cancelad|vencid/.test(norm(o.estatus)), num_facturas: null, tipo: 'PAGO', ...o, numeros: o.numeros || facturas(o.descripcion) });
  const orden = (xs) => xs.slice().sort((a, b) => a.y - b.y || a.x0 - b.x0);
  // Valor a la derecha de su etiqueta: los trozos del mismo renglón hasta la siguiente etiqueta o un espacio grande.
  function derecha(xs, e, tol = 0.9) {
    const h = Math.min(e.h, 24), f = xs.filter((x) => x !== e && x.x0 > e.x1 - 2 && Math.abs(x.y - e.y) <= Math.max(h, 8) * tol && !/^[:.>]$/.test(x.s.trim())).sort((a, b) => a.x0 - b.x0), out = [];
    for (const x of f) { if (/:$/.test(x.s.trim()) || (out.length && x.x0 - out[out.length - 1].x1 > h * 3)) break; out.push(x); }
    return out.map((x) => x.s).join(' ').trim();
  }

  // Banco Industrial · Detalle de Transferencia ACH: cada etiqueta sobre su valor, en dos columnas, y la tabla de pagos.
  function biAch(xs) {
    const bajo = (re) => { const e = xs.find((x) => re.test(norm(x.s))); return e ? orden(xs.filter((x) => x.y > e.y && x.y - e.y < e.h * 1.7 && Math.abs(x.x0 - e.x0) < 6))[0]?.s || '' : ''; };
    const r = NUEVA(); r.banco = 'INDUSTRIAL'; r.lote = bajo(/^no de transferencia$/).replace(/\D/g, ''); r.cuenta_debitar = bajo(/^cuenta$/).replace(/[^\d-]/g, ''); r.moneda = monedaDe(bajo(/^moneda$/)); r.usuario_creador = bajo(/^usuario creador/); r.operaciones = parseInt(bajo(/^no de operaciones/), 10) || null;
    r.convenio = bajo(/^nombre de transf/) || bajo(/^nombre de carpeta/); r.tipo_convenio = 'Transferencia ACH'; const mt = xs.find((x) => /^monto\b.*\d/.test(norm(x.s))); r.monto_total = plata(mt?.s); r.moneda = r.moneda || monedaDe(mt?.s || '');
    const fc = fechaHora(bajo(/^fecha de creacion/)); if (fc) { r.fecha = fc.fecha; r.fecha_creacion = fc.hora; }
    const est = bajo(/^estado de transferencia/), cab = xs.find((x) => /^estatus$/.test(norm(x.s))); if (!cab) return r;
    const K = [['no', /^no$/], ['id', /^id$/], ['nombre', /^nombre$/], ['banco', /^banco$/], ['tipo', /^tipo de/], ['cuenta', /^cuenta$/], ['desc', /^descripcion$/], ['estatus', /^estatus$/], ['monto', /^monto$/]], col = {};
    xs.filter((x) => Math.abs(x.y - cab.y) < cab.h).forEach((x) => { const k = K.find(([n, re]) => col[n] == null && re.test(norm(x.s))); if (k && !(k[0] === 'cuenta' && col.tipo != null && Math.abs(x.x0 - col.tipo) < 4)) col[k[0]] = x.x0; });
    const cs = Object.entries(col), cola = xs.find((x) => /^fecha de emision/.test(norm(x.s)))?.y || Infinity;
    const cuerpo = xs.filter((x) => x.y > cab.y + cab.h * 0.8 && x.y < cola).map((x) => { const m = cs.reduce((a, b) => (Math.abs(b[1] - x.x0) < Math.abs(a[1] - x.x0) ? b : a)); return { ...x, k: m[0] }; });
    const ini = cuerpo.filter((x) => x.k === 'no').sort((a, b) => a.y - b.y);
    ini.forEach((n, i) => {
      const a = i ? (ini[i - 1].y + n.y) / 2 : 0, b = ini[i + 1] ? (n.y + ini[i + 1].y) / 2 : Infinity, t = (k) => orden(cuerpo.filter((x) => x.k === k && x.y >= a && x.y < b)).map((x) => x.s.trim()).join(' ');
      const monto = plata(t('monto')); if (!monto) return;
      r.lineas.push(pago({ cuenta: t('cuenta').replace(/[^\d-]/g, ''), identificador: t('id'), nombre: t('nombre'), banco: t('banco'), descripcion: t('desc'), estatus: [t('estatus'), est].filter(Boolean).join(' · '), monto }));
    });
    return r;
  }

  // G&T Continental · Transferencia al Exterior (casi siempre escaneada). La comisión del banco es la diferencia con el total debitado.
  function gytExterior(xs) {
    const r = NUEVA(), t = orden(xs).map((x) => x.s).join(' '), et = (re, desde = 0) => orden(xs).find((x) => x.y > desde && re.test(norm(x.s))), val = (re, desde, tol) => { const e = et(re, desde); return e ? derecha(xs, e, tol) : ''; };
    r.banco = 'G&T'; r.convenio = 'TRANSFERENCIA AL EXTERIOR'; r.lote = t.match(/autorizaci[oó]n\D*?(\d{7,})/i)?.[1] || ''; r.cuenta_debitar = t.match(/\b\d{1,3}-\d{5,8}-\d\b/)?.[0] || '';
    // En el estado de cuenta el banco escribe la autorización sin sus ceros intermedios (7001234567 → 71234567).
    r.banco_documento = /^\d{10}$/.test(r.lote) ? r.lote.slice(0, 2) + r.lote.slice(4) : null;
    const ff = t.match(/fecha\s*:?\s*(\d{1,2}[/.-]\d{1,2}[/.-]\d{4})/i)?.[1], fh = t.match(/\b\d{1,2}:\d{2}:\d{2}\b/)?.[0], fc = fechaHora(`${ff || t} ${fh || ''}`, true); if (fc) { r.fecha = fc.fecha; r.fecha_aplicacion = fc.hora; }
    const usd = plata(val(/^valor dolares/)), q = plata(val(/^valor quetzales/)), eD = et(/^debitar/) || et(/^total a debitar/), total = eD ? plata(derecha(xs, eD, 1.2)) : null, valor = usd || q;
    r.moneda = usd ? 'USD' : 'GTQ'; r.monto_total = total || valor; const tc = numero(val(/^cambio$|^tasa de cambio$/)); if (tc > 1) r.tipo_cambio = tc;
    const yb = et(/datos beneficiario/)?.y || 0, yd = et(/^banco destino$|^destino$/, yb)?.y || yb, mo = et(/^motivo/), tot = Math.min(eD ? eD.x0 : Infinity, xs.find((x) => /^total$/.test(norm(x.s)) && eD && Math.abs(x.y - eD.y) < x.h)?.x0 ?? Infinity);
    const motivo = mo ? orden(xs.filter((x) => x.x0 > mo.x1 + mo.h && x.x1 < tot && x.y > mo.y - mo.h && x.y < mo.y + mo.h * 3 && x.s.length > 2)).map((x) => x.s).join(' ') : '';
    const est = val(/^estado$/); if (valor) r.lineas.push(pago({ cuenta: val(/^cuenta$/, yd).replace(/[^\dA-Z-]/gi, '').replace(/X+$/i, ''), nombre: val(/^empresa$/, yb) || val(/^nombre/, yb), banco: val(/^banco$/, yd), descripcion: motivo, estatus: est, monto: valor }));
    const com = total && valor ? Math.round((total - valor) * 100) / 100 : 0; if (com > 0) r.lineas.push(pago({ tipo: 'COMISION', nombre: 'Comisión del banco', descripcion: 'COMISIÓN POR TRANSFERENCIA AL EXTERIOR', estatus: est, monto: com, numeros: [] }));
    return r;
  }

  // G&T Continental · Reporte de Transferencias a Terceros: una boleta por proceso (TTR-129) con sus autorizaciones.
  function gytTerceros(xs) {
    const usu = xs.find((x) => /^usuario genero/.test(norm(x.s))), out = new Map(), ini = orden(xs.filter((x) => /^[A-Z]{2,5}-\d+$/.test(x.s.trim())));
    ini.forEach((p, i) => {
      const fin = ini[i + 1]?.y ?? p.y + p.h * 14, fila = orden(xs.filter((x) => x.y >= p.y - p.h * 0.6 && x.y < fin - p.h * 0.6 && x !== p)), en = fila.filter((x) => Math.abs(x.y - p.y) < p.h * 0.6), lote = p.s.trim();
      const montos = en.filter((x) => PLATA.test(` ${x.s}`)), monto = plata(montos[0]?.s); if (!monto) return;
      const aut = en.find((x) => /^\d{6,}$/.test(x.s.trim()))?.s.trim() || '', c0 = en.find((x) => /^\d{1,3}-$/.test(x.s.trim()) || /^\d{1,3}-?\d{5,8}-\d$/.test(x.s.trim())), c1 = c0 && /-$/.test(c0.s.trim()) ? fila.find((x) => x.y > c0.y && Math.abs(x.x0 - c0.x0) < 5)?.s.trim() || '' : '';
      const nombre = en.filter((x) => c0 && x.x1 < c0.x0 && !/^\d+$/.test(x.s.trim())).map((x) => x.s).join(' '), est = en.find((x) => /^[A-Z]{6,}$/.test(x.s.trim()) && x.x0 > (montos[0]?.x1 || 0))?.s || '', ds = fila.filter((x) => /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(x.s.trim())), dia = ds[ds.length - 1], hora = dia && fila.find((x) => x.y > dia.y && Math.abs(x.x0 - dia.x0) < 6 && /^\d{1,2}:\d{2}/.test(x.s))?.s;
      if (!out.has(lote)) { const f = fechaHora(`${dia?.s || ''} ${hora || ''}`, true); out.set(lote, Object.assign(NUEVA(), { banco: 'G&T', convenio: 'TRANSFERENCIAS A TERCEROS', lote, operaciones: 0, monto_total: 0, moneda: null, fecha: f?.fecha || null, fecha_aplicacion: f?.hora || null, usuario_creador: usu ? derecha(xs, usu) : '' })); }
      const r = out.get(lote), cuenta = `${c0?.s.trim() || ''}${c1}`;
      r.lineas.push(pago({ cuenta, identificador: aut, nombre: nombre || (cuenta ? `Cuenta ${cuenta}` : ''), descripcion: `Autorización ${aut}`, estatus: est, monto, numeros: [] })); r.operaciones += 1; r.monto_total = Math.round((r.monto_total + monto) * 100) / 100;
    });
    return [...out.values()];
  }

  // Constancia de un formulario pagado en declaraguate: es un impuesto, no paga facturas de proveedor.
  function impuesto(xs) {
    const val = (re) => { const e = xs.find((x) => re.test(norm(x.s))); return e ? derecha(xs, e) : ''; }, r = NUEVA(), cod = val(/^codigo del formulario/), num = val(/^numero de formulario/).replace(/\s/g, ''), imp = val(/^importe pagado|^monto pagado|^total pagado/), cta = xs.find((x) => /^cuenta\b.*[\dx*]{4,}/i.test(x.s))?.s || '';
    r.banco = bancoDe(xs); r.convenio = 'PAGO DE IMPUESTOS'; r.tipo_convenio = 'Declaraguate'; r.lote = (val(/^numero de transaccion/) || val(/^numero de operacion/) || num).replace(/\s/g, ''); r.monto_total = plata(imp); r.moneda = monedaDe(imp) || 'GTQ';
    r.cuenta_debitar = cta.match(/[xX*\d][xX*\d-]*\d{3,}/)?.[0]?.replace(/-+$/, '') || ''; r.empresa = cta.match(/Monetari[oa]s?-(.+)-(?:GTQ|USD)/i)?.[1] || '';
    const f = fechaHora(`${val(/^fecha de la operacion|^fecha de operacion|^fecha de pago/)} ${val(/^hora/)}`, true); if (f) { r.fecha = f.fecha; r.fecha_aplicacion = f.hora; }
    if (r.monto_total) r.lineas.push(pago({ tipo: 'IMPUESTO', cuenta: cod || 'SAT', identificador: num, nombre: 'SUPERINTENDENCIA DE ADMINISTRACIÓN TRIBUTARIA', descripcion: `FORMULARIO ${cod} NO. ${num}`.trim(), estatus: 'Presentado', monto: r.monto_total, numeros: [] }));
    return r;
  }

  // Pago de una planilla del IGSS: su encabezado trae la referencia, el patrono, el recibo, el vencimiento y la firma electrónica.
  const NO = '(?:n[o0]|num|numero)\\s*[.:º°]?\\s*(?:de\\s+)?', IGSS = { cuenta: /^cuenta\b/i, lote: new RegExp(`^${NO}referencia`, 'i'), fecha: /^fecha\s+(?:de\s+)?pago/i, tipo: /^tipo\s+de\s+pago/i, patrono: new RegExp(`^${NO}patron[oa]l?`, 'i'), recibo: new RegExp(`^${NO}recibo`, 'i'), vence: /^fecha\s+(?:de\s+)?vencimiento/i, firma: /^firma\s+electronica/i, total: /^total(?:\s+(?:a\s+pagar|pagado))?/i };
  const llano = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(), esEtq = (s) => Object.values(IGSS).some((re) => re.test(llano(s)));
  function igss(xs) {
    const val = (k) => {
      const e = xs.find((x) => IGSS[k].test(llano(x.s)) && (k !== 'cuenta' || !/^cuenta\s+(destino|acreditada)/i.test(llano(x.s)))); if (!e) return '';
      let v = sinDos(llano(e.s).replace(IGSS[k], '')) || sinDos(derecha(xs, e, 0.9 * Math.max(1, e.h / 24))), y = e.y;
      const bajo = (de) => orden(xs.filter((x) => x.y > de + 1 && x.y - de < e.h * 2.6 && x.x1 > e.x0 - e.h && !esEtq(x.s)))[0];
      if (!v) { const b = bajo(y); if (b) { v = sinDos(b.s); y = b.y; } }
      // La firma electrónica puede seguir en los renglones de abajo.
      if (k === 'firma') for (let i = 0; i < 4 && v; i += 1) { const b = bajo(y); if (!b || !/^[\w+/=-]{6,}$/.test(b.s.trim())) break; v += b.s.trim(); y = b.y; }
      return v;
    };
    const r = NUEVA(), cta = val('cuenta'), tot = val('total'), f = fechaHora(val('fecha'), true), ve = fechaHora(val('vence'), true);
    r.banco = bancoDe(xs); r.convenio = 'PAGO PLANILLA IGSS'; r.lote = val('lote').replace(/\s/g, ''); r.monto_total = plata(tot); r.moneda = monedaDe(tot) || (/USD/.test(cta) ? 'USD' : 'GTQ');
    r.cuenta_debitar = cta.match(/[xX*\d][xX*\d-]*\d{3,}/)?.[0]?.replace(/-+$/, '') || ''; r.empresa = cta.match(/(?:Monetari[oa]s?|Ahorros?)\s*[-—]\s*(.+?)\s*[-—]\s*(?:GTQ|USD)/i)?.[1] || '';
    // En una fotografía las X se leen de cualquier forma: quedan los últimos dígitos de la cuenta.
    if (!r.cuenta_debitar) { const n = cta.match(/^\S*?(\d{4,})(?=\s*[-—]|\s|$)/)?.[1]; if (n) r.cuenta_debitar = `XXXXXX${n.slice(-4)}`; } else if (/^[x0]{3,}[0-9]{4}$/i.test(r.cuenta_debitar)) r.cuenta_debitar = `XXXXXX${r.cuenta_debitar.slice(-4)}`; if (f) { r.fecha = f.fecha; r.fecha_aplicacion = f.hora; }
    r.datos = { formato: 'IGSS', patrono: val('patrono'), recibo: val('recibo'), vencimiento: ve?.fecha || '', firma: val('firma').replace(/\s/g, '') };
    if (r.monto_total) r.lineas.push(pago({ tipo: 'IMPUESTO', cuenta: 'IGSS', identificador: r.datos.recibo, nombre: 'INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL', descripcion: 'PLANILLA IGSS', monto: r.monto_total, numeros: [] }));
    if (!r.lote) r.lote = r.datos.recibo.replace(/\s/g, '');
    return r;
  }

  // Cualquier otro comprobante: cada dato se busca por sus etiquetas, al lado o debajo de ellas. El orden es la preferencia.
  const LEX = { lote: [/^no de lote$/, /^nota (de )?debito$/, /^(no|numero|num)( de)? (autorizacion|transferencia|transaccion|documento|comprobante|referencia|boleta)$/, /^(autorizacion|referencia|comprobante|documento|transaccion)$/, /^(no|numero)( de)? (operacion|proceso)$/, /^codigo de (autorizacion|transaccion|referencia)$/],
    debito: [/^(no |numero )?(de )?cuenta (a )?(debito|debitar|debitada|origen)$/, /^cuenta (de )?origen$/, /^(desde|de) (la )?cuenta$/, /^cuenta (monetaria|empresarial)$/, /^cuenta$/], nomdeb: [/^nombre (de la )?cuenta (debito|origen)$/, /^nombre (de la )?empresa$/, /^(ordenante|titular)$/],
    credito: [/^(no |numero )?(de )?cuenta (a )?(credito|acreditar|acreditada|destino|(del )?beneficiario)$/, /^cuenta (de )?destino$/, /^(a|hacia) (la )?cuenta$/], nombre: [/^nombre (de la )?cuenta (credito|destino)$/, /^(nombre )?(del )?(beneficiario|destinatario)$/, /^titular (de la )?cuenta destino$/, /^pagado a$|^nombre$/],
    bancod: [/^banco (destino|(del )?beneficiario)$/], concepto: [/^(concepto|descripcion|motivo|comentario|detalle|observaciones)( de (la )?transferencia| del pago)?$/], moneda: [/^moneda$/, /^tipo de moneda$/], monto: [/^(monto|valor|importe)( (total|debitado|a debitar|transferido|acreditado|pagado|de la transferencia))?$/, /^total( a debitar| debitado)?$/],
    comision: [/^(comision|cargo)( bancaria| por servicio| por transferencia)?$/], cambio: [/^(tipo|tasa) de cambio$/], fecha: [/^fecha (y hora )?(de )?(la )?(operacion|aplicacion|transaccion|transferencia|pago)$/, /^fecha (programada|efectiva)$/, /^fecha( y hora)?$/, /^fecha de creacion$/], estado: [/^(estado|estatus)( de (la )?transferencia)?$/], usuario: [/^usuario( creador| que autoriza| autorizador)?$/] };
  function general(xs) {
    const partes = xs.map((x) => { const m = x.s.match(/^([^:\d]{3,40}):\s*(\S.*)$/), n = norm(m ? m[1] : x.s), k = Object.keys(LEX).find((q) => LEX[q].some((re) => re.test(n))); return { x, n, k, v: m ? m[2].trim() : null }; }), etq = new Map(partes.filter((p) => p.k).map((p) => [p.x, p]));
    // Debajo: renglones seguidos en la misma columna, hasta la siguiente etiqueta.
    const bajo = (e) => { const out = []; let y = e.y, h = e.h; for (;;) { const f = orden(xs.filter((x) => x.y > y + 1 && x.y - y < h * 2.15 && x.x0 < Math.max(e.x1, e.x0 + 120) + h * 6 && x.x1 > e.x0 - h * 6 && (Math.abs(x.x0 - e.x0) < h || Math.abs((x.x0 + x.x1) / 2 - (e.x0 + e.x1) / 2) < h * 1.6)))[0]; if (!f || etq.has(f) || /:$/.test(f.s.trim())) break; out.push(f.s.trim()); y = f.y; if (out.length > 3) break; } return out.join(' '); };
    const val = (k, ok = () => true) => { for (const re of LEX[k]) for (const p of partes) if (p.k === k && re.test(p.n)) { const v = p.v ?? (sinDos(derecha(xs.filter((x) => x === p.x || !etq.has(x)), p.x)) || sinDos(bajo(p.x))); if (v && ok(v)) return v; } return ''; };
    const r = NUEVA(), dig = (v) => /\d{3,}/.test(v), mt = val('monto', (v) => plata(v) > 0), todo = xs.map((x) => x.s).join(' ');
    r.banco = bancoDe(xs); r.lote = val('lote', dig).match(/[A-Z]{0,5}-?\d[\d-]*/i)?.[0] || ''; r.monto_total = plata(mt); r.moneda = monedaDe(`${val('moneda')} `) || monedaDe(mt) || monedaDe(todo.match(/(US\$|\$|\bQ\.?)\s*\d/)?.[0] || '');
    r.cuenta_debitar = val('debito', dig).match(/[xX*\d][xX*\d-]*\d{3,}(?:-\d+)*/)?.[0] || ''; if (!r.cuenta_debitar) r.cuenta_debitar = xs.map((x) => x.s.match(/\b\d{1,3}\s*-\s*\d{4,8}\s*-\s*\d\b/)?.[0].replace(/\s/g, '')).find(Boolean) || '';
    r.empresa = val('nomdeb'); r.usuario_creador = val('usuario'); r.convenio = orden(xs).map((x) => x.s.trim()).find((s) => /^(transferencia|pago|comprobante|constancia)\b/i.test(s) && s.length < 60) || 'TRANSFERENCIA'; if (!r.banco && /^\d{2,3}-\d{4,8}-\d$/.test(r.cuenta_debitar)) r.banco = 'G&T'; if (/\bach\b/i.test(todo) && !/ach/i.test(r.convenio)) r.convenio += ' ACH';
    const dm = r.banco !== 'INDUSTRIAL', fe = fechaHora(val('fecha', (v) => fechaHora(v, dm)) || todo, dm); if (fe) { r.fecha = fe.fecha; r.fecha_aplicacion = fe.hora; } const tc = numero(val('cambio')); if (tc > 1) r.tipo_cambio = tc;
    const tabla = interpretar([xs], false, true).lineas.map((l) => pago(l)), com = plata(val('comision')) || 0;
    if (tabla.length) { r.lineas = tabla; r.operaciones = tabla.length; const t = Math.round(tabla.reduce((a, l) => a + l.monto, 0) * 100) / 100; if (!r.monto_total || r.monto_total < t) r.monto_total = t; }
    else if (r.monto_total) r.lineas.push(pago({ cuenta: val('credito', dig).match(/[\dxX*][\dxX* -]*\d/)?.[0].replace(/\s/g, '') || '', nombre: val('nombre'), banco: val('bancod'), descripcion: val('concepto'), estatus: val('estado'), monto: r.monto_total }));
    if (com > 0 && r.lineas.length && com < r.monto_total) { r.lineas.push(pago({ tipo: 'COMISION', nombre: 'Comisión del banco', descripcion: 'COMISIÓN BANCARIA', monto: com, numeros: [] })); r.monto_total = Math.round((r.lineas.reduce((a, l) => a + l.monto, 0)) * 100) / 100; }
    return r;
  }

  // ---------- Notas de crédito y de débito del banco ----------
  // Nombre pegado y recortado por el banco («MIEMPRESASA» = MI EMPRESA, SOCIEDAD ANONIMA): es la misma empresa.
  const pegado = (t) => norm(t).replace(/ /g, '').replace(/(sociedadanonima|sa)$/, '');
  function mismaEmpresa(a, b) { const x = pegado(a), y = pegado(b); return x.length >= 5 && y.length >= 5 && (y.startsWith(x) || x.startsWith(y)); }
  // Qué es la operación según su descripción: { clase, tipo, nombre, numero, usd, tc }.
  function clasificar(desc, empresa, credito) {
    const t = String(desc || '').replace(/\s+/g, ' ').trim(), n = norm(t); let m;
    if (/(compra|venta) de (dolares|divisas|us)/.test(n)) { m = t.match(/([\d,]+(?:\.\d{2})?)\s*\.?\s*T\.?\s*C\.?\s*:?\s*-?\s*([\d.]+)/i); return { clase: 'TRASPASO', tipo: 'PAGO', nombre: /venta/.test(n) ? 'Venta de dólares' : 'Compra de dólares', usd: m ? numero(m[1]) : null, tc: m ? parseFloat(m[2]) || null : null }; }
    if (/traspaso|traslado de fondos|transferencia entre (fondos|cuentas)|cuentas? propias?/.test(n)) return { clase: 'TRASPASO', tipo: 'PAGO', nombre: 'Traspaso de fondos entre cuentas' };
    if (/intereses/.test(n) && credito) return { clase: 'INTERESES', tipo: 'PAGO', nombre: 'Intereses del banco' };
    if (/comision|cargo por (servicio|manejo)/.test(n)) return { clase: 'COMISION', tipo: 'COMISION', nombre: 'Comisión del banco' };
    if (/declaraguate|tesoreria nac|\bsat\b|\bisr\b|\biva\b|impuesto/.test(n) && !credito) return { clase: 'IMPUESTO', tipo: 'IMPUESTO', nombre: /\bisr\b/.test(n) ? 'Impuesto sobre la renta (ISR)' : 'SUPERINTENDENCIA DE ADMINISTRACIÓN TRIBUTARIA' };
    // «Transferencia de fondos» no dice a quién se le pagó: queda por identificar.
    if (/transferencia de fondos/.test(n)) return { clase: credito ? 'OTRO' : 'PAGO', tipo: 'PAGO', nombre: '' };
    m = t.match(/DOC\.?\s*(?:NO\.?)?\s*(\d+)\s+EMP\.?\s*:\s*(.+)$/i);
    let quien = m ? m[2] : (t.match(/^(?:CREDITO|CRÉDITO|DEBITO|DÉBITO)\s+(?:ACH|TRANSFERENCIA|TRANSF\.?)\s*(?:(?:DE|A)\s+)?(.*)$/i) || [])[1]; const num = m ? m[1] : (t.match(/\b(?:FACT?(?:URA)?S?)\.?\s*(?:NO\.?)?\s*(\d{4,12})\b/i) || [])[1] || '';
    if (quien) {
      // «CLIENTE, S.A.,MI EMPRESA, SOCIEDAD ANONIMA 123»: el nombre propio y el número del final no son de la otra parte.
      const w = norm(empresa).split(' ').find((x) => x.length > 3), k = w ? norm(quien).indexOf(w) : -1;
      if (k > 5) { const i = quien.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').lastIndexOf(w); if (i > 5) quien = quien.slice(0, i); }
      quien = quien.replace(/[\s,;]*\d{6,}\s*$/, '').replace(/[\s,;.-]+$/, (x) => (/^\./.test(x) ? '.' : '')).replace(/^\W+/, '').trim(); if (/^(IFT|LBTR|ACH|INTERBANCARI[OA])$/i.test(quien)) quien = '';
      if (quien && mismaEmpresa(quien, empresa)) return { clase: 'TRASPASO', tipo: 'PAGO', nombre: 'Traspaso desde otra cuenta de la empresa' };
    }
    return { clase: credito ? 'CLIENTE' : 'PAGO', tipo: 'PAGO', nombre: quien || '', numero: num };
  }
  const CLASES = { TRASPASO: 'Traspaso entre cuentas', CLIENTE: 'Pago de cliente', INTERESES: 'Intereses', COMISION: 'Comisión', IMPUESTO: 'Impuestos', PAGO: 'Pago', OTRO: 'Por identificar' };
  const esNota = (t) => /^nota (de )?(credito|debito)( bancari[ao])?$/m.test(t) && /\b(cargo|abono|acreditad[oa]|debitad[oa])\b|apreciable cuenta/.test(t) && !/cuenta destino|beneficiario/.test(t);
  function notaBanco(xs) {
    const r = NUEVA(), filas = []; orden(xs).forEach((x) => { const u = filas[filas.length - 1]; if (u && Math.abs(u.y - x.y) <= Math.max(3, x.h * 0.4)) u.xs.push(x); else filas.push({ y: x.y, xs: [x] }); }); filas.forEach((f) => { f.xs.sort((a, b) => a.x0 - b.x0); f.t = f.xs.map((x) => x.s).join(' ').replace(/\s+/g, ' ').trim(); f.n = norm(f.t); });
    const credito = /^nota (de )?credito/m.test(filas.map((f) => f.n).join('\n')), todo = filas.map((f) => f.t).join('\n'), fila = (re) => filas.findIndex((f) => re.test(f.n)), tras = (i, re) => (i < 0 ? '' : filas[i].t.replace(re, '').trim());
    r.banco = bancoDe(xs); r.convenio = credito ? 'NOTA DE CRÉDITO' : 'NOTA DE DÉBITO'; r.empresa = (todo.match(/Sr\.?\s*\(?\s*e?s?\s*\)?\s*:?\s*(.+)/i) || [])[1]?.trim() || '';
    r.cuenta_debitar = ((todo.match(/cuenta\s*(?:no\.?|n[uú]mero)?\s*:?\s*\(?\s*([\dxX*][\dxX* -]{3,}\d)/i) || [])[1] || '').replace(/\s/g, ''); r.lote = (tras(fila(/^(no )?documento\b.*\d/), /^[^\d]*/).match(/^[\d-]+/) || [])[0] || '';
    const id = fila(/^descripcion\b|^concepto\b/), im = filas.findIndex((f, i) => i > id && /^(monto|valor|total)\b.*\d/.test(f.n)), iF = filas.findIndex((f, i) => i < (id < 0 ? 99 : id) && i > fila(/^(no )?documento\b/) && /^fecha\b.*\d/.test(f.n));
    r.monto_total = plata(tras(im, /^[^\d]*/)); r.moneda = monedaDe(im >= 0 ? filas[im].t.replace(/^\D*?:/, ' ') : '');
    const f = fechaHora(tras(iF >= 0 ? iF : fila(/^fecha\b.*\d/), /^[^\d]*/).replace(/hora/i, ' '), true); if (f) { r.fecha = f.fecha; r.fecha_aplicacion = f.hora; }
    const desc = id < 0 ? '' : [tras(id, /^(descripci[oó]n|concepto)\s*:?\s*/i), ...filas.slice(id + 1, im > id ? im : id + 1).map((x) => x.t)].join(' ').trim(), k = clasificar(desc, r.empresa, credito);
    r.tipo_convenio = CLASES[k.clase]; r.datos = { formato: 'NOTA', naturaleza: credito ? 'CREDITO' : 'DEBITO', clase: k.clase, numero: k.numero || '', usd: k.usd || null, tc: k.tc || null };
    if (r.monto_total) r.lineas.push(pago({ tipo: k.tipo, nombre: k.nombre, descripcion: desc, monto: r.monto_total, numeros: k.clase === 'PAGO' && k.numero ? [k.numero] : [] }));
    return r;
  }

  // Reconoce de qué banco y formato es cada página.
  function boletas(paginas, ocr, nombre = '') {
    const rs = formatos(paginas, ocr); if (!rs.length) return rs; const arch = ` ${norm(nombre)} `;
    // Si el documento no dice el banco, lo dice el nombre del archivo.
    rs.forEach((r) => { if (!r.banco) r.banco = DE_ARCHIVO.find(([, re]) => re.test(arch))?.[0] || null; });
    return rs;
  }
  const DE_ARCHIVO = [['G&T', / g ?(y )?t | gyt | continental/], ['BANRURAL', /banrural/], ['INDUSTRIAL', /industrial| bi /], ['BAC', / bac | credomatic/], ['PROMERICA', /promerica/], ['AGROMERCANTIL', /agromercantil| bam /], ['FICOHSA', /ficohsa/], ['INTERBANCO', /interbanco/], ['CHN', / chn /]];
  function formatos(paginas, ocr) {
    const pg = paginas.map((p) => juntar(p, ocr)), txt = (xs) => xs.map((x) => norm(x.s)).join('\n'), todo = pg.map(txt).join('\n');
    if (/^no de lote/m.test(todo) || /^cuenta a debitar/m.test(todo)) { const r = interpretar(paginas, ocr); if (r.lote || r.lineas.length) return [{ ...r, banco: 'INDUSTRIAL' }]; }
    const out = [];
    pg.forEach((xs) => {
      const t = txt(xs); let rs;
      if (/planillas? (del? )?igss|pago (del? )?igss/.test(t) || (/(no|numero) (de )?patron/.test(t) && /(no|numero) (de )?recibo/.test(t))) rs = [igss(xs)];
      else if (/detalle de transferencia ach/.test(t) && /no de transferencia/.test(t)) rs = [biAch(xs)];
      else if (/transferencia al exterior/.test(t)) rs = [gytExterior(xs)];
      else if (/transferencias a terceros/.test(t) && xs.some((x) => /^[A-Z]{2,5}-\d+$/.test(x.s.trim()))) rs = gytTerceros(xs);
      else if (/codigo del formulario/.test(t) && /importe pagado|monto pagado|total pagado/.test(t)) rs = [impuesto(xs)];
      else if (esNota(t)) rs = [notaBanco(xs)];
      else rs = [general(xs)];
      rs.filter((r) => r.lineas.length || (r.lote && r.monto_total)).forEach((r) => { const y = out.find((o) => o.lote && o.lote === r.lote && o.cuenta_debitar === r.cuenta_debitar); if (y && y.lineas.length && r.lineas.length && /TERCEROS/.test(r.convenio)) { y.lineas.push(...r.lineas); y.operaciones += r.operaciones; y.monto_total = Math.round((y.monto_total + r.monto_total) * 100) / 100; } else if (!y) out.push(r); });
    });
    if (out.length) return out;
    // Fotografía del Pago Electrónico con el encabezado ilegible.
    const r = interpretar(paginas, ocr); return r.lineas.length || r.lote ? [{ ...r, banco: 'INDUSTRIAL' }] : [];
  }


  async function reconocer(lienzo, avance) {
    const T = await script(TESS, 'Tesseract');
    if (!obrero) { avance('Preparando la lectura de imágenes (la primera vez tarda un poco)…'); obrero = await T.createWorker('spa'); }
    avance('Leyendo la boleta escaneada…');
    const { data } = await obrero.recognize(lienzo);
    return (data.words || []).filter((w) => (w.confidence > 20 || /\d{4}[-—](moneta|ahorro)/i.test(w.text)) && !/^[|_—\-[\]]+$/.test(w.text)).map((w) => ({ s: w.text, x0: w.bbox.x0, x1: w.bbox.x1, y: w.bbox.y1, h: Math.max(8, w.bbox.y1 - w.bbox.y0) }));
  }
  // Textos del documento con su posición, por página.
  async function extraer(file, avance = () => {}) {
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
    return { paginas, ocr };
  }
  // Lista de boletas del archivo. Una lista vacía: no se reconoció y se completa a mano.
  async function leer(file, avance = () => {}) {
    // Consulta de transferencias por lote: el Excel trae un pago por fila.
    if (window.BOLETA_LOTE?.esExcel(file)) return (await window.BOLETA_LOTE.leer(file, avance)).map((r) => ({ ...r, ocr: false, lector: VERSION }));
    const { paginas, ocr } = await extraer(file, avance);
    return boletas(paginas, ocr, file.name).map((r) => ({ ...r, ocr, lector: VERSION }));
  }
  // Los documentos que se cargaron con una versión anterior del lector se vuelven a leer solos.
  const VERSION = 2;
  window.BOLETA_LECTOR = { VERSION, mismaEmpresa, clasificar, leer, extraer, juntar, boletas, interpretar, facturas, unir, fechaHora, norm };
})();
