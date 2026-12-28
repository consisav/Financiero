// Boletas de pago · paletas de la boleta (script 697):
//   · Cada parte (pagos, cuentas por pagar, asiento, datos y reversiones) ocupa toda la pantalla; lo que no cabe pasa a otra
//     página en lugar de desplazarse.
//   · Cuentas por pagar: cómo quedó liquidada cada factura con la boleta, por proveedor (saldo antes, este pago y saldo después).
//   · Reversión: muestra todo lo que se deshace antes de confirmarlo y deja su documento, que se puede imprimir.
(function () {
  const { esc } = window.UI, { fmt } = window.BANCOS;
  const q2 = (n) => Math.round((Number(n) || 0) * 100) / 100, m2 = (n) => fmt.monto(n), ico = (i) => `<i class="ti ${i}" aria-hidden="true"></i>`;
  const chip = (c, t, i = '') => `<span class="bec-chip ${c}">${i ? `${ico(i)} ` : ''}${t}</span>`;

  // ---------- Páginas a la medida de la pantalla ----------
  // Cada [data-pag="clave"] reparte sus filas (data-fila) en el alto que tiene; los botones van en [data-pager="clave"].
  const paginas = new Map();
  function paginar(raiz) {
    const movil = window.matchMedia('(max-width: 767px)').matches;
    raiz.querySelectorAll('[data-pag]').forEach((caja) => {
      const k = caja.dataset.pag, fs = [...caja.querySelectorAll(caja.dataset.fila || 'tbody > tr')], pg = raiz.querySelector(`[data-pager="${k}"]`); fs.forEach((f) => { f.hidden = false; }); if (pg) pg.innerHTML = '';
      if (movil || !fs.length || !caja.clientHeight) return;
      const alto = caja.getBoundingClientRect().height - (caja.offsetHeight - caja.clientHeight), hs = fs.map((f, i) => (fs[i + 1] ? fs[i + 1].getBoundingClientRect().top : f.getBoundingClientRect().bottom) - f.getBoundingClientRect().top), total = hs.reduce((a, b) => a + b, 0), libre = alto - Math.max(0, caja.scrollHeight - total - Math.max(0, caja.clientHeight - (caja.firstElementChild?.offsetHeight || 0)));
      const cuerpo = caja.firstElementChild?.tagName === 'TABLE' ? alto - (caja.firstElementChild.offsetHeight - total) : libre;
      if (total <= cuerpo + 1) { paginas.delete(k); return; }
      const cortes = [0]; let u = 0; hs.forEach((h, i) => { if (i > cortes[cortes.length - 1] && u + h > cuerpo) { cortes.push(i); u = 0; } u += h; });
      // Un encabezado de grupo no se queda solo al final de la página.
      cortes.forEach((c, i) => { if (i && c > 1 && fs[c - 1].dataset.grupo != null && c - 1 > cortes[i - 1]) cortes[i] = c - 1; });
      const ir = fs.findIndex((f) => f.classList.contains('act')), st = paginas.get(k) || { p: 0, act: null }, clave = ir >= 0 ? fs[ir].dataset.id || String(ir) : null;
      if (clave !== null && clave !== st.act) st.p = cortes.filter((c) => c <= ir).length - 1; st.act = clave; st.p = Math.max(0, Math.min(st.p, cortes.length - 1)); paginas.set(k, st);
      const a = cortes[st.p], b = cortes[st.p + 1] ?? fs.length; fs.forEach((f, i) => { f.hidden = i < a || i >= b; });
      if (pg) pg.innerHTML = `<small>${a + 1}–${b} de ${fs.length}</small><button type="button" class="icono-boton" data-pgi="${k}|-1" ${st.p ? '' : 'disabled'} aria-label="Página anterior">${ico('ti-chevron-left')}</button><button type="button" class="icono-boton" data-pgi="${k}|1" ${b < fs.length ? '' : 'disabled'} aria-label="Página siguiente">${ico('ti-chevron-right')}</button>`;
    });
  }
  // Botones de página y cambio de tamaño de la ventana. raiz() devuelve lo que está en pantalla.
  function vigilar(el, raiz) {
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-pgi]'); if (!b || b.disabled) return; e.stopPropagation(); const [k, d] = b.dataset.pgi.split('|'), st = paginas.get(k) || { p: 0, act: null }; st.p += Number(d); paginas.set(k, st); paginar(raiz()); });
    let t = 0; const ro = new ResizeObserver(() => { clearTimeout(t); t = setTimeout(() => { if (el.isConnected) paginar(raiz()); else ro.disconnect(); }, 80); }); ro.observe(el);
  }

  // ---------- Barra de paletas de la boleta ----------
  function barra(r, pal, revs) {
    const L = [['pagos', 'ti-list-details', 'Pagos y facturas', r.lineas.length], ['cxp', 'ti-file-dollar', 'Cuentas por pagar', ''], ['asiento', 'ti-book-2', 'Asiento contable', ''], ['datos', 'ti-id', 'Datos del documento', ''], ...(r.id ? [['rev', 'ti-arrow-back-up', 'Reversiones', revs || '']] : [])];
    return `<div class="bbp-pal"><div class="rp-pestanas" role="tablist">${L.map(([k, i, t, n]) => `<button type="button" role="tab" data-bpal="${k}" class="${pal === k ? 'activa' : ''}" aria-selected="${pal === k}">${ico(i)} ${t}${n ? ` <b>${n}</b>` : ''}</button>`).join('')}</div><span class="bbp-pgr" data-pager="${pal === 'asiento' ? 'asiento' : pal}"></span></div>`;
  }

  // ---------- Cuentas por pagar ----------
  // Lo que liquida un abono en la moneda de la factura (igual que en la base: a menos del 2 % del saldo, liquida la factura completa).
  const aplica = (pend, abono, tc) => { const v = q2(abono * tc); return pend > 0 && Math.abs(v - pend) <= pend * 0.02 ? pend : v; };
  const COLS = 'id, serie, documento, fecha_documento, proveedor_id, proveedor_codigo, neto, pagado, pendiente, moneda_id, tipo_cambio, valor_total';
  async function leerCxp(sb, r) {
    const op = r.lineas.filter((l) => l.operada), ids = [...new Set(op.flatMap((l) => l.facturas.map((x) => x.compra_id)).filter(Boolean))], ps = [...new Set(op.map((l) => l.prov).filter(Boolean))];
    const [cs, ds, pe, pv, ms] = await Promise.all([ids.length ? sb.from('compras_saldo').select(COLS).in('id', ids) : { data: [] },
      r.movimiento_id ? sb.from('movimiento_documentos').select('compra_id, abono, abono_compra').eq('movimiento_id', r.movimiento_id) : { data: [] },
      ps.length ? window.UI.todo(sb.from('compras_saldo').select('id, proveedor_id, pendiente, moneda_id').eq('localidad_id', r.localidad_id).eq('estado', 'ACTIVA').gt('pendiente', 0).in('proveedor_id', ps).order('id')) : { data: [] },
      ps.length ? sb.from('proveedores').select('id, codigo, nombre_comercial, nombre_fiscal').in('id', ps) : { data: [] }, sb.from('monedas').select('id, simbolo, iso')]);
    const mal = [cs, ds, pe, pv, ms].find((x) => x.error); if (mal) throw mal.error;
    const mon = (id) => (ms.data || []).find((m) => m.id === id) || {}, isoCta = r.cta?.iso || 'GTQ', tc = Number(r.tipo_cambio) || 1, hecha = !!r.nota_folio, grupos = new Map();
    op.forEach((l) => {
      const p = (pv.data || []).find((x) => x.id === l.prov), k = l.prov ? `P${l.prov}` : `L${l.linea || op.indexOf(l)}`;
      if (!grupos.has(k)) grupos.set(k, { prov: l.prov, i: r.lineas.indexOf(l), nombre: p ? `${p.nombre_comercial || p.nombre_fiscal} — ${p.codigo}` : l.provTxt || l.nombre || 'Sin proveedor', filas: [], otros: q2((pe.data || []).filter((c) => c.proveedor_id === l.prov && !ids.includes(c.id) && mon(c.moneda_id).iso === 'GTQ').reduce((t, c) => t + Number(c.pendiente), 0)) });
      const g = grupos.get(k); let resta = q2(l.monto);
      l.facturas.filter((x) => q2(x.abono) > 0).forEach((x) => {
        resta = q2(resta - q2(x.abono)); const c = (cs.data || []).find((y) => y.id === x.compra_id); if (!c) { g.filas.push({ tipo: 'SIN', doc: x.numero || 'Sin factura', pago: q2(x.abono) }); return; }
        const m = mon(c.moneda_id), d = (ds.data || []).find((y) => y.compra_id === c.id), ya = hecha && !!d;
        const val = ya ? q2(d.abono_compra) : m.iso === isoCta ? q2(x.abono) : isoCta === 'GTQ' ? q2(x.abono / (Number(c.tipo_cambio) || 1)) : Number(x.aplicado) || aplica(q2(c.pendiente), q2(x.abono), tc);
        const antes = ya ? q2(Number(c.pendiente) + val) : q2(c.pendiente), desp = q2(antes - val);
        g.filas.push({ tipo: 'FAC', id: c.id, doc: [c.serie, c.documento].filter(Boolean).join('-'), fecha: c.fecha_documento, sim: m.simbolo || 'Q', total: q2(c.neto), previo: q2(q2(c.neto) - antes), antes, val, desp, pago: q2(x.abono), ya, otra: m.iso !== isoCta });
      });
      if (l.cuenta_id && resta > 0) g.filas.push({ tipo: 'CTA', doc: l.tipo === 'COMISION' ? 'Comisión del banco' : l.tipo === 'IMPUESTO' ? 'Impuesto' : 'Sin factura', cta: l.ctaTxt || '', pago: resta });
      else if (!l.facturas.length) g.filas.push({ tipo: 'SIN', doc: 'Sin factura', pago: q2(l.monto) });
    });
    return { grupos: [...grupos.values()], hecha, tc, simCta: r.cta?.simbolo || 'Q', isoCta };
  }
  function vistaCxp(x) {
    if (!x) return '<p class="vacio">Leyendo las cuentas por pagar…</p>'; if (x.error) return `<p class="vacio">${esc(x.error)}</p>`;
    const fs = x.grupos.flatMap((g) => g.filas), fac = fs.filter((y) => y.tipo === 'FAC'), sin = fs.filter((y) => y.tipo === 'SIN'), cta = fs.filter((y) => y.tipo === 'CTA'), s = (ys, k = 'pago') => q2(ys.reduce((t, y) => t + y[k], 0)), sim = x.simCta;
    const kp = (t, v, n, c = '') => `<div class="${c}"><small>${t}</small><b>${esc(sim)} ${m2(v)}</b><small>${n}</small></div>`, pl = (n, t) => `${n} ${t}${n === 1 ? '' : 's'}`, liq = fac.filter((y) => y.desp <= 0), apl = fac.filter((y) => y.ya).length;
    const sit = (y) => (y.tipo === 'SIN' ? chip('amb', y.doc === 'Sin factura' ? 'Sin factura' : 'Por registrar en compras') : y.tipo === 'CTA' ? chip('gr', 'A cuenta contable') : !y.ya ? chip('az', y.desp <= 0 ? 'Quedará liquidada' : 'Quedará con saldo') : y.desp <= 0 ? chip('ok', 'Liquidada', 'ti-circle-check') : chip('amb', 'Abono parcial'));
    return `<div class="bbp-kpi">${kp('Aplicado a facturas', s(fac), `${pl(fac.length, 'factura')} · ${pl(liq.length, x.hecha ? 'liquidada' : 'por liquidar').replace('liquidars', 'liquidar')}`, 'ok')}${kp('Facturas por registrar en compras', s(sin), pl(sin.length, 'pago'), sin.length ? 'amb' : '')}${kp('A cuentas contables', s(cta), 'Impuestos, anticipos, gastos y comisiones')}${kp('Total de la boleta', s(fs), `${pl(x.grupos.length, 'beneficiario')}${x.isoCta !== 'GTQ' ? ` · T.C. ${x.tc.toFixed(5)}` : ''}`)}
        <p>${x.hecha ? (apl === fac.length ? `${ico('ti-circle-check')} Valores ya aplicados en cuentas por pagar.` : `${ico('ti-alert-triangle')} ${fac.length - apl} factura(s) sin aplicar todavía.`) : `${ico('ti-clock')} Así quedarán las cuentas por pagar cuando se contabilice la boleta.`}</p></div>
      <div class="bbp-tw bbp-llena" data-pag="cxp"><table class="bbp-t bbp-cxp"><thead><tr><th>Proveedor y factura</th><th>Fecha</th><th class="num">Valor de la factura</th><th class="num">Pagado antes</th><th class="num">Saldo antes</th><th class="num">Este pago</th><th class="num">Saldo después</th><th>Situación</th></tr></thead><tbody>
      ${x.grupos.map((g) => { const f1 = g.filas.filter((y) => y.tipo === 'FAC' && y.sim === 'Q'), a = q2(g.otros + s(f1, 'antes')), d = q2(g.otros + s(f1, 'desp'));
        return `<tr data-grupo class="bbp-gr"><td colspan="${g.prov ? 4 : 5}"><b>${esc(g.nombre)}</b>${g.prov ? ` <button type="button" class="rp-enlace" data-ecp="${g.i}">${ico('ti-report-money')} Estado de cuenta</button>` : ''}</td>${g.prov ? `<td class="num" data-c="Saldo del proveedor antes">${m2(a)}</td>` : ''}<td class="num" data-c="Pagado con la boleta">${esc(sim)} ${m2(s(g.filas))}</td><td class="num" data-c="Saldo del proveedor después">${g.prov ? m2(d) : ''}</td><td>${g.prov ? '<small>Saldo total del proveedor</small>' : ''}</td></tr>
        ${g.filas.map((y) => (y.tipo === 'FAC' ? `<tr><td class="notranslate bbp-san"><b${window.DETALLE.attr(window.DETALLE.doc.compra(y.id))}>${esc(y.doc)}</b></td><td data-c="Fecha">${fmt.fechaDia(y.fecha)}</td><td class="num" data-c="Valor de la factura">${esc(y.sim)} ${m2(y.total)}</td><td class="num" data-c="Pagado antes">${m2(y.previo)}</td><td class="num" data-c="Saldo antes">${m2(y.antes)}</td><td class="num" data-c="Este pago"><b>${m2(y.val)}</b>${y.otra ? `<small>${esc(sim)} ${m2(y.pago)}</small>` : ''}</td><td class="num" data-c="Saldo después"><b>${m2(y.desp)}</b></td><td data-c="Situación">${sit(y)}</td></tr>`
          : `<tr><td class="bbp-san">${esc(y.doc)}${y.cta ? `<small>${esc(y.cta)}</small>` : ''}</td><td></td><td></td><td></td><td></td><td class="num" data-c="Este pago"><b>${esc(sim)} ${m2(y.pago)}</b></td><td></td><td data-c="Situación">${sit(y)}</td></tr>`)).join('')}`; }).join('')}</tbody></table></div>`;
  }

  // ---------- Reversión ----------
  const tAsiento = (ls, alReves) => `<table class="bbp-t bbp-as"><thead><tr><th>Cuenta</th><th>Nombre</th><th>Concepto</th><th class="num">Debe Q</th><th class="num">Haber Q</th></tr></thead><tbody>${ls.map((l) => `<tr><td class="notranslate">${esc(l.cuenta)}</td><td>${esc(l.nombre)}</td><td>${esc(l.concepto || '')}</td><td class="num n">${Number(alReves ? l.haber : l.debe) ? m2(alReves ? l.haber : l.debe) : ''}</td><td class="num n">${Number(alReves ? l.debe : l.haber) ? m2(alReves ? l.debe : l.haber) : ''}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="3">Total</td><td class="num n">${m2(ls.reduce((t, l) => t + Number(l.debe), 0))}</td><td class="num n">${m2(ls.reduce((t, l) => t + Number(l.haber), 0))}</td></tr></tfoot></table>`;
  const tFacturas = (fs, sim) => (fs.length ? `<table class="bbp-t"><thead><tr><th>Proveedor</th><th>Factura</th><th>Fecha</th><th class="num">Pago que se quita ${esc(sim)}</th><th class="num">Saldo con el pago</th><th class="num">Saldo que recupera</th></tr></thead><tbody>${fs.map((f) => `<tr><td>${esc(f.proveedor || '')}${f.codigo ? ` — ${esc(f.codigo)}` : ''}</td><td class="notranslate">${esc(f.documento || '')}</td><td>${f.compra_id ? fmt.fechaDia(f.fecha) : ''}</td><td class="num n">${m2(f.pagado)}</td><td class="num n">${f.compra_id ? m2(f.saldo_con) : ''}</td><td class="num n">${f.compra_id ? `${esc(f.simbolo || 'Q')} ${m2(f.saldo_sin)}` : 'Sin registrar en compras'}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="3">${fs.length} factura${fs.length === 1 ? '' : 's'}</td><td class="num n">${m2(fs.reduce((t, f) => t + Number(f.pagado), 0))}</td><td></td><td></td></tr></tfoot></table>` : '<p class="vacio">La boleta no liquidó facturas.</p>');
  const partidaTxt = (d) => (d.partida ? `${d.partida.mes}-${d.partida.numero} de ${d.partida.anio}` : '—');
  // Lo que se deshace, en cuatro renglones.
  const operaciones = (d, hecho) => [[`Nota de débito ${d.nota.folio}`, `${d.cuenta.simbolo} ${m2(d.nota.valor)} · ${fmt.fechaDia(d.nota.fecha)}`, d.propia ? (hecho ? 'Anulada' : 'Se anula') : 'Ya existía: sigue en bancos, solo se separa de la boleta'], [`Partida contable ${partidaTxt(d)}`, d.partida ? `${d.partida.lineas.length} líneas` : '', !d.partida ? 'No tenía' : d.propia ? (hecho ? 'Anulada' : 'Se anula') : 'Sigue vigente'],
    ['Cuentas por pagar', `${d.facturas.length} factura(s) por ${d.cuenta.simbolo} ${m2(d.facturas.reduce((t, f) => t + Number(f.pagado), 0))}`, !d.facturas.length ? 'Nada que devolver' : d.propia ? (hecho ? 'Recuperaron su saldo' : 'Recuperan su saldo') : 'Siguen aplicadas a la nota'], ['Estado de cuenta del banco', d.banco ? `${fmt.fechaDia(d.banco.fecha)} · doc. ${d.banco.documento || '—'}` : '', !d.banco ? 'No estaba enlazada' : d.propia ? (hecho ? 'La línea quedó pendiente' : 'La línea vuelve a quedar pendiente') : 'Sigue enlazada']];
  const cab = (d) => `<dl class="bbp-ed bbp-ed4">${[['Boleta', `${d.boleta} · lote ${d.lote}`], ['Banco', d.cuenta.banco], ['Cuenta', `${d.cuenta.numero} · ${d.cuenta.nombre || ''}`], ['Valor', `${d.cuenta.simbolo} ${m2(d.nota.valor)}${Number(d.nota.tipo_cambio) !== 1 ? ` · T.C. ${Number(d.nota.tipo_cambio).toFixed(5)}` : ''}`]].map(([t, v]) => `<div><dt>${t}</dt><dd>${esc(v || '—')}</dd></div>`).join('')}</dl>`;
  const tOper = (d, hecho) => `<table class="bbp-t bbp-op"><thead><tr><th>Operación registrada</th><th>Detalle</th><th>Con la reversión</th></tr></thead><tbody>${operaciones(d, hecho).map(([a, b, c]) => `<tr><td><b>${esc(a)}</b></td><td>${esc(b)}</td><td>${esc(c)}</td></tr>`).join('')}</tbody></table>`;
  function modal(titulo, sub, pie, cuerpos) {
    const velo = document.createElement('div'); velo.className = 'modal-velo bbp-velo'; let pal = cuerpos[0][0];
    velo.innerHTML = `<section class="modal bbp-vent bbp-alta" role="dialog" aria-modal="true" aria-label="${esc(titulo)}"><header class="modal-cab"><div class="modal-titulo"><h2>${esc(titulo)}</h2><small>${esc(sub)}</small></div><button type="button" class="icono-boton" data-v="cerrar" aria-label="Cerrar">${ico('ti-x')}</button></header>
      <div class="bbp-vc"><div class="bbp-pal"><div class="rp-pestanas" role="tablist">${cuerpos.map(([k, i, t]) => `<button type="button" role="tab" data-mp="${k}">${ico(i)} ${t}</button>`).join('')}</div><span class="bbp-pgr" data-pager="modal"></span></div><div class="bbp-pc"></div></div><footer class="bbp-pie">${pie}</footer></section>`;
    document.body.appendChild(velo); const pc = velo.querySelector('.bbp-pc');
    const pinta = () => { velo.querySelectorAll('[data-mp]').forEach((b) => { b.classList.toggle('activa', b.dataset.mp === pal); b.setAttribute('aria-selected', b.dataset.mp === pal); }); pc.innerHTML = cuerpos.find((c) => c[0] === pal)[3](); paginar(velo); };
    const fin = () => { document.removeEventListener('keydown', tecla, true); velo.remove(); }, tecla = (e) => { if (e.key === 'Escape' && !document.querySelector('.dt-velo')) { e.stopPropagation(); fin(); } }; document.addEventListener('keydown', tecla, true);
    velo.addEventListener('click', (e) => { const p = e.target.closest('[data-mp]'); if (p) { pal = p.dataset.mp; return pinta(); } if (e.target === velo || e.target.closest('[data-v="cerrar"]')) fin(); });
    vigilar(velo, () => velo); pinta(); return { velo, fin };
  }
  const llena = (h) => `<div class="bbp-tw bbp-llena" data-pag="modal">${h}</div>`;
  const caras = (d, hecho, resumen) => [['res', 'ti-list-check', 'Operaciones', () => `${cab(d)}${resumen()}<div class="bbp-tw">${tOper(d, hecho)}</div>`], ['fac', 'ti-file-dollar', 'Cuentas por pagar', () => llena(tFacturas(d.facturas, d.cuenta.simbolo))],
    ...(d.partida ? [['par', 'ti-book-2', 'Partida', () => `${d.propia ? '<p class="bbp-nota">Asiento de la partida que se anula. Al anularse, sus valores dejan de sumar en los saldos contables.</p>' : ''}${llena(tAsiento(d.partida.lineas))}`]] : [])];
  // Antes de reversar: todo lo que registró la boleta. listo(data) se llama al terminar.
  async function reversar(sb, r, listo, errorDe) {
    const { data: d, error } = await sb.rpc('banco_boleta_rastro', { p_boleta: r.id }); if (error) return window.FIN.aviso(errorDe(error)); if (d.impide) return window.FIN.aviso(d.impide);
    let motivo = '';
    const { velo, fin } = modal(`Reversar la boleta · lote ${d.lote}`, 'Se deshacen todas sus operaciones; después puedes corregirla y volver a aplicarla.', `<label class="bbp-mot"><span>Motivo de la reversión</span><input type="text" maxlength="300" name="motivo" placeholder="Por qué se reversa"></label><button type="button" class="boton secundario-sm" data-v="cerrar">Cancelar</button><button type="button" class="boton primario-sm" data-v="si" disabled>${ico('ti-arrow-back-up')} Reversar todo</button>`,
      caras(d, false, () => '<p class="bbp-nota">La boleta y su documento no se borran: vuelven al paso «Registrada».</p>'));
    const b = velo.querySelector('[data-v="si"]'), i = velo.querySelector('[name="motivo"]'); i.focus(); i.addEventListener('input', () => { motivo = i.value.trim(); b.disabled = !motivo; });
    b.addEventListener('click', async () => { b.disabled = true; const x = await sb.rpc('banco_boleta_reversar', { p_boleta: r.id, p_motivo: motivo }); if (x.error) { b.disabled = false; return window.FIN.aviso(errorDe(x.error)); } fin(); await listo(x.data); });
  }
  // El documento de una reversión ya hecha.
  function documento(v, nota) {
    const d = v.datos, re = v.reaplicada_en ? `Vuelta a aplicar el ${fmt.fechaHora(v.reaplicada_en)} por ${v.reaplicada_por || ''}${nota ? ` con la nota de débito ${nota}` : ''}.` : 'La boleta todavía no se ha vuelto a aplicar.';
    const datos = () => `<dl class="bbp-ed bbp-ed4">${[['Reversada', fmt.fechaHora(v.reversada_en)], ['Por', v.usuario], ['Contabilizada antes', d.nota.en ? `${fmt.fechaHora(d.nota.en)} · ${d.nota.usuario || ''}` : '—'], ['Después', re]].map(([t, x]) => `<div><dt>${t}</dt><dd>${esc(x || '—')}</dd></div>`).join('')}<div class="bbp-w4"><dt>Motivo</dt><dd>${esc(v.motivo)}</dd></div></dl>`;
    const { velo } = modal(`Documento de reversión No. ${v.numero}`, `Boleta ${d.boleta} · lote ${d.lote} · ${fmt.fechaHora(v.reversada_en)}`, `<span class="bec-esp"></span><button type="button" class="boton secundario-sm" data-v="cerrar">Cerrar</button><button type="button" class="boton primario-sm" data-v="pdf">${ico('ti-printer')} Imprimir o PDF</button>`, caras(d, true, datos));
    velo.querySelector('[data-v="pdf"]').addEventListener('click', () => window.CRE.imprimir(`reversion_boleta_${v.numero}`, `<h1>Documento de Reversión No. ${v.numero}</h1><h2>Boleta de pago ${d.boleta} · Lote: ${esc(d.lote)} · Fecha de la reversión: ${fmt.fechaHora(v.reversada_en)}</h2>
      <div class="cab"><div><b>Banco</b>${esc(d.cuenta.banco || '')}</div><div><b>Cuenta</b>${esc(d.cuenta.numero)} · ${esc(d.cuenta.nombre || '')}</div><div><b>Valor</b>${esc(d.cuenta.simbolo)} ${m2(d.nota.valor)}${Number(d.nota.tipo_cambio) !== 1 ? ` · T.C. ${Number(d.nota.tipo_cambio).toFixed(5)}` : ''}</div><div><b>Reversada por</b>${esc(v.usuario || '')}</div></div><p><b>Motivo:</b> ${esc(v.motivo)}</p><p>${esc(re)}</p>
      <h3>Operaciones reversadas</h3>${tOper(d, true)}<h3>Facturas que ${d.propia ? 'recuperaron su saldo' : 'siguen aplicadas a la nota'}</h3>${tFacturas(d.facturas, d.cuenta.simbolo)}${d.partida ? `<h3>Partida ${partidaTxt(d)} ${d.propia ? '(anulada)' : '(sigue vigente)'}</h3>${tAsiento(d.partida.lineas)}` : ''}<div class="firmas"><div>Reversó: ${esc(v.usuario || '')}</div><div>Revisó</div><div>Autorizó</div></div>`, { locId: v.localidad_id, orgId: v.organizacion_id }));
  }
  async function leerRev(sb, id) {
    const { data, error } = await sb.from('banco_boleta_reversiones').select('*').eq('boleta_id', id).order('id', { ascending: false }); if (error || !data?.length) return [];
    const ms = data.map((x) => x.reaplicada_movimiento_id).filter(Boolean), { data: ns } = ms.length ? await sb.from('movimientos_bancarios').select('id, folio').in('id', ms) : { data: [] };
    return data.map((x) => ({ ...x, nota: (ns || []).find((n) => n.id === x.reaplicada_movimiento_id)?.folio }));
  }
  const vistaRev = (xs) => (!xs?.length ? '<p class="vacio">La boleta no se ha reversado.</p>' : `<div class="bbp-tw bbp-llena" data-pag="rev"><table class="bbp-t"><thead><tr><th>No.</th><th>Reversada</th><th>Motivo</th><th>Nota de débito</th><th>Partida</th><th class="num">Valor</th><th class="num">Facturas</th><th>Vuelta a aplicar</th><th>Documento</th></tr></thead><tbody>${xs.map((v) => `<tr><td data-c="No."><b>${v.numero}</b></td><td data-c="Reversada">${fmt.fechaHora(v.reversada_en)}<small>${esc(v.usuario || '')}</small></td><td data-c="Motivo">${esc(v.motivo)}</td><td data-c="Nota de débito">${v.datos.nota.folio}<small>${v.nota_anulada ? 'Anulada' : 'Separada'}</small></td><td data-c="Partida">${partidaTxt(v.datos)}</td><td class="num" data-c="Valor">${esc(v.datos.cuenta.simbolo)} ${m2(v.datos.nota.valor)}</td><td class="num" data-c="Facturas">${v.datos.facturas.length}</td><td data-c="Vuelta a aplicar">${v.reaplicada_en ? `${fmt.fechaHora(v.reaplicada_en)}<small>${esc(v.reaplicada_por || '')}${v.nota ? ` · nota ${v.nota}` : ''}</small>` : chip('amb', 'Pendiente')}</td><td><button type="button" class="boton secundario-sm" data-rdoc="${v.id}">${ico('ti-file-text')} Ver documento</button></td></tr>`).join('')}</tbody></table></div>`);

  window.BOLETA_VISTA = { paginar, vigilar, barra, aplica, leerCxp, vistaCxp, reversar, documento, leerRev, vistaRev };
})();
