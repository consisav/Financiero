// Nóminas, Planillas y RRHH › Procesos (menú 400 del sistema anterior), fase 2:
//   416 Liquidación de vacaciones (script 412): por empleado, la salida, los días hábiles, el retorno (sin fines de
//     semana ni asuetos), el período laboral y el pago con el promedio de salarios ordinario, extraordinario y
//     bonificación de los últimos 3 meses o del último año (art. 134), IGSS, anticipo, préstamos y otras deducciones.
//     Calcular, reversar cálculos, registrar y reversar el pago, hoja de pago y detalle de salarios.
//   418 Liquidación por persona: la liquidación laboral de un empleado como planilla tipo LIQUIDACIÓN con el detalle
//     de operaciones (salario pendiente, bonificación, indemnización, aguinaldo, Bono 14, vacaciones, otros ingresos,
//     IGSS, préstamos y otros descuentos), cada una con su período, días, promedio y valor; detalle de los salarios de
//     cada prestación, aprobar, pagar (el empleado queda de baja), póliza, hoja de pago y constancia de ex-empleado.
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  const N = window.NOM;
  const { MES, num, r2, q, sum, col, kpi, exportar, empresaDe, nombre, baseNomina, deptoTxt, leerTodo, faltaScript, maxF, minF, dm, detLista, detPartes, detMeses, detPrestamos } = N;
  window.PANTALLAS = window.PANTALLAS || {};
  const err = (e) => (/nom_vacaciones.*(estado|liquido|promedio|fecha_retorno)|column .*(fecha_retorno|promedio_ordinario|liquido)/.test(e?.message || '') ? 'Falta ejecutar en Supabase el script 412_nominas_liquidacion_vacaciones.sql.' : window.UI.traducirError(e));
  const iso = (d) => d.toLocaleDateString('en-CA');
  const fecha = (s) => new Date(`${s}T12:00:00`);
  const sumaDias = (s, n) => { const d = fecha(s); d.setDate(d.getDate() + n); return iso(d); };
  const sumaMeses = (s, n) => { const d = fecha(s); d.setMonth(d.getMonth() + n); return iso(d); };
  const diasEntre = (a, b) => (!a || !b || a > b ? 0 : Math.round((fecha(b) - fecha(a)) / 864e5) + 1);
  const finMes = (a, m) => iso(new Date(a, m, 0));
  const x = (s) => esc(String(s ?? ''));
  const M = (n) => MES[n - 1].toUpperCase();

  // Meses [desde, hasta] de un empleado: salario, horas extra y bonificación de las planillas ordinarias no anuladas;
  // el mes sin planilla se estima con el salario base proporcional a los días laborados.
  async function historial(sb, loc, e, desde, hasta) {
    const meses = [];
    if (!desde || !hasta || desde > hasta) return meses;
    let a = Number(desde.slice(0, 4)), m = Number(desde.slice(5, 7));
    const aF = Number(hasta.slice(0, 4)), mF = Number(hasta.slice(5, 7));
    while (a < aF || (a === aF && m <= mF)) { meses.push({ anio: a, mes: m }); m++; if (m > 12) { m = 1; a++; } }
    const pr = await sb.from('nom_planillas').select('id, anio, mes').eq('localidad_id', loc).eq('tipo', 'ORDINARIA').gte('anio', Number(desde.slice(0, 4))).lte('anio', aF).neq('estado', 'ANULADA');
    const ps = (pr.data || []).filter((p) => meses.some((k) => k.anio === p.anio && k.mes === p.mes));
    const ls = ps.length ? await leerTodo(() => sb.from('nom_planilla_lineas').select('planilla_id, salario, monto_horas_extra, bonificacion, dias').eq('empleado_id', e.id).in('planilla_id', ps.map((p) => p.id))) : [];
    const hist = ls.map((l) => ({ ...ps.find((p) => p.id === l.planilla_id), salario: l.salario, dias: l.dias }));
    return meses.map((k) => {
      const ini = maxF(`${k.anio}-${String(k.mes).padStart(2, '0')}-01`, maxF(desde, e.fecha_ingreso || desde)), fin = minF(finMes(k.anio, k.mes), minF(hasta, e.fecha_baja || hasta));
      const d = diasEntre(ini, fin), dm = diasEntre(`${k.anio}-${String(k.mes).padStart(2, '0')}-01`, finMes(k.anio, k.mes));
      const ids = ps.filter((p) => p.anio === k.anio && p.mes === k.mes).map((p) => p.id), mis = ls.filter((l) => ids.includes(l.planilla_id));
      if (mis.length) return { ...k, dias: d, salario: r2(sum(mis.map((l) => l.salario))), extra: r2(sum(mis.map((l) => l.monto_horas_extra))), bonificacion: r2(sum(mis.map((l) => l.bonificacion))), origen: 'PLANILLA' };
      if (!d) return { ...k, dias: 0, salario: 0, extra: 0, bonificacion: 0, origen: '' };
      return { ...k, dias: d, salario: r2(window.NOM.salarioMes(e, k.anio, k.mes, hist) * d / dm), extra: 0, bonificacion: r2(num(e.bonificacion) * d / dm), origen: 'ESTIMADO' };
    });
  }
  const promedio = (ms, k) => { const c = ms.filter((m) => m.dias > 0); return c.length ? r2(sum(c.map((m) => m[k])) / c.length) : 0; };
  const tablaMeses = (ms) => `<table class="tabla-datos lv-t"><thead><tr><th>Año</th><th>Mes</th><th class="num">Días</th><th class="num">Ordinario</th><th class="num">Extraordinario</th><th class="num">Bonificación</th><th>Origen</th></tr></thead><tbody>
    ${ms.map((m) => `<tr class="${m.dias ? '' : 'lp-cero'}"><td>${m.anio}</td><td>${M(m.mes)}</td><td class="num">${m.dias}</td><td class="num">${fmt.monto(m.salario)}</td><td class="num">${fmt.monto(m.extra)}</td><td class="num">${fmt.monto(m.bonificacion)}</td><td>${m.origen ? `<span class="lp-or lp-or-${m.origen.toLowerCase()}">${m.origen === 'PLANILLA' ? 'Planilla' : 'Estimado'}</span>` : ''}</td></tr>`).join('') || '<tr><td colspan="7" class="vacio">Sin meses.</td></tr>'}
    </tbody>${ms.length ? `<tfoot><tr><td colspan="2">Totales</td><td class="num">${sum(ms.map((m) => m.dias))}</td><td class="num">${fmt.monto(sum(ms.map((m) => m.salario)))}</td><td class="num">${fmt.monto(sum(ms.map((m) => m.extra)))}</td><td class="num">${fmt.monto(sum(ms.map((m) => m.bonificacion)))}</td><td></td></tr></tfoot>` : ''}</table>`;
  function imprimir(html) { const { v, imprimirYa } = window.FIN_IMPRESION(); v.document.open(); v.document.write(html); v.document.close(); setTimeout(imprimirYa, 300); }
  const ESTILO = `<style>@page { size: letter; margin: 15mm 17mm; } body { font: 12px/1.45 Arial, sans-serif; color: #111; } h1 { font-size: 16px; text-align: center; margin: 0 0 2px; } h2 { font-size: 13px; text-align: center; margin: 0 0 12px; font-weight: normal; }
    table { width: 100%; border-collapse: collapse; margin: 8px 0; } th, td { border: 1px solid #999; padding: 3px 6px; } th { background: #eef2f7; font-size: 11px; } .n { text-align: right; } .d td { border: 0; padding: 2px 0; } .tot td { font-weight: bold; background: #f6f7f9; }
    .txt { margin: 12px 0; text-align: justify; } .firmas { display: flex; justify-content: space-around; margin-top: 56px; } .firmas div { width: 40%; border-top: 1px solid #111; text-align: center; padding-top: 4px; }</style>`;

  // ===================== 416 Liquidación de vacaciones =====================
  window.PANTALLAS['nom-liq-vacaciones'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Liquidación de vacaciones', icono: 'ti-beach', clase: 'bk-movimientos bm-solo cx-rep af-pant lv-pant', grupo: 'Nóminas, Planillas y RRHH · Procesos' });
    const { sb } = ctx;
    const f = { empleado: '', reg: 'NUEVA' };
    let B = null, tipos = [], asuetos = new Set(), regs = [], prest = [], R = null, form = null, P = null;
    // Póliza del pago (script 727): se genera al registrarlo y se anula al reversarlo.
    async function poliza() {
      const v = reg(); if (!v || !['CALCULADA', 'PAGADA'].includes(v.estado)) { P = null; return; }
      const S = await window.NOM_POLIZA.leer(ctx, v, 'VAC'); if (reg() === v) { P = S; pintarPol(); }
    }
    function pintarPol() { const c = ctx.pDet.querySelector('.lv-pol'); if (c) { c.innerHTML = P && P.p === reg() ? window.NOM_POLIZA.linea(ctx, P) : ''; c.hidden = !c.innerHTML; } }
    window.NOM_POLIZA.eventos(cont, ctx, () => P, () => cargarRegs(f.reg));

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-beach'); return; }
      try { B = await baseNomina(ctx); } catch (e) { return faltaScript(ctx, e); }
      const [t, a, p] = await Promise.all([sb.from('nom_tipos_empleado').select('id, codigo, nombre').eq('localidad_id', ctx.sel.loc), sb.from('nom_asuetos').select('fecha, localidad_id, activo'), sb.from('nom_prestamos').select('*').eq('localidad_id', ctx.sel.loc).eq('estado', 'ACTIVO')]);
      tipos = t.data || []; prest = p.data || [];
      asuetos = new Set((a.data || []).filter((x) => x.activo !== false && (!x.localidad_id || x.localidad_id === ctx.sel.loc)).map((x) => x.fecha));
      const act = B.empleados.filter((e) => e.estado !== 'BAJA');
      if (!act.some((e) => String(e.id) === String(f.empleado))) f.empleado = act[0]?.id || '';
      await cargarRegs();
    }
    async function cargarRegs(id) {
      const r = f.empleado ? await sb.from('nom_vacaciones').select('*').eq('empleado_id', f.empleado).order('desde', { ascending: false }) : { data: [] };
      if (r.error) { ctx.pDet.innerHTML = `<p class="vacio">${esc(err(r.error))}</p>`; return; }
      regs = r.data || [];
      if (id) f.reg = String(id); else if (f.reg !== 'NUEVA' && !regs.some((v) => String(v.id) === f.reg)) f.reg = 'NUEVA';
      ctx.filtros(`<label class="campo lv-emp"><span>Empleado</span><select name="empleado">${B.empleados.filter((e) => e.estado !== 'BAJA').map((e) => `<option value="${e.id}" ${String(f.empleado) === String(e.id) ? 'selected' : ''}>${e.codigo} · ${esc(nombre(e))}</option>`).join('') || '<option value="">Sin empleados</option>'}</select></label>
        <label class="campo"><span>Vacaciones registradas</span><select name="reg"><option value="NUEVA">Nueva liquidación</option>${regs.map((v) => `<option value="${v.id}" ${f.reg === String(v.id) ? 'selected' : ''}>${fmt.fechaDia(v.desde)} · ${num(v.dias)} día(s) · ${v.estado || 'REGISTRADA'}</option>`).join('')}</select></label>`, '');
      iniciarForm(); await recalcular();
    }
    const emp = () => B.empleados.find((e) => String(e.id) === String(f.empleado));
    const reg = () => regs.find((v) => String(v.id) === f.reg) || null;
    const habil = (s) => { const d = fecha(s).getDay(); return d !== 0 && d !== 6 && !asuetos.has(s); };
    // Hasta: el último día hábil de las vacaciones; retorno: el siguiente día hábil.
    function rango(salida, n) {
      let d = salida, c = 0, hasta = salida;
      for (let i = 0; i < 400 && c < n; i++) { if (habil(d)) { c++; hasta = d; } d = sumaDias(d, 1); }
      let ret = sumaDias(hasta, 1); for (let i = 0; i < 30 && !habil(ret); i++) ret = sumaDias(ret, 1);
      return { hasta, retorno: ret };
    }
    function periodoLaboral(e, salida) {
      if (!e?.fecha_ingreso) return { ini: '', fin: '' };
      let ini = e.fecha_ingreso, k = 0;
      while (sumaMeses(e.fecha_ingreso, 12 * (k + 1)) <= salida && k < 80) k++;
      if (k === 0) return { ini, fin: sumaDias(sumaMeses(ini, 12), -1) };
      ini = sumaMeses(e.fecha_ingreso, 12 * (k - 1));
      return { ini, fin: sumaDias(sumaMeses(ini, 12), -1) };
    }
    function iniciarForm() {
      const e = emp(), v = reg();
      if (v) form = { salida: v.desde, habiles: num(v.dias) || num(e?.dias_vacaciones) || 15, anio: v.anio_vacacional || v.periodo || '', descripcion: v.descripcion || '', observaciones: v.observaciones || '', base: v.base_promedio || 'TRIMESTRE', dias_pagados: num(v.dias_pagados) || null, igss_anticipo: num(v.igss_anticipo), prestamos: num(v.prestamos), otras: num(v.otras_deducciones), fecha_pago: v.fecha_pago || fmt.hoy(), cheque: v.cheque || '' };
      else { const pl = periodoLaboral(e, fmt.hoy()); form = { salida: fmt.hoy(), habiles: num(e?.dias_vacaciones) || 15, anio: pl.ini ? `${pl.ini.slice(0, 4)}-${pl.fin.slice(0, 4)}` : '', descripcion: '', observaciones: '', base: 'TRIMESTRE', dias_pagados: null, igss_anticipo: 0, prestamos: 0, otras: 0, fecha_pago: fmt.hoy(), cheque: '' }; }
    }
    async function recalcular() {
      const e = emp(); if (!e) { R = null; return pintar(); }
      const { hasta, retorno } = rango(form.salida, form.habiles);
      const ref = `${form.salida.slice(0, 7)}-01`, n = form.base === 'ANIO' ? 12 : 3;
      const ms = await historial(sb, ctx.sel.loc, e, sumaMeses(ref, -n), sumaDias(ref, -1));
      const po = promedio(ms, 'salario'), pe = promedio(ms, 'extra'), pb = promedio(ms, 'bonificacion');
      const dp = form.dias_pagados ?? form.habiles;
      const po_ = r2(po / 30 * dp), pe_ = r2(pe / 30 * dp), pb_ = r2(pb / 30 * dp);
      const igss = r2((po_ + pe_) * num(B.par.igss_laboral) / 100);
      const ded = r2(igss + num(form.igss_anticipo) + num(form.prestamos) + num(form.otras));
      const pl = periodoLaboral(e, form.salida);
      const gozados = sum(regs.filter((v) => v.estado !== 'ANULADA' && String(v.id) !== f.reg).map((v) => num(v.dias)));
      const ganados = r2(num(e.dias_vacaciones || 15) * diasEntre(e.fecha_ingreso, form.salida) / 365);
      const dsc = []; for (let d = form.salida; d <= hasta; d = sumaDias(d, 1)) if (habil(d)) dsc.push(fecha(d).getDate());
      R = { ms, hasta, retorno, po, pe, pb, dp, do_: r2(po / 30), de: r2(pe / 30), db: r2(pb / 30), po_, pe_, pb_, igss, ded, liquido: r2(po_ + pe_ + pb_ - ded), pl, gozados, ganados, saldo: r2(ganados - gozados),
        periodo: `DEL ${fmt.fechaDia(form.salida)} AL ${fmt.fechaDia(hasta)}`, descDias: `${dsc.length} DÍA(S) HÁBIL(ES) DE ${M(Number(form.salida.slice(5, 7)))}${hasta.slice(0, 7) !== form.salida.slice(0, 7) ? ` A ${M(Number(hasta.slice(5, 7)))}` : ''}: ${dsc.join(', ')}` };
      pintar();
    }
    function pintar() {
      const e = emp(), v = reg(), est = v?.estado || 'NUEVA';
      if (!e) { ctx.pDet.innerHTML = ctx.vacio('No hay empleados activos.', 'ti-beach'); return; }
      const ed = ctx.admin && (!v || ['REGISTRADA', 'CALCULADA'].includes(est));
      const dis = ed ? '' : 'disabled';
      const tipo = tipos.find((t) => t.id === e.tipo_empleado_id);
      const fila = (t, val, cls = '', det) => `<div class="lv-fila ${cls}"${window.DETALLE.attr(det)}><span>${t}</span><b>${val}</b></div>`;
      // Detalle: el promedio son los meses, el pago es promedio ÷ 30 × días y el líquido es lo pagado menos las deducciones.
      const dProm = (t, k, v) => detMeses(t, R.ms.filter((m) => m.dias > 0), [dm('Valor', k)], { sub: nombre(e), nota: `Promedio: total ÷ meses con días laborados = Q ${fmt.monto(v)}` });
      const dPago = (v) => `Q ${fmt.monto(v)} ÷ 30 × ${R.dp} días`, ord = dProm('Salario ordinario', 'salario', R.po), ext = dProm('Salario extraordinario', 'extra', R.pe), bon = dProm('Bonificación', 'bonificacion', R.pb);
      const dIgss = `${num(B.par.igss_laboral)} % de Q ${fmt.monto(R.po_ + R.pe_)}`;
      const dLiq = detPartes('Líquido a recibir', [['Ordinario', dPago(R.po), R.po_, ord], ['Extraordinario', dPago(R.pe), R.pe_, ext], ['Bonificación', dPago(R.pb), R.pb_, bon], ['(−) IGSS laboral', dIgss, -R.igss], ['(−) IGSS anticipo', '', -num(form.igss_anticipo)], ['(−) Préstamos', '', -num(form.prestamos)], ['(−) Otras deducciones', '', -num(form.otras)]], { sub: `${nombre(e)} · ${R.periodo}` });
      const dSaldo = detLista('Saldo de días de vacaciones', [{ t: 'Días ganados', d: `${num(e.dias_vacaciones || 15)} días por año desde ${fmt.fechaDia(e.fecha_ingreso)}`, v: R.ganados }, ...regs.filter((r) => r.estado !== 'ANULADA' && String(r.id) !== f.reg).map((r) => ({ t: '(−) Goce', d: `${fmt.fechaDia(r.desde)} al ${fmt.fechaDia(r.hasta)}`, v: -num(r.dias) }))], [['Concepto', 'texto', (y) => y.t], ['Detalle', 'texto', (y) => y.d], ['Días', 'numero', (y) => y.v, true]], { sub: nombre(e) });
      ctx.pDet.innerHTML = `<div class="lv-wrap">
        <div class="lv-cab">
          <div class="lv-titulo"><b>LIQUIDACIÓN DE<br>VACACIONES</b><span class="lp-estado ${{ CALCULADA: 'lp-e-calc', PAGADA: 'lp-e-pag', ANULADA: 'lp-e-anu', REGISTRADA: 'lp-e-apr' }[est] || ''}">${est}</span></div>
          <div class="lv-emp-datos">
            <div class="lv-nom"><small>Empleado</small><b>${e.codigo} · ${esc(nombre(e))}</b></div>
            <div><small>Persona</small><b>${x(e.persona_id || '—')}</b></div>
            <div><small>Salario base</small><b>${q(e.salario_base)}</b></div>
            <div><small>Días de vacaciones</small><b>${num(e.dias_vacaciones) || 15}</b></div>
            <div><small>Fecha de ingreso</small><b>${e.fecha_ingreso ? fmt.fechaDia(e.fecha_ingreso) : '—'}</b></div>
            <div><small>Tipo de empleado</small><b>${x(tipo ? `${tipo.codigo} · ${tipo.nombre}` : '—')}</b></div>
            <div><small>Unidad organizacional</small><b>${x(deptoTxt(B, e.departamento_id))}</b></div>
          </div>
          <div class="lv-periodo"><small>Período laboral</small><span>Inicial <b>${R.pl.ini ? fmt.fechaDia(R.pl.ini) : '—'}</b></span><span>Final <b>${R.pl.fin ? fmt.fechaDia(R.pl.fin) : '—'}</b></span><span>Registradas <b>${regs.filter((r) => r.estado !== 'ANULADA').length}</b></span><span${window.DETALLE.attr(dSaldo)}>Saldo <b class="${R.saldo < 0 ? 'lp-rojo' : ''}">${fmt.monto(R.saldo)} días</b></span></div>
        </div>
        <div class="lv-cuerpo">
          <section class="lp-sec lv-desc"><div class="lp-banda">Descripción de las vacaciones</div>
            <form class="lv-form" novalidate>
              <label class="campo"><span>Fecha de salida</span><input type="date" name="salida" value="${form.salida}" ${dis}></label>
              <label class="campo"><span>Días hábiles</span><input type="number" name="habiles" min="1" max="60" value="${form.habiles}" ${dis}></label>
              <label class="campo"><span>Último día</span><input type="text" value="${fmt.fechaDia(R.hasta)}" disabled></label>
              <label class="campo"><span>Fecha de retorno</span><input type="text" value="${fmt.fechaDia(R.retorno)}" disabled></label>
              <label class="campo"><span>Año vacacional</span><input name="anio" value="${x(form.anio)}" placeholder="2025-2026" ${dis}></label>
              <label class="campo"><span>Promedio de salarios</span><select name="base" ${dis}><option value="TRIMESTRE" ${form.base === 'TRIMESTRE' ? 'selected' : ''}>Últimos 3 meses</option><option value="ANIO" ${form.base === 'ANIO' ? 'selected' : ''}>Último año</option></select></label>
              <label class="campo lv-ancho"><span>Período vacacional</span><input type="text" value="${x(R.periodo)}" disabled></label>
              <label class="campo lv-ancho"><span>Descripción de días</span><input type="text" value="${x(R.descDias)}" disabled></label>
              <label class="campo lv-ancho"><span>Descripción</span><input name="descripcion" value="${x(form.descripcion)}" ${dis}></label>
              <label class="campo lv-ancho"><span>Observaciones</span><textarea name="observaciones" rows="2" ${dis}>${x(form.observaciones)}</textarea></label>
            </form>
            <div class="lv-acc">
              ${ed ? '<button type="button" class="boton primario-sm" data-accion="calcular"><i class="ti ti-calculator" aria-hidden="true"></i> Calcular</button>' : ''}
              ${ctx.admin && est === 'CALCULADA' ? '<button type="button" class="boton" data-accion="reversar"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Reversar cálculos</button>' : ''}
            </div>
          </section>
          <section class="lp-sec lv-calc"><div class="lp-banda">Promedio de salarios · ${form.base === 'ANIO' ? 'último año' : 'últimos 3 meses'}</div>
            <div class="lv-g3">
              <div class="lv-bloque">${fila('Ordinario', q(R.po), '', ord)}${fila('Extraordinario', q(R.pe), '', ext)}${fila('Bonificación', q(R.pb), '', bon)}</div>
              <div class="lv-bloque lv-dp"><span>Días pagados</span>${ed ? `<input type="number" step="0.5" min="0" name="dias_pagados" value="${R.dp}">` : `<b>${R.dp}</b>`}</div>
              <div class="lv-bloque"><small>Diario</small>${fila('Ordinario', q(R.do_))}${fila('Extraordinario', q(R.de))}${fila('Bonificación', q(R.db))}</div>
            </div>
            <div class="lv-meses">${tablaMeses(R.ms)}</div>
          </section>
          <section class="lp-sec lv-pago"><div class="lp-banda">Pago</div>
            <div class="lv-bloque">
              ${fila('Ordinario', q(R.po_))}${fila('Extraordinario', q(R.pe_))}${fila('Bonificación', q(R.pb_))}
              ${fila(`Descuento IGSS (${num(B.par.igss_laboral)} %)`, `− ${q(R.igss)}`)}
              <div class="lv-fila"><span>IGSS anticipo</span>${ed ? `<input type="number" step="0.01" min="0" name="igss_anticipo" value="${num(form.igss_anticipo).toFixed(2)}">` : `<b>− ${q(form.igss_anticipo)}</b>`}</div>
              <div class="lv-fila"><span>Préstamos${prest.some((p) => p.empleado_id === e.id) ? ` <em>(cuota ${q(sum(prest.filter((p) => p.empleado_id === e.id).map((p) => p.cuota)))})</em>` : ''}</span>${ed ? `<input type="number" step="0.01" min="0" name="prestamos" value="${num(form.prestamos).toFixed(2)}">` : `<b>− ${q(form.prestamos)}</b>`}</div>
              <div class="lv-fila"><span>Otras deducciones</span>${ed ? `<input type="number" step="0.01" min="0" name="otras" value="${num(form.otras).toFixed(2)}">` : `<b>− ${q(form.otras)}</b>`}</div>
              ${fila('LÍQUIDO A RECIBIR', q(R.liquido), 'lv-liq', dLiq)}
            </div>
            <div class="lv-pagar">
              <label class="campo"><span>Fecha de pago</span><input type="date" name="fecha_pago" value="${form.fecha_pago}" ${ctx.admin && est === 'CALCULADA' ? '' : 'disabled'}></label>
              <label class="campo"><span>Cheque / transferencia</span><input name="cheque" value="${x(form.cheque)}" ${ctx.admin && est === 'CALCULADA' ? '' : 'disabled'}></label>
            </div>
            <div class="lp-imp">
              ${ctx.admin && est === 'CALCULADA' ? '<button type="button" class="boton primario-sm" data-accion="pagar"><i class="ti ti-cash" aria-hidden="true"></i> Registrar pago</button>' : ''}
              ${ctx.admin && est === 'PAGADA' ? '<button type="button" class="boton" data-accion="reversar-pago"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Reversar pago</button>' : ''}
              <button type="button" class="boton" data-imp="hoja"><b>1</b> Hoja de pago</button>
              <button type="button" class="boton" data-imp="salarios"><b>2</b> Detalle de salarios</button>
            </div>
            <div class="lp-imp lv-pol"></div>
          </section>
        </div>
      </div>`;
      encajar();
      pintarPol(); if (P?.p !== reg()) poliza();
    }
    function encajar() {
      const w = ctx.pDet.querySelector('.lv-wrap'); if (!w) return;
      if (window.innerWidth <= 1250) { w.style.height = ''; return; }
      w.style.height = `${Math.max(520, Math.floor(window.innerHeight - w.getBoundingClientRect().top - 12))}px`;
      const sobra = document.documentElement.scrollHeight - window.innerHeight;
      if (sobra > 0) w.style.height = `${Math.max(520, w.offsetHeight - sobra)}px`;
    }
    const alRedimensionar = () => { if (!cont.isConnected) return window.removeEventListener('resize', alRedimensionar); encajar(); };
    window.addEventListener('resize', alRedimensionar);

    async function calcular() {
      const e = emp(), v = reg();
      if (!form.salida) return window.FIN.aviso('Escribe la fecha de salida');
      if (form.salida < e.fecha_ingreso) return window.FIN.aviso('La salida es anterior al ingreso del empleado');
      const choca = regs.find((r) => r.estado !== 'ANULADA' && String(r.id) !== f.reg && r.desde <= R.hasta && (r.hasta || r.desde) >= form.salida);
      if (choca) return window.FIN.aviso(`Se traslapa con las vacaciones del ${fmt.fechaDia(choca.desde)}`);
      if (R.liquido < 0) return window.FIN.aviso('Las deducciones son mayores que el pago');
      const d = { organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, empleado_id: e.id, desde: form.salida, hasta: R.hasta, dias: form.habiles, periodo: form.anio.trim().toUpperCase() || null, anio_vacacional: form.anio.trim().toUpperCase() || null, fecha_retorno: R.retorno,
        descripcion: form.descripcion.trim().toUpperCase() || null, descripcion_dias: R.descDias, observaciones: form.observaciones.trim().toUpperCase() || null, base_promedio: form.base, salario_base: num(e.salario_base),
        promedio_ordinario: R.po, promedio_extra: R.pe, promedio_bonificacion: R.pb, dias_pagados: R.dp, pago_ordinario: R.po_, pago_extra: R.pe_, pago_bonificacion: R.pb_, igss: R.igss, igss_anticipo: r2(form.igss_anticipo), prestamos: r2(form.prestamos), otras_deducciones: r2(form.otras), liquido: R.liquido,
        estado: 'CALCULADA', detalle: { meses: R.ms, periodo_laboral: R.pl, ganados: R.ganados, gozados: R.gozados } };
      const r = v ? await sb.from('nom_vacaciones').update(d).eq('id', v.id).select('id').single() : await sb.from('nom_vacaciones').insert(d).select('id').single();
      if (r.error) return window.FIN.aviso(err(r.error));
      window.FIN.aviso(`Vacaciones calculadas: líquido ${q(R.liquido)}`);
      cargarRegs(r.data.id);
    }
    async function estado(nuevo, extra = {}) {
      const { error } = await sb.from('nom_vacaciones').update({ estado: nuevo, ...extra }).eq('id', reg().id);
      if (error) return window.FIN.aviso(err(error));
      await cargarRegs(reg().id);
      if (nuevo === 'PAGADA') window.NOM_POLIZA.avisar(await window.NOM_POLIZA.leer(ctx, reg(), 'VAC'));
    }
    function hoja() {
      const e = emp(), v = reg() || {};
      imprimir(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Vacaciones ${x(nombre(e))}</title>${ESTILO}</head><body>
        <h1>${x(empresaDe(ctx))}</h1><h2>Hoja de pago de vacaciones${v.estado ? ` · ${x(v.estado)}` : ' · (sin guardar)'}</h2>
        <table class="d"><tr><td><b>Empleado:</b> ${e.codigo} · ${x(nombre(e))}</td><td><b>DPI:</b> ${x(e.dpi || '—')}</td></tr>
          <tr><td><b>Fecha de ingreso:</b> ${fmt.fechaDia(e.fecha_ingreso)}</td><td><b>Salario base:</b> ${q(e.salario_base)}</td></tr>
          <tr><td><b>Período laboral:</b> ${R.pl.ini ? `${fmt.fechaDia(R.pl.ini)} al ${fmt.fechaDia(R.pl.fin)}` : '—'}</td><td><b>Año vacacional:</b> ${x(form.anio || '—')}</td></tr>
          <tr><td><b>Salida:</b> ${fmt.fechaDia(form.salida)} · <b>Último día:</b> ${fmt.fechaDia(R.hasta)}</td><td><b>Retorno:</b> ${fmt.fechaDia(R.retorno)} · <b>Días hábiles:</b> ${form.habiles}</td></tr></table>
        <p>${x(R.descDias)}</p>
        <table><thead><tr><th>Concepto</th><th>Promedio mensual</th><th>Diario</th><th>Días pagados</th><th>Pago</th></tr></thead><tbody>
          <tr><td>Salario ordinario</td><td class="n">${fmt.monto(R.po)}</td><td class="n">${fmt.monto(R.do_)}</td><td class="n">${R.dp}</td><td class="n">${fmt.monto(R.po_)}</td></tr>
          <tr><td>Salario extraordinario</td><td class="n">${fmt.monto(R.pe)}</td><td class="n">${fmt.monto(R.de)}</td><td class="n">${R.dp}</td><td class="n">${fmt.monto(R.pe_)}</td></tr>
          <tr><td>Bonificación incentivo</td><td class="n">${fmt.monto(R.pb)}</td><td class="n">${fmt.monto(R.db)}</td><td class="n">${R.dp}</td><td class="n">${fmt.monto(R.pb_)}</td></tr>
          <tr><td colspan="4">(−) IGSS laboral</td><td class="n">${fmt.monto(R.igss)}</td></tr><tr><td colspan="4">(−) IGSS anticipo</td><td class="n">${fmt.monto(form.igss_anticipo)}</td></tr>
          <tr><td colspan="4">(−) Préstamos</td><td class="n">${fmt.monto(form.prestamos)}</td></tr><tr><td colspan="4">(−) Otras deducciones</td><td class="n">${fmt.monto(form.otras)}</td></tr>
          <tr class="tot"><td colspan="4">Líquido a recibir</td><td class="n">${q(R.liquido)}</td></tr></tbody></table>
        ${form.observaciones ? `<p><b>Observaciones:</b> ${x(form.observaciones)}</p>` : ''}
        <p class="txt">Recibí de <b>${x(empresaDe(ctx))}</b> la cantidad de <b>${q(R.liquido)}</b> por el pago de mis vacaciones ${x(R.periodo.toLowerCase())}${v.cheque ? `, con el documento ${x(v.cheque)}` : ''}.</p>
        <p>Guatemala, ${fmt.fechaDia(v.fecha_pago || fmt.hoy())}</p><div class="firmas"><div>Firma del empleado</div><div>Firma y sello de la empresa</div></div></body></html>`);
    }
    const cfgSal = () => { const e = emp(); return { titulo: `Detalle de salarios · vacaciones de ${nombre(e)}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Salarios', archivo: `vacaciones_${e.codigo}_salarios`, parametros: [`Empresa: ${empresaDe(ctx)}`, `Salida ${fmt.fechaDia(form.salida)}`, `Promedio de ${form.base === 'ANIO' ? 'el último año' : 'los últimos 3 meses'}`],
      columnas: [col('Año', 'texto', 7), col('Mes', 'texto', 12), col('Días', 'numero', 7), col('Ordinario', 'monto', 13), col('Extraordinario', 'monto', 13), col('Bonificación', 'monto', 13), col('Origen', 'texto', 10)],
      filas: [...R.ms.map((m) => ({ valores: [String(m.anio), M(m.mes), m.dias, m.salario, m.extra, m.bonificacion, m.origen === 'PLANILLA' ? 'Planilla' : m.origen ? 'Estimado' : ''] })), { valores: ['Promedio', '', '', R.po, R.pe, R.pb, ''], tipo: 'total' }] }; };

    const leer = () => { const fm = cont.querySelector('.lv-form'); if (!fm) return; const el = fm.elements; Object.assign(form, { salida: el.salida.value, habiles: Math.max(1, Number(el.habiles.value) || 1), anio: el.anio.value, base: el.base.value, descripcion: el.descripcion.value, observaciones: el.observaciones.value }); };
    cont.addEventListener('change', async (ev) => {
      const t = ev.target, cm = ctx.cambioOrgLoc(ev); if (cm === 'org' || cm === 'loc') return cargar();
      if (t.name === 'empleado') { f.empleado = t.value; f.reg = 'NUEVA'; return cargarRegs(); }
      if (t.name === 'reg') { f.reg = t.value; iniciarForm(); return recalcular(); }
      if (['fecha_pago', 'cheque'].includes(t.name)) { form[t.name] = t.value; return; }
      if (['igss_anticipo', 'prestamos', 'otras'].includes(t.name)) { form[t.name] = Math.max(0, num(t.value)); leer(); return recalcular(); }
      if (t.name === 'dias_pagados') { form.dias_pagados = Math.max(0, num(t.value)); leer(); return recalcular(); }
      if (t.closest('.lv-form')) { const antes = form.habiles; leer(); if (t.name === 'habiles' && form.dias_pagados === antes) form.dias_pagados = null; if (['salida', 'habiles', 'base'].includes(t.name)) return recalcular(); }
    });
    cont.addEventListener('click', async (ev) => {
      const im = ev.target.closest('[data-imp]')?.dataset.imp;
      if (im === 'hoja') return hoja();
      if (im === 'salarios') return exportar(cfgSal(), 'PDF', false);
      const a = ev.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'calcular') { leer(); await recalcular(); return calcular(); }
      if (a === 'reversar') { if (!confirm('¿Reversar los cálculos? El registro queda anulado.')) return; return estado('ANULADA', { motivo_anulacion: 'CÁLCULOS REVERSADOS' }); }
      if (a === 'pagar') { if (!form.fecha_pago) return window.FIN.aviso('Escribe la fecha de pago'); if (!confirm(`¿Registrar el pago de ${q(reg().liquido)}?`)) return; return estado('PAGADA', { fecha_pago: form.fecha_pago, cheque: form.cheque.trim().toUpperCase() || null }); }
      if (a === 'reversar-pago') { if (!confirm('¿Reversar el pago? Las vacaciones vuelven a CALCULADA y se anula su póliza.')) return; return estado('CALCULADA', { fecha_pago: null, cheque: null }); }
    });
    iniciar();
  };

  // ===================== 418 Liquidación por persona =====================
  const DESCRIPCION_FINIQUITO = 'MANIFIESTO ENFÁTICAMENTE QUE HE RECIBIDO TODOS LOS VALORES CORRESPONDIENTES A MI RELACIÓN LABORAL, POR LO QUE OTORGO EL MÁS AMPLIO Y TOTAL FINIQUITO A LA EMPRESA, SIN RESERVA DE NINGUNA CLASE.';
  window.PANTALLAS['nom-liq-persona'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Liquidación por persona', icono: 'ti-user-minus', clase: 'bk-movimientos bm-solo cx-rep af-pant lq-pant', grupo: 'Nóminas, Planillas y RRHH · Procesos' });
    const { sb } = ctx;
    const f = { liq: 'NUEVA', tab: 'indemnizacion' };
    let B = null, tipos = [], plas = [], actual = null, linea = null, vacs = [], prest = [], form = null, R = null, pol = null;

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-user-minus'); return; }
      try { B = await baseNomina(ctx); } catch (e) { return faltaScript(ctx, e); }
      const [t, p, v, pr] = await Promise.all([sb.from('nom_tipos_empleado').select('id, codigo, nombre').eq('localidad_id', ctx.sel.loc), sb.from('nom_planillas').select('*').eq('localidad_id', ctx.sel.loc).eq('tipo', 'LIQUIDACIÓN').order('numero', { ascending: false }), sb.from('nom_vacaciones').select('*').eq('localidad_id', ctx.sel.loc), sb.from('nom_prestamos').select('*').eq('localidad_id', ctx.sel.loc).eq('estado', 'ACTIVO')]);
      tipos = t.data || []; plas = p.data || []; vacs = v.data || []; prest = pr.data || [];
      const ids = plas.map((x) => x.id);
      const ls = ids.length ? await leerTodo(() => sb.from('nom_planilla_lineas').select('*').in('planilla_id', ids)) : [];
      plas.forEach((x) => { x.linea = ls.find((l) => l.planilla_id === x.id) || null; });
      if (id) f.liq = String(id); else if (f.liq !== 'NUEVA' && !plas.some((x) => String(x.id) === f.liq)) f.liq = 'NUEVA';
      actual = plas.find((x) => String(x.id) === f.liq) || null; linea = actual?.linea || null;
      pol = await window.NOM_POLIZA.leer(ctx, actual);
      ctx.filtros(`<label class="campo lq-sel"><span>Liquidación</span><select name="liq"><option value="NUEVA">Nueva liquidación</option>${plas.map((x) => { const e = B.empleados.find((y) => y.id === x.linea?.empleado_id); return `<option value="${x.id}" ${f.liq === String(x.id) ? 'selected' : ''}>No. ${x.numero} · ${esc(e ? `${e.codigo} ${nombre(e)}` : '—')} · ${x.estado}</option>`; }).join('')}</select></label>`, '');
      iniciarForm(); await recalcular();
    }
    const motivos = () => { const m = B.motivos.filter((y) => y.tipo === 'BAJA' && y.activo !== false); return m.length ? m : ['RENUNCIA', 'DESPIDO INJUSTIFICADO', 'DESPIDO JUSTIFICADO', 'FIN DE CONTRATO', 'MUTUO ACUERDO'].map((n) => ({ nombre: n, indemniza: n === 'DESPIDO INJUSTIFICADO' })); };
    const emp = () => B.empleados.find((e) => String(e.id) === String(form.empleado));
    function iniciarForm() {
      if (linea) { const d = linea.detalle || {}; form = { empleado: linea.empleado_id, baja: d.baja || actual.fecha_pago, pago: actual.fecha_pago, motivo: d.motivo || 'RENUNCIA', descripcion: d.descripcion || DESCRIPCION_FINIQUITO, otros_ing: num(d.otros_ingresos ?? linea.otros_ingresos), otros_desc: num(d.otros_descuentos ?? linea.otros_descuentos), concepto_ing: d.concepto_otros_ingresos || '', concepto_desc: d.concepto_otros_descuentos || '' }; return; }
      const act = B.empleados.filter((e) => e.estado !== 'BAJA');
      form = { empleado: (form && act.some((e) => e.id === Number(form.empleado)) ? form.empleado : act[0]?.id) || '', baja: fmt.hoy(), pago: fmt.hoy(), motivo: 'RENUNCIA', descripcion: DESCRIPCION_FINIQUITO, otros_ing: 0, otros_desc: 0, concepto_ing: '', concepto_desc: '' };
    }
    async function recalcular() {
      const e = emp(); if (!e) { R = null; return pintar(); }
      if (linea && actual?.estado !== 'CALCULADA') { R = { ...linea.detalle, guardado: true }; return pintar(); }
      const baja = form.baja, y = Number(baja.slice(0, 4)), m = Number(baja.slice(5, 7));
      const mot = motivos().find((z) => z.nombre === form.motivo), indemniza = !!mot?.indemniza;
      const iniMes = `${baja.slice(0, 7)}-01`, dTot = Math.min(30, diasEntre(maxF(iniMes, e.fecha_ingreso), baja));
      const pag = await window.NOM_PAGADO(sb, ctx.sel.loc, e.id, baja), dMes = Math.max(0, dTot - pag.dias);
      const iniAg = m === 12 ? `${y}-12-01` : `${y - 1}-12-01`, iniB14 = m >= 7 ? `${y}-07-01` : `${y - 1}-07-01`;
      const i6 = sumaMeses(iniMes, -6), i3 = sumaMeses(iniMes, -3), desdeH = [i6, iniAg, iniB14, maxF(e.fecha_ingreso, i6)].sort()[0];
      const H = await historial(sb, ctx.sel.loc, e, maxF(desdeH, e.fecha_ingreso.slice(0, 8) + '01'), sumaDias(iniMes, -1));
      const en = (a, b) => H.filter((h) => { const k = `${h.anio}-${String(h.mes).padStart(2, '0')}-01`; return k >= a.slice(0, 8) + '01' && k <= b; });
      const base = num(e.salario_base);
      const prom = (ms) => { const c = ms.filter((h) => h.dias > 0); return c.length ? r2(sum(c.map((h) => h.salario + h.extra)) / c.length) : base; };
      const promOrd = (ms) => { const c = ms.filter((h) => h.dias > 0); return c.length ? r2(sum(c.map((h) => h.salario)) / c.length) : base; };
      const mInd = en(i6, iniMes), mAg = en(iniAg, iniMes), mB = en(iniB14, iniMes), mVac = en(i3, iniMes);
      const diasTot = diasEntre(e.fecha_ingreso, baja), dAg = Math.min(365, diasEntre(maxF(iniAg, e.fecha_ingreso), baja)), dB = Math.min(365, diasEntre(maxF(iniB14, e.fecha_ingreso), baja));
      const pInd = prom(mInd), pAg = promOrd(mAg), pB = promOrd(mB), pVac = prom(mVac);
      const indem = indemniza ? r2((pInd + pInd / 6 + pInd / 6) * diasTot / 365) : 0;
      const aguin = r2(pAg * dAg / 365), b14 = r2(pB * dB / 365);
      const gozados = sum(vacs.filter((v) => v.empleado_id === e.id && v.estado !== 'ANULADA').map((v) => num(v.dias)));
      // Solo se pagan las vacaciones de los últimos 5 años (art. 136: prescriben las anteriores).
      const ganados = r2(num(e.dias_vacaciones || 15) * diasTot / 365), pend = Math.min(5 * num(e.dias_vacaciones || 15), Math.max(0, r2(ganados - gozados)));
      const vac = r2(pVac / 30 * pend);
      // Se descuenta lo que la nómina del mes ya pagó.
      const salario = Math.max(0, r2(r2(base * dTot / 30) - pag.salario)), bono = Math.max(0, r2(r2(num(e.bonificacion) * dTot / 30) - pag.bono));
      const ya = pag.nums.length ? ` (${dMes ? 'MENOS LO PAGADO' : 'YA PAGADO'} EN LA NÓMINA ${pag.nums.join(', ')})` : '';
      const igss = r2(salario * num(B.par.igss_laboral) / 100), patronal = r2(salario * num(B.par.igss_patronal) / 100);
      const pres = r2(sum(prest.filter((p) => p.empleado_id === e.id).map((p) => num(p.saldo))));
      const ops = [
        { op: 1, concepto: `SALARIO PENDIENTE${ya}`, ini: maxF(iniMes, e.fecha_ingreso), fin: baja, dias: dMes, promedio: base, valor: salario, signo: 1 },
        { op: 2, concepto: `BONIFICACIÓN INCENTIVO PENDIENTE${ya}`, ini: maxF(iniMes, e.fecha_ingreso), fin: baja, dias: dMes, promedio: num(e.bonificacion), valor: bono, signo: 1 },
        { op: 3, concepto: `INDEMNIZACIÓN${indemniza ? '' : ' (NO APLICA POR EL MOTIVO)'}`, ini: e.fecha_ingreso, fin: baja, dias: diasTot, promedio: pInd, valor: indem, signo: 1, tab: 'indemnizacion' },
        { op: 4, concepto: 'AGUINALDO PROPORCIONAL', ini: maxF(iniAg, e.fecha_ingreso), fin: baja, dias: dAg, promedio: pAg, valor: aguin, signo: 1, tab: 'aguinaldo' },
        { op: 5, concepto: 'BONO 14 PROPORCIONAL', ini: maxF(iniB14, e.fecha_ingreso), fin: baja, dias: dB, promedio: pB, valor: b14, signo: 1, tab: 'bono14' },
        { op: 6, concepto: `VACACIONES NO GOZADAS (${fmt.monto(pend)} DÍAS)`, ini: e.fecha_ingreso, fin: baja, dias: pend, promedio: pVac, valor: vac, signo: 1, tab: 'vacaciones' },
        ...(num(form.otros_ing) ? [{ op: 7, concepto: form.concepto_ing.trim().toUpperCase() || 'OTROS INGRESOS', ini: '', fin: '', dias: '', promedio: '', valor: r2(form.otros_ing), signo: 1 }] : []),
        { op: 8, concepto: `IGSS LABORAL (${num(B.par.igss_laboral)} % DEL SALARIO)`, ini: '', fin: '', dias: '', promedio: '', valor: igss, signo: -1 },
        ...(pres ? [{ op: 9, concepto: 'SALDO DE PRÉSTAMOS', ini: '', fin: '', dias: '', promedio: '', valor: pres, signo: -1 }] : []),
        ...(num(form.otros_desc) ? [{ op: 10, concepto: form.concepto_desc.trim().toUpperCase() || 'OTROS DESCUENTOS', ini: '', fin: '', dias: '', promedio: '', valor: r2(form.otros_desc), signo: -1 }] : [])];
      const ti = r2(sum(ops.filter((o) => o.signo > 0).map((o) => o.valor))), td = r2(sum(ops.filter((o) => o.signo < 0).map((o) => o.valor)));
      R = { motivo: form.motivo, baja, descripcion: form.descripcion, indemniza, anios: r2(diasTot / 365), dias_laborados: diasTot, ops, meses: { indemnizacion: mInd, aguinaldo: mAg, bono14: mB, vacaciones: mVac },
        indemnizacion: indem, aguinaldo: aguin, bono14: b14, vacaciones_dias: pend, vacaciones: vac, vac_ganados: ganados, vac_gozados: gozados, otros_ingresos: r2(form.otros_ing), otros_descuentos: r2(form.otros_desc), concepto_otros_ingresos: form.concepto_ing, concepto_otros_descuentos: form.concepto_desc,
        salario, bono, igss, patronal, pres, dMes, total_ingresos: ti, total_descuentos: td, liquido: r2(ti - td) };
      pintar();
    }
    function pintar() {
      const e = emp();
      if (!e) { ctx.pDet.innerHTML = ctx.vacio('No hay empleados activos para liquidar.', 'ti-user-minus'); return; }
      const est = actual?.estado || 'NUEVA', ed = ctx.admin && (!actual || est === 'CALCULADA'), dis = ed ? '' : 'disabled';
      const tipo = tipos.find((t) => t.id === e.tipo_empleado_id);
      const TABS = [['indemnizacion', 'Indemnización'], ['aguinaldo', 'Aguinaldo'], ['bono14', 'Bono 14'], ['vacaciones', 'Vacaciones']];
      const opTab = R.ops.find((o) => o.tab === f.tab);
      const F = { indemnizacion: '(promedio + 1/6 + 1/6) × días ÷ 365', aguinaldo: 'promedio × días ÷ 365', bono14: 'promedio × días ÷ 365', vacaciones: 'promedio ÷ 30 × días' };
      // Cada operación con su fórmula y, si sale de un promedio, los meses que lo forman.
      const pr = R.guardado ? [] : prest.filter((p) => p.empleado_id === e.id);
      const dOps = (t, s, total) => detPartes(t, R.ops.filter((o) => !s || o.signo === s).map((o) => [o.concepto, `${o.promedio === '' ? '' : `Promedio Q ${fmt.monto(o.promedio)}`}${o.dias === '' ? '' : ` · ${r2(o.dias)} días`}`, o.valor * (s ? 1 : o.signo),
        o.tab && R.meses?.[o.tab]?.length ? detMeses(o.concepto, R.meses[o.tab], [dm('Ordinario', 'salario'), dm('Extraordinario', 'extra')], { sub: nombre(e), nota: `Valor: ${F[o.tab]} = Q ${fmt.monto(o.valor)}` }) : o.op === 9 && pr.length ? detPrestamos(B, 'Saldo de préstamos', pr) : null]), { sub: `${nombre(e)} · ${R.motivo || ''}`, total });
      ctx.pDet.innerHTML = `<div class="lq-wrap">
        <div class="lq-cab">
          <div class="lq-tit"><b>LIQUIDACIÓN LABORAL DEL EMPLEADO</b><span class="lp-estado ${{ CALCULADA: 'lp-e-calc', APROBADA: 'lp-e-apr', PAGADA: 'lp-e-pag', ANULADA: 'lp-e-anu' }[est] || ''}">${est}</span></div>
          <div class="lq-g">
            <label class="campo lq-emp"><span>Empleado</span><select name="empleado" ${actual ? 'disabled' : dis}>${B.empleados.filter((y) => y.estado !== 'BAJA' || y.id === e.id).map((y) => `<option value="${y.id}" ${y.id === e.id ? 'selected' : ''}>${y.codigo} · ${esc(nombre(y))}</option>`).join('')}</select></label>
            <div class="lq-d"><small>Persona</small><b>${x(e.persona_id || '—')}</b></div>
            <div class="lq-d"><small>Salario base</small><b>${q(e.salario_base)}</b></div>
            <div class="lq-d"><small>Días vacaciones</small><b>${num(e.dias_vacaciones) || 15}</b></div>
            <div class="lq-d"><small>Tipo de empleado</small><b>${x(tipo ? `${tipo.codigo} · ${tipo.nombre}` : '—')}</b></div>
            <div class="lq-d"><small>Fecha ingreso</small><b>${fmt.fechaDia(e.fecha_ingreso)}</b></div>
            <div class="lq-d"><small>Inicio puesto</small><b>${e.inicio_puesto ? fmt.fechaDia(e.inicio_puesto) : '—'}</b></div>
          </div>
          <div class="lq-g lq-g2">
            <label class="campo"><span>Fecha de liquidación</span><input type="date" name="baja" value="${form.baja}" ${dis}></label>
            <label class="campo"><span>Incluir en nómina (pago)</span><input type="date" name="pago" value="${form.pago}" ${dis}></label>
            <label class="campo"><span>Motivo de liquidación</span><select name="motivo" ${dis}>${motivos().map((z) => `<option ${form.motivo === z.nombre ? 'selected' : ''}>${esc(z.nombre)}</option>`).join('')}</select></label>
            <div class="lq-d"><small>Liquidación No.</small><b>${actual ? actual.numero : '—'}</b></div>
            <div class="lq-d"><small>Días laborados</small><b>${R.dias_laborados ?? '—'}</b></div>
            <div class="lq-d"><small>Usuario</small><b>${x(actual?.elaborado_por || '—')}</b></div>
            <div class="lq-acc">${ed ? `<button type="button" class="boton primario-sm" data-accion="calcular"><i class="ti ti-calculator" aria-hidden="true"></i> ${actual ? 'Recalcular' : 'Calcular y guardar'}</button>` : ''}</div>
          </div>
          <label class="campo lq-descr"><span>Descripción (texto del finiquito)</span><textarea name="descripcion" rows="2" ${dis}>${x(form.descripcion)}</textarea></label>
        </div>
        <div class="lq-cuerpo">
          <section class="lp-sec lq-ops"><div class="lp-banda">Detalle de operaciones</div>
            <div class="lp-scroll"><table class="tabla-datos lv-t"><thead><tr><th>Op.</th><th>Concepto</th><th>Fecha inicial</th><th>Fecha final</th><th class="num">Días</th><th class="num">Promedio</th><th class="num">Valor</th></tr></thead><tbody>
              ${R.ops.map((o) => `<tr class="${o.signo < 0 ? 'lq-menos' : ''} ${o.tab ? 'lq-clic' : ''} ${o.tab === f.tab ? 'sel' : ''}" ${o.tab ? `data-tab="${o.tab}"` : ''}><td>${o.op}</td><td>${esc(o.concepto)}</td><td>${o.ini ? fmt.fechaDia(o.ini) : ''}</td><td>${o.fin ? fmt.fechaDia(o.fin) : ''}</td><td class="num">${o.dias === '' ? '' : fmt.monto(o.dias).replace(/\.00$/, '')}</td><td class="num">${o.promedio === '' ? '' : fmt.monto(o.promedio)}</td><td class="num">${o.signo < 0 ? '− ' : ''}${fmt.monto(o.valor)}</td></tr>`).join('')}
            </tbody><tfoot><tr${window.DETALLE.attr(dOps('Total ingresos', 1, R.total_ingresos))}><td colspan="6">Total ingresos</td><td class="num">${fmt.monto(R.total_ingresos)}</td></tr><tr${window.DETALLE.attr(dOps('Total descuentos', -1, R.total_descuentos))}><td colspan="6">Total descuentos</td><td class="num">− ${fmt.monto(R.total_descuentos)}</td></tr><tr class="lq-liq"${window.DETALLE.attr(dOps('Líquido a recibir', 0, R.liquido))}><td colspan="6">LÍQUIDO A RECIBIR</td><td class="num">${q(R.liquido)}</td></tr></tfoot></table></div>
            ${ed ? `<div class="lq-otros"><label class="campo"><span>Otros ingresos · concepto</span><input name="concepto_ing" value="${x(form.concepto_ing)}"></label><label class="campo"><span>Valor</span><input type="number" step="0.01" min="0" name="otros_ing" value="${num(form.otros_ing).toFixed(2)}"></label>
              <label class="campo"><span>Otros descuentos · concepto</span><input name="concepto_desc" value="${x(form.concepto_desc)}"></label><label class="campo"><span>Valor</span><input type="number" step="0.01" min="0" name="otros_desc" value="${num(form.otros_desc).toFixed(2)}"></label></div>` : ''}
          </section>
          <section class="lp-sec lq-det"><div class="lq-tabs" role="tablist"><b>DETALLE</b>${TABS.map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" class="${f.tab === k ? 'activo' : ''}" aria-selected="${f.tab === k}">${t}</button>`).join('')}</div>
            <div class="lq-formula">${opTab ? `${esc(opTab.concepto)}: ${{ indemnizacion: R.indemniza ? `(promedio ${q(opTab.promedio)} + 1/6 aguinaldo + 1/6 Bono 14) × ${opTab.dias} días / 365 = <b>${q(opTab.valor)}</b> · promedio de salarios ordinarios y extraordinarios de los últimos 6 meses (art. 82)` : 'el motivo no genera indemnización.', aguinaldo: `promedio ${q(opTab.promedio)} × ${opTab.dias} días / 365 = <b>${q(opTab.valor)}</b>`, bono14: `promedio ${q(opTab.promedio)} × ${opTab.dias} días / 365 = <b>${q(opTab.valor)}</b>`, vacaciones: `ganados ${fmt.monto(R.vac_ganados)} − gozados ${fmt.monto(R.vac_gozados)} = ${fmt.monto(R.vacaciones_dias)} días (máximo 5 años) × promedio ${q(opTab.promedio)} / 30 = <b>${q(opTab.valor)}</b> · promedio de los últimos 3 meses` }[f.tab]}` : ''}</div>
            <div class="lp-scroll">${tablaMeses((R.meses || {})[f.tab] || [])}</div>
          </section>
          <section class="lp-sec lq-imp"><div class="lp-banda">Pago e impresiones</div>
            <div class="lp-imp">
              ${ctx.admin && est === 'CALCULADA' ? '<button type="button" class="boton primario-sm" data-accion="APROBAR"><i class="ti ti-circle-check" aria-hidden="true"></i> Aprobar</button>' : ''}
              ${ctx.admin && est === 'APROBADA' ? '<button type="button" class="boton primario-sm" data-accion="PAGAR"><i class="ti ti-cash" aria-hidden="true"></i> Registrar pago</button>' : ''}
              ${window.NOM_POLIZA.linea(ctx, pol)}
              <button type="button" class="boton" data-imp="hoja"><b>1</b> Hoja de pago (finiquito)</button>
              <button type="button" class="boton" data-imp="salarios"><b>2</b> Detalle de salarios</button>
              ${ctx.admin && ['CALCULADA', 'APROBADA'].includes(est) ? '<button type="button" class="boton" data-accion="ANULAR"><b>3</b> Reversar (anular)</button>' : ''}
              <button type="button" class="boton" data-imp="constancia"><b>4</b> Constancia de ex-empleado</button>
            </div>
            <p class="lp-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Al registrar el pago el empleado queda de BAJA con la fecha de liquidación. Quien calcula no puede aprobar.</p>
          </section>
        </div>
      </div>`;
      encajar();
    }
    function encajar() {
      const w = ctx.pDet.querySelector('.lq-wrap'); if (!w) return;
      if (window.innerWidth <= 1250) { w.style.height = ''; return; }
      w.style.height = `${Math.max(560, Math.floor(window.innerHeight - w.getBoundingClientRect().top - 12))}px`;
      const sobra = document.documentElement.scrollHeight - window.innerHeight;
      if (sobra > 0) w.style.height = `${Math.max(560, w.offsetHeight - sobra)}px`;
    }
    const alRedimensionar = () => { if (!cont.isConnected) return window.removeEventListener('resize', alRedimensionar); encajar(); };
    window.addEventListener('resize', alRedimensionar);

    async function guardar() {
      const e = emp();
      if (form.baja < e.fecha_ingreso) return window.FIN.aviso('La fecha de liquidación es anterior al ingreso');
      if (R.liquido < 0) return window.FIN.aviso('Los descuentos son mayores que los ingresos: revisa préstamos y otros descuentos');
      const otra = plas.find((p) => p.linea?.empleado_id === e.id && p.estado !== 'ANULADA' && p.id !== actual?.id);
      if (otra) return window.FIN.aviso(`${nombre(e)} ya tiene la liquidación No. ${otra.numero} (${otra.estado.toLowerCase()})`);
      if (!confirm(`¿${actual ? 'Recalcular' : 'Guardar'} la liquidación de ${nombre(e)} por ${q(R.liquido)}?`)) return;
      const det = { ...R }; delete det.guardado;
      const l = { empleado_id: e.id, departamento_id: e.departamento_id, dias: R.dMes, salario: R.salario, horas_extra: 0, monto_horas_extra: 0, bonificacion: R.bono, otros_ingresos: R.otros_ingresos, prestaciones: r2(R.indemnizacion + R.aguinaldo + R.bono14 + R.vacaciones), total_ingresos: R.total_ingresos, igss_laboral: R.igss, isr: 0, prestamos: R.pres, otros_descuentos: R.otros_descuentos, total_descuentos: R.total_descuentos, liquido: R.liquido, igss_patronal: R.patronal, detalle: det };
      let id = actual?.id;
      if (!id) {
        const r = await sb.from('nom_planillas').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, numero: 0, tipo: 'LIQUIDACIÓN', anio: Number(form.pago.slice(0, 4)), mes: Number(form.pago.slice(5, 7)), quincena: 0, fecha_pago: form.pago, descripcion: `LIQUIDACIÓN ${nombre(e)} · ${form.motivo}` }).select('id').single();
        if (r.error) return window.FIN.aviso(err(r.error));
        id = r.data.id;
      } else {
        await sb.from('nom_planillas').update({ fecha_pago: form.pago, descripcion: `LIQUIDACIÓN ${nombre(e)} · ${form.motivo}` }).eq('id', id);
        const d = await sb.from('nom_planilla_lineas').delete().eq('planilla_id', id); if (d.error) return window.FIN.aviso(err(d.error));
      }
      const { error } = await sb.from('nom_planilla_lineas').insert({ ...l, planilla_id: id });
      if (error) return window.FIN.aviso(err(error));
      await sb.from('nom_planillas').update({ empleados: 1, total_ingresos: R.total_ingresos, total_liquido: R.liquido }).eq('id', id);
      await sb.from('nom_empleados').update({ fecha_baja: form.baja, motivo_baja: form.motivo }).eq('id', e.id);
      window.FIN.aviso(`Liquidación guardada: ${q(R.liquido)}`);
      cargar(id);
    }
    function hoja() {
      const e = emp();
      imprimir(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Liquidación ${x(nombre(e))}</title>${ESTILO}</head><body>
        <h1>${x(empresaDe(ctx))}</h1><h2>Liquidación laboral${actual ? ` No. ${actual.numero} · ${x(actual.estado)}` : ' (sin guardar)'}</h2>
        <table class="d"><tr><td><b>Empleado:</b> ${e.codigo} · ${x(nombre(e))}</td><td><b>DPI:</b> ${x(e.dpi || '—')}</td></tr>
          <tr><td><b>Fecha de ingreso:</b> ${fmt.fechaDia(e.fecha_ingreso)}</td><td><b>Fecha de liquidación:</b> ${fmt.fechaDia(R.baja)}</td></tr>
          <tr><td><b>Motivo:</b> ${x(R.motivo)}</td><td><b>Tiempo laborado:</b> ${R.dias_laborados} días (${fmt.monto(R.anios)} años)</td></tr>
          <tr><td><b>Salario base:</b> ${q(e.salario_base)}</td><td><b>Unidad organizacional:</b> ${x(deptoTxt(B, e.departamento_id))}</td></tr></table>
        <table><thead><tr><th>Op.</th><th>Concepto</th><th>Del</th><th>Al</th><th>Días</th><th>Promedio</th><th>Valor</th></tr></thead><tbody>
          ${R.ops.map((o) => `<tr><td>${o.op}</td><td>${x(o.concepto)}</td><td>${o.ini ? fmt.fechaDia(o.ini) : ''}</td><td>${o.fin ? fmt.fechaDia(o.fin) : ''}</td><td class="n">${o.dias === '' ? '' : fmt.monto(o.dias).replace(/\.00$/, '')}</td><td class="n">${o.promedio === '' ? '' : fmt.monto(o.promedio)}</td><td class="n">${o.signo < 0 ? '(' : ''}${fmt.monto(o.valor)}${o.signo < 0 ? ')' : ''}</td></tr>`).join('')}
          <tr class="tot"><td colspan="6">Total ingresos</td><td class="n">${fmt.monto(R.total_ingresos)}</td></tr><tr class="tot"><td colspan="6">Total descuentos</td><td class="n">(${fmt.monto(R.total_descuentos)})</td></tr><tr class="tot"><td colspan="6">LÍQUIDO A RECIBIR</td><td class="n">${q(R.liquido)}</td></tr></tbody></table>
        <p class="txt">Yo, <b>${x(nombre(e))}</b>, recibí de <b>${x(empresaDe(ctx))}</b> la cantidad de <b>${q(R.liquido)}</b>. ${x(R.descripcion || '')}</p>
        <p>Guatemala, ${fmt.fechaDia(actual?.fecha_pago || form.pago)}</p><div class="firmas"><div>Firma del trabajador<br>(recibí conforme)</div><div>Patrono / representante legal</div></div></body></html>`);
    }
    function constancia() {
      const e = emp();
      imprimir(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Constancia ${x(nombre(e))}</title>${ESTILO}</head><body>
        <h1>${x(empresaDe(ctx))}</h1><h2>Constancia de trabajo</h2>
        <p class="txt" style="margin-top:30px">Por este medio se hace constar que <b>${x(nombre(e))}</b>, con documento personal de identificación <b>${x(e.dpi || '—')}</b>, laboró en <b>${x(empresaDe(ctx))}</b> del <b>${fmt.fechaDia(e.fecha_ingreso)}</b> al <b>${fmt.fechaDia(R.baja)}</b>${e.puesto_id ? '' : ''}, en la unidad organizacional <b>${x(deptoTxt(B, e.departamento_id))}</b>, devengando un salario ordinario mensual de <b>${q(e.salario_base)}</b>.</p>
        <p class="txt">Motivo de la terminación: <b>${x(R.motivo)}</b>.</p>
        <p class="txt">Se extiende la presente a solicitud del interesado, en Guatemala, el ${fmt.fechaDia(fmt.hoy())}.</p>
        <div class="firmas"><div>Recursos Humanos</div><div>Firma y sello de la empresa</div></div></body></html>`);
    }
    const cfgSal = () => { const e = emp(), T = { indemnizacion: 'Indemnización (6 meses)', aguinaldo: 'Aguinaldo', bono14: 'Bono 14', vacaciones: 'Vacaciones (3 meses)' };
      return { titulo: `Detalle de salarios · liquidación de ${nombre(e)}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Salarios', archivo: `liquidacion_${e.codigo}_salarios`, parametros: [`Empresa: ${empresaDe(ctx)}`, `Liquidación al ${fmt.fechaDia(R.baja)} · ${R.motivo}`],
        columnas: [col('Prestación', 'texto', 22), col('Año', 'texto', 7), col('Mes', 'texto', 12), col('Días', 'numero', 7), col('Ordinario', 'monto', 13), col('Extraordinario', 'monto', 13), col('Bonificación', 'monto', 13), col('Origen', 'texto', 10)],
        filas: Object.entries(R.meses || {}).flatMap(([k, ms]) => [{ valores: [T[k]], tipo: 'grupo', combinar: true }, ...ms.map((m) => ({ valores: ['', String(m.anio), M(m.mes), m.dias, m.salario, m.extra, m.bonificacion, m.origen === 'PLANILLA' ? 'Planilla' : m.origen ? 'Estimado' : ''] }))]) }; };

    const leer = () => { const c = (n) => cont.querySelector(`[name=${n}]`); ['baja', 'pago', 'motivo', 'descripcion', 'concepto_ing', 'concepto_desc'].forEach((n) => { if (c(n)) form[n] = c(n).value; }); ['otros_ing', 'otros_desc'].forEach((n) => { if (c(n)) form[n] = Math.max(0, num(c(n).value)); }); };
    cont.addEventListener('change', async (ev) => {
      const t = ev.target, cm = ctx.cambioOrgLoc(ev); if (cm === 'org' || cm === 'loc') return cargar();
      if (t.name === 'liq') { f.liq = t.value; return cargar(t.value === 'NUEVA' ? null : Number(t.value)); }
      if (t.name === 'empleado') { form.empleado = Number(t.value); leer(); return recalcular(); }
      if (['baja', 'motivo', 'otros_ing', 'otros_desc', 'concepto_ing', 'concepto_desc'].includes(t.name)) { leer(); return recalcular(); }
      if (['pago', 'descripcion'].includes(t.name)) { leer(); R.descripcion = form.descripcion; }
    });
    cont.addEventListener('click', async (ev) => {
      const tb = ev.target.closest('[data-tab]'); if (tb) { f.tab = tb.dataset.tab; return pintar(); }
      const im = ev.target.closest('[data-imp]')?.dataset.imp;
      if (im === 'hoja') return hoja();
      if (im === 'constancia') return constancia();
      if (im === 'salarios') return exportar(cfgSal(), 'PDF', false);
      const a = ev.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'calcular') { leer(); await recalcular(); return guardar(); }
      let motivo = null;
      if (a === 'ANULAR') { motivo = prompt('Motivo de la reversión (anulación):'); if (!motivo) return; } else if (!confirm({ APROBAR: '¿Aprobar la liquidación?', PAGAR: '¿Registrar el pago? El empleado queda de baja y se descuentan sus préstamos.' }[a])) return;
      const { error } = await sb.rpc('nom_cambiar_estado_planilla', { p_id: actual.id, p_accion: a, p_motivo: motivo });
      if (error) return window.FIN.aviso(err(error));
      const e = emp();
      // La liquidación descuenta el saldo completo de los préstamos: al pagarla quedan cancelados.
      if (a === 'PAGAR' && num(linea?.prestamos) > 0) await sb.from('nom_prestamos').update({ saldo: 0, estado: 'PAGADO' }).eq('empleado_id', e.id).eq('estado', 'ACTIVO');
      // Al reversar, el empleado que sigue activo pierde la fecha de baja que puso la liquidación.
      if (a === 'ANULAR' && e.estado !== 'BAJA') await sb.from('nom_empleados').update({ fecha_baja: null, motivo_baja: null }).eq('id', e.id);
      await cargar(actual.id);
      if (a === 'PAGAR') window.NOM_POLIZA.avisar(pol);
    });
    window.NOM_POLIZA.eventos(cont, ctx, () => pol, () => cargar(actual?.id));
    iniciar();
  };
})();
