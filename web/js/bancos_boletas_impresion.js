// Boletas de pago · impresión del reporte (script 701), en dos formatos:
//   · Resumido: una línea por boleta con su valor, su estado, su nota de débito y la fecha de cada paso.
//   · Detallado: cada boleta con sus cuatro partes resaltadas: el detalle de la boleta o de la planilla, la contabilización, la
//     aplicación en banco y la aplicación de la cuenta por pagar.
//   Se imprime siempre: si una parte no se pudo leer, sale el aviso en su lugar y las demás salen completas.
(function () {
  const { esc } = window.UI, { fmt, imprimir } = window.BANCOS, V = window.BOLETA_VISTA;
  const q2 = (n) => Math.round((Number(n) || 0) * 100) / 100, m2 = (n) => fmt.monto(n), f8 = (f) => (f ? fmt.fechaDia(f) : ''), pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;

  // ---------- Contabilización de varias boletas: Map(boleta_id → { titulo, lineas: [{ cuenta, nombre, concepto, debe, haber }], error }) ----------
  async function asientosDe(sb, bs) {
    const m = new Map(), partes = (xs) => Array.from({ length: Math.ceil(xs.length / 100) }, (_, i) => xs.slice(i * 100, i * 100 + 100));
    const lee = async (tabla, campo, cols, ids) => (await Promise.all(partes([...new Set(ids)]).map(async (xs) => { const { data, error } = await window.UI.todo(sb.from(tabla).select(cols).in(campo, xs).order('id')); if (error) throw error; return data || []; }))).flat();
    const conP = bs.filter((b) => b.partida_id), conN = bs.filter((b) => !b.partida_id && b.movimiento_id), sin = bs.filter((b) => !b.partida_id && !b.movimiento_id && b.paso !== 'ANULADA');
    const [ps, ns] = await Promise.all([lee('partida_lineas', 'partida_id', 'id, partida_id, linea, concepto, debe, haber, cuentas(codigo, nombre)', conP.map((b) => b.partida_id)), lee('movimiento_lineas', 'movimiento_id', 'id, movimiento_id, linea, debe, haber, cuentas(codigo, nombre)', conN.map((b) => b.movimiento_id))]);
    const lin = (xs) => xs.map((l) => ({ cuenta: l.cuentas?.codigo, nombre: l.cuentas?.nombre, concepto: l.concepto || '', debe: q2(l.debe), haber: q2(l.haber), linea: l.linea })).sort((a, b) => a.linea - b.linea);
    conP.forEach((b) => m.set(b.boleta_id, { titulo: `Partida ${b.partida_mes}-${b.partida_numero}`, lineas: lin(ps.filter((l) => l.partida_id === b.partida_id)) }));
    conN.forEach((b) => m.set(b.boleta_id, { titulo: 'Asiento de la nota de débito, que ya estaba en bancos', lineas: lin(ns.filter((l) => l.movimiento_id === b.movimiento_id)).sort((a, z) => (z.debe > 0) - (a.debe > 0)) }));
    // Registradas sin contabilizar: el asiento que se va a crear.
    for (const xs of Array.from({ length: Math.ceil(sin.length / 6) }, (_, i) => sin.slice(i * 6, i * 6 + 6))) await Promise.all(xs.map(async (b) => {
      try { const a = await window.BOLETAS.asiento(sb, b.boleta_id); m.set(b.boleta_id, { titulo: 'Asiento propuesto', lineas: (a?.lineas || []).map((l) => ({ ...l, debe: q2(l.debe), haber: q2(l.haber) })), error: a?.error }); } catch (e) { m.set(b.boleta_id, { titulo: 'Asiento propuesto', lineas: [], error: window.BOLETAS.errorDe(e) }); }
    }));
    return m;
  }

  // ---------- Estilos ----------
  // Cada parte lleva su color, su número y una banda; en blanco y negro se distinguen por el número y el borde.
  const CSS = `<style>@page{margin:9mm}@media print{body{margin:0!important}}body{font-size:10.5px}table{margin:0}th,td{padding:3px 5px;font-size:10px;vertical-align:top}th{font-size:9.5px}thead{display:table-header-group}tr{break-inside:avoid}small{color:#555;font-size:9px}td small{display:block}
    .ip-k{display:flex;gap:6px;margin:0 0 10px}.ip-k div{flex:1;border:1px solid #b9c6d6;border-radius:5px;padding:5px 8px}.ip-k small,.ip-k b,.ip-k span{display:block}.ip-k b{font-size:14px}.ip-k span{font-size:9.5px}
    .ip-g td{background:#dfe8f3;font-weight:bold;font-size:11px}.ip-t td{background:#1f3a5f;color:#fff;font-weight:bold}.ip-e{font-weight:bold;white-space:nowrap}
    h3.ip-b{background:#1f3a5f;color:#fff;margin:12px 0 8px;padding:5px 9px;font-size:12px;display:flex;justify-content:space-between;break-after:avoid}
    .ip-x{border:1.5px solid #1f3a5f;border-radius:6px;margin:0 0 12px;padding:0 0 6px;box-decoration-break:clone;-webkit-box-decoration-break:clone}.ip-h{display:flex;justify-content:space-between;gap:12px;background:#eaf0f7;padding:6px 9px;border-bottom:1.5px solid #1f3a5f;border-radius:5px 5px 0 0;break-after:avoid;break-inside:avoid}.ip-h b{font-size:12.5px}.ip-h div:last-child{text-align:right;white-space:nowrap}.ip-h span{display:block;font-size:10px;color:#333}
    .ip-s{margin:7px 8px 0;border-left:5px solid var(--c)}.ip-s h4{margin:0;padding:4px 8px;background:var(--f);color:var(--c);font-size:11px;display:flex;justify-content:space-between;border:1px solid var(--c);border-left:0;break-after:avoid}.ip-s h4 span{font-weight:normal;color:#222}.ip-s th{background:var(--c)}.ip-s tfoot{display:table-row-group}.ip-s tfoot td{background:var(--f)}.ip-s tfoot tr{break-before:avoid}.ip-u{break-inside:avoid}.ip-s p{margin:0;padding:5px 8px;border:1px solid #bbb;border-top:0;color:#444}.ip-s p.mal{color:#a61b1b;font-weight:bold}
    .ip-1{--c:#1d4f91;--f:#e6effa}.ip-2{--c:#5b3a8c;--f:#efe9f8}.ip-3{--c:#0b6156;--f:#e2f3f0}.ip-4{--c:#8a4b08;--f:#fbefdd}</style>`;
  const td = (x, c = '') => `<td${c ? ` class="${c}"` : ''}>${x}</td>`, th = (xs) => `<thead><tr>${xs.map(([t, a, n]) => `<th style="width:${a}%"${n ? ' class="n"' : ''}>${t}</th>`).join('')}</tr></thead>`;

  // h: lo que el reporte ya sabe de cada boleta (moneda, cuenta, banco, situación, pagos).
  const tarjetas = (h, xs) => `<div class="ip-k"><div><small>Todas</small><b>${xs.length}</b><span>${esc(h.totales(xs.filter((x) => x.paso !== 'ANULADA')))}</span></div>${h.EST.map(([k, t]) => [t, xs.filter((x) => x.paso === k)]).filter(([, ys]) => ys.length).map(([t, ys]) => `<div><small>${t}</small><b>${ys.length}</b><span>${esc(h.totales(ys))}</span></div>`).join('')}</div>`;
  const cabeza = (titulo, parametros) => `${CSS}<h1>${esc(titulo)}</h1><h2>${parametros.map((x) => esc(x)).join(' · ')}</h2>`;
  const vigentes = (ys) => ys.filter((x) => x.paso !== 'ANULADA'), nota = (x) => (x.nota_folio ? `Nota ${x.nota_folio}${x.partida_id ? ` · partida ${x.partida_mes}-${x.partida_numero}` : ''}` : ''), vacio = '<p>No hay boletas con esos parámetros.</p>';

  // ---------- 1. Resumido ----------
  function resumido(h, grupos, parametros) {
    const xs = grupos.flatMap((g) => g.filas), pz = (f, u) => td(f ? `${fmt.fechaHora(f)}<small>${esc(u || '')}</small>` : 'Pendiente');
    const cols = [['Boleta', 8], ['Cuenta', 9], ['Fecha', 6], ['Valor', 9, 1], ['Proveedores', 20], ['Estado', 10], ['Nota de débito', 8], ['Registrada', 7.5], ['Cuentas por pagar', 7.5], ['Contabilizada', 7.5], ['Cerrada', 7.5]];
    const cuerpo = xs.length ? `<table style="table-layout:fixed">${th(cols)}<tbody>${grupos.map((g) => `<tr class="ip-g"><td colspan="3">${esc(g.titulo)} · ${pl(g.filas.length, 'boleta', 'boletas')}</td><td class="n">${esc(h.totales(vigentes(g.filas)))}</td><td colspan="7"></td></tr>${g.filas.map((x) => `<tr><td><b>${esc(x.lote || '—')}</b>${x.numero ? `<small>Boleta ${x.numero}</small>` : ''}${h.carga?.(x) ? `<small>${esc(h.carga(x))}</small>` : ''}</td>${td(esc(h.cuenta(x)))}${td(f8(x.fecha))}<td class="n"><b>${esc(h.sim(x))} ${m2(x.valor || 0)}</b></td>${td(esc(x.proveedores || ''))}<td><b>${esc(h.est(x))}</b>${x.sin_liquidar && x.paso !== 'ANULADA' ? `<small>${x.sin_liquidar} por liquidar</small>` : ''}${x.motivo_anulacion ? `<small>${esc(x.motivo_anulacion)}</small>` : ''}</td>${td(x.nota_folio ? `<b>${x.nota_folio}</b>${x.partida_id ? `<small>Partida ${x.partida_mes}-${x.partida_numero}</small>` : ''}` : 'Pendiente')}${pz(x.registrada_en, x.registrada_por)}${h.igs(x) ? td('No aplica') : pz(x.aplicada_en)}${pz(x.contabilizada_en, x.contabilizada_por)}${pz(x.cerrada_en, x.cerrada_por)}</tr>`).join('')}`).join('')}
      <tr class="ip-t"><td colspan="3">Total · ${pl(xs.length, 'boleta', 'boletas')}</td><td class="n">${esc(h.totales(vigentes(xs)))}</td><td colspan="7">${xs.some((x) => x.paso === 'ANULADA') ? 'El total no incluye las anuladas.' : ''}</td></tr></tbody></table>` : vacio;
    imprimir('Boletas de pago resumido', `${cabeza('Reporte de Boletas de Pago a Proveedores · Resumido', parametros)}${xs.length ? tarjetas(h, xs) : ''}${cuerpo}`, { orgId: h.org, locId: h.loc, horizontal: true });
  }

  // ---------- 2. Detallado ----------
  const parte = (n, titulo, dato, cuerpo) => `<section class="ip-s ip-${n}${(cuerpo.match(/<tr>/g) || []).length < 9 ? ' ip-u' : ''}"><h4>${n}. ${titulo}<span>${dato || ''}</span></h4>${cuerpo}</section>`, mal = (t) => `<p class="mal">No se pudo leer esta parte: ${esc(t)}</p>`, nada = (t) => `<p>${t}</p>`;
  function detalle(h, x) {
    if (h.fallas.pagos && x.boleta_id) return mal(h.fallas.pagos); if (h.fallas.cargas && !x.boleta_id) return mal(h.fallas.cargas);
    const ps = h.pagos(x), tot = q2(ps.reduce((s, a) => s + (a.operada ? q2(a.monto) : 0), 0)), s = esc(h.sim(x)); if (!ps.length) return nada('Sin detalle de pagos.');
    if (h.igs(x)) return `<table>${th([['Concepto', 30], ['Cuenta contable', 40], ['%', 10, 1], ['Monto', 20, 1]])}<tbody>${ps.map((a) => `<tr><td><b>${esc(a.descripcion || a.beneficiario || '')}</b></td>${td(esc(a.contable || ''))}${td(tot ? ((q2(a.monto) / tot) * 100).toFixed(2) : '', 'n')}<td class="n"><b>${m2(a.monto)}</b></td></tr>`).join('')}</tbody><tfoot><tr><td colspan="3">Total de la planilla</td><td class="n">${s} ${m2(tot)}</td></tr></tfoot></table>`;
    return `<table>${th([['No.', 4], ['Beneficiario según el banco', 21], ['Proveedor o cuenta contable', 24], ['Descripción', 18], ['Facturas que paga', 21], ['Monto', 12, 1]])}<tbody>${ps.map((a) => `<tr>${td(a.linea)}<td>${esc(a.beneficiario || '')}${a.cuenta ? `<small>${esc(a.cuenta)}</small>` : ''}</td><td><b>${esc(h.prov(a))}</b>${a.contable && (h.aCuenta(a) || !a.proveedor) ? `<small>${esc(a.contable)}</small>` : ''}${!a.proveedor && !a.contable ? 'Sin proveedor' : ''}</td>${td(esc(a.descripcion || ''))}${td(a.operada ? a.facs.map((y) => `${esc(y.documento)}${a.facs.length > 1 ? ` · ${m2(y.pago)}` : ''}`).join('<br>') : 'No operada por el banco')}<td class="n"><b>${m2(a.operada ? a.monto : 0)}</b></td></tr>`).join('')}</tbody><tfoot><tr><td colspan="5">Total de la boleta</td><td class="n">${s} ${m2(tot)}</td></tr></tfoot></table>`;
  }
  function asiento(h, x) {
    if (!x.boleta_id) return ['', nada('La boleta todavía no se ha registrado: se contabiliza al registrarla.')]; if (h.fallas.asientos) return ['', mal(h.fallas.asientos)];
    const a = h.asientos.get(x.boleta_id); if (!a?.lineas?.length) return [nota(x), nada(a?.error ? esc(a.error) : x.paso === 'ANULADA' ? 'La boleta está anulada: su contabilización se reversó.' : 'Pendiente de contabilizar.')];
    const d = q2(a.lineas.reduce((s, l) => s + l.debe, 0)), c = q2(a.lineas.reduce((s, l) => s + l.haber, 0)), v = (n) => (n ? m2(n) : '');
    return [[x.nota_folio ? `Nota ${x.nota_folio}` : '', a.titulo, x.contabilizada_en ? fmt.fechaHora(x.contabilizada_en) : ''].filter(Boolean).join(' · '), `<table>${th([['Cuenta', 13], ['Nombre', 33], ['Concepto', 30], ['Debe Q', 12, 1], ['Haber Q', 12, 1]])}<tbody>${a.lineas.map((l) => `<tr><td><b>${esc(l.cuenta || '')}</b></td>${td(esc(l.nombre || 'Sin cuenta'))}${td(esc(l.concepto || ''))}${td(v(l.debe), 'n')}${td(v(l.haber), 'n')}</tr>`).join('')}</tbody><tfoot><tr><td colspan="3">${d === c ? 'Cuadrado' : `Diferencia ${m2(q2(d - c))}`}</td><td class="n">${m2(d)}</td><td class="n">${m2(c)}</td></tr></tfoot></table>`];
  }
  function banco(h, x) {
    if (!x.boleta_id) return ['', nada('Pendiente: la boleta todavía no se ha registrado.')]; if (h.fallas.banco) return ['', mal(h.fallas.banco)];
    const b = h.banco(x) || {}, n = b.nota, e = b.ec, db = e ? q2(e.debito) : n?.conciliado ? q2(n.valor_cuenta) : null, sit = h.sitBanco(x); if (!n && !e) return [sit, nada('Pendiente de aplicar en banco.')];
    return [`<b>${esc(sit)}</b>`, `<table>${th([['Nota de débito', 11], ['Documento', 13], ['Fecha de la nota', 10], ['Fecha en el banco', 10], ['Documento del banco', 13], ['Debitado', 12, 1], ['Diferencia', 9, 1], ['Conciliada', 9], ['Cerrada', 13]])}<tbody><tr><td><b>${n?.folio || ''}</b></td>${td(esc(n?.numero_documento || ''))}${td(f8(n?.fecha))}${td(e ? f8(e.fecha) : 'Sin línea del banco')}${td(esc(e?.documento || ''))}<td class="n"><b>${db == null ? '' : `${esc(h.sim(x))} ${m2(db)}`}</b></td>${td(db == null ? '' : m2(V.difDe(x, b) || 0), 'n')}${td(n?.conciliado ? f8(n.fecha_conciliado) || 'Sí' : 'Pendiente')}${td(x.cerrada_en ? `${fmt.fechaHora(x.cerrada_en)}<small>${esc(x.cerrada_por || '')}</small>` : 'Pendiente')}</tr></tbody></table>`];
  }
  function porPagar(h, x) {
    if (h.igs(x)) return ['No aplica', nada('Las planillas del IGSS no pagan facturas de proveedores: se cargan a las cuotas por pagar.')]; if (h.fallas.pagos && x.boleta_id) return ['', mal(h.fallas.pagos)]; if (!x.boleta_id) return ['', nada('Pendiente: la boleta todavía no se ha registrado.')];
    const as = h.aplicaciones(x), v = (y) => (y == null ? '' : m2(y)); if (!as.length) return ['', nada('Sin detalle de pagos.')];
    return [x.aplicada_en ? `Aplicada el ${fmt.fechaHora(x.aplicada_en)}` : x.sin_liquidar ? `${x.sin_liquidar} por liquidar` : '', `<table>${th([['Proveedor', 25], ['Factura o cuenta contable', 18], ['Fecha', 8], ['Valor de la factura', 10, 1], ['Saldo antes', 9, 1], ['Aplicado', 9, 1], ['Saldo después', 9, 1], ['Situación', 12]])}<tbody>${as.map((a) => { const f = a.tipo === 'FAC'; return `<tr>${td(esc(h.prov(a) || a.beneficiario || ''))}<td><b>${esc(a.documento || '')}</b>${a.tipo === 'CTA' && a.contable ? `<small>${esc(a.contable)}</small>` : ''}</td>${td(f ? f8(a.fecha) : '')}${td(f ? `${esc(a.simbolo || 'Q')} ${v(a.valor_factura)}` : '', 'n')}${td(f ? v(a.antes) : '', 'n')}<td class="n"><b>${f ? v(a.aplicado) : m2(a.pago)}</b></td>${td(f ? v(a.despues) : '', 'n')}${td(esc(h.sitFactura(a)))}</tr>`; }).join('')}</tbody><tfoot><tr><td colspan="5">Pagado con esta boleta</td><td class="n" colspan="2">${esc(h.sim(x))} ${m2(q2(as.reduce((s, a) => s + q2(a.pago), 0)))}</td><td></td></tr></tfoot></table>`];
  }
  function boleta(h, x) {
    const d = h.igss(x) || {}, ig = h.igs(x), [ta, a] = asiento(h, x), [tb, b] = banco(h, x), [tc, c] = porPagar(h, x);
    return `<article class="ip-x"><div class="ip-h"><div><b>${x.numero ? `Boleta ${x.numero} · ` : ''}${ig ? 'Planilla del IGSS · referencia' : 'Lote'} ${esc(x.lote || '—')}</b><span>${esc([h.nombreBanco(x), h.cuenta(x), h.moneda(x)].filter(Boolean).join(' · '))} · Fecha de pago ${f8(x.fecha)}${h.carga?.(x) ? ` · Carga ${esc(h.carga(x))}` : ''}</span>${ig ? `<span>No. patrono ${esc(d.patrono || '—')} · No. recibo ${esc(d.recibo || '—')} · Fecha vencimiento ${f8(d.vencimiento) || '—'}${d.firma ? ` · Firma electrónica ${esc(d.firma)}` : ''}</span>` : ''}</div><div><b>${esc(h.sim(x))} ${m2(x.valor || 0)}</b><span>${esc(h.est(x))}</span></div></div>
      ${parte(1, ig ? 'Detalle de la planilla' : 'Detalle de la boleta', '', detalle(h, x))}${parte(2, 'Contabilización', ta, a)}${parte(3, 'Aplicación en banco', tb, b)}${parte(4, 'Aplicación de la cuenta por pagar', tc, c)}</article>`;
  }
  function detallado(h, grupos, parametros) {
    const xs = grupos.flatMap((g) => g.filas);
    imprimir('Boletas de pago detallado', `${cabeza('Reporte de Boletas de Pago a Proveedores · Detallado', parametros)}${xs.length ? tarjetas(h, xs) : vacio}${grupos.map((g) => `<h3 class="ip-b"><span>${esc(g.titulo)} · ${pl(g.filas.length, 'boleta', 'boletas')}</span><span>${esc(h.totales(vigentes(g.filas)))}</span></h3>${g.filas.map((x) => boleta(h, x)).join('')}`).join('')}
      ${xs.length ? `<table><tbody><tr class="ip-t"><td>Total · ${pl(xs.length, 'boleta', 'boletas')}${xs.some((x) => x.paso === 'ANULADA') ? ' · no incluye las anuladas' : ''}</td><td class="n">${esc(h.totales(vigentes(xs)))}</td></tr></tbody></table>` : ''}`, { orgId: h.org, locId: h.loc, horizontal: true });
  }
  window.BOLETA_IMPRESION = { asientosDe, resumido, detallado };
})();
