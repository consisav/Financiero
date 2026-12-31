// Boletas de pago · aplicación en cuentas por pagar y en banco (script 698):
//   · Cuentas por pagar: cómo quedó cada factura con la boleta (saldo antes, este pago y saldo después), de todos los proveedores o
//     de uno, con sus demás facturas pendientes.
//   · Aplicación en banco: la nota de débito, la línea del estado de cuenta, la conciliación y el cierre. Es el paso que termina la
//     boleta: al aplicarla queda conciliada con la fecha del banco y se cierra sola.
//   · filasDe y bancoDe: los mismos datos para el reporte de boletas.
(function () {
  const { esc } = window.UI, { fmt } = window.BANCOS, V = window.BOLETA_VISTA;
  const q2 = (n) => Math.round((Number(n) || 0) * 100) / 100, m2 = (n) => fmt.monto(n), ico = (i) => `<i class="ti ${i}" aria-hidden="true"></i>`, sum = (ys, f) => q2(ys.reduce((t, y) => t + (Number(f(y)) || 0), 0));
  const chip = (c, t, i = '') => `<span class="bec-chip ${c}">${i ? `${ico(i)} ` : ''}${t}</span>`, pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;

  // ---------- Lectura ----------
  // Pagos y facturas de varias boletas a la vez: Map(boleta_id → filas).
  async function filasDe(sb, ids) {
    const m = new Map(ids.map((i) => [i, []]));
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await window.UI.todo(sb.rpc('banco_boleta_aplicaciones', { p_boletas: ids.slice(i, i + 100) }).order('boleta_id').order('linea').order('orden')); if (error) throw error;
      (data || []).forEach((x) => m.get(x.boleta_id)?.push(x));
    }
    return m;
  }
  const COLS = 'id, serie, documento, fecha_documento, proveedor_id, proveedor_codigo, neto, pagado, pendiente, moneda_id, tipo_cambio, valor_total', docTxt = (c) => [c.serie, c.documento].filter(Boolean).join('-');
  async function leerCxp(sb, r) {
    const op = r.lineas.filter((l) => l.operada), hecha = !!r.nota_folio, ids = [...new Set(op.flatMap((l) => l.facturas.map((x) => x.compra_id)).filter(Boolean))], ps = [...new Set(op.map((l) => l.prov).filter(Boolean))];
    // Ya contabilizada: lo que quedó registrado. Todavía no: cómo quedará.
    const [cs, ap, pe, pv, ms] = await Promise.all([!hecha && ids.length ? sb.from('compras_saldo').select(COLS).in('id', ids) : { data: [] }, hecha ? filasDe(sb, [r.id]) : null,
      ps.length ? window.UI.todo(sb.from('compras_saldo').select('id, serie, documento, fecha_documento, proveedor_id, neto, pendiente, moneda_id').eq('localidad_id', r.localidad_id).eq('estado', 'ACTIVA').gt('pendiente', 0).in('proveedor_id', ps).order('id')) : { data: [] },
      ps.length ? sb.from('proveedores').select('id, codigo, nombre_comercial, nombre_fiscal').in('id', ps) : { data: [] }, sb.from('monedas').select('id, simbolo, iso')]);
    const mal = [cs, pe, pv, ms].find((x) => x.error); if (mal) throw mal.error;
    const mon = (id) => (ms.data || []).find((m) => m.id === id) || {}, isoCta = r.cta?.iso || 'GTQ', tc = Number(r.tipo_cambio) || 1, grupos = new Map(), apl = ap?.get(r.id) || [];
    op.forEach((l) => {
      const p = (pv.data || []).find((x) => x.id === l.prov), k = l.prov ? `P${l.prov}` : `L${l.linea || op.indexOf(l)}`;
      if (!grupos.has(k)) grupos.set(k, { prov: l.prov, i: r.lineas.indexOf(l), nombre: p ? `${p.nombre_comercial || p.nombre_fiscal} — ${p.codigo}` : l.empTxt || l.provTxt || l.nombre || 'Sin proveedor', filas: [] });
      const g = grupos.get(k);
      if (hecha) {
        apl.filter((x) => x.linea === l.linea).forEach((x) => g.filas.push(x.tipo === 'FAC' ? { tipo: 'FAC', id: x.compra_id, doc: x.documento, fecha: x.fecha, sim: x.simbolo || 'Q', total: q2(x.valor_factura), previo: q2(x.valor_factura - x.antes), antes: q2(x.antes), val: q2(x.aplicado), desp: q2(x.despues), pago: q2(x.pago), ya: x.ya, ant: x.anterior, otra: x.otra_moneda }
          : { tipo: x.tipo, doc: x.documento, cta: x.tipo === 'CTA' ? l.ctaTxt || x.contable || '' : '', ...(l.esEmp ? { doc: l.planTxt || 'Nómina' } : {}), pago: q2(x.pago) }));
        return;
      }
      let resta = q2(l.monto);
      l.facturas.filter((x) => q2(x.abono) > 0).forEach((x) => {
        resta = q2(resta - q2(x.abono)); const c = (cs.data || []).find((y) => y.id === x.compra_id); if (!c) { g.filas.push({ tipo: 'SIN', doc: x.numero || 'Sin factura', pago: q2(x.abono) }); return; }
        const m = mon(c.moneda_id), antes = q2(c.pendiente), val = m.iso === isoCta ? q2(x.abono) : isoCta === 'GTQ' ? q2(x.abono / (Number(c.tipo_cambio) || 1)) : Number(x.aplicado) || V.aplica(antes, q2(x.abono), tc);
        g.filas.push({ tipo: 'FAC', id: c.id, doc: docTxt(c), fecha: c.fecha_documento, sim: m.simbolo || 'Q', total: q2(c.neto), previo: q2(q2(c.neto) - antes), antes, val, desp: q2(antes - val), pago: q2(x.abono), ya: false, otra: m.iso !== isoCta });
      });
      if (l.cuenta_id && resta > 0) g.filas.push({ tipo: 'CTA', doc: l.esEmp ? l.planTxt : l.tipo === 'COMISION' ? 'Comisión del banco' : l.tipo === 'IMPUESTO' ? 'Impuesto' : 'Sin factura', cta: l.ctaTxt || '', pago: resta });
      else if (!l.facturas.length) g.filas.push({ tipo: 'SIN', doc: 'Sin factura', pago: q2(l.monto) });
    });
    const pagadas = new Set([...grupos.values()].flatMap((g) => g.filas.map((y) => y.id)).filter(Boolean));
    grupos.forEach((g) => { g.pend = (pe.data || []).filter((c) => g.prov && c.proveedor_id === g.prov && !pagadas.has(c.id)).map((c) => ({ id: c.id, doc: docTxt(c), fecha: c.fecha_documento, sim: mon(c.moneda_id).simbolo || 'Q', q: mon(c.moneda_id).iso === 'GTQ', total: q2(c.neto), saldo: q2(c.pendiente) })).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha))); });
    vistas.n += 1;
    return { k: vistas.n, grupos: [...grupos.values()], hecha, tc: isoCta === 'GTQ' ? 1 : tc, simCta: r.cta?.simbolo || 'Q', isoCta, sel: '', nota: r.nota_folio, cuando: r.aplicada_en };
  }

  // ---------- Paleta «Aplicación a cuentas por pagar» ----------
  const vistas = { n: 0, m: new Map() };
  const sit = (y) => (y.tipo === 'SIN' ? chip('amb', y.doc === 'Sin factura' ? 'Sin factura' : 'Por registrar en compras') : y.tipo === 'CTA' ? chip('gr', 'A cuenta contable') : !y.ya ? chip('az', y.desp <= 0 ? 'Quedará liquidada' : 'Quedará con saldo')
    : `${y.desp <= 0 ? chip('ok', 'Liquidada', 'ti-circle-check') : chip('amb', 'Abono parcial')}${y.ant ? '<small>Aplicada en el sistema anterior</small>' : ''}`);
  // Saldo del proveedor en quetzales antes y después de la boleta; lo pagado de facturas sin registrar queda a favor.
  function saldos(g, tc) {
    const f = g.filas.filter((y) => y.tipo === 'FAC' && y.sim === 'Q'), o = sum(g.pend.filter((c) => c.q), (c) => c.saldo), s = q2(sum(g.filas.filter((y) => y.tipo === 'SIN'), (y) => y.pago) * tc);
    return { antes: q2(o + sum(f, (y) => y.antes)), sin: s, desp: q2(o + sum(f, (y) => y.desp) - s) };
  }
  function vistaCxp(x) {
    if (!x) return '<p class="vacio">Leyendo las cuentas por pagar…</p>'; if (x.error) return `<p class="vacio">${esc(x.error)}</p>`;
    vistas.m.set(x.k, x); if (vistas.m.size > 12) vistas.m.delete(vistas.m.keys().next().value);
    const ps = x.grupos.filter((g) => g.prov), g1 = x.sel !== '' ? x.grupos[x.sel] : null, sim = x.simCta, fs = (g1 ? [g1] : x.grupos).flatMap((g) => g.filas), fac = fs.filter((y) => y.tipo === 'FAC'), sin = fs.filter((y) => y.tipo === 'SIN'), cta = fs.filter((y) => y.tipo === 'CTA'), pago = (ys) => sum(ys, (y) => y.pago);
    const kp = (t, v, n, c = '') => `<div class="${c}"><small>${t}</small><b>${v}</b><small>${n}</small></div>`, liq = fac.filter((y) => y.desp <= 0).length, falta = fac.filter((y) => !y.ya).length;
    const fila = (y) => (y.tipo === 'FAC' ? `<tr><td class="notranslate bbp-san"><b${window.DETALLE.attr(window.DETALLE.doc.compra(y.id))}>${esc(y.doc)}</b></td><td data-c="Fecha">${fmt.fechaDia(y.fecha)}</td><td class="num" data-c="Valor de la factura">${esc(y.sim)} ${m2(y.total)}</td><td class="num" data-c="Pagado antes">${m2(y.previo)}</td><td class="num" data-c="Saldo antes">${m2(y.antes)}</td><td class="num" data-c="Este pago"><b>${m2(y.val)}</b>${y.otra ? `<small>${esc(sim)} ${m2(y.pago)}</small>` : ''}</td><td class="num" data-c="Saldo después"><b>${m2(y.desp)}</b></td><td data-c="Situación">${sit(y)}</td></tr>`
      : `<tr><td class="bbp-san">${esc(y.doc)}${y.cta ? `<small>${esc(y.cta)}</small>` : ''}</td><td></td><td></td><td></td><td></td><td class="num" data-c="Este pago"><b>${esc(sim)} ${m2(y.pago)}</b></td><td></td><td data-c="Situación">${sit(y)}</td></tr>`);
    const barra = ps.length ? `<div class="bbp-ps"><label><span>${ico('ti-building-store')} Proveedor</span><select data-bprov="${x.k}" aria-label="Proveedor"><option value="">Todos los de la boleta (${ps.length})</option>${x.grupos.map((g, i) => (g.prov ? `<option value="${i}" ${String(x.sel) === String(i) ? 'selected' : ''}>${esc(g.nombre)}</option>` : '')).join('')}</select></label>${g1 ? `<button type="button" class="boton secundario-sm" data-ecp="${g1.i}">${ico('ti-report-money')} Estado de cuenta</button>` : ''}
      <span class="bbp-psn">${!x.hecha ? `${ico('ti-clock')} Así quedarán las cuentas por pagar cuando se contabilice la boleta.` : falta ? `${ico('ti-alert-triangle')} ${pl(falta, 'factura', 'facturas')} sin aplicar todavía.` : `${ico('ti-circle-check')} Aplicado con la nota de débito ${x.nota}${x.cuando ? ` · ${fmt.fechaHora(x.cuando)}` : ''}`}</span></div>` : '';
    const cab = `<thead><tr><th>${g1 ? 'Factura' : 'Proveedor y factura'}</th><th>Fecha</th><th class="num">Valor de la factura</th><th class="num">Pagado antes</th><th class="num">Saldo antes</th><th class="num">Este pago</th><th class="num">Saldo después</th><th>Situación</th></tr></thead>`;
    if (g1) {
      const s = saldos(g1, x.tc), gr = (t, n) => `<tr data-grupo class="bbp-gr"><td colspan="8"><b>${t}</b> <small>${n}</small></td></tr>`;
      return `${barra}<div class="bbp-kpi bbp-kpi4">${kp('Saldo del proveedor antes', `Q ${m2(s.antes)}`, pl(g1.pend.length + fac.length, 'factura pendiente', 'facturas pendientes'))}${kp('Pagado con esta boleta', `${esc(sim)} ${m2(pago(g1.filas))}`, `${pl(liq, x.hecha ? 'factura liquidada' : 'factura por liquidar', x.hecha ? 'facturas liquidadas' : 'facturas por liquidar')}${fac.length - liq ? ` · ${pl(fac.length - liq, 'abono parcial', 'abonos parciales')}` : ''}`, 'ok')}
        ${kp('Por registrar en compras', `${esc(sim)} ${m2(pago(sin))}`, sin.length ? 'Queda a favor hasta registrar la factura' : 'Nada pendiente', sin.length ? 'amb' : '')}${kp('Saldo del proveedor después', `Q ${m2(s.desp)}`, s.desp < 0 ? 'A favor de la empresa' : g1.pend.length ? pl(g1.pend.length, 'factura por pagar', 'facturas por pagar') : 'Sin otras facturas por pagar')}</div>
        <div class="bbp-tw bbp-llena" data-pag="cxp"><table class="bbp-t bbp-cxp">${cab}<tbody>${gr('Facturas que paga esta boleta', `${esc(sim)} ${m2(pago(g1.filas))}`)}${g1.filas.map(fila).join('')}
        ${g1.pend.length ? `${gr('Otras facturas pendientes del proveedor', `Q ${m2(sum(g1.pend.filter((c) => c.q), (c) => c.saldo))}`)}${g1.pend.map((c) => `<tr><td class="notranslate bbp-san"><b${window.DETALLE.attr(window.DETALLE.doc.compra(c.id))}>${esc(c.doc)}</b></td><td data-c="Fecha">${fmt.fechaDia(c.fecha)}</td><td class="num" data-c="Valor de la factura">${esc(c.sim)} ${m2(c.total)}</td><td class="num" data-c="Pagado antes">${m2(q2(c.total - c.saldo))}</td><td class="num" data-c="Saldo antes">${m2(c.saldo)}</td><td></td><td class="num" data-c="Saldo después"><b>${m2(c.saldo)}</b></td><td data-c="Situación">${chip('gr', 'Pendiente de pago')}</td></tr>`).join('')}` : ''}</tbody></table></div>`;
    }
    return `${barra}<div class="bbp-kpi bbp-kpi4">${kp('Aplicado a facturas', `${esc(sim)} ${m2(pago(fac))}`, `${pl(fac.length, 'factura', 'facturas')} · ${pl(liq, x.hecha ? 'liquidada' : 'por liquidar', x.hecha ? 'liquidadas' : 'por liquidar')}`, 'ok')}${kp('Facturas por registrar en compras', `${esc(sim)} ${m2(pago(sin))}`, pl(sin.length, 'pago', 'pagos'), sin.length ? 'amb' : '')}
        ${kp('A cuentas contables', `${esc(sim)} ${m2(pago(cta))}`, 'Impuestos, anticipos, gastos y comisiones')}${kp('Total de la boleta', `${esc(sim)} ${m2(pago(fs))}`, `${pl(x.grupos.length, 'beneficiario', 'beneficiarios')}${x.isoCta !== 'GTQ' ? ` · T.C. ${x.tc.toFixed(5)}` : ''}`)}</div>
      <div class="bbp-tw bbp-llena" data-pag="cxp"><table class="bbp-t bbp-cxp">${cab}<tbody>
      ${x.grupos.map((g, i) => { const s = saldos(g, x.tc);
        return `<tr data-grupo class="bbp-gr"><td colspan="${g.prov ? 4 : 5}"><b>${esc(g.nombre)}</b>${g.prov ? ` <button type="button" class="rp-enlace" data-bprovi="${x.k}|${i}">${ico('ti-zoom-in')} Ver el proveedor</button>` : ''}</td>${g.prov ? `<td class="num" data-c="Saldo del proveedor antes">${m2(s.antes)}</td>` : ''}<td class="num" data-c="Pagado con la boleta">${esc(sim)} ${m2(pago(g.filas))}</td><td class="num" data-c="Saldo del proveedor después">${g.prov ? m2(s.desp) : ''}</td><td>${g.prov ? '<small>Saldo total del proveedor</small>' : ''}</td></tr>${g.filas.map(fila).join('')}`; }).join('')}</tbody></table></div>`;
  }
  function elegirProv(el, k, v) { const x = vistas.m.get(Number(k)), pc = el.closest('.bbp-pc'); if (!x || !pc) return; x.sel = v === '' ? '' : Number(v); pc.innerHTML = vistaCxp(x); V.paginar(pc.parentElement); pc.querySelector('[data-bprov]')?.focus(); }
  document.addEventListener('change', (e) => { const s = e.target.closest?.('[data-bprov]'); if (s) elegirProv(s, s.dataset.bprov, s.value); });
  document.addEventListener('click', (e) => { const b = e.target.closest?.('[data-bprovi]'); if (b) { const [k, i] = b.dataset.bprovi.split('|'); elegirProv(b, k, i); } });

  // ---------- Paleta «Aplicación en banco» ----------
  // Dinero recibido: la línea del banco es un abono y la nota es de crédito.
  const credito = (b) => b?.datos?.naturaleza === 'CREDITO';
  // Nota, línea del estado de cuenta y conciliación de varias boletas: Map(boleta_id → { nota, ec, con, cargado }).
  async function bancoDe(sb, bs) {
    const unicos = (f) => [...new Set(bs.map(f).filter(Boolean))], movs = unicos((b) => b.movimiento_id), ids = unicos((b) => b.boleta_id || b.id), cts = unicos((b) => b.cuenta_bancaria_id), notas = [], ecs = [], cons = [], est = [];
    const partes = (xs) => Array.from({ length: Math.ceil(xs.length / 200) }, (_, i) => xs.slice(i * 200, i * 200 + 200)), junta = async (destino, q) => { const { data, error } = await q; if (error) throw error; destino.push(...(data || [])); };
    const COLE = 'id, estado_cuenta_id, linea, fecha, documento, descripcion, debito, credito, estado, movimiento_id, boleta_id, banco_estados_cuenta(anio, mes, archivo, estado, aplicado_por, aplicado_en)';
    await Promise.all([...partes(movs).map((xs) => junta(notas, sb.from('movimientos_bancarios').select('id, folio, numero_documento, fecha, valor_cuenta, conciliado, fecha_conciliado').in('id', xs))),
      ...partes(movs).map((xs) => junta(ecs, sb.from('banco_ec_lineas').select(COLE).in('movimiento_id', xs))), ...partes(ids).map((xs) => junta(ecs, sb.from('banco_ec_lineas').select(COLE).in('boleta_id', xs))),
      cts.length ? junta(cons, window.UI.todo(sb.from('conciliaciones').select('id, cuenta_bancaria_id, anio, mes, estado, cerrada_por, fecha_cierre').in('cuenta_bancaria_id', cts).order('id'))) : null, cts.length ? junta(est, window.UI.todo(sb.from('banco_estados_cuenta').select('id, cuenta_bancaria_id, anio, mes, estado').in('cuenta_bancaria_id', cts).order('id'))) : null]);
    return new Map(bs.map((b) => {
      const id = b.boleta_id || b.id, nota = notas.find((n) => n.id === b.movimiento_id) || null, ec0 = (nota && ecs.find((l) => l.movimiento_id === nota.id)) || ecs.find((l) => l.boleta_id === id && !l.movimiento_id) || null, ec = ec0 && credito(b) ? { ...ec0, debito: ec0.credito } : ec0;
      const f = String(nota?.fecha_conciliado || ec?.fecha || b.fecha || ''), del = (x) => x.cuenta_bancaria_id === b.cuenta_bancaria_id && x.anio === Number(f.slice(0, 4)) && x.mes === Number(f.slice(5, 7));
      return [id, { nota, ec, con: cons.find(del) || null, cargado: est.find(del) || null }];
    }));
  }
  const leerBanco = async (sb, r) => (await bancoDe(sb, [r])).get(r.id);
  // Lo que falta o sobra contra lo que debitó el banco; sin datos del banco, null.
  const difDe = (b, x) => (x?.ec ? q2(b.valor - x.ec.debito) : x?.nota ? q2(b.valor - x.nota.valor_cuenta) : null), mesTxt = (a, m) => `${String(m).padStart(2, '0')}/${a}`;
  function vistaBanco(r, x, ed) {
    if (!x) return '<p class="vacio">Leyendo la aplicación en banco…</p>'; if (x.error) return `<p class="vacio">${esc(x.error)}</p>`;
    const sim = r.cta?.simbolo || 'Q', { nota: n, ec, con, cargado } = x, dif = difDe(r, x), co = !!n?.conciliado, ce = !!r.cerrada_en, sin = r.aplicada_en ? 0 : Number(r.sin_liquidar) || 0, noApl = !!n && !r.aplicada_en, falta = sin ? `liquidar ${pl(sin, 'factura', 'facturas')} por registrar en compras` : 'liquidar sus facturas en la nota de débito', v = (y) => `${esc(sim)} ${m2(y)}`, ec1 = ec?.banco_estados_cuenta, fc = String(n?.fecha_conciliado || n?.fecha || '');
    const kp = (t, b, s, c = '') => `<div class="${c}"><small>${t}</small><b>${b}</b><small>${s}</small></div>`, pend = (t) => chip('amb', t, 'ti-clock'), ok = (t) => chip('ok', t, 'ti-circle-check');
    const F = [['ti-receipt-2', 'Boleta del banco', `Lote <span class="notranslate">${esc(r.lote || '—')}</span>`, r.fecha, r.valor, ok('Registrada'), r.creado_en, r.usuario],
      ['ti-file-dollar', credito(r) ? 'Nota de crédito' : 'Nota de débito', n ? `<b${window.DETALLE.attr(window.DETALLE.doc.banco(n.id))}>${n.folio}</b><small>Documento ${esc(n.numero_documento || '—')}</small>` : 'Todavía no se contabiliza', n?.fecha, n?.valor_cuenta, n ? ok('Contabilizada') : pend('Pendiente'), r.contabilizada_en, r.contabilizada_por],
      ['ti-building-bank', 'Estado de cuenta del banco', ec ? `Documento <span class="notranslate">${esc(ec.documento || '—')}</span><small>${esc(ec.descripcion || '')}</small>` : cargado ? `${credito(r) ? 'El abono' : 'El débito'} no aparece en el estado de cuenta de ${mesTxt(cargado.anio, cargado.mes)}` : 'El estado de cuenta del mes no está cargado', ec?.fecha, ec?.debito, ec ? (ec.movimiento_id ? ok('Enlazada') : pend('Por enlazar')) : chip('gr', 'Sin línea del banco'), ec1?.aplicado_en, ec1 ? ec1.aplicado_por || `Estado de cuenta ${mesTxt(ec1.anio, ec1.mes)}` : ''],
      ['ti-scale', 'Conciliación bancaria', co ? `Conciliación de ${mesTxt(fc.slice(0, 4), Number(fc.slice(5, 7)))}${con ? `<small>${con.estado === 'CERRADA' ? `Cerrada por ${esc(con.cerrada_por || '')}` : 'Abierta'}</small>` : ''}` : n ? 'La nota está en circulación' : '—', n?.fecha_conciliado, co ? n.valor_cuenta : null, co ? ok('Conciliada') : pend('Pendiente'), null, ''],
      ['ti-lock', 'Cierre de la boleta', ce ? (r.cerrada_auto ? 'Cerrada con la aplicación en banco' : 'Cerrada a mano') : !n ? 'Falta contabilizarla' : !co ? 'Falta la aplicación en banco' : noApl ? `Falta ${falta}` : 'Lista para cerrarse', r.cerrada_en, null, ce ? ok('Cerrada') : pend('Pendiente'), r.cerrada_en, r.cerrada_por]];
    let accion = '';
    if (r.estado === 'ANULADA') accion = '';
    else if (!n) accion = `<p>${ico('ti-info-circle')} Contabiliza la boleta para poder aplicarla en banco.</p>`;
    else if (co) accion = `<p>${ico(ce ? 'ti-circle-check' : 'ti-info-circle')} ${ce ? 'Proceso terminado: el pago ya salió del banco y la boleta está cerrada.' : noApl ? 'Ya está aplicada en banco; se cierra sola al liquidar las facturas que faltan.' : 'Ya está aplicada en banco.'}</p>${ed && !ce && !noApl ? `<button type="button" class="boton primario-sm" data-bac="cerrar">${ico('ti-lock')} Cerrar la boleta</button>` : ''}${ed && ec1?.estado !== 'APLICADO' && con?.estado !== 'CERRADA' ? `<button type="button" class="boton secundario-sm rp-peligro" data-bac="quitar">${ico('ti-arrow-back-up')} Quitar la aplicación</button>` : ''}`;
    else if (!ed) accion = `<p>${ico('ti-clock')} Falta aplicarla en banco.</p>`;
    else accion = `<label><span>${ico('ti-calendar-check')} ${credito(r) ? 'Fecha en que el banco lo acreditó' : 'Fecha en que el banco lo debitó'}</span><input type="date" data-bfecha value="${ec?.fecha || r.fecha}" max="${fmt.hoy()}" ${ec ? 'disabled' : ''}></label><button type="button" class="boton primario-sm" data-bac="aplicar">${ico('ti-building-bank')} ${noApl ? 'Aplicar en banco' : 'Aplicar en banco y cerrar'}</button>${noApl ? `<small>Se cierra al ${falta}.</small>` : ''}`;
    return `<div class="bbp-kpi bbp-kpi4">${kp('Valor de la boleta', v(r.valor), fmt.fechaDia(r.fecha))}${kp(credito(r) ? 'Nota de crédito' : 'Nota de débito', n ? v(n.valor_cuenta) : '—', n ? `Folio ${n.folio}` : 'Sin contabilizar')}${kp(credito(r) ? 'Acreditado por el banco' : 'Debitado por el banco', ec ? v(ec.debito) : co ? v(n.valor_cuenta) : '—', ec ? `${fmt.fechaDia(ec.fecha)} · estado de cuenta` : co ? `${fmt.fechaDia(n.fecha_conciliado)} · conciliada` : 'Por confirmar', co ? 'ok' : 'amb')}${kp('Diferencia', dif == null ? '—' : v(dif), dif == null ? 'Sin datos del banco' : dif ? 'Revisa el valor debitado' : ec ? 'Cuadra con el banco' : 'Boleta contra su nota', dif ? 'amb' : dif === 0 ? 'ok' : '')}</div>
      <div class="bbp-bac">${accion}<span class="bec-esp"></span><a class="boton secundario-sm" href="#/caja-bancos/carga-estado-cuenta">${ico('ti-file-import')} Estados de cuenta</a><a class="boton secundario-sm" href="#/caja-bancos/conciliacion-bancaria">${ico('ti-scale')} Conciliación</a></div>
      <div class="bbp-tw bbp-llena" data-pag="banco"><table class="bbp-t bbp-ban"><thead><tr><th>Paso</th><th>Documento</th><th>Fecha</th><th class="num">Valor</th><th>Estado</th><th>Registrado</th></tr></thead><tbody>${F.map(([i, t, d, f, val, s, cu, qu]) => `<tr><td data-c="Paso"><b>${ico(i)} ${t}</b></td><td data-c="Documento">${d}</td><td data-c="Fecha">${f ? fmt.fechaDia(String(f).slice(0, 10)) : ''}</td><td class="num" data-c="Valor">${val != null ? v(val) : ''}</td><td data-c="Estado">${s}</td><td data-c="Registrado">${cu ? fmt.fechaHora(cu) : ''}${qu ? `<small>${esc(qu)}</small>` : ''}</td></tr>`).join('')}</tbody></table></div>`;
  }
  // Botones de la paleta. listo(): vuelve a leer la boleta.
  async function accionBanco(sb, r, b, listo, errorDe) {
    const k = b.dataset.bac, fecha = b.closest('.bbp-bac').querySelector('[data-bfecha]')?.value || null;
    if (k === 'aplicar' && !fecha) return window.FIN.aviso('Escribe la fecha en que el banco debitó el pago.');
    if (k === 'quitar' && !window.confirm(`¿Quitar la aplicación en banco de la boleta ${r.numero}? La nota ${r.nota_folio} vuelve a quedar en circulación${r.cerrada_auto ? ' y la boleta se reabre' : ''}.`)) return;
    b.disabled = true;
    const { data, error } = k === 'cerrar' ? await sb.rpc('banco_boleta_paso', { p_boleta: r.id, p_paso: 'CERRAR' }) : await sb.rpc('banco_boleta_aplicar_banco', { p_boleta: r.id, p_fecha: fecha, p_quitar: k === 'quitar' });
    if (error) { b.disabled = false; return window.FIN.aviso(errorDe(error)); }
    window.FIN.aviso(k === 'cerrar' ? 'Boleta cerrada.' : k === 'quitar' ? `La nota ${data.folio} volvió a quedar en circulación.` : `Boleta aplicada en banco con fecha ${fmt.fechaDia(data.fecha)}${data.enlazada ? ' y enlazada con el estado de cuenta' : ''}.${data.cerrada ? ' El proceso quedó cerrado.' : data.por_liquidar ? ` Se cerrará al liquidar ${pl(data.por_liquidar, 'factura', 'facturas')}.` : ''}`);
    await listo();
  }

  Object.assign(V, { filasDe, leerCxp, vistaCxp, bancoDe, leerBanco, vistaBanco, accionBanco, difDe });
})();
