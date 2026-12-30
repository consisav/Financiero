// Importaciones y exportaciones (script 156). Costeo de la póliza de importación:
//   FOB + flete + seguro (en la moneda de la factura) × tipo de cambio = valor CIF en quetzales (valor en aduana).
//   DAI = CIF × % de la partida arancelaria; IVA de importación = (CIF + DAI) × 12 % (crédito fiscal, no es costo).
//   Gastos locales «al costo» (agente aduanal, almacenaje, transporte…) sin su IVA.
//   Flete, seguro y gastos se prorratean por valor FOB, peso o cantidad. Costo = CIF + DAI + gastos; unitario = costo ÷ cantidad.
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};

  const MES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const M3 = MES.map((m) => m.slice(0, 3));
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const r4 = (n) => Math.round((Number(n) || 0) * 10000) / 10000;
  const q = (n) => `Q ${fmt.monto(n)}`;
  const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
  const sum = (a) => a.reduce((s, x) => s + (Number(x) || 0), 0);
  const col = (titulo, tipo, ancho) => ({ titulo, tipo, ancho });
  const kpi = (t, v, cls = '', det) => `<div class="ec-kpi ${cls}"${window.DETALLE.attr(det)}><small>${t}</small><b>${v}</b></div>`;
  const G = () => window.GRAFICAS;
  const empresaDe = (ctx) => { const e = ctx.localidad(ctx.sel.loc); return e ? `${e.codigo} · ${e.nombre_comercial}` : ''; };
  const faltaScript = (ctx, e, sc = '156 (Importaciones y exportaciones)') => { ctx.pDet.innerHTML = `<p class="vacio">${/com_/.test(e?.message || '') ? `Falta instalar el script ${sc} en Supabase.` : esc(window.UI.traducirError(e))}</p>`; };
  const ESTADO_CLS = { REGISTRADA: 'pendiente', LIQUIDADA: 'editando', INGRESADA: 'aprobada', DESPACHADA: 'aprobada', ANULADA: 'anulada', 'EN TRÁNSITO': 'editando', 'EN PUERTO': 'pendiente', 'EN ADUANA': 'pendiente', LIBERADO: 'aprobada', ENTREGADO: 'aprobada', PROGRAMADO: 'pendiente' };
  const marca = (e) => `<span class="pc-marca ${ESTADO_CLS[e] || ''}">${esc(e)}</span>`;
  async function leerTodo(hacer) {
    const out = [];
    for (let i = 0; ; i += 1000) { const { data, error } = await hacer().range(i, i + 999); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 1000) break; }
    return out;
  }
  const botonesExp = '<button type="button" class="boton secundario-sm" data-exp="PDF"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button><button type="button" class="boton secundario-sm" data-exp="EXCEL"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>';
  function tabla(c, graficas = true) {
    const n = c.columnas.length;
    const celda = (v, x) => (v === '' || v == null ? '<td></td>' : typeof v === 'number' ? `<td class="num">${x.tipo === 'monto' ? fmt.monto(v) : x.tipo === 'porcentaje' ? `${(v * 100).toFixed(1)} %` : v.toLocaleString('es-GT', { maximumFractionDigits: 4 })}</td>` : String(v).startsWith('¤') ? `<td>${marca(String(v).slice(1))}</td>` : `<td>${esc(String(v))}</td>`);
    const gs = graficas ? (c.graficas || []).filter(Boolean) : [];
    return `<div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr>${c.columnas.map((x) => `<th class="${x.tipo === 'texto' ? '' : 'num'}">${esc(x.titulo)}</th>`).join('')}</tr></thead>
      <tbody>${c.filas.length ? c.filas.map((r) => (r.tipo === 'grupo' && r.combinar ? `<tr class="pr-g"><td colspan="${n}">${esc(r.valores[0])}</td></tr>` : `<tr class="${r.tipo === 'subtotal' ? 'pr-s' : r.tipo === 'total' ? 'pr-t' : ''}" ${r.attr || ''}${window.DETALLE.attr(r.det)}>${c.columnas.map((x, i) => celda(r.valores[i], x)).join('')}</tr>`)).join('') : `<tr><td colspan="${n}" class="tk-vacio">${esc(c.vacio || 'Sin información con esos parámetros.')}</td></tr>`}</tbody></table>
      ${gs.length && c.filas.length ? `<section class="pr-graficas"><h3><i class="ti ti-chart-bar" aria-hidden="true"></i> Gráficas</h3>${gs.join('')}</section>` : ''}</div>`;
  }
  function exportar(c, formato, graficas = true) {
    if (!c || !c.filas.length) return window.FIN.aviso('No hay información con esos parámetros');
    const gs = graficas ? (c.graficas || []).filter(Boolean) : [];
    const s = { ...c, filas: c.filas.map((r) => ({ ...r, valores: r.valores.map((v) => (typeof v === 'string' && v.startsWith('¤') ? v.slice(1) : v)) })) };
    if (formato === 'PDF') return window.CUENTAS_XLSX.pdf({ ...s, graficas: gs.join('') });
    Promise.all(gs.map((g) => G().png(g))).then((imagenes) => window.REPORTE_XLSX.generar({ ...s, imagenes })).catch((e) => window.FIN.aviso(e.message || 'No se pudo generar el Excel'));
  }

  // ---------- Detalle de los valores: póliza, exportación, recibo y sus listas ----------
  const dcol = (t, tipo) => window.DETALLE.col(t, tipo);
  const deTabla = async (t, k, id, orden) => { const { data, error } = await window.UI.todo(window.FIN.sb.from(t).select('*').eq(k, id).order(orden).order('id')); if (error) throw error; return data || []; };
  const elDoc = async (t, id) => { const { data, error } = await window.FIN.sb.from(t).select('*').eq('id', id).maybeSingle(); if (error) throw error; if (!data) throw new Error('El documento ya no existe o tu usuario no puede verlo.'); return data; };
  // Partida contable generada para el documento (Integración contable), si la tiene.
  async function secPartida(loc, origen, id) {
    const { data } = await window.FIN.sb.from('partidas_generadas').select('id, partidas!inner(id, numero, anio, mes, descripcion, estado)').eq('localidad_id', loc).eq('origen', origen).eq('referencia_id', id).eq('partidas.estado', 'VIGENTE');
    return { titulo: 'Póliza contable', columnas: [dcol('Partida'), dcol('Descripción')], filas: (data || []).map((g) => ({ valores: [window.DETALLE.nPartida(g.partidas), g.partidas.descripcion || ''], det: window.DETALLE.doc.partida(g.partidas.id) })) };
  }
  const secGastos = (gs) => { const alC = gs.filter((g) => g.al_costo !== false), no = gs.filter((g) => g.al_costo === false);
    return { titulo: 'Gastos', columnas: [dcol('Fecha'), dcol('Tipo'), dcol('Proveedor'), dcol('Documento'), dcol('Monto Q', 'monto'), ...(no.length ? [dcol('No va al costo Q', 'monto')] : [])], total: true,
      filas: [...alC, ...no].map((g) => ({ valores: [fmt.fechaDia(g.fecha), g.tipo, g.proveedor || '', g.documento || '', g.al_costo === false ? '' : r2(g.monto_q), ...(no.length ? [g.al_costo === false ? r2(g.monto_q) : ''] : [])] })) }; };
  const secLineasPol = (ls) => ({ titulo: 'Mercadería', columnas: [dcol('Producto'), dcol('Cantidad', 'numero'), dcol('FOB Q', 'monto'), dcol('Flete y seguro Q', 'monto'), dcol('CIF Q', 'monto'), dcol('DAI Q', 'monto'), dcol('Gastos Q', 'monto'), dcol('Costo Q', 'monto'), dcol('IVA Q', 'monto')], total: true,
    filas: ls.map((l) => ({ valores: [l.descripcion || '', num(l.cantidad), r2(l.fob_q), r2(num(l.flete_q) + num(l.seguro_q)), r2(l.cif_q), r2(l.dai_q), r2(l.gastos_q), r2(l.costo_total_q), r2(l.iva_q)] })) });
  const secRecibos = (rs) => ({ titulo: 'Recibos de gastos', columnas: [dcol('Recibo'), dcol('Fecha'), dcol('Proveedor'), dcol('Estado'), dcol('Valor Q', 'monto')], total: true,
    filas: rs.map((r) => ({ valores: [String(r.numero), fmt.fechaDia(String(r.fecha).slice(0, 10)), r.proveedor_nombre || '', r.estado, r2(r.total)], det: detRecibo(r) })) });
  const detRecibo = (r) => async () => ({ titulo: `Recibo No. ${r.numero}`, sub: [r.proveedor_nombre, r.forma_pago, r.referencia_pago, r.estado].filter(Boolean).join(' · '), columnas: [dcol('Tipo de gasto'), dcol('Detalle'), dcol('Al costo'), dcol('Monto Q', 'monto')], total: true,
    filas: (await deTabla('com_recibo_lineas', 'recibo_id', r.id, 'linea')).map((l) => ({ valores: [l.tipo, l.descripcion || '', l.al_costo ? 'Sí' : 'No', r2(l.monto)] })) });
  const detPoliza = (id) => async () => {
    const p = await elDoc('com_polizas', id), [ls, gs, rs, pa] = await Promise.all([deTabla('com_poliza_lineas', 'poliza_id', id, 'linea'), deTabla('com_gastos', 'poliza_id', id, 'id'), deTabla('com_recibos', 'poliza_id', id, 'numero').catch(() => []), secPartida(p.localidad_id, 'IMPORTACIÓN', id)]);
    return { titulo: `Póliza de importación No. ${p.numero}`, sub: [fmt.fechaDia(p.fecha), p.duca && `DUCA ${p.duca}`, p.proveedor_nombre, p.estado, `Costo ${q(p.costo_total_q)}`].filter(Boolean).join(' · '),
      secciones: [secLineasPol(ls), secGastos(gs), secRecibos(rs.filter((r) => r.estado !== 'ANULADO')), pa].filter((s) => s.filas.length) };
  };
  const detPolizas = (titulo, ps, sub = '') => (ps.length ? () => ({ titulo, sub, columnas: [dcol('Póliza'), dcol('Fecha'), dcol('Proveedor'), dcol('Estado'), dcol('CIF Q', 'monto'), dcol('DAI Q', 'monto'), dcol('IVA Q', 'monto'), dcol('Gastos Q', 'monto'), dcol('Costo Q', 'monto')], total: true,
    filas: ps.map((p) => ({ valores: [String(p.numero), fmt.fechaDia(p.fecha), p.proveedor_nombre || '', p.estado, r2(p.cif_q), r2(p.dai_q), r2(p.iva_q), r2(p.gastos_q), r2(p.costo_total_q)], det: detPoliza(p.id) })) }) : null);
  // Costo de un producto de la póliza: sus componentes.
  const detLineaPol = (l) => () => ({ titulo: l.descripcion, sub: `${num(l.cantidad).toLocaleString('es-GT')} × ${num(l.costo_unitario_q).toLocaleString('es-GT', { maximumFractionDigits: 4 })}`, columnas: [dcol('Concepto'), dcol('Monto Q', 'monto')], total: true, nota: 'El flete, el seguro y los gastos son la parte que le toca a este producto en el prorrateo de la póliza.',
    filas: [['Valor FOB', l.fob_q], ['Flete', l.flete_q], ['Seguro', l.seguro_q], ['DAI', l.dai_q], ['Gastos locales', l.gastos_q]].filter((x) => num(x[1])).map(([t, v]) => ({ valores: [t, r2(v)], det: detPoliza(l.poliza_id) })) });
  const detExportacion = (id) => async () => {
    const x = await elDoc('com_exportaciones', id), [ls, gs, cs, pa] = await Promise.all([deTabla('com_exportacion_lineas', 'exportacion_id', id, 'linea'), deTabla('com_exportacion_gastos', 'exportacion_id', id, 'id'), deTabla('com_exportacion_cobros', 'exportacion_id', id, 'fecha').catch(() => []), secPartida(x.localidad_id, 'EXPORTACIÓN', id)]);
    const tc = num(x.tipo_cambio) || 1, valor = [['Valor FOB', x.valor_fob], ['Flete', x.flete], ['Seguro', x.seguro]].filter((v) => num(v[1]));
    return { titulo: `Exportación No. ${x.numero}`, sub: [fmt.fechaDia(x.fecha), x.duca && `DUCA ${x.duca}`, x.cliente_nombre, x.pais_destino, x.estado].filter(Boolean).join(' · '),
      secciones: [{ titulo: 'Valor exportado', columnas: [dcol('Concepto'), dcol('Valor en su moneda', 'monto'), dcol('Valor Q', 'monto')], filas: valor.map(([t, v]) => ({ valores: [t, r2(v), r2(num(v) * tc)] })), total: ['Total', r2(x.valor_total), r2(x.valor_q)] },
        { titulo: 'Mercadería', columnas: [dcol('Producto'), dcol('Cantidad', 'numero'), dcol('Valor en su moneda', 'monto'), dcol('Costo Q', 'monto')], total: true, filas: ls.map((l) => ({ valores: [l.descripcion || '', num(l.cantidad), r2(l.valor), r2(l.costo_q)] })) },
        secGastos(gs), { titulo: 'Cobros', columnas: [dcol('Fecha'), dcol('Forma de pago'), dcol('Referencia'), dcol('Valor en su moneda', 'monto'), dcol('Monto Q', 'monto')], total: true, filas: cs.map((c) => ({ valores: [fmt.fechaDia(c.fecha), c.forma_pago, [c.banco, c.referencia].filter(Boolean).join(' · '), r2(c.monto), r2(c.monto_q)] })) }, pa].filter((s) => s.filas.length) };
  };
  const detExportaciones = (titulo, xs, sub = '') => (xs.length ? () => ({ titulo, sub, columnas: [dcol('Exportación'), dcol('Fecha'), dcol('Cliente'), dcol('Destino'), dcol('Valor FOB (moneda)', 'monto'), dcol('Valor Q', 'monto'), dcol('Costo Q', 'monto')], total: true,
    filas: xs.map((x) => ({ valores: [String(x.numero), fmt.fechaDia(x.fecha), x.cliente_nombre || '', x.pais_destino || '', r2(x.valor_fob), r2(x.valor_q), r2(x.costo_q)], det: detExportacion(x.id) })) }) : null);

  // ---------- Base: catálogos de la empresa ----------
  async function baseComercio(ctx) {
    const { sb } = ctx, loc = ctx.sel.loc;
    const [ad, inc, ag, pa, tr, pr, bo, pv, pm] = await Promise.all([
      sb.from('com_aduanas').select('*').order('codigo'), sb.from('com_incoterms').select('*').order('grupo').order('codigo'),
      sb.from('com_agentes').select('*').eq('localidad_id', loc).order('codigo'), sb.from('com_partidas').select('*').eq('localidad_id', loc).order('codigo'),
      sb.from('com_transportistas').select('*').eq('localidad_id', loc).order('codigo'),
      leerTodo(() => sb.from('productos').select('id, codigo, codigo_producto, codigo_barras, nombre').eq('localidad_id', loc).order('nombre')),
      sb.from('bodegas').select('id, codigo, nombre').eq('localidad_id', loc).order('codigo'),
      leerTodo(() => sb.from('proveedores').select('id, codigo, nombre_comercial, nacional').eq('localidad_id', loc).order('nombre_comercial')),
      sb.from('com_parametros').select('*').eq('localidad_id', loc).maybeSingle()]);
    if (ad.error) throw ad.error;
    if (!(pa.data || []).length) { await sb.rpc('com_asegurar_catalogos', { p_localidad: loc }); pa.data = (await sb.from('com_partidas').select('*').eq('localidad_id', loc).order('codigo')).data; }
    return { aduanas: ad.data || [], incoterms: inc.data || [], agentes: ag.data || [], partidas: pa.data || [], transportistas: tr.data || [], productos: pr, bodegas: bo.data || [], proveedores: pv, parametros: pm.error ? null : pm.data || null, falta519: !!pm.error };
  }
  const etqProd = (p) => `${p.nombre} — ${p.codigo_producto || p.codigo}`;
  // Asociación automática: el producto del inventario cuyo código aparece en la descripción, o cuyo nombre coincide
  // (todas o casi todas sus palabras están en la descripción de la DUCA). Solo si hay un único mejor candidato.
  // La usan el ingreso a bodega de Pólizas y la Integración con inventarios.
  const normTxt = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const VACIAS = new Set(['DE', 'DEL', 'LA', 'EL', 'LOS', 'LAS', 'CON', 'PARA', 'POR', 'Y', 'EN', 'A', 'AL', 'SIN', 'UN', 'UNA']);
  const palabras = (t) => normTxt(t).split(' ').filter((w) => w && !VACIAS.has(w));
  function productoAutoDe(desc, productos) {
    const d = normTxt(desc); if (!d) return null;
    const dw = new Set(palabras(desc));
    const cand = (productos || []).map((p) => {
      const n = normTxt(p.nombre), c = normTxt(p.codigo_producto);
      if (n && n === d) return { p, s: 3 };
      if (c && c.length >= 4 && ` ${d} `.includes(` ${c} `)) return { p, s: 2.5 };
      const pw = palabras(p.nombre); if (pw.length < 2) return { p, s: 0 };
      const hit = pw.filter((w) => dw.has(w)).length, f = hit / pw.length;
      return { p, s: f >= 0.75 ? f + Math.min(hit, 12) / 100 : 0 };
    }).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
    if (!cand.length || (cand[1] && cand[1].s === cand[0].s)) return null;
    return cand[0].p;
  }

  // ---------- Costeo ----------
  // Reparte un total entre las líneas según su participación, al centavo: los centavos que sobran del redondeo
  // van a las líneas con mayor fracción, así la suma de las líneas es exactamente el total.
  function repartir(total, partes) {
    const cents = Math.round((Number(total) || 0) * 100), crudo = partes.map((s) => s * cents), piso = crudo.map(Math.floor);
    let resto = cents - sum(piso);
    crudo.map((c, i) => [c - piso[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (resto > 0) { piso[i] += 1; resto -= 1; } });
    return piso.map((c) => c / 100);
  }
  // Participación de cada línea en el prorrateo de la póliza (valor FOB, peso o cantidad).
  function participacion(p, lineas) {
    const base = (l) => (p.metodo_prorrateo === 'PESO' ? num(l.peso) : p.metodo_prorrateo === 'CANTIDAD' ? num(l.cantidad) : num(l.fob_moneda));
    const bs = lineas.map(base), tb = sum(bs);
    return { bases: bs, partes: tb ? bs.map((b) => b / tb) : lineas.map(() => 1 / (lineas.length || 1)) };
  }
  function costear(p, lineas, gastos, B) {
    const k = num(p.tipo_cambio) || 1;
    const { partes } = participacion(p, lineas);
        const fleteL = repartir(num(p.flete_moneda) * k, partes), seguroL = repartir(num(p.seguro_moneda) * k, partes), gastosA = gastos.filter((g) => g.al_costo).map((g) => repartir(num(g.monto_q), partes)).reduce((t, v) => t.map((x, i) => Math.round((x + v[i]) * 100) / 100), partes.map(() => 0));
    const ls = lineas.map((l, i) => {
      const pa = B.partidas.find((x) => x.id === l.partida_id);
      const fob = r2(num(l.fob_moneda) * k), flete = fleteL[i], seguro = seguroL[i], cif = r2(fob + flete + seguro);
      const daiPct = num(pa?.dai), dai = r2(cif * daiPct / 100), iva = r2((cif + dai) * (pa ? num(pa.iva) : 12) / 100), gastosL = gastosA[i], costo = r2(cif + dai + gastosL);
      return { id: l.id, fob_q: r2(fob), flete_q: r2(flete), seguro_q: r2(seguro), cif_q: r2(cif), dai_pct: daiPct, dai_q: r2(dai), iva_q: r2(iva), gastos_q: r2(gastosL), costo_total_q: r2(costo), costo_unitario_q: r4(costo / (num(l.cantidad) || 1)) };
    });
    const S = (key) => r2(sum(ls.map((x) => x[key])));
    return { lineas: ls, tot: { fob_q: S('fob_q'), flete_q: S('flete_q'), seguro_q: S('seguro_q'), cif_q: S('cif_q'), dai_q: S('dai_q'), iva_q: S('iva_q'), gastos_q: S('gastos_q'), costo_total_q: S('costo_total_q'), iva_gastos: r2(sum(gastos.map((g) => g.iva_q))) } };
  }

  // ===================== Catálogos =====================
  function lista(cont, op) {
    const ctx = montar(cont, { titulo: op.titulo, icono: op.icono, clase: 'bk-movimientos bm-solo cx-rep pf-cat', grupo: 'Import. y export. · Catálogos' });
    const { sb } = ctx;
    let filas = [];
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (op.porEmpresa && !ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', op.icono); return; }
      ctx.filtros('', `${ctx.admin && op.nuevo ? '<button type="button" class="boton primario-sm" data-accion="nuevo"><i class="ti ti-plus" aria-hidden="true"></i> Nuevo</button>' : ''}${ctx.admin && op.omision ? '<button type="button" class="boton secundario-sm" data-accion="omision"><i class="ti ti-wand" aria-hidden="true"></i> Cargar partidas frecuentes</button>' : ''}${botonesExp}`);
      let qy = sb.from(op.tabla).select('*'); if (op.porEmpresa) qy = qy.eq('localidad_id', ctx.sel.loc);
      const { data, error } = await qy.order(op.orden || 'codigo');
      if (error) return faltaScript(ctx, error, op.script);
      filas = data || []; pintar();
    }
    function pintar() {
      const ed = ctx.admin && !op.soloLectura;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> ${op.ayuda}</p><div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr>${op.campos.map((c) => `<th>${c.titulo}</th>`).join('')}${ed ? '<th></th>' : ''}</tr></thead>
        <tbody>${filas.map((f) => `<tr data-id="${f.id ?? f.codigo}">${op.campos.map((c) => `<td>${!ed || c.ro ? esc(c.tipo === 'check' ? (f[c.k] ? 'Sí' : 'No') : String(f[c.k] ?? '')) : c.opciones ? `<select data-c="${c.k}">${c.opciones.map((o) => `<option ${f[c.k] === o ? 'selected' : ''}>${o}</option>`).join('')}</select>` : c.tipo === 'check' ? `<input type="checkbox" data-c="${c.k}" ${f[c.k] ? 'checked' : ''}>` : `<input data-c="${c.k}" value="${esc(String(f[c.k] ?? ''))}" ${c.tipo === 'numero' ? 'type="number" step="any"' : ''}>`}</td>`).join('')}${ed ? '<td><button type="button" class="icono-boton rp-peligro" data-quitar title="Quitar"><i class="ti ti-trash" aria-hidden="true"></i></button></td>' : ''}</tr>`).join('') || `<tr><td colspan="${op.campos.length + 1}" class="tk-vacio">Sin registros.</td></tr>`}</tbody></table></div></div>`;
    }
    const cfg = () => ({ titulo: op.titulo, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: op.titulo.slice(0, 30), archivo: op.tabla, parametros: op.porEmpresa ? [`Empresa: ${empresaDe(ctx)}`] : [], columnas: op.campos.map((c) => col(c.titulo, 'texto', c.ancho || 18)), filas: filas.map((f) => ({ valores: op.campos.map((c) => (c.tipo === 'check' ? (f[c.k] ? 'Sí' : 'No') : String(f[c.k] ?? ''))) })) });
    cont.addEventListener('change', async (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar();
      const tr = e.target.closest('tr[data-id]'); const k = e.target.dataset.c; if (!tr || !k) return;
      const c = op.campos.find((x) => x.k === k);
      const v = c.tipo === 'check' ? e.target.checked : c.tipo === 'numero' ? num(e.target.value) : (c.mayus === false ? e.target.value.trim() : e.target.value.trim().toUpperCase());
      const { error } = await sb.from(op.tabla).update({ [k]: v }).eq(op.clave || 'id', op.clave ? tr.dataset.id : Number(tr.dataset.id));
      if (error) { window.FIN.aviso(window.UI.traducirError(error)); cargar(); }
    });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'nuevo') { const { error } = await sb.from(op.tabla).insert({ ...(op.porEmpresa ? { organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc } : {}), ...op.nuevo(filas) }); if (error) return window.FIN.aviso(window.UI.traducirError(error)); return cargar(); }
      if (a === 'omision') { await sb.rpc('com_asegurar_catalogos', { p_localidad: ctx.sel.loc }); return cargar(); }
      if (e.target.closest('[data-quitar]')) { if (!confirm('¿Quitar el registro?')) return; const tr = e.target.closest('tr'); const { error } = await sb.from(op.tabla).delete().eq(op.clave || 'id', op.clave ? tr.dataset.id : Number(tr.dataset.id)); if (error) return window.FIN.aviso(/foreign|referen/i.test(error.message) ? 'Está en uso: márcalo inactivo' : window.UI.traducirError(error)); cargar(); }
    });
    iniciar();
  }
  const sig = (f) => Math.max(0, ...f.map((x) => Number(x.codigo) || 0)) + 1;
  window.PANTALLAS['com-agentes'] = (cont) => lista(cont, { titulo: 'Agentes aduanales', icono: 'ti-id', tabla: 'com_agentes', porEmpresa: true, ayuda: 'Agentes aduanales autorizados por la SAT con su licencia y honorario de referencia.', campos: [{ k: 'codigo', titulo: 'Código', tipo: 'numero', ancho: 8 }, { k: 'nombre', titulo: 'Nombre', ancho: 34 }, { k: 'nit', titulo: 'NIT' }, { k: 'licencia', titulo: 'Licencia' }, { k: 'telefono', titulo: 'Teléfono' }, { k: 'correo', titulo: 'Correo', ancho: 26 }, { k: 'honorario_pct', titulo: 'Honorario %', tipo: 'numero' }, { k: 'activo', titulo: 'Activo', tipo: 'check' }], nuevo: (f) => ({ codigo: sig(f), nombre: 'NUEVO AGENTE' }) });
  window.PANTALLAS['com-aduanas'] = (cont) => lista(cont, { titulo: 'Aduanas', icono: 'ti-building-community', tabla: 'com_aduanas', soloLectura: false, clave: 'id', ayuda: 'Aduanas de Guatemala por tipo (marítimas, terrestres, aérea, express e internas).', campos: [{ k: 'codigo', titulo: 'Código', ro: true, ancho: 8 }, { k: 'nombre', titulo: 'Nombre', ancho: 36 }, { k: 'tipo', titulo: 'Tipo', opciones: ['MARÍTIMA', 'TERRESTRE', 'AÉREA', 'EXPRESS', 'INTERNA'] }, { k: 'ubicacion', titulo: 'Ubicación' }, { k: 'activo', titulo: 'Activa', tipo: 'check' }] });
  window.PANTALLAS['com-incoterms'] = (cont) => lista(cont, { titulo: 'Incoterms 2020', icono: 'ti-world-share', tabla: 'com_incoterms', soloLectura: true, orden: 'grupo', ayuda: 'Términos de comercio internacional: definen quién paga el flete y el seguro y, por tanto, qué se suma al valor FOB para el CIF.', campos: [{ k: 'codigo', titulo: 'Código', ancho: 8 }, { k: 'nombre', titulo: 'Nombre', ancho: 30 }, { k: 'grupo', titulo: 'Grupo', ancho: 6 }, { k: 'flete_comprador', titulo: 'Flete del comprador', tipo: 'check' }, { k: 'seguro_comprador', titulo: 'Seguro del comprador', tipo: 'check' }, { k: 'descripcion', titulo: 'Descripción', ancho: 50 }] });
  window.PANTALLAS['com-partidas'] = (cont) => lista(cont, { titulo: 'Partidas arancelarias', icono: 'ti-barcode', tabla: 'com_partidas', porEmpresa: true, omision: true, ayuda: 'Partidas del Sistema Arancelario Centroamericano (SAC) con su DAI y su IVA. Verifica las tasas vigentes en el arancel publicado por la SAT.', campos: [{ k: 'codigo', titulo: 'Partida SAC', ancho: 14 }, { k: 'descripcion', titulo: 'Descripción', ancho: 44 }, { k: 'dai', titulo: 'DAI %', tipo: 'numero', ancho: 8 }, { k: 'iva', titulo: 'IVA %', tipo: 'numero', ancho: 8 }, { k: 'observaciones', titulo: 'Observaciones', ancho: 30 }, { k: 'activo', titulo: 'Activa', tipo: 'check' }], nuevo: (f) => ({ codigo: `0000.00.${String(f.length + 1).padStart(2, '0')}`, descripcion: 'NUEVA PARTIDA' }) });
  window.PANTALLAS['com-tipos-documento'] = (cont) => lista(cont, { titulo: 'Tipos de documento', icono: 'ti-files', tabla: 'com_tipos_documento', script: '458 (tipos de documento)', nuevo: (f) => ({ codigo: sig(f), operacion: 'IMPORTACIÓN', nombre: 'Nuevo tipo de documento' }), ayuda: 'Tipos de documento de comercio exterior clasificados por operación. Son la lista de valores de los documentos adjuntos: los de Importación (y Ambas) en la póliza de importación, y los de Exportación (y Ambas) en la exportación. Marca inactivo el que ya no se use.', campos: [{ k: 'codigo', titulo: 'Código', tipo: 'numero', ancho: 8 }, { k: 'operacion', titulo: 'Operación', opciones: ['IMPORTACIÓN', 'EXPORTACIÓN', 'AMBAS'], ancho: 14 }, { k: 'nombre', titulo: 'Tipo de documento', ancho: 44, mayus: false }, { k: 'activo', titulo: 'Activo', tipo: 'check', ancho: 8 }] });
  window.PANTALLAS['com-transportistas'] = (cont) => lista(cont, { titulo: 'Navieras y transportistas', icono: 'ti-ship', tabla: 'com_transportistas', porEmpresa: true, ayuda: 'Navieras, aerolíneas, transportistas terrestres y couriers.', campos: [{ k: 'codigo', titulo: 'Código', tipo: 'numero', ancho: 8 }, { k: 'nombre', titulo: 'Nombre', ancho: 34 }, { k: 'tipo', titulo: 'Tipo', opciones: ['NAVIERA', 'AÉREA', 'TERRESTRE', 'COURIER'] }, { k: 'contacto', titulo: 'Contacto' }, { k: 'telefono', titulo: 'Teléfono' }, { k: 'correo', titulo: 'Correo', ancho: 26 }, { k: 'activo', titulo: 'Activo', tipo: 'check' }], nuevo: (f) => ({ codigo: sig(f), nombre: 'NUEVO TRANSPORTISTA' }) });

  // ===================== Documentos adjuntos (pólizas y exportaciones) =====================
  // Numeral, tipo de documento del catálogo com_tipos_documento (script 458) y PDF en el bucket privado de la DUCA.
  const ADJ_BUCKET = 'comercio-exterior';
  function adjuntosDoc({ ctx, cont, tabla, fk, operacion, carpeta, registro, recargar, script }) {
    const { sb } = ctx;
    let filas = [], tipos = [], falta = false, sinTipos = false, cambiar = null;
    const yo = () => String(window.FIN.perfil?.()?.usuario || window.FIN.perfil?.()?.nombre || '').toUpperCase() || null;
    const dia = (d) => { if (!d) return '—'; const x = new Date(d), p2 = (n) => String(n).padStart(2, '0'); return fmt.fechaDia(`${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}`); };
    const msgFalta = `Falta ejecutar en Supabase el script ${script} (documentos adjuntos).`;
    const err = (e) => { const t = e?.message || ''; return new RegExp(tabla).test(t) ? msgFalta : /com_tipos_documento|tipo_documento_id/.test(t) ? 'Falta ejecutar en Supabase el script 458 (tipos de documento).' : window.UI.traducirError(e); };
    const pdfMal = (file) => (!file ? 'Elige el PDF del documento' : file.type !== 'application/pdf' && !/\.pdf$/i.test(file.name) ? 'El documento debe ser un PDF' : file.size > 15728640 ? 'El PDF pasa de 15 MB' : '');
    async function cargar() {
      const r = registro(); if (!r) { filas = []; return; }
      const [a, t] = await Promise.all([sb.from(tabla).select('*').eq(fk, r.id).order('numero'), sb.from('com_tipos_documento').select('*').in('operacion', [operacion, 'AMBAS']).order('codigo')]);
      filas = a.data || []; falta = !!a.error; tipos = t.data || []; sinTipos = !!t.error;
    }
    const tipoDe = (id) => tipos.find((x) => x.id === id);
    function selTipo(a, cls) {
      const ops = tipos.filter((t) => t.activo || t.id === a?.tipo_documento_id);
      const ini = !a ? '<option value="">— Detectar automáticamente —</option>' : !a.tipo_documento_id ? `<option value="" selected>⚠ Pendiente de tipo · ${esc(a.descripcion)}</option>` : '';
      return `<select name="tipo" class="${cls}" aria-label="Tipo de documento">${ini}${ops.map((t) => `<option value="${t.id}" ${a?.tipo_documento_id === t.id ? 'selected' : ''}>${esc(t.nombre)}</option>`).join('')}</select>`;
    }
    function vista() {
      if (falta) return `<p class="pr-guia pc-rojo"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${msgFalta}</p>`;
      const ed = ctx.admin, sig = filas.reduce((m, a) => Math.max(m, a.numero), 0) + 1;
      const celTipo = (a) => (!ed ? esc(tipoDe(a.tipo_documento_id)?.nombre || a.descripcion) : sinTipos ? `<input class="cxa-edit cxa-txt" name="descripcion" value="${esc(a.descripcion)}" aria-label="Descripción del documento">` : selTipo(a, 'cxa-edit cxa-txt'));
      const rows = filas.map((a) => `<tr data-a="${a.id}" class="${!sinTipos && !a.tipo_documento_id ? 'cxa-pend' : ''}"><td class="cxa-n">${ed ? `<input type="number" min="1" class="cxa-edit cxa-num" name="numero" value="${a.numero}" aria-label="Numeral">` : a.numero}</td>
        <td>${celTipo(a)}</td>
        <td>${a.pdf_ruta ? `<span class="du-archivo cxa-pdf"><i class="ti ti-file-type-pdf" aria-hidden="true"></i><span><b title="${esc(a.pdf_nombre || '')}">${esc(a.pdf_nombre || 'documento.pdf')}</b><small>${a.pdf_tamano ? `${Math.max(1, Math.round(a.pdf_tamano / 1024))} KB · ` : ''}${esc(a.pdf_subido_por || '—')} · ${dia(a.pdf_subido_en)}</small></span></span>` : '<span class="du-nota">Sin PDF</span>'}</td>
        <td class="cxa-acc">${a.pdf_ruta ? '<button type="button" class="boton secundario-sm" data-adj="ver"><i class="ti ti-eye" aria-hidden="true"></i> Ver</button>' : ''}${ed ? `<button type="button" class="boton secundario-sm" data-adj="cambiar" title="${a.pdf_ruta ? 'Reemplazar el PDF' : 'Adjuntar el PDF'}" aria-label="${a.pdf_ruta ? 'Reemplazar el PDF' : 'Adjuntar el PDF'}"><i class="ti ${a.pdf_ruta ? 'ti-refresh' : 'ti-paperclip'}" aria-hidden="true"></i></button><button type="button" class="boton secundario-sm rp-peligro" data-adj="quitar" title="Quitar el documento" aria-label="Quitar el documento"><i class="ti ti-trash" aria-hidden="true"></i></button>` : ''}</td></tr>`).join('');
      const cat = ctx.admin ? '<a class="cxa-cat" href="#/comercio/com-tipos-documento" title="Catálogo de tipos de documento"><i class="ti ti-settings" aria-hidden="true"></i> catálogo</a>' : '';
      const campoTipo = sinTipos ? '<input name="descripcion" placeholder="Descripción del documento" autocomplete="off">' : selTipo(null, '');
      const guia = sinTipos ? '<p class="pr-guia cxa-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Ejecuta en Supabase el script 458 para elegir el tipo de documento del catálogo.</p>'
        : filas.some((a) => !a.tipo_documento_id) && ed ? `<p class="pr-guia cxa-guia cxa-pend-g"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${filas.filter((a) => !a.tipo_documento_id).length} documento(s) pendiente(s) de tipo: elígelo en la lista o detéctalo de nuevo después de actualizar el catálogo. <button type="button" class="boton secundario-sm" data-adj=\"detectar\"><i class="ti ti-wand" aria-hidden="true"></i> Detectar tipo</button></p>`
        : !tipos.some((t) => t.activo) ? `<p class="pr-guia cxa-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> No hay tipos de documento de ${operacion.toLowerCase()}: agrégalos en Catálogos › Tipos de documento.</p>` : '';
      return `${ed ? `${guia}<label class="cg-drop cxa-drop" title="Uno o varios PDF (máx. 15 MB c/u). Se numeran en orden y el tipo de cada documento se detecta por su nombre y su contenido; si no se reconoce queda pendiente de tipo para elegirlo en la lista."><input type="file" accept="application/pdf" multiple data-adj-varios hidden><i class="ti ti-cloud-upload" aria-hidden="true"></i><span><b>Arrastra aquí los documentos de la póliza</b><small>PDF, uno o varios: se numeran solos y se detecta su tipo.${cat ? ` · ${cat}` : ''}</small></span><span class="boton secundario-sm"><i class="ti ti-paperclip" aria-hidden="true"></i> Elegir archivos</span></label>` : ''}
        <div class="du-tabla cxa-tabla"><table><thead><tr><th>No.</th><th>Tipo de documento</th><th>Adjunto PDF</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="4" class="tk-vacio">Sin documentos adjuntos.${ed ? ' Arrastra aquí uno o varios PDF.' : ''}</td></tr>`}</tbody></table></div>
        <input type="file" accept="application/pdf" data-adj-archivo hidden>`;
    }
    async function subir(file) {
      const ruta = `${ctx.sel.loc}/${carpeta}-${registro().id}/adjunto-${Date.now()}.pdf`;
      const up = await sb.storage.from(ADJ_BUCKET).upload(ruta, file, { contentType: 'application/pdf', upsert: false }); if (up.error) throw up.error;
      return { pdf_ruta: ruta, pdf_nombre: file.name, pdf_tamano: file.size, pdf_subido_por: yo(), pdf_subido_en: new Date().toISOString() };
    }
    // ---------- Tipo de documento inteligente: por el nombre del archivo y el texto del PDF contra el catálogo ----------
    // Cada palabra del tipo (con sus sinónimos) cuenta si aparece en el nombre del archivo (1) o en el texto (0.6).
    // Se asigna solo si el mejor tipo cubre al menos 2/3 de sus palabras y se distingue del segundo; si no, queda pendiente.
    const SIN = { DUCA: ['DUCA'], DVA: ['DVA', 'DECLARACION DEL VALOR', 'DECLARACION DE VALOR', 'VALOR EN ADUANA'], FACTURA: ['FACTURA', 'DTE', 'INVOICE', 'FEL'],
      EMPAQUE: ['EMPAQUE', 'PACKING'], CONOCIMIENTO: ['CONOCIMIENTO', 'BILL OF LADING', 'BL'], EMBARQUE: ['EMBARQUE', 'LADING', 'BL', 'GUIA AEREA', 'AWB'],
      GUIA: ['GUIA', 'AWB', 'WAYBILL'], ORIGEN: ['ORIGEN', 'ORIGIN'], CONSTANCIA: ['CONSTANCIA', 'COMPROBANTE', 'BOLETA'], PAGOS: ['PAGO', 'PAGOS', 'PAGADO', 'BANCO'],
      ADUANALES: ['ADUANAL', 'ADUANALES', 'ADUANA'], TRAMITES: ['TRAMITE', 'TRAMITES', 'AGENTE ADUANAL', 'HONORARIOS'], COMERCIAL: ['COMERCIAL', 'COMMERCIAL'],
      FITOSANITARIO: ['FITOSANITARIO', 'PHYTOSANITARY'], RESUMIDA: ['RESUMIDA', 'RESUMEN'], DETALLADA: ['DETALLADA', 'DETALLE'], CERTIFICADO: ['CERTIFICADO', 'CERTIFICATE'],
      LISTA: ['LISTA', 'LIST'], DECLARACION: ['DECLARACION'], COMPLETA: ['COMPLETA'], EXPORTACION: ['EXPORTACION', 'EXPORT'] };
    const NADA = new Set(['DE', 'DEL', 'LA', 'EL', 'LOS', 'LAS', 'Y', 'O', 'EN', 'A', 'AL', 'POR', 'PARA', 'SIN', 'CON', 'FIRMA']);
    const nrm = (t) => ` ${String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()} `;
    const esta = (H, w) => H.includes(` ${w} `) || (w.length >= 6 && H.includes(` ${w.slice(0, w.length - 1)}`));
    function clasificar(nombre, texto) {
      const F = nrm(String(nombre || '').replace(/\.pdf$/i, '')), T = nrm(texto).slice(0, 20000), FT = F + T;
      const firma = /FIRMAD|CON FIRMA|FIRMA ELECTRONICA|FIRMA DIGITAL|CERTIFICADO DIGITAL/.test(FT), sinFirma = / SIN FIRMA /.test(FT);
      const rs = tipos.filter((t) => t.activo).map((t) => {
        const N = nrm(t.nombre), ws = N.trim().split(' ').filter((w) => w && !NADA.has(w)); if (!ws.length) return { t, s: 0 };
        let s = ws.reduce((a, w) => { const alt = SIN[w] || [w]; return a + (alt.some((x) => esta(F, x)) ? 1 : alt.some((x) => esta(T, x)) ? 0.6 : 0); }, 0) / ws.length;
        if (/ FIRMA /.test(N)) { const con = / CON FIRMA /.test(N); s += firma ? (con ? 0.3 : -0.3) : sinFirma ? (con ? -0.3 : 0.3) : 0; }
        if (/ EXPORTACION /.test(N) !== (operacion === 'EXPORTACIÓN') && t.operacion === 'AMBAS') s -= 0.1;
        return { t, s };
      }).sort((a, b) => b.s - a.s);
      const [a, b] = rs; return a && a.s >= 0.66 && (!b || a.s - b.s >= 0.15) ? a.t : null;
    }
    async function textoPdf(file) {
      try { const hs = await Promise.race([window.COM_DUCA.leerHojas(await file.arrayBuffer()), new Promise((_, no) => setTimeout(() => no(new Error('tiempo')), 15000))]);
        return hs.slice(0, 3).map((h) => h.map((i) => i.s).join(' ')).join(' '); } catch (_) { return ''; }
    }
    const detectar = async (file) => (sinTipos ? null : clasificar(file.name, await textoPdf(file)));
    // Varios PDF a la vez (elegidos o arrastrados): numerales seguidos y tipo detectado; los que no se reconocen quedan pendientes.
    async function subirVarios(lista) {
      const fs = [...lista], malos = fs.filter((f) => pdfMal(f)), oks = fs.filter((f) => !pdfMal(f));
      if (!oks.length) return window.FIN.aviso(malos.length ? `${malos.length} archivo(s) no son PDF o pasan de 15 MB` : 'Elige los PDF');
      let n = filas.reduce((m, a) => Math.max(m, a.numero), 0), ok = 0, conTipo = 0;
      for (const [i, f] of oks.entries()) {
        window.FIN.aviso(`Adjuntando ${i + 1} de ${oks.length}: ${f.name}…`);
        let pdf = null;
        try {
          const tp = await detectar(f); pdf = await subir(f); n += 1;
          const r = await sb.from(tabla).insert({ [fk]: registro().id, numero: n, descripcion: tp?.nombre || f.name.replace(/\.pdf$/i, '').slice(0, 200), ...(sinTipos ? {} : { tipo_documento_id: tp?.id || null }), ...pdf });
          if (r.error) throw r.error; ok += 1; if (tp) conTipo += 1;
        } catch (er) { if (pdf) await sb.storage.from(ADJ_BUCKET).remove([pdf.pdf_ruta]); window.FIN.aviso(err(er)); break; }
      }
      const pend = ok - conTipo;
      window.FIN.aviso(`${ok} documento(s) adjuntado(s)${sinTipos ? '' : ` · ${conTipo} con tipo detectado${pend ? ` · ${pend} pendiente(s) de tipo: elígelo en la lista` : ''}`}${malos.length ? ` · ${malos.length} no son PDF o pasan de 15 MB` : ''}`);
      return recargar();
    }
    // Vuelve a detectar el tipo de los pendientes (p. ej. después de agregar tipos al catálogo).
    async function detectarPendientes() {
      const ps = filas.filter((a) => !a.tipo_documento_id && a.pdf_ruta); if (!ps.length) return;
      window.FIN.aviso(`Revisando ${ps.length} documento(s)…`); let n = 0;
      for (const a of ps) {
        try { const d = await sb.storage.from(ADJ_BUCKET).download(a.pdf_ruta); if (d.error) throw d.error;
          const tp = clasificar(a.pdf_nombre || a.descripcion, await textoPdf(d.data)); if (!tp) continue;
          const r = await sb.from(tabla).update({ tipo_documento_id: tp.id, descripcion: tp.nombre }).eq('id', a.id); if (r.error) throw r.error; n += 1;
        } catch (er) { window.FIN.aviso(err(er)); return recargar(); }
      }
      window.FIN.aviso(n ? `${n} de ${ps.length} documento(s) con tipo detectado` : 'No se reconoció el tipo: elígelo en la lista o agrega el tipo en el catálogo');
      if (n) recargar();
    }
    cont.addEventListener('dragover', (e) => { const z = e.target.closest?.('.cxa-tabla, .cxa-drop'); if (!z || !ctx.admin || !registro()) return; e.preventDefault(); z.classList.add('cxa-sobre'); });
    cont.addEventListener('dragleave', (e) => { const z = e.target.closest?.('.cxa-tabla, .cxa-drop'); if (z && !z.contains(e.relatedTarget)) z.classList.remove('cxa-sobre'); });
    cont.addEventListener('drop', (e) => { const z = e.target.closest?.('.cxa-tabla, .cxa-drop'); if (!z || !ctx.admin || !registro()) return; e.preventDefault(); z.classList.remove('cxa-sobre'); if (e.dataTransfer?.files?.length) subirVarios(e.dataTransfer.files); });
    const fila = (t) => filas.find((x) => x.id === Number(t.closest('tr[data-a]')?.dataset.a));
    return {
      cargar, vista, n: () => (falta ? null : filas.length),
      async submit(e) {
        e.preventDefault(); const el = e.target.elements, n = Math.trunc(Number(el.numero.value)), file = el.archivo.files[0];
        if (el.archivo.files.length > 1) return subirVarios(el.archivo.files);
        // Sin tipo elegido: se detecta; si no se reconoce, el documento queda pendiente de tipo.
        let tid = sinTipos ? null : Number(el.tipo.value) || null;
        if (!sinTipos && !tid && file && !pdfMal(file)) tid = (await detectar(file))?.id || null;
        const d = sinTipos ? el.descripcion.value.trim() : tipoDe(tid)?.nombre || (file ? file.name.replace(/\.pdf$/i, '').slice(0, 200) : '');
        if (!(n > 0)) return window.FIN.aviso('Indica el numeral del documento');
        if (!d) return window.FIN.aviso(sinTipos ? 'Escribe la descripción del documento' : 'Elige el PDF del documento');
        if (filas.some((a) => a.numero === n)) return window.FIN.aviso(`Ya hay un documento con el No. ${n}`);
        const m = pdfMal(file); if (m) return window.FIN.aviso(m);
        let pdf = null;
        try {
          window.FIN.aviso('Subiendo el documento…'); pdf = await subir(file);
          const r = await sb.from(tabla).insert({ [fk]: registro().id, numero: n, descripcion: d, ...(sinTipos ? {} : { tipo_documento_id: tid }), ...pdf }); if (r.error) throw r.error;
          window.FIN.aviso(`Documento No. ${n} adjuntado${!sinTipos && !tid ? ' · pendiente de tipo: elígelo en la lista' : ''}`); return recargar();
        } catch (er) { if (pdf) await sb.storage.from(ADJ_BUCKET).remove([pdf.pdf_ruta]); window.FIN.aviso(err(er)); }
      },
      async click(e) {
        if (e.target.closest('[data-adj="detectar"]')) return detectarPendientes();
        const b = e.target.closest('[data-adj]'), a = fila(b); if (!a) return;
        if (b.dataset.adj === 'ver') {
          const w = window.open('', '_blank');
          try { const r = await sb.storage.from(ADJ_BUCKET).createSignedUrl(a.pdf_ruta, 600); if (r.error) throw r.error; if (w) w.location = r.data.signedUrl; else window.open(r.data.signedUrl, '_blank'); }
          catch (er) { if (w) w.close(); window.FIN.aviso(err(er)); }
        } else if (b.dataset.adj === 'cambiar') { cambiar = a.id; cont.querySelector('[data-adj-archivo]')?.click(); }
        else if (b.dataset.adj === 'quitar') {
          if (!confirm(`¿Quitar el documento No. ${a.numero} «${a.descripcion}»? Se borra su PDF y no se puede deshacer.`)) return;
          const r = await sb.from(tabla).delete().eq('id', a.id); if (r.error) return window.FIN.aviso(err(r.error));
          if (a.pdf_ruta) await sb.storage.from(ADJ_BUCKET).remove([a.pdf_ruta]);
          window.FIN.aviso('Documento quitado'); return recargar();
        }
      },
      change(e) {
        const t = e.target;
        if (t.matches('[data-adj-varios]')) { const fs = [...t.files]; t.value = ''; if (fs.length) subirVarios(fs); return true; }
        if (t.matches('.cxa-form input[name="archivo"]')) {
          // Varios PDF: se adjuntan de una vez. Uno: se muestra y se propone su tipo en la lista.
          if (t.files.length > 1) { const fs = [...t.files]; t.value = ''; subirVarios(fs); return true; }
          const lb = t.closest('.cxa-archivo'), fl = t.files[0], kb = fl ? `${Math.max(1, Math.round(fl.size / 1024))} KB` : '';
          lb.classList.toggle('cxa-lleno', !!fl); lb.querySelector('b').textContent = fl ? fl.name : 'Elegir los PDF'; lb.querySelector('small').textContent = fl ? kb : 'o arrástralos aquí (uno o varios) · máx. 15 MB c/u';
          const sel = t.form.elements.tipo;
          if (fl && sel && !sel.value && !pdfMal(fl)) {
            lb.querySelector('small').textContent = `${kb} · detectando el tipo…`;
            detectar(fl).then((tp) => { if (t.files[0] !== fl) return; if (tp && !sel.value) sel.value = String(tp.id); lb.querySelector('small').textContent = `${kb} · ${tp ? `tipo detectado: ${tp.nombre}` : 'tipo no reconocido: elígelo o quedará pendiente'}`; });
          }
          return true;
        }
        if (t.matches('.cxa-form select, .cxa-form input')) return true;
        if (t.matches('[data-adj-archivo]')) {
          const fl = t.files[0], a = filas.find((x) => x.id === cambiar); t.value = ''; cambiar = null; if (!a || !fl) return true;
          const m = pdfMal(fl); if (m) { window.FIN.aviso(m); return true; }
          (async () => { let pdf = null; try { window.FIN.aviso('Subiendo el PDF…'); pdf = await subir(fl); const r = await sb.from(tabla).update(pdf).eq('id', a.id); if (r.error) throw r.error; if (a.pdf_ruta) await sb.storage.from(ADJ_BUCKET).remove([a.pdf_ruta]); window.FIN.aviso('PDF actualizado'); recargar(); } catch (er) { if (pdf) await sb.storage.from(ADJ_BUCKET).remove([pdf.pdf_ruta]); window.FIN.aviso(err(er)); } })();
          return true;
        }
        if (t.matches('.cxa-edit')) {
          const a = fila(t); if (!a) return true;
          let cambio;
          if (t.name === 'numero') {
            const v = Math.trunc(Number(t.value));
            if (!(v > 0) || filas.some((x) => x.id !== a.id && x.numero === v)) { window.FIN.aviso(v > 0 ? `Ya hay un documento con el No. ${v}` : 'Numeral no válido'); t.value = a.numero; return true; }
            cambio = { numero: v };
          } else if (t.name === 'tipo') {
            const tp = tipoDe(Number(t.value)); if (!tp) return true;
            cambio = { tipo_documento_id: tp.id, descripcion: tp.nombre };
          } else {
            const v = t.value.trim(); if (!v) { window.FIN.aviso('La descripción no puede quedar vacía'); t.value = a.descripcion; return true; }
            cambio = { descripcion: v };
          }
          (async () => { const r = await sb.from(tabla).update(cambio).eq('id', a.id); if (r.error) { window.FIN.aviso(err(r.error)); recargar(); } else { Object.assign(a, cambio); window.FIN.aviso('Documento actualizado'); if (cambio.numero || cambio.tipo_documento_id) recargar(); } })();
          return true;
        }
        return false;
      }
    };
  }

  // ===================== Pólizas de importación (registro y liquidación) =====================
  function polizas(cont, modo) {
    const ctx = montar(cont, { titulo: modo === 'LIQ' ? 'Costeo de importaciones' : 'Pólizas de importación', icono: modo === 'LIQ' ? 'ti-calculator' : 'ti-file-import', clase: 'bk-movimientos bm-solo cx-rep pr-rep com-pol', grupo: modo === 'LIQ' ? 'Import. y export. · Procesos · Importaciones' : 'Import. y export. · Importaciones' });
    const pv = window.PROV.usar(ctx, cont, () => { nueva = false; return cargar(0); });
    const { sb } = ctx;
    const f = { anio: new Date().getFullYear(), estado: 'TODAS' };
    let B = null, lista0 = [], actual = null, lineas = [], gastos = [], nueva = false, ingreso = null, reversa = null, recibos = null;
    // DUCA de la póliza (script 455): PDF adjunto, confirmación, contenido procesado y etapas aduaneras.
    const D = window.COM_DUCA.controlador({ ctx, cont, base: () => B, poliza: () => (nueva ? null : actual), lineas: () => lineas, recargar: (soloPintar) => (soloPintar ? pintar() : cargar()) });
    // Gastos locales con su factura (XML FEL / PDF / compras SAT): comercio_gastos_fel.js, script 514.
    const GL = window.COM_GASTOS.controlador({ ctx, cont, poliza: () => (nueva ? null : actual), gastos: () => gastos, recargar: () => { D.estado.tab = 'gastos'; return cargar(); }, costeo: (gs) => {
      const C = costear(actual, lineas, gs, B), P = participacion(actual, lineas);
      return { lineas: C.lineas, tot: C.tot, metodo: actual.metodo_prorrateo || 'VALOR', moneda: ctx.moneda(actual.moneda_id)?.iso || 'ME',
        productos: lineas.map((l, i) => ({ id: l.id, linea: l.linea, descripcion: l.descripcion, cantidad: num(l.cantidad), base: P.bases[i], parte: P.partes[i] })),
        reparto: (monto) => repartir(monto, P.partes) };
    }, recibos: () => recibos });
    const AX = adjuntosDoc({ ctx, cont, tabla: 'com_poliza_adjuntos', fk: 'poliza_id', operacion: 'IMPORTACIÓN', carpeta: 'poliza', script: '457', registro: () => (nueva ? null : actual), recargar: () => { D.estado.tab = 'adjuntos'; return cargar(); } });
    async function iniciar() {
      if (!(await ctx.cargarBase())) return;
      // Viene de Integración con inventarios › «Ingresar a bodega»: abre esa póliza con el ingreso (precios, fotos y etiquetas).
      let pid = null; try { pid = Number(sessionStorage.getItem('com-ingreso-poliza')) || null; sessionStorage.removeItem('com-ingreso-poliza'); } catch (_) { /* sin sessionStorage */ }
      if (pid && ctx.sel.loc) { const r = await sb.from('com_polizas').select('fecha').eq('id', pid).maybeSingle(); if (r.data?.fecha) { f.anio = Number(String(r.data.fecha).slice(0, 4)); f.estado = 'TODAS'; } }
      await cargar(pid || undefined);
      if (pid && actual?.id === pid && actual.estado === 'LIQUIDADA' && ctx.admin) await abrirIngreso();
    }
    async function cargar(id = actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-file-import'); return; }
      try { B = await baseComercio(ctx); } catch (e) { return faltaScript(ctx, e); }
      let qy = sb.from('com_polizas').select('*').eq('localidad_id', ctx.sel.loc).gte('fecha', `${f.anio}-01-01`).lte('fecha', `${f.anio}-12-31`).order('numero', { ascending: false });
      if (f.estado !== 'TODAS') qy = qy.eq('estado', f.estado);
      qy = pv.q(qy);
      lista0 = (await qy).data || [];
      actual = lista0.find((p) => p.id === id) || (nueva ? null : lista0[0]) || null;
      if (ingreso && actual?.id !== ingreso.poliza) ingreso = null;
      if (reversa && actual?.id !== reversa.poliza) reversa = null;
      if (actual) { const [l, g] = await Promise.all([sb.from('com_poliza_lineas').select('*').eq('poliza_id', actual.id).order('linea'), sb.from('com_gastos').select('*').eq('poliza_id', actual.id).order('id')]); lineas = l.data || []; gastos = g.data || []; } else { lineas = []; gastos = []; }
      recibos = null; if (actual) { const rc = await sb.from('com_recibos').select('id, numero, proveedor_nombre, fecha, total, estado, factura_serie, factura_numero').eq('poliza_id', actual.id).order('numero'); recibos = rc.error ? null : rc.data || []; }
      await AX.cargar();
      await D.cargar();
      ctx.filtros(`<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}" min="2000" max="2999"></label><label class="campo"><span>Estado</span><select name="estado">${['TODAS', 'REGISTRADA', 'LIQUIDADA', 'INGRESADA', 'ANULADA'].map((x) => `<option ${f.estado === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <label class="campo"><span>Póliza</span><select name="pol">${lista0.map((p) => `<option value="${p.id}" ${actual?.id === p.id ? 'selected' : ''}>No. ${p.numero} · ${esc(p.duca || 'sin DUCA')} · ${esc(p.proveedor_nombre)} · ${p.estado}</option>`).join('') || '<option value="">Sin pólizas</option>'}</select></label>`,
        `${ctx.admin && modo !== 'LIQ' ? '<button type="button" class="boton primario-sm" data-accion="nueva"><i class="ti ti-plus" aria-hidden="true"></i> Nueva póliza</button>' : ''}${botonesExp}`);
      pintar();
    }
    const opt = (lst, sel, val, txt, vacio = true) => `${vacio ? '<option value="">—</option>' : ''}${lst.map((x) => `<option value="${x[val]}" ${String(sel ?? '') === String(x[val]) ? 'selected' : ''}>${esc(txt(x))}</option>`).join('')}`;
    // Encabezado completo de la DUCA (casillas 1 a 34 y 55), compacto: etiqueta y valor en un renglón, todo a la vista.
    function encDuca(p) {
      const x = D.estado?.duca?.datos; if (!x) return '';
      const v = x.valores || {}, m2 = (n) => (Number(n) || 0).toLocaleString('es-GT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const dia = (t) => (t ? String(t).slice(0, 10).split('-').reverse().join('/') : '');
      const j = (...a) => a.filter((z) => z != null && String(z).trim() !== '').join(' · ');
      const r = (n, t, val, cls = '') => { const h = val != null && String(val).trim() !== ''; return `<div class="ed-r ${cls}"><dt><em>${n}</em>${t}</dt><dd ${h ? `title="${esc(String(val))}"` : ''}>${h ? esc(String(val)) : '<i>—</i>'}</dd></div>`; };
      const card = (t, i, filas, cls = '') => `<section class="ed-s ${cls}"><h4><i class="ti ${i}" aria-hidden="true"></i>${t}</h4><dl>${filas}</dl></section>`;
      const parte = (o, n) => `${r(`${n}.1`, 'Identificación', o?.identificacion)}${r(`${n}.2·${n}.3`, 'Tipo · país', j(o?.tipo_id, o?.pais))}${r(`${n}.4`, 'Razón social', o?.nombre, 'ed-b ed-l2')}${r(`${n}.5`, 'Domicilio fiscal', o?.domicilio, 'ed-l2')}`;
      const dec = x.declarante || {}, numero = x.numero || p.duca || '';
      return `<div class="ed-duca"><div class="ed-tit"><b><i class="ti ti-file-certificate" aria-hidden="true"></i> Encabezado de la DUCA</b><span class="cg-chip">${esc(x.tipo || p.tipo_duca || 'DUCA')}</span><span class="cg-chip">Correlativo ${esc(x.correlativo || '—')}</span>${numero ? `<span class="cg-chip">No. ${esc(numero)}</span>` : '<span class="cg-chip am">Sin número de DUCA</span>'}<small>Leído del PDF${x.hojas ? ` · ${x.hojas} hoja(s)` : ''}</small></div>
        <div class="ed-cols">
          ${card('Declaración', 'ti-id', `${r('1', 'Correlativo', x.correlativo, 'ed-b')}${r('2', 'No. de DUCA', x.numero)}${r('3', 'Aceptación', dia(x.fecha_aceptacion))}${r('14', 'Vencimiento', dia(x.fecha_vencimiento))}${r('11', 'Régimen', x.regimen)}${r('12·13', 'Modalidad · clase', j(x.modalidad, x.clase))}`)}
          ${card('Exportador / proveedor', 'ti-building-factory-2', parte(x.exportador, 4))}
          ${card('Importador / destinatario', 'ti-building-store', parte(x.importador, 5))}
          ${card('Declarante', 'ti-user-check', `${r('6.1', 'Código', dec.codigo)}${r('6.2', 'Identificación', dec.identificacion)}${r('6.3', 'Nombre', dec.nombre, 'ed-b ed-l2')}${r('6.4', 'Domicilio fiscal', dec.domicilio, 'ed-l2')}`)}
          ${card('Aduanas y países', 'ti-building-bank', `${r('7', 'Registro / tránsito', x.aduana_registro)}${r('15', 'País procedencia', x.pais_procedencia)}${r('8', 'Salida', x.aduana_salida)}${r('16', 'País exportación', x.pais_exportacion)}${r('9', 'Ingreso', x.aduana_ingreso)}${r('17', 'País destino', x.pais_destino)}${r('10', 'Destino', x.aduana_destino)}${r('18', 'Depósito / zona franca', x.deposito)}`, 'ed-2c')}
          ${card('Transporte', 'ti-ship', `${r('19', 'Transportista', j(x.transportista?.codigo, x.transportista?.nombre))}${r('20', 'Modo', x.modo_transporte)}${r('21', 'Embarque', x.lugar_embarque)}${r('22', 'Desembarque', x.lugar_desembarque)}${r('24.1', 'Unidad', x.unidad?.identificacion)}${r('24.10', 'Tipo de carga', x.unidad?.tipo_carga)}${r('24.11', 'Contenedores', x.unidad?.contenedores)}${r('23', 'Conductor', j(x.conductor?.nombre, x.conductor?.licencia))}`)}
          ${card('Valores', 'ti-coin', `${r('25', 'Transacción $', m2(v.transaccion), 'ed-n')}${r('26', 'Transporte $', m2(v.transporte), 'ed-n')}${r('27', 'Seguro $', m2(v.seguro), 'ed-n')}${r('28', 'Otros gastos $', m2(v.otros), 'ed-n')}${r('29', 'Valor en aduana $', m2(v.aduana), 'ed-n ed-b')}${r('30·31', 'Incoterm · tasa', j(v.incoterm, v.tasa))}${r('32·33', 'Peso bruto · neto', `${m2(v.peso_bruto)} · ${m2(v.peso_neto)}`, 'ed-n')}${r('34.4', 'Total tributos Q', m2(x.total_tributos), 'ed-n ed-b')}`)}
        </div>
        ${(x.facturas || []).length || x.observaciones ? `<div class="ed-pie">${(x.facturas || []).length ? `<span><em>Facturas</em> ${esc(x.facturas.map((f) => `${f.numero} (${f.incoterm})`).join(', '))}</span>` : ''}${x.observaciones ? `<span title="${esc(x.observaciones)}"><em>55</em> ${esc(x.observaciones)}</span>` : ''}</div>` : ''}
      </div>`;
    }
    // Pestaña Encabezado: la DUCA a la vista y los datos de la póliza plegables (abiertos si se pueden editar).
    function vistaEncabezado(p) {
      const duca = encDuca(p); if (!duca) return encabezado(p);
      const ed = ctx.admin && p.estado === 'REGISTRADA';
      return `${duca}<details class="ed-pol" ${ed ? 'open' : ''}><summary><i class="ti ti-forms" aria-hidden="true"></i> Datos de la póliza <small>${ed ? 'editables' : 'solo consulta · clic para ver'}</small></summary>${encabezado(p)}</details>`;
    }
    function encabezado(p) {
      const v = p || { fecha: fmt.hoy(), tipo_duca: 'DUCA-D', incoterm: 'FOB', tipo_cambio: 7.7, metodo_prorrateo: 'VALOR', moneda_id: ctx.monedas.find((m) => m.iso === 'USD')?.id };
      const ed = ctx.admin && (!p || p.estado === 'REGISTRADA'), dis = ed ? '' : 'disabled';
      const t = (k, l, x = '') => `<label class="campo ${x}"><span>${l}</span><input name="${k}" value="${esc(String(v[k] ?? ''))}" ${dis}></label>`;
      const n = (k, l, st = '0.01') => `<label class="campo"><span>${l}</span><input type="number" step="${st}" name="${k}" value="${v[k] ?? ''}" ${dis}></label>`;
      return `<form class="com-enc" novalidate><div class="sat-g">
        <label class="campo"><span>Tipo de DUCA</span><select name="tipo_duca" ${dis}>${['DUCA-D', 'DUCA-F', 'DUCA-T'].map((x) => `<option ${v.tipo_duca === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>${t('duca', 'Número de DUCA')}<label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${v.fecha || ''}" ${dis}></label><label class="campo"><span>Llegada a bodega</span><input type="date" name="fecha_llegada" value="${v.fecha_llegada || ''}" ${dis}></label>
        <label class="campo sat-ancho"><span>Proveedor del exterior *</span><input name="proveedor_nombre" list="com-prov" value="${esc(v.proveedor_nombre || '')}" ${dis}></label>${t('factura_exterior', 'Factura del exterior')}${t('pais_origen', 'País de origen')}
        <label class="campo"><span>Incoterm</span><select name="incoterm" ${dis}>${opt(B.incoterms, v.incoterm, 'codigo', (x) => `${x.codigo} · ${x.nombre}`)}</select></label><label class="campo"><span>Moneda</span><select name="moneda_id" ${dis}>${opt(ctx.monedas, v.moneda_id, 'id', (x) => `${x.iso} · ${x.nombre}`, false)}</select></label>${n('tipo_cambio', 'Tipo de cambio', '0.000001')}
        <label class="campo"><span>Aduana</span><select name="aduana_id" ${dis}>${opt(B.aduanas, v.aduana_id, 'id', (x) => `${x.codigo} · ${x.nombre}`)}</select></label><label class="campo"><span>Agente aduanal</span><select name="agente_id" ${dis}>${opt(B.agentes, v.agente_id, 'id', (x) => x.nombre)}</select></label><label class="campo"><span>Transportista</span><select name="transportista_id" ${dis}>${opt(B.transportistas, v.transportista_id, 'id', (x) => x.nombre)}</select></label>
        ${t('documento_transporte', 'BL / guía aérea / carta de porte')}${t('contenedor', 'Contenedor')}
        ${n('flete_moneda', 'Flete internacional (moneda)')}${n('seguro_moneda', 'Seguro (moneda)')}<label class="campo"><span>Prorrateo</span><select name="metodo_prorrateo" ${dis}>${[['VALOR', 'Por valor FOB'], ['PESO', 'Por peso'], ['CANTIDAD', 'Por cantidad']].map(([a, b]) => `<option value="${a}" ${v.metodo_prorrateo === a ? 'selected' : ''}>${b}</option>`).join('')}</select></label><label class="campo"><span>Bodega de ingreso</span><select name="bodega_id" ${dis}>${opt(B.bodegas, v.bodega_id, 'id', (x) => `${x.codigo} · ${x.nombre}`)}</select></label>
        ${t('observaciones', 'Observaciones', 'sat-ancho')}</div><datalist id="com-prov">${B.proveedores.map((x) => `<option value="${esc(x.nombre_comercial)}"></option>`).join('')}</datalist>
        <p class="modal-error tk-error" role="alert"></p>${ed ? `<div class="pr-nueva-acc">${p ? '' : '<button type="button" class="boton secundario-sm" data-accion="cancelar">Cancelar</button>'}<button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> ${p ? 'Guardar encabezado' : 'Crear póliza'}</button></div>` : ''}</form>`;
    }
    // ---------- Fotografía de cada producto importado (bucket privado «productos», script 523) ----------
    const FOTO_BUCKET = 'productos', fotoUrl = new Map();
    const puedeFoto = () => ctx.admin && actual && actual.estado !== 'ANULADA';
    function celdaFoto(l) {
      const ed = puedeFoto(), inp = `<input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" data-foto-l="${l.id}" hidden>`;
      if (l.foto_ruta) return `<span class="cxf"><button type="button" class="cxf-img" data-accion="foto-ver" data-foto-ver="${l.id}" title="Ver la foto en grande"><img data-foto-ruta="${esc(l.foto_ruta)}" alt="Foto de ${esc(l.descripcion)}"></button>${ed ? `<label class="cxf-mini" title="Cambiar la foto">${inp}<i class="ti ti-camera" aria-hidden="true"></i></label><button type="button" class="cxf-mini cxf-x" data-accion="foto-quitar" data-foto-q="${l.id}" title="Quitar la foto"><i class="ti ti-x" aria-hidden="true"></i></button>` : ''}</span>`;
      return ed ? `<label class="cxf cxf-vacia" title="Adjuntar la foto del producto">${inp}<i class="ti ti-camera-plus" aria-hidden="true"></i></label>` : '<span class="cxf cxf-no" title="Sin foto"><i class="ti ti-photo-off" aria-hidden="true"></i></span>';
    }
    async function mostrarFotos() {
      const imgs = [...cont.querySelectorAll('img[data-foto-ruta]')], faltan = [...new Set(imgs.map((i) => i.dataset.fotoRuta).filter((r) => !fotoUrl.has(r)))];
      if (faltan.length) { const r = await sb.storage.from(FOTO_BUCKET).createSignedUrls(faltan, 3600); (r.data || []).forEach((x) => { if (x.signedUrl) fotoUrl.set(x.path, x.signedUrl); }); }
      cont.querySelectorAll('img[data-foto-ruta]').forEach((i) => { const u = fotoUrl.get(i.dataset.fotoRuta); if (u && i.getAttribute('src') !== u) i.src = u; });
    }
    // Las fotos grandes del teléfono se reducen a 1600 px en JPEG antes de subir.
    async function reducirFoto(file) {
      try {
        const bm = await Promise.race([createImageBitmap(file), new Promise((_, no) => setTimeout(() => no(new Error('tiempo')), 6000))]), k = Math.min(1, 1600 / Math.max(bm.width, bm.height));
        if (k === 1 && file.size < 1500000) return file;
        const cv = document.createElement('canvas'); cv.width = Math.round(bm.width * k); cv.height = Math.round(bm.height * k);
        cv.getContext('2d').drawImage(bm, 0, 0, cv.width, cv.height);
        const b = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.85));
        return b && b.size < file.size ? b : file;
      } catch (e) { return file; }
    }
    const errFoto = (e) => (/com_linea_foto|foto_ruta|schema cache|could not find the function/i.test(e?.message || '') ? 'Falta ejecutar en Supabase el script 523 (fotografías de productos importados).' : window.UI.traducirError(e));
    function refrescarFoto(l) {
      cont.querySelectorAll(`[data-foto-cel="${l.id}"]`).forEach((td) => { td.innerHTML = celdaFoto(l); });
      mostrarFotos();
    }
    async function subirFotoLinea(id, file) {
      const l = lineas.find((x) => x.id === id); if (!l || !file) return;
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return window.FIN.aviso('La foto debe ser JPG, PNG o WEBP');
      const b = await reducirFoto(file); if (b.size > 10485760) return window.FIN.aviso('La imagen pasa de 10 MB');
      const tipo = b.type || file.type, ruta = `${ctx.sel.loc}/poliza-${actual.id}/linea-${l.id}-${Date.now()}.${tipo === 'image/png' ? 'png' : tipo === 'image/webp' ? 'webp' : 'jpg'}`;
      window.FIN.aviso(`Subiendo la foto de la línea ${l.linea}…`);
      const up = await sb.storage.from(FOTO_BUCKET).upload(ruta, b, { contentType: tipo, upsert: false }); if (up.error) return window.FIN.aviso(errFoto(up.error));
      const r = await sb.rpc('com_linea_foto', { p_linea: l.id, p_ruta: ruta });
      if (r.error) { await sb.storage.from(FOTO_BUCKET).remove([ruta]); return window.FIN.aviso(errFoto(r.error)); }
      l.foto_ruta = ruta; window.FIN.aviso(`Foto de la línea ${l.linea} adjuntada${actual.estado === 'INGRESADA' && l.producto_id ? ' y puesta como imagen del producto' : ''}`); refrescarFoto(l);
    }
    async function quitarFotoLinea(id) {
      const l = lineas.find((x) => x.id === id); if (!l?.foto_ruta || !confirm(`¿Quitar la foto de la línea ${l.linea}?`)) return;
      const r = await sb.rpc('com_linea_foto', { p_linea: l.id, p_ruta: null }); if (r.error) return window.FIN.aviso(errFoto(r.error));
      l.foto_ruta = null; refrescarFoto(l);
    }
    function verFoto(id) {
      const l = lineas.find((x) => x.id === id), u = l && fotoUrl.get(l.foto_ruta); if (!u) return;
      const v = document.createElement('div'); v.className = 'modal-velo cxf-velo';
      v.innerHTML = `<figure class="cxf-grande"><img src="${u}" alt="Foto de ${esc(l.descripcion)}"><figcaption>Línea ${l.linea} · ${esc(l.descripcion)}</figcaption><button type="button" class="icono-boton" aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></figure>`;
      v.addEventListener('click', (e) => { if (e.target === v || e.target.closest('button')) v.remove(); });
      document.body.appendChild(v);
    }
    function vistaCosteo(c) {
      const C = c.C, p = actual, T = C.tot, tot = num(T.costo_total_q), mon = ctx.moneda(p.moneda_id)?.iso || 'ME', ed = ctx.admin && p.estado === 'REGISTRADA';
      const m = (v) => fmt.monto(num(v)), pc = (v) => (tot ? ((num(v) / tot) * 100).toFixed(1) : '0.0');
      const partes = [['Valor FOB', T.fob_q, 'fob'], ['Flete', T.flete_q, 'fle'], ['Seguro', T.seguro_q, 'seg'], ['DAI', T.dai_q, 'dai'], ['Gastos locales', T.gastos_q, 'gas']];
      const comp = `<div class="cxc-comp"><b class="cxc-tit">Composición del costo</b>
        <div class="cxc-barra" role="img" aria-label="Composición del costo">${partes.filter((x) => num(x[1]) > 0).map(([t, v, k]) => `<i class="cxc-${k}" style="flex:${num(v)}" title="${t}: ${q(v)} · ${pc(v)} %"></i>`).join('')}</div>
        <div class="cxc-ley">${partes.map(([t, v, k]) => `<span><i class="cxc-${k}"></i>${t} <b>${pc(v)} %</b></span>`).join('')}</div>
        <span class="cxc-meta">Prorrateo por ${esc(String(p.metodo_prorrateo || '').toLowerCase())} · ${esc(mon)} × ${p.tipo_cambio}</span></div>`;
      const filas = lineas.map((l, i) => { const x = C.lineas[i], pr = B.productos.find((y) => y.id === l.producto_id), pa = B.partidas.find((y) => y.id === l.partida_id);
        const sub = [pr ? (pr.codigo_producto || String(pr.codigo)) : 'sin producto', pa?.codigo].filter(Boolean).join(' · ');
        return `<tr data-l="${l.id}" ${ed ? 'class="cxc-quitar" title="Clic para quitar el producto"' : ''}><td class="cxc-n">${l.linea}</td><td class="cxf-cel" data-foto-cel="${l.id}">${celdaFoto(l)}</td><td class="cxc-p"><div title="${esc(l.descripcion)}">${esc(l.descripcion)}</div><small>${esc(sub)}</small></td>
          <td class="num">${num(l.cantidad).toLocaleString('es-GT', { maximumFractionDigits: 4 })}</td><td class="num">${m(l.fob_moneda)}</td><td class="num">${m(x.fob_q)}</td><td class="num">${m(x.flete_q)}</td><td class="num">${m(x.seguro_q)}</td><td class="num cxc-f">${m(x.cif_q)}</td>
          <td class="num">${m(x.dai_q)}<small>${num(x.dai_pct)} %</small></td><td class="num cxc-iva">${m(x.iva_q)}</td><td class="num">${m(x.gastos_q)}</td><td class="num cxc-f">${m(x.costo_total_q)}</td><td class="num cxc-u">${m(x.costo_unitario_q)}</td></tr>`; }).join('');
      const tc = (a) => m(sum(C.lineas.map((x) => x[a])));
      return `${comp}<div class="du-tabla cxc-tabla"><table><colgroup><col class="cxc-c-n"><col class="cxf-c"><col><col span="11" class="cxc-c-m"></colgroup>
        <thead><tr><th>#</th><th class="cxf-th" title="Fotografía del producto">Foto</th><th>Producto</th><th class="num">Cantidad</th><th class="num">FOB ${esc(mon)}</th><th class="num">FOB Q</th><th class="num">Flete Q</th><th class="num">Seguro Q</th><th class="num">CIF Q</th><th class="num">DAI Q</th><th class="num" title="El IVA de importación es crédito fiscal: no forma parte del costo">IVA Q <small>crédito</small></th><th class="num">Gastos Q</th><th class="num">Costo Q</th><th class="num">Unitario Q</th></tr></thead>
        <tbody>${filas || '<tr><td colspan="14" class="tk-vacio">Sin productos: agrégalos arriba o aplica la DUCA.</td></tr>'}</tbody>
        ${lineas.length ? `<tfoot><tr><td colspan="3">Total · ${lineas.length} producto(s)</td><td class="num">${sum(lineas.map((l) => num(l.cantidad))).toLocaleString('es-GT', { maximumFractionDigits: 4 })}</td><td class="num">${m(sum(lineas.map((l) => l.fob_moneda)))}</td><td class="num">${tc('fob_q')}</td><td class="num">${tc('flete_q')}</td><td class="num">${tc('seguro_q')}</td><td class="num">${tc('cif_q')}</td><td class="num">${tc('dai_q')}</td><td class="num">${tc('iva_q')}</td><td class="num">${tc('gastos_q')}</td><td class="num">${tc('costo_total_q')}</td><td class="num cxc-u" title="Suma de los costos unitarios de los productos">${tc('costo_unitario_q')}</td></tr></tfoot>` : ''}</table></div>`;
    }
    // Precio de venta sugerido por línea: costo total + % administración, y sobre ese valor el % de rentabilidad (Parámetros generales).
    function preciosDe(C) {
      const P = B.parametros, e = num(P?.imp_gastos_operativos_pct), g = num(P?.imp_rentabilidad_pct);
      const rs = lineas.map((l, i) => { const x = C.lineas[i], b = r2(num(x.cif_q) + num(x.dai_q)), c = r2(x.gastos_q), d = r2(x.costo_total_q), fe = r2(d * e / 100), va = r2(d + fe), h = r2(va * g / 100), vr = r2(va + h), cant = num(l.cantidad) || 1;
        return { l, b, c, d, fe, va, h, vr, pu: vr / cant, cant }; });
      return { e, g, rs };
    }
    // ---------- Ingreso a bodega: confirmaciones, resumen de costos y precios por tipo de precio de Ventas ----------
    // Precio por tipo: con % de utilidad, sobre el costo unitario; sin él, el precio sugerido × la proporción que ese tipo guarda
    // con el tipo base (el primero, p. ej. NORMAL) en los precios ya registrados de la empresa (mediana: OFERTA 95 %, PREFERENCIAL 90 %…).
    const precioTipo = (t, cu, pu) => { const u = num(t.pct_utilidad), dsc = num(t.pct_descuento), k = ingreso?.ratio?.[t.id] ?? 1; return r2(u ? cu * (1 + u / 100) * (1 - dsc / 100) : pu * k * (1 - dsc / 100)); };
    const mediana = (xs) => { const v = [...xs].sort((a, b) => a - b), n = v.length; return n ? (n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2) : null; };
    function proporciones(tipos, precios) {
      const base = tipos[0]; if (!base) return {};
      const porProd = new Map(); precios.forEach((x) => { if (num(x.precio) > 0 && x.estado !== 'INACTIVO') { if (!porProd.has(x.producto_id)) porProd.set(x.producto_id, {}); porProd.get(x.producto_id)[x.tipo_precio_id] = num(x.precio); } });
      const out = { [base.id]: 1 };
      tipos.slice(1).forEach((t) => { const rs = [...porProd.values()].filter((m) => m[base.id] && m[t.id]).map((m) => m[t.id] / m[base.id]); const k = mediana(rs); out[t.id] = k ? Math.round(k * 10000) / 10000 : 1; out[`n${t.id}`] = rs.length; });
      return out;
    }
    const productoAuto = (desc) => productoAutoDe(desc, B.productos);
    function vistaIngreso(C) {
      const p = actual, I = ingreso, { rs } = preciosDe(C), m = (v) => fmt.monto(num(v)), TP = I.tipos;
      const P = D.pestanas(), nDoc = num(P?.tabs.find((o) => o.k === 'documentos')?.n), nAdj = num(AX.n());
      const filas = rs.map(({ l, d, pu, cant }) => { const cu = d / cant, pv = B.productos.find((x) => x.id === l.producto_id), au = pv ? null : productoAuto(l.descripcion), pr = pv || au;
        return `<tr data-ing="${l.id}"><td class="cxc-n">${l.linea}</td><td class="cxf-cel" data-foto-cel="${l.id}">${celdaFoto(l)}</td><td class="cin-pp"><span class="cin-desc" title="DUCA: ${esc(l.descripcion)}">${esc(l.descripcion)}</span></td><td class="cin-pi"><span class="cin-ic">${au ? '<i class="ti ti-wand cin-auto" title="Asociado automáticamente por la descripción: revísalo antes de cargar" aria-label="automático"></i>' : pr ? '<i class="ti ti-link" title="Ya vinculado en la póliza" aria-label="vinculado"></i>' : '<i class="ti ti-alert-circle cin-no" title="Sin producto: no entrará al inventario" aria-label="sin producto"></i>'}</span><input class="cin-prod ${pr ? '' : 'cxi-falta'} ${au ? 'cin-sug' : ''}" list="com-prods-ing" value="${esc(pr ? etqProd(pr) : '')}" placeholder="Vincular producto del inventario…" title="${esc(pr ? etqProd(pr) : '')}" aria-label="Producto del inventario de la línea ${l.linea}"></td><td class="cin-etq"><button type="button" class="icono-boton" data-accion="ing-etq" data-etq="${l.id}" ${pr?.codigo_barras ? '' : 'disabled'} title="${pr?.codigo_barras ? `Imprimir etiquetas · ${esc(pr.codigo_barras)}` : pr ? 'El producto no tiene código de barras: genéralo en Ventas › Productos y servicios' : 'Vincula el producto para imprimir su etiqueta'}" aria-label="Etiquetas de la línea ${l.linea}"><i class="ti ti-barcode" aria-hidden="true"></i></button></td>
          <td class="num">${cant.toLocaleString('es-GT', { maximumFractionDigits: 4 })}</td><td class="num cxc-f">${m(d)}</td><td class="num">${m(cu)}</td><td class="num cxc-u">${m(pu)}</td>
          ${TP.map((t) => `<td class="num cin-tp"><input type="number" step="0.01" min="0" data-tp="${t.id}" value="${precioTipo(t, cu, pu).toFixed(2)}" title="${pr && I.actuales[`${pr.id}|${t.id}`] ? `Precio actual: Q ${m(I.actuales[`${pr.id}|${t.id}`])}` : 'Sin precio actual'}" aria-label="Precio ${esc(t.nombre)} de la línea ${l.linea}"></td>`).join('')}</tr>`; }).join('');
      const nAuto = (filas.match(/cin-auto"/g) || []).length, nFalta = (filas.match(/cin-prod cxi-falta/g) || []).length;
      const sinTipos = I.faltaTipos ? '<p class="cpr-aviso"><i class="ti ti-alert-triangle" aria-hidden="true"></i> No se pudieron leer los tipos de precio de Ventas.</p>'
        : !TP.length ? '<p class="cpr-aviso"><i class="ti ti-info-circle" aria-hidden="true"></i> La empresa no tiene tipos de precio activos en Ventas › Catálogos: solo se cargará el costo.</p>' : '';
      return `<div class="modal-velo cin-velo"><form class="modal cin" role="dialog" aria-modal="true" aria-label="Ingreso a bodega" novalidate>
        <header class="modal-cab"><h2><i class="ti ti-building-warehouse" aria-hidden="true"></i> Ingreso a bodega · póliza No. ${p.numero}</h2><button type="button" class="icono-boton" data-accion="ing-x" aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header>
        <div class="modal-cuerpo">
          <div class="cin-top"><label class="campo cin-bod"><span>Bodega de ingreso</span><select name="ing_bodega"><option value="">— Elige la bodega —</option>${B.bodegas.map((b) => `<option value="${b.id}" ${(I.bodega || p.bodega_id) === b.id ? 'selected' : ''}>${esc(b.nombre)}</option>`).join('')}</select></label>
            <label class="cin-ck"><input type="checkbox" name="ing_docs"><span><b>1. Documentos completos</b><small>Se ingresaron todos los documentos de la importación · Documentos ${nDoc} · Adjuntos ${nAdj}</small></span></label>
            <label class="cin-ck"><input type="checkbox" name="ing_gastos"><span><b>2. Gastos completos</b><small>Se ingresaron todos los gastos · ${gastos.length} factura(s) · ${q(C.tot.gastos_q)} al costo</small></span></label></div>
          <div class="cin-t"><b>3. Productos a ingresar al inventario</b><button type="button" class="boton secundario-sm cin-etq-todas" data-accion="ing-etq-todas" title="Una etiqueta por cada unidad ingresada de los productos con código de barras"><i class="ti ti-barcode" aria-hidden="true"></i> Imprimir etiquetas</button>${nAuto ? `<span class="cin-auto-n"><i class="ti ti-wand" aria-hidden="true"></i> ${nAuto} asociado(s) automáticamente · revísalos</span>` : ''}${nFalta ? `<span class="cin-falta-n"><i class="ti ti-alert-circle" aria-hidden="true"></i> ${nFalta} sin asociar</span>` : ''}${D.avisoIngreso() ? `<span class="cin-lev" title="${esc(D.avisoIngreso())}"><i class="ti ti-alert-triangle" aria-hidden="true"></i> DUCA sin levante</span>` : ''}</div>${sinTipos}
          <div class="du-tabla cxc-tabla cin-tabla"><table><colgroup><col class="cin-c-n"><col class="cxf-c"><col class="cin-c-d"><col class="cin-c-p"><col class="cin-c-e"><col span="${4 + TP.length}"></colgroup><thead><tr><th>#</th><th class="cxf-th" title="Foto que pasa a la imagen del producto">Foto</th><th>Descripción en la DUCA</th><th>Producto del inventario</th><th class="cin-etq" title="Etiquetas de código de barras del producto">Etiq.</th><th class="num">Cant.</th><th class="num">Costo<small>total</small></th><th class="num">Costo<small>unitario</small></th><th class="num" title="Precio de venta sugerido de la pestaña Precios">Precio<small>sugerido</small></th>
            ${TP.map((t, i) => `<th class="num cin-tp" title="${esc(t.nombre)}${num(t.pct_utilidad) ? ` · utilidad ${num(t.pct_utilidad)} % sobre el costo` : i === 0 ? ' · tipo base: precio de venta sugerido' : ` · precio sugerido × ${(num(I.ratio[t.id]) * 100).toLocaleString('es-GT', { maximumFractionDigits: 1 })} % (proporción con ${esc(TP[0].nombre)} en ${num(I.ratio[`n${t.id}`])} producto(s) con precio)`}${num(t.pct_descuento) ? ` · descuento ${num(t.pct_descuento)} %` : ''}">${esc(t.nombre)}<small>${num(t.pct_utilidad) ? `utilidad ${num(t.pct_utilidad)} %` : i === 0 ? 'base · sugerido' : `${(num(I.ratio[t.id]) * 100).toLocaleString('es-GT', { maximumFractionDigits: 1 })} % de ${esc(TP[0].nombre.toLowerCase())}`}</small></th>`).join('')}</tr></thead>
            <tbody>${filas}</tbody>
            <tfoot><tr><td colspan="5">Total · ${rs.length} producto(s)</td><td class="num">${sum(rs.map((r) => r.cant)).toLocaleString('es-GT', { maximumFractionDigits: 4 })}</td><td class="num">${m(sum(rs.map((r) => r.d)))}</td><td></td><td class="num cxc-u">${m(sum(rs.map((r) => r.pu)))}</td>${TP.map(() => '<td class="cin-tp"></td>').join('')}</tr></tfoot></table></div>
          <datalist id="com-prods-ing">${B.productos.map((x) => `<option value="${esc(etqProd(x))}"></option>`).join('')}</datalist>
        </div>
        <footer class="modal-pie cin-pie"><div class="cin-pie-t"><p class="modal-error cin-err" role="alert"></p><p class="cin-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> El inventario entra al costo total. Cada precio = costo unitario + % de utilidad del tipo (− descuento); se puede corregir y se guarda en Ventas › Precios.</p></div><button type="button" class="boton secundario-sm" data-accion="ing-x">Cancelar</button><button type="button" class="boton primario-sm" data-accion="ing-ok" disabled><i class="ti ti-database-import" aria-hidden="true"></i> Cargar al inventario costos y precios</button></footer>
      </form></div>`;
    }
    // Etiquetas de código de barras de los productos del ingreso (mismo formato que Ventas › Productos y servicios).
    function productoFila(tr) { const t = tr?.querySelector('.cin-prod')?.value.trim(); return t ? B.productos.find((x) => etqProd(x) === t || x.codigo_producto === t || String(x.codigo) === t) || null : null; }
    function cantFila(tr) { const l = lineas.find((x) => x.id === Number(tr.dataset.ing)); return Math.max(1, Math.round(num(l?.cantidad) || 1)); }
    function imprimirEtiquetas(items) {
      if (!items.length) return window.FIN.aviso('Vincula primero los productos de las líneas');
      window.ETIQUETAS.abrir({ loc: ctx.sel.loc, titulo: `Póliza No. ${actual.numero}`, documento: `Póliza ${actual.numero}`, articulos: items.map((x) => ({ producto_id: x.p.id, cantidad: x.n })), alGenerar: (id, c) => { const p = B.productos.find((y) => y.id === id); if (p) p.codigo_barras = c; } });
    }
    function etiquetasFila(id) { const tr = cont.querySelector(`.cin tr[data-ing="${id}"]`), p = productoFila(tr); if (p) imprimirEtiquetas([{ p, n: cantFila(tr) }]); }
    function etiquetasTodas() { imprimirEtiquetas([...cont.querySelectorAll('.cin tr[data-ing]')].map((tr) => ({ p: productoFila(tr), n: cantFila(tr) })).filter((x) => x.p)); }
    // Al cambiar el producto vinculado de una línea, su botón de etiqueta se activa según el código de barras del nuevo producto.
    cont.addEventListener('input', (e) => { if (!e.target.matches?.('.cin .cin-prod')) return; const tr = e.target.closest('tr[data-ing]'), b = tr?.querySelector('[data-accion="ing-etq"]'), p = productoFila(tr); if (!b) return; b.disabled = !p?.codigo_barras; b.title = p?.codigo_barras ? `Imprimir etiquetas · ${p.codigo_barras}` : p ? 'El producto no tiene código de barras: genéralo en Ventas › Productos y servicios' : 'Vincula el producto para imprimir su etiqueta'; });
    // El aviso del motivo se borra en cuanto se escribe.
    cont.addEventListener('input', (e) => { if (e.target.name === 'rev_motivo' || e.target.name === 'rev_conf') { const er = cont.querySelector('.crv-err'); if (er) er.textContent = ''; } });
    const ingListo = () => { const fm = cont.querySelector('.cin'); if (!fm) return; const ok = fm.elements.ing_docs.checked && fm.elements.ing_gastos.checked && !!fm.elements.ing_bodega.value; fm.querySelector('[data-accion="ing-ok"]').disabled = !ok; fm.querySelector('.cin-err').textContent = ok ? '' : 'Marca las dos confirmaciones y elige la bodega.'; };
    async function abrirIngreso() {
      const r = await sb.from('tipos_precio').select('id, codigo, nombre, pct_utilidad, pct_descuento, activo').eq('localidad_id', ctx.sel.loc).order('codigo');
      const tipos = (r.data || []).filter((t) => t.activo !== false);
      const pp = tipos.length ? await leerTodo(() => sb.from('producto_precios').select('producto_id, tipo_precio_id, precio, estado').eq('localidad_id', ctx.sel.loc).order('id')).catch(() => []) : [];
      const actuales = {}; pp.forEach((x) => { if (num(x.precio) > 0) actuales[`${x.producto_id}|${x.tipo_precio_id}`] = num(x.precio); });
      ingreso = { poliza: actual.id, tipos, ratio: proporciones(tipos, pp), actuales, faltaTipos: !!r.error, bodega: actual.bodega_id || B.bodegas[0]?.id || null }; // por defecto la bodega 1 (primera por código); se puede cambiar en la lista
      pintar(); ingListo();
    }
    async function cargarIngreso() {
      const fm = cont.querySelector('.cin'), err = fm.querySelector('.cin-err'), p = actual;
      const bod = Number(fm.elements.ing_bodega.value) || null;
      if (!fm.elements.ing_docs.checked || !fm.elements.ing_gastos.checked || !bod) return ingListo();
      const filas = [...fm.querySelectorAll('tr[data-ing]')].map((tr) => { const l = lineas.find((x) => x.id === Number(tr.dataset.ing)), t = tr.querySelector('.cin-prod').value.trim();
        const pr = t ? B.productos.find((x) => etqProd(x) === t || x.codigo_producto === t || String(x.codigo) === t) : null;
        return { l, t, pr, precios: [...tr.querySelectorAll('[data-tp]')].map((i) => ({ tipo: Number(i.dataset.tp), precio: i.value === '' ? null : r2(num(i.value)) })) }; });
      const malo = filas.find((x) => x.t && !x.pr); if (malo) { err.textContent = `No se encontró el producto «${malo.t}» (línea ${malo.l.linea}).`; return; }
      const neg = filas.find((x) => x.precios.some((y) => y.precio != null && !(y.precio >= 0))); if (neg) { err.textContent = `Revisa los precios de la línea ${neg.l.linea}.`; return; }
      const con = filas.filter((x) => x.pr); if (!con.length) { err.textContent = 'Vincula al menos un producto del inventario.'; return; }
      const sin = filas.length - con.length;
      if (!confirm(`${D.avisoIngreso() ? `${D.avisoIngreso()}\n\n` : ''}¿Cargar ${con.length} producto(s) de la póliza ${p.numero} a ${B.bodegas.find((x) => x.id === bod)?.nombre} por ${q(sum(con.map((x) => costear(p, lineas, gastos, B).lineas[lineas.indexOf(x.l)].costo_total_q)))} y guardar sus precios?${sin ? `\n\n${sin} línea(s) sin producto no entrarán al inventario.` : ''}`)) return;
      const btn = fm.querySelector('[data-accion="ing-ok"]'); btn.disabled = true; err.textContent = '';
      const vinc = filas.filter((x) => (x.pr?.id || null) !== (x.l.producto_id || null)).map((x) => ({ linea_id: x.l.id, producto_id: x.pr?.id || null }));
      if (bod !== p.bodega_id || vinc.length) { const r = await sb.rpc('com_preparar_ingreso', { p_id: p.id, p_bodega: bod, p_vinculos: vinc }); if (r.error) { btn.disabled = false; err.textContent = window.UI.traducirError(r.error); return; } }
      const ing = await sb.rpc('com_ingresar_inventario', { p_id: p.id }); if (ing.error) { btn.disabled = false; err.textContent = window.UI.traducirError(ing.error); return; }
      let nF = 0, falloF = null; if (con.some((x) => x.l.foto_ruta)) { const rf = await sb.rpc('com_fotos_a_productos', { p_id: p.id }); if (rf.error) falloF = errFoto(rf.error); else nF = num(rf.data); }
      // Precios: un registro por producto y tipo de precio (si el producto se repite en la póliza, vale la última línea).
      const quiero = new Map(); con.forEach((x) => x.precios.forEach((y) => { if (y.precio != null) quiero.set(`${x.pr.id}|${y.tipo}`, { producto_id: x.pr.id, tipo_precio_id: y.tipo, precio: y.precio }); }));
      let nP = 0, fallo = null;
      if (quiero.size) {
        const ids = [...new Set([...quiero.values()].map((v) => v.producto_id))];
        const ex = await sb.from('producto_precios').select('id, producto_id, tipo_precio_id, precio').in('producto_id', ids);
        const ahora = new Date().toISOString(), u = (window.FIN.perfil?.()?.usuario || 'SISTEMA').toUpperCase();
        if (ex.error) fallo = ex.error;
        else for (const v of quiero.values()) {
          const x = (ex.data || []).find((y) => y.producto_id === v.producto_id && y.tipo_precio_id === v.tipo_precio_id);
          const r = x ? (num(x.precio) === v.precio ? { error: null, igual: true } : await sb.from('producto_precios').update({ precio: v.precio, estado: 'ACTIVO', fecha: ahora, usuario_modifica: u, fecha_modifica: ahora }).eq('id', x.id))
            : await sb.from('producto_precios').insert({ ...v, estado: 'ACTIVO', fecha: ahora, usuario_ingresa: u, fecha_ingresa: ahora });
          if (r.error) { fallo = r.error; break; } if (!r.igual) nP++;
        }
      }
      ingreso = null;
      window.FIN.aviso(`${fallo ? `${ing.data} producto(s) ingresados a la bodega, pero los precios no se guardaron: ${window.UI.traducirError(fallo)}` : `${ing.data} producto(s) ingresados a la bodega · ${nP} precio(s) guardados`}${falloF ? ` · las fotos no pasaron a los productos: ${falloF}` : nF ? ` · ${nF} foto(s) puestas como imagen del producto` : ''}`);
      return cargar();
    }
    // ---------- Reversar: deshace el ingreso a bodega (vuelve a LIQUIDADA) o todos los procesos (vuelve a REGISTRADA). Script 520. ----------
    function vistaReversa() {
      const p = actual, ing = p.estado === 'INGRESADA', reg = p.estado === 'REGISTRADA';
      const op = (v, t, d, on, dis, cls = '') => `<label class="crv-op ${dis ? 'crv-dis' : ''} ${cls}"><input type="radio" name="rev_hasta" value="${v}" ${on ? 'checked' : ''} ${dis ? 'disabled' : ''}><span><b>${t}</b><small>${d}</small></span></label>`;
      const nG = gastos.length, nA = num(AX.n()), nL = lineas.length;
      return `<div class="modal-velo cin-velo"><form class="modal crv" role="dialog" aria-modal="true" aria-label="Reversar póliza" novalidate>
        <header class="modal-cab"><h2><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Reversar póliza No. ${p.numero}</h2><button type="button" class="icono-boton" data-accion="rev-x" aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header>
        <div class="modal-cuerpo">
          <p class="crv-est">Estado actual: ${marca(p.estado)}</p>
          ${op('LIQUIDADA', 'Solo el ingreso a bodega', ing ? 'Quita del kardex las entradas de la póliza y la regresa a «Liquidada».' : 'Disponible cuando la póliza ya está «Ingresada».', false, !ing)}
          ${op('REGISTRADA', 'Los procesos (conserva los datos)', reg ? 'La póliza ya está «Registrada».' : 'Vuelve a «Registrada»: conserva la DUCA, las mercancías, los gastos y los adjuntos para corregirlos y liquidar de nuevo.', false, reg)}
          ${op('EN BLANCO', 'Todo · póliza en blanco', 'Reversa los procesos y borra todo lo relacionado con la póliza y su DUCA: queda solo el número y el encabezado para cargar todo de nuevo.', true, false, 'crv-total')}
          <div class="crv-se">Se deshace:
            <ul class="crv-l crv-lL"><li>Los movimientos de entrada al kardex de la bodega</li><li>Estado «Ingresada» → «Liquidada»</li></ul>
            <ul class="crv-l crv-lR">${ing ? '<li>Los movimientos de entrada al kardex de la bodega</li>' : ''}<li>La liquidación (la póliza se vuelve a costear al liquidar)</li><li>Estado → «Registrada» (queda editable)</li></ul>
            <ul class="crv-l crv-lB">${ing ? '<li>Los movimientos de entrada al kardex de la bodega</li>' : ''}${reg ? '' : '<li>La liquidación y su costo</li>'}<li><b>La DUCA</b>: su PDF, el contenido procesado (documentos y mercancías de la DUCA) y sus etapas</li><li><b>${nL} mercancía(s)</b> con sus fotos</li><li><b>${nG} gasto(s)</b> con sus facturas y los recibos de la póliza</li><li><b>${nA} documento(s) adjunto(s)</b> con sus PDF</li><li>Estado → «Registrada», en blanco</li></ul></div>
          <p class="crv-av"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Si la póliza tiene partida contable vigente, primero hay que anularla. Los precios guardados en Ventas no se borran.<span class="crv-avB"> Cómo estaba la póliza queda en Mantenimientos › Bitácora de reversiones, desde donde se puede restaurar.</span></p>
          <label class="campo"><span>Motivo de la reversión</span><input name="rev_motivo" maxlength="300" placeholder="Ej.: faltaba una factura de gastos" autocomplete="off"></label>
          <label class="campo crv-conf"><span>Para confirmar «Póliza en blanco», escribe el número de la póliza (${p.numero})</span><input name="rev_conf" inputmode="numeric" maxlength="12" placeholder="${p.numero}" autocomplete="off"></label>
        </div>
        <footer class="modal-pie cin-pie"><div class="cin-pie-t"><p class="modal-error cin-err crv-err" role="alert"></p></div><button type="button" class="boton secundario-sm" data-accion="rev-x">Cancelar</button><button type="button" class="boton primario-sm rp-peligro" data-accion="rev-ok"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Reversar</button></footer>
      </form></div>`;
    }
    async function hacerReversa() {
      const fm = cont.querySelector('.crv'), err = fm.querySelector('.crv-err'), p = actual;
      const hasta = fm.querySelector('[name=rev_hasta]:checked')?.value, motivo = fm.elements.rev_motivo.value.trim();
      if (!hasta) { err.textContent = 'Elige hasta dónde reversar.'; return; }
      if (!motivo) { err.textContent = 'Escribe el motivo de la reversión.'; fm.elements.rev_motivo.focus(); return; }
      const blanco = hasta === 'EN BLANCO', destino = hasta === 'LIQUIDADA' ? 'Liquidada' : 'Registrada';
      if (blanco) {
        const c = fm.elements.rev_conf, n = String(c?.value || '').trim();
        if (n !== String(p.numero)) { err.textContent = n ? `El número escrito (${n}) no es el de la póliza (${p.numero}): no se reversó.` : `Escribe el número de la póliza (${p.numero}) en «Para confirmar».`; c?.focus(); return; }
        if (!confirm(`¿Dejar en blanco la póliza ${p.numero}? Se guarda primero en la Bitácora de reversiones (se puede restaurar desde allí) y luego se quita la DUCA, ${lineas.length} mercancía(s), ${gastos.length} gasto(s) con sus recibos y ${num(AX.n())} adjunto(s).`)) return;
      } else if (!confirm(`¿Reversar la póliza ${p.numero} a «${destino}»?`)) return;
      const btn = fm.querySelector('[data-accion="rev-ok"]'); btn.disabled = true; err.textContent = '';
      const { data, error } = await sb.rpc('com_reversar_poliza', { p_id: p.id, p_hasta: hasta, p_motivo: motivo });
      if (error) { btn.disabled = false; const t = error.message || ''; err.textContent = blanco && /EN BLANCO|LIQUIDADA o REGISTRADA/i.test(t) ? 'Falta ejecutar en Supabase el script 537 (póliza en blanco).' : /com_reversar_poliza|schema cache|function/i.test(t) && !/partida|permiso|motivo|no ha ingresado|no hay procesos/i.test(t) ? 'Falta ejecutar en Supabase el script 520 (reversar pólizas).' : window.UI.traducirError(error); return; }
      // Póliza en blanco: quita del almacenamiento los PDF, facturas y fotos que ya no usa nadie.
      let nArch = 0;
      if (blanco) {
        const ar = Array.isArray(data?.archivos) ? data.archivos : [], fo = Array.isArray(data?.fotos) ? data.fotos : [];
        if (ar.length) { const r1 = await sb.storage.from(ADJ_BUCKET).remove(ar); if (!r1.error) nArch += ar.length; }
        if (fo.length) { const r2 = await sb.storage.from('productos').remove(fo); if (!r2.error) nArch += fo.length; }
        D.limpiar?.(); D.estado.tab = 'encabezado';
      }
      reversa = null;
      window.FIN.aviso(blanco ? `Póliza ${p.numero} en blanco: se borraron la DUCA, las mercancías, los gastos y los adjuntos${data?.movimientos ? ` · ${data.movimientos} movimiento(s) quitados del kardex` : ''}${nArch ? ` · ${nArch} archivo(s)` : ''}${data?.bitacora ? ` · bitácora No. ${data.bitacora}` : ''}`
        : `Póliza ${p.numero} reversada a «${destino}»${data?.movimientos ? ` · ${data.movimientos} movimiento(s) quitados del kardex` : ''}${data?.bitacora ? ` · bitácora No. ${data.bitacora}` : ''}`);
      return cargar();
    }
    function vistaPrecios(C) {
      const P = B.parametros, { e, g, rs } = preciosDe(C), m = (v) => fmt.monto(num(v));
      const aviso = B.falta519 ? 'Falta ejecutar en Supabase el script 519 (parámetros de importaciones y exportaciones).'
        : !P ? 'Esta empresa aún no tiene parámetros guardados: los porcentajes se toman como 0 %. Guárdalos en Catálogos › Aduanas › Parámetros generales.' : '';
      const T = (k) => r2(sum(rs.map((r) => r[k])));
      const th = (t, s, tip) => `<th class="num" title="${tip}">${t}${s ? `<small>${s}</small>` : ''}</th>`;
      const filas = rs.map(({ l, b, c, d, fe, va, h, vr, pu }) => `<tr><td class="cxc-n">${l.linea}</td><td class="cxc-p"><div title="${esc(l.descripcion)}">${esc(l.descripcion)}</div></td><td class="num">${num(l.cantidad).toLocaleString('es-GT', { maximumFractionDigits: 4 })}</td>
        <td class="num">${m(b)}</td><td class="num">${m(c)}</td><td class="num cxc-f">${m(d)}</td><td class="num cpr-pct">${e}</td><td class="num">${m(fe)}</td><td class="num cxc-f">${m(va)}</td><td class="num cpr-pct">${g}</td><td class="num">${m(h)}</td><td class="num cxc-f">${m(vr)}</td><td class="num cxc-u">${m(pu)}</td></tr>`).join('');
      return `<div class="cpr-cab"><span>Gastos de administración <b>${e} %</b></span><span>Rentabilidad estimada <b>${g} %</b> <small>sobre el valor con administración</small></span><span class="cpr-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Precio de venta sugerido: el inventario y la partida van al costo</span><small>Montos en quetzales · De Parámetros generales · ${esc(empresaDe(ctx))}</small></div>
        ${aviso ? `<p class="cpr-aviso"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${aviso}</p>` : ''}
        <div class="du-tabla cxc-tabla cpr-tabla"><table><colgroup><col class="cxc-c-n"><col><col span="11"></colgroup>
        <thead><tr><th>#</th><th>Producto</th>${th('Cant.', '', 'Cantidad')}${th('Costos', 'CIF+DAI', 'Costos: CIF + DAI')}${th('Gastos', 'locales', 'Gastos locales prorrateados')}${th('Costo', 'total', 'Total de costos: costos + gastos')}
          ${th('% Adm', '', 'Porcentaje de gastos de administración')}${th('Adm.', 'costo×%', 'Gastos de administración: costo total × % de administración')}${th('Valor', 'c/adm.', 'Valor con gastos de administración: costo total + administración')}
          ${th('% Rent', '', 'Porcentaje de rentabilidad estimada')}${th('Rent.', 'valor×%', 'Rentabilidad: valor con administración × % de rentabilidad')}${th('Valor', 'c/rent.', 'Valor total con rentabilidad: valor con administración + rentabilidad')}${th('Precio', 'venta unit.', 'Precio de venta sugerido por unidad: valor con rentabilidad ÷ cantidad. El inventario se registra al costo (Unitario de la pestaña Costeo).')}</tr></thead>
        <tbody>${filas || '<tr><td colspan="13" class="tk-vacio">Sin productos.</td></tr>'}</tbody>
        ${rs.length ? `<tfoot><tr><td colspan="2">Total · ${rs.length} producto(s)</td><td class="num">${sum(lineas.map((l) => num(l.cantidad))).toLocaleString('es-GT', { maximumFractionDigits: 4 })}</td><td class="num">${m(T('b'))}</td><td class="num">${m(T('c'))}</td><td class="num">${m(T('d'))}</td><td></td><td class="num">${m(T('fe'))}</td><td class="num">${m(T('va'))}</td><td></td><td class="num">${m(T('h'))}</td><td class="num">${m(T('vr'))}</td><td class="num cxc-u" title="Suma de los precios de venta unitarios">${m(T('pu'))}</td></tr></tfoot>` : ''}</table></div>`;
    }
    function cfgCosto() {
      const C = costear(actual, lineas, gastos, B), p = actual;
      const filas = lineas.map((l, i) => { const c = C.lineas[i], pr = B.productos.find((x) => x.id === l.producto_id), pa = B.partidas.find((x) => x.id === l.partida_id); return { valores: [l.linea, pr ? (pr.codigo_producto || String(pr.codigo)) : '', l.descripcion, pa?.codigo || '', num(l.cantidad), r2(num(l.fob_moneda)), c.fob_q, c.flete_q, c.seguro_q, c.cif_q, c.dai_pct / 100, c.dai_q, c.iva_q, c.gastos_q, c.costo_total_q, c.costo_unitario_q], attr: `data-l="${l.id}"` }; });
      filas.push({ valores: ['Total', '', '', '', r2(sum(lineas.map((l) => l.cantidad))), r2(sum(lineas.map((l) => l.fob_moneda))), C.tot.fob_q, C.tot.flete_q, C.tot.seguro_q, C.tot.cif_q, '', C.tot.dai_q, C.tot.iva_q, C.tot.gastos_q, C.tot.costo_total_q, ''], tipo: 'total' });
      const mon = ctx.moneda(p.moneda_id)?.iso || '';
      return { C, titulo: `Liquidación de póliza de importación No. ${p.numero}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Poliza', archivo: `poliza_${p.numero}`, firmas: ['Elaboró', 'Revisó', 'Autorizó'],
        parametros: [`Empresa: ${empresaDe(ctx)}`, `${p.tipo_duca} ${p.duca || ''}`, `Proveedor: ${p.proveedor_nombre}`, `Incoterm ${p.incoterm || '—'} · ${mon} × ${p.tipo_cambio}`, `Prorrateo por ${p.metodo_prorrateo.toLowerCase()}`, `Estado: ${p.estado}`],
        columnas: [col('#', 'entero', 5), col('Código', 'texto', 10), col('Descripción', 'texto', 30), col('Partida', 'texto', 11), col('Cantidad', 'numero', 9), col(`FOB ${mon}`, 'monto', 12), col('FOB Q', 'monto', 12), col('Flete Q', 'monto', 11), col('Seguro Q', 'monto', 10), col('CIF Q', 'monto', 12), col('DAI %', 'porcentaje', 7), col('DAI Q', 'monto', 11), col('IVA Q', 'monto', 11), col('Gastos Q', 'monto', 11), col('Costo Q', 'monto', 13), col('Unitario Q', 'numero', 11)], filas,
        graficas: [G().barras('Composición del costo de la importación (Q)', [['Valor FOB', C.tot.fob_q], ['Flete', C.tot.flete_q], ['Seguro', C.tot.seguro_q], ['DAI', C.tot.dai_q], ['Gastos locales', C.tot.gastos_q]].map(([t, v]) => ({ etiqueta: t, valor: v, texto: `${q(v)} · ${C.tot.costo_total_q ? ((v / C.tot.costo_total_q) * 100).toFixed(1) : 0} %` })))] };
    }
    function pintar() {
      if (nueva) { ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="cl-banda">Nueva póliza de importación</div>${D.html()}${encabezado(null)}</div>`; D.ajustar(); return; }
      const p = actual;
      if (!p) { ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><p class="ck-elige"><i class="ti ti-file-import" aria-hidden="true"></i> No hay pólizas${f.estado !== 'TODAS' ? ` ${f.estado.toLowerCase()}s` : ''} en ${f.anio}. ${ctx.admin && modo !== 'LIQ' ? 'Crea una con «Nueva póliza».' : ''}</p></div>`; return; }
      const c = cfgCosto(), C = c.C, ed = ctx.admin && p.estado === 'REGISTRADA';
      const dC = (t) => (lineas.length ? () => ({ ...secLineasPol(lineas.map((l, i) => ({ ...l, ...C.lineas[i] }))), titulo: `${t} · póliza ${p.numero}` }) : null);
      const inc = B.incoterms.find((x) => x.codigo === p.incoterm);
      const P = D.pestanas();
      const pest = [{ k: 'encabezado', t: '<i class="ti ti-forms" aria-hidden="true"></i> Encabezado', html: vistaEncabezado(p) }, { k: 'costo', t: '<i class="ti ti-calculator" aria-hidden="true"></i> Costeo', n: lineas.length, html: `${ed ? `<form class="pf-modform com-lin" novalidate><label class="campo sat-ancho"><span>Producto</span><input name="producto" list="com-prods" placeholder="Nombre o código" autocomplete="off"></label><label class="campo"><span>Descripción</span><input name="descripcion"></label><label class="campo"><span>Partida</span><select name="partida">${opt(B.partidas, '', 'id', (x) => `${x.codigo} (${x.dai} %)`)}</select></label><label class="campo"><span>Cantidad</span><input type="number" name="cantidad" step="any" min="0"></label><label class="campo"><span>Peso kg</span><input type="number" name="peso" step="any" min="0" value="0"></label><label class="campo"><span>FOB (moneda)</span><input type="number" name="fob" step="0.01" min="0"></label><label class="campo"><span>Lote</span><input name="lote"></label><label class="campo"><span>Vence</span><input type="date" name="vence"></label><button type="submit" class="boton primario-sm"><i class="ti ti-plus" aria-hidden="true"></i> Agregar producto</button><p class="modal-error tk-error" role="alert"></p></form><datalist id="com-prods">${B.productos.map((x) => `<option value="${esc(etqProd(x))}"></option>`).join('')}</datalist>` : ''}${vistaCosteo(c)}${modo === 'LIQ' ? `<div class="cxc-pro">${GL.prorrateo() || `<p class="cxc-sin"><i class="ti ti-receipt" aria-hidden="true"></i> Esta póliza no tiene gastos internos al costo. Regístralos en la pestaña Gastos y aquí se verá su prorrateo por producto.</p>`}</div>` : ''}` },
        ...(P ? P.tabs : []),
        { k: 'gastos', t: '<i class="ti ti-receipt" aria-hidden="true"></i> Gastos', n: gastos.length, html: GL.html() },
        { k: 'adjuntos', t: '<i class="ti ti-paperclip" aria-hidden="true"></i> Adjuntos', n: AX.n(), html: AX.vista() },
        { k: 'precios', t: '<i class="ti ti-tag" aria-hidden="true"></i> Precios', html: vistaPrecios(C) }];
      const T = pest.some((o) => o.k === D.estado.tab) ? D.estado.tab : ed && !lineas.length ? 'encabezado' : 'costo';
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico cxp">
        <section class="pr-cab"><div class="pr-id"><small>Póliza de importación</small><b>No. ${p.numero}</b>${marca(p.estado)}</div>
          <div class="pr-datos"><span><small>${esc(p.tipo_duca)}</small>${esc(p.duca || 'sin número')}</span><span><small>Proveedor</small>${esc(p.proveedor_nombre)}</span><span><small>Aduana</small>${esc(B.aduanas.find((x) => x.id === p.aduana_id)?.nombre || '—')}</span><span><small>Incoterm</small>${esc(p.incoterm || '—')}</span><span><small>Elaboró</small>${esc(p.usuario || '')}</span>${p.liquidada_por ? `<span><small>Liquidó</small>${esc(p.liquidada_por)}</span>` : ''}${p.ingresada_por ? `<span><small>Ingresó a bodega</small>${esc(p.ingresada_por)}</span>` : ''}${p.motivo_anulacion ? `<span class="pc-rojo"><small>Anulada</small>${esc(p.motivo_anulacion)}</span>` : ''}</div>
          <ol class="pf-ciclo cxp-ciclo">${['Registrar', 'Liquidar', 'Ingresar a bodega'].map((t, i) => { const k = { REGISTRADA: 0, LIQUIDADA: 1, INGRESADA: 3 }[p.estado] ?? 0; return `<li class="${i < k ? 'hecho' : i === k ? 'actual' : ''}">${t}</li>`; }).join('')}</ol><div class="pr-acc">${ctx.admin && p.estado === 'REGISTRADA' ? '<button type="button" class="boton primario-sm" data-accion="liquidar"><i class="ti ti-calculator" aria-hidden="true"></i> Liquidar</button>' : ''}${ctx.admin && p.estado === 'LIQUIDADA' ? '<button type="button" class="boton primario-sm" data-accion="ingresar"><i class="ti ti-building-warehouse" aria-hidden="true"></i> Ingresar a bodega</button>' : ''}${ctx.admin && ['REGISTRADA', 'LIQUIDADA', 'INGRESADA'].includes(p.estado) ? '<button type="button" class="boton secundario-sm" data-accion="reversar" title="Deshacer el ingreso a bodega y/o la liquidación"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Reversar</button>' : ''}${ctx.admin && ['REGISTRADA', 'LIQUIDADA'].includes(p.estado) ? '<button type="button" class="boton secundario-sm" data-accion="anular"><i class="ti ti-ban" aria-hidden="true"></i> Anular</button>' : ''}</div></section>
        <div class="cxp-fila"><div class="ec-kpis cxp-kpis">${kpi('Valor CIF', q(C.tot.cif_q), '', dC('Valor CIF'))}${kpi('DAI', q(C.tot.dai_q), '', dC('DAI'))}${kpi('IVA importación (crédito)', q(C.tot.iva_q), '', dC('IVA importación (crédito)'))}${kpi('Gastos al costo', q(C.tot.gastos_q), '', gastos.some((g) => g.al_costo) ? () => ({ ...secGastos(gastos.filter((g) => g.al_costo)), titulo: 'Gastos al costo' }) : null)}${kpi('Costo total', q(C.tot.costo_total_q), 'ec-fin', dC('Costo total'))}${kpi('Costo sobre FOB', C.tot.fob_q ? `+${(((C.tot.costo_total_q / C.tot.fob_q) - 1) * 100).toFixed(1)} %` : '—')}</div>${inc && !inc.flete_comprador && num(p.flete_moneda) ? '<p class="pr-guia pc-rojo"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Con este Incoterm el flete lo paga el vendedor: revisa que no se sume dos veces.</p>' : ''}</div>
        <div class="cxp-cuerpo"><aside class="cxp-lado">${D.lado()}</aside>
          <div class="du-datos cxp-trabajo"><div class="du-tabs" role="tablist">${pest.map((o) => D.tabBtn(T, o)).join('')}${P ? P.herr : ''}</div>${pest.map((o) => D.tabPan(T, o)).join('')}</div></div></div>${ingreso && p.estado === 'LIQUIDADA' ? vistaIngreso(C) : ''}${reversa && ['REGISTRADA', 'LIQUIDADA', 'INGRESADA'].includes(p.estado) ? vistaReversa() : ''}`; mostrarFotos();
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    const leerEnc = (el) => ({ tipo_duca: el.tipo_duca.value, duca: el.duca.value.trim() || null, fecha: el.fecha.value, fecha_llegada: el.fecha_llegada.value || null, proveedor_nombre: el.proveedor_nombre.value.trim().toUpperCase(), factura_exterior: el.factura_exterior.value.trim() || null, pais_origen: el.pais_origen.value.trim().toUpperCase() || null,
      incoterm: el.incoterm.value || null, moneda_id: Number(el.moneda_id.value) || null, tipo_cambio: num(el.tipo_cambio.value) || 1, aduana_id: Number(el.aduana_id.value) || null, agente_id: Number(el.agente_id.value) || null, transportista_id: Number(el.transportista_id.value) || null,
      documento_transporte: el.documento_transporte.value.trim() || null, contenedor: el.contenedor.value.trim() || null, flete_moneda: num(el.flete_moneda.value), seguro_moneda: num(el.seguro_moneda.value), metodo_prorrateo: el.metodo_prorrateo.value, bodega_id: Number(el.bodega_id.value) || null, observaciones: el.observaciones.value.trim() || null,
      proveedor_id: B.proveedores.find((x) => x.nombre_comercial === el.proveedor_nombre.value.trim())?.id || null });
    cont.addEventListener('change', (e) => { if (e.target.matches('[data-foto-l]')) { const fl = e.target.files?.[0]; subirFotoLinea(Number(e.target.dataset.fotoL), fl); e.target.value = ''; return; } if (e.target.closest('.crv')) return; if (e.target.closest('.cin')) { if (e.target.classList.contains('cin-prod')) e.target.classList.toggle('cxi-falta', !e.target.value.trim()); return ingListo(); } if (GL.change(e)) return; if (AX.change(e)) return; if (D.change(e)) return; const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(null); if (!e.target.closest('.bk-filtros')) return; const n = e.target.name; if (n === 'anio') { f.anio = Number(e.target.value) || f.anio; return cargar(null); } if (n === 'estado') { f.estado = e.target.value; return cargar(null); } if (n === 'pol') { nueva = false; return cargar(Number(e.target.value)); } });
    cont.addEventListener('submit', async (e) => {
      if (e.target.matches('.du-etapa-form')) return D.submit(e);
      if (e.target.matches('.cxa-form')) return AX.submit(e);
      e.preventDefault();
      const el = e.target.elements, err = e.target.querySelector('.modal-error');
      if (e.target.matches('.com-enc')) {
        const v = leerEnc(el); if (!v.proveedor_nombre) { err.textContent = 'Escribe el proveedor.'; return; }
        const r = nueva ? await sb.from('com_polizas').insert({ ...v, organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, numero: 0 }).select('id').single() : await sb.from('com_polizas').update(v).eq('id', actual.id).select('id').single();
        if (r.error) { err.textContent = window.UI.traducirError(r.error); return; }
        const conDuca = nueva && D.estado.borrador; if (conDuca) await D.trasCrear(r.data.id);
        nueva = false; if (!conDuca) window.FIN.aviso('Póliza guardada'); return cargar(r.data.id);
      }
      if (e.target.matches('.com-lin')) {
        const t = el.producto.value.trim(); const pr = B.productos.find((x) => etqProd(x) === t || x.codigo_producto === t);
        if (!num(el.cantidad.value) || !num(el.fob.value)) { err.textContent = 'Escribe la cantidad y el valor FOB.'; return; }
        const { error } = await sb.from('com_poliza_lineas').insert({ poliza_id: actual.id, linea: lineas.length + 1, producto_id: pr?.id || null, descripcion: (el.descripcion.value.trim() || pr?.nombre || t || 'PRODUCTO').toUpperCase(), partida_id: Number(el.partida.value) || null, cantidad: num(el.cantidad.value), peso: num(el.peso.value), fob_moneda: num(el.fob.value), lote: el.lote.value.trim() || null, fecha_vencimiento: el.vence.value || null });
        if (error) { err.textContent = window.UI.traducirError(error); return; }
        return cargar();
      }
      if (e.target.matches('.com-gas')) {
        if (!num(el.monto.value)) return window.FIN.aviso('Escribe el monto');
        const { error } = await sb.from('com_gastos').insert({ poliza_id: actual.id, tipo: el.tipo.value, proveedor: el.proveedor.value.trim() || null, documento: el.documento.value.trim() || null, fecha: fmt.hoy(), monto_q: num(el.monto.value), iva_q: num(el.iva.value), al_costo: el.costo.checked });
        if (error) return window.FIN.aviso(window.UI.traducirError(error));
        return cargar();
      }
    });
    cont.addEventListener('click', async (e) => {
      const fc = e.target.closest('.cxf-cel');
      if (fc) { const v = e.target.closest('[data-foto-ver]'), qx = e.target.closest('[data-foto-q]'); if (v) verFoto(Number(v.dataset.fotoVer)); else if (qx) await quitarFotoLinea(Number(qx.dataset.fotoQ)); return; }
      if (e.target.closest('[data-cg]')) return GL.click(e);
      if (e.target.closest('[data-duca]')) return D.click(e);
      if (e.target.closest('[data-adj]')) return AX.click(e);
      const ex = e.target.closest('[data-exp]'); if (ex) return actual ? exportar(cfgCosto(), ex.dataset.exp) : null;
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'nueva') { nueva = true; actual = null; D.limpiar(); return pintar(); }
      if (a === 'cancelar') { nueva = false; D.limpiar(); return cargar(); }
      if (a === 'liquidar') { const C = costear(actual, lineas, gastos, B); if (!lineas.length) return window.FIN.aviso('Agrega los productos'); if (!confirm(`¿Liquidar la póliza ${actual.numero}?\n\nCIF ${q(C.tot.cif_q)} · DAI ${q(C.tot.dai_q)} · IVA ${q(C.tot.iva_q)} · gastos ${q(C.tot.gastos_q)}\nCosto total ${q(C.tot.costo_total_q)}`)) return; const { error } = await sb.rpc('com_liquidar_poliza', { p_id: actual.id, p_lineas: C.lineas, p_totales: C.tot }); if (error) return window.FIN.aviso(window.UI.traducirError(error)); window.FIN.aviso('Póliza liquidada'); return cargar(); }
      if (a === 'ingresar') return abrirIngreso();
      if (a === 'reversar') { reversa = { poliza: actual.id }; return pintar(); }
      if (a === 'rev-x') { reversa = null; return pintar(); }
      if (a === 'rev-ok') return hacerReversa();
      if (a === 'ing-x') { ingreso = null; return pintar(); }
      if (a === 'ing-ok') return cargarIngreso();
      if (a === 'ing-etq') return etiquetasFila(Number(e.target.closest('[data-etq]').dataset.etq));
      if (a === 'ing-etq-todas') return etiquetasTodas();
      if (a === 'anular') { const m = prompt('Motivo de la anulación:'); if (!m) return; const { error } = await sb.rpc('com_anular_poliza', { p_id: actual.id, p_motivo: m }); if (error) return window.FIN.aviso(window.UI.traducirError(error)); return cargar(); }
      const trl = e.target.closest('tr[data-l]'); if (trl && ctx.admin && actual?.estado === 'REGISTRADA') { if (!confirm('¿Quitar el producto de la póliza?')) return; await sb.from('com_poliza_lineas').delete().eq('id', Number(trl.dataset.l)); return cargar(); }
      const trg = e.target.closest('tr[data-g]'); if (trg && ctx.admin && actual?.estado === 'REGISTRADA') { if (!confirm('¿Quitar el gasto?')) return; await sb.from('com_gastos').delete().eq('id', Number(trg.dataset.g)); return cargar(); }
    });
    iniciar();
  }
  if (window.COM_DUCA) window.COM_DUCA._exportar = exportar;
  // Utilidades para las pantallas de integración (comercio_integracion.js).
  window.COM_EXT = { detPoliza, detPolizas, detExportacion, detExportaciones, productoAutoDe, adjuntosDoc, baseComercio, costear, participacion, repartir, tabla, exportar, marca, kpi, leerTodo, botonesExp, empresaDe, faltaScript, etqProd, col, q, r2, r4, num, sum, MES, M3, G };
  window.PANTALLAS['com-polizas'] = (cont) => polizas(cont, 'REG');
  window.PANTALLAS['com-liquidacion'] = (cont) => polizas(cont, 'LIQ');

  // ===================== Exportaciones =====================
  // Exportaciones: comercio_exportaciones.js (script 527).

  // ===================== Embarques =====================
  window.PANTALLAS['com-embarques'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Embarques', icono: 'ti-ship', clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: 'Import. y export. · Registros' });
    const pv = window.PROV.usar(ctx, cont, () => cargar());
    const { sb } = ctx;
    const ESTADOS = ['PROGRAMADO', 'EN TRÁNSITO', 'EN PUERTO', 'EN ADUANA', 'LIBERADO', 'ENTREGADO'];
    let B = null, ems = [], pols = [], exps = [], ver = 'ACTIVOS';
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-ship'); return; }
      try { B = await baseComercio(ctx); } catch (e) { return faltaScript(ctx, e); }
      const [e1, p1, x1] = await Promise.all([sb.from('com_embarques').select('*').eq('localidad_id', ctx.sel.loc).order('numero', { ascending: false }), sb.from('com_polizas').select('id, numero, proveedor_id, proveedor_nombre').eq('localidad_id', ctx.sel.loc).neq('estado', 'ANULADA').order('numero', { ascending: false }).limit(200), sb.from('com_exportaciones').select('id, numero, cliente_nombre').eq('localidad_id', ctx.sel.loc).neq('estado', 'ANULADA').order('numero', { ascending: false }).limit(200)]);
      pols = p1.data || []; ems = (e1.data || []).filter((x) => !pv.activo || (x.poliza_id && pv.pasa(pols.find((p) => p.id === x.poliza_id)))); exps = x1.data || [];
      ctx.filtros(`<label class="campo"><span>Mostrar</span><select name="ver">${['ACTIVOS', 'ENTREGADOS', 'TODOS'].map((x) => `<option ${ver === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>`, botonesExp);
      pintar();
    }
    const cfg = () => { const ls = ems.filter((x) => ver === 'TODOS' || (ver === 'ENTREGADOS' ? x.estado === 'ENTREGADO' : x.estado !== 'ENTREGADO'));
      return { titulo: 'Seguimiento de embarques', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Embarques', archivo: 'embarques', parametros: [`Empresa: ${empresaDe(ctx)}`, `Mostrar: ${ver}`, ...pv.par()],
        columnas: [col('No.', 'entero', 6), col('Tipo', 'texto', 12), col('Documento', 'texto', 20), col('Transportista', 'texto', 22), col('BL / guía', 'texto', 16), col('Contenedor', 'texto', 14), col('Origen', 'texto', 16), col('Destino', 'texto', 16), col('Embarque', 'texto', 11), col('ETA', 'texto', 11), col('Estado', 'texto', 12), col('Último evento', 'texto', 30)],
        filas: ls.map((x) => { const ult = (Array.isArray(x.bitacora) ? x.bitacora : []).slice(-1)[0]; return { valores: [x.numero, x.tipo, x.poliza_id ? `Póliza ${pols.find((p) => p.id === x.poliza_id)?.numero ?? ''}` : x.exportacion_id ? `Exportación ${exps.find((p) => p.id === x.exportacion_id)?.numero ?? ''}` : '', B.transportistas.find((t) => t.id === x.transportista_id)?.nombre || '', x.documento_transporte || '', x.contenedor || '', x.puerto_origen || '', x.puerto_destino || '', fmt.fechaDia(x.fecha_embarque), fmt.fechaDia(x.eta), `¤${x.estado}`, ult ? `${ult.fecha} · ${ult.estado}${ult.nota ? ` · ${ult.nota}` : ''}` : ''], attr: `data-e="${x.id}"` }; }) }; };
    function pintar() {
      const c = cfg(), hoy = fmt.hoy();
      const kE = (t, fn, cls = '') => { const xs = ems.filter(fn); return kpi(t, xs.length, cls, xs.length ? () => ({ titulo: t, columnas: [dcol('No.'), dcol('Documento'), dcol('Transportista'), dcol('Contenedor'), dcol('ETA'), dcol('Estado')],
        filas: xs.map((x) => ({ valores: [String(x.numero), x.poliza_id ? `Póliza ${pols.find((p) => p.id === x.poliza_id)?.numero ?? ''}` : x.exportacion_id ? `Exportación ${exps.find((p) => p.id === x.exportacion_id)?.numero ?? ''}` : '', B.transportistas.find((y) => y.id === x.transportista_id)?.nombre || '', x.contenedor || '', fmt.fechaDia(x.eta), x.estado], det: x.poliza_id ? detPoliza(x.poliza_id) : x.exportacion_id ? detExportacion(x.exportacion_id) : null })), total: [`Total (${xs.length})`, '', '', '', '', ''] }) : null); };
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="ec-kpis">${kE('Embarques activos', (x) => x.estado !== 'ENTREGADO')}${kE('En tránsito', (x) => x.estado === 'EN TRÁNSITO')}${kE('En aduana', (x) => ['EN PUERTO', 'EN ADUANA'].includes(x.estado))}${kE('Con ETA vencida', (x) => x.eta && x.eta < hoy && !['LIBERADO', 'ENTREGADO'].includes(x.estado), 'ec-alerta')}</div>
        ${ctx.admin ? `<form class="pf-modform com-emb" novalidate><label class="campo"><span>Tipo</span><select name="tipo"><option>IMPORTACIÓN</option><option>EXPORTACIÓN</option></select></label><label class="campo"><span>Póliza / exportación</span><select name="doc"><option value="">—</option>${pols.map((p) => `<option value="P${p.id}">Póliza ${p.numero} · ${esc(p.proveedor_nombre)}</option>`).join('')}${exps.map((p) => `<option value="E${p.id}">Exportación ${p.numero} · ${esc(p.cliente_nombre)}</option>`).join('')}</select></label><label class="campo"><span>Transportista</span><select name="tr"><option value="">—</option>${B.transportistas.map((t) => `<option value="${t.id}">${esc(t.nombre)}</option>`).join('')}</select></label><label class="campo"><span>BL / guía</span><input name="bl"></label><label class="campo"><span>Contenedor</span><input name="cont"></label><label class="campo"><span>Origen</span><input name="origen"></label><label class="campo"><span>Destino</span><input name="destino"></label><label class="campo"><span>Fecha de embarque</span><input type="date" name="fe"></label><label class="campo"><span>ETA</span><input type="date" name="eta"></label><button type="submit" class="boton primario-sm"><i class="ti ti-plus" aria-hidden="true"></i> Registrar embarque</button></form>` : ''}
        <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Toca un embarque para avanzar su estado (programado › en tránsito › en puerto › en aduana › liberado › entregado) y anotar el evento en su bitácora.</p>${tabla(c, false)}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(); if (e.target.name === 'ver' && e.target.closest('.bk-filtros')) { ver = e.target.value; pintar(); } });
    cont.addEventListener('submit', async (e) => {
      if (!e.target.matches('.com-emb')) return; e.preventDefault(); const el = e.target.elements, d = el.doc.value;
      const { error } = await sb.from('com_embarques').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, numero: 0, tipo: el.tipo.value, poliza_id: d.startsWith('P') ? Number(d.slice(1)) : null, exportacion_id: d.startsWith('E') ? Number(d.slice(1)) : null, transportista_id: Number(el.tr.value) || null, documento_transporte: el.bl.value.trim() || null, contenedor: el.cont.value.trim() || null, puerto_origen: el.origen.value.trim().toUpperCase() || null, puerto_destino: el.destino.value.trim().toUpperCase() || null, fecha_embarque: el.fe.value || null, eta: el.eta.value || null, estado: el.fe.value ? 'EN TRÁNSITO' : 'PROGRAMADO', bitacora: [{ fecha: fmt.hoy(), estado: el.fe.value ? 'EN TRÁNSITO' : 'PROGRAMADO', nota: 'Registro del embarque', usuario: window.FIN.perfil()?.usuario || '' }] });
      if (error) return window.FIN.aviso(window.UI.traducirError(error)); cargar();
    });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      const tr = e.target.closest('tr[data-e]'); if (!tr || !ctx.admin) return;
      const x = ems.find((y) => String(y.id) === tr.dataset.e); const k = ESTADOS.indexOf(x.estado); if (k >= ESTADOS.length - 1) return window.FIN.aviso('El embarque ya fue entregado');
      const nuevo = ESTADOS[k + 1]; const nota = prompt(`Avanzar el embarque ${x.numero} a «${nuevo}». Nota del evento:`, ''); if (nota == null) return;
      const { error } = await sb.from('com_embarques').update({ estado: nuevo, fecha_llegada: nuevo === 'EN PUERTO' ? fmt.hoy() : x.fecha_llegada, bitacora: [...(x.bitacora || []), { fecha: fmt.hoy(), estado: nuevo, nota: nota.trim(), usuario: window.FIN.perfil()?.usuario || '' }] }).eq('id', x.id);
      if (error) return window.FIN.aviso(window.UI.traducirError(error)); cargar();
    });
    iniciar();
  };

  // ===================== Reportes =====================
  const DEF = { 'com-importaciones-periodo': 'Importaciones por período', 'com-costo-poliza': 'Costo por póliza', 'com-exportaciones-destino': 'Exportaciones por destino', 'com-tributos-aduana': 'Tributos de aduana', 'com-recibos-pendientes': 'Recibos pendientes de factura' };
  function reporte(cont, id) {
    const ctx = montar(cont, { titulo: DEF[id], icono: 'ti-report', clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: 'Import. y export. · Reportes' });
    const pv = window.PROV.usar(ctx, cont, () => cargar(), { si: () => id !== 'com-exportaciones-destino' });
    const { sb } = ctx;
    const REC = id === 'com-recibos-pendientes';
    const f = { desde: REC ? '' : `${new Date().getFullYear()}-01-01`, hasta: fmt.hoy(), graficas: true, estado: 'PENDIENTE' };
    let B = null, cfg = null;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-report'); return; }
      ctx.filtros(`<label class="campo"><span>Desde</span><input type="date" name="desde" value="${f.desde}"></label><label class="campo"><span>Hasta</span><input type="date" name="hasta" value="${f.hasta}"></label>${REC ? `<label class="campo"><span>Estado</span><select name="estado">${[['PENDIENTE', 'Pendientes de factura'], ['LIQUIDADO', 'Liquidados con factura'], ['TODOS', 'Todos (sin anulados)']].map(([v, t]) => `<option value="${v}" ${f.estado === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}<label class="pc-check"><input type="checkbox" name="graficas" ${f.graficas ? 'checked' : ''}> Gráficas</label>`, botonesExp);
      try {
        B = await baseComercio(ctx);
        if (REC) {
          // Recibos de gastos (pagos sin factura) agrupados por póliza / DUCA, con su detalle, pago y antigüedad.
          let qy = sb.from('com_recibos').select('*').eq('localidad_id', ctx.sel.loc).lte('fecha', `${f.hasta}T23:59:59-06:00`).order('fecha');
          qy = f.estado === 'TODOS' ? qy.neq('estado', 'ANULADO') : qy.eq('estado', f.estado);
          if (f.desde) qy = qy.gte('fecha', `${f.desde}T00:00:00-06:00`);
          const rq = await pv.q(qy); if (rq.error) throw rq.error; const rs = rq.data || [];
          const rid = rs.map((r) => r.id), pid = [...new Set(rs.map((r) => r.poliza_id))];
          const ls = rid.length ? await leerTodo(() => sb.from('com_recibo_lineas').select('*').in('recibo_id', rid).order('linea')) : [];
          const ps = pid.length ? (await sb.from('com_polizas').select('id, numero, duca, fecha, proveedor_nombre, estado, aduana_id').in('id', pid)).data || [] : [];
          const ad = (i) => B.aduanas.find((a) => a.id === i)?.nombre || '';
          const dia = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guatemala' }).format(new Date(t));
          const hoy = new Date(`${fmt.hoy()}T00:00:00`), dias = (r) => Math.max(0, Math.round((hoy - new Date(`${dia(r.fecha)}T00:00:00`)) / 864e5));
          const det = (r) => ls.filter((l) => l.recibo_id === r.id).map((l) => `${l.tipo}${l.descripcion ? ` (${l.descripcion})` : ''}: ${q(l.monto)}${l.al_costo ? '' : ' · no al costo'}`).join(' · ');
          const fac = (r) => r.estado === 'LIQUIDADO' ? [[r.factura_serie, r.factura_numero].filter(Boolean).join('-'), r.factura_fecha ? fmt.fechaDia(r.factura_fecha) : ''].filter(Boolean).join(' · ') : 'Pendiente';
          const detRecs = (titulo, xs) => () => { const s = secRecibos(xs); return { ...s, titulo, columnas: [dcol('Póliza'), ...s.columnas], filas: s.filas.map((l, i) => ({ ...l, valores: [String(ps.find((p) => p.id === xs[i].poliza_id)?.numero ?? ''), ...l.valores] })) }; };
          const filas = [];
          ps.sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)) || a.numero - b.numero).forEach((p) => {
            const xs = rs.filter((r) => r.poliza_id === p.id).sort((a, b) => a.numero - b.numero);
            filas.push({ valores: [`Póliza ${p.numero} · DUCA ${p.duca || 'sin número'} · ${p.proveedor_nombre || ''} · ${fmt.fechaDia(p.fecha)}${ad(p.aduana_id) ? ` · ${ad(p.aduana_id)}` : ''} · ${p.estado}`], tipo: 'grupo', combinar: true });
            xs.forEach((r) => filas.push({ valores: [r.numero, fmt.fechaDia(dia(r.fecha)), r.proveedor_nombre, r.nit || '', det(r), [r.forma_pago, r.referencia_pago].filter(Boolean).join(' · '), r2(r.total), r.estado === 'PENDIENTE' ? dias(r) : '', fac(r), r.creado_por_nombre || r.usuario || '', r.observaciones || ''], det: detRecibo(r) }));
            filas.push({ valores: [`Total póliza ${p.numero} (${xs.length} recibo${xs.length === 1 ? '' : 's'})`, '', '', '', '', '', r2(sum(xs.map((r) => r.total))), '', '', '', ''], tipo: 'subtotal', det: detRecs(`Recibos de la póliza ${p.numero}`, xs) });
          });
          if (rs.length) filas.push({ valores: [`Total (${rs.length} recibo${rs.length === 1 ? "" : "s"} en ${ps.length} póliza${ps.length === 1 ? "" : "s"})`, '', '', '', '', '', r2(sum(rs.map((r) => r.total))), '', '', '', ''], tipo: 'total', det: detRecs(DEF[id], rs) });
          const porProv = [...rs.reduce((m, r) => m.set(r.proveedor_nombre, (m.get(r.proveedor_nombre) || 0) + num(r.total)), new Map())].map(([k, v]) => ({ etiqueta: k, valor: v, texto: q(v) })).sort((a, b) => b.valor - a.valor);
          const tramos = [['0 a 30 días', 0, 30], ['31 a 60 días', 31, 60], ['61 a 90 días', 61, 90], ['Más de 90 días', 91, 1e9]].map(([t, a, b]) => { const v = sum(rs.filter((r) => r.estado === 'PENDIENTE' && dias(r) >= a && dias(r) <= b).map((r) => r.total)); return { etiqueta: t, valor: v, texto: q(v) }; });
          const est = { PENDIENTE: 'Pendientes de factura', LIQUIDADO: 'Liquidados con factura', TODOS: 'Todos (sin anulados)' }[f.estado];
          cfg = { titulo: DEF[id], orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Recibos', archivo: `recibos_${f.estado.toLowerCase()}_${f.hasta}`,
            parametros: [`Empresa: ${empresaDe(ctx)}`, f.desde ? `Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}` : `Hasta el ${fmt.fechaDia(f.hasta)}`, est],
            columnas: [col('Recibo', 'entero', 8), col('Fecha emisión', 'texto', 11), col('Proveedor', 'texto', 26), col('NIT', 'texto', 11), col('Detalle del gasto', 'texto', 40), col('Pago', 'texto', 18), col('Valor Q', 'monto', 13), col('Días pendiente', 'entero', 9), col('Factura', 'texto', 16), col('Registrado por', 'texto', 14), col('Observaciones', 'texto', 24)],
            filas: rs.length ? filas : [], vacio: f.estado === 'PENDIENTE' ? 'No hay recibos pendientes de factura.' : 'No hay recibos con ese filtro.',
            graficas: rs.length ? [G().barras('Valor por proveedor (Q)', porProv), ...(f.estado === 'LIQUIDADO' ? [] : [G().barras('Antigüedad de los pendientes (Q)', tramos)])] : [] };
        } else if (id === 'com-exportaciones-destino') {
          const xs = (await sb.from('com_exportaciones').select('*').eq('localidad_id', ctx.sel.loc).neq('estado', 'ANULADA').gte('fecha', f.desde).lte('fecha', f.hasta)).data || [];
          const g = new Map(); xs.forEach((x) => { const a = g.get(x.pais_destino) || []; a.push(x); g.set(x.pais_destino, a); });
          const tot = sum(xs.map((x) => x.valor_q));
          const filas = [...g.entries()].map(([pais, a]) => ({ valores: [pais, a.length, r2(sum(a.map((x) => x.valor_fob))), r2(sum(a.map((x) => x.valor_q))), tot ? sum(a.map((x) => x.valor_q)) / tot : 0], det: detExportaciones(`Exportaciones a ${pais}`, a) })).sort((a, b) => b.valores[3] - a.valores[3]);
          filas.push({ valores: ['Total', xs.length, r2(sum(xs.map((x) => x.valor_fob))), r2(tot), tot ? 1 : 0], tipo: 'total', det: detExportaciones(DEF[id], xs) });
          cfg = { titulo: DEF[id], orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Exportaciones', archivo: 'exportaciones_destino', parametros: [`Empresa: ${empresaDe(ctx)}`, `Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`], columnas: [col('País de destino', 'texto', 28), col('Exportaciones', 'entero', 12), col('Valor FOB (moneda)', 'monto', 16), col('Valor Q', 'monto', 16), col('%', 'porcentaje', 8)], filas, vacio: 'No hay exportaciones en el período.',
            graficas: [G().barras('Exportaciones por país (Q)', [...g.entries()].map(([p, a]) => ({ etiqueta: p, valor: sum(a.map((x) => x.valor_q)), texto: q(sum(a.map((x) => x.valor_q))) })).sort((a, b) => b.valor - a.valor))] };
        } else {
          const ps = (await pv.q(sb.from('com_polizas').select('*')).eq('localidad_id', ctx.sel.loc).in('estado', ['LIQUIDADA', 'INGRESADA']).gte('fecha', f.desde).lte('fecha', f.hasta).order('fecha')).data || [];
          const ad = (i) => B.aduanas.find((a) => a.id === i)?.nombre || 'SIN ADUANA';
          if (id === 'com-importaciones-periodo') {
            const porM = new Map(); ps.forEach((p) => { const k = p.fecha.slice(0, 7); const a = porM.get(k) || []; a.push(p); porM.set(k, a); });
            const filas = [];
            [...porM.entries()].forEach(([k, a]) => { filas.push({ valores: [`${MES[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`], tipo: 'grupo', combinar: true }); a.forEach((p) => filas.push({ valores: [fmt.fechaDia(p.fecha), `${p.numero} · ${p.duca || ''}`, p.proveedor_nombre, ad(p.aduana_id), r2(p.cif_q), r2(p.dai_q), r2(p.iva_q), r2(p.gastos_q), r2(p.costo_total_q), `¤${p.estado}`], det: detPoliza(p.id) })); filas.push({ valores: ['Subtotal', '', '', '', ...['cif_q', 'dai_q', 'iva_q', 'gastos_q', 'costo_total_q'].map((c) => r2(sum(a.map((p) => p[c])))), ''], tipo: 'subtotal', det: detPolizas(`Importaciones de ${MES[Number(k.slice(5)) - 1]} ${k.slice(0, 4)}`, a) }); });
            filas.push({ valores: [`Total (${ps.length} pólizas)`, '', '', '', ...['cif_q', 'dai_q', 'iva_q', 'gastos_q', 'costo_total_q'].map((c) => r2(sum(ps.map((p) => p[c])))), ''], tipo: 'total', det: detPolizas(DEF[id], ps) });
            cfg = { titulo: DEF[id], orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Importaciones', archivo: 'importaciones_periodo', parametros: [`Empresa: ${empresaDe(ctx)}`, `Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`], columnas: [col('Fecha', 'texto', 11), col('Póliza / DUCA', 'texto', 18), col('Proveedor', 'texto', 30), col('Aduana', 'texto', 20), col('CIF Q', 'monto', 14), col('DAI Q', 'monto', 12), col('IVA Q', 'monto', 12), col('Gastos Q', 'monto', 12), col('Costo Q', 'monto', 14), col('Estado', 'texto', 11)], filas: ps.length ? filas : [], vacio: 'No hay pólizas liquidadas en el período.',
              graficas: [G().columnas('Costo de importaciones por mes (Q)', [...porM.keys()].map((k) => M3[Number(k.slice(5)) - 1]), [{ nombre: 'Costo', color: G().COLORES.AZUL, valores: [...porM.values()].map((a) => sum(a.map((p) => p.costo_total_q))) }])] };
          } else if (id === 'com-tributos-aduana') {
            const detTrib = (titulo, xs) => () => ({ titulo, columnas: [dcol('Póliza'), dcol('DUCA'), dcol('Fecha'), dcol('Proveedor'), dcol('CIF Q', 'monto'), dcol('DAI Q', 'monto'), dcol('IVA Q', 'monto'), dcol('Total tributos Q', 'monto')], total: true,
              filas: xs.map((p) => ({ valores: [String(p.numero), p.duca || '', fmt.fechaDia(p.fecha), p.proveedor_nombre || '', r2(p.cif_q), r2(p.dai_q), r2(p.iva_q), r2(num(p.dai_q) + num(p.iva_q))], det: detPoliza(p.id) })) });
            const g = new Map(); ps.forEach((p) => { const k = `${p.fecha.slice(0, 7)}|${ad(p.aduana_id)}`; const a = g.get(k) || { dai: 0, iva: 0, cif: 0, n: 0, ps: [] }; a.ps.push(p); a.dai += num(p.dai_q); a.iva += num(p.iva_q); a.cif += num(p.cif_q); a.n++; g.set(k, a); });
            const filas = [...g.entries()].map(([k, a]) => { const [m, adu] = k.split('|'); return { valores: [`${MES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`, adu, a.n, r2(a.cif), r2(a.dai), r2(a.iva), r2(a.dai + a.iva)], det: detTrib(`${MES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)} · ${adu}`, a.ps) }; });
            filas.push({ valores: ['Total', '', ps.length, r2(sum(ps.map((p) => p.cif_q))), r2(sum(ps.map((p) => p.dai_q))), r2(sum(ps.map((p) => p.iva_q))), r2(sum(ps.map((p) => num(p.dai_q) + num(p.iva_q))))], tipo: 'total', det: detTrib(DEF[id], ps) });
            cfg = { titulo: DEF[id], orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Tributos', archivo: 'tributos_aduana', parametros: [`Empresa: ${empresaDe(ctx)}`, `Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`, 'El IVA de importación es crédito fiscal del período'], columnas: [col('Mes', 'texto', 16), col('Aduana', 'texto', 26), col('Pólizas', 'entero', 9), col('CIF Q', 'monto', 15), col('DAI Q', 'monto', 13), col('IVA Q', 'monto', 13), col('Total tributos Q', 'monto', 15)], filas: ps.length ? filas : [], vacio: 'No hay pólizas liquidadas en el período.',
              graficas: [G().barras('Tributos por aduana (Q)', [...ps.reduce((m, p) => m.set(ad(p.aduana_id), (m.get(ad(p.aduana_id)) || 0) + num(p.dai_q) + num(p.iva_q)), new Map())].map(([k, v]) => ({ etiqueta: k, valor: v, texto: q(v) })))] };
          } else {
            const ids = ps.map((p) => p.id); const ls = ids.length ? await leerTodo(() => sb.from('com_poliza_lineas').select('*').in('poliza_id', ids).order('id')) : [];
            const filas = [];
            ps.forEach((p) => { const xs = ls.filter((l) => l.poliza_id === p.id); filas.push({ valores: [`Póliza ${p.numero} · ${p.duca || ''} · ${p.proveedor_nombre} · ${fmt.fechaDia(p.fecha)}`], tipo: 'grupo', combinar: true }); xs.forEach((l) => filas.push({ valores: [l.descripcion, num(l.cantidad), r2(l.fob_q), r2(num(l.flete_q) + num(l.seguro_q)), r2(l.dai_q), r2(l.gastos_q), r2(l.costo_total_q), r4(l.costo_unitario_q), num(l.fob_q) ? num(l.costo_total_q) / num(l.fob_q) - 1 : ''], det: detLineaPol(l) })); filas.push({ valores: ['Total de la póliza', '', r2(sum(xs.map((l) => l.fob_q))), r2(sum(xs.map((l) => num(l.flete_q) + num(l.seguro_q)))), r2(sum(xs.map((l) => l.dai_q))), r2(sum(xs.map((l) => l.gastos_q))), r2(sum(xs.map((l) => l.costo_total_q))), '', ''], tipo: 'subtotal', det: detPoliza(p.id) }); });
            cfg = { titulo: DEF[id], orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Costo por poliza', archivo: 'costo_por_poliza', parametros: [`Empresa: ${empresaDe(ctx)}`, `Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`], columnas: [col('Producto', 'texto', 34), col('Cantidad', 'numero', 10), col('FOB Q', 'monto', 13), col('Flete y seguro Q', 'monto', 13), col('DAI Q', 'monto', 12), col('Gastos Q', 'monto', 12), col('Costo Q', 'monto', 14), col('Unitario Q', 'numero', 12), col('Recargo sobre FOB', 'porcentaje', 11)], filas, vacio: 'No hay pólizas liquidadas en el período.' };
          }
        }
        cfg.parametros.push(...pv.par());
      } catch (e) { return faltaScript(ctx, e); }
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="cl-banda">${esc(cfg.titulo)} · ${esc(cfg.parametros.join(' · '))}</div>${tabla(cfg, f.graficas)}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(); const n = e.target.name; if (['desde', 'hasta'].includes(n)) { f[n] = e.target.value || (REC && n === 'desde' ? '' : f[n]); return cargar(); } if (n === 'estado') { f.estado = e.target.value; return cargar(); } if (n === 'graficas') { f.graficas = e.target.checked; return cargar(); } });
    cont.addEventListener('click', (e) => { const ex = e.target.closest('[data-exp]'); if (ex) exportar(cfg, ex.dataset.exp, f.graficas); });
    iniciar();
  }
  Object.keys(DEF).forEach((k) => { window.PANTALLAS[k] = (cont) => reporte(cont, k); });
})();
