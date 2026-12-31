// Compras › Órdenes de compra › Notas de crédito de proveedores (script 772): lo que cada proveedor debe acreditar contra lo que ya acreditó.
//   Resumen por proveedor · Por reclamar (lo no aceptado en Recepción de mercadería) · SAT sin registrar (notas que ya emitió el proveedor
//   y nadie ha registrado) · Registradas. «Registrar» crea la nota en Notas crédito compras, donde se contabiliza y se descarga.
(function () {
  const { esc } = window.UI, { montar, fmt } = window.BANCOS, N = window.NOM, { op, campo, lista, ico, sumar, dato } = window.NOM_TAREAS, R = window.COMPRAS_REC;
  const { num, sum, col, kpi, botonesExp, exportar } = N, { tipoTxt, uds, quet, plano, falta, boton, tabla, ventana, TOPE } = R, G = window.GRAFICAS;
  const TABS = [['resumen', 'Resumen por proveedor', 'ti-users'], ['reclamos', 'Por reclamar', 'ti-alert-triangle'], ['sat', 'SAT sin registrar', 'ti-file-alert'], ['notas', 'Registradas', 'ti-receipt-refund']];
  const DTE = { NCRE: 'Nota de crédito', NABN: 'Nota de abono', NDEB: 'Nota de débito' }, AJUSTES = [['DEVOLUCIÓN', 'Devolución'], ['DESCUENTO', 'Descuento'], ['BONIFICACIÓN', 'Bonificación'], ['AJUSTE DE PRECIO', 'Ajuste de precio'], ['OTRO', 'Otro']];
  const EST = { VIGENTE: ['Por descargar', 'pendiente'], OPERADA: ['Descargada', 'aprobada'], ANULADA: ['Anulada', 'anulada'] }, marca = (e) => `<span class="pc-marca ${EST[e][1]}">${EST[e][0]}</span>`;
  const nit = (t) => String(t || '').toUpperCase().replace(/[^0-9A-Z]/g, '');

  window.PANTALLAS['notas-de-credito-proveedores'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Notas de crédito de proveedores', icono: 'ti-receipt-refund', clase: 'bk-movimientos bm-solo cx-rep nm-marcaje nt-pant cr-pant', grupo: 'Compras · Órdenes de compra' }), { sb } = ctx;
    const h = fmt.hoy(), f = { alcance: 'LOC', desde: `${h.slice(0, 4)}-01-01`, hasta: h, q: '', estado: '', tipo: '' };
    const locs = () => (f.alcance === 'ORG' ? ctx.localidades.filter((l) => l.organizacion_id === ctx.sel.org).map((l) => l.id) : [ctx.sel.loc]);
    const pv = window.PROV.usar(ctx, cont, () => { elegidos.clear(); pintar(); }, { locs });
    let tab = 'resumen', D = null, cfg = null, turno = 0, tope = TOPE; const elegidos = new Set();
    const varias = () => f.alcance === 'ORG', cambioDe = (iso) => ctx.monedas.find((m) => m.iso === (iso || 'GTQ'))?.cambio || 1, pasaQ = (...t) => { const q = plano(f.q.trim()); return !q || plano(t.join(' ')).includes(q); };

    async function iniciar() { if (await ctx.cargarBase()) await cargar(); }
    async function cargar() {
      const mio = ++turno; elegidos.clear(); filtros(); if (!ctx.sel.loc) { ctx.pDet.innerHTML = '<p class="vacio">Elige la empresa.</p>'; return; } ctx.pDet.innerHTML = '<p class="vacio">Cargando…</p>';
      try {
        const d = await dato(sb.rpc('com_nc_tablero', { p_org: varias() ? ctx.sel.org : null, p_localidad: varias() ? null : ctx.sel.loc, p_desde: f.desde, p_hasta: f.hasta })); if (mio !== turno || !cont.isConnected) return;
        const ver = new Set(ctx.localidades.map((l) => l.id)); ['sat', 'notas', 'reclamos'].forEach((k) => { d[k] = d[k].filter((x) => ver.has(x.loc)); });
        // Valor en quetzales y con signo: la nota de débito aumenta lo que se debe.
        d.sat.forEach((x) => { x.signo = x.tipo === 'NDEB' ? -1 : 1; x.q = num(x.valor) * cambioDe(x.moneda) * x.signo; }); d.notas.forEach((x) => { x.signo = x.tipo === 'NOTA DE DÉBITO' ? -1 : 1; x.q = num(x.valor) * num(x.cambio) * x.signo; }); d.reclamos.forEach((x) => { x.q = num(x.valor) * num(x.cambio); }); D = d;
      } catch (e) { if (mio === turno) { D = null; ctx.pDet.innerHTML = `<p class="vacio">${esc(falta(e))}</p>`; } return; }
      pintar();
    }
    function filtros() {
      const est = tab === 'notas' ? lista('Estado', 'estado', Object.entries(EST).map(([k, v]) => [k, v[0]]), f.estado) : tab === 'sat' ? lista('Tipo', 'tipo', Object.entries(DTE), f.tipo) : '';
      ctx.filtros(`${campo('Alcance', `<select name="alcance">${op([['LOC', 'Esta empresa'], ['ORG', 'Toda la organización']], f.alcance)}</select>`)}${campo('Desde', `<input type="date" name="desde" value="${f.desde}" max="${h}" required>`)}${campo('Hasta', `<input type="date" name="hasta" value="${f.hasta}" max="${h}" required>`)}${est}${campo('Buscar', `<input type="search" name="q" value="${esc(f.q)}" placeholder="Nota o producto">`)}`, `${boton('actualizar', 'Actualizar', 'ti-refresh')}${tab === 'reclamos' ? window.ETIQUETAS.boton() : ''}${botonesExp}`);
    }
    const recl = () => D.reclamos.filter((d) => d.estado === 'PENDIENTE' && pv.pasa(d) && pasaQ(d.proveedor, d.nit, d.orden, d.documento, d.codigo, d.producto));
    const sat = () => D.sat.filter((x) => pv.pasa(x) && (!f.tipo || x.tipo === f.tipo) && pasaQ(x.proveedor, x.emisor, x.nit, x.serie, x.numero, x.aut));
    const notas = () => D.notas.filter((x) => pv.pasa(x) && (!f.estado || x.estado === f.estado) && pasaQ(x.numero, x.proveedor, x.nit, x.documento, x.aut, x.factura, x.motivo));
    function porProveedor() {
      const m = new Map(), g = (x) => { const k = nit(x.nit) || plano(x.proveedor); if (!m.has(k)) m.set(k, { k, nombre: x.proveedor, nit: x.nit, rn: 0, r: 0, sn: 0, s: 0, vn: 0, v: 0, on: 0, o: 0 }); return m.get(k); }, mas = (z, c, q) => { z[`${c}n`] += 1; z[c] += q; };
      D.notas.filter((x) => pv.pasa(x) && x.estado !== 'ANULADA').forEach((x) => mas(g(x), x.estado === 'OPERADA' ? 'o' : 'v', x.q)); D.reclamos.filter((d) => d.estado === 'PENDIENTE' && pv.pasa(d)).forEach((d) => mas(g(d), 'r', d.q)); D.sat.filter(pv.pasa).forEach((x) => mas(g(x), 's', x.q));
      return [...m.values()].filter((z) => pasaQ(z.nombre, z.nit)).sort((a, b) => (b.r + b.s + b.v) - (a.r + a.s + a.v) || a.nombre.localeCompare(b.nombre, 'es'));
    }
    const par = (mas = []) => { const l = ctx.localidad(ctx.sel.loc), o = ctx.organizaciones.find((x) => x.id === ctx.sel.org); return [varias() ? `Organización: ${o?.codigo} · ${o?.nombre}` : `Empresa: ${l?.codigo} · ${l?.nombre_comercial}`, `Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`, ...pv.par(), ...mas, ...(f.q ? [`Buscar: ${f.q}`] : [])]; };
    const base = (o) => ({ orgId: ctx.sel.org, locId: ctx.sel.loc, firmas: ['Elaboró', 'Revisó'], vacio: 'Sin información con esos parámetros.', ...o }), emp = (x) => (varias() ? `<small>${esc(x.loc_codigo)}</small>` : ''), colE = () => (varias() ? [col('Empresa', 'texto', 10)] : []), valE = (x) => (varias() ? [x.loc_codigo] : []);

    function pintar() {
      if (!D) return; const T = { resumen: vResumen, reclamos: vReclamos, sat: vSat, notas: vNotas }, R0 = D.reclamos.filter((d) => d.estado === 'PENDIENTE' && pv.pasa(d)), S0 = D.sat.filter(pv.pasa), N0 = D.notas.filter((x) => pv.pasa(x) && x.estado !== 'ANULADA'), V0 = N0.filter((x) => x.estado === 'VIGENTE'), cuenta = { reclamos: R0.length, sat: S0.length, notas: D.notas.filter(pv.pasa).length };
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico nm-cuerpo"><nav class="cre-tabs" role="tablist">${TABS.map(([k, t, i]) => `<button type="button" role="tab" data-tab="${k}" class="${k === tab ? 'activa' : ''}" aria-selected="${k === tab}">${ico(i)} ${t}${k === 'resumen' ? '' : ` (${cuenta[k].toLocaleString('es-GT')})`}</button>`).join('')}</nav>
        <div class="ec-kpis">${kpi('Reclamos por acreditar', R0.length, R0.length ? 'ec-alerta' : '')}${kpi('Valor por reclamar', quet(sum(R0.map((x) => x.q))), 'ec-fin')}${kpi('Notas de la SAT sin registrar', S0.length.toLocaleString('es-GT'), S0.length ? 'ec-alerta' : '')}${kpi('Valor sin registrar', quet(sum(S0.map((x) => x.q))), 'ec-fin')}${kpi('Notas por descargar', V0.length, V0.length ? 'ec-alerta' : '')}${kpi('Valor por descargar', quet(sum(V0.map((x) => x.q))))}${kpi('Valor descargado', quet(sum(N0.filter((x) => x.estado === 'OPERADA').map((x) => x.q))), 'ec-fin')}</div>${T[tab]()}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont); if (tab === 'reclamos') barra();
    }
    function vResumen() {
      const gs = porProveedor(), top = gs.slice(0, 10), t = (k) => sum(gs.map((g) => g[k])), graf = [G.barras('Notas de la SAT sin registrar (Q)', top.filter((g) => g.s > 0).map((g) => ({ etiqueta: g.nombre, valor: g.s, texto: quet(g.s) })), G.COLORES.NARANJA), t('r') ? G.barras('Por reclamar (Q)', [...gs].filter((g) => g.r).sort((a, b) => b.r - a.r).slice(0, 10).map((g) => ({ etiqueta: g.nombre, valor: g.r, texto: quet(g.r) })), G.COLORES.AZUL) : '', t('v') + t('o') > 0 ? G.barras('Notas registradas (Q)', [...gs].filter((g) => g.v + g.o > 0).sort((a, b) => b.v + b.o - a.v - a.o).slice(0, 10).map((g) => ({ etiqueta: g.nombre, valor: g.v + g.o, texto: quet(g.v + g.o) })), G.COLORES.VERDE) : ''].filter(Boolean);
      const hay = gs.some((g) => g.s > 0 || g.r || g.v + g.o > 0);
      cfg = base({ titulo: 'Notas de crédito por proveedor', hoja: 'Resumen', archivo: 'notas_credito_por_proveedor', parametros: par(['Valores en quetzales']), columnas: [col('Proveedor', 'texto', 42), col('NIT', 'texto', 14), col('Reclamos', 'numero', 10), col('Por reclamar', 'monto', 15), col('Notas SAT sin registrar', 'numero', 12), col('Sin registrar', 'monto', 15), col('Notas por descargar', 'numero', 12), col('Por descargar', 'monto', 15), col('Notas descargadas', 'numero', 12), col('Descargado', 'monto', 15)],
        filas: [...gs.map((g) => ({ valores: [g.nombre, g.nit || '', g.rn, g.r, g.sn, g.s, g.vn, g.v, g.on, g.o] })), ...(gs.length ? [{ valores: ['Total', `${gs.length} proveedor(es)`, t('rn'), t('r'), t('sn'), t('s'), t('vn'), t('v'), t('on'), t('o')], tipo: 'total' }] : [])], graficas: hay ? graf : [] });
      const c = (n, v, k, g) => `<td class="num">${n ? `<button type="button" class="cr-ver" data-ver="${k}" data-nombre="${esc(g.nit || g.nombre)}">${fmt.monto(v)}</button><small>${n} ${n === 1 ? 'nota' : 'notas'}</small>` : ''}</td>`;
      return `<div class="nt-dos ancha">${tabla([['Proveedor'], ['Por reclamar', 1], ['SAT sin registrar', 1], ['Por descargar', 1], ['Descargado', 1]], [...gs.map((g) => `<tr><td class="nt-largo"><b class="notranslate">${esc(g.nombre)}</b><small>NIT ${esc(g.nit || '—')}</small></td><td class="num">${g.rn ? `<button type="button" class="cr-ver" data-ver="reclamos" data-nombre="${esc(g.nit || g.nombre)}">${fmt.monto(g.r)}</button><small>${g.rn} ${g.rn === 1 ? 'reclamo' : 'reclamos'}</small>` : ''}</td>${c(g.sn, g.s, 'sat', g)}${c(g.vn, g.v, 'notas', g)}${c(g.on, g.o, 'notas', g)}</tr>`)], 'No hay notas ni reclamos en ese período.', tope)}${hay ? `<section class="nt-gr"><h3>${ico('ti-chart-bar')} Gráficas</h3>${graf.join('')}</section>` : ''}</div>`;
    }
    function vReclamos() {
      const xs = recl(); cfg = base({ titulo: 'Reclamos por acreditar', hoja: 'Por reclamar', archivo: 'reclamos_por_acreditar', parametros: par(), columnas: [...colE(), col('Fecha', 'texto', 11), col('Proveedor', 'texto', 34), col('Orden', 'texto', 17), col('Documento', 'texto', 16), col('Código', 'texto', 13), col('Producto', 'texto', 40), col('Motivo', 'texto', 18), col('Cantidad', 'numero', 10), col('Valor en Q', 'monto', 14), col('Observación', 'texto', 30)],
        filas: [...xs.map((d) => ({ valores: [...valE(d), fmt.fechaDia(d.fecha), d.proveedor, d.orden, d.documento, d.codigo, d.producto, tipoTxt(d.tipo), num(d.cantidad), d.q, d.observacion || ''] })), ...(xs.length ? [{ valores: ['Total', ...(varias() ? [''] : []), `${xs.length} reclamo(s)`, '', '', '', '', '', sum(xs.map((d) => num(d.cantidad))), sum(xs.map((d) => d.q)), ''], tipo: 'total' }] : [])] });
      return `<div class="cr-barra" data-elegidos></div>${tabla([['<span class="cr-oculto">Elegir</span>'], ['Fecha'], ['Proveedor'], ['Producto'], ['Motivo'], ['Cantidad', 1], ['Valor', 1], ['Orden']], xs.map((d) => `<tr><td>${ctx.admin ? `<input type="checkbox" data-el="${d.id}" ${elegidos.has(d.id) ? 'checked' : ''} aria-label="${esc(`Elegir ${d.producto}`)}">` : ''}</td><td>${fmt.fechaDia(d.fecha)}${emp(d)}</td><td class="nt-largo notranslate">${esc(d.proveedor)}</td><td class="nt-largo"><b class="notranslate">${esc(d.producto)}</b><small>${esc(d.codigo)}</small></td><td>${tipoTxt(d.tipo)}${d.observacion ? `<small class="notranslate">${esc(d.observacion)}</small>` : ''}</td><td class="num">${uds(d.cantidad)}</td><td class="num">${esc(d.simbolo)} ${fmt.monto(d.valor)}</td><td>${esc(d.orden || '')}<small>${esc(d.documento)}</small></td></tr>`), 'No hay reclamos pendientes. Se crean en Recepción de mercadería, con lo que no se acepta.', tope)}`;
    }
    const elegidosDe = () => D.reclamos.filter((d) => elegidos.has(d.id));
    function barra() {
      const b = ctx.pDet.querySelector('[data-elegidos]'), xs = elegidosDe(); if (!b) return; if (!ctx.admin || !D.reclamos.some((d) => d.estado === 'PENDIENTE')) { b.hidden = true; return; }
      b.innerHTML = xs.length ? `<span>${`Elegidos: ${xs.length}`} · <b>${esc(xs[0].simbolo)} ${fmt.monto(sum(xs.map((d) => num(d.valor))))}</b></span>${boton('acreditar', 'Registrar la nota de crédito', 'ti-receipt-refund', 'primario-sm')}` : `<span>${ico('ti-info-circle')} Elige lo que cubre la nota de crédito del proveedor y regístrala.</span>`;
    }
    function vSat() {
      const xs = sat(); cfg = base({ titulo: 'Notas de la SAT sin registrar', hoja: 'SAT sin registrar', archivo: 'notas_sat_sin_registrar', parametros: par(f.tipo ? [`Tipo: ${DTE[f.tipo]}`] : []), columnas: [...colE(), col('Fecha', 'texto', 11), col('Tipo', 'texto', 16), col('Serie', 'texto', 12), col('Número', 'texto', 14), col('NIT', 'texto', 13), col('Proveedor', 'texto', 40), col('Moneda', 'texto', 8), col('Valor', 'monto', 14), col('Valor en Q', 'monto', 14), col('Autorización', 'texto', 40)],
        filas: [...xs.map((x) => ({ valores: [...valE(x), fmt.fechaDia(x.fecha), DTE[x.tipo], x.serie, x.numero, x.nit, x.proveedor, x.moneda || 'GTQ', num(x.valor), x.q, x.aut] })), ...(xs.length ? [{ valores: ['Total', ...(varias() ? [''] : []), `${xs.length} nota(s)`, '', '', '', '', '', '', sum(xs.map((x) => x.q)), ''], tipo: 'total' }] : [])] });
      return tabla([['Fecha'], ['Tipo'], ['Serie y número'], ['Proveedor'], ['Valor', 1], ['']], xs.map((x) => `<tr><td>${fmt.fechaDia(x.fecha)}${emp(x)}</td><td>${DTE[x.tipo]}</td><td>${esc(x.serie)}-${esc(x.numero)}</td><td class="nt-largo"><span class="notranslate">${esc(x.proveedor)}</span><small>NIT ${esc(x.nit)}</small></td><td class="num">${esc(x.moneda === 'USD' ? '$' : x.moneda && x.moneda !== 'GTQ' ? x.moneda : 'Q')} ${fmt.monto(x.valor)}</td><td class="nm-acc">${!x.proveedor_id ? '<small>El emisor no está en Proveedores</small>' : ctx.admin ? `<button type="button" class="boton primario-sm" data-sat="${x.id}">${ico('ti-file-plus')} Registrar</button>` : ''}</td></tr>`), 'No hay notas de la SAT sin registrar en ese período.', tope);
    }
    function vNotas() {
      const xs = notas(), si = xs.filter((x) => x.estado !== 'ANULADA'); cfg = base({ titulo: 'Notas de proveedores registradas', hoja: 'Registradas', archivo: 'notas_registradas', parametros: par(f.estado ? [`Estado: ${EST[f.estado][0]}`] : []), columnas: [...colE(), col('Nota', 'texto', 8), col('Fecha', 'texto', 11), col('Tipo', 'texto', 17), col('Documento', 'texto', 22), col('Proveedor', 'texto', 36), col('Factura', 'texto', 22), col('Ajuste', 'texto', 16), col('Motivo', 'texto', 36), col('Valor en Q', 'monto', 14), col('Estado', 'texto', 13), col('Póliza', 'texto', 9)],
        filas: [...xs.map((x) => ({ valores: [...valE(x), String(x.numero), fmt.fechaDia(x.fecha), x.signo < 0 ? 'Nota de débito' : 'Nota de crédito', x.documento, x.proveedor, x.factura, x.ajuste || '', x.motivo || '', x.q, EST[x.estado][0], x.partida || ''] })), ...(xs.length ? [{ valores: ['Total', ...(varias() ? [''] : []), '', '', `${si.length} nota(s) sin las anuladas`, '', '', '', '', sum(si.map((x) => x.q)), '', ''], tipo: 'total' }] : [])] });
      return tabla([['Nota'], ['Documento'], ['Proveedor'], ['Factura'], ['Motivo'], ['Valor', 1], ['Estado'], ['']], xs.map((x) => `<tr><td><b>${x.numero}</b><small>${fmt.fechaDia(x.fecha)}${varias() ? ` · ${esc(x.loc_codigo)}` : ''}</small></td><td>${esc(x.documento)}<small>${x.signo < 0 ? 'Nota de débito' : 'Nota de crédito'}</small></td><td class="nt-largo"><span class="notranslate">${esc(x.proveedor)}</span></td><td>${esc(x.factura)}${x.compra ? `<small>Compra ${x.compra}</small>` : ''}</td><td class="nt-largo">${esc(x.motivo || '')}<small>${esc(AJUSTES.find(([k]) => k === x.ajuste)?.[1] || x.ajuste || '')}</small></td><td class="num">${esc(x.simbolo)} ${fmt.monto(x.valor)}</td><td>${marca(x.estado)}${x.partida ? `<small>Póliza ${x.partida}</small>` : ''}</td><td class="nm-acc"><button type="button" class="boton secundario-sm" data-nota="${x.id}">${ico(x.estado === 'VIGENTE' ? 'ti-calculator' : 'ti-external-link')} ${x.estado === 'VIGENTE' ? 'Contabilizar' : 'Abrir'}</button></td></tr>`), 'No hay notas registradas en ese período.', tope);
    }
    // Abre la nota en Notas crédito compras, en su empresa y su fecha.
    function abrirNota(id, loc, fecha) { ctx.sel.loc = loc; ctx.sel.org = ctx.localidad(loc)?.organizacion_id ?? ctx.sel.org; try { sessionStorage.setItem('compras.nota', JSON.stringify({ id, loc, fecha })); } catch { /* sin almacenamiento */ } location.hash = '#/compras/notas-credito-compras'; }

    // Registrar: de una nota de la SAT (sus datos no se cambian) o de los reclamos elegidos (se escribe la nota).
    async function registrar(x, rs) {
      const de = x || rs[0], loc = de.loc, credito = !x || x.tipo !== 'NDEB', mon = x ? ctx.monedas.find((m) => m.iso === (x.moneda || 'GTQ')) : ctx.moneda(de.moneda_id); if (!mon) return window.FIN.aviso('La moneda de la nota no está en el catálogo');
      let provs = [], facturas = [];
      try {
        if (x) { provs = (await dato(sb.from('proveedores').select('id, codigo, nit, nombre_comercial, estado').eq('localidad_id', loc).eq('estado', 'ACTIVO').ilike('nit', `%${x.nit.split('').join('%')}%`).order('codigo'))).filter((p) => nit(p.nit) === x.nit); if (!provs.some((p) => p.id === x.proveedor_id)) provs.unshift({ id: x.proveedor_id, codigo: '', nombre_comercial: x.proveedor }); }
      } catch (e) { return window.FIN.aviso(falta(e)); }
      const sel = { p: x ? x.proveedor_id : de.proveedor_id }, abiertos = () => (credito ? D.reclamos.filter((d) => d.estado === 'PENDIENTE' && d.loc === loc && d.proveedor_id === sel.p && d.moneda_id === mon.id) : []), pre = new Set((rs || []).map((d) => d.id)), total = () => sum(abiertos().filter((d) => pre.has(d.id)).map((d) => num(d.valor)));
      const v = ventana(x ? `Registrar ${DTE[x.tipo].toLowerCase()}` : 'Registrar nota de crédito', x ? `${x.serie}-${x.numero} · ${fmt.fechaDia(x.fecha)} · ${mon.simbolo} ${fmt.monto(x.valor)}` : de.proveedor, `<div class="cr-form">
          ${x ? campo('Proveedor', `<select name="proveedor">${op(provs.map((p) => [p.id, `${p.codigo ? `${p.codigo} · ` : ''}${p.nombre_comercial}`]), sel.p)}</select>`) : `${campo('Serie', '<input name="serie" maxlength="30">')}${campo('Número', '<input name="documento" maxlength="40" required>')}${campo('Fecha de la nota', `<input type="date" name="fecha" value="${h}" max="${h}" required>`)}${campo(`Valor (${esc(mon.simbolo)})`, `<input type="number" name="valor" min="0.01" step="0.01" value="${total().toFixed(2)}" required>`)}${campo('Autorización de la SAT', '<input name="autorizacion" maxlength="60" placeholder="Opcional">')}`}
          ${mon.iso === 'GTQ' ? '' : campo('Tipo de cambio', `<input type="number" name="tipo_cambio" min="0.0001" step="any" value="${mon.cambio}" required>`)}
          ${campo('Motivo del ajuste', `<select name="tipo_ajuste">${op(AJUSTES, pre.size ? 'DEVOLUCIÓN' : 'DESCUENTO')}</select>`)}<div class="cr-ancho" data-fac></div>${campo('Descripción', `<input name="motivo" maxlength="300" value="${pre.size ? 'PRODUCTO NO ACEPTADO EN LA RECEPCIÓN' : ''}" placeholder="Por qué la emitió el proveedor">`).replace('class="campo"', 'class="campo cr-ancho"')}</div><div data-rec></div>`,
      `<button type="button" class="boton secundario-sm" data-c>Cancelar</button><button type="submit" class="boton secundario-sm" value="solo">${ico('ti-device-floppy')} Registrar</button><button type="submit" class="boton primario-sm" value="abrir">${ico('ti-calculator')} Registrar y contabilizar</button>`);
      const form = v.querySelector('form'), g = (n) => form.elements[n]?.value ?? '';
      function rec() { const xs = abiertos(); v.querySelector('[data-rec]').innerHTML = xs.length ? `<h3>Reclamos que cubre esta nota</h3><ul class="cr-rec">${xs.map((d) => `<li><label><input type="checkbox" data-r="${d.id}" ${pre.has(d.id) ? 'checked' : ''}> <b>${uds(d.cantidad)}</b> <span class="notranslate">${esc(d.producto)}</span> · ${tipoTxt(d.tipo)} · ${esc(d.simbolo)} ${fmt.monto(d.valor)}</label></li>`).join('')}</ul>` : ''; }
      async function fac() {
        const c = v.querySelector('[data-fac]'); c.innerHTML = campo('Factura de referencia', '<select name="compra_id" disabled><option value="">Cargando…</option></select>');
        try { facturas = await dato(sb.from('compras_saldo').select('id, numero, serie, documento, fecha_documento, moneda_id, valor_total, pendiente').eq('localidad_id', loc).eq('proveedor_id', sel.p).eq('moneda_id', mon.id).eq('estado', 'ACTIVA').order('fecha_documento', { ascending: false }).limit(300)); } catch { facturas = []; }
        if (c.isConnected) c.innerHTML = campo('Factura de referencia', `<select name="compra_id"><option value="">${facturas.length ? 'Sin factura' : 'El proveedor no tiene facturas registradas'}</option>${op(facturas.map((y) => [y.id, `${[y.serie, y.documento].filter(Boolean).join('-')} · ${fmt.fechaDia(y.fecha_documento)} · ${mon.simbolo} ${fmt.monto(y.valor_total)} · saldo ${fmt.monto(y.pendiente)}`]), '')}</select>`);
      }
      form.addEventListener('change', (e) => { if (e.target.name === 'proveedor') { sel.p = Number(e.target.value); pre.clear(); rec(); fac(); } if (e.target.dataset.r) { const id = Number(e.target.dataset.r); if (e.target.checked) pre.add(id); else pre.delete(id); if (!x) form.elements.valor.value = total().toFixed(2); } });
      form.addEventListener('submit', async (e) => {
        e.preventDefault(); const abrir = e.submitter?.value === 'abrir', bs = v.querySelectorAll('footer button'); bs.forEach((b) => { b.disabled = true; }); v.error('');
        const { data, error } = await sb.rpc('com_nc_registrar', { p: { sat_id: x?.id ?? null, localidad_id: loc, proveedor_id: sel.p, moneda_id: mon.id, tipo_cambio: Number(g('tipo_cambio')) || 1, serie: g('serie'), documento: g('documento'), autorizacion: g('autorizacion'), fecha: x ? null : g('fecha'), valor: x ? null : Number(g('valor')), compra_id: Number(g('compra_id')) || null, tipo_ajuste: g('tipo_ajuste'), motivo: g('motivo').trim().toUpperCase() || null, reclamos: [...pre] } });
        if (error) { bs.forEach((b) => { b.disabled = false; }); return v.error(error); }
        v.cerrar(); window.FIN.aviso(`Nota ${data.numero} registrada. ${abrir ? 'Falta contabilizarla y descargarla' : 'Queda por descargar'}`); if (abrir) return abrirNota(data.id, loc, data.fecha); cargar();
      });
      rec(); fac();
    }

    cont.addEventListener('change', (e) => {
      const n = e.target.name, v = e.target.value; if (e.target.dataset.el) { const id = Number(e.target.dataset.el), d = D.reclamos.find((y) => y.id === id), otro = elegidosDe()[0]; if (e.target.checked && otro && (otro.proveedor_id !== d.proveedor_id || otro.loc !== d.loc || otro.moneda_id !== d.moneda_id)) { e.target.checked = false; return window.FIN.aviso('Una nota cubre reclamos de un solo proveedor, empresa y moneda'); } if (e.target.checked) elegidos.add(id); else elegidos.delete(id); return barra(); }
      if (!e.target.closest('.bk-filtros')) return; if (n === 'loc' || n === 'org') { ctx.cambioOrgLoc(e); return cargar(); } if (n === 'alcance') { f.alcance = v; return cargar(); } if (n === 'estado' || n === 'tipo') { f[n] = v; return pintar(); }
      if ((n === 'desde' || n === 'hasta') && v) { f[n] = v; if (f.desde > f.hasta) { if (n === 'desde') f.hasta = v; else f.desde = v; } if (sumar(f.desde, 1100) < f.hasta) { if (n === 'desde') f.hasta = sumar(v, 1100); else f.desde = sumar(v, -1100); } cargar(); }
    });
    cont.addEventListener('input', (e) => { if (e.target.name === 'q') { f.q = e.target.value; tope = TOPE; if (D) pintar(); } });
    cont.addEventListener('click', (e) => {
      const q = (s) => e.target.closest(s), x = q('[data-exp]'); if (x) return D && cfg && exportar(cfg, x.dataset.exp, true); if (!D && !q('[data-accion="actualizar"]')) return;
      const t = q('[data-tab]'); if (t) { tab = t.dataset.tab; f.estado = ''; f.tipo = ''; tope = TOPE; filtros(); return pintar(); } const w = q('[data-ver]'); if (w) { tab = w.dataset.ver; f.q = w.dataset.nombre; tope = TOPE; filtros(); return pintar(); }
      const s = q('[data-sat]'); if (s) return registrar(D.sat.find((y) => y.id === Number(s.dataset.sat))); const n = q('[data-nota]'); if (n) { const y = D.notas.find((z) => z.id === Number(n.dataset.nota)); return abrirNota(y.id, y.loc, y.fecha); }
      const a = q('[data-accion]')?.dataset.accion; if (a === 'actualizar') return cargar(); if (a === 'mas') { tope += 500; return pintar(); } if (a === 'acreditar') return registrar(null, elegidosDe());
      if (a === 'etiquetas') { if (varias()) return window.FIN.aviso('Elige «Esta empresa» para imprimir etiquetas'); return window.ETIQUETAS.deDocumento(ctx.sel.loc, 'Reclamos por acreditar', recl()); }
    });
    iniciar();
  };
})();
