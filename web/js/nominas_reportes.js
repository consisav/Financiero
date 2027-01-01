// Nóminas, Planillas y RRHH › Reportes › Personal: Tablero de personal, Informe del Empleador, Constancias y Vacaciones y préstamos pendientes.
// Mismo formato que los reportes de planilla (nominas_reportes_planilla.js): parámetros, encabezado con empresa, parámetros
// y base legal, indicadores, detalle agrupado por unidad organizacional con subtotales y total, notas, firmas, gráficas,
// PDF y Excel.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  const N = window.NOM;
  const { MES, M3, num, r2, q, sum, col, kpi, G, botonesExp, exportar, tabla, empresaDe, nombre, dias, baseNomina, deptoTxt, leerTodo, faltaScript, dm, detLista, detEmpleados, detPartes, detLinea, detPrestamos, detVacaciones, porEmp, planTxt } = N;
  window.PANTALLAS = window.PANTALLAS || {};
  const hoy = new Date();
  const antig = (e, al) => (e?.fecha_ingreso ? Math.max(0, (new Date(`${al}T12:00:00`) - new Date(`${e.fecha_ingreso}T12:00:00`)) / (365.25 * 864e5)) : 0);
  const edad = (f, al) => (f ? Math.floor((new Date(`${al}T12:00:00`) - new Date(`${f}T12:00:00`)) / (365.25 * 864e5)) : null);
  const puesto = (B, e) => B.puestos.find((p) => p.id === e?.puesto_id)?.nombre || '';
  const opt = (pares, v) => pares.map(([k, t]) => `<option value="${esc(String(k))}" ${String(v) === String(k) ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const campo = (t, h, cls = '') => `<label class="campo ${cls}"><span>${t}</span>${h}</label>`;
  async function lineasAnio(ctx, anio) {
    // Planillas aprobadas y pagadas del año; si aún no hay, las calculadas (preliminar) para no dejar el reporte vacío.
    const todas = (await ctx.sb.from('nom_planillas').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', anio).neq('estado', 'ANULADA')).data || [];
    const ap = todas.filter((p) => ['APROBADA', 'PAGADA'].includes(p.estado));
    const plas = ap.length ? ap : todas;
    ctx.preliminar = !ap.length && todas.length > 0;
    const ls = plas.length ? await leerTodo(() => ctx.sb.from('nom_planilla_lineas').select('*').in('planilla_id', plas.map((p) => p.id)).order('id')) : [];
    const pm = new Map(plas.map((p) => [p.id, p]));
    return ls.map((l) => ({ ...l, p: pm.get(l.planilla_id) }));
  }
  // Filas agrupadas por unidad organizacional (o sin agrupar) con subtotal por grupo y total general.
  function agrupado(f, B, items, { unidad, fila, totales, det }) {
    const out = [];
    if (f.agrupar === 'NINGUNO') items.forEach((x) => out.push(fila(x)));
    else {
      const g = new Map(); items.forEach((x) => { const k = unidad(x) || 0; if (!g.has(k)) g.set(k, []); g.get(k).push(x); });
      [...g.entries()].sort((a, b) => String(deptoTxt(B, a[0])).localeCompare(String(deptoTxt(B, b[0])))).forEach(([k, xs]) => {
        out.push({ valores: [deptoTxt(B, k) || 'SIN UNIDAD ORGANIZACIONAL'], tipo: 'grupo', combinar: true });
        xs.forEach((x) => out.push(fila(x)));
        out.push({ valores: totales(xs, `Subtotal ${deptoTxt(B, k) || 'sin unidad'} (${xs.length})`), tipo: 'subtotal', det: det?.(deptoTxt(B, k) || 'Sin unidad', xs) });
      });
    }
    if (items.length) out.push({ valores: totales(items, `Total general (${items.length})`), tipo: 'total', det: det?.('Total general', items) });
    return out;
  }
  // Costo de personal (devengado + cuota patronal) por empleado y, dentro de cada uno, por planilla.
  const C_COSTO = [dm('Devengado', 'total_ingresos'), dm('Cuota patronal', 'igss_patronal'), ['Costo', 'monto', (x) => num(x.total_ingresos) + num(x.igss_patronal)]];
  const detCosto = (B, titulo, ls, sub) => detEmpleados(B, titulo, porEmp(ls), C_COSTO, { sub, det: (x) => detLista(nombre(B.empleados.find((e) => e.id === x.empleado_id)), x.ls, [['Planilla', 'texto', (l) => planTxt(l.p)], ...C_COSTO], { det: (l) => detLinea(B, l, l.p) }) });
  const ordenarEmp = (f, xs, get, monto) => [...xs].sort(f.orden === 'NOMBRE' ? (a, b) => nombre(get(a)).localeCompare(nombre(get(b))) : f.orden === 'MONTO' ? (a, b) => monto(b) - monto(a) : (a, b) => num(get(a)?.codigo) - num(get(b)?.codigo));

  // ---------- Estructura común ----------
  function reporte(cont, op) {
    const ctx = montar(cont, { titulo: op.titulo, icono: op.icono, clase: 'bk-movimientos bm-solo cx-rep pr-rep nr-rep', grupo: 'Nóminas, Planillas y RRHH · Reportes' });
    const f = { anio: hoy.getFullYear(), unidad: '', agrupar: 'UNIDAD', orden: 'CODIGO', graficas: true, ...(op.f || {}) };
    const S = { B: null, cfg: null };
    S.enUnidad = (e) => !f.unidad || String(e?.departamento_id) === String(f.unidad);
    S.params = (extra = []) => [`Empresa: ${empresaDe(ctx)}`, ...extra, ...(f.unidad ? [`Unidad: ${deptoTxt(S.B, Number(f.unidad))}`] : [])];
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', op.icono); return; }
      ctx.pDet.innerHTML = '<p class="vacio">Cargando…</p>';
      try { S.B = await baseNomina(ctx); await op.cargar(ctx, f, S); } catch (e) { return faltaScript(ctx, e); }
      ctx.filtros(filtros(), `${op.botones ? op.botones(f, S, ctx) : ''}${botonesExp}`);
      pintar();
    }
    function filtros() {
      const B = S.B, P = op.params || [];
      return [op.filtros ? op.filtros(f, S) : '',
        P.includes('unidad') ? campo('Unidad organizacional', `<select name="unidad"><option value="">Todas</option>${(B.deptos || []).map((d) => `<option value="${d.id}" ${String(f.unidad) === String(d.id) ? 'selected' : ''}>${esc(deptoTxt(B, d.id))}</option>`).join('')}</select>`) : '',
        P.includes('agrupar') ? campo('Agrupar por', `<select name="agrupar">${opt([['UNIDAD', 'Unidad organizacional'], ['NINGUNO', 'Sin agrupar']], f.agrupar)}</select>`) : '',
        P.includes('orden') ? campo('Ordenar por', `<select name="orden">${opt([['CODIGO', 'Código'], ['NOMBRE', 'Nombre'], ['MONTO', op.ordenMonto || 'Monto (mayor a menor)']], f.orden)}</select>`) : '',
        P.includes('graficas') ? `<label class="pc-check"><input type="checkbox" name="graficas" ${f.graficas ? 'checked' : ''}> Gráficas</label>` : ''].join('');
    }
    function pintar() {
      let c; try { c = op.cfg(ctx, f, S); } catch (e) { return faltaScript(ctx, e); }
      S.cfg = { orgId: ctx.sel.org, locId: ctx.sel.loc, ...c };
      const ks = op.kpis ? op.kpis(f, S) : [], av = [ctx.preliminar ? 'Aún no hay planillas aprobadas en el año: las cifras salen de planillas calculadas (preliminar).' : '', op.aviso ? op.aviso(f, S) : ''].filter(Boolean).join(' ');
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico nr-cuerpo">
        <header class="nr-enc"><div class="nr-enc-t"><small>${esc(empresaDe(ctx))}</small><h3>${esc(c.titulo)}</h3><p>${(c.parametros || []).slice(1).map((x) => `<span>${esc(x)}</span>`).join('')}</p></div>${c.base ? `<div class="nr-base"><i class="ti ti-scale" aria-hidden="true"></i><span>${esc(c.base)}</span></div>` : ''}</header>
        ${ks.length ? `<div class="ec-kpis nr-kpis">${ks.map(([t, v, k, d]) => kpi(t, v, k, d)).join('')}</div>` : ''}
        ${av ? `<p class="pr-guia nr-aviso"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${esc(av)}</p>` : ''}
        ${tabla(c, f.graficas)}
        ${(c.notas || []).length ? `<ul class="nr-notas">${c.notas.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    const conNotas = (c) => ({ ...c, filas: [...c.filas, ...((c.notas || []).length && c.filas.length ? [{ valores: [''], tipo: 'nota', combinar: true }, ...c.notas.map((n) => ({ valores: [n], tipo: 'nota', combinar: true }))] : [])] });
    cont.addEventListener('change', (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { f.unidad = ''; return cargar(); }
      const n = e.target.name; if (!n || !e.target.closest('.bk-filtros')) return;
      f[n] = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'number' ? Number(e.target.value) : e.target.value;
      if ((op.recargar || ['anio']).includes(n)) cargar(); else pintar();
    });
    cont.addEventListener('click', (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(conNotas(S.cfg), ex.dataset.exp, f.graficas);
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (a && op.acciones?.[a]) op.acciones[a](ctx, f, S);
    });
    iniciar();
  }
  Object.assign(N, { reporte, agrupado }); // los usa el Reporte de marcaje (nominas_marcaje.js)
  const anioF = (f) => campo('Año', `<input type="number" name="anio" value="${f.anio}" min="2000" max="2999">`, 'cx-anio');

  // ===================== Tablero de personal =====================
  window.PANTALLAS['nom-tablero'] = (cont) => reporte(cont, {
    titulo: 'Tablero de personal', icono: 'ti-layout-dashboard', params: ['unidad', 'graficas'],
    async cargar(ctx, f, S) { S.ls = await lineasAnio(ctx, f.anio); },
    filtros: (f) => anioF(f),
    datos(f, S) {
      const al = `${f.anio}-12-31` < fmt.hoy() ? `${f.anio}-12-31` : fmt.hoy(), y = String(f.anio);
      const todos = S.B.empleados.filter((e) => S.enUnidad(e));
      const act = todos.filter((e) => e.estado !== 'BAJA' && e.fecha_ingreso && e.fecha_ingreso <= al);
      const altas = todos.filter((e) => e.fecha_ingreso?.startsWith(y)), bajas = todos.filter((e) => e.fecha_baja?.startsWith(y));
      const ls = S.ls.filter((l) => !S.B || S.enUnidad({ departamento_id: l.departamento_id }));
      return { al, act, altas, bajas, ls };
    },
    kpis(f, S) {
      const { al, act, altas, bajas, ls } = this.datos(f, S);
      const inicio = act.length - altas.length + bajas.length, prom = (inicio + act.length) / 2, rot = prom ? bajas.length / prom * 100 : 0;
      const D = this.dets(S.B, al), n = act.length;
      return [['Empleados activos', act.length, 'ec-fin', D.act('Empleados activos', act)], ['Altas del año', altas.length, '', D.altas(altas)], ['Bajas del año', bajas.length, '', D.bajas(bajas)],
        ['Rotación anual', `${rot.toFixed(1)} %`, '', D.bajas(bajas, `Rotación: ${bajas.length} baja(s) ÷ ${prom} empleados en promedio (${inicio} al inicio, ${n} al cierre).`)],
        ['Salario promedio', q(act.length ? sum(act.map((e) => num(e.salario_base))) / act.length : 0), '', D.act('Salario promedio', act, `Promedio: total de salarios ÷ ${n} empleado(s) = ${q(n ? sum(act.map((e) => num(e.salario_base))) / n : 0)}`)],
        ['Antigüedad promedio', `${(act.length ? sum(act.map((e) => antig(e, al))) / act.length : 0).toFixed(1)} años`, '', D.act('Antigüedad promedio', act, `Promedio: suma de años ÷ ${n} empleado(s).`)],
        [`Costo de personal ${f.anio}`, q(sum(ls.map((l) => num(l.total_ingresos) + num(l.igss_patronal)))), '', detCosto(S.B, 'Costo de personal', ls, `Año ${f.anio}`)]];
    },
    // Listas de empleados que forman cada indicador.
    dets(B, al) {
      return { act: (t, xs, nota) => detEmpleados(B, t, xs, [['Puesto', 'texto', (e) => puesto(B, e)], ['Edad', 'numero', (e) => edad(e.fecha_nacimiento, al) ?? ''], ['Años de servicio', 'numero', (e) => antig(e, al), true], dm('Salario', 'salario_base')], { sub: `Al ${fmt.fechaDia(al)}`, nota }),
        altas: (xs) => detEmpleados(B, 'Altas del año', xs, [['Fecha de ingreso', 'texto', (e) => fmt.fechaDia(e.fecha_ingreso)], ['Puesto', 'texto', (e) => puesto(B, e)]]),
        bajas: (xs, nota) => detEmpleados(B, 'Bajas del año', xs, [['Fecha de baja', 'texto', (e) => fmt.fechaDia(e.fecha_baja)], ['Motivo', 'texto', (e) => e.motivo_baja || '']], { nota }) };
    },
    cfg(ctx, f, S) {
      const B = S.B, { al, act, altas, bajas, ls } = this.datos(f, S);
      const porD = new Map();
      const g = (k) => { if (!porD.has(k)) porD.set(k, { n: 0, h: 0, m: 0, s: 0, ed: [], an: [], alt: 0, baj: 0, costo: 0 }); return porD.get(k); };
      act.forEach((e) => { const a = g(e.departamento_id || 0); a.n++; a.s += num(e.salario_base); if (e.genero === 'M') a.h++; if (e.genero === 'F') a.m++; const ed = edad(e.fecha_nacimiento, al); if (ed != null) a.ed.push(ed); a.an.push(antig(e, al)); });
      altas.forEach((e) => { g(e.departamento_id || 0).alt++; }); bajas.forEach((e) => { g(e.departamento_id || 0).baj++; });
      ls.forEach((l) => { g(l.departamento_id || 0).costo += num(l.total_ingresos) + num(l.igss_patronal); });
      const prom = (a) => (a.length ? sum(a) / a.length : 0);
      const fila = (t, a) => [t, a.n, a.h, a.m, r2(prom(a.ed)), r2(prom(a.an)), a.alt, a.baj, r2(a.s), r2(a.n ? a.s / a.n : 0), r2(a.costo)];
      // La unidad se abre en sus empleados activos, sus altas, sus bajas y el costo de cada empleado.
      const D = this.dets(B, al), det = (t, en) => () => ({ titulo: t, sub: `Año ${f.anio}`, secciones: [D.act('Empleados activos', act.filter((e) => en(e.departamento_id)))(), D.altas(altas.filter((e) => en(e.departamento_id)))(), D.bajas(bajas.filter((e) => en(e.departamento_id)))(), detCosto(B, 'Costo de personal', ls.filter((l) => en(l.departamento_id)))()] });
      const filas = [...porD.entries()].sort((x, y) => y[1].n - x[1].n).map(([d, a]) => ({ valores: fila(deptoTxt(B, d) || 'SIN UNIDAD', a), det: det(deptoTxt(B, d) || 'Sin unidad', (x) => (x || 0) === d) }));
      const T = { n: 0, h: 0, m: 0, s: 0, ed: [], an: [], alt: 0, baj: 0, costo: 0 }; porD.forEach((a) => { ['n', 'h', 'm', 's', 'alt', 'baj', 'costo'].forEach((k) => { T[k] += a[k]; }); T.ed.push(...a.ed); T.an.push(...a.an); });
      if (filas.length) filas.push({ valores: fila(`Total (${porD.size})`, T), tipo: 'total', det: det('Todas las unidades', () => true) });
      const costoM = Array(12).fill(0); ls.forEach((l) => { costoM[l.p.mes - 1] += num(l.total_ingresos) + num(l.igss_patronal); });
      const rangos = [['Menos de 1 año', 0, 1], ['1 a 3 años', 1, 3], ['3 a 5 años', 3, 5], ['5 a 10 años', 5, 10], ['Más de 10 años', 10, 99]];
      return { titulo: `Tablero de personal ${f.anio}`, hoja: 'Tablero', archivo: `tablero_personal_${f.anio}`, parametros: S.params([`Año ${f.anio}`, `Al ${fmt.fechaDia(al)}`]),
        base: 'Indicadores de recursos humanos: plantilla, rotación, antigüedad y costo',
        columnas: [col('Unidad organizacional', 'texto', 28), col('Empleados', 'entero', 9), col('Hombres', 'entero', 8), col('Mujeres', 'entero', 8), col('Edad promedio', 'numero', 8), col('Antigüedad promedio', 'numero', 9), col('Altas', 'entero', 7), col('Bajas', 'entero', 7), col('Planilla mensual Q', 'monto', 14), col('Salario promedio Q', 'monto', 13), col(`Costo ${f.anio} Q`, 'monto', 14)],
        filas, vacio: 'Sin empleados activos con esos parámetros.', firmas: ['Elaboró', 'Revisó'],
        notas: filas.length ? ['Rotación anual = bajas del año ÷ promedio de empleados (inicio y cierre del año) × 100.', 'Costo = total devengado + cuota patronal de las planillas aprobadas y pagadas del año. Antigüedad y edad en años.'] : [],
        graficas: filas.length ? [G().columnas('Costo de personal por mes (Q)', M3, [{ nombre: 'Costo', color: G().COLORES.AZUL, valores: costoM.map(r2) }]),
          G().barras('Empleados por unidad organizacional', [...porD.entries()].map(([d, a]) => ({ etiqueta: deptoTxt(B, d) || 'Sin unidad', valor: a.n, texto: String(a.n) })).sort((a, b) => b.valor - a.valor)),
          G().barras('Antigüedad del personal activo', rangos.map(([t, a, b]) => { const n = act.filter((e) => { const x = antig(e, al); return x >= a && x < b; }).length; return { etiqueta: t, valor: n, texto: String(n) }; }), G().COLORES.VERDE)] : [] };
    }
  });

  // ===================== Informe del Empleador =====================
  const incompleta = (e) => !e?.dpi || !e?.fecha_nacimiento || !e?.genero || !e?.escolaridad || !e?.nacionalidad;
  window.PANTALLAS['nom-informe-empleador'] = (cont) => reporte(cont, {
    titulo: 'Informe del Empleador', icono: 'ti-file-certificate', f: { anio: hoy.getFullYear() - 1, graficas: false, orden: 'NOMBRE' },
    params: ['unidad', 'orden'], ordenMonto: 'Total devengado (mayor a menor)',
    async cargar(ctx, f, S) { S.ls = await lineasAnio(ctx, f.anio); },
    filtros: (f) => anioF(f),
    lista(f, S) {
      const por = new Map();
      S.ls.forEach((l) => {
        const a = por.get(l.empleado_id) || { id: l.empleado_id, ord: 0, hx: 0, mhx: 0, ag: 0, b14: 0, vac: 0, bon: 0, otros: 0, ind: 0 };
        if (l.p.tipo === 'ORDINARIA') { a.ord += num(l.salario); a.hx += num(l.horas_extra); a.mhx += num(l.monto_horas_extra); a.bon += num(l.bonificacion); a.otros += num(l.otros_ingresos); }
        else if (l.p.tipo === 'AGUINALDO') a.ag += num(l.prestaciones) || num(l.total_ingresos);
        else if (l.p.tipo === 'BONO 14') a.b14 += num(l.prestaciones) || num(l.total_ingresos);
        else { const d = l.detalle || {}; a.ord += num(l.salario); a.ag += num(d.aguinaldo); a.b14 += num(d.bono14); a.vac += num(d.vacaciones); a.ind += num(d.indemnizacion); a.bon += num(l.bonificacion); }
        a.total = a.ord + a.mhx + a.ag + a.b14 + a.vac + a.bon + a.otros + a.ind;
        por.set(l.empleado_id, a);
      });
      const emp = (x) => S.B.empleados.find((e) => e.id === x.id);
      return ordenarEmp(f, [...por.values()].filter((x) => S.enUnidad(emp(x))), emp, (x) => x.total).map((x) => ({ ...x, e: emp(x) || {} }));
    },
    kpis(f, S) {
      const L = this.lista(f, S), D = (t, xs) => this.det(f, S, t, xs), de = (g) => L.filter((x) => x.e.genero === g), mal = L.filter((x) => incompleta(x.e));
      return [['Trabajadores en el año', L.length, 'ec-fin', D('Trabajadores en el año', L)], ['Mujeres', de('F').length, '', D('Mujeres', de('F'))], ['Hombres', de('M').length, '', D('Hombres', de('M'))], ['Total devengado', q(sum(L.map((x) => x.total))), '', D('Total devengado', L)],
        ['Fichas incompletas', mal.length, '', mal.length ? detEmpleados(S.B, 'Fichas incompletas', mal, [['Datos que faltan', 'texto', ({ e }) => [['dpi', 'DPI'], ['fecha_nacimiento', 'nacimiento'], ['genero', 'sexo'], ['escolaridad', 'escolaridad'], ['nacionalidad', 'nacionalidad']].filter(([k]) => !e[k]).map(([, t]) => t).join(', ')]]) : null]];
    },
    // Lo devengado en el año por un trabajador: sus conceptos y las planillas de donde salen.
    uno: (f, S, a) => () => ({ titulo: nombre(a.e), sub: `Año ${f.anio}`, secciones: [detPartes('Total devengado', [['Salario ordinario', '', a.ord], ['Horas extra', `${r2(a.hx)} horas`, a.mhx], ['Aguinaldo', '', a.ag], ['Bono 14', '', a.b14], ['Vacaciones', '', a.vac], ['Indemnización', '', a.ind], ['Bonificación incentivo', '', a.bon], ['Otros ingresos', '', a.otros]])(),
      detLista('Planillas del año', S.ls.filter((l) => l.empleado_id === a.id), [['Planilla', 'texto', (l) => planTxt(l.p)], ['Días', 'numero', (l) => num(l.dias)], dm('Total ingresos', 'total_ingresos')], { det: (l) => detLinea(S.B, l, l.p) })()] }),
    det(f, S, t, xs) { return detEmpleados(S.B, t, xs, [['Salario', 'monto', (a) => a.ord + a.mhx], ['Prestaciones', 'monto', (a) => a.ag + a.b14 + a.vac + a.ind], ['Bonificación y otros', 'monto', (a) => a.bon + a.otros], dm('Total devengado', 'total')], { sub: `Año ${f.anio}`, det: (a) => this.uno(f, S, a) }); },
    aviso(f, S) { const n = this.lista(f, S).filter((x) => incompleta(x.e)).length; return n ? `${n} trabajador(es) con datos incompletos (resaltados): completa DPI, nacimiento, sexo, nacionalidad y escolaridad en la ficha del empleado antes de presentar el informe.` : ''; },
    cfg(ctx, f, S) {
      const ini = `${f.anio}-01-01`, fin = `${f.anio}-12-31`, L = this.lista(f, S);
      const filas = L.map((a, i) => {
        const e = a.e, de = e.fecha_ingreso > ini ? e.fecha_ingreso : ini, al = e.fecha_baja && e.fecha_baja < fin ? e.fecha_baja : fin;
        return { valores: [i + 1, String(e.codigo ?? ''), e.apellidos || '', e.nombres || '', e.genero === 'F' ? 'MUJER' : e.genero === 'M' ? 'HOMBRE' : '', e.nacionalidad || '', e.dpi || '', fmt.fechaDia(e.fecha_nacimiento), e.estado_civil || '', num(e.hijos), e.escolaridad || '', e.profesion || '', e.pueblo || '', e.idioma || '', e.discapacidad ? 'SÍ' : 'NO', puesto(S.B, e), e.jornada || '', e.tipo_contrato || '', fmt.fechaDia(e.fecha_ingreso), fmt.fechaDia(e.fecha_baja), e.fecha_ingreso && al >= de ? dias(de, al) : 0, r2(a.ord), r2(a.hx), r2(a.mhx), r2(a.ag), r2(a.b14), r2(a.vac), r2(a.ind), r2(a.bon + a.otros), r2(a.total)], resaltar: incompleta(e), det: this.uno(f, S, a) };
      });
      const s = (k) => r2(sum(L.map((x) => x[k])));
      if (filas.length) filas.push({ valores: ['', `Total (${L.length})`, '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', s('ord'), s('hx'), s('mhx'), s('ag'), s('b14'), s('vac'), s('ind'), r2(sum(L.map((x) => x.bon + x.otros))), s('total')], tipo: 'total', det: this.det(f, S, 'Total devengado', L) });
      return { titulo: `Informe del Empleador ${f.anio}`, hoja: `Informe ${f.anio}`, archivo: `informe_empleador_${f.anio}`, parametros: S.params([`Año ${f.anio}`, 'Planillas aprobadas y pagadas']), vacio: 'Sin planillas aprobadas o pagadas en el año.',
        base: 'Código de Trabajo, art. 61 literal a) · Ministerio de Trabajo y Previsión Social',
        columnas: [col('No.', 'entero', 5), col('Código', 'texto', 7), col('Apellidos', 'texto', 20), col('Nombres', 'texto', 20), col('Sexo', 'texto', 7), col('Nacionalidad', 'texto', 12), col('DPI', 'texto', 15), col('Nacimiento', 'texto', 11), col('Estado civil', 'texto', 11), col('Hijos', 'entero', 5), col('Escolaridad', 'texto', 13), col('Profesión', 'texto', 14), col('Pueblo', 'texto', 10), col('Idioma', 'texto', 10), col('Discapacidad', 'texto', 7), col('Puesto', 'texto', 18), col('Jornada', 'texto', 9), col('Contrato', 'texto', 11), col('Ingreso', 'texto', 11), col('Baja', 'texto', 11), col('Días laborados', 'entero', 8),
          col('Salario ordinario Q', 'monto', 13), col('Horas extra', 'numero', 7), col('Monto horas extra Q', 'monto', 12), col('Aguinaldo Q', 'monto', 12), col('Bono 14 Q', 'monto', 12), col('Vacaciones Q', 'monto', 11), col('Indemnización Q', 'monto', 12), col('Bonificación y otros Q', 'monto', 13), col('Total devengado Q', 'monto', 14)], filas,
        firmas: ['Patrono o representante legal'],
        notas: filas.length ? ['Se presenta al Ministerio de Trabajo durante los dos primeros meses del año con los datos del año anterior.', 'Descarga el Excel y copia las columnas al formato oficial del Ministerio. Un renglón por cada trabajador que laboró en el año, aunque ya no esté activo.'] : [] };
    }
  });

  // ===================== Constancias =====================
  const TIPOS = [['TRABAJO', 'Constancia de trabajo'], ['INGRESOS', 'Constancia de ingresos'], ['ISR', 'Constancia de retención de ISR']];
  const letras = (n) => { try { return window.BANCOS.enLetras ? window.BANCOS.enLetras(n) : ''; } catch (e) { return ''; } };
  window.PANTALLAS['nom-constancias'] = (cont) => reporte(cont, {
    titulo: 'Constancias', icono: 'ti-certificate', f: { tipo: 'TRABAJO', empleado: '', graficas: false }, recargar: ['anio', 'unidad'], params: ['unidad'],
    async cargar(ctx, f, S) { S.ls = await lineasAnio(ctx, f.anio); },
    filtros(f, S) {
      const es = S.B.empleados.filter((e) => S.enUnidad(e));
      if (!es.some((e) => String(e.id) === String(f.empleado))) f.empleado = String(es.find((e) => e.estado !== 'BAJA')?.id || es[0]?.id || '');
      return `${campo('Constancia', `<select name="tipo">${opt(TIPOS, f.tipo)}</select>`)}${campo('Empleado', `<select name="empleado">${es.map((e) => `<option value="${e.id}" ${String(f.empleado) === String(e.id) ? 'selected' : ''}>${e.codigo} · ${esc(nombre(e))}${e.estado === 'BAJA' ? ' (baja)' : ''}</option>`).join('')}</select>`, 'nr-ancho')}${anioF(f)}`;
    },
    botones: () => '<button type="button" class="boton primario-sm" data-accion="carta"><i class="ti ti-printer" aria-hidden="true"></i> Imprimir constancia</button>',
    kpis(f, S) { const e = S.e; if (!e) return []; const t = (k) => sum(S.porM.map((m) => m[k])), D = this.det(f, S); return [['Puesto', puesto(S.B, e) || '—'], ['Fecha de ingreso', fmt.fechaDia(e.fecha_ingreso)], ['Salario mensual', q(e.salario_base)], [`Devengado ${f.anio}`, q(t('i')), 'ec-fin', D], [`ISR retenido ${f.anio}`, q(t('isr')), '', D]]; },
    // Planillas del empleado en el año o en un mes.
    det: (f, S, mes) => detLista(nombre(S.e), S.ls.filter((l) => String(l.empleado_id) === String(f.empleado) && (!mes || l.p.mes === mes)), [['Planilla', 'texto', (l) => planTxt(l.p)], dm('Devengado', 'total_ingresos'), dm('IGSS laboral', 'igss_laboral'), dm('ISR retenido', 'isr')], { sub: mes ? `${MES[mes - 1]} ${f.anio}` : `Año ${f.anio}`, det: (l) => detLinea(S.B, l, l.p) }),
    cfg(ctx, f, S) {
      const e = S.B.empleados.find((x) => String(x.id) === String(f.empleado));
      const ls = S.ls.filter((l) => String(l.empleado_id) === String(f.empleado)), porM = Array.from({ length: 12 }, () => ({ i: 0, igss: 0, isr: 0 }));
      ls.forEach((l) => { const m = porM[l.p.mes - 1]; m.i += num(l.total_ingresos); m.igss += num(l.igss_laboral); m.isr += num(l.isr); });
      S.porM = porM; S.e = e;
      const filas = porM.map((m, i) => ({ valores: [MES[i], r2(m.i), r2(m.igss), r2(m.isr)], det: this.det(f, S, i + 1) })).filter((r) => r.valores[1] || r.valores[3]);
      if (filas.length) filas.push({ valores: ['Total', r2(sum(porM.map((m) => m.i))), r2(sum(porM.map((m) => m.igss))), r2(sum(porM.map((m) => m.isr)))], tipo: 'total', det: this.det(f, S) });
      const tt = TIPOS.find(([v]) => v === f.tipo)[1];
      return { titulo: tt, hoja: 'Constancia', archivo: `constancia_${f.tipo.toLowerCase()}_${e?.codigo}`, parametros: S.params([`Empleado ${e?.codigo ?? ''} · ${nombre(e)}`, `DPI ${e?.dpi || '—'}`, `Año ${f.anio}`]),
        base: f.tipo === 'ISR' ? 'Decreto 10-2012 Ley de Actualización Tributaria, art. 78' : 'Código de Trabajo, art. 87 (certificado de trabajo)',
        columnas: [col('Mes', 'texto', 12), col('Devengado Q', 'monto', 14), col('IGSS laboral Q', 'monto', 13), col('ISR retenido Q', 'monto', 13)], filas, vacio: 'Sin planillas del empleado en el año.', firmas: ['Recursos Humanos'],
        notas: ['«Imprimir constancia» genera la carta firmada con el membrete de la empresa; PDF y Excel dan el detalle mensual.'] };
    },
    acciones: {
      carta(ctx, f, S) {
        const e = S.e; if (!e) return window.FIN.aviso('Elige un empleado');
        const loc = ctx.localidad(ctx.sel.loc) || {}, emp = loc.razon_social || loc.nombre_comercial || empresaDe(ctx);
        const fecha = new Date().toLocaleDateString('es-GT', { day: 'numeric', month: 'long', year: 'numeric' });
        const tot = (k) => r2(sum(S.porM.map((m) => m[k])));
        const trato = e.genero === 'F' ? 'la señora' : 'el señor';
        const tt = TIPOS.find(([v]) => v === f.tipo)[1];
        const cuerpo = f.tipo === 'TRABAJO'
          ? `<p>Por este medio hacemos constar que ${trato} <b>${esc(nombre(e))}</b>, quien se identifica con Documento Personal de Identificación (DPI) número <b>${esc(e.dpi || '—')}</b>, ${e.estado === 'BAJA' ? `laboró en <b>${esc(emp)}</b> del ${fmt.fechaDia(e.fecha_ingreso)} al ${fmt.fechaDia(e.fecha_baja)}` : `labora en <b>${esc(emp)}</b> desde el ${fmt.fechaDia(e.fecha_ingreso)} a la fecha`}, desempeñando el puesto de <b>${esc(puesto(S.B, e) || '—')}</b> en la unidad de ${esc(deptoTxt(S.B, e.departamento_id) || '—')}, en jornada ${esc(String(e.jornada || 'diurna').toLowerCase())}${e.estado === 'BAJA' ? '.' : `, con un salario ordinario mensual de <b>${q(e.salario_base)}</b>${letras(num(e.salario_base)) ? ` (${esc(letras(num(e.salario_base)))})` : ''}, más bonificación incentivo de ${q(e.bonificacion)} (Decreto 37-2001).`}</p>`
          : f.tipo === 'INGRESOS'
            ? `<p>Por este medio hacemos constar que ${trato} <b>${esc(nombre(e))}</b>, con DPI número <b>${esc(e.dpi || '—')}</b>, devengó en <b>${esc(emp)}</b> durante el año ${f.anio} la suma total de <b>${q(tot('i'))}</b>${letras(tot('i')) ? ` (${esc(letras(tot('i')))})` : ''}, según el detalle siguiente:</p>${detalle(S.porM, ['i'], ['Devengado'])}`
            : `<p>Por este medio hacemos constar que a ${trato} <b>${esc(nombre(e))}</b>, con NIT <b>${esc(e.nit || '—')}</b>, se le retuvo durante el año ${f.anio} Impuesto Sobre la Renta por rentas del trabajo en relación de dependencia por un total de <b>${q(tot('isr'))}</b>, sobre ingresos de ${q(tot('i'))} y cuotas laborales al IGSS de ${q(tot('igss'))}, conforme al artículo 78 del Decreto 10-2012:</p>${detalle(S.porM, ['i', 'igss', 'isr'], ['Devengado', 'IGSS laboral', 'ISR retenido'])}`;
        const est = '<style>.cta{font:13px/1.65 Georgia,"Times New Roman",serif;color:#111;max-width:640px;margin:0 auto}.cta p{text-align:justify;margin:0 0 14px}.cta h2{text-align:center;letter-spacing:.12em;margin:26px 0 22px;font-size:16px}.cta .f{text-align:right;margin:0 0 6px}.cta table{width:80%;margin:10px auto 18px;border-collapse:collapse;font:11.5px Arial,sans-serif}.cta th{background:#1f3a5f;color:#fff;padding:4px 8px}.cta td{border-bottom:1px solid #ccd5e2;padding:3px 8px}.cta tr.t th{background:#eaf0f7;color:#1f3a5f}.cta .firma{width:300px;margin:80px auto 0;text-align:center;border-top:1px solid #333;padding-top:5px;font-size:12px}</style>';
        imprimir(tt, `${est}<div class="cta"><p class="f">Guatemala, ${fecha}</p><h2>${esc(tt.toUpperCase())}</h2>${cuerpo}<p>Se extiende la presente a solicitud del interesado, en la ciudad de Guatemala, para los usos legales que le convengan.</p><p>Atentamente,</p><div class="firma">Recursos Humanos<br><b>${esc(emp)}</b></div></div>`, { original: true, orgId: ctx.sel.org, locId: ctx.sel.loc });
      }
    }
  });
  const detalle = (porM, ks, ts) => `<table><tr><th>Mes</th>${ts.map((t) => `<th style="text-align:right">${t} Q</th>`).join('')}</tr>${porM.map((m, i) => (ks.some((k) => m[k]) ? `<tr><td>${MES[i]}</td>${ks.map((k) => `<td style="text-align:right">${fmt.monto(m[k])}</td>`).join('')}</tr>` : '')).join('')}<tr class="t"><th style="text-align:left">Total</th>${ks.map((k) => `<th style="text-align:right">${fmt.monto(sum(porM.map((m) => m[k])))}</th>`).join('')}</tr></table>`;

  // ===================== Vacaciones y préstamos pendientes =====================
  window.PANTALLAS['nom-pendientes'] = (cont) => reporte(cont, {
    titulo: 'Vacaciones y préstamos pendientes', icono: 'ti-hourglass', f: { ver: 'VACACIONES', graficas: true, orden: 'MONTO' }, recargar: [],
    params: ['unidad', 'agrupar', 'orden', 'graficas'], ordenMonto: 'Pendiente (mayor a menor)',
    async cargar(ctx, f, S) {
      const [v, p] = await Promise.all([ctx.sb.from('nom_vacaciones').select('*').eq('localidad_id', ctx.sel.loc), ctx.sb.from('nom_prestamos').select('*').eq('localidad_id', ctx.sel.loc).eq('estado', 'ACTIVO').order('fecha')]);
      S.vac = (v.data || []).filter((x) => x.estado !== 'ANULADA'); S.pre = p.data || [];
    },
    filtros: (f) => campo('Ver', `<select name="ver">${opt([['VACACIONES', 'Vacaciones pendientes'], ['PRESTAMOS', 'Préstamos y anticipos activos']], f.ver)}</select>`),
    kpis(f, S) {
      const R = filasVac(f, S), P = S.pre.filter((x) => S.enUnidad(S.B.empleados.find((e) => e.id === x.empleado_id)));
      const dV = detVacs(S.B, 'Vacaciones pendientes', R), mas = R.filter((r) => r.pend > 30), dP = detPrestamos(S.B, 'Préstamos y anticipos activos', P);
      return [['Días de vacaciones pendientes', r2(sum(R.map((r) => r.pend))), 'ec-fin', dV], ['Valor de las vacaciones pendientes', q(sum(R.map((r) => r.valor))), '', dV], ['Con más de 30 días', mas.length, mas.length ? 'pc-rojo' : '', mas.length ? detVacs(S.B, 'Con más de 30 días', mas) : null], ['Préstamos activos', P.length, '', dP], ['Saldo por cobrar', q(sum(P.map((x) => x.saldo))), '', dP]];
    },
    aviso(f, S) {
      if (f.ver === 'PRESTAMOS') { const n = S.pre.filter((x) => S.B.empleados.find((e) => e.id === x.empleado_id)?.estado === 'BAJA').length; return n ? `${n} préstamo(s) de empleados dados de baja (resaltados): descuéntalos en la liquidación o regístralos como cuenta por cobrar.` : ''; }
      const n = filasVac(f, S).filter((r) => r.pend > 30).length; return n ? `${n} empleado(s) con más de 30 días pendientes (resaltados): programa su goce; las vacaciones no son compensables en dinero mientras dure la relación laboral (art. 133 CT).` : '';
    },
    cfg(ctx, f, S) {
      const B = S.B, emp = (i) => B.empleados.find((y) => y.id === i);
      if (f.ver === 'PRESTAMOS') {
        const P = ordenarEmp(f, S.pre.filter((x) => S.enUnidad(emp(x.empleado_id))), (x) => emp(x.empleado_id), (x) => num(x.saldo));
        const vals = (xs, etq, x) => [etq ?? String(emp(x.empleado_id)?.codigo ?? ''), etq != null ? '' : nombre(emp(x.empleado_id)), etq != null ? '' : x.tipo, etq != null ? '' : fmt.fechaDia(x.fecha), r2(sum(xs.map((y) => y.monto))), r2(sum(xs.map((y) => y.cuota))), r2(sum(xs.map((y) => num(y.monto) - num(y.saldo)))), r2(sum(xs.map((y) => y.saldo))), etq != null ? '' : Math.ceil(num(x.saldo) / (num(x.cuota) || 1))];
        const filas = agrupado(f, B, P, { unidad: (x) => emp(x.empleado_id)?.departamento_id, fila: (x) => ({ valores: vals([x], null, x), resaltar: emp(x.empleado_id)?.estado === 'BAJA', det: detPartes('Saldo del préstamo', [['Monto', x.descripcion || x.tipo || '', num(x.monto)], ['(−) Abonado', num(x.cuota) ? `Cuota Q ${fmt.monto(x.cuota)}` : '', num(x.saldo) - num(x.monto)]], { sub: `${nombre(emp(x.empleado_id))} · ${fmt.fechaDia(x.fecha)}` }) }), totales: (xs, etq) => vals(xs, etq), det: (t, xs) => detPrestamos(B, t, xs) });
        return { titulo: 'Préstamos y anticipos activos', hoja: 'Prestamos', archivo: 'prestamos_activos', parametros: S.params([`Al ${fmt.fechaDia(fmt.hoy())}`]), vacio: 'No hay préstamos activos.',
          base: 'Código de Trabajo, arts. 93 y 99 (descuentos autorizados al salario)',
          columnas: [col('Código', 'texto', 8), col('Empleado', 'texto', 32), col('Tipo', 'texto', 10), col('Fecha', 'texto', 11), col('Monto Q', 'monto', 12), col('Cuota Q', 'monto', 11), col('Abonado Q', 'monto', 12), col('Saldo Q', 'monto', 12), col('Cuotas que faltan', 'entero', 9)], filas, firmas: ['Elaboró', 'Revisó'],
          notas: P.length ? ['La cuota se descuenta en cada planilla ordinaria; al pagar la liquidación se descuenta el saldo pendiente.'] : [],
          graficas: P.length ? [G().barras('Saldo por empleado (Q)', P.map((x) => ({ etiqueta: nombre(emp(x.empleado_id)), valor: num(x.saldo), texto: q(x.saldo) })).sort((a, b) => b.valor - a.valor).slice(0, 15))] : [] };
      }
      const R = filasVac(f, S);
      const vals = (rs, etq, r) => [etq ?? String(r.e.codigo), etq != null ? '' : nombre(r.e), etq != null ? '' : fmt.fechaDia(r.e.fecha_ingreso), etq != null ? '' : r2(r.anios), etq != null ? '' : r.porAnio, r2(sum(rs.map((x) => x.ganados))), r2(sum(rs.map((x) => x.gozados))), r2(sum(rs.map((x) => x.pend))), etq != null ? '' : r2(num(r.e.salario_base) / 30), r2(sum(rs.map((x) => x.valor)))];
      const filas = agrupado(f, B, R, { unidad: (r) => r.e.departamento_id, fila: (r) => ({ valores: vals([r], null, r), resaltar: r.pend > 30, det: detVacaciones(r.e, r) }), totales: (rs, etq) => vals(rs, etq), det: (t, rs) => detVacs(B, t, rs) });
      return { titulo: 'Vacaciones pendientes', hoja: 'Vacaciones', archivo: 'vacaciones_pendientes', parametros: S.params([`Al ${fmt.fechaDia(fmt.hoy())}`]), vacio: 'Sin empleados activos.',
        base: 'Código de Trabajo, arts. 130 a 137 (vacaciones)',
        columnas: [col('Código', 'texto', 8), col('Empleado', 'texto', 32), col('Ingreso', 'texto', 11), col('Años de servicio', 'numero', 9), col('Días por año', 'entero', 8), col('Días ganados', 'numero', 9), col('Días gozados', 'numero', 9), col('Días pendientes', 'numero', 9), col('Salario diario Q', 'monto', 11), col('Valor Q', 'monto', 12)],
        filas, firmas: ['Elaboró', 'Revisó'],
        notas: R.length ? ['Días ganados = años de servicio × días de vacaciones por año de la ficha del empleado (mínimo legal 15 días hábiles, art. 130). Días gozados: vacaciones registradas, sin las anuladas.', 'Valor = días pendientes × salario diario (salario mensual ÷ 30). Al terminar la relación laboral se pagan hasta 5 años de vacaciones no gozadas (art. 136).'] : [],
        graficas: R.length ? [G().barras('Días pendientes por empleado', R.filter((r) => r.pend > 0).map((r) => ({ etiqueta: nombre(r.e), valor: r.pend, texto: String(r2(r.pend)) })).sort((a, b) => b.valor - a.valor).slice(0, 15), G().COLORES.NARANJA)] : [] };
    }
  });
  const detVacs = (B, t, R) => detEmpleados(B, t, R, [['Días ganados', 'numero', (r) => r.ganados, true], ['Días gozados', 'numero', (r) => r.gozados, true], ['Días pendientes', 'numero', (r) => r.pend, true], dm('Valor', 'valor')], { det: (r) => detVacaciones(r.e, r) });
  function filasVac(f, S) {
    const R = S.B.empleados.filter((e) => e.estado !== 'BAJA' && e.fecha_ingreso && S.enUnidad(e)).map((e) => {
      const porAnio = num(e.dias_vacaciones) || 15, anios = antig(e, fmt.hoy()), ganados = anios * porAnio, gozados = sum(S.vac.filter((v) => v.empleado_id === e.id).map((v) => v.dias)), pend = Math.max(0, ganados - gozados);
      return { e, id: e.id, goces: S.vac.filter((v) => v.empleado_id === e.id), porAnio, anios, ganados, gozados, pend, valor: r2(pend * num(e.salario_base) / 30) };
    });
    return ordenarEmp(f, R, (r) => r.e, (r) => r.pend);
  }
})();
