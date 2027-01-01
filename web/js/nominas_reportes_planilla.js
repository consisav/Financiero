// Nóminas, Planillas y RRHH › Reportes: Planilla del período, Boletas de pago, Planilla del IGSS, Retenciones de ISR, Libro de salarios,
// Costo de personal y Provisión de prestaciones. Todos con la misma estructura: parámetros del reporte, encabezado con la
// empresa y los parámetros elegidos, indicadores, detalle agrupado por unidad organizacional con subtotales y total
// general, base legal, notas, firmas, gráficas y salida a PDF y Excel. Reemplaza los reportes simples de nominas.js.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  const N = window.NOM;
  const { MES, M3, num, r2, q, sum, col, kpi, G, botonesExp, exportar, tabla, empresaDe, nombre, baseNomina, deptoTxt, leerTodo, faltaScript, dm, detLista, detEmpleados, detPartes, detEmpleado, detLinea, detsPlanilla, planTxt } = N;
  window.PANTALLAS = window.PANTALLAS || {};
  const hoy = new Date();
  const TIPOS = ['ORDINARIA', 'BONO 14', 'AGUINALDO', 'LIQUIDACIÓN'];
  const ESTADOS = { AP: ['APROBADA', 'PAGADA'], PAG: ['PAGADA'], TODAS: null };
  // «Todas» = cualquier planilla no anulada (también las calculadas o con estados del sistema anterior).
  const enEstado = (p, e) => (ESTADOS[e] ? ESTADOS[e].includes(p.estado) : p.estado !== 'ANULADA');
  const ESTADO_TXT = { AP: 'Planillas aprobadas y pagadas', PAG: 'Solo planillas pagadas', TODAS: 'Incluye planillas calculadas (preliminar)' };
  const opt = (pares, v) => pares.map(([k, t]) => `<option value="${esc(String(k))}" ${String(v) === String(k) ? 'selected' : ''}>${esc(t)}</option>`).join('');
  const campo = (t, h, cls = '') => `<label class="campo ${cls}"><span>${t}</span>${h}</label>`;
  const selMes = (n, v, t) => campo(t, `<select name="${n}">${opt(MES.map((m, i) => [i + 1, m]), v)}</select>`);
  const periodoTxt = (p) => `No. ${p.numero} · ${p.tipo} · ${MES[p.mes - 1]} ${p.anio}${p.quincena ? ` · ${p.quincena}.ª quincena` : ''}`;
  const ultimo = (a, m) => new Date(a, m, 0).toLocaleDateString('en-CA');
  const inicio = (a, m) => `${a}-${String(m).padStart(2, '0')}-01`;
  const edad = (f, al) => { if (!f) return ''; const a = new Date(`${f}T12:00:00`), b = new Date(`${al}T12:00:00`); let x = b.getFullYear() - a.getFullYear(); if (b.getMonth() < a.getMonth() || (b.getMonth() === a.getMonth() && b.getDate() < a.getDate())) x--; return x; };
  const antig = (e, al) => (e?.fecha_ingreso ? Math.max(0, (new Date(`${al}T12:00:00`) - new Date(`${e.fecha_ingreso}T12:00:00`)) / (365.25 * 864e5)) : 0);
  const rango = (f) => (f.desde === f.hasta ? `${MES[f.desde - 1]} ${f.anio}` : `${MES[f.desde - 1]} a ${MES[f.hasta - 1]} ${f.anio}`);
  const CAMPOS = ['dias', 'salario', 'horas_extra', 'monto_horas_extra', 'bonificacion', 'otros_ingresos', 'prestaciones', 'total_ingresos', 'igss_laboral', 'isr', 'prestamos', 'otros_descuentos', 'total_descuentos', 'liquido', 'igss_patronal'];
  const afectoIgss = (l) => (l.detalle?.afecto_igss != null ? num(l.detalle.afecto_igss) : num(l.igss_laboral) ? num(l.salario) + num(l.monto_horas_extra) + num(l.otros_ingresos) : 0);
  const afectoIsr = (l) => (l.detalle?.afecto_isr != null ? num(l.detalle.afecto_isr) : Math.max(0, num(l.total_ingresos) - num(l.bonificacion)));

  // Suma las líneas de planilla por empleado (varias quincenas o planillas del período en una sola fila).
  function porEmpleado(ls) {
    const m = new Map();
    ls.forEach((l) => {
      const a = m.get(l.empleado_id) || { empleado_id: l.empleado_id, departamento_id: l.departamento_id, afecto_igss: 0, afecto_isr: 0, ls: [] };
      CAMPOS.forEach((k) => { a[k] = num(a[k]) + num(l[k]); });
      a.afecto_igss += afectoIgss(l); a.afecto_isr += afectoIsr(l); a.ls.push(l); m.set(l.empleado_id, a);
    });
    return [...m.values()];
  }
  // Porcentajes patronales vigentes: IGSS, INTECAP e IRTRA (Mantenimientos › Cuotas IGSS) o los parámetros de nómina.
  function cuotas(S) {
    const c = S.cuota, par = S.B.par || {};
    const igss = num(c?.igss_patronal ?? par.igss_patronal ?? 10.67), intecap = c ? num(c.intecap) : 0, irtra = c ? num(c.irtra) : 0;
    return { laboral: num(c?.laboral ?? par.igss_laboral ?? 4.83), igss, intecap, irtra, total: igss + intecap + irtra };
  }
  const partirPatronal = (monto, C) => (C.total ? { igss: monto * C.igss / C.total, intecap: monto * C.intecap / C.total, irtra: monto * C.irtra / C.total } : { igss: monto, intecap: 0, irtra: 0 });

  // Detalle de la cuota patronal de una línea, repartida en IGSS, INTECAP e IRTRA.
  const partirDet = (S) => (l, pct) => { const p = partirPatronal(num(l.igss_patronal), cuotas(S)), b = l.detalle?.afecto_igss; return [['IGSS patronal', pct(p.igss, b), p.igss], ['INTECAP', pct(p.intecap, b), p.intecap], ['IRTRA', pct(p.irtra, b), p.irtra]]; };
  const detEmp = (S, x, cols) => detEmpleado(S.B, x.ls, partirDet(S), cols);

  // Arma filas agrupadas por unidad organizacional (o sin agrupar) con subtotal por grupo y total general.
  function agrupado(f, S, items, { fila, totales, etiquetaTotal, clave, det }) {
    const B = S.B, out = [];
    const porArea = f.agrupar === 'AREA', porClase = f.agrupar === 'CLASE', llave = porClase ? (x) => window.NOM.claseDe(B, x.ls?.[0] || x) : porArea ? (x) => window.NOM.areaDe(B, x.ls?.[0] || x) : clave || ((x) => x.departamento_id || 0), rot = porClase ? (k) => window.NOM.claseTxt(B, k, 'SIN CLASIFICAR') : porArea ? window.NOM.areaTxt : (k) => deptoTxt(B, k);
    if (f.agrupar === 'NINGUNO') { items.forEach((x) => out.push(fila(x))); }
    else {
      const g = new Map(); items.forEach((x) => { const k = llave(x); if (!g.has(k)) g.set(k, []); g.get(k).push(x); });
      [...g.entries()].sort((a, b) => String(rot(a[0])).localeCompare(String(rot(b[0])))).forEach(([k, xs]) => {
        out.push({ valores: [rot(k) || 'SIN UNIDAD ORGANIZACIONAL'], tipo: 'grupo', combinar: true });
        xs.forEach((x) => out.push(fila(x)));
        out.push({ valores: totales(xs, `Subtotal ${rot(k) || 'sin unidad'} (${xs.length})`), tipo: 'subtotal', det: det?.(rot(k) || 'Sin unidad', xs) });
      });
    }
    if (items.length) out.push({ valores: totales(items, etiquetaTotal || `Total general (${items.length})`), tipo: 'total', det: det?.('Total general', items) });
    return out;
  }
  function ordenar(f, S, items, monto) {
    const e = (x) => S.emp(x.empleado_id);
    const c = f.orden === 'NOMBRE' ? (a, b) => nombre(e(a)).localeCompare(nombre(e(b))) : f.orden === 'MONTO' ? (a, b) => monto(b) - monto(a) : (a, b) => num(e(a)?.codigo) - num(e(b)?.codigo);
    return [...items].sort(c);
  }

  const conNotas = (c) => ({ ...c, filas: [...c.filas, ...((c.notas || []).length && c.filas.length ? [{ valores: [''], tipo: 'nota', combinar: true }, ...c.notas.map((n) => ({ valores: [n], tipo: 'nota', combinar: true }))] : [])] });
  // ---------- Estructura común de los reportes ----------
  function reporte(cont, D) {
    const ctx = montar(cont, { titulo: D.titulo, icono: D.icono, clase: 'bk-movimientos bm-solo cx-rep pr-rep nr-rep', grupo: 'Nóminas, Planillas y RRHH · Reportes' });
    const { sb } = ctx;
    const f = { anio: hoy.getFullYear(), mes: hoy.getMonth() + 1, desde: 1, hasta: hoy.getMonth() + 1, tipo: '', pla: '', unidad: '', area: '', clase: '', empleado: '', estado: 'AP', agrupar: 'UNIDAD', orden: 'CODIGO', graficas: true, ...(D.f || {}) };
    const S = { B: null, plas: [], cand: [], sel: [], lineas: [], cfg: null, cuota: null };
    S.emp = (i) => S.B?.empleados.find((e) => e.id === i);
    S.puesto = (e) => S.B?.puestos.find((p) => p.id === e?.puesto_id)?.nombre || '';
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', D.icono); return; }
      if (f.desde > f.hasta) [f.desde, f.hasta] = [f.hasta, f.desde];
      ctx.pDet.innerHTML = '<p class="vacio">Cargando…</p>';
      try {
        S.B = await baseNomina(ctx);
        const finP = ultimo(f.anio, D.params.includes('rango') ? f.hasta : f.mes);
        const cu = await sb.from('nom_cuotas_igss').select('*').eq('tipo_patrono', 'GENERAL').eq('activo', true).lte('vigente_desde', finP).order('vigente_desde', { ascending: false }).limit(1);
        S.cuota = cu.error ? null : cu.data?.[0] || null;
        S.plas = []; S.cand = []; S.sel = []; S.lineas = [];
        if (D.planillas !== false) {
          // Períodos con planillas de la empresa: al abrir el reporte (o al cambiar de empresa) se va al último
          // período con información, y si aún no hay aprobadas ni pagadas muestra las calculadas (preliminar).
          if (S.locDisp !== ctx.sel.loc) {
            const d = await leerTodo(() => sb.from('nom_planillas').select('id, anio, mes, estado').eq('localidad_id', ctx.sel.loc).neq('estado', 'ANULADA').order('id'));
            S.disp = d; S.locDisp = ctx.sel.loc; S.ajuste = '';
            let lst = d.filter((p) => enEstado(p, f.estado));
            if (!lst.length && d.length) { f.estado = 'TODAS'; lst = d; S.ajuste = 'Aún no hay planillas aprobadas ni pagadas: se muestran las calculadas (preliminar). Apruébalas en Procesos › Planillas para el reporte definitivo.'; }
            if (lst.length) {
              const k = (p) => p.anio * 100 + p.mes;
              const ult = lst.reduce((a, b) => (k(b) > k(a) ? b : a));
              const rango = D.params.includes('rango');
              const hay = lst.some((p) => p.anio === f.anio && (rango ? p.mes >= f.desde && p.mes <= f.hasta : p.mes === f.mes));
              if (!hay) {
                Object.assign(f, { anio: ult.anio, mes: ult.mes, desde: rango ? 1 : f.desde, hasta: ult.mes, pla: '' });
                S.ajuste = `${S.ajuste ? `${S.ajuste} ` : ''}Se abrió ${rango ? `enero a ${MES[ult.mes - 1].toLowerCase()}` : MES[ult.mes - 1].toLowerCase()} ${ult.anio}, el último período con planillas.`;
              }
            }
          }
          let qp = sb.from('nom_planillas').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio);
          qp = ESTADOS[f.estado] ? qp.in('estado', ESTADOS[f.estado]) : qp.neq('estado', 'ANULADA');
          const r = await qp.order('mes').order('quincena').order('numero');
          if (r.error) throw r.error;
          S.plas = r.data || [];
          D.elegir(f, S);
          if (S.sel.length) {
            const ls = await leerTodo(() => sb.from('nom_planilla_lineas').select('*').in('planilla_id', S.sel.map((p) => p.id)).order('id'));
            const pm = new Map(S.sel.map((p) => [p.id, p])); ls.forEach((l) => { l.p = pm.get(l.planilla_id); });
            S.lineas = ls;
          }
        }
        if (D.cargar) await D.cargar(ctx, f, S);
      } catch (e) { return faltaScript(ctx, e); }
      ctx.filtros(filtros(), botonesExp);
      pintar();
    }
    function filtros() {
      const B = S.B, P = D.params, h = [];
      h.push(campo('Año', `<input type="number" name="anio" value="${f.anio}" min="2000" max="2999">`, 'cx-anio'));
      if (P.includes('mes')) h.push(selMes('mes', f.mes, 'Mes'));
      if (P.includes('rango')) { h.push(selMes('desde', f.desde, 'Del mes')); h.push(selMes('hasta', f.hasta, 'Al mes')); }
      if (P.includes('tipo')) h.push(campo('Tipo de planilla', `<select name="tipo">${opt([['', 'Todas'], ...TIPOS.map((t) => [t, t])], f.tipo)}</select>`));
      if (P.includes('planilla')) h.push(campo('Planilla', `<select name="pla">${D.todasDelMes ? '<option value="">Todas las del mes</option>' : ''}${S.cand.map((p) => `<option value="${p.id}" ${String(f.pla) === String(p.id) ? 'selected' : ''}>${esc(periodoTxt(p))} · ${p.estado}</option>`).join('') || (D.todasDelMes ? '' : '<option value="">Sin planillas</option>')}</select>`, 'nr-ancho'));
      if (P.includes('unidad')) h.push(campo('Unidad organizacional', `<select name="unidad"><option value="">Todas</option>${(B.deptos || []).map((d) => `<option value="${d.id}" ${String(f.unidad) === String(d.id) ? 'selected' : ''}>${esc(deptoTxt(B, d.id))}</option>`).join('')}</select>`));
      if (P.includes('unidad') && window.NOM.hayFincas(B)) h.push(campo('Área', `<select name="area">${opt([['', 'Todas'], ...window.NOM.AREAS], f.area)}</select>`));
      if (P.includes('unidad')) h.push(window.NOM.selClase(B, f.clase));
      if (P.includes('empleado')) h.push(campo('Empleado', `<select name="empleado"><option value="">Todos</option>${B.empleados.map((e) => `<option value="${e.id}" ${String(f.empleado) === String(e.id) ? 'selected' : ''}>${e.codigo} · ${esc(nombre(e))}</option>`).join('')}</select>`, 'nr-ancho'));
      if (D.planillas !== false) h.push(campo('Planillas', `<select name="estado">${opt(Object.entries(ESTADO_TXT).map(([k, t]) => [k, t.replace('Planillas a', 'A').replace(' planillas', '')]), f.estado)}</select>`));
      if (P.includes('agrupar')) h.push(campo('Agrupar por', `<select name="agrupar">${opt(D.agrupaciones || [['UNIDAD', 'Unidad organizacional'], ['CLASE', 'Clasificación'], ['AREA', 'Área de la nómina'], ['NINGUNO', 'Sin agrupar']], f.agrupar)}</select>`));
      if (P.includes('orden')) h.push(campo('Ordenar por', `<select name="orden">${opt([['CODIGO', 'Código'], ['NOMBRE', 'Nombre'], ['MONTO', D.ordenMonto || 'Monto (mayor a menor)']], f.orden)}</select>`));
      if (D.extra) h.push(D.extra(f, S));
      h.push(`<label class="pc-check"><input type="checkbox" name="graficas" ${f.graficas ? 'checked' : ''}> Gráficas</label>`);
      return h.join('');
    }
    // Parámetros comunes que encabezan el reporte impreso.
    S.params = (extra = []) => [`Empresa: ${empresaDe(ctx)}`, ...extra, ...(D.planillas !== false ? [ESTADO_TXT[f.estado]] : []),
      ...(f.unidad && D.params.includes('unidad') ? [`Unidad: ${deptoTxt(S.B, Number(f.unidad))}`] : []), ...(f.clase ? [`Clasificación: ${window.NOM.claseTxt(S.B, f.clase)}`] : []), ...(f.area ? [`Área: ${window.NOM.areaTxt(f.area)}`] : []), ...(f.empleado && D.params.includes('empleado') ? [`Empleado: ${nombre(S.emp(Number(f.empleado)))}`] : [])];
    S.filtrar = (ls) => ls.filter((l) => (!f.clase || String(window.NOM.claseDe(S.B, l)) === String(f.clase)) && (!f.area || window.NOM.areaDe(S.B, l) === f.area) && (!f.unidad || String(l.departamento_id ?? S.emp(l.empleado_id)?.departamento_id) === String(f.unidad)) && (!f.empleado || String(l.empleado_id) === String(f.empleado)));
    function disponibles() {
      const d = S.disp || [];
      if (!d.length) return '<p class="pr-guia nr-aviso"><i class="ti ti-info-circle" aria-hidden="true"></i> Esta empresa todavía no tiene planillas: genéralas en Procesos › Planillas.</p>';
      const per = new Map();
      d.forEach((p) => { const k = p.anio * 100 + p.mes; const x = per.get(k) || { anio: p.anio, mes: p.mes, est: {} }; x.est[p.estado] = (x.est[p.estado] || 0) + 1; per.set(k, x); });
      const ult = [...per.entries()].sort((a, b) => b[0] - a[0]).slice(0, 6).map(([, x]) => `${MES[x.mes - 1]} ${x.anio} (${Object.entries(x.est).map(([e, c]) => `${c} ${e.toLowerCase()}`).join(', ')})`);
      return `<p class="pr-guia nr-aviso"><i class="ti ti-info-circle" aria-hidden="true"></i> Períodos con planillas: ${esc(ult.join(' · '))}. Cambia el año, el mes o «Planillas» (Todas incluye las calculadas).</p>`;
    }
    function pintar() {
      let c; try { c = D.construir(ctx, f, S); } catch (e) { return faltaScript(ctx, e); }
      S.cfg = { orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: D.titulo.slice(0, 30), archivo: `${D.id}_${f.anio}`, ...c };
      const ps = (c.parametros || []).slice(1);
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico nr-cuerpo">
        <header class="nr-enc"><div class="nr-enc-t"><small>${esc(empresaDe(ctx))}</small><h3>${esc(c.titulo)}</h3><p>${ps.map((x) => `<span>${esc(x)}</span>`).join('')}</p></div>${c.base ? `<div class="nr-base"><i class="ti ti-scale" aria-hidden="true"></i><span>${esc(c.base)}</span></div>` : ''}</header>
        ${(c.kpis || []).length ? `<div class="ec-kpis nr-kpis">${c.kpis.map(([t, v, k, d]) => kpi(t, v, k, d)).join('')}</div>` : ''}
        ${S.ajuste ? `<p class="pr-guia nr-aviso nr-ajuste"><i class="ti ti-calendar-search" aria-hidden="true"></i> ${esc(S.ajuste)}</p>` : ''}
        ${c.aviso ? `<p class="pr-guia nr-aviso"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${esc(c.aviso)}</p>` : ''}
        ${!c.filas.length && D.planillas !== false ? disponibles() : ''}
        ${tabla(c, f.graficas)}
        ${(c.notas || []).length ? `<ul class="nr-notas">${c.notas.map((n) => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}</div>`;
      if (D.tras) D.tras(ctx, f, S);
      S.repintar = () => { ctx.filtros(filtros(), botonesExp); pintar(); };
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => {
      const cm = ctx.cambioOrgLoc(e); if (cm === 'org' || cm === 'loc') { f.unidad = ''; f.area = ''; f.clase = ''; f.empleado = ''; f.pla = ''; return cargar(); }
      const n = e.target.name; if (!n || !e.target.closest('.bk-filtros')) return;
      S.ajuste = '';
      const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
      if (['anio', 'mes', 'desde', 'hasta'].includes(n)) { f[n] = Number(v) || f[n]; if (n !== 'anio') f.pla = ''; return cargar(); }
      f[n] = v;
      if (['tipo', 'estado'].includes(n)) { f.pla = ''; return cargar(); }
      if (n === 'pla' || (D.recargar || []).includes(n)) return cargar();
      pintar();
    });
    cont.addEventListener('click', (e) => {
      const ac = e.target.closest('[data-rep]'); if (ac && D.accion) return D.accion(ac.dataset.rep, ctx, f, S);
      const ex = e.target.closest('[data-exp]'); if (!ex) return;
      if (D.pdf && ex.dataset.exp === 'PDF') return D.pdf(ctx, f, S);
      exportar(conNotas(S.cfg), ex.dataset.exp, f.graficas);
    });
    iniciar();
  }

  // ===================== 1. Planilla del período =====================
  window.PANTALLAS['nom-reporte-planilla'] = (cont) => reporte(cont, {
    id: 'planilla_periodo', titulo: 'Planilla del período', icono: 'ti-file-spreadsheet', todasDelMes: true,
    params: ['mes', 'tipo', 'planilla', 'unidad', 'agrupar', 'orden'], ordenMonto: 'Líquido (mayor a menor)',
    elegir(f, S) {
      S.cand = S.plas.filter((p) => p.mes === f.mes && (!f.tipo || p.tipo === f.tipo));
      if (f.pla && !S.cand.some((p) => String(p.id) === String(f.pla))) f.pla = '';
      S.sel = f.pla ? S.cand.filter((p) => String(p.id) === String(f.pla)) : S.cand;
    },
    construir(ctx, f, S) {
      const C = cuotas(S), ls = S.filtrar(S.lineas);
      const items = ordenar(f, S, porEmpleado(ls), (x) => x.liquido);
      const vals = (x, etq, e) => [etq ?? String(e?.codigo ?? ''), etq != null ? '' : nombre(e), etq != null ? '' : S.puesto(e), r2(x.dias), r2(x.salario), r2(x.horas_extra), r2(x.monto_horas_extra), r2(x.bonificacion), r2(num(x.otros_ingresos) + num(x.prestaciones)), r2(x.total_ingresos), r2(x.igss_laboral), r2(x.isr), r2(x.prestamos), r2(x.otros_descuentos), r2(x.total_descuentos), r2(x.liquido)];
      const suma = (xs) => { const t = {}; CAMPOS.forEach((k) => { t[k] = sum(xs.map((x) => x[k])); }); return t; };
      const T = suma(items), pat = partirPatronal(T.igss_patronal, C);
      const pl = S.sel.length === 1 ? periodoTxt(S.sel[0]) : `${S.sel.length} planilla(s) de ${MES[f.mes - 1]} ${f.anio}${f.tipo ? ` · ${f.tipo}` : ''}`;
      const det = (x) => detEmp(S, x), D = detsPlanilla(S.B, items, pl, det);
      const dPat = [['IGSS', 'igss'], ['INTECAP', 'intecap'], ['IRTRA', 'irtra']].map(([t, k]) => [t, `${C[k]} %`, pat[k], detEmpleados(S.B, t, items.filter((x) => num(x.igss_patronal)), [dm('Sueldo afecto', 'afecto_igss'), ['Cuota', 'monto', (x) => partirPatronal(num(x.igss_patronal), C)[k]]], { sub: pl, det })]);
      const filas = agrupado(f, S, items, { fila: (x) => ({ valores: vals(x, null, S.emp(x.empleado_id)), det: det(x) }), totales: (xs, etq) => vals(suma(xs), etq), det: D.tot });
      return {
        titulo: 'Planilla del período', parametros: S.params([`Período: ${pl}`, ...(S.sel.length === 1 && S.sel[0].fecha_pago ? [`Fecha de pago: ${fmt.fechaDia(S.sel[0].fecha_pago)}`] : [])]),
        base: 'Código de Trabajo, arts. 88 a 102 · Decreto 37-2001 · Acuerdo 1118 IGSS',
        kpis: [['Empleados', items.length, '', D.emp], ['Total devengado', q(T.total_ingresos), '', D.ing], ['Total descuentos', q(T.total_descuentos), 'pc-rojo', D.des], ['Líquido a pagar', q(T.liquido), 'ec-fin', D.liq], ['Cuota patronal', q(T.igss_patronal), '', detPartes('Cuota patronal', dPat, { sub: pl })],
          ['Costo total', q(T.total_ingresos + T.igss_patronal), '', detEmpleados(S.B, 'Costo total', items, [dm('Ingresos', 'total_ingresos'), dm('Cuota patronal', 'igss_patronal'), ['Costo', 'monto', (x) => num(x.total_ingresos) + num(x.igss_patronal)]], { sub: pl, det })]],
        columnas: [col('Código', 'texto', 7), col('Empleado', 'texto', 28), col('Puesto', 'texto', 18), col('Días', 'numero', 6), col('Salario ordinario', 'monto', 12), col('Horas extra', 'numero', 7), col('Monto extras', 'monto', 11), col('Bonif. incentivo', 'monto', 11), col('Otros ingresos', 'monto', 11), col('Total devengado', 'monto', 13), col('IGSS laboral', 'monto', 11), col('ISR', 'monto', 10), col('Préstamos', 'monto', 10), col('Otros desc.', 'monto', 10), col('Total desc.', 'monto', 12), col('Líquido', 'monto', 13)],
        filas, vacio: S.plas.length ? 'No hay planillas en ese mes con esos parámetros.' : 'No hay planillas en el año con ese estado.',
        firmas: ['Elaboró', 'Revisó', 'Autorizó'],
        notas: items.length ? [
          `Planillas incluidas: ${S.sel.map((p) => `${p.numero} (${p.tipo}${p.quincena ? ` Q${p.quincena}` : ''}, ${p.estado.toLowerCase()})`).join(', ')}.`,
          `Cuota patronal ${r2(C.total)} %: IGSS ${C.igss} % Q ${fmt.monto(pat.igss)} · INTECAP ${C.intecap} % Q ${fmt.monto(pat.intecap)} · IRTRA ${C.irtra} % Q ${fmt.monto(pat.irtra)} · total Q ${fmt.monto(T.igss_patronal)}. Cuota laboral IGSS ${C.laboral} %.`,
          'La bonificación incentivo (Decreto 37-2001) no está afecta a cuotas del IGSS ni a prestaciones laborales.'] : [],
        graficas: items.length ? [G().barras('Líquido por unidad organizacional (Q)', [...new Set(items.map((x) => x.departamento_id || 0))].map((d) => { const v = sum(items.filter((x) => (x.departamento_id || 0) === d).map((x) => x.liquido)); return { etiqueta: deptoTxt(S.B, d) || 'Sin unidad', valor: v, texto: q(v) }; }).sort((a, b) => b.valor - a.valor)),
          G().barras('Composición del devengado y los descuentos (Q)', [['Salario ordinario', T.salario], ['Horas extra', T.monto_horas_extra], ['Bonificación incentivo', T.bonificacion], ['Otros ingresos', num(T.otros_ingresos) + num(T.prestaciones)], ['IGSS laboral', T.igss_laboral], ['ISR', T.isr], ['Préstamos', T.prestamos], ['Otros descuentos', T.otros_descuentos]].filter(([, v]) => num(v)).map(([etiqueta, valor]) => ({ etiqueta, valor, texto: q(valor) })))] : []
      };
    }
  });

  // ===================== 2. Boletas de pago =====================
  window.PANTALLAS['nom-boletas'] = (cont) => reporte(cont, {
    id: 'boletas_pago', titulo: 'Boletas de pago', icono: 'ti-receipt', f: { graficas: false },
    params: ['tipo', 'planilla', 'unidad', 'empleado', 'agrupar', 'orden'], ordenMonto: 'Líquido (mayor a menor)',
    elegir(f, S) {
      S.cand = [...S.plas].filter((p) => !f.tipo || p.tipo === f.tipo).reverse();
      if (!S.cand.some((p) => String(p.id) === String(f.pla))) f.pla = S.cand[0]?.id || '';
      S.sel = S.cand.filter((p) => String(p.id) === String(f.pla));
    },
    construir(ctx, f, S) {
      const p = S.sel[0], items = ordenar(f, S, S.filtrar(S.lineas), (x) => x.liquido);
      const vals = (x, etq, e) => [etq ?? String(e?.codigo ?? ''), etq != null ? '' : nombre(e), etq != null ? '' : S.puesto(e), etq != null ? '' : e?.dpi || '', r2(x.dias), r2(x.total_ingresos), r2(x.total_descuentos), r2(x.liquido), etq != null ? '' : e?.forma_pago || '', etq != null ? '' : e?.cuenta_bancaria ? `${e.banco || ''} ${e.cuenta_bancaria}`.trim() : ''];
      const suma = (xs) => { const t = {}; ['dias', 'total_ingresos', 'total_descuentos', 'liquido'].forEach((k) => { t[k] = sum(xs.map((x) => x[k])); }); return t; };
      const det = (x) => detLinea(S.B, x, p, partirDet(S)), D = detsPlanilla(S.B, items, planTxt(p), det);
      const filas = agrupado(f, S, items, { fila: (x) => ({ valores: vals(x, null, S.emp(x.empleado_id)), det: det(x) }), totales: (xs, etq) => vals(suma(xs), etq), det: D.tot });
      return {
        titulo: 'Boletas de pago', parametros: S.params([p ? `Planilla: ${periodoTxt(p)}` : 'Sin planilla', ...(p?.fecha_pago ? [`Fecha de pago: ${fmt.fechaDia(p.fecha_pago)}`] : [])]),
        base: 'Código de Trabajo, art. 102 literal c) y art. 92',
        kpis: [['Boletas', items.length, '', D.emp], ['Total devengado', q(sum(items.map((x) => x.total_ingresos))), '', D.ing], ['Total descuentos', q(sum(items.map((x) => x.total_descuentos))), 'pc-rojo', D.des], ['Líquido a pagar', q(sum(items.map((x) => x.liquido))), 'ec-fin', D.liq]],
        aviso: p ? '«PDF» imprime la boleta individual de cada empleado (dos por hoja, con espacio para la firma de recibido); «Excel» descarga este resumen.' : '',
        columnas: [col('Código', 'texto', 7), col('Empleado', 'texto', 30), col('Puesto', 'texto', 18), col('DPI', 'texto', 15), col('Días', 'numero', 6), col('Devengado', 'monto', 13), col('Descuentos', 'monto', 12), col('Líquido', 'monto', 13), col('Forma de pago', 'texto', 13), col('Banco y cuenta', 'texto', 22)],
        filas, vacio: 'No hay planillas con esos parámetros.', firmas: ['Elaboró', 'Autorizó']
      };
    },
    pdf(ctx, f, S) {
      const p = S.sel[0], ls = ordenar(f, S, S.filtrar(S.lineas), (x) => x.liquido);
      if (!p || !ls.length) return window.FIN.aviso('Elige una planilla con empleados');
      const enLetras = window.BANCOS.enLetras || ((v) => q(v));
      const fila = (t, v, extra = '') => (num(v) ? `<tr><td>${esc(t)}${extra ? ` <small>${esc(extra)}</small>` : ''}</td><td class="n">${fmt.monto(v)}</td></tr>` : '');
      const loc = ctx.localidad(ctx.sel.loc) || {};
      const una = (l, copia) => {
        const e = S.emp(l.empleado_id) || {}, d = l.detalle || {};
        const fijos = Array.isArray(d.fijos) ? d.fijos : [];
        const ingF = fijos.filter((x) => (x.tipo || '').toUpperCase() === 'INGRESO'), desF = fijos.filter((x) => (x.tipo || '').toUpperCase() === 'DESCUENTO');
        const ingOtros = num(l.otros_ingresos) - sum(ingF.map((x) => x.monto)), desOtros = num(l.otros_descuentos) - sum(desF.map((x) => x.monto));
        return `<section class="bol"><div class="cab"><div><b>${esc(loc.nombre_comercial || empresaDe(ctx))}</b><small>${esc(loc.razon_social || '')}${loc.nit ? ` · NIT ${esc(loc.nit)}` : ''}</small></div><div class="r"><b>BOLETA DE PAGO</b><small>${esc(periodoTxt(p))}${copia ? ' · COPIA EMPRESA' : ''}</small></div></div>
          <div class="dat"><div><small>Empleado</small><b>${e.codigo ?? ''} · ${esc(nombre(e))}</b></div><div><small>DPI</small><b>${esc(e.dpi || '—')}</b></div><div><small>Afiliación IGSS</small><b>${esc(e.igss_afiliacion || '—')}</b></div><div><small>Fecha de ingreso</small><b>${fmt.fechaDia(e.fecha_ingreso)}</b></div>
            <div><small>Puesto</small><b>${esc(S.puesto(e) || '—')}</b></div><div><small>Unidad organizacional</small><b>${esc(deptoTxt(S.B, l.departamento_id) || '—')}</b></div>${window.NOM.conArea(S.B) ? `<div><small>Área</small><b>${esc(window.NOM.areaTxt(window.NOM.areaDe(S.B, l)))}</b></div>` : ''}<div><small>Días laborados</small><b>${num(l.dias)}</b></div><div><small>Fecha de pago</small><b>${fmt.fechaDia(p.fecha_pago)}</b></div></div>
          <div class="cols"><table><thead><tr><th>Ingresos</th><th class="n">Q</th></tr></thead><tbody>${fila(l.detalle?.destajo ? 'Pago a destajo' : 'Salario ordinario', l.salario, `${num(l.dias)} días`)}${fila('Horas extra', l.monto_horas_extra, `${num(l.horas_extra)} h`)}${fila('Bonificación incentivo', l.bonificacion, 'Dto. 37-2001')}${ingF.map((x) => fila(x.nombre || x.concepto || 'Ingreso', x.monto)).join('')}${fila(ingF.length ? 'Otros ingresos' : 'Otros ingresos', ingOtros)}${fila('Prestaciones', l.prestaciones)}</tbody><tfoot><tr><td>Total devengado</td><td class="n">${fmt.monto(l.total_ingresos)}</td></tr></tfoot></table>
            <table><thead><tr><th>Descuentos</th><th class="n">Q</th></tr></thead><tbody>${fila('IGSS laboral', l.igss_laboral, `${cuotas(S).laboral} %`)}${fila('ISR asalariados', l.isr)}${fila('Préstamos y anticipos', l.prestamos)}${desF.map((x) => fila(x.nombre || x.concepto || 'Descuento', x.monto)).join('')}${fila('Otros descuentos', desOtros)}</tbody><tfoot><tr><td>Total descuentos</td><td class="n">${fmt.monto(l.total_descuentos)}</td></tr></tfoot></table></div>
          <div class="liq"><span>${esc(enLetras(l.liquido))}</span><b>Líquido a recibir Q ${fmt.monto(l.liquido)}</b></div>
          <p class="pie">${esc(e.forma_pago || '')}${e.cuenta_bancaria ? ` · ${esc(e.banco || '')} cuenta ${esc(e.cuenta_bancaria)}` : ''} · Recibí a mi entera satisfacción el pago de salario y prestaciones detallado en esta boleta.</p>
          <div class="firmas2"><div>Firma del empleado</div><div>Autorizado por</div></div></section>`;
      };
      const est = `<style>.bol{border:1px solid #7a8ba3;border-radius:6px;padding:8px 12px;margin:0 0 8px;break-inside:avoid;page-break-inside:avoid;font-size:10.5px;height:128mm;box-sizing:border-box;display:flex;flex-direction:column}
        .bol .cab{display:flex;justify-content:space-between;border-bottom:2px solid #1f3a5f;padding-bottom:4px;margin-bottom:6px}.bol .cab div{display:flex;flex-direction:column}.bol .cab .r{text-align:right}.bol .cab b{font-size:12.5px;color:#1f3a5f}.bol small{color:#555;font-size:9.5px}
        .dat{display:grid;grid-template-columns:repeat(4,1fr);gap:3px 10px;margin-bottom:6px}.dat div{display:flex;flex-direction:column}.dat b{font-size:10.5px}
        .cols{display:grid;grid-template-columns:1fr 1fr;gap:10px}.bol table{width:100%;border-collapse:collapse}.bol td,.bol th{border:0}.bol th{background:#1f3a5f;color:#fff;padding:3px 6px;text-align:left;font-size:10px}.bol td{border-bottom:1px solid #dde3ec;padding:2px 6px}.bol .n{text-align:right}.bol tfoot td{font-weight:bold;border-top:1.5px solid #1f3a5f;background:#eef2f8}
        .liq{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:6px;padding:5px 8px;background:#eaf0f7;border-radius:4px}.liq span{font-style:italic;font-size:9.5px}.liq b{font-size:13px;color:#1f3a5f;white-space:nowrap}
        .pie{font-size:9px;color:#444;margin:5px 0 0}.firmas2{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:auto;padding-top:22px}.firmas2 div{border-top:1px solid #333;text-align:center;padding-top:2px;font-size:9.5px}</style>`;
      imprimir(`Boletas de pago · planilla ${p.numero}`, `${est}${ls.map((l) => una(l, false)).join('')}`, { orgId: ctx.sel.org, locId: ctx.sel.loc, sinEncabezado: true });
    }
  });

  // ===================== 3. Planilla del IGSS =====================
  // Formato oficial del IGSS: «Manual de formato para la generación del archivo de planilla desde sistema propio»,
  // versión 2.2.0 (encabezado, [Centros], [TiposPlanilla], [Liquidaciones], [Empleados], [Suspendidos], [Licencias],
  // juramento y fin). Cada dato de texto va en MAYÚSCULAS y los atributos separados por «|».
  const IGSS_VERSION = '2.2.0';
  const IGSS_JURAMENTO = 'BAJO MI EXCLUSIVA Y ABSOLUTA RESPONSABILIDAD, DECLARO QUE LA INFORMACION QUE AQUI CONSIGNO ES FIEL Y EXACTA, QUE ESTA PLANILLA INCLUYE A TODOS LOS TRABAJADORES QUE ESTUVIERON A MI SERVICIO Y QUE SUS SALARIOS SON LOS EFECTIVAMENTE DEVENGADOS, DURANTE EL MES ARRIBA INDICADO';
  const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : '');
  // Texto del archivo: mayúsculas, sin tildes (conserva la Ñ) y sin el separador «|».
  const txt = (s) => String(s ?? '').toUpperCase().replace(/Ñ/g, '\u0001').normalize('NFD').replace(/\p{M}/gu, '').replace(/\u0001/g, 'Ñ').replace(/[|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  const monto2 = (n) => r2(num(n)).toFixed(2);
  // Nombres del afiliado: los de Datos Personas y, si faltan, partidos de los nombres y apellidos del empleado.
  function nombresIgss(e, per) {
    const p = per || {}, ns = String(e?.nombres || '').trim().split(/\s+/), as = String(e?.apellidos || '').trim().split(/\s+/);
    return { n1: p.primer_nombre || ns[0] || '', n2: p.primer_nombre ? p.segundo_nombre || '' : ns.slice(1).join(' '), a1: p.primer_apellido || as[0] || '', a2: p.primer_apellido ? p.segundo_apellido || '' : as.slice(1).join(' '), ac: p.apellido_casada || '' };
  }
  function datosIgss(f, S) {
    const par = S.B.par || {}, ini = inicio(f.anio, f.mes), fin = ultimo(f.anio, f.mes), dMes = Number(fin.slice(8, 10));
    const items = porEmpleado(S.filtrar(S.lineas)).filter((x) => x.afecto_igss || x.igss_laboral || x.igss_patronal);
    const filas = items.map((x) => {
      const e = S.emp(x.empleado_id), nm = nombresIgss(e, S.personas?.get(e?.persona_id)), pu = S.B.puestos.find((p) => p.id === e?.puesto_id);
      const jor = S.B.jornadas.find((j) => j.codigo === e?.jornada || j.nombre === e?.jornada);
      const dias = Math.min(dMes, Math.round(num(x.dias)) || dMes), tiempo = e?.igss_tiempo_contrato === 'TP' ? 'TP' : 'TC';
      return { x, e, ...nm, afil: String(e?.igss_afiliacion || '').replace(/\s+/g, ''), sueldo: r2(x.afecto_igss), alta: e?.fecha_ingreso >= ini && e?.fecha_ingreso <= fin ? e.fecha_ingreso : '',
        baja: e?.fecha_baja && e.fecha_baja >= ini && e.fecha_baja <= fin ? e.fecha_baja : '', centro: par.igss_centro_codigo || 1, nit: String(e?.nit || '').replace(/[^0-9Kk]/g, '').toUpperCase(),
        ocup: String(pu?.igss_ocupacion || '').trim(), cond: e?.igss_condicion === 'T' ? 'T' : 'P', tiempo, horas: tiempo === 'TP' ? Math.round(dias * num(jor?.horas_dia || 8)) : '', dias };
    });
    const clip = (s) => ({ desde: s.desde < ini ? ini : s.desde, hasta: s.hasta > fin ? fin : s.hasta });
    const enMes = (S.suspensiones || []).filter((s) => s.estado !== 'ANULADA' && s.desde <= fin && s.hasta >= ini && (!f.unidad || String(S.emp(s.empleado_id)?.departamento_id) === String(f.unidad)));
    const fila2 = (s) => { const e = S.emp(s.empleado_id); return { e, ...nombresIgss(e, S.personas?.get(e?.persona_id)), afil: String(e?.igss_afiliacion || '').replace(/\s+/g, ''), ...clip(s), tipo: s.tipo }; };
    const susp = enMes.filter((s) => ['ENFERMEDAD', 'MATERNIDAD', 'ACCIDENTE'].includes(s.tipo)).map(fila2);
    const lic = enMes.filter((s) => s.tipo === 'LICENCIA SIN GOCE').map(fila2);
    // Datos que faltan para presentar la planilla.
    const faltan = [];
    if (!par.igss_numero_patronal) faltan.push('el número patronal (Catálogos › Parámetros de nómina)');
    if (!par.igss_actividad) faltan.push('la actividad económica (Parámetros de nómina)');
    if (!par.igss_departamento || !par.igss_municipio) faltan.push('el departamento y municipio del centro de trabajo (Parámetros de nómina)');
    const sinAf = filas.filter((r) => !r.afil), sinOc = filas.filter((r) => !r.ocup);
    if (sinAf.length) faltan.push(`la afiliación IGSS de ${sinAf.map((r) => nombre(r.e)).join(', ')} (ficha del empleado)`);
    if (sinOc.length) faltan.push(`el código de ocupación del puesto de ${sinOc.length} empleado(s) (Catálogos › Puestos, columna «Ocupación IGSS»)`);
    // Planillas ordinarias repetidas del mismo período (se sumarían dos veces).
    const ords = S.sel.filter((p) => p.tipo === 'ORDINARIA'), qs = ords.map((p) => p.quincena || 0);
    const dup = qs.some((v, i) => qs.indexOf(v) !== i) || (qs.includes(0) && qs.some((v) => v > 0));
    return { par, ini, fin, filas, susp, lic, faltan, sinAf, sinOc, duplicadas: dup ? ords : [] };
  }
  function archivoIgss(ctx, f, S) {
    const d = datosIgss(f, S), par = d.par, loc = ctx.localidad(ctx.sel.loc) || {};
    if (!d.filas.length) return window.FIN.aviso('No hay afiliados en el mes para generar el archivo');
    if (d.faltan.length) return window.FIN.aviso(`Antes de generar el archivo completa: ${d.faltan.join('; ')}.`);
    const hoy = new Date(), dd = (n) => String(n).padStart(2, '0'), mm = dd(f.mes), liq = 1, tp = par.igss_tipo_planilla || 1;
    const L = [];
    L.push([IGSS_VERSION, dmy(hoy.toLocaleDateString('en-CA')), String(par.igss_numero_patronal).replace(/\D/g, ''), mm, f.anio, txt(loc.nombre_comercial || loc.razon_social), String(loc.nit || '').replace(/[^0-9Kk]/g, '').toUpperCase(), String(par.igss_correo || '').trim().toLowerCase(), f.pruebas ? 1 : 0].join('|'));
    L.push('[Centros]');
    L.push([par.igss_centro_codigo || 1, txt(par.igss_centro_nombre || loc.nombre_comercial), txt(par.igss_centro_direccion || loc.direccion), par.igss_centro_zona ?? '', txt(par.igss_centro_telefono), '', txt(par.igss_centro_contacto), String(par.igss_correo || '').toLowerCase(), par.igss_departamento, par.igss_municipio, txt(par.igss_actividad)].join('|'));
    L.push('[TiposPlanilla]');
    L.push([tp, txt(par.igss_tipo_planilla_nombre || 'PLANILLA ORDINARIA'), par.igss_tipo_afiliado || 'C', par.igss_periodo || 'M', par.igss_departamento, txt(par.igss_actividad), 'N', d.filas.some((r) => r.tiempo === 'TP') && d.filas.every((r) => r.tiempo === 'TP') ? 'TP' : 'TC'].join('|'));
    L.push('[Liquidaciones]');
    L.push([liq, tp, dmy(d.ini), dmy(d.fin), 'O', ''].join('|'));
    L.push('[Empleados]');
    d.filas.forEach((r) => L.push([liq, r.afil, txt(r.n1), txt(r.n2), txt(r.a1), txt(r.a2), txt(r.ac), monto2(r.sueldo), dmy(r.alta), dmy(r.baja), r.centro, r.nit, r.ocup, r.cond, '', 1, r.horas, r.tiempo, r.dias].join('|')));
    L.push('[Suspendidos]');
    d.susp.forEach((r) => L.push([liq, r.afil, txt(r.n1), txt(r.n2), txt(r.a1), txt(r.a2), txt(r.ac), dmy(r.desde), dmy(r.hasta)].join('|')));
    L.push('[Licencias]');
    d.lic.forEach((r) => L.push([liq, r.afil, txt(r.n1), txt(r.n2), txt(r.a1), txt(r.a2), txt(r.ac), dmy(r.desde), dmy(r.hasta)].join('|')));
    L.push('[Juramento]');
    L.push(IGSS_JURAMENTO);
    L.push('[Finplanilla]');
    // Archivo de texto ANSI (Windows-1252: la Ñ en un byte) con fin de línea Windows.
    const s = `${L.join('\r\n')}\r\n`, bytes = new Uint8Array([...s].map((c) => (c.charCodeAt(0) < 256 ? c.charCodeAt(0) : 63)));
    const nombreArch = `${String(par.igss_numero_patronal).replace(/\D/g, '')}-${f.anio}${mm}-${dd(hoy.getDate())}${dd(hoy.getMonth() + 1)}${hoy.getFullYear()}-${dd(hoy.getHours())}${dd(hoy.getMinutes())}.TXT`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'text/plain' })); a.download = nombreArch; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    window.FIN.aviso(`Archivo ${nombreArch} generado${f.pruebas ? ' (de pruebas)' : ''}: cárgalo en servicios.igssgt.org › Patronos › Planilla electrónica › Carga de planilla`);
  }
  const IGSS = {
    id: 'planilla_igss', titulo: 'Planilla del IGSS', icono: 'ti-shield-heart',
    params: ['mes', 'unidad', 'agrupar', 'orden'], ordenMonto: 'Sueldo devengado (mayor a menor)',
    extra: (f) => `<label class="pc-check" title="Marca el archivo como de pruebas (código 1) para validarlo en el IGSS sin presentarlo"><input type="checkbox" name="pruebas" ${f.pruebas ? 'checked' : ''}> Archivo de pruebas</label>
      <button type="button" class="boton secundario-sm" data-rep="igss-txt"><i class="ti ti-file-text" aria-hidden="true"></i> Archivo IGSS (.TXT)</button>`,
    elegir(f, S) { S.sel = S.plas.filter((p) => p.mes === f.mes); },
    async cargar(ctx, f, S) {
      const ids = [...new Set(S.B.empleados.map((e) => e.persona_id).filter(Boolean))];
      const [pe, su] = await Promise.all([
        ids.length ? ctx.sb.from('personas').select('id, primer_nombre, segundo_nombre, primer_apellido, segundo_apellido, apellido_casada').in('id', ids) : { data: [] },
        ctx.sb.from('nom_suspensiones').select('*').eq('localidad_id', ctx.sel.loc).lte('desde', ultimo(f.anio, f.mes)).gte('hasta', inicio(f.anio, f.mes))
      ]);
      S.personas = new Map((pe.error ? [] : pe.data || []).map((p) => [p.id, p]));
      S.suspensiones = su.error ? [] : su.data || [];
    },
    accion(a, ctx, f, S) { if (a === 'igss-txt') archivoIgss(ctx, f, S); },
    construir(ctx, f, S) {
      const C = cuotas(S), d = datosIgss(f, S);
      const porId = new Map(d.filas.map((r) => [r.x.empleado_id, r]));
      const items = ordenar(f, S, d.filas.map((r) => r.x), (x) => x.afecto_igss);
      const vals = (x, etq) => {
        const r = etq != null ? null : porId.get(x.empleado_id), pt = partirPatronal(num(x.igss_patronal), C);
        return [etq ?? (r.afil || 'SIN AFILIACIÓN'), r ? r.n1 : '', r ? r.n2 : '', r ? r.a1 : '', r ? r.a2 : '', r ? r.ac : '', r2(x.afecto_igss), r && r.alta ? fmt.fechaDia(r.alta) : '', r && r.baja ? fmt.fechaDia(r.baja) : '',
          r ? r.nit : '', r ? r.ocup || 'FALTA' : '', r ? `${r.cond} · ${r.tiempo}` : '', r ? r.dias : r2(x.dias), r2(x.igss_laboral), r2(pt.igss), r2(pt.intecap), r2(pt.irtra), r2(num(x.igss_laboral) + num(x.igss_patronal))];
      };
      const suma = (xs) => ({ dias: sum(xs.map((x) => porId.get(x.empleado_id)?.dias || 0)), afecto_igss: sum(xs.map((x) => x.afecto_igss)), igss_laboral: sum(xs.map((x) => x.igss_laboral)), igss_patronal: sum(xs.map((x) => x.igss_patronal)) });
      // Cada cuota con su base y su porcentaje, y las planillas de donde sale el sueldo devengado.
      const mesTxt = `${MES[f.mes - 1]} ${f.anio}`, pctDe = (v, b) => (num(b) ? `${r2(v / b * 100)} %` : '');
      const detCuotas = (x) => () => {
        const p = partirPatronal(num(x.igss_patronal), C), b = x.afecto_igss;
        return { titulo: 'Cuotas del IGSS', sub: `${nombre(S.emp(x.empleado_id))} · ${mesTxt}`, secciones: [detLista('Cuotas', [['Cuota laboral', num(x.igss_laboral)], ['Patronal IGSS', p.igss], ['INTECAP', p.intecap], ['IRTRA', p.irtra]].filter(([, v]) => v), [['Concepto', 'texto', (y) => y[0]], ['Base', 'monto', () => b, false], ['Porcentaje', 'numero', (y) => pctDe(y[1], b)], ['Cuota', 'monto', (y) => y[1]]])(),
          detLista('Sueldo devengado por planilla', x.ls, [['Planilla', 'texto', (l) => planTxt(l.p)], ['Días', 'numero', (l) => num(l.dias)], ['Sueldo devengado', 'monto', afectoIgss]], { det: (l) => detLinea(S.B, l, l.p, partirDet(S)) })()] };
      };
      const dIgss = (t, xs) => detEmpleados(S.B, t, xs, [dm('Sueldo devengado', 'afecto_igss'), dm('Cuota laboral', 'igss_laboral'), dm('Cuota patronal', 'igss_patronal'), ['Total cuotas', 'monto', (x) => num(x.igss_laboral) + num(x.igss_patronal)]], { sub: mesTxt, det: detCuotas });
      const filas = agrupado(f, S, items, { fila: (x) => { const r = porId.get(x.empleado_id); return { valores: vals(x), resaltar: !r.afil || !r.ocup, det: detCuotas(x) }; }, totales: (xs, etq) => vals(suma(xs), etq), det: dIgss });
      const dMes = dIgss('Afiliados reportados', items), falta = [...d.sinAf.map((r) => ({ empleado_id: r.x.empleado_id, t: 'Afiliación IGSS' })), ...d.sinOc.map((r) => ({ empleado_id: r.x.empleado_id, t: 'Código de ocupación del puesto' }))];
      const T = suma(items), pt = partirPatronal(T.igss_patronal, C);
      const venc = new Date(f.anio, f.mes, 20).toLocaleDateString('en-CA');
      const avisos = [];
      if (d.duplicadas.length) avisos.push(`Hay ${d.duplicadas.length} planillas ordinarias del mismo período (${d.duplicadas.map((p) => `No. ${p.numero}${p.quincena ? ` Q${p.quincena}` : ''}`).join(', ')}): el salario se suma; si una está repetida, anúlala en Procesos › Planillas. Los días se limitan a los del mes.`);
      if (d.faltan.length) avisos.push(`Para generar el archivo del IGSS falta: ${d.faltan.join('; ')}.`);
      return {
        titulo: 'Planilla de seguridad social (IGSS)',
        parametros: S.params([`Mes: ${MES[f.mes - 1]} ${f.anio}`, `Número patronal: ${d.par.igss_numero_patronal || 'SIN REGISTRAR'}`, `Liquidación: del ${fmt.fechaDia(d.ini)} al ${fmt.fechaDia(d.fin)} · original`]),
        base: 'Decreto 295 Ley Orgánica del IGSS · Formato de planilla electrónica IGSS 2.2.0',
        kpis: [['Afiliados reportados', items.length, '', dMes], ['Sueldos devengados', q(T.afecto_igss), '', dMes], [`Cuota laboral ${C.laboral} %`, q(T.igss_laboral), '', dMes], [`Cuota patronal ${r2(C.total)} %`, q(T.igss_patronal), '', detPartes('Cuota patronal', [['IGSS', `${C.igss} %`, pt.igss, dMes], ['INTECAP', `${C.intecap} %`, pt.intecap, dMes], ['IRTRA', `${C.irtra} %`, pt.irtra, dMes]], { sub: mesTxt })],
          ['Total a pagar', q(T.igss_laboral + T.igss_patronal), 'ec-fin', dMes], ['Datos incompletos', d.sinAf.length + d.sinOc.length, d.sinAf.length + d.sinOc.length ? 'pc-rojo' : '', falta.length ? detEmpleados(S.B, 'Datos incompletos', falta, [['Dato que falta', 'texto', (x) => x.t]]) : null]],
        aviso: avisos.join(' '),
        columnas: [col('Afiliación', 'texto', 11), col('Primer nombre', 'texto', 11), col('Segundo nombre', 'texto', 11), col('Primer apellido', 'texto', 11), col('Segundo apellido', 'texto', 11), col('Apellido casada', 'texto', 9), col('Sueldo devengado', 'monto', 12), col('Fecha alta', 'texto', 9), col('Fecha baja', 'texto', 9),
          col('NIT', 'texto', 10), col('Ocupación', 'texto', 8), col('Cond. · contrato', 'texto', 8), col('Días', 'numero', 5), col('Cuota laboral', 'monto', 10), col('Patronal IGSS', 'monto', 10), col('INTECAP', 'monto', 9), col('IRTRA', 'monto', 9), col('Total cuotas', 'monto', 11)],
        filas, vacio: 'No hay planillas en el mes con esos parámetros.', firmas: ['Elaboró', 'Patrono o representante legal'],
        notas: items.length ? [
          `Liquidación del mes: sueldos devengados Q ${fmt.monto(T.afecto_igss)} · cuota laboral ${C.laboral} % Q ${fmt.monto(T.igss_laboral)} · patronal IGSS ${C.igss} % Q ${fmt.monto(pt.igss)} · INTECAP ${C.intecap} % Q ${fmt.monto(pt.intecap)} · IRTRA ${C.irtra} % Q ${fmt.monto(pt.irtra)} · total a pagar Q ${fmt.monto(T.igss_laboral + T.igss_patronal)}.`,
          `Suspendidos en el mes (IGSS): ${d.susp.length ? d.susp.map((r) => `${nombre(r.e)} del ${fmt.fechaDia(r.desde)} al ${fmt.fechaDia(r.hasta)} (${r.tipo.toLowerCase()})`).join('; ') : 'ninguno'}. Licencias sin goce: ${d.lic.length ? d.lic.map((r) => `${nombre(r.e)} del ${fmt.fechaDia(r.desde)} al ${fmt.fechaDia(r.hasta)}`).join('; ') : 'ninguna'}.`,
          `Planillas del mes incluidas: ${S.sel.map((p) => `${p.numero} (${p.tipo}${p.quincena ? ` Q${p.quincena}` : ''})`).join(', ')}. Fecha límite de pago sin recargo: ${fmt.fechaDia(venc)} (día 20 del mes siguiente).`,
          'Cond. · contrato: P permanente / T temporal · TC tiempo completo / TP tiempo parcial. Fecha alta o baja solo si ocurrió en el mes. El botón «Archivo IGSS (.TXT)» genera la planilla electrónica con el formato 2.2.0 para cargarla en servicios.igssgt.org.'] : [],
        graficas: items.length ? [G().barras('Cuotas por unidad organizacional (Q)', [...new Set(items.map((x) => x.departamento_id || 0))].map((dp) => { const v = sum(items.filter((x) => (x.departamento_id || 0) === dp).map((x) => num(x.igss_laboral) + num(x.igss_patronal))); return { etiqueta: deptoTxt(S.B, dp) || 'Sin unidad', valor: v, texto: q(v) }; }).sort((a, b) => b.valor - a.valor))] : []
      };
    }
  };
  window.PANTALLAS['nom-planilla-igss'] = (cont) => reporte(cont, IGSS);

  // Ventana con los documentos físicos de las retenciones: de un empleado o de toda la empresa (empId nulo).
  const ordenDocs = (x, y) => (x.mes || 0) - (y.mes || 0) || x.id - y.id;
  function documentosIsr(ctx, f, S, empId) {
    const RD = N.respaldo, e0 = empId ? S.emp(empId) : null;
    if (S.docsError) return window.FIN.aviso(RD.err(S.docsError));
    const m = document.createElement('div'); m.className = 'sl-modal';
    const deQuien = (d) => (d.empleado_id ? nombre(S.emp(d.empleado_id)) : 'Toda la empresa');
    function pintar() {
      const ls = S.docs.filter((d) => !empId || d.empleado_id === empId);
      m.innerHTML = `<div class="sl-modal-c sl-det rd-modal" role="dialog" aria-modal="true" aria-label="Documentos de las retenciones de ISR">
        <header><div><small>Retenciones de ISR · ${f.anio}</small><h3>${esc(e0 ? `Documentos de ${nombre(e0)}` : 'Documentos de las retenciones')}</h3></div><div class="sl-det-acc rd-cerrar"><button type="button" class="boton secundario-sm" data-cerrar>Cerrar</button></div></header>
        ${ctx.admin ? `<form class="rd-form">${e0 ? '' : campo('De quién', `<select name="emp"><option value="">Toda la empresa</option>${S.B.empleados.map((e) => `<option value="${e.id}">${e.codigo} · ${esc(nombre(e))}</option>`).join('')}</select>`)}
          ${campo('Período', `<select name="mes"><option value="">Todo el año ${f.anio}</option>${opt(MES.map((x, i) => [i + 1, `${x} ${f.anio}`]), '')}</select>`)}${campo('Descripción', '<input name="desc" maxlength="150" placeholder="Constancia, declaración, recibo de pago…">', 'rd-desc')}
          <div class="campo"><span>Documento *</span>${RD.elegir('Elegir PDF o imagen')}</div><button type="submit" class="boton primario-sm"><i class="ti ti-upload" aria-hidden="true"></i> Adjuntar</button></form>` : ''}
        <div class="sl-det-t" tabindex="0"><table><thead><tr><th>Período</th>${e0 ? '' : '<th>De quién</th>'}<th>Descripción</th><th>Archivo</th><th>Cargado</th><th></th></tr></thead><tbody>${ls.map((d) => `<tr><td>${d.mes ? `${MES[d.mes - 1]} ${d.anio}` : `Todo el año ${d.anio}`}</td>${e0 ? '' : `<td title="${esc(deQuien(d))}">${esc(deQuien(d))}</td>`}<td title="${esc(d.descripcion || '')}">${esc(d.descripcion || '')}</td><td><button type="button" class="rd-ver" data-ver="${d.id}" title="Ver ${esc(d.documento_nombre)}"><i class="ti ti-file-check" aria-hidden="true"></i><span>${esc(d.documento_nombre)}</span></button></td><td>${d.creado_en ? esc(new Date(d.creado_en).toLocaleDateString('es-GT', { timeZone: 'America/Guatemala' })) : ''} ${esc(d.creado_por_nombre || '')}</td><td>${ctx.admin ? `<button type="button" class="icono-boton rp-peligro" data-quitar="${d.id}" title="Quitar el documento" aria-label="Quitar el documento"><i class="ti ti-trash" aria-hidden="true"></i></button>` : ''}</td></tr>`).join('') || `<tr><td colspan="6" class="tk-vacio">Sin documentos adjuntos en ${f.anio}.</td></tr>`}</tbody></table></div></div>`;
    }
    const cerrar = () => { m.remove(); document.removeEventListener('keydown', tecla); }, tecla = (e) => { if (e.key === 'Escape') cerrar(); };
    m.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const fm = ev.target, a = fm.querySelector('[data-rd]').files?.[0]; if (!a) return window.FIN.aviso('Elige el documento que quieres adjuntar');
      const b = fm.querySelector('[type=submit]'); b.disabled = true;
      const emp = empId || Number(fm.elements.emp?.value) || null, mes = Number(fm.elements.mes.value) || null;
      let ruta = null;
      try {
        ruta = await RD.subir(ctx.sel.org, ctx.sel.loc, `retenciones-isr/${f.anio}-${mes || 'anual'}-${emp || 'empresa'}`, a);
        const r = await ctx.sb.from('nom_retenciones_documentos').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, empleado_id: emp, anio: f.anio, mes, descripcion: fm.elements.desc.value.trim().toUpperCase() || null, documento_ruta: ruta, documento_nombre: a.name.slice(0, 200) }).select('*').single();
        if (r.error) throw r.error;
        S.docs = [...S.docs.filter((x) => x.id !== r.data.id), r.data].sort(ordenDocs);
      } catch (x) { if (ruta) await RD.borrar(ruta); b.disabled = false; return window.FIN.aviso(RD.err(x)); }
      window.FIN.aviso('Documento adjuntado'); pintar(); S.repintar();
    });
    m.addEventListener('click', async (ev) => {
      if (ev.target === m || ev.target.closest('[data-cerrar]')) return cerrar();
      const v = ev.target.closest('[data-ver]'); if (v) return RD.ver(S.docs.find((d) => d.id === Number(v.dataset.ver)).documento_ruta);
      const qd = ev.target.closest('[data-quitar]'); if (!qd) return;
      const d = S.docs.find((x) => x.id === Number(qd.dataset.quitar)); if (!d || !confirm(`¿Quitar «${d.documento_nombre}»? El archivo se borra y no se puede deshacer.`)) return;
      const r = await ctx.sb.from('nom_retenciones_documentos').delete().eq('id', d.id); if (r.error) return window.FIN.aviso(RD.err(r.error));
      await RD.borrar(d.documento_ruta); S.docs = S.docs.filter((x) => x.id !== d.id); window.FIN.aviso('Documento quitado'); pintar(); S.repintar();
    });
    document.addEventListener('keydown', tecla); pintar(); document.body.appendChild(m); m.querySelector('select, [data-cerrar]').focus();
  }

  // ===================== 4. Retenciones de ISR =====================
  const ISR = {
    id: 'retenciones_isr', titulo: 'Retenciones de ISR', icono: 'ti-receipt-tax', f: { desde: 1, hasta: 12, agrupar: 'NINGUNO' },
    params: ['rango', 'unidad', 'empleado', 'agrupar', 'orden'], ordenMonto: 'ISR retenido (mayor a menor)',
    extra: (f, S) => `<label class="pc-check"><input type="checkbox" name="todos" ${f.todos ? 'checked' : ''}> Incluir sin retención</label><button type="button" class="boton secundario-sm rd-todos" data-rep="docs" title="Documentos físicos de las retenciones del año"><i class="ti ti-paperclip" aria-hidden="true"></i> Documentos${S.docs?.length ? ` (${S.docs.length})` : ''}</button>`,
    elegir(f, S) { S.sel = S.plas.filter((p) => p.mes >= f.desde && p.mes <= f.hasta); },
    // Documentos físicos de las retenciones (script 603). Sin el script, el reporte sigue funcionando.
    async cargar(ctx, f, S) {
      const r = await ctx.sb.from('nom_retenciones_documentos').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio).order('id');
      S.docs = r.error ? [] : (r.data || []).sort(ordenDocs); S.docsError = r.error || null;
    },
    accion(a, ctx, f, S) { documentosIsr(ctx, f, S, a.startsWith('docs:') ? Number(a.slice(5)) : null); },
    // La columna «Doc.» lleva el botón de cada empleado; en el PDF y el Excel va la cantidad.
    tras(ctx) {
      ctx.pDet.querySelectorAll('tr[data-emp-doc]').forEach((tr) => { const c = tr.lastElementChild, n = c.textContent; c.innerHTML = `<button type="button" class="rd-n${n ? ' con' : ''}" data-rep="docs:${tr.dataset.empDoc}" title="Documentos de la retención"><i class="ti ti-paperclip" aria-hidden="true"></i>${n || (ctx.admin ? '+' : '0')}</button>`; });
    },
    construir(ctx, f, S) {
      const docs = (id) => { const n = (S.docs || []).filter((d) => d.empleado_id === id).length; return n ? String(n) : ''; };
      const meses = Array.from({ length: f.hasta - f.desde + 1 }, (_, i) => f.desde + i);
      const items = ordenar(f, S, porEmpleado(S.filtrar(S.lineas)).filter((x) => f.todos || x.isr), (x) => x.isr);
      const porMes = (x, m) => sum(x.ls.filter((l) => l.p.mes === m).map((l) => l.isr));
      const vals = (xs, etq, e, x) => [etq ?? (e?.nit || 'CF'), etq != null ? '' : nombre(e), etq != null ? '' : e?.dpi || '', r2(sum(xs.map((y) => y.afecto_isr))), r2(sum(xs.map((y) => y.igss_laboral))), ...meses.map((m) => r2(sum(xs.map((y) => porMes(y, m))))), r2(sum(xs.map((y) => y.isr))), x ? docs(x.empleado_id) : ''];
      const cIsr = [['Renta afecta', 'monto', afectoIsr], dm('IGSS laboral', 'igss_laboral'), dm('ISR retenido', 'isr')];
      const det = (x) => detLista(nombre(S.emp(x.empleado_id)), x.ls, [['Planilla', 'texto', (l) => planTxt(l.p)], ...cIsr], { sub: rango(f), det: (l) => detLinea(S.B, l, l.p, partirDet(S)) });
      const dIsr = (t, xs) => detEmpleados(S.B, t, xs, [dm('Renta afecta', 'afecto_isr'), ...cIsr.slice(1)], { sub: rango(f), det });
      const filas = agrupado(f, S, items, { fila: (x) => ({ valores: vals([x], null, S.emp(x.empleado_id), x), attr: `data-emp-doc="${x.empleado_id}"`, det: det(x) }), totales: (xs, etq) => vals(xs, etq), det: dIsr });
      const tot = sum(items.map((x) => x.isr)), conRet = items.filter((x) => x.isr).length;
      const dMeses = detLista('ISR retenido por mes', meses, [['Mes', 'texto', (m) => `${MES[m - 1]} ${f.anio}`], ['ISR retenido', 'monto', (m) => sum(items.map((x) => porMes(x, m)))]], { sub: rango(f), nota: `Promedio mensual: total ÷ ${meses.length} mes(es) = ${q(tot / meses.length)}`, det: (m) => detEmpleados(S.B, `${MES[m - 1]} ${f.anio}`, items.filter((x) => porMes(x, m)), [['ISR retenido', 'monto', (x) => porMes(x, m)]], { det }) });
      return {
        titulo: 'Retenciones de ISR a asalariados', parametros: S.params([`Período: ${rango(f)}`]),
        base: 'Decreto 10-2012 Ley de Actualización Tributaria, arts. 68 a 79 (rentas del trabajo)',
        kpis: [['Asalariados', items.length, '', dIsr('Asalariados', items)], ['Con retención', conRet, '', dIsr('Con retención', items.filter((x) => x.isr))], ['Renta afecta', q(sum(items.map((x) => x.afecto_isr))), '', dIsr('Renta afecta', items)], ['ISR retenido', q(tot), 'ec-fin', dIsr('ISR retenido', items)], ['Promedio mensual', q(tot / meses.length), '', dMeses]],
        columnas: [col('NIT', 'texto', 12), col('Empleado', 'texto', 30), col('DPI', 'texto', 15), col('Renta afecta', 'monto', 13), col('IGSS laboral', 'monto', 11), ...meses.map((m) => col(M3[m - 1], 'monto', 9)), col('Total retenido', 'monto', 13), col('Doc.', 'texto', 6)],
        filas, vacio: 'No hay retenciones de ISR en el período.', firmas: ['Elaboró', 'Contador', 'Representante legal'],
        notas: items.length ? ['El ISR retenido se entera a la SAT dentro de los primeros 10 días hábiles del mes siguiente (formulario SAT-1331).', 'Al finalizar el año o al retirarse el empleado, extiende la constancia de retención (Nóminas, Planillas y RRHH › Reportes y gráficas › Personal › Constancias).'] : [],
        graficas: items.length ? [G().columnas('ISR retenido por mes (Q)', meses.map((m) => M3[m - 1]), [{ nombre: 'ISR', color: G().COLORES.AZUL, valores: meses.map((m) => sum(items.map((x) => porMes(x, m)))) }])] : []
      };
    }
  };
  window.PANTALLAS['nom-retenciones-isr'] = (cont) => reporte(cont, ISR);

  // Imprime el reporte de un mes sin salir de la pantalla que lo pide (Detalle de salarios). `pla` es la nómina elegida:
  // si solo está calculada, el reporte sale preliminar con todas las planillas no anuladas del mes.
  N.imprimirMes = async function (cual, ctx, B, pla) {
    const D = { igss: IGSS, isr: ISR }[cual], { sb } = ctx;
    const f = { anio: pla.anio, mes: pla.mes, unidad: '', empleado: '', orden: 'CODIGO', agrupar: 'UNIDAD', graficas: false, ...(D.f || {}), desde: pla.mes, hasta: pla.mes, estado: ESTADOS.AP.includes(pla.estado) ? 'AP' : 'TODAS' };
    const S = { B, plas: [], sel: [], lineas: [], cuota: null };
    S.emp = (i) => B.empleados.find((e) => e.id === i);
    S.params = (extra = []) => [`Empresa: ${empresaDe(ctx)}`, ...extra, ESTADO_TXT[f.estado]];
    S.filtrar = (ls) => ls;
    const cu = await sb.from('nom_cuotas_igss').select('*').eq('tipo_patrono', 'GENERAL').eq('activo', true).lte('vigente_desde', ultimo(f.anio, f.mes)).order('vigente_desde', { ascending: false }).limit(1);
    S.cuota = cu.error ? null : cu.data?.[0] || null;
    const qp = sb.from('nom_planillas').select('*').eq('localidad_id', ctx.sel.loc).eq('anio', f.anio);
    const r = await (ESTADOS[f.estado] ? qp.in('estado', ESTADOS[f.estado]) : qp.neq('estado', 'ANULADA')).order('mes').order('quincena').order('numero');
    if (r.error) throw r.error;
    S.plas = r.data || []; D.elegir(f, S);
    if (S.sel.length) {
      S.lineas = await leerTodo(() => sb.from('nom_planilla_lineas').select('*').in('planilla_id', S.sel.map((p) => p.id)).order('id'));
      const pm = new Map(S.sel.map((p) => [p.id, p])); S.lineas.forEach((l) => { l.p = pm.get(l.planilla_id); });
    }
    if (D.cargar) await D.cargar(ctx, f, S);
    const c = D.construir(ctx, f, S);
    if (!c.filas.length) return window.FIN.aviso(c.vacio);
    exportar(conNotas({ orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: D.titulo.slice(0, 30), archivo: `${D.id}_${f.anio}_${String(f.mes).padStart(2, '0')}`, ...c }), 'PDF', false);
  };

  // ===================== 5. Libro de salarios =====================
  window.PANTALLAS['nom-libro-salarios'] = (cont) => reporte(cont, {
    id: 'libro_salarios', titulo: 'Libro de salarios', icono: 'ti-book', f: { desde: 1, hasta: 12, graficas: false },
    params: ['rango', 'unidad', 'empleado', 'orden'],
    elegir(f, S) { S.sel = S.plas.filter((p) => p.mes >= f.desde && p.mes <= f.hasta); },
    construir(ctx, f, S) {
      const B = S.B, al = ultimo(f.anio, f.hasta);
      const items = ordenar(f, S, porEmpleado(S.filtrar(S.lineas)), (x) => x.total_ingresos);
      const hDia = (e) => num((B.jornadas || []).find((j) => j.codigo === e?.jornada)?.horas_dia) || ({ DIURNA: 8, MIXTA: 7, NOCTURNA: 6 }[e?.jornada]) || 8;
      const vals = (ls, etq, e) => {
        const g = (k) => sum(ls.map((l) => l[k]));
        const sep = (t) => sum(ls.filter((l) => l.p.tipo === t).map((l) => num(l.prestaciones) + (t === 'ORDINARIA' ? 0 : num(l.salario))));
        const ord = sum(ls.filter((l) => l.p.tipo === 'ORDINARIA').map((l) => l.salario)), vac = sum(ls.map((l) => num(l.detalle?.vacaciones)));
        const otrosDesc = g('isr') + g('prestamos') + g('otros_descuentos');
        return [etq, g('dias'), r2(g('dias') * (e ? hDia(e) : 8)), r2(g('horas_extra')), r2(ord), r2(g('monto_horas_extra')), r2(vac), r2(ord + g('monto_horas_extra') + vac), r2(g('igss_laboral')), r2(otrosDesc), r2(g('igss_laboral') + otrosDesc), r2(g('bonificacion')), r2(sep('AGUINALDO')), r2(sep('BONO 14')), r2(sep('LIQUIDACIÓN')), r2(g('otros_ingresos')), r2(g('liquido'))];
      };
      const filas = [];
      items.forEach((x, i) => {
        const e = S.emp(x.empleado_id) || {};
        filas.push({ valores: [`${i + 1}. ${e.codigo ?? ''} · ${nombre(e)} · ${edad(e.fecha_nacimiento, al) !== '' ? `${edad(e.fecha_nacimiento, al)} años · ` : ''}${e.genero === 'F' ? 'Femenino' : e.genero === 'M' ? 'Masculino' : 'Sexo —'} · ${e.nacionalidad || 'GUATEMALTECA'} · DPI ${e.dpi || '—'} · IGSS ${e.igss_afiliacion || '—'} · ${S.puesto(e) || 'Ocupación —'} · ingreso ${fmt.fechaDia(e.fecha_ingreso)}${e.fecha_baja ? ` · egreso ${fmt.fechaDia(e.fecha_baja)}` : ''}`], tipo: 'grupo', combinar: true });
        const porMes = new Map(); x.ls.forEach((l) => { const k = `${l.p.mes}|${l.p.quincena}|${l.p.tipo}`; if (!porMes.has(k)) porMes.set(k, []); porMes.get(k).push(l); });
        [...porMes.entries()].sort((a, b) => a[1][0].p.mes - b[1][0].p.mes || a[1][0].p.quincena - b[1][0].p.quincena).forEach(([, ls]) => { const p = ls[0].p; filas.push({ valores: vals(ls, `${M3[p.mes - 1]} ${p.anio}${p.quincena ? ` Q${p.quincena}` : ''}${p.tipo !== 'ORDINARIA' ? ` · ${p.tipo}` : ''}`, e), det: detEmpleado(B, ls, partirDet(S)) }); });
        filas.push({ valores: vals(x.ls, 'Total del período', e), tipo: 'subtotal', det: detEmp(S, x) });
      });
      const op = { sub: rango(f), det: (x) => detEmp(S, x) }, D = detsPlanilla(B, items, op.sub, op.det);
      if (items.length) filas.push({ valores: vals(items.flatMap((x) => x.ls), `Total general (${items.length} trabajador${items.length === 1 ? "" : "es"})`), tipo: 'total', det: D.emp });
      return {
        titulo: 'Libro de salarios', parametros: S.params([`Período: ${rango(f)}`, 'Autorizado por la Dirección General de Trabajo']),
        base: 'Código de Trabajo, art. 102 · Acuerdo Gubernativo 137-2004 (libro de salarios)',
        kpis: [['Trabajadores', items.length, '', D.emp], ['Salario devengado', q(sum(items.map((x) => num(x.salario) + num(x.monto_horas_extra)))), '', detEmpleados(B, 'Salario devengado', items, [dm('Salario ordinario', 'salario'), dm('Horas extra', 'monto_horas_extra'), ['Total', 'monto', (x) => num(x.salario) + num(x.monto_horas_extra)]], op)], ['Bonificación incentivo', q(sum(items.map((x) => x.bonificacion))), '', detEmpleados(B, 'Bonificación incentivo', items.filter((x) => x.bonificacion), [dm('Bonificación', 'bonificacion')], op)], ['Deducciones', q(sum(items.map((x) => x.total_descuentos))), 'pc-rojo', D.des], ['Líquido pagado', q(sum(items.map((x) => x.liquido))), 'ec-fin', D.liq]],
        columnas: [col('Período de trabajo', 'texto', 20), col('Días trab.', 'numero', 7), col('Horas ord.', 'numero', 7), col('Horas extra', 'numero', 7), col('Salario ordinario', 'monto', 12), col('Salario extraord.', 'monto', 11), col('Vacaciones', 'monto', 10), col('Salario total', 'monto', 12), col('IGSS', 'monto', 10), col('Otras deducc.', 'monto', 11), col('Total deducc.', 'monto', 11), col('Bonif. Dto. 37-2001', 'monto', 11), col('Aguinaldo', 'monto', 10), col('Bono 14', 'monto', 10), col('Indemniz. y otras', 'monto', 11), col('Otros ingresos', 'monto', 10), col('Líquido recibido', 'monto', 12)],
        filas, vacio: 'No hay planillas en el período con esos parámetros.', firmas: ['Patrono o representante legal', 'Contador'],
        notas: items.length ? ['Horas ordinarias = días trabajados × horas de la jornada del trabajador. Séptimos y asuetos incluidos en el salario ordinario mensual.', 'Otras deducciones: ISR, préstamos, embargos y demás descuentos autorizados (Código de Trabajo, art. 99).'] : []
      };
    }
  });

  // ===================== 6. Costo de personal =====================
  window.PANTALLAS['nom-costo-personal'] = (cont) => reporte(cont, {
    id: 'costo_personal', titulo: 'Costo de personal', icono: 'ti-chart-bar', f: { desde: 1, hasta: hoy.getMonth() + 1, prov: true },
    params: ['rango', 'unidad', 'agrupar', 'orden'], ordenMonto: 'Costo total (mayor a menor)',
    agrupaciones: [['UNIDAD', 'Unidad organizacional'], ['CLASE', 'Clasificación'], ['AREA', 'Área de la nómina'], ['PUESTO', 'Puesto'], ['EMPLEADO', 'Empleado'], ['MES', 'Mes']],
    extra: (f) => `<label class="pc-check"><input type="checkbox" name="prov" ${f.prov ? 'checked' : ''}> Incluir provisión de prestaciones</label>`,
    elegir(f, S) { S.sel = S.plas.filter((p) => p.mes >= f.desde && p.mes <= f.hasta); },
    construir(ctx, f, S) {
      const B = S.B, par = B.par || {};
      const pp = ['indemnizacion', 'aguinaldo', 'bono14', 'vacaciones'].reduce((t, k) => t + num(par[`prov_pct_${k}`] ?? { indemnizacion: 9.72, aguinaldo: 8.33, bono14: 8.33, vacaciones: 4.17 }[k]), 0);
      const ls = S.filtrar(S.lineas).filter((l) => l.p.tipo === 'ORDINARIA' || !f.prov);
      const clave = { UNIDAD: (l) => `U${l.departamento_id || 0}`, CLASE: (l) => `C${window.NOM.claseDe(B, l)}`, AREA: (l) => `R${Math.max(0, window.NOM.AREAS.findIndex(([a]) => a === window.NOM.areaDe(B, l)))}`, PUESTO: (l) => `P${S.emp(l.empleado_id)?.puesto_id || 0}`, EMPLEADO: (l) => `E${l.empleado_id}`, MES: (l) => `M${String(l.p.mes).padStart(2, '0')}` }[f.agrupar] || ((l) => `U${l.departamento_id || 0}`);
      const etq = (k) => { const t = k[0], v = Number(k.slice(1)); return t === 'C' ? window.NOM.claseTxt(B, v, 'SIN CLASIFICAR') : t === 'R' ? window.NOM.AREAS[v][1] : t === 'U' ? deptoTxt(B, v) || 'SIN UNIDAD' : t === 'P' ? B.puestos.find((p) => p.id === v)?.nombre || 'SIN PUESTO' : t === 'E' ? `${S.emp(v)?.codigo ?? ''} · ${nombre(S.emp(v))}` : MES[v - 1]; };
      const g = new Map(); ls.forEach((l) => { const k = clave(l); if (!g.has(k)) g.set(k, []); g.get(k).push(l); });
      const calc = (xs) => { const s = (k) => sum(xs.map((l) => l[k])); const ord = s('salario') + s('otros_ingresos'); const prov = f.prov ? (s('salario') + s('monto_horas_extra')) * pp / 100 : 0;
        return { n: new Set(xs.map((l) => l.empleado_id)).size, ord, ext: s('monto_horas_extra'), bon: s('bonificacion'), pre: f.prov ? 0 : s('prestaciones'), pat: s('igss_patronal'), prov, tot: ord + s('monto_horas_extra') + s('bonificacion') + (f.prov ? 0 : s('prestaciones')) + s('igss_patronal') + prov }; };
      const T = calc(ls), meses = f.hasta - f.desde + 1;
      let grupos = [...g.entries()].map(([k, xs]) => ({ k, c: calc(xs) }));
      grupos = f.agrupar === 'MES' ? grupos.sort((a, b) => a.k.localeCompare(b.k)) : f.orden === 'MONTO' ? grupos.sort((a, b) => b.c.tot - a.c.tot) : grupos.sort((a, b) => etq(a.k).localeCompare(etq(b.k)));
      const vals = (t, c) => [t, c.n, r2(c.ord), r2(c.ext), r2(c.bon), r2(c.pre), r2(c.pat), r2(c.prov), r2(c.tot), T.tot ? c.tot / T.tot : 0, r2(c.n ? c.tot / c.n / (f.agrupar === 'MES' ? 1 : meses) : 0)];
      const porM = Array.from({ length: meses }, (_, i) => calc(ls.filter((l) => l.p.mes === f.desde + i)).tot);
      // El costo de un grupo son sus empleados; el de un empleado, sus planillas.
      const cCosto = [['Salarios', 'monto', (x) => x.c.ord + x.c.ext], ['Bonificación', 'monto', (x) => x.c.bon], ...(f.prov ? [] : [['Prestaciones', 'monto', (x) => x.c.pre]]), ['Cuota patronal', 'monto', (x) => x.c.pat], ...(f.prov ? [['Provisión', 'monto', (x) => x.c.prov]] : []), ['Costo total', 'monto', (x) => x.c.tot]];
      const op = { sub: rango(f), nota: f.prov ? `Provisión de prestaciones: ${r2(pp)} % sobre salario y horas extra.` : '' };
      const detCostoEmp = (id, xs) => detLista(nombre(S.emp(id)), xs.map((l) => ({ l, c: calc([l]) })), [['Planilla', 'texto', (x) => planTxt(x.l.p)], ...cCosto], { ...op, det: (x) => detLinea(B, x.l, x.l.p, partirDet(S)) });
      const detCosto = (t, xs, nota = op.nota) => { const m = new Map(); xs.forEach((l) => { if (!m.has(l.empleado_id)) m.set(l.empleado_id, []); m.get(l.empleado_id).push(l); }); return detEmpleados(B, t, [...m].map(([id, ys]) => ({ empleado_id: id, ls: ys, c: calc(ys) })), cCosto, { ...op, nota, det: (x) => detCostoEmp(x.empleado_id, x.ls) }); };
      const dTot = detCosto('Costo total', ls);
      const dMes = detLista('Costo por mes', porM.map((v, i) => ({ v, m: f.desde + i })), [['Mes', 'texto', (x) => `${MES[x.m - 1]} ${f.anio}`], ['Costo total', 'monto', (x) => x.v]], { sub: op.sub, nota: `Promedio: total ÷ ${meses} mes(es) = ${q(T.tot / meses)}`, det: (x) => detCosto(`${MES[x.m - 1]} ${f.anio}`, ls.filter((l) => l.p.mes === x.m)) });
      const dCarga = detPartes('Carga patronal y prestaciones', [['Cuota patronal', '', T.pat, dTot], ['Provisión de prestaciones', `${r2(pp)} %`, T.prov, dTot], ['Prestaciones pagadas', '', T.pre, dTot]], { sub: op.sub, nota: `Porcentaje: total ÷ salarios y bonificación (Q ${fmt.monto(T.ord + T.ext + T.bon)}).` });
      const filas = grupos.map(({ k, c }) => ({ valores: vals(etq(k), c), det: k[0] === 'E' ? detCostoEmp(Number(k.slice(1)), g.get(k)) : detCosto(etq(k), g.get(k)) }));
      if (grupos.length) filas.push({ valores: vals(`Total (${grupos.length})`, T), tipo: 'total', det: dTot });
      return {
        titulo: 'Costo de personal', parametros: S.params([`Período: ${rango(f)}`, `Agrupado por: ${({ UNIDAD: 'unidad organizacional', AREA: 'área de la nómina', PUESTO: 'puesto', EMPLEADO: 'empleado', MES: 'mes' })[f.agrupar] || 'unidad organizacional'}`, f.prov ? `Con provisión de prestaciones ${r2(pp)} %` : 'Prestaciones pagadas (sin provisión)']),
        base: 'Costo laboral: salarios, bonificación incentivo, cuotas patronales IGSS, INTECAP e IRTRA y prestaciones',
        kpis: [['Empleados', T.n, '', dTot], ['Costo total', q(T.tot), 'ec-fin', dTot], ['Costo mensual promedio', q(T.tot / meses), '', dMes], ['Costo promedio por empleado / mes', q(T.n ? T.tot / T.n / meses : 0), '', detCosto('Costo total', ls, `Promedio: total ÷ ${T.n} empleado(s) ÷ ${meses} mes(es) = ${q(T.n ? T.tot / T.n / meses : 0)}`)], ['Carga patronal y prestaciones', T.ord + T.ext + T.bon ? `${((T.pat + T.prov + T.pre) / (T.ord + T.ext + T.bon) * 100).toFixed(1)} %` : '—', '', dCarga]],
        columnas: [col(({ UNIDAD: 'Unidad organizacional', AREA: 'Área de la nómina', PUESTO: 'Puesto', EMPLEADO: 'Empleado', MES: 'Mes' })[f.agrupar] || 'Unidad organizacional', 'texto', 30), col('Empleados', 'entero', 9), col('Sueldos ordinarios', 'monto', 14), col('Horas extra', 'monto', 11), col('Bonif. incentivo', 'monto', 12), col('Prestaciones pagadas', 'monto', 12), col('Cuota patronal', 'monto', 12), col('Provisión prestaciones', 'monto', 12), col('Costo total', 'monto', 14), col('%', 'porcentaje', 7), col('Costo por empleado / mes', 'monto', 13)],
        filas, vacio: 'No hay planillas en el período con esos parámetros.', firmas: ['Elaboró', 'Revisó'],
        notas: grupos.length ? [f.prov ? `La provisión (${r2(pp)} % sobre salario y horas extra) sustituye a las planillas de Bono 14, Aguinaldo y Liquidación para no duplicar el costo.` : 'Incluye lo pagado en planillas de Bono 14, Aguinaldo y Liquidación en el período.', 'La cuota patronal incluye IGSS, INTECAP e IRTRA según las cuotas vigentes.'] : [],
        graficas: grupos.length ? [G().columnas('Costo de personal por mes (Q)', Array.from({ length: meses }, (_, i) => M3[f.desde + i - 1]), [{ nombre: 'Costo', color: G().COLORES.AZUL, valores: porM }]), f.agrupar !== 'MES' ? G().barras(`Costo por ${({ UNIDAD: 'unidad organizacional', PUESTO: 'puesto', EMPLEADO: 'empleado' })[f.agrupar] || 'unidad'} (Q)`, grupos.slice().sort((a, b) => b.c.tot - a.c.tot).slice(0, 15).map(({ k, c }) => ({ etiqueta: etq(k), valor: c.tot, texto: q(c.tot) }))) : null] : []
      };
    }
  });

  // ===================== 7. Provisión de prestaciones =====================
  window.PANTALLAS['nom-provision-prestaciones'] = (cont) => reporte(cont, {
    id: 'provision_prestaciones', titulo: 'Provisión de prestaciones', icono: 'ti-pig-money', planillas: false,
    params: ['mes', 'unidad', 'agrupar', 'orden'], ordenMonto: 'Provisión (mayor a menor)',
    construir(ctx, f, S) {
      const B = S.B, par = B.par || {}, ini = inicio(f.anio, f.mes), fin = ultimo(f.anio, f.mes);
      const P = [['Indemnización', 'indemnizacion', 9.72, 'art. 82 CT'], ['Aguinaldo', 'aguinaldo', 8.33, 'Dto. 76-78'], ['Bono 14', 'bono14', 8.33, 'Dto. 42-92'], ['Vacaciones', 'vacaciones', 4.17, 'art. 130 CT']].map(([t, k, d, b]) => ({ t, k, b, pct: num(par[`prov_pct_${k}`] ?? d) }));
      const act = B.empleados.filter((e) => e.fecha_ingreso && e.fecha_ingreso <= fin && (e.estado !== 'BAJA' || (e.fecha_baja && e.fecha_baja >= ini)) && (!f.unidad || String(e.departamento_id) === String(f.unidad)));
      const base = (e) => num(e.salario_base); // la bonificación incentivo no es base de prestaciones (Decreto 37-2001)
      // Meses provisionados en el año: desde enero (o el mes de ingreso) hasta el mes del reporte.
      const mesesAnio = (e) => { const ing = new Date(`${e.fecha_ingreso}T12:00:00`); const desde = ing.getFullYear() < f.anio ? 1 : ing.getMonth() + 1; return Math.max(0, f.mes - desde + 1); };
      const items = ordenar(f, S, act.map((e) => { const b = base(e), v = P.map((p) => b * p.pct / 100), t = sum(v); return { empleado_id: e.id, departamento_id: e.departamento_id, e, b, v, t, acum: t * mesesAnio(e), anios: antig(e, fin) }; }), (x) => x.t);
      const vals = (xs, etq) => { const one = etq == null ? xs[0] : null; return [etq ?? String(one.e.codigo), one ? nombre(one.e) : '', one ? fmt.fechaDia(one.e.fecha_ingreso) : '', one ? r2(one.anios) : '', r2(sum(xs.map((x) => x.b))), ...P.map((_, i) => r2(sum(xs.map((x) => x.v[i])))), r2(sum(xs.map((x) => x.t))), r2(sum(xs.map((x) => x.acum)))]; };
      const mesTxt = `${MES[f.mes - 1]} ${f.anio}`;
      const det = (x) => detLista(nombre(x.e), P.map((p, i) => ({ p, v: x.v[i] })), [['Concepto', 'texto', (y) => `${y.p.t} (${y.p.b})`], ['Base', 'monto', () => x.b, false], ['Porcentaje', 'numero', (y) => `${y.p.pct} %`], ['Provisión del mes', 'monto', (y) => y.v], ['Acumulado del año', 'monto', (y) => y.v * mesesAnio(x.e)]], { sub: mesTxt, nota: `Acumulado: provisión del mes × ${mesesAnio(x.e)} mes(es) del año.` });
      const dProv = (t, xs) => detEmpleados(B, t, xs, [dm('Salario base', 'b'), dm('Provisión del mes', 't'), ['Meses', 'numero', (x) => mesesAnio(x.e)], dm('Acumulado del año', 'acum')], { sub: mesTxt, det }), dTodo = dProv('Provisión de prestaciones', items);
      const filas = agrupado(f, S, items, { fila: (x) => ({ valores: vals([x]), det: det(x) }), totales: (xs, etq) => vals(xs, etq), det: dProv });
      const tm = sum(items.map((x) => x.t)), pt = sum(P.map((p) => p.pct));
      return {
        titulo: 'Provisión de prestaciones laborales', parametros: S.params([`Mes: ${MES[f.mes - 1]} ${f.anio}`, P.map((p) => `${p.t} ${p.pct} %`).join(' · '), 'Base: salario base mensual']),
        base: 'Código de Trabajo arts. 82 y 130 · Decreto 76-78 (aguinaldo) · Decreto 42-92 (Bono 14)',
        kpis: [['Empleados', items.length, '', dTodo], ['Salarios base', q(sum(items.map((x) => x.b))), '', dTodo], ['Provisión del mes', q(tm), 'ec-fin', dTodo], ['Acumulado del año', q(sum(items.map((x) => x.acum))), '', dTodo],
          ['Tasa total', `${r2(pt)} %`, '', detLista('Tasa total', P.map((p, i) => ({ ...p, v: sum(items.map((x) => x.v[i])) })), [['Concepto', 'texto', (p) => p.t], ['Base legal', 'texto', (p) => p.b], ['Porcentaje', 'numero', (p) => p.pct, true], ['Provisión del mes', 'monto', (p) => p.v]], { sub: mesTxt })]],
        columnas: [col('Código', 'texto', 7), col('Empleado', 'texto', 30), col('Ingreso', 'texto', 11), col('Años', 'numero', 6), col('Salario base', 'monto', 12), ...P.map((p) => col(`${p.t} ${p.pct} %`, 'monto', 12)), col('Provisión del mes', 'monto', 13), col('Acumulado del año', 'monto', 14)],
        filas, vacio: 'No hay empleados activos en el mes con esos parámetros.', firmas: ['Elaboró', 'Contador'],
        notas: items.length ? [`Bases legales: ${P.map((p) => `${p.t} (${p.b})`).join(' · ')}.`, 'El acumulado del año multiplica la provisión mensual por los meses trabajados en el año hasta el mes del reporte. La partida contable de la provisión se genera en Procesos › Provisión de prestaciones.'] : [],
        graficas: items.length ? [G().barras('Provisión del mes por concepto (Q)', P.map((p, i) => { const v = sum(items.map((x) => x.v[i])); return { etiqueta: p.t, valor: v, texto: q(v) }; }))] : []
      };
    }
  });
})();
