// Créditos Cooperativa: Congelar crédito, Renegociar crédito y Movimiento de abonos a capital (script 669).
//   Las tres usan el diseño de Reversar pago: arriba el maestro (créditos o abonos) y abajo tres bloques con la operación,
//   cómo queda el crédito y su historial o partida. Antes de guardar se muestra el resultado calculado por el mismo proceso.
(function () {
  const C = window.CRE, { esc, fmt, num, r2, Q, icono, boton, marca, dato, aviso } = C;
  const dia = (f) => (f ? fmt.fechaDia(f) : ''), VIVOS = ['ACTIVO', 'JURÍDICO'];
  const falta669 = (e) => (['PGRST202', 'PGRST205', '42P01'].includes(e?.code) && /cre_(operar_credito|renegociar|abonos_capital)/.test(e.message || '') ? new Error('Falta instalar el script 669 (Congelar, renegociar y abonos a capital) en Supabase.') : e);
  const rpc = (ctx, f, a) => C.rpc(ctx, f, a).catch((e) => { throw falta669(e); });
  const seguro = (p) => Promise.resolve(p).catch((e) => aviso(C.texto(e)));
  const enlace = (id, t = 'Ver crédito') => `<a class="boton secundario-sm" href="#/creditos/cre-creditos/${id}">${icono('ti-external-link')} ${t}</a>`;
  const cabeza = (chico, grande, est, mas = '') => `<header class="cas-cab"><div><small>${esc(chico)}</small><h4>${esc(grande)}</h4></div>${est ? marca(est) : ''}${mas}</header>`;
  const cuerpo = (enc, kpis, m, d) => `<div class="cre-panel"><div class="crv-enc"><header class="cre-cab"><div>${enc}</div></header><div class="ec-kpis">${kpis}</div></div><div class="crv-tres"><section class="crp-cuotas cre-tabla" aria-label="${m}"></section><div class="crv-det ${d}"><form class="crv crv-t crv-rec" novalidate autocomplete="off"></form><section class="crv crv-t crv-cam"></section><section class="crv crv-t cas-caja"></section></div></div></div>`;
  const filas = (cab, xs) => `<div class="crv-ancho"><table class="crp-conceptos"><thead><tr>${cab.map(([t, n]) => `<th${n ? ' class="num"' : ''}>${t}</th>`).join('')}</tr></thead><tbody>${xs.map((f) => `<tr class="${f.cls || ''}">${f.v.map((v, i) => `<td${cab[i][1] ? ' class="num"' : ''}>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const irDetalle = (ctx) => { if (C.movil()) ctx.pDet.querySelector('.crv')?.scrollIntoView({ behavior: 'smooth' }); };
  const alEnviar = (cont) => cont.addEventListener('submit', (e) => { if (e.target.closest('.crv')) e.preventDefault(); });

  // ---------------- 346 · Congelar crédito ----------------
  window.PANTALLAS['cre-congelar'] = (cont, _m, extra) => {
    let cs = [], B, sel = Number(extra) || null, v = {}, previa = null, evs = null, turno = 0;
    const uno = () => cs.find((c) => c.id === sel), congelado = (c) => !!c?.congelado_en;
    const visibles = (f) => C.buscar(cs.filter((c) => VIVOS.includes(c.estado) && (f.ver === 'CONGELADOS' ? congelado(c) : f.ver === 'VENCIDOS' ? !congelado(c) && num(c.cuotas_vencidas) : true) || c.id === f.sel), f.q, 'codigo', 'asociado_codigo', 'asociado_nombre');
    const campos = () => [{ k: 'fecha', t: 'Congelar al', tipo: 'fecha', max: C.hoy(), req: true, ancho: 1, si: () => !congelado(uno()) }, { k: 'motivo', t: 'Motivo', req: true, max: 300, ancho: congelado(uno()) ? 4 : 3 }];
    const cols = [['Crédito', 'texto', (c) => c.codigo], ['Asociado', 'texto', (c) => c.asociado_nombre], ['Tipo de crédito', 'texto', (c) => C.nombreDe(B.tipos, c.tipo_id)], ['Días de atraso', 'entero', (c) => num(c.dias_mora)], ['Cuotas vencidas', 'entero', (c) => num(c.cuotas_vencidas)], ['Saldo de capital', 'monto', (c) => num(c.capital_pendiente)], ['Mora y gastos', 'monto', (c) => r2(num(c.mora_pendiente) + num(c.gastos_pendiente))], ['Para ponerse al día', 'monto', (c) => num(c.vencido)], ['Congelado', 'texto', (c) => dia(c.congelado_en)], ['Estado', 'texto', (c) => c.situacion, (c) => marca(c.situacion)]];
    function maestro(ctx, mantener) { const s = ctx.pDet.querySelector('.crp-cuotas'); if (s) C.tabla(s, cols, ctx.vis, { clic: true, sel, mantener, ver: (c) => c.id === sel, vacio: 'No hay créditos con ese filtro.' }); }
    async function calcular(ctx) {
      const c = uno(), t = ++turno; previa = null; panel(ctx); if (!c || !ctx.ed || (!congelado(c) && !v.fecha)) return;
      const p = await rpc(ctx, 'cre_operar_credito', { p_accion: congelado(c) ? 'DESCONGELAR' : 'CONGELAR', p_credito: c.id, p_datos: congelado(c) ? {} : { fecha: v.fecha }, p_motivo: null, p_confirmar: false }).catch((e) => ({ error: C.texto(e) }));
      if (t === turno) { previa = p; panel(ctx); }
    }
    async function historial(ctx) {
      const id = sel; evs = null; if (!id) return;
      const xs = await C.leerTodo(() => ctx.sb.from('cre_eventos').select('*').eq('credito_id', id).in('evento', ['CONGELAR', 'DESCONGELAR']).order('id', { ascending: false })); if (id === sel) { evs = xs; panel(ctx); }
    }
    function elegir(ctx, id) { sel = id; ctx.f.sel = id; v = { fecha: C.hoy(), motivo: '' }; evs = null; maestro(ctx, true); return Promise.all([calcular(ctx), historial(ctx)]); }
    function panel(ctx) {
      const F = ctx.pDet.querySelector('.crv-rec'), G = ctx.pDet.querySelector('.crv-cam'), H = ctx.pDet.querySelector('.cas-caja'), c = uno(); if (!F) return;
      if (!c) { F.innerHTML = '<p class="tk-vacio">Elige un crédito.</p>'; G.innerHTML = H.innerHTML = ''; return; }
      const z = congelado(c), foco = document.activeElement?.name, listo = ctx.ed && previa && !previa.error;
      F.innerHTML = `${cabeza(`Asociado ${c.asociado_codigo} · ${c.asociado_nombre}`, `${z ? 'Descongelar' : 'Congelar'} ${c.codigo}`, c.situacion)}
        ${C.datos([['Monto autorizado', Q(c.monto)], ['Interés anual', `${num(c.tasa)} %`], ['Cuotas pagadas', `${c.pagadas} de ${c.cuotas}`], z ? ['Congelado desde', dia(c.congelado_en)] : ['Próximo pago', dia(c.proxima)]])}
        ${ctx.ed ? C.formulario(campos(), v) : '<p class="cre-aviso">Tu rol solo permite consultar.</p>'}<p class="cre-info">${z ? 'El crédito vuelve a estar activo: se le pueden operar pagos y la mora se calcula de nuevo.' : 'Se calcula la mora de las cuotas atrasadas a esa fecha, deja de acumular y el crédito pasa a jurídico. Mientras esté congelado no se le opera ningún movimiento.'}</p>
        <aside class="crp-botones">${ctx.ed ? boton('operar', z ? 'Descongelar crédito' : 'Congelar crédito', z ? 'ti-flame' : 'ti-snowflake', { p: 1, dis: !listo }) : ''}${enlace(c.id)}</aside>`;
      if (foco) F.querySelector(`[name="${foco}"]`)?.focus();
      G.innerHTML = previa?.error ? `<p class="cre-aviso">${esc(previa.error)}</p>` : previa ? previa.cuotas.length ? C.vistaCambios(previa) : `<h5>Cómo queda el crédito</h5><p class="cre-info">Las cuotas no cambian de valor.</p>${C.vistaTotales(previa)}` : ctx.ed ? '<p class="tk-vacio">Calculando cómo quedará…</p>' : '';
      H.innerHTML = `<h5>Historial de congelamientos</h5>${evs ? evs.length ? filas([['Fecha'], ['Movimiento'], ['Detalle'], ['Usuario']], evs.slice(0, 5).map((x) => ({ v: [dia(x.fecha), x.evento === 'CONGELAR' ? 'Congelado' : 'Descongelado', `<span class="crm-det" title="${esc(x.descripcion)}">${esc(x.descripcion.replace(/^.*?Motivo: /, ''))}</span>`, esc(x.creado_por_nombre || '')] }))) : `<p class="tk-vacio">${z ? 'Se congeló en el sistema anterior.' : 'Este crédito no se ha congelado.'}</p>` : '<p class="tk-vacio">Cargando…</p>'}`;
    }
    C.pantalla(cont, {
      titulo: 'Congelar crédito', icono: 'ti-snowflake', grupo: 'Créditos Cooperativa', f: { ver: extra ? 'TODOS' : 'VENCIDOS', sel }, empresa: () => { sel = null; },
      filtros: () => [`${C.fSel('ver', 'Créditos', [['VENCIDOS', 'Con cuotas vencidas'], ['CONGELADOS', 'Congelados'], ['TODOS', 'Todos los vigentes']])}${C.fBuscar('Crédito o asociado')}`, C.EXP],
      cargar: async (ctx) => { [B, cs] = await Promise.all([C.base(ctx), C.deLoc(ctx, 'cre_creditos_resumen', 'codigo')]); cs.sort((a, b) => num(b.dias_mora) - num(a.dias_mora) || a.codigo.localeCompare(b.codigo)); },
      pintar: async (ctx, f) => {
        const ys = ctx.vis = visibles({ ...f, sel: f.q || f.tocado ? null : sel }), z = cs.filter((c) => VIVOS.includes(c.estado) && congelado(c)); f.tocado = true;
        ctx.pDet.innerHTML = cuerpo(`<h3>${f.ver === 'CONGELADOS' ? 'Créditos congelados' : f.ver === 'VENCIDOS' ? 'Créditos con cuotas vencidas' : 'Créditos vigentes'}</h3><small>Elige el crédito y revisa cómo queda antes de confirmar</small>`, `${C.kpi('Créditos', ys.length)}${C.kpi('Saldo de capital', Q(ys.reduce((t, c) => r2(t + num(c.capital_pendiente)), 0)))}${C.kpi('Para ponerse al día', Q(ys.reduce((t, c) => r2(t + num(c.vencido)), 0)), 'cre-rojo')}${C.kpi('Congelados', z.length)}`, 'Créditos', '');
        await elegir(ctx, ys.some((c) => c.id === sel) ? sel : ys[0]?.id ?? null);
      },
      cambio: (e, ctx) => { const c = C.tomar(e.target, campos(), v); if (c?.k === 'fecha') seguro(calcular(ctx)); },
      clic: (e, ctx) => { const tr = e.target.closest('.crp-cuotas tbody tr[data-id]'); if (tr) { seguro(elegir(ctx, Number(tr.dataset.id))); irDetalle(ctx); } },
      accion: async (a, el, ctx) => {
        if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo: 'Créditos para congelar', filas: ctx.vis, cols });
        if (a !== 'operar') return; const c = uno(), z = congelado(c);
        ctx.pDet.querySelectorAll('.crv-rec [name]').forEach((x) => C.tomar(x, campos(), v)); const m = C.revisar(campos(), v); if (m) { ctx.pDet.querySelector('.crv-rec [name="motivo"]')?.focus(); return aviso(m); }
        if (!confirm(z ? `¿Descongelar el crédito ${c.codigo}? Vuelve a estar activo.` : `¿Congelar el crédito ${c.codigo} al ${dia(v.fecha)}? Pasa a jurídico y no se le opera ningún movimiento hasta descongelarlo.`)) return;
        await rpc(ctx, 'cre_operar_credito', { p_accion: z ? 'DESCONGELAR' : 'CONGELAR', p_credito: c.id, p_datos: z ? {} : { fecha: v.fecha }, p_motivo: v.motivo, p_confirmar: true });
        aviso(`Crédito ${c.codigo} ${z ? 'descongelado' : 'congelado'}`); const n = await dato(ctx.sb.from('cre_creditos_resumen').select('*').eq('id', c.id).single()); cs[cs.findIndex((x) => x.id === c.id)] = n; ctx.f.tocado = false; await ctx.pintar();
      }
    });
    alEnviar(cont);
  };

  // ---------------- 348 · Renegociar crédito ----------------
  window.PANTALLAS['cre-renegociar'] = (cont, _m, extra) => {
    let cs = [], B, as = [], aid = null, sel = [], v = {}, previa = null, turno = 0, espera, cx = Number(extra) || null;
    const suyos = () => cs.filter((c) => c.asociado_id === aid && VIVOS.includes(c.estado)), eleg = () => cs.filter((c) => sel.includes(c.id)), base1 = () => eleg()[0];
    const campos = () => [{ k: 'tipo_id', t: 'Tipo de crédito', tipo: 'sel', op: (x) => B.op(B.tipos, x.tipo_id), req: true, ancho: 2 }, { k: 'amortizacion_id', t: 'Amortización', tipo: 'sel', op: (x) => B.op(B.amort, x.amortizacion_id), req: true, ancho: 2 }, { k: 'destino_id', t: 'Destino', tipo: 'sel', op: (x) => B.lista('DESTINO', x.destino_id) }, { k: 'garantia_id', t: 'Garantía', tipo: 'sel', op: (x) => B.lista('GARANTÍA', x.garantia_id) },
      { k: 'monto', t: 'Monto nuevo Q', tipo: 'num', dec: 2, nulo: true, ph: 'Lo que se cancela' }, { k: 'cuotas', t: 'Cuotas', tipo: 'num', req: 'mayor' }, { k: 'tasa', t: '% interés anual', tipo: 'num' }, { k: 'tasa_mora', t: '% mora anual', tipo: 'num' },
      { k: 'fecha', t: 'Fecha', tipo: 'fecha', max: C.hoy(), req: true }, { k: 'primera_cuota', t: 'Primera cuota', tipo: 'fecha', req: true }, { k: 'exonera_interes', t: 'Exonerar interés vencido', tipo: 'check', ancho: 2 }, { k: 'exonera_mora', t: 'Exonerar mora y gastos', tipo: 'check', ancho: 2 }, { k: 'comision', t: 'Comisión Q', tipo: 'num', dec: 2 }, { k: 'honorarios', t: 'Honorarios Q', tipo: 'num', dec: 2 }, { k: 'observaciones', t: 'Motivo u observaciones', req: true, ancho: 2, max: 300 }];
    const cobro = (c) => r2(num(c.mora_pendiente) + num(c.gastos_pendiente));
    const cols = [['', 'texto', () => '', (c) => `<input type="checkbox" data-cr="${c.id}" ${sel.includes(c.id) ? 'checked' : ''} aria-label="Renegociar ${esc(c.codigo)}">`], ['Crédito', 'texto', (c) => c.codigo], ['Tipo de crédito', 'texto', (c) => C.nombreDe(B.tipos, c.tipo_id)], ['Fecha', 'texto', (c) => dia(c.fecha)], ['Autorizado', 'monto', (c) => num(c.monto)], ['% anual', 'numero', (c) => num(c.tasa)], ['Cuotas', 'texto', (c) => `${c.pagadas} de ${c.cuotas}`], ['Saldo de capital', 'monto', (c) => num(c.capital_pendiente)], ['Interés vencido', 'monto', (c) => num(c.interes_vencido)], ['Mora y gastos', 'monto', cobro], ['Estado', 'texto', (c) => c.situacion, (c) => marca(c.situacion)]];
    const maestro = (ctx, mantener) => { const s = ctx.pDet.querySelector('.crp-cuotas'); if (s) C.tabla(s, cols, suyos(), { clic: true, mantener, clase: (c) => (sel.includes(c.id) ? 'actual' : ''), vacio: 'El asociado no tiene créditos activos.' }); };
    const datos = () => Object.fromEntries(campos().map((c) => [c.k, v[c.k] ?? null]));
    async function calcular(ctx) {
      const t = ++turno; previa = null; lados(ctx); if (!sel.length || !ctx.ed || !(num(v.cuotas) > 0) || !v.fecha || !v.primera_cuota) return;
      const p = await rpc(ctx, 'cre_renegociar', { p_creditos: sel, p_datos: datos(), p_confirmar: false }).catch((e) => ({ error: C.texto(e) })); if (t === turno) { previa = p; lados(ctx); }
    }
    function proponer() { const c = base1(); if (c) v = { tipo_id: c.tipo_id, amortizacion_id: c.amortizacion_id, destino_id: c.destino_id, garantia_id: c.garantia_id, tasa: num(c.tasa), tasa_mora: num(c.tasa_mora), cuotas: Math.max(1, c.cuotas - c.pagadas), monto: null, fecha: C.hoy(), primera_cuota: C.sumaMeses(C.hoy(), 1), comision: 0, honorarios: 0, exonera_interes: false, exonera_mora: false, observaciones: v.observaciones || '' }; }
    async function elegir(ctx, ids) { const antes = sel[0]; sel = ids; if (sel[0] !== antes || !v.fecha) proponer(); maestro(ctx, true); forma(ctx); await calcular(ctx); }
    function forma(ctx) {
      const F = ctx.pDet.querySelector('.crv-rec'); if (!F) return; if (!sel.length) { F.innerHTML = '<p class="tk-vacio">Marca el crédito que se renegocia.</p>'; return; }
      F.innerHTML = `${cabeza(`Se cancela ${eleg().map((c) => c.codigo).join(', ')}`, 'Condiciones nuevas')}${ctx.ed ? C.formulario(campos(), v) : '<p class="cre-aviso">Tu rol solo permite consultar.</p>'}<aside class="crp-botones">${ctx.ed ? boton('renegociar', 'Renegociar crédito', 'ti-refresh', { p: 1, dis: true }) : ''}${enlace(sel[0], 'Ver crédito actual')}</aside>`;
    }
    function lados(ctx) {
      const G = ctx.pDet.querySelector('.crv-cam'), H = ctx.pDet.querySelector('.cas-caja'), b = ctx.pDet.querySelector('[data-a="renegociar"]'), p = previa; if (!G) return; if (b) b.disabled = !p || !!p.error;
      if (!sel.length) { G.innerHTML = H.innerHTML = ''; return; }
      if (!p || p.error) { G.innerHTML = p?.error ? `<p class="cre-aviso">${esc(p.error)}</p>` : ctx.ed ? '<p class="tk-vacio">Calculando cómo quedará…</p>' : ''; H.innerHTML = ''; return; }
      const c = base1(), nom = (l, id) => C.nombreDe(l, id) || '—', dif = (t, a, d) => ({ v: [t, esc(String(a)), a === d ? esc(String(d)) : `<b>${esc(String(d))}</b>`] });
      G.innerHTML = `<h5>Lo que se cancela</h5>${filas([['Crédito'], ['Capital', 1], ['Interés', 1], ['Mora', 1], ['Total Q', 1]], p.creditos.map((x) => ({ v: [esc(x.codigo), fmt.monto(num(x.capital)), fmt.monto(num(x.interes)), fmt.monto(num(x.mora)), `<b>${fmt.monto(num(x.total))}</b>`] })))}
        <h5>Liquidación del crédito nuevo</h5><dl class="crv-tot">${[['Monto nuevo', p.monto], ['Menos: cancelación de créditos', p.cancelado], ['Menos: comisión y honorarios', r2(num(v.comision) + num(v.honorarios))], ['Líquido al asociado', p.liquido]].filter(([, x], i) => i !== 2 || num(x)).map(([t, x]) => `<div><dt>${t}</dt><dd><b>${Q(x)}</b></dd></div>`).join('')}<div><dt>Garantías que se copian</dt><dd><b>${p.garantias}</b></dd></div></dl>`;
      H.innerHTML = `<h5>Condición actual y nueva · ${esc(p.codigo)}</h5>${filas([['Condición'], ['Actual'], ['Nueva']], [dif('Tipo de crédito', nom(B.tipos, c.tipo_id), nom(B.tipos, v.tipo_id)), dif('Amortización', nom(B.amort, c.amortizacion_id), nom(B.amort, v.amortizacion_id)), dif('Destino', B.n(c.destino_id) || '—', B.n(v.destino_id) || '—'), dif('Garantía', B.n(c.garantia_id) || '—', B.n(v.garantia_id) || '—'), dif('Interés anual', `${num(c.tasa)} %`, `${num(v.tasa)} %`), dif('Cuotas por pagar', c.cuotas - c.pagadas, num(p.n))])}
        <dl class="crv-tot">${[['Primera cuota', `${dia(p.plan[0].fecha_pago)} · ${Q(p.plan[0].total)}`], ['Última cuota', `${dia(p.plan.at(-1).fecha_pago)} · ${Q(p.plan.at(-1).total)}`], ['Interés total', Q(p.interes)]].map(([t, x]) => `<div><dt>${t}</dt><dd><b>${x}</b></dd></div>`).join('')}</dl>`;
    }
    function dibujar(ctx) {
      const i = ctx.pFil.querySelector('[data-b="asociado"]'), a = as.find((x) => x.id === aid); if (i) i.value = a ? `${a.codigo} · ${a.nombre}` : '';
      if (!a) { ctx.pDet.innerHTML = ctx.vacio('Elige el asociado para ver los créditos que se pueden renegociar.', 'ti-refresh'); return; }
      const ys = suyos(), s = (k) => Q(ys.reduce((t, c) => r2(t + num(c[k])), 0));
      ctx.pDet.innerHTML = cuerpo(`<h3>${esc(a.codigo)} · ${esc(a.nombre)}</h3><small>${ys.length} crédito(s) vigente(s) · se pueden unir varios en uno nuevo</small>`, `${C.kpi('Saldo de capital', s('capital_pendiente'))}${C.kpi('Para ponerse al día', s('vencido'), 'cre-rojo')}`, 'Créditos del asociado', 'crm-ancho'); maestro(ctx); forma(ctx); lados(ctx);
    }
    async function abrir(ctx, a, c) { aid = a; v = {}; previa = null; const ys = suyos(); sel = c ? [c] : ys[0] ? [ys[0].id] : []; proponer(); dibujar(ctx); if (sel.length) await calcular(ctx); }
    function buscar(ctx, t) {
      if (!t) return abrir(ctx, null); const T = t.toUpperCase(), c = cs.find((x) => x.codigo.toUpperCase() === T && VIVOS.includes(x.estado)); if (c) return abrir(ctx, c.asociado_id, c.id);
      const ig = as.filter((a) => `${a.codigo} · ${a.nombre}`.toUpperCase() === T || a.codigo.toUpperCase() === T), ys = ig.length ? ig : C.buscar(as, t, 'codigo', 'nombre'); if (ys.length === 1) return abrir(ctx, ys[0].id);
      aviso(ys.length ? `Hay ${ys.length} asociados parecidos: elige uno de la lista` : 'No hay un asociado con créditos vigentes con ese nombre o código');
    }
    C.pantalla(cont, {
      titulo: 'Renegociar crédito', icono: 'ti-refresh', grupo: 'Créditos Cooperativa', empresa: () => { aid = null; sel = []; v = {}; previa = cx = null; },
      filtros: () => [`<label class="campo crp-cli"><span>Asociado</span><input data-b="asociado" list="crm-as" autocomplete="off" placeholder="Nombre, código o crédito"><datalist id="crm-as">${as.map((a) => `<option value="${esc(`${a.codigo} · ${a.nombre}`)}">`).join('')}</datalist></label>`, ''],
      cargar: async (ctx) => { [B, cs] = await Promise.all([C.base(ctx), C.deLoc(ctx, 'cre_creditos_resumen', 'codigo')]); as = [...new Map(cs.filter((c) => VIVOS.includes(c.estado)).map((c) => [c.asociado_id, { id: c.asociado_id, codigo: c.asociado_codigo, nombre: c.asociado_nombre }])).values()].sort((a, b) => a.nombre.localeCompare(b.nombre)); },
      pintar: async (ctx) => { const c = cx && cs.find((x) => x.id === cx && VIVOS.includes(x.estado)); cx = null; if (c) return abrir(ctx, c.asociado_id, c.id); dibujar(ctx); },
      cambio: (e, ctx) => {
        const el = e.target; if (el.dataset.b === 'asociado') return seguro(buscar(ctx, el.value.trim()));
        if (el.dataset.cr) { const id = Number(el.dataset.cr); return seguro(elegir(ctx, el.checked ? [...sel, id] : sel.filter((x) => x !== id))); }
        const c = C.tomar(el, campos(), v); if (!c || c.k === 'observaciones') return;
        if (c.k === 'tipo_id') { const t = B.tipos.find((x) => x.id === v.tipo_id); if (t?.amortizacion_id) { v.amortizacion_id = t.amortizacion_id; const s = ctx.pDet.querySelector('.crv-rec [name="amortizacion_id"]'); if (s) s.value = String(v.amortizacion_id); } }
        if (c.k === 'fecha' && v.fecha) { v.primera_cuota = C.sumaMeses(v.fecha, 1); const s = ctx.pDet.querySelector('.crv-rec [name="primera_cuota"]'); if (s) s.value = v.primera_cuota; }
        clearTimeout(espera); espera = setTimeout(() => seguro(calcular(ctx)), 150);
      },
      clic: (e, ctx) => { const tr = e.target.closest('.crp-cuotas tbody tr[data-id]'); if (tr && !e.target.closest('input')) { seguro(elegir(ctx, [Number(tr.dataset.id)])); irDetalle(ctx); } },
      accion: async (a, el, ctx) => {
        if (a !== 'renegociar') return; ctx.pDet.querySelectorAll('.crv-rec [name]').forEach((x) => C.tomar(x, campos(), v)); const m = C.revisar(campos(), v); if (m) return aviso(m);
        const p = await rpc(ctx, 'cre_renegociar', { p_creditos: sel, p_datos: datos(), p_confirmar: false });
        if (!confirm(`¿Renegociar ${p.creditos.map((x) => x.codigo).join(', ')}? Se cancela con ${Q(p.cancelado)} y se abre un crédito nuevo por ${Q(p.monto)} a ${p.n} cuotas.`)) return;
        const n = await rpc(ctx, 'cre_renegociar', { p_creditos: sel, p_datos: datos(), p_confirmar: true }); aviso(`Crédito ${n.codigo} creado por renegociación`); location.hash = `#/creditos/cre-creditos/${n.credito}`;
      }
    });
    alEnviar(cont);
  };

  // ---------------- 350 · Movimiento de abonos a capital ----------------
  window.PANTALLAS['cre-abonos-capital'] = (cont, _m, extra) => {
    let ms = [], cs = [], B, sel = null, nuevo = null, previa = null, turno = 0, espera, cx = Number(extra) || null;
    const cre = (id) => cs.find((c) => c.id === id), uno = () => ms.find((m) => m.id === sel), an = (m) => m.estado === 'ANULADO';
    const FORMAS = [['Efectivo', 'efectivo'], ['Cheque', 'cheque'], ['Depósito', 'deposito'], ['Transferencia', 'transferencia'], ['Compensado', 'compensado']];
    // Un credito_id sin número propio: el saldo que quedó es el de hoy más el capital cobrado después.
    const poner = () => ms.forEach((m) => { const c = cre(m.credito_id); m.credito = c?.codigo || ''; m.asociado = c?.asociado_nombre || ''; m.codigo = c?.asociado_codigo || ''; m.num = `${m.serie}-${m.numero}`; m.forma = FORMAS.filter(([, k]) => num(m[k])).map(([t]) => t).join(', '); m.actual = an(m) || !c ? null : r2(num(c.capital_pendiente) + num(m.capital_posterior)); m.anterior = m.actual == null ? null : r2(m.actual + num(m.capital)); });
    const monto = (k) => (m) => (m[k] == null ? '' : m[k]), cols = [['Fecha', 'texto', (m) => dia(m.fecha)], ['Recibo', 'texto', (m) => m.num], ['Físico', 'texto', (m) => m.recibo_fisico], ['Crédito', 'texto', (m) => m.credito], ['Asociado', 'texto', (m) => m.asociado], ['Capital anterior', 'monto', monto('anterior')], ['Abono Q', 'monto', (m) => (an(m) ? 0 : num(m.capital)), (m) => `<b>${fmt.monto(an(m) ? 0 : num(m.capital))}</b>`], ['Capital actual', 'monto', monto('actual')], ['Forma de pago', 'texto', (m) => m.forma], ['Usuario', 'texto', (m) => m.creado_por_nombre], ['Estado', 'texto', (m) => m.estado, (m) => marca(m.estado)]];
    const vivos = () => cs.filter((c) => VIVOS.includes(c.estado) && !c.congelado_en && num(c.capital_pendiente) > 0);
    const campos = (ctx) => [{ k: 'credito', t: 'Crédito', tipo: 'lista', op: vivos().map((c) => [c.id, `${c.codigo} · ${c.asociado_nombre}`]), req: true, ancho: 2 }, { k: 'valor', t: 'Abono a capital Q', tipo: 'num', dec: 2, req: 'mayor' }, { k: 'fecha', t: 'Fecha', tipo: 'fecha', max: C.hoy(), req: true }, ...C.camposPago(ctx, B)];
    const maestro = (ctx, mantener) => { const s = ctx.pDet.querySelector('.crp-cuotas'); if (s) C.tabla(s, cols, ctx.vis, { clic: true, sel: nuevo ? -1 : sel, mantener, ver: (m) => m.id === sel, clase: (m) => (an(m) ? 'crv-anulado' : ''), vacio: 'No hay abonos a capital con ese filtro.' }); };
    async function calcular(ctx) {
      const t = ++turno; previa = null; cambios(ctx); if (!nuevo?.credito || !(num(nuevo.valor) > 0) || !nuevo.fecha) return;
      const p = await rpc(ctx, 'cre_operar_credito', { p_accion: 'CAPITAL', p_credito: nuevo.credito, p_datos: { valor: r2(nuevo.valor), fecha: nuevo.fecha }, p_motivo: null, p_confirmar: false }).catch((e) => ({ error: C.texto(e) })); if (t === turno) { previa = p; cambios(ctx); }
    }
    function forma(ctx) {
      const F = ctx.pDet.querySelector('.crv-rec'); if (!F) return; const m = uno();
      if (nuevo) F.innerHTML = `${cabeza('Se recalculan las cuotas que aún no vencen', 'Nuevo abono a capital')}${C.formulario(campos(ctx), nuevo)}<aside class="crp-botones">${boton('operar', 'Operar abono', 'ti-check', { p: 1, dis: !previa || !!previa.error })}${boton('cancelar', 'Cancelar', 'ti-x')}</aside>`;
      else if (!m) F.innerHTML = `<p class="tk-vacio">Elige un abono.</p>${ctx.ed ? `<aside class="crp-botones">${boton('nuevo', 'Nuevo abono', 'ti-plus', { p: 1 })}</aside>` : ''}`;
      else F.innerHTML = `${cabeza(`Recibo ${m.num} · crédito ${m.credito}`, `Abono a capital de ${Q(m.capital)}`, m.estado)}${C.datos([['Fecha', dia(m.fecha)], ['Recibo físico', m.recibo_fisico], ['Forma de pago', m.forma], ['Usuario', m.creado_por_nombre], ['Capital anterior', m.anterior == null ? '' : Q(m.anterior)], ['Capital actual', m.actual == null ? '' : Q(m.actual)], ['Documento', m.documento], ['Cuenta bancaria', C.cuentaRecibo(m, true)]])}
        <p class="cre-info">${esc(m.concepto || '')}${an(m) && m.motivo_anulacion ? `<br><b>Anulado:</b> ${esc(m.motivo_anulacion)}` : ''}</p><aside class="crp-botones">${ctx.ed ? boton('nuevo', 'Nuevo abono', 'ti-plus', { p: 1 }) : ''}${boton('imprimir', 'Imprimir recibo', 'ti-printer')}${enlace(m.credito_id)}${ctx.ed && !an(m) ? `<a class="boton secundario-sm" href="#/creditos/cre-reversar-pago/${m.credito_id}">${icono('ti-arrow-back-up-double')} Reversar</a>` : ''}</aside>`;
    }
    function cambios(ctx) {
      const G = ctx.pDet.querySelector('.crv-cam'), H = ctx.pDet.querySelector('.cas-caja'), m = uno(); if (!G) return;
      if (nuevo) {
        const b = ctx.pDet.querySelector('[data-a="operar"]'), ya = nuevo.credito && num(nuevo.valor) > 0; if (b) b.disabled = !previa || !!previa.error; delete H.dataset.op;
        G.innerHTML = previa?.error ? `<p class="cre-aviso">${esc(previa.error)}</p>` : previa ? C.vistaCambios(previa) : `<p class="tk-vacio">${ya ? 'Calculando cómo quedará…' : 'Elige el crédito y escribe el abono para ver cómo queda.'}</p>`;
        H.innerHTML = '<h5>Contabilización</h5><p class="cre-info">La partida del recibo se genera sola al operar el abono.</p>'; return;
      }
      if (!m) { G.innerHTML = H.innerHTML = ''; return; }
      const xs = ms.filter((x) => x.credito_id === m.credito_id), i = xs.indexOf(m), desde = Math.max(0, Math.min(i - 3, xs.length - 7)), c = cre(m.credito_id);
      G.innerHTML = `<h5>Movimiento del crédito ${esc(m.credito)} (${xs.length})</h5>${filas([['Fecha'], ['Recibo'], ['Anterior', 1], ['Abono', 1], ['Actual', 1]], xs.slice(desde, desde + 7).map((x) => ({ cls: `${x.id === m.id ? 'crm-act' : ''} ${an(x) ? 'crv-anulado' : ''}`, v: [dia(x.fecha), esc(x.num), x.anterior == null ? '' : fmt.monto(x.anterior), fmt.monto(an(x) ? 0 : num(x.capital)), x.actual == null ? 'Anulado' : fmt.monto(x.actual)] })))}
        ${c ? `<dl class="crv-tot">${[['Monto autorizado', c.monto], ['Total de abonos a capital', xs.filter((x) => !an(x)).reduce((t, x) => r2(t + num(x.capital)), 0)], ['Saldo de capital hoy', c.capital_pendiente]].map(([t, x]) => `<div><dt>${t}</dt><dd><b>${Q(x)}</b></dd></div>`).join('')}</dl>` : ''}`;
      C.verAsiento(ctx, H, 'RECIBO', m.id, `Contabilización · recibo ${m.num}`, true);
    }
    const elegir = (ctx, id) => { sel = id; nuevo = previa = null; turno++; maestro(ctx, true); forma(ctx); cambios(ctx); };
    async function leer(ctx) {
      ms = await C.leerTodo(() => ctx.sb.from('cre_abonos_capital').select('*').eq('localidad_id', ctx.sel.loc).order('fecha', { ascending: false }).order('creado_en', { ascending: false }).order('id', { ascending: false })).catch((e) => { throw falta669(e); });
      await ctx.bancosListos; ms.forEach((m) => { const b = B.bancarias.find((x) => x.id === m.cuenta_bancaria_id); if (b) m.cuentas_bancarias = { numero: b.numero, bancos: ctx.banco?.(b.banco_id) || null }; }); poner();
    }
    C.pantalla(cont, {
      titulo: 'Movimiento de abonos a capital', icono: 'ti-arrow-down-circle', grupo: 'Créditos Cooperativa', f: { desde: cx ? '' : `${C.hoy().slice(0, 4)}-01-01`, hasta: '', estado: '' }, empresa: () => { sel = nuevo = previa = cx = null; },
      filtros: () => [`${C.fFecha('desde', 'Desde')}${C.fFecha('hasta', 'Hasta')}${C.fSel('estado', 'Estado', [['OPERADO', 'Operados'], ['ANULADO', 'Anulados']], { todos: 'Todos' })}${C.fBuscar('Crédito, asociado o recibo')}`, C.EXP],
      cargar: async (ctx, f) => { [B, cs] = await Promise.all([C.base(ctx), C.deLoc(ctx, 'cre_creditos_resumen', 'codigo')]); await leer(ctx); if (cx) { f.q = cre(cx)?.codigo || ''; cx = null; } },
      pintar: async (ctx, f) => {
        const ys = ctx.vis = C.buscar(ms.filter((m) => (!f.desde || m.fecha >= f.desde) && (!f.hasta || m.fecha <= f.hasta) && (!f.estado || m.estado === f.estado)), f.q, 'credito', 'asociado', 'codigo', 'num', 'recibo_fisico'), op = ys.filter((m) => !an(m));
        ctx.pDet.innerHTML = cuerpo('<h3>Abonos a capital</h3><small>Capital anterior, abono y capital que quedó en cada movimiento</small>', `${C.kpi('Abonos operados', op.length)}${C.kpi('Total abonado', Q(op.reduce((t, m) => r2(t + num(m.capital)), 0)))}${C.kpi('Créditos', new Set(op.map((m) => m.credito_id)).size)}`, 'Movimientos', '');
        if (!ys.some((m) => m.id === sel)) sel = ys[0]?.id ?? null; maestro(ctx); forma(ctx); if (nuevo) await calcular(ctx); else cambios(ctx);
      },
      cambio: (e, ctx) => {
        if (!nuevo) return; const c = C.tomar(e.target, campos(ctx), nuevo); if (!c) return; if (c.k === 'credito' && !nuevo.credito && e.target.value) aviso('Elige el crédito de la lista');
        if (c.k === 'forma') { forma(ctx); ctx.pDet.querySelector('.crv-rec [name="forma"]')?.focus(); } else if (['credito', 'valor', 'fecha'].includes(c.k)) { clearTimeout(espera); espera = setTimeout(() => seguro(calcular(ctx)), 120); }
      },
      clic: (e, ctx) => { const tr = e.target.closest('.crp-cuotas tbody tr[data-id]'); if (tr) { elegir(ctx, Number(tr.dataset.id)); irDetalle(ctx); } },
      accion: async (a, el, ctx) => {
        if (await C.contabilizar(a, el, ctx, async () => cambios(ctx))) return;
        if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo: 'Movimiento de abonos a capital', filas: ctx.vis, cols, parametros: [`Del ${dia(ctx.f.desde) || 'inicio'} al ${dia(ctx.f.hasta) || dia(C.hoy())}`], total: false });
        if (a === 'imprimir') return C.recibo.imprimir(ctx, sel);
        if (a === 'nuevo') { const m = uno(), c = m && vivos().find((x) => x.id === m.credito_id); nuevo = { credito: c?.id || null, fecha: C.hoy(), forma: 'EFECTIVO', valor: null }; previa = null; maestro(ctx, true); forma(ctx); cambios(ctx); irDetalle(ctx); return ctx.pDet.querySelector(`.crv-rec [name="${c ? 'valor' : 'credito'}"]`)?.focus(); }
        if (a === 'cancelar') return elegir(ctx, sel);
        if (a !== 'operar') return;
        const xs = campos(ctx); ctx.pDet.querySelectorAll('.crv-rec [name]').forEach((x) => C.tomar(x, xs, nuevo)); const m = C.revisar(xs, nuevo); if (m) return aviso(m); const c = cre(nuevo.credito);
        if (!confirm(`¿Operar el abono a capital de ${Q(nuevo.valor)} al crédito ${c.codigo}?`)) return;
        const p = await rpc(ctx, 'cre_operar_credito', { p_accion: 'CAPITAL', p_credito: c.id, p_datos: { valor: r2(nuevo.valor), fecha: nuevo.fecha, formas: C.formas(nuevo, nuevo.valor) }, p_motivo: null, p_confirmar: true });
        cs[cs.findIndex((x) => x.id === c.id)] = await dato(ctx.sb.from('cre_creditos_resumen').select('*').eq('id', c.id).single()); await leer(ctx); sel = p.recibo; nuevo = previa = null; if (ctx.f.desde > (uno()?.fecha || '')) ctx.f.desde = ''; ctx.filtrosPintar(); await ctx.pintar(); C.recibo.listo(ctx, p.recibo, 'Abono operado');
      }
    });
    alEnviar(cont);
  };
})();
