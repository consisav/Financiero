// Créditos Cooperativa: recibos (window.CRE.recibo), partidas contables (CRE.partidas, CRE.contabilizar y CRE.verAsiento) y Ahorros:
//   cuentas de asociados, certificados a plazo, pago de intereses, recibos de ingresos y recibos de egresos.
(function () {
  const C = window.CRE, { esc, fmt, num, r2, Q, icono, boton, marca, dato, aviso, hoy } = C;
  const dia = (f) => (f ? fmt.fechaDia(f) : ''), V = (x) => (x.estado === 'ANULADO' ? 0 : num(x.valor));
  const CONCEPTOS = [['Capital', 'capital'], ['Interés', 'interes'], ['Mora', 'mora'], ['Gastos administrativos', 'gastos'], ['Otros', 'otros'], ['Aportación', 'aportacion'], ['Ahorro', 'ahorro'], ['Cuota de ingreso', 'ingreso'], ['Interés de ahorro', 'interes_ahorro'], ['Penalización', 'penalizacion']];
  const MEDIOS = [['Efectivo', 'efectivo'], ['Cheque', 'cheque'], ['Depósito', 'deposito'], ['Transferencia', 'transferencia'], ['Compensado', 'compensado']];
  C.CONCEPTOS = CONCEPTOS; C.MEDIOS = MEDIOS;
  const ibtn = (a, id, t, i, cls = '') => `<button type="button" class="icono-boton ${cls}" data-a="${a}" data-i="${id}" title="${t}" aria-label="${t}">${icono(i)}</button>`;

  // ---------------- Recibos ----------------
  const recibo = {
    botones: (x, ed) => `${ibtn('r_partida', x.id, 'Ver contabilización', 'ti-book-2')}${ibtn('r_imprimir', x.id, 'Imprimir', 'ti-printer')}${ed && x.estado === 'OPERADO' && !['COMPENSACIÓN', 'PENALIZACIÓN'].includes(x.tipo) ? ibtn('r_anular', x.id, 'Anular', 'ti-ban', 'rp-peligro') : ''}`,
    async accion(a, el, ctx, B, xs, despues) {
      if (a === 'r_imprimir') { await recibo.imprimir(ctx, Number(el.dataset.i)); return true; }
      if (a === 'r_partida') {
        const id = Number(el.dataset.i), y = (xs || []).find((z) => z.id === id), ver = () => C.verAsiento(ctx, document.querySelector('.csc-ventana'), 'RECIBO', id, y?.numero ? `Recibo ${y.serie}-${y.numero} · ${Q(y.valor)}` : 'Recibo');
        C.ventana({ titulo: 'Contabilización del recibo', sub: y?.asociado || '', ancho: 'cre-ancho', html: () => '<div class="csc-ventana cas-caja"></div>' }); ver();
        document.querySelector('.csc-ventana')?.addEventListener('click', async (e) => { const b = e.target.closest('[data-a="contabilizar"]'); if (!b) return; e.stopPropagation(); b.disabled = true; try { await C.rpc(ctx, 'cre_contabilizar', { p_origen: 'RECIBO', p_id: id }); delete document.querySelector('.csc-ventana').dataset.op; await ver(); await despues?.(); } catch (x) { aviso(C.texto(x)); b.disabled = false; } });
        return true;
      }
      if (a !== 'r_anular') return false;
      const x = (xs || []).find((y) => y.id === Number(el.dataset.i));
      // De un crédito solo se anula el último pago activo: se avisa antes de pedir el motivo.
      const rb = await dato(ctx.sb.from('cre_recibos').select('id, credito_id, movimiento').eq('id', Number(el.dataset.i)).single());
      if (rb.credito_id && rb.movimiento === 'INGRESO') {
        const [u] = await dato(ctx.sb.from('cre_recibos').select('id, serie, numero, fecha').eq('credito_id', rb.credito_id).eq('estado', 'OPERADO').eq('movimiento', 'INGRESO').order('creado_en', { ascending: false }).order('id', { ascending: false }).limit(1));
        if (u && u.id !== rb.id) { aviso(`Solo se anula el último pago activo del crédito. Primero va el recibo ${u.serie}-${u.numero} del ${dia(u.fecha)}.`); return true; }
      }
      C.ventana({ titulo: 'Anular recibo', sub: x ? `${x.serie}-${x.numero} · ${Q(x.valor)}` : '', textoBoton: 'Anular', nota: 'Se devuelve el saldo a las cuotas o a la cuenta.', campos: [{ k: 'motivo', t: 'Motivo', tipo: 'area', req: true, ancho: 4 }], guardar: async (v) => { await C.rpc(ctx, 'cre_anular_recibo', { p_recibo: Number(el.dataset.i), p_motivo: v.motivo }); aviso('Recibo anulado'); await despues?.(); } });
      return true;
    },
    // Recibo con el formato del sistema anterior (Oracle Reports): solo los datos, sin encabezado, para el papel del recibo.
    async imprimir(ctx, id) {
      const r = await dato(ctx.sb.from('cre_recibos').select('*').eq('id', id).single()); if (r.movimiento !== 'INGRESO') return recibo.imprimirNuevo(ctx, id);
      const [a, ls, c, rs] = await Promise.all([dato(ctx.sb.from('cre_asociados').select('codigo, nombre').eq('id', r.asociado_id).single()), C.leerTodo(() => ctx.sb.from('cre_recibo_lineas').select('*, cre_cuotas(*)').eq('recibo_id', id).order('id')),
        r.credito_id ? dato(ctx.sb.from('cre_creditos_resumen').select('codigo, capital_pendiente').eq('id', r.credito_id).single()) : null,
        r.credito_id ? C.leerTodo(() => ctx.sb.from('cre_recibos').select('id, creado_en, capital, cre_recibo_lineas(*)').eq('credito_id', r.credito_id).eq('estado', 'OPERADO').gte('creado_en', r.creado_en).order('id')) : []]);
      // Los saldos son los que quedaron después de este recibo: a lo que se debe hoy se suma lo pagado con recibos posteriores.
      const des = rs.filter((x) => x.creado_en > r.creado_en || (x.creado_en === r.creado_en && x.id > r.id)), suma = (xs, f) => r2(xs.reduce((t, x) => t + num(f(x)), 0)), mias = new Set(ls.map((l) => l.cuota_id));
      const saldo = (k) => (k === 'capital' ? r2(num(c?.capital_pendiente) + suma(des, (x) => x.capital)) : r2(suma(ls, (l) => num(l.cre_cuotas?.[k]) - num(l.cre_cuotas?.[`pag_${k}`])) + suma(des, (x) => suma((x.cre_recibo_lineas || []).filter((l) => mias.has(l.cuota_id)), (l) => l[k]))));
      const q = ls[0]?.cre_cuotas, sinDetalle = /^(PAGO|ABONO)( A CAPITAL)?( DE| ·) CRÉDITO/.test(r.concepto || ''), hasta = (f) => C.sumaDias(C.sumaMeses(f, 1), -1);
      const titulo = !c ? r.concepto : `PAGO ${r.tipo === 'CAPITAL' ? 'A CAPITAL ' : ''}DE CRÉDITO NO. ${c.codigo} POR ASOCIADO NO. ${a.codigo}`, detalle = !c ? '' : !sinDetalle ? r.concepto : r.tipo === 'CAPITAL' ? 'ABONO A CAPITAL' : num(r.interes) && q?.fecha_pago ? `PAGO DE INTERÉS DEL ${dia(q.fecha_pago)} AL ${dia(hasta(q.fecha_pago))}` : ls.length ? `CUOTA NO. ${ls.map((l) => l.cre_cuotas?.numero).join(', ')}` : '';
      const F = [['OTROS', 'otros'], ['MORA', 'mora'], ['GASTOS ADMIN.', 'gastos'], ['INTERÉS', 'interes'], ['CAPITAL', 'capital'], ...[['APORTACIÓN', 'aportacion'], ['AHORRO', 'ahorro'], ['CUOTA DE INGRESO', 'ingreso']].filter(([, k]) => num(r[k]))], M = [['EFECTIVO', 'efectivo'], ['CHEQUE', 'cheque'], ['TRANSFERENCIA', 'transferencia'], ['DEPÓSITO', 'deposito'], ...(num(r.compensado) ? [['COMPENSADO', 'compensado']] : [])], m = (x) => fmt.monto(num(x));
      const hora = new Date(r.creado_en).toLocaleString('es-GT', { timeZone: 'America/Guatemala', hour12: false, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }).replace(',', '');
      const p = (x, y, t, e = '') => `<span style="left:${x}px;top:${y}px;${e}">${esc(t)}</span>`, d = (x, y, t, e = '') => `<span style="right:${590 - x}px;top:${y}px;${e}">${esc(t)}</span>`, B = 'font-weight:700;', yF = (i) => 111 + i * 19.3;
      C.imprimir(`Recibo ${r.serie}-${r.numero}`, `<style>@page{margin:8mm}.ro{position:relative;width:590px;height:${Math.max(260, yF(Math.max(F.length, M.length + 1)) + 40)}px;font:10.5px/14px "Open Sans","Segoe UI",Tahoma,Arial,sans-serif;color:#000}.ro span{position:absolute;white-space:nowrap}.ro .ro-t{white-space:normal;max-width:415px;max-height:28px;overflow:hidden}</style><div class="ro">
        ${d(550, 6, hora)}${p(82, 54, titulo).replace('<span', '<span class="ro-t"')}${p(512, 54, 'GUATEMALA')}${p(82, titulo.length > 75 ? 82 : 74, a.nombre)}${p(512, 74, a.codigo)}${r.estado === 'ANULADO' ? p(82, 30, 'ANULADO', B) : ''}
        ${F.map(([t, k], i) => p(14, yF(i), t) + d(165, yF(i), m(r[k])) + (c && i < 5 ? d(246, yF(i), m(saldo(k))) : '')).join('')}${d(165, yF(F.length) + 4, m(r.valor), B)}
        ${c ? p(280, yF(0), c.codigo) + `<span style="left:362px;top:${yF(0)}px;max-width:330px;overflow:hidden;text-overflow:ellipsis">${esc(detalle)}</span>` : ''}${p(280, yF(1), 'MEDIO', B)}${d(426, yF(1), 'MONTO', B)}${M.map(([t, k], i) => p(280, yF(i + 2), t) + d(426, yF(i + 2), m(r[k]))).join('')}${d(426, yF(M.length + 2) + 4, m(suma(M, ([, k]) => r[k])), B)}</div>`, { sinEncabezado: true });
    },
    // Recibo con encabezado de la empresa, cantidad en letras, cuotas pagadas y firmas.
    async imprimirNuevo(ctx, id) {
      const r = await dato(ctx.sb.from('cre_recibos').select('*').eq('id', id).single());
      const [a, ls, c] = await Promise.all([dato(ctx.sb.from('cre_asociados').select('codigo, nombre, direccion, documento').eq('id', r.asociado_id).single()), C.leerTodo(() => ctx.sb.from('cre_recibo_lineas').select('*, cre_cuotas(numero, fecha_pago, saldo)').eq('recibo_id', id).order('id')), r.credito_id ? dato(ctx.sb.from('cre_creditos_resumen').select('codigo, capital_pendiente, vencido').eq('id', r.credito_id).single()) : null]);
      const T = C.impT, cta = r.cuenta_bancaria_id ? await dato(ctx.sb.from('cuentas_bancarias').select('numero, bancos(nombre)').eq('id', r.cuenta_bancaria_id).maybeSingle()) : null, banco = cta ? cta.bancos?.nombre || '' : r.respaldo?.banco || '', nCta = cta?.numero || r.respaldo?.cuenta;
      C.imprimir(`Recibo de ${r.movimiento === 'INGRESO' ? 'ingresos' : 'egresos'}`, `${C.impEST}<h1>Recibo de ${r.movimiento === 'INGRESO' ? 'ingresos' : 'egresos'} No. ${esc(r.serie)}-${r.numero}</h1><h2>Fecha: ${dia(r.fecha)}${r.recibo_fisico ? ` · Recibo físico: ${esc(r.recibo_fisico)}` : ''}${r.estado === 'ANULADO' ? ' · Estado: ANULADO' : ''}</h2>
        ${C.impG([[r.movimiento === 'INGRESO' ? 'Recibimos de' : 'Pagamos a', `${a.codigo} · ${a.nombre}`, 1], ['La cantidad de', `${window.BANCOS.enLetras?.(num(r.valor)) || ''}`, 1], ['Por concepto de', r.concepto, 1], ['Dirección', a.direccion, 1]])}
        ${T(['Concepto', 'Valor Q'], [...CONCEPTOS.filter(([, k]) => num(r[k])).map(([t, k]) => [t, num(r[k])]), ['TOTAL', num(r.valor)]])}
        ${ls.length ? `<h3>Cuotas pagadas</h3>${T(['Cuota', 'Fecha de pago', 'Interés', 'Capital', 'Mora y gastos', 'Otros', 'Saldo de la cuota'], ls.map((l) => [String(l.cre_cuotas?.numero ?? ''), dia(l.cre_cuotas?.fecha_pago), num(l.interes), num(l.capital), r2(num(l.mora) + num(l.gastos)), num(l.otros), num(l.cre_cuotas?.saldo)]))}` : ''}
        <h3>Forma de pago</h3>${T(['Forma', 'Documento', 'Valor Q'], MEDIOS.filter(([, k]) => num(r[k])).map(([t, k]) => [t, k === 'efectivo' || k === 'compensado' ? '' : [r.documento, dia(r.fecha_documento), banco, nCta].filter(Boolean).join(' · '), num(r[k])]))}
        ${c ? C.impG([['Crédito', c.codigo], ['Capital pendiente', Q(c.capital_pendiente)], ['Para ponerse al día', Q(c.vencido)], ['Usuario', r.creado_por_nombre]]) : ''}${num(r.cheque) ? '<p class="t">Los pagos con cheque quedan sujetos a su cobro.</p>' : ''}<div class="firmas"><div>Recibido por</div><div>Entregado por</div><div>${esc(a.nombre)}</div></div>`, { locId: r.localidad_id, orgId: r.organizacion_id });
    },
    // Recibo sin crédito: pago inicial del asociado, otros ingresos u otros egresos.
    async libre(ctx, B, { asociado = null, inicial = false, movimiento = 'INGRESO', despues } = {}) {
      const as = asociado ? null : await C.asociados(ctx), T = hoy(), ing = movimiento === 'INGRESO';
      const suma = (v) => r2(num(v.aportacion) + num(v.ahorro) + (ing ? num(v.ingreso) : 0) + num(v.otros));
      C.ventana({ titulo: inicial ? 'Pago inicial del asociado' : ing ? 'Nuevo recibo de ingresos' : 'Nuevo recibo de egresos', sub: asociado ? `${asociado.codigo} · ${asociado.nombre}` : '', ancho: 'cre-ancho', textoBoton: 'Operar recibo', cambio: (k) => k === 'forma',
        valor: { asociado_id: asociado?.id || null, fecha: T, forma: 'EFECTIVO', ...(inicial ? { aportacion: num(B.par.aportacion_inicial), ahorro: num(B.par.ahorro_inicial), ingreso: num(B.par.cuota_ingreso) } : {}) },
        campos: () => [{ k: 'asociado_id', t: 'Asociado', tipo: 'lista', op: as ? C.opAsociados(as) : [], req: true, ancho: 3, si: () => !asociado }, { k: 'fecha', t: 'Fecha', tipo: 'fecha', max: T, req: true }, { k: 'aportacion', t: 'Aportación Q', tipo: 'num', dec: 2 }, { k: 'ahorro', t: 'Ahorro corriente Q', tipo: 'num', dec: 2 }, { k: 'ingreso', t: 'Cuota de ingreso Q', tipo: 'num', dec: 2, si: () => ing }, { k: 'otros', t: 'Otros Q', tipo: 'num', dec: 2 }, { k: 'concepto', t: 'Concepto', ancho: 4 }, ...C.camposPago(ctx, B),
          { k: 'i', tipo: 'info', ancho: 4, html: (v) => `Total del recibo: <b>${Q(suma(v))}</b>` }],
        guardar: async (v) => {
          const t = suma(v); if (!(t > 0)) throw new Error('Escribe al menos un valor');
          const id = await C.rpc(ctx, 'cre_recibo_libre', { p_asociado: v.asociado_id, p_movimiento: movimiento, p_fecha: v.fecha, p_valores: { aportacion: v.aportacion || 0, ahorro: v.ahorro || 0, ingreso: ing ? v.ingreso || 0 : 0, otros: v.otros || 0 }, p_concepto: v.concepto || (inicial ? `PAGO INICIAL · ASOCIADO NO. ${asociado.codigo}` : ''), p_formas: C.formas(v, t) });
          await despues?.(); recibo.listo(ctx, id, 'Recibo operado');
        } });
    },
    listo: async (ctx, id, t) => { const p = await C.partidaDe(ctx, 'RECIBO', id); aviso(`${t}${p}`); setTimeout(() => { if (confirm(`${t}. ¿Imprimir el recibo?`)) recibo.imprimir(ctx, id).catch((e) => aviso(C.texto(e))); }, 60); }
  };
  C.recibo = recibo;

  // ---------------- Cuenta y cuotas de un recibo ----------------
  // SEL_REC va en el select de cre_recibos: trae la cuenta bancaria con su banco y las cuotas que pagó.
  C.SEL_CUENTA = 'cuentas_bancarias(numero, bancos(nombre, siglas))';
  // Si la cuenta no está en el catálogo de la empresa se muestra el número con que se registró el pago.
  C.cuentaRecibo = (r, corta) => {
    const c = r.cuentas_bancarias, n = c?.numero || r.respaldo?.cuenta, b = (corta && c?.bancos?.siglas) || c?.bancos?.nombre || r.respaldo?.banco;
    if (n) return [b, n].filter(Boolean).join(' · ');
    return num(r.efectivo) ? 'Efectivo' : 'Sin cuenta registrada';
  };
  C.cuotasRecibo = (r) => { const ns = (r.cre_recibo_lineas || []).map((l) => l.cre_cuotas?.numero).filter(Boolean).sort((a, b) => a - b); return ns.length ? ns.join(', ') : r.tipo === 'CAPITAL' ? 'A capital' : r.credito_id ? '' : 'Sin crédito'; };

  // ---------------- Documentos ----------------
  // Abre el archivo en otra pestaña; lo que el navegador no muestra (Word, Excel, ZIP) se descarga con su nombre.
  C.abrirDocumento = async (sb, x) => {
    const w = window.open('', '_blank'), ext = x.ruta.split('.').pop(), ver = /^(application\/pdf|image\/|video\/|text\/plain)/.test(x.tipo || 'image/');
    const r = await sb.storage.from(x.bucket || 'creditos').createSignedUrl(x.ruta, 600, ver ? undefined : { download: `${x.nombre}.${ext}` });
    if (r.error) { w?.close(); throw r.error; }
    if (w) w.location = r.data.signedUrl; else window.location.assign(r.data.signedUrl);
  };
  // Columna de eventos con los documentos que lo respaldan.
  C.colRespaldo = (docs) => { const m = new Map(); for (const d of docs || []) if (d.evento_id) (m.get(d.evento_id) || m.set(d.evento_id, []).get(d.evento_id)).push(d);
    return ['Respaldo', 'texto', (x) => (m.get(x.id) || []).map((d) => d.nombre).join(' · '), (x) => (m.get(x.id) || []).map((d) => `<button type="button" class="icono-boton" data-a="ver" data-i="${d.id}" aria-label="Abrir ${esc(d.nombre)}" title="${esc(d.nombre)}">${icono('ti-paperclip')}</button>`).join('')]; };

  // ---------------- Partidas contables ----------------
  // Filas con cada operación y su partida vigente, si ya la tiene (vista cre_operaciones, script 667).
  const falta667 = (e) => (['PGRST202', 'PGRST205', '42P01', '42883'].includes(e?.code) && /cre_(operaciones|partida_vista|contabilizar_lote)/.test(e.message || '') ? new Error('Falta instalar el script 667 (Contabilización automática) en Supabase.') : e);
  C.partidas = async (ctx, filtro) => (await C.leerTodo(() => filtro(ctx.sb.from('cre_operaciones').select('*').eq('localidad_id', ctx.sel.loc)).order('fecha').order('id')).catch((e) => { throw falta667(e); }))
    .map((x) => ({ ...x, id: x.id, k: x.origen, ref: x.ref, t: x.operacion, fecha: x.fecha, valor: num(x.valor), situacion: x.situacion, p: x.partida_id ? { id: x.partida_id, numero: x.partida_numero, mes: x.partida_mes, anio: x.partida_anio } : null }));
  const nombreP = (p) => `PD ${p.numero} · ${p.mes}/${p.anio}`, enlaceP = (p) => `<button type="button" class="rp-enlace"${window.DETALLE.attr(window.DETALLE.doc.partida(p.id))}>${nombreP(p)}</button>`;
  const SITUA = { GLOBAL: 'EN PARTIDA GLOBAL', 'SIN VALOR': 'SIN VALOR' };
  C.colsPartidas = (ed) => [['Fecha', 'texto', (x) => dia(x.fecha)], ['Operación', 'texto', (x) => x.t], ['Valor Q', 'monto', (x) => x.valor], ['Partida', 'texto', (x) => (x.p ? nombreP(x.p) : SITUA[x.situacion] || ''), (x) => (x.p ? enlaceP(x.p) : x.situacion !== 'PENDIENTE' ? marca(SITUA[x.situacion]) : ed ? `<button type="button" class="boton secundario-sm" data-a="contabilizar" data-i="${x.id}">${icono('ti-file-plus')} Generar partida</button>` : marca('PENDIENTE'))]];
  // Texto corto con la partida que generó una operación, para el aviso al operarla.
  C.partidaDe = async (ctx, origen, id) => { try { const v = await C.rpc(ctx, 'cre_partida_vista', { p_origen: origen, p_id: id }), p = (v.partidas || []).find((x) => x.estado === 'VIGENTE'); return p ? ` · partida ${nombreP(p)}` : v.situacion === 'PENDIENTE' ? ' · partida pendiente' : ''; } catch { return ''; } };
  // Operaciones a la izquierda y, a la derecha, los datos y el asiento de la elegida.
  C.colsOper = () => [['Fecha', 'texto', (x) => dia(x.fecha)], ['Documento', 'texto', (x) => x.documento || ''], ['Operación', 'texto', (x) => C.TIPO_OPER[x.tipo] || x.tipo], ['Asociado', 'texto', (x) => x.asociado_nombre || ''], ['Crédito o cuenta', 'texto', (x) => x.credito_codigo || x.cuenta_numero || ''], ['Valor Q', 'monto', (x) => x.valor], ['Partida', 'texto', (x) => (x.p ? nombreP(x.p) : SITUA[x.situacion] || x.situacion), (x) => (x.p ? enlaceP(x.p) : marca(SITUA[x.situacion] || x.situacion))]];
  C.TIPO_OPER = { CONCESIÓN: 'Concesión de crédito', DESEMBOLSO: 'Desembolso', CUOTA: 'Pago de cuota', CAPITAL: 'Abono a capital', INICIAL: 'Pago inicial', APORTACIÓN: 'Aportación de ahorro', RETIRO: 'Retiro de ahorro', 'INTERÉS AHORRO': 'Pago de intereses', PENALIZACIÓN: 'Penalización', COMPENSACIÓN: 'Compensación', AJUSTE: 'Ajuste de ahorro', OTRO: 'Otro recibo', RENTA: 'Facturación de renta', MANTENIMIENTO: 'Facturación de mantenimiento', SERVICIOS: 'Facturación de servicios', 'MORA DE RENTA': 'Mora de renta', 'OTRO DE RENTA': 'Otro cargo de propiedad', 'DEPÓSITO EN GARANTÍA': 'Depósito en garantía', 'COBRO DE RENTA': 'Cobro de renta', 'DEVOLUCIÓN DE DEPÓSITO': 'Devolución de depósito' };
  C.panelContable = (ctx, s, ops, op = {}) => {
    const cols = op.cols || C.colsOper(), o = ops.find((x) => x.id === op.sel) || ops[0], act = s.querySelector('.csc-alto');
    if (!ops.length) { s.innerHTML = `<p class="tk-vacio">${op.vacio || 'Sin operaciones.'}</p>`; return null; }
    if (!act) s.innerHTML = '<div class="csc csc-alto"><section class="csc-ops"></section><section class="crv csc-der"><div class="csc-dat"></div><div class="cas-caja"></div></section></div>';
    C.tabla(s.querySelector('.csc-ops'), cols, ops, { clic: true, sel: o.id, mantener: true, ver: act ? null : (x) => x.id === o.id });
    s.querySelector('.csc-dat').innerHTML = C.datos([[o.area === 'PROPIEDADES' ? 'Inquilino' : 'Asociado', [o.asociado_codigo, o.asociado_nombre].filter(Boolean).join(' · ')], ['Identificación', o.asociado_documento], [o.area === 'PROPIEDADES' ? 'Contrato' : 'Crédito', [o.credito_codigo, o.credito_tipo].filter(Boolean).join(' · ')], ['Cuenta de ahorro', o.cuenta_numero], ['Certificado', o.certificado_numero], ['Beneficiario', o.beneficiario], ['Forma de pago', o.forma], ['Documento de pago', o.documento_pago], ['Cuenta bancaria', o.cuenta_bancaria], ['Operado por', o.usuario]].filter(([, x]) => x));
    C.verAsiento(ctx, s.querySelector('.cas-caja'), o.k, o.ref, o.t); return o.id;
  };
  C.contabilizar = async (a, el, ctx, despues) => { if (a !== 'contabilizar') return false; const [o, id] = el.dataset.i.split(':'); await C.rpc(ctx, 'cre_contabilizar', { p_origen: o, p_id: Number(id) }); aviso('Partida generada'); await despues(); return true; };
  // Partida de una operación: la generada, la anulada con su motivo o, si está pendiente, el asiento que se va a generar.
  function asiento(v, id, titulo, ed, alReversar) {
    const ps = v.partidas || [], z = v.situacion === 'GENERADA' ? ps.find((p) => p.estado === 'VIGENTE' && !p.reversion) : ps[0], prev = ['PENDIENTE', 'GLOBAL', 'AL AUTORIZAR'].includes(v.situacion), ls = prev ? v.lineas : z?.lineas || [], t = (k) => ls.reduce((s, l) => r2(s + num(l[k])), 0), m = (x) => (num(x) ? fmt.monto(num(x)) : '');
    const nota = { GENERADA: alReversar ? 'Al reversar el pago esta partida se anula sola. Si su mes ya está cerrado, se genera la partida contraria en el mes actual.' : '',
      PENDIENTE: v.error ? '' : 'Este es el asiento que se genera al contabilizar.', 'AL AUTORIZAR': 'Esta partida se registra sola al autorizar la solicitud.', GLOBAL: 'Ya está incluido en la partida global de su mes, hecha a mano: no se contabiliza de nuevo.', 'SIN VALOR': 'El recibo no tiene valor: no lleva partida.',
      'SIN PARTIDA': 'El recibo se anuló sin tener partida.', REVERTIDA: 'La partida original se conserva y esta es la partida contraria.' }[v.situacion] || '';
    return `<header class="cas-cab"><div><small>${esc(titulo)}</small><h4>${z && !prev ? `Partida ${enlaceP(z)}` : prev ? 'Asiento contable' : 'Contabilización'}</h4></div>${marca(SITUA[v.situacion] || v.situacion)}${v.situacion === 'PENDIENTE' && ed ? boton('contabilizar', 'Contabilizar', 'ti-book-upload', { p: 1, dis: !!v.error }).replace('data-a', `data-i="${id}" data-a`) : ''}</header>
      ${z && !prev ? `<p class="cas-dat">${[['Fecha', dia(z.fecha)], ['Usuario', z.usuario], ...(z.motivo ? [['Motivo', z.motivo]] : [])].map(([k, x]) => `<span>${k}: <b>${esc(x || '')}</b></span>`).join('')}</p>` : ''}
      ${v.error ? `<p class="cre-aviso">${esc(v.error)}</p>` : ''}${ls.length ? `<div class="crv-ancho"><table class="crp-conceptos cas ${v.situacion === 'ANULADA' ? 'cas-anulada' : ''}"><thead><tr><th>Cuenta</th><th>Nombre</th><th class="num">Debe</th><th class="num">Haber</th></tr></thead><tbody>${ls.map((l) => `<tr><td>${esc(l.cuenta)}</td><td title="${esc(l.nombre || '')}">${esc(l.nombre || 'No está en el catálogo')}</td><td class="num">${m(l.debe)}</td><td class="num">${m(l.haber)}</td></tr>`).join('')}</tbody><tfoot><tr><th colspan="2">Total</th><th class="num">${fmt.monto(t('debe'))}</th><th class="num">${fmt.monto(t('haber'))}</th></tr></tfoot></table></div>` : ''}
      ${nota ? `<p class="cre-info">${nota}</p>` : ''}`;
  }
  C.asiento = asiento; C.enlacePartida = enlaceP;
  C.verAsiento = async (ctx, caja, origen, id, titulo, alReversar) => {
    if (!caja) return; const yo = `${origen}:${id}`; if (caja.dataset.op !== yo) caja.innerHTML = '<p class="tk-vacio">Cargando…</p>'; caja.dataset.op = yo;
    let h; try { h = asiento(await C.rpc(ctx, 'cre_partida_vista', { p_origen: origen, p_id: id }), yo, titulo, ctx.ed, alReversar); } catch (e) { h = `<p class="cre-aviso">${esc(C.texto(falta667(e)))}</p>`; }
    if (caja.dataset.op === yo) caja.innerHTML = h;
  };

  // ---------------- Cuentas de asociados ----------------
  const COLS_MOV = [['Fecha', 'texto', (x) => dia(x.fecha)], ['Movimiento', 'texto', (x) => x.tipo], ['Observaciones', 'texto', (x) => x.observaciones], ['Crédito a la cuenta', 'monto', (x) => (x.anulado ? 0 : Math.max(0, num(x.valor)))], ['Débito a la cuenta', 'monto', (x) => (x.anulado ? 0 : Math.max(0, -num(x.valor)))], ['Saldo', 'numero', (x) => fmt.monto(x.saldo)], ['Estado', 'texto', (x) => (x.anulado ? 'ANULADO' : 'OPERADO'), (x) => marca(x.anulado ? 'ANULADO' : 'OPERADO')]];
  const COLS_CTA = () => C.colsOper().filter(([t]) => !['Asociado', 'Crédito o cuenta'].includes(t));
  const conSaldo = (ms) => { let s = 0; return ms.map((m) => { if (!m.anulado) s = r2(s + num(m.valor)); return { ...m, saldo: s }; }); };
  window.PANTALLAS['aho-cuentas'] = (cont, _m, extra) => {
    let xs = [], B, tipos, planes, h = null, tab = 'mov', cual = null, cop = null; const c0 = () => xs.find((x) => x.id === cual), disp = (c) => r2(num(c.saldo) - num(c.en_certificados));
    const refrescar = async (ctx) => { const id = cual; xs[xs.findIndex((x) => x.id === id)] = await dato(ctx.sb.from('aho_cuentas_resumen').select('*').eq('id', id).single()); h = null; await ctx.pintar(); };
    C.pantalla(cont, {
      titulo: 'Cuentas de asociados', icono: 'ti-pig-money', grupo: 'Ahorros', dos: true, f: { estado: 'ACTIVA', sel: Number(extra) || null },
      filtros: (ctx) => [`${C.fSel('estado', 'Estado', [['ACTIVA', 'Activas'], ['CERRADA', 'Cerradas']], { todos: 'Todas' })}${C.fBuscar('Cuenta o asociado')}`, `${ctx.ed ? boton('nueva', 'Nueva cuenta', 'ti-plus', { p: 1 }) : ''}${C.EXP}`],
      cargar: async (ctx) => { [B, xs, tipos, planes] = await Promise.all([C.base(ctx), C.deLoc(ctx, 'aho_cuentas_resumen', 'numero'), C.deLoc(ctx, 'aho_tipos_cuenta'), C.deLoc(ctx, 'aho_planes')]); h = null; },
      pintar: async (ctx, f) => {
        const ys = C.buscar(xs.filter((x) => !f.estado || x.estado === f.estado || x.id === f.sel), f.q, 'numero', 'asociado_nombre', 'asociado_codigo'); ctx.vis = ys;
        if (!ys.some((x) => x.id === f.sel)) f.sel = ys[0]?.id ?? null; cual = f.sel;
        C.lista(ctx.pMae, ys, (x) => ({ a: x.numero, b: x.asociado_nombre, c: x.tipo_nombre, d: Q(x.saldo), marca: x.estado }), f.sel, 'No hay cuentas con ese filtro.');
        if (!cual) { ctx.pDet.innerHTML = ctx.vacio(ctx.ed ? 'Abre la primera cuenta con «Nueva cuenta».' : 'Sin cuentas.', 'ti-pig-money'); return; }
        if (h?.id !== cual) { h = null; detalle(ctx); const id = cual, [mov, cer] = await Promise.all([C.leerTodo(() => ctx.sb.from('aho_movimientos').select('*').eq('cuenta_id', id).order('fecha').order('id')), C.leerTodo(() => ctx.sb.from('aho_certificados').select('*').eq('cuenta_id', id).order('numero'))]); if (id !== cual) return; h = { id, mov: conSaldo(mov), cer }; }
        detalle(ctx);
      },
      clic: (e, ctx) => { const o = tab === 'conta' && !e.target.closest('button, a') && e.target.closest('.csc-ops tbody tr[data-id]'); if (o) { cop = o.dataset.id; return C.panelContable(ctx, ctx.pDet.querySelector('.cre-tab'), h.ops, { sel: cop, cols: COLS_CTA() }); } const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; detalle(ctx); } },
      accion: async (a, el, ctx, f) => {
        const c = c0(), T = hoy(); if (await C.contabilizar(a, el, ctx, () => refrescar(ctx))) return;
        if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo: 'Listado de cuentas de ahorro', filas: ctx.vis, cols: [['Cuenta', 'texto', (x) => x.numero], ['Asociado', 'texto', (x) => x.asociado_nombre], ['Tipo', 'texto', (x) => x.tipo_nombre], ['Apertura', 'texto', (x) => dia(x.fecha)], ['Saldo Q', 'monto', (x) => num(x.saldo)], ['En certificados Q', 'monto', (x) => num(x.en_certificados)], ['Disponible Q', 'monto', disp], ['Estado', 'texto', (x) => x.estado]] });
        if (await recibo.accion(a, el, ctx, B, h?.mov.map((m) => ({ id: m.recibo_id, serie: '', numero: '', valor: Math.abs(num(m.valor)) })), () => refrescar(ctx))) return;
        if (a === 'nueva') { const as = await C.asociados(ctx); return C.ventana({ titulo: 'Nueva cuenta de ahorro', textoBoton: 'Abrir cuenta', valor: { fecha: T, tipo_id: tipos.find((t) => t.activo)?.id }, nota: 'El número de la cuenta se asigna solo.', campos: [{ k: 'asociado_id', t: 'Asociado', tipo: 'lista', op: C.opAsociados(as), req: true, ancho: 4 }, { k: 'tipo_id', t: 'Tipo de cuenta', tipo: 'sel', op: B.op(tipos), req: true, ancho: 2 }, { k: 'fecha', t: 'Fecha de apertura', tipo: 'fecha', max: T, req: true, ancho: 2 }],
          guardar: async (v) => { let r; try { r = await dato(ctx.sb.from('aho_cuentas').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, numero: '', ...v }).select().single()); } catch (e) { throw /asociado_id/.test(e.message) ? new Error('El asociado ya tiene una cuenta de ese tipo') : e; } f.sel = r.id; aviso(`Cuenta ${r.numero} abierta`); await ctx.recargar(); } }); }
        if (a === 'aportar' || a === 'retirar') { const ret = a === 'retirar'; return C.ventana({ titulo: ret ? 'Retirar de la cuenta' : 'Aportar a la cuenta', sub: `${c.numero} · ${c.asociado_nombre} · disponible ${Q(disp(c))}`, ancho: 'cre-ancho', textoBoton: ret ? 'Operar retiro' : 'Operar aportación', valor: { fecha: T, forma: 'EFECTIVO' }, cambio: (k) => k === 'forma', campos: () => [{ k: 'valor', t: 'Valor Q', tipo: 'num', dec: 2, req: 'mayor', ancho: 2 }, { k: 'fecha', t: 'Fecha', tipo: 'fecha', max: T, req: true, ancho: 2 }, ...C.camposPago(ctx, B), { k: 'obs', t: 'Observaciones', ancho: 4 }],
          guardar: async (v) => { const id = await C.rpc(ctx, 'aho_movimiento', { p_cuenta: c.id, p_tipo: ret ? 'RETIRO' : 'APORTACIÓN', p_fecha: v.fecha, p_valor: r2(v.valor), p_formas: C.formas(v, v.valor), p_observaciones: v.obs || null }); await refrescar(ctx); recibo.listo(ctx, id, ret ? 'Retiro operado' : 'Aportación operada'); } }); }
        if (a === 'certificado') return C.ventana({ titulo: 'Nuevo certificado a plazo', sub: `${c.numero} · disponible ${Q(disp(c))}`, textoBoton: 'Proyectar', valor: { capital: disp(c), anios: 1, fecha: T }, nota: 'Queda proyectado hasta que se autorice en Certificados.',
          campos: [{ k: 'capital', t: 'Capital Q', tipo: 'num', dec: 2, req: 'mayor', ancho: 2 }, { k: 'anios', t: 'Plazo en años', tipo: 'num', req: 'mayor' }, { k: 'fecha', t: 'Fecha', tipo: 'fecha', req: true }, { k: 'tasa', t: '% anual distinto al del plan', tipo: 'num', nulo: true, ancho: 2 }, { k: 'i', tipo: 'info', ancho: 4, html: (v) => proyeccion(planes, v) }],
          guardar: async (v) => { const id = await C.rpc(ctx, 'aho_proyectar', { p_cuenta: c.id, p_capital: r2(v.capital), p_anios: Math.round(v.anios), p_fecha: v.fecha, p_tasa: v.tasa ?? null }); aviso('Certificado proyectado'); location.hash = `#/creditos/aho-certificados/${id}`; } });
        if (a === 'cerrar') { if (num(c.saldo)) return aviso('La cuenta todavía tiene saldo: retíralo antes de cerrarla'); if (!confirm(`¿Cerrar la cuenta ${c.numero}?`)) return; await dato(ctx.sb.from('aho_cuentas').update({ estado: 'CERRADA' }).eq('id', c.id)); return refrescar(ctx); }
        if (a === 'abrir') { await dato(ctx.sb.from('aho_cuentas').update({ estado: 'ACTIVA' }).eq('id', c.id)); return refrescar(ctx); }
        if (a === 'estado') return C.exportar(ctx, 'pdf', { titulo: 'Estado de cuenta de ahorro', cols: COLS_MOV, filas: h.mov, parametros: [`Cuenta: ${c.numero}`, `Asociado: ${c.asociado_nombre}`, `Saldo: ${Q(c.saldo)}`, `En certificados: ${Q(c.en_certificados)}`] });
      }
    });
    function detalle(ctx) {
      const c = c0(), act = ctx.ed && c.estado === 'ACTIVA';
      ctx.pDet.innerHTML = `<div class="cre-panel"><header class="cre-cab"><div><h3>${esc(c.numero)} · ${esc(c.asociado_nombre)}</h3><small>${esc(c.tipo_nombre)} · abierta el ${dia(c.fecha)}</small></div>${marca(c.estado)}</header><div class="ec-kpis cre-k3">${C.kpi('Saldo', Q(c.saldo))}${C.kpi('En certificados', Q(c.en_certificados))}${C.kpi('Disponible', Q(disp(c)))}</div>${C.pestanas([['mov', 'Movimientos'], ['cer', 'Certificados'], ['conta', 'Contabilización']], tab)}<section class="cre-tab"></section>
        <footer class="cre-acc">${act ? `${boton('aportar', 'Aportar', 'ti-arrow-down-circle', { p: 1 })}${boton('retirar', 'Retirar', 'ti-arrow-up-circle')}${boton('certificado', 'Nuevo certificado', 'ti-certificate')}` : ''}${boton('estado', 'Estado de cuenta', 'ti-printer')}${act ? boton('cerrar', 'Cerrar cuenta', 'ti-lock') : ctx.ed ? boton('abrir', 'Reabrir cuenta', 'ti-lock-open') : ''}</footer></div>`;
      const s = ctx.pDet.querySelector('.cre-tab'); if (!h) { s.innerHTML = '<p class="tk-vacio">Cargando…</p>'; return; }
      if (tab === 'conta') {
        const ver = () => { cop = C.panelContable(ctx, s, h.ops, { sel: cop, cols: COLS_CTA(), vacio: 'La cuenta no tiene operaciones por contabilizar.' }); };
        if (h.ops) return ver(); s.innerHTML = '<p class="tk-vacio">Cargando…</p>'; const yo = h;
        return void C.partidas(ctx, (x) => x.eq('cuenta_id', c.id)).then((ps) => { yo.ops = ps.reverse(); if (h === yo && tab === 'conta' && s.isConnected) ver(); }, (e) => { s.innerHTML = `<p class="tk-vacio">${esc(C.texto(e))}</p>`; });
      }
      if (tab === 'mov') return C.tabla(s, [...COLS_MOV, ['', 'texto', () => '', (x) => (x.recibo_id ? `${ibtn('r_partida', x.recibo_id, 'Ver contabilización', 'ti-book-2')}${ibtn('r_imprimir', x.recibo_id, 'Imprimir recibo', 'ti-printer')}${ctx.ed && !x.anulado && x.tipo !== 'PENALIZACIÓN' ? ibtn('r_anular', x.recibo_id, 'Anular recibo', 'ti-ban', 'rp-peligro') : ''}` : '')]], h.mov, { total: true, ver: h.mov.length ? (x) => x.id === h.mov.at(-1).id : null, vacio: 'Sin movimientos.' });
      C.tabla(s, [['No.', 'texto', (x) => String(x.numero), (x) => `<a class="rp-enlace" href="#/creditos/aho-certificados/${x.id}">${x.numero}</a>`], ['Fecha', 'texto', (x) => dia(x.fecha)], ['Vence', 'texto', (x) => dia(x.vence)], ['Años', 'entero', (x) => x.anios], ['% anual', 'numero', (x) => num(x.tasa)], ['Capital Q', 'monto', (x) => num(x.capital)], ['Estado', 'texto', (x) => x.estado, (x) => marca(x.estado)]], h.cer, { vacio: 'Sin certificados.' });
    }
  };
  function proyeccion(planes, v) {
    const c = r2(v.capital), a = Math.round(num(v.anios)), p = planes.filter((x) => x.activo && c >= num(x.desde) && c <= num(x.hasta)).at(-1), t = v.tasa ?? (p ? num(a >= 10 ? p.tasa_10 : a >= 5 ? p.tasa_5 : p.tasa_1) : null);
    return t == null ? 'No hay un plan para ese capital: indica la tasa.' : `${p ? `${esc(p.nombre)} · ` : ''}<b>${t} %</b> anual · interés mensual <b>${Q(r2(c * t / 1200))}</b> · total en el plazo <b>${Q(r2(r2(c * t / 1200) * a * 12))}</b>`;
  }

  // ---------------- Certificados ----------------
  const pagarIntereses = (ctx, B, cer, cuotas, despues) => {
    const total = r2(cuotas.reduce((t, x) => t + num(x.valor), 0)), T = hoy();
    C.ventana({ titulo: 'Pagar intereses', sub: `Certificado No. ${cer.numero} · ${cuotas.length} cuota(s) · ${Q(total)}`, ancho: 'cre-ancho', textoBoton: 'Operar pago', valor: { fecha: T, forma: 'CHEQUE' }, cambio: (k) => k === 'forma', campos: () => [{ k: 'fecha', t: 'Fecha', tipo: 'fecha', max: T, req: true }, ...C.camposPago(ctx, B)],
      guardar: async (v) => { const id = await C.rpc(ctx, 'aho_pagar_intereses', { p_ids: cuotas.map((x) => x.id), p_fecha: v.fecha, p_formas: C.formas(v, total) }); await despues(); recibo.listo(ctx, id, 'Intereses pagados'); } });
  };
  window.PANTALLAS['aho-certificados'] = (cont, _m, extra) => {
    let xs = [], B, planes, pens, h = null, cual = null; const c0 = () => xs.find((x) => x.id === cual), T0 = hoy();
    const leer = (ctx, id) => { let q = ctx.sb.from('aho_certificados').select('*, aho_cuentas(numero, asociado_id, cre_asociados(codigo, nombre))'); return id ? q.eq('id', id) : q.eq('localidad_id', ctx.sel.loc).order('numero', { ascending: false }); };
    const fila = (x) => ({ ...x, cuenta: x.aho_cuentas?.numero || '', asociado: x.aho_cuentas?.cre_asociados?.nombre || '', asociado_codigo: x.aho_cuentas?.cre_asociados?.codigo || '' });
    const refrescar = async (ctx) => { const id = cual; xs[xs.findIndex((x) => x.id === id)] = fila(await dato(leer(ctx, id).single())); h = null; await ctx.pintar(); };
    C.pantalla(cont, {
      titulo: 'Certificados', icono: 'ti-certificate', grupo: 'Ahorros', dos: true, f: { estado: '', sel: Number(extra) || null },
      filtros: () => [`${C.fSel('estado', 'Estado', ['PROYECTADO', 'VIGENTE', 'FINALIZADO', 'PENALIZADO', 'ANULADO'], { todos: 'Todos' })}${C.fBuscar('No., cuenta o asociado')}`, C.EXP],
      cargar: async (ctx) => { let c; [B, c, planes, pens] = await Promise.all([C.base(ctx), C.leerTodo(() => leer(ctx)), C.deLoc(ctx, 'aho_planes'), C.deLoc(ctx, 'aho_penalizaciones')]); xs = c.map(fila); h = null; },
      pintar: async (ctx, f) => {
        const ys = C.buscar(xs.filter((x) => !f.estado || x.estado === f.estado || x.id === f.sel), f.q, 'numero', 'cuenta', 'asociado'); ctx.vis = ys;
        if (!ys.some((x) => x.id === f.sel)) f.sel = ys[0]?.id ?? null; cual = f.sel;
        C.lista(ctx.pMae, ys, (x) => ({ a: `No. ${x.numero}`, b: x.asociado, c: `Vence ${dia(x.vence)} · ${Math.round(num(x.tasa) * 100) / 100}%`, d: Q(x.capital), marca: x.estado }), f.sel, 'No hay certificados con ese filtro.');
        if (!cual) { ctx.pDet.innerHTML = ctx.vacio('Los certificados se crean desde Cuentas de asociados.', 'ti-certificate'); return; }
        if (h?.id !== cual) { h = null; detalle(ctx); const id = cual, i = await C.leerTodo(() => ctx.sb.from('aho_intereses').select('*').eq('certificado_id', id).order('numero')); if (id !== cual) return; h = { id, i }; }
        detalle(ctx);
      },
      accion: async (a, el, ctx) => {
        const c = c0(), sub = c ? `No. ${c.numero} · ${c.asociado}` : '';
        if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo: 'Listado de certificados', filas: ctx.vis, cols: C.COLS_CERT });
        if (a === 'autorizar') { if (!confirm(`¿Autorizar el certificado No. ${c.numero} por ${Q(c.capital)}? El capital queda reservado hasta ${dia(c.vence)}.`)) return; await C.rpc(ctx, 'aho_autorizar', { p_certificado: c.id, p_autoriza: true, p_motivo: null }); aviso('Certificado autorizado'); return refrescar(ctx); }
        if (a === 'anular') return C.ventana({ titulo: 'Anular certificado proyectado', sub, textoBoton: 'Anular', campos: [{ k: 'motivo', t: 'Motivo', req: true, ancho: 4 }], guardar: async (v) => { await C.rpc(ctx, 'aho_autorizar', { p_certificado: c.id, p_autoriza: false, p_motivo: v.motivo }); await refrescar(ctx); } });
        if (a === 'intereses') { const ys = h.i.filter((x) => x.estado === 'PENDIENTE' && x.fecha <= T0); return ys.length ? pagarIntereses(ctx, B, c, ys, () => refrescar(ctx)) : aviso('No hay intereses vencidos por pagar'); }
        if (a === 'penalizar') return C.ventana({ titulo: 'Retiro anticipado', sub, textoBoton: 'Aplicar penalización', valor: { fecha: T0, pen: pens.find((p) => p.activo)?.id }, nota: 'El capital queda disponible en la cuenta, menos la penalización, y se anulan los intereses que faltan.', campos: [{ k: 'pen', t: 'Penalización', tipo: 'sel', op: B.op(pens), req: true, ancho: 2 }, { k: 'fecha', t: 'Fecha', tipo: 'fecha', max: T0, req: true, ancho: 2 }, { k: 'motivo', t: 'Motivo', req: true, ancho: 4 }, { k: 'i', tipo: 'info', ancho: 4, html: (v) => { const p = pens.find((x) => x.id === v.pen); return p ? `Se descuentan <b>${Q(Math.min(num(c.capital), Math.max(r2(num(c.capital) * num(p.porcentaje) / 100), num(p.valor_minimo))))}</b> (${num(p.porcentaje)} % del capital, mínimo ${Q(p.valor_minimo)})` : ''; } }],
          guardar: async (v) => { await C.rpc(ctx, 'aho_penalizar', { p_certificado: c.id, p_penalizacion: v.pen, p_fecha: v.fecha, p_motivo: v.motivo }); aviso('Penalización aplicada'); await refrescar(ctx); } });
        if (a === 'finalizar') { if (!confirm(`¿Finalizar el certificado No. ${c.numero}? El capital vuelve a quedar disponible en la cuenta.`)) return; await C.rpc(ctx, 'aho_finalizar', { p_certificado: c.id }); aviso('Certificado finalizado'); return refrescar(ctx); }
        if (a === 'imprimir') { const d = await dato(ctx.sb.from('cre_asociados').select('*').eq('id', c.aho_cuentas.asociado_id).single()), ben = await C.leerTodo(() => ctx.sb.from('cre_beneficiarios').select('*').eq('asociado_id', d.id).order('id'));
          return C.imprimir('Certificado de ahorro a plazo', `${C.impEST}<h1>Certificado de ahorro a plazo No. ${c.numero}</h1><h2>Cuenta: ${esc(c.cuenta)} · Estado: ${esc(c.estado)}</h2>${C.impG([['Asociado', `${d.codigo} · ${d.nombre}`, 1], [d.tipo_documento, d.documento], ['Plan', C.nombreDe(planes, c.plan_id)], ['Capital', Q(c.capital)], ['En letras', window.BANCOS.enLetras?.(num(c.capital)) || '', 1], ['Interés anual', `${num(c.tasa)} %`], ['Fecha', dia(c.fecha)], ['Vencimiento', dia(c.vence)], ['Plazo', `${c.anios} año(s)`], ['Interés mensual', Q(h.i[0]?.valor)]])}
            <h3>Beneficiarios</h3>${C.impT(['Nombre', 'Parentesco', 'Porcentaje'], ben.map((b) => [b.nombre, b.parentesco, num(b.porcentaje)]))}<p class="t">El retiro del capital antes de la fecha de vencimiento está sujeto a la penalización vigente de la cooperativa.</p><div class="firmas"><div>${esc(d.nombre)}</div><div>Representante legal</div><div>Autorizado por</div></div>`, { locId: ctx.sel.loc, orgId: ctx.sel.org }); }
      }
    });
    function detalle(ctx) {
      const c = c0(), s1 = (e) => r2((h?.i || []).filter((x) => x.estado === e).reduce((t, x) => t + num(x.valor), 0)), venc = r2((h?.i || []).filter((x) => x.estado === 'PENDIENTE' && x.fecha <= T0).reduce((t, x) => t + num(x.valor), 0)), vig = ctx.ed && c.estado === 'VIGENTE';
      ctx.pDet.innerHTML = `<div class="cre-panel"><header class="cre-cab"><div><h3>Certificado No. ${c.numero} · ${esc(c.asociado)}</h3><small>Cuenta ${esc(c.cuenta)} · ${esc(C.nombreDe(planes, c.plan_id) || 'Tasa especial')} · ${c.anios} año(s) del ${dia(c.fecha)} al ${dia(c.vence)}</small></div>${marca(c.estado)}</header>
        <div class="ec-kpis">${C.kpi('Capital', Q(c.capital))}${C.kpi('Interés anual', `${num(c.tasa)} %`)}${C.kpi('Interés pagado', Q(s1('PAGADO')))}${C.kpi('Vencido por pagar', Q(venc), venc ? 'cre-rojo' : '')}${C.kpi('Interés pendiente', Q(s1('PENDIENTE')))}${C.kpi('Penalización', Q(c.penalizacion))}</div>${c.motivo ? `<p class="cre-aviso">${esc(c.motivo)}</p>` : ''}<section class="cre-tab"></section>
        <footer class="cre-acc">${ctx.ed && c.estado === 'PROYECTADO' ? `${boton('autorizar', 'Autorizar', 'ti-circle-check', { p: 1 })}${boton('anular', 'Anular', 'ti-ban')}` : ''}${vig || (ctx.ed && venc && ['FINALIZADO', 'PENALIZADO'].includes(c.estado)) ? boton('intereses', 'Pagar intereses vencidos', 'ti-cash', { p: 1, dis: !venc }) : ''}${vig ? (c.vence <= T0 ? boton('finalizar', 'Finalizar', 'ti-flag') : boton('penalizar', 'Retiro anticipado', 'ti-alert-octagon')) : ''}${boton('imprimir', 'Certificado', 'ti-printer')}<a class="boton secundario-sm" href="#/creditos/aho-cuentas/${c.cuenta_id}">${icono('ti-external-link')} Ver cuenta</a></footer></div>`;
      const s = ctx.pDet.querySelector('.cre-tab'); if (!h) { s.innerHTML = '<p class="tk-vacio">Cargando…</p>'; return; }
      const ver = h.i.find((x) => x.estado === 'PENDIENTE');
      C.tabla(s, [['#', 'entero', (x) => x.numero], ['Fecha', 'texto', (x) => dia(x.fecha)], ['Interés Q', 'monto', (x) => num(x.valor)], ['Estado', 'texto', (x) => x.estado, (x) => marca(x.estado === 'PENDIENTE' && x.fecha <= T0 ? 'VENCIDA' : x.estado)], ['', 'texto', () => '', (x) => (x.recibo_id ? ibtn('r_imprimir', x.recibo_id, 'Imprimir recibo', 'ti-printer') : '')]], h.i, { total: true, ver: ver ? (x) => x.id === ver.id : null, vacio: 'Sin cuotas de interés.' });
    }
    const op = cont; op.addEventListener('click', (e) => { const b = e.target.closest('[data-a="r_imprimir"]'); if (b && window.FIN) recibo.imprimir({ sb: window.FIN.sb }, Number(b.dataset.i)).catch((x) => aviso(C.texto(x))); });
  };
  C.COLS_CERT = [['No.', 'texto', (x) => String(x.numero)], ['Cuenta', 'texto', (x) => x.cuenta], ['Asociado', 'texto', (x) => x.asociado], ['Fecha', 'texto', (x) => dia(x.fecha)], ['Vence', 'texto', (x) => dia(x.vence)], ['Años', 'entero', (x) => x.anios], ['% anual', 'numero', (x) => num(x.tasa)], ['Capital Q', 'monto', (x) => num(x.capital)], ['Estado', 'texto', (x) => x.estado, (x) => marca(x.estado)]];

  // ---------------- Pago de intereses ----------------
  window.PANTALLAS['aho-intereses'] = (cont) => {
    let xs = [], B; const sel = new Set();
    const cols = [['Fecha', 'texto', (x) => dia(x.fecha)], ['Certificado', 'texto', (x) => `No. ${x.cer.numero}`], ['Cuenta', 'texto', (x) => x.cuenta], ['Asociado', 'texto', (x) => x.asociado], ['Cuota', 'entero', (x) => x.numero], ['Interés Q', 'monto', (x) => num(x.valor)]];
    C.pantalla(cont, {
      titulo: 'Pago de intereses', icono: 'ti-cash-banknote', grupo: 'Ahorros', f: { hasta: hoy() }, empresa: () => sel.clear(),
      filtros: (ctx) => [`${C.fFecha('hasta', 'Vencidos hasta', 1)}${C.fBuscar('Certificado, cuenta o asociado')}`, `${ctx.ed ? boton('pagar', 'Pagar marcados', 'ti-cash', { p: 1 }) : ''}${C.EXP}`],
      cargar: async (ctx, f) => {
        let i; [B, i] = await Promise.all([C.base(ctx), C.leerTodo(() => ctx.sb.from('aho_intereses').select('*, aho_certificados(id, numero, estado, aho_cuentas(numero, cre_asociados(nombre)))').eq('localidad_id', ctx.sel.loc).eq('estado', 'PENDIENTE').lte('fecha', f.hasta || hoy()).order('fecha').order('id'))]);
        xs = i.filter((x) => ['VIGENTE', 'FINALIZADO', 'PENALIZADO'].includes(x.aho_certificados?.estado)).map((x) => ({ ...x, cer: x.aho_certificados, no: String(x.aho_certificados.numero), cuenta: x.aho_certificados.aho_cuentas?.numero || '', asociado: x.aho_certificados.aho_cuentas?.cre_asociados?.nombre || '' })); sel.clear();
      },
      pintar: (ctx, f) => {
        const pag = ctx.pDet.querySelector('.cre-hueco')?._p?.pag || 0, ys = C.buscar(xs, f.q, 'no', 'cuenta', 'asociado'), m = xs.filter((x) => sel.has(x.id)); ctx.vis = ys;
        ctx.pDet.innerHTML = `<div class="cre-panel"><div class="ec-kpis cre-k3">${C.kpi('Cuotas por pagar', ys.length)}${C.kpi('Total', Q(ys.reduce((t, x) => t + num(x.valor), 0)))}${C.kpi('Marcado para pagar', Q(m.reduce((t, x) => t + num(x.valor), 0)))}</div><div class="cre-hueco"></div></div>`;
        C.tabla(ctx.pDet.querySelector('.cre-hueco'), [['', 'texto', () => '', (x) => `<input type="checkbox" data-marca="${x.id}" aria-label="Marcar" ${sel.has(x.id) ? 'checked' : ''} ${ctx.ed && x.fecha <= hoy() ? '' : 'disabled'}>`], ...cols], ys, { total: true, pag, vacio: 'No hay intereses por pagar a esa fecha.' });
      },
      cambio: (e, ctx) => { const i = Number(e.target.dataset.marca); if (!i) return; const x = xs.find((y) => y.id === i); if (e.target.checked) { [...sel].forEach((k) => { if (xs.find((y) => y.id === k)?.certificado_id !== x.certificado_id) sel.delete(k); }); sel.add(i); } else sel.delete(i); ctx.pintar(); },
      accion: (a, el, ctx, f) => {
        if (a !== 'pagar') return C.exportar(ctx, a, { titulo: 'Intereses por pagar', cols, filas: ctx.vis, parametros: [`Hasta: ${dia(f.hasta)}`] });
        const ys = xs.filter((x) => sel.has(x.id)); return ys.length ? pagarIntereses(ctx, B, ys[0].cer, ys, () => ctx.recargar()) : aviso('Marca las cuotas de un certificado');
      }
    });
  };

  // ---------------- Recibos de ingresos, de egresos y consulta de recibos ----------------
  const TIPOS = ['CUOTA', 'CAPITAL', 'INICIAL', 'APORTACIÓN', 'RETIRO', 'INTERÉS AHORRO', 'PENALIZACIÓN', 'COMPENSACIÓN', 'OTRO'];
  const COLS_REC = [['Fecha', 'texto', (x) => dia(x.fecha)], ['Recibo', 'texto', (x) => `${x.serie}-${x.numero}`], ['Físico', 'texto', (x) => x.recibo_fisico], ['Tipo', 'texto', (x) => x.tipo], ['Asociado', 'texto', (x) => x.asociado], ['Crédito', 'texto', (x) => x.credito], ['Cuota', 'texto', C.cuotasRecibo], ['Concepto', 'texto', (x) => x.concepto], ['Cuenta', 'texto', (x) => C.cuentaRecibo(x, true)], ['Total Q', 'monto', V], ['Estado', 'texto', (x) => x.estado, (x) => marca(x.estado)]];
  // En la consulta general los ingresos y los egresos van en columnas aparte: no se suman entre sí.
  const MOV = (m) => (x) => (x.movimiento === m ? V(x) : 0), COLS_IE = COLS_REC.flatMap((c) => (c[0] === 'Total Q' ? [['Ingreso Q', 'monto', MOV('INGRESO')], ['Egreso Q', 'monto', MOV('EGRESO')]] : [c]));
  const FORMA = ['Forma de pago', 'texto', (x) => MEDIOS.filter(([, k]) => num(x[k])).map(([t]) => t).join(', ')];
  C.leerRecibos = async (ctx, desde, hasta, mov) => (await C.leerTodo(() => { let q = ctx.sb.from('cre_recibos').select(`*, cre_asociados(codigo, nombre), cre_creditos(codigo, tipo_id, cartera_id), cre_recibo_lineas(cre_cuotas(numero)), ${C.SEL_CUENTA}`).eq('localidad_id', ctx.sel.loc).gte('fecha', desde || '1900-01-01').lte('fecha', hasta || '2999-12-31'); if (mov) q = q.eq('movimiento', mov); return q.order('fecha', { ascending: false }).order('id', { ascending: false }); })).map((x) => ({ ...x, asociado: x.cre_asociados?.nombre || '', asociado_codigo: x.cre_asociados?.codigo || '', credito: x.cre_creditos?.codigo || '', num: `${x.serie}-${x.numero}` }));
  const recibos = (titulo, icono_, mov, grupo) => (cont) => {
    let xs = [], B;
    C.pantalla(cont, {
      titulo, icono: icono_, grupo, f: { desde: `${hoy().slice(0, 8)}01`, hasta: hoy(), tipo: '', estado: '', mov: '' },
      filtros: (ctx) => [`${C.fFecha('desde', 'Desde', 1)}${C.fFecha('hasta', 'Hasta', 1)}${mov ? '' : C.fSel('mov', 'Movimiento', [['INGRESO', 'Ingresos'], ['EGRESO', 'Egresos']], { todos: 'Todos' })}${C.fSel('tipo', 'Tipo', TIPOS, { todos: 'Todos' })}${C.fSel('estado', 'Estado', ['OPERADO', 'ANULADO'], { todos: 'Todos' })}${C.fBuscar('Recibo, asociado o crédito')}`, `${ctx.ed && mov ? boton('nuevo', 'Nuevo', 'ti-plus', { p: 1 }) : ''}${C.EXP}`],
      cargar: async (ctx, f) => { [B, xs] = await Promise.all([C.base(ctx), C.leerRecibos(ctx, f.desde, f.hasta, mov)]); },
      pintar: (ctx, f) => {
        const ys = C.buscar(xs.filter((x) => (!f.mov || x.movimiento === f.mov) && (!f.tipo || x.tipo === f.tipo) && (!f.estado || x.estado === f.estado)), f.q, 'num', 'recibo_fisico', 'asociado', 'credito', 'concepto', 'documento'); ctx.vis = ys;
        const op = ys.filter((x) => x.estado === 'OPERADO'), s = (k) => r2(op.reduce((t, x) => t + num(x[k]), 0)), D = (t, k) => window.DR.det.ventana(t, [['Fecha', 'texto', (x) => dia(x.fecha)], ['Recibo', 'texto', (x) => x.num], ['Asociado', 'texto', (x) => x.asociado], ['Valor Q', 'monto', (x) => num(x[k])]], op.filter((x) => num(x[k])));
        const uno = mov || f.mov, M1 = (m) => op.filter((x) => x.movimiento === m), t1 = (m) => r2(M1(m).reduce((t, x) => t + num(x.valor), 0)), D1 = (t, m) => window.DR.det.ventana(t, [['Fecha', 'texto', (x) => dia(x.fecha)], ['Recibo', 'texto', (x) => x.num], ['Asociado', 'texto', (x) => x.asociado], ['Valor Q', 'monto', (x) => num(x.valor)]], M1(m));
        const kp = uno ? `${C.kpi(`Total (${op.length})`, Q(s('valor')), '', D('Total', 'valor'))}${MEDIOS.map(([t, k]) => C.kpi(t, Q(s(k)), '', D(t, k))).join('')}` : `${C.kpi(`Ingresos (${M1('INGRESO').length})`, Q(t1('INGRESO')), '', D1('Ingresos', 'INGRESO'))}${C.kpi(`Egresos (${M1('EGRESO').length})`, Q(t1('EGRESO')), '', D1('Egresos', 'EGRESO'))}${C.kpi('Ingresos menos egresos', Q(r2(t1('INGRESO') - t1('EGRESO'))))}`;
        ctx.pDet.innerHTML = `<div class="cre-panel"><div class="ec-kpis">${kp}</div><div class="cre-hueco"></div></div>`;
        C.tabla(ctx.pDet.querySelector('.cre-hueco'), [...(uno ? COLS_REC : COLS_IE), ['', 'texto', () => '', (x) => recibo.botones(x, ctx.ed)]], ys, { total: true, vacio: 'Sin recibos en el período.' });
      },
      accion: async (a, el, ctx, f) => {
        if (await recibo.accion(a, el, ctx, B, xs, () => ctx.recargar())) return;
        if (a === 'nuevo') return recibo.libre(ctx, B, { movimiento: mov, despues: () => ctx.recargar() });
        return C.exportar(ctx, a, { titulo, cols: !mov && !f.mov ? [...COLS_IE.slice(0, 9), FORMA, ...COLS_IE.slice(9)] : [...COLS_REC.slice(0, 9), ...MEDIOS.map(([t, k]) => [t, 'monto', (x) => (x.estado === 'ANULADO' ? 0 : num(x[k]))]), ...COLS_REC.slice(9)], filas: ctx.vis, parametros: [`Del ${dia(f.desde)} al ${dia(f.hasta)}`] });
      }
    });
  };
  window.PANTALLAS['cre-recibos-ingreso'] = recibos('Recibos de ingresos', 'ti-receipt', 'INGRESO', 'Ahorros');
  window.PANTALLAS['cre-recibos-egreso'] = recibos('Recibos de egresos', 'ti-receipt-refund', 'EGRESO', 'Ahorros');
  window.PANTALLAS['cre-consulta-recibos'] = recibos('Consulta de recibos', 'ti-file-search', '', 'Consultas');
})();
