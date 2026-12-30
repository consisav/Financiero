// Comercio exterior · Importaciones y Exportaciones (script 456): integración con inventarios, rentabilidad,
// costeo de exportaciones e integración contable. Usa las utilidades de comercio_exterior.js (window.COM_EXT).
//   Importaciones: la póliza liquidada entra a la bodega al costo liquidado (com_ingresar_inventario); su partida es
//     Inventario (costo) + IVA crédito  contra  proveedor del exterior (CIF) + DAI e IVA por pagar + acreedores (gastos).
//   Exportaciones: la mercadería sale de la bodega al costo (com_salida_exportacion); su partida es
//     Clientes del exterior contra ventas de exportación, costo de ventas contra inventario y los gastos de exportación.
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};
  const X = () => window.COM_EXT;
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const r4 = (n) => Math.round((Number(n) || 0) * 10000) / 10000;
  const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
  const sum = (a) => a.reduce((s, x) => s + (Number(x) || 0), 0);
  const q = (n) => `Q ${fmt.monto(n)}`;
  const pct = (n) => `${(num(n) * 100).toFixed(1)} %`;
  const col = (titulo, tipo, ancho) => ({ titulo, tipo, ancho });
  const kpi = (t, v, cls = '', title = '', det = null) => `<div class="ec-kpi ${cls}" ${title ? `title="${esc(title)}"${window.DETALLE.attr(det).replace(/ title="[^"]*"/, '')}` : window.DETALLE.attr(det)}><small>${t}</small><b>${v}</b></div>`;
  const dia = (d) => (d ? fmt.fechaDia(String(d).slice(0, 10)) : '—');
  const yo = () => String(window.FIN.perfil?.()?.usuario || window.FIN.perfil?.()?.nombre || '').toUpperCase() || null;
  const ico = (i) => `<i class="ti ${i}" aria-hidden="true"></i>`;
  const falta456 = (e) => /com_preparar_ingreso|com_salida_exportacion|com_revertir|com_generar_partida|com_exportacion_gastos|costo_unitario_q|costeada|inventario_en|flete_cargo/i.test(e?.message || '');
  const errTxt = (e) => (falta456(e) ? 'Falta ejecutar en Supabase el script 456 (integración de comercio exterior).' : window.UI.traducirError(e));
  async function porLotes(ids, hacer) { const out = []; for (let i = 0; i < ids.length; i += 200) out.push(...(await X().leerTodo(() => hacer(ids.slice(i, i + 200))))); return out; }
  // Tabla de detalle sencilla.
  const mini = (cab, filas, pie = '', clase = '') => `<div class="cxi-tabla ${clase}"><table><thead><tr>${cab.map((h) => `<th class="${h.n ? 'num' : ''}">${h.t}</th>`).join('')}</tr></thead><tbody>${filas.join('') || `<tr><td colspan="${cab.length}" class="tk-vacio">Sin información.</td></tr>`}</tbody>${pie ? `<tfoot>${pie}</tfoot>` : ''}</table></div>`;
  const td = (v, n = false, cls = '') => `<td class="${n ? 'num' : ''} ${cls}">${v}</td>`;

  // ---------- Detalle de los valores (detalle.js) ----------
  const dcol = (t, tipo) => window.DETALLE.col(t, tipo);
  // Líneas de pólizas: cantidad y costo, cada una a su póliza.
  const detLineas = (titulo, ls, ps, B) => (ls.length ? () => ({ titulo, columnas: [dcol('Póliza'), dcol('Producto'), dcol('Cantidad', 'numero'), dcol('Costo Q', 'monto')], total: [`Total (${ls.length})`, '', r2(sum(ls.map((l) => l.cantidad))), r2(sum(ls.map((l) => l.costo_total_q)))],
    filas: ls.map((l) => ({ valores: [String(ps.find((p) => p.id === l.poliza_id)?.numero ?? ''), nomProd(B, l.producto_id) || l.descripcion, num(l.cantidad), r2(l.costo_total_q)], det: X().detPoliza(l.poliza_id) })) }) : null);
  // Resultado de una exportación: de la venta a la utilidad, con la mercadería y los gastos que lo forman.
  const detResultado = (x, d, B) => () => { const r = resultado(x, d, B), doc = X().detExportacion(x.id);
    return { titulo: `Resultado de la exportación No. ${x.numero}`, sub: [fmt.fechaDia(x.fecha), x.cliente_nombre, x.pais_destino, x.estado].filter(Boolean).join(' · '), nota: r.estimado ? 'La mercadería sin costear se estima con el costo actual del producto.' : '',
      secciones: [{ titulo: 'De la venta a la utilidad', columnas: [dcol('Concepto'), dcol('Monto Q', 'monto')], filas: [['Valor exportado', r.venta], ['Costo de la mercadería', -r.costo], ['Gastos de exportación', -r.gastos], ['Flete y seguro a cargo', -r.flete]].filter((v, i) => !i || v[1]).map(([t, v]) => ({ valores: [t, r2(v)], det: doc })), total: ['Utilidad', r.util] },
        { titulo: 'Mercadería al costo', columnas: [dcol('Producto'), dcol('Cantidad', 'numero'), dcol('Costo Q', 'monto')], filas: r.ls.map((l) => ({ valores: [nomProd(B, l.producto_id) || l.descripcion, num(l.cantidad), r2(r.costoL(l))], det: doc })), total: ['Total', r2(sum(r.ls.map((l) => l.cantidad))), r.costo] },
        { titulo: 'Gastos', columnas: [dcol('Fecha'), dcol('Tipo'), dcol('Proveedor'), dcol('Documento'), dcol('Monto Q', 'monto')], filas: r.gs.map((g) => ({ valores: [fmt.fechaDia(g.fecha), g.tipo, g.proveedor || '', g.documento || '', r2(g.monto_q)] })), total: true }] }; };
  const detResultados = (titulo, xs, d, B) => (xs.length ? () => ({ titulo, columnas: [dcol('Exportación'), dcol('Fecha'), dcol('Cliente'), dcol('Destino'), dcol('Valor Q', 'monto'), dcol('Mercadería Q', 'monto'), dcol('Gastos y fletes Q', 'monto'), dcol('Costo total Q', 'monto'), dcol('Utilidad Q', 'monto')], total: true,
    filas: xs.map((x) => { const r = resultado(x, d, B); return { valores: [String(x.numero), fmt.fechaDia(x.fecha), x.cliente_nombre, x.pais_destino, r2(r.venta), r.costo, r2(r.gastos + r.flete), r2(r.costo + r.gastos + r.flete), r.util], det: detResultado(x, d, B) }; }) }) : null);

  // Cuentas de integración (Contabilidad › Cuentas de integración) con sus alternativas.
  const CLAVES = {
    INVENTARIO: ['INVENTARIO'], IVA_CREDITO: ['IVA_CREDITO'],
    PROV_EXTERIOR: ['COM_PROVEEDORES_EXTERIOR', 'CXP'], TRIBUTOS: ['COM_TRIBUTOS_ADUANA'], ACREEDORES: ['COM_ACREEDORES_COMEX', 'CXP'],
    CLIENTES: ['COM_CLIENTES_EXTERIOR', 'CXC'], VENTAS: ['COM_VENTAS_EXPORTACION'], COSTO: ['COM_COSTO_EXPORTACION'], GASTOS_EXP: ['COM_GASTOS_EXPORTACION']
  };
  async function contable(ctx) {
    let K = { cuenta: () => '' }, lista = [];
    try { K = await window.CONTA.cuentasClave(ctx); } catch (e) { /* sin cuentas de integración */ }
    try { lista = await window.CONTA.cuentasEmpresa(ctx); } catch (e) { lista = []; }
    const nombre = new Map(lista.map((c) => [c.codigo, c.nombre]));
    return { lista, nombre, cuenta: (k) => { for (const c of CLAVES[k]) { const v = K.cuenta(c); if (v) return v; } return ''; } };
  }
  async function partidasDe(ctx, origen) {
    const r = await ctx.sb.from('partidas_generadas').select('referencia_id, partida_id, anio, mes, partidas!inner(id, numero, anio, mes, estado)').eq('localidad_id', ctx.sel.loc).eq('origen', origen).eq('partidas.estado', 'VIGENTE');
    return new Map((r.data || []).map((g) => [g.referencia_id, g.partidas]));
  }

  // ---------- Pantalla de bandeja: lista a la izquierda y detalle del documento a la derecha ----------
  function bandeja(cont, op) {
    const ctx = montar(cont, { titulo: op.titulo, icono: op.icono, clase: 'bk-movimientos bm-solo cx-rep pr-rep cxi-rep', grupo: op.grupo });
    const st = { f: op.f0(), B: null, d: null, sel: null, ocupado: false };
    // Importaciones: también por proveedor de la póliza.
    st.pv = window.PROV.usar(ctx, cont, () => cargar(null), { si: () => !!op.prov });
    const lista = () => { const c = op.lista(ctx, st); return { ...c, parametros: [...(c.parametros || []), ...st.pv.par()] }; };
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(sel = st.sel) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', op.icono); return; }
      ctx.filtros(op.filtros(st.f, ctx), op.sinExp ? '' : X().botonesExp);
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><p class="cxi-cargando">${ico('ti-loader-2 du-gira')} Cargando…</p></div>`;
      try { st.B = await X().baseComercio(ctx); st.d = await op.leer(ctx, st); }
      catch (e) { ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><p class="vacio">${esc(/com_/.test(e?.message || '') && !falta456(e) ? 'Falta instalar el script 156 (Importaciones y exportaciones) en Supabase.' : errTxt(e))}</p></div>`; return; }
      const ids = op.ids(st);
      st.sel = ids.includes(sel) ? sel : ids[0] ?? null;
      pintar();
    }
    function pintar() {
      const c = lista(), det = st.sel != null ? op.detalle(ctx, st) : `<p class="ck-elige">${ico(op.icono)} ${op.vacio || 'Sin documentos con esos filtros.'}</p>`;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico cxi ${op.clase || ''}"><div class="ec-kpis cxi-kpis">${op.kpis(ctx, st)}</div>
        ${op.guia ? `<p class="pr-guia cxi-guia">${ico('ti-info-circle')} ${op.guia}</p>` : ''}
        <div class="cxi-g ${op.soloLista ? 'cxi-uno' : ''}"><div class="cxi-lista">${X().tabla(c, op.graficas ? st.f.graficas : false)}</div>${op.soloLista ? '' : `<div class="cxi-det">${det}</div>`}</div></div>`;
      if (st.sel != null) cont.querySelector(`tr[data-d="${st.sel}"]`)?.classList.add('cxi-sel');
    }
    cont.addEventListener('change', (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(null);
      if (e.target.closest('.bk-filtros')) { const n = e.target.name; if (!(n in st.f)) return; st.f[n] = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'number' ? Number(e.target.value) || st.f[n] : e.target.value || st.f[n]; return op.recargarCon?.includes(n) === false ? pintar() : cargar(); }
      op.cambio?.(e, ctx, st, pintar);
    });
    cont.addEventListener('submit', async (e) => { if (!op.enviar) return; e.preventDefault(); await op.enviar(e, ctx, st, cargar, pintar); });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return X().exportar(lista(), ex.dataset.exp, op.graficas ? st.f.graficas : false);
      const b = e.target.closest('[data-acc]');
      if (b) { if (st.ocupado) return; st.ocupado = true; b.disabled = true; try { await op.accion(b.dataset.acc, b, ctx, st, cargar, pintar); } catch (err) { window.FIN.aviso(errTxt(err)); } finally { st.ocupado = false; if (b.isConnected) b.disabled = false; } return; }
      const tr = e.target.closest('tr[data-d]'); if (tr && !op.soloLista) { st.sel = Number(tr.dataset.d); pintar(); }
    });
    iniciar();
  }
  const anioF = (f) => `<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}" min="2000" max="2999"></label>`;
  const verF = (f, ops) => `<label class="campo"><span>Mostrar</span><select name="ver">${ops.map((o) => `<option ${f.ver === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>`;
  const periodoF = (f) => `<label class="campo"><span>Desde</span><input type="date" name="desde" value="${f.desde}"></label><label class="campo"><span>Hasta</span><input type="date" name="hasta" value="${f.hasta}"></label>`;
  const graficasF = (f) => `<label class="pc-check"><input type="checkbox" name="graficas" ${f.graficas ? 'checked' : ''}> Gráficas</label>`;
  const params = (ctx, extra) => [`Empresa: ${X().empresaDe(ctx)}`, ...extra];
  const nomProd = (B, id) => { const p = B.productos.find((x) => x.id === id); return p ? X().etqProd(p) : ''; };
  const datalistProd = (B, id) => `<datalist id="${id}">${B.productos.map((p) => `<option value="${esc(X().etqProd(p))}"></option>`).join('')}</datalist>`;
  const prodDe = (B, t) => B.productos.find((p) => X().etqProd(p) === String(t || '').trim() || p.codigo_producto === String(t || '').trim());

  // Partida: tabla editable de cuentas, fecha y descripción; generar o anular.
  function vistaPartida(ctx, C, lineas, gen, def) {
    const d = r2(sum(lineas.map((l) => l.debe))), h = r2(sum(lineas.map((l) => l.haber)));
    const ok = Math.abs(d - h) < 0.005, faltan = lineas.filter((l) => !l.cuenta);
    if (gen) {
      return `<div class="cxi-part cxi-hecha"><b${window.DETALLE.attr(window.DETALLE.doc.partida(gen.id))}>${ico('ti-circle-check')} Partida No. ${gen.numero ?? gen.id} · ${String(gen.mes).padStart(2, '0')}/${gen.anio}</b><span>Generada y aprobada en contabilidad.</span>
        ${ctx.admin ? `<button type="button" class="boton secundario-sm rp-peligro" data-acc="anular-partida" data-id="${gen.id}">${ico('ti-ban')} Anular partida</button>` : ''}</div>
        ${mini([{ t: 'Cuenta' }, { t: 'Concepto' }, { t: 'Debe', n: 1 }, { t: 'Haber', n: 1 }], lineas.map((l) => `<tr><td>${esc(l.cuenta)} <small>${esc(C.nombre.get(l.cuenta) || '')}</small></td><td>${esc(l.concepto)}</td>${td(l.debe ? fmt.monto(l.debe) : '', 1)}${td(l.haber ? fmt.monto(l.haber) : '', 1)}</tr>`), `<tr><td colspan="2">Totales</td>${td(fmt.monto(d), 1)}${td(fmt.monto(h), 1)}</tr>`)}
        <p class="cxi-nota">La partida muestra las cuentas con que se propone hoy; la registrada está en Contabilidad › Partidas.</p>`;
    }
    return `<form class="cxi-partida" novalidate><div class="cxi-part-cab"><label class="campo"><span>Fecha de la partida</span><input type="date" name="fecha" value="${def.fecha}"></label><label class="campo cxi-ancho"><span>Descripción</span><input name="descripcion" value="${esc(def.descripcion)}"></label></div>
      ${mini([{ t: 'Cuenta contable' }, { t: 'Concepto' }, { t: 'Debe', n: 1 }, { t: 'Haber', n: 1 }], lineas.map((l, i) => `<tr><td><input class="cxi-cta ${l.cuenta ? '' : 'cxi-falta'}" name="cta${i}" list="cxi-cuentas" value="${esc(l.cuenta)}" placeholder="${esc(l.falta)}" title="${esc(l.falta)}" ${ctx.admin ? '' : 'disabled'}><small class="cxi-cn">${esc(C.nombre.get(l.cuenta) || l.falta)}</small></td><td>${esc(l.concepto)}</td>${td(l.debe ? fmt.monto(l.debe) : '', 1)}${td(l.haber ? fmt.monto(l.haber) : '', 1)}</tr>`),
        `<tr><td colspan="2">Totales ${ok ? '' : '<span class="pc-rojo">· no cuadra</span>'}</td>${td(fmt.monto(d), 1)}${td(fmt.monto(h), 1)}</tr>`)}
      <datalist id="cxi-cuentas">${C.lista.filter((c) => !c.integra).map((c) => `<option value="${esc(c.codigo)}">${esc(c.nombre)}</option>`).join('')}</datalist>
      ${faltan.length ? `<p class="pr-guia pc-rojo">${ico('ti-alert-triangle')} Falta la cuenta de: ${esc([...new Set(faltan.map((l) => l.falta))].join(', '))}. Escríbela aquí o configúrala en Contabilidad › Cuentas de integración.</p>` : ''}
      <p class="modal-error tk-error" role="alert"></p>${ctx.admin ? `<div class="cxi-acc"><button type="submit" class="boton primario-sm">${ico('ti-file-plus')} Generar partida</button></div>` : ''}</form>`;
  }
  async function generar(e, ctx, origen, ref, lineas) {
    const el = e.target.elements, err = e.target.querySelector('.modal-error');
    const ls = lineas.map((l, i) => ({ cuenta: (el[`cta${i}`]?.value || '').trim(), concepto: l.concepto, debe: r2(l.debe), haber: r2(l.haber) })).filter((l) => l.debe > 0 || l.haber > 0);
    if (ls.some((l) => !l.cuenta)) { err.textContent = 'Escribe la cuenta contable de cada línea.'; return false; }
    if (Math.abs(sum(ls.map((l) => l.debe)) - sum(ls.map((l) => l.haber))) >= 0.005) { err.textContent = 'La partida no cuadra.'; return false; }
    if (!el.fecha.value) { err.textContent = 'Indica la fecha.'; return false; }
    const { data, error } = await ctx.sb.rpc('com_generar_partida', { p_origen: origen, p_ref: ref, p_fecha: el.fecha.value, p_descripcion: el.descripcion.value.trim() || origen, p_lineas: ls });
    if (error) { err.textContent = errTxt(error); return false; }
    window.FIN.aviso(`Partida No. ${data?.numero ?? ''} generada`); return true;
  }
  async function anularPartida(ctx, id) {
    const motivo = prompt('Motivo de la anulación de la partida:', ''); if (motivo == null) return false;
    if (!motivo.trim()) { window.FIN.aviso('Escribe el motivo'); return false; }
    const { error } = await ctx.sb.rpc('cambiar_estado_partida', { p_id: id, p_accion: 'ANULAR', p_motivo: motivo.trim() });
    if (error) throw error; window.FIN.aviso('Partida anulada'); return true;
  }

  // ===================== IMPORTACIONES · Integración con inventarios =====================
  window.PANTALLAS['com-imp-inventario'] = (cont) => bandeja(cont, {
    prov: true, titulo: 'Integración con inventarios · Importaciones', icono: 'ti-building-warehouse', grupo: 'Import. y export. · Procesos · Importaciones', clase: 'cxi-imp',
    f0: () => ({ anio: new Date().getFullYear(), ver: 'POR INGRESAR' }),
    filtros: (f) => anioF(f) + verF(f, ['POR INGRESAR', 'INGRESADAS', 'TODAS']),
    guia: 'Las pólizas liquidadas entran a la bodega al costo unitario liquidado (CIF + DAI + gastos). Solo entran las líneas con producto: vincula las que falten.',
    async leer(ctx, st) {
      const { sb } = ctx, f = st.f;
      const ps = (await st.pv.q(sb.from('com_polizas').select('*')).eq('localidad_id', ctx.sel.loc).in('estado', ['LIQUIDADA', 'INGRESADA']).gte('fecha', `${f.anio}-01-01`).lte('fecha', `${f.anio}-12-31`).order('numero', { ascending: false })).data || [];
      const ids = ps.map((p) => p.id);
      const ls = ids.length ? await porLotes(ids, (x) => sb.from('com_poliza_lineas').select('*').in('poliza_id', x).order('linea')) : [];
      const ing = ls.filter((l) => ps.find((p) => p.id === l.poliza_id)?.estado === 'INGRESADA').map((l) => l.id);
      const mv = ing.length ? await porLotes(ing, (x) => sb.from('inventario_movimientos').select('id, importacion_linea_id, fecha, bodega_id, cantidad, costo_unitario').in('importacion_linea_id', x)) : [];
      const du = ids.length ? ((await sb.from('com_ducas').select('poliza_id, etapa').in('poliza_id', ids)).data || []) : [];
      return { ps, ls, mv, du };
    },
    ids: (st) => st.d.ps.filter((p) => st.f.ver === 'TODAS' || (st.f.ver === 'INGRESADAS' ? p.estado === 'INGRESADA' : p.estado === 'LIQUIDADA')).map((p) => p.id),
    kpis(ctx, st) {
      const { ps, ls } = st.d, por = ps.filter((p) => p.estado === 'LIQUIDADA'), ing = ps.filter((p) => p.estado === 'INGRESADA');
      const lsSin = ls.filter((l) => !l.producto_id && por.some((p) => p.id === l.poliza_id)), sinProd = lsSin.length, lsIng = ls.filter((l) => ing.some((p) => p.id === l.poliza_id) && l.producto_id);
      return kpi('Por ingresar', `${por.length} · ${q(sum(por.map((p) => p.costo_total_q)))}`, '', '', X().detPolizas('Por ingresar', por)) + kpi('Ingresadas en el año', `${ing.length} · ${q(sum(ing.map((p) => p.costo_total_q)))}`, 'ec-fin', '', X().detPolizas('Ingresadas en el año', ing))
        + kpi('Líneas sin producto', sinProd, sinProd ? 'cxi-alerta' : '', '', detLineas('Líneas sin producto', lsSin, ps, st.B)) + kpi('Unidades ingresadas', fmt.monto(sum(lsIng.map((l) => l.cantidad))).replace('.00', ''), '', '', detLineas('Unidades ingresadas', lsIng, ps, st.B));
    },
    lista(ctx, st) {
      const { ps, ls } = st.d, B = st.B, ids = this.ids(st);
      const filas = ps.filter((p) => ids.includes(p.id)).map((p) => { const xs = ls.filter((l) => l.poliza_id === p.id); return { valores: [p.numero, p.duca || '', p.proveedor_nombre, B.bodegas.find((b) => b.id === p.bodega_id)?.nombre || '—', `${xs.filter((l) => l.producto_id).length} / ${xs.length}`, r2(p.costo_total_q), p.estado], attr: `data-d="${p.id}"` }; });
      return { titulo: 'Integración de importaciones con inventarios', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Ingreso a bodega', archivo: `importaciones_inventario_${st.f.anio}`, parametros: params(ctx, [`Año ${st.f.anio}`, `Mostrar: ${st.f.ver.toLowerCase()}`]),
        columnas: [col('Póliza', 'entero', 7), col('DUCA', 'texto', 22), col('Proveedor', 'texto', 28), col('Bodega', 'texto', 16), col('Con producto', 'texto', 11), col('Costo Q', 'monto', 14), col('Estado', 'texto', 11)], filas };
    },
    detalle(ctx, st) {
      const p = st.d.ps.find((x) => x.id === st.sel), B = st.B, xs = st.d.ls.filter((l) => l.poliza_id === p.id), ed = ctx.admin && p.estado === 'LIQUIDADA';
      const du = st.d.du.find((x) => x.poliza_id === p.id), sinLev = du && !['LEVANTE', 'RETIRADA'].includes(du.etapa);
      const mov = (l) => st.d.mv.find((m) => m.importacion_linea_id === l.id);
      // Producto de cada línea: el ya vinculado o, si no tiene, el que se asocia automáticamente por la descripción de la DUCA.
      const auto = (l) => (ed && !l.producto_id ? X().productoAutoDe?.(l.descripcion, B.productos) || null : null);
      const vis = xs.map((l) => ({ l, au: auto(l) }));
      const nAuto = vis.filter((v) => v.au).length, sinProd = vis.filter((v) => !v.l.producto_id && !v.au).length;
      const cab =`<section class="pr-cab"><div class="pr-id"><small>Póliza de importación</small><b>No. ${p.numero}</b>${X().marca(p.estado)}</div><div class="pr-datos"><span><small>DUCA</small>${esc(p.duca || '—')}</span><span><small>Proveedor</small>${esc(p.proveedor_nombre)}</span><span><small>Liquidada</small>${dia(p.liquidada_en)}</span>${p.estado === 'INGRESADA' ? `<span><small>Ingresada</small>${dia(p.ingresada_en)} · ${esc(p.ingresada_por || '')}</span>` : ''}${du ? `<span><small>Etapa DUCA</small>${esc(window.COM_DUCA?.nombreEtapa?.(du.etapa) || du.etapa)}</span>` : ''}</div></section>`;
      const icono = (l, au) => (au ? '<i class="ti ti-wand cin-auto" title="Asociado automáticamente por la descripción de la DUCA: confirma que corresponde" aria-label="automático"></i>'
        : l.producto_id ? '<i class="ti ti-link" title="Vinculado en la póliza" aria-label="vinculado"></i>' : '<i class="ti ti-alert-circle cin-no" title="Sin producto: no entrará al inventario" aria-label="sin producto"></i>');
      // Un renglón por línea: descripción de la DUCA y, a su lado, el producto del inventario con que entra (todo a la vista).
      const filas = vis.map(({ l, au }) => { const pr = au || B.productos.find((x) => x.id === l.producto_id);
        return `<tr data-cxl="${l.id}"><td class="cxi-n">${l.linea}</td><td class="cxi-duca" title="Descripción en la DUCA: ${esc(l.descripcion)}">${esc(l.descripcion)}</td><td class="cin-pi cxi-pp">${ed ? `<span class="cin-ic">${icono(l, au)}</span><input class="cxi-prod ${pr ? '' : 'cxi-falta'} ${au ? 'cin-sug' : ''}" data-linea="${l.id}" list="cxi-prods" value="${esc(pr ? X().etqProd(pr) : '')}" title="${esc(pr ? X().etqProd(pr) : '')}" placeholder="Vincular producto del inventario…" aria-label="Producto del inventario de la línea ${l.linea}">` : `<span class="cxi-pv" title="${esc(nomProd(B, l.producto_id))}">${esc(nomProd(B, l.producto_id) || '— sin producto (no entra) —')}</span>`}<small class="cxi-cn cxi-dsub">${esc(l.descripcion)}</small></td>
          ${ed ? `<td class="cxi-ok"><label title="Confirma que el producto del inventario corresponde a esta línea de la DUCA"><input type="checkbox" class="cxi-conf" ${l.producto_id ? 'checked' : ''} ${pr ? '' : 'disabled'} aria-label="Confirmar el producto de la línea ${l.linea}"></label></td>` : ''}${td(fmt.monto(l.cantidad).replace('.00', ''), 1)}${td(fmt.monto(l.costo_unitario_q), 1)}${td(fmt.monto(l.costo_total_q), 1, 'fuerte')}${p.estado === 'INGRESADA' ? td(mov(l) ? `${ico('ti-check')} ${dia(mov(l).fecha)}` : '—', 0, mov(l) ? 'du-ok' : '') : ''}</tr>`; });
      const tabla = mini([{ t: '#' }, { t: 'Descripción en la DUCA' }, { t: 'Producto del inventario' }, ...(ed ? [{ t: '<label class="cxi-ok-t" title="Confirmar todos los productos asociados"><input type="checkbox" class="cxi-conf-todos" aria-label="Confirmar todos"> Corresponde</label>' }] : []), { t: 'Cant.', n: 1 }, { t: 'Costo unit. Q', n: 1 }, { t: 'Costo Q', n: 1 }, ...(p.estado === 'INGRESADA' ? [{ t: 'Kardex' }] : [])], filas, `<tr><td colspan="${ed ? 5 : 4}">Total · ${xs.length} línea(s) · ${fmt.monto(sum(xs.map((l) => l.cantidad))).replace('.00', '')} unidad(es)</td><td class="cxi-fh"></td>${td(fmt.monto(sum(xs.map((l) => l.costo_total_q))), 1)}${p.estado === 'INGRESADA' ? '<td></td>' : ''}</tr>`, `cxi-lin ${ed ? 'cxi-vinc' : ''}`);
      if (!ed) return `${cab}${tabla}`;
      const etapa = du ? esc(window.COM_DUCA?.nombreEtapa?.(du.etapa) || du.etapa) : '';
      const chips = [nAuto ? `<span class="cxi-chip ac" title="Asociados automáticamente por la descripción de la DUCA: revisa cada uno y marca «Corresponde» antes de guardar">${ico('ti-wand')} ${nAuto} asociado(s) automáticamente · confírmalos</span>` : '',
        sinProd ? `<span class="cxi-chip ro" title="Las líneas sin producto no entran al inventario">${ico('ti-alert-circle')} ${sinProd} sin producto</span>` : '',
        sinLev ? `<span class="cxi-chip am" title="La DUCA está en «${etapa}»: todavía no tiene levante de la aduana">${ico('ti-alert-triangle')} DUCA sin levante · ${etapa}</span>` : ''].join('');
      return `${cab}<form class="cxi-ingreso" novalidate><div class="cxi-barra"><label class="campo cxi-bod"><span>Bodega de ingreso</span><select name="bodega"><option value="">— Elige la bodega —</option>${B.bodegas.map((b) => `<option value="${b.id}" ${p.bodega_id === b.id ? 'selected' : ''}>${esc(b.nombre)}</option>`).join('')}</select></label>
        <div class="cxi-chips">${chips}</div>
        <span class="cxi-acc"><button type="button" class="boton secundario-sm" data-acc="preparar">${ico('ti-device-floppy')} Guardar</button><button type="button" class="boton primario-sm" data-acc="ingresar">${ico('ti-building-warehouse')} Ingresar a bodega</button></span></div>
        ${tabla}${datalistProd(B, 'cxi-prods')}</form>`;
    },
    async accion(a, b, ctx, st, cargar) {
      const p = st.d.ps.find((x) => x.id === st.sel); if (!p) return;
      const fm = b.closest('.cxi-det')?.querySelector('.cxi-ingreso'); if (!fm) return;
      const bod = Number(fm.elements.bodega.value) || null;
      const vinc = [...fm.querySelectorAll('.cxi-prod')].map((i) => { const l = st.d.ls.find((x) => x.id === Number(i.dataset.linea)), pr = prodDe(st.B, i.value); return { linea_id: l.id, producto_id: pr?.id || null, antes: l.producto_id, texto: i.value.trim() }; });
      const malo = vinc.find((v) => v.texto && !v.producto_id); if (malo) return window.FIN.aviso(`No se encontró el producto «${malo.texto}»`);
      // Antes de guardar, cada producto vinculado debe estar confirmado («Corresponde») contra su línea de la DUCA.
      const sinConf = [...fm.querySelectorAll('tr[data-cxl]')].filter((tr) => { const v = vinc.find((x) => x.linea_id === Number(tr.dataset.cxl)); return v?.producto_id && !tr.querySelector('.cxi-conf')?.checked; })
        .map((tr) => st.d.ls.find((x) => x.id === Number(tr.dataset.cxl))?.linea);
      if (sinConf.length) { fm.querySelectorAll('tr[data-cxl]').forEach((tr) => tr.classList.toggle('cxi-pend', sinConf.includes(st.d.ls.find((x) => x.id === Number(tr.dataset.cxl))?.linea))); return window.FIN.aviso(`Confirma que el producto corresponde en la(s) línea(s) ${sinConf.join(', ')} (casilla «Corresponde»)`); }
      const cambios = vinc.filter((v) => v.producto_id !== v.antes);
      const conProd = vinc.filter((v) => v.producto_id).length;
      if (a === 'ingresar') { if (!bod) return window.FIN.aviso('Elige la bodega de ingreso'); if (!conProd) return window.FIN.aviso('Vincula al menos un producto'); }
      if (a === 'preparar' && cambios.length && !confirm(`¿Guardar ${cambios.length} vínculo(s) de producto de la póliza ${p.numero}?\n\n${cambios.map((v) => `Línea ${st.d.ls.find((x) => x.id === v.linea_id)?.linea}: ${v.producto_id ? nomProd(st.B, v.producto_id) : '— sin producto —'}`).join('\n')}`)) return;
      if (bod !== p.bodega_id || cambios.length) { const { error } = await ctx.sb.rpc('com_preparar_ingreso', { p_id: p.id, p_bodega: bod, p_vinculos: cambios.map(({ linea_id, producto_id }) => ({ linea_id, producto_id })) }); if (error) throw error; }
      if (a === 'preparar') { window.FIN.aviso('Póliza preparada para el ingreso'); return cargar(); }
      // Ingresar: abre la póliza en Registros › Pólizas de importación con el ingreso a bodega (confirmaciones, foto,
      // etiquetas de código de barras y precios de venta por tipo de precio).
      try { sessionStorage.setItem('com-ingreso-poliza', String(p.id)); } catch (_) { /* sin sessionStorage */ }
      location.hash = `#/${location.hash.split('/')[1] || 'comercio'}/com-polizas`;
    },
    cambio(e) {
      const t = e.target, fm = t.closest('.cxi-ingreso'); if (!fm) return;
      if (t.matches('.cxi-conf-todos')) { fm.querySelectorAll('.cxi-conf:not(:disabled)').forEach((c) => { c.checked = t.checked; c.closest('tr')?.classList.remove('cxi-pend'); }); return; }
      if (t.matches('.cxi-conf')) { t.closest('tr')?.classList.remove('cxi-pend'); return; }
      if (t.matches('.cxi-prod')) { // al cambiar el producto hay que volver a confirmarlo
        const tr = t.closest('tr'), c = tr?.querySelector('.cxi-conf'), ic = tr?.querySelector('.cin-ic'), v = t.value.trim();
        t.classList.toggle('cxi-falta', !v); t.classList.remove('cin-sug'); t.title = v;
        if (c) { c.checked = false; c.disabled = !v; }
        if (ic) ic.innerHTML = v ? '<i class="ti ti-pencil" title="Cambiado: confirma que corresponde" aria-label="cambiado"></i>' : '<i class="ti ti-alert-circle cin-no" title="Sin producto: no entrará al inventario" aria-label="sin producto"></i>';
      }
    }
  });

  // ===================== IMPORTACIONES · Rentabilidad =====================
  async function ventasDe(ctx, f, prods) {
    if (!prods.length) return [];
    return porLotes(prods, (x) => ctx.sb.from('factura_venta_lineas').select('producto_id, cantidad, total, facturas_venta!inner(localidad_id, estado, fecha_emision, exento_iva)')
      .in('producto_id', x).eq('facturas_venta.localidad_id', ctx.sel.loc).neq('facturas_venta.estado', 'ANULADA')
      .gte('facturas_venta.fecha_emision', `${f.desde}T00:00:00-06:00`).lte('facturas_venta.fecha_emision', `${f.hasta}T23:59:59.999-06:00`));
  }
  const neto = (v) => (v.facturas_venta?.exento_iva ? num(v.total) : num(v.total) / 1.12);
  // Un producto importado: las pólizas que forman su costo promedio y las facturas del período. Lista: los productos.
  const detProdImp = (ctx, f, x) => async () => {
    const vs = await X().leerTodo(() => ctx.sb.from('factura_venta_lineas').select('id, cantidad, total, facturas_venta!inner(id, numero, serie, numero_dte, nombre, localidad_id, estado, fecha_emision, exento_iva)').eq('producto_id', x.id).eq('facturas_venta.localidad_id', ctx.sel.loc).neq('facturas_venta.estado', 'ANULADA')
      .gte('facturas_venta.fecha_emision', `${f.desde}T00:00:00-06:00`).lte('facturas_venta.fecha_emision', `${f.hasta}T23:59:59.999-06:00`).order('id'));
    const ls = await X().leerTodo(() => ctx.sb.from('com_poliza_lineas').select('id, poliza_id, cantidad, costo_total_q, com_polizas!inner(numero, fecha, proveedor_nombre, estado, localidad_id)').eq('producto_id', x.id).eq('com_polizas.localidad_id', ctx.sel.loc).eq('com_polizas.estado', 'INGRESADA').order('id'));
    return { titulo: x.nombre, sub: `Costo unitario promedio ${q(x.cu)}`, nota: 'El costo de lo vendido es la cantidad de cada factura por el costo unitario promedio de las pólizas ingresadas.', secciones: [
      { titulo: 'Ventas del período', columnas: [dcol('Factura'), dcol('Fecha'), dcol('Cliente'), dcol('Cantidad', 'numero'), dcol('Venta neta Q', 'monto'), dcol('Costo Q', 'monto'), dcol('Utilidad Q', 'monto')], total: [`Total (${vs.length})`, '', '', r2(x.cantV), r2(x.neto), r2(x.cv), r2(x.ut)],
        filas: vs.map((v) => { const F = v.facturas_venta, c = num(v.cantidad) * x.cu; return { valores: [[F.serie, F.numero_dte || F.numero].filter(Boolean).join(' '), fmt.fechaDia(F.fecha_emision), F.nombre || '', num(v.cantidad), r2(neto(v)), r2(c), r2(neto(v) - c)], det: window.DETALLE.doc.venta(F.id) }; }) },
      { titulo: 'Pólizas ingresadas', columnas: [dcol('Póliza'), dcol('Fecha'), dcol('Proveedor'), dcol('Cantidad', 'numero'), dcol('Costo Q', 'monto')], total: [`Total (${ls.length})`, '', '', r2(sum(ls.map((l) => l.cantidad))), r2(sum(ls.map((l) => l.costo_total_q)))],
        filas: ls.map((l) => ({ valores: [String(l.com_polizas.numero), fmt.fechaDia(l.com_polizas.fecha), l.com_polizas.proveedor_nombre || '', num(l.cantidad), r2(l.costo_total_q)], det: X().detPoliza(l.poliza_id) })) }] };
  };
  const detProdsImp = (ctx, f, titulo, F) => { const n = sum(F.map((x) => x.neto)), c = sum(F.map((x) => x.cv));
    return F.length ? () => ({ titulo, sub: `Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`, columnas: [dcol('Producto'), dcol('Importado', 'numero'), dcol('Vendido', 'numero'), dcol('Ventas netas Q', 'monto'), dcol('Costo vendido Q', 'monto'), dcol('Utilidad Q', 'monto')], total: [`Total (${F.length})`, r2(sum(F.map((x) => x.cantImp))), r2(sum(F.map((x) => x.cantV))), r2(n), r2(c), r2(n - c)],
      filas: F.map((x) => ({ valores: [x.nombre, r2(x.cantImp), r2(x.cantV), r2(x.neto), r2(x.cv), r2(x.ut)], det: detProdImp(ctx, f, x) })) }) : null; };
  window.PANTALLAS['com-imp-rentabilidad'] = (cont) => bandeja(cont, {
    prov: true, titulo: 'Rentabilidad de importaciones', icono: 'ti-chart-arrows-vertical', grupo: 'Import. y export. · Procesos · Importaciones', soloLista: true, graficas: true,
    f0: () => ({ desde: `${new Date().getFullYear()}-01-01`, hasta: fmt.hoy(), graficas: true }),
    filtros: (f) => periodoF(f) + graficasF(f),
    guia: 'Ventas netas (sin IVA) del período de cada producto importado contra su costo de importación promedio (pólizas ingresadas a bodega). Margen = utilidad ÷ ventas netas.',
    async leer(ctx, st) {
      const ls = await X().leerTodo(() => st.pv.q(ctx.sb.from('com_poliza_lineas').select('producto_id, cantidad, costo_total_q, com_polizas!inner(numero, fecha, estado, localidad_id)'), 'com_polizas.proveedor_id').eq('com_polizas.localidad_id', ctx.sel.loc).eq('com_polizas.estado', 'INGRESADA').not('producto_id', 'is', null));
      const imp = new Map();
      ls.forEach((l) => { const a = imp.get(l.producto_id) || { cant: 0, costo: 0, ult: null }; a.cant += num(l.cantidad); a.costo += num(l.costo_total_q); const p = l.com_polizas; if (!a.ult || p.fecha > a.ult.fecha) a.ult = p; imp.set(l.producto_id, a); });
      const vs = await ventasDe(ctx, st.f, [...imp.keys()]);
      const ven = new Map(); vs.forEach((v) => { const a = ven.get(v.producto_id) || { cant: 0, neto: 0 }; a.cant += num(v.cantidad); a.neto += neto(v); ven.set(v.producto_id, a); });
      const filas = [...imp.entries()].map(([id, a]) => { const cu = a.cant ? a.costo / a.cant : 0, v = ven.get(id) || { cant: 0, neto: 0 }, cv = v.cant * cu, ut = v.neto - cv;
        return { id, nombre: nomProd(st.B, id) || `Producto ${id}`, cantImp: a.cant, cu, ult: a.ult, cantV: v.cant, neto: v.neto, cv, ut, margen: v.neto ? ut / v.neto : 0, precio: v.cant ? v.neto / v.cant : 0, recargo: cu && v.cant ? (v.neto / v.cant - cu) / cu : 0 }; })
        .sort((a, b) => b.ut - a.ut);
      return { filas };
    },
    ids: () => [],
    kpis(ctx, st) {
      const F = st.d.filas, n = sum(F.map((x) => x.neto)), c = sum(F.map((x) => x.cv)), u = n - c;
      const dP = (t, xs = F) => detProdsImp(ctx, st.f, t, xs);
      return kpi('Productos importados', F.length, '', '', dP('Productos importados')) + kpi('Ventas netas Q', fmt.monto(n), '', '', dP('Ventas netas')) + kpi('Costo de lo vendido Q', fmt.monto(c), '', '', dP('Costo de lo vendido')) + kpi('Utilidad bruta Q', fmt.monto(u), 'ec-fin', '', dP('Utilidad bruta')) + kpi('Margen', n ? pct(u / n) : '—')
        + kpi('Con pérdida', F.filter((x) => x.ut < 0).length, F.some((x) => x.ut < 0) ? 'cxi-alerta' : '', '', dP('Con pérdida', F.filter((x) => x.ut < 0))) + kpi('Sin ventas', F.filter((x) => !x.cantV).length, '', '', dP('Sin ventas', F.filter((x) => !x.cantV)));
    },
    lista(ctx, st) {
      const F = st.d.filas, n = sum(F.map((x) => x.neto)), c = sum(F.map((x) => x.cv));
      const top = F.filter((x) => x.neto).slice(0, 10);
      return { titulo: 'Rentabilidad de productos importados', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Rentabilidad', archivo: `rentabilidad_importaciones_${st.f.desde}_${st.f.hasta}`, parametros: params(ctx, [`Ventas del ${fmt.fechaDia(st.f.desde)} al ${fmt.fechaDia(st.f.hasta)}`, 'Costo: promedio de las pólizas ingresadas']),
        columnas: [col('Producto', 'texto', 34), col('Última póliza', 'texto', 12), col('Importado', 'numero', 10), col('Costo unit. Q', 'monto', 12), col('Vendido', 'numero', 10), col('Precio prom. Q', 'monto', 12), col('Ventas netas Q', 'monto', 14), col('Costo vendido Q', 'monto', 14), col('Utilidad Q', 'monto', 14), col('Margen', 'porcentaje', 9), col('Recargo s/costo', 'porcentaje', 10)],
        filas: [...F.map((x) => ({ valores: [x.nombre, x.ult ? `${x.ult.numero} · ${fmt.fechaDia(x.ult.fecha)}` : '', r2(x.cantImp), r4(x.cu), r2(x.cantV), r2(x.precio), r2(x.neto), r2(x.cv), r2(x.ut), x.margen, x.recargo], attr: x.ut < 0 ? 'data-neg' : '', det: detProdImp(ctx, st.f, x) })),
          { valores: ['Total', '', r2(sum(F.map((x) => x.cantImp))), '', r2(sum(F.map((x) => x.cantV))), '', r2(n), r2(c), r2(n - c), n ? (n - c) / n : 0, ''], tipo: 'total', det: detProdsImp(ctx, st.f, 'Rentabilidad de productos importados', F) }],
        graficas: top.length ? [window.GRAFICAS.barras('Utilidad bruta por producto importado (Q, 10 mayores)', top.map((x) => ({ etiqueta: x.nombre.split(' — ')[0].slice(0, 34), valor: x.ut, texto: q(x.ut) })))] : [] };
    }
  });

  // ===================== IMPORTACIONES · Integración contable =====================
  // Partida de la póliza separada por elementos: FOB, flete, seguro, DAI y cada factura de gastos locales al inventario (al costo),
  // el IVA de la DUCA y el de los gastos como crédito fiscal, y cada obligación con su acreedor.
  function asientoImportacion(p, gastos, C, lineas = []) {
    const L = (k, falta, concepto, debe, haber) => ({ cuenta: C.cuenta(k), falta, concepto, debe: r2(debe), haber: r2(haber) });
    const cif = r2(p.cif_q), dai = r2(p.dai_q), iva = r2(p.iva_q), n = p.numero;
    const de = (k) => r2(sum(lineas.map((l) => l[k]))) || r2(p[k]);
    const fob = de('fob_q'), flete = de('flete_q'), seguro = r2(cif - fob - flete);
    const partido = fob > 0 && flete >= 0 && seguro >= 0 && Math.abs(r2(fob + flete + seguro) - cif) < 0.005;
    const gs = gastos.filter((g) => g.al_costo && r2(g.monto_q));
    const doc = (g) => (g.autorizacion ? [g.serie, g.numero_factura].filter(Boolean).join('-') : g.documento) || '';
    const quien = (g) => String(g.proveedor || g.tipo || 'Gasto').replace(/,?\s*(S\.?\s?A\.?|SOCIEDAD ANONIMA)\s*$/i, '').trim();
    const ivaG = r2(sum(gs.map((g) => g.iva_q)));
    // Diferencia por redondeo entre el costo guardado y la suma de sus partes: se ajusta en la línea del FOB (o del CIF).
    const partes = r2(cif + dai + sum(gs.map((g) => r2(g.monto_q))));
    const dif = r2(num(p.costo_total_q) - partes), ajuste = Math.abs(dif) <= 1 ? dif : 0;
    const D = [];
    if (partido) {
      D.push(L('INVENTARIO', 'Inventarios', `Valor FOB · póliza ${n}`, fob + ajuste, 0));
      D.push(L('INVENTARIO', 'Inventarios', `Flete internacional · póliza ${n}`, flete, 0));
      D.push(L('INVENTARIO', 'Inventarios', `Seguro · póliza ${n}`, seguro, 0));
    } else D.push(L('INVENTARIO', 'Inventarios', `Valor CIF · póliza ${n}`, cif + ajuste, 0));
    D.push(L('INVENTARIO', 'Inventarios', `DAI · póliza ${n}`, dai, 0));
    gs.forEach((g) => D.push(L('INVENTARIO', 'Inventarios', ['Gasto local', quien(g), doc(g)].filter(Boolean).join(' · '), g.monto_q, 0)));
    D.push(L('IVA_CREDITO', 'IVA crédito fiscal', `IVA de importación · DUCA ${p.duca || 'póliza ' + n}`, iva, 0));
    D.push(L('IVA_CREDITO', 'IVA crédito fiscal', 'IVA de las facturas de gastos locales', ivaG, 0));
    const H = [];
    if (partido) {
      H.push(L('PROV_EXTERIOR', 'Proveedores del exterior', `${p.proveedor_nombre} · valor FOB`, 0, fob + ajuste));
      H.push(L('ACREEDORES', 'Acreedores de comercio exterior', `Flete internacional · póliza ${n}`, 0, flete));
      H.push(L('ACREEDORES', 'Acreedores de comercio exterior', `Seguro · póliza ${n}`, 0, seguro));
    } else H.push(L('PROV_EXTERIOR', 'Proveedores del exterior', `${p.proveedor_nombre} · valor CIF`, 0, cif + ajuste));
    H.push(L('TRIBUTOS', 'DAI e IVA de importación por pagar', `DAI ${fmt.monto(dai)} + IVA ${fmt.monto(iva)} · ${p.duca ? `DUCA ${p.duca}` : `póliza ${n}`}`, 0, dai + iva));
    gs.forEach((g) => H.push(L('ACREEDORES', 'Acreedores de comercio exterior', [quien(g), doc(g)].filter(Boolean).join(' · '), 0, num(g.monto_q) + num(g.iva_q))));
    return [...D, ...H].filter((l) => l.debe || l.haber);
  }
  window.PANTALLAS['com-imp-contable'] = (cont) => bandeja(cont, {
    prov: true, titulo: 'Integración contable · Importaciones', icono: 'ti-file-invoice', grupo: 'Import. y export. · Procesos · Importaciones',
    f0: () => ({ anio: new Date().getFullYear(), ver: 'PENDIENTES' }),
    filtros: (f) => anioF(f) + verF(f, ['PENDIENTES', 'CONTABILIZADAS', 'TODAS']),
    guia: 'Partida de cada póliza liquidada, separada por elementos: valor FOB, flete, seguro, DAI y cada factura de gastos locales al inventario al costo; el IVA de la DUCA y el de los gastos como crédito fiscal; contra el proveedor del exterior, los acreedores del flete, el seguro y los gastos, y los tributos de aduana.',
    async leer(ctx, st) {
      const { sb } = ctx, f = st.f;
      const ps = (await st.pv.q(sb.from('com_polizas').select('*')).eq('localidad_id', ctx.sel.loc).in('estado', ['LIQUIDADA', 'INGRESADA']).gte('fecha', `${f.anio}-01-01`).lte('fecha', `${f.anio}-12-31`).order('numero', { ascending: false })).data || [];
      const ids = ps.map((p) => p.id);
      const [gs, ls, gen, C] = await Promise.all([ids.length ? porLotes(ids, (x) => sb.from('com_gastos').select('*').in('poliza_id', x)) : [], ids.length ? porLotes(ids, (x) => sb.from('com_poliza_lineas').select('*').in('poliza_id', x)) : [], partidasDe(ctx, 'IMPORTACIÓN'), contable(ctx)]);
      return { ps, gs, ls, gen, C };
    },
    ids: (st) => st.d.ps.filter((p) => st.f.ver === 'TODAS' || (st.f.ver === 'CONTABILIZADAS') === st.d.gen.has(p.id)).map((p) => p.id),
    kpis(ctx, st) {
      const { ps, gen } = st.d, pen = ps.filter((p) => !gen.has(p.id)), con = ps.filter((p) => gen.has(p.id));
      return kpi('Pendientes de contabilizar', `${pen.length} · ${q(sum(pen.map((p) => p.costo_total_q)))}`, pen.length ? 'cxi-alerta' : '', '', X().detPolizas('Pendientes de contabilizar', pen)) + kpi('Contabilizadas', `${con.length} · ${q(sum(con.map((p) => p.costo_total_q)))}`, 'ec-fin', '', X().detPolizas('Contabilizadas', con))
        + kpi('IVA importación (crédito)', q(sum(ps.map((p) => p.iva_q))), '', '', X().detPolizas('IVA importación (crédito)', ps)) + kpi('DAI del año', q(sum(ps.map((p) => p.dai_q))), '', '', X().detPolizas('DAI del año', ps));
    },
    lista(ctx, st) {
      const { ps, gen } = st.d, ids = this.ids(st);
      return { titulo: 'Integración contable de importaciones', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Contable', archivo: `importaciones_contable_${st.f.anio}`, parametros: params(ctx, [`Año ${st.f.anio}`, `Mostrar: ${st.f.ver.toLowerCase()}`]),
        columnas: [col('Póliza', 'entero', 7), col('Fecha', 'texto', 11), col('Proveedor', 'texto', 28), col('Costo Q', 'monto', 14), col('IVA Q', 'monto', 12), col('Partida', 'texto', 14)],
        filas: ps.filter((p) => ids.includes(p.id)).map((p) => { const g = gen.get(p.id); return { valores: [p.numero, fmt.fechaDia(p.fecha), p.proveedor_nombre, r2(p.costo_total_q), r2(p.iva_q), g ? `No. ${g.numero} · ${String(g.mes).padStart(2, '0')}/${g.anio}` : 'Pendiente'], attr: `data-d="${p.id}"` }; }) };
    },
    detalle(ctx, st) {
      const p = st.d.ps.find((x) => x.id === st.sel), ls = asientoImportacion(p, st.d.gs.filter((g) => g.poliza_id === p.id), st.d.C, (st.d.ls || []).filter((l) => l.poliza_id === p.id));
      st.asiento = ls;
      const fecha = String(p.ingresada_en || p.liquidada_en || p.fecha).slice(0, 10);
      return `<section class="pr-cab"><div class="pr-id"><small>Póliza de importación</small><b>No. ${p.numero}</b>${X().marca(p.estado)}</div><div class="pr-datos"><span><small>DUCA</small>${esc(p.duca || '—')}</span><span><small>Proveedor</small>${esc(p.proveedor_nombre)}</span><span><small>CIF</small>${q(p.cif_q)}</span><span><small>DAI</small>${q(p.dai_q)}</span><span><small>Gastos</small>${q(p.gastos_q)}</span></div></section>
        ${vistaPartida(ctx, st.d.C, ls, st.d.gen.get(p.id), { fecha, descripcion: `Importación póliza ${p.numero}${p.duca ? ` · DUCA ${p.duca}` : ''} · ${p.proveedor_nombre}` })}`;
    },
    async enviar(e, ctx, st, cargar) { if (e.target.matches('.cxi-partida') && await generar(e, ctx, 'IMPORTACIÓN', st.sel, st.asiento)) cargar(); },
    async accion(a, b, ctx, st, cargar) { if (a === 'anular-partida' && await anularPartida(ctx, Number(b.dataset.id))) cargar(); }
  });

  // ===================== EXPORTACIONES: datos comunes =====================
  async function leerExportaciones(ctx, st, { desde, hasta, conGastos = true, conPrecios = true }) {
    const { sb } = ctx;
    const xs = (await sb.from('com_exportaciones').select('*').eq('localidad_id', ctx.sel.loc).neq('estado', 'ANULADA').gte('fecha', desde).lte('fecha', hasta).order('numero', { ascending: false })).data || [];
    const ids = xs.map((x) => x.id);
    const ls = ids.length ? await porLotes(ids, (x) => sb.from('com_exportacion_lineas').select('*').in('exportacion_id', x).order('linea')) : [];
    let gs = [];
    if (conGastos && ids.length) { gs = await porLotes(ids, (x) => sb.from('com_exportacion_gastos').select('*').in('exportacion_id', x).order('id')); }
    let precios = new Map();
    const pids = [...new Set(ls.map((l) => l.producto_id).filter(Boolean))];
    if (conPrecios && pids.length) precios = new Map((await porLotes(pids, (x) => sb.from('productos').select('id, precio_costo').in('id', x))).map((p) => [p.id, num(p.precio_costo)]));
    return { xs, ls, gs, precios };
  }
  // Resultado de una exportación: venta, costo (guardado o estimado con el costo del producto), gastos y flete a cargo.
  function resultado(x, d, B) {
    const ls = d.ls.filter((l) => l.exportacion_id === x.id), gs = d.gs.filter((g) => g.exportacion_id === x.id);
    const inc = B.incoterms.find((i) => i.codigo === x.incoterm), vendedorPaga = inc ? !inc.flete_comprador : false;
    const costoL = (l) => (num(l.costo_q) > 0 ? num(l.costo_q) : num(l.cantidad) * (d.precios.get(l.producto_id) || 0));
    const costo = r2(sum(ls.map(costoL))), estimado = ls.some((l) => !(num(l.costo_q) > 0));
    const gastos = r2(sum(gs.map((g) => g.monto_q)));
    const yaFlete = gs.some((g) => ['FLETE INTERNACIONAL', 'SEGURO'].includes(g.tipo));
    const fleteDef = vendedorPaga && !yaFlete ? r2((num(x.flete) + num(x.seguro)) * num(x.tipo_cambio)) : 0;
    const flete = x.costeada_en ? num(x.flete_cargo_q) : fleteDef;
    const venta = num(x.valor_q), util = r2(venta - costo - gastos - flete);
    return { ls, gs, costoL, costo, estimado, gastos, flete, fleteDef, vendedorPaga, venta, util, margen: venta ? util / venta : 0, iva: r2(sum(gs.map((g) => g.iva_q))) };
  }
  const cabExp = (x, extra = '') => `<section class="pr-cab"><div class="pr-id"><small>Exportación</small><b>No. ${x.numero}</b>${X().marca(x.estado)}</div><div class="pr-datos"><span><small>Cliente</small>${esc(x.cliente_nombre)}</span><span><small>Destino</small>${esc(x.pais_destino)}</span><span><small>Incoterm</small>${esc(x.incoterm || '—')}</span><span><small>Fecha</small>${dia(x.fecha)}</span>${extra}</div></section>`;
  const listaExp = (ctx, st, titulo, archivo, extraCols, extraVals) => {
    const ids = st.ids;
    return { titulo, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Exportaciones', archivo, parametros: params(ctx, [`Año ${st.f.anio}`]),
      columnas: [col('No.', 'entero', 6), col('Fecha', 'texto', 11), col('Cliente', 'texto', 26), col('Destino', 'texto', 14), col('Valor Q', 'monto', 14), ...extraCols],
      filas: st.d.xs.filter((x) => ids.includes(x.id)).map((x) => ({ valores: [x.numero, fmt.fechaDia(x.fecha), x.cliente_nombre, x.pais_destino, r2(x.valor_q), ...extraVals(x)], attr: `data-d="${x.id}"` })) };
  };

  // ===================== EXPORTACIONES · Costeo =====================
  const TIPOS_GASTO = ['AGENTE ADUANAL', 'FLETE INTERNO', 'FLETE INTERNACIONAL', 'SEGURO', 'ALMACENAJE', 'CERTIFICADOS Y PERMISOS', 'TRÁMITES', 'OTROS'];
  window.PANTALLAS['com-exp-costeo'] = (cont) => bandeja(cont, {
    titulo: 'Costeo de exportaciones', icono: 'ti-calculator', grupo: 'Import. y export. · Procesos · Exportaciones',
    f0: () => ({ anio: new Date().getFullYear(), ver: 'TODAS' }),
    filtros: (f) => anioF(f) + verF(f, ['TODAS', 'SIN COSTEAR', 'COSTEADAS']),
    guia: 'Costo de la exportación = mercadería al costo + gastos de exportación + flete y seguro internacional cuando el Incoterm los pone a cargo del vendedor (CFR, CIF, CPT, CIP, DAP, DPU, DDP).',
    async leer(ctx, st) { return leerExportaciones(ctx, st, { desde: `${st.f.anio}-01-01`, hasta: `${st.f.anio}-12-31` }); },
    ids(st) { st.ids = st.d.xs.filter((x) => st.f.ver === 'TODAS' || (st.f.ver === 'COSTEADAS') === !!x.costeada_en).map((x) => x.id); return st.ids; },
    kpis(ctx, st) {
      const R = st.d.xs.map((x) => resultado(x, st.d, st.B)), v = sum(R.map((r) => r.venta)), u = sum(R.map((r) => r.util));
      const dR = (t, xs = st.d.xs) => detResultados(t, xs, st.d, st.B);
      return kpi('Exportaciones', st.d.xs.length, '', '', dR('Exportaciones')) + kpi('Valor exportado Q', fmt.monto(v), '', '', dR('Valor exportado')) + kpi('Costo total Q', fmt.monto(sum(R.map((r) => r.costo + r.gastos + r.flete))), '', '', dR('Costo total')) + kpi('Utilidad Q', fmt.monto(u), 'ec-fin', '', dR('Utilidad')) + kpi('Margen', v ? pct(u / v) : '—') + kpi('Sin costear', st.d.xs.filter((x) => !x.costeada_en).length, st.d.xs.some((x) => !x.costeada_en) ? 'cxi-alerta' : '', '', dR('Sin costear', st.d.xs.filter((x) => !x.costeada_en)));
    },
    lista(ctx, st) { this.ids(st); return listaExp(ctx, st, 'Costeo de exportaciones', `costeo_exportaciones_${st.f.anio}`, [col('Costo Q', 'monto', 14), col('Utilidad Q', 'monto', 14), col('Costeo', 'texto', 11)], (x) => { const r = resultado(x, st.d, st.B); return [r2(r.costo + r.gastos + r.flete), r.util, x.costeada_en ? 'Guardado' : 'Pendiente']; }); },
    detalle(ctx, st) {
      const x = st.d.xs.find((y) => y.id === st.sel), r = resultado(x, st.d, st.B), B = st.B, fijo = !!x.inventario_en, ed = ctx.admin;
      const lin = r.ls.map((l, i) => { const cu = num(l.costo_unitario_q) > 0 ? num(l.costo_unitario_q) : st.d.precios.get(l.producto_id) || 0;
        return `<tr><td>${l.linea}</td><td>${esc(nomProd(B, l.producto_id) || l.descripcion)}${l.producto_id ? '' : '<small class="cxi-cn pc-rojo">sin producto del inventario</small>'}</td>${td(fmt.monto(l.cantidad).replace('.00', ''), 1)}${td(fmt.monto(num(l.valor) * num(x.tipo_cambio)), 1)}
          <td class="num">${ed && !fijo ? `<input type="number" step="0.0001" min="0" class="cxi-num" name="cu${i}" data-l="${l.id}" value="${r4(cu)}">` : fmt.monto(cu)}</td>${td(fmt.monto(num(l.cantidad) * cu), 1)}</tr>`; });
      const gas = r.gs.map((g) => `<tr><td>${esc(g.tipo)}</td><td>${esc(g.proveedor || '')}</td><td>${esc(g.documento || '')}</td>${td(fmt.monto(g.monto_q), 1)}${td(fmt.monto(g.iva_q), 1)}<td>${ed ? `<button type="button" class="icono-boton" data-acc="quitar-gasto" data-id="${g.id}" title="Quitar el gasto" aria-label="Quitar el gasto">${ico('ti-trash')}</button>` : ''}</td></tr>`);
      return `${cabExp(x, `<span><small>Valor</small>${q(r.venta)}</span>`)}
        <div class="ec-kpis cxi-mini">${kpi('Mercadería', q(r.costo), '', r.estimado ? 'Estimado con el costo actual del producto' : '', detResultado(x, st.d, B))}${kpi('Gastos', q(r.gastos), '', '', r.gs.length ? detResultado(x, st.d, B) : null)}${kpi('Flete y seguro a cargo', q(r.flete))}${kpi('Utilidad', q(r.util), r.util < 0 ? 'cxi-alerta' : 'ec-fin', '', detResultado(x, st.d, B))}${kpi('Margen', pct(r.margen))}</div>
        <form class="cxi-costeo" novalidate><b class="cxi-sub">Mercadería ${fijo ? '<small>(costo fijado por la salida de bodega)</small>' : ''}</b>
        ${mini([{ t: '#' }, { t: 'Producto' }, { t: 'Cantidad', n: 1 }, { t: 'Venta Q', n: 1 }, { t: 'Costo unit. Q', n: 1 }, { t: 'Costo Q', n: 1 }], lin, `<tr><td colspan="3">Total</td>${td(fmt.monto(r.venta), 1)}<td></td>${td(fmt.monto(r.costo), 1)}</tr>`)}
        <div class="cxi-fila"><label class="campo"><span>Flete y seguro a cargo del exportador (Q)</span><input type="number" step="0.01" min="0" name="flete" value="${r2(r.flete)}" ${ed ? '' : 'disabled'} title="${r.vendedorPaga ? 'El Incoterm pone el flete a cargo del vendedor' : 'Con este Incoterm el flete lo paga el comprador'}"></label>
          ${ed ? `<span class="cxi-acc"><button type="submit" class="boton primario-sm">${ico('ti-device-floppy')} Guardar costeo</button></span>` : ''}</div>
        ${x.costeada_en ? `<p class="cxi-nota">Costeada por ${esc(x.costeada_por || '')} · ${dia(x.costeada_en)}</p>` : ''}</form>
        <b class="cxi-sub">Gastos de exportación</b>${mini([{ t: 'Tipo' }, { t: 'Proveedor' }, { t: 'Documento' }, { t: 'Monto Q', n: 1 }, { t: 'IVA Q', n: 1 }, { t: '' }], gas, gas.length ? `<tr><td colspan="3">Total</td>${td(fmt.monto(r.gastos), 1)}${td(fmt.monto(r.iva), 1)}<td></td></tr>` : '')}
        ${ed ? `<form class="pf-modform cxi-gasto" novalidate><label class="campo"><span>Tipo</span><select name="tipo">${TIPOS_GASTO.map((t) => `<option>${t}</option>`).join('')}</select></label><label class="campo"><span>Proveedor</span><input name="proveedor"></label><label class="campo"><span>Documento</span><input name="documento"></label><label class="campo"><span>Monto sin IVA Q</span><input type="number" step="0.01" min="0" name="monto"></label><label class="campo"><span>IVA Q</span><input type="number" step="0.01" min="0" name="iva"></label><button type="submit" class="boton secundario-sm">${ico('ti-plus')} Agregar</button></form>` : ''}`;
    },
    cambio(e) { if (e.target.name === 'monto') { const f = e.target.form; if (f?.elements.iva && !f.elements.iva.value) f.elements.iva.value = r2(num(e.target.value) * 0.12); } },
    async enviar(e, ctx, st, cargar) {
      const x = st.d.xs.find((y) => y.id === st.sel), el = e.target.elements;
      if (e.target.matches('.cxi-gasto')) {
        if (!num(el.monto.value)) return window.FIN.aviso('Escribe el monto');
        const { error } = await ctx.sb.from('com_exportacion_gastos').insert({ exportacion_id: x.id, tipo: el.tipo.value, proveedor: el.proveedor.value.trim().toUpperCase() || null, documento: el.documento.value.trim() || null, fecha: fmt.hoy(), monto_q: r2(el.monto.value), iva_q: r2(el.iva.value) });
        if (error) return window.FIN.aviso(errTxt(error)); return cargar();
      }
      if (e.target.matches('.cxi-costeo')) {
        const r = resultado(x, st.d, st.B);
        if (!x.inventario_en) {
          for (const i of e.target.querySelectorAll('.cxi-num')) { const l = r.ls.find((y) => y.id === Number(i.dataset.l)), cu = r4(i.value); const { error } = await ctx.sb.from('com_exportacion_lineas').update({ costo_unitario_q: cu, costo_q: r2(num(l.cantidad) * cu) }).eq('id', l.id); if (error) return window.FIN.aviso(errTxt(error)); }
        }
        const ls = (await ctx.sb.from('com_exportacion_lineas').select('costo_q').eq('exportacion_id', x.id)).data || [];
        const { error } = await ctx.sb.from('com_exportaciones').update({ costo_q: r2(sum(ls.map((l) => l.costo_q))), gastos_q: r.gastos, flete_cargo_q: r2(el.flete.value), costeada_por: yo(), costeada_en: new Date().toISOString() }).eq('id', x.id);
        if (error) return window.FIN.aviso(errTxt(error)); window.FIN.aviso(`Costeo de la exportación ${x.numero} guardado`); return cargar();
      }
    },
    async accion(a, b, ctx, st, cargar) {
      if (a === 'quitar-gasto') { if (!confirm('¿Quitar el gasto?')) return; const { error } = await ctx.sb.from('com_exportacion_gastos').delete().eq('id', Number(b.dataset.id)); if (error) throw error; return cargar(); }
    }
  });

  // ===================== EXPORTACIONES · Integración con inventarios =====================
  window.PANTALLAS['com-exp-inventario'] = (cont) => bandeja(cont, {
    titulo: 'Integración con inventarios · Exportaciones', icono: 'ti-building-warehouse', grupo: 'Import. y export. · Procesos · Exportaciones',
    f0: () => ({ anio: new Date().getFullYear(), ver: 'POR SALIR' }),
    filtros: (f) => anioF(f) + verF(f, ['POR SALIR', 'CON SALIDA', 'TODAS']),
    guia: 'La mercadería exportada sale de la bodega al costo de cada línea (el del costeo o, si no se ha costeado, el costo actual del producto) y queda en el kardex con origen EXPORTACIÓN.',
    async leer(ctx, st) {
      const d = await leerExportaciones(ctx, st, { desde: `${st.f.anio}-01-01`, hasta: `${st.f.anio}-12-31`, conGastos: false });
      const pids = [...new Set(d.ls.map((l) => l.producto_id).filter(Boolean))];
      const mv = pids.length ? await porLotes(pids, (x) => ctx.sb.from('inventario_movimientos').select('producto_id, bodega_id, cantidad').eq('localidad_id', ctx.sel.loc).in('producto_id', x)) : [];
      const ex = new Map(); mv.forEach((m) => { const k = `${m.producto_id}|${m.bodega_id}`; ex.set(k, (ex.get(k) || 0) + num(m.cantidad)); });
      return { ...d, ex, gs: [] };
    },
    ids(st) { st.ids = st.d.xs.filter((x) => st.f.ver === 'TODAS' || (st.f.ver === 'CON SALIDA') === !!x.inventario_en).map((x) => x.id); return st.ids; },
    kpis(ctx, st) {
      const xs = st.d.xs, por = xs.filter((x) => !x.inventario_en), con = xs.filter((x) => x.inventario_en);
      const lsSin = st.d.ls.filter((l) => !l.producto_id && por.some((x) => x.id === l.exportacion_id)), sinProd = lsSin.length, dE = X().detExportaciones;
      return kpi('Por salir de bodega', por.length, por.length ? 'cxi-alerta' : '', '', dE('Por salir de bodega', por)) + kpi('Con salida', con.length, 'ec-fin', '', dE('Con salida', con)) + kpi('Costo de lo exportado Q', fmt.monto(sum(con.map((x) => x.costo_q))), '', '', dE('Costo de lo exportado', con))
        + kpi('Líneas sin producto', sinProd, sinProd ? 'cxi-alerta' : '', '', sinProd ? () => ({ titulo: 'Líneas sin producto', columnas: [dcol('Exportación'), dcol('Descripción'), dcol('Cantidad', 'numero')], total: [`Total (${sinProd})`, '', r2(sum(lsSin.map((l) => l.cantidad)))], filas: lsSin.map((l) => ({ valores: [String(xs.find((x) => x.id === l.exportacion_id)?.numero ?? ''), l.descripcion, num(l.cantidad)], det: X().detExportacion(l.exportacion_id) })) }) : null);
    },
    lista(ctx, st) { this.ids(st); return listaExp(ctx, st, 'Exportaciones: salida de bodega', `exportaciones_inventario_${st.f.anio}`, [col('Bodega', 'texto', 16), col('Salida', 'texto', 12)], (x) => [st.B.bodegas.find((b) => b.id === x.bodega_id)?.nombre || '—', x.inventario_en ? fmt.fechaDia(String(x.inventario_en).slice(0, 10)) : 'Pendiente']); },
    detalle(ctx, st) {
      const x = st.d.xs.find((y) => y.id === st.sel), B = st.B, ls = st.d.ls.filter((l) => l.exportacion_id === x.id), hecho = !!x.inventario_en, ed = ctx.admin && !hecho;
      const bod = x.bodega_id || st.bodega || B.bodegas[0]?.id;
      const filas = ls.map((l) => { const exi = l.producto_id ? st.d.ex.get(`${l.producto_id}|${bod}`) || 0 : null, cu = num(l.costo_unitario_q) > 0 ? num(l.costo_unitario_q) : st.d.precios.get(l.producto_id) || 0, corto = !hecho && exi != null && exi < num(l.cantidad);
        return `<tr><td>${l.linea}</td><td>${ed ? `<input class="cxi-prod ${l.producto_id ? '' : 'cxi-falta'}" data-linea="${l.id}" list="cxi-prods" value="${esc(nomProd(B, l.producto_id))}" placeholder="Vincular producto…">` : esc(nomProd(B, l.producto_id) || '— sin producto —')}<small class="cxi-cn">${esc(l.descripcion)}</small></td>${td(fmt.monto(l.cantidad).replace('.00', ''), 1)}${hecho ? '' : td(exi == null ? '—' : fmt.monto(exi).replace('.00', ''), 1, corto ? 'pc-rojo' : '')}${td(fmt.monto(cu), 1)}${td(fmt.monto(num(l.cantidad) * cu), 1)}</tr>`; });
      const cortos = !hecho && ls.some((l) => l.producto_id && (st.d.ex.get(`${l.producto_id}|${bod}`) || 0) < num(l.cantidad));
      return `${cabExp(x, hecho ? `<span><small>Salida</small>${dia(x.inventario_en)} · ${esc(x.inventario_por || '')}</span>` : '')}
        <form class="cxi-salida" novalidate><div class="cxi-fila"><label class="campo"><span>Bodega de salida</span><select name="bodega" ${hecho || !ctx.admin ? 'disabled' : ''}>${B.bodegas.map((b) => `<option value="${b.id}" ${bod === b.id ? 'selected' : ''}>${esc(b.nombre)}</option>`).join('')}</select></label>
        ${ctx.admin ? `<span class="cxi-acc">${hecho ? `<button type="button" class="boton secundario-sm rp-peligro" data-acc="revertir">${ico('ti-arrow-back-up')} Revertir salida</button>` : `<button type="button" class="boton secundario-sm" data-acc="vincular">${ico('ti-link')} Guardar productos</button><button type="button" class="boton primario-sm" data-acc="salida">${ico('ti-truck-delivery')} Dar salida de bodega</button>`}</span>` : ''}</div>
        ${cortos ? `<p class="pr-guia pc-rojo">${ico('ti-alert-triangle')} Hay productos con existencia insuficiente en la bodega elegida.</p>` : ''}
        ${mini([{ t: '#' }, { t: 'Producto' }, { t: 'Cantidad', n: 1 }, ...(hecho ? [] : [{ t: 'Existencia', n: 1 }]), { t: 'Costo unit. Q', n: 1 }, { t: 'Costo Q', n: 1 }], filas)}${datalistProd(B, 'cxi-prods')}</form>`;
    },
    cambio(e, ctx, st, pintar) { if (e.target.name === 'bodega' && e.target.closest('.cxi-salida')) { st.bodega = Number(e.target.value); pintar(); } },
    async accion(a, b, ctx, st, cargar) {
      const x = st.d.xs.find((y) => y.id === st.sel), fm = b.closest('.cxi-det')?.querySelector('.cxi-salida');
      if (a === 'revertir') { if (!confirm(`¿Revertir la salida de bodega de la exportación ${x.numero}? Se quitan sus movimientos del kardex.`)) return; const { error } = await ctx.sb.rpc('com_revertir_salida_exportacion', { p_id: x.id }); if (error) throw error; window.FIN.aviso('Salida revertida'); return cargar(); }
      const vinc = [...fm.querySelectorAll('.cxi-prod')].map((i) => { const l = st.d.ls.find((y) => y.id === Number(i.dataset.linea)), pr = prodDe(st.B, i.value); return { l, pr, texto: i.value.trim() }; });
      const malo = vinc.find((v) => v.texto && !v.pr); if (malo) return window.FIN.aviso(`No se encontró el producto «${malo.texto}»`);
      for (const v of vinc.filter((y) => (y.pr?.id || null) !== y.l.producto_id)) { const { error } = await ctx.sb.from('com_exportacion_lineas').update({ producto_id: v.pr?.id || null }).eq('id', v.l.id); if (error) throw error; }
      if (a === 'vincular') { window.FIN.aviso('Productos guardados'); return cargar(); }
      const bod = Number(fm.elements.bodega.value); const n = vinc.filter((v) => v.pr).length;
      if (!n) return window.FIN.aviso('Vincula al menos un producto');
      if (!confirm(`¿Dar salida de ${n} producto(s) de la bodega ${st.B.bodegas.find((y) => y.id === bod)?.nombre} por la exportación ${x.numero}?`)) return cargar();
      const { data, error } = await ctx.sb.rpc('com_salida_exportacion', { p_id: x.id, p_bodega: bod }); if (error) throw error;
      window.FIN.aviso(`${data} producto(s) salieron de la bodega`); return cargar();
    }
  });

  // ===================== EXPORTACIONES · Rentabilidad =====================
  window.PANTALLAS['com-exp-rentabilidad'] = (cont) => bandeja(cont, {
    titulo: 'Rentabilidad de exportaciones', icono: 'ti-chart-arrows-vertical', grupo: 'Import. y export. · Procesos · Exportaciones', soloLista: true, graficas: true,
    f0: () => ({ desde: `${new Date().getFullYear()}-01-01`, hasta: fmt.hoy(), por: 'EXPORTACIÓN', graficas: true }),
    filtros: (f) => periodoF(f) + `<label class="campo"><span>Agrupar por</span><select name="por">${['EXPORTACIÓN', 'PAÍS', 'CLIENTE', 'PRODUCTO'].map((o) => `<option ${f.por === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>` + graficasF(f),
    recargarCon: ['desde', 'hasta'],
    guia: 'Utilidad = valor exportado − costo de la mercadería − gastos de exportación − flete y seguro a cargo. Si la exportación no se ha costeado, la mercadería se estima con el costo actual del producto (*).',
    async leer(ctx, st) { return leerExportaciones(ctx, st, { desde: st.f.desde, hasta: st.f.hasta }); },
    ids: () => [],
    grupos(st) {
      const d = st.d, B = st.B, m = new Map();
      const add = (k, nombre, v, c, g, est, n, x) => { const a = m.get(k) || { nombre, venta: 0, costo: 0, gastos: 0, est: false, n: 0, xs: [] }; a.xs.push({ x, v, c, g }); a.venta += v; a.costo += c; a.gastos += g; a.est = a.est || est; a.n += n; m.set(k, a); };
      d.xs.forEach((x) => { const r = resultado(x, d, B);
        if (st.f.por === 'PRODUCTO') { const tv = sum(r.ls.map((l) => l.valor)) || 1; r.ls.forEach((l) => { const sh = num(l.valor) / tv; add(l.producto_id || `d${l.descripcion}`, nomProd(B, l.producto_id) || l.descripcion, r.venta * sh, r.costoL(l), (r.gastos + r.flete) * sh, !(num(l.costo_q) > 0), 0, x); }); }
        else { const k = st.f.por === 'PAÍS' ? x.pais_destino : st.f.por === 'CLIENTE' ? x.cliente_nombre : x.id; add(k, st.f.por === 'EXPORTACIÓN' ? `No. ${x.numero} · ${x.cliente_nombre} · ${x.pais_destino}` : k, r.venta, r.costo, r.gastos + r.flete, r.estimado, 1, x); }
      });
      return [...m.values()].map((a) => ({ ...a, util: a.venta - a.costo - a.gastos, margen: a.venta ? (a.venta - a.costo - a.gastos) / a.venta : 0 })).sort((a, b) => b.util - a.util);
    },
    // Detalle de un grupo: sus exportaciones (la parte del producto, si se agrupa por producto) y el del total: los grupos.
    detGrupo(st, a) {
      if (st.f.por === 'EXPORTACIÓN') return detResultado(a.xs[0].x, st.d, st.B);
      return () => ({ titulo: a.nombre, nota: st.f.por === 'PRODUCTO' ? 'De cada exportación, la parte que corresponde al producto según su valor; la mercadería es el costo de su línea.' : '', columnas: [dcol('Exportación'), dcol('Fecha'), dcol('Cliente'), dcol('Destino'), dcol('Valor Q', 'monto'), dcol('Mercadería Q', 'monto'), dcol('Gastos y fletes Q', 'monto'), dcol('Utilidad Q', 'monto')], total: [`Total (${a.xs.length})`, '', '', '', r2(a.venta), r2(a.costo), r2(a.gastos), r2(a.util)],
        filas: a.xs.map(({ x, v, c, g }) => ({ valores: [String(x.numero), fmt.fechaDia(x.fecha), x.cliente_nombre, x.pais_destino, r2(v), r2(c), r2(g), r2(v - c - g)], det: detResultado(x, st.d, st.B) })) });
    },
    detTodo(st, titulo, G) {
      if (st.f.por !== 'PRODUCTO') return detResultados(titulo, st.d.xs, st.d, st.B);
      return G.length ? () => ({ titulo, columnas: [dcol('Producto'), dcol('Valor Q', 'monto'), dcol('Mercadería Q', 'monto'), dcol('Gastos y fletes Q', 'monto'), dcol('Utilidad Q', 'monto')], total: [`Total (${G.length})`, ...['venta', 'costo', 'gastos', 'util'].map((k) => r2(sum(G.map((a) => a[k]))))],
        filas: G.map((a) => ({ valores: [a.nombre, r2(a.venta), r2(a.costo), r2(a.gastos), r2(a.util)], det: this.detGrupo(st, a) })) }) : null;
    },
    kpis(ctx, st) {
      const G = this.grupos(st), v = sum(G.map((x) => x.venta)), u = sum(G.map((x) => x.util)), dT = (t) => this.detTodo(st, t, G);
      return kpi('Exportaciones', st.d.xs.length, '', '', detResultados('Exportaciones', st.d.xs, st.d, st.B)) + kpi('Valor exportado Q', fmt.monto(v), '', '', dT('Valor exportado')) + kpi('Costo mercadería Q', fmt.monto(sum(G.map((x) => x.costo))), '', '', dT('Costo de la mercadería')) + kpi('Gastos y fletes Q', fmt.monto(sum(G.map((x) => x.gastos))), '', '', dT('Gastos y fletes')) + kpi('Utilidad Q', fmt.monto(u), 'ec-fin', '', dT('Utilidad')) + kpi('Margen', v ? pct(u / v) : '—');
    },
    lista(ctx, st) {
      const G = this.grupos(st), v = sum(G.map((x) => x.venta)), c = sum(G.map((x) => x.costo)), g = sum(G.map((x) => x.gastos));
      return { titulo: `Rentabilidad de exportaciones por ${st.f.por.toLowerCase()}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Rentabilidad', archivo: `rentabilidad_exportaciones_${st.f.desde}_${st.f.hasta}`, parametros: params(ctx, [`Del ${fmt.fechaDia(st.f.desde)} al ${fmt.fechaDia(st.f.hasta)}`, `Por ${st.f.por.toLowerCase()}`]),
        columnas: [col(st.f.por === 'EXPORTACIÓN' ? 'Exportación' : st.f.por === 'PAÍS' ? 'País de destino' : st.f.por === 'CLIENTE' ? 'Cliente' : 'Producto', 'texto', 40), ...(st.f.por === 'PRODUCTO' ? [] : [col('Exportaciones', 'entero', 10)]), col('Valor exportado Q', 'monto', 15), col('Costo mercadería Q', 'monto', 15), col('Gastos y fletes Q', 'monto', 14), col('Utilidad Q', 'monto', 14), col('Margen', 'porcentaje', 9), col('Participación', 'porcentaje', 10)],
        filas: [...G.map((x) => ({ valores: [`${x.nombre}${x.est ? ' *' : ''}`, ...(st.f.por === 'PRODUCTO' ? [] : [x.n]), r2(x.venta), r2(x.costo), r2(x.gastos), r2(x.util), x.margen, v ? x.venta / v : 0], attr: x.util < 0 ? 'data-neg' : '', det: this.detGrupo(st, x) })),
          { valores: ['Total', ...(st.f.por === 'PRODUCTO' ? [] : [st.d.xs.length]), r2(v), r2(c), r2(g), r2(v - c - g), v ? (v - c - g) / v : 0, v ? 1 : 0], tipo: 'total', det: this.detTodo(st, 'Rentabilidad de exportaciones', G) }],
        graficas: G.length ? [window.GRAFICAS.barras(`Utilidad por ${st.f.por.toLowerCase()} (Q)`, G.slice(0, 12).map((x) => ({ etiqueta: String(x.nombre).split(' — ')[0].slice(0, 34), valor: x.util, texto: q(x.util) })))] : [] };
    }
  });

  // ===================== EXPORTACIONES · Integración contable =====================
  function asientoExportacion(x, r, C) {
    const L = (k, falta, concepto, debe, haber) => ({ cuenta: C.cuenta(k), falta, concepto, debe: r2(debe), haber: r2(haber) });
    const ls = [L('CLIENTES', 'Clientes del exterior', `${x.cliente_nombre} · exportación ${x.numero}`, r.venta, 0), L('VENTAS', 'Ventas de exportación', `Exportación ${x.numero} a ${x.pais_destino}`, 0, r.venta)];
    if (x.inventario_en && num(x.costo_q) > 0) ls.push(L('COSTO', 'Costo de ventas de exportación', 'Costo de la mercadería exportada', x.costo_q, 0), L('INVENTARIO', 'Inventarios', 'Salida de bodega por exportación', 0, x.costo_q));
    const g = r.gastos + r.flete;
    if (g > 0) ls.push(L('GASTOS_EXP', 'Gastos de exportación', 'Gastos, fletes y seguros de exportación', g, 0));
    if (r.iva > 0) ls.push(L('IVA_CREDITO', 'IVA crédito fiscal', 'IVA de gastos de exportación', r.iva, 0));
    if (g + r.iva > 0) ls.push(L('ACREEDORES', 'Acreedores de comercio exterior', 'Gastos de exportación por pagar', 0, g + r.iva));
    return ls.filter((l) => l.debe || l.haber);
  }
  window.PANTALLAS['com-exp-contable'] = (cont) => bandeja(cont, {
    titulo: 'Integración contable · Exportaciones', icono: 'ti-file-invoice', grupo: 'Import. y export. · Procesos · Exportaciones',
    f0: () => ({ anio: new Date().getFullYear(), ver: 'PENDIENTES' }),
    filtros: (f) => anioF(f) + verF(f, ['PENDIENTES', 'CONTABILIZADAS', 'TODAS']),
    guia: 'Partida de cada exportación: cliente del exterior contra ventas de exportación (tasa cero de IVA); costo de ventas contra inventario cuando ya salió de bodega; y los gastos de exportación con su IVA.',
    async leer(ctx, st) {
      const [d, gen, C] = await Promise.all([leerExportaciones(ctx, st, { desde: `${st.f.anio}-01-01`, hasta: `${st.f.anio}-12-31` }), partidasDe(ctx, 'EXPORTACIÓN'), contable(ctx)]);
      return { ...d, gen, C };
    },
    ids(st) { st.ids = st.d.xs.filter((x) => st.f.ver === 'TODAS' || (st.f.ver === 'CONTABILIZADAS') === st.d.gen.has(x.id)).map((x) => x.id); return st.ids; },
    kpis(ctx, st) {
      const { xs, gen } = st.d, pen = xs.filter((x) => !gen.has(x.id)), con = xs.filter((x) => gen.has(x.id));
      return kpi('Pendientes de contabilizar', `${pen.length} · ${q(sum(pen.map((x) => x.valor_q)))}`, pen.length ? 'cxi-alerta' : '', '', X().detExportaciones('Pendientes de contabilizar', pen)) + kpi('Contabilizadas', `${con.length} · ${q(sum(con.map((x) => x.valor_q)))}`, 'ec-fin', '', X().detExportaciones('Contabilizadas', con)) + kpi('Sin salida de bodega', pen.filter((x) => !x.inventario_en).length, '', '', X().detExportaciones('Sin salida de bodega', pen.filter((x) => !x.inventario_en)));
    },
    lista(ctx, st) { this.ids(st); return listaExp(ctx, st, 'Integración contable de exportaciones', `exportaciones_contable_${st.f.anio}`, [col('Partida', 'texto', 14)], (x) => { const g = st.d.gen.get(x.id); return [g ? `No. ${g.numero} · ${String(g.mes).padStart(2, '0')}/${g.anio}` : 'Pendiente']; }); },
    detalle(ctx, st) {
      const x = st.d.xs.find((y) => y.id === st.sel), r = resultado(x, st.d, st.B), ls = asientoExportacion(x, r, st.d.C), gen = st.d.gen.get(x.id);
      st.asiento = ls;
      return `${cabExp(x, `<span><small>Valor</small>${q(r.venta)}</span>`)}${!x.inventario_en && !gen ? `<p class="pr-guia">${ico('ti-alert-triangle')} La exportación no ha salido de bodega: la partida no lleva el costo de ventas. Da la salida en «Integración con inventarios» para incluirlo.</p>` : ''}
        ${vistaPartida(ctx, st.d.C, ls, gen, { fecha: x.fecha, descripcion: `Exportación ${x.numero}${x.duca ? ` · DUCA ${x.duca}` : ''} · ${x.cliente_nombre} · ${x.pais_destino}` })}`;
    },
    async enviar(e, ctx, st, cargar) { if (e.target.matches('.cxi-partida') && await generar(e, ctx, 'EXPORTACIÓN', st.sel, st.asiento)) cargar(); },
    async accion(a, b, ctx, st, cargar) { if (a === 'anular-partida' && await anularPartida(ctx, Number(b.dataset.id))) cargar(); }
  });
})();
