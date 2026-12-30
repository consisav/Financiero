// Créditos Cooperativa: procesos (cargar mora, contabilizar, flujo proyectado), consultas (estado del asociado, vencimientos)
//   y reportes de créditos y de ahorros. Los reportes se ven en pantalla y salen en PDF o Excel con las mismas columnas.
(function () {
  const C = window.CRE, { esc, fmt, num, r2, Q, icono, boton, marca, aviso, hoy } = C;
  const dia = (f) => (f ? fmt.fechaDia(f) : ''), suma = (xs, f) => r2(xs.reduce((t, x) => t + num(f(x)), 0)), vivo = (c) => ['ACTIVO', 'JURÍDICO'].includes(c.estado);
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'], mesT = (m) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
  const panel = (ctx, kpis, k = 'cre-k3') => { ctx.pDet.innerHTML = `<div class="cre-panel">${kpis ? `<div class="ec-kpis ${k}">${kpis}</div>` : ''}<div class="cre-hueco"></div></div>`; return ctx.pDet.querySelector('.cre-hueco'); };
  const verCred = (x) => `<a class="icono-boton" href="#/creditos/cre-creditos/${x.id}" title="Ver crédito" aria-label="Ver crédito">${icono('ti-external-link')}</a>`;

  // ---------------- Cargar mora ----------------
  window.PANTALLAS['cre-mora'] = (cont) => {
    let xs = [];
    const cols = [...C.COLS_CRED.slice(0, 2), ['Cuotas vencidas', 'entero', (x) => num(x.cuotas_vencidas)], ['Días de atraso', 'entero', (x) => num(x.dias_mora)], ['% mora', 'numero', (x) => num(x.tasa_mora)], ['Capital pendiente Q', 'monto', (x) => num(x.capital_pendiente)], ['Mora Q', 'monto', (x) => num(x.mora_pendiente)], ['Gastos Q', 'monto', (x) => num(x.gastos_pendiente)], ['Vencido Q', 'monto', (x) => num(x.vencido)], ['Estado', 'texto', (x) => x.situacion, (x) => marca(x.situacion)]];
    C.pantalla(cont, {
      titulo: 'Cálculo de mora', icono: 'ti-percentage', grupo: 'Procesos', f: { fecha: hoy() },
      filtros: (ctx) => [`${C.fFecha('fecha', 'Calcular hasta')}${C.fBuscar('Crédito o asociado')}`, `${ctx.ed ? boton('mora', 'Calcular mora', 'ti-percentage', { p: 1 }) : ''}${C.EXP}`],
      cargar: async (ctx) => { xs = (await C.deLoc(ctx, 'cre_creditos_resumen', 'codigo')).filter((x) => vivo(x) && (num(x.cuotas_vencidas) || num(x.mora_pendiente) || num(x.gastos_pendiente))); },
      pintar: (ctx, f) => {
        const ys = C.buscar(xs, f.q, 'codigo', 'asociado_nombre').sort((a, b) => num(b.dias_mora) - num(a.dias_mora)); ctx.vis = ys;
        const s = panel(ctx, `${C.kpi('Créditos con atraso', ys.length)}${C.kpi('Mora por cobrar', Q(suma(ys, (x) => x.mora_pendiente)))}${C.kpi('Gastos por cobrar', Q(suma(ys, (x) => x.gastos_pendiente)))}`);
        C.tabla(s, [...cols, ['', 'texto', () => '', verCred]], ys, { total: true, vacio: 'Ningún crédito tiene cuotas vencidas.' });
      },
      accion: async (a, el, ctx, f) => {
        if (a !== 'mora') return C.exportar(ctx, a, { titulo: 'Créditos con mora', cols, filas: ctx.vis, parametros: [`Al ${dia(hoy())}`] });
        if (!f.fecha || f.fecha > hoy()) return aviso('Elige una fecha que no pase de hoy');
        if (!confirm(`¿Calcular la mora y los gastos administrativos de todos los créditos hasta el ${dia(f.fecha)}?`)) return;
        const r = await C.rpc(ctx, 'cre_cargar_mora', { p_loc: ctx.sel.loc, p_fecha: f.fecha, p_credito: null }); aviso(`Mora calculada en ${r?.creditos ?? 0} créditos`); await ctx.recargar();
      }
    });
  };

  // ---------------- Contabilizar ----------------
  // Todas las operaciones del período con su asociado, crédito o cuenta de ahorro y su asiento; también línea por línea o por cuenta.
  window.PANTALLAS['cre-contabilizar'] = (cont) => {
    let ps = [], ls = null, cop = null, clave = '';
    const TIPOS = { CONCESIÓN: ['Concesión de créditos', (x) => x.tipo === 'CONCESIÓN'], DESEMBOLSO: ['Desembolsos', (x) => x.tipo === 'DESEMBOLSO'], PAGOS: ['Pagos de créditos', (x) => x.k === 'RECIBO' && x.area === 'CRÉDITOS'], AHORROS: ['Ahorros', (x) => x.area === 'AHORROS'], ASOCIADOS: ['Pagos iniciales y otros recibos', (x) => x.area === 'ASOCIADOS'], PROPIEDADES: ['Gestión de Propiedades', (x) => x.area === 'PROPIEDADES'] };
    const con = (x) => (x.p ? `PD ${x.p.numero} · ${x.p.mes}/${x.p.anio}` : ''), linkP = (x) => (x.p ? C.enlacePartida(x.p) : '');
    const COLS = { asientos: [['Fecha', 'texto', (x) => dia(x.o.fecha)], ['Partida', 'texto', (x) => con(x.o), (x) => linkP(x.o)], ['Documento', 'texto', (x) => x.o.documento || ''], ['Operación', 'texto', (x) => C.TIPO_OPER[x.o.tipo] || x.o.tipo], ['Asociado', 'texto', (x) => x.o.asociado_nombre || ''], ['Crédito o cuenta', 'texto', (x) => x.o.credito_codigo || x.o.cuenta_numero || ''], ['Cuenta contable', 'texto', (x) => x.cuenta], ['Nombre de la cuenta', 'texto', (x) => x.nombre], ['Debe Q', 'monto', (x) => num(x.debe)], ['Haber Q', 'monto', (x) => num(x.haber)]],
      cuentas: [['Cuenta contable', 'texto', (x) => x.id], ['Nombre de la cuenta', 'texto', (x) => x.nombre], ['Operaciones', 'entero', (x) => x.n.size], ['Debe Q', 'monto', (x) => x.debe], ['Haber Q', 'monto', (x) => x.haber], ['Diferencia Q', 'monto', (x) => r2(x.debe - x.haber)]] };
    const COLS_EXP = () => [...C.colsOper().slice(0, 3), ['Código', 'texto', (x) => x.asociado_codigo], ['Asociado', 'texto', (x) => x.asociado_nombre], ['Identificación', 'texto', (x) => x.asociado_documento], ['Crédito', 'texto', (x) => x.credito_codigo], ['Tipo de crédito', 'texto', (x) => x.credito_tipo], ['Cuenta de ahorro', 'texto', (x) => x.cuenta_numero], ['Forma de pago', 'texto', (x) => x.forma], ['Cuenta bancaria', 'texto', (x) => x.cuenta_bancaria], ['Concepto', 'texto', (x) => x.t], ...C.colsOper().slice(5)];
    C.pantalla(cont, {
      titulo: 'Contabilización', icono: 'ti-book-upload', grupo: 'Procesos', f: { desde: `${hoy().slice(0, 8)}01`, hasta: hoy(), estado: '', clase: '', vista: 'operaciones' },
      filtros: (ctx) => [`${C.fFecha('desde', 'Desde', 1)}${C.fFecha('hasta', 'Hasta', 1)}${C.fSel('vista', 'Ver', [['operaciones', 'Operaciones'], ['asientos', 'Asientos contables'], ['cuentas', 'Resumen por cuenta']])}${C.fSel('clase', 'Operación', Object.entries(TIPOS).map(([k, [t]]) => [k, t]), { todos: 'Todas' })}${C.fSel('estado', 'Partida', [['PENDIENTE', 'Pendiente'], ['GENERADA', 'Generada'], ['GLOBAL', 'En partida global'], ['SIN VALOR', 'Sin valor']], { todos: 'Todas' })}${C.fBuscar('Asociado, crédito, recibo…')}`, `${ctx.ed ? boton('todas', 'Generar pendientes', 'ti-files', { p: 1 }) : ''}${C.EXP}`],
      cargar: async (ctx, f) => { ls = null; ps = await C.partidas(ctx, (x) => x.gte('fecha', f.desde || '1900-01-01').lte('fecha', f.hasta || hoy())); },
      pintar: async (ctx, f) => {
        const zs = ps.filter((x) => !f.clase || TIPOS[f.clase][1](x)), ys = C.buscar(zs.filter((x) => !f.estado || x.situacion === f.estado), f.q, 't', 'asociado_nombre', 'asociado_codigo', 'credito_codigo', 'cuenta_numero', 'documento', 'forma'); ctx.vis = ys; ctx.op = ys;
        const pe = zs.filter((x) => x.situacion === 'PENDIENTE'), V = (k) => zs.filter((x) => x.area === k), s = panel(ctx, `${C.kpi(`Operaciones (${zs.length})`, Q(suma(zs, (x) => x.valor)))}${C.kpi(`Créditos (${V('CRÉDITOS').length})`, Q(suma(V('CRÉDITOS'), (x) => x.valor)))}${C.kpi(`Ahorros (${V('AHORROS').length})`, Q(suma(V('AHORROS'), (x) => x.valor)))}${C.kpi(`Otros recibos (${V('ASOCIADOS').length})`, Q(suma(V('ASOCIADOS'), (x) => x.valor)))}${C.kpi('Con partida', zs.filter((x) => x.p || x.situacion === 'GLOBAL').length)}${C.kpi(`Sin partida (${pe.length})`, Q(suma(pe, (x) => x.valor)), pe.length ? 'cre-rojo' : '')}`, 'cre-k6');
        const vacio = 'No hay operaciones con ese filtro.';
        if (f.vista === 'operaciones') { cop = C.panelContable(ctx, s, ys, { sel: cop, vacio }); return; }
        const k = [ctx.sel.loc, f.desde, f.hasta].join(); if (!ls || clave !== k) { s.innerHTML = '<p class="tk-vacio">Cargando los asientos…</p>'; ls = await C.leerTodo(() => ctx.sb.rpc('cre_libro', { p_loc: ctx.sel.loc, p_desde: f.desde || '1900-01-01', p_hasta: f.hasta || hoy() }).order('id')); clave = k; if (!s.isConnected) return; }
        const M = new Map(ys.map((x, i) => [x.id, [x, i]])), as = ls.filter((l) => M.has(l.operacion_id)).map((l) => ({ ...l, o: M.get(l.operacion_id)[0], i: M.get(l.operacion_id)[1] })).sort((x, y) => x.i - y.i || (x.id < y.id ? -1 : 1));
        if (f.vista === 'cuentas') { const T = new Map(); as.forEach((l) => { const t = T.get(l.cuenta) || { id: l.cuenta, nombre: l.nombre, n: new Set(), debe: 0, haber: 0 }; t.n.add(l.operacion_id); t.debe = r2(t.debe + num(l.debe)); t.haber = r2(t.haber + num(l.haber)); T.set(l.cuenta, t); }); ctx.vis = [...T.values()].sort((x, y) => (x.id < y.id ? -1 : 1)); } else ctx.vis = as;
        C.tabla(s, COLS[f.vista], ctx.vis, { total: true, mantener: true, vacio });
      },
      clic: (e, ctx, f) => { const o = !e.target.closest('button, a') && e.target.closest('.csc-ops tbody tr[data-id]'); if (o) { cop = o.dataset.id; C.panelContable(ctx, ctx.pDet.querySelector('.cre-hueco'), ctx.op, { sel: cop }); } },
      accion: async (a, el, ctx, f) => {
        if (await C.contabilizar(a, el, ctx, () => ctx.recargar())) return;
        if (a !== 'todas') return C.exportar(ctx, a, { titulo: { asientos: 'Asientos contables de créditos y ahorros', cuentas: 'Resumen contable por cuenta' }[f.vista] || 'Operaciones contables de créditos y ahorros', cols: COLS[f.vista] || (a === 'excel' ? COLS_EXP() : C.colsOper()), filas: ctx.vis, parametros: [`Del ${dia(f.desde)} al ${dia(f.hasta)}`, ...(f.clase ? [TIPOS[f.clase][0]] : [])] });
        const ys = ctx.op.filter((x) => x.situacion === 'PENDIENTE'); if (!ys.length) return aviso('No hay operaciones pendientes');
        if (!confirm(`¿Generar ${ys.length} partidas?`)) return;
        let n = 0; const mal = [];
        if (f.q || f.clase) for (const x of ys) { try { await C.rpc(ctx, 'cre_contabilizar', { p_origen: x.k, p_id: x.ref }); n++; } catch (e) { mal.push([x.t, C.texto(e)]); } }
        else for (const omitir = [], t = el.innerHTML; ;) { // por tandas en el servidor; lo que falla no se repite
          const r = await C.rpc(ctx, 'cre_contabilizar_lote', { p_loc: ctx.sel.loc, p_desde: f.desde || null, p_hasta: f.hasta || hoy(), p_origen: null, p_limite: 200, p_omitir: omitir });
          n += r.hechas; r.errores.forEach((x) => { omitir.push(x.id); mal.push([x.operacion, x.motivo]); }); el.textContent = `${n} de ${ys.length}…`; el.disabled = true;
          if (r.fin || !el.isConnected) { el.innerHTML = t; el.disabled = false; break; }
        }
        await ctx.recargar(); aviso(`${n} partidas generadas${mal.length ? ` · ${mal.length} con error` : ''}`);
        if (mal.length) C.ventana({ titulo: 'Operaciones sin partida', sub: `${mal.length} con error`, html: () => `<div class="cre-errores"><table><thead><tr><th>Operación</th><th>Motivo</th></tr></thead><tbody>${mal.slice(0, 12).map(([t, m]) => `<tr><td>${esc(t)}</td><td>${esc(m)}</td></tr>`).join('')}</tbody></table>${mal.length > 12 ? `<p>Y ${mal.length - 12} más con error.</p>` : ''}</div>` });
      }
    });
  };

  // ---------------- Flujo de efectivo proyectado ----------------
  window.PANTALLAS['cre-flujo'] = (cont) => {
    let F = [];
    const cols = [['Mes', 'texto', (x) => x.t], ['Capital', 'monto', (x) => x.capital], ['Interés y otros', 'monto', (x) => x.interes], ['Mora y gastos', 'monto', (x) => x.mora], ['Entradas', 'monto', (x) => x.entra], ['Desembolsos', 'monto', (x) => x.desem], ['Intereses de ahorro', 'monto', (x) => x.intA], ['Certificados que vencen', 'monto', (x) => x.cert], ['Salidas', 'monto', (x) => x.sale], ['Neto', 'monto', (x) => r2(x.entra - x.sale)], ['Acumulado', 'numero', (x) => fmt.monto(x.acum)]];
    C.pantalla(cont, {
      titulo: 'Flujo de efectivo', icono: 'ti-chart-histogram', grupo: 'Procesos', f: { meses: '12', vencido: true },
      filtros: () => [`${C.fSel('meses', 'Meses', [['6', '6 meses'], ['12', '12 meses'], ['24', '24 meses']], { leer: 1 })}<label class="campo casilla"><input type="checkbox" data-f="vencido" data-leer><span>Incluir lo vencido</span></label>`, C.EXP],
      cargar: async (ctx, f) => {
        const T = hoy(), m0 = T.slice(0, 7), n = Number(f.meses), hasta = C.sumaDias(C.sumaMeses(`${m0}-01`, n), -1), L = (t, sel, q) => C.leerTodo(() => q(ctx.sb.from(t).select(sel).eq('localidad_id', ctx.sel.loc)).order('id'));
        const [cs, qs, ls, is, ce] = await Promise.all([L('cre_creditos', 'id, estado, congelado_en', (q) => q.in('estado', ['ACTIVO', 'JURÍDICO'])), L('cre_cuotas', '*', (q) => q.gt('saldo', 0).lte('fecha_pago', hasta)), L('cre_liquidacion', '*', (q) => q.eq('estado', 'PENDIENTE')), L('aho_intereses', '*', (q) => q.eq('estado', 'PENDIENTE').lte('fecha', hasta)), L('aho_certificados', '*', (q) => q.in('estado', ['VIGENTE', 'FINALIZADO', 'PENALIZADO']))]);
        const ok = new Set(cs.filter((c) => !c.congelado_en).map((c) => c.id)), M = new Map(); F = [];
        const mes = (k, t) => { const x = { id: k, t, capital: 0, interes: 0, mora: 0, desem: 0, intA: 0, cert: 0 }; M.set(k, x); F.push(x); return x; };
        if (f.vencido) mes('V', 'Vencido'); for (let i = 0; i < n; i++) { const k = C.sumaMeses(`${m0}-01`, i).slice(0, 7); mes(k, mesT(k)); }
        const en = (d) => (d < T ? M.get('V') : M.get(d.slice(0, 7)));
        qs.filter((q) => ok.has(q.credito_id)).forEach((q) => { const x = en(q.fecha_pago); if (!x) return; x.capital += num(q.capital) - num(q.pag_capital); x.interes += num(q.interes) - num(q.pag_interes) + num(q.otros) - num(q.pag_otros); x.mora += num(q.mora) - num(q.pag_mora) + num(q.gastos) - num(q.pag_gastos); });
        const vig = new Set(ce.map((c) => c.id)); is.filter((i) => vig.has(i.certificado_id)).forEach((i) => { const x = en(i.fecha); if (x) x.intA += num(i.valor); }); ce.filter((c) => c.estado === 'VIGENTE').forEach((c) => { const x = en(c.vence); if (x) x.cert += num(c.capital); });
        const act = M.get(m0); ls.forEach((l) => { act.desem += num(l.valor); });
        let a = 0; F.forEach((x) => { ['capital', 'interes', 'mora', 'desem', 'intA', 'cert'].forEach((k) => { x[k] = r2(x[k]); }); x.entra = r2(x.capital + x.interes + x.mora); x.sale = r2(x.desem + x.intA + x.cert); a = r2(a + x.entra - x.sale); x.acum = a; });
      },
      pintar: (ctx) => {
        const e = suma(F, (x) => x.entra), s = suma(F, (x) => x.sale), h = panel(ctx, `${C.kpi('Entradas', Q(e))}${C.kpi('Salidas', Q(s))}${C.kpi('Neto', Q(e - s), e < s ? 'cre-rojo' : '')}`);
        C.tabla(h, cols, F, { total: true });
      },
      accion: (a, el, ctx, f) => C.exportar(ctx, a, { titulo: 'Flujo de efectivo proyectado', cols, filas: F, parametros: [`${f.meses} meses desde ${mesT(hoy())}`], graficas: [window.GRAFICAS.columnas('Entradas y salidas (Q)', F.map((x) => x.t), [{ nombre: 'Entradas', color: window.GRAFICAS.COLORES.VERDE, valores: F.map((x) => x.entra) }, { nombre: 'Salidas', color: window.GRAFICAS.COLORES.NARANJA, valores: F.map((x) => x.sale) }])] })
    });
  };

  // ---------------- Estado de cuenta del asociado ----------------
  const colsRec = [['Fecha', 'texto', (x) => dia(x.fecha)], ['Recibo', 'texto', (x) => `${x.serie}-${x.numero}`], ['Tipo', 'texto', (x) => x.tipo], ['Concepto', 'texto', (x) => x.concepto], ['Ingreso Q', 'monto', (x) => (x.estado === 'OPERADO' && x.movimiento === 'INGRESO' ? num(x.valor) : 0)], ['Egreso Q', 'monto', (x) => (x.estado === 'OPERADO' && x.movimiento === 'EGRESO' ? num(x.valor) : 0)], ['Estado', 'texto', (x) => x.estado, (x) => marca(x.estado)]];
  window.PANTALLAS['cre-estado-asociado'] = (cont, _m, extra) => {
    let as = [], h = null, cual = null, tab = 'creditos';
    const CR = [['Crédito', 'texto', (x) => x.codigo, (x) => `<a class="rp-enlace" href="#/creditos/cre-creditos/${x.id}">${esc(x.codigo)}</a>`], ...C.COLS_CRED.slice(2)];
    const CU = [['Cuenta', 'texto', (x) => x.numero, (x) => `<a class="rp-enlace" href="#/creditos/aho-cuentas/${x.id}">${esc(x.numero)}</a>`], ['Tipo', 'texto', (x) => x.tipo_nombre], ['Apertura', 'texto', (x) => dia(x.fecha)], ['Saldo Q', 'monto', (x) => num(x.saldo)], ['En certificados Q', 'monto', (x) => num(x.en_certificados)], ['Estado', 'texto', (x) => x.estado, (x) => marca(x.estado)]];
    const CE = C.COLS_CERT.filter(([t]) => t !== 'Asociado');
    const partes = () => [['creditos', 'Créditos', CR, h.cr], ['cuentas', 'Cuentas de ahorro', CU, h.cu], ['certificados', 'Certificados', CE, h.ce], ['recibos', 'Recibos', colsRec, h.re]];
    C.pantalla(cont, {
      titulo: 'Estado de cuenta del asociado', icono: 'ti-user-dollar', grupo: 'Consultas', dos: true, f: { sel: Number(extra) || null },
      filtros: () => [C.fBuscar('Código, nombre o documento'), boton('imprimir', 'Imprimir', 'ti-printer', { p: 1 })],
      cargar: async (ctx) => { as = await C.asociados(ctx); h = null; },
      pintar: async (ctx, f) => {
        const ys = C.buscar(as, f.q, 'codigo', 'nombre', 'documento'); if (!ys.some((x) => x.id === f.sel)) f.sel = ys[0]?.id ?? null; cual = f.sel;
        C.lista(ctx.pMae, ys, (x) => ({ a: x.codigo, b: x.nombre, c: x.documento, d: '', marca: x.estado }), f.sel, 'No hay asociados con ese filtro.');
        if (!cual) { ctx.pDet.innerHTML = ctx.vacio('Sin asociados.', 'ti-user-dollar'); return; }
        if (h?.id !== cual) {
          const id = cual, L = (t, o, k = 'asociado_id', asc = true) => C.leerTodo(() => ctx.sb.from(t).select('*').eq(k, id).order(o, { ascending: asc }).order('id'));
          const [cr, cu, re] = await Promise.all([L('cre_creditos_resumen', 'codigo'), L('aho_cuentas_resumen', 'numero'), L('cre_recibos', 'fecha', 'asociado_id', false)]);
          const ce = cu.length ? (await C.leerTodo(() => ctx.sb.from('aho_certificados').select('*').in('cuenta_id', cu.map((x) => x.id)).order('numero'))).map((x) => ({ ...x, cuenta: cu.find((c) => c.id === x.cuenta_id)?.numero })) : [];
          if (id !== cual) return; h = { id, cr, cu, ce, re };
        }
        detalle(ctx);
      },
      clic: (e, ctx) => { const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; detalle(ctx); } },
      accion: (a, el, ctx) => {
        if (!h) return aviso('Elige un asociado'); const x = as.find((y) => y.id === cual), T = C.impT;
        C.imprimir('Estado de cuenta del asociado', `${C.impEST}<h1>Estado de cuenta del asociado</h1><h2>Asociado: ${esc(x.codigo)} · ${esc(x.nombre)}</h2>${C.impG(resumen())}${partes().map(([, t, cs, fs]) => { const sin = cs.map(([n, , v]) => [n, v]), xs = t === 'Recibos' ? fs.filter((y) => y.estado === 'OPERADO') : fs, tt = C.totales(cs, xs); return `<h3>${t}</h3>${T(sin.map(([n]) => n), xs.length ? [...xs.map((y) => sin.map(([, v]) => v(y))), tt] : [])}`; }).join('')}`, { locId: ctx.sel.loc, orgId: ctx.sel.org, horizontal: true });
      }
    });
    const resumen = () => [['Capital pendiente', Q(suma(h.cr, (x) => (vivo(x) ? x.capital_pendiente : 0)))], ['Para ponerse al día', Q(suma(h.cr, (x) => (vivo(x) ? x.vencido : 0)))], ['Ahorro', Q(suma(h.cu, (x) => x.saldo))], ['En certificados', Q(suma(h.cu, (x) => x.en_certificados))]];
    function detalle(ctx) {
      const x = as.find((y) => y.id === cual), r = resumen(), p = partes().find(([k]) => k === tab);
      ctx.pDet.innerHTML = `<div class="cre-panel"><header class="cre-cab"><div><h3>${esc(x.codigo)} · ${esc(x.nombre)}</h3><small>${esc([x.documento, x.telefono].filter(Boolean).join(' · '))}</small></div>${marca(x.estado)}</header><div class="ec-kpis cre-k4">${r.map(([t, v], i) => C.kpi(t, v, i === 1 && v !== Q(0) ? 'cre-rojo' : '')).join('')}</div>${C.pestanas(partes().map(([k, t, , fs]) => [k, `${t} (${fs.length})`]), tab)}<section class="cre-tab"></section></div>`;
      C.tabla(ctx.pDet.querySelector('.cre-tab'), p[2], p[3], { total: true });
    }
  };

  // ---------------- Vencimientos ----------------
  window.PANTALLAS['cre-vencimientos'] = (cont) => {
    let xs = [], B; const cobro = (x) => x.clase === 'CUOTA DE CRÉDITO'; // las cuotas se cobran; los intereses y certificados se pagan
    const cols = [['Vence', 'texto', (x) => dia(x.vence)], ['Clase', 'texto', (x) => x.clase], ['Documento', 'texto', (x) => x.doc], ['Asociado', 'texto', (x) => x.nombre], ['Teléfono', 'texto', (x) => x.tel], ['Cartera', 'texto', (x) => x.cartera], ['Días', 'entero', (x) => C.diasEntre(hoy(), x.vence)], ['Por cobrar Q', 'monto', (x) => (cobro(x) ? x.valor : 0)], ['Por pagar Q', 'monto', (x) => (cobro(x) ? 0 : x.valor)]];
    C.pantalla(cont, {
      titulo: 'Vencimientos', icono: 'ti-calendar-due', grupo: 'Consultas', f: { desde: hoy(), hasta: C.sumaDias(hoy(), 30), clase: '', cartera: '' },
      filtros: () => [`${C.fFecha('desde', 'Desde', 1)}${C.fFecha('hasta', 'Hasta', 1)}${C.fSel('clase', 'Clase', ['CUOTA DE CRÉDITO', 'INTERÉS DE CERTIFICADO', 'CERTIFICADO'], { todos: 'Todas' })}${C.fSel('cartera', 'Cartera', B.carteras.map((c) => [c.id, c.nombre]), { todos: 'Todas' })}${C.fBuscar('Documento o asociado')}`, C.EXP],
      cargar: async (ctx, f) => {
        const a = f.desde || '1900-01-01', b = f.hasta || '2999-12-31', L = (t, campo, q) => C.leerTodo(() => q(ctx.sb.from(t).select('*').eq('localidad_id', ctx.sel.loc)).gte(campo, a).lte(campo, b).order(campo).order('id'));
        const [b0, as, cr, cu, ce, qs, is] = await Promise.all([C.base(ctx), C.asociados(ctx), C.deLoc(ctx, 'cre_creditos_resumen', 'codigo'), C.deLoc(ctx, 'aho_cuentas_resumen', 'numero'), C.deLoc(ctx, 'aho_certificados', 'numero'), L('cre_cuotas', 'fecha_pago', (q) => q.gt('saldo', 0)), L('aho_intereses', 'fecha', (q) => q.eq('estado', 'PENDIENTE'))]);
        B = b0; const A = new Map(as.map((x) => [x.id, x])), R = new Map(cr.map((x) => [x.id, x])), U = new Map(cu.map((x) => [x.id, x])), E = new Map(ce.map((x) => [x.id, x]));
        const f0 = (k, id, vence, clase, doc, aso, valor, cartera = '', cid = null, ir = '') => ({ id: `${k}${id}`, vence, clase, doc, nombre: A.get(aso)?.nombre || '', tel: A.get(aso)?.telefono || '', valor: num(valor), cartera, cid, ir });
        xs = [...qs.filter((q) => R.has(q.credito_id) && vivo(R.get(q.credito_id))).map((q) => { const c = R.get(q.credito_id); return f0('q', q.id, q.fecha_pago, 'CUOTA DE CRÉDITO', `${c.codigo} · cuota ${q.numero}`, c.asociado_id, q.saldo, C.nombreDe(B.carteras, c.cartera_id), c.cartera_id, `cre-creditos/${c.id}`); }),
          ...is.filter((i) => ['VIGENTE', 'FINALIZADO', 'PENALIZADO'].includes(E.get(i.certificado_id)?.estado)).map((i) => { const c = E.get(i.certificado_id); return f0('i', i.id, i.fecha, 'INTERÉS DE CERTIFICADO', `No. ${c.numero} · cuota ${i.numero}`, U.get(c.cuenta_id)?.asociado_id, i.valor, '', null, `aho-certificados/${c.id}`); }),
          ...ce.filter((c) => c.estado === 'VIGENTE' && c.vence >= a && c.vence <= b).map((c) => f0('c', c.id, c.vence, 'CERTIFICADO', `No. ${c.numero}`, U.get(c.cuenta_id)?.asociado_id, c.capital, '', null, `aho-certificados/${c.id}`))].sort((x, y) => x.vence.localeCompare(y.vence));
      },
      pintar: (ctx, f) => {
        const ys = C.buscar(xs.filter((x) => (!f.clase || x.clase === f.clase) && (!f.cartera || String(x.cid) === f.cartera)), f.q, 'doc', 'nombre'); ctx.vis = ys;
        const de = (k) => ys.filter((x) => x.clase === k), s = panel(ctx, ['CUOTA DE CRÉDITO', 'INTERÉS DE CERTIFICADO', 'CERTIFICADO'].map((k, i) => C.kpi(`${['Cuotas por cobrar', 'Intereses por pagar', 'Certificados que vencen'][i]} (${de(k).length})`, Q(suma(de(k), (x) => x.valor)))).join(''));
        C.tabla(s, [...cols, ['', 'texto', () => '', (x) => `<a class="icono-boton" href="#/creditos/${x.ir}" title="Abrir" aria-label="Abrir">${icono('ti-external-link')}</a>`]], ys, { total: true, vacio: 'Sin vencimientos en el período.', clase: (x) => (x.vence < hoy() ? 'cre-alerta' : '') });
      },
      accion: (a, el, ctx, f) => C.exportar(ctx, a, { titulo: 'Vencimientos', cols, filas: ctx.vis, parametros: [`Del ${dia(f.desde)} al ${dia(f.hasta)}`] })
    });
  };

  // ---------------- Reportes ----------------
  // rep: { n, d (descripción), per (usa el período), filas(D, f), cols(D), grupo(x, D)?, gf(filas)? }
  function reportes(id, titulo, icono_, REPS, cargarD, conCartera, ph = 'Código o asociado') {
    window.PANTALLAS[id] = (cont) => {
      let D = null; const rs = REPS.map((r, i) => ({ ...r, id: i + 1 }));
      const f0 = { desde: `${hoy().slice(0, 4)}-01-01`, hasta: hoy(), cartera: '', tipo: '', sel: 1 };
      const armar = (f) => {
        const r = rs.find((x) => x.id === f.sel) || rs[0]; let xs = r.filas(D, f); const cs = r.cols(D);
        if (conCartera) xs = xs.filter((x) => { const c = r.cred ? r.cred(x) : x; return !c || ((!f.cartera || String(c.cartera_id) === f.cartera) && (!f.tipo || String(c.tipo_id) === f.tipo)); });
        xs = C.buscar(xs, f.q, 'codigo', 'asociado_nombre', 'asociado', 'cuenta', 'numero', 'concepto', 'nombre', 'contrato', 'recibo', 'lote_codigo', 'documento');
        let grupos = null; if (r.grupo) { const m = new Map(); xs.forEach((x) => { const g = r.grupo(x, D) || 'Sin asignar'; if (!m.has(g)) m.set(g, []); m.get(g).push(x); }); grupos = [...m].sort((a, b) => a[0].localeCompare(b[0])).map(([t, filas]) => ({ titulo: t, filas })); xs = grupos.flatMap((g) => g.filas); }
        return { r, xs, cs, grupos };
      };
      C.pantalla(cont, {
        titulo, icono: icono_, grupo: 'Reportes', dos: true, f: f0,
        filtros: () => [`${C.fFecha('desde', 'Desde', 1)}${C.fFecha('hasta', 'Hasta', 1)}${conCartera ? `${C.fSel('cartera', 'Cartera', D.B.carteras.map((c) => [c.id, c.nombre]), { todos: 'Todas' })}${C.fSel('tipo', 'Tipo de crédito', D.B.tipos.map((c) => [c.id, c.nombre]), { todos: 'Todos' })}` : ''}${C.fBuscar(ph)}`, C.EXP],
        cargar: async (ctx, f) => { D = await cargarD(ctx, f); },
        pintar: (ctx, f) => {
          ctx.pMae.classList.add('cre-rep'); C.lista(ctx.pMae, rs, (r) => ({ a: r.n, b: r.d }), f.sel);
          const { r, xs, cs, grupos } = armar(f);
          const vis = grupos ? [[r.gt, 'texto', (x) => r.grupo(x, D) || 'Sin asignar'], ...cs] : cs;
          ctx.pDet.innerHTML = `<div class="cre-panel"><header class="cre-cab"><div><h3>${r.n}</h3><small>${r.d} · ${r.per ? 'usa las fechas del filtro' : 'saldos al día de hoy'}</small></div></header><div class="cre-hueco"></div></div>`;
          C.tabla(ctx.pDet.querySelector('.cre-hueco'), vis, xs.map((x, i) => ({ ...x, id: x.id ?? i })), { total: true, vacio: 'Sin información con esos filtros.' });
        },
        accion: (a, el, ctx, f) => { const { r, xs, cs, grupos } = armar(f); return C.exportar(ctx, a, { titulo: r.titulo || r.n, cols: cs, filas: xs, grupos, graficas: r.gf && xs.length ? [r.gf(xs, D)] : [], parametros: [r.per ? `Del ${dia(f.desde)} al ${dia(f.hasta)}` : `Al ${dia(hoy())}`, ...(conCartera && f.cartera ? [`Cartera: ${C.nombreDe(D.B.carteras, Number(f.cartera))}`] : []), ...(conCartera && f.tipo ? [`Tipo: ${C.nombreDe(D.B.tipos, Number(f.tipo))}`] : [])] }); }
      });
    };
  }
  const barras = (t, xs, et, v) => { const m = new Map(); xs.forEach((x) => m.set(et(x) || 'Sin asignar', num(m.get(et(x) || 'Sin asignar')) + num(v(x)))); return window.GRAFICAS.barras(t, [...m].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([e, n]) => ({ etiqueta: String(e).slice(0, 34), valor: r2(n), texto: Q(n) }))); };
  const M = (t, f) => [t, 'monto', (x) => num(f(x))], TX = (t, f) => [t, 'texto', f], N = (t, f) => [t, 'entero', (x) => num(f(x))];
  const cart = (D) => TX('Cartera', (x) => C.nombreDe(D.B.carteras, x.cartera_id)), tip = (D) => TX('Tipo', (x) => C.nombreDe(D.B.tipos, x.tipo_id));
  const enP = (x, f, k = 'fecha') => (!f.desde || x[k] >= f.desde) && (!f.hasta || x[k] <= f.hasta), op = (D) => D.re.filter((x) => x.estado === 'OPERADO');
  const credDe = (D) => (x) => D.C.get(x.credito_id) || { cartera_id: null, tipo_id: null };
  let DD = null;
  const recup = (n, d, g, gt) => ({ n, d, per: 1, gt, grupo: g, cred: (x) => credDe(DD)(x), filas: (D) => op(D).filter((x) => x.credito_id && x.movimiento === 'INGRESO'), cols: () => [TX('Fecha', (x) => dia(x.fecha)), TX('Recibo', (x) => x.num), TX('Crédito', (x) => x.credito), TX('Asociado', (x) => x.asociado), M('Capital', (x) => x.capital), M('Interés', (x) => x.interes), M('Otros', (x) => num(x.otros) + num(x.ingreso)), M('Mora', (x) => x.mora), M('Gastos', (x) => x.gastos), M('Total', (x) => x.valor)], gf: g ? (xs, D) => barras('Recuperación (Q)', xs, (x) => g(x, D), (x) => x.valor) : null });
  reportes('cre-reportes', 'Reportes de créditos', 'ti-report-money', [
    { n: 'Resumen de carteras', d: 'Saldos por cartera, estado y tipo de crédito', gt: 'Cartera', grupo: (x, D) => C.nombreDe(D.B.carteras, x.cartera_id), filas: (D) => { const m = new Map(); D.cr.filter(vivo).forEach((c) => { const k = `${c.cartera_id}|${c.situacion}|${c.tipo_id}`, x = m.get(k) || { cartera_id: c.cartera_id, tipo_id: c.tipo_id, situacion: c.situacion, n: 0, monto: 0, ca: 0, i: 0, o: 0, mo: 0, g: 0 }; x.n++; x.monto += num(c.monto); x.ca += num(c.capital_pendiente); x.i += num(c.interes_vencido); x.o += num(c.otros_pendiente); x.mo += num(c.mora_pendiente); x.g += num(c.gastos_pendiente); m.set(k, x); }); return [...m.values()]; },
      cols: (D) => [TX('Estado', (x) => x.situacion), tip(D), N('Créditos', (x) => x.n), M('Prestado', (x) => x.monto), M('Capital', (x) => x.ca), M('Interés vencido', (x) => x.i), M('Otros', (x) => x.o), M('Mora', (x) => x.mo), M('Gastos', (x) => x.g), M('Saldo', (x) => x.ca + x.i + x.o + x.mo + x.g)], gf: (xs, D) => barras('Capital por cartera (Q)', xs, (x) => C.nombreDe(D.B.carteras, x.cartera_id), (x) => x.ca) },
    { n: 'Integración de saldos', d: 'Lo que debe cada crédito activo', filas: (D) => D.cr.filter(vivo), cols: (D) => [TX('Crédito', (x) => x.codigo), TX('Asociado', (x) => x.asociado_nombre), cart(D), TX('Fecha', (x) => dia(x.fecha)), M('Prestado', (x) => x.monto), M('Capital', (x) => x.capital_pendiente), M('Interés vencido', (x) => x.interes_vencido), M('Otros', (x) => x.otros_pendiente), M('Mora', (x) => x.mora_pendiente), M('Gastos', (x) => x.gastos_pendiente), M('Saldo', (x) => num(x.capital_pendiente) + num(x.interes_vencido) + num(x.otros_pendiente) + num(x.mora_pendiente) + num(x.gastos_pendiente))] },
    { n: 'Concesión de créditos', d: 'Créditos otorgados en el período', per: 1, gt: 'Tipo', grupo: (x, D) => C.nombreDe(D.B.tipos, x.tipo_id), filas: (D, f) => D.cr.filter((x) => enP(x, f) && x.estado !== 'ANULADO'), cols: (D) => [TX('Fecha', (x) => dia(x.fecha)), TX('Crédito', (x) => x.codigo), TX('Asociado', (x) => x.asociado_nombre), cart(D), N('Cuotas', (x) => x.cuotas), ['% interés', 'numero', (x) => num(x.tasa)], M('Monto', (x) => x.monto), TX('Estado', (x) => x.situacion)], gf: (xs, D) => barras('Concesión por tipo (Q)', xs, (x) => C.nombreDe(D.B.tipos, x.tipo_id), (x) => x.monto) },
    recup('Recuperación general', 'Pagos recibidos en el período'),
    recup('Recuperación por tipo', 'Pagos agrupados por tipo de crédito', (x, D) => C.nombreDe(D.B.tipos, D.C.get(x.credito_id)?.tipo_id), 'Tipo'),
    recup('Recuperación por crédito', 'Pagos de cada crédito', (x) => `${x.credito} · ${x.asociado}`, 'Crédito'),
    { n: 'Resumen de ingresos', d: 'Ingresos por día y concepto', per: 1, cred: () => null, filas: (D) => { const m = new Map(); op(D).filter((x) => x.movimiento === 'INGRESO').forEach((r) => { const x = m.get(r.fecha) || { fecha: r.fecha, n: 0 }; x.n++; [...C.CONCEPTOS.map(([, k]) => k), 'valor'].forEach((k) => { x[k] = num(x[k]) + num(r[k]); }); m.set(r.fecha, x); }); return [...m.values()].sort((a, b) => a.fecha.localeCompare(b.fecha)); },
      cols: () => [TX('Fecha', (x) => dia(x.fecha)), N('Recibos', (x) => x.n), M('Capital', (x) => x.capital), M('Interés', (x) => x.interes), M('Mora y gastos', (x) => num(x.mora) + num(x.gastos)), M('Aportación', (x) => x.aportacion), M('Ahorro', (x) => x.ahorro), M('Cuota de ingreso', (x) => x.ingreso), M('Otros', (x) => num(x.otros) + num(x.penalizacion)), M('Total', (x) => x.valor)] },
    { n: 'Cancelaciones', d: 'Créditos terminados de pagar o renegociados', per: 1, filas: (D, f) => D.cr.filter((x) => ['FINALIZADO', 'RENEGOCIADO'].includes(x.estado)).map((x) => ({ ...x, fin: D.re.filter((r) => r.credito_id === x.id && r.estado === 'OPERADO').map((r) => r.fecha).sort().at(-1) || '' })).filter((x) => x.fin && !D.pos.has(x.id) && enP(x, f, 'fin')), cols: (D) => [TX('Último pago', (x) => dia(x.fin)), TX('Crédito', (x) => x.codigo), TX('Asociado', (x) => x.asociado_nombre), tip(D), TX('Fecha del crédito', (x) => dia(x.fecha)), M('Monto', (x) => x.monto), M('Abonado', (x) => x.abonado), TX('Estado', (x) => x.situacion)] },
    { n: 'Cantidad de abonos', d: 'Pagos operados a cada crédito en el período', per: 1, filas: (D) => D.cr.map((c) => { const rs = op(D).filter((r) => r.credito_id === c.id && r.movimiento === 'INGRESO'); return { ...c, n: rs.length, v: suma(rs, (r) => r.valor), u: rs.map((r) => r.fecha).sort().at(-1) }; }).filter((x) => x.n), cols: (D) => [TX('Crédito', (x) => x.codigo), TX('Asociado', (x) => x.asociado_nombre), cart(D), N('Abonos', (x) => x.n), TX('Último abono', (x) => dia(x.u)), M('Abonado', (x) => x.v), M('Capital pendiente', (x) => x.capital_pendiente)] },
    { n: 'Histórico de créditos', d: 'Todos los créditos con su estado', filas: (D) => D.cr, cols: (D) => [TX('Fecha', (x) => dia(x.fecha)), TX('Crédito', (x) => x.codigo), TX('Asociado', (x) => x.asociado_nombre), tip(D), cart(D), N('Cuotas', (x) => x.cuotas), N('Pagadas', (x) => x.pagadas), M('Monto', (x) => x.monto), M('Abonado', (x) => x.abonado), M('Capital pendiente', (x) => x.capital_pendiente), TX('Estado', (x) => x.situacion)] },
    { n: 'Reporte jurídico', d: 'Créditos en demanda', filas: (D) => D.cr.filter((x) => x.estado === 'JURÍDICO'), cols: (D) => [TX('Crédito', (x) => x.codigo), TX('Asociado', (x) => x.asociado_nombre), cart(D), TX('Congelado', (x) => dia(x.congelado_en)), N('Días de atraso', (x) => x.dias_mora), M('Capital', (x) => x.capital_pendiente), M('Interés vencido', (x) => x.interes_vencido), M('Mora y gastos', (x) => num(x.mora_pendiente) + num(x.gastos_pendiente)), M('Para ponerse al día', (x) => x.vencido)] },
    { n: 'Asociados con crédito', d: 'Créditos activos y saldo de cada asociado', filas: (D) => { const m = new Map(); D.cr.filter(vivo).forEach((c) => { const x = m.get(c.asociado_id) || { id: c.asociado_id, codigo: c.asociado_codigo, asociado: c.asociado_nombre, cartera_id: c.cartera_id, tipo_id: c.tipo_id, n: 0, monto: 0, s: 0, v: 0 }; x.n++; x.monto += num(c.monto); x.s += num(c.capital_pendiente); x.v += num(c.vencido); m.set(c.asociado_id, x); }); return [...m.values()]; }, cols: (D) => [TX('Código', (x) => x.codigo), TX('Asociado', (x) => x.asociado), TX('Teléfono', (x) => D.A.get(x.id)?.telefono), N('Créditos', (x) => x.n), M('Prestado', (x) => x.monto), M('Capital pendiente', (x) => x.s), M('Vencido', (x) => x.v)] },
    { n: 'Ahorro y aportaciones en créditos', d: 'Lo que se recibió como aportación, ahorro e ingreso', per: 1, cred: () => null, filas: (D) => op(D).filter((x) => x.movimiento === 'INGRESO' && num(x.aportacion) + num(x.ahorro) + num(x.ingreso) > 0), cols: () => [TX('Fecha', (x) => dia(x.fecha)), TX('Recibo', (x) => x.num), TX('Asociado', (x) => x.asociado), TX('Crédito', (x) => x.credito), M('Aportación', (x) => x.aportacion), M('Ahorro', (x) => x.ahorro), M('Cuota de ingreso', (x) => x.ingreso), M('Total', (x) => num(x.aportacion) + num(x.ahorro) + num(x.ingreso))] }
  ], async (ctx, f) => { // Créditos con pagos después de «Hasta»: su último pago no es el del período.
    const pos = f.hasta && f.hasta < hoy() ? C.leerTodo(() => ctx.sb.from('cre_recibos').select('id, credito_id').eq('localidad_id', ctx.sel.loc).eq('estado', 'OPERADO').not('credito_id', 'is', null).gt('fecha', f.hasta).order('id')) : [];
    const [B, cr, re, as, ps] = await Promise.all([C.base(ctx), C.deLoc(ctx, 'cre_creditos_resumen', 'codigo'), C.leerRecibos(ctx, f.desde, f.hasta), C.asociados(ctx), pos]); DD = { B, cr, re, pos: new Set(ps.map((x) => x.credito_id)), A: new Map(as.map((a) => [a.id, a])), C: new Map(cr.map((c) => [c.id, c])) }; return DD; }, true);

  C.reportes = reportes; C.rep = { barras, enP }; // los usa Gestión de Propiedades
  const deCert = (x) => x.cer || {};
  reportes('aho-reportes', 'Reportes de ahorros', 'ti-report-analytics', [
    { n: 'Plazos fijos general', d: 'Certificados con su interés pagado y pendiente', gt: 'Estado', grupo: (x) => x.estado, filas: (D) => D.ce, cols: () => [...C.COLS_CERT.slice(0, 8), M('Interés pagado Q', (x) => x.pag), M('Interés pendiente Q', (x) => x.pen)], gf: (xs) => barras('Capital por estado (Q)', xs, (x) => x.estado, (x) => x.capital) },
    { n: 'Plazos fijos por día', d: 'Certificados emitidos en el período', per: 1, gt: 'Fecha', grupo: (x) => dia(x.fecha), filas: (D, f) => D.ce.filter((x) => enP(x, f) && x.estado !== 'ANULADO'), cols: () => C.COLS_CERT },
    { n: 'Certificados que vencen', d: 'Certificados vigentes que vencen en el período', per: 1, filas: (D, f) => D.ce.filter((x) => x.estado === 'VIGENTE' && enP(x, f, 'vence')), cols: () => C.COLS_CERT },
    { n: 'Intereses pagados', d: 'Interés de certificados pagado en el período', per: 1, filas: (D) => D.re.filter((x) => x.estado === 'OPERADO' && num(x.interes_ahorro)), cols: () => [TX('Fecha', (x) => dia(x.fecha)), TX('Recibo', (x) => x.num), TX('Asociado', (x) => x.asociado), TX('Concepto', (x) => x.concepto), M('Interés Q', (x) => x.interes_ahorro)] },
    { n: 'Intereses pendientes', d: 'Cuotas de interés vencidas sin pagar', filas: (D) => D.is.filter((x) => x.estado === 'PENDIENTE' && x.fecha <= hoy() && deCert(x).estado && !['PROYECTADO', 'ANULADO'].includes(deCert(x).estado)).map((x) => ({ ...x, asociado: deCert(x).asociado, cuenta: deCert(x).cuenta })), cols: () => [TX('Fecha', (x) => dia(x.fecha)), TX('Certificado', (x) => `No. ${deCert(x).numero}`), TX('Cuenta', (x) => x.cuenta), TX('Asociado', (x) => x.asociado), M('Interés Q', (x) => x.valor)] },
    { n: 'Listado de cuentas', d: 'Cuentas de ahorro con su saldo', gt: 'Tipo', grupo: (x) => x.tipo_nombre, filas: (D) => D.cu, cols: () => [TX('Cuenta', (x) => x.numero), TX('Asociado', (x) => x.asociado_nombre), TX('Apertura', (x) => dia(x.fecha)), M('Saldo Q', (x) => x.saldo), M('En certificados Q', (x) => x.en_certificados), M('Disponible Q', (x) => num(x.saldo) - num(x.en_certificados)), TX('Estado', (x) => x.estado)] },
    { n: 'Aportaciones y retiros', d: 'Movimientos de las cuentas en el período', per: 1, filas: (D) => D.mo.filter((x) => !x.anulado), cols: () => [TX('Fecha', (x) => dia(x.fecha)), TX('Cuenta', (x) => x.cuenta), TX('Asociado', (x) => x.asociado), TX('Movimiento', (x) => x.tipo), M('Entradas Q', (x) => Math.max(0, num(x.valor))), M('Salidas Q', (x) => Math.max(0, -num(x.valor)))] }
  ], async (ctx, f) => {
    const [B, cu, ce, is, re, mo] = await Promise.all([C.base(ctx), C.deLoc(ctx, 'aho_cuentas_resumen', 'numero'), C.deLoc(ctx, 'aho_certificados', 'numero'), C.deLoc(ctx, 'aho_intereses', 'fecha'), C.leerRecibos(ctx, f.desde, f.hasta), C.leerTodo(() => ctx.sb.from('aho_movimientos').select('*').eq('localidad_id', ctx.sel.loc).gte('fecha', f.desde || '1900-01-01').lte('fecha', f.hasta || '2999-12-31').order('fecha').order('id'))]);
    const U = new Map(cu.map((x) => [x.id, x])), de = (x) => ({ ...x, cuenta: U.get(x.cuenta_id)?.numero || '', asociado: U.get(x.cuenta_id)?.asociado_nombre || '' }), xs = ce.map((x) => ({ ...de(x), pag: 0, pen: 0 })), E = new Map(xs.map((x) => [x.id, x]));
    is.forEach((i) => { const c = E.get(i.certificado_id); i.cer = c; if (c) c[i.estado === 'PAGADO' ? 'pag' : i.estado === 'PENDIENTE' ? 'pen' : 'x_'] = r2(num(c[i.estado === 'PAGADO' ? 'pag' : i.estado === 'PENDIENTE' ? 'pen' : 'x_']) + num(i.valor)); });
    return { B, cu, ce: xs, is, re, mo: mo.map(de) };
  }, false);
})();
