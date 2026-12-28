// Gráficas en SVG para los reportes (pantalla, PDF y Excel). Colores fijos para que se impriman igual:
// un solo tono para magnitudes y dos tonos fijos para comparar dos series (entradas y salidas).
//   GRAFICAS.barras(titulo, [{ etiqueta, valor, texto }])           barras horizontales ordenadas
//   GRAFICAS.columnas(titulo, categorias, [{ nombre, color, valores }], formato)
//   GRAFICAS.pareto(titulo, [{ etiqueta, valor }])                causas de mayor a menor con su porcentaje acumulado
//   GRAFICAS.linea(titulo, [{ x, y }], formato)
//   GRAFICAS.png(svg) -> Promise<{ base64, width, height }>        para insertarla en Excel
(function () {
  const AZUL = '#2f6fd6', VERDE = '#1f9d74', NARANJA = '#e07b39', TINTA = '#1f2937', SUAVE = '#6b7280', REJILLA = '#e5e7eb';
  const W = 900;
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const corta = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));
  const num = (v) => Number(v || 0).toLocaleString('es-GT', { maximumFractionDigits: 2 });
  const marco = (h, titulo, cuerpo) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h}" width="${W}" height="${h}" font-family="Arial, Helvetica, sans-serif">
    <rect width="${W}" height="${h}" fill="#ffffff"/><text x="12" y="22" font-size="14" font-weight="bold" fill="${TINTA}">${esc(titulo)}</text>${cuerpo}</svg>`;

  // Parte un nombre en renglones de n letras; el último lleva puntos suspensivos si aún sobra texto.
  const partir = (s, n, max = 2) => { const r = ['']; String(s ?? '').split(/\s+/).forEach((p) => { const j = `${r.at(-1)} ${p}`.trim(); if (j.length > n && r.at(-1) && r.length < max) r.push(p); else r[r.length - 1] = j; }); return r.map((q) => corta(q, n)); };
  // tope: misma escala en varias gráficas. grande: para verla sola en la pantalla, con el nombre en dos renglones.
  function barras(titulo, items, color = AZUL, tope = 0, grande = false) {
    const xs = items.filter((i) => Number(i.valor) > 0);
    if (!xs.length) return '';
    const fila = grande ? 28 : 24, top = 38, izq = grande ? 335 : 300, h = top + xs.length * fila + 10;
    const max = Math.max(tope, ...xs.map((i) => Number(i.valor)));
    const ancho = W - izq - (grande ? 155 : 130), m = grande ? 2 : 0;
    const datos = { k: 'B', ti: titulo, c: color, ...(grande ? { g: 1 } : {}), i: xs.map((i) => ({ e: String(i.etiqueta ?? ''), v: Number(i.valor), t: String(i.texto ?? num(i.valor)) })) };
    return conDatos(marco(h, titulo, xs.map((i, k) => {
      const y = top + k * fila, w = Math.max(2, (Number(i.valor) / max) * ancho);
      const ls = grande ? partir(i.etiqueta, 42) : null;
      return `${ls ? `<g><title>${esc(i.etiqueta)}</title>${ls.map((q, n) => `<text x="${izq - 8}" y="${(y + 14 - (ls.length - 1) * 5.5 + n * 11.5).toFixed(1)}" font-size="${ls.length > 1 ? 10.5 : 11.5}" fill="${TINTA}" text-anchor="end">${esc(q)}</text>`).join('')}</g>` : `<text x="${izq - 8}" y="${y + 12}" font-size="11.5" fill="${TINTA}" text-anchor="end">${esc(corta(i.etiqueta, 46))}</text>`}
        <rect x="${izq}" y="${y + 1}" width="${w.toFixed(1)}" height="${grande ? 19 : 15}" rx="3" fill="${color}"/>
        <text x="${izq + w + 6}" y="${y + 12 + m}" font-size="11.5" fill="${SUAVE}">${esc(i.texto ?? num(i.valor))}</text>`;
    }).join('')), datos);
  }

  function escala(max) {
    if (max <= 0) return [1, 0.25];
    const p = 10 ** Math.floor(Math.log10(max)); const m = max / p;
    const paso = (m <= 1.2 ? 0.25 : m <= 2.5 ? 0.5 : m <= 5 ? 1 : 2) * p;
    return [Math.ceil(max / paso) * paso, paso];
  }

  function columnas(titulo, cats, series, formato = num) {
    if (!cats.length) return '';
    const h = 300, izq = 80, der = 16, top = 46, abajo = 34, alto = h - top - abajo;
    const [tope, paso] = escala(Math.max(0, ...series.flatMap((s) => s.valores.map(Number))));
    const grupo = (W - izq - der) / cats.length, bw = Math.min(26, (grupo - 10) / series.length);
    const y = (v) => top + alto - (Math.max(0, v) / tope) * alto;
    let g = '';
    for (let v = 0; v <= tope + 1e-9; v += paso) g += `<line x1="${izq}" x2="${W - der}" y1="${y(v)}" y2="${y(v)}" stroke="${REJILLA}"/><text x="${izq - 6}" y="${y(v) + 4}" font-size="10.5" fill="${SUAVE}" text-anchor="end">${esc(formato(v))}</text>`;
    const lp = series.every((s) => String(s.nombre).length < 5) ? 64 : 115, l0 = W - der - lp * Math.max(2, series.length);
    const ley = series.map((s, i) => `<rect x="${l0 + i * lp}" y="12" width="12" height="12" rx="2" fill="${s.color}"/><text x="${l0 + 17 + i * lp}" y="22" font-size="11.5" fill="${TINTA}">${esc(s.nombre)}</text>`).join('');
    const cuerpo = cats.map((c, k) => {
      const x0 = izq + k * grupo + (grupo - bw * series.length - 2 * (series.length - 1)) / 2;
      return series.map((s, i) => { const v = Number(s.valores[k]) || 0; const yy = y(v); return `<rect x="${(x0 + i * (bw + 2)).toFixed(1)}" y="${yy.toFixed(1)}" width="${bw.toFixed(1)}" height="${(top + alto - yy).toFixed(1)}" rx="3" fill="${s.color}"><title>${esc(`${c} · ${s.nombre}: ${formato(v)}`)}</title></rect>`; }).join('')
        + `<text x="${(izq + k * grupo + grupo / 2).toFixed(1)}" y="${h - 14}" font-size="11" fill="${SUAVE}" text-anchor="middle">${esc(c)}</text>`;
    }).join('');
    const datos = { k: 'C', ti: titulo, s: series.map((s) => ({ n: String(s.nombre), c: s.color, t: String(formato(s.valores.reduce((t, v) => t + (Number(v) > 0 ? Number(v) : 0), 0))), i: cats.map((c, k) => ({ e: String(c), v: Math.max(0, Number(s.valores[k]) || 0), t: String(formato(Number(s.valores[k]) || 0)) })) })) };
    return conDatos(marco(h, titulo, `${g}${ley}${cuerpo}<line x1="${izq}" x2="${W - der}" y1="${top + alto}" y2="${top + alto}" stroke="#9ca3af"/>`), datos);
  }

  // Pareto: porcentaje de cada causa (barras, de mayor a menor) y acumulado (línea) en un solo eje de 0 a 100 %, con la marca del 80 %.
  function pareto(titulo, items, max = 10) {
    let xs = items.map((i) => ({ ...i, etiqueta: window.IDIOMA?.t(i.etiqueta) ?? i.etiqueta })).filter((i) => Number(i.valor) > 0).sort((a, b) => b.valor - a.valor); if (!xs.length) return '';
    const total = xs.reduce((t, i) => t + Number(i.valor), 0), pc = (v) => Math.round((v / total) * 1000) / 10;
    if (xs.length > max) xs = [...xs.slice(0, max - 1), { etiqueta: window.IDIOMA?.t('Otros motivos') ?? 'Otros motivos', valor: xs.slice(max - 1).reduce((t, i) => t + Number(i.valor), 0) }];
    const h = 300, izq = 60, der = 16, top = 50, abajo = 46, alto = h - top - abajo, paso = (W - izq - der) / xs.length, bw = Math.min(64, paso - 14), y = (v) => top + alto - (v / 100) * alto, x = (k) => izq + k * paso + paso / 2;
    // La etiqueta se parte en dos renglones según el ancho disponible.
    const cabe = Math.max(8, Math.floor(paso / 6.4)), dos = (s) => { const r = ['']; String(s).split(' ').forEach((p) => { if ((r.at(-1) + ' ' + p).trim().length > cabe && r.at(-1) && r.length < 2) r.push(p); else r[r.length - 1] = `${r.at(-1)} ${p}`.trim(); }); return r.map((q) => corta(q, cabe)); };
    let ac = 0; const pts = xs.map((i, k) => { ac += Number(i.valor); return [x(k), y(pc(ac)), pc(ac)]; });
    const g = [0, 20, 40, 60, 80, 100].map((v) => `<line x1="${izq}" x2="${W - der}" y1="${y(v)}" y2="${y(v)}" stroke="${v === 80 ? '#9ca3af' : REJILLA}"${v === 80 ? ' stroke-dasharray="5 4"' : ''}/><text x="${izq - 6}" y="${y(v) + 4}" font-size="10.5" fill="${SUAVE}" text-anchor="end">${v} %</text>`).join('');
    const ley = `<rect x="${W - 230}" y="12" width="12" height="12" rx="2" fill="${NARANJA}"/><text x="${W - 213}" y="22" font-size="11.5" fill="${TINTA}">Del total</text><line x1="${W - 120}" x2="${W - 104}" y1="18" y2="18" stroke="${AZUL}" stroke-width="2"/><text x="${W - 99}" y="22" font-size="11.5" fill="${TINTA}">Acumulado</text>`;
    const cuerpo = xs.map((i, k) => { const v = pc(i.valor), yy = y(v); return `<rect x="${(x(k) - bw / 2).toFixed(1)}" y="${yy.toFixed(1)}" width="${bw.toFixed(1)}" height="${(top + alto - yy).toFixed(1)}" rx="3" fill="${NARANJA}"><title>${esc(`${i.etiqueta}: ${num(i.valor)} · ${v} %`)}</title></rect>${dos(i.etiqueta).map((q, n) => `<text x="${x(k).toFixed(1)}" y="${h - 28 + n * 13}" font-size="10.5" fill="${TINTA}" text-anchor="middle">${esc(q)}</text>`).join('')}`; }).join('');
    const lin = `<path d="M${pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' L')}" fill="none" stroke="${AZUL}" stroke-width="2"/>${pts.map((p) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="4" fill="${AZUL}" stroke="#fff" stroke-width="2"/><text x="${p[0].toFixed(1)}" y="${(p[1] - 8).toFixed(1)}" font-size="10.5" fill="${TINTA}" text-anchor="middle">${p[2]} %</text>`).join('')}`;
    return conDatos(marco(h, titulo, `${g}${ley}${cuerpo}${lin}`), { k: 'B', ti: titulo, c: NARANJA, i: xs.map((i) => ({ e: i.etiqueta, v: Number(i.valor), t: num(i.valor) })) });
  }

  function linea(titulo, puntos, formato = num, color = AZUL) {
    if (puntos.length < 2) return '';
    const h = 260, izq = 80, der = 16, top = 40, abajo = 34, alto = h - top - abajo;
    const ys = puntos.map((p) => Number(p.y)); const min = Math.min(0, ...ys);
    const [tope, paso] = escala(Math.max(...ys) - min);
    const X = (i) => izq + (i / (puntos.length - 1)) * (W - izq - der);
    const Y = (v) => top + alto - ((v - min) / tope) * alto;
    let g = '';
    for (let v = 0; v <= tope + 1e-9; v += paso) g += `<line x1="${izq}" x2="${W - der}" y1="${Y(min + v)}" y2="${Y(min + v)}" stroke="${REJILLA}"/><text x="${izq - 6}" y="${Y(min + v) + 4}" font-size="10.5" fill="${SUAVE}" text-anchor="end">${esc(formato(min + v))}</text>`;
    // Escalones: el saldo se mantiene hasta el siguiente movimiento.
    let d = `M${X(0).toFixed(1)},${Y(ys[0]).toFixed(1)}`;
    for (let i = 1; i < puntos.length; i++) d += ` H${X(i).toFixed(1)} V${Y(ys[i]).toFixed(1)}`;
    const marcas = [0, Math.floor((puntos.length - 1) / 2), puntos.length - 1].map((i) => `<text x="${X(i)}" y="${h - 14}" font-size="11" fill="${SUAVE}" text-anchor="${i === 0 ? 'start' : i === puntos.length - 1 ? 'end' : 'middle'}">${esc(puntos[i].x)}</text>`).join('');
    return marco(h, titulo, `${g}<path d="${d}" fill="none" stroke="${color}" stroke-width="2"/>${marcas}`);
  }

  function png(svg) {
    svg = elegida(svg);
    svg = window.IDIOMA?.svg?.(svg) ?? svg;
    return new Promise((ok, mal) => {
      const w = Number(svg.match(/width="(\d+)"/)[1]), h = Number(svg.match(/height="(\d+)"/)[1]);
      const img = new Image();
      img.onload = () => {
        const cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h * 2;
        const c = cv.getContext('2d'); c.scale(2, 2); c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.drawImage(img, 0, 0, w, h);
        ok({ base64: cv.toDataURL('image/png').split(',')[1], width: Math.round(w * 0.8), height: Math.round(h * 0.8) });
      };
      img.onerror = () => mal(new Error('No se pudo dibujar la gráfica'));
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    });
  }

  // ---------- Visualización a elegir: barras (la que se usa si no se elige otra), círculo o pay ----------
  // Cada gráfica lleva sus datos en data-gr; con ellos se dibuja la versión circular en pantalla, en el PDF y en el Excel.
  //   GRAFICAS.tipo()                 tipo elegido en la pantalla abierta: BARRAS | CIRCULO | PAY
  //   GRAFICAS.selector()             botones para elegirlo; se ponen solos junto a las gráficas (o donde haya [data-gr-aqui])
  //   GRAFICAS.elegida(html, tipo)    cambia las gráficas de un texto HTML al tipo elegido
  //   evento «graficas:tipo»          avisa del cambio a las pantallas que reparten sus gráficas por páginas
  const TIPOS = [['BARRAS', 'Barras', 'ti-chart-bar'], ['CIRCULO', 'Círculo', 'ti-chart-donut'], ['PAY', 'Pay', 'ti-chart-pie']];
  // Tonos en orden fijo, distinguibles entre vecinos también con daltonismo; el gris es para «Otros».
  const TONOS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2'], GRIS = '#9ca3af';
  const elegidos = new Map(), clave = () => location.hash.split('?')[0];
  const tipo = () => elegidos.get(clave()) || 'BARRAS';
  const conDatos = (svg, d) => (svg ? svg.replace('<svg ', `<svg class="gr-svg" data-gr="${esc(JSON.stringify(d))}" `) : '');
  const suma = (xs) => xs.reduce((t, x) => t + Number(x.v), 0);
  const parte = (v, t) => `${(Math.round((v / t) * 1000) / 10).toLocaleString('es-GT')} %`;
  // Del claro al oscuro en un mismo tono, para categorías con orden (meses, días, tramos).
  const gama = (color, k, n) => { const c = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)), f = n < 2 ? 0 : (k / (n - 1)) * 2 - 1; return `#${c.map((v) => Math.round(f < 0 ? v + (255 - v) * -f * 0.5 : v * (1 - f * 0.5)).toString(16).padStart(2, '0')).join('')}`; };
  // Deja las mayores y junta el resto en «Otros», sin cambiar el orden.
  function juntar(xs, max) {
    if (xs.length <= max) return xs;
    const van = new Set([...xs].sort((a, b) => b.v - a.v).slice(0, max - 1)), resto = xs.filter((x) => !van.has(x)), v = suma(resto);
    return [...xs.filter((x) => van.has(x)), { e: `Otros (${resto.length})`, v, t: num(v), otros: true }];
  }
  function rebanadas(xs, cx, cy, r, dona) {
    const total = suma(xs), p = (a, q) => `${(cx + q * Math.sin(a)).toFixed(2)},${(cy - q * Math.cos(a)).toFixed(2)}`; let a = 0;
    const arcos = xs.map((x) => {
      const b = a + (x.v / total) * 2 * Math.PI, gr = b - a > Math.PI ? 1 : 0, t = `<title>${esc(`${x.e}: ${x.t}`)}</title>`; x.medio = (a + b) / 2;
      const d = b - a > 2 * Math.PI - 1e-6 ? `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${x.c}">${t}</circle>` : `<path d="M${cx},${cy} L${p(a, r)} A${r},${r} 0 ${gr} 1 ${p(b, r)} Z" fill="${x.c}" stroke="#fff" stroke-width="2" stroke-linejoin="round">${t}</path>`;
      a = b; return d;
    }).join('');
    return arcos + (dona ? `<circle cx="${cx}" cy="${cy}" r="${(r * 0.58).toFixed(1)}" fill="#fff"/>` : '');
  }
  const rotulo = (x, cx, cy, r, texto) => { const s = Math.sin(x.medio), X = cx + (r + 9) * s, Y = cy - (r + 11) * Math.cos(x.medio) + 4; return `<text x="${X.toFixed(1)}" y="${Y.toFixed(1)}" font-size="10.5" fill="${TINTA}" text-anchor="${s > 0.25 ? 'start' : s < -0.25 ? 'end' : 'middle'}">${esc(texto)}</text>`; };
  const centro = (cx, cy, t) => `<text x="${cx}" y="${cy - 4}" font-size="10.5" fill="${SUAVE}" text-anchor="middle">Total</text><text x="${cx}" y="${cy + 13}" font-size="${t.length > 14 ? 10 : t.length > 11 ? 11 : 13}" font-weight="bold" fill="${TINTA}" text-anchor="middle">${esc(t)}</text>`;
  // d: { k: 'B', ti, i: [{ e, v, t }], c, orden }  o  { k: 'C', ti, s: [{ n, c, t, i: [...] }] }
  function circular(d, dona) {
    const razon = /%/.test(d.ti);   // porcentajes: sumarlos no da un total, se muestra su valor y no la parte
    if (d.k === 'B' || d.s.length === 1) {
      const o = d.k === 'B' ? d : { ...d.s[0], orden: true }, xs = juntar(o.i.filter((x) => x.v > 0), o.orden ? 12 : 8).map((x) => ({ ...x })); if (!xs.length) return marco(80, d.ti, `<text x="${W / 2}" y="52" font-size="12" fill="${SUAVE}" text-anchor="middle">Sin valores para graficar</text>`);
      xs.forEach((x, k) => { x.c = x.otros ? GRIS : o.orden ? gama(o.c, k, xs.length) : TONOS[k] || GRIS; });
      const total = suma(xs), pct = razon || xs.some((x) => String(x.t).includes('%')), paso = d.g ? 28 : 19, h = Math.max(d.g ? 300 : 208, 56 + xs.length * paso), cy = 34 + (h - 40) / 2, cx = 170, r = Math.min(d.g ? 122 : 96, (h - 72) / 2), l0 = 330, y0 = cy - (xs.length * paso) / 2 + (d.g ? 18 : 14);
      // El total va al centro solo si todos los textos son cantidades que se pueden sumar.
      const q = !pct && xs.every((x) => /^(Q\s?)?-?[\d.,]+$/.test(String(x.t).trim()) || x.otros), Q = q && xs.some((x) => /^Q/.test(String(x.t))) ? 'Q ' : '';
      const m = (v) => (Q ? v.toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : num(v));
      xs.forEach((x) => { if (x.otros) x.t = pct ? '' : `${Q}${m(x.v)}`; });
      return marco(h, d.ti, rebanadas(xs, cx, cy, r, dona) + (dona && q ? centro(cx, cy, o.tt && !Q ? o.tt : `${Q}${m(total)}`) : '')
        + (pct ? '' : xs.filter((x) => x.v / total >= 0.04 && xs.length > 1).map((x) => rotulo(x, cx, cy, r, parte(x.v, total))).join(''))
        + xs.map((x, k) => { const y = y0 + k * paso, n = Math.min(48, Math.max(10, Math.floor(((pct ? 870 : 800) - l0 - 32 - String(x.t).length * 6.4) / 7.6))), ls = d.g ? partir(x.e, n) : [corta(x.e, n)]; return `<rect x="${l0}" y="${(y - 10).toFixed(1)}" width="12" height="12" rx="2" fill="${x.c}"/>${ls.map((q, j) => `<text x="${l0 + 20}" y="${(y - (ls.length - 1) * 5.5 + j * 12).toFixed(1)}" font-size="${ls.length > 1 ? 11 : 12}" fill="${TINTA}">${esc(q)}</text>`).join('')}<text x="${pct ? 870 : 800}" y="${y.toFixed(1)}" font-size="12" fill="${TINTA}" text-anchor="end">${esc(x.t)}</text>${pct ? '' : `<text x="870" y="${y.toFixed(1)}" font-size="12" fill="${SUAVE}" text-anchor="end">${parte(x.v, total)}</text>`}`; }).join(''));
    }
    // Varias series: un círculo por serie, con cada categoría rotulada en su parte.
    const col = Math.min(3, d.s.length), an = W / col, alto = 262, h = 30 + Math.ceil(d.s.length / col) * alto;
    return marco(h, d.ti, d.s.map((s, j) => {
      const cx = (j % col) * an + an / 2, y = 30 + Math.floor(j / col) * alto, cy = y + 146, r = 80, pos = s.i.map((x, k) => ({ ...x, c: gama(s.c, k, s.i.length) })).filter((x) => x.v > 0), xs = juntar(pos, 12).map((x) => (x.otros ? { ...x, c: GRIS } : x)), total = suma(xs);
      const cab = `<text x="${cx}" y="${y + 18}" font-size="12" font-weight="bold" fill="${TINTA}" text-anchor="middle">${esc(s.n)}</text>${razon ? '' : `<text x="${cx}" y="${y + 33}" font-size="11.5" fill="${SUAVE}" text-anchor="middle">${esc(s.t)}</text>`}`;
      if (!xs.length) return `${cab}<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${REJILLA}" stroke-width="2"/><text x="${cx}" y="${cy + 4}" font-size="11" fill="${SUAVE}" text-anchor="middle">Sin valores</text>`;
      return cab + rebanadas(xs, cx, cy, r, dona) + xs.filter((x) => x.v / total >= 0.03).map((x) => rotulo(x, cx, cy, r, `${corta(x.e, 14)} ${razon ? x.t : parte(x.v, total)}`)).join('');
    }).join(''));
  }
  const dibujar = (d, t) => circular(d, t === 'CIRCULO');
  const leer = (s) => JSON.parse(s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
  const elegida = (html, t = tipo()) => String(html ?? '').replace(/<svg class="gr-svg" data-gr="([^"]*)"([\s\S]*?)<\/svg>/g, (z, d, resto) => (t === 'BARRAS' ? `<svg${resto}</svg>` : dibujar(leer(d), t)));

  const selector = () => `<span class="gr-elegir" role="group" aria-label="Ver las gráficas como">${TIPOS.map(([k, n, i]) => `<button type="button" data-gr-tipo="${k}" class="${k === tipo() ? 'activa' : ''}" aria-pressed="${k === tipo()}"><i class="ti ${i}" aria-hidden="true"></i> ${n}</button>`).join('')}</span>`;
  const enBarras = new WeakMap(), vivas = document.getElementsByClassName('gr-svg');
  function acomodar() {
    const t = tipo();
    [...vivas].forEach((s) => {
      const caja = s.closest('.pr-graficas, .ca-graficas') || s.parentElement, pant = s.closest('#pantalla, .vista, main') || document.body, aqui = pant.querySelector('[data-gr-aqui]');
      if (aqui) { if (!aqui.firstElementChild) aqui.innerHTML = selector(); } else if (caja && !caja.querySelector('.gr-elegir')) {
        const h = caja.querySelector(':scope > h3'); if (h) h.insertAdjacentHTML('beforeend', selector()); else caja.insertAdjacentHTML('afterbegin', `<div class="gr-barra">${selector()}</div>`);
      }
      if ((s.dataset.grVe || 'BARRAS') === t) return;
      const base = enBarras.get(s) || s; let n = base;
      if (t !== 'BARRAS') { const c = document.createElement('div'); c.innerHTML = dibujar(JSON.parse(s.dataset.gr), t); n = c.firstElementChild; n.setAttribute('class', 'gr-svg'); n.dataset.gr = s.dataset.gr; n.dataset.grVe = t; const pa = base.getAttribute('preserveAspectRatio'); if (pa) n.setAttribute('preserveAspectRatio', pa); enBarras.set(n, base); }
      s.replaceWith(n);
    });
    document.querySelectorAll('.gr-elegir [data-gr-tipo]').forEach((b) => { const si = b.dataset.grTipo === t; if (b.classList.contains('activa') !== si) { b.classList.toggle('activa', si); b.setAttribute('aria-pressed', si); } });
  }
  new MutationObserver(() => { if (vivas.length) acomodar(); }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-gr-tipo]'); if (!b || b.dataset.grTipo === tipo()) return;
    elegidos.set(clave(), b.dataset.grTipo); acomodar(); document.dispatchEvent(new CustomEvent('graficas:tipo', { detail: tipo() }));
  });

  window.GRAFICAS = { TIPOS, tipo, selector, elegida, barras, columnas, pareto, linea, png, COLORES: { AZUL, VERDE, NARANJA } };
})();
