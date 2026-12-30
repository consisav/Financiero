// Integración corporativa · estados financieros y tablero del grupo (scripts 707 y 709).
//   Los mismos parámetros de los reportes de cada empresa, para todas las empresas del grupo o un conjunto de ellas.
(function () {
  const { esc } = window.UI, K = window.CORPORATIVO, G = window.GESTION, { fmt } = window.BANCOS, { r2, suma, tab, chip, Q, C, div, pct, MES } = G, { M, BAL, RES, nomLoc, rot } = K;
  const M3 = MES.map((m) => m.slice(0, 3)), mesTxt = (k) => `${M3[Number(k.slice(5)) - 1]} ${k.slice(2, 4)}`, ini = (d) => `${d.slice(0, 4)}-01-01`, abs = Math.abs;
  const hay = (m) => { for (const v of m.values()) if (abs(v) >= 0.005) return true; return false; };
  const total = (m) => { let t = 0; m.forEach((v) => { t += v; }); return t; };
  const sumar = (...ms) => { const o = new Map(); ms.forEach((m) => m.forEach((v, k) => o.set(k, (o.get(k) || 0) + v))); return o; };
  const menos = (m) => new Map([...m].map(([k, v]) => [k, -v]));
  const valores = (n, fn, k = 0, s = n.nat) => new Map([...(n.v[k] || [])].map(([l, a]) => [l, s * fn(a)]));
  const NIVELES = [1, 2, 3, 4, 5].map((n) => [n, `Nivel ${n}`]);

  // ---------- Lo común de las pantallas ----------
  function comun(p, def) {
    const f = p.f, ctx = () => p.ctx; Object.assign(f, { vista: 'GRUPO', por: '', aprobadas: false, elim: true, det: false, ...def });
    const X = (p.X = { M });
    X.args = (desde, hasta, mensual = false) => ({ ...K.args(p.ctx), p_desde: desde, p_hasta: hasta, p_aprobadas: !!f.aprobadas, p_mensual: mensual });
    X.saldos = (desde, hasta, mensual) => K.rpc(p.sb, 'corp_saldos', X.args(desde, hasta, mensual));
    X.integrar = () => K.integrar(K.orgDe(p.ctx), K.completa(p.ctx));
    // Qué pasó con las eliminaciones entre empresas, para la nota del reporte.
    X.notaElim = (I) => `${I.eliminaciones?.length ? ` ${I.eliminaciones.length} eliminaciones entre empresas aplicadas.` : ''}${I.omitidas ? ` No se aplican ${I.omitidas} eliminaciones manuales: corresponden a organizaciones que no están completas en la selección.` : ''}`;
    X.check = (n, t) => `<label class="pc-check"><input type="checkbox" name="${n}" ${f[n] ? 'checked' : ''}> ${esc(t)}</label>`;
    X.vista = () => p.select('vista', 'Presentación', [['GRUPO', 'Integrado'], ['ORG', rot('Por organización')], ['EMP', rot('Por empresa')]]);
    // Resumido: hasta el segundo nivel. Detallado: el nivel que se elija.
    X.niv = () => (f.det ? Number(f.nivel) : 2);
    X.nivel = (xs = NIVELES, t = 'Nivel de cuentas') => (f.det ? p.select('nivel', t, xs) : '');
    X.nivT = () => (f.det ? [`Nivel ${f.nivel}`] : []);
    X.empresas = () => K.segmento(p.ctx);
    X.porOrg = () => { if (f.por) return f.por === 'ORG'; return !K.porSuc() && K.alcance(p.ctx).os > 1; };
    X.clic = (a, b) => { const otra = () => { f.por = ''; p.pintarFiltros(); p.cargar(); }; if (a === 'alcance') { if (b.dataset.v === 'CORP') { K.corporacion(); otra(); } else K.elegir(p.ctx, otra, b.dataset.v); return true; } if (a === 'por') { f.por = b.dataset.v; p.pintar(true); return true; } return false; };
    // Valores por empresa → renglones de una gráfica, por organización o por empresa.
    X.porX = (m) => { const o = new Map(), or = K.grupoDe(p.ctx), por = X.porOrg(); m.forEach((v, l) => { if (!l) return; const k = por ? or(l) : l; o.set(k, (o.get(k) || 0) + v); }); return [...o].map(([k, v]) => ({ t: por ? K.nomGrupo(p.ctx, k) : nomLoc(p.ctx, k), v })); };
    X.deX = () => rot(X.porOrg() ? 'por organización' : 'por empresa');
    X.selPor = () => `<div class="ic-por" role="group" aria-label="Agrupar las gráficas"><span>Agrupar por</span>${[['ORG', 'Organización'], ['EMP', 'Empresa']].map(([v, t]) => `<button type="button" class="boton ${X.porOrg() === (v === 'ORG') ? 'primario-sm' : 'secundario-sm'}" data-accion="por" data-v="${v}">${rot(t)}</button>`).join('')}</div>`;
    X.graficas = (gs) => `${X.selPor()}<div class="ga-cuatro">${gs.map((g) => p.caja(rot(g.t), p.graf(g.fn), g.ley || '')).join('')}</div>`;
    X.hojas = (ids, archivo, parametros, gs = []) => { const d = X.d, a = K.alcance(p.ctx), o = a.una && p.ctx.organizaciones.find((x) => x.id === a.una);
      return { ids, archivo, parametros: [a.texto, ...(d.propias ? [] : [f.det ? 'Detallado' : 'Resumido']), ...parametros, ...(f.aprobadas ? ['Solo partidas aprobadas'] : []), 'Quetzales'], grupo: { nombre: o ? o.nombre : 'Grupo corporativo', detalle: a.detalle, orgId: a.una || null }, graficas: gs.map((g) => ({ t: rot(g.t), ley: g.ley, svg: g.fn({ w: 760, h: 300 }) })) }; };
    // Una fila por empresa, con el subtotal de su organización. medidas: [{ t, m: Map(empresa → valor), tipo, de(x) }]
    X.tablaEmpresas = (titulo, medidas, { nota = '', hoja = 'Por empresa', det } = {}) => {
      const or0 = K.grupoDe(p.ctx), or = (l) => or0(l.id), base = medidas.filter((x) => x.m), ls = K.unidades(p.ctx).filter((l) => base.some((x) => abs(x.m.get(l.id) || 0) >= 0.005)), os = [...new Set(ls.map(or))], filas = [];
      const arma = (xs) => { const v = {}; medidas.forEach((x, i) => { v[i] = x.m ? suma(xs, (l) => x.m.get(l.id) || 0) : null; }); medidas.forEach((x, i) => { if (x.de) v[i] = x.de(v); }); return v; };
      os.forEach((o) => { const xs = ls.filter((l) => or(l) === o); if (os.length > 1) filas.push({ _t: 'subtotal', n: K.nomGrupo(p.ctx, o), s: `${K.cuantas(xs.map((l) => l.id))} ${K.cuantas(xs.map((l) => l.id)) === 1 ? rot('empresa') : rot('empresas')}`, v: arma(xs) }); if (os.length === 1 || xs.length > 1 || xs[0].id < 0) xs.forEach((l) => filas.push({ l: l.id, n: nomLoc(p.ctx, l.id), niv: os.length > 1 ? 1 : 0, v: arma([l]) })); });
      const t = arma(ls);
      return { titulo, hoja, filas, nota, det: det ? (r) => (r.l ? det(r.l) : null) : undefined, vacio: 'Las empresas elegidas no tienen movimiento con esos parámetros.', pie: [rot(`Total: ${K.cuantas(ls.map((l) => l.id))} empresas`), ...medidas.map((x, i) => t[i])],
        cols: [{ t: 'Empresa', tipo: 'texto', a: 48, v: (r) => r.n, h: (r) => `<span style="padding-left:${(r.niv || 0) * 14}px">${esc(r.n)}${r.s ? ` <small class="tk-tenue">${r.s}</small>` : ''}</span>` }, ...medidas.map((x, i) => ({ t: x.t, tipo: x.tipo || 'monto', a: 17, f: x.f, g: x.g, z: x.z, v: (r) => (r.v[i] == null ? null : x.tipo === 'pct' ? r.v[i] : r2(r.v[i])) }))] };
    };
    // Tabla de cuentas. filas: [{ _t, c, n, niv, m: Map(clave → valor), det }]; cols: [{ t, tiene(clave) }] además del total.
    X.tablaCuentas = ({ titulo, hoja, filas, cols, nota, base, totalT = 'Integrado', vacio }) => {
      const elim = filas.some((r) => r.m && abs(r.m.get(0) || 0) >= 0.005), val = (r, i, tiene) => { if (!r.m) return ''; r.x = r.x || new Map(); if (!r.x.has(i)) { let t = 0; r.m.forEach((v, k) => { if (!tiene || tiene(k)) t += v; }); r.x.set(i, r2(t)); } return r.x.get(i); };
      const mon = (v) => (v === '' ? '' : abs(v) < 0.005 ? '<span class="tk-tenue">—</span>' : fmt.monto(v)), c1 = (t, i, tiene, e = {}) => ({ t, tipo: 'monto', a: 17, v: (r) => val(r, i, tiene), h: (r, v) => mon(v), ...e });
      return { titulo, hoja, filas, nota, clase: 'ga-conso', det: (r) => r.det || null, vacio: vacio || 'Las empresas elegidas no tienen movimientos contables con esos parámetros.',
        cols: [{ t: 'Cuenta', tipo: 'texto', a: 13, v: (r) => r.c || '', h: (r) => esc(r.c || '') }, { t: 'Nombre', tipo: 'texto', a: 48, v: (r) => r.n, h: (r) => `<span style="padding-left:${Math.max(0, (r.niv || 1) - 2) * 12}px">${esc(r.n)}</span>`, x: (r) => `${' '.repeat(Math.max(0, (r.niv || 1) - 2) * 3)}${r.n}` },
          ...cols.map((c, i) => c1(c.t, `c${i}`, c.tiene, { g: 'v' })), ...(elim ? [c1('Suma', 's', (k) => k !== 0, { g: 'c' }), c1('Eliminación', 'e', (k) => k === 0, { g: 'o' })] : []), c1(totalT, 't', null, { g: 'u', f: 1 }),
          ...(base ? [{ t: base.t, tipo: 'pct', a: 10, z: 1, v: (r) => (r.m && base.v(r) ? r2((val(r, 't') * 100) / base.v(r)) : null), h: (r, v) => (v == null ? '' : pct(v)) }] : [])] };
    };
    X.colsLoc = (con, filasT, todas) => K.columnas(p.ctx, f.vista, con, (ls) => suma(filasT, (m) => { let t = 0; m.forEach((v, l) => { if (ls.has(l)) t += abs(v); }); return t; }), todas).map((c) => ({ t: c.t, tiene: (k) => c.locs.has(k) }));
    X.notaCols = () => (f.vista === 'GRUPO' ? 'Presiona una cuenta para ver cuánto aporta cada empresa y sus partidas.' : 'En pantalla van las columnas de mayor valor; en Excel salen todas. Presiona una cuenta para ver cada empresa.');
    // Renglones de una clase hasta un nivel.
    X.filasClase = (I, cl, niv, medida, op = {}) => { const out = [], c = I.clase(cl), k = op.k || 0; I.bajar(c, niv, (n) => { if (n.niv === 1) return; const m = op.valores ? op.valores(n) : valores(n, medida, k); if (hay(m)) out.push({ _t: n.niv === 2 && niv > 2 ? 'subtotal' : '', c: n.cod, n: n.nom, niv: n.niv, m, det: op.det ? op.det(n) : null }); }); return out.length ? [{ _t: 'grupo', c: '', n: c.nom }, ...out] : []; };
    // Balance general: renglones y totales. El resultado sin cerrar completa el patrimonio.
    X.balance = (I, niv, { k = 0, desde, hasta, detalle = true } = {}) => {
      const sub = `Al ${p.dia(hasta)}`, det = detalle ? (n) => K.detNodo(p.ctx, I, n, M.fin, { k, sub, desde, hasta, aprob: f.aprobadas }) : null, t = (cl) => valores(I.clase(cl), M.fin, k), ej = sumar(...RES.map((c) => valores(I.clase(c), M.mov, k, -1))), an = sumar(...RES.map((c) => valores(I.clase(c), M.ini, k, -1)));
      const A = t('A'), P = t('P'), T0 = t('T'), T = sumar(T0, ej, an), PT = sumar(P, T), filas = [], dm = (n, m) => (detalle ? K.detEmpresas(p.ctx, n, m, sub) : null), tot = (n, m) => filas.push({ _t: 'total', n, m, det: dm(n, m) });
      filas.push(...X.filasClase(I, 'A', niv, M.fin, { k, det })); tot('TOTAL ACTIVO', A); filas.push(...X.filasClase(I, 'P', niv, M.fin, { k, det })); tot('TOTAL PASIVO', P);
      const fp = X.filasClase(I, 'T', niv, M.fin, { k, det }); filas.push(...(fp.length ? fp : [{ _t: 'grupo', n: 'PATRIMONIO' }])); if (hay(an)) filas.push({ n: 'Resultados de ejercicios anteriores no cerrados', niv: 2, m: an, det: dm('Resultados de ejercicios anteriores no cerrados', an) }); filas.push({ n: `Resultado del ejercicio ${hasta.slice(0, 4)}`, niv: 2, m: ej, det: dm('Resultado del ejercicio', ej) });
      tot('TOTAL PATRIMONIO', T); tot('TOTAL PASIVO Y PATRIMONIO', PT); return { filas, A, P, T, PT, ej, an, dif: r2(total(A) - total(PT)) };
    };
    // Estado de resultados: renglones y totales. valoresDe(nodo) cambia la medida (por mes o por centro de costo).
    X.resultados = (I, niv, { valoresDe, det, dm = () => null } = {}) => {
      const val = valoresDe || ((n) => valores(n, M.res)), g = {}; RES.forEach((c) => { g[c] = val(I.clase(c)); }); const filas = [], tot = (n, m) => filas.push({ _t: 'total', n, m, det: dm(n, m) });
      const B = sumar(g.I, menos(g.C)), O = sumar(B, menos(g.G)), N = sumar(O, g.OI, menos(g.OG), g.O), pon = (cl) => { const xs = X.filasClase(I, cl, niv, null, { valores: val, det }); if (xs.length) { filas.push(...xs); tot(`TOTAL ${K.CL[cl][0]}`, g[cl]); } };
      pon('I'); pon('C'); if (hay(g.C)) tot('UTILIDAD BRUTA', B); pon('G'); if (hay(sumar(g.OI, g.OG, g.O))) tot('UTILIDAD DE OPERACIÓN', O); pon('OI'); pon('OG'); pon('O'); tot(total(N) < 0 ? 'PÉRDIDA NETA DEL PERÍODO' : 'UTILIDAD NETA DEL PERÍODO', N);
      return { filas, g, B, O, N, egresos: sumar(g.C, g.G, g.OG), ingresos: sumar(g.I, g.OI) };
    };
    // Por mes: Map('aaaa-mm' → valor) de un nodo.
    // Lo eliminado entre empresas no tiene mes: va en la clave 0, la columna «Eliminación».
    X.elimDe = (n, conCierre, k = 0, s = n.nat) => { const a = n.v[k]?.get(0); return a ? s * (conCierre ? M.mov(a) : M.res(a)) : 0; };
    X.porMes = (n, conCierre, k = 0, s = n.nat) => { const o = new Map(); (n.m[k] || new Map()).forEach((a, x) => { const mes = x.split('|')[1]; o.set(mes, (o.get(mes) || 0) + s * (conCierre ? a[0] - a[1] : a[2])); }); return o; };
    X.partes = (I, cl, fn, k = 0) => I.clase(cl).hijos.map((n) => ({ t: n.nom, v: total(valores(n, fn, k)) }));
    X.nUni = () => K.cuantas(K.unidades(p.ctx).map((u) => u.id));
    X.kEmp = (I) => [K.porSuc() ? 'ti-map-pin' : 'ti-buildings', 'Empresas con movimiento', `${K.cuantas(I.locs())} de ${X.nUni()}`, `${K.alcance(p.ctx).os} ${K.alcance(p.ctx).os === 1 ? 'organización' : 'organizaciones'}`];
    X.sinDatos = '<p class="vacio">Las empresas elegidas no tienen partidas contables con esos parámetros.</p>';
    return X;
  }
  // Todas se ven igual: resumido, detallado, por empresa (o por sucursal) y gráficas. La primera tabla de cada pantalla sirve para las dos primeras vistas: f.det dice cuál se leyó.
  function vestir(p, d) {
    const f = p.f, main = d.tabs[0].id, vista = d.vista, cargar = d.cargar, kpis = d.kpis, nota = d.nota, ti = { empresas: () => (K.porSuc() ? 'ti-map-pin' : 'ti-buildings') };
    const T = Object.fromEntries(Object.entries(d.tablas).map(([k, fn]) => [k, (...a) => { const t = fn(...a); return { ...t, titulo: rot(t.titulo), hoja: rot(t.hoja), nota: rot(t.nota), vacio: rot(t.vacio), cols: t.cols.map((c) => ({ ...c, t: rot(c.t) })) }; }]));
    if (!d.propias) T.resumen = T[main];
    return { ...d, tablas: T,
      tabs: () => (d.propias ? d.tabs : [tab('resumen', 'Resumido', 'ti-list'), tab(main, 'Detallado', 'ti-list-details'), tab('empresas', 'Por empresa', 'ti-buildings'), tab('graficas', 'Gráficas', 'ti-chart-bar')]).map((t) => ({ ...t, texto: rot(t.texto), icono: ti[t.id]?.() || t.icono })),
      cambiaTab: (t) => { if (d.propias || (t !== main && t !== 'resumen') || f.det === (t === main)) return false; f.det = t === main; return true; },
      async cargar() { if (await K.preparar(p.sb)) p.pintarFiltros(); await cargar(); }, vista,
      kpis: () => kpis().map(([i, t, v, s, det]) => [i, rot(t), v, rot(s), det]),
      nota: () => `${nota()}${K.porSuc() && K.unidades(p.ctx).some((u) => u.id > 0) ? ' · Lo que no indica sucursal va aparte' : ''}` };
  }
  const pantalla = (id, titulo, icono, espera, def) => { window.PANTALLAS[id] = (cont) => G.pantalla(cont, { titulo, icono, grupo: 'Contabilidad · Integración corporativa', modulo: 'contabilidad', clase: 'ic-pantalla', script: '709 (integración corporativa por sucursal)', espera }, (p) => { const d = def(p); p.X.d = d; return vestir(p, d); }); };
  const kCuadre = (dif) => ['ti-checks', 'Cuadre', abs(dif) < 0.01 ? 'Cuadra' : Q(dif), abs(dif) < 0.01 ? 'Activo = pasivo + patrimonio' : K.porSuc() ? 'Se compensa con otra sucursal' : 'Partidas descuadradas por revisar'];
  const lineaMes = (t, ms, series) => (o) => (ms.length > 1 ? G.lineas(t, ms.map(mesTxt), series.map((s) => ({ ...s, valores: ms.map((m) => r2(s.m.get(m) || 0)) })), o) : G.columnas(t, ms.map(mesTxt), series.map((s) => ({ ...s, valores: ms.map((m) => r2(s.m.get(m) || 0)) })), o));
  const mesesDe = (desde, hasta) => { const xs = []; let [a, m] = desde.slice(0, 7).split('-').map(Number); const fin = hasta.slice(0, 7); for (let i = 0; i < 240; i += 1) { const k = `${a}-${String(m).padStart(2, '0')}`; if (k > fin) break; xs.push(k); m += 1; if (m > 12) { m = 1; a += 1; } } return xs; };

  // ===================== Balance general =====================
  pantalla('ic-balance', 'Balance general corporativo', 'ti-building-bank', 'Integrando los balances de las empresas…', (p) => {
    const f = p.f, X = comun(p, { fecha: p.hoy, nivel: '4' }); let I, R;
    const gs = () => { const por = X.deX(), xs = X.porX(R.A).sort((a, b) => b.v - a.v).slice(0, 6).map((x) => x.t), val = (m) => { const o = new Map(X.porX(m).map((x) => [x.t, x.v])); return xs.map((t) => r2(o.get(t) || 0)); }, S = [{ nombre: 'Activo', color: C.azul, valores: val(R.A) }, { nombre: 'Pasivo', color: C.naranja, valores: val(R.P) }, { nombre: 'Patrimonio', color: C.verde, valores: val(R.T) }];
      return [{ t: `Activo ${por}`, fn: (o) => K.barras('Activo', X.porX(R.A), o) }, { t: `Estructura financiera ${por} (seis mayores)`, ley: G.leyenda(S), fn: (o) => G.columnas('Estructura financiera', xs.map((t) => t.split(' ')[0]), S, o) }, { t: 'Composición del activo', fn: (o) => K.anillo('Composición del activo', I.clase('A').hijos.flatMap((n) => (n.hijos.length ? n.hijos : [n])).map((n) => ({ t: n.nom, v: total(valores(n, M.fin)) })), o) }, { t: `Patrimonio ${por}`, fn: (o) => K.barras('Patrimonio', X.porX(R.T), o, { color: C.verde }) }]; };
    return {
      filtros: () => p.fecha('fecha', 'Al (fecha de corte)', p.hoy) + X.nivel() + X.vista() + (K.porSuc() ? '' : X.check('elim', 'Eliminaciones')) + X.check('aprobadas', 'Solo aprobadas'), acciones: X.empresas,
      async cargar() { const D = await X.saldos(ini(f.fecha), f.fecha); I = X.integrar().agregar(D); I.eliminaciones = []; if (f.elim) I.eliminar(D); R = X.balance(I, X.niv(), { desde: ini(f.fecha), hasta: f.fecha }); },
      tabs: [tab('balance', 'Balance general', 'ti-scale'), tab('empresas', 'Por empresa', 'ti-buildings'), tab('graficas', 'Gráficas', 'ti-chart-bar')], nota: () => `${K.alcance(p.ctx).texto} · al ${p.dia(f.fecha)}`,
      kpis: () => [X.kEmp(I), ['ti-building-bank', 'Activo', Q(total(R.A)), 'Lo que tiene el grupo', K.detEmpresas(p.ctx, 'Activo', R.A)], ['ti-credit-card', 'Pasivo', Q(total(R.P)), `${pct(div(total(R.P) * 100, total(R.A)))} del activo`, K.detEmpresas(p.ctx, 'Pasivo', R.P)], ['ti-pig-money', 'Patrimonio', Q(total(R.T)), 'Incluye los resultados sin cerrar', K.detEmpresas(p.ctx, 'Patrimonio', R.T)], ['ti-chart-line', 'Resultado del ejercicio', Q(total(R.ej)), f.fecha.slice(0, 4), K.detEmpresas(p.ctx, 'Resultado del ejercicio', R.ej)], kCuadre(R.dif)],
      vista: (t) => (t === 'graficas' ? X.graficas(gs()) : p.hueco(t)), clic: X.clic,
      tablas: {
        balance: (todo, fo) => X.tablaCuentas({ titulo: 'Balance general', hoja: 'Balance', filas: R.filas.map((r) => ({ ...r })), cols: X.colsLoc(I.locs(), [R.A, R.P], fo === 'EXCEL'), base: f.vista === 'GRUPO' ? { t: '% del activo', v: () => total(R.A) } : null, nota: `${X.notaCols()}${X.notaElim(I)}` }),
        empresas: () => X.tablaEmpresas('Balance por empresa', [{ t: 'Activo', m: R.A }, { t: 'Pasivo', m: R.P }, { t: 'Patrimonio', m: R.T }, { t: 'Resultado del ejercicio', m: R.ej }, { t: 'Diferencia', m: sumar(R.A, menos(R.PT)) }, { t: 'Endeudamiento', tipo: 'pct', z: 1, de: (v) => div(v[1] * 100, v[0]) }], { nota: K.porSuc() ? 'La diferencia es la parte de las partidas que se contabilizó en otra sucursal o sin sucursal; entre todas se compensa.' : 'El patrimonio incluye los resultados sin cerrar. La diferencia señala las empresas con partidas descuadradas.' })
      },
      hojas: () => X.hojas(['balance', 'empresas'], `Balance_corporativo_${f.fecha}`, [`Al ${p.dia(f.fecha)}`, ...X.nivT()], gs())
    };
  });

  // ===================== Estado de resultados =====================
  pantalla('ic-resultados', 'Estado de resultados corporativo', 'ti-chart-line', 'Integrando los resultados de las empresas…', (p) => {
    const f = p.f, X = comun(p, { desde: ini(p.hoy), fecha: p.hoy, nivel: '4', modo: 'PERIODO', cierre: false }); let I, R, RM;
    const med = () => (f.cierre ? M.mov : M.res), meses = () => mesesDe(f.desde, f.fecha);
    const mesK = () => { const g = (cl) => X.porMes(I.clase(cl), f.cierre), ing = sumar(g('I'), g('OI')), eg = sumar(g('C'), g('G'), g('OG')); return { ing, eg, res: sumar(ing, menos(eg), g('O')) }; };
    const gs = () => { const m = mesK(), S = [{ nombre: 'Ingresos', color: C.azul, m: m.ing }, { nombre: 'Costos y gastos', color: C.naranja, m: m.eg }, { nombre: 'Resultado', color: C.verde, m: m.res }], T = (x) => total(x), por = X.deX();
      return [{ t: 'De los ingresos al resultado', fn: (o) => K.cascada('De los ingresos al resultado', [{ t: 'Ingresos', v: T(R.g.I), tot: 1 }, { t: 'Costos', v: -T(R.g.C) }, { t: 'Gastos', v: -T(R.g.G) }, { t: 'Otros ingresos', v: T(R.g.OI) }, { t: 'Otros gastos', v: -T(R.g.OG) }, ...(abs(T(R.g.O)) >= 0.005 ? [{ t: 'Ajenas y de orden', v: T(R.g.O) }] : []), { t: 'Resultado', v: T(R.N), tot: 1 }], o) }, { t: `Resultado ${por}`, fn: (o) => K.barras('Resultado', X.porX(R.N), o, { color: C.verde }) }, { t: 'Ingresos, egresos y resultado por mes', ley: G.leyenda(S), fn: lineaMes('Ingresos, egresos y resultado por mes', meses().slice(-24), S) }, { t: 'Composición de los gastos', fn: (o) => K.anillo('Composición de los gastos', X.partes(I, 'G', med()), o) }]; };
    return {
      filtros: () => p.fecha('desde', 'Desde') + p.fecha('fecha', 'Al', p.hoy) + X.nivel() + p.select('modo', 'Vista', [['PERIODO', 'Período completo'], ['MENSUAL', 'Mes por mes']]) + (f.modo === 'MENSUAL' ? '' : X.vista()) + X.check('cierre', 'Incluir cierre') + X.check('aprobadas', 'Solo aprobadas'), acciones: X.empresas,
      async cargar() {
        if (f.desde > f.fecha) f.desde = ini(f.fecha); const D = await X.saldos(f.desde, f.fecha, true), sub = `Del ${p.dia(f.desde)} al ${p.dia(f.fecha)}`; I = X.integrar().agregar(D); if (f.elim) I.eliminar(D);
        const det = (n) => K.detNodo(p.ctx, I, n, med(), { sub, desde: f.desde, hasta: f.fecha, aprob: f.aprobadas }); R = X.resultados(I, X.niv(), { valoresDe: (n) => valores(n, med()), det, dm: (n, m) => K.detEmpresas(p.ctx, n, m, sub) });
        RM = f.modo === 'MENSUAL' ? X.resultados(I, X.niv(), { valoresDe: (n) => { const o = X.porMes(n, f.cierre), e = X.elimDe(n, f.cierre); if (e) o.set(0, e); return o; }, det }) : null;
      },
      tabs: [tab('resultados', 'Estado de resultados', 'ti-chart-line'), tab('empresas', 'Por empresa', 'ti-buildings'), tab('graficas', 'Gráficas', 'ti-chart-bar')], nota: () => `${K.alcance(p.ctx).texto} · del ${p.dia(f.desde)} al ${p.dia(f.fecha)}`,
      kpis: () => { const d = (t, m) => K.detEmpresas(p.ctx, t, m), n = total(R.N), i = total(R.ingresos); return [X.kEmp(I), ['ti-cash', 'Ingresos', Q(i), 'Incluye otros ingresos', d('Ingresos', R.ingresos)], ['ti-shopping-cart', 'Costos', Q(total(R.g.C)), `${pct(div(total(R.g.C) * 100, i))} de los ingresos`, d('Costos', R.g.C)], ['ti-receipt', 'Gastos', Q(total(R.g.G) + total(R.g.OG)), `${pct(div((total(R.g.G) + total(R.g.OG)) * 100, i))} de los ingresos`, d('Gastos', sumar(R.g.G, R.g.OG))], ['ti-chart-line', n < 0 ? 'Pérdida neta' : 'Utilidad neta', Q(n), `${pct(div(n * 100, i))} de los ingresos`, d('Resultado', R.N)], ['ti-trending-down', 'Empresas con pérdida', String(K.cuantas([...R.N].filter(([l, v]) => l && v < -0.005).map(([l]) => l))), 'En el período', d('Empresas con pérdida', new Map([...R.N].filter(([l, v]) => l && v < -0.005)))]]; },
      vista: (t) => (t === 'graficas' ? X.graficas(gs()) : p.hueco(t)), clic: X.clic,
      tablas: {
        resultados: (todo, fo) => { if (RM) { const ms = meses(), u = fo === 'EXCEL' ? ms : ms.slice(-12), a = ms.length > u.length; return X.tablaCuentas({ titulo: 'Estado de resultados por mes', hoja: 'Resultados', filas: RM.filas.map((r) => ({ ...r })), cols: [...(a ? [{ t: 'Meses anteriores', tiene: (k) => k < u[0] }] : []), ...u.map((m) => ({ t: mesTxt(m), tiene: (k) => k === m }))], totalT: 'Total', nota: `Presiona una cuenta para ver cuánto aporta cada empresa.${X.notaElim(I)}` }); }
          return X.tablaCuentas({ titulo: 'Estado de resultados', hoja: 'Resultados', filas: R.filas.map((r) => ({ ...r })), cols: X.colsLoc(I.locs(), [R.ingresos, R.egresos], fo === 'EXCEL'), base: f.vista === 'GRUPO' ? { t: '% de los ingresos', v: () => total(R.g.I) || total(R.ingresos) } : null, nota: `${X.notaCols()}${X.notaElim(I)}` }); },
        empresas: () => X.tablaEmpresas('Resultados por empresa', [{ t: 'Ingresos', m: R.ingresos }, { t: 'Costos', m: R.g.C }, { t: 'Gastos', m: sumar(R.g.G, R.g.OG) }, { t: 'Ajenas y de orden', m: R.g.O }, { t: 'Resultado', m: R.N, f: 1 }, { t: 'Margen', tipo: 'pct', de: (v) => div(v[4] * 100, v[0]) }], { nota: 'Los ingresos y los gastos incluyen los financieros y otros.' })
      },
      hojas: () => X.hojas(['resultados', 'empresas'], `Resultados_corporativo_${f.fecha}`, [`Del ${p.dia(f.desde)} al ${p.dia(f.fecha)}`, ...X.nivT(), ...(f.cierre ? ['Incluye la partida de cierre'] : [])], gs())
    };
  });

  // ===================== Cambios en el patrimonio =====================
  pantalla('ic-patrimonio', 'Estado de cambios en el patrimonio corporativo', 'ti-pig-money', 'Integrando el patrimonio de las empresas…', (p) => {
    const f = p.f, X = comun(p, { desde: ini(p.hoy), fecha: p.hoy }); let I, F, comp, mE, mU;
    const CON = [['Resultado del período', (a, e) => (e ? M.mov(a) - M.cie(a) - M.dist(a) : 0)], ['Cierre de resultados del ejercicio', (a) => M.cie(a)], ['Reserva legal y traslado de resultados', (a) => M.dist(a)], ['Aportes, dividendos y otros movimientos', (a, e) => (e ? 0 : M.mov(a) - M.cie(a) - M.dist(a))]];
    const gs = () => { const por = X.deX(); return [{ t: 'Del patrimonio inicial al final', fn: (o) => K.cascada('Del patrimonio inicial al final', [{ t: 'Saldo inicial', v: total(mE.ini), tot: 1 }, { t: 'Resultado del período', v: total(mE.m[0]) }, { t: 'Cierre y reservas', v: total(mE.m[1]) + total(mE.m[2]) }, { t: 'Aportes y otros', v: total(mE.m[3]) }, { t: 'Saldo final', v: total(mE.fin), tot: 1 }], o) }, { t: `Patrimonio final ${por}`, fn: (o) => K.barras('Patrimonio final', X.porX(mE.fin), o, { color: C.verde }) }, { t: 'Componentes del patrimonio', fn: (o) => K.barras('Componentes del patrimonio', comp.map((c, i) => ({ t: c.t, v: F.at(-1).v[i] })), o) }, { t: `Resultado del período ${por}`, fn: (o) => K.barras('Resultado del período', X.porX(mE.m[0]), o) }]; };
    return {
      filtros: () => p.fecha('desde', 'Desde') + p.fecha('fecha', 'Al', p.hoy) + X.check('aprobadas', 'Solo aprobadas'), acciones: X.empresas,
      async cargar() {
        const D = await X.saldos(f.desde, f.fecha); I = X.integrar().agregar(D); const T = I.clase('T').hijos.filter((n) => hay(valores(n, M.ini)) || hay(valores(n, M.fin)) || hay(valores(n, M.mov))), peso = (n) => abs(total(valores(n, M.ini))) + abs(total(valores(n, M.fin))), top = new Set([...T].sort((a, b) => peso(b) - peso(a)).slice(0, T.length > 7 ? 6 : 7)), re = RES.map((c) => I.clase(c));
        comp = [...T.filter((n) => top.has(n)).map((n) => ({ t: n.nom, ns: [n] })), ...(T.length > top.size ? [{ t: `Otras cuentas (${T.length - top.size})`, ns: T.filter((n) => !top.has(n)) }] : []), { t: 'Resultados sin cerrar', ns: re, e: 1 }];
        const m = (c, fn) => sumar(...c.ns.map((n) => valores(n, (a) => fn(a, c.e), 0, -1))), fila = (t, fn, _t) => { const ms = comp.map((c) => m(c, fn)); return { n: t, _t, v: ms.map(total), m: sumar(...ms) }; };
        mU = (u) => { const deU = (t, fn, _t) => ({ n: t, _t, v: comp.map((c) => m(c, fn).get(u) || 0) }); return [deU(`Saldo al ${p.dia(f.desde)}`, M.ini, 'subtotal'), ...CON.map(([t, fn]) => deU(t, fn)), deU(`Saldo al ${p.dia(f.fecha)}`, M.fin, 'subtotal')]; };
        F = [fila(`Saldo al ${p.dia(f.desde)}`, M.ini, 'subtotal'), ...CON.map(([t, fn]) => fila(t, fn)), fila(`Saldo al ${p.dia(f.fecha)}`, M.fin, 'total')]; mE = { ini: F[0].m, m: F.slice(1, 5).map((x) => x.m), fin: F[5].m };
      },
      tabs: [tab('patrimonio', 'Cambios en el patrimonio', 'ti-pig-money'), tab('empresas', 'Por empresa', 'ti-buildings'), tab('graficas', 'Gráficas', 'ti-chart-bar')], nota: () => `${K.alcance(p.ctx).texto} · del ${p.dia(f.desde)} al ${p.dia(f.fecha)}`,
      kpis: () => [X.kEmp(I), ['ti-flag', 'Patrimonio inicial', Q(total(mE.ini)), `Al ${p.dia(f.desde)}`, K.detEmpresas(p.ctx, 'Patrimonio inicial', mE.ini)], ['ti-chart-line', 'Resultado del período', Q(total(mE.m[0])), 'Sin la partida de cierre', K.detEmpresas(p.ctx, 'Resultado del período', mE.m[0])], ['ti-arrows-exchange', 'Aportes y otros', Q(total(mE.m[3])), 'Aportes, dividendos y ajustes', K.detEmpresas(p.ctx, 'Aportes, dividendos y otros movimientos', mE.m[3])], ['ti-pig-money', 'Patrimonio final', Q(total(mE.fin)), `Al ${p.dia(f.fecha)}`, K.detEmpresas(p.ctx, 'Patrimonio final', mE.fin)], ['ti-percentage', 'Variación', pct(div((total(mE.fin) - total(mE.ini)) * 100, abs(total(mE.ini)))), 'Sobre el patrimonio inicial']],
      vista: (t) => (t === 'graficas' ? X.graficas(gs()) : p.hueco(t)), clic: X.clic,
      tablas: {
        patrimonio: () => ({ titulo: 'Estado de cambios en el patrimonio', hoja: 'Patrimonio', clase: f.det ? 'ga-conso' : '', filas: f.det ? [...K.unidades(p.ctx).flatMap((u) => { const xs = mU(u.id); return xs.some((r) => r.v.some((v) => abs(v) >= 0.005)) ? [{ _t: 'grupo', n: nomLoc(p.ctx, u.id) }, ...xs] : []; }), { _t: 'grupo', n: 'TOTAL INTEGRADO' }, ...F] : F, det: (r) => (r.m ? K.detEmpresas(p.ctx, r.n, r.m) : null), nota: f.det ? 'Cada empresa con sus movimientos; al final, la suma de todas.' : 'Presiona un concepto para ver cuánto corresponde a cada empresa.', cols: [{ t: 'Concepto', tipo: 'texto', a: 44, v: (r) => r.n }, ...comp.map((c, i) => ({ t: c.t, tipo: 'monto', a: 18, g: 'v', v: (r) => (r.v ? r2(r.v[i]) : ''), h: (r, v) => (v === '' ? '' : fmt.monto(v)) })), { t: 'Total patrimonio', tipo: 'monto', a: 18, g: 'u', f: 1, v: (r) => (r.v ? r2(suma(r.v, (x) => x)) : ''), h: (r, v) => (v === '' ? '' : fmt.monto(v)) }] }),
        empresas: () => X.tablaEmpresas('Cambios en el patrimonio por empresa', [{ t: 'Saldo inicial', m: mE.ini }, ...CON.map(([t], i) => ({ t, m: mE.m[i] })), { t: 'Saldo final', m: mE.fin, f: 1 }])
      },
      hojas: () => X.hojas(['patrimonio', 'empresas'], `Patrimonio_corporativo_${f.fecha}`, [`Del ${p.dia(f.desde)} al ${p.dia(f.fecha)}`], gs())
    };
  });

  // ---------- Partes del balance para el flujo de efectivo y los indicadores ----------
  // Cada cuenta de segundo nivel que agrupa se abre en las de tercero. t: corriente | no | efectivo.
  const ES_EFE = (n) => /\b(CAJAS?|BANCOS?|EFECTIVO|DISPONIB)/.test(K.norm(n)) && !/COBRAR|PAGAR|PRESTAMO|CREDITO|INVERSION|OBLIGACION/.test(K.norm(n)), ES_COR = (n) => { const x = K.norm(n); return !/NO CORRIENTE|LARGO PLAZO/.test(x) && /CORRIENTE|CIRCULANTE|CORTO PLAZO/.test(x); };
  function unidades(I, cl) {
    const out = [], c = I.clase(cl);
    c.hijos.forEach((h) => { const cor = ES_COR(h.nom), pon = (n, val, raw = n.v[0] || new Map()) => out.push({ n, val, raw, cor, efe: cl === 'A' && (ES_EFE(n.nom) || ES_EFE(h.nom)) }); if (!h.hijos.length) return pon(h, (fn) => valores(h, fn)); h.hijos.forEach((n) => pon(n, (fn) => valores(n, fn))); if (h.o[0]) pon({ ...h, v: [h.o[0]], hijos: [] }, (fn) => new Map([...h.o[0]].map(([l, a]) => [l, h.nat * fn(a)])), h.o[0]); });
    return out;
  }

  // ===================== Flujo de efectivo =====================
  pantalla('ic-flujo', 'Estado de flujo de efectivo corporativo', 'ti-arrows-exchange-2', 'Integrando el flujo de efectivo de las empresas…', (p) => {
    const f = p.f, X = comun(p, { desde: ini(p.hoy), fecha: p.hoy, vista: 'GRUPO' }); let I, R; const var_ = (a) => -(M.mov(a) - M.cie(a));
    const gs = () => { const por = X.deX(); return [{ t: 'Del efectivo inicial al final', fn: (o) => K.cascada('Del efectivo inicial al final', [{ t: 'Efectivo inicial', v: total(R.ei), tot: 1 }, { t: 'Operación', v: total(R.op) }, { t: 'Inversión', v: total(R.inv) }, { t: 'Financiamiento', v: total(R.fin) }, { t: 'Efectivo final', v: total(R.ef), tot: 1 }], o) }, { t: `Efectivo de operación ${por}`, fn: (o) => K.barras('Efectivo de operación', X.porX(R.op), o, { color: C.verde }) }, { t: `Efectivo final ${por}`, fn: (o) => K.barras('Efectivo final', X.porX(R.ef), o) }, { t: `Variación del efectivo ${por}`, fn: (o) => K.barras('Variación del efectivo', X.porX(R.neto), o) }]; };
    return {
      filtros: () => p.fecha('desde', 'Desde') + p.fecha('fecha', 'Al', p.hoy) + X.vista() + X.check('aprobadas', 'Solo aprobadas'), acciones: X.empresas,
      async cargar() {
        const D = await X.saldos(f.desde, f.fecha); I = X.integrar().agregar(D); const sub = `Del ${p.dia(f.desde)} al ${p.dia(f.fecha)}`, A = unidades(I, 'A'), P = unidades(I, 'P'), T = I.clase('T').hijos.map((n) => ({ n, raw: n.v[0] || new Map(), val: (fn) => valores(n, fn) })), efe = A.filter((x) => x.efe), filas = [], dm = (n, m) => K.detEmpresas(p.ctx, n, m, sub);
        // Las cuentas del mismo nombre de distintos grupos van en un solo renglón, con el detalle de todas.
        const junta = (xs) => { const o = new Map(); xs.forEach((x) => { const q = `${x.n.nat}|${K.norm(x.n.nom)}`, y = o.get(q); if (y) y.push(x); else o.set(q, [x]); }); return [...o.values()].map((ys) => { if (ys.length === 1) return ys[0]; const v = new Map(); ys.forEach((y) => y.raw.forEach((a, l) => { const b = v.get(l); v.set(l, b ? b.map((z, i) => z + a[i]) : [...a]); })); const n = { cod: ys[0].n.cod, nom: ys[0].n.nom, nat: ys[0].n.nat, v: [v], o: [], ids: new Set(), hijos: ys.map((y) => y.n) }; return { n, val: (fn) => valores(n, fn) }; }); };
        const nat = (x) => x.n.nat, bloque = (t, xs, extra) => { const ms = junta(xs).map((x) => { const m = x.val(var_); return { x, m: nat(x) === 1 ? m : menos(m) }; }).filter((z) => hay(z.m)).sort((a, b) => abs(total(b.m)) - abs(total(a.m))), ini0 = extra ? [{ n: extra[0], niv: 3, m: extra[1], det: dm(...extra) }] : [], tot = sumar(...ini0.map((z) => z.m), ...ms.map((z) => z.m)); filas.push({ _t: 'grupo', n: `ACTIVIDADES DE ${t}` }, ...ini0, ...ms.map((z) => ({ c: z.x.n.cod, n: z.x.n.nom, niv: 3, m: z.m, det: K.detNodo(p.ctx, I, z.x.n, var_, { sub, desde: f.desde, hasta: f.fecha, aprob: f.aprobadas, nat: 1 }) })), { _t: 'total', n: `Efectivo neto de actividades de ${t.toLowerCase()}`, m: tot, det: dm(`Efectivo de ${t.toLowerCase()}`, tot) }); return tot; };
        const res = sumar(...RES.map((c) => valores(I.clase(c), M.res, 0, -1)));
        const op = bloque('OPERACIÓN', [...A.filter((x) => !x.efe && x.cor), ...P.filter((x) => x.cor)], ['Resultado del período', res]), inv = bloque('INVERSIÓN', A.filter((x) => !x.efe && !x.cor)), fin = bloque('FINANCIAMIENTO', [...P.filter((x) => !x.cor), ...T]);
        const neto = sumar(op, inv, fin), ei = sumar(...efe.map((x) => x.val(M.ini))), ef = sumar(...efe.map((x) => x.val(M.fin))), calc = sumar(ei, neto); filas.push({ _t: 'total', n: 'AUMENTO (DISMINUCIÓN) NETO DEL EFECTIVO', m: neto, det: dm('Variación neta del efectivo', neto) }, { n: 'Efectivo al inicio del período', niv: 2, m: ei, det: dm('Efectivo al inicio del período', ei) }, { _t: 'total', n: 'EFECTIVO AL FINAL DEL PERÍODO', m: calc, det: dm('Efectivo al final del período', calc) });
        R = { filas, op, inv, fin, neto, ei, ef, res, dif: r2(total(ef) - total(calc)), md: sumar(ef, menos(calc)) };
      },
      tabs: [tab('flujo', 'Flujo de efectivo', 'ti-arrows-exchange-2'), tab('empresas', 'Por empresa', 'ti-buildings'), tab('graficas', 'Gráficas', 'ti-chart-bar')], nota: () => `NIC 7, método indirecto · ${K.alcance(p.ctx).texto}`,
      kpis: () => { const d = (t, m) => K.detEmpresas(p.ctx, t, m); return [X.kEmp(I), ['ti-settings', 'Operación', Q(total(R.op)), 'Resultado y capital de trabajo', d('Operación', R.op)], ['ti-building-factory-2', 'Inversión', Q(total(R.inv)), 'Activos no corrientes', d('Inversión', R.inv)], ['ti-building-bank', 'Financiamiento', Q(total(R.fin)), 'Deuda a largo plazo y patrimonio', d('Financiamiento', R.fin)], ['ti-wallet', 'Efectivo final', Q(total(R.ef)), `Inicial: ${Q(total(R.ei))}`, d('Efectivo final', R.ef)], ['ti-checks', 'Comprobación', abs(R.dif) < 0.01 ? 'Cuadra' : Q(R.dif), 'Contra caja y bancos', d('Diferencia por empresa', R.md)]]; },
      vista: (t) => (t === 'graficas' ? X.graficas(gs()) : p.hueco(t)), clic: X.clic,
      tablas: { flujo: (todo, fo) => X.tablaCuentas({ titulo: 'Estado de flujo de efectivo', hoja: 'Flujo', filas: R.filas.filter((r) => f.det || r._t === 'total' || r.niv === 2).map((r) => ({ ...r })), cols: X.colsLoc(I.locs(), [R.op, R.inv, R.fin], fo === 'EXCEL'), nota: 'Un aumento de activo es salida de efectivo; un aumento de pasivo, entrada.' }), empresas: () => X.tablaEmpresas('Flujo de efectivo por empresa', [{ t: 'Efectivo inicial', m: R.ei }, { t: 'Operación', m: R.op }, { t: 'Inversión', m: R.inv }, { t: 'Financiamiento', m: R.fin }, { t: 'Variación', m: R.neto }, { t: 'Efectivo final', m: R.ef, f: 1 }]) },
      hojas: () => X.hojas(['flujo', 'empresas'], `Flujo_corporativo_${f.fecha}`, [`Del ${p.dia(f.desde)} al ${p.dia(f.fecha)}`, 'NIC 7, método indirecto'], gs())
    };
  });

  // ===================== Comparativos =====================
  pantalla('ic-comparativos', 'Estados financieros comparativos corporativos', 'ti-arrows-diff', 'Leyendo los años que se comparan…', (p) => {
    const ant = (d, n = 1) => `${Number(d.slice(0, 4)) - n}${d.slice(4)}`.replace('-02-29', '-02-28'), f = p.f, X = comun(p, { estado: 'BALANCE', fecha: p.hoy, anios: '2', nivel: '4' }); let I, R, fs;
    const TONO = [C.azul, C.naranja, C.verde, C.violeta, C.gris], clave = () => (f.estado === 'BALANCE' ? ['TOTAL ACTIVO', 'TOTAL PASIVO', 'TOTAL PATRIMONIO'] : ['TOTAL INGRESOS', 'TOTAL COSTOS', 'TOTAL GASTOS', 'NETA']), clavesF = () => clave().map((t) => R.find((r) => r._t === 'total' && (r.n === t || (t === 'NETA' && / NETA /.test(r.n))))).filter(Boolean);
    const mv = (k) => (f.estado === 'BALANCE' ? valores(I.clase('A'), M.fin, k) : sumar(...RES.map((c) => valores(I.clase(c), M.res, k, -1)))), que = () => (f.estado === 'BALANCE' ? 'Activo' : 'Resultado');
    const gs = () => { const S = fs.map((d, k) => ({ nombre: d.slice(0, 4), color: TONO[k], valores: clavesF().map((r) => r2(r.v[k])) })), por = X.deX(), cr = X.partes(I, f.estado === 'BALANCE' ? 'A' : 'G', f.estado === 'BALANCE' ? M.fin : M.res, 0), va = new Map(I.clase(f.estado === 'BALANCE' ? 'A' : 'G').hijos.map((n) => [n.nom, total(valores(n, f.estado === 'BALANCE' ? M.fin : M.res, fs.length - 1))]));
      return [{ t: 'Totales comparados', ley: G.leyenda(S), fn: (o) => G.columnas('Totales comparados', clavesF().map((r) => (/ NETA /.test(r.n) ? 'Resultado' : r.n.replace('TOTAL ', '').toLowerCase())), S, o) }, { t: `Variación del ${que().toLowerCase()} ${por}`, fn: (o) => K.barras('Variación', X.porX(sumar(mv(0), menos(mv(fs.length - 1)))), o, { color: C.verde }) }, { t: `${que()} actual ${por}`, fn: (o) => K.barras(`${que()} actual`, X.porX(mv(0)), o) }, { t: f.estado === 'BALANCE' ? 'Variación por grupo del activo' : 'Variación por grupo de gastos', fn: (o) => K.barras('Variación por grupo', cr.map((x) => ({ t: x.t, v: x.v - (va.get(x.t) || 0) })), o) }]; };
    return {
      filtros: () => p.select('estado', 'Estado', [['BALANCE', 'Balance general'], ['RESULTADOS', 'Estado de resultados']]) + p.fecha('fecha', 'Período actual al', p.hoy) + p.select('anios', 'Comparar', [[2, 'Con el año anterior'], [3, 'Últimos 3 años'], [4, 'Últimos 4 años'], [5, 'Últimos 5 años']]) + X.nivel() + X.check('aprobadas', 'Solo aprobadas'), acciones: X.empresas,
      async cargar() {
        fs = Array.from({ length: Number(f.anios) }, (_, k) => (k ? ant(f.fecha, k) : f.fecha)); I = X.integrar(); for (let k = 0; k < fs.length; k += 1) I.agregar(await X.saldos(ini(fs[k]), fs[k], false), k); // de uno en uno: cada lectura recorre toda la contabilidad
        const niv = X.niv(), xs = fs.map((d, k) => (f.estado === 'BALANCE' ? X.balance(I, niv, { k, desde: ini(d), hasta: d, detalle: false }) : X.resultados(I, niv, { valoresDe: (n) => valores(n, M.res, k) }))), un = new Map(), kf = (r) => (/^Resultado del ejercicio/.test(r.n) ? 'EJ' : / NETA /.test(r.n) ? 'NETA' : '') || `${r._t || ''}|${r.c || ''}|${r.n}|${r.niv || ''}`;
        // Se unen los renglones de todos los años en el orden del catálogo.
        const orden = []; xs.forEach((x, k) => { let i = -1; x.filas.forEach((r) => { const q = kf(r); if (!un.has(q)) { un.set(q, { ...r, det: null, v: fs.map(() => 0) }); orden.splice(i + 1, 0, q); i += 1; } else i = orden.indexOf(q); if (r.m) un.get(q).v[k] = total(r.m); }); });
        R = orden.map((q) => un.get(q)); R.forEach((r) => { if (r._t !== 'grupo') r.con = 1; });
      },
      tabs: [tab('comparativo', 'Comparativo', 'ti-arrows-diff'), tab('empresas', 'Por empresa', 'ti-buildings'), tab('graficas', 'Gráficas', 'ti-chart-bar')], nota: () => `${K.alcance(p.ctx).texto} · ${f.estado === 'BALANCE' ? 'al' : 'del 1 de enero al'} ${p.dia(f.fecha).slice(0, 5)} de cada año`,
      kpis: () => { const c = clavesF(), u = fs.length - 1; return [X.kEmp(I), ...c.slice(0, 4).map((r) => ['ti-arrows-diff', / NETA /.test(r.n) ? 'Resultado neto' : r.n.charAt(0) + r.n.slice(1).toLowerCase(), Q(r.v[0]), `${fs[u].slice(0, 4)}: ${Q(r.v[u])} · ${pct(div((r.v[0] - r.v[u]) * 100, abs(r.v[u])))}`]), ['ti-calendar', 'Años comparados', String(fs.length), `${fs[u].slice(0, 4)} a ${fs[0].slice(0, 4)}`]]; },
      vista: (t) => (t === 'graficas' ? X.graficas(gs()) : p.hueco(t)), clic: X.clic,
      tablas: {
        comparativo: () => { const u = fs.length - 1; return { titulo: f.estado === 'BALANCE' ? 'Balance general comparativo' : 'Estado de resultados comparativo', hoja: 'Comparativo', clase: 'ga-conso', filas: R, nota: 'La variación compara el período actual con el más antiguo.', cols: [{ t: 'Cuenta', tipo: 'texto', a: 13, v: (r) => r.c || '', h: (r) => esc(r.c || '') }, { t: 'Nombre', tipo: 'texto', a: 48, v: (r) => r.n, h: (r) => `<span style="padding-left:${Math.max(0, (r.niv || 1) - 2) * 12}px">${esc(r.n)}</span>` }, ...fs.map((d, k) => ({ t: p.dia(d), tipo: 'monto', a: 18, g: k ? 'v' : 'u', f: !k, v: (r) => (r.con ? r2(r.v[k]) : ''), h: (r, v) => (v === '' ? '' : fmt.monto(v)) })), { t: 'Variación', tipo: 'monto', a: 18, g: 'c', v: (r) => (r.con ? r2(r.v[0] - r.v[u]) : ''), h: (r, v) => (v === '' ? '' : fmt.monto(v)) }, { t: 'Variación %', tipo: 'pct', a: 12, g: 'c', v: (r) => (r.con ? div((r.v[0] - r.v[u]) * 100, abs(r.v[u])) : null), h: (r, v) => (r.con ? pct(v) : '') }] }; },
        empresas: () => X.tablaEmpresas(`${que()} comparado por empresa`, [...fs.map((d, k) => ({ t: p.dia(d), m: mv(k), f: !k })), { t: 'Variación', m: sumar(mv(0), menos(mv(fs.length - 1))) }, { t: 'Variación %', tipo: 'pct', de: (v) => div((v[0] - v[fs.length - 1]) * 100, abs(v[fs.length - 1])) }])
      },
      hojas: () => X.hojas(['comparativo', 'empresas'], `Comparativo_corporativo_${f.fecha}`, [fs.map((d) => p.dia(d)).join(', '), ...X.nivT()], gs())
    };
  });

  // ===================== Centros de costo =====================
  pantalla('ic-centros', 'Resultados por centro de costo corporativo', 'ti-hierarchy-2', 'Integrando los centros de costo de las empresas…', (p) => {
    const f = p.f, X = comun(p, { desde: ini(p.hoy), fecha: p.hoy, nivel: '3' }); let I, R, cen, porL;
    const gs = () => { const t = (m) => [...cen].map((c) => ({ t: c.t, v: m.get(c.k) || 0 })); return [{ t: 'Resultado por centro de costo', fn: (o) => K.barras('Resultado por centro de costo', t(R.N), o, { color: C.verde }) }, { t: 'Ingresos por centro de costo', fn: (o) => K.barras('Ingresos por centro de costo', t(R.ingresos), o) }, { t: 'Costos y gastos por centro de costo', fn: (o) => K.barras('Costos y gastos por centro de costo', t(R.egresos), o, { color: C.naranja }) }, { t: `Resultado con centro asignado ${X.deX()}`, fn: (o) => K.barras('Resultado con centro asignado', X.porX(porL.con), o) }]; };
    return {
      filtros: () => p.fecha('desde', 'Desde') + p.fecha('fecha', 'Al', p.hoy) + X.nivel() + X.check('aprobadas', 'Solo aprobadas'), acciones: X.empresas,
      async cargar() {
        const a = X.args(f.desde, f.fecha); delete a.p_mensual; const D = await K.rpc(p.sb, 'corp_centros', a), ce = new Map(D.centros.map((c) => [c[0], c])); I = X.integrar().agregar({ cuentas: D.cuentas, saldos: [] });
        const raiz = (id) => { let c = ce.get(id), n = 0; while (c && c[2] && ce.get(c[2]) && n++ < 12) c = ce.get(c[2]); return c; }, nom = new Map(), z = new Map(), con = new Map(), sin = new Map();
        D.valores.forEach(([l, c, e, v]) => { const n = I.nodoDe(c, l); if (!RES.includes(n.cl)) return; const r = raiz(e), k = r ? K.norm(r[1]) : 'SIN'; nom.set(k, r ? r[1].trim() : 'Sin centro'); for (let q = n; q; q = q.pad) { let m = z.get(q); if (!m) z.set(q, (m = new Map())); m.set(k, (m.get(k) || 0) + q.nat * v); } const m = r ? con : sin; m.set(l, (m.get(l) || 0) - v); });
        porL = { con, sin }; R = X.resultados(I, X.niv(), { valoresDe: (n) => z.get(n) || new Map() }); const peso = (k) => abs(R.ingresos.get(k) || 0) + abs(R.egresos.get(k) || 0); cen = [...nom].map(([k, t]) => ({ k, t })).sort((x, y) => (x.k === 'SIN') - (y.k === 'SIN') || peso(y.k) - peso(x.k));
      },
      tabs: [tab('centros', 'Por centro de costo', 'ti-hierarchy-2'), tab('empresas', 'Por empresa', 'ti-buildings'), tab('graficas', 'Gráficas', 'ti-chart-bar')], nota: () => `${K.alcance(p.ctx).texto} · del ${p.dia(f.desde)} al ${p.dia(f.fecha)}`,
      kpis: () => { const s = R.N.get('SIN') || 0, n = cen.filter((c) => c.k !== 'SIN'), mej = [...n].sort((a, b) => (R.N.get(b.k) || 0) - (R.N.get(a.k) || 0)), peor = mej.at(-1); return [['ti-hierarchy-2', 'Centros de costo', String(n.length), 'Principales, unidos por su nombre'], ['ti-cash', 'Ingresos', Q(total(R.ingresos)), 'Del período'], ['ti-receipt', 'Costos y gastos', Q(total(R.egresos)), 'Del período'], ['ti-chart-line', 'Resultado', Q(total(R.N)), 'Sin la partida de cierre'], ['ti-trophy', 'Mejor resultado', mej[0] ? Q(R.N.get(mej[0].k) || 0) : '—', mej[0]?.t || ''], ['ti-help-circle', 'Sin centro', Q(s), 'Partidas sin centro de costo', K.detEmpresas(p.ctx, 'Resultado sin centro de costo', porL.sin)]].map((k) => (peor || k ? k : k)); },
      vista: (t) => (t === 'graficas' ? X.graficas(gs()) : p.hueco(t)), clic: X.clic,
      tablas: {
        centros: (todo, fo) => { const xs = fo === 'EXCEL' || cen.length <= 9 ? cen : [...cen.filter((c) => c.k !== 'SIN').slice(0, 7), ...cen.filter((c) => c.k === 'SIN')], id = new Set(xs.map((c) => c.k)); return X.tablaCuentas({ titulo: 'Resultados por centro de costo', hoja: 'Centros', filas: R.filas.map((r) => ({ ...r })), cols: [...xs.map((c) => ({ t: c.t, tiene: (k) => k === c.k })), ...(xs.length < cen.length ? [{ t: `Otros (${cen.length - xs.length})`, tiene: (k) => !id.has(k) }] : [])], totalT: 'Total', nota: 'Los centros de costo del mismo nombre se suman aunque sean de empresas distintas.' }); },
        empresas: () => X.tablaEmpresas('Resultado por empresa y asignación', [{ t: 'Con centro de costo', m: porL.con }, { t: 'Sin centro de costo', m: porL.sin }, { t: 'Resultado', m: sumar(porL.con, porL.sin), f: 1 }])
      },
      hojas: () => X.hojas(['centros', 'empresas'], `Centros_corporativo_${f.fecha}`, [`Del ${p.dia(f.desde)} al ${p.dia(f.fecha)}`, ...X.nivT()], gs())
    };
  });

  // ===================== Presupuesto =====================
  pantalla('ic-presupuesto', 'Presupuesto vs. ejecutado corporativo', 'ti-target-arrow', 'Integrando los presupuestos de las empresas…', (p) => {
    const f = p.f, X = comun(p, { anio: p.hoy.slice(0, 4) }); let D, F, mp, me; const esIng = (n) => /INGRESO/i.test(n || '');
    const tot = (ing, i) => suma(D.filter((x) => esIng(x[4]) === ing), (x) => x[i]), gs = () => { const S = [{ nombre: 'Presupuestado', color: C.gris, valores: [tot(true, 5), tot(false, 5)] }, { nombre: 'Ejecutado', color: C.azul, valores: [tot(true, 6), tot(false, 6)] }]; return [{ t: 'Presupuestado y ejecutado', ley: G.leyenda(S), fn: (o) => G.columnas('Presupuestado y ejecutado', ['Ingresos', 'Egresos'], S, o) }, { t: `Presupuesto ${X.deX()}`, fn: (o) => K.barras('Presupuesto', X.porX(mp), o) }, { t: 'Egresos ejecutados por rubro', fn: (o) => K.barras('Egresos ejecutados por rubro', F.filter((r) => !r._t && !r.ing).map((r) => ({ t: r.n, v: r.e })), o, { color: C.naranja }) }, { t: `Ejecutado ${X.deX()}`, fn: (o) => K.barras('Ejecutado', X.porX(me), o, { color: C.verde }) }]; };
    return {
      filtros: () => p.select('anio', 'Año', Array.from({ length: 8 }, (_, i) => Number(p.hoy.slice(0, 4)) + 1 - i).map((a) => [a, a])), acciones: X.empresas,
      async cargar() {
        D = await K.rpc(p.sb, 'corp_presupuesto', { ...K.args(p.ctx), p_anio: Number(f.anio) }); mp = new Map(); me = new Map(); D.forEach((x) => { mp.set(x[0], (mp.get(x[0]) || 0) + x[5]); me.set(x[0], (me.get(x[0]) || 0) + x[6]); }); F = [];
        [true, false].forEach((ing) => { const xs = D.filter((x) => esIng(x[4]) === ing); if (!xs.length) return; F.push({ _t: 'grupo', n: ing ? 'INGRESOS' : 'EGRESOS' }); const ko = (x) => (f.det ? x[1] : x[3] || 'Sin grupo'); [...new Set(xs.map(ko))].sort((a, b) => String(a).localeCompare(String(b), 'es', { numeric: true })).forEach((c) => { const ys = xs.filter((x) => ko(x) === c); F.push({ c: f.det ? String(c) : '', n: f.det ? ys[0][2] : String(c), ing, p: suma(ys, 5), e: suma(ys, 6), ys }); }); F.push({ _t: 'total', n: ing ? 'TOTAL INGRESOS' : 'TOTAL EGRESOS', ing, p: suma(xs, 5), e: suma(xs, 6), ys: xs }); });
      },
      tabs: [tab('presupuesto', 'Por rubro', 'ti-target-arrow'), tab('empresas', 'Por empresa', 'ti-buildings'), tab('graficas', 'Gráficas', 'ti-chart-bar')], nota: () => `${K.alcance(p.ctx).texto} · ${f.anio}`,
      kpis: () => [['ti-buildings', 'Empresas con presupuesto', `${K.cuantas(mp.keys())} de ${X.nUni()}`, f.anio], ['ti-cash', 'Ingresos presupuestados', Q(tot(true, 5)), `Ejecutado: ${Q(tot(true, 6))}`], ['ti-receipt', 'Egresos presupuestados', Q(tot(false, 5)), `Ejecutado: ${Q(tot(false, 6))}`], ['ti-percentage', 'Ejecución de ingresos', pct(div(tot(true, 6) * 100, tot(true, 5))), 'De lo presupuestado'], ['ti-percentage', 'Ejecución de egresos', pct(div(tot(false, 6) * 100, tot(false, 5))), 'De lo presupuestado'], ['ti-scale', 'Resultado ejecutado', Q(tot(true, 6) - tot(false, 6)), `Presupuestado: ${Q(tot(true, 5) - tot(false, 5))}`]],
      vista: (t) => (!D.length ? `<p class="vacio">Las empresas elegidas no tienen presupuesto de ${esc(f.anio)}. Se registra en Contabilidad › Registros › Presupuesto.</p>` : t === 'graficas' ? X.graficas(gs()) : p.hueco(t)), clic: X.clic,
      tablas: {
        presupuesto: () => ({ titulo: f.det ? 'Presupuesto y ejecución por rubro' : 'Presupuesto y ejecución por grupo de rubros', hoja: 'Presupuesto', filas: F, det: (r) => (r.ys ? () => ({ titulo: r.n, sub: `Año ${f.anio}`, total: true, columnas: [K.col('Empresa'), K.col('Presupuestado', 'monto'), K.col('Ejecutado', 'monto')], filas: [...new Set(r.ys.map((x) => x[0]))].map((l) => ({ valores: [nomLoc(p.ctx, l), r2(suma(r.ys.filter((x) => x[0] === l), 5)), r2(suma(r.ys.filter((x) => x[0] === l), 6))] })) }) : null), cols: [{ t: 'Rubro', tipo: 'texto', a: 12, v: (r) => r.c || '', h: (r) => esc(r.c || '') }, { t: 'Nombre', tipo: 'texto', a: 44, v: (r) => r.n }, ...[['Presupuestado', (r) => r.p], ['Ejecutado', (r) => r.e], ['Variación', (r) => r.e - r.p]].map(([t, fn]) => ({ t, tipo: 'monto', a: 18, v: (r) => (r.ys ? r2(fn(r)) : ''), h: (r, v) => (v === '' ? '' : fmt.monto(v)) })), { t: 'Ejecución', tipo: 'pct', a: 12, v: (r) => (r.ys ? div(r.e * 100, r.p) : null), h: (r, v) => (r.ys ? pct(v) : '') }] }),
        empresas: () => X.tablaEmpresas('Presupuesto y ejecución por empresa', [{ t: 'Presupuestado', m: mp }, { t: 'Ejecutado', m: me }, { t: 'Variación', m: sumar(me, menos(mp)) }, { t: 'Ejecución', tipo: 'pct', de: (v) => div(v[1] * 100, v[0]) }])
      },
      hojas: () => X.hojas(['presupuesto', 'empresas'], `Presupuesto_corporativo_${f.anio}`, [`Año ${f.anio}`], D.length ? gs() : [])
    };
  });

  // ===================== Indicadores =====================
  const partesInd = (I, desde, hasta) => { const A = unidades(I, 'A'), P = unidades(I, 'P'), s = (xs) => sumar(...xs.map((x) => x.val(M.fin))), si = (re) => (x) => re.test(K.norm(x.n.nom)), res = sumar(...RES.map((c) => valores(I.clase(c), M.res, 0, -1))), ac = s(A.filter((x) => x.cor || x.efe)), act = valores(I.clase('A'), M.fin), pas = valores(I.clase('P'), M.fin);
    return { dias: Math.max(1, Math.round((Date.parse(hasta) - Date.parse(desde)) / 864e5) + 1), A: act, P: pas, T: sumar(act, menos(pas)), AC: ac, PC: s(P.filter((x) => x.cor)), inv: s(A.filter(si(/INVENTARIO|MERCADERIA/))), efe: s(A.filter((x) => x.efe)), cxc: s(A.filter((x) => x.cor && si(/COBRAR|CLIENTE|DEUDOR/)(x))), res, ven: sumar(valores(I.clase('I'), M.res), valores(I.clase('OI'), M.res)) }; };
  const en = (a, b, k = 1) => (b > 0 ? (a / b) * k : null); // con un divisor en cero o negativo el indicador no dice nada
  const IND = [['Liquidez corriente', 'Activo corriente ÷ pasivo corriente', (x) => en(x.AC, x.PC), 'v', (v) => (v >= 1.5 ? 2 : v >= 1 ? 1 : 0), '≥ 1.5'], ['Prueba ácida', '(Activo corriente − inventarios) ÷ pasivo corriente', (x) => en(x.AC - x.inv, x.PC), 'v', (v) => (v >= 1 ? 2 : v >= 0.7 ? 1 : 0), '≥ 1.0'], ['Liquidez inmediata', 'Efectivo ÷ pasivo corriente', (x) => en(x.efe, x.PC), 'v', (v) => (v >= 0.2 ? 2 : v >= 0.1 ? 1 : 0), '≥ 0.2'], ['Capital de trabajo', 'Activo corriente − pasivo corriente', (x) => x.AC - x.PC, 'Q', (v) => (v > 0 ? 2 : 0), '> 0'], ['Endeudamiento', 'Pasivo ÷ activo', (x) => en(x.P, x.A, 100), '%', (v) => (v <= 60 ? 2 : v <= 75 ? 1 : 0), '≤ 60 %'], ['Autonomía (solvencia)', 'Patrimonio ÷ activo', (x) => en(x.T, x.A, 100), '%', (v) => (v >= 40 ? 2 : v >= 25 ? 1 : 0), '≥ 40 %'], ['Margen neto', 'Resultado ÷ ingresos', (x) => en(x.res, x.ven, 100), '%', (v) => (v >= 10 ? 2 : v >= 0 ? 1 : 0), '≥ 10 %'], ['Rentabilidad sobre activos (ROA)', 'Resultado ÷ activo', (x) => en(x.res, x.A, 100), '%', (v) => (v >= 5 ? 2 : v >= 0 ? 1 : 0), '≥ 5 %'], ['Rentabilidad sobre patrimonio (ROE)', 'Resultado ÷ patrimonio', (x) => en(x.res, x.T, 100), '%', (v) => (v >= 12 ? 2 : v >= 0 ? 1 : 0), '≥ 12 %'], ['Días de cobro', 'Cuentas por cobrar ÷ ingresos × días', (x) => (x.ven > 0 ? (x.cxc / x.ven) * x.dias : null), 'd', (v) => (v <= 45 ? 2 : v <= 75 ? 1 : 0), '≤ 45 días']];
  const indTxt = (v, u) => (v == null ? '—' : u === '%' ? pct(v) : u === 'Q' ? Q(v) : u === 'd' ? `${Math.round(v)} días` : `${v.toFixed(2)} veces`), EST = [['Fuera de meta', 'rojo'], ['Atención', 'ambar'], ['En meta', 'verde']];
  pantalla('ic-indicadores', 'Indicadores financieros corporativos', 'ti-gauge', 'Calculando los indicadores del grupo…', (p) => {
    const f = p.f, X = comun(p, { fecha: p.hoy }); let I, Z; const CAMPOS = ['A', 'P', 'T', 'AC', 'PC', 'inv', 'efe', 'cxc', 'res', 'ven'];
    const de = (tiene) => { const x = { dias: Z.dias }; CAMPOS.forEach((c) => { x[c] = 0; Z[c].forEach((v, l) => { if (!tiene || tiene(l)) x[c] += v; }); }); return x; };
    const enX = (i) => { const or = K.grupoDe(p.ctx), por = X.porOrg(), ks = [...new Set([...Z.A.keys(), ...Z.ven.keys()].filter(Boolean).map((l) => (por ? or(l) : l)))]; return ks.map((k) => ({ t: por ? K.nomGrupo(p.ctx, k) : nomLoc(p.ctx, k), v: IND[i][2](de((l) => (por ? or(l) === k : l === k))) })).filter((x) => x.v != null && (IND[i][3] === 'Q' || (abs(x.v) <= 1000 && Number.isFinite(x.v)))); };
    const gs = () => [0, 4, 6, 3].map((i) => ({ t: `${IND[i][0]} ${X.deX()}`, fn: (o) => K.barras(IND[i][0], enX(i), o, { formato: (v) => indTxt(v, IND[i][3]), color: [C.azul, C.naranja, C.verde, C.violeta][[0, 4, 6, 3].indexOf(i)] }) }));
    const comp = { 0: ['AC', 'PC'], 1: ['AC', 'inv', 'PC'], 2: ['efe', 'PC'], 3: ['AC', 'PC'], 4: ['P', 'A'], 5: ['T', 'A'], 6: ['res', 'ven'], 7: ['res', 'A'], 8: ['res', 'T'], 9: ['cxc', 'ven'] }, NOM = { A: 'Activo', P: 'Pasivo', T: 'Patrimonio con resultados', AC: 'Activo corriente', PC: 'Pasivo corriente', inv: 'Inventarios', efe: 'Efectivo', cxc: 'Cuentas por cobrar', res: 'Resultado del ejercicio', ven: 'Ingresos' };
    return {
      filtros: () => p.fecha('fecha', 'Al (fecha de corte)', p.hoy) + X.check('aprobadas', 'Solo aprobadas'), acciones: X.empresas,
      async cargar() { I = X.integrar().agregar(await X.saldos(ini(f.fecha), f.fecha)); Z = partesInd(I, ini(f.fecha), f.fecha); },
      tabs: [tab('indicadores', 'Indicadores del grupo', 'ti-gauge'), tab('empresas', 'Por empresa', 'ti-buildings'), tab('graficas', 'Gráficas', 'ti-chart-bar')], nota: () => `${K.alcance(p.ctx).texto} · al ${p.dia(f.fecha)}`,
      kpis: () => { const x = de(); return [X.kEmp(I), ...[0, 3, 4, 6, 8].map((i) => ['ti-gauge', i === 8 ? 'Rentabilidad (ROE)' : IND[i][0], indTxt(IND[i][2](x), IND[i][3]), `Referencia ${IND[i][5]}`])]; },
      vista: (t) => (t === 'graficas' ? X.graficas(gs()) : p.hueco(t)), clic: X.clic,
      tablas: {
        indicadores: () => { const x = de(); return { titulo: 'Indicadores financieros del grupo', hoja: 'Indicadores', filas: IND.flatMap((i, k) => [{ i, k, v: i[2](x), _t: f.det ? 'subtotal' : '' }, ...(f.det ? comp[k].map((c) => ({ c, m: Z[c], t: x[c] })) : [])]), det: (r) => (r.c ? K.detEmpresas(p.ctx, NOM[r.c], r.m) : () => ({ titulo: r.i[0], sub: r.i[1], columnas: [K.col('Componente'), K.col('Valor', 'monto')], filas: comp[r.k].map((c) => ({ valores: [NOM[c], r2(x[c])], det: K.detEmpresas(p.ctx, NOM[c], Z[c]) })) })), nota: 'Se calculan con la suma de las empresas elegidas. Presiona un indicador para ver sus componentes.',
          cols: [{ t: 'Indicador', tipo: 'texto', a: 34, f: 1, v: (r) => (r.c ? '' : r.i[0]) }, { t: 'Fórmula', tipo: 'texto', a: 50, v: (r) => (r.c ? NOM[r.c] : r.i[1]), h: (r, v) => (r.c ? `<span style="padding-left:16px">${esc(v)}</span>` : esc(v)) }, { t: 'Resultado', tipo: 'texto', a: 20, v: (r) => (r.c ? Q(r.t) : indTxt(r.v, r.i[3])), h: (r, v) => (r.c ? esc(v) : `<b>${esc(v)}</b>`) }, { t: 'Referencia', tipo: 'texto', a: 14, v: (r) => (r.c ? '' : r.i[5]) }, { t: 'Estado', tipo: 'texto', a: 16, v: (r) => (r.c ? '' : r.v == null ? 'Sin datos' : EST[r.i[4](r.v)][0]), h: (r, v) => (r.c ? '' : r.v == null ? esc(v) : chip(v, EST[r.i[4](r.v)][1])) }] }; },
        empresas: () => { const ls = K.unidades(p.ctx).filter((l) => I.locs().has(l.id)), cor = ['Liquidez', 'Prueba ácida', 'Inmediata', 'Capital de trabajo', 'Endeudamiento', 'Autonomía', 'Margen neto', 'ROA', 'ROE', 'Días de cobro']; return { titulo: 'Indicadores por empresa', hoja: 'Por empresa', filas: ls.map((l) => ({ l: l.id, x: de((k) => k === l.id) })), nota: 'En rojo, lo que está fuera de la referencia. La raya indica que falta el dato para calcularlo.', cols: [{ t: 'Empresa', tipo: 'texto', a: 48, v: (r) => nomLoc(p.ctx, r.l) }, ...IND.map((i, k) => ({ t: cor[k], q: i[1], tipo: i[3] === 'Q' ? 'monto' : i[3] === '%' ? 'pct' : 'num', a: 14, z: 1, v: (r) => { const v = i[2](r.x); return v == null || !Number.isFinite(v) ? null : r2(v); }, h: (r, v) => (v == null ? '—' : `<span class="${i[4](v) ? '' : 'ga-mal'}">${i[3] === 'Q' ? fmt.monto(v) : i[3] === '%' ? pct(v) : i[3] === 'd' ? Math.round(v).toLocaleString('es-GT') : v.toLocaleString('es-GT', { maximumFractionDigits: 2 })}</span>`) }))] }; }
      },
      hojas: () => X.hojas(['indicadores', 'empresas'], `Indicadores_corporativo_${f.fecha}`, [`Al ${p.dia(f.fecha)}`, `Resultado del ${p.dia(ini(f.fecha))} al ${p.dia(f.fecha)}`], gs())
    };
  });

  // ===================== Tablero =====================
  pantalla('ic-tablero', 'Tablero corporativo', 'ti-layout-dashboard', 'Reuniendo la información de las empresas del grupo…', (p) => {
    const f = p.f, X = comun(p, { fecha: p.hoy, elim: true }); let I, R, B, Z, A1, H; const ant = (d) => `${Number(d.slice(0, 4)) - 1}${d.slice(4)}`.replace('-02-29', '-02-28');
    const S = () => { const g = (cl) => X.porMes(I.clase(cl), false), ing = sumar(g('I'), g('OI')), eg = sumar(g('C'), g('G'), g('OG')); return [{ nombre: 'Ingresos', color: C.azul, m: ing }, { nombre: 'Costos y gastos', color: C.naranja, m: eg }, { nombre: 'Resultado', color: C.verde, m: sumar(ing, menos(eg), g('O')) }]; };
    const g = () => { const s = S(), T = total; return { mes: { t: 'Ingresos, egresos y resultado por mes', ley: G.leyenda(s), fn: lineaMes('Ingresos, egresos y resultado por mes', mesesDe(ini(f.fecha), f.fecha), s) }, cas: { t: 'De los ingresos al resultado', fn: (o) => K.cascada('De los ingresos al resultado', [{ t: 'Ingresos', v: T(R.ingresos), tot: 1 }, { t: 'Costos', v: -T(R.g.C) }, { t: 'Gastos', v: -T(R.g.G) - T(R.g.OG) }, ...(abs(T(R.g.O)) >= 0.005 ? [{ t: 'Ajenas y de orden', v: T(R.g.O) }] : []), { t: 'Resultado', v: T(R.N), tot: 1 }], o) }, act: { t: `Activo ${X.deX()}`, fn: (o) => K.barras('Activo', X.porX(B.A), o) }, res: { t: `Resultado ${X.deX()}`, fn: (o) => K.barras('Resultado', X.porX(R.N), o, { color: C.verde }) }, ing: { t: `Ingresos ${X.deX()}`, fn: (o) => K.anillo('Ingresos', X.porX(R.ingresos), o) } }; };
    function hallazgos() {
      const xs = [], n = (m, fn) => new Map([...m].filter(([l, v]) => l && fn(v))), pon = (ic, co, t, m, tit) => xs.push({ ic, co, t, det: m ? K.detEmpresas(p.ctx, tit || t, m) : null }), i0 = total(R.ingresos), i1 = total(A1.ingresos), per = n(R.N, (v) => v < -0.005), neg = n(B.T, (v) => v < -0.005), des = n(sumar(B.A, menos(B.PT)), (v) => abs(v) >= 0.01), act = I.locs(), sin = K.unidades(p.ctx).filter((l) => !act.has(l.id));
      if (abs(i1) >= 0.005) pon('ti-trending-up', i0 >= i1 ? 'verde' : 'ambar', `Los ingresos ${i0 >= i1 ? 'subieron' : 'bajaron'} ${pct(abs(div((i0 - i1) * 100, i1)))} contra el mismo período del año anterior (${Q(i1)}).`, sumar(R.ingresos, menos(A1.ingresos)), 'Variación de los ingresos');
      const top = X.porX(R.ingresos).sort((a, b) => b.v - a.v)[0]; if (top && i0 > 0) pon('ti-chart-pie', 'azul', `${top.t} genera ${pct(div(top.v * 100, i0))} de los ingresos del grupo.`, R.ingresos, 'Ingresos por empresa');
      if (per.size) pon('ti-trending-down', 'rojo', `${per.size} ${per.size === 1 ? 'empresa tiene pérdida' : 'empresas tienen pérdida'} en el año, por ${Q(abs(total(per)))}.`, per, 'Empresas con pérdida'); else pon('ti-circle-check', 'verde', 'Ninguna empresa tiene pérdida en el año.');
      if (neg.size) pon('ti-alert-triangle', 'rojo', `${neg.size} ${neg.size === 1 ? 'empresa debe' : 'empresas deben'} más de lo que tienen: patrimonio negativo de ${Q(abs(total(neg)))}.`, neg, 'Empresas con patrimonio negativo');
      if (des.size && !K.porSuc()) pon('ti-scale', 'ambar', `${des.size} ${des.size === 1 ? 'empresa tiene' : 'empresas tienen'} partidas descuadradas que suman ${Q(suma([...des.values()], (v) => abs(v)))}.`, des, 'Diferencia entre activo y pasivo más patrimonio');
      if (sin.length) xs.push({ ic: 'ti-file-off', co: 'azul', t: `${sin.length} ${sin.length === 1 ? 'empresa elegida no tiene' : 'empresas elegidas no tienen'} contabilidad registrada.`, det: () => ({ titulo: 'Empresas sin contabilidad registrada', columnas: [K.col('Empresa')], filas: sin.map((l) => ({ valores: [nomLoc(p.ctx, l.id)] })) }) });
      const liq = div(total(Z.AC), total(Z.PC)); if (liq != null) pon('ti-droplet', liq >= 1.5 ? 'verde' : liq >= 1 ? 'ambar' : 'rojo', `El grupo tiene ${Q(liq)} de activo corriente por cada quetzal que debe a corto plazo.`, sumar(Z.AC, menos(Z.PC)), 'Capital de trabajo por empresa');
      return xs;
    }
    const lista = () => `<ul class="av-hall ic-hall">${H.map((h) => `<li><button type="button"${window.DETALLE.attr(h.det)}><i class="ti ${h.ic}" style="--f:var(--${h.co}-f);--t:var(--${h.co}-t)" aria-hidden="true"></i><span>${esc(rot(h.t))}</span></button></li>`).join('')}</ul>`;
    return {
      filtros: () => p.fecha('fecha', 'Al (fecha de corte)', p.hoy) + X.check('aprobadas', 'Solo aprobadas'), acciones: X.empresas,
      async cargar() {
        const D = await X.saldos(ini(f.fecha), f.fecha, true), D1 = await X.saldos(ini(ant(f.fecha)), ant(f.fecha)); I = X.integrar().agregar(D); I.eliminar(D); R = X.resultados(I, 2); B = X.balance(I, 2, { desde: ini(f.fecha), hasta: f.fecha, detalle: false }); Z = partesInd(I, ini(f.fecha), f.fecha); const I1 = X.integrar().agregar(D1); A1 = X.resultados(I1, 1); H = hallazgos();
      },
      propias: true, tabs: [tab('resumen', 'Gráficas y hallazgos', 'ti-layout-dashboard'), tab('organizaciones', 'Resumido por organización', 'ti-sitemap'), tab('empresas', 'Detallado por empresa', 'ti-buildings')], nota: () => `${K.alcance(p.ctx).texto} · del ${p.dia(ini(f.fecha))} al ${p.dia(f.fecha)}`,
      kpis: () => { const d = (t, m) => K.detEmpresas(p.ctx, t, m), v = (a, b) => `Año anterior: ${Q(b)}`, n = total(R.N); return [X.kEmp(I), ['ti-building-bank', 'Activo', Q(total(B.A)), `Pasivo: ${Q(total(B.P))}`, d('Activo', B.A)], ['ti-pig-money', 'Patrimonio', Q(total(B.T)), 'Con los resultados sin cerrar', d('Patrimonio', B.T)], ['ti-cash', 'Ingresos', Q(total(R.ingresos)), v(0, total(A1.ingresos)), d('Ingresos', R.ingresos)], ['ti-receipt', 'Costos y gastos', Q(total(R.egresos)), v(0, total(A1.egresos)), d('Costos y gastos', R.egresos)], ['ti-chart-line', n < 0 ? 'Pérdida neta' : 'Utilidad neta', Q(n), v(0, total(A1.N)), d('Resultado', R.N)]]; },
      vista: (t) => { if (t !== 'resumen') return p.hueco(t); const x = g(), c = (k) => p.caja(rot(x[k].t), p.graf(x[k].fn), x[k].ley || ''); return `${X.selPor()}<div class="ic-tablero">${c('mes')}${p.caja('Lo que dice la información', lista())}${c('cas')}${c('res')}${c('act')}${c('ing')}</div>`; }, clic: X.clic,
      tablas: {
        organizaciones: () => { const or = K.grupoDe(p.ctx), por = (m) => { const o = new Map(); m.forEach((v, l) => { if (l) o.set(or(l), (o.get(or(l)) || 0) + v); }); return o; }, ms = [B.A, B.P, B.T, R.ingresos, R.egresos, R.N, A1.N].map(por), os = [...new Set(K.unidades(p.ctx).map((u) => or(u.id)))].map((id) => ({ id, nombre: K.nomGrupo(p.ctx, id) })).filter((o) => ms.some((m) => abs(m.get(o.id) || 0) >= 0.005)), v = (i) => (r) => r2(ms[i].get(r.id) || 0), s = (i) => suma(os, v(i)); return { titulo: 'Resumen por organización', hoja: 'Organizaciones', filas: os, det: (r) => K.detEmpresas(p.ctx, `Resultado de ${r.nombre}`, new Map([...R.N].filter(([l]) => or(l) === r.id))), pie: ['Total', ...[0, 1, 2, 3, 4, 5].map(s), div(s(5) * 100, s(3)), s(6)], cols: [{ t: 'Organización', tipo: 'texto', a: 44, v: (r) => r.nombre }, ...['Activo', 'Pasivo', 'Patrimonio', 'Ingresos', 'Costos y gastos', 'Resultado'].map((t, i) => ({ t, tipo: 'monto', a: 18, f: i === 5, v: v(i) })), { t: 'Margen', tipo: 'pct', a: 11, v: (r) => div(v(5)(r) * 100, v(3)(r)) }, { t: 'Resultado año anterior', tipo: 'monto', a: 18, v: v(6) }] }; },
        empresas: () => X.tablaEmpresas('Resumen por empresa', [{ t: 'Activo', m: B.A }, { t: 'Pasivo', m: B.P }, { t: 'Patrimonio', m: B.T }, { t: 'Ingresos', m: R.ingresos }, { t: 'Costos y gastos', m: R.egresos }, { t: 'Resultado', m: R.N, f: 1 }, { t: 'Margen', tipo: 'pct', de: (v) => div(v[5] * 100, v[3]) }, { t: 'Resultado año anterior', m: A1.N }])
      },
      hojas: () => { const x = g(); return X.hojas(['organizaciones', 'empresas'], `Tablero_corporativo_${f.fecha}`, [`Del ${p.dia(ini(f.fecha))} al ${p.dia(f.fecha)}`], ['mes', 'cas', 'res', 'act', 'ing'].map((k) => x[k])); }
    };
  });

  Object.assign(K, { comun, pantalla, valores, total, sumar, menos, hay, mesTxt, mesesDe, lineaMes, kCuadre, ini0: ini });
})();
