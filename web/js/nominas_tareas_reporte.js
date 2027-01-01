// Nóminas, Planillas y RRHH › Reportes › Reporte de tareas y actividades (script 771): lo asignado contra lo ejecutado, con su porcentaje de
// cumplimiento y de eficiencia, de una o de todas las organizaciones, empresas, sucursales y empleados.
//   Resumen (consulta y gráficas) · Consolidado y conciliado · Por actividad · Comparación de empleados · Justificaciones · Detalle.
//   Exigible     = realizadas + no realizadas + vencidas sin marcar (lo pendiente que sigue en plazo todavía no cuenta).
//   Cumplimiento = realizadas ÷ exigible.   Eficiencia = realizadas en su mismo día ÷ exigible.
(function () {
  const { esc } = window.UI, { montar, fmt } = window.BANCOS, N = window.NOM, { TIPOS, de, op, campo, lista, ico, falta, hm, cuando, sumar, marca, dato } = window.NOM_TAREAS;
  const { num, sum, col, kpi, botonesExp, exportar, leerTodo } = N, G = window.GRAFICAS, C = G.COLORES;
  const CAMPOS = ['n', 'si', 'at', 'no', 'ven', 'pen', 'min_a', 'min_e'], ACCESO = (g) => g.si + g.no + g.ven;
  const cum = (g) => (ACCESO(g) ? g.si / ACCESO(g) : null), efi = (g) => (ACCESO(g) ? g.at / ACCESO(g) : null), pt = (v) => (v == null ? '—' : `${(v * 100).toFixed(1)} %`), p1 = (v) => Math.round((v || 0) * 1000) / 10;
  const juntar = (xs, id, datos) => { const m = new Map(); xs.forEach((x) => { const k = id(x); let g = m.get(k); if (!g) { g = { id: k, ...datos(x) }; CAMPOS.forEach((c) => { g[c] = 0; }); m.set(k, g); } CAMPOS.forEach((c) => { g[c] += num(x[c]); }); }); return [...m.values()]; };
  const totalDe = (xs) => juntar(xs, () => 1, () => ({}))[0] || Object.fromEntries(CAMPOS.map((c) => [c, 0]));
  const empresaTxt = (x) => `${x.loc_codigo} · ${x.empresa}`, sucTxt = (x) => x.sucursal || 'Sin sucursal', orgTxt = (x) => `${x.org_codigo} · ${x.organizacion}`;
  // Cómo se agrupa el resumen y con qué rótulo corto va en las gráficas.
  const NIVEL = { ORG: ['Organización', (x) => x.org, orgTxt, (x) => x.organizacion], EMPRESA: ['Empresa', (x) => x.loc, empresaTxt, (x) => x.loc_codigo], SUCURSAL: ['Sucursal', (x) => `${x.loc}|${x.suc || 0}`, (x) => `${x.loc_codigo} · ${sucTxt(x)}`, (x) => x.suc_codigo || x.loc_codigo], AREA: ['Área de trabajo', (x) => x.area || '', (x) => x.area || 'Sin área', (x) => x.area || 'Sin área'], EMPLEADO: ['Empleado', (x) => x.emp, (x) => `${x.emp_codigo} · ${x.empleado}`, (x) => x.empleado] };
  const CLASE = { ACTIVIDAD: ['Actividad', (x) => x.tarea, (x) => x.actividad], LUGAR: ['Lugar', (x) => x.lugar || '', (x) => x.lugar || 'Sin lugar'], TIPOACT: ['Tipo de actividad', (x) => `${x.negocio || ''}|${x.tipo_actividad || ''}`, (x) => x.tipo_actividad || 'Sin tipo'], GRUPO: ['Grupo de actividades', (x) => `${x.negocio || ''}|${x.grupo_actividad || ''}`, (x) => x.grupo_actividad || 'Sin tipo'], NEGOCIO: ['Tipo de negocio', (x) => x.negocio || '', (x) => x.negocio || 'Sin tipo'], TIPO: ['Periodicidad', (x) => x.tipo, (x) => de(TIPOS, x.tipo)], SISTEMA: ['Sistema', (x) => x.sistema, (x) => x.sistema] };
  const nivelDe = (v) => (v == null ? ['SIN DATO', 'consulta'] : v >= 0.95 ? ['EXCELENTE', 'aprobada'] : v >= 0.8 ? ['BUENO', 'aprobada'] : v >= 0.6 ? ['REGULAR', 'pendiente'] : ['BAJO', 'anulada']);
  const COLN = [col('Asignado', 'numero', 11), col('Ejecutado', 'numero', 11), col('Cumplimiento', 'porcentaje', 13), col('Eficiencia', 'porcentaje', 12)], vals = (g) => [g.n, g.si, cum(g) ?? '', efi(g) ?? ''];
  const horas = (m) => (m ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : '');

  const TABS = [['resumen', 'Resumen'], ['consolidado', 'Consolidado'], ['actividad', 'Por actividad'], ['comparacion', 'Comparación de empleados'], ['motivos', 'Justificaciones'], ['detalle', 'Detalle']];
  const PER = [['HOY', 'Hoy'], ['SEMANA', 'Esta semana'], ['MES', 'Este mes'], ['ANTERIOR', 'Mes anterior'], ['ANIO', 'Este año'], ['', 'Otro período']];
  const periodo = (k) => { const h = fmt.hoy(), m = `${h.slice(0, 7)}-01`, a = sumar(m, -1); return { HOY: [h, h], SEMANA: [sumar(h, -((new Date(`${h}T12:00:00Z`).getUTCDay() + 6) % 7)), h], MES: [m, h], ANTERIOR: [`${a.slice(0, 7)}-01`, a], ANIO: [`${h.slice(0, 4)}-01-01`, h] }[k]; };

  window.PANTALLAS['nom-rep-tareas'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Reporte de tareas y actividades', icono: 'ti-report-analytics', clase: 'bk-movimientos bm-solo cx-rep nm-marcaje nt-pant nt-rep', grupo: 'Nóminas, Planillas y RRHH · Reportes' }), { sb } = ctx;
    const f = { per: 'MES', desde: '', hasta: '', org: '', loc: '', suc: '', emp: '', tipo: '', sistema: '', nivel: 'EMPRESA', clase: 'ACTIVIDAD', estado: '' }; [f.desde, f.hasta] = periodo('MES');
    let tab = 'resumen', D = null, det = null, sucs = [], cfg = null, turno = 0, alDia = false;
    async function iniciar() {
      if (!(await ctx.cargarBase())) return; f.org = String(ctx.sel.org || ''); f.loc = String(ctx.sel.loc || '');
      const { data } = await sb.from('sucursales').select('id, codigo, nombre, localidad_id').eq('activo', true).order('codigo'); sucs = data || []; await cargar();
    }
    const P = (conEmp) => ({ p_desde: f.desde, p_hasta: f.hasta, p_org: Number(f.org) || null, p_localidad: Number(f.loc) || null, p_sucursal: f.suc === '' ? null : Number(f.suc), p_tipo: f.tipo || null, p_sistema: f.sistema || null, ...(conEmp ? { p_empleado: Number(f.emp) || null } : {}) });
    async function cargar() {
      const mio = ++turno; det = null; if (f.desde > f.hasta) f.hasta = f.desde; if (!D) ctx.pDet.innerHTML = '<p class="vacio">Cargando…</p>';
      try { if (!alDia) { await dato(sb.rpc('nom_tareas_al_dia')); alDia = true; } const { data, error } = await sb.rpc('nom_tareas_reporte', P(true)); if (error) throw error; if (mio !== turno) return; D = data; } catch (e) { if (mio === turno) { D = null; filtros(); ctx.pDet.innerHTML = `<p class="vacio">${esc(falta(e))}</p>`; } return; }
      if (f.emp && !D.filas.some((x) => String(x.emp) === f.emp)) { f.emp = ''; return cargar(); }
      filtros(); pintar();
    }
    const orgs = () => ctx.organizaciones.filter((o) => ctx.localidades.some((l) => l.organizacion_id === o.id)), locs = () => ctx.localidades.filter((l) => !f.org || l.organizacion_id === Number(f.org)), sucsDe = () => sucs.filter((s) => locs().some((l) => l.id === s.localidad_id) && (!f.loc || s.localidad_id === Number(f.loc)));
    const empleados = () => { const m = new Map(); (D?.filas || []).forEach((x) => m.set(x.emp, x)); return [...m.values()].sort((a, b) => a.loc_codigo.localeCompare(b.loc_codigo, 'es', { numeric: true }) || a.emp_codigo - b.emp_codigo); };
    function filtros() {
      const S = sucsDe();
      ctx.pFil.innerHTML = `<div class="ta-titulo"><span class="tk-icono"><i class="ti ${ctx.icono}" aria-hidden="true"></i></span><div><small>${esc(ctx.grupo)}</small><h2>${esc(ctx.titulo)}</h2></div></div>
        ${lista('Organización', 'org', orgs().map((o) => [o.id, `${o.codigo} · ${o.nombre}`]), f.org, 'Todas')}${lista('Empresa', 'loc', locs().map((l) => [l.id, `${l.codigo} · ${l.nombre_comercial}`]), f.loc, 'Todas')}${campo('Sucursal', `<select name="suc" ${S.length ? '' : 'disabled'}><option value="">${S.length ? 'Todas' : 'No hay sucursales'}</option>${op(S.map((s) => [s.id, `${s.codigo} · ${s.nombre}`]), f.suc)}${S.length ? `<option value="0" ${f.suc === '0' ? 'selected' : ''}>Sin sucursal</option>` : ''}</select>`)}
        ${lista('Empleado', 'emp', empleados().map((x) => [x.emp, `${f.loc ? '' : `${x.loc_codigo} · `}${x.emp_codigo} · ${x.empleado}`]), f.emp)}${lista('Periodicidad', 'tipo', TIPOS, f.tipo, 'Todas')}${lista('Sistema', 'sistema', [...new Set([...(D?.filas || []).map((x) => x.sistema), ...(f.sistema ? [f.sistema] : [])])].sort().map((s) => [s, s]), f.sistema)}
        ${campo('Período', `<select name="per">${op(PER, f.per)}</select>`)}${campo('Desde', `<input type="date" name="desde" value="${f.desde}" min="2020-01-01" max="${fmt.hoy()}" required>`)}${campo('Hasta', `<input type="date" name="hasta" value="${f.hasta}" min="2020-01-01" max="${fmt.hoy()}" required>`)}
        ${tab === 'resumen' ? campo('Comparar por', `<select name="nivel">${op(Object.entries(NIVEL).map(([k, v]) => [k, v[0]]), f.nivel)}</select>`) : ''}${tab === 'actividad' ? campo('Agrupar por', `<select name="clase">${op(Object.entries(CLASE).map(([k, v]) => [k, v[0]]), f.clase)}</select>`) : ''}${tab === 'detalle' ? lista('Estado', 'estado', [['REALIZADA', 'Realizadas'], ['NO REALIZADA', 'No realizadas'], ['PENDIENTE', 'Pendientes'], ['VENCIDA', 'Vencidas sin marcar']], f.estado) : ''}
        <div class="oc-extra">${botonesExp}</div>`;
    }
    const filas = () => D.filas.filter((x) => !f.emp || String(x.emp) === f.emp);
    // ---------- Partes de las vistas ----------
    const barraP = (v, c) => `<span class="nt-p"><i style="--v:${p1(v)}%;--c:${c}"></i><b>${pt(v)}</b></span>`;
    const tabla = (cs, cuerpo, vacio) => `<div class="pc-lineas cx-tabla iv-tabla pr-tabla nm-tabla nt-tabla"><table><thead><tr>${cs.map((c) => `<th${c[1] ? ' class="num"' : ''}>${c[0]}</th>`).join('')}</tr></thead><tbody>${cuerpo || `<tr><td colspan="${cs.length}" class="tk-vacio">${vacio}</td></tr>`}</tbody></table></div>`;
    const n = (v) => `<td class="num">${num(v).toLocaleString('es-GT')}</td>`, cifras = (g) => `${n(g.n)}${n(g.si)}<td>${barraP(cum(g), C.AZUL)}</td><td>${barraP(efi(g), C.VERDE)}</td>`;
    const gComp = (t, gs, corto) => G.columnas(t, gs.slice(0, 10).map((g) => corto(g)), [{ nombre: 'Cumplimiento', color: C.AZUL, valores: gs.slice(0, 10).map((g) => p1(cum(g))) }, { nombre: 'Eficiencia', color: C.VERDE, valores: gs.slice(0, 10).map((g) => p1(efi(g))) }], (v) => `${v} %`);
    const gAsig = (t, gs, corto) => G.columnas(t, gs.slice(0, 10).map((g) => corto(g)), [{ nombre: 'Asignado', color: '#8fa8c8', valores: gs.slice(0, 10).map((g) => g.n) }, { nombre: 'Ejecutado', color: C.AZUL, valores: gs.slice(0, 10).map((g) => g.si) }]);
    const gDias = () => { const xs = D.dias.filter((d) => d.n - d.pen > 0); return xs.length > 1 ? G.linea(D.mensual ? 'Cumplimiento por mes (%)' : 'Cumplimiento por día (%)', xs.map((d) => ({ x: D.mensual ? `${d.dia.slice(5, 7)}/${d.dia.slice(0, 4)}` : fmt.fechaDia(d.dia), y: p1(d.si / (d.n - d.pen)) })), (v) => `${v} %`) : ''; };
    const gMot = () => (D.motivos.length ? G.barras('Por qué no se realizaron', D.motivos.map((m) => ({ etiqueta: m.motivo, valor: m.n })), C.NARANJA) : '');
    const hoja = (gs) => (gs.filter(Boolean).length ? `<section class="nt-gr"><h3>${ico('ti-chart-bar')} Gráficas</h3>${gs.filter(Boolean).join('')}</section>` : '');
    const params = () => { const o = ctx.organizaciones.find((x) => String(x.id) === f.org), l = ctx.localidades.find((x) => String(x.id) === f.loc), s = sucs.find((x) => String(x.id) === f.suc), e = empleados().find((x) => String(x.emp) === f.emp);
      return [`Organización: ${o ? `${o.codigo} · ${o.nombre}` : 'Todas'}`, `Empresa: ${l ? `${l.codigo} · ${l.nombre_comercial}` : 'Todas'}`, `Sucursal: ${s ? s.nombre : f.suc === '0' ? 'Sin sucursal' : 'Todas'}`, `Empleado: ${e ? e.empleado : 'Todos'}`, `Periodicidad: ${f.tipo ? de(TIPOS, f.tipo) : 'Todas'}`, ...(f.sistema ? [`Sistema: ${f.sistema}`] : []), `Del ${fmt.fechaDia(f.desde)} al ${fmt.fechaDia(f.hasta)}`]; };
    const NOTAS = ['Cumplimiento = realizadas ÷ (realizadas + no realizadas + vencidas sin marcar). Lo pendiente que sigue en plazo no cuenta.', 'Eficiencia = realizadas en su mismo día de trabajo ÷ la misma base: baja cuando se registran tarde.'];
    const rep = (x) => ({ orgId: Number(f.org) || ctx.sel.org, locId: Number(f.loc) || ctx.sel.loc, parametros: params(), firmas: ['Elaboró', 'Revisó'], vacio: 'No hay actividades en el período con esos filtros.', notas: NOTAS, ...x });

    // ---------- Vistas ----------
    const V = {
      resumen(el) {
        const xs = filas(), [t, id, et, corto] = NIVEL[f.nivel], gs = juntar(xs, id, (x) => ({ et: et(x), co: corto(x) })).sort((a, b) => (cum(b) ?? -1) - (cum(a) ?? -1)), tipos = juntar(xs, (x) => x.tipo, (x) => ({ et: de(TIPOS, x.tipo) })), T = totalDe(xs);
        const gr = [f.nivel === 'EMPLEADO' ? G.barras('Cumplimiento por empleado (%)', gs.filter((g) => cum(g) != null).slice(0, 10).map((g) => ({ etiqueta: g.co, valor: p1(cum(g)), texto: `${pt(cum(g))} (${g.si}/${ACCESO(g)})` }))) : gComp(`Cumplimiento y eficiencia por ${t.toLowerCase()} (%)`, gs, (g) => g.co), gAsig('Asignado y ejecutado por periodicidad', tipos, (g) => g.et), gDias(), gMot()];
        el.innerHTML = `<div class="nt-dos">${tabla([[t], ['Asignado', 1], ['Ejecutado', 1], ['Cumplimiento'], ['Eficiencia']], gs.map((g) => `<tr><td class="nt-largo">${esc(g.et)}</td>${cifras(g)}</tr>`).join('') + (gs.length ? `<tr class="pr-t"><td>Total</td>${cifras(T)}</tr>` : ''), 'No hay actividades en el período con esos filtros.')}${hoja(gr)}</div>`;
        return rep({ titulo: `Resumen de tareas y actividades por ${t.toLowerCase()}`, hoja: 'Resumen', archivo: 'actividades_resumen', columnas: [col(t, 'texto', 44), ...COLN], filas: gs.length ? [...gs.map((g) => ({ valores: [g.et, ...vals(g)] })), { valores: ['Total', ...vals(T)], tipo: 'total' }] : [], graficas: gr });
      },
      // Organización › empresa › sucursal › empleado, con lo asignado conciliado contra lo ejecutado y lo que falta.
      consolidado(el) {
        const xs = filas(), cs = ['Organización, empresa, sucursal y empleado', 'Asignado', 'Ejecutado', 'Diferencia', 'No realizadas', 'Vencidas sin marcar', 'Pendientes en plazo', 'Conciliado', 'Cumplimiento', 'Eficiencia', 'Tiempo ejecutado'], out = [], T = totalDe(xs);
        const linea = (nv, tx, g) => { out.push({ nv, tx, g, v: [g.n, g.si, g.n - g.si, g.no, g.ven, g.pen] }); };
        const baja = (ys, nv) => { const k = ['ORG', 'EMPRESA', 'SUCURSAL', 'EMPLEADO'][nv]; if (!k) return; const [, id, , ] = NIVEL[k], et = [orgTxt, empresaTxt, sucTxt, (x) => `${x.emp_codigo} · ${x.empleado}`][nv]; if (nv === 2 && ys.every((y) => !y.suc)) return baja(ys, 3);
          const m = new Map(); ys.forEach((y) => { const i = id(y); if (!m.has(i)) m.set(i, []); m.get(i).push(y); }); m.forEach((zs) => { linea(nv, et(zs[0]), totalDe(zs)); baja(zs, nv + 1); }); };
        baja(xs, 0); const ok = (g) => g.n === g.si + g.no + g.ven + g.pen;
        el.innerHTML = tabla(cs.map((c, i) => [c, i && i < 7]), out.map(({ nv, tx, g, v }) => `<tr class="nt-n${nv}"><td class="nt-largo"><span class="nt-sg" style="width:${nv * 18}px"></span>${ico(['ti-building-community', 'ti-building', 'ti-building-store', 'ti-user'][nv])} ${esc(tx)}</td>${v.map(n).join('')}<td>${ok(g) ? `${ico('ti-circle-check')} Cuadra` : marca('REVISAR')}</td><td>${barraP(cum(g), C.AZUL)}</td><td>${barraP(efi(g), C.VERDE)}</td><td>${horas(g.min_e)}</td></tr>`).join('') + (out.length ? `<tr class="pr-t"><td>Total general</td>${[T.n, T.si, T.n - T.si, T.no, T.ven, T.pen].map(n).join('')}<td>${ok(T) ? 'Cuadra' : 'REVISAR'}</td><td>${barraP(cum(T), C.AZUL)}</td><td>${barraP(efi(T), C.VERDE)}</td><td>${horas(T.min_e)}</td></tr>` : ''), 'No hay actividades en el período con esos filtros.');
        const fila = (tx, g, x) => ({ valores: [tx, g.n, g.si, g.n - g.si, g.no, g.ven, g.pen, ok(g) ? 'Cuadra' : 'REVISAR', cum(g) ?? '', efi(g) ?? '', horas(g.min_e)], ...x });
        return rep({ titulo: 'Consolidado de tareas y actividades: asignado contra ejecutado', hoja: 'Consolidado', archivo: 'actividades_consolidado', columnas: [col(cs[0], 'texto', 46), ...cs.slice(1, 7).map((c) => col(c, 'numero', 11)), col(cs[7], 'texto', 11), col(cs[8], 'porcentaje', 13), col(cs[9], 'porcentaje', 12), col(cs[10], 'texto', 14)],
          filas: out.length ? [...out.map(({ nv, tx, g }) => fila(`${'    '.repeat(nv)}${tx}`, g, nv < 2 ? { tipo: 'subtotal' } : {})), fila('Total general', T, { tipo: 'total' })] : [], notas: ['Diferencia = asignado − ejecutado. Concilia cuando es igual a no realizadas + vencidas sin marcar + pendientes en plazo.', ...NOTAS], graficas: [gComp('Cumplimiento y eficiencia por empresa (%)', juntar(xs, NIVEL.EMPRESA[1], (x) => ({ co: x.loc_codigo })), (g) => g.co)] });
      },
      actividad(el) {
        const xs = filas(), [t, id, et] = CLASE[f.clase], gs = juntar(xs, id, (x) => ({ et: et(x), sis: x.tipo_actividad || '—', tip: de(TIPOS, x.tipo) })).sort((a, b) => b.n - a.n), T = totalDe(xs), ex = f.clase === 'ACTIVIDAD', emps = (i) => new Set(xs.filter((x) => i == null || id(x) === i).map((x) => x.emp)).size;
        const gr = [G.barras(`Cumplimiento por ${t.toLowerCase()} (%)`, gs.filter((g) => cum(g) != null).slice(0, 12).map((g) => ({ etiqueta: g.et, valor: p1(cum(g)), texto: `${pt(cum(g))} (${g.si}/${ACCESO(g)})` }))), gMot()];
        el.innerHTML = `<div class="nt-dos">${tabla([[t], ...(ex ? [['Tipo de actividad'], ['Periodicidad']] : []), ['Empleados', 1], ['Asignado', 1], ['Ejecutado', 1], ['Cumplimiento'], ['Eficiencia']], gs.map((g) => `<tr><td class="nt-largo">${esc(g.et)}</td>${ex ? `<td>${esc(g.sis)}</td><td>${g.tip}</td>` : ''}${n(emps(g.id))}${cifras(g)}</tr>`).join('') + (gs.length ? `<tr class="pr-t"><td>Total</td>${ex ? '<td></td><td></td>' : ''}${n(emps())}${cifras(T)}</tr>` : ''), 'No hay actividades en el período con esos filtros.')}${hoja(gr)}</div>`;
        return rep({ titulo: `Cumplimiento por ${t.toLowerCase()}`, hoja: 'Actividades', archivo: 'actividades_por_actividad', columnas: [col(t, 'texto', 40), ...(ex ? [col('Tipo de actividad', 'texto', 28), col('Periodicidad', 'texto', 16)] : []), col('Empleados', 'numero', 10), ...COLN], filas: gs.length ? [...gs.map((g) => ({ valores: [g.et, ...(ex ? [g.sis, g.tip] : []), emps(g.id), ...vals(g)] })), { valores: ['Total', ...(ex ? ['', ''] : []), emps(), ...vals(T)], tipo: 'total' }] : [], graficas: gr });
      },
      // Cada empleado contra el promedio de los demás de su empresa. Con uno elegido se resalta, pero se ven todos.
      comparacion(el) {
        const gs = juntar(D.filas, (x) => x.emp, (x) => ({ x })).sort((a, b) => (cum(b) ?? -1) - (cum(a) ?? -1) || (efi(b) ?? -1) - (efi(a) ?? -1) || b.si - a.si); let pos = 0, ant = null;
        gs.forEach((g, i) => { const k = `${cum(g)}|${efi(g)}`; if (k !== ant) pos = i + 1; ant = k; g.pos = cum(g) == null ? '' : pos; const o = totalDe(gs.filter((y) => y !== g && y.x.loc === g.x.loc)); g.otros = cum(o); g.dif = cum(g) != null && g.otros != null ? cum(g) - g.otros : null; });
        const sel = gs.find((g) => String(g.id) === f.emp), dif = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${(v * 100).toFixed(1)} pp`);
        const gr = [sel ? G.barras(`${sel.x.empleado} y sus compañeros: cumplimiento (%)`, [{ etiqueta: sel.x.empleado, valor: p1(cum(sel)), texto: pt(cum(sel)) }, { etiqueta: 'Promedio de los demás de su empresa', valor: p1(sel.otros), texto: pt(sel.otros) }, ...(gs[0] !== sel ? [{ etiqueta: `Mejor resultado: ${gs[0].x.empleado}`, valor: p1(cum(gs[0])), texto: pt(cum(gs[0])) }] : [])]) : '',
          G.barras('Cumplimiento por empleado (%)', gs.filter((g) => cum(g) != null).slice(0, 15).map((g) => ({ etiqueta: g.x.empleado, valor: p1(cum(g)), texto: pt(cum(g)) }))), G.barras('Eficiencia por empleado (%)', gs.filter((g) => efi(g) != null).sort((a, b) => efi(b) - efi(a)).slice(0, 15).map((g) => ({ etiqueta: g.x.empleado, valor: p1(efi(g)), texto: pt(efi(g)) })), C.VERDE)];
        const suc = gs.some((g) => g.x.suc), xs = [...gs].sort((a, b) => (a.pos || 1e9) - (b.pos || 1e9));
        el.innerHTML = `<div class="nt-dos ancha">${tabla([['Posición', 1], ['Empleado'], ...(f.loc ? [] : [['Empresa']]), ...(suc ? [['Sucursal']] : []), ['Asignado', 1], ['Ejecutado', 1], ['Cumplimiento'], ['Eficiencia'], ['Promedio de los demás', 1], ['Diferencia', 1], ['Nivel']], xs.map((g) => `<tr class="${g === sel ? 'nt-sel' : ''}"><td class="num"><b>${g.pos}</b></td><td class="nt-largo">${esc(`${g.x.emp_codigo} · ${g.x.empleado}`)}<small>${esc(g.x.area || '')}</small></td>${f.loc ? '' : `<td class="nt-largo">${esc(empresaTxt(g.x))}</td>`}${suc ? `<td>${esc(sucTxt(g.x))}</td>` : ''}${cifras(g)}<td class="num">${pt(g.otros)}</td><td class="num ${g.dif < 0 ? 'pc-rojo' : ''}">${dif(g.dif)}</td><td><span class="pc-marca ${nivelDe(cum(g))[1]}">${nivelDe(cum(g))[0]}</span></td></tr>`).join(''), 'No hay actividades en el período con esos filtros.')}${hoja(gr)}</div>`;
        return rep({ titulo: 'Comparación de empleados', hoja: 'Comparación', archivo: 'actividades_comparacion', columnas: [col('Posición', 'texto', 9), col('Código', 'texto', 8), col('Empleado', 'texto', 32), col('Empresa', 'texto', 28), col('Sucursal', 'texto', 18), col('Área de trabajo', 'texto', 20), ...COLN, col('Promedio de los demás', 'porcentaje', 13), col('Diferencia', 'texto', 12), col('Nivel', 'texto', 12)], filas: xs.map((g) => ({ valores: [String(g.pos), String(g.x.emp_codigo), g.x.empleado, empresaTxt(g.x), sucTxt(g.x), g.x.area || '', ...vals(g), g.otros ?? '', dif(g.dif), nivelDe(cum(g))[0]], resaltar: g === sel })), notas: ['Se compara con el promedio de los demás empleados de su misma empresa. Nivel por cumplimiento: excelente desde 95 %, bueno desde 80 %, regular desde 60 %.', ...NOTAS], graficas: gr });
      },
      motivos(el) {
        const xs = D.motivos, tot = sum(xs.map((m) => m.n)), T = totalDe(filas()), gr = [gMot()], cuerpo = xs.map((m) => `<tr><td class="nt-largo">${esc(m.motivo)}</td>${n(m.n)}${n(m.emps)}<td>${barraP(m.n / tot, C.NARANJA)}</td></tr>`).join('');
        el.innerHTML = `<div class="nt-dos">${tabla([['Justificación'], ['Actividades', 1], ['Empleados', 1], ['Del total']], cuerpo && `${cuerpo}<tr class="pr-t"><td>Total</td>${n(tot)}<td></td><td></td></tr>`, 'No hay actividades marcadas como no realizadas.')}${hoja(gr)}</div>`;
        return rep({ titulo: 'Actividades no realizadas por justificación', hoja: 'Justificaciones', archivo: 'actividades_justificaciones', columnas: [col('Justificación', 'texto', 56), col('Actividades', 'numero', 12), col('Empleados', 'numero', 12), col('Del total', 'porcentaje', 12)], filas: xs.length ? [...xs.map((m) => ({ valores: [m.motivo, m.n, m.emps, m.n / tot] })), { valores: ['Total', tot, '', 1], tipo: 'total' }] : [], notas: T.ven ? [`Además hay ${T.ven} actividad(es) vencidas que nadie marcó ni justificó.`] : [], graficas: gr });
      },
      detalle(el) {
        if (!det) { el.innerHTML = '<p class="vacio">Cargando…</p>'; leerDet(); return null; }
        const xs = det.filter((r) => !f.estado || r.situacion === f.estado), MAX = 1500, sc = xs.some((r) => r.sucursal_id);
        el.innerHTML = `${xs.length > MAX ? `<p class="pr-guia nr-aviso">${ico('ti-info-circle')} ${`Se muestran ${MAX.toLocaleString('es-GT')} de ${xs.length.toLocaleString('es-GT')} actividades; el PDF y el Excel las llevan todas.`}</p>` : ''}${tabla([['Fecha'], ['Hora'], ...(f.loc ? [] : [['Empresa']]), ...(sc ? [['Sucursal']] : []), ['Empleado'], ['Actividad'], ['Tipo de actividad'], ['Periodicidad'], ['Estado'], ['Justificación'], ['Observaciones'], ['Registrado']], xs.slice(0, MAX).map((r) => `<tr><td>${fmt.fechaDia(r.fecha)}</td><td>${hm(r.hora) || '—'}</td>${f.loc ? '' : `<td class="nt-largo">${esc(`${r.loc_codigo} · ${r.empresa}`)}</td>`}${sc ? `<td>${esc(r.sucursal || '')}</td>` : ''}<td class="nt-largo">${esc(`${r.emp_codigo} · ${r.empleado}`)}</td><td class="nt-largo">${esc(r.actividad)}${r.lugar ? `<small>${esc(r.lugar)}</small>` : ''}</td><td>${esc(r.tipo_actividad || r.sistema)}</td><td>${de(TIPOS, r.tipo)}</td><td>${marca(r.situacion)}</td><td class="nt-largo">${esc(r.motivo || '')}</td><td class="nt-largo">${esc(r.observacion || '')}</td><td>${cuando(r.marcado_en)}</td></tr>`).join(''), 'No hay actividades en el período con esos filtros.')}`;
        return rep({ titulo: 'Detalle de tareas y actividades', hoja: 'Detalle', archivo: 'actividades_detalle', columnas: [col('Fecha', 'texto', 11), col('Hora', 'texto', 7), col('Organización', 'texto', 22), col('Empresa', 'texto', 26), col('Sucursal', 'texto', 16), col('Código', 'texto', 7), col('Empleado', 'texto', 28), col('Área de trabajo', 'texto', 18), col('Actividad', 'texto', 30), col('Lugar', 'texto', 24), col('Sistema', 'texto', 18), col('Tipo de actividad', 'texto', 26), col('Periodicidad', 'texto', 14), col('Estado', 'texto', 14), col('Justificación', 'texto', 28), col('Observaciones', 'texto', 32), col('Registrado', 'texto', 13), col('Por', 'texto', 18)],
          filas: xs.map((r) => ({ valores: [fmt.fechaDia(r.fecha), hm(r.hora), r.organizacion, `${r.loc_codigo} · ${r.empresa}`, r.sucursal || '', String(r.emp_codigo), r.empleado, r.area || '', r.actividad, r.lugar || '', r.sistema, r.tipo_actividad || '', de(TIPOS, r.tipo), r.situacion, r.motivo || '', r.observacion || '', cuando(r.marcado_en), r.usuario || ''], resaltar: r.situacion === 'VENCIDA' })), notas: [] });
      }
    };
    async function leerDet() {
      const mio = turno; try { const xs = await leerTodo(() => { let q = sb.from('nom_tareas_detalle').select('id, fecha, hora, organizacion, loc_codigo, empresa, sucursal_id, sucursal, emp_codigo, empleado, area, lugar, actividad, tipo_actividad, sistema, tipo, situacion, motivo, observacion, marcado_en, usuario').gte('fecha', f.desde).lte('fecha', f.hasta);
        if (f.org) q = q.eq('organizacion_id', Number(f.org)); if (f.loc) q = q.eq('localidad_id', Number(f.loc)); if (f.suc === '0') q = q.is('sucursal_id', null); else if (f.suc) q = q.eq('sucursal_id', Number(f.suc)); if (f.emp) q = q.eq('empleado_id', Number(f.emp)); if (f.tipo) q = q.eq('tipo', f.tipo); if (f.sistema) q = q.eq('sistema', f.sistema);
        return q.order('fecha', { ascending: false }).order('id'); }); if (mio !== turno) return; det = xs; } catch (e) { if (mio === turno && tab === 'detalle') ctx.pDet.querySelector('.nm-tab').innerHTML = `<p class="vacio">${esc(falta(e))}</p>`; return; }
      if (tab === 'detalle') pintar();
    }
    function pintar() {
      const T = totalDe(filas()), emps = new Set(filas().map((x) => x.emp)).size;
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico nm-cuerpo"><nav class="cre-tabs" role="tablist">${TABS.map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" class="${k === tab ? 'activa' : ''}" aria-selected="${k === tab}">${t}</button>`).join('')}</nav>
        <div class="ec-kpis">${kpi('Asignado', T.n.toLocaleString('es-GT'))}${kpi('Ejecutado', T.si.toLocaleString('es-GT'))}${kpi('Cumplimiento', pt(cum(T)), 'ec-fin')}${kpi('Eficiencia', pt(efi(T)), 'ec-fin')}${kpi('No realizadas', T.no, T.no ? 'ec-alerta' : '')}${kpi('Vencidas sin marcar', T.ven, T.ven ? 'ec-alerta' : '')}${kpi('Pendientes en plazo', T.pen)}${kpi('Empleados', emps)}</div><div class="nm-tab"></div></div>`;
      cfg = V[tab](ctx.pDet.querySelector('.nm-tab')); window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => {
      const k = e.target.name, v = e.target.value; if (!(k in f) || !e.target.closest('.bk-filtros')) return; if (['desde', 'hasta'].includes(k)) { if (!v) return; f.per = ''; } f[k] = v;
      if (k === 'org') Object.assign(f, { loc: '', suc: '', emp: '' }); if (k === 'loc') Object.assign(f, { suc: '', emp: '' }); if (k === 'suc') f.emp = '';
      if (k === 'per') { if (!v) return; [f.desde, f.hasta] = periodo(v); }
      if (['nivel', 'clase', 'estado'].includes(k)) return pintar(); cargar();
    });
    cont.addEventListener('click', (e) => {
      const ex = e.target.closest('[data-exp]'); if (ex) return cfg ? exportar({ ...cfg, filas: [...cfg.filas, ...(cfg.notas.length && cfg.filas.length ? cfg.notas.map((x) => ({ valores: [x], tipo: 'nota', combinar: true })) : [])] }, ex.dataset.exp, true) : null;
      const t = e.target.closest('[data-tab]'); if (t && D) { tab = t.dataset.tab; filtros(); pintar(); }
    });
    iniciar();
  };
})();
