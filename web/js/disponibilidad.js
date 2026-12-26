// Caja y Bancos · Bancos · Disponibilidad bancaria (proceso) y Consulta de Disponibilidad (histórico).
//   Disponibilidad bancaria (opción A): parámetros en una barra (empresa, banco o todos, cuenta o todas y
//   fecha de corte) y el botón «Generar disponibilidad». Cada generación se guarda en el histórico con su
//   correlativo SIGLAS-AÑO-MES-NÚMERO, el usuario y la fecha y hora (script 117), y se muestra en un
//   tablero: indicadores, cuentas agrupadas por banco con sus subtotales y el resumen por banco.
//   Consulta de Disponibilidad: las generaciones guardadas de la empresa (fecha inicial = la primera),
//   con el mismo tablero de la generación elegida tal como quedó.
//   Las dos imprimen en PDF y generan Excel (encabezado común de los reportes).
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};

  // Fecha y hora con segundos (dd/mm/aaaa hh:mm:ss), hora de Guatemala.
  const fhs = (t) => t ? new Date(t).toLocaleString('es-GT', { timeZone: 'America/Guatemala', hour12: false, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }).replace(',', '') : '';
  const m = (n) => fmt.monto(n);
  const sinTabla = (e) => e && /disponibilidad_|generar_disponibilidad|schema cache/.test(e.message || '');
  const AVISO_SCRIPT = 'Falta ejecutar en Supabase el script 20261106000117_disponibilidad_historico.sql.';

  // Agrupa el detalle por banco con sus subtotales en quetzales.
  function porBanco(det) {
    const g = new Map();
    det.forEach((d) => {
      const k = d.banco_id || 0;
      if (!g.has(k)) g.set(k, { codigo: d.banco_codigo, nombre: d.banco_nombre, filas: [], saldo: 0, circ: 0, estimado: 0, minimo: 0 });
      const x = g.get(k);
      x.filas.push(d);
      x.saldo += Number(d.saldo_ml);
      x.circ += (Number(d.circ_ingresos) - Number(d.circ_egresos)) * Number(d.tipo_cambio);
      x.estimado += estimado(d) * Number(d.tipo_cambio);
      x.minimo += Number(d.saldo_minimo) * Number(d.tipo_cambio);
    });
    return [...g.values()];
  }
  // Saldo estimado en el banco: lo que aún no cobran (egresos en circulación) sigue en el banco; lo que aún no
  // llega (ingresos en circulación) todavía no.
  const estimado = (d) => Number(d.saldo) + Number(d.circ_egresos) - Number(d.circ_ingresos);
  const local = (d) => d.moneda_iso === 'GTQ';

  // Síntesis de la organización: por empresa (con sus bancos) y por banco (con sus empresas).
  function sintesis(org) {
    const emp = new Map(), ban = new Map();
    org.forEach((o) => {
      const e = emp.get(o.localidad_id) || { codigo: o.localidad_codigo, nombre: o.localidad_nombre, bancos: [], cuentas: 0, saldo: 0, circ: 0, est: 0, bajo: 0 };
      e.bancos.push(o); e.cuentas += o.cuentas; e.saldo += Number(o.saldo_ml); e.circ += Number(o.circulacion_ml); e.est += Number(o.estimado_ml); e.bajo += o.bajo_minimo;
      emp.set(o.localidad_id, e);
      const b = ban.get(o.banco_codigo) || { codigo: o.banco_codigo, nombre: o.banco_nombre, empresas: [], cuentas: 0, saldo: 0, circ: 0, est: 0, bajo: 0 };
      b.empresas.push(o); b.cuentas += o.cuentas; b.saldo += Number(o.saldo_ml); b.circ += Number(o.circulacion_ml); b.est += Number(o.estimado_ml); b.bajo += o.bajo_minimo;
      ban.set(o.banco_codigo, b);
    });
    const ord = (a, b) => String(a.codigo).localeCompare(String(b.codigo), undefined, { numeric: true });
    return { empresas: [...emp.values()].sort(ord), bancos: [...ban.values()].sort(ord) };
  }
  const pct = (v, t) => Number(t) ? `${Math.round(v / Number(t) * 1000) / 10}%` : '—';
  const PESTANAS = [['CUENTAS', 'ti-building-bank', 'Cuentas de la empresa'], ['INTEGRACION', 'ti-arrows-split', 'Integración'], ['ORGANIZACION', 'ti-building-community', 'Síntesis de la organización'], ['BANCOS', 'ti-chart-bar', 'Por banco'], ['CONSOLIDADO', 'ti-report-analytics', 'Consolidado general']];

  // Integración: cómo se forma el saldo en libros de cada cuenta con sus movimientos hasta la fecha de corte,
  // por tipo (depósitos, notas de crédito, cheques y notas de débito), conciliados y en circulación. Los
  // movimientos se leen al abrir la pestaña o al imprimir el reporte detallado o total, con su estado de
  // conciliación actual. Al presionar un concepto con documentos se abre la ventana con todos los que lo integran.
  const TIPOS = [['DEPOSITO', 'Depósitos', 1], ['NOTA_CREDITO', 'Notas de crédito', 1], ['CHEQUE', 'Cheques', -1], ['NOTA_DEBITO', 'Notas de débito', -1]];
  const SIGLA = { DEPOSITO: 'DP', NOTA_CREDITO: 'NC', CHEQUE: 'CH', NOTA_DEBITO: 'ND' };
  async function leerMovimientos(sb, gen, det) {
    const ids = [...new Set(det.map((d) => d.cuenta_bancaria_id).filter(Boolean))];
    const res = new Map(ids.map((i) => [i, []]));
    if (!ids.length) return res;
    const { data: cb } = await sb.from('cuentas_bancarias').select('id, fecha_saldo_inicial').in('id', ids);
    const desde = new Map((cb || []).map((c) => [c.id, c.fecha_saldo_inicial]));
    for (let i = 0; ; i += 1000) {
      const { data, error } = await sb.from('movimientos_bancarios').select('id, cuenta_bancaria_id, tipo, conciliado, valor_cuenta, fecha, numero_documento, folio, tercero_nombre, descripcion')
        .in('cuenta_bancaria_id', ids).eq('estado', 'ACTIVO').lte('fecha', gen.fecha_corte).order('fecha').order('id').range(i, i + 999);
      if (error) throw error;
      (data || []).forEach((x) => { const f = desde.get(x.cuenta_bancaria_id); if (!f || x.fecha >= f) res.get(x.cuenta_bancaria_id)?.push(x); });
      if (!data || data.length < 1000) break;
    }
    return res;
  }
  async function movimientosDe(sb, act) {
    if (!act._movs) act._movs = leerMovimientos(sb, act.gen, act.det).catch((e) => { act._movs = null; throw e; });
    act.movs = await act._movs;
    return act.movs;
  }
  function integrar(d, movs) {
    const ls = movs.get(d.cuenta_bancaria_id) || [];
    const suma = (a) => a.reduce((t, x) => t + Number(x.valor_cuenta || 0), 0);
    const tipos = TIPOS.map(([k, tx, s]) => {
      const de = ls.filter((x) => x.tipo === k);
      const conc = de.filter((x) => x.conciliado), circ = de.filter((x) => !x.conciliado);
      return { k, tx, s, nc: conc.length, conc: suma(conc), ncirc: circ.length, circ: suma(circ), docs: circ };
    });
    const conc = tipos.reduce((t, x) => t + x.s * x.conc, 0), circ = tipos.reduce((t, x) => t + x.s * x.circ, 0);
    const libros = Number(d.saldo_inicial) + conc + circ;
    return { tipos, conc, circ, libros, nc: tipos.reduce((t, x) => t + x.nc, 0), ncirc: tipos.reduce((t, x) => t + x.ncirc, 0), difiere: Math.abs(libros - Number(d.saldo)) > 0.005 };
  }
  const docTexto = (x) => `${fmt.fechaDia(x.fecha)} · ${SIGLA[x.tipo] || ''} ${x.numero_documento || x.folio || ''} · ${x.tercero_nombre || x.descripcion || ''}`;
  function integracionHtml(det, movs) {
    if (!det.length) return '<p class="tk-vacio">La generación no tiene cuentas.</p>';
    if (!movs) return '<p class="tk-vacio"><i class="ti ti-loader-2" aria-hidden="true"></i> Cargando los movimientos que integran cada cuenta…</p>';
    const neg = (v) => v < 0 ? 'pc-rojo' : '';
    return `<table class="dsp-integ"><thead><tr><th>Concepto</th><th class="num">Doc.</th><th class="num">Conciliado</th><th class="num">Doc.</th><th class="num">En circulación</th><th class="num">Total</th></tr></thead><tbody>
      ${det.map((d) => { const r = integrar(d, movs); return `<tr class="dsp-banco"><td colspan="6"><b>${esc(d.cuenta_numero)}</b> · ${esc(d.banco_nombre || '')} <small>${esc(d.cuenta_nombre || '')} · ${esc(d.moneda_simbolo || d.moneda_iso || '')}</small>${r.difiere ? ` <small class="pc-rojo">la generación registró ${m(d.saldo)}: los movimientos cambiaron después</small>` : ''}</td></tr>
        <tr><td class="dsp-sangria">Saldo inicial</td><td></td><td></td><td></td><td></td><td class="num">${m(d.saldo_inicial)}</td></tr>
        ${r.tipos.map((t) => `<tr class="dsp-integ-tipo" ${t.nc + t.ncirc ? `data-integ="${d.cuenta_bancaria_id}:${t.k}" tabindex="0" role="button" title="Ver los documentos que integran ${t.tx.toLowerCase()} (${t.nc + t.ncirc})"` : ''}><td class="dsp-sangria"><i class="ti ${t.nc + t.ncirc ? 'ti-list-search' : 'ti-point'}" aria-hidden="true"></i> (${t.s > 0 ? '+' : '−'}) ${t.tx}</td><td class="num">${t.nc || '—'}</td><td class="num">${m(t.conc)}</td><td class="num">${t.ncirc || '—'}</td><td class="num">${m(t.circ)}</td><td class="num">${m(t.conc + t.circ)}</td></tr>`).join('')}
        <tr class="dsp-sub" ${r.nc + r.ncirc ? `data-integ="${d.cuenta_bancaria_id}:TODOS" tabindex="0" role="button" title="Ver todos los movimientos de la cuenta con su saldo"` : ''}><td>${r.nc + r.ncirc ? '<i class="ti ti-list-search" aria-hidden="true"></i> ' : ''}(=) Saldo en libros</td><td class="num">${r.nc}</td><td class="num ${neg(r.conc)}">${m(r.conc)}</td><td class="num">${r.ncirc}</td><td class="num ${neg(r.circ)}">${m(r.circ)}</td><td class="num ${neg(r.libros)}">${m(r.libros)}</td></tr>`; }).join('')}</tbody></table>`;
  }
  // Ventana con todos los documentos que integran un concepto de una cuenta (o todos sus movimientos, con el saldo
  // acumulado): conciliados y en circulación, con búsqueda, por páginas (las filas que caben, sin desplazar) y a Excel.
  function verDocs(tr, act, celda, empresa) {
    const [id, tipo] = tr.dataset.integ.split(':'), d = act.det.find((x) => String(x.cuenta_bancaria_id) === id); if (!d) return;
    const T = TIPOS.find((x) => x[0] === tipo), signo = Object.fromEntries(TIPOS.map(([k, , s]) => [k, s])), sim = d.moneda_simbolo || d.moneda_iso || '';
    let saldo = Number(d.saldo_inicial || 0);
    const docs = (act.movs?.get(Number(id)) || []).filter((x) => T ? x.tipo === tipo : signo[x.tipo]).map((x) => { const v = Number(x.valor_cuenta || 0); saldo += signo[x.tipo] * v; return { x, v, s: signo[x.tipo], saldo }; });
    const col = celda ? celda.cellIndex : 0;
    let ver = (col === 1 || col === 2) && docs.some((r) => r.x.conciliado) ? 'C' : (col === 3 || col === 4) && docs.some((r) => !r.x.conciliado) ? 'P' : 'T', buscar = '', pag = 0;
    const de = (k) => docs.filter((r) => k === 'T' || (k === 'C') === !!r.x.conciliado), neto = (xs) => xs.reduce((a, r) => a + (T ? 1 : r.s) * r.v, 0);
    const filas = () => { const q = buscar.trim().toLowerCase(); return de(ver).filter((r) => !q || [r.x.numero_documento, r.x.folio, r.x.tercero_nombre, r.x.descripcion, fmt.fechaDia(r.x.fecha), m(r.v), r.v].some((z) => String(z ?? '').toLowerCase().includes(q))); };
    const titulo = T ? `(${T[2] > 0 ? '+' : '−'}) ${T[1]}` : '(=) Saldo en libros · todos los movimientos';
    document.querySelector('.dsp-visor')?.remove();
    const v = document.createElement('div');
    v.className = 'trx-visor dsp-visor'; v.setAttribute('role', 'dialog'); v.setAttribute('aria-modal', 'true'); v.setAttribute('aria-label', titulo);
    v.innerHTML = `<div class="trx-visor-caja"><header><div><small>${esc(d.cuenta_numero)} · ${esc(d.banco_nombre || '')} · ${esc(d.cuenta_nombre || '')} · al ${esc(fmt.fechaDia(act.gen.fecha_corte))}</small><b>${esc(titulo)}</b></div>
        <span><button type="button" class="boton secundario-sm" data-v-excel><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button><button type="button" class="boton primario-sm" data-v-cerrar>Cerrar</button></span></header>
      <div class="dsp-v-barra"><div class="dsp-v-ver" role="group" aria-label="Documentos">${[['T', 'Todos'], ['C', 'Conciliados'], ['P', 'En circulación']].map(([k, tx]) => `<button type="button" data-v-ver="${k}" ${de(k).length ? '' : 'disabled'}><span>${tx} · ${de(k).length}</span><b>${esc(sim)} ${m(neto(de(k)))}</b></button>`).join('')}</div>
        <label class="tk-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-v-buscar placeholder="Número, nombre, descripción o valor…" aria-label="Buscar documentos"></label></div>
      <div class="dsp-v-lista" data-v-lista></div></div>`;
    document.body.appendChild(v);
    const lista = v.querySelector('[data-v-lista]');
    function pintar() {
      const xs = filas(), n = Math.max(3, Math.floor((lista.clientHeight - (innerWidth <= 760 ? 92 : 102)) / (innerWidth <= 760 ? 54 : 30))), ps = Math.max(1, Math.ceil(xs.length / n));
      pag = Math.max(0, Math.min(pag, ps - 1));
      v.querySelectorAll('[data-v-ver]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.vVer === ver)));
      const ing = xs.filter((r) => r.s > 0).reduce((a, r) => a + r.v, 0), egr = xs.filter((r) => r.s < 0).reduce((a, r) => a + r.v, 0);
      lista.innerHTML = `<table class="${T ? '' : 'con-saldo'}"><thead><tr><th>Fecha</th><th>Documento</th><th>Cliente, proveedor o beneficiario</th><th>Descripción</th><th>Estado</th>${T ? '<th class="num">Valor</th>' : '<th class="num">Ingreso</th><th class="num">Egreso</th><th class="num">Saldo</th>'}</tr></thead>
        <tbody>${xs.slice(pag * n, pag * n + n).map(({ x, v: val, s, saldo: sd }) => { const doc = `${SIGLA[x.tipo] || ''} ${x.numero_documento || x.folio || ''}`; return `<tr><td>${esc(fmt.fechaDia(x.fecha))}</td><td title="${esc(doc)}">${esc(doc)}</td><td title="${esc(x.tercero_nombre || '')}">${esc(x.tercero_nombre || '—')}</td><td title="${esc(x.descripcion || '')}">${esc(x.descripcion || '—')}</td><td><span class="pc-marca ${x.conciliado ? 'aprobada' : 'pendiente'}">${x.conciliado ? 'Conciliado' : 'En circulación'}</span></td>${T ? `<td class="num fuerte">${m(val)}</td>` : `<td class="num">${s > 0 ? m(val) : ''}</td><td class="num">${s < 0 ? m(val) : ''}</td><td class="num fuerte ${sd < 0 ? 'pc-rojo' : ''}">${m(sd)}</td>`}</tr>`; }).join('') || `<tr><td colspan="${T ? 6 : 8}" class="tk-vacio">Ninguno coincide con la búsqueda.</td></tr>`}</tbody>
        <tfoot><tr><td colspan="5">Total · ${xs.length} documento${xs.length === 1 ? '' : 's'}${T ? '' : ` · saldo inicial ${m(d.saldo_inicial)}`}</td>${T ? `<td class="num">${m(ing + egr)}</td>` : `<td class="num">${m(ing)}</td><td class="num">${m(egr)}</td><td class="num">${ver === 'T' && !buscar.trim() ? m(saldo) : ''}</td>`}</tr></tfoot></table>
        ${ps > 1 ? `<div class="af3-pg"><span>${pag * n + 1}–${Math.min(xs.length, pag * n + n)} de ${xs.length}</span><button type="button" class="icono-boton" data-v-pg="-1" ${pag ? '' : 'disabled'} aria-label="Página anterior"><i class="ti ti-chevron-left" aria-hidden="true"></i></button><button type="button" class="icono-boton" data-v-pg="1" ${pag < ps - 1 ? '' : 'disabled'} aria-label="Página siguiente"><i class="ti ti-chevron-right" aria-hidden="true"></i></button></div>` : ''}`;
    }
    function aExcel() {
      const xs = filas(); if (!xs.length) return window.FIN.aviso('No hay documentos para el Excel');
      const suma = (s) => xs.filter((r) => r.s === s).reduce((a, r) => a + r.v, 0), cab = ['Fecha', 'Tipo', 'Documento', 'Cliente, proveedor o beneficiario', 'Descripción', 'Estado'];
      window.REPORTE_XLSX.generar({ titulo: `Disponibilidad · ${titulo}`, parametros: [`Empresa: ${empresa || ''}`, `Cuenta: ${d.cuenta_numero} · ${d.banco_nombre || ''} · ${sim}`, `Generación: ${act.gen.correlativo}`, `Movimientos al ${fmt.fechaDia(act.gen.fecha_corte)}`],
        orgId: act.gen.organizacion_id, locId: act.gen.localidad_id, hoja: 'Documentos', archivo: `disponibilidad_${d.cuenta_numero}_${tipo.toLowerCase()}`, autofiltro: true,
        columnas: [...cab.map((c, i) => ({ titulo: c, ancho: [12, 8, 18, 38, 44, 15][i] })), ...(T ? ['Valor'] : ['Ingreso', 'Egreso', 'Saldo']).map((c) => ({ titulo: c, ancho: 16, tipo: 'monto' }))],
        filas: [...xs.map(({ x, v: val, s, saldo: sd }) => ({ valores: [fmt.fechaDia(x.fecha), SIGLA[x.tipo] || '', String(x.numero_documento || x.folio || ''), x.tercero_nombre || '', x.descripcion || '', x.conciliado ? 'Conciliado' : 'En circulación', ...(T ? [val] : [s > 0 ? val : null, s < 0 ? val : null, sd])] })),
          { tipo: 'total', valores: ['Total', '', '', '', `${xs.length} documentos`, '', ...(T ? [suma(T[2])] : [suma(1), suma(-1), null])] }] });
    }
    const cerrar = () => { v.remove(); document.removeEventListener('keydown', tecla); removeEventListener('resize', pintar); removeEventListener('hashchange', cerrar); if (tr.isConnected) tr.focus({ preventScroll: true }); };
    const tecla = (e) => { if (e.key === 'Escape') cerrar(); };
    document.addEventListener('keydown', tecla); addEventListener('resize', pintar); addEventListener('hashchange', cerrar);
    v.addEventListener('input', (e) => { if (e.target.matches('[data-v-buscar]')) { buscar = e.target.value; pag = 0; pintar(); } });
    v.addEventListener('click', (e) => {
      if (e.target === v || e.target.closest('[data-v-cerrar]')) return cerrar();
      if (e.target.closest('[data-v-excel]')) return aExcel();
      const b = e.target.closest('[data-v-ver]'); if (b) { ver = b.dataset.vVer; pag = 0; return pintar(); }
      const p = e.target.closest('[data-v-pg]'); if (p) { pag += Number(p.dataset.vPg); pintar(); }
    });
    pintar(); v.querySelector('[data-v-buscar]').focus({ preventScroll: true });
  }
  async function pintarIntegracion(sb, act, raiz) {
    const p = raiz.querySelector('[data-dsp-panel=INTEGRACION]');
    if (!p || !act?.gen) return;
    if (!act.movs) p.innerHTML = integracionHtml(act.det, null);
    try { await movimientosDe(sb, act); } catch (e) { p.innerHTML = `<p class="tk-vacio">${esc(window.UI.traducirError(e))}</p>`; return; }
    if (raiz.contains(p)) p.innerHTML = integracionHtml(act.det, act.movs);
  }

  // Nivel de los reportes: resumida (cuentas y totales), detallada (más la integración y los documentos en
  // circulación) o total (más todas las paletas de la organización).
  const NIVELES = [['RESUMIDA', 'Resumida', 'Cuentas de la empresa con sus totales por banco y el resumen por empresa de la organización.'],
    ['DETALLADA', 'Detallada', 'Lo anterior más la integración de cada cuenta y los documentos en circulación que la forman.'],
    ['TOTAL', 'Total', 'Todo lo anterior más todas las paletas: síntesis de la organización, por banco y consolidado general.']];
  function elegirNivel(que, alElegir) {
    window.UI.formulario({
      titulo: que === 'pdf' ? 'Imprimir en PDF' : 'Generar Excel',
      campos: [{ nombre: 'nivel', etiqueta: 'Nivel', tipo: 'texto' }],
      alPreparar: (form) => {
        form.querySelector('.modal-cuerpo').innerHTML = `<fieldset class="dsp-niveles"><legend>Nivel del reporte</legend>${NIVELES.map(([k, tx, nota], i) => `<label><input type="radio" name="nivel" value="${k}" ${i ? '' : 'checked'}><span><b>${tx}</b><small>${nota}</small></span></label>`).join('')}</fieldset>`;
        form.querySelector('[type=submit]').innerHTML = `<i class="ti ${que === 'pdf' ? 'ti-printer' : 'ti-file-spreadsheet'}" aria-hidden="true"></i> ${que === 'pdf' ? 'Imprimir' : 'Generar'}`;
        form.querySelector('input[name=nivel]').focus();
      },
      alGuardar: async (d) => alElegir(d.nivel || 'RESUMIDA')
    });
  }
  // Prepara los movimientos que necesita el nivel y genera el PDF o el Excel.
  async function reporte(sb, que, act, empresa) {
    elegirNivel(que, async (nivel) => {
      if (nivel !== 'RESUMIDA') await movimientosDe(sb, act);
      (que === 'pdf' ? pdf : excel)(act.gen, act.det, empresa, act.org, nivel, act.movs);
    });
  }

  // Consolidado general de la organización: matriz empresa × banco (disponible Q) con totales, participación,
  // circulación, estimado y cuentas bajo su mínimo, más los indicadores destacados.
  function consolidado(sx) {
    const bancos = sx.bancos.map((b) => ({ codigo: b.codigo, nombre: b.nombre }));
    const filas = sx.empresas.map((e) => ({ ...e, porBanco: bancos.map((b) => e.bancos.filter((o) => o.banco_codigo === b.codigo).reduce((t, o) => t + Number(o.saldo_ml), 0)) }));
    const mayor = [...filas].sort((a, b) => b.saldo - a.saldo)[0];
    const menor = [...filas].sort((a, b) => a.saldo - b.saldo)[0];
    const bancoMayor = [...sx.bancos].sort((a, b) => b.saldo - a.saldo)[0];
    return { bancos, filas, mayor, menor, bancoMayor };
  }

  // Detalle de los valores del tablero: la organización se abre en sus empresas y bancos, la empresa en sus cuentas y
  // cada cuenta en los movimientos que forman su saldo.
  function detsTablero(gen, det, org) {
    const sub = `${gen.correlativo} · al ${fmt.fechaDia(gen.fecha_corte)}`, L = (...a) => window.NOM.detLista(...a), circ = (d) => Number(d.circ_ingresos) - Number(d.circ_egresos), tc = (d) => Number(d.tipo_cambio);
    const cuenta = (d) => (d.cuenta_bancaria_id ? window.BANCO_DET.saldo(d.cuenta_bancaria_id, gen.fecha_corte, Number(d.saldo), { inicial: d.saldo_inicial, cambio: tc(d) }) : null);
    const enCirculacion = (d) => (d.cuenta_bancaria_id && (Number(d.circ_documentos) || circ(d)) ? window.BANCO_DET.circulacion(d.cuenta_bancaria_id, gen.fecha_corte, circ(d)) : null);
    const CTA = [['Banco', 'texto', (d) => d.banco_nombre || ''], ['Cuenta', 'texto', (d) => `${d.cuenta_numero || ''} · ${d.cuenta_nombre || ''}`]], CAMBIO = ['Tipo de cambio', 'numero', tc];
    const cuentas = (t, ds, cols, abrir = cuenta) => L(t, ds, [...CTA, ...cols], { sub, det: abrir });
    const Q = [['Disponible Q', 'monto', (d) => Number(d.saldo_ml)], ['En circulación Q', 'monto', (d) => circ(d) * tc(d)], ['Estimado en banco Q', 'monto', (d) => estimado(d) * tc(d)], ['Mínimo Q', 'monto', (d) => Number(d.saldo_minimo) * tc(d)]];
    // Un banco de una empresa solo se abre en sus cuentas si son las de esta generación completa.
    const hoja = (o) => (o.localidad_id === gen.localidad_id && !gen.banco_id && !gen.cuenta_bancaria_id ? cuentas(o.banco_nombre || '', det.filter((d) => d.banco_codigo === o.banco_codigo), Q) : null);
    const deOrg = (t, os) => L(t, os, [['Empresa', 'texto', (o) => `${o.localidad_codigo || ''} · ${o.localidad_nombre || ''}`], ['Banco', 'texto', (o) => o.banco_nombre || ''], ['Cuentas', 'numero', (o) => Number(o.cuentas), true], ['Disponible Q', 'monto', (o) => Number(o.saldo_ml)], ['En circulación Q', 'monto', (o) => Number(o.circulacion_ml)], ['Estimado Q', 'monto', (o) => Number(o.estimado_ml)], ['Bajo mínimo', 'numero', (o) => Number(o.bajo_minimo), true]], { sub, det: hoja });
    const deEmpresa = (e) => deOrg(`${e.codigo} · ${e.nombre || ''}`, e.bancos), xs = sintesis(org).empresas;
    return { cuenta, enCirculacion, hoja, deEmpresa, deBanco: (b) => deOrg(b.nombre || '', b.empresas), banco: (g) => cuentas(g.nombre || '', g.filas, Q), empresa: cuentas('Total de la empresa', det, Q),
      disponible: cuentas('Disponible', det, [['Moneda', 'texto', (d) => d.moneda_simbolo || d.moneda_iso || ''], ['Saldo', 'monto', (d) => Number(d.saldo), false], CAMBIO, Q[0]]),
      circulacion: cuentas('En circulación', det.filter((d) => circ(d) || Number(d.circ_documentos)), [['Ingresos', 'monto', (d) => Number(d.circ_ingresos), false], ['Egresos', 'monto', (d) => Number(d.circ_egresos), false], CAMBIO, Q[1]], enCirculacion),
      estimado: cuentas('Estimado en bancos', det, [['Saldo (libros)', 'monto', (d) => Number(d.saldo), false], ['(+) Egresos sin cobrar', 'monto', (d) => Number(d.circ_egresos), false], ['(−) Ingresos en circulación', 'monto', (d) => -Number(d.circ_ingresos), false], CAMBIO, Q[2]]),
      bajo: cuentas('Cuentas bajo su saldo mínimo', det.filter((d) => d.bajo_minimo), [['Saldo', 'monto', (d) => Number(d.saldo), false], ['Mínimo', 'monto', (d) => Number(d.saldo_minimo), false], ['Faltan', 'monto', (d) => Number(d.saldo_minimo) - Number(d.saldo), false]]),
      org: L('Disponible de la organización', xs, [['Empresa', 'texto', (e) => `${e.codigo} · ${e.nombre || ''}`], ['Cuentas', 'numero', (e) => e.cuentas, true], ['Disponible Q', 'monto', (e) => e.saldo], ['En circulación Q', 'monto', (e) => e.circ], ['Estimado Q', 'monto', (e) => e.est], ['Bajo mínimo', 'numero', (e) => e.bajo, true]], { sub, det: deEmpresa }),
      orgBajo: deOrg('Cuentas bajo su saldo mínimo', org.filter((o) => Number(o.bajo_minimo))) };
  }

  // Tablero de una generación (opción A): generación y reportes; indicadores de la empresa frente a la
  // organización; pestañas con las cuentas de la empresa, la síntesis de la organización y el resumen por banco.
  function tablero(gen, det, org = [], { pestana = 'CUENTAS', movs = null } = {}) {
    if (!gen) return '';
    const grupos = porBanco(det);
    const totEst = grupos.reduce((s, g) => s + g.estimado, 0);
    const hayOrg = org.length > 0;
    const sx = sintesis(org);
    const maxB = Math.max(1, ...sx.bancos.map((b) => Math.abs(b.saldo)), ...grupos.map((g) => Math.abs(g.saldo)));
    const parametros = `${gen.banco_nombre ? esc(gen.banco_nombre) : 'Todos los bancos'} · ${gen.cuenta_numero ? `cuenta ${esc(gen.cuenta_numero)}` : 'todas las cuentas'} · al ${esc(fmt.fechaDia(gen.fecha_corte))}`;
    const A = window.DETALLE.attr, D = detsTablero(gen, det, org);
    const kpi = (titulo, emp, orgV, nota, clase = '', dE = null, dO = null) => `<div class="dsp-kpi2 ${clase}"><span>${titulo}</span>
      <div class="dsp-kpi2-v"><div${A(dE)}><small>Empresa</small><b class="${emp < 0 ? 'neg' : ''}">${typeof emp === 'number' && titulo !== 'Bajo su mínimo' ? m(emp) : emp}</b></div>
      ${hayOrg ? `<div${A(dO)}><small>Organización</small><b class="${orgV < 0 ? 'neg' : ''}">${typeof orgV === 'number' && titulo !== 'Bajo su mínimo' ? m(orgV) : orgV}</b></div>` : ''}</div><small>${nota}</small></div>`;
    const barra = (nombre, v, total, d) => `<div class="dsp-barra"${A(d)}><div><b>${esc(nombre || '')}</b><span>Q ${m(v)}</span></div><i style="--p:${Math.max(2, Math.round(Math.abs(v) / maxB * 100))}%" class="${v < 0 ? 'neg' : ''}"></i><small>${pct(v, total)} del total</small></div>`;
    return `
      <div class="dsp-tablero dsp-a">
        <div class="dsp-cab">
          <section class="dsp-gen">
            <span class="tk-icono"><i class="ti ti-chart-line" aria-hidden="true"></i></span>
            <div><small>Generación</small><b class="dsp-corr">${esc(gen.correlativo)}</b><small class="dsp-par">${parametros}</small></div>
            <dl>
              <div><dt>Generó</dt><dd>${esc(gen.usuario || '')}${gen.usuario_nombre ? `<small>${esc(gen.usuario_nombre)}</small>` : ''}</dd></div>
              <div><dt>Fecha y hora</dt><dd>${esc(fhs(gen.generado_en))}</dd></div>
              ${hayOrg ? `<div><dt>Organización</dt><dd>${gen.org_empresas} empresas<small>${gen.org_cuentas} cuentas</small></dd></div>` : ''}
            </dl>
          </section>
          <div class="dsp-kpis">
            ${kpi('Disponible Q', Number(gen.total_saldo_ml), Number(gen.org_saldo_ml), 'Saldo en libros', 'principal', D.disponible, D.org)}
            ${kpi('En circulación Q', Number(gen.total_circulacion_ml), Number(gen.org_circulacion_ml), 'Ingresos − egresos sin conciliar', '', D.circulacion, D.org)}
            ${kpi('Estimado en bancos Q', totEst, Number(gen.org_estimado_ml), 'Libros + lo que aún no cobran', '', D.estimado, D.org)}
            ${kpi('Bajo su mínimo', `${gen.bajo_minimo} de ${gen.cuentas}`, hayOrg ? `${gen.org_bajo_minimo} de ${gen.org_cuentas}` : '', 'Cuentas bajo su saldo mínimo', (gen.bajo_minimo || gen.org_bajo_minimo) ? 'alerta' : 'ok', gen.bajo_minimo ? D.bajo : null, gen.org_bajo_minimo ? D.orgBajo : null)}
          </div>
          <div class="dsp-acciones">
            <button type="button" class="boton secundario-sm bca-pdf" data-accion="pdf"><i class="ti ti-file-type-pdf" aria-hidden="true"></i><span><b>Imprimir en PDF</b><small>Resumida, detallada o total</small></span></button>
            <button type="button" class="boton cqc-excel" data-accion="excel"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i><span><b>Generar Excel</b><small>Resumida, detallada o total</small></span></button>
          </div>
        </div>
        <div class="dsp-pestanas" role="tablist">
          ${PESTANAS.map(([k, ic, tx]) => `<button type="button" role="tab" class="${pestana === k ? 'activa' : ''}" aria-selected="${pestana === k}" data-dsp-tab="${k}"><i class="ti ${ic}" aria-hidden="true"></i> ${tx}${k === 'ORGANIZACION' ? ` <b>${sx.empresas.length}</b>` : k === 'CUENTAS' ? ` <b>${gen.cuentas}</b>` : ''}</button>`).join('')}
        </div>
        <section class="dsp-panel dsp-cuentas pc-lineas" data-dsp-panel="CUENTAS" ${pestana === 'CUENTAS' ? '' : 'hidden'}>
          <table><thead><tr><th>Cuenta bancaria</th><th>Moneda</th><th class="num">Saldo inicial</th><th class="num">Ingresos</th><th class="num">Egresos</th><th class="num">Saldo (libros)</th><th class="num" title="Ingresos menos egresos sin conciliar">En circulación</th><th class="num">Estimado en banco</th><th class="num">Mínimo</th><th class="num">Disponible Q</th></tr></thead>
            <tbody>${grupos.map((g) => `<tr class="dsp-banco"><td colspan="10"><span class="bk-cod">${g.codigo ?? ''}</span> ${esc(g.nombre || '')} <small>${g.filas.length} cuenta${g.filas.length === 1 ? '' : 's'}</small></td></tr>
              ${g.filas.map((d) => `<tr class="${d.bajo_minimo ? 'dsp-bajo' : ''}"${A(D.cuenta(d))}>
                <td><b>${esc(d.cuenta_numero)}</b><small>${esc(d.cuenta_nombre || '')}</small></td>
                <td ${local(d) ? '' : `title="Tipo de cambio ${Number(d.tipo_cambio)}"`}>${esc(d.moneda_simbolo || d.moneda_iso || '')}${local(d) ? '' : `<small>${Number(d.tipo_cambio)}</small>`}</td>
                <td class="num">${m(d.saldo_inicial)}</td><td class="num">${m(d.ingresos)}</td><td class="num">${m(d.egresos)}</td>
                <td class="num fuerte">${m(d.saldo)}</td>
                <td class="num ${Number(d.circ_ingresos) - Number(d.circ_egresos) < 0 ? 'pc-rojo' : ''}"${A(D.enCirculacion(d))}>${m(Number(d.circ_ingresos) - Number(d.circ_egresos))}</td>
                <td class="num">${m(estimado(d))}</td>
                <td class="num" ${d.bajo_minimo ? 'title="El disponible está bajo el saldo mínimo"' : ''}>${d.bajo_minimo ? '<i class="ti ti-alert-triangle pc-rojo" aria-label="Bajo el mínimo"></i> ' : ''}${m(d.saldo_minimo)}</td>
                <td class="num fuerte">${m(d.saldo_ml)}</td></tr>`).join('')}
              <tr class="dsp-sub"${A(D.banco(g))}><td colspan="5">Total ${esc(g.nombre || '')}</td><td></td><td class="num">${m(g.circ)}</td><td class="num">${m(g.estimado)}</td><td class="num">${m(g.minimo)}</td><td class="num">${m(g.saldo)}</td></tr>`).join('')
              || '<tr><td colspan="10" class="tk-vacio">La generación no tiene cuentas (no hay cuentas activas con esos parámetros).</td></tr>'}</tbody>
            <tfoot><tr${A(D.empresa)}><td colspan="6">Total de la empresa en quetzales</td><td class="num">${m(gen.total_circulacion_ml)}</td><td class="num">${m(totEst)}</td><td></td><td class="num">${m(gen.total_saldo_ml)}</td></tr></tfoot>
          </table>
        </section>
        <section class="dsp-panel dsp-cuentas pc-lineas dsp-compacta" data-dsp-panel="INTEGRACION" ${pestana === 'INTEGRACION' ? '' : 'hidden'}>
          ${integracionHtml(det, movs)}
        </section>
        <section class="dsp-panel dsp-cuentas pc-lineas" data-dsp-panel="ORGANIZACION" ${pestana === 'ORGANIZACION' ? '' : 'hidden'}>
          ${hayOrg ? `<table><thead><tr><th>Empresa · banco</th><th class="num">Cuentas</th><th class="num">Disponible Q</th><th class="num">% de la organización</th><th class="num">En circulación Q</th><th class="num">Estimado en bancos Q</th><th class="num">Bajo su mínimo</th></tr></thead>
            <tbody>${sx.empresas.map((e) => `<tr class="dsp-banco"><td colspan="7"><b>${esc(e.codigo)}</b> · ${esc(e.nombre || '')}${String(e.codigo) === String(gen.localidad_codigo || '') ? ' <small>empresa de la generación</small>' : ''}</td></tr>
              ${e.bancos.sort((a, b) => a.banco_codigo - b.banco_codigo).map((o) => `<tr${A(D.hoja(o))}><td class="dsp-sangria">${esc(o.banco_nombre || '')}</td><td class="num">${o.cuentas}</td><td class="num">${m(o.saldo_ml)}</td><td class="num">${pct(Number(o.saldo_ml), gen.org_saldo_ml)}</td><td class="num">${m(o.circulacion_ml)}</td><td class="num">${m(o.estimado_ml)}</td><td class="num ${o.bajo_minimo ? 'pc-rojo' : ''}">${o.bajo_minimo || '—'}</td></tr>`).join('')}
              <tr class="dsp-sub"${A(D.deEmpresa(e))}><td>Total ${esc(e.codigo)}</td><td class="num">${e.cuentas}</td><td class="num">${m(e.saldo)}</td><td class="num">${pct(e.saldo, gen.org_saldo_ml)}</td><td class="num">${m(e.circ)}</td><td class="num">${m(e.est)}</td><td class="num">${e.bajo || '—'}</td></tr>`).join('')}</tbody>
            <tfoot><tr${A(D.org)}><td>Total de la organización</td><td class="num">${gen.org_cuentas}</td><td class="num">${m(gen.org_saldo_ml)}</td><td class="num">100%</td><td class="num">${m(gen.org_circulacion_ml)}</td><td class="num">${m(gen.org_estimado_ml)}</td><td class="num">${gen.org_bajo_minimo}</td></tr></tfoot>
          </table>` : '<p class="tk-vacio">Esta generación no tiene síntesis de la organización: se agrega a las generaciones nuevas (script 119). Presiona «Generar disponibilidad».</p>'}
        </section>
        <section class="dsp-panel dsp-porbanco" data-dsp-panel="BANCOS" ${pestana === 'BANCOS' ? '' : 'hidden'}>
          <div class="dsp-col"><h3 class="ta-col-titulo"><i class="ti ti-building-bank" aria-hidden="true"></i> Empresa · por banco</h3>
            ${grupos.map((g) => barra(g.nombre, g.saldo, gen.total_saldo_ml, D.banco(g))).join('') || '<p class="tk-vacio">Sin bancos.</p>'}</div>
          <div class="dsp-col"><h3 class="ta-col-titulo"><i class="ti ti-building-community" aria-hidden="true"></i> Organización · por banco</h3>
            ${hayOrg ? sx.bancos.map((b) => `${barra(b.nombre, b.saldo, gen.org_saldo_ml, D.deBanco(b))}<p class="dsp-detb">${b.empresas.map((o) => `${esc(o.localidad_codigo)} Q ${m(o.saldo_ml)}`).join(' · ')}</p>`).join('') : '<p class="tk-vacio">Sin síntesis de la organización.</p>'}</div>
          <div class="dsp-col"><h3 class="ta-col-titulo"><i class="ti ti-building" aria-hidden="true"></i> Organización · por empresa</h3>
            ${hayOrg ? sx.empresas.map((e) => barra(`${e.codigo} · ${e.nombre}`, e.saldo, gen.org_saldo_ml, D.deEmpresa(e))).join('') : '<p class="tk-vacio">Sin síntesis de la organización.</p>'}</div>
        </section>
        <section class="dsp-panel dsp-consol" data-dsp-panel="CONSOLIDADO" ${pestana === 'CONSOLIDADO' ? '' : 'hidden'}>
          ${hayOrg ? (() => { const cx = consolidado(sx); return `
          <div class="dsp-cx-kpis">
            <div class="dsp-cx principal"${A(D.org)}><span>Disponible de la organización</span><b class="${Number(gen.org_saldo_ml) < 0 ? 'neg' : ''}">Q ${m(gen.org_saldo_ml)}</b><small>${gen.org_empresas} empresas · ${cx.bancos.length} bancos · ${gen.org_cuentas} cuentas</small></div>
            <div class="dsp-cx"${A(D.org)}><span>En circulación</span><b class="${Number(gen.org_circulacion_ml) < 0 ? 'neg' : ''}">Q ${m(gen.org_circulacion_ml)}</b><small>Ingresos − egresos sin conciliar</small></div>
            <div class="dsp-cx"${A(D.org)}><span>Estimado en bancos</span><b class="${Number(gen.org_estimado_ml) < 0 ? 'neg' : ''}">Q ${m(gen.org_estimado_ml)}</b><small>Libros + lo que aún no cobran</small></div>
            <div class="dsp-cx ${gen.org_bajo_minimo ? 'alerta' : 'ok'}"${A(gen.org_bajo_minimo ? D.orgBajo : null)}><span>Cuentas bajo su mínimo</span><b>${gen.org_bajo_minimo} de ${gen.org_cuentas}</b><small>${pct(gen.org_bajo_minimo, gen.org_cuentas)} de las cuentas</small></div>
            <div class="dsp-cx"${A(cx.mayor && D.deEmpresa(cx.mayor))}><span>Mayor disponible</span><b class="dsp-cx-txt">${esc(cx.mayor?.codigo || '')} · ${esc(cx.mayor?.nombre || '')}</b><small>Q ${m(cx.mayor?.saldo || 0)} · banco con más: ${esc(cx.bancoMayor?.nombre || '')}</small></div>
            <div class="dsp-cx"${A(cx.menor && D.deEmpresa(cx.menor))}><span>Menor disponible</span><b class="dsp-cx-txt">${esc(cx.menor?.codigo || '')} · ${esc(cx.menor?.nombre || '')}</b><small>Q ${m(cx.menor?.saldo || 0)}</small></div>
          </div>
          <div class="dsp-cuentas pc-lineas dsp-matriz"><table>
            <thead><tr><th>Empresa</th>${cx.bancos.map((b) => `<th class="num">${esc(b.nombre || '')}</th>`).join('')}<th class="num">Total disponible Q</th><th>Participación</th><th class="num">En circulación Q</th><th class="num">Estimado Q</th><th class="num">Cuentas</th><th class="num">Bajo mínimo</th></tr></thead>
            <tbody>${cx.filas.map((e) => `<tr class="${String(e.codigo) === String(gen.localidad_codigo || '') ? 'dsp-propia' : ''}"${A(D.deEmpresa(e))}><td><b>${esc(e.codigo)}</b> · ${esc(e.nombre || '')}</td>
              ${e.porBanco.map((v) => `<td class="num ${v < 0 ? 'pc-rojo' : ''}">${m(v)}</td>`).join('')}
              <td class="num fuerte ${e.saldo < 0 ? 'pc-rojo' : ''}">${m(e.saldo)}</td>
              <td><span class="dsp-part"><i style="--p:${Math.min(100, Math.round(Math.abs(e.saldo) / Math.max(1, ...cx.filas.map((x) => Math.abs(x.saldo))) * 100))}%" class="${e.saldo < 0 ? 'neg' : ''}"></i><small>${pct(e.saldo, gen.org_saldo_ml)}</small></span></td>
              <td class="num">${m(e.circ)}</td><td class="num">${m(e.est)}</td><td class="num">${e.cuentas}</td><td class="num ${e.bajo ? 'pc-rojo' : ''}">${e.bajo || '—'}</td></tr>`).join('')}</tbody>
            <tfoot><tr${A(D.org)}><td>Consolidado de la organización</td>${sx.bancos.map((b) => `<td class="num"${A(D.deBanco(b))}>${m(b.saldo)}</td>`).join('')}<td class="num">${m(gen.org_saldo_ml)}</td><td>100%</td><td class="num">${m(gen.org_circulacion_ml)}</td><td class="num">${m(gen.org_estimado_ml)}</td><td class="num">${gen.org_cuentas}</td><td class="num">${gen.org_bajo_minimo}</td></tr>
              <tr class="dsp-pct"><td>Participación por banco</td>${sx.bancos.map((b) => `<td class="num">${pct(b.saldo, gen.org_saldo_ml)}</td>`).join('')}<td class="num">100%</td><td colspan="5"></td></tr></tfoot>
          </table></div>`; })() : '<p class="tk-vacio">Esta generación no tiene síntesis de la organización: se agrega a las generaciones nuevas (script 119). Presiona «Generar disponibilidad».</p>'}
        </section>
      </div>`;
  }
  // Cambia de pestaña sin volver a pintar el tablero.
  function cambiarPestana(raiz, k) {
    raiz.querySelectorAll('[data-dsp-tab]').forEach((b) => { b.classList.toggle('activa', b.dataset.dspTab === k); b.setAttribute('aria-selected', String(b.dataset.dspTab === k)); });
    raiz.querySelectorAll('[data-dsp-panel]').forEach((p) => { p.hidden = p.dataset.dspPanel !== k; });
    return k;
  }

  // PDF (ventana de impresión) y Excel de una generación: empresa y síntesis de la organización.
  // Integración de cada cuenta para el PDF: tipos de movimiento y, debajo, sus documentos en circulación.
  function integracionPdf(det, movs) {
    return `<h3>Integración de las cuentas</h3>
      <table><thead><tr><th>Concepto</th><th class="n">Doc.</th><th class="n">Conciliado</th><th class="n">Doc.</th><th class="n">En circulación</th><th class="n">Total</th></tr></thead><tbody>
      ${det.map((d) => { const r = integrar(d, movs); return `<tr class="s"><td colspan="6">${esc(d.cuenta_numero)} · ${esc(d.banco_nombre || '')} · ${esc(d.cuenta_nombre || '')} (${esc(d.moneda_simbolo || '')})</td></tr>
        <tr><td>Saldo inicial</td><td></td><td></td><td></td><td></td><td class="n">${m(d.saldo_inicial)}</td></tr>
        ${r.tipos.map((t) => `<tr><td>(${t.s > 0 ? '+' : '−'}) ${t.tx}</td><td class="n">${t.nc}</td><td class="n">${m(t.conc)}</td><td class="n">${t.ncirc}</td><td class="n">${m(t.circ)}</td><td class="n">${m(t.conc + t.circ)}</td></tr>
          ${t.docs.map((x) => `<tr class="d"><td>&nbsp;&nbsp;&nbsp;&nbsp;${esc(docTexto(x))}</td><td></td><td></td><td></td><td class="n">${m(x.valor_cuenta)}</td><td></td></tr>`).join('')}`).join('')}
        <tr class="s"><td>(=) Saldo en libros${r.difiere ? ` (la generación registró ${m(d.saldo)})` : ''}</td><td class="n">${r.nc}</td><td class="n">${m(r.conc)}</td><td class="n">${r.ncirc}</td><td class="n">${m(r.circ)}</td><td class="n">${m(r.libros)}</td></tr>`; }).join('')}
      </tbody></table>`;
  }
  const nivelTexto = (n) => (NIVELES.find((x) => x[0] === n) || NIVELES[0])[1];

  function pdf(gen, det, empresa, org = [], nivel = 'TOTAL', movs = null) {
    const grupos = porBanco(det);
    const sx = sintesis(org);
    imprimir(`Disponibilidad ${gen.correlativo}`, `
      <h1>Disponibilidad bancaria · ${esc(gen.correlativo)} · ${nivelTexto(nivel)}</h1>
      <h2>${esc(empresa)} · ${gen.banco_nombre ? esc(gen.banco_nombre) : 'Todos los bancos'} · ${gen.cuenta_numero ? `cuenta ${esc(gen.cuenta_numero)}` : 'todas las cuentas'} · al ${esc(fmt.fechaDia(gen.fecha_corte))}</h2>
      <div class="cab"><div><b>Disponible empresa Q</b>${m(gen.total_saldo_ml)}</div><div><b>En circulación empresa Q</b>${m(gen.total_circulacion_ml)}</div><div><b>Bajo su mínimo</b>${gen.bajo_minimo} de ${gen.cuentas}</div><div><b>Correlativo</b>${esc(gen.correlativo)}</div>
        ${org.length ? `<div><b>Disponible organización Q</b>${m(gen.org_saldo_ml)}</div><div><b>En circulación organización Q</b>${m(gen.org_circulacion_ml)}</div><div><b>Bajo su mínimo (org.)</b>${gen.org_bajo_minimo} de ${gen.org_cuentas}</div><div><b>Empresas</b>${gen.org_empresas}</div>` : ''}
        <div><b>Generó</b>${esc(gen.usuario || '')} ${esc(gen.usuario_nombre || '')}</div><div><b>Fecha y hora</b>${esc(fhs(gen.generado_en))}</div><div><b>Fecha de corte</b>${esc(fmt.fechaDia(gen.fecha_corte))}</div></div>
      <h3>Cuentas de la empresa</h3>
      <table><thead><tr><th>Cuenta</th><th>Moneda</th><th class="n">Saldo inicial</th><th class="n">Ingresos</th><th class="n">Egresos</th><th class="n">Saldo</th><th class="n">En circulación</th><th class="n">Estimado banco</th><th class="n">Mínimo</th><th class="n">Disponible Q</th></tr></thead><tbody>
        ${grupos.map((g) => `<tr class="s"><td colspan="10">${esc(g.nombre || '')}</td></tr>${g.filas.map((d) => `<tr><td>${esc(d.cuenta_numero)} ${esc(d.cuenta_nombre || '')}</td><td>${esc(d.moneda_simbolo || '')}${local(d) ? '' : ` TC ${Number(d.tipo_cambio)}`}</td><td class="n">${m(d.saldo_inicial)}</td><td class="n">${m(d.ingresos)}</td><td class="n">${m(d.egresos)}</td><td class="n">${m(d.saldo)}</td><td class="n">${m(Number(d.circ_ingresos) - Number(d.circ_egresos))}</td><td class="n">${m(estimado(d))}</td><td class="n">${m(d.saldo_minimo)}${d.bajo_minimo ? ' ⚠' : ''}</td><td class="n">${m(d.saldo_ml)}</td></tr>`).join('')}
          <tr class="s"><td colspan="6">Total ${esc(g.nombre || '')}</td><td class="n">${m(g.circ)}</td><td class="n">${m(g.estimado)}</td><td class="n">${m(g.minimo)}</td><td class="n">${m(g.saldo)}</td></tr>`).join('')}
      </tbody><tfoot><tr><td colspan="6">Total de la empresa en quetzales</td><td class="n">${m(gen.total_circulacion_ml)}</td><td class="n">${m(grupos.reduce((s, g) => s + g.estimado, 0))}</td><td></td><td class="n">${m(gen.total_saldo_ml)}</td></tr></tfoot></table>
      ${nivel !== 'TOTAL' && org.length ? `<h3>Resumen de la organización por empresa</h3>
      <table><thead><tr><th>Empresa</th><th class="n">Cuentas</th><th class="n">Disponible Q</th><th class="n">%</th><th class="n">En circulación Q</th><th class="n">Estimado Q</th><th class="n">Bajo mínimo</th></tr></thead><tbody>
        ${sx.empresas.map((e) => `<tr><td>${esc(e.codigo)} · ${esc(e.nombre || '')}</td><td class="n">${e.cuentas}</td><td class="n">${m(e.saldo)}</td><td class="n">${pct(e.saldo, gen.org_saldo_ml)}</td><td class="n">${m(e.circ)}</td><td class="n">${m(e.est)}</td><td class="n">${e.bajo}</td></tr>`).join('')}
      </tbody><tfoot><tr><td>Total de la organización</td><td class="n">${gen.org_cuentas}</td><td class="n">${m(gen.org_saldo_ml)}</td><td class="n">100%</td><td class="n">${m(gen.org_circulacion_ml)}</td><td class="n">${m(gen.org_estimado_ml)}</td><td class="n">${gen.org_bajo_minimo}</td></tr></tfoot></table>` : ''}
      ${nivel !== 'RESUMIDA' && movs ? integracionPdf(det, movs) : ''}
      ${nivel === 'TOTAL' && org.length ? `<h3>Síntesis de la organización</h3>
      <table><thead><tr><th>Empresa · banco</th><th class="n">Cuentas</th><th class="n">Disponible Q</th><th class="n">%</th><th class="n">En circulación Q</th><th class="n">Estimado Q</th><th class="n">Bajo mínimo</th></tr></thead><tbody>
        ${sx.empresas.map((e) => `<tr class="s"><td colspan="7">${esc(e.codigo)} · ${esc(e.nombre || '')}</td></tr>${e.bancos.map((o) => `<tr><td>&nbsp;&nbsp;${esc(o.banco_nombre || '')}</td><td class="n">${o.cuentas}</td><td class="n">${m(o.saldo_ml)}</td><td class="n">${pct(Number(o.saldo_ml), gen.org_saldo_ml)}</td><td class="n">${m(o.circulacion_ml)}</td><td class="n">${m(o.estimado_ml)}</td><td class="n">${o.bajo_minimo}</td></tr>`).join('')}
          <tr class="s"><td>Total ${esc(e.codigo)}</td><td class="n">${e.cuentas}</td><td class="n">${m(e.saldo)}</td><td class="n">${pct(e.saldo, gen.org_saldo_ml)}</td><td class="n">${m(e.circ)}</td><td class="n">${m(e.est)}</td><td class="n">${e.bajo}</td></tr>`).join('')}
      </tbody><tfoot><tr><td>Total de la organización</td><td class="n">${gen.org_cuentas}</td><td class="n">${m(gen.org_saldo_ml)}</td><td class="n">100%</td><td class="n">${m(gen.org_circulacion_ml)}</td><td class="n">${m(gen.org_estimado_ml)}</td><td class="n">${gen.org_bajo_minimo}</td></tr></tfoot></table>
      <h3>Organización por banco</h3>
      <table><thead><tr><th>Banco</th><th class="n">Cuentas</th><th class="n">Disponible Q</th><th class="n">%</th><th class="n">En circulación Q</th><th class="n">Estimado Q</th><th class="n">Bajo mínimo</th></tr></thead><tbody>
        ${sx.bancos.map((b) => `<tr><td>${esc(b.nombre || '')}</td><td class="n">${b.cuentas}</td><td class="n">${m(b.saldo)}</td><td class="n">${pct(b.saldo, gen.org_saldo_ml)}</td><td class="n">${m(b.circ)}</td><td class="n">${m(b.est)}</td><td class="n">${b.bajo}</td></tr>`).join('')}</tbody></table>
      ${(() => { const cx = consolidado(sx); return `<h3>Consolidado general de la organización</h3>
      <div class="cab"><div><b>Disponible Q</b>${m(gen.org_saldo_ml)}</div><div><b>En circulación Q</b>${m(gen.org_circulacion_ml)}</div><div><b>Estimado en bancos Q</b>${m(gen.org_estimado_ml)}</div><div><b>Bajo su mínimo</b>${gen.org_bajo_minimo} de ${gen.org_cuentas}</div>
        <div><b>Empresas</b>${gen.org_empresas}</div><div><b>Bancos</b>${cx.bancos.length}</div><div><b>Mayor disponible</b>${esc(cx.mayor?.codigo || '')} · Q ${m(cx.mayor?.saldo || 0)}</div><div><b>Menor disponible</b>${esc(cx.menor?.codigo || '')} · Q ${m(cx.menor?.saldo || 0)}</div></div>
      <table><thead><tr><th>Empresa</th>${cx.bancos.map((b) => `<th class="n">${esc(b.nombre || '')}</th>`).join('')}<th class="n">Total Q</th><th class="n">%</th><th class="n">En circulación Q</th><th class="n">Estimado Q</th><th class="n">Cuentas</th><th class="n">Bajo mínimo</th></tr></thead><tbody>
        ${cx.filas.map((e) => `<tr><td>${esc(e.codigo)} · ${esc(e.nombre || '')}</td>${e.porBanco.map((v) => `<td class="n">${m(v)}</td>`).join('')}<td class="n">${m(e.saldo)}</td><td class="n">${pct(e.saldo, gen.org_saldo_ml)}</td><td class="n">${m(e.circ)}</td><td class="n">${m(e.est)}</td><td class="n">${e.cuentas}</td><td class="n">${e.bajo}</td></tr>`).join('')}</tbody>
      <tfoot><tr><td>Consolidado</td>${sx.bancos.map((b) => `<td class="n">${m(b.saldo)}</td>`).join('')}<td class="n">${m(gen.org_saldo_ml)}</td><td class="n">100%</td><td class="n">${m(gen.org_circulacion_ml)}</td><td class="n">${m(gen.org_estimado_ml)}</td><td class="n">${gen.org_cuentas}</td><td class="n">${gen.org_bajo_minimo}</td></tr>
        <tr><td>Participación por banco</td>${sx.bancos.map((b) => `<td class="n">${pct(b.saldo, gen.org_saldo_ml)}</td>`).join('')}<td class="n">100%</td><td colspan="5"></td></tr></tfoot></table>`; })()}` : ''}
      <div class="firmas"><div>Elaboró: ${esc(gen.usuario || '')}</div><div>Revisó</div><div>Autorizó</div></div>`);
  }

  function excel(gen, det, empresa, org = [], nivel = 'TOTAL', movs = null) {
    if (!window.REPORTE_XLSX) return;
    window.REPORTE_XLSX.generar(cfgExcel(gen, det, empresa, org, nivel, movs));
  }
  // Contenido del reporte (columnas y filas del Excel); lo usan el Excel y los Reportes gerenciales.
  function cfgExcel(gen, det, empresa, org = [], nivel = 'TOTAL', movs = null) {
    const grupos = porBanco(det);
    const sx = sintesis(org);
    const filas = [{ tipo: 'nota', valores: ['CUENTAS DE LA EMPRESA'] }];
    grupos.forEach((g) => {
      filas.push({ tipo: 'grupo', valores: [`${g.codigo ?? ''} · ${g.nombre || ''}`] });
      g.filas.forEach((d) => filas.push({ valores: [d.cuenta_numero, d.cuenta_nombre || '', local(d) ? (d.moneda_simbolo || 'Q') : `${d.moneda_simbolo || d.moneda_iso} · TC ${Number(d.tipo_cambio)}`,
        Number(d.saldo_inicial), Number(d.ingresos), Number(d.egresos), Number(d.saldo), Number(d.circ_ingresos) - Number(d.circ_egresos), estimado(d), Number(d.saldo_minimo), Number(d.saldo_ml), d.bajo_minimo ? 'Bajo el mínimo' : ''] }));
      filas.push({ tipo: 'subtotal', valores: [`Total ${g.nombre || ''}`, '', '', null, null, null, null, g.circ, g.estimado, g.minimo, g.saldo, ''] });
    });
    filas.push({ tipo: 'total', valores: ['Total de la empresa en quetzales', '', '', null, null, null, null, Number(gen.total_circulacion_ml), grupos.reduce((s, g) => s + g.estimado, 0), null, Number(gen.total_saldo_ml), `${gen.bajo_minimo} bajo su mínimo`] });
    if (nivel !== 'TOTAL' && org.length) {
      filas.push({ tipo: 'nota', valores: [''] }, { tipo: 'nota', valores: ['RESUMEN DE LA ORGANIZACIÓN POR EMPRESA', '', '', 'Cuentas', '', '', '', 'En circulación Q', 'Estimado Q', '% org.', 'Disponible Q', 'Bajo mínimo'] });
      sx.empresas.forEach((e) => filas.push({ valores: [e.codigo, e.nombre || '', '', e.cuentas, null, null, null, e.circ, e.est, pct(e.saldo, gen.org_saldo_ml), e.saldo, e.bajo], formatos: { 3: 'entero' } }));
      filas.push({ tipo: 'total', valores: ['Total de la organización', '', '', gen.org_cuentas, null, null, null, Number(gen.org_circulacion_ml), Number(gen.org_estimado_ml), '100%', Number(gen.org_saldo_ml), gen.org_bajo_minimo], formatos: { 3: 'entero' } });
    }
    if (nivel !== 'RESUMIDA' && movs) {
      filas.push({ tipo: 'nota', valores: [''] }, { tipo: 'nota', valores: ['INTEGRACIÓN DE LAS CUENTAS', 'Documento en circulación', '', 'Doc. conciliados', 'Conciliado', 'En circulación', 'Total', '', '', '', '', 'Doc. en circulación'] });
      det.forEach((d) => {
        const r = integrar(d, movs);
        filas.push({ tipo: 'grupo', valores: [`${d.cuenta_numero} · ${d.banco_nombre || ''}`, d.cuenta_nombre || '', d.moneda_simbolo || d.moneda_iso || ''] });
        filas.push({ valores: ['Saldo inicial', '', '', null, null, null, Number(d.saldo_inicial), null, null, null, null, ''] });
        r.tipos.forEach((t) => {
          filas.push({ valores: [`(${t.s > 0 ? '+' : '−'}) ${t.tx}`, '', '', t.nc, t.conc, t.circ, t.conc + t.circ, null, null, null, null, t.ncirc], formatos: { 3: 'entero', 11: 'entero' } });
          t.docs.forEach((x) => filas.push({ valores: ['', docTexto(x), '', null, null, Number(x.valor_cuenta || 0), null, null, null, null, null, ''] }));
        });
        filas.push({ tipo: 'subtotal', valores: ['(=) Saldo en libros', r.difiere ? `La generación registró ${m(d.saldo)}` : '', '', r.nc, r.conc, r.circ, r.libros, null, null, null, null, r.ncirc], formatos: { 3: 'entero', 11: 'entero' } });
      });
    }
    if (nivel === 'TOTAL' && org.length) {
      filas.push({ tipo: 'nota', valores: [''] }, { tipo: 'nota', valores: ['SÍNTESIS DE LA ORGANIZACIÓN', '', '', 'Cuentas', '', '', '', 'En circulación Q', 'Estimado Q', '% org.', 'Disponible Q', 'Bajo mínimo'] });
      sx.empresas.forEach((e) => {
        filas.push({ tipo: 'grupo', valores: [`${e.codigo} · ${e.nombre || ''}`] });
        e.bancos.forEach((o) => filas.push({ valores: ['', o.banco_nombre || '', '', o.cuentas, null, null, null, Number(o.circulacion_ml), Number(o.estimado_ml), pct(Number(o.saldo_ml), gen.org_saldo_ml), Number(o.saldo_ml), o.bajo_minimo] }));
        filas.push({ tipo: 'subtotal', valores: [`Total ${e.codigo}`, '', '', e.cuentas, null, null, null, e.circ, e.est, pct(e.saldo, gen.org_saldo_ml), e.saldo, e.bajo] });
      });
      filas.push({ tipo: 'total', valores: ['Total de la organización', '', '', gen.org_cuentas, null, null, null, Number(gen.org_circulacion_ml), Number(gen.org_estimado_ml), '100%', Number(gen.org_saldo_ml), gen.org_bajo_minimo] });
      filas.push({ tipo: 'nota', valores: [''] }, { tipo: 'nota', valores: ['ORGANIZACIÓN POR BANCO'] });
      sx.bancos.forEach((b) => filas.push({ valores: [b.nombre || '', b.empresas.map((o) => `${o.localidad_codigo} ${m(o.saldo_ml)}`).join(' · '), '', b.cuentas, null, null, null, b.circ, b.est, pct(b.saldo, gen.org_saldo_ml), b.saldo, b.bajo] }));
      const cx = consolidado(sx);
      filas.push({ tipo: 'nota', valores: [''] }, { tipo: 'nota', valores: ['CONSOLIDADO GENERAL DE LA ORGANIZACIÓN'] });
      filas.push({ valores: ['Disponible Q', `${gen.org_empresas} empresas · ${cx.bancos.length} bancos · ${gen.org_cuentas} cuentas`, '', null, null, null, null, Number(gen.org_circulacion_ml), Number(gen.org_estimado_ml), '100%', Number(gen.org_saldo_ml), `${gen.org_bajo_minimo} bajo su mínimo`] });
      filas.push({ valores: ['Mayor disponible', `${cx.mayor?.codigo || ''} · ${cx.mayor?.nombre || ''}`, '', null, null, null, null, null, null, pct(cx.mayor?.saldo || 0, gen.org_saldo_ml), cx.mayor?.saldo || 0, ''] });
      filas.push({ valores: ['Menor disponible', `${cx.menor?.codigo || ''} · ${cx.menor?.nombre || ''}`, '', null, null, null, null, null, null, pct(cx.menor?.saldo || 0, gen.org_saldo_ml), cx.menor?.saldo || 0, ''] });
      if (cx.bancos.length <= 3) {
        const cab = ['Empresa', '', '', 'Cuentas', ...cx.bancos.map((b) => `${b.nombre} Q`)];
        while (cab.length < 7) cab.push('');
        filas.push({ tipo: 'grupo', valores: [...cab, 'En circulación Q', 'Estimado Q', '% org.', 'Total disponible Q', 'Bajo mínimo'] });
        cx.filas.forEach((e) => { const v = [...e.porBanco]; while (v.length < 3) v.push(null); filas.push({ valores: [`${e.codigo}`, e.nombre || '', '', e.cuentas, ...v, e.circ, e.est, pct(e.saldo, gen.org_saldo_ml), e.saldo, e.bajo] }); });
        const tb = sx.bancos.map((b) => b.saldo); while (tb.length < 3) tb.push(null);
        filas.push({ tipo: 'total', valores: ['Consolidado', '', '', gen.org_cuentas, ...tb, Number(gen.org_circulacion_ml), Number(gen.org_estimado_ml), '100%', Number(gen.org_saldo_ml), gen.org_bajo_minimo] });
        const pb = sx.bancos.map((b) => pct(b.saldo, gen.org_saldo_ml)); while (pb.length < 3) pb.push('');
        filas.push({ tipo: 'nota', valores: ['Participación por banco', '', '', '', ...pb] });
      } else {
        cx.filas.forEach((e) => { filas.push({ tipo: 'grupo', valores: [`${e.codigo} · ${e.nombre || ''}`, '', '', e.cuentas, null, null, null, e.circ, e.est, pct(e.saldo, gen.org_saldo_ml), e.saldo, e.bajo] }); cx.bancos.forEach((b, i) => filas.push({ valores: ['', b.nombre || '', '', null, null, null, null, null, null, pct(e.porBanco[i], gen.org_saldo_ml), e.porBanco[i], ''] })); });
        filas.push({ tipo: 'total', valores: ['Consolidado', '', '', gen.org_cuentas, null, null, null, Number(gen.org_circulacion_ml), Number(gen.org_estimado_ml), '100%', Number(gen.org_saldo_ml), gen.org_bajo_minimo] });
      }
    }
    return {
      titulo: `Disponibilidad bancaria · ${gen.correlativo} · ${nivelTexto(nivel)}`,
      parametros: [`Empresa: ${empresa}`, `Nivel: ${nivelTexto(nivel)}`, `Banco: ${gen.banco_nombre || 'Todos'}`, `Cuenta: ${gen.cuenta_numero || 'Todas'}`, `Fecha de corte: ${fmt.fechaDia(gen.fecha_corte)}`,
        `Generó: ${gen.usuario || ''}${gen.usuario_nombre ? ` · ${gen.usuario_nombre}` : ''}`, `Generado: ${fhs(gen.generado_en)}`],
      orgId: gen.organizacion_id, locId: gen.localidad_id, hoja: gen.correlativo, archivo: `disponibilidad_${gen.correlativo}`,
      columnas: [{ titulo: 'Cuenta / empresa', ancho: 22 }, { titulo: 'Nombre / banco', ancho: 34 }, { titulo: 'Moneda', ancho: 14 }, { titulo: 'Saldo inicial · cuentas', ancho: 15, tipo: 'monto' }, { titulo: 'Ingresos', ancho: 15, tipo: 'monto' },
        { titulo: 'Egresos', ancho: 15, tipo: 'monto' }, { titulo: 'Saldo (libros)', ancho: 16, tipo: 'monto' }, { titulo: 'En circulación', ancho: 15, tipo: 'monto' }, { titulo: 'Estimado en banco', ancho: 16, tipo: 'monto' },
        { titulo: 'Mínimo · %', ancho: 13, tipo: 'monto' }, { titulo: 'Disponible Q', ancho: 16, tipo: 'monto' }, { titulo: 'Observación', ancho: 16 }],
      filas, n: det.length,
      kpis: [['Cuentas', det.length], ['Disponible', `Q ${m(gen.total_saldo_ml)}`], ['En circulación', `Q ${m(gen.total_circulacion_ml)}`], ['Estimado en bancos', `Q ${m(porBanco(det).reduce((t, g) => t + g.estimado, 0))}`], ['Bajo su mínimo', gen.bajo_minimo]]
    };
  }

  // Sin pantalla (Reportes gerenciales): genera y guarda la disponibilidad de todas las cuentas a la fecha de corte y
  // devuelve su contenido; detallada incluye la integración de cada cuenta.
  window.DISPONIBILIDAD = {
    // o: { banco, cuenta, nivel: 'RESUMIDA' | 'DETALLADA' | 'TOTAL' } (sin nivel: según el contenido).
    async cfg(sb, loc, fecha, empresa, contenido = 'RESUMIDO', o = {}) {
      const { data, error } = await sb.rpc('generar_disponibilidad', { p_loc: loc, p_banco: o.banco ? Number(o.banco) : null, p_cuenta: o.cuenta ? Number(o.cuenta) : null, p_fecha: fecha });
      if (error) throw new Error(sinTabla(error) ? AVISO_SCRIPT : window.UI.traducirError(error));
      const act = await leerGeneracion(sb, data.id);
      if (act.error) throw act.error;
      const nivel = o.nivel || (contenido === 'DETALLADO' ? 'DETALLADA' : 'RESUMIDA');
      if (nivel !== 'RESUMIDA') await movimientosDe(sb, act);
      return cfgExcel(act.gen, act.det, empresa, act.org, nivel, act.movs);
    }
  };

  async function leerGeneracion(sb, id) {
    const [g, d, o] = await Promise.all([
      sb.from('disponibilidad_generaciones').select('*').eq('id', id).maybeSingle(),
      sb.from('disponibilidad_detalle').select('*').eq('generacion_id', id).order('orden'),
      sb.from('disponibilidad_organizacion').select('*').eq('generacion_id', id).order('localidad_codigo').order('banco_codigo')
    ]);
    const gen = g.data;
    if (gen) {
      const { data: l } = await sb.from('localidades').select('codigo').eq('id', gen.localidad_id).maybeSingle();
      gen.localidad_codigo = l?.codigo || '';
    }
    // Sin el script 119 no hay síntesis de la organización: se muestra solo la empresa.
    return { gen, det: d.data || [], org: o.error ? [] : o.data || [], error: g.error || d.error };
  }

  // ===================== Disponibilidad bancaria (proceso) =====================
  window.PANTALLAS['disponibilidad-bancaria'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Disponibilidad bancaria', icono: 'ti-chart-line', clase: 'bk-movimientos dsp-proceso' });
    const { sb } = ctx;
    const f = { banco: '', cuenta: '', fecha: fmt.hoy() };
    let cuentas = [];
    let actual = null; // { gen, det, org }
    let pestana = 'CUENTAS';
    const empresa = () => { const l = ctx.localidad(ctx.sel.loc); return l ? `${l.codigo} · ${l.nombre_comercial}` : ''; };
    const bancosConCuenta = () => (ctx.bancosLoc ? ctx.bancosLoc() : ctx.bancos || []).filter((b) => cuentas.some((c) => c.banco_id === b.id));

    function pintarFiltros() {
      const cs = cuentas.filter((c) => !f.banco || String(c.banco_id) === f.banco);
      ctx.filtros(`
        <label class="campo"><span>Banco</span><select name="banco"><option value="">Todos los bancos</option>${bancosConCuenta().map((b) => `<option value="${b.id}" ${f.banco === String(b.id) ? 'selected' : ''}>${b.codigo} · ${esc(b.nombre)}</option>`).join('')}</select></label>
        <label class="campo dsp-cta"><span>Cuenta bancaria</span><select name="cuenta"><option value="">Todas las cuentas</option>${cs.map((c) => `<option value="${c.id}" ${f.cuenta === String(c.id) ? 'selected' : ''}>${esc(c.numero)} · ${esc(c.nombre)}</option>`).join('')}</select></label>
        <label class="campo"><span>Disponibilidad al</span><input type="date" name="fecha" value="${f.fecha}" max="${fmt.hoy()}"></label>`,
        `<button type="button" class="boton primario dsp-generar" data-accion="generar"><i class="ti ti-player-play" aria-hidden="true"></i><span><b>Generar disponibilidad</b><small>Se guarda en el histórico</small></span></button>`);
    }

    async function iniciar() {
      if (!(await ctx.cargarBase())) return;
      await cargarLocalidad();
    }
    async function cargarLocalidad() {
      cuentas = await ctx.cuentasBancarias();
      if (f.cuenta && !cuentas.some((c) => String(c.id) === f.cuenta)) f.cuenta = '';
      pintarFiltros();
      // Al abrir se muestra la última generación de la empresa.
      actual = null;
      if (ctx.sel.loc) {
        const { data, error } = await sb.from('disponibilidad_generaciones').select('id').eq('localidad_id', ctx.sel.loc).order('generado_en', { ascending: false }).limit(1);
        if (error && sinTabla(error)) { ctx.pDet.innerHTML = ctx.vacio(AVISO_SCRIPT, 'ti-alert-triangle'); return; }
        if (data?.[0]) actual = await leerGeneracion(sb, data[0].id);
      }
      pintar();
    }

    function pintar() {
      ctx.pMae.innerHTML = '';
      if (!ctx.sel.loc) { ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.'); return; }
      ctx.pDet.innerHTML = actual?.gen ? tablero(actual.gen, actual.det, actual.org, { pestana, movs: actual.movs })
        : `<div class="dsp-vacio">${ctx.vacio('Elige el banco, la cuenta y la fecha, y presiona «Generar disponibilidad». Cada generación queda guardada en la Consulta de Disponibilidad.', 'ti-chart-line')}</div>`;
      if (actual?.gen && pestana === 'INTEGRACION') pintarIntegracion(sb, actual, ctx.pDet);
    }

    async function generar(boton) {
      if (!ctx.sel.loc) return window.FIN.aviso('Elige la empresa');
      boton.disabled = true;
      const { data, error } = await sb.rpc('generar_disponibilidad', { p_loc: ctx.sel.loc, p_banco: f.banco ? Number(f.banco) : null, p_cuenta: f.cuenta ? Number(f.cuenta) : null, p_fecha: f.fecha });
      boton.disabled = false;
      if (error) return window.FIN.aviso(sinTabla(error) ? AVISO_SCRIPT : window.UI.traducirError(error));
      actual = await leerGeneracion(sb, data.id);
      window.FIN.aviso(`Disponibilidad ${data.correlativo} generada y guardada`);
      pintar();
    }

    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') { f.banco = ''; f.cuenta = ''; return cargarLocalidad(); }
      if (cambio === 'otro') {
        const n = e.target.name;
        if (n === 'banco') { f.banco = e.target.value; f.cuenta = ''; return pintarFiltros(); }
        if (n === 'cuenta' || n === 'fecha') f[n] = e.target.value;
      }
    });
    cont.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-integ]')) e.target.click(); });
    cont.addEventListener('click', (e) => {
      const tb = e.target.closest('[data-dsp-tab]');
      if (tb) { pestana = cambiarPestana(ctx.pDet, tb.dataset.dspTab); if (pestana === 'INTEGRACION') pintarIntegracion(sb, actual, ctx.pDet); return; }
      const ti = e.target.closest('[data-integ]');
      if (ti && actual) return verDocs(ti, actual, e.target.closest('td'), empresa());
      const ac = e.target.closest('[data-accion]');
      if (!ac) return;
      if (ac.dataset.accion === 'generar') return generar(ac);
      if ((ac.dataset.accion === 'pdf' || ac.dataset.accion === 'excel') && actual?.gen) return reporte(sb, ac.dataset.accion, actual, empresa());
    });
    iniciar();
  };

  // ===================== Consulta de Disponibilidad (histórico) =====================
  window.PANTALLAS['consulta-de-disponibilidad'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Consulta de Disponibilidad', icono: 'ti-file-search', clase: 'bk-movimientos bk-consultar cb-apilado bk-consulta-cheques dsp-consulta' });
    const { sb } = ctx;
    const [anio] = fmt.hoy().split('-');
    const f = { desde: `${anio}-01-01`, hasta: fmt.hoy(), banco: '', usuario: '', buscar: '' };
    let lista = [], sel = null, actual = null, consulta = 0, pestana = 'CUENTAS';
    const empresa = () => { const l = ctx.localidad(ctx.sel.loc); return l ? `${l.codigo} · ${l.nombre_comercial}` : ''; };

    function pintarFiltros() {
      const usuarios = [...new Set(lista.map((g) => g.usuario).filter(Boolean))].sort();
      ctx.filtros(`
        <label class="campo"><span>Banco</span><select name="banco"><option value="">Todos</option>${(ctx.bancosLoc ? ctx.bancosLoc() : []).map((b) => `<option value="${b.id}" ${f.banco === String(b.id) ? 'selected' : ''}>${b.codigo} · ${esc(b.nombre)}</option>`).join('')}</select></label>
        <label class="campo"><span>Generó</span><select name="usuario"><option value="">Todos los usuarios</option>${usuarios.map((u) => `<option ${f.usuario === u ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></label>
        <label class="campo"><span>Generadas desde</span><input type="date" name="desde" value="${f.desde}" max="${f.hasta}"></label>
        <label class="campo"><span>Hasta</span><input type="date" name="hasta" value="${f.hasta}" min="${f.desde}"></label>`,
        '<button type="button" class="boton cqc-excel" data-accion="excel-lista" title="Listado de generaciones en Excel"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i><span><b>Generar Excel</b><small>Listado del histórico</small></span></button>');
    }

    async function iniciar() {
      if (!(await ctx.cargarBase())) return;
      await cargarLocalidad();
    }
    async function cargarLocalidad() {
      // Fecha inicial por omisión: la de la primera generación de la empresa.
      const pr = ctx.sel.loc ? await sb.from('disponibilidad_generaciones').select('generado_en').eq('localidad_id', ctx.sel.loc).order('generado_en').limit(1) : { data: [] };
      if (pr.error && sinTabla(pr.error)) { pintarFiltros(); ctx.pMae.innerHTML = ctx.vacio(AVISO_SCRIPT, 'ti-alert-triangle'); ctx.pDet.innerHTML = ''; return; }
      f.desde = pr.data?.[0] ? String(new Date(pr.data[0].generado_en).toLocaleDateString('en-CA', { timeZone: 'America/Guatemala' })) : `${anio}-01-01`;
      if (f.hasta < f.desde) f.hasta = fmt.hoy();
      await consultar();
    }
    async function consultar(id = sel?.id) {
      const loc = ctx.sel.loc;
      if (!loc) { lista = []; pintarFiltros(); pintar(); return; }
      const yo = ++consulta;
      const fin = new Date(`${f.hasta}T23:59:59-06:00`).toISOString();
      const ini = new Date(`${f.desde}T00:00:00-06:00`).toISOString();
      let q = sb.from('disponibilidad_generaciones').select('*').eq('localidad_id', loc).gte('generado_en', ini).lte('generado_en', fin).order('generado_en', { ascending: false }).limit(1000);
      if (f.banco) q = q.eq('banco_id', Number(f.banco));
      const { data, error } = await q;
      if (yo !== consulta) return;
      if (error) { ctx.pMae.innerHTML = ctx.vacio(sinTabla(error) ? AVISO_SCRIPT : error.message, 'ti-alert-triangle'); return; }
      lista = data || [];
      pintarFiltros();
      sel = visibles().find((g) => g.id === id) || visibles()[0] || null;
      pintarMaestro();
      await elegir(sel);
    }
    const visibles = () => {
      const q = f.buscar.trim().toLowerCase();
      return lista.filter((g) => (!f.usuario || g.usuario === f.usuario) && (!q || [g.correlativo, g.usuario, g.usuario_nombre, g.banco_nombre, g.cuenta_numero].some((v) => String(v || '').toLowerCase().includes(q))));
    };

    function pintarMaestro() {
      const filas = visibles();
      ctx.pMae.innerHTML = `
        <header class="tk-bandeja-cab cc-cab">
          <h2>Generaciones <small>${filas.length}</small></h2>
          <div class="ta-totales pc-resumen">
            <span class="ta-total"><b>${new Set(filas.map((g) => g.usuario)).size}</b> usuarios</span>
            ${filas[0] ? `<span class="ta-total"><b>${esc(filas[0].correlativo)}</b> la más reciente</span>` : ''}
          </div>
          <label class="tk-buscar"><i class="ti ti-search" aria-hidden="true"></i><input type="search" data-buscar placeholder="Correlativo, usuario, banco o cuenta…" value="${esc(f.buscar)}" aria-label="Buscar generaciones"></label>
        </header>
        <div class="ta-tabla cc-tabla">
          <table class="dsp-lista"><thead><tr><th>Correlativo</th><th>Generada</th><th>Disponibilidad al</th><th>Banco · cuenta</th><th class="num">Cuentas</th><th class="num">Disponible Q</th><th class="num">En circulación Q</th><th>Bajo mínimo</th><th>Generó</th></tr></thead>
            <tbody>${filas.map((g) => `<tr data-gen="${g.id}" class="${sel && sel.id === g.id ? 'actual' : ''}" tabindex="0">
              <td class="fuerte">${esc(g.correlativo)}</td><td>${esc(fhs(g.generado_en))}</td><td>${esc(fmt.fechaDia(g.fecha_corte))}</td>
              <td>${esc(g.banco_nombre || 'Todos los bancos')}<small>${esc(g.cuenta_numero || 'Todas las cuentas')}</small></td>
              <td class="num">${g.cuentas}</td><td class="num fuerte">${m(g.total_saldo_ml)}</td><td class="num ${Number(g.total_circulacion_ml) < 0 ? 'pc-rojo' : ''}">${m(g.total_circulacion_ml)}</td>
              <td>${g.bajo_minimo ? `<span class="pc-marca anulada">${g.bajo_minimo}</span>` : '<span class="pc-marca aprobada">Ninguna</span>'}</td>
              <td>${esc(g.usuario || '')}<small>${esc(g.usuario_nombre || '')}</small></td></tr>`).join('')
              || `<tr><td colspan="9" class="tk-vacio"><i class="ti ti-file-search" aria-hidden="true"></i>${!ctx.sel.loc ? 'Elige la empresa.' : 'No hay generaciones con estos parámetros. Genera una en Bancos · Disponibilidad bancaria.'}</td></tr>`}</tbody></table>
        </div>`;
    }
    async function elegir(g) {
      sel = g;
      actual = null;
      ctx.pMae.querySelectorAll('tr[data-gen]').forEach((tr) => tr.classList.toggle('actual', !!g && tr.dataset.gen === String(g.id)));
      if (!g) { ctx.pDet.innerHTML = ctx.vacio(ctx.sel.loc ? 'Elige una generación para ver su detalle.' : 'Elige la empresa.', 'ti-file-search'); return; }
      ctx.pDet.innerHTML = ctx.vacio('Cargando la generación…', 'ti-loader-2');
      const r = await leerGeneracion(sb, g.id);
      if (sel !== g) return;
      actual = r;
      ctx.pDet.innerHTML = tablero(r.gen, r.det, r.org, { pestana });
      if (r.gen && pestana === 'INTEGRACION') pintarIntegracion(sb, r, ctx.pDet);
    }
    function pintar() { pintarMaestro(); elegir(sel); }

    function excelLista() {
      const filas = visibles();
      if (!filas.length) return window.FIN.aviso('No hay generaciones con estos parámetros');
      window.REPORTE_XLSX.generar({
        titulo: 'Consulta de Disponibilidad',
        parametros: [`Empresa: ${empresa()}`, `Generadas del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`, `Banco: ${f.banco ? (ctx.banco(Number(f.banco))?.nombre || '') : 'Todos'}`, `Generó: ${f.usuario || 'Todos'}`],
        orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Disponibilidad', archivo: `consulta_disponibilidad_${f.desde}_${f.hasta}`, autofiltro: true,
        columnas: [{ titulo: 'Correlativo', ancho: 18 }, { titulo: 'Generada', ancho: 20 }, { titulo: 'Disponibilidad al', ancho: 14 }, { titulo: 'Banco', ancho: 24 }, { titulo: 'Cuenta', ancho: 16 },
          { titulo: 'Cuentas', ancho: 9, tipo: 'numero' }, { titulo: 'Disponible Q', ancho: 16, tipo: 'monto' }, { titulo: 'En circulación Q', ancho: 16, tipo: 'monto' }, { titulo: 'Bajo mínimo', ancho: 11, tipo: 'numero' }, { titulo: 'Generó', ancho: 20 }],
        filas: filas.map((g) => ({ valores: [g.correlativo, fhs(g.generado_en), fmt.fechaDia(g.fecha_corte), g.banco_nombre || 'Todos', g.cuenta_numero || 'Todas', g.cuentas, Number(g.total_saldo_ml), Number(g.total_circulacion_ml), g.bajo_minimo, `${g.usuario || ''}${g.usuario_nombre ? ` · ${g.usuario_nombre}` : ''}`] }))
      });
    }

    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') { sel = null; f.banco = ''; f.usuario = ''; return cargarLocalidad(); }
      if (cambio === 'otro') {
        const n = e.target.name;
        if (n === 'usuario') { f.usuario = e.target.value; pintarMaestro(); return elegir(visibles().find((g) => g.id === sel?.id) || visibles()[0] || null); }
        if (n === 'banco' || n === 'desde' || n === 'hasta') { f[n] = e.target.value; sel = null; return consultar(); }
      }
    });
    cont.addEventListener('input', (e) => {
      if (!e.target.matches('[data-buscar]')) return;
      f.buscar = e.target.value;
      const pos = e.target.selectionStart;
      pintarMaestro();
      const b = ctx.pMae.querySelector('[data-buscar]'); b.focus(); b.setSelectionRange(pos, pos);
    });
    cont.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('tr[data-gen], [data-integ]')) e.target.click(); });
    cont.addEventListener('click', (e) => {
      const tb = e.target.closest('[data-dsp-tab]');
      if (tb) { pestana = cambiarPestana(ctx.pDet, tb.dataset.dspTab); if (pestana === 'INTEGRACION') pintarIntegracion(sb, actual, ctx.pDet); return; }
      const ti = e.target.closest('[data-integ]');
      if (ti && actual) return verDocs(ti, actual, e.target.closest('td'), empresa());
      const tr = e.target.closest('tr[data-gen]');
      if (tr && ctx.pMae.contains(tr)) return elegir(lista.find((g) => String(g.id) === tr.dataset.gen));
      const ac = e.target.closest('[data-accion]');
      if (!ac) return;
      if (ac.dataset.accion === 'excel-lista') return excelLista();
      if ((ac.dataset.accion === 'pdf' || ac.dataset.accion === 'excel') && actual?.gen) return reporte(sb, ac.dataset.accion, actual, empresa());
    });
    iniciar();
  };
})();
