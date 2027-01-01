// Administración de Cultivos: lo que comparten todas sus pantallas.
//   1. Filtro «Invernadero»: deja solo los lotes, registros y documentos que ocurrieron en ese invernadero.
//   2. Columna «Invernadero» junto a la del lote, en pantalla, PDF y Excel.
//   3. Páginas a la medida: las tablas y galerías muestran lo que cabe y se avanza por páginas, sin barra de desplazamiento.
(function () {
  const C = window.CRE, U = window.CUL, { esc, icono } = C;

  // ---------------- Invernadero ----------------
  const crudo = (ctx, t, sel, orden) => C.leerTodo(() => ctx.sb.from(t).select(sel).eq('localidad_id', ctx.sel.loc).order(orden).order('id')).catch(() => []);
  async function carga(ctx) {
    const [V, UB, L] = await Promise.all([crudo(ctx, 'cul_invernaderos', 'id, codigo, nombre, finca_id', 'codigo'), crudo(ctx, 'cul_ubicaciones', 'id, lote_id, invernadero_id, plantas, camas, etapa, fecha_entrada, fecha_salida', 'fecha_entrada'), crudo(ctx, 'cul_lotes', 'id, codigo, sistema', 'codigo')]);
    const porL = new Map(); UB.forEach((u) => porL.set(u.lote_id, [...(porL.get(u.lote_id) || []), u]));
    ctx.INV = { loc: ctx.sel.loc, V, porL, cod: new Map(L.map((l) => [l.codigo, l])), lot: new Map(L.map((l) => [l.id, l])), emb: null };
  }
  // Dónde estaba el lote ese día. Lo hecho después de salir se cuenta en el último invernadero; lo hecho antes, en el primero.
  function donde(X, lote, fecha) {
    const us = X.porL.get(lote) || []; if (!us.length) return [];
    const f = String(fecha || C.hoy()).slice(0, 10), en = us.filter((u) => u.fecha_entrada <= f && (!u.fecha_salida || u.fecha_salida >= f));
    // El día del traslado cuenta solo el invernadero al que llegaron.
    const quedan = en.filter((u) => u.fecha_salida !== f); if (en.length) return [...new Set((quedan.length ? quedan : en).map((u) => u.invernadero_id))];
    const antes = us.filter((u) => u.fecha_salida && u.fecha_salida < f).sort((a, b) => b.fecha_salida.localeCompare(a.fecha_salida) || b.plantas - a.plantas)[0];
    return [(antes || us[0]).invernadero_id];
  }
  const nombre = (X, id) => X.V.find((v) => v.id === id)?.nombre || '';
  const nombres = (X, lote, fecha) => donde(X, lote, fecha).map((id) => nombre(X, id)).join(', ') || (X.lot.get(lote)?.sistema === 'CAMPO ABIERTO' ? 'Campo abierto' : lote ? 'Sin ubicar' : '');
  const dia = (x) => x.fecha || x.fecha_hecha || x.fecha_plan || x.f || '';
  const LIBRES = new Set(['cul_ubicaciones', 'cul_invernaderos', 'cul_lote_ciclo']);
  function filtra(ctx, t, xs) {
    const id = ctx.invG, X = ctx.INV; if (!id || !X || !xs?.length || LIBRES.has(t)) return xs;
    const estuvo = (l) => (X.porL.get(l) || []).some((u) => u.invernadero_id === id);
    if (/^cul_lotes/.test(t)) return xs.filter((x) => estuvo(x.id));
    if (t === 'cul_embarques') return X.emb ? xs.filter((x) => X.emb.has(x.id)) : xs;
    if (t === 'cul_pagos') return X.docs ? xs.filter((x) => X.docs.has(x.documento_id) || X.emb?.has(x.embarque_id) || X.ven?.has(x.venta_id)) : xs;
    const k = xs[0], finca = X.V.find((v) => v.id === id)?.finca_id; if (!('lote_id' in k) && !('invernadero_id' in k) && !('finca_id' in k)) return xs;
    return xs.filter((x) => (x.invernadero_id ? x.invernadero_id === id : x.lote_id ? donde(X, x.lote_id, dia(x)).includes(id) : x.finca_id ? x.finca_id === finca : t === 'cul_documentos' && !!X.docC?.has(x.id)));
  }
  // Los envíos y los pagos no llevan lote: se siguen por sus tarimas, sus gastos y sus ventas.
  async function enlaces(ctx) {
    const X = ctx.INV, [K, T, D, S] = await Promise.all([crudo(ctx, 'cul_costos', 'id, lote_id, fecha, documento_id', 'id'), crudo(ctx, 'cul_tarimas', '*', 'id'), crudo(ctx, 'cul_documentos', '*', 'id'), crudo(ctx, 'cul_ventas', '*', 'id')]);
    X.docC = new Set(filtra(ctx, 'cul_costos', K).map((c) => c.documento_id).filter(Boolean)); X.emb = new Set(filtra(ctx, 'cul_tarimas', T).map((t) => t.embarque_id).filter(Boolean)); X.docs = new Set(filtra(ctx, 'cul_documentos', D).map((d) => d.id)); X.ven = new Set(filtra(ctx, 'cul_ventas', S).map((d) => d.id));
  }
  function prepara(op) {
    if (op.sinInv || 'inv' in (op.f || {})) return op;
    return { ...op, f: { invG: '', ...op.f }, empresa: (ctx, f) => { f.invG = ''; ctx.invG = null; op.empresa?.(ctx, f); },
      cargar: async (ctx, f) => {
        ctx.esCultivo = true; ctx.invG = null; await carga(ctx); ctx.invG = Number(f.invG) || null;
        if (ctx.invG) { await enlaces(ctx); if (f.lote && !(ctx.INV.porL.get(Number(f.lote)) || []).some((u) => u.invernadero_id === ctx.invG)) f.lote = ''; if (f.sel && op.dos) f.sel = null; }
        return op.cargar?.(ctx, f);
      },
      filtros: (ctx, f) => { const [h, b] = op.filtros?.(ctx, f) || ['', '']; return [`${ctx.INV?.V.length ? C.fSel('invG', 'Invernadero', ctx.INV.V.map((v) => [v.id, v.nombre]), { leer: true, todos: 'Todos' }) : ''}${h || ''}`, b]; } };
  }
  // Si la tabla tiene columna de lote y no de invernadero, se agrega al lado.
  function columnas(ctx, cols) {
    const X = ctx?.INV; if (!X?.V.length || cols.some(([t]) => /nvernadero/.test(t))) return cols;
    const i = cols.findIndex(([t]) => /^Lote( de cultivo)?$/.test(t)); if (i < 0) return cols;
    const lote = (x) => x.lote_id || x.l?.id || (X.lot.has(x.id) && X.cod.get(String(cols[i][2](x)))?.id === x.id ? x.id : X.cod.get(String(cols[i][2](x) ?? '').split(/[ ,]/)[0])?.id);
    return [...cols.slice(0, i + 1), ['Invernadero', 'texto', (x) => { const l = lote(x); return l ? nombres(X, l, dia(x)) : ''; }], ...cols.slice(i + 1)];
  }
  const T0 = C.tabla, E0 = C.exportar; let actual = null;
  C.tabla = (caja, cols, filas, op) => T0(caja, caja?.closest?.('.cul') && actual?.INV && document.body.contains(actual.pDet) ? columnas(actual, cols) : cols, filas, op);
  C.exportar = (ctx, a, op) => (ctx.esCultivo ? E0(ctx, a, { ...op, cols: columnas(ctx, op.cols), parametros: [...(ctx.invG ? [`Invernadero: ${nombre(ctx.INV, ctx.invG)}`] : []), ...(op.parametros || [])], ...(op.grupos ? { grupos: op.grupos } : {}) }) : E0(ctx, a, op));

  // ---------------- Páginas a la medida ----------------
  const CAJAS = '.cul .cre-tabla.ivc-t, .cul .cca-gal, .cul .civ-b, .cul .kdx-n, .cul .ivc-lista, .iv-mov .iv-tabla, .cul-cat .iv-tabla', recuerda = new Map(), ALTO = 40, GRUPO = '.ivc-g, .ec-sec', esT = (c) => c.matches('.ivc-t, .iv-tabla');
  const libre = () => window.matchMedia('(max-width: 900px)').matches;
  const llave = (c) => `${location.hash.split('?')[0]}|${c.className.replace(/ ?pg-\S+/g, '')}|${[...document.querySelectorAll('.cul .cul-seg .on')].map((b) => b.dataset.k).join()}|${c.closest('.iv-mov')?.querySelector('[name=vista]')?.value || ''}`;
  const piezas = (c) => (esT(c) ? [...(c.querySelector('tbody')?.children || [])] : [...c.children]).filter((x) => !x.matches('.pg-c, .pg-b'));
  function limpia(c) { c.querySelectorAll('.pg-c, .pg-b').forEach((x) => x.remove()); piezas(c).forEach((x) => { x.hidden = false; }); c.classList.remove('pg-si', 'pg-mini'); }
  function reparte(c) {
    limpia(c); c.classList.add('pg-mide'); const xs = piezas(c), t = esT(c), tb = t && c.querySelector('table'); if (tb) { tb.style.tableLayout = ''; tb.querySelectorAll('thead th').forEach((h) => { h.style.width = ''; }); }
    const cabe = c.scrollHeight <= c.clientHeight + 2; if (cabe || !xs.length || libre() || c.clientHeight < 60 || c.querySelector('[rowspan]')) { c.classList.remove('pg-mide'); c._pg = null; return; }
    const mini = c.matches('.ivc-lista'); let util = c.clientHeight - (mini ? 30 : ALTO), paginas = [[]], h = 0;
    if (t) {
      // Se fijan los anchos para que las columnas no salten al cambiar de página.
      const th = [...tb.querySelectorAll('thead th')], an = th.map((x) => x.getBoundingClientRect().width); th.forEach((x, i) => { x.style.width = `${an[i]}px`; }); tb.style.tableLayout = 'fixed';
      util -= (tb.tHead?.offsetHeight || 0) + (tb.tFoot?.offsetHeight || 0); const al = xs.map((x) => x.getBoundingClientRect().height); let g = null, gh = 0;
      xs.forEach((x, i) => {
        const esG = x.matches(GRUPO), pide = al[i] + (esG && xs[i + 1] && !xs[i + 1].matches(GRUPO) ? al[i + 1] : 0);
        if (h && h + pide > util) { paginas.push([]); h = 0; if (!esG && g) { paginas.at(-1).g = g; h = gh; } }
        if (esG) { g = x; gh = al[i]; } paginas.at(-1).push(x); h += al[i];
      });
    } else {
      const est = getComputedStyle(c), hueco = parseFloat(est.rowGap) || 0, filas = []; util -= parseFloat(est.paddingTop) || 0;
      xs.forEach((x) => { const r = x.getBoundingClientRect(), f = filas.find((y) => Math.abs(y.y - r.top) < 3); if (f) { f.xs.push(x); f.h = Math.max(f.h, r.height); } else filas.push({ y: r.top, h: r.height, xs: [x] }); });
      filas.forEach((f) => { if (h && h + f.h > util) { paginas.push([]); h = 0; } paginas.at(-1).push(...f.xs); h += f.h + hueco; });
    }
    c.classList.remove('pg-mide'); c._pg = { paginas, n: xs.filter((x) => !x.matches(GRUPO)).length, pag: 0, mini, k: llave(c) };
    const r = recuerda.get(c._pg.k); if (r) c._pg.pag = Math.min(r, paginas.length - 1);
    muestra(c);
  }
  function muestra(c) {
    const p = c._pg; if (!p) return; const xs = p.paginas[p.pag], son = new Set(xs), t = esT(c), dato = (y) => !y.matches(GRUPO);
    c.querySelectorAll('.pg-c, .pg-b').forEach((x) => x.remove()); p.paginas.flat().forEach((x) => { x.hidden = !son.has(x); }); c.classList.add('pg-si'); c.classList.toggle('pg-mini', p.mini); c.scrollTop = 0;
    if (t && xs.g) { const k = xs.g.cloneNode(true); k.hidden = false; k.classList.add('pg-c'); (k.querySelector('.ivc-l, b') || k.firstElementChild).insertAdjacentHTML('beforeend', ' <small>(continúa)</small>'); xs[0].before(k); }
    const antes = p.paginas.slice(0, p.pag).flat().filter(dato).length, aqui = xs.filter(dato).length, gs = t ? p.paginas.flatMap((q, i) => q.filter((x) => x.matches(GRUPO)).map((x) => [i, (x.querySelector('.ivc-l, b')?.textContent || x.textContent).trim()])) : [], b = (d, i, tx, no) => `<button type="button" class="icono-boton" data-pgn="${d}" ${no ? 'disabled' : ''} title="${tx}" aria-label="${tx}">${icono(i)}</button>`, fin = p.paginas.length - 1;
    c.insertAdjacentHTML('beforeend', `<div class="pg-b" role="navigation" aria-label="Páginas">${gs.length > 1 && !p.mini ? `<label><span>Ir a</span><select data-pgi>${gs.map(([i, n], j) => `<option value="${i}" ${(!xs.g && gs.find(([z]) => z === p.pag) || gs.findLast(([z]) => z < p.pag) || gs[0]) === gs[j] ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}<span class="pg-t">${aqui ? `${antes + 1}–${antes + aqui}` : antes} de ${p.n}</span>${p.mini ? '' : b('ini', 'ti-chevrons-left', 'Primera página', !p.pag)}${b(-1, 'ti-chevron-left', 'Página anterior', !p.pag)}${p.mini ? '' : `<span class="pg-n">Página ${p.pag + 1} de ${fin + 1}</span>`}${b(1, 'ti-chevron-right', 'Página siguiente', p.pag === fin)}${p.mini ? '' : b('fin', 'ti-chevrons-right', 'Última página', p.pag === fin)}</div>`);
  }
  const pon = (c, n) => { const p = c._pg; if (!p) return; p.pag = Math.max(0, Math.min(p.paginas.length - 1, n)); recuerda.set(p.k, p.pag); muestra(c); };
  document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-pgn]'); if (!b) return; e.stopPropagation(); const c = b.closest('.pg-si'), d = b.dataset.pgn; pon(c, d === 'ini' ? 0 : d === 'fin' ? 1e9 : c._pg.pag + Number(d)); }, true);
  document.addEventListener('change', (e) => { if (!e.target.matches?.('[data-pgi]')) return; e.stopPropagation(); pon(e.target.closest('.pg-si'), Number(e.target.value)); }, true);
  const mide = new ResizeObserver((es) => es.forEach(({ target: c }) => { const h = `${c.clientWidth}x${c.clientHeight}`; if (!c.isConnected) return mide.unobserve(c); if (h !== c._pgh) { c._pgh = h; requestAnimationFrame(() => c.isConnected && reparte(c)); } }));
  function vigila(raiz) { raiz.querySelectorAll(CAJAS).forEach((c) => { if (!c._pgo) { c._pgo = true; mide.observe(c); } }); }
  let pend = 0; new MutationObserver((ms) => { if (pend || !ms.some((m) => m.addedNodes.length)) return; pend = requestAnimationFrame(() => { pend = 0; vigila(document); }); }).observe(document.body, { childList: true, subtree: true });

  U.VISTA = { prepara, filtra, columnas, donde, nombres, activa: (ctx) => { actual = ctx; } };
})();
