// Ventas · Catálogos · Productos · Armar producto (script 524).
// Arriba los productos del inventario con su existencia en la bodega (se buscan como en el kardex) y se marcan los que
// forman el producto nuevo. Abajo el detalle: el producto armado (nuevo o uno ya existente), los componentes con su
// cantidad por unidad y su costo, y los precios de venta por tipo de precio (la suma de los precios de los componentes).
// Al armar, en una sola operación (inv_armar_producto): 1) se crea el producto, 2) salen los componentes de la bodega
// (SALIDA - DESPACHO ARMADO), 3) entra el producto armado al costo de sus componentes y 4) se guardan sus precios.
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};
  const num = (v) => Number(v) || 0;
  const r2 = (v) => Math.round(num(v) * 100) / 100;
  const r4 = (v) => Math.round(num(v) * 10000) / 10000;
  const m2 = (v) => num(v).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const cant = (v) => num(v).toLocaleString('es-GT', { maximumFractionDigits: 4 });
  const AVISO_SCRIPT = 'Falta ejecutar en Supabase el script 524 (armar producto).';
  const faltaScript = (e) => /inv_armar|inv_armados|inv_anular|schema cache|could not find|does not exist/i.test(e?.message || '');

  window.PANTALLAS['armar-producto'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Armar producto', icono: 'ti-puzzle', clase: 'bk-movimientos bm-solo arm-pantalla', grupo: 'Catálogos · Productos' });
    const { sb } = ctx;
    const f = { bodega: '', buscar: '', conExistencia: true, verSel: false };
    let productos = [], bodegas = [], existencias = new Map(), tipos = [], precios = new Map(), cat = { clas: [], tipos: [], medidas: [], pres: [] };
    let sel = new Map(); // producto_id → cantidad por unidad
    let modo = 'NUEVO', destino = null, armados = [], ocupado = false, ultimo = null;
    const d = { nombre: '', codigo_producto: '', clasificacion_id: '', tipo_producto_id: '', tipo_medida_id: '', presentacion_id: '', cantidad: 1, fecha: fmt.hoy(), observaciones: '' };
    let precioManual = {};
    const prod = (id) => productos.find((p) => p.id === id);
    const exis = (id) => existencias.get(`${id}|${f.bodega}`) || 0;
    const etq = (p) => `${p.codigo} · ${p.codigo_producto ? `${p.codigo_producto} · ` : ''}${p.nombre}`;

    async function iniciar() { if (!(await ctx.cargarBase())) return; ctx.filtros(''); await cargar(); }
    async function cargar() {
      const loc = ctx.sel.loc;
      if (!loc) { ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-puzzle'); return; }
      const q = (t, cols = '*') => sb.from(t).select(cols).eq('localidad_id', loc).order('codigo');
      const [p, b, ex, tp, pp, c1, c2, c3, c4] = await Promise.all([
        window.UI.todo(sb.from('productos').select('id, codigo, codigo_producto, codigo_barras, nombre, precio_costo, estado, clasificacion_id, tipo_producto_id, tipo_medida_id, presentacion_id').eq('localidad_id', loc).order('codigo').order('id')),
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
      if (!bodegas.some((x) => String(x.id) === f.bodega)) f.bodega = String((bodegas.find((x) => /PRINCIPAL/i.test(x.nombre)) || bodegas.find((x) => x.tipo !== 'SUB-BODEGA' && !x.bodega_mayor_id) || bodegas[0])?.id || '');
      sel = new Map([...sel].filter(([id]) => prod(id)));
      await cargarArmados();
      pintar();
    }
    async function cargarArmados() {
      const r = await sb.from('inv_armados').select('id, numero, fecha, bodega_id, producto_id, producto_nuevo, cantidad, costo_total, costo_unitario, estado, usuario, observaciones, motivo_anulacion, inv_armado_lineas(producto_id, cantidad_unidad, cantidad_total, costo_unitario, costo_total)').eq('localidad_id', ctx.sel.loc).order('numero', { ascending: false }).limit(50);
      armados = r.error ? null : r.data || [];
    }

    // ---------- Cálculos ----------
    function componentes() {
      const n = Math.max(0, num(d.cantidad));
      return [...sel].map(([id, cu]) => { const p = prod(id), c = num(p?.precio_costo), tot = r4(num(cu) * n);
        return { p, id, cu: num(cu), tot, c, costo: r2(tot * c), ex: exis(id), falta: tot > exis(id) + 1e-9 }; }).filter((x) => x.p);
    }
    function sugerido(t, cs) {
      // Precio de cada unidad armada en el tipo: suma de (cantidad por unidad × precio del componente en ese tipo).
      const falta = cs.filter((x) => !precios.has(`${x.id}|${t.id}`));
      return { valor: r2(cs.reduce((s, x) => s + x.cu * (precios.get(`${x.id}|${t.id}`) || 0), 0)), falta };
    }

    // ---------- Pintar ----------
    function visibles() {
      const q = f.buscar.trim().toLowerCase();
      return productos.filter((p) => (!f.verSel || sel.has(p.id)) && (!f.conExistencia || exis(p.id) > 0 || sel.has(p.id))
        && (!q || [p.codigo, p.codigo_producto, p.codigo_barras, p.nombre].some((v) => String(v ?? '').toLowerCase().includes(q))));
    }
    function filasProductos() {
      const vs = visibles(), max = 400;
      return (vs.slice(0, max).map((p) => { const on = sel.has(p.id), e = exis(p.id);
        return `<tr data-prod="${p.id}" class="${on ? 'arm-on' : ''}" tabindex="0"><td class="arm-ck"><input type="checkbox" ${on ? 'checked' : ''} aria-label="Usar ${esc(p.nombre)}"></td>
          <td class="num fuerte">${p.codigo}</td><td>${esc(p.codigo_producto || '')}</td><td class="cx-nombre" title="${esc(p.nombre)}">${esc(p.nombre)}</td>
          <td class="num ${e > 0 ? 'fuerte' : 'tk-tenue'}">${cant(e)}</td><td class="num">${m2(p.precio_costo)}</td></tr>`; }).join('')
        || '<tr><td colspan="6" class="tk-vacio">Ningún producto coincide.</td></tr>')
        + (vs.length > max ? `<tr><td colspan="6" class="tk-vacio">Se muestran ${max} de ${vs.length}: escribe para buscar.</td></tr>` : '');
    }
    const opt = (xs, v) => `<option value="">—</option>${xs.map((x) => `<option value="${x.id}" ${String(v) === String(x.id) ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}`;
    function vistaDetalle() {
      const cs = componentes(), tot = r2(cs.reduce((s, x) => s + x.costo, 0)), n = num(d.cantidad), cu = n > 0 ? r4(tot / n) : 0, faltan = cs.filter((x) => x.falta);
      const nombre = modo === 'NUEVO' ? d.nombre : destino ? destino.nombre : '';
      const filas = cs.map((x, i) => `<tr data-comp="${x.id}" class="${x.falta ? 'arm-falta' : ''}"><td class="num">${i + 1}</td><td class="cx-nombre" title="${esc(x.p.nombre)}"><b>${esc(x.p.nombre)}</b><small>${x.p.codigo}${x.p.codigo_producto ? ` · ${esc(x.p.codigo_producto)}` : ''}</small></td>
          <td class="num"><input type="number" step="any" min="0.0001" value="${x.cu}" data-cu="${x.id}" aria-label="Cantidad por unidad de ${esc(x.p.nombre)}"></td><td class="num fuerte">${cant(x.tot)}</td>
          <td class="num ${x.falta ? 'arm-rojo' : ''}" title="${x.falta ? 'No alcanza la existencia de la bodega' : ''}">${cant(x.ex)}${x.falta ? ' <i class="ti ti-alert-triangle" aria-hidden="true"></i>' : ''}</td>
          <td class="num">${m2(x.c)}</td><td class="num fuerte">${m2(x.costo)}</td><td class="arm-x"><button type="button" class="icono-boton" data-quitar="${x.id}" title="Quitar del armado"><i class="ti ti-x" aria-hidden="true"></i></button></td></tr>`).join('');
      const tps = tipos.map((t) => { const s = sugerido(t, cs), v = precioManual[t.id] ?? s.valor, mg = cu > 0 && v > 0 ? ((v / cu) - 1) * 100 : null;
        return `<tr><td><b>${esc(t.nombre)}</b>${s.falta.length && cs.length ? `<small class="arm-rojo" title="${esc(s.falta.map((x) => x.p.nombre).join(', '))}">${s.falta.length} componente(s) sin precio en este tipo</small>` : ''}</td>
          <td class="num">${m2(s.valor)}</td><td class="num"><input type="number" step="0.01" min="0" value="${num(v).toFixed(2)}" data-tp="${t.id}" aria-label="Precio ${esc(t.nombre)}"></td>
          <td class="num ${mg != null && mg < 0 ? 'arm-rojo' : ''}">${mg == null ? '—' : `${mg.toFixed(1)} %`}</td></tr>`; }).join('');
      const listo = cs.length && n > 0 && !faltan.length && (modo === 'NUEVO' ? d.nombre.trim() : destino) && f.bodega;
      return `<section class="arm-det">
        <div class="arm-cab"><b><i class="ti ti-puzzle" aria-hidden="true"></i> Producto armado</b>
          <div class="arm-modo" role="radiogroup"><label><input type="radio" name="arm-modo" value="NUEVO" ${modo === 'NUEVO' ? 'checked' : ''}> Crear producto nuevo</label><label><input type="radio" name="arm-modo" value="EXISTE" ${modo === 'EXISTE' ? 'checked' : ''}> Armar un producto que ya existe</label></div></div>
        <div class="arm-form">
          ${modo === 'NUEVO' ? `<label class="campo arm-ancho"><span>Nombre del producto nuevo</span><input name="nombre" value="${esc(d.nombre)}" maxlength="200" placeholder="Ej.: KIT HORNO ROTATIVO H20 CON QUEMADOR" autocomplete="off"></label>
            <label class="campo"><span>Código producto</span><input name="codigo_producto" value="${esc(d.codigo_producto)}" maxlength="40" autocomplete="off"></label>
            <label class="campo"><span>Clasificación</span><select name="clasificacion_id">${opt(cat.clas, d.clasificacion_id)}</select></label>
            <label class="campo"><span>Tipo</span><select name="tipo_producto_id">${opt(cat.tipos, d.tipo_producto_id)}</select></label>
            <label class="campo"><span>Medida</span><select name="tipo_medida_id">${opt(cat.medidas, d.tipo_medida_id)}</select></label>
            <label class="campo"><span>Presentación</span><select name="presentacion_id">${opt(cat.pres, d.presentacion_id)}</select></label>`
          : `<label class="campo arm-ancho"><span>Producto a armar</span><input name="destino" list="arm-prods" value="${esc(destino ? etq(destino) : '')}" placeholder="Código o nombre" autocomplete="off"></label><datalist id="arm-prods">${productos.filter((p) => !sel.has(p.id)).map((p) => `<option value="${esc(etq(p))}"></option>`).join('')}</datalist>`}
          <label class="campo"><span>Unidades a armar</span><input type="number" name="cantidad" step="any" min="0.0001" value="${d.cantidad}"></label>
          <label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${d.fecha}"></label>
          <label class="campo arm-ancho"><span>Observaciones</span><input name="observaciones" value="${esc(d.observaciones)}" maxlength="300" autocomplete="off"></label>
        </div>
        <div class="arm-cols">
          <div class="arm-comp"><b class="arm-sub">Componentes · ${cs.length}</b>
            <div class="pc-lineas arm-t"><table><colgroup><col class="arm-c-n"><col><col class="arm-c-q"><col class="arm-c-m"><col class="arm-c-m"><col class="arm-c-m"><col class="arm-c-m"><col class="arm-c-x"></colgroup>
              <thead><tr><th class="num">#</th><th>Producto</th><th class="num">Cant. por unidad</th><th class="num">Cant. total</th><th class="num">Existencia</th><th class="num">Costo unit.</th><th class="num">Costo total</th><th></th></tr></thead>
              <tbody>${filas || '<tr><td colspan="8" class="tk-vacio">Marca arriba los productos que forman el producto nuevo.</td></tr>'}</tbody>
              ${cs.length ? `<tfoot><tr><td colspan="6">Costo del armado · ${cant(n)} unidad(es)</td><td class="num">${m2(tot)}</td><td></td></tr><tr class="arm-cu"><td colspan="6">Costo unitario del producto armado</td><td class="num">${m2(cu)}</td><td></td></tr></tfoot>` : ''}</table></div></div>
          <div class="arm-prec"><b class="arm-sub">Precios de venta por unidad</b>
            ${tipos.length ? `<div class="pc-lineas arm-t"><table><thead><tr><th>Tipo de precio</th><th class="num" title="Suma de los precios de los componentes en ese tipo">Suma componentes</th><th class="num">Precio</th><th class="num" title="Sobre el costo unitario del armado">Margen</th></tr></thead><tbody>${tps}</tbody></table></div>
              <p class="arm-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> El precio propuesto es la suma de los precios de sus componentes; se puede corregir.</p>` : '<p class="arm-nota">La empresa no tiene tipos de precio activos en Ventas › Catálogos: solo se cargará el costo.</p>'}</div>
        </div>
        <div class="arm-pie"><ol class="arm-pasos"><li><b>1.</b> ${modo === 'NUEVO' ? 'Crea el producto' : 'Actualiza el costo del producto'} ${nombre ? `«${esc(nombre)}»` : ''}</li><li><b>2.</b> Saca ${cs.length} componente(s) de la bodega (despacho)</li><li><b>3.</b> Ingresa ${cant(n)} unidad(es) a ${m2(cu)} c/u</li><li><b>4.</b> Guarda ${tipos.length} precio(s) de venta</li></ol>
          <p class="modal-error arm-err" role="alert">${faltan.length ? `No alcanza la existencia de ${faltan.length} componente(s) en la bodega.` : ''}</p>
          ${ctx.admin ? `<button type="button" class="boton primario-sm" data-accion="armar" ${listo && !ocupado ? '' : 'disabled'}><i class="ti ti-${ocupado ? 'loader-2' : 'puzzle'}" aria-hidden="true"></i> Armar producto</button>` : ''}</div>
      </section>`;
    }
    function vistaArmados() {
      if (armados === null) return `<p class="cpr-aviso"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${AVISO_SCRIPT}</p>`;
      if (!armados.length) return '';
      const bod = (id) => bodegas.find((b) => b.id === id)?.nombre || '';
      return `<section class="arm-hist"><b class="arm-sub"><i class="ti ti-history" aria-hidden="true"></i> Armados registrados</b><div class="pc-lineas arm-t"><table>
        <thead><tr><th class="num">No.</th><th>Fecha</th><th>Producto armado</th><th>Bodega</th><th class="num">Unidades</th><th class="num">Componentes</th><th class="num">Costo unit.</th><th class="num">Costo total</th><th>Estado</th><th></th></tr></thead>
        <tbody>${armados.map((a) => `<tr class="${a.estado === 'ANULADO' ? 'arm-anul' : ''} ${ultimo === a.id ? 'arm-nuevo' : ''}" title="${esc((a.inv_armado_lineas || []).map((l) => `${cant(l.cantidad_total)} × ${prod(l.producto_id)?.nombre || l.producto_id}`).join('\n'))}${a.motivo_anulacion ? `\nAnulado: ${esc(a.motivo_anulacion)}` : ''}">
          <td class="num fuerte">${a.numero}</td><td>${fmt.fechaDia(a.fecha)}</td><td class="cx-nombre">${esc(prod(a.producto_id)?.nombre || '')}${a.producto_nuevo ? ' <span class="pc-marca aprobada">Nuevo</span>' : ''}</td><td>${esc(bod(a.bodega_id))}</td>
          <td class="num">${cant(a.cantidad)}</td><td class="num">${(a.inv_armado_lineas || []).length}</td><td class="num">${m2(a.costo_unitario)}</td><td class="num fuerte">${m2(a.costo_total)}</td>
          <td><span class="pc-marca ${a.estado === 'ANULADO' ? 'anulada' : 'aprobada'}">${a.estado === 'ANULADO' ? 'Anulado' : 'Vigente'}</span></td>
          <td>${ctx.admin && a.estado !== 'ANULADO' ? `<button type="button" class="boton secundario-sm rp-peligro" data-anular="${a.id}" title="Devuelve los componentes a la bodega y saca el producto armado"><i class="ti ti-ban" aria-hidden="true"></i> Anular</button>` : ''}</td></tr>`).join('')}</tbody></table></div></section>`;
    }
    function pintar() {
      ctx.pDet.innerHTML = `<div class="bm-form cl-clasico arm-form-g">
        <section class="arm-cat">
          <div class="arm-barra"><label class="tk-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar placeholder="Buscar producto: código, código de barras o nombre…" value="${esc(f.buscar)}" aria-label="Buscar producto"></label>
            <label class="campo arm-bod"><span>Bodega</span><select data-bodega>${bodegas.map((b) => `<option value="${b.id}" ${String(b.id) === f.bodega ? 'selected' : ''}>${b.codigo} · ${esc(b.nombre)}</option>`).join('')}</select></label>
            <label class="pc-check"><input type="checkbox" data-conex ${f.conExistencia ? 'checked' : ''}> Solo con existencia</label>
            <label class="pc-check"><input type="checkbox" data-versel ${f.verSel ? 'checked' : ''}> Solo marcados</label>
            <span class="arm-cont">${sel.size} marcado(s)</span>${sel.size ? '<button type="button" class="boton secundario-sm" data-accion="limpiar"><i class="ti ti-eraser" aria-hidden="true"></i> Limpiar</button>' : ''}</div>
          <div class="pc-lineas arm-productos"><table><colgroup><col class="arm-c-ck"><col class="arm-c-m"><col class="arm-c-cp"><col><col class="arm-c-m"><col class="arm-c-m"></colgroup>
            <thead><tr><th></th><th class="num">Código</th><th>Código producto</th><th>Nombre</th><th class="num">Existencia</th><th class="num">Costo</th></tr></thead>
            <tbody data-productos>${filasProductos()}</tbody></table></div>
        </section>
        <div data-detalle>${vistaDetalle()}</div>
        ${vistaArmados()}
      </div>`;
    }
    function repintarDetalle() { const x = ctx.pDet.querySelector('[data-detalle]'); if (x) x.innerHTML = vistaDetalle(); }
    function repintarLista() { const t = ctx.pDet.querySelector('[data-productos]'); if (t) t.innerHTML = filasProductos(); const c = ctx.pDet.querySelector('.arm-cont'); if (c) c.textContent = `${sel.size} marcado(s)`; }
    function alternar(id) { if (sel.has(id)) sel.delete(id); else { sel.set(id, 1); if (destino?.id === id) destino = null; } repintarLista(); repintarDetalle(); }

    async function armar() {
      const cs = componentes(), n = num(d.cantidad);
      if (!cs.length || !(n > 0)) return;
      const tot = r2(cs.reduce((s, x) => s + x.costo, 0)), cu = r4(tot / n);
      const nombre = modo === 'NUEVO' ? d.nombre.trim().toUpperCase() : destino?.nombre;
      const bod = bodegas.find((b) => String(b.id) === f.bodega);
      const pr = tipos.map((t) => ({ tipo_precio_id: t.id, precio: r2(precioManual[t.id] ?? sugerido(t, cs).valor) }));
      if (!confirm(`¿Armar ${cant(n)} unidad(es) de «${nombre}» en ${bod?.nombre}?\n\n1. ${modo === 'NUEVO' ? 'Se crea el producto nuevo' : 'Se actualiza el costo del producto'} (costo unitario Q ${m2(cu)})\n2. Salen de la bodega ${cs.length} componente(s) por Q ${m2(tot)}\n3. Entra el producto armado por Q ${m2(tot)}\n4. Se guardan ${pr.length} precio(s) de venta`)) return;
      ocupado = true; repintarDetalle();
      const datos = { localidad_id: ctx.sel.loc, bodega_id: Number(f.bodega), fecha: d.fecha, cantidad: n, observaciones: d.observaciones,
        ...(modo === 'NUEVO' ? { producto: { nombre: d.nombre, codigo_producto: d.codigo_producto, clasificacion_id: d.clasificacion_id, tipo_producto_id: d.tipo_producto_id, tipo_medida_id: d.tipo_medida_id, presentacion_id: d.presentacion_id } } : { producto_id: destino.id }),
        componentes: cs.map((x) => ({ producto_id: x.id, cantidad: x.cu })), precios: pr };
      const r = await sb.rpc('inv_armar_producto', { p_datos: datos });
      ocupado = false;
      if (r.error) { repintarDetalle(); const e = ctx.pDet.querySelector('.arm-err'); if (e) e.textContent = faltaScript(r.error) ? AVISO_SCRIPT : window.UI.traducirError(r.error); return; }
      const x = r.data || {};
      window.FIN.aviso(`Armado ${x.numero}: ${x.producto_nuevo ? 'producto creado, ' : ''}${x.componentes} componente(s) despachados · ingresaron ${cant(n)} unidad(es) a Q ${m2(x.costo_unitario)} c/u`);
      ultimo = x.id; sel = new Map(); destino = null; precioManual = {}; Object.assign(d, { nombre: '', codigo_producto: '', cantidad: 1, observaciones: '' });
      await cargar();
    }
    async function anular(id) {
      const a = armados.find((x) => x.id === id); if (!a) return;
      const m = prompt(`Anular el armado ${a.numero}: los componentes regresan a la bodega y sale el producto armado (el producto y sus precios se conservan).\n\nMotivo:`);
      if (!m || !m.trim()) return;
      const r = await sb.rpc('inv_anular_armado', { p_id: id, p_motivo: m.trim() });
      if (r.error) return window.FIN.aviso(faltaScript(r.error) ? AVISO_SCRIPT : window.UI.traducirError(r.error));
      window.FIN.aviso(`Armado ${a.numero} anulado`); await cargar();
    }

    cont.addEventListener('input', (e) => {
      if (e.target.matches('[data-buscar]')) { f.buscar = e.target.value; return repintarLista(); }
      const det = e.target.closest('[data-detalle]'); if (!det) return;
      if (e.target.matches('[data-cu]')) { sel.set(Number(e.target.dataset.cu), num(e.target.value)); }
      else if (e.target.matches('[data-tp]')) { precioManual[e.target.dataset.tp] = num(e.target.value); return; }
      else if (e.target.name && e.target.name in d) d[e.target.name] = e.target.value;
      else return;
      // Repinta sin perder el foco del campo que se está escribiendo.
      const n = e.target.name, cu = e.target.dataset.cu, pos = e.target.selectionStart;
      repintarDetalle();
      const el = n ? det.querySelector(`[name="${n}"]`) : det.querySelector(`[data-cu="${cu}"]`);
      if (el) { el.focus(); try { if (pos != null) el.setSelectionRange(pos, pos); } catch (er) { /* number */ } }
    });
    cont.addEventListener('change', (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { sel = new Map(); return cargar(); }
      if (e.target.matches('[data-bodega]')) { f.bodega = e.target.value; repintarLista(); return repintarDetalle(); }
      if (e.target.matches('[data-conex]')) { f.conExistencia = e.target.checked; return repintarLista(); }
      if (e.target.matches('[data-versel]')) { f.verSel = e.target.checked; return repintarLista(); }
      if (e.target.name === 'arm-modo') { modo = e.target.value; return repintarDetalle(); }
      if (e.target.name === 'destino') { const t = e.target.value.trim(); destino = productos.find((p) => etq(p) === t || p.codigo_producto === t || String(p.codigo) === t) || null; if (t && !destino) window.FIN.aviso(`No se encontró el producto «${t}»`); return repintarDetalle(); }
      if (['clasificacion_id', 'tipo_producto_id', 'tipo_medida_id', 'presentacion_id'].includes(e.target.name)) d[e.target.name] = e.target.value;
    });
    cont.addEventListener('click', (e) => {
      const tr = e.target.closest('tr[data-prod]'); if (tr) return alternar(Number(tr.dataset.prod));
      const q = e.target.closest('[data-quitar]'); if (q) { sel.delete(Number(q.dataset.quitar)); repintarLista(); return repintarDetalle(); }
      const an = e.target.closest('[data-anular]'); if (an) return anular(Number(an.dataset.anular));
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'armar' && !ocupado) return armar();
      if (a === 'limpiar') { sel = new Map(); repintarLista(); return repintarDetalle(); }
    });
    cont.addEventListener('keydown', (e) => { const tr = e.target.closest?.('tr[data-prod]'); if (tr && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); alternar(Number(tr.dataset.prod)); } });
    iniciar();
  };
})();
