// Activos fijos · Registros › Asignación de Activos (script 611). Usa las funciones comunes de window.AF (activos_fijos.js).
//   Cada asignación deja activos a cargo de una unidad organizacional y, si aplica, de uno de sus empleados, desde una fecha
//   inicial y hasta una final (vacía = indefinida). La base evita que un activo tenga dos responsables en las mismas fechas y
//   mantiene al día el responsable de la ficha. Imprime la hoja de responsabilidad. El reporte está en activos_fijos_procesos.js.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  const A = window.AF;
  const { sum, col, kpi, errorTxt, empresaDe, falta, marca, btn, botonesExp, opt, exportar, base, baseC, nomTipo, nomUbi, nomRes } = A;
  window.PANTALLAS = window.PANTALLAS || {};
  const CONDICIONES = ['NUEVO', 'BUENO', 'REGULAR', 'MALO'].map((v) => ({ v }));
  const FALTA_611 = 'Falta ejecutar en Supabase el script 611 (Asignación de Activos).';
  const nomEmp = (e) => (e ? `${e.nombres || ''} ${e.apellidos || ''}`.trim().toUpperCase() : '');
  const norma = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
  const masDias = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const menosDia = (d) => masDias(d, -1);
  const SIN_FIN = '9999-12-31';
  // Último día en que responde por el activo (null = indefinido): la fecha final o el día anterior a la devolución.
  const finLinea = (a, l) => [a.fecha_final, l.fecha_devolucion ? menosDia(l.fecha_devolucion) : null].filter(Boolean).sort()[0] || null;
  const respondeEn = (a, l, f) => a.estado === 'VIGENTE' && a.fecha_inicial <= f && (finLinea(a, l) || SIN_FIN) >= f;
  const periodo = (a) => `${fmt.fechaDia(a.fecha_inicial)} al ${a.fecha_final ? fmt.fechaDia(a.fecha_final) : 'indefinido'}`;

  async function leer(ctx) {
    const { sb } = ctx, loc = ctx.sel.loc;
    const dia = await sb.rpc('af_asignaciones_al_dia', { p_loc: loc });
    if (dia.error) throw /af_asignaciones_al_dia|schema cache/i.test(dia.error.message || '') ? new Error(FALTA_611) : dia.error;
    const todo = (t, campos, orden) => A.leerTodo(() => sb.from(t).select(campos).eq('localidad_id', loc).order(orden).order('id'));
    const [asig, lineas, deps, emps, puestos] = await Promise.all([todo('af_asignaciones', '*', 'numero'), todo('af_asignacion_activos', '*', 'asignacion_id'), todo('nom_departamentos', 'id, codigo, nombre, activo', 'nombre'),
      todo('nom_empleados', 'id, codigo, nombres, apellidos, dpi, telefono, puesto_id, departamento_id, estado', 'nombres'), todo('nom_puestos', 'id, nombre', 'nombre')]);
    const por = new Map(asig.map((a) => [a.id, a])); asig.forEach((a) => { a.lineas = []; });
    lineas.forEach((l) => por.get(l.asignacion_id)?.lineas.push(l));
    return { asig, deps, emps, puestos, dep: (id) => deps.find((d) => d.id === id) || null, emp: (id) => emps.find((e) => e.id === id) || null, puesto: (id) => puestos.find((p) => p.id === id)?.nombre || '' };
  }
  const unidadDe = (D, a) => D.dep(a.departamento_id)?.nombre || a.departamento;
  function estadoDe(a, hoy) {
    if (a.estado === 'ANULADA') return 'ANULADA';
    if (a.lineas.length && a.lineas.every((l) => l.fecha_devolucion && l.fecha_devolucion <= hoy)) return 'DEVUELTA';
    if (a.fecha_final && a.fecha_final < hoy) return 'FINALIZADA';
    return a.fecha_inicial > hoy ? 'PROGRAMADA' : 'VIGENTE';
  }
  const PINTA = { VIGENTE: 'aprobada', PROGRAMADA: 'editando', FINALIZADA: 'definitiva', DEVUELTA: 'definitiva', ANULADA: 'anulada' };
  const chapa = (e) => `<span class="pc-marca ${PINTA[e] || ''}">${e}</span>`;
  const porVencer = (a, hoy) => estadoDe(a, hoy) === 'VIGENTE' && a.fecha_final && a.fecha_final <= masDias(hoy, 30);

  // ===================== Hoja de responsabilidad =====================
  function hojas(ctx, B, D, lista) {
    if (!lista.length) return window.FIN.aviso('No hay asignaciones para imprimir');
    const dato = (t, v) => (v ? `<div><b>${t}</b>${esc(String(v))}</div>` : '');
    const hoja = (a, i) => {
      const e = D.emp(a.empleado_id), ls = a.lineas.map((l) => ({ l, x: B.activos.find((y) => y.id === l.activo_id) })).filter((y) => y.x).sort((p, s) => p.x.codigo.localeCompare(s.x.codigo));
      const dev = ls.some((y) => y.l.fecha_devolucion);
      return `<section style="${i ? 'page-break-before:always' : ''}"><h3>Hoja de responsabilidad No. ${a.numero}${a.estado === 'ANULADA' ? ' · ANULADA' : ''}</h3>
        <div class="cab">${dato('Responsable', a.nombre)}${dato('Unidad organizacional', unidadDe(D, a))}${dato('Puesto', a.puesto)}${dato('DPI (CUI)', a.dpi)}${dato('Código de empleado', e?.codigo)}${dato('Teléfono', e?.telefono)}${dato('Desde', fmt.fechaDia(a.fecha_inicial))}${dato('Hasta', a.fecha_final ? fmt.fechaDia(a.fecha_final) : 'Indefinido')}</div>
        <table class="hr"><thead><tr><th>No.</th><th>Código</th><th>Activo</th><th>Marca y modelo</th><th>Serie / placa</th><th>Ubicación</th><th>Condición</th><th class="n">Costo</th>${dev ? '<th>Devolución</th>' : ''}</tr></thead><tbody>
        ${ls.map(({ l, x }, n) => `<tr><td>${n + 1}</td><td><b>${esc(x.codigo)}</b></td><td>${esc(x.descripcion)}${l.observaciones ? `<br><small>${esc(l.observaciones)}</small>` : ''}</td><td>${esc([x.marca, x.modelo, x.color].filter(Boolean).join(' · '))}</td><td>${esc([x.serie, x.placa].filter(Boolean).join(' · '))}</td><td>${esc(nomUbi(B, x.ubicacion_id))}</td><td>${esc(l.condicion)}</td><td class="n">${fmt.monto(baseC(x))}</td>${dev ? `<td>${l.fecha_devolucion ? `${fmt.fechaDia(l.fecha_devolucion)}${l.condicion_devolucion ? ` · ${esc(l.condicion_devolucion)}` : ''}` : ''}</td>` : ''}</tr>`).join('')}</tbody>
        <tbody><tr class="s"><td colspan="7">Total · ${ls.length} activo(s)</td><td class="n">${fmt.monto(sum(ls.map((y) => baseC(y.x))))}</td>${dev ? '<td></td>' : ''}</tr></tbody></table>
        ${a.observaciones ? `<p><b>Observaciones:</b> ${esc(a.observaciones)}</p>` : ''}
        <div class="fin"><p>Hago constar que recibo los activos descritos en la condición indicada y que quedan bajo mi responsabilidad durante el período señalado. Me comprometo a:</p>
        <ol><li>Darles buen uso y destinarlos únicamente a las labores de la empresa.</li><li>No prestarlos, trasladarlos ni modificarlos sin autorización.</li><li>Informar de inmediato cualquier daño, pérdida o robo.</li><li>Devolverlos al terminar el período, al cambiar de puesto o al finalizar la relación laboral.</li></ol>
        <div class="firmas"><div>${esc(a.nombre)}${a.dpi ? `<br>DPI ${esc(a.dpi)}` : ''}<br>Recibe${a.empleado_id ? '' : ' (encargado de la unidad)'}</div><div>Entrega<br>Encargado de activos fijos</div><div>Autoriza<br>Jefe de la unidad</div></div></div></section>`;
    };
    imprimir('Hoja de responsabilidad', `<h1>Hoja de responsabilidad de activos fijos</h1><h2>Empresa: ${esc(empresaDe(ctx))}</h2>
      <style>.hr{font-size:10.5px}.hr td{vertical-align:top}.hr tr,.fin{break-inside:avoid}.hr small{color:#555}.fin ol{margin:4px 0 0;padding-left:20px}.fin li{margin:2px 0}</style>${lista.map(hoja).join('')}`, { locId: ctx.sel.loc, orgId: ctx.sel.org, horizontal: true });
    return true;
  }
  window.AF_ASIG = { leer, hojas, estadoDe, respondeEn, finLinea, unidadDe, nomEmp, FALTA_611 };

  // ===================== Pantalla =====================
  window.PANTALLAS['af-asignaciones'] = (cont) => {
    const ctx = montar(cont, { titulo: 'Asignación de Activos', icono: 'ti-user-shield', clase: 'bk-movimientos bm-solo cx-rep af-pant af-asg', grupo: 'Activos fijos · Registros' });
    const { sb } = ctx, hoy = fmt.hoy();
    const f = { unidad: '', situacion: '', busca: '' };
    let B = null, D = null, actual = null, N = null, modo = ''; // N: asignación nueva · modo: DEVOLVER o FECHA sobre la elegida
    const activo = (id) => B.activos.find((a) => a.id === id) || null;
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar(id = actual?.id) {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-user-shield'); return; }
      try { D = await leer(ctx); } catch (e) { ctx.filtros(''); ctx.pDet.innerHTML = `<p class="vacio">${esc(e.message === FALTA_611 ? FALTA_611 : errorTxt(e))}</p>`; return; }
      try { B = await base(ctx, { lineas: false }); } catch (e) { return falta(ctx, e); }
      ctx.filtros(`<label class="campo"><span>Unidad organizacional</span><select name="unidad">${opt(D.deps, f.unidad, 'id', (d) => d.nombre, 'TODAS')}</select></label>
        <label class="campo"><span>Situación</span><select name="situacion">${opt([{ v: 'ACTIVAS', t: 'VIGENTES Y PROGRAMADAS' }, { v: 'POR VENCER', t: 'VENCEN EN 30 DÍAS' }, { v: 'TERMINADAS', t: 'FINALIZADAS Y DEVUELTAS' }, { v: 'ANULADA', t: 'ANULADAS' }], f.situacion, 'v', (x) => x.t, 'TODAS')}</select></label>
        <label class="campo"><span>Buscar</span><input type="search" name="busca" value="${esc(f.busca)}" placeholder="Empleado, activo o serie"></label>`, `${btn('nuevo', 'ti-plus', 'Nueva asignación', '', 'primario-sm')}${btn('hojas', 'ti-printer', 'Hojas')}${botonesExp}`);
      actual = D.asig.find((x) => x.id === id) || visibles()[0] || null;
      pintar();
    }
    function visibles() {
      const t = norma(f.busca);
      return D.asig.filter((a) => {
        const e = estadoDe(a, hoy);
        if (f.unidad && String(a.departamento_id) !== f.unidad) return false;
        if (f.situacion === 'ACTIVAS' && !['VIGENTE', 'PROGRAMADA'].includes(e)) return false;
        if (f.situacion === 'POR VENCER' && !porVencer(a, hoy)) return false;
        if (f.situacion === 'TERMINADAS' && !['FINALIZADA', 'DEVUELTA'].includes(e)) return false;
        if (f.situacion === 'ANULADA' && e !== 'ANULADA') return false;
        return !t || norma([a.numero, a.nombre, unidadDe(D, a), a.dpi, ...a.lineas.map((l) => { const x = activo(l.activo_id); return x ? `${x.codigo} ${x.descripcion} ${x.serie || ''} ${x.placa || ''}` : ''; })].join(' ')).includes(t);
      }).sort((x, y) => y.numero - x.numero);
    }
    // Asignación que se cruza con las fechas de la nueva para ese activo.
    function cruce(id, ini, fin) {
      for (const a of D.asig) {
        if (a.estado !== 'VIGENTE') continue;
        for (const l of a.lineas) { const u = finLinea(a, l) || SIN_FIN; if (l.activo_id === id && u >= a.fecha_inicial && u >= ini && a.fecha_inicial <= (fin || SIN_FIN)) return { a, l }; }
      }
      return null;
    }
    const encargo = (id) => D.asig.find((a) => a.lineas.some((l) => l.activo_id === id && respondeEn(a, l, hoy))) || null;

    // ---------- Pintar ----------
    function pintar() {
      ctx.pDet.innerHTML = `<div class="af-dos"><aside class="af-lista" data-lista></aside><section class="af-ficha">${N ? nueva() : actual ? ficha(actual) : ctx.vacio(D.asig.length ? 'Elige una asignación o presiona «Nueva asignación».' : 'Todavía no hay asignaciones. Presiona «Nueva asignación».', 'ti-user-shield')}</section></div>`;
      pintarLista(); if (N) { pintarDisponibles(); pintarElegidos(); }
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    function pintarLista() {
      const vs = visibles(), acargo = new Set(); D.asig.forEach((a) => a.lineas.forEach((l) => { if (respondeEn(a, l, hoy)) acargo.add(l.activo_id); }));
      const vivos = B.activos.filter((a) => a.estado !== 'DADO DE BAJA'), venc = D.asig.filter((a) => porVencer(a, hoy)).length, con = vivos.filter((a) => acargo.has(a.id)).length;
      const dA = (t, xs) => A.detActivos(B, t, xs, A.kFecha(hoy)), dc = window.DETALLE.col, xv = D.asig.filter((a) => porVencer(a, hoy)), delAsig = (a) => B.activos.filter((x) => a.lineas.some((l) => l.activo_id === x.id));
      const dV = venc ? () => ({ titulo: 'Vencen en 30 días', columnas: [dc('No.'), dc('Responsable'), dc('Unidad organizacional'), dc('Fecha final'), dc('Activos', 'numero')], total: [`Total (${venc})`, '', '', '', sum(xv.map((a) => a.lineas.length))],
        filas: xv.map((a) => ({ valores: [String(a.numero), a.nombre, unidadDe(D, a), fmt.fechaDia(a.fecha_final), a.lineas.length], det: dA(`Asignación ${a.numero} · ${a.nombre}`, delAsig(a)) })) }) : null;
      cont.querySelector('[data-lista]').innerHTML = `<div class="ec-kpis af-k3">${kpi('Asignados', con, 'ec-fin', dA('Asignados', vivos.filter((a) => acargo.has(a.id))))}${kpi('Sin asignar', vivos.length - con, '', dA('Sin asignar', vivos.filter((a) => !acargo.has(a.id))))}${kpi('Vencen en 30 días', venc, venc ? 'ec-alerta' : '', dV)}</div>
        <div class="pc-lineas"><table><thead><tr><th>No.</th><th>Responsable</th><th>Período</th><th class="num">Activos</th><th>Estado</th></tr></thead><tbody>
        ${vs.map((a) => `<tr data-reg="${a.id}" class="${!N && a === actual ? 'af-sel' : ''}"><td class="fuerte">${a.numero}</td><td>${esc(a.nombre)}<small>${esc(a.empleado_id ? unidadDe(D, a) : 'Toda la unidad')}</small></td><td>${fmt.fechaDia(a.fecha_inicial)}<small>${a.fecha_final ? `al ${fmt.fechaDia(a.fecha_final)}` : 'Indefinido'}</small></td><td class="num">${a.lineas.length}</td><td>${chapa(estadoDe(a, hoy))}</td></tr>`).join('') || '<tr><td colspan="5" class="tk-vacio">Sin asignaciones con esos filtros.</td></tr>'}</tbody></table></div>`;
    }
    const filaActivo = (x) => `<td class="fuerte">${esc(x.codigo)}</td><td>${esc(x.descripcion)}<small>${esc([nomTipo(B, x.tipo_id), x.marca, x.modelo, x.serie].filter(Boolean).join(' · '))}</small></td>`;
    function ficha(a) {
      const est = estadoDe(a, hoy), e = D.emp(a.empleado_id), pend = a.lineas.filter((l) => !l.fecha_devolucion), viva = est === 'VIGENTE' || est === 'PROGRAMADA';
      const dev = modo === 'DEVOLVER', d = (t, v) => `<div><small>${t}</small><b title="${esc(String(v || ''))}">${esc(String(v || '—'))}</b></div>`;
      const ls = a.lineas.map((l) => ({ l, x: activo(l.activo_id) })).filter((y) => y.x).sort((p, s) => p.x.codigo.localeCompare(s.x.codigo));
      return `<div class="af-form"><div class="cl-banda">Asignación ${a.numero} · ${esc(a.nombre)} ${chapa(est)}</div>
        ${viva && e?.estado === 'BAJA' ? '<p class="af-nota af-aviso"><i class="ti ti-alert-triangle" aria-hidden="true"></i><span>El empleado está dado de baja en Nóminas: registra la devolución o reasigna los activos.</span></p>' : ''}
        ${a.estado === 'ANULADA' ? `<p class="af-nota af-aviso"><i class="ti ti-ban" aria-hidden="true"></i><span>Motivo de la anulación: ${esc(a.motivo_anulacion || '')}</span></p>` : ''}
        <div class="af-res">${d('Unidad organizacional', unidadDe(D, a))}${d('Puesto', a.puesto)}${d('DPI (CUI)', a.dpi)}${d('Desde', fmt.fechaDia(a.fecha_inicial))}${d('Hasta', a.fecha_final ? fmt.fechaDia(a.fecha_final) : 'Indefinido')}${d('Activos', a.lineas.length)}${d('Costo', `Q ${fmt.monto(sum(ls.map((y) => baseC(y.x))))}`)}</div>
        ${a.observaciones ? `<p class="pr-guia">${esc(a.observaciones)}</p>` : ''}
        ${modo ? '' : `<p class="acciones-form">${btn('hoja', 'ti-printer', 'Hoja de responsabilidad', '', 'primario-sm')}${est === 'VIGENTE' && pend.length ? btn('devolver', 'ti-arrow-back-up', 'Registrar devolución') : ''}${a.estado === 'VIGENTE' && pend.length ? btn('fecha', 'ti-calendar-event', 'Cambiar fecha final') : ''}${a.estado === 'VIGENTE' ? btn('anular', 'ti-ban', 'Anular', '', 'secundario-sm rp-peligro') : ''}</p>`}
        ${modo === 'FECHA' ? `<div class="af-tras"><div class="sat-g af-g3"><label class="campo"><span>Fecha final (vacía = indefinida)</span><input type="date" name="m_fin" value="${a.fecha_final || ''}" min="${a.fecha_inicial}"></label><label class="campo sat-ancho"><span>Observaciones</span><input name="m_obs" value="${esc(a.observaciones || '')}"></label></div><p class="acciones-form">${btn('fecha-ok', 'ti-device-floppy', 'Guardar', '', 'primario-sm')}${btn('cancelar', 'ti-x', 'Cancelar')}</p></div>` : ''}
        ${dev ? `<div class="af-tras"><div class="sat-g af-g3"><label class="campo"><span>Fecha de devolución *</span><input type="date" name="d_fecha" value="${hoy}" min="${a.fecha_inicial}" max="${hoy}"></label><p class="pr-guia sat-ancho">Marca los activos que se devuelven y la condición en que se reciben.</p></div><p class="acciones-form">${btn('devolver-ok', 'ti-device-floppy', 'Guardar devolución', '', 'primario-sm')}${btn('cancelar', 'ti-x', 'Cancelar')}</p></div>` : ''}
        <div class="pc-lineas af-asg-det"><table><thead><tr>${dev ? '<th><input type="checkbox" data-todos checked aria-label="Todos"></th>' : ''}<th>Código</th><th>Activo</th><th>Ubicación</th><th>Entrega</th><th>${dev ? 'Se recibe' : 'Devolución'}</th><th>Observaciones</th><th class="num">Costo</th></tr></thead><tbody>
        ${ls.map(({ l, x }) => { const p = dev && !l.fecha_devolucion; return `<tr data-lin="${x.id}">${dev ? `<td>${p ? '<input type="checkbox" data-dv checked aria-label="Devolver">' : ''}</td>` : ''}${filaActivo(x)}<td>${esc(nomUbi(B, x.ubicacion_id) || '—')}</td><td>${esc(l.condicion)}</td>
          <td>${p ? `<select data-dcond aria-label="Condición">${opt(CONDICIONES, l.condicion, 'v', (y) => y.v, null)}</select>` : l.fecha_devolucion ? `${fmt.fechaDia(l.fecha_devolucion)}<small>${esc(l.reasignada_en ? 'Reasignado' : l.condicion_devolucion || '')}</small>` : x.estado === 'DADO DE BAJA' ? marca('DADO DE BAJA') : '—'}</td>
          <td>${p ? '<input data-dobs aria-label="Observaciones de la devolución">' : esc([l.observaciones, l.nota_devolucion].filter(Boolean).join(' · '))}</td><td class="num">${fmt.monto(baseC(x))}</td></tr>`; }).join('')}</tbody></table></div></div>`;
    }
    // Empleados de la unidad primero; los demás quedan aparte porque alguien puede custodiar activos de otra unidad.
    function opcionesEmp() {
      const vivos = D.emps.filter((e) => e.estado !== 'BAJA'), o = (e) => `<option value="${e.id}" ${String(e.id) === N.emp ? 'selected' : ''}>${esc(`${nomEmp(e)}${e.puesto_id ? ` · ${D.puesto(e.puesto_id)}` : ''}`)}</option>`;
      const toda = '<option value="">— Toda la unidad (sin empleado) —</option>';
      if (!N.dep) return `${toda}${vivos.map(o).join('')}`;
      const suyos = vivos.filter((e) => String(e.departamento_id) === N.dep), otros = vivos.filter((e) => String(e.departamento_id) !== N.dep);
      return `${toda}${suyos.length ? `<optgroup label="Empleados de la unidad">${suyos.map(o).join('')}</optgroup>` : ''}${otros.length ? `<optgroup label="Otros empleados">${otros.map(o).join('')}</optgroup>` : ''}`;
    }
    function nueva() {
      const deps = D.deps.filter((d) => d.activo !== false);
      if (!deps.length) return `<p class="vacio">Primero registra las unidades organizacionales en Nóminas, Planillas y RRHH › Catálogos.</p>`;
      return `<form class="af-form" novalidate><div class="cl-banda">Nueva asignación de activos</div>
        <div class="sat-g af-asg-g"><label class="campo"><span>Unidad organizacional *</span><select name="dep">${opt(deps, N.dep, 'id', (d) => d.nombre, 'Elige la unidad')}</select></label>
          <label class="campo"><span>Empleado responsable</span><select name="emp">${opcionesEmp()}</select></label>
          <label class="campo"><span>Fecha inicial *</span><input type="date" name="ini" value="${N.ini}"></label><label class="campo" title="Déjala vacía si es indefinida"><span>Fecha final (opcional)</span><input type="date" name="fin" value="${N.fin}"></label>
          <label class="campo af-asg-o"><span>Observaciones</span><input name="obs" value="${esc(N.obs)}"></label></div>
        <div class="af-asg-2"><div><h4 class="af-h"><i class="ti ti-building-warehouse" aria-hidden="true"></i> Activos disponibles</h4>
          <div class="af-asg-b"><input type="search" name="n_busca" value="${esc(N.busca)}" placeholder="Código, descripción, marca o serie" aria-label="Buscar activo"><select name="n_tipo" aria-label="Tipo de activo">${opt(B.tipos, N.tipo, 'id', (t) => t.nombre, 'Todos los tipos')}</select><label><input type="checkbox" name="n_libres" ${N.libres ? 'checked' : ''}> Solo sin asignar</label></div>
          <div class="pc-lineas" data-disp></div></div>
          <div><h4 class="af-h" data-eleg-t></h4><div class="pc-lineas" data-eleg></div></div></div>
        <p class="acciones-form">${btn('guardar', 'ti-device-floppy', 'Guardar asignación', '', 'primario-sm')}${btn('cancelar', 'ti-x', 'Cancelar')}</p></form>`;
    }
    function pintarDisponibles() {
      const c = cont.querySelector('[data-disp]'); if (!c) return;
      const t = norma(N.busca).split(/\s+/).filter(Boolean);
      const xs = B.activos.filter((x) => {
        if (x.estado === 'DADO DE BAJA' || N.items.has(x.id) || (N.tipo && String(x.tipo_id) !== N.tipo) || (N.libres && cruce(x.id, N.ini || hoy, N.fin))) return false;
        const s = norma([x.codigo, x.descripcion, x.marca, x.modelo, x.serie, x.placa].join(' ')); return t.every((p) => s.includes(p));
      });
      c.innerHTML = `<table><thead><tr><th>Código</th><th>Activo</th><th>A cargo de</th><th></th></tr></thead><tbody>${xs.slice(0, 300).map((x) => { const a = encargo(x.id); return `<tr data-act="${x.id}" tabindex="0" title="Agregar">${filaActivo(x)}<td>${a ? `${esc(a.nombre)}<small>Asignación ${a.numero}</small>` : esc(nomRes(B, x.responsable_id) || '—')}</td><td><i class="ti ti-plus" aria-hidden="true"></i></td></tr>`; }).join('') || '<tr><td colspan="4" class="tk-vacio">Sin activos con esos filtros.</td></tr>'}${xs.length > 300 ? `<tr><td colspan="4" class="tk-vacio">Se muestran 300 de ${xs.length}: usa la búsqueda.</td></tr>` : ''}</tbody></table>`;
    }
    function pintarElegidos() {
      const c = cont.querySelector('[data-eleg]'); if (!c) return;
      cont.querySelector('[data-eleg-t]').innerHTML = `<i class="ti ti-user-check" aria-hidden="true"></i> Activos por asignar · ${N.items.size}`;
      c.innerHTML = `<table><thead><tr><th>Código</th><th>Activo</th><th>Condición</th><th>Observaciones</th><th></th></tr></thead><tbody>${[...N.items].map(([id, v]) => { const x = activo(id), cr = cruce(id, N.ini || hoy, N.fin); return `<tr data-eli="${id}"><td class="fuerte">${esc(x.codigo)}</td><td>${esc(x.descripcion)}${cr ? `<small class="af-asg-cr">Lo tiene ${esc(cr.a.nombre)} (asignación ${cr.a.numero})</small>` : `<small>${esc([x.marca, x.modelo, x.serie].filter(Boolean).join(' · '))}</small>`}</td>
        <td><select data-cond aria-label="Condición">${opt(CONDICIONES, v.condicion, 'v', (y) => y.v, null)}</select></td><td><input data-obs value="${esc(v.observaciones)}" aria-label="Observaciones" placeholder="Accesorios, detalles…"></td><td><button type="button" class="boton secundario-sm" data-quitar title="Quitar" aria-label="Quitar"><i class="ti ti-x" aria-hidden="true"></i></button></td></tr>`; }).join('') || '<tr><td colspan="5" class="tk-vacio">Haz clic en los activos de la izquierda para agregarlos.</td></tr>'}</tbody></table>`;
    }

    // ---------- Acciones ----------
    const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args); if (error) throw error; return data; };
    const acciones = {
      nuevo() { N = { dep: f.unidad, emp: '', ini: hoy, fin: '', obs: '', items: new Map(), busca: '', tipo: '', libres: true }; modo = ''; pintar(); },
      cancelar() { N = null; modo = ''; pintar(); },
      async guardar() {
        if (!N.dep) throw new Error('Elige la unidad organizacional');
        if (!N.ini) throw new Error('Escribe la fecha inicial');
        if (N.fin && N.fin < N.ini) throw new Error('La fecha final no puede ser antes de la inicial');
        if (!N.items.size) throw new Error('Elige al menos un activo');
        const cs = [...N.items.keys()].map((id) => ({ id, c: cruce(id, N.ini, N.fin) })).filter((x) => x.c);
        const mal = cs.find((x) => x.c.a.fecha_inicial >= N.ini);
        if (mal) throw new Error(`El activo ${activo(mal.id).codigo} está a cargo de ${mal.c.a.nombre} en esas fechas (asignación ${mal.c.a.numero}, ${periodo(mal.c.a)})`);
        if (cs.length && !confirm(`${cs.length} activo(s) están a cargo de otra persona:\n${cs.slice(0, 8).map((x) => `${activo(x.id).codigo} · ${x.c.a.nombre}`).join('\n')}${cs.length > 8 ? '\n…' : ''}\n\n¿Reasignarlos? El responsable anterior termina el ${fmt.fechaDia(menosDia(N.ini))}.`)) return;
        const r = await rpc('af_asignar', { p_loc: ctx.sel.loc, p_departamento: Number(N.dep), p_empleado: Number(N.emp) || null, p_inicio: N.ini, p_fin: N.fin || null, p_observaciones: N.obs, p_activos: [...N.items].map(([id, v]) => ({ id, ...v })), p_reasignar: cs.length > 0 });
        window.FIN.aviso(`Asignación ${r.numero} registrada`); N = null; Object.assign(f, { unidad: '', situacion: '', busca: '' }); await cargar(r.id);
      },
      hoja() { return hojas(ctx, B, D, [actual]); },
      hojas() { return hojas(ctx, B, D, visibles().filter((a) => a.estado !== 'ANULADA').sort((x, y) => unidadDe(D, x).localeCompare(unidadDe(D, y)) || x.nombre.localeCompare(y.nombre))); },
      devolver() { modo = 'DEVOLVER'; pintar(); },
      fecha() { modo = 'FECHA'; pintar(); },
      async 'devolver-ok'() {
        const xs = [...cont.querySelectorAll('tr[data-lin]')].filter((t) => t.querySelector('[data-dv]')?.checked).map((t) => ({ id: Number(t.dataset.lin), condicion: t.querySelector('[data-dcond]').value, observaciones: t.querySelector('[data-dobs]').value }));
        if (!xs.length) throw new Error('Marca los activos que se devuelven');
        await rpc('af_asignacion_devolver', { p_id: actual.id, p_fecha: cont.querySelector('[name=d_fecha]').value || null, p_activos: xs });
        window.FIN.aviso(`Devolución registrada: ${xs.length} activo(s)`); modo = ''; await cargar();
      },
      async 'fecha-ok'() {
        await rpc('af_asignacion_modificar', { p_id: actual.id, p_fin: cont.querySelector('[name=m_fin]').value || null, p_observaciones: cont.querySelector('[name=m_obs]').value });
        window.FIN.aviso('Asignación actualizada'); modo = ''; await cargar();
      },
      async anular() {
        const m = prompt(`Motivo para anular la asignación ${actual.numero}:`); if (m === null) return;
        if (!m.trim()) throw new Error('Escribe el motivo de la anulación');
        await rpc('af_asignacion_anular', { p_id: actual.id, p_motivo: m }); window.FIN.aviso('Asignación anulada'); modo = ''; await cargar();
      }
    };
    const cfg = () => ({ titulo: 'Asignación de Activos', orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Asignaciones', archivo: 'asignacion_activos', parametros: [`Empresa: ${empresaDe(ctx)}`, `Unidad organizacional: ${f.unidad ? D.dep(Number(f.unidad))?.nombre : 'todas'}`],
      columnas: [col('No.', 'texto', 7), col('Responsable', 'texto', 30), col('Unidad organizacional', 'texto', 24), col('Desde', 'texto', 11), col('Hasta', 'texto', 11), col('Estado', 'texto', 12), col('Código', 'texto', 11), col('Activo', 'texto', 34), col('Serie', 'texto', 16), col('Condición', 'texto', 10), col('Devolución', 'texto', 11), col('Costo', 'monto', 14)],
      filas: visibles().flatMap((a) => a.lineas.map((l) => { const x = activo(l.activo_id); return { valores: [String(a.numero), a.nombre, unidadDe(D, a), fmt.fechaDia(a.fecha_inicial), a.fecha_final ? fmt.fechaDia(a.fecha_final) : 'Indefinido', estadoDe(a, hoy), x?.codigo || '', x?.descripcion || '', x?.serie || '', l.condicion, l.fecha_devolucion ? fmt.fechaDia(l.fecha_devolucion) : '', x ? baseC(x) : 0] }; })) });

    const agregar = (tr) => { N.items.set(Number(tr.dataset.act), { condicion: 'BUENO', observaciones: '' }); pintarDisponibles(); pintarElegidos(); };
    cont.addEventListener('change', (e) => {
      const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') { actual = null; N = null; modo = ''; f.unidad = ''; f.busca = ''; return cargar(null); }
      const n = e.target.name, v = e.target.value;
      if (['unidad', 'situacion'].includes(n)) { f[n] = v; if (N) return pintarLista(); const vs = visibles(); if (!vs.includes(actual)) { actual = vs[0] || null; modo = ''; } return pintar(); }
      if (e.target.matches('[data-todos]')) return cont.querySelectorAll('[data-dv]').forEach((x) => { x.checked = e.target.checked; });
      if (!N) return;
      const li = e.target.closest('[data-eli]'); if (li) { if (e.target.matches('[data-cond]')) N.items.get(Number(li.dataset.eli)).condicion = v; return; }
      const s = cont.querySelector('select[name=emp]');
      if (n === 'dep') { N.dep = v; if (N.emp && String(D.emp(Number(N.emp))?.departamento_id) !== v) N.emp = ''; s.innerHTML = opcionesEmp(); }
      if (n === 'emp') { N.emp = v; const d = D.emp(Number(v))?.departamento_id; if (!N.dep && d) { N.dep = String(d); cont.querySelector('select[name=dep]').value = N.dep; s.innerHTML = opcionesEmp(); } }
      if (n === 'ini' || n === 'fin') { N[n] = v; pintarDisponibles(); pintarElegidos(); }
      if (n === 'n_tipo') { N.tipo = v; pintarDisponibles(); }
      if (n === 'n_libres') { N.libres = e.target.checked; pintarDisponibles(); }
    });
    cont.addEventListener('input', (e) => {
      if (e.target.name === 'busca') { f.busca = e.target.value; return pintarLista(); }
      if (!N) return;
      if (e.target.name === 'obs') N.obs = e.target.value;
      if (e.target.name === 'n_busca') { N.busca = e.target.value; pintarDisponibles(); }
      if (e.target.matches('[data-obs]')) N.items.get(Number(e.target.closest('[data-eli]').dataset.eli)).observaciones = e.target.value;
    });
    cont.addEventListener('submit', (e) => e.preventDefault());
    cont.addEventListener('keydown', (e) => { const tr = e.target.closest?.('tr[data-act]'); if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); agregar(tr); } });
    cont.addEventListener('click', async (e) => {
      const tr = e.target.closest('tr[data-reg]');
      if (tr) { if (N?.items.size && !confirm('¿Descartar la asignación que estás registrando?')) return; N = null; modo = ''; actual = D.asig.find((a) => a.id === Number(tr.dataset.reg)); return pintar(); }
      const ac = e.target.closest('tr[data-act]'); if (ac && N) return agregar(ac);
      const qt = e.target.closest('[data-quitar]'); if (qt && N) { N.items.delete(Number(qt.closest('[data-eli]').dataset.eli)); pintarDisponibles(); return pintarElegidos(); }
      const ex = e.target.closest('[data-exp]'); if (ex) return exportar(cfg(), ex.dataset.exp, false);
      const b = e.target.closest('[data-accion]'); if (!b || !acciones[b.dataset.accion]) return;
      b.disabled = true;
      try { await acciones[b.dataset.accion](); } catch (er) { window.FIN.aviso(errorTxt(er)); } finally { b.disabled = false; }
    });
    iniciar();
  };
})();
