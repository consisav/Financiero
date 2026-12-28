// Detalle de los valores: de cualquier total de un reporte a los registros que lo integran, y de cada registro a su documento.
//   Una fila o indicador se vuelve «abrible» con DETALLE.attr(det), donde det es la ventana o una función (puede ser
//   asíncrona, solo se ejecuta al abrirla) que devuelve:
//     { titulo, sub, columnas: [{ titulo, tipo: 'texto'|'monto'|'numero'|'porcentaje' }], filas: [{ valores, tipo, det }],
//       total: true (suma las columnas de monto) | [valores], nota, vacio, enlace: { href, texto },
//       secciones: [{ titulo, columnas, filas, total }] }
//   Cada fila puede llevar su propio «det»: se abre en la misma ventana, con botón para volver.
//   DETALLE.doc.<tipo>(id) son los detalles ya hechos: partida, venta, compra, recibo, banco, notaVenta, inventario.
(function () {
  const esc = (s) => window.UI.esc(s);
  const monto = (n) => window.BANCOS.fmt.monto(n);
  const dia = (f) => (f ? window.BANCOS.fmt.fechaDia(f) : '');
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const col = (titulo, tipo = 'texto') => ({ titulo, tipo });
  const POR_PAGINA = 300;

  // ---------- Registro de lo que se puede abrir ----------
  const dets = new Map(); let sig = 0;
  // La limpieza espera a que la pantalla termine de dibujarse: así no se pierden los que aún no están en la página.
  let limpiando = false;
  function limpiar() {
    limpiando = false;
    const vivos = new Set([...document.querySelectorAll('[data-dt]')].map((e) => e.dataset.dt));
    [...dets.keys()].slice(0, -2000).forEach((k) => { if (!vivos.has(k)) dets.delete(k); });
  }
  function guardar(det) {
    if (dets.size > 20000 && !limpiando) { limpiando = true; setTimeout(limpiar, 5000); }
    const k = String(++sig); dets.set(k, det); return k;
  }
  const attr = (det) => (det ? ` data-dt="${guardar(det)}" role="button" tabindex="0" title="Ver el detalle"` : '');

  // ---------- Ventana ----------
  let pila = [], velo = null, foco = null, turno = 0;
  function cerrar() { turno++; pila = []; velo?.remove(); velo = null; document.removeEventListener('keydown', teclas, true); if (foco?.isConnected) foco.focus(); foco = null; }
  function teclas(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return pila.length > 1 ? volver() : cerrar(); }
    if (e.key !== 'Tab' || !velo) return;
    const f = [...velo.querySelectorAll('button, a[href], [tabindex="0"]')]; if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  }
  function volver() { turno++; pila.pop(); if (!pila.length) return cerrar(); pintar(true); }
  function celda(v, c) {
    if (v === '' || v == null) return '<td></td>';
    if (typeof v === 'number') return `<td class="num${v < 0 ? ' pc-rojo' : ''}">${c.tipo === 'monto' ? monto(v) : c.tipo === 'porcentaje' ? `${(v * 100).toFixed(1)} %` : v.toLocaleString('es-GT', { maximumFractionDigits: 4 })}</td>`;
    return `<td${c.tipo && c.tipo !== 'texto' ? ' class="num"' : ''}>${esc(String(v))}</td>`;
  }
  function tabla(s, limite) {
    const cs = s.columnas, filas = s.filas || [];
    if (!filas.length) return s.titulo ? '' : `<p class="tk-vacio">${esc(s.vacio || 'No hay registros que integren este valor.')}</p>`;
    let pie = Array.isArray(s.total) ? s.total : null;
    if (s.total === true) pie = cs.map((c, i) => (c.tipo === 'monto' && c.suma !== false ? r2(filas.reduce((t, f) => t + (f.tipo ? 0 : Number(f.valores[i]) || 0), 0)) : i ? '' : `Total (${filas.filter((f) => !f.tipo).length})`));
    return `${s.titulo ? `<h4>${esc(s.titulo)}</h4>` : ''}<table><thead><tr>${cs.map((c) => `<th class="${!c.tipo || c.tipo === 'texto' ? '' : 'num'}">${esc(c.titulo)}</th>`).join('')}</tr></thead>
      <tbody>${filas.slice(0, limite).map((f) => `<tr class="${f.tipo ? 'bcd-total' : ''}"${attr(f.det)}>${cs.map((c, i) => celda(f.valores[i], c)).join('')}</tr>`).join('')}</tbody>
      ${pie ? `<tfoot><tr class="bcd-total">${cs.map((c, i) => celda(pie[i], c)).join('')}</tr></tfoot>` : ''}</table>
      ${filas.length > limite ? '<p class="bca-mas"><button type="button" class="rp-enlace" data-dt-mas>Ver más</button></p>' : ''}`;
  }
  function pintar(enfocar) {
    const n = pila[pila.length - 1], c = n.cfg;
    if (!velo) { velo = document.createElement('div'); velo.className = 'modal-velo dt-velo'; document.body.appendChild(velo); document.addEventListener('keydown', teclas, true); }
    const cuerpo = n.error ? `<p class="tk-vacio">${esc(n.error)}</p>` : !c ? '<p class="tk-vacio">Cargando el detalle…</p>'
      : (c.columnas ? tabla({ ...c, titulo: '' }, n.limite) : '') + (c.secciones || []).map((s) => tabla(s, n.limite)).join('') || `<p class="tk-vacio">${esc(c.vacio || 'No hay registros que integren este valor.')}</p>`;
    velo.innerHTML = `<div class="modal bcd dt" role="dialog" aria-modal="true" aria-label="${esc(c?.titulo || 'Detalle')}">
      <header class="modal-cab">${pila.length > 1 ? '<button type="button" class="icono-boton" data-dt-volver aria-label="Volver" title="Volver"><i class="ti ti-arrow-left" aria-hidden="true"></i></button>' : ''}
        <div class="modal-titulo"><h2>${esc(c?.titulo || 'Detalle')}</h2>${c?.sub ? `<small>${esc(c.sub)}</small>` : ''}</div>
        ${c?.enlace ? `<a class="boton secundario-sm" href="${esc(c.enlace.href)}" data-dt-ir><i class="ti ti-external-link" aria-hidden="true"></i> ${esc(c.enlace.texto || 'Abrir')}</a>` : ''}
        <button type="button" class="icono-boton" data-dt-cerrar aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header>
      <div class="bcd-cuerpo pc-lineas">${cuerpo}${c?.nota ? `<p class="bca-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> ${esc(c.nota)}</p>` : ''}</div></div>`;
    if (enfocar) velo.querySelector('[data-dt-cerrar]').focus();
  }
  async function abrir(det) {
    if (!det) return;
    if (!velo) foco = document.activeElement;
    const n = { cfg: typeof det === 'function' ? null : det, limite: POR_PAGINA }, t = ++turno;
    pila.push(n);
    if (typeof det === 'function') {
      let r; try { r = det(); } catch (e) { n.error = window.UI.traducirError(e); }
      if (r && typeof r.then === 'function') {
        pintar(true);
        try { n.cfg = await r; } catch (e) { n.error = window.UI.traducirError(e); }
        if (t !== turno || pila[pila.length - 1] !== n) return;
      } else if (r) n.cfg = r;
      if (!n.cfg && !n.error) n.cfg = { titulo: 'Detalle', filas: [] };
    }
    pintar(true);
  }
  document.addEventListener('click', (e) => {
    if (velo && (e.target === velo || e.target.closest('[data-dt-cerrar]'))) return cerrar();
    if (e.target.closest('[data-dt-volver]')) return volver();
    if (e.target.closest('[data-dt-mas]')) { pila[pila.length - 1].limite += POR_PAGINA; return pintar(); }
    if (e.target.closest('[data-dt-ir]')) return setTimeout(cerrar);
    const el = e.target.closest('[data-dt]'); if (!el) return;
    // Un control dentro de la fila (botón, enlace, casilla) hace lo suyo y no abre el detalle.
    const ctl = e.target.closest('a, button, input, select, textarea, label'); if (ctl && ctl !== el && el.contains(ctl)) return;
    if (String(window.getSelection())) return;
    abrir(dets.get(el.dataset.dt));
  });
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('[data-dt]')) { e.preventDefault(); abrir(dets.get(e.target.dataset.dt)); } });
  window.addEventListener('hashchange', () => { if (velo) cerrar(); });

  // ---------- Cuentas contables ----------
  // Detalle de una cuenta: sus subcuentas (cada una se abre) o, si es de movimiento, sus partidas.
  //   lineas: [{ c: { codigo }, p: { id, fecha, numero, mes, anio, descripcion }, concepto, debe, haber }]
  //   porCodigo: Map código → { codigo, nombre, mayor (código), nat (1 deudora, -1 acreedora) }
  //   en / antes: filtros de las líneas del período y de las que forman el saldo inicial (opcional); sub: texto del período.
  function cuenta({ codigo, lineas, porCodigo, en = () => true, antes = null, sub = '', nat }) {
    return () => {
      const c = porCodigo.get(codigo) || { codigo, nombre: '' }, n = nat || c.nat || 1;
      // Rama directa bajo la cuenta a la que pertenece un código ('' = la propia cuenta, null = no pertenece).
      const ramas = new Map();
      const rama = (k) => { if (ramas.has(k)) return ramas.get(k); let x = porCodigo.get(k), hijo = '', r = null; const vistos = new Set(); if (k === codigo) r = ''; else while (x && !vistos.has(x.codigo)) { vistos.add(x.codigo); if (x.codigo === codigo) { r = hijo; break; } hijo = x.codigo; x = x.mayor ? porCodigo.get(x.mayor) : null; } ramas.set(k, r); return r; };
      const grupos = new Map(), propias = [], previas = []; let ini = 0;
      lineas.forEach((l) => {
        if (!l.c) return; const r = rama(l.c.codigo); if (r === null) return;
        const a = !!(antes && antes(l)); if (!a && !en(l)) return;
        const d = Number(l.debe) || 0, h = Number(l.haber) || 0;
        if (r) { const g = grupos.get(r) || { ini: 0, d: 0, h: 0 }; if (a) g.ini += (d - h) * n; else { g.d += d; g.h += h; } grupos.set(r, g); } else (a ? previas : propias).push(l);
        if (a) ini += (d - h) * n;
      });
      const titulo = `${c.codigo} · ${c.nombre}`;
      const sumaL = (ls, k) => ls.reduce((s, l) => s + (Number(l[k]) || 0), 0);
      const deLineas = (ls, conIni) => {
        let s = conIni; const xs = [...ls].sort((x, y) => x.p.fecha.localeCompare(y.p.fecha) || x.p.numero - y.p.numero || (x.linea || 0) - (y.linea || 0));
        const filas = xs.map((l) => { s += ((Number(l.debe) || 0) - (Number(l.haber) || 0)) * n; return { valores: [dia(l.p.fecha), nPartida(l.p), l.concepto || l.p.descripcion || '', r2(l.debe), r2(l.haber), r2(s)], det: doc.partida(l.p.id) }; });
        return { columnas: [col('Fecha'), col('Partida'), col('Concepto'), col('Debe', 'monto'), col('Haber', 'monto'), col('Saldo', 'monto')], filas, total: ['Total', '', `${xs.length} movimiento(s)`, r2(sumaL(xs, 'debe')), r2(sumaL(xs, 'haber')), r2(s)] };
      };
      if (!grupos.size) {
        const t = deLineas(propias, r2(sumaL(previas, 'debe') - sumaL(previas, 'haber')) * n);
        if (antes && previas.length) t.filas.unshift({ valores: ['', '', 'SALDO INICIAL', '', '', r2(ini)], tipo: 'nota', det: { titulo, sub: 'Movimientos que forman el saldo inicial', ...deLineas(previas, 0) } });
        return { titulo, sub, ...t };
      }
      const hijo = (k) => cuenta({ codigo: k, lineas, porCodigo, en, antes, sub, nat: n });
      const filas = [...grupos.entries()].sort((x, y) => x[0].localeCompare(y[0])).map(([k, g]) => ({ valores: [k, porCodigo.get(k)?.nombre || '', ...(antes ? [r2(g.ini)] : []), r2(g.d), r2(g.h), r2(g.ini + (g.d - g.h) * n)], det: hijo(k) }));
      if (propias.length || previas.length) { const pi = (sumaL(previas, 'debe') - sumaL(previas, 'haber')) * n, d = sumaL(propias, 'debe'), h = sumaL(propias, 'haber'); filas.push({ valores: [codigo, 'Movimientos directos en la cuenta', ...(antes ? [r2(pi)] : []), r2(d), r2(h), r2(pi + (d - h) * n)], det: { titulo, sub, ...deLineas([...previas, ...propias], 0) } }); }
      return { titulo, sub, total: true, columnas: [col('Cuenta'), col('Nombre de la cuenta'), ...(antes ? [col('Saldo inicial', 'monto')] : []), col('Debe', 'monto'), col('Haber', 'monto'), col('Saldo', 'monto')], filas };
    };
  }

  // ---------- Documentos ----------
  const sb = () => window.FIN.sb;
  const uno = async (q) => { const { data, error } = await q.maybeSingle(); if (error) throw error; if (!data) throw new Error('El documento ya no existe o tu usuario no puede verlo.'); return data; };
  const ls = async (q) => { const { data, error } = await window.UI.todo(q); if (error) throw error; return data || []; };
  const fecha = (f) => (f ? new Date(f).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala', day: '2-digit', month: '2-digit', year: 'numeric' }) : '');
  const nPartida = (p) => `${String(p.mes).padStart(2, '0')}-${p.numero}/${p.anio}`;
  const CONTABLE = [col('Cuenta'), col('Nombre de la cuenta'), col('Concepto'), col('Debe', 'monto'), col('Haber', 'monto')];
  const contable = (xs) => ({ titulo: 'Detalle contable', columnas: CONTABLE, total: true, filas: xs.map((l) => ({ valores: [l.cuentas?.codigo || '', l.cuentas?.nombre || '', l.concepto || '', r2(l.debe), r2(l.haber)] })) });
  const lineasPartida = (id) => ls(sb().from('partida_lineas').select('id, linea, concepto, debe, haber, cuentas(codigo, nombre)').eq('partida_id', id).order('linea').order('id'));
  // Fila que lleva a la partida de un documento.
  async function polizaDe(id) {
    if (!id) return null;
    const { data: p } = await sb().from('partidas').select('id, anio, mes, numero, descripcion, total_debe, estado').eq('id', id).maybeSingle();
    return p ? { titulo: 'Póliza', columnas: [col('Partida'), col('Descripción'), col('Estado'), col('Total', 'monto')], filas: [{ valores: [nPartida(p), p.descripcion || '', p.estado, r2(p.total_debe)], det: doc.partida(p.id) }] } : null;
  }
  // Boleta de pago del banco con la que se pagó (script 695): se abre con su documento, sus proveedores y sus facturas.
  async function boletaDe(movs) {
    const ids = [...new Set(movs.filter(Boolean))]; if (!ids.length || !window.BOLETAS) return null;
    const { data } = await sb().from('banco_boletas_vista').select('id, lote, fecha, valor, cargada_en, cargada_por, paso').in('movimiento_id', ids).neq('estado', 'ANULADA');
    return data?.length ? { titulo: 'Boleta de pago del banco', columnas: [col('Lote'), col('Fecha'), col('Cargada'), col('Estado'), col('Valor', 'monto')], filas: data.map((b) => ({ valores: [b.lote, dia(b.fecha), `${window.BANCOS.fmt.fechaHora(b.cargada_en)} · ${b.cargada_por || ''}`, window.BOLETAS.PASOS.find((p) => p[0] === b.paso)?.[1] || b.paso, r2(b.valor)], det: () => { setTimeout(() => { cerrar(); window.BOLETAS.ventana(sb(), b.id); }); return { titulo: 'Boleta de pago', vacio: 'Abriendo la boleta…' }; } })) } : null;
  }
  const juntar = (...xs) => xs.filter((s) => s && s.filas.length);
  const doc = {
    partida: (id) => async () => {
      const [p, l] = await Promise.all([uno(sb().from('partidas').select('id, anio, mes, numero, fecha, descripcion, estado, aprobada').eq('id', id)), lineasPartida(id)]);
      const c = contable(l); delete c.titulo;
      return { titulo: `Partida ${nPartida(p)}`, sub: `${fecha(p.fecha)} · ${p.descripcion || ''}${p.estado === 'ANULADA' ? ' · ANULADA' : ''}`, ...c, enlace: { href: `#/contabilidad/partidas-contables/${p.id}`, texto: 'Abrir la partida' } };
    },
    venta: (id) => async () => {
      const [f, l, p, n] = await Promise.all([uno(sb().from('facturas_venta').select('id, numero, serie, numero_dte, fecha_emision, nombre, estado, total, saldo, partida_id').eq('id', id)),
        ls(sb().from('factura_venta_lineas').select('id, linea, descripcion, cantidad, precio, total').eq('factura_id', id).order('linea').order('id')),
        ls(sb().from('factura_venta_pagos').select('id, fecha, forma, documento, banco, valor, recibo_id').eq('factura_id', id).order('fecha').order('id')),
        ls(sb().from('notas_venta').select('id, numero, tipo, fecha_emision, valor, estado').eq('factura_id', id).order('id'))]);
      return { titulo: `Factura ${[f.serie, f.numero_dte || f.numero].filter(Boolean).join('-')}`, sub: `${fecha(f.fecha_emision)} · ${f.nombre || ''} · Total ${monto(f.total)} · Saldo ${monto(f.saldo)}${f.estado === 'ANULADA' ? ' · ANULADA' : ''}`,
        enlace: { href: `#/facturacion/facturas-ventas/${f.id}`, texto: 'Abrir la factura' },
        secciones: juntar({ titulo: 'Productos y servicios', columnas: [col('Descripción'), col('Cantidad', 'numero'), col('Precio', 'numero'), col('Total', 'monto')], total: true, filas: l.map((x) => ({ valores: [x.descripcion || '', Number(x.cantidad), Number(x.precio), r2(x.total)] })) },
          { titulo: 'Pagos', columnas: [col('Fecha'), col('Forma'), col('Documento'), col('Banco'), col('Valor', 'monto')], total: true, filas: p.map((x) => ({ valores: [dia(x.fecha), x.forma || '', x.documento || '', x.banco || '', r2(x.valor)], det: x.recibo_id ? doc.recibo(x.recibo_id) : null })) },
          { titulo: 'Notas', columnas: [col('Número'), col('Tipo'), col('Fecha'), col('Estado'), col('Valor', 'monto')], filas: n.map((x) => ({ valores: [String(x.numero ?? ''), x.tipo, fecha(x.fecha_emision), x.estado, r2(x.valor)], det: doc.notaVenta(x.id) })) },
          await polizaDe(f.partida_id)) };
    },
    compra: (id) => async () => {
      const [f, l, k, b] = await Promise.all([uno(sb().from('compras').select('id, numero, serie, documento, fecha_documento, proveedor_nombre, descripcion, valor_total, estado, partida_id').eq('id', id)),
        ls(sb().from('compra_articulos').select('id, linea, cantidad, costo_unitario, costo_total, productos(codigo_producto, nombre)').eq('compra_id', id).order('linea').order('id')),
        ls(sb().from('compra_lineas').select('id, linea, debe, haber, cuentas(codigo, nombre)').eq('compra_id', id).order('linea').order('id')),
        ls(sb().from('compra_documentos_banco').select('id, valor, movimiento_id, movimientos_bancarios(tipo, folio, numero_documento, fecha, estado)').eq('compra_id', id).order('id'))]);
      // También los pagos hechos en este sistema (notas de débito, boletas de pago, transferencias y cheques).
      const pg = await ls(sb().from('movimiento_documentos').select('id, abono, movimiento_id, movimientos_bancarios(tipo, folio, numero_documento, fecha, estado)').eq('compra_id', id).order('id'));
      const yaEsta = new Set(b.map((x) => x.movimiento_id)); b.push(...pg.filter((x) => !yaEsta.has(x.movimiento_id)).map((x) => ({ ...x, valor: x.abono })));
      const bol = await boletaDe(b.map((x) => x.movimiento_id));
      return { titulo: `Compra ${f.numero} · ${[f.serie, f.documento].filter(Boolean).join('-')}`, sub: `${dia(f.fecha_documento)} · ${f.proveedor_nombre || ''} · Total ${monto(f.valor_total)}${f.estado !== 'ACTIVA' ? ` · ${f.estado}` : ''}${f.descripcion ? ` · ${f.descripcion}` : ''}`,
        secciones: juntar({ titulo: 'Artículos', columnas: [col('Código'), col('Producto'), col('Cantidad', 'numero'), col('Costo', 'numero'), col('Total', 'monto')], total: true, filas: l.map((x) => ({ valores: [x.productos?.codigo_producto || '', x.productos?.nombre || '', Number(x.cantidad), Number(x.costo_unitario), r2(x.costo_total)] })) },
          { titulo: 'Pagos', columnas: [col('Tipo'), col('Documento'), col('Fecha'), col('Valor', 'monto')], total: true, filas: b.filter((x) => x.movimientos_bancarios?.estado !== 'ANULADO').map((x) => ({ valores: [TIPOS_BANCO[x.movimientos_bancarios?.tipo] || 'Documento', x.movimientos_bancarios?.numero_documento || '', dia(x.movimientos_bancarios?.fecha), r2(x.valor)], det: x.movimiento_id ? doc.banco(x.movimiento_id) : null })) },
          bol, contable(k), await polizaDe(f.partida_id)) };
    },
    recibo: (id) => async () => {
      const [f, p, b] = await Promise.all([uno(sb().from('recibos_venta').select('id, numero, serie, recibo_fisico, fecha, nombre, valor, estado, descripcion').eq('id', id)),
        ls(sb().from('factura_venta_pagos').select('id, factura_id, valor, facturas_venta(numero, serie, numero_dte, fecha_emision, total)').eq('recibo_id', id).order('id')),
        ls(sb().from('recibo_venta_documentos').select('id, tipo, numero, fecha, valor, movimiento_id').eq('recibo_id', id).order('linea'))]);
      return { titulo: `Recibo ${[f.serie, f.recibo_fisico || f.numero].filter(Boolean).join('-')}`, sub: `${dia(f.fecha)} · ${f.nombre || ''} · Valor ${monto(f.valor)}${f.estado === 'ANULADO' ? ' · ANULADO' : ''}`, vacio: 'El recibo no tiene facturas ni documentos ligados.',
        secciones: juntar({ titulo: 'Facturas que paga', columnas: [col('Factura'), col('Fecha'), col('Total factura', 'monto'), col('Abono', 'monto')], filas: p.map((x) => ({ valores: [[x.facturas_venta?.serie, x.facturas_venta?.numero_dte || x.facturas_venta?.numero].filter(Boolean).join('-'), fecha(x.facturas_venta?.fecha_emision), r2(x.facturas_venta?.total), r2(x.valor)], det: doc.venta(x.factura_id) })) },
          { titulo: 'Forma de pago', columnas: [col('Tipo'), col('Documento'), col('Fecha'), col('Valor', 'monto')], total: true, filas: b.map((x) => ({ valores: [x.tipo, x.numero || '', dia(x.fecha), r2(x.valor)], det: x.movimiento_id ? doc.banco(x.movimiento_id) : null })) }) };
    },
    banco: (id) => async () => {
      const [m, l, c, r] = await Promise.all([uno(sb().from('movimientos_bancarios').select('id, tipo, folio, numero_documento, fecha, tercero_nombre, deposito_por, descripcion, valor_ml, estado, partida_id').eq('id', id)),
        ls(sb().from('movimiento_lineas').select('id, linea, debe, haber, cuentas(codigo, nombre)').eq('movimiento_id', id).order('linea').order('id')),
        ls(sb().from('compra_documentos_banco').select('id, valor, compras(id, numero, serie, documento, fecha_documento, proveedor_nombre)').eq('movimiento_id', id).order('id')),
        ls(sb().from('recibo_venta_documentos').select('id, valor, recibos_venta(id, numero, serie, recibo_fisico, fecha, nombre, estado)').eq('movimiento_id', id).order('id'))]);
      const pg = await ls(sb().from('movimiento_documentos').select('id, serie, numero, fecha, nombre, abono, compra_id, compras(numero, serie, documento, fecha_documento, proveedor_nombre)').eq('movimiento_id', id).order('id')), yaEsta = new Set(c.map((x) => x.compras?.id));
      const docs = pg.filter((x) => Number(x.abono) && !(x.compra_id && yaEsta.has(x.compra_id))), bol = await boletaDe([m.id]);
      return { titulo: `${TIPOS_BANCO[m.tipo] || m.tipo} ${m.numero_documento || ''} · folio ${m.folio}`, sub: `${dia(m.fecha)} · ${m.tercero_nombre || m.deposito_por || ''} · Q ${monto(m.valor_ml)}${m.estado === 'ANULADO' ? ' · ANULADO' : ''}${m.descripcion ? ` · ${m.descripcion}` : ''}`,
        secciones: juntar({ titulo: 'Compras que paga', columnas: [col('Compra'), col('Documento'), col('Fecha'), col('Proveedor'), col('Valor', 'monto')], total: true, filas: c.filter((x) => x.compras).map((x) => ({ valores: [String(x.compras.numero), [x.compras.serie, x.compras.documento].filter(Boolean).join('-'), dia(x.compras.fecha_documento), x.compras.proveedor_nombre || '', r2(x.valor)], det: doc.compra(x.compras.id) })) },
          { titulo: 'Recibos', columnas: [col('Recibo'), col('Fecha'), col('Cliente'), col('Valor', 'monto')], total: true, filas: r.filter((x) => x.recibos_venta && x.recibos_venta.estado !== 'ANULADO').map((x) => ({ valores: [[x.recibos_venta.serie, x.recibos_venta.recibo_fisico || x.recibos_venta.numero].filter(Boolean).join('-'), dia(x.recibos_venta.fecha), x.recibos_venta.nombre || '', r2(x.valor)], det: doc.recibo(x.recibos_venta.id) })) },
          { titulo: 'Documentos que paga', columnas: [col('Documento'), col('Fecha'), col('Nombre'), col('Abono', 'monto')], total: true, filas: docs.map((x) => ({ valores: [x.compras ? [x.compras.serie, x.compras.documento].filter(Boolean).join('-') || `Compra ${x.compras.numero}` : [x.serie, x.numero].filter(Boolean).join('-'), dia(x.compras?.fecha_documento || x.fecha), x.compras?.proveedor_nombre || x.nombre || '', r2(x.abono)], det: x.compra_id ? doc.compra(x.compra_id) : null })) },
          bol, contable(l), await polizaDe(m.partida_id)) };
    },
    notaVenta: (id) => async () => {
      const [n, l] = await Promise.all([uno(sb().from('notas_venta').select('id, numero, tipo, fecha_emision, nombre, motivo, valor, estado').eq('id', id)), ls(sb().from('nota_venta_lineas').select('id, linea, descripcion, cantidad, precio, total').eq('nota_id', id).order('linea').order('id'))]);
      return { titulo: `Nota ${n.numero ?? ''} · ${n.tipo}`, sub: `${fecha(n.fecha_emision)} · ${n.nombre || ''} · ${monto(n.valor)}${n.motivo ? ` · ${n.motivo}` : ''}`, columnas: [col('Descripción'), col('Cantidad', 'numero'), col('Precio', 'numero'), col('Total', 'monto')], total: true, vacio: 'La nota no tiene líneas de productos.', filas: l.map((x) => ({ valores: [x.descripcion || '', Number(x.cantidad), Number(x.precio), r2(x.total)] })) };
    },
    inventario: (id) => async () => {
      const [d, l] = await Promise.all([uno(sb().from('documentos_inventario').select('id, tipo, numero, fecha, descripcion, estado').eq('id', id)), ls(sb().from('documento_inventario_lineas').select('id, linea, lote, cantidad, costo_unitario, costo_total, productos(codigo_producto, nombre)').eq('documento_id', id).order('linea').order('id'))]);
      return { titulo: `${d.tipo} No. ${d.numero}`, sub: `${fecha(d.fecha)}${d.descripcion ? ` · ${d.descripcion}` : ''}${d.estado === 'ANULADO' ? ' · ANULADO' : ''}`, columnas: [col('Código'), col('Producto'), col('Lote'), col('Cantidad', 'numero'), col('Costo', 'numero'), col('Total', 'monto')], total: true, filas: l.map((x) => ({ valores: [x.productos?.codigo_producto || '', x.productos?.nombre || '', x.lote || '', Number(x.cantidad), Number(x.costo_unitario), r2(x.costo_total)] })) };
    }
  };
  const TIPOS_BANCO = { DEPOSITO: 'Depósito', NOTA_CREDITO: 'Nota de crédito', NOTA_DEBITO: 'Nota de débito', CHEQUE: 'Cheque' };

  window.DETALLE = { attr, abrir, cerrar, col, r2, doc, cuenta, contable, lineasPartida, nPartida };
})();
