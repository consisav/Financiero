// Caja y Bancos · Reporte de Boletas de Pago (script 695): todas las boletas cargadas de la empresa, también las que no se han
//   registrado, con el paso en el que van (cargada, registrada, verificada, aplicada en cuentas por pagar, contabilizada y
//   cerrada), el usuario y la fecha y hora de cada uno. Se puede ver un banco o todos, divididos por banco con su subtotal por
//   moneda, de una fecha inicial a una final. Se usa en la pestaña «Reporte de boletas» y en Reportes de Caja y Bancos.
(function () {
  const { esc } = window.UI, { fmt, montar } = window.BANCOS;
  const m2 = (n) => fmt.monto(n), ico = (i) => `<i class="ti ${i}" aria-hidden="true"></i>`;
  const EST = [['CARGADA', 'Cargada'], ['REGISTRADA', 'Registrada'], ['VERIFICADA', 'Verificada'], ['CONTABILIZADA', 'Contabilizada'], ['CERRADA', 'Cerrada'], ['ANULADA', 'Anulada']];

  // cuentas: cuentas bancarias de la empresa; abrir(x): qué hacer al elegir una boleta.
  window.BOLETAS.reporte = function (ctx, { cuentas, abrir }) {
    const { sb } = ctx, hoy = fmt.hoy(), p = { por: 'cargada_en', desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy, banco: '', cuenta: '', dividir: true, estado: '', buscar: '' };
    let caja = null, filas = null, error = '', turno = 0;
    const cb = (id) => cuentas.find((c) => c.id === Number(id)), mon = (x) => ctx.moneda(cb(x.cuenta_bancaria_id)?.moneda_id), sim = (x) => mon(x)?.simbolo || 'Q';
    const est = (x) => EST.find((e) => e[0] === x.paso)?.[1] || x.paso;
    const bco = (x) => cb(x.cuenta_bancaria_id)?.banco_id || 0, nomB = (id) => (id ? ctx.banco(id)?.nombre || '' : 'Sin cuenta identificada'), entra = (x) => (!p.banco || String(bco(x)) === p.banco) && (!p.cuenta || String(x.cuenta_bancaria_id) === p.cuenta);
    const bancos = [...new Set(cuentas.map((c) => c.banco_id))].filter(Boolean).sort((a, b) => nomB(a).localeCompare(nomB(b)));
    // Las boletas de cada banco, en orden alfabético; las que no tienen cuenta identificada quedan al final.
    const porBanco = (xs) => [...new Set(xs.map(bco))].sort((a, b) => (!a) - (!b) || nomB(a).localeCompare(nomB(b))).map((id) => ({ id, nombre: nomB(id), filas: xs.filter((x) => bco(x) === id) }));
    const visibles = () => { const b = p.buscar.trim().toLowerCase(); return (filas || []).filter((x) => entra(x) && (!p.estado || (p.estado === 'LIQ' ? x.sin_liquidar > 0 && x.paso !== 'ANULADA' : x.paso === p.estado)) && (!b || `${x.lote || ''} ${x.numero || ''} ${x.proveedores || ''} ${x.archivo || ''} ${x.valor || ''} ${x.nota_folio || ''} ${x.cargada_por || ''}`.toLowerCase().includes(b))); };
    // Las boletas pueden ser de cuentas en distinta moneda: se totaliza cada una por aparte.
    const totales = (xs) => { const t = new Map(); xs.forEach((x) => t.set(sim(x), (t.get(sim(x)) || 0) + Number(x.valor || 0))); return [...t].map(([k, v]) => `${k} ${m2(v)}`).join(' · ') || '0.00'; };
    const paso = (f, u) => (f ? `${fmt.fechaHora(f)}<small>${esc(u || '')}</small>` : '<span class="tk-tenue">Pendiente</span>');
    async function leer() {
      const t = ++turno, a = p.por === 'fecha' ? '' : 'T00:00:00-06:00', z = p.por === 'fecha' ? '' : 'T23:59:59.999-06:00';
      const r = await window.UI.todo(sb.from('banco_boletas_reporte').select('*').eq('localidad_id', ctx.sel.loc).gte(p.por, p.desde + a).lte(p.por, p.hasta + z).order('cargada_en', { ascending: false }).order('clave')); if (t !== turno) return;
      error = r.error ? window.BOLETAS.errorDe(r.error) : ''; filas = r.data || []; pintar();
    }
    function cuerpo() {
      if (!filas) return '<p class="vacio">Cargando…</p>'; if (error) return `<p class="vacio">${esc(error)}</p>`;
      const xs = visibles(), base = filas.filter(entra), vig = (ys) => ys.filter((x) => x.paso !== 'ANULADA');
      return `<div class="bbr-k">${[['', 'Todas'], ...EST].map(([k, t]) => { const ys = base.filter((x) => !k || x.paso === k); return `<button type="button" data-re="${k}" class="${p.estado === k ? 'act' : ''}" aria-pressed="${p.estado === k}"><small>${t}</small><b>${ys.length}</b><span>${esc(totales(ys))}</span></button>`; }).join('')}</div>
        <div class="bbp-tw bbr-t bbp-llena" data-pag="rep"><table class="bbp-t bbp-sel"><thead><tr><th>Lote</th><th>${p.dividir ? 'Cuenta' : 'Banco y cuenta'}</th><th>Fecha</th><th class="num">Valor</th><th>Proveedores</th><th>Estado</th><th>1 Cargada</th><th>2 Registrada</th><th>3 Verificada</th><th>4 Cuentas por pagar</th><th>5 Contabilizada</th><th>6 Cerrada</th></tr></thead><tbody>
        ${(p.dividir ? porBanco(xs) : [{ filas: xs }]).map((g) => `${g.nombre ? `<tr data-grupo class="bbp-gr"><td colspan="3"><b>${ico('ti-building-bank')} ${esc(g.nombre)}</b></td><td class="num" data-c="Subtotal"><b>${esc(totales(vig(g.filas)))}</b></td><td colspan="8">${g.filas.length} boleta${g.filas.length === 1 ? '' : 's'}</td></tr>` : ''}${g.filas.map((x) => { const c = cb(x.cuenta_bancaria_id), an = x.paso === 'ANULADA'; return `<tr data-rb="${x.clave}" tabindex="0" title="Ver la boleta"><td data-c="Lote"><b class="notranslate">${esc(x.lote || '—')}</b>${x.numero ? `<small>Boleta ${x.numero}</small>` : ''}</td><td data-c="Banco y cuenta">${c ? (p.dividir ? `${esc(c.numero)}<small>${esc(mon(x)?.nombre || '')}</small>` : `${esc(ctx.banco(c.banco_id)?.nombre || '')}<small>${esc(c.numero)} · ${esc(mon(x)?.nombre || '')}</small>`) : '<span class="tk-tenue">Sin identificar</span>'}</td><td data-c="Fecha">${fmt.fechaDia(x.fecha)}</td><td class="num" data-c="Valor">${x.valor != null ? `<b>${esc(sim(x))} ${m2(x.valor)}</b>` : ''}</td>
          <td data-c="Proveedores" class="bbr-p">${esc(x.proveedores || '')}</td><td data-c="Estado">${window.BOLETAS.chipPaso(x.paso, x.sin_liquidar)}${/CUADRADA|CONCILIADA/.test(x.situacion) ? window.BOLETAS.chipSit(x.situacion) : ''}</td><td data-c="Cargada">${paso(x.cargada_en, x.cargada_por)}</td><td data-c="Registrada">${paso(x.registrada_en, x.registrada_por)}</td><td data-c="Verificada">${paso(x.verificada_en, x.verificada_por)}</td>
          <td data-c="Cuentas por pagar">${an ? '—' : x.aplicada_en ? `${fmt.fechaHora(x.aplicada_en)}<small>Facturas liquidadas</small>` : `<span class="tk-tenue">Pendiente</span>${x.sin_liquidar ? `<small>${x.sin_liquidar} por registrar</small>` : ''}`}</td><td data-c="Contabilizada">${x.contabilizada_en ? `${fmt.fechaHora(x.contabilizada_en)}<small>Nota ${x.nota_folio || '—'}${x.partida_id ? ` · partida ${x.partida_mes}-${x.partida_numero}` : ''}</small>` : an ? `—<small>${esc(x.motivo_anulacion || '')}</small>` : '<span class="tk-tenue">Pendiente</span>'}</td><td data-c="Cerrada">${an ? '—' : paso(x.cerrada_en, x.cerrada_por)}</td></tr>`; }).join('')}`).join('') || '<tr><td colspan="12" class="vacio">No hay boletas cargadas con esos parámetros.</td></tr>'}</tbody>
        <tfoot><tr><td colspan="3">${xs.length} boleta${xs.length === 1 ? '' : 's'}</td><td class="num">${esc(totales(vig(xs)))}</td><td colspan="8">${xs.some((x) => x.paso === 'ANULADA') ? 'El total no incluye las anuladas.' : ''}</td></tr></tfoot></table></div>`;
    }
    const opCuentas = () => `<option value="">Todas</option>${cuentas.filter((c) => !p.banco || String(c.banco_id) === p.banco).map((c) => `<option value="${c.id}" ${String(c.id) === p.cuenta ? 'selected' : ''}>${esc(ctx.nombreCuentaBancaria(c))}</option>`).join('')}`;
    const c1 = (t, x) => `<label class="campo"><span>${t}</span>${x}</label>`;
    function pintar() {
      if (!caja?.isConnected) return;
      if (!caja.querySelector('.bbr-f')) caja.innerHTML = `<div class="bbr-f">${c1('Fecha de', `<select name="por"><option value="cargada_en">Carga</option><option value="fecha" ${p.por === 'fecha' ? 'selected' : ''}>Aplicación en el banco</option></select>`)}${c1('Desde', `<input type="date" name="desde" value="${p.desde}">`)}${c1('Hasta', `<input type="date" name="hasta" value="${p.hasta}">`)}
        ${c1('Banco', `<select name="banco"><option value="">Todos los bancos</option>${bancos.map((b) => `<option value="${b}" ${String(b) === p.banco ? 'selected' : ''}>${esc(nomB(b))}</option>`).join('')}</select>`)}${c1('Cuenta bancaria', `<select name="cuenta">${opCuentas()}</select>`)}${c1('Estado', `<select name="estado"><option value="">Todos</option>${[...EST, ['LIQ', 'Con facturas por liquidar']].map(([k, t]) => `<option value="${k}" ${p.estado === k ? 'selected' : ''}>${t}</option>`).join('')}</select>`)}${c1('Buscar', `<input type="search" name="buscar" value="${esc(p.buscar)}" placeholder="Lote, proveedor, nota o usuario">`)}<label class="bbr-d"><input type="checkbox" name="dividir" ${p.dividir ? 'checked' : ''}> Dividir por banco</label>
        <span class="bec-esp"></span><span class="bbp-pgr" data-pager="rep"></span><button type="button" class="boton secundario-sm" data-rx="pdf">${ico('ti-file-type-pdf')} PDF</button><button type="button" class="boton secundario-sm" data-rx="excel">${ico('ti-file-spreadsheet')} Excel</button></div><div class="bbr-c"></div>`;
      caja.querySelector('.bbr-c').innerHTML = cuerpo(); window.BOLETA_VISTA.paginar(caja);
    }
    function exportar(formato) {
      const xs = visibles(); if (!xs.length) return window.FIN.aviso('No hay boletas con esos parámetros.');
      const fu = (f, u) => (f ? `${fmt.fechaHora(f)} · ${u || ''}` : x0), x0 = 'Pendiente', c = cb(p.cuenta);
      const cols = [['Lote', 'texto', (x) => x.lote || ''], ['Banco', 'texto', (x) => ctx.banco(cb(x.cuenta_bancaria_id)?.banco_id)?.nombre || ''], ['Cuenta', 'texto', (x) => cb(x.cuenta_bancaria_id)?.numero || x.cuenta_debitar || ''], ['Moneda', 'texto', (x) => mon(x)?.iso || ''], ['Fecha', 'fecha', (x) => fmt.fechaDia(x.fecha)], ['Valor', 'monto', (x) => Number(x.valor || 0)], ['Proveedores', 'texto', (x) => x.proveedores || ''], ['Estado', 'texto', (x) => `${est(x)}${x.paso === 'CONTABILIZADA' && x.sin_liquidar ? ` · ${x.sin_liquidar} por liquidar` : ''}`],
        ['Cargada', 'texto', (x) => fu(x.cargada_en, x.cargada_por)], ['Registrada', 'texto', (x) => fu(x.registrada_en, x.registrada_por)], ['Verificada', 'texto', (x) => fu(x.verificada_en, x.verificada_por)], ['Aplicada en CxP', 'texto', (x) => (x.aplicada_en ? fmt.fechaHora(x.aplicada_en) : x0)], ['Contabilizada', 'texto', (x) => (x.contabilizada_en ? `${fmt.fechaHora(x.contabilizada_en)} · nota ${x.nota_folio || ''}${x.partida_id ? ` · partida ${x.partida_mes}-${x.partida_numero}` : ''}` : x0)], ['Cerrada', 'texto', (x) => fu(x.cerrada_en, x.cerrada_por)]];
      // Se divide por banco y, si hay más de una moneda, también por moneda: cada grupo con su subtotal.
      const mn = (x) => mon(x)?.nombre || '', ms = [...new Set(xs.map(mn))], gs = (p.dividir ? porBanco(xs) : [{ nombre: '', filas: xs }]).flatMap((g) => [...new Set(g.filas.map(mn))].map((m) => ({ titulo: [g.nombre, ms.length > 1 ? m : ''].filter(Boolean).join(' · ') || 'Sin cuenta identificada', filas: g.filas.filter((x) => mn(x) === m) }))), varias = p.dividir || ms.length > 1;
      return window.CRE.exportar(ctx, formato, { titulo: 'Reporte de Boletas de Pago a Proveedores', parametros: [`${p.por === 'fecha' ? 'Aplicadas' : 'Cargadas'} del ${fmt.fechaDia(p.desde)} al ${fmt.fechaDia(p.hasta)}`, `Banco: ${p.banco ? nomB(Number(p.banco)) : 'Todos los bancos'}`, `Cuenta: ${c ? ctx.nombreCuentaBancaria(c) : 'Todas'}`, `Estado: ${p.estado === 'LIQ' ? 'Con facturas por liquidar' : EST.find((e) => e[0] === p.estado)?.[1] || 'Todos'}`, ...(p.buscar.trim() ? [`Búsqueda: ${p.buscar.trim()}`] : [])],
        cols, filas: varias ? [] : xs, grupos: varias ? gs : undefined });
    }
    const ir = (k) => { const x = filas.find((y) => y.clave === k); if (x) abrir(x); };
    function montarEn(el) {
      caja = el; pintar(); leer(); window.BOLETA_VISTA.vigilar(el, () => el);
      el.addEventListener('click', (e) => {
        const k = e.target.closest('[data-re]'); if (k) { p.estado = k.dataset.re; caja.querySelector('[name="estado"]').value = p.estado; return pintar(); }
        const x = e.target.closest('[data-rx]'); if (x) return exportar(x.dataset.rx);
        const r = e.target.closest('[data-rb]'); if (r && !String(window.getSelection())) ir(r.dataset.rb);
      });
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-rb]')) ir(e.target.dataset.rb); });
      el.addEventListener('change', (e) => { const t = e.target; if (!t.name || t.name === 'buscar') return; if (/desde|hasta/.test(t.name) && !t.value) { t.value = p[t.name]; return; } p[t.name] = t.type === 'checkbox' ? t.checked : t.value; if (t.name === 'banco') { if (p.cuenta && String(cb(p.cuenta)?.banco_id) !== p.banco && p.banco) p.cuenta = ''; caja.querySelector('[name="cuenta"]').innerHTML = opCuentas(); } if (/^por$|desde|hasta/.test(t.name)) { filas = null; pintar(); return leer(); } return pintar(); });
      el.addEventListener('input', (e) => { if (e.target.name === 'buscar') { p.buscar = e.target.value; pintar(); } });
    }
    return { montar: montarEn, leer };
  };

  // Pantalla propia en Caja y Bancos · Reportes.
  window.PANTALLAS['reporte-boletas-pago'] = async function (cont) {
    const ctx = montar(cont, { titulo: 'Reporte de Boletas de Pago', icono: 'ti-report', clase: 'bk-movimientos bm-solo bbp', grupo: 'Bancos · Reportes' });
    async function empresa() {
      ctx.filtros('', `<a class="boton secundario-sm" href="#/caja-bancos/boletas-pago-proveedores">${ico('ti-receipt-2')} Boletas de pago</a>`); ctx.pDet.innerHTML = '<div class="bbp-form"><div class="bbp-repc"></div></div>'; const loc = ctx.sel.loc; if (!loc) return;
      const cuentas = await ctx.cuentasBancarias(); if (loc !== ctx.sel.loc) return;
      const rep = window.BOLETAS.reporte(ctx, { cuentas, abrir: (x) => { if (x.boleta_id) return window.BOLETAS.ventana(ctx.sb, x.boleta_id, () => rep.leer()); location.hash = '#/caja-bancos/boletas-pago-proveedores'; } });
      rep.montar(ctx.pDet.querySelector('.bbp-repc'));
    }
    cont.addEventListener('change', (e) => { const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') empresa(); });
    if (await ctx.cargarBase()) await empresa();
  };
})();
