// Caja y Bancos · Bancos · Disponibilidad integrada (la Disponibilidad bancaria pasó a disponibilidad.js), con el diseño de
// los depósitos (encabezado en tarjetas y pestañas). Son consultas: no se modifican.
//   Disponibilidad bancaria (empresa): la cuenta elegida con su saldo inicial, ingresos (depósitos
//   y notas de crédito), egresos (notas de débito y cheques) y saldo final en un rango de fechas; pestañas
//   con su movimiento y disponible acumulado, el resumen de todas las cuentas y los totales por
//   tipo de documento.
//   Disponibilidad integrada (organización de la empresa elegida): todas las cuentas de todas sus
//   localidades a una fecha, en su moneda y en quetzales, con su saldo mínimo: indicadores, saldos por moneda,
//   cuentas bajo su mínimo y pestañas por cuenta, por localidad y por banco, todo en una pantalla. Al elegir un banco se ve
//   cómo se integra el saldo de cada una de sus cuentas (saldo inicial, depósitos, notas, cheques) y sus operaciones.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir, pestanas: barraPestanas, activarPestana } = window.BANCOS;
  const TIPOS = { DEPOSITO: 'Depósito', NOTA_CREDITO: 'Nota de crédito', NOTA_DEBITO: 'Nota de débito', CHEQUE: 'Cheque' };
  const esEgreso = (t) => t === 'NOTA_DEBITO' || t === 'CHEQUE';
  const signo = (m) => esEgreso(m.tipo) ? -Number(m.valor_cuenta) : Number(m.valor_cuenta);
  const diaAntes = (d) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() - 1); return x.toISOString().slice(0, 10); };
  const dato = (etq, val) => `<div class="bm-dato"><dt>${etq}</dt><dd>${val === '' || val == null ? '<span class="tk-tenue">—</span>' : val}</dd></div>`;

  window.PANTALLAS = window.PANTALLAS || {};

  // La Disponibilidad bancaria (proceso con histórico) está en disponibilidad.js.

  // ===================== Disponibilidad integrada =====================
  window.PANTALLAS['disponibilidad-integrada'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Disponibilidad integrada', icono: 'ti-chart-pie', clase: 'bk-movimientos bk-integ' });
    const { sb } = ctx;
    const f = { hasta: fmt.hoy() };
    let filas = [];         // { cb, loc, saldo, saldoQ, minimo, cambio }
    let pestana = 'CUENTAS';
    let bancoSel = null;     // banco elegido en «Por banco» (su id, o 'sin' para las cuentas sin banco)
    let cuentaAbierta = null; // cuenta cuyas operaciones se ven en el detalle del banco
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
      ctx.espacio.style.setProperty('--tk-alto', `${Math.max(560, window.innerHeight - arriba - 8)}px`);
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
      const porLoc = agrupar((r) => r.loc ? `${r.loc.codigo} · ${r.loc.nombre_comercial}` : '—');
      const porBanco = agrupar(claveBanco);
      const bajo = filas.filter((r) => r.saldo < r.minimo);
      const max = Math.max(1, ...porLoc.map(([, x]) => Math.abs(x.q)));
      const locs = new Set(filas.map((r) => r.cb.localidad_id)).size;
      ctx.pMae.remove();   // la integrada no tiene maestro: todo va en el detalle
      // Diseño en cuatro franjas que caben en una pantalla: encabezado; indicadores; saldos por moneda y alertas;
      // pestañas (cuentas, por localidad y por banco) que ocupan el resto del alto con su propio desplazamiento.
      const sim = (r) => ctx.moneda(r.cb.moneda_id)?.simbolo || '';
      const kpi = (etq, val, extra = '', clase = '') => `<div class="di-kpi ${clase}"><span>${etq}</span><b>${val}</b>${extra ? `<small>${extra}</small>` : ''}</div>`;
      const neg = (n) => (n < 0 ? 'di-neg' : '');
      const monedas = Object.entries(porMoneda).sort((a, b) => Math.abs(b[1].q) - Math.abs(a[1].q));
      const maxMon = Math.max(1, ...monedas.map(([, x]) => Math.abs(x.q)));
      const bajoOrden = [...bajo].sort((a, b) => (a.saldoQ - a.minimoQ) - (b.saldoQ - b.minimoQ));
      const extra = ctx.pFil.querySelector('.oc-extra');
      if (extra) extra.innerHTML = `<div class="di-cab">
            <div><small>Disponibilidad integrada · ${esc(o ? `${o.codigo} · ${o.nombre}` : '')}</small><h2>Disponibilidad al ${esc(fmt.fechaDia(f.hasta))}</h2></div>
            ${bajo.length ? `<span class="pc-marca anulada"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${bajo.length} cuenta${bajo.length === 1 ? '' : 's'} bajo su mínimo</span>` : '<span class="pc-marca aprobada">Todas sobre su mínimo</span>'}
            <button type="button" class="boton secundario-sm di-imprimir" data-imprimir><i class="ti ti-printer" aria-hidden="true"></i> Imprimir</button>
          </div>`;
      ctx.pDet.innerHTML = `
        <div class="di">

          <section class="di-kpis" aria-label="Resumen">
            <div class="di-kpi di-org"><span class="bk-cod">${o?.codigo ?? ''}</span><div><span>Organización</span><b title="${esc(o?.nombre || '')}">${esc(o?.nombre || '—')}</b></div></div>
            ${kpi('Localidades con bancos', locs)}
            ${kpi('Cuentas activas', filas.length, `${porBanco.length} banco${porBanco.length === 1 ? '' : 's'} · ${monedas.length} moneda${monedas.length === 1 ? '' : 's'}`)}
            ${kpi('Disponible total', `Q ${fmt.monto(totalQ)}`, 'En quetzales, al tipo de cambio', `di-grande ${neg(totalQ) || 'di-pos'}`)}
            ${kpi('Saldo mínimo requerido', `Q ${fmt.monto(minimoQ)}`, 'Suma de los mínimos de las cuentas')}
            ${kpi('Disponible sobre los mínimos', `Q ${fmt.monto(totalQ - minimoQ)}`, totalQ < minimoQ ? 'Faltan fondos para cubrir los mínimos' : 'Libre para usar', `di-grande ${neg(totalQ - minimoQ) || 'di-pos'}`)}
          </section>

          <div class="di-medio">
            <section class="di-bloque">
              <h3 class="di-tit"><i class="ti ti-coins" aria-hidden="true"></i> Saldos por moneda</h3>
              <div class="di-monedas">${monedas.map(([n, x]) => `<div class="di-moneda">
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
                <tbody>${bajoOrden.map((r) => `<tr><td><b>${esc(r.cb.numero)}</b><small>${esc(r.loc?.codigo || '')} · ${esc(r.cb.nombre || '')}</small></td><td>${esc(ctx.banco(r.cb.banco_id)?.nombre || '')}</td>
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
                <tbody>${filas.map((r) => `<tr class="${r.saldo < r.minimo ? 'di-fila-bajo' : ''}"><td>${esc(r.loc?.codigo || '')}</td><td>${claveBanco(r) !== 'sin' ? `<button type="button" class="di-enlace" data-banco="${claveBanco(r)}" title="Ver las operaciones de ${esc(nombreBanco(claveBanco(r)))}">${esc(nombreBanco(claveBanco(r)))}</button>` : ''}</td><td class="fuerte">${esc(r.cb.numero)}</td><td class="di-nombre" title="${esc(r.cb.nombre)}">${esc(r.cb.nombre)}</td><td>${esc(ctx.moneda(r.cb.moneda_id)?.nombre || '')}</td>
                  <td class="num ${neg(r.saldo)}">${esc(sim(r))} ${fmt.monto(r.saldo)}</td><td class="num">${r.cambio}</td><td class="num fuerte ${neg(r.saldoQ)}">${fmt.monto(r.saldoQ)}</td><td class="num">${fmt.monto(r.minimo)}</td>
                  <td class="num ${r.saldo < r.minimo ? 'pc-rojo' : 'bd-ingreso'}">${fmt.monto(r.saldo - r.minimo)}</td></tr>`).join('') || '<tr><td colspan="10" class="tk-vacio">Sin cuentas bancarias.</td></tr>'}</tbody>
                <tfoot><tr><td colspan="7" class="pc-totales-lbl">Total en quetzales</td><td class="num ${neg(totalQ)}">${fmt.monto(totalQ)}</td><td class="num">${fmt.monto(minimoQ)}</td><td class="num ${neg(totalQ - minimoQ)}">${fmt.monto(totalQ - minimoQ)}</td></tr></tfoot>
              </table></div>
            </div>
            <div class="bm-panel" data-panel="LOCALIDADES" ${pestana === 'LOCALIDADES' ? '' : 'hidden'}>
              <div class="bi-localidades">${porLoc.map(([n, x]) => `<div class="bi-barra"><span>${esc(n)} <small class="tk-tenue">· ${x.n} cuenta${x.n === 1 ? '' : 's'}${x.bajo ? ` · ${x.bajo} bajo el mínimo` : ''}</small></span><i style="width:${Math.max(2, Math.abs(x.q) / max * 100)}%" class="${x.q < 0 ? 'neg' : ''}"></i><b class="${neg(x.q)}">Q ${fmt.monto(x.q)}</b></div>`).join('') || '<p class="tk-tenue">Sin cuentas bancarias en la organización.</p>'}</div>
            </div>
            <div class="bm-panel di-panel-bancos ${bancoSel != null ? 'con-detalle' : ''}" data-panel="BANCOS" ${pestana === 'BANCOS' ? '' : 'hidden'}>
              <div class="pc-lineas di-tabla di-bancos"><table><thead><tr><th>Banco</th><th class="num">Cuentas</th><th class="num">Bajo el mínimo</th><th class="num">Saldo Q</th><th class="num">Participación</th></tr></thead>
                <tbody>${porBanco.map(([k, x]) => `<tr class="di-banco ${String(k) === String(bancoSel) ? 'elegido' : ''}" data-banco="${esc(k)}" tabindex="0" title="Ver las operaciones que integran el saldo de ${esc(nombreBanco(k))}"><td class="fuerte"><i class="ti ti-chevron-right" aria-hidden="true"></i> ${esc(nombreBanco(k))}</td><td class="num">${x.n}</td><td class="num ${x.bajo ? 'pc-rojo' : ''}">${x.bajo}</td><td class="num ${neg(x.q)}">${fmt.monto(x.q)}</td><td class="num">${totalQ ? fmt.monto(x.q / totalQ * 100) : '0.00'} %</td></tr>`).join('') || '<tr><td colspan="5" class="tk-vacio">Sin cuentas bancarias.</td></tr>'}</tbody>
                <tfoot><tr><td class="pc-totales-lbl">Total</td><td class="num">${filas.length}</td><td class="num">${bajo.length}</td><td class="num ${neg(totalQ)}">${fmt.monto(totalQ)}</td><td class="num">100.00 %</td></tr></tfoot></table>
                ${bancoSel == null && porBanco.length ? '<p class="di-pista-texto"><i class="ti ti-hand-click" aria-hidden="true"></i> Elija un banco para ver las operaciones que integran su saldo.</p>' : ''}</div>
              ${bancoSel != null ? '<div class="di-banco-det" id="di-banco-det"></div>' : ''}
            </div>
          </section>
        </div>`;
    }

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
      if (!caja || bancoSel == null) return;
      const cuentas = filas.filter((r) => String(claveBanco(r)) === String(bancoSel));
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
          <div><small>Integración del saldo al ${esc(fmt.fechaDia(f.hasta))}</small><h3>${esc(nombreBanco(bancoSel))}</h3></div>
          <span class="di-chip">${cuentas.length} cuenta${cuentas.length === 1 ? '' : 's'}</span>
          <span class="di-chip">${ints.reduce((a, [, x]) => a + x.n, 0)} operaciones</span>
          <b class="di-banco-total ${neg(totQ)}">Q ${m(totQ)}</b>
          <button type="button" class="icono-boton" data-cerrar-banco title="Cerrar el detalle" aria-label="Cerrar el detalle"><i class="ti ti-x" aria-hidden="true"></i></button>
        </header>
        <div class="di-banco-cuerpo">
          <div class="pc-lineas di-tabla"><table class="di-integ">
            <thead><tr><th>Cuenta</th><th class="num">Saldo inicial</th><th class="num">+ Depósitos</th><th class="num">+ Notas crédito</th><th class="num">− Cheques</th><th class="num">− Notas débito</th><th class="num">= Saldo</th><th class="num">Saldo Q</th></tr></thead>
            <tbody>${ints.map(([r, x]) => `<tr class="di-cta ${r.cb.id === cuentaAbierta ? 'abierta' : ''} ${r.saldo < r.minimo ? 'di-fila-bajo' : ''}" data-cuenta="${r.cb.id}" tabindex="0" title="Ver las operaciones de la cuenta ${esc(r.cb.numero)}">
                <td><b><i class="ti ti-chevron-${r.cb.id === cuentaAbierta ? 'down' : 'right'}" aria-hidden="true"></i> ${esc(r.cb.numero)}</b><small>${esc(r.loc?.codigo || '')} · ${esc(r.cb.nombre || '')} · ${esc(ctx.moneda(r.cb.moneda_id)?.simbolo || '')}</small></td>
                <td class="num">${m(x.inicial)}</td>
                ${['DEPOSITO', 'NOTA_CREDITO', 'CHEQUE', 'NOTA_DEBITO'].map((t) => `<td class="num">${m(x.tipos[t].v)}<small>${x.tipos[t].n} doc.</small></td>`).join('')}
                <td class="num fuerte ${neg(x.libros)}">${m(x.libros)}${x.difiere ? `<small class="pc-rojo" title="El saldo calculado por el sistema es ${m(r.saldo)}">≠ ${m(r.saldo)}</small>` : ''}</td>
                <td class="num ${neg(r.saldoQ)}">${m(r.saldoQ)}</td></tr>`).join('')}</tbody>
            <tfoot><tr><td class="pc-totales-lbl">Total en quetzales</td><td class="num">${m(ints.reduce((a, [r, x]) => a + x.inicial * r.cambio, 0))}</td><td class="num">${m(tot('DEPOSITO'))}</td><td class="num">${m(tot('NOTA_CREDITO'))}</td><td class="num">${m(tot('CHEQUE'))}</td><td class="num">${m(tot('NOTA_DEBITO'))}</td><td class="num"></td><td class="num ${neg(totQ)}">${m(totQ)}</td></tr></tfoot>
          </table></div>
          ${cuenta ? `<div class="di-ops">
            <h4><i class="ti ti-list-details" aria-hidden="true"></i> Operaciones de ${esc(cuenta.cb.numero)} · ${esc(cuenta.cb.nombre || '')} <small>${(movs.get(cuenta.cb.id) || []).length} · desde ${esc(fmt.fechaDia(cuenta.cb.fecha_saldo_inicial) || 'el inicio')}</small></h4>
            <div class="pc-lineas di-tabla"><table>
              <thead><tr><th>Fecha</th><th>Tipo</th><th>Número</th><th>Cliente, proveedor o descripción</th><th class="num">Ingreso</th><th class="num">Egreso</th><th class="num">Saldo</th><th>Conciliado</th></tr></thead>
              <tbody><tr class="di-ops-ini"><td colspan="6">Saldo inicial</td><td class="num">${m(acumulado)}</td><td></td></tr>${(movs.get(cuenta.cb.id) || []).map((x) => { const v = Number(x.valor_cuenta || 0) * SIGNO[x.tipo]; acumulado += v; return `<tr>
                <td>${esc(fmt.fechaDia(x.fecha))}</td><td><span class="di-tipo t-${x.tipo}">${SIGLA[x.tipo] || ''}</span></td><td>${esc(x.numero_documento || x.folio || '')}</td>
                <td class="di-nombre" title="${esc(x.tercero_nombre || x.descripcion || '')}">${esc(x.tercero_nombre || x.descripcion || '')}</td>
                <td class="num">${v > 0 ? m(v) : ''}</td><td class="num">${v < 0 ? m(-v) : ''}</td><td class="num ${neg(acumulado)}">${m(acumulado)}</td><td>${x.conciliado ? '<i class="ti ti-check" aria-label="Sí"></i>' : ''}</td></tr>`; }).join('') || ''}</tbody>
            </table></div></div>` : '<p class="di-pista-texto"><i class="ti ti-hand-click" aria-hidden="true"></i> Elija una cuenta para ver sus operaciones una por una, con el saldo acumulado.</p>'}
        </div>`;
    }

    cont.addEventListener('change', (e) => {
      const cambio = ctx.cambioOrgLoc(e);
      if (cambio === 'org' || cambio === 'loc') { bancoSel = null; pintarFiltros(); return consultar(); }
      if (cambio === 'otro') { f.hasta = e.target.value || fmt.hoy(); return consultar().then(() => pintarBanco()); }
    });
    cont.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-pestana]');
      if (tab) { pestana = tab.dataset.pestana; return activarPestana(ctx.pDet, pestana); }
      const banco = e.target.closest('[data-banco]');
      if (banco) { bancoSel = banco.dataset.banco; cuentaAbierta = null; pestana = 'BANCOS'; pintar(); return pintarBanco(); }
      if (e.target.closest('[data-cerrar-banco]')) { bancoSel = null; cuentaAbierta = null; return pintar(); }
      const cta = e.target.closest('[data-cuenta]');
      if (cta) { const id = Number(cta.dataset.cuenta); cuentaAbierta = cuentaAbierta === id ? null : id; return pintarBanco(); }
      if (!e.target.closest('[data-imprimir]')) return;
      const totalQ = filas.reduce((s, r) => s + r.saldoQ, 0);
      imprimir('Disponibilidad integrada', `<h1>Disponibilidad integrada</h1><h2>${esc(org()?.nombre || '')} · saldos al ${esc(fmt.fechaDia(f.hasta))}</h2>
        <table><thead><tr><th>Localidad</th><th>Banco</th><th>Cuenta</th><th>Moneda</th><th class="n">Saldo</th><th class="n">Cambio</th><th class="n">Saldo Q</th><th class="n">Mínimo</th></tr></thead><tbody>${filas.map((r) => `<tr><td>${esc(r.loc?.codigo || '')}</td><td>${esc(ctx.banco(r.cb.banco_id)?.nombre || '')}</td><td>${esc(r.cb.numero)} · ${esc(r.cb.nombre)}</td><td>${esc(ctx.moneda(r.cb.moneda_id)?.nombre || '')}</td><td class="n">${fmt.monto(r.saldo)}</td><td class="n">${r.cambio}</td><td class="n">${fmt.monto(r.saldoQ)}</td><td class="n">${fmt.monto(r.minimo)}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="6">Total en quetzales</td><td class="n">${fmt.monto(totalQ)}</td><td></td></tr></tfoot></table>`);
    });

    cont.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-banco], [data-cuenta]')) e.target.click(); });
    iniciar();
  };
})();
