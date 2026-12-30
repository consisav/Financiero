// Compras · Mantenimientos · Kardex de Productos. El diseño depende de lo que vende la empresa
// (localidades.tipo_venta):
//   Productos no perecederos: «Productos en bodega» con la existencia por serie.
//   Medicamentos y perecederos (o sin definir): «Movimientos de productos en bodega» con lote,
//   fabricación, vencimiento, existencia por lote y costo promedio, entre fechas.
// Arriba el catálogo de productos (subir / bajar para recorrerlo) y abajo sus entradas y salidas,
// de la más reciente a la más antigua, con su documento interno y físico.
// Compras · Mantenimientos · Análisis de Costos: compras de cada producto, promedio, descuentos,
// bonificaciones, notas de crédito y costo neto.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};


  // Cuando no hay datos, se dice qué se pudo leer de la base de datos con la sesión del usuario (para ubicar la causa).
  async function sondeoInventario(sb, loc, productoId) {
    const cuenta = async (q) => { const r = await q; return r.error ? `error: ${r.error.message}` : r.count ?? 0; };
    const base = () => sb.from('inventario_movimientos').select('id', { count: 'exact', head: true });
    const [total, empresa, migr, prod] = await Promise.all([cuenta(base()), cuenta(base().eq('localidad_id', loc)), cuenta(base().eq('origen_anterior', 'MIGRADO')), productoId ? cuenta(base().eq('producto_id', productoId)) : '—']);
    // Otras tablas con la misma regla de lectura (para saber si el bloqueo es solo de los movimientos).
    const otra = (t) => cuenta(sb.from(t).select('*', { count: 'exact', head: true }));
    const [act, prods, tipos, docs, exis] = await Promise.all([sb.rpc('usuario_activo').then((r) => (r.error ? `error: ${r.error.message}` : String(r.data))), otra('productos'), otra('tipos_movimiento_inventario'), otra('documentos_inventario'), otra('existencias')]);
    const dg = await sb.rpc('diagnostico_inventario'); const d0 = dg.data || {}; const diag = dg.error ? ` · diagnóstico no instalado (${dg.error.message})` : ` · SESIÓN: rol ${d0.rol} · VE ${d0.movimientos_que_ve} DE ${d0.movimientos_total} MOVIMIENTOS EN LA BASE · documentos ${d0.documentos_que_ve} · tabla ${d0.tablas} · reglas ${d0.reglas}`;
    return `${diag.replace(/^ · /, "")} — Lectura: ${total} movimiento(s) visibles en total · ${empresa} de esta empresa · ${migr} migrados${productoId ? ` · ${prod} de este producto (todas las bodegas)` : ''}. Usuario activo: ${act} · productos ${prods} · tipos de movimiento ${tipos} · documentos de inventario ${docs} · existencias ${exis}${diag}.`;
  }

  const cant = (n) => Number(n || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const fechaHora = (d, t) => `${fmt.fechaDia(d)}${t ? ` ${new Date(t).toLocaleTimeString('es-GT', { timeZone: 'America/Guatemala', hour: '2-digit', minute: '2-digit', hour12: false })}` : ''}`;
  // Tipo de movimiento: código y nombre, según su origen y documento.
  function tipoMov(m) {
    if (m.tipos_movimiento_inventario) return [m.tipo_movimiento, m.tipos_movimiento_inventario.descripcion];
    if (m.origen === 'INGRESO') return [1, 'INGRESO - ORDEN DE COMPRA'];
    if (m.origen === 'COMPRA') return [2, 'INGRESO - COMPRA'];
    if (m.origen === 'NOTA' && m.nota_venta_lineas) return [10, 'INGRESO - DEVOLUCIÓN CLIENTE'];
    if (m.origen === 'NOTA') return m.c < 0 ? [3, 'SALIDA - NOTA DE CRÉDITO'] : [4, 'INGRESO - NOTA DE DÉBITO'];
    if (m.origen === 'VENTA') return [8, 'SALIDA - FACTURA'];
    if (m.origen === 'CONSIGNACIÓN') return m.c > 0 ? [5, 'INGRESO - CONSIGNACIÓN'] : [6, 'SALIDA - DEVOLUCIÓN CONSIGNACIÓN'];
    if (m.origen === 'DESPACHO') return [8, 'SALIDA - FACTURA'];
    if (m.origen === 'TRASLADO') return [9, m.c > 0 ? 'INGRESO - TRASLADO' : 'SALIDA - TRASLADO'];
    if (m.origen === 'EXPORTACIÓN') return [14, m.c > 0 ? 'INGRESO - REVERSIÓN EXPORTACIÓN' : 'SALIDA - DESPACHO EXPORTACIÓN'];
    if (m.origen === 'ARMADO') return [13, m.c > 0 ? 'INGRESO - ARMADO DE PRODUCTO' : 'SALIDA - DESPACHO UNIFICACIÓN PRODUCTO'];
    if (m.doc?.tipo === 'DEVOLUCIÓN') return [12, m.c > 0 ? 'INGRESO - REINGRESO' : 'SALIDA - DEVOLUCIÓN'];
    if (m.doc?.tipo === 'AJUSTE LOTE') return [11, m.c > 0 ? 'INGRESO - AJUSTE DE LOTE' : 'SALIDA - AJUSTE DE LOTE'];
    return [7, m.c > 0 ? 'INGRESO - AJUSTE' : 'SALIDA - AJUSTE'];
  }

  // op: { titulo, grupo, costos } · costos false: Kardex sin costos (solo cantidades por lote y existencias).
  function kardex(cont, op = {}) {
    const conCostos = op.costos !== false;
    const ctx = montar(cont, { titulo: op.titulo || 'Kardex de Productos', icono: 'ti-list-numbers', clase: `bk-movimientos bm-solo kx-kardex ${conCostos ? 'kx-costos' : 'kx-sin-costos'}`, grupo: op.grupo || 'Compras · Mantenimientos' });
    const { sb } = ctx;
    const f = { bodega: '', todas: false, desde: '', hasta: fmt.hoy(), formato: 'PDF', inactivos: false, buscar: '' };
    let tipoVenta = null, productos = [], bodegas = [], existencias = new Map();
    let sel = null, movs = [], inicial = 0, sondeo = '', costos = new Map(), res = null, pagP = 0, pagM = 0, abrirId = Number(op.abrir) || null;
    const K = window.KARDEX_COSTOS;
    const noPerecedero = () => tipoVenta === 'NO PERECEDEROS';
    const prod = (id) => productos.find((p) => p.id === id);
    const bodega = (id) => bodegas.find((b) => b.id === id);
    const visibles = () => {
      const q = f.buscar.trim().toLowerCase();
      return productos.filter((p) => (f.inactivos || p.estado === 'ACTIVO') && (!q || [p.codigo, p.codigo_producto, p.codigo_barras, p.nombre, p.principio_activo].some((v) => String(v || '').toLowerCase().includes(q))));
    };
    const existencia = (id) => {
      if (f.todas || !f.bodega) return bodegas.reduce((t, b) => t + (existencias.get(`${id}|${b.id}`) || 0), 0);
      return existencias.get(`${id}|${f.bodega}`) || 0;
    };

    function pintarFiltros() { ctx.filtros(''); }
    async function iniciar() {
      if (!(await ctx.cargarBase())) return;
      pintarFiltros();
      await cargarLocalidad();
    }
    async function cargarLocalidad() {
      const loc = ctx.sel.loc;
      if (!loc) { ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-list-numbers'); return; }
      const [l, p, b, ex, cs] = await Promise.all([
        sb.from('localidades').select('tipo_venta').eq('id', loc).maybeSingle(),
        sb.from('productos').select('*, clasificaciones_producto(nombre), tipos_producto(nombre), tipos_medida(nombre)').eq('localidad_id', loc).order('codigo'),
        sb.from('bodegas').select('id, codigo, nombre, estado, tipo, bodega_mayor_id').eq('localidad_id', loc).order('codigo'),
        sb.from('existencias').select('producto_id, bodega_id, existencia').eq('localidad_id', loc),
        conCostos ? K.deEmpresa(sb, loc) : null
      ]);
      tipoVenta = l.error ? null : l.data?.tipo_venta || null;
      productos = p.data || [];
      bodegas = (b.data || []).filter((x) => x.estado === 'ACTIVO');
      existencias = new Map((ex.data || []).map((x) => [`${x.producto_id}|${x.bodega_id}`, Number(x.existencia)]));
      // Con varias bodegas se empieza con todas: si no, los productos guardados en otra bodega se veían en cero y sin movimientos.
      f.todas = bodegas.length > 1; f.bodega = String(bodegas[0]?.id || '');
      const conMov = productos.find((x) => existencia(x.id) && visibles().includes(x)) || productos.find((x) => bodegas.some((bb) => existencias.has(`${x.id}|${bb.id}`)));
      costos = cs?.mapa || new Map();
      sel = (conMov || visibles()[0])?.id || null;
      // Abierto desde la definición de un artículo: se muestra ese producto, aunque esté inactivo.
      if (abrirId) { const p1 = prod(abrirId); if (p1) { if (p1.estado !== 'ACTIVO') f.inactivos = true; sel = p1.id; } else window.FIN.aviso('Ese artículo no es de la empresa elegida'); abrirId = null; }
      pintar();
      await consultar();
    }
    async function consultar() {
      movs = []; inicial = 0; res = null; pagM = 0; const vez = consultar.vez = (consultar.vez || 0) + 1;
      if (!sel) return pintarMovs();
      let q = sb.from('inventario_movimientos').select(`id, fecha, creado_en, cantidad, costo_unitario, origen, lote, fecha_vencimiento, usuario, bodega_id,
          ingreso_lineas(fecha_fabricacion, ingresos_compra(numero, serie, documento, ordenes_compra(numero))), compra_articulos(compras(numero, serie, documento, proveedor_nombre)),
          nota_compra_lineas(fecha_fabricacion, notas_compra(numero, tipo, serie, documento, proveedor_nombre)), consignacion_lineas(consignaciones(numero, tipo_documento, serie, documento, proveedor_nombre)),
          factura_venta_lineas(fecha_fabricacion, facturas_venta(numero, serie, numero_dte, nombre)), nota_venta_lineas(fecha_fabricacion, notas_venta(numero, serie, numero_dte, nombre)),
          documento_inventario_lineas(fecha_fabricacion, nueva_fabricacion, documentos_inventario(numero, tipo, descripcion)),
          tipo_movimiento, no_doc_anterior, documento_fisico, fecha_fabricacion, fecha_movimiento, observaciones, tipos_movimiento_inventario(descripcion)${conCostos ? ', costo_movimiento, costo_promedio, costo_total, existencia_acumulada, registro_anterior, estado_anterior, ingreso_linea_id' : ''}`)
        .eq('localidad_id', ctx.sel.loc).eq('producto_id', sel).order('fecha').order('id');
      if (!f.todas && f.bodega) q = q.eq('bodega_id', Number(f.bodega));
      if ((conCostos || !noPerecedero()) && f.hasta) q = q.lte('fecha', f.hasta);
      const { data, error } = await q.limit(20000);
      if (vez !== consultar.vez || !cont.isConnected) return;   // ya se eligió otro producto
      if (error) { ctx.pDet.querySelector('[data-movs]').innerHTML = `<p class="vacio">${esc(error.message)}</p>`; return; }
      // Saldos en orden cronológico: total, por lote o serie y costo promedio ponderado.
      let total = 0, valor = 0, prom = 0;
      const lotes = new Map();
      if (conCostos) res = K.calcular(data || []);
      const todos = (res ? res.filas : data || []).map((x) => {
        const c = Number(x.cantidad), costo = Number(x.costo_unitario);
        if (c > 0) { valor += c * costo; total += c; prom = total ? valor / total : costo; }
        else { total += c; valor = total * prom; }
        const lote = x.lote || '';
        lotes.set(lote, (lotes.get(lote) || 0) + c);
        const ing = x.ingreso_lineas?.ingresos_compra, com = x.compra_articulos?.compras, nota = x.nota_compra_lineas?.notas_compra, con = x.consignacion_lineas?.consignaciones;
        const fv = x.factura_venta_lineas?.facturas_venta, nv = x.nota_venta_lineas?.notas_venta, di = x.documento_inventario_lineas?.documentos_inventario;
        const venta = fv || nv ? { numero: (fv || nv).numero, serie: (fv || nv).serie, documento: (fv || nv).numero_dte } : null;
        const d = ing || com || nota || con || venta || (di ? { numero: di.numero, serie: di.tipo === 'TRASLADO' ? 'TRASLADO' : 'AJUSTE' } : null) || {};
        const m = { ...x, c, costo, ...(res ? {} : { total, exLote: lotes.get(lote), prom, valorTotal: total * prom }), lote, creado_en: x.fecha_movimiento || x.creado_en,
          interno: d.numero ?? x.no_doc_anterior ?? '', fisico: [d.serie, d.documento].filter(Boolean).join('-') || (x.documento_fisico || ''), tercero: com?.proveedor_nombre || nota?.proveedor_nombre || con?.proveedor_nombre || fv?.nombre || nv?.nombre || '', doc: di || null,
          fabricacion: x.ingreso_lineas?.fecha_fabricacion || x.nota_compra_lineas?.fecha_fabricacion || x.factura_venta_lineas?.fecha_fabricacion || x.nota_venta_lineas?.fecha_fabricacion
            || (di?.tipo === 'AJUSTE LOTE' && c > 0 ? x.documento_inventario_lineas?.nueva_fabricacion : x.documento_inventario_lineas?.fecha_fabricacion) || x.fecha_fabricacion || null, orden: ing?.ordenes_compra?.numero || '' };
        [m.tipo, m.nombre] = tipoMov(m);
        return m;
      });
      const desde = (conCostos || !noPerecedero()) && f.desde ? f.desde : '';
      inicial = desde ? todos.filter((m) => m.fecha < desde).reduce((t, m) => t + m.c, 0) : 0;
      sondeo = '';
      movs = todos.filter((m) => !desde || m.fecha >= desde).reverse();
      pintarMovs();
    }

    // ---------- Pintar ----------
    function pintar() {
      if (conCostos) return pintarC();
      const np = noPerecedero();
      const p = prod(sel);
      ctx.pDet.innerHTML = `
        <div class="bm-form kx-form cl-clasico ${np ? 'kx-np' : 'kx-pe'}">
          ${np ? `<div class="cl-banda kx-banda"><span>Productos en bodega (Kardex)</span><small>${esc({ MEDICAMENTOS: 'Medicamentos', PERECEDEROS: 'Productos perecederos', 'NO PERECEDEROS': 'Productos no perecederos' }[tipoVenta] || 'Venta de productos sin definir en la empresa')}</small></div>` : ''}
          ${np ? '' : barraES()}
          <section class="kx-cat">
            ${np ? `<div class="kx-cat-cab">
              <label class="tk-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar placeholder="Código, código de barras, nombre o principio activo…" value="${esc(f.buscar)}" aria-label="Buscar producto"></label>
              ${np ? `<span class="kx-imp"><select data-formato aria-label="Formato"><option ${f.formato === 'PDF' ? 'selected' : ''}>PDF</option><option ${f.formato === 'EXCEL' ? 'selected' : ''}>EXCEL</option></select><button type="button" class="boton primario-sm" data-accion="imprimir"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir</button></span>`
                : ''}
            </div>` : ''}
            <div class="pc-lineas kx-productos"><table>
              <thead><tr><th class="num">${np ? 'ID' : 'Código'}</th><th>Código producto</th><th>Nombre</th>${np ? '<th>Clasificación</th><th>Línea / principio activo</th>' : '<th>Principio activo</th><th>Estado</th>'}<th class="num">Existencia</th></tr></thead>
              <tbody data-productos>${filasProductos()}</tbody>
            </table></div>
          </section>
          ${np ? barraES() : ''}
          <section class="kx-movs" data-movs></section>
        </div>`;
      if (p) ctx.pDet.querySelector(`tr[data-prod="${p.id}"]`)?.scrollIntoView({ block: 'nearest' });
    }
    function filasProductos() {
      const np = noPerecedero();
      return visibles().map((p) => `<tr data-prod="${p.id}" class="${p.id === sel ? 'actual' : ''}" tabindex="0">
          <td class="num fuerte">${p.codigo}</td><td>${esc(p.codigo_producto || '')}</td><td class="cx-nombre" title="${esc(p.nombre)}">${esc(p.nombre)}</td>
          ${np ? `<td class="tk-tenue">${esc(p.clasificaciones_producto?.nombre || '')}</td><td>${esc(p.principio_activo || p.tipos_producto?.nombre || '')}</td>`
            : `<td class="cx-nombre" title="${esc(p.principio_activo || '')}">${esc(p.principio_activo || '')}</td><td><span class="pc-marca ${p.estado === 'ACTIVO' ? 'aprobada' : 'anulada'}">${esc(p.estado.charAt(0) + p.estado.slice(1).toLowerCase())}</span></td>`}
          <td class="num ${existencia(p.id) ? 'fuerte' : 'tk-tenue'}">${cant(existencia(p.id))}</td></tr>`).join('')
        || '<tr><td colspan="6" class="tk-vacio">Ningún producto coincide.</td></tr>';
    }
    function barraES() {
      const np = noPerecedero();
      return `<section class="kx-es">
          ${np ? '<b class="kx-es-tit">Entradas y salidas</b>' : `<label class="tk-buscar kx-es-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar placeholder="Buscar producto: código, barras, nombre o principio activo…" value="${esc(f.buscar)}" aria-label="Buscar producto"></label>`}
          <div class="kx-nav"><button type="button" class="boton secundario-sm" data-mover="-1" title="Producto anterior"><i class="ti ti-chevron-up" aria-hidden="true"></i> Subir</button><button type="button" class="boton secundario-sm" data-mover="1" title="Producto siguiente"><i class="ti ti-chevron-down" aria-hidden="true"></i> Bajar</button></div>
          <label class="campo kx-bod"><span>Bodega</span><select data-bodega ${f.todas && !np ? 'disabled' : ''}>${np && bodegas.length > 1 ? `<option value="" ${f.todas ? 'selected' : ''}>Todas las bodegas</option>` : ''}${bodegas.map((b) => `<option value="${b.id}" ${String(b.id) === f.bodega && !(np && f.todas) ? 'selected' : ''}>${b.codigo} · ${esc(b.nombre)}</option>`).join('')}</select></label>
          ${np ? '' : `
          <div class="kx-radios"><label><input type="radio" name="kx-todas" value="0" ${f.todas ? '' : 'checked'}> Bodega seleccionada</label><label><input type="radio" name="kx-todas" value="1" ${f.todas ? 'checked' : ''}> Todas las bodegas</label></div>
          <label class="campo"><span>Fecha inicial</span><input type="date" data-f="desde" value="${f.desde}" max="${f.hasta}"></label>
          <label class="campo"><span>Fecha final</span><input type="date" data-f="hasta" value="${f.hasta}" min="${f.desde}"></label>
${np ? '' : `<label class="pc-check kx-inact"><input type="checkbox" data-inactivos ${f.inactivos ? 'checked' : ''}> Inactivos</label><span class="kx-tv" title="Tipo de venta de la empresa">${esc({ MEDICAMENTOS: 'Medicamentos', PERECEDEROS: 'Productos perecederos', 'NO PERECEDEROS': 'Productos no perecederos' }[tipoVenta] || 'Venta de productos sin definir en la empresa')}</span>`}
          <div class="kx-imp"><select data-formato aria-label="Formato"><option ${f.formato === 'PDF' ? 'selected' : ''}>PDF</option><option ${f.formato === 'EXCEL' ? 'selected' : ''}>EXCEL</option></select><button type="button" class="boton primario-sm" data-accion="imprimir"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir</button></div>`}
        </section>`;
    }
    // ---------- Detalle: del movimiento a su documento, y de cada saldo a sus movimientos ----------
    // En el kardex sin costos no se abre el documento: enseñaría los costos que esa pantalla no muestra.
    const detDoc = (m) => (conCostos ? window.INVENTARIO_REPORTES?.detMov(m.id) : null);
    const detMovs = (titulo, ms, ini = 0, sg = 1) => () => { const c = window.DETALLE.col, xs = [...ms].reverse(), p = prod(sel);
      const filas = xs.map((m) => ({ valores: [fmt.fechaDia(m.fecha), m.nombre, String(m.interno ?? ''), m.fisico, bodega(m.bodega_id)?.nombre || '', m.lote, m.c * sg], det: detDoc(m) }));
      if (ini) filas.unshift({ valores: ['', `Saldo al ${fmt.fechaDia(f.desde)}`, '', '', '', '', ini], tipo: 'nota' });
      return { titulo, sub: p ? `${p.codigo_producto || p.codigo} · ${p.nombre}` : '', columnas: [c('Fecha'), c('Movimiento'), c('Docto. interno'), c('Docto. físico'), c('Bodega'), c('Lote'), c('Cantidad', 'numero')], filas,
        total: [`Total (${xs.length})`, '', '', '', '', '', ini + xs.reduce((t, m) => t + m.c * sg, 0)] }; };
    function pintarMovs() {
      if (conCostos) return pintarMovsC();
      const caja = ctx.pDet.querySelector('[data-movs]');
      if (!caja) return;
      const np = noPerecedero();
      const p = prod(sel);
      const todas = f.todas || !f.bodega;
      const ent = movs.reduce((t, m) => t + (m.c > 0 ? m.c : 0), 0), sal = movs.reduce((t, m) => t + (m.c < 0 ? -m.c : 0), 0);
      const ult = movs[0];
      const n = movs.length, A = window.DETALLE.attr, dEx = A(n ? detMovs('Existencia', movs, inicial) : null);
      caja.innerHTML = `
        <div class="kx-resumen">${p ? `<b class="kx-res-prod" title="${esc(p.nombre)}">${esc(p.codigo_producto || String(p.codigo))} · ${esc(p.nombre)}</b>
          <span${A(ent ? detMovs('Entradas', movs.filter((m) => m.c > 0)) : null)}>Entradas <b class="kx-ent">${cant(ent)}</b></span><span${A(sal ? detMovs('Salidas', movs.filter((m) => m.c < 0), 0, -1) : null)}>Salidas <b class="kx-sal">${cant(sal)}</b></span><span${dEx}>Existencia <b>${cant(ult ? ult.total : inicial)}</b></span>
          ${np || !conCostos ? '' : `<span>Costo promedio <b>Q ${fmt.monto(ult?.prom || 0)}</b></span><span>Costo total <b>Q ${fmt.monto(ult?.valorTotal || 0)}</b></span>`}
          <span class="tk-tenue">${todas ? 'Todas las bodegas' : esc(bodega(Number(f.bodega))?.nombre || '')}</span>` : '<span class="tk-tenue">Elige un producto.</span>'}</div>
        <div class="pc-lineas kx-tabla"><table>
          ${np ? `<thead><tr><th class="pc-n">#</th><th class="num">Mov.</th><th>Movimiento</th><th class="num"># Interno dcto.</th><th>Docto. físico</th><th>Fecha movto.</th>${todas ? '<th>Bodega</th>' : ''}<th>Serie</th><th class="num">Cantidad</th><th class="num">Existencia serie</th><th class="num">Exist. total</th></tr></thead>
            <tbody>${movs.map((m, i) => `<tr${A(detDoc(m))}><td class="pc-n">${n - i}</td><td class="num tk-tenue">${m.tipo}</td><td><span class="kx-origen kx-${m.c > 0 ? 'e' : 's'}">${esc(m.nombre)}</span></td><td class="num">${m.interno}</td><td>${esc(m.fisico)}</td><td>${esc(fechaHora(m.fecha, m.creado_en))}</td>
              ${todas ? `<td>${esc(bodega(m.bodega_id)?.nombre || '')}</td>` : ''}<td>${esc(m.lote)}</td><td class="num ${m.c < 0 ? 'pc-rojo' : ''}">${cant(m.c)}</td><td class="num kx-col-lote">${cant(m.exLote)}</td><td class="num kx-col-total">${cant(m.total)}</td></tr>`).join('')
              || `<tr><td colspan="11" class="tk-vacio">${p ? `El producto no tiene entradas ni salidas.${sondeo ? `<br><small class="tk-tenue">${esc(sondeo)}</small>` : ''}` : ''}</td></tr>`}</tbody>
            <tfoot><tr${dEx}><td colspan="${todas ? 8 : 7}">${n} movimiento(s)</td><td class="num">${cant(ent - sal)}</td><td></td><td class="num">${cant(ult ? ult.total : 0)}</td></tr></tfoot>`
          : `<thead><tr><th class="pc-n">#</th><th class="num">Mov.</th><th>Movimiento</th><th class="num">Docto. interno</th><th>Fecha movto.</th><th>Docto. físico</th>${todas ? '<th>Bodega</th>' : ''}<th>Fabricación</th><th>Vencimiento</th><th>Lote</th><th class="num">Cant. ingreso</th><th class="num">Cant. salida</th><th class="num">Exist. lote</th><th class="num">Exist. producto</th>${conCostos ? '<th class="num">Costo unitario</th><th class="num">Costo movimiento</th><th class="num">Costo promedio</th><th class="num">Costo total</th>' : ''}</tr></thead>
            <tbody>${movs.map((m, i) => `<tr${A(detDoc(m))}><td class="pc-n">${n - i}</td><td class="num tk-tenue">${m.tipo}</td><td><span class="kx-origen kx-${m.c > 0 ? 'e' : 's'}">${esc(m.nombre)}</span></td><td class="num">${m.interno}</td><td>${esc(fechaHora(m.fecha, m.creado_en))}</td><td class="kx-fis" title="${esc(m.fisico)}">${esc(m.fisico)}</td>
              ${todas ? `<td>${esc(bodega(m.bodega_id)?.nombre || '')}</td>` : ''}<td>${esc(fmt.fechaDia(m.fabricacion))}</td><td class="${m.fecha_vencimiento && m.fecha_vencimiento < fmt.hoy() ? 'pc-rojo' : ''}">${esc(fmt.fechaDia(m.fecha_vencimiento))}</td><td>${esc(m.lote)}</td>
              <td class="num kx-col-ent">${m.c > 0 ? cant(m.c) : ''}</td><td class="num kx-col-ent pc-rojo">${m.c < 0 ? cant(m.c) : ''}</td><td class="num">${cant(m.exLote)}</td><td class="num kx-col-total">${cant(m.total)}</td>
              ${conCostos ? `<td class="num kx-col-costo">${fmt.monto(m.costo)}</td><td class="num kx-col-costo">${fmt.monto(m.c * m.costo)}</td><td class="num kx-col-costo">${fmt.monto(m.prom)}</td><td class="num kx-col-costo">${fmt.monto(m.valorTotal)}</td>` : ''}</tr>`).join('')}
              ${f.desde && p ? `<tr class="kx-ini"><td colspan="${todas ? 13 : 12}">Saldo al ${esc(fmt.fechaDia(f.desde))} (antes de la fecha inicial)</td><td class="num">${cant(inicial)}</td>${conCostos ? '<td colspan="4"></td>' : ''}</tr>` : ''}
              ${!movs.length ? `<tr><td colspan="18" class="tk-vacio">${p ? `Sin entradas ni salidas en el periodo.${sondeo ? `<br><small class="tk-tenue">${esc(sondeo)}</small>` : ''}` : ''}</td></tr>` : ''}</tbody>
            <tfoot><tr${dEx}><td colspan="${todas ? 10 : 9}">${n} movimiento(s)</td><td class="num">${cant(ent)}</td><td class="num">${cant(-sal)}</td><td></td><td class="num">${cant(ult ? ult.total : inicial)}</td>${conCostos ? `<td colspan="2"></td><td class="num">${fmt.monto(ult?.prom || 0)}</td><td class="num">${fmt.monto(ult?.valorTotal || 0)}</td>` : ''}</tr></tfoot>`}
        </table></div>`;
    }

    // ---------- Con costos: productos y movimientos por páginas, sin desplazamientos ----------
    const apilado = () => innerWidth <= 1100;
    function pintarC() {
      const tv = { MEDICAMENTOS: 'Medicamentos', PERECEDEROS: 'Productos perecederos', 'NO PERECEDEROS': 'Productos no perecederos' }[tipoVenta] || 'Venta de productos sin definir en la empresa';
      ctx.pDet.innerHTML = `<div class="bm-form kx-form kc-form">
        <section class="kc-barra">${K.volver(op.abrir)}
          <label class="tk-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar placeholder="Buscar producto: código, barras, nombre o principio activo…" value="${esc(f.buscar)}" aria-label="Buscar producto"></label>
          <label class="pc-check kx-inact"><input type="checkbox" data-inactivos ${f.inactivos ? 'checked' : ''}> Inactivos</label>
          <div class="kx-nav"><button type="button" class="boton secundario-sm" data-mover="-1" title="Producto anterior"><i class="ti ti-chevron-up" aria-hidden="true"></i> Subir</button><button type="button" class="boton secundario-sm" data-mover="1" title="Producto siguiente"><i class="ti ti-chevron-down" aria-hidden="true"></i> Bajar</button></div>
          <label class="campo kx-bod"><span>Bodega</span><select data-bodega>${bodegas.length > 1 ? `<option value="" ${f.todas ? 'selected' : ''}>Todas las bodegas</option>` : ''}${bodegas.map((b) => `<option value="${b.id}" ${!f.todas && String(b.id) === f.bodega ? 'selected' : ''}>${b.codigo} · ${esc(b.nombre)}</option>`).join('')}</select></label>
          <label class="campo"><span>Fecha inicial</span><input type="date" data-f="desde" value="${f.desde}" max="${f.hasta}"></label>
          <label class="campo"><span>Fecha final</span><input type="date" data-f="hasta" value="${f.hasta}" min="${f.desde}"></label>
          <div class="kx-imp"><select data-formato aria-label="Formato"><option ${f.formato === 'PDF' ? 'selected' : ''}>PDF</option><option ${f.formato === 'EXCEL' ? 'selected' : ''}>EXCEL</option></select><button type="button" class="boton primario-sm" data-accion="imprimir"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir</button></div>
        </section>
        <section class="kc-prods"><div class="kc-caja" data-kc-prods></div><div class="kc-pie" data-kc-pie="P" title="${esc(tv)}"></div></section>
        <section class="kc-movs"><div class="kc-res" data-kc-res></div><div class="kc-caja" data-movs></div><div class="kc-pie" data-kc-pie="M"></div></section></div>`;
      pintarProductosC(true); pintarMovsC();
    }
    function pintarProductosC(mostrar) {
      const caja = ctx.pDet.querySelector('[data-kc-prods]'); if (!caja) return;
      const xs = visibles(), n = apilado() ? 6 : innerHeight >= 900 ? 5 : innerHeight >= 760 ? 4 : 3, ps = Math.max(1, Math.ceil(xs.length / n));
      if (mostrar) pagP = Math.floor(Math.max(0, xs.findIndex((p) => p.id === sel)) / n);
      pagP = Math.max(0, Math.min(pagP, ps - 1));
      caja.innerHTML = `<table class="kc-tp"><thead><tr><th class="num">ID</th><th>Código</th><th>Nombre</th><th>Clasificación</th><th>${noPerecedero() ? 'Línea' : 'Principio activo'}</th><th class="num">Existencia</th><th class="num">Último costo</th><th class="num">Costo promedio</th><th class="num">Valor en bodega</th></tr></thead><tbody>${xs.slice(pagP * n, pagP * n + n).map((p) => { const c = costos.get(p.id), e = existencia(p.id), lin = noPerecedero() ? p.tipos_producto?.nombre || p.principio_activo : p.principio_activo || p.tipos_producto?.nombre;
        return `<tr data-prod="${p.id}" class="${p.id === sel ? 'actual' : ''} ${p.estado !== 'ACTIVO' ? 'pc-anulada' : ''}" tabindex="0"><td class="num fuerte" data-t="ID">${p.codigo}</td><td data-t="Código">${esc(p.codigo_producto || '')}</td><td data-t="Nombre">${esc(p.nombre)}</td><td data-t="Clasificación">${esc(p.clasificaciones_producto?.nombre || '')}</td><td data-t="Línea">${esc(lin || '')}</td><td class="num ${e ? 'fuerte' : 'tk-tenue'}" data-t="Existencia">${cant(e)}</td><td class="num" data-t="Último costo">${K.costo(c?.ultimo)}</td><td class="num" data-t="Costo promedio">${K.costo(c?.promedio || null)}</td><td class="num" data-t="Valor en bodega">${fmt.monto(e * (c?.promedio || 0))}</td></tr>`; }).join('') || '<tr><td colspan="9" class="tk-vacio">Ningún producto coincide.</td></tr>'}</tbody></table>`;
      ctx.pDet.querySelector('[data-kc-pie=P]').innerHTML = K.paginador('P', { pag: pagP, paginas: ps, desde: pagP * n + 1, hasta: Math.min(xs.length, pagP * n + n), n: xs.length }, 'productos');
    }
    function pintarMovsC() {
      const caja = ctx.pDet.querySelector('[data-movs]'); if (!caja) return;
      const p = prod(sel), A = window.DETALLE.attr, u = res?.ultimo, ent = movs.reduce((t, m) => t + (m.c > 0 ? m.c : 0), 0), sal = movs.reduce((t, m) => t + (m.c < 0 ? -m.c : 0), 0), ult = movs[0], ex = ult ? ult.total : inicial;
      const kpi = (t, v, sub, det, cls = '') => `<div class="ec-kpi ${cls}"${A(det || null)}><small>${t}</small><b>${v}</b>${sub ? `<span>${sub}</span>` : ''}</div>`;
      ctx.pDet.querySelector('[data-kc-res]').innerHTML = p ? `<div class="kc-prod"><small>${esc(p.codigo_producto || String(p.codigo))} · ${esc(f.todas || !f.bodega ? 'Todas las bodegas' : bodega(Number(f.bodega))?.nombre || '')}</small><b>${esc(p.nombre)}</b></div>
        ${kpi('Entradas', cant(ent), '', ent ? detMovs('Entradas', movs.filter((m) => m.c > 0)) : null)}${kpi('Salidas', cant(sal), '', sal ? detMovs('Salidas', movs.filter((m) => m.c < 0), 0, -1) : null)}${kpi('Existencia', cant(ex), '', movs.length ? detMovs('Existencia', movs, inicial) : null)}
        ${kpi('Último costo', u ? `Q ${K.costo(u.costo)}` : '—', u ? `${esc(fmt.fechaDia(u.m.fecha))} · ${u.origen === 'COMPRA' ? 'compra' : 'ajuste'}` : 'Sin compras con costo')}${kpi('Costo promedio', res?.promedio ? `Q ${K.costo(res.promedio)}` : '—', 'Ponderado', null, 'ec-fin')}${kpi('Costo total', `Q ${fmt.monto((res?.existencia || 0) * (res?.promedio || 0))}`, 'Existencia × promedio', null, 'ec-fin')}` : '<span class="tk-tenue">Elige un producto.</span>';
      caja.innerHTML = movs.length || f.desde ? K.tabla(movs, { serie: noPerecedero(), bodega: (id) => bodega(id)?.nombre || '', attr: (m) => A(detDoc(m)), conBodega: bodegas.length > 1, saldo: f.desde && p ? [`Saldo al ${fmt.fechaDia(f.desde)} (antes de la fecha inicial)`, inicial] : null }) : `<p class="tk-vacio">${p ? (res ? 'El producto no tiene entradas ni salidas.' : 'Cargando los movimientos…') : ''}</p>`;
      paginarC();
    }
    function paginarC() {
      const caja = ctx.pDet.querySelector('[data-movs]'); if (!caja) return;
      const cab = caja.querySelector('thead')?.offsetHeight || 0, r = K.paginar(caja, pagM, apilado() ? 900 : caja.clientHeight - cab - 1); pagM = r.pag;
      ctx.pDet.querySelector('[data-kc-pie=M]').innerHTML = K.paginador('M', { ...r, n: movs.length ? r.n : 0 }, 'movimientos');
    }
    if (conCostos) { const alCambiar = () => { if (!cont.isConnected) return removeEventListener('resize', alCambiar); pintarProductosC(true); paginarC(); }; addEventListener('resize', alCambiar); }

    // ---------- Imprimir ----------
    function imprimirKardex() {
      const p = prod(sel);
      if (!p) return window.FIN.aviso('Elige un producto');
      const np = noPerecedero();
      const e = ctx.localidad(ctx.sel.loc);
      const bod = f.todas || !f.bodega ? 'Todas las bodegas' : bodega(Number(f.bodega))?.nombre || '';
      const per = np ? '' : ` · ${f.desde ? `del ${fmt.fechaDia(f.desde)} ` : ''}al ${fmt.fechaDia(f.hasta)}`;
      const cab = np ? ['#', 'Movimiento', '# Interno', 'Docto. físico', 'Fecha', 'Serie', 'Cantidad', 'Exist. serie', 'Exist. total']
        : ['#', 'Movimiento', 'Docto. interno', 'Fecha', 'Docto. físico', 'Fabricación', 'Vencimiento', 'Lote', 'Ingreso', 'Salida', 'Exist. lote', 'Exist. producto', 'Costo unitario', 'Costo movimiento', 'Costo promedio', 'Costo total'];
      const n = movs.length;
      if (conCostos) return imprimirC(p, e, bod);
      const sinC = !np && !conCostos;
      if (sinC) cab.splice(-4, 4);
      const filas0 = movs.map((m, i) => np ? [n - i, m.nombre, m.interno, m.fisico, fechaHora(m.fecha, m.creado_en), m.lote, cant(m.c), cant(m.exLote), cant(m.total)]
        : [n - i, m.nombre, m.interno, fechaHora(m.fecha, m.creado_en), m.fisico, fmt.fechaDia(m.fabricacion), fmt.fechaDia(m.fecha_vencimiento), m.lote, m.c > 0 ? cant(m.c) : '', m.c < 0 ? cant(m.c) : '', cant(m.exLote), cant(m.total), fmt.monto(m.costo), fmt.monto(m.c * m.costo), fmt.monto(m.prom), fmt.monto(m.valorTotal)]);
      const filas = sinC ? filas0.map((r) => r.slice(0, -4)) : filas0;
      if (f.formato === 'EXCEL') {
        const r4 = (x) => Math.round((Number(x) || 0) * 10000) / 10000;
        const valores = movs.map((m, i) => (np ? [n - i, m.nombre, String(m.interno ?? ''), m.fisico, fechaHora(m.fecha, m.creado_en), m.lote, r4(m.c), r4(m.exLote), r4(m.total)]
          : [n - i, m.nombre, String(m.interno ?? ''), fechaHora(m.fecha, m.creado_en), m.fisico, fmt.fechaDia(m.fabricacion), fmt.fechaDia(m.fecha_vencimiento), m.lote, m.c > 0 ? r4(m.c) : '', m.c < 0 ? r4(m.c) : '', r4(m.exLote), r4(m.total),
            ...(sinC ? [] : [r4(m.costo), r4(m.c * m.costo), r4(m.prom), r4(m.valorTotal)])]));
        const tipoCol = (c) => (['Cantidad', 'Exist. serie', 'Exist. total', 'Ingreso', 'Salida', 'Exist. lote', 'Exist. producto'].includes(c) ? 'numero' : ['Costo unitario', 'Costo movimiento', 'Costo promedio', 'Costo total'].includes(c) ? 'monto' : c === '#' ? 'entero' : 'texto');
        const ancho = (c) => ({ '#': 6, Movimiento: 30, Fecha: 16, 'Docto. físico': 18 }[c] || 13);
        return window.REPORTE_XLSX.generar({
          titulo: `${np ? 'Productos en bodega' : 'Movimientos de productos en bodega'} (Kardex${!np && conCostos ? ' con costos' : ''})`,
          parametros: [`Empresa: ${e ? `${e.codigo} · ${e.nombre_comercial}` : ''}`, `Bodega: ${bod}`, ...(np ? [] : [`Periodo: ${f.desde ? `del ${fmt.fechaDia(f.desde)} ` : ''}al ${fmt.fechaDia(f.hasta)}`]),
            `Producto: ${p.codigo_producto || p.codigo} · ${p.nombre}`, `Existencia: ${cant(movs[0]?.total ?? inicial)}`, ...(!np && conCostos ? [`Costo promedio: Q ${fmt.monto(movs[0]?.prom || 0)}`] : [])],
          orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Kardex', archivo: `kardex_${p.codigo_producto || p.codigo}_${f.hasta}`,
          columnas: cab.map((c) => ({ titulo: c, tipo: tipoCol(c), ancho: ancho(c) })),
          filas: [...valores.map((v) => ({ valores: v })), ...(f.desde && !np ? [{ valores: [`Saldo al ${fmt.fechaDia(f.desde)} (antes de la fecha inicial): ${cant(inicial)}`], tipo: 'nota', combinar: true }] : [])]
        }).catch((err) => window.FIN.aviso(err.message || 'No se pudo generar el Excel'));
      }
      const num = np ? [6, 7, 8] : sinC ? [8, 9, 10, 11] : [8, 9, 10, 11, 12, 13, 14, 15];
      imprimir(`Kardex ${p.nombre}`, `<h1>${np ? 'Productos en bodega' : 'Movimientos de productos en bodega'} (Kardex${!np && conCostos ? ' con costos' : ''})</h1><h2>${esc(e ? `${e.codigo} · ${e.nombre_comercial}` : '')} · ${esc(bod)}${esc(per)}</h2>
        <div class="cab"><div><b>Código</b>${p.codigo}</div><div><b>Código producto</b>${esc(p.codigo_producto || '')}</div><div style="grid-column:span 2"><b>Nombre</b>${esc(p.nombre)}</div>
          <div style="grid-column:span 2"><b>${np ? 'Línea / principio activo' : 'Principio activo'}</b>${esc(p.principio_activo || p.tipos_producto?.nombre || '')}</div><div><b>Existencia</b>${cant(movs[0]?.total ?? inicial)}</div><div><b>${np || sinC ? 'Clasificación' : 'Costo promedio'}</b>${np || sinC ? esc(p.clasificaciones_producto?.nombre || '') : `Q ${fmt.monto(movs[0]?.prom || 0)}`}</div></div>
        <table><thead><tr>${cab.map((c, i) => `<th class="${num.includes(i) ? 'n' : ''}">${c}</th>`).join('')}</tr></thead>
        <tbody>${filas.map((r) => `<tr>${r.map((c, i) => `<td class="${num.includes(i) ? 'n' : ''}">${esc(String(c ?? ''))}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cab.length}">Sin movimientos.</td></tr>`}</tbody></table>`);
    }

    // Reporte con costos: las mismas columnas de la pantalla, en PDF horizontal o Excel.
    function imprimirC(p, e, bod) {
      const lote = noPerecedero() ? 'Serie' : 'Lote', per = `${f.desde ? `Del ${fmt.fechaDia(f.desde)} al` : 'Al'} ${fmt.fechaDia(f.hasta)}`, u = res?.ultimo, ex = movs[0]?.total ?? inicial, n = movs.length, r4 = (x) => Math.round((Number(x) || 0) * 10000) / 10000;
      const cols = [['#', 'entero', 6, (m, i) => n - i], ['Movimiento', 'texto', 26, (m) => m.nombre], ['Docto. interno', 'texto', 11, (m) => String(m.interno ?? '')], ['Docto. físico', 'texto', 18, (m) => m.fisico], ['Fecha', 'texto', 11, (m) => fmt.fechaDia(m.fecha)], ['Bodega', 'texto', 22, (m) => bodega(m.bodega_id)?.nombre || ''], [lote, 'texto', 14, (m) => m.lote],
        ...(noPerecedero() ? [] : [['Vencimiento', 'texto', 11, (m) => fmt.fechaDia(m.fecha_vencimiento)]]), ['Cantidad', 'numero', 11, (m) => r4(m.c)], [`Existencia ${lote.toLowerCase()}`, 'numero', 12, (m) => r4(m.exLote)], ['Existencia total', 'numero', 12, (m) => r4(m.total)],
        ['Costo unitario', 'monto', 13, (m) => r4(m.costo)], ['Costo movimiento', 'monto', 14, (m) => r4(m.movimiento)], ['Costo promedio', 'monto', 13, (m) => r4(m.prom)], ['Costo total', 'monto', 14, (m) => r4(m.valorTotal)], ['Estado', 'texto', 10, (m) => K.estado(m)[0]], ['Usuario', 'texto', 14, (m) => m.usuario || ''], ['Observaciones', 'texto', 34, (m) => m.observaciones || '']];
      const datos = [`Existencia: ${cant(ex)}`, `Último costo: ${u ? `Q ${K.costo(u.costo)} (${fmt.fechaDia(u.m.fecha)})` : 'sin compras con costo'}`, `Costo promedio: Q ${K.costo(res?.promedio || 0)}`, `Costo total: Q ${fmt.monto((res?.existencia || 0) * (res?.promedio || 0))}`], saldo = f.desde ? `Saldo al ${fmt.fechaDia(f.desde)} (antes de la fecha inicial): ${cant(inicial)}` : '';
      if (f.formato === 'EXCEL') return window.REPORTE_XLSX.generar({ titulo: 'Kardex con costos', parametros: [`Empresa: ${e ? `${e.codigo} · ${e.nombre_comercial}` : ''}`, `Bodega: ${bod}`, `Periodo: ${per}`, `Producto: ${p.codigo_producto || p.codigo} · ${p.nombre}`, ...datos], orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Kardex', archivo: `kardex_${p.codigo_producto || p.codigo}_${f.hasta}`,
        columnas: cols.map(([titulo, tipo, ancho]) => ({ titulo, tipo, ancho })), filas: [...movs.map((m, i) => ({ valores: cols.map((c) => c[3](m, i)) })), ...(saldo ? [{ valores: [saldo], tipo: 'nota', combinar: true }] : [])] }).catch((err) => window.FIN.aviso(err.message || 'No se pudo generar el Excel'));
      const nm = (c) => c[1] !== 'texto', ver = (c, v) => (c[1] === 'numero' ? cant(v) : c[1] === 'monto' ? K.costo(v) : esc(String(v ?? '')));
      imprimir(`Kardex ${p.nombre}`, `<style>table.kc td,table.kc th{font-size:7.5px;padding:2px 3px;vertical-align:top}table.kc td.n{white-space:nowrap}table.kc tr{break-inside:avoid}</style><h1>Kardex con costos</h1><h2>${esc(e ? `${e.codigo} · ${e.nombre_comercial}` : '')} · ${esc(bod)} · ${esc(per)}</h2>
        <h2>${esc(p.codigo_producto || String(p.codigo))} · ${esc(p.nombre)}</h2><h2>${esc(datos.join(' · '))}</h2>
        <table class="kc"><thead><tr>${cols.map((c) => `<th class="${nm(c) ? 'n' : ''}">${esc(c[0])}</th>`).join('')}</tr></thead><tbody>${movs.map((m, i) => `<tr>${cols.map((c) => `<td class="${nm(c) ? 'n' : ''}">${ver(c, c[3](m, i))}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}">Sin movimientos.</td></tr>`}${saldo ? `<tr><td colspan="${cols.length}"><b>${esc(saldo)}</b></td></tr>` : ''}</tbody></table>`, { orgId: ctx.sel.org, locId: ctx.sel.loc, horizontal: true });
    }

    // ---------- Eventos ----------
    function elegir(id) {
      sel = id;
      if (conCostos) pintarProductosC(true);
      ctx.pDet.querySelectorAll('tr[data-prod]').forEach((tr) => tr.classList.toggle('actual', Number(tr.dataset.prod) === id));
      ctx.pDet.querySelector(`tr[data-prod="${id}"]`)?.scrollIntoView({ block: 'nearest' });
      consultar();
    }
    function refrescarProductos() { if (conCostos) return pintarProductosC(); const tb = ctx.pDet.querySelector('[data-productos]'); if (tb) tb.innerHTML = filasProductos(); }
    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') return cargarLocalidad();
      if (e.target.matches('[data-bodega]')) { if (conCostos || noPerecedero()) f.todas = !e.target.value; f.bodega = e.target.value || f.bodega; refrescarProductos(); return consultar(); }
      if (e.target.name === 'kx-todas') { f.todas = e.target.value === '1'; ctx.pDet.querySelector('[data-bodega]').disabled = f.todas; refrescarProductos(); return consultar(); }
      if (e.target.matches('[data-inactivos]')) { f.inactivos = e.target.checked; return refrescarProductos(); }
      if (e.target.matches('[data-formato]')) { f.formato = e.target.value; return; }
      if (e.target.dataset.f) {
        f[e.target.dataset.f] = e.target.value;
        if (f.desde && f.hasta && f.hasta < f.desde) { if (e.target.dataset.f === 'desde') f.hasta = f.desde; else f.desde = f.hasta; }
        ctx.pDet.querySelector('[data-f=desde]').value = f.desde; ctx.pDet.querySelector('[data-f=hasta]').value = f.hasta;
        return consultar();
      }
    });
    cont.addEventListener('input', (e) => { if (e.target.matches('[data-buscar]')) { f.buscar = e.target.value; pagP = 0; refrescarProductos(); } });
    cont.addEventListener('click', (e) => {
      const pg = e.target.closest('[data-kc-ir]');
      if (pg) { if (pg.dataset.kcIr === 'P') { pagP = Number(pg.dataset.a); return pintarProductosC(); } pagM = Number(pg.dataset.a); return paginarC(); }
      const fila = e.target.closest('tr[data-prod]');
      if (fila) return elegir(Number(fila.dataset.prod));
      const mv = e.target.closest('[data-mover]');
      if (mv) { const v = visibles(); const i = v.findIndex((p) => p.id === sel); const nx = v[Math.max(0, Math.min(v.length - 1, i + Number(mv.dataset.mover)))]; if (nx && nx.id !== sel) elegir(nx.id); return; }
      if (e.target.closest('[data-accion=imprimir]')) return imprimirKardex();
    });
    cont.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && e.target.matches('[data-buscar]')) { e.preventDefault(); const v = visibles(); if (v[0]) elegir(v[0].id); return; }
      const fila = e.target.closest?.('tr[data-prod]');
      if (fila && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); const v = visibles(); const i = v.findIndex((p) => p.id === Number(fila.dataset.prod)); const nx = v[i + (e.key === 'ArrowDown' ? 1 : -1)]; if (nx) { elegir(nx.id); ctx.pDet.querySelector(`tr[data-prod="${nx.id}"]`)?.focus(); } }
      else if (fila && e.key === 'Enter') elegir(Number(fila.dataset.prod));
    });
    iniciar();
  }
  window.PANTALLAS['kardex-productos'] = (cont, m, abrir) => kardex(cont, { abrir });
  window.PANTALLAS['kardex-sin-costos'] = (cont) => kardex(cont, { titulo: 'Movimiento de productos (Kardex)', grupo: 'Inventarios · Mantenimientos', costos: false });
  window.PANTALLAS['kardex-con-costos'] = (cont, m, abrir) => kardex(cont, { abrir, titulo: 'Movimiento de productos (Kardex con costos)', grupo: 'Inventarios · Mantenimientos', costos: true });
  // ===================== Análisis de Costos =====================
  // Por producto: sus compras (artículos de compras vigentes) con el costo unitario de cada una, los
  // descuentos de línea, las bonificaciones de la compra prorrateadas y las notas de crédito
  // operadas; el promedio ponderado de compras, el costo neto, el último, el mínimo, el máximo y la
  // diferencia contra el precio de costo del catálogo.
  window.PANTALLAS['analisis-costos'] = function (cont, m) {
    const inv = m?.id === 'inventarios';
    const ctx = montar(cont, { titulo: inv ? 'Análisis de costos local' : 'Análisis de Costos', icono: 'ti-chart-line', clase: 'bk-movimientos bm-solo kx-kardex ac-costos', grupo: inv ? 'Inventarios · Mantenimientos' : 'Compras · Mantenimientos' });
    const pv = window.PROV.usar(ctx, cont, async () => { if (!ctx.sel.loc) return; await consultarResumen(); if (pv.activo && !resumen.has(sel)) sel = visibles()[0]?.id || null; pintar(); return consultar(); });
    const { sb } = ctx;
    const [y] = fmt.hoy().split('-');
    const f = { desde: `${y}-01-01`, hasta: fmt.hoy(), buscar: '', inactivos: false };
    let productos = [], resumen = new Map(), sel = null, compras = [], notas = 0;
    const prod = (id) => productos.find((p) => p.id === id);
    const aBase = (c) => (ctx.moneda(c.moneda_id)?.iso === 'GTQ' ? 1 : Number(c.tipo_cambio) || 1);
    const visibles = () => {
      const q = f.buscar.trim().toLowerCase();
      return productos.filter((p) => (f.inactivos || p.estado === 'ACTIVO') && (!pv.activo || resumen.has(p.id)) && (!q || [p.codigo, p.codigo_producto, p.nombre, p.principio_activo].some((v) => String(v || '').toLowerCase().includes(q))));
    };

    function pintarFiltros() {
      ctx.filtros(`
        <label class="campo"><span>Compras desde</span><input type="date" name="desde" value="${f.desde}" max="${f.hasta}"></label>
        <label class="campo"><span>Compras hasta</span><input type="date" name="hasta" value="${f.hasta}" min="${f.desde}"></label>`,
        '<button type="button" class="boton primario-sm" data-accion="imprimir"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir</button>');
    }
    async function iniciar() {
      if (!(await ctx.cargarBase())) return;
      pintarFiltros();
      await cargarLocalidad();
    }
    async function cargarLocalidad() {
      const loc = ctx.sel.loc;
      if (!loc) { ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-chart-line'); return; }
      const { data } = await sb.from('productos').select('*, clasificaciones_producto(nombre), tipos_producto(nombre), tipos_medida(nombre), presentaciones_producto(nombre)').eq('localidad_id', loc).order('codigo');
      productos = data || [];
      await consultarResumen();
      sel = (productos.find((p) => resumen.has(p.id)) || visibles()[0])?.id || null;
      pintar();
      await consultar();
    }
    // Compras por producto en el periodo (para marcar qué productos tienen compras y su promedio).
    async function consultarResumen() {
      const { data } = await pv.q(sb.from('compra_articulos').select('producto_id, cantidad, costo_total, compras!inner(estado, fecha_documento, localidad_id, moneda_id, tipo_cambio)'), 'compras.proveedor_id')
        .eq('compras.localidad_id', ctx.sel.loc).eq('compras.estado', 'ACTIVA').gte('compras.fecha_documento', f.desde).lte('compras.fecha_documento', f.hasta).limit(20000);
      resumen = new Map();
      (data || []).forEach((a) => { const r = resumen.get(a.producto_id) || { cant: 0, total: 0, n: 0 }; r.cant += Number(a.cantidad); r.total += Number(a.costo_total) * aBase(a.compras); r.n++; resumen.set(a.producto_id, r); });
    }
    async function consultar() {
      compras = []; notas = 0;
      if (!sel) return pintarCompras();
      const [a, n] = await Promise.all([
        pv.q(sb.from('compra_articulos').select('id, cantidad, costo_unitario, descuento, costo_extra, costo_total, compras!inner(id, numero, serie, documento, fecha_documento, proveedor_id, proveedor_codigo, proveedor_nombre, moneda_id, tipo_cambio, valor_total, bonificaciones, estado, localidad_id)'), 'compras.proveedor_id')
          .eq('producto_id', sel).eq('compras.localidad_id', ctx.sel.loc).eq('compras.estado', 'ACTIVA').gte('compras.fecha_documento', f.desde).lte('compras.fecha_documento', f.hasta),
        pv.q(sb.from('nota_compra_lineas').select('total, notas_compra!inner(tipo, estado, fecha, moneda_id, tipo_cambio, localidad_id, proveedor_id)'), 'notas_compra.proveedor_id').eq('producto_id', sel)
          .eq('notas_compra.localidad_id', ctx.sel.loc).eq('notas_compra.estado', 'OPERADA').eq('notas_compra.tipo', 'NOTA DE CRÉDITO').gte('notas_compra.fecha', f.desde).lte('notas_compra.fecha', f.hasta)
      ]);
      compras = (a.data || []).map((x) => {
        const c = x.compras, k = aBase(c);
        const total = Number(x.costo_total) * k;
        // Bonificación de la compra prorrateada por el peso del artículo en el total.
        const bruto = Number(c.valor_total) + Number(c.bonificaciones);
        const bonif = bruto > 0 ? Number(c.bonificaciones) * k * (Number(x.costo_total) / bruto) : 0;
        return { ...x, c, k, cant: Number(x.cantidad), total, unit: total / Number(x.cantidad), desc: Number(x.descuento) * k, bonif };
      }).sort((p, q) => q.c.fecha_documento.localeCompare(p.c.fecha_documento) || q.c.numero - p.c.numero);
      notas = (n.data || []).reduce((t, l) => t + Number(l.total) * (ctx.moneda(l.notas_compra.moneda_id)?.iso === 'GTQ' ? 1 : Number(l.notas_compra.tipo_cambio) || 1), 0);
      pintarCompras();
    }

    function pintar() {
      ctx.pDet.innerHTML = `
        <div class="bm-form kx-form cl-clasico">
          <div class="cl-banda kx-banda"><span>Análisis de costos</span><small>${esc(ctx.localidad(ctx.sel.loc)?.nombre_comercial || '')} · compras del ${esc(fmt.fechaDia(f.desde))} al ${esc(fmt.fechaDia(f.hasta))}</small></div>
          <section class="kx-cat">
            <div class="kx-cat-cab">
              <label class="tk-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar placeholder="Código, nombre o principio activo…" value="${esc(f.buscar)}" aria-label="Buscar producto"></label>
              <label class="pc-check kx-inact"><input type="checkbox" data-inactivos ${f.inactivos ? 'checked' : ''}> Incluir inactivos</label>
            </div>
            <div class="pc-lineas kx-productos"><table>
              <thead><tr><th class="num">Código</th><th>Nombre</th><th>Presentación</th><th>Clasificación</th><th>Unidad de med. compra</th><th>Principio activo / tipo</th><th class="num">Compras</th><th class="num">Costo promedio</th></tr></thead>
              <tbody data-productos>${filasProductos()}</tbody>
            </table></div>
          </section>
          <section class="ac-cuerpo" data-compras></section>
        </div>`;
    }
    function filasProductos() {
      return visibles().map((p) => { const r = resumen.get(p.id); return `<tr data-prod="${p.id}" class="${p.id === sel ? 'actual' : ''}" tabindex="0">
          <td class="num fuerte">${p.codigo}</td><td class="cx-nombre" title="${esc(p.nombre)}">${esc(p.nombre)}</td><td class="tk-tenue">${esc(p.presentaciones_producto?.nombre || '')}</td>
          <td class="tk-tenue">${esc(p.clasificaciones_producto?.nombre || '')}</td><td class="tk-tenue">${esc(p.tipos_medida?.nombre || '')}</td><td>${esc(p.principio_activo || p.tipos_producto?.nombre || '')}</td>
          <td class="num">${r ? r.n : ''}</td><td class="num ${r ? 'fuerte' : 'tk-tenue'}">${r ? fmt.monto(r.total / r.cant) : '—'}</td></tr>`; }).join('')
        || '<tr><td colspan="8" class="tk-vacio">Ningún producto coincide.</td></tr>';
    }
    function calculo() {
      const cant = compras.reduce((t, x) => t + x.cant, 0);
      const total = compras.reduce((t, x) => t + x.total, 0);
      const desc = compras.reduce((t, x) => t + x.desc, 0);
      const bonif = compras.reduce((t, x) => t + x.bonif, 0);
      const unit = compras.map((x) => x.unit);
      return { cant, total, desc, bonif, prom: cant ? total / cant : 0, neto: cant ? (total - bonif - notas) / cant : 0,
        ultimo: compras[0]?.unit || 0, min: unit.length ? Math.min(...unit) : 0, max: unit.length ? Math.max(...unit) : 0 };
    }
    // ---------- Detalle: las compras que forman el promedio, sus descuentos y bonificaciones, y las notas ----------
    const detCompras = (titulo, nota = '') => () => { const c = window.DETALLE.col, k = calculo(), p = prod(sel);
      return { titulo, nota, sub: `${p ? `${p.codigo_producto || p.codigo} · ${p.nombre} · ` : ''}Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`,
        columnas: [c('Compra'), c('Fecha'), c('Proveedor'), c('Cantidad', 'numero'), c('Descuento', 'monto'), c('Bonificación', 'monto'), c('Valor Q', 'monto'), c('Costo unitario', 'monto')],
        filas: compras.map((x) => ({ valores: [String(x.c.numero), fmt.fechaDia(x.c.fecha_documento), x.c.proveedor_nombre || '', x.cant, r2(x.desc), r2(x.bonif), r2(x.total), r2(x.unit)], det: window.DETALLE.doc.compra(x.c.id) })),
        total: [`Total (${compras.length})`, '', '', k.cant, r2(k.desc), r2(k.bonif), r2(k.total), r2(k.prom)] }; };
    const detNotas = async () => { const c = window.DETALLE.col;
      const { data, error } = await window.UI.todo(pv.q(sb.from('nota_compra_lineas').select('id, cantidad, total, notas_compra!inner(id, numero, serie, documento, tipo, estado, fecha, proveedor_id, proveedor_nombre, moneda_id, tipo_cambio, localidad_id)'), 'notas_compra.proveedor_id').eq('producto_id', sel)
        .eq('notas_compra.localidad_id', ctx.sel.loc).eq('notas_compra.estado', 'OPERADA').eq('notas_compra.tipo', 'NOTA DE CRÉDITO').gte('notas_compra.fecha', f.desde).lte('notas_compra.fecha', f.hasta).order('id'));
      if (error) throw error;
      const v = (l) => Number(l.total) * aBase(l.notas_compra);
      return { titulo: 'Notas crédito', columnas: [c('Nota'), c('Fecha'), c('Documento'), c('Proveedor'), c('Cantidad', 'numero'), c('Valor Q', 'monto')], filas: (data || []).map((l) => { const n = l.notas_compra;
        return { valores: [String(n.numero), fmt.fechaDia(n.fecha), [n.serie, n.documento].filter(Boolean).join('-'), n.proveedor_nombre || '', Number(l.cantidad), r2(v(l))], det: window.INVENTARIO_REPORTES?.detNotaCompra(n.id) }; }),
        total: [`Total (${(data || []).length})`, '', '', '', (data || []).reduce((t, l) => t + Number(l.cantidad), 0), r2((data || []).reduce((t, l) => t + v(l), 0))] }; };
    function pintarCompras() {
      const caja = ctx.pDet.querySelector('[data-compras]');
      if (!caja) return;
      const p = prod(sel);
      const k = calculo();
      const cat = Number(p?.precio_costo || 0);
      const dif = cat && k.prom ? (k.prom - cat) / cat * 100 : null;
      // Barra entre el mínimo y el máximo: se ven las diferencias de precio entre compras.
      const barra = (v) => (k.max === k.min ? 100 : Math.round(25 + 75 * (v - k.min) / (k.max - k.min)));
      const A = window.DETALLE.attr, dC = (t, nota) => A(compras.length ? detCompras(t, nota) : null);
      caja.innerHTML = `
        <div class="ac-compras">
          <div class="kx-resumen">${p ? `<b>${esc(p.codigo_producto || String(p.codigo))} · ${esc(p.nombre)}</b><span>${compras.length} compra(s)</span><span${dC('Compras del producto')}>Cantidad <b>${cant(k.cant)}</b></span><span${dC('Compras del producto')}>Comprado <b>Q ${fmt.monto(k.total)}</b></span>` : '<span class="tk-tenue">Elige un producto.</span>'}</div>
          <div class="pc-lineas kx-tabla"><table>
            <thead><tr><th class="num">Compra</th><th>Documento</th><th>Fecha docto.</th><th class="num">Prov.</th><th>Proveedor</th><th class="num">Cantidad</th><th class="num">Descuento</th><th class="num">Costo unitario</th><th class="ac-graf">Comparativo</th></tr></thead>
            <tbody>${compras.map((x) => `<tr${A(window.DETALLE.doc.compra(x.c.id))}><td class="num fuerte">${x.c.numero}</td><td>${esc([x.c.serie, x.c.documento].filter(Boolean).join('-'))}</td><td>${esc(fmt.fechaDia(x.c.fecha_documento))}</td><td class="num">${esc(x.c.proveedor_codigo || '')}</td>
              <td class="cx-nombre" title="${esc(x.c.proveedor_nombre || '')}">${esc(x.c.proveedor_nombre || '')}</td><td class="num">${cant(x.cant)}</td><td class="num tk-tenue">${x.desc ? fmt.monto(x.desc) : ''}</td>
              <td class="num fuerte ${x.unit === k.min && compras.length > 1 ? 'kx-ent' : x.unit === k.max && compras.length > 1 ? 'kx-sal' : ''}">${fmt.monto(x.unit)}</td>
              <td class="ac-graf"><span class="ac-barra" style="width:${barra(x.unit)}%"></span></td></tr>`).join('')
              || `<tr><td colspan="9" class="tk-vacio"><i class="ti ti-shopping-cart" aria-hidden="true"></i>${p ? 'El producto no tiene compras en el periodo.' : ''}</td></tr>`}</tbody>
            <tfoot><tr${dC('Promedio compras')}><td colspan="5" class="num">Promedio compras</td><td class="num">${cant(k.cant)}</td><td class="num">${fmt.monto(k.desc)}</td><td class="num">${fmt.monto(k.prom)}</td><td></td></tr></tfoot>
          </table></div>
        </div>
        <aside class="ac-lado">
          <div class="ac-dato"${k.desc ? dC('Descuentos') : ''}><span>Descuentos</span><b>${fmt.monto(k.desc)}</b></div>
          <div class="ac-dato"${k.bonif ? dC('Bonificaciones') : ''}><span>Bonificaciones</span><b>${fmt.monto(k.bonif)}</b><small>de la compra, en proporción</small></div>
          <div class="ac-dato"${A(notas ? detNotas : null)}><span>Notas crédito</span><b>${fmt.monto(notas)}</b><small>operadas en el periodo</small></div>
          <div class="ac-dato ac-prom"${dC('Promedio compras')}><span>Promedio compras</span><b>Q ${fmt.monto(k.prom)}</b></div>
          <div class="ac-dato"${dC('Costo neto promedio', `(Comprado ${fmt.monto(k.total)} − bonificaciones ${fmt.monto(k.bonif)} − notas de crédito ${fmt.monto(notas)}) ÷ ${cant(k.cant)} = ${fmt.monto(k.neto)}`)}><span>Costo neto promedio</span><b>Q ${fmt.monto(k.neto)}</b><small>menos bonificaciones y notas</small></div>
          <div class="ac-mini"><div><span>Último</span><b>${fmt.monto(k.ultimo)}</b></div><div><span>Mínimo</span><b class="kx-ent">${fmt.monto(k.min)}</b></div><div><span>Máximo</span><b class="kx-sal">${fmt.monto(k.max)}</b></div></div>
          <div class="ac-dato"><span>Precio costo catálogo</span><b>${cat ? `Q ${fmt.monto(cat)}` : '—'}</b>${dif !== null ? `<small class="${Math.abs(dif) > 5 ? 'pc-rojo' : ''}">Promedio ${dif >= 0 ? '+' : ''}${dif.toFixed(1)} % vs. catálogo</small>` : ''}</div>
        </aside>`;
    }

    function imprimirCostos() {
      const p = prod(sel);
      if (!p) return window.FIN.aviso('Elige un producto');
      const k = calculo(), e = ctx.localidad(ctx.sel.loc);
      imprimir(`Análisis de costos ${p.nombre}`, `<h1>Análisis de costos · ${esc(p.codigo_producto || String(p.codigo))} · ${esc(p.nombre)}</h1><h2>${esc(e ? `${e.codigo} · ${e.nombre_comercial}` : '')} · compras del ${esc(fmt.fechaDia(f.desde))} al ${esc(fmt.fechaDia(f.hasta))}${pv.activo ? ` · ${esc(pv.par()[0])}` : ''}</h2>
        <div class="cab"><div><b>Clasificación</b>${esc(p.clasificaciones_producto?.nombre || '')}</div><div><b>Unidad de medida</b>${esc(p.tipos_medida?.nombre || '')}</div><div><b>Principio activo / tipo</b>${esc(p.principio_activo || p.tipos_producto?.nombre || '')}</div><div><b>Precio costo catálogo</b>Q ${fmt.monto(p.precio_costo)}</div>
          <div><b>Descuentos</b>Q ${fmt.monto(k.desc)}</div><div><b>Bonificaciones</b>Q ${fmt.monto(k.bonif)}</div><div><b>Notas crédito</b>Q ${fmt.monto(notas)}</div><div><b>Costo neto promedio</b>Q ${fmt.monto(k.neto)}</div></div>
        <table><thead><tr><th>Compra</th><th>Documento</th><th>Fecha</th><th>Prov.</th><th>Proveedor</th><th class="n">Cantidad</th><th class="n">Descuento</th><th class="n">Costo unitario</th></tr></thead>
        <tbody>${compras.map((x) => `<tr><td>${x.c.numero}</td><td>${esc([x.c.serie, x.c.documento].filter(Boolean).join('-'))}</td><td>${esc(fmt.fechaDia(x.c.fecha_documento))}</td><td>${esc(x.c.proveedor_codigo || '')}</td><td>${esc(x.c.proveedor_nombre || '')}</td><td class="n">${cant(x.cant)}</td><td class="n">${fmt.monto(x.desc)}</td><td class="n">${fmt.monto(x.unit)}</td></tr>`).join('') || '<tr><td colspan="8">Sin compras en el periodo.</td></tr>'}</tbody>
        <tfoot><tr><td colspan="5">Promedio compras</td><td class="n">${cant(k.cant)}</td><td class="n">${fmt.monto(k.desc)}</td><td class="n">${fmt.monto(k.prom)}</td></tr></tfoot></table>`);
    }

    function elegir(id) {
      sel = id;
      ctx.pDet.querySelectorAll('tr[data-prod]').forEach((tr) => tr.classList.toggle('actual', Number(tr.dataset.prod) === id));
      consultar();
    }
    function refrescar() { const tb = ctx.pDet.querySelector('[data-productos]'); if (tb) tb.innerHTML = filasProductos(); }
    cont.addEventListener('change', async (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') return cargarLocalidad();
      if (cambio === 'otro') { f[e.target.name] = e.target.value; if (f.hasta < f.desde) { if (e.target.name === 'desde') f.hasta = f.desde; else f.desde = f.hasta; } pintarFiltros(); await consultarResumen(); pintar(); return consultar(); }
      if (e.target.matches('[data-inactivos]')) { f.inactivos = e.target.checked; refrescar(); }
    });
    cont.addEventListener('input', (e) => { if (e.target.matches('[data-buscar]')) { f.buscar = e.target.value; refrescar(); } });
    cont.addEventListener('click', (e) => {
      const fila = e.target.closest('tr[data-prod]');
      if (fila) return elegir(Number(fila.dataset.prod));
      if (e.target.closest('[data-accion=imprimir]')) return imprimirCostos();
    });
    cont.addEventListener('keydown', (e) => {
      const fila = e.target.closest?.('tr[data-prod]');
      if (fila && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); const v = visibles(); const i = v.findIndex((p) => p.id === Number(fila.dataset.prod)); const nx = v[i + (e.key === 'ArrowDown' ? 1 : -1)]; if (nx) { elegir(nx.id); ctx.pDet.querySelector(`tr[data-prod="${nx.id}"]`)?.focus(); } }
      else if (fila && e.key === 'Enter') elegir(Number(fila.dataset.prod));
    });
    iniciar();
  };
})();
