// Precios por producto y tipo de cliente (A, B y C) en Avícola, Cultivos y Concentrados (script 816), y el catálogo de clientes con su tipo.
// El precio A es el precio normal del producto; si falta el B o el C, se cobra el A. Todos llevan IVA.
//   AGP.traer(ctx, negocio): precios y clientes de la empresa, para las ventanas de venta.
//   AGP.campos(D): los campos «Cliente» y «Tipo de cliente»; D.al(k, v): true si cambió el tipo y hay que volver a poner los precios.
//   D.precio(clase, id, tipo): precio con IVA por cartón, gallina, quintal, kilo o unidad; null si no tiene.
(function () {
  const C = window.CRE, { esc, num, r2, Q, aviso, boton, icono, rpc } = C, cap = window.CUL.cap, ibtn = window.CUL.ibtn, chip = window.CUL.chip;
  const TIPOS = [['A', 'Tipo A · precio normal'], ['B', 'Tipo B'], ['C', 'Tipo C']], LT = ['a', 'b', 'c'], UN = { 'CARTÓN': 'Cartón', QUINTAL: 'Quintal', UNIDAD: 'Unidad', LIBRA: 'Libra', KILO: 'Kilo' }, norma = (t) => String(t || '').trim().replace(/\s+/g, ' ').toUpperCase();
  const uni = (x) => (x.clase === 'GALLINA' && x.unidad === 'UNIDAD' ? 'Gallina' : UN[x.unidad] || cap(x.unidad)), nomP = (t) => cap(String(t || '').replace(/^EJEMPLO · /, ''));
  const NEG = { avicola: ['AVÍCOLA', 'avi', 'Administración Avícola · Catálogos'], cultivo: ['CULTIVO', 'cul', 'Administración de Cultivos · Catálogos'], concentrados: ['CONCENTRADOS', 'con', 'Administración de Concentrados · Catálogos'] };

  // ================= Para las ventanas de venta =================
  async function traer(ctx, negocio) {
    let d; try { d = await rpc(ctx, 'agro_base', { p_loc: ctx.sel.loc, p_negocio: negocio }); } catch (e) { d = { productos: [], clientes: [] }; }
    const P = new Map(d.productos.map((x) => [`${x.clase}|${x.ref}`, x])), K = new Map(d.clientes.map((c) => [norma(c.nombre), c])), D = { ...d };
    D.precio = (clase, id, tipo) => { const x = P.get(`${clase}|${id || 0}`); return x ? num(x[String(tipo || 'A').toLowerCase()] ?? x.a) || null : null; };
    D.propio = (clase, id, tipo) => tipo !== 'A' && P.get(`${clase}|${id || 0}`)?.[String(tipo || 'A').toLowerCase()] != null;
    D.cliente = (n) => K.get(norma(n));
    D.al = (k, v) => { if (k === 'tc') return true; if (k !== 'cliente') return false; const c = D.cliente(v.cliente); if (!c || c.tipo === v.tc) return false; v.tc = c.tipo; return true; };
    return D;
  }
  const campos = (D, req = true) => [{ k: 'cliente', t: 'Cliente', req, ancho: 2, sug: D.clientes.filter((c) => c.activo).map((c) => c.nombre), ph: 'Elige o escribe uno nuevo' }, { k: 'tc', t: 'Tipo de cliente', tipo: 'sel', op: TIPOS, req: true }];
  const vender = (ctx, proceso, id, v, p) => rpc(ctx, 'agro_vender', { p_proceso: proceso, p_id: id, p: { ...p, tipo_cliente: v.tc || 'A' } });
  window.AGP = { traer, campos, vender, TIPOS };

  const kpis = (xs) => `<section class="cul-kpis">${xs.map(([a, b]) => `<div class="cul-kpi"><b>${a}</b><span>${b}</span></div>`).join('')}</section>`;

  // ================= Precios por tipo de cliente =================
  const precios = (modulo) => (cont) => {
    const [neg, , grupo] = NEG[modulo]; let D, xs = [], E = new Map();
    const id = (x) => `${x.clase}_${x.ref}`, val = (x, t) => { const e = E.get(id(x)); return e && t in e ? e[t] : x[t] ?? null; };
    const COLS = [['Código', 'texto', (x) => x.codigo || ''], ['Producto', 'texto', (x) => nomP(x.nombre)], ['Clase', 'texto', (x) => cap(x.grupo)], ['Se cobra por', 'texto', uni], ...LT.map((t) => [`Precio ${t.toUpperCase()} Q`, 'numero', (x) => val(x, t) ?? ''])];
    const baja = (x, t) => { const a = num(val(x, 'a')), y = val(x, t); return a && y != null && num(y) ? (num(y) / a - 1) : null; }, pct = (n) => (n == null ? '' : `${n > 0 ? '+' : ''}${(n * 100).toFixed(1)} %`);
    const ctx = C.pantalla(cont, { titulo: 'Precios por tipo de cliente', icono: 'ti-tags', grupo, f: { q: '', clase: '', ver: '' }, empresa: (c, f) => { f.clase = ''; E = new Map(); },
      cargar: async (c) => { D = await rpc(c, 'agro_base', { p_loc: c.sel.loc, p_negocio: neg }); E = new Map(); c.ed = !!D.puede; },
      filtros: (c) => [`${C.fBuscar('Producto')}${C.fSel('clase', 'Clase', [...new Set(D.productos.map((x) => x.grupo))].map((g) => [g, cap(g)]), { todos: 'Todas' })}${C.fSel('ver', 'Mostrar', [['sin', 'Sin precio A'], ['falta', 'Sin precio B o C']], { todos: 'Todos los productos' })}`, `${c.ed ? `${boton('guardar', 'Guardar precios', 'ti-device-floppy', { p: 1 })}${boton('calcular', 'Calcular B y C', 'ti-percentage')}` : ''}${window.ETIQUETAS ? boton('etiquetas', 'Etiquetas', 'ti-barcode') : ''}${C.EXP}`],
      pintar: (c, f) => {
        const q = f.q.trim().toLowerCase(); xs = D.productos.filter((x) => (!f.clase || x.grupo === f.clase) && (!q || `${x.codigo || ''} ${x.nombre}`.toLowerCase().includes(q)) && (!f.ver || (f.ver === 'sin' ? !num(val(x, 'a')) : val(x, 'b') == null || val(x, 'c') == null)));
        const con = (t) => D.productos.filter((x) => num(val(x, t))).length;
        c.pDet.innerHTML = `<div class="cul agp">${kpis([[String(D.productos.length), 'Productos para vender'], [String(con('a')), 'Con precio A'], [String(con('b')), 'Con precio B'], [String(con('c')), 'Con precio C'], [String(D.clientes.filter((x) => x.activo).length), 'Clientes'], [`<span data-agp-n>${E.size}</span>`, 'Cambios por guardar']])}<div class="cul-acc"><span class="cul-s">Precios con IVA. El A es el precio normal del producto; si el B o el C está vacío, al vender se cobra el A.</span></div><div class="cul-z"></div></div>`;
        const celda = (t) => (x) => (c.ed ? `<input type="number" class="num agp-i" step="any" min="0" inputmode="decimal" data-agp="${t}" data-i="${id(x)}" aria-label="Precio ${t.toUpperCase()}" value="${val(x, t) == null ? '' : num(val(x, t)).toFixed(2)}" placeholder="${t === 'a' ? '0.00' : num(val(x, 'a')) ? num(val(x, 'a')).toFixed(2) : ''}">` : val(x, t) == null ? '' : Q(val(x, t)));
        C.tabla(c.pDet.querySelector('.cul-z'), [COLS[0], COLS[1], COLS[2], COLS[3], ['Precio A Q', 'numero', () => '', celda('a')], ['Precio B Q', 'numero', () => '', celda('b')], ['B contra A', 'numero', () => '', (x) => `<span data-agp-p="b${id(x)}">${pct(baja(x, 'b'))}</span>`], ['Precio C Q', 'numero', () => '', celda('c')], ['C contra A', 'numero', () => '', (x) => `<span data-agp-p="c${id(x)}">${pct(baja(x, 'c'))}</span>`]], xs, { id, vacio: 'Sin productos con esos filtros.' });
      },
      accion: async (a, el, c, f) => {
        if (a === 'guardar') { if (!E.size) return aviso('No hay cambios por guardar'); const p = [...E.keys()].map((k) => { const x = D.productos.find((y) => id(y) === k); return { clase: x.clase, ref: x.ref, a: val(x, 'a'), b: val(x, 'b'), c: val(x, 'c') }; }); el.disabled = true; try { const n = await rpc(c, 'agro_precios_guardar', { p_loc: c.sel.loc, p_negocio: neg, p }); aviso(n === 1 ? '1 precio guardado' : `${n} precios guardados`); await c.recargar(); } finally { el.disabled = false; } return null; }
        if (a === 'calcular') return C.ventana({ titulo: 'Calcular los precios B y C', sub: 'A partir del precio A de los productos que se ven en la lista', textoBoton: 'Calcular', valor: { b: 5, c: 10 }, campos: [{ k: 'b', t: 'Descuento del tipo B %', tipo: 'num', dec: 2, ancho: 2 }, { k: 'c', t: 'Descuento del tipo C %', tipo: 'num', dec: 2, ancho: 2 }, { k: 'todo', t: 'Cambiar también los que ya tienen precio', tipo: 'check', ancho: 4 }, { k: 'n', tipo: 'info', ancho: 4, html: () => 'Nada se guarda todavía: revisa los precios y presiona «Guardar precios».' }], guardar: (v) => { if (num(v.b) >= 100 || num(v.c) >= 100) throw new Error('El descuento debe ser menor de 100 %.'); let n = 0; xs.forEach((x) => { const pa = num(val(x, 'a')); if (!pa) return; ['b', 'c'].forEach((t) => { if (!v.todo && val(x, t) != null) return; E.set(id(x), { ...E.get(id(x)), [t]: r2(pa * (1 - num(v[t]) / 100)) }); n += 1; }); }); aviso(n ? 'Precios calculados: revísalos y guárdalos' : 'No hay precios por calcular'); c.pintar(); } });
        if (a === 'etiquetas') return window.ETIQUETAS.dePropios(c.sel.loc, 'Productos para vender', xs.map((x) => ({ id: id(x), codigo: x.codigo || id(x), nombre: nomP(x.nombre), marca: '', existencia: 1 })));
        if (a === 'pdf' || a === 'excel') return C.exportar(c, a, { titulo: 'Precios por tipo de cliente', parametros: [f.clase ? `Clase: ${cap(f.clase)}` : 'Todas las clases', 'Precios con IVA'], cols: COLS, filas: xs });
        return null;
      } });
    // Lo escrito se recuerda aunque se cambie de página o de filtro.
    cont.addEventListener('change', (e) => { const t = e.target.dataset?.agp; if (!t) return; e.stopPropagation(); const k = e.target.dataset.i, x = D.productos.find((y) => id(y) === k), n = e.target.value === '' || !num(e.target.value) ? null : r2(Math.max(0, num(e.target.value))), o = { ...E.get(k), [t]: n }; LT.forEach((l) => { if (l in o && (o[l] ?? null) === (x[l] ?? null)) delete o[l]; }); if (Object.keys(o).length) E.set(k, o); else E.delete(k); e.target.value = n == null ? '' : n.toFixed(2);
      const s = cont.querySelector('[data-agp-n]'); if (s) s.textContent = E.size; ['b', 'c'].forEach((l) => { const p = cont.querySelector(`[data-agp-p="${l}${k}"]`); if (p) p.textContent = pct(baja(x, l)); }); }, true);
    return ctx;
  };

  // ================= Clientes y su tipo =================
  const clientes = (modulo) => (cont) => {
    const [neg, pre, grupo] = NEG[modulo]; let D, xs = [];
    const COLS = [['Código', 'numero', (x) => x.codigo], ['Cliente', 'texto', (x) => cap(x.nombre)], ['Tipo', 'texto', (x) => x.tipo, (x) => chip(`Tipo ${x.tipo}`, { A: '', B: 'v', C: 'a' }[x.tipo])], ['NIT', 'texto', (x) => x.nit || ''], ['Teléfono', 'texto', (x) => x.telefono || ''], ['Dirección', 'texto', (x) => cap(x.direccion || '')], ['Activo', 'texto', (x) => (x.activo ? 'Sí' : 'No')]];
    const editar = (c, x) => C.ventana({ titulo: x ? 'Editar cliente' : 'Nuevo cliente', sub: 'Su tipo decide el precio que se coloca al vender', valor: x ? { ...x } : { tipo: 'A', activo: true }, campos: [{ k: 'nombre', t: 'Cliente', req: true, ancho: 4 }, { k: 'tipo', t: 'Tipo de cliente', tipo: 'sel', op: TIPOS, req: true, ancho: 2 }, { k: 'nit', t: 'NIT' }, { k: 'telefono', t: 'Teléfono' }, { k: 'direccion', t: 'Dirección', ancho: 3 }, { k: 'activo', t: 'Activo', tipo: 'check' }], guardar: async (v) => { await rpc(c, 'agro_cliente_guardar', { p_loc: c.sel.loc, p_negocio: neg, p: { id: x?.id || null, nombre: v.nombre, tipo: v.tipo, nit: v.nit, telefono: v.telefono, direccion: v.direccion, activo: !!v.activo } }); aviso('Cliente guardado'); await c.recargar(); } });
    return C.pantalla(cont, { titulo: 'Clientes y su tipo', icono: 'ti-users-group', grupo, f: { q: '', tipo: '' }, cargar: async (c) => { D = await rpc(c, 'agro_base', { p_loc: c.sel.loc, p_negocio: neg }); c.ed = !!D.puede; },
      filtros: (c) => [`${C.fBuscar('Cliente')}${C.fSel('tipo', 'Tipo', TIPOS, { todos: 'Todos' })}`, `${c.ed ? boton('nuevo', 'Nuevo cliente', 'ti-plus', { p: 1 }) : ''}${boton('precios', 'Ver precios', 'ti-tags')}${C.EXP}`],
      pintar: (c, f) => { const q = f.q.trim().toLowerCase(), n = (t) => String(D.clientes.filter((x) => x.activo && x.tipo === t).length); xs = D.clientes.filter((x) => (!f.tipo || x.tipo === f.tipo) && (!q || `${x.nombre} ${x.nit || ''} ${x.telefono || ''}`.toLowerCase().includes(q)));
        c.pDet.innerHTML = `<div class="cul agp">${kpis([[String(D.clientes.length), 'Clientes'], [n('A'), 'Tipo A'], [n('B'), 'Tipo B'], [n('C'), 'Tipo C']])}<div class="cul-acc"><span class="cul-s">El cliente nuevo de una venta entra solo a esta lista. Toca un cliente para cambiar su tipo.</span></div><div class="cul-z"></div></div>`; C.tabla(c.pDet.querySelector('.cul-z'), COLS, xs, { clic: c.ed, vacio: 'Sin clientes: agrega el primero o registra una venta.' }); },
      clic: (e, c) => { const tr = e.target.closest('.cul-z tr[data-id]'), x = tr && xs.find((y) => String(y.id) === tr.dataset.id); if (x && c.ed) editar(c, x); },
      accion: (a, el, c) => { if (a === 'nuevo') return editar(c); if (a === 'precios') { window.location.hash = `#/${modulo}/${pre}-precios`; return null; } if (a === 'pdf' || a === 'excel') return C.exportar(c, a, { titulo: 'Clientes y su tipo', cols: COLS, filas: xs }); return null; } });
  };
  Object.keys(NEG).forEach((m) => { const k = NEG[m][1]; window.PANTALLAS[`${k}-precios`] = precios(m); window.PANTALLAS[`${k}-clientes-tipo`] = clientes(m); });
})();
