// Activos fijos · Procesos y reportes (script 399). Usa las funciones comunes de window.AF (activos_fijos.js).
//   Depreciación mensual: calcula la cuota contable (según el método) y la fiscal (línea recta, art. 28 de la Ley del ISR) de
//   cada activo, muestra la partida por tipo (gasto contra depreciación acumulada) y la aplica; el último mes se puede reversar.
//   Cada tipo se abre para ver sus activos y cada activo muestra su cálculo; la contabilización se ve integrada (por cuenta) o detallada (por activo).
//   Cierre de activos: cierra el mes con la fotografía de saldos; un mes cerrado ya no acepta movimientos; reapertura con motivo.
//   Reportes: inventario de activos, depreciación acumulada (mensual y contable contra fiscal) y activos por ubicación con la
//   tarjeta de responsabilidad. PDF, Excel y gráficas.
(function () {
  const { esc } = window.UI;
  const { montar, fmt, imprimir } = window.BANCOS;
  const A = window.AF;
  const { MES, r2, num, sum, q, col, kpi, errorTxt, empresaDe, falta, marca, btn, botonesExp, opt, tabla, exportar, mk, deK, kFecha, nomK, finMes, baseC, acumulado, cuota, situacion, base, aplicadas, aplicadaK, ultimaK, cerradoK, nomTipo, nomUbi, nomRes, generarPartida, anularPartida, cuentas, leerTodo } = A;
  const G = () => window.GRAFICAS;
  window.PANTALLAS = window.PANTALLAS || {};
  const VERDE_OLIVA = '#6b7a25', GRIS = '#9ca3af';
  const anios = (B) => { const h = new Date().getFullYear(); const xs = new Set([h, h - 1, ...B.activos.map((a) => Number(String(a.fecha_compra).slice(0, 4)))]); return [...xs].filter((x) => x > 1990 && x <= h + 1).sort((a, b) => b - a); };
  const selAnioMes = (B, f, conMes = true) => `<label class="campo"><span>Año</span><select name="anio">${anios(B).map((x) => `<option ${x === f.anio ? 'selected' : ''}>${x}</option>`).join('')}</select></label>${conMes ? `<label class="campo"><span>Mes</span><select name="mes">${MES.map((m, i) => `<option value="${i + 1}" ${i + 1 === f.mes ? 'selected' : ''}>${m}</option>`).join('')}</select></label>` : ''}`;
  // Activos que existen al final del mes k (comprados y no dados de baja).
  const existeEn = (a, k) => kFecha(a.fecha_compra) <= k && !(a.fecha_baja && kFecha(a.fecha_baja) <= k);

  // ===================== Depreciación mensual =====================
  window.PANTALLAS['af-depreciacion'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Depreciación mensual', icono: 'ti-calendar-dollar', clase: 'bk-movimientos bm-solo cx-rep pr-rep af-proc', grupo: 'Activos fijos · Procesos' });
    const { sb } = ctx;
    let B = null, C = null, f = null, vista = 'RESUMEN', R = null, cfg = null, conta = 'INTEGRADA', cfgC = null, turno = 0;
    const abiertos = new Set();
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-calendar-dollar'); return; }
      try { [B, C] = await Promise.all([base(ctx), cuentas(ctx)]); } catch (e) { return falta(ctx, e); }
      if (!f) { const u = ultimaK(B), k = u >= 0 ? u + 1 : kFecha(fmt.hoy()) - 1; f = deK(k); }
      ctx.filtros(`${selAnioMes(B, f)}<label class="campo"><span>Vista</span><select name="vista">${opt([{ v: 'RESUMEN', t: 'RESUMEN POR TIPO' }, { v: 'DETALLE', t: 'DETALLE POR ACTIVO' }], vista, 'v', (x) => x.t, null)}</select></label>`, `<span data-acc></span>${botonesExp}`);
      await calcular();
    }
    async function calcular() {
      const mio = ++turno, k = mk(f.anio, f.mes), dep = aplicadaK(B, k);
      let filas = [], P = null;
      if (dep) {
        const ls = await leerTodo(() => sb.from('af_depreciacion_lineas').select('*').eq('depreciacion_id', dep.id).order('id'));
        filas = ls.map((l) => { const a = B.activos.find((x) => x.id === l.activo_id) || {}; return { a, c: num(l.contable), f: num(l.fiscal), antes: r2(num(l.acumulada_contable) - num(l.contable)), acum: num(l.acumulada_contable), acumF: num(l.acumulada_fiscal), libros: num(l.valor_libros) }; });
        // La partida que está en Contabilidad, con las cuentas que usó.
        if (dep.partida_id) {
          const [p, l] = await Promise.all([sb.from('partidas').select('id, numero, estado').eq('id', dep.partida_id).maybeSingle(), sb.from('partida_lineas').select('id, concepto, debe, haber, cuentas(codigo, nombre)').eq('partida_id', dep.partida_id).order('id')]);
          if (p.data && l.data?.length) P = { ...p.data, lineas: l.data.map((x) => ({ cuenta: x.cuentas?.codigo || '', nombre: x.cuentas?.nombre || '', concepto: x.concepto, debe: num(x.debe), haber: num(x.haber) })) };
        }
      } else {
        B.activos.filter((a) => existeEn(a, k)).forEach((a) => {
          const ac = acumulado(a, B.L, k - 1), cq = cuota(a, k, ac);
          if (cq.c > 0 || cq.f > 0) filas.push({ a, c: cq.c, f: cq.f, antes: ac.c, acum: r2(ac.c + cq.c), acumF: r2(ac.f + cq.f), libros: r2(baseC(a) - ac.c - cq.c) });
        });
      }
      filas.sort((x, y) => String(x.a.codigo).localeCompare(String(y.a.codigo)));
      const porTipo = new Map();
      filas.forEach((r) => { const t = B.tipo(r.a.tipo_id) || { id: 0, nombre: 'SIN TIPO' }; const x = porTipo.get(t.id) || { t, n: 0, c: 0, f: 0 }; x.n++; x.c += r.c; x.f += r.f; porTipo.set(t.id, x); });
      const L = [];
      [...porTipo.values()].forEach((x) => {
        L.push({ tipo: x.t.id, cuenta: C.de(x.t, 'cuenta_gasto', 'AF_GASTO_DEPRECIACION'), concepto: `Depreciación ${x.t.nombre.toLowerCase()} ${MES[f.mes - 1].toLowerCase()} ${f.anio}`, debe: r2(x.c), haber: 0, falta: `gasto por depreciación (${x.t.nombre})` });
      });
      [...porTipo.values()].forEach((x) => {
        L.push({ tipo: x.t.id, cuenta: C.de(x.t, 'cuenta_dep_acum', 'DEPRECIACION_ACUM'), concepto: `Dep. acumulada ${x.t.nombre.toLowerCase()} ${MES[f.mes - 1].toLowerCase()} ${f.anio}`, debe: 0, haber: r2(x.c), falta: `depreciación acumulada (${x.t.nombre})` });
      });
      if (mio !== turno) return;
      const fuera = B.activos.filter((a) => existeEn(a, k) && !filas.some((r) => r.a.id === a.id));
      R = { k, dep, P, filas, porTipo: [...porTipo.values()], L, fuera, totC: r2(sum(filas.map((r) => r.c))), totF: r2(sum(filas.map((r) => r.f))) };
      pintar();
    }
    function bloqueo() {
      const k = R.k, u = ultimaK(B);
      if (cerradoK(B, k)) return `El mes de ${nomK(k)} está cerrado.`;
      if (R.dep) return null;
      if (u > k) return `Ya se aplicó ${nomK(u)}: no se puede aplicar un mes anterior.`;
      if (u >= 0 && u < k - 1) return `Falta aplicar ${nomK(u + 1)}: los meses se aplican en orden.`;
      if (k > kFecha(fmt.hoy())) return 'No se puede depreciar un mes que todavía no empieza.';
      if (!R.filas.length) return 'Ningún activo se deprecia en este mes.';
      return null;
    }
    const tipoDe = (r) => B.tipo(r.a.tipo_id)?.id || 0, nomCta = (c) => C.lista.find((x) => x.codigo === c)?.nombre || '';
    const deTipo = (id) => R.filas.filter((r) => tipoDe(r) === id);
    // Líneas por tipo; si ya hay partida, con la cuenta que se usó al generarla.
    const lineasTipo = () => R.L.map((l) => { const p = R.P?.lineas.find((x) => x.concepto === l.concepto && (x.debe > 0) === (l.debe > 0)); return { ...l, cuenta: p ? p.cuenta : l.cuenta, nombre: (p && p.nombre) || nomCta(p ? p.cuenta : l.cuenta) || l.concepto }; });
    // Contabilización: integrada (un renglón por cuenta) o detallada (cada cuenta con los activos que la forman).
    function contabilizacion() {
      const det = conta === 'DETALLADA', m = new Map();
      (det || !R.P ? lineasTipo() : R.P.lineas).forEach((l) => {
        const lado = l.debe > 0 ? 'D' : 'H', key = `${lado}|${l.cuenta || l.falta}`; const g = m.get(key) || { lado, cuenta: l.cuenta, nombre: l.nombre || l.concepto, v: 0, xs: [] };
        g.v += lado === 'D' ? l.debe : l.haber; if (det) g.xs.push(...deTipo(l.tipo).filter((r) => r.c > 0)); m.set(key, g);
      });
      return [...m.values()].filter((g) => g.v > 0.004).sort((x, y) => (x.lado < y.lado ? -1 : x.lado > y.lado ? 1 : 0));
    }
    const COL_DET = () => [col('Código', 'texto', 13), col('Activo', 'texto', 36), col('Base', 'monto', 14), col('Acum. anterior', 'monto', 14), col('Contable', 'monto', 13), col('Fiscal', 'monto', 13), col('Acum. nueva', 'monto', 14), col('Libros', 'monto', 14)];
    const filaDet = (r) => [r.a.codigo || '', r.a.descripcion || '', baseC(r.a), r.antes, r.c, r.f, r.acum, r.libros];
    const totDet = (xs, txt) => ['', txt, r2(sum(xs.map((r) => baseC(r.a)))), r2(sum(xs.map((r) => r.antes))), r2(sum(xs.map((r) => r.c))), r2(sum(xs.map((r) => r.f))), r2(sum(xs.map((r) => r.acum))), r2(sum(xs.map((r) => r.libros)))];
    const botonAct = (r) => `<button type="button" class="af-ver" data-act="${r.a.id}" title="Ver el detalle del activo">${esc(r.a.codigo || '—')}</button>`;
    function tablaTipos() {
      const n = (v) => `<td class="num${v < 0 ? ' pc-rojo' : ''}">${fmt.monto(v)}</td>`;
      return `<div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table class="af-tipos"><thead><tr><th>Tipo de activo</th><th class="num">Activos</th><th class="num">Contable</th><th class="num">Fiscal (ISR)</th><th class="num">Diferencia</th></tr></thead><tbody>${R.porTipo.map((x) => { const ab = abiertos.has(x.t.id), xs = ab ? deTipo(x.t.id) : []; return `<tr class="af-t${ab ? ' af-ab' : ''}" data-tipo="${x.t.id}"><td><button type="button" class="af-abre" aria-expanded="${ab}" title="${ab ? 'Ocultar' : 'Ver'} los activos"><i class="ti ti-chevron-${ab ? 'down' : 'right'}" aria-hidden="true"></i> ${esc(x.t.nombre)}</button></td><td class="num">${x.n}</td>${n(r2(x.c))}${n(r2(x.f))}${n(r2(x.c - x.f))}</tr>${ab ? `<tr class="af-sub-t"><td colspan="5"><table><thead><tr>${COL_DET().map((c) => `<th class="${c.tipo === 'texto' ? '' : 'num'}">${c.titulo}</th>`).join('')}</tr></thead><tbody>${xs.map((r) => `<tr><td>${botonAct(r)}</td><td>${esc(r.a.descripcion || '')}</td>${filaDet(r).slice(2).map(n).join('')}</tr>`).join('')}</tbody></table></td></tr>` : ''}`; }).join('') || '<tr><td colspan="5" class="tk-vacio">Ningún activo se deprecia en este mes.</td></tr>'}
        ${R.porTipo.length ? `<tr class="pr-t"><td>Total</td><td class="num">${R.filas.length}</td>${n(R.totC)}${n(R.totF)}${n(r2(R.totC - R.totF))}</tr>` : ''}</tbody></table></div>`;
    }
    function tablaConta() {
      const gs = contabilizacion(), det = conta === 'DETALLADA', deb = r2(sum(gs.filter((g) => g.lado === 'D').map((g) => g.v))), hab = r2(sum(gs.filter((g) => g.lado === 'H').map((g) => g.v)));
      const n = (g, v) => `<td class="num">${g.lado === 'D' ? fmt.monto(v) : ''}</td><td class="num">${g.lado === 'H' ? fmt.monto(v) : ''}</td>`;
      cfgC = { titulo: `Contabilización de la depreciación · ${nomK(R.k)}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Contabilizacion', archivo: `contabilizacion_depreciacion_${f.anio}_${String(f.mes).padStart(2, '0')}_${conta.toLowerCase()}`,
        parametros: [`Empresa: ${empresaDe(ctx)}`, `Fecha: ${fmt.fechaDia(finMes(R.k))}`, R.P ? `Partida PD-${R.P.numero}` : 'Sin partida en Contabilidad', det ? 'Detallada por activo' : 'Integrada por cuenta'], columnas: [col('Cuenta', 'texto', 18), col(det ? 'Cuenta / activo' : 'Nombre de la cuenta', 'texto', 50), col('Debe', 'monto', 16), col('Haber', 'monto', 16)],
        filas: gs.length ? [...gs.flatMap((g) => { const v = (x) => (g.lado === 'D' ? [r2(x), ''] : ['', r2(x)]); return [{ valores: [g.cuenta || 'Sin cuenta', g.nombre, ...v(g.v)], tipo: det ? 'subtotal' : undefined }, ...(det ? g.xs.map((r) => ({ valores: [r.a.codigo || '', `   ${r.a.descripcion || ''}`, ...v(r.c)] })) : [])]; }), { valores: ['', 'Total', deb, hab], tipo: 'total' }] : [] };
      return `<div class="pc-lineas cx-tabla iv-tabla pr-tabla"><table><thead><tr><th>Cuenta</th><th>${det ? 'Cuenta y activos' : 'Nombre de la cuenta'}</th><th class="num">Debe</th><th class="num">Haber</th></tr></thead><tbody>
        ${gs.map((g) => `<tr class="${det ? 'pr-s' : ''}"><td class="fuerte ${g.cuenta ? '' : 'pc-rojo'}">${esc(g.cuenta || 'Sin cuenta')}</td><td class="iv-nom ${g.lado === 'H' ? 'af-haber' : ''}"><div>${esc(g.nombre)}</div></td>${n(g, g.v)}</tr>${det ? g.xs.map((r) => `<tr><td>${botonAct(r)}</td><td class="iv-nom ${g.lado === 'H' ? 'af-haber' : ''}"><div>${esc(r.a.descripcion || '')}</div></td>${n(g, r.c)}</tr>`).join('') : ''}`).join('') || '<tr><td colspan="4" class="tk-vacio">Sin movimiento contable en este mes.</td></tr>'}
        </tbody><tfoot><tr><td colspan="2">${gs.length && Math.abs(deb - hab) < 0.005 ? '<span class="pc-marca aprobada">Cuadrada</span>' : ''}</td><td class="num">${fmt.monto(deb)}</td><td class="num">${fmt.monto(hab)}</td></tr></tfoot></table></div>
        ${R.P && Math.abs(deb - r2(sum(R.P.lineas.map((l) => l.debe)))) >= 0.01 ? '<p class="af-nota"><i class="ti ti-alert-triangle" aria-hidden="true"></i> La partida de Contabilidad se modificó después de aplicar: su total no es el de los activos.</p>' : ''}`;
    }
    // Ficha del activo: datos, cálculo del mes, su contabilización y los meses aplicados.
    function verActivo(id) {
      const r = R.filas.find((x) => x.a.id === id); if (!r) return;
      const a = r.a, met = B.metodos.find((m) => m.codigo === a.metodo_codigo)?.nombre || a.metodo_codigo || '', ls = lineasTipo().filter((l) => l.tipo === tipoDe(r)), hist = (B.L.get(a.id) || []).slice().sort((x, y) => y.k - x.k), volver = document.activeElement;
      const dato = (t2, v) => (v || v === 0 ? `<div><small>${t2}</small><b>${esc(String(v))}</b></div>` : ''), m = fmt.monto, res = num(a.valor_residual);
      const mini = (cab, fs2) => `<table class="af-mini"><thead><tr>${cab.map((c, i) => `<th class="${i ? 'num' : ''}">${c}</th>`).join('')}</tr></thead><tbody>${fs2.map((x) => `<tr>${x.map((c, i) => `<td class="${i ? 'num' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      const v = document.createElement('div'); v.className = 'modal-velo'; v.innerHTML = `<div class="modal af-modal" data-color="oliva" role="dialog" aria-modal="true" aria-labelledby="af-m-t"><header class="modal-cab"><h2 id="af-m-t">${esc(a.codigo || '')} · ${esc(a.descripcion || '')}</h2><button type="button" class="icono-boton" data-cerrar aria-label="Cerrar"><i class="ti ti-x" aria-hidden="true"></i></button></header>
        <div class="af-m-c"><div class="af-res">${dato('Tipo', nomTipo(B, a.tipo_id))}${dato('Fecha de compra', a.fecha_compra && fmt.fechaDia(a.fecha_compra))}${dato('Inicio de uso', a.fecha_inicio_uso && fmt.fechaDia(a.fecha_inicio_uso))}${dato('Método', met)}${dato('Vida útil', `${num(a.vida_util_meses)} meses`)}${dato('Contable / fiscal', `${num(a.pct_contable)} % / ${num(a.pct_fiscal)} %`)}${dato('Marca y modelo', [a.marca, a.modelo].filter(Boolean).join(' '))}${dato('Serie', a.serie)}${dato('Placa', a.placa)}${dato('Ubicación', nomUbi(B, a.ubicacion_id))}${dato('Responsable', nomRes(B, a.responsable_id))}${dato('Centro de costo', A.nomCen(B, a.centro_costo_id))}</div>
          <div class="af-m-g"><section><h4 class="af-h"><i class="ti ti-calculator" aria-hidden="true"></i> Cálculo de ${nomK(R.k)}</h4>${mini(['', 'Contable', 'Fiscal (ISR)'], [['Costo y gastos', m(A.baseF(a)), m(A.baseF(a))], ...(num(a.revaluacion) ? [['Revaluación', m(num(a.revaluacion)), '']] : []), ...(res ? [['Valor residual', m(res), '']] : []), ['Acumulada anterior', m(r.antes), m(r2(r.acumF - r.f))], ['<b>Depreciación del mes</b>', `<b>${m(r.c)}</b>`, `<b>${m(r.f)}</b>`], ['Acumulada nueva', m(r.acum), m(r.acumF)], ['Valor en libros', m(r.libros), m(r2(A.baseF(a) - r.acumF))]])}
            <h4 class="af-h"><i class="ti ti-book-2" aria-hidden="true"></i> Contabilización</h4>${r.c > 0 ? mini(['Cuenta', 'Debe', 'Haber'], ls.map((l) => [`${l.cuenta ? esc(l.cuenta) : '<span class="pc-rojo">Sin cuenta</span>'} · ${esc(l.nombre)}`, l.debe ? m(r.c) : '', l.haber ? m(r.c) : ''])) : '<p class="tk-tenue">Sin movimiento contable: solo deprecia para el ISR.</p>'}</section>
          <section><h4 class="af-h"><i class="ti ti-history" aria-hidden="true"></i> Meses aplicados (${hist.length})</h4><div class="af-m-h">${hist.length ? mini(['Mes', 'Contable', 'Fiscal', 'Acumulada'], hist.map((x) => [nomK(x.k), m(x.c), m(x.f), m(acumulado(a, B.L, x.k).c)])) : '<p class="tk-tenue">Todavía no tiene meses aplicados en el sistema.</p>'}</div></section></div></div></div>`;
      const cerrar = () => { document.removeEventListener('keydown', tecla); v.remove(); if (volver?.isConnected) volver.focus(); };
      const tecla = (e) => { if (!cont.isConnected || e.key === 'Escape') cerrar(); };
      v.addEventListener('click', (e) => { if (e.target === v || e.target.closest('[data-cerrar]')) cerrar(); }); document.addEventListener('keydown', tecla); document.body.append(v); v.querySelector('[data-cerrar]').focus();
    }
    function pintar() {
      const y = cont.querySelector('.af-dep-g > div .pc-lineas')?.scrollTop || 0, bl = bloqueo(), d = R.dep, ultimo = d && mk(d.anio, d.mes) === ultimaK(B);
      const acc = cont.querySelector('[data-acc]');
      if (acc) acc.innerHTML = ctx.sel.loc ? (d ? (ultimo && !cerradoK(B, R.k) ? btn('reversar', 'ti-arrow-back-up', 'Reversar', '', 'secundario-sm rp-peligro') : '') : `<label class="pc-check"><input type="checkbox" data-partida checked> Generar partida</label>${btn('aplicar', 'ti-player-play', 'Aplicar y generar partida', bl ? 'disabled' : '', 'primario-sm')}`) : '';
      const sinCta = R.L.filter((l) => !l.cuenta);
      const cols = vista === 'RESUMEN'
        ? [col('Tipo de activo', 'texto', 34), col('Activos', 'numero', 9), col('Contable', 'monto', 15), col('Fiscal (ISR)', 'monto', 15), col('Diferencia', 'monto', 14)]
        : [col('Código', 'texto', 11), col('Activo', 'texto', 34), col('Tipo', 'texto', 20), col('Base', 'monto', 14), col('Acum. anterior', 'monto', 14), col('Contable', 'monto', 13), col('Fiscal', 'monto', 13), col('Acum. nueva', 'monto', 14), col('Libros', 'monto', 14)];
      const filas = vista === 'RESUMEN'
        ? [...R.porTipo.map((x) => ({ valores: [x.t.nombre, x.n, r2(x.c), r2(x.f), r2(x.c - x.f)] })), { tipo: 'total', valores: ['Total', R.filas.length, R.totC, R.totF, r2(R.totC - R.totF)] }]
        : [...R.filas.map((r) => ({ valores: [r.a.codigo, r.a.descripcion, nomTipo(B, r.a.tipo_id), baseC(r.a), r.antes, r.c, r.f, r.acum, r.libros] })), { tipo: 'total', valores: [`Total · ${R.filas.length} activo(s)`, '', '', '', '', R.totC, R.totF, '', ''] }];
      const conDet = vista === 'RESUMEN' && R.porTipo.some((x) => abiertos.has(x.t.id));
      const filasDet = conDet ? [...R.porTipo.flatMap((x) => { const xs = deTipo(x.t.id); return abiertos.has(x.t.id) ? [{ valores: [`${x.t.nombre} (${x.n})`], tipo: 'grupo', combinar: true }, ...xs.map((r) => ({ valores: filaDet(r) })), { valores: totDet(xs, `Total ${x.t.nombre.toLowerCase()}`), tipo: 'subtotal' }] : [{ valores: totDet(xs, `${x.t.nombre} (${x.n})`), tipo: 'subtotal' }]; }), { valores: totDet(R.filas, `Total · ${R.filas.length} activo(s)`), tipo: 'total' }] : null;
      cfg = { titulo: `Depreciación de ${nomK(R.k)}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Depreciacion', archivo: `depreciacion_${f.anio}_${String(f.mes).padStart(2, '0')}`, parametros: [`Empresa: ${empresaDe(ctx)}`, `Mes: ${nomK(R.k)}`, `Estado: ${d ? 'APLICADA' : 'SIN APLICAR'}`, `Vista: ${conDet ? 'por tipo con sus activos' : vista === 'RESUMEN' ? 'por tipo' : 'por activo'}`], columnas: conDet ? COL_DET() : cols, filas: filasDet || filas,
        graficas: [G().barras('Depreciación contable del mes por tipo', R.porTipo.map((x) => ({ etiqueta: x.t.nombre, valor: r2(x.c), texto: fmt.monto(x.c) })), VERDE_OLIVA)] };
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico af-dep">
        <div class="ec-kpis">${kpi('Activos que deprecian', R.filas.length)}${kpi('Depreciación contable', q(R.totC), 'ec-fin')}${kpi('Depreciación fiscal (ISR)', q(R.totF))}${kpi('No deducible', q(Math.max(0, R.totC - R.totF)), R.totC > R.totF ? 'ec-alerta' : '')}${kpi('Fuera del cálculo', R.fuera.length)}<div class="ec-kpi"><small>Estado del mes</small><b>${d ? marca('APLICADA') : cerradoK(B, R.k) ? marca('CERRADO') : marca('SIN APLICAR')}</b></div></div>
        ${bl && !d ? `<p class="tk-aviso"><i class="ti ti-alert-triangle" aria-hidden="true"></i> ${esc(bl)}</p>` : ''}
        ${d ? `<p class="pr-guia"><i class="ti ti-circle-check" aria-hidden="true"></i> Aplicada por ${esc(d.creado_por_nombre || '')} el ${esc(fmt.fechaHora(d.creado_en))}${d.partida_id ? ' con su partida en Contabilidad' : ' sin partida contable'}.${ultimo ? ' Es el último mes aplicado: se puede reversar (anula la partida).' : ''}</p>` : ''}
        <div class="af-dep-g"><div>${vista === 'RESUMEN' ? `<div class="af-barra"><span>Toca un tipo para ver sus activos y un código para ver su detalle.</span>${R.porTipo.length ? btn('todos', R.porTipo.every((x) => abiertos.has(x.t.id)) ? 'ti-fold' : 'ti-arrows-vertical', R.porTipo.every((x) => abiertos.has(x.t.id)) ? 'Ocultar activos' : 'Ver todos los activos') : ''}</div>${tablaTipos()}` : tabla({ columnas: cols, filas: filas.map((x, i) => (R.filas[i] ? { ...x, attr: `data-act="${R.filas[i].a.id}"` } : x)), vacio: 'Ningún activo se deprecia en este mes.' }, false)}</div>
          <aside class="af-partida-v"><h4 class="af-h"><i class="ti ti-book-2" aria-hidden="true"></i> ${R.P ? `Partida PD-${esc(String(R.P.numero))}` : d ? 'Contabilización' : 'Partida que se generará'} · ${fmt.fechaDia(finMes(R.k))}</h4>
            <div class="af-barra"><div class="af-modo" role="group" aria-label="Contabilización">${[['INTEGRADA', 'Integrada'], ['DETALLADA', 'Detallada']].map(([v, x]) => `<button type="button" data-conta="${v}" aria-pressed="${conta === v}">${x}</button>`).join('')}</div>${botonesExp.replaceAll('data-exp', 'data-expc')}</div>
            ${tablaConta()}
            ${d && !R.P ? `<p class="af-nota"><i class="ti ti-info-circle" aria-hidden="true"></i> ${d.partida_id ? 'No se pudo leer la partida de Contabilidad: se muestra con las cuentas configuradas hoy.' : 'Este mes se aplicó sin partida en Contabilidad. Así se contabiliza con las cuentas configuradas hoy.'}</p>` : ''}
            ${sinCta.length && !d ? `<p class="af-nota"><i class="ti ti-alert-triangle" aria-hidden="true"></i> Faltan cuentas: configúralas en Catálogos › Tipos de activo o en Contabilidad › Cuentas de integración, o aplica sin partida.</p>` : ''}
            <p class="pr-guia"><i class="ti ti-shield-check" aria-hidden="true"></i> Los meses se aplican en orden y una sola vez. La depreciación fiscal no va a la partida: se guarda para la conciliación del ISR (reporte de depreciación acumulada).</p></aside></div>
        ${R.fuera.length && !d ? `<details class="af-det"><summary>${R.fuera.length} activo(s) fuera del cálculo de este mes</summary>${tabla({ columnas: [col('Código', 'texto'), col('Activo', 'texto'), col('Motivo', 'texto')], filas: R.fuera.map((a) => { const s = situacion(a, B.L, R.k - 1); return { valores: [a.codigo, a.descripcion, !a.deprecia ? 'No se deprecia' : s.estado === 'DEPRECIADO' ? 'Totalmente depreciado' : R.k < A.primerK(a) ? `Empieza en ${nomK(A.primerK(a))}` : 'Sin cuota'] }; }) }, false)}</details>` : ''}
      </div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
      const li = cont.querySelector('.af-dep-g > div .pc-lineas'); if (li) li.scrollTop = y;
    }
    async function aplicar() {
      const bl = bloqueo(); if (bl) return window.FIN.aviso(bl);
      const conPartida = cont.querySelector('[data-partida]')?.checked;
      if (conPartida && R.L.some((l) => !l.cuenta)) return window.FIN.aviso(`Falta la cuenta contable de: ${[...new Set(R.L.filter((l) => !l.cuenta).map((l) => l.falta))].join(', ')}`);
      if (!confirm(`¿Aplicar la depreciación de ${nomK(R.k)}? ${R.filas.length} activo(s), contable Q ${fmt.monto(R.totC)}${conPartida ? ', con su partida' : ', sin partida'}.`)) return;
      const { data: d, error } = await sb.from('af_depreciaciones').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, anio: f.anio, mes: f.mes, activos: R.filas.length, total_contable: R.totC, total_fiscal: R.totF }).select().single();
      if (error) return window.FIN.aviso(/duplicate|unique/i.test(error.message) ? 'Ese mes ya se aplicó (otro usuario): vuelve a consultar' : errorTxt(error));
      try {
        const ls = R.filas.map((r) => ({ depreciacion_id: d.id, activo_id: r.a.id, contable: r.c, fiscal: r.f, acumulada_contable: r.acum, acumulada_fiscal: r.acumF, valor_libros: r.libros }));
        for (let i = 0; i < ls.length; i += 500) { const x = await sb.from('af_depreciacion_lineas').insert(ls.slice(i, i + 500)); if (x.error) throw x.error; }
        let msg = `Depreciación de ${nomK(R.k)} aplicada`;
        if (conPartida) { const p = await generarPartida(ctx, { fecha: finMes(R.k), descripcion: `Depreciación de activos fijos de ${nomK(R.k).toLowerCase()} (${R.filas.length} activos)`, origen: 'DEPRECIACIÓN', ref: d.id, monto: R.totC, lineas: R.L }); await sb.from('af_depreciaciones').update({ partida_id: p.id }).eq('id', d.id); msg += ` · partida PD-${p.numero}`; }
        window.FIN.aviso(msg);
      } catch (e) {
        await sb.from('af_depreciaciones').delete().eq('id', d.id);
        return window.FIN.aviso(`No se aplicó: ${errorTxt(e)}`);
      }
      return cargar();
    }
    async function reversar() {
      const d = R.dep; if (cerradoK(B, R.k)) return window.FIN.aviso('El mes está cerrado: reábrelo primero');
      if (mk(d.anio, d.mes) !== ultimaK(B)) return window.FIN.aviso('Solo se reversa el último mes aplicado');
      const m = prompt(`Motivo de la reversión de ${nomK(R.k)}:`); if (!m) return;
      try { await anularPartida(ctx, d.partida_id, `Reversión de la depreciación de ${nomK(R.k)}: ${m}`); } catch (e) { return window.FIN.aviso(errorTxt(e)); }
      const { error } = await sb.from('af_depreciaciones').update({ estado: 'REVERSADA', motivo_reversion: m }).eq('id', d.id); if (error) return window.FIN.aviso(errorTxt(error));
      window.FIN.aviso(`Depreciación de ${nomK(R.k)} reversada`); cargar();
    }
    cont.addEventListener('change', (e) => {
      const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') { f = null; abiertos.clear(); return cargar(); }
      if (e.target.name === 'anio' || e.target.name === 'mes') { f[e.target.name] = Number(e.target.value); return calcular(); }
      if (e.target.name === 'vista') { vista = e.target.value; return pintar(); }
    });
    cont.addEventListener('click', (e) => {
      const x = e.target.closest('[data-exp]'); if (x) return exportar(cfg, x.dataset.exp);
      const xc = e.target.closest('[data-expc]'); if (xc) return exportar(cfgC, xc.dataset.expc);
      const ac = e.target.closest('[data-act]'); if (ac) return verActivo(Number(ac.dataset.act));
      const co = e.target.closest('[data-conta]'); if (co) { conta = co.dataset.conta; pintar(); return cont.querySelector(`[data-conta="${conta}"]`)?.focus(); }
      const ti = e.target.closest('tr[data-tipo]'); if (ti) { const id = Number(ti.dataset.tipo); if (!abiertos.delete(id)) abiertos.add(id); pintar(); return cont.querySelector(`tr[data-tipo="${id}"] .af-abre`)?.focus(); }
      const a = e.target.closest('[data-accion]')?.dataset.accion;
      if (a === 'todos') { if (R.porTipo.every((z) => abiertos.has(z.t.id))) abiertos.clear(); else R.porTipo.forEach((z) => abiertos.add(z.t.id)); return pintar(); }
      if (a === 'aplicar') return aplicar();
      if (a === 'reversar') return reversar();
    });
    iniciar();
  };

  // ===================== Cierre de activos =====================
  window.PANTALLAS['af-cierre'] = function (cont) {
    const ctx = montar(cont, { titulo: 'Cierre de activos', icono: 'ti-lock', clase: 'bk-movimientos bm-solo cx-rep pr-rep af-proc', grupo: 'Activos fijos · Procesos' });
    const { sb } = ctx;
    let B = null, f = { anio: new Date().getFullYear() }, cfg = null, meses = [];
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', 'ti-lock'); return; }
      try { B = await base(ctx); } catch (e) { return falta(ctx, e); }
      ctx.filtros(selAnioMes(B, f, false), botonesExp);
      pintar();
    }
    const ultimoCerrado = () => Math.max(-1, ...B.cierres.filter((c) => c.estado === 'CERRADO').map((c) => mk(c.anio, c.mes)));
    // Depreciación que le falta aplicar al mes k.
    const pendiente = (k) => (aplicadaK(B, k) ? 0 : r2(sum(B.activos.filter((a) => a.estado !== 'DADO DE BAJA' || (a.fecha_baja && kFecha(a.fecha_baja) > k)).map((a) => cuota(a, k, acumulado(a, B.L, k - 1)).c))));
    function foto(k) {
      const xs = B.activos.filter((a) => existeEn(a, k)).map((a) => situacion(a, B.L, k));
      return { activos: xs.length, costo: r2(sum(xs.map((s) => s.base))), dep: r2(sum(xs.map((s) => s.c))), libros: r2(sum(xs.map((s) => s.libros))) };
    }
    function pintar() {
      const hoyK = kFecha(fmt.hoy()), uc = ultimoCerrado();
      meses = MES.map((m, i) => {
        const k = mk(f.anio, i + 1), ci = B.cierres.find((c) => mk(c.anio, c.mes) === k), dep = aplicadaK(B, k), cerrado = ci?.estado === 'CERRADO';
        const fo = cerrado ? { activos: ci.activos, costo: num(ci.costo), dep: num(ci.dep_acumulada), libros: num(ci.valor_libros) } : k <= hoyK ? foto(k) : null;
        const pend = !cerrado && k <= hoyK ? pendiente(k) : 0;
        return { k, ci, dep, cerrado, fo, pend, futuro: k > hoyK };
      });
      cfg = { titulo: `Cierre de activos fijos ${f.anio}`, orgId: ctx.sel.org, locId: ctx.sel.loc, hoja: 'Cierres', archivo: `cierre_activos_${f.anio}`, parametros: [`Empresa: ${empresaDe(ctx)}`, `Año: ${f.anio}`],
        columnas: [col('Mes', 'texto', 14), col('Depreciación', 'texto', 14), col('Dep. del mes', 'monto', 14), col('Activos', 'numero', 9), col('Costo', 'monto', 16), col('Dep. acumulada', 'monto', 16), col('Valor en libros', 'monto', 16), col('Estado', 'texto', 12), col('Cerrado por', 'texto', 22)],
        filas: meses.map((x) => ({ valores: [MES[deK(x.k).mes - 1], x.dep ? 'Aplicada' : x.futuro ? '' : x.pend ? 'Pendiente' : 'No aplica', x.dep ? num(x.dep.total_contable) : x.pend || '', x.fo?.activos ?? '', x.fo?.costo ?? '', x.fo?.dep ?? '', x.fo?.libros ?? '', x.cerrado ? 'CERRADO' : x.ci?.estado === 'REABIERTO' ? 'REABIERTO' : x.futuro ? '' : 'ABIERTO', x.cerrado ? x.ci.modificado_por_nombre || x.ci.creado_por_nombre || '' : ''] })) };
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico"><p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> Cierra cada mes cuando su depreciación esté aplicada: queda la fotografía de costo, depreciación acumulada y valor en libros, y ya no se aceptan altas, bajas, traslados, revaluaciones ni depreciación con fecha de ese mes. Los meses se cierran en orden; se reabre solo el último cerrado, con motivo. El cierre de diciembre es el cierre anual del registro de activos.</p>
        <div class="ec-kpis">${kpi('Último mes cerrado', uc >= 0 ? nomK(uc) : 'Ninguno')}${kpi('Última depreciación', ultimaK(B) >= 0 ? nomK(ultimaK(B)) : 'Ninguna', 'ec-fin')}${kpi('Meses cerrados en el año', meses.filter((x) => x.cerrado).length)}${kpi('Activos vigentes', B.activos.filter((a) => a.estado !== 'DADO DE BAJA').length)}</div>
        <div class="af-meses">${meses.map((x) => { const sig = !x.futuro && (uc < 0 || x.k === uc + 1); return `<article class="af-mes ${x.cerrado ? 'af-cerrado' : x.futuro ? 'af-futuro' : ''}">
          <header><b>${MES[deK(x.k).mes - 1]}</b>${x.cerrado ? marca('CERRADO') : x.futuro ? '' : x.ci?.estado === 'REABIERTO' ? marca('REABIERTO') : marca('ABIERTO')}</header>
          ${x.futuro ? '<p class="tk-tenue">Todavía no empieza.</p>' : `<dl><dt>Depreciación</dt><dd>${x.dep ? `<span class="af-ok"><i class="ti ti-check" aria-hidden="true"></i> ${fmt.monto(x.dep.total_contable)}</span>` : x.pend ? `<span class="pc-rojo">Pendiente ${fmt.monto(x.pend)}</span>` : 'No aplica'}</dd>
            <dt>Activos</dt><dd>${x.fo?.activos ?? ''}</dd><dt>Valor en libros</dt><dd>${x.fo ? fmt.monto(x.fo.libros) : ''}</dd></dl>
            ${ctx.admin ? (x.cerrado ? (x.k === uc ? btn('reabrir', 'ti-lock-open', 'Reabrir', `data-k="${x.k}"`) : '') : sig ? btn('cerrar', 'ti-lock', 'Cerrar mes', `data-k="${x.k}" ${x.pend ? 'disabled title="Aplica primero la depreciación"' : ''}`, 'primario-sm') : '') : ''}
            ${x.cerrado && x.ci ? `<small class="tk-tenue">${esc(x.ci.modificado_por_nombre || x.ci.creado_por_nombre || '')}</small>` : x.ci?.motivo_reapertura ? `<small class="tk-tenue">Reabierto: ${esc(x.ci.motivo_reapertura)}</small>` : ''}`}</article>`; }).join('')}</div></div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    async function cerrar(k) {
      const uc = ultimoCerrado();
      if (uc >= 0 && k !== uc + 1) return window.FIN.aviso(`Cierra primero ${nomK(uc + 1)}`);
      const p = pendiente(k); if (p) return window.FIN.aviso(`Aplica primero la depreciación de ${nomK(k)} (Q ${fmt.monto(p)})`);
      if (!confirm(`¿Cerrar ${nomK(k)}? Ya no se aceptarán movimientos de activos con fecha de ese mes.`)) return;
      const fo = foto(k), x = deK(k), ci = B.cierres.find((c) => mk(c.anio, c.mes) === k);
      const reg = { estado: 'CERRADO', activos: fo.activos, costo: fo.costo, dep_acumulada: fo.dep, valor_libros: fo.libros };
      const r = ci ? await sb.from('af_cierres').update(reg).eq('id', ci.id) : await sb.from('af_cierres').insert({ organizacion_id: ctx.sel.org, localidad_id: ctx.sel.loc, anio: x.anio, mes: x.mes, ...reg });
      if (r.error) return window.FIN.aviso(errorTxt(r.error)); window.FIN.aviso(`${nomK(k)} cerrado`); cargar();
    }
    async function reabrir(k) {
      const ci = B.cierres.find((c) => mk(c.anio, c.mes) === k); if (!ci) return;
      const m = prompt(`Motivo de la reapertura de ${nomK(k)}:`); if (!m) return;
      const { error } = await sb.from('af_cierres').update({ estado: 'REABIERTO', motivo_reapertura: m }).eq('id', ci.id); if (error) return window.FIN.aviso(errorTxt(error));
      window.FIN.aviso(`${nomK(k)} reabierto`); cargar();
    }
    cont.addEventListener('change', (e) => { const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') return cargar(); if (e.target.name === 'anio') { f.anio = Number(e.target.value); pintar(); } });
    cont.addEventListener('click', (e) => {
      const x = e.target.closest('[data-exp]'); if (x) return exportar(cfg, x.dataset.exp, false);
      const b = e.target.closest('[data-accion]'); if (!b) return;
      if (b.dataset.accion === 'cerrar') return cerrar(Number(b.dataset.k));
      if (b.dataset.accion === 'reabrir') return reabrir(Number(b.dataset.k));
    });
    iniciar();
  };

  // ===================== Reportes =====================
  function reporte(cont, op) {
    const ctx = montar(cont, { titulo: op.titulo, icono: op.icono, clase: 'bk-movimientos bm-solo cx-rep pr-rep af-rep', grupo: 'Activos fijos · Reportes y gráficas' });
    let B = null, cfg = null; const f = { ...op.filtros() };
    async function iniciar() { if (!(await ctx.cargarBase())) return; await cargar(); }
    async function cargar() {
      if (!ctx.sel.loc) { ctx.filtros(''); ctx.pDet.innerHTML = ctx.vacio('Elige la empresa.', op.icono); return; }
      try { B = await base(ctx); } catch (e) { return falta(ctx, e); }
      if (op.leer) { try { await op.leer(ctx, B); } catch (e) { ctx.filtros(''); ctx.pDet.innerHTML = `<p class="vacio">${esc(e.message === window.AF_ASIG?.FALTA_611 ? e.message : errorTxt(e))}</p>`; return; } }
      campos(); pintar();
    }
    const campos = () => ctx.filtros(op.campos(B, f), `${op.extra ? op.extra : ''}${botonesExp}`);
    function pintar() {
      cfg = { orgId: ctx.sel.org, locId: ctx.sel.loc, ...op.datos(B, f, ctx) };
      ctx.pDet.innerHTML = `<div class="bm-form cx-form cl-clasico">${cfg.guia ? `<p class="pr-guia"><i class="ti ti-info-circle" aria-hidden="true"></i> ${cfg.guia}</p>` : ''}${cfg.kpis ? `<div class="ec-kpis">${cfg.kpis.map(([t, v, c]) => kpi(t, v, c)).join('')}</div>` : ''}${tabla(cfg)}</div>`;
      window.CUENTAS_XLSX.ajustarAlto(cont);
    }
    cont.addEventListener('change', (e) => { const c = ctx.cambioOrgLoc(e); if (c === 'org' || c === 'loc') return cargar(); const n = e.target.name; if (n && n in f) { f[n] = e.target.type === 'number' || n === 'anio' ? Number(e.target.value) : e.target.value; if (op.alFiltrar?.(n, f)) campos(); pintar(); } });
    cont.addEventListener('click', (e) => {
      const x = e.target.closest('[data-exp]'); if (x) return exportar(cfg, x.dataset.exp);
      const a = e.target.closest('[data-accion]')?.dataset.accion; if (a && op.acciones?.[a]) op.acciones[a](B, f, ctx);
    });
    iniciar();
  }
  const selTipo = (B, v) => `<label class="campo"><span>Tipo</span><select name="tipo">${opt(B.tipos, v, 'id', (t) => t.nombre, 'TODOS')}</select></label>`;
  const selUbi = (B, v) => `<label class="campo"><span>Ubicación</span><select name="ubicacion">${opt(B.ubicaciones, v, 'id', (t) => t.nombre, 'TODAS')}</select></label>`;
  const selRes = (B, v) => `<label class="campo"><span>Responsable</span><select name="responsable">${opt(B.responsables, v, 'id', (t) => t.nombre, 'TODOS')}</select></label>`;
  const filtra = (B, f, k) => B.activos.filter((a) => existeEn(a, k) && (!f.tipo || String(a.tipo_id) === String(f.tipo)) && (!f.ubicacion || String(a.ubicacion_id) === String(f.ubicacion)) && (!f.responsable || String(a.responsable_id) === String(f.responsable)));
  const pars = (ctx, B, f, extra = []) => [`Empresa: ${empresaDe(ctx)}`, ...extra, ...(f.tipo ? [`Tipo: ${nomTipo(B, Number(f.tipo))}`] : []), ...(f.ubicacion ? [`Ubicación: ${nomUbi(B, Number(f.ubicacion))}`] : []), ...(f.responsable ? [`Responsable: ${nomRes(B, Number(f.responsable))}`] : [])];

  window.PANTALLAS['af-inventario'] = (cont) => reporte(cont, { titulo: 'Inventario de activos', icono: 'ti-clipboard-list',
    filtros: () => ({ fecha: fmt.hoy(), tipo: '', ubicacion: '', estado: '' }),
    campos: (B, f) => `<label class="campo"><span>Al</span><input type="date" name="fecha" value="${f.fecha}"></label>${selTipo(B, f.tipo)}${selUbi(B, f.ubicacion)}<label class="campo"><span>Estado</span><select name="estado">${opt([{ v: 'EN USO' }, { v: 'EN BODEGA' }, { v: 'EN REPARACIÓN' }, { v: 'DEPRECIADO' }, { v: 'NO DEPRECIA' }], f.estado, 'v', (x) => x.v, 'TODOS')}</select></label>`,
    datos: (B, f, ctx) => {
      const k = kFecha(f.fecha);
      const xs = filtra(B, f, k).map((a) => ({ a, s: situacion(a, B.L, k) })).filter((x) => !f.estado || x.s.estado === f.estado);
      const filas = [], grupos = new Map();
      xs.forEach((x) => { const g = grupos.get(x.a.tipo_id) || []; g.push(x); grupos.set(x.a.tipo_id, g); });
      const tot = (g) => [r2(sum(g.map((x) => x.s.base))), r2(sum(g.map((x) => x.s.c))), r2(sum(g.map((x) => x.s.libros)))];
      [...grupos.entries()].sort((a, b) => nomTipo(B, a[0]).localeCompare(nomTipo(B, b[0]))).forEach(([t, g]) => {
        filas.push({ tipo: 'grupo', combinar: true, valores: [`${nomTipo(B, t)} · ${g.length} activo(s)`] });
        g.forEach((x) => filas.push({ valores: [x.a.codigo, x.a.descripcion, nomUbi(B, x.a.ubicacion_id), nomRes(B, x.a.responsable_id), fmt.fechaDia(x.a.fecha_compra), ...[x.s.base, x.s.c, x.s.libros], `¤${x.s.estado}`] }));
        filas.push({ tipo: 'subtotal', valores: [`Subtotal ${nomTipo(B, t)}`, '', '', '', '', ...tot(g), ''] });
      });
      if (xs.length) filas.push({ tipo: 'total', valores: [`Total · ${xs.length} activo(s)`, '', '', '', '', ...tot(xs), ''] });
      const [c, d, l] = tot(xs);
      const pt = [...grupos.entries()].map(([t, g]) => ({ etiqueta: nomTipo(B, t), valor: r2(sum(g.map((x) => x.s.libros))), texto: `Q ${fmt.monto(sum(g.map((x) => x.s.libros)))}` }));
      return { titulo: `Inventario de activos fijos al ${fmt.fechaDia(f.fecha)}`, hoja: 'Inventario', archivo: `inventario_activos_${f.fecha}`, parametros: pars(ctx, B, f, [`Al ${fmt.fechaDia(f.fecha)}`, ...(f.estado ? [`Estado: ${f.estado}`] : [])]),
        guia: 'Activos comprados hasta la fecha y no dados de baja, con la depreciación aplicada hasta ese mes. El valor en libros debe cuadrar con el saldo de las cuentas de activo menos depreciación acumulada.',
        kpis: [['Activos', xs.length], ['Costo', q(c)], ['Depreciación acumulada', q(d)], ['Valor en libros', q(l), 'ec-fin'], ['% depreciado', c ? `${((d / c) * 100).toFixed(1)} %` : '—'], ['Totalmente depreciados', xs.filter((x) => x.s.estado === 'DEPRECIADO').length]],
        columnas: [col('Código', 'texto', 11), col('Activo', 'texto', 36), col('Ubicación', 'texto', 20), col('Responsable', 'texto', 22), col('Compra', 'texto', 11), col('Costo', 'monto', 15), col('Dep. acumulada', 'monto', 15), col('Valor en libros', 'monto', 15), col('Estado', 'texto', 12)], filas, vacio: 'Sin activos con esos filtros.',
        graficas: [G().barras('Valor en libros por tipo de activo', pt, VERDE_OLIVA), G().barras('Costo contra depreciación acumulada (%) por tipo', [...grupos.entries()].map(([t, g]) => { const cc = sum(g.map((x) => x.s.base)), dd = sum(g.map((x) => x.s.c)); return { etiqueta: nomTipo(B, t), valor: cc ? r2((dd / cc) * 100) : 0, texto: `${cc ? ((dd / cc) * 100).toFixed(1) : 0} %` }; }), GRIS)] };
    } });

  window.PANTALLAS['af-dep-acumulada'] = (cont) => reporte(cont, { titulo: 'Depreciación acumulada', icono: 'ti-report-money',
    filtros: () => ({ anio: new Date().getFullYear(), tipo: '', vista: 'MENSUAL' }),
    campos: (B, f) => `${selAnioMes(B, f, false)}${selTipo(B, f.tipo)}<label class="campo"><span>Vista</span><select name="vista">${opt([{ v: 'MENSUAL', t: 'CUADRO MENSUAL (CONTABLE)' }, { v: 'FISCAL', t: 'CONTABLE CONTRA FISCAL (ISR)' }], f.vista, 'v', (x) => x.t, null)}</select></label>`,
    datos: (B, f, ctx) => {
      const k0 = mk(f.anio, 1) - 1, k12 = mk(f.anio, 12);
      const xs = B.activos.filter((a) => kFecha(a.fecha_compra) <= k12 && !(a.fecha_baja && kFecha(a.fecha_baja) <= k0) && (!f.tipo || String(a.tipo_id) === String(f.tipo))).sort((a, b) => a.codigo.localeCompare(b.codigo));
      const mesDe = (a, m) => (B.L.get(a.id) || []).filter((l) => l.k === mk(f.anio, m)).reduce((t, l) => ({ c: t.c + l.c, f: t.f + l.f }), { c: 0, f: 0 });
      const porMes = MES.map((_, i) => xs.reduce((t, a) => { const x = mesDe(a, i + 1); return { c: t.c + x.c, f: t.f + x.f }; }, { c: 0, f: 0 }));
      const graf = G().columnas(`Depreciación ${f.anio} por mes: contable contra fiscal`, MES.map((m) => m.slice(0, 3)), [{ nombre: 'Contable', color: VERDE_OLIVA, valores: porMes.map((x) => r2(x.c)) }, { nombre: 'Fiscal (ISR)', color: GRIS, valores: porMes.map((x) => r2(x.f)) }]);
      const base0 = { hoja: 'Depreciacion', archivo: `depreciacion_acumulada_${f.anio}`, parametros: pars(ctx, B, f, [`Año ${f.anio}`, `Vista: ${f.vista === 'MENSUAL' ? 'cuadro mensual' : 'contable contra fiscal'}`]), vacio: 'Sin activos en ese año.', graficas: [graf] };
      if (f.vista === 'MENSUAL') {
        const filas = xs.map((a) => { const ini = acumulado(a, B.L, k0).c, ms = MES.map((_, i) => r2(mesDe(a, i + 1).c)), fin = acumulado(a, B.L, k12).c; return { valores: [a.codigo, a.descripcion, baseC(a), ini, ...ms, r2(sum(ms)), fin, r2(baseC(a) - fin)] }; });
        const T = (i) => r2(sum(filas.map((r) => r.valores[i])));
        if (filas.length) filas.push({ tipo: 'total', valores: [`Total · ${filas.length}`, '', ...Array.from({ length: 17 }, (_, i) => T(i + 2))] });
        return { ...base0, titulo: `Cuadro de depreciación ${f.anio}`, guia: 'Depreciación contable aplicada mes a mes. «Al inicio» es la acumulada al 31 de diciembre del año anterior (incluye el saldo inicial de los activos migrados).',
          kpis: [['Activos', xs.length], ['Depreciación del año', q(sum(porMes.map((x) => x.c))), 'ec-fin'], ['Meses aplicados', aplicadas(B).filter((d) => d.anio === f.anio).length], ['Acumulada al cierre', q(sum(xs.map((a) => acumulado(a, B.L, k12).c)))]],
          columnas: [col('Código', 'texto', 10), col('Activo', 'texto', 30), col('Costo', 'monto', 13), col('Al inicio', 'monto', 13), ...MES.map((m) => col(m.slice(0, 3), 'monto', 10)), col('Del año', 'monto', 13), col('Acumulada', 'monto', 13), col('Libros', 'monto', 13)], filas };
      }
      const filas = xs.map((a) => { const c = sum(MES.map((_, i) => mesDe(a, i + 1).c)), fi = sum(MES.map((_, i) => mesDe(a, i + 1).f)), ac = acumulado(a, B.L, k12); return { resaltar: c - fi > 0.005, valores: [a.codigo, a.descripcion, nomTipo(B, a.tipo_id), num(a.pct_fiscal), r2(c), r2(fi), r2(c - fi), ac.c, ac.f, r2(baseC(a) - ac.c), r2(A.baseF(a) - ac.f)] }; });
      const T = (i) => r2(sum(filas.map((r) => r.valores[i])));
      if (filas.length) filas.push({ tipo: 'total', valores: [`Total · ${filas.length}`, '', '', '', T(4), T(5), T(6), T(7), T(8), T(9), T(10)] });
      const dif = sum(porMes.map((x) => x.c - x.f));
      return { ...base0, titulo: `Depreciación contable contra fiscal ${f.anio}`, guia: 'La fiscal es la deducible para el ISR (línea recta con el % del art. 28, sin revaluaciones). Una diferencia positiva es gasto no deducible del año; la diferencia acumulada entre los valores en libros es la base del impuesto diferido (NIC 12).',
        kpis: [['Contable del año', q(sum(porMes.map((x) => x.c)))], ['Fiscal deducible', q(sum(porMes.map((x) => x.f))), 'ec-fin'], ['No deducible', q(Math.max(0, dif)), dif > 0 ? 'ec-alerta' : ''], ['Diferencia en libros', q(sum(xs.map((a) => { const ac = acumulado(a, B.L, k12); return (baseC(a) - ac.c) - (A.baseF(a) - ac.f); })))]],
        columnas: [col('Código', 'texto', 10), col('Activo', 'texto', 30), col('Tipo', 'texto', 18), col('% fiscal', 'numero', 8), col('Contable año', 'monto', 13), col('Fiscal año', 'monto', 13), col('No deducible', 'monto', 13), col('Acum. contable', 'monto', 14), col('Acum. fiscal', 'monto', 14), col('Libros contable', 'monto', 14), col('Libros fiscal', 'monto', 14)], filas };
    } });

  // Una hoja por responsable con sus activos (window.AF.asignacion, la misma de Catálogos › Responsables).
  function tarjetas(B, f, ctx) {
    const k = kFecha(f.fecha);
    const grupos = B.responsables.filter((r) => !f.responsable || String(r.id) === String(f.responsable)).map((r) => ({ r, xs: filtra(B, { ...f, responsable: r.id }, k) })).filter((g) => g.xs.length);
    return A.asignacion(ctx, B, grupos, { fecha: f.fecha, k });
  }
  window.PANTALLAS['af-por-ubicacion'] = (cont) => reporte(cont, { titulo: 'Activos por ubicación', icono: 'ti-building', extra: btn('tarjetas', 'ti-id-badge-2', 'Tarjetas de responsabilidad'),
    filtros: () => ({ fecha: fmt.hoy(), ubicacion: '', responsable: '', tipo: '' }),
    campos: (B, f) => `<label class="campo"><span>Al</span><input type="date" name="fecha" value="${f.fecha}"></label>${selUbi(B, f.ubicacion)}${selRes(B, f.responsable)}${selTipo(B, f.tipo)}`,
    acciones: { tarjetas },
    datos: (B, f, ctx) => {
      const k = kFecha(f.fecha), xs = filtra(B, f, k).map((a) => ({ a, s: situacion(a, B.L, k) }));
      const grupos = new Map(); xs.forEach((x) => { const id = x.a.ubicacion_id || 0; const g = grupos.get(id) || []; g.push(x); grupos.set(id, g); });
      const filas = [];
      [...grupos.entries()].sort((a, b) => (nomUbi(B, a[0]) || 'ZZ').localeCompare(nomUbi(B, b[0]) || 'ZZ')).forEach(([u, g]) => {
        const ub = B.ubicaciones.find((x) => x.id === u);
        filas.push({ tipo: 'grupo', combinar: true, valores: [`${ub ? `${ub.nombre}${ub.sede ? ` · ${ub.sede}` : ''}${ub.encargado ? ` · encargado ${ub.encargado}` : ''}` : 'SIN UBICACIÓN'} · ${g.length} activo(s)`] });
        g.sort((a, b) => (nomRes(B, a.a.responsable_id) || '').localeCompare(nomRes(B, b.a.responsable_id) || '') || a.a.codigo.localeCompare(b.a.codigo))
          .forEach((x) => filas.push({ valores: [x.a.codigo, x.a.descripcion, nomTipo(B, x.a.tipo_id), [x.a.marca, x.a.modelo].filter(Boolean).join(' '), x.a.serie || '', nomRes(B, x.a.responsable_id), x.s.base, x.s.libros, `¤${x.s.estado}`] }));
        filas.push({ tipo: 'subtotal', valores: [`Subtotal ${ub?.nombre || 'sin ubicación'}`, '', '', '', '', '', r2(sum(g.map((x) => x.s.base))), r2(sum(g.map((x) => x.s.libros))), ''] });
      });
      if (xs.length) filas.push({ tipo: 'total', valores: [`Total · ${xs.length} activo(s)`, '', '', '', '', '', r2(sum(xs.map((x) => x.s.base))), r2(sum(xs.map((x) => x.s.libros))), ''] });
      return { titulo: `Activos por ubicación al ${fmt.fechaDia(f.fecha)}`, hoja: 'Por ubicacion', archivo: `activos_ubicacion_${f.fecha}`, parametros: pars(ctx, B, f, [`Al ${fmt.fechaDia(f.fecha)}`]), firmas: ['Encargado de activos fijos', 'Contabilidad', 'Auditoría'],
        guia: 'Úsalo para la toma física: marca en el impreso cada activo encontrado. «Tarjetas de responsabilidad» imprime una hoja por responsable con sus activos para firma.',
        kpis: [['Ubicaciones', grupos.size], ['Activos', xs.length], ['Sin ubicación', xs.filter((x) => !x.a.ubicacion_id).length, xs.some((x) => !x.a.ubicacion_id) ? 'ec-alerta' : ''], ['Sin responsable', xs.filter((x) => !x.a.responsable_id).length, xs.some((x) => !x.a.responsable_id) ? 'ec-alerta' : ''], ['Costo', q(sum(xs.map((x) => x.s.base)))], ['Valor en libros', q(sum(xs.map((x) => x.s.libros))), 'ec-fin']],
        columnas: [col('Código', 'texto', 11), col('Activo', 'texto', 32), col('Tipo', 'texto', 18), col('Marca / modelo', 'texto', 18), col('Serie', 'texto', 16), col('Responsable', 'texto', 22), col('Costo', 'monto', 14), col('Valor en libros', 'monto', 14), col('Estado', 'texto', 12)], filas, vacio: 'Sin activos con esos filtros.',
        graficas: [G().barras('Activos por ubicación (cantidad)', [...grupos.entries()].map(([u, g]) => ({ etiqueta: nomUbi(B, u) || 'Sin ubicación', valor: g.length, texto: String(g.length) })), VERDE_OLIVA)] };
    } });

  // ===================== Activos bajo responsabilidad (script 611) =====================
  // Por unidad organizacional y empleado: los de Registros › Asignación de Activos a la fecha y, sin asignación, los que tienen
  // responsable en su ficha (columna Asignación: «Ficha»).
  function aCargo(B, f) {
    const { D } = B, H = window.AF_ASIG, k = kFecha(f.fecha), out = [], con = new Set();
    const vivo = (a) => a && a.fecha_compra <= f.fecha && !(a.fecha_baja && a.fecha_baja <= f.fecha);
    D.asig.forEach((s) => s.lineas.forEach((l) => {
      if (l.situacion === 'APLICADA') con.add(l.activo_id); // el responsable de su ficha viene de una asignación
      if (!H.respondeEn(s, l, f.fecha)) return;
      const a = B.activos.find((x) => x.id === l.activo_id); if (!vivo(a)) return;
      con.add(a.id); out.push({ a, s, l, dep: s.departamento_id, unidad: H.unidadDe(D, s), emp: s.empleado_id, nombre: s.empleado_id ? s.nombre : 'TODA LA UNIDAD', puesto: s.puesto, fin: H.finLinea(s, l) });
    }));
    B.activos.forEach((a) => {
      if (con.has(a.id) || !vivo(a)) return;
      const r = B.responsables.find((x) => x.id === a.responsable_id); if (!r) return;
      const e = D.emp(r.empleado_id), dep = r.departamento_id || e?.departamento_id || null;
      out.push({ a, s: null, l: null, dep, unidad: D.dep(dep)?.nombre || r.departamento || 'SIN UNIDAD ORGANIZACIONAL', emp: r.empleado_id, nombre: H.nomEmp(e) || r.nombre, puesto: r.puesto, fin: null });
    });
    return out.filter((x) => (!f.unidad || String(x.dep) === f.unidad) && (!f.empleado || String(x.emp) === f.empleado) && (!f.tipo || String(x.a.tipo_id) === f.tipo)).map((x) => ({ ...x, st: situacion(x.a, B.L, k) }));
  }
  window.PANTALLAS['af-responsabilidad'] = (cont) => reporte(cont, { titulo: 'Activos bajo responsabilidad', icono: 'ti-user-shield', extra: btn('hojas', 'ti-printer', 'Hojas de responsabilidad'),
    filtros: () => ({ fecha: fmt.hoy(), unidad: '', empleado: '', tipo: '' }),
    async leer(ctx, B) {
      B.D = await window.AF_ASIG.leer(ctx); // pone al día la ficha: por eso se vuelven a leer activos y responsables
      const rs = await ctx.sb.from('af_responsables').select('*').eq('localidad_id', ctx.sel.loc).order('codigo'); if (rs.error) throw rs.error;
      B.responsables = rs.data || [];
      B.activos = await leerTodo(() => ctx.sb.from('af_activos').select('*').eq('localidad_id', ctx.sel.loc).order('codigo').order('id'));
    },
    campos: (B, f) => `<label class="campo"><span>Al</span><input type="date" name="fecha" value="${f.fecha}"></label><label class="campo"><span>Unidad organizacional</span><select name="unidad">${opt(B.D.deps, f.unidad, 'id', (d) => d.nombre, 'TODAS')}</select></label>
      <label class="campo"><span>Empleado</span><select name="empleado">${opt(B.D.emps.filter((e) => !f.unidad || String(e.departamento_id) === f.unidad || B.D.asig.some((s) => s.empleado_id === e.id && String(s.departamento_id) === f.unidad)), f.empleado, 'id', (e) => window.AF_ASIG.nomEmp(e), 'TODOS')}</select></label>${selTipo(B, f.tipo)}`,
    alFiltrar: (n, f) => { if (n === 'unidad') f.empleado = ''; return n === 'unidad'; },
    acciones: { hojas(B, f, ctx) { return window.AF_ASIG.hojas(ctx, B, B.D, [...new Set(aCargo(B, f).map((x) => x.s).filter(Boolean))].sort((a, b) => a.departamento.localeCompare(b.departamento) || a.nombre.localeCompare(b.nombre))); } },
    datos: (B, f, ctx) => {
      const xs = aCargo(B, f), filas = [], U = new Map(), vacias = (n) => Array(n).fill('');
      xs.forEach((x) => { const u = U.get(x.unidad) || new Map(), p = `${x.nombre}|${x.emp || ''}`; u.set(p, [...(u.get(p) || []), x]); U.set(x.unidad, u); });
      const tot = (g) => [r2(sum(g.map((x) => x.st.base))), r2(sum(g.map((x) => x.st.libros)))];
      const orden = [...U.entries()].sort((a, b) => a[0].localeCompare(b[0]));
      orden.forEach(([u, ps]) => {
        const t = [...ps.values()].flat();
        filas.push({ tipo: 'grupo', combinar: true, valores: [`${u} · ${ps.size} responsable(s) · ${t.length} activo(s)`] });
        [...ps.values()].sort((a, b) => a[0].nombre.localeCompare(b[0].nombre)).forEach((g) => {
          g.sort((a, b) => a.a.codigo.localeCompare(b.a.codigo)).forEach((x, i) => filas.push({ valores: [i ? '' : x.nombre, x.a.codigo, x.a.descripcion, [x.a.marca, x.a.modelo].filter(Boolean).join(' '), x.a.serie || x.a.placa || '', nomUbi(B, x.a.ubicacion_id),
            x.s ? `No. ${x.s.numero}` : 'Ficha', x.s ? fmt.fechaDia(x.s.fecha_inicial) : '', x.s ? (x.fin ? fmt.fechaDia(x.fin) : 'Indefinido') : '', x.l?.condicion || '', x.st.base, x.st.libros] }));
          filas.push({ tipo: 'subtotal', valores: [`${g[0].puesto || 'Subtotal'} · ${g.length} activo(s)`, ...vacias(9), ...tot(g)] });
        });
        if (ps.size > 1) filas.push({ tipo: 'subtotal', valores: [`Total ${u}`, ...vacias(9), ...tot(t)] });
      });
      if (xs.length) filas.push({ tipo: 'total', valores: [`Total · ${xs.length} activo(s)`, ...vacias(9), ...tot(xs)] });
      const personas = orden.reduce((n, [, ps]) => n + ps.size, 0), sin = xs.filter((x) => !x.s).length, [c, l] = tot(xs);
      return { titulo: `Activos bajo responsabilidad al ${fmt.fechaDia(f.fecha)}`, hoja: 'Responsabilidad', archivo: `activos_responsabilidad_${f.fecha}`, firmas: ['Encargado de activos fijos', 'Contabilidad', 'Auditoría'],
        parametros: [`Empresa: ${empresaDe(ctx)}`, `Al ${fmt.fechaDia(f.fecha)}`, `Unidad organizacional: ${f.unidad ? B.D.dep(Number(f.unidad))?.nombre : 'todas'}`, ...(f.empleado ? [`Empleado: ${window.AF_ASIG.nomEmp(B.D.emp(Number(f.empleado)))}`] : []), ...(f.tipo ? [`Tipo: ${nomTipo(B, Number(f.tipo))}`] : [])],
        guia: 'Activos a cargo de cada unidad y empleado en la fecha elegida. «Ficha» es un activo con responsable en su ficha pero sin asignación: regístrala en Registros › Asignación de Activos para imprimir su hoja.',
        kpis: [['Unidades', U.size], ['Responsables', personas], ['Activos', xs.length], ['Sin hoja de responsabilidad', sin, sin ? 'ec-alerta' : ''], ['Costo', q(c)], ['Valor en libros', q(l), 'ec-fin']],
        columnas: [col('Responsable', 'texto', 28), col('Código', 'texto', 11), col('Activo', 'texto', 32), col('Marca / modelo', 'texto', 18), col('Serie / placa', 'texto', 16), col('Ubicación', 'texto', 18), col('Asignación', 'texto', 10), col('Desde', 'texto', 11), col('Hasta', 'texto', 11), col('Condición', 'texto', 10), col('Costo', 'monto', 14), col('Valor en libros', 'monto', 14)], filas, vacio: 'Sin activos bajo responsabilidad con esos filtros.',
        graficas: [G().barras('Activos por unidad organizacional (cantidad)', orden.map(([u, ps]) => { const n = [...ps.values()].flat().length; return { etiqueta: u, valor: n, texto: String(n) }; }), VERDE_OLIVA)] };
    } });
})();
