// Contabilidad automática de hospital y clínicas (script 705).
//   Cada pantalla que maneja dinero lleva arriba «Operación | Contabilidad automática»: la pantalla de siempre y, al lado, las
//   partidas de sus operaciones con su situación, la partida de cada una (debe y haber) y las cuentas que usa.
//   Las partidas las genera la base al guardar cada operación; aquí se revisan y se generan las pendientes.
(function () {
  const { esc } = window.UI;
  const { fmt } = window.BANCOS;
  const { pantalla, chip, nombre, tab, ok, r2, suma, cant, Q } = window.GESTION;

  // ---------- Operaciones y cuentas de cada una ----------
  const DEP = ['HOS_CAJA', 'CLI_CAJA'];
  const O = {
    'CARGOS DE HOSPITAL': ['Cargos a pacientes', ['HOS_CUENTAS_PACIENTES', 'HOS_INGRESO_HABITACION', 'HOS_INGRESO_FARMACIA', 'HOS_INGRESO_APOYO', 'HOS_INGRESO_PROCEDIMIENTOS', 'HOS_INGRESO_OTROS', 'IVA_DEBITO', 'HONORARIOS_POR_PAGAR', 'HOS_COSTO_FARMACIA', 'INVENTARIO']],
    'PAGO DE HOSPITAL': ['Anticipos, pagos y devoluciones', ['HOS_CAJA', 'HOS_BANCOS', 'HOS_CUENTAS_PACIENTES']],
    'RECLAMO DE HOSPITAL': ['Reclamos a aseguradoras', ['ASEGURADORAS_CXC', 'HOS_CUENTAS_PACIENTES']],
    'PAGO DE ASEGURADORA': ['Pagos de aseguradoras', ['HOS_BANCOS', 'CLI_BANCOS', 'ASEGURADORAS_CXC']],
    'GLOSA DE ASEGURADORA': ['Glosas resueltas', ['SAL_GASTO_GLOSAS', 'ASEGURADORAS_CXC', 'HOS_CUENTAS_PACIENTES', 'CXC']],
    'HONORARIOS DE HOSPITAL': ['Honorarios médicos del hospital', ['HONORARIOS_POR_PAGAR', 'HOS_INGRESO_PARTICIPACION', 'RET_ISR']],
    'PAGO DE HONORARIOS DE HOSPITAL': ['Pago de honorarios del hospital', ['HONORARIOS_POR_PAGAR', 'HOS_BANCOS']],
    'COBRO DE CLÍNICA': ['Cobros de clínica', ['CLI_CAJA', 'CLI_BANCOS', 'ASEGURADORAS_CXC', 'CLI_INGRESO_CONSULTAS', 'CLI_INGRESO_PROCEDIMIENTOS', 'CLI_INGRESO_LAB_IMAGEN', 'CLI_INGRESO_OTROS', 'CLI_INGRESO_DIFERIDO', 'IVA_DEBITO', 'CLI_COSTO_INSUMOS', 'INVENTARIO']],
    'HONORARIOS DE CLÍNICA': ['Honorarios médicos de la clínica', ['CLI_GASTO_HONORARIOS', 'RET_ISR', 'HONORARIOS_POR_PAGAR']],
    'PAGO DE HONORARIOS DE CLÍNICA': ['Pago de honorarios de la clínica', ['HONORARIOS_POR_PAGAR', 'CLI_BANCOS']],
    'CAJA DE HOSPITAL': ['Faltantes y sobrantes de caja del hospital', ['HOS_CAJA', 'SAL_FALTANTE_CAJA', 'SAL_SOBRANTE_CAJA']],
    'CAJA DE CLÍNICA': ['Faltantes y sobrantes de caja de la clínica', ['CLI_CAJA', 'SAL_FALTANTE_CAJA', 'SAL_SOBRANTE_CAJA']],
    'DEPÓSITO DE CAJA': ['Depósitos de caja al banco', DEP],
    'CUENTA INCOBRABLE': ['Cuentas incobrables', ['GASTO_INCOBRABLES', 'ESTIMACION_INCOBRABLES', 'HOS_CUENTAS_PACIENTES', 'ASEGURADORAS_CXC', 'CXC']]
  };
  const CARGOS = ['CARGOS DE HOSPITAL'], CUENTA = ['CARGOS DE HOSPITAL', 'PAGO DE HOSPITAL', 'RECLAMO DE HOSPITAL'], ASEG = ['RECLAMO DE HOSPITAL', 'PAGO DE ASEGURADORA', 'GLOSA DE ASEGURADORA'], COBRO = ['COBRO DE CLÍNICA'];
  const HON_H = ['HONORARIOS DE HOSPITAL', 'PAGO DE HONORARIOS DE HOSPITAL'], HON_C = ['HONORARIOS DE CLÍNICA', 'PAGO DE HONORARIOS DE CLÍNICA'], HOSP = [...CUENTA, 'PAGO DE ASEGURADORA', 'GLOSA DE ASEGURADORA', ...HON_H, 'CAJA DE HOSPITAL', 'DEPÓSITO DE CAJA', 'CUENTA INCOBRABLE'];
  const CLIN = [...COBRO, 'PAGO DE ASEGURADORA', 'GLOSA DE ASEGURADORA', ...HON_C, 'CAJA DE CLÍNICA', 'DEPÓSITO DE CAJA', 'CUENTA INCOBRABLE'];
  const PANT = {
    'hos-cuenta': CUENTA, 'hos-egreso': CUENTA, 'hos-ordenes': CARGOS, 'hos-quirofanos': CARGOS, 'hos-kits-paquetes': CARGOS, 'hos-paquetes-sala': CARGOS, 'hos-auditoria-cuenta': CARGOS, 'hos-censo': CARGOS,
    'hos-honorarios': HON_H, 'hos-reclamos': ASEG, 'hos-caja': ['PAGO DE HOSPITAL', 'CAJA DE HOSPITAL', 'DEPÓSITO DE CAJA'], 'hos-contabilidad': HOSP,
    'med-facturacion': [...CARGOS, 'RECLAMO DE HOSPITAL', ...COBRO], 'med-glosas': ASEG, 'med-incobrables': ['CUENTA INCOBRABLE'], 'med-depositos': ['DEPÓSITO DE CAJA', 'CAJA DE HOSPITAL', 'CAJA DE CLÍNICA'],
    'cli-cobro': COBRO, 'cli-paquetes': COBRO, 'cli-caja': [...COBRO, 'CAJA DE CLÍNICA', 'DEPÓSITO DE CAJA'], 'cli-honorarios': HON_C, 'cli-reclamos': [...COBRO, 'PAGO DE ASEGURADORA', 'GLOSA DE ASEGURADORA'], 'cli-contabilidad': CLIN,
    'hos-rep-ingresos': CARGOS, 'hos-rep-cuentas': CUENTA, 'hos-rep-cartera': ASEG, 'cli-rep-ingresos': COBRO, 'cli-rep-cartera': [...COBRO, 'PAGO DE ASEGURADORA', ...HON_C],
    'med-rep-rentabilidad': [...CARGOS, ...COBRO], 'med-rep-aseguradoras': [...ASEG, ...COBRO], 'med-rep-retenciones': [...HON_H, ...HON_C], 'med-rep-farmacia': CARGOS, 'med-tablero': [...new Set([...HOSP, ...CLIN])],
    // Manejan montos, pero no generan partida propia.
    'med-mantenimiento': 'El costo del mantenimiento se contabiliza con la factura del proveedor en Compras: aquí solo se lleva el control del equipo. Registrarlo también desde esta pantalla duplicaría el gasto.',
    'med-cotizaciones': 'Una cotización no es una operación contable: la partida se genera al cargar los servicios a la cuenta del paciente o al hacer el cobro.',
    'med-garantias': 'Las cartas de garantía son una autorización de la aseguradora, no un cobro: la partida se genera con el reclamo y con su pago.'
  };
  const SIT = { CONTABILIZADA: ['Contabilizada', 'verde'], PENDIENTE: ['Pendiente', 'ambar'], 'POR ACTUALIZAR': ['Por actualizar', 'ambar'], 'POR ANULAR': ['Por anular', 'rojo'], 'PARTIDA DIARIA': ['En la partida diaria', 'azul'], 'EN BANCOS': ['En Caja y Bancos', 'azul'] };
  const POR = ['PENDIENTE', 'POR ACTUALIZAR', 'POR ANULAR'], porHacer = (o) => POR.includes(o.situacion), clave = (o) => `${o.origen}|${o.ref}`;
  const puede = () => ['hospital', 'clinicas', 'odontologia'].some((m) => window.FIN.puedeEditarModulo?.(m));
  const datos = (sb, loc, origenes, f) => sb.rpc('salud_operaciones', { p_loc: loc, p_origenes: origenes, p_desde: f.desde, p_hasta: f.hasta });

  // ---------- Panel ----------
  function panel(cont, id, contar) {
    const org = PANT[id], claves = [...new Set(org.flatMap((o) => O[o][1]))].filter((k) => k !== 'CLI_CAJA' || id[0] !== 'h').filter((k) => k !== 'HOS_CAJA' || id[0] !== 'c');
    const INFO = new Map(window.CONTA.CLAVES_INTEGRACION.map((x) => [x[0], x]));
    return pantalla(cont, { titulo: 'Contabilidad automática', icono: 'ti-book-2', grupo: 'Hospital y clínicas', modulo: id.startsWith('cli') ? 'clinicas' : 'hospital', espera: 'Leyendo las operaciones y sus partidas…', script: '705 (contabilidad automática de hospital y clínicas)', clase: 'sc-panel' }, (p) => {
      const f = Object.assign(p.f, { desde: `${p.hoy.slice(0, 8)}01`, hasta: p.hoy, op: '', sit: '', tab: 'operaciones' });
      let xs = [], par = null, cu = {}, cs = [], locCs = null, sel = null, V = null, mal = new Map(), turno = 0;
      const vis = () => xs.filter((o) => (!f.op || o.origen === f.op) && (!f.sit || (f.sit === 'FALTA' ? porHacer(o) : o.situacion === f.sit)));
      const cta = (cod) => cs.find((c) => c.codigo === cod), faltan = () => claves.filter((k) => !cu[k]), etq = (c) => `${c.codigo} — ${c.nombre}`;
      const sugerida = (k) => { const [, , , re, pre] = INFO.get(k) || []; return re && cs.filter((c) => !c.integra && c.vigente !== false && (!pre || c.codigo.startsWith(pre)) && re.test(String(c.nombre).toUpperCase())).sort((a, b) => b.nivel - a.nivel || a.codigo.localeCompare(b.codigo))[0]; };
      const auto = () => par?.contabiliza_auto !== false;

      async function ver(o) {
        const t = ++turno; V = { id: clave(o), espera: true }; pinta();
        try { const d = ok(await p.sb.rpc('salud_ver', { p_loc: p.ctx.sel.loc, p_origen: o.origen, p_ref: o.ref })); if (t === turno) V = { id: clave(o), d }; } catch (e) { if (t === turno) V = { id: clave(o), e: window.UI.traducirError(e) }; }
        if (t === turno) pinta();
      }
      const pinta = () => { const el = cont.querySelector('[data-sc-ver]'); if (el) el.innerHTML = previa(); };
      function previa() {
        const o = xs.find((x) => clave(x) === sel);
        if (!o) return '<p class="sc-vacio"><i class="ti ti-hand-click" aria-hidden="true"></i>Elige una operación para ver su partida.</p>';
        const cab = `<div class="sc-cab">${nombre(o.documento, [O[o.origen][0], o.tercero, p.dia(o.fecha)].filter(Boolean).join(' · '))}${chip(...SIT[o.situacion])}</div>`;
        if (!V || V.id !== sel || V.espera) return `${cab}<p class="sc-vacio">Preparando la partida…</p>`;
        if (V.e) return `${cab}<p class="sc-aviso">${esc(V.e)}</p>`;
        const d = V.d, ls = d?.lineas || [], er = mal.get(sel), av = [];
        if (d?.faltan?.length) av.push(`Falta asignar la cuenta de: ${d.faltan.map((k) => (k === 'CUENTA_DEL_BANCO' ? 'la cuenta bancaria (Caja y Bancos › Cuentas bancarias)' : INFO.get(k)?.[1] || k)).join('; ')}.`);
        else if (er) av.push(er);
        if (d?.cerrado && o.situacion === 'PENDIENTE') av.push('El mes de la operación está cerrado: ábrelo para contabilizarla.');
        if (o.situacion === 'PARTIDA DIARIA') av.push('Esta operación ya está incluida en la partida diaria de ese día.'); if (o.situacion === 'EN BANCOS') av.push('Se contabiliza con su documento de Caja y Bancos.'); if (o.situacion === 'POR ANULAR') av.push('La operación se anuló o ya no existe: falta anular su partida.');
        const acc = porHacer(o) && puede() ? p.boton('una', 'ti-book-upload', { PENDIENTE: 'Contabilizar', 'POR ACTUALIZAR': 'Actualizar la partida', 'POR ANULAR': 'Anular la partida' }[o.situacion], 'primario-sm') : '', lk = o.partida_id ? `<button type="button" class="boton secundario-sm"${window.DETALLE.attr(window.DETALLE.doc.partida(o.partida_id))}><i class="ti ti-file-text" aria-hidden="true"></i> Partida ${esc(o.partida)}</button>` : '';
        return `${cab}${av.map((t) => `<p class="sc-aviso">${esc(t)}</p>`).join('')}${ls.length ? `<div class="sc-ls"><table class="av-tb"><thead><tr><th>Cuenta</th><th class="num">Debe</th><th class="num">Haber</th></tr></thead><tbody>${ls.map((l) => `<tr><td>${nombre(l.cuenta ? `${l.cuenta} ${l.nombre || ''}` : 'Cuenta sin asignar', [l.concepto, l.centro].filter(Boolean).join(' · '))}</td><td class="num">${l.debe ? fmt.monto(l.debe) : ''}</td><td class="num">${l.haber ? fmt.monto(l.haber) : ''}</td></tr>`).join('')}</tbody><tfoot><tr><td>Total</td><td class="num">${fmt.monto(suma(ls, 'debe'))}</td><td class="num">${fmt.monto(suma(ls, 'haber'))}</td></tr></tfoot></table></div>` : ''}${acc || lk ? `<div class="sc-acc">${acc}${lk}</div>` : ''}`;
      }

      async function lote(b) {
        const n = xs.filter(porHacer).length; if (!n) return window.FIN.aviso('No hay operaciones pendientes en esas fechas.');
        const t = b.innerHTML; b.disabled = true; let hechas = 0; mal = new Map(); const om = [];
        try {
          for (;;) {
            const r = ok(await p.sb.rpc('salud_contabilizar_lote', { p_loc: p.ctx.sel.loc, p_origenes: org, p_desde: f.desde, p_hasta: f.hasta, p_limite: 100, p_omitir: om }));
            hechas += r.hechas; r.errores.forEach((e) => { mal.set(e.id, e.motivo); om.push(e.id); }); if (r.fin || (!r.hechas && !r.errores.length)) break; b.textContent = `${hechas + om.length} de ${n}…`;
          }
          window.FIN.aviso(om.length ? `${hechas} partida(s) al día y ${om.length} pendiente(s). ${[...new Set(mal.values())][0]}` : `${hechas} partida(s) al día.`); await p.cargar(true);
        } catch (e) { window.FIN.aviso(window.UI.traducirError(e)); } finally { if (b.isConnected) { b.disabled = false; b.innerHTML = t; } }
      }
      async function asignar(k, cod) {
        const c = cta(cod); if (cod && !c) throw new Error('Esa cuenta no existe en el catálogo de la empresa.'); if (c?.integra) throw new Error('Esa cuenta agrupa a otras: elige una de movimiento.');
        const base = { organizacion_id: p.ctx.sel.org, localidad_id: p.ctx.sel.loc, clave: k };
        ok(cod ? await p.sb.from('cuentas_integracion').upsert({ ...base, cuenta_codigo: cod }, { onConflict: 'localidad_id,clave' }) : await p.sb.from('cuentas_integracion').delete().eq('localidad_id', base.localidad_id).eq('clave', k));
      }
      const interruptor = (n, t, ayuda, v) => `<label class="sc-int"><input type="checkbox" data-par="${n}" ${v ? 'checked' : ''} ${puede() ? '' : 'disabled'}><span><b>${esc(t)}</b><small>${esc(ayuda)}</small></span></label>`;

      return {
        filtros: () => `${p.fecha('desde', 'Desde')}${p.fecha('hasta', 'Hasta')}${org.length > 1 ? p.select('op', 'Operación', [['', 'Todas'], ...org.map((o) => [o, O[o][0]])]) : ''}${p.select('sit', 'Situación', [['', 'Todas'], ['FALTA', 'Por contabilizar'], ...Object.entries(SIT).map(([k, v]) => [k, v[0]])])}`,
        acciones: () => (puede() ? p.boton('lote', 'ti-book-upload', 'Contabilizar pendientes', 'primario-sm') : ''),
        otraEmpresa: () => { sel = null; V = null; mal = new Map(); },
        cargar: async () => {
          const loc = p.ctx.sel.loc, [r, c] = await Promise.all([datos(p.sb, loc, org, f), locCs === loc ? cs : window.CONTA.cuentasEmpresa(p.ctx)]), d = ok(r);
          xs = d.operaciones.reverse(); par = d.parametros; cu = d.cuentas; cs = c; locCs = loc; if (!xs.some((o) => clave(o) === sel)) sel = null; contar(xs.filter(porHacer).length, f.hasta >= p.hoy && f.desde.slice(0, 7) === p.hoy.slice(0, 7));
        },
        tabs: () => [tab('operaciones', 'Operaciones', 'ti-list-details'), tab('resumen', 'Resumen', 'ti-table'), tab('cuentas', faltan().length ? `Cuentas (faltan ${faltan().length})` : 'Cuentas', 'ti-settings')],
        nota: () => (auto() ? 'Cada operación genera su partida al guardarse.' : 'La generación automática está apagada en esta empresa.'),
        kpis: () => { const ys = vis(), h = ys.filter((o) => o.situacion === 'CONTABILIZADA'), n = ys.filter(porHacer), q = faltan().length; return [['ti-receipt', 'Operaciones', cant(ys.length), Q(suma(ys, 'monto'))], ['ti-circle-check', 'Contabilizadas', cant(h.length), Q(suma(h, 'monto'))], ['ti-clock', 'Por contabilizar', cant(n.length), n.length ? Q(suma(n, 'monto')) : 'Todo al día'], ['ti-settings', 'Cuentas por asignar', cant(q), q ? 'En la pestaña Cuentas' : 'Todas asignadas']]; },
        vista: (t) => (t === 'operaciones' ? `<div class="ga-dos">${p.hueco('ops')}<section class="av-c" data-sc-ver>${previa()}</section></div>` : t === 'resumen' ? p.hueco('res')
          : `<div class="ga-dos sc-cu">${p.hueco('cta')}<section class="av-c sc-par"><header><h3>Cómo se contabiliza</h3></header>${interruptor('contabiliza_auto', 'Generar la partida al guardar', 'Apagado, las operaciones quedan pendientes y se contabilizan con el botón.', auto())}${interruptor('reclamos_por_bancos', 'Pagos de aseguradoras en Caja y Bancos', 'Enciéndelo si registras allí el depósito con su partida: así no se duplica.', par?.reclamos_por_bancos)}${interruptor('honorarios_por_bancos', 'Pagos de honorarios en Caja y Bancos', 'Enciéndelo si registras allí el cheque o la transferencia con su partida: así no se duplica.', par?.honorarios_por_bancos)}<p class="ga-nota">Las cuentas se comparten con Contabilidad › Cuentas de integración. La sugerencia se busca por el nombre de la cuenta: confírmala con contabilidad antes de usarla.</p></section></div>`),
        despues: () => { const o = f.tab === 'operaciones' && sel && xs.find((x) => clave(x) === sel); if (o && V?.id !== sel) ver(o); },
        tablas: {
          ops: (ex) => ({ titulo: 'Operaciones y sus partidas', hoja: 'Operaciones', filas: vis(), ir: clave, sel: (o) => clave(o) === sel, vacio: 'No hay operaciones con esos filtros.', pie: ['Total', ...(ex ? ['', ''] : []), '', suma(vis(), 'monto'), '', ''],
            cols: [{ t: 'Fecha', v: (o) => p.dia(o.fecha), tipo: 'texto', a: 12 }, { t: 'Operación', v: (o) => (ex ? O[o.origen][0] : o.documento), tipo: 'texto', a: 32, h: (o) => nombre(o.documento, `${O[o.origen][0]}${o.tercero ? ` · ${o.tercero}` : ''}`) }, ...(ex ? [{ t: 'Documento', v: (o) => o.documento, tipo: 'texto', a: 26 }, { t: 'Paciente, médico o aseguradora', v: (o) => o.tercero || '', tipo: 'texto', a: 32 }] : []),
              { t: 'Monto Q', v: (o) => r2(o.monto), tipo: 'monto', a: 14, f: true }, { t: 'Situación', v: (o) => SIT[o.situacion][0], tipo: 'texto', a: 18, h: (o) => chip(...SIT[o.situacion]) }, { t: 'Partida', v: (o) => o.partida || '', tipo: 'texto', a: 12 }] }),
          res: () => { const g = org.map((o) => { const ys = xs.filter((x) => x.origen === o), h = ys.filter((x) => x.situacion === 'CONTABILIZADA'), n = ys.filter(porHacer); return { o, n: ys.length, m: suma(ys, 'monto'), hn: h.length, hm: suma(h, 'monto'), pn: n.length, pm: suma(n, 'monto'), ot: ys.length - h.length - n.length }; });
            return { titulo: 'Resumen por tipo de operación', hoja: 'Resumen', filas: g, ir: (r) => `op:${r.o}`, pie: ['Total', suma(g, 'n'), suma(g, 'm'), suma(g, 'hn'), suma(g, 'hm'), suma(g, 'pn'), suma(g, 'pm'), suma(g, 'ot')],
              cols: [{ t: 'Operación', v: (r) => O[r.o][0], tipo: 'texto', a: 40, f: true }, { t: 'Cantidad', v: (r) => r.n, tipo: 'num' }, { t: 'Monto Q', v: (r) => r2(r.m), tipo: 'monto' }, { t: 'Contabilizadas', v: (r) => r.hn, tipo: 'num' }, { t: 'Monto contabilizado Q', v: (r) => r2(r.hm), tipo: 'monto', a: 20 }, { t: 'Por contabilizar', v: (r) => r.pn, tipo: 'num' }, { t: 'Monto por contabilizar Q', v: (r) => r2(r.pm), tipo: 'monto', a: 22 }, { t: 'En otra partida', v: (r) => r.ot, tipo: 'num', q: 'Incluidas en la partida diaria o contabilizadas en Caja y Bancos' }] }; },
          cta: () => ({ titulo: 'Cuentas contables que usa', hoja: 'Cuentas', filas: claves, cols: [{ t: 'Concepto', v: (k) => INFO.get(k)?.[1] || k, tipo: 'texto', a: 40, h: (k) => nombre(INFO.get(k)?.[1] || k, INFO.get(k)?.[2]) }, { t: 'Cuenta asignada', v: (k) => (cu[k] ? `${cu[k]} ${cta(cu[k])?.nombre || ''}`.trim() : 'Sin asignar'), tipo: 'texto', a: 40, h: (k) => (cu[k] ? nombre(cu[k], cta(cu[k])?.nombre || 'No existe en el catálogo') : chip('Sin asignar', 'ambar')) },
            { t: 'Sugerencia', v: (k) => { const s = !cu[k] && sugerida(k); return s ? etq(s) : ''; }, tipo: 'texto', a: 40, h: (k) => { const s = !cu[k] && sugerida(k); return s ? `<span class="sc-sug">${nombre(s.codigo, s.nombre)}${p.ctx.admin ? p.boton('usar', 'ti-check', 'Usar', 'secundario-sm', `data-k="${k}" data-c="${esc(s.codigo)}"`) : ''}</span>` : ''; } },
            { t: 'Cambiar', v: () => '', tipo: 'texto', a: 10, h: (k) => (p.ctx.admin ? `<button type="button" class="icono-boton" data-accion="cuenta" data-k="${k}" title="Elegir la cuenta" aria-label="Elegir la cuenta"><i class="ti ti-pencil" aria-hidden="true"></i></button>` : '') }] })
        },
        hojas: () => ({ ids: f.tab === 'cuentas' ? ['cta'] : ['ops', 'res'], archivo: 'contabilidad_automatica', parametros: [`Empresa: ${p.empresa()}`, `Del ${p.dia(f.desde)} al ${p.dia(f.hasta)}`] }),
        abrir: (k) => { if (k.startsWith('op:')) { f.op = org.length > 1 ? k.slice(3) : ''; f.tab = 'operaciones'; p.pintarFiltros(); return p.pintar(); } sel = k; V = null; p.pintar(true); if (window.matchMedia('(max-width: 900px)').matches) cont.querySelector('[data-sc-ver]')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); },
        clic: (a, b) => {
          if (a === 'lote') return lote(b);
          if (a === 'una') { const o = xs.find((x) => clave(x) === sel); return p.hacer(b, async () => { mal.delete(sel); ok(await p.sb.rpc('salud_contabilizar', { p_loc: p.ctx.sel.loc, p_origen: o.origen, p_ref: o.ref })); V = null; }, o.situacion === 'POR ANULAR' ? 'Partida anulada.' : 'Operación contabilizada.'); }
          if (a === 'usar') return p.hacer(b, async () => { await asignar(b.dataset.k, b.dataset.c); V = null; mal = new Map(); }, 'Cuenta asignada.');
          if (a === 'cuenta') { const k = b.dataset.k, i = INFO.get(k), act = cta(cu[k]); return p.formulario({ titulo: i?.[1] || k, icono: 'ti-settings', campos: [{ n: 'c', t: 'Cuenta contable', completo: true, v: act ? etq(act) : cu[k] || '', lista: cs.filter((c) => !c.integra && c.vigente !== false).map(etq), ayuda: `${i?.[2] || ''}. Escribe el código o el nombre; vacía, se quita la cuenta.` }], guardar: async (d) => { await asignar(k, String(d.c || '').split(' — ')[0].trim()); V = null; mal = new Map(); window.FIN.aviso(d.c ? 'Cuenta asignada.' : 'Cuenta retirada.'); await p.cargar(true); } }); }
        },
        cambio: async (e) => {
          const n = e.target.dataset?.par; if (!n) return; e.target.disabled = true;
          try { ok(await p.sb.from('salud_parametros').upsert({ organizacion_id: p.ctx.sel.org, localidad_id: p.ctx.sel.loc, [n]: e.target.checked }, { onConflict: 'localidad_id' })); window.FIN.aviso('Configuración guardada.'); await p.cargar(true); } catch (x) { e.target.checked = !e.target.checked; e.target.disabled = false; window.FIN.aviso(window.UI.traducirError(x)); }
        }
      };
    });
  }

  // ---------- «Operación | Contabilidad automática» en cada pantalla ----------
  Object.keys(PANT).forEach((id) => {
    const f = window.PANTALLAS?.[id]; if (!f) return;
    window.PANTALLAS[id] = function (cont, ...a) {
      if (!cont) return f.call(this, cont, ...a);
      const b = (v, i, t) => `<button type="button" role="tab" class="${v ? '' : 'activa'}" aria-selected="${!v}" data-sc="${v}"><i class="ti ${i}" aria-hidden="true"></i> ${t}${v ? '<em class="sc-n" hidden></em>' : ''}</button>`;
      cont.innerHTML = `<div class="con-barra sc-barra"><div class="rp-pestanas" role="tablist">${b('', 'ti-forms', 'Operación')}${b('1', 'ti-book-2', 'Contabilidad automática')}</div></div><div class="sc-op"></div><div class="sc-co" hidden></div>`;
      const [barra, op, co] = cont.children, num = barra.querySelector('.sc-n'); let P = null, loc = null;
      const contar = (n, delMes = true) => { if (!delMes) return; num.hidden = !n; num.textContent = n > 999 ? '999+' : n; num.title = `${n} por contabilizar este mes`; };
      const medir = () => window.dispatchEvent(new Event('resize'));
      barra.addEventListener('click', (e) => {
        const x = e.target.closest('[data-sc]'); if (!x) return; const si = x.dataset.sc === '1'; if (si !== co.hidden) return;
        barra.querySelectorAll('[data-sc]').forEach((y) => { const v = y === x; y.classList.toggle('activa', v); y.setAttribute('aria-selected', v); }); op.hidden = si; co.hidden = !si;
        if (si) { if (typeof PANT[id] === 'string') co.innerHTML = `<section class="panel sc-info"><i class="ti ti-info-circle" aria-hidden="true"></i><p>${esc(PANT[id])}</p></section>`; else if (P && loc === window.BANCOS.seleccion?.loc) P.cargar(true); else { co.innerHTML = ''; const y = document.createElement('div'); co.append(y); P = panel(y, id, contar); } loc = window.BANCOS.seleccion?.loc; }
        else if (loc !== window.BANCOS.seleccion?.loc) { op.innerHTML = ''; const y = document.createElement('div'); op.append(y); f.call(this, y, ...a); loc = window.BANCOS.seleccion?.loc; }
        medir();
      });
      const y = document.createElement('div'); op.append(y); const r = f.call(this, y, ...a); loc = window.BANCOS.seleccion?.loc;
      // Pendientes del mes junto al nombre de la pestaña.
      if (Array.isArray(PANT[id])) setTimeout(async () => { const l = window.BANCOS.seleccion?.loc; if (!cont.isConnected || !l || P) return; const hoy = fmt.hoy(), { data } = await datos(window.FIN.sb, l, PANT[id], { desde: `${hoy.slice(0, 8)}01`, hasta: hoy }); if (data && !P && l === window.BANCOS.seleccion?.loc) contar(data.operaciones.filter(porHacer).length); }, 1500);
      return r;
    };
  });
})();
