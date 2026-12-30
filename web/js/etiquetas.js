// Etiquetas con código de barras de todo el sistema (script 612), con el dato clave en una franja negra al pie.
//   Tipos: PRODUCTO (una por unidad), ACTIVO (activos fijos) y BULTO (cajas: cantidad y «caja 1 de 4»).
//   La medida, el papel y los datos salen de Inventarios › Catálogos › Parámetros módulo › Etiquetas (tabla
//   parametros_etiquetas); si la empresa no los tiene, se proponen según su tipo de venta.
//   window.ETIQUETAS.abrir({ loc, titulo, documento, proveedor, articulos, activos }) muestra la ventana de impresión:
//     articulos: [{ producto_id, cantidad, lote, esSerie, fabricacion, vence, omitir }]; activos: filas de af_activos.
//   La etiqueta impresa va siempre en español; se dibuja en milímetros y la muestra es igual a la impresión.
(function () {
  const { esc } = window.UI;
  const SEP = 3; // separación entre etiquetas del rollo y de la hoja (mm)
  const HOJA = { ancho: 215.9, alto: 279.4, margen: 8, minimo: 5 };
  const MAX = 99999;     // por renglón; el total no tiene límite
  // Por envío a la impresora (con más, se imprimen por partes seguidas): el navegador tarda mucho más con cada página que se agrega.
  const TANDA = { ROLLO: 1500, CARTA: 100 }; // filas del rollo u hojas carta
  const PAGINA = 100;    // renglones de la ventana que se dibujan a la vez
  const TIPOS = {
    PRODUCTO: { t: 'Productos o artículos', icono: 'ti-package', ayuda: 'Una etiqueta por unidad, para el producto o el estante.' },
    ACTIVO: { t: 'Activos fijos', icono: 'ti-device-desktop', ayuda: 'Identifica el activo para la toma física.' },
    BULTO: { t: 'Cajas y bultos', icono: 'ti-box', ayuda: 'Una por caja recibida, con su cantidad y la compra.' }
  };
  const DATOS = {
    PRODUCTO: { empresa: 'Empresa', marca: 'Marca', codigo: 'Código', lote: 'Lote o serie', fabricacion: 'Fabricación', vence: 'Vencimiento', precio: 'Precio', ubicacion: 'Ubicación', dato: 'Dato del artículo', proveedor: 'Proveedor' },
    ACTIVO: { empresa: 'Empresa', serie: 'Serie', marca: 'Marca y modelo', ubicacion: 'Ubicación', responsable: 'Responsable', proveedor: 'Proveedor' },
    BULTO: { empresa: 'Empresa', codigo: 'Código', lote: 'Lote o serie', vence: 'Vencimiento', cantidad: 'Cantidad', documento: 'Compra', proveedor: 'Proveedor' }
  };
  const MEDIDAS = [[32, 25], [38, 25], [50, 25], [50, 30], [60, 30], [60, 40], [40, 60], [70, 40], [80, 50], [100, 50], [100, 70], [100, 100], [100, 150]];
  // Propuesta por giro del negocio: medida y datos del producto, y qué se escribe en «Dato del artículo».
  const GIROS = {
    MEDICAMENTOS: { t: 'Medicamentos y farmacia', m: [50, 25], d: ['lote', 'vence', 'precio', 'dato'], dato: 'Registro sanitario o conservación' },
    INSUMOS_MEDICOS: { t: 'Insumos y equipo médico', m: [50, 30], d: ['marca', 'codigo', 'lote', 'vence', 'dato'], dato: 'Registro sanitario o esterilidad' },
    PERECEDEROS: { t: 'Alimentos y perecederos', m: [50, 30], d: ['lote', 'fabricacion', 'vence', 'precio', 'dato'], dato: 'Conservación: 2 a 5 °C' },
    COSMETICOS: { t: 'Cosméticos e higiene', m: [38, 25], d: ['lote', 'vence', 'precio'], dato: 'Tono o contenido' },
    AGROPECUARIO: { t: 'Agropecuario y veterinario', m: [60, 40], d: ['marca', 'lote', 'fabricacion', 'vence', 'precio', 'dato'], dato: 'Registro MAGA o uso' },
    GENERAL: { t: 'Comercio general', m: [38, 25], d: ['codigo', 'precio'], dato: 'Presentación' },
    FERRETERIA: { t: 'Ferretería y repuestos', m: [60, 30], d: ['marca', 'codigo', 'precio', 'ubicacion', 'dato'], dato: 'Medida o aplicación' },
    ROPA: { t: 'Ropa y calzado', m: [40, 60], d: ['empresa', 'marca', 'codigo', 'precio', 'dato'], dato: 'Talla y color' },
    TECNOLOGIA: { t: 'Tecnología y electrónica', m: [50, 30], d: ['marca', 'codigo', 'lote', 'precio', 'dato'], dato: 'Garantía' }
  };
  const giroDe = (venta) => ({ MEDICAMENTOS: 'MEDICAMENTOS', PERECEDEROS: 'PERECEDEROS' }[venta] || 'GENERAL');
  function propuesta(giro) {
    const g = GIROS[giro] || GIROS.GENERAL, conLote = g.d.includes('lote');
    return {
      PRODUCTO: { ancho: g.m[0], alto: g.m[1], papel: 'ROLLO', columnas: 1, datos: g.d.slice() },
      ACTIVO: { ancho: 50, alto: 25, papel: 'ROLLO', columnas: 1, datos: ['empresa', 'serie', 'ubicacion'] },
      BULTO: { ancho: 100, alto: 50, papel: 'ROLLO', columnas: 1, datos: ['empresa', 'codigo', ...(conLote ? ['lote'] : []), ...(g.d.includes('vence') ? ['vence'] : []), 'cantidad', 'documento', 'proveedor'] }
    };
  }
  const completar = (giro, formatos) => { const p = propuesta(giro); return Object.fromEntries(Object.keys(TIPOS).map((t) => [t, { ...p[t], ...(formatos?.[t] || {}) }])); };

  // Parámetros de la empresa: los guardados o los propuestos por su tipo de venta.
  async function parametros(loc) {
    const sb = window.FIN.sb;
    const [p, l] = await Promise.all([
      sb.from('parametros_etiquetas').select('*').eq('localidad_id', loc).maybeSingle(),
      sb.from('localidades').select('id, codigo, nombre_comercial, tipo_venta').eq('id', loc).maybeSingle()
    ]);
    const giro = p.data?.giro || giroDe(l.data?.tipo_venta);
    return { fila: p.data || null, falta: !!p.error, empresa: l.data || null, giro, tipo_precio_id: p.data?.tipo_precio_id || null, formatos: completar(giro, p.data?.formatos) };
  }

  // ---------- Dibujo de la etiqueta (milímetros) ----------
  const CSS = `*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .etq{position:relative;display:flex;flex-direction:column;overflow:hidden;background:#fff;color:#000;font-family:Arial,Helvetica,sans-serif;line-height:1.12}
    .etq p{margin:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.etq .c{flex:1;min-height:0;display:flex;flex-direction:column}
    .etq .n{font-weight:700;white-space:normal;display:-webkit-box;-webkit-box-orient:vertical;overflow-wrap:anywhere}.etq .f{display:flex;justify-content:space-between;align-items:baseline;gap:1mm}.etq .f p:last-child:not(:first-child){flex:none;font-weight:700}
    .etq .b{margin-top:auto;text-align:center;line-height:0}.etq .z{flex:none;display:flex;justify-content:space-between;align-items:center;gap:1.5mm;background:#000;color:#fff;font-weight:700}.etq .z p:last-child:not(:first-child){flex:none}`;
  const dia = (x) => { const m = String(x || '').match(/^(\d{4})-(\d\d)-(\d\d)/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; };
  const n1 = (x) => Math.round(x * 100) / 100;
  const cant = (x) => Number(x || 0).toLocaleString('es-GT', { maximumFractionDigits: 3 });
  const plata = (x) => `Q ${Number(x || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  // Barras al ancho disponible: el módulo se ajusta a los puntos de la impresora térmica (203 ppp = 0.125 mm).
  function barras(codigo, solo39, ancho) {
    const B = window.PRODUCTO_BARRAS; if (!B || !codigo) return null;
    const svg = B.svg(codigo, 40, solo39), mods = Number((svg.match(/viewBox="0 0 ([\d.]+)/) || [])[1]) || 0; if (!mods) return null;
    const ean = !solo39 && /^\d{12,13}$/.test(codigo), crudo = ancho / (mods + (ean ? 0 : 12));
    const mod = Math.max(crudo, 0) >= 0.125 ? Math.floor(crudo / 0.125) * 0.125 : crudo;
    // Todas las barras en un solo trazo: miles de etiquetas se dibujan mucho más rápido.
    const trazo = svg.replace(/>(<rect.*)<\/svg>$/, (_, rs) => `><path d="${rs.replace(/<rect x="([\d.]+)" y="0" width="([\d.]+)" height="([\d.]+)"\/>/g, 'M$1 0h$2v$3h-$2z')}"/></svg>`);
    return { mod, html: (alto) => trazo.replace(/width="[^"]*" height="[^"]*" preserve/, `style="width:${n1(mods * mod)}mm;height:${n1(alto)}mm" preserve`) };
  }
  // Ancho de cada palabra en negrita, en veces el tamaño de la letra, y renglones que ocupan en un ancho dado.
  let lapiz = null; const anchos = new Map();
  function palabras(t) {
    lapiz = lapiz || document.createElement('canvas').getContext('2d'); lapiz.font = 'bold 100px Arial, Helvetica, sans-serif'; if (anchos.size > 20000) anchos.clear();
    return String(t || '').split(/\s+/).filter(Boolean).map((p) => { if (!anchos.has(p)) anchos.set(p, lapiz.measureText(p).width / 100); return anchos.get(p); });
  }
  function renglones(ps, ancho) {
    const m = ancho * 0.985; let n = 1, x = 0;
    ps.forEach((w) => { if (x && x + 0.28 + w <= m) x += 0.28 + w; else { if (x) n++; if (w > m) { const k = Math.ceil(w / m * 1.05); n += k - 1; x = m; } else x = w; } });
    return n;
  }
  // d: datos ya listos del artículo, activo o bulto. Devuelve { html, estrecha } (estrecha: el lector puede no leerla).
  function dibujar(tipo, f, d) {
    const W = Number(f.ancho), H = Number(f.alto), hay = (k) => f.datos.includes(k), s = Math.min(1.6, Math.max(0.8, Math.min(W / 46, H / 25)));
    const pad = 1.5 * s, cod = String(d.codigo || '').trim().toUpperCase(), une = (xs) => xs.filter(Boolean).join(' · ');
    let marca = '', detalle = '', pieI = cod, pieD = '', zI = '', zD = '';
    if (tipo === 'ACTIVO') {
      marca = hay('empresa') ? d.empresa : '';
      detalle = une([hay('marca') && d.marca, hay('serie') && d.serie && `Serie ${d.serie}`, hay('ubicacion') && d.ubicacion, hay('responsable') && d.responsable]);
      zI = 'ACTIVO FIJO'; zD = 'NO REMOVER';
    } else {
      const lote = hay('lote') && d.lote ? `${d.esSerie ? 'Serie' : 'Lote'} ${d.lote}` : '', vence = hay('vence') && d.vence ? `VENCE ${dia(d.vence)}` : '';
      const precio = tipo === 'PRODUCTO' && hay('precio') && Number(d.precio) > 0 ? plata(d.precio) : '';
      marca = une([hay('empresa') && d.empresa, hay('marca') && d.marca]);
      detalle = une([hay('dato') && d.dato, hay('fabricacion') && d.fabricacion && `Elab. ${dia(d.fabricacion)}`, hay('codigo') && d.articulo && d.articulo !== cod && `Cód. ${d.articulo}`, hay('ubicacion') && d.ubicacion && `Ubic. ${d.ubicacion}`,
        tipo === 'BULTO' && hay('documento') && d.documento]);
      if (tipo === 'BULTO') pieD = hay('cantidad') ? `${cant(d.cantidad)} u.` : '';
      else if (lote || vence) pieD = precio;
      // La franja lleva el lote y el vencimiento; si el producto no los tiene, el precio o la caja.
      if (lote || vence) { zI = lote; zD = vence; } else if (precio) { zI = d.articulo || ''; zD = precio; } else if (tipo === 'BULTO') zI = d.de > 1 ? '' : d.articulo || d.empresa || ''; else zI = d.articulo || d.empresa || '';
      if (tipo === 'BULTO' && d.de >= 1) { if (!vence) zD = `CAJA ${d.n} DE ${d.de}`; else marca = une([`Caja ${d.n} de ${d.de}`, marca]); }
      if (!zI && zD) { zI = zD.startsWith('VENCE') ? 'VENCE' : ''; if (zI) zD = zD.slice(6); }
    }
    let fN = 2.9 * s; const fS = Math.max(1.9, 2.05 * s), fP = Math.max(2, 2.3 * s), hN = 2.9 * s * 1.12, hS = fS * 1.2, hP = fP * 1.3, hZ = 4.3 * s;
    const b = barras(cod, tipo === 'ACTIVO', W - pad * 2);
    // Alto que queda para las barras: si es poco se quita primero la empresa y la marca, después el segundo renglón del nombre.
    // El proveedor va junto a los demás datos si caben en un renglón; si no, en el suyo. Los renglones largos reducen su letra.
    const largo = (t) => [...String(t)].reduce((n, x) => n + (/[A-ZÁÉÍÓÚÑ0-9]/.test(x) ? 0.68 : 0.5), 0) * fS, util = W - pad * 2, letra = (t) => n1(Math.max(Math.min(fS, 1.5), Math.min(fS, (fS * util) / Math.max(1, largo(t))))), prov = hay('proveedor') ? String(d.proveedor || '').trim().replace(/[,\s]+sociedad an[óo]nima\.?$/i, ', S.A.') : '';
    // Un nombre que ni con la letra más chica cabe en un renglón se parte en dos.
    const parte = (t) => { if (largo(t) * Math.min(1, 1.5 / fS) <= util) return [t]; const p = t.split(' '); let i = p.length - 1; while (i > 1 && largo(p.slice(0, i).join(' ')) > largo(p.slice(i).join(' ')) * 1.15) i--; return [p.slice(0, i).join(' '), p.slice(i).join(' ')]; };
    let det = !prov ? [detalle] : largo(une([detalle, prov])) <= util ? [une([detalle, prov])] : [detalle, ...parte(prov)]; det = det.filter(Boolean);
    const letrasN = palabras(d.nombre), topeN = H >= 45 ? 3 : 2;
    let reng = Math.min(topeN, renglones(letrasN, util / fN));
    const queda = () => H - hZ - pad * 1.7 - hP - reng * hN - (marca ? hS : 0) - det.length * hS - 0.8 * s;
    const minimo = b ? Math.min(6.5, (det.length > 1 ? 4.4 : 5) * s) : 0;
    if (queda() < minimo) marca = '';
    if (queda() < minimo && reng > 1) reng = 1;
    while (det.length && queda() < minimo - 1.5) det.shift(); // el proveedor es lo último que se quita
    const hB = Math.max(3, Math.min(queda(), H * 0.42));
    // Un nombre largo reduce su letra (y gana renglones en el mismo alto) hasta quedar completo.
    const altoN = reng * hN;
    for (;; fN -= 0.05) { const caben = Math.max(1, Math.floor(altoN / (fN * 1.12) + 1e-6)), n = renglones(letrasN, util / fN); reng = Math.min(caben, n); if (n <= caben || fN <= 1.35) break; }
    const fZ = Math.min(2.6 * s, (W - pad * 2 - 1.5) / Math.max(1, (`${zI}${zD}`.length) * 0.62));
    return {
      estrecha: !!b && b.mod < 0.19,
      html: `<div class="etq" style="width:${W}mm;height:${H}mm"><div class="c" style="padding:${n1(pad * 0.9)}mm ${n1(pad)}mm ${n1(pad * 0.5)}mm">
        ${marca ? `<p style="font-size:${n1(fS)}mm">${esc(marca)}</p>` : ''}<p class="n" style="font-size:${n1(fN)}mm;-webkit-line-clamp:${reng};max-height:${n1(reng * fN * 1.12 + 0.2)}mm">${esc(d.nombre || '')}</p>
        ${det.map((t) => `<p style="font-size:${letra(t)}mm">${esc(t)}</p>`).join('')}
        ${b ? `<div class="b">${b.html(hB)}</div>` : ''}<div class="f"><p style="font-size:${n1(fP)}mm">${esc(pieI)}</p>${pieD ? `<p style="font-size:${n1(fP * 1.25)}mm">${esc(pieD)}</p>` : ''}</div></div>
        <div class="z" style="height:${n1(hZ)}mm;padding:0 ${n1(pad)}mm;font-size:${n1(fZ)}mm"><p>${esc(zI)}</p>${zD ? `<p>${esc(zD)}</p>` : ''}</div></div>`
    };
  }
  // Muestra dentro de la pantalla: raíz aislada, con los mismos estilos de la impresión y a escala para que quepa.
  function muestra(caja, tipo, f, d, maxAncho = 230, maxAlto = 120) {
    const r = caja.shadowRoot || caja.attachShadow({ mode: 'open' }), mm = 96 / 25.4, k = Math.min(maxAncho / (f.ancho * mm), maxAlto / (f.alto * mm), 2);
    const x = dibujar(tipo, f, d);
    r.innerHTML = `<style>${CSS}:host{display:block}.m{width:${n1(f.ancho * mm * k)}px;height:${n1(f.alto * mm * k)}px;margin:0 auto}.m>.etq{zoom:${n1(k)};outline:.25mm solid #8a94a3;border-radius:.6mm}</style><div class="m">${x.html}</div>`;
    return x;
  }
  const EJEMPLO = {
    PRODUCTO: { empresa: 'Empresa demo', nombre: 'Producto de ejemplo 500 mg caja x 100', codigo: '2010100000017', articulo: 'P-0017', marca: 'Marca', lote: 'L2406', fabricacion: '2026-06-15', vence: '2028-06-30', precio: 45, ubicacion: 'A-2-4', dato: '', proveedor: 'Proveedor demo' },
    ACTIVO: { empresa: 'Empresa demo', nombre: 'Computadora portátil 14 pulgadas', codigo: 'EQC-0004', serie: '5CD1234', marca: 'Marca X200', ubicacion: 'Contabilidad', responsable: 'Ana Ruiz', proveedor: 'Proveedor demo' },
    BULTO: { empresa: 'Empresa demo', nombre: 'Producto de ejemplo 500 mg caja x 100', codigo: '2010100000017', articulo: 'P-0017', lote: 'L2406', vence: '2028-06-30', cantidad: 24, documento: 'Compra 1250', proveedor: 'Proveedor demo', n: 1, de: 4 }
  };
  const ejemplo = (tipo, giro) => (tipo === 'PRODUCTO' ? { ...EJEMPLO.PRODUCTO, dato: GIROS[giro]?.dato || '', esSerie: giro === 'TECNOLOGIA' } : EJEMPLO[tipo]);

  // Reparto de la hoja carta: c columnas, r filas y n etiquetas por hoja. Sin «por_hoja» caben las que permite la separación
  // normal; con más, se juntan hasta tocarse (max es el tope que admite la medida).
  function cabida(f) {
    const w = Number(f.ancho), h = Number(f.alto), W = HOJA.ancho, H = HOJA.alto - 1, en = (L, x, m, s) => Math.max(1, Math.floor((L - 2 * m + s) / (x + s) + 1e-6));
    const c = en(HOJA.ancho, w, HOJA.margen, SEP), r = en(HOJA.alto, h, HOJA.margen, SEP), cM = Math.max(c, en(W, w, HOJA.minimo, 0)), rM = Math.max(r, en(H, h, HOJA.minimo, 0));
    const max = cM * rM, n = Math.min(max, Math.max(1, Math.floor(Number(f.por_hoja)) || c * r));
    if (n <= c * r) return { c, r: Math.ceil(n / c), n, normal: c * r, max, sx: SEP, sy: SEP, m: HOJA.margen };
    let k = c; while (k < cM && Math.ceil(n / k) > rM) k++;
    const q = Math.ceil(n / k), sep = (L, x, t) => (t > 1 ? Math.max(0, Math.min(SEP, Math.floor(((L - 2 * HOJA.minimo - t * x) / (t - 1)) * 10) / 10)) : 0);
    return { c: k, r: q, n, normal: c * r, max, sx: sep(W, w, k), sy: sep(H, h, q), m: HOJA.minimo };
  }
  // Columnas y filas que resultan, tope de la medida y aviso si lo pedido no cabe.
  const enHoja = (f, pedido = 0) => { const c = cabida(f); return pedido > c.max ? `<b class="etq-ojo">No caben ${pedido} de ${f.ancho} × ${f.alto} mm: el máximo es ${c.max}.</b>` : `${c.c} × ${c.r} en la hoja · caben hasta ${c.max}${c.n > c.normal ? ' · con menos separación' : ''}`; };
  // Devuelve una promesa que se cumple al cerrar la ventana de impresión del navegador.
  function imprimir(tipo, f, xs, { desde = 1, titulo = 'Etiquetas' } = {}) {
    const hs = xs.map((d) => dibujar(tipo, f, d).html), { v, imprimirYa } = window.FIN_IMPRESION();
    let pagina, cuerpo;
    if (f.papel === 'CARTA') {
      const { c, n, sx, sy, m } = cabida(f), todas = Array(Math.max(0, Math.min(n, desde) - 1)).fill('<div></div>').concat(hs.map((h) => h.replace('class="etq"', 'class="etq corte"'))), hojas = [];
      for (let i = 0; i < todas.length; i += n) hojas.push(`<section class="hoja">${todas.slice(i, i + n).join('')}</section>`);
      pagina = '@page{size:letter portrait;margin:0}';
      cuerpo = `<style>.hoja{display:grid;grid-template-columns:repeat(${c},${f.ancho}mm);grid-auto-rows:${f.alto}mm;gap:${sy}mm ${sx}mm;align-content:start;padding:${m}mm;height:${HOJA.alto - 0.5}mm;overflow:hidden;break-after:page}.hoja:last-child{break-after:auto}.corte{outline:.15mm dashed #999}</style>${hojas.join('')}`;
    } else {
      const c = Math.max(1, Number(f.columnas) || 1), filas = [];
      for (let i = 0; i < hs.length; i += c) filas.push(`<section class="fila">${hs.slice(i, i + c).join('')}</section>`);
      pagina = `@page{size:${n1(c * f.ancho + (c - 1) * SEP)}mm ${f.alto}mm;margin:0}`;
      cuerpo = `<style>.fila{display:flex;gap:${SEP}mm;height:${f.alto}mm;overflow:hidden;break-after:page}.fila:last-child{break-after:auto}</style>${filas.join('')}`;
    }
    v.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>${pagina}html,body{margin:0;padding:0}${CSS}</style></head><body>${cuerpo}</body></html>`);
    v.document.close();
    return new Promise((listo) => { setTimeout(() => { v.addEventListener('afterprint', () => listo(), { once: true }); imprimirYa(); }, 300); });
  }

  // ---------- Ventana de impresión ----------
  const trozos = (xs, n = 200) => { const r = []; for (let i = 0; i < xs.length; i += n) r.push(xs.slice(i, i + n)); return r; };
  async function porIds(tabla, campos, ids, col = 'id', de = 200) {
    const us = [...new Set(ids.filter(Boolean))]; if (!us.length) return [];
    const rs = await deA(6, trozos(us, de), (t) => window.FIN.sb.from(tabla).select(campos).in(col, t));
    const mal = rs.find((r) => r.error); if (mal) throw mal.error;
    return rs.flatMap((r) => r.data || []);
  }
  // Hace las tareas de a pocas a la vez, en orden; con miles de artículos no satura la conexión.
  async function deA(n, xs, hacer) {
    const r = []; let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, xs.length) }, async () => { while (i < xs.length) { const k = i++; r[k] = await hacer(xs[k]); } }));
    return r;
  }
  async function abrir({ loc, titulo = 'Etiquetas', documento = '', proveedor = '', articulos = [], activos = [], alGenerar = null, porUnidades = !!documento, propios = null }) {
    if (!window.PRODUCTO_BARRAS) return window.FIN.aviso('No se pudo dibujar el código de barras: recarga la página');
    if (!articulos.length && !activos.length) return window.FIN.aviso('No hay artículos ni activos para etiquetar');
    if (articulos.length + activos.length > 1000) window.FIN.aviso(`Preparando ${cant(articulos.length + activos.length)} artículos…`);
    const P = await parametros(loc), empresa = P.empresa?.nombre_comercial || ''; let leido, proveedores = [];
    try { leido = propios ? [propios, [], [], [], []] : await Promise.all([
      porIds('productos', '*', articulos.map((a) => a.producto_id)),
      porIds('producto_precios', 'producto_id, tipo_precio_id, precio, estado', articulos.map((a) => a.producto_id), 'producto_id', 60),
      porIds('af_ubicaciones', 'id, nombre', activos.map((a) => a.ubicacion_id)),
      porIds('af_responsables', 'id, nombre', activos.map((a) => a.responsable_id)),
      porIds('existencias', 'producto_id, existencia', articulos.map((a) => a.producto_id), 'producto_id', 60).catch(() => null)
    ]); proveedores = await porIds('proveedores', 'id, nombre_comercial, nombre_fiscal', leido[0].map((p) => p.proveedor_id)).catch(() => []); } catch (err) { return window.FIN.aviso(window.UI.traducirError(err)); }
    const [ps, pr, ub, re, exs] = leido, precios = new Map(); pr.forEach((x) => { if (x.estado !== 'INACTIVO' && Number(x.precio) > 0) precios.set(x.producto_id, [...(precios.get(x.producto_id) || []), x]); });
    const prod = new Map(ps.map((p) => [p.id, p])), nom = (xs, id) => xs.find((x) => x.id === id)?.nombre || '';
    const precioDe = (id) => { const xs = precios.get(id) || []; return Number((P.tipo_precio_id ? xs.find((x) => x.tipo_precio_id === P.tipo_precio_id) : xs.sort((a, b) => a.tipo_precio_id - b.tipo_precio_id)[0])?.precio) || 0; };
    // En una compra es el proveedor de la compra; en lo demás, el que tiene asignado el producto o el activo.
    const pv = new Map(proveedores.map((x) => [x.id, x.nombre_fiscal || x.nombre_comercial || ''])), provDe = (p) => proveedor || pv.get(p.proveedor_id) || '';
    const hayInv = articulos.some((a) => !a.omitir), hoy = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' });
    const F = {
      ART: articulos.filter((a) => prod.has(a.producto_id)).map((a) => { const p = a.barras ? Object.assign(prod.get(a.producto_id), { codigo_barras: a.barras }) : prod.get(a.producto_id), u = Math.min(MAX, Math.max(1, Math.ceil(Number(a.cantidad) || 1))); return { p, a, u, si: !hayInv || !a.omitir, n: 1, caja: u, dato: p.dato_etiqueta || '' }; }),
      ACT: activos.map((x) => ({ x, si: true, n: 1 }))
    };
    // Existencia de cada producto en todas las bodegas. Si viene en varios renglones (lotes), se reparte entre ellos.
    const queda = new Map(); (exs || []).forEach((x) => queda.set(x.producto_id, (queda.get(x.producto_id) || 0) + Number(x.existencia || 0)));
    const todo = new Map(queda), fin = new Map(F.ART.map((r, i) => [r.p.id, i]));
    F.ART.forEach((r, i) => { const hay = Math.max(0, Math.ceil(queda.get(r.p.id) || 0)), ultimo = fin.get(r.p.id) === i; r.hay = porUnidades && !ultimo ? Math.min(hay, r.u) : hay; queda.set(r.p.id, hay - r.hay); if (r.a.existencia != null) r.hay = Math.max(0, Math.ceil(Number(r.a.existencia) || 0)); r.tot = r.a.existencia ?? todo.get(r.p.id) ?? 0; r.e = Math.min(MAX, r.hay); if (!porUnidades && exs) { r.u = r.e; r.caja = Math.max(1, r.e); } });
    const sinCatalogo = articulos.length - F.ART.length;
    let tipo = F.ART.length ? 'PRODUCTO' : 'ACTIVO', sel = 0, desde = 1, pag = 0, busca = '', base = 1, rango = null, prov = '', conHay = false; // prov: '' = todos los proveedores, '-' = los que no tienen
    // conHay: solo artículos con existencia mayor a cero
    // modo: E = según existencias, D = unidades del documento, F = la misma cantidad (base). Los que llevan otra cantidad se marcan con «fija».
    let modo = !F.ART.length || !exs ? 'F' : porUnidades ? 'D' : F.ART.some((r) => r.e) ? 'E' : 'F';
    const suya = (r) => (tipo === 'ACTIVO' || modo === 'F' ? base : modo === 'E' ? r.e : r.u), reponer = () => filas().forEach((r) => { r.n = suya(r); r.fija = false; });
    // rango: null = todos; { a, b } = del renglón a al b
    [F.ART, F.ACT].forEach((xs) => xs.forEach((r, i) => { r.k = i; r.o = i; }));
    // Orden de la lista y de la impresión. Los que no tienen el dato quedan al final; los iguales, por nombre.
    let orden = '';
    const ORDENES = () => [['', 'Orden de la lista'], ...(tipo === 'ACTIVO' ? [['id', 'Código del activo']] : [['id', 'ID del artículo']]), ['barras', 'Código de barras'], ['nombre', 'Nombre'], ['prov', 'Proveedor']];
    const nombreDe = (r) => String(tipo === 'ACTIVO' ? r.x.descripcion || '' : r.p.nombre || '').trim(), cmp = new Intl.Collator('es', { numeric: true, sensitivity: 'base' }).compare;
    function ordenar() {
      const xs = filas(), actual = xs[sel], a = rango && xs[rango.a], b = rango && xs[rango.b];
      const dato = { id: (r) => String((tipo === 'ACTIVO' ? r.x.codigo : r.p.codigo) ?? ''), barras: codigo, nombre: nombreDe, prov: provR }[orden];
      const kv = new Map(xs.map((r) => [r, dato ? dato(r) : ''])), nv = new Map(xs.map((r) => [r, nombreDe(r)]));
      xs.sort((p, q) => { const v = kv.get(p), w = kv.get(q); return (dato ? (!v - !w) || cmp(v, w) || cmp(nv.get(p), nv.get(q)) : 0) || p.o - q.o; }).forEach((r, i) => { r.k = i; });
      sel = actual ? actual.k : 0; if (rango) rango = { a: Math.min(a.k, b.k), b: Math.max(a.k, b.k) }; pag = 0;
    }
    const tiene = (r) => Number(r.tot) > 0, filtraHay = () => conHay && tipo !== 'ACTIVO';
    const provR = (r) => (tipo === 'ACTIVO' ? String(r.x.proveedor_nombre || '').trim() : provDe(r.p)), delProv = (r) => !prov || (prov === '-' ? !provR(r) : provR(r) === prov);
    // Proveedores de la lista con cuántos artículos tiene cada uno. En una compra todos son del mismo y no se pregunta.
    const provs = () => { const m = new Map(); filas().forEach((r) => { const k = provR(r) || '-'; m.set(k, (m.get(k) || 0) + 1); }); return proveedor || (propios && !m.size) || (m.size === 1 && m.has('-') && (propios || tipo === 'ACTIVO')) ? [] : [...m].sort((a, b) => (a[0] === '-') - (b[0] === '-') || a[0].localeCompare(b[0], 'es')); };
    const dentro = (r) => delProv(r) && (!rango || (r.k >= rango.a && r.k <= rango.b)) && (!filtraHay() || tiene(r));
    const filas = () => (tipo === 'ACTIVO' ? F.ACT : F.ART), formato = () => P.formatos[tipo];
    const codigo = (r) => String(tipo === 'ACTIVO' ? r.x.codigo_barras || r.x.codigo : r.p.codigo_barras || '').trim();
    const cuantas = (r) => (!r.si || !codigo(r) || !dentro(r) ? 0 : tipo === 'BULTO' ? Math.ceil(r.u / Math.max(1, r.caja)) : r.n);
    // Renglones que cumplen con el buscador (se dibujan por páginas; se imprimen todos los marcados).
    const textoDe = (r) => (tipo === 'ACTIVO' ? [r.x.codigo, r.x.descripcion, r.x.codigo_barras, r.x.serie] : [r.p.codigo, r.p.nombre, r.p.codigo_producto, r.p.codigo_barras, r.p.marca, r.a.lote]).join(' ').toLowerCase();
    const vistos = () => { const q = busca.trim().toLowerCase(); return filas().map((r, i) => [r, i]).filter(([r]) => dentro(r) && (!q || textoDe(r).includes(q))); };
    const rotulo = (r) => (r ? (tipo === 'ACTIVO' ? [r.x.codigo, r.x.descripcion] : [r.p.codigo, r.p.codigo_producto, r.p.nombre, r.a.lote]).filter((x) => x != null && x !== '').join(' · ') : '');
    // Lo escrito en «Del» o «al»: el rótulo completo, un código exacto o lo primero que lo contenga.
    const hallar = (txt, ultimo) => { const q = txt.trim().toLowerCase(), xs = ultimo ? [...filas()].reverse() : filas(); if (!q) return null; return xs.find((r) => rotulo(r).toLowerCase() === q) || xs.find((r) => (tipo === 'ACTIVO' ? [r.x.codigo, r.x.codigo_barras] : [r.p.codigo, r.p.codigo_producto, r.p.codigo_barras]).some((x) => String(x ?? '').toLowerCase() === q)) || filas().find((r) => textoDe(r).includes(q)) || null; };
    // Cantidad propia de un producto (todos sus renglones); si es la general, deja de ser un cambio.
    const fijar = (r, n) => { const id = (x) => (tipo === 'ACTIVO' ? x.x.id ?? x.k : x.p.id); filas().filter((x) => id(x) === id(r)).forEach((x) => { x.n = n; x.fija = n !== suya(x); }); };
    const cambios = () => { const v = new Map(); filas().forEach((r) => { if (r.fija) v.set(tipo === 'ACTIVO' ? `a${r.k}` : `${r.p.id}-${r.n}`, r); }); return [...v.values()]; };
    const total = () => filas().reduce((t, r) => t + cuantas(r), 0);
    const datosDe = (r, i = 0) => (tipo === 'ACTIVO'
      ? { empresa, nombre: r.x.descripcion, codigo: codigo(r), serie: r.x.serie, marca: [r.x.marca, r.x.modelo].filter(Boolean).join(' '), ubicacion: nom(ub, r.x.ubicacion_id), responsable: nom(re, r.x.responsable_id), proveedor: r.x.proveedor_nombre || proveedor }
      : { empresa, nombre: r.p.nombre, codigo: codigo(r), articulo: r.p.codigo_producto || String(r.p.codigo ?? ''), marca: r.p.marca, lote: r.a.lote, esSerie: r.a.esSerie, fabricacion: r.a.fabricacion, vence: r.a.vence, precio: precioDe(r.p.id),
        ubicacion: [r.p.estante, r.p.fila, r.p.bloque].filter(Boolean).join('-'), dato: r.dato, documento, proveedor: provDe(r.p), n: i + 1, de: Math.ceil(r.u / Math.max(1, r.caja)), cantidad: Math.min(r.caja, r.u - i * r.caja) });

    const fondo = document.createElement('div'); fondo.className = 'etq-fondo';
    document.body.append(fondo);
    const cerrar = () => { fondo.remove(); document.removeEventListener('keydown', tecla); };
    const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', tecla);
    const segmento = (t, xs) => (xs.length ? `<button type="button" class="${tipo === t ? 'activo' : ''}" data-tipo="${t}" aria-pressed="${tipo === t}"><i class="ti ${TIPOS[t].icono}" aria-hidden="true"></i> ${TIPOS[t].t}</button>` : '');
    const venceMarca = (v) => (!v ? '' : v < hoy ? '<span class="etq-mal">Lote vencido</span>' : (new Date(v) - new Date(hoy)) / 864e5 <= 90 ? '<span class="etq-ojo">Vence pronto</span>' : '');
    function pintar() {
      const f = formato(), xs = filas(), art = tipo !== 'ACTIVO', sin = art ? xs.filter((r) => !codigo(r)).length : 0, caja = tipo === 'BULTO';
      if (sel >= xs.length) sel = 0;
      fondo.innerHTML = `<div class="etq-caja" role="dialog" aria-modal="true" aria-label="Imprimir etiquetas">
        <header><i class="ti ti-barcode" aria-hidden="true"></i><div><small>${esc(titulo)}</small><h2>Imprimir etiquetas</h2></div>
          <div class="etq-seg">${segmento('PRODUCTO', F.ART)}${segmento('BULTO', F.ART)}${segmento('ACTIVO', F.ACT)}</div>
          <button type="button" class="icono-boton" data-x aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header>
        <div class="etq-cuerpo"><div class="etq-izq">
          ${xs.length > 1 ? `<div class="etq-rango" role="radiogroup" aria-label="Qué imprimir"><b>Imprimir</b><label><input type="radio" name="etq-que" value="TODOS" ${rango ? '' : 'checked'}> Todos</label><label><input type="radio" name="etq-que" value="RANGO" ${rango ? 'checked' : ''}> ${art ? 'Del producto' : 'Del activo'}</label>
            <input data-rango="a" list="etq-op" autocomplete="off" value="${esc(rotulo(xs[rango ? rango.a : 0]))}" ${rango ? '' : 'disabled'} aria-label="${art ? 'Producto inicial' : 'Activo inicial'}"><span>al</span><input data-rango="b" list="etq-op" autocomplete="off" value="${esc(rotulo(xs[rango ? rango.b : xs.length - 1]))}" ${rango ? '' : 'disabled'} aria-label="${art ? 'Producto final' : 'Activo final'}">${art && exs ? `<label class="etq-hay"><input type="checkbox" data-hay ${conHay ? 'checked' : ''}> Solo con existencia mayor a cero</label>` : ''}${provs().length ? `<label class="etq-prov"><b>Proveedor</b><select data-prov aria-label="Proveedor"><option value="">Todos</option>${provs().map(([k, n]) => `<option ${k === '-' ? '' : 'class="notranslate"'} value="${esc(k)}" ${k === prov ? 'selected' : ''}>${k === '-' ? 'Sin proveedor' : esc(k)} (${cant(n)})</option>`).join('')}</select></label>` : ''}</div>` : ''}<datalist id="etq-op"></datalist>
          ${caja ? '' : `<section class="etq-cant" aria-label="Cantidad de etiquetas"><div class="etq-cant-f"><b><i class="ti ti-copy" aria-hidden="true"></i> Cantidad de etiquetas</b>${art ? `<label class="etq-todos"><select data-modo aria-label="Cantidad de etiquetas">${exs ? `<option value="E" ${modo === 'E' ? 'selected' : ''}>Según existencias</option>` : ''}${porUnidades ? `<option value="D" ${modo === 'D' ? 'selected' : ''}>Según el documento</option>` : ''}<option value="F" ${modo === 'F' ? 'selected' : ''}>La misma para todos</option></select></label>` : ''}${art && modo !== 'F' ? '' : `<label class="etq-todos">${art ? 'Por cada producto' : 'Por cada activo'} <input type="number" min="1" max="${MAX}" step="1" data-cada value="${base}" aria-label="${art ? 'Etiquetas por cada producto' : 'Etiquetas por cada activo'}"></label>`}
            <span class="etq-uno"><label>${art ? 'Cambiar solo el producto' : 'Cambiar solo el activo'} <input data-uno list="etq-op" autocomplete="off" placeholder="Código o nombre" aria-label="${art ? 'Producto que lleva otra cantidad' : 'Activo que lleva otra cantidad'}"></label><label>a <input type="number" min="0" max="${MAX}" step="1" data-uno-n placeholder="4" aria-label="Etiquetas de ese producto"></label><button type="button" class="boton primario-sm" data-uno-ok><i class="ti ti-plus" aria-hidden="true"></i> Aplicar</button></span></div><div class="etq-cambios"></div></section>`}
          <div class="etq-barra">
            ${xs.length > PAGINA ? `<label class="etq-busca"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-busca value="${esc(busca)}" placeholder="Nombre, código o código de barras" aria-label="Buscar en la lista"></label>` : ''}
            ${xs.length > 1 ? `<label class="etq-todos"><b>Ordenar por</b><select data-orden aria-label="Ordenar por">${ORDENES().map(([k, t]) => `<option value="${k}" ${k === orden ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
            ${sin && !propios && window.FIN.puedeEditarCatalogos() ? `<button type="button" class="boton secundario-sm" data-generar title="Asigna el código interno de la empresa a los artículos que no tienen"><i class="ti ti-barcode" aria-hidden="true"></i> Generar códigos faltantes (${sin})</button>` : ''}
            ${sin ? `<span class="etq-ojo">${sin} sin código de barras: no se imprimen</span>` : ''}${art && exs && !porUnidades && xs.some((r) => !tiene(r)) ? `<span class="etq-ojo">${cant(xs.filter((r) => !tiene(r)).length)} sin existencia</span>` : ''}${art && sinCatalogo ? `<span class="etq-ojo">${sinCatalogo} línea(s) sin producto del catálogo quedan fuera</span>` : ''}</div>
          <div class="etq-tabla"></div><div class="etq-pag"></div></div>
          <aside><b>Vista previa</b><div class="etq-lienzo"><div data-muestra></div></div><p class="etq-ojo" data-estrecha></p><p class="etq-nota etq-prove" data-prove></p>
            <dl><dt>Medida (mm)</dt><dd>${f.ancho} × ${f.alto}</dd><dt>Papel</dt><dd>${f.papel === 'CARTA' ? 'Hoja carta' : `Rollo térmico${f.columnas > 1 ? ` · ${f.columnas} por fila` : ''}`}</dd></dl>
            ${f.papel === 'CARTA' ? `<label class="campo"><span>Por hoja</span><input type="number" min="1" max="${cabida(f).max}" data-hoja value="${cabida(f).n}" title="Solo para esta impresión; lo fijo se cambia en Parámetros módulo"></label><p class="etq-nota" data-hoja-t>${enHoja(f)}</p><label class="campo"><span>Empezar en la etiqueta</span><input type="number" min="1" max="${cabida(f).n}" data-desde value="${desde}" title="Para aprovechar una hoja ya empezada"></label>` : ''}
            <p class="etq-nota">Al imprimir elige la impresora, sin márgenes y a escala 100 %. La medida se cambia en Inventarios › Catálogos › Parámetros módulo.</p>${P.falta ? '<p class="etq-nota">Se usa la medida propuesta: falta ejecutar en Supabase el script 612.</p>' : ''}</aside></div>
        <footer><span data-total aria-live="polite"></span><button type="button" class="boton secundario-sm" data-x>Cancelar</button><button type="button" class="boton primario-sm" data-imprimir><i class="ti ti-printer" aria-hidden="true"></i> Imprimir</button></footer></div>`;
      pintarTabla(); refrescar();
    }
    // Productos con una cantidad distinta de la general: se ven juntos y se quitan con un toque.
    function pintarCambios() {
      const c = fondo.querySelector('.etq-cambios'); if (!c) return; const xs = cambios();
      c.innerHTML = xs.length ? `<span>${xs.length === 1 ? '1 con otra cantidad:' : `${cant(xs.length)} con otra cantidad:`}</span>${xs.slice(0, 60).map((r) => `<button type="button" data-quita="${r.k}" title="Volver a ${suya(r)}"><b>${esc(String(tipo === 'ACTIVO' ? r.x.codigo : r.p.codigo ?? ''))}</b> <span class="notranslate">${esc(tipo === 'ACTIVO' ? r.x.descripcion || '' : r.p.nombre)}</span><em>${cant(r.n)}</em><i class="ti ti-x" aria-hidden="true"></i></button>`).join('')}${xs.length > 60 ? `<span>+ ${cant(xs.length - 60)}</span>` : ''}<button type="button" class="etq-limpia" data-por="1">Quitar todos</button>` : '';
    }
    function aplicarUno() {
      const p = fondo.querySelector('[data-uno]'), n = fondo.querySelector('[data-uno-n]'); if (!p.value.trim()) return p.focus();
      const r = hallar(p.value); if (!r) { window.FIN.aviso(`No se encontró «${p.value}» en la lista`); return p.focus(); }
      if (n.value === '') return n.focus();
      if (!codigo(r)) return window.FIN.aviso('Ese producto no tiene código de barras: no se imprime');
      if (filtraHay() && !tiene(r)) return window.FIN.aviso('Ese producto no tiene existencia: quita «Solo con existencia mayor a cero» para imprimirlo');
      if (!delProv(r)) return window.FIN.aviso('Ese producto es de otro proveedor: elige «Todos» o su proveedor para imprimirlo');
      r.si = true; fijar(r, Math.min(MAX, Math.max(0, Math.floor(Number(n.value) || 0)))); sel = r.k; const i = vistos().findIndex(([x]) => x === r); if (i >= 0) pag = Math.floor(i / PAGINA);
      pintarTabla(); refrescar(); fondo.querySelector('tr.actual')?.scrollIntoView({ block: 'nearest' }); p.value = ''; n.value = ''; p.focus();
    }
    function pintarTabla() {
      const lt = tipo !== 'ACTIVO' && filas().some((r) => r.a.lote), vc = tipo !== 'ACTIVO' && filas().some((r) => r.a.vence), pr = !proveedor && filas().some(provR), f = formato(), art = tipo !== 'ACTIVO', caja = tipo === 'BULTO', dato = art && !caja && f.datos.includes('dato'), vs = vistos(), ps = Math.ceil(vs.length / PAGINA) || 1;
      const celProv = (r) => (pr ? `<td class="etq-largo etq-pv">${provR(r) ? `<span class="notranslate">${esc(provR(r))}</span>` : '<span class="etq-cod">Sin proveedor</span>'}</td>` : '');
      pag = Math.min(ps - 1, Math.max(0, pag));
      fondo.querySelector('.etq-tabla').innerHTML = `<table><thead><tr><th><input type="checkbox" data-todas ${vs.length && vs.every(([r]) => r.si) ? 'checked' : ''} aria-label="Marcar todas"></th>${art ? `<th>Artículo</th>${pr ? '<th>Proveedor</th>' : ''}<th>Código de barras</th>${lt ? '<th>Lote o serie</th>' : ''}${vc ? '<th>Vence</th>' : ''}${dato ? '<th>Dato del artículo</th>' : ''}${porUnidades ? '<th class="num">Cantidad</th>' : ''}${exs ? '<th class="num">Existencia</th>' : ''}${caja ? '<th class="num">Unidades por caja</th>' : ''}` : `<th>Activo</th>${pr ? '<th>Proveedor</th>' : ''}<th>Código de barras</th><th>Serie</th><th>Ubicación</th>`}<th class="num">Etiquetas</th></tr></thead><tbody>
            ${vs.slice(pag * PAGINA, (pag + 1) * PAGINA).map(([r, i]) => { const c = codigo(r); return `<tr data-f="${i}" class="${i === sel ? 'actual' : ''} ${c ? '' : 'sin'}"><td><input type="checkbox" data-si ${r.si && c ? 'checked' : ''} ${c ? '' : 'disabled'} aria-label="Incluir"></td>
              ${art ? `<td class="etq-largo"><small class="etq-cod">${esc(String(r.p.codigo ?? ''))}</small> ${esc(r.p.nombre)}</td>${celProv(r)}<td>${c ? `${esc(c)}${/^\d{13}$/.test(c) && !window.PRODUCTO_BARRAS.valido(c) ? ' <span class="etq-mal" title="El dígito verificador no corresponde: el lector puede no leerlo">Dígito incorrecto</span>' : ''}` : '<span class="etq-ojo">Sin código</span>'}</td>${lt ? `<td>${esc(r.a.lote || '')}</td>` : ''}${vc ? `<td>${dia(r.a.vence)} ${venceMarca(r.a.vence)}</td>` : ''}${dato ? `<td><input data-dato value="${esc(r.dato)}" maxlength="40" placeholder="${esc(GIROS[P.giro]?.dato || '')}" aria-label="Dato del artículo"></td>` : ''}${porUnidades ? `<td class="num">${cant(r.a.cantidad)}</td>` : ''}${exs ? `<td class="num">${cant(r.tot)}</td>` : ''}${caja ? `<td class="num"><input type="number" min="1" step="1" data-caja value="${r.caja}" aria-label="Unidades por caja"></td>` : ''}`
                : `<td class="etq-largo">${esc(r.x.codigo)} · ${esc(r.x.descripcion || '')}</td>${celProv(r)}<td>${esc(c)}</td><td>${esc(r.x.serie || '')}</td><td>${esc(nom(ub, r.x.ubicacion_id))}</td>`}
              <td class="num">${caja ? `<b data-nc>${cuantas(r)}</b>` : `<input type="number" min="0" max="${MAX}" step="1" data-n class="${r.fija ? 'cambiada' : ''}" value="${r.n}" ${c ? '' : 'disabled'} aria-label="Etiquetas">`}</td></tr>`; }).join('')}</tbody></table>`;
      fondo.querySelector('.etq-pag').innerHTML = filas().length <= PAGINA ? '' : `<span>${vs.length ? `${cant(pag * PAGINA + 1)}–${cant(Math.min(vs.length, (pag + 1) * PAGINA))} de ${cant(vs.length)}` : 'Nada coincide'}</span><button type="button" class="icono-boton" data-pag="-1" ${pag ? '' : 'disabled'} aria-label="Página anterior"><i class="ti ti-chevron-left" aria-hidden="true"></i></button><button type="button" class="icono-boton" data-pag="1" ${pag < ps - 1 ? '' : 'disabled'} aria-label="Página siguiente"><i class="ti ti-chevron-right" aria-hidden="true"></i></button>`;
    }
    function refrescar() {
      pintarCambios(); const r = filas()[sel], f = formato(), t = total(), c = f.papel === 'CARTA' ? cabida(f) : null;
      if (r) { const v = provR(r) || proveedor; fondo.querySelector('[data-prove]').innerHTML = `Proveedor: <b class="${v ? 'notranslate' : ''}">${v ? esc(v) : 'Sin proveedor'}</b>`; const x = muestra(fondo.querySelector('[data-muestra]'), tipo, f, datosDe(r), 250, 200); fondo.querySelector('[data-estrecha]').textContent = x.estrecha ? 'El código es largo para esta medida: usa una etiqueta más ancha para que el lector lo lea.' : ''; }
      fondo.querySelector('[data-total]').innerHTML = `<b>${cant(t)}</b> etiqueta(s)${c && t ? ` · ${cant(Math.ceil((t + desde - 1) / c.n))} hoja(s)` : ''}${partes(t).length > 1 ? ` · en ${partes(t).length} partes` : ''}`;
      fondo.querySelector('[data-imprimir]').disabled = !t;
    }
    // Muchas etiquetas se mandan por partes seguidas (hojas y filas completas), para que el navegador y la impresora no se detengan.
    function partes(t = total()) {
      const f = formato(), c = f.papel === 'CARTA' ? cabida(f) : null, grupo = c ? c.n : Math.max(1, Number(f.columnas) || 1), n = (c ? TANDA.CARTA : TANDA.ROLLO) * grupo, r = [];
      for (let a = 0; a < t;) { const b = Math.min(t, a + n - (a || !c ? 0 : desde - 1)); r.push([a, b]); a = b; }
      return r;
    }
    function tomar(a, b) {
      const xs = []; let k = 0;
      for (const r of filas()) { const n = cuantas(r); for (let i = Math.max(0, a - k); i < n && k + i < b; i++) xs.push(datosDe(r, i)); k += n; if (k >= b) break; }
      return xs;
    }
    function porPartes(ps) {
      const f = formato(), t = tipo, hechas = new Set(); let ocupado = false;
      const ver = () => {
        const sig = ps.findIndex((_, i) => !hechas.has(i));
        fondo.querySelector('.etq-cuerpo').className = 'etq-cuerpo etq-partes';
        fondo.querySelector('.etq-seg').hidden = true;
        fondo.querySelector('.etq-cuerpo').innerHTML = `<div><p class="etq-nota">Son ${cant(ps[ps.length - 1][1])} etiquetas: se imprimen por partes, en el mismo orden de la lista. Al terminar una parte sigue con la próxima; si la impresora se detuvo, toca una parte para repetirla.</p>
          <div class="etq-lista">${ps.map(([a, b], i) => `<button type="button" data-parte="${i}" class="${hechas.has(i) ? 'hecha' : ''} ${i === sig ? 'sigue' : ''}" ${ocupado ? 'disabled' : ''}><i class="ti ${hechas.has(i) ? 'ti-circle-check' : 'ti-printer'}" aria-hidden="true"></i><b>Parte ${i + 1}</b><small>${cant(a + 1)} a ${cant(b)}</small></button>`).join('')}</div></div>`;
        fondo.querySelector('[data-total]').innerHTML = ocupado ? 'Preparando la impresión…' : sig < 0 ? '<b>Todas</b> las partes se enviaron' : `<b>${hechas.size}</b> de ${ps.length} partes enviadas`;
        const b = fondo.querySelector('[data-imprimir]'); b.disabled = ocupado; b.innerHTML = sig < 0 ? 'Cerrar' : `<i class="ti ti-printer" aria-hidden="true"></i> Imprimir parte ${sig + 1} de ${ps.length}`;
      };
      const enviar = async (i) => {
        if (ocupado) return; if (i < 0) return cerrar();
        ocupado = true; ver(); await new Promise((ok) => setTimeout(ok, 30));
        await imprimir(t, f, tomar(...ps[i]), { desde: i ? 1 : desde, titulo: `Etiquetas · ${titulo} · parte ${i + 1} de ${ps.length}` });
        hechas.add(i); ocupado = false; if (fondo.isConnected) { ver(); fondo.querySelector('[data-imprimir]').focus(); }
      };
      enviarParte = (i) => enviar(i ?? ps.findIndex((_, x) => !hechas.has(x)));
      enviarParte();
    }
    let enviarParte = null;
    async function generar(b) {
      const xs = [...new Map(F.ART.filter((r) => !String(r.p.codigo_barras || '').trim()).map((r) => [r.p.id, r.p])).values()];
      if (!confirm(`Se asignará el código de barras interno de la empresa a ${xs.length} artículo(s) del catálogo. ¿Continuar?`)) return;
      b.disabled = true; let mal = null, listos = 0;
      await deA(6, xs, async (p) => {
        if (mal) return;
        const c = await window.FIN.sb.rpc('producto_codigo_barras_interno', { p_localidad: loc, p_codigo: p.codigo });
        const u = c.error || !c.data ? c : await window.FIN.sb.from('productos').update({ codigo_barras: c.data }).eq('id', p.id);
        if (u.error || !c.data) { mal = u.error || { message: 'No se pudo calcular el código' }; return; }
        p.codigo_barras = c.data; alGenerar?.(p.id, c.data); if (xs.length > 20) b.textContent = `Generando ${++listos} de ${xs.length}…`;
      });
      if (mal) window.FIN.aviso(window.UI.traducirError(mal));
      pintar();
    }
    fondo.addEventListener('click', (e) => {
      if (e.target === fondo || e.target.closest('[data-x]')) return cerrar();
      const t = e.target.closest('[data-tipo]'); if (t) { tipo = t.dataset.tipo; rango = null; ordenar(); sel = 0; desde = 1; pag = 0; busca = ''; rango = null; prov = ''; base = 1; filas().forEach((r) => { if (!r.fija) r.n = suya(r); }); return pintar(); }
      const g0 = e.target.closest('[data-pag]'); if (g0) { pag += Number(g0.dataset.pag); pintarTabla(); fondo.querySelector('.etq-tabla').scrollTop = 0; return; }
      const pt = e.target.closest('[data-parte]'); if (pt) return enviarParte(Number(pt.dataset.parte));
      const p = e.target.closest('[data-por]'); if (p) { reponer(); return pintar(); }
      if (e.target.closest('[data-uno-ok]')) return aplicarUno();
      const qt = e.target.closest('[data-quita]'); if (qt) { const q = filas()[Number(qt.dataset.quita)]; filas().filter((x) => (tipo === 'ACTIVO' ? x === q : x.p.id === q.p.id)).forEach((x) => { x.n = suya(x); x.fija = false; }); pintarTabla(); return refrescar(); }
      const g = e.target.closest('[data-generar]'); if (g) return generar(g);
      if (e.target.closest('[data-imprimir]')) {
        if (enviarParte) return enviarParte();
        const venc = tipo === 'ACTIVO' ? 0 : filas().filter((r) => cuantas(r) && r.a.vence && r.a.vence < hoy).length;
        if (venc && !confirm(`${venc} artículo(s) ya están vencidos. ¿Imprimir sus etiquetas?`)) return;
        const ps = partes(); if (ps.length > 1) return porPartes(ps);
        imprimir(tipo, formato(), tomar(0, total()), { desde, titulo: `Etiquetas · ${titulo}` }); return cerrar();
      }
      const tr = e.target.closest('tr[data-f]'); if (tr) { sel = Number(tr.dataset.f); fondo.querySelectorAll('tr[data-f]').forEach((x) => x.classList.toggle('actual', x === tr)); refrescar(); }
    });
    const opciones = (q) => { q = q.trim().toLowerCase(); const xs = []; for (const r of filas()) { if (!q || textoDe(r).includes(q) || rotulo(r).toLowerCase().includes(q)) xs.push(rotulo(r)); if (xs.length >= 40) break; } fondo.querySelector('#etq-op').innerHTML = [...new Set(xs)].map((x) => `<option value="${esc(x)}"></option>`).join(''); };
    fondo.addEventListener('focusin', (e) => { if (e.target.matches('[data-rango]')) { e.target.select(); opciones(''); } else if (e.target.matches('[data-uno]')) opciones(e.target.value); });
    fondo.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-uno], [data-uno-n]')) { e.preventDefault(); aplicarUno(); } });
    fondo.addEventListener('change', (e) => {
      const el = e.target;
      if (el.matches('[data-prov]')) { prov = el.value; pag = 0; const v = vistos(); if (v.length && !v.some(([, i]) => i === sel)) sel = v[0][1]; pintarTabla(); return refrescar(); }
      if (el.matches('[data-orden]')) { orden = el.value; ordenar(); const v = vistos(); if (v.length) sel = v[0][1]; pintar(); return fondo.querySelector('[data-orden]')?.focus(); }
      if (el.matches('[data-hay]')) { conHay = el.checked; pag = 0; const v = vistos(); if (v.length && !v.some(([, i]) => i === sel)) sel = v[0][1]; pintarTabla(); return refrescar(); }
      if (el.matches('[data-modo]')) { modo = el.value; filas().forEach((r) => { if (!r.fija) r.n = suya(r); else r.fija = r.n !== suya(r); }); pintar(); return fondo.querySelector('[data-modo]').focus(); }
      if (el.matches('[name=etq-que]')) { rango = el.value === 'RANGO' ? { a: 0, b: filas().length - 1 } : null; pag = 0; pintar(); if (rango) fondo.querySelector('[data-rango=a]').focus(); }
      else if (el.matches('[data-rango]') && rango) {
        const r = hallar(el.value, el.dataset.rango === 'b'), cual = el.dataset.rango;
        if (!r) window.FIN.aviso(`No se encontró «${el.value}» en la lista`); else { rango[cual] = r.k; if (rango.a > rango.b) rango[cual === 'a' ? 'b' : 'a'] = r.k; }
        fondo.querySelectorAll('[data-rango]').forEach((x) => { x.value = rotulo(filas()[rango[x.dataset.rango]]); });
        pag = 0; sel = rango.a; pintarTabla(); refrescar();
      }
    });
    fondo.addEventListener('change', (e) => { if (e.target.matches('[data-hoja]')) e.target.value = cabida(formato()).n; });
    fondo.addEventListener('input', (e) => {
      if (e.target.matches('[data-rango], [data-uno]')) return opciones(e.target.value);
      if (e.target.matches('[data-uno-n]')) return;
      if (e.target.matches('[name=etq-que], [data-modo], [data-hay], [data-prov], [data-orden]')) return;
      const el = e.target, tr = el.closest('tr[data-f]'), r = tr && filas()[Number(tr.dataset.f)], ent = (m) => Math.min(MAX, Math.max(m, Math.floor(Number(el.value) || 0)));
      if (el.matches('[data-todas]')) { vistos().forEach(([x]) => { x.si = el.checked; }); fondo.querySelectorAll('[data-si]:not(:disabled)').forEach((x) => { x.checked = el.checked; }); fondo.querySelectorAll('[data-nc]').forEach((x) => { x.textContent = cuantas(filas()[Number(x.closest('tr').dataset.f)]); }); }
      else if (el.matches('[data-busca]')) { busca = el.value; pag = 0; return pintarTabla(); }
      else if (el.matches('[data-cada]')) { if (!el.value) return; const n = ent(1); if (busca.trim()) vistos().forEach(([x]) => { x.n = n; x.fija = n !== base; }); else { base = n; filas().forEach((x) => { if (x.fija) x.fija = x.n !== n; else x.n = n; }); } pintarTabla(); }
      else if (el.matches('[data-hoja]')) { const f = formato(), v = Math.floor(Number(el.value)) || 0; f.por_hoja = v > 0 ? Math.min(v, cabida(f).max) : undefined; fondo.querySelector('[data-hoja-t]').innerHTML = enHoja(f, v); const de = fondo.querySelector('[data-desde]'), n = cabida(f).n; de.max = n; if (desde > n) { desde = n; de.value = n; } }
      else if (el.matches('[data-desde]')) desde = Math.min(Number(el.max), ent(1));
      else if (r) {
        if (el.matches('[data-si]')) r.si = el.checked; else if (el.matches('[data-n]')) { r.n = ent(0); r.fija = r.n !== suya(r); el.classList.toggle('cambiada', r.fija); } else if (el.matches('[data-caja]')) r.caja = ent(1); else if (el.matches('[data-dato]')) r.dato = el.value.trim();
        const nc = tr.querySelector('[data-nc]'); if (nc) nc.textContent = cuantas(r);
        sel = Number(tr.dataset.f); fondo.querySelectorAll('tr[data-f]').forEach((x) => x.classList.toggle('actual', x === tr));
      }
      refrescar();
    });
    [F.ART, F.ACT].forEach((xs) => xs.forEach((r) => { r.n = xs === F.ACT ? 1 : modo === 'E' ? r.e : modo === 'D' ? r.u : 1; }));
    pintar(); fondo.querySelector('[data-imprimir]').focus();
  }

  // Para cualquier pantalla con productos. deDocumento: sus líneas (compra, venta, traslado…), empieza con las unidades del documento.
  // deLista: productos de un catálogo o reporte, empieza con sus existencias.
  function deDocumento(loc, titulo, lineas, otros = {}) {
    const xs = (lineas || []).filter((l) => l.producto_id).map((l) => ({ producto_id: l.producto_id, cantidad: Math.abs(Number(l.cantidad ?? (Number(l.cantidad_aprobada) || l.cantidad_solicitada)) || 0), lote: l.lote || l.serie || '', fabricacion: l.fecha_fabricacion || '', vence: l.fecha_vencimiento || '' })).filter((l) => l.cantidad > 0);
    return xs.length ? abrir({ loc, titulo, documento: titulo, porUnidades: true, articulos: xs, ...otros }) : window.FIN.aviso('El documento no tiene productos del catálogo con cantidad para etiquetar');
  }
  function deLista(loc, titulo, ids) {
    const xs = [...new Set((ids || []).filter(Boolean))];
    return xs.length ? abrir({ loc, titulo, articulos: xs.map((id) => ({ producto_id: id, cantidad: 1 })) }) : window.FIN.aviso('No hay productos en la lista para etiquetar');
  }
  // dePropios: productos que no están en el catálogo general (insumos del cultivo). Cada uno: { id, codigo, nombre, marca, existencia }; su código es el código de barras.
  function dePropios(loc, titulo, xs) {
    return xs.length ? abrir({ loc, titulo, propios: xs.map((x) => ({ id: x.id, codigo: x.codigo, codigo_producto: x.codigo, codigo_barras: x.codigo, nombre: x.nombre, marca: x.marca || '' })), articulos: xs.map((x) => ({ producto_id: x.id, cantidad: 1, existencia: x.existencia })) }) : window.FIN.aviso('No hay productos en la lista para etiquetar');
  }
  // deLotes: un renglón por lote con su propia existencia y vencimiento.
  function deLotes(loc, titulo, xs) {
    return xs.length ? abrir({ loc, titulo, articulos: xs.map((x) => ({ producto_id: x.producto_id, cantidad: 1, existencia: x.existencia, lote: x.lote || '', vence: x.vence || '', fabricacion: x.fabricacion || '' })) }) : window.FIN.aviso('No hay productos en la lista para etiquetar');
  }
  const boton = (si = true) => `<button type="button" class="boton secundario-sm" data-accion="etiquetas" title="Etiquetas con código de barras de estos productos" ${si ? '' : 'disabled'}><i class="ti ti-barcode" aria-hidden="true"></i> Etiquetas</button>`;
  window.ETIQUETAS = { deDocumento, deLista, dePropios, deLotes, boton, TIPOS, DATOS, MEDIDAS, GIROS, propuesta, completar, parametros, dibujar, muestra, ejemplo, cabida, enHoja, imprimir, abrir };
})();
