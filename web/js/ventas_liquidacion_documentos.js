// Facturación/Ventas · Registros · Recibos · Documentos de Liquidación de Facturas (script 593).
//   Cada pago de una factura con el documento que la liquidó: el recibo y su depósito o su transferencia (nota de crédito).
//   Filtros: tipo de documento, número de documento, nombre o código del cliente, factura y fechas del pago. Un clic abre el recibo, la
//   factura o el documento bancario. Los documentos que solo están anotados (todavía no están en Bancos) llevan una marca: en los del
//   recibo, abre su pestaña «Documento de pago» para contabilizarlos o enlazarlos.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};
  const TIPOS = [['TODOS', 'Todos'], ['RECIBOS', 'Recibos'], ['DEPOSITOS', 'Depósitos'], ['TRANSFERENCIAS', 'Transferencias'], ['SIN_BANCO', 'Sin documento en Bancos']];
  const LIMITE = 1000;

  window.PANTALLAS['documentos-liquidacion-facturas'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Documentos de Liquidación de Facturas', icono: 'ti-file-dollar', clase: 'bk-movimientos bm-solo vdl', grupo: 'Ventas · Registros' });
    const { sb } = ctx;
    const f = { tipo: 'TODOS', documento: '', nombre: '', factura: '', desde: `${fmt.hoy().slice(0, 4)}-01-01`, hasta: fmt.hoy() };
    let datos = null, clientes = [], elegida = 0, turno = 0, error = '', cargando = false;

    const etiquetaCli = (c) => `${c.codigo ?? ''} · ${c.nombre}`;
    const elegido = () => clientes.find((c) => etiquetaCli(c) === f.nombre.trim());
    // Sin número físico, la serie sola no lo identifica: se muestra su número interno.
    const fisico = (x) => x.recibo_fisico != null && x.recibo_fisico !== '' ? x.recibo_fisico : x.recibo_numero != null ? `Int. ${x.recibo_numero}` : '';
    const recibo = (x) => x.recibo_fisico != null && x.recibo_fisico !== '' ? [x.recibo_serie, x.recibo_fisico].filter(Boolean).join('-') : x.recibo_numero != null ? `Interno ${x.recibo_numero}` : (x.recibo_serie || '');
    // Como en el sistema anterior: el recibo está liquidado o su documento ya está en Bancos (script 594).
    const liquidada = (x) => x.liquidada ?? Number(x.saldo) <= 0.005;
    const porque = (x) => Number(x.saldo) > 0.005 ? `Saldo ${fmt.monto(x.saldo)}` : 'El recibo todavía no está liquidado';
    const cliente = (x) => [x?.cliente_codigo, x?.nombre].filter(Boolean).join(' · ');
    // El número interno de la factura (FE-2999) no viene en la consulta: se lee aparte. Si falla, queda la serie y el número del DTE.
    async function ponerInternos(filas) {
      const ids = [...new Set(filas.map((x) => x.factura_id))], m = new Map(), partes = [];
      for (let i = 0; i < ids.length; i += 200) partes.push(ids.slice(i, i + 200));
      for (let i = 0; i < partes.length; i += 6) {
        const rs = await Promise.all(partes.slice(i, i + 6).map((p) => sb.from('facturas_venta').select('id, no_interno').in('id', p)));
        rs.forEach((r) => (r.data || []).forEach((v) => m.set(v.id, v.no_interno)));
      }
      filas.forEach((x) => { x.interno = m.get(x.factura_id) || ''; });
    }
    const junto = (l, k) => l.map((d) => k === 'fecha' ? fmt.fechaDia(d.fecha) : k === 'valor' ? fmt.monto(d.valor) : (d[k] ?? '')).join(', ');

    function pintarFiltros() {
      ctx.filtros(`
        <label class="campo"><span>Tipo de documento</span><select name="tipo">${TIPOS.map(([k, t]) => `<option value="${k}" ${f.tipo === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label class="campo"><span># Documento</span><input name="documento" value="${esc(f.documento)}" placeholder="Recibo, depósito o nota" autocomplete="off"></label>
        <label class="campo"><span>Nombre</span><input name="nombre" value="${esc(f.nombre)}" placeholder="Todos los clientes" autocomplete="off"></label>
        <label class="campo"><span>Factura</span><input name="factura" value="${esc(f.factura)}" placeholder="Todas" autocomplete="off"></label>
        <label class="campo"><span>Desde</span><input type="date" name="desde" value="${esc(f.desde)}"></label>
        <label class="campo"><span>Hasta</span><input type="date" name="hasta" value="${esc(f.hasta)}"></label>`,
        `<button type="button" class="boton primario-sm" data-accion="buscar"><i class="ti ti-search" aria-hidden="true"></i> Buscar</button>
         <button type="button" class="boton secundario-sm" data-accion="limpiar" title="Quitar los filtros"><i class="ti ti-filter-off" aria-hidden="true"></i> Limpiar</button>
         <button type="button" class="boton secundario-sm" data-accion="pdf"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button>
         <button type="button" class="boton secundario-sm" data-accion="excel"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>`);
      window.UI.autocompletar(ctx.pFil.querySelector('[name=nombre]'), () => clientes.map((c) => ({ valor: etiquetaCli(c), texto: etiquetaCli(c), detalle: c.documento ? `NIT ${c.documento}` : '' })));
    }
    async function iniciar() {
      if (!(await ctx.cargarBase())) return;
      await cargarLocalidad();
    }
    async function cargarLocalidad() {
      const loc = ctx.sel.loc || 0;
      f.nombre = ''; clientes = [];
      pintarFiltros();
      const [c] = await Promise.all([window.UI.todo(sb.from('clientes').select('id, codigo, nombre, documento').eq('localidad_id', loc).order('nombre').order('id')), consultar()]);
      if (loc === (ctx.sel.loc || 0)) clientes = c.data || [];
    }
    function leerFiltros() { ctx.pFil.querySelectorAll('[name]').forEach((i) => { if (i.name in f) f[i.name] = i.value; }); }
    function parametrosRpc(limite) {
      const c = elegido(), t = (v) => String(v || '').trim() || null;
      return { p_localidad: ctx.sel.loc, p_tipo: f.tipo, p_documento: t(f.documento), p_nombre: c ? null : t(f.nombre), p_factura: t(f.factura), p_cliente: c ? c.id : null, p_desde: f.desde || null, p_hasta: f.hasta || null, p_limite: limite };
    }
    // La factura también se busca por su número interno (FE-2999).
    async function parametrosFactura(limite) {
      const p = parametrosRpc(limite);
      if (!p.p_factura) return p;
      const v = await sb.from('facturas_venta').select('numero').eq('localidad_id', ctx.sel.loc).eq('no_interno', p.p_factura.toUpperCase()).limit(1);
      if (v.data?.[0]) p.p_factura = String(v.data[0].numero);
      return p;
    }
    async function consultar() {
      if (!ctx.sel.loc) { datos = null; error = 'Elige la empresa.'; return pintar(); }
      const yo = ++turno;
      cargando = true; error = ''; datos = null; elegida = 0; pintar();
      let r;
      try {
        r = await sb.rpc('ventas_documentos_liquidacion', await parametrosFactura(LIMITE));
        if (r.data?.filas) await ponerInternos(r.data.filas).catch(() => {});
      } catch (e) { r = { error: e }; }
      if (yo !== turno) return;
      cargando = false;
      if (!r.error && !r.data) r = { error: { message: 'La consulta no devolvió información. Presiona Buscar de nuevo.' } };
      error = r.error ? (/statement timeout|canceling statement/i.test(r.error.message || '') ? 'La consulta tardó demasiado: ejecuta el script 594 en Supabase, que la hace más rápida.'
        : /ventas_documentos_liquidacion/.test(r.error.message || '') ? 'Falta ejecutar el script 593 (documentos de liquidación de facturas) en Supabase.' : window.UI.traducirError(r.error)) : '';
      datos = r.error ? null : r.data;
      pintar();
    }

    // ---------- Tabla ----------
    // Un documento por línea dentro de la celda; el de Bancos abre su pantalla y el que solo está anotado se marca.
    function celdas(l, x, ruta) {
      const linea = (html) => l.map((d) => `<div class="${d.en_bancos ? '' : 'vdl-an'}">${html(d)}</div>`).join('');
      return `<td class="g1" title="${esc(junto(l, 'cuenta'))}">${linea((d) => esc(d.cuenta || ''))}</td>
        <td title="${esc(junto(l, 'numero'))}">${linea((d) => d.mov ? `<a class="vf-p-link" href="#/caja-bancos/${ruta}/${d.mov}" title="${esc(d.numero || '')} · Abrir en Bancos">${esc(d.numero || '')}</a>`
          : x.recibo_id ? `<a class="vf-p-link" href="#/facturacion/recibos/${x.recibo_id}-documento" title="Todavía no está en Bancos: contabilizar o enlazar desde el recibo">${esc(d.numero || '')}</a>` : `<span title="Todavía no está en Bancos">${esc(d.numero || '')}</span>`)}</td>
        <td>${linea((d) => esc(fmt.fechaDia(d.fecha)))}</td><td class="num">${linea((d) => fmt.monto(d.valor))}</td>`;
    }
    // El alto de las filas se reparte para que en la ventana quepa un número entero: la última siempre se ve completa.
    const FILA = 32;
    let medidor = null;
    function ajustar() {
      const caja = ctx.pDet.querySelector('.vdl-tabla');
      if (!caja) return;
      const cab = caja.querySelector('thead').offsetHeight, libre = caja.clientHeight - cab - caja.querySelector('tfoot').offsetHeight;
      const caben = Math.floor(libre / FILA);
      caja.style.setProperty('--vdl-cab', `${cab}px`);
      caja.style.setProperty('--vdl-fila', `${caben > 0 ? libre / caben : FILA}px`);
    }
    function pintar() {
      const l = datos?.filas || [], n = datos?.n || 0;
      // Detalle de los totales: los pagos o las facturas que los integran. Si en pantalla no están todos, se leen al abrir (como el Excel).
      const d0 = datos, todas = async () => { if (n <= l.length) return l; const r = await sb.rpc('ventas_documentos_liquidacion', await parametrosFactura(20000)); if (r.error) throw r.error; await ponerInternos(r.data.filas).catch(() => {}); return r.data.filas; };
      const facTxt = (x) => x.interno || x.factura, abre = (hacer) => window.DETALLE.attr(d0 && n && n <= 20000 ? async () => hacer(await todas())() : null);
      // Una factura está liquidada cuando lo están todos sus pagos.
      const porFactura = (xs) => { const m = new Map(); xs.forEach((x) => { const a = m.get(x.factura_id); m.set(x.factura_id, { ...x, liquidada: !!liquidada(x) && (!a || a.liquidada) }); }); return [...m.values()]; };
      const dPagos = abre((xs) => window.DET_COMERCIAL.lista({ titulo: 'Pagos de facturas', xs, det: (x) => (x.recibo_id ? window.DETALLE.doc.recibo(x.recibo_id) : window.DETALLE.doc.venta(x.factura_id)),
        cols: [['Fecha', 'texto', (x) => fmt.fechaDia(x.fecha)], ['Recibo', 'texto', recibo], ['Forma', 'texto', (x) => x.forma || ''], ['Factura', 'texto', facTxt], ['Cliente', 'texto', (x) => x.nombre || ''], ['Abono', 'monto', (x) => Number(x.abono)]] }));
      const dFacturas = (titulo, en = () => true, saldo = false) => abre((xs) => window.DET_COMERCIAL.lista({ titulo, xs: porFactura(xs).filter(en), det: (x) => (saldo ? window.DET_COMERCIAL.saldo('VENTAS', x.factura_id, { saldo: Number(x.saldo) }) : window.DETALLE.doc.venta(x.factura_id)),
        cols: [['Factura', 'texto', facTxt], ['Cliente', 'texto', (x) => x.nombre || ''], ['Total factura', 'monto', (x) => Number(x.total)], ['Saldo', 'monto', (x) => Number(x.saldo)]] }));
      ctx.pDet.innerHTML = `
        <div class="vdl-caja">
          <header class="tk-bandeja-cab cc-cab">
            <h2>Pagos de facturas <small>${n.toLocaleString('es-GT')}</small></h2>
            <div class="ta-totales pc-resumen">${datos ? `
              <span class="ta-total"${dPagos}><b>Q ${fmt.monto(datos.abono)}</b> abonados</span>
              <span class="ta-total"${dFacturas('Facturas con pagos')}><b>${datos.facturas}</b> facturas</span>
              <span class="ta-total"${datos.liquidadas ? dFacturas('Facturas liquidadas', (x) => liquidada(x) && Number(x.saldo) <= 0.005) : ''}><b>${datos.liquidadas}</b> liquidadas</span>
              <span class="ta-total sin"${Number(datos.saldo) > 0.004 ? dFacturas('Facturas con saldo', (x) => Math.abs(Number(x.saldo)) > 0.004, true) : ''}><b>Q ${fmt.monto(datos.saldo)}</b> por cobrar</span>` : ''}</div>
            <label class="vdl-cliente"><span>Cliente</span><output title="${esc(cliente(l[elegida]))}">${esc(cliente(l[elegida]))}</output></label>
            <span class="vdl-nota"><i class="vdl-an-m" aria-hidden="true"></i> Anotado: todavía no está en Bancos</span>
          </header>
          <div class="vdl-tabla"><table>
            <colgroup><col class="c-s"><col class="c-r"><col class="c-f"><col class="c-v"><col class="c-c"><col class="c-d"><col class="c-f"><col class="c-v"><col class="c-c"><col class="c-n"><col class="c-f"><col class="c-v"><col class="c-fa"><col><col class="c-to"><col class="c-to"><col class="c-l"></colgroup>
            <thead><tr class="vdl-g"><th colspan="4" class="r">Recibos</th><th colspan="4" class="d">Depósitos</th><th colspan="4" class="t">Transferencias</th><th colspan="5" class="f">Factura liquidada</th></tr>
              <tr><th>Serie</th><th>Recibo físico</th><th>Fecha</th><th class="num">Valor</th><th class="g1">Cuenta bancaria</th><th>Depósito</th><th>Fecha</th><th class="num">Valor</th><th class="g1">Cuenta bancaria</th><th>Nota</th><th>Fecha</th><th class="num">Valor</th><th class="g1">Factura</th><th>Cliente</th><th class="num">Total factura</th><th class="num">Abono</th><th class="c">Liquidada</th></tr></thead>
            <tbody>${l.map((x, i) => `<tr data-fila="${i}" class="${i === elegida ? 'vdl-sel' : ''}">
              <td>${x.recibo_id ? esc(x.recibo_serie || '') : ''}</td><td>${x.recibo_id ? `<a class="vf-p-link" href="#/facturacion/recibos/${x.recibo_id}" title="${esc(recibo(x))} · abrir el recibo">${esc(fisico(x))}</a>` : ''}</td><td>${x.recibo_id ? esc(fmt.fechaDia(x.recibo_fecha)) : ''}</td><td class="num">${x.recibo_id ? fmt.monto(x.recibo_valor) : ''}</td>
              ${celdas(x.depositos, x, 'depositos')}${celdas(x.transferencias, x, 'notas-credito')}
              <td class="g1"><a class="vf-p-link" href="#/facturacion/facturas-ventas/${x.factura_id}" title="${esc([x.interno, x.factura].filter(Boolean).join(' · '))} · abrir la factura">${esc(x.interno || x.factura)}</a>${x.interno && !/^Interna /.test(x.factura) ? `<small class="vdl-dte">${esc(x.factura)}</small>` : ''}</td>
              <td title="${esc(cliente(x))}"><span class="vdl-cli">${esc(x.nombre || '')}</span></td>
              <td class="num">${fmt.monto(x.total)}</td><td class="num"><b>${fmt.monto(x.abono)}</b></td>
              <td class="c">${liquidada(x) ? '<i class="ti ti-square-check vdl-si" role="img" aria-label="Liquidada" title="Liquidada"></i>' : `<i class="ti ti-square vdl-no" role="img" aria-label="Pendiente" title="${porque(x)}"></i>`}</td></tr>`).join('')
              || `<tr><td colspan="17" class="tk-vacio">${cargando ? '<i class="ti ti-loader-2 vdl-gira" aria-hidden="true"></i> Buscando los pagos…' : esc(error || 'No hay pagos de facturas con estos filtros.')}</td></tr>`}</tbody>
            <tfoot><tr><td colspan="14">Total${n > l.length ? ` de ${n.toLocaleString('es-GT')} pagos · se muestran los ${l.length.toLocaleString('es-GT')} más recientes (el Excel los trae todos)` : ''}</td><td class="num"${dFacturas('Facturas con pagos')}>${fmt.monto(datos?.total_facturas)}</td><td class="num"${dPagos}>${fmt.monto(datos?.abono)}</td><td></td></tr></tfoot></table></div>
        </div>`;
      ajustar();
      medidor?.disconnect();
      medidor = new ResizeObserver(ajustar);
      medidor.observe(ctx.pDet.querySelector('.vdl-tabla'));
    }

    // ---------- Reportes ----------
    async function reporte(excel) {
      if (!datos?.n) return window.FIN.aviso('No hay pagos de facturas con estos filtros');
      let d = datos;
      if (d.n > d.filas.length) {
        const r = await sb.rpc('ventas_documentos_liquidacion', await parametrosFactura(20000));
        if (r.error) return window.FIN.aviso(window.UI.traducirError(r.error));
        await ponerInternos(r.data.filas).catch(() => {});
        d = r.data;
      }
      const par = [`Tipo de documento: ${TIPOS.find((x) => x[0] === f.tipo)[1]}`, ...(f.documento.trim() ? [`Documento: ${f.documento.trim()}`] : []), `Cliente: ${f.nombre.trim() || 'Todos'}`, `Factura: ${f.factura.trim() || 'Todas'}`,
        `Pagos ${f.desde ? `del ${fmt.fechaDia(f.desde)} ` : ''}${f.hasta ? `al ${fmt.fechaDia(f.hasta)}` : ''}`.trim()];
      if (excel) {
        if (!window.REPORTE_XLSX) return;
        const doc = (l) => [junto(l, 'cuenta'), junto(l, 'numero'), junto(l, 'fecha'), l.length ? l.reduce((t, x) => t + Number(x.valor || 0), 0) : null];
        const cols = (g) => [{ titulo: `${g} · cuenta`, ancho: 18 }, { titulo: g, ancho: 16 }, { titulo: `${g} · fecha`, ancho: 13 }, { titulo: `${g} · valor`, ancho: 15, tipo: 'monto' }];
        return window.REPORTE_XLSX.generar({ titulo: 'Documentos de Liquidación de Facturas', parametros: par, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Liquidación', archivo: `documentos_liquidacion_facturas_${ctx.localidad(ctx.sel.loc)?.codigo || ''}`, autofiltro: true,
          columnas: [{ titulo: 'Serie', ancho: 8 }, { titulo: 'Recibo físico', ancho: 14 }, { titulo: 'Recibo · fecha', ancho: 13 }, { titulo: 'Recibo · valor', ancho: 15, tipo: 'monto' }, ...cols('Depósito'), ...cols('Transferencia'), { titulo: 'Factura', ancho: 13 }, { titulo: 'DTE', ancho: 22 }, { titulo: 'Código', ancho: 10 }, { titulo: 'Cliente', ancho: 40 }, { titulo: 'Total factura', ancho: 15, tipo: 'monto' }, { titulo: 'Abono', ancho: 15, tipo: 'monto' }, { titulo: 'Liquidada', ancho: 11 }],
          filas: [...d.filas.map((x) => ({ valores: [x.recibo_id ? x.recibo_serie || '' : '', x.recibo_id ? fisico(x) : '', x.recibo_id ? fmt.fechaDia(x.recibo_fecha) : '', x.recibo_id ? Number(x.recibo_valor) : null, ...doc(x.depositos), ...doc(x.transferencias), x.interno || '', x.factura, x.cliente_codigo ?? '', x.nombre || '', Number(x.total), Number(x.abono), liquidada(x) ? 'Sí' : 'No'] })),
            { tipo: 'total', valores: ['', '', '', null, '', '', '', null, '', '', '', null, '', '', '', `Total de ${d.n} pagos`, Number(d.total_facturas), Number(d.abono), ''] }] });
      }
      const doc = (l) => `<td>${esc(junto(l, 'cuenta'))}</td><td>${esc(junto(l, 'numero'))}</td><td class="n">${junto(l, 'valor')}</td>`;
      imprimir('Documentos de Liquidación de Facturas', `<h1>Documentos de Liquidación de Facturas</h1><h2>${esc(par.join(' · '))}</h2>
        <table><thead><tr><th>Recibo</th><th>Fecha</th><th class="n">Valor</th><th>Cuenta</th><th>Depósito</th><th class="n">Valor</th><th>Cuenta</th><th>Transferencia</th><th class="n">Valor</th><th>Factura</th><th>Cliente</th><th class="n">Total factura</th><th class="n">Abono</th><th>Liq.</th></tr></thead><tbody>
        ${d.filas.map((x) => `<tr><td>${esc(recibo(x))}</td><td>${esc(fmt.fechaDia(x.recibo_fecha || x.fecha))}</td><td class="n">${x.recibo_id ? fmt.monto(x.recibo_valor) : ''}</td>${doc(x.depositos)}${doc(x.transferencias)}<td>${esc(x.interno || '')}${x.interno ? '<br>' : ''}${esc(x.factura)}</td><td>${esc(x.nombre || '')}</td><td class="n">${fmt.monto(x.total)}</td><td class="n">${fmt.monto(x.abono)}</td><td>${liquidada(x) ? 'Sí' : 'No'}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="11">Total de ${d.n} pagos · ${d.facturas} facturas</td><td class="n">${fmt.monto(d.total_facturas)}</td><td class="n">${fmt.monto(d.abono)}</td><td></td></tr></tfoot></table>`, { locId: ctx.sel.loc, orgId: ctx.sel.org, horizontal: true });
    }

    // ---------- Eventos ----------
    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') { leerFiltros(); return cargarLocalidad(); }
      if (cambio === 'otro' && e.target.name in f) { leerFiltros(); consultar(); }
    });
    cont.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !e.target.closest('.bk-filtros') || !(e.target.name in f)) return;
      e.preventDefault(); leerFiltros(); consultar();
    });
    cont.addEventListener('click', (e) => {
      const fila = e.target.closest('tr[data-fila]');
      if (fila && datos) {
        elegida = Number(fila.dataset.fila);
        ctx.pDet.querySelector('.vdl-sel')?.classList.remove('vdl-sel');
        fila.classList.add('vdl-sel');
        const o = ctx.pDet.querySelector('.vdl-cliente output'); o.textContent = o.title = cliente(datos.filas[elegida]);
        return;
      }
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'buscar') { leerFiltros(); return consultar(); }
      if (a === 'limpiar') { Object.assign(f, { tipo: 'TODOS', documento: '', nombre: '', factura: '', desde: '', hasta: '' }); pintarFiltros(); return consultar(); }
      if (a === 'pdf') return reporte(false);
      if (a === 'excel') return reporte(true);
    });
    iniciar();
  };
})();
