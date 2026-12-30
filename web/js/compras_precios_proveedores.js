// Compras · Mantenimientos · Precios · Listas de precios de proveedores.
//   Precio de cada producto con cada proveedor, sacado de las compras del periodo (compra_articulos: costo total entre la
//   cantidad, en quetzales al tipo de cambio de la compra y con el descuento ya aplicado); si el producto no tiene compras
//   con ese proveedor, el último costo del catálogo (producto_proveedores).
//   Con un proveedor elegido: su lista de precios (último precio, fecha, promedio, variación en el periodo), el mejor precio
//   de los demás proveedores, su posición, indicadores (productos, en cuántos es el más barato, sobreprecio promedio y
//   ahorro posible) y el comparativo contra cada proveedor con el que comparte productos.
//   Sin proveedor: el ranking general de proveedores. Gráficas, PDF y Excel.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};

  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const r4 = (n) => Math.round((Number(n) || 0) * 10000) / 10000;
  const p1 = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v * 100).toFixed(1)}%`;
  const q4 = (v) => (v == null ? '' : `Q ${Number(v).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`);

  async function leerTodo(hacer) {
    const out = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await hacer().range(i, i + 999);
      if (error) throw error;
      out.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    return out;
  }
  async function porPartes(ids, leer) { const out = []; for (let i = 0; i < ids.length; i += 300) out.push(...(await leer(ids.slice(i, i + 300)))); return out; }

  window.PANTALLAS['precios-proveedores'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Listas de precios de proveedores', icono: 'ti-tags', clase: 'bk-movimientos bm-solo cx-rep pp-precios', grupo: 'Compras · Mantenimientos' });
    const { sb } = ctx;
    const hoy = fmt.hoy();
    const f = { desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy, proveedor: '', clasif: '', mostrar: 'TODOS', vista: 'TABLA' };
    let provs = [], prods = new Map(), precios = new Map(), cargado = '', turno = 0;
    // precios: producto_id -> Map(proveedor_id -> { ultimo, fecha, promedio, primero, cant, n, codigoProv, fuente })
    const provTxt = (p) => `${p.codigo ?? ''} · ${p.nombre_comercial}`;
    const provSel = () => { const s = f.proveedor.trim().toUpperCase(); if (!s) return null; return provs.find((p) => provTxt(p).toUpperCase() === s || String(p.codigo) === s || (p.nit || '').toUpperCase() === s || p.nombre_comercial.toUpperCase() === s) || null; };
    const nombreProv = (id) => provs.find((p) => p.id === id)?.nombre_comercial || `Proveedor ${id}`;
    const empresaTxt = () => { const e = ctx.localidad(ctx.sel.loc); return e ? `${e.codigo} · ${e.nombre_comercial}` : ''; };
    const clasifs = () => [...new Set([...prods.values()].map((p) => p.clasif).filter(Boolean))].sort();

    function pintarFiltros() {
      const sl = (n, ops, val) => `<select name="${n}">${ops.map(([x, t]) => `<option value="${esc(x)}" ${String(val) === String(x) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
      ctx.filtros(`
        <label class="campo cx-prov"><span>Proveedor</span><input type="search" name="proveedor" autocomplete="off" value="${esc(f.proveedor)}" placeholder="TODOS (ranking) · escribe o elige (${provs.length.toLocaleString('es-GT')})"></label>
        <label class="campo"><span>Compras desde</span><input type="date" name="desde" value="${f.desde}" max="${f.hasta}"></label>
        <label class="campo"><span>Hasta</span><input type="date" name="hasta" value="${f.hasta}" min="${f.desde}" max="${hoy}"></label>
        <label class="campo"><span>Clasificación</span>${sl('clasif', [['', 'TODAS'], ...clasifs().map((c) => [c, c])], f.clasif)}</label>
        <label class="campo"><span>Mostrar</span>${sl('mostrar', [['TODOS', 'TODOS LOS PRODUCTOS'], ['CARO', 'DONDE NO ES EL MÁS BARATO'], ['COMPARABLES', 'CON OTROS PROVEEDORES']], f.mostrar)}</label>`,
        `<button type="button" class="boton secundario-sm" data-accion="vista"><i class="ti ${f.vista === 'TABLA' ? 'ti-chart-bar' : 'ti-table'}" aria-hidden="true"></i> ${f.vista === 'TABLA' ? 'Gráficas' : 'Tabla'}</button>
         <button type="button" class="boton secundario-sm bca-pdf" data-accion="pdf"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button>
         <button type="button" class="boton cqc-excel" data-accion="excel"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>
         ${window.ETIQUETAS.boton()}`);
      const inp = ctx.pFil?.querySelector('[name=proveedor]');
      if (inp && window.UI.autocompletar) window.UI.autocompletar(inp, () => provs.map((p) => ({ valor: provTxt(p), texto: provTxt(p), detalle: p.nit ? `NIT ${p.nit}` : '' })));
    }

    async function iniciar() { if (!(await ctx.cargarBase())) return; await consultar(); }

    async function consultar() {
      const loc = ctx.sel.loc;
      if (!loc) { ctx.pDet.innerHTML = '<p class="vacio">Elige la empresa.</p>'; return; }
      const clave = `${loc}|${f.desde}|${f.hasta}`;
      if (clave === cargado) return pintar();
      const t = ++turno;
      ctx.pDet.innerHTML = '<p class="vacio">Comparando los precios de los proveedores…</p>';
      try {
        const [pv, pr, ca] = await Promise.all([
          leerTodo(() => sb.from('proveedores').select('id, codigo, nit, nombre_comercial').eq('localidad_id', loc).order('id')),
          leerTodo(() => sb.from('productos').select('id, codigo, codigo_producto, nombre, estado, clasificaciones_producto(nombre), tipos_medida(nombre)').eq('localidad_id', loc).order('id')),
          leerTodo(() => sb.from('compra_articulos').select('id, producto_id, cantidad, costo_total, compras!inner(numero, fecha_documento, proveedor_id, moneda_id, tipo_cambio, estado, localidad_id)')
            .eq('compras.localidad_id', loc).eq('compras.estado', 'ACTIVA').gte('compras.fecha_documento', f.desde).lte('compras.fecha_documento', f.hasta).order('id'))
        ]);
        const cat = await porPartes(pr.map((p) => p.id), (ids) => leerTodo(() => sb.from('producto_proveedores').select('id, producto_id, proveedor_id, codigo_proveedor, ultimo_costo').in('producto_id', ids).order('id')));
        if (t !== turno) return;
        provs = pv.sort((a, b) => a.nombre_comercial.localeCompare(b.nombre_comercial, 'es'));
        prods = new Map(pr.map((p) => [p.id, { id: p.id, codigo: p.codigo_producto || p.codigo, nombre: p.nombre, clasif: p.clasificaciones_producto?.nombre || '', medida: p.tipos_medida?.nombre || '' }]));
        precios = new Map();
        const celda = (pid, vid) => { let m = precios.get(pid); if (!m) precios.set(pid, (m = new Map())); let c = m.get(vid); if (!c) m.set(vid, (c = { ultimo: null, fecha: '', primero: null, fPrimero: '', cant: 0, total: 0, n: 0, codigoProv: '', fuente: '', ls: [] })); return c; };
        ca.forEach((a) => {
          const c = a.compras, cant = Number(a.cantidad);
          if (!c?.proveedor_id || !(cant > 0) || !prods.has(a.producto_id)) return;
          const k = ctx.moneda(c.moneda_id)?.iso && ctx.moneda(c.moneda_id).iso !== 'GTQ' ? Number(c.tipo_cambio) || 1 : 1;
          const tot = Number(a.costo_total) * k, unit = tot / cant;
          const x = celda(a.producto_id, c.proveedor_id);
          x.cant += cant; x.total += tot; x.n += 1; x.fuente = 'COMPRAS'; x.ls.push({ numero: c.numero, fecha: c.fecha_documento, cant, tot, unit });
          if (!x.fecha || c.fecha_documento >= x.fecha) { x.fecha = c.fecha_documento; x.ultimo = unit; }
          if (!x.fPrimero || c.fecha_documento < x.fPrimero) { x.fPrimero = c.fecha_documento; x.primero = unit; }
        });
        cat.forEach((o) => {
          if (!o.proveedor_id || !prods.has(o.producto_id)) return;
          const x = celda(o.producto_id, o.proveedor_id);
          x.codigoProv = o.codigo_proveedor || '';
          if (!x.n && Number(o.ultimo_costo) > 0) { x.ultimo = Number(o.ultimo_costo); x.fuente = 'CATÁLOGO'; }
        });
        // Sin precio (catálogo sin costo y sin compras): no compara.
        precios.forEach((m, pid) => { m.forEach((x, vid) => { if (!(x.ultimo > 0)) m.delete(vid); }); if (!m.size) precios.delete(pid); });
        cargado = clave;
        if (f.clasif && !clasifs().includes(f.clasif)) f.clasif = '';
        pintarFiltros();
      } catch (e) { if (t === turno) ctx.pDet.innerHTML = `<p class="vacio">${esc(window.UI.traducirError(e))}</p>`; return; }
      pintar();
    }

    const visibleProd = (pid) => { const p = prods.get(pid); return p && (!f.clasif || p.clasif === f.clasif); };

    // Lista de precios de un proveedor con su posición frente a los demás, los indicadores y el comparativo.
    function calcularProveedor(P) {
      const filas = [], rivales = new Map();
      precios.forEach((m, pid) => {
        if (!visibleProd(pid) || !m.has(P.id)) return;
        const x = m.get(P.id), otros = [...m.entries()].filter(([v]) => v !== P.id);
        const todos = [...m.entries()].sort((a, b) => a[1].ultimo - b[1].ultimo);
        const mejor = todos[0], pos = todos.filter(([, y]) => y.ultimo < x.ultimo - 1e-9).length + 1;
        const esMejor = x.ultimo <= mejor[1].ultimo + 1e-9;
        const sobre = esMejor ? 0 : (x.ultimo - mejor[1].ultimo) / mejor[1].ultimo;
        const promedio = x.cant > 0 ? x.total / x.cant : x.ultimo;
        const ahorro = !esMejor && x.cant > 0 ? Math.max(0, (promedio - mejor[1].ultimo) * x.cant) : 0;
        otros.forEach(([v, y]) => {
          const r = rivales.get(v) || { id: v, comun: 0, gana: 0, pierde: 0, dif: 0, fecha: '' };
          r.comun += 1; if (x.ultimo < y.ultimo - 1e-9) r.gana += 1; else if (x.ultimo > y.ultimo + 1e-9) r.pierde += 1;
          r.dif += (x.ultimo - y.ultimo) / y.ultimo; if (y.fecha > r.fecha) r.fecha = y.fecha; rivales.set(v, r);
        });
        filas.push({ pid, prod: prods.get(pid), x, promedio, variacion: x.primero && x.fPrimero !== x.fecha ? (x.ultimo - x.primero) / x.primero : null,
          mejor: mejor[1].ultimo, mejorProv: esMejor ? 'ESTE PROVEEDOR' : nombreProv(mejor[0]), pos, de: todos.length, esMejor, sobre, ahorro, comparable: otros.length > 0 });
      });
      const vis = filas.filter((r) => f.mostrar === 'TODOS' || (f.mostrar === 'CARO' ? !r.esMejor : r.comparable))
        .sort((a, b) => b.ahorro - a.ahorro || b.sobre - a.sobre || a.prod.nombre.localeCompare(b.prod.nombre, 'es'));
      const comp = filas.filter((r) => r.comparable);
      const comparativo = [...rivales.values()].map((r) => ({ ...r, nombre: nombreProv(r.id), dif: r.dif / r.comun })).sort((a, b) => b.comun - a.comun || a.nombre.localeCompare(b.nombre, 'es'));
      return { filas: vis, total: filas.length, comparables: comp.length, mejores: comp.filter((r) => r.esMejor).length,
        sobre: comp.length ? comp.reduce((s, r) => s + r.sobre, 0) / comp.length : 0, ahorro: filas.reduce((s, r) => s + r.ahorro, 0), comparativo };
    }

    // Sin proveedor: un renglón por proveedor (productos, comparables, en cuántos es el más barato, sobreprecio y ahorro).
    function calcularRanking() {
      const R = new Map();
      precios.forEach((m, pid) => {
        if (!visibleProd(pid)) return;
        const min = Math.min(...[...m.values()].map((y) => y.ultimo));
        m.forEach((x, v) => {
          const r = R.get(v) || { id: v, nombre: nombreProv(v), productos: 0, comparables: 0, mejores: 0, sobre: 0, ahorro: 0, compras: 0 };
          r.productos += 1; r.compras += x.total;
          if (m.size > 1) { r.comparables += 1; if (x.ultimo <= min + 1e-9) r.mejores += 1; else { r.sobre += (x.ultimo - min) / min; if (x.cant > 0) r.ahorro += Math.max(0, (x.total / x.cant - min) * x.cant); } }
          R.set(v, r);
        });
      });
      return [...R.values()].map((r) => ({ ...r, sobreProm: r.comparables ? r.sobre / r.comparables : 0, pctMejor: r.comparables ? r.mejores / r.comparables : null }))
        .sort((a, b) => b.compras - a.compras || a.nombre.localeCompare(b.nombre, 'es'));
    }

    const parametros = (P) => [`Empresa: ${empresaTxt()}`, `Compras del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`, `Proveedor: ${P ? provTxt(P) : 'TODOS (ranking)'}`, `Clasificación: ${f.clasif || 'TODAS'}`];
    const tituloRep = (P) => (P ? `Lista de precios de ${P.nombre_comercial}` : 'Ranking de precios de proveedores');
    const COLS_P = ['Producto', 'Cód. proveedor', 'Último precio', 'Fecha', 'Promedio', 'Variación', 'Mejor precio', 'Mejor proveedor', 'Posición', 'Ahorro posible'];
    const COLS_R = ['Proveedor', 'Productos', 'Comparables', 'Es el más barato en', '% más barato', 'Sobreprecio promedio', 'Compras del periodo', 'Ahorro posible'];
    const COLS_C = ['Proveedor', 'Productos en común', 'Él es más barato en', 'El otro es más barato en', 'Diferencia promedio', 'Último precio del otro'];
    const filaP = (r) => [`${r.prod.codigo ?? ''} · ${r.prod.nombre}`, r.x.codigoProv || '', r.x.ultimo, r.x.fuente === 'CATÁLOGO' ? 'Catálogo' : fmt.fechaDia(r.x.fecha), r.promedio, r.variacion == null ? '' : p1(r.variacion),
      r.mejor, r.mejorProv, r.de > 1 ? `${r.pos} de ${r.de}${r.esMejor ? '' : ` · ${p1(r.sobre)}`}` : 'Único', r.ahorro];
    const filaR = (r) => [r.nombre, r.productos, r.comparables, r.mejores, r.pctMejor == null ? '' : `${(r.pctMejor * 100).toFixed(0)}%`, r.comparables ? p1(r.sobreProm) : '', r.compras, r.ahorro];
    const filaC = (c) => [c.nombre, c.comun, c.gana, c.pierde, `${p1(c.dif)} ${c.dif < 0 ? 'más barato' : c.dif > 0 ? 'más caro' : 'igual'}`, c.fecha ? fmt.fechaDia(c.fecha) : 'Catálogo'];

    function graficas(P, R) {
      const G = window.GRAFICAS;
      if (!G) return [];
      if (!P) return [G.barras('Proveedores con más compras en el periodo (Q)', R.slice(0, 12).map((r) => ({ etiqueta: r.nombre, valor: r2(r.compras), texto: `Q ${fmt.monto(r.compras)}` }))),
        G.barras('Sobreprecio promedio frente al más barato (%)', R.filter((r) => r.sobreProm > 0).sort((a, b) => b.sobreProm - a.sobreProm).slice(0, 12).map((r) => ({ etiqueta: r.nombre, valor: r4(r.sobreProm * 100), texto: p1(r.sobreProm) })), '#b42318')].filter(Boolean);
      return [G.barras('Productos donde es más caro (% sobre el mejor precio)', R.filas.filter((r) => r.sobre > 0).sort((a, b) => b.sobre - a.sobre).slice(0, 15).map((r) => ({ etiqueta: r.prod.nombre, valor: r4(r.sobre * 100), texto: `${p1(r.sobre)} · mejor ${r.mejorProv}` })), '#b42318'),
        R.comparativo.length ? G.columnas('Comparativo con otros proveedores (productos en común)', R.comparativo.slice(0, 10).map((c) => c.nombre), [{ nombre: 'Él es más barato', color: G.COLORES.VERDE, valores: R.comparativo.slice(0, 10).map((c) => c.gana) }, { nombre: 'El otro es más barato', color: G.COLORES.NARANJA, valores: R.comparativo.slice(0, 10).map((c) => c.pierde) }]) : '',
        G.barras('Ahorro posible por producto (Q)', R.filas.filter((r) => r.ahorro > 0.004).slice(0, 12).map((r) => ({ etiqueta: r.prod.nombre, valor: r2(r.ahorro), texto: `Q ${fmt.monto(r.ahorro)}` })), G.COLORES.NARANJA)].filter(Boolean);
    }

    const celda = (v, i, cols) => { const c = cols[i]; if (typeof v !== 'number') return `<td class="${/Variación|Diferencia|Posición|%|Sobreprecio/.test(c) ? 'num' : ''} ${/^[+]/.test(v) ? 'pc-rojo' : /^−/.test(v) && /Variación/.test(c) ? 'pp-ok' : ''}">${esc(String(v))}</td>`;
      return `<td class="num">${/precio|Promedio/i.test(c) ? esc(q4(v)) : /Ahorro|Compras/.test(c) ? (v > 0.004 ? fmt.monto(v) : '') : v.toLocaleString('es-GT')}</td>`; };
    // Detalle de los valores: de cada producto, sus compras del periodo y el precio de cada proveedor; de cada proveedor, sus productos.
    const DC = () => window.DET_COMERCIAL, C = (...x) => window.DETALLE.col(...x), periodoTxt = () => `Compras del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`;
    const prodTxt = (pid) => `${prods.get(pid).codigo ?? ''} · ${prods.get(pid).nombre}`, minimo = (pid) => Math.min(...[...precios.get(pid).values()].map((y) => y.ultimo));
    const ahorroDe = (pid, x) => { const min = minimo(pid); return x.ultimo > min + 1e-9 && x.cant > 0 ? Math.max(0, (x.total / x.cant - min) * x.cant) : 0; };
    const dProducto = (pid, vid) => () => { const m = precios.get(pid), x = vid ? m.get(vid) : null, ls = x ? [...x.ls].sort((a, b) => b.fecha.localeCompare(a.fecha)) : [], ah = x ? ahorroDe(pid, x) : 0;
      return { titulo: prodTxt(pid), sub: [vid ? nombreProv(vid) : '', periodoTxt()].filter(Boolean).join(' · '), nota: ah > 0.004 ? `Ahorro posible Q ${fmt.monto(ah)}: lo comprado (Q ${fmt.monto(x.total)}) menos ${x.cant.toLocaleString('es-GT', { maximumFractionDigits: 4 })} unidades al mejor precio (${q4(minimo(pid))})` : '', secciones: [
        { titulo: 'Compras del periodo', columnas: [C('Compra'), C('Fecha'), C('Cantidad', 'numero'), C('Precio', 'numero'), C('Total Q', 'monto')], filas: ls.map((l) => ({ valores: [String(l.numero), fmt.fechaDia(l.fecha), l.cant, l.unit, l.tot] })), total: ls.length ? ['Total', '', x.cant, x.total / x.cant, r2(x.total)] : null },
        { titulo: 'Precio de cada proveedor', columnas: [C('Proveedor'), C('Fecha'), C('Último precio', 'numero')], filas: [...m.entries()].sort((a, b) => a[1].ultimo - b[1].ultimo).map(([v, y]) => ({ valores: [nombreProv(v), y.fecha ? fmt.fechaDia(y.fecha) : 'Catálogo', y.ultimo], det: v === vid ? null : dProducto(pid, v) })) }] }; };
    // Productos de un proveedor (en: solo algunos), con lo comprado y el ahorro posible.
    const dProveedor = (vid, en = () => true, titulo = nombreProv(vid)) => () => DC().lista({ titulo, sub: periodoTxt(), xs: [...precios].filter(([pid, m]) => visibleProd(pid) && m.has(vid) && en(m, m.get(vid), pid)).map(([pid, m]) => ({ pid, x: m.get(vid) })).sort((a, b) => b.x.total - a.x.total), det: (r) => dProducto(r.pid, vid),
      cols: [['Producto', 'texto', (r) => prodTxt(r.pid)], ['Último precio', 'numero', (r) => r.x.ultimo], ['Mejor precio', 'numero', (r) => minimo(r.pid)], ['Compras del periodo', 'monto', (r) => r.x.total], ['Ahorro posible', 'monto', (r) => ahorroDe(r.pid, r.x)]] })();
    // Productos en común de dos proveedores, con el último precio de cada uno.
    const dComun = (vid, c) => () => DC().lista({ titulo: `${nombreProv(vid)} · ${c.nombre}`, sub: 'Productos en común', xs: [...precios].filter(([pid, m]) => visibleProd(pid) && m.has(vid) && m.has(c.id)).map(([pid, m]) => ({ pid, a: m.get(vid).ultimo, b: m.get(c.id).ultimo })), det: (r) => dProducto(r.pid, vid),
      cols: [['Producto', 'texto', (r) => prodTxt(r.pid)], ['Su precio', 'numero', (r) => r.a], ['Precio del otro', 'numero', (r) => r.b], ['Diferencia', 'porcentaje', (r) => (r.a - r.b) / r.b]] })();
    const dRanking = (titulo, R) => (R.length ? DC().lista({ titulo, sub: periodoTxt(), xs: R, det: (r) => dProveedor(r.id), cols: [['Proveedor', 'texto', (r) => r.nombre], ['Productos', 'numero', (r) => r.productos], ['Compras del periodo', 'monto', (r) => r.compras], ['Ahorro posible', 'monto', (r) => r.ahorro]] }) : null);
    const dProductos = (titulo, pids) => (pids.length ? DC().lista({ titulo, sub: periodoTxt(), xs: pids, det: (pid) => dProducto(pid), cols: [['Producto', 'texto', prodTxt], ['Proveedores', 'numero', (pid) => precios.get(pid).size], ['Mejor precio', 'numero', minimo]] }) : null);
    const tabla = (cols, filas, cls = () => '', det = () => null) => `<div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr>${cols.map((c, i) => `<th class="${i ? 'num' : ''}">${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${filas.map((fl, k) => `<tr class="${cls(k)}"${window.DETALLE.attr(filas.length <= 6000 && det(k))}>${fl.map((v, i) => celda(v, i, cols)).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}" class="tk-vacio">No hay precios con esos parámetros.</td></tr>`}</tbody></table></div>`;

    function pintar() {
      const P = provSel();
      const kpi = (t, v, cls = '', det) => `<div class="ec-kpi ${cls}"${window.DETALLE.attr(det)}><small>${esc(t)}</small><b>${esc(v)}</b></div>`;
      let html;
      if (P) {
        const R = calcularProveedor(P), dMas = dProveedor(P.id), min = (m) => Math.min(...[...m.values()].map((y) => y.ultimo));
        html = `<div class="ec-kpis">${kpi('Productos en su lista', R.total.toLocaleString('es-GT'), '', dMas)}${kpi('Con otros proveedores', R.comparables.toLocaleString('es-GT'), '', dProveedor(P.id, (m) => m.size > 1, 'Con otros proveedores'))}${kpi('Es el más barato en', R.comparables ? `${R.mejores} · ${((R.mejores / R.comparables) * 100).toFixed(0)}%` : '—', 'pp-bien', dProveedor(P.id, (m, x) => m.size > 1 && x.ultimo <= min(m) + 1e-9, 'Es el más barato en'))}${kpi('Sobreprecio promedio', R.comparables ? p1(R.sobre) : '—', R.sobre > 0 ? 'ec-alerta' : '')}${kpi('Ahorro posible', `Q ${fmt.monto(R.ahorro)}`, R.ahorro > 0.004 ? 'ec-alerta' : '', dProveedor(P.id, (m, x, pid) => ahorroDe(pid, x) > 0, 'Ahorro posible'))}${kpi('Proveedores comparados', R.comparativo.length.toLocaleString('es-GT'), 'ec-fin')}</div>
          ${f.vista === 'GRAFICA' ? `<div class="ca-graficas">${graficas(P, R).join('') || '<p class="vacio">No hay datos para graficar.</p>'}</div>`
          : `<div class="ca-sec">Lista de precios del proveedor</div>${tabla(COLS_P, R.filas.map(filaP), (k) => (R.filas[k].esMejor ? '' : 'pr-alerta'), (k) => dProducto(R.filas[k].pid, P.id))}
             <div class="ca-sec">Resumen comparativo con otros proveedores</div>${tabla(COLS_C, R.comparativo.map(filaC), undefined, (k) => dComun(P.id, R.comparativo[k]))}`}`;
      } else {
        const R = calcularRanking();
        const comp = R.filter((r) => r.comparables), pids = [...precios.keys()].filter(visibleProd), dRank = dRanking('Ranking de precios de proveedores', R);
        html = `<div class="ec-kpis">${kpi('Proveedores con precios', R.length.toLocaleString('es-GT'), '', dRank)}${kpi('Productos con precio', [...precios.keys()].filter(visibleProd).length.toLocaleString('es-GT'), '', dProductos('Productos con precio', pids))}${kpi('Con 2 o más proveedores', [...precios.entries()].filter(([pid, m]) => visibleProd(pid) && m.size > 1).length.toLocaleString('es-GT'), '', dProductos('Con 2 o más proveedores', pids.filter((pid) => precios.get(pid).size > 1)))}${kpi('Compras del periodo', `Q ${fmt.monto(R.reduce((s, r) => s + r.compras, 0))}`, 'ec-fin', dRank)}${kpi('Ahorro posible total', `Q ${fmt.monto(R.reduce((s, r) => s + r.ahorro, 0))}`, 'ec-alerta', dRank)}${kpi('Proveedores comparables', comp.length.toLocaleString('es-GT'), '', dRanking('Proveedores comparables', comp))}</div>
          ${f.vista === 'GRAFICA' ? `<div class="ca-graficas">${graficas(null, R).join('') || '<p class="vacio">No hay datos para graficar.</p>'}</div>`
          : `<div class="ca-sec">Ranking de proveedores · elige un proveedor arriba para ver su lista de precios</div>${tabla(COLS_R, R.map(filaR), undefined, (k) => dProveedor(R[k].id))}`}`;
      }
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico">
          <div class="cl-banda">${esc(tituloRep(P))} · ${esc(empresaTxt())} · compras del ${esc(fmt.fechaDia(f.desde))} al ${esc(fmt.fechaDia(f.hasta))}</div>
          ${html}
          <p class="pp-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Precios de las compras registradas, por unidad, en quetzales y con el descuento aplicado. Sin compras en el periodo se usa el último costo del catálogo. El ahorro posible es lo comprado en el periodo por la diferencia con el mejor precio.</p>
        </div>`;
      if (window.CUENTAS_XLSX?.ajustarAlto) window.CUENTAS_XLSX.ajustarAlto(cont);
    }

    // Contenido para PDF y Excel: secciones con sus columnas y filas.
    function secciones() {
      const P = provSel();
      if (!P) { const R = calcularRanking(); return { P, R, sec: [{ titulo: 'Ranking de proveedores', cols: COLS_R, filas: R.map(filaR) }] }; }
      const R = calcularProveedor(P);
      return { P, R, sec: [{ titulo: 'Lista de precios del proveedor', cols: COLS_P, filas: R.filas.map(filaP), alerta: R.filas.map((r) => !r.esMejor) }, { titulo: 'Resumen comparativo con otros proveedores', cols: COLS_C, filas: R.comparativo.map(filaC) }] };
    }

    function pdf() {
      const { P, R, sec } = secciones();
      if (!sec[0].filas.length) return window.FIN.aviso('No hay precios con esos parámetros');
      const td = (v, c) => (typeof v === 'number' ? `<td class="n">${/precio|Promedio/i.test(c) ? esc(q4(v)) : /Ahorro|Compras/.test(c) ? (v > 0.004 ? fmt.monto(v) : '') : v.toLocaleString('es-GT')}</td>` : `<td>${esc(String(v))}</td>`);
      imprimir(tituloRep(P), `<style>h3{margin:12px 0 4px;font-size:13px}tr.al td{color:#8c1d18}.gr svg{width:100%;height:auto;margin-top:8px;page-break-inside:avoid}.nt{font-size:10px;color:#555}</style>
        <h1>${esc(tituloRep(P))}</h1><h2>${esc(parametros(P).join(' · '))}</h2>
        ${sec.map((s) => `<h3>${esc(s.titulo)}</h3><table><thead><tr>${s.cols.map((c, i) => `<th class="${i ? 'n' : ''}">${esc(c)}</th>`).join('')}</tr></thead><tbody>${s.filas.map((fl, k) => `<tr class="${s.alerta && s.alerta[k] ? 'al' : ''}">${fl.map((v, i) => td(v, s.cols[i])).join('')}</tr>`).join('')}</tbody></table>`).join('')}
        <p class="nt">Precios de las compras registradas, por unidad, en quetzales y con el descuento aplicado; sin compras en el periodo, el último costo del catálogo.</p>
        <div class="gr">${graficas(P, R).join('')}</div>`, { locId: ctx.sel.loc, horizontal: true });
    }

    async function excel() {
      const { P, R, sec } = secciones();
      if (!sec[0].filas.length) return window.FIN.aviso('No hay precios con esos parámetros');
      if (!window.REPORTE_XLSX) return window.FIN.aviso('No se pudo generar el Excel');
      const n = Math.max(...sec.map((s) => s.cols.length));
      const tipo = (c) => (/precio|Promedio/i.test(c) ? 'numero' : /Ahorro|Compras/.test(c) ? 'monto' : /Productos|Comparables|barato en|común/.test(c) ? 'numero' : 'texto');
      const columnas = sec[0].cols.map((c, i) => ({ titulo: c, ancho: i === 0 ? 44 : /Mejor proveedor/.test(c) ? 30 : 15, tipo: tipo(c) }));
      const pad = (a) => [...a, ...Array(Math.max(0, n - a.length)).fill('')];
      const filas = [];
      sec.forEach((s, k) => {
        if (k) { filas.push({ tipo: 'nota', valores: [''], combinar: true }); filas.push({ tipo: 'grupo', valores: pad([s.titulo.toUpperCase()]), combinar: true }); filas.push({ tipo: 'subtotal', valores: pad(s.cols) }); }
        s.filas.forEach((fl, j) => filas.push({ valores: pad(fl.map((v) => (typeof v === 'number' ? r4(v) : v))), resaltar: s.alerta && s.alerta[j] ? 1 : 0 }));
      });
      filas.push({ tipo: 'nota', valores: ['Precios de las compras registradas, por unidad, en quetzales y con el descuento aplicado; sin compras en el periodo, el último costo del catálogo. Ahorro posible: lo comprado por la diferencia con el mejor precio.'], combinar: true });
      const imagenes = await Promise.all(graficas(P, R).map((g) => window.GRAFICAS.png(g))).catch(() => []);
      const e = ctx.localidad(ctx.sel.loc);
      return Promise.resolve(window.REPORTE_XLSX.generar({ titulo: tituloRep(P), parametros: parametros(P), orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Precios de proveedores',
        archivo: `precios_proveedores_${P ? P.codigo ?? P.id : 'ranking'}_${e?.codigo || ''}_${f.hasta}`, columnas: n > columnas.length ? [...columnas, ...Array(n - columnas.length).fill({ titulo: '', ancho: 12, tipo: 'texto' })] : columnas, filas, imagenes }))
        .catch((er) => window.FIN.aviso(er.message || 'No se pudo generar el Excel'));
    }

    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') { cargado = ''; f.proveedor = ''; return consultar(); }
      if (cambio !== 'otro') return;
      const n = e.target.name;
      if (!n || !(n in f)) return;
      f[n] = e.target.value;
      if (n === 'desde' || n === 'hasta') { if (!f.desde || !f.hasta || f.desde > f.hasta) return; return consultar(); }
      return pintar();
    });
    cont.addEventListener('click', (e) => {
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'vista') { f.vista = f.vista === 'TABLA' ? 'GRAFICA' : 'TABLA'; pintarFiltros(); return pintar(); }
      if (a === 'pdf') return pdf();
      if (a === 'etiquetas') { const { P, R } = secciones(); return window.ETIQUETAS.deLista(ctx.sel.loc, tituloRep(P), P ? R.filas.map((r) => r.pid) : [...precios.keys()].filter(visibleProd)); }
      if (a === 'excel') return excel();
    });
    iniciar();
  };
})();
