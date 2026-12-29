// Gráficas de las pantallas que muestran gastos: una paleta «Gráficas», separada de los registros, con la misma información de la pantalla.
// Se agrega sola (barra «Registros | Gráficas» sobre el contenido). Para sumar otra pantalla basta una entrada en G.
//   · tabla(): usa las filas que la pantalla tiene en ese momento, con sus filtros y su búsqueda.
//   · Cajas chicas y Recibos de gastos leen sus documentos, porque la lista solo trae los totales.
// El Reporte de Gastos de las rutas y los reportes que ya traían sus gráficas las dibujan ellos mismos.
(function () {
  const M3 = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const { esc } = window.UI, Z = () => window.GRAFICAS, C = () => Z().COLORES;
  const num = (v) => Number(v) || 0, r2 = (v) => Math.round((num(v) + Number.EPSILON) * 100) / 100;
  const m2 = (v) => r2(v).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), Q = (v) => `Q ${m2(v)}`;
  const legible = (s) => { const t = String(s || '').trim(); return t && t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t; };

  // ---------- Resumir y dibujar ----------
  const agrupar = (xs, k, v) => { const m = new Map(); xs.forEach((x) => { const c = k(x) || 'Sin definir'; m.set(c, r2((m.get(c) || 0) + num(v(x)))); }); return [...m.entries()].filter(([, t]) => t > 0).sort((a, b) => b[1] - a[1]); };
  function barras(titulo, pares, color, max = 10) {
    const total = pares.reduce((t, x) => t + x[1], 0), xs = pares.slice(0, max), resto = pares.slice(max);
    if (resto.length) xs.push([`Otros (${resto.length})`, resto.reduce((t, x) => t + x[1], 0)]);
    return Z().barras(titulo, xs.map(([e, v]) => ({ etiqueta: e, valor: v, texto: `${Q(v)} (${Math.round((v / total) * 1000) / 10} %)` })), color || C().AZUL);
  }
  // k: 'aaaa-mm'. Los últimos 12 meses con datos.
  function porMes(titulo, xs, k, v, color) {
    const m = new Map(); xs.forEach((x) => { const c = k(x); if (c) m.set(c, r2((m.get(c) || 0) + num(v(x)))); });
    const ks = [...m.keys()].sort().slice(-12); if (!ks.length) return '';
    return Z().columnas(titulo, ks.map((c) => `${M3[Number(c.slice(5)) - 1]} ${c.slice(2, 4)}`), [{ nombre: 'Gastos', color: color || C().NARANJA, valores: ks.map((c) => m.get(c)) }], m2);
  }
  const dos = (titulo, xs, [n1, v1], [n2, v2], e, max = 8) => (xs.length ? Z().columnas(titulo, xs.slice(0, max).map((x) => String(e(x)).slice(0, Math.min(max, xs.length) > 5 ? 14 : 24)), [{ nombre: n1, color: C().AZUL, valores: xs.slice(0, max).map(v1) }, { nombre: n2, color: C().NARANJA, valores: xs.slice(0, max).map(v2) }], m2) : '');

  // ---------- Filas de la tabla que está en la pantalla ----------
  const plano = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
  function texto(c) {
    const e = c?.querySelector('select, input:not([type="checkbox"]), textarea'); if (e) return e.tagName === 'SELECT' ? e.selectedOptions[0]?.textContent.trim() || '' : e.value;
    const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.data.trim()) return n.data.trim(); return '';
  }
  function valor(c) {
    const e = c?.querySelector('input, select'); const t = e ? String(e.value) : c?.textContent || '', m = t.match(/[\d,]+(?:\.\d+)?/); if (!m) return 0;
    const v = Number(m[0].replace(/,/g, '')) || 0; return /[-−(]\s*(Q\s*)?[\d,]/.test(t.slice(0, m.index + 1)) ? -v : v;
  }
  function tabla(caja, ...titulos) {
    const pide = titulos.map(plano);
    for (const t of caja.querySelectorAll('.ta-cuerpo table')) {
      const cs = [...(t.tHead?.rows[t.tHead.rows.length - 1]?.cells || [])].map((h) => plano(h.textContent)), i = pide.map((p) => cs.findIndex((c) => c === p || c.startsWith(`${p} ·`))); if (i.includes(-1)) continue;
      return [...t.tBodies].flatMap((b) => [...b.rows]).filter((r) => r.cells.length === cs.length && !/total|grupo/i.test(r.className) && !/anulad/i.test(`${r.className} ${r.textContent}`) && !/^(SUB)?TOTAL/.test(plano(r.textContent))).map((r) => ({ t: (k) => texto(r.cells[i[k]]), v: (k) => valor(r.cells[i[k]]) }));
    }
    return null;
  }
  const mesDe = (f) => { const m = String(f).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? `${m[3]}-${m[2].padStart(2, '0')}` : /^\d{4}-\d{2}/.test(f) ? f.slice(0, 7) : ''; };
  const loc = (caja) => Number(caja.querySelector('.bk-filtros select[name="loc"]')?.value) || null;
  const enLotes = async (ids, hacer) => { const out = []; for (let i = 0; i < ids.length; i += 150) { const { data, error } = await window.UI.todo(hacer(ids.slice(i, i + 150))); if (error) throw error; out.push(...data); } return out; };

  // ---------- Qué se grafica en cada pantalla ----------
  async function cajas(caja) {
    const sb = window.FIN.sb, l = loc(caja); if (!l) return null;
    const { data: cs, error } = await sb.from('cajas_chicas').select('id, codigo, nombre').eq('localidad_id', l); if (error) throw error; if (!cs.length) return [];
    // Los 12 meses más recientes que tienen subcajas.
    const { data: ps, error: e2 } = await window.UI.todo(sb.from('caja_periodos').select('id, caja_id, anio, mes').in('caja_id', cs.map((c) => c.id)).order('anio', { ascending: false }).order('mes', { ascending: false }).order('id')); if (e2) throw e2;
    const k = (p) => `${p.anio}-${String(p.mes).padStart(2, '0')}`, ult = new Set([...new Set(ps.map(k))].sort().slice(-12)), xs = ps.filter((p) => ult.has(k(p))), de = new Map(xs.map((p) => [p.id, p]));
    const ds = await enLotes(xs.map((p) => p.id), (ids) => sb.from('caja_documentos').select('id, periodo_id, total, proveedor_nombre, cuenta_gasto_id').in('periodo_id', ids).order('id'));
    const ctas = new Map((await enLotes([...new Set(ds.map((d) => d.cuenta_gasto_id).filter(Boolean))], (ids) => sb.from('cuentas').select('id, codigo, nombre').in('id', ids).order('id'))).map((c) => [c.id, `${c.codigo} ${c.nombre}`]));
    const nom = new Map(cs.map((c) => [c.id, `${c.codigo} ${c.nombre}`])), v = (d) => d.total;
    return [porMes('Gastos de caja chica por mes (Q)', ds, (d) => k(de.get(d.periodo_id)), v), barras('Gastos por cuenta contable (Q)', agrupar(ds, (d) => ctas.get(d.cuenta_gasto_id), v)),
      barras('Gastos por caja (Q)', agrupar(ds, (d) => nom.get(de.get(d.periodo_id)?.caja_id), v), C().VERDE), barras('Proveedores con mayor gasto (Q)', agrupar(ds, (d) => d.proveedor_nombre, v), C().NARANJA)];
  }
  const G = {
    'cajas-chicas': { f: cajas, nota: 'Documentos de todas las cajas de la empresa, últimos 12 meses con movimiento.' },
    'liquidacion-cajas-chicas': { f: cajas, nota: 'Documentos de todas las cajas de la empresa, últimos 12 meses con movimiento.' },
    'com-recibos': { nota: 'Recibos de gastos vigentes de la empresa, del año elegido.', f: async (caja) => {
      const sb = window.FIN.sb, l = loc(caja), a = Number(caja.querySelector('[name="rc_anio"]')?.value) || new Date().getFullYear(); if (!l) return null;
      const { data: rs, error } = await window.UI.todo(sb.from('com_recibos').select('id, fecha, estado, total, proveedor_nombre').eq('localidad_id', l).neq('estado', 'ANULADO').gte('fecha', `${a}-01-01`).lte('fecha', `${a}-12-31`).order('id')); if (error) throw error;
      const ls = await enLotes(rs.map((r) => r.id), (ids) => sb.from('com_recibo_lineas').select('id, tipo, monto').in('recibo_id', ids).order('id'));
      return [porMes('Gastos por mes (Q)', rs, (r) => mesDe(r.fecha), (r) => r.total), barras('Gastos por tipo (Q)', agrupar(ls, (x) => legible(x.tipo), (x) => x.monto)), barras('Gastos por proveedor (Q)', agrupar(rs, (r) => r.proveedor_nombre, (r) => r.total), C().NARANJA), barras('Con factura y pendientes (Q)', agrupar(rs, (r) => legible(r.estado), (r) => r.total), C().VERDE)];
    } },
    'consultar-compras': { nota: 'Compras de la lista, sin las anuladas.', f: (caja) => {
      const xs = tabla(caja, 'Fecha', 'Proveedor', 'Clasificación', 'Total', 'Tipo de compra'); if (!xs) return null; const v = (x) => x.v(3);
      return [porMes('Compras y gastos por mes (Q)', xs, (x) => mesDe(x.t(0)), v), barras('Por proveedor (Q)', agrupar(xs, (x) => x.t(1), v)), barras('Por clasificación (Q)', agrupar(xs, (x) => legible(x.t(2)), v), C().VERDE), barras('Por tipo de compra (Q)', agrupar(xs, (x) => x.t(4), v), C().NARANJA)];
    } },
    'con-diferidos': { nota: 'Partidas de la lista.', f: (caja) => {
      const xs = tabla(caja, 'Descripción', 'Tipo', 'Monto Q', 'Saldo Q', 'Cuota Q'); if (!xs) return null;
      return [barras('Monto por tipo (Q)', agrupar(xs, (x) => legible(x.t(1)), (x) => x.v(2))), barras('Cuota mensual por partida (Q)', agrupar(xs, (x) => x.t(0), (x) => x.v(4)), C().NARANJA), dos('Aplicado y saldo por aplicar (Q)', [...xs].sort((a, b) => b.v(2) - a.v(2)), ['Aplicado', (x) => r2(x.v(2) - x.v(3))], ['Saldo', (x) => x.v(3)], (x) => x.t(0), 5)];
    } },
    'com-costo-poliza': { nota: 'Productos de la lista.', f: (caja) => {
      const xs = tabla(caja, 'Producto', 'FOB Q', 'Flete y seguro Q', 'DAI Q', 'Gastos Q', 'Costo Q'); if (!xs) return null; const s = (k) => r2(xs.reduce((t, x) => t + x.v(k), 0));
      return [barras('Composición del costo (Q)', [['FOB', s(1)], ['Flete y seguro', s(2)], ['DAI', s(3)], ['Gastos', s(4)]].filter((x) => x[1] > 0)), barras('Gastos por producto (Q)', agrupar(xs, (x) => x.t(0), (x) => x.v(4)), C().NARANJA), barras('Costo por producto (Q)', agrupar(xs, (x) => x.t(0), (x) => x.v(5)), C().VERDE)];
    } },
    'com-exp-costeo': { nota: 'Exportaciones de la lista; los gastos por tipo son los de la exportación elegida.', f: (caja) => {
      const xs = tabla(caja, 'Cliente', 'Valor Q', 'Costo Q', 'No.'); if (!xs) return null; const gs = tabla(caja, 'Tipo', 'Monto Q') || [];
      return [dos('Valor y costo por exportación (Q)', xs, ['Valor', (x) => x.v(1)], ['Costo', (x) => x.v(2)], (x) => `No. ${x.t(3)}`), barras('Gastos de la exportación elegida por tipo (Q)', agrupar(gs, (x) => legible(x.t(0)), (x) => x.v(1)), C().NARANJA), barras('Costo por cliente (Q)', agrupar(xs, (x) => x.t(0), (x) => x.v(2)), C().VERDE)];
    } },
    'analisis-costo-importacion': { nota: 'Compras importadas de la lista.', f: (caja) => {
      const xs = tabla(caja, 'Documento', 'Proveedor', 'Valor Q', 'Gastos Q'); if (!xs) return null;
      return [dos('Valor y gastos por compra (Q)', [...xs].sort((a, b) => b.v(2) - a.v(2)), ['Valor', (x) => x.v(2)], ['Gastos', (x) => x.v(3)], (x) => x.t(0)), barras('Gastos por compra (Q)', agrupar(xs, (x) => x.t(0), (x) => x.v(3)), C().NARANJA), barras('Gastos por proveedor (Q)', agrupar(xs, (x) => x.t(1), (x) => x.v(3)), C().VERDE)];
    } },
    'af-depreciacion': { falta: 'Elige la empresa para ver sus gráficas.', f: async (caja) => {
      const d = await caja.closest('.gg-pantalla')._depreciacion?.(); if (!d) return null; const rs = [...d.rubros].sort((a, b) => b.c - a.c), vs = [...d.rubros].sort((a, b) => (b.acum + b.libros) - (a.acum + a.libros)), ms = d.meses;
      const gs = [ms.length ? Z().columnas('Depreciación por mes (Q)', ms.map((x) => `${x.k.slice(0, 3)} ${x.k.slice(-2)}`), [{ nombre: 'Contable', color: C().AZUL, valores: ms.map((x) => x.c) }, { nombre: 'Fiscal', color: C().NARANJA, valores: ms.map((x) => x.f) }], m2) : '',
        dos('Contable y fiscal por tipo de activo (Q)', rs, ['Contable', (x) => x.c], ['Fiscal', (x) => x.f], (x) => legible(x.t)), dos('Depreciación acumulada y valor en libros (Q)', vs, ['Acumulada', (x) => x.acum], ['En libros', (x) => x.libros], (x) => legible(x.t)),
        d.activos.length ? barras('Activos con mayor depreciación (Q)', agrupar(d.activos, (x) => `${x.cod} ${legible(x.t)}`.trim(), (x) => x.c), C().VERDE) : ''];
      return Object.assign(gs, { nota: `${d.mes} · ${d.aplicada ? 'depreciación aplicada' : 'depreciación calculada, sin aplicar'} · todos los activos de la empresa` });
    } },
    'cre-recibos-egreso': { nota: 'Recibos de la lista, sin los anulados.', f: (caja) => {
      const xs = ([...caja.querySelectorAll('.cre-tabla')].find((t) => t._p?.filas)?._p.filas || []).filter((x) => x.estado !== 'ANULADO'), v = (x) => x.valor;
      return [porMes('Egresos por mes (Q)', xs, (x) => mesDe(x.fecha), v), barras('Egresos por tipo (Q)', agrupar(xs, (x) => legible(x.tipo), v)), barras('Egresos por concepto (Q)', agrupar(xs, (x) => legible(x.concepto), v), C().NARANJA)];
    } },
  };

  // ---------- Paleta ----------
  const BARRA = '<div class="con-barra gg-barra"><div class="rp-pestanas" role="tablist"><button type="button" role="tab" class="activa" aria-selected="true" data-gg-ver=""><i class="ti ti-list-details" aria-hidden="true"></i> Registros</button><button type="button" role="tab" aria-selected="false" data-gg-ver="1"><i class="ti ti-chart-bar" aria-hidden="true"></i> Gráficas</button></div></div>';
  const vivas = document.getElementsByClassName('gg-pantalla');
  function acomodar() {
    [...vivas].forEach((cont) => {
      const esp = cont.querySelector('.ta-espacio'), cu = esp?.querySelector(':scope > .ta-cuerpo'); if (!cu || esp.querySelector('[data-gg-ver]')) return;
      const doble = esp.matches('.bk-consultar'), con = doble && cu.querySelector(':scope > .con-barra .rp-pestanas'); if (doble && !con) return;   // paletas.js pone antes su barra «Registros | Detalle»
      if (con) return con.insertAdjacentHTML('beforeend', '<button type="button" role="tab" aria-selected="false" data-gg-ver="1"><i class="ti ti-chart-bar" aria-hidden="true"></i> Gráficas</button>');
      cu.insertAdjacentHTML('beforebegin', BARRA);
      window.dispatchEvent(new Event('resize'));   // la pantalla vuelve a medir su alto con la barra puesta
    });
  }
  function medir(b) {
    const s = b.querySelector('.pr-graficas'); if (!s) return; const n = s.querySelectorAll('svg').length, c = innerWidth < 900 || n < 2 ? 1 : 2, f = Math.ceil(n / c);
    s.style.setProperty('--n', c); s.style.setProperty('--alto', `${Math.max(200, Math.floor((innerHeight - s.getBoundingClientRect().top - scrollY - 76) / f) - 10)}px`);
  }
  async function mostrar(esp) {
    const id = esp.closest('.gg-pantalla').dataset.gastos, g = G[id], cu = esp.querySelector(':scope > .ta-cuerpo');
    let b = cu.querySelector(':scope > .gg-graf'); if (!b) { cu.insertAdjacentHTML('beforeend', '<section class="gg-graf" data-pal="GRAFICAS"></section>'); b = cu.lastElementChild; }
    const turno = b._t = (b._t || 0) + 1; b.innerHTML = '<p class="vacio">Preparando las gráficas…</p>';
    let gs, mal = '';
    try { gs = await g.f(esp); } catch (e) { mal = e.message || 'No se pudieron leer los datos.'; }
    if (b._t !== turno || !b.isConnected) return;
    const hay = (gs || []).filter(Boolean);
    b.innerHTML = hay.length ? `<section class="pr-graficas"><h3><i class="ti ti-chart-bar" aria-hidden="true"></i> Gráficas <small>${esc(gs.nota || g.nota)}</small></h3>${hay.join('')}</section>`
      : `<p class="vacio">${esc(mal || (gs === null && g.falta) || 'Sin gastos para graficar con estos filtros.')}</p>`;
    medir(b);
  }
  function ver(esp, si) {
    if (si) esp.dataset.gg = '1'; else delete esp.dataset.gg;
    esp.querySelectorAll('.rp-pestanas:has([data-gg-ver]) > button').forEach((x) => { const a = si ? x.dataset.ggVer === '1' : x.dataset.ggVer === '' || (x.dataset.conVer && x.dataset.conVer === esp.dataset.con); x.classList.toggle('activa', !!a); x.setAttribute('aria-selected', !!a); });
    if (si) mostrar(esp); else esp.querySelector(':scope > .ta-cuerpo > .gg-graf')?.remove();
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-gg-ver]'); if (b) return ver(b.closest('.ta-espacio'), b.dataset.ggVer === '1');
    const c = e.target.closest?.('[data-con-ver]'), esp = c?.closest('.ta-espacio[data-gg]'); if (esp) ver(esp, false);
  });
  // Al cambiar la empresa o un filtro se vuelven a hacer con los datos nuevos.
  let espera = 0;
  const repetir = (esp) => { clearTimeout(espera); espera = setTimeout(() => { if (esp.isConnected && esp.dataset.gg) mostrar(esp); }, 900); };
  ['change', 'input'].forEach((t) => document.addEventListener(t, (e) => { const esp = e.target.closest?.('.ta-espacio[data-gg]'); if (esp && !e.target.closest('.gg-graf')) repetir(esp); }));
  document.addEventListener('click', (e) => { const esp = e.target.closest?.('.ta-espacio[data-gg] > .ta-filtros')?.parentElement; if (esp && e.target.closest('button')) repetir(esp); });
  document.addEventListener('graficas:tipo', () => document.querySelectorAll('.gg-graf').forEach(medir));
  ['resize', 'gastos:medir'].forEach((t) => addEventListener(t, () => document.querySelectorAll('.gg-graf').forEach(medir)));

  Object.keys(G).forEach((id) => {
    const f = window.PANTALLAS?.[id]; if (!f) return;
    window.PANTALLAS[id] = function (cont, ...a) { cont.classList.add('gg-pantalla'); cont.dataset.gastos = id; const r = f.call(this, cont, ...a); acomodar(); return r; };
  });
  new MutationObserver(() => { if (vivas.length) acomodar(); }).observe(document.documentElement, { childList: true, subtree: true });
})();
