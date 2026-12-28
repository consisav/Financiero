// Lotificaciones (scripts 682 y 683): utilidades comunes (window.LOT), estructura de la organización y catálogos.
//   LOT.registro: lista a la izquierda y detalle con pestañas; LOT.listado: documentos de un período;
//   LOT.comun: acciones de recibos, facturas y desembolsos, las mismas en todas las pantallas.
(function () {
  const C = window.CRE, { esc, fmt, num, r2, Q, icono, boton, marca, dato, aviso, hoy } = C;
  const dia = (f) => (f ? fmt.fechaDia(String(f).slice(0, 10)) : ''), suma = (xs, f) => r2(xs.reduce((t, x) => t + num(f(x)), 0));
  const falta = (e) => (['PGRST202', 'PGRST205', '42P01', '42883'].includes(e?.code) && /lot_/.test(e.message || '') ? new Error('Falta instalar los scripts 682, 683 y 684 (Lotificaciones) en Supabase.') : e);
  const rpc = (ctx, fn, p) => C.rpc(ctx, fn, p).catch((e) => { throw falta(e); });
  const leer = (ctx, t, orden = 'codigo', filtro) => C.leerTodo(() => { const q = ctx.sb.from(t).select('*').eq('localidad_id', ctx.sel.loc).order(orden).order('id'); return filtro ? filtro(q) : q; }).catch((e) => { throw falta(e); });
  const uno = (ctx, t, id) => dato(ctx.sb.from(t).select('*').eq('id', id).single());
  const edita = () => !!window.FIN.puedeEditarModulo?.('lotificaciones');
  const pantalla = (cont, op) => { const ctx = C.pantalla(cont, op); ctx.ed = edita(); return ctx; };
  const M = (t, f) => [t, 'monto', (x) => num(f(x))], TX = (t, f, h) => [t, 'texto', f, h], N = (t, f) => [t, 'entero', (x) => num(f(x))];
  const ibtn = (a, id, t, i, cls = '') => `<button type="button" class="icono-boton ${cls}" data-a="${a}" data-i="${id}" title="${t}" aria-label="${t}">${icono(i)}</button>`;
  const ir = (p, id, t) => `<a class="rp-enlace" href="#/lotificaciones/${p}/${id}">${esc(t || '')}</a>`, irA = (p, id) => { location.hash = `#/lotificaciones/${p}/${id}`; };
  const panel = (ctx, kpis, k = 'cre-k4') => { ctx.pDet.innerHTML = `<div class="cre-panel"><div class="ec-kpis ${k}">${kpis}</div><div class="cre-hueco"></div></div>`; return ctx.pDet.querySelector('.cre-hueco'); };
  const cargando = (s) => { s.innerHTML = '<p class="tk-vacio">Cargando…</p>'; };
  const conAcc = (cols, f) => [...cols, ['', 'texto', () => '', f]], sin = (cols, ...ts) => cols.filter(([t]) => !ts.includes(t)), planas = (cols) => cols.map((c) => c.slice(0, 3));
  const bancos = async (ctx) => { const bancarias = (await C.leerTodo(() => ctx.sb.from('cuentas_bancarias').select('*, monedas(iso)').eq('localidad_id', ctx.sel.loc).order('id'))).filter((b) => b.activo !== false && b.monedas?.iso === 'GTQ'); return { bancarias, una: bancarias.length === 1 ? bancarias[0].id : undefined }; }; // Solo cuentas en quetzales
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'], mesT = (m) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`, inicioMes = (f) => `${f.slice(0, 7)}-01`;
  const ultimosMeses = (n = 25) => Array.from({ length: n }, (_, i) => C.sumaMeses(inicioMes(hoy()), -i)).map((m) => [m, mesT(m)]);
  const FINANCIA = { PROPIO: 'Propio, con cuotas', BANCO: 'Banco (desembolso)', CONTADO: 'Contado' }, FREC = ['MENSUAL', 'BIMESTRAL', 'TRIMESTRAL', 'CUATRIMESTRAL'];

  // ---------------- Columnas ----------------
  const anul = (x, k = 'valor') => (x.estado === 'ANULADO' ? 0 : x[k]);
  const formaDe = (x) => [['Efectivo', 'efectivo'], ['Cheque', 'cheque'], ['Depósito', 'deposito'], ['Transferencia', 'transferencia']].filter(([, k]) => num(x[k])).map(([t]) => t).join(', ');
  const lnk = { lote: (x) => ir('lot-lotes', x.lote_id, x.lote_codigo), contrato: (x) => (x.contrato_id ? ir('lot-contratos', x.contrato_id, x.contrato) : '') };
  const COLS = {
    recibo: () => [TX('Fecha', (x) => dia(x.fecha)), TX('Recibo', (x) => x.recibo), TX('Contrato', (x) => x.contrato || '', lnk.contrato), TX('Lote', (x) => x.lote_codigo, lnk.lote), TX('Cliente', (x) => x.cliente), TX('Concepto', (x) => x.concepto), TX('Forma de pago', formaDe), TX('Documento', (x) => x.documento || ''),
      M('Capital Q', (x) => anul(x, 'capital')), M('Interés Q', (x) => anul(x, 'interes')), M('Otros Q', (x) => anul(x, 'otros')), M('Ingreso Q', (x) => (x.movimiento === 'INGRESO' ? anul(x) : 0)), M('Egreso Q', (x) => (x.movimiento === 'EGRESO' ? anul(x) : 0)), TX('Estado', (x) => x.estado, (x) => estadoRecibo(x))],
    factura: () => [TX('Fecha', (x) => dia(x.fecha)), TX('Tipo', (x) => ({ VENTA: 'Venta', SERVICIOS: 'Servicios', 'NOTA DE CRÉDITO': 'Nota de crédito' })[x.tipo]), TX('Número', (x) => x.factura), TX('Lote', (x) => x.lote_codigo, lnk.lote), TX('Cliente', (x) => x.cliente), TX('Concepto', (x) => x.concepto), TX('Vence', (x) => dia(x.vence)), TX('Factura electrónica', (x) => x.fel || ''),
      M('Sin IVA Q', (x) => anul(x) - anul(x, 'iva')), M('IVA Q', (x) => anul(x, 'iva')), M('Valor Q', (x) => anul(x)), TX('Estado', (x) => x.estado, (x) => marca(x.estado))],
    desembolso: () => [TX('Fecha', (x) => dia(x.fecha)), TX('Número', (x) => x.codigo), TX('Contrato', (x) => x.contrato, lnk.contrato), TX('Lote', (x) => x.lote_codigo, lnk.lote), TX('Cliente', (x) => x.cliente), TX('Cuenta bancaria', (x) => x.cuenta_bancaria || ''), TX('Documento', (x) => x.documento || ''), M('Al contrato Q', (x) => anul(x, 'al_contrato')), M('Otros Q', (x) => anul(x) - anul(x, 'al_contrato')), M('Valor Q', (x) => anul(x)), TX('Estado', (x) => x.estado, (x) => estadoRecibo(x))],
    cuota: () => [N('No.', (x) => x.numero), TX('Tipo', (x) => ({ RESERVA: 'Reserva', ENGANCHE: 'Enganche', CUOTA: 'Cuota', DESEMBOLSO: 'Desembolso' })[x.tipo]), TX('Fecha', (x) => dia(x.fecha)), M('Capital Q', (x) => x.capital), M('Interés Q', (x) => x.interes), M('Cuota Q', (x) => x.valor), M('Pagado Q', (x) => x.pagado), M('Saldo Q', (x) => x.saldo), ['Saldo de capital Q', 'numero', (x) => num(x.saldo_capital), (x) => fmt.monto(num(x.saldo_capital))], TX('Estado', (x) => x.situacion, (x) => marca(x.situacion))],
    contrato: () => [TX('Contrato', (x) => x.codigo, (x) => ir('lot-contratos', x.id, x.codigo)), TX('Lote', (x) => x.lote_codigo, lnk.lote), TX('Proyecto', (x) => x.urbanizacion), TX('Cliente', (x) => x.cliente), TX('Fecha', (x) => dia(x.fecha_compra)), M('Precio Q', (x) => x.precio_venta), M('Pagado Q', (x) => x.pagado), M('Saldo Q', (x) => x.saldo), M('Vencido Q', (x) => x.vencido), TX('Estado', (x) => x.situacion, (x) => marca(x.situacion))],
    lote: () => [TX('Lote', (x) => x.codigo, (x) => ir('lot-lotes', x.id, x.codigo)), TX('Proyecto', (x) => x.urbanizacion), TX('Fase', (x) => x.fase), TX('Tipo de inmueble', (x) => x.tipo_casa || ''), ['Área m²', 'numero', (x) => num(x.area)], M('Valor Q', (x) => x.valor), TX('Finca, folio y libro', (x) => [x.finca, x.folio, x.libro].filter(Boolean).join(' / ')), TX('Cliente', (x) => x.cliente || ''), TX('Contrato', (x) => (x.contrato_numero ? String(x.contrato_numero) : '')), TX('Estado', (x) => x.estado, (x) => estadoLote(x.estado))],
    cobro: () => [TX('Mes', (x) => `${String(x.mes).padStart(2, '0')}/${x.anio}`), TX('Lote', (x) => x.lote_codigo, lnk.lote), TX('Cliente', (x) => x.cliente), TX('Factura', (x) => x.factura || ''), TX('Vence', (x) => dia(x.vence)), M('Servicios Q', (x) => x.servicios), M('Exceso Q', (x) => x.exceso), M('Mora Q', (x) => x.mora), M('Reconexión Q', (x) => x.reconexion), M('Otros Q', (x) => x.adicional), M('Valor Q', (x) => x.valor), M('Pagado Q', (x) => x.pagado), M('Saldo Q', (x) => x.saldo), TX('Estado', (x) => x.situacion, (x) => marca(x.situacion))]
  };
  const pinta = (t, c) => `<span class="pc-marca ${c}">${esc(t)}</span>`;
  const estadoRecibo = (x) => (x.estado === 'APLICADO' ? pinta(x.movimiento === 'EGRESO' ? 'DEVUELTO' : 'APLICADO', 'aprobada') : x.estado === 'VIGENTE' ? pinta('SIN APLICAR', 'pendiente') : marca(x.estado));
  const estadoLote = (e) => pinta(e, { INVENTARIO: 'consulta', RESERVADO: 'pendiente', FINANCIADO: 'aprobada', CANCELADO: 'editando', VENDIDO: 'editando', SUSPENDIDO: 'anulada' }[e] || 'consulta');

  // ---------------- Contabilización de una operación ----------------
  function verPartida(ctx, origen, id, titulo, despues) {
    C.ventana({ titulo: 'Contabilización', sub: titulo, ancho: 'cre-ancho', html: () => '<div class="csc-ventana cas-caja"><p class="tk-vacio">Cargando…</p></div>' });
    const caja = document.querySelector('.csc-ventana');
    const ver = async () => { let h; try { h = C.asiento(await rpc(ctx, 'lot_partida_vista', { p_origen: origen, p_id: id }), `${origen}:${id}`, titulo, ctx.ed); } catch (e) { h = `<p class="cre-aviso">${esc(C.texto(e))}</p>`; } if (caja.isConnected) caja.innerHTML = h; };
    caja.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-a="contabilizar"]'); if (!b) return; e.stopPropagation(); b.disabled = true;
      try { await rpc(ctx, 'lot_contabilizar', { p_origen: origen, p_id: id }); await ver(); await despues?.(); } catch (x) { aviso(C.texto(x)); b.disabled = false; }
    });
    return ver();
  }
  // Texto para el aviso: la partida que generó la operación o por qué quedó pendiente.
  async function partidaDe(ctx, origen, id) {
    try { const v = await rpc(ctx, 'lot_partida_vista', { p_origen: origen, p_id: id }), p = (v.partidas || []).find((x) => x.estado === 'VIGENTE' && !x.reversion); return p ? ` · partida ${p.numero} de ${p.mes}/${p.anio}` : v.error ? ` · partida pendiente: ${v.error}` : ''; } catch { return ''; }
  }

  // ---------------- Impresos ----------------
  const op = (ctx, mas) => ({ locId: ctx.sel.loc, orgId: ctx.sel.org, ...mas }), letras = (n) => window.BANCOS.enLetras?.(num(n)) || '';
  async function imprimirRecibo(ctx, id) {
    const x = await uno(ctx, 'lot_recibos_resumen', id), ap = await C.leerTodo(() => ctx.sb.from('lot_aplicaciones').select('*, lot_cuotas(numero, tipo, fecha), lot_cobros(anio, mes, clase, observaciones)').eq('recibo_id', id).order('id')), ing = x.movimiento === 'INGRESO';
    C.imprimir(`Recibo ${x.recibo}`, `${C.impEST}<h1>Recibo ${ing ? 'de caja' : 'de devolución'} No. ${esc(x.recibo)}</h1><h2>${x.contrato ? `Contrato: ${esc(x.contrato)} · ` : ''}Lote: ${esc(x.lote_codigo)} · Estado: ${esc(x.estado === 'VIGENTE' ? 'SIN APLICAR' : x.estado)}</h2>${C.impG([[ing ? 'Recibimos de' : 'Pagamos a', `${x.cliente_codigo} · ${x.cliente}`, 1], ['La cantidad de', letras(x.valor), 1], ['Por concepto de', x.concepto, 1], ['Proyecto', x.urbanizacion, 1], ['Fecha', dia(x.fecha)], ['Valor', Q(x.valor)], ['Forma de pago', formaDe(x)], ['Documento', x.documento], ['Recibo físico', x.recibo_fisico]])}
      ${ap.length || num(x.otros) ? C.impT(['Aplicado a', 'Fecha', 'Capital', 'Interés', 'Total'], [...ap.map((a) => [a.lot_cuotas ? `${a.lot_cuotas.tipo} ${a.lot_cuotas.numero}` : a.lot_cobros.clase === 'MES' ? 'SERVICIOS DEL MES' : a.lot_cobros.observaciones || 'COBRO ADICIONAL', a.lot_cuotas ? dia(a.lot_cuotas.fecha) : `${a.lot_cobros.mes}/${a.lot_cobros.anio}`, Math.abs(num(a.capital)), Math.abs(num(a.interes)), Math.abs(num(a.valor))]), ...(num(x.otros) ? [[x.otros_concepto || 'OTROS COBROS', '', num(x.otros), 0, num(x.otros)]] : [])]) : ''}<div class="firmas"><div>${ing ? 'Recibido por' : 'Entregado por'}</div><div>${esc(x.cliente)}</div></div>`, op(ctx));
  }
  async function imprimirFactura(ctx, id) {
    const x = await uno(ctx, 'lot_facturas_resumen', id), ls = x.lineas || [], n = { VENTA: 'Factura de venta', SERVICIOS: 'Factura de servicios', 'NOTA DE CRÉDITO': 'Nota de crédito' }[x.tipo];
    C.imprimir(`${n} ${x.factura}`, `${C.impEST}<h1>${n} No. ${esc(x.factura)}</h1><h2>Lote: ${esc(x.lote_codigo)} · ${esc(x.urbanizacion)} · Estado: ${esc(x.estado)}</h2>${C.impG([['Cliente', `${x.cliente_codigo} · ${x.cliente}`, 1], ['NIT', x.cliente_nit], ['Dirección', x.cliente_direccion], ['Fecha', dia(x.fecha)], ['Vence', dia(x.vence)], ['Factura electrónica', x.fel], ['Contrato', x.contrato], ['Concepto', x.concepto, 1], ['En letras', letras(x.valor), 1]])}
      ${C.impT(['Descripción', 'Valor'], [...ls.map((l) => [l.concepto, num(l.valor)]), ['TOTAL', num(x.valor)]])}<p class="t">Valor sin IVA ${Q(num(x.valor) - num(x.iva))} · IVA ${Q(x.iva)}.</p>${x.tipo === 'SERVICIOS' && num(x.saldo_anterior) ? `<p class="t">Saldo anterior ${Q(x.saldo_anterior)} · total por pagar ${Q(num(x.saldo_anterior) + num(x.valor))}.</p>` : ''}${x.fel ? '' : '<p class="t">Este documento no sustituye a la factura electrónica.</p>'}`, op(ctx));
  }
  async function imprimirDesembolso(ctx, id) {
    const x = await uno(ctx, 'lot_desembolsos_resumen', id), ls = await C.leerTodo(() => ctx.sb.from('lot_desembolso_lineas').select('*, lot_conceptos_desembolso(nombre)').eq('desembolso_id', id).order('id'));
    C.imprimir(`Desembolso ${x.codigo}`, `${C.impEST}<h1>Desembolso bancario No. ${esc(x.codigo)}</h1><h2>Contrato: ${esc(x.contrato)} · Lote: ${esc(x.lote_codigo)} · Estado: ${esc(x.estado)}</h2>${C.impG([['Cliente', x.cliente, 1], ['Fecha', dia(x.fecha)], ['Cuenta bancaria', x.cuenta_bancaria], ['Documento', x.documento], ['Nota de crédito en Bancos', x.nota_folio ? `Folio ${x.nota_folio}` : ''], ['En letras', letras(x.valor), 1], ['Observaciones', x.observaciones, 1]])}${C.impT(['Concepto', 'Valor'], [...ls.map((l) => [l.lot_conceptos_desembolso.nombre, num(l.valor)]), ['TOTAL', num(x.valor)]])}`, op(ctx));
  }

  // ---------------- Acciones de documentos ----------------
  const accRecibo = (x, ed) => `${ibtn('z_partida', x.id, 'Ver contabilización', 'ti-book-2')}${ibtn('z_imprimir', x.id, 'Imprimir', 'ti-printer')}${!ed || x.estado === 'ANULADO' ? '' : `${x.estado === 'VIGENTE' ? ibtn('z_aplicar', x.id, 'Aplicar a las cuotas', 'ti-check') : x.movimiento === 'INGRESO' && x.clase === 'CONTRATO' ? ibtn('z_revertir', x.id, 'Quitar la aplicación', 'ti-arrow-back-up') : ''}${x.movimiento === 'INGRESO' && !x.movimiento_id && num(x.valor) > num(x.efectivo) ? ibtn('z_depositar', x.id, 'Registrar el depósito en Bancos', 'ti-building-bank') : ''}${ibtn('z_anular', x.id, 'Anular', 'ti-ban', 'rp-peligro')}`}`;
  const accFactura = (x, ed) => `${ibtn('f_partida', x.id, 'Ver contabilización', 'ti-book-2')}${ibtn('f_imprimir', x.id, 'Imprimir', 'ti-printer')}${ed && x.estado === 'OPERADO' ? `${ibtn('f_fel', x.id, 'Factura electrónica', 'ti-file-certificate')}${ibtn('f_anular', x.id, 'Anular', 'ti-ban', 'rp-peligro')}` : ''}`;
  const accDesembolso = (x, ed) => `${ibtn('d_partida', x.id, 'Ver contabilización', 'ti-book-2')}${ibtn('d_imprimir', x.id, 'Imprimir', 'ti-printer')}${ed && x.estado !== 'ANULADO' ? ibtn('d_anular', x.id, 'Anular', 'ti-ban', 'rp-peligro') : ''}`;
  const motivo = (titulo, sub, nota, guardar, mas = []) => C.ventana({ titulo, sub, nota, textoBoton: 'Anular', campos: [...mas, { k: 'motivo', t: 'Motivo', tipo: 'area', req: true, ancho: 4 }], guardar });
  async function comun(a, el, ctx, D, despues) {
    if (!/^[zfd]_/.test(a)) return false;
    const id = Number(el.dataset.i), x = (a[0] === 'z' ? D?.zs : a[0] === 'f' ? D?.fs : D?.ds)?.find((y) => y.id === id); if (!x) return false;
    const listo = async (t) => { aviso(t); await despues(); };
    if (a === 'z_partida') await verPartida(ctx, 'RECIBO', id, `Recibo ${x.recibo} · ${Q(x.valor)}`, despues);
    if (a === 'z_imprimir') await imprimirRecibo(ctx, id);
    if (a === 'z_aplicar') { await rpc(ctx, 'lot_recibo_aplicar', { p_id: id }); await listo(`Recibo aplicado${await partidaDe(ctx, 'RECIBO', id)}`); }
    if (a === 'z_revertir') { if (!confirm(`¿Quitar la aplicación del recibo ${x.recibo}? Las cuotas vuelven a quedar pendientes y se anula su partida; el recibo se conserva sin aplicar.`)) return true; await rpc(ctx, 'lot_recibo_revertir', { p_id: id }); await listo('El recibo quedó sin aplicar'); }
    if (a === 'z_depositar') C.ventana({ titulo: 'Registrar depósito en Bancos', sub: `Recibo ${x.recibo} · ${Q(num(x.valor) - num(x.efectivo))}`, nota: 'Se crea en Caja y Bancos con la misma partida del recibo.', valor: { doc: x.documento }, textoBoton: 'Registrar', campos: [{ k: 'doc', t: 'No. de depósito', req: true, ancho: 4 }], guardar: async (v) => { await rpc(ctx, 'lot_recibo_depositar', { p_id: id, p_documento: v.doc }); await listo('Depósito registrado en Bancos'); } });
    if (a === 'z_anular') { const ms = (await leer(ctx, 'lot_motivos')).filter((m) => m.activo); motivo('Anular recibo', `No. ${x.recibo} · ${Q(x.valor)}`, 'Se devuelve el saldo, se anula su partida y su documento de Bancos.', async (v) => { await rpc(ctx, 'lot_recibo_anular', { p_id: id, p_motivo: v.motivo, p_motivo_id: v.motivo_id }); await listo('Recibo anulado'); }, [{ k: 'motivo_id', t: 'Tipo de motivo', tipo: 'sel', op: ms.map((m) => [m.id, m.nombre]), ancho: 4 }]); }
    if (a === 'f_partida') await verPartida(ctx, 'FACTURA', id, `Documento ${x.factura} · ${Q(x.valor)}`, despues);
    if (a === 'f_imprimir') await imprimirFactura(ctx, id);
    if (a === 'f_fel') C.ventana({ titulo: 'Factura electrónica', sub: `Documento ${x.factura} · ${Q(x.valor)}`, nota: 'Serie y número del documento certificado en la SAT.', valor: { fel: x.fel }, campos: [{ k: 'fel', t: 'Serie y número', ancho: 4, max: 80 }], guardar: async (v) => { await rpc(ctx, 'lot_factura_fel', { p_id: id, p_fel: v.fel || '' }); await listo('Guardado'); } });
    if (a === 'f_anular') motivo('Anular documento', `No. ${x.factura} · ${Q(x.valor)}`, x.tipo === 'SERVICIOS' ? 'El cobro del mes vuelve a quedar proyectado y se anula su partida.' : 'También se anula su partida.', async (v) => { await rpc(ctx, 'lot_factura_anular', { p_id: id, p_motivo: v.motivo }); await listo('Documento anulado'); });
    if (a === 'd_partida') await verPartida(ctx, 'DESEMBOLSO', id, `Desembolso ${x.codigo} · ${Q(x.valor)}`, despues);
    if (a === 'd_imprimir') await imprimirDesembolso(ctx, id);
    if (a === 'd_anular') motivo('Anular desembolso', `No. ${x.codigo} · ${Q(x.valor)}`, 'Se devuelve el saldo al contrato y se anulan su partida y su nota de crédito.', async (v) => { await rpc(ctx, 'lot_desembolso_anular', { p_id: id, p_motivo: v.motivo }); await listo('Desembolso anulado'); });
    return true;
  }

  // ---------------- Registro con lista y detalle ----------------
  // o: { id, titulo, icono, grupo, f, tab, claves, vacio, cols, filtros(xs), leer(ctx), filtrar(x, f), tarjeta(x), cab(x), estado(x), kpis(x, h), tabs(x, h), pie(x, ctx, h), hijo(ctx, x), ver(s, tab, x, h, ctx), nuevo, textoNuevo, accion(a, el, ctx, x, h, rec), cambio }
  function registro(o) {
    window.PANTALLAS[o.id] = (cont, _m, extra) => {
      let xs = [], h = null, tab = o.tab, cual = null; const actual = () => xs.find((x) => x.id === cual);
      const recargar = (ctx, f) => async (id) => { h = null; if (id) f.sel = id; await ctx.recargar(); };
      const detalle = (ctx) => {
        const x = actual(), s0 = ctx.pDet, tabs = o.tabs(x, h), ks = o.kpis(x, h); if (!tabs.some(([k]) => k === tab)) tab = tabs[0][0];
        s0.innerHTML = `<div class="cre-panel"><header class="cre-cab"><div>${o.cab(x)}</div>${o.estado ? o.estado(x) : marca(x.situacion || x.estado)}</header><div class="ec-kpis cre-k${ks.length}">${ks.map(([t, v, c]) => C.kpi(t, v, c || '')).join('')}</div>${C.pestanas(tabs, tab)}<section class="cre-tab"></section><footer class="cre-acc">${o.pie(x, ctx, h)}</footer></div>`;
        const s = s0.querySelector('.cre-tab'); if (!h) return cargando(s); o.ver(s, tab, x, h, ctx);
      };
      pantalla(cont, {
        titulo: o.titulo, icono: o.icono, grupo: o.grupo, dos: true, f: { ...(o.f || {}), sel: Number(extra) || null },
        filtros: (ctx, f) => [o.filtros(xs, f), `${ctx.ed && o.nuevo ? boton('nuevo', o.textoNuevo || 'Nuevo', 'ti-plus', { p: 1 }) : ''}${C.EXP}`],
        cargar: async (ctx, f) => { xs = await o.leer(ctx); h = null; const y = xs.find((x) => x.id === f.sel); if (y && !o.filtrar(y, f)) Object.keys(o.f || {}).forEach((k) => { f[k] = ''; }); },
        pintar: async (ctx, f) => {
          const ys = C.buscar(xs.filter((x) => o.filtrar(x, f)), f.q, ...o.claves); ctx.vis = ys; if (!ys.some((x) => x.id === f.sel)) f.sel = ys[0]?.id ?? null; cual = f.sel;
          C.lista(ctx.pMae, ys, o.tarjeta, f.sel, o.vacio);
          if (!cual) { ctx.pDet.innerHTML = ctx.vacio(o.vacio, o.icono); return; }
          if (h?.id !== cual) { const id = cual; h = null; detalle(ctx); const n = await o.hijo(ctx, actual()); if (id !== cual) return; h = { ...n, id }; }
          detalle(ctx);
        },
        cambio: (e, ctx) => h && o.cambio?.(e, ctx, actual(), h),
        clic: (e, ctx) => { const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; detalle(ctx); } },
        accion: async (a, el, ctx, f) => {
          const x = actual(), rec = recargar(ctx, f);
          if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo: o.titulo, cols: planas(o.cols()), filas: ctx.vis });
          if (a === 'nuevo') return o.nuevo(ctx, rec);
          if (h && await comun(a, el, ctx, h, rec)) return;
          if (x && h) return o.accion(a, el, ctx, x, h, rec);
        }
      });
    };
  }
  // ---------------- Documentos de un período ----------------
  // o: { id, titulo, icono, grupo, vista, clave (zs, fs o ds), filtro(q), cols, acc, extra(), si(x, f), claves, kpis(vivos), botones(ctx), accion, vacio, f }
  function listado(o) {
    window.PANTALLAS[o.id] = (cont) => {
      let xs = [];
      pantalla(cont, { titulo: o.titulo, icono: o.icono, grupo: o.grupo, f: { desde: C.sumaMeses(inicioMes(hoy()), -2), hasta: hoy(), estado: '', ...(o.f || {}) },
        filtros: (ctx) => [`${C.fFecha('desde', 'Desde', 1)}${C.fFecha('hasta', 'Hasta', 1)}${o.extra()}${C.fBuscar(o.ph || 'Cliente, lote o contrato')}`, `${ctx.ed ? o.botones?.(ctx) || '' : ''}${C.EXP}`],
        cargar: async (ctx, f) => { xs = (await leer(ctx, o.vista, 'fecha', (q) => (o.filtro ? o.filtro(q) : q).gte('fecha', f.desde || '1900-01-01').lte('fecha', f.hasta || '2999-12-31'))).reverse(); },
        pintar: (ctx, f) => {
          const ys = C.buscar(xs.filter((x) => (!f.estado || x.estado === f.estado) && (!o.si || o.si(x, f))), f.q, ...o.claves); ctx.vis = ys;
          C.tabla(panel(ctx, o.kpis(ys.filter((x) => x.estado !== 'ANULADO')).map(([t, v]) => C.kpi(t, v)).join('')), conAcc(o.cols(), (x) => o.acc(x, ctx.ed)), ys, { total: true, mantener: true, vacio: o.vacio });
        },
        accion: async (a, el, ctx, f) => {
          if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo: o.titulo, cols: planas(o.cols()), filas: ctx.vis, parametros: [`Del ${dia(f.desde)} al ${dia(f.hasta)}`] });
          if (await comun(a, el, ctx, { [o.clave]: xs }, () => ctx.recargar())) return; await o.accion?.(a, el, ctx, f);
        } });
    };
  }
  const guardarFila = async (ctx, tabla, v, id, ks) => { const y = Object.fromEntries(ks.map((k) => [k, v[k] === '' || v[k] === undefined ? null : v[k]])); return dato(id ? ctx.sb.from(tabla).update(y).eq('id', id).select('*').single() : ctx.sb.from(tabla).insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, ...y }).select('*').single()).catch((e) => { throw e.code === '23505' ? new Error('Ya existe un registro con ese código') : falta(e); }); };
  const borrar = async (ctx, tabla, x, rec) => { if (!confirm(`¿Quitar ${x.codigo}${x.nombre ? ` · ${x.nombre}` : ''}? No se puede deshacer.`)) return; const { error } = await ctx.sb.from(tabla).delete().eq('id', x.id); if (error) return aviso(error.code === '23503' ? 'Tiene registros relacionados: no se puede quitar' : C.texto(error)); aviso('Registro quitado'); await rec(); };
  // Lee un CSV o Excel y devuelve objetos con los encabezados sin tildes y en minúsculas.
  async function archivo(f) {
    let filas; const plano = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (/\.xlsx?$/i.test(f.name)) { const X = await window.CARGA_SAT.libreria(), w = X.read(await f.arrayBuffer(), { type: 'array' }); filas = X.utils.sheet_to_json(w.Sheets[w.SheetNames[0]], { header: 1, raw: false, dateNF: 'yyyy-mm-dd', defval: '' }); }
    else {
      const b = await f.arrayBuffer(); let t = new TextDecoder('utf-8').decode(b); if (t.includes('�')) t = new TextDecoder('windows-1252').decode(b); t = t.replace(/^﻿/, '');
      const s = (t.split('\n')[0].match(/;/g) || []).length ? ';' : t.split('\n')[0].includes('\t') ? '\t' : ','; filas = [[]]; let c = '', d = false;
      for (let i = 0; i < t.length; i++) { const k = t[i]; if (d) { if (k === '"') { if (t[i + 1] === '"') { c += k; i++; } else d = false; } else c += k; } else if (k === '"') d = true; else if (k === s) { filas.at(-1).push(c); c = ''; } else if (k === '\n') { filas.at(-1).push(c.replace(/\r$/, '')); c = ''; filas.push([]); } else c += k; }
      filas.at(-1).push(c);
    }
    filas = filas.filter((x) => x.some((y) => String(y ?? '').trim())); if (filas.length < 2) throw new Error('El archivo no tiene filas');
    const cab = filas[0].map(plano); return filas.slice(1).map((x) => Object.fromEntries(cab.map((k, i) => [k, String(x[i] ?? '').trim()])));
  }
  const fecha = (t) => { let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`; m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(t); return m ? `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : null; };
  const numero = (t) => Number(String(t ?? '').replace(/[Qq,\s]/g, '')) || 0;
  const subir = (a, t) => `<label class="boton secundario-sm cre-subir">${icono('ti-upload')} ${t}<input type="file" accept=".csv,.txt,.xls,.xlsx" data-archivo="${a}" aria-label="${t}"></label>`;
  const verErrores = (titulo, hechas, xs) => C.ventana({ titulo, sub: `${hechas} fila(s) guardadas · ${xs.length} con error`, ancho: 'cre-ancho', html: () => `<div class="cre-errores"><table><thead><tr><th>Fila</th><th>Lote</th><th>Motivo</th></tr></thead><tbody>${xs.slice(0, 200).map((x) => `<tr><td>${x.fila ?? ''}</td><td>${esc(x.lote || '')}</td><td>${esc(x.motivo)}</td></tr>`).join('')}</tbody></table></div>` });

  const L = window.LOT = { dia, suma, rpc, leer, uno, edita, pantalla, M, TX, N, ibtn, ir, irA, panel, cargando, conAcc, sin, planas, bancos, MESES, mesT, inicioMes, ultimosMeses, FINANCIA, FREC, COLS, formaDe, pinta, estadoRecibo, estadoLote, verPartida, partidaDe, op, letras, imprimirRecibo, imprimirFactura, imprimirDesembolso, accRecibo, accFactura, accDesembolso, motivo, comun, registro, listado, guardarFila, borrar, archivo, fecha, numero, subir, verErrores };

  // ---------------- Catálogos ----------------
  const sig = (f) => Math.max(0, ...f.map((x) => Number(x.codigo) || 0)) + 1, GRUPO = 'Lotificaciones · Catálogos';
  const COD = { k: 'codigo', titulo: 'Código', tipo: 'numero', ancho: 6 }, NOM = { k: 'nombre', titulo: 'Nombre', ancho: 40 }, ACT = { k: 'activo', titulo: 'Activo', tipo: 'check' }, CTA = (k = 'cuenta_codigo', titulo = 'Cuenta contable') => ({ k, titulo, ancho: 14 });
  const BASE = '<button type="button" class="boton secundario-sm" data-accion="base"><i class="ti ti-list-check" aria-hidden="true"></i> Cargar catálogos base</button>';
  const base = async (ctx) => { try { const n = await rpc(ctx, 'lot_catalogos_base', { p_loc: ctx.sel.loc }); aviso(n ? `Se agregaron ${n} registros a los catálogos` : 'Los catálogos base ya estaban cargados'); } catch (e) { aviso(C.texto(e)); } };
  const lee = (t, filtro) => async (ctx) => { try { return await leer(ctx, t, 'codigo', filtro); } catch (e) { throw new Error(C.texto(e)); } };
  const cat = (id, o) => { window.PANTALLAS[id] = (cont) => window.NOM.grilla(cont, { grupo: GRUPO, acciones: { base }, leer: lee(o.tabla), nuevo: (f) => ({ codigo: sig(f), nombre: 'NUEVO' }), ...o }); };
  const PROY = [], SERV = [], CASA = [], ids = (caja, xs, vacio) => caja.splice(0, caja.length, ...(vacio ? [['', vacio]] : []), ...xs.map((x) => [x.id, x.nombre]));
  const fechas = (x) => (x.fecha_inicio && x.fecha_fin && x.fecha_fin < x.fecha_inicio ? 'La fecha final no puede ser anterior a la inicial' : null), VIG = [{ k: 'fecha_inicio', titulo: 'Desde', tipo: 'fecha' }, { k: 'fecha_fin', titulo: 'Hasta', tipo: 'fecha' }, { k: 'vigente', titulo: 'Vigente', tipo: 'check' }];
  cat('lot-tipos-casa', { titulo: 'Tipos de casas e inmuebles', icono: 'ti-home', tabla: 'lot_tipos_casa', ayuda: 'Modelos de casa, lote sin construcción u otro inmueble que se vende. La cuenta de venta solo se escribe si usa una distinta a la general.',
    campos: [COD, { ...NOM, ancho: 30 }, { k: 'metros_terreno', titulo: 'Metros de terreno', tipo: 'numero', dec: 2 }, { k: 'metros_construccion', titulo: 'Metros de construcción', tipo: 'numero', dec: 2 }, { k: 'ambientes', titulo: 'Ambientes', tipo: 'numero', ancho: 6 }, { k: 'dormitorios', titulo: 'Dormitorios', tipo: 'numero', ancho: 6 }, { k: 'salas', titulo: 'Salas', tipo: 'numero', ancho: 6 }, { k: 'banos', titulo: 'Baños', tipo: 'numero', ancho: 6 }, { k: 'vehiculos', titulo: 'Vehículos', tipo: 'numero', ancho: 6 }, CTA('cuenta_venta', 'Cuenta de venta'), ACT] });
  cat('lot-tipos-servicio', { titulo: 'Tipos de servicios', icono: 'ti-droplet', tabla: 'lot_tipos_servicio', ayuda: 'Servicios que se cobran cada mes: agua, basura, mantenimiento, seguridad… Con contador se cobra según la lectura. Sin proyecto, el servicio es para todos.',
    leer: async (ctx) => { const [a, u] = await Promise.all([lee('lot_tipos_servicio')(ctx), lee('lot_urbanizaciones')(ctx)]); ids(PROY, u, 'Todos'); return a; }, campos: [COD, NOM, { k: 'urbanizacion_id', titulo: 'Proyecto', opciones: PROY, ids: true }, { k: 'con_contador', titulo: 'Con contador', tipo: 'check' }, CTA(), ACT] });
  cat('lot-tarifas', { titulo: 'Tarifas de servicios', icono: 'ti-receipt-2', tabla: 'lot_tarifas', ayuda: 'Valor mensual de cada servicio. «Consumo incluido» son los metros cúbicos que cubre la tarifa; lo que pase paga el exceso. Sin tipo de inmueble, la tarifa es para todos.',
    leer: async (ctx) => { const [a, s, c] = await Promise.all([lee('lot_tarifas')(ctx), lee('lot_tipos_servicio')(ctx), lee('lot_tipos_casa')(ctx)]); ids(SERV, s); ids(CASA, c, 'Todos'); return a; },
    nuevo: (f) => { if (!SERV.length) { aviso('Primero crea los tipos de servicios'); return null; } return { codigo: sig(f), tipo_servicio_id: SERV[0][0], fecha_inicio: hoy() }; }, validar: fechas,
    campos: [COD, { k: 'tipo_servicio_id', titulo: 'Servicio', opciones: SERV, ids: true }, { k: 'tipo_casa_id', titulo: 'Tipo de inmueble', opciones: CASA, ids: true }, { k: 'monto', titulo: 'Tarifa mensual Q', tipo: 'numero', dec: 2 }, { k: 'normal', titulo: 'Consumo incluido', tipo: 'numero', dec: 2 }, { k: 'monto_exceso', titulo: 'Exceso por unidad Q', tipo: 'numero', dec: 2 }, CTA('cuenta_exceso', 'Cuenta del exceso'), ...VIG] });
  const vigencia = (id, tipo, titulo, icono_, valor, ayuda) => cat(id, { titulo, icono: icono_, tabla: 'lot_vigencias', ayuda, leer: lee('lot_vigencias', (q) => q.eq('tipo', tipo)), nuevo: (f) => ({ tipo, codigo: sig(f), valor: 0, fecha_inicio: hoy() }), validar: fechas, campos: [COD, { k: 'valor', titulo: valor, tipo: 'numero', dec: 2 }, ...VIG] });
  vigencia('lot-mora', 'MORA', 'Porcentajes de mora', 'ti-percentage', '% mensual', 'Porcentaje mensual que se cobra sobre el saldo anterior de los servicios. Un proyecto puede tener el suyo en Estructura.');
  vigencia('lot-reconexion', 'RECONEXIÓN', 'Montos de reconexión', 'ti-plug-connected', 'Monto Q', 'Lo que se cobra al llegar a los meses de corte del proyecto. Un proyecto puede tener el suyo en Estructura.');
  cat('lot-cobros-adicionales', { titulo: 'Cobros adicionales', icono: 'ti-file-plus', tabla: 'lot_cobros_adicionales', extra: BASE, ayuda: 'Otros cobros que se hacen al cliente en un recibo de contrato o en una factura adicional de servicios.', campos: [COD, NOM, { k: 'monto', titulo: 'Monto sugerido Q', tipo: 'numero', dec: 2 }, CTA(), ACT] });
  cat('lot-vendedores', { titulo: 'Vendedores', icono: 'ti-user-star', tabla: 'lot_vendedores', ayuda: 'Personas que venden los lotes y su porcentaje de comisión.', campos: [COD, NOM, { k: 'pct_comision', titulo: '% de comisión', tipo: 'numero', dec: 2 }, { k: 'telefono', titulo: 'Teléfono', ancho: 14 }, { k: 'correo', titulo: 'Correo', ancho: 26, mayus: false }, ACT] });
  cat('lot-motivos', { titulo: 'Motivos de anulación', icono: 'ti-ban', tabla: 'lot_motivos', extra: BASE, ayuda: 'Razones por las que se anula un recibo, se devuelve un pago o se anula un contrato.', campos: [COD, NOM, { k: 'genera_cheque', titulo: 'Devuelve dinero', tipo: 'check' }, ACT] });
  cat('lot-conceptos-desembolso', { titulo: 'Conceptos de desembolso', icono: 'ti-building-bank', tabla: 'lot_conceptos_desembolso', extra: BASE, ayuda: 'Lo que trae el desembolso del banco. «DESEMBOLSO» abona al saldo del contrato; «OTRO», como los gastos de cierre, solo va a su cuenta contable.', campos: [COD, NOM, { k: 'rubro', titulo: 'Rubro', opciones: ['DESEMBOLSO', 'OTRO'] }, CTA(), ACT] });
  cat('lot-estados-fha', { titulo: 'Estados del expediente FHA', icono: 'ti-file-certificate', tabla: 'lot_estados_fha', extra: BASE, ayuda: 'Etapas del trámite del FHA de cada contrato.', campos: [COD, NOM, ACT] });

  // ---------------- Estructura: constructora › proyecto › fase ----------------
  window.PANTALLAS['lot-estructura'] = (cont, _m, extra) => {
    let ks = [], us = [], fs = [], lo = [], proy = null, ctas = [];
    const act = (f) => ks.find((x) => x.id === f.sel), cta = (t) => ({ tipo: 'lista', op: ctas.map((c) => [c.codigo, `${c.codigo} · ${c.nombre}`]), ph: t, ancho: 2 }), SI = (x) => pinta(x.activo ? 'ACTIVO' : 'INACTIVO', x.activo ? 'aprobada' : 'anulada');
    const KC = ['codigo', 'nombre', 'nit', 'representante', 'telefono', 'correo', 'direccion', 'activo'], KU = ['constructora_id', 'codigo', 'nombre', 'ubicacion', 'cuenta_capital', 'cuenta_intereses', 'pct_mora', 'cuotas_corte', 'monto_reconexion', 'activo'], KF = ['urbanizacion_id', 'codigo', 'nombre', 'activo'];
    const codigo = { k: 'codigo', t: 'Código', tipo: 'num', req: 'mayor' }, activo = { k: 'activo', t: 'Activo', tipo: 'check' };
    const constructora = (ctx, x, rec) => C.ventana({ titulo: x ? 'Editar constructora' : 'Nueva constructora', valor: x || { codigo: sig(ks), activo: true }, campos: [codigo, { k: 'nombre', t: 'Nombre', req: true, ancho: 3 }, { k: 'nit', t: 'NIT' }, { k: 'representante', t: 'Representante legal', ancho: 3 }, { k: 'telefono', t: 'Teléfono' }, { k: 'correo', t: 'Correo', min: true, ancho: 3 }, { k: 'direccion', t: 'Dirección', ancho: 3 }, activo], guardar: async (v) => { const r = await guardarFila(ctx, 'lot_constructoras', v, x?.id, KC); aviso('Constructora guardada'); await rec(r.id); } });
    const proyecto = (ctx, x, k, rec) => C.ventana({ titulo: x ? 'Editar proyecto' : 'Nuevo proyecto', sub: k.nombre, ancho: 'cre-ancho', valor: x || { constructora_id: k.id, codigo: sig(us.filter((u) => u.constructora_id === k.id)), activo: true, cuotas_corte: 0 }, nota: 'Lo que se deja vacío usa las cuentas, la mora y la reconexión generales.',
      campos: [codigo, { k: 'nombre', t: 'Nombre del proyecto o urbanización', req: true, ancho: 3 }, { k: 'ubicacion', t: 'Ubicación', ancho: 4 }, { k: 'cuenta_capital', t: 'Cuenta de clientes (capital)', ...cta('General') }, { k: 'cuenta_intereses', t: 'Cuenta de intereses', ...cta('General') }, { k: 'pct_mora', t: '% de mora mensual', tipo: 'num', nulo: true }, { k: 'cuotas_corte', t: 'Meses atrasados para el corte', tipo: 'num' }, { k: 'monto_reconexion', t: 'Reconexión Q', tipo: 'num', dec: 2, nulo: true }, activo],
      guardar: async (v) => { const r = await guardarFila(ctx, 'lot_urbanizaciones', v, x?.id, KU); proy = r.id; aviso('Proyecto guardado'); await rec(); } });
    const fase = (ctx, x, u, rec) => C.ventana({ titulo: x ? 'Editar fase' : 'Nueva fase', sub: u.nombre, valor: x || { urbanizacion_id: u.id, codigo: sig(fs.filter((y) => y.urbanizacion_id === u.id)), activo: true }, campos: [codigo, { k: 'nombre', t: 'Nombre', req: true, ancho: 2 }, activo], guardar: async (v) => { await guardarFila(ctx, 'lot_fases', v, x?.id, KF); aviso('Fase guardada'); await rec(); } });
    const de = (k, id) => lo.filter((l) => l[k] === id), cuenta = (xs, e) => xs.filter((l) => l.estado === e).length;
    const CU = [TX('Código', (x) => String(x.codigo)), TX('Proyecto', (x) => x.nombre), TX('Ubicación', (x) => x.ubicacion || ''), N('Fases', (x) => fs.filter((y) => y.urbanizacion_id === x.id).length), N('Lotes', (x) => de('urbanizacion_id', x.id).length), N('En inventario', (x) => cuenta(de('urbanizacion_id', x.id), 'INVENTARIO')), ['% mora', 'texto', (x) => (x.pct_mora == null ? 'General' : String(num(x.pct_mora)))], N('Meses para corte', (x) => x.cuotas_corte), TX('Estado', (x) => (x.activo ? 'ACTIVO' : 'INACTIVO'), SI)];
    const CF = [TX('Código', (x) => String(x.codigo)), TX('Fase', (x) => x.nombre), N('Lotes', (x) => de('fase_id', x.id).length), N('En inventario', (x) => cuenta(de('fase_id', x.id), 'INVENTARIO')), N('Financiados', (x) => cuenta(de('fase_id', x.id), 'FINANCIADO')), N('Cancelados', (x) => cuenta(de('fase_id', x.id), 'CANCELADO')), M('Valor Q', (x) => suma(de('fase_id', x.id), (l) => l.valor)), TX('Estado', (x) => (x.activo ? 'ACTIVO' : 'INACTIVO'), SI)];
    pantalla(cont, { titulo: 'Estructura de la organización', icono: 'ti-sitemap', grupo: GRUPO, dos: true, f: { sel: Number(extra) || null },
      filtros: (ctx) => [C.fBuscar('Constructora'), ctx.ed ? `${boton('base', 'Cargar catálogos base', 'ti-list-check')}${boton('nueva', 'Nueva constructora', 'ti-plus', { p: 1 })}` : ''],
      cargar: async (ctx) => { [ks, us, fs, lo] = await Promise.all([leer(ctx, 'lot_constructoras'), leer(ctx, 'lot_urbanizaciones'), leer(ctx, 'lot_fases'), leer(ctx, 'lot_lotes', 'codigo')]); ctas = (await ctx.cuentasContables().catch(() => [])).filter((c) => c.movimiento); },
      pintar: (ctx, f) => {
        const ys = C.buscar(ks, f.q, 'codigo', 'nombre', 'nit'); if (!ys.some((x) => x.id === f.sel)) f.sel = ys[0]?.id ?? null; const k = act(f);
        C.lista(ctx.pMae, ys, (x) => ({ a: `Constructora ${x.codigo}`, b: x.nombre, c: `${us.filter((u) => u.constructora_id === x.id).length} proyecto(s)`, marca: x.activo ? 'ACTIVA' : 'INACTIVA' }), f.sel, 'Registra la primera constructora.');
        if (!k) { ctx.pDet.innerHTML = ctx.vacio('Registra la constructora, sus proyectos y sus fases antes de crear los lotes.', 'ti-sitemap'); return; }
        const ps = us.filter((u) => u.constructora_id === k.id); if (!ps.some((u) => u.id === proy)) proy = ps[0]?.id ?? null; const u = ps.find((x) => x.id === proy), ff = fs.filter((x) => x.urbanizacion_id === proy);
        ctx.pDet.innerHTML = `<div class="cre-panel"><header class="cre-cab"><div><h3>${esc(k.nombre)}</h3><small>${esc([k.nit && `NIT ${k.nit}`, k.representante, k.telefono].filter(Boolean).join(' · '))}</small></div>${ctx.ed ? `${boton('editar', 'Editar', 'ti-edit')}${ps.length ? '' : boton('quitar', 'Quitar', 'ti-trash')}${boton('proyecto', 'Nuevo proyecto', 'ti-plus', { p: 1 })}` : ''}</header><h4 class="cre-sec">Proyectos</h4><div class="cre-tab" data-z="u"></div>
          <header class="cre-cab"><div><h3>${u ? `Fases de ${esc(u.nombre)}` : 'Fases'}</h3></div>${ctx.ed && u ? boton('fase', 'Nueva fase', 'ti-plus', { p: 1 }) : ''}</header><div class="cre-tab" data-z="f"></div></div>`;
        C.tabla(ctx.pDet.querySelector('[data-z="u"]'), conAcc(CU, (x) => (ctx.ed ? `${ibtn('u_editar', x.id, 'Editar', 'ti-edit')}${ibtn('u_quitar', x.id, 'Quitar', 'ti-trash', 'rp-peligro')}` : '')), ps, { clic: true, sel: proy, mantener: true, vacio: 'Sin proyectos.' });
        C.tabla(ctx.pDet.querySelector('[data-z="f"]'), conAcc(CF, (x) => (ctx.ed ? `${ibtn('f1_editar', x.id, 'Editar', 'ti-edit')}${ibtn('f1_quitar', x.id, 'Quitar', 'ti-trash', 'rp-peligro')}` : '')), ff, { mantener: true, vacio: u ? 'El proyecto no tiene fases.' : 'Elige un proyecto.' });
      },
      clic: (e, ctx) => { const tr = e.target.closest('[data-z="u"] tr[data-id]'); if (tr) { proy = Number(tr.dataset.id); ctx.pintar(); } },
      accion: async (a, el, ctx, f) => {
        const k = act(f), rec = async (id) => { if (id) f.sel = id; await ctx.recargar(); }, id = Number(el.dataset.i);
        if (a === 'base') { await base(ctx); return; } if (a === 'nueva') return constructora(ctx, null, rec); if (a === 'editar') return constructora(ctx, k, rec); if (a === 'quitar') return borrar(ctx, 'lot_constructoras', k, rec);
        if (a === 'proyecto') return proyecto(ctx, null, k, rec); if (a === 'u_editar') return proyecto(ctx, us.find((x) => x.id === id), k, rec); if (a === 'u_quitar') return borrar(ctx, 'lot_urbanizaciones', us.find((x) => x.id === id), rec);
        if (a === 'fase') return fase(ctx, null, us.find((x) => x.id === proy), rec); if (a === 'f1_editar') return fase(ctx, fs.find((x) => x.id === id), us.find((x) => x.id === proy), rec); if (a === 'f1_quitar') return borrar(ctx, 'lot_fases', fs.find((x) => x.id === id), rec);
      } });
  };

  // ---------------- Parámetros y cuentas contables ----------------
  const SN = (k, t) => ({ k, t, tipo: 'sel', op: [['SI', 'Sí'], ['NO', 'No']], req: true });
  const PAR = [{ tipo: 'seccion', t: 'Documentos' }, { k: 'serie_recibos', t: 'Serie de los recibos', req: true }, { k: 'serie_facturas', t: 'Serie de las facturas', req: true }, { k: 'dias_pago_servicios', t: 'Días para pagar los servicios', tipo: 'num' },
    { tipo: 'seccion', t: 'Impuestos' }, SN('iva_ventas', 'El precio de venta incluye IVA'), SN('iva_servicios', 'Los servicios incluyen IVA'), { tipo: 'seccion', t: 'Contabilidad' }, { k: 'contabiliza_auto', t: 'Generar la partida al operar', tipo: 'sel', op: [['SI', 'Sí, en forma automática'], ['NO', 'No, se genera en Contabilización']], req: true, ancho: 2 }], BOOL = ['iva_ventas', 'iva_servicios', 'contabiliza_auto'];
  window.PANTALLAS['lot-parametros'] = (cont) => {
    let v = {};
    pantalla(cont, { titulo: 'Parámetros generales', icono: 'ti-adjustments', grupo: GRUPO, filtros: (ctx) => ['', ctx.ed ? boton('guardar', 'Guardar', 'ti-device-floppy', { p: 1 }) : ''],
      cargar: async (ctx) => { const x = (await leer(ctx, 'lot_parametros', 'id'))[0] || { serie_recibos: 'A', serie_facturas: 'F', dias_pago_servicios: 15, iva_ventas: true, iva_servicios: true, contabiliza_auto: true }; v = { ...x, ...Object.fromEntries(BOOL.map((k) => [k, x[k] ? 'SI' : 'NO'])) }; },
      pintar: (ctx) => { ctx.pDet.innerHTML = `<div class="cre-panel cre-par"><p class="pr-guia">${icono('ti-info-circle')} Reglas que usan los contratos, recibos, facturas y servicios de la empresa.</p>${C.formulario(PAR, v, ctx.ed)}</div>`; },
      cambio: (e) => C.tomar(e.target, PAR, v),
      accion: async (a, el, ctx) => { const m = C.revisar(PAR, v); if (m) return aviso(m); const y = { ...v, ...Object.fromEntries(BOOL.map((k) => [k, v[k] === 'SI'])) }; if (y.dias_pago_servicios > 90) return aviso('Los días para pagar van de 0 a 90'); await guardarFila(ctx, 'lot_parametros', y, v.id, PAR.filter((c) => c.k).map((c) => c.k)); aviso('Parámetros guardados'); await ctx.recargar(); } });
  };
  const USO = { 'CLIENTES DE LOTES': 'Lo que deben los clientes por sus contratos; un proyecto puede tener la suya', 'VENTAS DE LOTES': 'Venta de lotes y casas; un tipo de inmueble puede tener la suya', 'INTERESES GANADOS': 'Intereses de las cuotas', 'BONOS Y DESCUENTOS': 'Nota de crédito por el bono del contrato', 'IVA POR PAGAR': 'IVA de las facturas y notas de crédito', CAJA: 'Lo recibido o pagado en efectivo', BANCO: 'Si la cuenta bancaria no tiene su cuenta contable', 'SERVICIOS POR COBRAR': 'Facturas de servicios de los lotes', 'INGRESOS POR SERVICIOS': 'Si el tipo de servicio no tiene su cuenta', MORA: 'Mora de los servicios', 'RECONEXIÓN': 'Reconexión de los servicios', 'OTROS COBROS': 'Si el cobro adicional no tiene su cuenta', 'GASTOS DE CIERRE': 'Otros conceptos del desembolso bancario', 'RETENCIONES A CLIENTES': 'Lo pagado que no se devuelve al anular un contrato o una propuesta', 'ANTICIPOS DE CLIENTES': 'Reserva y enganche de las propuestas, hasta regularizarlos' };
  window.PANTALLAS['lot-cuentas'] = (cont) => {
    let filas = [], ctas = [];
    pantalla(cont, { titulo: 'Cuentas contables', icono: 'ti-list-numbers', grupo: GRUPO, filtros: (ctx) => ['', ctx.ed ? BASE.replace('data-accion', 'data-a') : ''],
      cargar: async (ctx) => { [filas, ctas] = await Promise.all([leer(ctx, 'lot_cuentas', 'id'), ctx.cuentasContables()]); ctas = ctas.filter((c) => c.movimiento); },
      pintar: (ctx) => {
        ctx.pDet.innerHTML = `<div class="cre-panel"><p class="pr-guia">${icono('ti-info-circle')} Cuenta de movimiento que usa cada concepto al generar las partidas. Se guarda al elegirla.</p><datalist id="lot-ctas">${ctas.map((c) => `<option value="${esc(c.codigo)} · ${esc(c.nombre)}">`).join('')}</datalist>
          <div class="cre-tabla cre-suelta"><table><thead><tr><th>Concepto</th><th>Para qué se usa</th><th>Cuenta contable</th></tr></thead><tbody>${filas.map((x) => { const c = ctas.find((y) => y.codigo === x.cuenta_codigo); return `<tr data-id="${x.id}"><td><b>${esc(x.concepto)}</b></td><td>${esc(USO[x.concepto] || '')}</td><td><input class="cre-in" list="lot-ctas" name="cuenta" aria-label="Cuenta de ${esc(x.concepto)}" placeholder="Escribe el código o el nombre" ${ctx.ed ? '' : 'disabled'} value="${esc(x.cuenta_codigo ? `${x.cuenta_codigo}${c ? ` · ${c.nombre}` : ''}` : '')}"></td></tr>`; }).join('') || '<tr><td colspan="3" class="tk-vacio">Usa «Cargar catálogos base» para crear los conceptos.</td></tr>'}</tbody></table></div></div>`;
      },
      cambio: async (e, ctx) => {
        if (e.target.name !== 'cuenta') return; const x = filas.find((y) => y.id === Number(e.target.closest('tr').dataset.id)), t = e.target.value.trim(), c = ctas.find((y) => y.codigo === t.split(' · ')[0].trim());
        if (t && !c) { aviso('Elige una cuenta de movimiento de la lista'); return ctx.pintar(); }
        try { await guardarFila(ctx, 'lot_cuentas', { cuenta_codigo: c?.codigo || null }, x.id, ['cuenta_codigo']); x.cuenta_codigo = c?.codigo || null; } catch (y) { aviso(C.texto(y)); } ctx.pintar();
      },
      accion: async (a, el, ctx) => { await base(ctx); await ctx.recargar(); } });
  };
})();
