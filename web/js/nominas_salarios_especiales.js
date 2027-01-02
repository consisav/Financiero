// Nóminas, Planillas y RRHH › Procesos (menú 400 del sistema anterior), fase 3 (script 413):
//   410 Detalle de salarios: por tipo de planilla ordinaria (quincenal, mensual…), sus nóminas (número, fechas, forma
//     de pago, emisor y estado) y el detalle de sueldos de cada empleado (sueldo del mes, días, sueldo diario, valor de
//     la hora extra, cantidad de horas extra —editable: se guarda como novedad y recalcula al empleado—, ordinarios,
//     extras, bonificación, otros ingresos, IGSS, ISR, préstamos, otros descuentos y líquido).
//     Generar, reversar, aprobar, pagar, póliza (definitiva), detalle de salarios, recibos de pago, cheques y pagos.
//   411 Nóminas especiales (temporales): nóminas de período libre de un tipo de planilla extraordinaria; carga de
//     empleados, cálculo del salario (base, bono decreto, días, inasistencias, horas extra, descuento, IGSS, líquido),
//     número de cheque, cuenta bancaria, transacción, beneficiario, cheques individuales y general, nómina, recibos y
//     archivo para el banco.
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  const N = window.NOM;
  const { MES, M3, num, r2, q, sum, col, kpi, exportar, empresaDe, nombre, baseNomina, deptoTxt, leerTodo, faltaScript, calcularOrdinaria, extrasPeriodo, dm, detEmpleados, detPartes, detLinea, detsPlanilla, planTxt } = N;
  window.PANTALLAS = window.PANTALLAS || {};
  const FALTA = 'Falta ejecutar en Supabase el script 413_nominas_detalle_salarios_especiales.sql.';
  const err = (e) => (/nom_nominas_especiales|nom_nomina_especial_lineas|tipo_planilla_id|forma_pago/.test(e?.message || '') ? FALTA : window.UI.traducirError(e));
  const x = (s) => esc(String(s ?? ''));
  const iso = (d) => d.toLocaleDateString('en-CA');
  const diasEntre = (a, b) => (!a || !b || a > b ? 0 : Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 864e5) + 1);
  const FORMAS = ['TRANSFERENCIA', 'CHEQUE', 'SELECTIVO POR EMPLEADO', 'EFECTIVO'];
  const ESTCLS = { ABIERTA: 'lp-e-apr', CALCULADA: 'lp-e-calc', APROBADA: 'lp-e-apr', PAGADA: 'lp-e-pag', ANULADA: 'lp-e-anu' };
  function imprimir(html) { const { v, imprimirYa } = window.FIN_IMPRESION(); v.document.open(); v.document.write(html); v.document.close(); setTimeout(imprimirYa, 300); }
  const ESTILO = `<style>@page { size: letter; margin: 12mm 15mm; } body { font: 11.5px/1.4 Arial, sans-serif; color: #111; } .rec { border: 1px solid #999; border-radius: 6px; padding: 10px 14px; margin-bottom: 14px; page-break-inside: avoid; }
    .rec h3 { margin: 0 0 4px; font-size: 13px; text-align: center; } .rec h4 { margin: 0 0 8px; font-size: 11.5px; text-align: center; font-weight: normal; } table { width: 100%; border-collapse: collapse; } td, th { padding: 2px 5px; } th { text-align: left; border-bottom: 1px solid #999; font-size: 10.5px; }
    .n { text-align: right; } .tot td { font-weight: bold; border-top: 1px solid #999; } .firma { margin-top: 30px; display: flex; justify-content: flex-end; } .firma div { width: 45%; border-top: 1px solid #111; text-align: center; padding-top: 3px; } .salto { page-break-after: always; }</style>`;

  // ===================== 410 Detalle de salarios =====================
  window.PANTALLAS['nom-detalle-salarios'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Detalle de salarios', icono: 'ti-cash-register', clase: 'bk-movimientos bm-solo cx-rep af-pant ds-pant', grupo: 'Nóminas, Planillas y RRHH · Procesos' });
    const { sb } = ctx;
    const h = new Date();
    const nueva = { anio: h.getFullYear(), mes: h.getMonth() + 1, quincena: 1, fecha_pago: iso(h), forma_pago: 'TRANSFERENCIA', clase: '' };
    let B = null, tipos = [], tipoId = null, plas = [], actual = null, lineas = [], pol = null, bol = null, pag = null;

    async function iniciar() {
      if (!(await ctx.cargarBase())) return;
      const ab = N.abrirDetalle; N.abrirDetalle = null;   // nómina pedida desde Procesar Nómina
      await cargar(ab && ab.loc === ctx.sel.loc ? ab.id : undefined);
    }
    async function cargar(id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-cash-register'); return; }
      try { B = await baseNomina(ctx); } catch (e) { return faltaScript(ctx, e); }
      const t = await sb.from('nom_tipos_planilla').select('*').eq('localidad_id', ctx.sel.loc).eq('clase', 'ORDINARIA').order('codigo');
      // Un tipo inactivo se ofrece solo si ya tiene nóminas (por ejemplo, las migradas): se consultan, no se crean.
      const u = await sb.from('nom_planillas').select('tipo_planilla_id').eq('localidad_id', ctx.sel.loc).eq('tipo', 'ORDINARIA').limit(1000);
      const usados = new Set((u.data || []).map((p) => p.tipo_planilla_id));
      tipos = (t.data || []).filter((y) => y.activo !== false || usados.has(y.id));
      if (id) {
        const p = (await sb.from('nom_planillas').select('tipo_planilla_id, quincena').eq('id', id).maybeSingle()).data;
        if (p) tipoId = p.tipo_planilla_id || tipos.find((y) => (y.frecuencia === 'QUINCENAL') === p.quincena > 0)?.id || tipoId;
      }
      if (!tipos.some((y) => y.id === tipoId)) tipoId = (tipos.find((y) => usados.has(y.id) && (y.frecuencia === 'QUINCENAL' || !N.soloQuincena(B))) || (N.soloQuincena(B) && tipos.find((y) => y.frecuencia === 'QUINCENAL' && y.activo !== false)) || tipos[0])?.id ?? null;
      await cargarPlas(id);
    }
    const tipo = () => tipos.find((y) => y.id === tipoId) || null;
    const quincenal = () => tipo()?.frecuencia === 'QUINCENAL';
    async function cargarPlas(id) {
      const r = await sb.from('nom_planillas').select('*').eq('localidad_id', ctx.sel.loc).eq('tipo', 'ORDINARIA').order('anio', { ascending: false }).order('mes', { ascending: false }).order('quincena', { ascending: false }).limit(200);
      if (r.error) { ctx.pDet.innerHTML = `<p class="vacio">${esc(err(r.error))}</p>`; return; }
      const tp = tipo();
      plas = (r.data || []).filter((p) => (p.tipo_planilla_id ? p.tipo_planilla_id === tp?.id : (quincenal() ? p.quincena > 0 : !p.quincena)));
      actual = plas.find((p) => p.id === id) || (id === undefined ? plas.find((p) => p.id === actual?.id) : null) || plas[0] || null;
      await cargarLineas();
    }
    async function cargarLineas() {
      lineas = actual ? (await sb.from('nom_planilla_lineas').select('*').eq('planilla_id', actual.id)).data || [] : [];
      lineas.sort((a, b) => N.areaDe(B, a).localeCompare(N.areaDe(B, b)) || (emp(a.empleado_id)?.codigo || 0) - (emp(b.empleado_id)?.codigo || 0));
      const de = actual, [po, bo, pg] = de ? await Promise.all([window.NOM_POLIZA.leer(ctx, de), window.NOM_BOLETAS.leer(de), window.NOM_PAGOS.leer(de)]) : [null, null, null];
      if (de === actual) { pol = po; bol = bo; pag = pg; pintar(); }
    }
    const emp = (id) => B.empleados.find((e) => e.id === id);
    const periodo = (p) => {
      const a = p.anio, m = String(p.mes).padStart(2, '0');
      return { ini: p.quincena === 2 ? `${a}-${m}-16` : `${a}-${m}-01`, fin: p.quincena === 1 ? `${a}-${m}-15` : iso(new Date(a, p.mes, 0)) };
    };
    const per = () => (quincenal() ? 15 : 30);
    const opNomina = (y) => { const pr = periodo(y); return `${y.numero} · ${fmt.fechaDia(pr.ini).slice(0, 5)} al ${fmt.fechaDia(pr.fin)}${y.fecha_pago ? ` · pago ${fmt.fechaDia(y.fecha_pago).slice(0, 5)}` : ''}${y.clasificacion_id ? ` · ${x(N.claseTxt(B, y.clasificacion_id))}` : ''} · ${y.estado}`; };
    // Barra de arriba: tipo de nómina, nómina con su estado y las operaciones que permite ese estado.
    function barra() {
      const p = actual, est = p?.estado || '', ad = ctx.admin;
      ctx.filtros(`<div class="campo dsn-tipo"><span>Tipo de nómina</span>${tipos.length && tipos.length <= 3
          ? `<div class="dsn-seg">${tipos.map((y) => `<button type="button" data-tipo="${y.id}" class="${y.id === tipoId ? 'sel' : ''}" aria-pressed="${y.id === tipoId}" title="${x(y.descripcion || y.nombre)}">${y.codigo} · ${x(y.nombre.replace(/^(PLANILLA|NÓMINA|NOMINA) (DE )?(ORDINARIA )?(?=.)/i, ""))}</button>`).join('')}</div>`
          : `<select name="ds_tipo">${tipos.map((y) => `<option value="${y.id}" ${y.id === tipoId ? 'selected' : ''}>${y.codigo} · ${x(y.nombre)}</option>`).join('') || '<option value="">Sin tipos de planilla</option>'}</select>`}</div>
        <label class="campo dsn-nom"><span>Nómina</span><select name="ds_nom">${plas.map((y) => `<option value="${y.id}" ${y.id === p?.id ? 'selected' : ''}>${x(opNomina(y))}</option>`).join('') || '<option value="">Sin nóminas de este tipo</option>'}</select></label>
        ${p ? `<span class="lp-estado dsn-est ${ESTCLS[est] || ''}">${x(est)}</span>` : ''}`,
      `${ad && tipo() && tipo().activo !== false ? '<button type="button" class="boton secundario-sm" data-accion="nueva"><i class="ti ti-plus" aria-hidden="true"></i> Nueva nómina</button>' : ''}
        ${ad && est === 'CALCULADA' ? '<button type="button" class="boton secundario-sm" data-accion="generar"><i class="ti ti-refresh" aria-hidden="true"></i> Recalcular</button>' : ''}
        ${ad && ['CALCULADA', 'APROBADA'].includes(est) ? '<button type="button" class="boton secundario-sm dsn-rev" data-accion="ANULAR"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Reversar</button>' : ''}
        ${ad && est === 'CALCULADA' && lineas.length ? '<button type="button" class="boton primario-sm" data-accion="APROBAR"><i class="ti ti-check" aria-hidden="true"></i> Aprobar</button>' : ''}
        ${ad && est === 'APROBADA' ? '<button type="button" class="boton primario-sm" data-accion="PAGAR"><i class="ti ti-cash" aria-hidden="true"></i> Registrar pago</button>' : ''}`);
    }
    const otros = (l) => num(l.otros_ingresos) + num(l.prestaciones);
    const ceros = (v) => (r2(v) ? fmt.monto(v) : '<span class="dsn-0">—</span>');
    const entero = (v) => fmt.monto(v).replace(/\.00$/, '');
    function pintar() {
      barra();
      const p = actual, ed = ctx.admin && p?.estado === 'CALCULADA', hay = lineas.length > 0, viva = hay && p.estado !== 'ANULADA';
      const tot = (k) => r2(sum(lineas.map((l) => num(l[k])))), sueldo = (l) => num(emp(l.empleado_id)?.salario_base);
      const det = (t, k) => (hay ? detEmpleados(B, t, lineas, [dm(t, k)], { sub: planTxt(p), det: (l) => detLinea(B, l, p) }) : null);
      const rep = (id, ic, t, ok, tit = '') => `<button type="button" class="boton secundario-sm" data-imp="${id}" ${ok ? '' : 'disabled'} title="${tit}"><i class="ti ${ic}" aria-hidden="true"></i> ${t}</button>`;
      const th = (t, c = '') => `<th class="num ${c}">${t}</th>`;
      ctx.pDet.innerHTML = `<div class="dsn">
        <section class="dsn-rep"><b>Reportes</b>
          ${rep('detalle', 'ti-file-text', 'Detalle de salarios', hay)}${rep('recibos', 'ti-receipt', 'Recibos de pago', hay)}${rep('firmadas', 'ti-signature', `Boletas firmadas${hay && bol ? ` <em class="nb-n${bol.size >= lineas.length ? ' ok' : ''}">${lineas.filter((l) => bol.has(l.empleado_id)).length} de ${lineas.length}</em>` : ''}`, hay, 'Adjuntar y consultar la boleta de pago firmada por cada empleado')}
          ${rep('banco', 'ti-building-bank', 'Acreditación bancaria', viva, 'Empleados que se pagan por transferencia, agrupados por banco')}
          ${rep('igss', 'ti-shield-heart', 'Planilla del IGSS', viva, 'Planilla del IGSS del mes de la nómina')}
          ${rep('isr', 'ti-receipt-tax', 'Retenciones de ISR', viva, 'Retenciones de ISR del mes de la nómina')}
          ${rep('pagos', 'ti-cash-banknote', `Pagos${viva && pag && ['APROBADA', 'PAGADA'].includes(p.estado) ? ((z) => ` <em class="nb-n${z.n >= z.de ? ' ok' : ''}">${z.n} de ${z.de}</em>`)(window.NOM_PAGOS.cuenta(pag, lineas)) : ''}`, viva, 'Lo pagado a cada empleado: fecha, documento que lo respalda y su imagen')}
          ${rep('excel', 'ti-file-spreadsheet', 'Excel', hay)}
          <button type="button" class="boton secundario-sm dsn-der" data-ir="nominas/nom-pago-banco"><i class="ti ti-checks" aria-hidden="true"></i> Cheques y pagos</button></section>
        <div class="ec-kpis dsn-kpis">${kpi('Empleados', lineas.length)}${kpi('Sueldo del mes', fmt.monto(sum(lineas.map(sueldo))))}${kpi('Total ingresos', fmt.monto(tot('total_ingresos')), '', det('Total ingresos', 'total_ingresos'))}${kpi('Total descuentos', fmt.monto(tot('total_descuentos')), '', det('Total descuentos', 'total_descuentos'))}${kpi('Cuota patronal IGSS', fmt.monto(tot('igss_patronal')), '', det('Cuota patronal IGSS', 'igss_patronal'))}${kpi('Líquido a pagar', q(tot('liquido')), 'ec-fin', det('Líquido a pagar', 'liquido'))}</div>
        <section class="lp-sec dsn-sueldos"><div class="dsn-tit"><b>Sueldos${p ? ` · nómina ${p.numero} · ${MES[p.mes - 1].toLowerCase()} ${p.anio}${p.quincena ? ` · ${p.quincena}.ª quincena` : ''}` : ''}</b>${p ? `<span>Forma de pago: ${x((p.forma_pago || '—').toLowerCase())}${p.elaborado_por ? ` · emitida por ${x(p.elaborado_por)}` : ''}</span>` : ''}${ed ? '<em>La cantidad de horas extra se puede cambiar</em>' : ''}</div>
          <div class="lp-scroll"><table class="dsn-t"><colgroup>${[3, 14.6, 8.2, 5.4, 2.7, 4, 3.8, 3.6, 5.4, 4.3, 5.9, 4.4, 5.4, 4.7, 4.5, 4.6, 4.3, 5, 5.8].map((w) => `<col style="width:${w}%">`).join('')}</colgroup>
            <thead><tr class="dsn-g"><th colspan="3">Empleado</th><th colspan="5" class="dsn-b">Base de cálculo</th><th colspan="5" class="dsn-b dsn-gi">Ingresos</th><th colspan="5" class="dsn-b dsn-gd">Descuentos</th><th class="dsn-gl">A pagar</th></tr>
            <tr><th>Cód.</th><th>Nombre</th><th>Centro de costo</th>${th('Sueldo mes', 'dsn-b')}${th('Días')}${th('Sueldo diario')}${th('Valor h. extra')}${th('Horas extra')}${th('Ordinarios', 'dsn-b')}${th('Extras')}${th('Bonificación')}${th('Otros ingresos')}${th('Total ingresos')}${th('IGSS', 'dsn-b')}${th('ISR')}${th('Préstamos')}${th('Otros desc.')}${th('Total desc.')}${th('Líquido', 'dsn-b')}</tr></thead><tbody>
            ${lineas.map((l, i) => { const e = emp(l.empleado_id), sm = sueldo(l), n = nombre(e), dp = deptoTxt(B, l.departamento_id); return `${filaArea(l, i)}<tr data-emp="${l.empleado_id}"${window.DETALLE.attr(detLinea(B, l, p))}><td>${e?.codigo ?? ''}</td><td title="${x(n)}">${x(n)}</td><td title="${x(dp)}">${x(dp)}</td><td class="num dsn-b">${fmt.monto(sm)}</td><td class="num">${entero(l.dias)}</td><td class="num">${fmt.monto(sm / 30)}</td><td class="num">${fmt.monto(r2(sm / 30 / 8 * 1.5))}</td>
              <td class="num">${ed ? `<input type="number" step="0.5" min="0" name="hx" value="${num(l.horas_extra)}" aria-label="Horas extra">` : num(l.horas_extra) ? entero(l.horas_extra) : ceros(0)}</td><td class="num dsn-b">${ceros(l.salario)}</td><td class="num">${ceros(l.monto_horas_extra)}</td><td class="num">${ceros(l.bonificacion)}</td><td class="num">${ceros(otros(l))}</td><td class="num"><b>${fmt.monto(l.total_ingresos)}</b></td><td class="num dsn-b">${ceros(l.igss_laboral)}</td><td class="num">${ceros(l.isr)}</td><td class="num">${ceros(l.prestamos)}</td><td class="num">${ceros(l.otros_descuentos)}</td><td class="num"><b>${ceros(l.total_descuentos)}</b></td><td class="num dsn-b dsn-l"><b>${fmt.monto(l.liquido)}</b></td></tr>`; }).join('') || `<tr><td colspan="19" class="vacio">${p ? `<span>La nómina no tiene empleados.</span>${p.estado === 'CALCULADA' ? ` <span>${N.porQueVacia(B, p.quincena, p.clasificacion_id, true)}</span>` : ''}` : tipos.length ? 'Todavía no hay nóminas de este tipo: genera la primera con «Nueva nómina».' : 'No hay tipos de planilla ordinaria: créalos en Catálogos › Tipos de planillas.'}</td></tr>`}
          </tbody>${hay ? `<tfoot><tr${window.DETALLE.attr(detsPlanilla(B, lineas, planTxt(p), (l) => detLinea(B, l, p)).emp)}><td colspan="3">Totales · ${lineas.length} empleado${lineas.length === 1 ? '' : 's'}</td><td class="num dsn-b">${fmt.monto(sum(lineas.map(sueldo)))}</td><td class="num">${entero(tot('dias'))}</td><td></td><td></td><td class="num">${entero(tot('horas_extra'))}</td><td class="num dsn-b">${fmt.monto(tot('salario'))}</td><td class="num">${fmt.monto(tot('monto_horas_extra'))}</td><td class="num">${fmt.monto(tot('bonificacion'))}</td><td class="num">${fmt.monto(sum(lineas.map(otros)))}</td><td class="num">${fmt.monto(tot('total_ingresos'))}</td><td class="num dsn-b">${fmt.monto(tot('igss_laboral'))}</td><td class="num">${fmt.monto(tot('isr'))}</td><td class="num">${fmt.monto(tot('prestamos'))}</td><td class="num">${fmt.monto(tot('otros_descuentos'))}</td><td class="num">${fmt.monto(tot('total_descuentos'))}</td><td class="num dsn-b">${fmt.monto(tot('liquido'))}</td></tr></tfoot>` : ''}</table></div>
        </section>
        <section class="dsn-pol">${window.NOM_POLIZA.caja(ctx, pol)}</section>
      </div>`;
      const st = ctx.pDet.querySelector('[name=np_trx]'); if (st) st.title = st.selectedOptions[0]?.textContent || '';
      encajar(ctx, '.dsn');
    }

    // Ventana para generar una nómina del tipo elegido.
    function ventanaNueva() {
      const tp = tipo(); if (!tp) return;
      const m = document.createElement('div'); m.className = 'sl-modal';
      m.innerHTML = `<div class="sl-modal-c dsn-modal" role="dialog" aria-modal="true" aria-label="Nueva nómina"><header><b>Nueva nómina · ${x(tp.nombre)}</b><button type="button" class="boton secundario-sm" data-cerrar>Cerrar</button></header>
        <form class="dsn-form" novalidate>
          <label class="campo"><span>Año</span><input type="number" name="anio" value="${nueva.anio}" min="2000" max="2100"></label>
          <label class="campo"><span>Mes</span><select name="mes">${MES.map((t, i) => `<option value="${i + 1}" ${nueva.mes === i + 1 ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          ${quincenal() ? `<label class="campo"><span>Quincena</span><select name="quincena"><option value="1" ${nueva.quincena === 1 ? 'selected' : ''}>1.ª</option><option value="2" ${nueva.quincena === 2 ? 'selected' : ''}>2.ª</option></select></label>` : ''}
          ${N.selClase(B, nueva.clase)}
          <label class="campo"><span>Fecha de pago</span><input type="date" name="fecha_pago" value="${nueva.fecha_pago}"></label>
          <label class="campo"><span>Forma de pago</span><select name="forma_pago">${FORMAS.map((y) => `<option ${nueva.forma_pago === y ? 'selected' : ''}>${y}</option>`).join('')}</select></label>
          <button type="submit" class="boton primario-sm"><i class="ti ti-player-play" aria-hidden="true"></i> Generar</button></form></div>`;
      const tecla = (ev) => { if (ev.key === 'Escape') cerrar(); }, cerrar = () => { m.remove(); document.removeEventListener('keydown', tecla); };
      m.addEventListener('click', (ev) => { if (ev.target === m || ev.target.closest('[data-cerrar]')) cerrar(); });
      m.addEventListener('submit', async (ev) => {
        ev.preventDefault(); leerNueva(ev.target);
        const b = ev.target.querySelector('[type=submit]'); b.disabled = true;
        const listo = await nuevaNomina(); b.disabled = false; if (listo) cerrar();
      });
      document.addEventListener('keydown', tecla); document.body.appendChild(m); m.querySelector('[name=mes]').focus();
    }

    // Acreditación bancaria: solo los empleados que se pagan por transferencia y tienen banco y cuenta, por banco.
    function acreditacion() {
      const p = actual, ls = lineas.filter((l) => num(l.liquido) > 0);
      if (['CHEQUE', 'EFECTIVO'].includes(p.forma_pago)) return window.FIN.aviso(`Esta nómina se paga con ${p.forma_pago.toLowerCase()}: no lleva acreditación bancaria`);
      const porTransf = ls.filter((l) => (emp(l.empleado_id)?.forma_pago || 'TRANSFERENCIA') === 'TRANSFERENCIA');
      const si = porTransf.filter((l) => { const e = emp(l.empleado_id); return e?.banco && e?.cuenta_bancaria; }), sinCta = porTransf.filter((l) => !si.includes(l)), resto = ls.length - porTransf.length;
      if (!si.length) return window.FIN.aviso('Ningún empleado de esta nómina tiene transferencia con banco y cuenta: complétalos en la ficha del empleado');
      const g = new Map(); si.forEach((l) => { const k = emp(l.empleado_id).banco; if (!g.has(k)) g.set(k, []); g.get(k).push(l); });
      const suma = (xs) => r2(sum(xs.map((l) => num(l.liquido)))), filas = [], pr = periodo(p);
      [...g.entries()].sort((a, b) => a[0].localeCompare(b[0])).forEach(([bk, xs]) => {
        filas.push({ valores: [bk], tipo: 'grupo', combinar: true });
        xs.forEach((l) => { const e = emp(l.empleado_id); filas.push({ valores: [String(e.codigo), nombre(e), e.dpi || '', e.tipo_cuenta || '', e.cuenta_bancaria, r2(l.liquido)] }); });
        filas.push({ valores: [`Subtotal ${bk} (${xs.length})`, '', '', '', '', suma(xs)], tipo: 'subtotal' });
      });
      filas.push({ valores: [`Total a acreditar (${si.length})`, '', '', '', '', suma(si)], tipo: 'total' });
      const nota = (t) => filas.push({ valores: [t], tipo: 'nota', combinar: true });
      if (resto) nota(`${resto} empleado(s) se pagan con cheque o efectivo por ${q(suma(ls.filter((l) => !porTransf.includes(l))))}.`);
      if (sinCta.length) {
        nota(`${sinCta.length} empleado(s) sin banco o cuenta registrada por ${q(suma(sinCta))}.`);
        window.FIN.aviso(`Sin banco o cuenta, no se incluyen: ${sinCta.map((l) => nombre(emp(l.empleado_id))).join(', ')}`);
      }
      exportar({ titulo: 'Acreditación bancaria de nómina', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Acreditación', archivo: `acreditacion_nomina_${p.numero}`, firmas: ['Elaboró', 'Revisó', 'Autorizó'],
        parametros: [`Empresa: ${empresaDe(ctx)}`, `Nómina ${p.numero}: del ${fmt.fechaDia(pr.ini)} al ${fmt.fechaDia(pr.fin)}`, p.fecha_pago ? `Fecha de pago: ${fmt.fechaDia(p.fecha_pago)}` : '', `Estado: ${p.estado}${['APROBADA', 'PAGADA'].includes(p.estado) ? '' : ' (preliminar)'}`].filter(Boolean),
        columnas: [col('Código', 'texto', 10), col('Empleado', 'texto', 36), col('DPI', 'texto', 16), col('Tipo de cuenta', 'texto', 14), col('Cuenta', 'texto', 20), col('Líquido Q', 'monto', 15)], filas }, 'PDF', false);
    }
    async function mensual(b, cual) {
      b.disabled = true;
      try { await N.imprimirMes(cual, ctx, B, actual); } catch (e) { window.FIN.aviso(err(e)); } finally { b.disabled = false; }
    }

    // Motor de la planilla ordinaria con el tipo de planilla elegido (sus banderas y sus operaciones por nómina).
    async function motor(p) {
      const [n, pr] = await Promise.all([sb.from('nom_novedades').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', p.anio).eq('mes', p.mes).is('planilla_id', null), sb.from('nom_prestamos').select('*').eq('localidad_id', ctx.sel.loc).eq('estado', 'ACTIVO')]);
      const novs = (n.data || []).filter((y) => !p.quincena || !y.quincena || y.quincena === p.quincena);
      const X = await extrasPeriodo(sb, ctx.sel.loc, p.anio, p.mes, B, p.quincena);
      const tp = tipo();
      if (tp) { X.tipoPlanilla = tp; const op = await sb.from('nom_tipo_planilla_operaciones').select('*').eq('tipo_planilla_id', tp.id).eq('activo', true); X.operaciones = op.error ? [] : op.data || []; }
      return (e) => calcularOrdinaria(e, B.par, novs, pr.data || [], B.conceptos, p.anio, p.mes, p.quincena, X);
    }
    const activos = (p) => B.empleados.filter((e) => (e.estado !== 'BAJA' || (e.fecha_baja && e.fecha_baja >= `${p.anio}-${String(p.mes).padStart(2, '0')}-01`)) && N.enNomina(e, B.par, p.quincena, p.area, p.clasificacion_id));
    async function totales(id) {
      const ls = (await sb.from('nom_planilla_lineas').select('total_ingresos, liquido').eq('planilla_id', id)).data || [];
      await sb.from('nom_planillas').update({ empleados: ls.length, total_ingresos: r2(sum(ls.map((l) => l.total_ingresos))), total_liquido: r2(sum(ls.map((l) => l.liquido))) }).eq('id', id);
    }
    async function generar(p) {
      const calc = await motor(p);
      const ls = activos(p).map(calc).filter(Boolean);
      if (!ls.length) return window.FIN.aviso(N.porQueVacia(B, p.quincena, p.clasificacion_id, true));
      const d = await sb.from('nom_planilla_lineas').delete().eq('planilla_id', p.id); if (d.error) return window.FIN.aviso(err(d.error));
      const { error } = await sb.from('nom_planilla_lineas').insert(ls.map((l) => ({ ...l, planilla_id: p.id })));
      if (error) return window.FIN.aviso(err(error));
      await totales(p.id);
      await cargarPlas(p.id);
      window.NOM_POLIZA.avisar(pol, `Nómina generada: ${ls.length} empleado(s)${N.bajoMinimo(ls)}`);
    }
    async function nuevaNomina() {
      const tp = tipo(); if (!tp) return;
      const qn = quincenal() ? nueva.quincena : 0;
      const ya = plas.find((p) => p.anio === nueva.anio && p.mes === nueva.mes && p.quincena === qn && p.estado !== 'ANULADA' && (String(p.clasificacion_id || '') === nueva.clase || !nueva.clase || !p.clasificacion_id));
      if (ya) return window.FIN.aviso(`Ya existe la nómina ${ya.numero} de ese período (${ya.estado.toLowerCase()}): elígela o revérsala`);
      // Sin empleados no se crea nada: antes quedaba el encabezado de una nómina vacía.
      const prueba = { anio: nueva.anio, mes: nueva.mes, quincena: qn, clasificacion_id: nueva.clase ? Number(nueva.clase) : null };
      if (!activos(prueba).map(await motor(prueba)).filter(Boolean).length) return window.FIN.aviso(N.porQueVacia(B, qn, nueva.clase, true));
      if (!confirm(`¿Generar la nómina ${tp.nombre} de ${MES[nueva.mes - 1]} ${nueva.anio}${qn ? ` (${qn}.ª quincena)` : ''}${nueva.clase ? ` · ${N.claseTxt(B, nueva.clase)}` : ''}?`)) return;
      if (!(await window.NOM_REPETIDA(sb, ctx.sel.loc, { anio: nueva.anio, mes: nueva.mes, quincena: qn, empleados: activos({ anio: nueva.anio, mes: nueva.mes, quincena: qn, clasificacion_id: nueva.clase }).map((e) => e.id) }))) return;
      const r = await sb.from('nom_planillas').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, numero: 0, tipo: 'ORDINARIA', anio: nueva.anio, mes: nueva.mes, quincena: qn, fecha_pago: nueva.fecha_pago, tipo_planilla_id: tp.id, forma_pago: nueva.forma_pago, ...(nueva.clase ? { clasificacion_id: Number(nueva.clase) } : {}) }).select('*').single();
      if (r.error) { window.FIN.aviso(err(r.error)); return false; }
      actual = r.data;
      await generar(r.data); return true;
    }
    async function cambiarHoras(empId, horas) {
      const p = actual, e = emp(empId);
      let qy = sb.from('nom_novedades').delete().eq('localidad_id', ctx.sel.loc).eq('empleado_id', empId).eq('anio', p.anio).eq('mes', p.mes).eq('clase', 'HORAS EXTRA').is('planilla_id', null);
      if (p.quincena) qy = qy.eq('quincena', p.quincena);
      const d = await qy; if (d.error) return window.FIN.aviso(err(d.error));
      if (horas > 0) { const i = await sb.from('nom_novedades').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, empleado_id: empId, anio: p.anio, mes: p.mes, quincena: p.quincena, clase: 'HORAS EXTRA', cantidad: horas, monto: 0 }); if (i.error) return window.FIN.aviso(err(i.error)); }
      const l = (await motor(p))(e);
      const dl = await sb.from('nom_planilla_lineas').delete().eq('planilla_id', p.id).eq('empleado_id', empId); if (dl.error) return window.FIN.aviso(err(dl.error));
      if (l) { const { error } = await sb.from('nom_planilla_lineas').insert({ ...l, planilla_id: p.id }); if (error) return window.FIN.aviso(err(error)); }
      await totales(p.id);
      cargarPlas(p.id);
    }
    // Con las dos áreas en la nómina (o solo una de producción), cada una lleva su encabezado con el total.
    const filaArea = (l, i) => {
      const a = N.areaDe(B, l); if (!lineas.some((y) => N.areaDe(B, y) !== 'ADMINISTRATIVA') || (i && N.areaDe(B, lineas[i - 1]) === a)) return '';
      const ls = lineas.filter((y) => N.areaDe(B, y) === a);
      return `<tr class="dsn-area"><td colspan="19"><i class="ti ${a === 'ADMINISTRATIVA' ? 'ti-building' : a === 'PRODUCCIÓN AVÍCOLA' ? 'ti-feather' : 'ti-plant-2'}" aria-hidden="true"></i> <b>${N.areaTxt(a)}</b> · ${ls.length} empleado${ls.length === 1 ? '' : 's'} · Ingresos ${q(sum(ls.map((y) => y.total_ingresos)))} · Líquido ${q(sum(ls.map((y) => y.liquido)))}</td></tr>`;
    };
    const cfgDet = () => ({ titulo: `Detalle de salarios · nómina ${actual.numero} · ${MES[actual.mes - 1]} ${actual.anio}${actual.quincena ? ` · ${actual.quincena}.ª quincena` : ''}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Detalle de salarios', archivo: `detalle_salarios_${actual.numero}`, horizontal: true, firmas: ['Elaboró', 'Revisó', 'Autorizó'],
      parametros: [`Empresa: ${empresaDe(ctx)}`, `Tipo: ${tipo()?.nombre || ''}`, `Estado: ${actual.estado}`, `Forma de pago: ${actual.forma_pago || '—'}`],
      columnas: [col('Emp.', 'texto', 6), col('Nombre', 'texto', 28), col('Área', 'texto', 15), col('Centro de costo', 'texto', 16), col('Sueldo mes', 'monto', 11), col('Días', 'numero', 6), col('H. extra', 'numero', 7), col('Ordinarios', 'monto', 11), col('Extras', 'monto', 10), col('Bonificación', 'monto', 10), col('Otros ing.', 'monto', 10), col('Total ingresos', 'monto', 12), col('IGSS', 'monto', 9), col('ISR', 'monto', 9), col('Préstamos', 'monto', 10), col('Otros desc.', 'monto', 10), col('Total desc.', 'monto', 10), col('Líquido', 'monto', 12)],
      filas: [...lineas.map((l) => { const e = emp(l.empleado_id); return { valores: [String(e?.codigo ?? ''), nombre(e), N.areaTxt(N.areaDe(B, l)), deptoTxt(B, l.departamento_id), num(e?.salario_base), num(l.dias), num(l.horas_extra), num(l.salario), num(l.monto_horas_extra), num(l.bonificacion), r2(num(l.otros_ingresos) + num(l.prestaciones)), num(l.total_ingresos), num(l.igss_laboral), num(l.isr), num(l.prestamos), num(l.otros_descuentos), num(l.total_descuentos), num(l.liquido)] }; }),
        { valores: [`Total (${lineas.length})`, '', '', '', r2(sum(lineas.map((l) => num(emp(l.empleado_id)?.salario_base)))), '', r2(sum(lineas.map((l) => l.horas_extra))), ...['salario', 'monto_horas_extra', 'bonificacion'].map((k) => r2(sum(lineas.map((l) => l[k])))), r2(sum(lineas.map((l) => num(l.otros_ingresos) + num(l.prestaciones)))), ...['total_ingresos', 'igss_laboral', 'isr', 'prestamos', 'otros_descuentos', 'total_descuentos', 'liquido'].map((k) => r2(sum(lineas.map((l) => l[k]))))], tipo: 'total' }] });
    function recibos() {
      const p = actual, pr = periodo(p);
      imprimir(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Recibos nómina ${p.numero}</title>${ESTILO}</head><body>${lineas.map((l, i) => { const e = emp(l.empleado_id); return `<div class="rec ${i % 2 === 1 && i < lineas.length - 1 ? 'salto' : ''}">
        <h3>${x(empresaDe(ctx))}</h3><h4>Recibo de pago · nómina ${p.numero} · del ${fmt.fechaDia(pr.ini)} al ${fmt.fechaDia(pr.fin)}</h4>
        <table><tr><td><b>Empleado:</b> ${e?.codigo ?? ''} · ${x(nombre(e))}</td><td><b>DPI:</b> ${x(e?.dpi || '—')}</td><td><b>Días:</b> ${num(l.dias)}</td>${N.conArea(B) ? `<td><b>Área:</b> ${N.areaTxt(N.areaDe(B, l))}</td>` : ''}</tr></table>
        <table><thead><tr><th>Ingresos</th><th class="n">Monto</th><th>Descuentos</th><th class="n">Monto</th></tr></thead><tbody>
          <tr><td>${l.detalle?.destajo ? 'Pago a destajo' : 'Salario ordinario'}</td><td class="n">${fmt.monto(l.salario)}</td><td>IGSS laboral</td><td class="n">${fmt.monto(l.igss_laboral)}</td></tr>
          <tr><td>Horas extra (${num(l.horas_extra)})</td><td class="n">${fmt.monto(l.monto_horas_extra)}</td><td>ISR</td><td class="n">${fmt.monto(l.isr)}</td></tr>
          <tr><td>Bonificación incentivo</td><td class="n">${fmt.monto(l.bonificacion)}</td><td>Préstamos</td><td class="n">${fmt.monto(l.prestamos)}</td></tr>
          <tr><td>Otros ingresos</td><td class="n">${fmt.monto(num(l.otros_ingresos) + num(l.prestaciones))}</td><td>Otros descuentos</td><td class="n">${fmt.monto(l.otros_descuentos)}</td></tr>
          <tr class="tot"><td>Total ingresos</td><td class="n">${fmt.monto(l.total_ingresos)}</td><td>Total descuentos</td><td class="n">${fmt.monto(l.total_descuentos)}</td></tr>
          <tr class="tot"><td colspan="3">LÍQUIDO A RECIBIR</td><td class="n">${q(l.liquido)}</td></tr></tbody></table>
        <div class="firma"><div>Recibí conforme</div></div></div>`; }).join('')}</body></html>`);
    }

    const elegirTipo = (id) => { if (id === tipoId) return; tipoId = id; actual = null; return cargarPlas(null); };
    const leerNueva = (fm) => { const el = fm.elements; nueva.anio = Number(el.anio.value) || nueva.anio; nueva.mes = Number(el.mes.value); if (el.quincena) nueva.quincena = Number(el.quincena.value); nueva.fecha_pago = el.fecha_pago.value; nueva.forma_pago = el.forma_pago.value; if (el.clase) nueva.clase = el.clase.value; };
    cont.addEventListener('change', (ev) => {
      const t = ev.target, cm = ctx.cambioOrgLoc(ev); if (cm === 'org' || cm === 'loc') return cargar();
      if (t.name === 'ds_tipo') return elegirTipo(Number(t.value));
      if (t.name === 'ds_nom') { actual = plas.find((p) => p.id === Number(t.value)) || actual; return cargarLineas(); }
      if (t.name === 'hx') return cambiarHoras(Number(t.closest('tr').dataset.emp), Math.max(0, num(t.value)));
    });
    cont.addEventListener('click', async (ev) => {
      const ir = ev.target.closest('[data-ir]'); if (ir && !ir.disabled) { location.hash = `#/${ir.dataset.ir}`; return; }
      const tb = ev.target.closest('[data-tipo]'); if (tb) return elegirTipo(Number(tb.dataset.tipo));
      const bi = ev.target.closest('[data-imp]'), im = bi?.dataset.imp;
      if (im === 'detalle') return exportar(cfgDet(), 'PDF', false);
      if (im === 'excel') return exportar(cfgDet(), 'EXCEL', false);
      if (im === 'recibos') return recibos();
      if (im === 'pagos') { const p = actual; return window.NOM_PAGOS.abrir(ctx, { B, p, lineas, exportar, listo: (b) => { if (p === actual && ctx.pDet.isConnected) { pag = b; pintar(); } } }); }
      if (im === 'firmadas') { const p = actual; return window.NOM_BOLETAS.abrir(ctx, { B, p, lineas, listo: (b) => { if (p === actual && ctx.pDet.isConnected) { bol = b; pintar(); } } }); }
      if (im === 'banco') return acreditacion();
      if (im === 'igss' || im === 'isr') return mensual(bi, im);
      const a = ev.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'nueva') return ventanaNueva();
      if (a === 'generar') { if (!confirm(`¿Recalcular la nómina ${actual.numero}? Se reemplazan sus líneas con las novedades actuales.`)) return; return generar(actual); }
      let motivo = null;
      if (a === 'ANULAR') { motivo = prompt('Motivo de la reversión:'); if (!motivo) return; } else if (!confirm({ APROBAR: '¿Aprobar la nómina?', PAGAR: '¿Registrar el pago? Se descuentan las cuotas de préstamos y se cierran las novedades.' }[a])) return;
      const { error } = await sb.rpc('nom_cambiar_estado_planilla', { p_id: actual.id, p_accion: a, p_motivo: motivo });
      if (error) return window.FIN.aviso(err(error));
      await cargarPlas(actual.id);
      if (a === 'PAGAR') window.NOM_POLIZA.avisar(pol);
    });
    window.NOM_POLIZA.eventos(cont, ctx, () => pol, () => cargarPlas(actual?.id));
    iniciar();
  };

  function encajar(ctx, sel) {
    const w = ctx.pDet.querySelector(sel); if (!w) return;
    if (window.innerWidth <= 1250) { w.style.height = ''; return; }
    w.style.height = `${Math.max(560, Math.floor(window.innerHeight - w.getBoundingClientRect().top - 12))}px`;
    const sobra = document.documentElement.scrollHeight - window.innerHeight;
    if (sobra > 0) w.style.height = `${Math.max(560, w.offsetHeight - sobra)}px`;
  }

  // ===================== 411 Nóminas especiales (temporales) =====================
  window.PANTALLAS['nom-nominas-especiales'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Nóminas especiales', icono: 'ti-calendar-dollar', clase: 'bk-movimientos bm-solo cx-rep af-pant ne2-pant', grupo: 'Nóminas, Planillas y RRHH · Procesos' });
    const { sb } = ctx;
    const h = new Date();
    let B = null, tipos = [], tiposEmp = [], noms = [], actual = null, lineas = [], pol = null;
    const nueva = { tipo: '', descripcion: '', ini: iso(new Date(h.getFullYear(), h.getMonth(), 1)), fin: iso(new Date(h.getFullYear(), h.getMonth() + 1, 0)), pago: iso(h) };
    const carga = { filtro: 'TODOS' };

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-calendar-dollar'); return; }
      try { B = await baseNomina(ctx); } catch (e) { return faltaScript(ctx, e); }
      const [t, te, n] = await Promise.all([sb.from('nom_tipos_planilla').select('*').eq('localidad_id', ctx.sel.loc).order('codigo'), sb.from('nom_tipos_empleado').select('id, codigo, nombre').eq('localidad_id', ctx.sel.loc).order('codigo'), sb.from('nom_nominas_especiales').select('*').eq('localidad_id', ctx.sel.loc).order('numero', { ascending: false })]);
      if (n.error) { ctx.filtros(''); ctx.pDet.innerHTML = `<p class="vacio">${esc(err(n.error))}</p>`; return; }
      tipos = (t.data || []).filter((y) => y.activo !== false && y.clase === 'EXTRAORDINARIA'); tiposEmp = te.data || []; noms = n.data || [];
      if (!tipos.some((y) => String(y.id) === String(nueva.tipo))) nueva.tipo = tipos[0]?.id || '';
      actual = noms.find((y) => y.id === (id ?? actual?.id)) || noms[0] || null;
      ctx.filtros('', '');
      await cargarLineas();
    }
    async function cargarLineas() {
      lineas = actual ? (await sb.from('nom_nomina_especial_lineas').select('*').eq('nomina_id', actual.id)).data || [] : [];
      lineas.sort((a, b) => N.areaDe(B, a).localeCompare(N.areaDe(B, b)) || (emp(a.empleado_id)?.codigo || 0) - (emp(b.empleado_id)?.codigo || 0));
      const de = actual; pol = de ? await window.NOM_POLIZA.leer(ctx, de, true) : null;
      if (de === actual) pintar();
    }
    const emp = (id) => B.empleados.find((e) => e.id === id);
    const tipoDe = (n) => tipos.find((y) => y.id === n?.tipo_planilla_id) || null;
    function calc(l, n = actual) {
      const tp = tipoDe(n), ef = Math.max(0, num(l.dias_laborados) - num(l.inasistencias)), base = num(l.base_salarial);
      const ord = r2(base / 30 * ef), bon = tp?.incluye_bonificacion === false ? 0 : r2(num(l.bono_decreto) / 30 * ef), hx = r2(base / 30 / 8 * 1.5 * num(l.horas_extras));
      const igss = tp?.calcula_igss === false ? 0 : r2((ord + hx) * num(B.par.igss_laboral) / 100);
      return { sueldo_ordinario: ord, valor_bonificacion: bon, valor_horas_extras: hx, igss, liquido: r2(ord + bon + hx - igss - num(l.descuento)) };
    }
    function pintar() {
      const n = actual, est = n?.estado || '', ed = ctx.admin && ['ABIERTA', 'CALCULADA'].includes(est), dis = ed ? '' : 'disabled';
      const tot = (k) => r2(sum(lineas.map((l) => l[k])));
      // Cómo sale el líquido de cada empleado; va en su celda porque la fila tiene campos que se editan.
      const detEsp = (l) => () => { const ef = Math.max(0, num(l.dias_laborados) - num(l.inasistencias)); return detPartes('Líquido recibido', [['Sueldo ordinario', `Q ${fmt.monto(l.base_salarial)} ÷ 30 × ${ef} días`, num(l.sueldo_ordinario)], ['Bonificación decreto', `Q ${fmt.monto(l.bono_decreto)} ÷ 30 × ${ef} días`, num(l.valor_bonificacion)], ['Horas extra', `${num(l.horas_extras)} horas`, num(l.valor_horas_extras)], ['(−) IGSS laboral', '', -num(l.igss)], ['(−) Descuento', '', -num(l.descuento)]], { sub: nombre(emp(l.empleado_id)) })(); };
      const cel = (l, k, step = '0.01') => (ed ? `<input type="number" step="${step}" min="0" data-k="${k}" value="${num(l[k])}">` : fmt.monto(l[k]));
      ctx.pDet.innerHTML = `<div class="ne2-wrap">
        <div class="ne2-cab"><b class="ne2-titulo">SALARIOS NÓMINAS ESPECIALES</b>${n ? `<span class="lp-estado ${ESTCLS[est] || ''}">${x(est)}</span>` : ''}</div>
        <div class="ne2-top">
          <section class="lp-sec ne2-noms"><div class="lp-banda">Nóminas</div>
            <div class="lp-scroll"><table class="tabla-datos lv-t"><thead><tr><th>Tipo nómina</th><th>Nómina</th><th>Descripción</th><th>Fecha inicio</th><th>Fecha final</th><th>Fecha pago</th><th class="num">Líquido</th><th>Estado</th></tr></thead><tbody>
              ${noms.map((y) => `<tr data-nom="${y.id}" class="ds-clic ${y.id === n?.id ? 'sel' : ''} ${y.estado === 'ANULADA' ? 'lp-cero' : ''}"><td>${x(tipoDe(y)?.nombre || '—')}</td><td>${y.numero}</td><td>${x(y.descripcion || '')}</td><td>${fmt.fechaDia(y.fecha_inicio)}</td><td>${fmt.fechaDia(y.fecha_final)}</td><td>${fmt.fechaDia(y.fecha_pago)}</td><td class="num">${fmt.monto(y.total_liquido)}</td><td><span class="lp-estado ${ESTCLS[y.estado] || ''}">${x(y.estado)}</span></td></tr>`).join('') || '<tr><td colspan="8" class="vacio">Sin nóminas especiales.</td></tr>'}
            </tbody></table></div>
            ${ctx.admin ? `<form class="ds-nueva ne2-nueva" novalidate><b>Nueva</b>
              <label class="campo"><span>Tipo de nómina</span><select name="tipo">${tipos.map((y) => `<option value="${y.id}" ${String(nueva.tipo) === String(y.id) ? 'selected' : ''}>${y.codigo} · ${x(y.nombre)}</option>`).join('') || '<option value="">(crea un tipo EXTRAORDINARIA)</option>'}</select></label>
              <label class="campo ne2-desc"><span>Descripción</span><input name="descripcion" value="${x(nueva.descripcion)}" placeholder="PERSONAL TEMPORAL…"></label>
              <label class="campo"><span>Fecha inicio</span><input type="date" name="ini" value="${nueva.ini}"></label>
              <label class="campo"><span>Fecha final</span><input type="date" name="fin" value="${nueva.fin}"></label>
              <label class="campo"><span>Fecha pago</span><input type="date" name="pago" value="${nueva.pago}"></label>
              <button type="button" class="boton primario-sm" data-accion="nueva"><i class="ti ti-plus" aria-hidden="true"></i> Crear</button></form>` : ''}
          </section>
          <aside class="ds-ops ne2-ops">
            <div class="ds-caja">
              ${ed ? `<label class="campo"><span>Cargar</span><select name="filtro"><option value="TODOS">Todos los empleados activos</option>${tiposEmp.map((y) => `<option value="T${y.id}" ${carga.filtro === `T${y.id}` ? 'selected' : ''}>Tipo: ${x(y.nombre)}</option>`).join('')}${B.deptos.filter((d) => d.activo !== false).map((d) => `<option value="D${d.id}" ${carga.filtro === `D${d.id}` ? 'selected' : ''}>Unidad: ${x(d.nombre)}</option>`).join('')}</select></label>
                <button type="button" class="boton" data-accion="cargar">Cargar empleados</button>
                <button type="button" class="boton primario-sm" data-accion="calcular" ${lineas.length ? '' : 'disabled'}>Cálculo salario</button>` : ''}
              ${ctx.admin && est === 'CALCULADA' ? '<button type="button" class="boton primario-sm" data-accion="APROBADA">Aprobar</button>' : ''}
              ${ctx.admin && est === 'APROBADA' ? '<button type="button" class="boton primario-sm" data-accion="PAGADA">Registrar pago</button>' : ''}
              ${ctx.admin && ['ABIERTA', 'CALCULADA', 'APROBADA'].includes(est) ? '<button type="button" class="boton ds-rojo" data-accion="ANULADA">Anular</button>' : ''}
            </div>
            ${window.NOM_POLIZA.caja(ctx, pol)}
          </aside>
        </div>
        <section class="lp-sec ne2-lineas"><div class="lp-banda">Empleados${n ? ` · nómina ${n.numero} · del ${fmt.fechaDia(n.fecha_inicio)} al ${fmt.fechaDia(n.fecha_final)} (${diasEntre(n.fecha_inicio, n.fecha_final)} días)` : ''}</div>
          <div class="lp-scroll"><table class="tabla-datos lv-t ne2-t"><thead><tr><th>Empleado</th><th>Nombre del empleado</th><th>Centro de costo</th><th class="num">Base salarial</th><th class="num">Bono decreto</th><th class="num">Días laborados</th><th class="num">Inasistencias</th><th class="num">Horas extras</th><th class="num">Descuento</th><th class="num">Valor horas extras</th><th class="num">Valor bonificación</th><th class="num">Sueldo ordinario</th><th class="num">IGSS</th><th class="num">Líquido recibido</th><th>Número cheque</th>${ed ? '<th></th>' : ''}</tr></thead><tbody>
            ${lineas.map((l) => { const e = emp(l.empleado_id); return `<tr data-lin="${l.id}"><td>${e?.codigo ?? ''}</td><td>${x(nombre(e))}</td><td>${x(deptoTxt(B, l.departamento_id))}</td><td class="num">${cel(l, 'base_salarial')}</td><td class="num">${cel(l, 'bono_decreto')}</td><td class="num">${cel(l, 'dias_laborados', '0.5')}</td><td class="num">${cel(l, 'inasistencias', '0.5')}</td><td class="num">${cel(l, 'horas_extras', '0.5')}</td><td class="num">${cel(l, 'descuento')}</td>
              <td class="num">${fmt.monto(l.valor_horas_extras)}</td><td class="num">${fmt.monto(l.valor_bonificacion)}</td><td class="num">${fmt.monto(l.sueldo_ordinario)}</td><td class="num">${fmt.monto(l.igss)}</td><td class="num ne2-liq"${window.DETALLE.attr(detEsp(l))}><b>${fmt.monto(l.liquido)}</b></td><td>${ctx.admin && est !== 'PAGADA' && est !== 'ANULADA' ? `<input data-k="numero_cheque" value="${x(l.numero_cheque || '')}">` : x(l.numero_cheque || '')}</td>${ed ? '<td><button type="button" class="boton-icono" data-accion="quitar" title="Quitar de la nómina" aria-label="Quitar"><i class="ti ti-x" aria-hidden="true"></i></button></td>' : ''}</tr>`; }).join('') || `<tr><td colspan="16" class="vacio">${n ? 'Presiona «Cargar empleados».' : 'Crea o elige una nómina especial.'}</td></tr>`}
          </tbody>${lineas.length ? `<tfoot><tr${window.DETALLE.attr(detEmpleados(B, `Nómina especial ${n.numero}`, lineas, [dm('Sueldo ordinario', 'sueldo_ordinario'), dm('Bonificación', 'valor_bonificacion'), dm('Horas extra', 'valor_horas_extras'), dm('IGSS', 'igss'), dm('Descuento', 'descuento'), dm('Líquido', 'liquido')], { det: detEsp }))}><td colspan="3">Totales (${lineas.length})</td><td class="num">${fmt.monto(tot('base_salarial'))}</td><td class="num">${fmt.monto(tot('bono_decreto'))}</td><td class="num">${fmt.monto(tot('dias_laborados'))}</td><td class="num">${fmt.monto(tot('inasistencias'))}</td><td class="num">${fmt.monto(tot('horas_extras'))}</td><td class="num">${fmt.monto(tot('descuento'))}</td><td class="num">${fmt.monto(tot('valor_horas_extras'))}</td><td class="num">${fmt.monto(tot('valor_bonificacion'))}</td><td class="num">${fmt.monto(tot('sueldo_ordinario'))}</td><td class="num">${fmt.monto(tot('igss'))}</td><td class="num ne2-liq">${fmt.monto(tot('liquido'))}</td><td colspan="${ed ? 2 : 1}"></td></tr></tfoot>` : ''}</table></div>
        </section>
        ${n ? `<div class="ne2-pie">
          <label class="campo"><span>Cta. bancaria</span><input name="cuenta_bancaria" value="${x(n.cuenta_bancaria || '')}" ${ctx.admin && est !== 'ANULADA' ? '' : 'disabled'}></label>
          <label class="campo"><span>Transacción</span><input name="transaccion" value="${x(n.transaccion || '')}" ${ctx.admin && est !== 'ANULADA' ? '' : 'disabled'}></label>
          <button type="button" class="boton ne2-imp" data-imp="cheques"><i class="ti ti-file-dollar" aria-hidden="true"></i> Cheques individuales</button>
          <label class="campo ne2-benef"><span>Beneficiario</span><input name="beneficiario" value="${x(n.beneficiario || '')}" ${ctx.admin && est !== 'ANULADA' ? '' : 'disabled'}></label>
          <label class="campo"><span>Cheque general</span><input name="cheque_general" value="${x(n.cheque_general || '')}" ${ctx.admin && est !== 'ANULADA' ? '' : 'disabled'}></label>
          <button type="button" class="boton ne2-imp" data-imp="general"><i class="ti ti-receipt" aria-hidden="true"></i> Cheque general</button>
          <button type="button" class="boton ne2-imp" data-imp="nomina"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> Nómina</button>
          <button type="button" class="boton ne2-imp" data-imp="recibos"><i class="ti ti-receipt-2" aria-hidden="true"></i> Recibo pago</button>
          <button type="button" class="boton ds-naranja" data-imp="banco"><i class="ti ti-building-bank" aria-hidden="true"></i> Archivo banco</button>
        </div>` : ''}
      </div>`;
      encajar(ctx, '.ne2-wrap');
    }
    async function nuevaNomina() {
      if (!nueva.tipo) return window.FIN.aviso('Crea primero un tipo de planilla de clase EXTRAORDINARIA en Catálogos › Tipos de planilla');
      if (!nueva.ini || !nueva.fin || nueva.fin < nueva.ini) return window.FIN.aviso('Revisa las fechas de inicio y final');
      const r = await sb.from('nom_nominas_especiales').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, tipo_planilla_id: Number(nueva.tipo), descripcion: nueva.descripcion.trim().toUpperCase() || null, fecha_inicio: nueva.ini, fecha_final: nueva.fin, fecha_pago: nueva.pago || nueva.fin, estado: 'ABIERTA' }).select('id').single();
      if (r.error) return window.FIN.aviso(err(r.error));
      nueva.descripcion = '';
      cargar(r.data.id);
    }
    async function cargarEmpleados() {
      const n = actual, dPer = Math.min(30, diasEntre(n.fecha_inicio, n.fecha_final));
      const ya = new Set(lineas.map((l) => l.empleado_id));
      const f = carga.filtro;
      const lista = B.empleados.filter((e) => e.estado === 'ACTIVO' && !ya.has(e.id) && (f === 'TODOS' || (f[0] === 'T' && String(e.tipo_empleado_id) === f.slice(1)) || (f[0] === 'D' && String(e.departamento_id) === f.slice(1))));
      if (!lista.length) return window.FIN.aviso('No hay empleados nuevos que cargar con ese filtro');
      const ls = lista.map((e) => { const l = { organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, nomina_id: n.id, empleado_id: e.id, departamento_id: e.departamento_id, base_salarial: num(e.salario_base), bono_decreto: num(e.bonificacion), dias_laborados: Math.min(dPer, diasEntre(e.fecha_ingreso > n.fecha_inicio ? e.fecha_ingreso : n.fecha_inicio, n.fecha_final)), inasistencias: 0, horas_extras: 0, descuento: 0 }; return { ...l, ...calc(l) }; });
      const { error } = await sb.from('nom_nomina_especial_lineas').insert(ls);
      if (error) return window.FIN.aviso(err(error));
      window.FIN.aviso(`${ls.length} empleado(s) cargado(s)`);
      cargar(n.id);
    }
    async function calcularTodo() {
      for (const l of lineas) { const { error } = await sb.from('nom_nomina_especial_lineas').update(calc(l)).eq('id', l.id); if (error) return window.FIN.aviso(err(error)); }
      const { error } = await sb.from('nom_nominas_especiales').update({ estado: 'CALCULADA', total_liquido: r2(sum(lineas.map((l) => calc(l).liquido))), empleados: lineas.length }).eq('id', actual.id);
      if (error) return window.FIN.aviso(err(error));
      window.FIN.aviso('Salarios calculados');
      cargar(actual.id);
    }
    async function editar(lid, k, v) {
      const l = lineas.find((y) => y.id === lid); if (!l) return;
      const d = k === 'numero_cheque' ? { numero_cheque: v.trim().toUpperCase() || null } : (() => { const y = { ...l, [k]: Math.max(0, num(v)) }; if (y.inasistencias > y.dias_laborados) y.inasistencias = y.dias_laborados; return { [k]: y[k], inasistencias: y.inasistencias, ...calc(y) }; })();
      const { error } = await sb.from('nom_nomina_especial_lineas').update(d).eq('id', lid);
      if (error) return window.FIN.aviso(err(error));
      Object.assign(l, d);
      if (k !== 'numero_cheque' && actual.estado === 'CALCULADA') await sb.from('nom_nominas_especiales').update({ estado: 'ABIERTA' }).eq('id', actual.id).then(() => { actual.estado = 'ABIERTA'; });
      pintar();
    }
    const cab = () => [`Empresa: ${empresaDe(ctx)}`, `Nómina especial ${actual.numero}${actual.descripcion ? ` · ${actual.descripcion}` : ''}`, `Del ${fmt.fechaDia(actual.fecha_inicio)} al ${fmt.fechaDia(actual.fecha_final)} · pago ${fmt.fechaDia(actual.fecha_pago)}`, `Estado: ${actual.estado}`];
    const cfgNom = () => ({ titulo: `Nómina especial ${actual.numero}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Nómina especial', archivo: `nomina_especial_${actual.numero}`, horizontal: true, parametros: cab(), firmas: ['Elaboró', 'Revisó', 'Autorizó'],
      columnas: [col('Emp.', 'texto', 6), col('Nombre', 'texto', 28), col('Centro de costo', 'texto', 16), col('Base', 'monto', 10), col('Bono', 'monto', 9), col('Días', 'numero', 6), col('Inasist.', 'numero', 7), col('H. extra', 'numero', 7), col('Ordinario', 'monto', 11), col('Valor extras', 'monto', 10), col('Bonificación', 'monto', 10), col('IGSS', 'monto', 9), col('Descuento', 'monto', 10), col('Líquido', 'monto', 12), col('Cheque', 'texto', 10)],
      filas: [...lineas.map((l) => { const e = emp(l.empleado_id); return { valores: [String(e?.codigo ?? ''), nombre(e), deptoTxt(B, l.departamento_id), num(l.base_salarial), num(l.bono_decreto), num(l.dias_laborados), num(l.inasistencias), num(l.horas_extras), num(l.sueldo_ordinario), num(l.valor_horas_extras), num(l.valor_bonificacion), num(l.igss), num(l.descuento), num(l.liquido), l.numero_cheque || ''] }; }),
        { valores: [`Total (${lineas.length})`, '', '', '', '', '', '', '', ...['sueldo_ordinario', 'valor_horas_extras', 'valor_bonificacion', 'igss', 'descuento', 'liquido'].map((k) => r2(sum(lineas.map((l) => l[k])))), ''], tipo: 'total' }] });
    const cfgBanco = () => ({ titulo: `Archivo para el banco · nómina especial ${actual.numero}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Banco', archivo: `banco_nomina_especial_${actual.numero}`, parametros: [...cab(), `Cuenta de la empresa: ${actual.cuenta_bancaria || '—'}`],
      columnas: [col('Cuenta', 'texto', 18), col('Banco', 'texto', 16), col('Nombre', 'texto', 34), col('DPI', 'texto', 15), col('Monto', 'monto', 13)],
      filas: lineas.filter((l) => num(l.liquido) > 0).map((l) => { const e = emp(l.empleado_id); return { valores: [e?.cuenta_bancaria || '', e?.banco || '', nombre(e), e?.dpi || '', num(l.liquido)] }; }) });
    function recibos() {
      const n = actual;
      imprimir(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Recibos nómina especial ${n.numero}</title>${ESTILO}</head><body>${lineas.map((l, i) => { const e = emp(l.empleado_id); return `<div class="rec ${i % 2 === 1 && i < lineas.length - 1 ? 'salto' : ''}">
        <h3>${x(empresaDe(ctx))}</h3><h4>Recibo de pago · nómina especial ${n.numero}${n.descripcion ? ` · ${x(n.descripcion)}` : ''} · del ${fmt.fechaDia(n.fecha_inicio)} al ${fmt.fechaDia(n.fecha_final)}</h4>
        <table><tr><td><b>Empleado:</b> ${e?.codigo ?? ''} · ${x(nombre(e))}</td><td><b>Días:</b> ${num(l.dias_laborados)} · <b>Inasistencias:</b> ${num(l.inasistencias)}</td><td><b>Cheque:</b> ${x(l.numero_cheque || '—')}</td></tr></table>
        <table><thead><tr><th>Ingresos</th><th class="n">Monto</th><th>Descuentos</th><th class="n">Monto</th></tr></thead><tbody>
          <tr><td>Sueldo ordinario</td><td class="n">${fmt.monto(l.sueldo_ordinario)}</td><td>IGSS laboral</td><td class="n">${fmt.monto(l.igss)}</td></tr>
          <tr><td>Horas extra (${num(l.horas_extras)})</td><td class="n">${fmt.monto(l.valor_horas_extras)}</td><td>Descuento</td><td class="n">${fmt.monto(l.descuento)}</td></tr>
          <tr><td>Bonificación decreto</td><td class="n">${fmt.monto(l.valor_bonificacion)}</td><td></td><td></td></tr>
          <tr class="tot"><td colspan="3">LÍQUIDO RECIBIDO</td><td class="n">${q(l.liquido)}</td></tr></tbody></table>
        <div class="firma"><div>Recibí conforme</div></div></div>`; }).join('')}</body></html>`);
    }
    function cheques(general) {
      const n = actual;
      const filas = general ? [{ benef: n.beneficiario || empresaDe(ctx), monto: r2(sum(lineas.map((l) => l.liquido))), num: n.cheque_general || '', concepto: `PAGO NÓMINA ESPECIAL ${n.numero}${n.descripcion ? ` · ${n.descripcion}` : ''}` }]
        : lineas.filter((l) => num(l.liquido) > 0).map((l) => ({ benef: nombre(emp(l.empleado_id)), monto: num(l.liquido), num: l.numero_cheque || '', concepto: `PAGO NÓMINA ESPECIAL ${n.numero} DEL ${fmt.fechaDia(n.fecha_inicio)} AL ${fmt.fechaDia(n.fecha_final)}` }));
      imprimir(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Cheques nómina especial ${n.numero}</title>${ESTILO}</head><body>${filas.map((c, i) => `<div class="rec ${i % 3 === 2 && i < filas.length - 1 ? 'salto' : ''}">
        <h3>${x(empresaDe(ctx))} · voucher de cheque ${x(c.num || '(sin número)')}</h3>
        <table><tr><td><b>Fecha:</b> ${fmt.fechaDia(n.fecha_pago)}</td><td><b>Cuenta:</b> ${x(n.cuenta_bancaria || '—')}</td><td class="n"><b>${q(c.monto)}</b></td></tr>
          <tr><td colspan="3"><b>Páguese a la orden de:</b> ${x(c.benef)}</td></tr><tr><td colspan="3"><b>Concepto:</b> ${x(c.concepto)}</td></tr></table>
        <div class="firma"><div>Recibí conforme</div></div></div>`).join('') || '<p>No hay cheques.</p>'}</body></html>`);
    }

    cont.addEventListener('change', async (ev) => {
      const t = ev.target, cm = ctx.cambioOrgLoc(ev); if (cm === 'org' || cm === 'loc') return cargar();
      if (t.closest('.ne2-nueva')) { nueva[t.name] = t.value; return; }
      if (t.name === 'filtro') { carga.filtro = t.value; return; }
      if (['cuenta_bancaria', 'transaccion', 'beneficiario', 'cheque_general'].includes(t.name)) { const v = t.value.trim().toUpperCase() || null; const { error } = await sb.from('nom_nominas_especiales').update({ [t.name]: v }).eq('id', actual.id); if (error) return window.FIN.aviso(err(error)); actual[t.name] = v; return; }
      const tr = t.closest('tr[data-lin]'); if (tr && t.dataset.k) return editar(Number(tr.dataset.lin), t.dataset.k, t.value);
    });
    cont.addEventListener('click', async (ev) => {
      const tr = ev.target.closest('tr[data-nom]'); if (tr) { actual = noms.find((y) => y.id === Number(tr.dataset.nom)); return cargarLineas(); }
      const im = ev.target.closest('[data-imp]')?.dataset.imp;
      if (im && !lineas.length) return window.FIN.aviso('La nómina no tiene empleados');
      if (im === 'nomina') return exportar(cfgNom(), 'PDF', false);
      if (im === 'banco') return exportar(cfgBanco(), 'EXCEL', false);
      if (im === 'recibos') return recibos();
      if (im === 'cheques') return cheques(false);
      if (im === 'general') return cheques(true);
      const a = ev.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'nueva') return nuevaNomina();
      if (a === 'cargar') return cargarEmpleados();
      if (a === 'calcular') return calcularTodo();
      if (a === 'quitar') { const lid = Number(ev.target.closest('tr').dataset.lin); if (!confirm('¿Quitar al empleado de la nómina?')) return; const { error } = await sb.from('nom_nomina_especial_lineas').delete().eq('id', lid); if (error) return window.FIN.aviso(err(error)); return cargar(actual.id); }
      if (['APROBADA', 'PAGADA', 'ANULADA'].includes(a)) {
        let extra = {};
        if (a === 'ANULADA') { const m = prompt('Motivo de la anulación:'); if (!m) return; extra = { motivo_anulacion: m.trim().toUpperCase() }; }
        else if (!confirm(a === 'APROBADA' ? '¿Aprobar la nómina especial?' : `¿Registrar el pago de ${q(sum(lineas.map((l) => l.liquido)))}?`)) return;
        const { error } = await sb.from('nom_nominas_especiales').update({ estado: a, ...extra }).eq('id', actual.id);
        if (error) return window.FIN.aviso(err(error));
        await cargar(actual.id);
        if (a === 'PAGADA') window.NOM_POLIZA.avisar(pol);
      }
    });
    window.NOM_POLIZA.eventos(cont, ctx, () => pol, () => cargar(actual?.id));
    iniciar();
  };
})();
