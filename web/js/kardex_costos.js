// Kardex con costos: los costos de cada movimiento (como los guardó el sistema anterior o, en los nuevos, con promedio ponderado),
// la tabla que los muestra sin desplazamientos y el resumen por artículo (script 702, articulos_costos).
(function () {
  const { esc } = window.UI, { fmt } = window.BANCOS;
  const num = (v) => (v == null || v === '' ? null : Number(v));
  const cant = (n) => Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const costo = (n) => (n == null ? '—' : Number(n).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 4 }));
  // Orden en que se registraron los movimientos: con él cuadran las existencias y los promedios guardados.
  const ordenar = (xs) => xs.map((x) => ({ x, k: Date.parse(x.fecha_movimiento || x.creado_en) || 0, r: x.registro_anterior ?? Infinity })).sort((a, b) => a.k - b.k || (a.r === b.r ? 0 : a.r - b.r) || a.x.id - b.x.id).map((o) => o.x);
  // Misma regla que articulos_costos en la base de datos. Agrega a cada movimiento: exLote, total, uni, mov, prom y valor.
  function calcular(movs) {
    const xs = ordenar(movs), T = {}, C = {}, lotes = {}, anul = {}, rev = {}; let total = 0, ulp = 0, ult = null;
    xs.forEach((m) => { if (m.tipo_movimiento === 7) anul[m.no_doc_anterior] = Date.parse(m.fecha_movimiento || m.creado_en); if (Number(m.cantidad) < 0 && m.ingreso_linea_id) rev[m.ingreso_linea_id] = Math.max(rev[m.ingreso_linea_id] || 0, m.id); });
    const filas = xs.map((m) => {
      const c = Number(m.cantidad), u = num(m.costo_unitario) || 0, s = num(m.costo_promedio), b = m.bodega_id, l = `${b}|${m.lote || ''}`, t = T[b] || 0; let p = C[b] || 0;
      if (s > 0) p = s;
      else if (s == null && c > 0 && u > 0) p = t > 0 && p > 0 ? (t * p + c * u) / (t + c) : u;
      else if (s == null && !p) p = ulp;
      T[b] = t + c; C[b] = p; if (p > 0) ulp = p; total += c; lotes[l] = (lotes[l] || 0) + c;
      if (c > 0 && u > 0 && m.estado_anterior !== 'A') {
        const reg = Date.parse(m.fecha_movimiento || m.creado_en), sin = (m.tipo_movimiento === 1 && anul[m.no_doc_anterior] >= reg) || rev[m.ingreso_linea_id] > m.id;
        if (['INGRESO', 'COMPRA'].includes(m.origen) && !sin) ult = { costo: u, m, origen: 'COMPRA' };
        else if (m.origen === 'AJUSTE' && ult?.origen !== 'COMPRA') ult = { costo: u, m, origen: 'AJUSTE' };
      }
      total = Math.round(total * 1e6) / 1e6; const prom = s ?? p, ea = num(m.existencia_acumulada), ct = num(m.costo_total);
      return { ...m, c, costo: u, total, exLote: lotes[l], prom, movimiento: num(m.costo_movimiento) ?? Math.abs(c) * u, valorTotal: ct != null && ea != null && Math.abs(ea - total) < 0.001 ? ct : total * prom };
    });
    let q = 0, v = 0; Object.keys(T).forEach((b) => { if (T[b] > 0 && C[b] > 0) { q += T[b]; v += T[b] * C[b]; } });
    return { filas, existencia: total, promedio: q ? v / q : ulp, ultimo: ult, bodegas: T };
  }
  // Resumen por artículo de una empresa: Map(producto → { existencia, ultimo, fecha, doc, origen, promedio, bodegas }).
  async function deEmpresa(sb, loc) {
    const { data, error } = loc ? await sb.rpc('articulos_costos', { p_localidad: loc }) : { data: [] };
    return { error, mapa: new Map((data || []).map((x) => [x.id, x])) };
  }

  // ---------- Tabla: cada renglón junta en dos líneas lo que va unido (documento, fechas, lote, estado) ----------
  const dos = (a, b, cls = '') => `<span class="kc-a ${cls}">${a}</span>${b ? `<small>${b}</small>` : ''}`;
  const neg = (n) => (Number(n) < 0 ? ' pc-rojo' : '');
  const estado = (m) => (m.estado_anterior === 'A' ? ['Anulado', 'anulada'] : ['Vigente', 'aprobada']);
  const COLS = [['n', '#', 'n'], ['mov', 'Movimiento'], ['doc', 'Documento'], ['fec', 'Fecha'], ['bod', 'Bodega'], ['lot', 'Lote'], ['can', 'Cantidad', 'n'], ['exl', 'En el lote', 'n'], ['ext', 'Total', 'n'], ['uni', 'Unitario', 'n'], ['cmo', 'Movimiento', 'n'], ['pro', 'Promedio', 'n'], ['val', 'Total', 'n'], ['est', 'Estado'], ['obs', 'Observaciones']];
  function tabla(movs, { serie, bodega, attr, conBodega, saldo }) {
    const cols = COLS.filter(([k]) => conBodega || k !== 'bod').map(([k, t, n]) => [k, k === 'lot' && serie ? 'Serie' : k === 'exl' && serie ? 'En la serie' : t, n]), n = movs.length, hoy = fmt.hoy();
    const etiqueta = { exl: serie ? 'Existencia serie' : 'Existencia lote', ext: 'Existencia total', uni: 'Costo unitario', cmo: 'Costo movimiento', pro: 'Costo promedio', val: 'Costo total' };
    const celdas = (m, i) => {
      const [e, ec] = estado(m), ven = m.fecha_vencimiento, g = m.fecha_movimiento || m.creado_en;
      return { n: n - i, mov: `<span class="kx-origen kx-${m.c > 0 ? 'e' : 's'}" title="Tipo ${m.tipo}">${esc(m.nombre)}</span>`, doc: dos(esc(m.fisico || '—'), m.interno !== '' ? `Interno ${esc(String(m.interno))}` : ''),
        fec: dos(esc(fmt.fechaDia(m.fecha)), g ? esc(fmt.fechaHora(g)) : ''), bod: esc(bodega(m.bodega_id)), lot: dos(esc(m.lote || '—'), [ven && `<i class="${ven < hoy ? 'pc-rojo' : ''}">Vence ${esc(fmt.fechaDia(ven))}</i>`, m.fabricacion && `Fab. ${esc(fmt.fechaDia(m.fabricacion))}`].filter(Boolean).join(' · ')),
        can: `<b class="${m.c < 0 ? 'kx-sal' : 'kx-ent'}">${cant(m.c)}</b>`, exl: cant(m.exLote), ext: `<b>${cant(m.total)}</b>`, uni: costo(m.costo), cmo: costo(m.movimiento), pro: `<span class="${neg(m.prom)}">${costo(m.prom)}</span>`, val: `<b class="${neg(m.valorTotal)}">${costo(m.valorTotal)}</b>`,
        est: dos(`<span class="pc-marca ${ec}">${e}</span>`, esc(m.usuario || '')), obs: esc(m.observaciones || '—') };
    };
    const antes = conBodega ? 6 : 5;
    return `<table class="kc-t"><colgroup>${cols.map(([k]) => `<col class="kc-${k}">`).join('')}</colgroup>
      <thead><tr class="kc-gr"><th colspan="${antes}">Documento</th><th colspan="3" class="kc-g">Existencias</th><th colspan="4" class="kc-g kc-gc">Costos en quetzales</th><th colspan="2" class="kc-g">Control</th></tr>
        <tr>${cols.map(([k, t, d]) => `<th class="${d ? 'num' : ''} kc-c-${k}">${t}</th>`).join('')}</tr></thead>
      <tbody>${movs.map((m, i) => { const v = celdas(m, i); return `<tr${attr(m)}>${cols.map(([k, t, d]) => `<td class="${d ? 'num' : ''} kc-c-${k}" data-t="${etiqueta[k] || t}">${v[k]}</td>`).join('')}</tr>`; }).join('')}
        ${saldo ? `<tr class="kx-ini"><td colspan="${antes + 2}">${esc(saldo[0])}</td><td class="num">${cant(saldo[1])}</td><td colspan="6"></td></tr>` : ''}</tbody></table>`;
  }
  // Reparte los renglones en páginas que caben en el alto disponible. Devuelve la página mostrada y cuántas hay.
  function paginar(caja, pag, libre) {
    const trs = [...caja.querySelectorAll('tbody tr')]; trs.forEach((tr) => { tr.hidden = false; });
    if (!trs.length) return { pag: 0, paginas: 1, desde: 0, hasta: 0, n: 0 };
    const altos = trs.map((tr) => tr.offsetHeight), paginas = [[]]; let h = 0;
    trs.forEach((tr, i) => { if (h + altos[i] > libre && paginas[paginas.length - 1].length) { paginas.push([]); h = 0; } paginas[paginas.length - 1].push(i); h += altos[i]; });
    const p = Math.max(0, Math.min(pag, paginas.length - 1)), ver = new Set(paginas[p]); trs.forEach((tr, i) => { tr.hidden = !ver.has(i); });
    return { pag: p, paginas: paginas.length, desde: paginas[p][0] + 1, hasta: paginas[p][paginas[p].length - 1] + 1, n: trs.length };
  }
  const paginador = (k, r, que) => { const b = (p, ic, t, no) => `<button type="button" class="icono-boton" data-kc-ir="${k}" data-a="${p}" aria-label="${t}" title="${t}" ${no ? 'disabled' : ''}><i class="ti ti-${ic}" aria-hidden="true"></i></button>`, f = (x) => x.toLocaleString('es-GT');
    return `<span>${r.n ? `${f(r.desde)} a ${f(r.hasta)} de ${f(r.n)} ${que}` : `Sin ${que}`}</span>${r.paginas > 1 ? `<span class="kc-pg">${b(0, 'chevrons-left', 'Primera página', !r.pag)}${b(r.pag - 1, 'chevron-left', 'Página anterior', !r.pag)}<em>${f(r.pag + 1)} / ${f(r.paginas)}</em>${b(r.pag + 1, 'chevron-right', 'Página siguiente', r.pag >= r.paginas - 1)}${b(r.paginas - 1, 'chevrons-right', 'Última página', r.pag >= r.paginas - 1)}</span>` : ''}`; };
  // Botón para volver a la pantalla desde donde se abrió el Kardex o el proveedor de un artículo.
  // `desde` cambia el rótulo cuando la ficha se abrió desde otra pantalla (p. ej. la toma física).
  let origen = null;
  const desde = (texto, id) => { origen = { texto, id: String(id) }; };
  const rotulo = () => (origen && location.hash.split('/')[3] === origen.id ? origen.texto : 'Volver al artículo');
  const volver = (abierto) => (abierto && history.length > 1 ? '<button type="button" class="boton secundario-sm" data-volver-articulo><i class="ti ti-arrow-left" aria-hidden="true"></i> ' + rotulo() + '</button>' : '');
  document.addEventListener('click', (e) => { if (e.target.closest?.('[data-volver-articulo]')) history.back(); });

  window.KARDEX_COSTOS = { calcular, deEmpresa, tabla, paginar, paginador, volver, desde, estado, cant, costo };
})();
