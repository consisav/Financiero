// Compras › Órdenes de compra › Recepción de mercadería (script 772): la mesa de la bodega.
//   Por recibir: órdenes autorizadas con saldo. «Recibir» abre el conteo: cantidad que llegó, lote y vencimiento, y lo que no se acepta
//   con su motivo. Se puede contar con el lector de código de barras.
//   Recepciones: lo recibido en el período; aplicar, revertir o anular cada ingreso (los mismos de Órdenes de compra).
//   Reclamos: lo que no se aceptó, hasta que el proveedor lo repone o lo acredita (Notas de crédito de proveedores).
(function () {
  const { esc, traducirError } = window.UI, { montar, fmt } = window.BANCOS, N = window.NOM, { op, campo, lista, ico, sumar, dato } = window.NOM_TAREAS, L = window.LECTOR;
  const { num, sum, col, kpi, botonesExp, exportar } = N, G = window.GRAFICAS;
  window.PANTALLAS = window.PANTALLAS || {};
  const TIPOS = [['FALTANTE', 'Faltante'], ['DAÑADO', 'Dañado'], ['VENCIDO', 'Producto vencido'], ['PRODUCTO EQUIVOCADO', 'Producto equivocado'], ['OTRO', 'Otro']], tipoTxt = (k) => TIPOS.find(([x]) => x === k)?.[1] || k;
  const CLS = { APLICADO: 'aprobada', VIGENTE: 'pendiente', ANULADO: 'anulada', PENDIENTE: 'pendiente', ACREDITADA: 'aprobada', REPUESTA: 'aprobada', DESCARTADA: 'anulada' }, ROT = { VIGENTE: 'Sin aplicar', APLICADO: 'Aplicada', ANULADO: 'Anulada', PENDIENTE: 'Pendiente', ACREDITADA: 'Acreditado', REPUESTA: 'Repuesto', DESCARTADA: 'Descartado' };
  const marca = (e) => `<span class="pc-marca ${CLS[e]}">${ROT[e]}</span>`, uds = (v) => num(v).toLocaleString('es-GT', { maximumFractionDigits: 3 }), quet = (v) => `Q ${fmt.monto(v)}`;
  const plano = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
  const falta = (e) => (/com_(rec|nc|dif)_/.test(e?.message || '') && /find|exist|schema/.test(e?.message || '') ? 'Falta instalar el script 772 (Recepción y notas de proveedores) en Supabase.' : traducirError(e));
  const boton = (a, t, i, cls = 'secundario-sm', mas = '') => `<button type="button" class="boton ${cls}" data-accion="${a}" ${mas}>${ico(i)} ${t}</button>`;
  const TOPE = 200;
  // Tabla con las primeras filas; el resto se agrega con un botón. El PDF y el Excel siempre las traen todas.
  const tabla = (cs, filas, vacio, tope = TOPE) => `<div class="pc-lineas cx-tabla iv-tabla pr-tabla nm-tabla nt-tabla cr-t"><table><thead><tr>${cs.map((c) => `<th${c[1] ? ' class="num"' : ''}>${c[0]}</th>`).join('')}</tr></thead><tbody>${filas.slice(0, tope).join('') || `<tr><td colspan="${cs.length}" class="tk-vacio">${vacio}</td></tr>`}</tbody></table>${filas.length > tope ? `<p class="cr-mas">${boton('mas', `Ver más (${filas.length - tope})`, 'ti-chevron-down')}</p>` : ''}</div>`;
  // Ventana con su pie de acciones; se cierra con Escape o fuera de ella.
  function ventana(titulo, sub, cuerpo, pie, clase = '') {
    const v = document.createElement('div'), antes = document.activeElement; v.className = 'modal-velo';
    v.innerHTML = `<form class="modal cr-modal ${clase}" role="dialog" aria-modal="true" aria-label="${esc(titulo)}"><header class="modal-cab"><div class="modal-titulo"><h2>${esc(titulo)}</h2>${sub ? `<small>${esc(sub)}</small>` : ''}</div><button type="button" class="icono-boton" data-c aria-label="Cerrar">${ico('ti-x')}</button></header><div class="cr-cuerpo">${cuerpo}</div><p class="modal-error" role="alert"></p><footer class="modal-pie">${pie}</footer></form>`;
    v.cerrar = () => { v.remove(); antes?.focus?.({ preventScroll: true }); }; v.error = (e) => { v.querySelector('.modal-error').textContent = typeof e === 'string' ? e : falta(e); };
    v.addEventListener('click', (e) => { if (e.target.closest('[data-c]')) v.cerrar(); }); v.addEventListener('keydown', (e) => { if (e.key === 'Escape') v.cerrar(); });
    document.body.append(v); (v.querySelector('.cr-cuerpo :is(input, select):not([type=hidden])') || v.querySelector('footer button')).focus(); return v;
  }
  window.COMPRAS_REC = { TIPOS, tipoTxt, marca, uds, quet, plano, falta, boton, tabla, ventana, TOPE };

  window.PANTALLAS['recepcion-de-mercaderia'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Recepción de mercadería', icono: 'ti-truck-delivery', clase: 'bk-movimientos bm-solo cx-rep nm-marcaje nt-pant cr-pant', grupo: 'Compras · Órdenes de compra' }), { sb } = ctx;
    const pv = window.PROV.usar(ctx, cont, () => { if (!orden) pintar(); }), h = fmt.hoy(), f = { desde: `${h.slice(0, 7)}-01`, hasta: h, q: '', estado: '' };
    let tab = 'ordenes', O = null, H = null, cfg = null, turno = 0, tope = TOPE, guardando = false;
    let orden = null, prods = [], filas = [], cab = {}, foco = 0; const enCola = L.cola();   // conteo en curso
    const TABS = [['ordenes', 'Por recibir', 'ti-truck-delivery'], ['ingresos', 'Recepciones', 'ti-package-import'], ['reclamos', 'Reclamos a proveedores', 'ti-alert-triangle']];
    const pasaQ = (...t) => { const q = plano(f.q.trim()); return !q || plano(t.join(' ')).includes(q); };
    const contado = () => filas.some((r) => num(r.cantidad) || num(r.rechazo)), dejar = () => !orden || !contado() || confirm('El conteo de esta orden no se ha guardado. ¿Salir sin guardarlo?');

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      const mio = ++turno, loc = ctx.sel.loc; orden = null; filtros(); if (!loc) { ctx.pDet.innerHTML = '<p class="vacio">Elige la empresa.</p>'; return; } ctx.pDet.innerHTML = '<p class="vacio">Cargando…</p>';
      try {
        if (f.desde > f.hasta) f.hasta = f.desde;
        const [o, x] = await Promise.all([dato(sb.rpc('com_rec_ordenes', { p_localidad: loc })), dato(sb.rpc('com_rec_historial', { p_localidad: loc, p_desde: f.desde, p_hasta: f.hasta }))]); if (mio !== turno || !cont.isConnected) return; O = o; H = x;
      } catch (e) { if (mio === turno) { O = null; ctx.pDet.innerHTML = `<p class="vacio">${esc(falta(e))}</p>`; } return; }
      pintar();
    }
    function filtros() {
      if (orden) return ctx.filtros('', `${boton('volver', 'Volver a las órdenes', 'ti-arrow-left')}${boton('hoja', 'Hoja de conteo', 'ti-printer')}${ctx.admin && orden.estado === 'RECIBIDA PARCIAL' ? boton('cerrar-saldo', 'Cerrar saldo', 'ti-lock') : ''}${window.ETIQUETAS.boton()}`);
      ctx.filtros(`${tab === 'ordenes' ? '' : `${campo('Desde', `<input type="date" name="desde" value="${f.desde}" max="${h}" required>`)}${campo('Hasta', `<input type="date" name="hasta" value="${f.hasta}" max="${h}" required>`)}${lista('Estado', 'estado', (tab === 'ingresos' ? ['VIGENTE', 'APLICADO', 'ANULADO'] : ['PENDIENTE', 'ACREDITADA', 'REPUESTA', 'DESCARTADA']).map((k) => [k, ROT[k]]), f.estado)}`}${campo('Buscar', `<input type="search" name="q" value="${esc(f.q)}" placeholder="Orden o producto">`)}`, `${boton('actualizar', 'Actualizar', 'ti-refresh')}${window.ETIQUETAS.boton()}${botonesExp}`);
    }
    const ords = () => O.ordenes.filter((o) => pv.pasa(o) && pasaQ(o.numero, o.folio, o.proveedor, o.bodega, o.observaciones));
    const ings = () => H.ingresos.filter((i) => pv.pasa(i) && (!f.estado || i.estado === f.estado) && pasaQ(i.numero, i.orden, i.proveedor, i.documento, ...i.lineas.map((l) => `${l.codigo} ${l.nombre} ${l.lote || ''}`)));
    const recl = () => H.reclamos.filter((d) => pv.pasa(d) && (!f.estado || d.estado === f.estado) && pasaQ(d.orden, d.ingreso, d.proveedor, d.documento, d.codigo, d.producto, d.observacion));
    const uIng = (i) => sum(i.lineas.map((l) => num(l.cantidad))), vIng = (i) => sum(i.lineas.map((l) => num(l.cantidad) * num(l.costo)));
    const diasTxt = (o) => (o.entrega ? (o.dias > 0 ? `${o.dias} de atraso` : o.dias ? `En ${-o.dias} día(s)` : 'Hoy') : `${o.dias} desde la orden`);
    const avance = (o) => { const p = num(o.aprobado) ? num(o.recibido) / num(o.aprobado) * 100 : 0; return `<span class="nt-p"><i style="--v:${p}%;--c:${G.COLORES.VERDE}"></i><b>${Math.round(p)} %</b></span>`; };
    const parametros = (mas = []) => [`Empresa: ${ctx.localidad(ctx.sel.loc)?.codigo} · ${ctx.localidad(ctx.sel.loc)?.nombre_comercial}`, ...pv.par(), ...mas, ...(f.q ? [`Buscar: ${f.q}`] : [])], base = (o) => ({ orgId: ctx.sel.org, locId: ctx.sel.loc, firmas: ['Recibió', 'Revisó'], vacio: 'Sin información con esos parámetros.', ...o });
    const rango = () => [`Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`, ...(f.estado ? [`Estado: ${ROT[f.estado]}`] : [])];

    function pintar() {
      if (!O) return; if (orden) return pintarConteo();
      const pend = H.reclamos.filter((d) => d.estado === 'PENDIENTE' && pv.pasa(d)).length, xs = tab === 'ordenes' ? vOrdenes() : tab === 'ingresos' ? vIngresos() : vReclamos();
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico nm-cuerpo"><nav class="cre-tabs" role="tablist">${TABS.map(([k, t, i]) => `<button type="button" role="tab" data-tab="${k}" class="${k === tab ? 'activa' : ''}" aria-selected="${k === tab}">${ico(i)} ${t} (${k === 'ordenes' ? O.ordenes.filter(pv.pasa).length : k === 'ingresos' ? H.ingresos.filter(pv.pasa).length : pend})</button>`).join('')}</nav>${xs}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    function vOrdenes() {
      const xs = ords(), v = (o) => num(o.valor) * num(o.cambio);
      cfg = base({ titulo: 'Órdenes por recibir', hoja: 'Por recibir', archivo: 'ordenes_por_recibir', parametros: parametros([`Al ${fmt.fechaDia(O.dia)}`]),
        columnas: [col('Orden', 'texto', 18), col('Fecha', 'texto', 11), col('Entrega', 'texto', 11), col('Días', 'numero', 7), col('Proveedor', 'texto', 34), col('Bodega', 'texto', 22), col('Productos', 'numero', 10), col('Unidades aprobadas', 'numero', 12), col('Unidades recibidas', 'numero', 12), col('Unidades por recibir', 'numero', 12), col('Por recibir en Q', 'monto', 15)],
        filas: [...xs.map((o) => ({ valores: [o.numero || String(o.folio), fmt.fechaDia(o.fecha), o.entrega ? fmt.fechaDia(o.entrega) : '', o.dias, o.proveedor, o.bodega, o.por_recibir, num(o.aprobado), num(o.recibido), num(o.saldo), v(o)] })), ...(xs.length ? [{ valores: ['Total', '', '', '', `${xs.length} orden(es)`, '', sum(xs.map((o) => o.por_recibir)), sum(xs.map((o) => num(o.aprobado))), sum(xs.map((o) => num(o.recibido))), sum(xs.map((o) => num(o.saldo))), sum(xs.map(v))], tipo: 'total' }] : [])] });
      return `<div class="ec-kpis">${kpi('Órdenes por recibir', xs.length, 'ec-fin')}${kpi('Recibidas en parte', xs.filter((o) => o.estado === 'RECIBIDA PARCIAL').length)}${kpi('Productos por recibir', sum(xs.map((o) => o.por_recibir)).toLocaleString('es-GT'))}${kpi('Unidades por recibir', uds(sum(xs.map((o) => num(o.saldo)))))}${kpi('Valor por recibir', quet(sum(xs.map(v))), 'ec-fin')}${kpi('Más de 30 días', xs.filter((o) => o.dias > 30).length, xs.some((o) => o.dias > 30) ? 'ec-alerta' : '')}${kpi('Conteos sin aplicar', sum(xs.map((o) => o.sin_aplicar)), xs.some((o) => o.sin_aplicar) ? 'ec-alerta' : '')}</div>
        ${tabla([['Orden'], ['Proveedor'], ['Bodega'], ['Días', 1], ['Productos', 1], ['Recibido'], ['Por recibir', 1], ['Valor', 1], ['']], xs.map((o) => `<tr><td><b>${esc(o.numero || String(o.folio))}</b><small>${fmt.fechaDia(o.fecha)}</small></td><td class="nt-largo"><span class="notranslate">${esc(o.proveedor)}</span>${o.observaciones ? `<small class="notranslate">${esc(o.observaciones)}</small>` : ''}</td><td>${esc(o.bodega)}</td><td class="num">${diasTxt(o)}</td><td class="num">${o.por_recibir}</td><td>${avance(o)}</td><td class="num">${uds(o.saldo)}</td><td class="num">${esc(o.simbolo)} ${fmt.monto(o.valor)}</td><td class="nm-acc">${o.sin_aplicar ? '<span class="pc-marca pendiente">Conteo sin aplicar</span> ' : ''}${ctx.admin ? `<button type="button" class="boton primario-sm" data-recibir="${o.id}">${ico('ti-package-import')} Recibir</button>` : ''}</td></tr>`), O.ordenes.length ? 'No hay órdenes con esos filtros.' : 'No hay órdenes autorizadas por recibir en esta empresa.', tope)}`;
    }
    function vIngresos() {
      const xs = ings(), si = xs.filter((i) => i.estado !== 'ANULADO'), v = (i) => vIng(i) * num(i.cambio), g = new Map(); si.forEach((i) => g.set(i.proveedor, (g.get(i.proveedor) || 0) + v(i)));
      cfg = base({ titulo: 'Recepciones de mercadería', hoja: 'Recepciones', archivo: 'recepciones', parametros: parametros(rango()),
        columnas: [col('Ingreso', 'texto', 9), col('Fecha', 'texto', 11), col('Orden', 'texto', 17), col('Proveedor', 'texto', 32), col('Documento', 'texto', 16), col('Código', 'texto', 13), col('Producto', 'texto', 40), col('Lote', 'texto', 12), col('Vence', 'texto', 11), col('Cantidad', 'numero', 11), col('Valor en Q', 'monto', 14), col('Estado', 'texto', 12)],
        filas: [...xs.flatMap((i) => i.lineas.map((l) => ({ valores: [String(i.numero), fmt.fechaDia(i.fecha), i.orden, i.proveedor, i.documento, l.codigo, l.nombre, l.lote || '', l.vence ? fmt.fechaDia(l.vence) : '', num(l.cantidad), num(l.cantidad) * num(l.costo) * num(i.cambio), ROT[i.estado]] }))), ...(xs.length ? [{ valores: ['Total', '', '', `${si.length} recepción(es) sin las anuladas`, '', '', '', '', '', sum(si.map(uIng)), sum(si.map(v)), ''], tipo: 'total' }] : [])],
        graficas: g.size ? [G.barras('Recibido por proveedor (Q)', [...g].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([etiqueta, valor]) => ({ etiqueta, valor, texto: quet(valor) })))] : [] });
      return `<div class="ec-kpis">${kpi('Recepciones', si.length, 'ec-fin')}${kpi('Sin aplicar', si.filter((i) => i.estado === 'VIGENTE').length, si.some((i) => i.estado === 'VIGENTE') ? 'ec-alerta' : '')}${kpi('Productos', sum(si.map((i) => i.lineas.length)))}${kpi('Unidades', uds(sum(si.map(uIng))))}${kpi('Valor de lo recibido', quet(sum(si.map(v))), 'ec-fin')}${kpi('Sin factura de compra', si.filter((i) => i.estado === 'APLICADO' && !i.compra).length)}</div>
        ${tabla([['Ingreso'], ['Orden'], ['Proveedor'], ['Bodega'], ['Documento'], ['Productos', 1], ['Unidades', 1], ['Valor', 1], ['Estado'], ['']], xs.map((i) => `<tr><td><b>${i.numero}</b><small>${fmt.fechaDia(i.fecha)}</small></td><td>${esc(i.orden || '')}</td><td class="nt-largo notranslate">${esc(i.proveedor)}</td><td>${esc(i.bodega)}</td><td>${esc(i.documento)}</td><td class="num">${i.lineas.length}</td><td class="num">${uds(uIng(i))}</td><td class="num">${esc(i.simbolo)} ${fmt.monto(vIng(i))}</td><td>${marca(i.estado)}</td><td class="nm-acc"><button type="button" class="boton secundario-sm" data-ingreso="${i.id}">${ico('ti-list-details')} Detalle</button></td></tr>`), 'No hay recepciones en ese período.', tope)}`;
    }
    function vReclamos() {
      const xs = recl(), p = xs.filter((d) => d.estado === 'PENDIENTE'), v = (d) => num(d.valor) * num(d.cambio), g = TIPOS.map(([k, t]) => ({ etiqueta: t, valor: sum(xs.filter((d) => d.tipo === k).map(v)) })).filter((x) => x.valor);
      cfg = base({ titulo: 'Reclamos a proveedores', hoja: 'Reclamos', archivo: 'reclamos_a_proveedores', parametros: parametros(rango()),
        columnas: [col('Fecha', 'texto', 11), col('Proveedor', 'texto', 32), col('Orden', 'texto', 17), col('Ingreso', 'texto', 9), col('Documento', 'texto', 16), col('Código', 'texto', 13), col('Producto', 'texto', 38), col('Motivo', 'texto', 18), col('Cantidad', 'numero', 10), col('Valor en Q', 'monto', 13), col('Estado', 'texto', 12), col('Observación', 'texto', 34)],
        filas: [...xs.map((d) => ({ valores: [fmt.fechaDia(d.fecha), d.proveedor, d.orden, d.ingreso ? String(d.ingreso) : '', d.documento, d.codigo, d.producto, tipoTxt(d.tipo), num(d.cantidad), v(d), ROT[d.estado], [d.observacion, d.motivo].filter(Boolean).join(' · ')] })), ...(xs.length ? [{ valores: ['Total', `${xs.length} reclamo(s)`, '', '', '', '', '', '', sum(xs.map((d) => num(d.cantidad))), sum(xs.map(v)), '', ''], tipo: 'total' }] : [])], graficas: g.length ? [G.barras('Valor reclamado por motivo (Q)', g.map((x) => ({ ...x, texto: quet(x.valor) })), G.COLORES.NARANJA)] : [] });
      return `<div class="ec-kpis">${kpi('Pendientes', p.length, p.length ? 'ec-alerta' : '')}${kpi('Valor pendiente', quet(sum(p.map(v))), 'ec-fin')}${kpi('Acreditados', xs.filter((d) => d.estado === 'ACREDITADA').length)}${kpi('Con reposición', xs.filter((d) => d.estado === 'REPUESTA').length)}${kpi('Descartados', xs.filter((d) => d.estado === 'DESCARTADA').length)}</div>
        ${tabla([['Fecha'], ['Producto'], ['Motivo'], ['Cantidad', 1], ['Valor', 1], ['Proveedor'], ['Orden'], ['Estado'], ['']], xs.map((d) => `<tr><td>${fmt.fechaDia(d.fecha)}</td><td class="nt-largo"><b class="notranslate">${esc(d.producto)}</b><small>${esc(d.codigo)}</small></td><td>${tipoTxt(d.tipo)}${d.observacion ? `<small class="notranslate">${esc(d.observacion)}</small>` : ''}</td><td class="num">${uds(d.cantidad)}</td><td class="num">${esc(d.simbolo)} ${fmt.monto(d.valor)}</td><td class="nt-largo notranslate">${esc(d.proveedor)}</td><td>${esc(d.orden || '')}<small>${[d.ingreso ? `<span>Ingreso No. ${d.ingreso}</span>` : "", esc(d.documento)].filter(Boolean).join(" · ")}</small></td><td>${marca(d.estado)}${d.motivo ? `<small>${esc(d.motivo)}</small>` : ''}</td><td class="nm-acc">${!ctx.admin ? '' : d.estado === 'PENDIENTE' ? `<button type="button" class="boton secundario-sm" data-cerrar="REPUESTA" data-id="${d.id}">${ico('ti-check')} Repuesto</button> <button type="button" class="boton secundario-sm" data-cerrar="DESCARTADA" data-id="${d.id}">${ico('ti-x')} Descartar</button>` : d.estado === 'ACREDITADA' ? '' : `<button type="button" class="boton secundario-sm" data-cerrar="PENDIENTE" data-id="${d.id}">${ico('ti-arrow-back-up')} Reabrir</button>`}</td></tr>`), 'No hay reclamos en ese período.', tope)}`;
    }

    // ---------- Conteo de una orden ----------
    const nueva = (p) => ({ p, cantidad: '', lote: '', vence: '', fabricacion: '', rechazo: '', tipo: '', observacion: '' }), libre = (p) => Math.max(0, num(p.saldo) - num(p.contado)), acepta = (p) => sum(filas.filter((r) => r.p === p).map((r) => num(r.cantidad)));
    async function abrir(id) {
      const o = O.ordenes.find((x) => x.id === id); if (!o) return;
      try { const xs = await dato(sb.rpc('com_rec_orden', { p_orden: id })); if (!cont.isConnected) return; prods = xs.filter((p) => num(p.saldo) > 0); } catch (e) { return window.FIN.aviso(falta(e)); }
      orden = o; filas = prods.map(nueva); foco = 0; cab = { fecha: h, serie: '', documento: '', fecha_documento: '', observaciones: '' }; filtros(); pintarConteo(); L.enfocar(cont);
    }
    const entrada = (r, i, n, mas = '') => `<input name="${n}" data-i="${i}" value="${esc(String(r[n] ?? ''))}" ${mas}>`;
    function pintarConteo() {
      const o = orden, t = (k, c) => `<td class="${c || ''}" data-t="${k}">`;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico nm-cuerpo cr-con"><header class="cr-cab"><div><h3>${`Orden ${esc(o.numero || String(o.folio))}`}</h3><p><span class="notranslate">${esc(o.proveedor)}</span> · ${esc(o.bodega)} · ${fmt.fechaDia(o.fecha)}</p></div>
          ${campo('Fecha de recepción', `<input type="date" name="fecha" value="${cab.fecha}" min="${o.fecha}" max="${h}" required>`)}${campo('Serie', `<input name="serie" value="${esc(cab.serie)}" maxlength="20" placeholder="Factura o envío">`)}${campo('Documento', `<input name="documento" value="${esc(cab.documento)}" maxlength="40">`)}${campo('Fecha del documento', `<input type="date" name="fecha_documento" value="${cab.fecha_documento}" max="${h}">`)}${campo('Observaciones', `<input name="observaciones" value="${esc(cab.observaciones)}" maxlength="300">`)}</header>
        <div class="cr-lee">${L.barra({ placeholder: 'Escanea el producto: suma una unidad' })}${boton('todo', 'Llegó todo', 'ti-checks')}${boton('limpiar', 'Limpiar', 'ti-eraser')}</div>
        <div class="pc-lineas cx-tabla iv-tabla pr-tabla nm-tabla nt-tabla cr-t cr-lin"><table><thead><tr><th>Producto</th><th class="num">Pendiente</th><th class="num">Aceptado</th><th>Lote</th><th>Vencimiento</th><th>Fabricación</th><th class="num">No aceptado</th><th>Motivo</th><th>Observación</th><th></th></tr></thead><tbody>${filas.map((r, i) => { const p = r.p, uno = filas.findIndex((x) => x.p === p) === i; return `<tr data-f="${i}" class="${i === foco ? 'nt-sel' : ''}">${t('Producto', 'nt-largo')}${uno ? `<b class="notranslate">${esc(p.nombre)}</b><small>${esc([p.codigo, p.barras && p.barras !== p.codigo ? p.barras : '', p.medida].filter(Boolean).join(' · '))}</small>` : '<small>Otro lote del mismo producto</small>'}</td>${t('Pendiente', 'num')}${uno ? `${uds(libre(p))}${num(p.contado) ? `<small>${`${uds(p.contado)} sin aplicar`}</small>` : ''}` : ''}</td>
          ${t('Aceptado', 'num')}${entrada(r, i, 'cantidad', 'type="number" min="0" step="any" inputmode="decimal" aria-label="Aceptado"')}</td>${t('Lote')}${entrada(r, i, 'lote', 'maxlength="40" aria-label="Lote"')}</td>${t('Vencimiento')}${entrada(r, i, 'vence', 'type="date" aria-label="Vencimiento"')}</td>${t('Fabricación')}${entrada(r, i, 'fabricacion', `type="date" max="${h}" aria-label="Fabricación"`)}</td>
          ${t('No aceptado', 'num')}${entrada(r, i, 'rechazo', 'type="number" min="0" step="any" inputmode="decimal" aria-label="No aceptado"')}</td>${t('Motivo')}<select name="tipo" data-i="${i}" aria-label="Motivo"><option value="">—</option>${op(TIPOS, r.tipo)}</select></td>${t('Observación')}${entrada(r, i, 'observacion', 'maxlength="200" aria-label="Observación"')}</td><td class="nm-acc">${uno ? `<button type="button" class="icono-boton" data-otro="${i}" title="Agregar otro lote" aria-label="Agregar otro lote">${ico('ti-plus')}</button>` : `<button type="button" class="icono-boton" data-quitar="${i}" title="Quitar" aria-label="Quitar">${ico('ti-trash')}</button>`}</td></tr>`; }).join('')}</tbody></table></div>
        <p class="modal-error" role="alert"></p><footer class="cr-pie"><div data-res></div>${boton('guardar', 'Guardar conteo', 'ti-device-floppy')}${boton('aplicar', 'Recibir e ingresar al inventario', 'ti-package-import', 'primario-sm')}</footer></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont); resumen();
    }
    // Total del conteo y renglones que hay que revisar, sin repintar los campos.
    function resumen() {
      const a = sum(filas.map((r) => num(r.cantidad))), r = sum(filas.map((x) => num(x.rechazo))), v = sum(filas.map((x) => num(x.cantidad) * num(x.p.precio))), pro = new Set(filas.filter((x) => num(x.cantidad)).map((x) => x.p)).size, mal = prods.filter((p) => acepta(p) > libre(p));
      ctx.pDet.querySelector('[data-res]').innerHTML = `<span>${`Productos: ${pro} de ${prods.length}`}</span><span>Aceptado: <b>${uds(a)}</b></span><span>No aceptado: <b>${uds(r)}</b></span><span>Valor: <b>${esc(orden.simbolo)} ${fmt.monto(v)}</b></span>${mal.length ? `<span class="pc-rojo">${ico('ti-alert-triangle')} Hay productos con más de lo pendiente</span>` : ''}`;
      ctx.pDet.querySelectorAll('tr[data-f]').forEach((tr) => { const x = filas[tr.dataset.f]; tr.classList.toggle('cr-mal', mal.includes(x.p) || (num(x.rechazo) > 0 && !x.tipo)); tr.classList.toggle('cr-ok', num(x.cantidad) > 0 && acepta(x.p) === libre(x.p)); });
    }
    function escanear(c) {
      const p = L.buscar(prods.map((x) => ({ ...x, codigo_barras: x.barras, codigo_producto: x.codigo, codigo: '', x })), c)?.x;
      if (!p) { L.pitar(false); return L.mensaje(cont, `${c}: no está pendiente en esta orden`, 'error'); }
      if (acepta(p) + 1 > libre(p)) { L.pitar(false); return L.mensaje(cont, `${p.nombre}: ya se contó todo lo pendiente (${uds(libre(p))})`, 'aviso'); }
      const i = filas[foco]?.p === p ? foco : filas.findLastIndex((r) => r.p === p); filas[i].cantidad = num(filas[i].cantidad) + 1; marcar(i);
      const el = ctx.pDet.querySelector(`[name=cantidad][data-i="${i}"]`); el.value = filas[i].cantidad; el.closest('tr').scrollIntoView({ block: 'nearest' }); resumen(); L.pitar(); L.mensaje(cont, `${p.nombre}: ${uds(acepta(p))} de ${uds(libre(p))}`); L.enfocar(cont);
    }
    const marcar = (i) => { foco = i; ctx.pDet.querySelectorAll('tr[data-f]').forEach((tr) => tr.classList.toggle('nt-sel', Number(tr.dataset.f) === i)); };
    async function guardar(aplicar) {
      const err = ctx.pDet.querySelector('.cr-con > .modal-error'), falla = (t) => { err.textContent = t; }; err.textContent = ''; if (guardando) return;
      const xs = filas.filter((r) => num(r.cantidad) || num(r.rechazo)); if (!xs.length) return falla('Escribe la cantidad que llegó de al menos un producto.');
      const mal = prods.find((p) => acepta(p) > libre(p)); if (mal) return falla(`${mal.nombre}: se acepta más de lo pendiente (${uds(libre(mal))}).`);
      const sin = xs.find((r) => num(r.rechazo) && !r.tipo); if (sin) return falla(`Elige por qué no se acepta: ${sin.p.nombre}.`);
      const a = sum(xs.map((r) => num(r.cantidad))), r = sum(xs.map((x) => num(x.rechazo))); if (aplicar && a && !confirm(`¿Ingresar ${uds(a)} unidades al inventario de la bodega ${orden.bodega}?`)) return;
      guardando = true; ctx.pDet.querySelectorAll('.cr-pie button').forEach((b) => { b.disabled = true; });
      const { data, error } = await sb.rpc('com_rec_guardar', { p: { orden_id: orden.id, ...cab, aplicar, lineas: xs.map((x) => ({ linea_id: x.p.id, cantidad: num(x.cantidad), lote: x.lote, vence: x.vence, fabricacion: x.fabricacion, rechazo: num(x.rechazo), tipo: x.tipo, observacion: x.observacion })) } }); guardando = false;
      if (error) { ctx.pDet.querySelectorAll('.cr-pie button').forEach((b) => { b.disabled = false; }); return falla(falta(error)); }
      window.FIN.aviso([data.ingreso_id ? `${aplicar ? 'Mercadería ingresada al inventario' : 'Conteo guardado, sin aplicar'}: ingreso ${data.numero}` : '', r ? `${data.reclamos} reclamo(s) al proveedor` : ''].filter(Boolean).join(' · '));
      if (f.hasta < h) f.hasta = h; if (cab.fecha < f.desde) f.desde = cab.fecha; f.estado = ''; tab = data.ingreso_id ? 'ingresos' : 'reclamos'; await cargar(); if (data.ingreso_id) verIngreso(data.ingreso_id);
    }
    // Hoja para contar a mano, con las columnas en blanco.
    const hoja = () => window.CUENTAS_XLSX.pdf(base({ titulo: `Hoja de conteo de la orden ${orden.numero || orden.folio}`, hoja: 'Conteo', archivo: 'hoja_de_conteo', parametros: [`Proveedor: ${orden.proveedor}`, `Bodega: ${orden.bodega}`, `Fecha de la orden: ${fmt.fechaDia(orden.fecha)}`], columnas: [col('Código', 'texto', 15), col('Producto', 'texto', 48), col('Medida', 'texto', 16), col('Pendiente', 'numero', 11), col('Aceptado', 'texto', 12), col('Lote', 'texto', 14), col('Vencimiento', 'texto', 13), col('No aceptado', 'texto', 12), col('Motivo', 'texto', 20)], filas: prods.map((p) => ({ valores: [p.codigo, p.nombre, p.medida || '', libre(p), '', '', '', '', ''] })) }));

    // ---------- Una recepción ya guardada ----------
    // El proveedor ya no entregará lo que falta: la orden deja de esperarlo. Se puede reabrir desde el detalle de una recepción.
    async function saldo(id, cerrarlo) {
      let motivo = null; if (cerrarlo) { motivo = prompt('Por qué ya no se espera lo pendiente de la orden:'); if (!motivo?.trim()) return false; }
      const { error } = await sb.rpc('com_orden_saldo', { p_orden: id, p_cerrar: cerrarlo, p_motivo: motivo }); if (error) { window.FIN.aviso(falta(error)); return false; }
      window.FIN.aviso(cerrarlo ? 'Saldo cerrado: la orden ya no espera más mercadería' : 'Saldo abierto de nuevo: la orden vuelve a Por recibir'); await cargar(); return true;
    }
    function verIngreso(id) {
      const i = H.ingresos.find((x) => x.id === id); if (!i) return; const xs = H.reclamos.filter((d) => d.ingreso_id === id);
      const v = ventana(`Ingreso No. ${i.numero}`, [`Orden ${i.orden}`, i.proveedor, i.bodega, fmt.fechaDia(i.fecha), i.documento].filter(Boolean).join(' · '), `<p class="cr-est">${marca(i.estado)} ${i.estado === 'VIGENTE' ? 'Contado, pero todavía no suma en el inventario.' : i.estado === 'APLICADO' ? `Ya está en el inventario. ${i.compra ? `Factura de compra ${i.compra}.` : 'Falta registrar la factura en Ingreso de compras.'}` : esc(i.motivo || '')}</p>
        ${tabla([['Producto'], ['Lote'], ['Vencimiento'], ['Cantidad', 1], ['Costo', 1], ['Total', 1]], [...i.lineas.map((l) => `<tr><td class="nt-largo"><b class="notranslate">${esc(l.nombre)}</b><small>${esc(l.codigo)}</small></td><td>${esc(l.lote || '')}</td><td>${l.vence ? fmt.fechaDia(l.vence) : ''}</td><td class="num">${uds(l.cantidad)}</td><td class="num">${fmt.monto(l.costo)}</td><td class="num">${esc(i.simbolo)} ${fmt.monto(num(l.cantidad) * num(l.costo))}</td></tr>`), `<tr class="pr-t"><td>Total</td><td></td><td></td><td class="num">${uds(uIng(i))}</td><td></td><td class="num">${esc(i.simbolo)} ${fmt.monto(vIng(i))}</td></tr>`], '', 9999)}
        ${xs.length ? `<h3>No aceptado</h3><ul class="cr-rec">${xs.map((d) => `<li>${marca(d.estado)} <b>${uds(d.cantidad)}</b> <span class="notranslate">${esc(d.producto)}</span> · ${tipoTxt(d.tipo)}${d.observacion ? ` · <span class="notranslate">${esc(d.observacion)}</span>` : ''}</li>`).join('')}</ul>` : ''}${i.observaciones ? `<p class="notranslate">${esc(i.observaciones)}</p>` : ''}`,
      `${window.ETIQUETAS.boton()}${ctx.admin && i.estado === 'VIGENTE' ? `${boton('ANULAR', 'Anular', 'ti-ban')}${boton('APLICAR', 'Ingresar al inventario', 'ti-package-import', 'primario-sm')}` : ''}${ctx.admin && i.estado === 'APLICADO' && !i.compra ? boton('REVERTIR', 'Sacar del inventario', 'ti-arrow-back-up') : ''}<button type="button" class="boton secundario-sm" data-c>Cerrar</button>`);
      sb.from('ordenes_compra').select('saldo_cerrado, saldo_cerrado_motivo, saldo_cerrado_por').eq('id', i.orden_id).maybeSingle().then(({ data }) => { if (data?.saldo_cerrado && v.isConnected) v.querySelector('.cr-est').insertAdjacentHTML('afterend', `<p class="cr-est">${ico('ti-lock')} <span>Saldo de la orden cerrado:</span> <span class="notranslate">${esc(data.saldo_cerrado_motivo || '')} (${esc(data.saldo_cerrado_por || '')})</span> ${ctx.admin ? boton('reabrir-saldo', 'Reabrir saldo', 'ti-lock-open') : ''}</p>`); });
      v.addEventListener('click', async (e) => {
        const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return; if (a === 'etiquetas') { v.cerrar(); return window.ETIQUETAS.deDocumento(ctx.sel.loc, `Ingreso ${i.numero}`, i.lineas.map((l) => ({ ...l, fecha_vencimiento: l.vence }))); }
        if (a === 'reabrir-saldo') { if (await saldo(i.orden_id, false)) v.cerrar(); return; }
        let motivo = null; if (a === 'ANULAR') { motivo = prompt(`Motivo de la anulación del ingreso ${i.numero}:`); if (!motivo?.trim()) return; } else if (!confirm(a === 'APLICAR' ? `¿Ingresar al inventario el ingreso ${i.numero}?` : `¿Sacar del inventario el ingreso ${i.numero}? Quedará sin aplicar para corregirlo o anularlo.`)) return;
        const bs = v.querySelectorAll('footer button'); bs.forEach((b) => { b.disabled = true; }); const { error } = await sb.rpc('procesar_ingreso', { p_id: i.id, p_accion: a, p_generar_compra: false, p_motivo: motivo });
        if (error) { bs.forEach((b) => { b.disabled = false; }); return v.error(error); }
        v.cerrar(); window.FIN.aviso({ APLICAR: 'Mercadería ingresada al inventario', REVERTIR: 'Ingreso sacado del inventario', ANULAR: 'Ingreso anulado' }[a]); await cargar(); if (a !== 'ANULAR') verIngreso(id);
      });
    }
    async function cerrar(id, estado) {
      let motivo = null; if (estado !== 'PENDIENTE') { motivo = prompt(estado === 'REPUESTA' ? 'Con qué documento o cuándo lo repuso el proveedor (opcional):' : 'Por qué ya no se reclama:'); if (motivo === null) return; }
      const { error } = await sb.rpc('com_dif_cerrar', { p_ids: [id], p_estado: estado, p_motivo: motivo }); if (error) return window.FIN.aviso(falta(error));
      window.FIN.aviso({ REPUESTA: 'Reclamo cerrado: el proveedor lo repuso', DESCARTADA: 'Reclamo descartado', PENDIENTE: 'Reclamo abierto de nuevo' }[estado]); cargar();
    }
    function etiquetas() {
      if (orden) { const c = filas.filter((r) => num(r.cantidad)); return window.ETIQUETAS.deDocumento(ctx.sel.loc, `Orden ${orden.numero || orden.folio}`, c.length ? c.map((r) => ({ producto_id: r.p.producto_id, cantidad: num(r.cantidad), lote: r.lote, fecha_vencimiento: r.vence, fecha_fabricacion: r.fabricacion })) : prods.map((p) => ({ producto_id: p.producto_id, cantidad: libre(p) }))); }
      const xs = O && tab === 'ingresos' ? ings().filter((i) => i.estado !== 'ANULADO').flatMap((i) => i.lineas) : []; if (!xs.length) return window.FIN.aviso(tab === 'ingresos' ? 'No hay productos recibidos en la lista' : 'Abre una orden o elige Recepciones para imprimir sus etiquetas');
      window.ETIQUETAS.deDocumento(ctx.sel.loc, 'Recepciones del período', xs.map((l) => ({ ...l, fecha_vencimiento: l.vence })));
    }

    cont.addEventListener('change', (e) => {
      const n = e.target.name, v = e.target.value; if (!e.target.closest('.bk-filtros')) return;
      if (n === 'loc' || n === 'org') { if (!dejar()) { filtros(); return; } ctx.cambioOrgLoc(e); return cargar(); }
      if (n === 'estado') { f.estado = v; return pintar(); } if ((n === 'desde' || n === 'hasta') && v) { f[n] = v; if (n === 'hasta' && f.desde > v) f.desde = v; if (sumar(f.desde, 366) < f.hasta) { if (n === 'desde') f.hasta = sumar(f.desde, 365); else f.desde = sumar(f.hasta, -365); } cargar(); }
    });
    cont.addEventListener('input', (e) => {
      const n = e.target.name; if (n === 'q') { f.q = e.target.value; tope = TOPE; return O && pintar(); } if (!orden) return;
      if (e.target.dataset.i != null) { const r = filas[e.target.dataset.i]; r[n] = e.target.value; return resumen(); }
      if (e.target.closest('.cr-cab')) cab[n] = e.target.value;
    });
    cont.addEventListener('focusin', (e) => { const i = e.target.dataset?.i; if (orden && i != null) marcar(Number(i)); });
    cont.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !orden) return; if (e.target.matches('[data-escanear]')) { e.preventDefault(); const c = e.target.value; e.target.value = ''; if (c.trim()) enCola(() => escanear(c)); return; }
      if (e.target.dataset.i != null) { e.preventDefault(); ctx.pDet.querySelector(`[name="${e.target.name}"][data-i="${Number(e.target.dataset.i) + 1}"]`)?.focus(); }   // Enter baja al siguiente producto
    });
    cont.addEventListener('click', (e) => {
      const q = (s) => e.target.closest(s), x = q('[data-exp]'); if (x) return O && cfg && exportar(cfg, x.dataset.exp, true); const t = q('[data-tab]'); if (t) { tab = t.dataset.tab; f.estado = ''; tope = TOPE; filtros(); return pintar(); }
      const r = q('[data-recibir]'); if (r) return abrir(Number(r.dataset.recibir)); const i = q('[data-ingreso]'); if (i) return verIngreso(Number(i.dataset.ingreso)); const c = q('[data-cerrar][data-id]'); if (c) return cerrar(Number(c.dataset.id), c.dataset.cerrar);
      const o = q('[data-otro]'); if (o) { const k = Number(o.dataset.otro), p = filas[k].p; let u = filas.findLastIndex((y) => y.p === p) + 1; filas.splice(u, 0, nueva(p)); foco = u; pintarConteo(); return ctx.pDet.querySelector(`[name=cantidad][data-i="${u}"]`).focus(); }
      const d = q('[data-quitar]'); if (d) { filas.splice(Number(d.dataset.quitar), 1); foco = 0; return pintarConteo(); }
      const a = q('[data-accion]')?.dataset.accion; if (!a) return; if (a === 'actualizar') return cargar(); if (a === 'mas') { tope += 500; return pintar(); } if (a === 'etiquetas') return etiquetas(); if (!orden) return;
      if (a === 'volver') { if (dejar()) { orden = null; filtros(); pintar(); } return; } if (a === 'hoja') return hoja(); if (a === 'cerrar-saldo') return dejar() && saldo(orden.id, true); if (a === 'guardar') return guardar(false); if (a === 'aplicar') return guardar(true);
      if (a === 'todo') { prods.forEach((p) => { const k = filas.findIndex((y) => y.p === p), otras = sum(filas.filter((y, z) => y.p === p && z !== k).map((y) => num(y.cantidad))), mal = sum(filas.filter((y) => y.p === p).map((y) => num(y.rechazo))); filas[k].cantidad = Math.max(0, libre(p) - otras - mal) || ''; }); return pintarConteo(); }
      if (a === 'limpiar' && (!contado() || confirm('¿Borrar todo lo contado de esta orden?'))) { filas = prods.map(nueva); foco = 0; pintarConteo(); }
    });
    iniciar();
  };
})();
