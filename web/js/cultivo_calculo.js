// Administración de Cultivos: cálculo de costos. Reparte lo gastado en cada lote por tipo de cultivo, lote, invernadero, fase y clase de costo,
// resumido, detallado con sus registros y en gráficas. Cada costo se cuenta una sola vez, así todas las pestañas suman lo mismo.
(function () {
  const C = window.CRE, U = window.CUL, { esc, num, r2, Q, icono, boton, hoy } = C, { cap, dia, ent, dec, rpc, pantalla, chip } = U;
  const suma = (xs, f) => r2(xs.reduce((t, x) => t + num(f(x)), 0)), corto = (m) => `${['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'][Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
  const CLASE = { insumos: 'Insumos', fert: 'Fertilizantes', nominas: 'Nóminas', otros: 'Otros gastos' }, INS = new Set(['INSUMOS', 'MATERIAL DE SIEMBRA', 'FITOSANITARIOS', 'EMPAQUE', 'SANITIZACIÓN E INOCUIDAD']);
  const clase = (r) => (r === 'FERTILIZANTES' ? 'fert' : r === 'MANO DE OBRA' ? 'nominas' : INS.has(r) ? 'insumos' : 'otros');
  const registro = (c) => (c.origen === 'NÓMINA' ? 'Nómina' : c.origen === 'LABOR' ? 'Labor' : c.origen === 'APLICACIÓN' ? 'Aplicación' : c.origen === 'DEPRECIACIÓN' ? 'Depreciación' : c.modulo === 'FERTILIZACIÓN' ? 'Fertilización' : 'Gasto');
  const TABS = [['planta', 'Plantas o tipo de cultivo'], ['lote', 'Lote de producción'], ['inv', 'Invernadero'], ['fase', 'Fase de producción'], ['insumos', 'Insumos'], ['fert', 'Fertilizantes'], ['nominas', 'Nóminas'], ['otros', 'Otros gastos'], ['danadas', 'Plantas dañadas'], ['conta', 'Contabilización']];
  // Tres grupos de fichas: dónde se gastó, en qué se gastó y control.
  const FICHAS = [['Dónde se gastó', ['planta', 'lote', 'inv', 'fase']], ['En qué se gastó', ['insumos', 'fert', 'nominas', 'otros']], ['Control', ['danadas', 'conta']]], ICO = { planta: 'ti-seeding', lote: 'ti-plant-2', inv: 'ti-building-tunnel', fase: 'ti-timeline', insumos: 'ti-packages', fert: 'ti-flask-2', nominas: 'ti-users-group', otros: 'ti-receipt-2', danadas: 'ti-leaf-off', conta: 'ti-book-upload' };
  const MODOS = [['res', 'Resumido'], ['det', 'Detallado'], ['graf', 'Gráficas']], DIM = new Set(['planta', 'lote', 'inv', 'fase']);
  const NOTA = { planta: 'Costo de cada variedad, con todos sus lotes.', lote: 'Costo de cada lote de producción.', inv: 'El costo se carga al invernadero donde estaba el lote ese día.', fase: 'Costo de cada una de las ocho fases.', insumos: 'Semilla, sustrato, riego, fitosanitarios, empaque y limpieza ya usados en los lotes.', fert: 'Fertilizantes ya aplicados a los lotes.', nominas: 'Nóminas repartidas a los lotes, horas de labores y cuadrillas.', otros: 'Riego y energía, transporte, depreciación, exportación y demás gastos.', danadas: 'Plantas perdidas por lo que costaba cada una ese día. Ya está incluido en el costo del lote.', conta: 'Costos que ya tienen póliza y los que faltan.' };

  // Piezas que comparten los cálculos de costos, ventas, compras y ganancia.
  // Lo que tenía cada invernadero ese día: si el lote estaba en dos, el costo se reparte por plantas.
  function partes(X, lote, f) {
    const ids = U.VISTA.donde(X, lote, f); if (ids.length < 2) return [[ids[0] || null, 1]];
    const us = (X.porL.get(lote) || []).filter((u) => u.fecha_entrada <= f && (!u.fecha_salida || u.fecha_salida > f)), p = ids.map((i) => us.filter((u) => u.invernadero_id === i).reduce((t, u) => t + num(u.plantas), 0)), t = p.reduce((a, b) => a + b, 0);
    return ids.map((i, k) => [i, t ? p[k] / t : 1 / ids.length]);
  }
  const nomInv = (X, id, l) => X.V.find((v) => v.id === id)?.nombre || (l?.sistema === 'CAMPO ABIERTO' ? 'Campo abierto' : 'Sin ubicar');
  function reparte(X, xs, campos) {
    return xs.flatMap((x) => { const ps = partes(X, x.lote_id, x.fecha), resto = campos.map((k) => num(x[k])); return ps.map(([inv, p], i) => { const y = { ...x, inv, parte: p }; campos.forEach((k, j) => { y[k] = i === ps.length - 1 ? Math.round(resto[j] * 1e4) / 1e4 : r2(num(x[k]) * p); resto[j] -= y[k]; }); return y; }); });
  }
  const celda = ([, k, v, html], x) => { const n = html ? null : v(x); return html ? `<td class="${k === 'texto' ? '' : 'num'}">${html(x)}</td>` : `<td class="${k === 'texto' ? '' : 'num'}">${n === '' || n == null ? '' : typeof n === 'number' ? (k === 'monto' ? C.fmt.monto(n) : k === 'porcentaje' ? `${dec(n * 100, 1)} %` : n.toLocaleString('es-GT', { maximumFractionDigits: 2 })) : esc(String(n))}</td>`; };
  const orden = (xs) => [...xs].sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.l?.codigo || '').localeCompare(b.l?.codigo || ''));
  const unit = (t, v) => [t, 'numero', v, (x) => (v(x) === '' ? '' : C.fmt.monto(v(x)))];
  const raya = (p) => `<span class="cca-r"><i style="width:${Math.max(0, Math.min(100, p * 100)).toFixed(1)}%"></i></span><span class="cca-n">${dec(p * 100, 1)} %</span>`, conRaya = (t, v) => [t, 'porcentaje', v, (g) => (v(g) === '' ? '' : raya(v(g)))];
  // Registros por grupo, con el total de cada columna de dinero.
  const detalle = (cs, gs) => { const xs = gs.flatMap((g) => g.xs), n = xs.length; return `<div class="cre-tabla cre-suelta ivc-t cca-d"><table><thead><tr>${cs.map(([c, k]) => `<th class="${k === 'texto' ? '' : 'num'}">${c}</th>`).join('')}</tr></thead><tbody>${gs.map((g) => `<tr class="ivc-g"><td colspan="${cs.length}"><div><b>${esc(g.t)}</b>${g.sub ? `<span>${esc(g.sub)}</span>` : ''}<span class="cul-der">${g.xs.length === 1 ? '1 registro' : `${ent(g.xs.length)} registros`}</span><b>${Q(g.v)}</b></div></td></tr>${orden(g.xs).map((x) => `<tr>${cs.map((c) => celda(c, x)).join('')}</tr>`).join('')}`).join('')}</tbody><tfoot><tr>${cs.map(([c, k, v], i) => `<td class="${k === 'texto' ? '' : 'num'}">${i ? (k === 'monto' ? C.fmt.monto(suma(xs, v)) : '') : `Total (${ent(n)})`}</td>`).join('')}</tr></tfoot></table></div>`; };
  const fichas = (grupos, tabs, iconos, activa, val, ancho = '4fr 4fr 2fr') => `<nav class="cca-fs" style="--cca:${ancho}" aria-label="Opciones del cálculo">${grupos.map(([t, ks]) => `<section style="--n:${ks.length}"><h3>${t}</h3><div>${ks.map((k) => `<button type="button" data-a="tab" data-k="${k}" class="${activa === k ? 'on' : ''}" aria-pressed="${activa === k}">${icono(iconos[k])}<span>${tabs.find(([y]) => y === k)[1]}</span><b>${val[k]()}</b></button>`).join('')}</div></section>`).join('')}</nav>`;
  const cuenta = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  // Barras de mayor a menor, hasta 10: m = 1 con porcentaje, 2 solo quetzales, 0 cantidades.
  const bar = (t, ps, c, m = 1) => { const y = ps.filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 10), s = ps.reduce((a, [, v]) => a + num(v), 0); return y.length ? window.GRAFICAS.barras(t, y.map(([a, v]) => ({ etiqueta: a, valor: r2(v), texto: m === 1 ? `${Q(v)} (${dec((v / s) * 100, 1)} %)` : m === 2 ? Q(v) : dec(v, 0) })), c) : ''; };
  const porClave = (xs, k, v) => { const m = new Map(); xs.forEach((x) => m.set(k(x), (m.get(k(x)) || 0) + num(v(x)))); return [...m]; };
  const mesCol = (t, xs, ss) => { const ms = [...new Set(xs.map((x) => x.fecha.slice(0, 7)))].sort().slice(-12); return ms.length ? window.GRAFICAS.columnas(t, ms.map(corto), ss.map(([n, c, v]) => ({ nombre: n, color: c, valores: ms.map((m) => suma(xs.filter((x) => x.fecha.startsWith(m)), v)) })), (v) => dec(v, 0)) : ''; };
  const pintaGraf = (z, gr) => { const g = gr.filter(Boolean); z.className = 'cul-graficas'; z.innerHTML = g.length ? g.map((x) => `<div>${x}</div>`).join('') : '<p class="tk-vacio">Sin datos para graficar.</p>'; };
  // Lee una tabla completa, sin limitarla por el invernadero elegido.
  const todo = (ctx, t, o, q = (x) => x) => C.leerTodo(() => q(ctx.sb.from(t).select('*').eq('localidad_id', ctx.sel.loc)).order(o).order('id'));
  // Desde la siembra más antigua de los lotes activos o cerrados en el último año.
  const inicio = (B) => B.lotes.filter((l) => l.estado === 'ACTIVO' || (l.fecha_cierre || '') >= C.sumaDias(hoy(), -365)).map((l) => l.fecha_siembra).sort()[0] || `${hoy().slice(0, 4)}-01-01`;
  const filtros = (B) => `${C.fFecha('desde', 'Desde', true)}${C.fFecha('hasta', 'Hasta', true)}${C.fSel('tipo', 'Tipo de cultivo', [...new Set(B.lotes.map((l) => l.variedad_tipo).filter(Boolean))].sort().map((x) => [x, `Tomate ${cap(x).toLowerCase()}`]), { todos: 'Todos' })}${C.fSel('lote', 'Lote', B.lotes.map((l) => [l.id, `${l.codigo} · ${cap(l.variedad)}`]), { todos: 'Todos' })}`;
  U.CALC = { MODOS, clase, corto, partes, reparte, nomInv, celda, orden, unit, conRaya, detalle, fichas, cuenta, bar, porClave, mesCol, pintaGraf, todo, inicio, filtros, div: (a, b) => (b ? r2(a / b) : ''), suma };

  window.PANTALLAS['cul-calculo'] = (cont) => {
    let B, costos = [], cortes = [], ubi = [], casos = [], ops = [], insumos = new Map(), V = {}; const h = hoy();
    const fase = (n) => cap(U.datoEt(B, n)?.corto || ''), lo = (id) => B.lotes.find((l) => l.id === id);
    // Plantas perdidas: las retiradas de un invernadero (sin contar traslados ni el cierre) y las eliminadas por enfermedad que no se retiraron ahí.
    function perdidas(X) {
      const hijos = new Set(ubi.map((u) => u.origen_id).filter(Boolean)), re = ubi.filter((u) => u.fecha_salida && !hijos.has(u.id) && !/^(PASA A|CIERRE)/.test(u.motivo_salida || '')).map((u) => ({ lote_id: u.lote_id, fecha: u.fecha_salida, inv: u.invernadero_id, etapa: u.etapa, motivo: u.motivo_salida || 'SIN MOTIVO', n: num(u.plantas) }));
      const libres = [...re], ya = (k, p) => { const i = libres.findIndex((r) => r.lote_id === k.lote_id && r.fecha >= k.fecha && p && r.motivo.includes(p)); return i >= 0 && libres.splice(i, 1); };
      casos.filter((k) => num(k.eliminadas) > 0 && k.estado !== 'ANULADA').forEach((k) => { const p = B.plagas.find((y) => y.id === k.plaga_id)?.nombre; if (!ya(k, p)) re.push({ lote_id: k.lote_id, fecha: k.fecha, inv: U.VISTA.donde(X, k.lote_id, k.fecha)[0] || null, etapa: k.etapa, motivo: `ELIMINADAS POR ${p || 'ENFERMEDAD'}`, n: num(k.eliminadas) }); });
      const ido = new Map();
      return re.filter((r) => lo(r.lote_id)).sort((a, b) => a.fecha.localeCompare(b.fecha)).map((r, i) => {
        const l = lo(r.lote_id), antes = ido.get(l.id) || 0, vivas = Math.max(1, num(l.plantas) - antes), ac = suma(costos.filter((c) => c.lote_id === l.id && c.fecha <= r.fecha), (c) => c.valor); ido.set(l.id, antes + r.n);
        return { ...r, id: `d${i}`, l, etapa: U.etapaEn(B, l, r.fecha), cpp: ac / vivas, v: r2((ac / vivas) * r.n) };
      });
    }
    function calcula(ctx, f) {
      const X = ctx.INV, si = (x) => { const l = lo(x.lote_id); return l && x.fecha >= f.desde && x.fecha <= f.hasta && (!f.lote || String(l.id) === f.lote) && (!f.tipo || l.variedad_tipo === f.tipo) && (!f.etapa || String(x.etapa) === f.etapa); };
      const deInv = (x) => !ctx.invG || x.inv === ctx.invG, op = new Map(ops.map((o) => [o.id, o])), porP = new Map(ops.filter((o) => o.partida).map((o) => [o.partida, o]));
      const R = reparte(X, costos.filter(si).map((c) => ({ ...c, v: c.valor, q: c.cantidad })), ['v', 'q']).filter(deInv).map((c) => {
        const l = lo(c.lote_id), o = c.nomina_id ? op.get(`NÓMINA DE CULTIVO|${c.nomina_id}`) : porP.get(c.partida), p = insumos.get(c.producto_id);
        return { ...c, l, o, cl: clase(c.rubro), reg: registro(c), invN: nomInv(X, c.inv, l), poliza: c.partida || (o?.situacion === 'CONTABILIZADA' ? o.partida : '') || '', art: c.producto || c.descripcion, unidad: p?.unidad || '' };
      });
      const K = reparte(X, cortes.filter((k) => k.estado === 'VIGENTE' && si({ ...k, etapa: f.etapa })).map((k) => ({ ...k, kg: num(k.kg_grande) + num(k.kg_mediano) + num(k.kg_local) })), ['kg']).filter(deInv);
      const P = perdidas(X).filter((x) => si(x) && deInv(x)).map((x) => ({ ...x, invN: nomInv(X, x.inv, x.l) }));
      V = { R, K, P, total: suma(R, (x) => x.v) };
    }
    const lotesDe = (xs) => [...new Map(xs.map((x) => [x.lote_id, x.l])).values()].sort((a, b) => a.codigo.localeCompare(b.codigo));
    const plantasEn = (inv, ls) => ls.reduce((t, l) => t + ubi.filter((u) => u.lote_id === l.id && u.invernadero_id === inv && ubi.find((o) => o.id === u.origen_id)?.invernadero_id !== inv).reduce((a, u) => a + num(u.plantas), 0), 0);
    // Un renglón por grupo de la pestaña, con sus registros.
    function grupos(tab, f) {
      const G = new Map(), mete = (k, d, x) => { if (!G.has(k)) G.set(k, { k, ...d, xs: [] }); G.get(k).xs.push(x); }, { R, K, P } = V;
      const xs = CLASE[tab] ? R.filter((x) => x.cl === tab) : tab === 'danadas' ? P : R;
      xs.forEach((x) => {
        if (tab === 'planta') mete(x.l.variedad, { t: cap(x.l.variedad), sub: `Tomate ${cap(x.l.variedad_tipo || '').toLowerCase()}` }, x);
        else if (tab === 'inv') mete(x.invN, { t: x.invN, inv: x.inv }, x);
        else if (tab === 'fase') mete(x.etapa, { t: `${x.etapa}. ${fase(x.etapa)}`, o: x.etapa }, x);
        else if (tab === 'insumos' || tab === 'fert') mete(`${x.rubro}|${x.art}`, { t: cap(x.art), sub: cap(x.rubro) }, x);
        else if (tab === 'otros') mete(x.rubro, { t: cap(x.rubro) }, x);
        else if (tab === 'conta') mete(x.reg, { t: x.reg }, x);
        else mete(x.l.codigo, { t: x.l.codigo, sub: cap(x.l.variedad), l: x.l, lote_id: x.l.id }, x);
      });
      return [...G.values()].map((g, i) => {
        const ls = lotesDe(g.xs), de = (c) => suma(g.xs.filter((x) => x.cl === c), (x) => x.v), ks = tab === 'planta' ? K.filter((k) => lo(k.lote_id).variedad === g.k) : tab === 'lote' ? K.filter((k) => k.lote_id === g.lote_id) : tab === 'inv' ? K.filter((k) => k.inv === g.inv) : [];
        const pl = tab === 'inv' && g.inv ? plantasEn(g.inv, ls) : suma(ls, (l) => l.plantas);
        return { ...g, id: `g${i}`, ls, v: suma(g.xs, (x) => x.v), q: g.xs.reduce((t, x) => t + num(x.q), 0), pl, kg: f.etapa ? 0 : suma(ks, (k) => k.kg), insumos: de('insumos'), fert: de('fert'), nominas: de('nominas'), otros: de('otros'), con: suma(g.xs.filter((x) => x.poliza), (x) => x.v) };
      }).sort((a, b) => (tab === 'fase' ? a.o - b.o : tab === 'lote' || tab === 'nominas' || tab === 'danadas' ? a.t.localeCompare(b.t) : b.v - a.v));
    }
    const pct = (g) => (V.total ? g.v / V.total : 0), div = (a, b) => (b ? r2(a / b) : '');
    function colsR(tab, gs) {
      const tot = suma(gs, (g) => g.v), par = conRaya('% del total', (g) => (tot ? g.v / tot : 0)), comp = [...Object.entries(CLASE).map(([k, t]) => [`${t} Q`, 'monto', (g) => g[k]]), ['Costo total Q', 'monto', (g) => g.v], conRaya('% del total', pct), unit('Costo por planta Q', (g) => div(g.v, g.pl))], fruta = [['Fruta kg', 'numero', (g) => (g.kg ? Math.round(g.kg) : '')], unit('Costo por kg Q', (g) => div(g.v, g.kg))], L = ['Lotes', 'numero', (g) => g.ls.length], PL = ['Plantas', 'numero', (g) => g.pl];
      if (tab === 'planta') return [['Tipo de cultivo', 'texto', (g) => g.sub], ['Variedad', 'texto', (g) => g.t], L, PL, ...comp, ...fruta];
      if (tab === 'lote') return [['Lote', 'texto', (g) => g.t], ['Variedad', 'texto', (g) => g.sub], ['Fase actual', 'texto', (g) => (g.l.estado === 'CERRADO' ? 'Cerrado' : fase(U.etapa(B, g.l)))], PL, ...comp, ...fruta];
      if (tab === 'inv') return [['Invernadero', 'texto', (g) => g.t], ['Lotes', 'texto', (g) => g.ls.map((l) => l.codigo).join(', ')], PL, ...comp, ...fruta];
      if (tab === 'fase') return [['Fase', 'texto', (g) => g.t], L, PL, ...comp];
      if (tab === 'insumos' || tab === 'fert') return [[tab === 'fert' ? 'Fertilizante' : 'Insumo', 'texto', (g) => g.t], ...(tab === 'fert' ? [] : [['Clase', 'texto', (g) => g.sub]]), L, ['Registros', 'numero', (g) => g.xs.length], ['Cantidad', 'numero', (g) => (g.q ? r2(g.q) : '')], ['Unidad', 'texto', (g) => cap(g.xs[0].unidad)], unit('Costo unitario Q', (g) => div(g.v, g.q)), ['Costo total Q', 'monto', (g) => g.v], par];
      if (tab === 'nominas') { const de = (g, r) => suma(g.xs.filter((x) => x.reg === r), (x) => x.v), hr = (g) => r2(g.xs.filter((x) => x.reg !== 'Gasto').reduce((t, x) => t + num(x.q), 0)); return [['Lote', 'texto', (g) => g.t], ['Variedad', 'texto', (g) => g.sub], ['Horas', 'numero', hr], ['Nómina Q', 'monto', (g) => de(g, 'Nómina')], ['Labores Q', 'monto', (g) => de(g, 'Labor')], ['Cuadrillas Q', 'monto', (g) => de(g, 'Gasto')], ['Costo total Q', 'monto', (g) => g.v], unit('Costo por hora Q', (g) => div(de(g, 'Nómina') + de(g, 'Labor'), hr(g))), par]; }
      if (tab === 'otros') return [['Gasto', 'texto', (g) => g.t], L, ['Registros', 'numero', (g) => g.xs.length], ['Costo total Q', 'monto', (g) => g.v], par, unit('Costo por planta Q', (g) => div(g.v, g.pl))];
      if (tab === 'danadas') { const n = (g) => suma(g.xs, (x) => x.n), mayor = (g) => { const m = new Map(); g.xs.forEach((x) => m.set(x.motivo, (m.get(x.motivo) || 0) + x.n)); return cap([...m].sort((a, b) => b[1] - a[1])[0][0]); }; return [['Lote', 'texto', (g) => g.t], ['Variedad', 'texto', (g) => g.sub], ['Plantas del lote', 'numero', (g) => g.pl], ['Plantas dañadas', 'numero', n], ['% dañado', 'porcentaje', (g) => (g.pl ? n(g) / g.pl : 0)], ['Causa principal', 'texto', mayor], unit('Costo por planta Q', (g) => div(g.v, n(g))), ['Costo perdido Q', 'monto', (g) => g.v]]; }
      return [['Registro', 'texto', (g) => g.t], ['Registros', 'numero', (g) => g.xs.length], ['Pólizas', 'numero', (g) => new Set(g.xs.map((x) => x.poliza).filter(Boolean)).size], ['Costo total Q', 'monto', (g) => g.v], ['Contabilizado Q', 'monto', (g) => g.con], ['Pendiente Q', 'monto', (g) => r2(g.v - g.con)], conRaya('% contabilizado', (g) => (g.v ? g.con / g.v : 0))];
    }
    function colsD(tab) {
      const F = ['Fecha', 'texto', (x) => dia(x.fecha)], LO = ['Lote', 'texto', (x) => x.l.codigo], IN = ['Invernadero', 'texto', (x) => x.invN], FA = ['Fase', 'texto', (x) => fase(x.etapa)];
      if (tab === 'danadas') return [F, IN, FA, ['Causa', 'texto', (x) => cap(x.motivo)], ['Plantas', 'numero', (x) => x.n], unit('Costo por planta Q', (x) => r2(x.cpp)), ['Costo perdido Q', 'monto', (x) => x.v]];
      const hr = tab === 'nominas', art = tab === 'insumos' || tab === 'fert', DE = ['Descripción', 'texto', (x) => (!art && x.producto ? `${cap(x.producto)} · ${cap(x.descripcion)}` : cap([x.descripcion, x.proveedor].filter(Boolean).join(' · ')))];
      return [F, ...(tab === 'conta' ? [] : [['Registro', 'texto', (x) => x.reg]]), ...(tab === 'lote' || hr ? [] : [LO]), ...(tab === 'inv' ? [] : [IN]), ...(tab === 'fase' ? [] : [FA]), ...(DIM.has(tab) || tab === 'conta' ? [['Clase', 'texto', (x) => CLASE[x.cl]]] : []), DE, [hr ? 'Horas' : 'Cantidad', 'numero', (x) => (num(x.q) ? r2(x.q) : '')], ...(tab === 'conta' ? [] : [unit(hr ? 'Costo por hora Q' : 'Costo unitario Q', (x) => div(x.v, num(x.q)))]), ['Costo Q', 'monto', (x) => x.v], ['Póliza', 'texto', (x) => x.poliza || 'Pendiente', (x) => (x.poliza ? (x.o ? `<button type="button" class="ivc-l cca-p" data-a="poliza" data-k="${esc(x.o.id)}">${esc(x.poliza)}</button>` : esc(x.poliza)) : chip('Pendiente', 'a'))]];
    }
    function graficas(tab, gs) {
      const Z = window.GRAFICAS, { AZUL, VERDE, NARANJA } = Z.COLORES, xs = gs.flatMap((g) => g.xs), nom = (g) => g.t;
      const por = (k, v = (x) => x.v) => porClave(xs, k, v), mes = (t, ss) => mesCol(t, xs, ss);
      const cl = bar('Costo por clase', por((x) => CLASE[x.cl]), NARANJA), mm = mes('Costo por mes', [['Costo', AZUL, (x) => x.v]]), lote = bar('Costo por lote', por((x) => x.l.codigo), VERDE), fa = bar('Costo por fase', por((x) => fase(x.etapa)), NARANJA);
      if (DIM.has(tab)) return [bar({ planta: 'Costo por variedad', lote: 'Costo por lote', inv: 'Costo por invernadero', fase: 'Costo por fase' }[tab], gs.map((g) => [nom(g), g.v]), AZUL), cl, bar('Costo por planta', gs.map((g) => [nom(g), g.pl ? g.v / g.pl : 0]), VERDE, 2), mm];
      if (tab === 'insumos' || tab === 'fert') return [bar(tab === 'fert' ? 'Costo por fertilizante' : 'Los 10 insumos de mayor costo', gs.map((g) => [nom(g), g.v]), AZUL, tab === 'fert' ? 1 : 2), tab === 'fert' ? fa : bar('Costo por clase de insumo', por((x) => cap(x.rubro)), NARANJA), lote, mm];
      if (tab === 'nominas') return [lote, bar('Costo por tipo de registro', por((x) => (x.reg === 'Gasto' ? 'Cuadrillas' : x.reg === 'Labor' ? 'Labores' : x.reg)), AZUL), fa, mm];
      if (tab === 'otros') return [bar('Costo por gasto', gs.map((g) => [nom(g), g.v]), AZUL), lote, fa, mm];
      if (tab === 'danadas') return [bar('Plantas dañadas por causa', por((x) => cap(x.motivo), (x) => x.n), NARANJA, 0), bar('Costo perdido por lote', gs.map((g) => [nom(g), g.v]), AZUL), bar('Plantas dañadas por invernadero', por((x) => x.invN, (x) => x.n), VERDE, 0), mes('Costo perdido por mes', [['Costo perdido', AZUL, (x) => x.v]])];
      return [mes('Contabilizado y pendiente por mes', [['Contabilizado', VERDE, (x) => (x.poliza ? x.v : 0)], ['Pendiente', NARANJA, (x) => (x.poliza ? 0 : x.v)]]), bar('Costo contabilizado por registro', gs.map((g) => [nom(g), g.con]), AZUL), bar('Costo pendiente por registro', gs.map((g) => [nom(g), r2(g.v - g.con)]), NARANJA) || bar('Pólizas por registro', gs.map((g) => [nom(g), new Set(g.xs.map((x) => x.poliza).filter(Boolean)).size]), NARANJA, 0), bar('Costo contabilizado por lote', por((x) => x.l.codigo, (x) => (x.poliza ? x.v : 0)), VERDE)];
    }
    const vista = (f) => { const gs = grupos(f.tab, f); return f.g && gs.some((g) => g.t === f.g) ? gs.filter((g) => g.t === f.g) : gs; };
    let G = [];
    pantalla(cont, { titulo: 'Cálculo de costos', icono: 'ti-calculator', f: { desde: '', hasta: h, lote: '', tipo: '', etapa: '', tab: 'planta', mod: 'res', g: '' }, empresa: (ctx, f) => { f.lote = f.tipo = f.g = f.desde = ''; },
      cargar: async (ctx, f) => {
        const ins = ctx.sb.from('cul_insumos').select('id, unidad').eq('localidad_id', ctx.sel.loc);
        // Sin limitar por invernadero: el costo de una planta perdida suma todo lo gastado antes en su lote.
        [B, costos, cortes, ubi, casos] = await Promise.all([U.base(ctx, { cerrados: true }), todo(ctx, 'cul_costos_resumen', 'fecha', (q) => q.eq('estado', 'VIGENTE')), todo(ctx, 'cul_cortes', 'fecha'), todo(ctx, 'cul_ubicaciones', 'fecha_entrada', (q) => q.eq('estado', 'VIGENTE')), todo(ctx, 'cul_casos', 'fecha')]);
        insumos = new Map((await C.leerTodo(() => ins.order('id')).catch(() => [])).map((x) => [x.id, x]));
        if (!f.desde) f.desde = inicio(B);
        ops = (await rpc(ctx, 'cul_operaciones', { p_loc: ctx.sel.loc, p_desde: f.desde, p_hasta: f.hasta || h }).catch(() => [])) || [];
      },
      filtros: (ctx) => [`${filtros(B)}${C.fSel('etapa', 'Fase', B.etapas.map((e) => [e.numero, `${e.numero}. ${cap(e.corto)}`]), { todos: 'Todas' })}`, C.EXP],
      pintar: (ctx, f) => {
        if (U.bienvenida(ctx, B)) return;
        calcula(ctx, f); const { R, K, P, total } = V, ls = lotesDe(R), pl = suma(ls, (l) => l.plantas), kg = f.etapa ? 0 : suma(K, (k) => k.kg), m2 = suma(ls, (l) => l.area_m2), con = suma(R.filter((x) => x.poliza), (x) => x.v), cu = (k) => new Set(R.map(k)).size, de = (c) => Q(suma(R.filter((x) => x.cl === c), (x) => x.v));
        if (f.g && !grupos(f.tab, f).some((g) => g.t === f.g)) f.g = ''; G = vista(f);
        const VAL = { planta: () => cuenta(cu((x) => x.l.variedad), 'variedad', 'variedades'), lote: () => cuenta(ls.length, 'lote', 'lotes'), inv: () => cuenta(cu((x) => x.invN), 'invernadero', 'invernaderos'), fase: () => cuenta(cu((x) => x.etapa), 'fase', 'fases'), insumos: () => de('insumos'), fert: () => de('fert'), nominas: () => de('nominas'), otros: () => de('otros'), danadas: () => Q(suma(P, (x) => x.v)), conta: () => (total ? `${dec((con / total) * 100, 1)} %` : '—') };
        ctx.pDet.innerHTML = `<div class="cul">${U.kpis([[Q(total), 'Costo total'], [pl ? Q(total / pl) : '—', 'Costo por planta'], [kg ? Q(total / kg) : '—', 'Costo por kg cortado'], [m2 ? Q(total / m2) : '—', 'Costo por m²'], [ent(pl), 'Plantas'], [String(ls.length), ls.length === 1 ? 'Lote' : 'Lotes']])}
          ${fichas(FICHAS, TABS, ICO, f.tab, VAL)}<div class="cul-acc">${U.segs('mod', MODOS, f.mod)}${f.g ? boton('todos', `${esc(f.g)}: ver todos`, 'ti-x') : ''}${f.mod === 'graf' ? '<span class="cul-der" data-gr-aqui></span>' : `<span class="cul-s cul-der">${NOTA[f.tab]}</span>`}</div>${f.mod === 'det' && G.length ? detalle(colsD(f.tab), G) : '<div class="cul-z"></div>'}</div>`;
        const z = ctx.pDet.querySelector('.cul-z'); if (!z) return;
        if (f.mod === 'graf') { return pintaGraf(z, graficas(f.tab, G)); }
        C.tabla(z, colsR(f.tab, G), G, { total: true, clic: true, vacio: f.tab === 'danadas' ? 'Sin plantas dañadas en el periodo.' : 'Sin costos en el periodo.' });
      },
      clic: (e, ctx, f) => { const tr = f.mod === 'res' && e.target.closest('.cul-z tr[data-id]'), g = tr && G.find((x) => x.id === tr.dataset.id); if (g) { f.g = g.t; f.mod = 'det'; ctx.pintar(); } },
      accion: async (a, el, ctx, f) => {
        if (await U.comunes(a, ctx, B)) return null;
        if (a === 'tab') { Object.assign(f, { tab: el.dataset.k, g: '' }); return ctx.pintar(); }
        if (a === 'mod') { f.mod = el.dataset.k; if (f.mod === 'res') f.g = ''; return ctx.pintar(); }
        if (a === 'todos') { f.g = ''; return ctx.pintar(); }
        if (a === 'poliza') { const o = ops.find((x) => x.id === el.dataset.k); return o && U.verPoliza(o, B.etapas); }
        if (a !== 'pdf' && a !== 'excel') return null;
        const t = TABS.find(([k]) => k === f.tab)[1], det = f.mod === 'det', pr = [`Del ${dia(f.desde)} al ${dia(f.hasta)}`, det ? 'Detallado' : 'Resumido', ...(f.lote ? [`Lote: ${lo(Number(f.lote))?.codigo}`] : []), ...(f.tipo ? [`Tipo de cultivo: ${cap(f.tipo)}`] : []), ...(f.etapa ? [`Fase: ${fase(Number(f.etapa))}`] : [])];
        return C.exportar(ctx, a, { titulo: `Cálculo de costos · ${t}`, hoja: 'Cálculo de costos', parametros: pr, ...(det ? { cols: colsD(f.tab), filas: G.flatMap((g) => orden(g.xs)), grupos: G.map((g) => ({ titulo: [g.t, g.sub].filter(Boolean).join(' · '), filas: orden(g.xs) })) } : { cols: colsR(f.tab, G), filas: G }) });
      } });
  };
})();
