// Créditos Cooperativa: Cotizaciones y Solicitudes de crédito (datos, cuotas, garantías, liquidación e impresos).
//   La solicitud se ingresa, se finaliza y se autoriza; al autorizarla el proceso cre_autorizar crea el crédito con sus cuotas.
(function () {
  const C = window.CRE, { esc, fmt, num, r2, Q, icono, boton, marca, dato, aviso, hoy } = C;
  const dia = (f) => (f ? fmt.fechaDia(f) : '');
  const TIPOS = ['NUEVA SOLICITUD', 'AMPLIACIÓN', 'NOVACIÓN', 'RENEGOCIACIÓN'];
  const GAR = { INMUEBLE: [['finca', 'Finca'], ['folio', 'Folio'], ['libro', 'Libro'], ['catastro', 'Registro catastral'], ['direccion', 'Dirección', 4]], 'VEHÍCULO': [['tipo', 'Tipo de vehículo'], ['marca', 'Marca'], ['modelo', 'Modelo'], ['placa', 'Placa']], FIADOR: [['documento', 'No. de documento'], ['telefono', 'Teléfono'], ['trabajo', 'Lugar de trabajo'], ['ingresos', 'Ingresos mensuales Q'], ['direccion', 'Dirección', 4]], OTROS: [] };
  // Años del plan con sus totales.
  function porAnio(plan) { const m = new Map(); plan.forEach((c) => { const a = c.fecha_pago.slice(0, 4), x = m.get(a) || { id: a, n: 0, interes: 0, capital: 0, otros: 0 }; x.n++; x.interes += num(c.interes); x.capital += num(c.capital); x.otros += num(c.otros); m.set(a, x); }); return [...m.values()]; }
  C.porAnio = porAnio;

  function crear(clase) {
    const sol = clase === 'SOLICITUD', titulo = sol ? 'Solicitudes de crédito' : 'Cotizaciones';
    return (cont, _m, extra) => {
      let xs = [], as, B, prev = [], v = null, tab = 'solicitud', sucio = false, gar = null, plan = null, clavePlan = '', credito = null, geo = null, docs = null, conta = null, cop = null;
      const de = (id) => as.find((a) => a.id === id), abierta = () => !v.id || ['INGRESADO'].includes(v.estado);
      const seguir = () => !sucio || confirm('Hay cambios sin guardar. ¿Continuar sin guardarlos?');
      const nueva = () => ({ clase, codigo: '', tipo_solicitud: 'NUEVA SOLICITUD', creditos_anteriores: [], fecha: hoy(), primera_cuota: C.sumaMeses(hoy(), 1), monto: null, cuotas: 12, tasa: 0, tasa_mora: 0, otros_cuota: 0, comision: 0, honorarios: 0, meses_interes: 0, ingreso_asociado: 0, pagos_admon: 0, estado: 'INGRESADO' });
      const deAsociado = () => prev.filter((c) => c.asociado_id === v.asociado_id && (['ACTIVO', 'JURÍDICO'].includes(c.estado) || v.creditos_anteriores.includes(c.id)));
      const campos = () => [
        { k: 'asociado_id', t: 'Asociado', tipo: 'lista', op: [...C.opAsociados(as), ...as.filter((a) => a.id === v?.asociado_id && a.estado !== 'ACTIVO').map((a) => [a.id, `${a.codigo} · ${a.nombre}`])], req: true, ancho: 2 },
        { k: 'tipo_solicitud', t: 'Tipo de solicitud', tipo: 'sel', op: TIPOS, req: true, si: () => sol }, { k: 'sector_id', t: 'Sector', tipo: 'sel', op: (x) => B.lista('SECTOR', x.sector_id) },
        { k: 'ant', tipo: 'info', ancho: 4, si: (x) => sol && x.tipo_solicitud !== 'NUEVA SOLICITUD', html: () => anteriores() },
        { k: 'exonera_interes', t: 'Exonerar el interés vencido', tipo: 'check', ancho: 2, si: (x) => sol && x.tipo_solicitud !== 'NUEVA SOLICITUD' }, { k: 'exonera_mora', t: 'Exonerar la mora y los gastos', tipo: 'check', ancho: 2, si: (x) => sol && x.tipo_solicitud !== 'NUEVA SOLICITUD' },
        { k: 'tipo_id', t: 'Tipo de crédito', tipo: 'sel', op: (x) => B.op(B.tipos, x.tipo_id), req: true }, { k: 'amortizacion_id', t: 'Amortización', tipo: 'sel', op: (x) => B.op(B.amort, x.amortizacion_id), req: true }, { k: 'destino_id', t: 'Destino', tipo: 'sel', op: (x) => B.lista('DESTINO', x.destino_id) }, { k: 'garantia_id', t: 'Garantía', tipo: 'sel', op: (x) => B.lista('GARANTÍA', x.garantia_id) },
        { k: 'monto', t: 'Monto Q', tipo: 'num', dec: 2, req: 'mayor' }, { k: 'dimensional_id', t: 'Plazo', tipo: 'sel', op: (x) => B.op(B.dims.filter((d) => !d.tipo_id || d.tipo_id === x.tipo_id), x.dimensional_id) }, { k: 'cuotas', t: 'Cuotas', tipo: 'num', req: 'mayor' }, { k: 'tasa', t: '% interés anual', tipo: 'num' },
        { k: 'tasa_mora', t: '% mora anual', tipo: 'num' }, { k: 'otros_cuota', t: 'Otros por cuota Q', tipo: 'num', dec: 2 }, { k: 'fecha', t: 'Fecha', tipo: 'fecha', req: true }, { k: 'primera_cuota', t: 'Primera cuota', tipo: 'fecha', req: true },
        { k: 'cartera_id', t: 'Cartera', tipo: 'sel', op: (x) => B.op(B.carteras, x.cartera_id) }, { k: 'notario_id', t: 'Notario', tipo: 'sel', op: (x) => B.op(B.terceros.filter((t) => t.tipo === 'NOTARIO'), x.notario_id) }, { k: 'colaborador_id', t: 'Asesor o colaborador', tipo: 'sel', op: (x) => B.op(B.terceros.filter((t) => t.tipo === 'COLABORADOR'), x.colaborador_id) }, { k: 'revisado', t: 'Papelería revisada', tipo: 'check', si: () => sol },
        { k: 'observaciones', t: 'Observaciones', ancho: 4 }];
      const camposLiq = [{ k: 'comision', t: 'Comisión del asesor Q', tipo: 'num', dec: 2 }, { k: 'honorarios', t: 'Honorarios notariales Q', tipo: 'num', dec: 2 }, { k: 'meses_interes', t: 'Meses de interés anticipado', tipo: 'num' }, { k: 'ingreso_asociado', t: 'Ingreso de asociado Q', tipo: 'num', dec: 2 }, { k: 'pagos_admon', t: 'Pagos administrativos Q', tipo: 'num', dec: 2 }];
      const anteriores = () => { const cs = deAsociado(); return `<b>Créditos que se cancelan con este</b>${cs.map((c) => `<label class="cre-chk"><input type="checkbox" data-ant="${c.id}" ${v.creditos_anteriores.includes(c.id) ? 'checked' : ''} ${editable ? '' : 'disabled'}> ${esc(c.codigo)} · capital pendiente ${Q(c.capital_pendiente)} · vencido ${Q(c.vencido)}</label>`).join('') || '<span>El asociado no tiene créditos activos.</span>'}`; };
      let editable = false;
      async function leerPlan(ctx) {
        const m = B.amort.find((a) => a.id === v.amortizacion_id)?.metodo, k = JSON.stringify([v.monto, v.tasa, v.cuotas, v.fecha, v.primera_cuota, m, v.otros_cuota]);
        if (k === clavePlan && plan) return plan;
        if (!(num(v.monto) > 0) || !(num(v.cuotas) > 0) || !m || !v.primera_cuota) return null;
        const xs = await C.rpc(ctx, 'cre_plan_cuotas', { p_monto: num(v.monto), p_tasa: num(v.tasa), p_cuotas: Math.round(num(v.cuotas)), p_inicio: v.fecha, p_primera: v.primera_cuota, p_metodo: m });
        plan = xs.map((c) => ({ ...c, id: c.numero, otros: num(v.otros_cuota) })); clavePlan = k; return plan;
      }
      // Lo que falta de los créditos anteriores, con las mismas reglas del proceso de autorización.
      async function saldoAnteriores(ctx) {
        if (!v.creditos_anteriores.length || v.tipo_solicitud === 'NUEVA SOLICITUD') return [];
        const qs = await C.leerTodo(() => ctx.sb.from('cre_cuotas').select('*').in('credito_id', v.creditos_anteriores).gt('saldo', 0).order('id'));
        return v.creditos_anteriores.map((id) => ({ id, codigo: prev.find((c) => c.id === id)?.codigo || '', valor: r2(qs.filter((q) => q.credito_id === id).reduce((t, q) => t + num(q.capital) - num(q.pag_capital) + (v.exonera_interes || q.fecha_inicio >= v.fecha ? 0 : num(q.interes) - num(q.pag_interes) + num(q.otros) - num(q.pag_otros)) + (v.exonera_mora ? 0 : num(q.mora) - num(q.pag_mora) + num(q.gastos) - num(q.pag_gastos)), 0)) }));
      }
      async function liquidacion(ctx) {
        const [p, ant] = [await leerPlan(ctx), await saldoAnteriores(ctx)], int = r2((p || []).slice(0, num(v.meses_interes)).reduce((t, c) => t + num(c.interes), 0));
        const ls = [['Comisión del asesor', num(v.comision)], ['Honorarios notariales', num(v.honorarios)], [`Intereses anticipados (${num(v.meses_interes)} meses)`, int], ['Ingreso de asociado', num(v.ingreso_asociado)], ['Pagos administrativos', num(v.pagos_admon)], ...ant.map((x) => [`Cancelación del crédito ${x.codigo}`, x.valor])];
        return { ls, int, total: r2(ls.reduce((t, x) => t + x[1], 0)), liquido: r2(num(v.monto) - ls.reduce((t, x) => t + x[1], 0)) };
      }
      const op = {
        titulo, icono: sol ? 'ti-file-dollar' : 'ti-calculator', grupo: 'Créditos Cooperativa', dos: true, f: { estado: '', sel: Number(extra) || null },
        filtros: (ctx) => [`${C.fSel('estado', 'Estado', sol ? ['INGRESADO', 'FINALIZADO', 'AUTORIZADO', 'RECHAZADO'] : ['INGRESADO', 'RECHAZADO'], { todos: 'Todos' })}${C.fBuscar('Código o asociado')}`, `${ctx.ed ? boton('nuevo', 'Nueva', 'ti-plus', { p: 1 }) : ''}${C.EXP}`],
        cargar: async (ctx) => {
          [B, as, xs, prev] = await Promise.all([C.base(ctx), C.asociados(ctx), C.leerTodo(() => ctx.sb.from('cre_solicitudes').select('*').eq('localidad_id', ctx.sel.loc).eq('clase', clase).order('fecha', { ascending: false }).order('id', { ascending: false })), sol ? C.deLoc(ctx, 'cre_creditos_resumen', 'codigo') : []]);
          C.recientes(xs).forEach((x) => { x.nombre = de(x.asociado_id)?.nombre || ''; }); v = null; sucio = false;
        },
        pintar: async (ctx, f) => {
          const ys = C.buscar(xs.filter((x) => !f.estado || x.estado === f.estado || x.id === f.sel), f.q, 'codigo', 'nombre'); ctx.vis = ys;
          if (f.sel !== 0 && !ys.some((x) => x.id === f.sel)) f.sel = ys[0]?.id ?? null;
          if (v && (v.id || 0) !== f.sel && !seguir()) f.sel = v.id || 0;
          C.lista(ctx.pMae, ys, (x) => ({ a: x.codigo, b: x.nombre, c: `${dia(x.fecha)} · ${x.cuotas} cuotas · ${Math.round(num(x.tasa) * 100) / 100}%`, d: Q(x.monto), marca: x.estado }), f.sel, `No hay ${titulo.toLowerCase()} con ese filtro.`);
          if (f.sel == null) { v = null; ctx.pDet.innerHTML = ctx.vacio(ctx.ed ? 'Crea la primera con «Nueva».' : 'Sin registros.', op.icono); return; }
          if (!v || (v.id || 0) !== f.sel) {
            v = f.sel ? { ...xs.find((x) => x.id === f.sel) } : nueva(); v.creditos_anteriores = [...(v.creditos_anteriores || [])]; sucio = false; plan = null; clavePlan = ''; docs = conta = cop = null; gar = v.id ? null : []; credito = null; if (!v.id) tab = 'solicitud';
          }
          if (v.id && !gar) { const id = v.id; const [g, c] = await Promise.all([C.leerTodo(() => ctx.sb.from('cre_garantias').select('*').eq('solicitud_id', id).order('id')), dato(ctx.sb.from('cre_creditos').select('id, codigo').eq('solicitud_id', id).maybeSingle())]); if (v?.id !== id) return; gar = g; credito = c; if (sol && !docs) { const w = v; C.leerDocumentos(ctx, w.asociado_id).then((d) => { if (v !== w) return; docs = docs || d; const t = ctx.pDet.querySelector('[data-tab="documentos"]'); if (t && !t.querySelector('.cre-cta')) t.insertAdjacentHTML('beforeend', C.cuantos(d.filter(propia).length)); }, () => {}); } }
          await detalle(ctx);
        },
        clic: (e, ctx) => { const o = tab === 'contabilidad' && !e.target.closest('button, a') && e.target.closest('.csc-ops tbody tr[data-id]'); if (o) { cop = o.dataset.id; return dibujarConta(ctx); } const t = e.target.closest('[data-tab]'); if (!t) return; if (!v.id && ['garantias', 'documentos', 'contabilidad'].includes(t.dataset.tab)) return aviso('Guarda primero la solicitud'); tab = t.dataset.tab; detalle(ctx); },
        cambio: (e, ctx) => {
          if (e.target.dataset.ant) { const id = Number(e.target.dataset.ant); v.creditos_anteriores = e.target.checked ? [...v.creditos_anteriores, id] : v.creditos_anteriores.filter((x) => x !== id); sucio = true; return; }
          const c = C.tomar(e.target, tab === 'liquidacion' ? camposLiq : campos(), v); if (!c) return; sucio = true;
          const k = c.k;
          if (k === 'tipo_id') { const t = B.tipos.find((x) => x.id === v.tipo_id); if (t?.amortizacion_id) v.amortizacion_id = t.amortizacion_id; if (v.dimensional_id && !B.dims.some((d) => d.id === v.dimensional_id && (!d.tipo_id || d.tipo_id === v.tipo_id))) v.dimensional_id = null; }
          if (k === 'dimensional_id') { const d = B.dims.find((x) => x.id === v.dimensional_id); if (d) Object.assign(v, { cuotas: d.cuotas, tasa: num(d.tasa), tasa_mora: num(d.tasa_mora) }); }
          if (k === 'colaborador_id' || (k === 'monto' && v.colaborador_id)) { const t = B.terceros.find((x) => x.id === v.colaborador_id); if (!t || num(t.comision)) v.comision = r2(num(v.monto) * num(t?.comision) / 100); }
          if (k === 'fecha' && v.fecha) v.primera_cuota = C.sumaMeses(v.fecha, 1);
          if (k === 'asociado_id' || k === 'tipo_solicitud') { if (k === 'asociado_id' || v.tipo_solicitud === 'NUEVA SOLICITUD') v.creditos_anteriores = []; if (v.tipo_solicitud === 'NUEVA SOLICITUD') { v.exonera_interes = false; v.exonera_mora = false; } }
          if (tab === 'liquidacion' || ['tipo_id', 'dimensional_id', 'colaborador_id', 'fecha', 'asociado_id', 'tipo_solicitud'].includes(k)) { const n = e.target.name; Promise.resolve(detalle(ctx)).then(() => { if (document.activeElement === document.body) ctx.pDet.querySelector(`[name="${n}"]`)?.focus(); }); }
        },
        accion
      };
      const propia = (x) => x.solicitud_id === v.id || (!!credito && x.credito_id === credito.id);
      async function detalle(ctx) {
        editable = ctx.ed && abierta(); const a = de(v.asociado_id), cs = [['solicitud', sol ? 'Solicitud' : 'Cotización'], ['cuotas', 'Cuotas'], ['anual', 'Resumen por año'], ...(sol ? [['garantias', 'Garantías']] : []), ['liquidacion', 'Liquidación'], ...(sol ? [['contabilidad', 'Contabilización'], ['documentos', `Documentos${docs && v.id ? C.cuantos(docs.filter(propia).length) : ''}`]] : [])];
        ctx.pDet.innerHTML = `<div class="cre-panel"><header class="cre-cab">${C.FOTO}<div><h3>${v.id ? `${esc(v.codigo)} · ${esc(a?.nombre || '')}` : sol ? 'Nueva solicitud' : 'Nueva cotización'}</h3><small>${v.id ? [dia(v.fecha), v.tipo_solicitud, C.nombreDe(B.tipos, v.tipo_id)].filter(Boolean).map(esc).join(' · ') : 'El código se asigna al guardar'}</small></div>${v.id ? marca(v.estado) : ''}</header>${C.pestanas(cs, tab)}<section class="cre-tab"></section>
          <footer class="cre-acc">${editable ? boton('guardar', 'Guardar', 'ti-device-floppy', { p: 1 }) : ''}${tab === 'solicitud' && ctx.ed && a ? boton('foto', 'Fotografía', 'ti-camera') : ''}${tab === 'garantias' && editable ? boton('garantia', 'Agregar garantía', 'ti-plus') : ''}${sol && v.id && tab === 'documentos' ? C.botonesDocumento(ctx.ed) : ''}
          ${!v.id ? boton('cancelar', 'Cancelar', 'ti-x') : `${ctx.ed && sol && v.estado === 'INGRESADO' ? boton('finalizar', 'Finalizar', 'ti-check') : ''}${ctx.ed && v.estado === 'FINALIZADO' ? `${boton('autorizar', 'Autorizar', 'ti-circle-check', { p: 1 })}${boton('regresar', 'Regresar a ingresado', 'ti-arrow-back-up')}` : ''}${ctx.ed && !sol && v.estado === 'INGRESADO' ? boton('convertir', 'Convertir en solicitud', 'ti-file-arrow-right') : ''}${ctx.ed && ['INGRESADO', 'FINALIZADO'].includes(v.estado) ? boton('rechazar', 'Rechazar', 'ti-ban') : ''}
          ${sol ? boton('p_solicitud', 'Solicitud', 'ti-printer') : ''}${boton('p_propuesta', 'Propuesta', 'ti-printer')}${boton('p_plan', 'Plan de pagos', 'ti-printer')}${sol ? boton('p_liquidacion', 'Liquidación', 'ti-printer') : ''}${credito ? `<a class="boton secundario-sm" href="#/creditos/cre-creditos/${credito.id}">${icono('ti-external-link')} Ver crédito</a>` : ''}${ctx.ed && !credito ? boton('eliminar', 'Eliminar', 'ti-trash', { cls: 'cre-peligro' }) : ''}`}</footer></div>`;
        C.ponerFoto(ctx, a || null);
        const s = ctx.pDet.querySelector('.cre-tab');
        if (tab === 'solicitud') { s.innerHTML = `${v.motivo_rechazo ? `<p class="cre-aviso">Motivo del rechazo: ${esc(v.motivo_rechazo)}</p>` : ''}${C.formulario(campos(), v, editable)}`; return; }
        if (tab === 'documentos') {
          const w = v; if (!docs) { s.innerHTML = '<p class="tk-vacio">Cargando…</p>'; const d = await C.leerDocumentos(ctx, w.asociado_id); if (v !== w) return; docs = d; if (tab !== 'documentos' || !s.isConnected) return; }
          return C.expediente(s, B, { sb: ctx.sb, docs, ed: ctx.ed, propio: propia });
        }
        if (tab === 'contabilidad') { if (!conta) { s.innerHTML = '<p class="tk-vacio">Preparando la contabilización…</p>'; await leerConta(ctx); } return dibujarConta(ctx); }
        s.innerHTML = '<p class="tk-vacio">Calculando…</p>'; const actual = v, t = tab;
        const [p, L] = [await leerPlan(ctx), t === 'liquidacion' ? await liquidacion(ctx) : null];
        if (v !== actual || tab !== t || !s.isConnected) return;
        if (t === 'garantias') return C.tabla(s, [['Clase', 'texto', (x) => x.clase], ['Descripción', 'texto', (x) => x.descripcion], ['Datos', 'texto', (x) => GAR[x.clase].map(([k, n]) => (x.datos?.[k] ? `${n}: ${x.datos[k]}` : '')).filter(Boolean).join(' · ')], ['Valor Q', 'monto', (x) => num(x.valor)], ...(editable ? [['', 'texto', () => '', (x) => `<button type="button" class="icono-boton rp-peligro" data-a="quitar" data-i="${x.id}" aria-label="Quitar" title="Quitar">${icono('ti-trash')}</button>`]] : [])], gar || [], { total: true, vacio: 'Sin garantías.' });
        if (!p) { s.innerHTML = '<p class="tk-vacio">Indica el monto, las cuotas, la amortización y la primera cuota.</p>'; return; }
        if (t === 'cuotas') return C.tabla(s, [['#', 'entero', (x) => x.numero], ['Inicio', 'texto', (x) => dia(x.fecha_inicio)], ['Fecha de pago', 'texto', (x) => dia(x.fecha_pago)], ['Interés', 'monto', (x) => num(x.interes)], ['Capital', 'monto', (x) => num(x.capital)], ['Otros', 'monto', (x) => x.otros], ['Cuota', 'monto', (x) => r2(num(x.interes) + num(x.capital) + x.otros)], ['Saldo de capital', 'numero', (x) => fmt.monto(num(x.saldo))]], p, { total: true });
        if (t === 'anual') return C.tabla(s, [['Año', 'texto', (x) => x.id], ['Cuotas', 'entero', (x) => x.n], ['Interés', 'monto', (x) => r2(x.interes)], ['Capital', 'monto', (x) => r2(x.capital)], ['Otros', 'monto', (x) => r2(x.otros)], ['Total', 'monto', (x) => r2(x.interes + x.capital + x.otros)]], porAnio(p), { total: true });
        s.innerHTML = `${C.formulario(camposLiq, v, editable)}<table class="cre-liq"><tbody><tr><td>Monto del crédito</td><td class="num">${fmt.monto(num(v.monto))}</td></tr>${L.ls.map(([n, x]) => `<tr><td>(−) ${esc(n)}</td><td class="num">${fmt.monto(x)}</td></tr>`).join('')}</tbody><tfoot><tr><td>Líquido a recibir</td><td class="num ${L.liquido < 0 ? 'pc-rojo' : ''}">${fmt.monto(L.liquido)}</td></tr></tfoot></table>${L.liquido < 0 ? '<p class="cre-aviso">Los descuentos pasan del monto del crédito.</p>' : ''}`;
      }
      // ---------------- Contabilización de la liquidación (script 671) ----------------
      const falta671 = (e) => (e?.code === 'PGRST202' && /cre_solicitud_contable/.test(e.message || '') ? new Error('Falta instalar el script 671 (Contabilización de la liquidación) en Supabase.') : e);
      async function leerConta(ctx, generar = false) { const w = v, r = await C.rpc(ctx, 'cre_solicitud_contable', { p_solicitud: w.id, p_generar: generar }).catch((e) => { throw falta671(e); }); if (v === w) conta = r; return r; }
      const resultado = (k) => ({ 'AL AUTORIZAR': 'Guardado. Su partida quedó calculada y se registra al autorizar', INCOMPLETA: `Guardado. Todavía no se puede contabilizar: ${k.error}` }[k.situacion] || 'Guardado');
      const NOTAS = { 'AL AUTORIZAR': 'Partida calculada con la liquidación guardada. Se registra sola al autorizar la solicitud, porque hasta entonces no hay crédito que cobrar.', INCOMPLETA: 'Con los datos guardados la solicitud no se puede autorizar ni contabilizar.', PENDIENTE: 'Hay operaciones sin partida: genera las que faltan.', GENERADA: 'Las partidas de la liquidación ya están en la contabilidad.', GLOBAL: 'Está incluido en la partida global de su mes, hecha a mano.', 'SIN PARTIDA': 'El crédito se anuló sin cobros: no lleva partida.', 'NO CORRESPONDE': 'La solicitud no generó un crédito: no lleva partida.' };
      function dibujarConta(ctx) {
        const s = ctx.pDet.querySelector('.cre-tab'), k = conta; if (!s || !k || tab !== 'contabilidad') return;
        const ops = k.operaciones.map((o) => ({ ...o, situacion: k.proyectada && o.situacion === 'PENDIENTE' ? 'AL AUTORIZAR' : o.situacion })), o = ops.find((x) => x.id === cop) || ops[0], de1 = (x) => (x.partidas || []).find((p) => p.estado === 'VIGENTE' && !p.reversion);
        const lineas = (x) => ((k.proyectada || x.situacion === 'PENDIENTE' ? x.lineas : de1(x)?.lineas) || []), ctas = new Map(); ops.forEach((x) => lineas(x).forEach((l) => { const c = ctas.get(l.cuenta) || { id: l.cuenta, nombre: l.nombre, s: 0 }; c.s = r2(c.s + num(l.debe) - num(l.haber)); ctas.set(l.cuenta, c); }));
        const saldos = [...ctas.values()].filter((c) => c.s), falta = ops.some((x) => x.situacion === 'PENDIENTE'), kp = [['Partidas', String(ops.filter(de1).length || (k.proyectada ? ops.length : 0))], ['Valor contabilizado', Q(ops.reduce((t, x) => r2(t + lineas(x).reduce((u, l) => u + num(l.debe), 0)), 0))], ...(num(k.por_pagar) ? [['Desembolsos por pagar', Q(k.por_pagar)]] : [])];
        s.innerHTML = `<div class="csc-cab">${marca(k.situacion)}<p>${esc(sucio ? 'Hay cambios sin guardar: guarda para recalcular la contabilización.' : NOTAS[k.situacion] || '')}</p>${ops.length ? kp.map(([t, x]) => C.kpi(t, x)).join('') : ''}${falta && ctx.ed ? boton('contabilizar_sol', 'Generar partidas', 'ti-book-upload', { p: 1 }) : ''}</div>
          ${k.error ? `<p class="cre-aviso">${esc(k.error)}</p>` : ''}${num(k.sin_detalle) && k.situacion !== 'NO CORRESPONDE' ? `<p class="cre-info">El sistema anterior no guardó el detalle de ${Q(k.sin_detalle)} de esta liquidación: ese valor queda en desembolsos por pagar.</p>` : ''}
          ${ops.length ? `<div class="csc"><div class="csc-izq"><section class="csc-ops" style="height:${Math.min(ops.length, 10) * 29 + 76}px"></section>${saldos.length ? `<section class="crv"><h5>Efecto en la contabilidad</h5><div class="crv-ancho"><table class="crp-conceptos"><thead><tr><th>Cuenta</th><th>Nombre</th><th class="num">Debe</th><th class="num">Haber</th></tr></thead><tbody>${saldos.map((c) => `<tr><td>${esc(c.id)}</td><td>${esc(c.nombre || 'No está en el catálogo')}</td><td class="num">${c.s > 0 ? fmt.monto(c.s) : ''}</td><td class="num">${c.s < 0 ? fmt.monto(-c.s) : ''}</td></tr>`).join('')}</tbody></table></div></section>` : ''}</div><section class="crv cas-caja">${C.asiento(o, o.id, `${dia(o.fecha)} · ${o.titulo}`, false)}</section></div>` : ''}`;
        const t = s.querySelector('.csc-ops'); if (t) C.tabla(t, [['Fecha', 'texto', (x) => dia(x.fecha)], ['Operación', 'texto', (x) => x.titulo], ['Valor Q', 'monto', (x) => num(x.valor)], ['Partida', 'texto', (x) => (de1(x) ? `PD ${de1(x).numero}` : x.situacion), (x) => (de1(x) ? C.enlacePartida(de1(x)) : marca(x.situacion))]], ops, { clic: true, sel: o.id });
      }
      async function guardar(ctx, silencio, mas = {}) {
        const cs = campos(), m = C.revisar(cs, v) || C.revisar(camposLiq, v); if (m) { tab = 'solicitud'; await detalle(ctx); aviso(m); return false; }
        v.cuotas = Math.round(v.cuotas); v.meses_interes = Math.round(v.meses_interes);
        if (v.cuotas > 600) { aviso('Las cuotas van de 1 a 600'); return false; } if (v.primera_cuota <= v.fecha) { aviso('La primera cuota debe ser después de la fecha'); return false; }
        if (v.tipo_solicitud !== 'NUEVA SOLICITUD' && !v.creditos_anteriores.length) { aviso('Marca los créditos que se cancelan con esta solicitud'); return false; }
        const d = { clase, creditos_anteriores: v.creditos_anteriores, tipo_solicitud: v.tipo_solicitud, exonera_interes: !!v.exonera_interes, exonera_mora: !!v.exonera_mora, revisado: !!v.revisado };
        [...cs, ...camposLiq].filter((c) => c.k !== 'ant' && !(c.k in d)).forEach((c) => { d[c.k] = v[c.k] ?? null; });
        const r = await dato(v.id ? ctx.sb.from('cre_solicitudes').update({ ...d, ...mas }).eq('id', v.id).select().single() : ctx.sb.from('cre_solicitudes').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, codigo: '', ...d, ...mas }).select().single());
        tomarFila(ctx, r); if (!silencio) aviso('Guardado'); await ctx.pintar(); return true;
      }
      function tomarFila(ctx, r) { r.nombre = de(r.asociado_id)?.nombre || ''; const i = xs.findIndex((x) => x.id === r.id); if (i < 0) xs.unshift(r); else xs[i] = r; v = { ...r, creditos_anteriores: [...(r.creditos_anteriores || [])] }; sucio = false; conta = cop = null; ctx.f.sel = r.id; gar ||= []; }
      const estado = async (ctx, d, t) => { const r = await dato(ctx.sb.from('cre_solicitudes').update(d).eq('id', v.id).select().single()); tomarFila(ctx, r); aviso(t); await ctx.pintar(); };
      async function accion(a, el, ctx, f) {
        if (a === 'pdf' || a === 'excel') return C.exportar(ctx, a, { titulo, filas: ctx.vis, parametros: [f.estado ? `Estado: ${f.estado}` : 'Todos los estados'], cols: [['Código', 'texto', (x) => x.codigo], ['Fecha', 'texto', (x) => dia(x.fecha)], ['Asociado', 'texto', (x) => x.nombre], ['Tipo de crédito', 'texto', (x) => C.nombreDe(B.tipos, x.tipo_id)], ['Cuotas', 'entero', (x) => x.cuotas], ['% interés', 'numero', (x) => num(x.tasa)], ['Monto Q', 'monto', (x) => num(x.monto)], ['Estado', 'texto', (x) => x.estado]] });
        if (a === 'nuevo') { if (!seguir()) return; v = null; sucio = false; f.sel = 0; return ctx.pintar(); }
        if (a === 'cancelar') { v = null; sucio = false; f.sel = null; return ctx.pintar(); }
        if (a === 'guardar') {
          if (!sol) return guardar(ctx);
          // Al guardar se calcula la contabilización de la liquidación con los datos guardados.
          if (!(await guardar(ctx, true))) return; const w = v;
          try { const k = await leerConta(ctx); if (v === w) aviso(resultado(k)); if (tab === 'contabilidad') dibujarConta(ctx); } catch (e) { aviso(`Guardado. ${C.texto(e)}`); } return;
        }
        if (a === 'eliminar') { if (!confirm(`¿Eliminar ${v.codigo}? No se puede deshacer.`)) return; await dato(ctx.sb.from('cre_solicitudes').delete().eq('id', v.id)); xs = xs.filter((x) => x.id !== v.id); v = null; sucio = false; f.sel = null; aviso('Eliminada'); return ctx.pintar(); }
        if (sucio && editable && !(await guardar(ctx, true))) return;
        if (a === 'contabilizar_sol') { const k = await leerConta(ctx, true); dibujarConta(ctx); return aviso(k.situacion === 'PENDIENTE' ? 'Algunas partidas no se pudieron generar: revisa el motivo en cada operación' : 'Partidas generadas'); }
        if (a.startsWith('doc_')) return C.accionDocumento(a, el, ctx, B, { organizacion_id: v.organizacion_id, localidad_id: v.localidad_id, asociado_id: v.asociado_id, solicitud_id: v.id, credito_id: credito?.id, codigo: v.codigo, docs, asociado: de(v.asociado_id), datos: async () => ({ ...v, plan: await leerPlan(ctx), garantias: gar, liquido: (await liquidacion(ctx)).liquido }) }, async () => { docs = null; await detalle(ctx); });
        if (a === 'finalizar') { const L = await liquidacion(ctx); if (L.liquido < 0) return aviso('Los descuentos pasan del monto del crédito'); if (!confirm('¿Finalizar la solicitud? Queda lista para autorizarse y ya no se modifica.')) return; return estado(ctx, { estado: 'FINALIZADO' }, 'Solicitud finalizada'); }
        if (a === 'regresar') return estado(ctx, { estado: 'INGRESADO' }, 'La solicitud se puede modificar otra vez');
        if (a === 'rechazar') return C.ventana({ titulo: 'Rechazar', sub: v.codigo, campos: [{ k: 'motivo', t: 'Motivo del rechazo', tipo: 'area', req: true, ancho: 4 }], textoBoton: 'Rechazar', guardar: (d) => estado(ctx, { estado: 'RECHAZADO', motivo_rechazo: d.motivo }, 'Rechazada') });
        if (a === 'convertir') { if (!confirm('¿Convertir la cotización en solicitud de crédito?')) return; const r = await dato(ctx.sb.from('cre_solicitudes').update({ clase: 'SOLICITUD' }).eq('id', v.id).select('id').single()); location.hash = `#/creditos/cre-solicitudes/${r.id}`; return; }
        if (a === 'autorizar') {
          const L = await liquidacion(ctx); if (!confirm(`¿Autorizar el crédito ${v.codigo} por ${Q(v.monto)}? Se crean sus ${v.cuotas} cuotas y un líquido a recibir de ${Q(L.liquido)}.`)) return;
          const id = await C.rpc(ctx, 'cre_autorizar', { p_solicitud: v.id }); aviso('Crédito autorizado'); location.hash = `#/creditos/cre-creditos/${id}`; return;
        }
        if (a === 'garantia') return C.ventana({ titulo: 'Agregar garantía', valor: { clase: 'INMUEBLE' }, cambio: (k) => k === 'clase', campos: (d) => [{ k: 'clase', t: 'Clase', tipo: 'sel', op: Object.keys(GAR), req: true, ancho: 2 }, { k: 'valor', t: 'Valor Q', tipo: 'num', dec: 2, ancho: 2 }, { k: 'descripcion', t: d.clase === 'FIADOR' ? 'Nombre del fiador' : 'Descripción', req: true, ancho: 4 }, ...GAR[d.clase].map(([k, t, n]) => ({ k: `d_${k}`, t, ancho: n || 2 }))],
          guardar: async (d) => { await dato(ctx.sb.from('cre_garantias').insert({ organizacion_id: v.organizacion_id, localidad_id: v.localidad_id, solicitud_id: v.id, clase: d.clase, descripcion: d.descripcion, valor: d.valor, datos: Object.fromEntries(GAR[d.clase].map(([k]) => [k, d[`d_${k}`] || null])) })); gar = null; await ctx.pintar(); } });
        if (a === 'quitar') { if (!confirm('¿Quitar la garantía?')) return; await dato(ctx.sb.from('cre_garantias').delete().eq('id', Number(el.dataset.i))); gar = null; return ctx.pintar(); }
        if (a.startsWith('p_')) return imprimir(a.slice(2), ctx);
      }
      async function imprimir(que, ctx) {
        const E = C.impEST, G = C.impG, T = C.impT, a = await dato(ctx.sb.from('cre_asociados').select('*').eq('id', v.asociado_id).single()), o = { locId: ctx.sel.loc, orgId: ctx.sel.org }, tipo = C.nombreDe(B.tipos, v.tipo_id), p = await leerPlan(ctx), L = await liquidacion(ctx);
        const cab = `<h2>${esc(v.codigo)} · Asociado: ${esc(a.codigo)} · Fecha: ${dia(v.fecha)}</h2>`, firma = (xs) => `<div class="firmas">${xs.map((x) => `<div>${x}</div>`).join('')}</div>`, emp = esc(C.empresaDe(ctx));
        if (que === 'plan') return C.exportar(ctx, 'pdf', { titulo: 'Plan de pagos', filas: p || [], parametros: [`Código: ${v.codigo}`, `Asociado: ${a.nombre}`, `Monto: ${Q(v.monto)}`, `Interés anual: ${num(v.tasa)} %`], cols: [['#', 'texto', (x) => String(x.numero)], ['Fecha de pago', 'texto', (x) => dia(x.fecha_pago)], ['Interés', 'monto', (x) => num(x.interes)], ['Capital', 'monto', (x) => num(x.capital)], ['Otros', 'monto', (x) => x.otros], ['Cuota', 'monto', (x) => r2(num(x.interes) + num(x.capital) + x.otros)]] });
        if (que === 'propuesta') return C.imprimir('Propuesta de crédito', `${E}<h1>Propuesta de crédito</h1>${cab}<p class="t">El objetivo de esta propuesta es dejar constancia de que las partes están de acuerdo con los porcentajes y valores de la operación; el asociado acepta y entiende los términos propuestos.</p>
          ${G([['Asociado', a.nombre, 1], ['Tipo de crédito', tipo, 1], ['Monto solicitado', Q(v.monto)], ['Plazo', `${v.cuotas} cuotas`], ['Interés anual', `${num(v.tasa)} %`], ['Interés mensual', `${r2(num(v.tasa) / 12)} %`], ['Amortización', C.nombreDe(B.amort, v.amortizacion_id), 1], ['Primera cuota', dia(v.primera_cuota)], ['Valor de la primera cuota', p ? Q(num(p[0].interes) + num(p[0].capital) + p[0].otros) : '']])}<h3>Descuentos a realizarse</h3>${T(['Concepto', 'Valor Q'], [...L.ls, ['LÍQUIDO A RECIBIR', L.liquido]])}
          <p class="t">• Los gastos legales pueden cambiar si al verificar el registro de la propiedad existen errores que deban corregirse.<br>• El asociado puede abonar a capital o cancelar el total cuando lo desee.</p>${firma([esc(a.nombre), 'Por la cooperativa'])}`, o);
        geo ||= await Promise.all([C.leerTodo(() => ctx.sb.from('departamentos').select('id, nombre').order('id')), C.leerTodo(() => ctx.sb.from('municipios').select('id, nombre').order('id'))]).then(([deptos, munis]) => ({ deptos, munis }));
        if (que === 'solicitud') {
          const g = (k) => (gar || []).filter((x) => x.clase === k), x = a.ficha || {}, otros = prev.filter((c) => c.asociado_id === a.id);
          return C.imprimir('Solicitud de crédito', `${E}<h1>Solicitud de crédito</h1>${cab}<h3>Solicitante (deudor)</h3>${G(C.impPersonales(a, B, geo))}<h3>Cónyuge</h3>${G([['Nombre', x.conyuge?.nombre, 1], ['Lugar de trabajo', x.conyuge?.empresa], ['Ingresos mensuales Q', x.conyuge?.ingresos ? fmt.monto(num(x.conyuge.ingresos)) : '']])}<h3>Trabajo</h3>${G([['Empresa o negocio', x.empleo?.empresa, 1], ['Puesto', x.empleo?.puesto], ['Teléfono', x.empleo?.telefono], ['Ingresos mensuales Q', fmt.monto(num(a.ingresos))], ['Egresos mensuales Q', fmt.monto(num(a.egresos))], ['Dirección', x.empleo?.direccion, 1]])}
            <h3>Referencias</h3>${T(['Clase', 'Nombre', 'Teléfono', 'Parentesco o relación'], (x.referencias || []).map((r) => [r.clase, r.nombre, r.telefono, r.relacion]))}
            <h3>Datos de la solicitud</h3>${G([['Tipo de crédito', tipo, 1], ['Monto solicitado', Q(v.monto)], ['Plazo', `${v.cuotas} cuotas`], ['Destino', B.n(v.destino_id), 1], ['Forma de pago', C.nombreDe(B.amort, v.amortizacion_id)], ['Interés anual', `${num(v.tasa)} %`]])}
            <h3>Garantías</h3>${T(['Clase', 'Descripción', 'Datos', 'Valor Q'], (gar || []).map((y) => [y.clase, y.descripcion, GAR[y.clase].map(([k, n]) => (y.datos?.[k] ? `${n}: ${y.datos[k]}` : '')).filter(Boolean).join(' · '), num(y.valor)]))}
            <h3>Créditos anteriores</h3>${T(['Crédito', 'Fecha', 'Estado', 'Monto Q', 'Capital pendiente Q'], otros.map((c) => [c.codigo, dia(c.fecha), c.situacion, num(c.monto), num(c.capital_pendiente)]))}
            <p class="t">Esta solicitud y la papelería que se adjunta pasan a ser propiedad de ${emp}. Declaro que la información consignada aquí es verídica, exacta y completa y doy mi autorización para que sea verificada, sin que esto signifique compromiso para la cooperativa.</p>${firma(['Firma del solicitante', 'Lugar y fecha', g('FIADOR').length ? 'Firma del fiador' : 'Recibido por'])}`, o);
        }
        // Liquidación: primero los datos complementarios del reporte.
        const DOCS = ['Representación legal', 'DPI de las partes', 'RTU de las partes', 'Certificación RENAP', 'Escritura de compraventa original', 'Escritura constitutiva', 'Certificación de matrícula municipal', 'Certificación de matrícula fiscal', 'Avalúo', 'Planos del bien inmueble', 'Autorización para investigarlo', 'Punto de acta'];
        C.ventana({ titulo: 'Datos de la liquidación', sub: v.codigo, textoBoton: 'Imprimir', campos: [{ k: 'rep', t: 'Quién actúa en representación legal', ancho: 2 }, { k: 'tel', t: 'Teléfonos', ancho: 2 }, { k: 'otros', t: 'Otros datos', ancho: 4 }, { tipo: 'seccion', t: 'Documentación presentada' }, ...DOCS.map((t, i) => ({ k: `d${i}`, t, tipo: 'check', ancho: 2 })), { k: 'otro', t: 'Otros documentos', ancho: 4 }],
          guardar: (d) => { C.imprimir('Liquidación del crédito', `${E}<h1>Liquidación, documentación presentada y orden de emisión de cheque</h1>${cab}${G([['Nombre del asociado', a.nombre, 1], ['Teléfono', a.telefono], ['Monto solicitado y aprobado', Q(v.monto)], ['Actúa en representación legal', d.rep, 1], ['Teléfonos', d.tel], ['Otros datos', d.otros]])}
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px"><div><h3>Liquidación del monto prestado</h3>${T(['Concepto', 'Valor Q'], [['Monto prestado', num(v.monto)], ...L.ls.map(([n, x]) => [`(−) ${n}`, x]), ['LÍQUIDO A RECIBIR', L.liquido]])}</div><div><h3>Documentación presentada</h3>${T(['Documento', 'Presentado'], [...DOCS.map((t, i) => [t, d[`d${i}`] ? 'X' : '']), ['Otros', d.otro]])}</div></div>
            <p class="t"><b>CHEQUE A NOMBRE DE: ${esc(a.nombre)}</b></p><p class="t">Con la firma de la presente declaro que acepto y confirmo que los datos contenidos en ella son verdaderos, y autorizo que los montos expuestos me sean descontados del préstamo concedido, pagándome únicamente la diferencia. Autorizo también a la cooperativa para verificar la información proporcionada por cualquier medio legal.</p>${firma(['Firma del asociado', 'Huella dactilar', 'Autorizado por'])}`, o); } });
      }
      C.pantalla(cont, op);
    };
  }
  window.PANTALLAS['cre-cotizaciones'] = crear('COTIZACIÓN');
  window.PANTALLAS['cre-solicitudes'] = crear('SOLICITUD');
})();
