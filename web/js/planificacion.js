// Planificación de producción y venta, y su comparación con lo ejecutado (script 754).
//   Un solo motor para Administración Avícola, Administración de Cultivos y Administración de Concentrados (script 808): cada módulo dice qué campos tiene una línea y de dónde sale lo ejecutado.
//   Cada registro ejecutado cuenta una sola vez, en la línea más específica que le corresponde; lo que no tiene línea sale como «Sin planificar».
(function () {
  const C = window.CRE, U = window.CUL, A = window.AVI, Z = window.GRAFICAS, X = U.CALC, { esc, num, r2, Q, boton, aviso, hoy, sumaDias, diasEntre } = C, { cap, dia, ent, dec, chip, ibtn, segs, kpis, pedir } = U, COL = Z.COLORES;
  const suma = (xs, f) => xs.reduce((t, x) => t + num(f(x)), 0), grupo = (xs, k) => xs.reduce((m, x) => { const q = k(x); if (!m.has(q)) m.set(q, []); m.get(q).push(x); return m; }, new Map()), limpio = (s) => cap(s || '').replace(/^Ejemplo · /, ''), txt = (a, b) => String(a).localeCompare(String(b), 'es', { numeric: true });
  const TIPOS = [['PRODUCCIÓN', 'Producción'], ['VENTA', 'Venta']], PR = 'PRODUCCIÓN', VE = 'VENTA', per = (a, b) => (a === b ? dia(a) : `${dia(a)} al ${dia(b)}`), monto = (t, v) => [t, 'monto', v];
  const falta = (e) => (['PGRST202', 'PGRST205', '42P01', '42883'].includes(e?.code) && /planific/.test(e.message || '') ? new Error('Falta instalar el script 754 (planificación de producción y venta) en Supabase.') : e);

  // ================= Lo propio de cada módulo =================
  const AVI = {
    pre: 'avi', lugar: 'Galpón', lugares: 'galpones', k: 'galpon_id', grande: 'cartones de huevo', esGrande: (x) => x.clase === 'HUEVO', clase0: { [PR]: 'HUEVO', [VE]: 'HUEVO' }, bases: [], sinLugar: 'Toda la granja',
    pantalla: (cont, op) => A.pantalla(cont, op),
    cargar: async (ctx) => { const B = await A.base(ctx, ['diario', 'huevos', 'movs', 'ventas', 'venta_lineas']); B.cv = num(B.par.huevos_carton) || 30; return B; }, vacio: (ctx, B) => A.inicio(ctx, B),
    clases: { [PR]: ['HUEVO', 'CONCENTRADO'], [VE]: ['HUEVO', 'GALLINA', 'CONCENTRADO', 'MATERIA PRIMA', 'GALLINAZA'] }, nomC: (c) => A.CL[c] || cap(c), un: (c) => ({ HUEVO: 'cartones', GALLINA: 'gallinas' })[c] || 'quintales', unT: (c) => ({ HUEVO: 'Cartones', GALLINA: 'Gallinas' })[c] || 'Quintales',
    campos: [
      { k: 'galpon_id', t: 'Galpón', op: (B) => A.opG(B).sort((a, b) => txt(a[1], b[1])), n: (B, id) => A.nomG(B.G.get(id)), si: (l) => (l.tipo === PR ? l.clase === 'HUEVO' : ['GALLINA', 'GALLINAZA'].includes(l.clase)), vacio: 'Toda la granja' },
      { k: 'tamano_id', t: 'Tamaño', op: (B) => B.tamanos.filter((x) => x.activo).map((x) => [x.id, cap(x.nombre)]), n: (B, id) => cap(B.T.get(id)?.nombre || ''), si: (l) => l.clase === 'HUEVO', vacio: 'Todos' },
      { k: 'insumo_id', t: 'Producto', op: (B, l) => A.opI(B, l.clase === 'CONCENTRADO' ? 'ALIMENTO' : 'MATERIA PRIMA'), n: (B, id) => A.nomI(B, id), si: (l) => ['CONCENTRADO', 'MATERIA PRIMA'].includes(l.clase), vacio: 'Todos' }],
    nom: (B, x) => [AVI.nomC(x.clase), x.tamano_id ? cap(B.T.get(x.tamano_id)?.nombre || '') : '', x.insumo_id ? A.nomI(B, x.insumo_id) : ''].filter(Boolean).join(' · ').replace(/^(Concentrado|Materia prima) · /, ''),
    deLugar: (B, x) => A.nomG(B.G.get(x.galpon_id)),
    // El huevo producido sale del registro diario por galpón; si el plan lo pide por tamaño, sale de la clasificación.
    ejecutado: (B, ls) => {
      const e = (B._ej ||= {}), porT = ls.some((l) => l.tipo === PR && l.clase === 'HUEVO' && l.tamano_id), cv = B.cv;
      e.con ||= B.movs.filter((m) => m.tipo === 'MEZCLA' && num(m.cantidad) > 0 && B.I.get(m.insumo_id)?.tipo === 'ALIMENTO').map((m) => ({ id: `m${m.id}`, tipo: PR, clase: 'CONCENTRADO', fecha: m.fecha, insumo_id: m.insumo_id, q: num(m.cantidad) / 100, v: 0, doc: 'Mezcla' }));
      e.ven ||= B.venta_lineas.filter((l) => B.V.has(l.venta_id)).map((l) => { const v = B.V.get(l.venta_id), u = num(l.unidades); return { id: `v${l.id}`, tipo: VE, clase: l.clase, fecha: v.fecha, galpon_id: ['GALLINA', 'GALLINAZA'].includes(l.clase) ? l.galpon_id : null, tamano_id: l.clase === 'HUEVO' ? l.tamano_id : null, insumo_id: ['CONCENTRADO', 'MATERIA PRIMA'].includes(l.clase) ? l.insumo_id : null, cliente: v.cliente, q: l.clase === 'HUEVO' ? u / cv : ['CONCENTRADO', 'MATERIA PRIMA'].includes(l.clase) ? u / 100 : u, v: num(l.valor), doc: v.documento || `Venta ${v.numero}` }; });
      const hu = porT ? (e.cla ||= B.huevos.filter((x) => x.tipo === 'CLASIFICACIÓN').map((x) => ({ id: `h${x.id}`, tipo: PR, clase: 'HUEVO', fecha: x.fecha, galpon_id: x.galpon_id, tamano_id: x.tamano_id, q: num(x.cantidad) / cv, v: 0, doc: 'Clasificación' }))) : (e.dia ||= B.diario.map((x) => ({ id: `d${x.id}`, tipo: PR, clase: 'HUEVO', fecha: x.fecha, galpon_id: x.galpon_id, q: (num(x.huevos) - num(x.rotos)) / cv, v: 0, doc: 'Registro diario' })));
      return [...hu, ...e.con, ...e.ven].filter((x) => x.q > 0);
    },
    llave: (x) => ({ tipo: x.tipo, clase: x.clase, galpon_id: x.tipo === PR ? x.galpon_id : null, tamano_id: x.tamano_id, insumo_id: x.insumo_id }),
    filtroLugar: (B) => C.fSel('lug', 'Galpón', A.opG(B, true).sort((a, b) => txt(a[1], b[1])), { todos: 'Todos' })
  };
  const CAL = [['GRANDE', 'Grande'], ['MEDIANO', 'Mediano'], ['LOCAL', 'Mercado local']], MER = [['LOCAL', 'Mercado local'], ['EXPORTACIÓN', 'Exportación']], de = (op, k) => op.find(([x]) => x === k)?.[1] || '';
  const CUL = {
    pre: 'cul', lugar: 'Lote', lugares: 'lotes', k: 'lote_id', grande: 'kilos', esGrande: () => true, clase0: { [PR]: 'TOMATE', [VE]: 'TOMATE' }, bases: [['LOTES', 'Rendimiento esperado de los lotes']], sinLugar: 'Todos los lotes',
    pantalla: (cont, op) => U.pantalla(cont, op),
    // Los lotes se leen completos: el filtro de invernadero se aplica después de asignar cada registro a su línea.
    cargar: async (ctx) => {
      const g = ctx.invG, vig = (q) => q.eq('estado', 'VIGENTE'); let B, cortes, ventas; ctx.invG = null;
      try { [B, cortes, ventas] = await Promise.all([U.base(ctx, { cerrados: true }), X.todo(ctx, 'cul_cortes', 'fecha', vig), X.todo(ctx, 'cul_ventas', 'fecha', vig)]); } finally { ctx.invG = g; }
      B.L = new Map(B.lotes.map((l) => [l.id, l])); return Object.assign(B, { cortes, ventas });
    }, vacio: (ctx, B) => U.bienvenida(ctx, B),
    clases: { [PR]: ['TOMATE'], [VE]: ['TOMATE'] }, nomC: () => 'Tomate', un: () => 'kg', unT: () => 'Kilos',
    campos: [
      { k: 'variedad_id', t: 'Variedad', op: (B) => B.variedades.filter((v) => v.activo).map((v) => [v.id, cap(v.nombre)]), n: (B, id) => cap(B.variedades.find((v) => v.id === id)?.nombre || ''), si: (l) => !l.lote_id, vacio: 'Todas' },
      { k: 'lote_id', t: 'Lote', op: (B) => B.lotes.map((l) => [l.id, `${l.codigo} · ${cap(l.variedad)}`]), n: (B, id) => B.L.get(id)?.codigo || '', vacio: 'Todos', dibuja: true },
      { k: 'calidad', t: 'Calidad', op: () => CAL, n: (B, k) => de(CAL, k), si: (l) => l.tipo === PR, vacio: 'Todas' },
      { k: 'mercado', t: 'Mercado', op: () => MER, n: (B, k) => de(MER, k), si: (l) => l.tipo === VE, vacio: 'Todos' }],
    nom: (B, x) => [cap(B.variedades.find((v) => v.id === x.variedad_id)?.nombre || '') || 'Tomate', de(CAL, x.calidad), de(MER, x.mercado)].filter(Boolean).join(' · '),
    deLugar: (B, x) => B.L.get(x.lote_id)?.codigo || '',
    ejecutado: (B) => (B._ej ||= [...B.cortes.flatMap((c) => CAL.map(([k]) => ({ id: `c${c.id}${k}`, tipo: PR, clase: 'TOMATE', fecha: c.fecha, lote_id: c.lote_id, variedad_id: B.L.get(c.lote_id)?.variedad_id, calidad: k, q: num(c[{ GRANDE: 'kg_grande', MEDIANO: 'kg_mediano', LOCAL: 'kg_local' }[k]]), v: 0, doc: `Corte ${c.numero}` }))), ...B.ventas.map((v) => ({ id: `v${v.id}`, tipo: VE, clase: 'TOMATE', fecha: v.fecha, lote_id: v.lote_id, variedad_id: B.L.get(v.lote_id)?.variedad_id, mercado: v.embarque_id ? 'EXPORTACIÓN' : 'LOCAL', cliente: v.cliente, q: num(v.kg), v: num(v.valor), doc: v.documento || 'Venta' }))].filter((x) => x.q > 0 && B.L.has(x.lote_id))),
    llave: (x) => ({ tipo: x.tipo, clase: x.clase, variedad_id: x.variedad_id, lote_id: x.lote_id, mercado: x.mercado }),
    filtroLugar: (B) => C.fSel('lug', 'Lote', B.lotes.map((l) => [l.id, `${l.codigo} · ${cap(l.variedad)}`]), { todos: 'Todos' }),
    // Lo que se espera cortar de cada lote, repartido por igual entre su primer y su último día de cosecha.
    esperado: (B, a, b) => B.lotes.filter((l) => l.estado === 'ACTIVO' && num(l.rendimiento_esperado)).flatMap((l) => {
      const i = U.cosechaEl(B, l), z = U.fin(l, B.etapas[6]), n = diasEntre(i, z) + 1, d = diasEntre(i > a ? i : a, z < b ? z : b) + 1; if (d <= 0 || n <= 0) return [];
      const q = Math.round((num(l.rendimiento_esperado) * d) / n), o = { desde: i > a ? i : a, hasta: z < b ? z : b, clase: 'TOMATE', lote_id: l.id, variedad_id: l.variedad_id, cantidad: q }; return q ? [{ ...o, tipo: PR, precio: 0 }, { ...o, tipo: VE, precio: num(l.precio_esperado), mercado: l.destino === 'MERCADO LOCAL' ? 'LOCAL' : 'EXPORTACIÓN' }] : [];
    })
  };

  // Concentrados usa los mismos planes de la bodega de alimento (avi_*); window.CON se carga después de este archivo.
  const nomP = (B, id) => window.CON.nI(B, id), CON = {
    pre: 'con', bd: 'avi', mod: 'concentrados', lugar: 'Línea', lugares: 'líneas', k: 'linea_id', grande: 'quintales', esGrande: () => true, clase0: { [PR]: 'CONCENTRADO', [VE]: 'CONCENTRADO' }, bases: [], sinLugar: 'Toda la planta',
    pantalla: (cont, op) => window.CON.pantalla(cont, op), cargar: (ctx) => window.CON.base(ctx, ['ordenes', 'ventas', 'venta_lineas']), vacio: (ctx, B) => window.CON.inicio(ctx, B), comunes: (...x) => window.CON.comunes(...x),
    clases: { [PR]: ['CONCENTRADO'], [VE]: ['CONCENTRADO', 'MATERIA PRIMA'] }, nomC: (c) => cap(c), un: () => 'quintales', unT: () => 'Quintales',
    campos: [
      { k: 'linea_id', t: 'Línea', op: (B) => B.lineas.filter((l) => l.activo).map((l) => [l.id, cap(l.nombre)]), n: (B, id) => window.CON.nL(B, id), si: (l) => l.tipo === PR, vacio: 'Toda la planta' },
      { k: 'insumo_id', t: 'Producto', op: (B, l) => A.opI(B, l.clase === 'CONCENTRADO' ? 'ALIMENTO' : 'MATERIA PRIMA'), n: nomP, vacio: 'Todos' }],
    nom: (B, x) => (x.insumo_id ? nomP(B, x.insumo_id) : cap(x.clase)), deLugar: (B, x) => (x.linea_id ? window.CON.nL(B, x.linea_id) : ''),
    // Lo producido sale de las libras mezcladas de cada orden; lo vendido, de las líneas de venta.
    ejecutado: (B) => (B._ej ||= [...B.ordenes.filter((o) => window.CON.vig(o) && num(o.mezcladas_lb) > 0).map((o) => ({ id: `o${o.id}`, tipo: PR, clase: 'CONCENTRADO', fecha: o.fecha, linea_id: o.linea_id, insumo_id: o.fo?.insumo_id || null, q: num(o.mezcladas_lb) / 100, v: 0, doc: `Lote ${o.lote}` })),
      ...B.venta_lineas.filter((l) => ['CONCENTRADO', 'MATERIA PRIMA'].includes(l.clase) && B.VE.has(l.venta_id) && window.CON.vig(B.VE.get(l.venta_id))).map((l) => { const v = B.VE.get(l.venta_id); return { id: `v${l.id}`, tipo: VE, clase: l.clase, fecha: v.fecha, insumo_id: l.insumo_id, cliente: v.cliente, q: num(l.unidades) / 100, v: num(l.valor), doc: v.documento || `Venta ${v.numero}` }; })].filter((x) => x.q > 0)),
    llave: (x) => ({ tipo: x.tipo, clase: x.clase, linea_id: x.linea_id, insumo_id: x.insumo_id }),
    filtroLugar: (B) => C.fSel('lug', 'Línea', B.lineas.map((l) => [l.id, cap(l.nombre)]), { todos: 'Todas' })
  };
  AVI.mod = 'avicola'; AVI.comunes = (...x) => A.comunes(...x); CUL.mod = 'cultivo';

  // ================= Motor =================
  const leer = async (ctx, M) => {
    const t = (n, o) => C.leerTodo(() => ctx.sb.from(`${M.bd || M.pre}_${n}`).select('*').eq('localidad_id', ctx.sel.loc).order(o).order('id')).catch((e) => { throw falta(e); });
    const [B, planes, lineas] = await Promise.all([M.cargar(ctx), t('planificaciones', 'desde'), t('planificacion_lineas', 'id')]), m = grupo(lineas, (l) => l.plan_id);
    planes.forEach((p) => { p.ls = (m.get(p.id) || []).map((l) => ({ ...l, desde: l.desde || p.desde, hasta: l.hasta || p.hasta })); }); return { B, planes, vig: planes.filter((p) => p.estado === 'VIGENTE') };
  };
  const CK = (M) => [...M.campos.map((c) => c.k), 'cliente'];
  const cabe = (M, l, x) => l.tipo === x.tipo && l.clase === x.clase && CK(M).every((k) => l[k] == null || (k === 'cliente' ? String(l[k]).toUpperCase() === String(x[k] || '').toUpperCase() : l[k] === x[k])), peso = (M, l) => CK(M).filter((k) => l[k] != null).length;
  // Planificado contra ejecutado de un plan entre dos fechas. Cada línea tiene sus propias fechas: si se elige parte del periodo, lo planificado se toma en proporción a sus días.
  const mayor = (a, b) => (a > b ? a : b), menor = (a, b) => (a < b ? a : b), dias = (a, b) => Math.max(0, diasEntre(a, b) + 1);
  function compara(ctx, M, D, p, a, b, f = {}) {
    const h = hoy(), B = D.B, n = dias(a, b), van = Math.min(n, dias(a, h));
    let ls = p.ls.map((l) => { const la = mayor(a, l.desde), lb = menor(b, l.hasta), tot = dias(l.desde, l.hasta), nd = dias(la, lb), fr = nd / tot, fh = Math.min(nd, dias(la, h)) / tot; return { ...l, la, lb, nd, q: num(l.cantidad) * fr, pv: num(l.valor) * fr, qh: num(l.cantidad) * fh, vh: num(l.valor) * fh, xs: [] }; }); const orden = [...ls].sort((x, y) => peso(M, y) - peso(M, x) || x.id - y.id), extra = new Map();
    M.ejecutado(B, p.ls).filter((x) => x.fecha >= a && x.fecha <= b).forEach((x) => {
      const ys = orden.filter((y) => cabe(M, y, x)), l = ys.find((y) => x.fecha >= y.desde && x.fecha <= y.hasta) || ys[0]; if (l) return l.xs.push(x);
      const o = M.llave(x), k = JSON.stringify(o); if (!extra.has(k)) extra.set(k, { id: `s${extra.size}`, ...o, sp: true, la: a, lb: b, nd: 0, precio: 0, q: 0, pv: 0, qh: 0, vh: 0, xs: [] }); return extra.get(k).xs.push(x);
    });
    ls = ls.concat([...extra.values()]);
    // Una línea cuyas fechas quedan fuera de lo elegido solo se muestra si tiene registros.
    ls = ls.filter((l) => l.sp || l.nd || l.xs.length);
    if (f.lug) ls = ls.filter((l) => String(l[M.k]) === f.lug);
    // Un lote en dos invernaderos se reparte por plantas, igual que en el cálculo de costos.
    if (M === CUL && ctx.invG) { const V = ctx.INV, pr = (id, d) => suma(X.partes(V, id, d).filter(([i]) => i === ctx.invG), ([, w]) => w); ls = ls.filter((l) => l.lote_id).map((l) => { const w = pr(l.lote_id, b < h ? b : h); return { ...l, q: l.q * w, pv: l.pv * w, qh: l.qh * w, vh: l.vh * w, xs: l.xs.map((x) => { const y = pr(x.lote_id, x.fecha); return { ...x, q: x.q * y, v: x.v * y }; }).filter((x) => x.q > 0) }; }).filter((l) => l.q || l.xs.length); }
    ls.forEach((l) => {
      l.eq = suma(l.xs, (x) => x.q); l.ev = r2(suma(l.xs, (x) => x.v)); l.pv = r2(l.pv); l.p = num(l.precio); l.ep = l.eq ? l.ev / l.eq : 0; l.c = l.q ? l.eq / l.q : null; l.nom = M.nom(B, l); l.lug = M.deLugar(B, l) || (l.sp ? '' : M.sinLugar); l.ec = r2((l.eq - l.q) * l.p); l.epx = r2(l.ev - l.pv - l.ec); l.est = estado(l, l.la, l.lb, h); const fs = l.xs.map((x) => x.fecha).sort(); l.ea = fs[0] || ''; l.ez = fs.at(-1) || '';
    });
    ls.sort((x, y) => (x.sp ? 1 : 0) - (y.sp ? 1 : 0) || M.clases[x.tipo].indexOf(x.clase) - M.clases[y.tipo].indexOf(y.clase) || txt(x.lug, y.lug) || y.pv - x.pv || y.q - x.q || txt(x.nom, y.nom));
    return { p, a, b, n, van, ls, tiempo: n ? van / n : 0, pro: ls.filter((l) => l.tipo === PR), ven: ls.filter((l) => l.tipo === VE), ...totales(M, ls) };
  }
  function totales(M, ls) { const g = ls.filter((l) => l.tipo === PR && M.esGrande(l)), v = ls.filter((l) => l.tipo === VE); return { q: suma(g, (l) => l.q), eq: suma(g, (l) => l.eq), qh: suma(g, (l) => l.qh), pv: r2(suma(v, (l) => l.pv)), ev: r2(suma(v, (l) => l.ev)), vh: r2(suma(v, (l) => l.vh)) }; }
  function estado(l, a, b, h) {
    if (l.sp) return ['z', 'Sin planificar']; if (!l.nd) return ['a', 'Fuera de fecha']; if (h < a) return l.eq ? ['v', 'Adelantado'] : ['z', 'Por iniciar']; const c = l.eq / (l.q || 1), t = l.eq / (l.qh || 1);
    if (c >= 0.995) return ['v', 'Cumplido']; if (b < h) return c >= 0.9 ? ['a', 'Por debajo'] : l.eq ? ['r', 'No cumplido'] : ['r', 'Sin ejecutar'];
    return !l.eq ? ['r', 'Sin ejecutar'] : t >= 0.97 ? ['v', 'Al día'] : t >= 0.85 ? ['a', 'Por debajo'] : ['r', 'Atrasado'];
  }
  const pct = (a, b) => (b ? `${dec((a / b) * 100, 1)} %` : '—'), raya = (t) => X.conRaya(t, (l) => (l.c == null ? '' : l.c)), qC = (t, v) => [t, 'numero', (x) => { const n = v(x); return n === '' || n == null ? '' : Math.round(n * 10) / 10; }], uni = (t, v) => X.unit(t, (x) => r2(v(x)) || '');
  const EST = ['Estado', 'texto', (l) => l.est[1], (l) => chip(l.est[1], l.est[0])], PRO = ['Producto', 'texto', (l) => l.nom], LU = (M) => [M.lugar, 'texto', (l) => l.lug], UN = (M) => ['Unidad', 'texto', (l) => M.unT(l.clase)], FE = [['Fecha inicial', 'texto', (l) => (l.sp ? '' : dia(l.desde))], ['Fecha final', 'texto', (l) => (l.sp ? '' : dia(l.hasta))]], CLI = ['Cliente', 'texto', (l) => cap(l.cliente || '')];
  const predeterminado = (D) => { const h = hoy(), v = [...D.vig].sort((x, y) => diasEntre(y.desde, y.hasta) - diasEntre(x.desde, x.hasta) || y.desde.localeCompare(x.desde)); return (v.find((p) => p.desde <= h && p.hasta >= h) || [...D.vig].sort((x, y) => y.hasta.localeCompare(x.hasta)).find((p) => p.hasta < h) || D.vig[0])?.id; };
  const opP = (ps) => [...ps].sort((a, b) => b.desde.localeCompare(a.desde) || b.numero - a.numero).map((p) => [p.id, `${p.numero} · ${limpio(p.nombre)}`]);
  const pintaG = (z, gs) => X.pintaGraf(z, gs), cols2 = (t, xs, a, b, na = 'Planificado', nb = 'Ejecutado') => (xs.length ? Z.columnas(t, xs.map((x) => x.t), [{ nombre: na, color: COL.AZUL, valores: xs.map((x) => r2(a(x))) }, { nombre: nb, color: COL.VERDE, valores: xs.map((x) => r2(b(x))) }], (v) => ent(v)) : '');
  const sinPlanes = (ctx, D, M) => { if (D.planes.length) return false; ctx.pDet.innerHTML = `<div class="cul-ini avi-ini"><h2>Todavía no hay planes</h2><p>Crea el primero: puedes partir de lo ejecutado en un periodo igual y ajustar las cantidades.</p>${ctx.ed ? `<div class="cul-acc">${boton('nuevo', 'Nuevo plan', 'ti-plus', { p: 1 })}</div>` : ''}</div>`; return true; };

  // ================= Ventanas del plan =================
  // Líneas propuestas: lo ejecutado en el periodo anterior de los mismos días, el rendimiento esperado de los lotes o las de otro plan.
  function propone(M, D, v) {
    const aj = 1 + num(v.ajuste) / 100, sale = (xs) => xs.map((l) => ({ ...l, cantidad: Math.max(1, Math.round(l.cantidad * aj)) })); if (!v.desde || !v.hasta || v.hasta < v.desde || v.base === 'VACÍO') return [];
    // Al copiar, cada línea conserva su lugar dentro del periodo nuevo.
    const o = D.planes.find((p) => p.id === v.plan), mueve = (l) => { if (l.desde === o.desde && l.hasta === o.hasta) return { desde: v.desde, hasta: v.hasta }; const x = menor(sumaDias(v.desde, diasEntre(o.desde, l.desde)), v.hasta), y = l.hasta === o.hasta ? v.hasta : menor(sumaDias(v.desde, diasEntre(o.desde, l.hasta)), v.hasta); return { desde: x, hasta: mayor(x, y) }; };
    if (v.base === 'PLAN') return sale((o?.ls || []).map((l) => ({ ...mueve(l), tipo: l.tipo, clase: l.clase, cliente: l.cliente, cantidad: num(l.cantidad), precio: num(l.precio), ...Object.fromEntries(M.campos.map((c) => [c.k, l[c.k]])) })));
    if (v.base === 'LOTES') return sale(M.esperado(D.B, v.desde, v.hasta));
    const n = diasEntre(v.desde, v.hasta), b = v.desde > hoy() ? hoy() : sumaDias(v.desde, -1), a = sumaDias(b, -n);
    return sale([...grupo(M.ejecutado(D.B, []).filter((x) => x.fecha >= a && x.fecha <= b), (x) => JSON.stringify(M.llave(x)))].map(([k, xs]) => { const q = suma(xs, (x) => x.q); return { ...JSON.parse(k), cantidad: q, precio: Math.round((suma(xs, (x) => x.v) / q) * 1e4) / 1e4 }; }).filter((l) => l.cantidad >= 0.5));
  }
  function ventanaPlan(ctx, M, D, p, copia) {
    const h = hoy(), ini = p ? sumaDias(p.hasta, 1) : `${h.slice(0, 7)}-01`, fin = p ? sumaDias(ini, diasEntre(p.desde, p.hasta)) : sumaDias(C.sumaMeses(ini, 1), -1), ed = p && !copia;
    const v0 = ed ? { nombre: p.nombre, desde: p.desde, hasta: p.hasta, observaciones: p.observaciones } : { nombre: '', desde: ini, hasta: fin, base: copia ? 'PLAN' : 'EJECUTADO', plan: copia ? p.id : D.planes.at(-1)?.id || null, ajuste: 0 };
    C.ventana({ titulo: ed ? `Editar el plan ${p.numero}` : 'Nuevo plan de producción y venta', sub: ed ? limpio(p.nombre) : 'Las líneas se pueden cambiar después', ancho: 'cre-ancho', valor: v0, cambio: (k) => k === 'base',
      campos: (v) => [{ k: 'nombre', t: 'Nombre del plan', req: true, ancho: 4 }, { k: 'desde', t: 'Fecha inicial', tipo: 'fecha', req: true, ancho: 2 }, { k: 'hasta', t: 'Fecha final', tipo: 'fecha', req: true, ancho: 2 },
        ...(ed ? [] : [{ k: 'base', t: 'Cantidades iniciales', tipo: 'sel', op: [['EJECUTADO', 'Lo ejecutado en el periodo anterior'], ...M.bases, ...(D.planes.length ? [['PLAN', 'Las de otro plan']] : []), ['VACÍO', 'Ninguna: las escribo yo']], req: true, ancho: 2 }, ...(v.base === 'PLAN' ? [{ k: 'plan', t: 'Plan que se copia', tipo: 'sel', op: opP(D.planes), req: true, ancho: 2 }] : []), ...(v.base === 'VACÍO' ? [] : [{ k: 'ajuste', t: 'Aumento o reducción %', tipo: 'num', dec: 1, ancho: 2 }]),
          { k: 'vista', tipo: 'info', ancho: 4, html: (y) => { const ls = propone(M, D, y), g = ls.filter((l) => l.tipo === PR && M.esGrande(l)); return ls.length ? `<b>${ent(ls.length)}</b> líneas: <b>${ent(suma(g, (l) => l.cantidad))}</b> ${M.grande} por producir y <b>${Q(suma(ls.filter((l) => l.tipo === VE), (l) => l.cantidad * l.precio))}</b> por vender, sin IVA.` : y.base === 'VACÍO' ? 'El plan empieza sin líneas.' : 'No hay datos para proponer cantidades: el plan empieza sin líneas.'; } }]),
        { k: 'observaciones', t: 'Observaciones', ancho: 4 }],
      guardar: async (v) => {
        if (v.hasta < v.desde) throw new Error('La fecha final debe ser igual o posterior a la inicial.'); const id = await C.rpc(ctx, `${M.bd || M.pre}_planificar`, { p_loc: ctx.sel.loc, p_id: ed ? p.id : null, p: { nombre: v.nombre, desde: v.desde, hasta: v.hasta, observaciones: v.observaciones, ...(ed ? {} : { lineas: propone(M, D, v) }) } }).catch((e) => { throw falta(e); });
        aviso(ed ? 'Plan actualizado' : 'Plan guardado'); if (!ed) { ctx.f.plan = String(id); ctx.f.tab = 'pro'; } await ctx.recargar(); } });
  }
  function ventanaLinea(ctx, M, D, p, tipo, l) {
    const B = D.B, ks = M.campos.map((c) => c.k);
    C.ventana({ titulo: l ? 'Cambiar línea del plan' : tipo === PR ? 'Planificar producción' : 'Planificar venta', sub: `Plan ${p.numero} · ${limpio(p.nombre)}`, ancho: 'cre-ancho', valor: l ? { ...l, cantidad: num(l.cantidad), precio: num(l.precio) } : { desde: p.desde, hasta: p.hasta, tipo, clase: M.clase0[tipo], cantidad: null, precio: tipo === PR ? 0 : null }, cambio: (k) => k === 'clase' || M.campos.some((c) => c.k === k && c.dibuja),
      campos: (v) => [{ k: 'desde', t: 'Fecha inicial', tipo: 'fecha', req: true, ancho: 2 }, { k: 'hasta', t: 'Fecha final', tipo: 'fecha', req: true, ancho: 2 }, ...(M.clases[tipo].length > 1 ? [{ k: 'clase', t: 'Producto', tipo: 'sel', op: M.clases[tipo].map((c) => [c, M.nomC(c)]), req: true, ancho: 2 }] : []), ...M.campos.filter((c) => !c.si || c.si({ ...v, tipo })).map((c) => ({ k: c.k, t: c.t, tipo: 'sel', op: c.op(B, v), vacio: c.vacio, ancho: 2 })), ...(tipo === VE ? [{ k: 'cliente', t: 'Cliente (opcional)', ancho: 2 }] : []),
        { k: 'cantidad', t: M.unT(v.clase), tipo: 'num', dec: 2, req: 'mayor', ancho: 2 }, ...(tipo === VE ? [{ k: 'precio', t: `Precio sin IVA por ${{ cartones: 'cartón', gallinas: 'gallina', quintales: 'quintal', kg: 'kilo' }[M.un(v.clase)]} Q`, tipo: 'num', dec: 4, req: 'mayor', ancho: 2 }, { k: 'vista', tipo: 'info', ancho: 4, html: (y) => `Venta planificada: <b>${Q(num(y.cantidad) * num(y.precio))}</b> sin IVA.` }] : [])],
      guardar: async (v) => { if (v.hasta < v.desde) throw new Error('La fecha final debe ser igual o posterior a la inicial.'); if (v.desde < p.desde || v.hasta > p.hasta) throw new Error(`Las fechas deben estar dentro del plan: del ${per(p.desde, p.hasta)}.`); const p0 = { desde: v.desde, hasta: v.hasta, tipo, clase: v.clase, cliente: tipo === VE ? v.cliente : null, cantidad: v.cantidad, precio: tipo === VE ? v.precio : 0 }; M.campos.forEach((c) => { p0[c.k] = !c.si || c.si({ ...v, tipo }) ? v[c.k] : null; }); if (!ks.length) return; await C.rpc(ctx, `${M.bd || M.pre}_planificar_linea`, { p_plan: p.id, p_id: l?.id || null, p: p0 }).catch((e) => { throw falta(e); }); aviso('Línea guardada'); await ctx.recargar(); } });
  }

  // ================= Registro de planes =================
  const registro = (M) => (cont) => {
    let D, G = [], cs = []; const TB = [['pla', 'Planes'], ['pro', 'Producción planificada'], ['ven', 'Venta planificada']];
    const elegido = (f) => D.planes.find((p) => String(p.id) === String(f.plan));
    const estadoP = (p) => { const h = hoy(); return p.estado === 'ANULADO' ? ['r', 'Anulado'] : p.desde > h ? ['z', 'Por iniciar'] : p.hasta < h ? ['v', 'Terminado'] : ['a', 'En curso']; };
    const arma = (ctx, f) => {
      const ed = ctx.ed, t = f.tab, p = elegido(f);
      if (t === 'pla') {
        G = [...D.planes].filter((x) => f.anul || x.estado === 'VIGENTE').sort((a, b) => b.desde.localeCompare(a.desde) || b.numero - a.numero).map((x) => ({ ...x, q: suma(x.ls.filter((l) => l.tipo === PR && M.esGrande(l)), (l) => l.cantidad), v: r2(suma(x.ls.filter((l) => l.tipo === VE), (l) => l.valor)), e: estadoP(x) }));
        return [['Plan', 'numero', (x) => x.numero], ['Nombre', 'texto', (x) => limpio(x.nombre)], ['Fecha inicial', 'texto', (x) => dia(x.desde)], ['Fecha final', 'texto', (x) => dia(x.hasta)], ['Días', 'numero', (x) => diasEntre(x.desde, x.hasta) + 1], ['Líneas', 'numero', (x) => x.ls.length], qC(`Producción (${M.grande})`, (x) => x.q), monto('Venta sin IVA Q', (x) => x.v), ['Observaciones', 'texto', (x) => cap(x.observaciones || x.motivo_anulacion || '')], ['Estado', 'texto', (x) => x.e[1], (x) => chip(x.e[1], x.e[0])], ...(ed ? [['', 'texto', () => '', (x) => `${ibtn('copiar', x.id, 'Copiar para el periodo siguiente', 'ti-copy')}${x.estado === 'VIGENTE' ? ibtn('editar', x.id, 'Editar', 'ti-pencil') + ibtn('anular', x.id, 'Anular', 'ti-trash', 'peligro') : ''}`]] : [])];
      }
      const tipo = t === 'pro' ? PR : VE; G = (p?.ls || []).filter((l) => l.tipo === tipo).map((l) => ({ ...l, nom: M.nom(D.B, l), lug: M.deLugar(D.B, l) || M.sinLugar })).sort((a, b) => M.clases[tipo].indexOf(a.clase) - M.clases[tipo].indexOf(b.clase) || txt(a.lug, b.lug) || txt(a.nom, b.nom) || a.desde.localeCompare(b.desde));
      return [PRO, ...(G.some((l) => l[M.k]) ? [LU(M)] : []), ...(tipo === VE && G.some((l) => l.cliente) ? [CLI] : []), ...FE, ['Días', 'numero', (l) => dias(l.desde, l.hasta)], UN(M), qC('Cantidad', (l) => num(l.cantidad)), qC('Por día', (l) => num(l.cantidad) / dias(l.desde, l.hasta)), ...(tipo === VE ? [uni('Precio sin IVA Q', (l) => l.precio), monto('Venta sin IVA Q', (l) => num(l.valor))] : []), ...(ed && p?.estado === 'VIGENTE' ? [['', 'texto', () => '', (l) => ibtn('linea', l.id, 'Editar', 'ti-pencil') + ibtn('quitar', l.id, 'Quitar', 'ti-trash', 'peligro')]] : [])];
    };
    const graf = (f) => {
      if (f.tab === 'pla') { const xs = [...G].reverse().map((x) => ({ ...x, t: String(x.numero) })); return [xs.length && Z.columnas(`Producción por plan (${M.grande})`, xs.map((x) => `Plan ${x.t}`), [{ nombre: 'Producción', color: COL.AZUL, valores: xs.map((x) => r2(x.q)) }], (v) => ent(v)), xs.length && Z.columnas('Venta sin IVA por plan (Q)', xs.map((x) => `Plan ${x.t}`), [{ nombre: 'Venta', color: COL.VERDE, valores: xs.map((x) => x.v) }], (v) => ent(v))]; }
      if (f.tab === 'pro') return [...grupo(G, (l) => l.clase)].map(([c, xs], i) => X.bar(`${M.nomC(c)}: producción planificada (${M.un(c)})`, X.porClave(xs, (l) => (l[M.k] ? l.lug : l.nom), (l) => l.cantidad), i ? COL.NARANJA : COL.AZUL, 0));
      return [X.bar('Venta planificada por producto (Q)', X.porClave(G, (l) => l.nom, (l) => l.valor), COL.VERDE), M === CUL ? X.bar('Venta planificada por lote (Q)', X.porClave(G, (l) => l.lug, (l) => l.valor), COL.AZUL) : X.bar('Venta planificada por tipo (Q)', X.porClave(G, (l) => M.nomC(l.clase), (l) => l.valor), COL.AZUL)];
    };
    M.pantalla(cont, { titulo: 'Planificación de producción y venta', icono: 'ti-calendar-stats', sinInv: true, f: { tab: 'pla', mod: 'reg', plan: '', anul: false }, empresa: (ctx, f) => { f.plan = ''; f.tab = 'pla'; },
      cargar: async (ctx, f) => { D = await leer(ctx, M); if (!elegido(f)) f.plan = String(predeterminado(D) || D.planes.at(-1)?.id || ''); },
      filtros: (ctx, f) => [`${C.fSel('plan', 'Plan', opP(D.planes), {})}`, `${ctx.ed ? `${boton('nuevo', 'Nuevo plan', 'ti-plus', { p: 1 })}` : ''}${C.EXP}`],
      pintar: (ctx, f) => {
        if (M.vacio(ctx, D.B) || sinPlanes(ctx, D, M)) return null; const p = elegido(f), g = f.mod === 'graf', tq = p ? suma(p.ls.filter((l) => l.tipo === PR && M.esGrande(l)), (l) => l.cantidad) : 0, tv = p ? r2(suma(p.ls.filter((l) => l.tipo === VE), (l) => l.valor)) : 0, nd = p ? diasEntre(p.desde, p.hasta) + 1 : 1, anul = D.planes.length - D.vig.length; cs = arma(ctx, f);
        ctx.pDet.innerHTML = `<div class="cul avi">${kpis([[p ? `Plan ${p.numero}` : '—', p ? limpio(p.nombre) : 'Sin plan'], [p ? per(p.desde, p.hasta) : '—', `${ent(nd)} días`], [ent(tq), `Producción (${M.grande})`], [ent(tq / nd), 'Producción por día'], [Q(tv), 'Venta sin IVA'], [p ? ent(p.ls.length) : '0', 'Líneas del plan']])}<div class="cul-acc">${segs('tab', TB, f.tab)}${segs('mod', [['reg', 'Registros'], ['graf', 'Gráficas']], f.mod)}${ctx.ed && f.tab !== 'pla' && p?.estado === 'VIGENTE' ? boton('agregar', f.tab === 'pro' ? 'Agregar producción' : 'Agregar venta', 'ti-plus') : ''}${f.tab === 'pla' && anul ? boton('anulados', f.anul ? 'Ocultar anulados' : `Ver anulados (${anul})`, 'ti-eye') : ''}${boton('comparar', 'Comparar con lo ejecutado', 'ti-target-arrow')}${g ? '<span class="cul-der" data-gr-aqui></span>' : `<span class="cul-s cul-der">${f.tab === 'pla' ? 'Toca un plan para ver sus líneas.' : 'Lo ejecutado se toma solo de los registros del módulo.'}</span>`}</div><div class="cul-z"></div></div>`;
        const z = ctx.pDet.querySelector('.cul-z'); if (g) return pintaG(z, graf(f)); return C.tabla(z, cs, G, { total: f.tab !== 'pro', clic: f.tab === 'pla', vacio: f.tab === 'pla' ? 'Sin planes.' : 'El plan no tiene líneas de este tipo.' });
      },
      clic: (e, ctx, f) => { if (f.tab !== 'pla') return; const tr = e.target.closest('.cul-z tr[data-id]'); if (tr) { f.plan = tr.dataset.id; f.tab = 'pro'; f.mod = 'reg'; ctx.filtrosPintar(); ctx.pintar(); } },
      accion: async (a, el, ctx, f) => {
        const p = elegido(f), i = Number(el.dataset.i), q = D.planes.find((x) => x.id === i);
        if (a === 'tab' || a === 'mod') { f[a] = el.dataset.k; return ctx.pintar(); }
        if (a === 'nuevo') return ventanaPlan(ctx, M, D); if (a === 'copiar') return ventanaPlan(ctx, M, D, q, true); if (a === 'editar') return ventanaPlan(ctx, M, D, q); if (a === 'anulados') { f.anul = !f.anul; return ctx.pintar(); }
        if (a === 'comparar') { ULT.set(M.pre + ctx.sel.loc, f.plan); location.hash = `#/${M.mod}/${M.pre}-plan-ejecutado`; return null; }
        if (a === 'agregar') return ventanaLinea(ctx, M, D, p, f.tab === 'pro' ? PR : VE); if (a === 'linea') { const l = p.ls.find((x) => x.id === i); return ventanaLinea(ctx, M, D, p, l.tipo, l); }
        if (a === 'quitar') return C.ventana({ titulo: 'Quitar línea del plan', sub: M.nom(D.B, p.ls.find((x) => x.id === i)), textoBoton: 'Quitar', html: () => '<p>Se quita solo del plan: los registros de producción y de venta no cambian.</p>', guardar: async () => { await C.rpc(ctx, `${M.bd || M.pre}_planificar_linea`, { p_plan: p.id, p_id: i, p: null }); aviso('Línea quitada'); await ctx.recargar(); } });
        if (a === 'anular') return pedir(`Anular el plan ${q.numero}`, limpio(q.nombre), 'Motivo', async (m) => { await C.rpc(ctx, `${M.bd || M.pre}_planificar_anular`, { p_id: i, p_motivo: m }); aviso('Plan anulado'); f.plan = ''; await ctx.recargar(); });
        if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo: 'Planificación de producción y venta', parametros: [TB.find(([k]) => k === f.tab)[1], ...(f.tab === 'pla' ? [] : [`Plan ${p.numero} · ${limpio(p.nombre)}`, per(p.desde, p.hasta)])], cols: cs.filter(([t]) => t), filas: G });
        return M.comunes ? M.comunes(a, ctx, D.B, el) : null;
      } });
  };

  // ================= Planificado contra ejecutado =================
  const ULT = new Map();
  const comparacion = (M) => (cont) => {
    let D, R, G = [], cs = []; const TB = [['res', 'Resumen'], ['pro', 'Producción'], ['ven', 'Ventas'], ['lug', `Por ${M.lugar.toLowerCase()}`], ['tie', 'Avance por fecha'], ['pla', 'Todos los planes']];
    const plan = (f) => D.vig.find((p) => String(p.id) === String(f.plan));
    // Al cambiar de plan, las fechas vuelven a las del plan.
    const ajusta = (ctx, f) => { const p = plan(f); if (!p) return; const otro = f._p !== f.plan; if (otro) { f.desde = p.desde; f.hasta = p.hasta; f._p = f.plan; } const a = f.desde, b = f.hasta; f.desde = !f.desde || f.desde < p.desde || f.desde > p.hasta ? p.desde : f.desde; f.hasta = !f.hasta || f.hasta > p.hasta || f.hasta < f.desde ? p.hasta : f.hasta; if (otro || a !== f.desde || b !== f.hasta) ctx.filtrosPintar?.(); };
    const calcula = (ctx, f) => { const p = plan(f); if (!p) return null; const r = compara(ctx, M, D, p, f.desde, f.hasta, f); if (f.clase) { r.ls = r.ls.filter((l) => l.clase === f.clase); r.pro = r.pro.filter((l) => l.clase === f.clase); r.ven = r.ven.filter((l) => l.clase === f.clase); Object.assign(r, totales(M, r.ls)); } return r; };
    // Tramos de fechas: semanas en el resumido, días en el detallado.
    function tramos(r, det) {
      const o = [], n = det ? 1 : 7; let i = r.a, k = 0, ap = 0, ae = 0, vp = 0, ve = 0; const gr = r.ls.filter((l) => l.tipo === PR && M.esGrande(l)), xq = gr.flatMap((l) => l.xs), xv = r.ven.flatMap((l) => l.xs), en1 = (ls, k, i, z) => suma(ls, (l) => (l.nd ? (l[k] / l.nd) * dias(mayor(i, l.la), menor(z, l.lb)) : 0));
      while (i <= r.b) { const z = sumaDias(i, n - 1) > r.b ? r.b : sumaDias(i, n - 1), en = (x) => x.fecha >= i && x.fecha <= z, x = { id: k, a: i, t: det ? dia(i).slice(0, 5) : `${dia(i).slice(0, 5)} al ${dia(z).slice(0, 5)}`, fut: i > hoy(), q: en1(gr, 'q', i, z), eq: suma(xq.filter(en), (y) => y.q), pv: en1(r.ven, 'pv', i, z), ev: r2(suma(xv.filter(en), (y) => y.v)) }; ap += x.q; ae += x.eq; vp += x.pv; ve += x.ev; Object.assign(x, { ap, ae, vp, ve, cq: x.fut || !ap ? null : ae / ap, cv: x.fut || !vp ? null : ve / vp }); o.push(x); i = sumaDias(z, 1); k += 1; } return o;
    }
    const porLugar = (r) => [...grupo(r.ls.filter((l) => l[M.k]), (l) => l[M.k])].map(([id, ls]) => ({ id, ls, lug: M.deLugar(D.B, ls[0]), ...totales(M, ls), qg: suma(ls.filter((l) => l.tipo === PR && !M.esGrande(l)), (l) => l.q) })).map((x) => ({ ...x, c: x.q ? x.eq / x.q : null, cv: x.pv ? x.ev / x.pv : null, dif: r2(x.ev - x.pv) })).sort((a, b) => txt(a.lug, b.lug));
    const raya2 = (t, k) => X.conRaya(t, (x) => (x[k] == null ? '' : x[k]));
    function arma(ctx, f) {
      const t = f.tab, d = f.mod === 'det'; if (t === 'res') { G = R.ls; return [['Tipo', 'texto', (l) => cap(l.tipo)], PRO, LU(M), ...FE, UN(M), qC('Planificado', (l) => l.q), qC('Ejecutado', (l) => l.eq), raya('Cumplimiento'), monto('Venta planificada Q', (l) => l.pv), monto('Venta ejecutada Q', (l) => l.ev), EST]; }
      if (t === 'pro' || t === 'ven') {
        const ls = R[t], v = t === 'ven', lu = ls.some((l) => l[M.k]), cl = v && ls.some((l) => l.cliente);
        if (d) { G = ls.flatMap((l) => l.xs.map((x) => ({ ...x, l, lug: M.deLugar(D.B, x), nom: M.nom(D.B, x) }))).sort((a, b) => a.fecha.localeCompare(b.fecha) || txt(a.nom, b.nom)); return [['Fecha', 'texto', (x) => dia(x.fecha)], PRO, ...(G.some((x) => x.lug) ? [LU(M)] : []), ['Documento', 'texto', (x) => x.doc], ...(v ? [CLI] : []), UN(M), qC('Cantidad', (x) => x.q), ...(v ? [uni('Precio sin IVA Q', (x) => x.v / x.q), uni('Precio planificado Q', (x) => x.l.p), monto('Venta sin IVA Q', (x) => r2(x.v))] : []), ['Línea del plan', 'texto', (x) => (x.l.sp ? 'Sin planificar' : [x.l.nom, x.l[M.k] ? x.l.lug : ''].filter(Boolean).join(' · ')), (x) => (x.l.sp ? chip('Sin planificar', 'z') : esc([x.l.nom, x.l[M.k] ? x.l.lug : ''].filter(Boolean).join(' · ')))]]; }
        G = ls; return [PRO, ...(lu ? [LU(M)] : []), ...(cl ? [CLI] : []), ...FE, ...(v ? [] : [['Producido del', 'texto', (l) => (l.ea ? dia(l.ea) : '')], ['Producido al', 'texto', (l) => (l.ez ? dia(l.ez) : '')]]), UN(M), qC('Planificado', (l) => l.q), ...(v ? [] : [qC('Esperado a hoy', (l) => l.qh)]), qC('Ejecutado', (l) => l.eq), qC('Diferencia', (l) => l.eq - l.q), raya('Cumplimiento'), ...(v ? [uni('Precio planificado Q', (l) => l.p), uni('Precio real Q', (l) => l.ep), monto('Venta planificada Q', (l) => l.pv), monto('Venta ejecutada Q', (l) => l.ev), monto('Por cantidad Q', (l) => l.ec), monto('Por precio Q', (l) => l.epx)] : []), EST];
      }
      if (t === 'lug') { const xs = porLugar(R); if (d) { G = xs.flatMap((x) => x.ls); return [LU(M), ['Tipo', 'texto', (l) => cap(l.tipo)], PRO, ...FE, UN(M), qC('Planificado', (l) => l.q), qC('Ejecutado', (l) => l.eq), raya('Cumplimiento'), monto('Venta planificada Q', (l) => l.pv), monto('Venta ejecutada Q', (l) => l.ev), EST]; } G = xs; const hv = xs.some((x) => x.pv || x.ev); return [LU(M), qC(`Planificado (${M.grande})`, (x) => x.q), qC('Esperado a hoy', (x) => x.qh), qC('Ejecutado', (x) => x.eq), qC('Diferencia', (x) => x.eq - x.q), raya('Cumplimiento'), ...(hv ? [monto('Venta planificada Q', (x) => x.pv), monto('Venta ejecutada Q', (x) => x.ev), monto('Diferencia Q', (x) => x.dif), raya2('Cumplimiento de venta', 'cv')] : [])]; }
      if (t === 'tie') { G = tramos(R, d); const nf = (x, v) => (x.fut ? '' : v); return [[d ? 'Fecha' : 'Semana', 'texto', (x) => (d ? dia(x.a) : x.t)], qC(`Planificado (${M.grande})`, (x) => x.q), qC('Ejecutado', (x) => nf(x, x.eq)), qC('Acumulado planificado', (x) => x.ap), qC('Acumulado ejecutado', (x) => nf(x, x.ae)), raya2('Avance de producción', 'cq'), monto('Venta planificada Q', (x) => r2(x.pv)), monto('Venta ejecutada Q', (x) => x.ev), ['Venta acumulada Q', 'numero', (x) => nf(x, r2(x.ve)), (x) => nf(x, C.fmt.monto(x.ve))], raya2('Avance de venta', 'cv')]; }
      const xs = [...D.vig].sort((a, b) => b.desde.localeCompare(a.desde) || b.numero - a.numero).map((p) => compara(ctx, M, D, p, p.desde, p.hasta, f)), nm = (r) => `${r.p.numero} · ${limpio(r.p.nombre)}`;
      if (d) { G = xs.flatMap((r) => [...grupo(r.ls, (l) => `${l.tipo}|${l.clase}`).values()].map((ls, i) => { const q = suma(ls, (l) => l.q), eq = suma(ls, (l) => l.eq); return { id: `${r.p.id}-${i}`, pl: nm(r), p: r.p, tipo: ls[0].tipo, clase: ls[0].clase, nom: M.nomC(ls[0].clase), q, eq, c: q ? eq / q : null, pv: suma(ls, (l) => l.pv), ev: suma(ls, (l) => l.ev) }; })); return [['Plan', 'texto', (x) => x.pl], ['Fecha inicial', 'texto', (x) => dia(x.p.desde)], ['Fecha final', 'texto', (x) => dia(x.p.hasta)], ['Tipo', 'texto', (x) => cap(x.tipo)], PRO, UN(M), qC('Planificado', (x) => x.q), qC('Ejecutado', (x) => x.eq), raya('Cumplimiento'), uni('Venta planificada Q', (x) => x.pv), uni('Venta ejecutada Q', (x) => x.ev)]; }
      G = xs.map((r) => ({ ...r, id: r.p.id, t: `Plan ${r.p.numero}`, nm: nm(r), c: r.q ? r.eq / r.q : null, cv: r.pv ? r.ev / r.pv : null })); return [['Plan', 'texto', (x) => x.nm], ['Fecha inicial', 'texto', (x) => dia(x.p.desde)], ['Fecha final', 'texto', (x) => dia(x.p.hasta)], ['Tiempo', 'porcentaje', (x) => x.tiempo], qC(`Planificado (${M.grande})`, (x) => x.q), qC('Ejecutado', (x) => x.eq), raya('Cumplimiento'), uni('Venta planificada Q', (x) => x.pv), uni('Venta ejecutada Q', (x) => x.ev), uni('Diferencia Q', (x) => x.ev - x.pv), raya2('Cumplimiento de venta', 'cv')];
    }
    function graf(f) {
      const t = f.tab, mas = (xs, v) => [...xs].sort((a, b) => v(b) - v(a)).slice(0, 10);
      if (t === 'pro') return [...grupo(R.pro, (l) => l.clase)].map(([c, xs]) => { const g = [...grupo(xs, (l) => (l[M.k] ? l.lug : l.nom))].map(([n, ls]) => ({ t: n, q: suma(ls, (l) => l.q), e: suma(ls, (l) => l.eq) })); return cols2(`${M.nomC(c)}: planificado y producido (${M.un(c)})`, mas(g, (x) => Math.max(x.q, x.e)), (x) => x.q, (x) => x.e); });
      if (t === 'ven') { const g = [...grupo(R.ven, (l) => l.nom)].map(([n, ls]) => ({ t: n, q: suma(ls, (l) => l.pv), e: suma(ls, (l) => l.ev) })), y = (k) => r2(suma(R.ven, (l) => l[k])); return [cols2('Venta planificada y ejecutada por producto (Q)', mas(g, (x) => Math.max(x.q, x.e)), (x) => x.q, (x) => x.e), Z.columnas('De dónde sale la diferencia de venta (Q)', ['Por cantidad', 'Por precio', 'Total'], [{ nombre: 'Diferencia', color: COL.NARANJA, valores: [y('ec'), y('epx'), r2(R.ev - R.pv)] }], (v) => ent(v))]; }
      if (t === 'lug') { const xs = porLugar(R).map((x) => ({ ...x, t: x.lug })); return [cols2(`Planificado y ejecutado por ${M.lugar.toLowerCase()} (${M.grande})`, xs.slice(0, 14), (x) => x.q, (x) => x.eq), xs.some((x) => x.pv || x.ev) && cols2(`Venta por ${M.lugar.toLowerCase()} (Q)`, xs.slice(0, 14), (x) => x.pv, (x) => x.ev)]; }
      if (t === 'tie') { const xs = tramos(R, false); return [cols2(`Producción por semana (${M.grande})`, xs, (x) => x.q, (x) => x.eq), cols2('Venta por semana (Q)', xs, (x) => x.pv, (x) => x.ev)]; }
      const xs = [...G].reverse().slice(-12).map((x) => ({ ...x, t: x.t || x.pl })); return f.mod === 'det' ? [] : [cols2(`Producción por plan (${M.grande})`, xs, (x) => x.q, (x) => x.eq), cols2('Venta por plan (Q)', xs, (x) => x.pv, (x) => x.ev)];
    }
    // Resumen: por producto, avance en el tiempo y dónde está la diferencia.
    function resumen(z) {
      const fila = (n, c, q, e, m) => { const k = q ? e / q : null; return `<tr><td>${esc(n)}</td><td class="num">${m ? C.fmt.monto(q) : ent(q)}</td><td class="num">${m ? C.fmt.monto(e) : ent(e)}</td><td class="num">${m ? C.fmt.monto(e - q) : ent(e - q)}</td><td class="num">${k == null ? '—' : `${dec(k * 100, 1)} %`}</td></tr>`; }, cla = (ls) => [...grupo(ls, (l) => l.clase)];
      const barras = (t, q, h, e, m) => { const mx = Math.max(1, q, e), v = (x) => (m ? Q(x) : ent(x)); return `<h4 class="pla-h">${t}</h4><div class="avi-cb pla-cb"><div><span>Planificado</span><i class="z" style="width:${(q / mx) * 100}%"></i><b>${v(q)}</b></div><div><span>Esperado a hoy</span><i class="h" style="width:${(h / mx) * 100}%"></i><b>${v(h)}</b></div><div><span>Ejecutado</span><i class="${e >= h * 0.97 ? '' : 'g'}" style="width:${(e / mx) * 100}%"></i><b>${v(e)}</b></div></div>`; };
      const peor = R.ls.filter((l) => !l.sp && l.qh && l.eq / l.qh < 0.97).map((l) => ({ l, k: l.eq / l.qh })).sort((a, b) => a.k - b.k).slice(0, 7), sp = R.ls.filter((l) => l.sp), nom = (l) => `${l.nom}${l[M.k] ? ` · ${l.lug}` : ''}`, hv = R.pv || R.ev;
      const cab = '<thead><tr><th>Producto</th><th class="num">Planificado</th><th class="num">Ejecutado</th><th class="num">Diferencia</th><th class="num">Cumplimiento</th></tr></thead>', ss = tramos(R, false);
      z.className = 'cul-z avi-ci'; z.innerHTML = `<section class="cul-caja"><h3>Producción</h3><div class="cre-tabla cre-suelta"><table>${cab}<tbody>${cla(R.pro).map(([c, ls]) => fila(`${M.nomC(c)} (${M.un(c)})`, c, suma(ls, (l) => l.q), suma(ls, (l) => l.eq))).join('') || '<tr><td colspan="5">Sin producción en el periodo</td></tr>'}</tbody></table></div><h3>Venta sin IVA (Q)</h3><div class="cre-tabla cre-suelta"><table>${cab}<tbody>${cla(R.ven).map(([c, ls]) => fila(M.nomC(c), c, suma(ls, (l) => l.pv), suma(ls, (l) => l.ev), 1)).join('') || '<tr><td colspan="5">Sin ventas en el periodo</td></tr>'}${R.ven.length ? fila('Total', '', R.pv, R.ev, 1).replace('<tr>', '<tr class="avi-cs">') : ''}</tbody></table></div>${hv ? `<p class="cul-s">De la diferencia de venta, <b>${Q(suma(R.ven, (l) => l.ec))}</b> es por cantidad y <b>${Q(suma(R.ven, (l) => l.epx))}</b> por precio y por lo que no estaba planificado.</p>` : ''}</section>
<section class="cul-caja"><h3>Avance del plan</h3>${barras(`Producción (${M.grande})`, R.q, R.qh, R.eq)}${barras('Venta sin IVA', R.pv, R.vh, R.ev, 1)}<div class="avi-cg">${cols2(`Producción por semana (${M.grande})`, ss, (x) => x.q, (x) => x.eq)}</div></section>
<section class="cul-caja"><h3>Lo que va por debajo</h3><table class="cul-dat">${peor.map(({ l, k }) => `<tr><td>${esc(nom(l))}<br><span class="cul-s">${cap(l.tipo)}</span></td><td>${dec(k * 100, 0)} %</td></tr>`).join('') || '<tr><td>Todo va al día con el plan.</td><td></td></tr>'}</table>${sp.length ? `<h3>Sin planificar</h3><table class="cul-dat">${sp.slice(0, 6).map((l) => `<tr><td>${esc(nom(l))}<br><span class="cul-s">${cap(l.tipo)}</span></td><td>${l.ev ? Q(l.ev) : `${ent(l.eq)} ${M.un(l.clase)}`}</td></tr>`).join('')}</table>${sp.length > 6 ? `<p class="cul-s">Y ${sp.length - 6} más en Producción y Ventas.</p>` : ''}` : ''}</section>`;
    }
    M.pantalla(cont, { titulo: 'Planificado contra ejecutado', icono: 'ti-target-arrow', f: { tab: 'res', mod: 'res', plan: '', desde: '', hasta: '', lug: '', clase: '' }, empresa: (ctx, f) => { f.plan = f.lug = f.clase = f.desde = f.hasta = f._p = ''; },
      cargar: async (ctx, f) => { D = await leer(ctx, M); const u = ULT.get(M.pre + ctx.sel.loc); if (u) { f.plan = u; ULT.delete(M.pre + ctx.sel.loc); } if (!plan(f)) f.plan = String(predeterminado(D) || ''); ajusta({}, f); },
      filtros: (ctx, f) => [`${C.fSel('plan', 'Plan', opP(D.vig), {})}${C.fFecha('desde', 'Fecha inicial')}${C.fFecha('hasta', 'Fecha final')}${M.filtroLugar(D.B)}${M.clases[VE].length > 1 ? C.fSel('clase', 'Producto', M.clases[VE].map((c) => [c, M.nomC(c)]), { todos: 'Todos' }) : ''}`, `${ctx.ed ? boton('planes', 'Planes', 'ti-calendar-stats') : ''}${C.EXP}`],
      pintar: (ctx, f) => {
        if (M.vacio(ctx, D.B) || sinPlanes(ctx, D, M)) return null; if (!D.vig.length) { ctx.pDet.innerHTML = ctx.vacio('No hay planes vigentes.', 'ti-calendar-stats'); return null; } ajusta(ctx, f); R = calcula(ctx, f); const g = f.mod === 'graf' && f.tab !== 'res'; if (f.tab === 'pla' && g) { f.mod = 'res'; cs = arma(ctx, f); f.mod = 'graf'; } else cs = arma(ctx, f);
        const parte = f.desde !== R.p.desde || f.hasta !== R.p.hasta, nota = f.lug || ctx.invG ? `Lo planificado sin ${M.lugar.toLowerCase()} no entra en este filtro.` : parte ? 'Lo planificado se toma en proporción a los días de cada línea.' : f.tab === 'pla' ? 'Toca un plan para compararlo. Un mes y sus semanas repiten días: por eso no se suman.' : f.tab === 'ven' && f.mod === 'res' ? 'Diferencia de venta: por cantidad y por precio.' : '';
        ctx.pDet.innerHTML = `<div class="cul avi">${kpis([[ent(R.q), `Producción planificada (${M.grande})`], [ent(R.eq), 'Producción ejecutada'], [pct(R.eq, R.q), 'Cumplimiento de producción'], [Q(R.pv), 'Venta planificada sin IVA'], [Q(R.ev), 'Venta ejecutada sin IVA'], [pct(R.ev, R.pv), 'Cumplimiento de venta'], [`${ent(R.van)} de ${ent(R.n)}`, `Días transcurridos (${pct(R.van, R.n)})`]])}<div class="cul-acc">${segs('tab', TB, f.tab)}${f.tab === 'res' ? '' : segs('mod', X.MODOS, f.mod)}${g ? '<span class="cul-der" data-gr-aqui></span>' : `<span class="cul-s cul-der">${nota}</span>`}</div><div class="cul-z"></div></div>`;
        const z = ctx.pDet.querySelector('.cul-z'); if (f.tab === 'res') return resumen(z); if (g) return pintaG(z, graf(f)); return C.tabla(z, cs, G, { total: cs.some((c) => c[1] === 'monto'), clic: f.tab === 'pla' || (f.tab === 'lug' && f.mod === 'res'), vacio: 'Sin registros en el periodo.' });
      },
      clic: (e, ctx, f) => { const tr = e.target.closest('.cul-z tr[data-id]'); if (!tr) return; if (f.tab === 'pla') { f.plan = tr.dataset.id.split('-')[0]; f.tab = 'res'; } else if (f.tab === 'lug' && f.mod === 'res') { f.lug = tr.dataset.id; f.mod = 'det'; } else return; ctx.filtrosPintar(); ctx.pintar(); },
      accion: async (a, el, ctx, f) => {
        if (a === 'tab' || a === 'mod') { f[a] = el.dataset.k; return ctx.pintar(); } if (a === 'planes' || a === 'nuevo') { location.hash = `#/${M.mod}/${M.pre}-planificacion`; return null; }
        if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo: 'Planificado contra ejecutado', parametros: [TB.find(([k]) => k === f.tab)[1], ...(f.tab === 'pla' ? [] : [`Plan ${R.p.numero} · ${limpio(R.p.nombre)}`, per(f.desde, f.hasta)]), ...(f.lug ? [`${M.lugar}: ${M.deLugar(D.B, { [M.k]: Number(f.lug) })}`] : []), ...(f.clase ? [`Producto: ${M.nomC(f.clase)}`] : [])], cols: cs.filter(([t]) => t), filas: G });
        return M.comunes ? M.comunes(a, ctx, D.B, el) : null;
      } });
  };

  [AVI, CUL, CON].forEach((M) => { window.PANTALLAS[`${M.pre}-planificacion`] = registro(M); window.PANTALLAS[`${M.pre}-plan-ejecutado`] = comparacion(M); });
})();
