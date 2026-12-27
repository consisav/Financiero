// Créditos Cooperativa: Reversar pago (scripts 664 y 667).
//   Se elige el asociado y, si se quiere, uno de sus créditos. Se ven todos sus recibos, del último al primero, con las cuotas que
//   pagó cada uno. Solo se reversa el último pago activo de cada crédito; antes se muestra cómo quedarán las cuotas y el crédito.
//   Arriba van los recibos (maestro); abajo, el recibo elegido, lo que cambia en el crédito y su partida contable, que se anula sola.
(function () {
  const C = window.CRE, { esc, fmt, num, r2, Q, icono, boton, marca, dato, aviso } = C;
  const dia = (f) => (f ? fmt.fechaDia(f) : ''), CONC = [['Interés', 'interes'], ['Capital', 'capital'], ['Otros', 'otros'], ['Mora', 'mora'], ['Gastos', 'gastos']];
  const falta664 = (e) => (e?.code === 'PGRST202' && /cre_reversar_pago/.test(e.message || '') ? new Error('Falta instalar el script 664 (Reversar pago) en Supabase.') : e);

  // ---------------- Antes y después de una operación (también lo usan Congelar, Renegociar y Abonos a capital) ----------------
  function totales(p) {
    const a = p.antes, d = p.despues;
    const de = (x, y, f = Q) => (r2(x) === r2(y) ? `<b>${f(y)}</b>` : `<s>${f(x)}</s> <b>${f(y)}</b>`), n = (x) => String(x);
    return `<h5>Totales del crédito</h5><dl class="crv-tot">${[['Saldo de capital', 'capital_pendiente'], ['Interés pendiente', 'interes_pendiente'], ['Mora y gastos', 'mora_pendiente'], ['Otros', 'otros_pendiente'], ['Saldo total', 'saldo'], ['Total abonado', 'abonado'], ['Para ponerse al día', 'vencido']].filter(([, k]) => num(a[k]) || num(d[k])).map(([t, k]) => `<div><dt>${t}</dt><dd>${de(a[k], d[k])}</dd></div>`).join('')}<div><dt>Cuotas pagadas</dt><dd>${de(a.pagadas, d.pagadas, n)}</dd></div>${a.estado !== d.estado ? `<div><dt>Estado</dt><dd>${marca(a.estado)} → ${marca(d.estado)}</dd></div>` : ''}</dl>`;
  }
  const cambia = (a, d) => (r2(a) === r2(d) ? `<td class="num" colspan="2">${fmt.monto(num(d))}</td>` : `<td class="num crv-antes">${fmt.monto(num(a))}</td><td class="num"><b>${fmt.monto(num(d))}</b></td>`);
  function vista(p) {
    const qs = p.cuotas, max = 5, ver = qs.length > max ? [...qs.slice(0, max - 2), null, qs.at(-1)] : qs, cargo = (x) => ['interes', 'capital', 'otros', 'mora', 'gastos'].reduce((t, k) => r2(t + num(x[k])), 0);
    // Solo las columnas que cambian: un pago de cuota no cambia su valor y un abono a capital no cambia lo abonado.
    const cols = [['Valor de la cuota', cargo], ['Abonado', (x) => num(x.abonado)], ['Saldo', (x) => num(x.saldo)]].filter(([, g]) => qs.some((q) => r2(g(q.antes)) !== r2(g(q.despues))));
    return `<h5>Cuotas que se actualizan (${qs.length})</h5><div class="crv-ancho"><table class="crp-conceptos"><thead><tr><th>Cuota</th>${cols.map(([t]) => `<th class="num" colspan="2">${t}</th>`).join('')}</tr></thead><tbody>${ver.map((q) => (q ? `<tr><td>No. ${q.numero} · ${dia(q.fecha_pago)}</td>${cols.map(([, g]) => cambia(g(q.antes), g(q.despues))).join('')}</tr>` : `<tr><td colspan="${cols.length * 2 + 1}">… y ${qs.length - ver.length + 1} cuotas más</td></tr>`)).join('')}</tbody></table></div>
      ${totales(p)}
      ${p.calculado ? '<p class="cre-aviso">El sistema anterior no guardó los valores previos a este abono a capital: el interés de las cuotas se calcula de nuevo con la tasa del crédito y puede variar en centavos o pocos quetzales.</p>' : ''}`;
  }
  C.vistaCambios = vista; C.vistaTotales = totales;

  window.PANTALLAS['cre-reversar-pago'] = (cont, _m, extra) => {
    let as = [], cs = [], B, aid = null, cid = null, rs = null, rec = null, previa = null, motivo = '', turno = 0, cx = Number(extra) || null;
    const aso = () => as.find((a) => a.id === aid), suyos = () => cs.filter((c) => c.asociado_id === aid), cre = (id) => cs.find((c) => c.id === id);
    const ultimo = (credito) => rs?.find((r) => r.credito_id === credito && r.estado === 'OPERADO'), esUltimo = (r) => !!r.credito_id && ultimo(r.credito_id)?.id === r.id;
    const visibles = () => (rs || []).filter((r) => !cid || r.credito_id === cid);
    const cuotasDe = (r) => (r.cre_recibo_lineas || []).filter((l) => l.cre_cuotas).sort((a, b) => a.cre_cuotas.numero - b.cre_cuotas.numero);
    const aQue = (r) => { const ls = cuotasDe(r); if (ls.length) return ls.length === 1 ? `No. ${ls[0].cre_cuotas.numero} · ${dia(ls[0].cre_cuotas.fecha_pago)}` : `Nos. ${ls.map((l) => l.cre_cuotas.numero).join(', ')}`; return r.tipo === 'CAPITAL' ? 'Abono a capital' : r.credito_id ? '' : 'Sin crédito'; };

    // ---------------- Datos ----------------
    async function leer(ctx) {
      const t = ++turno, yo = aid; rs = null; rec = null; previa = null; motivo = '';
      const xs = await C.leerTodo(() => ctx.sb.from('cre_recibos').select(`*, cre_recibo_lineas(*, cre_cuotas(numero, fecha_pago)), partidas(numero, mes, anio, estado), ${C.SEL_CUENTA}`).eq('asociado_id', yo).eq('movimiento', 'INGRESO').order('creado_en', { ascending: false }).order('id', { ascending: false }));
      if (t !== turno) return false; rs = xs; return true;
    }
    async function elegir(ctx, r) {
      rec = r; previa = null; motivo = ''; pintarRecibos(ctx, true); pintarPanel(ctx); partida(ctx);
      if (!r || !ctx.ed || !esUltimo(r) || !['CUOTA', 'CAPITAL'].includes(r.tipo)) return;
      const p = await C.rpc(ctx, 'cre_reversar_pago', { p_recibo: r.id, p_motivo: null, p_confirmar: false }).catch((e) => ({ error: C.texto(falta664(e)) }));
      if (rec?.id === r.id) { previa = p; pintarPanel(ctx); }
    }
    const primero = () => visibles().find(esUltimo) || visibles()[0] || null;
    async function abrir(ctx, a, c) { aid = a; cid = c || null; rs = null; rec = null; previa = null; pintar(ctx); if (!a || !(await leer(ctx))) return; pintar(ctx); await elegir(ctx, primero()); }

    // ---------------- Dibujo ----------------
    function sincronizar(ctx) {
      const p = (k) => ctx.pFil.querySelector(`[data-b="${k}"]`); if (!p('asociado')) return; const a = aso();
      p('asociado').value = a ? `${a.codigo} · ${a.nombre}` : '';
      p('credito').innerHTML = `<option value="">Todos sus créditos</option>${suyos().map((c) => `<option value="${c.id}" ${c.id === cid ? 'selected' : ''}>${esc(c.codigo)} · ${Q(c.monto)} · ${esc(c.situacion)}</option>`).join('')}`; p('credito').disabled = !a;
    }
    function pintar(ctx) {
      sincronizar(ctx); const a = aso(); if (!a) { ctx.pDet.innerHTML = ctx.vacio('Elige el asociado para ver sus recibos de pago.', 'ti-arrow-back-up-double'); return; }
      const c = cre(cid), ys = visibles().filter((r) => r.estado === 'OPERADO');
      ctx.pDet.innerHTML = `<div class="cre-panel"><div class="crv-enc"><header class="cre-cab"><div><h3>${esc(a.codigo)} · ${esc(a.nombre)}</h3><small>${c ? `${esc(c.codigo)} · ${esc(C.nombreDe(B.tipos, c.tipo_id) || '')} · ${num(c.tasa)}% anual` : `${suyos().length} crédito(s)`}</small></div>${c ? marca(c.situacion) : ''}</header>
        <div class="ec-kpis">${c ? `${C.kpi('Crédito autorizado', Q(c.monto))}${C.kpi('Saldo de capital', Q(c.capital_pendiente))}${C.kpi('Cuotas pagadas', `${c.pagadas} de ${c.cuotas}`)}${C.kpi('Para ponerse al día', Q(c.vencido), num(c.vencido) ? 'cre-rojo' : '')}` : ''}${C.kpi('Recibos activos', ys.length)}${C.kpi('Total pagado', Q(ys.reduce((t, r) => r2(t + num(r.valor)), 0)))}</div></div>
        <div class="crv-tres"><section class="crp-cuotas cre-tabla" aria-label="Recibos de pago"></section><div class="crv-det"><form class="crv crv-t crv-rec" novalidate autocomplete="off"></form><section class="crv crv-t crv-cam"></section><section class="crv crv-t cas-caja"></section></div></div></div>`;
      if (!rs) { ctx.pDet.querySelector('.crp-cuotas').innerHTML = '<p class="tk-vacio">Cargando…</p>'; return; }
      pintarPanel(ctx); partida(ctx); pintarRecibos(ctx);
    }
    function partida(ctx) { const s = ctx.pDet.querySelector('.cas-caja'); if (!s) return; if (rec) return C.verAsiento(ctx, s, 'RECIBO', rec.id, `Contabilización · recibo ${rec.serie}-${rec.numero}`, true); delete s.dataset.op; s.innerHTML = ''; }
    function pintarRecibos(ctx, mantener) {
      const caja = ctx.pDet.querySelector('.crp-cuotas'); if (!caja) return; const v = (r, k) => (r.estado === 'ANULADO' ? 0 : num(r[k]));
      C.tabla(caja, [['Fecha', 'texto', (r) => dia(r.fecha)], ['Recibo', 'texto', (r) => `${r.serie}-${r.numero}`], ...(cid ? [] : [['Crédito', 'texto', (r) => cre(r.credito_id)?.codigo || '']]), ['Cuota que pagó', 'texto', aQue, (r) => `<b title="${esc(aQue(r))}">${esc(aQue(r))}</b>`], ...CONC.map(([t, k]) => [t, 'monto', (r) => v(r, k)]), ['Total Q', 'monto', (r) => v(r, 'valor'), (r) => `<b>${fmt.monto(v(r, 'valor'))}</b>`], ['Partida', 'texto', (r) => (r.partidas ? `PD ${r.partidas.numero} · ${r.partidas.mes}/${r.partidas.anio}` : '')], ['Estado', 'texto', (r) => r.estado, (r) => marca(r.estado)],
        ['', 'texto', () => '', (r) => (esUltimo(r) ? `<span class="pc-marca editando">Último</span>` : '')]], visibles(), { clic: true, sel: rec?.id ?? -1, mantener, clase: (r) => (r.estado === 'ANULADO' ? 'crv-anulado' : ''), vacio: 'Sin recibos de pago.' });
    }
    function pintarPanel(ctx) {
      const F = ctx.pDet.querySelector('.crv-rec'), G = ctx.pDet.querySelector('.crv-cam'); if (!F) return; if (!rec) { F.innerHTML = '<p class="tk-vacio">Elige un recibo.</p>'; G.innerHTML = ''; return; }
      const r = rec, an = r.estado === 'ANULADO', ult = esUltimo(r), u = r.credito_id && ultimo(r.credito_id), listo = ult && previa && !previa.error, c = cre(r.credito_id);
      const nota = an ? '' : !r.credito_id ? 'Este recibo no es de un crédito: no tiene cuotas que reversar.' : !ult ? `Solo se reversa el último pago activo. Primero va el recibo ${u.serie}-${u.numero} del ${dia(u.fecha)}.` : !ctx.ed ? 'Tu rol solo permite consultar.' : !['CUOTA', 'CAPITAL'].includes(r.tipo) ? 'Este recibo lo creó otro proceso y no se reversa por separado.' : previa?.error || '';
      const ls = cuotasDe(r);
      F.innerHTML = `<header class="cas-cab"><div><small>Recibo ${esc(r.serie)}-${r.numero}${c ? ` · crédito ${esc(c.codigo)}` : ''}</small><h4>${esc(ls.length ? `${ls.length > 1 ? 'Cuotas' : 'Cuota'} ${aQue(r)}` : aQue(r) || r.tipo)}</h4></div>${marca(r.estado)}</header>
        ${C.datos([['Fecha', dia(r.fecha)], ['Recibo físico', r.recibo_fisico], ['Valor del recibo', Q(r.valor)], ['Usuario', r.creado_por_nombre]])}<div class="crv-dos"><div class="crp-una">${C.datos([['Cuenta bancaria', C.cuentaRecibo(r)]])}</div><p class="cre-info">${esc(r.concepto)}${an && r.motivo_anulacion ? `<br><b>Anulado:</b> ${esc(r.motivo_anulacion)}` : ''}</p></div>
        ${nota ? `<p class="cre-aviso">${esc(nota)}</p>` : ''}${listo ? `<label class="campo crv-mot"><span>Motivo de la reversión <b class="cre-req" aria-hidden="true">*</b></span><input name="motivo" maxlength="300" required value="${esc(motivo)}"></label>` : ''}
        <aside class="crp-botones">${boton('reversar', 'Reversar pago', 'ti-arrow-back-up-double', { p: 1, dis: !listo })}${boton('imprimir', 'Imprimir recibo', 'ti-printer')}${c ? `<a class="boton secundario-sm" href="#/creditos/cre-creditos/${c.id}">${icono('ti-external-link')} Ver crédito</a>` : ''}${boton('imprimir2', 'Imprimir recibo (nuevo diseño)', 'ti-file-text')}</aside>`;
      G.innerHTML = listo ? vista(previa) : ult && !nota ? '<p class="tk-vacio">Calculando cómo quedará…</p>'
        : ls.length ? `<h5>Cuotas que pagó este recibo (${ls.length})</h5><div class="crv-ancho"><table class="crp-conceptos"><thead><tr><th>Cuota</th>${CONC.map(([t]) => `<th class="num">${t}</th>`).join('')}</tr></thead><tbody>${ls.slice(0, 9).map((l) => `<tr><td title="${dia(l.cre_cuotas.fecha_pago)}">No. ${l.cre_cuotas.numero}</td>${CONC.map(([, k]) => `<td class="num">${fmt.monto(num(l[k]))}</td>`).join('')}</tr>`).join('')}${ls.length > 9 ? `<tr><td colspan="6">… y ${ls.length - 9} cuotas más</td></tr>` : ''}</tbody></table></div>` : '<p class="tk-vacio">Este recibo no pagó cuotas.</p>';
    }

    async function reversar(ctx) {
      const r = rec, m = motivo.trim(); if (!m) { ctx.pDet.querySelector('.crv-rec [name="motivo"]')?.focus(); return aviso('Escribe el motivo de la reversión'); }
      if (!confirm(`¿Reversar el recibo ${r.serie}-${r.numero} por ${Q(r.valor)}? El recibo queda anulado, las cuotas vuelven a los valores que se muestran y su partida contable se anula.`)) return;
      await C.rpc(ctx, 'cre_reversar_pago', { p_recibo: r.id, p_motivo: m, p_confirmar: true }).catch((e) => { throw falta664(e); });
      aviso(`Recibo ${r.serie}-${r.numero} reversado`);
      const n = await dato(ctx.sb.from('cre_creditos_resumen').select('*').eq('id', r.credito_id).single()), i = cs.findIndex((x) => x.id === n.id); if (i >= 0) cs[i] = n;
      if (aid !== r.asociado_id || !(await leer(ctx))) return; pintar(ctx); await elegir(ctx, rs.find((x) => x.id === r.id));
    }
    function buscar(ctx, t) {
      if (!t) return abrir(ctx, null);
      const ig = as.filter((a) => `${a.codigo} · ${a.nombre}`.toUpperCase() === t.toUpperCase() || a.codigo.toUpperCase() === t.toUpperCase()), porCre = cs.filter((c) => c.codigo.toUpperCase() === t.toUpperCase());
      if (!ig.length && porCre.length === 1) return abrir(ctx, porCre[0].asociado_id, porCre[0].id);
      const ys = ig.length ? ig : C.buscar(as, t, 'codigo', 'nombre'); if (ys.length === 1) return abrir(ctx, ys[0].id);
      aviso(ys.length ? `Hay ${ys.length} asociados parecidos: elige uno de la lista` : 'No hay un asociado con ese nombre o código'); sincronizar(ctx);
    }
    const seguro = (p) => Promise.resolve(p).catch((e) => aviso(C.texto(e)));

    C.pantalla(cont, {
      titulo: 'Reversar pago', icono: 'ti-arrow-back-up-double', grupo: 'Créditos Cooperativa', empresa: () => { aid = cid = rs = rec = previa = cx = null; motivo = ''; },
      filtros: () => [`<label class="campo crp-cli"><span>Asociado</span><input data-b="asociado" list="crv-as" autocomplete="off" placeholder="Nombre, código o crédito"><datalist id="crv-as">${as.map((a) => `<option value="${esc(`${a.codigo} · ${a.nombre}`)}">`).join('')}</datalist></label><label class="campo crp-cli"><span>Crédito</span><select data-b="credito"></select></label>`, C.EXP],
      cargar: async (ctx) => { [B, as, cs] = await Promise.all([C.base(ctx), C.deLoc(ctx, 'cre_asociados', 'nombre', 'id, codigo, nombre'), C.deLoc(ctx, 'cre_creditos_resumen', 'codigo')]); if (cx) { const c = cre(cx); cx = null; if (c) { aid = c.asociado_id; cid = c.id; } } if (aid && !aso()) aid = cid = null; if (aid) await leer(ctx); },
      pintar: async (ctx) => { pintar(ctx); if (rs && !rec) await elegir(ctx, primero()); },
      cambio: (e, ctx) => {
        const el = e.target; if (el.dataset.b === 'asociado') return seguro(buscar(ctx, el.value.trim()));
        if (el.dataset.b === 'credito') { cid = Number(el.value) || null; rec = null; pintar(ctx); return rs && seguro(elegir(ctx, primero())); }
        if (el.name === 'motivo') motivo = el.value;
      },
      clic: (e, ctx) => { const tr = e.target.closest('.crp-cuotas tbody tr[data-id]'); if (tr) { const r = rs.find((x) => x.id === Number(tr.dataset.id)); if (r) { seguro(elegir(ctx, r)); if (C.movil()) ctx.pDet.querySelector('.crv').scrollIntoView({ behavior: 'smooth' }); } } },
      accion: async (a, el, ctx) => {
        if (await C.contabilizar(a, el, ctx, async () => { const n = await dato(ctx.sb.from('cre_recibos').select('id, partida_id, partidas(numero, mes, anio, estado)').eq('id', rec.id).single()); Object.assign(rec, n); pintarRecibos(ctx, true); partida(ctx); })) return;
        if (a === 'reversar') { motivo = ctx.pDet.querySelector('.crv [name="motivo"]')?.value || ''; return reversar(ctx); }
        if (a === 'imprimir') return C.recibo.imprimir(ctx, rec.id);
        if (a === 'imprimir2') return C.recibo.imprimirNuevo(ctx, rec.id);
        if (a === 'pdf' || a === 'excel') { const s = aso(); if (!s || !rs) return aviso('Elige el asociado'); return C.exportar(ctx, a, { titulo: 'Recibos de pago del asociado', filas: visibles(), parametros: [`Asociado: ${s.codigo} · ${s.nombre}`, `Crédito: ${cre(cid)?.codigo || 'Todos'}`], cols: [['Fecha', 'texto', (r) => dia(r.fecha)], ['Recibo', 'texto', (r) => `${r.serie}-${r.numero}`], ['Crédito', 'texto', (r) => cre(r.credito_id)?.codigo || ''], ['Cuota que pagó', 'texto', aQue], ...CONC.map(([t, k]) => [t, 'monto', (r) => (r.estado === 'ANULADO' ? 0 : num(r[k]))]), ['Total Q', 'monto', (r) => (r.estado === 'ANULADO' ? 0 : num(r.valor))], ['Estado', 'texto', (r) => r.estado]] }); }
      }
    });
    // Enter en el motivo no envía el formulario del panel.
    cont.addEventListener('submit', (e) => { if (e.target.closest('.crv')) e.preventDefault(); });
  };
})();
