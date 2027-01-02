// Nóminas (Guatemala, script 155). Cálculo de la planilla:
//   Salario ordinario proporcional a los días laborados (ausencias y suspensiones IGSS rebajan días).
//   Horas extra: valor hora = salario ÷ 30 ÷ horas de la jornada (diurna 8, mixta 7, nocturna 6) × 1.5 (Código de Trabajo art. 121).
//   Bonificación incentivo (Decreto 37-2001): no afecta IGSS ni prestaciones.
//   IGSS laboral 4.83 % y patronal 12.67 % (IGSS 10.67 + INTECAP 1 + IRTRA 1) sobre lo afecto.
//   ISR asalariados: renta anual proyectada − deducción personal (Q 48,000) − IGSS; 5 % hasta Q 300,000 y 7 % el excedente; retención mensual.
//   Bono 14 (1 julio – 30 junio) y aguinaldo (1 diciembre – 30 noviembre): un salario proporcional a los días; exentos.
//   Liquidación: salario pendiente, indemnización (despido injustificado: salario + 1/6 + 1/6 por año), aguinaldo, Bono 14 y vacaciones proporcionales.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  window.PANTALLAS = window.PANTALLAS || {};

  const MES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  const M3 = MES.map((m) => m.slice(0, 3));
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const q = (n) => `Q ${fmt.monto(n)}`;
  const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
  const sum = (a) => a.reduce((s, x) => s + (Number(x) || 0), 0);
  const col = (titulo, tipo, ancho) => ({ titulo, tipo, ancho });
  const kpi = (t, v, cls = '', det) => `<div class="ec-kpi ${cls}"${window.DETALLE.attr(det)}><small>${t}</small><b>${v}</b></div>`;
  const G = () => window.GRAFICAS;
  const empresaDe = (ctx) => { const e = ctx.localidad(ctx.sel.loc); return e ? `${e.codigo} · ${e.nombre_comercial}` : ''; };
  const faltaScript = (ctx, e) => { ctx.pDet.innerHTML = `<p class="vacio">${/nom_/.test(e?.message || '') ? 'Falta instalar el script 155 (Nóminas) en Supabase.' : esc(window.UI.traducirError(e))}</p>`; };
  const nombre = (e) => (e ? `${e.nombres} ${e.apellidos}` : '');
  const dias = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 864e5) + 1;
  const maxF = (a, b) => (a > b ? a : b), minF = (a, b) => (a < b ? a : b);
  const ESTADO_CLS = { CALCULADA: 'pendiente', APROBADA: 'editando', PAGADA: 'aprobada', ANULADA: 'anulada', ACTIVO: 'aprobada', BAJA: 'anulada', SUSPENDIDO: 'pendiente', PAGADO: 'aprobada', ANULADO: 'anulada' };
  const marca = (e) => `<span class="pc-marca ${ESTADO_CLS[e] || ''}">${esc(e)}</span>`;
  async function leerTodo(hacer) {
    const out = [];
    for (let i = 0; ; i += 1000) { const { data, error } = await hacer().range(i, i + 999); if (error) throw error; out.push(...(data || [])); if (!data || data.length < 1000) break; }
    return out;
  }
  const botonesExp = '<button type="button" class="boton secundario-sm" data-exp="PDF"><i class="ti ti-file-type-pdf" aria-hidden="true"></i> PDF</button><button type="button" class="boton secundario-sm" data-exp="EXCEL"><i class="ti ti-file-spreadsheet" aria-hidden="true"></i> Excel</button>';
  function tabla(c, graficas = true) {
    const n = c.columnas.length;
    const celda = (v, x) => (v === '' || v == null ? '<td></td>' : typeof v === 'number' ? `<td class="num${v < 0 ? ' pc-rojo' : ''}">${x.tipo === 'monto' ? fmt.monto(v) : x.tipo === 'porcentaje' ? `${(v * 100).toFixed(1)} %` : v.toLocaleString('es-GT', { maximumFractionDigits: 2 })}</td>` : String(v).startsWith('¤') ? `<td>${marca(String(v).slice(1))}</td>` : `<td>${esc(String(v))}</td>`);
    const gs = graficas ? (c.graficas || []).filter(Boolean) : [];
    return `<div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr>${c.columnas.map((x) => `<th class="${x.tipo === 'texto' ? '' : 'num'}">${esc(x.titulo)}</th>`).join('')}</tr></thead>
      <tbody>${c.filas.length ? c.filas.map((r) => (r.tipo === 'grupo' && r.combinar ? `<tr class="pr-g"><td colspan="${n}">${esc(r.valores[0])}</td></tr>` : `<tr class="${r.tipo === 'subtotal' ? 'pr-s' : r.tipo === 'total' ? 'pr-t' : ''}${r.resaltar === true ? ' pr-alerta' : ''}" ${r.attr || ''}${window.DETALLE.attr(r.det)}>${c.columnas.map((x, i) => celda(r.valores[i], x)).join('')}</tr>`)).join('') : `<tr><td colspan="${n}" class="tk-vacio">${esc(c.vacio || 'Sin información con esos parámetros.')}</td></tr>`}</tbody></table>
      ${gs.length && c.filas.length ? `<section class="pr-graficas"><h3><i class="ti ti-chart-bar" aria-hidden="true"></i> Gráficas</h3>${gs.join('')}</section>` : ''}</div>`;
  }
  function exportar(c, formato, graficas = true) {
    if (!c || !c.filas.length) return window.FIN.aviso('No hay información con esos parámetros');
    const gs = graficas ? (c.graficas || []).filter(Boolean) : [];
    const s = { ...c, filas: c.filas.map((r) => ({ ...r, resaltar: r.resaltar === true ? 1 : undefined, valores: r.valores.map((v) => (typeof v === 'string' && v.startsWith('¤') ? v.slice(1) : v)) })) };
    if (formato === 'PDF') return window.CUENTAS_XLSX.pdf({ ...s, graficas: gs.join('') });
    Promise.all(gs.map((g) => G().png(g))).then((imagenes) => window.REPORTE_XLSX.generar({ ...s, imagenes })).catch((e) => window.FIN.aviso(e.message || 'No se pudo generar el Excel'));
  }

  // ---------- Detalle de los valores (detalle.js) ----------
  // Lista que integra un valor. cols = [[título, tipo, (x) => valor, sumar]]: los montos siempre se suman (sin redondear,
  // como en la pantalla, para que el total coincida); los números solo si «sumar» es true.
  const detLista = (titulo, xs, cols, op = {}) => () => ({ titulo, sub: op.sub, nota: op.nota, vacio: op.vacio, columnas: cols.map(([t, tipo = 'texto']) => window.DETALLE.col(t, tipo)),
    filas: xs.map((x) => ({ valores: cols.map(([, tipo, v, suma]) => { const y = v(x); return (tipo === 'monto' || suma) && y !== '' ? r2(y) : y; }), det: op.det ? op.det(x) : null })),
    total: cols.map(([, tipo, v, suma], i) => (!i ? `Total (${xs.length})` : (tipo === 'monto' && suma !== false) || suma ? r2(sum(xs.map(v))) : '')) });
  const dm = (t, k) => [t, 'monto', (x) => num(x[k])];
  const empDe = (B, x) => B.empleados.find((e) => e.id === (x.empleado_id ?? x.id));
  const detEmpleados = (B, titulo, xs, cols, op) => detLista(titulo, xs, [['Código', 'texto', (x) => String(empDe(B, x)?.codigo ?? '')], ['Empleado', 'texto', (x) => nombre(empDe(B, x))], ...cols], op);
  // Composición de un valor: xs = [[concepto, detalle, monto, det]]. Los renglones en cero no salen.
  const detPartes = (titulo, xs, op = {}) => () => ({ titulo, sub: op.sub, nota: op.nota, columnas: [window.DETALLE.col('Concepto'), window.DETALLE.col('Detalle'), window.DETALLE.col(op.columna || 'Monto', op.tipo || 'monto')],
    filas: xs.filter(([, , v]) => r2(v)).map(([t, d, v, det]) => ({ valores: [t, d, r2(v)], det })), total: ['Total', '', op.total ?? r2(sum(xs.map(([, , v]) => v)))] });
  const planTxt = (p) => (p ? `Planilla No. ${p.numero} · ${p.tipo} · ${MES[p.mes - 1]} ${p.anio}${p.quincena ? ` · ${p.quincena}.ª quincena` : ''}` : '');
  // Si las partes no suman lo guardado, la diferencia queda en su propio renglón.
  const cuadrar = (xs, total, resto) => { const d = r2(num(total) - sum(xs.map(([, , v]) => r2(v)))); return d ? [...xs, [Math.abs(d) < 0.05 ? 'Redondeo' : resto, '', d]] : xs; };
  const detNovedades = (B, l, p, clase, monto) => (p?.tipo === 'ORDINARIA' ? async () => {
    const c = window.FIN.sb.from('nom_novedades').select('id, quincena, concepto_id, monto, descripcion').eq('empleado_id', l.empleado_id).eq('anio', p.anio).eq('mes', p.mes).eq('clase', clase);
    const { data, error } = await (p.estado === 'PAGADA' ? c.eq('planilla_id', p.id) : c.is('planilla_id', null)).order('id'); if (error) throw error;
    const xs = (data || []).filter((n) => !p.quincena || !n.quincena || n.quincena === p.quincena).map((n) => [B.conceptos.find((k) => k.id === n.concepto_id)?.nombre || clase, n.descripcion || '', num(n.monto)]);
    return detPartes('Novedades del período', cuadrar(xs, monto, 'Sin novedad registrada'), { sub: `${nombre(empDe(B, l))} · ${planTxt(p)}` })();
  } : null);
  // Meses que forman un promedio (Bono 14, aguinaldo, vacaciones).
  const detMeses = (titulo, ms, cols, op) => detLista(titulo, ms, [['Mes', 'texto', (m) => `${MES[m.mes - 1]} ${m.anio}`], ['Días', 'numero', (m) => num(m.dias), true], ...cols, ['Origen', 'texto', (m) => ({ PLANILLA: 'Planilla', ESTIMADO: 'Estimado' }[m.origen] || '')]], op);
  // Una línea de planilla: ingresos, descuentos, líquido y cuota patronal. partir(l) desglosa la cuota patronal.
  function detLinea(B, l, p = l.p, partir) {
    return () => {
      const d = l.detalle || {}, fijos = [d.fijos, d.conceptos].find(Array.isArray) || [], sub = `${nombre(empDe(B, l))}${p ? ` · ${planTxt(p)}` : ''}`;
      const pct = (v, b) => (num(v) && num(b) ? `${r2(num(v) / num(b) * 100)} % de Q ${fmt.monto(b)}` : '');
      const fj = (t) => fijos.filter((x) => String(x.tipo || '').toUpperCase() === t).map((x) => [x.nombre || x.concepto || B.conceptos.find((c) => c.id === x.concepto_id)?.nombre || t, x.origen === 'PLANILLA' ? 'Del tipo de planilla' : 'Fijo de la ficha del empleado', num(x.monto)]);
      const ing = fj('INGRESO'), des = fj('DESCUENTO'), emb = (d.embargos || []).map((g) => ['Embargo judicial', g.tipo === 'ALIMENTOS' ? 'Pensión alimenticia' : g.tipo || '', num(g.monto)]);
      const oI = num(l.otros_ingresos) - sum(ing.map((x) => x[2])) - num(d.devolucion_isr) - num(d.comision), oD = num(l.otros_descuentos) - sum([...des, ...emb].map((x) => x[2]));
      let pres = [['Indemnización', 'indemnizacion'], ['Aguinaldo', 'aguinaldo'], ['Bono 14', 'bono14'], ['Vacaciones', 'vacaciones']].map(([t, k]) => [t, '', num(d[k])]);
      if (Math.abs(sum(pres.map((x) => x[2])) - num(l.prestaciones)) > 0.05) pres = [['Prestaciones', d.periodo ? `Período ${d.periodo}` : '', num(l.prestaciones), d.meses?.length ? detMeses('Promedio de salarios', d.meses, [dm('Salario', 'salario')], { sub, nota: `Total de salarios del período ÷ 12 = Q ${fmt.monto(l.prestaciones)}` }) : null]];
      const dj = d.destajo, sal = dj ? [['Pago a destajo', `${num(dj.tareas)} actividades${num(dj.sin_valor) ? ` · ${num(dj.sin_valor)} sin valor` : ''}${num(dj.minimo) > num(dj.valor) ? ` · Mínimo por ${num(dj.horas)} horas: Q ${fmt.monto(dj.minimo)}` : ''}`, num(dj.valor), detLista('Actividades a destajo', dj.filas || [], [['Fecha', 'texto', (x) => fmt.fechaDia(x.fecha)], ['Actividad', 'texto', (x) => x.actividad || ''], ['Cantidad', 'numero', (x) => (x.cantidad == null ? '' : num(x.cantidad))], ['Horas', 'numero', (x) => num(x.horas)], ['Valor', 'monto', (x) => num(x.valor)]], { sub })], ['Salario ordinario', `${num(dj.dias_fijo)} días`, num(l.salario) - num(dj.valor)]] : [['Salario ordinario', `${num(l.dias)} días`, num(l.salario)]];
      const I = cuadrar([...sal, ['Horas extra', `${num(l.horas_extra)} horas`, num(l.monto_horas_extra)], ['Bonificación incentivo', 'Decreto 37-2001', num(l.bonificacion)], ['Comisión por órdenes de trabajo', `${(d.ordenes || []).length} órdenes`, num(d.comision)], ...ing, ['Devolución de ISR', '', num(d.devolucion_isr)], ['Otros ingresos', d.concepto_otros_ingresos || '', oI, detNovedades(B, l, p, 'INGRESO', oI)], ...pres], l.total_ingresos, 'Sin desglosar');
      const X = cuadrar([['IGSS laboral', pct(l.igss_laboral, d.afecto_igss), num(l.igss_laboral)], ['ISR', num(d.afecto_isr) ? `Renta afecta Q ${fmt.monto(d.afecto_isr)}` : '', num(l.isr)], ['Préstamos y anticipos', '', num(l.prestamos)], ...des, ...emb, ['Otros descuentos', d.concepto_otros_descuentos || '', oD, detNovedades(B, l, p, 'DESCUENTO', oD)]], l.total_descuentos, 'Sin desglosar');
      return { titulo: 'Detalle del empleado', sub, secciones: [detPartes('Ingresos', I)(), detPartes('Descuentos', X)(),
        detPartes('Líquido a recibir', cuadrar([['Total ingresos', '', num(l.total_ingresos)], ['(−) Total descuentos', '', -num(l.total_descuentos)]], l.liquido, 'Sin desglosar'))(),
        detPartes('Cuota patronal (la paga la empresa)', partir ? partir(l, pct) : [['Cuota patronal', pct(l.igss_patronal, d.afecto_igss), num(l.igss_patronal)]])()] };
    };
  }
  const COLS_DET = [dm('Ingresos', 'total_ingresos'), dm('Descuentos', 'total_descuentos'), dm('Líquido', 'liquido'), dm('Cuota patronal', 'igss_patronal')];
  // Las líneas de un empleado: una sola abre su detalle; varias, la lista de planillas.
  const detEmpleado = (B, ls, partir, cols = COLS_DET) => (ls.length === 1 ? detLinea(B, ls[0], ls[0].p, partir) : detLista(nombre(empDe(B, ls[0] || {})), ls, [['Planilla', 'texto', (l) => planTxt(l.p)], ...cols], { det: (l) => detLinea(B, l, l.p, partir) }));
  // Suma las líneas de planilla por empleado y conserva las que lo forman.
  function porEmp(ls) { const m = new Map(); ls.forEach((l) => { const a = m.get(l.empleado_id) || { empleado_id: l.empleado_id, departamento_id: l.departamento_id, ls: [] }; K.forEach((k) => { a[k] = num(a[k]) + num(l[k]); }); a.ls.push(l); m.set(l.empleado_id, a); }); return [...m.values()]; }
  // Detalles de los totales de una planilla: xs = líneas o empleados sumados; det(x) abre cada empleado.
  function detsPlanilla(B, xs, sub, det) {
    const op = { sub, det }, L = (t, ys, cols) => detEmpleados(B, t, ys, cols, op), con = (k) => xs.filter((x) => num(x[k]));
    return { emp: L('Empleados', xs, COLS_DET), tot: (t, ys = xs) => L(t, ys, COLS_DET),
      ing: L('Total ingresos', xs, [dm('Salario', 'salario'), dm('Horas extra', 'monto_horas_extra'), dm('Bonificación', 'bonificacion'), ['Otros ingresos', 'monto', (x) => num(x.otros_ingresos) + num(x.prestaciones)], dm('Total', 'total_ingresos')]),
      des: L('Total descuentos', con('total_descuentos'), [dm('IGSS', 'igss_laboral'), dm('ISR', 'isr'), dm('Préstamos', 'prestamos'), dm('Otros descuentos', 'otros_descuentos'), dm('Total', 'total_descuentos')]),
      liq: L('Líquido a pagar', xs, [dm('Ingresos', 'total_ingresos'), dm('Descuentos', 'total_descuentos'), dm('Líquido', 'liquido')]),
      igss: L('Cuotas del IGSS', xs.filter((x) => num(x.igss_laboral) || num(x.igss_patronal)), [dm('Cuota laboral', 'igss_laboral'), dm('Cuota patronal', 'igss_patronal'), ['Total', 'monto', (x) => num(x.igss_laboral) + num(x.igss_patronal)]]),
      isr: L('ISR retenido', con('isr'), [dm('Ingresos', 'total_ingresos'), dm('ISR', 'isr')]) };
  }
  // Una planilla que no está cargada: se leen sus líneas al abrir el detalle.
  const detPlanilla = (ctx, p, B0) => async () => {
    const [B, ls] = await Promise.all([B0 || baseNomina(ctx), leerTodo(() => ctx.sb.from('nom_planilla_lineas').select('*').eq('planilla_id', p.id).order('id'))]);
    return detEmpleados(B, planTxt(p), ls, COLS_DET, { sub: p.estado, det: (l) => detLinea(B, l, p) })();
  };
  const detPrestamos = (B, titulo, ps, sub) => detEmpleados(B, titulo, ps, [['Tipo', 'texto', (p) => p.tipo || ''], ['Fecha', 'texto', (p) => fmt.fechaDia(p.fecha)], dm('Monto', 'monto'), ['Abonado', 'monto', (p) => num(p.monto) - num(p.saldo)], dm('Saldo', 'saldo'), dm('Cuota', 'cuota')], { sub });
  // Lo que integra el total de una orden de trabajo.
  const detOrden = (o) => async () => {
    const { data, error } = await window.FIN.sb.from('nom_orden_trabajo_materiales').select('id, linea, cantidad, unidad, descripcion, valor').eq('orden_id', o.id).order('linea').order('id'); if (error) throw error;
    return detPartes(`Orden de trabajo ${String(o.numero || 0).padStart(6, '0')}`, cuadrar((data || []).map((m) => [m.descripcion || '', [m.cantidad == null ? '' : num(m.cantidad), m.unidad || ''].filter((x) => x !== '').join(' '), num(m.valor)]), o.total, 'Sin desglosar'), { sub: `${fmt.fechaDia(o.fecha_ingreso)} · ${o.cliente_nombre || ''}` })();
  };
  // Días de vacaciones de un empleado: los ganados menos cada goce registrado.
  const detVacaciones = (e, { anios, porAnio = 15, ganados, goces, pend, valor }) => () => {
    const xs = [['Días ganados', `${r2(anios)} años × ${porAnio} días`, ganados], ...goces.map((v) => ['(−) Goce', `${fmt.fechaDia(v.desde)}${v.hasta ? ` al ${fmt.fechaDia(v.hasta)}` : ''}${v.periodo ? ` · ${v.periodo}` : ''}`, -num(v.dias)])];
    const d = pend - sum(xs.map((x) => x[2])); if (Math.abs(d) > 0.004) xs.push(['Gozados de más', 'No se descuentan', d]);
    return detPartes('Días de vacaciones pendientes', xs, { sub: nombre(e), columna: 'Días', tipo: 'numero', nota: `Valor: ${r2(pend)} días × salario diario Q ${fmt.monto(num(e.salario_base) / 30)} = Q ${fmt.monto(valor)}` })();
  };

  // ---------- Motor de cálculo ----------
  const HORAS = { DIURNA: 8, MIXTA: 7, NOCTURNA: 6 };
  function isrPeriodo(par, afectoIsr, igss, factor) {
    const anual = (afectoIsr / factor) * 12, igssA = (igss / factor) * 12;
    const imp = Math.max(0, anual - num(par.isr_deduccion_personal) - igssA), lim = num(par.isr_limite_tramo);
    const impuesto = imp <= lim ? imp * num(par.isr_tasa_1) / 100 : lim * num(par.isr_tasa_1) / 100 + (imp - lim) * num(par.isr_tasa_2) / 100;
    return (impuesto / 12) * factor;
  }
  // Parámetros efectivos del período: la tabla de ISR del año y las cuotas IGSS vigentes (Mantenimientos) mandan
  // sobre los parámetros de la empresa cuando existen.
  function parPeriodo(par, X = {}) {
    const p = { ...par };
    if (X.isr) Object.assign(p, { isr_deduccion_personal: X.isr.deduccion_personal, isr_limite_tramo: X.isr.limite_tramo, isr_tasa_1: X.isr.tasa_1, isr_tasa_2: X.isr.tasa_2 });
    if (X.cuota) Object.assign(p, { igss_laboral: num(X.cuota.laboral), igss_patronal: r2(num(X.cuota.igss_patronal) + num(X.cuota.intecap) + num(X.cuota.irtra)) });
    return p;
  }
  const masDias = (f, n) => { const d = new Date(`${f}T12:00:00`); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
  const traslape = (a1, b1, a2, b2) => { const a = maxF(a1, a2), b = minF(b1, b2); return a > b ? 0 : dias(a, b); };
  function calcularOrdinaria(e, par0, novs, prest, conceptos, anio, mes, quincena, X = {}) {
    const par = parPeriodo(par0, X);
    const factor = quincena ? 0.5 : 1, perDias = quincena ? 15 : 30;
    const ini = quincena === 2 ? `${anio}-${String(mes).padStart(2, '0')}-16` : `${anio}-${String(mes).padStart(2, '0')}-01`;
    const fin = quincena === 1 ? `${anio}-${String(mes).padStart(2, '0')}-15` : new Date(anio, mes, 0).toLocaleDateString('en-CA');
    if (e.fecha_ingreso > fin || (e.fecha_baja && e.fecha_baja < ini)) return null;
    let dLab = perDias;
    if (e.fecha_ingreso > ini) dLab = Math.min(perDias, dias(e.fecha_ingreso, fin));
    if (e.fecha_baja && e.fecha_baja < fin) dLab = Math.min(dLab, dias(maxF(ini, e.fecha_ingreso), e.fecha_baja));
    const mias = novs.filter((n) => n.empleado_id === e.id);
    const aus = sum(mias.filter((n) => n.clase === 'AUSENCIA' || n.clase === 'SUSPENSIÓN IGSS').map((n) => n.cantidad));
    // Suspensiones IGSS y licencias sin goce: rebajan los días que no paga la empresa (los primeros «dias_empresa» sí los paga).
    const susp = sum((X.suspensiones || []).filter((x) => x.empleado_id === e.id && x.estado === 'VIGENTE' && x.tipo !== 'LICENCIA CON GOCE')
      .map((x) => traslape(ini, fin, masDias(x.desde, num(x.dias_empresa)), x.hasta)));
    dLab = Math.max(0, dLab - aus - Math.min(perDias, susp));
    const base = num(e.salario_base);
    // A destajo (script 785): se paga el valor de sus actividades terminadas; los días anteriores a esa modalidad, su salario.
    const aDestajo = e.modalidad_pago === 'DESTAJO' && e.destajo_desde <= fin;
    if (aDestajo && !X.destajo) throw new Error('No se pudo leer el destajo.');
    const dj = aDestajo ? X.destajo[e.id] || { valor: 0, tareas: 0, sin_valor: 0, ids: [], filas: [] } : null;
    const dFijo = aDestajo ? Math.min(dLab, e.destajo_desde > ini ? traslape(ini, masDias(e.destajo_desde, -1), e.fecha_ingreso, fin) : 0) : dLab;
    const fijo = base * factor * dFijo / perDias, salario = aDestajo ? r2(r2(fijo) + num(dj.valor)) : fijo;
    const hx = sum(mias.filter((n) => n.clase === 'HORAS EXTRA').map((n) => n.cantidad));
    const ha = sum(mias.filter((n) => n.clase === 'HORAS ASUETO').map((n) => n.cantidad));
    const hDia = num((X.jornadas || []).find((j) => j.codigo === e.jornada)?.horas_dia) || HORAS[e.jornada] || 8, vHora = base / 30 / hDia;
    // Horas extra al 150 % (art. 121) y horas trabajadas en asueto al doble (art. 128).
    const extra = hx * vHora * 1.5 + ha * vHora * 2;
    // Tipo de planilla (script 404/407): qué calcula y sus operaciones por nómina. Sin tipo, se calcula todo como antes.
    const tp = X.tipoPlanilla || null;
    const bono = tp && tp.incluye_bonificacion === false ? 0 : num(e.bonificacion) * factor * (dj && !num(dj.valor) ? dFijo : dLab) / perDias;
    // Descuentos y bonificaciones fijas de la ficha del empleado (script 402): % del salario del período o monto mensual
    // (la quincena toma la mitad); los suspendidos no se aplican.
    const cDe = (id) => conceptos.find((c) => c.id === id);
    const deFicha = (X.fijos || []).filter((x) => x.empleado_id === e.id && cDe(x.concepto_id));
    const fijos = deFicha.filter((x) => !x.suspender && cDe(x.concepto_id).activo !== false)
      .map((x) => ({ concepto_id: x.concepto_id, tipo: cDe(x.concepto_id).tipo, origen: 'FICHA', monto: r2(num(x.porcentaje) ? salario * num(x.porcentaje) / 100 : num(x.valor) * factor) })).filter((x) => x.monto > 0);
    // Operaciones por nómina del tipo de planilla: se aplican a todos los empleados (% del salario del período o el valor
    // fijo de cada planilla de ese tipo). Si la ficha del empleado ya tiene ese concepto (aunque esté suspendido), manda la ficha.
    const enFicha = new Set(deFicha.map((x) => x.concepto_id));
    (X.operaciones || []).filter((o) => o.activo !== false && !enFicha.has(o.concepto_id) && cDe(o.concepto_id) && cDe(o.concepto_id).activo !== false)
      .forEach((o) => { const m = r2(num(o.porcentaje) ? salario * num(o.porcentaje) / 100 : num(o.valor)); if (m > 0 && dLab > 0) fijos.push({ concepto_id: o.concepto_id, tipo: cDe(o.concepto_id).tipo, origen: 'PLANILLA', monto: m }); });
    if (tp && tp.incluye_descuentos === false) for (let i = fijos.length - 1; i >= 0; i--) if (fijos[i].tipo === 'DESCUENTO') fijos.splice(i, 1);
    const ingN = [...mias.filter((n) => n.clase === 'INGRESO'), ...fijos.filter((x) => x.tipo === 'INGRESO')], desN = [...mias.filter((n) => n.clase === 'DESCUENTO'), ...fijos.filter((x) => x.tipo === 'DESCUENTO')];
    const con = (n) => cDe(n.concepto_id) || { afecto_igss: true, afecto_isr: true };
    const otros = sum(ingN.map((n) => n.monto));
    const afectoIgss = salario + extra + sum(ingN.filter((n) => con(n).afecto_igss).map((n) => n.monto));
    const afectoIsr = salario + extra + sum(ingN.filter((n) => con(n).afecto_isr).map((n) => n.monto));
    const sinIgss = tp && tp.calcula_igss === false;
    const igss = sinIgss ? 0 : afectoIgss * num(par.igss_laboral) / 100, patronal = sinIgss ? 0 : afectoIgss * num(par.igss_patronal) / 100;
    const ajusteIsr = sum(mias.filter((n) => n.clase === 'AJUSTE ISR').map((n) => n.monto));
    // Un ajuste negativo (ISR retenido de más) se devuelve como ingreso no afecto.
    const isrT = (tp && tp.calcula_isr === false ? 0 : isrPeriodo(par, afectoIsr, igss, factor)) + ajusteIsr, isr = Math.max(0, isrT), devIsr = Math.max(0, -isrT);
    const pres = sum(prest.filter((p) => p.empleado_id === e.id && p.estado === 'ACTIVO').map((p) => Math.min(num(p.cuota), num(p.saldo))));
    let otrosD = sum(desN.map((n) => n.monto));
    const ti = salario + extra + bono + otros + devIsr;
    // Embargos judiciales: monto fijo o % de lo devengado, con su tope (% de lo devengado), el saldo y lo disponible.
    const embargos = [];
    let disponible = ti - igss - isr - pres - otrosD;
    (X.embargos || []).filter((g) => g.empleado_id === e.id && g.estado === 'ACTIVO' && g.desde <= fin && (!g.hasta || g.hasta >= ini)).forEach((g) => {
      let m = g.forma === 'PORCENTAJE' ? ti * num(g.valor) / 100 : num(g.valor) * factor;
      m = Math.min(m, ti * num(g.tope_pct) / 100, Math.max(0, disponible));
      if (g.saldo != null) m = Math.min(m, num(g.saldo));
      m = r2(Math.max(0, m));
      if (m > 0) { embargos.push({ id: g.id, monto: m, tipo: g.tipo }); disponible -= m; otrosD += m; }
    });
    const td = igss + isr + pres + otrosD;
    return { empleado_id: e.id, departamento_id: e.departamento_id, dias: r2(dLab), salario: r2(salario), horas_extra: r2(hx + ha), monto_horas_extra: r2(extra), bonificacion: r2(bono), otros_ingresos: r2(otros + devIsr), prestaciones: 0, total_ingresos: r2(ti), igss_laboral: r2(igss), isr: r2(isr), prestamos: r2(pres), otros_descuentos: r2(otrosD), total_descuentos: r2(td), liquido: r2(ti - td), igss_patronal: r2(patronal), detalle: { devolucion_isr: r2(devIsr), afecto_igss: r2(afectoIgss), afecto_isr: r2(afectoIsr), ausencias: aus, suspension: susp, horas_asueto: ha, ajuste_isr: r2(ajusteIsr), embargos, fijos, ...(dj ? { destajo: { ...dj, valor: r2(dj.valor), fijo: r2(fijo), dias_fijo: r2(dFijo) } } : {}), tipo_planilla: tp ? `${tp.codigo} · ${tp.nombre}` : null } };
  }
  // Bono 14 y aguinaldo: un salario por año de servicio en el período legal, proporcional a los días.
  // A destajo no hay salario fijo: un mes sin planilla se estima con lo que ganó por día en las planillas de esa modalidad.
  // hist = [{ anio, mes, salario, dias }] de sus planillas ordinarias.
  const claveMes = (a, m) => `${a}-${String(m).padStart(2, '0')}`;
  function salarioMes(e, anio, mes, hist) {
    if (e.modalidad_pago !== 'DESTAJO' || claveMes(anio, mes) < String(e.destajo_desde).slice(0, 7)) return num(e.salario_base);
    const xs = (hist || []).filter((h) => claveMes(h.anio, h.mes) >= String(e.destajo_desde).slice(0, 7)), d = sum(xs.map((h) => num(h.dias)));
    return d ? sum(xs.map((h) => num(h.salario))) / d * 30 : num(e.salario_base);
  }
  // Planillas ordinarias de los empleados a destajo entre dos fechas: id → [{ anio, mes, salario, dias }].
  async function historialDestajo(sb, loc, empleados, desde, hasta) {
    const ids = empleados.filter((e) => e.modalidad_pago === 'DESTAJO').map((e) => e.id), H = new Map(ids.map((i) => [i, []])); if (!ids.length) return H;
    const p = await sb.from('nom_planillas').select('id, anio, mes').eq('localidad_id', loc).eq('tipo', 'ORDINARIA').neq('estado', 'ANULADA').gte('anio', Number(desde.slice(0, 4))).lte('anio', Number(hasta.slice(0, 4))); if (p.error) throw p.error;
    const ps = new Map(p.data.filter((x) => claveMes(x.anio, x.mes) >= desde.slice(0, 7) && claveMes(x.anio, x.mes) <= hasta.slice(0, 7)).map((x) => [x.id, x])); if (!ps.size) return H;
    const ls = await leerTodo(() => sb.from('nom_planilla_lineas').select('planilla_id, empleado_id, salario, dias').in('planilla_id', [...ps.keys()]).in('empleado_id', ids).order('id'));
    ls.forEach((l) => { const x = ps.get(l.planilla_id), h = H.get(l.empleado_id), y = h.find((z) => z.anio === x.anio && z.mes === x.mes); if (y) { y.salario += num(l.salario); y.dias += num(l.dias); } else h.push({ anio: x.anio, mes: x.mes, salario: num(l.salario), dias: num(l.dias) }); });
    return H;
  }
  function calcularPrestacion(e, tipo, anio, hist) {
    const [a, b] = tipo === 'BONO 14' ? [`${anio - 1}-07-01`, `${anio}-06-30`] : [`${anio - 1}-12-01`, `${anio}-11-30`];
    const desde = maxF(a, e.fecha_ingreso), hasta = minF(b, e.fecha_baja || b);
    if (desde > hasta) return null;
    const d = Math.min(365, dias(desde, hasta)); let monto = num(e.salario_base) * d / 365;
    // A destajo: el promedio de lo ganado en el período.
    if (e.modalidad_pago === 'DESTAJO') {
      let t = 0;
      for (let x = desde.slice(0, 7); x <= hasta.slice(0, 7);) {
        const [y, m] = x.split('-').map(Number), ya = (hist || []).find((h) => h.anio === y && h.mes === m), f1 = `${x}-01`, f2 = new Date(y, m, 0).toLocaleDateString('en-CA');
        t += ya ? ya.salario : salarioMes(e, y, m, hist) * traslape(f1, f2, desde, hasta) / dias(f1, f2);
        x = claveMes(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1);
      }
      monto = t / 12;
    }
    return { empleado_id: e.id, departamento_id: e.departamento_id, dias: d, salario: 0, horas_extra: 0, monto_horas_extra: 0, bonificacion: 0, otros_ingresos: 0, prestaciones: r2(monto), total_ingresos: r2(monto), igss_laboral: 0, isr: 0, prestamos: 0, otros_descuentos: 0, total_descuentos: 0, liquido: r2(monto), igss_patronal: 0, detalle: { periodo: `${a} al ${b}`, desde, hasta } };
  }
  // Lo que las nóminas ordinarias del mes de la baja ya le pagaron: la liquidación no lo vuelve a pagar.
  window.NOM_PAGADO = async (sb, loc, empleado, baja) => {
    const nada = { dias: 0, salario: 0, bono: 0, nums: [] }; if (!empleado || !baja) return nada;
    const p = await sb.from('nom_planillas').select('id, numero').eq('localidad_id', loc).eq('tipo', 'ORDINARIA').eq('anio', Number(baja.slice(0, 4))).eq('mes', Number(baja.slice(5, 7))).neq('estado', 'ANULADA').order('numero');
    const l = p.error || !p.data.length ? p : await sb.from('nom_planilla_lineas').select('planilla_id, dias, salario, bonificacion').eq('empleado_id', empleado).in('planilla_id', p.data.map((x) => x.id));
    if (l.error) { window.FIN.aviso('No se pudo revisar si la nómina del mes ya pagó estos días. Revísalo antes de guardar.'); return nada; }
    if (!p.data.length || !l.data.length) return nada;
    return { dias: sum(l.data.map((x) => num(x.dias))), salario: r2(sum(l.data.map((x) => num(x.salario)))), bono: r2(sum(l.data.map((x) => num(x.bonificacion)))), nums: p.data.filter((x) => l.data.some((y) => y.planilla_id === x.id)).map((x) => x.numero) };
  };
  // Personas que otra nómina ordinaria vigente ya incluye en el mismo período (el mes completo abarca las dos quincenas).
  // Devuelve true si se puede seguir: no hay repetidas o el usuario lo confirma. Una nómina extra es válida, por eso no se impide.
  window.NOM_REPETIDA = async (sb, loc, { anio, mes, quincena = 0, empleados, excepto }) => {
    const p = await sb.from('nom_planillas').select('id, numero, quincena').eq('localidad_id', loc).eq('tipo', 'ORDINARIA').eq('anio', anio).eq('mes', mes).neq('estado', 'ANULADA').order('numero');
    const ps = (p.data || []).filter((x) => x.id !== excepto && (!quincena || !num(x.quincena) || num(x.quincena) === quincena));
    const l = p.error || !ps.length ? { error: p.error, data: [] } : await sb.from('nom_planilla_lineas').select('planilla_id, empleado_id').in('planilla_id', ps.map((x) => x.id));
    if (l.error) return confirm('No se pudo revisar si otra nómina ya paga este período. ¿Continuar de todos modos?');
    const van = new Set(empleados), rep = l.data.filter((x) => van.has(x.empleado_id)); if (!rep.length) return true;
    const n = new Set(rep.map((x) => x.empleado_id)).size, nums = ps.filter((x) => rep.some((y) => y.planilla_id === x.id)).map((x) => x.numero).join(', ');
    return confirm(`${n} persona(s) ya están en la nómina ${nums} de ${MES[mes - 1]} ${anio}. Si continúas, se les pagará dos veces ese período. ¿Generar de todos modos?`);
  };
  function calcularLiquidacion(e, par, baja, motivo, gozadas, prest, pag = { dias: 0, salario: 0, bono: 0, nums: [] }) {
    const base = num(e.salario_base), anios = dias(e.fecha_ingreso, baja) / 365;
    const iniMes = `${baja.slice(0, 7)}-01`, dTot = Math.min(30, dias(maxF(iniMes, e.fecha_ingreso), baja)), dMes = Math.max(0, dTot - pag.dias);
    const salario = Math.max(0, r2(base * dTot / 30 - pag.salario)), bono = Math.max(0, r2(num(e.bonificacion) * dTot / 30 - pag.bono));
    const indem = motivo === 'DESPIDO INJUSTIFICADO' ? (base + base / 6 + base / 6) * anios : 0;
    const y = Number(baja.slice(0, 4)), m = Number(baja.slice(5, 7));
    const iniAg = m === 12 ? `${y}-12-01` : `${y - 1}-12-01`, iniB14 = m >= 7 ? `${y}-07-01` : `${y - 1}-07-01`;
    const aguin = base * Math.min(365, dias(maxF(iniAg, e.fecha_ingreso), baja)) / 365, b14 = base * Math.min(365, dias(maxF(iniB14, e.fecha_ingreso), baja)) / 365;
    // Solo se pagan las vacaciones de los últimos 5 años (art. 136), igual que en Liquidación por persona.
    const porAnio = num(e.dias_vacaciones) || 15, ganadas = porAnio * anios, sinTope = Math.max(0, ganadas - gozadas), pend = Math.min(5 * porAnio, sinTope), vac = (base / 30) * pend;
    const igss = salario * num(par.igss_laboral) / 100, patronal = salario * num(par.igss_patronal) / 100;
    const pres = sum(prest.filter((p) => p.empleado_id === e.id && p.estado === 'ACTIVO').map((p) => num(p.saldo)));
    const prestaciones = indem + aguin + b14 + vac, ti = salario + bono + prestaciones, td = igss + pres;
    return { linea: { empleado_id: e.id, departamento_id: e.departamento_id, dias: dMes, salario: r2(salario), horas_extra: 0, monto_horas_extra: 0, bonificacion: r2(bono), otros_ingresos: 0, prestaciones: r2(prestaciones), total_ingresos: r2(ti), igss_laboral: r2(igss), isr: 0, prestamos: r2(pres), otros_descuentos: 0, total_descuentos: r2(td), liquido: r2(ti - td), igss_patronal: r2(patronal),
      detalle: { motivo, baja, anios: r2(anios), indemnizacion: r2(indem), aguinaldo: r2(aguin), bono14: r2(b14), vacaciones_dias: r2(pend), vacaciones: r2(vac) } }, partes: [['Salario pendiente', salario, `${dMes} día(s) de ${MES[m - 1]}${pag.nums.length ? ` · ya pagado en la nómina ${pag.nums.join(', ')}: ${pag.dias} día(s)` : ''}`], ['Bonificación incentivo pendiente', bono, ''], ['Indemnización', indem, motivo === 'DESPIDO INJUSTIFICADO' ? `${anios.toFixed(2)} año(s) × (salario + 1/6 aguinaldo + 1/6 Bono 14)` : 'No aplica por el motivo'], ['Aguinaldo proporcional', aguin, `desde ${fmt.fechaDia(maxF(iniAg, e.fecha_ingreso))}`], ['Bono 14 proporcional', b14, `desde ${fmt.fechaDia(maxF(iniB14, e.fecha_ingreso))}`], ['Vacaciones pendientes', vac, `${pend.toFixed(2)} día(s) (ganadas ${ganadas.toFixed(2)}, gozadas ${gozadas}${sinTope > pend ? `; se pagan las de los últimos 5 años` : ''})`], ['(−) IGSS laboral sobre salario', -igss, ''], ['(−) Saldo de préstamos y anticipos', -pres, '']], liquido: r2(ti - td) };
  }

  // Datos del período para el motor (si falta el script 400, quedan vacíos y la planilla se calcula como antes).
  const bajoMinimo = (ls) => { const n = ls.filter((l) => num(l.detalle?.destajo?.minimo) > num(l.detalle?.destajo?.valor)).length; return n ? ` · A destajo bajo el salario mínimo: ${n}` : ''; };
  async function extrasPeriodo(sb, loc, anio, mes, B, quincena = 0) {
    const fin = new Date(anio, mes, 0).toLocaleDateString('en-CA'), ini = `${anio}-${String(mes).padStart(2, '0')}-01`;
    const ok = (r) => (r.error ? [] : r.data || []);
    const [s, g, t, c, fj] = await Promise.all([
      sb.from('nom_suspensiones').select('*').eq('localidad_id', loc).eq('estado', 'VIGENTE').lte('desde', fin).gte('hasta', ini),
      sb.from('nom_embargos').select('*').eq('localidad_id', loc).eq('estado', 'ACTIVO'),
      sb.from('nom_isr_tablas').select('*').eq('anio', anio).eq('activo', true).maybeSingle(),
      sb.from('nom_cuotas_igss').select('*').eq('tipo_patrono', 'GENERAL').eq('activo', true).lte('vigente_desde', fin).order('vigente_desde', { ascending: false }).limit(1),
      sb.from('nom_empleado_conceptos').select('*').eq('localidad_id', loc)]);
    // Tipo de planilla ordinaria activo de la frecuencia del período (el de menor código) y sus operaciones por nómina.
    const tps = await sb.from('nom_tipos_planilla').select('*').eq('localidad_id', loc).eq('clase', 'ORDINARIA').eq('frecuencia', quincena ? 'QUINCENAL' : 'MENSUAL').eq('activo', true).order('codigo').limit(1);
    const tipoPlanilla = ok(tps)[0] || null;
    const op = tipoPlanilla ? await sb.from('nom_tipo_planilla_operaciones').select('*').eq('tipo_planilla_id', tipoPlanilla.id).eq('activo', true) : { data: [] };
    // Si alguien se paga a destajo y no se puede leer, la nómina no se genera: saldría en cero.
    let destajo = null;
    if ((B.empleados || []).some((e) => e.modalidad_pago === 'DESTAJO')) {
      const d = await sb.rpc('nom_destajo_periodo', { p_loc: loc, p_anio: anio, p_mes: mes, p_quincena: quincena || 0 });
      if (d.error) { window.FIN.aviso(window.UI.traducirError(d.error)); throw d.error; }
      destajo = d.data || {};
      // Salario mínimo por hora: el de los parámetros o el del catálogo (agrícola para producción; el más reciente hasta ese año).
      const mn = ok(await sb.from('nom_salarios_minimos').select('anio, actividad, circunscripcion, salario_diario').lte('anio', anio).order('anio', { ascending: false }).order('circunscripcion').limit(12));
      B.empleados.forEach((e) => { const x = destajo[e.id]; if (!x) return; const act = e.area && e.area !== 'ADMINISTRATIVA' ? 'AGRÍCOLA' : 'NO AGRÍCOLA', m = mn.find((y) => y.actividad === act), dia = num(B.par.salario_minimo) / 30 || num(m?.salario_diario); x.horas = r2(sum((x.filas || []).map((y) => num(y.horas)))); x.minimo = r2(dia / 8 * x.horas); });
    }
    return { destajo, suspensiones: ok(s), embargos: ok(g), isr: t.error ? null : t.data, cuota: ok(c)[0] || null, jornadas: B.jornadas || [], fijos: ok(fj), tipoPlanilla, operaciones: ok(op) };
  }

  // ---------- Base común: empleados, parámetros, conceptos ----------
  async function baseNomina(ctx) {
    const { sb } = ctx, loc = ctx.sel.loc;
    const [par, e, d, p, c, k] = await Promise.all([sb.from('nom_parametros').select('*').eq('localidad_id', loc).maybeSingle(), leerTodo(() => sb.from('nom_empleados').select('*').eq('localidad_id', loc).order('codigo')), sb.from('nom_departamentos').select('*').eq('localidad_id', loc).order('codigo'), sb.from('nom_puestos').select('*').eq('localidad_id', loc).order('codigo'), sb.from('nom_conceptos').select('*').eq('localidad_id', loc).order('codigo'), sb.from('nom_clasificaciones').select('*').eq('localidad_id', loc).order('codigo')]);
    if (par.error) throw par.error;
    let pr = par.data;
    if (!pr) { await sb.rpc('nom_asegurar_catalogos', { p_localidad: loc }); pr = (await sb.from('nom_parametros').select('*').eq('localidad_id', loc).maybeSingle()).data || {}; }
    const [j, mo] = await Promise.all([sb.from('nom_jornadas').select('*').eq('localidad_id', loc).order('codigo'), sb.from('nom_motivos').select('*').eq('localidad_id', loc).order('codigo')]);
    let jornadas = j.error ? [] : j.data || [];
    if (!j.error && !jornadas.length && ctx.admin) { await sb.rpc('nom_asegurar_catalogos_2', { p_localidad: loc }); jornadas = (await sb.from('nom_jornadas').select('*').eq('localidad_id', loc).order('codigo')).data || []; }
    const motivos = mo.error ? [] : (jornadas.length && !(mo.data || []).length ? (await sb.from('nom_motivos').select('*').eq('localidad_id', loc).order('codigo')).data || [] : mo.data || []);
    return { par: pr, empleados: e, deptos: d.data || [], puestos: p.data || [], conceptos: c.data || [], jornadas, motivos, clases: k.data || [] };
  }
  const deptoTxt = (B, id) => { const d = B.deptos.find((x) => x.id === id); return d ? d.nombre : 'SIN DEPARTAMENTO'; };

  // ===================== Listas simples =====================
  function lista(cont, op) {
    const ctx = montar(cont, { titulo: op.titulo, icono: op.icono, clase: 'bk-movimientos bm-solo cx-rep pf-cat', grupo: 'Nóminas, Planillas y RRHH · Catálogos' });
    const { sb } = ctx;
    let filas = [], B = null;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', op.icono); return; }
      ctx.filtros('', `${ctx.admin ? '<button type="button" class="boton primario-sm" data-accion="nuevo"><i class="ti ti-plus" aria-hidden="true"></i> Nuevo</button>' : ''}${botonesExp}`);
      try { B = await baseNomina(ctx); } catch (e) { return faltaScript(ctx, e); }
      const { data } = await sb.from(op.tabla).select('*').eq('localidad_id', ctx.sel.loc).order('codigo');
      filas = data || []; pintar();
    }
    const opciones = (c) => (c.deptos ? [['', '—'], ...B.deptos.map((d) => [d.id, d.nombre])] : c.opciones.map((o) => [o, o]));
    function pintar() {
      const ed = ctx.admin;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> ${op.ayuda}</p><div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr>${op.campos.map((c) => `<th>${c.titulo}</th>`).join('')}<th></th></tr></thead>
        <tbody>${filas.map((f) => `<tr data-id="${f.id}">${op.campos.map((c) => `<td>${c.opciones || c.deptos ? `<select data-c="${c.k}" ${ed ? '' : 'disabled'}>${opciones(c).map(([v, t]) => `<option value="${v}" ${String(f[c.k] ?? '') === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : c.tipo === 'check' ? `<input type="checkbox" data-c="${c.k}" ${f[c.k] ? 'checked' : ''} ${ed ? '' : 'disabled'}>` : `<input data-c="${c.k}" value="${esc(String(f[c.k] ?? ''))}" ${c.tipo === 'numero' ? 'type="number" step="any"' : ''} ${ed ? '' : 'disabled'}>`}</td>`).join('')}<td>${ed ? '<button type="button" class="icono-boton rp-peligro" data-quitar title="Quitar"><i class="ti ti-trash" aria-hidden="true"></i></button>' : ''}</td></tr>`).join('') || `<tr><td colspan="${op.campos.length + 1}" class="tk-vacio">Sin registros.</td></tr>`}</tbody></table></div></div>`;
    }
    const cfg = () => ({ titulo: op.titulo, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: op.titulo.slice(0, 30), archivo: op.tabla, parametros: [`Empresa: ${empresaDe(ctx)}`], columnas: op.campos.map((c) => col(c.titulo, 'texto', c.ancho || 18)), filas: filas.map((f) => ({ valores: op.campos.map((c) => (c.tipo === 'check' ? (f[c.k] ? 'Sí' : 'No') : c.deptos ? deptoTxt(B, f[c.k]) : String(f[c.k] ?? ''))) })) });
    cont.addEventListener('change', async (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar();
      const tr = e.target.closest('tr[data-id]'); const k = e.target.dataset.c; if (!tr || !k) return;
      const c = op.campos.find((x) => x.k === k);
      const v = c.tipo === 'check' ? e.target.checked : c.tipo === 'numero' ? num(e.target.value) : c.deptos ? (Number(e.target.value) || null) : e.target.value.trim().toUpperCase();
      const { error } = await sb.from(op.tabla).update({ [k]: v }).eq('id', Number(tr.dataset.id));
      if (error) { window.FIN.aviso(window.UI.traducirError(error)); cargar(); }
    });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      if (e.target.closest('[data-accion="nuevo"]')) { const { error } = await sb.from(op.tabla).insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, ...op.nuevo(filas) }); if (error) return window.FIN.aviso(window.UI.traducirError(error)); return cargar(); }
      if (e.target.closest('[data-quitar]')) { if (!confirm('¿Quitar el registro?')) return; const { error } = await sb.from(op.tabla).delete().eq('id', Number(e.target.closest('tr').dataset.id)); if (error) return window.FIN.aviso(/foreign|referen/i.test(error.message) ? 'Está en uso: márcalo inactivo' : window.UI.traducirError(error)); cargar(); }
    });
    iniciar();
  }
  const sigCod = (f) => Math.max(0, ...f.map((x) => Number(x.codigo) || 0)) + 1;
  // Unidades organizacionales (tabla nom_departamentos): áreas administrativas o funcionales de la empresa (script 410 agrega la descripción).
  window.PANTALLAS['nom-departamentos'] = (cont) => lista(cont, { titulo: 'Unidades organizacionales', icono: 'ti-sitemap', tabla: 'nom_departamentos', ayuda: 'Unidades organizacionales o departamentos de la empresa: sus áreas administrativas o funcionales (administración, contabilidad, técnico, ventas…). Agrupan a los empleados, la planilla y el costo de personal.', campos: [{ k: 'codigo', titulo: 'Unidad', tipo: 'numero', ancho: 8 }, { k: 'nombre', titulo: 'Nombre', ancho: 32 }, { k: 'descripcion', titulo: 'Descripción', ancho: 44 }, { k: 'activo', titulo: 'Activo', tipo: 'check' }], nuevo: (f) => ({ codigo: sigCod(f), nombre: 'NUEVA UNIDAD' }) });
  window.PANTALLAS['nom-puestos'] = (cont) => lista(cont, { titulo: 'Puestos', icono: 'ti-briefcase', tabla: 'nom_puestos', ayuda: 'Puestos con su unidad organizacional, salario base de referencia (no menor al salario mínimo vigente) y el código de ocupación (4 dígitos) que pide la planilla electrónica del IGSS.', campos: [{ k: 'codigo', titulo: 'Código', tipo: 'numero', ancho: 8 }, { k: 'nombre', titulo: 'Nombre', ancho: 36 }, { k: 'departamento_id', titulo: 'Unidad organizacional', deptos: true, ancho: 30 }, { k: 'salario_base', titulo: 'Salario base Q', tipo: 'numero', ancho: 14 }, { k: 'igss_ocupacion', titulo: 'Ocupación IGSS', ancho: 10 }, { k: 'activo', titulo: 'Activo', tipo: 'check' }], nuevo: (f) => ({ codigo: sigCod(f), nombre: 'NUEVO PUESTO' }) });
  window.PANTALLAS['nom-conceptos'] = (cont) => lista(cont, { titulo: 'Conceptos de ingreso y descuento', icono: 'ti-list-details', tabla: 'nom_conceptos', ayuda: 'Ingresos (comisiones, bonos, viáticos) y descuentos (judiciales, seguros) que se registran como novedades. Indica si afectan IGSS, ISR y prestaciones.', campos: [{ k: 'codigo', titulo: 'Código', ancho: 8 }, { k: 'nombre', titulo: 'Nombre', ancho: 34 }, { k: 'tipo', titulo: 'Tipo', opciones: ['INGRESO', 'DESCUENTO'] }, { k: 'afecto_igss', titulo: 'Afecto IGSS', tipo: 'check' }, { k: 'afecto_isr', titulo: 'Afecto ISR', tipo: 'check' }, { k: 'afecto_prestaciones', titulo: 'Afecto prestaciones', tipo: 'check' }, { k: 'cuenta_codigo', titulo: 'Cuenta contable', ancho: 16 }, { k: 'activo', titulo: 'Activo', tipo: 'check' }], nuevo: (f) => ({ codigo: ((u) => { let n = 1; while (u.has(`C${n}`)) n++; return `C${n}`; })(new Set(f.map((x) => String(x.codigo).toUpperCase()))), nombre: 'NUEVO CONCEPTO', tipo: 'INGRESO' }) });

  // ===================== Parámetros =====================
  window.PANTALLAS['nom-parametros'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Parámetros de nómina', icono: 'ti-adjustments', clase: 'bk-movimientos bm-solo cx-rep', grupo: 'Nóminas, Planillas y RRHH · Catálogos' });
    const { sb } = ctx;
    let B = null;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() { if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-adjustments'); return; } ctx.filtros('', ''); try { B = await baseNomina(ctx); } catch (e) { return faltaScript(ctx, e); } pintar(); }
    function pintar() {
      const p = B.par, dis = ctx.admin ? '' : 'disabled';
      const n = (k, t, step = '0.01') => `<label class="campo"><span>${t}</span><input type="number" step="${step}" name="${k}" value="${p[k] ?? ''}" ${dis}></label>`;
      const c = (k, t) => `<label class="campo"><span>${t}</span><input name="${k}" value="${esc(p[k] || '')}" list="nom-ctas" placeholder="Código de cuenta" ${dis}></label>`;
      const t = (k, tt, ph = '') => `<label class="campo"><span>${tt}</span><input name="${k}" value="${esc(p[k] ?? '')}" placeholder="${esc(ph)}" ${dis}></label>`;
      ctx.pDet.innerHTML = `<form class="bm-form cx-form cl-clasico nom-par pal-form" novalidate><div class="cl-banda">Parámetros de nómina · ${esc(empresaDe(ctx))}</div>
        <div class="sat-g" data-sec="Valores legales" data-icono="ti-percentage">${n('igss_laboral', 'IGSS laboral %', '0.001')}${n('igss_patronal', 'IGSS patronal % (IGSS + INTECAP + IRTRA)', '0.001')}${n('bonificacion_incentivo', 'Bonificación incentivo Q')}${n('salario_minimo', 'Salario mínimo mensual Q')}
          ${n('isr_deduccion_personal', 'ISR: deducción personal anual Q')}${n('isr_limite_tramo', 'ISR: límite del primer tramo Q')}${n('isr_tasa_1', 'ISR: tasa 1 %')}${n('isr_tasa_2', 'ISR: tasa 2 %')}
          <label class="campo"><span>Frecuencia de pago</span><select name="frecuencia" ${dis}>${['MENSUAL', 'QUINCENAL'].map((x) => `<option ${p.frecuencia === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
        <div class="cl-banda" data-sec="Cuentas contables" data-icono="ti-notebook">Cuentas contables de la partida de planilla</div>
        <div class="sat-g">${c('cta_sueldos', 'Gasto sueldos y salarios')}${c('cta_bonificacion', 'Gasto bonificación incentivo')}${c('cta_bono14_aguinaldo', 'Gasto Bono 14, aguinaldo y vacaciones')}${c('cta_igss_patronal', 'Gasto cuota patronal')}
          ${c('cta_igss_por_pagar', 'IGSS por pagar')}${c('cta_isr_por_pagar', 'ISR asalariados por pagar')}${c('cta_prestamos', 'Préstamos y anticipos a empleados')}${c('cta_otros_descuentos', 'Otros descuentos por pagar')}${c('cta_sueldos_por_pagar', 'Sueldos por pagar')}</div>
        ${'igss_numero_patronal' in p ? `<div class="cl-banda" data-sec="Planilla del IGSS" data-icono="ti-shield-heart">Planilla electrónica del IGSS (archivo de carga, formato 2.2.0)</div>
        <div class="sat-g">${t('igss_numero_patronal', 'Número patronal', '12345')}${t('igss_correo', 'Correo para respuestas del IGSS', 'planillas@empresa.com')}${t('igss_actividad', 'Actividad económica (código IGSS)', '452001')}${n('igss_departamento', 'Departamento (código)', '1')}${n('igss_municipio', 'Municipio (código)', '1')}
          ${n('igss_centro_codigo', 'Código del centro de trabajo', '1')}${t('igss_centro_nombre', 'Nombre del centro de trabajo', 'OFICINAS CENTRALES')}${t('igss_centro_direccion', 'Dirección del centro', '6A. AVENIDA 1-20')}${n('igss_centro_zona', 'Zona', '1')}${t('igss_centro_telefono', 'Teléfonos del centro', '2222-3333')}${t('igss_centro_contacto', 'Contacto del centro', 'NOMBRE DEL ENCARGADO')}
          ${n('igss_tipo_planilla', 'Id del tipo de planilla', '1')}${t('igss_tipo_planilla_nombre', 'Nombre del tipo de planilla', 'PLANILLA ORDINARIA')}
          <label class="campo"><span>Tipo de afiliado</span><select name="igss_tipo_afiliado" ${dis}>${[['C', 'Trabajador con IVS'], ['S', 'Trabajador sin IVS']].map(([k, x]) => `<option value="${k}" ${p.igss_tipo_afiliado === k ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
          <label class="campo"><span>Período de la planilla</span><select name="igss_periodo" ${dis}>${[['M', 'Mensual'], ['C', 'Catorcenal'], ['S', 'Semanal']].map(([k, x]) => `<option value="${k}" ${p.igss_periodo === k ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
        <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Estos datos forman el encabezado, el centro de trabajo y el tipo de planilla del archivo que se carga en servicios.igssgt.org › Patronos › Planilla electrónica (Reportes › Planilla del IGSS › «Archivo IGSS»). Usa los mismos códigos que tienes registrados en el IGSS.</p>` : ''}
        ${'prov_pct_indemnizacion' in p ? `<div class="cl-banda" data-sec="Provisión de prestaciones" data-icono="ti-calendar-dollar">Provisión mensual de prestaciones (Procesos › Provisión de prestaciones)</div>
        <div class="sat-g">${n('prov_pct_indemnizacion', 'Indemnización %', '0.001')}${n('prov_pct_aguinaldo', 'Aguinaldo %', '0.001')}${n('prov_pct_bono14', 'Bono 14 %', '0.001')}${n('prov_pct_vacaciones', 'Vacaciones %', '0.001')}
          ${c('cta_gasto_indemnizacion', 'Gasto indemnización')}${c('cta_gasto_aguinaldo', 'Gasto aguinaldo')}${c('cta_gasto_bono14', 'Gasto Bono 14')}${c('cta_gasto_vacaciones', 'Gasto vacaciones')}
          ${c('cta_prov_indemnizacion', 'Provisión indemnización (pasivo)')}${c('cta_prov_aguinaldo', 'Provisión aguinaldo (pasivo)')}${c('cta_prov_bono14', 'Provisión Bono 14 (pasivo)')}${c('cta_prov_vacaciones', 'Provisión vacaciones (pasivo)')}</div>
        <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Si provisionas cada mes, pon en «Gasto Bono 14, aguinaldo y vacaciones» la cuenta de provisión: así el pago del Bono 14 y del aguinaldo rebaja la provisión y no se duplica el gasto. Si hay una tabla de ISR para el año o cuotas IGSS vigentes en Mantenimientos, la planilla usa esas.</p>` : ''}
        <datalist id="nom-ctas" data-sec=""></datalist>
        <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Valores legales vigentes: IGSS laboral 4.83 %, patronal 10.67 % + INTECAP 1 % + IRTRA 1 % = 12.67 %, bonificación incentivo Q 250 (Decreto 37-2001), ISR asalariados 5 % hasta Q 300,000 de renta imponible y 7 % el excedente, deducción personal Q 48,000. Actualiza el salario mínimo cada año según el Acuerdo Gubernativo.</p>
        <p class="modal-error tk-error" role="alert"></p>${ctx.admin ? '<div class="pr-nueva-acc"><button type="submit" class="boton primario-sm"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar</button></div>' : ''}</form>`;
      sb.from('catalogos_cuentas').select('id').eq('localidad_id', ctx.sel.loc).eq('activo', true).order('version', { ascending: false }).limit(1).then(async (r) => { if (!r.data?.[0]) return; const cs = await leerTodo(() => sb.from('cuentas').select('codigo, nombre').eq('catalogo_id', r.data[0].id).eq('integra', false).order('codigo')); const dl = ctx.pDet.querySelector('#nom-ctas'); if (dl) dl.innerHTML = cs.map((x) => `<option value="${esc(x.codigo)}">${esc(x.nombre)}</option>`).join(''); });
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') cargar(); });
    cont.addEventListener('submit', async (e) => {
      if (!e.target.matches('.nom-par')) return; e.preventDefault();
      const el = e.target.elements, v = {};
      ['igss_laboral', 'igss_patronal', 'bonificacion_incentivo', 'salario_minimo', 'isr_deduccion_personal', 'isr_limite_tramo', 'isr_tasa_1', 'isr_tasa_2'].forEach((k) => { v[k] = num(el[k].value); });
      v.frecuencia = el.frecuencia.value;
      ['cta_sueldos', 'cta_bonificacion', 'cta_bono14_aguinaldo', 'cta_igss_patronal', 'cta_igss_por_pagar', 'cta_isr_por_pagar', 'cta_prestamos', 'cta_otros_descuentos', 'cta_sueldos_por_pagar'].forEach((k) => { v[k] = el[k].value.trim() || null; });
      if (el.igss_numero_patronal) {
        ['igss_numero_patronal', 'igss_correo', 'igss_actividad', 'igss_centro_nombre', 'igss_centro_direccion', 'igss_centro_telefono', 'igss_centro_contacto', 'igss_tipo_planilla_nombre'].forEach((k) => { const x = el[k].value.trim(); v[k] = x ? (k === 'igss_correo' ? x.toLowerCase() : x.toUpperCase()) : null; });
        ['igss_departamento', 'igss_municipio', 'igss_centro_zona'].forEach((k) => { v[k] = el[k].value === '' ? null : Math.round(num(el[k].value)); });
        v.igss_centro_codigo = Math.round(num(el.igss_centro_codigo.value)) || 1; v.igss_tipo_planilla = Math.round(num(el.igss_tipo_planilla.value)) || 1;
        v.igss_tipo_afiliado = el.igss_tipo_afiliado.value; v.igss_periodo = el.igss_periodo.value;
      }
      if (el.prov_pct_indemnizacion) {
        ['prov_pct_indemnizacion', 'prov_pct_aguinaldo', 'prov_pct_bono14', 'prov_pct_vacaciones'].forEach((k) => { v[k] = num(el[k].value); });
        ['cta_gasto_indemnizacion', 'cta_gasto_aguinaldo', 'cta_gasto_bono14', 'cta_gasto_vacaciones', 'cta_prov_indemnizacion', 'cta_prov_aguinaldo', 'cta_prov_bono14', 'cta_prov_vacaciones'].forEach((k) => { v[k] = el[k].value.trim() || null; });
      }
      const { error } = await sb.from('nom_parametros').update(v).eq('id', B.par.id);
      if (error) { e.target.querySelector('.modal-error').textContent = window.UI.traducirError(error); return; }
      window.FIN.aviso('Parámetros guardados'); cargar();
    });
    iniciar();
  };

  // ===================== Empleados =====================
  // La ficha del empleado está en nominas_empleados.js (script 402).

  // ===================== Área de la nómina (script 742) =====================
  // Cada empleado es de la nómina administrativa o de producción en fincas; quien cobra por quincena entra en las
  // nóminas de quincena y no en la mensual, aunque la empresa pague por mes.
  const AREAS = [['ADMINISTRATIVA', 'Administrativa'], ['PRODUCCIÓN EN FINCAS', 'Producción en fincas'], ['PRODUCCIÓN AVÍCOLA', 'Producción avícola']];
  // Las áreas de Cultivos y Avícola solo se ofrecen donde está habilitado ese módulo, o si el registro ya la tiene.
  const AREA_MOD = { 'PRODUCCIÓN EN FINCAS': 'cultivo', 'PRODUCCIÓN AVÍCOLA': ['avicola', 'concentrados'] };
  const areasDe = (ctx, actual) => AREAS.filter(([k]) => !AREA_MOD[k] || k === actual || !window.FIN.conModulo || window.FIN.conModulo(ctx.localidad(ctx.sel.loc), AREA_MOD[k]));
  const areaTxt = (a) => (AREAS.find(([k]) => k === a) || ['', a === 'GENERAL' ? 'Todas las áreas' : 'Administrativa'])[1];
  const conArea = (B) => B.empleados.some((e) => 'area' in e);
  const areaDe = (B, l) => l.area || B.empleados.find((e) => e.id === l.empleado_id)?.area || 'ADMINISTRATIVA';
  const pagaQuincena = (e, par) => (e.frecuencia_pago || par.frecuencia) === 'QUINCENAL';
  const hayQuincena = (B) => B.par.frecuencia === 'QUINCENAL' || B.empleados.some((e) => e.frecuencia_pago === 'QUINCENAL' && e.estado !== 'BAJA');
  // Cuando todos los empleados activos cobran por quincena, la pantalla propone la quincena en curso y no el mes completo.
  const soloQuincena = (B) => { const xs = B.empleados.filter((e) => e.estado !== 'BAJA'); return xs.length > 0 && xs.every((e) => e.frecuencia_pago === 'QUINCENAL'); };
  // Por qué una nómina ordinaria no tendría a nadie. En Detalle de salarios (det) el período se elige con el tipo de nómina.
  const porQueVacia = (B, quincena, clase, det) => {
    const xs = B.empleados.filter((e) => e.estado !== 'BAJA' && (!clase || e.clasificacion_id === Number(clase)));
    if (!xs.length) return clase ? 'No hay empleados activos en esa clasificación.' : 'La empresa no tiene empleados activos.';
    if (xs.some((e) => enNomina(e, B.par, quincena, null, clase))) return 'Los empleados no tienen días por pagar en ese período.';
    if (quincena) return det ? 'Los empleados cobran por mes: elige el tipo de nómina mensual.' : 'Los empleados cobran por mes: en «Quincena» elige «Mes completo».';
    return det ? 'Los empleados cobran por quincena: elige el tipo de nómina quincenal.' : 'Los empleados cobran por quincena: en «Quincena» elige la 1.ª o la 2.ª.';
  };
  const enNomina = (e, par, quincena, area, clase) => (!clase || e.clasificacion_id === Number(clase)) && (!area || area === 'GENERAL' || (e.area || 'ADMINISTRATIVA') === area) && (quincena ? pagaQuincena(e, par) : e.frecuencia_pago !== 'QUINCENAL');
  // Clasificación del empleado (script 774): cada nómina puede ser de una sola o de todas.
  const claseTxt = (B, id, sin = 'Todas las clasificaciones') => (id ? (B.clases || []).find((c) => c.id === Number(id))?.nombre || '' : sin);
  const claseDe = (B, l) => B.empleados.find((e) => e.id === l.empleado_id)?.clasificacion_id || 0;
  const selClase = (B, v, todas = 'Todas') => ((B.clases || []).length ? `<label class="campo"><span>Clasificación</span><select name="clase">${todas ? `<option value="">${todas}</option>` : ''}${B.clases.filter((c) => c.activo || String(c.id) === String(v)).map((c) => `<option value="${c.id}" ${String(v) === String(c.id) ? 'selected' : ''}>${esc(c.nombre)}</option>`).join('')}</select></label>` : '');
  const hayFincas = (B) => B.empleados.some((e) => e.area && e.area !== 'ADMINISTRATIVA');

  // ===================== Novedades, préstamos y vacaciones =====================
  const periodoFiltros = (f, quincenal) => `<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}" min="2000" max="2999"></label><label class="campo"><span>Mes</span><select name="mes">${MES.map((m, i) => `<option value="${i + 1}" ${f.mes === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label>${quincenal ? `<label class="campo"><span>Quincena</span><select name="quincena">${[[0, 'Mes completo'], [1, '1.ª quincena'], [2, '2.ª quincena']].map(([v, t]) => `<option value="${v}" ${f.quincena === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}`;
  window.PANTALLAS['nom-novedades'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Novedades del período', icono: 'ti-clock-plus', clase: 'bk-movimientos bm-solo cx-rep', grupo: 'Nóminas, Planillas y RRHH · Registros' });
    const { sb } = ctx;
    const h = new Date(); const f = { anio: h.getFullYear(), mes: h.getMonth() + 1, quincena: 0 };
    let B = null, novs = [];
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-clock-plus'); return; }
      try { B = await baseNomina(ctx); } catch (e) { return faltaScript(ctx, e); }
      ctx.filtros(periodoFiltros(f, hayQuincena(B)), botonesExp);
      novs = (await sb.from('nom_novedades').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio).eq('mes', f.mes).order('id')).data || [];
      pintar();
    }
    const emp = (id) => B.empleados.find((e) => e.id === id);
    const detNov = (t, clases, columna) => { const xs = novs.filter((n) => !clases || clases.includes(n.clase)); return detEmpleados(B, t, xs, [...(clases?.length === 1 ? [] : [['Clase', 'texto', (n) => n.clase]]), ['Concepto', 'texto', (n) => B.conceptos.find((c) => c.id === n.concepto_id)?.nombre || n.descripcion || ''], ...(columna !== 'monto' ? [['Cantidad', 'numero', (n) => num(n.cantidad), !!columna]] : []), ...(columna !== 'cantidad' ? [dm('Monto', 'monto')] : [])], { sub: `${MES[f.mes - 1]} ${f.anio}` }); };
    const cfg = () => ({ titulo: `Novedades de ${MES[f.mes - 1]} ${f.anio}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Novedades', archivo: `novedades_${f.anio}_${f.mes}`, parametros: [`Empresa: ${empresaDe(ctx)}`],
      columnas: [col('Empleado', 'texto', 34), col('Clase', 'texto', 16), col('Concepto', 'texto', 24), col('Cantidad', 'numero', 10), col('Monto Q', 'monto', 13), col('Descripción', 'texto', 36), col('Estado', 'texto', 12)],
      filas: novs.map((n) => ({ valores: [`${emp(n.empleado_id)?.codigo ?? ''} · ${nombre(emp(n.empleado_id))}`, n.clase, B.conceptos.find((c) => c.id === n.concepto_id)?.nombre || '', num(n.cantidad), r2(n.monto), n.descripcion || '', n.planilla_id ? 'Aplicada' : 'Pendiente'], attr: `data-n="${n.id}"` })) });
    function pintar() {
      const c = cfg();
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico">
        <div class="ec-kpis">${kpi('Novedades', novs.length, '', detNov('Novedades del período'))}${kpi('Horas extra', sum(novs.filter((n) => n.clase === 'HORAS EXTRA').map((n) => n.cantidad)), '', detNov('Horas extra', ['HORAS EXTRA'], 'cantidad'))}${kpi('Días de ausencia', sum(novs.filter((n) => n.clase === 'AUSENCIA' || n.clase === 'SUSPENSIÓN IGSS').map((n) => n.cantidad)), '', detNov('Días de ausencia', ['AUSENCIA', 'SUSPENSIÓN IGSS'], 'cantidad'))}${kpi('Otros ingresos', q(sum(novs.filter((n) => n.clase === 'INGRESO').map((n) => n.monto))), '', detNov('Otros ingresos', ['INGRESO'], 'monto'))}${kpi('Descuentos', q(sum(novs.filter((n) => n.clase === 'DESCUENTO').map((n) => n.monto))), '', detNov('Descuentos', ['DESCUENTO'], 'monto'))}</div>
        ${ctx.admin ? `<form class="pf-modform nom-nov" novalidate><label class="campo"><span>Empleado</span><select name="empleado">${B.empleados.filter((e) => e.estado === 'ACTIVO').map((e) => `<option value="${e.id}">${e.codigo} · ${esc(nombre(e))}</option>`).join('')}</select></label>
          <label class="campo"><span>Clase</span><select name="clase">${['HORAS EXTRA', 'HORAS ASUETO', 'AUSENCIA', 'SUSPENSIÓN IGSS', 'INGRESO', 'DESCUENTO'].map((x) => `<option>${x}</option>`).join('')}</select></label>
          <label class="campo"><span>Concepto (ingreso o descuento)</span><select name="concepto"><option value="">—</option>${B.conceptos.filter((x) => x.activo).map((x) => `<option value="${x.id}">${esc(x.tipo)} · ${esc(x.nombre)}</option>`).join('')}</select></label>
          <label class="campo"><span>Horas o días</span><input type="number" name="cantidad" step="0.5" min="0" value="0"></label><label class="campo"><span>Monto Q</span><input type="number" name="monto" step="0.01" min="0" value="0"></label>
          <label class="campo pf-just"><span>Descripción</span><input name="descripcion" maxlength="200"></label><button type="submit" class="boton primario-sm"><i class="ti ti-plus" aria-hidden="true"></i> Agregar</button><p class="modal-error tk-error" role="alert"></p></form>` : ''}
        <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Horas extra: en horas (se pagan al 150 %); horas en asueto: al doble (art. 128). Ausencia y suspensión IGSS: en días (rebajan el salario). Ingresos y descuentos: monto con su concepto. Toca una novedad pendiente para quitarla.</p>
        ${tabla(c, false)}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(); if (['anio', 'mes', 'quincena'].includes(e.target.name) && e.target.closest('.bk-filtros')) { f[e.target.name] = Number(e.target.value); return cargar(); } });
    cont.addEventListener('submit', async (e) => {
      if (!e.target.matches('.nom-nov')) return; e.preventDefault();
      const el = e.target.elements, clase = el.clase.value;
      if (['INGRESO', 'DESCUENTO'].includes(clase) && (!el.concepto.value || !num(el.monto.value))) { e.target.querySelector('.modal-error').textContent = 'Elige el concepto y escribe el monto.'; return; }
      if (!['INGRESO', 'DESCUENTO'].includes(clase) && !num(el.cantidad.value)) { e.target.querySelector('.modal-error').textContent = 'Escribe las horas o los días.'; return; }
      const { error } = await sb.from('nom_novedades').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, empleado_id: Number(el.empleado.value), anio: f.anio, mes: f.mes, quincena: f.quincena, clase, concepto_id: Number(el.concepto.value) || null, cantidad: num(el.cantidad.value), monto: num(el.monto.value), descripcion: el.descripcion.value.trim() || null, usuario: (window.FIN.perfil()?.usuario || '').toUpperCase() });
      if (error) { e.target.querySelector('.modal-error').textContent = window.UI.traducirError(error); return; }
      cargar();
    });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      const tr = e.target.closest('tr[data-n]'); if (!tr || !ctx.admin) return;
      const n = novs.find((x) => String(x.id) === tr.dataset.n); if (n.planilla_id) return window.FIN.aviso('La novedad ya se aplicó en una planilla pagada');
      if (!confirm('¿Quitar la novedad?')) return; await sb.from('nom_novedades').delete().eq('id', n.id); cargar();
    });
    iniciar();
  };
  window.PANTALLAS['nom-prestamos'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Anticipos y préstamos', icono: 'ti-cash-banknote', clase: 'bk-movimientos bm-solo cx-rep', grupo: 'Nóminas, Planillas y RRHH · Registros' });
    const { sb } = ctx;
    let B = null, ps = [], ver = 'ACTIVO';
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-cash-banknote'); return; }
      try { B = await baseNomina(ctx); } catch (e) { return faltaScript(ctx, e); }
      ctx.filtros(`<label class="campo"><span>Estado</span><select name="ver">${['ACTIVO', 'PAGADO', 'ANULADO', 'TODOS'].map((x) => `<option ${ver === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>`, botonesExp);
      ps = (await sb.from('nom_prestamos').select('*').eq('localidad_id', ctx.sel.loc).order('fecha', { ascending: false })).data || [];
      pintar();
    }
    const emp = (id) => B.empleados.find((e) => e.id === id);
    const cfg = () => { const ls = ps.filter((p) => ver === 'TODOS' || p.estado === ver); return { titulo: 'Anticipos y préstamos a empleados', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Prestamos', archivo: 'prestamos_empleados', parametros: [`Empresa: ${empresaDe(ctx)}`, `Estado: ${ver}`],
      columnas: [col('Fecha', 'texto', 11), col('Empleado', 'texto', 34), col('Tipo', 'texto', 11), col('Monto Q', 'monto', 13), col('Cuotas', 'entero', 8), col('Cuota Q', 'monto', 12), col('Saldo Q', 'monto', 13), col('Estado', 'texto', 11), col('Descripción', 'texto', 30)],
      filas: [...ls.map((p) => ({ valores: [fmt.fechaDia(p.fecha), nombre(emp(p.empleado_id)), p.tipo, r2(p.monto), p.cuotas, r2(p.cuota), r2(p.saldo), `¤${p.estado}`, p.descripcion || ''], attr: `data-p="${p.id}"` })), { valores: ['Total', '', '', r2(sum(ls.map((p) => p.monto))), '', '', r2(sum(ls.map((p) => p.saldo))), '', ''], tipo: 'total', det: detPrestamos(B, 'Anticipos y préstamos', ls, ver) }] }; };
    function pintar() {
      const act = ps.filter((p) => p.estado === 'ACTIVO'), dP = detPrestamos(B, 'Préstamos activos', act);
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="ec-kpis">${kpi('Préstamos activos', act.length, '', dP)}${kpi('Saldo por cobrar', q(sum(act.map((p) => p.saldo))), 'ec-fin', dP)}${kpi('Descuento por planilla', q(sum(act.map((p) => Math.min(num(p.cuota), num(p.saldo))))), '', detEmpleados(B, 'Descuento por planilla', act, [['Tipo', 'texto', (p) => p.tipo], ['Saldo', 'monto', (p) => num(p.saldo)], ['Descuento', 'monto', (p) => Math.min(num(p.cuota), num(p.saldo))]], { nota: 'Cada planilla descuenta la cuota o el saldo, lo que sea menor.' }))}</div>
        ${ctx.admin ? `<form class="pf-modform nom-pres" novalidate><label class="campo"><span>Empleado</span><select name="empleado">${B.empleados.filter((e) => e.estado === 'ACTIVO').map((e) => `<option value="${e.id}">${e.codigo} · ${esc(nombre(e))}</option>`).join('')}</select></label><label class="campo"><span>Tipo</span><select name="tipo"><option>PRÉSTAMO</option><option>ANTICIPO</option></select></label><label class="campo"><span>Fecha</span><input type="date" name="fecha" value="${fmt.hoy()}"></label><label class="campo"><span>Monto Q</span><input type="number" name="monto" step="0.01" min="0.01"></label><label class="campo"><span>Cuotas</span><input type="number" name="cuotas" min="1" value="1"></label><label class="campo pf-just"><span>Descripción</span><input name="descripcion" maxlength="200"></label><button type="submit" class="boton primario-sm"><i class="ti ti-plus" aria-hidden="true"></i> Registrar</button><p class="modal-error tk-error" role="alert"></p></form>` : ''}
        <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> La cuota se descuenta en cada planilla ordinaria hasta saldar; al pagar la planilla baja el saldo. Toca un préstamo activo para anularlo. El descuento no debe exceder lo que permite el Código de Trabajo (art. 99).</p>${tabla(cfg(), false)}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(); if (e.target.name === 'ver' && e.target.closest('.bk-filtros')) { ver = e.target.value; pintar(); } });
    cont.addEventListener('submit', async (e) => {
      if (!e.target.matches('.nom-pres')) return; e.preventDefault();
      const el = e.target.elements, monto = num(el.monto.value), cuotas = Math.max(1, Number(el.cuotas.value) || 1);
      if (!monto) { e.target.querySelector('.modal-error').textContent = 'Escribe el monto.'; return; }
      const { error } = await sb.from('nom_prestamos').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, empleado_id: Number(el.empleado.value), tipo: el.tipo.value, fecha: el.fecha.value, monto, cuotas, cuota: r2(monto / cuotas), saldo: monto, descripcion: el.descripcion.value.trim() || null });
      if (error) { e.target.querySelector('.modal-error').textContent = window.UI.traducirError(error); return; }
      cargar();
    });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      const tr = e.target.closest('tr[data-p]'); if (!tr || !ctx.admin) return;
      const p = ps.find((x) => String(x.id) === tr.dataset.p); if (p.estado !== 'ACTIVO') return;
      if (!confirm('¿Anular el préstamo?')) return; await sb.from('nom_prestamos').update({ estado: 'ANULADO' }).eq('id', p.id); cargar();
    });
    iniciar();
  };
  window.PANTALLAS['nom-vacaciones'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Vacaciones', icono: 'ti-beach', clase: 'bk-movimientos bm-solo cx-rep', grupo: 'Nóminas, Planillas y RRHH · Registros' });
    const { sb } = ctx;
    let B = null, vs = [];
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-beach'); return; }
      try { B = await baseNomina(ctx); } catch (e) { return faltaScript(ctx, e); }
      ctx.filtros('', botonesExp);
      vs = (await sb.from('nom_vacaciones').select('*').eq('localidad_id', ctx.sel.loc).order('desde', { ascending: false })).data || [];
      pintar();
    }
    const saldo = (e) => { const anios = dias(e.fecha_ingreso, e.fecha_baja || fmt.hoy()) / 365, gan = (num(e.dias_vacaciones) || 15) * anios, goz = sum(vs.filter((v) => v.empleado_id === e.id && v.estado !== 'ANULADA').map((v) => v.dias)); return { anios, gan, goz, pend: gan - goz }; };
    const cfg = () => ({ titulo: 'Saldo de vacaciones', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Vacaciones', archivo: 'vacaciones', parametros: [`Empresa: ${empresaDe(ctx)}`, `Al ${fmt.fechaDia(fmt.hoy())}`, '15 días hábiles por año (Código de Trabajo art. 130)'],
      columnas: [col('Código', 'texto', 8), col('Empleado', 'texto', 34), col('Ingreso', 'texto', 11), col('Años', 'numero', 8), col('Días ganados', 'numero', 11), col('Días gozados', 'numero', 11), col('Días pendientes', 'numero', 12), col('Valor pendiente Q', 'monto', 14)],
      filas: B.empleados.filter((e) => e.estado === 'ACTIVO').map((e) => { const s = saldo(e); return { valores: [String(e.codigo), nombre(e), fmt.fechaDia(e.fecha_ingreso), r2(s.anios), r2(s.gan), r2(s.goz), r2(s.pend), r2((num(e.salario_base) / 30) * Math.max(0, s.pend))], resaltar: s.pend > 30, det: detVacaciones(e, { anios: s.anios, ganados: s.gan, pend: s.pend, valor: (num(e.salario_base) / 30) * Math.max(0, s.pend), porAnio: num(e.dias_vacaciones) || 15, goces: vs.filter((v) => v.empleado_id === e.id && v.estado !== 'ANULADA') }) }; }) });
    function pintar() {
      const c = cfg();
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico">
        ${ctx.admin ? `<form class="pf-modform nom-vac" novalidate><label class="campo"><span>Empleado</span><select name="empleado">${B.empleados.filter((e) => e.estado === 'ACTIVO').map((e) => `<option value="${e.id}">${e.codigo} · ${esc(nombre(e))}</option>`).join('')}</select></label><label class="campo"><span>Desde</span><input type="date" name="desde" value="${fmt.hoy()}"></label><label class="campo"><span>Hasta</span><input type="date" name="hasta" value="${fmt.hoy()}"></label><label class="campo"><span>Días hábiles</span><input type="number" name="dias" step="0.5" min="0.5" placeholder="Se calculan"></label><label class="campo"><span>Período</span><input name="periodo" placeholder="${new Date().getFullYear() - 1}-${new Date().getFullYear()}"></label><label class="campo pf-just"><span>Observaciones</span><input name="observaciones"></label><button type="submit" class="boton primario-sm"><i class="ti ti-plus" aria-hidden="true"></i> Registrar goce</button><p class="modal-error tk-error" role="alert"></p></form>` : ''}
        ${tabla(c, false)}
        <div class="cl-banda">Goces registrados</div>${tabla({ columnas: [col('Empleado', 'texto'), col('Desde', 'texto'), col('Hasta', 'texto'), col('Días', 'numero'), col('Período', 'texto'), col('Observaciones', 'texto')], filas: vs.slice(0, 200).map((v) => ({ valores: [nombre(B.empleados.find((e) => e.id === v.empleado_id)), fmt.fechaDia(v.desde), fmt.fechaDia(v.hasta), num(v.dias), v.periodo || '', v.observaciones || ''] })), vacio: 'Sin goces registrados.' }, false)}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') cargar(); });
    cont.addEventListener('submit', async (e) => {
      if (!e.target.matches('.nom-vac')) return; e.preventDefault();
      const el = e.target.elements; let d = num(el.dias.value);
      if (!d) { const a = new Date(`${el.desde.value}T12:00:00`), b = new Date(`${el.hasta.value}T12:00:00`); for (let x = new Date(a); x <= b; x.setDate(x.getDate() + 1)) if (x.getDay() && x.getDay() !== 6) d++; }
      const { error } = await sb.from('nom_vacaciones').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, empleado_id: Number(el.empleado.value), desde: el.desde.value, hasta: el.hasta.value, dias: d, periodo: el.periodo.value.trim() || null, observaciones: el.observaciones.value.trim() || null });
      if (error) { e.target.querySelector('.modal-error').textContent = window.UI.traducirError(error); return; }
      cargar();
    });
    cont.addEventListener('click', (e) => { const ex = e.target.closest('[data-exp]'); if (ex) exportar(cfg(), ex.dataset.exp, false); });
    iniciar();
  };

  // ===================== Planillas =====================
  const COLS_PLANILLA = [col('Código', 'texto', 8), col('Empleado', 'texto', 30), col('Días', 'numero', 6), col('Salario', 'monto', 12), col('H. extra', 'numero', 7), col('Monto extra', 'monto', 11), col('Bonificación', 'monto', 11), col('Otros ingresos', 'monto', 11), col('Prestaciones', 'monto', 12), col('Total ingresos', 'monto', 13), col('IGSS', 'monto', 10), col('ISR', 'monto', 10), col('Préstamos', 'monto', 10), col('Otros desc.', 'monto', 10), col('Total desc.', 'monto', 12), col('Líquido', 'monto', 13), col('Patronal', 'monto', 11)];
  const K = ['dias', 'salario', 'horas_extra', 'monto_horas_extra', 'bonificacion', 'otros_ingresos', 'prestaciones', 'total_ingresos', 'igss_laboral', 'isr', 'prestamos', 'otros_descuentos', 'total_descuentos', 'liquido', 'igss_patronal'];
  function filasPlanilla(B, lineas, p) {
    const filas = [], porA = new Map(), D = p ? detsPlanilla(B, lineas, planTxt(p), (l) => detLinea(B, l, p)) : null;
    lineas.forEach((l) => { const a = areaDe(B, l), k = l.departamento_id || 0; if (!porA.has(a)) porA.set(a, new Map()); const m = porA.get(a); m.set(k, [...(m.get(k) || []), l]); });
    const areas = [...porA.keys()].sort(), ver = areas.length > 1 || areas[0] !== 'ADMINISTRATIVA';
    const todo = (ls) => K.map((k) => (k === 'dias' || k === 'horas_extra' ? '' : r2(sum(ls.map((l) => l[k])))));
    areas.forEach((ar) => { const porD = porA.get(ar), nA = areaTxt(ar);
    [...porD.entries()].forEach(([d, ls]) => {
      filas.push({ valores: [ver && nA.toUpperCase() !== deptoTxt(B, d) ? `${nA.toUpperCase()} · ${deptoTxt(B, d)}` : deptoTxt(B, d)], tipo: 'grupo', combinar: true });
      ls.sort((a, b) => (B.empleados.find((e) => e.id === a.empleado_id)?.codigo || 0) - (B.empleados.find((e) => e.id === b.empleado_id)?.codigo || 0)).forEach((l) => { const e = B.empleados.find((x) => x.id === l.empleado_id); filas.push({ valores: [String(e?.codigo ?? ''), nombre(e), ...K.map((k) => num(l[k]))], det: p ? detLinea(B, l, p) : null }); });
      if (!ver || porD.size > 1) filas.push({ valores: [`Subtotal (${ls.length})`, '', ...K.map((k) => (k === 'dias' || k === 'horas_extra' ? '' : r2(sum(ls.map((l) => l[k])))))], tipo: 'subtotal', det: D?.tot(deptoTxt(B, d), ls) });
    });
    if (ver) { const ls = [...porD.values()].flat(); filas.push({ valores: [`Total ${nA} (${ls.length})`, '', ...todo(ls)], tipo: 'subtotal', det: D?.tot(nA, ls) }); } });
    if (lineas.length) filas.push({ valores: [`Total (${lineas.length} empleados)`, '', ...K.map((k) => (k === 'dias' || k === 'horas_extra' ? '' : r2(sum(lineas.map((l) => l[k])))))], tipo: 'total', det: D?.emp });
    return filas;
  }
  window.PANTALLAS['nom-planilla'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Procesar Nómina (Planilla)', icono: 'ti-file-dollar', clase: 'bk-movimientos bm-solo cx-rep pr-rep pn-pant', grupo: 'Nóminas, Planillas y RRHH · Procesos' });
    const { sb } = ctx;
    const h = new Date(); const f = { tipo: 'ORDINARIA', anio: h.getFullYear(), mes: h.getMonth() + 1, quincena: 0, clase: '' }; let proponer = true; if (window.NOM.abrirClase) { f.clase = String(window.NOM.abrirClase); window.NOM.abrirClase = null; }
    let B = null, plas = [], actual = null, lineas = [], pol = null, paleta = 'REGISTROS';
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-file-dollar'); return; }
      try { B = await baseNomina(ctx); } catch (e) { return faltaScript(ctx, e); }
      if (f.quincena && !hayQuincena(B)) f.quincena = 0;
      if (proponer && !id && f.tipo === 'ORDINARIA' && !f.quincena && soloQuincena(B)) f.quincena = h.getDate() > 15 ? 2 : 1;
      plas = (await sb.from('nom_planillas').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio).order('numero', { ascending: false })).data || [];
      actual = plas.find((p) => p.id === id) || plas.find((p) => p.tipo === f.tipo && p.mes === f.mes && p.quincena === f.quincena && String(p.clasificacion_id || '') === f.clase && p.estado !== 'ANULADA')
        // Con «Todas» se muestra la que ya paga ese período aunque sea de una sola clasificación.
        || (!f.clase && plas.find((p) => p.tipo === f.tipo && p.mes === f.mes && p.quincena === f.quincena && p.estado !== 'ANULADA')) || null;
      if (f.clase && !B.clases.some((c) => String(c.id) === f.clase)) f.clase = '';
      if (actual && id) { f.clase = String(actual.clasificacion_id || ''); f.tipo = actual.tipo; f.mes = actual.mes; f.quincena = actual.quincena || 0; }
      lineas = actual ? (await sb.from('nom_planilla_lineas').select('*').eq('planilla_id', actual.id)).data || [] : [];
      pol = await window.NOM_POLIZA.leer(ctx, actual);
      ctx.filtros(`<label class="campo"><span>Tipo</span><select name="tipo">${['ORDINARIA', 'BONO 14', 'AGUINALDO', 'LIQUIDACIÓN'].map((x) => `<option ${f.tipo === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>${periodoFiltros(f, f.tipo === 'ORDINARIA' && hayQuincena(B))}${selClase(B, f.clase)}
        <label class="campo"><span>Planilla</span><select name="pla">${plas.map((p) => `<option value="${p.id}" ${actual?.id === p.id ? 'selected' : ''}>No. ${p.numero} · ${p.tipo} · ${M3[p.mes - 1]}${p.quincena ? ` Q${p.quincena}` : ''}${p.clasificacion_id ? ` · ${esc(claseTxt(B, p.clasificacion_id))}` : ''} · ${p.estado}</option>`).join('') || '<option value="">Sin planillas</option>'}</select></label>`,
        `${ctx.admin && f.tipo !== 'LIQUIDACIÓN' ? '<button type="button" class="boton primario-sm" data-accion="calcular"><i class="ti ti-calculator" aria-hidden="true"></i> Calcular planilla</button>' : ''}${botonesExp}`);
      pintar();
    }
    const cfg = () => ({ titulo: `Planilla ${actual?.tipo || f.tipo} No. ${actual?.numero || ''} · ${MES[(actual?.mes || f.mes) - 1]} ${actual?.anio || f.anio}${actual?.quincena ? ` · ${actual.quincena}.ª quincena` : ''}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Planilla', archivo: `planilla_${actual?.numero || ''}`,
      parametros: [`Empresa: ${empresaDe(ctx)}`, ...(B.clases.length ? [`Clasificación: ${claseTxt(B, actual?.clasificacion_id)}`] : []), `Estado: ${actual?.estado || ''}`, `Elaboró: ${actual?.elaborado_por || ''}`, ...(actual?.aprobado_por ? [`Aprobó: ${actual.aprobado_por}`] : [])], firmas: ['Elaboró', 'Revisó', 'Autorizó'], columnas: COLS_PLANILLA, filas: filasPlanilla(B, lineas, actual),
      graficas: [...(new Set(lineas.map((l) => areaDe(B, l))).size > 1 ? [G().barras('Costo por área (ingresos + patronal, Q)', AREAS.map(([a, t]) => { const v = sum(lineas.filter((l) => areaDe(B, l) === a).map((l) => num(l.total_ingresos) + num(l.igss_patronal))); return { etiqueta: t, valor: v, texto: q(v) }; }), G().COLORES.VERDE)] : []), G().barras('Costo por departamento (ingresos + patronal, Q)', [...new Set(lineas.map((l) => l.departamento_id || 0))].map((d) => { const ls = lineas.filter((l) => (l.departamento_id || 0) === d); const v = sum(ls.map((l) => num(l.total_ingresos) + num(l.igss_patronal))); return { etiqueta: deptoTxt(B, d), valor: v, texto: q(v) }; }).sort((a, b) => b.valor - a.valor))] });
    // Resultado del proceso: una tarjeta por cada elemento que calculó la nómina; al presionarla se abre su detalle por empleado.
    function resultados(p, D) {
      const op = { sub: planTxt(p), det: (l) => detLinea(B, l, p) }, tot = (k) => r2(sum(lineas.map((l) => num(l[k]))));
      const dAus = (l) => num(l.detalle?.ausencias) + num(l.detalle?.suspension), dias = r2(sum(lineas.map(dAus)));
      const emps = (n) => `${n} empleado${n === 1 ? '' : 's'}`;
      const tarj = (cls, ic, t, v, sub, hay, det) => `<div class="pn-r ${hay ? cls : 'pn-0'}"${hay && det ? window.DETALLE.attr(det) : ''}><i class="ti ${ic}" aria-hidden="true"></i><span><small>${t}</small><b>${v}</b><em>${hay ? sub : 'Sin movimientos'}</em></span></div>`;
      const el = (cls, ic, t, k, cols, sub) => { const con = lineas.filter((l) => num(l[k])); return tarj(cls, ic, t, q(tot(k)), sub || emps(con.length), con.length > 0, detEmpleados(B, t, con, cols || [dm(t, k)], op)); };
      const ord = p.tipo === 'ORDINARIA', v = window.NOM_POLIZA.vigente(pol), falta = p.partida_error && !v;
      return `<section class="pn-res" aria-label="Resultado del proceso"><header><b>Resultado del proceso</b><span class="pn-l pn-ing">Ingresos</span><span class="pn-l pn-des">Descuentos</span><span class="pn-l pn-emp">Costo de la empresa</span><span class="pn-l pn-pol">Contabilidad</span><span class="pn-sel" data-gr-aqui></span></header><div class="pn-g">
        ${p.tipo === 'ORDINARIA' || tot('salario') ? el('pn-ing', 'ti-user-dollar', 'Sueldos', 'salario', [['Días', 'numero', (l) => num(l.dias)], dm('Sueldo', 'salario')]) : ''}
        ${lineas.some((l) => l.detalle?.destajo) ? (() => { const xs = lineas.filter((l) => l.detalle?.destajo), g = (k) => (l) => num(l.detalle.destajo[k]), b = xs.filter((l) => g('minimo')(l) > g('valor')(l)).length; return tarj(b ? 'pn-mal' : 'pn-ing', 'ti-hammer', 'Destajo incluido', q(sum(xs.map(g('valor')))), b ? `${b} bajo el mínimo` : emps(xs.length), true, detEmpleados(B, 'Pago a destajo', xs, [['Actividades', 'numero', g('tareas')], ['Sin valor', 'numero', g('sin_valor')], ['Horas', 'numero', g('horas')], ['Destajo', 'monto', g('valor')], ['Salario mínimo por esas horas', 'monto', g('minimo')], ['Falta para el mínimo', 'monto', (l) => Math.max(0, r2(g('minimo')(l) - g('valor')(l)))]], op)); })() : ''}
        ${ord ? el('pn-ing', 'ti-clock-plus', 'Horas extra', 'monto_horas_extra', [['Horas', 'numero', (l) => num(l.horas_extra)], dm('Monto', 'monto_horas_extra')], `${tot('horas_extra')} horas`) : ''}
        ${ord || tot('bonificacion') ? el('pn-ing', 'ti-gift', 'Bonificación', 'bonificacion') : ''}
        ${ord || tot('otros_ingresos') ? el('pn-ing', 'ti-circle-plus', 'Otros ingresos', 'otros_ingresos') : ''}
        ${!ord || tot('prestaciones') ? el('pn-ing', 'ti-confetti', 'Prestaciones', 'prestaciones') : ''}
        ${ord ? tarj('pn-des', 'ti-calendar-off', 'Ausencias', `${dias} día${dias === 1 ? '' : 's'}`, emps(lineas.filter(dAus).length), dias > 0, detEmpleados(B, 'Ausencias y suspensiones', lineas.filter(dAus), [['Ausencias', 'numero', (l) => num(l.detalle?.ausencias)], ['Suspensión', 'numero', (l) => num(l.detalle?.suspension)]], op)) : ''}
        ${el('pn-des', 'ti-shield-heart', 'IGSS laboral', 'igss_laboral')}
        ${el('pn-des', 'ti-receipt-tax', 'ISR', 'isr', [dm('Ingresos', 'total_ingresos'), dm('ISR', 'isr')])}
        ${el('pn-des', 'ti-cash-banknote', 'Préstamos', 'prestamos')}
        ${el('pn-des', 'ti-circle-minus', 'Otros descuentos', 'otros_descuentos')}
        ${el('pn-emp', 'ti-building', 'Cuota patronal', 'igss_patronal')}
        <button type="button" class="pn-r ${v ? 'pn-pol' : falta ? 'pn-mal' : 'pn-0'}" data-np="${v ? 'detalle' : 'vista'}" ${v || pol?.vista?.lineas?.length ? '' : 'disabled'} title="${esc(falta ? p.partida_error : v ? 'Ver el detalle de la póliza' : '')}"><i class="ti ti-notebook" aria-hidden="true"></i><span><small>Póliza contable</small><b>${v ? window.DETALLE.nPartida(pol.partida) : 'Pendiente'}</b><em>${v ? 'Generada' : falta ? 'Ver qué falta' : 'Sin generar'}</em></span></button>
      </div></section>`;
    }
    function pintar() {
      const p = actual;
      if (!p) { ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><p class="ck-elige"><i class="ti ti-file-dollar" aria-hidden="true"></i> No hay planilla ${f.tipo.toLowerCase()} de ${MES[f.mes - 1]} ${f.anio}. ${ctx.admin && f.tipo !== 'LIQUIDACIÓN' ? 'Registra las novedades y presiona «Calcular planilla».' : f.tipo === 'LIQUIDACIÓN' ? 'Las liquidaciones se calculan en Procesos › Liquidación laboral.' : ''}</p></div>`; return; }
      const yo = (window.FIN.perfil()?.usuario || '').toUpperCase();
      const D = detsPlanilla(B, lineas, planTxt(p), (l) => detLinea(B, l, p));
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico">
        <section class="pr-cab"><div class="pr-id"><small>Planilla ${esc(p.tipo.toLowerCase())}</small><b>No. ${p.numero}</b>${marca(p.estado)}</div>
          <div class="pr-datos"><span><small>Período</small>${MES[p.mes - 1]} ${p.anio}${p.quincena ? ` · ${p.quincena}.ª quincena` : ''}</span>${B.clases.length ? `<span><small>Clasificación</small>${esc(claseTxt(B, p.clasificacion_id, 'Todas'))}</span>` : ''}${hayFincas(B) ? `<span><small>Área</small>${areaTxt(p.area || 'GENERAL')}</span>` : ''}<span><small>Fecha de pago</small>${fmt.fechaDia(p.fecha_pago)}</span><span><small>Elaboró</small>${esc(p.elaborado_por || '')}</span>${p.aprobado_por ? `<span><small>Aprobó</small>${esc(p.aprobado_por)}</span>` : ''}${p.pagado_por ? `<span><small>Pagó</small>${esc(p.pagado_por)}</span>` : ''}${p.partida_id ? '<span><small>Partida</small>generada</span>' : ''}${p.motivo_anulacion ? `<span class="pc-rojo"><small>Anulada</small>${esc(p.motivo_anulacion)}</span>` : ''}</div>
          <div class="pr-acc">${p.tipo === 'ORDINARIA' ? '<button type="button" class="boton secundario-sm" data-accion="detalle"><i class="ti ti-cash-register" aria-hidden="true"></i> Detalle de salarios</button>' : ''}${ctx.admin && p.estado === 'CALCULADA' && lineas.length ? `<button type="button" class="boton primario-sm" data-accion="APROBAR" ${yo === p.elaborado_por && !window.FIN.esSuperAdmin() ? 'title="Quien calculó no puede aprobar"' : ''}><i class="ti ti-check" aria-hidden="true"></i> Aprobar</button>` : ''}${ctx.admin && p.estado === 'APROBADA' ? '<button type="button" class="boton primario-sm" data-accion="PAGAR"><i class="ti ti-cash" aria-hidden="true"></i> Registrar pago</button>' : ''}${window.NOM_POLIZA.linea(ctx, pol)}${ctx.admin && ['CALCULADA', 'APROBADA'].includes(p.estado) ? '<button type="button" class="boton secundario-sm" data-accion="ANULAR"><i class="ti ti-ban" aria-hidden="true"></i> Anular</button>' : ''}</div></section>
        <div class="pn-barra"><div class="rp-pestanas" role="tablist">${[['REGISTROS', `Registros <b>${lineas.length}</b>`, 'ti-list-details'], ['GRAFICAS', 'Gráficas', 'ti-chart-bar']].map(([k, t, i]) => `<button type="button" role="tab" aria-selected="${k === paleta}" class="${k === paleta ? 'activa' : ''}" data-paleta="${k}"><i class="ti ${i}" aria-hidden="true"></i> ${t}</button>`).join('')}</div>
        <ol class="pf-ciclo">${(() => { const v = window.NOM_POLIZA.vigente(pol), k = { CALCULADA: 1, APROBADA: 2, PAGADA: 3 }[p.estado] || 0; return [['Calcular', k > 0], ['Contabilizar', v], ['Aprobar', k > 1], ['Pagar', k > 2]].map(([t, si], i, a) => `<li class="${si ? 'hecho' : k && a.findIndex((y) => !y[1]) === i ? 'actual' : ''}">${si ? '<i class="ti ti-check" aria-hidden="true"></i> ' : ''}${t}</li>`).join(''); })()}</ol></div>
        <div class="ec-kpis pn-k">${kpi('Empleados', p.empleados, '', D.emp)}${kpi('Total ingresos', q(p.total_ingresos), '', D.ing)}${kpi('Descuentos', q(p.total_descuentos), '', D.des)}${kpi('Líquido a pagar', q(p.total_liquido), 'ec-fin', D.liq)}</div>
        ${paleta === 'GRAFICAS' ? `<div class="pn-graf">${resultados(p, D)}<section class="pr-graficas">${graficas().map((g) => `<div>${g.join('')}</div>`).join('')}</section></div>` : !lineas.length && p.tipo === 'ORDINARIA' && p.estado === 'CALCULADA' ? `<p class="ck-elige"><i class="ti ti-info-circle" aria-hidden="true"></i> <span>La planilla no tiene empleados.</span> <span>${porQueVacia(B, p.quincena, p.clasificacion_id)}</span> <span>Anula esta planilla vacía y calcula la correcta.</span></p>` : tabla(cfg(), false)}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont); acomodar();
    }
    // Gráficas de la paleta: las del reporte y las del resultado por concepto y por empleado.
    function graficas() {
      const t = (k) => sum(lineas.map((l) => num(l[k]))), it = (xs) => xs.map(([e, k]) => ({ etiqueta: e, valor: t(k), texto: q(t(k)) })), n = 15;
      const porLiq = lineas.filter((l) => num(l.liquido) > 0).sort((a, b) => num(b.liquido) - num(a.liquido));
      const liq = G().barras(`Líquido por empleado (Q)${porLiq.length > n ? ` · los ${n} mayores` : ''}`, porLiq.slice(0, n).map((l) => ({ etiqueta: nombre(B.empleados.find((e) => e.id === l.empleado_id)), valor: num(l.liquido), texto: q(l.liquido) })));
      return [[...cfg().graficas,
        G().barras('Ingresos por concepto (Q)', it([['SUELDOS', 'salario'], ['HORAS EXTRA', 'monto_horas_extra'], ['BONIFICACIÓN', 'bonificacion'], ['OTROS INGRESOS', 'otros_ingresos'], ['PRESTACIONES', 'prestaciones']]), G().COLORES.VERDE),
        G().barras('Descuentos por concepto (Q)', it([['IGSS LABORAL', 'igss_laboral'], ['ISR', 'isr'], ['PRÉSTAMOS', 'prestamos'], ['OTROS DESCUENTOS', 'otros_descuentos']]), G().COLORES.NARANJA)], [liq]];
    }
    // El alto de las filas se ajusta para que se vean todos los registros; si no caben ni compactas, la tabla se desplaza.
    function acomodar() {
      const w = ctx.pDet.querySelector('.pr-tabla'); if (!w) return;
      w.style.removeProperty('--pn-fila'); w.classList.remove('pn-densa');
      if (window.innerWidth < 768) return;
      const n = w.querySelectorAll('tbody tr').length, alto = Math.min(26, Math.floor((w.clientHeight - w.querySelector('thead').offsetHeight - 2) / n * 10) / 10);
      w.style.setProperty('--pn-fila', `${Math.max(16, alto)}px`); w.classList.toggle('pn-densa', alto < 21);
    }
    const alCambiar = () => { if (!ctx.pDet.isConnected) return window.removeEventListener('resize', alCambiar); acomodar(); };
    window.addEventListener('resize', alCambiar);
    async function calcular() {
      if (actual && actual.tipo === f.tipo && actual.estado === 'CALCULADA' && !confirm('¿Recalcular la planilla? Se reemplazan sus líneas con las novedades actuales.')) return;
      if (actual && actual.estado !== 'CALCULADA' && actual.tipo === f.tipo && actual.mes === f.mes && actual.quincena === f.quincena && actual.estado !== 'ANULADA') return window.FIN.aviso(`La planilla ${actual.numero} ya está ${actual.estado.toLowerCase()}: anúlala para recalcular`);
      const act = B.empleados.filter((e) => (e.estado !== 'BAJA' || (e.fecha_baja && e.fecha_baja >= `${f.anio}-${String(f.mes).padStart(2, '0')}-01`)) && (f.tipo === 'ORDINARIA' ? enNomina(e, B.par, f.quincena, null, f.clase) : !f.clase || String(e.clasificacion_id) === f.clase));
      // La nómina de todos y la de una clasificación pagarían dos veces a la misma persona.
      const otra = plas.find((p) => p.tipo === f.tipo && p.mes === f.mes && p.quincena === (f.tipo === 'ORDINARIA' ? f.quincena : 0) && p.estado !== 'ANULADA' && String(p.clasificacion_id || '') !== f.clase && (!p.clasificacion_id || !f.clase));
      if (otra) return window.FIN.aviso(`La planilla ${otra.numero} (${claseTxt(B, otra.clasificacion_id)}) ya paga ese período: anúlala o elige la misma clasificación`);
      let ls;
      if (f.tipo === 'ORDINARIA') {
        const [n, p] = await Promise.all([sb.from('nom_novedades').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio).eq('mes', f.mes).is('planilla_id', null), sb.from('nom_prestamos').select('*').eq('localidad_id', ctx.sel.loc).eq('estado', 'ACTIVO')]);
        const novs = (n.data || []).filter((x) => !f.quincena || !x.quincena || x.quincena === f.quincena);
        const X = await extrasPeriodo(sb, ctx.sel.loc, f.anio, f.mes, B, f.quincena);
        ls = act.map((e) => calcularOrdinaria(e, B.par, novs, p.data || [], B.conceptos, f.anio, f.mes, f.quincena, X)).filter(Boolean);
      } else {
        const H = await historialDestajo(sb, ctx.sel.loc, act, `${f.anio - 1}-07-01`, `${f.anio}-11-30`).catch((e) => { window.FIN.aviso(window.UI.traducirError(e)); return null; }); if (!H) return;
        const enPer = (h) => (f.tipo === 'BONO 14' ? claveMes(h.anio, h.mes) <= `${f.anio}-06` : claveMes(h.anio, h.mes) >= `${f.anio - 1}-12`);
        ls = act.map((e) => calcularPrestacion(e, f.tipo, f.anio, (H.get(e.id) || []).filter(enPer))).filter(Boolean);
      }
      if (!ls.length) return window.FIN.aviso(f.tipo === 'ORDINARIA' ? porQueVacia(B, f.quincena, f.clase) : 'No hay empleados para la planilla (revisa el catálogo de empleados)');
      let id = actual && actual.estado === 'CALCULADA' && actual.tipo === f.tipo && actual.mes === f.mes && actual.quincena === f.quincena ? actual.id : null;
      if (f.tipo === 'ORDINARIA' && !(await window.NOM_REPETIDA(sb, ctx.sel.loc, { anio: f.anio, mes: f.mes, quincena: f.quincena, empleados: ls.map((l) => l.empleado_id), excepto: id }))) return;
      if (!id) { const r = await sb.from('nom_planillas').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, numero: 0, tipo: f.tipo, anio: f.anio, mes: f.mes, quincena: f.tipo === 'ORDINARIA' ? f.quincena : 0, fecha_pago: fmt.hoy(), ...(f.clase ? { clasificacion_id: Number(f.clase) } : {}) }).select('id').single(); if (r.error) return window.FIN.aviso(window.UI.traducirError(r.error)); id = r.data.id; }
      else await sb.from('nom_planilla_lineas').delete().eq('planilla_id', id);
      const { error } = await sb.from('nom_planilla_lineas').insert(ls.map((l) => ({ ...l, planilla_id: id })));
      if (error) return window.FIN.aviso(window.UI.traducirError(error));
      await cargar(id); window.NOM_POLIZA.avisar(pol, `Planilla calculada: ${ls.length} empleado(s)${bajoMinimo(ls)}`);
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { proponer = true; return cargar(null); } const n = e.target.name; if (!e.target.closest('.bk-filtros')) return; if (n === 'tipo') { f.tipo = e.target.value; if (f.tipo === 'BONO 14') f.mes = 7; if (f.tipo === 'AGUINALDO') f.mes = 12; return cargar(null); } if (['anio', 'mes', 'quincena'].includes(n)) { if (n === 'quincena') proponer = false; f[n] = Number(e.target.value); return cargar(null); } if (n === 'clase') { f.clase = e.target.value; return cargar(null); } if (n === 'pla') return cargar(Number(e.target.value)); });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return actual ? exportar(cfg(), ex.dataset.exp) : null;
      const pa = e.target.closest('[data-paleta]'); if (pa) { paleta = pa.dataset.paleta; pintar(); return ctx.pDet.querySelector(`[data-paleta=${paleta}]`)?.focus(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (!a) return;
      if (a === 'calcular') return calcular();
      // Detalle de salarios abre esta misma nómina.
      if (a === 'detalle') { window.NOM.abrirDetalle = { loc: ctx.sel.loc, id: actual.id }; location.hash = '#/nominas/nom-detalle-salarios'; return; }
      let motivo = null;
      if (a === 'ANULAR') { motivo = prompt('Motivo de la anulación:'); if (!motivo) return; } else if (!confirm({ APROBAR: `¿Aprobar la planilla?${bajoMinimo(lineas)}`, PAGAR: '¿Registrar el pago de la planilla? Se descuentan las cuotas de préstamos y se cierran las novedades.' }[a])) return;
      const { error } = await sb.rpc('nom_cambiar_estado_planilla', { p_id: actual.id, p_accion: a, p_motivo: motivo });
      if (error) return window.FIN.aviso(window.UI.traducirError(error));
      await cargar();
      if (a === 'PAGAR') window.NOM_POLIZA.avisar(pol);
    });
    window.NOM_POLIZA.eventos(cont, ctx, () => pol, () => cargar());
    iniciar();
  };

  // ===================== Liquidación laboral =====================
  window.PANTALLAS['nom-liquidacion'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Liquidación laboral', icono: 'ti-user-minus', clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: 'Nóminas, Planillas y RRHH · Procesos' });
    const { sb } = ctx;
    const f = { empleado: '', baja: fmt.hoy(), motivo: 'RENUNCIA' };
    let B = null, vac = [], prest = [], R = null, pag, turno = 0;
    // Antes de mostrarla se revisa lo que la nómina del mes ya pagó; solo vale la última consulta.
    const mostrar = async () => { const n = ++turno, p = await window.NOM_PAGADO(sb, ctx.sel.loc, Number(f.empleado), f.baja); if (n === turno) { pag = p; pintar(); } };
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-user-minus'); return; }
      try { B = await baseNomina(ctx); } catch (e) { return faltaScript(ctx, e); }
      const [v, p] = await Promise.all([sb.from('nom_vacaciones').select('empleado_id, dias, estado').eq('localidad_id', ctx.sel.loc), sb.from('nom_prestamos').select('*').eq('localidad_id', ctx.sel.loc).eq('estado', 'ACTIVO')]);
      vac = (v.data || []).filter((x) => x.estado !== 'ANULADA'); prest = p.data || [];
      const act = B.empleados.filter((e) => e.estado !== 'BAJA'); if (!act.some((e) => String(e.id) === String(f.empleado))) f.empleado = act[0]?.id || '';
      ctx.filtros(`<label class="campo"><span>Empleado</span><select name="empleado">${act.map((e) => `<option value="${e.id}" ${String(f.empleado) === String(e.id) ? 'selected' : ''}>${e.codigo} · ${esc(nombre(e))}</option>`).join('') || '<option value="">Sin empleados</option>'}</select></label>
        <label class="campo"><span>Fecha de baja</span><input type="date" name="baja" value="${f.baja}"></label><label class="campo"><span>Motivo</span><select name="motivo">${['RENUNCIA', 'DESPIDO INJUSTIFICADO', 'DESPIDO JUSTIFICADO', 'FIN DE CONTRATO', 'MUTUO ACUERDO'].map((x) => `<option ${f.motivo === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>`,
        `${ctx.admin ? '<button type="button" class="boton primario-sm" data-accion="guardar"><i class="ti ti-device-floppy" aria-hidden="true"></i> Guardar liquidación</button>' : ''}${botonesExp}`);
      await mostrar();
    }
    const emp = () => B.empleados.find((e) => String(e.id) === String(f.empleado));
    function cfg() {
      const e = emp(); if (!e) return { columnas: [col('Concepto', 'texto')], filas: [], vacio: 'Elige un empleado.' };
      R = calcularLiquidacion(e, B.par, f.baja, f.motivo, sum(vac.filter((v) => v.empleado_id === e.id).map((v) => v.dias)), prest, pag);
      return { titulo: `Liquidación laboral · ${nombre(e)}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Liquidacion', archivo: `liquidacion_${e.codigo}`, firmas: ['Trabajador (recibí conforme)', 'Patrono / Representante legal'],
        parametros: [`Empresa: ${empresaDe(ctx)}`, `Empleado ${e.codigo} · DPI ${e.dpi || '—'}`, `Ingreso ${fmt.fechaDia(e.fecha_ingreso)} · baja ${fmt.fechaDia(f.baja)}`, `Motivo: ${f.motivo}`, `Salario base ${q(e.salario_base)}`],
        columnas: [col('Concepto', 'texto', 40), col('Detalle', 'texto', 50), col('Monto Q', 'monto', 16)], filas: [...R.partes.map(([t, v, d]) => ({ valores: [t, d, r2(v)] })), { valores: ['LÍQUIDO A PAGAR', '', R.liquido], tipo: 'total', det: dLiq() }] };
    }
    // Cada concepto se explica con el salario base que lo forma (mismas fórmulas de calcularLiquidacion).
    const dLiq = () => emp() && detPartes('Líquido a pagar', cuadrar(R.partes.map(([t, v, d]) => [t, d, v]), R.liquido, 'Sin desglosar'), { sub: `${nombre(emp())} · ${f.motivo}`, total: R.liquido });
    const dInd = () => { const e = emp(); if (!e) return null; const b = num(e.salario_base), a = dias(e.fecha_ingreso, f.baja) / 365, si = f.motivo === 'DESPIDO INJUSTIFICADO', t = `${a.toFixed(2)} año(s)`; return si ? detPartes('Indemnización', [['Salario base', `Q ${fmt.monto(b)} × ${t}`, b * a], ['1/6 de aguinaldo', `Q ${fmt.monto(b / 6)} × ${t}`, b / 6 * a], ['1/6 de Bono 14', `Q ${fmt.monto(b / 6)} × ${t}`, b / 6 * a]], { sub: nombre(e), total: R.linea.detalle.indemnizacion }) : null; };
    const dPres = () => { if (!emp()) return null; const d = R.linea.detalle; return detPartes('Prestaciones (aguinaldo, Bono 14, vacaciones)', [['Aguinaldo proporcional', R.partes[3][2], d.aguinaldo], ['Bono 14 proporcional', R.partes[4][2], d.bono14], ['Vacaciones pendientes', R.partes[5][2], d.vacaciones]], { sub: nombre(emp()) }); };
    function pintar() {
      const c = cfg();
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico">${R ? `<div class="ec-kpis">${kpi('Indemnización', q(R.linea.detalle.indemnizacion), '', dInd())}${kpi('Prestaciones (aguinaldo, Bono 14, vacaciones)', q(R.linea.detalle.aguinaldo + R.linea.detalle.bono14 + R.linea.detalle.vacaciones), '', dPres())}${kpi('Líquido a pagar', q(R.liquido), 'ec-fin', dLiq())}</div>` : ''}
        <p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Indemnización solo por despido injustificado (Código de Trabajo art. 82): un salario por año, más 1/6 de aguinaldo y 1/6 de Bono 14. Aguinaldo y Bono 14 proporcionales; vacaciones pendientes según los días por año del empleado menos lo gozado, hasta 5 años (art. 136). Al pagar la planilla de liquidación el empleado queda de baja.</p>${tabla(c, false)}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(); if (['empleado', 'baja', 'motivo'].includes(e.target.name)) { f[e.target.name] = e.target.value; mostrar(); } });
    cont.addEventListener('click', async (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      if (!e.target.closest('[data-accion="guardar"]') || !R) return;
      if (!confirm(`¿Guardar la liquidación de ${nombre(emp())} por ${q(R.liquido)}? Queda como planilla de liquidación para aprobar y pagar.`)) return;
      await sb.from('nom_empleados').update({ fecha_baja: f.baja, motivo_baja: f.motivo }).eq('id', emp().id);
      const r = await sb.from('nom_planillas').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, numero: 0, tipo: 'LIQUIDACIÓN', anio: Number(f.baja.slice(0, 4)), mes: Number(f.baja.slice(5, 7)), fecha_pago: f.baja, descripcion: `LIQUIDACIÓN ${nombre(emp())} · ${f.motivo}` }).select('id').single();
      if (r.error) return window.FIN.aviso(window.UI.traducirError(r.error));
      const { error } = await sb.from('nom_planilla_lineas').insert({ ...R.linea, planilla_id: r.data.id });
      if (error) return window.FIN.aviso(window.UI.traducirError(error));
      window.FIN.aviso('Liquidación guardada: apruébala y págala en Procesos › Planillas (tipo Liquidación)');
    });
    iniciar();
  };

  // ===================== Reportes =====================
  const DEF = {
    'nom-reporte-planilla': 'Planilla del período', 'nom-boletas': 'Boletas de pago', 'nom-planilla-igss': 'Planilla del IGSS', 'nom-retenciones-isr': 'Retenciones de ISR',
    'nom-libro-salarios': 'Libro de salarios', 'nom-costo-personal': 'Costo de personal', 'nom-provision-prestaciones': 'Provisión de prestaciones'
  };
  function reporte(cont, id) {
    const ctx = montar(cont, { titulo: DEF[id], icono: 'ti-report', clase: 'bk-movimientos bm-solo cx-rep pr-rep', grupo: 'Nóminas, Planillas y RRHH · Reportes' });
    const { sb } = ctx;
    const h = new Date(); const f = { anio: h.getFullYear(), mes: h.getMonth() + 1, pla: '', empleado: '', graficas: true };
    let B = null, plas = [], lineas = [], cfg = null;
    const anual = ['nom-retenciones-isr', 'nom-libro-salarios', 'nom-costo-personal'].includes(id), porPlanilla = ['nom-reporte-planilla', 'nom-boletas'].includes(id);
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-report'); return; }
      try { B = await baseNomina(ctx); } catch (e) { return faltaScript(ctx, e); }
      plas = (await sb.from('nom_planillas').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio).in('estado', ['APROBADA', 'PAGADA']).order('numero', { ascending: false })).data || [];
      if (porPlanilla && !plas.some((p) => String(p.id) === String(f.pla))) f.pla = plas[0]?.id || '';
      const ids = porPlanilla ? (f.pla ? [Number(f.pla)] : []) : plas.filter((p) => anual || p.mes === f.mes).map((p) => p.id);
      lineas = ids.length ? await leerTodo(() => sb.from('nom_planilla_lineas').select('*').in('planilla_id', ids).order('id')) : [];
      ctx.filtros(`<label class="campo cx-anio"><span>Año</span><input type="number" name="anio" value="${f.anio}" min="2000" max="2999"></label>
        ${!anual && !porPlanilla && id !== 'nom-provision-prestaciones' ? `<label class="campo"><span>Mes</span><select name="mes">${MES.map((m, i) => `<option value="${i + 1}" ${f.mes === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label>` : ''}
        ${id === 'nom-provision-prestaciones' ? `<label class="campo"><span>Mes</span><select name="mes">${MES.map((m, i) => `<option value="${i + 1}" ${f.mes === i + 1 ? 'selected' : ''}>${m}</option>`).join('')}</select></label>` : ''}
        ${porPlanilla ? `<label class="campo"><span>Planilla aprobada o pagada</span><select name="pla">${plas.map((p) => `<option value="${p.id}" ${String(f.pla) === String(p.id) ? 'selected' : ''}>No. ${p.numero} · ${p.tipo} · ${M3[p.mes - 1]}${p.quincena ? ` Q${p.quincena}` : ''}</option>`).join('') || '<option value="">Sin planillas</option>'}</select></label>` : ''}
        ${id === 'nom-libro-salarios' ? `<label class="campo"><span>Empleado</span><select name="empleado"><option value="">Todos</option>${B.empleados.map((e) => `<option value="${e.id}" ${String(f.empleado) === String(e.id) ? 'selected' : ''}>${e.codigo} · ${esc(nombre(e))}</option>`).join('')}</select></label>` : ''}
        <label class="pc-check"><input type="checkbox" name="graficas" ${f.graficas ? 'checked' : ''}> Gráficas</label>`, botonesExp);
      cfg = construir(); pintar();
    }
    const emp = (i) => B.empleados.find((e) => e.id === i);
    const pla = (i) => plas.find((p) => p.id === i);
    const base = (extra = []) => ({ titulo: DEF[id], orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: DEF[id].slice(0, 30), archivo: `${id}_${f.anio}`, parametros: [`Empresa: ${empresaDe(ctx)}`, ...extra] });
    function construir() {
      if (id === 'nom-reporte-planilla' || id === 'nom-boletas') {
        const p = pla(Number(f.pla));
        return { ...base([p ? `Planilla No. ${p.numero} · ${p.tipo} · ${MES[p.mes - 1]} ${p.anio}${p.quincena ? ` · ${p.quincena}.ª quincena` : ''}` : 'Sin planilla']), firmas: ['Elaboró', 'Revisó', 'Autorizó'], columnas: COLS_PLANILLA, filas: filasPlanilla(B, lineas), p, vacio: 'No hay planillas aprobadas o pagadas en el año.' };
      }
      if (id === 'nom-planilla-igss') {
        const porE = new Map(); lineas.forEach((l) => { const a = porE.get(l.empleado_id) || { sal: 0, lab: 0, pat: 0 }; a.sal += num(l.detalle?.afecto_igss ?? (num(l.salario) + num(l.monto_horas_extra))); a.lab += num(l.igss_laboral); a.pat += num(l.igss_patronal); porE.set(l.empleado_id, a); });
        const filas = [...porE.entries()].filter(([, a]) => a.lab || a.pat).map(([i, a]) => { const e = emp(i); return { valores: [e?.igss_afiliacion || 'SIN AFILIACIÓN', String(e?.codigo ?? ''), nombre(e), e?.dpi || '', r2(a.sal), r2(a.lab), r2(a.pat), r2(a.lab + a.pat)], resaltar: !e?.igss_afiliacion }; });
        filas.push({ valores: [`Total (${filas.length})`, '', '', '', r2(sum([...porE.values()].map((a) => a.sal))), r2(sum([...porE.values()].map((a) => a.lab))), r2(sum([...porE.values()].map((a) => a.pat))), r2(sum([...porE.values()].map((a) => a.lab + a.pat)))], tipo: 'total' });
        return { ...base([`Mes: ${MES[f.mes - 1]} ${f.anio}`, `Cuotas: laboral ${B.par.igss_laboral} % · patronal ${B.par.igss_patronal} %`]), columnas: [col('Afiliación IGSS', 'texto', 14), col('Código', 'texto', 8), col('Empleado', 'texto', 34), col('DPI', 'texto', 16), col('Salario afecto Q', 'monto', 15), col('Cuota laboral Q', 'monto', 13), col('Cuota patronal Q', 'monto', 13), col('Total a pagar Q', 'monto', 14)], filas, vacio: 'No hay planillas aprobadas o pagadas en el mes.' };
      }
      if (id === 'nom-retenciones-isr') {
        const porE = new Map(); lineas.forEach((l) => { const p = pla(l.planilla_id); const a = porE.get(l.empleado_id) || Array(12).fill(0); a[p.mes - 1] += num(l.isr); porE.set(l.empleado_id, a); });
        const filas = [...porE.entries()].filter(([, a]) => sum(a)).map(([i, a]) => { const e = emp(i); return { valores: [e?.nit || 'CF', nombre(e), ...a.map(r2), r2(sum(a))] }; });
        filas.push({ valores: ['Total', '', ...Array.from({ length: 12 }, (_, k) => r2(sum([...porE.values()].map((a) => a[k])))), r2(sum([...porE.values()].map(sum)))], tipo: 'total' });
        return { ...base([`Año ${f.anio}`, 'ISR retenido a asalariados (constancia anual de retenciones)']), columnas: [col('NIT', 'texto', 12), col('Empleado', 'texto', 30), ...M3.map((m) => col(m, 'monto', 10)), col('Total', 'monto', 13)], filas, vacio: 'No hay retenciones de ISR en el año.' };
      }
      if (id === 'nom-libro-salarios') {
        const ls = lineas.filter((l) => !f.empleado || String(l.empleado_id) === String(f.empleado));
        const porE = new Map(); ls.forEach((l) => { const a = porE.get(l.empleado_id) || []; a.push(l); porE.set(l.empleado_id, a); });
        const filas = [];
        [...porE.entries()].forEach(([i, xs]) => { const e = emp(i); filas.push({ valores: [`${e?.codigo} · ${nombre(e)} · DPI ${e?.dpi || '—'} · IGSS ${e?.igss_afiliacion || '—'} · ingreso ${fmt.fechaDia(e?.fecha_ingreso)}`], tipo: 'grupo', combinar: true });
          xs.sort((a, b) => pla(a.planilla_id).mes - pla(b.planilla_id).mes).forEach((l) => { const p = pla(l.planilla_id); filas.push({ valores: [`${M3[p.mes - 1]}${p.quincena ? ` Q${p.quincena}` : ''} · ${p.tipo}`, num(l.dias), r2(l.salario), r2(l.monto_horas_extra), r2(l.bonificacion), r2(num(l.otros_ingresos) + num(l.prestaciones)), r2(l.total_ingresos), r2(l.igss_laboral), r2(l.isr), r2(num(l.prestamos) + num(l.otros_descuentos)), r2(l.liquido)] }); });
          filas.push({ valores: ['Total del año', '', ...['salario', 'monto_horas_extra', 'bonificacion'].map((k) => r2(sum(xs.map((l) => l[k])))), r2(sum(xs.map((l) => num(l.otros_ingresos) + num(l.prestaciones)))), r2(sum(xs.map((l) => l.total_ingresos))), r2(sum(xs.map((l) => l.igss_laboral))), r2(sum(xs.map((l) => l.isr))), r2(sum(xs.map((l) => num(l.prestamos) + num(l.otros_descuentos)))), r2(sum(xs.map((l) => l.liquido)))], tipo: 'subtotal' }); });
        return { ...base([`Año ${f.anio}`, 'Código de Trabajo art. 102']), columnas: [col('Período', 'texto', 20), col('Días', 'numero', 6), col('Salario', 'monto', 12), col('Extras', 'monto', 11), col('Bonificación', 'monto', 11), col('Otros y prestaciones', 'monto', 13), col('Devengado', 'monto', 13), col('IGSS', 'monto', 10), col('ISR', 'monto', 10), col('Otros desc.', 'monto', 11), col('Líquido', 'monto', 13)], filas, vacio: 'No hay planillas aprobadas o pagadas en el año.' };
      }
      if (id === 'nom-costo-personal') {
        const porD = new Map(); lineas.forEach((l) => { const d = l.departamento_id || 0; const a = porD.get(d) || { sal: 0, bon: 0, pre: 0, pat: 0, n: new Set() }; a.sal += num(l.salario) + num(l.monto_horas_extra) + num(l.otros_ingresos); a.bon += num(l.bonificacion); a.pre += num(l.prestaciones); a.pat += num(l.igss_patronal); a.n.add(l.empleado_id); porD.set(d, a); });
        const tot = sum([...porD.values()].map((a) => a.sal + a.bon + a.pre + a.pat));
        const filas = [...porD.entries()].map(([d, a]) => ({ valores: [deptoTxt(B, d), a.n.size, r2(a.sal), r2(a.bon), r2(a.pre), r2(a.pat), r2(a.sal + a.bon + a.pre + a.pat), tot ? (a.sal + a.bon + a.pre + a.pat) / tot : 0] }));
        filas.push({ valores: ['Total', new Set(lineas.map((l) => l.empleado_id)).size, ...['sal', 'bon', 'pre', 'pat'].map((k) => r2(sum([...porD.values()].map((a) => a[k])))), r2(tot), tot ? 1 : 0], tipo: 'total' });
        const porM = Array.from({ length: 12 }, (_, k) => sum(lineas.filter((l) => pla(l.planilla_id).mes === k + 1).map((l) => num(l.total_ingresos) + num(l.igss_patronal))));
        return { ...base([`Año ${f.anio}`]), columnas: [col('Unidad organizacional', 'texto', 30), col('Empleados', 'entero', 10), col('Sueldos y extras', 'monto', 15), col('Bonificación', 'monto', 13), col('Prestaciones', 'monto', 13), col('Cuota patronal', 'monto', 13), col('Costo total', 'monto', 15), col('%', 'porcentaje', 8)], filas, vacio: 'No hay planillas aprobadas o pagadas en el año.',
          graficas: [G().columnas('Costo de personal por mes (Q)', M3, [{ nombre: 'Costo', color: G().COLORES.AZUL, valores: porM }]), G().barras('Costo por departamento (Q)', [...porD.entries()].map(([d, a]) => ({ etiqueta: deptoTxt(B, d), valor: a.sal + a.bon + a.pre + a.pat, texto: q(a.sal + a.bon + a.pre + a.pat) })).sort((a, b) => b.valor - a.valor))] };
      }
      // Provisión mensual de prestaciones: indemnización 9.72 %, aguinaldo 8.33 %, Bono 14 8.33 %, vacaciones 4.17 % del salario.
      const act = B.empleados.filter((e) => e.estado === 'ACTIVO' && e.fecha_ingreso <= new Date(f.anio, f.mes, 0).toLocaleDateString('en-CA'));
      const P = [['Indemnización', 0.0972], ['Aguinaldo', 0.0833], ['Bono 14', 0.0833], ['Vacaciones', 0.0417]];
      const filas = act.map((e) => { const s = num(e.salario_base); const v = P.map(([, t]) => s * t); return { valores: [String(e.codigo), nombre(e), deptoTxt(B, e.departamento_id), r2(s), ...v.map(r2), r2(sum(v))] }; });
      filas.push({ valores: [`Total (${act.length})`, '', '', r2(sum(act.map((e) => e.salario_base))), ...P.map(([, t]) => r2(sum(act.map((e) => num(e.salario_base) * t)))), r2(sum(act.map((e) => num(e.salario_base) * 0.3055)))], tipo: 'total' });
      return { ...base([`Mes: ${MES[f.mes - 1]} ${f.anio}`, 'Indemnización 9.72 % · aguinaldo 8.33 % · Bono 14 8.33 % · vacaciones 4.17 %']), columnas: [col('Código', 'texto', 8), col('Empleado', 'texto', 30), col('Unidad organizacional', 'texto', 22), col('Salario', 'monto', 12), ...P.map(([t]) => col(t, 'monto', 12)), col('Total provisión', 'monto', 14)], filas, vacio: 'No hay empleados activos.' };
    }
    function pintar() {
      const c = cfg;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><div class="cl-banda">${esc(c.titulo)} · ${esc(c.parametros.join(' · '))}</div>
        ${id === 'nom-boletas' && c.p ? '<p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> «PDF» imprime una boleta por empleado (dos por hoja) con ingresos, descuentos, líquido y firma de recibido.</p>' : ''}${tabla(c, f.graficas)}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    function boletas() {
      const p = cfg.p; if (!p || !lineas.length) return window.FIN.aviso('Elige una planilla con empleados');
      const fila = (t, v) => (num(v) ? `<tr><td>${esc(t)}</td><td class="n">${fmt.monto(v)}</td></tr>` : '');
      const html = lineas.map((l) => { const e = emp(l.empleado_id); return `<div class="boleta"><h3>Boleta de pago · ${esc(empresaDe(ctx))}</h3><p><b>${esc(nombre(e))}</b> · código ${e?.codigo} · ${esc(deptoTxt(B, l.departamento_id))}<br>Planilla ${p.numero} · ${p.tipo} · ${MES[p.mes - 1]} ${p.anio}${p.quincena ? ` · ${p.quincena}.ª quincena` : ''} · ${num(l.dias)} días · pago ${fmt.fechaDia(p.fecha_pago)}</p>
        <div class="cols"><table><tr><th colspan="2">Ingresos</th></tr>${fila(l.detalle?.destajo ? 'Pago a destajo' : 'Salario ordinario', l.salario)}${fila(`Horas extra (${num(l.horas_extra)})`, l.monto_horas_extra)}${fila('Bonificación incentivo', l.bonificacion)}${fila('Otros ingresos', l.otros_ingresos)}${fila('Prestaciones', l.prestaciones)}<tr class="t"><td>Total ingresos</td><td class="n">${fmt.monto(l.total_ingresos)}</td></tr></table>
        <table><tr><th colspan="2">Descuentos</th></tr>${fila('IGSS laboral', l.igss_laboral)}${fila('ISR', l.isr)}${fila('Préstamos y anticipos', l.prestamos)}${fila('Otros descuentos', l.otros_descuentos)}<tr class="t"><td>Total descuentos</td><td class="n">${fmt.monto(l.total_descuentos)}</td></tr></table></div>
        <p class="liq">Líquido a recibir: <b>Q ${fmt.monto(l.liquido)}</b></p><div class="firmas"><div>Recibí conforme: ${esc(nombre(e))}</div><div>Autorizó</div></div></div>`; }).join('');
      imprimir(`Boletas de pago · planilla ${p.numero}`, `<style>.boleta{border:1px solid #999;border-radius:6px;padding:10px 14px;margin:0 0 10px;break-inside:avoid;font-size:11px}.boleta h3{margin:0 0 4px;font-size:13px}.cols{display:grid;grid-template-columns:1fr 1fr;gap:12px}.boleta table{width:100%;border-collapse:collapse}.boleta td,.boleta th{border:1px solid #ccc;padding:2px 6px}.boleta .n{text-align:right}.boleta tr.t td{font-weight:bold}.liq{font-size:13px;text-align:right;margin:6px 0}.firmas{margin-top:26px}</style>${html}`, { orgId: ctx.sel.org, locId: ctx.sel.loc });
    }
    cont.addEventListener('change', (e) => { const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') return cargar(); const n = e.target.name; if (!e.target.closest('.bk-filtros')) return; if (['anio', 'mes'].includes(n)) { f[n] = Number(e.target.value) || f[n]; return cargar(); } if (n === 'pla' || n === 'empleado') { f[n] = e.target.value; return cargar(); } if (n === 'graficas') { f.graficas = e.target.checked; pintar(); } });
    cont.addEventListener('click', (e) => { const ex = e.target.closest('[data-exp]'); if (!ex) return; if (id === 'nom-boletas' && ex.dataset.exp === 'PDF') return boletas(); exportar(cfg, ex.dataset.exp, f.graficas); });
    iniciar();
  }
  Object.keys(DEF).forEach((k) => { window.PANTALLAS[k] = (cont) => reporte(cont, k); });
  // ---------- Documentos de respaldo (bucket privado «nominas-documentos», script 603) ----------
  const DOCS = 'nominas-documentos', EXT_DOC = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  const respaldo = {
    err: (e) => (/bucket|not found|documento_(ruta|nombre)|nom_retenciones_documentos/i.test(e?.message || '') ? 'Falta ejecutar en Supabase el script 603 (documentos de respaldo de nóminas).' : window.UI.traducirError(e)),
    revisar: (a) => (!EXT_DOC[a.type] ? 'El documento debe ser PDF o imagen (JPG, PNG o WEBP).' : a.size > 10485760 ? 'El documento pesa más de 10 MB.' : ''),
    // Botón para elegir un archivo; «extra» son atributos del input. Al elegirlo se revisa y se muestra su nombre.
    elegir: (texto, extra = '', cls = '') => `<label class="rd-elegir ${cls}" title="${esc(texto)}: PDF o imagen, hasta 10 MB"><i class="ti ti-paperclip" aria-hidden="true"></i><span data-texto="${esc(texto)}">${esc(texto)}</span><input type="file" accept="${Object.keys(EXT_DOC).join(',')}" data-rd aria-label="${esc(texto)}" ${extra}></label>`,
    // Sube el archivo a la carpeta de la organización y devuelve su ruta.
    async subir(org, loc, carpeta, archivo) {
      const ruta = `${org}/${loc}/${carpeta}-${Date.now()}.${EXT_DOC[archivo.type]}`;
      const r = await window.FIN.sb.storage.from(DOCS).upload(ruta, archivo, { contentType: archivo.type, upsert: false }); if (r.error) throw r.error;
      return ruta;
    },
    borrar: (ruta) => window.FIN.sb.storage.from(DOCS).remove([ruta]),
    async ver(ruta) {
      const w = window.open('', '_blank'); // se abre antes de esperar el enlace para que el navegador no lo bloquee
      const r = await window.FIN.sb.storage.from(DOCS).createSignedUrl(ruta, 600);
      if (r.error || !r.data?.signedUrl) { if (w) w.close(); return window.FIN.aviso('No se pudo abrir el documento'); }
      if (w) w.location = r.data.signedUrl; else window.FIN.aviso('El navegador bloqueó la ventana: permite las ventanas emergentes de este sitio.');
    },
    // Documento de una suspensión: adjunta o cambia (archivo) o quita (null).
    async suspension(x, archivo) {
      const sb = window.FIN.sb, anterior = x.documento_ruta, ruta = archivo ? await respaldo.subir(x.organizacion_id, x.localidad_id, `suspensiones/${x.id}`, archivo) : null;
      const r = await sb.from('nom_suspensiones').update({ documento_ruta: ruta, documento_nombre: archivo ? archivo.name.slice(0, 200) : null }).eq('id', x.id);
      if (r.error) { if (ruta) await respaldo.borrar(ruta); throw r.error; }
      if (anterior) await respaldo.borrar(anterior);
    },
    celda(x, admin) {
      if (!x.documento_ruta) return admin ? respaldo.elegir('Adjuntar', `data-doc-susp="${x.id}"`, 'rd-mini') : '<span class="texto-suave">Sin documento</span>';
      return `<span class="rd-doc"><button type="button" class="rd-ver" data-ver-doc="${x.id}" title="Ver ${esc(x.documento_nombre || 'documento')}"><i class="ti ti-file-check" aria-hidden="true"></i><span>${esc(x.documento_nombre || 'Ver documento')}</span></button>${admin ? `${respaldo.elegir('Cambiar', `data-doc-susp="${x.id}"`, 'rd-ico')}<button type="button" class="icono-boton rp-peligro" data-quitar-doc="${x.id}" title="Quitar el documento" aria-label="Quitar el documento"><i class="ti ti-x" aria-hidden="true"></i></button>` : ''}</span>`;
    },
    // Atiende los botones de celda(): devuelve true si el evento era de ellos. filas() da las suspensiones y listo() repinta.
    async atender(ev, filas, listo) {
      const de = (id) => filas().find((x) => String(x.id) === String(id));
      if (ev.type === 'change') {
        const i = ev.target.closest('[data-doc-susp]'); if (!i) return false;
        const a = i.files?.[0], x = de(i.dataset.docSusp); if (!a || !x) return true;
        try { await respaldo.suspension(x, a); window.FIN.aviso('Documento guardado'); } catch (e) { window.FIN.aviso(respaldo.err(e)); }
        await listo(); return true;
      }
      const v = ev.target.closest('[data-ver-doc]'); if (v) { const x = de(v.dataset.verDoc); if (x) await respaldo.ver(x.documento_ruta); return true; }
      const qd = ev.target.closest('[data-quitar-doc]'); if (!qd) return false;
      const x = de(qd.dataset.quitarDoc); if (!x || !confirm('¿Quitar el documento de la suspensión? El archivo se borra y no se puede deshacer.')) return true;
      try { await respaldo.suspension(x, null); window.FIN.aviso('Documento quitado'); } catch (e) { window.FIN.aviso(respaldo.err(e)); }
      await listo(); return true;
    }
  };
  // Al elegir un archivo se revisa antes que nadie lo use (fase de captura) y se muestra su nombre.
  document.addEventListener('change', (e) => {
    const i = e.target; if (!i.matches?.('input[data-rd]')) return;
    const a = i.files?.[0], caja = i.closest('.rd-elegir'), t = caja.querySelector('span'), mal = a ? respaldo.revisar(a) : '';
    if (mal) { i.value = ''; window.FIN.aviso(mal); e.stopPropagation(); }
    const ok = a && !mal; t.textContent = ok ? a.name : t.dataset.texto; caja.classList.toggle('con', !!ok);
  }, true);

  window.NOM = { calcularPrestacion, salarioMes, historialDestajo, bajoMinimo, AREAS, AREA_MOD, areasDe, areaTxt, conArea, areaDe, pagaQuincena, hayQuincena, soloQuincena, porQueVacia, enNomina, claseTxt, claseDe, selClase, hayFincas, respaldo, MES, M3, r2, q, num, sum, col, kpi, G, empresaDe, faltaScript, nombre, dias, maxF, minF, marca, leerTodo, botonesExp, tabla, exportar, baseNomina, deptoTxt, periodoFiltros, isrPeriodo, parPeriodo, extrasPeriodo, calcularOrdinaria, calcularPrestacion, HORAS, traslape, masDias,
    detLista, dm, detEmpleados, detPartes, planTxt, detMeses, detLinea, detEmpleado, porEmp, detsPlanilla, detPlanilla, detPrestamos, detVacaciones, detOrden, cuadrar };
})();
