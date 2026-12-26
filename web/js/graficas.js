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

  function barras(titulo, items, color = AZUL, tope = 0) {   // tope: misma escala en varias gráficas
    const xs = items.filter((i) => Number(i.valor) > 0);
    if (!xs.length) return '';
    const fila = 24, top = 38, izq = 300, h = top + xs.length * fila + 10;
    const max = Math.max(tope, ...xs.map((i) => Number(i.valor)));
    const ancho = W - izq - 130;
    return marco(h, titulo, xs.map((i, k) => {
      const y = top + k * fila, w = Math.max(2, (Number(i.valor) / max) * ancho);
      return `<text x="${izq - 8}" y="${y + 12}" font-size="11.5" fill="${TINTA}" text-anchor="end">${esc(corta(i.etiqueta, 46))}</text>
        <rect x="${izq}" y="${y + 1}" width="${w.toFixed(1)}" height="15" rx="3" fill="${color}"/>
        <text x="${izq + w + 6}" y="${y + 12}" font-size="11.5" fill="${SUAVE}">${esc(i.texto ?? num(i.valor))}</text>`;
    }).join(''));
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
    return marco(h, titulo, `${g}${ley}${cuerpo}<line x1="${izq}" x2="${W - der}" y1="${top + alto}" y2="${top + alto}" stroke="#9ca3af"/>`);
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
    return marco(h, titulo, `${g}${ley}${cuerpo}${lin}`);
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

  window.GRAFICAS = { barras, columnas, pareto, linea, png, COLORES: { AZUL, VERDE, NARANJA } };
})();
