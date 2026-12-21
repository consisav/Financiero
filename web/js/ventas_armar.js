// Ventas · Catálogos · Productos · Armar producto (script 524).
// Dos columnas a la altura de la ventana: a la izquierda los productos del inventario con su existencia en la bodega
// (se buscan como en el kardex y se marcan con un clic); a la derecha el producto armado: nuevo o uno que ya existe,
// sus componentes con la cantidad por unidad y su costo, los precios por tipo de precio y su código de barras.
// Si los productos marcados (con sus cantidades) ya forman un producto armado antes, se avisa y se ofrece usarlo:
// así solo se confirma el ingreso del armado y el despacho de sus componentes, sin crear un producto repetido.
// Al armar, en una sola operación (inv_armar_producto): 1) se crea el producto (con su EAN-13 interno) o se actualiza
// su costo, 2) salen los componentes (SALIDA - DESPACHO UNIFICACIÓN PRODUCTO), 3) entra el armado (INGRESO - ARMADO DE PRODUCTO)
// y 4) se guardan sus precios. Después se imprimen las etiquetas con el código de barras del producto.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};
  const num = (v) => Number(v) || 0;
  const r2 = (v) => Math.round(num(v) * 100) / 100;
  const r4 = (v) => Math.round(num(v) * 10000) / 10000;
  const m2 = (v) => num(v).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const cant = (v) => num(v).toLocaleString('es-GT', { maximumFractionDigits: 4 });
  const AVISO_SCRIPT = 'Falta ejecutar en Supabase el script 524 (armar producto).';
  const faltaScript = (e) => /inv_armar|inv_armados|inv_anular|schema cache|could not find|does not exist/i.test(e?.message || '');
  const barras = (c, alto) => (window.PRODUCTO_BARRAS && String(c || '').trim() ? window.PRODUCTO_BARRAS.svg(c, alto) : '');
  const firma = (pares) => pares.filter(([, q]) => num(q) > 0).map(([id, q]) => `${id}:${r4(q)}`).sort().join('|');
  const ids = (pares) => pares.map(([id]) => id).sort((a, b) => a - b).join('|');

  window.PANTALLAS['armar-producto'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Armar producto', icono: 'ti-puzzle', clase: 'bk-movimientos bm-solo arm-pantalla', grupo: 'Catálogos · Productos' });
    const { sb } = ctx;
    const f = { bodega: '', buscar: '', conExistencia: true, verSel: false };
    let productos = [], bodegas = [], existencias = new Map(), tipos = [], precios = new Map(), cat = { clas: [], tipos: [], medidas: [], pres: [] };
    let sel = new Map(); // producto_id → cantidad por unidad
    let modo = 'NUEVO', destino = null, armados = [], recetas = new Map(), ocupado = false, listo = null, verHist = false, verMas = false;
    const d = { nombre: '', codigo_producto: '', clasificacion_id: '', tipo_producto_id: '', tipo_medida_id: '', presentacion_id: '', cantidad: 1, fecha: fmt.hoy(), observaciones: '' };
    let precioManual = {};
    let costos = new Map(), actCostos = true, foto = null, fotoUrl = '';
    // Costo real de los productos sin costo en el catálogo: el de la última toma física o, si no, la última entrada al kardex con costo.
    let costoReal = new Map(), param = null, ratio = {};
    const costoBase = (id) => { const p = prod(id), c = num(p?.precio_costo); return c > 0 ? c : num(costoReal.get(id)?.c); };
    async function cargarCostos() {
      const ids = [...sel.keys()].filter((id) => num(prod(id)?.precio_costo) <= 0 && !costoReal.has(id)); if (!ids.length) return;
      ids.forEach((id) => costoReal.set(id, { c: 0, fuente: '' }));
      const [tf, mv] = await Promise.all([
        sb.from('toma_fisica_lineas').select('producto_id, costo_unitario, id').in('producto_id', ids).gt('costo_unitario', 0).order('id', { ascending: false }).limit(500),
        sb.from('inventario_movimientos').select('producto_id, costo_unitario, fecha, id').eq('localidad_id', ctx.sel.loc).in('producto_id', ids).gt('cantidad', 0).gt('costo_unitario', 0).order('fecha', { ascending: false }).order('id', { ascending: false }).limit(500)]);
      ids.forEach((id) => { const t = (tf.data || []).find((x) => x.producto_id === id), m = (mv.data || []).find((x) => x.producto_id === id);
        costoReal.set(id, t ? { c: num(t.costo_unitario), fuente: 'toma física' } : m ? { c: num(m.costo_unitario), fuente: `kardex ${fmt.fechaDia(String(m.fecha).slice(0, 10))}` } : { c: 0, fuente: '' }); });
      repintarDetalle();
    }
    const urls = new Map(); // ruta de imagen → URL firmada
    const BUCKET = 'productos';
    const prod = (id) => productos.find((p) => p.id === id);
    const exis = (id) => existencias.get(`${id}|${f.bodega}`) || 0;
    const etq = (p) => `${p.codigo} · ${p.codigo_producto ? `${p.codigo_producto} · ` : ''}${p.nombre}`;
    const bodega = () => bodegas.find((b) => String(b.id) === f.bodega);
    // Producto nuevo: nombre, código de producto y código de barras automáticos (el usuario no los define).
    // Son la vista previa; al grabar los asigna la base de datos con la misma regla (script 534).
    const qtxt = (v) => String(r4(v));
    function nombreAuto(cs) {
      if (!cs.length) return '';
      const xs = [...cs].sort((a, b) => (r4(b.c * b.cu) - r4(a.c * a.cu)) || String(a.p.nombre).trim().toUpperCase().localeCompare(String(b.p.nombre).trim().toUpperCase()) || a.id - b.id);
      const largo = ('KIT ' + xs.map((x) => `${r4(x.cu) !== 1 ? `${qtxt(x.cu)} ` : ''}${String(x.p.nombre).trim().toUpperCase()}`).join(' + '));
      // Más de 190 caracteres: se corta en la última palabra completa (igual que el script 535).
      const base = largo.length > 190 ? largo.slice(0, 191).replace(/\s+\S*$/, '').replace(/[\s+]+$/, '') : largo;
      const usados = new Set(productos.map((p) => String(p.nombre || '').trim().toUpperCase()));
      let nom = base, k = 1; while (usados.has(nom)) { k += 1; nom = `${base} (${k})`; }
      return nom;
    }
    const sigArticulo = () => productos.reduce((m, p) => Math.max(m, num(p.codigo)), 0) + 1;
    function barrasAuto(codigo) {
      // Prefijo interno de la empresa (2 + organización + localidad) tomado de los códigos ya generados.
      const p = productos.find((x) => /^2\d{12}$/.test(String(x.codigo_barras || '')) && String(x.codigo_barras).slice(5, 12) === String(x.codigo).padStart(7, '0'));
      if (!p) return '';
      const b = String(p.codigo_barras).slice(0, 5) + String(codigo).slice(-7).padStart(7, '0');
      const s = [...b].reduce((t, c, i) => t + Number(c) * (i % 2 ? 3 : 1), 0);
      return b + ((10 - (s % 10)) % 10);
    }

    async function iniciar() { if (!(await ctx.cargarBase())) return; ctx.filtros(''); await cargar(); }
    async function cargar() {
      const loc = ctx.sel.loc;
      if (!loc) { ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-puzzle'); return; }
      const q = (t, cols = '*') => sb.from(t).select(cols).eq('localidad_id', loc).order('codigo');
      const [p, b, ex, tp, pp, c1, c2, c3, c4] = await Promise.all([
        window.UI.todo(sb.from('productos').select('id, codigo, codigo_producto, codigo_barras, nombre, precio_costo, estado, imagen_ruta, clasificacion_id, tipo_producto_id, tipo_medida_id, presentacion_id').eq('localidad_id', loc).order('codigo').order('id')),
        q('bodegas', 'id, codigo, nombre, estado, tipo, bodega_mayor_id'),
        window.UI.todo(sb.from('existencias').select('producto_id, bodega_id, existencia').eq('localidad_id', loc).order('producto_id')),
        q('tipos_precio', 'id, codigo, nombre, activo, pct_utilidad, pct_descuento'),
        window.UI.todo(sb.from('producto_precios').select('producto_id, tipo_precio_id, precio, estado').eq('localidad_id', loc).order('id')),
        q('clasificaciones_producto', 'id, codigo, nombre'), q('tipos_producto', 'id, codigo, nombre'), q('tipos_medida', 'id, codigo, nombre'), q('presentaciones_producto', 'id, codigo, nombre')]);
      productos = (p.data || []).filter((x) => x.estado !== 'INACTIVO');
      bodegas = (b.data || []).filter((x) => x.estado === 'ACTIVO');
      existencias = new Map(); (ex.data || []).forEach((x) => { const k = `${x.producto_id}|${x.bodega_id}`; existencias.set(k, (existencias.get(k) || 0) + num(x.existencia)); });
      tipos = (tp.data || []).filter((t) => t.activo !== false);
      precios = new Map(); (pp.data || []).forEach((x) => { if (x.estado !== 'INACTIVO' && num(x.precio) > 0) precios.set(`${x.producto_id}|${x.tipo_precio_id}`, num(x.precio)); });
      cat = { clas: c1.data || [], tipos: c2.data || [], medidas: c3.data || [], pres: c4.data || [] };
      // Definiciones de precio ya existentes: rentabilidad de los parámetros generales y la proporción de cada tipo con el tipo base.
      const pm = await sb.from('com_parametros').select('imp_gastos_operativos_pct, imp_rentabilidad_pct').eq('localidad_id', loc).maybeSingle();
      param = pm.error ? null : pm.data || null;
      ratio = {}; const b0 = tipos[0];
      if (b0) { const por = new Map(); precios.forEach((v, k) => { const [pid, tid] = k.split('|'); if (!por.has(pid)) por.set(pid, {}); por.get(pid)[tid] = v; });
        tipos.slice(1).forEach((t) => { const rs = [...por.values()].filter((m) => m[b0.id] && m[t.id]).map((m) => m[t.id] / m[b0.id]).sort((a, b) => a - b), n = rs.length;
          ratio[t.id] = n ? (n % 2 ? rs[(n - 1) / 2] : (rs[n / 2 - 1] + rs[n / 2]) / 2) : 1; }); }
      costoReal = new Map();
      if (!bodegas.some((x) => String(x.id) === f.bodega)) f.bodega = String((bodegas.find((x) => /PRINCIPAL/i.test(x.nombre)) || bodegas.find((x) => x.tipo !== 'SUB-BODEGA' && !x.bodega_mayor_id) || bodegas[0])?.id || '');
      sel = new Map([...sel].filter(([id]) => prod(id)));
      if (destino) destino = prod(destino.id) || null;
      await cargarArmados();
      pintar();
    }
    // Armados de la empresa: el historial y la «receta» (componentes por unidad) de cada producto armado.
    async function cargarArmados() {
      const r = await window.UI.todo(sb.from('inv_armados').select('id, numero, fecha, bodega_id, producto_id, producto_nuevo, cantidad, costo_total, costo_unitario, estado, usuario, creado_en, observaciones, motivo_anulacion, inv_armado_lineas(producto_id, cantidad_unidad, cantidad_total, costo_unitario, costo_total)').eq('localidad_id', ctx.sel.loc).order('numero', { ascending: false }));
      armados = r.error ? null : r.data || [];
      recetas = new Map();
      (armados || []).forEach((a) => { if (recetas.has(a.producto_id) || !prod(a.producto_id)) return; const pares = (a.inv_armado_lineas || []).map((l) => [l.producto_id, num(l.cantidad_unidad)]);
        recetas.set(a.producto_id, { a, pares, firma: firma(pares), ids: ids(pares) }); });
    }

    // ---------- Cálculos ----------
    function componentes() {
      const n = Math.max(0, num(d.cantidad));
      return [...sel].map(([id, cu]) => { const p = prod(id), c = costos.has(id) ? num(costos.get(id)) : costoBase(id), tot = r4(num(cu) * n);
        const real = num(p?.precio_costo) <= 0 && costoBase(id) > 0 ? costoReal.get(id) : null;
        return { p, id, cu: num(cu), tot, c, real, cambio: r4(c) !== r4(p?.precio_costo) && (costos.has(id) || !!real), costo: r2(tot * c), ex: exis(id), falta: tot > exis(id) + 1e-9 }; }).filter((x) => x.p);
    }
    // Precio de un componente en un tipo: el registrado en Ventas › Precios o, si no tiene, el de las definiciones existentes:
    // % de utilidad del tipo sobre el costo; el tipo base, con los % de administración y rentabilidad de los parámetros generales;
    // los demás tipos, el precio base × la proporción que guardan con él en los precios ya registrados (− descuento del tipo).
    function precioComp(t, x) {
      const ya = precios.get(`${x.id}|${t.id}`); if (ya) return { v: ya, def: false };
      const u = num(t.pct_utilidad), dsc = num(t.pct_descuento);
      if (u) return { v: x.c * (1 + u / 100) * (1 - dsc / 100), def: true };
      const b0 = tipos[0];
      if (t.id === b0?.id) { const e = num(param?.imp_gastos_operativos_pct), g = num(param?.imp_rentabilidad_pct); return { v: e || g ? x.c * (1 + e / 100) * (1 + g / 100) * (1 - dsc / 100) : 0, def: true }; }
      const base = b0 ? precioComp(b0, x).v : 0;
      return { v: base * num(ratio[t.id] ?? 1) * (1 - dsc / 100), def: true };
    }
    function sugerido(t, cs) {
      // Precio de cada unidad armada en el tipo: suma de (cantidad por unidad × precio del componente en ese tipo).
      const ps = cs.map((x) => ({ x, ...precioComp(t, x) }));
      return { valor: r2(ps.reduce((s, y) => s + y.x.cu * y.v, 0)), falta: ps.filter((y) => !(y.v > 0)).map((y) => y.x), def: ps.filter((y) => y.def && y.v > 0).map((y) => y.x) };
    }
    const actual = (t) => (modo === 'EXISTE' && destino ? precios.get(`${destino.id}|${t.id}`) : undefined);
    const precioDe = (t, cs) => precioManual[t.id] ?? actual(t) ?? sugerido(t, cs).valor;
    // ¿Los productos marcados ya forman un producto armado? Igual (mismas cantidades) o con los mismos productos.
    function coincidencia() {
      if (!sel.size) return null;
      const fi = firma([...sel]), id = ids([...sel]); let parecido = null;
      for (const [pid, r] of recetas) { if (r.firma === fi) return { tipo: 'IGUAL', p: prod(pid), r }; if (!parecido && r.ids === id) parecido = { tipo: 'PARECIDO', p: prod(pid), r }; }
      return parecido;
    }
    function usarReceta(p) {
      const r = recetas.get(p.id); if (!r) return false;
      sel = new Map(r.pares.filter(([id]) => prod(id))); return true;
    }

    // ---------- Catálogo (columna izquierda) ----------
    function visibles() {
      const q = f.buscar.trim().toLowerCase();
      return productos.filter((p) => (!f.verSel || sel.has(p.id)) && (!f.conExistencia || exis(p.id) > 0 || sel.has(p.id))
        && (!q || [p.codigo, p.codigo_producto, p.codigo_barras, p.nombre].some((v) => String(v ?? '').toLowerCase().includes(q))));
    }
    function filasProductos() {
      const vs = visibles(), max = 500;
      return (vs.slice(0, max).map((p) => { const on = sel.has(p.id), e = exis(p.id), arm = recetas.has(p.id);
        return `<tr data-prod="${p.id}" class="${on ? 'arm-on' : ''}" tabindex="0"><td class="arm-ck"><span class="arm-box">${on ? '<i class="ti ti-check" aria-hidden="true"></i>' : ''}</span></td>
          <td class="arm-cod">${p.codigo}</td><td class="arm-nom"><b>${esc(p.nombre)}</b><small>${esc(p.codigo_producto || '')}${p.codigo_barras ? ` · ${esc(p.codigo_barras)}` : ''}${arm ? '<span class="arm-tag" title="Producto armado: tiene componentes registrados"><i class="ti ti-puzzle" aria-hidden="true"></i> armado</span>' : ''}</small></td>
          <td class="num ${e > 0 ? 'fuerte' : 'tk-tenue'}">${cant(e)}</td><td class="num">${m2(p.precio_costo)}</td></tr>`; }).join('')
        || '<tr><td colspan="5" class="tk-vacio">Ningún producto coincide.</td></tr>')
        + (vs.length > max ? `<tr><td colspan="5" class="tk-vacio">Se muestran ${max} de ${vs.length}: escribe para buscar.</td></tr>` : '');
    }
    const resumenCat = () => `${visibles().length} producto(s) · <b>${sel.size}</b> marcado(s)`;

    // ---------- Detalle (columna derecha) ----------
    const opt = (xs, v) => `<option value="">—</option>${xs.map((x) => `<option value="${x.id}" ${String(v) === String(x.id) ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}`;
    function tarjetaProducto(p, extra = '', compacta = false) {
      const bc = String(p.codigo_barras || '').trim();
      return `<div class="arm-pcard${compacta ? ' compacta' : ''}">${compacta ? '' : miniFoto(p.imagen_ruta, p.id)}<div class="arm-pcard-i"><b>${esc(p.nombre)}</b><small>Artículo ${p.codigo}${p.codigo_producto ? ` · ${esc(p.codigo_producto)}` : ''} · existencia en ${esc(bodega()?.nombre || 'la bodega')}: <b>${cant(exis(p.id))}</b> · costo Q ${m2(p.precio_costo)}</small>${extra}</div>
        <div class="arm-bc">${bc ? `${barras(bc, 34)}<span>${esc(bc.toUpperCase())}</span><button type="button" class="boton secundario-sm" data-etiqueta="${p.id}" title="Imprimir etiquetas con el código de barras"><i class="ti ti-printer" aria-hidden="true"></i> Etiqueta</button>` : '<small class="tk-tenue">Sin código de barras: genéralo en Productos y servicios.</small>'}</div></div>`;
    }
    function miniFoto(ruta, pid) {
      const img = ruta ? `<img data-ruta="${esc(ruta)}" alt="Fotografía del producto"${urls.get(ruta) ? ` src="${urls.get(ruta)}"` : ''}>` : '<i class="ti ti-photo" aria-hidden="true"></i>';
      return `<label class="arm-foto" title="${ruta ? 'Cambiar la fotografía' : 'Adjuntar fotografía'}">${img}${ctx.admin ? `<span><i class="ti ti-camera-plus" aria-hidden="true"></i></span><input type="file" accept="image/png,image/jpeg,image/webp" data-foto-directa="${pid}" hidden>` : ''}</label>`;
    }
    function vistaListo() {
      const p = prod(listo.producto_id); if (!p) return '';
      return `<div class="arm-listo"><div class="arm-listo-t"><i class="ti ti-circle-check" aria-hidden="true"></i><div><b>Armado No. ${listo.numero} registrado</b><small>${esc(listo.usuario)} · ${fmt.fechaDia(listo.fecha)} ${listo.hora} · ${listo.producto_nuevo ? `Se creó el producto ${esc(p.codigo_producto || '')} · ${esc(p.codigo_barras || '')}, ` : ''}${listo.componentes} componente(s) en Despacho Unificación Producto · ingresaron ${cant(listo.cantidad)} unidad(es) a Q ${m2(listo.costo_unitario)} c/u</small></div>
        ${String(p.codigo_barras || '').trim() ? `<button type="button" class="boton primario-sm" data-etiqueta="${p.id}" data-directo title="Imprime una etiqueta por cada unidad armada"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir ${Math.max(1, Math.round(num(listo.cantidad)))} etiqueta(s)</button>` : ''}<button type="button" class="icono-boton" data-accion="listo-x" aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></div>${tarjetaProducto(p)}</div>`;
    }
    function vistaCoincide(c) {
      if (!c?.p || (modo === 'EXISTE' && destino?.id === c.p.id)) return '';
      const a = c.r.a, igual = c.tipo === 'IGUAL';
      return `<div class="arm-coin ${igual ? 'igual' : 'parecido'}"><i class="ti ti-${igual ? 'copy-check' : 'info-circle'}" aria-hidden="true"></i>
        <div><b>${igual ? 'Este producto ya existe' : 'Ya existe un producto con estos mismos componentes'}: ${esc(c.p.nombre)}</b>
        <small>Artículo ${c.p.codigo}${c.p.codigo_barras ? ` · ${esc(c.p.codigo_barras)}` : ''} · armado No. ${a.numero} del ${fmt.fechaDia(a.fecha)}${igual ? ' con las mismas cantidades' : ' (con otras cantidades por unidad)'} · existencia ${cant(exis(c.p.id))}</small></div>
        <button type="button" class="boton primario-sm" data-usar="${c.p.id}"><i class="ti ti-arrow-right" aria-hidden="true"></i> Usar este producto</button></div>`;
    }
    // Quién, cuándo y con qué movimientos queda registrado el armado (la hora es la del momento de grabar).
    const quien = () => String(ctx.yo?.usuario || ctx.yo?.nombre || '').toUpperCase() || '—';
    const horaAhora = () => new Date().toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit', hour12: false });
    function vistaRegistro() {
      return `<div class="arm-reg" title="Usuario, fecha y hora del armado: automáticos (la hora es la del momento de grabar)"><span><i class="ti ti-user" aria-hidden="true"></i><b>${esc(quien())}</b><i class="ti ti-calendar" aria-hidden="true"></i><b>${fmt.fechaDia(fmt.hoy())}</b><i class="ti ti-clock" aria-hidden="true"></i><b data-hora>${horaAhora()}</b></span></div>`;
    }
    setInterval(() => { if (!cont.isConnected) return; const h = cont.querySelector('[data-hora]'); if (h) h.textContent = horaAhora(); }, 20000);
    function vistaDetalle() {
      if ([...sel.keys()].some((id) => num(prod(id)?.precio_costo) <= 0 && !costoReal.has(id))) setTimeout(cargarCostos);
      const cs = componentes(), tot = r2(cs.reduce((s, x) => s + x.costo, 0)), n = num(d.cantidad), cu = n > 0 ? r4(tot / n) : 0, faltan = cs.filter((x) => x.falta);
      const c = coincidencia(), igualNuevo = modo === 'NUEVO' && c?.tipo === 'IGUAL';
      const art = sigArticulo(), auto = { nombre: nombreAuto(cs), codigo: `ARM-${art}`, barras: barrasAuto(art) };
      const nombre = modo === 'NUEVO' ? auto.nombre : destino?.nombre || '';
      const filas = cs.map((x, i) => `<tr data-comp="${x.id}" class="${x.falta ? 'arm-falta' : ''}"><td class="num tk-tenue">${i + 1}</td>
          <td class="arm-cnom" title="${esc(x.p.nombre)}"><b>${esc(x.p.nombre)}</b><small>${x.p.codigo}${x.p.codigo_producto ? ` · ${esc(x.p.codigo_producto)}` : ''}</small></td>
          <td class="num"><input type="number" step="any" min="0.0001" value="${x.cu}" data-cu="${x.id}" aria-label="Cantidad por unidad de ${esc(x.p.nombre)}"></td><td class="num fuerte">${cant(x.tot)}</td>
          <td class="num ${x.falta ? 'arm-rojo' : ''}" title="${x.falta ? 'No alcanza la existencia de la bodega' : ''}">${x.falta ? '<i class="ti ti-alert-triangle" aria-hidden="true"></i> ' : ''}${cant(x.ex)}</td>
          <td class="num"><input type="number" step="0.01" min="0" value="${r4(x.c)}" data-cc="${x.id}" class="${x.cambio ? 'arm-cambio' : x.c <= 0 ? 'arm-cero' : ''}" title="${x.real && !costos.has(x.id) ? `Costo real según ${x.real.fuente} (el catálogo lo tiene en Q ${m2(x.p.precio_costo)})` : x.cambio ? `Costo del catálogo: Q ${m2(x.p.precio_costo)}` : 'Costo unitario del componente (se puede corregir)'}" aria-label="Costo unitario de ${esc(x.p.nombre)}"></td><td class="num fuerte">${m2(x.costo)}</td><td class="arm-x"><button type="button" class="icono-boton" data-quitar="${x.id}" title="Quitar del armado"><i class="ti ti-x" aria-hidden="true"></i></button></td></tr>`).join('');
      const tps = tipos.map((t) => { const s = sugerido(t, cs), v = precioDe(t, cs), ac = actual(t), mg = cu > 0 && v > 0 ? ((v / cu) - 1) * 100 : null;
        const ayuda = `${ac != null ? `Precio actual ${m2(ac)} · ` : ''}Suma de componentes ${m2(s.valor)}${s.def.length ? ` · calculado con las definiciones de precio (sin precio registrado): ${s.def.map((x) => x.p.nombre).join(', ')}` : ''}${s.falta.length && cs.length ? ` · sin precio ni definición en este tipo: ${s.falta.map((x) => x.p.nombre).join(', ')}` : ''}`;
        return `<label class="arm-tp" title="${esc(ayuda)}"><span class="arm-tp-n">${esc(t.nombre)}${s.falta.length && cs.length ? ' <i class="ti ti-alert-circle arm-rojo" aria-hidden="true"></i>' : ''}</span>
          <input type="number" step="0.01" min="0" value="${num(v).toFixed(2)}" data-tp="${t.id}" aria-label="Precio ${esc(t.nombre)}">
          <em class="${mg != null && mg < 0 ? 'arm-rojo' : ''}">${mg == null ? '—' : `${mg.toFixed(1)} %`}</em></label>`; }).join('');
      const puede = cs.length && n > 0 && !faltan.length && (modo === 'NUEVO' ? nombre && !igualNuevo : destino) && f.bodega;
      const nomCat = (xs, v) => xs.find((x) => String(x.id) === String(v))?.nombre;
      const resumen = modo === 'NUEVO'
        ? [nomCat(cat.clas, d.clasificacion_id), nomCat(cat.tipos, d.tipo_producto_id), nomCat(cat.medidas, d.tipo_medida_id), nomCat(cat.pres, d.presentacion_id), d.observaciones.trim()].filter(Boolean)
        : [d.observaciones.trim()].filter(Boolean);
      const fotoCampo = modo === 'NUEVO' || destino ? `<label class="arm-foto" title="${foto ? 'Cambiar la fotografía' : 'Adjuntar la fotografía del producto armado'}">${foto ? `<img src="${fotoUrl}" alt="Fotografía elegida">` : modo === 'EXISTE' && destino?.imagen_ruta ? `<img data-ruta="${esc(destino.imagen_ruta)}" alt="Fotografía actual"${urls.get(destino.imagen_ruta) ? ` src="${urls.get(destino.imagen_ruta)}"` : ''}>` : '<i class="ti ti-camera-plus" aria-hidden="true"></i><small>Foto</small>'}${ctx.admin ? '<input type="file" accept="image/png,image/jpeg,image/webp" data-foto hidden>' : ''}</label>` : '';
      const principal = modo === 'NUEVO'
        ? `<div class="arm-ficha">${fotoCampo}<div class="arm-ficha-t"><i class="ti ti-lock" aria-hidden="true"></i> Nombre del producto <em>automático · se forma con los componentes</em></div>
          <div class="arm-ficha-n${auto.nombre ? '' : ' vacio'}">${auto.nombre ? esc(auto.nombre) : 'Marca a la izquierda los componentes: el nombre se forma solo.'}</div>
          <div class="arm-ficha-c"><span title="Código de producto automático: ARM- + número de artículo (se confirma al grabar)"><small>Código producto</small><b>${esc(auto.codigo)}</b></span><span title="Código de barras EAN-13 interno de la empresa (se confirma al grabar)"><small>Código de barras</small><b>${auto.barras ? `${barras(auto.barras, 22)}${esc(auto.barras)}` : 'Se genera al grabar'}</b></span></div></div>`
        : `<label class="campo arm-g-nom"><span>Producto a armar</span><input name="destino" list="arm-prods" value="${esc(destino ? etq(destino) : '')}" placeholder="Código o nombre del producto" autocomplete="off"></label><datalist id="arm-prods">${productos.filter((p) => !sel.has(p.id)).map((p) => `<option value="${esc(etq(p))}"></option>`).join('')}</datalist>`;
      const mas = modo === 'NUEVO'
        ? `<label class="campo"><span>Clasificación</span><select name="clasificacion_id">${opt(cat.clas, d.clasificacion_id)}</select></label>
          <label class="campo"><span>Tipo</span><select name="tipo_producto_id">${opt(cat.tipos, d.tipo_producto_id)}</select></label>
          <label class="campo"><span>Medida</span><select name="tipo_medida_id">${opt(cat.medidas, d.tipo_medida_id)}</select></label>
          <label class="campo"><span>Presentación</span><select name="presentacion_id">${opt(cat.pres, d.presentacion_id)}</select></label>
          <label class="campo arm-g-all arm-g-obs"><span>Observaciones</span><textarea name="observaciones" rows="1" maxlength="300" placeholder="Detalle del armado, accesorios incluidos, uso o destino del producto…">${esc(d.observaciones)}</textarea></label>`
        : `<label class="campo arm-g-all arm-g-obs"><span>Observaciones</span><textarea name="observaciones" rows="1" maxlength="300" placeholder="Detalle del armado, accesorios incluidos, uso o destino del producto…">${esc(d.observaciones)}</textarea></label>`;
      return `${listo ? vistaListo() : ''}
        <div class="arm-dcab"><b><i class="ti ti-puzzle" aria-hidden="true"></i> Producto armado</b>${vistaRegistro()}
          <div class="arm-seg" role="radiogroup" aria-label="Producto"><button type="button" role="radio" aria-checked="${modo === 'NUEVO'}" class="${modo === 'NUEVO' ? 'on' : ''}" data-modo="NUEVO"><i class="ti ti-plus" aria-hidden="true"></i> Producto nuevo</button><button type="button" role="radio" aria-checked="${modo === 'EXISTE'}" class="${modo === 'EXISTE' ? 'on' : ''}" data-modo="EXISTE"><i class="ti ti-package" aria-hidden="true"></i> Producto existente</button></div></div>
        ${vistaCoincide(c)}
        <div class="arm-prod">
          ${modo === 'NUEVO' ? '' : fotoCampo}
          <div class="arm-g">${principal}
            <label class="campo arm-g-n"><span>Unidades</span><input type="number" name="cantidad" step="any" min="0.0001" value="${d.cantidad}"></label>

            <div class="arm-g-mas">${mas}</div>
          </div>
        </div>
        ${modo === 'EXISTE' && destino ? tarjetaProducto(destino, recetas.has(destino.id) ? `<small>Componentes del armado No. ${recetas.get(destino.id).a.numero}${firma([...sel]) === recetas.get(destino.id).firma ? ' · <b class="arm-verde">coinciden con los marcados</b>' : ` · <button type="button" class="arm-link" data-receta="${destino.id}">cargar sus componentes</button>`}</small>` : '', true) : ''}
        <div class="arm-comp pc-lineas"><table><colgroup><col class="arm-c-n"><col><col class="arm-c-q"><col class="arm-c-t"><col class="arm-c-t"><col class="arm-c-c"><col class="arm-c-m"><col class="arm-c-x"></colgroup>
          <thead><tr><th class="num">#</th><th>Componentes <span class="arm-cnt">${cs.length}</span></th><th class="num">Por unidad</th><th class="num">Total</th><th class="num">Existencia</th><th class="num">Costo unit.</th><th class="num">Costo total</th><th></th></tr></thead>
          <tbody>${filas || '<tr><td colspan="8" class="tk-vacio arm-guia"><i class="ti ti-hand-click" aria-hidden="true"></i> Marca a la izquierda los productos que forman el producto armado.</td></tr>'}</tbody>
          <tfoot><tr><td colspan="2">${cs.some((x) => x.cambio) ? `<label class="arm-actc"><input type="checkbox" data-actc ${actCostos ? 'checked' : ''}> Guardar ${cs.filter((x) => x.cambio).length} costo(s) corregido(s) en el catálogo</label>` : ''}</td><td colspan="6" class="num arm-tot"><span>Costo del armado · ${cant(n)} u. <b>${m2(tot)}</b></span><span class="arm-tot-cu">Costo unitario <b>Q ${m2(cu)}</b></span></td></tr></tfoot></table></div>
        ${tipos.length ? `<div class="arm-precios"><span class="arm-sub">Precio de venta<br>por unidad</span><div class="arm-tps">${tps}</div></div>` : '<p class="arm-nota">La empresa no tiene tipos de precio activos: solo se cargará el costo.</p>'}
        <div class="arm-pie"><ol class="arm-pasos"><li><b>1</b> ${modo === 'NUEVO' ? 'Crea el producto' : 'Actualiza el costo'}</li><li class="sal" title="Despacho Unificación Producto: salida de los ${cs.length} componente(s) del inventario"><b>2</b> Despacho Unificación (${cs.length})</li><li class="ent" title="Ingreso Armado de Producto: entran ${cant(n)} unidad(es) a Q ${m2(cu)} c/u"><b>3</b> Ingreso Armado (${cant(n)} u.)</li><li><b>4</b> ${tipos.length} precio(s)</li></ol>
          <p class="modal-error arm-err" role="alert">${faltan.length ? `No alcanza la existencia de ${faltan.length} componente(s).` : igualNuevo ? 'Ya existe un producto armado igual: usa «Usar este producto».' : ''}</p>
          ${ctx.admin ? `<button type="button" class="boton primario-sm arm-go" data-accion="armar" ${puede && !ocupado ? '' : 'disabled'}><i class="ti ti-${ocupado ? 'loader-2' : 'puzzle'}" aria-hidden="true"></i> ${modo === 'EXISTE' ? 'Confirmar ingreso y despacho' : 'Armar producto'}</button>` : ''}</div>`;
    }
    function vistaArmados() {
      if (armados === null) return `<p class="cpr-aviso"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${AVISO_SCRIPT}</p>`;
      if (!armados.length) return '';
      const bod = (id) => bodegas.find((b) => b.id === id)?.nombre || '';
      return `<details class="arm-hist" ${verHist ? 'open' : ''}><summary><i class="ti ti-history" aria-hidden="true"></i> Armados registrados <span class="arm-cnt">${armados.length}</span></summary><div class="pc-lineas arm-t"><table>
        <thead><tr><th class="num">No.</th><th>Fecha y hora</th><th>Usuario</th><th>Producto armado</th><th>Bodega</th><th class="num">Unidades</th><th class="num">Comp.</th><th class="num">Costo unit.</th><th class="num">Costo total</th><th>Estado</th><th></th></tr></thead>
        <tbody>${armados.slice(0, 100).map((a) => `<tr class="${a.estado === 'ANULADO' ? 'arm-anul' : ''} ${listo?.id === a.id ? 'arm-nuevo' : ''}" title="${esc((a.inv_armado_lineas || []).map((l) => `${cant(l.cantidad_total)} × ${prod(l.producto_id)?.nombre || l.producto_id}`).join('\n'))}${a.motivo_anulacion ? `\nAnulado: ${esc(a.motivo_anulacion)}` : ''}">
          <td class="num fuerte">${a.numero}</td><td>${fmt.fechaDia(a.fecha)}${a.creado_en ? `<small class="arm-hora">${new Date(a.creado_en).toLocaleTimeString('es-GT', { hour: '2-digit', minute: '2-digit', hour12: false })}</small>` : ''}</td><td>${esc(a.usuario || '')}</td><td class="arm-nom"><b>${esc(prod(a.producto_id)?.nombre || '')}</b>${a.producto_nuevo ? '<small>Producto creado en este armado</small>' : ''}</td><td>${esc(bod(a.bodega_id))}</td>
          <td class="num">${cant(a.cantidad)}</td><td class="num">${(a.inv_armado_lineas || []).length}</td><td class="num">${m2(a.costo_unitario)}</td><td class="num fuerte">${m2(a.costo_total)}</td>
          <td><span class="pc-marca ${a.estado === 'ANULADO' ? 'anulada' : 'aprobada'}">${a.estado === 'ANULADO' ? 'Anulado' : 'Vigente'}</span></td>
          <td class="arm-hacc"><button type="button" class="icono-boton" data-etiqueta="${a.producto_id}" title="Imprimir etiquetas"><i class="ti ti-barcode" aria-hidden="true"></i></button>${ctx.admin && a.estado !== 'ANULADO' ? `<button type="button" class="icono-boton arm-rojo" data-anular="${a.id}" title="Anular: devuelve los componentes y saca el producto armado"><i class="ti ti-ban" aria-hidden="true"></i></button>` : ''}</td></tr>`).join('')}</tbody></table></div></details>`;
    }
    function pintar() {
      ctx.pDet.innerHTML = `<div class="arm2">
        <section class="arm2-cat">
          <div class="arm2-cab"><label class="tk-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar placeholder="Buscar: código, código de barras o nombre…" value="${esc(f.buscar)}" aria-label="Buscar producto"></label>
            <label class="arm-bod"><i class="ti ti-building-warehouse" aria-hidden="true"></i><select data-bodega aria-label="Bodega">${bodegas.map((b) => `<option value="${b.id}" ${String(b.id) === f.bodega ? 'selected' : ''}>${b.codigo} · ${esc(b.nombre)}</option>`).join('')}</select></label>
            <div class="arm-chips"><button type="button" class="arm-chip ${f.conExistencia ? 'on' : ''}" data-chip="conExistencia">Con existencia</button><button type="button" class="arm-chip ${f.verSel ? 'on' : ''}" data-chip="verSel">Marcados</button>
              <span class="arm-cont">${resumenCat()}</span>${sel.size ? '<button type="button" class="arm-link" data-accion="limpiar">Limpiar</button>' : ''}</div></div>
          <div class="arm2-lista pc-lineas"><table><colgroup><col class="arm-c-ck"><col class="arm-c-cod"><col><col class="arm-c-e"><col class="arm-c-e"></colgroup>
            <thead><tr><th></th><th>Código</th><th>Producto</th><th class="num">Exist.</th><th class="num">Costo</th></tr></thead>
            <tbody data-productos>${filasProductos()}</tbody></table></div>
        </section>
        <section class="arm2-det" data-detalle>${vistaDetalle()}</section>
      </div>${vistaArmados()}`;
      ajustar(); firmarFotos();
    }
    // La pantalla ocupa justo el alto que queda en la ventana: cada columna se desplaza por dentro y la página no.
    function ajustar() {
      const g = ctx.pDet.querySelector('.arm2'); if (!g || innerWidth <= 1100) { if (g) g.style.height = ''; return; }
      const top = g.getBoundingClientRect().top + scrollY;
      g.style.height = `${Math.max(480, innerHeight - top - 18)}px`;
    }
    addEventListener('resize', () => { if (cont.isConnected) ajustar(); });
    function repintarDetalle() { const x = ctx.pDet.querySelector('[data-detalle]'); if (x) x.innerHTML = vistaDetalle(); firmarFotos(); }
    // Las fotos se ven con URL firmada (el depósito «productos» es privado); se piden una sola vez por ruta.
    async function firmarFotos() {
      const els = [...ctx.pDet.querySelectorAll('img[data-ruta]:not([src])')]; const rutas = [...new Set(els.map((e) => e.dataset.ruta).filter((x) => !urls.has(x)))];
      if (rutas.length) { const { data } = await sb.storage.from(BUCKET).createSignedUrls(rutas, 3600); (data || []).forEach((u) => { if (u.signedUrl) urls.set(u.path, u.signedUrl); }); }
      ctx.pDet.querySelectorAll('img[data-ruta]:not([src])').forEach((e) => { const u = urls.get(e.dataset.ruta); if (u) e.src = u; });
    }
    function quitarFoto() { if (fotoUrl) URL.revokeObjectURL(fotoUrl); foto = null; fotoUrl = ''; }
    function elegirFoto(file) {
      if (!file) return null;
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) { window.FIN.aviso('La fotografía debe ser PNG, JPG o WEBP'); return null; }
      if (file.size > 5 * 1024 * 1024) { window.FIN.aviso('La fotografía pesa más de 5 MB'); return null; }
      return file;
    }
    async function subirFoto(pid, file) {
      const p = prod(pid);
      const limpio = file.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_').slice(-60);
      const ruta = `${ctx.sel.loc}/${pid}/${Date.now()}-${limpio}`;
      const up = await sb.storage.from(BUCKET).upload(ruta, file, { contentType: file.type });
      if (up.error) return false;
      const u = await sb.from('productos').update({ imagen_ruta: ruta, imagen_nombre: file.name, imagen_tipo: file.type }).eq('id', pid);
      if (u.error) { await sb.storage.from(BUCKET).remove([ruta]); return false; }
      if (p?.imagen_ruta && !p.imagen_ruta.includes('/poliza-')) await sb.storage.from(BUCKET).remove([p.imagen_ruta]);
      if (p) p.imagen_ruta = ruta;
      return true;
    }
    function repintarLista() {
      const t = ctx.pDet.querySelector('[data-productos]'); if (t) t.innerHTML = filasProductos();
      const c = ctx.pDet.querySelector('.arm-cont'); if (c) c.innerHTML = resumenCat();
      const ch = ctx.pDet.querySelector('.arm-chips'); if (ch) { const l = ch.querySelector('[data-accion="limpiar"]'); if (sel.size && !l) ch.insertAdjacentHTML('beforeend', '<button type="button" class="arm-link" data-accion="limpiar">Limpiar</button>'); if (!sel.size && l) l.remove(); }
    }
    function alternar(id) { listo = null; if (sel.has(id)) sel.delete(id); else { sel.set(id, 1); if (destino?.id === id) destino = null; } repintarLista(); repintarDetalle(); }

    function etiquetas(id, directo) {
      const p = prod(id); if (!p) return;
      const bc = String(p.codigo_barras || '').trim().toUpperCase();
      if (!bc) return window.FIN.aviso('El producto no tiene código de barras: genéralo en Productos y servicios');
      const sug = listo?.producto_id === id ? num(listo.cantidad) : 1;
      const r = directo ? sug : prompt(`Etiquetas de «${p.nombre}» (${bc}).\n\n¿Cuántas etiquetas?`, String(Math.max(1, Math.round(sug))));
      const n = Math.min(500, Math.max(0, Math.round(num(r)))); if (!n) return;
      const emp = ctx.localidad?.(ctx.sel.loc);
      imprimir('Etiquetas de código de barras', `<h1>Etiquetas de código de barras</h1><h2>${esc(emp ? `${emp.codigo} · ${emp.nombre_comercial}` : '')} · ${esc(p.nombre)} · ${n} etiqueta(s)</h2>
        <style>.cb-g{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.cb-e{border:1px solid #333;border-radius:5px;padding:6px 8px;text-align:center;break-inside:avoid}.cb-e svg{max-width:100%;height:44px}.cb-e b{display:block;font-size:12px;letter-spacing:.12em}.cb-e span{display:block;font-size:10.5px;line-height:1.2;margin-top:2px}.cb-e small{display:block;font-size:9px;color:#555}</style>
        <div class="cb-g">${Array.from({ length: n }, () => `<div class="cb-e"><small>${esc(emp?.nombre_comercial || '')}</small>${barras(bc, 44)}<b>${esc(bc)}</b><span>${esc(p.nombre)}</span><small>Artículo ${p.codigo}${p.codigo_producto ? ` · ${esc(p.codigo_producto)}` : ''}</small></div>`).join('')}</div>`);
    }
    async function armar() {
      const cs = componentes(), n = num(d.cantidad);
      if (!cs.length || !(n > 0)) return;
      const tot = r2(cs.reduce((s, x) => s + x.costo, 0)), cu = r4(tot / n);
      const art = sigArticulo(), nombre = modo === 'NUEVO' ? nombreAuto(cs) : destino?.nombre;
      d.fecha = fmt.hoy();
      const pr = tipos.map((t) => ({ tipo_precio_id: t.id, precio: r2(precioDe(t, cs)) }));
      const det = cs.map((x) => `   · ${cant(x.tot)} × ${x.p.nombre}`).join('\n');
      if (!confirm(`¿${modo === 'EXISTE' ? 'Confirmar el ingreso de' : 'Armar'} ${cant(n)} unidad(es) de «${nombre}» en ${bodega()?.nombre}?\n\n1. ${modo === 'NUEVO' ? 'Se crea el producto nuevo' : 'Se actualiza el costo del producto'} (costo unitario Q ${m2(cu)})\n2. Despacho de ${cs.length} componente(s) por Q ${m2(tot)}:\n${det}\n3. Ingreso del producto armado por Q ${m2(tot)}\n4. Se guardan ${pr.length} precio(s) de venta`)) return;
      ocupado = true; repintarDetalle();
      const datos = { localidad_id: ctx.sel.loc, bodega_id: Number(f.bodega), fecha: d.fecha, cantidad: n, observaciones: d.observaciones,
        ...(modo === 'NUEVO' ? { producto: { nombre, codigo_producto: `ARM-${art}`, clasificacion_id: d.clasificacion_id, tipo_producto_id: d.tipo_producto_id, tipo_medida_id: d.tipo_medida_id, presentacion_id: d.presentacion_id } } : { producto_id: destino.id }),
        componentes: cs.map((x) => ({ producto_id: x.id, cantidad: x.cu, costo: r4(x.c) })), actualizar_costos: actCostos && cs.some((x) => x.cambio), precios: pr };
      const r = await sb.rpc('inv_armar_producto', { p_datos: datos });
      ocupado = false;
      if (r.error) { repintarDetalle(); const e = ctx.pDet.querySelector('.arm-err'); if (e) e.textContent = faltaScript(r.error) ? AVISO_SCRIPT : window.UI.traducirError(r.error); return; }
      const x = r.data || {};
      listo = { ...x, cantidad: n, usuario: x.usuario || quien(), hora: horaAhora(), fecha: x.fecha || d.fecha };
      if (foto && x.producto_id) { const ok = await subirFoto(x.producto_id, foto); if (!ok) window.FIN.aviso('El armado quedó registrado, pero no se pudo subir la fotografía: adjúntala de nuevo en la tarjeta del producto.'); }
      window.FIN.aviso(`Armado ${x.numero}: ${x.producto_nuevo ? 'producto creado, ' : ''}${x.componentes} componente(s) despachados · ingresaron ${cant(n)} unidad(es)`);
      sel = new Map(); destino = null; modo = 'NUEVO'; precioManual = {}; costos = new Map(); quitarFoto(); Object.assign(d, { nombre: '', codigo_producto: '', cantidad: 1, observaciones: '' });
      await cargar();
    }
    async function anular(id) {
      const a = armados.find((x) => x.id === id); if (!a) return;
      const m = prompt(`Anular el armado ${a.numero}: los componentes regresan a la bodega y sale el producto armado (el producto y sus precios se conservan).\n\nMotivo:`);
      if (!m || !m.trim()) return;
      const r = await sb.rpc('inv_anular_armado', { p_id: id, p_motivo: m.trim() });
      if (r.error) return window.FIN.aviso(faltaScript(r.error) ? AVISO_SCRIPT : window.UI.traducirError(r.error));
      window.FIN.aviso(`Armado ${a.numero} anulado`); if (listo?.id === id) listo = null; await cargar();
    }

    cont.addEventListener('input', (e) => {
      if (e.target.matches('[data-buscar]')) { f.buscar = e.target.value; return repintarLista(); }
      const det = e.target.closest('[data-detalle]'); if (!det) return;
      if (e.target.matches('[data-cu]')) { sel.set(Number(e.target.dataset.cu), num(e.target.value)); }
      else if (e.target.matches('[data-cc]')) { costos.set(Number(e.target.dataset.cc), Math.max(0, num(e.target.value))); }
      else if (e.target.matches('[data-tp]')) { precioManual[e.target.dataset.tp] = num(e.target.value); return; }
      else if (e.target.name && e.target.name in d && e.target.tagName !== 'SELECT') d[e.target.name] = e.target.value;
      else return;
      // Repinta sin perder el foco del campo que se está escribiendo.
      const n = e.target.name, cu = e.target.dataset.cu, cc = e.target.dataset.cc, pos = e.target.selectionStart;
      repintarDetalle();
      const el = n ? det.querySelector(`[name="${n}"]`) : cc ? det.querySelector(`[data-cc="${cc}"]`) : det.querySelector(`[data-cu="${cu}"]`);
      if (el) { el.focus(); try { if (pos != null) el.setSelectionRange(pos, pos); } catch (er) { /* number */ } }
    });
    cont.addEventListener('change', (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { sel = new Map(); destino = null; listo = null; return cargar(); }
      if (e.target.matches('[data-actc]')) { actCostos = e.target.checked; return; }
      if (e.target.matches('[data-foto]')) { const fl = elegirFoto(e.target.files?.[0]); if (fl) { quitarFoto(); foto = fl; fotoUrl = URL.createObjectURL(fl); } return repintarDetalle(); }
      if (e.target.matches('[data-foto-directa]')) {
        const fl = elegirFoto(e.target.files?.[0]), pid = Number(e.target.dataset.fotoDirecta); if (!fl) return;
        window.FIN.aviso('Subiendo la fotografía…');
        return subirFoto(pid, fl).then((ok) => { window.FIN.aviso(ok ? 'Fotografía guardada en el producto' : 'No se pudo subir la fotografía'); repintarDetalle(); });
      }
      if (e.target.matches('[data-bodega]')) { f.bodega = e.target.value; repintarLista(); return repintarDetalle(); }
      if (e.target.name === 'destino') {
        const t = e.target.value.trim(); destino = productos.find((p) => etq(p) === t || p.codigo_producto === t || String(p.codigo) === t) || null;
        if (t && !destino) window.FIN.aviso(`No se encontró el producto «${t}»`);
        precioManual = {}; if (destino && !sel.size && usarReceta(destino)) repintarLista();
        return repintarDetalle();
      }
      if (['clasificacion_id', 'tipo_producto_id', 'tipo_medida_id', 'presentacion_id'].includes(e.target.name)) d[e.target.name] = e.target.value;
    });
    cont.addEventListener('toggle', (e) => { if (e.target.matches?.('.arm-hist')) verHist = e.target.open; }, true);
    cont.addEventListener('click', (e) => {
      if (e.target.closest('.arm-foto')) return;
      const tr = e.target.closest('tr[data-prod]'); if (tr) return alternar(Number(tr.dataset.prod));
      const q = e.target.closest('[data-quitar]'); if (q) { sel.delete(Number(q.dataset.quitar)); costos.delete(Number(q.dataset.quitar)); repintarLista(); return repintarDetalle(); }
      const an = e.target.closest('[data-anular]'); if (an) return anular(Number(an.dataset.anular));
      const et = e.target.closest('[data-etiqueta]'); if (et) return etiquetas(Number(et.dataset.etiqueta), et.hasAttribute('data-directo'));
      const ch = e.target.closest('[data-chip]'); if (ch) { f[ch.dataset.chip] = !f[ch.dataset.chip]; ch.classList.toggle('on', f[ch.dataset.chip]); return repintarLista(); }
      const md = e.target.closest('[data-modo]'); if (md) { modo = md.dataset.modo; precioManual = {}; return repintarDetalle(); }
      const us = e.target.closest('[data-usar]'); if (us) { const p = prod(Number(us.dataset.usar)); if (p) { modo = 'EXISTE'; destino = p; precioManual = {}; } return repintarDetalle(); }
      const rc = e.target.closest('[data-receta]'); if (rc) { const p = prod(Number(rc.dataset.receta)); if (p && usarReceta(p)) { repintarLista(); repintarDetalle(); } return; }
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'armar' && !ocupado) return armar();
      if (a === 'limpiar') { sel = new Map(); repintarLista(); return repintarDetalle(); }
      if (a === 'listo-x') { listo = null; return repintarDetalle(); }
      if (a === 'quitar-foto') { quitarFoto(); return repintarDetalle(); }
      if (a === 'mas') { verMas = !verMas; repintarDetalle(); if (verMas) ctx.pDet.querySelector('.arm-g-mas select, .arm-g-mas input')?.focus(); return; }
    });
    cont.addEventListener('keydown', (e) => { const tr = e.target.closest?.('tr[data-prod]'); if (tr && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); alternar(Number(tr.dataset.prod)); } });
    iniciar();
  };
})();
