// Créditos Cooperativa › Gestión de Propiedades (script 672): asociados propietarios, inquilinos, propiedades y contratos de arrendamiento;
//   facturación, cobros y depósitos en garantía; rentas del mes y mora; reportes. Cada documento y recibo genera su partida.
(function () {
  const C = window.CRE, { esc, fmt, num, r2, Q, icono, boton, marca, dato, aviso, hoy } = C;
  const dia = (f) => (f ? fmt.fechaDia(f) : ''), suma = (xs, f) => r2(xs.reduce((t, x) => t + num(f(x)), 0));
  const TIPOS = ['CASA', 'APARTAMENTO', 'LOCAL COMERCIAL', 'OFICINA', 'BODEGA', 'TERRENO', 'EDIFICIO', 'FINCA', 'OTRO'], ESTADOS = ['DISPONIBLE', 'RESERVADA', 'EN GARANTÍA', 'MANTENIMIENTO', 'VENDIDA', 'INACTIVA'];
  const GRUPO = 'Gestión de Propiedades', SITUA = ['VIGENTE', 'POR VENCER', 'VENCIDO', 'FINALIZADO', 'ANULADO'], CARGOS = { RENTA: 'Renta', MANTENIMIENTO: 'Mantenimiento', SERVICIOS: 'Servicios', MORA: 'Mora', 'DEPÓSITO': 'Depósito en garantía', OTRO: 'Otro cargo' };
  const falta = (e) => (['PGRST202', 'PGRST205', '42P01', '42883'].includes(e?.code) && /inm_/.test(e.message || '') ? new Error('Falta instalar el script 672 (Gestión de Propiedades) en Supabase.') : e);
  const rpc = (ctx, fn, p) => C.rpc(ctx, fn, p).catch((e) => { throw falta(e); });
  const leer = (ctx, t, orden, filtro) => C.leerTodo(() => { const q = ctx.sb.from(t).select('*').eq('localidad_id', ctx.sel.loc).order(orden).order('id'); return filtro ? filtro(q) : q; }).catch((e) => { throw falta(e); });
  const M = (t, f) => [t, 'monto', (x) => num(f(x))], TX = (t, f, h) => [t, 'texto', f, h], N = (t, f) => [t, 'entero', (x) => num(f(x))];
  const ibtn = (a, id, t, i, cls = '') => `<button type="button" class="icono-boton ${cls}" data-a="${a}" data-i="${id}" title="${t}" aria-label="${t}">${icono(i)}</button>`;
  const ir = (p, id, t) => `<a class="rp-enlace" href="#/creditos/${p}/${id}">${esc(t || '')}</a>`;
  const mon = (x, k = 'renta') => `${x.moneda === 'USD' ? '$' : 'Q'} ${fmt.monto(num(x[k]))}`, vivo = (x) => x.estado === 'VIGENTE';
  const panel = (ctx, kpis, k = 'cre-k4') => { ctx.pDet.innerHTML = `<div class="cre-panel"><div class="ec-kpis ${k}">${kpis}</div><div class="cre-hueco"></div></div>`; return ctx.pDet.querySelector('.cre-hueco'); };
  const cargando = (s) => { s.innerHTML = '<p class="tk-vacio">Cargando…</p>'; };
  const inicioMes = (f) => `${f.slice(0, 7)}-01`;

  // ---------------- Columnas ----------------
  const sinCont = (cs) => cs.filter(([t]) => t !== 'Contrato' && t !== 'Inquilino' && t !== 'Propiedad');
  const COLS_CARGO = () => [TX('Fecha', (x) => dia(x.fecha)), TX('No.', (x) => String(x.numero)), TX('Tipo', (x) => CARGOS[x.tipo] || x.tipo), TX('Contrato', (x) => x.contrato_codigo, (x) => ir('prop-contratos', x.contrato_id, x.contrato_codigo)), TX('Propiedad', (x) => x.propiedad_codigo, (x) => ir('prop-propiedades', x.propiedad_id, x.propiedad_codigo)), TX('Inquilino', (x) => x.inquilino_nombre), TX('Concepto', (x) => x.concepto), TX('Vence', (x) => dia(x.vence)), TX('Factura electrónica', (x) => x.fel || ''),
    M('Valor Q', (x) => (x.estado === 'ANULADO' ? 0 : x.valor)), M('Pagado Q', (x) => x.pagado), M('Saldo Q', (x) => (x.estado === 'ANULADO' ? 0 : x.saldo)), TX('Estado', (x) => x.situacion, (x) => marca(x.situacion))];
  const formaDe = (x) => [['Efectivo', 'efectivo'], ['Cheque', 'cheque'], ['Depósito', 'deposito'], ['Transferencia', 'transferencia'], ['Depósito en garantía', 'garantia']].filter(([, k]) => num(x[k])).map(([t]) => t).join(', ');
  const COLS_COBRO = () => [TX('Fecha', (x) => dia(x.fecha)), TX('Recibo', (x) => String(x.numero)), TX('Contrato', (x) => x.contrato_codigo, (x) => ir('prop-contratos', x.contrato_id, x.contrato_codigo)), TX('Propiedad', (x) => x.propiedad_codigo), TX('Inquilino', (x) => x.inquilino_nombre), TX('Concepto', (x) => x.concepto), TX('Forma de pago', formaDe), TX('Documento', (x) => x.documento || ''),
    M('Ingreso Q', (x) => (x.estado === 'OPERADO' && x.movimiento === 'INGRESO' ? x.valor : 0)), M('Egreso Q', (x) => (x.estado === 'OPERADO' && x.movimiento === 'EGRESO' ? x.valor : 0)), TX('Estado', (x) => x.estado, (x) => marca(x.estado))];
  const COLS_CONT = () => [TX('Contrato', (x) => x.codigo, (x) => ir('prop-contratos', x.id, x.codigo)), TX('Propiedad', (x) => x.propiedad_codigo, (x) => ir('prop-propiedades', x.propiedad_id, x.propiedad_codigo)), TX('Inquilino', (x) => x.inquilino_nombre), TX('Inicio', (x) => dia(x.fecha_inicio)), TX('Fin', (x) => dia(x.fecha_fin)), TX('Renta', (x) => mon(x)), M('Saldo Q', (x) => x.saldo), M('Vencido Q', (x) => x.vencido), TX('Estado', (x) => x.situacion, (x) => marca(x.situacion))];
  const COLS_PROP = () => [TX('Código', (x) => x.codigo, (x) => ir('prop-propiedades', x.id, x.codigo)), TX('Tipo', (x) => x.tipo), TX('Dirección', (x) => x.direccion), TX('Propietario', (x) => x.asociado_nombre || x.propietario_nombre || ''), TX('Finca, folio y libro', (x) => [x.finca, x.folio, x.libro].filter(Boolean).join(' / ')), ['Metros²', 'numero', (x) => num(x.metros)], M('Valor registral Q', (x) => x.valor_registral), TX('Inquilino', (x) => x.inquilino_nombre || ''), TX('Estado', (x) => x.situacion, (x) => marca(x.situacion))];
  const accCargo = (x, ed) => `${ed && x.estado === 'OPERADO' && num(x.saldo) ? ibtn('g_cobrar', x.id, 'Cobrar', 'ti-cash') : ''}${ibtn('g_partida', x.id, 'Ver contabilización', 'ti-book-2')}${ibtn('g_imprimir', x.id, 'Imprimir', 'ti-printer')}${ed && x.estado === 'OPERADO' ? ibtn('g_fel', x.id, 'Factura electrónica', 'ti-file-certificate') : ''}${ed && x.estado === 'OPERADO' && !num(x.pagado) ? ibtn('g_anular', x.id, 'Anular', 'ti-ban', 'rp-peligro') : ''}`;
  const accCobro = (x, ed) => `${ibtn('z_partida', x.id, 'Ver contabilización', 'ti-book-2')}${ibtn('z_imprimir', x.id, 'Imprimir', 'ti-printer')}${ed && x.estado === 'OPERADO' ? ibtn('z_anular', x.id, 'Anular', 'ti-ban', 'rp-peligro') : ''}`;
  const conAcc = (cols, f) => [...cols, ['', 'texto', () => '', f]];

  // ---------------- Ventanas y acciones comunes ----------------
  const motivo = (titulo, sub, nota, guardar) => C.ventana({ titulo, sub, nota, textoBoton: 'Anular', campos: [{ k: 'motivo', t: 'Motivo', tipo: 'area', req: true, ancho: 4 }], guardar });
  function verPartida(ctx, origen, id, titulo, despues) {
    const ver = () => C.verAsiento(ctx, document.querySelector('.csc-ventana'), origen, id, titulo);
    C.ventana({ titulo: 'Contabilización', sub: titulo, ancho: 'cre-ancho', html: () => '<div class="csc-ventana cas-caja"></div>' }); ver();
    document.querySelector('.csc-ventana')?.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-a="contabilizar"]'); if (!b) return; e.stopPropagation(); b.disabled = true;
      try { await C.rpc(ctx, 'cre_contabilizar', { p_origen: origen, p_id: id }); delete document.querySelector('.csc-ventana').dataset.op; await ver(); await despues?.(); } catch (x) { aviso(C.texto(x)); b.disabled = false; }
    });
  }
  const contratoDe = async (ctx, id) => dato(ctx.sb.from('inm_contratos_resumen').select('*').eq('id', id).single());
  // Cobro de uno o varios documentos del contrato; también se puede usar el depósito en garantía.
  async function cobrar(ctx, contrato, despues, cargo) {
    const [B, c, gs] = await Promise.all([C.base(ctx), contratoDe(ctx, contrato), leer(ctx, 'inm_cargos_resumen', 'vence', (q) => q.eq('contrato_id', contrato).eq('estado', 'OPERADO').gt('saldo', 0))]);
    if (!gs.length) return aviso('El contrato no tiene documentos por cobrar');
    const xs = [...gs.filter((x) => x.id === cargo), ...gs.filter((x) => x.id !== cargo)].slice(0, 8), T = hoy(), total = (v) => suma(xs, (x) => v[`c_${x.id}`]), gar = num(c.garantia);
    const v0 = { fecha: T, forma: 'EFECTIVO', garantia: 0 }; xs.forEach((x) => { v0[`c_${x.id}`] = cargo ? (x.id === cargo ? num(x.saldo) : 0) : x.vence <= T || gs.length === 1 ? num(x.saldo) : 0; });
    C.ventana({ titulo: 'Cobrar', sub: `${c.codigo} · ${c.inquilino_nombre} · ${c.propiedad_codigo}`, ancho: 'cre-ancho', textoBoton: 'Operar cobro', valor: v0, cambio: (k) => k === 'forma', nota: gs.length > xs.length ? `Se muestran ${xs.length} de ${gs.length} documentos por cobrar.` : '',
      campos: () => [...xs.map((x) => ({ k: `c_${x.id}`, t: `No. ${x.numero} · ${CARGOS[x.tipo]} · vence ${dia(x.vence)} · debe ${Q(x.saldo)}`, tipo: 'num', dec: 2, ancho: 2 })), { k: 'fecha', t: 'Fecha', tipo: 'fecha', max: T, req: true }, ...(gar ? [{ k: 'garantia', t: `Con el depósito en garantía (${Q(gar)})`, tipo: 'num', dec: 2, ancho: 2 }] : []), ...C.camposPago(ctx, B), { k: 'concepto', t: 'Concepto', ancho: 3 }, { k: 'i', tipo: 'info', ancho: 1, html: (v) => `Total del recibo <b>${Q(total(v))}</b>` }],
      guardar: async (v) => {
        const t = total(v), g = r2(v.garantia); if (!t) throw new Error('Indica cuánto se paga de cada documento'); if (g > t) throw new Error('El depósito en garantía es mayor que el recibo');
        const id = await rpc(ctx, 'inm_cobrar', { p_contrato: c.id, p_fecha: v.fecha, p_aplicar: xs.filter((x) => num(v[`c_${x.id}`])).map((x) => ({ cargo: x.id, valor: r2(v[`c_${x.id}`]) })), p_formas: { ...C.formas(v, r2(t - g)), garantia: g }, p_concepto: v.concepto || null });
        await listo(ctx, id, 'Cobro operado'); await despues();
      } });
  }
  async function listo(ctx, id, texto) { aviso(`${texto}${await C.partidaDe(ctx, 'COBRO DE RENTA', id)}`); if (confirm('¿Imprimir el recibo?')) await imprimirCobro(ctx, id); }
  async function devolver(ctx, c, despues) {
    const B = await C.base(ctx), T = hoy();
    C.ventana({ titulo: 'Devolver depósito en garantía', sub: `${c.codigo} · ${c.inquilino_nombre} · disponible ${Q(c.garantia)}`, ancho: 'cre-ancho', textoBoton: 'Operar devolución', valor: { fecha: T, valor: num(c.garantia), forma: 'CHEQUE' }, cambio: (k) => k === 'forma', nota: num(c.saldo) ? `El contrato todavía debe ${Q(c.saldo)}: puedes cobrarlo con el depósito.` : '',
      campos: () => [{ k: 'valor', t: 'Valor Q', tipo: 'num', dec: 2, req: 'mayor' }, { k: 'fecha', t: 'Fecha', tipo: 'fecha', max: T, req: true }, ...C.camposPago(ctx, B), { k: 'concepto', t: 'Concepto', ancho: 4 }],
      guardar: async (v) => { const id = await rpc(ctx, 'inm_devolver_deposito', { p_contrato: c.id, p_fecha: v.fecha, p_valor: r2(v.valor), p_formas: C.formas(v, v.valor), p_concepto: v.concepto || null }); await listo(ctx, id, 'Devolución operada'); await despues(); } });
  }
  async function cargoNuevo(ctx, contrato, despues) {
    const cs = contrato ? [contrato] : (await leer(ctx, 'inm_contratos_resumen', 'codigo')).filter((x) => x.estado !== 'ANULADO'), T = hoy(); if (!cs.length) return aviso('Primero registra un contrato');
    C.ventana({ titulo: 'Cargo adicional', sub: contrato ? `${contrato.codigo} · ${contrato.inquilino_nombre}` : '', textoBoton: 'Facturar', nota: 'Las rentas del mes y la mora tienen su propio proceso.', valor: { contrato_id: contrato?.id, tipo: 'SERVICIOS', fecha: T, vence: T },
      campos: [...(contrato ? [] : [{ k: 'contrato_id', t: 'Contrato', tipo: 'lista', op: cs.map((x) => [x.id, `${x.codigo} · ${x.inquilino_nombre} · ${x.propiedad_codigo}`]), req: true, ancho: 4 }]), { k: 'tipo', t: 'Tipo', tipo: 'sel', op: ['SERVICIOS', 'DEPÓSITO', 'OTRO'].map((k) => [k, CARGOS[k]]), req: true, ancho: 2 }, { k: 'valor', t: 'Valor Q', tipo: 'num', dec: 2, req: 'mayor', ancho: 2 }, { k: 'fecha', t: 'Fecha', tipo: 'fecha', max: T, req: true, ancho: 2 }, { k: 'vence', t: 'Vence', tipo: 'fecha', req: true, ancho: 2 }, { k: 'concepto', t: 'Concepto', req: true, ancho: 4 }],
      guardar: async (v) => { const id = await rpc(ctx, 'inm_cargo_crear', { p_contrato: v.contrato_id, p_tipo: v.tipo, p_fecha: v.fecha, p_vence: v.vence, p_concepto: v.concepto, p_valor: r2(v.valor) }); aviso(`Documento facturado${await C.partidaDe(ctx, 'RENTA', id)}`); await despues(); } });
  }
  // Acciones de los documentos y recibos: las mismas en todas las pantallas.
  async function comun(a, el, ctx, gs, zs, despues) {
    const id = Number(el.dataset.i), g = gs?.find((x) => x.id === id), z = zs?.find((x) => x.id === id);
    if (a === 'g_cobrar' && g) { await cobrar(ctx, g.contrato_id, despues, g.id); return true; }
    if (a === 'g_partida' && g) { verPartida(ctx, 'RENTA', id, `Documento ${g.numero} · ${Q(g.valor)}`, despues); return true; }
    if (a === 'g_imprimir') { await imprimirCargo(ctx, id); return true; }
    if (a === 'g_fel' && g) { C.ventana({ titulo: 'Factura electrónica', sub: `Documento ${g.numero} · ${Q(g.valor)}`, nota: 'Serie y número de la factura certificada en la SAT.', valor: { fel: g.fel }, campos: [{ k: 'fel', t: 'Serie y número', ancho: 4, max: 80 }], guardar: async (v) => { await rpc(ctx, 'inm_cargo_fel', { p_id: id, p_fel: v.fel || '' }); aviso('Guardado'); await despues(); } }); return true; }
    if (a === 'g_anular' && g) { motivo('Anular documento', `No. ${g.numero} · ${g.concepto}`, 'También se anula su partida.', async (v) => { await rpc(ctx, 'inm_cargo_anular', { p_id: id, p_motivo: v.motivo }); aviso('Documento anulado'); await despues(); }); return true; }
    if (a === 'z_partida' && z) { verPartida(ctx, 'COBRO DE RENTA', id, `Recibo ${z.numero} · ${Q(z.valor)}`, despues); return true; }
    if (a === 'z_imprimir') { await imprimirCobro(ctx, id); return true; }
    if (a === 'z_anular' && z) { motivo('Anular recibo', `No. ${z.numero} · ${Q(z.valor)}`, 'Se devuelve el saldo a los documentos y se anula su partida.', async (v) => { await rpc(ctx, 'inm_cobro_anular', { p_id: id, p_motivo: v.motivo }); aviso('Recibo anulado'); await despues(); }); return true; }
    return false;
  }

  // ---------------- Impresos ----------------
  const op = (ctx) => ({ locId: ctx.sel.loc, orgId: ctx.sel.org }), letras = (n) => window.BANCOS.enLetras?.(num(n)) || '';
  async function imprimirCargo(ctx, id) {
    const x = await dato(ctx.sb.from('inm_cargos_resumen').select('*').eq('id', id).single());
    C.imprimir(`Documento ${x.numero}`, `${C.impEST}<h1>Documento de cobro No. ${x.numero}</h1><h2>Contrato: ${esc(x.contrato_codigo)} · Estado: ${esc(x.situacion)}</h2>${C.impG([['Inquilino', `${x.inquilino_codigo} · ${x.inquilino_nombre}`, 1], ['NIT', x.inquilino_nit], ['Propiedad', x.propiedad_codigo], ['Dirección', x.direccion, 1], ['Fecha', dia(x.fecha)], ['Vence', dia(x.vence)], ['Factura electrónica', x.fel], ['En letras', letras(x.valor), 1]])}
      ${C.impT(['Concepto', 'Valor sin IVA', 'IVA', 'Total'], [[x.concepto, num(x.valor) - num(x.iva), num(x.iva), num(x.valor)]])}${x.moneda === 'USD' ? `<p class="t">Valor original $ ${fmt.monto(num(x.original))} al tipo de cambio ${num(x.tipo_cambio)}.</p>` : ''}${num(x.pagado) ? `<p class="t">Pagado ${Q(x.pagado)} · saldo ${Q(x.saldo)}.</p>` : ''}${x.fel ? '' : '<p class="t">Este documento no sustituye a la factura electrónica.</p>'}`, op(ctx));
  }
  async function imprimirCobro(ctx, id) {
    const x = await dato(ctx.sb.from('inm_cobros_resumen').select('*').eq('id', id).single()), ls = await C.leerTodo(() => ctx.sb.from('inm_cobro_lineas').select('*, inm_cargos(numero, tipo, concepto, vence)').eq('cobro_id', id).order('id')), ing = x.movimiento === 'INGRESO';
    C.imprimir(`Recibo ${x.numero}`, `${C.impEST}<h1>Recibo ${ing ? 'de cobro' : 'de devolución'} No. ${x.numero}</h1><h2>Contrato: ${esc(x.contrato_codigo)} · Estado: ${esc(x.estado)}</h2>${C.impG([[ing ? 'Recibimos de' : 'Pagamos a', `${x.inquilino_codigo} · ${x.inquilino_nombre}`, 1], ['La cantidad de', letras(x.valor), 1], ['Por concepto de', x.concepto, 1], ['Propiedad', `${x.propiedad_codigo} · ${x.direccion}`, 1], ['Fecha', dia(x.fecha)], ['Valor', Q(x.valor)], ['Forma de pago', formaDe(x)], ['Documento', x.documento]])}
      ${ls.length ? C.impT(['Documento', 'Tipo', 'Concepto', 'Vence', 'Pagado'], ls.map((l) => [String(l.inm_cargos.numero), CARGOS[l.inm_cargos.tipo], l.inm_cargos.concepto, dia(l.inm_cargos.vence), num(l.valor)])) : ''}<div class="firmas"><div>${ing ? 'Recibido por' : 'Entregado por'}</div><div>${esc(x.inquilino_nombre)}</div></div>`, op(ctx));
  }
  const imprimirEstado = (ctx, c, h) => C.imprimir('Estado de cuenta del contrato', `${C.impEST}<h1>Estado de cuenta del contrato ${esc(c.codigo)}</h1><h2>Inquilino: ${esc(c.inquilino_codigo)} · ${esc(c.inquilino_nombre)} · Estado: ${esc(c.situacion)}</h2>${C.impG([['Propiedad', `${c.propiedad_codigo} · ${c.direccion}`, 1], ['Vigencia', `${dia(c.fecha_inicio)} al ${dia(c.fecha_fin)}`], ['Renta mensual', mon(c)], ['Facturado', Q(c.facturado)], ['Pagado', Q(c.pagado)], ['Saldo', Q(c.saldo)], ['Vencido', Q(c.vencido)], ['Depósito en garantía', Q(c.garantia)]])}
    <h3>Facturación</h3>${C.impT(['Fecha', 'No.', 'Concepto', 'Vence', 'Valor', 'Pagado', 'Saldo'], h.gs.filter((x) => x.estado === 'OPERADO').map((x) => [dia(x.fecha), String(x.numero), x.concepto, dia(x.vence), num(x.valor), num(x.pagado), num(x.saldo)]))}
    <h3>Recibos</h3>${C.impT(['Fecha', 'Recibo', 'Concepto', 'Forma de pago', 'Ingreso', 'Egreso'], h.zs.filter((x) => x.estado === 'OPERADO').map((x) => [dia(x.fecha), String(x.numero), x.concepto, formaDe(x), x.movimiento === 'INGRESO' ? num(x.valor) : 0, x.movimiento === 'EGRESO' ? num(x.valor) : 0]))}`, { ...op(ctx), horizontal: true });

  // ---------------- Formularios de los registros ----------------
  let geo = null;
  const leerGeo = async (ctx) => { geo ||= await Promise.all([C.leerTodo(() => ctx.sb.from('departamentos').select('id, nombre').order('nombre').order('id')), C.leerTodo(() => ctx.sb.from('municipios').select('id, departamento_id, nombre').order('nombre').order('id'))]); return geo; };
  const guardarFila = async (ctx, tabla, v, id, ks) => { const y = Object.fromEntries(ks.map((k) => [k, v[k] === '' || v[k] === undefined ? null : v[k]])); return (await dato(id ? ctx.sb.from(tabla).update(y).eq('id', id).select('id, codigo').single() : ctx.sb.from(tabla).insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, codigo: '', ...y }).select('id, codigo').single()).catch((e) => { throw falta(e); })); };
  const KP = ['asociado_id', 'tipo', 'departamento_id', 'municipio_id', 'zona', 'direccion', 'registrado', 'escritura_numero', 'escritura_fecha', 'notario', 'fecha_autorizado', 'metros', 'finca', 'folio', 'libro', 'matricula', 'valor_registral', 'renta_sugerida', 'tiempo_residir', 'construccion', 'propietario_diferente', 'propietario_nombre', 'observaciones', 'estado'];
  async function editarPropiedad(ctx, x, despues, asociado) {
    const [as, [ds, ms]] = await Promise.all([C.asociados(ctx), leerGeo(ctx)]), ops = [...C.opAsociados(as), ...as.filter((a) => a.id === x?.asociado_id && a.estado !== 'ACTIVO').map((a) => [a.id, `${a.codigo} · ${a.nombre}`])];
    C.ventana({ titulo: x ? 'Editar propiedad' : 'Nueva propiedad', sub: x?.codigo || 'El código se asigna al guardar', ancho: 'cre-ancho', valor: x ? { ...x } : { tipo: 'CASA', estado: 'DISPONIBLE', asociado_id: asociado || null, registrado: false, construccion: false, propietario_diferente: false }, cambio: (k, v) => { if (k === 'departamento_id') v.municipio_id = null; return ['departamento_id', 'propietario_diferente'].includes(k); },
      campos: () => [{ k: 'asociado_id', t: 'Asociado propietario', tipo: 'lista', op: ops, ancho: 2 }, { k: 'tipo', t: 'Tipo', tipo: 'sel', op: TIPOS, req: true }, { k: 'estado', t: 'Estado', tipo: 'sel', op: ESTADOS, req: true },
        { k: 'direccion', t: 'Dirección', req: true, ancho: 2, max: 300 }, { k: 'departamento_id', t: 'Departamento', tipo: 'sel', op: ds.map((d) => [d.id, d.nombre]) }, { k: 'municipio_id', t: 'Municipio', tipo: 'sel', op: (v) => ms.filter((m) => m.departamento_id === v.departamento_id).map((m) => [m.id, m.nombre]) },
        { k: 'zona', t: 'Zona', tipo: 'num', nulo: true }, { k: 'metros', t: 'Metros cuadrados', tipo: 'num' }, { k: 'renta_sugerida', t: 'Renta sugerida Q', tipo: 'num', dec: 2 }, { k: 'valor_registral', t: 'Valor registral Q', tipo: 'num', dec: 2 },
        { k: 's1', tipo: 'seccion', t: 'Datos registrales' }, { k: 'escritura_numero', t: 'No. de escritura' }, { k: 'escritura_fecha', t: 'Fecha de la escritura', tipo: 'fecha' }, { k: 'notario', t: 'Notario autorizante', ancho: 2 }, { k: 'fecha_autorizado', t: 'Fecha de autorización', tipo: 'fecha' }, { k: 'finca', t: 'Finca' }, { k: 'folio', t: 'Folio' }, { k: 'libro', t: 'Libro' },
        { k: 'matricula', t: 'Matrícula' }, { k: 'tiempo_residir', t: 'Tiempo de residir' }, { k: 'registrado', t: 'Registrada', tipo: 'check' }, { k: 'construccion', t: 'Tiene construcción', tipo: 'check' }, { k: 'propietario_diferente', t: 'El propietario es otra persona', tipo: 'check', ancho: 2 }, { k: 'propietario_nombre', t: 'Nombre del propietario', ancho: 2, si: (v) => v.propietario_diferente }, { k: 'observaciones', t: 'Observaciones', tipo: 'area', ancho: 4 }],
      guardar: async (v) => { if (v.zona != null) v.zona = Math.round(v.zona); const r = await guardarFila(ctx, 'inm_propiedades', v, x?.id, KP); aviso(`Propiedad ${r.codigo} guardada`); await despues(r.id); } });
  }
  const KI = ['nombre', 'documento', 'nit', 'telefono', 'correo', 'direccion', 'asociado_id', 'referencia_nombre', 'referencia_telefono', 'observaciones', 'estado'];
  async function editarInquilino(ctx, x, despues) {
    const as = await C.asociados(ctx);
    C.ventana({ titulo: x ? 'Editar inquilino' : 'Nuevo inquilino', sub: x?.codigo || 'El código se asigna al guardar', ancho: 'cre-ancho', valor: x ? { ...x } : { estado: 'ACTIVO' }, nota: 'Si es asociado, elígelo y sus datos se copian.',
      cambio: (k, v) => { if (k !== 'asociado_id' || !v.asociado_id) return false; const a = as.find((y) => y.id === v.asociado_id); ['nombre', 'documento', 'telefono'].forEach((c) => { v[c] ||= a[c]; }); return true; },
      campos: () => [{ k: 'asociado_id', t: 'Asociado', tipo: 'lista', op: as.map((a) => [a.id, `${a.codigo} · ${a.nombre}`]), ancho: 3 }, { k: 'estado', t: 'Estado', tipo: 'sel', op: ['ACTIVO', 'INACTIVO'], req: true }, { k: 'nombre', t: 'Nombre completo', req: true, ancho: 4 }, { k: 'documento', t: 'DPI' }, { k: 'nit', t: 'NIT' }, { k: 'telefono', t: 'Teléfono' }, { k: 'correo', t: 'Correo', min: true }, { k: 'direccion', t: 'Dirección', ancho: 4 }, { k: 'referencia_nombre', t: 'Referencia o fiador', ancho: 3 }, { k: 'referencia_telefono', t: 'Teléfono de la referencia' }, { k: 'observaciones', t: 'Observaciones', tipo: 'area', ancho: 4 }],
      guardar: async (v) => { const r = await guardarFila(ctx, 'inm_inquilinos', v, x?.id, KI); aviso(`Inquilino ${r.codigo} guardado`); await despues(r.id); } });
  }
  async function editarContrato(ctx, x, despues, de = {}) {
    const [ps, is] = await Promise.all([leer(ctx, 'inm_propiedades_resumen', 'codigo'), leer(ctx, 'inm_inquilinos', 'nombre')]), T = hoy();
    const libres = ps.filter((p) => ['DISPONIBLE', 'RESERVADA'].includes(p.situacion) || p.id === x?.propiedad_id), vis = is.filter((i) => i.estado === 'ACTIVO' || i.id === x?.inquilino_id);
    if (de.propiedad_id && !libres.some((p) => p.id === de.propiedad_id)) return aviso('La propiedad no está disponible: cambia su estado a DISPONIBLE');
    if (!libres.length) return aviso('No hay propiedades disponibles'); if (!vis.length) return aviso('Primero registra al inquilino');
    const renta = (v) => { const p = libres.find((y) => y.id === v.propiedad_id); if (p && num(p.renta_sugerida) && !num(v.renta)) { v.renta = num(p.renta_sugerida); v.deposito ||= v.renta; } };
    const v0 = x ? { ...x } : { fecha_inicio: T, fecha_fin: C.sumaDias(C.sumaMeses(T, 12), -1), moneda: 'GTQ', dia_pago: 5, dias_gracia: 0, mora_mensual: 0, iva: false, ...de }; if (!x) renta(v0); const fijo = !!x && num(x.facturado) > 0;
    C.ventana({ titulo: x ? 'Editar contrato' : 'Nuevo contrato de arrendamiento', sub: x?.codigo || 'El código se asigna al guardar', ancho: 'cre-ancho', valor: v0, nota: x ? (fijo ? 'Con facturación solo cambian la renta, el fin, el día de pago, la mora y el IVA.' : '') : 'El depósito en garantía se factura al guardar.',
      cambio: (k, v) => { if (k === 'propiedad_id') renta(v); if (k === 'fecha_inicio' && v.fecha_inicio && !x) v.fecha_fin = C.sumaDias(C.sumaMeses(v.fecha_inicio, 12), -1); return ['propiedad_id', 'moneda', 'fecha_inicio'].includes(k); },
      campos: () => [{ k: 'propiedad_id', t: 'Propiedad', tipo: 'lista', op: libres.map((p) => [p.id, `${p.codigo} · ${p.direccion}`]), req: true, ancho: 4, ro: fijo }, { k: 'inquilino_id', t: 'Inquilino', tipo: 'lista', op: vis.map((i) => [i.id, `${i.codigo} · ${i.nombre}`]), req: true, ancho: 4, ro: fijo },
        { k: 'fecha_inicio', t: 'Inicio', tipo: 'fecha', req: true, ro: fijo }, { k: 'fecha_fin', t: 'Fin', tipo: 'fecha', req: true }, { k: 'moneda', t: 'Moneda', tipo: 'sel', op: [['GTQ', 'Quetzales'], ['USD', 'Dólares']], req: true, ro: fijo }, { k: 'dia_pago', t: 'Día de pago', tipo: 'num', req: 'mayor' },
        { k: 'renta', t: 'Renta mensual', tipo: 'num', dec: 2, req: 'mayor' }, { k: 'mantenimiento', t: 'Mantenimiento mensual', tipo: 'num', dec: 2 }, { k: 'deposito', t: 'Depósito en garantía', tipo: 'num', dec: 2, ro: fijo }, { k: 'tipo_cambio', t: 'Tipo de cambio del depósito', tipo: 'num', nulo: true, si: (v) => v.moneda === 'USD' && !x },
        { k: 'dias_gracia', t: 'Días de gracia', tipo: 'num' }, { k: 'mora_mensual', t: '% de mora mensual', tipo: 'num' }, { k: 'iva', t: 'La renta incluye IVA', tipo: 'check', ancho: 2 }, { k: 'observaciones', t: 'Observaciones', tipo: 'area', ancho: 4 }],
      guardar: async (v) => { const p = Object.fromEntries(['propiedad_id', 'inquilino_id', 'fecha_inicio', 'fecha_fin', 'moneda', 'renta', 'mantenimiento', 'deposito', 'mora_mensual', 'iva', 'observaciones', 'tipo_cambio'].map((k) => [k, v[k] ?? null])); p.dia_pago = Math.round(v.dia_pago); p.dias_gracia = Math.round(num(v.dias_gracia)); const id = await rpc(ctx, 'inm_contrato_guardar', { p_loc: ctx.sel.loc, p_id: x?.id || null, p }); aviso('Contrato guardado'); await despues(id); } });
  }
  const irA = (p, id) => { location.hash = `#/creditos/${p}/${id}`; };

  // ---------------- Registro con lista y detalle ----------------
  // op: { id, titulo, icono, filtros(xs), leer(ctx), filtrar(x, f), claves, tarjeta(x), vacio, cab(x), kpis(x, h), tabs(x, h), pie(x, ctx), hijo(ctx, x), ver(s, tab, x, h, ctx), accion(a, el, ctx, x, h, recargar), nuevo, cols }
  function registro(op_) {
    window.PANTALLAS[op_.id] = (cont, _m, extra) => {
      let xs = [], h = null, tab = op_.tab, cual = null, cop = null; const actual = () => xs.find((x) => x.id === cual);
      const recargar = (ctx, f) => async (id) => { h = null; if (id) f.sel = id; await ctx.recargar(); };
      const detalle = (ctx) => {
        const x = actual(), s0 = ctx.pDet, tabs = op_.tabs(x, h);
        s0.innerHTML = `<div class="cre-panel"><header class="cre-cab"><div>${op_.cab(x)}</div>${marca(x.situacion || x.estado)}</header><div class="ec-kpis cre-k4">${op_.kpis(x, h).map(([t, v, c]) => C.kpi(t, v, c || '')).join('')}</div>${C.pestanas(tabs, tab)}<section class="cre-tab"></section><footer class="cre-acc">${op_.pie(x, ctx, h)}</footer></div>`;
        const s = s0.querySelector('.cre-tab'); if (!h) return cargando(s);
        if (tab === 'conta') {
          const cols = C.colsOper().filter(([t]) => !['Asociado', 'Crédito o cuenta'].includes(t)), ver = () => { cop = C.panelContable(ctx, s, h.ops, { sel: cop, cols, vacio: 'El contrato no tiene operaciones por contabilizar.' }); };
          if (h.ops) return ver(); cargando(s); const yo = h;
          return void C.partidas(ctx, (q) => q.eq('area', 'PROPIEDADES').eq('credito_codigo', x.codigo)).then((ps) => { yo.ops = ps.reverse(); if (h === yo && tab === 'conta' && s.isConnected) ver(); }, (e) => { s.innerHTML = `<p class="tk-vacio">${esc(C.texto(e))}</p>`; });
        }
        op_.ver(s, tab, x, h, ctx);
      };
      C.pantalla(cont, {
        titulo: op_.titulo, icono: op_.icono, grupo: GRUPO, dos: true, f: { ...(op_.f || {}), sel: Number(extra) || null },
        filtros: (ctx, f) => [op_.filtros(xs, f), `${ctx.ed && op_.nuevo ? boton('nuevo', op_.textoNuevo || 'Nuevo', 'ti-plus', { p: 1 }) : ''}${C.EXP}`],
        cargar: async (ctx, f) => { xs = await op_.leer(ctx); h = null; const y = xs.find((x) => x.id === f.sel); if (y && !op_.filtrar(y, f)) Object.keys(op_.f || {}).forEach((k) => { f[k] = ''; }); },
        pintar: async (ctx, f) => {
          const ys = C.buscar(xs.filter((x) => op_.filtrar(x, f)), f.q, ...op_.claves); ctx.vis = ys; if (!ys.some((x) => x.id === f.sel)) f.sel = ys[0]?.id ?? null; cual = f.sel;
          C.lista(ctx.pMae, ys, op_.tarjeta, f.sel, op_.vacio);
          if (!cual) { ctx.pDet.innerHTML = ctx.vacio(op_.vacio, op_.icono); return; }
          if (h?.id !== cual) { const id = cual; h = null; cop = null; detalle(ctx); const n = await op_.hijo(ctx, actual()); if (id !== cual) return; h = { id, ...n }; }
          detalle(ctx);
        },
        clic: (e, ctx) => {
          const o = tab === 'conta' && !e.target.closest('button, a') && e.target.closest('.csc-ops tbody tr[data-id]'); if (o) { cop = o.dataset.id; return detalleOp(ctx); }
          const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; detalle(ctx); }
        },
        accion: async (a, el, ctx, f) => {
          const x = actual(), rec = recargar(ctx, f);
          if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo: op_.titulo, cols: op_.cols(), filas: ctx.vis });
          if (a === 'nuevo') return op_.nuevo(ctx, rec);
          if (await C.contabilizar(a, el, ctx, rec)) return;
          if (h && await comun(a, el, ctx, h.gs, h.zs, rec)) return;
          if (x) return op_.accion(a, el, ctx, x, h, rec);
        }
      });
      const detalleOp = (ctx) => C.panelContable(ctx, ctx.pDet.querySelector('.cre-tab'), h.ops, { sel: cop, cols: C.colsOper().filter(([t]) => !['Asociado', 'Crédito o cuenta'].includes(t)) });
    };
  }
  const tablaCargos = (s, xs, ctx, corta) => C.tabla(s, conAcc(corta ? sinCont(COLS_CARGO()) : COLS_CARGO().filter(([t]) => !['Factura electrónica', 'Propiedad'].includes(t)), (x) => accCargo(x, ctx.ed)), xs, { total: true, vacio: 'Sin documentos facturados.' });
  const cargosDe = (ctx, k, id) => leer(ctx, 'inm_cargos_resumen', 'fecha', (q) => q.eq(k, id)).then((xs) => xs.reverse());
  const borrar = async (ctx, tabla, x, rec) => { if (!confirm(`¿Quitar ${x.codigo}? No se puede deshacer.`)) return; const { error } = await ctx.sb.from(tabla).delete().eq('id', x.id); if (error) return aviso(error.code === '23503' ? 'Tiene contratos: no se puede quitar' : C.texto(error)); aviso('Registro quitado'); await rec(); };

  registro({ id: 'prop-propiedades', titulo: 'Propiedades', icono: 'ti-building-estate', f: { estado: '', tipo: '' }, tab: 'ficha', claves: ['codigo', 'direccion', 'asociado_nombre', 'inquilino_nombre', 'finca', 'observaciones'], cols: COLS_PROP, textoNuevo: 'Nueva', vacio: 'No hay propiedades con ese filtro.',
    filtros: () => `${C.fSel('estado', 'Estado', ['ALQUILADA', ...ESTADOS], { todos: 'Todos' })}${C.fSel('tipo', 'Tipo', TIPOS, { todos: 'Todos' })}${C.fBuscar('Código, dirección o propietario')}`,
    leer: (ctx) => leer(ctx, 'inm_propiedades_resumen', 'codigo'), filtrar: (x, f) => (!f.estado || x.situacion === f.estado) && (!f.tipo || x.tipo === f.tipo),
    tarjeta: (x) => ({ a: x.codigo, b: x.direccion, c: x.asociado_nombre || x.tipo, d: x.renta ? mon(x) : '', marca: x.situacion }),
    cab: (x) => `<h3>${esc(x.codigo)} · ${esc(x.tipo)}</h3><small>${esc(x.direccion)}</small>`,
    kpis: (x, h) => [['Renta mensual', x.renta ? mon(x) : num(x.renta_sugerida) ? `${Q(x.renta_sugerida)} sugerida` : 'Sin contrato'], ['Facturado', h ? Q(suma(h.gs.filter((g) => g.estado === 'OPERADO' && g.tipo !== 'DEPÓSITO'), (g) => g.valor)) : '…'], ['Por cobrar', h ? Q(suma(h.gs.filter((g) => g.estado === 'OPERADO'), (g) => g.saldo)) : '…'], ['Valor registral', Q(x.valor_registral)]],
    tabs: (x, h) => [['ficha', 'Ficha'], ['contratos', `Contratos (${h?.cs.length ?? '…'})`], ['cargos', `Facturación (${h?.gs.length ?? '…'})`]],
    hijo: async (ctx, x) => { const [cs, gs] = await Promise.all([leer(ctx, 'inm_contratos_resumen', 'fecha_inicio', (q) => q.eq('propiedad_id', x.id)), cargosDe(ctx, 'propiedad_id', x.id)]); return { cs: cs.reverse(), gs }; },
    ver: (s, tab, x, h, ctx) => {
      if (tab === 'contratos') return C.tabla(s, COLS_CONT().filter(([t]) => t !== 'Propiedad'), h.cs, { vacio: 'La propiedad no tiene contratos.' });
      if (tab === 'cargos') return tablaCargos(s, h.gs, ctx);
      const si = (v) => (v ? 'SÍ' : 'NO');
      s.innerHTML = `${C.datos([['Propietario', [x.asociado_codigo, x.asociado_nombre].filter(Boolean).join(' · ') || x.propietario_nombre], ['Inquilino actual', x.inquilino_nombre], ['Contrato', x.contrato_codigo ? `${x.contrato_codigo} · hasta ${dia(x.contrato_fin)}` : ''], ['Departamento', x.departamento], ['Municipio', x.municipio], ['Zona', x.zona || ''], ['Metros cuadrados', num(x.metros) ? num(x.metros).toLocaleString('es-GT') : ''], ['Renta sugerida', num(x.renta_sugerida) ? Q(x.renta_sugerida) : ''], ['Tiene construcción', si(x.construccion)], ['Tiempo de residir', x.tiempo_residir], ['El propietario es otra persona', si(x.propietario_diferente)], ['Matrícula', x.matricula]])}
        <h4 class="cre-sec">Datos registrales</h4>${C.datos([['Registrada', si(x.registrado)], ['No. de escritura', x.escritura_numero], ['Fecha de la escritura', dia(x.escritura_fecha)], ['Notario autorizante', x.notario], ['Fecha de autorización', dia(x.fecha_autorizado)], ['Finca', x.finca], ['Folio', x.folio], ['Libro', x.libro]])}${x.observaciones ? `<h4 class="cre-sec">Observaciones</h4><p class="cre-info">${esc(x.observaciones)}</p>` : ''}`;
    },
    pie: (x, ctx, h) => `${ctx.ed ? `${boton('editar', 'Editar', 'ti-edit', { p: 1 })}${x.contrato_id ? '' : boton('contrato', 'Nuevo contrato', 'ti-file-plus')}` : ''}${boton('ficha', 'Imprimir ficha', 'ti-printer')}${x.asociado_id ? `<a class="boton secundario-sm" href="#/creditos/cre-asociados/${x.asociado_id}">${icono('ti-user')} Ver asociado</a>` : ''}${ctx.ed && h && !h.cs.length ? boton('quitar', 'Quitar', 'ti-trash') : ''}`,
    nuevo: (ctx, rec) => editarPropiedad(ctx, null, rec),
    accion: (a, el, ctx, x, h, rec) => {
      if (a === 'editar') return editarPropiedad(ctx, x, rec);
      if (a === 'contrato') return editarContrato(ctx, null, (id) => irA('prop-contratos', id), { propiedad_id: x.id });
      if (a === 'quitar') return borrar(ctx, 'inm_propiedades', x, rec);
      if (a === 'ficha') C.imprimir('Ficha de la propiedad', `${C.impEST}<h1>Ficha de la propiedad ${esc(x.codigo)}</h1><h2>${esc(x.tipo)} · Estado: ${esc(x.situacion)}</h2>${C.impG([['Dirección', x.direccion, 1], ['Municipio', x.municipio], ['Departamento', x.departamento], ['Propietario', [x.asociado_codigo, x.asociado_nombre].filter(Boolean).join(' · ') || x.propietario_nombre, 1], ['Metros cuadrados', num(x.metros)], ['Valor registral', Q(x.valor_registral)], ['Escritura', x.escritura_numero], ['Fecha de la escritura', dia(x.escritura_fecha)], ['Notario', x.notario, 1], ['Finca', x.finca], ['Folio', x.folio], ['Libro', x.libro], ['Inquilino', x.inquilino_nombre], ['Observaciones', x.observaciones, 1]])}${h?.cs.length ? `<h3>Contratos</h3>${C.impT(['Contrato', 'Inquilino', 'Inicio', 'Fin', 'Renta', 'Estado'], h.cs.map((c) => [c.codigo, c.inquilino_nombre, dia(c.fecha_inicio), dia(c.fecha_fin), mon(c), c.situacion]))}` : ''}`, op(ctx));
    } });

  registro({ id: 'prop-inquilinos', titulo: 'Inquilinos', icono: 'ti-users', f: { estado: '' }, tab: 'contratos', claves: ['codigo', 'nombre', 'documento', 'telefono', 'nit'], vacio: 'No hay inquilinos con ese filtro.',
    cols: () => [TX('Código', (x) => x.codigo), TX('Nombre', (x) => x.nombre), TX('DPI', (x) => x.documento || ''), TX('NIT', (x) => x.nit || ''), TX('Teléfono', (x) => x.telefono || ''), TX('Correo', (x) => x.correo || ''), TX('Propiedades', (x) => x.props), M('Saldo Q', (x) => x.saldo), M('Vencido Q', (x) => x.vencido), TX('Estado', (x) => x.estado)],
    filtros: () => `${C.fSel('estado', 'Estado', [['ACTIVO', 'Activos'], ['INACTIVO', 'Inactivos'], ['MORA', 'Con saldo vencido']], { todos: 'Todos' })}${C.fBuscar('Código, nombre o teléfono')}`,
    leer: async (ctx) => { const [xs, cs] = await Promise.all([leer(ctx, 'inm_inquilinos', 'nombre'), leer(ctx, 'inm_contratos_resumen', 'codigo')]); return xs.map((x) => { const m = cs.filter((c) => c.inquilino_id === x.id); return { ...x, cs: m, props: m.filter(vivo).map((c) => c.propiedad_codigo).join(', '), saldo: suma(m, (c) => c.saldo), vencido: suma(m, (c) => c.vencido), garantia: suma(m, (c) => c.garantia) }; }); },
    filtrar: (x, f) => !f.estado || (f.estado === 'MORA' ? x.vencido > 0 : x.estado === f.estado), tarjeta: (x) => ({ a: x.codigo, b: x.nombre, c: x.props || x.telefono || '', d: x.saldo ? Q(x.saldo) : '', marca: x.estado }),
    cab: (x) => `<h3>${esc(x.codigo)} · ${esc(x.nombre)}</h3><small>${esc([x.documento && `DPI ${x.documento}`, x.telefono, x.correo].filter(Boolean).join(' · '))}</small>`,
    kpis: (x) => [['Contratos vigentes', String(x.cs.filter(vivo).length)], ['Por cobrar', Q(x.saldo)], ['Vencido', Q(x.vencido), x.vencido ? 'cre-rojo' : ''], ['Depósito en garantía', Q(x.garantia)]],
    tabs: (x, h) => [['contratos', `Contratos (${x.cs.length})`], ['cargos', `Facturación (${h?.gs.length ?? '…'})`], ['cobros', `Recibos (${h?.zs.length ?? '…'})`], ['ficha', 'Ficha']],
    hijo: async (ctx, x) => { const [gs, zs] = await Promise.all([cargosDe(ctx, 'inquilino_id', x.id), leer(ctx, 'inm_cobros_resumen', 'fecha', (q) => q.eq('inquilino_id', x.id))]); return { gs, zs: zs.reverse() }; },
    ver: (s, tab, x, h, ctx) => {
      if (tab === 'contratos') return C.tabla(s, COLS_CONT().filter(([t]) => t !== 'Inquilino'), x.cs, { total: true, vacio: 'El inquilino no tiene contratos.' });
      if (tab === 'cargos') return tablaCargos(s, h.gs, ctx);
      if (tab === 'cobros') return C.tabla(s, conAcc(COLS_COBRO().filter(([t]) => t !== 'Inquilino'), (z) => accCobro(z, ctx.ed)), h.zs, { total: true, vacio: 'Sin recibos.' });
      s.innerHTML = C.datos([['DPI', x.documento], ['NIT', x.nit], ['Teléfono', x.telefono], ['Correo', x.correo], ['Dirección', x.direccion], ['Referencia o fiador', x.referencia_nombre], ['Teléfono de la referencia', x.referencia_telefono], ['Observaciones', x.observaciones], ['Registrado por', x.creado_por_nombre]]);
    },
    pie: (x, ctx) => (ctx.ed ? `${boton('editar', 'Editar', 'ti-edit', { p: 1 })}${boton('contrato', 'Nuevo contrato', 'ti-file-plus')}${x.cs.length ? '' : boton('quitar', 'Quitar', 'ti-trash')}` : ''), nuevo: (ctx, rec) => editarInquilino(ctx, null, rec),
    accion: (a, el, ctx, x, h, rec) => { if (a === 'editar') return editarInquilino(ctx, x, rec); if (a === 'contrato') return editarContrato(ctx, null, (id) => irA('prop-contratos', id), { inquilino_id: x.id }); if (a === 'quitar') return borrar(ctx, 'inm_inquilinos', x, rec); } });

  registro({ id: 'prop-contratos', titulo: 'Contratos de arrendamiento', icono: 'ti-file-text', f: { estado: '' }, tab: 'cargos', claves: ['codigo', 'inquilino_nombre', 'propiedad_codigo', 'direccion', 'asociado_nombre'], vacio: 'No hay contratos con ese filtro.', cols: COLS_CONT,
    filtros: () => `${C.fSel('estado', 'Estado', [['VIVOS', 'Vigentes'], ['POR VENCER', 'Por vencer en 60 días'], ['VENCIDO', 'Vencidos sin renovar'], ['SALDO', 'Con saldo vencido'], ['FINALIZADO', 'Finalizados'], ['ANULADO', 'Anulados']], { todos: 'Todos' })}${C.fBuscar('Contrato, inquilino o propiedad')}`,
    leer: async (ctx) => (await leer(ctx, 'inm_contratos_resumen', 'codigo')).reverse(), filtrar: (x, f) => !f.estado || (f.estado === 'VIVOS' ? vivo(x) : f.estado === 'SALDO' ? num(x.vencido) > 0 : x.situacion === f.estado),
    tarjeta: (x) => ({ a: x.codigo, b: x.inquilino_nombre, c: `${x.propiedad_codigo} · hasta ${dia(x.fecha_fin)}`, d: mon(x), marca: x.situacion }),
    cab: (x) => `<h3>${esc(x.codigo)} · ${esc(x.inquilino_nombre)}</h3><small>${esc(x.propiedad_codigo)} · ${esc(x.direccion)}</small>`,
    kpis: (x) => [['Renta mensual', mon(x)], ['Por cobrar', Q(x.saldo)], ['Vencido', Q(x.vencido), num(x.vencido) ? 'cre-rojo' : ''], ['Depósito en garantía', Q(x.garantia)]],
    tabs: (x, h) => [['cargos', `Facturación (${h?.gs.length ?? '…'})`], ['cobros', `Recibos (${h?.zs.length ?? '…'})`], ['conta', 'Contabilización'], ['ficha', 'Condiciones']],
    hijo: async (ctx, x) => { const [gs, zs] = await Promise.all([cargosDe(ctx, 'contrato_id', x.id), leer(ctx, 'inm_cobros_resumen', 'fecha', (q) => q.eq('contrato_id', x.id))]); return { gs, zs: zs.reverse() }; },
    ver: (s, tab, x, h, ctx) => {
      if (tab === 'cargos') return tablaCargos(s, h.gs, ctx, true);
      if (tab === 'cobros') return C.tabla(s, conAcc(sinCont(COLS_COBRO()), (z) => accCobro(z, ctx.ed)), h.zs, { total: true, vacio: 'Sin recibos.' });
      s.innerHTML = `${C.datos([['Propietario', x.asociado_nombre], ['Inicio', dia(x.fecha_inicio)], ['Fin', dia(x.fecha_fin)], ['Moneda', x.moneda === 'USD' ? 'Dólares' : 'Quetzales'], ['Renta mensual', mon(x)], ['Mantenimiento mensual', mon(x, 'mantenimiento')], ['Depósito pactado', mon(x, 'deposito')], ['Día de pago', x.dia_pago], ['Días de gracia', x.dias_gracia], ['% de mora mensual', num(x.mora_mensual)], ['La renta incluye IVA', x.iva ? 'SÍ' : 'NO'], ['Teléfono del inquilino', x.inquilino_telefono], ['Terminado el', dia(x.terminado_en)], ['Motivo', x.motivo], ['Observaciones', x.observaciones]])}
        ${x.historial?.length ? `<h4 class="cre-sec">Renovaciones</h4>${C.datos(x.historial.map((r) => [dia(r.fecha), `Hasta ${dia(r.fin)} · renta ${fmt.monto(num(r.renta_anterior))} → ${fmt.monto(num(r.renta))}`]))}` : ''}`;
    },
    pie: (x, ctx) => `${ctx.ed ? `${num(x.saldo) ? boton('cobrar', 'Cobrar', 'ti-cash', { p: 1 }) : ''}${x.estado === 'ANULADO' ? '' : boton('cargo', 'Cargo adicional', 'ti-file-plus')}${vivo(x) ? `${boton('renovar', 'Renovar', 'ti-refresh')}${boton('editar', 'Editar', 'ti-edit')}` : ''}${num(x.garantia) ? boton('devolver', 'Devolver depósito', 'ti-arrow-back-up') : ''}${vivo(x) ? boton('finalizar', 'Finalizar', 'ti-lock') : ''}` : ''}${boton('estado', 'Estado de cuenta', 'ti-printer')}`,
    nuevo: (ctx, rec) => editarContrato(ctx, null, rec), textoNuevo: 'Nuevo',
    accion: (a, el, ctx, x, h, rec) => {
      const T = hoy();
      if (a === 'cobrar') return cobrar(ctx, x.id, rec); if (a === 'cargo') return cargoNuevo(ctx, x, rec); if (a === 'editar') return editarContrato(ctx, x, rec); if (a === 'devolver') return devolver(ctx, x, rec); if (a === 'estado') return h && imprimirEstado(ctx, x, h);
      if (a === 'renovar') return C.ventana({ titulo: 'Renovar contrato', sub: `${x.codigo} · termina el ${dia(x.fecha_fin)}`, textoBoton: 'Renovar', valor: { fin: C.sumaMeses(x.fecha_fin, 12), renta: num(x.renta), mantenimiento: num(x.mantenimiento) }, campos: [{ k: 'fin', t: 'Nueva fecha de fin', tipo: 'fecha', req: true, ancho: 2 }, { k: 'renta', t: 'Renta mensual', tipo: 'num', dec: 2, req: 'mayor', ancho: 2 }, { k: 'mantenimiento', t: 'Mantenimiento mensual', tipo: 'num', dec: 2, ancho: 2 }, { k: 'i', tipo: 'info', ancho: 2, html: (v) => `Cambio de la renta: <b>${num(x.renta) ? ((num(v.renta) / num(x.renta) - 1) * 100).toFixed(2) : '0.00'} %</b>` }],
        guardar: async (v) => { await rpc(ctx, 'inm_contrato_renovar', { p_id: x.id, p_fin: v.fin, p_renta: r2(v.renta), p_mantenimiento: r2(v.mantenimiento) }); aviso('Contrato renovado'); await rec(); } });
      if (a === 'finalizar') return C.ventana({ titulo: 'Finalizar contrato', sub: `${x.codigo} · ${x.inquilino_nombre}`, textoBoton: 'Finalizar', valor: { fecha: T }, nota: num(x.saldo) ? `Queda pendiente de cobro ${Q(x.saldo)}.` : 'La propiedad queda disponible.', campos: [{ k: 'fecha', t: 'Fecha de entrega', tipo: 'fecha', max: T, req: true, ancho: 2 }, { k: 'motivo', t: 'Motivo', tipo: 'area', req: true, ancho: 4 }], guardar: async (v) => { await rpc(ctx, 'inm_contrato_finalizar', { p_id: x.id, p_fecha: v.fecha, p_motivo: v.motivo }); aviso('Contrato finalizado'); await rec(); } });
    } });

  registro({ id: 'prop-asociados', titulo: 'Asociados propietarios', icono: 'ti-user-shield', f: { ver: 'CON' }, tab: 'props', claves: ['codigo', 'nombre', 'documento', 'telefono'], vacio: 'No hay asociados con ese filtro.',
    cols: () => [TX('Código', (x) => x.codigo), TX('Asociado', (x) => x.nombre), TX('Documento', (x) => x.documento || ''), TX('Teléfono', (x) => x.telefono || ''), N('Propiedades', (x) => x.ps.length), N('Alquiladas', (x) => x.alq), M('Valor registral Q', (x) => x.valor), M('Facturado Q', (x) => x.facturado), M('Por cobrar Q', (x) => x.saldo)],
    filtros: () => `${C.fSel('ver', 'Asociados', [['CON', 'Con propiedades'], ['ALQ', 'Con propiedades alquiladas'], ['SIN', 'Sin propiedades']], { todos: 'Todos' })}${C.fBuscar()}`,
    leer: async (ctx) => { const [as, ps, cs] = await Promise.all([C.asociados(ctx), leer(ctx, 'inm_propiedades_resumen', 'codigo'), leer(ctx, 'inm_contratos_resumen', 'codigo')]); return as.map((a) => { const p = ps.filter((x) => x.asociado_id === a.id), c = cs.filter((x) => x.asociado_id === a.id); return { ...a, ps: p, cs: c, alq: p.filter((x) => x.situacion === 'ALQUILADA').length, valor: suma(p, (x) => x.valor_registral), facturado: suma(c, (x) => x.facturado), saldo: suma(c, (x) => x.saldo) }; }); },
    filtrar: (x, f) => !f.ver || (f.ver === 'CON' ? x.ps.length > 0 : f.ver === 'ALQ' ? x.alq > 0 : !x.ps.length), tarjeta: (x) => ({ a: x.codigo, b: x.nombre, c: `${x.ps.length} ${x.ps.length === 1 ? 'propiedad' : 'propiedades'}`, d: x.valor ? Q(x.valor) : '', marca: x.estado }),
    cab: (x) => `<h3>${esc(x.codigo)} · ${esc(x.nombre)}</h3><small>${esc([x.documento, x.telefono].filter(Boolean).join(' · '))}</small>`,
    kpis: (x) => [['Propiedades', `${x.ps.length} · ${x.alq} alquiladas`], ['Valor registral', Q(x.valor)], ['Rentas facturadas', Q(x.facturado)], ['Por cobrar', Q(x.saldo)]],
    tabs: (x, h) => [['props', `Propiedades (${x.ps.length})`], ['contratos', `Contratos (${x.cs.length})`], ['cargos', `Facturación (${h?.gs.length ?? '…'})`]],
    hijo: async (ctx, x) => ({ gs: x.cs.length ? await cargosDe(ctx, 'asociado_id', x.id) : [] }),
    ver: (s, tab, x, h, ctx) => { if (tab === 'props') return C.tabla(s, COLS_PROP().filter(([t]) => t !== 'Propietario'), x.ps, { total: true, vacio: 'El asociado no tiene propiedades.' }); if (tab === 'contratos') return C.tabla(s, COLS_CONT(), x.cs, { total: true, vacio: 'Sus propiedades no tienen contratos.' }); tablaCargos(s, h.gs, ctx); },
    pie: (x, ctx) => `${ctx.ed ? boton('propiedad', 'Nueva propiedad', 'ti-plus', { p: 1 }) : ''}<a class="boton secundario-sm" href="#/creditos/cre-asociados/${x.id}">${icono('ti-user')} Ficha del asociado</a><a class="boton secundario-sm" href="#/creditos/cre-estado-asociado/${x.id}">${icono('ti-user-dollar')} Estado de cuenta</a>`,
    accion: (a, el, ctx, x, h, rec) => { if (a === 'propiedad') return editarPropiedad(ctx, null, (id) => irA('prop-propiedades', id), x.id); } });

  // ---------------- Facturación y cobros ----------------
  window.PANTALLAS['prop-facturacion'] = (cont) => {
    let xs = [];
    C.pantalla(cont, { titulo: 'Facturación', icono: 'ti-file-invoice', grupo: GRUPO, f: { desde: C.sumaMeses(inicioMes(hoy()), -2), hasta: hoy(), estado: '', tipo: '' },
      filtros: (ctx) => [`${C.fFecha('desde', 'Desde', 1)}${C.fFecha('hasta', 'Hasta', 1)}${C.fSel('tipo', 'Tipo', Object.entries(CARGOS), { todos: 'Todos' })}${C.fSel('estado', 'Estado', [['DEBE', 'Con saldo'], ['VENCIDA', 'Vencidos'], ['PAGADO', 'Pagados'], ['SINFEL', 'Sin factura electrónica'], ['ANULADO', 'Anulados']], { todos: 'Todos' })}${C.fBuscar('Inquilino, contrato o propiedad')}`, `${ctx.ed ? `<a class="boton primario-sm" href="#/creditos/prop-facturar-mes">${icono('ti-calendar-dollar')} Rentas del mes</a>${boton('cargo', 'Cargo adicional', 'ti-file-plus')}` : ''}${C.EXP}`],
      cargar: async (ctx, f) => { xs = (await leer(ctx, 'inm_cargos_resumen', 'fecha', (q) => q.gte('fecha', f.desde || '1900-01-01').lte('fecha', f.hasta || '2999-12-31'))).reverse(); },
      pintar: (ctx, f) => {
        const e = { DEBE: (x) => x.estado === 'OPERADO' && num(x.saldo) > 0, SINFEL: (x) => x.estado === 'OPERADO' && !x.fel && x.tipo !== 'DEPÓSITO' }[f.estado] || ((x) => !f.estado || x.situacion === f.estado);
        const ys = C.buscar(xs.filter((x) => (!f.tipo || x.tipo === f.tipo) && e(x)), f.q, 'inquilino_nombre', 'contrato_codigo', 'propiedad_codigo', 'concepto', 'fel', 'numero'), op1 = ys.filter((x) => x.estado === 'OPERADO'); ctx.vis = ys;
        const s = panel(ctx, [['Facturado', op1, (x) => x.valor], ['Pagado', op1, (x) => x.pagado], ['Por cobrar', op1, (x) => x.saldo], ['Vencido', op1.filter((x) => x.situacion === 'VENCIDA'), (x) => x.saldo]].map(([t, z, v], i) => C.kpi(t, Q(suma(z, v)), i === 3 && z.length ? 'cre-rojo' : '')).join(''));
        C.tabla(s, conAcc(COLS_CARGO(), (x) => accCargo(x, ctx.ed)), ys, { total: true, mantener: true, vacio: 'Sin documentos en el período.' });
      },
      accion: async (a, el, ctx, f) => { if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo: 'Facturación de propiedades', cols: COLS_CARGO(), filas: ctx.vis, parametros: [`Del ${dia(f.desde)} al ${dia(f.hasta)}`] }); if (a === 'cargo') return cargoNuevo(ctx, null, ctx.recargar); await comun(a, el, ctx, xs, null, ctx.recargar); } });
  };
  window.PANTALLAS['prop-cobros'] = (cont) => {
    let xs = [];
    C.pantalla(cont, { titulo: 'Cobros y recibos', icono: 'ti-receipt', grupo: GRUPO, f: { desde: C.sumaMeses(inicioMes(hoy()), -2), hasta: hoy(), estado: '', mov: '' },
      filtros: (ctx) => [`${C.fFecha('desde', 'Desde', 1)}${C.fFecha('hasta', 'Hasta', 1)}${C.fSel('mov', 'Movimiento', [['INGRESO', 'Cobros'], ['EGRESO', 'Devoluciones']], { todos: 'Todos' })}${C.fSel('estado', 'Estado', ['OPERADO', 'ANULADO'], { todos: 'Todos' })}${C.fBuscar('Recibo, inquilino o contrato')}`, `${ctx.ed ? boton('nuevo', 'Nuevo cobro', 'ti-cash', { p: 1 }) : ''}${C.EXP}`],
      cargar: async (ctx, f) => { xs = (await leer(ctx, 'inm_cobros_resumen', 'fecha', (q) => q.gte('fecha', f.desde || '1900-01-01').lte('fecha', f.hasta || '2999-12-31'))).reverse(); },
      pintar: (ctx, f) => {
        const ys = C.buscar(xs.filter((x) => (!f.mov || x.movimiento === f.mov) && (!f.estado || x.estado === f.estado)), f.q, 'numero', 'inquilino_nombre', 'contrato_codigo', 'propiedad_codigo', 'documento', 'concepto'), o = ys.filter((x) => x.estado === 'OPERADO'), i = o.filter((x) => x.movimiento === 'INGRESO'); ctx.vis = ys;
        const s = panel(ctx, `${C.kpi('Cobrado', Q(suma(i, (x) => x.valor)))}${C.kpi('En efectivo', Q(suma(i, (x) => x.efectivo)))}${C.kpi('En bancos', Q(suma(i, (x) => num(x.cheque) + num(x.deposito) + num(x.transferencia))))}${C.kpi('Devoluciones de depósito', Q(suma(o.filter((x) => x.movimiento === 'EGRESO'), (x) => x.valor)))}`);
        C.tabla(s, conAcc(COLS_COBRO(), (x) => accCobro(x, ctx.ed)), ys, { total: true, mantener: true, vacio: 'Sin recibos en el período.' });
      },
      accion: async (a, el, ctx, f) => {
        if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo: 'Cobros de propiedades', cols: COLS_COBRO(), filas: ctx.vis, parametros: [`Del ${dia(f.desde)} al ${dia(f.hasta)}`] });
        if (a === 'nuevo') { const cs = (await leer(ctx, 'inm_contratos_resumen', 'codigo')).filter((x) => num(x.saldo) > 0); if (!cs.length) return aviso('No hay contratos con saldo por cobrar'); return C.ventana({ titulo: 'Nuevo cobro', textoBoton: 'Continuar', campos: [{ k: 'c', t: 'Contrato', tipo: 'lista', op: cs.map((x) => [x.id, `${x.codigo} · ${x.inquilino_nombre} · debe ${Q(x.saldo)}`]), req: true, ancho: 4 }], guardar: async (v) => { await cobrar(ctx, v.c, ctx.recargar); return false; } }); }
        await comun(a, el, ctx, null, xs, ctx.recargar);
      } });
  };

  // ---------------- Procesos ----------------
  const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'], mesT = (m) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
  window.PANTALLAS['prop-facturar-mes'] = (cont) => {
    let r = { filas: [] }; const m0 = inicioMes(hoy()), meses = Array.from({ length: 14 }, (_, i) => C.sumaMeses(m0, 1 - i)).map((m) => [m, mesT(m)]);
    const cols = [TX('Contrato', (x) => x.contrato, (x) => ir('prop-contratos', x.contrato_id, x.contrato)), TX('Propiedad', (x) => x.propiedad), TX('Inquilino', (x) => x.inquilino), TX('Tipo', (x) => CARGOS[x.tipo]), TX('Período', (x) => `${dia(x.desde)} al ${dia(x.hasta)}`), TX('Vence', (x) => dia(x.vence)), TX('Moneda', (x) => x.moneda), ['Valor', 'numero', (x) => num(x.monto), (x) => fmt.monto(num(x.monto))], TX('Documento', (x) => (x.factura ? `No. ${x.factura}` : '')), TX('Estado', (x) => x.situacion, (x) => marca(x.situacion))];
    const T1 = () => r.filas.filter((x) => x.situacion === 'POR FACTURAR'), dol = () => T1().some((x) => x.moneda === 'USD');
    C.pantalla(cont, { titulo: 'Facturar rentas del mes', icono: 'ti-calendar-dollar', grupo: GRUPO, f: { mes: m0, fecha: hoy(), tc: '' },
      filtros: (ctx) => [`${C.fSel('mes', 'Mes', meses, { leer: 1 })}${C.fFecha('fecha', 'Fecha de los documentos')}${dol() ? '<label class="campo"><span>Tipo de cambio</span><input type="number" step="any" min="0" data-f="tc" inputmode="decimal"></label>' : ''}`, `${ctx.ed ? boton('generar', 'Facturar pendientes', 'ti-file-invoice', { p: 1, dis: !T1().length }) : ''}${C.EXP}`],
      cargar: async (ctx, f) => { r = await rpc(ctx, 'inm_facturar_mes', { p_loc: ctx.sel.loc, p_mes: f.mes }); },
      pintar: (ctx, f) => {
        const p = T1(), h = r.filas.filter((x) => x.factura), q = (xs, m) => suma(xs.filter((x) => x.moneda === m), (x) => x.monto), usd = q(p, 'USD'); ctx.vis = r.filas;
        const s = panel(ctx, `${C.kpi('Contratos del mes', String(new Set(r.filas.map((x) => x.contrato_id)).size))}${C.kpi('Por facturar', `${p.length} · ${Q(q(p, 'GTQ'))}${usd ? ` + $ ${fmt.monto(usd)}` : ''}`)}${C.kpi('Ya facturado', `${h.length} · ${Q(suma(h, (x) => x.valor))}`)}${C.kpi('Mes', mesT(f.mes))}`);
        C.tabla(s, cols, r.filas, { vacio: 'Ningún contrato vigente cubre ese mes.' });
      },
      accion: async (a, el, ctx, f) => {
        if (a !== 'generar') return C.exportar(ctx, a, { titulo: 'Rentas del mes', cols, filas: ctx.vis, total: false, parametros: [mesT(f.mes)] });
        if (dol() && !(num(f.tc) > 0)) return aviso('Indica el tipo de cambio: hay contratos en dólares');
        if (!confirm(`¿Facturar ${T1().length} documento(s) de ${mesT(f.mes)}?`)) return;
        const x = await rpc(ctx, 'inm_facturar_mes', { p_loc: ctx.sel.loc, p_mes: f.mes, p_generar: true, p_tc: num(f.tc) || null, p_fecha: f.fecha || null }); aviso(`${x.generadas} documento(s) facturados por ${Q(x.total)}, con su partida`); await ctx.recargar();
      } });
  };
  window.PANTALLAS['prop-mora'] = (cont) => {
    let r = { filas: [] };
    const cols = [TX('Documento', (x) => `No. ${x.numero}`), TX('Contrato', (x) => x.contrato), TX('Propiedad', (x) => x.propiedad), TX('Inquilino', (x) => x.inquilino), TX('Concepto', (x) => x.concepto), TX('Vence', (x) => dia(x.vence)), N('Días de atraso', (x) => x.dias), M('Saldo Q', (x) => x.saldo), ['% mensual', 'numero', (x) => num(x.porcentaje)], M('Mora Q', (x) => x.mora)];
    C.pantalla(cont, { titulo: 'Mora de rentas', icono: 'ti-percentage', grupo: GRUPO, f: { fecha: hoy() },
      filtros: (ctx) => [`${C.fFecha('fecha', 'Calcular al', 1)}${C.fBuscar('Inquilino, contrato o propiedad')}`, `${ctx.ed ? boton('generar', 'Cargar mora', 'ti-percentage', { p: 1, dis: !r.filas.length }) : ''}${C.EXP}`],
      cargar: async (ctx, f) => { r = await rpc(ctx, 'inm_mora', { p_loc: ctx.sel.loc, p_fecha: f.fecha || hoy() }); },
      pintar: (ctx, f) => {
        const ys = C.buscar(r.filas, f.q, 'inquilino', 'contrato', 'propiedad', 'concepto'); ctx.vis = ys;
        C.tabla(panel(ctx, `${C.kpi('Documentos vencidos', String(ys.length))}${C.kpi('Saldo vencido', Q(suma(ys, (x) => x.saldo)))}${C.kpi('Mora por cargar', Q(suma(ys, (x) => x.mora)))}`, 'cre-k3'), cols, ys, { total: true, vacio: 'No hay mora por cargar: se carga una vez al mes por documento, según el porcentaje de cada contrato.' });
      },
      accion: async (a, el, ctx, f) => {
        if (a !== 'generar') return C.exportar(ctx, a, { titulo: 'Mora de rentas', cols, filas: ctx.vis, parametros: [`Al ${dia(f.fecha)}`] });
        if (!ctx.vis.length || !confirm(`¿Cargar ${Q(suma(ctx.vis, (x) => x.mora))} de mora a ${ctx.vis.length} documento(s)?`)) return;
        const x = await rpc(ctx, 'inm_mora', { p_loc: ctx.sel.loc, p_fecha: f.fecha, p_generar: true, p_cargos: ctx.vis.map((y) => y.id) }); aviso(`Mora cargada: ${Q(x.total)}`); await ctx.recargar();
      } });
  };

  // ---------------- Reportes ----------------
  const { barras, enP } = C.rep, od = (x) => x.estado === 'OPERADO', TRAMOS = [['Por vencer', 0], ['1 a 30 días', 30], ['31 a 60 días', 60], ['61 a 90 días', 90], ['Más de 90 días', 1e9]], tramo = (d) => TRAMOS.findIndex(([, t]) => num(d) <= t);
  const renta = (x) => (x.situacion === 'ALQUILADA' ? 'ALQUILADA' : x.situacion);
  C.reportes('prop-reportes', 'Reportes de propiedades', 'ti-report-analytics', [
    { n: 'Listado de propiedades', d: 'Propiedades con su propietario y datos registrales', gt: 'Estado', grupo: renta, filas: (D) => D.ps, cols: () => COLS_PROP().filter(([t]) => t !== 'Inquilino'), gf: (xs) => barras('Valor registral por estado (Q)', xs, renta, (x) => x.valor_registral) },
    { n: 'Ocupación', d: 'Alquiladas y libres con su renta', gt: 'Tipo', grupo: (x) => x.tipo, filas: (D) => D.ps.filter((x) => ['ALQUILADA', 'DISPONIBLE', 'RESERVADA', 'MANTENIMIENTO'].includes(x.situacion)), cols: () => [TX('Código', (x) => x.codigo), TX('Dirección', (x) => x.direccion), TX('Estado', (x) => x.situacion), TX('Inquilino', (x) => x.inquilino_nombre || ''), TX('Contrato', (x) => x.contrato_codigo || ''), TX('Hasta', (x) => dia(x.contrato_fin)), TX('Moneda', (x) => x.moneda || ''), M('Renta', (x) => x.renta || x.renta_sugerida)] },
    { n: 'Propiedades por asociado', d: 'Propiedades de cada asociado', gt: 'Asociado', grupo: (x) => x.asociado_nombre || x.propietario_nombre, filas: (D) => D.ps, cols: () => COLS_PROP().filter(([t]) => !['Propietario', 'Inquilino'].includes(t)) },
    { n: 'Contratos de arrendamiento', d: 'Contratos con su saldo', gt: 'Estado', grupo: (x) => x.situacion, filas: (D) => D.cs, cols: () => COLS_CONT().map((c) => c.slice(0, 3)) },
    { n: 'Contratos por vencer', d: 'Vigentes que terminan en 90 días o ya vencieron', filas: (D) => D.cs.filter((x) => vivo(x) && x.dias <= 90).sort((a, b) => a.dias - b.dias), cols: () => [TX('Contrato', (x) => x.codigo), TX('Inquilino', (x) => x.inquilino_nombre), TX('Teléfono', (x) => x.inquilino_telefono || ''), TX('Propiedad', (x) => x.propiedad_codigo), TX('Fin', (x) => dia(x.fecha_fin)), N('Días', (x) => x.dias), TX('Renta', (x) => mon(x)), M('Saldo Q', (x) => x.saldo)] },
    { n: 'Rentas facturadas', d: 'Documentos del período por tipo', per: 1, gt: 'Tipo', grupo: (x) => CARGOS[x.tipo], filas: (D, f) => D.gs.filter((x) => od(x) && enP(x, f)), cols: () => [...COLS_CARGO().filter(([t]) => !['Tipo', 'Estado', 'Valor Q', 'Pagado Q', 'Saldo Q'].includes(t)).map((c) => c.slice(0, 3)), M('Sin IVA Q', (x) => num(x.valor) - num(x.iva)), M('IVA Q', (x) => x.iva), M('Total Q', (x) => x.valor)], gf: (xs) => barras('Facturado por propiedad (Q)', xs, (x) => x.propiedad_codigo, (x) => x.valor) },
    { n: 'Cobros de rentas', d: 'Recibos del período', per: 1, filas: (D, f) => D.zs.filter((x) => od(x) && enP(x, f)), cols: () => COLS_COBRO().filter(([t]) => t !== 'Estado').map((c) => c.slice(0, 3)) },
    { n: 'Antigüedad de saldos', d: 'Lo que debe cada inquilino según su atraso', filas: (D) => { const m = new Map(); D.gs.filter((x) => od(x) && num(x.saldo)).forEach((g) => { const x = m.get(g.inquilino_id) || { id: g.inquilino_id, nombre: g.inquilino_nombre, tel: g.inquilino_telefono, t: [0, 0, 0, 0, 0] }; x.t[tramo(g.atraso)] += num(g.saldo); m.set(g.inquilino_id, x); }); return [...m.values()]; }, cols: () => [TX('Inquilino', (x) => x.nombre), TX('Teléfono', (x) => x.tel || ''), ...TRAMOS.map(([t], i) => M(t, (x) => x.t[i])), M('Total Q', (x) => suma(x.t, (y) => y))], gf: (xs) => barras('Saldo por inquilino (Q)', xs, (x) => x.nombre, (x) => suma(x.t, (y) => y)) },
    { n: 'Depósitos en garantía', d: 'Depósitos recibidos que aún se tienen', filas: (D) => D.cs.filter((x) => num(x.garantia)), cols: () => [TX('Contrato', (x) => x.codigo), TX('Inquilino', (x) => x.inquilino_nombre), TX('Propiedad', (x) => x.propiedad_codigo), TX('Estado', (x) => x.situacion), TX('Pactado', (x) => mon(x, 'deposito')), M('En garantía Q', (x) => x.garantia), M('Saldo por cobrar Q', (x) => x.saldo)] },
    { n: 'Rendimiento por propiedad', d: 'Facturado y cobrado sin depósitos, sobre el valor registral', per: 1, filas: (D, f) => { const m = new Map(); D.gs.filter((x) => od(x) && x.tipo !== 'DEPÓSITO' && enP(x, f)).forEach((g) => { const x = m.get(g.propiedad_id) || { ...D.P.get(g.propiedad_id), fac: 0, pag: 0 }; x.fac += num(g.valor) - num(g.iva); x.pag += num(g.pagado); x.sal = num(x.sal) + num(g.saldo); m.set(g.propiedad_id, x); }); return [...m.values()]; }, cols: () => [TX('Código', (x) => x.codigo), TX('Dirección', (x) => x.direccion), TX('Propietario', (x) => x.asociado_nombre || ''), M('Facturado sin IVA Q', (x) => x.fac), M('Cobrado Q', (x) => x.pag), M('Por cobrar Q', (x) => x.sal), M('Valor registral Q', (x) => x.valor_registral), ['Rendimiento', 'porcentaje', (x) => (num(x.valor_registral) ? x.fac / num(x.valor_registral) : 0)]], gf: (xs) => barras('Facturado sin IVA por propiedad (Q)', xs, (x) => x.codigo, (x) => x.fac) }
  ], async (ctx) => { const [ps, cs, gs, zs] = await Promise.all([leer(ctx, 'inm_propiedades_resumen', 'codigo'), leer(ctx, 'inm_contratos_resumen', 'codigo'), leer(ctx, 'inm_cargos_resumen', 'fecha'), leer(ctx, 'inm_cobros_resumen', 'fecha')]), k = (xs) => xs.map((x) => ({ ...x, nombre: x.inquilino_nombre || x.asociado_nombre || '', asociado: x.propiedad_codigo || x.direccion || '' })); return { B: { carteras: [], tipos: [] }, ps: k(ps), cs: k(cs), gs: k(gs), zs: k(zs), P: new Map(ps.map((p) => [p.id, p])) }; }, false);
})();
