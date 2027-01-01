// Nóminas, Planillas y RRHH › Procesos (como el menú 400 del sistema anterior):
//   412 Liquidación Bono 14 y 414 Liquidación Aguinaldo: una planilla del tipo (nom_planillas) con los 12 meses del
//     período legal de cada empleado (año, mes, días laborados, bonificación y salario tomados de las planillas
//     ordinarias; si un mes no tiene planilla se estima con el salario base). Promedio = suma de salarios / 12.
//     Calcular promedios (todos o un empleado), revertir cálculos, préstamos/descuentos, aprobar, pagar, partida e
//     impresiones: finiquito del empleado, salarios por mes y listado de acreditación.
//   430 Cambio de estado a empleados: estado y fecha de egreso de varios empleados a la vez.
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  const N = window.NOM;
  const { MES, num, r2, q, sum, col, kpi, botonesExp, exportar, empresaDe, nombre, marca, baseNomina, deptoTxt, leerTodo, faltaScript, maxF, minF, dm, detLista, detEmpleados, detPartes, detMeses, detLinea, planTxt } = N;
  window.PANTALLAS = window.PANTALLAS || {};
  const err = (e) => window.UI.traducirError(e);
  const iso = (d) => d.toLocaleDateString('en-CA');
  const finMes = (a, m) => iso(new Date(a, m, 0));
  const diasEntre = (a, b) => (a > b ? 0 : Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 864e5) + 1);

  // Período legal: Bono 14 del 1 de julio al 30 de junio; aguinaldo del 1 de diciembre al 30 de noviembre.
  const periodo = (tipo, anio) => (tipo === 'BONO 14' ? { desde: `${anio - 1}-07-01`, hasta: `${anio}-06-30`, mes: 7 } : { desde: `${anio - 1}-12-01`, hasta: `${anio}-11-30`, mes: 12 });
  function mesesPeriodo(tipo, anio) {
    const p = periodo(tipo, anio), out = [];
    let a = Number(p.desde.slice(0, 4)), m = Number(p.desde.slice(5, 7));
    for (let i = 0; i < 12; i++) { out.push({ anio: a, mes: m, ini: `${a}-${String(m).padStart(2, '0')}-01`, fin: finMes(a, m) }); m++; if (m > 12) { m = 1; a++; } }
    return out;
  }

  // ===================== 412 / 414 Liquidación de Bono 14 y Aguinaldo =====================
  function liquidacionPrestacion(cont, TIPO) {
    const corto = TIPO === 'BONO 14' ? 'Bono 14' : 'Aguinaldo';
    const ctx = montar(cont, { titulo: `Liquidación ${corto}`, icono: TIPO === 'BONO 14' ? 'ti-gift' : 'ti-confetti', clase: 'bk-movimientos bm-solo cx-rep af-pant lp-pant', grupo: 'Nóminas, Planillas y RRHH · Procesos' });
    const { sb } = ctx;
    const h = new Date();
    const f = { anio: h.getFullYear(), incluir: 'TODOS', clase: '' };
    let B = null, plas = [], actual = null, lineas = [], selId = null, pol = null;

    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-gift'); return; }
      try { B = await baseNomina(ctx); } catch (e) { return faltaScript(ctx, e); }
      const r = await sb.from('nom_planillas').select('*').eq('localidad_id', ctx.sel.loc).eq('tipo', TIPO).order('anio', { ascending: false }).order('numero', { ascending: false });
      if (r.error) { ctx.pDet.innerHTML = `<p class="vacio">${esc(err(r.error))}</p>`; return; }
      plas = r.data || [];
      actual = plas.find((p) => p.id === id) || plas.find((p) => p.anio === f.anio && String(p.clasificacion_id || '') === f.clase && p.estado !== 'ANULADA') || null;
      if (actual) { f.anio = actual.anio; f.clase = String(actual.clasificacion_id || ''); }
      lineas = actual ? (await sb.from('nom_planilla_lineas').select('*').eq('planilla_id', actual.id)).data || [] : [];
      lineas.sort((a, b) => (emp(a.empleado_id)?.codigo || 0) - (emp(b.empleado_id)?.codigo || 0));
      pol = await window.NOM_POLIZA.leer(ctx, actual);
      if (!lineas.some((l) => l.empleado_id === selId)) selId = lineas[0]?.empleado_id ?? null;
      const anios = [...new Set([h.getFullYear() + 1, h.getFullYear(), h.getFullYear() - 1, h.getFullYear() - 2, ...plas.map((p) => p.anio)])].sort((a, b) => b - a);
      ctx.filtros(`<label class="campo"><span>Año</span><select name="anio">${anios.map((a) => `<option ${a === f.anio ? 'selected' : ''}>${a}</option>`).join('')}</select></label>${N.selClase(B, f.clase)}
        <label class="campo"><span>Planilla</span><select name="pla">${plas.filter((p) => p.anio === f.anio).map((p) => `<option value="${p.id}" ${actual?.id === p.id ? 'selected' : ''}>No. ${p.numero}${p.clasificacion_id ? ` · ${esc(N.claseTxt(B, p.clasificacion_id))}` : ''} · ${p.estado}</option>`).join('') || '<option value="">Sin planilla</option>'}</select></label>`, botonesExp);
      pintar();
    }
    const emp = (id) => B.empleados.find((e) => e.id === id);
    const elegibles = () => { const p = periodo(TIPO, f.anio); return B.empleados.filter((e) => (!f.clase || String(e.clasificacion_id) === f.clase) && e.fecha_ingreso && e.fecha_ingreso <= p.hasta && (!e.fecha_baja || e.fecha_baja >= p.desde) && (e.estado !== 'BAJA' || e.fecha_baja)); };

    // Salarios y bonificación de cada mes del período, tomados de las planillas ordinarias no anuladas.
    async function historial() {
      const p = periodo(TIPO, f.anio);
      const a0 = Number(p.desde.slice(0, 4)), a1 = Number(p.hasta.slice(0, 4));
      const pr = await sb.from('nom_planillas').select('id, anio, mes, estado').eq('localidad_id', ctx.sel.loc).eq('tipo', 'ORDINARIA').gte('anio', a0).lte('anio', a1).neq('estado', 'ANULADA');
      const ids = (pr.data || []).filter((x) => { const k = `${x.anio}-${String(x.mes).padStart(2, '0')}-01`; return k >= p.desde && k <= p.hasta; });
      const porId = new Map(ids.map((x) => [x.id, x]));
      const ls = ids.length ? await leerTodo(() => sb.from('nom_planilla_lineas').select('planilla_id, empleado_id, salario, bonificacion, dias').in('planilla_id', ids.map((x) => x.id))) : [];
      const H = new Map();
      ls.forEach((l) => { const pl = porId.get(l.planilla_id); const k = `${l.empleado_id}|${pl.anio}|${pl.mes}`; const o = H.get(k) || { salario: 0, bonificacion: 0, dias: 0 }; o.salario += num(l.salario); o.bonificacion += num(l.bonificacion); o.dias += num(l.dias); H.set(k, o); });
      return H;
    }
    function lineaEmpleado(e, H) {
      const p = periodo(TIPO, f.anio);
      const desde = maxF(p.desde, e.fecha_ingreso), hasta = minF(p.hasta, e.fecha_baja || p.hasta);
      if (desde > hasta) return null;
      const hist = mesesPeriodo(TIPO, f.anio).map((m) => ({ anio: m.anio, mes: m.mes, ...H.get(`${e.id}|${m.anio}|${m.mes}`) })).filter((h) => h.dias);
      const meses = mesesPeriodo(TIPO, f.anio).map((m) => {
        const d = diasEntre(maxF(m.ini, desde), minF(m.fin, hasta)), dm = diasEntre(m.ini, m.fin);
        const hh = H.get(`${e.id}|${m.anio}|${m.mes}`);
        if (hh) return { anio: m.anio, mes: m.mes, dias: d, bonificacion: r2(hh.bonificacion), salario: r2(hh.salario), origen: 'PLANILLA' };
        if (!d) return { anio: m.anio, mes: m.mes, dias: 0, bonificacion: 0, salario: 0, origen: '' };
        return { anio: m.anio, mes: m.mes, dias: d, bonificacion: r2(num(e.bonificacion) * d / dm), salario: r2(window.NOM.salarioMes(e, m.anio, m.mes, hist) * d / dm), origen: 'ESTIMADO' };
      });
      const totS = r2(sum(meses.map((m) => m.salario))), totB = r2(sum(meses.map((m) => m.bonificacion))), dTot = Math.min(365, sum(meses.map((m) => m.dias)));
      const monto = r2(totS / 12);
      return { empleado_id: e.id, departamento_id: e.departamento_id, dias: dTot, salario: 0, horas_extra: 0, monto_horas_extra: 0, bonificacion: 0, otros_ingresos: 0, prestaciones: monto, total_ingresos: monto, igss_laboral: 0, isr: 0, prestamos: 0, otros_descuentos: 0, total_descuentos: 0, liquido: monto, igss_patronal: 0,
        detalle: { periodo: `${p.desde} al ${p.hasta}`, desde, hasta, meses, total_salarios: totS, total_bonificacion: totB, promedio_bonificacion: r2(totB / 12) } };
    }
    async function totales(id) {
      const ls = (await sb.from('nom_planilla_lineas').select('total_ingresos, liquido').eq('planilla_id', id)).data || [];
      await sb.from('nom_planillas').update({ empleados: ls.length, total_ingresos: r2(sum(ls.map((l) => l.total_ingresos))), total_liquido: r2(sum(ls.map((l) => l.liquido))) }).eq('id', id);
    }
    async function calcular() {
      if (actual && actual.estado !== 'CALCULADA' && actual.estado !== 'ANULADA') return window.FIN.aviso(`La planilla ${actual.numero} ya está ${actual.estado.toLowerCase()}: no se recalcula`);
      const uno = f.incluir !== 'TODOS' ? Number(f.incluir) : null;
      const otra = plas.find((p) => p.anio === f.anio && p.estado !== 'ANULADA' && String(p.clasificacion_id || '') !== f.clase && (!p.clasificacion_id || !f.clase));
      if (otra) return window.FIN.aviso(`La planilla ${otra.numero} (${N.claseTxt(B, otra.clasificacion_id)}) ya paga ese período: anúlala o elige la misma clasificación`);
      const lista = elegibles().filter((e) => !uno || e.id === uno);
      if (!lista.length) return window.FIN.aviso('No hay empleados con días laborados en el período');
      if (!uno && actual?.estado === 'CALCULADA' && !confirm(`¿Recalcular los promedios de todos los empleados? Se reemplazan las líneas de la planilla ${actual.numero}.`)) return;
      const H = await historial();
      const ls = lista.map((e) => lineaEmpleado(e, H)).filter(Boolean);
      if (!ls.length) return window.FIN.aviso('No hay empleados con días laborados en el período');
      let id = actual?.estado === 'CALCULADA' ? actual.id : null;
      if (!id) {
        const r = await sb.from('nom_planillas').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, numero: 0, tipo: TIPO, anio: f.anio, mes: periodo(TIPO, f.anio).mes, quincena: 0, fecha_pago: fmt.hoy(), ...(f.clase ? { clasificacion_id: Number(f.clase) } : {}) }).select('id').single();
        if (r.error) return window.FIN.aviso(err(r.error));
        id = r.data.id;
      }
      const del = sb.from('nom_planilla_lineas').delete().eq('planilla_id', id);
      const d = uno ? await del.eq('empleado_id', uno) : await del;
      if (d.error) return window.FIN.aviso(err(d.error));
      const { error } = await sb.from('nom_planilla_lineas').insert(ls.map((l) => ({ ...l, planilla_id: id })));
      if (error) return window.FIN.aviso(err(error));
      await totales(id);
      if (uno) selId = uno;
      window.FIN.aviso(`Promedios calculados: ${ls.length} empleado(s)`);
      cargar(id);
    }
    async function revertir() {
      if (!actual || actual.estado !== 'CALCULADA') return;
      const uno = f.incluir !== 'TODOS' ? Number(f.incluir) : null;
      if (uno) {
        if (!confirm(`¿Revertir el cálculo de ${nombre(emp(uno))}? Su línea sale de la planilla.`)) return;
        const { error } = await sb.from('nom_planilla_lineas').delete().eq('planilla_id', actual.id).eq('empleado_id', uno);
        if (error) return window.FIN.aviso(err(error));
        await totales(actual.id); return cargar(actual.id);
      }
      if (!confirm(`¿Revertir los cálculos? La planilla ${actual.numero} queda anulada y se puede calcular de nuevo.`)) return;
      const { error } = await sb.rpc('nom_cambiar_estado_planilla', { p_id: actual.id, p_accion: 'ANULAR', p_motivo: 'CÁLCULOS REVERTIDOS' });
      if (error) return window.FIN.aviso(err(error));
      actual = null; cargar(null);
    }
    async function guardarDescuento(v) {
      const l = lineas.find((x) => x.empleado_id === selId); if (!l || actual?.estado !== 'CALCULADA') return;
      const d = Math.max(0, r2(num(v)));
      if (d > num(l.total_ingresos)) return window.FIN.aviso('El descuento no puede ser mayor que el promedio a pagar');
      const { error } = await sb.from('nom_planilla_lineas').update({ otros_descuentos: d, total_descuentos: d, liquido: r2(num(l.total_ingresos) - d) }).eq('id', l.id);
      if (error) return window.FIN.aviso(err(error));
      await totales(actual.id); cargar(actual.id);
    }

    // Detalle: de los totales a los empleados y de cada empleado a los 12 meses que forman su promedio.
    const detProm = (l) => detMeses(`Promedio de salarios · ${nombre(emp(l.empleado_id))}`, l.detalle?.meses || [], [dm('Bonificación', 'bonificacion'), dm('Salario', 'salario')], { sub: planTxt(actual), nota: `${corto}: total de salarios ÷ 12 = Q ${fmt.monto(l.total_ingresos)}` });
    const detEmps = (t, cols, det = detProm, xs = lineas) => detEmpleados(B, t, xs, cols, { sub: planTxt(actual), det });
    const detLiq = (l) => detPartes('Líquido a recibir', [[corto, 'Promedio de los 12 meses', num(l.total_ingresos), detProm(l)], ['(−) Préstamos y descuentos', '', -num(l.total_descuentos)]], { sub: nombre(emp(l.empleado_id)) });
    function pintar() {
      const p = periodo(TIPO, f.anio), pl = actual;
      const l = lineas.find((x) => x.empleado_id === selId), e = l ? emp(l.empleado_id) : null, dt = l?.detalle || {};
      const meses = dt.meses || [];
      const ed = ctx.admin && (!pl || pl.estado === 'CALCULADA' || pl.estado === 'ANULADA');
      const est = pl ? pl.estado : 'SIN CALCULAR';
      const estCls = { CALCULADA: 'lp-e-calc', APROBADA: 'lp-e-apr', PAGADA: 'lp-e-pag', ANULADA: 'lp-e-anu' }[est] || '';
      ctx.pDet.innerHTML = `<div class="lp-wrap">
        <div class="lp-cab">
          <div class="lp-tit"><small>Tipo de planilla</small><b>NÓMINA ${esc(TIPO)}</b></div>
          <div class="lp-dato"><small>Planilla</small><b>${pl ? `No. ${pl.numero}` : '—'}</b></div>
          <div class="lp-dato"><small>Fecha de pago</small><b>${pl?.fecha_pago ? fmt.fechaDia(pl.fecha_pago) : '—'}</b></div>
          <div class="lp-dato"><small>Fecha inicio</small><b class="lp-rojo">${fmt.fechaDia(p.desde)}</b></div>
          <div class="lp-dato"><small>Fecha final</small><b class="lp-rojo">${fmt.fechaDia(p.hasta)}</b></div>
          <div class="lp-dato"><small>Estado</small><b class="lp-estado ${estCls}">${esc(est)}</b></div>
        </div>
        <div class="lp-ops">
          <label class="campo lp-incluir"><span>Incluir</span><select name="incluir" ${ed ? '' : 'disabled'}><option value="TODOS">Todos los empleados</option>${elegibles().map((x) => `<option value="${x.id}" ${String(f.incluir) === String(x.id) ? 'selected' : ''}>${x.codigo} · ${esc(nombre(x))}</option>`).join('')}</select></label>
          <div class="lp-botones">
            ${ed ? `<button type="button" class="boton primario-sm" data-accion="calcular"><i class="ti ti-calculator" aria-hidden="true"></i> Cálculo de promedios</button>` : ''}
            ${ctx.admin && pl?.estado === 'CALCULADA' ? `<button type="button" class="boton" data-accion="revertir"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Revertir cálculos</button>
              <button type="button" class="boton primario-sm" data-accion="APROBAR"><i class="ti ti-circle-check" aria-hidden="true"></i> Aprobar</button>` : ''}
            ${ctx.admin && pl?.estado === 'APROBADA' ? `<button type="button" class="boton primario-sm" data-accion="PAGAR"><i class="ti ti-cash" aria-hidden="true"></i> Registrar pago</button>
              <button type="button" class="boton" data-accion="ANULAR"><i class="ti ti-ban" aria-hidden="true"></i> Anular</button>` : ''}
            ${window.NOM_POLIZA.linea(ctx, pol)}
          </div>
        </div>
        <div class="ec-kpis lp-kpis">${kpi('Empleados', String(lineas.length), '', detEmps('Empleados', [['Días', 'numero', (x) => num(x.dias)], dm('Líquido', 'liquido')], detLiq))}${kpi('Total salarios del período', q(sum(lineas.map((x) => x.detalle?.total_salarios))), '', detEmps('Total salarios del período', [['Días', 'numero', (x) => num(x.dias)], ['Total salarios', 'monto', (x) => num(x.detalle?.total_salarios)]]))}${kpi(`Total ${corto}`, q(sum(lineas.map((x) => x.total_ingresos))), '', detEmps(`Total ${corto}`, [['Total salarios', 'monto', (x) => num(x.detalle?.total_salarios)], ['Promedio', 'monto', (x) => num(x.total_ingresos)]]))}${kpi('Préstamos y descuentos', q(sum(lineas.map((x) => x.total_descuentos))), '', detEmps('Préstamos y descuentos', [dm('Descuentos', 'total_descuentos')], detLiq, lineas.filter((x) => num(x.total_descuentos))))}${kpi('Líquido a pagar', q(sum(lineas.map((x) => x.liquido))), 'ok', detEmps('Líquido a pagar', [['Promedio', 'monto', (x) => num(x.total_ingresos)], dm('Descuentos', 'total_descuentos'), dm('Líquido', 'liquido')], detLiq))}</div>
        <div class="lp-cuerpo">
          <section class="lp-sec lp-emps"><div class="lp-banda">Datos del empleado</div>
            <div class="lp-scroll"><table class="tabla-datos lp-t"><thead><tr><th>Emp.</th><th>Empleado</th><th class="num">${esc(corto)}</th></tr></thead><tbody>
              ${lineas.map((x) => { const y = emp(x.empleado_id); return `<tr data-emp="${x.empleado_id}" class="${x.empleado_id === selId ? 'sel' : ''}"><td>${y?.codigo ?? ''}</td><td>${esc(nombre(y))}</td><td class="num">${fmt.monto(num(x.liquido))}</td></tr>`; }).join('') || `<tr><td colspan="3" class="vacio">${pl ? 'La planilla no tiene empleados.' : `Presiona «Cálculo de promedios» para liquidar el ${esc(corto)} ${f.anio}.`}</td></tr>`}
            </tbody></table></div>
            ${e ? `<div class="lp-pie-emp"><span><small>Cuenta bancaria</small>${esc(e.cuenta_bancaria || '—')}</span><span><small>Banco</small>${esc(e.banco || '—')}</span></div>` : ''}
          </section>
          <section class="lp-sec lp-meses"><div class="lp-banda">Período de cálculo${e ? ` · ${esc(nombre(e))}` : ''}</div>
            <div class="lp-scroll"><table class="tabla-datos lp-t"><thead><tr><th>Año</th><th>Mes</th><th class="num">Días lab.</th><th class="num">Bonificación</th><th class="num">Salario</th><th>Origen</th></tr></thead><tbody>
              ${meses.map((m) => `<tr class="${m.dias ? '' : 'lp-cero'}"><td>${m.anio}</td><td>${MES[m.mes - 1].toUpperCase()}</td><td class="num">${m.dias}</td><td class="num">${fmt.monto(m.bonificacion)}</td><td class="num">${fmt.monto(m.salario)}</td><td>${m.origen ? `<span class="lp-or lp-or-${m.origen.toLowerCase()}">${m.origen === 'PLANILLA' ? 'Planilla' : 'Estimado'}</span>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="vacio">Elige un empleado de la lista.</td></tr>'}
            </tbody>${meses.length ? `<tfoot><tr><td colspan="2">Totales</td><td class="num">${sum(meses.map((m) => m.dias))}</td><td class="num">${fmt.monto(dt.total_bonificacion)}</td><td class="num">${fmt.monto(dt.total_salarios)}</td><td></td></tr></tfoot>` : ''}</table></div>
            ${meses.some((m) => m.origen === 'ESTIMADO') ? '<p class="lp-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> «Estimado»: el mes no tiene planilla ordinaria; se usa el salario base proporcional a los días.</p>' : ''}
          </section>
          <section class="lp-sec lp-prom"><div class="lp-banda">Promedios</div>
            <div class="lp-cifras">
              <div${window.DETALLE.attr(l ? detProm(l) : null)}><small>Promedio salario</small><b>${l ? q(l.total_ingresos) : '—'}</b></div>
              <div><small>Promedio bonificación <em>(informativo)</em></small><b>${l ? q(dt.promedio_bonificacion) : '—'}</b></div>
              <label><small>Préstamos y descuentos</small>${l && actual?.estado === 'CALCULADA' && ctx.admin ? `<input type="number" step="0.01" min="0" name="descuento" value="${num(l.total_descuentos).toFixed(2)}">` : `<b>${l ? q(l.total_descuentos) : '—'}</b>`}</label>
              <div class="lp-liq"${window.DETALLE.attr(l ? detLiq(l) : null)}><small>Líquido a recibir</small><b>${l ? q(l.liquido) : '—'}</b></div>
            </div>
            <div class="lp-banda">Impresiones</div>
            <div class="lp-imp">
              <button type="button" class="boton" data-imp="finiquito" ${l ? '' : 'disabled'}><b>1</b> Imprimir finiquito</button>
              <button type="button" class="boton" data-imp="meses" ${lineas.length ? '' : 'disabled'}><b>2</b> Salarios por mes</button>
              <button type="button" class="boton" data-imp="acreditacion" ${lineas.length ? '' : 'disabled'}><b>3</b> Imprimir acreditación</button>
            </div>
          </section>
        </div>
      </div>`;
      encajar();
    }
    function encajar() {
      const w = ctx.pDet.querySelector('.lp-wrap'); if (!w) return;
      if (window.innerWidth <= 1250) { w.style.height = ''; return; }
      w.style.height = `${Math.max(520, Math.floor(window.innerHeight - w.getBoundingClientRect().top - 12))}px`;
      const sobra = document.documentElement.scrollHeight - window.innerHeight;
      if (sobra > 0) w.style.height = `${Math.max(520, w.offsetHeight - sobra)}px`;
    }
    const alRedimensionar = () => { if (!cont.isConnected) return window.removeEventListener('resize', alRedimensionar); encajar(); };
    window.addEventListener('resize', alRedimensionar);

    // ---------- Impresiones ----------
    const cabRep = () => [`Empresa: ${empresaDe(ctx)}`, `Planilla ${TIPO} No. ${actual?.numero || ''} · ${actual?.estado || ''}`, `Período: ${fmt.fechaDia(periodo(TIPO, f.anio).desde)} al ${fmt.fechaDia(periodo(TIPO, f.anio).hasta)}`];
    const cfgMeses = () => ({ titulo: `${corto} ${f.anio} · salarios por mes`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Salarios por mes', archivo: `${TIPO === 'BONO 14' ? 'bono14' : 'aguinaldo'}_${f.anio}_meses`, parametros: cabRep(), horizontal: true,
      columnas: [col('Emp.', 'texto', 7), col('Empleado', 'texto', 28), ...mesesPeriodo(TIPO, f.anio).map((m) => col(`${N.M3[m.mes - 1]} ${String(m.anio).slice(2)}`, 'monto', 9)), col('Total', 'monto', 11), col(corto, 'monto', 11)],
      filas: [...lineas.map((x) => ({ valores: [String(emp(x.empleado_id)?.codigo ?? ''), nombre(emp(x.empleado_id)), ...(x.detalle?.meses || []).map((m) => num(m.salario)), num(x.detalle?.total_salarios), num(x.total_ingresos)] })),
        ...(lineas.length ? [{ valores: [`Total (${lineas.length})`, '', ...mesesPeriodo(TIPO, f.anio).map((_, i) => r2(sum(lineas.map((x) => x.detalle?.meses?.[i]?.salario)))), r2(sum(lineas.map((x) => x.detalle?.total_salarios))), r2(sum(lineas.map((x) => x.total_ingresos)))], tipo: 'total' }] : [])] });
    const cfgAcred = () => ({ titulo: `${corto} ${f.anio} · acreditación`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Acreditación', archivo: `${TIPO === 'BONO 14' ? 'bono14' : 'aguinaldo'}_${f.anio}_acreditacion`, parametros: cabRep(), firmas: ['Elaboró', 'Revisó', 'Autorizó'],
      columnas: [col('Emp.', 'texto', 7), col('Empleado', 'texto', 32), col('DPI', 'texto', 15), col('Banco', 'texto', 18), col('Cuenta', 'texto', 18), col('Líquido', 'monto', 13)],
      filas: [...lineas.map((x) => { const y = emp(x.empleado_id); return { valores: [String(y?.codigo ?? ''), nombre(y), y?.dpi || '', y?.banco || '', y?.cuenta_bancaria || '', num(x.liquido)] }; }), ...(lineas.length ? [{ valores: [`Total (${lineas.length})`, '', '', '', '', r2(sum(lineas.map((x) => x.liquido)))], tipo: 'total' }] : [])] });
    const cfgPlanilla = () => ({ titulo: `Liquidación ${corto} ${f.anio}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: corto, archivo: `${TIPO === 'BONO 14' ? 'bono14' : 'aguinaldo'}_${f.anio}`, parametros: cabRep(), firmas: ['Elaboró', 'Revisó', 'Autorizó'],
      columnas: [col('Emp.', 'texto', 7), col('Empleado', 'texto', 32), col('Unidad organizacional', 'texto', 22), col('Días', 'numero', 7), col('Total salarios', 'monto', 13), col('Promedio', 'monto', 12), col('Descuentos', 'monto', 11), col('Líquido', 'monto', 12)],
      filas: [...lineas.map((x) => { const y = emp(x.empleado_id); return { valores: [String(y?.codigo ?? ''), nombre(y), deptoTxt(B, x.departamento_id), num(x.dias), num(x.detalle?.total_salarios), num(x.total_ingresos), num(x.total_descuentos), num(x.liquido)] }; }),
        ...(lineas.length ? [{ valores: [`Total (${lineas.length})`, '', '', '', r2(sum(lineas.map((x) => x.detalle?.total_salarios))), r2(sum(lineas.map((x) => x.total_ingresos))), r2(sum(lineas.map((x) => x.total_descuentos))), r2(sum(lineas.map((x) => x.liquido)))], tipo: 'total' }] : [])] });
    function finiquito() {
      const l = lineas.find((x) => x.empleado_id === selId); if (!l) return;
      const e = emp(l.empleado_id), dt = l.detalle || {}, p = periodo(TIPO, f.anio), x = (s) => esc(String(s ?? ''));
      const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Finiquito ${x(corto)} ${f.anio}</title><style>
        @page { size: letter; margin: 16mm 18mm; } body { font: 12px/1.45 Arial, sans-serif; color: #111; }
        h1 { font-size: 16px; text-align: center; margin: 0 0 2px; } h2 { font-size: 13px; text-align: center; margin: 0 0 14px; font-weight: normal; }
        table { width: 100%; border-collapse: collapse; margin: 8px 0; } th, td { border: 1px solid #999; padding: 3px 6px; } th { background: #eef2f7; font-size: 11px; }
        .n { text-align: right; } .d td { border: 0; padding: 2px 0; } .tot td { font-weight: bold; background: #f6f7f9; }
        .txt { margin: 14px 0; text-align: justify; } .firmas { display: flex; justify-content: space-around; margin-top: 60px; } .firmas div { width: 40%; border-top: 1px solid #111; text-align: center; padding-top: 4px; }
      </style></head><body>
        <h1>${x(empresaDe(ctx))}</h1><h2>Finiquito de pago de ${x(TIPO === 'BONO 14' ? 'Bonificación Anual (Bono 14, Decreto 42-92)' : 'Aguinaldo (Decreto 76-78)')} ${f.anio}</h2>
        <table class="d"><tr><td><b>Empleado:</b> ${x(e?.codigo)} · ${x(nombre(e))}</td><td><b>DPI:</b> ${x(e?.dpi || '—')}</td></tr>
          <tr><td><b>Fecha de ingreso:</b> ${e?.fecha_ingreso ? fmt.fechaDia(e.fecha_ingreso) : '—'}</td><td><b>Salario base:</b> ${q(e?.salario_base)}</td></tr>
          <tr><td><b>Período:</b> ${fmt.fechaDia(p.desde)} al ${fmt.fechaDia(p.hasta)}</td><td><b>Planilla:</b> No. ${x(actual?.numero)} · ${x(actual?.estado)}</td></tr></table>
        <table><thead><tr><th>Año</th><th>Mes</th><th>Días laborados</th><th>Bonificación</th><th>Salario</th></tr></thead><tbody>
          ${(dt.meses || []).map((m) => `<tr><td>${m.anio}</td><td>${MES[m.mes - 1]}</td><td class="n">${m.dias}</td><td class="n">${fmt.monto(m.bonificacion)}</td><td class="n">${fmt.monto(m.salario)}</td></tr>`).join('')}
          <tr class="tot"><td colspan="2">Totales</td><td class="n">${l.dias}</td><td class="n">${fmt.monto(dt.total_bonificacion)}</td><td class="n">${fmt.monto(dt.total_salarios)}</td></tr></tbody></table>
        <table style="width:55%;margin-left:auto"><tr><td>Promedio de salarios (total / 12)</td><td class="n">${q(l.total_ingresos)}</td></tr><tr><td>(−) Préstamos y descuentos</td><td class="n">${q(l.total_descuentos)}</td></tr><tr class="tot"><td>Líquido a recibir</td><td class="n">${q(l.liquido)}</td></tr></table>
        <p class="txt">Yo, <b>${x(nombre(e))}</b>, hago constar que recibí de <b>${x(empresaDe(ctx))}</b> la cantidad de <b>${q(l.liquido)}</b> en concepto de ${x(TIPO === 'BONO 14' ? 'Bono 14' : 'aguinaldo')} correspondiente al período del ${fmt.fechaDia(p.desde)} al ${fmt.fechaDia(p.hasta)}, por lo que no me queda pendiente ninguna cantidad por este concepto.</p>
        <p>Guatemala, ${fmt.fechaDia(actual?.fecha_pago || fmt.hoy())}</p>
        <div class="firmas"><div>Firma del empleado</div><div>Firma y sello de la empresa</div></div>
      </body></html>`;
      const { v, imprimirYa } = window.FIN_IMPRESION();
      v.document.open(); v.document.write(html); v.document.close(); setTimeout(imprimirYa, 300);
    }

    cont.addEventListener('change', (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { actual = null; return cargar(null); }
      const n = e.target.name;
      if (n === 'anio') { f.anio = Number(e.target.value); f.incluir = 'TODOS'; actual = null; return cargar(null); }
      if (n === 'clase') { f.clase = e.target.value; f.incluir = 'TODOS'; actual = null; return cargar(null); }
      if (n === 'pla') return cargar(Number(e.target.value) || null);
      if (n === 'incluir') { f.incluir = e.target.value; if (f.incluir !== 'TODOS' && lineas.some((l) => String(l.empleado_id) === f.incluir)) { selId = Number(f.incluir); pintar(); } return; }
      if (n === 'descuento') return guardarDescuento(e.target.value);
    });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return lineas.length ? exportar(cfgPlanilla(), ex.dataset.exp, false) : window.FIN.aviso('No hay líneas que exportar');
      const im = e.target.closest('[data-imp]')?.dataset.imp;
      if (im === 'finiquito') return finiquito();
      if (im === 'meses') return exportar(cfgMeses(), 'PDF', false);
      if (im === 'acreditacion') return exportar(cfgAcred(), 'PDF', false);
      const tr = e.target.closest('tr[data-emp]'); if (tr) { selId = Number(tr.dataset.emp); return pintar(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'calcular') return calcular();
      if (a === 'revertir') return revertir();
      let motivo = null;
      if (a === 'ANULAR') { motivo = prompt('Motivo de la anulación:'); if (!motivo) return; } else if (!confirm({ APROBAR: `¿Aprobar la planilla de ${corto}?`, PAGAR: `¿Registrar el pago del ${corto}?` }[a])) return;
      const { error } = await sb.rpc('nom_cambiar_estado_planilla', { p_id: actual.id, p_accion: a, p_motivo: motivo });
      if (error) return window.FIN.aviso(err(error));
      await cargar();
      if (a === 'PAGAR') window.NOM_POLIZA.avisar(pol);
    });
    window.NOM_POLIZA.eventos(cont, ctx, () => pol, () => cargar());
    iniciar();
  }
  window.PANTALLAS['nom-liq-bono14'] = (cont) => liquidacionPrestacion(cont, 'BONO 14');
  window.PANTALLAS['nom-liq-aguinaldo'] = (cont) => liquidacionPrestacion(cont, 'AGUINALDO');

  // ===================== 430 Cambio de estado a empleados =====================
  window.PANTALLAS['nom-cambio-estado'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Cambio de estado a empleados', icono: 'ti-user-check', clase: 'bk-movimientos bm-solo cx-rep ce-pant', grupo: 'Nóminas, Planillas y RRHH · Procesos' });
    const { sb } = ctx;
    const ESTADOS = ['ACTIVO', 'SUSPENDIDO', 'BAJA'];
    const f = { ver: 'TODOS', buscar: '' };
    let B = null, cambios = new Map(), marcados = new Set();
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-user-check'); return; }
      try { B = await baseNomina(ctx); } catch (e) { return faltaScript(ctx, e); }
      cambios = new Map(); marcados = new Set();
      ctx.filtros(`<label class="campo"><span>Mostrar</span><select name="ver">${['TODOS', ...ESTADOS].map((x) => `<option ${f.ver === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <label class="campo"><span>Buscar</span><input type="search" name="buscar" value="${esc(f.buscar)}" placeholder="Código o nombre"></label>`, botonesExp);
      pintar();
    }
    const motivosBaja = () => B.motivos.filter((m) => m.tipo === 'BAJA').map((m) => m.nombre);
    const visibles = () => { const t = f.buscar.trim().toUpperCase(); return B.empleados.filter((e) => (f.ver === 'TODOS' || e.estado === f.ver) && (!t || String(e.codigo) === t || nombre(e).toUpperCase().includes(t))); };
    const nuevo = (e) => cambios.get(e.id) || { estado: e.estado, fecha_baja: e.fecha_baja || '', motivo_baja: e.motivo_baja || '' };
    const cambiado = (e) => { const n = nuevo(e); return n.estado !== e.estado || (n.fecha_baja || '') !== (e.fecha_baja || '') || (n.estado === 'BAJA' && (n.motivo_baja || '') !== (e.motivo_baja || '')); };
    function pintar() {
      const vs = visibles(), mot = motivosBaja(), pend = B.empleados.filter(cambiado).length;
      const cnt = (s) => B.empleados.filter((e) => e.estado === s).length;
      const det = (t, xs, extra = []) => detEmpleados(B, t, xs, [['Unidad organizacional', 'texto', (e) => deptoTxt(B, e.departamento_id)], ['Estado', 'texto', (e) => e.estado], ['Fecha egreso', 'texto', (e) => (e.fecha_baja ? fmt.fechaDia(e.fecha_baja) : '')], ...extra]), de = (t, s) => det(t, B.empleados.filter((e) => e.estado === s));
      ctx.pDet.innerHTML = `<div class="ce-wrap">
        <div class="ec-kpis ce-kpis">${kpi('Empleados', String(B.empleados.length), '', det('Empleados', B.empleados))}${kpi('Activos', String(cnt('ACTIVO')), 'ok', de('Activos', 'ACTIVO'))}${kpi('Suspendidos', String(cnt('SUSPENDIDO')), '', de('Suspendidos', 'SUSPENDIDO'))}${kpi('De baja (ex-empleados)', String(cnt('BAJA')), '', de('De baja (ex-empleados)', 'BAJA'))}${kpi('Cambios por guardar', String(pend), pend ? 'alerta' : '', pend ? det('Cambios por guardar', B.empleados.filter(cambiado), [['Nuevo estado', 'texto', (e) => nuevo(e).estado]]) : null)}</div>
        ${ctx.admin ? `<div class="ce-masivo">
          <span class="ce-sel">${marcados.size} marcado(s)</span>
          <b class="ce-cambiar">Cambiar a:</b>
          <select name="m_estado">${ESTADOS.map((x) => `<option>${x}</option>`).join('')}</select>
          <label class="campo ce-mf"><span>Fecha de egreso</span><input type="date" name="m_fecha" value="${fmt.hoy()}"></label>
          ${mot.length ? `<select name="m_motivo" title="Motivo de baja"><option value="">Motivo de baja…</option>${mot.map((m) => `<option>${esc(m)}</option>`).join('')}</select>` : '<input name="m_motivo" placeholder="Motivo de baja">'}
          <button type="button" class="boton" data-accion="aplicar-marcados" ${marcados.size ? '' : 'disabled'}><i class="ti ti-arrow-right" aria-hidden="true"></i> Aplicar a marcados</button>
          <span class="ce-esp"></span>
          <button type="button" class="boton" data-accion="descartar" ${pend ? '' : 'disabled'}>Descartar</button>
          <button type="button" class="boton primario-sm" data-accion="guardar" ${pend ? '' : 'disabled'}><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar cambios (${pend})</button>
        </div>` : ''}
        <div class="ce-tabla"><table class="tabla-datos"><thead><tr>
          ${ctx.admin ? `<th class="ce-chk"><input type="checkbox" data-todos ${vs.length && vs.every((e) => marcados.has(e.id)) ? 'checked' : ''} aria-label="Marcar todos"></th>` : ''}
          <th>Empleado</th><th>Nombre</th><th>Unidad organizacional</th><th>Estado</th><th>Fecha egreso</th><th class="ce-flecha"></th><th>Nuevo estado</th><th>Fecha egreso</th><th>Motivo de baja</th></tr></thead><tbody>
          ${vs.map((e) => { const n = nuevo(e), c = cambiado(e); return `<tr data-id="${e.id}" class="${c ? 'ce-cambio' : ''}">
            ${ctx.admin ? `<td class="ce-chk"><input type="checkbox" data-marca ${marcados.has(e.id) ? 'checked' : ''} aria-label="Marcar ${esc(nombre(e))}"></td>` : ''}
            <td>${e.codigo}</td><td>${esc(nombre(e))}</td><td>${esc(deptoTxt(B, e.departamento_id))}</td>
            <td><span class="ce-est ce-${e.estado.toLowerCase()}">${e.estado === 'BAJA' ? 'EX-EMPLEADO' : e.estado}</span></td><td>${e.fecha_baja ? fmt.fechaDia(e.fecha_baja) : ''}</td>
            <td class="ce-flecha">${c ? '<i class="ti ti-arrow-right" aria-hidden="true"></i>' : ''}</td>
            <td><select data-c="estado" ${ctx.admin ? '' : 'disabled'}>${ESTADOS.map((x) => `<option ${n.estado === x ? 'selected' : ''}>${x}</option>`).join('')}</select></td>
            <td><input type="date" data-c="fecha_baja" value="${n.fecha_baja || ''}" ${ctx.admin && n.estado === 'BAJA' ? '' : 'disabled'}></td>
            <td>${n.estado === 'BAJA' ? (mot.length ? `<select data-c="motivo_baja" ${ctx.admin ? '' : 'disabled'}><option value=""></option>${[...new Set([...mot, n.motivo_baja].filter(Boolean))].map((m) => `<option ${n.motivo_baja === m ? 'selected' : ''}>${esc(m)}</option>`).join('')}</select>` : `<input data-c="motivo_baja" value="${esc(n.motivo_baja || '')}" ${ctx.admin ? '' : 'disabled'}>`) : ''}</td>
          </tr>`; }).join('') || '<tr><td colspan="10" class="vacio">No hay empleados con ese filtro.</td></tr>'}
        </tbody></table></div>
        <p class="ce-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> Al pasar a <b>BAJA</b> (ex-empleado) se pide la fecha de egreso; al volver a <b>ACTIVO</b> se borra la fecha de egreso. Para pagar la liquidación usa «Liquidación laboral».</p>
      </div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    function poner(e, campo, valor) {
      const n = { ...nuevo(e), [campo]: valor };
      if (campo === 'estado') { if (valor === 'BAJA') n.fecha_baja = n.fecha_baja || e.fecha_baja || fmt.hoy(); else { n.fecha_baja = ''; n.motivo_baja = ''; } }
      cambios.set(e.id, n);
    }
    async function guardar() {
      const ls = B.empleados.filter(cambiado);
      const sinF = ls.filter((e) => nuevo(e).estado === 'BAJA' && !nuevo(e).fecha_baja);
      if (sinF.length) return window.FIN.aviso(`Falta la fecha de egreso de: ${sinF.map((e) => e.codigo).join(', ')}`);
      const mal = ls.filter((e) => nuevo(e).estado === 'BAJA' && nuevo(e).fecha_baja < e.fecha_ingreso);
      if (mal.length) return window.FIN.aviso(`La fecha de egreso es anterior al ingreso en: ${mal.map((e) => e.codigo).join(', ')}`);
      if (!confirm(`¿Cambiar el estado de ${ls.length} empleado(s)?`)) return;
      let ok = 0; const errores = [];
      for (const e of ls) {
        const n = nuevo(e);
        const v = n.estado === 'BAJA' ? { estado: 'BAJA', fecha_baja: n.fecha_baja, motivo_baja: (n.motivo_baja || '').toUpperCase() || null } : { estado: n.estado, fecha_baja: null, motivo_baja: null };
        const { error } = await sb.from('nom_empleados').update(v).eq('id', e.id);
        if (error) errores.push(`${e.codigo}: ${err(error)}`); else ok++;
      }
      window.FIN.aviso(errores.length ? `Guardados ${ok}; con error: ${errores.join(' · ')}` : `Estado cambiado a ${ok} empleado(s)`);
      cargar();
    }
    const cfg = () => ({ titulo: 'Estado de los empleados', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Estados', archivo: 'estado_empleados', parametros: [`Empresa: ${empresaDe(ctx)}`, `Mostrar: ${f.ver}`],
      columnas: [col('Código', 'texto', 8), col('Empleado', 'texto', 34), col('Unidad organizacional', 'texto', 24), col('Estado', 'texto', 13), col('Fecha egreso', 'texto', 12), col('Motivo de baja', 'texto', 24)],
      filas: visibles().map((e) => ({ valores: [String(e.codigo), nombre(e), deptoTxt(B, e.departamento_id), e.estado === 'BAJA' ? 'EX-EMPLEADO' : e.estado, e.fecha_baja ? fmt.fechaDia(e.fecha_baja) : '', e.motivo_baja || ''] })) });

    cont.addEventListener('change', (ev) => {
      const t = ev.target, cm = ctx.cambioOrgLoc(ev); if (cm === 'org' || cm === 'loc') return cargar();
      if (t.name === 'ver') { f.ver = t.value; return pintar(); }
      if (t.matches('[data-todos]')) { visibles().forEach((e) => (t.checked ? marcados.add(e.id) : marcados.delete(e.id))); return pintar(); }
      const tr = t.closest('tr[data-id]'); if (!tr) return;
      const e = B.empleados.find((x) => x.id === Number(tr.dataset.id));
      if (t.matches('[data-marca]')) { t.checked ? marcados.add(e.id) : marcados.delete(e.id); return pintar(); }
      if (t.dataset.c) { poner(e, t.dataset.c, t.value); pintar(); }
    });
    cont.addEventListener('input', (ev) => { if (ev.target.name === 'buscar') { f.buscar = ev.target.value; const p = ev.target.selectionStart; pintar(); const i = cont.querySelector('[name=buscar]'); if (i) { i.focus(); i.setSelectionRange(p, p); } } });
    cont.addEventListener('click', (ev) => {
      const ex = ev.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      const a = ev.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'descartar') { cambios = new Map(); return pintar(); }
      if (a === 'guardar') return guardar();
      if (a === 'aplicar-marcados') {
        const est = cont.querySelector('[name=m_estado]').value, fe = cont.querySelector('[name=m_fecha]').value, mo = cont.querySelector('[name=m_motivo]').value;
        if (est === 'BAJA' && !fe) return window.FIN.aviso('Escribe la fecha de egreso');
        B.empleados.filter((e) => marcados.has(e.id)).forEach((e) => { poner(e, 'estado', est); if (est === 'BAJA') { poner(e, 'fecha_baja', fe); if (mo) poner(e, 'motivo_baja', mo); } });
        marcados = new Set(); return pintar();
      }
    });
    iniciar();
  };
})();
