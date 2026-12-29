// Boletas de pago · planillas del IGSS y bitácora de eliminaciones (script 700):
//   · Planilla del IGSS: su encabezado (referencia, patrono, recibo, vencimiento, firma y total), el detalle de las cuotas y su
//     contabilización en una sola vista. No lleva proveedores, facturas ni cuentas por pagar.
//   · Eliminadas: constancia de lo eliminado, con sus datos, su documento y el botón que lo restaura.
(function () {
  const { esc } = window.UI, { fmt } = window.BANCOS, V = window.BOLETA_VISTA;
  const q2 = (n) => Math.round((Number(n) || 0) * 100) / 100, m2 = (n) => fmt.monto(n), ico = (i) => `<i class="ti ${i}" aria-hidden="true"></i>`;
  const ENTIDAD = 'INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL', TIPO = 'PAGO PLANILLA IGSS';
  const esIgss = (r) => r?.datos?.formato === 'IGSS';
  const linea = (o) => ({ cuenta: '', identificador: '', nombre: ENTIDAD, descripcion: '', estatus: '', monto: 0, operada: true, num_facturas: null, tipo: 'IMPUESTO', facturas: [], numeros: [], cuenta_id: null, ctaTxt: '', ...o });

  // Reparte el total entre la cuota laboral, la patronal y los recargos, con las cuentas que usa la empresa.
  async function repartir(sb, r, loc, cuentaTxt, aprendidas) {
    const { data } = await sb.rpc('banco_boleta_igss', { p_loc: loc, p_cuenta_bancaria: Number(r.cuenta_bancaria_id) || null, p_monto: q2(r.monto_total), p_fecha: r.fecha || fmt.hoy() });
    const mismo = /mismo pago/.test(data?.via || ''), ls = data?.lineas || [{ clave: 'IGSS-LABORAL', concepto: 'Cuota laboral', monto: 0 }, { clave: 'IGSS-PATRONAL', concepto: 'Cuota patronal', monto: q2(r.monto_total) }];
    r.lineas = ls.map((x) => { const id = (!mismo && x.clave && aprendidas?.(x.clave)) || x.cuenta_id, t = id ? cuentaTxt(id) : ''; return linea({ cuenta: x.clave || '', identificador: r.datos.recibo || '', descripcion: x.concepto, monto: q2(x.monto), cuenta_id: t ? id : null, ctaTxt: t }); });
    r.datos = { ...r.datos, reparto: data?.via || '', confirmar: !mismo };
  }
  // Lo que cambia en un concepto lo absorbe la cuota patronal, para que el detalle siempre sume el total.
  function ajustar(r, menos) {
    const p = r.lineas.find((l) => l.cuenta === 'IGSS-PATRONAL' && l !== menos) || r.lineas.find((l) => l !== menos); if (!p) return;
    const v = q2(Number(r.monto_total) - r.lineas.filter((l) => l !== p).reduce((t, l) => t + Number(l.monto || 0), 0)); if (v >= 0) p.monto = v;
  }

  function encabezado(r, ed, campoM) {
    const c = r.cta, d = r.datos || {}, sim = c?.simbolo || 'Q', x = (k, t, v, cls = '') => `<div class="${cls}"><small>${t}</small>${ed ? campoM(`d:${k}`, d[k], t, k === 'vencimiento' ? 'date' : 'text') : `<b class="notranslate">${esc(v ?? (d[k] || '—'))}</b>`}</div>`;
    return `<section class="bbp-enc bbi-enc" aria-label="Encabezado de la boleta"><div class="bbp-ea bbi-ea"><span class="bbp-ib">${ico('ti-building-bank')}</span>
        <div class="bbp-bc"><small>Cuenta</small><b>${esc(c?.banco || 'Banco sin identificar')}</b>${ed ? `<select data-m="cuenta_bancaria_id" class="${r.cuenta_bancaria_id ? '' : 'mal'}" aria-label="Cuenta debitada">${ed.cuentas}</select>` : `<span><b class="notranslate">${esc(c?.numero || r.cuenta_debitar || '—')}</b>${c?.nombre ? ` · ${esc(c.nombre)}` : ''}</span>`}</div>
        <div class="bbp-em"><small>Número de referencia</small>${ed ? campoM('lote', r.lote, 'Número de referencia') : `<b class="notranslate">${esc(r.lote || '—')}</b>`}</div>
        <div class="bbp-em"><small>Fecha de pago</small>${ed ? campoM('fecha', r.fecha, 'Fecha de pago', 'date') : `<b>${fmt.fechaDia(r.fecha)}</b>`}</div>
        <div class="bbp-em bbp-et"><small>Total a pagar</small>${ed ? campoM('monto_total', r.monto_total, 'Total a pagar', 'number') : `<b>${esc(sim)} ${m2(r.monto_total)}</b>`}</div></div>
      <div class="bbi-d"><div><small>Tipo de pago</small><b>${TIPO}</b></div>${x('patrono', 'No. patrono')}${x('recibo', 'No. recibo')}${x('vencimiento', 'Fecha vencimiento', d.vencimiento ? fmt.fechaDia(d.vencimiento) : '—')}${x('firma', 'Firma electrónica', undefined, 'bbi-fi')}</div></section>`;
  }

  function vista(r, ed, a, { tablaAsiento, lazos }) {
    const t = q2(r.lineas.reduce((s, l) => s + Number(l.monto || 0), 0)), tot = q2(r.monto_total), dif = q2(tot - t), n = 4, d = r.datos || {};
    return `<div class="bbi"><section class="bbi-s"><h4>${ico('ti-list-details')} Detalle de la planilla${ed ? `<button type="button" class="rp-enlace" data-a="igss-mas">${ico('ti-plus')} Agregar recargo o ajuste</button>` : ''}</h4>
        <div class="bbp-tw ${ed ? 'bbp-ed1' : ''}"><table class="bbp-t bbi-t ${ed ? 'bbi-te' : ''}"><thead><tr>${ed ? '<th>Concepto y cuenta contable</th>' : '<th>Concepto</th><th>Cuenta contable</th>'}<th class="num">%</th><th class="num">Monto</th>${ed ? '<th><span class="sr-only">Quitar</span></th>' : ''}</tr></thead><tbody>${r.lineas.map((l, i) => `<tr data-l="${i}"><td data-c="Concepto">${ed && !/^IGSS-/.test(l.cuenta || '') ? `<input data-k="descripcion" value="${esc(l.descripcion || '')}" placeholder="Concepto" aria-label="Concepto de la línea ${i + 1}">` : `<b>${esc(l.descripcion || '')}</b>`}${ed ? `<input data-k="cta" list="bbp-ctas" value="${esc(l.ctaTxt || '')}" title="${esc(l.ctaTxt || '')}" placeholder="Cuenta contable" aria-label="Cuenta contable de la línea ${i + 1}" class="${l.cuenta_id ? '' : 'mal'}" autocomplete="off"></td>` : `</td>
          <td data-c="Cuenta contable">${esc(l.ctaTxt || 'Sin cuenta')}</td>`}<td class="num" data-c="%">${tot ? ((Number(l.monto) || 0) * 100 / tot).toFixed(2) : ''}</td>
          <td class="num" data-c="Monto">${ed ? `<input type="number" step="0.01" min="0" data-k="monto" value="${q2(l.monto).toFixed(2)}" class="num" aria-label="Monto de la línea ${i + 1}">` : `<b>${m2(l.monto)}</b>`}</td>${ed ? `<td class="bbi-q">${/^IGSS-/.test(l.cuenta || '') ? '' : `<button type="button" class="icono-boton" data-a="lin-quitar" title="Quitar" aria-label="Quitar">${ico('ti-trash')}</button>`}</td>` : ''}</tr>`).join('')}</tbody>
          <tfoot><tr><td colspan="${n - (ed ? 2 : 1)}">Total de la planilla ${dif ? `<span class="bec-chip rj">Diferencia ${m2(dif)}</span>` : `<span class="bec-chip ok">${ico('ti-circle-check')} Cuadra con la boleta</span>`}</td><td class="num">${m2(t)}</td>${ed ? '<td></td>' : ''}</tr></tfoot></table></div>
        ${ed && d.reparto && r.lineas.length < 3 ? `<p class="bbp-nota">${esc(d.reparto)}.${d.confirmar ? ' Confirma las cuotas con el recibo: al cambiar una, la patronal se ajusta al total.' : ''}</p>` : ''}</section>
      <section class="bbi-s bbi-as"><h4>${ico('ti-book-2')} Contabilización<span class="bbp-pgr" data-pager="asiento"></span></h4>${r.id ? lazos(r) : ''}${tablaAsiento(a?.lineas?.length ? a : { ...a, error: a?.error || 'El asiento aparece cuando cada concepto tiene su cuenta contable.' })}</section></div>`;
  }

  // ---------- Constancia de una eliminación ----------
  const HECHO = (x) => (x.restaurada_en ? `<span class="bec-chip ok">${ico('ti-circle-check')} Restaurada</span>` : '<span class="bec-chip rj">Eliminada</span>');
  const verEliminada = (sb, x) => window.CRE.verDocumentos(sb, [{ id: x.id, ruta: x.ruta, nombre: x.archivo || `Boleta ${x.lote}`, tipo: /\.pdf$/i.test(x.archivo || '') ? 'application/pdf' : /\.png$/i.test(x.archivo || '') ? 'image/png' : /\.webp$/i.test(x.archivo || '') ? 'image/webp' : 'image/jpeg', bucket: 'banco-boletas', grupo: `Lote ${x.lote || ''}`, creado_en: x.eliminada_en }], x.id);
  // info: { cuenta, sim, paso, reverso } ya en texto. listo(data) se llama al restaurar.
  async function eliminada(sb, x0, info, puede, listo, errorDe) {
    const { data: x, error } = await sb.from('banco_boletas_eliminadas').select('*').eq('id', x0.id).single(); if (error) return window.FIN.aviso(errorDe(error));
    const ls = (x.datos?.lineas || x.datos?.carga?.datos?.lineas || []), abierta = !x.restaurada_en && puede, conta = !!x.nota_folio;
    const d = (t, v, c = '') => `<div class="${c}"><dt>${t}</dt><dd>${esc(v || '—')}</dd></div>`;
    const res = () => `<dl class="bbp-ed bbp-ed4">${d('Boleta', `${x.boleta_numero ? `${x.boleta_numero} · ` : ''}lote ${x.lote || '—'}`)}${d('Cuenta', info.cuenta)}${d('Fecha', x.fecha ? fmt.fechaDia(x.fecha) : '')}${d('Valor', `${info.sim} ${m2(x.valor || 0)}`)}${d('Estaba', info.paso)}${d('Operaciones reversadas', info.reverso)}${d('Eliminada', `${fmt.fechaHora(x.eliminada_en)} · ${x.usuario || ''}`)}${d('Documento', x.ruta ? x.archivo : `${x.archivo || ''} (el archivo ya no está guardado)`)}${d('Justificación', x.motivo, 'bbp-w4')}${x.restaurada_en ? `${d('Restaurada', `${fmt.fechaHora(x.restaurada_en)} · ${x.restaurada_por || ''}`)}${d('Resultado', x.restaurada_resultado)}${d('Motivo de la restauración', x.restaurada_motivo, 'bbp-w2')}` : ''}</dl>
      ${abierta ? `<p class="bbp-nota">${x.boleta_numero ? `Al restaurar, la boleta vuelve con su número, sus pagos y sus facturas${conta ? '; se contabiliza otra vez y se aplica en banco si lo estaba' : ', en el paso en el que estaba'}.` : 'Al restaurar, el documento vuelve a la lista «Por registrar».'}</p>` : ''}`;
    const pag = () => `<div class="bbp-tw bbp-llena" data-pag="modal"><table class="bbp-t"><thead><tr><th class="bbp-n">No.</th><th>Beneficiario según el banco</th><th>Descripción</th><th>Facturas que paga</th><th class="num">Monto</th></tr></thead><tbody>${ls.map((l, i) => `<tr><td class="bbp-n" data-c="No.">${i + 1}</td><td data-c="Beneficiario"><b>${esc(l.nombre || '')}</b><small class="notranslate">${esc(l.cuenta || '')}</small></td><td data-c="Descripción">${esc(l.descripcion || '')}</td><td data-c="Facturas">${(l.facturas || []).map((y) => `<div class="bbr-fa"><span class="notranslate">${esc(y.numero || 'Sin factura')}</span><b>${m2(y.abono)}</b></div>`).join('') || '—'}</td><td class="num" data-c="Monto"><b>${m2(l.monto)}</b></td></tr>`).join('') || '<tr><td colspan="5" class="vacio">Sin detalle de pagos.</td></tr>'}</tbody></table></div>`;
    const { velo, fin } = V.modal(`Constancia de eliminación No. ${x.numero}`, x.restaurada_en ? 'Ya se restauró.' : 'El registro está fuera del proceso.', `${abierta ? `<label class="bbp-mot"><span>Motivo de la restauración</span><input type="text" maxlength="300" name="motivo" placeholder="Por qué se restaura"></label>` : '<span class="bec-esp"></span>'}${x.ruta ? `<button type="button" class="boton secundario-sm" data-v="doc">${ico('ti-file-search')} Ver documento</button>` : ''}<button type="button" class="boton secundario-sm" data-v="cerrar">Cerrar</button>${abierta ? `<button type="button" class="boton primario-sm" data-v="si" disabled>${ico('ti-restore')} Restaurar</button>` : ''}`,
      [['res', 'ti-trash', 'Constancia', res], ['pag', 'ti-list-details', 'Pagos y facturas', pag]]);
    velo.querySelector('[data-v="doc"]')?.addEventListener('click', () => verEliminada(sb, x));
    if (!abierta) return;
    const b = velo.querySelector('[data-v="si"]'), i = velo.querySelector('[name="motivo"]'); i.focus(); i.addEventListener('input', () => { b.disabled = !i.value.trim(); });
    b.addEventListener('click', async () => {
      b.disabled = true; const { data, error: e } = await sb.rpc('banco_boleta_restaurar', { p_id: x.id, p_motivo: i.value.trim() }); if (e) { b.disabled = false; return window.FIN.aviso(errorDe(e)); }
      window.FIN.aviso(`${data.boleta_id ? `Boleta ${data.numero} restaurada` : 'Documento restaurado'} · ${data.resultado}.${data.aviso ? ` ${data.aviso}` : ''}`); fin(); await listo(data);
    });
  }

  Object.assign(V, { esIgss, igss: { linea, repartir, ajustar, encabezado, vista, TIPO }, eliminada, verEliminada, hechoElim: HECHO });
})();
