// Créditos Cooperativa: Administrar créditos (lista a la izquierda y detalle con pestañas a la derecha), Asignar cartera y Administrar cartera.
//   Los pagos, abonos, mora, exoneraciones, cambios de fecha, ampliaciones y congelamientos se hacen con los procesos del script 656.
(function () {
  const C = window.CRE, { esc, fmt, num, r2, Q, icono, boton, marca, dato, aviso, hoy } = C;
  const dia = (f) => (f ? fmt.fechaDia(f) : '');
  const TABS = [['info', 'Información'], ['cuotas', 'Cuotas'], ['pagos', 'Pagos'], ['desembolsos', 'Desembolsos'], ['garantias', 'Garantías'], ['documentos', 'Documentos'], ['eventos', 'Eventos'], ['contabilidad', 'Contabilización']];
  const estadoCuota = (q, h) => (num(q.saldo) <= 0 ? 'PAGADA' : q.fecha_limite < h ? 'VENCIDA' : 'PENDIENTE');
  const vivo = (c) => ['ACTIVO', 'JURÍDICO'].includes(c.estado);
  const SIT = ['ACTIVO', 'MOROSO', 'JURÍDICO', 'FINALIZADO', 'RENEGOCIADO', 'ANULADO'];

  // Detalle de una cuota: de qué se compone y con qué recibos se pagó.
  const detCuota = (cr, q) => async () => {
    const ls = await C.leerTodo(() => window.FIN.sb.from('cre_recibo_lineas').select('*, cre_recibos(serie, numero, fecha, tipo, estado)').eq('cuota_id', q.id).order('id')), c = window.DETALLE.col;
    const K = [['Gastos administrativos', 'gastos'], ['Mora', 'mora'], ['Interés', 'interes'], ['Otros', 'otros'], ['Capital', 'capital']];
    return { titulo: `Cuota No. ${q.numero} · Crédito ${cr.codigo}`, sub: `Del ${dia(q.fecha_inicio)} al ${dia(q.fecha_pago)}${num(q.exonerado) ? ` · Exonerado ${Q(q.exonerado)}` : ''}`,
      secciones: [{ titulo: 'Valores', columnas: [c('Concepto'), c('Cobrado', 'monto'), c('Pagado', 'monto'), c('Pendiente', 'monto')], filas: K.map(([t, k]) => ({ valores: [t, num(q[k]), num(q[`pag_${k}`]), r2(num(q[k]) - num(q[`pag_${k}`]))] })), total: true },
        { titulo: 'Recibos', columnas: [c('Fecha'), c('Recibo'), c('Tipo'), c('Interés', 'monto'), c('Capital', 'monto'), c('Mora y gastos', 'monto'), c('Otros', 'monto')], filas: ls.filter((l) => l.cre_recibos?.estado === 'OPERADO').map((l) => ({ valores: [dia(l.cre_recibos.fecha), `${l.cre_recibos.serie}-${l.cre_recibos.numero}`, l.cre_recibos.tipo, num(l.interes), num(l.capital), r2(num(l.mora) + num(l.gastos)), num(l.otros)] })), total: true }] };
  };
  C.detCuota = detCuota; C.estadoCuota = estadoCuota;
  const COLS_CRED = [['Crédito', 'texto', (x) => x.codigo], ['Asociado', 'texto', (x) => x.asociado_nombre], ['Fecha', 'texto', (x) => dia(x.fecha)], ['% interés', 'numero', (x) => num(x.tasa)], ['Monto Q', 'monto', (x) => num(x.monto)], ['Capital pendiente Q', 'monto', (x) => num(x.capital_pendiente)], ['Vencido Q', 'monto', (x) => num(x.vencido)], ['Días de atraso', 'entero', (x) => num(x.dias_mora)], ['Estado', 'texto', (x) => x.situacion, (x) => marca(x.situacion)]];
  C.COLS_CRED = COLS_CRED;

  window.PANTALLAS['cre-creditos'] = (cont, _m, extra) => {
    let xs = [], B, h = null, tab = 'info', cual = null;
    const T0 = hoy();
    const c0 = () => xs.find((x) => x.id === cual);
    async function hijos(ctx, id) {
      const de = (t, o = 'id', k = 'credito_id', asc = true) => C.leerTodo(() => ctx.sb.from(t).select(t === 'cre_recibos' ? `*, cre_recibo_lineas(cuota_id), ${C.SEL_CUENTA}` : '*').eq(k, id).order(o, { ascending: asc }).order('id', { ascending: asc })), c = xs.find((x) => x.id === id);
      const [cuotas, liq, recibos, eventos, docs, gar, asociado] = await Promise.all([de('cre_cuotas', 'numero'), de('cre_liquidacion'), de('cre_recibos', 'fecha', 'credito_id', false), de('cre_eventos', 'fecha', 'credito_id', false), C.leerDocumentos(ctx, c.asociado_id), c.solicitud_id ? de('cre_garantias', 'id', 'solicitud_id') : [], dato(ctx.sb.from('cre_asociados').select('id, nombre, foto_ruta').eq('id', c.asociado_id).maybeSingle())]);
      return { id, cuotas, liq, recibos, eventos, docs, gar, asociado };
    }
    const op = {
      titulo: 'Administrar créditos', icono: 'ti-report-money', grupo: 'Créditos Cooperativa', dos: true, f: { estado: '', cartera: '', sel: Number(extra) || null },
      filtros: () => [`${C.fSel('estado', 'Estado', SIT, { todos: 'Todos los estados' })}${C.fSel('cartera', 'Cartera', [...B.carteras.map((c) => [c.id, c.nombre]), ['0', 'Sin cartera']], { todos: 'Todas' })}${C.fBuscar('Crédito o asociado')}`, C.EXP],
      cargar: async (ctx) => { [B, xs] = await Promise.all([C.base(ctx), C.deLoc(ctx, 'cre_creditos_resumen', 'codigo')]); C.recientes(xs); h = null; },
      pintar: async (ctx, f) => {
        const ys = C.buscar(xs.filter((x) => (!f.estado || x.situacion === f.estado) && (!f.cartera || (f.cartera === '0' ? !x.cartera_id : String(x.cartera_id) === f.cartera))), f.q, 'codigo', 'asociado_nombre'); ctx.vis = ys;
        if (!ys.some((x) => x.id === f.sel)) f.sel = ys[0]?.id ?? null;
        cual = f.sel;
        C.lista(ctx.pMae, ys, (x) => ({ a: x.codigo, b: x.asociado_nombre, c: `${num(x.dias_mora) > 0 ? `${x.dias_mora} días` : vivo(x) ? 'Al día' : '—'} · ${Math.round(num(x.tasa) * 100) / 100}%`, d: Q(x.monto), marca: x.situacion }), f.sel, 'No hay créditos con ese filtro.');
        if (!cual) { ctx.pDet.innerHTML = ctx.vacio('Los créditos se crean al autorizar una solicitud.', op.icono); return; }
        if (h?.id !== cual) { h = null; detalle(ctx); const n = await hijos(ctx, cual); if (n.id !== cual) return; h = n; }
        detalle(ctx);
      },
      clic: (e, ctx) => { const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; detalle(ctx); } },
      cambio: (e, ctx) => { const k = e.target.dataset.d; if (k) ajustar(ctx, 'DATOS', { [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value || null }, '').then(() => aviso('Guardado'), (x) => { aviso(C.texto(x)); detalle(ctx); }); },
      accion
    };
    const refrescar = async (ctx) => { const id = cual, r = await dato(ctx.sb.from('cre_creditos_resumen').select('*').eq('id', id).single()); xs[xs.findIndex((x) => x.id === id)] = r; h = null; await ctx.pintar(); };
    async function ajustar(ctx, accionBD, datos, motivo) { await C.rpc(ctx, 'cre_ajustar', { p_credito: cual, p_accion: accionBD, p_datos: datos, p_motivo: motivo || '' }); await refrescar(ctx); }
    const propio = (c) => (x) => x.credito_id === c.id || (!!c.solicitud_id && x.solicitud_id === c.solicitud_id);
    function detalle(ctx) {
      const c = c0(), ed = ctx.ed, puede = ed && vivo(c) && !c.congelado_en;
      const venc = r2(num(c.vencido)), des = h ? r2(h.liq.filter((l) => l.estado !== 'PENDIENTE').reduce((t, l) => t + num(l.valor), 0)) : 0, my = r2(num(c.mora_pendiente) + num(c.gastos_pendiente));
      const V = (t, k, f) => (h ? window.DR.det.ventana(`${t} · ${c.codigo}`, [['Cuota', 'texto', (q) => String(q.numero)], ['Fecha', 'texto', (q) => dia(q.fecha_pago)], ...k], h.cuotas.filter(f), { abre: (q) => detCuota(c, q) }) : null), pag = (k) => (q) => r2(num(q[k]) - num(q[`pag_${k}`]));
      ctx.pDet.innerHTML = `<div class="cre-panel"><header class="cre-cab">${C.FOTO}<div><h3>${esc(c.codigo)} · ${esc(c.asociado_nombre)}</h3><small>${esc([C.nombreDe(B.tipos, c.tipo_id), `${num(c.tasa)}% anual`, `${c.cuotas} cuotas`, C.nombreDe(B.carteras, c.cartera_id)].filter(Boolean).join(' · '))}</small></div>${marca(c.situacion)}${c.congelado_en ? `<span class="pc-marca editando">${icono('ti-snowflake')} Congelado ${dia(c.congelado_en)}</span>` : ''}</header>
        <div class="ec-kpis">${C.kpi('Autorizado', Q(c.monto))}${C.kpi('Desembolsado', Q(des), '', h ? window.DR.det.ventana(`Desembolsado · ${c.codigo}`, [['Concepto', 'texto', (l) => l.concepto], ['Beneficiario', 'texto', (l) => l.beneficiario], ['Fecha', 'texto', (l) => dia(l.fecha)], ['Valor Q', 'monto', (l) => num(l.valor)]], h.liq.filter((l) => l.estado !== 'PENDIENTE')) : null)}${C.kpi('Capital pendiente', Q(c.capital_pendiente), '', V('Capital pendiente', [['Capital Q', 'monto', pag('capital')]], (q) => pag('capital')(q)))}
          ${C.kpi('Interés vencido', Q(c.interes_vencido), '', V('Interés vencido', [['Interés Q', 'monto', pag('interes')]], (q) => q.fecha_pago <= T0 && pag('interes')(q)))}${C.kpi('Mora y gastos', Q(my), '', V('Mora y gastos', [['Mora Q', 'monto', pag('mora')], ['Gastos Q', 'monto', pag('gastos')]], (q) => pag('mora')(q) + pag('gastos')(q)))}${C.kpi('Para ponerse al día', Q(venc), venc ? 'cre-rojo' : '', V('Para ponerse al día', [['Saldo Q', 'monto', (q) => num(q.saldo)]], (q) => num(q.saldo) > 0 && q.fecha_pago <= T0))}</div>
        ${C.pestanas(TABS.map(([k, t]) => [k, k === 'documentos' && h ? `${t}${C.cuantos(h.docs.filter(propio(c)).length)}` : t]), tab)}<section class="cre-tab"></section>
        <footer class="cre-acc">${puede && tab !== 'documentos' ? `${boton('pagar', 'Operar pago', 'ti-cash', { p: 1 })}${boton('capital', 'Abonar a capital', 'ti-arrow-down-circle')}${boton('ampliar', 'Ampliar cuotas', 'ti-playlist-add')}${boton('mora', 'Mora y gastos', 'ti-percentage')}${boton('exonerar', 'Exonerar', 'ti-discount-off')}${boton('fecha', 'Cambiar fecha', 'ti-calendar-event')}${boton('congelar', 'Congelar', 'ti-snowflake')}` : ''}${ed && c.congelado_en && vivo(c) ? boton('descongelar', 'Descongelar', 'ti-sun', { p: 1 }) : ''}${ed && h?.asociado && tab === 'info' ? boton('foto', 'Fotografía', 'ti-camera') : ''}${ed && tab === 'eventos' ? boton('evento', 'Agregar evento', 'ti-plus') : ''}${h && tab === 'documentos' ? C.botonesDocumento(ed) : ''}${boton('estado', 'Estado de cuenta', 'ti-printer')}</footer></div>`;
      C.ponerFoto(ctx, h?.asociado || null);
      const s = ctx.pDet.querySelector('.cre-tab');
      if (!h) { s.innerHTML = '<p class="tk-vacio">Cargando…</p>'; return; }
      if (tab === 'cuotas') {
        const ver = h.cuotas.find((q) => num(q.saldo) > 0);
        return C.tabla(s, [['#', 'entero', (q) => q.numero], ['Fecha', 'texto', (q) => dia(q.fecha_pago)], ['Interés', 'monto', (q) => num(q.interes)], ['Capital', 'monto', (q) => num(q.capital)], ['Otros', 'monto', (q) => num(q.otros)], ['Mora', 'monto', (q) => num(q.mora)], ['Gastos admin.', 'monto', (q) => num(q.gastos)], ['Abonado', 'monto', (q) => num(q.abonado)], ['Saldo', 'monto', (q) => num(q.saldo), (q) => `<b>${fmt.monto(num(q.saldo))}</b>`], ['Estado', 'texto', (q) => estadoCuota(q, T0), (q) => marca(estadoCuota(q, T0))], ['Op. pago', 'texto', () => '', (q) => `<a class="icono-boton" href="#/creditos/cre-recibos-pago/${c.id}-${q.numero}" title="Recibos de pago de la cuota ${q.numero}" aria-label="Recibos de pago de la cuota ${q.numero}">${icono(num(q.saldo) > 0 ? 'ti-plus' : 'ti-eye')}</a>`]], h.cuotas,
          { total: true, ver: ver ? (q) => q.id === ver.id : null, det: (q) => detCuota(c, q), clase: (q) => (estadoCuota(q, T0) === 'VENCIDA' ? 'cre-alerta' : '') });
      }
      if (tab === 'info') {
        const ch = (k, t) => `<label class="cre-chk"><input type="checkbox" data-d="${k}" ${c[k] ? 'checked' : ''} ${ed ? '' : 'disabled'}> ${t}</label>`;
        s.innerHTML = `${C.datos([['Fecha del crédito', dia(c.fecha)], ['Primera cuota', dia(c.primera_cuota)], ['Próxima cuota', dia(c.proxima)], ['Cuotas pagadas', `${c.pagadas} de ${c.cuotas}`], ['Amortización', c.metodo], ['Interés anual', `${num(c.tasa)} %`], ['Mora anual', `${num(c.tasa_mora)} %`], ['Días de atraso', c.dias_mora], ['Destino', B.n(c.destino_id)], ['Garantía', B.n(c.garantia_id)], ['Sector', B.n(c.sector_id)], ['Notario', C.nombreDe(B.terceros, c.notario_id)], ['Asesor', C.nombreDe(B.terceros, c.colaborador_id)], ['Abonado', Q(c.abonado)], ['Abonos a capital', Q(c.abonos_capital)], ['Registrado por', c.creado_por_nombre]])}
          <div class="cre-form"><label class="campo cre-w2"><span>Cartera</span><select data-d="cartera_id" ${ed ? '' : 'disabled'}><option value="">Sin cartera</option>${B.op(B.carteras, c.cartera_id).map(([i, t]) => `<option value="${i}" ${i === c.cartera_id ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label><label class="campo cre-w2"><span>Observaciones</span><input data-d="observaciones" maxlength="1000" value="${esc(c.observaciones || '')}" ${ed ? '' : 'disabled'}></label></div>
          <div class="cre-chks">${ch('revisado', 'Expediente revisado')}${ch('caso_especial', 'Caso especial')}${ch('aplica_gastos', 'Aplica gastos administrativos')}<a class="rp-enlace" href="#/creditos/cre-asociados/${c.asociado_id}">Ver asociado</a>${c.solicitud_id ? `<a class="rp-enlace" href="#/creditos/cre-solicitudes/${c.solicitud_id}">Ver solicitud</a>` : ''}</div>`; return;
      }
      if (tab === 'pagos') return C.tabla(s, [['Fecha', 'texto', (x) => dia(x.fecha)], ['Recibo', 'texto', (x) => `${x.serie}-${x.numero}`], ['Tipo', 'texto', (x) => x.tipo], ['Cuota', 'texto', (x) => (x.cre_recibo_lineas || []).map((l) => h.cuotas.find((q) => q.id === l.cuota_id)?.numero).filter(Boolean).sort((p, q) => p - q).join(', ') || (x.tipo === 'CAPITAL' ? 'A capital' : '')], ['Cuenta', 'texto', (x) => C.cuentaRecibo(x, true)], ['Capital', 'monto', (x) => val(x, 'capital')], ['Interés', 'monto', (x) => val(x, 'interes')], ['Otros', 'monto', (x) => r2(val(x, 'otros') + val(x, 'ingreso'))], ['Mora', 'monto', (x) => val(x, 'mora')], ['Gastos', 'monto', (x) => val(x, 'gastos')], ['Total', 'monto', (x) => val(x, 'valor')], ['Estado', 'texto', (x) => x.estado, (x) => marca(x.estado)], ['', 'texto', () => '', (x) => C.recibo.botones(x, ed)]], h.recibos, { total: true, vacio: 'Sin recibos.' });
      if (tab === 'desembolsos') return C.tabla(s, [['Concepto', 'texto', (l) => l.concepto], ['Beneficiario', 'texto', (l) => l.beneficiario], ['Valor Q', 'monto', (l) => num(l.valor)], ['Fecha', 'texto', (l) => dia(l.fecha)], ['Forma', 'texto', (l) => l.forma], ['Documento', 'texto', (l) => l.documento], ['Estado', 'texto', (l) => l.estado, (l) => marca(l.estado)], ['', 'texto', () => '', (l) => (ed && l.estado === 'PENDIENTE' ? boton('desembolsar', 'Pagar', 'ti-cash-banknote', { p: 1 }).replace('data-a', `data-i="${l.id}" data-a`) : '')]], h.liq, { total: true, vacio: 'Sin desembolsos.' });
      if (tab === 'garantias') return C.tabla(s, [['Clase', 'texto', (x) => x.clase], ['Descripción', 'texto', (x) => x.descripcion], ['Datos', 'texto', (x) => Object.values(x.datos || {}).filter(Boolean).join(' · ')], ['Valor Q', 'monto', (x) => num(x.valor)]], h.gar, { total: true, vacio: 'Sin garantías registradas en la solicitud.' });
      if (tab === 'documentos') return C.expediente(s, B, { sb: ctx.sb, docs: h.docs, ed, propio: propio(c) });
      if (tab === 'eventos') return C.tabla(s, [['Fecha', 'texto', (x) => dia(x.fecha)], ['Evento', 'texto', (x) => x.evento], ['Descripción', 'texto', (x) => x.descripcion], ['Seguimiento', 'texto', (x) => dia(x.seguimiento)], ['Usuario', 'texto', (x) => x.creado_por_nombre], ['Estado', 'texto', (x) => x.estado, (x) => marca(x.estado)], C.colRespaldo(h.docs)], h.eventos, { vacio: 'Sin eventos.' });
      // Contabilización: concesión, desembolsos pagados y recibos operados, con su partida si ya la tienen.
      s.innerHTML = '<p class="tk-vacio">Cargando…</p>'; const id = cual;
      C.partidas(ctx, (x) => x.eq('credito_id', c.id)).then((ps) => { if (cual === id && tab === 'contabilidad' && s.isConnected) C.tabla(s, C.colsPartidas(ed), ps, { vacio: 'Sin operaciones por contabilizar.' }); }, (e) => { s.innerHTML = `<p class="tk-vacio">${esc(C.texto(e))}</p>`; });
    }
    const val = (x, k) => (x.estado === 'ANULADO' ? 0 : num(x[k]));
    async function accion(a, el, ctx, f) {
      const c = c0(), sub = c ? `${c.codigo} · ${c.asociado_nombre}` : '', T = hoy(), pend = h?.cuotas.filter((q) => num(q.saldo) > 0) || [], opC = (qs) => qs.map((q) => [q.id, `No. ${q.numero} · ${dia(q.fecha_pago)} · saldo ${Q(q.saldo)}`]), sel1 = pend[0]?.id;
      const motivo = { k: 'motivo', t: 'Motivo', req: true, ancho: 4 };
      if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo: 'Listado de créditos', cols: COLS_CRED, filas: ctx.vis, parametros: [f.estado ? `Estado: ${f.estado}` : 'Todos los estados'] });
      if (await C.recibo.accion(a, el, ctx, B, h?.recibos, () => refrescar(ctx))) return;
      if (await C.contabilizar(a, el, ctx, () => refrescar(ctx))) return;
      if (a === 'evento') return C.ventanaEvento(B, {}, async (d) => { await dato(ctx.sb.from('cre_eventos').insert({ organizacion_id: c.organizacion_id, localidad_id: c.localidad_id, asociado_id: c.asociado_id, credito_id: c.id, ...d })); h = null; await ctx.pintar(); });
      if (a.startsWith('doc_')) return C.accionDocumento(a, el, ctx, B, { organizacion_id: c.organizacion_id, localidad_id: c.localidad_id, asociado_id: c.asociado_id, solicitud_id: c.solicitud_id, credito_id: c.id, codigo: c.codigo, docs: h.docs, asociado: h.asociado, datos: async () => { const s = c.solicitud_id ? await dato(ctx.sb.from('cre_solicitudes').select('meses_interes').eq('id', c.solicitud_id).maybeSingle()) : null, l = h.liq.filter((x) => /^LÍQUIDO/.test(x.concepto)); return { ...c, meses_interes: s?.meses_interes, plan: h.cuotas, garantias: h.gar, liquido: l.length ? r2(l.reduce((t, x) => t + num(x.valor), 0)) : null }; } }, async () => { h = null; await ctx.pintar(); });
      if (a === 'ver') { const y = h.docs.find((z) => z.id === Number(el.dataset.i)); return C.verDocumentos(ctx.sb, h.docs.filter((z) => z.evento_id === y.evento_id), y.id); }
      if (a === 'estado') return estadoCuenta(ctx, B, c, h);
      if (a === 'pagar') {
        const totalCuota = (id) => num(h.cuotas.find((q) => q.id === id)?.saldo), venc = num(c.vencido);
        return C.ventana({ titulo: 'Operar pago', sub, ancho: 'cre-ancho', textoBoton: 'Operar pago', valor: { fecha: T, cuota: '', valor: venc || totalCuota(sel1), forma: 'EFECTIVO' }, cambio: (k, v) => { if (k === 'cuota') { v.valor = v.cuota ? totalCuota(v.cuota) : venc || totalCuota(sel1); return true; } return k === 'forma'; },
          nota: 'El pago cubre en orden: gastos, mora, interés, otros y capital.',
          campos: () => [{ k: 'cuota', t: 'Aplicar a', tipo: 'sel', op: opC(pend), vacio: 'Las cuotas más antiguas', ancho: 2 }, { k: 'valor', t: 'Valor del pago Q', tipo: 'num', dec: 2, req: 'mayor' }, { k: 'fecha', t: 'Fecha', tipo: 'fecha', max: T, req: true }, ...C.camposPago(ctx, B), { k: 'i', tipo: 'info', ancho: 4, html: (v) => reparto(pend.filter((q) => !v.cuota || q.id === v.cuota), num(v.valor)) }],
          guardar: async (v) => { const id = await C.rpc(ctx, 'cre_pagar', { p_credito: c.id, p_valor: r2(v.valor), p_fecha: v.fecha, p_formas: C.formas(v, v.valor), p_cuota: v.cuota || null }); await refrescar(ctx); listo(ctx, id, 'Pago operado'); } });
      }
      if (a === 'capital') return C.ventana({ titulo: 'Abonar a capital', sub, ancho: 'cre-ancho', textoBoton: 'Operar abono', valor: { fecha: T, forma: 'EFECTIVO' }, cambio: (k) => k === 'forma', nota: 'Las cuotas que aún no vencen se calculan de nuevo con el capital que queda.', campos: () => [{ k: 'valor', t: 'Abono a capital Q', tipo: 'num', dec: 2, req: 'mayor', ancho: 2 }, { k: 'fecha', t: 'Fecha', tipo: 'fecha', max: T, req: true, ancho: 2 }, ...C.camposPago(ctx, B)],
        guardar: async (v) => { const id = await C.rpc(ctx, 'cre_abonar_capital', { p_credito: c.id, p_valor: r2(v.valor), p_fecha: v.fecha, p_formas: C.formas(v, v.valor) }); await refrescar(ctx); listo(ctx, id, 'Abono operado'); } });
      const aj = (cfg, accionBD, datos) => C.ventana({ sub, ...cfg, guardar: async (v) => { await ajustar(ctx, typeof accionBD === 'function' ? accionBD(v) : accionBD, datos(v), v.motivo); aviso('Cambio aplicado'); } });
      if (a === 'ampliar') return aj({ titulo: 'Ampliar cuotas', valor: { cuotas: c.cuotas + 12 }, nota: `El crédito tiene ${c.cuotas} cuotas. El capital pendiente se reparte en las que aún no vencen.`, campos: [{ k: 'cuotas', t: 'Nuevo total de cuotas', tipo: 'num', req: 'mayor', ancho: 2 }, motivo] }, 'AMPLIAR', (v) => ({ cuotas: Math.round(v.cuotas) }));
      if (a === 'mora') return aj({ titulo: 'Mora y gastos administrativos', valor: { modo: 'CAMBIAR', cuota: sel1, ...moraDe(sel1) }, cambio: (k, v) => { if (k !== 'cuota' && k !== 'modo') return false; Object.assign(v, v.modo === 'AGREGAR' ? { valor1: 0, valor2: 0 } : moraDe(v.cuota)); return true; }, nota: 'La cuota ya no se recalcula sola después de este cambio.', campos: [{ k: 'cuota', t: 'Cuota', tipo: 'sel', op: opC(h.cuotas), req: true, ancho: 4 }, { k: 'modo', t: 'Qué hacer', tipo: 'sel', op: [['CAMBIAR', 'Dejar estos valores'], ['AGREGAR', 'Sumar a lo actual']], req: true, ancho: 2 }, { k: 'valor1', t: 'Mora Q', tipo: 'num', dec: 2 }, { k: 'valor2', t: 'Gastos Q', tipo: 'num', dec: 2 }, motivo] }, 'MORA', (v) => ({ cuota: v.cuota, modo: v.modo, valor1: v.valor1, valor2: v.valor2 }));
      if (a === 'exonerar') return aj({ titulo: 'Exonerar', valor: { que: 'EXONERAR MORA', modo: 'COMPLETO', cuota: sel1 }, cambio: (k) => ['que', 'modo'].includes(k), campos: (v) => [{ k: 'cuota', t: 'Cuota', tipo: 'sel', op: opC(pend), req: true, ancho: 4 }, { k: 'que', t: 'Qué se exonera', tipo: 'sel', op: [['EXONERAR MORA', 'Mora y gastos administrativos'], ['EXONERAR INTERÉS', 'Interés y otros']], req: true, ancho: 2 }, { k: 'modo', t: 'Cuánto', tipo: 'sel', op: [['COMPLETO', 'Todo lo pendiente'], ['REDUCIR', 'Solo una parte']], req: true, ancho: 2 },
        { k: 'valor1', t: v.que === 'EXONERAR MORA' ? 'Mora a exonerar Q' : 'Interés a exonerar Q', tipo: 'num', dec: 2, ancho: 2, si: (y) => y.modo === 'REDUCIR' }, { k: 'valor2', t: v.que === 'EXONERAR MORA' ? 'Gastos a exonerar Q' : 'Otros a exonerar Q', tipo: 'num', dec: 2, ancho: 2, si: (y) => y.modo === 'REDUCIR' }, motivo] }, (v) => v.que, (v) => ({ cuota: v.cuota, modo: v.modo, valor1: v.valor1 || 0, valor2: v.valor2 || 0 }));
      if (a === 'fecha') return aj({ titulo: 'Cambiar fecha de pago', valor: { cuota: sel1, fecha: pend[0]?.fecha_pago, siguientes: false }, cambio: (k, v) => { if (k !== 'cuota') return false; v.fecha = pend.find((q) => q.id === v.cuota)?.fecha_pago; return true; }, campos: [{ k: 'cuota', t: 'Cuota', tipo: 'sel', op: opC(pend), req: true, ancho: 4 }, { k: 'fecha', t: 'Nueva fecha de pago', tipo: 'fecha', req: true, ancho: 2 }, { k: 'siguientes', t: 'Mover también las siguientes', tipo: 'check', ancho: 2 }, motivo] }, 'FECHA', (v) => ({ cuota: v.cuota, fecha: v.fecha, siguientes: !!v.siguientes }));
      if (a === 'congelar') return aj({ titulo: 'Congelar crédito', valor: { fecha: T }, textoBoton: 'Congelar', nota: 'Se calcula la mora a esa fecha, deja de acumular y el crédito pasa a jurídico.', campos: [{ k: 'fecha', t: 'Fecha', tipo: 'fecha', max: T, req: true, ancho: 2 }, motivo] }, 'CONGELAR', (v) => ({ fecha: v.fecha }));
      if (a === 'descongelar') return aj({ titulo: 'Descongelar crédito', textoBoton: 'Descongelar', nota: 'El crédito vuelve a estar activo y se puede operar.', campos: [motivo] }, 'DESCONGELAR', () => ({}));
      if (a === 'desembolsar') {
        const l = h.liq.find((x) => x.id === Number(el.dataset.i));
        return C.ventana({ titulo: 'Pagar desembolso', sub: `${l.concepto} · ${l.beneficiario || ''} · ${Q(l.valor)}`, textoBoton: 'Registrar pago', valor: { fecha: T, forma: 'CHEQUE', bancos: true }, cambio: (k) => ['forma', 'bancos'].includes(k), campos: [{ k: 'forma', t: 'Forma de pago', tipo: 'sel', op: [['CHEQUE', 'Cheque'], ['TRANSFERENCIA', 'Transferencia'], ['EFECTIVO', 'Efectivo']], req: true, ancho: 2 }, { k: 'fecha', t: 'Fecha', tipo: 'fecha', req: true, ancho: 2 }, { k: 'cuenta', t: 'Cuenta bancaria', tipo: 'sel', op: B.bancarias.map((b) => [b.id, ctx.nombreCuentaBancaria(b)]), req: true, ancho: 4, si: (v) => v.forma !== 'EFECTIVO' },
          { k: 'bancos', t: 'Emitirlo también en Caja y Bancos', tipo: 'check', ancho: 4, si: (v) => v.forma !== 'EFECTIVO' }, { k: 'documento', t: 'No. de documento', ancho: 4, ph: 'Vacío: el siguiente cheque de la chequera', si: (v) => v.forma !== 'EFECTIVO' && !(v.bancos && v.forma === 'CHEQUE') }],
          guardar: async (v) => { await C.rpc(ctx, 'cre_desembolsar', { p_linea: l.id, p_fecha: v.fecha, p_forma: v.forma, p_cuenta: v.forma === 'EFECTIVO' ? null : v.cuenta, p_documento: v.bancos && v.forma === 'CHEQUE' ? null : v.documento || null, p_en_bancos: v.forma !== 'EFECTIVO' && !!v.bancos }); await refrescar(ctx); aviso('Desembolso registrado'); } });
      }
    }
    const moraDe = (id) => { const q = h.cuotas.find((x) => x.id === id); return { valor1: num(q?.mora), valor2: num(q?.gastos) }; };
    const listo = (ctx, id, t) => { aviso(t); setTimeout(() => { if (confirm(`${t}. ¿Imprimir el recibo?`)) C.recibo.imprimir(ctx, id); }, 60); };
    C.pantalla(cont, op);
  };
  // Cómo se reparte un pago en las cuotas (mismo orden del proceso).
  function reparto(cuotas, valor) {
    let v = r2(valor); const t = { gastos: 0, mora: 0, interes: 0, otros: 0, capital: 0 };
    for (const q of cuotas) for (const k of ['gastos', 'mora', 'interes', 'otros', 'capital']) { const x = Math.min(v, r2(num(q[k]) - num(q[`pag_${k}`]))); t[k] = r2(t[k] + x); v = r2(v - x); }
    return `<div class="cre-reparto">${[['Gastos', 'gastos'], ['Mora', 'mora'], ['Interés', 'interes'], ['Otros', 'otros'], ['Capital', 'capital']].map(([n, k]) => `<span><small>${n}</small><b>${fmt.monto(t[k])}</b></span>`).join('')}${v > 0 ? `<span class="pc-rojo"><small>Excede</small><b>${fmt.monto(v)}</b></span>` : ''}</div>`;
  }
  function estadoCuenta(ctx, B, c, h) {
    const T = C.impT, T0 = hoy(), s = (k) => r2(h.cuotas.reduce((t, q) => t + num(q[k]), 0));
    C.imprimir('Estado de cuenta', `${C.impEST}<h1>Estado de cuenta del crédito</h1><h2>Crédito: ${esc(c.codigo)} · Asociado: ${esc(c.asociado_codigo)} ${esc(c.asociado_nombre)} · Estado: ${esc(c.situacion)}</h2>${C.impG([['Tipo de crédito', C.nombreDe(B.tipos, c.tipo_id), 1], ['Fecha', dia(c.fecha)], ['Monto', Q(c.monto)], ['Interés anual', `${num(c.tasa)} %`], ['Cuotas', `${c.pagadas} pagadas de ${c.cuotas}`], ['Próxima cuota', dia(c.proxima)], ['Días de atraso', c.dias_mora], ['Capital pendiente', Q(c.capital_pendiente)], ['Interés vencido', Q(c.interes_vencido)], ['Mora y gastos', Q(num(c.mora_pendiente) + num(c.gastos_pendiente))], ['Para ponerse al día', Q(c.vencido)]])}
      <h3>Cuotas</h3>${T(['#', 'Fecha', 'Interés', 'Capital', 'Otros', 'Mora', 'Gastos', 'Abonado', 'Saldo', 'Estado'], [...h.cuotas.map((q) => [String(q.numero), dia(q.fecha_pago), num(q.interes), num(q.capital), num(q.otros), num(q.mora), num(q.gastos), num(q.abonado), num(q.saldo), estadoCuota(q, T0)]), ['', 'TOTAL', s('interes'), s('capital'), s('otros'), s('mora'), s('gastos'), s('abonado'), s('saldo'), '']])}
      <h3>Recibos</h3>${T(['Fecha', 'Recibo', 'Tipo', 'Capital', 'Interés', 'Otros', 'Mora', 'Gastos', 'Total'], h.recibos.filter((r) => r.estado === 'OPERADO').map((r) => [dia(r.fecha), `${r.serie}-${r.numero}`, r.tipo, num(r.capital), num(r.interes), r2(num(r.otros) + num(r.ingreso)), num(r.mora), num(r.gastos), num(r.valor)]))}`, { locId: ctx.sel.loc, orgId: ctx.sel.org });
  }

  // ---------------- Asignar cartera ----------------
  window.PANTALLAS['cre-asignar-cartera'] = (cont) => {
    let xs = [], B; const sel = new Set();
    C.pantalla(cont, {
      titulo: 'Asignar cartera', icono: 'ti-wallet', grupo: 'Créditos Cooperativa', f: { cartera: '0', sector: '', estado: '' }, empresa: () => sel.clear(),
      filtros: (ctx) => [`${C.fSel('cartera', 'Cartera actual', [...B.carteras.map((c) => [c.id, c.nombre]), ['0', 'Sin cartera']], { todos: 'Todas' })}${C.fSel('sector', 'Sector', B.lista('SECTOR'), { todos: 'Todos' })}${C.fSel('estado', 'Estado', ['ACTIVO', 'MOROSO', 'JURÍDICO'], { todos: 'Todos' })}${C.fBuscar('Crédito o asociado')}`, ctx.ed ? `${boton('todos', 'Marcar todos', 'ti-checks')}${boton('asignar', 'Asignar cartera', 'ti-wallet', { p: 1 })}` : ''],
      cargar: async (ctx) => { [B, xs] = await Promise.all([C.base(ctx), C.deLoc(ctx, 'cre_creditos_resumen', 'codigo')]); xs = xs.filter(vivo); },
      pintar: (ctx, f) => {
        const ys = C.buscar(xs.filter((x) => (!f.cartera || (f.cartera === '0' ? !x.cartera_id : String(x.cartera_id) === f.cartera)) && (!f.sector || String(x.sector_id) === f.sector) && (!f.estado || x.situacion === f.estado)), f.q, 'codigo', 'asociado_nombre'); ctx.vis = ys;
        [...sel].forEach((i) => { if (!ys.some((x) => x.id === i)) sel.delete(i); });
        const m = ys.filter((x) => sel.has(x.id));
        ctx.pDet.innerHTML = `<div class="cre-panel"><div class="ec-kpis cre-k3">${C.kpi('Créditos', ys.length)}${C.kpi('Marcados', m.length)}${C.kpi('Capital de los marcados', Q(m.reduce((t, x) => t + num(x.capital_pendiente), 0)))}</div><div class="cre-hueco"></div></div>`;
        C.tabla(ctx.pDet.querySelector('.cre-hueco'), [['', 'texto', () => '', (x) => `<input type="checkbox" data-marca="${x.id}" aria-label="Marcar ${esc(x.codigo)}" ${sel.has(x.id) ? 'checked' : ''} ${ctx.ed ? '' : 'disabled'}>`], ...COLS_CRED, ['Sector', 'texto', (x) => B.n(x.sector_id)], ['Cartera', 'texto', (x) => C.nombreDe(B.carteras, x.cartera_id)]], ys, { total: true, mantener: true, vacio: 'No hay créditos con ese filtro.' });
      },
      cambio: (e, ctx) => { const i = Number(e.target.dataset.marca); if (!i) return; if (e.target.checked) sel.add(i); else sel.delete(i); ctx.pagina = 1; const p = ctx.pDet.querySelector('.cre-hueco')._p.pag; ctx.pintar(); const c = ctx.pDet.querySelector('.cre-hueco'); for (let k = 0; k < p; k++) c.querySelector('[data-pg="1"]')?.click(); },
      accion: async (a, el, ctx) => {
        if (a === 'todos') { const t = ctx.vis.every((x) => sel.has(x.id)); ctx.vis.forEach((x) => (t ? sel.delete(x.id) : sel.add(x.id))); return ctx.pintar(); }
        if (!sel.size) return aviso('Marca los créditos que quieres asignar');
        C.ventana({ titulo: 'Asignar cartera', sub: `${sel.size} créditos marcados`, textoBoton: 'Asignar', campos: [{ k: 'cartera', t: 'Cartera', tipo: 'sel', op: B.op(B.carteras), vacio: 'Sin cartera', ancho: 2 }, { k: 'motivo', t: 'Motivo', ancho: 2 }],
          guardar: async (v) => { let n = 0; try { for (const id of [...sel]) { await C.rpc(ctx, 'cre_ajustar', { p_credito: id, p_accion: 'DATOS', p_datos: { cartera_id: v.cartera || null }, p_motivo: v.motivo || '' }); sel.delete(id); n++; } } finally { if (n) aviso(`${n} créditos asignados`); await ctx.recargar(); } } });
      }
    });
  };

  // ---------------- Administrar cartera ----------------
  window.PANTALLAS['cre-cartera'] = (cont) => {
    let xs = [], B, as;
    const T0 = hoy(), RANGOS = [['Al día', 0, 0], ['1 a 30 días', 1, 30], ['31 a 60 días', 31, 60], ['61 a 90 días', 61, 90], ['Más de 90 días', 91, 1e9]], tel = (x) => as.get(x.asociado_id)?.telefono || '';
    const cols = () => [...COLS_CRED, ['Próxima cuota', 'texto', (x) => dia(x.proxima)], ['Teléfono', 'texto', tel], ['Cartera', 'texto', (x) => C.nombreDe(B.carteras, x.cartera_id)]];
    C.pantalla(cont, {
      titulo: 'Administrar cartera', icono: 'ti-users-group', grupo: 'Créditos Cooperativa', f: { cartera: '', rango: '' },
      filtros: () => [`${C.fSel('cartera', 'Cartera', [...B.carteras.map((c) => [c.id, c.nombre]), ['0', 'Sin cartera']], { todos: 'Todas' })}${C.fSel('rango', 'Atraso', RANGOS.map(([t], i) => [i, t]), { todos: 'Todos' })}${C.fBuscar('Crédito o asociado')}`, C.EXP],
      cargar: async (ctx) => { let l; [B, xs, l] = await Promise.all([C.base(ctx), C.deLoc(ctx, 'cre_creditos_resumen', 'codigo'), C.asociados(ctx)]); as = new Map(l.map((a) => [a.id, a])); xs = xs.filter(vivo); },
      pintar: (ctx, f) => {
        const zs = xs.filter((x) => !f.cartera || (f.cartera === '0' ? !x.cartera_id : String(x.cartera_id) === f.cartera)), en = (x, i) => num(x.dias_mora) >= RANGOS[i][1] && num(x.dias_mora) <= RANGOS[i][2];
        const ys = C.buscar(zs.filter((x) => f.rango === '' || f.rango == null || en(x, Number(f.rango))), f.q, 'codigo', 'asociado_nombre').sort((a, b) => num(b.dias_mora) - num(a.dias_mora)); ctx.vis = ys;
        ctx.pDet.innerHTML = `<div class="cre-panel"><div class="ec-kpis cre-k5">${RANGOS.map(([t], i) => { const r = zs.filter((x) => en(x, i)); return C.kpi(`${t} (${r.length})`, Q(r.reduce((s, x) => s + num(x.capital_pendiente), 0)), i > 2 && r.length ? 'cre-rojo' : '', window.DR.det.ventana(`Cartera · ${t}`, COLS_CRED.map(([a, k, v]) => [a, k === 'entero' ? 'numero' : k, v]), r)); }).join('')}</div><div class="cre-hueco"></div></div>`;
        C.tabla(ctx.pDet.querySelector('.cre-hueco'), [...cols(), ['', 'texto', () => '', (x) => `${ctx.ed ? `<button type="button" class="icono-boton" data-a="gestion" data-i="${x.id}" title="Anotar gestión de cobro" aria-label="Anotar gestión de cobro">${icono('ti-phone-call')}</button>` : ''}<a class="icono-boton" href="#/creditos/cre-creditos/${x.id}" title="Ver crédito" aria-label="Ver crédito">${icono('ti-external-link')}</a>`]], ys, { total: true, mantener: true, vacio: 'No hay créditos con ese filtro.', clase: (x) => (num(x.dias_mora) > 90 ? 'cre-alerta' : '') });
      },
      accion: async (a, el, ctx) => {
        if (a !== 'gestion') return C.exportar(ctx, a, { titulo: 'Cartera de créditos', cols: cols(), filas: ctx.vis, parametros: [`Al ${dia(T0)}`] });
        const x = xs.find((y) => y.id === Number(el.dataset.i));
        C.ventanaEvento(B, { evento: 'SEGUIMIENTO DE COBRANZA' }, async (d) => { await dato(ctx.sb.from('cre_eventos').insert({ organizacion_id: x.organizacion_id, localidad_id: x.localidad_id, asociado_id: x.asociado_id, credito_id: x.id, ...d })); aviso('Gestión anotada'); }, `Gestión de cobro · ${x.codigo}`);
      }
    });
  };
})();
