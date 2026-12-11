// Nóminas · Reportes nuevos (script 400): tablero de personal, Informe del Empleador, constancias y pendientes (vacaciones y préstamos).
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  const N = window.NOM;
  const { MES, M3, num, r2, q, sum, col, kpi, G, botonesExp, exportar, tabla, empresaDe, nombre, dias, baseNomina, deptoTxt, leerTodo, faltaScript } = N;
  window.PANTALLAS = window.PANTALLAS || {};
  const hoy = new Date();
  const antig = (e, al) => Math.max(0, (new Date(`${al}T12:00:00`) - new Date(`${e.fecha_ingreso}T12:00:00`)) / (365.25 * 864e5));
  const puesto = (B, e) => B.puestos.find((p) => p.id === e?.puesto_id)?.nombre || '';
  async function lineasAnio(ctx, anio) {
    const plas = (await ctx.sb.from('nom_planillas').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', anio).in('estado', ['APROBADA', 'PAGADA'])).data || [];
    const ls = plas.length ? await leerTodo(() => ctx.sb.from('nom_planilla_lineas').select('*').in('planilla_id', plas.map((p) => p.id)).order('id')) : [];
    const pm = new Map(plas.map((p) => [p.id, p]));
    return ls.map((l) => ({ ...l, p: pm.get(l.planilla_id) }));
  }

  // Estructura común de los reportes de esta sección.
  function reporte(cont, op) {
    const ctx = montar(cont, { titulo: op.titulo, icono: op.icono, clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: 'Nóminas · Reportes' });
    const f = { anio: hoy.getFullYear(), graficas: true, ...(op.f || {}) };
    const S = { B: null };
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', op.icono); return; }
      try { S.B = await baseNomina(ctx); await op.cargar(ctx, f, S); } catch (e) { return faltaScript(ctx, e); }
      ctx.filtros(op.filtros(f, S), `${op.botones ? op.botones(f, S, ctx) : ''}${botonesExp}`);
      pintar();
    }
    function pintar() {
      const c = op.cfg(ctx, f, S);
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico">${op.kpis ? `<div class="ec-kpis">${op.kpis(f, S).map(([t, v, k]) => kpi(t, v, k)).join('')}</div>` : ''}${op.guia ? `<p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> ${op.guia}</p>` : ''}${tabla(c, f.graficas)}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar();
      const n = e.target.name; if (!n || !e.target.closest('.bk-filtros')) return;
      f[n] = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'number' ? Number(e.target.value) : e.target.value;
      if ((op.recargar || ['anio']).includes(n)) cargar(); else pintar();
    });
    cont.addEventListener('click', (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(op.cfg(ctx, f, S), ex.dataset.exp, f.graficas);
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (a && op.acciones?.[a]) op.acciones[a](ctx, f, S);
    });
    iniciar();
  }
  const anioF = (f) => `<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}" min="2000" max="2999"></label>`;
  const graf = (f) => `<label class="pc-check"><input type="checkbox" name="graficas" ${f.graficas ? 'checked' : ''}> Gráficas</label>`;

  // ===================== Tablero de personal =====================
  window.PANTALLAS['nom-tablero'] = (cont) => reporte(cont, {
    titulo: 'Tablero de personal', icono: 'ti-layout-dashboard',
    async cargar(ctx, f, S) { S.ls = await lineasAnio(ctx, f.anio); },
    filtros: (f) => `${anioF(f)}${graf(f)}`,
    kpis(f, S) {
      const act = S.B.empleados.filter((e) => e.estado !== 'BAJA'), al = `${f.anio}-12-31` < fmt.hoy() ? `${f.anio}-12-31` : fmt.hoy();
      const altas = S.B.empleados.filter((e) => e.fecha_ingreso?.startsWith(String(f.anio))).length, bajas = S.B.empleados.filter((e) => e.fecha_baja?.startsWith(String(f.anio))).length;
      const prom = (act.length + bajas) ? bajas / ((act.length + bajas) || 1) * 100 : 0;
      const costo = sum(S.ls.map((l) => num(l.total_ingresos) + num(l.igss_patronal)));
      return [['Empleados activos', act.length, 'ec-fin'], ['Altas del año', altas], ['Bajas del año', bajas], ['Rotación', `${prom.toFixed(1)} %`], ['Salario promedio', q(act.length ? sum(act.map((e) => num(e.salario_base))) / act.length : 0)], ['Antigüedad promedio', `${(act.length ? sum(act.map((e) => antig(e, al))) / act.length : 0).toFixed(1)} años`], [`Costo de personal ${f.anio}`, q(costo)]];
    },
    cfg(ctx, f, S) {
      const B = S.B, act = B.empleados.filter((e) => e.estado !== 'BAJA');
      const porD = new Map(); act.forEach((e) => { const k = e.departamento_id || 0; const a = porD.get(k) || { n: 0, s: 0, h: 0, m: 0 }; a.n += 1; a.s += num(e.salario_base); if (e.genero === 'M') a.h += 1; if (e.genero === 'F') a.m += 1; porD.set(k, a); });
      const costoM = Array(12).fill(0); S.ls.forEach((l) => { costoM[l.p.mes - 1] += num(l.total_ingresos) + num(l.igss_patronal); });
      const rangos = [['Menos de 1 año', 0, 1], ['1 a 3 años', 1, 3], ['3 a 5 años', 3, 5], ['5 a 10 años', 5, 10], ['Más de 10 años', 10, 99]];
      const filas = [...porD.entries()].map(([d, a]) => ({ valores: [deptoTxt(B, d), a.n, a.h, a.m, r2(a.s), r2(a.s / a.n)] })).sort((x, y) => y.valores[1] - x.valores[1]);
      filas.push({ valores: ['Total', act.length, sum([...porD.values()].map((a) => a.h)), sum([...porD.values()].map((a) => a.m)), r2(sum(act.map((e) => num(e.salario_base)))), r2(act.length ? sum(act.map((e) => num(e.salario_base))) / act.length : 0)], tipo: 'total' });
      return { titulo: `Tablero de personal ${f.anio}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Tablero', archivo: `tablero_personal_${f.anio}`, parametros: [`Empresa: ${empresaDe(ctx)}`, `Año ${f.anio}`],
        columnas: [col('Unidad organizacional', 'texto', 28), col('Empleados', 'numero', 10), col('Hombres', 'numero', 9), col('Mujeres', 'numero', 9), col('Planilla mensual Q', 'monto', 15), col('Salario promedio Q', 'monto', 15)], filas,
        graficas: [G().columnas('Costo de personal por mes (Q)', M3, [{ nombre: 'Costo', color: G().COLORES.AZUL, valores: costoM.map(r2) }]),
          G().barras('Empleados por departamento', [...porD.entries()].map(([d, a]) => ({ etiqueta: deptoTxt(B, d), valor: a.n, texto: String(a.n) })).sort((a, b) => b.valor - a.valor)),
          G().barras('Antigüedad del personal activo', rangos.map(([t, a, b]) => { const n = act.filter((e) => { const x = antig(e, fmt.hoy()); return x >= a && x < b; }).length; return { etiqueta: t, valor: n, texto: String(n) }; }), G().COLORES.VERDE)] };
    }
  });

  // ===================== Informe del Empleador =====================
  window.PANTALLAS['nom-informe-empleador'] = (cont) => reporte(cont, {
    titulo: 'Informe del Empleador', icono: 'ti-file-certificate', f: { anio: hoy.getFullYear() - 1, graficas: false },
    async cargar(ctx, f, S) { S.ls = await lineasAnio(ctx, f.anio); },
    filtros: (f) => anioF(f),
    guia: 'Datos del Informe del Empleador que se presenta al Ministerio de Trabajo cada año (Código de Trabajo art. 61 literal a): un renglón por cada trabajador que laboró en el año, con sus datos personales y lo devengado. Descárgalo en Excel y cópialo al formato del Ministerio. Los datos marcados en amarillo están incompletos en la ficha del empleado.',
    kpis(f, S) { const ids = new Set(S.ls.map((l) => l.empleado_id)); return [['Trabajadores en el año', ids.size, 'ec-fin'], ['Total devengado', q(sum(S.ls.map((l) => l.total_ingresos)))], ['Fichas incompletas', [...ids].filter((i) => { const e = S.B.empleados.find((x) => x.id === i); return !e?.dpi || !e?.fecha_nacimiento || !e?.genero || !e?.escolaridad; }).length]]; },
    cfg(ctx, f, S) {
      const B = S.B, ini = `${f.anio}-01-01`, fin = `${f.anio}-12-31`;
      const por = new Map();
      S.ls.forEach((l) => {
        const a = por.get(l.empleado_id) || { ord: 0, hx: 0, mhx: 0, ag: 0, b14: 0, vac: 0, bon: 0, otros: 0, ind: 0 };
        if (l.p.tipo === 'ORDINARIA') { a.ord += num(l.salario); a.hx += num(l.horas_extra); a.mhx += num(l.monto_horas_extra); a.bon += num(l.bonificacion); a.otros += num(l.otros_ingresos); }
        else if (l.p.tipo === 'AGUINALDO') a.ag += num(l.prestaciones) || num(l.total_ingresos);
        else if (l.p.tipo === 'BONO 14') a.b14 += num(l.prestaciones) || num(l.total_ingresos);
        else { const d = l.detalle || {}; a.ord += num(l.salario); a.ag += num(d.aguinaldo); a.b14 += num(d.bono14); a.vac += num(d.vacaciones); a.ind += num(d.indemnizacion); a.bon += num(l.bonificacion); }
        por.set(l.empleado_id, a);
      });
      const filas = [...por.entries()].map(([id, a]) => {
        const e = B.empleados.find((x) => x.id === id) || {}, de = e.fecha_ingreso > ini ? e.fecha_ingreso : ini, al = e.fecha_baja && e.fecha_baja < fin ? e.fecha_baja : fin;
        const total = a.ord + a.mhx + a.ag + a.b14 + a.vac + a.bon + a.otros + a.ind;
        return { valores: [String(e.codigo ?? ''), e.apellidos || '', e.nombres || '', e.genero || '', e.nacionalidad || '', e.dpi || '', fmt.fechaDia(e.fecha_nacimiento), e.estado_civil || '', num(e.hijos), e.escolaridad || '', e.profesion || '', e.pueblo || '', e.idioma || '', e.discapacidad ? 'SÍ' : 'NO', puesto(B, e), e.jornada || '', e.tipo_contrato || '', fmt.fechaDia(e.fecha_ingreso), fmt.fechaDia(e.fecha_baja), al >= de ? dias(de, al) : 0, r2(a.ord), r2(a.hx), r2(a.mhx), r2(a.ag), r2(a.b14), r2(a.vac), r2(a.ind), r2(a.bon + a.otros), r2(total)], resaltar: !e.dpi || !e.fecha_nacimiento || !e.genero || !e.escolaridad };
      }).sort((x, y) => x.valores[1].localeCompare(y.valores[1]));
      return { titulo: `Informe del Empleador ${f.anio}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: `Informe ${f.anio}`, archivo: `informe_empleador_${f.anio}`, parametros: [`Empresa: ${empresaDe(ctx)}`, `Año ${f.anio}`, 'Código de Trabajo art. 61 literal a'], vacio: 'Sin planillas aprobadas o pagadas en el año.',
        columnas: [col('Código', 'texto', 7), col('Apellidos', 'texto', 20), col('Nombres', 'texto', 20), col('Sexo', 'texto', 5), col('Nacionalidad', 'texto', 12), col('DPI', 'texto', 15), col('Nacimiento', 'texto', 11), col('Estado civil', 'texto', 11), col('Hijos', 'numero', 5), col('Escolaridad', 'texto', 13), col('Profesión', 'texto', 14), col('Pueblo', 'texto', 10), col('Idioma', 'texto', 10), col('Discapacidad', 'texto', 7), col('Puesto', 'texto', 18), col('Jornada', 'texto', 9), col('Contrato', 'texto', 11), col('Ingreso', 'texto', 11), col('Baja', 'texto', 11), col('Días laborados', 'numero', 8),
          col('Salario ordinario Q', 'monto', 13), col('Horas extra', 'numero', 7), col('Monto horas extra Q', 'monto', 12), col('Aguinaldo Q', 'monto', 12), col('Bono 14 Q', 'monto', 12), col('Vacaciones Q', 'monto', 11), col('Indemnización Q', 'monto', 12), col('Bonificación y otros Q', 'monto', 13), col('Total devengado Q', 'monto', 14)], filas };
    }
  });

  // ===================== Constancias =====================
  const TIPOS = [['TRABAJO', 'Constancia de trabajo'], ['INGRESOS', 'Constancia de ingresos'], ['ISR', 'Constancia de retención de ISR']];
  const letras = (n) => { try { return window.BANCOS.enLetras ? window.BANCOS.enLetras(n) : ''; } catch (e) { return ''; } };
  window.PANTALLAS['nom-constancias'] = (cont) => reporte(cont, {
    titulo: 'Constancias', icono: 'ti-certificate', f: { tipo: 'TRABAJO', empleado: '', graficas: false }, recargar: ['anio'],
    async cargar(ctx, f, S) { S.ls = await lineasAnio(ctx, f.anio); if (!S.B.empleados.some((e) => String(e.id) === String(f.empleado))) f.empleado = String(S.B.empleados.find((e) => e.estado !== 'BAJA')?.id || S.B.empleados[0]?.id || ''); },
    filtros: (f, S) => `<label class="campo"><span>Constancia</span><select name="tipo">${TIPOS.map(([v, t]) => `<option value="${v}" ${f.tipo === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="campo"><span>Empleado</span><select name="empleado">${S.B.empleados.map((e) => `<option value="${e.id}" ${String(f.empleado) === String(e.id) ? 'selected' : ''}>${e.codigo} · ${esc(nombre(e))}${e.estado === 'BAJA' ? ' (baja)' : ''}</option>`).join('')}</select></label>${anioF(f)}`,
    botones: () => '<button type="button" class="boton primario-sm" data-accion="carta"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir constancia</button>',
    guia: 'Constancia firmada para el trabajador: de trabajo (puesto, fecha de ingreso y salario), de ingresos (lo devengado por mes en el año) o de retención de ISR del año (Decreto 10-2012, art. 78). «Imprimir constancia» genera la carta; PDF y Excel dan el detalle.',
    cfg(ctx, f, S) {
      const e = S.B.empleados.find((x) => String(x.id) === String(f.empleado));
      const ls = S.ls.filter((l) => String(l.empleado_id) === String(f.empleado)), porM = Array.from({ length: 12 }, () => ({ i: 0, igss: 0, isr: 0 }));
      ls.forEach((l) => { const m = porM[l.p.mes - 1]; m.i += num(l.total_ingresos); m.igss += num(l.igss_laboral); m.isr += num(l.isr); });
      S.porM = porM; S.e = e;
      return { titulo: TIPOS.find(([v]) => v === f.tipo)[1], orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Constancia', archivo: `constancia_${f.tipo.toLowerCase()}_${e?.codigo}`, parametros: [`Empresa: ${empresaDe(ctx)}`, `Empleado ${e?.codigo} · ${nombre(e)}`, `Año ${f.anio}`],
        columnas: [col('Mes', 'texto', 12), col('Devengado Q', 'monto', 14), col('IGSS laboral Q', 'monto', 13), col('ISR retenido Q', 'monto', 13)],
        filas: [...porM.map((m, i) => ({ valores: [MES[i], r2(m.i), r2(m.igss), r2(m.isr)] })).filter((r) => r.valores[1] || r.valores[3]), { valores: ['Total', r2(sum(porM.map((m) => m.i))), r2(sum(porM.map((m) => m.igss))), r2(sum(porM.map((m) => m.isr)))], tipo: 'total' }], vacio: 'Sin planillas del empleado en el año.' };
    },
    acciones: {
      carta(ctx, f, S) {
        const e = S.e; if (!e) return window.FIN.aviso('Elige un empleado');
        const emp = empresaDe(ctx), fecha = new Date().toLocaleDateString('es-GT', { day: 'numeric', month: 'long', year: 'numeric' });
        const tot = (k) => r2(sum(S.porM.map((m) => m[k])));
        const trato = e.genero === 'F' ? 'la señora' : 'el señor';
        const cuerpo = f.tipo === 'TRABAJO'
          ? `<p>Por este medio hacemos constar que ${trato} <b>${esc(nombre(e))}</b>, con DPI <b>${esc(e.dpi || '—')}</b>, ${e.estado === 'BAJA' ? `laboró en ${esc(emp)} del ${fmt.fechaDia(e.fecha_ingreso)} al ${fmt.fechaDia(e.fecha_baja)}` : `labora en ${esc(emp)} desde el ${fmt.fechaDia(e.fecha_ingreso)}`}, en el puesto de <b>${esc(puesto(S.B, e) || '—')}</b>, departamento ${esc(deptoTxt(S.B, e.departamento_id))}, con jornada ${esc(String(e.jornada || '').toLowerCase())}${e.estado === 'BAJA' ? '' : ` y un salario ordinario mensual de <b>${q(e.salario_base)}</b>${letras(num(e.salario_base)) ? ` (${esc(letras(num(e.salario_base)))})` : ''}, más bonificación incentivo de ${q(e.bonificacion)}`}.</p>`
          : f.tipo === 'INGRESOS'
            ? `<p>Por este medio hacemos constar que ${trato} <b>${esc(nombre(e))}</b>, con DPI <b>${esc(e.dpi || '—')}</b>, devengó en ${esc(emp)} durante el año ${f.anio} la suma de <b>${q(tot('i'))}</b>, según el detalle siguiente:</p>${detalle(S.porM, ['i'], ['Devengado'])}`
            : `<p>Por este medio hacemos constar que a ${trato} <b>${esc(nombre(e))}</b>, NIT <b>${esc(e.nit || '—')}</b>, se le retuvo durante el año ${f.anio} Impuesto Sobre la Renta en relación de dependencia por <b>${q(tot('isr'))}</b>, sobre ingresos de ${q(tot('i'))} y cuotas IGSS de ${q(tot('igss'))} (Decreto 10-2012, art. 78):</p>${detalle(S.porM, ['i', 'igss', 'isr'], ['Devengado', 'IGSS laboral', 'ISR retenido'])}`;
        imprimir(TIPOS.find(([v]) => v === f.tipo)[1], `<p style="text-align:right">Guatemala, ${fecha}</p><h2 style="text-align:center;margin:28px 0">${esc(TIPOS.find(([v]) => v === f.tipo)[1].toUpperCase())}</h2>${cuerpo}<p>Se extiende la presente a solicitud del interesado para los usos que le convengan.</p>
          <div style="width:280px;margin:90px auto 0;text-align:center;border-top:1px solid #333;padding-top:4px">Recursos Humanos<br>${esc(emp)}</div>`, { locId: ctx.sel.loc });
      }
    }
  });
  const detalle = (porM, ks, ts) => `<table style="width:70%;margin:10px auto;border-collapse:collapse" border="1" cellpadding="4"><tr><th>Mes</th>${ts.map((t) => `<th>${t} Q</th>`).join('')}</tr>${porM.map((m, i) => (ks.some((k) => m[k]) ? `<tr><td>${MES[i]}</td>${ks.map((k) => `<td style="text-align:right">${fmt.monto(m[k])}</td>`).join('')}</tr>` : '')).join('')}<tr><th>Total</th>${ks.map((k) => `<th style="text-align:right">${fmt.monto(sum(porM.map((m) => m[k])))}</th>`).join('')}</tr></table>`;

  // ===================== Vacaciones y préstamos pendientes =====================
  window.PANTALLAS['nom-pendientes'] = (cont) => reporte(cont, {
    titulo: 'Vacaciones y préstamos pendientes', icono: 'ti-hourglass', f: { ver: 'VACACIONES', graficas: true }, recargar: [],
    async cargar(ctx, f, S) {
      const [v, p] = await Promise.all([ctx.sb.from('nom_vacaciones').select('*').eq('localidad_id', ctx.sel.loc), ctx.sb.from('nom_prestamos').select('*').eq('localidad_id', ctx.sel.loc).eq('estado', 'ACTIVO').order('fecha')]);
      S.vac = v.data || []; S.pre = p.data || [];
    },
    filtros: (f) => `<label class="campo"><span>Ver</span><select name="ver">${[['VACACIONES', 'Vacaciones pendientes'], ['PRESTAMOS', 'Préstamos y anticipos activos']].map(([a, b]) => `<option value="${a}" ${f.ver === a ? 'selected' : ''}>${b}</option>`).join('')}</select></label>${graf(f)}`,
    kpis(f, S) {
      const R = filasVac(S);
      return [['Días de vacaciones pendientes', r2(sum(R.map((r) => r.pend))), 'ec-fin'], ['Valor de las vacaciones pendientes', q(sum(R.map((r) => r.valor)))], ['Con más de 30 días', R.filter((r) => r.pend > 30).length], ['Préstamos activos', S.pre.length], ['Saldo por cobrar', q(sum(S.pre.map((x) => x.saldo)))]];
    },
    guia: 'Vacaciones: 15 días hábiles por cada año de servicio (Código de Trabajo art. 130) menos los días gozados registrados; el valor usa el salario diario (salario ÷ 30). Préstamos: saldo de cada anticipo o préstamo y las cuotas que faltan.',
    cfg(ctx, f, S) {
      const B = S.B;
      if (f.ver === 'PRESTAMOS') {
        const filas = S.pre.map((x) => { const e = B.empleados.find((y) => y.id === x.empleado_id); return { valores: [String(e?.codigo ?? ''), nombre(e), x.tipo, fmt.fechaDia(x.fecha), r2(x.monto), r2(x.cuota), r2(x.saldo), Math.ceil(num(x.saldo) / (num(x.cuota) || 1))], resaltar: e?.estado === 'BAJA' }; });
        filas.push({ valores: [`Total (${S.pre.length})`, '', '', '', r2(sum(S.pre.map((x) => x.monto))), r2(sum(S.pre.map((x) => x.cuota))), r2(sum(S.pre.map((x) => x.saldo))), ''], tipo: 'total' });
        return { titulo: 'Préstamos y anticipos activos', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Prestamos', archivo: 'prestamos_activos', parametros: [`Empresa: ${empresaDe(ctx)}`, `Al ${fmt.fechaDia(fmt.hoy())}`], vacio: 'No hay préstamos activos.',
          columnas: [col('Código', 'texto', 8), col('Empleado', 'texto', 32), col('Tipo', 'texto', 10), col('Fecha', 'texto', 11), col('Monto Q', 'monto', 12), col('Cuota Q', 'monto', 11), col('Saldo Q', 'monto', 12), col('Cuotas que faltan', 'numero', 9)], filas,
          graficas: [G().barras('Saldo por empleado (Q)', S.pre.map((x) => ({ etiqueta: nombre(B.empleados.find((y) => y.id === x.empleado_id)), valor: num(x.saldo), texto: q(x.saldo) })).sort((a, b) => b.valor - a.valor).slice(0, 15))] };
      }
      const R = filasVac(S);
      return { titulo: 'Vacaciones pendientes', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Vacaciones', archivo: 'vacaciones_pendientes', parametros: [`Empresa: ${empresaDe(ctx)}`, `Al ${fmt.fechaDia(fmt.hoy())}`], vacio: 'Sin empleados activos.',
        columnas: [col('Código', 'texto', 8), col('Empleado', 'texto', 32), col('Unidad organizacional', 'texto', 20), col('Ingreso', 'texto', 11), col('Años de servicio', 'numero', 9), col('Días ganados', 'numero', 9), col('Días gozados', 'numero', 9), col('Días pendientes', 'numero', 9), col('Valor Q', 'monto', 12)],
        filas: [...R.map((r) => ({ valores: [String(r.e.codigo), nombre(r.e), deptoTxt(B, r.e.departamento_id), fmt.fechaDia(r.e.fecha_ingreso), r2(r.anios), r2(r.ganados), r2(r.gozados), r2(r.pend), r.valor], resaltar: r.pend > 30 })), { valores: ['Total', '', '', '', '', r2(sum(R.map((r) => r.ganados))), r2(sum(R.map((r) => r.gozados))), r2(sum(R.map((r) => r.pend))), r2(sum(R.map((r) => r.valor)))], tipo: 'total' }],
        graficas: [G().barras('Días pendientes por empleado', R.filter((r) => r.pend > 0).map((r) => ({ etiqueta: nombre(r.e), valor: r.pend, texto: String(r2(r.pend)) })).sort((a, b) => b.valor - a.valor).slice(0, 15), G().COLORES.NARANJA)] };
    }
  });
  function filasVac(S) {
    return S.B.empleados.filter((e) => e.estado !== 'BAJA').map((e) => {
      const anios = antig(e, fmt.hoy()), ganados = Math.floor(anios) * 15 + (anios % 1) * 15, gozados = sum(S.vac.filter((v) => v.empleado_id === e.id).map((v) => v.dias)), pend = Math.max(0, ganados - gozados);
      return { e, anios, ganados, gozados, pend, valor: r2(pend * num(e.salario_base) / 30) };
    }).sort((a, b) => b.pend - a.pend);
  }
  void M3;
})();
