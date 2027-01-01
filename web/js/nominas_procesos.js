// Nóminas · Procesos nuevos (script 400): provisión mensual de prestaciones, pago bancario, ajuste anual de ISR y cierre de nómina.
(function () {
  const { esc } = window.UI;
  const { montar, fmt } = window.BANCOS;
  const N = window.NOM;
  const { MES, num, r2, q, sum, col, kpi, botonesExp, exportar, tabla, empresaDe, nombre, marca, baseNomina, deptoTxt, leerTodo, periodoFiltros, dm, detLista, detEmpleados, detPartes, detLinea, detPlanilla, planTxt } = N;
  window.PANTALLAS = window.PANTALLAS || {};
  const err = (e) => window.UI.traducirError(e);
  const falta = (ctx, e) => { ctx.pDet.innerHTML = `<p class="vacio">${/nom_(provisiones|cierres|bancos_pago|isr_tablas)|nom_jornadas|cta_prov|prov_pct/.test(e?.message || '') ? 'Falta instalar el script 400 (Nóminas · ampliación) en Supabase.' : esc(err(e))}</p>`; };
  const hoy = new Date();
  const ultimoDia = (a, m) => new Date(a, m, 0).toLocaleDateString('en-CA');

  async function partida(ctx, { anio, mes, descripcion, lineas, origen, ref }) {
    const ls = lineas.filter((l) => r2(l.debe) > 0 || r2(l.haber) > 0).map((l) => ({ ...l, debe: r2(l.debe), haber: r2(l.haber) }));
    const sinCta = ls.filter((l) => !l.cuenta);
    if (sinCta.length) throw new Error(`Falta la cuenta contable en Parámetros de nómina: ${[...new Set(sinCta.map((l) => l.falta))].join(', ')}`);
    const d = r2(sum(ls.map((l) => l.debe))), h = r2(sum(ls.map((l) => l.haber)));
    if (Math.abs(d - h) > 0.004) throw new Error(`La partida no cuadra (debe ${fmt.monto(d)} · haber ${fmt.monto(h)})`);
    const { data, error } = await ctx.sb.rpc('con_generar_partida', { p_loc: ctx.sel.loc, p_anio: anio, p_mes: mes, p_tipo: 'PD', p_descripcion: descripcion, p_lineas: ls.map(({ cuenta, concepto, debe, haber }) => ({ cuenta, concepto, debe, haber })), p_origen: origen, p_ref: ref, p_monto: d });
    if (error) throw error;
    const g = await ctx.sb.from('partidas_generadas').select('partidas!inner(id, numero, estado)').eq('localidad_id', ctx.sel.loc).eq('origen', origen).eq('referencia_id', ref).eq('anio', anio).eq('mes', mes).eq('partidas.estado', 'VIGENTE').limit(1);
    return { id: g.data?.[0]?.partidas?.id || data?.id || null, numero: data?.numero ?? g.data?.[0]?.partidas?.numero };
  }

  // ===================== Provisión de prestaciones =====================
  const CONC = [['indemnizacion', 'Indemnización'], ['aguinaldo', 'Aguinaldo'], ['bono14', 'Bono 14'], ['vacaciones', 'Vacaciones']];
  window.PANTALLAS['nom-provision'] = (cont) => {
    const ctx = montar(cont, { titulo: 'Provisión de prestaciones', icono: 'ti-pig-money', clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: 'Nóminas, Planillas y RRHH · Procesos' });
    const { sb } = ctx;
    const f = { anio: hoy.getFullYear(), mes: hoy.getMonth() + 1 };
    let B = null, provs = [], calc = [], aplicada = null, lineasAp = [];
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-pig-money'); return; }
      try {
        B = await baseNomina(ctx);
        if (!('prov_pct_indemnizacion' in B.par)) throw new Error('prov_pct');
        const r = await sb.from('nom_provisiones').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio).order('mes'); if (r.error) throw r.error; provs = r.data || [];
      } catch (e) { return falta(ctx, e); }
      aplicada = provs.find((p) => p.mes === f.mes && p.estado === 'APLICADA') || null;
      lineasAp = aplicada ? (await sb.from('nom_provision_lineas').select('*').eq('provision_id', aplicada.id)).data || [] : [];
      const fin = ultimoDia(f.anio, f.mes);
      // A destajo: la base es lo ganado en el mes o, sin planilla todavía, su promedio del último año.
      let H; try { H = await window.NOM.historialDestajo(sb, ctx.sel.loc, B.empleados, `${f.anio - 1}-${String(f.mes).padStart(2, '0')}-01`, fin); } catch (e) { return falta(ctx, e); }
      const baseDe = (e) => { if (e.modalidad_pago !== 'DESTAJO') return num(e.salario_base); const h = H.get(e.id) || [], y = h.find((z) => z.anio === f.anio && z.mes === f.mes); return r2(y ? y.salario : window.NOM.salarioMes(e, f.anio, f.mes, h)); };
      calc = B.empleados.filter((e) => !(e.frecuencia_pago === 'QUINCENAL' && B.par.frecuencia !== 'QUINCENAL') && e.fecha_ingreso <= fin && (e.estado !== 'BAJA' || (e.fecha_baja && e.fecha_baja >= `${f.anio}-${String(f.mes).padStart(2, '0')}-01`))).map((e) => {
        const base = baseDe(e), l = { empleado_id: e.id, departamento_id: e.departamento_id, base };
        CONC.forEach(([k]) => { l[k] = r2(base * num(B.par[`prov_pct_${k}`]) / 100); });
        l.total = r2(sum(CONC.map(([k]) => l[k]))); return l;
      });
      ctx.filtros(periodoFiltros(f, false), `${ctx.admin && !aplicada ? '<button type="button" class="boton primario-sm" data-accion="aplicar"><i class="ti ti-check" aria-hidden="true"></i> Aplicar y contabilizar</button>' : ''}${ctx.admin && aplicada ? '<button type="button" class="boton secundario-sm" data-accion="reversar"><i class="ti ti-arrow-back-up" aria-hidden="true"></i> Reversar</button>' : ''}${botonesExp}`);
      pintar();
    }
    const filas = () => (aplicada ? lineasAp : calc);
    // Base y porcentaje de cada provisión. El porcentaje sale de lo guardado: puede ser distinto al de los parámetros de hoy.
    const mesTxt = (m = f.mes) => `${MES[m - 1]} ${f.anio}`, pct = (l, k) => (num(l.base) ? `${r2(num(l[k]) / num(l.base) * 100)} %` : '');
    const detEmp = (l, sub = mesTxt()) => detLista(nombre(B.empleados.find((e) => e.id === l.empleado_id)), CONC, [['Concepto', 'texto', ([, t]) => t], ['Base', 'monto', () => num(l.base), false], ['Porcentaje', 'numero', ([k]) => pct(l, k)], ['Provisión', 'monto', ([k]) => num(l[k])]], { sub });
    const detTodos = (t, ls, sub = mesTxt()) => detEmpleados(B, t, ls, [dm('Salario base', 'base'), ...CONC.map(([k, c]) => dm(c, k)), ['Total', 'monto', (l) => sum(CONC.map(([k]) => num(l[k])))]], { sub, det: (l) => detEmp(l, sub) });
    const detMes = (p) => async () => {
      const ls = await leerTodo(() => sb.from('nom_provision_lineas').select('*').eq('provision_id', p.id).order('id')), D = window.DETALLE;
      return { titulo: `Provisión de ${mesTxt(p.mes)}`, secciones: [detTodos('Empleados', ls, mesTxt(p.mes))(), ...(p.partida_id ? [{ titulo: 'Póliza', columnas: [D.col('Documento'), D.col('Total', 'monto')], filas: [{ valores: ['Partida contable', r2(p.total)], det: D.doc.partida(p.partida_id) }] }] : [])] };
    };
    function cfg() {
      const ls = filas(), emp = (i) => B.empleados.find((e) => e.id === i);
      const tot = { base: 0 }; CONC.forEach(([k]) => { tot[k] = sum(ls.map((l) => num(l[k]))); }); tot.base = sum(ls.map((l) => num(l.base)));
      return { titulo: 'Provisión de prestaciones', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Provision', archivo: `provision_${f.anio}_${f.mes}`,
        parametros: [`Empresa: ${empresaDe(ctx)}`, `Mes: ${MES[f.mes - 1]} ${f.anio}`, `Indemnización ${B.par.prov_pct_indemnizacion} % · Aguinaldo ${B.par.prov_pct_aguinaldo} % · Bono 14 ${B.par.prov_pct_bono14} % · Vacaciones ${B.par.prov_pct_vacaciones} %`, aplicada ? `APLICADA${aplicada.partida_id ? ' y contabilizada' : ''}` : 'Cálculo previo (sin aplicar)'],
        columnas: [col('Código', 'texto', 8), col('Empleado', 'texto', 32), col('Unidad organizacional', 'texto', 20), col('Salario base Q', 'monto', 13), ...CONC.map(([, t]) => col(`${t} Q`, 'monto', 13)), col('Total Q', 'monto', 13)],
        filas: [...ls.map((l) => { const e = emp(l.empleado_id); return { valores: [String(e?.codigo ?? ''), nombre(e), deptoTxt(B, l.departamento_id), r2(l.base), ...CONC.map(([k]) => r2(l[k])), r2(l.total)], det: detEmp(l) }; }),
          { valores: [`Total (${ls.length})`, '', '', r2(tot.base), ...CONC.map(([k]) => r2(tot[k])), r2(sum(CONC.map(([k]) => tot[k])))], tipo: 'total', det: detTodos('Provisión de prestaciones', ls) }], tot };
    }
    function pintar() {
      const c = cfg(), acum = provs.filter((p) => p.estado === 'APLICADA');
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="ec-kpis">${CONC.map(([k, t]) => kpi(t, q(c.tot[k]), '', detEmpleados(B, t, filas(), [['Base', 'monto', (l) => num(l.base)], ['Porcentaje', 'numero', (l) => pct(l, k)], dm('Provisión', k)], { sub: mesTxt(), det: (l) => detEmp(l) }))).join('')}${kpi(`Total del mes ${aplicada ? '(aplicada)' : '(previo)'}`, q(sum(CONC.map(([k]) => c.tot[k]))), 'ec-fin', detTodos('Provisión de prestaciones', filas()))}${kpi(`Acumulado ${f.anio}`, q(sum(acum.map((p) => num(p.total)))), '', detLista('Provisiones del año', acum, [['Mes', 'texto', (p) => mesTxt(p.mes)], ['Empleados', 'numero', (p) => num(p.empleados)], ...CONC.map(([k, t]) => dm(t, k)), dm('Total', 'total')], { vacio: 'No hay provisiones aplicadas en el año.', det: detMes }))}</div>
        <div class="nom-meses">${MES.map((m, i) => { const p = provs.find((x) => x.mes === i + 1 && x.estado === 'APLICADA'); return `<span class="${p ? 'nom-ok' : ''} ${f.mes === i + 1 ? 'nom-act' : ''}" title="${p ? `Aplicada · ${q(p.total)}` : 'Sin provisión'}">${m.slice(0, 3)}</span>`; }).join('')}</div>
        <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Reserva cada mes lo que la empresa debe por prestaciones: gasto contra pasivo (cuentas de Parámetros de nómina). Base: salario ordinario de cada empleado activo en el mes. Al pagar el Bono 14, el aguinaldo o una liquidación, la planilla rebaja estas cuentas de provisión.</p>${tabla(c, false)}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(); if (['anio', 'mes'].includes(e.target.name)) { f[e.target.name] = Number(e.target.value); cargar(); } });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'aplicar') {
        if (!calc.length) return window.FIN.aviso('No hay empleados activos en el mes');
        const c = cfg(), total = r2(sum(CONC.map(([k]) => c.tot[k])));
        const faltan = CONC.filter(([k]) => c.tot[k] > 0).flatMap(([k, t]) => [[`cta_gasto_${k}`, `gasto ${t.toLowerCase()}`], [`cta_prov_${k}`, `provisión ${t.toLowerCase()}`]]).filter(([k]) => !B.par[k]).map(([, t]) => t);
        if (faltan.length) return window.FIN.aviso(`Falta la cuenta contable en Parámetros de nómina: ${faltan.join(', ')}`);
        if (!confirm(`¿Aplicar la provisión de ${MES[f.mes - 1]} ${f.anio} por ${q(total)} y generar su partida?`)) return;
        const r = await sb.from('nom_provisiones').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, anio: f.anio, mes: f.mes, empleados: calc.length, base: r2(c.tot.base), ...Object.fromEntries(CONC.map(([k]) => [k, r2(c.tot[k])])), total }).select('id').single();
        if (r.error) return window.FIN.aviso(/unique|duplicate/i.test(r.error.message) ? 'El mes ya tiene una provisión aplicada' : err(r.error));
        const li = await sb.from('nom_provision_lineas').insert(calc.map((l) => ({ provision_id: r.data.id, ...l })));
        if (li.error) { await sb.from('nom_provisiones').delete().eq('id', r.data.id); return window.FIN.aviso(err(li.error)); }
        try {
          const p = await partida(ctx, { anio: f.anio, mes: f.mes, descripcion: `Provisión de prestaciones laborales de ${MES[f.mes - 1]} ${f.anio}`, origen: 'PROVISIÓN NÓMINA', ref: r.data.id, lineas: [
            ...CONC.map(([k, t]) => ({ cuenta: B.par[`cta_gasto_${k}`], concepto: `Gasto ${t.toLowerCase()} ${MES[f.mes - 1]}`, debe: c.tot[k], haber: 0, falta: `gasto ${t.toLowerCase()}` })),
            ...CONC.map(([k, t]) => ({ cuenta: B.par[`cta_prov_${k}`], concepto: `Provisión ${t.toLowerCase()} ${MES[f.mes - 1]}`, debe: 0, haber: c.tot[k], falta: `provisión ${t.toLowerCase()}` }))] });
          await sb.from('nom_provisiones').update({ partida_id: p.id }).eq('id', r.data.id);
          window.FIN.aviso(`Provisión aplicada · partida ${p.numero ?? ''} en Contabilidad`);
        } catch (x) { window.FIN.aviso(`Provisión aplicada sin partida: ${x.message || err(x)}`); }
        return cargar();
      }
      if (a === 'reversar') {
        const m = prompt(`Motivo para reversar la provisión de ${MES[f.mes - 1]} ${f.anio} (se anula su partida):`); if (!m) return;
        if (aplicada.partida_id) { const { error } = await sb.rpc('cambiar_estado_partida', { p_id: aplicada.partida_id, p_accion: 'ANULAR', p_motivo: m }); if (error && !/anulada/i.test(error.message || '')) return window.FIN.aviso(err(error)); }
        const { error } = await sb.from('nom_provisiones').update({ estado: 'REVERSADA', motivo_reversion: m.trim().toUpperCase() }).eq('id', aplicada.id);
        window.FIN.aviso(error ? err(error) : 'Provisión reversada'); cargar();
      }
    });
    iniciar();
  };

  // ===================== Pago bancario =====================
  window.PANTALLAS['nom-pago-banco'] = (cont) => {
    const ctx = montar(cont, { titulo: 'Pago bancario', icono: 'ti-building-bank', clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: 'Nóminas, Planillas y RRHH · Procesos' });
    const { sb } = ctx;
    const f = { anio: hoy.getFullYear(), pla: '', banco: '' };
    let B = null, plas = [], lineas = [], bancos = [];
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-building-bank'); return; }
      try {
        B = await baseNomina(ctx);
        const r = await sb.from('nom_bancos_pago').select('*').eq('localidad_id', ctx.sel.loc).eq('activo', true).order('codigo'); if (r.error) throw r.error; bancos = r.data || [];
      } catch (e) { return falta(ctx, e); }
      plas = (await sb.from('nom_planillas').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio).in('estado', ['APROBADA', 'PAGADA']).order('numero', { ascending: false })).data || [];
      if (!plas.some((p) => String(p.id) === String(f.pla))) f.pla = plas[0]?.id || '';
      lineas = f.pla ? await leerTodo(() => sb.from('nom_planilla_lineas').select('*').eq('planilla_id', Number(f.pla)).order('id')) : [];
      ctx.filtros(`<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}"></label>
        <label class="campo"><span>Planilla aprobada o pagada</span><select name="pla">${plas.map((p) => `<option value="${p.id}" ${String(f.pla) === String(p.id) ? 'selected' : ''}>No. ${p.numero} · ${p.tipo} · ${MES[p.mes - 1].slice(0, 3)}${p.quincena ? ` Q${p.quincena}` : ''} · ${p.estado}</option>`).join('') || '<option value="">Sin planillas</option>'}</select></label>
        <label class="campo"><span>Banco</span><select name="banco"><option value="">Todos</option>${[...new Set([...bancos.map((b) => b.banco), ...B.empleados.map((e) => e.banco).filter(Boolean)])].map((b) => `<option ${f.banco === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}<option value="__SIN" ${f.banco === '__SIN' ? 'selected' : ''}>Sin cuenta (cheque o efectivo)</option></select></label>`,
        `${f.banco && f.banco !== '__SIN' ? '<button type="button" class="boton primario-sm" data-accion="archivo"><i class="ti ti-file-download" aria-hidden="true"></i> Archivo para el banco</button>' : ''}${botonesExp}`);
      pintar();
    }
    const emp = (i) => B.empleados.find((e) => e.id === i);
    const vis = () => lineas.filter((l) => num(l.liquido) > 0).filter((l) => { const e = emp(l.empleado_id); const tiene = e?.banco && e?.cuenta_bancaria; return !f.banco || (f.banco === '__SIN' ? !tiene : tiene && e.banco === f.banco); });
    function cfg() {
      const ls = vis(), p = plas.find((x) => String(x.id) === String(f.pla));
      return { titulo: 'Pago bancario de planilla', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Pago', archivo: `pago_banco_${p?.numero || ''}`, parametros: [`Empresa: ${empresaDe(ctx)}`, p ? `Planilla No. ${p.numero} · ${p.tipo} · ${MES[p.mes - 1]} ${p.anio}` : '', `Banco: ${f.banco === '__SIN' ? 'sin cuenta' : f.banco || 'todos'}`],
        columnas: [col('Código', 'texto', 8), col('Empleado', 'texto', 32), col('DPI', 'texto', 15), col('Banco', 'texto', 18), col('Tipo de cuenta', 'texto', 11), col('Cuenta', 'texto', 16), col('Líquido Q', 'monto', 13)],
        filas: [...ls.map((l) => { const e = emp(l.empleado_id); return { valores: [String(e?.codigo ?? ''), nombre(e), e?.dpi || '', e?.banco || 'SIN CUENTA', e?.tipo_cuenta || '', e?.cuenta_bancaria || '', r2(l.liquido)], resaltar: !e?.cuenta_bancaria, det: detLinea(B, l, p) }; }), { valores: [`Total (${ls.length})`, '', '', '', '', '', r2(sum(ls.map((l) => l.liquido)))], tipo: 'total', det: detPagos('Total a acreditar', ls) }], vacio: 'Sin pagos con esos filtros.' };
    }
    const detPagos = (t, ls) => { const p = plas.find((x) => String(x.id) === String(f.pla)); return detEmpleados(B, t, ls, [['Banco', 'texto', (l) => emp(l.empleado_id)?.banco || 'SIN CUENTA'], ['Cuenta', 'texto', (l) => emp(l.empleado_id)?.cuenta_bancaria || ''], dm('Líquido', 'liquido')], { sub: planTxt(p), det: (l) => detLinea(B, l, p) }); };
    function pintar() {
      const ls = lineas.filter((l) => num(l.liquido) > 0), porB = new Map();
      ls.forEach((l) => { const e = emp(l.empleado_id), k = e?.banco && e?.cuenta_bancaria ? e.banco : 'SIN CUENTA'; const a = porB.get(k) || { n: 0, m: 0, ls: [] }; a.n += 1; a.ls.push(l); a.m += num(l.liquido); porB.set(k, a); });
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="ec-kpis">${[...porB.entries()].map(([b, a]) => kpi(`${b} · ${a.n} empleado(s)`, q(a.m), b === 'SIN CUENTA' ? 'ec-alerta' : '', detPagos(b, a.ls))).join('')}${kpi('Total a acreditar', q(sum(ls.map((l) => l.liquido))), 'ec-fin', detPagos('Total a acreditar', ls))}</div>
        <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Elige el banco para descargar el archivo de acreditamiento con el formato de Catálogos › Bancos para el pago (columnas: cuenta, nombre, monto, DPI). Los empleados sin cuenta se pagan con cheque o efectivo.${bancos.length ? '' : ' <b>Todavía no hay bancos para el pago configurados.</b>'}</p>${tabla(cfg(), false)}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    function archivo() {
      const bk = bancos.find((b) => b.banco === f.banco) || { formato: 'CSV', separador: ',', encabezado: true };
      const ls = vis(), p = plas.find((x) => String(x.id) === String(f.pla));
      if (!ls.length) return window.FIN.aviso('No hay pagos para ese banco');
      if (bk.formato === 'EXCEL') { const c = cfg(); c.filas = c.filas.filter((r) => r.tipo !== 'total'); return exportar(c, 'EXCEL', false); }
      const sep = bk.formato === 'TXT' ? (bk.separador || '|') : (bk.separador || ',');
      const limpia = (s) => String(s ?? '').replace(new RegExp(`[${sep.replace(/[\\\]^-]/g, '\\$&')}\\r\\n"]`, 'g'), ' ').trim();
      const filas = ls.map((l) => { const e = emp(l.empleado_id); return [limpia(e.cuenta_bancaria), limpia(nombre(e)), r2(l.liquido).toFixed(2), limpia(e.dpi)].join(sep); });
      const txt = [...(bk.encabezado ? [['CUENTA', 'NOMBRE', 'MONTO', 'DPI'].join(sep)] : []), ...filas].join('\r\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' }));
      a.download = `pago_${f.banco.replace(/\W+/g, '_').toLowerCase()}_planilla_${p?.numero}.${bk.formato === 'TXT' ? 'txt' : 'csv'}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      window.FIN.aviso(`Archivo con ${ls.length} pago(s) por ${q(sum(ls.map((l) => l.liquido)))}`);
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(); if (['anio', 'pla', 'banco'].includes(e.target.name)) { f[e.target.name] = e.target.name === 'anio' ? Number(e.target.value) : e.target.value; cargar(); } });
    cont.addEventListener('click', (e) => { const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false); if (e.target.closest('[data-accion="archivo"]')) archivo(); });
    iniciar();
  };

  // ===================== Ajuste anual de ISR =====================
  window.PANTALLAS['nom-ajuste-isr'] = (cont) => {
    const ctx = montar(cont, { titulo: 'Ajuste anual de ISR', icono: 'ti-receipt-tax', clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: 'Nóminas, Planillas y RRHH · Procesos' });
    const { sb } = ctx;
    const f = { anio: hoy.getFullYear() };
    let B = null, R = [], novsYa = [], tablaIsr = null; const S = {};
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-receipt-tax'); return; }
      try { B = await baseNomina(ctx); const t = await sb.from('nom_isr_tablas').select('*').eq('anio', f.anio).maybeSingle(); if (t.error) throw t.error; tablaIsr = t.data; } catch (e) { return falta(ctx, e); }
      const par = S.par = N.parPeriodo(B.par, { isr: tablaIsr });
      const plas = (await sb.from('nom_planillas').select('id, tipo, mes').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio).in('estado', ['APROBADA', 'PAGADA'])).data || [];
      const ls = plas.length ? await leerTodo(() => sb.from('nom_planilla_lineas').select('empleado_id, isr, igss_laboral, total_ingresos, bonificacion, detalle').in('planilla_id', plas.map((p) => p.id))) : [];
      novsYa = ((await sb.from('nom_novedades').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio).eq('mes', 12).eq('clase', 'AJUSTE ISR')).data || []);
      const porE = new Map(), ult = new Map(), mesDe = new Map(plas.map((p) => [p.id, p]));
      ls.forEach((l) => { const p = mesDe.get(l.planilla_id); if (p?.tipo === 'ORDINARIA' && (!ult.has(l.empleado_id) || ult.get(l.empleado_id).mes <= p.mes)) ult.set(l.empleado_id, { mes: p.mes, l }); });
      // Sin planilla ordinaria de diciembre: se proyecta diciembre con la última planilla ordinaria de cada empleado activo.
      S.proyecta = !plas.some((p) => p.tipo === 'ORDINARIA' && p.mes === 12);
      ls.forEach((l) => { const a = porE.get(l.empleado_id) || { afecto: 0, igss: 0, ret: 0 }; a.afecto += num(l.detalle?.afecto_isr ?? (num(l.total_ingresos) - num(l.bonificacion))); a.igss += num(l.igss_laboral); a.ret += num(l.isr) - num(l.detalle?.devolucion_isr); porE.set(l.empleado_id, a); });
      if (S.proyecta) ult.forEach(({ l }, id) => { const e = B.empleados.find((x) => x.id === id), a = porE.get(id); if (!a || !e || e.estado === 'BAJA') return; a.afecto += num(l.detalle?.afecto_isr); a.igss += num(l.igss_laboral); a.ret += num(l.isr) - num(l.detalle?.ajuste_isr) + num(l.detalle?.devolucion_isr); });
      R = [...porE.entries()].map(([id, a]) => {
        const imp = Math.max(0, a.afecto - num(par.isr_deduccion_personal) - a.igss), lim = num(par.isr_limite_tramo);
        const anual = imp <= lim ? imp * num(par.isr_tasa_1) / 100 : lim * num(par.isr_tasa_1) / 100 + (imp - lim) * num(par.isr_tasa_2) / 100;
        const ya = novsYa.find((n) => n.empleado_id === id);
        return { id, afecto: r2(a.afecto), igss: r2(a.igss), imponible: r2(imp), anual: r2(anual), retenido: r2(a.ret), dif: r2(anual - a.ret), ya };
      }).sort((x, y) => y.dif - x.dif);
      ctx.filtros(`<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}"></label>`, `${ctx.admin ? '<button type="button" class="boton primario-sm" data-accion="generar"><i class="ti ti-adjustments" aria-hidden="true"></i> Generar ajustes en diciembre</button>' : ''}${botonesExp}`);
      pintar();
    }
    const emp = (i) => B.empleados.find((e) => e.id === i);
    // Cómo sale la diferencia de un empleado: renta imponible, impuesto por tramo y lo retenido.
    const detIsr = (r) => () => {
      const p = S.par, sub = `${nombre(emp(r.id))} · Año ${f.anio}`, ded = num(p.isr_deduccion_personal), lim = num(p.isr_limite_tramo), bruta = r.afecto - ded - r.igss, uno = Math.min(r.imponible, lim), dos = Math.max(0, r.imponible - lim);
      return { titulo: 'Ajuste anual de ISR', sub, secciones: [detPartes('Renta imponible', [['Renta afecta', S.proyecta ? 'Planillas del año (con la proyección de diciembre, si aplica)' : 'Planillas del año', r.afecto], ['(−) Deducción personal', '', -ded], ['(−) IGSS laboral', '', -r.igss], ['Sin renta imponible', 'Las deducciones son mayores que la renta', bruta < 0 ? -bruta : 0]], { total: r.imponible })(),
        detPartes('ISR del año', [['Primer tramo', `${num(p.isr_tasa_1)} % de Q ${fmt.monto(uno)}`, uno * num(p.isr_tasa_1) / 100], ['Excedente', `${num(p.isr_tasa_2)} % de Q ${fmt.monto(dos)}`, dos * num(p.isr_tasa_2) / 100]], { total: r.anual })(),
        detPartes('Diferencia', [['ISR del año', '', r.anual], ['(−) Retenido', '', -r.retenido]], { total: r.dif })()] };
    };
    const detIsrs = (t, xs) => detEmpleados(B, t, xs, [dm('Renta imponible', 'imponible'), dm('ISR del año', 'anual'), dm('Retenido', 'retenido'), dm('Diferencia', 'dif')], { sub: `Año ${f.anio}`, det: detIsr });
    const cfg = () => ({ titulo: `Ajuste anual de ISR ${f.anio}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Ajuste ISR', archivo: `ajuste_isr_${f.anio}`, parametros: [`Empresa: ${empresaDe(ctx)}`, tablaIsr ? `Tabla ${f.anio}: deducción ${q(tablaIsr.deduccion_personal)} · ${tablaIsr.tasa_1} % hasta ${q(tablaIsr.limite_tramo)} · ${tablaIsr.tasa_2} % excedente` : 'Parámetros de la empresa'],
      columnas: [col('Código', 'texto', 8), col('Empleado', 'texto', 32), col('Renta afecta Q', 'monto', 14), col('IGSS laboral Q', 'monto', 12), col('Renta imponible Q', 'monto', 14), col('ISR del año Q', 'monto', 12), col('Retenido Q', 'monto', 12), col('Diferencia Q', 'monto', 12), col('Ajuste en diciembre', 'texto', 14)],
      filas: R.map((r) => { const e = emp(r.id); return { valores: [String(e?.codigo ?? ''), nombre(e), r.afecto, r.igss, r.imponible, r.anual, r.retenido, r.dif, r.ya ? `¤${r.ya.planilla_id ? 'APLICADO' : 'PENDIENTE'}` : ''], resaltar: Math.abs(r.dif) > 0.5 && !r.ya, det: detIsr(r) }; }), vacio: 'Sin planillas aprobadas o pagadas en el año.' });
    function pintar() {
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="ec-kpis">${kpi('ISR del año', q(sum(R.map((r) => r.anual))), '', detIsrs('ISR del año', R))}${kpi('Retenido', q(sum(R.map((r) => r.retenido))), '', detIsrs('Retenido', R))}${kpi('Por retener (falta)', q(sum(R.filter((r) => r.dif > 0).map((r) => r.dif))), 'ec-fin', detIsrs('Por retener (falta)', R.filter((r) => r.dif > 0)))}${kpi('Retenido de más (devolver)', q(-sum(R.filter((r) => r.dif < 0).map((r) => r.dif))), '', detIsrs('Retenido de más (devolver)', R.filter((r) => r.dif < 0)))}</div>
        <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Recalcula el ISR del año de cada empleado con todo lo devengado (Decreto 10-2012, art. 72) y lo compara con lo retenido. «Generar ajustes» crea en diciembre una novedad «AJUSTE ISR» por la diferencia: positiva se retiene, negativa se devuelve en la planilla de diciembre. Calcula la planilla de diciembre después.${S.proyecta ? ' <b>Diciembre todavía no tiene planilla: se proyecta con la última planilla ordinaria de cada empleado activo.</b>' : ''}</p>${tabla(cfg(), false)}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(); if (e.target.name === 'anio') { f.anio = Number(e.target.value); cargar(); } });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      if (!e.target.closest('[data-accion="generar"]')) return;
      const nuevos = R.filter((r) => Math.abs(r.dif) > 0.5 && !r.ya && emp(r.id)?.estado !== 'BAJA');
      if (!nuevos.length) return window.FIN.aviso('No hay diferencias pendientes de ajustar');
      if (!confirm(`¿Crear ${nuevos.length} novedad(es) «AJUSTE ISR» en diciembre ${f.anio} por ${q(sum(nuevos.map((r) => r.dif)))} en total?`)) return;
      const { error } = await sb.from('nom_novedades').insert(nuevos.map((r) => ({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, empleado_id: r.id, anio: f.anio, mes: 12, quincena: 0, clase: 'AJUSTE ISR', cantidad: 1, monto: r.dif, descripcion: `AJUSTE ANUAL DE ISR ${f.anio}` })));
      window.FIN.aviso(error ? err(error) : `${nuevos.length} ajuste(s) creados en Novedades de diciembre`); cargar();
    });
    iniciar();
  };

  // ===================== Cierre de nómina =====================
  window.PANTALLAS['nom-cierre'] = (cont) => {
    const ctx = montar(cont, { titulo: 'Cierre de nómina', icono: 'ti-lock', clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: 'Nóminas, Planillas y RRHH · Procesos' });
    const { sb } = ctx;
    const f = { anio: hoy.getFullYear(), mes: hoy.getMonth() + 1 };
    let cierres = [], chk = [], resumen = {}, plasMes = [];
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-lock'); return; }
      try { const r = await sb.from('nom_cierres').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio).order('mes'); if (r.error) throw r.error; cierres = r.data || []; } catch (e) { return falta(ctx, e); }
      const [p, n, pv] = await Promise.all([sb.from('nom_planillas').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio).eq('mes', f.mes), sb.from('nom_novedades').select('id, planilla_id').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio).eq('mes', f.mes), sb.from('nom_provisiones').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio).eq('mes', f.mes).eq('estado', 'APLICADA')]);
      const plas = (p.data || []).filter((x) => x.estado !== 'ANULADA'), ord = plas.filter((x) => x.tipo === 'ORDINARIA');
      const pend = (n.data || []).filter((x) => !x.planilla_id).length;
      plasMes = plas;
      resumen = { empleados: Math.max(0, ...ord.map((x) => x.empleados || 0)), total_ingresos: r2(sum(plas.map((x) => num(x.total_ingresos)))), total_liquido: r2(sum(plas.map((x) => num(x.total_liquido)))), total_patronal: r2(sum(plas.map((x) => num(x.total_igss_patronal)))), provision: r2(sum((pv.data || []).map((x) => num(x.total)))) };
      chk = [
        [ord.length > 0, 'Planilla ordinaria del mes calculada', `${ord.length} planilla(s)`],
        [plas.every((x) => x.estado === 'PAGADA'), 'Todas las planillas del mes pagadas', plas.filter((x) => x.estado !== 'PAGADA').map((x) => `No. ${x.numero} ${x.estado.toLowerCase()}`).join(', ') || 'sí'],
        [plas.every((x) => x.partida_id), 'Planillas contabilizadas (partida generada)', plas.filter((x) => !x.partida_id).map((x) => `No. ${x.numero}`).join(', ') || 'sí'],
        [pend === 0, 'Novedades del mes aplicadas a una planilla', pend ? `${pend} pendiente(s)` : 'sí'],
        [(pv.data || []).length > 0, 'Provisión de prestaciones aplicada', (pv.data || []).length ? q(resumen.provision) : 'no (opcional)', true]];
      const c = cierres.find((x) => x.mes === f.mes);
      ctx.filtros(periodoFiltros(f, false), `${ctx.admin && c?.estado !== 'CERRADO' ? '<button type="button" class="boton primario-sm" data-accion="cerrar"><i class="ti ti-lock" aria-hidden="true"></i> Cerrar el mes</button>' : ''}${ctx.admin && c?.estado === 'CERRADO' ? '<button type="button" class="boton secundario-sm" data-accion="reabrir"><i class="ti ti-lock-open" aria-hidden="true"></i> Reabrir</button>' : ''}`);
      pintar();
    }
    function pintar() {
      const c = cierres.find((x) => x.mes === f.mes);
      const op = { sub: `${MES[f.mes - 1]} ${f.anio}`, vacio: 'No hay planillas en el mes.', det: (p) => detPlanilla(ctx, p) }, cPla = ['Planilla', 'texto', planTxt], ord = plasMes.filter((p) => p.tipo === 'ORDINARIA');
      const dPla = (t, k) => detLista(t, plasMes, [cPla, ['Estado', 'texto', (p) => p.estado], ['Empleados', 'numero', (p) => num(p.empleados)], dm(t, k)], op);
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="ec-kpis">${kpi('Estado del mes', c ? c.estado : 'ABIERTO', c?.estado === 'CERRADO' ? 'ec-fin' : '')}${kpi('Empleados', resumen.empleados, '', detLista('Empleados', ord, [cPla, ['Empleados', 'numero', (p) => num(p.empleados)]], { ...op, nota: ord.length > 1 ? 'Se toma la planilla ordinaria con más empleados.' : '' }))}${kpi('Devengado', q(resumen.total_ingresos), '', dPla('Devengado', 'total_ingresos'))}${kpi('Líquido pagado', q(resumen.total_liquido), '', dPla('Líquido', 'total_liquido'))}${kpi('Cuota patronal', q(resumen.total_patronal), '', dPla('Cuota patronal', 'total_igss_patronal'))}</div>
        <div class="nom-meses">${MES.map((m, i) => { const x = cierres.find((y) => y.mes === i + 1); return `<span class="${x?.estado === 'CERRADO' ? 'nom-ok' : ''} ${f.mes === i + 1 ? 'nom-act' : ''}" title="${x ? x.estado : 'ABIERTO'}">${x?.estado === 'CERRADO' ? '<i class="ti ti-lock" aria-hidden="true"></i> ' : ''}${m.slice(0, 3)}</span>`; }).join('')}</div>
        <h4 class="af-h"><i class="ti ti-list-check" aria-hidden="true"></i> Revisión antes de cerrar ${MES[f.mes - 1]} ${f.anio}</h4>
        <ul class="nom-chk">${chk.map(([ok, t, d, opc]) => `<li class="${ok ? 'nom-si' : opc ? 'nom-opc' : 'nom-no'}"><i class="ti ${ok ? 'ti-circle-check' : opc ? 'ti-info-circle' : 'ti-alert-triangle'}" aria-hidden="true"></i> <b>${t}</b> <small>${esc(d)}</small></li>`).join('')}</ul>
        ${c ? `<p class="af-nota"><i class="ti ti-history" aria-hidden="true"></i> ${c.estado === 'CERRADO' ? 'Cerrado' : 'Reabierto'} por ${esc(c.modificado_por_nombre || c.creado_por_nombre || '—')}${c.motivo_reapertura ? ` · motivo: ${esc(c.motivo_reapertura)}` : ''}</p>` : ''}
        <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Un mes cerrado no acepta novedades, planillas, acciones de personal, suspensiones ni provisiones con fecha de ese mes. Si hay que corregir algo, reábrelo escribiendo el motivo (queda en la bitácora).</p></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(); if (['anio', 'mes'].includes(e.target.name)) { f[e.target.name] = Number(e.target.value); cargar(); } });
    cont.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      const c = cierres.find((x) => x.mes === f.mes);
      if (a === 'cerrar') {
        const malos = chk.filter(([ok, , , opc]) => !ok && !opc);
        if (malos.length && !confirm(`Hay ${malos.length} punto(s) pendientes:\n${malos.map(([, t, d]) => `• ${t}: ${d}`).join('\n')}\n\n¿Cerrar ${MES[f.mes - 1]} ${f.anio} de todas formas?`)) return;
        if (!malos.length && !confirm(`¿Cerrar la nómina de ${MES[f.mes - 1]} ${f.anio}?`)) return;
        const v = { estado: 'CERRADO', ...resumen, motivo_reapertura: null };
        const { error } = c ? await sb.from('nom_cierres').update(v).eq('id', c.id) : await sb.from('nom_cierres').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, anio: f.anio, mes: f.mes, ...v });
        window.FIN.aviso(error ? err(error) : `Nómina de ${MES[f.mes - 1]} ${f.anio} cerrada`); return cargar();
      }
      if (a === 'reabrir') {
        const m = prompt(`Motivo para reabrir ${MES[f.mes - 1]} ${f.anio}:`); if (!m) return;
        const { error } = await sb.from('nom_cierres').update({ estado: 'REABIERTO', motivo_reapertura: m.trim().toUpperCase() }).eq('id', c.id);
        window.FIN.aviso(error ? err(error) : 'Mes reabierto'); cargar();
      }
    });
    iniciar();
  };
  void marca;
})();
