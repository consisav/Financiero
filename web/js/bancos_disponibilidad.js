// Caja y Bancos · Bancos · Disponibilidad integrada (la Disponibilidad bancaria pasó a disponibilidad.js), con el diseño de
// los depósitos (encabezado en tarjetas y pestañas). Son consultas: no se modifican.
//   Disponibilidad bancaria (empresa): la cuenta elegida con su saldo inicial, ingresos (depósitos
//   y notas de crédito), egresos (notas de débito y cheques) y saldo final en un rango de fechas; pestañas
//   con su movimiento y disponible acumulado, el resumen de todas las cuentas y los totales por
//   tipo de documento.
//   Disponibilidad integrada (organización de la empresa elegida): todas las cuentas de todas sus
//   localidades a una fecha, en su moneda y en quetzales, con su saldo mínimo: indicadores, saldos por moneda,
//   cuentas bajo su mínimo y pestañas por cuenta, por localidad y por banco, todo en una pantalla. Al elegir un banco se ve
//   o una localidad se ve cómo se integra el saldo de cada una de sus cuentas (saldo inicial, depósitos, notas, cheques) y
//   sus operaciones. Reporte en PDF (con gráficas) o en Excel, resumido o detallado.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir, pestanas: barraPestanas, activarPestana } = window.BANCOS;
  const TIPOS = { DEPOSITO: 'Depósito', NOTA_CREDITO: 'Nota de crédito', NOTA_DEBITO: 'Nota de débito', CHEQUE: 'Cheque' };
  const esEgreso = (t) => t === 'NOTA_DEBITO' || t === 'CHEQUE';
  const signo = (m) => esEgreso(m.tipo) ? -Number(m.valor_cuenta) : Number(m.valor_cuenta);
  const diaAntes = (d) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); };
  const dato = (etq, val) => `<div class="bm-dato"><dt>${etq}</dt><dd>${val === '' || val == null ? '<span class="tk-tenue">—</span>' : val}</dd></div>`;

  window.PANTALLAS = window.PANTALLAS || {};

  // ---------- Detalle de los saldos bancarios (también lo usan disponibilidad.js y bancos_procesos.js) ----------
  // El saldo es el inicial de la cuenta más sus ingresos menos sus egresos; cada tipo se abre en sus documentos.
  const lista = (...a) => window.NOM.detLista(...a), deCuenta = (c) => [c.numero, c.nombre].filter(Boolean).join(' · ');
  const detMovs = (titulo, xs, op) => lista(titulo, xs, [['Fecha', 'texto', (x) => fmt.fechaDia(x.fecha)], ['Tipo', 'texto', (x) => TIPOS[x.tipo] || x.tipo], ['Número', 'texto', (x) => String(x.numero_documento || x.folio || '')], ['Cliente, proveedor o descripción', 'texto', (x) => x.deposito_por || x.tercero_nombre || x.descripcion || ''], ['Conciliado', 'texto', (x) => (x.conciliado ? 'Sí' : 'No')], ['Valor', 'monto', signo]], { ...op, det: (x) => window.DETALLE.doc.banco(x.id) });
  const leerMovs = async (cuenta, hasta, desde) => {
    let c = window.FIN.sb.from('movimientos_bancarios').select('id, cuenta_bancaria_id, tipo, conciliado, valor_cuenta, fecha, numero_documento, folio, tercero_nombre, deposito_por, descripcion, partida_id').eq('cuenta_bancaria_id', cuenta).eq('estado', 'ACTIVO').lte('fecha', hasta);
    if (desde) c = c.gte('fecha', desde);
    const { data, error } = await window.UI.todo(c.order('fecha').order('id')); if (error) throw error; return data || [];
  };
  const leerCuenta = async (id) => { const { data, error } = await window.FIN.sb.from('cuentas_bancarias').select('id, numero, nombre, saldo_inicial, fecha_saldo_inicial').eq('id', id).maybeSingle(); if (error) throw error; return data || {}; };
  // Si los movimientos de hoy no suman lo guardado o mostrado, la diferencia queda en su propio renglón.
  const DIFERENCIA = 'Cambios posteriores en los movimientos';
  window.BANCO_DET = { lista, movs: detMovs, leer: leerMovs,
    // op: { cambio } agrega la equivalencia en quetzales; { inicial } usa el saldo inicial guardado.
    saldo: (cuenta, hasta, saldo, op = {}) => async () => {
      const c = await leerCuenta(cuenta), xs = await leerMovs(cuenta, hasta, c.fecha_saldo_inicial), sub = `${deCuenta(c)} · al ${fmt.fechaDia(hasta)}`;
      const de = (t) => xs.filter((x) => x.tipo === t), suma = (ys) => ys.reduce((a, x) => a + signo(x), 0);
      return window.NOM.detPartes('Integración del saldo', window.NOM.cuadrar([['Saldo inicial', c.fecha_saldo_inicial ? fmt.fechaDia(c.fecha_saldo_inicial) : '', Number(op.inicial ?? c.saldo_inicial ?? 0)],
        ...[['DEPOSITO', '(+) Depósitos'], ['NOTA_CREDITO', '(+) Notas de crédito'], ['CHEQUE', '(−) Cheques'], ['NOTA_DEBITO', '(−) Notas de débito']].map(([t, n]) => [n, `${de(t).length} documentos`, suma(de(t)), detMovs(n, de(t), { sub })])], saldo, DIFERENCIA),
        { sub, total: Number(saldo), nota: op.cambio && Number(op.cambio) !== 1 ? `Equivale a Q ${fmt.monto(saldo * op.cambio)} al tipo de cambio ${Number(op.cambio)}.` : '' })();
    },
    // Documentos sin conciliar de la cuenta hasta la fecha (en circulación).
    circulacion: (cuenta, hasta, valor) => async () => {
      const c = await leerCuenta(cuenta), xs = (await leerMovs(cuenta, hasta, c.fecha_saldo_inicial)).filter((x) => !x.conciliado), d = detMovs('Documentos en circulación', xs, { sub: `${deCuenta(c)} · al ${fmt.fechaDia(hasta)}`, nota: 'Documentos que hoy siguen sin conciliar.' })();
      const dif = Math.round((Number(valor) - d.total[5]) * 100) / 100;
      if (dif) { d.filas.push({ valores: ['', '', '', 'Conciliados o cambiados después', '', dif], det: null }); d.total[5] = Number(valor); }
      return d;
    } };

  // La Disponibilidad bancaria (proceso con histórico) está en disponibilidad.js.

  // ===================== Disponibilidad integrada =====================
  window.PANTALLAS['disponibilidad-integrada'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Disponibilidad integrada', icono: 'ti-chart-pie', clase: 'bk-movimientos bk-integ' });
    const { sb } = ctx;
    const f = { hasta: fmt.hoy() };
    let filas = [];         // { cb, loc, saldo, saldoQ, minimo, cambio }
    let pestana = 'CUENTAS';
    let bancoSel = null;     // banco elegido en «Por banco» (su id, o 'sin' para las cuentas sin banco)
    let locSel = null;       // localidad elegida en «Por localidad» (su id)
    let cuentaAbierta = null; // cuenta cuyas operaciones se ven en el detalle del banco o de la localidad
    const rep = { tipo: 'RESUMEN', formato: 'PDF' };   // reporte: resumen o detalle, en PDF o Excel
    const nombreLoc = (id) => { const l = ctx.localidad(Number(id)); return l ? `${l.codigo} · ${l.nombre_comercial}` : '—'; };
    const movs = new Map();  // operaciones leídas por cuenta (se leen al elegir el banco)
    const SIGNO = { DEPOSITO: 1, NOTA_CREDITO: 1, CHEQUE: -1, NOTA_DEBITO: -1 };
    const SIGLA = { DEPOSITO: 'DP', NOTA_CREDITO: 'NC', CHEQUE: 'CH', NOTA_DEBITO: 'ND' };
    // Cuentas sin banco o con un banco que no está en el catálogo se agrupan juntas.
    const claveBanco = (r) => (r.cb.banco_id != null && ctx.banco(r.cb.banco_id) ? r.cb.banco_id : 'sin');
    const nombreBanco = (k) => (String(k) === 'sin' ? 'Sin banco registrado' : ctx.banco(Number(k))?.nombre || 'Sin banco registrado');

    const org = () => ctx.organizaciones.find((o) => o.id === ctx.sel.org);

    function pintarFiltros() {
      ctx.filtros(`<label class="campo"><span>Saldos al</span><input type="date" name="hasta" value="${f.hasta}"></label>`);
      // Se consolidan todas las localidades de la organización de la empresa elegida.
      const loc = ctx.pFil.querySelector('[name=loc]');
      if (loc) loc.closest('.campo').querySelector('span').textContent = 'Empresa (consolida su organización)';
    }

    // Aprovecha todo el alto de la ventana (sin el margen inferior de las demás pantallas).
    function llenarAlto() {
      if (!ctx.espacio.isConnected) return window.removeEventListener('resize', llenarAlto);
      const arriba = ctx.espacio.getBoundingClientRect().top + window.scrollY;
      ctx.espacio.style.setProperty('--tk-alto', `${Math.max(520, window.innerHeight - arriba - 8)}px`);
    }
    window.addEventListener('resize', llenarAlto);

    async function iniciar() {
      if (!(await ctx.cargarBase())) return;
      pintarFiltros();
      await consultar();
    }

    async function consultar() {
      movs.clear(); cuentaAbierta = null;
      const locs = ctx.localidades.filter((l) => l.organizacion_id === ctx.sel.org);
      const { data } = locs.length ? await sb.from('cuentas_bancarias').select('*').in('localidad_id', locs.map((l) => l.id)).eq('activo', true).order('localidad_id').order('banco_id') : { data: [] };
      filas = await Promise.all((data || []).map(async (cb) => {
        const { data: s } = await sb.rpc('saldo_cuenta_bancaria', { p_cuenta: cb.id, p_hasta: f.hasta });
        const cambio = ctx.moneda(cb.moneda_id)?.cambio || 1;
        const saldo = Number(s || 0);
        return { cb, loc: ctx.localidad(cb.localidad_id), saldo, saldoQ: fmt.redondear(saldo * cambio), minimo: Number(cb.saldo_minimo), minimoQ: fmt.redondear(Number(cb.saldo_minimo) * cambio), cambio };
      }));
      pintar();
      llenarAlto();
    }

    function agrupar(clave) {
      const g = {};
      filas.forEach((r) => { const k = clave(r); g[k] = g[k] || { n: 0, q: 0, bajo: 0 }; g[k].n++; g[k].q += r.saldoQ; if (r.saldo < r.minimo) g[k].bajo++; });
      return Object.entries(g).sort((a, b) => b[1].q - a[1].q);
    }

    function pintar() {
      const o = org();
      const totalQ = filas.reduce((s, r) => s + r.saldoQ, 0);
      const minimoQ = filas.reduce((s, r) => s + r.minimoQ, 0);
      const porMoneda = {};
      filas.forEach((r) => { const m = ctx.moneda(r.cb.moneda_id); const k = m?.nombre || '—'; porMoneda[k] = porMoneda[k] || { simbolo: m?.simbolo || '', saldo: 0, q: 0, n: 0 }; porMoneda[k].saldo += r.saldo; porMoneda[k].q += r.saldoQ; porMoneda[k].n++; });
      const porLoc = agrupar((r) => r.cb.localidad_id);
      const porBanco = agrupar(claveBanco);
      const bajo = filas.filter((r) => r.saldo < r.minimo);
      const max = Math.max(1, ...porLoc.map(([, x]) => Math.abs(x.q)));
      const locs = new Set(filas.map((r) => r.cb.localidad_id)).size;
      // Cada total se abre en sus cuentas y cada cuenta en los movimientos que forman su saldo.
      const A = window.DETALLE.attr, sub = `Saldos al ${fmt.fechaDia(f.hasta)}`, todas = detCuentas('Cuentas bancarias', filas, sub);
      ctx.pMae.remove();   // la integrada no tiene maestro: todo va en el detalle
      // Diseño en cuatro franjas que caben en una pantalla: encabezado; indicadores; saldos por moneda y alertas;
      // pestañas (cuentas, por localidad y por banco) que ocupan el resto del alto con su propio desplazamiento.
      const sim = (r) => ctx.moneda(r.cb.moneda_id)?.simbolo || '';
      const kpi = (etq, val, extra = '', clase = '', det = null) => `<div class="di-kpi ${clase}"${A(det)}><span>${etq}</span><b>${val}</b>${extra ? `<small>${extra}</small>` : ''}</div>`;
      const neg = (n) => (n < 0 ? 'di-neg' : '');
      const monedas = Object.entries(porMoneda).sort((a, b) => Math.abs(b[1].q) - Math.abs(a[1].q));
      const maxMon = Math.max(1, ...monedas.map(([, x]) => Math.abs(x.q)));
      const bajoOrden = [...bajo].sort((a, b) => (a.saldoQ - a.minimoQ) - (b.saldoQ - b.minimoQ));
      const extra = ctx.pFil.querySelector('.oc-extra');
      if (extra) extra.innerHTML = `<div class="di-cab">
            <div><small>Disponibilidad integrada · ${esc(o ? `${o.codigo} · ${o.nombre}` : '')}</small><h2>Disponibilidad al ${esc(fmt.fechaDia(f.hasta))}</h2></div>
            ${bajo.length ? `<span class="pc-marca anulada"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${bajo.length} cuenta${bajo.length === 1 ? '' : 's'} bajo su mínimo</span>` : '<span class="pc-marca aprobada">Todas sobre su mínimo</span>'}
            <div class="di-reporte" role="group" aria-label="Reporte">
              <select data-rep="tipo" aria-label="Contenido del reporte" title="Resumen: indicadores, gráficas y cuentas. Detalle: además, la integración de cada cuenta y sus operaciones.">
                <option value="RESUMEN" ${rep.tipo === 'RESUMEN' ? 'selected' : ''}>Resumen</option><option value="DETALLE" ${rep.tipo === 'DETALLE' ? 'selected' : ''}>Detalle</option></select>
              <button type="button" class="boton secundario-sm di-imprimir" data-imprimir="PDF" title="Reporte en PDF con gráficas"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir PDF</button>
              <button type="button" class="boton di-excel" data-imprimir="EXCEL" title="Reporte en Excel (.xlsx)"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Generar Excel</button>
            </div>
          </div>`;
      ctx.pDet.innerHTML = `
        <div class="di">

          <section class="di-kpis" aria-label="Resumen">
            <div class="di-kpi di-org"><span class="bk-cod">${o?.codigo ?? ''}</span><div><span>Organización</span><b title="${esc(o?.nombre || '')}">${esc(o?.nombre || '—')}</b></div></div>
            ${kpi('Localidades con bancos', locs, '', '', lista('Localidades con bancos', porLoc, [['Localidad', 'texto', ([k]) => nombreLoc(k)], ['Cuentas', 'numero', ([, x]) => x.n, true], ['Saldo Q', 'monto', ([, x]) => x.q]], { sub, det: ([k]) => detCuentas(nombreLoc(k), filas.filter((r) => String(r.cb.localidad_id) === String(k)), sub) }))}
            ${kpi('Cuentas activas', filas.length, `${porBanco.length} banco${porBanco.length === 1 ? '' : 's'} · ${monedas.length} moneda${monedas.length === 1 ? '' : 's'}`, '', todas)}
            ${kpi('Disponible total', `Q ${fmt.monto(totalQ)}`, 'En quetzales, al tipo de cambio', `di-grande ${neg(totalQ) || 'di-pos'}`, todas)}
            ${kpi('Saldo mínimo requerido', `Q ${fmt.monto(minimoQ)}`, 'Suma de los mínimos de las cuentas', '', todas)}
            ${kpi('Disponible sobre los mínimos', `Q ${fmt.monto(totalQ - minimoQ)}`, totalQ < minimoQ ? 'Faltan fondos para cubrir los mínimos' : 'Libre para usar', `di-grande ${neg(totalQ - minimoQ) || 'di-pos'}`, todas)}
          </section>

          <div class="di-medio">
            <section class="di-bloque">
              <h3 class="di-tit"><i class="ti ti-coins" aria-hidden="true"></i> Saldos por moneda</h3>
              <div class="di-monedas">${monedas.map(([n, x]) => `<div class="di-moneda"${A(detCuentas(n, filas.filter((r) => (ctx.moneda(r.cb.moneda_id)?.nombre || '—') === n), sub, true))}>
                  <div class="di-moneda-cab"><b>${esc(n)}</b><small>${x.n} cuenta${x.n === 1 ? '' : 's'}</small></div>
                  <b class="di-monto ${neg(x.saldo)}">${esc(x.simbolo)} ${fmt.monto(x.saldo)}</b>
                  <small>Equivale a <b class="${neg(x.q)}">Q ${fmt.monto(x.q)}</b>${totalQ ? ` · ${fmt.monto(Math.abs(x.q) / (monedas.reduce((t, [, y]) => t + Math.abs(y.q), 0) || 1) * 100)} % del total` : ''}</small>
                  <i class="di-pista"><i class="${x.q < 0 ? 'neg' : ''}" style="width:${Math.max(2, Math.abs(x.q) / maxMon * 100)}%"></i></i>
                </div>`).join('') || '<p class="tk-tenue">La organización no tiene cuentas bancarias.</p>'}</div>
            </section>
            <section class="di-bloque di-alertas">
              <h3 class="di-tit"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Cuentas bajo su saldo mínimo <small>${bajo.length}</small></h3>
              ${bajo.length ? `<div class="di-lista"><table>
                <thead><tr><th>Cuenta</th><th>Banco</th><th class="num">Saldo</th><th class="num">Mínimo</th><th class="num">Faltan</th></tr></thead>
                <tbody>${bajoOrden.map((r) => `<tr${A(detCuenta(r))}><td><b>${esc(r.cb.numero)}</b><small>${esc(r.loc?.codigo || '')} · ${esc(r.cb.nombre || '')}</small></td><td>${esc(ctx.banco(r.cb.banco_id)?.nombre || '')}</td>
                  <td class="num ${neg(r.saldo)}">${esc(sim(r))} ${fmt.monto(r.saldo)}</td><td class="num">${esc(sim(r))} ${fmt.monto(r.minimo)}</td><td class="num di-neg">${esc(sim(r))} ${fmt.monto(r.minimo - r.saldo)}</td></tr>`).join('')}</tbody>
              </table></div>` : '<p class="di-ok"><i class="ti ti-circle-check" aria-hidden="true"></i> Todas las cuentas están sobre su saldo mínimo.</p>'}
            </section>
          </div>

          <section class="bm-pestanas di-pestanas">
            <div class="bm-tabs-barra">
              ${barraPestanas([
                { id: 'CUENTAS', texto: 'Cuentas bancarias', icono: 'ti-table', n: filas.length },
                { id: 'LOCALIDADES', texto: 'Por localidad', icono: 'ti-building', n: porLoc.length },
                { id: 'BANCOS', texto: 'Por banco', icono: 'ti-building-bank', n: porBanco.length }
              ], pestana)}
            </div>
            <div class="bm-panel" data-panel="CUENTAS" ${pestana === 'CUENTAS' ? '' : 'hidden'}>
              <div class="pc-lineas di-tabla"><table>
                <thead><tr><th>Localidad</th><th>Banco</th><th>Cuenta</th><th>Nombre</th><th>Moneda</th><th class="num">Saldo</th><th class="num">Cambio</th><th class="num">Saldo Q</th><th class="num">Mínimo</th><th class="num">Sobre el mínimo</th></tr></thead>
                <tbody>${filas.map((r) => `<tr class="${r.saldo < r.minimo ? 'di-fila-bajo' : ''}"${A(detCuenta(r))}><td>${esc(r.loc?.codigo || '')}</td><td>${claveBanco(r) !== 'sin' ? `<button type="button" class="di-enlace" data-banco="${claveBanco(r)}" title="Ver las operaciones de ${esc(nombreBanco(claveBanco(r)))}">${esc(nombreBanco(claveBanco(r)))}</button>` : ''}</td><td class="fuerte">${esc(r.cb.numero)}</td><td class="di-nombre" title="${esc(r.cb.nombre)}">${esc(r.cb.nombre)}</td><td>${esc(ctx.moneda(r.cb.moneda_id)?.nombre || '')}</td>
                  <td class="num ${neg(r.saldo)}">${esc(sim(r))} ${fmt.monto(r.saldo)}</td><td class="num">${r.cambio}</td><td class="num fuerte ${neg(r.saldoQ)}">${fmt.monto(r.saldoQ)}</td><td class="num">${fmt.monto(r.minimo)}</td>
                  <td class="num ${r.saldo < r.minimo ? 'pc-rojo' : 'bd-ingreso'}">${fmt.monto(r.saldo - r.minimo)}</td></tr>`).join('') || '<tr><td colspan="10" class="tk-vacio">Sin cuentas bancarias.</td></tr>'}</tbody>
                <tfoot><tr${A(todas)}><td colspan="7" class="pc-totales-lbl">Total en quetzales</td><td class="num ${neg(totalQ)}">${fmt.monto(totalQ)}</td><td class="num">${fmt.monto(minimoQ)}</td><td class="num ${neg(totalQ - minimoQ)}">${fmt.monto(totalQ - minimoQ)}</td></tr></tfoot>
              </table></div>
            </div>
            <div class="bm-panel di-panel-bancos ${locSel != null ? 'con-detalle' : ''}" data-panel="LOCALIDADES" ${pestana === 'LOCALIDADES' ? '' : 'hidden'}>
              ${locSel != null ? `<div class="pc-lineas di-tabla di-bancos"><table><thead><tr><th>Localidad</th><th class="num">Cuentas</th></tr></thead>
                <tbody>${porLoc.map(([k, x]) => `<tr class="di-banco ${String(k) === String(locSel) ? 'elegido' : ''}" data-loc="${esc(k)}" tabindex="0"><td class="fuerte"><i class="ti ti-chevron-right" aria-hidden="true"></i> ${esc(nombreLoc(k))}</td><td class="num">${x.n}</td></tr>`).join('')}</tbody></table></div>
                <div class="di-banco-det" id="di-banco-det"></div>`
              : `<div class="bi-localidades">${porLoc.map(([k, x]) => `<div class="bi-barra di-loc" data-loc="${esc(k)}" tabindex="0" title="Ver las operaciones que integran el saldo de ${esc(nombreLoc(k))}"><span>${esc(nombreLoc(k))} <small class="tk-tenue">· ${x.n} cuenta${x.n === 1 ? '' : 's'}${x.bajo ? ` · ${x.bajo} bajo el mínimo` : ''}</small></span><i style="width:${Math.max(2, Math.abs(x.q) / max * 100)}%" class="${x.q < 0 ? 'neg' : ''}"></i><b class="${neg(x.q)}">Q ${fmt.monto(x.q)}</b></div>`).join('') || '<p class="tk-tenue">Sin cuentas bancarias en la organización.</p>'}
                ${porLoc.length ? '<p class="di-pista-texto"><i class="ti ti-hand-click" aria-hidden="true"></i> Elija una localidad para ver las operaciones que integran su saldo.</p>' : ''}</div>`}
            </div>
            <div class="bm-panel di-panel-bancos ${bancoSel != null ? 'con-detalle' : ''}" data-panel="BANCOS" ${pestana === 'BANCOS' ? '' : 'hidden'}>
              <div class="pc-lineas di-tabla di-bancos"><table><thead><tr><th>Banco</th><th class="num">Cuentas</th><th class="num">Bajo el mínimo</th><th class="num">Saldo Q</th><th class="num">Participación</th></tr></thead>
                <tbody>${porBanco.map(([k, x]) => `<tr class="di-banco ${String(k) === String(bancoSel) ? 'elegido' : ''}" data-banco="${esc(k)}" tabindex="0" title="Ver las operaciones que integran el saldo de ${esc(nombreBanco(k))}"><td class="fuerte"><i class="ti ti-chevron-right" aria-hidden="true"></i> ${esc(nombreBanco(k))}</td><td class="num">${x.n}</td><td class="num ${x.bajo ? 'pc-rojo' : ''}">${x.bajo}</td><td class="num ${neg(x.q)}">${fmt.monto(x.q)}</td><td class="num">${totalQ ? fmt.monto(x.q / totalQ * 100) : '0.00'} %</td></tr>`).join('') || '<tr><td colspan="5" class="tk-vacio">Sin cuentas bancarias.</td></tr>'}</tbody>
                <tfoot><tr${A(todas)}><td class="pc-totales-lbl">Total</td><td class="num">${filas.length}</td><td class="num">${bajo.length}</td><td class="num ${neg(totalQ)}">${fmt.monto(totalQ)}</td><td class="num">100.00 %</td></tr></tfoot></table>
                ${bancoSel == null && porBanco.length ? '<p class="di-pista-texto"><i class="ti ti-hand-click" aria-hidden="true"></i> Elija un banco para ver las operaciones que integran su saldo.</p>' : ''}</div>
              ${bancoSel != null ? '<div class="di-banco-det" id="di-banco-det"></div>' : ''}
            </div>
          </section>
        </div>`;
    }

    const detCuenta = (r) => window.BANCO_DET.saldo(r.cb.id, f.hasta, r.saldo, { cambio: r.cambio });
    const detCuentas = (titulo, rs, sub, enMoneda = false) => lista(titulo, rs, [['Localidad', 'texto', (r) => r.loc?.codigo || ''], ['Banco', 'texto', (r) => nombreBanco(claveBanco(r))], ['Cuenta', 'texto', (r) => deCuenta(r.cb)], ['Moneda', 'texto', (r) => ctx.moneda(r.cb.moneda_id)?.nombre || ''], ['Saldo', 'monto', (r) => r.saldo, enMoneda], ['Saldo Q', 'monto', (r) => r.saldoQ], ['Mínimo Q', 'monto', (r) => r.minimoQ], ['Sobre el mínimo Q', 'monto', (r) => r.saldoQ - r.minimoQ]], { sub, det: detCuenta });
    // Operaciones vigentes de las cuentas hasta la fecha de los saldos, desde la fecha de su saldo inicial (la misma regla
    // del saldo de cada cuenta: saldo inicial + depósitos y notas de crédito − cheques y notas de débito).
    async function leerMovimientos(cuentas) {
      const faltan = cuentas.filter((c) => !movs.has(c.id));
      if (!faltan.length) return;
      const desde = new Map(faltan.map((c) => [c.id, c.fecha_saldo_inicial]));
      faltan.forEach((c) => movs.set(c.id, []));
      for (let i = 0; ; i += 1000) {
        const { data, error } = await sb.from('movimientos_bancarios').select('id, cuenta_bancaria_id, tipo, conciliado, valor_cuenta, fecha, numero_documento, folio, tercero_nombre, descripcion')
          .in('cuenta_bancaria_id', faltan.map((c) => c.id)).eq('estado', 'ACTIVO').lte('fecha', f.hasta).order('fecha').order('id').range(i, i + 999);
        if (error) { faltan.forEach((c) => movs.delete(c.id)); throw error; }
        (data || []).forEach((x) => { const d = desde.get(x.cuenta_bancaria_id); if (!d || x.fecha >= d) movs.get(x.cuenta_bancaria_id).push(x); });
        if (!data || data.length < 1000) break;
      }
    }
    // Integración de una cuenta: saldo inicial, totales por tipo de operación y saldo en libros.
    function integrar(r) {
      const ls = movs.get(r.cb.id) || [];
      const tipos = Object.fromEntries(Object.keys(SIGNO).map((t) => { const de = ls.filter((x) => x.tipo === t); return [t, { n: de.length, v: de.reduce((a, x) => a + Number(x.valor_cuenta || 0), 0) }]; }));
      const inicial = Number(r.cb.saldo_inicial || 0);
      const libros = inicial + Object.entries(tipos).reduce((a, [t, x]) => a + SIGNO[t] * x.v, 0);
      return { tipos, inicial, libros, n: ls.length, difiere: Math.abs(libros - r.saldo) > 0.005 };
    }
    async function pintarBanco() {
      const caja = ctx.pDet.querySelector('#di-banco-det');
      if (!caja || (bancoSel == null && locSel == null)) return;
      const cuentas = bancoSel != null ? filas.filter((r) => String(claveBanco(r)) === String(bancoSel)) : filas.filter((r) => String(r.cb.localidad_id) === String(locSel));
      const titulo = bancoSel != null ? nombreBanco(bancoSel) : nombreLoc(locSel);
      const m = (n) => fmt.monto(n);
      const neg = (n) => (n < 0 ? 'di-neg' : '');
      caja.innerHTML = '<p class="tk-vacio"><i class="ti ti-loader-2" aria-hidden="true"></i> Leyendo las operaciones de las cuentas…</p>';
      try { await leerMovimientos(cuentas.map((r) => r.cb)); } catch (e) { caja.innerHTML = `<p class="tk-vacio">${esc(e.message)}</p>`; return; }
      if (!caja.isConnected) return;
      const ints = cuentas.map((r) => [r, integrar(r)]);
      const totQ = cuentas.reduce((a, r) => a + r.saldoQ, 0);
      const tot = (t) => ints.reduce((a, [r, x]) => a + x.tipos[t].v * r.cambio, 0);
      const cuenta = cuentas.find((r) => r.cb.id === cuentaAbierta);
      let acumulado = cuenta ? Number(cuenta.cb.saldo_inicial || 0) : 0;
      caja.innerHTML = `
        <header class="di-banco-cab">
          <div><small>Integración del saldo al ${esc(fmt.fechaDia(f.hasta))}</small><h3>${esc(titulo)}</h3></div>
          <span class="di-chip">${cuentas.length} cuenta${cuentas.length === 1 ? '' : 's'}</span>
          <span class="di-chip">${ints.reduce((a, [, x]) => a + x.n, 0)} operaciones</span>
          <b class="di-banco-total ${neg(totQ)}">Q ${m(totQ)}</b>
          <button type="button" class="icono-boton" data-cerrar-banco title="Cerrar el detalle" aria-label="Cerrar el detalle"><i class="ti ti-x" aria-hidden="true"></i></button>
        </header>
        <div class="di-banco-cuerpo">
          <div class="pc-lineas di-tabla"><table class="di-integ">
            <thead><tr><th>Cuenta</th><th class="num">Saldo inicial</th><th class="num">+ Depósitos</th><th class="num">+ Notas crédito</th><th class="num">− Cheques</th><th class="num">− Notas débito</th><th class="num">= Saldo</th><th class="num">Saldo Q</th></tr></thead>
            <tbody>${ints.map(([r, x]) => `<tr class="di-cta ${r.cb.id === cuentaAbierta ? 'abierta' : ''} ${r.saldo < r.minimo ? 'di-fila-bajo' : ''}" data-cuenta="${r.cb.id}" tabindex="0" title="Ver las operaciones de la cuenta ${esc(r.cb.numero)}">
                <td><b><i class="ti ti-chevron-${r.cb.id === cuentaAbierta ? 'down' : 'right'}" aria-hidden="true"></i> ${esc(r.cb.numero)}</b><small>${esc(bancoSel != null ? r.loc?.codigo || '' : nombreBanco(claveBanco(r)))} · ${esc(r.cb.nombre || '')} · ${esc(ctx.moneda(r.cb.moneda_id)?.simbolo || '')}</small></td>
                <td class="num">${m(x.inicial)}</td>
                ${['DEPOSITO', 'NOTA_CREDITO', 'CHEQUE', 'NOTA_DEBITO'].map((t) => `<td class="num">${m(x.tipos[t].v)}<small>${x.tipos[t].n} doc.</small></td>`).join('')}
                <td class="num fuerte ${neg(x.libros)}">${m(x.libros)}${x.difiere ? `<small class="pc-rojo" title="El saldo calculado por el sistema es ${m(r.saldo)}">≠ ${m(r.saldo)}</small>` : ''}</td>
                <td class="num ${neg(r.saldoQ)}">${m(r.saldoQ)}</td></tr>`).join('')}</tbody>
            <tfoot><tr${window.DETALLE.attr(detCuentas(titulo, cuentas, `Saldos al ${fmt.fechaDia(f.hasta)}`))}><td class="pc-totales-lbl">Total en quetzales</td><td class="num">${m(ints.reduce((a, [r, x]) => a + x.inicial * r.cambio, 0))}</td><td class="num">${m(tot('DEPOSITO'))}</td><td class="num">${m(tot('NOTA_CREDITO'))}</td><td class="num">${m(tot('CHEQUE'))}</td><td class="num">${m(tot('NOTA_DEBITO'))}</td><td class="num"></td><td class="num ${neg(totQ)}">${m(totQ)}</td></tr></tfoot>
          </table></div>
          ${cuenta ? `<div class="di-ops">
            <h4><i class="ti ti-list-details" aria-hidden="true"></i> Operaciones de ${esc(cuenta.cb.numero)} · ${esc(cuenta.cb.nombre || '')} <small>${(movs.get(cuenta.cb.id) || []).length} · desde ${esc(fmt.fechaDia(cuenta.cb.fecha_saldo_inicial) || 'el inicio')}</small></h4>
            <div class="pc-lineas di-tabla"><table>
              <thead><tr><th>Fecha</th><th>Tipo</th><th>Número</th><th>Cliente, proveedor o descripción</th><th class="num">Ingreso</th><th class="num">Egreso</th><th class="num">Saldo</th><th>Conciliado</th></tr></thead>
              <tbody><tr class="di-ops-ini"><td colspan="6">Saldo inicial</td><td class="num">${m(acumulado)}</td><td></td></tr>${(movs.get(cuenta.cb.id) || []).map((x) => { const v = Number(x.valor_cuenta || 0) * SIGNO[x.tipo]; acumulado += v; return `<tr${window.DETALLE.attr(window.DETALLE.doc.banco(x.id))}>
                <td>${esc(fmt.fechaDia(x.fecha))}</td><td><span class="di-tipo t-${x.tipo}">${SIGLA[x.tipo] || ''}</span></td><td>${esc(x.numero_documento || x.folio || '')}</td>
                <td class="di-nombre" title="${esc(x.tercero_nombre || x.descripcion || '')}">${esc(x.tercero_nombre || x.descripcion || '')}${window.BOLETAS?.marca(x.id) || ''}</td>
                <td class="num">${v > 0 ? m(v) : ''}</td><td class="num">${v < 0 ? m(-v) : ''}</td><td class="num ${neg(acumulado)}">${m(acumulado)}</td><td>${x.conciliado ? '<i class="ti ti-check" aria-label="Sí"></i>' : ''}</td></tr>`; }).join('') || ''}</tbody>
            </table></div></div>` : '<p class="di-pista-texto"><i class="ti ti-hand-click" aria-hidden="true"></i> Elija una cuenta para ver sus operaciones una por una, con el saldo acumulado.</p>'}
        </div>`;
    }

    // ===================== Reporte: resumen o detalle, en PDF (con gráficas) o en Excel =====================
    // Resumen: indicadores, gráficas (por localidad, por banco, por moneda y cuentas bajo el mínimo) y las cuentas
    // agrupadas por banco. Detalle: además, por banco, la integración del saldo de cada cuenta (saldo inicial,
    // depósitos, notas de crédito, cheques y notas de débito) con su gráfica de ingresos y egresos, y sus operaciones.
    const COLORES = ['#1d5fb4', '#2e9e8f', '#e0a030', '#8a5cc2', '#d0604c', '#5c7a99', '#3f8f3a', '#b0487a'];
    function datosReporte() {
      const totalQ = filas.reduce((a, r) => a + r.saldoQ, 0);
      const minimoQ = filas.reduce((a, r) => a + r.minimoQ, 0);
      const porLoc = agrupar((r) => r.cb.localidad_id).map(([k, x]) => ({ nombre: nombreLoc(k), ...x }));
      const porBanco = agrupar(claveBanco).map(([k, x]) => ({ k, nombre: nombreBanco(k), ...x }));
      const porMoneda = {};
      filas.forEach((r) => { const m = ctx.moneda(r.cb.moneda_id); const k = m?.nombre || '—'; porMoneda[k] = porMoneda[k] || { nombre: k, simbolo: m?.simbolo || '', saldo: 0, q: 0, n: 0 }; porMoneda[k].saldo += r.saldo; porMoneda[k].q += r.saldoQ; porMoneda[k].n++; });
      const bajo = filas.filter((r) => r.saldo < r.minimo).sort((a, b) => (a.saldoQ - a.minimoQ) - (b.saldoQ - b.minimoQ));
      return { totalQ, minimoQ, porLoc, porBanco, monedas: Object.values(porMoneda), bajo };
    }
    const tituloRep = () => `Disponibilidad integrada · ${rep.tipo === 'DETALLE' ? 'detalle' : 'resumen'}`;
    const paramsRep = () => [org()?.nombre || '', `saldos al ${fmt.fechaDia(f.hasta)}`, `${filas.length} cuentas`];

    async function reportar() {
      if (!filas.length) return window.FIN.aviso('No hay cuentas bancarias para el reporte');
      if (rep.tipo === 'DETALLE') {
        window.FIN.aviso('Leyendo las operaciones de todas las cuentas…');
        try { await leerMovimientos(filas.map((r) => r.cb)); } catch (e) { return window.FIN.aviso(e.message); }
      }
      return rep.formato === 'EXCEL' ? excel() : pdf();
    }

    async function excel() {
      const d = datosReporte();
      const sim = (r) => ctx.moneda(r.cb.moneda_id)?.simbolo || '';
      const det = rep.tipo === 'DETALLE';
      const columnas = det
        ? [{ titulo: 'Banco / cuenta / operación', ancho: 44 }, { titulo: 'Localidad', ancho: 10 }, { titulo: 'Moneda', ancho: 11 }, { titulo: 'Saldo inicial', ancho: 15, tipo: 'monto' },
          { titulo: 'Depósitos', ancho: 15, tipo: 'monto' }, { titulo: 'Notas de crédito', ancho: 15, tipo: 'monto' }, { titulo: 'Cheques', ancho: 15, tipo: 'monto' }, { titulo: 'Notas de débito', ancho: 15, tipo: 'monto' },
          { titulo: 'Saldo', ancho: 16, tipo: 'monto' }, { titulo: 'Saldo Q', ancho: 16, tipo: 'monto' }]
        : [{ titulo: 'Banco / cuenta', ancho: 44 }, { titulo: 'Localidad', ancho: 10 }, { titulo: 'Moneda', ancho: 11 }, { titulo: 'Saldo', ancho: 16, tipo: 'monto' }, { titulo: 'Cambio', ancho: 9, tipo: 'numero' },
          { titulo: 'Saldo Q', ancho: 16, tipo: 'monto' }, { titulo: 'Saldo mínimo', ancho: 15, tipo: 'monto' }, { titulo: 'Sobre el mínimo', ancho: 16, tipo: 'monto' }, { titulo: 'Participación', ancho: 13, tipo: 'porcentaje' }];
      const out = [];
      d.porBanco.forEach((b) => {
        out.push({ tipo: 'grupo', valores: [`${b.nombre} · ${b.n} cuenta${b.n === 1 ? '' : 's'}`] });
        filas.filter((r) => String(claveBanco(r)) === String(b.k)).forEach((r) => {
          if (!det) return out.push({ valores: [`${r.cb.numero} · ${r.cb.nombre || ''}`, r.loc?.codigo || '', ctx.moneda(r.cb.moneda_id)?.nombre || '', r.saldo, r.cambio, r.saldoQ, r.minimo, r.saldo - r.minimo, d.totalQ ? r.saldoQ / d.totalQ : 0], resaltar: r.saldo < r.minimo });
          const x = integrar(r);
          out.push({ valores: [`${r.cb.numero} · ${r.cb.nombre || ''}`, r.loc?.codigo || '', ctx.moneda(r.cb.moneda_id)?.nombre || '', x.inicial, x.tipos.DEPOSITO.v, x.tipos.NOTA_CREDITO.v, x.tipos.CHEQUE.v, x.tipos.NOTA_DEBITO.v, x.libros, r.saldoQ], resaltar: true });
          (movs.get(r.cb.id) || []).forEach((m) => {
            const v = Number(m.valor_cuenta || 0);
            const col = { DEPOSITO: 4, NOTA_CREDITO: 5, CHEQUE: 6, NOTA_DEBITO: 7 }[m.tipo];
            const vals = [`${fmt.fechaDia(m.fecha)} · ${SIGLA[m.tipo] || ''} ${m.numero_documento || m.folio || ''} · ${m.tercero_nombre || m.descripcion || ''}${m.conciliado ? ' · conciliado' : ''}`, '', sim(r), null, null, null, null, null, null, null];
            vals[col] = v;
            out.push({ valores: vals, sangria: 1, tenue: true });
          });
        });
        out.push({ tipo: 'subtotal', valores: det ? [`Total ${b.nombre}`, '', '', null, null, null, null, null, null, b.q] : [`Total ${b.nombre}`, '', '', null, null, b.q, null, null, d.totalQ ? b.q / d.totalQ : 0] });
      });
      out.push({ tipo: 'total', valores: det ? ['Total en quetzales', '', '', null, null, null, null, null, null, d.totalQ] : ['Total en quetzales', '', '', null, null, d.totalQ, d.minimoQ, d.totalQ - d.minimoQ, 1] });
      out.push({ tipo: 'nota', valores: [`Disponible total Q ${fmt.monto(d.totalQ)} · mínimo requerido Q ${fmt.monto(d.minimoQ)} · sobre los mínimos Q ${fmt.monto(d.totalQ - d.minimoQ)} · ${d.bajo.length} cuenta(s) bajo su mínimo`] });
      try {
        await window.REPORTE_XLSX.generar({ titulo: tituloRep(), parametros: paramsRep(), orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: rep.tipo === 'DETALLE' ? 'Detalle' : 'Resumen',
          archivo: `disponibilidad_integrada_${rep.tipo === 'DETALLE' ? 'detalle' : 'resumen'}_${org()?.codigo || ''}_${f.hasta}.xlsx`, columnas, filas: out });
      } catch (e) { window.FIN.aviso(e.message); }
    }

    // Gráficas para el PDF (HTML y CSS: se imprimen con sus colores).
    const m2 = (n) => fmt.monto(n);
    const barras = (items, opciones = {}) => {
      const max = Math.max(1, ...items.map((x) => Math.abs(x.v)));
      return `<div class="g-barras">${items.map((x, i) => `<div class="g-fila"><span class="g-et" title="${esc(x.et)}">${esc(x.et)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span>
        <span class="g-pista"><i style="width:${x.v ? Math.max(1.5, Math.abs(x.v) / max * 100) : 0}%;background:${x.color || (x.v < 0 ? '#c62828' : opciones.color || COLORES[i % COLORES.length])}"></i></span>
        <b class="${x.v < 0 ? 'rojo' : ''}">${opciones.prefijo ?? 'Q '}${m2(x.v)}</b></div>`).join('')}</div>`;
    };
    const dona = (items) => {
      const tot = items.reduce((a, x) => a + Math.abs(x.v), 0) || 1;
      let ac = 0;
      const partes = items.map((x, i) => { const ini = ac; ac += Math.abs(x.v) / tot * 360; return `${COLORES[i % COLORES.length]} ${ini}deg ${ac}deg`; });
      return `<div class="g-dona-caja"><div class="g-dona" style="background:conic-gradient(${partes.join(',') || '#ddd 0deg 360deg'})"><span>${items.length}</span></div>
        <div class="g-leyenda">${items.map((x, i) => `<div><i style="background:${COLORES[i % COLORES.length]}"></i><span>${esc(x.et)}</span><b>${(Math.abs(x.v) / tot * 100).toFixed(1)} %</b></div>`).join('')}</div></div>`;
    };
    // Integración de una cuenta en barras: saldo inicial, ingresos (verde), egresos (rojo) y saldo.
    const cascada = (x) => {
      const ing = x.tipos.DEPOSITO.v + x.tipos.NOTA_CREDITO.v, egr = x.tipos.CHEQUE.v + x.tipos.NOTA_DEBITO.v;
      const max = Math.max(1, Math.abs(x.inicial), ing, egr, Math.abs(x.libros));
      const b = (et, v, color) => `<div class="g-fila g-mini"><span class="g-et">${et}</span><span class="g-pista"><i style="width:${v ? Math.max(1, Math.abs(v) / max * 100) : 0}%;background:${color}"></i></span><b class="${v < 0 ? 'rojo' : ''}">${m2(v)}</b></div>`;
      return `<div class="g-barras">${b('Saldo inicial', x.inicial, '#8a94a6')}${b('+ Ingresos', ing, '#2e7d32')}${b('− Egresos', egr, '#c62828')}${b('= Saldo', x.libros, x.libros < 0 ? '#c62828' : '#1d5fb4')}</div>`;
    };

    function pdf() {
      const d = datosReporte();
      const det = rep.tipo === 'DETALLE';
      const sim = (r) => ctx.moneda(r.cb.moneda_id)?.simbolo || '';
      const kpi = (et, v, extra = '', rojo = false) => `<div class="k"><span>${et}</span><b class="${rojo ? 'rojo' : ''}">${v}</b>${extra ? `<small>${extra}</small>` : ''}</div>`;
      const estilo = `<style>
        @page { size: letter ${det ? 'landscape' : 'portrait'}; margin: 10mm; }
        body { -webkit-print-color-adjust: exact; print-color-adjust: exact; font-size: 10.5px; }
        .rojo { color: #c62828 !important; } .verde { color: #2e7d32; }
        .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin: 6px 0 10px; }
        .k { border: 1px solid #c9d3df; border-radius: 6px; padding: 6px 9px; background: #f5f8fc; }
        .k span { display: block; font-size: 8.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: #5b6b7f; }
        .k b { display: block; font-size: 15px; color: #1d5fb4; } .k small { display: block; font-size: 8.5px; color: #6b7785; }
        .graf { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px; }
        .caja { border: 1px solid #c9d3df; border-radius: 6px; padding: 7px 10px; break-inside: avoid; page-break-inside: avoid; }
        .caja h3, h3.sec { margin: 0 0 5px; font-size: 10.5px; color: #1d5fb4; text-transform: uppercase; letter-spacing: .04em; }
        h3.sec { margin: 12px 0 5px; padding: 4px 8px; background: #e1eefb; border-radius: 4px; }
        .g-barras { display: grid; gap: 3px; }
        .g-fila { display: grid; grid-template-columns: 36% 1fr 26%; align-items: center; gap: 6px; font-size: 9.5px; }
        .g-fila.g-mini { grid-template-columns: 24% 1fr 22%; font-size: 9px; }
        .g-et { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; } .g-et small { display: block; font-weight: 400; color: #6b7785; font-size: 8px; }
        .g-pista { height: 10px; border-left: 1px solid #b9c7d8; } .g-pista i { display: block; height: 100%; border-radius: 0 3px 3px 0; }
        .g-fila b { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
        .g-dona-caja { display: flex; align-items: center; gap: 12px; }
        .g-dona { width: 92px; height: 92px; border-radius: 50%; position: relative; flex: none; }
        .g-dona span { position: absolute; inset: 22px; border-radius: 50%; background: #fff; display: grid; place-items: center; font-weight: 700; font-size: 13px; color: #1d5fb4; }
        .g-leyenda { display: grid; gap: 2px; font-size: 9.5px; flex: 1; } .g-leyenda div { display: grid; grid-template-columns: 10px 1fr auto; gap: 6px; align-items: center; }
        .g-leyenda i { width: 10px; height: 10px; border-radius: 2px; display: block; }
        table.t { width: 100%; border-collapse: collapse; font-size: 9.5px; margin-bottom: 6px; }
        table.t th { background: #e1eefb; font-size: 8.5px; text-transform: uppercase; padding: 3px 5px; border: 1px solid #b9c7d8; text-align: left; }
        table.t td { padding: 2px 5px; border-bottom: 1px solid #e3e8ee; vertical-align: top; }
        table.t .n { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
        table.t tr.st td { font-weight: 700; background: #f2f5f9; border-top: 1px solid #b9c7d8; }
        table.t tr.tt td { font-weight: 700; background: #e1eefb; border-top: 2px solid #1d5fb4; }
        table.t td.barra { width: 18%; } table.t td.barra i { display: block; height: 8px; border-radius: 0 3px 3px 0; }
        .cuenta { display: grid; grid-template-columns: 34% 1fr; gap: 10px; border: 1px solid #c9d3df; border-radius: 6px; padding: 6px 8px; margin-bottom: 6px; break-inside: avoid; page-break-inside: avoid; }
        .cuenta h4 { margin: 0 0 4px; font-size: 10px; } .cuenta h4 small { font-weight: 400; color: #6b7785; }
        .ops { grid-column: 1 / -1; }
        .tipo { font-weight: 700; font-size: 8.5px; padding: 0 4px; border-radius: 3px; } .tipo.i { background: #e3f4ea; color: #1b7a43; } .tipo.e { background: #fde8e4; color: #b23b2a; }
      </style>`;
      const resumen = `
        <div class="kpis">
          ${kpi('Disponible total', `Q ${m2(d.totalQ)}`, 'En quetzales, al tipo de cambio', d.totalQ < 0)}
          ${kpi('Saldo mínimo requerido', `Q ${m2(d.minimoQ)}`, 'Suma de los mínimos de las cuentas')}
          ${kpi('Disponible sobre los mínimos', `Q ${m2(d.totalQ - d.minimoQ)}`, d.totalQ < d.minimoQ ? 'Faltan fondos para cubrir los mínimos' : 'Libre para usar', d.totalQ < d.minimoQ)}
          ${kpi('Cuentas activas', filas.length, `${d.porBanco.length} bancos · ${d.monedas.length} monedas`)}
          ${kpi('Localidades con bancos', d.porLoc.length)}
          ${kpi('Cuentas bajo su mínimo', d.bajo.length, d.bajo.length ? 'Ver la gráfica de faltantes' : 'Todas sobre su mínimo', d.bajo.length > 0)}
        </div>
        <div class="graf">
          <section class="caja"><h3>Saldo por banco</h3>${barras(d.porBanco.map((b) => ({ et: b.nombre, sub: `${b.n} cuenta${b.n === 1 ? '' : 's'}${b.bajo ? ` · ${b.bajo} bajo el mínimo` : ''}`, v: b.q })))}</section>
          <section class="caja"><h3>Participación por banco</h3>${dona(d.porBanco.map((b) => ({ et: b.nombre, v: b.q })))}</section>
          <section class="caja"><h3>Saldo por localidad</h3>${barras(d.porLoc.map((l) => ({ et: l.nombre, sub: `${l.n} cuenta${l.n === 1 ? '' : 's'}`, v: l.q })))}</section>
          <section class="caja"><h3>Saldo por moneda</h3>${barras(d.monedas.map((x) => ({ et: x.nombre, sub: `${x.simbolo} ${m2(x.saldo)} · ${x.n} cuenta${x.n === 1 ? '' : 's'}`, v: x.q })))}</section>
          ${d.bajo.length ? `<section class="caja" style="grid-column:1/-1"><h3>Cuentas bajo su saldo mínimo · lo que les falta (Q)</h3>${barras(d.bajo.map((r) => ({ et: `${r.cb.numero} · ${nombreBanco(claveBanco(r))}`, sub: r.cb.nombre, v: -(r.minimoQ - r.saldoQ) })))}</section>` : ''}
        </div>`;
      const maxQ = Math.max(1, ...filas.map((r) => Math.abs(r.saldoQ)));
      const tablaCuentas = `<h3 class="sec">Cuentas bancarias por banco</h3><table class="t">
        <thead><tr><th>Cuenta</th><th>Localidad</th><th>Moneda</th><th class="n">Saldo</th><th class="n">Saldo Q</th><th class="n">Mínimo</th><th class="n">Sobre el mínimo</th><th>Saldo Q</th></tr></thead>
        <tbody>${d.porBanco.map((b) => `<tr class="st"><td colspan="8">${esc(b.nombre)} · ${b.n} cuenta${b.n === 1 ? '' : 's'}</td></tr>${filas.filter((r) => String(claveBanco(r)) === String(b.k)).map((r) => `<tr>
          <td>${esc(r.cb.numero)} · ${esc(r.cb.nombre || '')}</td><td>${esc(r.loc?.codigo || '')}</td><td>${esc(ctx.moneda(r.cb.moneda_id)?.nombre || '')}</td>
          <td class="n ${r.saldo < 0 ? 'rojo' : ''}">${esc(sim(r))} ${m2(r.saldo)}</td><td class="n ${r.saldoQ < 0 ? 'rojo' : ''}">${m2(r.saldoQ)}</td><td class="n">${m2(r.minimo)}</td>
          <td class="n ${r.saldo < r.minimo ? 'rojo' : 'verde'}">${m2(r.saldo - r.minimo)}</td>
          <td class="barra"><i style="width:${r.saldoQ ? Math.max(1, Math.abs(r.saldoQ) / maxQ * 100) : 0}%;background:${r.saldoQ < 0 ? '#c62828' : '#1d5fb4'}"></i></td></tr>`).join('')}
          <tr class="st"><td colspan="4">Total ${esc(b.nombre)}</td><td class="n ${b.q < 0 ? 'rojo' : ''}">${m2(b.q)}</td><td colspan="3"></td></tr>`).join('')}
          <tr class="tt"><td colspan="4">Total en quetzales</td><td class="n ${d.totalQ < 0 ? 'rojo' : ''}">${m2(d.totalQ)}</td><td class="n">${m2(d.minimoQ)}</td><td class="n ${d.totalQ < d.minimoQ ? 'rojo' : ''}">${m2(d.totalQ - d.minimoQ)}</td><td></td></tr></tbody></table>`;
      const detalle = !det ? '' : d.porBanco.map((b) => `<h3 class="sec">${esc(b.nombre)} · integración del saldo de sus cuentas</h3>${filas.filter((r) => String(claveBanco(r)) === String(b.k)).map((r) => {
        const x = integrar(r);
        let ac = x.inicial;
        const ops = movs.get(r.cb.id) || [];
        return `<div class="cuenta">
          <div><h4>${esc(r.cb.numero)} <small>· ${esc(r.cb.nombre || '')} · ${esc(r.loc?.codigo || '')} · ${esc(ctx.moneda(r.cb.moneda_id)?.nombre || '')}</small></h4>${cascada(x)}</div>
          <table class="t"><thead><tr><th class="n">Saldo inicial</th><th class="n">+ Depósitos</th><th class="n">+ Notas crédito</th><th class="n">− Cheques</th><th class="n">− Notas débito</th><th class="n">= Saldo</th><th class="n">Saldo Q</th></tr></thead>
            <tbody><tr><td class="n">${m2(x.inicial)}</td>${['DEPOSITO', 'NOTA_CREDITO', 'CHEQUE', 'NOTA_DEBITO'].map((t) => `<td class="n">${m2(x.tipos[t].v)}<br><small>${x.tipos[t].n} doc.</small></td>`).join('')}
              <td class="n ${x.libros < 0 ? 'rojo' : ''}"><b>${m2(x.libros)}</b></td><td class="n ${r.saldoQ < 0 ? 'rojo' : ''}">${m2(r.saldoQ)}</td></tr></tbody></table>
          ${ops.length ? `<table class="t ops"><thead><tr><th>Fecha</th><th>Tipo</th><th>Número</th><th>Cliente, proveedor o descripción</th><th class="n">Ingreso</th><th class="n">Egreso</th><th class="n">Saldo</th><th>Conc.</th></tr></thead>
            <tbody>${ops.map((m) => { const v = Number(m.valor_cuenta || 0) * SIGNO[m.tipo]; ac += v; return `<tr><td>${esc(fmt.fechaDia(m.fecha))}</td><td><span class="tipo ${v >= 0 ? 'i' : 'e'}">${SIGLA[m.tipo] || ''}</span></td><td>${esc(m.numero_documento || m.folio || '')}</td><td>${esc(m.tercero_nombre || m.descripcion || '')}</td>
              <td class="n">${v > 0 ? m2(v) : ''}</td><td class="n">${v < 0 ? m2(-v) : ''}</td><td class="n ${ac < 0 ? 'rojo' : ''}">${m2(ac)}</td><td>${m.conciliado ? '✓' : ''}</td></tr>`; }).join('')}</tbody></table>` : '<p class="ops" style="margin:0;color:#6b7785">Sin operaciones desde su saldo inicial.</p>'}
        </div>`; }).join('')}`).join('');
      imprimir(tituloRep(), `${estilo}<h1>${esc(tituloRep())}</h1><h2>${paramsRep().map(esc).join(' · ')}</h2>${resumen}${tablaCuentas}${detalle}`, { orgId: ctx.sel.org, locId: ctx.sel.loc, horizontal: det });
    }

    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (e.target.matches('[data-rep]')) { rep[e.target.dataset.rep] = e.target.value; pintar(); return pintarBanco(); }
      if (cambio === 'org' || cambio === 'loc') { bancoSel = null; locSel = null; pintarFiltros(); return consultar(); }
      if (cambio === 'otro') { f.hasta = e.target.value || fmt.hoy(); return consultar().then(() => pintarBanco()); }
    });
    cont.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-pestana]');
      if (tab) { pestana = tab.dataset.pestana; return activarPestana(ctx.pDet, pestana); }
      const banco = e.target.closest('[data-banco]');
      if (banco) { bancoSel = banco.dataset.banco; locSel = null; cuentaAbierta = null; pestana = 'BANCOS'; pintar(); return pintarBanco(); }
      const lc = e.target.closest('[data-loc]');
      if (lc) { locSel = lc.dataset.loc; bancoSel = null; cuentaAbierta = null; pestana = 'LOCALIDADES'; pintar(); return pintarBanco(); }
      if (e.target.closest('[data-cerrar-banco]')) { bancoSel = null; locSel = null; cuentaAbierta = null; return pintar(); }
      const cta = e.target.closest('[data-cuenta]');
      if (cta) { const id = Number(cta.dataset.cuenta); cuentaAbierta = cuentaAbierta === id ? null : id; return pintarBanco(); }
      const imp = e.target.closest('[data-imprimir]');
      if (imp) { rep.formato = imp.dataset.imprimir || 'PDF'; return reportar(); }
    });

    cont.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-banco], [data-loc], [data-cuenta]')) e.target.click(); });
    iniciar();
  };
})();
