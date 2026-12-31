// Compras · Procesos · Cuentas x Pagar · Antigüedad de saldos de proveedores.
//   Saldo de cada compra a una fecha de corte (lo pendiente hoy + los abonos posteriores al corte), repartido por días de mora
//   en tramos (por vencer, 1-30, 31-60, 61-90, 91-120, 121-180 y más de 180; o el corto de 30-60-90), de una empresa o de
//   todas las de la organización. Indicadores (saldo, vencido, plazo promedio de pago, lo que vence en 7 días), barra de
//   mora, detalle por proveedor, tipo de proveedor o documento ordenado por lo vencido, alertas y al final un consolidado
//   general (por empresa, tipo de proveedor y moneda, con el % de cada tramo). Vista de gráficas, PDF y Excel.
//   Los montos se presentan en quetzales al tipo de cambio de cada compra, o en su moneda de origen.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};

  const TRAMOS = {
    LARGO: [['Por vencer', -Infinity, 0], ['1-30', 1, 30], ['31-60', 31, 60], ['61-90', 61, 90], ['91-120', 91, 120], ['121-180', 121, 180], ['Más de 180', 181, Infinity]],
    CORTO: [['Por vencer', -Infinity, 0], ['1-30', 1, 30], ['31-60', 31, 60], ['61-90', 61, 90], ['Más de 90', 91, Infinity]]
  };
  // Colores fijos (se imprimen igual): verde lo que está por vencer y de ámbar a rojo oscuro según la mora.
  const COLORES = ['#1f9d74', '#e0a030', '#e07b39', '#d0522c', '#b42318', '#8c1d18', '#5c1210'];
  const AGRUPAR = [['PROVEEDOR', 'PROVEEDOR'], ['TIPO', 'TIPO DE PROVEEDOR'], ['DOCUMENTO', 'DOCUMENTO']];
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const sumar = (d, n) => { const x = new Date(`${d}T12:00:00`); x.setDate(x.getDate() + Number(n || 0)); return x.toLocaleDateString('en-CA'); };
  const diasEntre = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);
  const pct = (v, t) => (t > 0.004 ? `${((v / t) * 100).toFixed(1)}%` : '0.0%');
  const docTxt = (c) => [c.serie, c.documento].filter(Boolean).join('-') || `Compra ${c.numero}`;

  async function leerTodo(hacer) {
    const out = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await hacer().range(i, i + 999);
      if (error) throw error;
      out.push(...(data || [])); if (!data || data.length < 1000) break;
    }
    return out;
  }
  async function porPartes(ids, leer) { const out = []; for (let i = 0; i < ids.length; i += 300) out.push(...(await leer(ids.slice(i, i + 300)))); return out; }

  // sinPantalla { ctx, f }: devuelve solo el contenido del reporte (Reportes gerenciales).
  window.PANTALLAS['cxp-antiguedad'] = function (cont, _m, sinPantalla) {
    const ctx = sinPantalla ? { ...sinPantalla.ctx, localidades: [sinPantalla.ctx.localidad(sinPantalla.ctx.sel.loc)], organizaciones: [], filtros() {}, pDet: {} } : montar(cont, { titulo: 'Antigüedad de saldos', icono: 'ti-hourglass', clase: 'bk-movimientos bm-solo cx-rep cx-antiguedad', grupo: 'Compras · Procesos' });
    const { sb } = ctx;
    const hoy = fmt.hoy();
    const f = { corte: hoy, ambito: 'EMPRESA', base: 'VENCE', tramos: 'LARGO', moneda: 'Q', agrupar: 'PROVEEDOR', tipo: '', proveedor: '', vista: 'TABLA', ...(sinPantalla?.f || {}) };
    let docs = [], compras365 = 0, tipos = [], cargado = '', turno = 0;
    const T = () => TRAMOS[f.tramos];
    const tramoDe = (mora) => T().findIndex(([, a, b]) => mora >= a && mora <= b);
    const alerta = () => (f.tramos === 'LARGO' ? 120 : 90);
    const empresaTxt = (id) => { const e = ctx.localidad(id); return e ? `${e.codigo} · ${e.nombre_comercial}` : ''; };
    const empresas = () => (f.ambito === 'TODAS' ? ctx.localidades.filter((x) => x.organizacion_id === ctx.sel.org) : ctx.localidades.filter((x) => x.id === ctx.sel.loc));
    const ambitoTxt = () => (f.ambito === 'TODAS' ? `Todas las empresas de ${(ctx.organizaciones.find((o) => o.id === ctx.sel.org) || {}).nombre || 'la organización'}` : empresaTxt(ctx.sel.loc));
    const iso = (id) => ctx.moneda(id)?.iso || 'GTQ';

    function pintarFiltros() {
      const sl = (n, ops, val) => `<select name="${n}">${ops.map(([x, t]) => `<option value="${esc(x)}" ${String(val) === String(x) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
      ctx.filtros(`
        <label class="campo"><span>Saldo al</span><input type="date" name="corte" value="${f.corte}" max="${hoy}"></label>
        <label class="campo"><span>Alcance</span>${sl('ambito', [['EMPRESA', 'ESTA EMPRESA'], ['TODAS', 'TODAS (CONSOLIDADO)']], f.ambito)}</label>
        <label class="campo"><span>Días desde</span>${sl('base', [['VENCE', 'FECHA DE VENCIMIENTO'], ['DOCUMENTO', 'FECHA DEL DOCUMENTO']], f.base)}</label>
        <label class="campo"><span>Tramos</span>${sl('tramos', [['LARGO', '30-60-90-120-180'], ['CORTO', '30-60-90']], f.tramos)}</label>
        <label class="campo"><span>Moneda</span>${sl('moneda', [['Q', 'TODO EN QUETZALES'], ['ORIGEN', 'MONEDA DE ORIGEN']], f.moneda)}</label>
        <label class="campo"><span>Agrupar por</span>${sl('agrupar', AGRUPAR, f.agrupar)}</label>
        <label class="campo"><span>Tipo proveedor</span>${sl('tipo', [['', 'TODOS'], ...tipos.map((t) => [t, t])], f.tipo)}</label>
        <label class="campo cx-prov"><span>Proveedor</span><input type="search" name="proveedor" autocomplete="off" value="${esc(f.proveedor)}" placeholder="TODOS · nombre, NIT o código"></label>`,
        `<button type="button" class="boton secundario-sm" data-accion="vista" title="Cambiar entre la tabla y las gráficas"><i class="ti ${f.vista === 'TABLA' ? 'ti-chart-bar' : 'ti-table'}" aria-hidden="true"></i> ${f.vista === 'TABLA' ? 'Gráficas' : 'Tabla'}</button>
         <button type="button" class="boton secundario-sm bca-pdf" data-accion="pdf"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button>
         <button type="button" class="boton cqc-excel" data-accion="excel"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>`);
    }

    async function iniciar() { if (!(await ctx.cargarBase())) return; pintarFiltros(); await consultar(); }

    // Compras de una empresa con saldo al corte: lo pendiente hoy más lo abonado después del corte.
    async function leerEmpresa(L) {
      const fin = f.corte;
      const [provs, cs] = await Promise.all([
        leerTodo(() => sb.from('proveedores').select('id, codigo, nit, nombre_comercial, tipo_proveedor_id, dias_credito').eq('localidad_id', L.id).order('id')),
        leerTodo(() => sb.from('compras_saldo').select('id, numero, serie, documento, fecha_documento, fecha_vencimiento, proveedor_id, proveedor_nombre, nit, moneda_id, tipo_cambio, neto, pendiente')
          .eq('localidad_id', L.id).eq('estado', 'ACTIVA').lte('fecha_documento', fin).order('id'))
      ]);
      const desde365 = sumar(fin, -364);
      const despues = new Map();
      if (fin < hoy) {
        const ab = await porPartes(cs.map((c) => c.id), (p) => leerTodo(() => sb.from('compra_abonos').select('compra_id, valor').in('compra_id', p).gt('fecha', fin).order('compra_id')));
        ab.forEach((a) => despues.set(a.compra_id, (despues.get(a.compra_id) || 0) + Number(a.valor || 0)));
      }
      const prov = new Map(provs.map((p) => [p.id, p]));
      let c365 = 0;
      const out = [];
      cs.forEach((c) => {
        const k = iso(c.moneda_id) !== 'GTQ' ? Number(c.tipo_cambio) || 1 : 1;
        if (c.fecha_documento >= desde365) c365 += Number(c.neto || 0) * k;
        const saldo = r2(Number(c.pendiente || 0) + (despues.get(c.id) || 0));
        if (saldo <= 0.004) return;
        const p = prov.get(c.proveedor_id);
        const vence = f.base === 'DOCUMENTO' ? c.fecha_documento : c.fecha_vencimiento || sumar(c.fecha_documento, p?.dias_credito || 0);
        out.push({ id: c.id, loc: L.id, empresa: L.codigo, doc: docTxt(c), numero: c.numero, fecha: c.fecha_documento, vence, sinVence: !c.fecha_vencimiento, mora: diasEntre(vence, fin),
          saldoO: saldo, saldoQ: r2(saldo * k), iso: iso(c.moneda_id), tc: k,
          provKey: `${L.id}|${c.proveedor_id || `N${(c.nit || '').toUpperCase()}`}`, codigo: p?.codigo ?? '', nombre: p?.nombre_comercial || c.proveedor_nombre || 'SIN PROVEEDOR',
          nit: p?.nit || c.nit || '', dias: p?.dias_credito ?? null, tipoId: p?.tipo_proveedor_id || null });
      });
      // El crédito de Cultivo y Administración Avícola (script 767), que no pasa por Compras.
      (await window.GRANJA_SALDOS(sb, [L.id], fin, 'PAGAR')).forEach((x) => { const vence = f.base === 'DOCUMENTO' ? x.fecha : x.vence, s = r2(x.saldo), pv = provs.find((q) => String(q.nombre_comercial || '').trim().toUpperCase() === String(x.tercero).trim().toUpperCase()); if (x.fecha >= desde365) c365 += Number(x.total || 0); out.push({ id: `${x.modulo}${x.id}`, granja: x.modulo, loc: L.id, empresa: L.codigo, doc: x.documento, numero: '', fecha: x.fecha, vence, sinVence: false, mora: diasEntre(vence, fin), saldoO: s, saldoQ: s, iso: 'GTQ', tc: 1, provKey: pv ? `${L.id}|${pv.id}` : `${L.id}|G${x.tercero}`, codigo: pv?.codigo ?? '', nombre: pv?.nombre_comercial || x.tercero, nit: pv?.nit || '', dias: pv?.dias_credito ?? null, tipoId: pv?.tipo_proveedor_id || null }); });
      return { out, c365 };
    }

    async function consultar() {
      if (!ctx.sel.loc) { ctx.pDet.innerHTML = '<p class="vacio">Elige la empresa.</p>'; return; }
      const clave = `${ctx.sel.org}|${ctx.sel.loc}|${f.ambito}|${f.corte}|${f.base}`;
      if (clave === cargado) return pintar();
      const t = ++turno;
      ctx.pDet.innerHTML = '<p class="vacio">Calculando la antigüedad de saldos…</p>';
      try {
        const { data: tp } = await sb.from('tipos_proveedor').select('id, nombre');
        const tipo = new Map((tp || []).map((x) => [x.id, x.nombre]));
        const res = [];
        for (const L of empresas()) res.push(await leerEmpresa(L));
        if (t !== turno) return;
        docs = res.flatMap((r) => r.out).map((d) => ({ ...d, tipo: tipo.get(d.tipoId) || 'SIN TIPO' }));
        compras365 = res.reduce((s, r) => s + r.c365, 0);
        tipos = [...new Set(docs.map((d) => d.tipo))].sort();
        if (f.tipo && !tipos.includes(f.tipo)) f.tipo = '';
        cargado = clave;
        if (sinPantalla) { if (f.tercero) docs = docs.filter((d) => d.provKey === `${d.loc}|${f.tercero.replace(/^P/, '')}`); return; }
        pintarFiltros();
      } catch (e) { if (sinPantalla) throw e; if (t === turno) ctx.pDet.innerHTML = `<p class="vacio">${esc(window.UI.traducirError(e))}</p>`; return; }
      pintar();
    }

    // Documentos filtrados, grupos (por proveedor, tipo o documento), totales por tramo y el consolidado general.
    function calcular() {
      const n = T().length, cero = () => Array(n).fill(0);
      const q = f.proveedor.trim().toLowerCase();
      const ds = docs.filter((d) => (!f.tipo || d.tipo === f.tipo) && (!q || `${d.codigo} ${d.nombre} ${d.nit}`.toLowerCase().includes(q)))
        .map((d) => ({ ...d, tr: tramoDe(d.mora), v: f.moneda === 'Q' ? d.saldoQ : d.saldoO }));
      const conEmp = f.ambito === 'TODAS';
      const sufijo = (d) => (f.moneda === 'ORIGEN' ? `|${d.iso}` : '');
      const clave = (d) => (f.agrupar === 'TIPO' ? `${conEmp ? d.loc : ''}|${d.tipo}${sufijo(d)}` : `${d.provKey}${sufijo(d)}`);
      const g = new Map();
      ds.forEach((d) => {
        const k = clave(d);
        const a = g.get(k) || { titulo: f.agrupar === 'TIPO' ? d.tipo : d.nombre, sub: f.agrupar === 'TIPO' ? '' : [d.nit ? `NIT ${d.nit}` : '', d.dias != null ? `crédito ${d.dias} d` : ''].filter(Boolean).join(' · '),
          empresa: conEmp ? d.empresa : '', iso: f.moneda === 'ORIGEN' ? d.iso : 'GTQ', b: cero(), total: 0, vencido: 0, vencidoQ: 0, totalQ: 0, mora: 0, docs: [] };
        a.b[d.tr] += d.v; a.total += d.v; if (d.mora > 0) { a.vencido += d.v; a.vencidoQ += d.saldoQ; } a.totalQ += d.saldoQ; a.mora = Math.max(a.mora, d.mora); a.docs.push(d); g.set(k, a);
      });
      const grupos = [...g.values()].sort((a, b) => b.vencidoQ - a.vencidoQ || b.totalQ - a.totalQ || a.titulo.localeCompare(b.titulo, 'es'));
      grupos.forEach((x) => x.docs.sort((a, b) => b.mora - a.mora || a.fecha.localeCompare(b.fecha)));
      // Totales siempre en quetzales (en moneda de origen solo se pueden sumar los de una misma moneda).
      const totQ = cero(); ds.forEach((d) => { totQ[d.tr] += d.saldoQ; });
      const total = ds.reduce((s, d) => s + d.saldoQ, 0), vencido = ds.filter((d) => d.mora > 0).reduce((s, d) => s + d.saldoQ, 0);
      const en7 = ds.filter((d) => d.mora <= 0 && d.mora >= -7).reduce((s, d) => s + d.saldoQ, 0);
      const porGrupo = (fn) => { const m = new Map(); ds.forEach((d) => { const k = fn(d); const a = m.get(k) || { titulo: k, b: cero(), total: 0, docs: [] }; a.docs.push(d); a.b[d.tr] += d.saldoQ; a.total += d.saldoQ; m.set(k, a); }); return [...m.values()].sort((a, b) => b.total - a.total); };
      const consolidado = [
        ...(conEmp ? [{ seccion: 'Por empresa', filas: porGrupo((d) => empresaTxt(d.loc)) }] : []),
        { seccion: 'Por tipo de proveedor', filas: porGrupo((d) => d.tipo) },
        { seccion: 'Por moneda de origen (equivalente en quetzales)', filas: porGrupo((d) => d.iso) }
      ];
      const provs = new Map(); ds.forEach((d) => { const a = provs.get(d.provKey) || { nombre: d.nombre, viejo: 0, vencido: 0 }; if (d.mora > alerta()) a.viejo += d.saldoQ; if (d.mora > 0) a.vencido += d.saldoQ; provs.set(d.provKey, a); });
      const viejos = [...provs.values()].filter((p) => p.viejo > 0.004);
      const topVencido = [...provs.values()].filter((p) => p.vencido > 0.004).sort((a, b) => b.vencido - a.vencido);
      return { ds, grupos, totQ, total, vencido, en7, consolidado, viejos, topVencido, sinVence: ds.filter((d) => d.sinVence && f.base === 'VENCE').length,
        nProv: provs.size, dpo: compras365 > 0.004 ? Math.round((total / compras365) * 365) : null };
    }

    const parametros = () => [`Alcance: ${ambitoTxt()}`, `Saldo al ${fmt.fechaDia(f.corte)}`, `Días desde: ${f.base === 'VENCE' ? 'vencimiento' : 'fecha del documento'}`,
      `Montos: ${f.moneda === 'Q' ? 'en quetzales' : 'en moneda de origen'}`, `Agrupado por: ${AGRUPAR.find(([k]) => k === f.agrupar)[1].toLowerCase()}`,
      `Tipo proveedor: ${f.tipo || 'TODOS'}`, `Proveedor: ${f.proveedor.trim() || 'TODOS'}`];
    const tituloRep = () => 'Antigüedad de saldos de proveedores';
    // Detalle de los valores: las compras con saldo y, de cada una, la compra con sus notas y pagos hasta el corte.
    //   enQ: en quetzales (indicadores y consolidado); si no, en la moneda que muestra la tabla.
    const saldoDe = (d, enQ = f.moneda === 'Q') => (d.granja ? null : window.DET_COMERCIAL.saldo('COMPRAS', d.id, { al: f.corte < hoy ? f.corte : '', k: enQ ? d.tc : 1, saldo: enQ ? d.saldoQ : d.saldoO }));
    const dDocs = (titulo, xs, enQ = f.moneda === 'Q') => (xs.length ? window.DET_COMERCIAL.lista({ titulo, sub: `Saldo al ${fmt.fechaDia(f.corte)}`, xs, det: (d) => saldoDe(d, enQ), cols: [...(f.ambito === 'TODAS' ? [['Empresa', 'texto', (d) => d.empresa]] : []), ['Documento', 'texto', (d) => d.doc], ['Fecha', 'texto', (d) => fmt.fechaDia(d.fecha)], ['Vence', 'texto', (d) => fmt.fechaDia(d.vence)], ['Días mora', 'numero', (d) => Math.max(0, d.mora)], ['Proveedor', 'texto', (d) => d.nombre], [enQ ? 'Saldo Q' : 'Saldo', 'monto', (d) => (enQ ? d.saldoQ : d.saldoO)]] }) : null);
    const dTramos = (titulo, xs, enQ) => T().map(([t], i) => dDocs(titulo ? `${titulo} · ${t}` : t, xs.filter((d) => d.tr === i), enQ));
    const alertas = (R) => [
      R.viejos.length ? `${R.viejos.length} proveedor(es) con saldo de más de ${alerta()} días: Q ${fmt.monto(R.viejos.reduce((s, p) => s + p.viejo, 0))}` : '',
      R.topVencido.length && R.vencido > 0.004 ? `El mayor saldo vencido es de ${R.topVencido[0].nombre}: ${pct(R.topVencido[0].vencido, R.vencido)} de lo vencido` : '',
      R.en7 > 0.004 ? `Vencen en los próximos 7 días: Q ${fmt.monto(R.en7)}` : '',
      R.sinVence ? `${R.sinVence} documento(s) sin fecha de vencimiento: se calcularon con los días de crédito del proveedor` : ''
    ].filter(Boolean);

    // Gráficas en SVG (pantalla, PDF y Excel).
    function graficas(R) {
      const G = window.GRAFICAS;
      if (!G || !R.ds.length) return [];
      return [
        G.columnas('Saldo por tramo de antigüedad (Q)', T().map(([t]) => t), [{ nombre: 'Saldo', color: G.COLORES.AZUL, valores: R.totQ.map(r2) }], (v) => `Q ${fmt.monto(v)}`),
        G.barras('Proveedores con mayor saldo vencido (Q)', R.topVencido.slice(0, 10).map((p) => ({ etiqueta: p.nombre, valor: r2(p.vencido), texto: `Q ${fmt.monto(p.vencido)}` })), '#b42318'),
        G.barras('Vencido y por vencer (Q)', [{ etiqueta: 'Por vencer', valor: r2(R.total - R.vencido), texto: `Q ${fmt.monto(R.total - R.vencido)} · ${pct(R.total - R.vencido, R.total)}` },
          { etiqueta: 'Vencido', valor: r2(R.vencido), texto: `Q ${fmt.monto(R.vencido)} · ${pct(R.vencido, R.total)}` }], G.COLORES.NARANJA)
      ].filter(Boolean);
    }

    function barraMora(R) {
      if (R.total <= 0.004) return '';
      return `<div class="ca-barra" role="img" aria-label="Reparto del saldo por tramo">${R.totQ.map((v, i) => (v > 0.004 ? `<span style="flex:${(v / R.total).toFixed(4)};background:${COLORES[i]}" title="${esc(T()[i][0])}: Q ${fmt.monto(v)} (${pct(v, R.total)})">${v / R.total >= 0.07 ? `${esc(T()[i][0])} ${pct(v, R.total)}` : ''}</span>` : '')).join('')}</div>
        <div class="ca-leyenda">${T().map(([t], i) => `<span><i style="background:${COLORES[i]}"></i>${esc(t)}</span>`).join('')}</div>`;
    }

    // Columnas de la tabla según la agrupación (también para el PDF y el Excel).
    function encabezado() {
      const emp = f.ambito === 'TODAS' && f.agrupar !== 'DOCUMENTO' ? ['Empresa'] : [];
      const mon = f.moneda === 'ORIGEN' ? ['Moneda'] : [];
      if (f.agrupar === 'DOCUMENTO') return ['Documento', 'Fecha', 'Vence', 'Días mora', ...mon];
      return [...emp, f.agrupar === 'TIPO' ? 'Tipo de proveedor' : 'Proveedor', ...(f.agrupar === 'TIPO' ? [] : ['NIT · crédito']), 'Docs.', 'Mayor mora', ...mon];
    }
    function filasTabla(R) {
      const out = [];
      if (f.agrupar === 'DOCUMENTO') {
        R.grupos.forEach((g) => {
          out.push({ tipo: 'grupo', texto: [g.empresa, g.titulo, g.sub, f.moneda === 'ORIGEN' ? g.iso : ''].filter(Boolean).join(' · ') });
          g.docs.forEach((d) => out.push({ tipo: 'dato', celdas: [d.doc, fmt.fechaDia(d.fecha), fmt.fechaDia(d.vence), Math.max(0, d.mora), ...(f.moneda === 'ORIGEN' ? [d.iso] : [])], b: T().map((_, i) => (i === d.tr ? d.v : 0)), total: d.v, alerta: d.mora > alerta(), det: saldoDe(d) }));
          out.push({ tipo: 'subtotal', celdas: [`Total ${g.titulo} (${g.docs.length})`, '', '', '', ...(f.moneda === 'ORIGEN' ? [g.iso] : [])], b: g.b, total: g.total, det: dDocs(g.titulo, g.docs), dets: dTramos(g.titulo, g.docs) });
        });
      } else {
        R.grupos.forEach((g) => out.push({ tipo: 'dato', celdas: [...(f.ambito === 'TODAS' ? [g.empresa] : []), g.titulo, ...(f.agrupar === 'TIPO' ? [] : [g.sub]), g.docs.length, Math.max(0, g.mora), ...(f.moneda === 'ORIGEN' ? [g.iso] : [])], b: g.b, total: g.total, alerta: g.mora > alerta(), det: dDocs(g.titulo, g.docs), dets: dTramos(g.titulo, g.docs) }));
      }
      return out;
    }

    function pintar() {
      const R = calcular();
      const kpi = (t, v, cls = '', det) => `<div class="ec-kpi ${cls}"${window.DETALLE.attr(det)}><small>${esc(t)}</small><b>${esc(v)}</b></div>`;
      const cab = encabezado(), nT = T().length, ancho = cab.length + nT + 1, attr = window.DETALLE.attr;
      const dTodo = dDocs(tituloRep(), R.ds, true), dTot = dTramos('', R.ds, true), dDe = (titulo, en) => dDocs(titulo, R.ds.filter(en), true);
      const porFila = R.ds.length + R.grupos.length * (nT + 1) <= 6000; // con más renglones, el detalle se abre desde los totales
      const fila = (x) => (x.tipo === 'grupo' ? `<tr class="pr-g"><td colspan="${ancho}">${esc(x.texto)}</td></tr>`
        : `<tr class="${x.tipo === 'subtotal' ? 'pr-s' : x.alerta ? 'pr-alerta' : ''}"${attr(porFila && x.det)}>${x.celdas.map((c) => `<td class="${typeof c === 'number' ? 'num' : ''}">${esc(String(c))}</td>`).join('')}${x.b.map((v, i) => `<td class="num ${i > 0 && v > 0.004 ? 'pc-rojo' : ''}"${attr(porFila && v > 0.004 ? x.dets?.[i] : null)}>${v > 0.004 ? fmt.monto(v) : ''}</td>`).join('')}<td class="num fuerte">${fmt.monto(x.total)}</td></tr>`);
      const consolidadoHtml = `<div class="ca-sec">Consolidado general (quetzales)</div>
        <div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table>
          <thead><tr><th>Concepto</th>${T().map(([t]) => `<th class="num">${esc(t)}</th>`).join('')}<th class="num">Total</th></tr></thead>
          <tbody>${R.consolidado.map((s) => `<tr class="pr-g"><td colspan="${nT + 2}">${esc(s.seccion)}</td></tr>${s.filas.map((x) => { const ds = dTramos(x.titulo, x.docs, true); return `<tr${attr(dDocs(x.titulo, x.docs, true))}><td>${esc(x.titulo)}</td>${x.b.map((v, i) => `<td class="num"${attr(ds[i])}>${v > 0.004 ? fmt.monto(v) : ''}</td>`).join('')}<td class="num fuerte">${fmt.monto(x.total)}</td></tr>`; }).join('')}`).join('')}
            <tr class="pr-t"${attr(dTodo)}><td>Total general</td>${R.totQ.map((v, i) => `<td class="num"${attr(dTot[i])}>${fmt.monto(v)}</td>`).join('')}<td class="num">${fmt.monto(R.total)}</td></tr>
            <tr class="pr-s"><td>% del total</td>${R.totQ.map((v) => `<td class="num">${pct(v, R.total)}</td>`).join('')}<td class="num">100%</td></tr></tbody>
        </table></div>`;
      const al = alertas(R);
      const cuerpo = f.vista === 'GRAFICA'
        ? `<div class="ca-graficas">${graficas(R).join('') || '<p class="vacio">No hay saldos para graficar.</p>'}</div>`
        : `<div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table>
            <thead><tr>${cab.map((c) => `<th class="${/Docs|mora/.test(c) ? 'num' : ''}">${esc(c)}</th>`).join('')}${T().map(([t]) => `<th class="num">${esc(t)}</th>`).join('')}<th class="num">Total</th></tr></thead>
            <tbody>${filasTabla(R).map(fila).join('') || `<tr><td colspan="${ancho}" class="tk-vacio">No hay saldos con esos parámetros.</td></tr>`}</tbody>
          </table></div>${R.ds.length ? consolidadoHtml : ''}`;
      ctx.pDet.innerHTML = `
        <div class="bm-form cx-form cl-clasico">
          <div class="cl-banda">${esc(tituloRep())} · ${esc(ambitoTxt())} · saldo al ${esc(fmt.fechaDia(f.corte))}${f.moneda === 'ORIGEN' ? ' · detalle en moneda de origen' : ''}</div>
          <div class="ec-kpis">${kpi('Saldo por pagar', `Q ${fmt.monto(R.total)}`, 'ec-fin', dTodo)}${kpi('Vencido', `Q ${fmt.monto(R.vencido)} · ${pct(R.vencido, R.total)}`, R.vencido > 0.004 ? 'ec-alerta' : '', dDe('Vencido', (d) => d.mora > 0))}${kpi('Por vencer', `Q ${fmt.monto(R.total - R.vencido)}`, '', dDe('Por vencer', (d) => d.mora <= 0))}${kpi('Plazo promedio de pago', R.dpo == null ? '—' : `${R.dpo} días`)}${kpi('Vence en 7 días', `Q ${fmt.monto(R.en7)}`, '', dDe('Vence en 7 días', (d) => d.mora <= 0 && d.mora >= -7))}${kpi('Proveedores · docs.', `${R.nProv} · ${R.ds.length}`, '', dTodo)}</div>
          ${barraMora(R)}
          ${al.length ? `<ul class="ca-alertas">${al.map((a) => `<li><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${esc(a)}</li>`).join('')}</ul>` : ''}
          ${cuerpo}
        </div>`;
      if (window.CUENTAS_XLSX?.ajustarAlto) window.CUENTAS_XLSX.ajustarAlto(cont);
    }

    function pdf() {
      const R = calcular();
      if (!R.ds.length) return window.FIN.aviso('No hay saldos con esos parámetros');
      const cab = encabezado(), nT = T().length, ancho = cab.length + nT + 1;
      const n = (v) => `<td class="n">${v > 0.004 ? fmt.monto(v) : ''}</td>`;
      const filas = filasTabla(R).map((x) => (x.tipo === 'grupo' ? `<tr class="ag-g"><td colspan="${ancho}"><b>${esc(x.texto)}</b></td></tr>`
        : `<tr class="${x.tipo === 'subtotal' ? 's' : ''}">${x.celdas.map((c) => `<td class="${typeof c === 'number' ? 'n' : ''}">${esc(String(c))}</td>`).join('')}${x.b.map(n).join('')}<td class="n"><b>${fmt.monto(x.total)}</b></td></tr>`)).join('');
      const cons = R.consolidado.map((s) => `<tr class="ag-g"><td colspan="${nT + 2}"><b>${esc(s.seccion)}</b></td></tr>${s.filas.map((x) => `<tr><td>${esc(x.titulo)}</td>${x.b.map(n).join('')}<td class="n">${fmt.monto(x.total)}</td></tr>`).join('')}`).join('');
      const kp = [['Saldo por pagar', `Q ${fmt.monto(R.total)}`], ['Vencido', `Q ${fmt.monto(R.vencido)} (${pct(R.vencido, R.total)})`], ['Por vencer', `Q ${fmt.monto(R.total - R.vencido)}`],
        ['Plazo promedio de pago', R.dpo == null ? '—' : `${R.dpo} días`], ['Vence en 7 días', `Q ${fmt.monto(R.en7)}`]];
      imprimir(tituloRep(), `<style>tr.ag-g td{padding-top:8px;border-bottom:0}tr.s td,tr.t td{border-top:1px solid #333;font-weight:bold}.kp{display:flex;gap:14px;flex-wrap:wrap;margin:4px 0 8px;font-size:11px}.kp b{display:block;font-size:13px}.al{font-size:10.5px;color:#8c1d18;margin:0 0 8px}h3{margin:14px 0 4px;font-size:13px}.gr svg{width:100%;height:auto;margin-top:8px;page-break-inside:avoid}</style>
        <h1>${esc(tituloRep())}</h1><h2>${esc(parametros().join(' · '))}</h2>
        <div class="kp">${kp.map(([t, v]) => `<div>${esc(t)}<b>${esc(v)}</b></div>`).join('')}</div>
        ${alertas(R).map((a) => `<p class="al">• ${esc(a)}</p>`).join('')}
        <table><thead><tr>${cab.map((c) => `<th>${esc(c)}</th>`).join('')}${T().map(([t]) => `<th class="n">${esc(t)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>${filas}</tbody></table>
        <h3>Consolidado general (quetzales)</h3>
        <table><thead><tr><th>Concepto</th>${T().map(([t]) => `<th class="n">${esc(t)}</th>`).join('')}<th class="n">Total</th></tr></thead><tbody>${cons}
          <tr class="t"><td>Total general</td>${R.totQ.map(n).join('')}<td class="n">${fmt.monto(R.total)}</td></tr>
          <tr><td>% del total</td>${R.totQ.map((v) => `<td class="n">${pct(v, R.total)}</td>`).join('')}<td class="n">100%</td></tr></tbody></table>
        <div class="gr">${graficas(R).join('')}</div>`, { locId: ctx.sel.loc, horizontal: true });
    }

    // Contenido del reporte para Excel y para los Reportes gerenciales.
    function contenido(R) {
      const cab = encabezado();
      const columnas = [...cab.map((c) => ({ titulo: c, ancho: /Proveedor|Tipo de proveedor|Documento/.test(c) ? 40 : /NIT/.test(c) ? 24 : 12, tipo: /Docs|mora/.test(c) ? 'numero' : 'texto' })),
        ...T().map(([t]) => ({ titulo: t, ancho: 14, tipo: 'monto' })), { titulo: 'Total', ancho: 16, tipo: 'monto' }];
      const vac = (k) => Array(Math.max(0, k)).fill('');
      const filas = filasTabla(R).map((x) => (x.tipo === 'grupo' ? { tipo: 'grupo', valores: [x.texto, ...vac(columnas.length - 1)], combinar: true }
        : { tipo: x.tipo, valores: [...x.celdas, ...x.b.map(r2), r2(x.total)], resaltar: x.alerta ? 1 : 0 }));
      // Consolidado general al final: el concepto en la primera columna y los tramos en las mismas columnas del detalle.
      const off = cab.length - 1;
      const filaCons = (titulo, b, total, tipo = 'dato') => ({ tipo, valores: [titulo, ...vac(off), ...b, total] });
      filas.push({ tipo: 'nota', valores: [''], combinar: true });
      filas.push({ tipo: 'grupo', valores: ['CONSOLIDADO GENERAL (QUETZALES)', ...vac(columnas.length - 1)], combinar: true });
      R.consolidado.forEach((s) => { filas.push({ tipo: 'grupo', valores: [s.seccion, ...vac(columnas.length - 1)], combinar: true }); s.filas.forEach((x) => filas.push(filaCons(x.titulo, x.b.map(r2), r2(x.total)))); });
      filas.push(filaCons('Total general', R.totQ.map(r2), r2(R.total), 'total'));
      filas.push(filaCons('% del total', R.totQ.map((v) => pct(v, R.total)), '100%', 'subtotal'));
      alertas(R).forEach((a) => filas.push({ tipo: 'nota', valores: [a], combinar: true }));
      const e = ctx.localidad(ctx.sel.loc);
      return { titulo: tituloRep(), parametros: parametros(), orgId: ctx.sel.org, locId: f.ambito === 'TODAS' ? null : ctx.sel.loc, hoja: 'Antigüedad de saldos',
        archivo: `antiguedad_saldos_proveedores_${f.ambito === 'TODAS' ? 'consolidado' : e?.codigo || ''}_${f.corte}`, columnas, filas };
    }
    async function excel() {
      const R = calcular();
      if (!R.ds.length) return window.FIN.aviso('No hay saldos con esos parámetros');
      if (!window.REPORTE_XLSX) return window.FIN.aviso('No se pudo generar el Excel');
      const imagenes = await Promise.all(graficas(R).map((g) => window.GRAFICAS.png(g))).catch(() => []);
      return Promise.resolve(window.REPORTE_XLSX.generar({ ...contenido(R), imagenes })).catch((er) => window.FIN.aviso(er.message || 'No se pudo generar el Excel'));
    }
    if (sinPantalla) return { async cfg() { await consultar(); const R = calcular(), q = (v) => `Q ${fmt.monto(v)}`; return { ...contenido(R), n: R.ds.length, graficas: graficas(R), kpis: [['Saldo por pagar', q(R.total)], ['Vencido', `${q(R.vencido)} · ${pct(R.vencido, R.total)}`], ['Por vencer', q(R.total - R.vencido)]] }; } };

    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') { cargado = ''; return consultar(); }
      if (cambio !== 'otro') return;
      const n = e.target.name;
      if (!n || !(n in f)) return;
      f[n] = e.target.value;
      if (n === 'corte' && (!f.corte || f.corte > hoy)) { f.corte = hoy; pintarFiltros(); }
      if (['corte', 'ambito', 'base'].includes(n)) return consultar();
      return pintar();
    });
    cont.addEventListener('input', (e) => { if (e.target.name === 'proveedor') { f.proveedor = e.target.value; pintar(); } });
    cont.addEventListener('click', (e) => {
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'vista') { f.vista = f.vista === 'TABLA' ? 'GRAFICA' : 'TABLA'; pintarFiltros(); return pintar(); }
      if (a === 'pdf') return pdf();
      if (a === 'excel') return excel();
    });
    iniciar();
  };
})();
