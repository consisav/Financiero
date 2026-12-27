// Créditos Cooperativa: Recibos de pago (script 662).
//   Se busca por crédito, cliente o número de cuota; la pantalla se ubica en la cuota que toca pagar, sugiere lo pendiente
//   de cada concepto y deja cambiarlo. El recibo queda unido a su cuota, y abajo se ven todos los recibos de esa cuota.
(function () {
  const C = window.CRE, { esc, fmt, num, r2, Q, icono, boton, marca, dato, aviso, hoy } = C;
  const dia = (f) => (f ? fmt.fechaDia(f) : ''), vivo = (c) => ['ACTIVO', 'JURÍDICO'].includes(c.estado);
  const CONC = [['Interés', 'interes'], ['Capital', 'capital'], ['Otros', 'otros'], ['Mora', 'mora'], ['Gastos admin.', 'gastos']], ORDEN = ['gastos', 'mora', 'interes', 'otros', 'capital'];
  const LIBRES = [['Aportación', 'aportacion'], ['Ahorro corriente', 'ahorro'], ['Cuota de ingreso', 'ingreso'], ['Otros', 'otros']];
  const TIPOS = [['CUOTA', 'Pago de cuota'], ['CAPITAL', 'Abono a capital'], ['OTRO', 'Otro pago del asociado']];
  const pend = (q, k) => r2(num(q[k]) - num(q[`pag_${k}`])), suma = (xs, f) => r2(xs.reduce((t, x) => t + f(x), 0));
  const falta662 = (e) => (e?.code === 'PGRST202' && /cre_pagar_conceptos/.test(e.message || '') ? new Error('Falta instalar el script 662 (Recibos de pago) en Supabase.') : e);

  window.PANTALLAS['cre-recibos-pago'] = (cont, _m, extra) => {
    const [x0, n0] = String(extra || '').split('-').map(Number);
    let xs = [], B, id = x0 || null, h = null, foco = null, sel = new Set(), rec = null, tab = 'cuota', v = {}, turno = 0;
    const T0 = hoy(), cr = () => xs.find((x) => x.id === id), cuotas = () => h?.cuotas || [], qFoco = () => cuotas().find((q) => q.id === foco), elegidas = () => cuotas().filter((q) => sel.has(q.id));
    const operable = (ctx) => { const c = cr(); return ctx.ed && c && vivo(c) && !c.congelado_en; };

    // ---------------- Datos ----------------
    async function leer(ctx) {
      const t = ++turno, yo = id, de = (tabla, o, asc) => C.leerTodo(() => ctx.sb.from(tabla).select(tabla === 'cre_recibos' ? `*, cre_recibo_lineas(*), ${C.SEL_CUENTA}` : '*').eq('credito_id', yo).order(o, { ascending: asc }).order('id', { ascending: asc }));
      const [cs, rs] = await Promise.all([de('cre_cuotas', 'numero', true), de('cre_recibos', 'fecha', false)]);
      if (t !== turno) return false;
      const n = new Map(cs.map((q) => [q.id, q.numero]));
      h = { id: yo, cuotas: cs, recibos: rs.map((r) => ({ ...r, nums: (r.cre_recibo_lineas || []).map((l) => n.get(l.cuota_id)).filter(Boolean).sort((a, b) => a - b) })) };
      return true;
    }
    // La cuota que toca: la más antigua con saldo; si no hay, la última.
    const siguiente = () => cuotas().find((q) => num(q.saldo) > 0) || cuotas().at(-1);
    function ubicar(q, tipo = 'CUOTA') { foco = q?.id || null; sel = new Set(q && num(q.saldo) > 0 ? [q.id] : []); nuevo(tipo); }
    function nuevo(tipo = 'CUOTA') { rec = null; v = { tipo, fecha: v.fecha || T0, forma: v.forma || 'EFECTIVO', cuenta_bancaria_id: v.cuenta_bancaria_id || null }; if (tipo === 'CUOTA') sugerir(); }
    const debe = (k) => suma(elegidas(), (q) => pend(q, k)), claves = () => (v.tipo === 'CUOTA' ? CONC : v.tipo === 'OTRO' ? LIBRES : [['Capital', 'capital']]);
    const total = () => suma(claves(), ([, k]) => num(v[`c_${k}`]));
    function sugerir() { CONC.forEach(([, k]) => { v[`c_${k}`] = debe(k); }); }
    // Un total escrito se reparte en el orden de siempre: gastos, mora, interés, otros y capital.
    function repartir(t) { let r = r2(t); for (const k of ORDEN) { const x = Math.min(r, debe(k)); v[`c_${k}`] = r2(x); r = r2(r - x); } if (r > 0) aviso(`El valor pasa en ${Q(r)} de lo que se debe en lo elegido`); }
    // Lo de cada concepto se aplica desde la cuota más antigua de las elegidas.
    function lineas() {
      const r = Object.fromEntries(CONC.map(([, k]) => [k, num(v[`c_${k}`])]));
      return elegidas().map((q) => { const l = { cuota: q.id }; for (const [, k] of CONC) { l[k] = Math.min(r[k], pend(q, k)); r[k] = r2(r[k] - l[k]); } return l; }).filter((l) => CONC.some(([, k]) => l[k] > 0));
    }
    const concepto = () => {
      const c = cr(), ns = elegidas().map((q) => q.numero), a = ` · ASOCIADO NO. ${c.asociado_codigo}`;
      if (v.tipo === 'CAPITAL') return `ABONO A CAPITAL · CRÉDITO NO. ${c.codigo}`;
      return v.tipo === 'OTRO' ? `RECIBO DE INGRESO${a}` : `PAGO DE CRÉDITO NO. ${c.codigo}${ns.length ? ` · ${ns.length > 1 ? 'CUOTAS' : 'CUOTA'} NO. ${ns.join(', ')}` : ''}${a}`;
    };

    // ---------------- Dibujo ----------------
    function sincronizar(ctx) {
      const c = cr(), p = (k) => ctx.pFil.querySelector(`[data-b="${k}"]`); if (!p('credito')) return;
      p('credito').value = c?.codigo || ''; p('cliente').value = c?.asociado_nombre || '';
      p('cuota').innerHTML = cuotas().map((q) => `<option value="${q.id}" ${q.id === foco ? 'selected' : ''}>No. ${q.numero} · ${dia(q.fecha_pago)} · ${num(q.saldo) > 0 ? `saldo ${Q(q.saldo)}` : 'pagada'}</option>`).join('') || '<option value="">—</option>';
    }
    function pintar(ctx) {
      sincronizar(ctx);
      const c = cr(); if (!c) { ctx.pDet.innerHTML = ctx.vacio('Elige el crédito o el cliente que va a pagar.', 'ti-receipt-2'); return; }
      const otros = xs.filter((x) => x.asociado_id === c.asociado_id && x.id !== id);
      ctx.pDet.innerHTML = `<div class="cre-panel"><header class="cre-cab"><div><h3>${esc(c.codigo)} · ${esc(c.asociado_nombre)}</h3><small>${esc([`Asociado No. ${c.asociado_codigo}`, C.nombreDe(B.tipos, c.tipo_id), `${num(c.tasa)}% anual`, C.nombreDe(B.carteras, c.cartera_id)].filter(Boolean).join(' · '))}</small></div>${otros.length ? `<span class="crp-otros"><small>Otros créditos:</small>${otros.slice(0, 6).map((x) => boton('credito', esc(x.codigo), 'ti-arrow-right').replace('data-a', `data-i="${x.id}" data-a`)).join('')}</span>` : ''}${c.congelado_en ? `<span class="pc-marca editando">${icono('ti-snowflake')} Congelado ${dia(c.congelado_en)}</span>` : ''}${marca(c.situacion)}</header>
        <div class="ec-kpis">${C.kpi('Crédito autorizado', Q(c.monto))}${C.kpi('Capital abonado', Q(num(c.monto) - num(c.capital_pendiente)))}${C.kpi('Saldo de capital', Q(c.capital_pendiente))}${C.kpi('Cuotas pagadas', `${c.pagadas} de ${c.cuotas}`)}${C.kpi('Cuotas vencidas', c.cuotas_vencidas, num(c.cuotas_vencidas) ? 'cre-rojo' : '')}${C.kpi('Para ponerse al día', Q(c.vencido), num(c.vencido) ? 'cre-rojo' : '')}</div>
        <div class="crp-dos"><div class="crp-izq"><section class="crp-cuotas cre-tabla"></section><div class="crp-nav"></div><section class="crp-recibos cre-tabla"></section></div><form class="crp-recibo" novalidate autocomplete="off"></form></div></div>`;
      if (!h) { ctx.pDet.querySelector('.crp-cuotas').innerHTML = '<p class="tk-vacio">Cargando…</p>'; return; }
      pintarRecibos(ctx); pintarForma(ctx); pintarCuotas(ctx); // al final: ya se sabe el alto que le queda
    }
    function pintarCuotas(ctx, mantener) {
      const ed = operable(ctx), est = (q) => C.estadoCuota(q, T0), m = (t, k) => [t, 'monto', (q) => num(q[k])];
      const casilla = (q) => (num(q.saldo) > 0 ? `<input type="checkbox" data-marca="${q.id}" aria-label="Pagar la cuota ${q.numero}" title="Marca varias para pagarlas en un solo recibo" ${sel.has(q.id) ? 'checked' : ''} ${ed && !rec && v.tipo === 'CUOTA' ? '' : 'disabled'}>` : icono('ti-check'));
      const op = (q) => { const debeQ = num(q.saldo) > 0; return `<button type="button" class="icono-boton" data-a="cuota" data-i="${q.id}" title="${debeQ ? 'Operar pago' : 'Ver sus pagos'}" aria-label="${debeQ ? 'Operar pago' : 'Ver pagos'} de la cuota ${q.numero}">${icono(debeQ ? 'ti-plus' : 'ti-eye')}</button>`; };
      C.tabla(ctx.pDet.querySelector('.crp-cuotas'), [['', 'texto', () => '', casilla], ['#', 'entero', (q) => q.numero], ['Fecha', 'texto', (q) => dia(q.fecha_pago)], m('Interés', 'interes'), m('Capital', 'capital'), m('Otros', 'otros'), m('Mora', 'mora'), m('Gastos', 'gastos'), m('Abonado', 'abonado'), ['Saldo', 'monto', (q) => num(q.saldo), (q) => `<b>${fmt.monto(num(q.saldo))}</b>`], ['Estado', 'texto', est, (q) => marca(est(q))], ['Op. pago', 'texto', () => '', op]], cuotas(),
        { clic: true, sel: foco, mantener, ver: mantener ? null : (q) => q.id === foco, clase: (q) => (est(q) === 'VENCIDA' ? 'cre-alerta' : ''), vacio: 'El crédito no tiene cuotas.' });
    }
    // En la cuota se muestra lo que ese recibo le pagó a ella; un recibo anulado queda en 0.00.
    const valorEn = (r) => (r.estado === 'ANULADO' ? 0 : tab !== 'cuota' ? num(r.valor) : suma((r.cre_recibo_lineas || []).filter((l) => l.cuota_id === foco), (l) => suma(CONC, ([, k]) => num(l[k]))));
    const visibles = () => (tab === 'cuota' ? h.recibos.filter((r) => (r.cre_recibo_lineas || []).some((l) => l.cuota_id === foco)) : h.recibos);
    function pintarRecibos(ctx) {
      const ys = visibles();
      ctx.pDet.querySelector('.crp-nav').innerHTML = `${C.pestanas([['cuota', `Pagos de la cuota No. ${qFoco()?.numero ?? ''}`], ['todos', 'Todos los recibos del crédito']], tab)}<span>Total abonado <b>${Q(suma(ys, valorEn))}</b></span>`;
      C.tabla(ctx.pDet.querySelector('.crp-recibos'), [['Recibo', 'texto', (r) => `${r.serie}-${r.numero}`], ['Físico', 'texto', (r) => r.recibo_fisico], ['Fecha', 'texto', (r) => dia(r.fecha)], ['Cuota', 'texto', (r) => r.nums.join(', ') || (r.tipo === 'CAPITAL' ? 'A capital' : '')], ['Nombre', 'texto', () => cr().asociado_nombre], ['Descripción', 'texto', (r) => r.concepto], ['Cuenta', 'texto', (r) => C.cuentaRecibo(r, true), (r) => `<span title="${esc(C.cuentaRecibo(r))}">${esc(C.cuentaRecibo(r, true).split(' · ').at(-1))}</span>`], ['Valor Q', 'monto', valorEn], ['Estado', 'texto', (r) => r.estado, (r) => marca(r.estado)]], ys, { clic: true, sel: rec?.id ?? -1, vacio: tab === 'cuota' ? 'Esta cuota aún no tiene pagos.' : 'Sin recibos.' });
    }
    function pintarForma(ctx) {
      ctx.pDet.querySelector('.crp-recibo').innerHTML = rec ? formaVer(ctx) : formaNueva(ctx);
    }
    const nCuotas = (ns) => `${ns.length > 1 ? 'Cuotas' : 'Cuota'} No. ${ns.length > 8 ? `${ns.slice(0, 8).join(', ')}…` : ns.join(', ')}`;
    const botones = (primero, ver, anular) => `<aside class="crp-botones">${primero}${boton('papeles', 'Documentos de pago', 'ti-paperclip', { dis: !ver })}${boton('imprimir', 'Imprimir', 'ti-printer', { dis: !ver })}${boton('anular', 'Anular', 'ti-ban', { dis: !anular, cls: 'cre-peligro' })}${boton('regresar', 'Regresar', 'ti-arrow-back-up')}</aside>`;
    function formaVer(ctx) {
      const an = rec.estado === 'ANULADO', formas = C.MEDIOS.filter(([, k]) => num(rec[k])).map(([t, k]) => `${t} ${Q(rec[k])}`).join(' · ');
      const filas = [...CONC, ...LIBRES.slice(0, 3)].filter(([, k], i) => i < 5 || num(rec[k])).map(([t, k]) => `<tr><td>${t}</td><td class="num">${fmt.monto(num(rec[k]))}</td></tr>`).join('');
      return `<div class="crp-cuerpo"><header><div><small>Recibo ${esc(rec.serie)}-${rec.numero}</small><h4>${rec.nums.length ? nCuotas(rec.nums) : rec.tipo === 'CAPITAL' ? 'Abono a capital' : 'Otro pago'}</h4></div>${marca(rec.estado)}</header>
        ${C.datos([['Fecha', dia(rec.fecha)], ['Recibo físico', rec.recibo_fisico], ['Valor del recibo', Q(an ? 0 : rec.valor)], ['Usuario', rec.creado_por_nombre]])}
        <table class="crp-conceptos"><thead><tr><th>Concepto</th><th class="num">${an ? 'Valor anulado' : 'Pagado'}</th></tr></thead><tbody>${filas}</tbody></table>
        ${C.datos([['Forma de pago', formas], ['Documento', [rec.documento, dia(rec.fecha_documento)].filter(Boolean).join(' · ')]])}<div class="crp-una">${C.datos([['Cuenta bancaria', C.cuentaRecibo(rec)]])}</div><p class="cre-info">${esc(rec.concepto)}${an && rec.motivo_anulacion ? `<br><b>Anulado:</b> ${esc(rec.motivo_anulacion)}` : ''}</p></div>
        ${botones(boton('nuevo', 'Nuevo recibo', 'ti-plus', { p: 1 }), true, ctx.ed && !an && !['COMPENSACIÓN', 'PENALIZACIÓN'].includes(rec.tipo))}`;
    }
    function formaNueva(ctx) {
      const campos = C.camposPago(ctx, B), fisico = campos.find((k) => k.k === 'recibo_fisico');
      const c = cr(), ok = operable(ctx) || (ctx.ed && v.tipo === 'OTRO'), cuo = v.tipo === 'CUOTA', dis = ok ? '' : 'disabled', ns = elegidas().map((q) => q.numero);
      const filas = claves().map(([t, k]) => `<tr><td>${t}</td>${cuo ? `<td class="num">${fmt.monto(debe(k))}</td>` : ''}<td><input type="number" step="0.01" min="0" class="num" inputmode="decimal" name="c_${k}" aria-label="${t}: valor a pagar" value="${num(v[`c_${k}`]).toFixed(2)}" ${dis}></td>${cuo ? `<td class="num" data-saldo="${k}">${fmt.monto(r2(debe(k) - num(v[`c_${k}`])))}</td>` : ''}</tr>`).join('');
      const nota = !ok ? `<p class="cre-aviso">${!ctx.ed ? 'Tu rol solo permite consultar.' : c.congelado_en ? 'El crédito está congelado: descongélalo en Administrar créditos para operarlo.' : `El crédito está ${c.estado.toLowerCase()} y ya no se opera.`}</p>` : v.tipo === 'CAPITAL' ? '<p class="cre-info">Las cuotas que aún no vencen se calculan de nuevo con el capital que queda.</p>' : '';
      return `<div class="crp-cuerpo"><header><div><small>Nuevo recibo</small><h4>${v.tipo === 'CAPITAL' ? 'Abono a capital' : v.tipo === 'OTRO' ? 'Otro pago' : ns.length ? nCuotas(ns) : foco ? `Cuota No. ${qFoco().numero} · pagada` : 'Sin cuota por pagar'}</h4></div></header>
        <div class="cre-form"><label class="campo cre-w2"><span>Tipo de pago</span><select name="tipo">${TIPOS.map(([k, t]) => `<option value="${k}" ${k === v.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label class="campo"><span>Fecha</span><input type="date" name="fecha" max="${T0}" value="${v.fecha}" ${dis}></label><label class="campo"><span>Valor del recibo Q</span><input type="number" step="0.01" min="0" class="num" inputmode="decimal" name="total" value="${total().toFixed(2)}" ${ok && cuo ? '' : 'disabled'}></label>${C.campo(fisico, v, ok)}</div>
        <table class="crp-conceptos"><thead><tr><th>Concepto</th>${cuo ? '<th class="num">Pendiente</th>' : ''}<th class="num">Valor a pagar</th>${cuo ? '<th class="num">Saldo</th>' : ''}</tr></thead><tbody>${filas}</tbody></table>
        <div class="cre-form">${campos.filter((k) => k !== fisico).map((k) => C.campo(k, v, ok)).join('')}<label class="campo cre-w4"><span>Descripción</span><input name="concepto" maxlength="300" value="${esc(v.concepto || '')}" placeholder="${esc(concepto())}" ${ok && v.tipo !== 'CAPITAL' ? '' : 'disabled'}></label></div>${nota}</div>
        ${botones(boton('operar', 'Operar', 'ti-check', { p: 1, dis: !ok || (cuo && !sel.size) }), false, false)}`;
    }

    // ---------------- Acciones ----------------
    async function abrir(ctx, nid) {
      if (nid === id && h?.id === nid) return sincronizar(ctx);
      id = nid; h = null; rec = null; foco = null; sel = new Set(); tab = 'cuota'; v = {}; pintar(ctx);
      if (!cr() || !(await leer(ctx))) return;
      ubicar(siguiente()); pintar(ctx);
    }
    async function refrescar(ctx, reciboId) {
      const yo = id, r = await dato(ctx.sb.from('cre_creditos_resumen').select('*').eq('id', yo).single()), i = xs.findIndex((x) => x.id === yo); if (i >= 0) xs[i] = r;
      if (id !== yo || !(await leer(ctx))) return;
      ubicar(qFoco() || siguiente()); rec = h.recibos.find((x) => x.id === reciboId) || null; pintar(ctx);
    }
    const partes = (ctx) => { pintarCuotas(ctx, true); pintarRecibos(ctx); pintarForma(ctx); sincronizar(ctx); };
    const irCuota = (ctx, q, mantener = true) => { if (!q) return; tab = 'cuota'; ubicar(q); if (mantener) partes(ctx); else pintar(ctx); };
    async function operar(ctx) {
      const c = cr(), cs = C.camposPago(ctx, B), tipo = v.tipo;
      ctx.pDet.querySelectorAll('.crp-recibo [name]').forEach((el) => tomar(el, cs));
      const t = total(), m = !v.fecha ? 'Falta la fecha' : v.fecha > T0 ? 'La fecha no puede ser futura' : C.revisar(cs, v) || (t > 0 ? '' : 'Escribe cuánto se paga');
      if (m) return aviso(m);
      const mal = tipo === 'CUOTA' && CONC.find(([, k]) => num(v[`c_${k}`]) > debe(k)); if (mal) return aviso(`${mal[0]}: solo se deben ${Q(debe(mal[1]))}`);
      const f = C.formas(v, t), s = r2(['efectivo', 'cheque', 'deposito', 'transferencia'].reduce((a, k) => a + num(f[k]), 0)); if (s !== t) return aviso(`Las formas de pago suman ${Q(s)} y el recibo es de ${Q(t)}`);
      const tx = (v.concepto || '').trim() || null; let nid;
      if (tipo === 'CUOTA') nid = await C.rpc(ctx, 'cre_pagar_conceptos', { p_credito: c.id, p_fecha: v.fecha, p_lineas: lineas(), p_formas: f, p_concepto: tx }).catch((e) => { throw falta662(e); });
      else if (tipo === 'CAPITAL') nid = await C.rpc(ctx, 'cre_abonar_capital', { p_credito: c.id, p_valor: t, p_fecha: v.fecha, p_formas: f });
      else nid = await C.rpc(ctx, 'cre_recibo_libre', { p_asociado: c.asociado_id, p_movimiento: 'INGRESO', p_fecha: v.fecha, p_valores: Object.fromEntries(LIBRES.map(([, k]) => [k, num(v[`c_${k}`])])), p_concepto: tx || '', p_formas: f });
      tab = tipo === 'CUOTA' ? 'cuota' : 'todos'; v = {};
      await refrescar(ctx, nid); if (tipo === 'OTRO') await verLibre(ctx, nid);
      aviso(`Recibo ${rec ? `${rec.serie}-${rec.numero} ` : ''}operado`);
    }
    // Los pagos sin crédito (aportación, ahorro, ingreso) no son de una cuota: se leen aparte.
    async function verLibre(ctx, nid) { rec = { ...(await dato(ctx.sb.from('cre_recibos').select(`*, ${C.SEL_CUENTA}`).eq('id', nid).single())), nums: [] }; partes(ctx); }
    async function papeles(ctx) {
      const c = cr(), r = rec, docs = await C.leerTodo(() => ctx.sb.from('cre_documentos').select('*').eq('recibo_id', r.id).order('id'));
      const s = { organizacion_id: c.organizacion_id, localidad_id: c.localidad_id, asociado_id: c.asociado_id, solicitud_id: r.credito_id ? c.solicitud_id : null, credito_id: r.credito_id, recibo_id: r.id, codigo: `Recibo ${r.serie}-${r.numero}`, docs };
      const ib = (a, d, t, i, cls = '') => `<button type="button" class="icono-boton ${cls}" data-doc="${a}" data-i="${d.id}" title="${t}" aria-label="${t} ${esc(d.nombre)}">${icono(i)}</button>`;
      C.ventana({ titulo: 'Documentos de pago', sub: `Recibo ${r.serie}-${r.numero} · ${Q(r.valor)}`, html: () => `${docs.length ? `<div class="crp-docs">${docs.map((d) => `<div><span>${icono('ti-file')} <b>${esc(d.nombre)}</b><small>${esc(d.papeleria || '')}</small></span>${ib('doc_ver', d, 'Abrir', 'ti-eye')}${ctx.ed ? ib('doc_quitar', d, 'Quitar', 'ti-trash', 'cre-peligro') : ''}</div>`).join('')}</div>` : '<p class="tk-vacio">Sin documentos. Agrega la boleta de depósito, el cheque o la transferencia que respalda este recibo.</p>'}${ctx.ed ? `<p>${boton('x', 'Agregar documento', 'ti-upload', { p: 1 }).replace('data-a="x"', 'data-doc="doc_subir"')}</p>` : ''}` });
      document.querySelector('.cre-velo').addEventListener('click', async (e) => { const b = e.target.closest('[data-doc]'); if (!b) return; try { await C.accionDocumento(b.dataset.doc, b, ctx, B, s, () => { C.cerrar(); return papeles(ctx); }); } catch (x) { aviso(C.texto(x)); } });
    }
    // Pasa un control del recibo a v.
    function tomar(el, cs) {
      const k = el.name; if (k === 'total' || el.disabled) return;
      if (['tipo', 'fecha', 'concepto'].includes(k)) v[k] = el.value; else if (k.startsWith('c_')) v[k] = Math.max(0, r2(el.value)); else C.tomar(el, cs, v);
    }
    function totales(ctx) {
      const F = ctx.pDet.querySelector('.crp-recibo'); F.querySelector('[name="total"]').value = total().toFixed(2);
      F.querySelectorAll('[data-saldo]').forEach((d) => { const x = r2(debe(d.dataset.saldo) - num(v[`c_${d.dataset.saldo}`])); d.textContent = fmt.monto(x); d.classList.toggle('pc-rojo', x < 0); });
    }
    function buscar(ctx, b, t) {
      if (!t) return sincronizar(ctx);
      const k = b === 'credito' ? 'codigo' : 'asociado_nombre', ig = xs.filter((x) => x[k].toUpperCase() === t.toUpperCase()), ys = ig.length ? ig : C.buscar(xs, t, k);
      if (!ys.length) { aviso(b === 'credito' ? 'No hay un crédito con ese número' : 'No hay créditos con ese nombre'); return sincronizar(ctx); }
      if (b === 'credito' ? ys.length > 1 : new Set(ys.map((x) => x.asociado_id)).size > 1) return aviso(`Hay ${ys.length} créditos parecidos: elige uno de la lista`);
      // Entre los créditos del cliente, primero el que tiene algo que cobrar.
      const x = [...ys].sort((p, q) => vivo(q) - vivo(p) || num(q.vencido) - num(p.vencido))[0];
      return abrir(ctx, x.id).catch((e) => aviso(C.texto(e)));
    }

    C.pantalla(cont, {
      titulo: 'Recibos de pago', icono: 'ti-receipt-2', grupo: 'Créditos Cooperativa', empresa: () => { id = null; h = null; rec = null; foco = null; sel = new Set(); v = {}; },
      filtros: () => {
        const cl = [...new Map(xs.map((x) => [x.asociado_nombre, x.asociado_codigo])).entries()].sort((a, b) => a[0].localeCompare(b[0]));
        return [`<label class="campo"><span>Crédito</span><input data-b="credito" list="crp-cr" autocomplete="off" placeholder="Número de crédito"><datalist id="crp-cr">${xs.map((x) => `<option value="${esc(x.codigo)}">${esc(x.asociado_nombre)}</option>`).join('')}</datalist></label><label class="campo crp-cli"><span>Nombre del cliente</span><input data-b="cliente" list="crp-cl" autocomplete="off" placeholder="Escribe para buscar"><datalist id="crp-cl">${cl.map(([n, k]) => `<option value="${esc(n)}">No. ${esc(k)}</option>`).join('')}</datalist></label><label class="campo crp-cuo"><span>No. de cuota</span><select data-b="cuota"></select></label>`, ''];
      },
      cargar: async (ctx) => { [B, xs] = await Promise.all([C.base(ctx), C.deLoc(ctx, 'cre_creditos_resumen', 'codigo')]); h = null; if (id && !cr()) id = null; if (id && await leer(ctx)) ubicar(cuotas().find((q) => q.numero === n0) || siguiente()); },
      pintar,
      cambio: (e, ctx) => {
        const el = e.target, b = el.dataset.b;
        if (b === 'cuota') return irCuota(ctx, cuotas().find((q) => q.id === Number(el.value)), false);
        if (b) return buscar(ctx, b, el.value.trim());
        if (el.dataset.marca) { const i = Number(el.dataset.marca); if (el.checked) { sel.add(i); foco = i; } else sel.delete(i); sugerir(); return partes(ctx); }
        if (!el.name || !el.closest('.crp-recibo')) return;
        if (el.name === 'total') { repartir(num(el.value)); return pintarForma(ctx); }
        tomar(el, C.camposPago(ctx, B));
        if (el.name === 'tipo') { nuevo(v.tipo); pintarCuotas(ctx, true); return pintarForma(ctx); }
        if (el.name.startsWith('c_')) { el.value = num(v[el.name]).toFixed(2); return totales(ctx); }
        if (el.name === 'forma') pintarForma(ctx);
      },
      clic: (e, ctx) => {
        const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; return pintarRecibos(ctx); }
        const tr = e.target.closest('tbody tr[data-id]'); if (!tr || e.target.closest('input')) return;
        const i = Number(tr.dataset.id);
        if (tr.closest('.crp-cuotas')) irCuota(ctx, cuotas().find((q) => q.id === i));
        else if (tr.closest('.crp-recibos')) { rec = h.recibos.find((r) => r.id === i); partes(ctx); }
      },
      accion: async (a, el, ctx) => {
        if (a === 'credito') return abrir(ctx, Number(el.dataset.i));
        if (a === 'cuota') { irCuota(ctx, cuotas().find((q) => q.id === Number(el.dataset.i))); if (C.movil()) ctx.pDet.querySelector('.crp-recibo').scrollIntoView({ behavior: 'smooth' }); return; }
        if (a === 'operar') return operar(ctx);
        if (a === 'nuevo') return irCuota(ctx, num(qFoco()?.saldo) > 0 ? qFoco() : siguiente(), false);
        if (a === 'regresar') { if (rec) return irCuota(ctx, qFoco()); location.hash = `#/creditos/cre-creditos/${id}`; return; }
        if (a === 'imprimir') return C.recibo.imprimir(ctx, rec.id);
        if (a === 'papeles') return papeles(ctx);
        if (a === 'anular') { const r = rec; el.dataset.i = r.id; return C.recibo.accion('r_anular', el, ctx, B, [r], async () => { await refrescar(ctx, r.id); if (!r.credito_id) await verLibre(ctx, r.id); }); }
      }
    });
  };
})();
