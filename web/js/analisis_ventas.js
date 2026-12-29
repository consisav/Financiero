// Facturación y ventas · Procesos · Análisis de Ventas (script 703).
//   Productos vendidos a los clientes con su costo, el costo con gastos administrativos y operativos, la cantidad y el costo promedio,
//   y los bloques que lo explican: resumen, meses, clientes, vendedores, precios por cliente, presupuesto, venta prevista e inteligencia
//   de negocios (ABC, rentabilidad, punto de equilibrio, segmentos, indicadores y simulador). Las metas se guardan en ganancia_parametros.datos.metas.
//   Las cifras salen del mismo motor de «Cálculo de la ganancia neta» (GANANCIA_NETA): los dos reportes dan siempre lo mismo.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, pestanas } = window.BANCOS;
  const M = () => window.GANANCIA_NETA;
  const r2 = (n) => { const x = Number(n) || 0; return Math.sign(x) * Math.round((Math.abs(x) + 1e-9) * 100) / 100 || 0; };
  const suma = (xs, k) => xs.reduce((t, x) => t + (Number(typeof k === 'function' ? k(x) : x[k]) || 0), 0);
  const prom = (xs) => (xs.length ? suma(xs, (x) => x) / xs.length : 0);
  const pct = (n, d = 1) => (n == null || !Number.isFinite(n) ? '—' : `${n.toLocaleString('es-GT', { maximumFractionDigits: d })} %`);
  const signo = (n, d = 1) => (n == null || !Number.isFinite(n) ? '—' : `${n > 0 ? '+' : ''}${pct(n, d)}`);
  const div = (a, b) => (b ? a / b : null);
  const cant = (n) => Number(n || 0).toLocaleString('es-GT', { maximumFractionDigits: 2 });
  const corto = (n) => { const a = Math.abs(n); return a >= 1e6 ? `${(n / 1e6).toLocaleString('es-GT', { maximumFractionDigits: 1 })} M` : a >= 1e3 ? `${(n / 1e3).toLocaleString('es-GT', { maximumFractionDigits: a >= 1e4 ? 0 : 1 })} k` : cant(Math.round(n)); };
  const MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  const nomMes = (m, anio) => `${MES[Number(m.slice(5, 7)) - 1]}${anio ? ` ${m.slice(2, 4)}` : ''}`;
  const DIA = 864e5, num = (d) => Date.parse(`${d}T00:00:00Z`) / DIA, fecha = (n) => new Date(n * DIA).toISOString().slice(0, 10);
  // Colores con respaldo fijo: en el PDF no existen las variables de la pantalla.
  const C = { azul: 'var(--av-1, #2f6fd6)', naranja: 'var(--av-2, #d9731a)', verde: 'var(--av-3, #1f9d74)', violeta: 'var(--av-4, #8f63d2)', gris: 'var(--av-g, #aeb8c6)', tinta: 'var(--texto, #0f1b2d)', suave: 'var(--suave, #5a6678)', linea: 'var(--borde, #e3e8ef)', panel: 'var(--panel, #ffffff)' };
  const CLASES = [['EQUIPO', 'Equipos', C.azul], ['ACCESORIO', 'Accesorios', C.naranja], ['REPUESTO', 'Repuestos', C.verde], ['SERVICIO', 'Servicios', C.violeta]];
  const NOMBRE = Object.fromEntries(CLASES.map(([k, t]) => [k, t]));
  const GASTOS = ['bono', 'comision', 'viaje', 'adm', 'gv', 'ban', 'tec'];
  const TABS = [['resumen', 'Resumen', 'ti-layout-dashboard'], ['productos', 'Productos', 'ti-package'], ['meses', 'Por mes', 'ti-calendar-stats'], ['clientes', 'Clientes', 'ti-users'], ['vendedores', 'Vendedores', 'ti-user-star'], ['precios', 'Precios', 'ti-tag'], ['presupuesto', 'Presupuesto', 'ti-report-money'], ['previsto', 'Venta prevista', 'ti-target-arrow'], ['inteligencia', 'Inteligencia', 'ti-bulb']].map(([id, texto, icono]) => ({ id, texto, icono }));
  const SINV = 'Sin vendedor';
  const limpio = (t) => String(t || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
  const claveCli = (x) => (x.cliente_id ? `C${x.cliente_id}` : !['', 'CF'].includes(limpio(x.nit)) ? `N${limpio(x.nit)}` : `X${String(x.cliente || '').trim().toUpperCase()}`);

  // ---------- Gráficas propias: SVG con sus valores al pasar el cursor ----------
  const svg = (w, h, cuerpo, t) => `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(t)}" xmlns="http://www.w3.org/2000/svg" font-family="Inter, Arial, sans-serif">${cuerpo}</svg>`;
  const txt = (x, y, t, o = {}) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${o.s || 11}" ${o.b ? 'font-weight="700"' : ''} text-anchor="${o.a || 'middle'}" style="fill:${o.c || C.suave}">${esc(t)}</text>`;
  function escala(max) { if (!(max > 0)) return [1, 0.5]; const p = 10 ** Math.floor(Math.log10(max)), m = max / p, paso = (m <= 1.5 ? 0.5 : m <= 3 ? 1 : m <= 6 ? 2 : 2.5) * p; return [Math.ceil(max / paso - 1e-9) * paso, paso]; }
  // cats: etiquetas; series: [{ nombre, color, valores }]. Los valores negativos bajan de la línea del cero.
  function columnas(t, cats, series, { w = 620, h = 250, cada = 1, formato = (v) => `Q ${fmt.monto(v)}`, eje = corto, dos = false } = {}) {
    const vs = series.flatMap((s) => s.valores), [tope, paso] = escala(Math.max(0, ...vs)), piso = Math.min(0, ...vs), min = piso < 0 ? -Math.ceil(-piso / paso) * paso : 0;
    const izq = 46, top = 10, bajo = dos ? 34 : 22, alto = h - top - bajo, g = (w - izq - 6) / Math.max(1, cats.length), y = (v) => top + alto - ((v - min) / (tope - min)) * alto;
    const bw = Math.max(2, Math.min(24, (g * 0.78 - 2 * (series.length - 1)) / series.length)); let r = '';
    for (let v = min; v <= tope + 1e-9; v += paso) r += `<line x1="${izq}" x2="${w - 6}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" style="stroke:${C.linea}"/>${txt(izq - 6, y(v) + 4, eje(v), { a: 'end', s: 10.5 })}`;
    const ancho = Math.max(6, Math.floor(g / 6.6)), partes = (c) => { if (!dos || c.length <= ancho) return [c.length > ancho + 2 && dos ? `${c.slice(0, ancho - 1)}…` : c]; const a = ['']; c.split(' ').forEach((p) => { if (`${a.at(-1)} ${p}`.trim().length > ancho && a.at(-1) && a.length < 2) a.push(p); else a[a.length - 1] = `${a.at(-1)} ${p}`.trim(); }); return a.map((q) => (q.length > ancho ? `${q.slice(0, ancho - 1)}…` : q)); };
    cats.forEach((c, i) => {
      const x0 = izq + i * g + (g - bw * series.length - 2 * (series.length - 1)) / 2;
      r += `<g class="av-m"><title>${esc(`${c}\n${series.map((s) => `${s.nombre}: ${formato(s.valores[i] || 0)}`).join('\n')}`)}</title><rect x="${(izq + i * g).toFixed(1)}" y="${top}" width="${g.toFixed(1)}" height="${alto}" fill="transparent"/>${series.map((s, k) => { const v = s.valores[i] || 0, a = y(Math.max(0, v)), b = y(Math.min(0, v)); return v ? `<rect x="${(x0 + k * (bw + 2)).toFixed(1)}" y="${a.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1, b - a).toFixed(1)}" rx="${Math.min(3, bw / 3).toFixed(1)}" style="fill:${s.colores?.[i] || s.color}"/>` : ''; }).join('')}</g>`;
      if (i % cada === 0) partes(c).forEach((q, k) => { r += txt(izq + (i + 0.5) * g, h - bajo + 15 + k * 12, q, { s: 10.5 }); });
    });
    return svg(w, h, `${r}<line x1="${izq}" x2="${w - 6}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" style="stroke:${C.suave}"/>`, t);
  }
  // Anillo con separación entre partes; el centro lleva la cifra.
  function anillo(t, partes, centro, sub) {
    const R = 74, r0 = 52, total = suma(partes, 'v') || 1; let a = -Math.PI / 2, c = '';
    const p = (r, x) => `${(100 + r * Math.cos(x)).toFixed(2)} ${(100 + r * Math.sin(x)).toFixed(2)}`;
    partes.filter((x) => x.v > 0).forEach((x) => { const d = Math.min(0.9995, x.v / total) * 2 * Math.PI, b = a + d, l = d > Math.PI ? 1 : 0; c += `<path d="M${p(R, a)} A${R} ${R} 0 ${l} 1 ${p(R, b)} L${p(r0, b)} A${r0} ${r0} 0 ${l} 0 ${p(r0, a)}Z" style="fill:${x.c};stroke:${C.panel};stroke-width:2"><title>${esc(x.t)}</title></path>`; a = b; });
    return `<svg viewBox="22 22 156 156" role="img" aria-label="${esc(t)}" xmlns="http://www.w3.org/2000/svg" font-family="Inter, Arial, sans-serif">${c}${txt(100, 104, centro, { s: 21, b: 1, c: C.tinta })}${sub ? txt(100, 119, sub, { s: 9.5 }) : ''}</svg>`;
  }
  // Líneas por serie en un solo eje; el nombre va en la leyenda y el valor al pasar el cursor.
  function lineas(t, cats, series, { w = 760, h = 220 } = {}) {
    const [tope, paso] = escala(Math.max(0, ...series.flatMap((s) => s.valores))), izq = 46, top = 10, alto = h - top - 22, g = (w - izq - 14) / Math.max(1, cats.length), x = (i) => izq + (i + 0.5) * g, y = (v) => top + alto - (Math.max(0, v) / tope) * alto; let r = '';
    for (let v = 0; v <= tope + 1e-9; v += paso) r += `<line x1="${izq}" x2="${w - 6}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" style="stroke:${C.linea}"/>${txt(izq - 6, y(v) + 4, corto(v), { a: 'end', s: 10.5 })}`;
    series.forEach((s) => { r += `<path d="M${s.valores.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('L')}" style="fill:none;stroke:${s.color};stroke-width:2;stroke-linejoin:round"/>${s.valores.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="4" style="fill:${s.color};stroke:${C.panel};stroke-width:2"/>`).join('')}`; });
    const cada = Math.ceil(cats.length / 14); cats.forEach((c, i) => { r += `<g class="av-m"><title>${esc(`${c}\n${series.map((s) => `${s.nombre}: Q ${fmt.monto(s.valores[i])}`).join('\n')}`)}</title><rect x="${(izq + i * g).toFixed(1)}" y="${top}" width="${g.toFixed(1)}" height="${alto}" fill="transparent"/></g>${i % cada ? '' : txt(x(i), h - 7, c, { s: 10.5 })}`; });
    return svg(w, h, r, t);
  }
  const leyenda = (xs) => `<span class="av-ley">${xs.map((x) => `<span><i style="background:${x.color}"></i>${esc(x.nombre)}</span>`).join('')}</span>`;

  window.PANTALLAS = window.PANTALLAS || {};
  // sinPantalla { ctx, f }: solo calcula y da las tablas (Reportes gerenciales).
  window.PANTALLAS['analisis-ventas'] = function (cont, _m, sinPantalla) {
    const ctx = sinPantalla ? { ...sinPantalla.ctx, filtros() {}, pDet: {} } : montar(cont, { titulo: 'Análisis de Ventas', icono: 'ti-chart-histogram', clase: 'bk-movimientos bm-solo cx-rep pr-rep gn-pantalla av-pantalla', grupo: 'Ventas Inteligentes' });
    const { sb } = ctx, D = window.DETALLE, hoy = fmt.hoy(), dia = fmt.fechaDia, Qm = (n) => `Q ${fmt.monto(r2(n))}`;
    const f = { desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy, cliente: '', producto: '', clase: '', tab: 'resumen', orden: 'venta', medida: 'cantidad', dias: 30, prod: null, metas: false, sim: { p: 0, c: 0, q: 0 }, ...(sinPantalla?.f || {}) };
    let P = null, tasas = false, todas = [], antesTodas = [], xs = [], ant = [], T = null, E = null, prods = [], clis = [], TT = {}, vez = 0;
    const empresa = () => { const e = ctx.localidad(ctx.sel.loc); return e ? `${e.codigo} · ${e.nombre_comercial}` : ''; };
    const ok = ({ data, error }) => { if (error) throw error; return data; };
    const menosAnio = (d) => { const a = Number(d.slice(0, 4)) - 1, x = d.slice(5) === '02-29' ? '02-28' : d.slice(5); return `${a}-${x}`; };
    // Los porcentajes de gasto usan el año hasta el último mes completo, igual que el cálculo de la ganancia neta.
    function base() { const a = Number(f.hasta.slice(0, 4)), m = Number(f.hasta.slice(5, 7)); return m === 1 ? [`${a - 1}-01-01`, `${a - 1}-12-31`] : [`${a}-01-01`, fecha(num(`${a}-${String(m).padStart(2, '0')}-01`) - 1)]; }

    async function iniciar() { if (await ctx.cargarBase()) await cargarLocalidad(); }
    async function cargarLocalidad() {
      f.cliente = f.producto = f.clase = ''; f.prod = null; todas = [];
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = '<p class="vacio">Elige la empresa.</p>'; return; }
      await consultar();
    }
    async function leerOT(loc) {
      const out = [];
      for (let i = 0; ; i += 1000) { const d = ok(await sb.from('ganancia_ot').select('id, fecha, ot, km_salida, km_regreso, hora_salida, hora_regreso, viaticos, ot_viaje').eq('localidad_id', loc).order('fecha').order('id').range(i, i + 999)); out.push(...d); if (d.length < 1000) return out; }
    }
    async function consultar() {
      const n = ++vez, loc = ctx.sel.loc, b = base(), lin = (a, z) => sb.rpc('ganancia_lineas', { p_localidad: loc, p_desde: a, p_hasta: z }).then(ok);
      T = null; pintarFiltros(); ctx.pDet.innerHTML = '<p class="vacio">Analizando las ventas…</p>';
      try {
        const r = await Promise.all([lin(f.desde, f.hasta), lin(menosAnio(f.desde), menosAnio(f.hasta)), sb.rpc('ganancia_gastos', { p_localidad: loc, p_desde: b[0], p_hasta: b[1] }).then(ok), sb.from('ganancia_parametros').select('datos').eq('localidad_id', loc).maybeSingle().then(ok), leerOT(loc),
          sb.from('ganancia_ot_mes').select('id, anio, mes, gasolina').eq('localidad_id', loc).then(ok), sb.rpc('ganancia_nominas', { p_localidad: loc, p_desde: f.desde, p_hasta: f.hasta }).then(({ data }) => data || { departamentos: [] }), sb.rpc('analisis_ventas_datos', { p_localidad: loc, p_desde: f.desde, p_hasta: f.hasta }).then(ok)]);
        if (n !== vez) return;
        P = M().completar(r[3]?.datos); tasas = !!P.cuentas.ventas; E = r[7];
        // Facturas emitidas que aún no están cargadas en Facturación: la registrada tiene prioridad.
        const hay = new Set(r[0].map((x) => String(x.numero))), porCargar = (P.facturas || []).flatMap((a) => a.lineas.map((l, i) => ({ ...l, id: `P-${a.numero}-${i}`, factura_id: `P-${a.numero}`, numero: a.numero, doc: String(a.numero), fecha: a.fecha, cliente: a.cliente, cliente_codigo: a.cliente_codigo, cliente_id: a.cliente_id, porCargar: true }))).filter((x) => !hay.has(String(x.numero)) && x.fecha >= f.desde && x.fecha <= f.hasta);
        const Q = M().porcentajes(r[2] || [], P, r[6]), ot = M().costosOT(r[4], r[5] || []).filas, prep = (ys) => M().calcular(ys, P, Q, ot).map((x) => ({ ...x, cant: Number(x.cantidad) || 0, gastos: GASTOS.reduce((t, k) => t + (x[k] || 0), 0), cli: claveCli(x), pro: x.producto_id ? `P${x.producto_id}` : x.clase === 'SERVICIO' ? 'SERV' : `D${String(x.descripcion || '').trim().toUpperCase()}`, vend: /NO ASIGNADO/i.test(E.vendedores?.[x.factura_id] || 'NO ASIGNADO') ? SINV : E.vendedores[x.factura_id] }));
        todas = prep(r[0].concat(porCargar)); antesTodas = prep(r[1] || []);
      } catch (e) {
        if (sinPantalla) throw e;
        if (n === vez) ctx.pDet.innerHTML = `<p class="vacio">${esc(/analisis_ventas|ganancia_/.test(e.message || '') && /not find|does not exist/.test(e.message) ? 'Falta instalar el script 703 (Análisis de Ventas) en Supabase.' : window.UI.traducirError(e))}</p>`;
        return;
      }
      filtrar(); if (sinPantalla) return; pintarFiltros(); pintar();
    }
    const nomCli = (x) => `${x.cliente || 'Sin nombre'}${x.cliente_codigo ? ` — ${x.cliente_codigo}` : ''}`;
    const nomPro = (x) => (x.producto_id ? x.producto || x.descripcion : x.clase === 'SERVICIO' ? 'Servicios' : x.descripcion || 'Sin descripción');
    const conCod = (x) => (x.producto_id ? `${nomPro(x)} — ${x.codigo || x.producto_id}` : nomPro(x));
    const enClase = (ys) => (f.clase ? ys.filter((x) => x.clase === f.clase) : ys);
    function filtrar() {
      const n = (t) => String(t ?? '').trim().toUpperCase(), por = (ys, t, g) => { if (!n(t)) return ys; const e = ys.filter((x) => n(g(x)) === n(t)); return e.length ? e : ys.filter((x) => n(g(x)).includes(n(t))); };
      const pasa = (zs) => ((ys) => enClase(por(por(ys, f.cliente, nomCli), f.producto, (x) => `${conCod(x)}`)))(zs.filter((x) => (!f.terceroKey || x.cli === f.terceroKey) && (!f.productoId || String(x.producto_id) === String(f.productoId)) && (!f.vendedor || x.vend === f.vendedor)));
      xs = pasa(todas); ant = pasa(antesTodas); T = M().totales(xs, P); T.gastos = r2(T.bono + T.comision + T.viaje + T.adm + T.gv + T.ban + T.tec); T.cant = suma(xs, 'cant'); T.tasa = T.antes > 0 ? T.isr / T.antes : 0;
      prods = agrupar(xs, 'pro'); clis = agrupar(xs, 'cli'); TT = {};
      const va = new Map(), nc = new Map((E.notas?.productos || []).map((x) => [`P${x.producto_id}`, x])); ant.forEach((x) => { const y = va.get(x.pro) || { neto: 0, cant: 0 }; y.neto += x.neto; y.cant += x.cant; va.set(x.pro, y); });
      prods.forEach((p) => { p.antes1 = va.get(p.k); p.nc = nc.get(p.k); });
      if (!prods.some((p) => p.k === f.prod)) f.prod = null;
    }
    function agrupar(ys, k) {
      const m = new Map();
      ys.forEach((x) => { let g = m.get(x[k]); if (!g) m.set(x[k], g = { k: x[k], x, xs: [], neto: 0, costo: 0, gastos: 0, cant: 0, cantC: 0, bruta: 0, antes: 0, facturas: new Set(), ultima: '' }); g.xs.push(x); g.neto += x.neto; g.costo += x.costo; g.gastos += x.gastos; g.cant += x.cant; if (!x.sinCosto && x.clase !== 'SERVICIO') g.cantC += x.cant; g.bruta += x.bruta; g.antes += x.antes; g.facturas.add(x.factura_id); if (x.fecha > g.ultima) g.ultima = x.fecha; });
      return [...m.values()].map((g) => { g.serv = g.x.clase === 'SERVICIO'; g.neta = g.antes * (1 - T.tasa); g.precio = div(g.neto, g.cant); g.costoU = g.serv ? null : div(g.costo, g.cantC); g.sinCosto = !g.serv && g.xs.some((x) => x.sinCosto); g.cargado = g.costo + g.gastos; g.cargadoU = g.cant ? (g.costoU || 0) + g.gastos / g.cant : null; return g; });
    }

    // ---------- Metas ----------
    // Meta anual por clase o vendedor, repartida por días. Donde no hay meta se compara con la venta del año anterior en las mismas fechas.
    const sinFiltro = () => !f.cliente && !f.producto && !f.terceroKey && !f.productoId && !f.vendedor, metaAnual = (a, tipo, k) => Number(P.metas?.[a]?.[tipo]?.[k]) || 0;
    function meta(tipo, k, a = f.desde, b = f.hasta) {
      let v = 0, hay = false; const campo = tipo === 'clases' ? 'clase' : 'vend';
      if (sinFiltro() && !(tipo === 'vendedores' && f.clase)) for (let y = Number(a.slice(0, 4)); y <= Number(b.slice(0, 4)); y++) { const m = metaAnual(y, tipo, k); if (!m) continue; hay = true; const i = Math.max(num(a), num(`${y}-01-01`)), z = Math.min(num(b), num(`${y}-12-31`)); v += m * (z - i + 1) / (num(`${y}-12-31`) - num(`${y}-01-01`) + 1); }
      return hay ? { v, hay } : { v: suma(ant.filter((x) => x[campo] === k && x.fecha >= menosAnio(a) && x.fecha <= menosAnio(b)), 'neto'), hay: false };
    }
    const clasesV = () => CLASES.filter(([k]) => xs.some((x) => x.clase === k) || meta('clases', k).v);
    function vendedores() { const m = new Map(); [...xs, ...ant].forEach((x) => { if (!m.has(x.vend)) m.set(x.vend, 0); }); xs.forEach((x) => m.set(x.vend, m.get(x.vend) + x.neto)); Object.keys(P.metas?.[f.hasta.slice(0, 4)]?.vendedores || {}).forEach((k) => { if (!m.has(k) && sinFiltro()) m.set(k, 0); }); return [...m].map(([k, neto]) => ({ k, neto, meta: meta('vendedores', k) })).sort((a, b) => (a.k === SINV) - (b.k === SINV) || b.neto - a.neto); }
    // Hasta cuatro vendedores con color propio; los demás se juntan en gris.
    const COLV = [C.azul, C.naranja, C.verde, C.violeta];
    function vendV() { const vs = vendedores().filter((v) => v.neto || v.meta.v), sv = vs.filter((v) => v.k === SINV), cv = vs.filter((v) => v.k !== SINV), a = [...cv.slice(0, 4).map((v, i) => ({ ...v, nombre: v.k, color: COLV[i], ks: [v.k] })), ...sv.map((v) => ({ ...v, nombre: v.k, color: C.gris, ks: [v.k] }))], o = cv.slice(4); return o.length ? [...a, { k: '*', nombre: `Otros (${o.length})`, color: C.suave, ks: o.map((v) => v.k), neto: suma(o, 'neto'), meta: { v: suma(o, (v) => v.meta.v), hay: o.some((v) => v.meta.hay) } }] : a; }
    const deMeta = (hay) => (hay ? 'la meta' : 'el año anterior');
    const admin = () => window.FIN.puedeEditarCatalogos() && (window.FIN.puedeEditarModulo ? window.FIN.puedeEditarModulo('facturacion') : true);
    async function guardarMetas(form) {
      const a = f.hasta.slice(0, 4), loc = ctx.sel.loc, m = { clases: {}, vendedores: {} }; [...form.querySelectorAll('[data-meta]')].forEach((i) => { const v = Number(i.value); if (v > 0) m[i.dataset.meta][i.dataset.k] = v; });
      const datos = ok(await sb.from('ganancia_parametros').select('datos').eq('localidad_id', loc).maybeSingle())?.datos || {}, nuevo = { ...datos, metas: { ...(datos.metas || {}), [a]: m } };
      const { data, error } = await sb.from('ganancia_parametros').upsert({ organizacion_id: ctx.localidad(loc).organizacion_id, localidad_id: loc, datos: nuevo }, { onConflict: 'localidad_id' }).select('id');
      if (error || !data?.length) return window.FIN.aviso(error ? window.UI.traducirError(error) : 'No se guardó: tu usuario no tiene permiso.');
      P.metas = nuevo.metas; f.metas = false; TT = {}; window.FIN.aviso('Metas guardadas'); pintar();
    }

    function pintarFiltros() {
      const op = (v) => [...new Set(v)].sort((a, b) => a.localeCompare(b, 'es')).map((t) => `<option value="${esc(t)}"></option>`).join('');
      ctx.filtros(`<label class="campo"><span>Desde</span><input type="date" name="desde" value="${f.desde}" max="${f.hasta}"></label><label class="campo"><span>Al</span><input type="date" name="hasta" value="${f.hasta}" max="${hoy}"></label>
        <label class="campo cx-prov gn-f"><span>Cliente</span><input name="cliente" list="av-cli" value="${esc(f.cliente)}" placeholder="Todos los clientes" autocomplete="off"></label>
        <label class="campo cx-prov gn-f"><span>Producto o servicio</span><input name="producto" list="av-pro" value="${esc(f.producto)}" placeholder="Todos los productos" autocomplete="off"></label>
        <label class="campo"><span>Clase</span><select name="clase"><option value="">Todas</option>${CLASES.map(([k, t]) => `<option value="${k}" ${f.clase === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <datalist id="av-cli">${op(todas.map(nomCli))}</datalist><datalist id="av-pro">${op(todas.map(conCod))}</datalist>`,
        `<button type="button" class="boton secundario-sm" data-accion="pdf"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button>
         <button type="button" class="boton secundario-sm" data-accion="excel"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>`);
    }

    // ---------- Tablas: la misma definición sirve para la pantalla, el PDF y el Excel ----------
    // col: { t, tipo, v: valor, h: html opcional, g: grupo de color, a: ancho en Excel }
    const cel = (c, v) => (v === '' || v == null ? '—' : typeof v !== 'number' ? esc(String(v)) : c.tipo === 'monto' ? fmt.monto(v) : c.tipo === 'pct' ? pct(v) : cant(v));
    function tablaHtml(d, filas, n0 = 0) {
      const cl = (c) => `${c.tipo === 'texto' ? '' : 'num'}`, grupos = d.grupos ? `<tr class="av-gr">${d.grupos.map(([t, n, g]) => `<th colspan="${n}" class="avg-${g}">${esc(t)}</th>`).join('')}</tr>` : '';
      return `<table class="av-tb ${d.clase || ''}"${d.anchos ? ' style="table-layout:fixed"' : ''}>${d.anchos ? `<colgroup>${d.anchos.map((a) => `<col style="width:${a}px">`).join('')}</colgroup>` : ''}<thead>${grupos}<tr>${d.cols.map((c) => `<th class="${cl(c)} avg-${c.g || 'n'}"${c.q ? ` title="${esc(c.q)}"` : ''}>${c.i ? `<i class="ti ${c.i}" aria-hidden="true"></i>` : ''}${esc(c.t)}</th>`).join('')}</tr></thead>
        <tbody>${filas.map((r, i) => `<tr${d.mide ? (d.det ? ' data-dt="0"' : '') : d.det ? D.attr(d.det(r)) : ''}${d.sel ? ` data-prod="${esc(r.k)}" tabindex="0" class="${d.sel(r) ? 'actual' : ''}"` : ''}>${d.cols.map((c) => { const v = c.v(r, n0 + i); return `<td class="${cl(c)}${typeof v === 'number' && v < 0 && !c.z ? ' gn-neg' : ''}${c.f ? ' fuerte' : ''}"${c.s ? ` style="${c.s(r)}"` : ''}>${c.h ? c.h(r, v) : cel(c, v)}</td>`; }).join('')}</tr>`).join('') || `<tr><td colspan="${d.cols.length}" class="tk-vacio">${esc(d.vacio || 'No hay datos con esos filtros.')}</td></tr>`}</tbody>
        ${d.pie && d.filas.length ? `<tfoot>${d.pie.map((p) => `<tr>${d.cols.map((c, i) => `<td class="${cl(c)}${typeof p[i] === 'number' && p[i] < 0 ? ' gn-neg' : ''}">${p[i] === '' || p[i] == null ? '' : cel(c, p[i])}</td>`).join('')}</tr>`).join('')}</tfoot>` : ''}</table>`;
    }
    const hueco = (id) => `<div class="av-t kc-caja" data-t="${id}"></div>`;
    const movil = () => window.matchMedia('(max-width: 900px)').matches;
    // Cuántos renglones caben sin desplazarse: se mide el alto real de un renglón, los títulos y los totales.
    function pintarTabla(id) {
      const el = ctx.pDet.querySelector(`[data-t="${id}"]`); if (!el) return; const d = TT[id] || (TT[id] = { pag: 0, ...DEF[id]() }), N = d.filas.length;
      el.innerHTML = '<div class="av-tw"></div><div class="av-pag"><span>·</span></div>';
      const w = el.querySelector('.av-tw'), alto = w.clientHeight, med = `${w.clientWidth}x${alto}`, z = w.getBoundingClientRect().width / (w.offsetWidth || 1) || 1, al = (e) => e.getBoundingClientRect().height / z;
      if (d.med !== med) {
        const ini = d.cortes?.[d.pag] || 0; d.med = med; d.cortes = [0]; d.anchos = null;
        if (movil()) for (let i = 12; i < N; i += 12) d.cortes.push(i);
        else if (N) { w.innerHTML = tablaHtml({ ...d, mide: true }, d.filas); d.anchos = [...w.querySelectorAll('thead tr:last-child th')].map((h) => h.getBoundingClientRect().width / z); const hs = [...w.querySelectorAll('tbody tr')].map(al), libre = alto - suma([...w.querySelectorAll('thead, tfoot')], al) - 3; let t = 0; hs.forEach((h, i) => { if (t + h > libre && i > d.cortes.at(-1)) { d.cortes.push(i); t = 0; } t += h; }); }
        d.pag = Math.max(0, d.cortes.filter((c) => c <= ini).length - 1);
      }
      const ps = d.cortes.length; d.pag = Math.min(d.pag, ps - 1); const i0 = d.cortes[d.pag], i1 = d.cortes[d.pag + 1] ?? N;
      w.innerHTML = tablaHtml(d, d.filas.slice(i0, i1), i0);
      const b = (a, i, t, dis) => `<button type="button" class="boton secundario-sm" data-av-ir="${id}" data-a="${a}" ${dis ? 'disabled' : ''} aria-label="${t}"><i class="ti ${i}" aria-hidden="true"></i></button>`;
      el.querySelector('.av-pag').innerHTML = `<span>${N ? `${i0 + 1} a ${i1} de ${N.toLocaleString('es-GT')}` : ''}${d.nota ? `${N ? ' · ' : ''}${esc(d.nota)}` : ''}</span>${ps > 1 ? `<span class="gn-pag-b">${b(0, 'ti-chevrons-left', 'Primera página', !d.pag)}${b(d.pag - 1, 'ti-chevron-left', 'Página anterior', !d.pag)}<em>${d.pag + 1} / ${ps}</em>${b(d.pag + 1, 'ti-chevron-right', 'Página siguiente', d.pag === ps - 1)}${b(ps - 1, 'ti-chevrons-right', 'Última página', d.pag === ps - 1)}</span>` : ''}`;
    }
    const barra = (p) => (p == null ? '—' : `<span class="gn-margen"><em>${pct(p)}</em><i class="${p < 0 ? 'gn-rojo' : ''}" style="--p:${Math.min(100, Math.abs(p)).toFixed(0)}%"></i></span>`);
    const nombre = (t, sub) => `<span class="av-nom"><b title="${esc(t)}">${esc(t)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>`;
    const fel = (x) => (Number(x.numero) > 0 ? `FEL-${x.numero}` : x.doc);
    const lineasDe = (titulo, ys) => () => ({ titulo, sub: `${empresa()} · ${dia(f.desde)} al ${dia(f.hasta)}`, columnas: [D.col('Fecha'), D.col('Factura'), D.col('Cliente'), D.col('Producto'), D.col('Cantidad', 'numero'), D.col('Venta sin IVA', 'monto'), D.col('Costo', 'monto'), D.col('Gastos', 'monto'), D.col('Utilidad antes de ISR', 'monto')], total: true,
      filas: [...ys].sort((a, b) => (a.fecha < b.fecha ? 1 : -1)).map((x) => ({ valores: [dia(x.fecha), fel(x), x.cliente || '', x.descripcion || nomPro(x), x.cant, r2(x.neto), r2(x.costo), r2(x.gastos), r2(x.antes)], det: x.porCargar ? null : D.doc.venta(x.factura_id) })) });
    const meses = () => { const r = []; let [a, m] = [Number(f.desde.slice(0, 4)), Number(f.desde.slice(5, 7))]; for (;;) { const k = `${a}-${String(m).padStart(2, '0')}`; if (k > f.hasta.slice(0, 7)) return r; r.push(k); if (++m > 12) { m = 1; a++; } } };

    const ORDENES = { venta: ['Mayor venta', (a, b) => b.neto - a.neto], neta: ['Mayor ganancia neta', (a, b) => b.neta - a.neta], perdida: ['Menor ganancia neta', (a, b) => a.neta - b.neta], cantidad: ['Mayor cantidad', (a, b) => b.cant - a.cant], costo: ['Mayor costo', (a, b) => b.costo - a.costo], nombre: ['Nombre', (a, b) => nomPro(a.x).localeCompare(nomPro(b.x), 'es')] };
    const DEF = {
      productos() {
        const cols = [{ t: 'Producto', tipo: 'texto', a: 52, v: (p) => conCod(p.x), h: (p) => nombre(nomPro(p.x), p.serv && !p.x.producto_id ? '' : [p.x.codigo, NOMBRE[p.x.clase]].filter(Boolean).join(' · ')) },
          { t: 'Costo', tipo: 'monto', a: 15, g: 'c', f: 1, q: 'Costo de lo vendido en el período, sin IVA', v: (p) => r2(p.costo), h: (p, v) => (p.serv ? '<span class="tk-tenue">0.00</span>' : `${fmt.monto(v)}${p.sinCosto ? '<i class="ti ti-alert-triangle av-al" title="Hay ventas sin costo registrado" aria-label="Hay ventas sin costo registrado"></i>' : ''}`) },
          { t: 'Costo con gastos adm. y operativos', tipo: 'monto', a: 20, g: 'c', f: 1, q: 'Costo más bonificación, comisión, viajes, administración, ventas, banco y área técnica', v: (p) => r2(p.cargado) },
          { t: 'Cantidad vendida', tipo: 'num', a: 12, g: 'v', f: 1, v: (p) => r2(p.cant) }, { t: 'Costo promedio', tipo: 'monto', a: 14, g: 'v', q: 'Costo de lo vendido ÷ cantidad vendida con costo', v: (p) => (p.costoU ? r2(p.costoU) : null) },
          { t: 'Costo prom. con gastos', tipo: 'monto', a: 16, g: 'v', q: 'Costo promedio más los gastos administrativos y operativos por unidad', v: (p) => (p.cargadoU == null ? null : r2(p.cargadoU)) }, { t: 'Precio promedio', tipo: 'monto', a: 14, g: 'v', q: 'Venta sin IVA ÷ cantidad', v: (p) => (p.precio == null ? null : r2(p.precio)) },
          { t: 'Recargo', tipo: 'pct', a: 11, g: 'v', q: 'Cuánto se carga sobre el costo promedio: (precio – costo) ÷ costo', v: (p) => (p.costoU ? (p.precio / p.costoU - 1) * 100 : null) },
          { t: 'Venta sin IVA', tipo: 'monto', a: 15, g: 'r', f: 1, v: (p) => r2(p.neto) }, { t: '% de la venta', tipo: 'pct', a: 11, g: 'r', v: (p) => div(p.neto * 100, T.neto) },
          { t: 'Notas de crédito', tipo: 'monto', a: 14, g: 'r', q: 'Notas de crédito y abono del período con ese producto, con IVA. No se restan de la venta.', v: (p) => (p.nc ? Number(p.nc.total) : 0) },
          { t: 'Ganancia por unidad', tipo: 'monto', a: 14, g: 'u', q: 'Ganancia neta ÷ cantidad', v: (p) => (p.cant ? r2(p.neta / p.cant) : null) }, { t: 'Ganancia neta', tipo: 'monto', a: 15, g: 'u', f: 1, v: (p) => r2(p.neta) }, { t: 'Margen neto', tipo: 'pct', a: 11, g: 'u', v: (p) => div(p.neta * 100, p.neto), h: (p, v) => barra(v) }];
        const cc = suma(prods, 'cantC');
        return { hoja: 'Productos', titulo: 'Análisis de productos vendidos', clase: 'av-prod', filas: [...prods].sort(ORDENES[f.orden][1]), cols, det: (p) => lineasDe(nomPro(p.x), p.xs),
          grupos: [['', 1, 'n'], ['Costo', 2, 'c'], ['Cantidad y valores por unidad', 5, 'v'], ['Venta', 3, 'r'], ['Resultado', 3, 'u']],
          pie: [[`Total (${prods.length})`, T.costo, r2(T.costo + T.gastos), r2(T.cant), cc ? r2(T.costo / cc) : null, T.cant ? r2((cc ? T.costo / cc : 0) + T.gastos / T.cant) : null, T.cant ? r2(T.neto / T.cant) : null, T.costo ? (suma(prods.filter((p) => !p.serv && !p.sinCosto), 'neto') / (suma(prods.filter((p) => !p.serv && !p.sinCosto), 'costo') || 1) - 1) * 100 : null, T.neto, 100, r2(suma(prods, (p) => p.nc?.total)), T.cant ? r2(T.neta / T.cant) : null, T.neta, div(T.neta * 100, T.neto)]],
          nota: prods.some((p) => p.sinCosto) ? `${xs.filter((x) => x.sinCosto).length} línea(s) sin costo registrado: su ganancia sale más alta de lo real.` : '' };
      },
      meses() {
        const ms = meses().slice(-12), anio = new Set(ms.map((m) => m.slice(0, 4))).size > 1, k = f.medida === 'cantidad' ? 'cant' : f.medida === 'venta' ? 'neto' : 'bruta', tipo = f.medida === 'cantidad' ? 'num' : 'monto';
        const filas = prods.map((p) => { const m = {}; p.xs.forEach((x) => { const y = x.fecha.slice(0, 7); m[y] = (m[y] || 0) + x[k]; }); return { ...p, m, tot: suma(ms, (y) => m[y]) }; }).filter((p) => p.tot || ms.some((y) => p.m[y])).sort((a, b) => b.tot - a.tot);
        const calor = (p, y) => { const mx = Math.max(...ms.map((z) => p.m[z] || 0)), v = p.m[y] || 0; return v > 0 && mx > 0 ? `background:color-mix(in srgb, var(--acento) ${Math.round(6 + 24 * v / mx)}%, transparent)` : ''; };
        return { hoja: 'Por mes', titulo: `${{ cantidad: 'Cantidad vendida', venta: 'Venta sin IVA', ganancia: 'Ganancia bruta' }[f.medida]} por producto y mes`, filas, clase: 'av-mes', det: (p) => lineasDe(nomPro(p.x), p.xs),
          cols: [{ t: 'Producto', tipo: 'texto', a: 48, v: (p) => conCod(p.x), h: (p) => nombre(nomPro(p.x), p.x.codigo || NOMBRE[p.x.clase]) }, ...ms.map((y) => ({ t: nomMes(y, anio), tipo, a: 13, g: 'v', v: (p) => (p.m[y] ? r2(p.m[y]) : null), h: (p, v) => (v == null ? '<span class="tk-tenue">·</span>' : tipo === 'num' ? cant(v) : fmt.monto(v)), s: (p) => calor(p, y) })), { t: 'Total', tipo, a: 15, g: 'u', f: 1, v: (p) => r2(p.tot) }, { t: 'Promedio al mes', tipo, a: 15, g: 'u', v: (p) => r2(p.tot / ms.length) }],
          pie: [['Total', ...ms.map((y) => r2(suma(filas, (p) => p.m[y]))), r2(suma(filas, 'tot')), r2(suma(filas, 'tot') / ms.length)]], nota: meses().length > 12 ? 'Se muestran los últimos 12 meses del período.' : 'Entre más intenso el color, mejor fue ese mes para el producto.' };
      },
      climes() {
        const anio = new Set(meses().map((m) => m.slice(0, 4))).size > 1, pri = new Map(E.clientes.map((c) => [c.clave, c.primera]));
        const filas = meses().map((m) => { const ys = xs.filter((x) => x.fecha.startsWith(m)), cs = new Set(ys.map((x) => x.cli)), n = cs.size; return { m, ys, n, nuevos: [...cs].filter((c) => pri.get(c)?.startsWith(m)).length, venta: n ? suma(ys, 'neto') / n : 0, cant: n ? suma(ys, 'cant') / n : 0, ped: n ? new Set(ys.map((x) => x.factura_id)).size / n : 0, tot: suma(ys, 'neto') }; });
        const con = filas.filter((r) => r.n), c = (t, tipo, g, i, v, a = 14) => ({ t, tipo, g, i, v, a }), n = clis.length || 1;
        return { hoja: 'Clientes por mes', titulo: 'Análisis mensual de ventas por clientes', filas, det: (r) => lineasDe(`Ventas de ${nomMes(r.m, 1)}`, r.ys), clase: 'av-cebra',
          cols: [c('Mes', 'texto', 'c', 'ti-calendar', (r) => nomMes(r.m, anio)), c('Clientes', 'num', 'r', 'ti-users', (r) => r.n), c('Nuevos', 'num', 'c', 'ti-user-plus', (r) => r.nuevos), c('Venta por cliente', 'monto', 'r', 'ti-cash', (r) => r2(r.venta), 17), c('Cantidad por cliente', 'num', 'c', 'ti-packages', (r) => r2(r.cant), 17), c('Facturas por cliente', 'num', 'r', 'ti-receipt', (r) => r2(r.ped), 17), c('Venta sin IVA', 'monto', 'c', 'ti-coins', (r) => r2(r.tot), 16)],
          pie: [['Período', clis.length, suma(filas, 'nuevos'), r2(T.neto / n), r2(T.cant / n), r2(new Set(xs.map((x) => x.factura_id)).size / n), T.neto], ['Promedio al mes', ...['n', 'nuevos', 'venta', 'cant', 'ped', 'tot'].map((k) => r2(prom(con.map((r) => r[k]))))]] };
      },
      clientes() {
        const filas = [...clis].sort((a, b) => b.neto - a.neto);
        return { hoja: 'Clientes', titulo: 'Clientes que más compran', filas, det: (p) => lineasDe(p.x.cliente || 'Sin nombre', p.xs), cols: [{ t: 'Cliente', tipo: 'texto', a: 46, v: (p) => nomCli(p.x), h: (p) => nombre(p.x.cliente || 'Sin nombre', `Última compra ${dia(p.ultima)}`) }, { t: 'Facturas', tipo: 'num', a: 11, g: 'c', v: (p) => p.facturas.size }, { t: 'Venta sin IVA', tipo: 'monto', a: 16, g: 'v', f: 1, v: (p) => r2(p.neto) }, { t: '% de la venta', tipo: 'pct', a: 12, g: 'v', v: (p) => div(p.neto * 100, T.neto) }, { t: 'Ganancia neta', tipo: 'monto', a: 16, g: 'u', f: 1, v: (p) => r2(p.neta) }, { t: 'Margen neto', tipo: 'pct', a: 12, g: 'u', v: (p) => div(p.neta * 100, p.neto), h: (p, v) => barra(v) }],
          pie: [[`Total (${filas.length})`, new Set(xs.map((x) => x.factura_id)).size, T.neto, 100, T.neta, div(T.neta * 100, T.neto)]] };
      },
      precios() {
        const filas = productosPrecio();
        return { hoja: 'Precios', titulo: 'Precio de cada producto por cliente', filas, sel: (p) => p.k === f.prod, vacio: 'Ningún producto se vendió a dos clientes o más.', cols: [{ t: 'Producto', tipo: 'texto', a: 50, v: (p) => conCod(p.x), h: (p) => nombre(nomPro(p.x), p.x.codigo) }, { t: 'Clientes', tipo: 'num', a: 10, g: 'c', v: (p) => p.pc.length }, { t: 'Precio menor', tipo: 'monto', a: 14, g: 'c', v: (p) => r2(p.min) }, { t: 'Precio promedio', tipo: 'monto', a: 14, g: 'v', f: 1, v: (p) => r2(p.precio) }, { t: 'Precio mayor', tipo: 'monto', a: 14, g: 'c', v: (p) => r2(p.max) }, { t: 'Diferencia', tipo: 'pct', a: 12, g: 'r', q: 'Entre el precio menor y el mayor', v: (p) => (p.min ? (p.max / p.min - 1) * 100 : null) }, { t: 'Precio año anterior', tipo: 'monto', a: 15, g: 'v', v: (p) => (p.antes1?.cant ? r2(p.antes1.neto / p.antes1.cant) : null) }, { t: 'Cambio', tipo: 'pct', a: 11, g: 'r', v: (p) => (p.antes1?.cant && p.antes1.neto ? (p.precio / (p.antes1.neto / p.antes1.cant) - 1) * 100 : null), h: (p, v) => signo(v) }] };
      },
      uno() {
        const p = elegido(); if (!p) return { hoja: '', filas: [], cols: [{ t: 'Cliente', tipo: 'texto', v: () => '' }] };
        return { hoja: '', filas: [...p.pc].sort((a, b) => b.precio - a.precio), det: (c) => lineasDe(`${nomPro(p.x)} · ${c.x.cliente || ''}`, c.xs), cols: [{ t: 'Cliente', tipo: 'texto', g: 'c', v: (c) => c.x.cliente || 'Sin nombre', h: (c) => nombre(c.x.cliente || 'Sin nombre', `${cant(c.cant)} ${c.cant === 1 ? 'unidad' : 'unidades'} · ${dia(c.ultima)}`) }, { t: 'Precio', tipo: 'monto', g: 'c', f: 1, v: (c) => r2(c.precio) }, { t: 'Contra el promedio', tipo: 'pct', g: 'c', v: (c) => c.dif, h: (c, v) => signo(v) }] };
      },
      vendedores() {
        const vs = vendV(), ms = meses(), anio = new Set(ms.map((m) => m.slice(0, 4))).size > 1, filas = ms.map((m) => ({ m, ys: xs.filter((x) => x.fecha.startsWith(m)) })), tm = suma(vs, (v) => v.meta.v);
        return { hoja: 'Vendedores', titulo: 'Venta sin IVA por vendedor y mes', filas, clase: 'av-cebra', det: (r) => lineasDe(`Ventas de ${nomMes(r.m, 1)}`, r.ys), nota: vs.some((v) => v.meta.hay) ? '' : 'Sin metas definidas: se compara con la venta del año anterior en las mismas fechas.',
          cols: [{ t: 'Mes', tipo: 'texto', a: 26, g: 'c', v: (r) => nomMes(r.m, anio) }, ...vs.map((v) => ({ t: v.nombre, tipo: 'monto', a: 20, g: 'c', v: (r) => r2(suma(r.ys.filter((x) => v.ks.includes(x.vend)), 'neto')) })), { t: 'Total', tipo: 'monto', a: 17, g: 'v', f: 1, v: (r) => r2(suma(r.ys, 'neto')) }],
          pie: [['Total', ...vs.map((v) => r2(v.neto)), T.neto], [vs.some((v) => v.meta.hay) ? 'Meta del período' : 'Año anterior', ...vs.map((v) => r2(v.meta.v)), r2(tm)], ['Cumplimiento', ...vs.map((v) => pct(div(v.neto * 100, v.meta.v))), pct(div(T.neto * 100, tm))]] };
      },
      variacion() {
        // Costo y gastos presupuestados: la meta de venta por el porcentaje que cada uno fue de la venta del año anterior.
        const mv = suma(clasesV(), ([k]) => meta('clases', k).v), nA = suma(ant, 'neto'), rz = (k) => (nA ? suma(ant, k) / nA : null), b = (k) => (rz(k) == null ? null : mv * rz(k)), aA = b('antes'), isr = P.no_aplica?.rubros?.includes('isr') ? 0 : (Number(P.isr) || 0) / 100;
        const filas = [['Venta sin IVA', T.neto, mv, 1], ['Costo de lo vendido', T.costo, b('costo'), -1], ['Comisiones, bonificación y viajes', T.bono + T.comision + T.viaje, b((x) => x.bono + x.comision + x.viaje), -1], ['Ganancia bruta', T.bruta, b('bruta'), 1, 1], ['Gastos administrativos y operativos', T.adm + T.gv + T.ban + T.tec, b((x) => x.adm + x.gv + x.ban + x.tec), -1], ['ISR', T.isr, aA == null ? null : Math.max(0, aA) * isr, -1], ['Ganancia neta', T.neta, aA == null ? null : aA - Math.max(0, aA) * isr, 1, 1]].map(([t, r, p, s, f1]) => ({ t, r, p, s, f1 }));
        return { hoja: 'Presupuesto', titulo: 'Variación entre lo real y lo presupuestado', filas, nota: 'Costo y gastos presupuestados con los porcentajes del año anterior.', cols: [{ t: 'Descripción', tipo: 'texto', a: 40, v: (r) => r.t, h: (r) => (r.f1 ? `<b>${esc(r.t)}</b>` : esc(r.t)) }, { t: 'Real', tipo: 'monto', a: 17, g: 'c', f: 1, v: (r) => r2(r.r) }, { t: 'Presupuesto', tipo: 'monto', a: 17, g: 'o', v: (r) => (r.p == null ? null : r2(r.p)) }, { t: 'Diferencia', tipo: 'monto', a: 17, g: 'v', v: (r) => (r.p == null ? null : r2(r.r - r.p)), h: (r, v) => (v == null ? '—' : `<span class="${v * r.s < 0 ? 'gn-neg' : 'av-bien'}">${v > 0 ? '+' : ''}${fmt.monto(v)}</span>`) }, { t: '%', tipo: 'pct', a: 11, g: 'v', z: 1, v: (r) => (r.p ? (r.r / r.p - 1) * 100 : null), h: (r, v) => signo(v) }] };
      },
      trimestres() {
        const qs = trims(), filas = clasesV().map(([k, t]) => { const m = meta('clases', k), q = qs.map((z) => suma(xs.filter((x) => x.clase === k && x.fecha >= z.a && x.fecha <= z.b), 'neto')); return { k, t, q, r: suma(q, (x) => x), m: m.v, hay: m.hay }; }), pq = qs.map((z) => suma(clasesV(), ([k]) => meta('clases', k, z.a, z.b).v)), tr = suma(filas, 'r'), tm = suma(filas, 'm');
        return { hoja: 'Por trimestre', titulo: 'Presupuesto de ventas por trimestre', filas, det: (r) => lineasDe(r.t, xs.filter((x) => x.clase === r.k)), nota: filas.some((r) => r.hay) ? (filas.every((r) => r.hay) ? '' : 'Las clases sin meta usan la venta del año anterior.') : 'Sin metas definidas: el presupuesto es la venta del año anterior en las mismas fechas.',
          cols: [{ t: 'Ventas', tipo: 'texto', a: 24, v: (r) => r.t }, ...qs.map((z, i) => ({ t: z.t, tipo: 'monto', a: 16, g: 'c', v: (r) => r2(r.q[i]) })), { t: 'Venta real', tipo: 'monto', a: 17, g: 'v', f: 1, v: (r) => r2(r.r) }, { t: 'Presupuesto', tipo: 'monto', a: 17, g: 'o', v: (r) => r2(r.m) }, { t: 'Diferencia', tipo: 'monto', a: 17, g: 'v', v: (r) => r2(r.r - r.m) }, { t: 'Cumplimiento', tipo: 'pct', a: 13, g: 'v', v: (r) => div(r.r * 100, r.m), h: (r, v) => barra(v) }],
          pie: [['Total', ...qs.map((z, i) => r2(suma(filas, (r) => r.q[i]))), r2(tr), r2(tm), r2(tr - tm), div(tr * 100, tm)], ['Presupuesto', ...pq.map(r2), null, r2(tm), null, null]] };
      },
      abc() {
        const g = { A: [], B: [], C: [] }, tot = suma(prods.filter((p) => p.neto > 0), 'neto'); let ac = 0; [...prods].filter((p) => p.neto > 0).sort((a, b) => b.neto - a.neto).forEach((p) => { g[ac < tot * 0.8 ? 'A' : ac < tot * 0.95 ? 'B' : 'C'].push(p); ac += p.neto; });
        const filas = Object.entries(g).map(([k, ps]) => ({ k, ps, neto: suma(ps, 'neto'), neta: suma(ps, 'neta') }));
        return { hoja: 'ABC', titulo: 'Clasificación ABC de productos y servicios', filas, nota: 'A: hasta el 80 % de la venta; B: del 80 al 95 %; C: el resto.', det: (r) => () => ({ titulo: `Clase ${r.k}`, sub: 'Productos y servicios de mayor a menor venta', columnas: [D.col('Producto'), D.col('Cantidad', 'numero'), D.col('Venta sin IVA', 'monto'), D.col('Ganancia neta', 'monto')], total: true, filas: r.ps.map((p) => ({ valores: [conCod(p.x), r2(p.cant), r2(p.neto), r2(p.neta)], det: lineasDe(nomPro(p.x), p.xs) })) }),
          cols: [{ t: 'Clase', tipo: 'texto', a: 10, v: (r) => r.k, h: (r) => `<span class="gn-chip" style="--f:var(--${{ A: 'verde', B: 'azul', C: 'ambar' }[r.k]}-f);--t:var(--${{ A: 'verde', B: 'azul', C: 'ambar' }[r.k]}-t)">${r.k}</span>` }, { t: 'Productos', tipo: 'num', a: 12, g: 'c', v: (r) => r.ps.length }, { t: 'Venta sin IVA', tipo: 'monto', a: 17, g: 'c', f: 1, v: (r) => r2(r.neto) }, { t: '% de la venta', tipo: 'pct', a: 13, g: 'c', v: (r) => div(r.neto * 100, tot) }, { t: 'Ganancia neta', tipo: 'monto', a: 17, g: 'u', v: (r) => r2(r.neta) }] };
      },
      segmentos() {
        const hoyN = num(f.hasta), nx = new Map(clis.map((c) => [c.k, c])), S = [['Nuevos', 'azul', 'Su primera compra fue en este período', (c, d) => c.primera >= f.desde && d <= 180], ['Frecuentes', 'verde', 'Tres compras o más y la última hace 90 días o menos', (c, d) => c.compras.length > 2 && d <= 90], ['Ocasionales', 'cian', 'Compraron hace 180 días o menos', (c, d) => d <= 180], ['En riesgo', 'ambar', 'Llevan de 181 a 365 días sin comprar', (c, d) => d <= 365], ['Inactivos', 'coral', 'Más de un año sin comprar', () => true]].map(([t, c, q, fn]) => ({ t, c, q, fn, cs: [] }));
        const qf = f.cliente || f.producto || f.clase; E.clientes.filter((c) => !qf || nx.has(c.clave)).forEach((c) => { const d = hoyN - num(c.compras.at(-1)[0]); S.find((z) => z.fn(c, d)).cs.push(c); });
        const v = (c) => nx.get(c.clave)?.neto || 0;
        return { hoja: 'Segmentos', titulo: 'Segmentos de clientes', filas: S, nota: 'Clientes con compras en los últimos dos años.', det: (r) => () => ({ titulo: r.t, sub: r.q, columnas: [D.col('Cliente'), D.col('Vendedor'), D.col('Última compra'), D.col('Días con compra', 'numero'), D.col('Venta del período', 'monto')], total: true, filas: [...r.cs].sort((a, b) => v(b) - v(a) || (a.compras.at(-1)[0] < b.compras.at(-1)[0] ? 1 : -1)).map((c) => ({ valores: [c.nombre || 'Sin nombre', c.vendedor || '', dia(c.compras.at(-1)[0]), c.compras.length, r2(v(c))], det: nx.has(c.clave) ? lineasDe(c.nombre, nx.get(c.clave).xs) : null })) }),
          cols: [{ t: 'Segmento', tipo: 'texto', a: 20, v: (r) => r.t, h: (r) => `<span class="gn-chip" style="--f:var(--${r.c}-f);--t:var(--${r.c}-t)" title="${esc(r.q)}">${r.t}</span>` }, { t: 'Clientes', tipo: 'num', a: 12, g: 'c', v: (r) => r.cs.length }, { t: 'Venta del período', tipo: 'monto', a: 18, g: 'c', f: 1, v: (r) => r2(suma(r.cs, v)) }, { t: '% de la venta', tipo: 'pct', a: 13, g: 'c', v: (r) => div(suma(r.cs, v) * 100, T.neto) }] };
      },
      indicadores() {
        const nf = new Set(xs.map((x) => x.factura_id)).size, dv = new Set(xs.map((x) => x.fecha)).size, vA = suma(ant, 'neto'), nfA = new Set(ant.map((x) => x.factura_id)).size, dA = new Set(ant.map((x) => x.fecha)).size, bA = suma(ant, 'bruta'), cA = agrupar(ant, 'cli'), e = equilibrio(), t5 = (cs, v) => div(suma([...cs].sort((a, b) => b.neto - a.neto).slice(0, 5), 'neto') * 100, v), rec = (cs) => (cs.length ? cs.filter((c) => c.facturas.size > 1).length * 100 / cs.length : null), cg = T.costo + T.gastos, aA = suma(ant, 'antes'), nA = aA * (1 - T.tasa), cgA = vA - aA;
        const filas = [['Factura promedio', 'monto', div(T.neto, nf), div(vA, nfA), 'Venta sin IVA ÷ facturas'], ['Venta por día con ventas', 'monto', div(T.neto, dv), div(vA, dA), 'Venta sin IVA ÷ días en que se facturó'], ['Margen bruto', 'pct', div(T.bruta * 100, T.neto), div(bA * 100, vA), 'Ganancia bruta ÷ venta'], ['Margen neto', 'pct', div(T.neta * 100, T.neto), div(nA * 100, vA), 'Ganancia neta ÷ venta. El año anterior usa los porcentajes de gasto de hoy'], ['Retorno sobre lo gastado', 'pct', div(T.neta * 100, cg), div(nA * 100, cgA), 'Ganancia neta ÷ (costo + gastos)'], ['Clientes que repiten', 'pct', rec(clis), rec(cA), 'Clientes con dos facturas o más'], ['Venta de los 5 clientes mayores', 'pct', t5(clis, T.neto), t5(cA, vA), 'Entre más alto, más se depende de pocos clientes'], ['Margen de seguridad', 'pct', e.seg, null, 'Cuánto puede bajar la venta antes de perder']].map(([t, tipo, v, a, q]) => ({ t, tipo, v, a, q }));
        const val = (r, v) => (v == null || !Number.isFinite(v) ? '—' : r.tipo === 'monto' ? `Q ${fmt.monto(v)}` : pct(v));
        return { hoja: 'Indicadores', titulo: 'Indicadores financieros de las ventas', filas, cols: [{ t: 'Indicador', tipo: 'texto', a: 34, v: (r) => r.t, h: (r) => `<span title="${esc(r.q)}">${esc(r.t)}</span>` }, { t: 'Período', tipo: 'texto', a: 18, g: 'c', f: 1, v: (r) => val(r, r.v) }, { t: 'Año anterior', tipo: 'texto', a: 18, g: 'c', v: (r) => val(r, r.a) }, { t: 'Cambio', tipo: 'texto', a: 14, g: 'v', v: (r) => (r.v == null || !r.a ? '—' : r.tipo === 'monto' ? signo((r.v / r.a - 1) * 100) : `${r.v > r.a ? '+' : ''}${(r.v - r.a).toLocaleString('es-GT', { maximumFractionDigits: 1 })} pts`) }] };
      },
      previsto() {
        const filas = prevision(), i = (t, tipo, g, ic, v, o = {}) => ({ t, tipo, g, i: ic, v, a: 16, ...o });
        return { hoja: 'Venta prevista', titulo: `Venta prevista de los próximos ${f.dias} días`, filas, clase: 'av-prev', nota: 'Solo clientes con tres compras o más: es un mínimo esperado, no toda la venta.', vacio: 'Ningún cliente tiene tres fechas de compra o más en los últimos dos años.', det: (r) => () => ({ titulo: r.c.nombre, sub: 'Compras de los últimos dos años, sin IVA', columnas: [D.col('Fecha'), D.col('Días desde la anterior', 'numero'), D.col('Compra sin IVA', 'monto')], total: true, filas: r.cs.map(([d, m], j) => ({ valores: [dia(d), j ? num(d) - num(r.cs[j - 1][0]) : '', Number(m)] })).reverse() }),
          cols: [i('Cliente', 'texto', 'c', 'ti-building-store', (r) => r.c.nombre || 'Sin nombre', { a: 44, h: (r) => nombre(r.c.nombre || 'Sin nombre', '') }), i('Contacto', 'texto', 'c', 'ti-address-book', (r) => [r.c.contacto, r.c.telefono].filter(Boolean).join(' · ') || '—', { a: 28 }), i('Vendedor', 'texto', 'n1', 'ti-user', (r) => r.c.vendedor || '—', { a: 24 }), i('Última compra', 'texto', 'n1', 'ti-calendar-check', (r) => dia(r.ultima)), i('Compra cada', 'texto', 'n1', 'ti-repeat', (r) => `${Math.round(r.cada)} ${Math.round(r.cada) === 1 ? 'día' : 'días'}`, { a: 13 }), i('Fecha esperada', 'texto', 'n1', 'ti-calendar-event', (r) => dia(r.espera)),
            i('Fase', 'texto', 'v', 'ti-progress-check', (r) => r.fase[0], { h: (r) => `<span class="gn-chip" style="--f:var(--${r.fase[1]}-f);--t:var(--${r.fase[1]}-t)">${r.fase[0]}</span>`, a: 14 }), i('Monto previsto', 'monto', 'v', 'ti-chart-bar', (r) => r2(r.monto), { f: 1 }), i('Probabilidad', 'pct', 'o', 'ti-percentage', (r) => r.p * 100, { a: 13, h: (r, v) => barra(v) }), i('Monto ponderado', 'monto', 'o', 'ti-scale', (r) => r2(r.pond), { f: 1 })],
          pie: [['Total', '', '', '', '', '', '', r2(suma(filas, 'monto')), null, r2(suma(filas, 'pond'))]] };
      }
    };
    function productosPrecio() { return prods.filter((p) => p.x.producto_id && p.cant > 0).map((p) => { p.pc = p.pc || agrupar(p.xs, 'cli').filter((c) => c.cant > 0 && c.neto > 0).map((c) => ({ ...c, dif: (c.precio / p.precio - 1) * 100 })); p.min = Math.min(...p.pc.map((c) => c.precio)); p.max = Math.max(...p.pc.map((c) => c.precio)); return p; }).filter((p) => p.pc.length > 1).sort((a, b) => b.neto - a.neto); }
    const elegido = () => { const ps = productosPrecio(); return ps.find((p) => p.k === f.prod) || ps[0]; };
    const trims = () => { const r = []; meses().forEach((m) => { const a = Number(m.slice(0, 4)), q = Math.ceil(Number(m.slice(5)) / 3), t = `T${q} ${a}`; if (r.at(-1)?.t === t) return; const i = `${a}-${String(q * 3 - 2).padStart(2, '0')}-01`, z = fecha(num(q === 4 ? `${a + 1}-01-01` : `${a}-${String(q * 3 + 1).padStart(2, '0')}-01`) - 1); r.push({ t, a: i > f.desde ? i : f.desde, b: z < f.hasta ? z : f.hasta }); }); return r.slice(-4); };
    // Punto de equilibrio: venta con la que la ganancia bruta apenas cubre los gastos de la empresa del período.
    function equilibrio() { const fijos = T.adm + T.gv + T.ban + T.tec, mc = T.neto > 0 ? T.bruta / T.neto : 0, pe = mc > 0 ? fijos / mc : null; return { fijos, mc, pe, seg: pe == null ? null : (1 - pe / T.neto) * 100 }; }
    // Si cambian precio, costo o cantidad: bonificación y comisión siguen a la venta, los viajes a la cantidad y los gastos de la empresa no cambian.
    function simular({ p, c, q }) { const a = 1 + p / 100, b = 1 + c / 100, k = 1 + q / 100, venta = T.neto * a * k, costo = T.costo * b * k, bruta = venta - costo - (T.bono + T.comision) * a * k - T.viaje * k, antes = bruta - T.adm - T.gv - T.ban - T.tec, t = P.no_aplica?.rubros?.includes('isr') ? 0 : (Number(P.isr) || 0) / 100; return { venta, costo, bruta, neta: antes - Math.max(0, antes) * t }; }
    // Previsión: de las veces que el cliente ya había esperado lo mismo que ahora, en cuántas compró dentro del plazo (con un caso de más, por prudencia).
    function prevision(hasta = f.hasta) {
      const q = f.cliente.trim().toUpperCase(), hoyN = num(hasta), sus = new Set(clis.map((c) => c.k));
      return E.clientes.filter((c) => c.compras.length > 2 && !/^X.*CONSUMIDOR/.test(c.clave) && (!q || sus.has(c.clave))).map((c) => {
        const cs = c.compras, ds = cs.map((x) => num(x[0])), ints = ds.slice(1).map((d, i) => d - ds[i]), pasados = hoyN - ds.at(-1), cada = prom(ints.slice(-12)), falta = ints.filter((x) => x > pasados), p = falta.filter((x) => x <= pasados + f.dias).length / (falta.length + 1), monto = prom(cs.slice(-6).map((x) => Number(x[1]))), k = pasados / (cada || 1);
        return { c, cs, ultima: cs.at(-1)[0], cada, espera: fecha(Math.round(ds.at(-1) + cada)), monto, p, pond: monto * p, fase: k < 0.8 ? ['En ritmo', 'verde'] : k <= 1.2 ? ['Por comprar', 'azul'] : k <= 2 ? ['Atrasado', 'ambar'] : ['En riesgo', 'coral'] };
      }).sort((a, b) => b.pond - a.pond || b.monto - a.monto);
    }

    // ---------- Vistas ----------
    let GR = [];
    const gr = (fn, cl = '') => `<div class="av-g ${cl}" data-g="${GR.push(fn) - 1}"></div>`;
    const dibujar = () => ctx.pDet.querySelectorAll('[data-g]').forEach((e) => { const o = movil() ? { w: Math.max(270, e.clientWidth), h: 220 } : { w: Math.max(200, e.clientWidth), h: Math.max(90, e.clientHeight) }; e.innerHTML = GR[e.dataset.g](o); });
    const tarjeta = (t, cuerpo, extra = '', cl = '') => `<section class="av-c ${cl}"><header><h3>${esc(t)}</h3>${extra}</header>${cuerpo}</section>`;
    const semanas = () => { const lun = (n) => n - ((n + 3) % 7), a = lun(num(f.desde)), z = lun(num(f.hasta)), r = []; for (let s = a; s <= z; s += 7) r.push({ s, v: 0 }); xs.forEach((x) => { const y = r[(lun(num(x.fecha)) - a) / 7]; if (y) y.v += x.neto; }); return r; };
    const top5 = () => [...prods].filter((p) => p.neto > 0).sort((a, b) => b.neto - a.neto).slice(0, 5);
    function graficas() {
      const ss = semanas(), ps = top5(), ms = meses(), anio = ms.length > 12, vA = {}, vB = {}; xs.forEach((x) => { const m = x.fecha.slice(0, 7); vA[m] = (vA[m] || 0) + x.neto; }); ant.forEach((x) => { const m = `${Number(x.fecha.slice(0, 4)) + 1}${x.fecha.slice(4, 7)}`; vB[m] = (vB[m] || 0) + x.neto; });
      const sM = [{ nombre: 'Este período', color: C.azul, valores: ms.map((m) => vA[m] || 0) }, { nombre: 'Año anterior', color: C.gris, valores: ms.map((m) => vB[m] || 0) }], sP = [{ nombre: 'Venta sin IVA', color: C.azul, valores: ps.map((p) => p.neto) }, { nombre: 'Ganancia bruta', color: C.naranja, valores: ps.map((p) => p.bruta) }, { nombre: 'Ganancia neta', color: C.verde, valores: ps.map((p) => p.neta) }];
      const vAnt = suma(ant, 'neto'), av = vAnt > 0 ? T.neto / vAnt : null, clases = CLASES.map(([k, t, c]) => ({ k, nombre: t, color: c, v: suma(xs.filter((x) => x.clase === k), 'neto') })).filter((x) => x.v > 0);
      return { ss, sM, sP, vAnt, av, clases,
        semana: (o) => columnas('Venta por semana', ss.map((s) => dia(fecha(s.s)).slice(0, 5)), [{ nombre: 'Venta sin IVA', color: C.azul, valores: ss.map((s) => s.v) }], { cada: Math.max(1, Math.ceil(ss.length / 9)), h: 230, ...o }),
        mes: (o) => columnas('Venta por mes', ms.map((m) => nomMes(m, anio)), sM, { h: 230, cada: Math.ceil(ms.length / 14), ...o }), prod: (o) => columnas('Productos principales', ps.map((p) => nomPro(p.x)), sP, { h: 230, dos: true, ...o }),
        meta: av == null ? '' : anillo('Avance contra el año anterior', av >= 1 ? [{ v: 1, c: C.verde, t: `${pct(av * 100)} de la venta del año anterior` }] : [{ v: av, c: C.azul, t: `Venta de este período: ${Qm(T.neto)}` }, { v: 1 - av, c: C.linea, t: `Falta para igualar: ${Qm(vAnt - T.neto)}` }], pct(av * 100, 0), 'del año anterior'),
        parte: anillo('Participación por clase', clases.map((c) => ({ v: c.v, c: c.color, t: `${c.nombre}: ${Qm(c.v)} · ${pct(div(c.v * 100, T.neto))}` })), String(clases.length), clases.length === 1 ? 'clase' : 'clases') };
    }
    // Hallazgos escritos con los datos del período; cada uno lleva a su bloque.
    function hallazgos() {
      const r = [], ps = [...prods].sort((a, b) => b.neto - a.neto); let ac = 0, n = 0; for (const p of ps) { ac += p.neto; n++; if (ac >= T.neto * 0.8) break; }
      if (ps.length > 4) r.push(['ti-chart-pie', 'azul', `${n} de ${ps.length} productos y servicios dejan el 80 % de la venta.`, 'productos', 'venta']);
      const mal = prods.filter((p) => p.neta < 0 && !p.sinCosto && p.neto > 0); if (mal.length) r.push(['ti-trending-down', 'coral', `${mal.length} se ${mal.length === 1 ? 'vende' : 'venden'} por debajo de su costo con gastos: ${Qm(-suma(mal, 'antes'))} de pérdida.`, 'productos', 'perdida']);
      const g = [...prods].filter((p) => !p.sinCosto).sort((a, b) => b.neta - a.neta)[0]; if (g?.neta > 0) r.push(['ti-trophy', 'verde', `Lo que más gana: ${nomPro(g.x)}, con ${Qm(g.neta)} netos.`, 'productos', 'neta']);
      const van = agrupar(ant, 'cli').filter((c) => !clis.some((y) => y.k === c.k)).sort((a, b) => b.neto - a.neto); if (van.length) r.push(['ti-user-minus', 'ambar', `${van.length} clientes del año anterior no han comprado; el mayor es ${van[0].x.cliente || 'sin nombre'} (${Qm(van[0].neto)}).`, 'previsto']);
      if (clis.length > 2) { const c = [...clis].sort((a, b) => b.neto - a.neto)[0]; r.push(['ti-crown', 'violeta', `${c.x.cliente || 'Sin nombre'} es el ${pct(div(c.neto * 100, T.neto))} de la venta.`, 'clientes']); }
      const sc = xs.filter((x) => x.sinCosto); if (sc.length) r.push(['ti-alert-triangle', 'ambar', `${sc.length} línea(s) por ${Qm(suma(sc, 'neto'))} sin costo registrado: su ganancia sale más alta de lo real.`, 'productos', 'venta']);
      return r.slice(0, 6);
    }
    function vResumen() {
      const g = graficas(), prSem = prom(g.ss.map((s) => s.v)), dif = T.neto - g.vAnt;
      return `<div class="av-res">
        ${tarjeta('Venta promedio por semana', `<p class="av-cif">${Qm(prSem)}</p>${gr(g.semana)}`)}
        ${tarjeta('Cinco productos principales', `${gr(g.prod)}`, leyenda(g.sP))}
        ${tarjeta(dif >= 0 || !g.vAnt ? 'Sobre el año anterior' : 'Por debajo del año anterior', g.meta ? `<p class="av-cif ${dif < 0 ? 'gn-neg' : ''}">${Qm(dif)}</p><div class="av-g av-an">${g.meta}</div><p class="av-pie">${Qm(T.neto)} contra ${Qm(g.vAnt)} en las mismas fechas</p>` : '<p class="vacio">Sin ventas en las mismas fechas del año anterior.</p>')}
        ${tarjeta('Venta por mes', `${gr(g.mes)}`, leyenda(g.sM))}
        ${tarjeta('Participación por clase', `<div class="av-part"><div class="av-g av-an">${g.parte}</div><ul>${g.clases.map((c) => `<li><i style="background:${c.color}"></i><span>${c.nombre}</span><b>${pct(div(c.v * 100, T.neto))}</b><small>${Qm(c.v)}</small></li>`).join('')}</ul></div>`)}
        ${tarjeta('Lo que dicen las ventas', `<ul class="av-hall">${hallazgos().map(([i, c, t, tab, o]) => `<li><button type="button" data-ira="${tab}" data-o="${o || ''}"><i class="ti ${i}" style="--f:var(--${c}-f);--t:var(--${c}-t)" aria-hidden="true"></i><span>${esc(t)}</span></button></li>`).join('')}</ul>`)}</div>`;
    }
    const seg = (n, ops, v) => `<div class="rp-pestanas" role="tablist">${ops.map(([k, t]) => `<button type="button" role="tab" data-${n}="${k}" class="${String(v) === String(k) ? 'activa' : ''}" aria-selected="${String(v) === String(k)}">${t}</button>`).join('')}</div>`;
    function vProductos() {
      return `<div class="av-barra"><span class="gn-nota">Costo de lo vendido, el mismo costo con sus gastos administrativos y operativos, y lo que deja cada producto. Toca un renglón para ver sus facturas.</span><label class="gn-orden">Ordenar por <select name="orden">${Object.entries(ORDENES).map(([k, [t]]) => `<option value="${k}" ${f.orden === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>${hueco('productos')}`;
    }
    const vMeses = () => `<div class="av-barra"><span class="gn-nota">Cada producto mes a mes.</span>${seg('medida', [['cantidad', 'Cantidad'], ['venta', 'Venta sin IVA'], ['ganancia', 'Ganancia bruta']], f.medida)}</div>${hueco('meses')}`;
    const vClientes = () => `<div class="av-dos">${tarjeta('Análisis mensual por clientes', hueco('climes'))}${tarjeta('Clientes que más compran', hueco('clientes'))}</div>`;
    function vPrecios() {
      const ps = productosPrecio(), pares = ps.flatMap((p) => p.pc), men = pares.filter((c) => c.dif < -1), may = pares.filter((c) => c.dif > 1), ig = pares.length - men.length - may.length, p = elegido();
      const T0 = [[-1e9, -15, '< -15 %'], [-15, -5, '-15 a -5 %'], [-5, -1, '-5 a -1 %'], [-1, 1, 'Igual'], [1, 5, '1 a 5 %'], [5, 15, '5 a 15 %'], [15, 1e9, '> 15 %']], cu = T0.map(([a, b], i) => pares.filter((c) => (i < 3 ? c.dif >= a && c.dif < b : i === 3 ? Math.abs(c.dif) <= 1 : c.dif > a && c.dif <= b)).length), des = suma(men, (c) => (c.neto / (1 + c.dif / 100)) - c.neto);
      const k = (i, t, n, s, c) => `<div class="av-pk"><i class="ti ${i}" style="--f:var(--${c}-f);--t:var(--${c}-t)" aria-hidden="true"></i><span>${t}</span><b>${n.toLocaleString('es-GT')}</b><small>${s}</small></div>`;
      return `<div class="av-precios"><div class="av-pizq"><div class="av-pks">${k('ti-arrow-down', 'Más barato', men.length, 'ventas a clientes bajo el promedio', 'coral')}${k('ti-equal', 'Precio igual', ig, 'a no más de 1 % del promedio', 'azul')}${k('ti-arrow-up', 'Más caro', may.length, 'ventas a clientes sobre el promedio', 'verde')}</div>
        ${tarjeta('Diferencia contra el precio promedio de cada producto', `<div class="av-hist"><div class="av-circ"><b>${Qm(des)}</b><small>dejados de cobrar a los clientes que pagan menos que el promedio</small></div>${gr((o) => columnas('Diferencia de precios', T0.map((x) => x[2]), [{ nombre: 'Clientes por producto', color: C.azul, valores: cu }], { formato: cant, eje: cant, ...o }))}</div>`)}${hueco('precios')}</div>
        <section class="av-c av-uno"><header class="av-uno-c"><i class="ti ti-package" aria-hidden="true"></i><span><small>Precio promedio sin IVA</small><b>${esc(p ? nomPro(p.x) : 'Sin productos para comparar')}</b></span><strong>${p ? Qm(p.precio) : ''}</strong></header>${hueco('uno')}</section></div>`;
    }
    const vPrevisto = () => `<div class="av-barra"><span class="gn-nota">Según las compras de los últimos dos años de cada cliente. La probabilidad es cuántas de las veces que ya había esperado lo mismo que ahora compró dentro del plazo.</span>${seg('dias', [[30, '30 días'], [60, '60 días'], [90, '90 días']], f.dias)}</div>${hueco('previsto')}`;
    function vVendedores() {
      const vs = vendV(), ms = meses(), anio = new Set(ms.map((m) => m.slice(0, 4))).size > 1, con = vs.filter((v) => v.meta.v > 0 && v.k !== SINV), hay = vs.some((v) => v.meta.hay), porMes = (v) => ms.map((m) => suma(xs.filter((x) => x.fecha.startsWith(m) && v.ks.includes(x.vend)), 'neto'));
      const sinV = suma(vs.filter((v) => v.k === SINV), 'neto');
      return `<div class="av-ven">${tarjeta('Venta por vendedor y mes', hueco('vendedores'), btnMetas())}
        ${tarjeta('Distribución de la venta por vendedor', `<div class="av-part"><div class="av-g av-an">${anillo('Distribución por vendedor', vs.map((v) => ({ v: v.neto, c: v.color, t: `${v.nombre}: ${Qm(v.neto)}` })), String(vendedores().filter((v) => v.neto && v.k !== SINV).length), 'vendedores')}</div><ul>${vs.map((v) => `<li><i style="background:${v.color}"></i><span>${esc(v.nombre)}</span><b>${pct(div(v.neto * 100, T.neto))}</b><small>${Qm(v.neto)}</small></li>`).join('')}</ul></div>`)}
        ${tarjeta('Desempeño por mes', `${gr((o) => lineas('Desempeño por mes', ms.map((m) => nomMes(m, anio)), vs.map((v) => ({ ...v, valores: porMes(v) })), o))}`, leyenda(vs))}
        ${tarjeta(hay ? 'Cumplimiento de la meta' : 'Cumplimiento contra el año anterior', con.length ? `${gr((o) => columnas('Cumplimiento', con.map((v) => `${v.nombre}`), [{ nombre: 'Cumplimiento', color: C.azul, valores: con.map((v) => v.neto * 100 / v.meta.v) }], { dos: true, formato: (x) => pct(x), eje: (x) => `${x} %`, ...o }))}${sinV > T.neto * 0.2 ? `<p class="av-pie">${pct(sinV * 100 / T.neto)} de la venta no tiene vendedor asignado en la factura.</p>` : ''}` : '<p class="vacio">Sin metas ni ventas del año anterior por vendedor.</p>')}</div>`;
    }
    const btnMetas = () => (admin() ? '<button type="button" class="boton secundario-sm" data-accion="metas"><i class="ti ti-target" aria-hidden="true"></i> Definir metas</button>' : '');
    function vPresupuesto() {
      const cs = clasesV(), qs = trims(), real = (k) => suma(xs.filter((x) => x.clase === k), 'neto'), s = (r, p) => [{ nombre: 'Real', color: C.azul, valores: r }, { nombre: 'Presupuesto', color: C.naranja, valores: p }], a = s(cs.map(([k]) => real(k)), cs.map(([k]) => meta('clases', k).v)), b = s(qs.map((z) => suma(xs.filter((x) => x.fecha >= z.a && x.fecha <= z.b), 'neto')), qs.map((z) => suma(cs, ([k]) => meta('clases', k, z.a, z.b).v)));
      return `<div class="av-pre">${tarjeta('Variación de ventas y resultado', hueco('variacion'), btnMetas())}${tarjeta('Real y presupuesto por clase', `${gr((o) => columnas('Real y presupuesto por clase', cs.map((c) => c[1]), a, o))}`, leyenda(a))}
        ${tarjeta('Presupuesto de ventas por trimestre', hueco('trimestres'))}${tarjeta('Real y presupuesto por trimestre', `${gr((o) => columnas('Real y presupuesto por trimestre', qs.map((z) => z.t), b, o))}`, leyenda(b))}</div>`;
    }
    function vMetas() {
      const a = f.hasta.slice(0, 4), i = (tipo, k, t) => `<label class="campo"><span>${esc(t)}</span><input type="number" min="0" step="any" data-meta="${tipo}" data-k="${esc(k)}" value="${metaAnual(a, tipo, k) || ''}" placeholder="Sin meta"></label>`;
      return `<form class="av-metas"><p class="gn-nota">Meta de venta sin IVA de todo el año ${a}. Se reparte por días en el período que elijas. Donde no pongas meta se compara con la venta del año anterior.</p><fieldset class="rp-seccion"><legend>Por clase</legend>${CLASES.map(([k, t]) => i('clases', k, t)).join('')}</fieldset><fieldset class="rp-seccion"><legend>Por vendedor</legend>${[...new Set([...todas, ...antesTodas].map((x) => x.vend).concat(Object.keys(P.metas?.[a]?.vendedores || {})))].filter((v) => v !== SINV).sort().map((v) => i('vendedores', v, v)).join('') || '<p class="gn-nota">No hay vendedores en las facturas.</p>'}</fieldset><div class="gn-botones"><button class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar metas</button><button type="button" class="boton secundario-sm" data-accion="metas">Cancelar</button></div></form>`;
    }
    // Cada producto según lo que vende y lo que deja; las líneas son la mediana de los dos.
    const med = (v) => { const o = [...v].sort((a, b) => a - b), n = o.length; return n ? (o[(n - 1) >> 1] + o[n >> 1]) / 2 : 0; };
    function matriz({ w = 560, h = 230 } = {}) {
      const ps = prods.filter((p) => p.neto > 0 && !p.sinCosto).map((p) => ({ p, x: Math.log10(p.neto), m: p.neta * 100 / p.neto })); if (ps.length < 4) return '';
      const izq = 44, top = 8, W = w - izq - 8, H = h - top - 24, x0 = Math.max(1, Math.floor(Math.min(...ps.map((q) => q.x)))), x1 = Math.max(x0 + 1, Math.ceil(Math.max(...ps.map((q) => q.x)))), y0 = Math.max(-60, Math.min(-10, ...ps.map((q) => q.m))), y1 = 80, X = (v) => izq + (Math.max(x0, v) - x0) / (x1 - x0) * W, Y = (v) => top + H - (Math.max(y0, Math.min(y1, v)) - y0) / (y1 - y0) * H, mx = med(ps.map((q) => q.x)), my = med(ps.map((q) => q.m)); let r = '';
      for (let v = x0; v <= x1; v++) r += txt(X(v), h - 8, corto(10 ** v), { s: 10.5 }); [y0, 0, 40, 80].forEach((v) => { r += `<line x1="${izq}" x2="${w - 8}" y1="${Y(v)}" y2="${Y(v)}" style="stroke:${C.linea}"/>${txt(izq - 5, Y(v) + 4, `${Math.round(v)} %`, { a: 'end', s: 10.5 })}`; });
      r += `<line x1="${X(mx)}" x2="${X(mx)}" y1="${top}" y2="${top + H}" style="stroke:${C.suave};stroke-dasharray:4 4"/><line x1="${izq}" x2="${w - 8}" y1="${Y(my)}" y2="${Y(my)}" style="stroke:${C.suave};stroke-dasharray:4 4"/>`;
      r += [...ps].sort((a, b) => a.p.neto - b.p.neto).map((q) => `<circle cx="${X(q.x).toFixed(1)}" cy="${Y(q.m).toFixed(1)}" r="4.5" style="fill:${CLASES.find((c) => c[0] === q.p.x.clase)[2]};stroke:${C.panel};stroke-width:1.5"><title>${esc(`${nomPro(q.p.x)}\nVenta: ${Qm(q.p.neto)}\nMargen neto: ${pct(q.m)}`)}</title></circle>`).join('');
      return svg(w, h, r, 'Venta y margen de cada producto');
    }
    function vInteligencia() {
      const e = equilibrio(), sig = e.pe != null && e.pe > 0, mx = Math.max(T.neto, e.pe || 0) || 1, ps = prods.filter((p) => p.neto > 0 && !p.sinCosto), hx = med(ps.map((p) => p.neto)), hy = med(ps.map((p) => p.neta / p.neto)), cu = (a, b) => ps.filter((p) => (p.neto >= hx) === a && (p.neta / p.neto >= hy) === b).length;
      const d = (k, t) => `<label class="av-des"><span>${t}</span><input type="range" min="-30" max="30" step="1" value="${f.sim[k]}" data-sim="${k}" aria-label="${t}"><b data-simv="${k}">${signo(f.sim[k])}</b></label>`;
      return `<div class="av-int">${tarjeta('Venta y margen de cada producto', `${gr((o) => matriz(o) || '<p class="vacio">Hacen falta más productos con costo.</p>')}<ul class="av-cuad"><li><b>${cu(true, true)}</b> venden mucho y dejan más: cuidar</li><li><b>${cu(false, true)}</b> dejan más y venden poco: impulsar</li><li><b>${cu(true, false)}</b> venden mucho y dejan menos: revisar precio</li><li><b>${cu(false, false)}</b> venden poco y dejan menos: evaluar</li></ul>`)}
        ${tarjeta('Clasificación ABC', hueco('abc'))}${tarjeta('Indicadores financieros', hueco('indicadores'))}
        ${tarjeta('Punto de equilibrio', sig ? `<div class="av-pe"><p class="av-cif">${Qm(e.pe)}</p><p class="av-pie">Venta sin IVA que cubre ${Qm(e.fijos)} de gastos de la empresa, con ${pct(e.mc * 100)} de ganancia bruta.</p><div class="av-bala"><i style="width:${T.neto / mx * 100}%"></i><u style="left:${e.pe / mx * 100}%"></u></div><div class="av-bley"><span>Venta ${Qm(T.neto)}</span><span>Equilibrio ${Qm(e.pe)}</span></div><p class="${e.seg < 0 ? 'gn-neg' : 'av-bien'}"><b>${e.seg < 0 ? `Faltan ${Qm(e.pe - T.neto)} de venta para no perder.` : `La venta puede bajar ${pct(e.seg)} antes de perder.`}</b></p></div>` : `<p class="vacio">${e.mc > 0 ? 'No hay gastos de la empresa para calcularlo.' : 'La venta no deja ganancia bruta.'}</p>`)}
        ${tarjeta('Segmentos de clientes', hueco('segmentos'))}
        ${tarjeta('Simulador: ¿qué pasa si cambian…?', `<div class="av-sim">${d('p', 'Precios')}${d('c', 'Costos')}${d('q', 'Cantidad')}<div class="av-simr"></div></div>`, '<button type="button" class="boton secundario-sm" data-accion="sim0">Volver a cero</button>')}</div>`;
    }
    function pintarSim() { const el = ctx.pDet.querySelector('.av-simr'); if (!el) return; const a = simular({ p: 0, c: 0, q: 0 }), b = simular(f.sim); b.neta += T.neta - a.neta; a.neta = T.neta; Object.entries(f.sim).forEach(([k, v]) => { ctx.pDet.querySelector(`[data-simv="${k}"]`).textContent = signo(v); ctx.pDet.querySelector(`[data-sim="${k}"]`).value = v; }); el.innerHTML = [['Venta sin IVA', 'venta'], ['Ganancia bruta', 'bruta'], ['Ganancia neta', 'neta']].map(([t, k]) => `<div class="${k === 'neta' ? 'av-tot' : ''}"><span>${t}</span><b>${Qm(b[k])}</b><em class="${b[k] - a[k] < -0.005 ? 'gn-neg' : 'av-bien'}">${b[k] - a[k] > 0 ? '+' : ''}${fmt.monto(r2(b[k] - a[k]))}</em></div>`).join(''); }
    const VISTAS = { resumen: [vResumen, []], productos: [vProductos, ['productos']], meses: [vMeses, ['meses']], clientes: [vClientes, ['climes', 'clientes']], vendedores: [vVendedores, ['vendedores']], precios: [vPrecios, ['precios', 'uno']], presupuesto: [vPresupuesto, ['variacion', 'trimestres']], inteligencia: [vInteligencia, ['abc', 'indicadores', 'segmentos']], previsto: [vPrevisto, ['previsto']] };
    function kpis() {
      const vA = suma(ant, 'neto'), cA = suma(ant, 'cant'), nA = new Set(ant.map((x) => x.cli)).size, pri = new Map(E.clientes.map((c) => [c.clave, c.primera])), nuevos = clis.filter((c) => (pri.get(c.k) || '') >= f.desde).length, cam = (a, b) => (b > 0 ? `${signo((a / b - 1) * 100)} contra el año anterior` : 'Sin año anterior');
      const k = (i, t, v, s, m) => `<div class="av-k"${m ? D.attr(lineasDe(t, xs)) : ''}><i class="ti ${i}" aria-hidden="true"></i><span><small>${t}</small><b>${v}</b><em>${s}</em></span></div>`;
      return `<div class="av-ks">${k('ti-cash', 'Venta sin IVA', Qm(T.neto), cam(T.neto, vA), 1)}${k('ti-packages', 'Cantidad vendida', cant(T.cant), cam(T.cant, cA))}${k('ti-users', 'Clientes', clis.length.toLocaleString('es-GT'), `${nuevos} ${nuevos === 1 ? 'nuevo' : 'nuevos'} · ${nA} el año anterior`)}${k('ti-building-warehouse', 'Costo', Qm(T.costo), `${pct(div(T.costo * 100, T.neto))} de la venta`)}${k('ti-calculator', 'Gastos adm. y operativos', Qm(T.gastos), `${pct(div(T.gastos * 100, T.neto))} de la venta`)}${k('ti-trophy', 'Ganancia neta', Qm(T.neta), `${pct(div(T.neta * 100, T.neto))} de margen neto`)}</div>`;
    }
    function pintar() {
      if (!T) return; const [v, ts] = f.metas ? [vMetas, []] : VISTAS[f.tab];
      const falta = tasas ? '' : `<p class="gn-aviso">Esta empresa no tiene sus cuentas y tasas: los gastos administrativos y operativos salen en cero. Se capturan en <a href="#/facturacion/ganancia-neta">Cálculo de la ganancia neta</a>, hoja Datos y tasas.</p>`;
      GR = []; ctx.pDet.innerHTML = `<div class="bm-form cx-form gn-form av-form">${kpis()}${falta}<div class="av-tabs">${pestanas(TABS, f.tab)}<span class="gn-nota">${esc(`Del ${dia(f.desde)} al ${dia(f.hasta)} · quetzales, sin IVA`)}</span></div><div class="gn-vista" data-tab="${f.tab}">${xs.length || f.tab === 'previsto' ? v() : '<p class="vacio">No hay ventas con esos filtros. Revisa las fechas, el cliente o el producto.</p>'}</div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont); dibujar(); ts.forEach(pintarTabla); pintarSim();
    }

    // ---------- PDF y Excel ----------
    function hojas(solo) {
      const par = [`Empresa: ${empresa()}`, `Periodo: ${dia(f.desde)} al ${dia(f.hasta)}`, ...(f.cliente ? [`Cliente: ${f.cliente}`] : []), ...(f.producto ? [`Producto: ${f.producto}`] : []), ...(f.terceroKey ? [`Cliente: ${xs[0]?.cliente || 'sin ventas en el período'}`] : []), ...(f.productoId ? [`Producto: ${xs[0] ? nomPro(xs[0]) : 'sin ventas en el período'}`] : []), ...(f.vendedor ? [`Vendedor: ${f.vendedor}`] : []), ...(f.clase ? [`Clase: ${NOMBRE[f.clase]}`] : []), 'Quetzales, sin IVA'];
      const tipo = { texto: 'texto', monto: 'monto', num: 'numero', pct: 'porcentaje' };
      return (solo ? [solo] : ['productos', 'meses', 'climes', 'clientes', 'vendedores', 'precios', 'variacion', 'trimestres', 'previsto', 'abc', 'segmentos', 'indicadores']).map((id) => { const d = DEF[id](); return { hoja: d.hoja, titulo: d.titulo, parametros: par, d, columnas: d.cols.map((c) => ({ titulo: c.t, tipo: tipo[c.tipo], ancho: c.a || 14 })), notas: [d.nota, id === 'previsto' ? 'Previsión según las compras de los últimos dos años: es una estimación, no un pedido.' : ''].filter(Boolean),
        filas: [...d.filas.map((r) => ({ valores: d.cols.map((c) => { const v = c.v(r); return v == null ? '' : typeof v === 'number' ? r2(v) : v; }) })), ...(d.filas.length && d.pie ? d.pie.map((p) => ({ tipo: 'total', valores: p.map((v) => (v == null ? '' : typeof v === 'number' ? r2(v) : v)) })) : [])] }; });
    }
    function exportar(formato) {
      if (!T || !xs.length) return window.FIN.aviso('No hay información con esos parámetros');
      const hs = hojas();
      if (formato === 'EXCEL') { const [p, ...r] = hs.map((h) => ({ ...h, d: undefined, filas: [...window.GESTION.cien(h.columnas, h.filas), ...h.notas.map((t) => ({ valores: [t, ...Array(h.columnas.length - 1).fill('')], tipo: 'nota', combinar: true }))] })); return window.REPORTE_XLSX.generar({ ...p, orgId: ctx.sel.org, locId: ctx.sel.loc, archivo: `Analisis_de_ventas_${f.desde}_${f.hasta}`, hojas: r }); }
      const g = graficas(), caja = (t, s, l = '') => (s ? `<div class="g"><b>${esc(t)}</b>${l}${s}</div>` : ''), kp = [['Venta sin IVA', Qm(T.neto)], ['Cantidad vendida', cant(T.cant)], ['Clientes', clis.length], ['Costo', Qm(T.costo)], ['Gastos adm. y operativos', Qm(T.gastos)], ['Ganancia neta', `${Qm(T.neta)} · ${pct(div(T.neta * 100, T.neto))}`]];
      const portada = `<section><h1>Análisis de Ventas</h1><h2>${esc(hs[0].parametros.join(' · '))}</h2><div class="ks">${kp.map(([t, v]) => `<div><small>${t}</small><b>${v}</b></div>`).join('')}</div><div class="gs">${caja('Venta por semana', g.semana())}${caja('Cinco productos principales', g.prod(), leyenda(g.sP))}${caja('Venta por mes', g.mes(), leyenda(g.sM))}<div class="g"><b>Lo que dicen las ventas</b><ul>${hallazgos().map((h) => `<li>${esc(h[2])}</li>`).join('')}</ul></div></div></section>`;
      const td = (v, c) => `<td class="${c.tipo === 'texto' ? '' : 'n'}">${v === '' ? '' : typeof v === 'number' ? (c.tipo === 'monto' ? fmt.monto(v) : c.tipo === 'porcentaje' ? pct(v) : cant(v)) : esc(String(v))}</td>`;
      const html = hs.filter((h) => h.d.filas.length).map((h) => `<section class="hj${h.columnas.length > 10 ? ' an' : ''}"><h1>${esc(h.titulo)}</h1><h2>${esc(h.parametros.join(' · '))}</h2><table class="cx"><thead><tr>${h.columnas.map((c) => `<th class="${c.tipo === 'texto' ? '' : 'n'}">${esc(c.titulo)}</th>`).join('')}</tr></thead><tbody>${h.filas.map((r) => `<tr class="${r.tipo ? 't' : ''}">${h.columnas.map((c, j) => td(r.valores[j], c)).join('')}</tr>`).join('')}</tbody></table>${h.notas.map((t) => `<p class="nt">${esc(t)}</p>`).join('')}</section>`).join('');
      window.BANCOS.imprimir('Análisis de Ventas', `<style>table.cx td,table.cx th{font-size:10px;padding:3px 5px}.an table.cx td,.an table.cx th{font-size:7.5px;padding:2px 3px}td.n{white-space:nowrap}tr.t td{font-weight:bold;background:#eaf0f7;border-top:2px solid #1f3a5f}.nt{font-style:italic;font-size:10px;color:#555;margin:4px 0}.hj{break-before:page}tr{break-inside:avoid}
        .ks{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin:10px 0}.ks div{background:#0b2440;color:#fff;border-radius:8px;padding:8px 10px}.ks small{display:block;font-size:9px;opacity:.85}.ks b{font-size:12px}.gs{display:grid;grid-template-columns:1fr 1fr;gap:10px}.g{border:1px solid #dbe2ec;border-radius:8px;padding:8px;font-size:11px}.g svg{width:100%;height:auto}.g li{margin:6px 0}.av-ley{float:right;font-size:9px}.av-ley span{margin-left:8px}.av-ley i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:3px}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style>${portada}${html}`, { orgId: ctx.sel.org, locId: ctx.sel.loc, horizontal: true });
    }

    if (sinPantalla) {
      const G = window.GRAFICAS, AZ = '#2f6fd6', NA = '#d9731a', VE = '#1f9d74', GR = '#aeb8c6', tops = (ys, t, v, n = 10) => [...ys].sort((a, b) => v(b) - v(a)).slice(0, n).map((x) => ({ etiqueta: t(x), valor: r2(v(x)), texto: Qm(v(x)) }));
      const porMes = () => { const ms = meses(), an = new Set(ms.map((m) => m.slice(0, 4))).size > 1, s = (ys, m) => r2(suma(ys.filter((x) => x.fecha.startsWith(m)), 'neto')); return [G.columnas('Venta por mes', ms.map((m) => nomMes(m, an)), [{ nombre: 'Este período', color: AZ, valores: ms.map((m) => s(xs, m)) }, { nombre: 'Año anterior', color: GR, valores: ms.map((m) => s(ant, menosAnio(`${m}-01`).slice(0, 7))) }], Qm)]; };
      const GRAF = { productos: () => [G.barras('Productos con mayor venta', tops(prods, (p) => nomPro(p.x), (p) => p.neto), AZ), G.barras('Productos con mayor ganancia neta', tops(prods, (p) => nomPro(p.x), (p) => p.neta), VE)], meses: porMes, climes: porMes, clientes: () => [G.barras('Clientes principales', tops(clis, (c) => c.x.cliente || 'Sin nombre', (c) => c.neto), AZ)], vendedores: () => [G.barras('Venta por vendedor', tops(vendedores(), (v) => v.k, (v) => v.neto), AZ)],
        variacion: () => { const cs = clasesV(); return [G.columnas('Real y presupuesto por clase', cs.map((c) => c[1]), [{ nombre: 'Real', color: AZ, valores: cs.map(([k]) => r2(suma(xs.filter((x) => x.clase === k), 'neto'))) }, { nombre: 'Presupuesto', color: NA, valores: cs.map(([k]) => r2(meta('clases', k).v)) }], Qm)]; } };
      return { async cargar() { await consultar(); return this; }, cfg(id) {
        const h = hojas(id)[0]; return window.GESTION.reporte({ ...h.d, nota: h.notas.join(' ') }, { parametros: h.parametros, kpis: [['Venta sin IVA', Qm(T.neto)], ['Cantidad vendida', cant(T.cant)], ['Clientes', clis.length], ['Costo', Qm(T.costo)], ['Gastos adm. y operativos', Qm(T.gastos)], ['Ganancia neta', `${Qm(T.neta)} · ${pct(div(T.neta * 100, T.neto))}`]], graficas: xs.length && GRAF[id] ? GRAF[id]().filter(Boolean) : [], orgId: ctx.sel.org, locId: ctx.sel.loc, archivo: `ventas_${id}_${f.desde}_${f.hasta}` });
      } };
    }

    // ---------- Eventos ----------
    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e); if (cambio === 'org' || cambio === 'loc') return cargarLocalidad();
      const n = e.target.name, v = e.target.value;
      if (n === 'desde' || n === 'hasta') { f[n] = v || f[n]; if (f.desde > f.hasta) f.desde = `${f.hasta.slice(0, 4)}-01-01`; return consultar(); }
      if (['cliente', 'producto', 'clase'].includes(n)) { f[n] = v.trim(); if (T) { filtrar(); pintar(); } return; }
      if (n === 'orden') { f.orden = v; delete TT.productos; pintarTabla('productos'); }
    });
    const elegir = (k) => { f.prod = k; const pg = TT.precios?.pag; delete TT.uno; pintar(); if (TT.precios && TT.precios.pag !== pg) { TT.precios.pag = pg; pintarTabla('precios'); } };
    cont.addEventListener('click', (e) => {
      const p = e.target.closest('[data-pestana]')?.dataset.pestana; if (p) { f.tab = p; f.metas = false; return pintar(); }
      const b = e.target.closest('button'), fila = e.target.closest('[data-prod]'); if (fila) return elegir(fila.dataset.prod); if (!b) return;
      if (b.dataset.avIr) { TT[b.dataset.avIr].pag = Number(b.dataset.a); return pintarTabla(b.dataset.avIr); }
      if (b.dataset.ira) { f.tab = b.dataset.ira; if (b.dataset.o) { f.orden = b.dataset.o; delete TT.productos; } return pintar(); }
      if (b.dataset.medida) { f.medida = b.dataset.medida; delete TT.meses; return pintar(); }
      if (b.dataset.dias) { f.dias = Number(b.dataset.dias); delete TT.previsto; return pintar(); }
      if (b.dataset.accion === 'metas') { f.metas = !f.metas; return pintar(); }
      if (b.dataset.accion === 'sim0') { f.sim = { p: 0, c: 0, q: 0 }; return pintarSim(); }
      if (b.dataset.accion === 'pdf') return exportar('PDF'); if (b.dataset.accion === 'excel') return exportar('EXCEL');
    });
    cont.addEventListener('input', (e) => { const k = e.target.dataset?.sim; if (k) { f.sim[k] = Number(e.target.value); pintarSim(); } });
    cont.addEventListener('submit', async (e) => { if (!e.target.matches('.av-metas')) return; e.preventDefault(); const b = e.target.querySelector('button'); b.disabled = true; try { await guardarMetas(e.target); } catch (x) { window.FIN.aviso(window.UI.traducirError(x)); } finally { if (b.isConnected) b.disabled = false; } });
    cont.addEventListener('keydown', (e) => { const r = e.target.closest?.('[data-prod]'); if (r && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); elegir(r.dataset.prod); } });
    let reloj = 0; const alCambiar = () => { if (!cont.isConnected || !cont.querySelector('.av-form')) return removeEventListener('resize', alCambiar); clearTimeout(reloj); reloj = setTimeout(() => { if (T && cont.isConnected) { window.CUENTAS_XLSX.ajustarAlto(cont); dibujar(); if (!f.metas) VISTAS[f.tab][1].forEach(pintarTabla); } }, 200); };
    addEventListener('resize', alCambiar);
    iniciar();
  };

  // ---------- Reportes gerenciales ----------
  const REPORTES = [['productos', 'Productos vendidos, costo y ganancia', 'ti-package'], ['meses', 'Ventas por producto y mes', 'ti-calendar-stats'], ['climes', 'Análisis mensual por clientes', 'ti-calendar-user'], ['clientes', 'Clientes que más compran', 'ti-users'], ['vendedores', 'Venta por vendedor y mes', 'ti-user-star'], ['precios', 'Precios por cliente', 'ti-tag'], ['variacion', 'Presupuesto y resultado', 'ti-report-money'], ['trimestres', 'Ventas por trimestre', 'ti-calendar-dollar'], ['previsto', 'Venta prevista', 'ti-target-arrow'], ['abc', 'ABC de productos', 'ti-sort-descending'], ['segmentos', 'Segmentos de clientes', 'ti-users-group'], ['indicadores', 'Indicadores financieros', 'ti-gauge']];
  let memoria = null; const limpiarNit = (k) => (/^N/.test(k || '') ? `N${limpio(k.slice(1))}` : k);
  window.ANALISIS_VENTAS = {
    REPORTES: REPORTES.map(([id, nombre, icono]) => ({ id: `av:${id}`, nombre, icono, segmento: 'Análisis de Ventas', apagado: true })),
    async cfg(id, e, q) {
      memoria = memoria || window.GESTION.memoria(); q = { ...q, tercero: limpiarNit(q.tercero) };
      const d = await memoria([e.ctx.sel.loc, q.desde, q.fecha, q.tercero, q.producto, q.vendedor].join('|'), () => window.PANTALLAS['analisis-ventas'](null, null, { ctx: e.ctx, f: { desde: q.desde, hasta: q.fecha, terceroKey: q.tercero || '', productoId: q.producto || '', medida: 'venta' } }).cargar());
      return d.cfg(id);
    }
  };
})();
